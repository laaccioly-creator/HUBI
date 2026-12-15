/**
 * Cliente Centralizador e Descoberta Dinâmica de Modelos Google Gemini
 * Suporte a cache em memória, ordenação inteligente por versão e família Flash,
 * e auto-recuperação (Self-Healing) com invalidação de cache em caso de 404.
 */
import { supabase, supabaseFunctionsBaseUrl, supabaseAnonKey } from '../lib/supabase';

// Cache em memória do modelo principal ativo por chave de API
const cacheModeloAtivo = new Map<string, string>();
// Cache em memória de todos os modelos compatíveis ordenados por chave de API
const cacheModelosValidos = new Map<string, string[]>();
// Registro em memória de modelos obsoletos/indisponíveis para nunca repetir tentativa lenta
const modelosIndisponiveis404 = new Set<string>([
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b'
]);

// Modelos homologados pelo gemini-proxy (alinhado com MODELOS_RAPIDOS_HOMOLOGADOS na Edge Function)
export const MODELOS_FALLBACK_CONTINGENCIA = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash'
];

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
    const listaAtual = cacheModelosValidos.get(key);
    if (listaAtual) {
      const filtrada = listaAtual.filter(m => m.toLowerCase() !== limpo);
      if (filtrada.length > 0) {
        cacheModelosValidos.set(key, filtrada);
        cacheModeloAtivo.set(key, filtrada[0]);
      } else {
        cacheModelosValidos.delete(key);
        cacheModeloAtivo.delete(key);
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
    cacheModeloAtivo.delete(key);
    cacheModelosValidos.delete(key);
  } else {
    cacheModeloAtivo.clear();
    cacheModelosValidos.clear();
  }
};

/**
 * Extrai o peso/score de um modelo Gemini para ordenação:
 * Prioriza a família Flash e o modelo oficial mais recente (gemini-3.8-flash).
 */
export const calcularScoreModelo = (nome: string): number => {
  const limpo = nome.toLowerCase().replace('models/', '');
  let score = 0;

  // Bloqueio imediato de modelos descontinuados ou obsoletos na Google API
  if (
    limpo.includes('gemini-1.0') ||
    limpo.includes('gemini-1.5')
  ) {
    return -1000;
  }

  // Prioridade absoluta para a família flash homologada
  if (limpo.includes('flash')) {
    score += 1000;
  }
  if (limpo === 'gemini-2.5-flash') {
    score += 2000;
  } else if (limpo === 'gemini-2.5-flash-lite') {
    score += 1800;
  } else if (limpo === 'gemini-2.0-flash') {
    score += 1500;
  }
  // Penaliza modelos pesados (pro), que costumam ter latência maior para varejo/chat
  if (limpo.includes('pro')) {
    score -= 200;
  }

  // Extrai versão numérica (ex: 3.5, 3.8, 2.0, 1.5)
  const versaoMatch = limpo.match(/(\d+(?:\.\d+)?)/);
  if (versaoMatch) {
    const versao = parseFloat(versaoMatch[1]);
    score += versao * 100;
  }

  // Prioriza lite para respostas ágeis se empatado em versão
  if (limpo.includes('lite')) {
    score += 50;
  }

  return score;
};

/**
 * Retorna a lista de modelos Gemini homologados no proxy (Zero-Trust: sem chamadas diretas do browser à Google API).
 */
export const getAvailableGeminiModels = async (
  apiKey: string,
  forcarAtualizacao = false
): Promise<string[]> => {
  const chaveLimpa = (apiKey || '').trim();
  const homologados = MODELOS_FALLBACK_CONTINGENCIA.filter(m => !isModeloIndisponivel(m));
  const lista = homologados.length > 0 ? homologados : [...MODELOS_FALLBACK_CONTINGENCIA];

  if (chaveLimpa) {
    if (!forcarAtualizacao) {
      const emCache = cacheModelosValidos.get(chaveLimpa);
      if (emCache && emCache.length > 0) {
        return emCache;
      }
    }
    cacheModelosValidos.set(chaveLimpa, lista);
    cacheModeloAtivo.set(chaveLimpa, lista[0]);
  }

  return lista;
};

/**
 * Retorna dinamicamente o modelo mais recente e otimizado da família Flash.
 * Mantém cache em memória e auto-recupera caso necessário.
 */
export const getAvailableGeminiModel = async (
  apiKey: string,
  forcarAtualizacao = false
): Promise<string> => {
  const chaveLimpa = (apiKey || '').trim();
  if (!chaveLimpa) {
    return MODELOS_FALLBACK_CONTINGENCIA[0];
  }

  if (!forcarAtualizacao) {
    const cached = cacheModeloAtivo.get(chaveLimpa);
    if (cached) return cached;
  }

  const modelos = await getAvailableGeminiModels(chaveLimpa, forcarAtualizacao);
  const modeloPrincipal = modelos[0] || MODELOS_FALLBACK_CONTINGENCIA[0];
  cacheModeloAtivo.set(chaveLimpa, modeloPrincipal);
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
