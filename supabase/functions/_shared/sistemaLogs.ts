// Helper compartilhado de observabilidade para Edge Functions (public.sistema_logs)
// Execução não-bloqueante, sanitização LGPD/segredos e limites estritos do schema relacional.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export type NivelLogEdge = "ERROR" | "WARN" | "FATAL" | "INFO";

export interface ParamsLogEdge {
  lojaId?: string | null;
  organizacaoId?: string | null;
  usuarioId?: string | null;
  nivel?: NivelLogEdge | Lowercase<NivelLogEdge>;
  origem: string;
  contexto: string;
  mensagem?: string | null;
  erro?: unknown;
  codigoErro?: string | number | null;
  stackTrace?: string | null;
  rotaUrl?: string | null;
  dispositivoInfo?: string | null;
  redigirValores?: string[];
}

const NIVEIS_VALIDOS = new Set<NivelLogEdge>(["ERROR", "WARN", "FATAL", "INFO"]);

function normalizarNivel(nivel?: string | null): NivelLogEdge {
  const upper = String(nivel || "ERROR").trim().toUpperCase();
  return NIVEIS_VALIDOS.has(upper as NivelLogEdge) ? (upper as NivelLogEdge) : "ERROR";
}

function truncar(valor: string, limite: number): string {
  return valor.length > limite ? valor.slice(0, limite) : valor;
}

/**
 * Sanitiza dados pessoais (LGPD) e credenciais/segredos antes de persistir em public.sistema_logs.
 */
export function sanitizarTextoLogEdge(texto: string, redigirValores?: string[]): string {
  if (!texto) return "";

  let limpo = String(texto);

  if (Array.isArray(redigirValores)) {
    for (const segredo of redigirValores) {
      if (segredo && segredo.trim().length >= 4) {
        limpo = limpo.split(segredo).join("[REDACTED]");
      }
    }
  }

  return limpo
    // Tokens de autorização e headers sensíveis
    .replace(/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1[TOKEN_REDACTED]")
    .replace(/(Basic\s+)[A-Za-z0-9+/=]+/gi, "$1[TOKEN_REDACTED]")
    // Chaves/segredos de API comuns em URLs ou mensagens de erro
    .replace(
      /((?:access_token|api_key|apikey|serpapi_key|client_secret|csc_codigo|token|secret)\s*[:=]\s*["']?)[^\s&"',;]+/gi,
      "$1[REDACTED]"
    )
    .replace(
      /\b(?:APP_USR-[A-Za-z0-9\-]+|TEST-[A-Za-z0-9\-]+|AIza[0-9A-Za-z\-_]{20,}|EAA[0-9A-Za-z]{20,}|sk_(?:live|test)_[0-9A-Za-z]+|sk-[0-9A-Za-z\-_]{16,}|serpapi_[0-9A-Za-z_]+)\b/g,
      "[API_KEY_REDACTED]"
    )
    // E-mails
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "***@***.***")
    // CNPJs formatados ou numéricos (14 dígitos)
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "**.***.***/****-**")
    // CPFs formatados ou numéricos (11 dígitos)
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "***.***.***-**")
    // Telefones / WhatsApp brasileiros (evita corromper IDs numéricos de pagamento/pedido)
    .replace(
      /(?:\+?55[\s-]?(?:\(\d{2}\)|\d{2})[\s-]?(?:9\d{4}|\d{4})[\s-]?\d{4}|\(\d{2}\)[\s-]?(?:9\d{4}|\d{4})[\s-]?\d{4}|\b\d{2}[\s-](?:9\d{4}|\d{4})-\d{4}\b|\b(?:9\d{4}|\d{4})-\d{4}\b)\b/g,
      "(**) *****-****"
    );
}

function extrairDetalhesErro(erro: unknown): {
  mensagem: string | null;
  stackTrace: string | null;
  codigoErro: string | null;
} {
  if (!erro) {
    return { mensagem: null, stackTrace: null, codigoErro: null };
  }

  if (erro instanceof Error) {
    const erroComCodigo = erro as Error & { code?: string | number; status?: number };
    const codigo =
      erroComCodigo.code !== undefined && erroComCodigo.code !== null
        ? String(erroComCodigo.code)
        : erroComCodigo.status !== undefined
          ? String(erroComCodigo.status)
          : null;
    return {
      mensagem: erro.message || erro.name || null,
      stackTrace: erro.stack || null,
      codigoErro: codigo,
    };
  }

  if (typeof erro === "string") {
    return { mensagem: erro, stackTrace: null, codigoErro: null };
  }

  if (typeof erro === "object") {
    const obj = erro as Record<string, unknown>;
    const msg =
      typeof obj.message === "string"
        ? obj.message
        : typeof obj.error === "string"
          ? obj.error
          : typeof obj.details === "string"
            ? obj.details
            : (() => {
                try {
                  return JSON.stringify(obj);
                } catch {
                  return String(erro);
                }
              })();
    const stack = typeof obj.stack === "string" ? obj.stack : null;
    const codigo =
      obj.code !== undefined && obj.code !== null
        ? String(obj.code)
        : obj.status !== undefined && obj.status !== null
          ? String(obj.status)
          : null;
    return { mensagem: msg, stackTrace: stack, codigoErro: codigo };
  }

  return { mensagem: String(erro), stackTrace: null, codigoErro: null };
}

