// Serviço de Inteligência Artificial Google Gemini (Visão Multimodal e Processamento de Produtos)
import { supabase, supabaseFunctionsBaseUrl, supabaseAnonKey } from '../lib/supabase';
import { Loja } from '../types';
import { anexarIdentidadeLojaNoRequestBody, montarBlocoIdentidadeLojaIA } from './identidadeLojaIaService';
import {
  obterSerpApiKey,
  obterOuBuscarSerpApiKey,
  buscarFotosGoogleImagesSerpApi,
  buscarPrecosShoppingSerpApi,
  buscarSnippetsRadarSerper,
  type SnippetRadarSerper,
  limparTermoParaBuscaGoogle,
  extrairRamoCurtoLoja,
  montarQueryHierarquicaFotos,
  produtoCombinaComSegmentoLoja,
  sanitizarQuerySerperFree,
  extrairPrecoNumericoBr,
  normalizarNomeLojaBr,
  desembrulharUrlGoogle,
  classificarTipoLojaShopping,
  ehCompraInternacional,
  ehOfertaKitOuMultipack,
  extrairQuantidadeMultipack,
  ofertaCorrespondeAoModeloPesquisado,
  SerpApiQuotaError,
  SerpApiAuthError,
  FotoResultadoSerpApi,
  ItemShoppingSerpApi
} from './serpApiService';
import {
  catalogJevService,
  extrairDimensoesEPesoTexto,
  ehOfertaAcessorioIncompativel,
  possuiCapacidadeDigitalIncompativel,
  ehOfertaKitOuLote,
  type DimensoesEPesoExtraidos,
  type EntradaCacheSessao,
  criarChaveCacheEscopada,
  lerCacheHibridoSessao,
  salvarCacheHibridoSessao,
  limparTermoBuscaComercial,
  sanitizarNomeComercialProduto,
  tituloContemMarcaObrigatoria,
  possuiFinalidadeOuLinhaIncompativel,
  possuiFatorOuGraduacaoContraditoria,
  ehAmostraOuMiniaturaIncompativel,
  gerarQueriesAmpliacaoComercial,
  mesclarOfertasUnicasSerper,
  contarOfertasUnitariasValidas
} from './catalogJevService';
import {
  getAvailableGeminiModels,
  getAvailableGeminiModel,
  invalidarCacheGemini,
  testarChaveGemini,
  type PerfilModeloGemini
} from './geminiClient';
import {
  comprimirFotoProduto,
  OPCOES_COMPRESSAO_VISAO_IA,
  type PayloadBase64IA
} from '../utils/imageCompressor';
import { obterTermoEspecificoTaxonomia } from '../utils/categoriasHierarquia';
import { obterTokenSessaoCacheado } from './typesafeService';
import { registrarDiagnosticoMobile } from './loggerService';
import { formatarDataLocal } from '../utils/dateTime';
import { validarGtinGs1 } from '../utils/gdmMercadoLivreMapper';
import {
  descricaoEhGenericaOuCurta,
  gerarDescricaoComercialProfissional,
  sanitizarDescricaoPlainText
} from './descricaoComercialService';
import { normalizarSiglaUnidade } from './produtoService';
import { resolverUnidadeVendaSeguraIA } from '../utils/unidadesAferiveis';

export {
  SerpApiQuotaError,
  SerpApiAuthError,
  extrairDimensoesEPesoTexto,
  getAvailableGeminiModels,
  getAvailableGeminiModel,
  invalidarCacheGemini,
  testarChaveGemini
};
export type { FotoResultadoSerpApi, DimensoesEPesoExtraidos, PerfilModeloGemini };

export interface ProdutoSugeridoIA {
  nome: string;
  marca?: string;
  categoria_sugerida?: string;
  subcategoria_sugerida?: string;
  preco_venda_estimado?: number;
  preco_custo_estimado?: number;
  descricao?: string;
  tipo_unidade?: string;
  codigo_barras?: string;
  dados_mercado?: any;
  itens_radar?: ItemShoppingSerpApi[];
  duvida?: boolean;
  diferencial?: string;
  termo_nucleo?: string;
  volumetria_nitida?: boolean;
  pertence_ao_nicho_loja?: boolean;
  opcoes_sugeridas?: ProdutoSugeridoIA[];
  peso_kg?: number;
  altura_cm?: number;
  largura_cm?: number;
  comprimento_cm?: number;
  foto_url?: string;
}


const STORAGE_KEY_GOOGLE_SEARCH_KEY = 'hubi_google_search_api_key';
const STORAGE_KEY_GOOGLE_SEARCH_CX = 'hubi_google_search_cx';

export const getGeminiApiKey = (loja?: any): string => {
  const chave = (
    loja?.gemini_api_key ||
    loja?.configuracoes_extras?.ia?.gemini_api_key ||
    ''
  ).trim();

  // Se veio do objeto da loja mas não estava no localStorage do aparelho, sincroniza no storage
  if (false) {
    try {

    } catch {}
  }

  return chave;
};

/**
 * Obtém a chave Gemini de forma assíncrona, consultando o banco de dados Supabase
 * caso ainda não esteja no localStorage do dispositivo.
 */
export const obterOuBuscarGeminiApiKey = async (loja?: Loja | any | null): Promise<string> => {
  const chaveLocal = getGeminiApiKey(loja);
  if (chaveLocal) return chaveLocal;

  if (loja?.id) {
    try {
      const { data, error } = await supabase
        .from('lojas')
        .select('gemini_api_key, configuracoes_extras')
        .eq('id', loja.id)
        .maybeSingle();

      if (!error && data) {
        if (data.gemini_api_key && typeof data.gemini_api_key === 'string' && data.gemini_api_key.trim()) {
          const limpa = data.gemini_api_key.trim();

          return limpa;
        }

        if (data.configuracoes_extras) {
          let meta = data.configuracoes_extras;
          if (typeof meta === 'string') {
            try {
              meta = JSON.parse(meta);
            } catch {
              meta = {};
            }
          }
          const chaveDb = (meta as any)?.ia?.gemini_api_key || '';
          if (chaveDb && typeof chaveDb === 'string') {
            const limpa = chaveDb.trim();
            if (limpa) {
    
              return limpa;
            }
          }
        }
      }
    } catch (e: any) {
      console.warn('[GeminiService] Erro ao buscar chave Gemini no Supabase:', e?.message || e);
    }
  }

  return '';
};

/**
 * Salva a chave da API do Google Gemini tanto no localStorage quanto no banco de dados Supabase
 * garantindo persistência definitiva entre dispositivos e evitando perdas de sessão.
 */
export const salvarGeminiApiKey = async (
  key: string,
  lojaId?: string,
  lojaAtual?: any
): Promise<void> => {
  const limpa = key.trim();

  // Limpa cache de modelos para consultar imediatamente os modelos da nova chave
  limparCacheModelosGemini();

  // 1. Grava no localStorage para acesso síncrono imediato no dispositivo
  if (limpa) {

  } else {

  }

  // 2. Persiste no banco de dados Supabase
  if (lojaId) {
    try {
      let configAtual = lojaAtual?.configuracoes_extras;

      if (!configAtual) {
        const { data } = await supabase
          .from('lojas')
          .select('configuracoes_extras')
          .eq('id', lojaId)
          .maybeSingle();
        configAtual = data?.configuracoes_extras || {};
      }

      if (typeof configAtual === 'string') {
        try {
          configAtual = JSON.parse(configAtual);
        } catch {
          configAtual = {};
        }
      }

      const novaConfig = {
        ...(configAtual || {}),
        ia: {
          ...((configAtual && configAtual.ia) || {}),
          gemini_api_key: limpa
        }
      };

      const { error } = await supabase
        .from('lojas')
        .update({
          gemini_api_key: limpa,
          configuracoes_extras: novaConfig,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', lojaId);

      if (error) {
        console.error('[GeminiService] Erro ao persistir chave Gemini no Supabase:', error);
      }
    } catch (err) {
      console.error('[GeminiService] Falha ao salvar chave Gemini no banco:', err);
    }
  }
};

export const setGeminiApiKey = (key: string, lojaId?: string, lojaAtual?: any) => {
  salvarGeminiApiKey(key, lojaId, lojaAtual);
};

export const getGoogleSearchConfig = (loja?: any): { apiKey: string; cx: string } => {
  const apiKey =
    loja?.configuracoes_extras?.ia?.google_search_api_key ||
    localStorage.getItem(STORAGE_KEY_GOOGLE_SEARCH_KEY) ||
    loja?.configuracoes_extras?.ia?.gemini_api_key ||
    getGeminiApiKey(loja) ||
    '';
  const cx =
    loja?.configuracoes_extras?.ia?.google_search_cx ||
    localStorage.getItem(STORAGE_KEY_GOOGLE_SEARCH_CX) ||
    '';
  return { apiKey: apiKey.trim(), cx: cx.trim() };
};

export const setGoogleSearchConfig = (apiKey: string, cx: string) => {
  if (apiKey.trim()) {
    localStorage.setItem(STORAGE_KEY_GOOGLE_SEARCH_KEY, apiKey.trim());
  } else {
    localStorage.removeItem(STORAGE_KEY_GOOGLE_SEARCH_KEY);
  }
  if (cx.trim()) {
    localStorage.setItem(STORAGE_KEY_GOOGLE_SEARCH_CX, cx.trim());
  } else {
    localStorage.removeItem(STORAGE_KEY_GOOGLE_SEARCH_CX);
  }
};

/**
 * Converte o ID do segmento ou obtém o nome comercial descritivo do segmento da loja
 */
export const obterNomeSegmentoLoja = (loja?: any): string => {
  const segmentoId =
    loja?.configuracoes_extras?.perfil_negocio?.segmento ||
    loja?.segmento ||
    '';

  const mapaNomes: Record<string, string> = {
    sexshop: 'Sex Shop / Produtos Eróticos / Bem-Estar Íntimo',
    moda: 'Moda / Vestuário / Calçados',
    lingerie: 'Lingerie / Moda Íntima / Praia',
    cosmeticos: 'Beleza / Cosméticos / Perfumes',
    salao_beleza: 'Salão de Beleza / Barbearia / Estética',
    motepecas: 'Motopeças / Autopeças / Oficina Mecânica',
    restaurante: 'Restaurante / Bar / Gastronomia / Delivery',
    mercado: 'Mercado / Mercearia / Empório',
    petshop: 'Pet Shop / Produtos Veterinários',
    papelaria: 'Papelaria / Armarinho / Presentes',
    otica: 'Ótica / Joalheria / Relojoaria',
    informatica: 'Informática / Celulares / Eletrônicos',
    eletronicos: 'Eletrônicos / Informática / Tecnologia',
    construcao: 'Material de Construção / Tintas / Elétrica',
    artesanato: 'Artesanato / Decoração / Variedades',
    geral: 'Varejo Comercial Geral'
  };

  if (!segmentoId) return '';
  return mapaNomes[segmentoId] || segmentoId;
};

/**
 * Obtém a especialidade/subnicho configurada em loja.configuracoes_extras.perfil_negocio.descricao_especialidade
 */
export const obterEspecialidadeLoja = (loja?: any): string => {
  return String(
    loja?.configuracoes_extras?.perfil_negocio?.descricao_especialidade || ''
  ).trim();
};

/**
 * Obtém cidade e estado cadastrados na loja
 */
export const obterLocalizacaoLoja = (loja?: any): { cidade: string; estado: string } => {
  return {
    cidade: String(loja?.endereco_cidade || '').trim(),
    estado: String(loja?.endereco_estado || '').trim().toUpperCase()
  };
};

export interface ContextoRadarPrecos {
  tipoItem: 'produto' | 'servico';
  segmento?: string;
  especialidade?: string;
  categoriaNome?: string;
  subcategoriaNome?: string;
  grupoNome?: string;
  trilhaCategoria?: string;
  cidade?: string;
  estado?: string;
}

/**
 * Monta o texto resumido do contexto aplicado no Radar de Preços para transparência ao lojista.
 * Ex: "Contexto: Serviço • Beleza / Cosméticos / Perfumes • DESIGN DE SOBRANCELHAS • Fortaleza - CE"
 */
export const montarTextoContextoRadar = (ctx: ContextoRadarPrecos): string => {
  const partes: string[] = [ctx.tipoItem === 'servico' ? 'Serviço' : 'Produto'];

  const limparTelefoneContexto = (txt: string) =>
    txt
      .replace(/(?:\+?55\s*)?(?:\(\d{2}\)|\[\d{2}\]|\d{2})\s*9?\d{4}[-\s]?\d{4}/g, '')
      .replace(/\(\s*\)|\[\s*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

  const seg = limparTelefoneContexto((ctx.segmento || '').trim());
  const esp = limparTelefoneContexto((ctx.especialidade || '').trim());
  if (seg && esp) {
    partes.push(`${seg} (${esp})`);
  } else if (seg) {
    partes.push(seg);
  } else if (esp) {
    partes.push(esp);
  }

  const taxonomiaEspecifica = [ctx.subcategoriaNome, ctx.grupoNome]
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .join(' > ');
  const catRaiz = (ctx.categoriaNome || '').trim();
  const rotuloCategoria =
    taxonomiaEspecifica ||
    (catRaiz && !/^(geral|servi[cç]os?|produtos?|outros?)$/i.test(catRaiz) ? catRaiz : '');
  if (rotuloCategoria) {
    partes.push(rotuloCategoria);
  }

  const cid = (ctx.cidade || '').trim();
  const est = (ctx.estado || '').trim();
  if (cid && est) {
    partes.push(`${cid} - ${est}`);
  } else if (cid) {
    partes.push(cid);
  } else if (est) {
    partes.push(est);
  }

  return `Contexto: ${partes.join(' • ')}`;
};

/**
 * Monta o contexto de sistema com o ramo de atividade e o perfil (`sobre_loja`)
 * para evitar ambiguidades de nicho na geração de descrições e enriquecimento por IA.
 */
const montarContextoSegmentoSistema = (
  segmentoLoja?: string,
  loja?: (Partial<Loja> & { id?: string; segmento?: string }) | null
): string => {
  const ramoEfetivo = (segmentoLoja || obterNomeSegmentoLoja(loja) || '').trim();
  const sobreLoja = (loja?.sobre_loja || '').trim();
  if (!ramoEfetivo && !sobreLoja) return '';

  const partes: string[] = [
    'Você é o assistente de catálogo comercial do sistema Rubi IA (varejo brasileiro).'
  ];

  if (ramoEfetivo) {
    partes.push(
      `RAMO DE ATIVIDADE DA LOJA (OBRIGATÓRIO): "${ramoEfetivo}". Interprete o nome do produto, materiais, uso e público-alvo estritamente dentro deste segmento comercial. Nunca interprete palavras ambíguas fora desse nicho.`
    );
  }
  if (sobreLoja) {
    partes.push(`PERFIL / SOBRE A LOJA: "${sobreLoja.slice(0, 300)}".`);
  }

  return partes.join('\n');
};

/**
 * Comprime a imagem para 380px JPEG antes de enviar para a API Gemini (payload ultraleve < 30KB)
 * com suporte resiliente a URLs externas com bypass de CORS via CDN pública.
 */
export const comprimirImagemParaIA = async (base64OrUrl: string): Promise<{ base64: string; mimeType: string }> => {
  return new Promise(async (resolve, reject) => {
    let target = (base64OrUrl || '').trim();
    if (!target) {
      reject(new Error('Imagem inválida ou ausente para análise da IA.'));
      return;
    }

    // Se for URL externa (http/https/blob)
    if (target.startsWith('http://') || target.startsWith('https://') || target.startsWith('blob:')) {
      let blobObtido: Blob | null = null;

      // 1. Tentar fetch direto (rápido para URLs locais, blobs ou servidores com CORS liberado)
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2000);
        const response = await fetch(target, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (response.ok) {
          blobObtido = await response.blob();
        }
      } catch {}

      // 2. Se falhar por CORS, utilizar proxy de imagem com CORS público (weserv.nl)
      // weserv.nl entrega com Access-Control-Allow-Origin: *, já redimensionado para 380px em ~200ms
      if (!blobObtido && (target.startsWith('http://') || target.startsWith('https://'))) {
        try {
          const proxyUrl = `https://images.weserv.nl/?url=${encodeURIComponent(target)}&w=380&q=70&output=jpg`;
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 3500);
          const responseProxy = await fetch(proxyUrl, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (responseProxy.ok) {
            blobObtido = await responseProxy.blob();
          }
        } catch {}
      }

      if (blobObtido) {
        let previewTempUrl: string | undefined;
        try {
          const comprimido = await comprimirFotoProduto(blobObtido, OPCOES_COMPRESSAO_VISAO_IA);
          previewTempUrl = comprimido.previewUrl;
          resolve({
            base64: comprimido.base64Limpo,
            mimeType: comprimido.mimeType
          });
          return;
        } catch {
          // Fallback direto via FileReader caso o Canvas falhe na decodificação do blob
          try {
            const dataUrlBlob = await new Promise<string>((resReader, rejReader) => {
              const reader = new FileReader();
              reader.onload = () => resReader(String(reader.result || ''));
              reader.onerror = () => rejReader(new Error('Falha ao ler os bytes da foto.'));
              reader.readAsDataURL(blobObtido as Blob);
            });
            if (dataUrlBlob.startsWith('data:image')) {
              const mimeMatch = dataUrlBlob.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
              const mimeType = mimeMatch ? mimeMatch[1] : blobObtido.type || 'image/jpeg';
              const clean = dataUrlBlob.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
              if (clean) {
                resolve({ base64: clean, mimeType });
                return;
              }
            }
          } catch {
            // Prossegue para o fallback abaixo
          }
        } finally {
          if (previewTempUrl && previewTempUrl.startsWith('blob:')) {
            try {
              URL.revokeObjectURL(previewTempUrl);
            } catch {
              // Ignora caso já tenha sido revogada
            }
          }
        }
      } else if (target.startsWith('blob:')) {
        reject(new Error('A foto capturada expirou ou não pôde ser lida. Capture ou selecione a foto novamente.'));
        return;
      }
    }

    // Se ainda for URL e não foi convertida para dataUrl, tentar via tag Image com crossOrigin
    if (!target.startsWith('data:image')) {
      if (target.startsWith('http://') || target.startsWith('https://')) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          let canvas: HTMLCanvasElement | null = document.createElement('canvas');
          let ctx: CanvasRenderingContext2D | null = null;
          try {
            const w = Math.min(img.width || 380, 380);
            const h = Math.max(1, Math.round(((img.height || 380) * w) / (img.width || 380)));
            canvas.width = w;
            canvas.height = h;
            ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, w, h);
              const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
              const clean = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
              resolve({ base64: clean, mimeType: 'image/jpeg' });
              return;
            }
          } catch {
            // Falha ao exportar canvas por restrição CORS
          } finally {
            if (ctx && canvas) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
            if (canvas) {
              canvas.width = 0;
              canvas.height = 0;
              canvas = null;
            }
            ctx = null;
            img.onload = null;
            img.onerror = null;
            img.src = '';
          }
          reject(new Error('Não foi possível processar a imagem externa devido a restrições de CORS da fonte.'));
        };
        img.onerror = () => {
          img.onload = null;
          img.onerror = null;
          img.src = '';
          reject(new Error('Não foi possível carregar a imagem externa para análise da IA. Salve a foto no seu dispositivo ou selecione outra foto.'));
        };
        img.src = target;
        return;
      }

      // Se for apenas uma string base64 pura sem prefixo data:image
      if (target.length > 100 && !target.startsWith('http')) {
        const clean = target.includes(',') ? target.split(',')[1] : target;
        resolve({ base64: clean, mimeType: 'image/jpeg' });
        return;
      }

      reject(new Error('Formato de imagem inválido para processamento pela IA.'));
      return;
    }

    // Fast-path: Se já for data:image e for leve (< 95KB / ~70KB binário), extrai direto em < 1ms
    if (target.startsWith('data:image') && target.length < 95000) {
      const mimeMatch = target.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const clean = target.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      resolve({ base64: clean, mimeType });
      return;
    }

    // Processamento do canvas a partir do data:image com proteção de timeout
    let finalizado = false;
    const timerFallback = setTimeout(() => {
      if (!finalizado) {
        finalizado = true;
        const clean = target.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
        resolve({ base64: clean, mimeType: 'image/jpeg' });
      }
    }, 3500);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timerFallback);

      const maxDim = OPCOES_COMPRESSAO_VISAO_IA.maxDimension ?? 512;
      const qualidadeVisao = OPCOES_COMPRESSAO_VISAO_IA.quality ?? 0.68;
      let width = img.width;
      let height = img.height;

      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      let canvas: HTMLCanvasElement | null = document.createElement('canvas');
      canvas.width = width || maxDim;
      canvas.height = height || maxDim;
      let ctx: CanvasRenderingContext2D | null = canvas.getContext('2d');
      try {
        if (!ctx) {
          const clean = target.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
          resolve({ base64: clean, mimeType: 'image/jpeg' });
          return;
        }

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', qualidadeVisao);
        const cleanBase64 = compressedDataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

        resolve({
          base64: cleanBase64,
          mimeType: 'image/jpeg'
        });
      } finally {
        if (ctx && canvas) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
          canvas = null;
        }
        ctx = null;
        img.onload = null;
        img.onerror = null;
        img.src = '';
      }
    };
    img.onerror = () => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timerFallback);
      const clean = target.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      resolve({
        base64: clean,
        mimeType: 'image/jpeg'
      });
    };
    img.src = target;
  });
};

export const limparCacheModelosGemini = (apiKey?: string) => {
  invalidarCacheGemini(apiKey);
};

export const obterModelosValidosGemini = async (apiKey: string): Promise<string[]> => {
  return await getAvailableGeminiModels(apiKey);
};

/**
 * Sanitiza, repara e faz o parse seguro de strings JSON vindas de LLMs:
 * - Remove blocos markdown (```json ... ```)
 * - Repara chaves sem aspas duplas (Expected double-quoted property name)
 * - Remove vírgulas sobrando antes de } ou ]
 * - Escapa quebras de linha literais dentro de strings
 * - Fecha strings e objetos truncados no final (Unterminated string in JSON)
 */
const sanitizarERepararJson = (bruto: string): string => {
  let s = bruto.replace(/```(?:json|JSON)?/g, '').replace(/```/g, '').trim();

  const idxAbreObj = s.indexOf('{');
  const idxAbreArr = s.indexOf('[');
  let idxInicio = -1;
  if (idxAbreObj !== -1 && idxAbreArr !== -1) {
    idxInicio = Math.min(idxAbreObj, idxAbreArr);
  } else {
    idxInicio = Math.max(idxAbreObj, idxAbreArr);
  }
  if (idxInicio > 0) {
    s = s.slice(idxInicio);
  }

  // Varredura caractere por caractere para escapar quebras de linha dentro de strings e rastrear truncamento
  let resultado = '';
  let inString = false;
  let quoteChar = '"';
  let escaped = false;
  const pilha: string[] = [];

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];

    if (inString) {
      if (escaped) {
        resultado += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        resultado += ch;
        escaped = true;
        continue;
      }
      if (ch === quoteChar) {
        resultado += '"';
        inString = false;
        continue;
      }
      if (ch === '\n') {
        resultado += '\\n';
        continue;
      }
      if (ch === '\r') {
        resultado += '\\r';
        continue;
      }
      if (ch === '\t') {
        resultado += '\\t';
        continue;
      }
      if (quoteChar === "'" && ch === '"') {
        resultado += '\\"';
        continue;
      }
      resultado += ch;
    } else {
      if (ch === '"' || ch === "'") {
        inString = true;
        quoteChar = ch;
        resultado += '"';
        continue;
      }
      if (ch === '{') {
        pilha.push('}');
        resultado += ch;
        continue;
      }
      if (ch === '[') {
        pilha.push(']');
        resultado += ch;
        continue;
      }
      if (ch === '}' || ch === ']') {
        if (pilha.length > 0 && pilha[pilha.length - 1] === ch) {
          pilha.pop();
        }
        resultado += ch;
        if (pilha.length === 0) {
          // Objeto raiz fechado com sucesso; descarta lixo posterior
          break;
        }
        continue;
      }
      resultado += ch;
    }
  }

  // Se terminou com barra invertida pendente dentro de string, remove
  if (inString && escaped) {
    resultado = resultado.slice(0, -1);
  }

  // Se a string ficou aberta por truncamento de tokens, fecha a aspa dupla
  if (inString) {
    resultado += '"';
  }

  // Repara propriedades sem aspas duplas fora de strings: { chave: valor, outra_chave: 10 }
  resultado = resultado.replace(/([{,]\s*)([a-zA-Z_][a-zA-Z0-9_]*)\s*:/g, '$1"$2":');

  // Remove casos de chave truncada no final sem valor (ex: , "descricao": ou , "preco")
  resultado = resultado.replace(/,\s*"[^"]*"\s*:\s*$/g, '');
  resultado = resultado.replace(/,\s*"[^"]*"\s*$/g, '');
  resultado = resultado.replace(/:\s*$/g, ': null');

  // Remove vírgulas pendentes no final antes de fechar estruturas
  resultado = resultado.replace(/,\s*$/g, '');

  // Fecha todas as chaves/colchetes abertos na pilha
  while (pilha.length > 0) {
    const fechamento = pilha.pop()!;
    resultado += fechamento;
  }

  // Remove vírgulas sobrando antes de } ou ]
  resultado = resultado.replace(/,\s*([}\]])/g, '$1');

  return resultado;
};

