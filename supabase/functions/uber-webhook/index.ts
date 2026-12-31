// Supabase Edge Function: uber-webhook
// Endpoint público para receber eventos de status da Uber Direct
// Deploy: npx supabase functions deploy uber-webhook --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Suporte a verificação de liveness / health check (GET)
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ status: "active", service: "Rubi Uber Direct Webhook" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "uber-webhook", "/functions/v1/uber-webhook");
  let lojaIdCapturado: string | null = null;

  try {
    const body = await req.json().catch(() => ({}));
    console.log("WEBHOOK RECEBIDO UBER:", JSON.stringify(body));

    // Capturar dados canônicos em diferentes formatos de payload da Uber
    const eventType = body.event_type || body.type || body.event || "";
    const deliveryId =
      body.delivery_id ||
      body.resource_id ||
      body.data?.id ||
      body.data?.delivery_id ||
      body.meta?.resource_id ||
      body.id;

    const rawStatus = (
      body.status ||
      body.data?.status ||
      body.meta?.status ||
      body.delivery_status ||
      ""
    ).toLowerCase().trim();

    if (!deliveryId) {
      console.warn("[UberWebhook] Evento recebido sem delivery_id identificável.");
      return new Response(
        JSON.stringify({ received: true, warning: "delivery_id ausente" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. Localizar registro em pedido_entregas pelo codigo_rastreio (delivery_id)
    let { data: entrega } = await supabaseAdmin
      .from("pedido_entregas")
      .select("*, pedido:pedidos(*)")
      .eq("codigo_rastreio", deliveryId)
      .maybeSingle();

    // Fallback 1: Buscar por link_rastreio caso o deliveryId esteja na URL
    if (!entrega) {
      const { data: entregaPorLink } = await supabaseAdmin
        .from("pedido_entregas")
        .select("*, pedido:pedidos(*)")
        .ilike("link_rastreio", `%${deliveryId}%`)
        .limit(1)
        .maybeSingle();

      if (entregaPorLink) entrega = entregaPorLink;
    }

    // Fallback 2: Buscar diretamente na tabela pedidos
    let pedido: any = entrega?.pedido || null;
    let pedidoId = entrega?.pedido_id || null;

    if (!pedido) {
      const { data: pedData } = await supabaseAdmin
        .from("pedidos")
        .select("*")
        .eq("codigo_rastreio", deliveryId)
        .maybeSingle();

      if (pedData) {
        pedido = pedData;
        pedidoId = pedData.id;
      }
    }

    if (!pedidoId) {
      console.warn(`[UberWebhook] Nenhum pedido encontrado na Rubi para delivery_id: ${deliveryId}`);
      return new Response(
        JSON.stringify({ received: true, warning: `Pedido não encontrado para ${deliveryId}` }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    lojaIdCapturado = pedido?.loja_id || null;

    const agoraIso = new Date().toISOString();

    // Capturar dados do entregador / courier se enviados no webhook
    const courierObj = body.courier || body.data?.courier || {};
    const courierName = (courierObj.name || body.courier_name || body.data?.courier_name || "").trim() || null;
    const courierPhone = (courierObj.phone_number || body.courier_phone || body.data?.courier_phone || "").trim() || null;

    // 2. Regras de Atualização conforme o status notificado pela Uber
    // Status de Entrega Concluída: delivered, completed, finished ou complete === true
    const ehEntregaFinalizada =
      rawStatus === "delivered" ||
      rawStatus === "completed" ||
      rawStatus === "finished" ||
      body.complete === true ||
      body.data?.complete === true ||
      eventType === "deliveries.delivery_completed" ||
      eventType === "delivery.delivered";

    // Status de Entrega Cancelada
    const ehEntregaCancelada =
      rawStatus === "canceled" ||
      rawStatus === "cancelled" ||
      eventType.includes("canceled");

    // Status de Em Trânsito / Em Andamento
    const ehEmTransito =
      rawStatus === "pickup" ||
      rawStatus === "pickup_complete" ||
      rawStatus === "dropoff" ||
      rawStatus === "in_progress" ||
      eventType.includes("pickup") ||
      eventType.includes("dropoff");

    if (ehEntregaFinalizada) {
      console.log(`[UberWebhook] Marcando pedido #${pedido?.numero_pedido || pedidoId} como 'entregue' via Uber.`);

      // Atualiza pedido_entregas (sem campo inexistente entregue_em)
      const updateEntrega: Record<string, any> = {
        status_envio: "entregue",
        atualizado_em: agoraIso,
      };
      if (courierName) updateEntrega.entregador_nome = courierName;
      if (courierPhone) updateEntrega.contato_entregador = courierPhone;

      const { error: errEntrega } = await supabaseAdmin
        .from("pedido_entregas")
        .update(updateEntrega)
        .eq("pedido_id", pedidoId);

      if (errEntrega) {
        console.error("ERRO AO ATUALIZAR ENTREGA:", errEntrega);
        await log.error({
          lojaId: lojaIdCapturado,
          contexto: "atualizar_entrega_entregue",
          codigoErro: errEntrega.code || "UBER_ENTREGA_ERROR",
          mensagem: `Falha ao marcar pedido_entregas entregue (pedido ${pedidoId}).`,
          erro: errEntrega,
        });
      }

      // Atualiza pedidos para status 'entregue' (preservando pedidos concluídos ou cancelados)
      const { data: pedDbUber } = await supabaseAdmin.from("pedidos").select("status").eq("id", pedidoId).maybeSingle();
      if (pedDbUber?.status !== "concluido" && pedDbUber?.status !== "cancelado") {
        const updatePedido: Record<string, any> = {
          status: "entregue",
          atualizado_em: agoraIso,
        };
        if (courierName) updatePedido.entregador_nome = courierName;

        const { error: errPedido } = await supabaseAdmin
          .from("pedidos")
          .update(updatePedido)
          .eq("id", pedidoId);

        if (errPedido) {
          console.error("ERRO AO ATUALIZAR PEDIDO:", errPedido);
          await log.error({
            lojaId: lojaIdCapturado,
            contexto: "atualizar_pedido_entregue",
            codigoErro: errPedido.code || "UBER_PEDIDO_ERROR",
            mensagem: `Falha ao marcar pedido ${pedidoId} entregue via Uber.`,
            erro: errPedido,
          });
        }
      }

      // Registra evento no historico_pedidos de forma idempotente (apenas uma vez)
      if (pedido?.loja_id && pedDbUber?.status !== "entregue") {
        try {
          const { data: histJaExiste } = await supabaseAdmin
            .from("historico_pedidos")
            .select("id")
            .eq("pedido_id", pedidoId)
            .eq("status_novo", "entregue")
            .limit(1);

          if (!histJaExiste || histJaExiste.length === 0) {
            const { error: errHist } = await supabaseAdmin.from("historico_pedidos").insert({
              loja_id: pedido.loja_id,
              pedido_id: pedidoId,
              tipo_evento: "status_alterado",
              status_anterior: pedido.status || "enviado",
              status_novo: "entregue",
              descricao: `Entrega concluída pelo motorista Uber Direct (Notificação automática do Webhook)${courierName ? ` [Entregador: ${courierName}]` : ''}`,
              criado_em: agoraIso,
            });
            if (errHist) {
              await log.error({
                lojaId: lojaIdCapturado,
                contexto: "inserir_historico_entregue",
                codigoErro: errHist.code || "UBER_HIST_ERROR",
                erro: errHist,
              });
            }
          }
        } catch (eHist) {
          console.warn("[UberWebhook] Aviso ao registrar histórico:", eHist);
          await log.error({
            lojaId: lojaIdCapturado,
            contexto: "inserir_historico_entregue",
            codigoErro: "UBER_HIST_EXC",
            erro: eHist,
          });
        }
      }
    } else if (ehEntregaCancelada) {
      console.warn(`[UberWebhook] Corrida cancelada na Uber para pedido #${pedido?.numero_pedido || pedidoId}.`);

      const { error: errEntregaCancel } = await supabaseAdmin
        .from("pedido_entregas")
        .update({
          status_envio: "cancelado",
          atualizado_em: agoraIso,
        })
        .eq("pedido_id", pedidoId);
      if (errEntregaCancel) {
        await log.error({
          lojaId: lojaIdCapturado,
          contexto: "atualizar_entrega_cancelada",
          codigoErro: errEntregaCancel.code || "UBER_ENTREGA_CANCEL_ERROR",
          erro: errEntregaCancel,
        });
      }

      const obsAtual = pedido?.observacoes ? `${pedido.observacoes}\n` : "";
      const novaObs = `${obsAtual}[Uber Direct] Corrida cancelada na Uber em ${new Date().toLocaleString("pt-BR")}.`;

      const { error: errPedCancel } = await supabaseAdmin
        .from("pedidos")
        .update({
          observacoes: novaObs,
          atualizado_em: agoraIso,
        })
        .eq("id", pedidoId);
      if (errPedCancel) {
        await log.error({
          lojaId: lojaIdCapturado,
          contexto: "atualizar_pedido_cancelado",
          codigoErro: errPedCancel.code || "UBER_PEDIDO_CANCEL_ERROR",
          erro: errPedCancel,
        });
      }

      if (pedido?.loja_id) {
        try {
          const { error: errHistCancel } = await supabaseAdmin.from("historico_pedidos").insert({
            loja_id: pedido.loja_id,
            pedido_id: pedidoId,
            tipo_evento: "status_alterado",
            status_anterior: pedido.status || null,
            status_novo: pedido.status || null,
            descricao: `Corrida Uber Direct cancelada pelo provedor externo.`,
            criado_em: agoraIso,
          });
          if (errHistCancel) {
            await log.error({
              lojaId: lojaIdCapturado,
              contexto: "inserir_historico_cancelado",
              codigoErro: errHistCancel.code || "UBER_HIST_CANCEL_ERROR",
              erro: errHistCancel,
            });
          }
        } catch (eHist) {
          console.warn("[UberWebhook] Aviso ao registrar histórico de cancelamento:", eHist);
          await log.error({
            lojaId: lojaIdCapturado,
            contexto: "inserir_historico_cancelado",
            codigoErro: "UBER_HIST_CANCEL_EXC",
            erro: eHist,
          });
        }
      }
    } else if (ehEmTransito) {
      console.log(`[UberWebhook] Corrida em andamento na Uber (${rawStatus}) para pedido #${pedido?.numero_pedido || pedidoId}.`);

      const updateEntrega: Record<string, any> = {
        status_envio: "em_transito",
        atualizado_em: agoraIso,
      };
      if (courierName) updateEntrega.entregador_nome = courierName;
      if (courierPhone) updateEntrega.contato_entregador = courierPhone;

      const { error: errEntregaTr } = await supabaseAdmin
        .from("pedido_entregas")
        .update(updateEntrega)
        .eq("pedido_id", pedidoId);
      if (errEntregaTr) {
        await log.error({
          lojaId: lojaIdCapturado,
          contexto: "atualizar_entrega_transito",
          codigoErro: errEntregaTr.code || "UBER_ENTREGA_TR_ERROR",
          erro: errEntregaTr,
        });
      }

      const updatePedido: Record<string, any> = {
        status: "enviado",
        atualizado_em: agoraIso,
      };
      if (courierName) updatePedido.entregador_nome = courierName;

      const { error: errPedTr } = await supabaseAdmin
        .from("pedidos")
        .update(updatePedido)
        .eq("id", pedidoId);
      if (errPedTr) {
        await log.error({
          lojaId: lojaIdCapturado,
          contexto: "atualizar_pedido_transito",
          codigoErro: errPedTr.code || "UBER_PEDIDO_TR_ERROR",
          erro: errPedTr,
        });
      }
    } else {
      console.log(`[UberWebhook] Evento recebido com status transitório: ${rawStatus} para pedido #${pedido?.numero_pedido || pedidoId}`);
    }

    return new Response(
      JSON.stringify({ success: true, received: true }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const msgErr = err instanceof Error ? err.message : String(err);
    console.error("[UberWebhook] Erro ao processar webhook:", err);
    await log.fatal({
      lojaId: lojaIdCapturado,
      contexto: "excecao_webhook",
      codigoErro: "UBER_WEBHOOK_FATAL",
      mensagem: "Exceção não tratada ao processar webhook Uber Direct.",
      erro: err,
    });
    return new Response(
      JSON.stringify({ received: true, error: msgErr }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
