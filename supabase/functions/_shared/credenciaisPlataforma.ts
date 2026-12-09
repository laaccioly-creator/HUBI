// supabase/functions/_shared/credenciaisPlataforma.ts
// Resolvedor centralizado de ambiente global (production | sandbox) e credenciais privadas da plataforma.
// Consulta public.configuracoes_plataforma (id=1) e public.plataforma_credenciais_privadas (id=1),
// com fallback seguro para variáveis de ambiente (Deno.env) durante a transição.

export type AmbienteGlobalPlataforma = "production" | "sandbox";

export type OrigemCredencial =
  | "plataforma_credenciais_privadas"
  | "configuracoes_plataforma_legado"
  | "env_fallback"
  | "loja"
  | "ausente";

export interface CredenciaisPlataformaResolvidas {
  ambienteGlobal: AmbienteGlobalPlataforma;
  isSandbox: boolean;
  urlPublicaSistema: string;
  mercadoPago: {
    ambienteLegado: "producao" | "sandbox";
    publicKey: string | null;
    accessToken: string;
    webhookSecret: string | null;
    origem: OrigemCredencial;
    tokenPrefixo: string;
  };
  mercadoLivre: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    stateHmacSecret: string;
    origem: OrigemCredencial;
  };
  shopee: {
    apiBase: string;
    partnerId: string;
    partnerKey: string;
    redirectUri: string;
    stateHmacSecret: string;
    origem: OrigemCredencial;
  };
  uberSandbox: {
    clientId: string;
    clientSecret: string;
    customerId: string;
    apiBase: "https://sandbox-api.uber.com";
    origem: OrigemCredencial;
  };
  melhorEnvioSandbox: {
    token: string;
    apiBase: "https://sandbox.melhorenvio.com.br";
    origem: OrigemCredencial;
  };
  comercial: {
    valorMensalAnual: number;
    valorAnualTotal: number;
    valorPlanoMensalAvulso: number;
    maxParcelasCartao: number;
    parcelasSemJuros: number;
    aceitaCartaoDebito: boolean;
    descontoPixPercentual: number;
    valorMinimoRecargaWhatsapp: number;
    promocaoAssinaturaAtiva: boolean;
    promocaoTitulo: string | null;
    promocaoValorMensalAnual: number | null;
    promocaoValorAnualTotal: number | null;
    promocaoValorMensalAvulso: number | null;
    promocaoValidadeFim: string | null;
  };
}

export function obterPrefixoTokenMascarado(token: string): string {
  const limpo = (token || "").trim();
  if (!limpo) return "AUSENTE";
  if (limpo.startsWith("TEST-")) return "TEST-***";
  if (limpo.startsWith("APP_USR-")) return "APP_USR-***";
  return `${limpo.slice(0, 6)}***`;
}

