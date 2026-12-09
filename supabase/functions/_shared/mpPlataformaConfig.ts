// supabase/functions/_shared/mpPlataformaConfig.ts
// Helper compartilhado para leitura das credenciais e parâmetros do Mercado Pago da plataforma HUBI.
// Utiliza exclusivamente o token da plataforma (public.configuracoes_plataforma.mp_access_token)
// com fallback para variável de ambiente, nunca utilizando tokens de lojas individuais.

import {
  AmbienteGlobalPlataforma,
  obterPrefixoTokenMascarado,
  resolverCredenciaisPlataforma,
} from "./credenciaisPlataforma.ts";

export type AmbienteMercadoPago = "sandbox" | "producao";
export { obterPrefixoTokenMascarado };

export interface MpPlataformaConfig {
  ambienteGlobal: AmbienteGlobalPlataforma;
  urlPublicaSistema: string;
  mpAmbiente: AmbienteMercadoPago;
  mpAccessToken: string;
  mpTokenOrigem:
    | "plataforma_credenciais_privadas"
    | "banco_configuracoes_plataforma"
    | "secret_env_fallback"
    | "ausente";
  mpTokenPrefixo: string;
  mpPublicKey: string | null;
  mpWebhookSecret: string | null;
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
}

export interface PerfilColetorMp {
  ok: boolean;
  status: number;
  id: string;
  nickname: string;
  email: string;
  nomeExibicao: string;
  isCollectorTestUser: boolean;
}

export async function obterConfigMpPlataforma(supabaseAdmin: any): Promise<MpPlataformaConfig> {
  const resolvidas = await resolverCredenciaisPlataforma(supabaseAdmin);

  const mpTokenOrigem: MpPlataformaConfig["mpTokenOrigem"] =
    resolvidas.mercadoPago.origem === "plataforma_credenciais_privadas"
      ? "plataforma_credenciais_privadas"
      : resolvidas.mercadoPago.origem === "configuracoes_plataforma_legado"
        ? "banco_configuracoes_plataforma"
        : resolvidas.mercadoPago.origem === "env_fallback"
          ? "secret_env_fallback"
          : "ausente";

  return {
    ambienteGlobal: resolvidas.ambienteGlobal,
    urlPublicaSistema: resolvidas.urlPublicaSistema,
    mpAmbiente: resolvidas.mercadoPago.ambienteLegado,
    mpAccessToken: resolvidas.mercadoPago.accessToken,
    mpTokenOrigem,
    mpTokenPrefixo: resolvidas.mercadoPago.tokenPrefixo,
    mpPublicKey: resolvidas.mercadoPago.publicKey,
    mpWebhookSecret: resolvidas.mercadoPago.webhookSecret,
    valorMensalAnual: resolvidas.comercial.valorMensalAnual,
    valorAnualTotal: resolvidas.comercial.valorAnualTotal,
    valorPlanoMensalAvulso: resolvidas.comercial.valorPlanoMensalAvulso,
    maxParcelasCartao: resolvidas.comercial.maxParcelasCartao,
    parcelasSemJuros: resolvidas.comercial.parcelasSemJuros,
    aceitaCartaoDebito: resolvidas.comercial.aceitaCartaoDebito,
    descontoPixPercentual: resolvidas.comercial.descontoPixPercentual,
    valorMinimoRecargaWhatsapp: resolvidas.comercial.valorMinimoRecargaWhatsapp,
    promocaoAssinaturaAtiva: resolvidas.comercial.promocaoAssinaturaAtiva,
    promocaoTitulo: resolvidas.comercial.promocaoTitulo,
    promocaoValorMensalAnual: resolvidas.comercial.promocaoValorMensalAnual,
    promocaoValorAnualTotal: resolvidas.comercial.promocaoValorAnualTotal,
    promocaoValorMensalAvulso: resolvidas.comercial.promocaoValorMensalAvulso,
    promocaoValidadeFim: resolvidas.comercial.promocaoValidadeFim,
  };
}

export async function consultarPerfilColetorMp(mpAccessToken: string): Promise<PerfilColetorMp> {
  try {
    const meRes = await fetch("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${mpAccessToken}` },
    });

    if (!meRes.ok) {
      return {
        ok: false,
        status: meRes.status,
        id: "",
        nickname: "",
        email: "",
        nomeExibicao: "",
        isCollectorTestUser: false,
      };
    }

    const meData = await meRes.json();
    const email = String(meData.email || "").trim().toLowerCase();
    const nickname = String(meData.nickname || "").trim();
    const nomeCompleto = [meData.first_name, meData.last_name].filter(Boolean).join(" ").trim();
    const nomeExibicao = nomeCompleto || nickname || "Conta Mercado Pago";
    const tags: string[] = Array.isArray(meData.tags) ? meData.tags : [];
    const isCollectorTestUser =
      email.endsWith("@testuser.com") ||
      tags.includes("test_user") ||
      mpAccessToken.startsWith("TEST-");

    return {
      ok: true,
      status: meRes.status,
      id: String(meData.id || ""),
      nickname,
      email,
      nomeExibicao,
      isCollectorTestUser,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      id: "",
      nickname: "",
      email: "",
      nomeExibicao: "",
      isCollectorTestUser: mpAccessToken.startsWith("TEST-"),
    };
  }
}
