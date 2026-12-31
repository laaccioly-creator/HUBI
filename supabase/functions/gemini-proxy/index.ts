// Supabase Edge Function: gemini-proxy
// Deploy: npx supabase functions deploy gemini-proxy --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as lamejs from "https://esm.sh/@breezystack/lamejs@1.2.7";
import { registrarLogEdge } from "../_shared/sistemaLogs.ts";
import {
  PerfilModeloGemini,
  obterModelosGeminiPorPerfil,
  obterModelosGeminiTts,
  invalidarCacheModelosGemini,
  sanitizarGenerationConfigParaModelo,
  resolverChavesGeminiCandidatas,
  ehErroChaveGeminiInvalida,
  ehModeloTtsCompativel,
} from "../_shared/geminiModelSelector.ts";
import {
  anexarIdentidadeNoGooglePayload,
  montarBlocoIdentidadeLojaIA,
} from "../_shared/identidadeLojaIa.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CONTENTS_TESTE_MINIMO = [
  { role: "user", parts: [{ text: "Responda apenas OK" }] },
];

const TIMEOUT_CHAMADA_GOOGLE_MS = 7000;
const TIMEOUT_CHAMADA_TTS_GOOGLE_MS = 8000;
const TIMEOUT_HANDLER_GLOBAL_MS = 13500;
const TIMEOUT_HANDLER_TTS_GLOBAL_MS = 17000;
const TTL_CACHE_CHAVE_LOJA_MS = 900_000;
const cacheChavesLoja = new Map<
  string,
  { chaves: string[]; identidadeBloco: string; lojaResolvida: boolean; expiraEm: number }
>();

interface ResultadoChamadaGoogle {
  ok: boolean;
  status: number;
  timeout: boolean;
  data: Record<string, unknown>;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const limpo = base64.replace(/\s+/g, "");
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function comprimirPcmParaMp3Base64(
  base64Data: string,
  mimeType: string
): { data: string; mimeType: string } | null {
  try {
    const mimeLower = mimeType.toLowerCase();
    if (!mimeLower.includes("pcm") && !mimeLower.includes("l16")) {
      return null;
    }
    const Mp3Encoder = (lamejs as any)?.Mp3Encoder || (lamejs as any)?.default?.Mp3Encoder;
    if (!Mp3Encoder) return null;

    const pcmBytes = base64ToUint8Array(base64Data);
    const evenLen = pcmBytes.byteLength - (pcmBytes.byteLength % 2);
    if (evenLen <= 0) return null;

    const rateMatch = mimeType.match(/rate=(\d+)/i);
    const sampleRate = rateMatch?.[1] ? parseInt(rateMatch[1], 10) : 24000;
    const samples = new Int16Array(pcmBytes.buffer, pcmBytes.byteOffset, evenLen / 2);

    const mp3enc = new Mp3Encoder(1, sampleRate, 64);
    const blockSize = 1152 * 8;
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < samples.length; i += blockSize) {
      const buf = mp3enc.encodeBuffer(samples.subarray(i, i + blockSize));
      if (buf && buf.length > 0) {
        chunks.push(
          ArrayBuffer.isView(buf)
            ? new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
            : new Uint8Array(buf)
        );
      }
    }
    const endBuf = mp3enc.flush();
    if (endBuf && endBuf.length > 0) {
      chunks.push(
        ArrayBuffer.isView(endBuf)
          ? new Uint8Array(endBuf.buffer.slice(endBuf.byteOffset, endBuf.byteOffset + endBuf.byteLength))
          : new Uint8Array(endBuf)
      );
    }

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    if (totalLen <= 0) return null;
    const mp3Bytes = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      mp3Bytes.set(c, offset);
      offset += c.length;
    }
    return {
      data: uint8ArrayToBase64(mp3Bytes),
      mimeType: "audio/mpeg",
    };
  } catch (err) {
    console.warn("[gemini-proxy] Falha ao comprimir PCM para MP3 (usando PCM original):", err);
    return null;
  }
}

