/**
 * Cliente Centralizador e Descoberta Dinâmica de Modelos Google Gemini
 * Suporte a cache em memória, ordenação inteligente por versão e família Flash,
 * e auto-recuperação (Self-Healing) com invalidação de cache em caso de 404.
 */
import { supabase, supabaseFunctionsBaseUrl, supabaseAnonKey } from '../lib/supabase';

export type PerfilModeloGemini = 'principal' | 'economico';

const TTL_CACHE_MODELOS_MS = 15 * 60 * 1000;

interface CacheListaModelos {
  modelos: string[];
  expiraEm: number;
}

// Cache em memória do modelo principal ativo por chave/loja+perfil
const cacheModeloAtivo = new Map<string, { modelo: string; expiraEm: number }>();
// Cache em memória de todos os modelos compatíveis ordenados por chave/loja+perfil
const cacheModelosValidos = new Map<string, CacheListaModelos>();
// Registro em memória de modelos obsoletos/indisponíveis para nunca repetir tentativa lenta
const modelosIndisponiveis404 = new Set<string>([
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b'
]);

// Contingência alinhada ao seletor dinâmico do servidor (_shared/geminiModelSelector.ts).
// Usada apenas caso a descoberta via `gemini-proxy` (`acao: 'listar_modelos'`) esteja indisponível.
export const MODELOS_CONTINGENCIA_POR_PERFIL: Record<PerfilModeloGemini, string[]> = {
  principal: [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite'
  ],
  economico: [
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash'
  ]
};

export const MODELOS_FALLBACK_CONTINGENCIA = MODELOS_CONTINGENCIA_POR_PERFIL.principal;

