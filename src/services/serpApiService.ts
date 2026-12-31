import { supabase } from '../lib/supabase';
import { logger } from './loggerService';
import { Loja } from '../types';
import { validarGtinGs1 } from '../utils/gdmMercadoLivreMapper';

export const STORAGE_KEY_SERPAPI_KEY = 'hubi_serper_api_key';

export interface FotoResultadoSerpApi {
  urlOriginal: string;
  urlThumbnail: string;
  titulo: string;
  fonte: string;
  posicao?: number;
  largura?: number;
  altura?: number;
}

export class SerpApiQuotaError extends Error {
  constructor(message = 'Limite de cota de pesquisas gratuitas do Serper.dev atingido.') {
    super(message);
    this.name = 'SerpApiQuotaError';
  }
}

export class SerpApiAuthError extends Error {
  constructor(message = 'Chave do Serper.dev inválida ou expirada.') {
    super(message);
    this.name = 'SerpApiAuthError';
  }
}

/**
 * Utilitários de log com badge colorido no console DevTools para fácil depuração
 */
const logSerp = (titulo: string, ...detalhes: any[]) => {
  console.log(
    `%c[HUBI SERPER]%c ${titulo}`,
    'background: #0284c7; color: #ffffff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
    'color: #0284c7; font-weight: bold;',
    ...detalhes
  );
};

const logSerpSucesso = (titulo: string, ...detalhes: any[]) => {
  console.log(
    `%c[HUBI SERPER ✅]%c ${titulo}`,
    'background: #16a34a; color: #ffffff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
    'color: #16a34a; font-weight: bold;',
    ...detalhes
  );
};

const logSerpAviso = (titulo: string, ...detalhes: any[]) => {
  console.warn(
    `%c[HUBI SERPER ⚠️]%c ${titulo}`,
    'background: #ea580c; color: #ffffff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
    'color: #ea580c; font-weight: bold;',
    ...detalhes
  );
};

const logSerpErro = (titulo: string, ...detalhes: any[]) => {
  const primeiroErro = detalhes.find((d) => d instanceof Error);
  const detalheTexto = detalhes
    .map((d) => (d instanceof Error ? d.message : typeof d === 'string' ? d : (() => { try { return JSON.stringify(d); } catch { return String(d); } })()))
    .join(' | ')
    .slice(0, 600);
  logger.error(
    'SerpApiService',
    'erro_busca_serper',
    primeiroErro || new Error(`${titulo}${detalheTexto ? `: ${detalheTexto}` : ''}`)
  );
  console.error(
    `%c[HUBI SERPER ❌]%c ${titulo}`,
    'background: #dc2626; color: #ffffff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
    'color: #dc2626; font-weight: bold;',
    ...detalhes
  );
};

const normalizarSemAcentos = (texto: string): string =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const REGEX_PRODUTO_BEBIDA_ALIMENTO =
  /\b(cerveja|chopp|refrigerante|refri|suco|agua\s+mineral|energetico|isotonico|vinho|whisky|vodka|cachaca|gin|tequila|espumante|lata|latao|long\s*neck|garrafa\s*pet|arroz|feijao|macarrao|acucar|cafe|leite|biscoito|bolacha|chocolate|salgadinho|refrigerado|pilsen|ipa|lager|puro\s+malte)\b/i;

const REGEX_SEGMENTO_ALIMENTOS_BEBIDAS =
  /\b(mercado|mercadinho|supermercado|mercearia|emporio|adega|distribuidora|bebida|restaurante|bar|lanchonete|padaria|conveniencia|hortifruti|acougue|delivery|gastronomia)\b/i;

/**
 * Evita concatenar nicho/especialidade da loja (ex.: "Beleza Profissionais") quando o produto
 * claramente pertence a outra vertical (ex.: cerveja/bebida/alimento pesquisado em salão).
 */
export const produtoCombinaComSegmentoLoja = (
  termoProduto?: string,
  segmentoOuEspecialidade?: string
): boolean => {
  const segNorm = normalizarSemAcentos(segmentoOuEspecialidade || '');
  if (!segNorm) return false;
  const prodNorm = normalizarSemAcentos(termoProduto || '');
  if (!prodNorm) return true;
  if (REGEX_PRODUTO_BEBIDA_ALIMENTO.test(prodNorm) && !REGEX_SEGMENTO_ALIMENTOS_BEBIDAS.test(segNorm)) {
    return false;
  }
  return true;
};

/**
 * Extrai o rótulo curto do ramo de atividade da loja (ex: "Sex Shop / Produtos Eróticos" -> "Sex Shop").
 */
export const extrairRamoCurtoLoja = (ramoAtividade?: string): string => {
  const raw = String(ramoAtividade || '').trim();
  if (!raw) return '';
  const primeiro = raw.split('/')[0].trim();
  if (!primeiro) return '';

  const norm = normalizarSemAcentos(primeiro);
  if (
    norm === 'varejo comercial geral' ||
    norm === 'geral' ||
    norm === 'varejo geral' ||
    norm === 'outros'
  ) {
    return '';
  }

  const mapaIds: Record<string, string> = {
    sexshop: 'Sex Shop',
    salao_beleza: 'Salão de Beleza',
    'salao de beleza': 'Salão de Beleza',
    motepecas: 'Motopeças',
    petshop: 'Pet Shop',
    construcao: 'Material de Construção',
  };

  return mapaIds[norm] || primeiro;
};

export interface ContextoHierarquicoBuscaFotos {
  grupoNome?: string;          // 2º: sub_subcategoria
  subcategoriaNome?: string;   // 3º: subcategoria
  categoriaNome?: string;      // 4º: categoria
  segmentoLoja?: string;       // 5º: segmento da loja
  especialidadeLoja?: string;  // 5º: especialidade da loja
  contextoCategoria?: string;  // fallback legado
}

const REGEX_CATEGORIA_GENERICA_BUSCA =
  /^(geral|servi[cç]os?|produtos?|outros?|diversos?|sem\s+categoria|varejo(\s+comercial)?(\s+geral)?)$/i;

const STOPWORDS_CONTEXTO_BUSCA = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'ou', 'em', 'para', 'com',
  'no', 'na', 'nos', 'nas', 'a', 'o', 'os', 'as', 'por', 'um', 'uma'
]);

