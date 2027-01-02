/**
 * HUBI Gemini Studio Voice Engine
 * Serviço centralizado de síntese de voz (TTS) isolado exclusivamente com modelos compatíveis com saída AUDIO
 * em Português do Brasil.
 *
 * Características:
 * - Modelos isolados compatíveis com AUDIO: gemini-2.5-flash-preview-tts, gemini-2.5-pro-preview-tts
 * - Vozes prebuilt naturais: Aoede (melodiosa/acolhedora), Puck, Charon
 * - Fallback resiliente: Web Speech API
 * - Cache em memória (Map texto -> blob URL) para confirmações rápidas e economia de cota
 * - Suporte a conversão nativa de PCM/WAV/MP3 em navegadores desktop e mobile
 * - Blindagem contra vazamento de credenciais (PII/BYOK)
 */

import { supabase, supabaseAnonKey, supabaseFunctionsBaseUrl } from '../lib/supabase';
import { getGeminiApiKey, obterOuBuscarGeminiApiKey } from './geminiService';

export interface GeminiTtsConfig {
  apiKey?: string;
  loja?: any;
  voiceName?: 'Aoede' | 'Puck' | 'Charon' | 'Fenrir' | 'Kore' | string;
  signal?: AbortSignal;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (erro: any) => void;
  forcarWebSpeech?: boolean;
}

export interface ResultadoReproducaoGeminiTts {
  sucesso: boolean;
  blobUrl?: string;
  autoplayBloqueado?: boolean;
  modeloUsado?: string;
  duracaoMs?: number;
  cancelado?: boolean;
  erro?: string;
}

// Referência de contingência (a seleção real de TTS é feita dinamicamente no servidor via _shared/geminiModelSelector.ts)
export const MODELOS_GEMINI_TTS_ISOLADOS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts'
] as const;

// Orçamentos alinhados ao failover dinâmico da Edge Function gemini-proxy (8s primário / 17s global)
export const TIMEOUT_TTS_PRIMARIO_MS = 8000;
export const TIMEOUT_TTS_FALLBACK_MS = 6000;
const TIMEOUT_TTS_DINAMICO_MS = 17500;

// Cache em memória: chave (voice + texto sanitizado) -> Blob URL
const cacheAudioUrls = new Map<string, string>();
const LIMITE_MAX_CACHE = 80;

// Estado global de reprodução
let audioAtivo: HTMLAudioElement | null = null;
let abortControllerAtivo: AbortController | null = null;
let falandoAtualmente = false;

/**
 * Sanitiza e humaniza o texto para leitura em áudio:
 * Converte moedas (R$ 10,50 -> 10 reais e 50 centavos), remove marcações markdown e emojis.
 */