/**
 * Extrai e parseia de forma segura objetos JSON a partir de respostas de IA,
 * mesmo se a IA incluir texto conversacional, markdown, aspas simples, vírgulas extras ou truncamento.
 */
export const extrairJsonDoTexto = (texto: string): any => {
  if (!texto) return null;

  const limpoInicial = texto.replace(/```(?:json|JSON)?/g, '').replace(/```/g, '').trim();

  // 1. Tentativa direta rápida
  try {
    return JSON.parse(limpoInicial);
  } catch {}

  // 2. Tentativa extraindo bloco { ... }
  try {
    const match = limpoInicial.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
  } catch {}

  // 3. Sanitização robusta e reparo de truncamento / aspas / vírgulas
  try {
    const reparado = sanitizarERepararJson(limpoInicial);
    return JSON.parse(reparado);
  } catch (e) {
    console.warn('[GeminiService] Falha ao extrair JSON do texto retornado pela IA após sanitização:', e);
    return null;
  }
};

export const SAFETY_SETTINGS_VAREJO = [
  {
    category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
    threshold: 'BLOCK_NONE'
  },
  {
    category: 'HARM_CATEGORY_HATE_SPEECH',
    threshold: 'BLOCK_ONLY_HIGH'
  },
  {
    category: 'HARM_CATEGORY_HARASSMENT',
    threshold: 'BLOCK_ONLY_HIGH'
  },
  {
    category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
    threshold: 'BLOCK_ONLY_HIGH'
  }
];

async function invocarGeminiProxyDireto<T = any>(
  body: Record<string, unknown>,
  timeoutMs = 14000
): Promise<T> {
  const token = await obterTokenSessaoCacheado(500);

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${supabaseFunctionsBaseUrl}/gemini-proxy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token || supabaseAnonKey}`
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });

    const rawText = await response.text().catch(() => '');
    let data: any = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }

    if (!response.ok || (data && typeof data === 'object' && data.error)) {
      const errObj = data?.error;
      const msgJson =
        typeof errObj === 'string'
          ? errObj
          : errObj?.message || (typeof data?.message === 'string' ? data.message : '');
      if (msgJson && String(msgJson).trim()) {
        throw new Error(String(msgJson).trim());
      }
      if (rawText && !rawText.trim().startsWith('<')) {
        throw new Error(rawText.trim().slice(0, 220));
      }
      throw new Error(
        'O serviço de IA não conseguiu processar a solicitação no momento. Verifique a foto ou tente novamente.'
      );
    }

    return data as T;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('A leitura pela IA demorou mais que o esperado. Tente novamente em instantes.');
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export const executarRequisicaoGemini = async (
  apiKey: string,
  requestBody: any,
  lojaId?: string,
  perfil?: PerfilModeloGemini,
  timeoutMs = 18000
): Promise<any> => {
  const { model: modelInBody, perfil: perfilInBody, ...restRequestBody } = requestBody || {};
  const payloadCompleto = {
    ...restRequestBody,
    safetySettings: restRequestBody.safetySettings || SAFETY_SETTINGS_VAREJO
  };

  const perfilResolvido: PerfilModeloGemini =
    perfil ||
    (perfilInBody === 'economico' || perfilInBody === 'principal'
      ? perfilInBody
      : String(modelInBody || '').toLowerCase().includes('lite')
        ? 'economico'
        : 'principal');
  const apiKeyContingenciaSemLoja = !lojaId ? (apiKey || '').trim() : '';

  return await invocarGeminiProxyDireto(
    {
      perfil: perfilResolvido,
      action: 'generateContent',
      requestBody: payloadCompleto,
      ...(lojaId ? { loja_id: lojaId, lojaId } : {}),
      ...(apiKeyContingenciaSemLoja ? { apiKey: apiKeyContingenciaSemLoja } : {}),
    },
    timeoutMs
  );
};

/**
 * Analisa a foto do produto usando a API Multimodal do Google Gemini exclusivamente via Edge Function `gemini-proxy`
 */
export const identificarProdutoPorFoto = async (
  imageBase64OrUrl: string,
  segmentoLoja?: string,
  loja?: any,
  payloadPronto?: PayloadBase64IA | null,
  opcoes?: { tipoItem?: 'produto' | 'servico' }
): Promise<ProdutoSugeridoIA> => {
  const tInicioIdentFoto = performance.now();
  const lojaIdLog = String(loja?.id || '').trim() || null;
  let tamanhoImagemKbLog: number | undefined;
  try {
    const lojaIdObrigatorio = String(loja?.id || '').trim();
    if (!lojaIdObrigatorio) {
      throw new Error('Loja não identificada para consultar a IA (loja_id ausente). Recarregue a página e tente novamente.');
    }

    const tEtapa1 = performance.now();
    let cleanBase64 = payloadPronto?.base64Limpo || '';
    let detectedMime = payloadPronto?.mimeType || 'image/jpeg';

    if (!cleanBase64) {
      const comprimida = await comprimirImagemParaIA(imageBase64OrUrl);
      cleanBase64 = comprimida.base64;
      detectedMime = comprimida.mimeType || 'image/jpeg';
    }
    const tamanhoImagemKb = Math.round((cleanBase64.length * 0.75) / 1024);
    tamanhoImagemKbLog = tamanhoImagemKb;
    registrarDiagnosticoMobile({
      origem: 'IA-Produto',
      contexto: 'captura_foto',
      tempoMs: performance.now() - tEtapa1,
      tamanhoKb: tamanhoImagemKb,
      detalhe: `Base64 pronto (${detectedMime})`,
      lojaId: lojaIdLog
    });

    const promptInstrucao = `Analise APENAS o que está claramente legível na embalagem desta foto${segmentoLoja ? ` (segmento: "${segmentoLoja}")` : ''}.
REGRAS OBRIGATÓRIAS:
1. Extraia em "nome" o NOME TÉCNICO COMPLETO E FIEL impresso na embalagem: Marca + Linha/Sublinha + Variante/Textura + Tipo de embalagem (Lata, Garrafa, Long Neck, Pet, Caixa, Sachê, se visível) + Fator de proteção (ex.: FPS 50, SPF 50) + Volumetria exata (ex.: "Cerveja Eisenbahn Pilsen Puro Malte Lata 473ml", "Protetor Solar Facial Avène Mat Perfect Tri-Defense Ultra Fluido FPS 50 40g").
2. Observe atentamente a base/lateral de latas, garrafas e rótulos para ler peso/volume real (ex.: 473ml, 350ml, 269ml, 600ml, 1L, 40g). NUNCA chute ou invente peso/volume. Se estiver nítido na embalagem, defina "volumetria_nitida": true e "volumetria_detectada": "473ml". Só defina "volumetria_nitida": false se realmente estiver ilegível/cortado.
3. NUNCA troque o tipo ou fator do produto impresso no rótulo (ex.: jamais trocar "Desodorante" por "Hidratante" ou "FPS 50" por "FPS 60").
4. PROIBIDO incluir lixo comercial/promocional ("com menor preço", "menor preço", "oferta", "promoção", "barato", "desconto", "frete grátis", "original", "nova fórmula", "edição limitada").
5. Extraia "termo_nucleo" com Marca + Linha/Sublinha + Fator (se houver) + Tipo + Volumetria (se visível) para busca web limpa.
6. Defina "pertence_ao_nicho_loja": true se este item fizer parte do segmento da loja${segmentoLoja ? ` ("${segmentoLoja}")` : ''}, ou false se for de outra vertical (ex.: cerveja/bebida/alimento vendido no freezer de um salão de beleza).
7. REGRA CRÍTICA SOBRE "unidade" (diferenciar CONTEÚDO DA EMBALAGEM de UNIDADE DE VENDA):
   - Se o produto for embalado/industrializado de preço fechado (ex.: shampoo 300ml, protetor solar 40g, perfume 100ml, hidratante 250g, refrigerante 2L, lata 350ml, pacote lacrado 5kg), "unidade" DEVE ser "un".
   - NÃO extraia "g", "ml", "l" ou "kg" do rótulo/nome apenas porque o peso/volume está escrito na embalagem.
   - Use "kg", "g", "l", "ml", "m" ou "cm" APENAS quando for claramente venda a granel, por peso na balança, fracionado ou por medida/corte (ex.: "Queijo Mussarela (kg)", "Carne Bovina", "Tecido por metro", "Açaí por quilo").
   - Na dúvida, o padrão obrigatório é "un".
8. Retorne APENAS JSON válido:
{"termo_nucleo":"Marca + linha/sublinha + tipo + volumetria legível","nome":"Nome técnico completo fiel à embalagem (sem frases promocionais)","marca":"Marca","volumetria_nitida":true,"volumetria_detectada":"473ml","unidade":"un","categoria_sugerida":"Categoria","pertence_ao_nicho_loja":true,"descricao_curta":"Frase curta factual de 1 linha"}`;

    const contextoSistema = montarContextoSegmentoSistema(segmentoLoja, loja);
    const requestBody: Record<string, unknown> = {
      ...(contextoSistema ? { systemInstruction: { parts: [{ text: contextoSistema }] } } : {}),
      contents: [
        {
          parts: [
            { text: promptInstrucao },
            {
              inline_data: {
                mime_type: detectedMime || 'image/jpeg',
                data: cleanBase64
              }
            }
          ]
        }
      ],
      safetySettings: SAFETY_SETTINGS_VAREJO,
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 700,
        responseMimeType: 'application/json'
      }
    };

    const tEtapa2 = performance.now();
    const resData = await invocarGeminiPreencherViaEdgeProxy(
      anexarIdentidadeLojaNoRequestBody(requestBody, loja, {
        tipoOferta: opcoes?.tipoItem === 'servico' ? 'servicos' : 'produtos',
        segmentoFallback: segmentoLoja,
      }),
      lojaIdObrigatorio,
      'economico'
    );
    const finishReason = String(resData?.candidates?.[0]?.finishReason || '');
    const partesResposta = resData?.candidates?.[0]?.content?.parts || [];
    const rawText = Array.isArray(partesResposta)
      ? partesResposta
          .filter((p: any) => !p?.thought && typeof p?.text === 'string')
          .map((p: any) => p.text)
          .join('\n')
          .trim()
      : '';
    const breakdownProxy =
      typeof resData?.tempoGoogleMs === 'number'
        ? ` | db=${resData?.tempoDbMs ?? 0}ms | disc=${resData?.tempoDescobertaMs ?? 0}ms | google=${resData.tempoGoogleMs}ms`
        : '';
    registrarDiagnosticoMobile({
      origem: 'IA-Produto',
      contexto: 'visao_gemini',
      tempoMs: performance.now() - tEtapa2,
      tamanhoKb: tamanhoImagemKb,
      detalhe: `modelo=${resData?.modeloUsado || 'Gemini'} | perfil=economico | tentativa=${resData?.tentativaNumero ?? '?'} | finishReason=${finishReason || 'ok'} | chars=${rawText.length}${breakdownProxy}`,
      lojaId: lojaIdLog
    });

    if (resData) {
      if (rawText) {
        const parsed = extrairJsonDoTexto(rawText);
        if (parsed) {
          const tipoEfetivo: 'produto' | 'servico' = opcoes?.tipoItem === 'servico' ? 'servico' : 'produto';
          const nomeBrutoParsed = String(parsed.nome || '').trim();
          const termoBrutoParsed = String(parsed.termo_nucleo || '').trim();
          const pareceTruncadoOuCorrompido =
            (finishReason === 'MAX_TOKENS' && nomeBrutoParsed.length < 4) ||
            (nomeBrutoParsed.length < 3 && termoBrutoParsed.length < 3);

          if (pareceTruncadoOuCorrompido) {
            registrarDiagnosticoMobile({
              origem: 'IA-Produto',
              contexto: 'visao_gemini',
              nivel: 'ERROR',
              tempoMs: performance.now() - tEtapa2,
              tamanhoKb: tamanhoImagemKb,
              codigoErro: finishReason === 'MAX_TOKENS' ? 'MAX_TOKENS' : 'JSON_CURTO',
              detalhe: `Resposta truncada/incompleta (nomeLen=${nomeBrutoParsed.length}, termoLen=${termoBrutoParsed.length}, rawLen=${rawText.length})`,
              lojaId: lojaIdLog,
              imediato: true
            });
            throw new Error(
              'A leitura da foto foi interrompida antes de identificar o produto completo. Tente novamente com a embalagem bem iluminada.'
            );
          }

          const volumetriaDetectadaRaw = String(parsed.volumetria_detectada || '').trim();
          const volumetriaNoNome = extrairVolumetriaTexto(nomeBrutoParsed);
          const volumetriaNitida =
            parsed.volumetria_nitida === true &&
            Boolean(volumetriaDetectadaRaw || volumetriaNoNome);
          const volumetriaDetectada = volumetriaNitida
            ? volumetriaDetectadaRaw || volumetriaNoNome || ''
            : '';

          const limparVolumetriaNaoNitida = (txt: string): string =>
            txt
              .replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|g|gr|kg|mg|l|lt|litro|litros|un|unid|unidades|gb|tb|caps)\b/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim();

          const marcaIdentificada = String(parsed.marca || '').trim();
          let termoNucleo = String(termoBrutoParsed || nomeBrutoParsed).trim();
          let nomeIdentificado = sanitizarNomeComercialProduto(
            String(nomeBrutoParsed || (termoBrutoParsed.length >= 3 ? termoBrutoParsed : '') || '').trim()
          );

          if (!nomeIdentificado || nomeIdentificado.length < 3) {
            throw new Error(
              'Não foi possível ler o nome completo do produto nesta foto. Tente novamente enquadrando melhor o rótulo.'
            );
          }

          if (!volumetriaNitida) {
            const semVolNucleo = limparVolumetriaNaoNitida(termoNucleo);
            if (semVolNucleo) termoNucleo = semVolNucleo;
            const semVolNome = limparVolumetriaNaoNitida(nomeIdentificado);
            if (semVolNome) nomeIdentificado = semVolNome;
          } else if (volumetriaDetectada) {
            nomeIdentificado = anexarVolumetriaNoTermo(nomeIdentificado, volumetriaDetectada);
          }

          if (marcaIdentificada && !tituloContemMarcaObrigatoria(termoNucleo, marcaIdentificada)) {
            termoNucleo = `${marcaIdentificada} ${termoNucleo}`.trim();
          }

          const termoNucleoLimpo = limparTermoBuscaComercial(termoNucleo, {
            volumetriaExplicita: volumetriaNitida ? volumetriaDetectada : undefined
          });
          if (termoNucleoLimpo) {
            termoNucleo = sanitizarNomeComercialProduto(termoNucleoLimpo);
          } else {
            termoNucleo = sanitizarNomeComercialProduto(termoNucleo);
          }
          if (marcaIdentificada && !tituloContemMarcaObrigatoria(termoNucleo, marcaIdentificada)) {
            termoNucleo = sanitizarNomeComercialProduto(`${marcaIdentificada} ${termoNucleo}`.trim());
          }
          nomeIdentificado = sanitizarNomeComercialProduto(nomeIdentificado);

          let descricaoIdentificada = sanitizarDescricaoPlainText(
            parsed.descricao_curta || parsed.descricao || ''
          );

          const extraidos = extrairDimensoesEPesoTexto(`${nomeIdentificado} ${descricaoIdentificada}`);
          let pesoKgFinal = Number(parsed.peso_kg) > 0 ? Number(parsed.peso_kg) : extraidos.peso_kg;
          let alturaFinal = Number(parsed.altura_cm) > 0 ? Number(parsed.altura_cm) : extraidos.altura_cm;
          let larguraFinal = Number(parsed.largura_cm) > 0 ? Number(parsed.largura_cm) : extraidos.largura_cm;
          let compFinal = Number(parsed.comprimento_cm) > 0 ? Number(parsed.comprimento_cm) : extraidos.comprimento_cm;

          // Não bloqueia em série por 4s+ quando a visão já identificou marca/produto legível;
          // só consulta candidatos em série se o texto lido for curto/ambíguo, com teto estrito de 2500ms.
          const tokensIdentificadosClaros = nomeIdentificado
            .split(/\s+/)
            .filter((t) => t.length >= 2);
          const nomeReconhecivelSemDesambiguar =
            tokensIdentificadosClaros.length >= 3 ||
            (Boolean(marcaIdentificada) && nomeIdentificado.length >= 12);
          const fotoIdentificadaComClareza =
            tipoEfetivo === 'produto' &&
            nomeIdentificado !== 'Produto Identificado' &&
            ((volumetriaNitida && tokensIdentificadosClaros.length >= 3) || nomeReconhecivelSemDesambiguar);

          let candidatosMapeados: ProdutoSugeridoIA[] = [];
          if (
            !fotoIdentificadaComClareza &&
            tipoEfetivo === 'produto' &&
            termoNucleo &&
            termoNucleo.length >= 3 &&
            termoNucleo !== 'Produto Identificado' &&
            Boolean(loja?.id)
          ) {
            const tEtapaCand = performance.now();
            try {
              const candidatosJev = await Promise.race([
                catalogJevService.buscarCandidatosReaisPorFoto({
                  termoNucleo,
                  nomeCompleto: nomeIdentificado,
                  marca: marcaIdentificada || undefined,
                  categoriaSugerida: parsed.categoria_sugerida || 'Geral',
                  segmentoLoja,
                  volumetriaNitida,
                  volumetriaDetectada: volumetriaDetectada || undefined,
                  loja
                }),
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error('TIMEOUT_SERPER_CANDIDATOS_2500MS')), 2500)
                )
              ]);

              const nucleoEhKit = ehOfertaKitOuMultipack(termoNucleo);
              candidatosMapeados = candidatosJev
                .map((cand) => ({
                  ...cand,
                  nome: sanitizarNomeComercialProduto(cand.nome)
                }))
                .filter(
                  (cand) =>
                    (nucleoEhKit || !ehOfertaKitOuMultipack(cand.nome)) &&
                    (!marcaIdentificada || tituloContemMarcaObrigatoria(cand.nome, marcaIdentificada)) &&
                    !possuiFinalidadeOuLinhaIncompativel(nomeIdentificado, cand.nome)
                )
                .map((cand) => {
                  const dimsCand = extrairDimensoesEPesoTexto(cand.nome);
                  const itensRadarUnitarios = cand.itensRadar.filter(
                    (it) =>
                      (nucleoEhKit || !ehOfertaKitOuMultipack(it.titulo, it.loja)) &&
                      (!marcaIdentificada || tituloContemMarcaObrigatoria(it.titulo, marcaIdentificada)) &&
                      !possuiFinalidadeOuLinhaIncompativel(nomeIdentificado, it.titulo)
                  );
                  return {
                    nome: cand.nome,
                    marca: marcaIdentificada || undefined,
                    categoria_sugerida: cand.categoriaSugerida || parsed.categoria_sugerida || 'Geral',
                    preco_venda_estimado: cand.precoMediana,
                    preco_custo_estimado: calcularCustoConservadorPorRadar(
                      cand.precoMediana,
                      cand.menorPreco > 0 ? cand.menorPreco : undefined
                    ),
                    descricao: descricaoIdentificada,
                    tipo_unidade: normalizarSiglaUnidade(
                      resolverUnidadeVendaSeguraIA(cand.tipo_unidade || parsed.unidade || 'un', cand.nome || nomeIdentificado),
                      'lower'
                    ),
                    codigo_barras: '',
                    diferencial: cand.diferencial,
                    termo_nucleo: termoNucleo,
                    volumetria_nitida: Boolean(cand.volumetria),
                    itens_radar: itensRadarUnitarios,
                    peso_kg: dimsCand.peso_kg || pesoKgFinal,
                    altura_cm: dimsCand.altura_cm || alturaFinal,
                    largura_cm: dimsCand.largura_cm || larguraFinal,
                    comprimento_cm: dimsCand.comprimento_cm || compFinal
                  };
                });
            } catch (errCand) {
              registrarDiagnosticoMobile({
                origem: 'IA-Produto',
                contexto: 'serper_candidatos',
                nivel: 'ERROR',
                tempoMs: performance.now() - tEtapaCand,
                tamanhoKb: tamanhoImagemKb,
                detalhe: 'Falha ao buscar candidatos Serper+Jev por foto',
                erro: errCand,
                lojaId: lojaIdLog,
                imediato: true
              });
            }
            registrarDiagnosticoMobile({
              origem: 'IA-Produto',
              contexto: 'serper_candidatos',
              tempoMs: performance.now() - tEtapaCand,
              tamanhoKb: tamanhoImagemKb,
              detalhe: `Candidatos encontrados=${candidatosMapeados.length}`,
              lojaId: lojaIdLog
            });
          }

          // Abre automaticamente o modal de seleção existente SOMENTE quando a embalagem não estiver clara e houver 2+ candidatos distintos
          if (!fotoIdentificadaComClareza && candidatosMapeados.length >= 2) {
            const principal = candidatosMapeados[0];
            return {
              duvida: true,
              marca: marcaIdentificada || undefined,
              termo_nucleo: termoNucleo,
              volumetria_nitida: volumetriaNitida,
              nome: nomeIdentificado !== 'Produto Identificado' ? nomeIdentificado : principal.nome,
              categoria_sugerida: principal.categoria_sugerida || 'Geral',
              preco_venda_estimado: principal.preco_venda_estimado || 0,
              preco_custo_estimado: principal.preco_custo_estimado || 0,
              descricao: descricaoIdentificada,
              tipo_unidade: principal.tipo_unidade || 'un',
              codigo_barras: '',
              itens_radar: principal.itens_radar,
              diferencial: principal.diferencial,
              peso_kg: principal.peso_kg,
              altura_cm: principal.altura_cm,
              largura_cm: principal.largura_cm,
              comprimento_cm: principal.comprimento_cm,
              opcoes_sugeridas: candidatosMapeados
            };
          }

          // Caso único ou foto clara: preserva SEMPRE o nome técnico completo extraído da embalagem (nunca sobrescreve por título de anúncio)
          const candidatoUnico = candidatosMapeados.length === 1 ? candidatosMapeados[0] : null;
          if (candidatoUnico) {
            if (!volumetriaNitida) {
              const volDescobertaUnica = extrairVolumetriaTexto(candidatoUnico.nome);
              if (volDescobertaUnica) {
                nomeIdentificado = anexarVolumetriaNoTermo(nomeIdentificado, volDescobertaUnica);
              }
            }
            pesoKgFinal = candidatoUnico.peso_kg || pesoKgFinal;
            alturaFinal = candidatoUnico.altura_cm || alturaFinal;
            larguraFinal = candidatoUnico.largura_cm || larguraFinal;
            compFinal = candidatoUnico.comprimento_cm || compFinal;
          }
          nomeIdentificado = sanitizarNomeComercialProduto(nomeIdentificado);
          const volumetriaCandidatoUnico =
            volumetriaDetectada || (candidatoUnico?.nome ? extrairVolumetriaTexto(candidatoUnico.nome) : '') || undefined;

          const precisaDimensoes = !pesoKgFinal || !alturaFinal || !larguraFinal || !compFinal;
          const precisaDesc = nomeIdentificado !== 'Produto Identificado' && descricaoEhGenericaOuCurta(descricaoIdentificada);
          const podeConsultarWeb = nomeIdentificado !== 'Produto Identificado' && Boolean(loja?.id);
          const itensRadarExistentes = Array.isArray(candidatoUnico?.itens_radar) ? candidatoUnico!.itens_radar : [];
          const precisaBuscarRadar = podeConsultarWeb && itensRadarExistentes.length < 4;
          const locLojaFoto = obterLocalizacaoLoja(loja);
          const especialidadeLojaFoto = obterEspecialidadeLoja(loja);
          const segmentoCompativelDeterministico = produtoCombinaComSegmentoLoja(
            nomeIdentificado,
            `${segmentoLoja || ''} ${especialidadeLojaFoto || ''}`
          );
          const pertenceAoNichoLoja =
            parsed.pertence_ao_nicho_loja === false
              ? false
              : segmentoCompativelDeterministico;

          const tEtapa3Paralelo = performance.now();
          const [dimsJevRes, descProf, itensRadarFoto, eanDescoberto] = await Promise.all([
            precisaDimensoes
              ? (() => {
                  const tDim = performance.now();
                  return catalogJevService
                    .estimarDimensoesComJev(nomeIdentificado, parsed.categoria_sugerida, descricaoIdentificada)
                    .then((res) => {
                      registrarDiagnosticoMobile({
                        origem: 'IA-Produto',
                        contexto: 'jev_dimensoes',
                        tempoMs: performance.now() - tDim,
                        tamanhoKb: tamanhoImagemKb,
                        detalhe: 'Estimativa de dimensões Jev concluída',
                        lojaId: lojaIdLog
                      });
                      return res;
                    })
                    .catch((dimErr) => {
                      registrarDiagnosticoMobile({
                        origem: 'IA-Produto',
                        contexto: 'jev_dimensoes',
                        nivel: 'ERROR',
                        tempoMs: performance.now() - tDim,
                        tamanhoKb: tamanhoImagemKb,
                        detalhe: 'Falha em estimarDimensoesComJev',
                        erro: dimErr,
                        lojaId: lojaIdLog,
                        imediato: true
                      });
                      return null;
                    });
                })()
              : Promise.resolve(null),
            precisaDesc
              ? (() => {
                  const tDesc = performance.now();
                  let descTimeout = false;
                  return Promise.race([
                    gerarDescricaoComercialProfissional({
                      nome: nomeIdentificado,
                      tipo: tipoEfetivo,
                      marca: parsed.marca || undefined,
                      categoriaNome: candidatoUnico?.categoria_sugerida || parsed.categoria_sugerida || undefined,
                      descricaoAtual: descricaoIdentificada || undefined,
                      codigoBarras: parsed.codigo_barras || undefined,
                      pesoKg: pesoKgFinal,
                      alturaCm: alturaFinal,
                      larguraCm: larguraFinal,
                      comprimentoCm: compFinal,
                      segmentoLoja,
                      especialidadeLoja: especialidadeLojaFoto || undefined,
                      loja,
                      canal: 'cadastro',
                    }).catch(() => ''),
                    new Promise<string>((resolve) =>
                      setTimeout(() => {
                        descTimeout = true;
                        resolve('');
                      }, 4500)
                    )
                  ]).then((res) => {
                    registrarDiagnosticoMobile({
                      origem: 'IA-Produto',
                      contexto: descTimeout ? 'timeout_descricao_ia' : 'descricao_ia',
                      nivel: descTimeout ? 'ERROR' : 'INFO',
                      tempoMs: performance.now() - tDesc,
                      tamanhoKb: tamanhoImagemKb,
                      codigoErro: descTimeout ? 'TIMEOUT' : undefined,
                      detalhe: descTimeout ? 'Descrição excedeu 4500ms (mantida descrição curta)' : `chars=${res.length}`,
                      lojaId: lojaIdLog,
                      imediato: descTimeout
                    });
                    return res;
                  });
                })()
              : Promise.resolve(''),
            precisaBuscarRadar
              ? (() => {
                  const tRadar = performance.now();
                  let radarTimeout = false;
                  return Promise.race([
                    pesquisarPrecosRadarUnificadoProxy({
                      nomeItem: nomeIdentificado,
                      marca: marcaIdentificada || undefined,
                      tipoItem: tipoEfetivo,
                      volumetria: volumetriaCandidatoUnico,
                      segmento: segmentoLoja,
                      especialidade: especialidadeLojaFoto || undefined,
                      cidade: locLojaFoto.cidade || undefined,
                      estado: locLojaFoto.estado || undefined,
                      categoriaNome: candidatoUnico?.categoria_sugerida || parsed.categoria_sugerida || undefined,
                      loja,
                      modoRapido: true,
                      timeoutMs: 4500,
                      pertenceAoNichoLoja
                    }).catch((radarErr) => {
                      registrarDiagnosticoMobile({
                        origem: 'IA-Produto',
                        contexto: 'radar_serper_jev',
                        nivel: 'ERROR',
                        tempoMs: performance.now() - tRadar,
                        tamanhoKb: tamanhoImagemKb,
                        detalhe: 'Falha ao consultar radar Serper+Jev',
                        erro: radarErr,
                        lojaId: lojaIdLog,
                        imediato: true
                      });
                      return itensRadarExistentes;
                    }),
                    new Promise<ItemShoppingSerpApi[]>((resolve) =>
                      setTimeout(() => {
                        radarTimeout = true;
                        resolve(itensRadarExistentes);
                      }, 5000)
                    )
                  ]).then((itensUnificados) => {
                    registrarDiagnosticoMobile({
                      origem: 'IA-Produto',
                      contexto: radarTimeout ? 'timeout_radar_serper_jev' : 'radar_serper_jev',
                      nivel: radarTimeout ? 'ERROR' : 'INFO',
                      tempoMs: performance.now() - tRadar,
                      tamanhoKb: tamanhoImagemKb,
                      codigoErro: radarTimeout ? 'TIMEOUT' : undefined,
                      detalhe: radarTimeout
                        ? 'Radar excedeu 5000ms (evitando travar cadastro)'
                        : `itens=${itensUnificados.length}`,
                      lojaId: lojaIdLog,
                      imediato: radarTimeout
                    });
                    return itensUnificados.length > 0 ? itensUnificados : itensRadarExistentes;
                  });
                })()
              : Promise.resolve(itensRadarExistentes),
            podeConsultarWeb && tipoEfetivo === 'produto' && !parsed.codigo_barras
              ? (() => {
                  const tEan = performance.now();
                  let eanTimeout = false;
                  return Promise.race([
                    catalogJevService
                      .descobrirEAuditarEanComSerperJev({
                        nomeProduto: nomeIdentificado,
                        categoriaNome: parsed.categoria_sugerida || undefined,
                        loja,
                      })
                      .catch(() => null),
                    new Promise<null>((resolve) =>
                      setTimeout(() => {
                        eanTimeout = true;
                        resolve(null);
                      }, 4500)
                    )
                  ]).then((res) => {
                    registrarDiagnosticoMobile({
                      origem: 'IA-Produto',
                      contexto: eanTimeout ? 'timeout_ean_jev' : 'ean_serper_jev',
                      nivel: eanTimeout ? 'ERROR' : 'INFO',
                      tempoMs: performance.now() - tEan,
                      tamanhoKb: tamanhoImagemKb,
                      codigoErro: eanTimeout ? 'TIMEOUT' : undefined,
                      detalhe: eanTimeout ? 'Auditoria EAN excedeu 4500ms' : `encontrado=${Boolean(res?.ean)}`,
                      lojaId: lojaIdLog,
                      imediato: eanTimeout
                    });
                    return res;
                  });
                })()
              : Promise.resolve(null),
          ]);
          registrarDiagnosticoMobile({
            origem: 'IA-Produto',
            contexto: 'promise_all_final',
            tempoMs: performance.now() - tEtapa3Paralelo,
            tamanhoKb: tamanhoImagemKb,
            detalhe: `Total identificarProdutoPorFoto=${Math.round(performance.now() - tInicioIdentFoto)}ms`,
            lojaId: lojaIdLog
          });

          if (dimsJevRes) {
            pesoKgFinal = pesoKgFinal || dimsJevRes.peso_kg;
            alturaFinal = alturaFinal || dimsJevRes.altura_cm;
            larguraFinal = larguraFinal || dimsJevRes.largura_cm;
            compFinal = compFinal || dimsJevRes.comprimento_cm;
          }

          if (descProf && descProf.trim().length >= 350) {
            descricaoIdentificada = descProf;
          }

          const resumoRadar = calcularResumoPrecosRadar(
            itensRadarFoto,
            nomeIdentificado,
            volumetriaCandidatoUnico,
            true
          );
          const ehBebidaOuItemUnitarioMercadinho =
            tipoEfetivo === 'produto' &&
            ehProdutoPesquisadoUnitario(nomeIdentificado) &&
            /\b(cerveja|chopp|refrigerante|refri|suco|agua|energetico|isotônico|isotonico|leite|achocolatado|iogurte|lata|latao|long\s*neck|garrafa\s*pet|269ml|310ml|330ml|350ml|473ml|500ml|550ml|600ml)\b/i.test(
              normalizarTextoFiltroRadar(nomeIdentificado)
            );
          const precoUnicoCandidato =
            resumoRadar.mediana > 0
              ? resumoRadar.mediana
              : (candidatoUnico?.preco_venda_estimado || 0);
          const precoUnicoSuspeitoMultipack =
            resumoRadar.itensValidos.length <= 1 &&
            precoUnicoCandidato > 0 &&
            ((resumoRadar.itensValidos[0] &&
              ehOfertaKitOuMultipack(
                resumoRadar.itensValidos[0].titulo,
                resumoRadar.itensValidos[0].loja
              )) ||
              (ehBebidaOuItemUnitarioMercadinho && precoUnicoCandidato >= 25));

          if (precoUnicoSuspeitoMultipack) {
            registrarDiagnosticoMobile({
              origem: 'IA-Produto',
              contexto: 'preco_unico_suspeito',
              nivel: 'WARN',
              tamanhoKb: tamanhoImagemKb,
              detalhe: `Preço único bloqueado (R$ ${precoUnicoCandidato.toFixed(2)}) por suspeita de pack/fardo para "${nomeIdentificado}"`,
              lojaId: lojaIdLog
            });
          }

          const precoVendaFinal = precoUnicoSuspeitoMultipack ? 0 : precoUnicoCandidato;
          const precoCustoFinal =
            precoVendaFinal <= 0
              ? 0
              : tipoEfetivo === 'servico'
                ? calcularCustoEstimadoServico(precoVendaFinal)
                : calcularCustoConservadorPorRadar(
                    precoVendaFinal,
                    resumoRadar.menorPreco > 0 ? resumoRadar.menorPreco : undefined
                  );
          const codigoBarrasFinal =
            parsed.codigo_barras ||
            (tipoEfetivo === 'produto' && eanDescoberto?.ean && validarGtinGs1(eanDescoberto.ean)
              ? eanDescoberto.ean
              : '');

          return {
            duvida: false,
            marca: marcaIdentificada || undefined,
            termo_nucleo: termoNucleo,
            volumetria_nitida: volumetriaNitida || Boolean(candidatoUnico?.volumetria_nitida),
            pertence_ao_nicho_loja: pertenceAoNichoLoja,
            nome: nomeIdentificado,
            categoria_sugerida: candidatoUnico?.categoria_sugerida || parsed.categoria_sugerida || 'Geral',
            preco_venda_estimado: precoVendaFinal,
            preco_custo_estimado: precoUnicoSuspeitoMultipack
              ? 0
              : (precoCustoFinal || Number(parsed.preco_custo_estimado) || 0),
            descricao: descricaoIdentificada,
            tipo_unidade: normalizarSiglaUnidade(
              resolverUnidadeVendaSeguraIA(
                candidatoUnico?.tipo_unidade || parsed.unidade || parsed.tipo_unidade || 'un',
                nomeIdentificado
              ),
              'lower'
            ),
            codigo_barras: codigoBarrasFinal,
            itens_radar: precoUnicoSuspeitoMultipack
              ? undefined
              : resumoRadar.itensValidos.length > 0
                ? resumoRadar.itensValidos
                : itensRadarFoto.length > 0
                  ? itensRadarFoto
                  : undefined,
            diferencial: candidatoUnico?.diferencial || parsed.diferencial || '',
            peso_kg: pesoKgFinal,
            altura_cm: alturaFinal,
            largura_cm: larguraFinal,
            comprimento_cm: compFinal
          };
        }
      }
    }
  } catch (err: any) {
    const msgErr = err instanceof Error ? err.message : String(err?.message || err);
    const ehTimeout = /timeout|tempo limite|demorou mais|aborterror/i.test(msgErr);
    registrarDiagnosticoMobile({
      origem: 'IA-Produto',
      contexto: ehTimeout ? 'timeout_total' : 'visao_gemini',
      nivel: 'ERROR',
      tempoMs: performance.now() - tInicioIdentFoto,
      tamanhoKb: tamanhoImagemKbLog,
      codigoErro: ehTimeout ? 'TIMEOUT' : 'ERRO_VISAO',
      detalhe: 'Exceção em identificarProdutoPorFoto',
      erro: err,
      lojaId: lojaIdLog,
      imediato: true
    });
    throw err;
  }

  throw new Error('Não foi possível obter resposta da IA para a imagem enviada.');
};

/**
 * Analisa produto a partir de texto (nome, descrição ou código de barras) usando Gemini
 */
export const identificarProdutoPorTextoOuEan = async (
  tipo: 'texto' | 'barcode' | 'descricao',
  valor: string,
  segmentoLoja?: string,
  loja?: any,
  opcoes?: { volumetria?: string; tipoItem?: 'produto' | 'servico' }
): Promise<ProdutoSugeridoIA> => {
  const lojaIdObrigatorio = String(loja?.id || '').trim();
  if (!lojaIdObrigatorio) {
    throw new Error('Loja não identificada para consultar a IA (loja_id ausente). Recarregue a página e tente novamente.');
  }

  const ehServico = opcoes?.tipoItem === 'servico';
  const volumetriaBruta = !ehServico ? (opcoes?.volumetria?.trim() || extrairVolumetriaTexto(valor) || '') : '';
  const volumetriaEfetiva = volumetriaBruta && !ehVolumetriaUnidadePadrao(volumetriaBruta) ? volumetriaBruta : '';
  const termoRadarTexto = !ehServico ? anexarVolumetriaNoTermo(valor, volumetriaEfetiva) : valor;

  const radarPromise: Promise<ItemShoppingSerpApi[]> =
    tipo === 'texto' && loja?.id
      ? pesquisarPrecosRadarUnificadoProxy({
          nomeItem: termoRadarTexto,
          tipoItem: ehServico ? 'servico' : 'produto',
          volumetria: volumetriaEfetiva || undefined,
          segmento: segmentoLoja || undefined,
          loja
        }).catch(() => [] as ItemShoppingSerpApi[])
      : Promise.resolve([] as ItemShoppingSerpApi[]);

  const promptInstrucao = tipo === 'barcode' ? `