function jsonResponse(payload: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function sanitizarPayloadParaModelo(
  payloadBase: Record<string, unknown>,
  modelo: string
): Record<string, unknown> {
  const clone: Record<string, unknown> = { ...payloadBase };
  const ehTts = modelo.toLowerCase().includes("-tts");
  const contents = Array.isArray(clone.contents) ? clone.contents : [];
  const ehMultimodal = contents.some((c: unknown) => {
    const parts = (c as { parts?: unknown[] })?.parts;
    return (
      Array.isArray(parts) &&
      parts.some((p: unknown) => {
        const obj = p as Record<string, unknown> | null;
        return Boolean(obj && (obj.inline_data || obj.inlineData));
      })
    );
  });

  const genCfgBase =
    clone.generationConfig && typeof clone.generationConfig === "object"
      ? ({ ...(clone.generationConfig as Record<string, unknown>) })
      : {};

  const genCfgAtual = sanitizarGenerationConfigParaModelo(genCfgBase, modelo);

  if (!ehTts) {
    if (ehMultimodal) {
      genCfgAtual.temperature = 0.1;
      const maxAtual = Number(genCfgAtual.maxOutputTokens);
      genCfgAtual.maxOutputTokens = Number.isFinite(maxAtual) && maxAtual > 0
        ? Math.min(maxAtual, 768)
        : 512;
    } else {
      if (genCfgAtual.temperature === undefined) {
        genCfgAtual.temperature = 0.2;
      }
      if (genCfgAtual.maxOutputTokens === undefined) {
        genCfgAtual.maxOutputTokens = 512;
      }
    }
    clone.generationConfig = genCfgAtual;
  } else if (Object.keys(genCfgAtual).length > 0) {
    clone.generationConfig = genCfgAtual;
  } else {
    delete clone.generationConfig;
  }

  return clone;
}

async function fetchComTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function chamarGoogleGemini(
  modelo: string,
  action: string,
  apiKey: string,
  payloadBase: Record<string, unknown>
): Promise<ResultadoChamadaGoogle> {
  const googleUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:${action}?key=${encodeURIComponent(apiKey)}`;
  let payloadAtual = sanitizarPayloadParaModelo(payloadBase, modelo);
  const ehTts = modelo.toLowerCase().includes("-tts");
  const temTools = Array.isArray(payloadAtual.tools) && payloadAtual.tools.length > 0;
  const maxOut = Number((payloadAtual.generationConfig as Record<string, unknown> | undefined)?.maxOutputTokens || 0);
  const timeoutChamadaMs = ehTts
    ? TIMEOUT_CHAMADA_TTS_GOOGLE_MS
    : temTools
      ? 9000
      : maxOut >= 768
        ? 8500
        : TIMEOUT_CHAMADA_GOOGLE_MS;

  try {
    let response = await fetchComTimeout(
      googleUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadAtual),
      },
      timeoutChamadaMs
    );

    if (
      response.status === 400 &&
      payloadAtual.generationConfig &&
      typeof payloadAtual.generationConfig === "object"
    ) {
      const genCfg = payloadAtual.generationConfig as Record<string, unknown>;
      if (genCfg.responseSchema || genCfg.thinkingConfig) {
        const { responseSchema: _rs, thinkingConfig: _tc, ...cleanGenCfg } = genCfg;
        payloadAtual = {
          ...payloadAtual,
          generationConfig: cleanGenCfg,
        };
        response = await fetchComTimeout(
          googleUrl,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payloadAtual),
          },
          timeoutChamadaMs
        );
      }
    }

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return {
      ok: response.ok,
      status: response.status,
      timeout: false,
      data,
    };
  } catch (err: unknown) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    if (isTimeout) {
      console.warn(`[gemini-proxy] Timeout (${timeoutChamadaMs}ms) no modelo ${modelo}.`);
      return { ok: false, status: 504, timeout: true, data: {} };
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[gemini-proxy] Falha de rede no modelo ${modelo}:`, msg);
    return {
      ok: false,
      status: 502,
      timeout: false,
      data: { error: { message: msg } },
    };
  }
}

function extrairDetalheErroGoogle(data: Record<string, unknown>, status: number): string {
  const errObj = data?.error as { message?: string } | string | undefined;
  if (typeof errObj === "string" && errObj.trim()) return errObj.trim();
  if (errObj && typeof errObj === "object" && errObj.message) {
    return String(errObj.message).trim();
  }
  return `HTTP ${status}`;
}

