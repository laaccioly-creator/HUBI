// Supabase Edge Function: whatsapp-outbound-dispatch
// Motor Híbrido de Notificações WhatsApp (Cloud API + Carteira Pré-Paga + Fallback Manual)
// Deploy: npx supabase functions deploy whatsapp-outbound-dispatch

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolverCredenciaisMetaSaida } from "../_shared/whatsappMetaConfig.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

interface DisparoPayload {
  loja_id: string;
  cliente_id?: string | null;
  pedido_id?: string | null;
  usuario_id?: string | null;
  telefone_destino: string;
  mensagem_texto?: string;
  mensagem?: string;
  evento_gatilho: string;
  descricao_auditoria?: string;
  template_nome?: string;
  template_idioma?: string;
  template_parametros?: string[];
}

function normalizarTelefoneBrasil(telefone: string): string {
  const digitos = (telefone || "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.startsWith("55") && digitos.length >= 12) return digitos;
  return `55${digitos}`;
}

function construirUrlManualWhatsApp(telefone: string, mensagem: string): string {
  const foneNormalizado = normalizarTelefoneBrasil(telefone);
  return `https://api.whatsapp.com/send?phone=${foneNormalizado}&text=${encodeURIComponent(mensagem)}`;
}

interface LojaPermissaoGatilhos {
  whatsapp_auto_ativo?: boolean | null;
  wpp_auto_pedido_confirmado?: boolean | null;
  wpp_auto_pesagem_concluida?: boolean | null;
  wpp_auto_status_separacao?: boolean | null;
  wpp_auto_pronto_retirada?: boolean | null;
  wpp_auto_despacho_rastreio?: boolean | null;
  wpp_auto_pedido_entregue?: boolean | null;
  wpp_auto_recibo_venda?: boolean | null;
  wpp_auto_comprovante_fiado?: boolean | null;
  wpp_auto_vencimento_caderneta?: boolean | null;
  wpp_auto_vencimento_fiado?: boolean | null;
  wpp_auto_agendamento_criado?: boolean | null;
  wpp_auto_lembrete_agendamento?: boolean | null;
  wpp_auto_remanejamento_agenda?: boolean | null;
}

function verificarPermissaoGatilhoWhatsapp(
  loja: LojaPermissaoGatilhos | null | undefined,
  eventoGatilho: string
): boolean {
  if (!loja || !loja.whatsapp_auto_ativo) {
    return false;
  }

  switch (eventoGatilho) {
    case 'pedido_confirmado':
      return loja.wpp_auto_pedido_confirmado ?? true;
    case 'liberacao_pagamento_pesagem':
      return loja.wpp_auto_pesagem_concluida ?? true;
    case 'status_andamento_pedido':
    case 'status_pedido':
      return loja.wpp_auto_status_separacao ?? false;
    case 'pedido_pronto_retirada':
      return loja.wpp_auto_pronto_retirada ?? true;
    case 'despacho_e_rastreio':
    case 'rastreio_despacho':
      return loja.wpp_auto_despacho_rastreio ?? true;
    case 'pedido_entregue_concluido':
      return loja.wpp_auto_pedido_entregue ?? false;
    case 'comprovante_recibo_venda':
    case 'recibo_venda':
      return loja.wpp_auto_recibo_venda ?? false;
    case 'comprovante_fiado_caderneta':
    case 'comprovante_caderneta':
    case 'cobranca_fiado':
    case 'cobranca_caderneta':
      return loja.wpp_auto_comprovante_fiado ?? true;
    case 'lembrete_vencimento_caderneta':
      return loja.wpp_auto_vencimento_caderneta ?? true;
    case 'lembrete_vencimento_fiado':
      return loja.wpp_auto_vencimento_fiado ?? true;
    case 'agendamento_criado':
      return loja.wpp_auto_agendamento_criado ?? true;
    case 'lembrete_agendamento':
      return loja.wpp_auto_lembrete_agendamento ?? true;
    case 'remanejamento_agenda':
      return loja.wpp_auto_remanejamento_agenda ?? true;
    default:
      return true;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  try {
    const body = (await req.json()) as DisparoPayload;
    const {
      loja_id,
      cliente_id,
      pedido_id,
      usuario_id,
      telefone_destino,
      mensagem_texto,
      mensagem,
      evento_gatilho,
      descricao_auditoria,
      template_nome,
      template_idioma = "pt_BR",
      template_parametros = [],
    } = body;

    const mensagemTextoEfetiva = (mensagem_texto || mensagem || "").trim();

    if (!loja_id || !telefone_destino || !mensagemTextoEfetiva) {
      return new Response(
        JSON.stringify({
          sucesso: false,
          modoEnvio: "manual_link",
          motivo: "parametros_incompletos",
          urlManual: construirUrlManualWhatsApp(telefone_destino || "", mensagemTextoEfetiva || ""),
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const urlManual = construirUrlManualWhatsApp(telefone_destino, mensagemTextoEfetiva);
    const foneMeta = normalizarTelefoneBrasil(telefone_destino);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Carregar dados da loja e parâmetros globais da plataforma
    const [{ data: loja }, { data: configPlat }] = await Promise.all([
      supabaseAdmin
        .from("lojas")
        .select(
          "id, nome_fantasia, whatsapp_auto_ativo, whatsapp_saldo, whatsapp_bonus_expira_em, meta_phone_number_id, meta_access_token, wpp_auto_pedido_confirmado, wpp_auto_pesagem_concluida, wpp_auto_status_separacao, wpp_auto_pronto_retirada, wpp_auto_despacho_rastreio, wpp_auto_pedido_entregue, wpp_auto_recibo_venda, wpp_auto_comprovante_fiado, wpp_auto_vencimento_caderneta, wpp_auto_vencimento_fiado, wpp_auto_agendamento_criado, wpp_auto_lembrete_agendamento, wpp_auto_remanejamento_agenda"
        )
        .eq("id", loja_id)
        .maybeSingle(),
      supabaseAdmin
        .from("configuracoes_plataforma")
        .select("custo_disparo_whatsapp, meta_phone_number_id, meta_access_token")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    if (!loja) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "loja_nao_encontrada",
          custoDebitado: 0,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const tarifaDisparo = Number(configPlat?.custo_disparo_whatsapp ?? 0.15);
    let saldoAtual = Number(loja.whatsapp_saldo ?? 0);

    // PASSO 1: Chave Mestra (whatsapp_auto_ativo) + Gatilho Granular (wpp_auto_*)
    // Obrigatório em TODOS os cenários (inclusive com Meta própria).
    if (!loja.whatsapp_auto_ativo) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "automacao_desligada",
          custoDebitado: 0,
          saldoRestante: saldoAtual,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const flagGatilhoAutorizada = verificarPermissaoGatilhoWhatsapp(loja, evento_gatilho);
    if (!flagGatilhoAutorizada) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "gatilho_desativado",
          custoDebitado: 0,
          saldoRestante: saldoAtual,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const payloadMeta = template_nome
      ? {
          messaging_product: "whatsapp",
          to: foneMeta,
          type: "template",
          template: {
            name: template_nome,
            language: { code: template_idioma },
            components:
              template_parametros.length > 0
                ? [
                    {
                      type: "body",
                      parameters: template_parametros.map((p) => ({
                        type: "text",
                        text: p,
                      })),
                    },
                  ]
                : [],
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: foneMeta,
          type: "text",
          text: { preview_url: false, body: mensagemTextoEfetiva },
        };

    // PASSO 2: Credenciais Próprias da Meta (sem cobrança de saldo nem expiração de bônus no Rubi)
    const lojaPhoneId = (loja.meta_phone_number_id || "").trim();
    const lojaToken = (loja.meta_access_token || "").trim();
    const usaMetaPropria = Boolean(lojaPhoneId && lojaToken);

    if (usaMetaPropria) {
      const metaResPropria = await fetch(
        `https://graph.facebook.com/v21.0/${lojaPhoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${lojaToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payloadMeta),
        }
      );

      if (metaResPropria.ok) {
        const metaJson = await metaResPropria.json();
        return new Response(
          JSON.stringify({
            sucesso: true,
            modoEnvio: "auto_meta_propria",
            motivo: "disparo_meta_propria",
            custoDebitado: 0,
            custoAplicado: 0,
            saldoRestante: saldoAtual,
            saldoAtual,
            messageIdMeta: metaJson?.messages?.[0]?.id || null,
            urlManual,
            manualUrl: urlManual,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "erro_meta_propria",
          custoDebitado: 0,
          custoAplicado: 0,
          saldoRestante: saldoAtual,
          saldoAtual,
          urlManual,
          manualUrl: urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // PASSO 3 (Canal Compartilhado Rubi): Expiração do Bônus de 7 Dias
    if (loja.whatsapp_bonus_expira_em && saldoAtual > 0) {
      const expiraTimestamp = new Date(loja.whatsapp_bonus_expira_em).getTime();
      if (Date.now() > expiraTimestamp) {
        const { data: recargaExistente } = await supabaseAdmin
          .from("loja_whatsapp_transacoes")
          .select("id")
          .eq("loja_id", loja_id)
          .eq("tipo", "recarga_pix")
          .eq("status_pagamento", "concluido")
          .limit(1)
          .maybeSingle();

        if (!recargaExistente) {
          await supabaseAdmin.from("loja_whatsapp_transacoes").insert({
            loja_id,
            tipo: "expiracao_bonus",
            evento_gatilho: "expiracao_trial_7d",
            valor: -saldoAtual,
            saldo_anterior: saldoAtual,
            saldo_posterior: 0,
            status_pagamento: "concluido",
            descricao: "Expiração automática do crédito bônus de degustação (7 dias)",
          });

          await supabaseAdmin
            .from("lojas")
            .update({ whatsapp_saldo: 0 })
            .eq("id", loja_id);

          saldoAtual = 0;
        }
      }
    }

    const { phoneNumberId, accessToken: metaAccessToken } = resolverCredenciaisMetaSaida(loja, configPlat);
    const possuiCredenciaisCloudApi = Boolean(phoneNumberId && metaAccessToken);

    // Validação da Janela Gratuita de 24 Horas (Infraestrutura Compartilhada Rubi)
    let janela24hAberta = false;
    let clienteIdConsultar = cliente_id;

    if (!clienteIdConsultar && pedido_id) {
      const { data: pedDb } = await supabaseAdmin
        .from("pedidos")
        .select("cliente_id")
        .eq("id", pedido_id)
        .eq("loja_id", loja_id)
        .maybeSingle();
      if (pedDb?.cliente_id) {
        clienteIdConsultar = pedDb.cliente_id;
      }
    }

    if (!clienteIdConsultar && telefone_destino) {
      const digitosTelefone = normalizarTelefoneBrasil(telefone_destino).replace(/^55/, "");
      const { data: cliBusca } = await supabaseAdmin
        .from("clientes")
        .select("id, whatsapp_ultima_interacao_cliente_em")
        .eq("loja_id", loja_id)
        .or(`whatsapp.ilike.%${digitosTelefone}%,telefone.ilike.%${digitosTelefone}%`)
        .limit(1)
        .maybeSingle();
      if (cliBusca?.whatsapp_ultima_interacao_cliente_em) {
        const diffMs = Date.now() - new Date(cliBusca.whatsapp_ultima_interacao_cliente_em).getTime();
        janela24hAberta = diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
      }
    } else if (clienteIdConsultar) {
      const { data: cli } = await supabaseAdmin
        .from("clientes")
        .select("whatsapp_ultima_interacao_cliente_em")
        .eq("loja_id", loja_id)
        .eq("id", clienteIdConsultar)
        .maybeSingle();

      if (cli?.whatsapp_ultima_interacao_cliente_em) {
        const diffMs = Date.now() - new Date(cli.whatsapp_ultima_interacao_cliente_em).getTime();
        janela24hAberta = diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
      }
    }

    if (!janela24hAberta && telefone_destino) {
      const digitosTelefone = normalizarTelefoneBrasil(telefone_destino).replace(/^55/, "");
      const { data: convBusca } = await supabaseAdmin
        .from("conversas_whatsapp")
        .select("ultima_mensagem_em")
        .eq("loja_id", loja_id)
        .or(`telefone_cliente.ilike.%${digitosTelefone}%,telefone_cliente.eq.${foneMeta}`)
        .order("ultima_mensagem_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (convBusca?.ultima_mensagem_em) {
        const diffMs = Date.now() - new Date(convBusca.ultima_mensagem_em).getTime();
        janela24hAberta = diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
      }
    }

    let erroMetaApiDetalhes: string | null = null;

    // ROTA 1: Janela de 24 Horas Aberta (Custo Zero via Service Conversation)
    if (janela24hAberta && possuiCredenciaisCloudApi) {
      const metaRes = await fetch(
        `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${metaAccessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: foneMeta,
            type: "text",
            text: { preview_url: false, body: mensagemTextoEfetiva },
          }),
        }
      );

      if (metaRes.ok) {
        const metaJson = await metaRes.json();
        return new Response(
          JSON.stringify({
            sucesso: true,
            modoEnvio: "auto_janela_24h",
            motivo: "janela_24h_gratuita",
            custoDebitado: 0,
            saldoRestante: saldoAtual,
            messageIdMeta: metaJson?.messages?.[0]?.id || null,
            urlManual,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const errJson1 = await metaRes.json().catch(() => null);
      const errMsg1 = errJson1?.error?.message || errJson1?.error?.error_user_msg || "";
      const errCode1 = errJson1?.error?.code ? `code=${errJson1.error.code}` : "";
      erroMetaApiDetalhes = `HTTP ${metaRes.status}${errCode1 ? ` (${errCode1})` : ""}${errMsg1 ? `: ${String(errMsg1).slice(0, 180)}` : ""}`;
    }

    // Fora da Janela de 24h (Disparo Tarifado na Carteira Pré-Paga)
    if (saldoAtual < tarifaDisparo) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: erroMetaApiDetalhes ? "erro_meta_api" : "saldo_insuficiente",
          detalheErro: erroMetaApiDetalhes,
          custoDebitado: 0,
          saldoRestante: saldoAtual,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ROTA 2: Disparo Tarifado via Meta Cloud API (Infraestrutura Compartilhada Rubi)
    if (possuiCredenciaisCloudApi) {

      const metaRes = await fetch(
        `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${metaAccessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payloadMeta),
        }
      );

      if (metaRes.ok) {
        const metaJson = await metaRes.json();
        const { data: rpcDebito } = await supabaseAdmin.rpc(
          "debitar_saldo_whatsapp_atomico",
          {
            p_loja_id: loja_id,
            p_valor_tarifa: tarifaDisparo,
            p_evento_gatilho: evento_gatilho,
            p_descricao:
              descricao_auditoria ||
              `Disparo automático WhatsApp (${evento_gatilho})`,
            p_pedido_id: pedido_id || null,
            p_cliente_id: cliente_id || null,
            p_usuario_id: usuario_id || null,
          }
        );

        const linhaDebito = Array.isArray(rpcDebito) ? rpcDebito[0] : rpcDebito;
        const novoSaldo = Number(linhaDebito?.saldo_posterior ?? Math.max(0, saldoAtual - tarifaDisparo));

        return new Response(
          JSON.stringify({
            sucesso: true,
            modoEnvio: "auto_tarifado",
            motivo: "disparo_cloud_api_tarifado",
            custoDebitado: tarifaDisparo,
            saldoRestante: novoSaldo,
            messageIdMeta: metaJson?.messages?.[0]?.id || null,
            urlManual,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const errJson2 = await metaRes.json().catch(() => null);
      const errMsg2 = errJson2?.error?.message || errJson2?.error?.error_user_msg || "";
      const errCode2 = errJson2?.error?.code ? `code=${errJson2.error.code}` : "";
      erroMetaApiDetalhes = `HTTP ${metaRes.status}${errCode2 ? ` (${errCode2})` : ""}${errMsg2 ? `: ${String(errMsg2).slice(0, 180)}` : ""}`;
    }

    // ROTA 3: Fallback Manual Gratuito (Sem Saldo, Automação Desligada ou Sem Cloud API)
    const motivoFallback = erroMetaApiDetalhes
      ? "erro_meta_api"
      : !loja.whatsapp_auto_ativo
        ? "automacao_desligada"
        : saldoAtual < tarifaDisparo
          ? "saldo_insuficiente"
          : "credenciais_cloud_api_ausentes";

    return new Response(
      JSON.stringify({
        sucesso: true,
        modoEnvio: "manual_link",
        motivo: motivoFallback,
        detalheErro: erroMetaApiDetalhes,
        custoDebitado: 0,
        saldoRestante: saldoAtual,
        urlManual,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const mensagemErro = err instanceof Error ? err.message : "Erro interno no motor de disparo.";
    console.error("[whatsapp-outbound-dispatch] Exceção:", mensagemErro);
    return new Response(
      JSON.stringify({
        sucesso: false,
        modoEnvio: "manual_link",
        motivo: "erro_interno",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