Você é um especialista em catálogo de produtos, banco de dados EAN/GS1 e precificação no Brasil.
${segmentoLoja ? `CONTEXTO DA LOJA - SEGMENTO: "${segmentoLoja}".` : ''}
Identifique o produto com o seguinte Código de Barras / EAN: "${valor}".
Se não encontrar o código exato no banco, deduza a categoria e o item mais provável com base no padrão e mercado brasileiro.

Retorne EXCLUSIVAMENTE um objeto JSON válido (sem tags markdown de código e sem texto adicional):
{
  "nome": "Nome comercial completo do produto em português (ex: Desodorante Aerosol Rexona Men Invisible 150ml)",
  "categoria_sugerida": "Nome da categoria mais adequada (ex: Higiene, Bebidas, Alimentos, etc.)",
  "preco_venda_estimado": 0.00,
  "preco_custo_estimado": 0.00,
  "descricao": "Descrição comercial de alta conversão destacando benefícios reais, especificações e modo de uso",
  "tipo_unidade": "UN",
  "codigo_barras": "${valor}",
  "peso_kg": 0.35,
  "altura_cm": 10,
  "largura_cm": 15,
  "comprimento_cm": 20
}
IMPORTANTE SOBRE PESO E DIMENSÕES PARA FRETE:
Estime com inteligência o peso bruto do produto embalado em kg ('peso_kg', ex: 0.35 para 350g, 1.2 para 1.2kg) e as dimensões da embalagem para envio em centímetros ('altura_cm', 'largura_cm', 'comprimento_cm') para cálculo de frete nos Correios e Jadlog.
` : `
Você é um especialista em catálogo de produtos e inteligência de mercado de varejo e e-commerce no Brasil.
${segmentoLoja ? `CONTEXTO DA LOJA - SEGMENTO: "${segmentoLoja}". O item pertence a este segmento comercial.` : ''}
Com base no nome ou termo informado: "${valor}", estruture a ficha cadastral completa do produto com riqueza de detalhes comerciais.
${volumetriaEfetiva ? `VOLUMETRIA / TAMANHO EXATO INFORMADO: "${volumetriaEfetiva}".
REGRA CRÍTICA DE VOLUMETRIA E PREÇO:
- Considere EXCLUSIVAMENTE anúncios e referências de mercado desta exata volumetria/embalagem ("${volumetriaEfetiva}"), descartando embalagens maiores (ex.: galão 1L quando buscado 250ml), menores, refis ou kits com múltiplos itens.
- Estime "preco_venda_estimado" com base na mediana realista de varejo no Brasil para essa exata medida e "preco_custo_estimado" coerente e SEMPRE inferior ao preço de venda.` : 'Estime "preco_custo_estimado" coerente e SEMPRE inferior a "preco_venda_estimado".'}

Retorne EXCLUSIVAMENTE um objeto JSON válido (sem tags markdown de código e sem texto adicional):
{
  "nome": "Nome comercial completo, padronizado e atraente do produto em português",
  "categoria_sugerida": "Nome da categoria mais adequada",
  "preco_venda_estimado": 0.00,
  "preco_custo_estimado": 0.00,
  "descricao": "Descrição comercial completa, persuasiva e estruturada em texto puro (sem markdown/HTML, 600 a 1200 caracteres) destacando benefícios, especificações técnicas principais, uso e diferenciais",
  "tipo_unidade": "UN",
  "codigo_barras": "",
  "peso_kg": 0.35,
  "altura_cm": 10,
  "largura_cm": 15,
  "comprimento_cm": 20
}
IMPORTANTE SOBRE UNIDADE DE MEDIDA ("tipo_unidade"):
- Retorne APENAS a sigla curta de até 4 caracteres (ex.: "UN", "KG", "G", "L", "ML", "M", "CM", "CX", "PCT", "KIT", "PAR"). NUNCA retorne descrição da embalagem ou volumetria (proibido "Frasco 250ml" ou "Unidade (250ml)").
- Diferencie CONTEÚDO DA EMBALAGEM de UNIDADE DE VENDA:
  - Produto embalado/industrializado de preço fechado (ex.: shampoo 300ml, protetor solar 40g, perfume 100ml, hidratante 250g, refrigerante 2L, pacotes lacrados): "tipo_unidade" DEVE ser "UN" (e não venda por peso/fracionado).
  - NÃO extraia "G", "ML", "L" ou "KG" do rótulo/nome apenas porque o peso ou volume está escrito na embalagem.
  - Use "KG", "G", "L", "ML", "M" ou "CM" APENAS quando for claramente vendido a granel, por peso na balança, fracionado ou por medida/corte (ex.: "Queijo Mussarela (kg)", "Carne Bovina por quilo", "Tecido por metro", "Cabo por metro", "Açaí por quilo").
  - Na dúvida, o padrão obrigatório é "UN".
IMPORTANTE SOBRE PESO E DIMENSÕES PARA FRETE:
Estime com inteligência o peso bruto do produto embalado em kg ('peso_kg', ex: 0.35 para 350g, 1.2 para 1.2kg) e as dimensões da embalagem para envio em centímetros ('altura_cm', 'largura_cm', 'comprimento_cm') para cálculo de frete nos Correios e Jadlog.
`;

  const requestBody = {
    contents: [{ parts: [{ text: promptInstrucao }] }],
    safetySettings: SAFETY_SETTINGS_VAREJO,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1400,
      thinkingConfig: { thinkingBudget: 0 },
      responseMimeType: 'application/json'
    }
  };

  const [resData, itensRadar] = await Promise.all([
    invocarGeminiPreencherViaEdgeProxy(
      anexarIdentidadeLojaNoRequestBody(requestBody, loja, {
        tipoOferta: ehServico ? 'servicos' : 'produtos',
        segmentoFallback: segmentoLoja,
      }),
      lojaIdObrigatorio
    ),
    radarPromise
  ]);
  const rawText = resData?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (rawText) {
    const parsed = extrairJsonDoTexto(rawText);
    if (!parsed) {
      throw new Error('Não foi possível interpretar o JSON retornado pela IA.');
    }

    const extraidos = extrairDimensoesEPesoTexto(`${parsed.nome || valor} ${parsed.descricao || ''}`);
    const pesoKgFinal = Number(parsed.peso_kg) > 0 ? Number(parsed.peso_kg) : extraidos.peso_kg;
    const alturaFinal = Number(parsed.altura_cm) > 0 ? Number(parsed.altura_cm) : extraidos.altura_cm;
    const larguraFinal = Number(parsed.largura_cm) > 0 ? Number(parsed.largura_cm) : extraidos.largura_cm;
    const compFinal = Number(parsed.comprimento_cm) > 0 ? Number(parsed.comprimento_cm) : extraidos.comprimento_cm;

    const nomeIdentificado = parsed.nome || valor;
    let descricaoIdentificada = sanitizarDescricaoPlainText(parsed.descricao || '');
    if (nomeIdentificado && (!descricaoIdentificada || descricaoIdentificada.trim().length < 180)) {
      try {
        const descProf = await gerarDescricaoComercialProfissional({
          nome: nomeIdentificado,
          categoriaNome: parsed.categoria_sugerida || undefined,
          descricaoAtual: descricaoIdentificada || undefined,
          codigoBarras: parsed.codigo_barras || (tipo === 'barcode' ? valor : '') || undefined,
          pesoKg: pesoKgFinal,
          alturaCm: alturaFinal,
          larguraCm: larguraFinal,
          comprimentoCm: compFinal,
          segmentoLoja,
          loja,
          canal: 'cadastro',
        });
        if (descProf && descProf.trim().length >= 350) {
          descricaoIdentificada = descProf;
        }
      } catch {
        // Mantém descrição extraída caso o enriquecimento falhe
      }
    }

    const resumoRadar = calcularResumoPrecosRadar(itensRadar, termoRadarTexto, volumetriaEfetiva);
    const precoVendaParsed =
      resumoRadar.mediana > 0
        ? resumoRadar.mediana
        : Number(parsed.preco_venda_estimado) || 0;
    const precoCustoParsed = ehServico
      ? calcularCustoEstimadoServico(precoVendaParsed)
      : calcularCustoConservadorPorRadar(
          precoVendaParsed,
          resumoRadar.menorPreco > 0 ? resumoRadar.menorPreco : undefined
        );

    return {
      nome: nomeIdentificado,
      categoria_sugerida: parsed.categoria_sugerida || 'Geral',
      preco_venda_estimado: precoVendaParsed,
      preco_custo_estimado: precoCustoParsed,
      descricao: descricaoIdentificada,
      tipo_unidade: normalizarSiglaUnidade(
        resolverUnidadeVendaSeguraIA(parsed.tipo_unidade, nomeIdentificado || valor, ehServico),
        'lower'
      ),
      codigo_barras: parsed.codigo_barras || (tipo === 'barcode' ? valor : ''),
      itens_radar: resumoRadar.itensValidos.length > 0 ? resumoRadar.itensValidos : undefined,
      peso_kg: pesoKgFinal,
      altura_cm: alturaFinal,
      largura_cm: larguraFinal,
      comprimento_cm: compFinal
    };
  }

  throw new Error('Não foi possível processar a resposta da IA.');
};

export interface ParametrosDescricaoItemIA {
  nome: string;
  tipoItem: 'produto' | 'servico';
  descricaoAtual?: string;
  categoriaNome?: string;
  subcategoriaNome?: string;
  grupoNome?: string;
  trilhaCategoria?: string;
  duracaoMinutos?: number;
  localPrestacao?: 'loja' | 'externo' | 'ambos';
  segmentoLoja?: string;
  especialidadeLoja?: string;
  loja?: (Partial<Loja> & { id?: string; segmento?: string }) | null;
}

const MAPA_LOCAL_ATENDIMENTO_IA: Record<'loja' | 'externo' | 'ambos', string> = {
  loja: 'Atendimento na loja',
  externo: 'Atendimento em domicílio / externo',
  ambos: 'Atendimento na loja ou em domicílio'
};

/**
 * Gera ou melhora a descrição comercial do produto ou serviço para Catálogo Online e WhatsApp
 * em baixa latência via Edge Function `gemini-proxy` (auto-descoberta dinâmica do Flash mais recente).
 */
export const gerarDescricaoExclusivaIA = async (
  params: ParametrosDescricaoItemIA
): Promise<string> => {
  const tInicioDesc = performance.now();
  const nomeExato = (params.nome || '').trim();
  const descricaoBase = (params.descricaoAtual || '').trim();

  if (!nomeExato && !descricaoBase) {
    throw new Error('Informe o nome ou um rascunho de descrição antes de usar a IA.');
  }

  const ehServico = params.tipoItem === 'servico';
  const ramoEfetivo = (params.segmentoLoja || obterNomeSegmentoLoja(params.loja) || '').trim();
  const sobreLoja = (params.loja?.sobre_loja || '').trim();
  const especialidadeEfetiva = (
    params.especialidadeLoja ||
    (params.loja as any)?.configuracoes_extras?.perfil_negocio?.descricao_especialidade ||
    sobreLoja
  ).trim();
  const categoriaLimpa = (params.categoriaNome || '').trim();
  const subcategoriaLimpa = (params.subcategoriaNome || '').trim();
  const grupoLimpo = (params.grupoNome || '').trim();
  const trilhaCategoria = (
    params.trilhaCategoria ||
    [categoriaLimpa, subcategoriaLimpa, grupoLimpo].filter(Boolean).join(' > ')
  ).trim();

  if (nomeExato) {
    try {
      const descricaoProfissional = await gerarDescricaoComercialProfissional({
        nome: nomeExato,
        tipo: ehServico ? 'servico' : 'produto',
        duracaoMinutos: ehServico ? params.duracaoMinutos : undefined,
        localPrestacao: ehServico ? params.localPrestacao : undefined,
        categoriaNome: categoriaLimpa || undefined,
        subcategoriaNome: subcategoriaLimpa || undefined,
        grupoNome: grupoLimpo || undefined,
        trilhaCategoria: trilhaCategoria || undefined,
        descricaoAtual: descricaoBase || undefined,
        segmentoLoja: ramoEfetivo || undefined,
        especialidadeLoja: especialidadeEfetiva || undefined,
        loja: params.loja,
        canal: 'cadastro',
        forcarRegeneracao: true,
      });
      if (descricaoProfissional && descricaoProfissional.trim()) {
        console.log(
          `%c[HUBI PERF ⏱️]%c [DESCRICAO_IA] Concluído em ${Math.round(performance.now() - tInicioDesc)}ms para "${nomeExato}" (${ehServico ? 'servico' : 'produto'})`,
          'color: #0ea5e9; font-weight: bold;',
          'color: #38bdf8;'
        );
        return descricaoProfissional;
      }
    } catch (errUnificado) {
      console.warn('[GeminiService] Aviso ao gerar descrição comercial unificada, tentando fallback:', errUnificado);
    }
  }

  const contextoSistema = montarContextoSegmentoSistema(ramoEfetivo, params.loja);

  const detalhesContexto: string[] = [];
  if (categoriaLimpa && categoriaLimpa.toLowerCase() !== 'geral') {
    detalhesContexto.push(`Categoria: "${categoriaLimpa}"`);
  }
  if (subcategoriaLimpa) {
    detalhesContexto.push(`Subcategoria: "${subcategoriaLimpa}"`);
  }
  if (grupoLimpo) {
    detalhesContexto.push(`Grupo / Sub-subcategoria: "${grupoLimpo}"`);
  }
  if (trilhaCategoria && trilhaCategoria !== categoriaLimpa) {
    detalhesContexto.push(`Hierarquia completa: "${trilhaCategoria}"`);
  }
  if (ehServico) {
    if (params.duracaoMinutos && params.duracaoMinutos > 0) {
      detalhesContexto.push(`Duração estimada: ${params.duracaoMinutos} minutos`);
    }
    if (params.localPrestacao) {
      detalhesContexto.push(`Modalidade: ${MAPA_LOCAL_ATENDIMENTO_IA[params.localPrestacao]}`);
    }
  }
  if (ramoEfetivo) {
    detalhesContexto.push(`Segmento da loja: "${ramoEfetivo}"`);
  }
  if (especialidadeEfetiva) {
    detalhesContexto.push(`Especialidade da loja: "${especialidadeEfetiva.slice(0, 180)}"`);
  }
  if (sobreLoja && sobreLoja !== especialidadeEfetiva) {
    detalhesContexto.push(`Sobre a loja: "${sobreLoja.slice(0, 180)}"`);
  }

  const blocoContexto = detalhesContexto.length > 0 ? `\nContexto:\n- ${detalhesContexto.join('\n- ')}` : '';
  const blocoBaseLojista =
    descricaoBase &&
    !(
      ehServico &&
      /conte[uú]do da embalagem|garantia e envio|embalagem refor[cç]ada|nota fiscal/i.test(descricaoBase)
    )
      ? `\nDescrição atual escrita pelo lojista (OBRIGATÓRIO preservar e expandir todos os detalhes originais):\n"${descricaoBase.slice(0, 800)}"`
      : '';

  const prompt = ehServico
    ? `Crie uma apresentação profissional, acolhedora e persuasiva em português do Brasil (pt-BR) em TEXTO PURO (plain_text) para o SERVIÇO chamado "${nomeExato || 'Serviço'}"${blocoContexto}${blocoBaseLojista}