export const limparTextoParaAudio = (texto: string): string => {
  if (!texto) return '';

  return texto
    .replace(/\[PRODUTOS(?:_RECOMENDADOS)?:\s*(?:\[[^\]]*\]|[^\]]+)\]/gi, '') // Remove tags internas de produtos
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // [Texto do link](url) -> Texto do link
    .replace(/\*\*([^*]+)\*\*/g, '$1') // Remove negrito
    .replace(/\*([^*]+)\*/g, '$1') // Remove itálico
    .replace(/#{1,6}\s*/g, '') // Remove títulos markdown
    .replace(/[•*]/g, '') // Remove bullets
    .replace(/-/g, ' ') // Preserva palavras compostas (ex.: quarta-feira -> quarta feira)
    .replace(/#(\d+)/g, 'número $1') // Ex.: Pedido #42 -> Pedido número 42
    .replace(/R\$\s*(\d+)[.,](\d{2})/g, (_m, reais, centavos) => {
      const cent = parseInt(centavos, 10);
      if (cent === 0) return `${reais} reais`;
      return `${reais} reais e ${centavos} centavos`;
    })
    .replace(/R\$\s*(\d+)/g, '$1 reais')
    .replace(/\bWhatsApp\b/gi, 'WhatsApp')
    .replace(
      /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\uFE0F\u200D]/gu,
      ''
    ) // Remove emojis, checkmarks (ex.: ✅) e seletores invisíveis
    .replace(/\n\s*\n/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/([!?])\s*\./g, '$1')
    .replace(/,\s*,+/g, ', ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^[,.\s]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

/**
 * Adapta e resume respostas textuais do chat do catálogo para leitura natural e concisa em voz:
 * - Remove tags internas, URLs, marcações markdown e emojis.
 * - Limita listas numeradas/bullets a no máximo 4 itens falados.
 * - Humaniza valores monetários (R$ 80,00 -> 80 reais).
 */
export const prepararTextoParaVozCatalogo = (textoOriginal: string, maxChars = 420): string => {
  if (!textoOriginal) return '';

  const semTags = String(textoOriginal)
    .replace(/\[PRODUTOS(?:_RECOMENDADOS)?:\s*(?:\[[^\]]*\]|[^\]]+)\]/gi, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s*\([^)]*\)/g, '') // Remove parênteses técnicos (ex.: (LIP), (500ml)) na fala
    .trim();

  // Confirmação final de agendamento/pedido: mantém o texto completo no balão, mas envia frase curta ao TTS
  const normCheck = semTags
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const ehConfirmacaoFinal =
    /\b(confirmado\s+com\s+sucesso|agendamento\s+confirmado|pedido\s+confirmado|reserva\s+confirmada|marcado\s+com\s+sucesso|agendado\s+com\s+sucesso)\b/.test(
      normCheck
    ) ||
    (/\bpedido\s*:?\s*#?\d+/.test(normCheck) && /\bconfirmad[oa]\b/.test(normCheck));

  if (ehConfirmacaoFinal) {
    const temServico = /\b(agendamento|servico|profissional|horario|agendado|marcado)\b/.test(normCheck);
    const temProdutosIncluidos = /\b(produtos?\s+incluid|itens?\s+incluid|produtos?\s*:|sacola|cesta)\b/.test(
      normCheck
    );
    const ehPedidoDeProduto =
      !temServico || temProdutosIncluidos || /\bpedido\s+confirmado\b/.test(normCheck);

    if (temServico && ehPedidoDeProduto) {
      return 'Seu agendamento e pedido foram confirmados! Muito obrigada pela preferência.';
    }
    if (temServico) {
      return 'Seu agendamento foi confirmado! Muito obrigada pela preferência.';
    }
    return 'Seu pedido foi confirmado! Muito obrigada pela preferência.';
  }

  // [PEIXINHO 2] Salvaguarda: resumo da sacola nunca lê lista de produtos item por item
  const ehResumoSacolaSemLista =
    /\b(resumo\s+da\s+sua\s+sacola|confirmar\s+a\s+sua\s+sacola\s+atual)\b/.test(normCheck);
  if (ehResumoSacolaSemLista) {
    const matchTotal =
      semTags.match(/(?:subtotal|total)[^R\n]{0,35}R\$\s*(\d+(?:[.,]\d{2})?)/i) ||
      semTags.match(/R\$\s*(\d+(?:[.,]\d{2})?)/i);
    const totalFalado = matchTotal ? `R$ ${matchTotal[1]}` : '';
    const ehHibridoResumo = /\b(junto\s+com\s+o\s+servico|pre[- ]?reservad)\b/.test(normCheck);
    const fraseBase = totalFalado
      ? ehHibridoResumo
        ? `O total dos produtos na sua sacola ficou em ${totalFalado}.`
        : `O total do seu pedido ficou em ${totalFalado}.`
      : '';
    const perguntaFinal = /\b(retirar\s+na\s+loja|receber\s+por\s+entrega)\b/.test(normCheck)
      ? ehHibridoResumo
        ? 'Como você prefere receber: retirar na loja junto com o serviço ou receber por entrega?'
        : 'Como você prefere receber: retirar na loja ou receber por entrega?'
      : 'Toque no botão abaixo para revisar a sacola, escolher a entrega e o pagamento.';
    return limparTextoParaAudio(`${fraseBase} ${perguntaFinal}`.trim());
  }

  const linhas = semTags.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const regexItemLista = /^(?:\d+[).]|[-•*])\s+/;
  const indicesItens: number[] = [];
  linhas.forEach((linha, idx) => {
    if (regexItemLista.test(linha)) {
      indicesItens.push(idx);
    }
  });

  let linhasSelecionadas = linhas;
  const pareceResumoSemEscolha = /\b(valor\s*:|total\s*:|pedido\s*:?\s*#?\d+|confirmad[oa])\b/.test(normCheck);
  if (indicesItens.length > 4) {
    const quartoIndice = indicesItens[3];
    const cabecalhoEQuatro = linhas.slice(0, quartoIndice + 1);
    const ultimaLinha = linhas[linhas.length - 1];
    const ultimoEhConvite = !regexItemLista.test(ultimaLinha) && ultimaLinha.length <= 120;
    linhasSelecionadas = ultimoEhConvite
      ? [...cabecalhoEQuatro, ultimaLinha]
      : pareceResumoSemEscolha
        ? cabecalhoEQuatro
        : [...cabecalhoEQuatro, 'Qual dessas opções você prefere?'];
  }

  let limpo = limparTextoParaAudio(linhasSelecionadas.join('\n'));
  if (limpo.length > maxChars) {
    const corte = limpo.slice(0, maxChars);
    // Prioriza encerrar no fim da última frase completa para nunca cortar palavras no meio
    const matchesFimFrase = [...corte.matchAll(/[.!?](?=\s|$)/g)];
    const ultimoFimFrase = matchesFimFrase.length > 0 ? matchesFimFrase[matchesFimFrase.length - 1].index ?? -1 : -1;
    if (ultimoFimFrase >= 120) {
      limpo = corte.slice(0, ultimoFimFrase + 1).trim();
    } else {
      const ultimoEspaco = corte.lastIndexOf(' ');
      limpo = `${(ultimoEspaco > 180 ? corte.slice(0, ultimoEspaco) : corte).replace(/[,:;.\s]+$/, '')}.`;
    }
  }

  return limpo;
};