function traduzirErroGooglePtBr(status: number, detalhe: string): { statusHttp: number; error: string } {
  if (status === 401 || status === 403) {
    return {
      statusHttp: 422,
      error: "Chave de API do Google Gemini inválida ou sem cota. Verifique em Configurações > IA.",
    };
  }
  if (status === 429) {
    return {
      statusHttp: 429,
      error: "Limite de cota da API do Google Gemini atingido. Aguarde alguns segundos ou verifique em Configurações > IA.",
    };
  }
  if (status === 400) {
    const resumo = detalhe ? detalhe.slice(0, 180) : "parâmetros ou imagem inválidos";
    return {
      statusHttp: 400,
      error: `A API do Google Gemini recusou a solicitação: ${resumo}.`,
    };
  }
  if (status === 504) {
    return {
      statusHttp: 504,
      error: "A leitura pela IA demorou mais que o esperado. Tente novamente em instantes.",
    };
  }
  return {
    statusHttp: status >= 500 ? 502 : 422,
    error: detalhe
      ? `Erro ao consultar a API do Google Gemini (${status}): ${detalhe.slice(0, 180)}`
      : "Não foi possível obter resposta válida da API do Google Gemini.",
  };
}

let supabaseAdminSingleton: SupabaseClient<any> | null = null;
function obterSupabaseAdminProxy(): SupabaseClient<any> | null {
  if (!supabaseAdminSingleton) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceKey) return null;
    supabaseAdminSingleton = createClient<any>(supabaseUrl, serviceKey);
  }
  return supabaseAdminSingleton;
}