Estruture exclusivamente nos blocos adequados a serviços:
- Abertura / Proposta de Valor: título claro seguido de 1 parágrafo acolhedor explicando o que é o procedimento/atendimento e para quem é indicado.
- COMO FUNCIONA / ETAPAS DO ATENDIMENTO: 3 a 4 bullet points (•) com o passo a passo da sessão (avaliação, higienização/preparo, execução técnica, finalização).
- PRINCIPAIS BENEFÍCIOS: 3 bullet points (•) com resultados práticos, bem-estar, estética, durabilidade ou solução técnica entregues.
- RECOMENDAÇÕES E CUIDADOS: 2 bullet points (•) com dicas de preparo antes do atendimento ou manutenção pós-serviço.

Regras obrigatórias:
- Este item é um SERVIÇO (não é uma mercadoria física). É PROIBIDO usar termos de produto físico ou marketplace como "Conteúdo da embalagem", "Envio", "Frete", "Embalagem reforçada", "Produto novo", "Nota fiscal de envio", "Marca", "Modelo", "Garantia de fábrica", "Item original" ou "Estoque".
- Faça revisão ortográfica e gramatical rigorosa em pt-BR (sem neologismos ou erros de digitação como "alcinhe").
- Retorne SOMENTE texto puro (sem HTML e sem Markdown ** ou ##), sem preâmbulos como "Aqui está a descrição:" e sem aspas ao redor.`
    : `Crie e aprimore uma descrição comercial em português do Brasil (pt-BR) para Catálogo Online e WhatsApp de um PRODUTO chamado "${nomeExato || 'Produto'}"${blocoContexto}${blocoBaseLojista}

Regras obrigatórias:
- Se houver uma descrição atual do lojista, preserve e aprimore todas as informações e diferenciais citados por ele.
- Interprete o produto estritamente dentro do segmento comercial informado${ramoEfetivo ? ` ("${ramoEfetivo}")` : ''}.
- Redija em escrita natural (Sentence Case, com maiúsculas apenas no início de frases e nomes próprios — NUNCA devolva o texto todo em CAIXA ALTA).
- Faça revisão ortográfica e gramatical rigorosa em pt-BR, sem palavras inventadas ou erros de digitação.
- Use 3 a 5 bullet points objetivos com emojis discretos destacando características reais e benefícios práticos do produto${nomeExato ? ` "${nomeExato}"` : ''} (sem inventar versões Plus/Pro/Combo ou especificações fictícias).
- Finalize com 1 frase curta de chamada para compra.
- Retorne APENAS o texto final pronto, sem preâmbulos como "Aqui está a descrição:" e sem aspas ao redor.`;

  const requestBody: Record<string, unknown> = {
    ...(contextoSistema ? { systemInstruction: { parts: [{ text: contextoSistema }] } } : {}),
    contents: [{ parts: [{ text: prompt }] }],
    safetySettings: SAFETY_SETTINGS_VAREJO,
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: ehServico ? 1200 : 500,
      thinkingConfig: { thinkingBudget: 0 }
    }
  };

  try {
    const resData = await invocarGeminiPreencherViaEdgeProxy(
      anexarIdentidadeLojaNoRequestBody(requestBody, params.loja, {
        tipoOferta: ehServico ? 'servicos' : 'produtos',
        segmentoFallback: params.segmentoLoja,
        especialidadeFallback: params.especialidadeLoja,
      }),
      params.loja?.id,
      'economico'
    );
    const parts = resData?.candidates?.[0]?.content?.parts || [];
    const textoBruto = parts
      .filter((p: any) => !p?.thought && typeof p?.text === 'string')
      .map((p: any) => p.text)
      .join('');
    if (textoBruto && textoBruto.trim()) {
      let textoFinal = textoBruto.trim();
      if (
        (textoFinal.startsWith('"') && textoFinal.endsWith('"')) ||
        (textoFinal.startsWith("'") && textoFinal.endsWith("'"))
      ) {
        textoFinal = textoFinal.slice(1, -1).trim();
      }
      if (textoFinal) {
        console.log(
          `%c[HUBI PERF ⏱️]%c [DESCRICAO_IA] Concluído em ${Math.round(performance.now() - tInicioDesc)}ms para "${nomeExato || 'rascunho'}" (${params.tipoItem})`,
          'color: #0ea5e9; font-weight: bold;',
          'color: #38bdf8;'
        );
        return textoFinal;
      }
    }
  } catch (err) {
    console.warn('[GeminiService] Erro ao gerar descrição comercial via gemini-proxy:', err);
  }

  throw new Error('Não foi possível melhorar a descrição com IA no momento. Seu texto atual foi mantido.');
};

export interface FotoResultadoInternet {
  url: string;
  titulo: string;
  fonte: string;
  thumbnail?: string;
  urlOriginal?: string;
  largura?: number;
  altura?: number;
}

export interface ResultadoIdentificacaoVisualBusca {
  termoCompleto: string;
  termoSimplificado: string;
  termosAlternativos: string[];
}

function derivarTermoSimplificadoBusca(termoCompleto: string): string {
  const palavras = termoCompleto
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 1 && !/^(de|da|do|das|dos|para|com|em|e|ou)$/i.test(p));
  if (palavras.length <= 2) return termoCompleto.trim();
  return `${palavras[0]} ${palavras[1]}`.trim();
}

/**
 * Identifica Marca + Nome Comercial + Peso/Volume/Modelo a partir de uma imagem (blob:, data: ou https:)
 * exclusivamente via Edge Function `gemini-proxy`.
 */
export const identificarTermoBuscaPorFotoIA = async (
  fotoUrlOuBase64: string,
  segmentoLoja?: string,
  loja?: (Partial<Loja> & { id?: string; segmento?: string }) | null,
  nomeAtual?: string,
  payloadPronto?: PayloadBase64IA | null
): Promise<ResultadoIdentificacaoVisualBusca | null> => {
  try {
    const lojaIdObrigatorio = String(loja?.id || '').trim();
    if (!lojaIdObrigatorio) {
      throw new Error('Loja não identificada para consultar a IA (loja_id ausente). Recarregue a página e tente novamente.');
    }

    const tEtapa1 = performance.now();
    let cleanBase64 = payloadPronto?.base64Limpo || '';
    let detectedMime = payloadPronto?.mimeType || 'image/jpeg';

    if (!cleanBase64) {
      const comprimida = await comprimirImagemParaIA(fotoUrlOuBase64);
      cleanBase64 = comprimida.base64;
      detectedMime = comprimida.mimeType || 'image/jpeg';
    }
    console.log(`[IA-Produto] Etapa 1: Base64 pronto em ${Math.round(performance.now() - tEtapa1)}ms`);

    const ramoEfetivo = (segmentoLoja || obterNomeSegmentoLoja(loja) || '').trim();
    const contextoSistema = montarContextoSegmentoSistema(ramoEfetivo, loja);

    const promptInstrucao = `Identifique o produto da foto${ramoEfetivo ? ` (segmento: "${ramoEfetivo}")` : ''}${nomeAtual ? ` (dica: "${nomeAtual}")` : ''}. Retorne APENAS JSON válido:
{"termo_completo":"Marca + Produto + Peso/Volume","termo_simplificado":"Marca + Produto (2-3 palavras)","termos_alternativos":["variação 1"]}`;

    const requestBody: Record<string, unknown> = {
      ...(contextoSistema ? { systemInstruction: { parts: [{ text: contextoSistema }] } } : {}),
      contents: [
        {
          parts: [
            { text: promptInstrucao },
            {
              inline_data: {
                mime_type: detectedMime || 'image/jpeg',
                data: cleanBase64
              }
            }
          ]
        }
      ],
      safetySettings: SAFETY_SETTINGS_VAREJO,
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 256,
        responseMimeType: 'application/json'
      }
    };

    const tEtapa2 = performance.now();
    const resData = await invocarGeminiPreencherViaEdgeProxy(
      anexarIdentidadeLojaNoRequestBody(requestBody, loja, { segmentoFallback: segmentoLoja }),
      lojaIdObrigatorio
    );
    console.log(
      `[IA-Produto] Etapa 2: ${resData?.modeloUsado || 'Gemini'} (tentativa ${resData?.tentativaNumero ?? '?'}) em ${Math.round(performance.now() - tEtapa2)}ms`
    );
    const rawText = resData?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = extrairJsonDoTexto(rawText) as {
      termo_completo?: unknown;
      termo_simplificado?: unknown;
      termos_alternativos?: unknown;
    } | null;

    if (!parsed) return null;

    const termoCompleto = String(parsed.termo_completo || '').trim();
    const termoSimplificadoBruto = String(parsed.termo_simplificado || '').trim();
    const termosAlternativos = Array.isArray(parsed.termos_alternativos)
      ? parsed.termos_alternativos.map((t) => String(t).trim()).filter(Boolean)
      : [];

    const termoPrincipal = termoCompleto || termosAlternativos[0] || '';
    if (!termoPrincipal) return null;

    const termoSimplificado =
      termoSimplificadoBruto || derivarTermoSimplificadoBusca(termoPrincipal);

    return {
      termoCompleto: termoPrincipal,
      termoSimplificado,
      termosAlternativos
    };
  } catch (err) {
    console.warn('Aviso ao identificar termo de busca visual pela foto:', err);
    if (err instanceof Error && err.message.trim()) {
      throw err;
    }
    throw new Error('Não foi possível identificar o produto a partir da foto. Tente novamente.');
  }
};

/**
 * Analisa a foto do produto com IA multimodal e extrai os melhores termos de busca comercial para encontrar fotos idênticas
 */
export const extrairTermosBuscaVisualPorFoto = async (
  fotoUrlOuBase64: string,
  nomeAtual?: string,
  segmentoLoja?: string,
  loja?: (Partial<Loja> & { id?: string; segmento?: string }) | null
): Promise<string[]> => {
  const ident = await identificarTermoBuscaPorFotoIA(fotoUrlOuBase64, segmentoLoja, loja, nomeAtual);
  if (!ident) return [];

  const lista = [ident.termoCompleto, ident.termoSimplificado, ...ident.termosAlternativos]
    .map((t) => t.trim())
    .filter(Boolean);

  return Array.from(new Set(lista));
};

/**
 * Pesquisa fotos reais do produto na internet combinando Foto de Referência (IA de Visão) + Nome Comercial + Segmento da Loja
 * e buscando fotos ativas em lojas e e-commerces brasileiros.
 */
export const pesquisarFotosProdutoNaInternet = async (
  termo: string,
  codigoBarras?: string,
  fotoReferencia?: string,
  segmentoLoja?: string,
  loja?: any,
  tipoItem: 'produto' | 'servico' = 'produto',
  contextoCategoria?: string,
  opcoesExtras?: {
    grupoNome?: string;
    subcategoriaNome?: string;
    categoriaNome?: string;
    especialidadeLoja?: string;
    ignorarCache?: boolean;
  }
): Promise<FotoResultadoInternet[]> => {
  const fotos: FotoResultadoInternet[] = [];
  const urlsVistas = new Set<string>();
  const ehServico = tipoItem === 'servico';
  const especialidadeEfetiva = (opcoesExtras?.especialidadeLoja || obterEspecialidadeLoja(loja) || '').trim();
  const contextoCatLimpo = (contextoCategoria || '').trim();

  const registrarFoto = (
    url: string,
    titulo: string,
    fonte: string,
    thumbnail?: string,
    urlOriginal?: string,
    largura?: number,
    altura?: number
  ) => {
    if (!url || typeof url !== 'string') return;
    const limpa = url.trim();
    if (!limpa.startsWith('http://') && !limpa.startsWith('https://')) return;
    if (urlsVistas.has(limpa)) return;
    const lower = limpa.toLowerCase();
    if (lower.endsWith('.svg') || lower.endsWith('.tif') || lower.endsWith('.tiff') || lower.endsWith('.ogg') || lower.endsWith('.pdf')) {
      return;
    }
    urlsVistas.add(limpa);
    fotos.push({
      url: limpa,
      titulo: titulo.trim() || termo,
      fonte,
      thumbnail: thumbnail || limpa,
      urlOriginal: urlOriginal || limpa,
      largura,
      altura
    });
  };

  const ramoEfetivo = segmentoLoja || obterNomeSegmentoLoja(loja) || '';
  const ramoCurto = extrairRamoCurtoLoja(ramoEfetivo);
  const termoLimpo = limparTermoParaBuscaGoogle(termo) || termo.trim();
  let termoBaseBusca = termoLimpo;

  const termosVisuaisFallback: string[] = [];
  if (!termoBaseBusca && fotoReferencia) {
    // Apenas se NÃO houver nome digitado e houver uma foto, aciona a IA Multimodal (Gemini Vision)
    try {
      const termosVisuais = await extrairTermosBuscaVisualPorFoto(fotoReferencia, '', ramoEfetivo, loja);
      for (const tv of termosVisuais) {
        const tvLimpo = limparTermoParaBuscaGoogle(tv);
        if (tvLimpo && !termosVisuaisFallback.includes(tvLimpo)) {
          termosVisuaisFallback.push(tvLimpo);
        }
      }
      if (termosVisuaisFallback.length > 0) {
        termoBaseBusca = termosVisuaisFallback[0];
      }
    } catch (e) {
      console.warn('Não foi possível extrair termos visuais da foto:', e);
    }
  }

  // PASSO 2 (A): Serper.dev (Google Images Engine) via Edge Function (com fallback hierárquico de chave)
  let serpApiKey = obterSerpApiKey(loja);
  if (!serpApiKey && loja?.id) {
    serpApiKey = await obterOuBuscarSerpApiKey(loja);
  }

  if (!serpApiKey && !loja?.id) {
    throw new SerpApiAuthError(
      'Cadastre sua chave gratuita do Serper.dev (2.500 consultas grátis) nas Configurações da Loja para buscar fotos de produtos.'
    );
  }

  const queryHierarquicaPreview = montarQueryHierarquicaFotos(
    termoBaseBusca,
    {
      grupoNome: opcoesExtras?.grupoNome,
      subcategoriaNome: opcoesExtras?.subcategoriaNome,
      categoriaNome: opcoesExtras?.categoriaNome,
      segmentoLoja: ramoEfetivo,
      especialidadeLoja: especialidadeEfetiva,
      contextoCategoria: contextoCatLimpo || undefined
    },
    { ancorarEntreAspas: false }
  );

  console.log(
    '%c[HUBI IMAGENS]%c Buscando fotos no Google Images via Serper.dev...',
    'background: #0284c7; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
    'color: #0284c7; font-weight: bold;',
    { 
      temChave: Boolean(serpApiKey),
      lojaId: loja?.id,
      lojaNome: loja?.nome_fantasia,
      tipoItem,
      ramoAtividade: ramoCurto || ramoEfetivo || 'N/A',
      grupoNome: opcoesExtras?.grupoNome || undefined,
      subcategoriaNome: opcoesExtras?.subcategoriaNome || undefined,
      categoriaNome: opcoesExtras?.categoriaNome || undefined,
      especialidadeLoja: especialidadeEfetiva || undefined,
      termoPrincipal: termoBaseBusca,
      queryHierarquica: queryHierarquicaPreview
    }
  );

  let erroBuscaSerper: Error | null = null;
  if ((serpApiKey || loja?.id) && termoBaseBusca) {
    try {
      const resultadosSerpApi = await buscarFotosGoogleImagesSerpApi(
        termoBaseBusca,
        serpApiKey,
        {
          lojaId: loja?.id,
          numResultados: 30,
          ramoAtividade: ramoEfetivo,
          tipoItem,
          especialidadeLoja: especialidadeEfetiva,
          grupoNome: opcoesExtras?.grupoNome,
          subcategoriaNome: opcoesExtras?.subcategoriaNome,
          categoriaNome: opcoesExtras?.categoriaNome,
          contextoCategoria: contextoCatLimpo || undefined,
          ignorarCache: opcoesExtras?.ignorarCache
        }
      );
      console.log(
        `%c[HUBI IMAGENS]%c SerpApi retornou ${resultadosSerpApi.length} fotos para "${queryHierarquicaPreview || termoBaseBusca}"`,
        'background: #16a34a; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
        'color: #16a34a; font-weight: bold;'
      );

      // Validação semântica e filtro com HUBI JEV (garantia mínima de 12-20 fotos)
      let fotosParaRegistrar = resultadosSerpApi;
      try {
        fotosParaRegistrar = await catalogJevService.filtrarFotosCompativeisComJev(
          termoBaseBusca,
          ramoEfetivo,
          resultadosSerpApi,
          tipoItem
        );
      } catch (errJev) {
        console.warn('[HUBI JEV] Degradação graciosa ao filtrar fotos:', errJev);
      }

      for (const item of fotosParaRegistrar) {
        registrarFoto(
          item.urlOriginal,
          item.titulo,
          item.fonte || 'Google Imagens',
          item.urlThumbnail,
          item.urlOriginal,
          item.largura,
          item.altura
        );
      }
    } catch (err) {
      if (err instanceof SerpApiQuotaError || err instanceof SerpApiAuthError) {
        throw err;
      }
      erroBuscaSerper = err instanceof Error ? err : new Error(String(err || 'Erro ao buscar fotos na internet.'));
      console.warn('[HUBI IMAGENS] Aviso: Erro na busca via SerpApi:', err);
    }
  } else {
    console.log('[HUBI IMAGENS] Nenhuma chave SerpApi configurada para a loja. Buscando em fontes alternativas...');
  }

  // Se a SerpApi já retornou fotos, retorna IMEDIATAMENTE sem esperar por fontes secundárias lentas
  if (fotos.length > 0) {
    if (fotos.length === 0 && erroBuscaSerper) {
    throw erroBuscaSerper;
  }

  return fotos.slice(0, 20);
  }

  // PASSO 2 (B): Busca Web via Proxy Local (apenas em ambiente de desenvolvimento Vite)
  const termosWebFallback = queryHierarquicaPreview
    ? [queryHierarquicaPreview]
    : termosVisuaisFallback.slice(0, 2);
  if (import.meta.env.DEV && fotos.length === 0) {
    for (const qTermo of termosWebFallback) {
      if (fotos.length >= 10) break;
      try {
        const ctrl = new AbortController();
        const tId = setTimeout(() => ctrl.abort(), 2500);
        const resWeb = await fetch(`/api/buscar-fotos-web?q=${encodeURIComponent(qTermo)}`, { signal: ctrl.signal });
        clearTimeout(tId);
        const cType = resWeb.headers.get('content-type') || '';
        if (resWeb.ok && cType.includes('application/json')) {
          const dataWeb = await resWeb.json();
          const resultados = Array.isArray(dataWeb.results) ? dataWeb.results : [];
          for (const item of resultados) {
            const rawImg = item.image || item.thumbnail;
            if (rawImg) {
              const cleanRaw = rawImg.replace(/^https?:\/\//, '');
              const urlSegura = `https://images.weserv.nl/?url=${encodeURIComponent(cleanRaw)}&w=600&output=jpg`;
              registrarFoto(urlSegura, item.title || qTermo, 'Lojas / Web');
            }
          }
        }
      } catch {}
    }
  }

  // PASSO 2 (C): Consulta Open Food / Beauty / Products Facts (apenas se houver código de barras ou se a loja não tiver SerpApi)
  const deveConsultarOpenFacts = fotos.length === 0 && (Boolean(codigoBarras?.trim()) || (!serpApiKey && !loja?.id));
  if (deveConsultarOpenFacts) {
    try {
      const termoOFF = codigoBarras?.trim() || termoLimpo;
      const apis = [
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(termoOFF)}&search_simple=1&action=process&json=1&page_size=6`,
        `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(termoOFF)}&search_simple=1&action=process&json=1&page_size=6`,
        `https://world.openproductsfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(termoOFF)}&search_simple=1&action=process&json=1&page_size=6`
      ];

      await Promise.allSettled(
        apis.map(async (urlAPI) => {
          try {
            const ctrl = new AbortController();
            const tId = setTimeout(() => ctrl.abort(), 2000);
            const res = await fetch(urlAPI, { signal: ctrl.signal });
            clearTimeout(tId);
            if (res.ok) {
              const data = await res.json();
              const produtos = data?.products || [];
              for (const p of produtos) {
                const img = p.image_front_url || p.image_url || p.image_front_small_url || p.image_small_url;
                if (img) {
                  const cleanImg = img.replace(/^https?:\/\//, '');
                  const imgSegura = `https://images.weserv.nl/?url=${encodeURIComponent(cleanImg)}&w=600&output=jpg`;
                  registrarFoto(imgSegura, p.product_name || p.generic_name || termoLimpo, 'Catálogo Oficial');
                }
              }
            }
          } catch {}
        })
      );
    } catch (err) {
      console.warn('Aviso: Erro ao consultar Open Facts:', err);
    }
  }

  if (fotos.length === 0 && erroBuscaSerper) {
    throw erroBuscaSerper;
  }

  return fotos.slice(0, 20);
};

const cachePreencherIAMemoria = new Map<string, EntradaCacheSessao<ProdutoSugeridoIA>>();
const cacheGeminiTextoPreencherMemoria = new Map<string, EntradaCacheSessao<RespostaGeminiPreencherIA>>();

interface RespostaGeminiPreencherIA {
  nome_padronizado?: string;
  nome?: string;
  descricao_curta?: string;
  descricao_comercial?: string;
  descricao?: string;
  categoria_sugerida?: string;
  subcategoria_sugerida?: string;
  tipo_unidade?: string;
  peso_kg?: number;
  altura_cm?: number;
  largura_cm?: number;
  comprimento_cm?: number;
}

interface GeminiProxyResponse {
  ok?: boolean;
  modeloUsado?: string;
  tentativaNumero?: number;
  tempoDbMs?: number;
  tempoDescobertaMs?: number;
  tempoGoogleMs?: number;
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
  error?: string | { message?: string };
}

/**
 * Invoca o Gemini estritamente via Edge Function `gemini-proxy` (Zero-Trust BYOK, sem chaves no front-end).
 * A Edge Function resolve e faz cache dinâmico do modelo `gemini-*-flash` mais recente via ListModels.
 */