function limparTexto(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function normalizarUrlPublica(urlRaw: unknown, supabaseEnvUrl?: string): string {
  const candidatos = [
    limparTexto(urlRaw),
    limparTexto(Deno.env.get("APP_URL")),
    limparTexto(Deno.env.get("FRONTEND_URL")),
    limparTexto(Deno.env.get("HUBI_FRONTEND_URL")),
    limparTexto(Deno.env.get("VITE_APP_URL")),
    "https://rubi.ia.br",
  ];

  for (const c of candidatos) {
    if (c && /^https?:\/\//i.test(c) && !c.toLowerCase().includes("hubi-studio.ai.studio")) {
      return c.replace(/\/+$/, "");
    }
  }
  void supabaseEnvUrl;
  return "https://rubi.ia.br";
}

const COLUNAS_CONFIG_PLATAFORMA =
  "ambiente_global, mp_ambiente, url_publica_sistema, mp_public_key, mp_access_token, mp_webhook_secret, valor_anual_total, valor_mensal_anual, valor_plano_mensal_avulso, max_parcelas_cartao, parcelas_sem_juros, aceita_cartao_debito, desconto_pix_percentual, valor_minimo_recarga_whatsapp, promocao_assinatura_ativa, promocao_titulo, promocao_valor_mensal_anual, promocao_valor_anual_total, promocao_valor_mensal_avulso, promocao_validade_fim";

const COLUNAS_CONFIG_LEGADO =
  "mp_ambiente, mp_access_token, mp_public_key, mp_webhook_secret, valor_anual_total, valor_mensal_anual, valor_plano_mensal_avulso, max_parcelas_cartao, parcelas_sem_juros, aceita_cartao_debito, desconto_pix_percentual, valor_minimo_recarga_whatsapp";

const COLUNAS_CREDENCIAIS_PRIVADAS =
  "mp_prod_public_key, mp_prod_access_token, mp_prod_webhook_secret, ml_prod_client_id, ml_prod_client_secret, shopee_prod_partner_id, shopee_prod_partner_key, mp_sandbox_public_key, mp_sandbox_access_token, mp_sandbox_webhook_secret, ml_sandbox_client_id, ml_sandbox_client_secret, shopee_sandbox_partner_id, shopee_sandbox_partner_key, uber_sandbox_client_id, uber_sandbox_client_secret, uber_sandbox_customer_id, melhor_envio_sandbox_token";

export async function resolverCredenciaisPlataforma(
  supabaseAdmin: any,
  opcoes?: { supabaseUrl?: string }
): Promise<CredenciaisPlataformaResolvidas> {
  const supabaseUrl = limparTexto(opcoes?.supabaseUrl || Deno.env.get("SUPABASE_URL")).replace(/\/+$/, "");

  const [resCfgInicial, resPriv] = await Promise.all([
    supabaseAdmin
      .from("configuracoes_plataforma")
      .select(COLUNAS_CONFIG_PLATAFORMA)
      .eq("id", 1)
      .maybeSingle(),
    supabaseAdmin
      .from("plataforma_credenciais_privadas")
      .select(COLUNAS_CREDENCIAIS_PRIVADAS)
      .eq("id", 1)
      .maybeSingle(),
  ]);

  let cfg = resCfgInicial?.data ?? null;
  if (resCfgInicial?.error) {
    const fallbackCfg = await supabaseAdmin
      .from("configuracoes_plataforma")
      .select(COLUNAS_CONFIG_LEGADO)
      .eq("id", 1)
      .maybeSingle();
    cfg = fallbackCfg?.data ?? null;
  }

  const priv = resPriv?.error ? null : (resPriv?.data ?? null);

  const ambienteGlobal: AmbienteGlobalPlataforma =
    cfg?.ambiente_global === "sandbox" ||
    (!cfg?.ambiente_global && cfg?.mp_ambiente === "sandbox")
      ? "sandbox"
      : "production";

  const isSandbox = ambienteGlobal === "sandbox";
  const urlPublicaSistema = normalizarUrlPublica(cfg?.url_publica_sistema, supabaseUrl);

  // -------------------------------------------------------------------------
  // 1. Mercado Pago Plataforma
  // -------------------------------------------------------------------------
  const legadoToken = limparTexto(cfg?.mp_access_token);
  const legadoPublicKey = limparTexto(cfg?.mp_public_key);
  const legadoWebhookSecret = limparTexto(cfg?.mp_webhook_secret);
  const legadoEhTeste = legadoToken.startsWith("TEST-") || legadoPublicKey.startsWith("TEST-");

  let mpAccessToken = "";
  let mpPublicKey = "";
  let mpWebhookSecret = "";
  let mpOrigem: OrigemCredencial = "ausente";

  if (isSandbox) {
    const privToken = limparTexto(priv?.mp_sandbox_access_token);
    const privPub = limparTexto(priv?.mp_sandbox_public_key);
    const privSec = limparTexto(priv?.mp_sandbox_webhook_secret);
    const envToken = limparTexto(
      Deno.env.get("MP_SANDBOX_ACCESS_TOKEN") ||
      Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN") ||
      Deno.env.get("MERCADOPAGO_ACCESS_TOKEN")
    );
    const envPub = limparTexto(Deno.env.get("MP_SANDBOX_PUBLIC_KEY"));
    const envSec = limparTexto(Deno.env.get("MP_SANDBOX_WEBHOOK_SECRET"));

    if (privToken) {
      mpAccessToken = privToken;
      mpOrigem = "plataforma_credenciais_privadas";
    } else if (legadoToken && legadoEhTeste) {
      mpAccessToken = legadoToken;
      mpOrigem = "configuracoes_plataforma_legado";
    } else if (envToken) {
      mpAccessToken = envToken;
      mpOrigem = "env_fallback";
    }

    mpPublicKey = privPub || (legadoEhTeste ? legadoPublicKey : "") || envPub;
    mpWebhookSecret = privSec || (legadoEhTeste ? legadoWebhookSecret : "") || envSec;
  } else {
    const privToken = limparTexto(priv?.mp_prod_access_token);
    const privPub = limparTexto(priv?.mp_prod_public_key);
    const privSec = limparTexto(priv?.mp_prod_webhook_secret);
    const envToken = limparTexto(
      Deno.env.get("MP_PROD_ACCESS_TOKEN") ||
      Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN") ||
      Deno.env.get("MERCADOPAGO_ACCESS_TOKEN")
    );
    const envPub = limparTexto(Deno.env.get("MP_PROD_PUBLIC_KEY"));
    const envSec = limparTexto(Deno.env.get("MP_PROD_WEBHOOK_SECRET"));

    if (privToken) {
      mpAccessToken = privToken;
      mpOrigem = "plataforma_credenciais_privadas";
    } else if (legadoToken && !legadoEhTeste) {
      mpAccessToken = legadoToken;
      mpOrigem = "configuracoes_plataforma_legado";
    } else if (envToken) {
      mpAccessToken = envToken;
      mpOrigem = "env_fallback";
    }

    mpPublicKey = privPub || (!legadoEhTeste ? legadoPublicKey : "") || envPub;
    mpWebhookSecret = privSec || (!legadoEhTeste ? legadoWebhookSecret : "") || envSec;
  }

  // -------------------------------------------------------------------------
  // 2. Mercado Livre
  // -------------------------------------------------------------------------
  const mlPrivId = limparTexto(isSandbox ? priv?.ml_sandbox_client_id : priv?.ml_prod_client_id);
  const mlPrivSecret = limparTexto(isSandbox ? priv?.ml_sandbox_client_secret : priv?.ml_prod_client_secret);
  const mlEnvId = limparTexto(
    isSandbox
      ? Deno.env.get("ML_SANDBOX_CLIENT_ID") || Deno.env.get("ML_APP_ID")
      : Deno.env.get("ML_APP_ID")
  );
  const mlEnvSecret = limparTexto(
    isSandbox
      ? Deno.env.get("ML_SANDBOX_CLIENT_SECRET") || Deno.env.get("ML_CLIENT_SECRET")
      : Deno.env.get("ML_CLIENT_SECRET")
  );

  const mlClientId = mlPrivId || mlEnvId;
  const mlClientSecret = mlPrivSecret || mlEnvSecret;
  const mlOrigem: OrigemCredencial =
    mlPrivId && mlPrivSecret
      ? "plataforma_credenciais_privadas"
      : mlClientId && mlClientSecret
        ? "env_fallback"
        : "ausente";

  const mlRedirectUri =
    limparTexto(Deno.env.get("ML_REDIRECT_URI")) ||
    (supabaseUrl ? `${supabaseUrl}/functions/v1/ml-oauth` : "");
  const mlStateHmacSecret =
    limparTexto(Deno.env.get("ML_STATE_HMAC_SECRET")) ||
    mlClientSecret ||
    "hubi-ml-secret-salt";

  // -------------------------------------------------------------------------
  // 3. Shopee Partner
  // -------------------------------------------------------------------------
  const shopeeApiBase = isSandbox
    ? "https://partner.test-stable.shopeemobile.com"
    : (limparTexto(Deno.env.get("SHOPEE_API_BASE")) || "https://partner.shopeemobile.com").replace(/\/$/, "");

  const spPrivId = limparTexto(isSandbox ? priv?.shopee_sandbox_partner_id : priv?.shopee_prod_partner_id);
  const spPrivKey = limparTexto(isSandbox ? priv?.shopee_sandbox_partner_key : priv?.shopee_prod_partner_key);
  const spEnvId = limparTexto(
    isSandbox
      ? Deno.env.get("SHOPEE_SANDBOX_PARTNER_ID") || Deno.env.get("SHOPEE_PARTNER_ID")
      : Deno.env.get("SHOPEE_PARTNER_ID")
  );
  const spEnvKey = limparTexto(
    isSandbox
      ? Deno.env.get("SHOPEE_SANDBOX_PARTNER_KEY") || Deno.env.get("SHOPEE_PARTNER_KEY")
      : Deno.env.get("SHOPEE_PARTNER_KEY")
  );

  const spPartnerId = spPrivId || spEnvId;
  const spPartnerKey = spPrivKey || spEnvKey;
  const spOrigem: OrigemCredencial =
    spPrivId && spPrivKey
      ? "plataforma_credenciais_privadas"
      : spPartnerId && spPartnerKey
        ? "env_fallback"
        : "ausente";

  const spRedirectUri =
    limparTexto(Deno.env.get("SHOPEE_REDIRECT_URI")) ||
    (supabaseUrl ? `${supabaseUrl}/functions/v1/shopee-oauth` : "");
  const spStateHmacSecret =
    limparTexto(Deno.env.get("SHOPEE_STATE_HMAC_SECRET")) ||
    spPartnerKey ||
    "hubi-shopee-state-salt";

  // -------------------------------------------------------------------------
  // 4. Uber Direct Sandbox & Melhor Envio Sandbox
  // -------------------------------------------------------------------------
  const uberSbxPrivId = limparTexto(priv?.uber_sandbox_client_id);
  const uberSbxPrivSec = limparTexto(priv?.uber_sandbox_client_secret);
  const uberSbxPrivCust = limparTexto(priv?.uber_sandbox_customer_id);
  const uberSbxEnvId = limparTexto(Deno.env.get("UBER_SANDBOX_CLIENT_ID") || Deno.env.get("UBER_CLIENT_ID"));
  const uberSbxEnvSec = limparTexto(Deno.env.get("UBER_SANDBOX_CLIENT_SECRET") || Deno.env.get("UBER_CLIENT_SECRET"));
  const uberSbxEnvCust = limparTexto(Deno.env.get("UBER_SANDBOX_CUSTOMER_ID") || Deno.env.get("UBER_CUSTOMER_ID"));

  const uberClientId = uberSbxPrivId || uberSbxEnvId;
  const uberClientSecret = uberSbxPrivSec || uberSbxEnvSec;
  const uberCustomerId = uberSbxPrivCust || uberSbxEnvCust;
  const uberOrigem: OrigemCredencial =
    uberSbxPrivId && uberSbxPrivSec && uberSbxPrivCust
      ? "plataforma_credenciais_privadas"
      : uberClientId && uberClientSecret && uberCustomerId
        ? "env_fallback"
        : "ausente";

  const meSbxPrivToken = limparTexto(priv?.melhor_envio_sandbox_token);
  const meSbxEnvToken = limparTexto(Deno.env.get("MELHOR_ENVIO_SANDBOX_TOKEN"));
  const meToken = meSbxPrivToken || meSbxEnvToken;
  const meOrigem: OrigemCredencial = meSbxPrivToken
    ? "plataforma_credenciais_privadas"
    : meSbxEnvToken
      ? "env_fallback"
      : "ausente";

  // -------------------------------------------------------------------------
  // 5. Parâmetros Comerciais
  // -------------------------------------------------------------------------
  const valorMensalRaw = Number(cfg?.valor_mensal_anual);
  const valorMensalAnual =
    Number.isFinite(valorMensalRaw) && valorMensalRaw > 0
      ? Number(valorMensalRaw.toFixed(2))
      : 49.90;

  const valorAnualRaw = Number(cfg?.valor_anual_total);
  const valorAnualTotal =
    Number.isFinite(valorMensalRaw) && valorMensalRaw > 0
      ? Number((valorMensalAnual * 12).toFixed(2))
      : Number.isFinite(valorAnualRaw) && valorAnualRaw > 0
        ? Number(valorAnualRaw.toFixed(2))
        : 598.80;

  const maxParcelasRaw = Number(cfg?.max_parcelas_cartao);
  const maxParcelasCartao =
    Number.isFinite(maxParcelasRaw) && maxParcelasRaw >= 1
      ? Math.trunc(maxParcelasRaw)
      : 12;

  const semJurosRaw = Number(cfg?.parcelas_sem_juros);
  const parcelasSemJuros =
    Number.isFinite(semJurosRaw) && semJurosRaw >= 1
      ? Math.trunc(semJurosRaw)
      : maxParcelasCartao;

  const descontoPixRaw = Number(cfg?.desconto_pix_percentual);
  const descontoPixPercentual =
    Number.isFinite(descontoPixRaw) && descontoPixRaw >= 0
      ? Number(descontoPixRaw.toFixed(2))
      : 5.00;

  const minRecargaRaw = Number(cfg?.valor_minimo_recarga_whatsapp);
  const valorMinimoRecargaWhatsapp =
    Number.isFinite(minRecargaRaw) && minRecargaRaw > 0
      ? Number(minRecargaRaw.toFixed(2))
      : 10.00;

  const mensalAvulsoRaw = Number(cfg?.valor_plano_mensal_avulso);
  const valorPlanoMensalAvulso =
    Number.isFinite(mensalAvulsoRaw) && mensalAvulsoRaw >= 0
      ? Number(mensalAvulsoRaw.toFixed(2))
      : 69.90;

  const promoMensalAnualRaw = Number(cfg?.promocao_valor_mensal_anual);
  const promocaoValorMensalAnual =
    Number.isFinite(promoMensalAnualRaw) && promoMensalAnualRaw > 0
      ? Number(promoMensalAnualRaw.toFixed(2))
      : null;

  const promocaoValorAnualTotal =
    promocaoValorMensalAnual !== null
      ? Number((promocaoValorMensalAnual * 12).toFixed(2))
      : null;

  const promoMensalAvulsoRaw = Number(cfg?.promocao_valor_mensal_avulso);
  const promocaoValorMensalAvulso =
    Number.isFinite(promoMensalAvulsoRaw) && promoMensalAvulsoRaw > 0
      ? Number(promoMensalAvulsoRaw.toFixed(2))
      : null;

  const promoValidadeStr = limparTexto(cfg?.promocao_validade_fim).slice(0, 10) || null;

  return {
    ambienteGlobal,
    isSandbox,
    urlPublicaSistema,
    mercadoPago: {
      ambienteLegado: isSandbox ? "sandbox" : "producao",
      publicKey: mpPublicKey || null,
      accessToken: mpAccessToken,
      webhookSecret: mpWebhookSecret || null,
      origem: mpOrigem,
      tokenPrefixo: obterPrefixoTokenMascarado(mpAccessToken),
    },
    mercadoLivre: {
      clientId: mlClientId,
      clientSecret: mlClientSecret,
      redirectUri: mlRedirectUri,
      stateHmacSecret: mlStateHmacSecret,
      origem: mlOrigem,
    },
    shopee: {
      apiBase: shopeeApiBase,
      partnerId: spPartnerId,
      partnerKey: spPartnerKey,
      redirectUri: spRedirectUri,
      stateHmacSecret: spStateHmacSecret,
      origem: spOrigem,
    },
    uberSandbox: {
      clientId: uberClientId,
      clientSecret: uberClientSecret,
      customerId: uberCustomerId,
      apiBase: "https://sandbox-api.uber.com",
      origem: uberOrigem,
    },
    melhorEnvioSandbox: {
      token: meToken,
      apiBase: "https://sandbox.melhorenvio.com.br",
      origem: meOrigem,
    },
    comercial: {
      valorMensalAnual,
      valorAnualTotal,
      valorPlanoMensalAvulso,
      maxParcelasCartao,
      parcelasSemJuros,
      aceitaCartaoDebito: cfg?.aceita_cartao_debito !== false,
      descontoPixPercentual,
      valorMinimoRecargaWhatsapp,
      promocaoAssinaturaAtiva: Boolean(cfg?.promocao_assinatura_ativa),
      promocaoTitulo: limparTexto(cfg?.promocao_titulo) || null,
      promocaoValorMensalAnual,
      promocaoValorAnualTotal,
      promocaoValorMensalAvulso,
      promocaoValidadeFim: promoValidadeStr,
    },
  };
}