/**
 * Constrói um cabeçalho RIFF WAV (44 bytes) para amostras brutas de PCM 16-bit mono
 */
export const pcmToWavBlob = (
  pcmBytes: Uint8Array,
  sampleRate: number = 24000,
  numChannels: number = 1
): Blob => {
  const byteRate = sampleRate * numChannels * 2;
  const blockAlign = numChannels * 2;
  const buffer = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 para PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, pcmBytes.length, true);

  new Uint8Array(buffer, 44).set(pcmBytes);

  return new Blob([buffer], { type: 'audio/wav' });
};

/**
 * Converte áudio Base64 retornado pelo Gemini para Blob URL navegável
 */
export const base64AudioToBlobUrl = (base64Data: string, mimeType: string = 'audio/wav'): string => {
  const cleanBase64 = base64Data.replace(/\s+/g, '');
  const binaryString = atob(cleanBase64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  let blob: Blob;
  if (mimeType.toLowerCase().includes('pcm')) {
    let rate = 24000;
    const match = mimeType.match(/rate=(\d+)/i);
    if (match && match[1]) {
      rate = parseInt(match[1], 10);
    }
    blob = pcmToWavBlob(bytes, rate);
  } else {
    blob = new Blob([bytes], { type: mimeType });
  }

  return URL.createObjectURL(blob);
};

/**
 * Executa síntese de contingência via Web Speech API
 */
const executarFallbackWebSpeech = (texto: string, config?: GeminiTtsConfig) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    falandoAtualmente = false;
    config?.onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();

    const utterance = new SpeechSynthesisUtterance(texto);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.02;
    utterance.pitch = 1.08;

    const vozes = window.speechSynthesis.getVoices();
    // [PEIXINHO 2] Seleciona estritamente voz pt-BR (evita cair em pt-PT)
    const vozesPtBr = vozes.filter((v) => /^pt[-_]br$/i.test(String(v.lang || '').trim()));
    const vozPt =
      vozesPtBr.find((v) =>
        /francisca|maria|leticia|luciana|fernanda|vitória|vitoria|camila|heloisa|yara|brenda/i.test(
          v.name
        )
      ) || vozesPtBr[0];

    if (vozPt) {
      utterance.voice = vozPt;
    }

    utterance.onstart = () => {
      falandoAtualmente = true;
      config?.onStart?.();
    };

    utterance.onend = () => {
      falandoAtualmente = false;
      config?.onEnd?.();
    };

    utterance.onerror = (e) => {
      falandoAtualmente = false;
      config?.onError?.(e);
      config?.onEnd?.();
    };

    setTimeout(() => {
      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch {
        falandoAtualmente = false;
        config?.onEnd?.();
      }
    }, 40);
  } catch (err) {
    falandoAtualmente = false;
    config?.onError?.(err);
    config?.onEnd?.();
  }
};