async function invocarGeminiPreencherViaEdgeProxy(
  requestBody: Record<string, unknown>,
  lojaId?: string,
  perfil: PerfilModeloGemini = 'principal'
): Promise<GeminiProxyResponse> {
  return await invocarGeminiProxyDireto<GeminiProxyResponse>({
    perfil,
    action: 'generateContent',
    requestBody,
    loja_id: lojaId,
    lojaId
  });
}

/**
 * Atualiza/preenche um produto a partir do NOME COMERCIAL através do SerpApi Shopping + Jev (System One) + Gemini Flash (via Edge Function).
 * NUNCA envia imagens, NUNCA dispara busca redundante de fotos quando o formulário já possui imagens e NUNCA sobrescreve o nome informado pelo usuário.
 */
/**
 * Calcula custo operacional realista (insumos/materiais) para prestação de serviços (~18% do valor cobrado),
 * garantindo que seja sempre significativamente menor que o preço de venda do serviço.
 */
export const calcularCustoEstimadoServico = (precoVenda: number): number => {
  if (!Number.isFinite(precoVenda) || precoVenda <= 0) return 0;
  if (precoVenda <= 2) return 0;
  const estimado = Math.round(precoVenda * 0.18);
  return Math.min(Math.max(1, estimado), Math.max(0, Math.floor(precoVenda - 1)));
};

const calcularMedianaPrecos = (precos: number[]): number => {
  const ordenados = precos.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b);
  if (ordenados.length === 0) return 0;
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 0
    ? (ordenados[meio - 1] + ordenados[meio]) / 2
    : ordenados[meio];
};

const extrairVolumetriaTexto = (texto: string): string | undefined => {
  const limpo = (texto || '').replace(/\s+/g, ' ').trim();
  if (!limpo) return undefined;
  const matchNum = limpo.match(
    /\b\d+(?:[.,]\d+)?\s*(?:ml|l|lt|lts|litros?|g|gr|gramas?|kg|kilos?|mg|un|und|unid|unidades?|cx|caixas?|pct|pacotes?|pares?|cm|mm|m|metros?|pol|w|watts?|v|volts?|gb|tb|oz)\b/i
  );
  if (matchNum?.[0]) return matchNum[0].trim();
  const matchGrupo = limpo.match(/\b(?:kit|combo|caixa\s+c\/\s*\d+|c\/\s*\d+\s*(?:un|und|unid|unidades?)?)\b/i);
  return matchGrupo?.[0]?.trim();
};

const ehVolumetriaUnidadePadrao = (volumetria?: string): boolean => {
  if (!volumetria) return false;
  const norm = volumetria
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[()]/g, ' ') // 🔴 [INCLUSÃO]
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return [
    '1 unidade padrao',
    '1 unidade',
    'unidade',
    '1 un',
    'un',
    'pc',
    '1 pc',
    'par',
    '1 par',
    'cj',
    '1 cj'
  ].includes(norm); // 🔴 [ALTERAÇÃO] Reconhece variações unitárias além de '1 Unidade (padrão)'
};