export const sanitizarQuerySerperFree = (query: string, maxChars = 90): string => {
  let limpa = String(query || '')
    .replace(/\s*&\s*/g, ' e ')
    .replace(/\b(?:site|inurl|allinurl|intitle|allintitle|filetype|ext|related|cache|define|intext|allintext)\s*:\s*\S+/gi, ' ')
    .replace(/(?:^|\s)-\S+/g, ' ')
    .replace(/["'“”‘’()[\]{}|:*~^?!/\\<>+,;]+/g, ' ')
    .replace(/(\d)\.(\d)/g, '$1__DEC__$2')
    .replace(/\./g, ' ')
    .replace(/__DEC__/g, '.')
    .replace(/\b(?:AND|OR|NOT)\b/gi, ' ')
    .replace(/(?:^|\s)[-–—]+(?:\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (limpa.length > maxChars) {
    const cortada = limpa.slice(0, maxChars);
    const ultimoEspaco = cortada.lastIndexOf(' ');
    limpa = (ultimoEspaco > 20 ? cortada.slice(0, ultimoEspaco) : cortada).trim();
  }

  return limpa;
};

const traduzirErroSerperPtBr = (msg: string): string => {
  const texto = String(msg || '').trim();
  const lower = texto.toLowerCase();
  if (lower.includes('not allowed for free accounts') || lower.includes('query pattern')) {
    return 'O formato da consulta não é aceito no plano gratuito da busca de fotos. Simplifique o termo para marca e nome do produto e tente novamente.';
  }
  if (lower.includes('non-2xx') || lower.includes('bad request') || lower.includes('failed to send a request')) {
    return 'Não foi possível consultar a busca de fotos no momento. Simplifique o termo pesquisado e tente novamente.';
  }
  return texto;
};

const limparTermoPrincipalSemAspas = (termo: string): string =>
  sanitizarQuerySerperFree(termo, 80);

const registrarTokenComSingular = (set: Set<string>, tokenNorm: string) => {
  if (!tokenNorm) return;
  set.add(tokenNorm);
  if (tokenNorm.length > 3 && tokenNorm.endsWith('s')) {
    set.add(tokenNorm.slice(0, -1));
  }
};

const tokenJaPresente = (set: Set<string>, tokenNorm: string): boolean => {
  if (!tokenNorm) return true;
  if (set.has(tokenNorm)) return true;
  if (tokenNorm.length > 3 && tokenNorm.endsWith('s') && set.has(tokenNorm.slice(0, -1))) {
    return true;
  }
  return false;
};

/**
 * Monta apenas a porção complementar hierárquica da busca de fotos:
 * 2º Grupo -> 3º Subcategoria -> 4º Categoria (não genérica) -> 5º Segmento / Especialidade da Loja.
 */
export const montarContextoHierarquicoBusca = (
  termoPrincipal: string,
  contexto?: ContextoHierarquicoBuscaFotos
): string => {
  if (!contexto) return '';
  const principalLimpo = limparTermoPrincipalSemAspas(termoPrincipal);
  const principalNorm = normalizarSemAcentos(principalLimpo);

  const palavrasUsadas = new Set<string>();
  principalNorm
    .replace(/[/\\>|,;()\-–—]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .forEach((tok) => registrarTokenComSingular(palavrasUsadas, tok));

  const adicionarCandidato = (
    textoBruto: string | undefined,
    destinoTokens: string[],
    opcoes?: { ignorarGenericas?: boolean; maxTokensCampo?: number; maxTotalComplemento?: number }
  ) => {
    const bruto = String(textoBruto || '').trim();
    if (!bruto) return;
    const brutoNorm = normalizarSemAcentos(bruto);
    if (!brutoNorm || brutoNorm === principalNorm) return;
    if (opcoes?.ignorarGenericas && REGEX_CATEGORIA_GENERICA_BUSCA.test(brutoNorm)) {
      return;
    }

    const tokens = bruto
      .replace(/[/\\>|,;()\-–—]+/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

    let adicionadosNesteCampo = 0;
    const maxCampo = opcoes?.maxTokensCampo ?? Infinity;
    const maxTotal = opcoes?.maxTotalComplemento ?? 4;

    for (const tok of tokens) {
      if (destinoTokens.length >= maxTotal || adicionadosNesteCampo >= maxCampo) break;
      const norm = normalizarSemAcentos(tok);
      if (!norm || STOPWORDS_CONTEXTO_BUSCA.has(norm)) continue;
      if (opcoes?.ignorarGenericas && REGEX_CATEGORIA_GENERICA_BUSCA.test(norm)) continue;
      if (tokenJaPresente(palavrasUsadas, norm)) continue;

      registrarTokenComSingular(palavrasUsadas, norm);
      destinoTokens.push(tok);
      adicionadosNesteCampo += 1;
    }
  };

  const tokensComplementares: string[] = [];

  // 2º: Grupo (sub_subcategoria)
  adicionarCandidato(contexto.grupoNome, tokensComplementares, { maxTotalComplemento: 4 });

  // 3º: Subcategoria
  adicionarCandidato(contexto.subcategoriaNome, tokensComplementares, { maxTotalComplemento: 4 });

  // 4º: Categoria (ignorando rótulos estruturais genéricos)
  adicionarCandidato(contexto.categoriaNome, tokensComplementares, {
    ignorarGenericas: true,
    maxTotalComplemento: 4
  });

  // Fallback legado quando não há campos individuais mas veio trilha/contextoCategoria
  if (
    !String(contexto.grupoNome || '').trim() &&
    !String(contexto.subcategoriaNome || '').trim() &&
    !String(contexto.categoriaNome || '').trim() &&
    contexto.contextoCategoria
  ) {
    adicionarCandidato(contexto.contextoCategoria, tokensComplementares, {
      ignorarGenericas: true,
      maxTotalComplemento: 4
    });
  }

  // 5º: Segmento / Especialidade da Loja (apenas quando compatível com o produto)
  const segmentoEhCompativel = produtoCombinaComSegmentoLoja(
    principalNorm,
    `${contexto.segmentoLoja || ''} ${contexto.especialidadeLoja || ''}`
  );
  if (segmentoEhCompativel) {
    const segmentoCurto = extrairRamoCurtoLoja(contexto.segmentoLoja);
    adicionarCandidato(segmentoCurto, tokensComplementares, {
      ignorarGenericas: true,
      maxTotalComplemento: 4
    });
    adicionarCandidato(contexto.especialidadeLoja, tokensComplementares, {
      ignorarGenericas: true,
      maxTokensCampo: 3,
      maxTotalComplemento: 4
    });
  }

  return tokensComplementares.join(' ').trim();
};

/**
 * Monta a query hierárquica completa mantendo o termo principal ancorado em 1º lugar:
 * `"${termoPrincipal}" <grupo> <subcategoria> <categoria> <segmento/especialidade>`
 */
export const montarQueryHierarquicaFotos = (
  termoPrincipal: string,
  contexto?: ContextoHierarquicoBuscaFotos,
  _opcoes?: { ancorarEntreAspas?: boolean }
): string => {
  const termoLimpo = limparTermoPrincipalSemAspas(termoPrincipal);
  if (!termoLimpo) return '';

  const complemento = montarContextoHierarquicoBusca(termoLimpo, contexto);
  const combinada = complemento ? `${termoLimpo} ${complemento}`.trim() : termoLimpo;
  return sanitizarQuerySerperFree(combinada, 90);
};

/**
 * Identifica se o nicho da loja ou contexto do produto exige SafeSearch desativado (`safe: "off"`).
 */
export const ehRamoAtividadeAdulto = (ramoAtividade?: string, contextoExtra?: string): boolean => {
  const combinado = normalizarSemAcentos(`${ramoAtividade || ''} ${contextoExtra || ''}`);
  if (!combinado) return false;
  return /\b(sex\s*shop|sexshop|erotic[oa]s?|intim[oa]s?|adult[oa]s?|sensua(?:l|is)|bem[\s-]*estar\s+intimo|vibrador(?:es)?|dildo|masturbador|plug\s+anal)\b/i.test(
    combinado
  );
};

/**
 * Higieniza o termo do produto e concatena contexto taxonômico (Grupo -> Subcategoria -> Categoria)
 * e Segmento / Especialidade da Loja mantendo o termo principal ancorado em 1º lugar.
 */
export const montarQueryEnriquecidaComRamo = (
  termo: string,
  ramoAtividade?: string,
  contextoOuCategoria?: string | ContextoHierarquicoBuscaFotos
): string => {
  const contexto: ContextoHierarquicoBuscaFotos =
    typeof contextoOuCategoria === 'string' || contextoOuCategoria === undefined
      ? {
          segmentoLoja: ramoAtividade,
          contextoCategoria: contextoOuCategoria
        }
      : {
          ...contextoOuCategoria,
          segmentoLoja: contextoOuCategoria.segmentoLoja ?? ramoAtividade
        };

  return montarQueryHierarquicaFotos(termo, contexto, { ancorarEntreAspas: false });
};

const REGEX_UTENSILIO_OU_ECOMMERCE_SERVICO =
  /(?:\bkit\b|\bpe[cç]as\b|\bconjunto\s+pentes?\b|\bpentes?\b|\braquete\b|\bavon\b|\bfrasco\b|\bembalagem\b|\bcompre\b|\bcomprar\b|\b\d+\s*(?:ml|g|kg|un)\b|\bescova\s+(?:rotativa|secadora|alisadora|modeladora|el[eé]trica|t[eé]rmica)\b|mercadolivre|shopee|amazon|magalu|americanas|casasbahia|belezanaweb|epocacosmeticos|sephora|boticario|natura)/i;

const REGEX_SINAL_PRESTACAO_SERVICO =
  /(?:\bsal[aã]o\b|\bcabeleireir|\bcabelo|\bresultado\b|antes\s+e\s+depois|\bprocedimento\b|\batendimento\b|\bpenteado|\best[eé]tica|\bstudio\b|\bcl[ií]nica\b|\bprofissional\b|\btratamento\b|\bspa\b|\bmanicure\b|\bpedicure\b|\bsobrancelha|\bbarbearia\b)/i;

/**
 * Ranqueia e filtra resultados de imagem para serviços:
 * rebaixa ou remove anúncios de kits, utensílios, embalagens e marketplaces físicos,
 * priorizando fotos reais de atendimento, procedimento e resultado em clientes.
 */
export const ranquearEFiltrarFotosParaServico = <
  T extends { titulo?: string; fonte?: string; urlOriginal?: string; url?: string }
>(
  fotos: T[]
): T[] => {
  if (!Array.isArray(fotos) || fotos.length === 0) return [];

  const prioritarias: T[] = [];
  const neutras: T[] = [];
  const penalizadas: T[] = [];

  for (const foto of fotos) {
    const textoAnalise = [foto.titulo, foto.fonte, foto.urlOriginal, foto.url]
      .filter(Boolean)
      .join(' ');
    const ehEcommerceOuUtensilio = REGEX_UTENSILIO_OU_ECOMMERCE_SERVICO.test(textoAnalise);
    if (ehEcommerceOuUtensilio) {
      penalizadas.push(foto);
    } else if (REGEX_SINAL_PRESTACAO_SERVICO.test(textoAnalise)) {
      prioritarias.push(foto);
    } else {
      neutras.push(foto);
    }
  }

  const aprovadas = [...prioritarias, ...neutras];
  if (aprovadas.length >= 6) {
    return aprovadas;
  }
  return [...aprovadas, ...penalizadas];
};

/**
 * Monta query hierárquica para serviços mantendo o nome do procedimento ancorado em 1º lugar,
 * seguido de Grupo, Subcategoria, Categoria (não genérica) e Segmento/Especialidade da Loja.
 */
export const montarQueryFotoServico = (
  termo: string,
  ramoAtividade?: string,
  especialidadeLoja?: string,
  contextoOuCategoria?: string | ContextoHierarquicoBuscaFotos
): string => {
  const contexto: ContextoHierarquicoBuscaFotos =
    typeof contextoOuCategoria === 'string' || contextoOuCategoria === undefined
      ? {
          segmentoLoja: ramoAtividade,
          especialidadeLoja,
          contextoCategoria: contextoOuCategoria
        }
      : {
          ...contextoOuCategoria,
          segmentoLoja: contextoOuCategoria.segmentoLoja ?? ramoAtividade,
          especialidadeLoja: contextoOuCategoria.especialidadeLoja ?? especialidadeLoja
        };

  return montarQueryHierarquicaFotos(termo, contexto, { ancorarEntreAspas: false });
};

/**
 * Normaliza apenas espaços redundantes preservando integralmente o nome do produto/serviço,
 * incluindo primeira palavra, códigos no título, hífens de palavras compostas e acentos.
 */
export const limparTermoParaBuscaGoogle = (termo: string): string => {
  if (!termo) return '';
  return String(termo)
    .split(/\s*[|•–—]\s*/)[0]
    .replace(
      /\s+-\s+(?:com\s+(?:o\s+)?menor\s+pre[cç]o|menor\s+pre[cç]o|melhor\s+pre[cç]o|oferta|promo|envio|pronta|frete\s+gr[aá]tis|desconto).*$/i,
      ''
    )
    .replace(
      /\b(?:com\s+(?:o\s+)?menor\s+pre[cç]o|com\s+(?:o\s+)?melhor\s+pre[cç]o|menor\s+pre[cç]o|melhor\s+pre[cç]o|pre[cç]o\s+baixo|mais\s+barato|frete\s+gr[aá]tis|envio\s+imediato|pronta\s+entrega|compre\s+online)\b/gi,
      ' '
    )
    .replace(/\b(?:oferta|promo[cç][aã]o|promocional|barato|desconto|liquida[cç][aã]o)\b/gi, ' ')
    .replace(/\s+[-–—/|,;:]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Extrai uma query enxuta (3 a 5 palavras principais) a partir do nome ou descrição.
 * Elimina stop words e termos secundários para acelerar o scraping e indexação do Google Imagens.
 */
export const extrairTermoEnxutoBusca = (termo: string, maxPalavras = 4): string => {
  const limpo = limparTermoParaBuscaGoogle(termo);
  if (!limpo) return '';

  const palavras = limpo.split(/\s+/).filter(Boolean);
  if (palavras.length <= maxPalavras) return limpo;

  const stopWords = new Set([
    'de', 'do', 'da', 'dos', 'das', 'para', 'com', 'sem', 'em', 'no', 'na', 'nos', 'nas',
    'por', 'pelo', 'pela', 'um', 'uma', 'uns', 'umas', 'o', 'a', 'os', 'as', 'e', 'ou'
  ]);

  const filtradas: string[] = [];
  for (const p of palavras) {
    if (!stopWords.has(p.toLowerCase())) {
      filtradas.push(p);
      if (filtradas.length >= maxPalavras) break;
    }
  }

  return (filtradas.length > 0 ? filtradas : palavras.slice(0, maxPalavras)).join(' ');
};

/**
 * Extrai o termo principal limpo do produto para o Radar de Preços (SerpApi Shopping / Search),
 * removendo adjetivos promocionais ou especificações técnicas excessivas (ex: "Alta Velocidade 600mm/s",
 * "Envio Imediato", "Nota Fiscal", "Bivolt") que restringem a quantidade de lojas retornadas.
 */
/**
 * Extrai códigos alfanuméricos de modelo / part-number (ex: MB16AHVE, HMG00234PT, SE2726H, A1M, K2),
 * ignorando unidades técnicas (144Hz, 1ms, 500mm, 15.6, 3D, 4K).
 */
export const extrairPartNumbersProduto = (termo: string): string[] => {
  if (!termo) return [];
  const limpo = termo
    .replace(/[""''"`,;()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokens = limpo.split(/\s+/).filter(Boolean);
  const regexUnidadeOuGenerico = /^(?:\d+(?:[.,]\d+)?(?:hz|khz|mhz|ms|mm|cm|m|kg|g|gr|mg|ml|l|lt|lts|gb|tb|mb|w|v|rpm|fps|mah|pol|un|unid|caps|h)?|3d|2d|4k|8k|2k|fhd|wqhd|uhd|qhd|hdr10?|usb\d*|hdmi\d*|type-?c|110v|220v|127v|q\d+|b\d+|c\d+|d\d+|e\d+|fps\d+|spf\d+|ph\d+)$/i;

  const partNumbers: string[] = [];
  for (const tok of tokens) {
    const semTraco = tok.replace(/^[-–—]+|[-–—]+$/g, '');
    if (!semTraco || semTraco.length < 2) continue;
    if (regexUnidadeOuGenerico.test(semTraco)) continue;
    // Exige mistura de letras e dígitos (ex: MB16AHVE, HMG00234PT, SE2726H, K2, A1M, PF002-M-BRA)
    if (/[a-z]/i.test(semTraco) && /\d/.test(semTraco)) {
      partNumbers.push(semTraco);
    }
  }
  return Array.from(new Set(partNumbers));
};

export const extrairTermoPrincipalProduto = (termo: string): string => {
  const base = limparTermoParaBuscaGoogle(termo)
    .replace(/[""''"`,;()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return '';

  const partNumbers = extrairPartNumbersProduto(termo);

  const semRuido = base
    .replace(/\b(?:full\s*hd|fhd|wqhd|qhd|uhd|hdr\d*|ips|va|tn|oled|amoled|hdmi|usb|type\s*c|displayport|filtro\s+blue\s+light|blue\s+light|anti\s*reflexo|antireflexo|adaptive\s+sync|freesync|g\s*sync|mprt|conforto\s+visual|auto\s+nivelamento|silencios[oa]|velocidade\s+de\s+at[eé]|alta\s+velocidade|velocidade\s+m[aá]xima|envio\s+imediato|pronta\s+entrega|com\s+nota\s+fiscal|nota\s+fiscal|nf-?e?|garantia\s+oficial|100%\s+original|original\s+lacrad[oa]|lacrad[oa]|promo[cç][aã]o|oferta|super\s+r[aá]pid[oa]|bivolt|110v\s*\/?\s*220v|220v\s*\/?\s*110v|ultrawide|widescreen|gamer|curvo|port[aá]til)\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:mm\/s|mm\/s²|rpm|hz|khz|mhz|ms|w\s*rms|pol|polegadas)\b/gi, ' ')
    .replace(/\b\d{1,2}(?:[.,]\d{1,2})\b/g, ' ') // polegadas como 15.6 ou 23.8
    .replace(/\b\d{2,4}\s*[xX×]\s*\d{2,4}(?:\s*[xX×]\s*\d{2,4})?\s*(?:mm|cm)?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const palavrasBase = (semRuido || base).split(/\s+/).filter(Boolean);
  const nucleo = palavrasBase.slice(0, 5);

  // Garante que o part-number principal (ex: MB16AHVE, HMG00234PT, SE2726H) nunca seja cortado
  if (partNumbers.length > 0) {
    const pnPrincipal = partNumbers[partNumbers.length - 1];
    const jaTemPn = nucleo.some(p => p.toLowerCase() === pnPrincipal.toLowerCase());
    if (!jaTemPn) {
      nucleo.push(pnPrincipal);
    }
  }

  return nucleo.join(' ').trim();
};

/**
 * Extrai uma query curta de modelo contendo apenas Categoria/Tipo + Marca + Código do Modelo
 * (ex: "Monitor Dell C2423H" ou "Monitor Aoc 22b3hmf") para busca dupla no Serper.
 */
export const extrairQueryCurtaModelo = (termo: string): string => {
  const principal = extrairTermoPrincipalProduto(termo);
  if (!principal) return '';

  const partNumbers = extrairPartNumbersProduto(termo);
  const pnPrincipal = partNumbers.length > 0 ? partNumbers[partNumbers.length - 1] : '';

  const stopwords = new Set([
    'de', 'do', 'da', 'dos', 'das', 'para', 'com', 'sem', 'em', 'no', 'na',
    'um', 'uma', 'o', 'a', 'os', 'as', 'e', 'ou', 'preto', 'branco', 'prata', 'cinza'
  ]);

  const tokensSemPn = principal
    .split(/\s+/)
    .filter(
      (tok) =>
        tok.length >= 2 &&
        !stopwords.has(tok.toLowerCase()) &&
        (!pnPrincipal || tok.toLowerCase() !== pnPrincipal.toLowerCase())
    );

  const prefixo = tokensSemPn.slice(0, 2);
  if (pnPrincipal) {
    return [...prefixo, pnPrincipal].join(' ').trim();
  }
  return tokensSemPn.slice(0, 3).join(' ').trim();
};

/**
 * Formata os itens brutos retornados pela SerpApi em FotoResultadoSerpApi.
 * Filtra PDFs/Scribd/logos genéricas, prioriza imagens de produto em boa resolução e evita duplicatas.
 */
export const formatarResultadosSerpApi = (
  imagesResults: any[],
  queryTratada: string,
  num: number = 20
): FotoResultadoSerpApi[] => {
  const fotosPrioritarias: FotoResultadoSerpApi[] = [];
  const fotosSecundarias: FotoResultadoSerpApi[] = [];
  const fotosReserva: FotoResultadoSerpApi[] = [];
  const urlsVistas = new Set<string>();

  const dominiosBloqueados = [
    'scribd.com',
    'slideshare.net',
    'issuu.com',
    'calameo.com',
    'academia.edu',
    'researchgate.net',
    'docplayer',
    'dreamstime.com',
    'depositphotos.com',
    '123rf.com',
    'alamy.com',
    'shutterstock.com',
    'istockphoto.com'
  ];

  for (let idx = 0; idx < imagesResults.length; idx++) {
    const item = imagesResults[idx];
    if (!item) continue;

    // Em Serper/SerpApi Google Images, recupera a URL direta da imagem em alta resolução
    const originalUrl =
      item.url ||
      item.imageUrl ||
      item.urlOriginal ||
      item.original ||
      item.original_image?.link ||
      item.thumbnail ||
      '';

    const thumbnailUrl =
      item.urlThumbnail ||
      item.thumbnailUrl ||
      item.thumbnail ||
      item.url ||
      item.imageUrl ||
      item.original ||
      '';

    if (!originalUrl || !originalUrl.startsWith('http')) continue;
    if (urlsVistas.has(originalUrl)) continue;

    const largura = typeof item.largura === 'number'
      ? item.largura
      : typeof item.width === 'number'
      ? item.width
      : typeof item.imageWidth === 'number'
      ? item.imageWidth
      : typeof item.original_width === 'number'
      ? item.original_width
      : undefined;

    const altura = typeof item.altura === 'number'
      ? item.altura
      : typeof item.height === 'number'
      ? item.height
      : typeof item.imageHeight === 'number'
      ? item.imageHeight
      : typeof item.original_height === 'number'
      ? item.original_height
      : undefined;

    const fonteLower = (item.fonte || item.source || item.domain || '').toLowerCase();
    const linkLower = `${originalUrl} ${item.link || ''} ${item.original || ''}`.toLowerCase();
    const tituloLower = (item.titulo || item.title || '').toLowerCase();

    if (
      tituloLower.includes('meme') ||
      tituloLower.includes('viral') ||
      tituloLower.includes('animal mais feio') ||
      dominiosBloqueados.some(d => linkLower.includes(d) || fonteLower.includes(d)) ||
      linkLower.includes('.pdf') ||
      linkLower.includes('.svg') ||
      linkLower.includes('favicon') ||
      linkLower.includes('placeholder') ||
      linkLower.includes('watermark') ||
      /[/._-](logo|icon|brand)[/._-]/i.test(linkLower) ||
      tituloLower.startsWith('logo ')
    ) {
      continue;
    }

    const fotoObj: FotoResultadoSerpApi = {
      urlOriginal: originalUrl,
      urlThumbnail: thumbnailUrl,
      titulo: item.titulo || item.title || queryTratada,
      fonte: item.fonte || item.source || item.domain || 'Google Imagens',
      posicao: item.posicao || item.position || idx + 1,
      largura,
      altura
    };

    const ehResolucaoBaixa = Boolean(largura && largura < 200 && altura && altura < 200);
    const fontesNaoComerciais = ['tiktok', 'giphy', 'tenor'];
    const ehFonteReserva = fontesNaoComerciais.some(f => fonteLower.includes(f) || linkLower.includes(f));

    urlsVistas.add(originalUrl);

    if (ehResolucaoBaixa || ehFonteReserva) {
      fotosReserva.push(fotoObj);
    } else {
      const proporcaoProduto =
        largura && altura
          ? Math.max(largura / Math.max(altura, 1), altura / Math.max(largura, 1))
          : 1;
      const boaResolucao = Boolean(largura && altura && largura >= 400 && altura >= 400 && proporcaoProduto <= 2.2);
      if (boaResolucao) {
        fotosPrioritarias.push(fotoObj);
      } else {
        fotosSecundarias.push(fotoObj);
      }
    }
  }

  const fotosFormatadas = [...fotosPrioritarias, ...fotosSecundarias].slice(0, num);

  // Garante no mínimo 8 fotos disponíveis quando houver reservas válidas
  if (fotosFormatadas.length < 8 && fotosReserva.length > 0) {
    for (const res of fotosReserva) {
      if (fotosFormatadas.length >= num) break;
      fotosFormatadas.push(res);
    }
  }

  return fotosFormatadas;
};

/**
 * Obtém a chave do Serper.dev configurada exclusivamente na loja (lojas.serper_api_key)
 */
export const obterSerpApiKey = (loja?: Loja | null): string => {
  const direta = (loja?.serper_api_key || '').trim();
  if (direta) return direta;
  const iaObj = (loja?.configuracoes_extras as any)?.ia;
  return String(iaObj?.serper_api_key || iaObj?.serpapi_key || '').trim();
};

const invocarSerperViaEdge = async (params: {
  q: string;
  engine: 'google_images' | 'google_shopping' | 'google';
  num?: number;
  lojaId?: string;
  apiKey?: string;
  termoPrincipal?: string;
  grupo?: string;
  subcategoria?: string;
  categoria?: string;
  especialidade?: string;
  tipoItem?: 'produto' | 'servico';
  ramoAtividade?: string;
  safe?: 'off' | 'active';
  ancorarAspas?: boolean;
  timeoutMs?: number;
}): Promise<any> => {
  const timeoutMs = params.timeoutMs ?? 12000;
  const invocacao = supabase.functions.invoke('buscar-fotos-serpapi', {
    body: {
      q: params.q,
      engine: params.engine,
      num: params.num ?? 20,
      ...(params.lojaId ? { loja_id: params.lojaId } : {}),
      ...(params.apiKey ? { serpApiKey: params.apiKey, api_key: params.apiKey } : {}),
      ...(params.termoPrincipal ? { termo_principal: params.termoPrincipal } : {}),
      ...(params.grupo ? { grupo: params.grupo } : {}),
      ...(params.subcategoria ? { subcategoria: params.subcategoria } : {}),
      ...(params.categoria ? { categoria: params.categoria } : {}),
      ...(params.especialidade ? { especialidade: params.especialidade } : {}),
      ...(params.tipoItem ? { tipo_item: params.tipoItem } : {}),
      ...(params.ramoAtividade ? { ramo_atividade: params.ramoAtividade } : {}),
      ...(params.safe ? { safe: params.safe } : {}),
      ...(params.ancorarAspas !== undefined ? { ancorar_aspas: params.ancorarAspas } : {}),
    },
  });

  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(
      () => reject(new Error('Tempo limite de consulta na web esgotado.')),
      timeoutMs
    );
  });

  let edgeData: any;
  let edgeError: any;
  try {
    const res = await Promise.race([invocacao, timeoutPromise]);
    edgeData = res?.data;
    edgeError = res?.error;
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  }

  if (edgeError) {
    let errorMsg = (edgeError as any)?.message ? String((edgeError as any).message).trim() : '';
    let isAuth = false;
    let isQuota = false;
    try {
      if ((edgeError as any)?.context?.json) {
        const bodyJson = await (edgeError as any).context.json();
        if (bodyJson?.error) errorMsg = String(bodyJson.error);
        else if (bodyJson?.message) errorMsg = String(bodyJson.message);
        if (bodyJson?.error_type === 'auth') isAuth = true;
        if (bodyJson?.error_type === 'quota') isQuota = true;
      } else if ((edgeError as any)?.context?.text) {
        const txtErr = await (edgeError as any).context.text();
        if (txtErr && !txtErr.trim().startsWith('<')) {
          errorMsg = txtErr.trim().slice(0, 220);
        }
      }
    } catch {
      // contexto já consumido
    }

    errorMsg = errorMsg
      ? traduzirErroSerperPtBr(errorMsg)
      : 'Não foi possível consultar o serviço de busca na web. Tente novamente.';

    const status = (edgeError as any)?.context?.status;
    if (status === 401 || status === 403 || isAuth || errorMsg.toLowerCase().includes('chave')) {
      throw new SerpApiAuthError(errorMsg);
    }
    if (status === 429 || isQuota || errorMsg.toLowerCase().includes('cota') || errorMsg.toLowerCase().includes('quota')) {
      throw new SerpApiQuotaError(errorMsg);
    }
    throw new Error(errorMsg);
  }

  if (edgeData) {
    if (edgeData.error_type === 'quota' || edgeData.status === 429) {
      throw new SerpApiQuotaError(edgeData.error || 'Limite de cota de pesquisas gratuitas do Serper.dev atingido.');
    }
    if (edgeData.error_type === 'auth' || edgeData.status === 401 || edgeData.status === 403) {
      throw new SerpApiAuthError(edgeData.error || 'Chave do Serper.dev inválida ou expirada.');
    }
    if (edgeData.error) {
      throw new Error(
        typeof edgeData.error === 'string'
          ? traduzirErroSerperPtBr(edgeData.error)
          : 'Erro ao consultar o serviço de busca na web.'
      );
    }
  }

  return edgeData || {};
};

/**
 * Obtém a chave do Serper.dev de forma assíncrona consultando exclusivamente
 * a coluna `serper_api_key` da tabela `lojas` para a loja informada.
 */
export const obterOuBuscarSerpApiKey = async (loja?: Loja | null): Promise<string> => {
  const chaveSincrona = obterSerpApiKey(loja);
  if (chaveSincrona) return chaveSincrona;

  if (loja?.id) {
    try {
      logSerp('Consultando lojas.serper_api_key no Supabase:', loja.id);
      const { data, error } = await supabase
        .from('lojas')
        .select('serper_api_key')
        .eq('id', loja.id)
        .maybeSingle();

      if (!error && data?.serper_api_key && typeof data.serper_api_key === 'string') {
        const limpa = data.serper_api_key.trim();
        if (limpa) {
          logSerpSucesso('Chave Serper.dev obtida de lojas.serper_api_key!');
          return limpa;
        }
      }
    } catch (e: any) {
      logSerpAviso('Erro ao buscar lojas.serper_api_key no Supabase:', e.message);
    }
  }

  return '';
};

/**
 * Salva a chave do Serper.dev exclusivamente na coluna `lojas.serper_api_key` da loja.
 */
export const salvarSerpApiKey = async (
  chave: string,
  lojaId?: string,
  lojaAtual?: Loja | null,
  apenasLocalStorage = false
): Promise<void> => {
  const chaveLimpa = chave.trim();
  logSerp('Salvando chave Serper.dev em lojas.serper_api_key...', {
    lojaId,
    chaveMascarada: chaveLimpa ? `${chaveLimpa.slice(0, 4)}...${chaveLimpa.slice(-4)}` : '(vazia)'
  });

  // Limpa qualquer resquício legado no armazenamento local
  try {
    localStorage.removeItem('hubi_serpapi_key');
    localStorage.removeItem(STORAGE_KEY_SERPAPI_KEY);
  } catch {}

  if (apenasLocalStorage) return;

  // Persistir no Supabase com isolamento multi-tenant exclusivamente em lojas.serper_api_key
  if (lojaId) {
    const extrasAtual = (lojaAtual?.configuracoes_extras || {}) as any;
    const iaAtual = { ...(extrasAtual.ia || {}) };
    delete iaAtual.serpapi_key;
    const novosExtras = {
      ...extrasAtual,
      ia: {
        ...iaAtual,
        serper_api_key: chaveLimpa || undefined
      }
    };

    const { error } = await supabase
      .from('lojas')
      .update({
        serper_api_key: chaveLimpa || null,
        configuracoes_extras: novosExtras
      })
      .eq('id', lojaId);

    if (error) {
      logSerpErro('Erro ao persistir chave Serper.dev em lojas.serper_api_key:', error);
      throw new Error(`Não foi possível salvar a chave no banco: ${error.message}`);
    }
    logSerpSucesso('Chave Serper.dev persistida em lojas.serper_api_key com sucesso.');
  }
};

/**
 * Testa a conexão com o Serper.dev utilizando a chave fornecida
 */
export const testarConexaoSerpApi = async (
  apiKey: string
): Promise<{
  sucesso: boolean;
  mensagem: string;
  plano?: string;
  buscasRestantes?: number;
}> => {
  const chaveLimpa = apiKey.trim();
  const chaveMascarada = chaveLimpa.length > 8
    ? `${chaveLimpa.slice(0, 4)}...${chaveLimpa.slice(-4)}`
    : '***';

  logSerp('🔑 Iniciando teste de conexão com o Serper.dev...', { chave: chaveMascarada });

  if (!chaveLimpa) {
    logSerpErro('Chave de API não informada para o teste.');
    return { sucesso: false, mensagem: 'Informe a sua chave API do Serper.dev para testar.' };
  }

  // Validação exclusiva via Supabase Edge Function (buscar-fotos-serpapi)
  try {
    logSerp('📡 Supabase Edge Function Serper.dev (buscar-fotos-serpapi)...');
    const { data: edgeData, error: edgeError } = await supabase.functions.invoke('buscar-fotos-serpapi', {
      body: { q: 'teste', api_key: chaveLimpa, num: 1 }
    });

    if (!edgeError && edgeData && (Array.isArray(edgeData.results) || Array.isArray(edgeData.images))) {
      logSerpSucesso('Conexão testada com sucesso via Edge Function Serper.dev!', edgeData);
      return {
        sucesso: true,
        mensagem: 'Conexão estabelecida com sucesso com o Serper.dev!',
        plano: 'Plano Gratuito (2.500 buscas)',
        buscasRestantes: 2500
      };
    }
    if (edgeError) {
      let msg = 'Chave do Serper.dev inválida ou expirada.';
      let isQuota = false;
      try {
        const body = await (edgeError as any)?.context?.json?.();
        if (body?.error) msg = body.error;
        if (body?.error_type === 'quota') isQuota = true;
      } catch {}
      const status = (edgeError as any)?.context?.status;
      if (status === 429 || isQuota) {
        return { sucesso: false, mensagem: 'Limite de cota gratuita do Serper.dev atingido.' };
      }
      if (status === 401 || status === 403 || msg.toLowerCase().includes('chave') || msg.toLowerCase().includes('invalid')) {
        return { sucesso: false, mensagem: msg };
      }
      return { sucesso: false, mensagem: traduzirErroSerperPtBr(msg) };
    }
  } catch (e: any) {
    logSerpAviso('Exceção ao testar Edge Function Serper.dev:', e.message);
  }

  return {
    sucesso: false,
    mensagem: 'Não foi possível validar a chave do Serper.dev. Confira se a chave foi copiada corretamente em https://serper.dev/api-key.'
  };
};

// Cache em Memória e sessionStorage para respostas instantâneas (0ms) e economia de cota
const cacheSerpMemoria = new Map<string, { timestamp: number; fotos: FotoResultadoSerpApi[] }>();

export const obterCacheSerp = (termo: string): FotoResultadoSerpApi[] | null => {
  const chave = `hubi_serp_cache_v23_${termo.toLowerCase().trim()}`;
  const emMemoria = cacheSerpMemoria.get(chave);
  if (emMemoria && Date.now() - emMemoria.timestamp < 1000 * 60 * 60 * 6) {
    return emMemoria.fotos;
  }
  try {
    const salvo = sessionStorage.getItem(chave);
    if (salvo) {
      const item = JSON.parse(salvo);
      if (Date.now() - item.timestamp < 1000 * 60 * 60 * 6) {
        cacheSerpMemoria.set(chave, item);
        return item.fotos;
      }
    }
  } catch {}
  return null;
};

export const salvarCacheSerp = (termo: string, fotos: FotoResultadoSerpApi[]) => {
  if (!fotos || fotos.length === 0) return;
  const chave = `hubi_serp_cache_v23_${termo.toLowerCase().trim()}`;
  const item = { timestamp: Date.now(), fotos };
  cacheSerpMemoria.set(chave, item);
  try {
    sessionStorage.setItem(chave, JSON.stringify(item));
  } catch {}
};

/**
 * Simplifica títulos longos de opções de IA em termos concisos (3-4 palavras)
 * para busca instantânea de miniaturas no Google Imagens (< 500ms)
 */
export const simplificarTermoParaMiniatura = (termo: string): string => {
  const limpo = limparTermoParaBuscaGoogle(termo);
  if (!limpo) return '';
  const stopwords = new Set(['com', 'de', 'do', 'da', 'dos', 'das', 'para', 'em', 'um', 'uma', 'e', 'o', 'a', 'os', 'as', 'tipo', 'versao', 'versão']);
  const palavras = limpo.split(' ').filter(p => !stopwords.has(p.toLowerCase()));
  return palavras.slice(0, 4).join(' ');
};

/**
 * Busca rápida de uma única miniatura leve para exibição nas opções do Modal de Dúvida da IA
 */
export const buscarMiniaturaProduto = async (
  termo: string,
  loja?: any,
  timeoutMs: number = 30000
): Promise<string | null> => {
  if (!termo || !termo.trim()) return null;

  const ramoLoja = String(
    loja?.configuracoes_extras?.perfil_negocio?.segmento || loja?.segmento || ''
  ).trim();
  const queryFinal = montarQueryEnriquecidaComRamo(termo, ramoLoja);
  if (!queryFinal) return null;

  const safeOff = ehRamoAtividadeAdulto(ramoLoja, queryFinal);
  const chaveCache = safeOff ? `${queryFinal}|safe_off` : queryFinal;

  // 1. Tenta obter do cache instantâneo (0ms)
  const emCache = obterCacheSerp(chaveCache);
  if (emCache && emCache.length > 0) {
    return emCache[0].urlThumbnail || null;
  }

  // 2. Chave SerpApi
  let serpApiKey = obterSerpApiKey(loja);
  if (!serpApiKey && loja?.id) {
    try {
      serpApiKey = await obterOuBuscarSerpApiKey(loja);
    } catch {}
  }

  if (serpApiKey || loja?.id) {
    try {
      const buscaPromise = buscarFotosGoogleImagesSerpApi(termo, serpApiKey, {
        lojaId: loja?.id,
        numResultados: 2,
        ramoAtividade: ramoLoja || undefined
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Timeout miniatura')), timeoutMs)
      );

      const fotos = await Promise.race([buscaPromise, timeoutPromise]);
      if (fotos && fotos.length > 0) {
        // Retorna estritamente a miniatura comprimida do Google CDN (15-20KB), nunca imagem original pesada
        return fotos[0].urlThumbnail || null;
      }
    } catch {
      // Timeout gracioso para não travar o modal
    }
  }

  return null;
};

/**
 * Executa a busca de fotos no Google Images via SerpApi
 */
export const buscarFotosGoogleImagesSerpApi = async (
  termo: string,
  apiKey: string,
  opcoes?: {
    lojaId?: string;
    numResultados?: number;
    ramoAtividade?: string;
    tipoItem?: 'produto' | 'servico';
    especialidadeLoja?: string;
    contextoCategoria?: string;
    grupoNome?: string;
    subcategoriaNome?: string;
    categoriaNome?: string;
    ignorarCache?: boolean;
    desativarAspas?: boolean;
  }
): Promise<FotoResultadoSerpApi[]> => {
  let chaveLimpa = (apiKey || '').trim();
  const lojaId = opcoes?.lojaId;
  const ramoAtividade = opcoes?.ramoAtividade;
  const tipoItem = opcoes?.tipoItem === 'servico' ? 'servico' : 'produto';

  // Se não foi passada diretamente, consulta exclusivamente lojas.serper_api_key
  if (!chaveLimpa && lojaId) {
    chaveLimpa = await obterOuBuscarSerpApiKey({ id: lojaId } as Loja);
  }

  const chaveMascarada = chaveLimpa.length > 8
    ? `${chaveLimpa.slice(0, 4)}...${chaveLimpa.slice(-4)}`
    : chaveLimpa ? '***' : '(ausente)';

  const contextoHierarquico: ContextoHierarquicoBuscaFotos = {
    grupoNome: opcoes?.grupoNome,
    subcategoriaNome: opcoes?.subcategoriaNome,
    categoriaNome: opcoes?.categoriaNome,
    segmentoLoja: ramoAtividade,
    especialidadeLoja: opcoes?.especialidadeLoja,
    contextoCategoria: opcoes?.contextoCategoria
  };

  const querySemAspas = sanitizarQuerySerperFree(
    montarQueryHierarquicaFotos(termo, contextoHierarquico, {
      ancorarEntreAspas: false
    }),
    90
  );
  const queryFinal = querySemAspas;

  const ramoCurto = extrairRamoCurtoLoja(ramoAtividade);
  const safeOff = ehRamoAtividadeAdulto(ramoAtividade, queryFinal);
  const prefixoTipoCache = tipoItem === 'servico' ? '|servico' : '';
  const chaveCache = `${queryFinal}${safeOff ? '|safe_off' : ''}${prefixoTipoCache}`;
  const num = Math.min(opcoes?.numResultados || 30, 30);

  if (!chaveLimpa && !lojaId) {
    logSerpErro('Chave do Serper.dev não configurada para esta loja (lojas.serper_api_key).');
    throw new SerpApiAuthError(
      'Chave do Serper.dev não configurada. Cadastre sua chave gratuita (2.500 consultas grátis) nas Configurações da Loja.'
    );
  }

  // 1. Verificação instantânea no Cache Local (Memória + sessionStorage)
  if (!opcoes?.ignorarCache) {
    const fotosEmCache = obterCacheSerp(chaveCache);
    if (fotosEmCache && fotosEmCache.length > 0) {
      logSerpSucesso(`⚡ [CACHE INSTANTÂNEO] Recuperadas ${fotosEmCache.length} fotos em 0ms para "${queryFinal}"`);
      return fotosEmCache;
    }
  }

  logSerp(`🔍 Iniciando busca de fotos Google Images no Serper.dev...`, {
    termoOriginal: termo,
    termoPesquisa: queryFinal,
    ramoAtividade: ramoCurto || 'N/A',
    safeSearch: safeOff ? 'off' : 'default',
    chave: chaveMascarada,
    lojaId: lojaId || 'N/A',
    quantidadeDesejada: num
  });

  if (!queryFinal) {
    logSerpAviso('Termo de busca vazio após sanitização.');
    return [];
  }

  const termoLimpoParaEdge = sanitizarQuerySerperFree(termo, 80);
  const params = new URLSearchParams({
    engine: 'google_images',
    q: queryFinal,
    hl: 'pt',
    gl: 'br',
    api_key: chaveLimpa,
    num: String(num),
    ancorar_aspas: 'false'
  });
  if (termoLimpoParaEdge) params.set('termo_principal', termoLimpoParaEdge);
  if (opcoes?.grupoNome) params.set('grupo', opcoes.grupoNome);
  if (opcoes?.subcategoriaNome) params.set('subcategoria', opcoes.subcategoriaNome);
  if (opcoes?.categoriaNome) params.set('categoria', opcoes.categoriaNome);
  if (opcoes?.especialidadeLoja) params.set('especialidade', opcoes.especialidadeLoja);
  if (tipoItem === 'servico') {
    params.set('tipo_item', 'servico');
  } else if (ramoCurto) {
    params.set('ramo_atividade', ramoCurto);
  }
  params.set('safe', safeOff ? 'off' : 'active');

  // =========================================================================
  // MÉTODO 1: Proxy local de desenvolvimento (/api/buscar-fotos-serpapi)
  // =========================================================================
  if (import.meta.env.DEV && chaveLimpa) {
    try {
      logSerp('📡 [Método 1/2] Proxy local de desenvolvimento (/api/buscar-fotos-serpapi)...');
      const urlLocal = `/api/buscar-fotos-serpapi?${params.toString()}`;
      const ctrl = new AbortController();
      const timeoutId = setTimeout(() => ctrl.abort(), 30000);
      const response = await fetch(urlLocal, { signal: ctrl.signal });
      clearTimeout(timeoutId);

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const rawJson = await response.json();
        logSerp('📥 Resposta do proxy local:', rawJson);

        if (
          response.status === 429 ||
          rawJson.error?.toLowerCase?.().includes('searches limit') ||
          rawJson.error?.toLowerCase?.().includes('run out of searches') ||
          rawJson.error?.toLowerCase?.().includes('quota')
        ) {
          throw new SerpApiQuotaError();
        }

        if (
          response.status === 401 ||
          response.status === 403 ||
          rawJson.error?.toLowerCase?.().includes('invalid api key') ||
          rawJson.error?.toLowerCase?.().includes('unauthorized')
        ) {
          throw new SerpApiAuthError(rawJson.error || 'Chave do Serper.dev inválida ou expirada.');
        } else if (response.ok && (Array.isArray(rawJson.images_results) || Array.isArray(rawJson.results))) {
          const itens = rawJson.images_results || rawJson.results;
          const fotosBrutas = formatarResultadosSerpApi(itens, queryFinal, num);
          const fotos = tipoItem === 'servico' ? ranquearEFiltrarFotosParaServico(fotosBrutas) : fotosBrutas;
          if (fotos.length > 0) {
            logSerpSucesso(`Encontradas ${fotos.length} fotos via proxy local!`, fotos);
            salvarCacheSerp(chaveCache, fotos);
            return fotos;
          }

          // Fallback imediato sem aspas no proxy DEV antes de acionar Edge Function
          if (!opcoes?.desativarAspas && querySemAspas && querySemAspas.toLowerCase() !== queryFinal.toLowerCase()) {
            logSerpAviso(`[FALLBACK SEM ASPAS - DEV] "${queryFinal}" retornou 0 fotos. Tentando "${querySemAspas}"...`);
            const fotosSemAspas = await buscarFotosGoogleImagesSerpApi(termo, chaveLimpa, {
              ...opcoes,
              desativarAspas: true
            });
            if (fotosSemAspas.length > 0) {
              salvarCacheSerp(chaveCache, fotosSemAspas);
              return fotosSemAspas;
            }
          }
        }
      }
    } catch (e: any) {
      if (e instanceof SerpApiQuotaError || e instanceof SerpApiAuthError) {
        throw e;
      }
      logSerpAviso('Proxy local indisponível, recorrendo à Edge Function Supabase:', e.message);
    }
  }

  // =========================================================================
  // MÉTODO 2: Supabase Edge Function (buscar-fotos-serpapi no Deno Runtime / Serper.dev)
  // =========================================================================
  try {
    logSerp('📡 [Serper.dev] Consultando Edge Function buscar-fotos-serpapi...');

    const promessaEdge = (async (): Promise<FotoResultadoSerpApi[]> => {
      const edgeData = await invocarSerperViaEdge({
        q: queryFinal,
        engine: 'google_images',
        termoPrincipal: termoLimpoParaEdge || undefined,
        grupo: opcoes?.grupoNome || undefined,
        subcategoria: opcoes?.subcategoriaNome || undefined,
        categoria: opcoes?.categoriaNome || undefined,
        especialidade: opcoes?.especialidadeLoja || undefined,
        ancorarAspas: false,
        tipoItem,
        ramoAtividade: ramoCurto || ramoAtividade || undefined,
        safe: safeOff ? 'off' : 'active',
        apiKey: chaveLimpa || undefined,
        lojaId: lojaId || undefined,
        num,
        timeoutMs: 28000,
      });

      const listaResultados = edgeData?.results || edgeData?.images || [];
      if (Array.isArray(listaResultados) && listaResultados.length > 0) {
        const fotosBrutas = formatarResultadosSerpApi(listaResultados, queryFinal, num);
        return tipoItem === 'servico' ? ranquearEFiltrarFotosParaServico(fotosBrutas) : fotosBrutas;
      }
      return [];
    })();

    const timeoutGlobal = new Promise<FotoResultadoSerpApi[]>((_, reject) =>
      setTimeout(() => reject(new Error('Tempo limite de busca na web esgotado (30s)')), 30000)
    );

    const fotos = await Promise.race([promessaEdge, timeoutGlobal]);
    if (fotos && fotos.length > 0) {
      logSerpSucesso(`⚡ Encontradas ${fotos.length} fotos via Serper.dev!`, fotos);
      salvarCacheSerp(chaveCache, fotos);
      return fotos;
    }

    // Fallback Automático Enxuto: quando mesmo o servidor (com + sem aspas) não trouxe resultados e o termo era extenso (> 4 palavras)
    const termoBaseLimpo = limparTermoParaBuscaGoogle(termoLimpoParaEdge || termo);
    const palavrasTermoBase = termoBaseLimpo.split(/\s+/).filter(Boolean);
    const termoEnxuto = extrairTermoEnxutoBusca(termoBaseLimpo, 4);
    if (
      !opcoes?.desativarAspas &&
      palavrasTermoBase.length > 4 &&
      termoEnxuto &&
      termoEnxuto.toLowerCase() !== termoBaseLimpo.toLowerCase()
    ) {
      logSerpAviso(`[FALLBACK AUTOMÁTICO] Query longa "${queryFinal}" sem fotos. Buscando termo enxuto sem aspas: "${termoEnxuto}"...`);
      const fotosEnxutas = await buscarFotosGoogleImagesSerpApi(termoEnxuto, chaveLimpa, {
        ...opcoes,
        desativarAspas: true
      });
      if (fotosEnxutas && fotosEnxutas.length > 0) {
        salvarCacheSerp(chaveCache, fotosEnxutas);
        return fotosEnxutas;
      }
    }
  } catch (err: any) {
    if (err instanceof SerpApiQuotaError || err instanceof SerpApiAuthError) {
      throw err;
    }
    if (err?.message?.includes('Tempo limite')) {
      logSerpErro('Timeout de 30s atingido na busca Serper.dev:', err.message);
      throw err;
    }
    logSerpAviso('Erro ao consultar busca de fotos Serper.dev:', err?.message || err);
    throw err instanceof Error ? err : new Error(String(err || 'Erro ao buscar fotos na internet.'));
  }

  logSerpErro('Nenhum método conseguiu localizar fotos para o termo.');
  return [];
};

export interface ItemShoppingSerpApi {
  titulo: string;
  loja: string;
  preco: number;
  precoTexto: string;
  url: string;
  tipo: string;
  entrega?: string;
}

/**
 * Extrai a quantidade explícita de unidades de um título de pack/fardo/caixa
 * (ex.: "Pack 12 Latas 350ml" -> 12, "Fardo 12x350ml" -> 12, "c/ 15" -> 15).
 * Retorna null quando não houver quantidade explícita válida entre 2 e 60.
 */
export const extrairQuantidadeMultipack = (titulo: string): number | null => {
  const norm = (titulo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;

  const padroes: RegExp[] = [
    /\b(?:pack|multipack|fardo|fardinho|caixa|cx\.?|engradado|bandeja|cartela|kit|combo|lote)\s*(?:com|c\/|de)?\s*(\d{1,2})\b/i,
    /\b(\d{1,2})\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:ml|l|lt|lts|g|gr|kg)\b/i,
    /\bc\/\s*(\d{1,2})\s*(?:un|und|unid|unidades?|latas?|garrafas?|long\s*necks?|pets?)?\b/i,
    /\bcom\s+(\d{1,2})\s*(?:un|und|unid|unidades?|latas?|garrafas?|long\s*necks?|pets?)\b/i,
    /\b(\d{1,2})\s*(?:latas?|garrafas?|long\s*necks?|unid\.?|unidades)\b/i,
    /\b(\d{1,2})[\s-]*pack\b/i,
  ];

  for (const regex of padroes) {
    const match = norm.match(regex);
    if (match?.[1]) {
      const qtd = Number(match[1]);
      if (Number.isInteger(qtd) && qtd >= 2 && qtd <= 60) {
        return qtd;
      }
    }
  }
  return null;
};

const REGEX_BEBIDA_UNITARIA_CACHE =
  /\b(cerveja|chopp|refrigerante|refri|suco|agua|energetico|isotonico|leite|lata|latao|long\s*neck|garrafa\s*pet|269ml|310ml|330ml|350ml|473ml|500ml|550ml|600ml)\b/i;

/**
 * Revalida itens de cache do Radar/Shopping contra regras atuais de pack/fardo
 * antes de renderizar no modal (impede exibir preços antigos de R$ 68,99 para lata unitária).
 */
export const revalidarItensCacheUnitario = (
  termo: string,
  itens: ItemShoppingSerpApi[]
): ItemShoppingSerpApi[] => {
  if (!Array.isArray(itens) || itens.length === 0) return [];
  const termoNorm = normalizarSemAcentos(termo || '');
  const ehProdutoUnitario = !ehOfertaKitOuMultipack(termo || '');
  const ehBebidaUnitaria = ehProdutoUnitario && REGEX_BEBIDA_UNITARIA_CACHE.test(termoNorm);

  return itens.filter((it) => {
    const preco = Number(it?.preco) || 0;
    if (preco <= 0) return false;
    if (ehProdutoUnitario && !/est\.\s*\(pack/i.test(it?.tipo || '') && ehOfertaKitOuMultipack(it?.titulo || '', it?.loja)) {
      return false;
    }
    if (ehBebidaUnitaria && preco >= 25) {
      return false;
    }
    return true;
  });
};

const cacheShoppingSerpMemoria = new Map<string, { timestamp: number; itens: ItemShoppingSerpApi[] }>();

export const obterCacheShoppingSerp = (termo: string): ItemShoppingSerpApi[] | null => {
  const chave = `hubi_serp_shopping_cache_v24_${termo.toLowerCase().trim()}`;
  const TTL_MS = 1000 * 60 * 60 * 6; // 6 horas
  const emMemoria = cacheShoppingSerpMemoria.get(chave);
  if (emMemoria && Date.now() - emMemoria.timestamp < TTL_MS) {
    const validos = revalidarItensCacheUnitario(termo, emMemoria.itens);
    return validos.length > 0 ? validos : null;
  }
  try {
    const salvo = localStorage.getItem(chave) || sessionStorage.getItem(chave);
    if (salvo) {
      const item = JSON.parse(salvo);
      if (Date.now() - item.timestamp < TTL_MS && Array.isArray(item.itens) && item.itens.length > 0) {
        const validos = revalidarItensCacheUnitario(termo, item.itens);
        if (validos.length > 0) {
          cacheShoppingSerpMemoria.set(chave, { timestamp: item.timestamp, itens: validos });
          return validos;
        }
      }
    }
  } catch {}
  return null;
};

export const salvarCacheShoppingSerp = (termo: string, itens: ItemShoppingSerpApi[]) => {
  if (!itens || itens.length === 0) return;
  const chave = `hubi_serp_shopping_cache_v24_${termo.toLowerCase().trim()}`;
  const item = { timestamp: Date.now(), itens };
  cacheShoppingSerpMemoria.set(chave, item);
  const serializado = JSON.stringify(item);
  try {
    localStorage.setItem(chave, serializado);
  } catch {}
  try {
    sessionStorage.setItem(chave, serializado);
  } catch {}
};

/**
 * Converte strings monetárias brasileiras ("R$ 3.499,90", "R$ 45,00") ou números para float
 */
export const extrairPrecoNumericoBr = (valor: any, exigirSimboloRs = false): number => {
  if (typeof valor === 'number' && !Number.isNaN(valor) && valor > 0) {
    return valor;
  }
  if (!valor) return 0;
  const str = String(valor).trim();

  // Varre todas as ocorrências com R$ ignorando parcelas (ex: "12x R$ 350", "parcelas de R$ 299")
  // Suporta preços abaixo de R$ 10,00 (ex: R$ 3,78, R$ 4,39, R$ 4,49) usando \d+
  const regexRsGlobal = /(?<!\d+\s*x\s*(?:de\s*)?)R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:,\d{2})?)/gi;
  const regexIgnorarPrefixo = /(?:\d+\s*x\s*(?:de\s*)?|parcelas?\s*(?:de\s*)?|juros\s*(?:de\s*)?|frete\s*(?:de|acima\s+de)?\s*|cupom\s*(?:de)?\s*|desconto\s*(?:de)?\s*)$/i;
  const valoresValidos: number[] = [];

  for (const match of str.matchAll(regexRsGlobal)) {
    const idx = match.index ?? 0;
    const prefixo = str.slice(Math.max(0, idx - 28), idx);
    if (regexIgnorarPrefixo.test(prefixo)) {
      continue;
    }

    let numStr = match[1];
    if (numStr.includes(',')) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
      numStr = numStr.replace(/\./g, '');
    }
    const parsed = parseFloat(numStr);
    if (!Number.isNaN(parsed) && parsed > 0) {
      valoresValidos.push(parsed);
    }
  }

  if (valoresValidos.length > 0) {
    return Math.max(...valoresValidos);
  }

  // Fallback numérico curto (ex: campo priceRange/price já isolado sem "R$")
  if (!exigirSimboloRs && str.length <= 28) {
    const matchGenerico = str.match(/^\s*(\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+(?:[.,]\d{1,2})?)\s*$/);
    if (matchGenerico?.[1]) {
      let numStr = matchGenerico[1];
      if (numStr.includes(',')) {
        numStr = numStr.replace(/\./g, '').replace(',', '.');
      } else if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
        numStr = numStr.replace(/\./g, '');
      }
      const parsed = parseFloat(numStr);
      if (!Number.isNaN(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }

  return 0;
};

export const desembrulharUrlGoogle = (urlBruta: string): string => {
  const raw = (urlBruta || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (host === 'google.com' || host.endsWith('.google.com') || host === 'google.com.br' || host.endsWith('.google.com.br')) {
      const destino =
        parsed.searchParams.get('url') ||
        parsed.searchParams.get('q') ||
        parsed.searchParams.get('adurl') ||
        parsed.searchParams.get('u') ||
        '';
      if (destino && /^https?:\/\//i.test(destino)) {
        const hostDestino = new URL(destino).hostname.toLowerCase();
        if (!hostDestino.includes('google.com')) {
          return destino;
        }
      }
      return '';
    }
    return raw;
  } catch {
    return raw;
  }
};

export const normalizarNomeLojaBr = (fonteBruta: string, urlBruta?: string): string => {
  const f = (fonteBruta || '').trim();
  let hostLimpo = '';

  if (urlBruta) {
    try {
      hostLimpo = new URL(urlBruta).hostname
        .toLowerCase()
        .replace(/^www\./, '')
        .replace(/^lista\./, '')
        .replace(/^produto\./, '')
        .replace(/^loja\./, '')
        .replace(/^m\./, '');
    } catch {}
  }

  // Compara apenas hostname (nunca o slug/caminho da URL, para não colapsar lojas diferentes) e fonteBruta
  const alvo = `${hostLimpo} ${f.toLowerCase()}`.trim();

  if (alvo.includes('mercadolivre') || alvo.includes('mercado livre')) return 'Mercado Livre';
  if (alvo.includes('amazon.com')) return 'Amazon Brasil';
  if (alvo.includes('kabum')) return 'KaBuM!';
  if (alvo.includes('magazineluiza') || alvo.includes('magalu')) return 'Magazine Luiza';
  if (alvo.includes('shopee')) return 'Shopee';
  if (alvo.includes('casasbahia') || alvo.includes('casas bahia')) return 'Casas Bahia';
  if (alvo.includes('americanas')) return 'Americanas';
  if (alvo.includes('pichau')) return 'Pichau';
  if (alvo.includes('terabyteshop') || alvo.includes('terabyte')) return 'TerabyteShop';
  if (alvo.includes('aliexpress')) return 'AliExpress';
  if (alvo.includes('fastshop') || alvo.includes('fast shop')) return 'Fast Shop';
  if (alvo.includes('carrefour')) return 'Carrefour';
  if (alvo.includes('extra.com.br')) return 'Extra';
  if (alvo.includes('pontofrio') || alvo.includes('ponto.com.br')) return 'Ponto';
  if (alvo.includes('crealitybrasil') || alvo.includes('creality.com') || f.toLowerCase().includes('creality')) return 'Creality Brasil';
  if (alvo.includes('slim3d') || alvo.includes('slim 3d')) return 'Slim 3D';
  if (alvo.includes('melhorfilamento') || alvo.includes('melhor filamento')) return 'Melhor Filamento';
  if (alvo.includes('3dlab') || alvo.includes('3d lab')) return '3D Lab';
  if (alvo.includes('3dprime') || alvo.includes('3d prime')) return '3D Prime';
  if (alvo.includes('gtmax3d')) return 'GTMax3D';
  if (alvo.includes('stlflix') || alvo.includes('3dfila')) return '3DFila';
  if (alvo.includes('kalunga')) return 'Kalunga';
  if (alvo.includes('leroymerlin') || alvo.includes('leroy merlin')) return 'Leroy Merlin';
  if (alvo.includes('madeiramadeira')) return 'MadeiraMadeira';
  if (alvo.includes('netshoes')) return 'Netshoes';
  if (alvo.includes('centauro')) return 'Centauro';
  if (alvo.includes('drogaraia') || alvo.includes('droga raia')) return 'Droga Raia';
  if (alvo.includes('pague menos') || alvo.includes('paguemenos')) return 'Pague Menos';
  if (alvo.includes('beleza na web') || alvo.includes('belezanaweb')) return 'Beleza na Web';
  if (alvo.includes('epoca cosmeticos') || alvo.includes('epocacosmeticos')) return 'Época Cosméticos';

  if (hostLimpo) {
    const semTld = hostLimpo.replace(/\.(com\.br|com|net\.br|net|org\.br|org|loja|shop|store)$/i, '');
    const nomeFormatado = semTld
      .split(/[.-]+/)
      .filter(Boolean)
      .map(p => p.charAt(0).toUpperCase() + p.slice(1))
      .join(' ');
    if (nomeFormatado.length >= 2) {
      return nomeFormatado;
    }
  }

  if (f && !f.includes('http') && !f.includes('/')) {
    return f;
  }

  return f || 'Varejo Online';
};

export const classificarTipoLojaShopping = (nomeLoja: string): string => {
  const lower = (nomeLoja || '').toLowerCase();
  if (
    lower.includes('mercado livre') ||
    lower.includes('mercadolivre') ||
    lower.includes('amazon') ||
    lower.includes('shopee') ||
    lower.includes('magalu') ||
    lower.includes('magazine luiza') ||
    lower.includes('aliexpress') ||
    lower.includes('americanas') ||
    lower.includes('casas bahia') ||
    lower.includes('carrefour')
  ) {
    return 'Marketplace';
  }
  if (lower.includes('oficial') || lower.includes('store') || lower.includes('brasil')) {
    return 'Loja Oficial';
  }
  return 'E-commerce Especializado';
};

/**
 * Detecta se o anúncio/resultado se refere a compra internacional ou importação direta
 * (onde o preço exibido costuma excluir Imposto de Importação + ICMS / Remessa Conforme).
 */
export const ehCompraInternacional = (texto: string): boolean => {
  const lower = (texto || '').toLowerCase();
  if (!lower) return false;
  const termosImportacao = [
    'compra internacional',
    'envio internacional',
    'frete internacional',
    'envio de eua',
    'envio dos eua',
    'envio da china',
    'enviado do exterior',
    'remessa conforme',
    'imposto de importação',
    'imposto de importacao',
    'importação direta',
    'importacao direta',
    'internacional'
  ];
  return termosImportacao.some(t => lower.includes(t));
};

/**
 * Verifica se o título (ou URL) de uma oferta corresponde à versão exata pesquisada pelo usuário,
 * descartando versões divergentes (ex: Plus, Pro, Combo, SE, Max, Mini) quando o usuário não as pediu,
 * bem como compras internacionais e acessórios/peças de reposição.
 */
export const ofertaCorrespondeAoModeloPesquisado = (
  termoPesquisado: string,
  tituloOferta: string,
  textoExtra?: string
): boolean => {
  const qLower = (termoPesquisado || '').toLowerCase();
  const combinado = `${tituloOferta || ''} ${textoExtra || ''}`.toLowerCase().trim();
  if (!combinado) return true;

  // 0. Descarta imediatamente compras internacionais / importação direta (a menos que o usuário tenha digitado explicitamente)
  if (!ehCompraInternacional(qLower) && ehCompraInternacional(combinado)) {
    return false;
  }

  // 1. Filtra modificadores de versão/modelo que mudam completamente a faixa de preço (checa 'se' apenas no título)
  const modificadoresVersao = ['plus', 'pro', 'max', 'ultra', 'combo', 'cfs', 'mini', 'lite', 'se', 'neo', 'xl'];
  const tituloLower = (tituloOferta || '').toLowerCase();
  const combinadoNormalizadoSlug = combinado.replace(/[-_/]/g, ' ');
  for (const mod of modificadoresVersao) {
    const regexMod = new RegExp(`\\b${mod}\\b`, 'i');
    // 'se' só é tratado como sufixo de edição eletrônica (ex: "iPhone SE", "K2 SE", "Watch SE"),
    // jamais bloqueando linhas cosméticas em português (ex: "Haskell Se Curve", "Cuide-se Bem").
    if (mod === 'se') {
      const regexSeEdicao = /\b(?:iphone|watch|ipad|pixel|creality|ender|k[123]|galaxy|mi|redmi|moto|xbox|nintendo|\d+[a-z]*)\s+se\b/i;
      if (!regexMod.test(qLower) && regexSeEdicao.test(tituloLower)) {
        return false;
      }
      continue;
    }
    const alvoTeste = combinadoNormalizadoSlug;
    if (!regexMod.test(qLower) && regexMod.test(alvoTeste)) {
      return false;
    }
  }

  // 2. Filtra acessórios avulsos, insumos e peças de reposição quando não fazem parte da busca
  const termosAcessorios = [
    'filamento', 'bico', 'nozzle', 'hotend', 'mesa', 'placa', 'correia', 'extrusora', 'extrusor',
    'kit peças', 'kit pecas', 'kit peca', 'peça', 'peca', 'peças', 'pecas', 'capa',
    'mesa magnetica', 'mesa magnética', 'chapa pei', 'placa mae', 'placa mãe', 'termistor',
    'aquecedor', 'cooler', 'ventoinha', 'resina', 'peca de reposicao', 'peça de reposição',
    'refil', 'amostra', 'usado', 'recondicionado', 'defeito', 'sucata', 'suporte para'
  ];
  for (const acc of termosAcessorios) {
    if (!qLower.includes(acc) && combinadoNormalizadoSlug.includes(acc)) {
      return false;
    }
  }

  return true;
};

const aplicarPisoAltoTicketSeguro = (itens: ItemShoppingSerpApi[]): ItemShoppingSerpApi[] => {
  if (!itens || itens.length === 0) return itens;
  const precos = itens
    .map((it) => Number(it.preco) || 0)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  if (precos.length < 3) return itens;
  const meio = Math.floor(precos.length / 2);
  const mediana =
    precos.length % 2 === 0 ? (precos[meio - 1] + precos[meio]) / 2 : precos[meio];
  // Só descarta ofertas < R$ 15 quando o produto for comprovadamente de alto ticket (mediana > R$ 150)
  if (mediana > 150) {
    const filtrados = itens.filter((it) => it.preco >= 15);
    return filtrados.length > 0 ? filtrados : itens;
  }
  return itens;
};
/**
 * Detecta na origem se um título (ou loja) de oferta representa Kit, Combo, Caixa, Display,
 * Fardo, Atacado ou Multipack (>= 2 unidades), preservando descrições legítimas unitárias
 * (ex: "1 unid", "com 55g", "com 48h", "toque leve", "2 em 1").
 */
export const ehOfertaKitOuMultipack = (titulo: string, loja?: string): boolean => {
  const norm = (titulo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const lojaNorm = (loja || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm && !lojaNorm) return false;

  if (
    lojaNorm &&
    /(?:atacad(?:o|ao|ista)?|ultratadakado|ultratacado|ultra\s*atacad|caixa\s+fechada)/i.test(lojaNorm)
  ) {
    return true;
  }

  if (!norm) return false;

  const normSemSingular = norm
    .replace(/\b1\s*(?:un|unid|unidade)\.?\b/gi, ' ')
    .replace(/(?:\bpor|\/)\s*unid\.?\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    /\b(?:kits?|combos?|packs?|multipacks?|six[\s-]*pack|caixas?|cx|display|disp\.?\s*c\/|fardos?|fardinhos?|engradados?|cartelas?|bandejas?|atacad(?:o|ao|ista)?|ultratadakado|ultratacado|lotes?|dupla|duo|trio)\b/i.test(
      norm
    ) ||
    /\b(?:ultra\s*atacad(?:o|ao)?|caixa\s+fechada|cx\.?\s+fechada|box\s+(?:com|c\/)\s*\d+|\d+[\s-]*pack)\b/i.test(norm)
  ) {
    return true;
  }

  // Anúncios iniciados por quantidade múltipla (ex: "2 Protetor Solar...", "3 Unidades...", "12 Frascos...")
  if (
    /^\s*(?:[2-9]|[1-9]\d{1,2})\s+(?!(?:em\s+1\b|g\b|gr\b|gramas?\b|kg\b|kilos?\b|mg\b|ml\b|l\b|lt\b|lts\b|litros?\b|h\b|hs\b|hrs\b|horas?\b|%\b|cm\b|mm\b|m\b|gb\b|tb\b|mb\b|w\b|watts?\b|v\b|volts?\b|fps\b|spf\b))/i.test(
      norm
    )
  ) {
    return true;
  }

  if (
    /\bleve\s*\d+\b/i.test(norm) ||
    /\bleve\s+(?:mais|pague|gratis)\b/i.test(norm) ||
    /\bpague\s*\d+\s*leve\b/i.test(norm) ||
    (/\bleve\b/i.test(norm) &&
      !/\b(?:toque|textura|aroma|fragrancia|perfume|creme|formula|hidratacao|sensacao|suave|super|ultra|bem|muito|peso|acabamento|cobertura|cheiro|espuma|gel|locao|oleo|serum|fluido)\s+leve\b/i.test(
        norm
      ))
  ) {
    return true;
  }

  if (/\bunidades\b/i.test(normSemSingular) || /\bunid\.?\b/i.test(normSemSingular)) {
    return true;
  }

  if (/\b(?:[2-9]|\d{2,})\s*(?:un|unid|unidades|pcs|pecas|frascos|potes|bisnagas|tubos|latas|latao|garrafas|long\s*necks?|pets)\b/i.test(norm)) {
    return true;
  }

  if (
    /\b(?:[2-9]|[1-9]\d)\s*[x×]\b/i.test(norm) ||
    /\b(?:[2-9]|[1-9]\d)\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:g|gr|kg|ml|l|lt|un|caps)\b/i.test(norm)
  ) {
    return true;
  }

  if (
    /\b(?:c\/\s*|com\s+)(?:[2-9]|[1-9]\d+)(?!\s*(?:g|gr|gramas?|kg|kilos?|mg|ml|l|lt|lts|litros?|h|hr|hrs|horas?|%|cm|mm|m|gb|tb|mb|w|v|mah|hz|fps|spf|anos?|meses|dias?)\b)\b/i.test(
      norm
    )
  ) {
    return true;
  }

  return false;
};

const formatarItensShoppingBrutos = (rawItems: any[], queryPadrao: string): ItemShoppingSerpApi[] => {
  if (!Array.isArray(rawItems)) return [];
  const resultados: ItemShoppingSerpApi[] = [];
  const queryPesquisadaEhKit = ehOfertaKitOuMultipack(queryPadrao);

  for (const item of rawItems) {
    const titulo = String(item.title || item.titulo || queryPadrao).trim();
    if (!queryPesquisadaEhKit && ehOfertaKitOuMultipack(titulo)) {
      continue;
    }
    const urlOriginal = String(item.link || item.product_link || item.url || '').trim();
    const url = desembrulharUrlGoogle(urlOriginal);
    // Se a URL era redirecionamento do Google sem destino real de varejista, descarta o item
    if (urlOriginal && !url) {
      continue;
    }
    if (!ehCompraInternacional(queryPadrao) && ehCompraInternacional(String(item.snippet || ''))) {
      continue;
    }
    const textoExtra = `${item.delivery || ''} ${url}`;
    if (!ofertaCorrespondeAoModeloPesquisado(queryPadrao, titulo, textoExtra)) {
      continue;
    }

    const richExtensions = Array.isArray(item.richSnippet?.top?.extensions)
      ? item.richSnippet.top.extensions.join(' ')
      : '';
    const richPrice =
      item.richSnippet?.top?.detectedExtensions?.price ||
      item.richSnippet?.bottom?.detectedExtensions?.price ||
      '';

    const precoNum =
      extrairPrecoNumericoBr(item.extracted_price) ||
      extrairPrecoNumericoBr(item.price) ||
      extrairPrecoNumericoBr(item.priceRange, true) ||
      extrairPrecoNumericoBr(richPrice) ||
      extrairPrecoNumericoBr(item.attributes?.Preço || item.attributes?.Preco || item.attributes?.Price) ||
      extrairPrecoNumericoBr(richExtensions, true) ||
      extrairPrecoNumericoBr(item.snippet, true) ||
      extrairPrecoNumericoBr(item.title, true);

    if (precoNum <= 0) continue;

    // Ignorar links de vídeos/fóruns/redes sociais que não são lojas
    if (/\b(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|facebook\.com|reddit\.com|pinterest\.com|wikipedia\.org)\b/i.test(url)) {
      continue;
    }

    const fonteBruta = String(
      item.source ||
      item.merchant ||
      item.seller ||
      item.store ||
      ''
    ).trim();

    const loja = normalizarNomeLojaBr(fonteBruta, url);
    const lojaLower = loja.toLowerCase().trim();
    if (!lojaLower || lojaLower === 'google' || lojaLower === 'google shopping' || lojaLower.includes('google.com')) {
      continue;
    }
    if (!queryPesquisadaEhKit && ehOfertaKitOuMultipack(titulo, `${fonteBruta} ${loja}`)) {
      continue;
    }

    resultados.push({
      titulo,
      loja,
      preco: precoNum,
      precoTexto: String(item.price || `R$ ${precoNum.toFixed(2)}`),
      url,
      tipo: classificarTipoLojaShopping(loja),
      entrega: item.delivery ? String(item.delivery) : undefined
    });
  }

  // Piso mínimo seguro apenas para produtos de alto ticket (mediana > R$ 150)
  const resultadosValidos = aplicarPisoAltoTicketSeguro(resultados);

  // Priorizar lojas distintas na ordenação (1ª oferta competitiva de cada loja distinta primeiro, depois demais)
  const porLoja = new Map<string, ItemShoppingSerpApi[]>();
  for (const r of resultadosValidos) {
    const k = r.loja.toLowerCase().trim();
    const lista = porLoja.get(k) || [];
    lista.push(r);
    porLoja.set(k, lista);
  }

  const primeirasDeCadaLoja: ItemShoppingSerpApi[] = [];
  const extras: ItemShoppingSerpApi[] = [];
  for (const [, lista] of porLoja.entries()) {
    lista.sort((a, b) => a.preco - b.preco);
    primeirasDeCadaLoja.push(lista[0]);
    if (lista.length > 1) {
      extras.push(...lista.slice(1));
    }
  }

  return [...primeirasDeCadaLoja, ...extras];
};

/**
 * Busca rápida (<1s) de preços reais de mercado via SerpApi / Serper.dev (engine: 'google_shopping' + 'google' em paralelo)
 * com cache instantâneo em memória e localStorage idêntico ao de imagens.
 */
export const buscarPrecosShoppingSerpApi = async (
  termo: string,
  loja?: any,
  numResultados = 30,
  opcoes?: { timeoutMs?: number; pularFallbackSequencial?: boolean; ignorarCache?: boolean }
): Promise<ItemShoppingSerpApi[]> => {
  const tInicioSerper = performance.now();
  const queryFinal = extrairTermoPrincipalProduto(termo) || limparTermoParaBuscaGoogle(termo) || (termo || '').trim();
  if (!queryFinal) return [];

  // 1. Verificação instantânea no Cache Local (Memória + localStorage) em 0ms (pulada ao forçar atualização)
  if (!opcoes?.ignorarCache) {
    const emCache = obterCacheShoppingSerp(queryFinal);
    if (emCache && emCache.length > 0) {
      logSerpSucesso(`⚡ [CACHE INSTANTÂNEO] Recuperadas ${emCache.length} ofertas em 0ms para "${queryFinal}"`);
      return emCache;
    }
  }

  let chaveLimpa = obterSerpApiKey(loja);
  if (!chaveLimpa && loja?.id) {
    try {
      chaveLimpa = await obterOuBuscarSerpApiKey(loja);
    } catch {}
  }

  const lojaId = loja?.id;
  if (!chaveLimpa && !lojaId) {
    throw new SerpApiAuthError(
      'Chave do Serper.dev não configurada para esta loja. Cadastre sua chave gratuita (2.500 consultas grátis em https://serper.dev/api-key) nas Configurações da Loja para usar o Radar de Preços.'
    );
  }

  const num = 20;

  const sanitizarQuerySerperSimples = (texto: string): string =>
    sanitizarQuerySerperFree(texto, 95);

  const querySimples = sanitizarQuerySerperSimples(queryFinal);
  const queryCurtaModelo = extrairQueryCurtaModelo(termo);
  const queryCurtaSimples = sanitizarQuerySerperSimples(queryCurtaModelo);
  const usarQueryCurtaParalela =
    Boolean(queryCurtaSimples) &&
    queryCurtaSimples.toLowerCase() !== querySimples.toLowerCase();

  const executarSerperEdge = async (
    engine: 'google_shopping' | 'google',
    queryTexto: string,
    limite = num
  ): Promise<ItemShoppingSerpApi[]> => {
    const qLimpa = sanitizarQuerySerperSimples(queryTexto || querySimples);
    if (!qLimpa) return [];
    const edgeData = await invocarSerperViaEdge({
      q: qLimpa,
      engine,
      lojaId: lojaId || undefined,
      apiKey: chaveLimpa || undefined,
      num: engine === 'google_shopping' ? 20 : limite,
      timeoutMs: opcoes?.timeoutMs ?? 8000,
    });
    const brutos = [
      ...(Array.isArray(edgeData?.shopping) ? edgeData.shopping : []),
      ...(Array.isArray(edgeData?.shopping_results) ? edgeData.shopping_results : []),
      ...(Array.isArray(edgeData?.organic) ? edgeData.organic : []),
      ...(Array.isArray(edgeData?.results) ? edgeData.results : []),
    ];
    return formatarItensShoppingBrutos(brutos, queryFinal);
  };

  const promessasParalelas: Promise<ItemShoppingSerpApi[]>[] = [
    executarSerperEdge('google_shopping', querySimples, 20),
    executarSerperEdge('google', `${querySimples} comprar preco`, 20),
  ];

  if (usarQueryCurtaParalela) {
    promessasParalelas.push(
      executarSerperEdge('google_shopping', queryCurtaSimples, 20),
      executarSerperEdge('google', `${queryCurtaSimples} comprar preco`, 20)
    );
  }

  if (promessasParalelas.length === 0) return [];

  try {
    const resultadosIniciais = await Promise.all(promessasParalelas);
    const todosItens: ItemShoppingSerpApi[] = [];

    for (const lista of resultadosIniciais) {
      if (Array.isArray(lista) && lista.length > 0) {
        todosItens.push(...lista);
      }
    }

    const lojasDistintasIniciais = new Set(todosItens.map(it => it.loja.toLowerCase().trim()));

    // Segunda busca orgânica complementar caso a soma das duas primeiras ainda tenha menos de 6 lojas únicas
    if (!opcoes?.pularFallbackSequencial && lojasDistintasIniciais.size < 6) {
      const queryComplementar = `${querySimples} loja`;
      const extras = await executarSerperEdge('google', queryComplementar, 20).catch(() => []);
      if (extras.length > 0) {
        todosItens.push(...extras);
      }
    }

    if (todosItens.length > 0) {
      // Piso mínimo seguro apenas para produtos de alto ticket (mediana > R$ 150)
      const itensFiltradosPiso = aplicarPisoAltoTicketSeguro(todosItens);

      // Deduplica por domínio/loja mantendo o menor preço válido por loja de forma determinística
      const extrairChaveDominioOuLoja = (item: ItemShoppingSerpApi): string => {
        if (item.url) {
          try {
            const host = new URL(item.url).hostname.replace(/^www\./i, '').toLowerCase();
            if (host && !host.includes('google.')) {
              return host;
            }
          } catch {}
        }
        return item.loja.toLowerCase().trim();
      };

      const porDominioOuLoja = new Map<string, ItemShoppingSerpApi>();
      for (const item of itensFiltradosPiso) {
        if (typeof item.preco !== 'number' || !Number.isFinite(item.preco) || item.preco <= 0) {
          continue;
        }
        const chave = extrairChaveDominioOuLoja(item);
        const existente = porDominioOuLoja.get(chave);
        if (
          !existente ||
          item.preco < existente.preco ||
          (item.preco === existente.preco && item.titulo.localeCompare(existente.titulo) < 0)
        ) {
          porDominioOuLoja.set(chave, item);
        }
      }

      const distintasDeterministicas = Array.from(porDominioOuLoja.values()).sort(
        (a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja)
      );

      const ofertasFinais = distintasDeterministicas.slice(0, 30);
      logSerpSucesso(`⚡ Encontradas ${ofertasFinais.length} ofertas (${distintasDeterministicas.length} lojas/domínios distintos) para "${queryFinal}"`);
      console.log(`%c[HUBI PERF ⏱️]%c [SERPER] Busca paralela concluída em ${Math.round(performance.now() - tInicioSerper)}ms`, 'color: #0ea5e9; font-weight: bold;', 'color: #38bdf8;');
      salvarCacheShoppingSerp(queryFinal, ofertasFinais);
      return ofertasFinais;
    }
  } catch (err) {
    if (err instanceof SerpApiAuthError || err instanceof SerpApiQuotaError) {
      throw err;
    }
    logSerpAviso('Aviso ao buscar preços no Google Shopping:', err);
  }

  return [];
};

export interface CandidatoEanSerper {
  ean: string;
  titulo: string;
  snippet: string;
  fonte: string;
  url: string;
  ocorrencias: number;
  mencionaTermoEan: boolean;
}

const cacheCandidatosEanMemoria = new Map<
  string,
  { expiraEm: number; dados: CandidatoEanSerper[] }
>();

/**
 * Busca candidatos de código de barras (EAN/GTIN) na pesquisa orgânica do Serper.dev
 * filtrando imediatamente pelo dígito verificador GS1 Módulo 10.
 */
export const buscarCandidatosEanSerper = async (
  termo: string,
  loja?: Loja | { id?: string; serper_api_key?: string | null } | null
): Promise<CandidatoEanSerper[]> => {
  const termoLimpo = (termo || '').trim();
  if (termoLimpo.length < 3) return [];

  const queryPrincipal =
    extrairTermoPrincipalProduto(termoLimpo) ||
    limparTermoParaBuscaGoogle(termoLimpo) ||
    termoLimpo;
  if (!queryPrincipal) return [];

  const chaveCache = `${loja?.id || 'global'}::${normalizarSemAcentos(queryPrincipal)}`;
  const emCache = cacheCandidatosEanMemoria.get(chaveCache);
  if (emCache && Date.now() < emCache.expiraEm) {
    return emCache.dados;
  }

  let chaveApi = obterSerpApiKey(loja as Loja);
  if (!chaveApi && loja?.id) {
    try {
      chaveApi = await obterOuBuscarSerpApiKey(loja as Loja);
    } catch {
      chaveApi = '';
    }
  }

  if (!chaveApi && !loja?.id) {
    return [];
  }

  const extrairDominioUrl = (urlStr: string, fallbackFonte: string): string => {
    if (urlStr) {
      try {
        return new URL(urlStr).hostname.replace(/^www\./i, '').toLowerCase();
      } catch {
        // Fallback para fonte textual
      }
    }
    return fallbackFonte || 'Pesquisa Web';
  };

  const consultarSerperEan = async (
    queryStr: string
  ): Promise<
    Array<{ titulo: string; snippet: string; url: string; fonte: string }>
  > => {
    try {
      const data = await invocarSerperViaEdge({
        q: sanitizarQuerySerperFree(queryStr, 95),
        engine: 'google',
        num: 10,
        lojaId: loja?.id,
        apiKey: chaveApi || undefined,
        timeoutMs: 6500,
      });
      if (!data || typeof data !== 'object') return [];

      const entradas: Array<{
        titulo: string;
        snippet: string;
        url: string;
        fonte: string;
      }> = [];

      if (data.knowledgeGraph && typeof data.knowledgeGraph === 'object') {
        const kg = data.knowledgeGraph as Record<string, unknown>;
        const attrs =
          kg.attributes && typeof kg.attributes === 'object'
            ? Object.entries(kg.attributes as Record<string, unknown>)
                .map(([k, v]) => `${k}: ${String(v ?? '')}`)
                .join(' | ')
            : '';
        entradas.push({
          titulo: String(kg.title || queryPrincipal),
          snippet: `${String(kg.description || '')} ${attrs}`.trim(),
          url: String(kg.website || ''),
          fonte: 'Google Knowledge Graph',
        });
      }

      if (data.answerBox && typeof data.answerBox === 'object') {
        const ab = data.answerBox as Record<string, unknown>;
        entradas.push({
          titulo: String(ab.title || queryPrincipal),
          snippet: `${String(ab.answer || '')} ${String(ab.snippet || '')}`.trim(),
          url: String(ab.link || ''),
          fonte: extrairDominioUrl(String(ab.link || ''), 'Google Answer Box'),
        });
      }

      const organic = Array.isArray(data.organic) ? data.organic : [];
      for (const item of organic) {
        if (!item || typeof item !== 'object') continue;
        const link = String((item as Record<string, unknown>).link || '');
        const fonteRaw = String(
          (item as Record<string, unknown>).source ||
            (item as Record<string, unknown>).displayLink ||
            ''
        );
        entradas.push({
          titulo: String((item as Record<string, unknown>).title || ''),
          snippet: String((item as Record<string, unknown>).snippet || ''),
          url: link,
          fonte: extrairDominioUrl(link, fonteRaw),
        });
      }

      return entradas;
    } catch {
      return [];
    }
  };

  const mapearCandidatos = (
    entradas: Array<{ titulo: string; snippet: string; url: string; fonte: string }>
  ): CandidatoEanSerper[] => {
    const mapa = new Map<string, CandidatoEanSerper>();

    for (const entrada of entradas) {
      const textoCompleto = `${entrada.titulo} ${entrada.snippet} ${entrada.url}`;
      const matches = textoCompleto.match(/\b(\d{8}|\d{12}|\d{13}|\d{14})\b/g);
      if (!matches) continue;

      const mencionaTermoEan = /(ean|gtin|c[oó]digo\s+de\s+barras|barcode|upc)/i.test(
        `${entrada.titulo} ${entrada.snippet}`
      );
      const unicosNaEntrada = new Set(matches.filter((m) => validarGtinGs1(m)));

      for (const ean of unicosNaEntrada) {
        const existente = mapa.get(ean);
        if (existente) {
          existente.ocorrencias += 1;
          existente.mencionaTermoEan = existente.mencionaTermoEan || mencionaTermoEan;
          if (!existente.snippet && entrada.snippet) {
            existente.snippet = entrada.snippet;
          }
        } else {
          mapa.set(ean, {
            ean,
            titulo: entrada.titulo,
            snippet: entrada.snippet,
            fonte: entrada.fonte,
            url: entrada.url,
            ocorrencias: 1,
            mencionaTermoEan,
          });
        }
      }
    }

    return Array.from(mapa.values())
      .sort((a, b) => {
        if (a.mencionaTermoEan !== b.mencionaTermoEan) {
          return a.mencionaTermoEan ? -1 : 1;
        }
        return b.ocorrencias - a.ocorrencias;
      })
      .slice(0, 5);
  };

  const queryLimpa = queryPrincipal.replace(/["'`:;+=!?()[\]{}\\/|@#%^&*~<>]/g, ' ').replace(/\s+/g, ' ').trim();
  const entradas1 = await consultarSerperEan(`${queryLimpa} EAN GTIN codigo de barras`);
  let candidatos = mapearCandidatos(entradas1);

  if (candidatos.length === 0) {
    const partNumbers = extrairPartNumbersProduto(termoLimpo);
    if (partNumbers.length > 0) {
      const pn = partNumbers[partNumbers.length - 1];
      const baseCurta = queryLimpa.split(/\s+/).slice(0, 3).join(' ');
      const entradas2 = await consultarSerperEan(`${baseCurta} ${pn} EAN`);
      candidatos = mapearCandidatos([...entradas1, ...entradas2]);
    }
  }

  cacheCandidatosEanMemoria.set(chaveCache, {
    expiraEm: Date.now() + 15 * 60 * 1000,
    dados: candidatos,
  });

  return candidatos;
};

export interface EspecificacaoWebSerper {
  titulo: string;
  snippet: string;
  fonte: string;
  url: string;
}

const cacheEspecificacoesSerperMemoria = new Map<
  string,
  { expiraEm: number; dados: EspecificacaoWebSerper[] }
>();

/**
 * Pesquisa especificações técnicas reais do produto na web (Google Search via Serper.dev)
 * para embasar descrições comerciais detalhadas sem inventar dados.
 */
export const buscarEspecificacoesProdutoSerper = async (
  termo: string,
  loja?: Loja | { id?: string; serper_api_key?: string | null } | null
): Promise<EspecificacaoWebSerper[]> => {
  const termoLimpo = (termo || '').trim();
  if (termoLimpo.length < 3) return [];

  const queryPrincipal =
    extrairTermoPrincipalProduto(termoLimpo) ||
    limparTermoParaBuscaGoogle(termoLimpo) ||
    termoLimpo;
  if (!queryPrincipal) return [];

  const chaveCache = `${loja?.id || 'global'}::specs::${normalizarSemAcentos(queryPrincipal)}`;
  const emCache = cacheEspecificacoesSerperMemoria.get(chaveCache);
  if (emCache && Date.now() < emCache.expiraEm) {
    return emCache.dados;
  }

  let chaveApi = obterSerpApiKey(loja as Loja);
  if (!chaveApi && loja?.id) {
    try {
      chaveApi = await obterOuBuscarSerpApiKey(loja as Loja);
    } catch {
      chaveApi = '';
    }
  }

  if (!chaveApi && !loja?.id) {
    return [];
  }

  const extrairDominio = (urlStr: string, fallbackFonte: string): string => {
    if (urlStr) {
      try {
        return new URL(urlStr).hostname.replace(/^www\./i, '').toLowerCase();
      } catch {
        // Fallback para fonte textual
      }
    }
    return fallbackFonte || 'Pesquisa Web';
  };

  const queryLimpa = sanitizarQuerySerperFree(queryPrincipal, 70);

  try {
    const data = await invocarSerperViaEdge({
      q: `${queryLimpa} ficha tecnica especificacoes`.trim(),
      engine: 'google',
      num: 8,
      lojaId: loja?.id,
      apiKey: chaveApi || undefined,
      timeoutMs: 6500,
    });
    if (!data || typeof data !== 'object') return [];

    const resultados: EspecificacaoWebSerper[] = [];

    if (data.knowledgeGraph && typeof data.knowledgeGraph === 'object') {
      const kg = data.knowledgeGraph as Record<string, unknown>;
      const attrs =
        kg.attributes && typeof kg.attributes === 'object'
          ? Object.entries(kg.attributes as Record<string, unknown>)
              .map(([k, v]) => `${k}: ${String(v ?? '')}`)
              .join(' | ')
          : '';
      const snippetKg = `${String(kg.description || '')} ${attrs}`.trim();
      if (snippetKg) {
        resultados.push({
          titulo: String(kg.title || queryPrincipal),
          snippet: snippetKg,
          fonte: 'Google Knowledge Graph',
          url: String(kg.website || ''),
        });
      }
    }

    if (data.answerBox && typeof data.answerBox === 'object') {
      const ab = data.answerBox as Record<string, unknown>;
      const snippetAb = `${String(ab.answer || '')} ${String(ab.snippet || '')}`.trim();
      if (snippetAb) {
        const linkAb = String(ab.link || '');
        resultados.push({
          titulo: String(ab.title || queryPrincipal),
          snippet: snippetAb,
          fonte: extrairDominio(linkAb, 'Google Answer Box'),
          url: linkAb,
        });
      }
    }

    const organic = Array.isArray(data.organic) ? data.organic : [];
    for (const item of organic) {
      if (!item || typeof item !== 'object') continue;
      const titulo = String((item as Record<string, unknown>).title || '').trim();
      const snippet = String((item as Record<string, unknown>).snippet || '').trim();
      const url = String((item as Record<string, unknown>).link || '').trim();
      const fonteRaw = String(
        (item as Record<string, unknown>).source ||
          (item as Record<string, unknown>).displayLink ||
          ''
      );
      if (!snippet && !titulo) continue;
      resultados.push({
        titulo: titulo || queryPrincipal,
        snippet,
        fonte: extrairDominio(url, fonteRaw),
        url,
      });
      if (resultados.length >= 6) break;
    }

    cacheEspecificacoesSerperMemoria.set(chaveCache, {
      expiraEm: Date.now() + 15 * 60 * 1000,
      dados: resultados,
    });

    return resultados;
  } catch {
    return [];
  }
};

export interface SnippetRadarSerper {
  titulo: string;
  snippet: string;
  url: string;
  fonte: string;
  precoTexto?: string;
  precoNum?: number;
}

/**
 * Busca rápida (~300ms) de snippets e ofertas via Serper.dev (/search + opcional /shopping)
 * para alimentar o Radar de Preços de Mercado em uma única chamada Zero-Trust no gemini-proxy.
 */
export const buscarSnippetsRadarSerper = async (params: {
  query: string;
  queryShopping?: string;
  incluirShopping?: boolean;
  loja?: any;
  num?: number;
  timeoutMs?: number;
}): Promise<SnippetRadarSerper[]> => {
  const queryLimpa = sanitizarQuerySerperFree(params.query || '', 95);
  const queryShoppingLimpa = sanitizarQuerySerperFree(params.queryShopping || params.query || '', 95);
  if (!queryLimpa && !queryShoppingLimpa) return [];

  let chaveLimpa = obterSerpApiKey(params.loja);
  if (!chaveLimpa && params.loja?.id) {
    try {
      chaveLimpa = await obterOuBuscarSerpApiKey(params.loja);
    } catch {}
  }

  if (!chaveLimpa && !params.loja?.id) {
    throw new SerpApiAuthError(
      'Chave do Serper.dev não configurada para esta loja. Cadastre sua chave gratuita (2.500 consultas grátis em https://serper.dev/api-key) nas Configurações da Loja para usar o Radar de Preços.'
    );
  }

  const numResultados = Math.min(Math.max(params.num ?? 20, 10), 30);

  const postSerperEdge = async (
    engine: 'google' | 'google_shopping',
    limite: number
  ): Promise<any> => {
    const qEnvio = engine === 'google_shopping' ? (queryShoppingLimpa || queryLimpa) : (queryLimpa || queryShoppingLimpa);
    if (!qEnvio) return null;
    try {
      return await invocarSerperViaEdge({
        q: qEnvio,
        engine,
        num: engine === 'google_shopping' ? 20 : limite,
        lojaId: params.loja?.id,
        apiKey: chaveLimpa || undefined,
        timeoutMs: params.timeoutMs ?? 8000,
      });
    } catch (err) {
      if (err instanceof SerpApiAuthError || err instanceof SerpApiQuotaError) {
        throw err;
      }
      return null;
    }
  };

  const chamadas: Promise<any>[] = [
    postSerperEdge('google', numResultados),
  ];

  if (params.incluirShopping) {
    chamadas.push(
      postSerperEdge('google_shopping', numResultados)
    );
  }

  const respostas = await Promise.all(chamadas);
  const dataSearch = respostas[0];
  const dataShopping = params.incluirShopping ? respostas[1] : null;

  const vistos = new Set<string>();
  const resultados: SnippetRadarSerper[] = [];
  const queryPesquisadaEhKit = ehOfertaKitOuMultipack(queryShoppingLimpa || queryLimpa);

  const adicionarItem = (item: SnippetRadarSerper) => {
    const chave = `${item.url || ''}|${item.titulo}`.toLowerCase();
    if (!item.titulo || vistos.has(chave)) return;
    vistos.add(chave);
    resultados.push(item);
  };

  // 1. Itens estruturados do Google Shopping, Ads e Inline Products (/shopping + /search)
  const shoppingBrutos = [
    ...(Array.isArray(dataShopping?.shopping) ? dataShopping.shopping : []),
    ...(Array.isArray(dataShopping?.shopping_results) ? dataShopping.shopping_results : []),
    ...(Array.isArray(dataShopping?.ads) ? dataShopping.ads : []),
    ...(Array.isArray(dataSearch?.shopping) ? dataSearch.shopping : []),
    ...(Array.isArray(dataSearch?.inline_products) ? dataSearch.inline_products : []),
    ...(Array.isArray(dataSearch?.inlineProducts) ? dataSearch.inlineProducts : []),
    ...(Array.isArray(dataSearch?.ads) ? dataSearch.ads : []),
  ];

  console.log(
    `[SERPER RADAR] q="${queryLimpa}" | shoppingQ="${queryShoppingLimpa}" | gl=br hl=pt-br | rawShopping=${shoppingBrutos.length} | rawOrganic=${Array.isArray(dataSearch?.organic) ? dataSearch.organic.length : 0}`
  );

  for (const s of shoppingBrutos) {
    if (!s || typeof s !== 'object') continue;
    const titulo = String(s.title || s.name || '').trim();
    const url = String(s.link || s.product_link || '').trim();
    const fonteBruta = String(s.source || s.merchant || s.displayLink || '').trim();
    const fonte = normalizarNomeLojaBr(fonteBruta, url);
    if (!queryPesquisadaEhKit && ehOfertaKitOuMultipack(titulo, `${fonteBruta} ${fonte}`)) continue;
    const precoTexto = String(s.price || s.extracted_price || '').trim();
    const precoNum = extrairPrecoNumericoBr(precoTexto || s.extracted_price) ?? undefined;
    if (!titulo || !precoNum || precoNum <= 0) continue;
    adicionarItem({
      titulo,
      snippet: String(s.snippet || s.delivery || '').trim(),
      url,
      fonte,
      precoTexto: `R$ ${precoNum.toFixed(2)}`,
      precoNum,
    });
  }

  // 2. Answer box / Knowledge Graph se existir
  if (dataSearch?.answerBox && typeof dataSearch.answerBox === 'object') {
    const ab = dataSearch.answerBox;
    const snippetAb = `${String(ab.answer || '')} ${String(ab.snippet || '')}`.trim();
    const urlAb = String(ab.link || '').trim();
    if (snippetAb) {
      const precoAb = extrairPrecoNumericoBr(snippetAb) ?? undefined;
      adicionarItem({
        titulo: String(ab.title || queryLimpa),
        snippet: snippetAb,
        url: urlAb,
        fonte: normalizarNomeLojaBr('', urlAb) || 'Google',
        precoTexto: precoAb ? `R$ ${precoAb.toFixed(2)}` : undefined,
        precoNum: precoAb,
      });
    }
  }

  // 3. Resultados orgânicos (supermercados, lojas, priceRange, richSnippet e attributes)
  const organicos = Array.isArray(dataSearch?.organic) ? dataSearch.organic : [];
  for (const org of organicos) {
    if (!org || typeof org !== 'object') continue;
    const titulo = String(org.title || '').trim();
    const snippet = String(org.snippet || '').trim();
    const url = String(org.link || '').trim();
    const fonteRaw = String(org.source || org.displayLink || '');
    const fonte = normalizarNomeLojaBr(fonteRaw, url);
    const priceRange = org.priceRange ? String(org.priceRange) : '';
    const richExt = Array.isArray(org.richSnippet?.top?.extensions)
      ? org.richSnippet.top.extensions.join(' ')
      : '';
    const richPrice =
      org.richSnippet?.top?.detectedExtensions?.price ||
      org.richSnippet?.bottom?.detectedExtensions?.price ||
      '';
    const attrPrice = org.attributes?.['Preço'] || org.attributes?.Preco || org.attributes?.Price || '';
    const precoNum =
      extrairPrecoNumericoBr(org.price) ||
      extrairPrecoNumericoBr(richPrice) ||
      extrairPrecoNumericoBr(attrPrice) ||
      extrairPrecoNumericoBr(priceRange, true) ||
      extrairPrecoNumericoBr(richExt, true) ||
      extrairPrecoNumericoBr(`${snippet} ${titulo}`, true) ||
      undefined;
    if (!titulo && !snippet) continue;
    if (precoNum && precoNum > 0 && !queryPesquisadaEhKit && ehOfertaKitOuMultipack(titulo, `${fonteRaw} ${fonte}`)) {
      continue;
    }
    adicionarItem({
      titulo: titulo || fonte || queryLimpa,
      snippet: [priceRange, snippet].filter(Boolean).join(' | '),
      url,
      fonte,
      precoTexto: precoNum ? `R$ ${precoNum.toFixed(2)}` : undefined,
      precoNum,
    });
  }

  return resultados.slice(0, 30);
};