/**
 * Reproduz um Blob URL de áudio em HTMLAudioElement e informa se o navegador bloqueou autoplay
 */
const reproduzirBlobAudio = async (
  blobUrl: string,
  config?: Pick<GeminiTtsConfig, 'onStart' | 'onEnd' | 'onError'>
): Promise<{ iniciado: boolean; autoplayBloqueado: boolean; tempoAtePlayMs?: number }> => {
  const tPlay0 = Date.now();
  return new Promise((resolve) => {
    let resolvido = false;
    const concluir = (res: { iniciado: boolean; autoplayBloqueado: boolean; tempoAtePlayMs?: number }) => {
      if (!resolvido) {
        resolvido = true;
        resolve(res);
      }
    };

    try {
      const audio = new Audio(blobUrl);
      audioAtivo = audio;

      audio.onplay = () => {
        falandoAtualmente = true;
        config?.onStart?.();
        concluir({ iniciado: true, autoplayBloqueado: false, tempoAtePlayMs: Date.now() - tPlay0 });
      };

      audio.onended = () => {
        falandoAtualmente = false;
        audioAtivo = null;
        config?.onEnd?.();
        concluir({ iniciado: true, autoplayBloqueado: false, tempoAtePlayMs: Date.now() - tPlay0 });
      };

      audio.onerror = (e) => {
        falandoAtualmente = false;
        audioAtivo = null;
        config?.onError?.(e);
        config?.onEnd?.();
        concluir({ iniciado: false, autoplayBloqueado: false });
      };

      audio.play().catch((playErr: any) => {
        console.warn('[GeminiTTS] Autoplay bloqueado ou erro no elemento de áudio:', playErr);
        falandoAtualmente = false;
        audioAtivo = null;
        config?.onEnd?.();
        concluir({ iniciado: false, autoplayBloqueado: true });
      });
    } catch (e) {
      falandoAtualmente = false;
      audioAtivo = null;
      config?.onError?.(e);
      config?.onEnd?.();
      concluir({ iniciado: false, autoplayBloqueado: false });
    }
  });
};

export const reproduzirAudioUrlExistente = async (
  blobUrl: string,
  config?: Pick<GeminiTtsConfig, 'onStart' | 'onEnd' | 'onError'>
): Promise<boolean> => {
  if (!blobUrl) return false;
  pararGeminiTTS();
  const res = await reproduzirBlobAudio(blobUrl, config);
  return res.iniciado;
};

