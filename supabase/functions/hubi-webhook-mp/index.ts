// Supabase Edge Function: hubi-webhook-mp
// Endpoint público para receber notificações do Mercado Pago e ativar/renovar anuidades
// Deploy: npx supabase functions deploy hubi-webhook-mp --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { obterConfigMpPlataforma } from "../_shared/mpPlataformaConfig.ts";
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

  // Health check / Liveness probe
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({ status: "active", service: "Rubi Mercado Pago Webhook" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "hubi-webhook-mp", "/functions/v1/hubi-webhook-mp");
  let lojaIdCapturado: string | null = null;

  try {
    const url = new URL(req.url);
    const body = await req.json().catch(() => ({}));

    console.log("[hubi-webhook-mp][MP DIAGNÓSTICO] Payload bruto recebido:", {
      query: Object.fromEntries(url.searchParams.entries()),
      body,
    });

    // Captura o payment_id do payload (v2 webhook, query params ou IPN resource)
    const resourceRaw = String(body.resource || url.searchParams.get("resource") || "");
    const resourcePaymentMatch = resourceRaw.match(/\/payments\/(\d+)/i);
    const paymentId =
      body.data?.id ||
      body.id ||
      url.searchParams.get("data.id") ||
      url.searchParams.get("id") ||
      (resourcePaymentMatch ? resourcePaymentMatch[1] : null);

    const topic = body.type || body.topic || url.searchParams.get("type") || url.searchParams.get("topic");

    // Se a notificação não for de pagamento ou não tiver ID, confirma recebimento para o gateway
    if (!paymentId || (topic && topic !== "payment")) {
      return new Response(
        JSON.stringify({ received: true, ignored: true, reason: "not_a_payment_event" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const configMp = await obterConfigMpPlataforma(supabaseAdmin);
    const mpAccessToken = configMp.mpAccessToken;

    if (!mpAccessToken) {
      console.error("[hubi-webhook-mp] Access Token do Mercado Pago da plataforma não configurado.");
      await log.error({
        contexto: "token_mp_ausente",
        mensagem: `Token do Mercado Pago ausente para ambiente ${configMp.ambienteGlobal} ao processar pagamento ${paymentId}.`,
        codigoErro: "MP_TOKEN_AUSENTE",
      });
      return new Response(
        JSON.stringify({ error: "Configuração do gateway da plataforma pendente." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. Consulta o pagamento na API oficial do Mercado Pago para conferência segura
    const mpPaymentRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: {
        Authorization: `Bearer ${mpAccessToken}`,
      },
    });

    console.log("[hubi-webhook-mp][MP DIAGNÓSTICO] Consulta GET /v1/payments/{id}:", {
      payment_id: paymentId,
      status_http_mp: mpPaymentRes.status,
      origem_credencial: configMp.mpTokenOrigem,
      token_prefix: configMp.mpTokenPrefixo,
      mp_ambiente: configMp.mpAmbiente,
    });

    if (!mpPaymentRes.ok) {
      const erroDetalhe = await mpPaymentRes.text().catch(() => "");
      console.warn(`[hubi-webhook-mp] Falha ao consultar pagamento ${paymentId} no Mercado Pago:`, mpPaymentRes.status, erroDetalhe);
      await log.warn({
        contexto: "consulta_pagamento_mp",
        mensagem: `Falha ao consultar pagamento ${paymentId} no Mercado Pago (HTTP ${mpPaymentRes.status}, ambiente=${configMp.ambienteGlobal}).`,
        codigoErro: `MP_LOOKUP_${mpPaymentRes.status}`,
      });
      return new Response(
        JSON.stringify({ received: true, warning: "payment_lookup_failed", status_mp: mpPaymentRes.status }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const payment = await mpPaymentRes.json();
    const statusPagamento = payment.status; // 'approved', 'in_process', 'rejected', 'cancelled'

    console.log("[hubi-webhook-mp][MP DIAGNÓSTICO] Detalhes do pagamento:", {
      payment_id: payment.id,
      status: payment.status,
      status_detail: payment.status_detail,
      transaction_amount: payment.transaction_amount,
      payment_method_id: payment.payment_method_id,
      payment_type_id: payment.payment_type_id,
      external_reference: payment.external_reference,
    });

    let lojaId = payment.external_reference || payment.metadata?.loja_id;
    if (lojaId && typeof lojaId === "string" && lojaId.startsWith("{")) {
      try {
        const parsed = JSON.parse(lojaId);
        lojaId = parsed.loja_id || lojaId;
      } catch (_) {}
    }

    // Se external_reference não estiver diretamente no pagamento, busca pela preference_id vinculada
    if (!lojaId && (payment.order?.id || payment.preference_id)) {
      const prefId = payment.preference_id || payment.order?.id;
      const { data: fatura } = await supabaseAdmin
        .from("hubi_assinaturas_pagamentos")
        .select("loja_id")
        .eq("mp_preference_id", String(prefId))
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (fatura?.loja_id) {
        lojaId = fatura.loja_id;
      }
    }

    const orgId = payment.metadata?.organizacao_id;

    if (!lojaId) {
      console.warn(`[hubi-webhook-mp] Pagamento ${paymentId} sem external_reference associado à loja.`);
      await log.warn({
        contexto: "loja_id_ausente",
        mensagem: `Pagamento ${paymentId} (${statusPagamento}) recebido sem external_reference ou loja_id associado.`,
        codigoErro: "LOJA_ID_MISSING",
      });
      return new Response(
        JSON.stringify({ received: true, warning: "loja_id_missing" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    lojaIdCapturado = String(lojaId);
    const externalRefStr = String(payment.external_reference || "");

    // 1.5. Fluxo de Recarga de Carteira Pré-Paga WhatsApp (external_reference JSON ou formato whatsapp_wallet:...)
    const isWppWallet =
      externalRefStr.startsWith("whatsapp_wallet:") ||
      payment.metadata?.tipo_cobranca === "whatsapp_wallet" ||
      (externalRefStr.startsWith("{") && (externalRefStr.includes("recarga_whatsapp") || externalRefStr.includes("whatsapp_wallet")));

    if (isWppWallet) {
      let walletLojaId = "";
      let walletTransacaoId: string | null = null;

      if (externalRefStr.startsWith("{")) {
        try {
          const parsed = JSON.parse(externalRefStr);
          walletLojaId = parsed.loja_id || "";
          walletTransacaoId = parsed.transacao_id || null;
        } catch (_) {}
      } else if (externalRefStr.startsWith("whatsapp_wallet:")) {
        const partes = externalRefStr.split(":");
        walletLojaId = partes[1] || "";
        walletTransacaoId = partes[2] || null;
      }

      if (!walletLojaId) {
        walletLojaId = String(payment.metadata?.loja_id || "");
      }
      if (!walletTransacaoId && payment.metadata?.transacao_id) {
        walletTransacaoId = String(payment.metadata.transacao_id);
      }

      const valorRecarga = Number(payment.transaction_amount || 0);
      const mpPaymentIdStr = String(payment.id);

      if (!walletLojaId) {
        return new Response(
          JSON.stringify({ received: true, warning: "wallet_loja_id_missing" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (statusPagamento === "approved") {
        // Executa a RPC atômica com trava de idempotência por mp_payment_id, crédito em lojas.whatsapp_saldo e ativação de whatsapp_auto_ativo = TRUE
        const { data: resultadoRpc, error: erroRpc } = await supabaseAdmin.rpc("creditar_recarga_whatsapp_atomico", {
          p_loja_id: walletLojaId,
          p_valor_recarga: valorRecarga,
          p_mp_payment_id: mpPaymentIdStr,
          p_transacao_id: walletTransacaoId,
        });

        if (erroRpc) {
          console.error("[hubi-webhook-mp] Erro ao creditar recarga WhatsApp:", erroRpc.message);
          await log.error({
            lojaId: walletLojaId,
            contexto: "whatsapp_wallet_credito",
            mensagem: `Erro na RPC creditar_recarga_whatsapp_atomico para pagamento ${mpPaymentIdStr}: ${erroRpc.message}`,
            erro: erroRpc,
            codigoErro: erroRpc.code || "RPC_WPP_CREDIT_ERROR",
          });
          return new Response(
            JSON.stringify({ error: "Falha ao creditar recarga na carteira WhatsApp." }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const linhaRpc = Array.isArray(resultadoRpc) ? resultadoRpc[0] : resultadoRpc;
        return new Response(
          JSON.stringify({
            received: true,
            type: "whatsapp_wallet",
            status: statusPagamento,
            loja_id: walletLojaId,
            transacao_id: linhaRpc?.transacao_id || walletTransacaoId,
            saldo_posterior: linhaRpc?.saldo_posterior,
            ja_processado: Boolean(linhaRpc?.ja_processado),
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (statusPagamento === "rejected" || statusPagamento === "cancelled") {
        if (walletTransacaoId) {
          await supabaseAdmin
            .from("loja_whatsapp_transacoes")
            .update({
              status_pagamento: "cancelado",
              mp_payment_id: mpPaymentIdStr,
            })
            .eq("id", walletTransacaoId)
            .eq("loja_id", walletLojaId)
            .neq("status_pagamento", "concluido");
        }
      }

      return new Response(
        JSON.stringify({
          received: true,
          type: "whatsapp_wallet",
          status: statusPagamento,
          loja_id: walletLojaId,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1.6. Fluxo de Recarga de Carteira Fiscal Pré-Paga (external_reference fiscal_wallet:<loja_id>:<transacao_id>)
    const isFiscalWallet =
      externalRefStr.startsWith("fiscal_wallet:") ||
      payment.metadata?.tipo_cobranca === "fiscal_wallet";

    if (isFiscalWallet) {
      let fiscalLojaId = "";
      let fiscalTransacaoId: string | null = null;

      if (externalRefStr.startsWith("fiscal_wallet:")) {
        const partes = externalRefStr.split(":");
        fiscalLojaId = partes[1] || "";
        fiscalTransacaoId = partes[2] || null;
      }
      if (!fiscalLojaId) {
        fiscalLojaId = String(payment.metadata?.loja_id || "");
      }
      if (!fiscalTransacaoId && payment.metadata?.transacao_id) {
        fiscalTransacaoId = String(payment.metadata.transacao_id);
      }

      const valorRecargaFiscal = Number(payment.transaction_amount || 0);
      const mpPaymentIdStr = String(payment.id);

      if (!fiscalLojaId) {
        return new Response(
          JSON.stringify({ received: true, warning: "fiscal_wallet_loja_id_missing" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (statusPagamento === "approved") {
        const { data: resultadoRpc, error: erroRpc } = await supabaseAdmin.rpc(
          "creditar_recarga_fiscal_atomico",
          {
            p_loja_id: fiscalLojaId,
            p_valor_recarga: valorRecargaFiscal,
            p_mp_payment_id: mpPaymentIdStr,
            p_transacao_id: fiscalTransacaoId,
          }
        );

        if (erroRpc) {
          console.error("[hubi-webhook-mp] Erro ao creditar recarga fiscal:", erroRpc.message);
          await log.error({
            lojaId: fiscalLojaId,
            contexto: "fiscal_wallet_credito",
            mensagem: `Erro na RPC creditar_recarga_fiscal_atomico para pagamento ${mpPaymentIdStr}: ${erroRpc.message}`,
            erro: erroRpc,
            codigoErro: erroRpc.code || "RPC_FISCAL_CREDIT_ERROR",
          });
          return new Response(
            JSON.stringify({ error: "Falha ao creditar recarga na carteira fiscal." }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const linhaRpc = Array.isArray(resultadoRpc) ? resultadoRpc[0] : resultadoRpc;
        return new Response(
          JSON.stringify({
            received: true,
            type: "fiscal_wallet",
            status: statusPagamento,
            loja_id: fiscalLojaId,
            transacao_id: linhaRpc?.transacao_id || fiscalTransacaoId,
            saldo_posterior: linhaRpc?.saldo_posterior,
            ja_processado: Boolean(linhaRpc?.ja_processado),
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (statusPagamento === "rejected" || statusPagamento === "cancelled") {
        if (fiscalTransacaoId) {
          await supabaseAdmin
            .from("loja_fiscal_transacoes")
            .update({
              status_pagamento: "cancelado",
              mp_payment_id: mpPaymentIdStr,
            })
            .eq("id", fiscalTransacaoId)
            .eq("loja_id", fiscalLojaId)
            .neq("status_pagamento", "concluido");
        }
      }

      return new Response(
        JSON.stringify({
          received: true,
          type: "fiscal_wallet",
          status: statusPagamento,
          loja_id: fiscalLojaId,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Se o pagamento foi aprovado, renova ou ativa a anuidade da loja com trava estrita de idempotência
    if (statusPagamento === "approved") {
      const mpPaymentIdStr = String(payment.id);

      // 2.1. Verificação prévia por mp_payment_id já aprovado
      const { data: pagamentoJaProcessado } = await supabaseAdmin
        .from("hubi_assinaturas_pagamentos")
        .select("id, status_pagamento")
        .eq("mp_payment_id", mpPaymentIdStr)
        .eq("status_pagamento", "approved")
        .limit(1)
        .maybeSingle();

      if (pagamentoJaProcessado) {
        console.log(
          `[hubi-webhook-mp] Idempotência: Pagamento ${mpPaymentIdStr} já processado anteriormente para a loja ${lojaId}. Ignorando duplicata.`
        );
        return new Response(
          JSON.stringify({ status: "already_processed", received: true, idempotent_skip: true }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // 2.2. Consulta estado atual da loja e calcula nova data de vigência em memória (sem persistir em lojas ainda)
      const { data: lojaAtual, error: erroBuscaLoja } = await supabaseAdmin
        .from("lojas")
        .select("id, organizacao_id, status_assinatura, assinatura_fim_em")
        .eq("id", lojaId)
        .maybeSingle();

      if (erroBuscaLoja || !lojaAtual) {
        console.error(`[hubi-webhook-mp] Loja ${lojaId} não localizada para pagamento ${mpPaymentIdStr}.`);
        await log.warn({
          lojaId: lojaIdCapturado,
          contexto: "buscar_loja_assinatura",
          mensagem: `Loja ${lojaId} não localizada para pagamento ${mpPaymentIdStr}.`,
          erro: erroBuscaLoja,
          codigoErro: erroBuscaLoja?.code || "LOJA_NOT_FOUND",
        });
        return new Response(
          JSON.stringify({ received: true, warning: "loja_not_found" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const agora = new Date();
      let novaDataFim: Date;

      if (lojaAtual.assinatura_fim_em) {
        const fimAtual = new Date(lojaAtual.assinatura_fim_em);
        if (fimAtual.getTime() > agora.getTime()) {
          // Renovação antecipada: soma 365 dias a partir da data de vencimento atual
          novaDataFim = new Date(fimAtual.getTime() + 365 * 24 * 60 * 60 * 1000);
        } else {
          // Vencida: soma 365 dias a partir de hoje
          novaDataFim = new Date(agora.getTime() + 365 * 24 * 60 * 60 * 1000);
        }
      } else {
        // Primeira assinatura (saindo do trial): 365 dias a partir de hoje
        novaDataFim = new Date(agora.getTime() + 365 * 24 * 60 * 60 * 1000);
      }

      const dadosAtualizacao = {
        status_pagamento: "approved",
        mp_payment_id: mpPaymentIdStr,
        mp_collection_id: mpPaymentIdStr,
        meio_pagamento: payment.payment_method_id || null,
        bandeira_metodo: payment.payment_type_id || null,
        periodo_inicio_em: agora.toISOString(),
        periodo_fim_em: novaDataFim.toISOString(),
        aprovado_em: payment.date_approved || agora.toISOString(),
        valor_total: Number(payment.transaction_amount || configMp.valorAnualTotal),
      };

      const ehErroDuplicidade = (err: { code?: string; message?: string } | null | undefined): boolean => {
        if (!err) return false;
        const msgLower = String(err.message || "").toLowerCase();
        return (
          err.code === "23505" ||
          msgLower.includes("duplicate key") ||
          msgLower.includes("uq_hubi_assinaturas_mp_payment_id")
        );
      };

      // 2.3. Claim atômico em hubi_assinaturas_pagamentos ANTES de atualizar public.lojas
      const { data: faturaPendente } = await supabaseAdmin
        .from("hubi_assinaturas_pagamentos")
        .select("id")
        .eq("loja_id", lojaId)
        .eq("status_pagamento", "pendente")
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();

      let linhasConfirmadasCount = 0;

      if (faturaPendente) {
        const { data: linhasAtualizadas, error: erroUpdateFatura } = await supabaseAdmin
          .from("hubi_assinaturas_pagamentos")
          .update(dadosAtualizacao)
          .eq("id", faturaPendente.id)
          .eq("loja_id", lojaId)
          .neq("status_pagamento", "approved")
          .select("id");

        if (erroUpdateFatura) {
          if (ehErroDuplicidade(erroUpdateFatura)) {
            console.log(
              `[hubi-webhook-mp] Idempotência (concorrência): Pagamento ${mpPaymentIdStr} já aprovado em outra requisição.`
            );
            return new Response(
              JSON.stringify({ status: "already_processed", received: true, idempotent_skip: true }),
              { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }

          console.error(
            `[hubi-webhook-mp] Erro ao confirmar pagamento ${mpPaymentIdStr} em hubi_assinaturas_pagamentos:`,
            erroUpdateFatura.message
          );
          await log.error({
            lojaId: lojaIdCapturado,
            contexto: "atualizar_fatura_assinatura",
            mensagem: `Erro ao confirmar pagamento ${mpPaymentIdStr} em hubi_assinaturas_pagamentos.`,
            erro: erroUpdateFatura,
            codigoErro: erroUpdateFatura.code || "FATURA_UPDATE_ERROR",
          });
          return new Response(
            JSON.stringify({ error: "Falha ao registrar confirmação do pagamento da assinatura." }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        linhasConfirmadasCount = Array.isArray(linhasAtualizadas) ? linhasAtualizadas.length : 0;
      } else {
        const organizacaoAlvoId = lojaAtual.organizacao_id || orgId;
        if (!organizacaoAlvoId) {
          console.error(
            `[hubi-webhook-mp] Organização não encontrada para loja ${lojaId} no pagamento ${mpPaymentIdStr}.`
          );
          await log.error({
            lojaId: lojaIdCapturado,
            contexto: "organizacao_ausente",
            mensagem: `Organização não encontrada para loja ${lojaId} no pagamento ${mpPaymentIdStr}.`,
            codigoErro: "ORG_ID_MISSING",
          });
          return new Response(
            JSON.stringify({ error: "Organização da loja não identificada para registrar pagamento." }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        const { data: linhasInseridas, error: erroInsertFatura } = await supabaseAdmin
          .from("hubi_assinaturas_pagamentos")
          .insert({
            loja_id: lojaId,
            organizacao_id: organizacaoAlvoId,
            mp_preference_id: String(payment.order?.id || mpPaymentIdStr),
            valor_mensal_referencia: configMp.valorMensalAnual,
            parcelas: payment.installments || configMp.maxParcelasCartao,
            ciclo_meses: 12,
            ...dadosAtualizacao,
          })
          .select("id");

        if (erroInsertFatura) {
          if (ehErroDuplicidade(erroInsertFatura)) {
            console.log(
              `[hubi-webhook-mp] Idempotência (UNIQUE mp_payment_id): Pagamento ${mpPaymentIdStr} já processado.`
            );
            return new Response(
              JSON.stringify({ status: "already_processed", received: true, idempotent_skip: true }),
              { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }

          console.error(
            `[hubi-webhook-mp] Erro ao inserir pagamento ${mpPaymentIdStr} em hubi_assinaturas_pagamentos:`,
            erroInsertFatura.message
          );
          await log.error({
            lojaId: lojaIdCapturado,
            contexto: "inserir_fatura_assinatura",
            mensagem: `Erro ao inserir pagamento ${mpPaymentIdStr} em hubi_assinaturas_pagamentos.`,
            erro: erroInsertFatura,
            codigoErro: erroInsertFatura.code || "FATURA_INSERT_ERROR",
          });
          return new Response(
            JSON.stringify({ error: "Falha ao gravar pagamento aprovado da assinatura." }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        linhasConfirmadasCount = Array.isArray(linhasInseridas) ? linhasInseridas.length : 0;
      }

      // Garante que apenas a requisição vencedora (exatamente 1 linha confirmada) estenda lojas.assinatura_fim_em
      if (linhasConfirmadasCount !== 1) {
        console.log(
          `[hubi-webhook-mp] Idempotência: Nenhuma linha pendente elegível para pagamento ${mpPaymentIdStr} (count=${linhasConfirmadasCount}).`
        );
        return new Response(
          JSON.stringify({ status: "already_processed", received: true, idempotent_skip: true }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // 2.4. Somente após confirmar exatamente 1 aprovação na tabela financeira, ativa/estende a vigência da loja
      const { error: erroLoja } = await supabaseAdmin
        .from("lojas")
        .update({
          status_assinatura: "ativo",
          assinatura_fim_em: novaDataFim.toISOString(),
        })
        .eq("id", lojaId);

      if (erroLoja) {
        console.error(`[hubi-webhook-mp] Erro ao atualizar status da loja ${lojaId}:`, erroLoja.message);
        await log.error({
          lojaId: lojaIdCapturado,
          contexto: "ativar_assinatura_loja",
          mensagem: `Erro ao atualizar status_assinatura da loja ${lojaId} para pagamento ${mpPaymentIdStr}.`,
          erro: erroLoja,
          codigoErro: erroLoja.code || "LOJA_ASSINATURA_UPDATE_ERROR",
        });
      } else {
        console.log(`[hubi-webhook-mp] Loja ${lojaId} ativada com sucesso até ${novaDataFim.toISOString()}`);
      }
    } else if (statusPagamento === "rejected" || statusPagamento === "cancelled") {
      // Registra status de cancelamento se houver fatura pendente
      await supabaseAdmin
        .from("hubi_assinaturas_pagamentos")
        .update({
          status_pagamento: statusPagamento,
          mp_payment_id: String(payment.id),
        })
        .eq("loja_id", lojaId)
        .eq("status_pagamento", "pendente");
    }

    return new Response(
      JSON.stringify({ received: true, status: statusPagamento }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("[hubi-webhook-mp] Exceção no webhook:", err);
    await log.fatal({
      lojaId: lojaIdCapturado,
      contexto: "excecao_webhook",
      mensagem: "Exceção não tratada ao processar webhook Mercado Pago.",
      erro: err,
      codigoErro: "WEBHOOK_UNHANDLED_EXCEPTION",
    });
    return new Response(
      JSON.stringify({ error: "Erro interno no processamento do webhook." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
