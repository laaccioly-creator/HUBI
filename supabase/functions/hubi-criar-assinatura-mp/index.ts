// Supabase Edge Function: hubi-criar-assinatura-mp
// Cria a preferência de checkout no Mercado Pago para o Plano Anual HUBI (R$ 598,80 / 12x R$ 49,90)
// Deploy: npx supabase functions deploy hubi-criar-assinatura-mp

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  consultarPerfilColetorMp,
  obterConfigMpPlataforma,
} from "../_shared/mpPlataformaConfig.ts";
import { resolverCredenciaisPlataforma } from "../_shared/credenciaisPlataforma.ts";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "hubi-criar-assinatura-mp", "/functions/v1/hubi-criar-assinatura-mp");
  let lojaIdCapturado: string | null = null;

  try {
    const body = await req.json().catch(() => ({}));

    // 0. Modo de validação de credencial MP do Super Admin
    if (body?.action === "testar_credencial") {
      let tokenParaTeste = String(body?.access_token || "").trim();
      if (!tokenParaTeste) {
        const ambienteAlvo = body?.ambiente === "sandbox" ? "sandbox" : "production";
        const { data: priv } = await supabaseAdmin
          .from("plataforma_credenciais_privadas")
          .select("mp_prod_access_token, mp_sandbox_access_token")
          .eq("id", 1)
          .maybeSingle();
        tokenParaTeste = String(
          (ambienteAlvo === "sandbox" ? priv?.mp_sandbox_access_token : priv?.mp_prod_access_token) || ""
        ).trim();
        if (!tokenParaTeste) {
          const configMp = await obterConfigMpPlataforma(supabaseAdmin);
          tokenParaTeste = configMp.mpAccessToken;
        }
      }

      if (!tokenParaTeste) {
        return new Response(
          JSON.stringify({
            sucesso: false,
            mensagem: "Informe o Access Token do Mercado Pago para validar a credencial.",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const perfil = await consultarPerfilColetorMp(tokenParaTeste);
      if (!perfil.ok) {
        return new Response(
          JSON.stringify({
            sucesso: false,
            mensagem: `Credencial rejeitada pelo Mercado Pago (HTTP ${perfil.status || "erro"}). Verifique o Access Token informado.`,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          sucesso: true,
          id: perfil.id,
          nome: perfil.nomeExibicao,
          email: perfil.email,
          nickname: perfil.nickname,
          is_test_user: perfil.isCollectorTestUser,
          mensagem: `Conta conectada: ${perfil.nomeExibicao}${perfil.email ? ` (${perfil.email})` : ""} • ${
            perfil.isCollectorTestUser ? "Usuário de Teste / Sandbox" : "Conta de Produção"
          }`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const loja_id = body?.loja_id;

    if (!loja_id) {
      return new Response(
        JSON.stringify({ error: "Identificador da loja (loja_id) é obrigatório." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    lojaIdCapturado = String(loja_id);

    // 1. Consulta dados cadastrais da loja
    const { data: loja, error: erroLoja } = await supabaseAdmin
      .from("lojas")
      .select("id, nome_fantasia, email, whatsapp, organizacao_id, slug_catalogo")
      .eq("id", loja_id)
      .maybeSingle();

    if (erroLoja || !loja) {
      return new Response(
        JSON.stringify({ error: "Loja não encontrada no sistema." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Parâmetros e Credenciais do Mercado Pago EXCLUSIVOS da plataforma (configuracoes_plataforma)
    const configMp = await obterConfigMpPlataforma(supabaseAdmin);
    const mpAccessToken = configMp.mpAccessToken;
    const parcelasMaximas = configMp.maxParcelasCartao;

    const modalidadeRaw = String(body?.modalidade || "credito_parcelado").trim();
    const modalidade: "vista_pix_debito" | "credito_parcelado" | "mensal_avulso" =
      modalidadeRaw === "vista_pix_debito" || modalidadeRaw === "mensal_avulso"
        ? modalidadeRaw
        : "credito_parcelado";

    // Valida promoção vigente no servidor no fuso America/Sao_Paulo
    const hojeBrIso = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const promoValidadeFim = configMp.promocaoValidadeFim;
    const promoDentroValidade = !promoValidadeFim || hojeBrIso <= promoValidadeFim;
    const promocaoVigente = Boolean(
      configMp.promocaoAssinaturaAtiva &&
        configMp.promocaoValorMensalAnual &&
        configMp.promocaoValorMensalAnual > 0 &&
        promoDentroValidade
    );

    const valorMensalVigente =
      promocaoVigente && configMp.promocaoValorMensalAnual
        ? configMp.promocaoValorMensalAnual
        : configMp.valorMensalAnual;

    const valorAnualVigente =
      promocaoVigente && configMp.promocaoValorMensalAnual
        ? Number((configMp.promocaoValorMensalAnual * 12).toFixed(2))
        : configMp.valorAnualTotal;

    const valorMensalAvulsoVigente =
      promocaoVigente && configMp.promocaoValorMensalAvulso && configMp.promocaoValorMensalAvulso > 0
        ? configMp.promocaoValorMensalAvulso
        : configMp.valorPlanoMensalAvulso;

    const descontoVista = Math.max(0, Math.min(100, configMp.descontoPixPercentual || 0));
    const valorVistaPixDebito = Number((valorAnualVigente * (1 - descontoVista / 100)).toFixed(2));

    if (modalidade === "mensal_avulso" && (!valorMensalAvulsoVigente || valorMensalAvulsoVigente <= 0)) {
      return new Response(
        JSON.stringify({ error: "Plano Mensal Avulso não está habilitado nas configurações da plataforma." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let valorCobradoFinal = valorAnualVigente;
    let valorMensalAudit = valorMensalVigente;
    let parcelasAudit = parcelasMaximas;
    let cicloMesesAudit = 12;
    let tituloPreferencia = `Rubi PDV - Licenca Anual ${loja.nome_fantasia || ""}`.trim();
    let paymentMethodsConfig: Record<string, any> = {
      installments: parcelasMaximas,
    };

    if (modalidade === "vista_pix_debito") {
      valorCobradoFinal = valorVistaPixDebito;
      valorMensalAudit = Number((valorVistaPixDebito / 12).toFixed(2));
      parcelasAudit = 1;
      cicloMesesAudit = 12;
      tituloPreferencia = `Rubi PDV - Licenca Anual a Vista (${configMp.aceitaCartaoDebito ? "PIX/Debito" : "PIX"}) ${loja.nome_fantasia || ""}`.trim();
      const excludedTypes = [{ id: "credit_card" }, { id: "ticket" }, { id: "atm" }];
      if (!configMp.aceitaCartaoDebito) {
        excludedTypes.push({ id: "debit_card" }, { id: "prepaid_card" });
      }
      paymentMethodsConfig = {
        installments: 1,
        excluded_payment_types: excludedTypes,
      };
    } else if (modalidade === "mensal_avulso") {
      valorCobradoFinal = valorMensalAvulsoVigente;
      valorMensalAudit = valorMensalAvulsoVigente;
      parcelasAudit = 1;
      cicloMesesAudit = 1;
      tituloPreferencia = `Rubi PDV - Plano Mensal Avulso ${loja.nome_fantasia || ""}`.trim();
      const excludedTypes: Array<{ id: string }> = [{ id: "ticket" }, { id: "atm" }];
      if (!configMp.aceitaCartaoDebito) {
        excludedTypes.push({ id: "debit_card" });
      }
      paymentMethodsConfig = {
        installments: 1,
        excluded_payment_types: excludedTypes,
      };
    } else {
      valorCobradoFinal = valorAnualVigente;
      valorMensalAudit = valorMensalVigente;
      parcelasAudit = parcelasMaximas;
      cicloMesesAudit = 12;
      paymentMethodsConfig = {
        installments: parcelasMaximas,
        excluded_payment_types: [
          { id: "debit_card" },
          { id: "ticket" },
          { id: "bank_transfer" },
          { id: "atm" },
          { id: "prepaid_card" },
        ],
      };
    }

    if (!mpAccessToken) {
      console.error("[hubi-criar-assinatura-mp] Access Token do Mercado Pago da plataforma não configurado.");
      await log.error({
        lojaId: loja.id,
        contexto: "token_mp_ausente",
        codigoErro: "MP_TOKEN_AUSENTE",
        mensagem: "Access Token do Mercado Pago da plataforma não configurado.",
      });
      return new Response(
        JSON.stringify({ error: "Gateway de pagamento da plataforma em manutenção ou credenciais não configuradas." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2.1 Identificação do perfil do coletor e ambiente configurado pelo Super Admin
    const perfilColetor = await consultarPerfilColetorMp(mpAccessToken);
    const isCollectorTestUser = perfilColetor.isCollectorTestUser;
    const isSandboxMode = configMp.mpAmbiente === "sandbox";
    const appUrlPadrao =
      String(
        configMp.urlPublicaSistema ||
        Deno.env.get("APP_URL") ||
        Deno.env.get("VITE_APP_URL") ||
        ""
      )
        .trim()
        .replace(/\/+$/, "");
    const backUrlBase = String(body?.back_url || (appUrlPadrao ? `${appUrlPadrao}/dashboard` : "")).trim().replace(/\/+$/, "");

    // 2.2 Payload Canônico da Preferência Checkout Pro (preço e meios restritos calculados no servidor)
    const preferencePayload: Record<string, any> = {
      items: [
        {
          title: tituloPreferencia,
          quantity: 1,
          currency_id: "BRL",
          unit_price: Number(Number(valorCobradoFinal).toFixed(2)),
        },
      ],
      payment_methods: paymentMethodsConfig,
      external_reference: String(loja.id),
      back_urls: {
        success: `${backUrlBase}?status=aprovado&assinatura=sucesso&loja_id=${loja.id}`,
        failure: `${backUrlBase}?status=falha&assinatura=falha&loja_id=${loja.id}`,
        pending: `${backUrlBase}?status=pendente&assinatura=pendente&loja_id=${loja.id}`,
      },
      auto_return: "approved",
    };

    const tokenPrefix = configMp.mpTokenPrefixo;

    console.log("[hubi-criar-assinatura-mp][MP DIAGNÓSTICO] Credencial e ambiente:", {
      origem_credencial: configMp.mpTokenOrigem,
      token_prefix: tokenPrefix,
      mp_ambiente: configMp.mpAmbiente,
      is_sandbox: isSandboxMode,
      collector_id: perfilColetor.id,
      conta_coletora_teste: isCollectorTestUser,
    });

    console.log(
      "[hubi-criar-assinatura-mp][MP DIAGNÓSTICO] Payload enviado para POST /checkout/preferences:",
      JSON.stringify(preferencePayload, null, 2)
    );

    // 3. Chamada à API Oficial do Mercado Pago para gerar a preferência de checkout
    const mpResponse = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${mpAccessToken}`,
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

    console.log("[hubi-criar-assinatura-mp][MP DIAGNÓSTICO] Resposta Mercado Pago:", {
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
      conta_coletora_teste: isCollectorTestUser,
      payload_enviado: preferencePayload,
      status_http_mp: mpResponse.status,
      resposta_mp: prefData,
    };

    if (!mpResponse.ok || !prefData?.id) {
      console.error("[hubi-criar-assinatura-mp] Erro do Mercado Pago:", mpResponse.status, prefData);
      await log.error({
        lojaId: loja.id,
        contexto: "criar_preferencia_mp",
        codigoErro: `MP_HTTP_${mpResponse.status}`,
        mensagem: `Erro ao criar preferência de assinatura no Mercado Pago: ${prefData?.message || "sem detalhes"}`,
      });
      return new Response(
        JSON.stringify({
          error: prefData?.message || "Falha na comunicação com o Mercado Pago ao gerar fatura.",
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

    // 4. Registra histórico auditado na tabela public.hubi_assinaturas_pagamentos
    if (loja.organizacao_id) {
      const { error: erroAudit } = await supabaseAdmin
        .from("hubi_assinaturas_pagamentos")
        .insert({
          loja_id: loja.id,
          organizacao_id: loja.organizacao_id,
          mp_preference_id: prefData.id,
          status_pagamento: "pendente",
          valor_total: valorCobradoFinal,
          valor_mensal_referencia: valorMensalAudit,
          parcelas: parcelasAudit,
          ciclo_meses: cicloMesesAudit,
          link_checkout: checkoutUrlFinal,
        });

      if (erroAudit) {
        console.warn("[hubi-criar-assinatura-mp] Falha ao registrar log de auditoria pendente:", erroAudit.message);
        await log.warn({
          lojaId: loja.id,
          contexto: "registrar_fatura_pendente",
          codigoErro: erroAudit.code || "ASSINATURA_AUDIT_WARN",
          erro: erroAudit,
        });
      }
    }

    // 5. Salva a preferência recente na loja
    await supabaseAdmin
      .from("lojas")
      .update({ mp_preference_id: prefData.id })
      .eq("id", loja.id);

    return new Response(
      JSON.stringify({
        preference_id: prefData.id,
        init_point: checkoutUrlFinal,
        checkout_url: checkoutUrlFinal,
        sandbox_init_point: prefData.sandbox_init_point,
        modo: configMp.mpAmbiente,
        is_sandbox: isSandboxMode,
        conta_coletora_teste: isCollectorTestUser,
        token_prefix: tokenPrefix,
        diagnostico_mp: diagnosticoMp,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("[hubi-criar-assinatura-mp] Exceção:", err);
    await log.fatal({
      lojaId: lojaIdCapturado,
      contexto: "excecao_criar_assinatura",
      codigoErro: "MP_ASSINATURA_FATAL",
      mensagem: "Exceção não tratada ao criar assinatura Mercado Pago.",
      erro: err,
    });
    return new Response(
      JSON.stringify({ error: "Ocorreu um erro interno ao processar a assinatura. Tente novamente." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