/**
 * Interrompe imediatamente qualquer reprodução ou requisição de áudio em andamento
 */
export const pararGeminiTTS = (): void => {
  if (abortControllerAtivo) {
    try {
      abortControllerAtivo.abort();
    } catch {}
    abortControllerAtivo = null;
  }

  if (audioAtivo) {
    try {
      audioAtivo.pause();
      audioAtivo.currentTime = 0;
    } catch {}
    audioAtivo = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }

  falandoAtualmente = false;
};

/**
 * Retorna se o sintetizador de voz está ativo no momento
 */
export const isGeminiTTSFalando = (): boolean => falandoAtualmente;

/**
 * Limpa o cache de URLs de áudio em memória
 */
export const limparCacheGeminiTTS = (): void => {
  cacheAudioUrls.forEach((url) => {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  });
  cacheAudioUrls.clear();
};

/**
 * Requisita áudio TTS isolado via Edge Function `gemini-proxy` (mesmo seletor TTS do whatsapp-webhook,
 * sem expor chave de API no navegador e sem acoplar ao modelo de texto).
 */
const requisitarAudioGeminiViaProxy = async (
  texto: string,
  voiceName: string,
  lojaId: string | undefined,
  apiKey: string | undefined,
  signal: AbortSignal
): Promise<{ base64Data: string; mimeType: string; modeloUsado?: string } | null> => {
  let token = '';
  try {
    const { data } = await supabase.auth.getSession();
    token = data?.session?.access_token || '';
  } catch {
    token = '';
  }

  const tTts0 = Date.now();
  const resp = await fetch(`${supabaseFunctionsBaseUrl}/gemini-proxy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${token || supabaseAnonKey}`
    },
    signal,
    body: JSON.stringify({
      loja_id: lojaId || undefined,
      apiKey: apiKey || undefined,
      // Não fixa `model`: permite que gemini-proxy selecione dinamicamente o modelo TTS mais atual e rápido
      perfil: 'tts',
      acao: 'tts',
      formatoAudio: 'mp3',
      requestBody: {
        contents: [{ role: 'user', parts: [{ text: texto }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            // [PEIXINHO 2] Força explicitamente Português do Brasil (pt-BR), evitando deriva para pt-PT
            languageCode: 'pt-BR',
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voiceName || 'Aoede'
              }
            }
          }
        }
      }
    })
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data || data.error) {
    throw new Error(data?.error || `Falha HTTP ${resp.status} ao gerar áudio TTS.`);
  }

  const parts = data?.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((p: any) => p?.inlineData?.data);
  if (!audioPart?.inlineData?.data) {
    throw new Error('A resposta de voz não retornou dados de áudio.');
  }

  const base64Data = String(audioPart.inlineData.data);
  const mimeType = String(audioPart.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000');
  const modeloEfetivo = data?._meta?.modeloUsado
    ? String(data._meta.modeloUsado)
    : data?.modeloUsado
      ? String(data.modeloUsado)
      : 'dinamico';

  console.info('[GeminiTTS ⏱️]', {
    ttsMs: Date.now() - tTts0,
    voiceName: voiceName || 'Aoede',
    modelo: modeloEfetivo,
    mimeType,
    b64Chars: base64Data.length,
    charsTexto: texto.length
  });

  return {
    base64Data,
    mimeType,
    modeloUsado: modeloEfetivo
  };
};

const salvarAudioEmCache = (chaveCache: string, blobUrl: string): void => {
  if (cacheAudioUrls.size >= LIMITE_MAX_CACHE) {
    const primeiraChave = cacheAudioUrls.keys().next().value;
    if (primeiraChave) {
      const urlAntiga = cacheAudioUrls.get(primeiraChave);
      if (urlAntiga) {
        try { URL.revokeObjectURL(urlAntiga); } catch {}
      }
      cacheAudioUrls.delete(primeiraChave);
    }
  }
  cacheAudioUrls.set(chaveCache, blobUrl);
};