async function registrarErroSistemaLogProxy(params: {
  lojaId?: string | null;
  nivel?: "ERROR" | "WARN" | "FATAL" | "INFO";
  contexto: string;
  mensagem: string;
  codigoErro?: string | null;
  erro?: unknown;
  stackTrace?: string | null;
}): Promise<void> {
  const supabaseAdmin = obterSupabaseAdminProxy();
  if (!supabaseAdmin) return;
  await registrarLogEdge(supabaseAdmin, {
    lojaId: params.lojaId && params.lojaId.trim() ? params.lojaId.trim() : null,
    nivel: params.nivel || "ERROR",
    origem: "gemini-proxy",
    contexto: params.contexto || "gemini_proxy",
    mensagem: params.mensagem,
    codigoErro: params.codigoErro,
    erro: params.erro,
    stackTrace: params.stackTrace,
    rotaUrl: "/functions/v1/gemini-proxy",
    dispositivoInfo: "supabase-edge-deno",
  });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  const tInicioProxy = Date.now();
  let etapaAtual = "inicio";
  let lojaIdParaLog: string | null = null;

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Método não permitido.", detalhe: "method_not_allowed" }, 405);
  }

  etapaAtual = "lendo_body";
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const {
    contents,
    generationConfig,
    safetySettings,
    systemInstruction,
    tools,
    model,
    perfil,
    acao,
    action = "generateContent",
    api_key,
    apiKey,
    loja_id,
    lojaId,
    requestBody,
    forcarAtualizacao,
    formatoAudio,
  } = body;

  const acaoNormalizadaPre = String(acao || action || "").trim().toLowerCase();
  lojaIdParaLog = String(lojaId || loja_id || "").trim() || null;
  const requestedModelPre = String(model || "").replace(/^models\//i, "").trim();
  const ehRequisicaoTts =
    String(perfil || "").trim().toLowerCase() === "tts" ||
    acaoNormalizadaPre === "tts" ||
    ehModeloTtsCompativel(requestedModelPre) ||
    requestedModelPre.toLowerCase().includes("-tts");
  const timeoutGlobalMs = ehRequisicaoTts ? TIMEOUT_HANDLER_TTS_GLOBAL_MS : TIMEOUT_HANDLER_GLOBAL_MS;

  const executarHandler = async (): Promise<Response> => {
    try {
      const lojaIdResolvido = String(lojaId || loja_id || "").trim();
      const apiKeyPayload = String(apiKey || api_key || "").trim();
      const acaoNormalizada = acaoNormalizadaPre;
      const ehTesteChave = acaoNormalizada === "testar_chave";
      const ehListarModelos = acaoNormalizada === "listar_modelos";

      const requestedModel = requestedModelPre;
      const perfilResolvido: PerfilModeloGemini =
        perfil === "economico" || perfil === "principal"
          ? perfil
          : requestedModel.toLowerCase().includes("lite")
            ? "economico"
            : "principal";

      if (ehTesteChave) {
        if (!apiKeyPayload) {
          return jsonResponse(
            {
              ok: false,
              valido: false,
              error: "Informe uma chave de API do Google Gemini para testar.",
              detalhe: "chave_ausente",
            },
            200
          );
        }

        etapaAtual = "testando_chave_google";
        const payloadTeste: Record<string, unknown> = {
          contents: Array.isArray(contents) && contents.length > 0 ? contents : CONTENTS_TESTE_MINIMO,
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
        };

        const modelosTeste = await obterModelosGeminiPorPerfil(apiKeyPayload, "principal", true);
        let ultimoResTeste: ResultadoChamadaGoogle | null = null;
        for (let idx = 0; idx < modelosTeste.length; idx++) {
          const modeloAtual = modelosTeste[idx];
          const res = await chamarGoogleGemini(
            modeloAtual,
            "generateContent",
            apiKeyPayload,
            payloadTeste
          );

          if (res.ok) {
            return jsonResponse(
              {
                ok: true,
                valido: true,
                modelo: modeloAtual,
                modeloUsado: modeloAtual,
                mensagem: `Chave do Google AI Studio válida e ativa! Modelo disponível: ${modeloAtual}.`,
              },
              200
            );
          }

          ultimoResTeste = res;
          if (res.status === 404) {
            invalidarCacheModelosGemini(apiKeyPayload);
          }
          const podeTentarProximoModelo =
            res.status === 404 ||
            res.status === 503 ||
            res.status === 500 ||
            res.status === 429 ||
            res.timeout;

          if (podeTentarProximoModelo) {
            continue;
          }

          break;
        }

        if (ultimoResTeste?.timeout) {
          return jsonResponse(
            {
              ok: false,
              valido: false,
              timeout: true,
              error: "Tempo limite excedido ao validar a chave no Google AI Studio. Tente novamente em instantes.",
              statusGoogle: 504,
            },
            200
          );
        }

        const statusGoogleTeste = ultimoResTeste?.status || 502;
        const detalheErro = ultimoResTeste
          ? extrairDetalheErroGoogle(ultimoResTeste.data, statusGoogleTeste)
          : "falha_validacao";
        const detalheLower = detalheErro.toLowerCase();
        let mensagemErro =
          "Não foi possível validar a chave no Google AI Studio no momento. Tente novamente em instantes.";

        if (detalheLower.includes("expired")) {
          mensagemErro = "Chave de API expirada. Gere uma nova chave no Google AI Studio.";
        } else if (
          statusGoogleTeste === 400 ||
          statusGoogleTeste === 401 ||
          detalheLower.includes("api key not valid") ||
          detalheLower.includes("api_key_invalid")
        ) {
          mensagemErro =
            "Chave de API inválida. Verifique se copiou a chave completa no Google AI Studio.";
        } else if (statusGoogleTeste === 403) {
          mensagemErro =
            "Chave de API sem permissão para acessar o Google Gemini. Verifique as restrições da chave no Google AI Studio.";
        } else if (statusGoogleTeste === 429) {
          mensagemErro =
            "Cota da API do Google Gemini excedida para esta chave. Aguarde alguns instantes ou verifique os limites no Google AI Studio.";
        }

        return jsonResponse(
          {
            ok: false,
            valido: false,
            error: mensagemErro,
            statusGoogle: statusGoogleTeste,
          },
          200
        );
      }

      let chavesCandidatas: string[] = apiKeyPayload ? [apiKeyPayload] : [];
      let identidadeBlocoLoja = "";
      let cacheLojaHit = false;

      // 1. Consulta rápida das chaves candidatas e identidade da loja (cache em memória TTL 15 min)
      etapaAtual = "buscando_chave_db";
      const tInicioDb = Date.now();
      let tempoDbMs = 0;
      if (lojaIdResolvido) {
        const entradaCache = cacheChavesLoja.get(lojaIdResolvido);
        if (entradaCache && entradaCache.expiraEm > Date.now() && entradaCache.lojaResolvida) {
          cacheLojaHit = true;
          if (chavesCandidatas.length === 0 && entradaCache.chaves.length > 0) {
            chavesCandidatas = entradaCache.chaves;
          }
          identidadeBlocoLoja = entradaCache.identidadeBloco || "";
        }
      }
      if (!cacheLojaHit && (chavesCandidatas.length === 0 || lojaIdResolvido)) {
        try {
          const supabaseAdmin = obterSupabaseAdminProxy();
          if (supabaseAdmin) {
            let lojaRegistro: {
              id?: string | null;
              ativo?: boolean | null;
              organizacao_id?: string | null;
              nome_fantasia?: string | null;
              sobre_loja?: string | null;
              trabalha_com_agenda?: boolean | null;
              gemini_api_key?: unknown;
              configuracoes_extras?: unknown;
            } | null = null;

            if (lojaIdResolvido) {
              const { data: loja, error: lojaError } = await supabaseAdmin
                .from("lojas")
                .select("id, ativo, organizacao_id, nome_fantasia, sobre_loja, trabalha_com_agenda, gemini_api_key, configuracoes_extras")
                .eq("id", lojaIdResolvido)
                .maybeSingle();

              if (!lojaError && loja && loja.ativo === false) {
                return jsonResponse(
                  {
                    ok: false,
                    error: "Loja não encontrada ou inativa para uso da IA.",
                    detalhe: "loja_invalida",
                  },
                  403
                );
              }
              lojaRegistro = loja;
              if (loja) {
                identidadeBlocoLoja = montarBlocoIdentidadeLojaIA(loja);
              }
            }

            if (chavesCandidatas.length === 0) {
              chavesCandidatas = await resolverChavesGeminiCandidatas(supabaseAdmin, lojaRegistro);
            }
            if (lojaIdResolvido) {
              cacheChavesLoja.set(lojaIdResolvido, {
                chaves: chavesCandidatas,
                identidadeBloco: identidadeBlocoLoja,
                lojaResolvida: true,
                expiraEm: Date.now() + TTL_CACHE_CHAVE_LOJA_MS,
              });
            }
          }
        } catch (err) {
          console.warn("[gemini-proxy] Falha ao consultar loja:", err);
        }
      }

      if (chavesCandidatas.length === 0) {
        const envFallback = (
          Deno.env.get("GEMINI_API_KEY") ||
          Deno.env.get("GOOGLE_AI_STUDIO_API_KEY") ||
          ""
        ).trim();
        if (envFallback) {
          chavesCandidatas = [envFallback];
        }
      }

      if (ehListarModelos) {
        const chaveDescoberta = chavesCandidatas[0] || "";
        const modelosLista = ehModeloTtsCompativel(requestedModel)
          ? await obterModelosGeminiTts(chaveDescoberta, Boolean(forcarAtualizacao))
          : await obterModelosGeminiPorPerfil(
              chaveDescoberta,
              perfilResolvido,
              Boolean(forcarAtualizacao)
            );

        return jsonResponse(
          {
            ok: true,
            perfil: perfilResolvido,
            modelos: modelosLista,
            modeloPrincipal: modelosLista[0] || "",
          },
          200
        );
      }

      if (chavesCandidatas.length === 0) {
        return jsonResponse(
          {
            ok: false,
            error: "Chave de API do Google Gemini não configurada. Verifique em Configurações > IA.",
            detalhe: "chave_ausente",
            statusGoogle: 401,
          },
          400
        );
      }

      // 3. Construção do payload limpo da Google Generative Language API
      const googlePayload: Record<string, unknown> = {};
      if (requestBody && typeof requestBody === "object") {
        Object.assign(googlePayload, requestBody as Record<string, unknown>);
        delete googlePayload.model;
        delete googlePayload.perfil;
      } else {
        if (contents) googlePayload.contents = contents;
        if (generationConfig) googlePayload.generationConfig = generationConfig;
        if (safetySettings) googlePayload.safetySettings = safetySettings;
        if (systemInstruction) googlePayload.systemInstruction = systemInstruction;
        if (tools) googlePayload.tools = tools;
      }

      // 4. Iteração dinâmica com fallback imediato entre modelos descobertos e chaves candidatas
      etapaAtual = "chamando_google_gemini";
      const modelosLegadosFixos = new Set([
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
      ]);

      const actionLimpa = String(action || "generateContent").trim() || "generateContent";
      if (
        actionLimpa === "generateContent" &&
        (!Array.isArray(googlePayload.contents) || googlePayload.contents.length === 0)
      ) {
        googlePayload.contents = CONTENTS_TESTE_MINIMO;
      }

      if (!ehRequisicaoTts && identidadeBlocoLoja) {
        anexarIdentidadeNoGooglePayload(googlePayload, identidadeBlocoLoja);
      }

      let ultimoResultado: ResultadoChamadaGoogle | null = null;
      let tentativaGlobal = 0;
      let tempoDescobertaMs = 0;
      tempoDbMs = Date.now() - tInicioDb;

      for (let kIdx = 0; kIdx < chavesCandidatas.length; kIdx++) {
        const chaveAtual = chavesCandidatas[kIdx];
        let filaModelos: string[];

        if (ehRequisicaoTts) {
          const tDesc = Date.now();
          const modelosTts = await obterModelosGeminiTts(chaveAtual);
          tempoDescobertaMs += Date.now() - tDesc;
          // Sempre segue a ordem dinâmica descoberta pelo seletor centralizado
          // (não força modelos antigos/preview enviados pelo cliente para o início da fila).
          filaModelos =
            body?.forcarModeloTeste === true &&
            ehModeloTtsCompativel(requestedModel) &&
            modelosTts.includes(requestedModel)
              ? [requestedModel, ...modelosTts.filter((m) => m !== requestedModel)]
              : modelosTts;
        } else {
          const tDesc = Date.now();
          const modelosDinamicos = await obterModelosGeminiPorPerfil(chaveAtual, perfilResolvido);
          tempoDescobertaMs += Date.now() - tDesc;
          if (
            requestedModel &&
            !modelosLegadosFixos.has(requestedModel.toLowerCase()) &&
            modelosDinamicos.includes(requestedModel)
          ) {
            filaModelos = [requestedModel, ...modelosDinamicos.filter((m) => m !== requestedModel)];
          } else {
            filaModelos = modelosDinamicos;
          }
        }

        let chaveRejeitada = false;
        for (let idx = 0; idx < filaModelos.length; idx++) {
          const modeloAtual = filaModelos[idx];
          tentativaGlobal++;

          const tChamadaGoogle = Date.now();
          const res = await chamarGoogleGemini(
            modeloAtual,
            actionLimpa,
            chaveAtual,
            googlePayload
          );
          const tempoGoogleMs = Date.now() - tChamadaGoogle;

          if (res.ok) {
            const querMp3 =
              ehRequisicaoTts && String(formatoAudio || "").trim().toLowerCase() === "mp3";
            if (querMp3 && Array.isArray((res.data as any)?.candidates?.[0]?.content?.parts)) {
              const parts = (res.data as any).candidates[0].content.parts;
              const audioPart = parts.find((p: any) => p?.inlineData?.data);
              if (audioPart?.inlineData?.data) {
                const convertido = comprimirPcmParaMp3Base64(
                  String(audioPart.inlineData.data),
                  String(audioPart.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000")
                );
                if (convertido) {
                  audioPart.inlineData = convertido;
                }
              }
            }
            return jsonResponse(
              {
                ...res.data,
                ok: true,
                modeloUsado: modeloAtual,
                perfilUsado: ehRequisicaoTts ? "tts" : perfilResolvido,
                tentativaNumero: tentativaGlobal,
                tempoDbMs,
                tempoDescobertaMs,
                tempoGoogleMs,
              },
              200
            );
          }

          ultimoResultado = res;
          const detalheAtual = extrairDetalheErroGoogle(res.data, res.status);

          if (ehErroChaveGeminiInvalida(res.status, detalheAtual)) {
            chaveRejeitada = true;
            break;
          }

          if (res.status === 404) {
            invalidarCacheModelosGemini(chaveAtual);
          }

          const deveTentarProximoModelo =
            res.status === 503 ||
            res.status === 429 ||
            res.status === 500 ||
            res.status === 502 ||
            res.status === 404 ||
            res.timeout;

          if (deveTentarProximoModelo) {
            console.warn(
              `[gemini-proxy] Modelo ${modeloAtual} retornou ${res.status} — tentando próximo modelo.`
            );
            continue;
          }

          const traduzido = traduzirErroGooglePtBr(res.status, detalheAtual);
          return jsonResponse(
            {
              ok: false,
              error: traduzido.error,
              detalhe: detalheAtual,
              statusGoogle: res.status,
            },
            traduzido.statusHttp
          );
        }

        if (!chaveRejeitada && ultimoResultado && ultimoResultado.status !== 429 && !ultimoResultado.timeout) {
          break;
        }
      }

      if (ultimoResultado?.timeout) {
        const ms = Date.now() - tInicioProxy;
        void registrarErroSistemaLogProxy({
          lojaId: lojaIdParaLog,
          contexto: "timeout_total",
          codigoErro: "TIMEOUT_504",
          mensagem: `[${ms}ms] Timeout Gemini na etapa=${etapaAtual} (tentativas=${tentativaGlobal})`,
        });
        return jsonResponse(
          {
            ok: false,
            timeout: true,
            etapaTravada: etapaAtual,
            error: `Timeout interno na etapa: ${etapaAtual}`,
            statusGoogle: 504,
          },
          200
        );
      }

      const statusFinal = ultimoResultado?.status || 502;
      const detalheFinal = ultimoResultado
        ? extrairDetalheErroGoogle(ultimoResultado.data, statusFinal)
        : "modelo_indisponivel";
      const traduzidoFinal = traduzirErroGooglePtBr(statusFinal, detalheFinal);
      void registrarErroSistemaLogProxy({
        lojaId: lojaIdParaLog,
        contexto: "visao_gemini",
        codigoErro: `HTTP_${statusFinal}`,
        mensagem: `[${Date.now() - tInicioProxy}ms] Falha proxy Gemini (etapa=${etapaAtual}, tentativas=${tentativaGlobal}): ${detalheFinal.slice(0, 220)}`,
      });

      return jsonResponse(
        {
          ok: false,
          error: traduzidoFinal.error,
          detalhe: detalheFinal,
          statusGoogle: statusFinal,
        },
        traduzidoFinal.statusHttp
      );
    } catch (err: unknown) {
      const detalhe = err instanceof Error ? err.message : String(err);
      console.error("[gemini-proxy] Erro ao processar requisição:", err);
      void registrarErroSistemaLogProxy({
        lojaId: lojaIdParaLog,
        nivel: "FATAL",
        contexto: "visao_gemini",
        codigoErro: "EXCECAO_PROXY",
        mensagem: `[${Date.now() - tInicioProxy}ms] Exceção proxy Gemini (etapa=${etapaAtual}): ${detalhe.slice(0, 220)}`,
        erro: err,
      });
      return jsonResponse(
        {
          ok: false,
          etapaTravada: etapaAtual,
          error: `Falha interna no proxy de IA (${etapaAtual}): ${detalhe.slice(0, 160)}`,
          detalhe,
        },
        500
      );
    }
  };

  let timerGlobalId: ReturnType<typeof setTimeout> | undefined;
  const timeoutGlobalPromise = new Promise<Response>((resolve) => {
    timerGlobalId = setTimeout(() => {
      void registrarErroSistemaLogProxy({
        lojaId: lojaIdParaLog,
        contexto: "timeout_total",
        codigoErro: "TIMEOUT_GLOBAL",
        mensagem: `[${Date.now() - tInicioProxy}ms] Timeout global (${timeoutGlobalMs}ms) na etapa=${etapaAtual}`,
      });
      resolve(
        jsonResponse(
          {
            ok: false,
            timeout: true,
            etapaTravada: etapaAtual,
            error: `Timeout interno na etapa: ${etapaAtual}`,
          },
          200
        )
      );
    }, timeoutGlobalMs);
  });

  try {
    return await Promise.race([executarHandler(), timeoutGlobalPromise]);
  } finally {
    if (timerGlobalId !== undefined) {
      clearTimeout(timerGlobalId);
    }
  }
});