/**
 * Grava um evento estruturado em public.sistema_logs de forma não-bloqueante.
 * Nunca lança exceção para preservar o fluxo principal da Edge Function.
 */
export async function registrarLogEdge(
  supabaseAdmin: SupabaseClient<any> | null | undefined,
  params: ParamsLogEdge
): Promise<void> {
  if (!supabaseAdmin) return;

  try {
    const extraido = extrairDetalhesErro(params.erro);
    const mensagemBase =
      params.mensagem && params.mensagem.trim()
        ? extraido.mensagem && !params.mensagem.includes(extraido.mensagem)
          ? `${params.mensagem.trim()} | ${extraido.mensagem}`
          : params.mensagem.trim()
        : extraido.mensagem || params.contexto || "Erro sem detalhes";

    const stackBase = params.stackTrace ?? extraido.stackTrace ?? null;
    const codigoBase = params.codigoErro ?? extraido.codigoErro ?? null;
    const nivel = normalizarNivel(params.nivel);
    const origem = truncar(sanitizarTextoLogEdge(params.origem || "edge_function").trim(), 60) || "edge_function";
    const contexto = truncar(sanitizarTextoLogEdge(params.contexto || "execucao").trim(), 120) || "execucao";
    const mensagem = truncar(sanitizarTextoLogEdge(mensagemBase, params.redigirValores), 4000);
    const stackTrace = stackBase
      ? truncar(sanitizarTextoLogEdge(stackBase, params.redigirValores), 6000)
      : null;
    const codigoErro =
      codigoBase !== null && String(codigoBase).trim() !== ""
        ? truncar(String(codigoBase).trim(), 50)
        : null;
    const rotaUrl = params.rotaUrl ? truncar(params.rotaUrl.trim(), 255) : null;
    const dispositivoInfo = truncar(params.dispositivoInfo || "supabase-edge-deno", 255);

    const { error } = await supabaseAdmin.from("sistema_logs").insert({
      loja_id: params.lojaId || null,
      organizacao_id: params.organizacaoId || null,
      usuario_id: params.usuarioId || null,
      nivel,
      origem,
      contexto,
      mensagem,
      codigo_erro: codigoErro,
      stack_trace: stackTrace,
      rota_url: rotaUrl,
      dispositivo_info: dispositivoInfo,
    });

    if (error) {
      console.warn(`[sistemaLogs] Falha ao persistir log (${origem}/${contexto}):`, error.message);
    }
  } catch (err) {
    // Observabilidade nunca deve interromper o fluxo principal
    console.warn("[sistemaLogs] Exceção interna ao gravar sistema_logs:", err instanceof Error ? err.message : String(err));
  }
}

export type ParamsLogBound = Omit<ParamsLogEdge, "origem" | "rotaUrl"> & {
  origem?: string;
  rotaUrl?: string | null;
};

/**
 * Cria um logger vinculado a uma Edge Function específica (origem e rota_url padrão).
 */
export function criarLoggerEdge(
  supabaseAdmin: SupabaseClient<any> | null | undefined,
  origem: string,
  rotaUrl?: string | null
) {
  const enviar = (nivelPadrao: NivelLogEdge, params: ParamsLogBound): Promise<void> =>
    registrarLogEdge(supabaseAdmin, {
      ...params,
      nivel: params.nivel ?? nivelPadrao,
      origem: params.origem ?? origem,
      rotaUrl: params.rotaUrl !== undefined ? params.rotaUrl : rotaUrl ?? `/functions/v1/${origem}`,
    });

  return {
    log: (params: ParamsLogBound) => enviar("ERROR", params),
    error: (params: Omit<ParamsLogBound, "nivel">) => enviar("ERROR", params),
    warn: (params: Omit<ParamsLogBound, "nivel">) => enviar("WARN", params),
    fatal: (params: Omit<ParamsLogBound, "nivel">) => enviar("FATAL", params),
    info: (params: Omit<ParamsLogBound, "nivel">) => enviar("INFO", params),
  };
}