export const isModeloIndisponivel = (modelo: string): boolean => {
  return modelosIndisponiveis404.has((modelo || '').replace(/^models\//, '').toLowerCase());
};

export const registrarModeloIndisponivel = (modelo: string, apiKey?: string): void => {
  const limpo = (modelo || '').replace(/^models\//, '').toLowerCase();
  if (limpo) {
    modelosIndisponiveis404.add(limpo);
  }
  if (apiKey) {
    const key = apiKey.trim();
    for (const chaveCache of Array.from(cacheModelosValidos.keys())) {
      if (chaveCache === key || chaveCache.startsWith(`${key}::`)) {
        const entrada = cacheModelosValidos.get(chaveCache);
        if (!entrada) continue;
        const filtrada = entrada.modelos.filter(m => m.toLowerCase() !== limpo);
        if (filtrada.length > 0) {
          cacheModelosValidos.set(chaveCache, { modelos: filtrada, expiraEm: entrada.expiraEm });
          cacheModeloAtivo.set(chaveCache, { modelo: filtrada[0], expiraEm: entrada.expiraEm });
        } else {
          cacheModelosValidos.delete(chaveCache);
          cacheModeloAtivo.delete(chaveCache);
        }
      }
    }
  }
};

/**
 * Invalida o cache em memória para forçar uma nova descoberta dinâmica.
 * Acionado quando a Google API retorna 404 (modelo descontinuado/Self-Healing).
 */
export const invalidarCacheGemini = (apiKey?: string): void => {
  if (apiKey) {
    const key = apiKey.trim();
    for (const chaveCache of Array.from(cacheModeloAtivo.keys())) {
      if (chaveCache === key || chaveCache.startsWith(`${key}::`)) {
        cacheModeloAtivo.delete(chaveCache);
      }
    }
    for (const chaveCache of Array.from(cacheModelosValidos.keys())) {
      if (chaveCache === key || chaveCache.startsWith(`${key}::`)) {
        cacheModelosValidos.delete(chaveCache);
      }
    }
  } else {
    cacheModeloAtivo.clear();
    cacheModelosValidos.clear();
  }
};

function extrairVersaoMajorMinor(nome: string): { major: number; minor: number } {
  const limpo = (nome || '').replace(/^models\//i, '').trim().toLowerCase();
  const match = limpo.match(/^gemini-(\d+)(?:\.(\d+))?(?:-|$)/i);
  if (!match) return { major: 0, minor: 0 };
  return {
    major: Number(match[1] || 0),
    minor: Number(match[2] || 0)
  };
}

/**
 * Extrai o peso/score de um modelo Gemini para ordenação dinâmica por versão (major.minor) e perfil.
 */
export const calcularScoreModelo = (
  nome: string,
  perfil: PerfilModeloGemini = 'principal'
): number => {
  const limpo = nome.toLowerCase().replace(/^models\//, '');

  // Bloqueio imediato de modelos descontinuados ou instáveis
  if (
    limpo.includes('gemini-1.0') ||
    limpo.includes('gemini-1.5') ||
    limpo.includes('preview') ||
    limpo.includes('-exp') ||
    limpo.includes('thinking') ||
    limpo.includes('gemma') ||
    limpo.includes('learnlm') ||
    limpo.includes('tts')
  ) {
    return -1000;
  }

  let score = limpo.includes('flash') ? 1000 : 0;
  if (limpo.includes('pro')) {
    score -= 200;
  }

  const { major, minor } = extrairVersaoMajorMinor(limpo);
  const pesoVersao = major * 1000 + minor * 100;

  if (perfil === 'economico') {
    score += limpo.includes('lite') ? 5000 + pesoVersao : pesoVersao;
  } else {
    score += pesoVersao + (limpo.includes('lite') ? 0 : 25);
  }

  return score;
};

/**
 * Retorna dinamicamente a lista de modelos Gemini estáveis via `gemini-proxy` (Zero-Trust).
 */
export const getAvailableGeminiModels = async (
  apiKeyOuLojaId: string,
  forcarAtualizacao = false,
  perfil: PerfilModeloGemini = 'principal'
): Promise<string[]> => {
  const idLimpo = (apiKeyOuLojaId || '').trim();
  const chaveCache = `${idLimpo || 'anon'}::${perfil}`;
  const fallback = MODELOS_CONTINGENCIA_POR_PERFIL[perfil].filter(m => !isModeloIndisponivel(m));
  const listaFallback = fallback.length > 0 ? fallback : [...MODELOS_CONTINGENCIA_POR_PERFIL[perfil]];

  if (!forcarAtualizacao) {
    const emCache = cacheModelosValidos.get(chaveCache);
    if (emCache && emCache.expiraEm > Date.now() && emCache.modelos.length > 0) {
      return emCache.modelos;
    }
  }

  if (idLimpo) {
    try {
      let accessToken = '';
      try {
        const { data } = await supabase.auth.getSession();
        accessToken = data?.session?.access_token || '';
      } catch {
        accessToken = '';
      }

      const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idLimpo);
      const resposta = await fetch(`${supabaseFunctionsBaseUrl}/gemini-proxy`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${accessToken || supabaseAnonKey}`
        },
        body: JSON.stringify({
          acao: 'listar_modelos',
          perfil,
          forcarAtualizacao,
          ...(ehUuid ? { lojaId: idLimpo, loja_id: idLimpo } : { apiKey: idLimpo })
        })
      });

      if (resposta.ok) {
        const dados = (await resposta.json().catch(() => null)) as { ok?: boolean; modelos?: unknown } | null;
        if (dados?.ok && Array.isArray(dados.modelos) && dados.modelos.length > 0) {
          const modelosOrdenados = dados.modelos
            .map(m => String(m || '').trim())
            .filter(m => m && !isModeloIndisponivel(m))
            .sort((a, b) => calcularScoreModelo(b, perfil) - calcularScoreModelo(a, perfil));

          if (modelosOrdenados.length > 0) {
            const expiraEm = Date.now() + TTL_CACHE_MODELOS_MS;
            cacheModelosValidos.set(chaveCache, { modelos: modelosOrdenados, expiraEm });
            cacheModeloAtivo.set(chaveCache, { modelo: modelosOrdenados[0], expiraEm });
            return modelosOrdenados;
          }
        }
      }
    } catch {
      // Fallback gracioso para lista de contingência do perfil
    }
  }

  const expiraEm = Date.now() + TTL_CACHE_MODELOS_MS;
  cacheModelosValidos.set(chaveCache, { modelos: listaFallback, expiraEm });
  cacheModeloAtivo.set(chaveCache, { modelo: listaFallback[0], expiraEm });
  return listaFallback;
};

/**
 * Retorna dinamicamente o modelo mais recente e otimizado para o perfil informado.
 */
export const getAvailableGeminiModel = async (
  apiKeyOuLojaId: string,
  forcarAtualizacao = false,
  perfil: PerfilModeloGemini = 'principal'
): Promise<string> => {
  const idLimpo = (apiKeyOuLojaId || '').trim();
  const chaveCache = `${idLimpo || 'anon'}::${perfil}`;
  if (!idLimpo) {
    return MODELOS_CONTINGENCIA_POR_PERFIL[perfil][0];
  }

  if (!forcarAtualizacao) {
    const cached = cacheModeloAtivo.get(chaveCache);
    if (cached && cached.expiraEm > Date.now() && cached.modelo) {
      return cached.modelo;
    }
  }

  const modelos = await getAvailableGeminiModels(idLimpo, forcarAtualizacao, perfil);
  const modeloPrincipal = modelos[0] || MODELOS_CONTINGENCIA_POR_PERFIL[perfil][0];
  cacheModeloAtivo.set(chaveCache, {
    modelo: modeloPrincipal,
    expiraEm: Date.now() + TTL_CACHE_MODELOS_MS
  });
  return modeloPrincipal;
};

/**
 * Testa a validade da chave de API do Gemini de forma segura (Zero-Trust)
 * através da Edge Function `gemini-proxy` (`acao: 'testar_chave'`).
 */
export const testarChaveGemini = async (
  apiKey: string
): Promise<{ sucesso: boolean; mensagem: string; modelo?: string }> => {
  const chaveLimpa = (apiKey || '').trim();
  if (!chaveLimpa) {
    return { sucesso: false, mensagem: 'Por favor, insira uma API Key válida do Google Gemini.' };
  }

  try {
    let accessToken = '';
    try {
      const { data } = await supabase.auth.getSession();
      accessToken = data?.session?.access_token || '';
    } catch {
      accessToken = '';
    }

    const resposta = await fetch(`${supabaseFunctionsBaseUrl}/gemini-proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${accessToken || supabaseAnonKey}`
      },
      body: JSON.stringify({
        acao: 'testar_chave',
        apiKey: chaveLimpa,
        contents: [{ role: 'user', parts: [{ text: 'Responda apenas OK' }] }],
        generationConfig: { maxOutputTokens: 8, temperature: 0 }
      })
    });

    const dados = (await resposta.json().catch(() => ({}))) as {
      ok?: boolean;
      valido?: boolean;
      mensagem?: string;
      error?: string;
      modelo?: string;
      modeloUsado?: string;
    };

    const modeloAtivo = dados.modelo || dados.modeloUsado;

    if (resposta.ok && (dados?.ok === true || dados?.valido === true)) {
      return {
        sucesso: true,
        mensagem:
          dados.mensagem ||
          (modeloAtivo
            ? `Chave do Google AI Studio válida e ativa! Modelo disponível: ${modeloAtivo}.`
            : 'Chave do Google AI Studio válida e ativa!'),
        modelo: modeloAtivo
      };
    }

    return {
      sucesso: false,
      mensagem:
        dados?.error ||
        dados?.mensagem ||
        'Não foi possível validar a chave do Google Gemini. Verifique sua chave no Google AI Studio.'
    };
  } catch {
    return {
      sucesso: false,
      mensagem: 'Não foi possível conectar ao servidor de validação da Rubi IA. Tente novamente em instantes.'
    };
  }
};
