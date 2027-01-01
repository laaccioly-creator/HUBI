// Supabase Edge Function: fiscal-criar-recarga-mp
// Gera cobrança Pix dinâmica no Mercado Pago para recarga da Carteira Fiscal Pré-Paga
// Deploy: npx supabase functions deploy fiscal-criar-recarga-mp

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { obterConfigMpPlataforma } from "../_shared/mpPlataformaConfig.ts";
import { obterConfigFiscalPlataforma } from "../_shared/fiscalProviderConfig.ts";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface CriarRecargaFiscalPayload {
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
  const log = criarLoggerEdge(supabaseAdmin, "fiscal-criar-recarga-mp", "/functions/v1/fiscal-criar-recarga-mp");
  let lojaIdCapturado: string | null = null;
  let usuarioIdCapturado: string | null = null;

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<CriarRecargaFiscalPayload>;
    const lojaId = String(body.loja_id || "").trim();
    const valorRecarga = Number(body.valor_recarga || 0);
    const usuarioId = body.usuario_id || null;
    lojaIdCapturado = lojaId || null;
    usuarioIdCapturado = usuarioId;

    if (!lojaId || !Number.isFinite(valorRecarga) || valorRecarga <= 0) {
      return new Response(
        JSON.stringify({
          error: "Identificador da loja e valor de recarga válido são obrigatórios.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const [configMp, configFiscal] = await Promise.all([
      obterConfigMpPlataforma(supabaseAdmin),
      obterConfigFiscalPlataforma(supabaseAdmin),
    ]);

    const valorMinimo = configFiscal.valorMinimoRecarga;
    if (valorRecarga < valorMinimo) {
      return new Response(
        JSON.stringify({
          error: `O valor mínimo para recarga fiscal é de R$ ${valorMinimo.toFixed(2).replace(".", ",")}.`,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: loja, error: erroLoja } = await supabaseAdmin
      .from("lojas")
      .select("id, nome_fantasia, email, fiscal_saldo")
      .eq("id", lojaId)
      .maybeSingle();

    if (erroLoja || !loja) {
      return new Response(
        JSON.stringify({ error: "Loja não encontrada no sistema." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const saldoAtual = Number(loja.fiscal_saldo ?? 0);
    const valorLimpo = Number(valorRecarga.toFixed(2));

    const { data: transacaoCriada, error: erroTransacao } = await supabaseAdmin
      .from("loja_fiscal_transacoes")
      .insert({
        loja_id: loja.id,
        usuario_id: usuarioId,
        tipo: "recarga_pix",
        valor: valorLimpo,
        saldo_anterior: saldoAtual,
        saldo_posterior: saldoAtual,
        status_pagamento: "pendente",
        descricao: `Recarga Carteira Fiscal via Pix (R$ ${valorLimpo.toFixed(2).replace(".", ",")})`,
      })
      .select("id")
      .single();

    if (erroTransacao || !transacaoCriada) {
      console.error(
        "[fiscal-criar-recarga-mp] Falha ao registrar intenção no ledger:",
        erroTransacao?.message
      );
      await log.error({
        lojaId: loja.id,
        usuarioId,
        contexto: "inserir_ledger_fiscal",
        codigoErro: erroTransacao?.code || "FISCAL_LEDGER_ERROR",
        erro: erroTransacao,
      });
      return new Response(
        JSON.stringify({
          error: "Não foi possível registrar a intenção de recarga na carteira fiscal.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const tokenFinal = configMp.mpAccessToken;
    if (!tokenFinal) {
      await log.error({
        lojaId: loja.id,
        usuarioId,
        contexto: "token_mp_ausente",
        codigoErro: "MP_TOKEN_AUSENTE",
        mensagem: "Gateway Mercado Pago da plataforma não configurado para recarga fiscal.",
      });
      return new Response(
        JSON.stringify({
          error: "Gateway Mercado Pago da plataforma não configurado.",
          transacao_id: transacaoCriada.id,
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const externalReference = `fiscal_wallet:${loja.id}:${transacaoCriada.id}`;
    const notificationUrl = supabaseUrl
      ? `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/hubi-webhook-mp`
      : undefined;

    // Cria preferência oficial do Mercado Pago Checkout Pro (redirecionamento direto, sem QR intermediário)
    const backUrlBase = resolverBackUrlBaseSegura(
      body?.back_url,
      configMp.urlPublicaSistema,
      "/config?tab=fiscal"
    );
    const separadorQuery = backUrlBase.includes("?") ? "&" : "?";
    const backUrls = {
      success: `${backUrlBase}${separadorQuery}status=aprovado&transacao_id=${transacaoCriada.id}`,
      failure: `${backUrlBase}${separadorQuery}status=falha&transacao_id=${transacaoCriada.id}`,
      pending: `${backUrlBase}${separadorQuery}status=pendente&transacao_id=${transacaoCriada.id}`,
    };
    const podeUsarAutoReturn = isUrlPublicaHttps(backUrls.success);

    const emailPagador =
      loja.email && String(loja.email).includes("@")
        ? String(loja.email).trim()
        : undefined;

    const prefPayload: Record<string, unknown> = {
      items: [
        {
          title: "Rubi - Recarga Carteira Fiscal",
          quantity: 1,
          currency_id: "BRL",
          unit_price: valorLimpo,
        },
      ],
      external_reference: externalReference,
      metadata: {
        tipo_cobranca: "fiscal_wallet",
        loja_id: loja.id,
        transacao_id: transacaoCriada.id,
      },
      ...(emailPagador ? { payer: { email: emailPagador } } : {}),
      back_urls: backUrls,
      ...(podeUsarAutoReturn ? { auto_return: "approved" } : {}),
      ...(notificationUrl ? { notification_url: notificationUrl } : {}),
    };

    const mpPrefRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenFinal}`,
      },
      body: JSON.stringify(prefPayload),
    });

    const prefData = await mpPrefRes.json().catch(() => ({}));
    if (!mpPrefRes.ok || !prefData?.id) {
      await log.error({
        lojaId: loja.id,
        usuarioId,
        contexto: "criar_preferencia_recarga_fiscal",
        codigoErro: `MP_HTTP_${mpPrefRes.status}`,
        mensagem: `Erro ao criar preferência de recarga fiscal no Mercado Pago: ${prefData?.message || "sem detalhes"}`,
      });
      return new Response(
        JSON.stringify({
          error:
            prefData?.message ||
            "Falha ao gerar o link de pagamento no Mercado Pago.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const checkoutUrl =
      configMp.mpAmbiente === "sandbox"
        ? prefData.sandbox_init_point || prefData.init_point
        : prefData.init_point;

    await supabaseAdmin
      .from("loja_fiscal_transacoes")
      .update({ mp_payment_id: String(prefData.id) })
      .eq("id", transacaoCriada.id);

    return new Response(
      JSON.stringify({
        sucesso: true,
        transacao_id: transacaoCriada.id,
        preference_id: prefData.id,
        init_point: checkoutUrl,
        checkout_url: checkoutUrl,
        sandbox_init_point: prefData.sandbox_init_point,
        modo: configMp.mpAmbiente,
        valor: valorLimpo,
        external_reference: externalReference,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error(
      "[fiscal-criar-recarga-mp] Erro interno:",
      err instanceof Error ? err.message : "Erro"
    );
    await log.fatal({
      lojaId: lojaIdCapturado,
      usuarioId: usuarioIdCapturado,
      contexto: "excecao_recarga_fiscal",
      codigoErro: "MP_RECARGA_FISCAL_FATAL",
      mensagem: "Exceção não tratada ao criar recarga fiscal via Mercado Pago.",
      erro: err,
    });
    return new Response(
      JSON.stringify({
        error: "Ocorreu um erro inesperado ao iniciar a recarga da carteira fiscal.",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