const limparTermoSemUnidadePadrao = (texto: string): string => // 🔴 [INCLUSÃO] Remove sufixos literais de 1 Unidade da query do Radar
  (texto || '')
    .replace(/\(\s*1\s*unidade(?:\s*\(padr[aã]o\))?\s*\)/gi, '')
    .replace(/\b1\s*unidade(?:\s*\(padr[aã]o\))?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

const ehSegmentoModaOuVestuario = (segmento?: string, especialidade?: string): boolean => { // 🔴 [INCLUSÃO]
  const texto = `${segmento || ''} ${especialidade || ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /\b(moda|vestuario|calcado|calcados|lingerie|intima|praia|fitness|boutique|confeccao|roupa|roupas)\b/i.test(texto);
};

const STOPWORDS_MODA_VESTUARIO = new Set([ // 🔴 [INCLUSÃO] Conectivos e adjetivos longos que reduzem resultados na busca de vestuário
  'com', 'para', 'pra', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'e', 'ou', 'por', 'estilo', 'modelo', 'tipo', 'super', 'mega', 'ultra', 'ideal',
  'perfeito', 'perfeita', 'lindo', 'linda', 'novo', 'nova', 'original', 'exclusivo',
  'exclusiva', 'premium', 'tendencia', 'moda', 'look', 'peca', 'unidade'
]);

const extrairTermoCompactoModaVestuario = (nomeProduto: string, maxTermos = 5): string => { // 🔴 [INCLUSÃO] Extrai os 3 a 5 termos principais da peça
  const limpo = limparTermoSemUnidadePadrao(nomeProduto)
    .replace(/[|/\\,;:!?()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!limpo) return '';

  const palavras = limpo.split(' ').filter(Boolean);
  const principais: string[] = [];
  for (const palavra of palavras) {
    const norm = palavra.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (norm.length <= 1) continue;
    if (STOPWORDS_MODA_VESTUARIO.has(norm)) continue;
    if (!principais.some((p) => p.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === norm)) {
      principais.push(palavra);
    }
    if (principais.length >= maxTermos) break;
  }

  if (principais.length >= 3) {
    return principais.join(' ');
  }
  return palavras.slice(0, Math.min(maxTermos, palavras.length)).join(' ');
};

const extrairPistaEspecialidadeModa = (especialidade?: string, termoBase?: string): string => { // 🔴 [INCLUSÃO]
  const espNorm = (especialidade || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const termoNorm = (termoBase || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pistas = ['feminino', 'feminina', 'masculino', 'masculina', 'infantil', 'fitness', 'praia', 'intima', 'plus size'];
  for (const pista of pistas) {
    if (espNorm.includes(pista) && !termoNorm.includes(pista.slice(0, 6))) {
      return pista === 'feminina' ? 'feminino' : pista === 'masculina' ? 'masculino' : pista;
    }
  }
  return '';
};

const REGEX_INSUMO_TECIDO_FORA_NICHO = // 🔴 [INCLUSÃO] Descarta tecidos por metro / insumos industriais na busca de peças prontas de Moda
  /\b(tecido\s+(?:por|ao|o)?\s*metro|por\s+metro|metro\s+linear|rolo\s+de\s+tecido|peca\s+de\s+tecido|malharia\s+kg|retalho|aviamento|aviamentos|atacado\s+tecido|tecelagem)\b/i;

const anexarVolumetriaNoTermo = (termo: string, volumetria?: string): string => {
  const base = limparTermoSemUnidadePadrao(termo || ''); // 🔴 [ALTERAÇÃO]
  const vol = (volumetria || '').trim();
  if (!vol || ehVolumetriaUnidadePadrao(vol)) return base;
  if (!base) return vol;
  const baseCompacto = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '');
  const volCompacto = vol
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '');
  if (volCompacto && baseCompacto.includes(volCompacto)) return base;
  return `${base} ${vol}`;
};

/**
 * Calcula custo conservador e realista a partir do preço sugerido de varejo (~55%)
 * com trava matemática obrigatória garantindo custo estritamente menor que `menorPrecoRadar`.
 */
export const calcularCustoConservadorPorRadar = (
  precoVendaVarejo: number,
  menorPrecoRadar?: number
): number => {
  const venda = Number(precoVendaVarejo) || 0;
  if (venda <= 0) return 0;
  const base = venda * 0.55;
  const menor = Number(menorPrecoRadar) || 0;
  const teto = menor > 0 ? Math.min(venda * 0.6, menor * 0.85) : venda * 0.6;
  const resultado = Number(Math.min(base, teto).toFixed(2));
  if (resultado >= venda) {
    return Number(Math.max(0.01, venda * 0.55).toFixed(2));
  }
  return resultado > 0 ? resultado : 0;
};

const normalizarTextoFiltroRadar = (texto: string): string =>
  (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const ehProdutoPesquisadoUnitario = (nomeProduto: string): boolean => {
  const norm = normalizarTextoFiltroRadar(nomeProduto);
  if (!norm) return true;
  return !ehOfertaKitOuMultipack(nomeProduto) && !/\b(cronograma|conjunto)\b/i.test(norm);
};

const ehTituloKitOuCombo = (titulo: string): boolean => {
  if (ehOfertaKitOuMultipack(titulo)) return true;
  const norm = normalizarTextoFiltroRadar(titulo);
  if (!norm) return false;
  if (/\b(cronograma|conjunto)\b/i.test(norm)) {
    return true;
  }
  if (
    /[a-z0-9]{2,}\s*\+\s*[a-z]{3,}/i.test(norm) ||
    /\+\s*(?:shampoo|condicionador|mascara|oleo|serum|leave|creme|ampola|tratamento|refil|brinde|un|itens)\b/i.test(
      norm
    )
  ) {
    return true;
  }
  return false;
};

const extrairMedidaNormalizada = (
  texto: string
): { dimensao: 'vol' | 'peso'; valorBase: number } | null => {
  const norm = normalizarTextoFiltroRadar(texto);
  const m = norm.match(/\b(\d+(?:[.,]\d+)?)\s*(ml|l|lt|lts|litros?|g|gr|gramas?|kg|kilos?)\b/i);
  if (!m) return null;
  const num = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;
  const un = m[2].toLowerCase();
  if (un === 'ml') return { dimensao: 'vol', valorBase: num };
  if (un === 'l' || un === 'lt' || un === 'lts' || un.startsWith('litro')) {
    return { dimensao: 'vol', valorBase: num * 1000 };
  }
  if (un === 'g' || un === 'gr' || un.startsWith('grama')) {
    return { dimensao: 'peso', valorBase: num };
  }
  if (un === 'kg' || un.startsWith('kilo')) {
    return { dimensao: 'peso', valorBase: num * 1000 };
  }
  return null;
};

const possuiMedidaMaiorIncompativel = (titulo: string, volumetriaAlvo?: string): boolean => {
  if (!volumetriaAlvo || ehVolumetriaUnidadePadrao(volumetriaAlvo)) return false;
  const alvo = extrairMedidaNormalizada(volumetriaAlvo);
  if (!alvo) return false;

  const normTitulo = normalizarTextoFiltroRadar(titulo);
  const regex = /\b(\d+(?:[.,]\d+)?)\s*(ml|l|lt|lts|litros?|g|gr|gramas?|kg|kilos?)\b/gi;
  const medidasNoTitulo: Array<{ dimensao: 'vol' | 'peso'; valorBase: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(normTitulo)) !== null) {
    const medidaItem = extrairMedidaNormalizada(match[0]);
    if (medidaItem) {
      medidasNoTitulo.push(medidaItem);
    }
  }

  // Se o título truncado ("...") omitiu a medida, não contradiz
  if (medidasNoTitulo.length === 0) return false;

  const mesmaDim = medidasNoTitulo.filter((m) => m.dimensao === alvo.dimensao);
  if (mesmaDim.length > 0) {
    return !mesmaDim.some((m) => m.valorBase >= alvo.valorBase * 0.70 && m.valorBase <= alvo.valorBase * 1.25);
  }

  // Dimensão explicitamente contraditória (ex.: 200ml para item de 55g)
  return true;
};

const filtrarOfertasRadarLimpas = (
  itens: ItemShoppingSerpApi[],
  nomeReferencia: string = '',
  volumetriaAlvo?: string,
  opcoes?: { ehModaVestuario?: boolean; marcaObrigatoria?: string } // 🔴 [INCLUSÃO]
): ItemShoppingSerpApi[] => {
  const brutos = (Array.isArray(itens) ? itens : []).filter((it) => Number(it?.preco) > 0);
  if (brutos.length === 0) return [];

  const nacionais = !ehCompraInternacional(nomeReferencia)
    ? brutos.filter((c) => !ehCompraInternacional(`${c.loja} ${c.url || ''}`))
    : brutos;
  const baseNacional = nacionais.length > 0 ? nacionais : brutos;

  const produtoUnitario = ehProdutoPesquisadoUnitario(nomeReferencia);
  const volAlvo = (volumetriaAlvo?.trim() || extrairVolumetriaTexto(nomeReferencia) || '').trim();
  const filtrarPorMedida = Boolean(volAlvo && !ehVolumetriaUnidadePadrao(volAlvo));
  const filtrarInsumoModa = // 🔴 [INCLUSÃO]
    Boolean(opcoes?.ehModaVestuario) && !/\b(tecido|metro|rolo|retalho)\b/i.test(normalizarTextoFiltroRadar(nomeReferencia));

  const compativeis = baseNacional.filter((item) => {
    const tituloItem = item?.titulo || '';
    const textoOferta = `${tituloItem} ${item?.url || ''}`;
    if (opcoes?.marcaObrigatoria && !tituloContemMarcaObrigatoria(tituloItem, opcoes.marcaObrigatoria)) {
      return false;
    }
    if (possuiFinalidadeOuLinhaIncompativel(nomeReferencia, tituloItem)) {
      return false;
    }
    if (ehOfertaAcessorioIncompativel(nomeReferencia, textoOferta)) {
      return false;
    }
    if (possuiCapacidadeDigitalIncompativel(nomeReferencia, tituloItem)) {
      return false;
    }
    if (possuiFatorOuGraduacaoContraditoria(nomeReferencia, tituloItem)) {
      return false;
    }
    if (ehAmostraOuMiniaturaIncompativel(nomeReferencia, tituloItem)) {
      return false;
    }
    if (
      produtoUnitario &&
      (ehOfertaKitOuMultipack(tituloItem, item?.loja) ||
        ehTituloKitOuCombo(tituloItem) ||
        ehOfertaKitOuLote(nomeReferencia, tituloItem, item?.loja))
    ) {
      return false;
    }
    if (filtrarPorMedida && possuiMedidaMaiorIncompativel(tituloItem, volAlvo)) {
      return false;
    }
    if (filtrarInsumoModa && REGEX_INSUMO_TECIDO_FORA_NICHO.test(normalizarTextoFiltroRadar(`${tituloItem} ${item?.loja || ''}`))) { // 🔴 [INCLUSÃO]
      return false;
    }
    return true;
  });

  if (compativeis.length === 0) return [];

  const mapaLojas = new Map<string, ItemShoppingSerpApi>();
  for (const item of compativeis) {
    const chave = (item.loja || '').trim().toLowerCase();
    if (!chave) continue;
    const existente = mapaLojas.get(chave);
    if (!existente || item.preco < existente.preco) {
      mapaLojas.set(chave, item);
    }
  }

  const ordenados = Array.from(mapaLojas.values()).sort(
    (a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja)
  );
  if (ordenados.length === 0) return [];

  if (opcoes?.ehModaVestuario) {
    if (ordenados.length >= 3) {
      const mediana = calcularMedianaPrecos(ordenados.map((o) => o.preco));
      const semOutliers = ordenados.filter(
        (o) => o.preco >= mediana * 0.35 && o.preco < mediana * 2.50
      );
      return (semOutliers.length > 0 ? semOutliers : ordenados).slice(0, 10);
    }
    if (ordenados.length === 2 && ordenados[1].preco >= ordenados[0].preco * 2.2) {
      return [ordenados[0]];
    }
    return ordenados.slice(0, 10);
  }

  let basePiso = ordenados;
  if (ordenados.length >= 3) {
    const mediana = calcularMedianaPrecos(ordenados.map((o) => o.preco));
    const filtradosPiso = ordenados.filter((o) => o.preco >= mediana * 0.45);
    if (filtradosPiso.length > 0) {
      basePiso = filtradosPiso;
    }
  }

  if (basePiso.length >= 2) {
    const menorPrecoValido = basePiso[0].preco;
    const dentroTetoUnitario = basePiso.filter((o) => o.preco <= menorPrecoValido * 1.65);
    return (dentroTetoUnitario.length > 0 ? dentroTetoUnitario : basePiso).slice(0, 10);
  }
  return basePiso.slice(0, 10);
};

const calcularResumoPrecosRadar = (
  itens: ItemShoppingSerpApi[],
  nomeReferencia: string = '',
  volumetriaAlvo?: string,
  jaConsolidado: boolean = false
): {
  mediana: number;
  menorPreco: number;
  maiorPreco: number;
  itensValidos: ItemShoppingSerpApi[];
} => {
  let ordenados: ItemShoppingSerpApi[];
  if (jaConsolidado) {
    const mapaLojas = new Map<string, ItemShoppingSerpApi>();
    for (const item of Array.isArray(itens) ? itens : []) {
      if (!(Number(item?.preco) > 0)) continue;
      const chave = (item.loja || '').trim().toLowerCase();
      if (!chave) continue;
      const existente = mapaLojas.get(chave);
      if (!existente || item.preco < existente.preco) {
        mapaLojas.set(chave, item);
      }
    }
    ordenados = Array.from(mapaLojas.values())
      .sort((a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja))
      .slice(0, 10);
  } else {
    ordenados = filtrarOfertasRadarLimpas(itens, nomeReferencia, volumetriaAlvo);
  }
  if (ordenados.length === 0) {
    return { mediana: 0, menorPreco: 0, maiorPreco: 0, itensValidos: [] };
  }

  const mediana = Number(calcularMedianaPrecos(ordenados.map((o) => o.preco)).toFixed(2));
  return {
    mediana,
    menorPreco: Number(ordenados[0].preco.toFixed(2)),
    maiorPreco: Number(ordenados[ordenados.length - 1].preco.toFixed(2)),
    itensValidos: ordenados
  };
};

export const atualizarProdutoExistenteComIA = async (dados: {
  nome: string;
  tipo?: 'produto' | 'servico';
  tipoItem?: 'produto' | 'servico';
  volumetria?: string;
  duracaoMinutos?: number;
  localPrestacao?: 'loja' | 'externo' | 'ambos';
  descricao?: string;
  fotoUrl?: string;
  fotos?: string[];
  possuiImagens?: boolean;
  categoriaNome?: string;
  subcategoriaNome?: string;
  grupoNome?: string;
  trilhaCategoria?: string;
  codigoBarras?: string;
  precoVendaAtual?: number;
  segmentoLoja?: string;
  especialidadeLoja?: string;
  loja?: (Partial<Loja> & { id?: string; segmento?: string }) | null;
  onEstagio1Pronto?: (dadosParciais: ProdutoSugeridoIA) => void;
  onEanDescoberto?: (ean: string) => void;
}): Promise<ProdutoSugeridoIA> => {
  const tInicioPerf = performance.now();
  const tipoEfetivo: 'produto' | 'servico' =
    dados.tipo === 'servico' || dados.tipoItem === 'servico' ? 'servico' : 'produto';
  const ehServico = tipoEfetivo === 'servico';
  const nomeInformadoPeloUsuario = (dados.nome && dados.nome.trim() && dados.nome.trim() !== 'Produto')
    ? dados.nome.trim()
    : '';
  const termoReferencia = nomeInformadoPeloUsuario || (dados.descricao?.trim() || (ehServico ? 'Serviço' : 'Produto'));
  const volumetriaBruta = !ehServico
    ? (dados.volumetria?.trim() || extrairVolumetriaTexto(termoReferencia) || '')
    : '';
  const volumetriaEfetiva =
    volumetriaBruta && !ehVolumetriaUnidadePadrao(volumetriaBruta) ? volumetriaBruta : '';
  const termoComVolumetria = !ehServico
    ? anexarVolumetriaNoTermo(termoReferencia, volumetriaEfetiva)
    : termoReferencia;
  const ramoEfetivo = (dados.segmentoLoja || obterNomeSegmentoLoja(dados.loja) || '').trim();
  const sobreLoja = (dados.loja?.sobre_loja || '').trim();
  const especialidadeEfetiva = (
    dados.especialidadeLoja ||
    (dados.loja as any)?.configuracoes_extras?.perfil_negocio?.descricao_especialidade ||
    sobreLoja
  ).trim();
  const categoriaLimpa = (dados.categoriaNome || '').trim();
  const subcategoriaLimpa = (dados.subcategoriaNome || '').trim();
  const grupoLimpo = (dados.grupoNome || '').trim();
  const trilhaCompleta = (
    dados.trilhaCategoria ||
    [categoriaLimpa, subcategoriaLimpa, grupoLimpo].filter(Boolean).join(' > ')
  ).trim();
  const contextoSistema = montarContextoSegmentoSistema(ramoEfetivo, dados.loja);
  const locLoja = obterLocalizacaoLoja(dados.loja);
  const jaPossuiImagens = Boolean(
    dados.possuiImagens ||
    (dados.fotoUrl && dados.fotoUrl.trim().length > 0) ||
    (dados.fotos && dados.fotos.length > 0)
  );

  // Cache híbrido resiliente (Memória + sessionStorage, TTL 15 min) escopado por lojaId, tipo, volumetria, ramo, taxonomia, localidade e termo normalizado
  const sufixoLocalCache = ehServico ? `::${locLoja.cidade}::${locLoja.estado}` : '';
  const sufixoVolumetriaCache = volumetriaEfetiva ? `::vol=${volumetriaEfetiva.toLowerCase()}` : '';
  const chaveCache = criarChaveCacheEscopada(
    'hubi_preencher_ia_sessao_v28',
    `${tipoEfetivo}::${termoReferencia}${sufixoVolumetriaCache}::${ramoEfetivo}::${trilhaCompleta}${sufixoLocalCache}`,
    dados.loja?.id
  );
  const emCacheSessao = lerCacheHibridoSessao(cachePreencherIAMemoria, chaveCache);
  if (emCacheSessao) {
    console.log(
      `%c[HUBI CACHE ⚡]%c Resposta instantânea via cache (0ms) para "${termoReferencia}" (${tipoEfetivo})`,
      'color: #10b981; font-weight: bold;',
      'color: #34d399;'
    );
    return {
      ...emCacheSessao,
      nome: nomeInformadoPeloUsuario || emCacheSessao.nome
    };
  }

  const eanAtualDigitos = String(dados.codigoBarras || '').replace(/\D/g, '').trim();
  const eanAtualValido = !ehServico && validarGtinGs1(eanAtualDigitos);
  const descricaoServicoContaminada =
    ehServico &&
    /conte[uú]do da embalagem|garantia e envio|embalagem refor[cç]ada|nota fiscal/i.test(dados.descricao || '');
  const precisaGerarDescricaoProfissional =
    termoReferencia.length >= 2 && (descricaoServicoContaminada || descricaoEhGenericaOuCurta(dados.descricao));

  // 1. Disparo 100% paralelo (Promise.all):
  //    a) Pipeline Unificado Serper + JEV (passada única em PREENCHER_IA)
  //    b) Unidade de venda JEV
  //    c) Descoberta e auditoria de EAN/GTIN via Serper + JEV (>= 85% + GS1) quando ausente/inválido (apenas produto)
  //    d) Geração de descrição comercial profissional unificada (produto vs serviço)
  //    e) Chamada enxuta via Edge Function gemini-proxy (thinkingBudget: 0, maxOutputTokens: 450)
  //    Obs.: Desacoplado de busca de fotos (especialmente quando jaPossuiImagens === true).
  const unidadeJevPromise = ehServico
    ? Promise.resolve('un')
    : catalogJevService.classificarUnidadeVenda({ nome: termoReferencia, descricao: dados.descricao }).catch(() => 'un');
  const contextoUnificadoPromise = (async () => {
    try {
      const itensRadar = dados.loja?.id
        ? await pesquisarPrecosRadarUnificadoProxy({
            nomeItem: termoReferencia,
            tipoItem: tipoEfetivo,
            volumetria: !ehServico ? volumetriaEfetiva || undefined : undefined,
            categoriaNome: categoriaLimpa || undefined,
            subcategoriaNome: subcategoriaLimpa || undefined,
            grupoNome: grupoLimpo || undefined,
            trilhaCategoria: trilhaCompleta || undefined,
            segmento: ramoEfetivo || undefined,
            especialidade: especialidadeEfetiva || undefined,
            cidade: locLoja.cidade || undefined,
            estado: locLoja.estado || undefined,
            loja: dados.loja
          })
        : [];
      const resumo = calcularResumoPrecosRadar(itensRadar, termoComVolumetria, volumetriaEfetiva, true);
      const precoVendaSug = resumo.mediana;
      const precoCustoSug = ehServico
        ? calcularCustoEstimadoServico(precoVendaSug)
        : calcularCustoConservadorPorRadar(precoVendaSug, resumo.menorPreco);

      const itensRadarUnificados =
        resumo.itensValidos.length > 0 ? resumo.itensValidos : itensRadar;

      return {
        nomeOriginal: termoReferencia,
        termoCanonico: termoComVolumetria,
        itensRadar: itensRadarUnificados,
        ofertasAprovadas: resumo.itensValidos.map((it) => ({
          ...it,
          scoreJev: 1
        })),
        menorPrecoRadar: resumo.menorPreco,
        totalAvaliados: itensRadar.length,
        totalAprovados: resumo.itensValidos.length,
        totalDescartados: Math.max(0, itensRadar.length - resumo.itensValidos.length),
        confiancaMediaPercentual: resumo.itensValidos.length > 0 ? 95 : 0,
        resumoContextoTexto: '',
        precoVendaVarejoSugerido: precoVendaSug,
        precoCustoSugerido: precoCustoSug
      };
    } catch {
      return {
        nomeOriginal: termoReferencia,
        termoCanonico: termoComVolumetria,
        itensRadar: [] as ItemShoppingSerpApi[],
        ofertasAprovadas: [],
        menorPrecoRadar: 0,
        totalAvaliados: 0,
        totalAprovados: 0,
        totalDescartados: 0,
        confiancaMediaPercentual: 0,
        resumoContextoTexto: '',
        precoVendaVarejoSugerido: 0,
        precoCustoSugerido: 0
      };
    }
  })();
  const eanSerperJevPromise =
    ehServico || eanAtualValido
      ? Promise.resolve(null)
      : catalogJevService
          .descobrirEAuditarEanComSerperJev({
            nomeProduto: termoReferencia,
            categoriaNome: trilhaCompleta || categoriaLimpa || undefined,
            loja: dados.loja ?? undefined,
          })
          .then((resEan) => {
            if (resEan?.ean && validarGtinGs1(resEan.ean) && dados.onEanDescoberto) {
              dados.onEanDescoberto(resEan.ean);
            }
            return resEan;
          })
          .catch(() => null);

  const descricaoProfissionalPromise = precisaGerarDescricaoProfissional
    ? gerarDescricaoComercialProfissional({
        nome: termoReferencia,
        tipo: tipoEfetivo,
        duracaoMinutos: ehServico ? dados.duracaoMinutos : undefined,
        localPrestacao: ehServico ? dados.localPrestacao : undefined,
        categoriaNome: categoriaLimpa || undefined,
        subcategoriaNome: subcategoriaLimpa || undefined,
        grupoNome: grupoLimpo || undefined,
        trilhaCategoria: trilhaCompleta || undefined,
        descricaoAtual: dados.descricao,
        codigoBarras: eanAtualValido ? eanAtualDigitos : undefined,
        segmentoLoja: ramoEfetivo || undefined,
        especialidadeLoja: especialidadeEfetiva || undefined,
        loja: dados.loja,
        canal: 'cadastro',
        forcarRegeneracao: descricaoServicoContaminada,
      }).catch(() => '')
    : Promise.resolve('');

  const geminiPromise = (async (): Promise<RespostaGeminiPreencherIA | null> => {
    if (termoReferencia.length < 2) return null;
    const modoPromptCompacto = precisaGerarDescricaoProfissional;
    const chaveCacheGemini = criarChaveCacheEscopada(
      'hubi_gemini_texto_v27',
      `${tipoEfetivo}::${modoPromptCompacto ? 'min' : 'full'}::${termoReferencia}${sufixoVolumetriaCache}::${ramoEfetivo}::${trilhaCompleta}`,
      dados.loja?.id
    );
    const geminiEmCache = lerCacheHibridoSessao(cacheGeminiTextoPreencherMemoria, chaveCacheGemini);
    if (geminiEmCache) {
      console.log(
        `%c[HUBI CACHE ⚡]%c Resposta instantânea via cache (0ms) para "${termoReferencia}" (${tipoEfetivo})`,
        'color: #10b981; font-weight: bold;',
        'color: #34d399;'
      );
      return geminiEmCache;
    }

    const tGemini = performance.now();
    const termoLimpoContexto = limparTermoParaBuscaGoogle(termoReferencia) || termoReferencia;
    const instrucaoDescricaoCurta = modoPromptCompacto
      ? ''
      : ehServico
        ? `\n- "descricao_curta": texto acolhedor e consultivo focado em atendimento e experiência do cliente dentro do segmento da loja${ramoEfetivo ? ` ("${ramoEfetivo}")` : ''} e da subcategoria/grupo informado, em 3 a 4 bullet points curtos (máximo de 400 caracteres). PROIBIDO usar termos de produto físico como "embalagem", "envio", "frete", "nota fiscal", "marca", "modelo" ou "garantia de fábrica".`
        : `\n- "descricao_curta": texto comercial objetivo e assertivo estritamente dentro do segmento da loja${ramoEfetivo ? ` ("${ramoEfetivo}")` : ''}, em 3 a 4 bullet points curtos destacando características reais e benefícios (máximo absoluto de 400 caracteres).`;

    const promptTexto = ehServico
      ? `Retorne EXCLUSIVAMENTE um JSON válido em pt-BR (com ortografia impecável, sem neologismos ou erros de digitação) para o SERVIÇO abaixo${ramoEfetivo ? ` (ramo de atividade da loja: "${ramoEfetivo}")` : ''}:
SERVIÇO: "${termoReferencia}"
${ramoEfetivo ? `RAMO DE ATIVIDADE DA LOJA: "${ramoEfetivo}"` : ''}
${especialidadeEfetiva ? `ESPECIALIDADE DA LOJA: "${especialidadeEfetiva.slice(0, 220)}"` : ''}
${categoriaLimpa ? `CATEGORIA ATUAL: "${categoriaLimpa}"` : ''}
${subcategoriaLimpa ? `SUBCATEGORIA: "${subcategoriaLimpa}"` : ''}
${grupoLimpo ? `GRUPO / SUB-SUBCATEGORIA: "${grupoLimpo}"` : ''}
${trilhaCompleta && trilhaCompleta !== categoriaLimpa ? `HIERARQUIA COMPLETA: "${trilhaCompleta}"` : ''}
${dados.duracaoMinutos && dados.duracaoMinutos > 0 ? `DURAÇÃO ESTIMADA: ${dados.duracaoMinutos} minutos` : ''}
${dados.localPrestacao ? `MODALIDADE: ${MAPA_LOCAL_ATENDIMENTO_IA[dados.localPrestacao]}` : ''}

Campos obrigatórios do JSON:
- "nome_padronizado": string limpa e profissional do serviço "${termoReferencia}".${instrucaoDescricaoCurta}
- "categoria_sugerida": categoria de serviço em pt-BR compatível com o ramo da loja.
- "tipo_unidade": "un".
- "peso_kg", "altura_cm", "largura_cm", "comprimento_cm": 0.`
      : `Retorne EXCLUSIVAMENTE um JSON válido em pt-BR para o produto abaixo${ramoEfetivo ? ` (ramo de atividade da loja: "${ramoEfetivo}")` : ''}:
PRODUTO: "${termoComVolumetria}"
${volumetriaEfetiva ? `VOLUMETRIA / EMBALAGEM EXATA: "${volumetriaEfetiva}" (considere EXCLUSIVAMENTE essa volumetria/embalagem, descartando embalagens maiores como galões 1L ou kits com múltiplos itens).` : ''}
${termoLimpoContexto !== termoReferencia ? `NOME COMERCIAL LIMPO (referência): "${termoLimpoContexto}"` : ''}
${ramoEfetivo ? `RAMO DE ATIVIDADE DA LOJA: "${ramoEfetivo}"` : ''}
${sobreLoja ? `SOBRE A LOJA: "${sobreLoja.slice(0, 220)}"` : ''}
${categoriaLimpa ? `CATEGORIA ATUAL: "${categoriaLimpa}"` : ''}
${subcategoriaLimpa ? `SUBCATEGORIA: "${subcategoriaLimpa}"` : ''}
${grupoLimpo ? `GRUPO / SUB-SUBCATEGORIA: "${grupoLimpo}"` : ''}
${trilhaCompleta && trilhaCompleta !== categoriaLimpa ? `HIERARQUIA COMPLETA: "${trilhaCompleta}"` : ''}
${dados.codigoBarras ? `EAN: "${dados.codigoBarras}"` : ''}

Campos obrigatórios do JSON:
- "nome_padronizado": string limpa e comercial do modelo exato "${termoReferencia}" (sem inventar versões como Plus/Pro/Combo).${instrucaoDescricaoCurta}
- "categoria_sugerida": categoria comercial em pt-BR compatível com o ramo da loja.
- "tipo_unidade": apenas a sigla curta de até 4 caracteres ("UN" | "KG" | "G" | "L" | "ML" | "M" | "CM" | "CX" | "PCT" | "KIT" | "PAR"), NUNCA descrição de embalagem ou volumetria (proibido "Frasco 250ml" ou "Unidade (250ml)").
  - Diferencie CONTEÚDO DA EMBALAGEM de UNIDADE DE VENDA: para itens embalados/industrializados de preço fechado (ex.: shampoo 300ml, protetor solar 40g, perfume 100ml, hidratante 250g, refrigerante 2L, pacotes lacrados), use OBRIGATORIAMENTE "UN". NÃO extraia g/ml/L/kg do rótulo para definir a unidade de venda.
  - Use "KG", "G", "L", "ML", "M" ou "CM" APENAS quando for claramente venda a granel, por peso na balança, fracionado ou por medida/corte (ex.: "Queijo Mussarela (kg)", "Tecido por metro", "Cabo por metro", "Açaí por quilo"). Na dúvida, retorne "UN".
- "peso_kg", "altura_cm", "largura_cm", "comprimento_cm": números reais estimados da embalagem.`;

    try {
      const schemaPropriedades: Record<string, { type: string }> = {
        nome_padronizado: { type: 'STRING' },
        ...(modoPromptCompacto ? {} : { descricao_curta: { type: 'STRING' } }),
        categoria_sugerida: { type: 'STRING' },
        tipo_unidade: { type: 'STRING' },
        peso_kg: { type: 'NUMBER' },
        altura_cm: { type: 'NUMBER' },
        largura_cm: { type: 'NUMBER' },
        comprimento_cm: { type: 'NUMBER' }
      };
      const requestBody: Record<string, unknown> = {
        ...(contextoSistema ? { systemInstruction: { parts: [{ text: contextoSistema }] } } : {}),
        contents: [{ parts: [{ text: promptTexto }] }],
        safetySettings: SAFETY_SETTINGS_VAREJO,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: modoPromptCompacto ? 380 : 600,
          thinkingConfig: {
            thinkingBudget: 0
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: schemaPropriedades,
            required: modoPromptCompacto ? ['nome_padronizado'] : ['nome_padronizado', 'descricao_curta']
          }
        }
      };

      const extrairTextoSemThought = (resp: GeminiProxyResponse | null | undefined): string => {
        const parts = resp?.candidates?.[0]?.content?.parts;
        if (!Array.isArray(parts)) return '';
        return parts
          .filter((p) => !p?.thought && typeof p?.text === 'string')
          .map((p) => p.text)
          .join('\n')
          .trim();
      };

      const payloadComIdentidade = anexarIdentidadeLojaNoRequestBody(requestBody, dados.loja);
      let resData = await invocarGeminiPreencherViaEdgeProxy(payloadComIdentidade, dados.loja?.id);
      let rawText = extrairTextoSemThought(resData);
      let parsedResposta = rawText ? (extrairJsonDoTexto(rawText) as RespostaGeminiPreencherIA | null) : null;

      if (!parsedResposta) {
        registrarDiagnosticoMobile({
          origem: 'IA-Produto',
          contexto: 'fallback_json_economico',
          nivel: 'WARN',
          tempoMs: performance.now() - tGemini,
          detalhe: `JSON inválido em ${resData?.modeloUsado || 'principal'} (chars=${rawText.length}) — retrying em perfil economico`,
          lojaId: dados.loja?.id
        });
        resData = await invocarGeminiPreencherViaEdgeProxy(payloadComIdentidade, dados.loja?.id, 'economico');
        rawText = extrairTextoSemThought(resData);
        parsedResposta = rawText ? (extrairJsonDoTexto(rawText) as RespostaGeminiPreencherIA | null) : null;
      }

      console.log(
        `%c[HUBI PERF ⏱️]%c [PREENCHER_IA] Gemini Proxy concluído em ${Math.round(performance.now() - tGemini)}ms (modelo: ${resData?.modeloUsado || 'padrao'} | tentativa: ${resData?.tentativaNumero ?? 1} | imagens desacopladas: ${jaPossuiImagens})`,
        'color: #0ea5e9; font-weight: bold;',
        'color: #38bdf8;'
      );
      if (parsedResposta) {
        salvarCacheHibridoSessao(cacheGeminiTextoPreencherMemoria, chaveCacheGemini, parsedResposta);
      }
      return parsedResposta;
    } catch (err) {
      console.warn('[GeminiService] Enriquecimento textual IA rápido não respondeu a tempo, usando dados inteligentes locais:', err);
      return null;
    }
  })();

  const estagio1Promise = Promise.all([contextoUnificadoPromise, unidadeJevPromise]).then(
    ([ctxJev, unidJev]) => {
      if (dados.onEstagio1Pronto) {
        const precoEst = ctxJev.precoVendaVarejoSugerido || Number(dados.precoVendaAtual) || 0;
        const precoVendaEstagio1 = precoEst > 0 ? Number(precoEst.toFixed(2)) : 0;
        const custoEstagio1 = ehServico
          ? calcularCustoEstimadoServico(precoVendaEstagio1)
          : calcularCustoConservadorPorRadar(
              precoVendaEstagio1,
              ctxJev.menorPrecoRadar > 0 ? ctxJev.menorPrecoRadar : undefined
            );

        dados.onEstagio1Pronto({
          nome: nomeInformadoPeloUsuario || ctxJev.termoCanonico || termoReferencia,
          categoria_sugerida: dados.categoriaNome || '',
          preco_venda_estimado: precoVendaEstagio1,
          preco_custo_estimado: custoEstagio1 > 0 ? custoEstagio1 : 0,
          descricao: '',
          tipo_unidade: normalizarSiglaUnidade(
            resolverUnidadeVendaSeguraIA(unidJev, nomeInformadoPeloUsuario || ctxJev.termoCanonico || termoReferencia, ehServico),
            'lower'
          ),
          codigo_barras: ehServico ? '' : (dados.codigoBarras || ''),
          itens_radar: ctxJev.itensRadar.length > 0 ? ctxJev.itensRadar : undefined
        });
      }
      return [ctxJev, unidJev] as const;
    }
  );

  const eanBloqueantePromise = dados.onEanDescoberto
    ? Promise.resolve(null)
    : eanSerperJevPromise;

  const [[contextoJev, unidadeJev], parsedIA, resultadoEanSerperJev, descricaoProfissionalGerada] =
    await Promise.all([
      estagio1Promise,
      geminiPromise,
      eanBloqueantePromise,
      descricaoProfissionalPromise
    ]);

  const eanAprovadoSerperJev =
    resultadoEanSerperJev?.ean && validarGtinGs1(resultadoEanSerperJev.ean)
      ? resultadoEanSerperJev.ean
      : '';
  const codigoBarrasFinal = eanAtualValido
    ? eanAtualDigitos
    : eanAprovadoSerperJev || (dados.codigoBarras || '').trim();

  const ofertasAprovadas = contextoJev.ofertasAprovadas;
  const precoMedianaRadar = contextoJev.precoVendaVarejoSugerido || 0;
  const dimsFallback = ehServico
    ? { peso_kg: 0, altura_cm: 0, largura_cm: 0, comprimento_cm: 0 }
    : !parsedIA?.peso_kg || !parsedIA?.altura_cm
      ? extrairDimensoesEPesoTexto(`${termoReferencia} ${dados.descricao || ''}`)
      : { peso_kg: 0.35, altura_cm: 10, largura_cm: 15, comprimento_cm: 20 };

  // Fonte única de precificação: Mediana do Radar de Preços (nunca chute separado do LLM)
  const precoEstimado =
    precoMedianaRadar ||
    Number(dados.precoVendaAtual) ||
    0;
  const precoVendaFinal = precoEstimado > 0 ? Number(precoEstimado.toFixed(2)) : 0;

  console.log(
    `%c[HUBI PERF ⏱️]%c [PREENCHER_IA] Concluído em ${Math.round(performance.now() - tInicioPerf)}ms (Radar: ${ofertasAprovadas.length} fontes | Preço sugerido: R$ ${precoVendaFinal})`,
    'color: #0ea5e9; font-weight: bold;',
    'color: #38bdf8;'
  );

  const textoDescricaoIA = sanitizarDescricaoPlainText(
    parsedIA?.descricao_curta ||
    parsedIA?.descricao_comercial ||
    parsedIA?.descricao ||
    ''
  );
  const descricaoExistenteLimpa = sanitizarDescricaoPlainText(dados.descricao || '');
  const descricaoFinal =
    descricaoProfissionalGerada && descricaoProfissionalGerada.trim().length >= 350
      ? descricaoProfissionalGerada.trim()
      : !descricaoEhGenericaOuCurta(descricaoExistenteLimpa)
      ? descricaoExistenteLimpa
      : textoDescricaoIA && !descricaoEhGenericaOuCurta(textoDescricaoIA)
      ? textoDescricaoIA
      : descricaoExistenteLimpa || textoDescricaoIA;

  const precoCustoFinal = ehServico
    ? calcularCustoEstimadoServico(precoVendaFinal)
    : calcularCustoConservadorPorRadar(
        precoVendaFinal,
        contextoJev.menorPrecoRadar > 0 ? contextoJev.menorPrecoRadar : undefined
      );

  const resultadoFinal: ProdutoSugeridoIA = {
    // NUNCA sobrescreve o nome se o usuário já o informou
    nome: nomeInformadoPeloUsuario || parsedIA?.nome_padronizado?.trim() || parsedIA?.nome?.trim() || termoReferencia,
    categoria_sugerida: parsedIA?.categoria_sugerida || dados.categoriaNome || 'Geral',
    subcategoria_sugerida: parsedIA?.subcategoria_sugerida || undefined,
    preco_venda_estimado: precoVendaFinal,
    preco_custo_estimado: precoCustoFinal,
    descricao: descricaoFinal,
    tipo_unidade: normalizarSiglaUnidade(
      resolverUnidadeVendaSeguraIA(
        parsedIA?.tipo_unidade || unidadeJev,
        nomeInformadoPeloUsuario || parsedIA?.nome_padronizado?.trim() || parsedIA?.nome?.trim() || termoReferencia,
        ehServico
      ),
      'lower'
    ),
    codigo_barras: ehServico ? '' : codigoBarrasFinal,
    itens_radar: contextoJev.itensRadar.length > 0 ? contextoJev.itensRadar : undefined,
    peso_kg: ehServico ? 0 : (Number(parsedIA?.peso_kg) > 0 ? Number(Number(parsedIA?.peso_kg).toFixed(3)) : (dimsFallback.peso_kg || 0.35)),
    altura_cm: ehServico ? 0 : (Number(parsedIA?.altura_cm) > 0 ? Math.max(4, Math.round(Number(parsedIA?.altura_cm))) : (dimsFallback.altura_cm || 10)),
    largura_cm: ehServico ? 0 : (Number(parsedIA?.largura_cm) > 0 ? Math.max(10, Math.round(Number(parsedIA?.largura_cm))) : (dimsFallback.largura_cm || 15)),
    comprimento_cm: ehServico ? 0 : (Number(parsedIA?.comprimento_cm) > 0 ? Math.max(15, Math.round(Number(parsedIA?.comprimento_cm))) : (dimsFallback.comprimento_cm || 20))
  };

  if (precoVendaFinal > 0 || descricaoFinal.length > 15) {
    salvarCacheHibridoSessao(cachePreencherIAMemoria, chaveCache, resultadoFinal);
    if (contextoJev.termoCanonico) {
      const chaveCanonico = criarChaveCacheEscopada(
        'hubi_preencher_ia_sessao_v24',
        `${contextoJev.termoCanonico}::${ramoEfetivo}`,
        dados.loja?.id
      );
      if (chaveCanonico !== chaveCache) {
        salvarCacheHibridoSessao(cachePreencherIAMemoria, chaveCanonico, resultadoFinal);
      }
    }
  }

  return resultadoFinal;
};

const cacheDimensoesSessaoMemoria = new Map<string, EntradaCacheSessao<DimensoesEPesoExtraidos>>();

/**
 * Estima com IA (Google Gemini via Edge Function gemini-proxy) ou regras especializadas de varejo
 * as dimensões e peso bruto de um produto para despacho por transportadoras (Melhor Envio / Correios / Jadlog).
 */
export const estimarDimensoesEPesoProduto = async (
  nomeProduto: string,
  descricao?: string,
  categoriaNome?: string,
  loja?: (Partial<Loja> & { id?: string; segmento?: string }) | null
): Promise<DimensoesEPesoExtraidos> => {
  const tInicioDim = performance.now();
  const textoCompleto = `${nomeProduto || ''} ${descricao || ''}`.trim();
  const extraidos = extrairDimensoesEPesoTexto(textoCompleto);

  // Se já tiver todas as 4 propriedades detectadas por regex explícito no texto, retorna imediatamente
  if (
    extraidos.peso_kg && extraidos.peso_kg > 0 &&
    extraidos.altura_cm && extraidos.altura_cm > 0 &&
    extraidos.largura_cm && extraidos.largura_cm > 0 &&
    extraidos.comprimento_cm && extraidos.comprimento_cm > 0
  ) {
    return extraidos;
  }

  const nomeExato = (nomeProduto || '').trim();
  const chaveCacheDim = nomeExato
    ? criarChaveCacheEscopada('hubi_dimensoes_sessao_v22', nomeExato, loja?.id)
    : '';

  if (chaveCacheDim) {
    const dimEmCache = lerCacheHibridoSessao(cacheDimensoesSessaoMemoria, chaveCacheDim);
    if (dimEmCache) {
      console.log(
        `%c[HUBI CACHE ⚡]%c Resposta instantânea via cache (0ms) para dimensões de "${nomeExato}"`,
        'color: #10b981; font-weight: bold;',
        'color: #34d399;'
      );
      return dimEmCache;
    }
  }

  if (nomeExato) {
    try {
      const prompt = `Retorne APENAS JSON válido com peso bruto e dimensões da embalagem padrão de envio em pt-BR para "${nomeExato}"${categoriaNome ? ` (categoria: "${categoriaNome}")` : ''}${descricao ? ` - ${descricao.slice(0, 160)}` : ''}.
Formato obrigatório: {"peso_kg": number, "altura_cm": number, "largura_cm": number, "comprimento_cm": number}.
Mínimos Correios: altura_cm >= 4, largura_cm >= 10, comprimento_cm >= 15.`;

      const requestBody: Record<string, unknown> = {
        contents: [{ parts: [{ text: prompt }] }],
        safetySettings: SAFETY_SETTINGS_VAREJO,
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 120,
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              peso_kg: { type: 'NUMBER' },
              altura_cm: { type: 'NUMBER' },
              largura_cm: { type: 'NUMBER' },
              comprimento_cm: { type: 'NUMBER' }
            },
            required: ['peso_kg', 'altura_cm', 'largura_cm', 'comprimento_cm']
          }
        }
      };

      const resData = await invocarGeminiPreencherViaEdgeProxy(
        anexarIdentidadeLojaNoRequestBody(requestBody, loja, { tipoOferta: 'produtos' }),
        loja?.id,
        'economico'
      );
      const rawText = (resData?.candidates?.[0]?.content?.parts || [])
        .filter((p: any) => !p?.thought && typeof p?.text === 'string')
        .map((p: any) => p.text)
        .join('');
      if (rawText) {
        const parsed = extrairJsonDoTexto(rawText) as Partial<DimensoesEPesoExtraidos> | null;
        if (parsed && Number(parsed.peso_kg) > 0) {
          const resultadoDim: DimensoesEPesoExtraidos = {
            peso_kg: extraidos.peso_kg || Number(Number(parsed.peso_kg).toFixed(3)),
            altura_cm: extraidos.altura_cm || Math.max(4, Math.round(Number(parsed.altura_cm) || 10)),
            largura_cm: extraidos.largura_cm || Math.max(10, Math.round(Number(parsed.largura_cm) || 15)),
            comprimento_cm: extraidos.comprimento_cm || Math.max(15, Math.round(Number(parsed.comprimento_cm) || 20))
          };
          if (chaveCacheDim) {
            salvarCacheHibridoSessao(cacheDimensoesSessaoMemoria, chaveCacheDim, resultadoDim);
          }
          console.log(
            `%c[HUBI PERF ⏱️]%c [DIMENSOES_IA] Concluído em ${Math.round(performance.now() - tInicioDim)}ms para "${nomeExato}"`,
            'color: #0ea5e9; font-weight: bold;',
            'color: #38bdf8;'
          );
          return resultadoDim;
        }
      }
    } catch (err) {
      console.warn('[GeminiService] Falha na detecção rápida de dimensões via gemini-proxy, acionando contingência:', err);
    }
  }

  // 2. Contingência via Jev (System One) por faixa logística caso o Gemini esteja indisponível
  try {
    const dimJev = await catalogJevService.estimarDimensoesComJev(nomeProduto, categoriaNome, descricao);
    if (dimJev && dimJev.peso_kg && dimJev.altura_cm) {
      return dimJev;
    }
  } catch (err) {
    console.warn('[GeminiService] Contingência Jev indisponível:', err);
  }

  // Fallback inteligente baseado em palavras-chave e categorias de varejo
  const t = textoCompleto.toLowerCase();
  let fallbackPeso = extraidos.peso_kg || 0.35;
  let fallbackAltura = extraidos.altura_cm || 10;
  let fallbackLargura = extraidos.largura_cm || 15;
  let fallbackComprimento = extraidos.comprimento_cm || 20;

  if (t.includes('camiseta') || t.includes('camisa') || t.includes('blusa') || t.includes('short') || t.includes('bermuda') || t.includes('vestido') || t.includes('saia')) {
    fallbackPeso = extraidos.peso_kg || 0.25;
    fallbackAltura = extraidos.altura_cm || 4;
    fallbackLargura = extraidos.largura_cm || 20;
    fallbackComprimento = extraidos.comprimento_cm || 28;
  } else if (t.includes('calça') || t.includes('jeans') || t.includes('casaco') || t.includes('moletom') || t.includes('jaqueta')) {
    fallbackPeso = extraidos.peso_kg || 0.65;
    fallbackAltura = extraidos.altura_cm || 8;
    fallbackLargura = extraidos.largura_cm || 25;
    fallbackComprimento = extraidos.comprimento_cm || 32;
  } else if (t.includes('tenis') || t.includes('tênis') || t.includes('sapato') || t.includes('bota') || t.includes('sandalia') || t.includes('sandália') || t.includes('chinelo')) {
    fallbackPeso = extraidos.peso_kg || 0.85;
    fallbackAltura = extraidos.altura_cm || 12;
    fallbackLargura = extraidos.largura_cm || 20;
    fallbackComprimento = extraidos.comprimento_cm || 32;
  } else if (t.includes('celular') || t.includes('smartphone') || t.includes('fone') || t.includes('relogio') || t.includes('smartwatch') || t.includes('carregador') || t.includes('cabo')) {
    fallbackPeso = extraidos.peso_kg || 0.3;
    fallbackAltura = extraidos.altura_cm || 5;
    fallbackLargura = extraidos.largura_cm || 12;
    fallbackComprimento = extraidos.comprimento_cm || 18;
  } else if (t.includes('garrafa') || t.includes('vinho') || t.includes('whisky') || t.includes('bebida') || t.includes('copo') || t.includes('caneca')) {
    fallbackPeso = extraidos.peso_kg || 0.85;
    fallbackAltura = extraidos.altura_cm || 28;
    fallbackLargura = extraidos.largura_cm || 12;
    fallbackComprimento = extraidos.comprimento_cm || 12;
  } else if (t.includes('creme') || t.includes('shampoo') || t.includes('condicionador') || t.includes('perfume') || t.includes('hidratante') || t.includes('oleo') || t.includes('óleo')) {
    fallbackPeso = extraidos.peso_kg || 0.45;
    fallbackAltura = extraidos.altura_cm || 18;
    fallbackLargura = extraidos.largura_cm || 10;
    fallbackComprimento = extraidos.comprimento_cm || 15;
  }

  return {
    peso_kg: fallbackPeso,
    altura_cm: Math.max(4, fallbackAltura),
    largura_cm: Math.max(10, fallbackLargura),
    comprimento_cm: Math.max(15, fallbackComprimento)
  };
};

/**
 * Busca complementar rápida com gemini-3.8-flash + Google Search Grounding
 * acionada quando a Serper retorna menos de 5 lojas nacionais válidas.
 */
export const buscarOfertasComplementaresGeminiSearch = async (
  termoCanonico: string,
  lojasJaEncontradas: string[],
  loja?: any,
  contexto?: { segmento?: string; especialidade?: string }
): Promise<ItemShoppingSerpApi[]> => {
  const termo = (termoCanonico || '').trim();
  if (!termo) return [];

  let apiKey = getGeminiApiKey(loja);
  if (!apiKey && loja?.id) {
    try {
      apiKey = await obterOuBuscarGeminiApiKey(loja);
    } catch {}
  }
  if (!apiKey && !loja?.id) return [];

  const lojasExistentesSet = new Set(lojasJaEncontradas.map(l => l.toLowerCase().trim()));
  const listaJaExistentes = lojasJaEncontradas.length > 0
    ? `Lojas já coletadas (NÃO repetir, traga OUTRAS lojas brasileiras): ${lojasJaEncontradas.join(', ')}.`
    : '';

  const segmentoEfetivo = (contexto?.segmento || obterNomeSegmentoLoja(loja) || '').trim();
  const especialidadeEfetiva = (contexto?.especialidade || obterEspecialidadeLoja(loja) || '').trim();
  const blocoContextoSegmento = [
    segmentoEfetivo ? `Segmento da loja: "${segmentoEfetivo}".` : '',
    especialidadeEfetiva ? `Especialidade / Subnicho: "${especialidadeEfetiva}".` : ''
  ]
    .filter(Boolean)
    .join(' ');

  const instrucaoDesambiguacao = blocoContextoSegmento
    ? `CONTEXTO OBRIGATÓRIO DO SEGMENTO: ${blocoContextoSegmento} Utilize esse segmento e especialidade para desambiguar termos genéricos (por exemplo, priorizar itens de beleza/cosméticos/salão, moda ou o nicho da loja em vez de peças automotivas, ferragens ou eletrônicos de outro ramo).`
    : '';

  const prompt = `Pesquise no Google Brasil ofertas reais e atuais à vista (em R$ / BRL) do produto EXATO: "${termo}".
${instrucaoDesambiguacao}
${listaJaExistentes}
Priorize lojas oficiais da marca/fabricante no Brasil, lojas especializadas do segmento e grandes varejistas/marketplaces brasileiros (como Mercado Livre, Amazon Brasil, Magazine Luiza, Shopee Brasil, Beleza na Web, Época Cosméticos, Droga Raia, Casas Bahia, KaBuM!, etc., conforme o nicho).

REGRAS RÍGIDAS CONTRA ALUCINAÇÃO:
1. Retorne APENAS lojas e preços efetivamente encontrados nos resultados reais da busca (NUNCA invente preços ou lojas).
2. Exija correspondência EXATA com o modelo "${termo}" dentro do segmento da loja. NUNCA inclua variantes diferentes (SE, Plus, Pro, Max, Combo, CFS, Mini, Lite), kits ou peças/acessórios.
3. NUNCA inclua compras internacionais / envio do exterior (EUA/China/Remessa Conforme).
4. Use sempre o preço à vista em BRL (número decimal, ex: 149.90).

Responda EXCLUSIVAMENTE em JSON válido no formato:
{"ofertas":[{"loja":"Nome da Loja","titulo":"Título exato do anúncio","preco":149.90,"url":"https://..."}]}`;

  const requestBody: any = {
    perfil: 'economico',
    tools: [{ google_search: {} }],
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 1024
    }
  };

  try {
    const resData = loja?.id
      ? await invocarGeminiProxyDireto<any>(
          {
            loja_id: loja.id,
            perfil: 'economico',
            tools: requestBody.tools,
            contents: requestBody.contents,
            generationConfig: requestBody.generationConfig,
            safetySettings: SAFETY_SETTINGS_VAREJO
          },
          12000
        )
      : await executarRequisicaoGemini(apiKey, requestBody, loja?.id, 'economico');
    const parts = resData?.candidates?.[0]?.content?.parts || [];
    const rawText = parts
      .filter((p: any) => !p?.thought && typeof p?.text === 'string')
      .map((p: any) => p?.text || '')
      .join('\n')
      .trim();
    if (!rawText) return [];

    const parsed = extrairJsonDoTexto(rawText);
    const lista = Array.isArray(parsed?.ofertas) ? parsed.ofertas : Array.isArray(parsed) ? parsed : [];
    const resultados: ItemShoppingSerpApi[] = [];

    // Verifica que a URL é real e válida (nunca aceitar oferta sem URL verificada do Google Search)
    for (const item of lista) {
      const titulo = String(item?.titulo || item?.title || termo).trim();
      const urlBruta = String(item?.url || item?.link || '').trim();
      const url = desembrulharUrlGoogle(urlBruta);
      if (!url || !url.startsWith('http')) continue;
      const precoNum = extrairPrecoNumericoBr(item?.preco ?? item?.price);
      if (!precoNum || precoNum <= 0) continue;

      if (!ehCompraInternacional(termo) && ehCompraInternacional(`${titulo} ${url}`)) continue;
      if (!ofertaCorrespondeAoModeloPesquisado(termo, titulo, url)) continue;

      const nomeLoja = normalizarNomeLojaBr(String(item?.loja || ''), url);
      const nomeLojaLower = nomeLoja.toLowerCase().trim();
      if (!nomeLojaLower || nomeLojaLower === 'google' || nomeLojaLower === 'google shopping' || nomeLojaLower.includes('google.com')) {
        continue;
      }
      if (lojasExistentesSet.has(nomeLojaLower)) continue;

      lojasExistentesSet.add(nomeLoja.toLowerCase().trim());
      resultados.push({
        titulo,
        loja: nomeLoja,
        preco: precoNum,
        precoTexto: `R$ ${precoNum.toFixed(2)}`,
        url,
        tipo: classificarTipoLojaShopping(nomeLoja)
      });
    }

    return resultados;
  } catch (err) {
    console.warn('[GeminiSearchComplementar] Aviso ao complementar lojas via Google Search:', err);
    return [];
  }
};

const REGEX_FONTES_PROIBIDAS_SERVICO =
  /(mercado\s*livre|mercadolivre|mercadolibre|amazon\.com|amazon\b|magazine\s*luiza|magazineluiza|\bmagalu\b|shopee|dafiti|netshoes|casas\s*bahia|casasbahia|americanas|submarino|aliexpress|shein|\btemu\b|kabum|pichau|terabyte|carrefour|ponto\s*frio|pontofrio|fast\s*shop|fastshop|expatistan|numbeo|livingcost|salaryexplorer|teleport\.org)/i;

const REGEX_PLATAFORMAS_AGENDAMENTO =
  /(booksy|trinks|appbarber|fresha|singu|avec|agendaai|agenda\s*a[ií]|gendo|getninjas|vaniday|belasis|bela\s*sis)/i;

const REGEX_BELEZA_ESTABELECIMENTO =
  /(sal[aã]o|beleza|barbearia|barber|est[eé]tica|studio|cabelo|hair|manicure|pedicure|sobrancelha|lash|nail|spa|depila[cç][aã]o)/i;

const REGEX_SERVICO_MASCULINO =
  /\b(masculin[oa]s?|barba|bigode|degrad[eê]|navalha|navalhado|barbearia|corte\s+social\s+masculino|pezinho)\b/i;

const REGEX_SERVICO_FEMININO_ESTETICA =
  /\b(feminin[oa]s?|mulher|escova|mechas?|luzes|morena\s+iluminada|colora[cç][aã]o|progressiva|botox\s+capilar|selagem|manicure|pedicure|unha|alongamento|sobrancelha|design\s+de\s+sobrancelha|depila[cç][aã]o|maquiagem|make|penteado|c[ií]lios|cilios|lash|est[eé]tica|limpeza\s+de\s+pele|drenagem)\b/i;

const REGEX_BARBEARIA = /\b(barbearia|barber|barbershop)\b/i;

type PerfilPublicoServico = 'feminino_estetica' | 'masculino' | 'neutro';

const detectarPerfilPublicoServico = (
  nomeServico: string,
  categoriaNome?: string
): PerfilPublicoServico => {
  const texto = `${nomeServico} ${categoriaNome || ''}`;
  const ehMasculino = REGEX_SERVICO_MASCULINO.test(texto);
  const ehFemininoEstetica = REGEX_SERVICO_FEMININO_ESTETICA.test(texto);

  if (ehMasculino && !ehFemininoEstetica) return 'masculino';
  if (ehFemininoEstetica) return 'feminino_estetica';
  return 'neutro';
};

const classificarTipoEstabelecimentoServico = (
  nomeEstabelecimento: string,
  url: string,
  tipoInformado?: string,
  segmento?: string,
  perfilPublico: PerfilPublicoServico = 'neutro'
): string => {
  const combinado = `${nomeEstabelecimento} ${url} ${tipoInformado || ''}`;
  if (REGEX_PLATAFORMAS_AGENDAMENTO.test(combinado)) {
    return 'Plataforma de Agendamento';
  }
  if (REGEX_BELEZA_ESTABELECIMENTO.test(`${combinado} ${segmento || ''}`)) {
    if (perfilPublico === 'feminino_estetica') {
      return 'Salão de Beleza Local';
    }
    if (perfilPublico === 'masculino') {
      return 'Barbearia / Salão Local';
    }
    return 'Salão / Barbearia Local';
  }
  const limpo = (tipoInformado || '').trim();
  if (limpo && !/e-?commerce|marketplace|loja\s+virtual/i.test(limpo)) {
    return limpo;
  }
  return 'Estabelecimento Local';
};

/**
 * Motor unificado e ultrarrápido (meta: 2-4s) do Radar de Preços de Mercado:
 * 1) Busca contextualizada via Serper.dev (~300ms);
 * 2) Única chamada Zero-Trust à Edge Function `gemini-proxy` (`gemini-3.5-flash-lite`)
 *    para extrair e normalizar de 8 a 10 estabelecimentos/lojas distintas com preços e links.
 */
const REGEX_TERMOS_GENERICOS_PRODUTO =
  /^(?:shampoo|xampu|condicionador|mascara|m[aá]scara|creme|oleo|[oó]leo|serum|s[eé]rum|ampola|tonico|t[oô]nico|perfume|colonia|col[oô]nia|hidratante|sabonete|gel|spray|mousse|leave.?in|protetor|locao|lo[cç][aã]o|agua|[aá]gua|suco|refrigerante|bebida|vinho|cerveja|leite|escova|secador|chapinha|prancha|modelador|tenis|t[eê]nis|camiseta|camisa|calca|cal[cç]a|celular|smartphone|fone|carregador|cabo|kit|combo|caixa|pacote|geral|cosmeticos|cosm[eé]ticos|cabelo|cabelos|capilar|estetica|est[eé]tica|beleza|higiene|limpeza|alimentos|bebidas|eletronicos|eletr[oô]nicos|para|com|sem|de|da|do|dos|das|e|em)$/i;

const MARCAS_COMPOSTAS_CONHECIDAS: string[] = [
  'Wella Professionals',
  "L'Oréal Professionnel",
  'Loreal Professionnel',
  'La Roche-Posay',
  'Bio Extratus',
  'Lola Cosmetics',
  'Ruby Rose',
  'Bruna Tavares',
  'Mari Maria',
  'Boca Rosa',
  'Gama Italy',
  'O Boticário',
  'O Boticario',
  'Truss Professional',
  'Cadiveu Professional',
  'Joico',
  'Kérastase',
  'Kerastase',
  'Redken',
  'Schwarzkopf',
  'Braé',
  'Brae',
  'Senscience',
  'Amend',
  'Eudora',
  'Natura',
  'Vichy',
  'Bioderma',
  'CeraVe',
  'Cetaphil',
  'Eucerin',
  'Neutrogena',
  'Nivea',
  'Dove',
  'Pantene',
  'Elseve',
  'Garnier',
  'Haskell',
  'Embelleze',
  'Salon Line',
  'Taiff',
  'Babyliss',
  'Philips',
  'Samsung',
  'Apple',
  'Xiaomi',
  'Motorola',
  'Nike',
  'Adidas',
  'Puma',
];

const DOMINIOS_MULTIMARCA_EXCLUIDOS =
  /(?:^|[./])(mercadolivre|mercadolibre|amazon|shopee|magazineluiza|magalu|americanas|casasbahia|submarino|shoptime|belezanaweb|epocacosmeticos|sephora|drogaraia|drogasil|paguemenos|panvel|carrefour|extra|ponto|pontofrio|netshoes|dafiti|elo7|aliexpress|shein|temu|google|youtube|instagram|facebook|tiktok|kabum|pichau|terabyte|olx|enjoei|zattini|centauro|lojasrenner|riachuelo|cea)\./i;

const normalizarSemAcentoMin = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const extrairMarcaFabricanteProduto = (nomeItem: string, grupoNome?: string): string => {
  const grupoLimpo = (grupoNome || '').trim();
  if (grupoLimpo && !REGEX_TERMOS_GENERICOS_PRODUTO.test(grupoLimpo)) {
    return grupoLimpo;
  }

  const nomeLimpo = (nomeItem || '').replace(/\s+/g, ' ').trim();
  if (!nomeLimpo) return '';

  const nomeNorm = normalizarSemAcentoMin(nomeLimpo);
  for (const marca of MARCAS_COMPOSTAS_CONHECIDAS) {
    const marcaNorm = normalizarSemAcentoMin(marca);
    if (nomeNorm.includes(marcaNorm)) {
      return marca;
    }
  }

  const palavras = nomeLimpo.split(/\s+/);
  const candidatas: string[] = [];
  for (const palavra of palavras) {
    const limpa = palavra.replace(/[^\p{L}\p{N}'-]/gu, '').trim();
    if (!limpa || limpa.length < 2) continue;
    if (/^\d/.test(limpa)) break;
    if (REGEX_TERMOS_GENERICOS_PRODUTO.test(limpa)) {
      if (candidatas.length > 0) break;
      continue;
    }
    candidatas.push(limpa);
    if (candidatas.length >= 2) break;
  }

  return candidatas.join(' ').trim();
};

const ehDominioLojaOficialMarca = (url: string, marca: string): boolean => {
  const urlLimpa = (url || '').trim();
  const marcaLimpa = normalizarSemAcentoMin(marca);
  if (!urlLimpa || !marcaLimpa) return false;

  let hostname = '';
  try {
    hostname = new URL(urlLimpa).hostname.toLowerCase();
  } catch {
    return false;
  }

  if (!hostname || DOMINIOS_MULTIMARCA_EXCLUIDOS.test(hostname)) {
    return false;
  }

  const tokensMarca = marcaLimpa
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !/^(?:professionals?|cosmetics?|oficial|brasil|italy)$/i.test(t));

  if (tokensMarca.length === 0) return false;

  const hostSemPonto = hostname.replace(/^www\./, '');
  return tokensMarca.some((token) => hostSemPonto.includes(token));
};

export const pesquisarPrecosRadarUnificadoProxy = async (params: {
  nomeItem: string;
  marca?: string;
  tipoItem: 'produto' | 'servico';
  volumetria?: string;
  categoriaNome?: string;
  subcategoriaNome?: string;
  grupoNome?: string;
  trilhaCategoria?: string;
  segmento?: string;
  especialidade?: string;
  cidade?: string;
  estado?: string;
  loja?: any;
  modoRapido?: boolean;
  timeoutMs?: number;
  ignorarCache?: boolean;
  pertenceAoNichoLoja?: boolean;
}): Promise<ItemShoppingSerpApi[]> => {
  const nomeItem = sanitizarNomeComercialProduto(params.nomeItem || '');
  if (!nomeItem) return [];

  const lojaId = String(params.loja?.id || '').trim();
  if (!lojaId) {
    throw new Error('Loja não identificada para consultar a Rubi IA com segurança.');
  }

  const segmentoBruto = (params.segmento || obterNomeSegmentoLoja(params.loja) || '').trim();
  const especialidadeBruta = (params.especialidade || obterEspecialidadeLoja(params.loja) || '').trim();
  const usarNichoLoja =
    params.pertenceAoNichoLoja === false
      ? false
      : produtoCombinaComSegmentoLoja(nomeItem, `${segmentoBruto} ${especialidadeBruta}`);
  const segmento = usarNichoLoja ? segmentoBruto : '';
  const especialidade = usarNichoLoja ? especialidadeBruta : '';
  const ramoCurto = extrairRamoCurtoLoja(segmento);
  const locLoja = obterLocalizacaoLoja(params.loja);
  const cidade = (params.cidade || locLoja.cidade || '').trim();
  const estado = (params.estado || locLoja.estado || '').trim();
  const localidadeTexto = [cidade, estado].filter(Boolean).join(' - ') || 'Brasil';

  const categoriaLimpa = (params.categoriaNome || '').trim();
  const subcategoriaLimpa = (params.subcategoriaNome || '').trim();
  const grupoLimpo = (params.grupoNome || '').trim();
  const trilhaCompleta = (
    params.trilhaCategoria ||
    [categoriaLimpa, subcategoriaLimpa, grupoLimpo].filter(Boolean).join(' > ')
  ).trim();
  const taxonomiaEspecifica = obterTermoEspecificoTaxonomia({
    categoriaNome: categoriaLimpa,
    subcategoriaNome: subcategoriaLimpa,
    grupoNome: grupoLimpo,
    trilhaCategoria: trilhaCompleta,
  });

  const normalizarSemAcento = (txt: string) =>
    txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const taxonomiaParaQuery =
    taxonomiaEspecifica && !normalizarSemAcento(nomeItem).includes(normalizarSemAcento(taxonomiaEspecifica))
      ? taxonomiaEspecifica
      : '';

  const ehServico = params.tipoItem === 'servico';
  const nomeItemLimpo = ehServico ? nomeItem : limparTermoSemUnidadePadrao(nomeItem); // 🔴 [INCLUSÃO] Remove '1 Unidade (padrão)' do termo de produto
  const volumetriaBruta = !ehServico
    ? (params.volumetria?.trim() || extrairVolumetriaTexto(nomeItemLimpo) || '')
    : '';
  const volumetriaEfetiva =
    volumetriaBruta && !ehVolumetriaUnidadePadrao(volumetriaBruta) ? volumetriaBruta : '';
  const marcaObrigatoria = (params.marca || '').trim();
  const termoProdutoParaBuscaBruto = !ehServico
    ? anexarVolumetriaNoTermo(nomeItemLimpo, volumetriaEfetiva)
    : nomeItemLimpo;
  const termoProdutoParaBusca = !ehServico
    ? (limparTermoBuscaComercial(termoProdutoParaBuscaBruto, {
        volumetriaExplicita: volumetriaEfetiva || undefined
      }) || termoProdutoParaBuscaBruto)
    : termoProdutoParaBuscaBruto;
  const queriesAmpliacaoProduto = !ehServico
    ? gerarQueriesAmpliacaoComercial(
        termoProdutoParaBusca,
        volumetriaEfetiva || undefined,
        marcaObrigatoria || undefined
      )
    : [];
  const queryPrincipalBase = queriesAmpliacaoProduto[0] || termoProdutoParaBusca;
  const queryComercialPrincipal =
    !ehServico && marcaObrigatoria && !tituloContemMarcaObrigatoria(queryPrincipalBase, marcaObrigatoria)
      ? `${marcaObrigatoria} ${queryPrincipalBase}`.trim()
      : queryPrincipalBase;
  const ehModaVestuario =
    !ehServico &&
    ehSegmentoModaOuVestuario(segmento, especialidade) &&
    produtoCombinaComSegmentoLoja(termoProdutoParaBusca, `${segmento} ${especialidade}`);
  const termoCompactoModa = ehModaVestuario
    ? extrairTermoCompactoModaVestuario(termoProdutoParaBusca, 5)
    : '';
  const pistaEspecialidadeModa = ehModaVestuario
    ? extrairPistaEspecialidadeModa(especialidade, termoCompactoModa)
    : '';
  const marcaDetectada = !ehServico
    ? extrairMarcaFabricanteProduto(nomeItemLimpo, grupoLimpo)
    : '';
  const perfilPublico = ehServico
    ? detectarPerfilPublicoServico(nomeItem, trilhaCompleta || categoriaLimpa)
    : 'neutro';

  const ehBebidaUnitariaRadar =
    !ehServico &&
    ehProdutoPesquisadoUnitario(nomeItemLimpo) &&
    /\b(cerveja|chopp|refrigerante|refri|suco|agua|energetico|isotonico|leite|lata|latao|long\s*neck|garrafa\s*pet|269ml|310ml|330ml|350ml|473ml|500ml|550ml|600ml)\b/i.test(
      normalizarTextoFiltroRadar(nomeItemLimpo)
    );

  const removerPalavrasEmbalagem = (txt: string): string =>
    txt
      .replace(/\b(?:pote|frasco|bisnaga|tubo|caixa|embalagem)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const queryBaseLimpa = sanitizarQuerySerperFree(
    ehModaVestuario ? (termoCompactoModa || queryComercialPrincipal) : queryComercialPrincipal,
    95
  );
  const querySemEmbalagem = !ehServico && !ehModaVestuario
    ? sanitizarQuerySerperFree(removerPalavrasEmbalagem(queryBaseLimpa), 95)
    : '';

  const querySerper = ehServico
    ? (() => {
        const localQuery = [cidade, estado].filter(Boolean).join(' ').trim();
        if (perfilPublico === 'feminino_estetica') {
          return sanitizarQuerySerperFree(`${nomeItem} ${taxonomiaParaQuery} preco salao beleza ${localQuery}`, 95);
        }
        if (perfilPublico === 'masculino') {
          return sanitizarQuerySerperFree(`${nomeItem} ${taxonomiaParaQuery} preco barbearia ${localQuery}`, 95);
        }
        return sanitizarQuerySerperFree(`${nomeItem} ${taxonomiaParaQuery} preco ${ramoCurto || 'salao'} ${localQuery}`, 95);
      })()
    : ehModaVestuario
      ? sanitizarQuerySerperFree(`${termoCompactoModa || queryComercialPrincipal} ${pistaEspecialidadeModa} preco`, 95)
      : queryBaseLimpa;

  const querySecundaria = !ehServico
    ? ehModaVestuario
      ? sanitizarQuerySerperFree(`${termoCompactoModa || queryComercialPrincipal} ${pistaEspecialidadeModa} comprar loja online brasil`, 95)
      : ehBebidaUnitariaRadar
        ? sanitizarQuerySerperFree(`${queryBaseLimpa} preco`, 95)
        : querySemEmbalagem && querySemEmbalagem.toLowerCase() !== querySerper.toLowerCase()
          ? querySemEmbalagem
          : sanitizarQuerySerperFree(`${queryBaseLimpa} preco`.trim(), 95)
    : '';

  const queryShoppingPura = !ehServico
    ? (querySemEmbalagem || queryBaseLimpa)
    : '';

  const timeoutSerper = params.timeoutMs ?? (params.modoRapido ? 3500 : 3500);
  const [snippetsPrincipais, snippetsSecundarios, ofertasShoppingDireto] = await Promise.all([
    buscarSnippetsRadarSerper({
      query: querySerper,
      queryShopping: queryShoppingPura || undefined,
      incluirShopping: !ehServico,
      loja: params.loja,
      num: 20,
      timeoutMs: timeoutSerper
    }),
    !params.modoRapido && querySecundaria && querySecundaria.toLowerCase() !== querySerper.toLowerCase()
      ? buscarSnippetsRadarSerper({
          query: querySecundaria,
          queryShopping: querySecundaria,
          incluirShopping: !ehServico,
          loja: params.loja,
          num: 20,
          timeoutMs: timeoutSerper
        }).catch(() => [] as SnippetRadarSerper[])
      : Promise.resolve([] as SnippetRadarSerper[]),
    !ehServico && queryShoppingPura
      ? buscarPrecosShoppingSerpApi(queryShoppingPura, params.loja, 20, {
          timeoutMs: timeoutSerper,
          pularFallbackSequencial: true,
          ignorarCache: Boolean(params.ignorarCache)
        }).catch(() => [] as ItemShoppingSerpApi[])
      : Promise.resolve([] as ItemShoppingSerpApi[])
  ]);

  const vistosIniciais = new Set<string>();
  const snippetsBrutos: SnippetRadarSerper[] = [];
  for (const s of [...snippetsPrincipais, ...snippetsSecundarios]) {
    const k = `${s.url}|${s.titulo}`.toLowerCase();
    if (!vistosIniciais.has(k)) {
      vistosIniciais.add(k);
      snippetsBrutos.push(s);
    }
  }

  // Fallback único e rápido somente quando a 1ª onda veio vazia (evita ~18s de loops sequenciais)
  if (!params.modoRapido && snippetsBrutos.length === 0 && ofertasShoppingDireto.length === 0) {
    const termoCurtoFallbackModa = extrairTermoCompactoModaVestuario(termoProdutoParaBusca, 3);
    const queryAmpla = ehServico
      ? sanitizarQuerySerperFree(`${nomeItem} ${taxonomiaParaQuery} preco ${[cidade, estado].filter(Boolean).join(' ')}`, 95)
      : ehModaVestuario
        ? sanitizarQuerySerperFree(`${termoCurtoFallbackModa || termoCompactoModa || termoProdutoParaBusca} ${pistaEspecialidadeModa} preco`, 95)
        : ehBebidaUnitariaRadar
          ? sanitizarQuerySerperFree(`${queryComercialPrincipal} unidade preco`, 95)
          : sanitizarQuerySerperFree(`${termoProdutoParaBusca} preco`, 95);
    if (queryAmpla && queryAmpla.toLowerCase() !== querySerper.toLowerCase()) {
      const extras = await buscarSnippetsRadarSerper({
        query: queryAmpla,
        incluirShopping: !ehServico,
        loja: params.loja,
        num: 20,
        timeoutMs: timeoutSerper
      });
      const vistosUrls = new Set(snippetsBrutos.map((s) => `${s.url}|${s.titulo}`.toLowerCase()));
      for (const item of extras) {
        const k = `${item.url}|${item.titulo}`.toLowerCase();
        if (!vistosUrls.has(k)) {
          vistosUrls.add(k);
          snippetsBrutos.push(item);
        }
      }
    }
  }

  // =========================================================================
  // FLUXO OFICIAL DE PRODUTOS: Serper.dev (Edge) -> Jev System One -> Mediana
  // Proibido Gemini inventar preços ou URLs sintéticas para produtos.
  // =========================================================================
  if (!ehServico) {
    const converterSnippetsEmOfertas = (lista: SnippetRadarSerper[]): ItemShoppingSerpApi[] =>
      lista
        .filter((s) => typeof s.precoNum === 'number' && s.precoNum > 0 && Boolean(s.url && s.url.startsWith('http')))
        .map((s) => {
          const urlLimpa = desembrulharUrlGoogle(s.url);
          const nomeLoja = normalizarNomeLojaBr(s.fonte || '', urlLimpa) || 'Loja Online';
          const tipoLoja = ehDominioLojaOficialMarca(urlLimpa, marcaDetectada)
            ? 'Loja Oficial da Marca'
            : classificarTipoLojaShopping(nomeLoja);
          return {
            titulo: s.titulo || termoProdutoParaBusca,
            loja: nomeLoja,
            preco: Number(s.precoNum!.toFixed(2)),
            precoTexto: `R$ ${s.precoNum!.toFixed(2)}`,
            url: urlLimpa,
            tipo: tipoLoja,
          };
        });

    let ofertasBrutas = mesclarOfertasUnicasSerper(
      ofertasShoppingDireto,
      converterSnippetsEmOfertas(snippetsBrutos)
    );

    // Fallback sequencial múltiplo removido: quando a 1ª onda já retornou ofertas, não atrasa o Radar em ~18s nem perde a volumetria.
    if (!params.modoRapido && ofertasBrutas.length === 0) {
      const queryAmplaProduto = sanitizarQuerySerperFree(
        ehBebidaUnitariaRadar
          ? `${queryComercialPrincipal} lata avulsa`
          : `${queryComercialPrincipal} comprar`,
        95
      );
      if (queryAmplaProduto) {
        const snippetsExtras = await buscarSnippetsRadarSerper({
          query: queryAmplaProduto,
          queryShopping: queryShoppingPura || queryComercialPrincipal,
          incluirShopping: true,
          loja: params.loja,
          num: 20,
          timeoutMs: timeoutSerper
        }).catch(() => [] as SnippetRadarSerper[]);
        ofertasBrutas = mesclarOfertasUnicasSerper(
          ofertasBrutas,
          converterSnippetsEmOfertas(snippetsExtras)
        );
      }
    }

    if (ofertasBrutas.length === 0) {
      return [];
    }

    if (marcaObrigatoria) {
      ofertasBrutas = ofertasBrutas.filter((of) =>
        tituloContemMarcaObrigatoria(of.titulo, marcaObrigatoria)
      );
      if (ofertasBrutas.length === 0) {
        return [];
      }
    }

    const ofertasCompativeisLinha = ofertasBrutas.filter(
      (of) => !possuiFinalidadeOuLinhaIncompativel(nomeItemLimpo, of.titulo)
    );
    if (ofertasCompativeisLinha.length > 0) {
      ofertasBrutas = ofertasCompativeisLinha;
    }

    ofertasBrutas.sort(
      (a, b) =>
        a.preco - b.preco ||
        a.loja.localeCompare(b.loja) ||
        a.titulo.localeCompare(b.titulo)
    );

    const avaliacaoJev = await catalogJevService.pontuarOfertasShoppingComJev(
      queryComercialPrincipal,
      produtoCombinaComSegmentoLoja(queryComercialPrincipal, `${segmento} ${especialidade}`)
        ? [segmento, especialidade].filter(Boolean).join(' - ') || undefined
        : undefined,
      ofertasBrutas,
      'RADAR_PRECOS'
    );

    const aprovadas = avaliacaoJev.aprovadas.map(({ scoreJev: _s, ...oferta }) => oferta);
    const confiancaJev = avaliacaoJev.confiancaMediaPercentual || 0;

    // Tenta derivar preço unitário real a partir de packs/fardos com quantidade explícita (ex.: "12 latas", "fardo 12x350ml", "c/ 15")
    const derivarUnitariosDePacks = (): ItemShoppingSerpApi[] => {
      if (!ehBebidaUnitariaRadar) return [];
      const mapaLojasPack = new Map<string, ItemShoppingSerpApi>();
      for (const oferta of ofertasBrutas) {
        const qtd = extrairQuantidadeMultipack(oferta.titulo || '');
        if (!qtd) continue;
        if (marcaObrigatoria && !tituloContemMarcaObrigatoria(oferta.titulo, marcaObrigatoria)) continue;
        if (!ofertaCorrespondeAoModeloPesquisado(queryComercialPrincipal, oferta.titulo, oferta.url)) continue;
        const unit = Number((oferta.preco / qtd).toFixed(2));
        if (unit < 1.5 || unit > 22) continue;
        const chaveLoja = (oferta.loja || '').trim().toLowerCase();
        if (!chaveLoja) continue;
        const existente = mapaLojasPack.get(chaveLoja);
        if (!existente || unit < existente.preco) {
          mapaLojasPack.set(chaveLoja, {
            ...oferta,
            titulo: `${oferta.titulo} (÷ ${qtd} un)`,
            preco: unit,
            precoTexto: `R$ ${unit.toFixed(2)}`,
            tipo: `Unitário est. (pack ${qtd})`
          });
        }
      }
      const result = Array.from(mapaLojasPack.values())
        .sort((a, b) => a.preco - b.preco)
        .slice(0, 5);
      if (result.length > 0) {
        registrarDiagnosticoMobile({
          origem: 'IA-Produto',
          contexto: 'preco_unitario_de_pack',
          nivel: 'INFO',
          detalhe: `${result.length} preços unitários estimados via divisão explícita de pack/fardo (ex.: R$ ${result[0].preco.toFixed(2)}/un) para "${queryComercialPrincipal}"`,
          lojaId
        });
      }
      return result;
    };

    if (aprovadas.length === 0) {
      const unitariosDePack = derivarUnitariosDePacks();
      if (unitariosDePack.length > 0) {
        return unitariosDePack;
      }
      registrarDiagnosticoMobile({
        origem: 'IA-Produto',
        contexto: 'preco_unico_suspeito',
        nivel: 'WARN',
        detalhe: `Nenhuma oferta aprovada pelo JEV (avaliadas=${avaliacaoJev.totalAvaliados}, confianca=${confiancaJev}%) para "${queryComercialPrincipal}"`,
        lojaId
      });
      return [];
    }

    const limpasBase = filtrarOfertasRadarLimpas(aprovadas, queryComercialPrincipal, volumetriaEfetiva, {
      ehModaVestuario,
      marcaObrigatoria: marcaObrigatoria || undefined
    }).slice(0, 10);

    // Blindagem extra contra fardos/packs de bebidas (ex.: 3 lojas concordando em R$ 67–71 para 12 latas 350ml)
    const limpas = ehBebidaUnitariaRadar
      ? limpasBase.filter((item) => item.preco < 25)
      : limpasBase;

    if (ehBebidaUnitariaRadar && limpasBase.length > 0 && limpas.length === 0) {
      const unitariosDePack = derivarUnitariosDePacks();
      if (unitariosDePack.length > 0) {
        return unitariosDePack;
      }
      registrarDiagnosticoMobile({
        origem: 'IA-Produto',
        contexto: 'preco_unico_suspeito',
        nivel: 'WARN',
        detalhe: `Todas as ${limpasBase.length} ofertas descartadas por preço compatível com pack/fardo (>= R$ 25,00) para bebida unitária "${queryComercialPrincipal}"`,
        lojaId
      });
      return [];
    }

    if (limpas.length <= 1) {
      const precoUnico = limpas[0]?.preco || 0;
      if (confiancaJev < 60 || (ehBebidaUnitariaRadar && precoUnico >= 25)) {
        const unitariosDePack = derivarUnitariosDePacks();
        if (unitariosDePack.length > 0) {
          return unitariosDePack;
        }
        registrarDiagnosticoMobile({
          origem: 'IA-Produto',
          contexto: 'preco_unico_suspeito',
          nivel: 'WARN',
          detalhe: `Oferta única descartada (R$ ${precoUnico.toFixed(2)}, confianca=${confiancaJev}%) para "${queryComercialPrincipal}"`,
          lojaId
        });
        return [];
      }
    }

    return limpas;
  }

  // =========================================================================
  // FLUXO DE SERVIÇOS LOCAIS: Serper.dev (Edge) -> Pré-filtro -> Extração estrita via Gemini Proxy (proibido inventar preços)
  // =========================================================================
  const snippetsFiltrados = snippetsBrutos
    .filter((s) => {
      const combinado = `${s.fonte} ${s.titulo} ${s.snippet} ${s.url}`;
      if (REGEX_FONTES_PROIBIDAS_SERVICO.test(combinado)) return false;
      if (
        perfilPublico !== 'masculino' &&
        (REGEX_BARBEARIA.test(s.fonte) || REGEX_BARBEARIA.test(s.titulo) || REGEX_BARBEARIA.test(s.url))
      ) {
        return false;
      }
      return true;
    })
    .slice(0, 24);

  if (snippetsFiltrados.length === 0) {
    return [];
  }

  const blocoSnippets = snippetsFiltrados
    .map(
      (s, idx) =>
        `${idx + 1}. Fonte: "${s.fonte}" | Título: "${s.titulo}"${s.precoTexto ? ` | Preço: ${s.precoTexto}` : ''}${s.snippet ? ` | Trecho: "${s.snippet.slice(0, 140)}"` : ''}${s.url ? ` | URL: ${s.url}` : ''}`
    )
    .join('\n');

  const regraEspecifica = perfilPublico === 'feminino_estetica'
    ? `PÚBLICO FEMININO/ESTÉTICA em ${localidadeTexto}: extraia apenas salões de beleza, institutos de beleza, clínicas de estética, estúdios capilares ou plataformas de agendamento (Booksy, Trinks, Fresha, Singu, Avec). PROIBIDO incluir barbearias ("Barbearia", "Barber"), e-commerces de bens físicos (Mercado Livre, Amazon, Magalu, Shopee, Dafiti, Netshoes, Casas Bahia) ou portais internacionais (Expatistan, Numbeo).`
    : perfilPublico === 'masculino'
      ? `PÚBLICO MASCULINO em ${localidadeTexto}: priorize barbearias, salões masculinos/unissex e plataformas de agendamento (AppBarber, Booksy, Trinks). PROIBIDO e-commerces de produtos físicos ou Expatistan/Numbeo.`
      : `SERVIÇOS LOCAIS em ${localidadeTexto}: extraia estabelecimentos locais do segmento "${segmento || 'serviços'}" e plataformas de agendamento. PROIBIDO e-commerces de produtos físicos, barbearias masculinas (se não for barba/corte masculino) ou Expatistan/Numbeo.`;

  const prompt = `Você é um extrator rigoroso de precificação do sistema HUBI.
Analise os resultados reais coletados da web abaixo e extraia EXCLUSIVAMENTE estabelecimentos locais ou plataformas de agendamento que tenham preço explícito em BRL (R$) e URL real nos snippets.

ITEM PESQUISADO: "${termoProdutoParaBusca}" (Serviço)
${categoriaLimpa ? `CATEGORIA: "${categoriaLimpa}"` : ''}
${subcategoriaLimpa ? `SUBCATEGORIA: "${subcategoriaLimpa}"` : ''}
${grupoLimpo ? `GRUPO / SUB-SUBCATEGORIA: "${grupoLimpo}"` : ''}
${trilhaCompleta && trilhaCompleta !== categoriaLimpa ? `HIERARQUIA COMPLETA: "${trilhaCompleta}"` : ''}
${segmento ? `SEGMENTO: "${segmento}"` : ''}
${especialidade ? `ESPECIALIDADE: "${especialidade}"` : ''}
LOCALIDADE: "${localidadeTexto}"

REGRAS OBRIGATÓRIAS:
1. ${regraEspecifica}${taxonomiaEspecifica ? ` ATENÇÃO TAXONÔMICA CRÍTICA: este item pertence especificamente a "${trilhaCompleta || taxonomiaEspecifica}". Descarte imediatamente qualquer estabelecimento, clínica ou preço de outro nicho.` : ''}
2. Retorne até 10 estabelecimentos distintos (nunca repita o mesmo nome).
3. PROIBIÇÃO ABSOLUTA CONTRA ALUCINAÇÃO: utilize APENAS preços e URLs explícitos nos snippets abaixo. Se nenhum snippet contiver preço explícito, retorne {"itens":[]}. Nunca invente valores ou links.
4. Responda EXCLUSIVAMENTE JSON válido no formato:
{"itens":[{"nome":"Nome do Estabelecimento","titulo":"Nome do serviço","preco":85.00,"tipo":"${perfilPublico === 'feminino_estetica' ? 'Salão de Beleza Local' : 'Estabelecimento Local'}","url":"https://..."}]}

RESULTADOS SERPER:
${blocoSnippets}`;

  const resData = await invocarGeminiProxyDireto<any>(
    {
      loja_id: lojaId,
      perfil: 'economico',
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json'
      },
      safetySettings: SAFETY_SETTINGS_VAREJO
    },
    12000
  );

  const parts = resData?.candidates?.[0]?.content?.parts || [];
  const rawText = parts
    .filter((p: any) => !p?.thought && typeof p?.text === 'string')
    .map((p: any) => p?.text || '')
    .join('\n')
    .trim();
  const parsed = rawText ? extrairJsonDoTexto(rawText) : null;
  const listaBruta = Array.isArray(parsed?.itens)
    ? parsed.itens
    : Array.isArray(parsed?.estabelecimentos)
      ? parsed.estabelecimentos
      : Array.isArray(parsed?.ofertas)
        ? parsed.ofertas
        : Array.isArray(parsed)
          ? parsed
          : [];

  const vistos = new Set<string>();
  const resultados: ItemShoppingSerpApi[] = [];

  const adicionarResultado = (
    nomeEstabelecimento: string,
    tituloItem: string,
    precoNum: number,
    urlBruta: string,
    tipoRaw?: string
  ) => {
    if (!nomeEstabelecimento || !precoNum || precoNum <= 0) return;

    const urlLimpa = urlBruta ? desembrulharUrlGoogle(urlBruta) : '';
    if (!urlLimpa || !urlLimpa.startsWith('http')) return;

    const textoVerif = `${nomeEstabelecimento} ${tituloItem} ${urlLimpa}`;
    if (REGEX_FONTES_PROIBIDAS_SERVICO.test(textoVerif)) return;
    if (
      perfilPublico !== 'masculino' &&
      (REGEX_BARBEARIA.test(nomeEstabelecimento) || REGEX_BARBEARIA.test(urlLimpa))
    ) {
      return;
    }

    const chaveNome = nomeEstabelecimento.toLowerCase().trim();
    if (!chaveNome || chaveNome === 'google' || chaveNome === 'google shopping' || chaveNome.includes('google.com')) {
      return;
    }
    if (vistos.has(chaveNome)) return;
    vistos.add(chaveNome);

    resultados.push({
      titulo: tituloItem || nomeItem,
      loja: nomeEstabelecimento,
      preco: Number(precoNum.toFixed(2)),
      precoTexto: `R$ ${precoNum.toFixed(2)}`,
      url: urlLimpa,
      tipo: classificarTipoEstabelecimentoServico(
        nomeEstabelecimento,
        urlLimpa,
        tipoRaw,
        `${segmento} ${especialidade}`,
        perfilPublico
      )
    });
  };

  for (const item of listaBruta) {
    const nome = String(item?.nome || item?.estabelecimento || item?.loja || '').trim();
    const titulo = String(item?.titulo || item?.servico || nomeItem).trim();
    const preco = extrairPrecoNumericoBr(item?.preco ?? item?.price);
    const url = String(item?.url || item?.link || '').trim();
    if (nome && preco && preco > 0 && url) {
      adicionarResultado(nome, titulo, preco, url, item?.tipo);
    }
    if (resultados.length >= 10) break;
  }

  if (resultados.length < 10) {
    for (const s of snippetsFiltrados) {
      if (s.precoNum && s.precoNum > 0 && s.url) {
        adicionarResultado(s.fonte || 'Estabelecimento', s.titulo, s.precoNum, s.url);
      }
      if (resultados.length >= 10) break;
    }
  }

  return resultados.slice(0, 10);
};

/**
 * Wrapper retrocompatível para pesquisa de preços de serviços locais via Radar Unificado Zero-Trust.
 */
export const pesquisarPrecosServicosLocaisGeminiSearch = async (params: {
  nomeServico: string;
  categoriaNome?: string;
  segmento?: string;
  especialidade?: string;
  cidade?: string;
  estado?: string;
  loja?: any;
}): Promise<ItemShoppingSerpApi[]> => {
  return pesquisarPrecosRadarUnificadoProxy({
    nomeItem: params.nomeServico,
    tipoItem: 'servico',
    categoriaNome: params.categoriaNome,
    segmento: params.segmento,
    especialidade: params.especialidade,
    cidade: params.cidade,
    estado: params.estado,
    loja: params.loja
  });
};

export interface TextosApresentacaoCatalogoIA {
  lp_titulo_hero: string;
  lp_subtitulo_hero: string;
  lp_sobre_titulo: string;
  lp_sobre_texto: string;
  categorias_descricoes: Record<string, string>;
}

/**
 * Gera textos institucionais e descrições de especialidades para a Página de Apresentação
 * utilizando exclusivamente a Edge Function `gemini-proxy` (Zero-Trust).
 */
export const gerarTextosApresentacaoCatalogoIA = async (params: {
  lojaId: string;
  nomeLoja: string;
  cidade?: string | null;
  categorias: Array<{ id: string; nome: string }>;
  sobreAtual?: string | null;
}): Promise<TextosApresentacaoCatalogoIA> => {
  const categoriasTexto = params.categorias.length > 0
    ? params.categorias.map((c) => `- ID "${c.id}": ${c.nome}`).join('\n')
    : '- Nenhuma categoria cadastrada ainda';

  const cidadeInfo = params.cidade?.trim() ? ` localizada em ${params.cidade.trim()}` : '';
  const sobreInfo = params.sobreAtual?.trim() ? `Descrição atual informada pelo negócio: "${params.sobreAtual.trim()}".` : '';

  const blocoIdentidade = montarBlocoIdentidadeLojaIA(
    { nome_fantasia: params.nomeLoja, sobre_loja: params.sobreAtual, trabalha_com_agenda: true },
    { tipoOferta: 'servicos' }
  );

  const prompt = `${blocoIdentidade}
Você é um especialista em copywriting e posicionamento digital para negócios de serviços, salões de beleza, barbearias, clínicas de estética e saúde no Brasil.
Crie textos institucionais elegantes, acolhedores, confiáveis e orientados à conversão de agendamentos para a empresa "${params.nomeLoja}"${cidadeInfo}.
${sobreInfo}

Especialidades/Categorias ativas da empresa:
${categoriasTexto}

REGRAS ESTRITAS:
1. Escreva em Português do Brasil (pt-BR), com tom profissional e caloroso.
2. NÃO invente endereços, prêmios falsos ou números de telefone.
3. "lp_titulo_hero": título principal forte e convidativo (máximo 90 caracteres).
4. "lp_subtitulo_hero": subtítulo claro convidando o cliente a conhecer as especialidades e agendar horário (1 a 2 frases curtas).
5. "lp_sobre_titulo": título curto para a seção Sobre / Metodologia (ex: "Nossa Metodologia de Atendimento").
6. "lp_sobre_texto": texto institucional coeso com 2 a 3 frases apresentando cuidado personalizado, diagnóstico e excelência nos resultados.
7. "categorias_descricoes": objeto mapeando EXATAMENTE cada ID de categoria informado acima para uma descrição comercial curta e atrativa (1 frase de até 140 caracteres).

Responda EXCLUSIVAMENTE em JSON válido no formato:
{
  "lp_titulo_hero": "...",
  "lp_subtitulo_hero": "...",
  "lp_sobre_titulo": "...",
  "lp_sobre_texto": "...",
  "categorias_descricoes": {
    "id_da_categoria": "Descrição curta..."
  }
}`;

  const data = await invocarGeminiProxyDireto<any>(
    {
      loja_id: params.lojaId,
      perfil: 'principal',
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.55,
        maxOutputTokens: 1200,
        responseMimeType: 'application/json'
      },
      safetySettings: SAFETY_SETTINGS_VAREJO
    },
    18000
  );

  const parts = data?.candidates?.[0]?.content?.parts || [];
  const rawText = parts
    .filter((p: any) => !p?.thought && typeof p?.text === 'string')
    .map((p: any) => p?.text || '')
    .join('\n')
    .trim();
  if (!rawText) {
    throw new Error('A Rubi IA não retornou sugestões de texto. Tente novamente em instantes.');
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (match) {
      parsed = JSON.parse(match[0]);
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Não foi possível interpretar os textos gerados pela Rubi IA.');
  }

  const descricoesMap: Record<string, string> = {};
  const rawCats = parsed.categorias_descricoes;
  if (rawCats && typeof rawCats === 'object') {
    for (const cat of params.categorias) {
      const val = rawCats[cat.id] ?? rawCats[cat.nome];
      if (typeof val === 'string' && val.trim()) {
        descricoesMap[cat.id] = val.trim();
      }
    }
  }

  return {
    lp_titulo_hero: String(parsed.lp_titulo_hero || `${params.nomeLoja} — Cuidado e Excelência em Cada Atendimento`).trim(),
    lp_subtitulo_hero: String(
      parsed.lp_subtitulo_hero || 'Conheça nossas especialidades, escolha seu profissional e agende seu horário online em poucos cliques.'
    ).trim(),
    lp_sobre_titulo: String(parsed.lp_sobre_titulo || 'Nossa Metodologia de Atendimento').trim(),
    lp_sobre_texto: String(
      parsed.lp_sobre_texto ||
        `Na ${params.nomeLoja}, cada atendimento começa com uma escuta atenta e avaliação personalizada para valorizar o seu estilo, bem-estar e resultados duradouros.`
    ).trim(),
    categorias_descricoes: descricoesMap
  };
};
