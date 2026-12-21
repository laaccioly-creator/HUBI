// Supabase Edge Function: fiscal-criar-recarga-mp
// Gera cobrança Pix dinâmica no Mercado Pago para recarga da Carteira Fiscal Pré-Paga
// Deploy: npx supabase functions deploy fiscal-criar-recarga-mp

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { obterConfigMpPlataforma } from "../_shared/mpPlataformaConfig.ts";
import { obterConfigFiscalPlataforma } from "../_shared/fiscalProviderConfig.ts";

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

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<CriarRecargaFiscalPayload>;
    const lojaId = String(body.loja_id || "").trim();
    const valorRecarga = Number(body.valor_recarga || 0);
    const usuarioId = body.usuario_id || null;

    if (!lojaId || !Number.isFinite(valorRecarga) || valorRecarga <= 0) {
      return new Response(
        JSON.stringify({
          error: "Identificador da loja e valor de recarga válido são obrigatórios.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey);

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
      return new Response(
        JSON.stringify({
          error: "Não foi possível registrar a intenção de recarga na carteira fiscal.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const tokenFinal = configMp.mpAccessToken;
    if (!tokenFinal) {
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

    // Tenta criar Pix dinâmico direto (/v1/payments) para exibir QR Code no modal sem sair da tela
    const emailPagador =
      loja.email && String(loja.email).includes("@")
        ? String(loja.email).trim()
        : `fiscal_${loja.id.slice(0, 8)}@rubi.ia.br`;

    const pixPayload: Record<string, unknown> = {
      transaction_amount: valorLimpo,
      description: `Rubi - Recarga Carteira Fiscal`,
      payment_method_id: "pix",
      external_reference: externalReference,
      metadata: {
        tipo_cobranca: "fiscal_wallet",
        loja_id: loja.id,
        transacao_id: transacaoCriada.id,
      },
      payer: {
        email: emailPagador,
        first_name: String(loja.nome_fantasia || "Lojista").slice(0, 40),
      },
      ...(notificationUrl ? { notification_url: notificationUrl } : {}),
    };

    const mpPixRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenFinal}`,
        "X-Idempotency-Key": `fiscal-${transacaoCriada.id}`,
      },
      body: JSON.stringify(pixPayload),
    });

    const pixData = await mpPixRes.json().catch(() => ({}));
    const qrCode = pixData?.point_of_interaction?.transaction_data?.qr_code || null;
    const qrCodeBase64 =
      pixData?.point_of_interaction?.transaction_data?.qr_code_base64 || null;
    const ticketUrl =
      pixData?.point_of_interaction?.transaction_data?.ticket_url || null;

    if (mpPixRes.ok && pixData?.id && (qrCode || qrCodeBase64)) {
      await supabaseAdmin
        .from("loja_fiscal_transacoes")
        .update({ mp_payment_id: String(pixData.id) })
        .eq("id", transacaoCriada.id);

      return new Response(
        JSON.stringify({
          sucesso: true,
          transacao_id: transacaoCriada.id,
          mp_payment_id: String(pixData.id),
          qr_code: qrCode,
          qr_code_base64: qrCodeBase64,
          ticket_url: ticketUrl,
          modo: configMp.mpAmbiente,
          valor: valorLimpo,
          external_reference: externalReference,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fallback seguro: Checkout Pro preference caso /v1/payments Pix não retorne QR Code no ambiente atual
    const appUrlPadrao = configMp.urlPublicaSistema || "https://rubi.ia.br";
    const backUrlBase = String(body?.back_url || `${appUrlPadrao}/config?tab=fiscal`)
      .trim()
      .replace(/\/+$/, "");

    const prefPayload = {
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
      back_urls: {
        success: `${backUrlBase}&status=aprovado&transacao_id=${transacaoCriada.id}`,
        failure: `${backUrlBase}&status=falha&transacao_id=${transacaoCriada.id}`,
        pending: `${backUrlBase}&status=pendente&transacao_id=${transacaoCriada.id}`,
      },
      auto_return: "approved",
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
      return new Response(
        JSON.stringify({
          error:
            prefData?.message ||
            pixData?.message ||
            "Falha ao gerar cobrança Pix no Mercado Pago.",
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
    return new Response(
      JSON.stringify({
        error: "Ocorreu um erro inesperado ao iniciar a recarga da carteira fiscal.",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