const executarTentativaTtsComTimeout = async (
  texto: string,
  voiceName: string,
  lojaId: string | undefined,
  apiKey: string | undefined,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<{
  ok: boolean;
  resAudio?: { base64Data: string; mimeType: string; modeloUsado?: string };
  canceladoExterno?: boolean;
  timeoutExpirado?: boolean;
  erro?: string;
  duracaoMs: number;
}> => {
  const t0 = Date.now();
  if (externalSignal?.aborted) {
    return { ok: false, canceladoExterno: true, erro: 'Síntese cancelada.', duracaoMs: 0 };
  }

  const controller = new AbortController();
  let timeoutExpirado = false;
  const onExternalAbort = () => {
    try { controller.abort(); } catch {}
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => {
          timeoutExpirado = true;
          try { controller.abort(); } catch {}
        }, timeoutMs)
      : null;

  try {
    const resAudio = await requisitarAudioGeminiViaProxy(
      texto,
      voiceName,
      lojaId,
      apiKey,
      controller.signal
    );
    if (!resAudio) {
      return {
        ok: false,
        erro: 'A resposta de voz não retornou dados de áudio.',
        duracaoMs: Date.now() - t0
      };
    }
    return { ok: true, resAudio, duracaoMs: Date.now() - t0 };
  } catch (err: any) {
    if (externalSignal?.aborted) {
      return {
        ok: false,
        canceladoExterno: true,
        erro: 'Síntese cancelada.',
        duracaoMs: Date.now() - t0
      };
    }
    if (timeoutExpirado) {
      return {
        ok: false,
        timeoutExpirado: true,
        erro: `Timeout de ${timeoutMs}ms ao aguardar síntese TTS dinâmica.`,
        duracaoMs: Date.now() - t0
      };
    }
    return {
      ok: false,
      erro: err?.message || 'Falha na síntese de áudio TTS.',
      duracaoMs: Date.now() - t0
    };
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    }
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
};

/**
 * Sintetiza áudio TTS via `gemini-proxy` SEM autoplay, delegando a escolha do modelo
 * (e failover rápido de 8s no primário) ao seletor dinâmico `_shared/geminiModelSelector.ts`.
 */
export const sintetizarAudioGeminiTTS = async (
  texto: string,
  config?: Pick<GeminiTtsConfig, 'apiKey' | 'loja' | 'voiceName' | 'signal'>
): Promise<ResultadoReproducaoGeminiTts> => {
  const tTotal0 = Date.now();
  const textoFalado = prepararTextoParaVozCatalogo(texto);
  if (!textoFalado) {
    return { sucesso: false, erro: 'Texto vazio para síntese de áudio.', duracaoMs: 0 };
  }

  const voiceName = config?.voiceName || 'Aoede';
  const lojaId = config?.loja?.id ? String(config.loja.id) : undefined;
  const chaveCache = `${lojaId || 'anon'}::pt-BR::${voiceName}::${textoFalado}`;

  const urlCacheada = cacheAudioUrls.get(chaveCache);
  if (urlCacheada) {
    return {
      sucesso: true,
      blobUrl: urlCacheada,
      autoplayBloqueado: false,
      modeloUsado: 'cache',
      duracaoMs: Date.now() - tTotal0
    };
  }

  let apiKeyFallback = config?.apiKey || getGeminiApiKey(config?.loja) || '';
  if (!lojaId && !apiKeyFallback && config?.loja) {
    apiKeyFallback = (await obterOuBuscarGeminiApiKey(config.loja)) || '';
  }

  const tentativa = await executarTentativaTtsComTimeout(
    textoFalado,
    voiceName,
    lojaId,
    apiKeyFallback || undefined,
    TIMEOUT_TTS_DINAMICO_MS,
    config?.signal
  );

  if (tentativa.canceladoExterno) {
    return {
      sucesso: false,
      cancelado: true,
      erro: 'Síntese cancelada.',
      duracaoMs: Date.now() - tTotal0
    };
  }

  if (tentativa.ok && tentativa.resAudio) {
    const blobUrl = base64AudioToBlobUrl(tentativa.resAudio.base64Data, tentativa.resAudio.mimeType);
    salvarAudioEmCache(chaveCache, blobUrl);
    return {
      sucesso: true,
      blobUrl,
      autoplayBloqueado: false,
      modeloUsado: tentativa.resAudio.modeloUsado || 'dinamico',
      duracaoMs: Date.now() - tTotal0
    };
  }

  const ultimoErro = tentativa.erro || 'Falha desconhecida ao gerar áudio TTS.';
  console.warn('[GeminiTTS] Síntese dinâmica de áudio falhou:', {
    timeoutExpirado: Boolean(tentativa.timeoutExpirado),
    duracaoMs: tentativa.duracaoMs,
    motivo: ultimoErro
  });

  return {
    sucesso: false,
    erro: ultimoErro,
    duracaoMs: Date.now() - tTotal0
  };
};

/**
 * Sintetiza resposta com Gemini Flash TTS via `gemini-proxy` e tenta reproduzir no navegador,
 * preservando a Blob URL caso o navegador bloqueie autoplay para permitir clique manual.
 */
export const sintetizarEReproduzirGeminiTTS = async (
  texto: string,
  config?: GeminiTtsConfig
): Promise<ResultadoReproducaoGeminiTts> => {
  pararGeminiTTS();

  const textoFalado = prepararTextoParaVozCatalogo(texto);
  if (!textoFalado) {
    config?.onEnd?.();
    return { sucesso: false, erro: 'Texto vazio para áudio.' };
  }

  if (config?.forcarWebSpeech) {
    executarFallbackWebSpeech(textoFalado, config);
    return { sucesso: true, modeloUsado: 'web-speech' };
  }

  const controller = new AbortController();
  abortControllerAtivo = controller;

  try {
    const res = await sintetizarAudioGeminiTTS(texto, {
      apiKey: config?.apiKey,
      loja: config?.loja,
      voiceName: config?.voiceName,
      signal: controller.signal
    });

    if (res.cancelado || controller.signal.aborted) {
      config?.onEnd?.();
      if (res.sucesso && res.blobUrl) {
        return { ...res, autoplayBloqueado: true };
      }
      return { sucesso: false, cancelado: true, erro: 'Reprodução interrompida.', duracaoMs: res.duracaoMs };
    }

    if (!res.sucesso || !res.blobUrl) {
      config?.onError?.(new Error(res.erro || 'Não foi possível gerar o áudio com Gemini Flash TTS.'));
      config?.onEnd?.();
      return res;
    }

    const rep = await reproduzirBlobAudio(res.blobUrl, config);
    return {
      sucesso: true,
      blobUrl: res.blobUrl,
      autoplayBloqueado: rep.autoplayBloqueado,
      modeloUsado: res.modeloUsado,
      duracaoMs: res.duracaoMs
    };
  } catch (err: any) {
    console.warn('[GeminiTTS] Falha ao sintetizar via Gemini Flash TTS:', err?.message || err);
    config?.onError?.(err);
    config?.onEnd?.();
    return {
      sucesso: false,
      erro: err?.message || 'Não foi possível gerar o áudio com Gemini Flash TTS.'
    };
  } finally {
    if (abortControllerAtivo === controller) {
      abortControllerAtivo = null;
    }
  }
};

/**
 * Síntese de Voz padrão usando Gemini Flash TTS (com controle de playback via sintetizarEReproduzirGeminiTTS).
 */
export const falarComGeminiTTS = async (
  texto: string,
  config?: GeminiTtsConfig
): Promise<void> => {
  await sintetizarEReproduzirGeminiTTS(texto, config);
};
