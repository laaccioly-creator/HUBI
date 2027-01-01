// Supabase Edge Function: hubi-criar-recarga-whatsapp-mp
// Gera cobrança Pix dinâmica no Mercado Pago para recarga da Carteira Pré-Paga de WhatsApp
// Deploy: npx supabase functions deploy hubi-criar-recarga-whatsapp-mp

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  consultarPerfilColetorMp,
  obterConfigMpPlataforma,
} from "../_shared/mpPlataformaConfig.ts";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface CriarRecargaPayload {
  loja_id: string;
  valor_recarga: number;
  usuario_id?: string | null;
  back_url?: string;
}

function isUrlPublicaHttps(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === "https:" &&
      host !== "localhost" &&
      host !== "127.0.0.1" &&
      !host.endsWith(".local")
    );
  } catch {
    return false;
  }
}

function resolverBackUrlBaseSegura(
  rawBackUrl: unknown,
  urlPublicaSistema: unknown,
  caminhoPadrao: string
): string {
  const candidata = String(rawBackUrl || "").trim().replace(/\/+$/, "");
  if (isUrlPublicaHttps(candidata)) return candidata;

  const publicaPlataforma = String(urlPublicaSistema || "").trim().replace(/\/+$/, "");
  if (isUrlPublicaHttps(publicaPlataforma)) {
    return `${publicaPlataforma}${caminhoPadrao}`;
  }

  const envUrl = String(Deno.env.get("APP_URL") || Deno.env.get("VITE_APP_URL") || "")
    .trim()
    .replace(/\/+$/, "");
  if (isUrlPublicaHttps(envUrl)) {
    return `${envUrl}${caminhoPadrao}`;
  }

  return "";
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "hubi-criar-recarga-whatsapp-mp", "/functions/v1/hubi-criar-recarga-whatsapp-mp");
  let lojaIdCapturado: string | null = null;
  let usuarioIdCapturado: string | null = null;

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<CriarRecargaPayload>;
    const lojaId = String(body.loja_id || "").trim();
    const valorRecarga = Number(body.valor_recarga || 0);
    const usuarioId = body.usuario_id || null;
    lojaIdCapturado = lojaId || null;
    usuarioIdCapturado = usuarioId;

    if (!lojaId || !Number.isFinite(valorRecarga) || valorRecarga <= 0) {
      return new Response(
        JSON.stringify({ error: "Identificador da loja e valor de recarga válido são obrigatórios." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. Consulta parâmetros globais e credenciais MP exclusivas da plataforma
    const configMp = await obterConfigMpPlataforma(supabaseAdmin);
    const valorMinimoRecarga = configMp.valorMinimoRecargaWhatsapp;

    if (valorRecarga < valorMinimoRecarga) {
      return new Response(
        JSON.stringify({
          error: `O valor mínimo para recarga de créditos WhatsApp é de R$ ${valorMinimoRecarga.toFixed(2).replace(".", ",")}.`,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Consulta dados da loja (saldo atual e dados cadastrais para o pagador)
    const { data: loja, error: erroLoja } = await supabaseAdmin
      .from("lojas")
      .select("id, nome_fantasia, email, whatsapp_saldo")
      .eq("id", lojaId)
      .maybeSingle();

    if (erroLoja || !loja) {
      return new Response(
        JSON.stringify({ error: "Loja não encontrada no sistema." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const tokenFinal = configMp.mpAccessToken;
    const saldoAtual = Number(loja.whatsapp_saldo ?? 0);

    // 3. Registra transação pendente no ledger auditável loja_whatsapp_transacoes
    const { data: transacaoCriada, error: erroTransacao } = await supabaseAdmin
      .from("loja_whatsapp_transacoes")
      .insert({
        loja_id: loja.id,
        usuario_id: usuarioId,
        tipo: "recarga_pix",
        evento_gatilho: "recarga_carteira_pix",
        valor: Number(valorRecarga.toFixed(2)),
        saldo_anterior: saldoAtual,
        saldo_posterior: saldoAtual,
        status_pagamento: "pendente",
        descricao: `Recarga de Créditos WhatsApp via Pix (R$ ${valorRecarga.toFixed(2).replace(".", ",")})`,
      })
      .select("id")
      .single();

    if (erroTransacao || !transacaoCriada) {
      console.error("[hubi-criar-recarga-whatsapp-mp] Falha ao criar registro no ledger:", erroTransacao?.message);
      await log.error({
        lojaId: loja.id,
        usuarioId,
        contexto: "inserir_ledger_whatsapp",
        codigoErro: erroTransacao?.code || "WPP_LEDGER_ERROR",
        erro: erroTransacao,
      });
      return new Response(
        JSON.stringify({ error: "Não foi possível registrar a intenção de recarga na carteira." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!tokenFinal) {
      await log.error({
        lojaId: loja.id,
        usuarioId,
        contexto: "token_mp_ausente",
        codigoErro: "MP_TOKEN_AUSENTE",
        mensagem: "Gateway Mercado Pago da plataforma não configurado para recarga WhatsApp.",
      });
      return new Response(
        JSON.stringify({
          error: "Gateway Mercado Pago da plataforma não configurado no painel Super Admin.",
          transacao_id: transacaoCriada.id,
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 4. Identificação do perfil do coletor e ambiente configurado pelo Super Admin
    const perfilColetor = await consultarPerfilColetorMp(tokenFinal);
    const isSandboxMode = configMp.mpAmbiente === "sandbox";
    const backUrlBase = resolverBackUrlBaseSegura(
      body?.back_url,
      configMp.urlPublicaSistema,
      "/dashboard"
    );
    const separadorQuery = backUrlBase.includes("?") ? "&" : "?";
    const backUrls = {
      success: `${backUrlBase}${separadorQuery}status=aprovado&recarga=sucesso&transacao_id=${transacaoCriada.id}`,
      failure: `${backUrlBase}${separadorQuery}status=falha&recarga=falha&transacao_id=${transacaoCriada.id}`,
      pending: `${backUrlBase}${separadorQuery}status=pendente&recarga=pendente&transacao_id=${transacaoCriada.id}`,
    };
    const podeUsarAutoReturn = isUrlPublicaHttps(backUrls.success);

    const externalReference = `whatsapp_wallet:${loja.id}:${transacaoCriada.id}`;
    const notificationUrl = supabaseUrl
      ? `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/hubi-webhook-mp`
      : undefined;

    // 5. Gera preferência oficial do Mercado Pago Checkout Pro (clone estrito de public.criar_link_mercado_pago do Catálogo Online)
    const preferencePayload: Record<string, any> = {
      items: [
        {
          title: "Rubi - Recarga Creditos WhatsApp",
          quantity: 1,
          currency_id: "BRL",
          unit_price: Number(valorRecarga.toFixed(2)),
        },
      ],
      external_reference: externalReference,
      metadata: {
        tipo_cobranca: "whatsapp_wallet",
        loja_id: loja.id,
        transacao_id: transacaoCriada.id,
      },
      back_urls: backUrls,
      ...(podeUsarAutoReturn ? { auto_return: "approved" } : {}),
      ...(notificationUrl ? { notification_url: notificationUrl } : {}),
    };

    const tokenPrefix = configMp.mpTokenPrefixo;

    console.log("[hubi-criar-recarga-whatsapp-mp][MP DIAGNÓSTICO] Credencial e ambiente:", {
      origem_credencial: configMp.mpTokenOrigem,
      token_prefix: tokenPrefix,
      mp_ambiente: configMp.mpAmbiente,
      is_sandbox: isSandboxMode,
      collector_id: perfilColetor.id,
      conta_coletora_teste: perfilColetor.isCollectorTestUser,
    });

    console.log(
      "[hubi-criar-recarga-whatsapp-mp][MP DIAGNÓSTICO] Payload enviado para POST /checkout/preferences:",
      JSON.stringify(preferencePayload, null, 2)
    );

    const mpResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenFinal}`,
      },
      body: JSON.stringify(preferencePayload),
    });

    const respText = await mpResponse.text();
    let prefData: any = {};
    try {
      prefData = JSON.parse(respText);
    } catch (_) {
      prefData = { raw: respText };
    }

    console.log("[hubi-criar-recarga-whatsapp-mp][MP DIAGNÓSTICO] Resposta Mercado Pago:", {
      status_http_mp: mpResponse.status,
      id: prefData?.id,
      collector_id: prefData?.collector_id,
      init_point: prefData?.init_point,
      sandbox_init_point: prefData?.sandbox_init_point,
      body: prefData,
    });

    const diagnosticoMp = {
      origem_credencial: configMp.mpTokenOrigem,
      token_prefix: tokenPrefix,
      mp_ambiente: configMp.mpAmbiente,
      is_sandbox: isSandboxMode,
      collector_id: perfilColetor.id || prefData?.collector_id || null,
      conta_coletora_teste: perfilColetor.isCollectorTestUser,
      payload_enviado: preferencePayload,
      status_http_mp: mpResponse.status,
      resposta_mp: prefData,
    };

    if (!mpResponse.ok || !prefData.id) {
      console.error("[hubi-criar-recarga-whatsapp-mp] Erro do Mercado Pago:", mpResponse.status, prefData);
      await log.error({
        lojaId: loja.id,
        usuarioId,
        contexto: "criar_preferencia_recarga_wpp",
        codigoErro: `MP_HTTP_${mpResponse.status}`,
        mensagem: `Erro ao criar preferência de recarga WhatsApp no Mercado Pago: ${prefData?.message || "sem detalhes"}`,
      });
      return new Response(
        JSON.stringify({
          error: prefData?.message || "Falha na comunicação com o Mercado Pago ao gerar fatura de recarga.",
          status_mp: mpResponse.status,
          detalhe_mp: prefData,
          diagnostico_mp: diagnosticoMp,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const checkoutUrlFinal = configMp.mpAmbiente === "sandbox"
      ? (prefData.sandbox_init_point || prefData.init_point)
      : prefData.init_point;

    // Vincula a preferência criada à transação no ledger
    await supabaseAdmin
      .from("loja_whatsapp_transacoes")
      .update({ mp_payment_id: prefData.id })
      .eq("id", transacaoCriada.id);

    return new Response(
      JSON.stringify({
        sucesso: true,
        transacao_id: transacaoCriada.id,
        preference_id: prefData.id,
        init_point: checkoutUrlFinal,
        checkout_url: checkoutUrlFinal,
        sandbox_init_point: prefData.sandbox_init_point,
        modo: configMp.mpAmbiente,
        is_sandbox: isSandboxMode,
        token_prefix: tokenPrefix,
        valor: Number(valorRecarga.toFixed(2)),
        external_reference: externalReference,
        diagnostico_mp: diagnosticoMp,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[hubi-criar-recarga-whatsapp-mp] Erro interno:", err instanceof Error ? err.message : "Erro");
    await log.fatal({
      lojaId: lojaIdCapturado,
      usuarioId: usuarioIdCapturado,
      contexto: "excecao_recarga_wpp",
      codigoErro: "MP_RECARGA_WPP_FATAL",
      mensagem: "Exceção não tratada ao criar recarga WhatsApp via Mercado Pago.",
      erro: err,
    });
    return new Response(
      JSON.stringify({ error: "Ocorreu um erro inesperado ao iniciar a recarga via Mercado Pago." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
