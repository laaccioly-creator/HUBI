// supabase/functions/_shared/fiscalProviderConfig.ts
// Resolvedor centralizado de configurações e credenciais privadas do Módulo Fiscal.
// Credenciais sensíveis residem exclusivamente em plataforma_credenciais_privadas (id = 1).

export type AmbienteFiscalPlataforma = "homologacao" | "producao";

export interface ConfigFiscalPlataformaResolvida {
  provedor: string;
  ambiente: AmbienteFiscalPlataforma;
  custoEmissaoNota: number;
  valorMinimoRecarga: number;
  franquiaNotasMensal: number;
  apiKey: string;
  apiSecret: string;
  apiBaseUrl: string;
}

function limparTexto(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

export async function obterConfigFiscalPlataforma(
  supabaseAdmin: any
): Promise<ConfigFiscalPlataformaResolvida> {
  const [cfgRes, privRes] = await Promise.all([
    supabaseAdmin
      .from("configuracoes_plataforma")
      .select(
        "custo_emissao_nota_fiscal, valor_minimo_recarga_fiscal, fiscal_provedor, fiscal_ambiente, franquia_notas_mensal, ambiente_global"
      )
      .eq("id", 1)
      .maybeSingle(),
    supabaseAdmin
      .from("plataforma_credenciais_privadas")
      .select(
        "fiscal_prod_api_key, fiscal_prod_api_secret, fiscal_sandbox_api_key, fiscal_sandbox_api_secret"
      )
      .eq("id", 1)
      .maybeSingle(),
  ]);

  const cfg = cfgRes?.data || {};
  const priv = privRes?.error ? {} : privRes?.data || {};

  const ambiente: AmbienteFiscalPlataforma =
    cfg.fiscal_ambiente === "producao" ? "producao" : "homologacao";
  const ehProducao = ambiente === "producao";

  const provedor = limparTexto(cfg.fiscal_provedor) || "inotafiscal";
  const ehINotaFiscal = provedor.toLowerCase() === "inotafiscal";
  const custoNum = Number(cfg.custo_emissao_nota_fiscal ?? 0.1);
  const minRecargaNum = Number(cfg.valor_minimo_recarga_fiscal ?? 10.0);
  const franquiaNum = Number(cfg.franquia_notas_mensal ?? 400);

  // iNotaFiscal autentica apenas com Bearer Token (api_key) e para NFC-e/NF-e usa a chave de produção
  // mesmo nos testes de homologação da SEFAZ (com fallback para fiscal_sandbox_api_key se ausente).
  const apiKeyProd = limparTexto(
    priv.fiscal_prod_api_key || Deno.env.get("FISCAL_PROD_API_KEY")
  );
  const apiKeySandbox = limparTexto(
    priv.fiscal_sandbox_api_key || Deno.env.get("FISCAL_SANDBOX_API_KEY")
  );
  const apiKey = ehINotaFiscal
    ? apiKeyProd || apiKeySandbox
    : ehProducao
    ? apiKeyProd
    : apiKeySandbox;

  // api_secret é opcional/não bloqueante (iNotaFiscal utiliza apenas Bearer Token)
  const apiSecret = limparTexto(
    ehProducao
      ? priv.fiscal_prod_api_secret || Deno.env.get("FISCAL_PROD_API_SECRET")
      : priv.fiscal_sandbox_api_secret || Deno.env.get("FISCAL_SANDBOX_API_SECRET")
  );

  const apiBaseUrl =
    limparTexto(
      Deno.env.get("INOTAFISCAL_API_URL") ||
        (ehProducao
          ? Deno.env.get("INOTAFISCAL_PROD_URL")
          : Deno.env.get("INOTAFISCAL_HOMOLOG_URL"))
    ) || "https://api.inotafiscal.com.br/v1";

  return {
    provedor,
    ambiente,
    custoEmissaoNota: Number.isFinite(custoNum) && custoNum >= 0 ? custoNum : 0.1,
    valorMinimoRecarga:
      Number.isFinite(minRecargaNum) && minRecargaNum > 0 ? minRecargaNum : 10.0,
    franquiaNotasMensal:
      Number.isFinite(franquiaNum) && franquiaNum > 0 ? Math.round(franquiaNum) : 400,
    apiKey,
    apiSecret,
    apiBaseUrl: apiBaseUrl.replace(/\/+$/, ""),
  };
}
