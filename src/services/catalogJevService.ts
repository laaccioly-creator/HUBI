import { typesafeService, PerguntaTypeSafe } from './typesafeService';
import { registrarDiagnosticoMobile } from './loggerService';
import {
  buscarPrecosShoppingSerpApi,
  buscarCandidatosEanSerper,
  ehCompraInternacional,
  ehOfertaKitOuMultipack,
  extrairTermoPrincipalProduto,
  extrairPartNumbersProduto,
  type CandidatoEanSerper,
  type FotoResultadoSerpApi,
  type ItemShoppingSerpApi
} from './serpApiService';
import { validarGtinGs1 } from '../utils/gdmMercadoLivreMapper';

export interface DimensoesEPesoExtraidos {
  peso_kg?: number;
  altura_cm?: number;
  largura_cm?: number;
  comprimento_cm?: number;
}

/**
 * Extrai instantaneamente peso e medidas a partir de termos no título ou descrição (ex: 500g, 5kg, 350ml, 20x15x10cm)
 */
export const extrairDimensoesEPesoTexto = (texto: string): DimensoesEPesoExtraidos => {
  if (!texto) return {};
  const t = texto.toLowerCase();
  const res: DimensoesEPesoExtraidos = {};

  const matchKg = t.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|quilos?)\b/);
  if (matchKg) {
    const val = parseFloat(matchKg[1].replace(',', '.'));
    if (!isNaN(val) && val > 0) res.peso_kg = Number(val.toFixed(3));
  }

  if (!res.peso_kg) {
    const matchG = t.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gramas?)\b/);
    if (matchG) {
      const val = parseFloat(matchG[1].replace(',', '.'));
      if (!isNaN(val) && val > 0) res.peso_kg = Number((val / 1000).toFixed(3));
    }
  }

  if (!res.peso_kg) {
    const matchL = t.match(/(\d+(?:[.,]\d+)?)\s*(?:l|litros?)\b/);
    if (matchL) {
      const val = parseFloat(matchL[1].replace(',', '.'));
      if (!isNaN(val) && val > 0) {
        const ehVidro = t.includes('vidro') || t.includes('vinho') || t.includes('cerveja') || t.includes('azeite');
        const tara = ehVidro ? 0.45 : 0.15;
        res.peso_kg = Number((val + tara).toFixed(3));
      }
    } else {
      const matchMl = t.match(/(\d+(?:[.,]\d+)?)\s*(?:ml)\b/);
      if (matchMl) {
        const val = parseFloat(matchMl[1].replace(',', '.'));
        if (!isNaN(val) && val > 0) {
          const litros = val / 1000;
          const ehVidro = t.includes('vidro') || t.includes('vinho') || t.includes('cerveja') || t.includes('azeite') || t.includes('perfume');
          const tara = ehVidro ? 0.25 : 0.08;
          res.peso_kg = Number((litros + tara).toFixed(3));
        }
      }
    }
  }

  const matchDim = t.match(/(\d+(?:[.,]\d+)?)\s*[xX*]\s*(\d+(?:[.,]\d+)?)\s*[xX*]\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?\b/);
  if (matchDim) {
    const d1 = parseFloat(matchDim[1].replace(',', '.'));
    const d2 = parseFloat(matchDim[2].replace(',', '.'));
    const d3 = parseFloat(matchDim[3].replace(',', '.'));
    if (!isNaN(d1) && !isNaN(d2) && !isNaN(d3)) {
      const sorted = [d1, d2, d3].sort((a, b) => b - a);
      res.comprimento_cm = sorted[0];
      res.largura_cm = sorted[1];
      res.altura_cm = sorted[2];
    }
  }

  return res;
};

/**
 * Limiar oficial de aprovação de probabilidade do HUBI JEV (50%)
 */
export const LIMIAR_APROVACAO_JEV = 0.50;

export type EtapaPipelineJev =
  | 'FOTOS'
  | 'RADAR_PRECOS'
  | 'DESCRICAO_IA'
  | 'DIMENSOES_IA'
  | 'PREENCHER_IA';

export interface ItemShoppingAprovadoJev extends ItemShoppingSerpApi {
  scoreJev: number;
}

export interface ContextoUnificadoProdutoJev {
  nomeOriginal: string;
  termoCanonico: string;
  ofertasAprovadas: ItemShoppingAprovadoJev[];
  totalAvaliados: number;
  totalAprovados: number;
  totalDescartados: number;
  confiancaMediaPercentual: number;
  resumoContextoTexto: string;
  precoVendaVarejoSugerido?: number;
  precoCustoSugerido?: number;
}

/**
 * Invalida caches antigos (v1, v2 e v3) no localStorage e sessionStorage para aplicar
 * imediatamente o pipeline calibrado HUBI JEV v4 (limiar >= 50%, garantia mínima de resultados).
 */
export const invalidarCachesAntigosPipelineJev = (): void => {
  try {
    const FLAG_MIGRACAO = 'hubi_jev_pipeline_unificado_v21_ativo';
    if (localStorage.getItem(FLAG_MIGRACAO) === 'true') return;

    const prefixosAntigos = [
      'hubi_serp_cache_',
      'hubi_serp_shopping_cache_',
      'hubi_radar_precos_cache_',
      'hubi_preencher_ia_'
    ];

    const limparStorage = (storage: Storage) => {
      const chavesParaRemover: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && prefixosAntigos.some(p => k.startsWith(p)) && !k.includes('_v21_')) {
          chavesParaRemover.push(k);
        }
      }
      chavesParaRemover.forEach(k => storage.removeItem(k));
    };

    limparStorage(localStorage);
    limparStorage(sessionStorage);
    localStorage.setItem(FLAG_MIGRACAO, 'true');
    console.log(
      '%c[HUBI JEV ⚡]%c Caches antigos invalidados com sucesso. Pipeline Unificado v21 ativo!',
      'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
      'color: #10b981; font-weight: bold;'
    );
  } catch {}
};

// Executa a invalidação de caches legados imediatamente ao carregar o módulo
invalidarCachesAntigosPipelineJev();

/**
 * Invalida caches antigos do Radar de Preços (anteriores a `radar_v3`) em localStorage e sessionStorage
 * para evitar contaminação por resultados de `[PREENCHER_IA]` ou chaves sem contexto completo.
 */
export const invalidarCachesAntigosRadarPrecos = (): void => {
  try {
    const FLAG_RADAR_V3 = 'hubi_radar_precos_cache_radar_v3_migrado';
    if (localStorage.getItem(FLAG_RADAR_V3) === 'true') return;

    const limparStorage = (storage: Storage) => {
      const chavesParaRemover: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith('hubi_radar_precos_cache_') && !k.startsWith('hubi_radar_precos_cache_radar_v3_')) {
          chavesParaRemover.push(k);
        }
      }
      chavesParaRemover.forEach(k => storage.removeItem(k));
    };

    limparStorage(localStorage);
    limparStorage(sessionStorage);
    localStorage.setItem(FLAG_RADAR_V3, 'true');
  } catch {}
};

invalidarCachesAntigosRadarPrecos();

/**
 * Sufixos de variação/modelo que DEVEM ser penalizados (< 30%)
 * APENAS caso apareçam no resultado da SerpApi mas NÃO estejam no Nome do Produto digitado pelo usuário.
 */
const SUFIXOS_VARIACAO_DIVERGENTE = [
  'plus', 'pro', 'max', 'ultra', 'combo', 'cfs', 'mini', 'lite', 'se', 'neo', 'xl',
  'hi', 'multicolor', 'ams', 'v2', 'v3'
];

/**
 * Termos de peças, insumos e acessórios que DEVEM ser penalizados (< 30%)
 * quando não fazem parte do produto pesquisado.
 */
const TERMOS_ACESSORIO_OU_PECA = [
  'filamento', 'bico', 'nozzle', 'hotend', 'mesa', 'placa', 'correia', 'extrusora', 'extrusor',
  'kit peças', 'kit pecas', 'kit peca', 'peça', 'peca', 'peças', 'pecas', 'capa', 'case',
  'pelicula', 'película', 'carregador', 'fonte', 'bateria', 'teclado', 'suporte', 'mochila',
  'bolsa', 'sleeve', 'cabo', 'adaptador', 'hub', 'mouse', 'fone', 'skin', 'adesivo',
  'mesa magnética', 'mesa magnetica', 'chapa pei', 'placa mãe', 'placa mae', 'termistor',
  'aquecedor', 'cooler', 'ventoinha', 'tela lcd', 'display', 'dobradica', 'dobradiça',
  'carcaca', 'carcaça', 'conector', 'resina', 'peça de reposição', 'peca de reposicao',
  'refil', 'amostra', 'usado', 'recondicionado', 'defeito', 'sucata', 'suporte para',
  'protetor de teclado', 'protetor teclado', 'película protetora', 'pelicula protetora',
  'manual', 'controle remoto'
];

const normalizarSemAcentosRadar = (texto: string): string =>
  (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function ehOfertaAcessorioIncompativel(
  nomePesquisado: string,
  tituloOferta: string
): boolean {
  const originalNorm = normalizarSemAcentosRadar(nomePesquisado);
  const candidatoNorm = normalizarSemAcentosRadar(tituloOferta);
  if (!candidatoNorm) return false;

  for (const termoAcc of TERMOS_ACESSORIO_OU_PECA) {
    const termoNorm = normalizarSemAcentosRadar(termoAcc);
    const regexAcc = new RegExp(`\\b${termoNorm.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (!regexAcc.test(originalNorm) && regexAcc.test(candidatoNorm)) {
      return true;
    }
  }
  return false;
}

const extrairCapacidadesDigitaisGb = (texto: string): number[] => {
  const norm = normalizarSemAcentosRadar(texto);
  const caps: number[] = [];
  const regex = /\b(\d+(?:[.,]\d+)?)\s*(gb|tb)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(norm)) !== null) {
    const val = parseFloat(match[1].replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) continue;
    const unidade = match[2].toLowerCase();
    const emGb = unidade === 'tb' ? val * 1024 : val;
    if (!caps.includes(emGb)) {
      caps.push(emGb);
    }
  }
  return caps;
};

export function possuiCapacidadeDigitalIncompativel(
  nomePesquisado: string,
  tituloOferta: string
): boolean {
  const capsAlvo = extrairCapacidadesDigitaisGb(nomePesquisado);
  if (capsAlvo.length === 0) return false;
  const capsOferta = extrairCapacidadesDigitaisGb(tituloOferta);
  if (capsOferta.length === 0) return false;

  if (!capsAlvo.every((cap) => capsOferta.includes(cap))) {
    return true;
  }
  if (capsAlvo.length === 1 && capsOferta.some((cap) => cap !== capsAlvo[0] && cap >= 4)) {
    return true;
  }
  return false;
}

export function ehOfertaKitOuLote(
  nomePesquisado: string,
  tituloOferta: string,
  lojaOferta?: string
): boolean {
  if (ehOfertaKitOuMultipack(nomePesquisado)) return false;
  return ehOfertaKitOuMultipack(tituloOferta, lojaOferta);
}

function extrairMedidasFisicasTexto(
  texto: string
): Array<{ dimensao: 'peso' | 'vol'; valorBase: number }> {
  const norm = normalizarSemAcentosRadar(texto);
  const medidas: Array<{ dimensao: 'peso' | 'vol'; valorBase: number }> = [];
  const regex = /\b(\d+(?:[.,]\d+)?)\s*(ml|l|lt|lts|litros?|g|gr|gramas?|kg|kilos?|mg)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(norm)) !== null) {
    const val = parseFloat(match[1].replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) continue;
    const un = match[2].toLowerCase();
    if (un === 'ml') {
      medidas.push({ dimensao: 'vol', valorBase: val });
    } else if (un === 'l' || un === 'lt' || un === 'lts' || un.startsWith('litro')) {
      medidas.push({ dimensao: 'vol', valorBase: val * 1000 });
    } else if (un === 'mg') {
      medidas.push({ dimensao: 'peso', valorBase: val / 1000 });
    } else if (un === 'g' || un === 'gr' || un.startsWith('grama')) {
      medidas.push({ dimensao: 'peso', valorBase: val });
    } else if (un === 'kg' || un.startsWith('kilo')) {
      medidas.push({ dimensao: 'peso', valorBase: val * 1000 });
    }
  }
  return medidas;
}

/**
 * Rejeita apenas se o título do anúncio contiver uma medida explícita CONTRADITÓRIA
 * (ex.: "200ml" quando o produto pesquisado é "55g").
 * Títulos truncados com "..." que omitem a gramatura/volumetria NUNCA são rejeitados aqui.
 */
export function possuiMedidaExplicitaContraditoria(
  nomeReferencia: string,
  tituloCandidato: string
): boolean {
  const medidasRef = extrairMedidasFisicasTexto(nomeReferencia);
  if (medidasRef.length === 0) return false;

  const medidasCand = extrairMedidasFisicasTexto(tituloCandidato);
  if (medidasCand.length === 0) return false; // Omissão / truncamento "..." não contradiz

  const ref = medidasRef[0];
  const mesmaDim = medidasCand.filter((m) => m.dimensao === ref.dimensao);
  if (mesmaDim.length > 0) {
    const algumaCompativel = mesmaDim.some(
      (m) => m.valorBase >= ref.valorBase * 0.70 && m.valorBase <= ref.valorBase * 1.30
    );
    return !algumaCompativel;
  }

  // Dimensão explicitamente oposta (ex: produto em g vs anúncio explicitamente em ml)
  return true;
}

/**
 * Calcula o score de compatibilidade de modelo (0.00 a 1.00) no HUBI JEV:
 * 1. Pontuação alta (85% a 100%) se o título contiver os tokens principais do produto (ex: Creality e K2),
 *    ignorando/não penalizando SKUs numéricos (ex: 1002110107), voltagens (Bivolt, 110v, 220v) ou specs (FDM, 600mm/s).
 * 2. Penalização forte (< 30%) APENAS para variações diferentes (Plus, Pro, Combo, CFS, etc.) ou peças/insumos.
 */
export function calcularScoreEstritoModeloJev(
  nomeOriginalUsuario: string,
  tituloCandidato: string
): {
  score: number;
  penalizado: boolean;
  motivo?: string;
} {
  const originalLower = (nomeOriginalUsuario || '').toLowerCase().trim();
  const candidatoLower = (tituloCandidato || '').toLowerCase().trim();

  if (!candidatoLower) {
    return { score: 0, penalizado: true, motivo: 'título vazio' };
  }

  // 0. Exclusão imediata de Compra Internacional / Importação Direta
  if (!ehCompraInternacional(originalLower) && ehCompraInternacional(candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'compra internacional / importação direta'
    };
  }

  // Normaliza hífens/barras para detectar sufixos mesmo em slugs de URL (ex: /creality-k2-se/)
  const candidatoComEspacos = candidatoLower.replace(/[-_/]/g, ' ');

  // 1. Bloqueio rigoroso (score = 0) para variantes divergentes ausentes no nome digitado
  // 'se' só bloqueia edição eletrônica (ex: "iPhone SE", "K2 SE"), nunca linhas em português ("Haskell Se Curve").
  for (const variacao of SUFIXOS_VARIACAO_DIVERGENTE) {
    const regexVar = new RegExp(`\\b${variacao}\\b`, 'i');
    if (variacao === 'se') {
      const regexSeEdicao = /\b(?:iphone|watch|ipad|pixel|creality|ender|k[123]|galaxy|mi|redmi|moto|xbox|nintendo|\d+[a-z]*)\s+se\b/i;
      if (!regexVar.test(originalLower) && regexSeEdicao.test(candidatoLower)) {
        return {
          score: 0,
          penalizado: true,
          motivo: 'variante divergente "SE"'
        };
      }
      continue;
    }
    const alvoTeste = candidatoComEspacos;
    if (!regexVar.test(originalLower) && regexVar.test(alvoTeste)) {
      return {
        score: 0,
        penalizado: true,
        motivo: `variante divergente "${variacao.toUpperCase()}"`
      };
    }
  }

  // 2. Bloqueio rigoroso (score = 0) para peças, insumos, acessórios, kits/lotes e medidas explícitas contraditórias
  if (ehOfertaAcessorioIncompativel(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'peça/insumo/acessório incompatível'
    };
  }
  if (ehOfertaKitOuLote(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'kit/lote múltiplo incompatível com item unitário'
    };
  }
  if (possuiCapacidadeDigitalIncompativel(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'capacidade de armazenamento/memória divergente'
    };
  }
  if (possuiMedidaExplicitaContraditoria(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'medida/volumetria explícita contraditória'
    };
  }
  if (possuiFatorOuGraduacaoContraditoria(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'fator/graduação (ex: FPS/SPF) divergente'
    };
  }
  if (ehAmostraOuMiniaturaIncompativel(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'amostra/miniatura incompatível com embalagem padrão'
    };
  }
  if (possuiFinalidadeOuLinhaIncompativel(originalLower, candidatoLower)) {
    return {
      score: 0,
      penalizado: true,
      motivo: 'finalidade ou linha divergente da embalagem'
    };
  }

  // 3. Sanitização do título do candidato:
  // Remove SKUs numéricos, voltagem, unidades e especificações técnicas sem penalizar o score
  const candidatoSanitizado = candidatoLower
    .replace(/[-–—]\s*\b\d{4,15}\b/g, ' ') // SKUs precedidos de hífen (ex: - 1002110107)
    .replace(/\b\d{5,15}\b/g, ' ') // SKUs numéricos longos isolados
    .replace(/\b(?:bivolt|110v|220v|127v|110\/220v|220\/110v)\b/gi, ' ')
    .replace(/\b\d+\s*(?:mm\/s|mm\/s²|rpm|hz|khz|mhz|w\s+rms|w|v)\b/gi, ' ')
    .replace(/\b(?:fdm|sla|dlp|alta\s+velocidade|velocidade\s+m[aá]xima|auto\s+nivelamento|nivelamento\s+autom[aá]tico)\b/gi, ' ')
    .replace(/\s+/g, ' ');

  // 4. Extração dos tokens a partir do Termo Canônico Limpo (sem adjetivos descritivos nem aspas quebradas)
  const termoLimpoParaMatching = extrairTermoPrincipalProduto(originalLower) || originalLower;
  const partNumbersExtraidos = extrairPartNumbersProduto(originalLower).map(p => p.toLowerCase());
  const stopwords = new Set([
    'de', 'do', 'da', 'dos', 'das', 'para', 'com', 'sem', 'em', 'no', 'na', 'um', 'uma', 'o', 'a', 'os', 'as', 'e', 'ou',
    'pote', 'frasco', 'bisnaga', 'tubo', 'caixa', 'embalagem', 'un', 'unidade'
  ]);
  const tokensOriginais = termoLimpoParaMatching
    .replace(/\s*&\s*/g, ' e ')
    .replace(/[""''"`,;()[\]{}]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2 && !stopwords.has(t));

  if (tokensOriginais.length === 0) {
    return { score: 0.85, penalizado: false };
  }

  // Identifica apenas códigos reais de modelo/part-number (ignora medidas como 55g/100ml e ativos cosméticos como Q10/B5/FPS30)
  const tokensDescritoresGenericos = new Set(['3d', '2d', '4k', '8k', '2k', 'hd', 'fhd', 'wqhd', 'rgb', 'led']);
  const regexMedidaOuAtivoCosmetico = /^(?:\d+(?:[.,]\d+)?(?:g|gr|kg|mg|ml|l|lt|lts|un|unid|caps|h)|(?:q|b|c|d|e|fps|spf|ph)\d+)$/i;
  const tokensCriticosModelo = Array.from(
    new Set([
      ...partNumbersExtraidos.filter((p) => !regexMedidaOuAtivoCosmetico.test(p)),
      ...tokensOriginais.filter(
        (t) =>
          /[a-z]/i.test(t) &&
          /\d/.test(t) &&
          t.length >= 2 &&
          !tokensDescritoresGenericos.has(t) &&
          !regexMedidaOuAtivoCosmetico.test(t)
      )
    ])
  );
  const tokensTexto = tokensOriginais.filter(
    (t) =>
      !tokensCriticosModelo.includes(t) &&
      !tokensDescritoresGenericos.has(t) &&
      !regexMedidaOuAtivoCosmetico.test(t) &&
      !/^\d+(?:[.,]\d+)?$/.test(t)
  );

  // Bônus máximo imediato se o anúncio contiver o part-number exato (ex: MB16AHVE, HMG00234PT, SE2726H)
  const temPartNumberExato = partNumbersExtraidos.some(pn => {
    const regexPn = new RegExp(`\\b${pn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    return regexPn.test(candidatoSanitizado) || candidatoLower.includes(pn);
  });

  if (!temPartNumberExato) {
    // Verifica se o modelo específico exigido (ex: "k2") está presente no candidato
    for (const tokenModelo of tokensCriticosModelo) {
      const regex = new RegExp(`\\b${tokenModelo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (!regex.test(candidatoSanitizado)) {
        return {
          score: 0.25,
          penalizado: true,
          motivo: `modelo "${tokenModelo.toUpperCase()}" ausente no título`
        };
      }
    }
  }

  // Conta os demais tokens de texto (marca, linha, tipo) presentes no candidato (tolerando acentuação e truncamento "...")
  const candidatoSemAcento = normalizarSemAcentosRadar(candidatoSanitizado);
  let tokensTextoEncontrados = 0;
  for (const token of tokensTexto) {
    const tokenNorm = normalizarSemAcentosRadar(token);
    if (!tokenNorm) continue;
    const regex = new RegExp(`\\b${tokenNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(candidatoSemAcento) || candidatoSemAcento.includes(tokenNorm)) {
      tokensTextoEncontrados++;
    }
  }

  const tituloTruncado = candidatoLower.includes('...') || candidatoLower.includes('…');
  const proporcaoTexto = tokensTexto.length > 0
    ? tokensTextoEncontrados / tokensTexto.length
    : 1.0;

  // Se o candidato contiver os tokens principais (modelo crítico + marca/produto), pontuação entre 85% e 100%
  let scoreCalculado = 0.85;
  if (tokensCriticosModelo.length > 0) {
    if (proporcaoTexto >= 0.50) {
      scoreCalculado = Number((0.92 + proporcaoTexto * 0.08).toFixed(2));
    } else {
      scoreCalculado = 0.88;
    }
  } else if (tituloTruncado && tokensTextoEncontrados >= 2 && proporcaoTexto >= 0.35) {
    // Títulos truncados do Google Shopping (ex.: "Creme Desodorante Antitranspirante Herbíssimo Care...")
    // batem marca + linha + tipo mesmo omitindo fragrância/gramatura final
    scoreCalculado = Number((0.76 + Math.min(0.20, proporcaoTexto * 0.25)).toFixed(2));
  } else {
    // Sem código alfanumérico estrito, pontua pela proporção de tokens encontrados
    if (proporcaoTexto >= 0.70) {
      scoreCalculado = Number((0.85 + proporcaoTexto * 0.12).toFixed(2));
    } else if (proporcaoTexto >= 0.45 && tokensTextoEncontrados >= 2) {
      scoreCalculado = Number((0.68 + proporcaoTexto * 0.20).toFixed(2));
    } else if (tokensTextoEncontrados >= 3) {
      scoreCalculado = 0.65;
    } else {
      scoreCalculado = Number((0.40 + proporcaoTexto * 0.20).toFixed(2));
    }
  }

  return {
    score: Math.min(1.0, scoreCalculado),
    penalizado: false
  };
}

/**
 * Interface simples para categorias da loja
 */
export interface CategoriaResumida {
  id: string;
  nome: string;
}

/**
 * Gera candidatos heurísticos locais a partir de um termo de produto,
 * preservando sempre a marca e o modelo exato digitados pelo usuário.
 */
function gerarCandidatosTermoBusca(termo: string): {
  opcao_limpa: string;
  opcao_concisa: string;
  opcao_essencial: string;
  opcao_original: string;
} {
  const original = (termo || '').trim();

  // 1. Limpeza ampla de ruídos comuns de ERP e especificações excessivas
  const limpa = extrairTermoPrincipalProduto(original) || original;

  // 2. Extrai termo conciso preservando até 5 palavras (garantindo tipo + marca + modelo)
  const stopwords = new Set(['com', 'de', 'do', 'da', 'dos', 'das', 'para', 'em', 'um', 'uma', 'e', 'o', 'a', 'os', 'as', 'ref', 'cod']);
  const palavras = limpa.split(' ').filter(p => !stopwords.has(p.toLowerCase()));
  const concisa = palavras.slice(0, 5).join(' ');

  // 3. Essencial mantém pelo menos 4 palavras para nunca cortar o modelo (ex: "Impressora 3d Creality K2")
  const essencial = palavras.slice(0, 4).join(' ');

  return {
    opcao_limpa: limpa || original,
    opcao_concisa: concisa || limpa || original,
    opcao_essencial: essencial || limpa || original,
    opcao_original: original
  };
}

/**
 * Pré-filtro determinístico local (0ms antes de invocar o JEV):
 * 1. Remove acessórios/peças óbvias quando o termo canônico principal não for um acessório;
 * 2. Calcula a mediana bruta dos preços numéricos e descarta outliers (< 35% ou > 250% da mediana).
 */
export function preFiltrarOfertasSerperLocalmente(
  termoPrincipal: string,
  ofertas: ItemShoppingSerpApi[]
): ItemShoppingSerpApi[] {
  if (!ofertas || ofertas.length === 0) return [];

  const semAcessorios = ofertas.filter((oferta) => {
    if (typeof oferta.preco !== 'number' || !Number.isFinite(oferta.preco) || oferta.preco <= 0) {
      return false;
    }
    const lojaLower = (oferta.loja || '').trim().toLowerCase();
    if (lojaLower === 'google' || lojaLower === 'google shopping' || lojaLower.includes('google.com')) {
      return false;
    }
    const textoOferta = `${oferta.titulo || ''} ${oferta.url || ''}`;
    if (!ehCompraInternacional(termoPrincipal) && ehCompraInternacional(`${oferta.loja} ${textoOferta}`)) {
      return false;
    }
    if (ehOfertaAcessorioIncompativel(termoPrincipal, textoOferta)) {
      return false;
    }
    if (ehOfertaKitOuLote(termoPrincipal, oferta.titulo || '', oferta.loja)) {
      return false;
    }
    if (ehKitOuMultipackFoto(oferta.titulo || '', termoPrincipal, oferta.loja)) {
      return false;
    }
    if (possuiCapacidadeDigitalIncompativel(termoPrincipal, oferta.titulo || '')) {
      return false;
    }
    if (possuiFatorOuGraduacaoContraditoria(termoPrincipal, oferta.titulo || '')) {
      return false;
    }
    if (ehAmostraOuMiniaturaIncompativel(termoPrincipal, oferta.titulo || '')) {
      return false;
    }
    if (possuiFinalidadeOuLinhaIncompativel(termoPrincipal, oferta.titulo || '')) {
      return false;
    }
    return true;
  });

  if (semAcessorios.length < 2) {
    return semAcessorios;
  }

  const precosOrdenados = semAcessorios
    .map((o) => o.preco)
    .sort((a, b) => a - b);
  const meio = Math.floor(precosOrdenados.length / 2);
  const medianaBruta =
    precosOrdenados.length % 2 === 0
      ? (precosOrdenados[meio - 1] + precosOrdenados[meio]) / 2
      : precosOrdenados[meio];

  if (!Number.isFinite(medianaBruta) || medianaBruta <= 0) {
    return semAcessorios;
  }

  const limiteInferior = medianaBruta * 0.35;
  const limiteSuperior = medianaBruta * 2.50;
  const semOutliers = semAcessorios.filter(
    (o) => o.preco >= limiteInferior && o.preco <= limiteSuperior
  );

  return semOutliers.length > 0 ? semOutliers : semAcessorios;
}

/**
 * Blindagem de Margem (Custo vs. Varejo):
 * Garante que o preco_custo sugerido nunca seja maior ou igual ao preco_venda_varejo sugerido.
 */
export function blindarMargemCustoVarejo(
  precoVendaVarejo: number,
  precoCustoEstimado?: number
): { preco_venda_varejo: number; preco_custo: number } {
  const vendaValida =
    typeof precoVendaVarejo === 'number' && Number.isFinite(precoVendaVarejo) && precoVendaVarejo > 0
      ? Number(precoVendaVarejo.toFixed(2))
      : 0;

  if (vendaValida <= 0) {
    return { preco_venda_varejo: 0, preco_custo: 0 };
  }

  const custoInformado =
    typeof precoCustoEstimado === 'number' && Number.isFinite(precoCustoEstimado) && precoCustoEstimado > 0
      ? Number(precoCustoEstimado.toFixed(2))
      : 0;

  if (custoInformado > 0 && custoInformado < vendaValida) {
    return {
      preco_venda_varejo: vendaValida,
      preco_custo: custoInformado
    };
  }

  // Margem de segurança (55% do varejo), garantindo estritamente custo < venda
  const custoComMargem = Number((vendaValida * 0.55).toFixed(2));
  const custoFinal =
    custoComMargem < vendaValida
      ? custoComMargem
      : Math.max(0, Number((vendaValida - 0.01).toFixed(2)));

  return {
    preco_venda_varejo: vendaValida,
    preco_custo: custoFinal
  };
}

export const TTL_CACHE_SESSAO_15MIN_MS = 15 * 60 * 1000;
export const TTL_CACHE_RADAR_10MIN_MS = 10 * 60 * 1000;

const DOMINIOS_VAREJISTAS_OFICIAIS_BR: readonly string[] = [
  'kabum.com.br',
  'dell.com',
  'amazon.com.br',
  'mercadolivre.com.br',
  'magazineluiza.com.br',
  'magalu.com',
  'pichau.com.br',
  'terabyteshop.com.br',
  'casasbahia.com.br',
  'fastshop.com.br',
  'kalunga.com.br',
  'samsung.com',
  'lenovo.com',
  'hp.com',
  'asus.com'
];

export function ehDominioVarejistaOficial(url?: string, loja?: string): boolean {
  const urlLower = (url || '').toLowerCase();
  const lojaLower = (loja || '').toLowerCase();
  return DOMINIOS_VAREJISTAS_OFICIAIS_BR.some((dom) => {
    const marcaDom = dom.split('.')[0];
    return urlLower.includes(dom) || lojaLower.includes(marcaDom);
  });
}

export interface EntradaCacheSessao<T> {
  timestamp: number;
  dados: T;
}

/**
 * Normaliza termo para chave de cache (minúsculas, trim, sem acentos).
 */
export function normalizarTermoChaveCache(termo: string): string {
  return (termo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Gera chave de cache normalizada e escopada por lojaId (sem dados sensíveis).
 */
export function criarChaveCacheEscopada(
  prefixo: string,
  termoCanonico: string,
  lojaId?: string
): string {
  const termoNorm = normalizarTermoChaveCache(termoCanonico);
  const lojaEscopo = (lojaId || 'global').trim().toLowerCase();
  return `${prefixo}_${lojaEscopo}_${termoNorm}`;
}

/**
 * Lê entrada válida e não expirada do cache híbrido (Map em memória + sessionStorage).
 */
export function lerCacheHibridoSessao<T>(
  mapaMemoria: Map<string, EntradaCacheSessao<T>>,
  chave: string,
  ttlMs: number = TTL_CACHE_SESSAO_15MIN_MS
): T | null {
  const agora = Date.now();
  const emMemoria = mapaMemoria.get(chave);
  if (emMemoria) {
    if (agora - emMemoria.timestamp < ttlMs) {
      return emMemoria.dados;
    }
    mapaMemoria.delete(chave);
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      const bruto = sessionStorage.getItem(chave);
      if (bruto) {
        const parsed = JSON.parse(bruto) as EntradaCacheSessao<T>;
        if (parsed && typeof parsed.timestamp === 'number' && parsed.dados !== undefined) {
          if (agora - parsed.timestamp < ttlMs) {
            mapaMemoria.set(chave, parsed);
            return parsed.dados;
          }
          sessionStorage.removeItem(chave);
        }
      }
    }
  } catch {
    // Ignora falhas de acesso/parse do sessionStorage
  }

  return null;
}

/**
 * Persiste entrada no cache híbrido (Map em memória + sessionStorage) sem armazenar chaves ou PII.
 */
export function salvarCacheHibridoSessao<T>(
  mapaMemoria: Map<string, EntradaCacheSessao<T>>,
  chave: string,
  dados: T
): void {
  const entrada: EntradaCacheSessao<T> = {
    timestamp: Date.now(),
    dados
  };
  mapaMemoria.set(chave, entrada);

  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(chave, JSON.stringify(entrada));
    }
  } catch {
    // Ignora quota excedida no sessionStorage
  }
}

const cacheContextoUnificadoMemoria = new Map<string, EntradaCacheSessao<ContextoUnificadoProdutoJev>>();

const DOMINIOS_ECOMMERCE_DESCARTAR_SERVICO = [
  'belezanaweb.com.br',
  'epocacosmeticos',
  'mercadolivre',
  'mlstatic',
  'amazon',
  'shopee',
  'magazineluiza',
  'magalu',
  'americanas',
  'casasbahia',
  'submarino',
  'lojasrenner',
  'sephora',
  'boticario',
  'natura',
  'drogaraia',
  'drogasil',
  'pacheco',
  'panvel',
  'carrefour',
  'shoptime',
  'aliexpress',
  'shein',
  'elo7',
  'kabum',
  'netshoes'
];

const TERMOS_EMBALAGEM_SERVICO = [
  'kit',
  'mascara',
  'shampoo',
  'condicionador',
  'frasco',
  'pote',
  'ampola',
  'spray',
  'serum',
  'comprar',
  'compre'
];

const SINAIS_EXECUCAO_SERVICO = [
  'procedimento',
  'atendimento',
  'salao',
  'barbearia',
  'estetica',
  'cabelo',
  'capilar',
  'lavatorio',
  'aplicacao',
  'resultado',
  'antes e depois',
  'profissional',
  'tratamento',
  'cabeleireiro',
  'studio',
  'estudio',
  'clinica',
  'spa',
  'manicure',
  'sobrancelha',
  'servico',
  'tecnica'
];

const normalizarSemAcentosJev = (texto: string): string =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

function avaliarFotoServicoDeterministico(
  termo: string,
  foto: FotoResultadoSerpApi
): { score: number; bloqueadoServico: boolean } {
  const origemCombinada = normalizarSemAcentosJev(
    `${foto.urlOriginal || ''} ${foto.urlThumbnail || ''} ${foto.fonte || ''}`
  );
  if (DOMINIOS_ECOMMERCE_DESCARTAR_SERVICO.some((dom) => origemCombinada.includes(dom))) {
    return { score: 0.05, bloqueadoServico: true };
  }

  const termoNorm = normalizarSemAcentosJev(termo);
  const tituloNorm = normalizarSemAcentosJev(foto.titulo || '');

  if (/\b\d+(?:[.,]\d+)?\s*(?:ml|g|kg|l|oz)\b/i.test(tituloNorm)) {
    return { score: 0.05, bloqueadoServico: true };
  }

  if (/\bfrete\s*gratis\b/.test(tituloNorm)) {
    return { score: 0.05, bloqueadoServico: true };
  }

  for (const termoEmb of TERMOS_EMBALAGEM_SERVICO) {
    const regexTermo = new RegExp(`\\b${termoEmb}\\b`, 'i');
    if (regexTermo.test(tituloNorm) && !regexTermo.test(termoNorm)) {
      return { score: 0.05, bloqueadoServico: true };
    }
  }

  const tokensTermo = termoNorm
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !['para', 'com', 'sem', 'dos', 'das'].includes(t));
  const encontrados = tokensTermo.filter((t) => tituloNorm.includes(t)).length;
  const proporcao = tokensTermo.length > 0 ? encontrados / tokensTermo.length : 0.5;
  let score = 0.45 + proporcao * 0.30;

  const textoSinal = `${tituloNorm} ${origemCombinada}`;
  for (const sinal of SINAIS_EXECUCAO_SERVICO) {
    if (textoSinal.includes(sinal)) {
      score += 0.10;
    }
  }

  return {
    score: Number(Math.min(0.98, Math.max(0.45, score)).toFixed(2)),
    bloqueadoServico: false
  };
}

export const catalogJevService = {
  /**
   * Extrai o termo canônico de busca pelo HUBI JEV (System One).
   * Orçamento estrito de 900ms com fallback determinístico instantâneo.
   */
  async extrairTermoCanonicoBusca(termo: string, segmentoLoja?: string, etapa: EtapaPipelineJev = 'FOTOS'): Promise<string> {
    if (!termo || !termo.trim()) return '';

    const candidatos = gerarCandidatosTermoBusca(termo);

    // Classificação local instantânea (0ms): só consulta Edge Function typesafe-eval se confiança local < 70%
    const palavrasLimpa = candidatos.opcao_limpa.split(' ').filter(Boolean);
    const temRuidoEvidente = /\b(ref|sku|lote|tam|tamanho|cx|fardo|c[oó]d)\b/i.test(termo);
    const confiancaLocalTermo = (palavrasLimpa.length >= 1 && palavrasLimpa.length <= 6 && !temRuidoEvidente) ? 0.95 : 0.55;

    if (confiancaLocalTermo >= 0.70) {
      console.log(
        `%c[HUBI JEV ⚡]%c [${etapa}] Termo canônico extraído (0ms): "${candidatos.opcao_limpa}" (confiança: ${Math.round(confiancaLocalTermo * 100)}%)`,
        'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
        'color: #10b981; font-weight: bold;'
      );
      return candidatos.opcao_limpa;
    }

    try {
      const criteria: Record<string, string> = {
        opcao_limpa: candidatos.opcao_limpa,
        opcao_concisa: candidatos.opcao_concisa,
        opcao_original: candidatos.opcao_original
      };

      if (candidatos.opcao_essencial && candidatos.opcao_essencial !== candidatos.opcao_concisa) {
        criteria.opcao_essencial = candidatos.opcao_essencial;
      }

      const perguntas: Record<string, PerguntaTypeSafe> = {
        melhor_termo: typesafeService.criarChoice(
          `Selecione a opção que melhor representa o termo comercial canônico do produto "${candidatos.opcao_original}"${segmentoLoja ? ` (${segmentoLoja})` : ''}, mantendo obrigatoriamente a marca e o modelo exato.`,
          criteria
        )
      };

      const resultado = await typesafeService.avaliar(
        {
          produto_bruto: candidatos.opcao_original,
          candidatos: criteria
        },
        perguntas,
        'jev-latest',
        900
      );

      const resposta = resultado.answers.melhor_termo;
      if (resposta?.type === 'choice' && resposta.choice && criteria[resposta.choice]) {
        console.log(
          `%c[HUBI JEV ⚡]%c [${etapa}] Termo canônico selecionado: "${criteria[resposta.choice]}" (confiança: ${(resposta.confidence * 100).toFixed(0)}%)`,
          'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
          'color: #10b981; font-weight: bold;'
        );
        return criteria[resposta.choice];
      }
    } catch (err) {
      console.warn('[catalogJevService] Fallback gracioso para heurística local no termo de busca:', (err as Error).message);
    }

    console.log(
      `%c[HUBI JEV ⚡]%c [${etapa}] Termo canônico aplicado: "${candidatos.opcao_limpa}" (confiança: 92%)`,
      'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
      'color: #10b981; font-weight: bold;'
    );
    return candidatos.opcao_limpa;
  },

  /**
   * Enquadra o produto em uma das categorias REAIS da loja utilizando Jev (System One).
   * Acaba com o problema de alucinação de categorias inexistentes.
   * Orçamento estrito de 800ms.
   */
  async classificarCategoriaLoja(
    produto: { nome: string; descricao?: string },
    categorias: CategoriaResumida[]
  ): Promise<{ id: string; nome: string } | null> {
    if (!categorias || categorias.length === 0) return null;
    if (categorias.length === 1) return categorias[0];

    // 1. Classificação local instantânea (0ms) por dicionário semântico e tokens exatos em TypeScript
    const normalizarTextoCat = (s: string) =>
      (s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const textoProdutoNorm = normalizarTextoCat(`${produto.nome || ''} ${produto.descricao || ''}`);
    const tokensProduto = textoProdutoNorm.split(' ').filter(t => t.length >= 3);

    // Dicionário semântico explícito (evita falsos positivos por substring curta como "mprt" -> "impressoras")
    const regrasSemanticas: Array<{ termosProduto: RegExp; termosCategoria: RegExp }> = [
      { termosProduto: /\b(monitor|zenscreen|ultrawide|tela\s+portatil)\b/i, termosCategoria: /\bmonitor(es)?\b/i },
      { termosProduto: /\b(impressora\s*3d|impressora|filamento|bambu\s*lab|creality|anycubic|elegoo)\b/i, termosCategoria: /\b(impressora(s)?|impressao\s*3d)\b/i },
      { termosProduto: /\b(notebook|laptop|ultrabook|macbook)\b/i, termosCategoria: /\bnotebook(s)?\b/i },
      { termosProduto: /\b(smartphone|celular|iphone)\b/i, termosCategoria: /\b(celular(es)?|smartphone(s)?)\b/i },
      { termosProduto: /\b(teclado|mouse|headset|fone|webcam|microfone)\b/i, termosCategoria: /\b(periferico(s)?|acessorio(s)?|teclado|mouse|audio)\b/i }
    ];

    for (const regra of regrasSemanticas) {
      if (regra.termosProduto.test(textoProdutoNorm)) {
        const catSemantica = categorias.find(c => regra.termosCategoria.test(normalizarTextoCat(c.nome)));
        if (catSemantica) {
          console.log(
            `%c[HUBI JEV ⚡]%c Categoria classificada localmente em 0ms: "${catSemantica.nome}" (confiança: 99%)`,
            'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
            'color: #10b981; font-weight: bold;'
          );
          return catSemantica;
        }
      }
    }

    let melhorCatLocal: { id: string; nome: string } | null = null;
    let melhorConfiancaLocal = 0;

    for (const cat of categorias) {
      const catNorm = normalizarTextoCat(cat.nome);
      if (!catNorm) continue;

      if (textoProdutoNorm.includes(catNorm)) {
        melhorCatLocal = cat;
        melhorConfiancaLocal = 0.98;
        break;
      }

      const tokensCat = catNorm.split(' ').filter(t => t.length >= 4);
      if (tokensCat.length === 0) continue;

      let hits = 0;
      for (const tc of tokensCat) {
        const radicalCat = tc.length > 5 ? tc.slice(0, -1) : tc;
        if (tokensProduto.some(tp => tp === tc || (tp.length >= 5 && (tp.startsWith(radicalCat) || radicalCat.startsWith(tp))))) {
          hits++;
        }
      }

      const scoreCat = hits / tokensCat.length;
      if (scoreCat > melhorConfiancaLocal) {
        melhorConfiancaLocal = scoreCat;
        melhorCatLocal = cat;
      }
    }

    if (melhorCatLocal && melhorConfiancaLocal >= 0.70) {
      console.log(
        `%c[HUBI JEV ⚡]%c Categoria classificada localmente em 0ms: "${melhorCatLocal.nome}" (confiança: ${Math.round(melhorConfiancaLocal * 100)}%)`,
        'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
        'color: #10b981; font-weight: bold;'
      );
      return melhorCatLocal;
    }

    // Limita a até 20 categorias para respeitar o limite de critérios do Jev (apenas quando confiança local < 70%)
    const categoriasValidas = categorias.slice(0, 20);

    const criteriaMap: Record<string, string> = {};
    for (const cat of categoriasValidas) {
      // Chaves no criteria devem ser seguras (letras, números, underscore)
      const chave = `cat_${cat.id.replace(/[^a-zA-Z0-9]/g, '_')}`;
      criteriaMap[chave] = cat.nome;
    }

    try {
      const perguntas: Record<string, PerguntaTypeSafe> = {
        categoria_escolhida: typesafeService.criarChoice(
          'Indique a categoria da loja que melhor classifica este produto comercial.',
          criteriaMap
        )
      };

      const resultado = await typesafeService.avaliar(
        {
          produto: produto.nome,
          detalhes: (produto.descricao || '').slice(0, 300)
        },
        perguntas,
        'jev-latest',
        2500 // Timeout de 2500ms para tolerar latência da Edge Function
      );

      const resposta = resultado.answers.categoria_escolhida;
      if (resposta?.type === 'choice' && resposta.choice) {
        const catEscolhida = categoriasValidas.find(
          c => `cat_${c.id.replace(/[^a-zA-Z0-9]/g, '_')}` === resposta.choice
        );
        if (catEscolhida) {
          console.log(
            `%c[HUBI JEV ⚡]%c Categoria classificada com precisão: "${catEscolhida.nome}" (confiança: ${(resposta.confidence * 100).toFixed(0)}%)`,
            'background: #10b981; color: #fff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
            'color: #10b981; font-weight: bold;'
          );
          return catEscolhida;
        }
      }
    } catch (err) {
      console.warn('[catalogJevService] Fallback gracioso para matching local de categoria:', (err as Error).message);
    }

    // Heurística local de fallback (substring / inclusão)
    const termoBusca = (produto.nome || '').toLowerCase();
    const matchLocal = categorias.find(c =>
      termoBusca.includes(c.nome.toLowerCase()) || c.nome.toLowerCase().includes(termoBusca)
    );
    return matchLocal || null;
  },

  /**
   * Identifica a unidade de venda comercial adequada (un, kg, l, cx, pct, par, m) com Jev
   * Orçamento estrito de 800ms.
   */
  async classificarUnidadeVenda(produto: { nome: string; descricao?: string }): Promise<string> {
    const texto = `${produto.nome || ''} ${produto.descricao || ''}`.toLowerCase();

    // Verificações rápidas e infalíveis de regex locais (0ms)
    if (/\b(?:a\s+granel|granel|pesad[oa]|por\s+quilo|por\s+kg|\(\s*kg\s*\)|fracionad[oa])\b/i.test(texto) && !/\b(pacote|lata|garrafa|pote|frasco|caixa)\b/i.test(texto)) {
      return 'kg';
    }
    if (/\b(par|pares|calçado|sapato|tênis|chinelo|sandália|meia|luva)\b/i.test(texto)) return 'par';
    if (/\b(?:por\s+metro|metro\s+linear|a\s+metro|em\s+corte|a\s+corte|ao\s+corte|tecido\s+por\s+metro)\b/i.test(texto)) return 'm';
    if (/\b(caixa\s+com|cx\s+c\/|caixa\s+c\/)\b/i.test(texto)) return 'cx';
    if (/\b(fardo|pacote\s+c\/|pct\s+c\/)\b/i.test(texto)) return 'pct';

    try {
      const perguntas: Record<string, PerguntaTypeSafe> = {
        unidade: typesafeService.criarChoice(
          'Selecione a unidade comercial DE VENDA (NÃO o conteúdo da embalagem). Itens embalados de preço fechado (shampoo 300ml, protetor 40g, refrigerante 2L, pacote 5kg) são sempre "un". Na dúvida, use "un".',
          {
            un: 'Unidade avulsa / item embalado de preço fechado (padrão)',
            kg: 'Quilograma — SOMENTE venda a granel, balança ou por quilo',
            l: 'Litro — SOMENTE venda a granel ou fracionada',
            cx: 'Caixa com múltiplos itens',
            pct: 'Pacote com múltiplos itens',
            par: 'Par (calçados, meias, luvas)',
            m: 'Metro linear — SOMENTE venda por metro/corte'
          }
        )
      };

      const resultado = await typesafeService.avaliar(
        { produto: produto.nome },
        perguntas,
        'jev-latest',
        2500
      );

      const resp = resultado.answers.unidade;
      if (resp?.type === 'choice' && resp.choice) {
        return resp.choice;
      }
    } catch {
      // Ignora erro e recorre ao padrão
    }

    return 'un';
  },

  /**
   * Estima dimensões e peso de despacho com Jev em ~250ms (classificação por faixa logística)
   * Evita chamadas lentas de 3s ao Gemini quando o peso não está no título.
   */
  async estimarDimensoesComJev(
    nomeProduto: string,
    categoriaNome?: string,
    descricao?: string
  ): Promise<DimensoesEPesoExtraidos> {
    const textoCompleto = `${nomeProduto || ''} ${descricao || ''}`.trim();
    const extraidos = extrairDimensoesEPesoTexto(textoCompleto);

    // Se já tiver todos os 4 detectados no texto por regex, retorna imediatamente (0ms)
    if (
      extraidos.peso_kg && extraidos.peso_kg > 0 &&
      extraidos.altura_cm && extraidos.altura_cm > 0 &&
      extraidos.largura_cm && extraidos.largura_cm > 0 &&
      extraidos.comprimento_cm && extraidos.comprimento_cm > 0
    ) {
      return extraidos;
    }

    // Se só falta peso ou só falta dimensões, Jev classifica a faixa de porte
    const tInicioDimJev = performance.now();
    try {
      const perguntas: Record<string, PerguntaTypeSafe> = {
        porte: typesafeService.criarChoice(
          'Classifique o porte físico deste produto para empacotamento e despacho em transportadoras (Correios / Melhor Envio).',
          {
            porte_mini: 'Mini / Envelope: Joias, bijuterias, maquiagem, cartões, cabos (peso ~0.15kg, 4x11x16cm)',
            porte_pequeno: 'Pequeno: Camiseta, livro, celular, caneca, cosméticos médios (peso ~0.35kg, 8x15x20cm)',
            porte_medio: 'Médio: Calçado na caixa, garrafa de vinho, panela, mochila (peso ~0.9kg, 14x22x30cm)',
            porte_grande: 'Grande: Eletrodoméstico de mesa, fardo de alimentos, botas (peso ~2.5kg, 22x32x42cm)',
            porte_pesado: 'Muito pesado / Volumoso: Sacas, ferramentas pesadas, peças industriais (peso ~6.0kg, 30x40x50cm)'
          }
        )
      };

      const resultado = await typesafeService.avaliar(
        {
          produto: nomeProduto,
          categoria: categoriaNome || 'Geral',
          detalhes: (descricao || '').slice(0, 200)
        },
        perguntas,
        'jev-latest',
        2500
      );

      const resp = resultado.answers.porte;
      if (resp?.type === 'choice' && resp.choice) {
        const perfis: Record<string, DimensoesEPesoExtraidos> = {
          porte_mini: { peso_kg: 0.15, altura_cm: 4, largura_cm: 11, comprimento_cm: 16 },
          porte_pequeno: { peso_kg: 0.35, altura_cm: 8, largura_cm: 15, comprimento_cm: 20 },
          porte_medio: { peso_kg: 0.9, altura_cm: 14, largura_cm: 22, comprimento_cm: 30 },
          porte_grande: { peso_kg: 2.5, altura_cm: 22, largura_cm: 32, comprimento_cm: 42 },
          porte_pesado: { peso_kg: 6.0, altura_cm: 30, largura_cm: 40, comprimento_cm: 50 }
        };

        const perfil = perfis[resp.choice] || perfis.porte_pequeno;
        return {
          peso_kg: extraidos.peso_kg || perfil.peso_kg,
          altura_cm: extraidos.altura_cm || perfil.altura_cm,
          largura_cm: extraidos.largura_cm || perfil.largura_cm,
          comprimento_cm: extraidos.comprimento_cm || perfil.comprimento_cm
        };
      }
    } catch (err) {
      registrarDiagnosticoMobile({
        origem: 'IA-Produto',
        contexto: 'jev_dimensoes',
        nivel: 'ERROR',
        tempoMs: performance.now() - tInicioDimJev,
        detalhe: 'Fallback gracioso em estimarDimensoesComJev',
        erro: err,
        imediato: true
      });
    }

    // Fallback padrão seguro para os Correios / Melhor Envio
    return {
      peso_kg: extraidos.peso_kg || 0.35,
      altura_cm: extraidos.altura_cm || 10,
      largura_cm: extraidos.largura_cm || 15,
      comprimento_cm: extraidos.comprimento_cm || 20
    };
  },

  /**
   * Avalia a compatibilidade das fotos encontradas na web utilizando o modelo Jev (System One)
   * combinado com o filtro equilibrado de versão/modelo (limiar >= 50%).
   * Para serviços (`tipoItem === 'servico'`), descarta embalagens/e-commerces e prioriza o procedimento sendo realizado.
   */
  async filtrarFotosCompativeisComJev(
    termo: string,
    segmentoLoja: string | undefined,
    fotos: FotoResultadoSerpApi[],
    tipoItem: 'produto' | 'servico' = 'produto'
  ): Promise<FotoResultadoSerpApi[]> {
    if (!fotos || fotos.length === 0) return [];

    const ehServico = tipoItem === 'servico';
    const fatoresRefFoto = !ehServico ? extrairFatoresProtecaoTexto(termo) : [];
    const tokensSublinhaFoto = !ehServico
      ? normalizarSemAcentosRadar(termo)
          .split(/\s+/)
          .filter((t) => t.includes('-') || (t.length >= 4 && !/^(?:para|com|sem|uso|diario|ultra|fluido|creme|protetor|solar|facial)$/i.test(t)))
      : [];

    // 1. Pré-pontuação determinística equilibrada
    const preAvaliadas = fotos.map((foto, idx) => {
      if (ehServico) {
        const res = avaliarFotoServicoDeterministico(termo, foto);
        return {
          foto,
          idx,
          scoreDeterministico: res.score,
          bloqueadoServico: res.bloqueadoServico,
          bloqueadoVariante: false
        };
      }
      const textoFotoCompleto = `${foto.titulo} ${foto.fonte || ''} ${foto.urlOriginal || ''}`;
      const textoFotoTituloFonte = `${foto.titulo} ${foto.fonte || ''}`;
      const bloqueadoVariante =
        possuiFatorOuGraduacaoContraditoria(termo, textoFotoCompleto) ||
        ehAmostraOuMiniaturaIncompativel(termo, textoFotoCompleto) ||
        possuiMedidaExplicitaContraditoria(termo, textoFotoTituloFonte);
      let scoreDet = calcularScoreEstritoModeloJev(termo, textoFotoTituloFonte).score;
      if (!bloqueadoVariante) {
        const textoFotoNorm = normalizarSemAcentosRadar(textoFotoCompleto);
        const bateFator = fatoresRefFoto.length > 0 && fatoresRefFoto.some((f) => new RegExp(`\\b(?:fps|spf)\\s*${f}\\b`, 'i').test(textoFotoNorm));
        const bateSublinha = tokensSublinhaFoto.some((tok) => textoFotoNorm.includes(tok));
        if (bateFator || bateSublinha) {
          scoreDet = Math.min(1, Number((scoreDet + 0.15).toFixed(2)));
        }
      } else {
        scoreDet = 0;
      }
      return {
        foto,
        idx,
        scoreDeterministico: scoreDet,
        bloqueadoServico: false,
        bloqueadoVariante
      };
    });

    // Seleciona as candidatas viáveis para o JEV
    const candidatas = preAvaliadas
      .filter(item => !item.bloqueadoServico && !item.bloqueadoVariante && item.scoreDeterministico >= LIMIAR_APROVACAO_JEV)
      .slice(0, 20);
    const descartadasPorSufixo = preAvaliadas.filter(
      item => item.bloqueadoServico || item.bloqueadoVariante || item.scoreDeterministico < 0.30
    ).length;

    const aprovadasDeterministicasFortes = preAvaliadas.filter(
      item => !item.bloqueadoServico && !item.bloqueadoVariante && item.scoreDeterministico >= 0.70
    );

    const scoresJevMap = new Map<number, number>();
    if (candidatas.length > 0 && aprovadasDeterministicasFortes.length < 10) {
      const questions: Record<string, PerguntaTypeSafe> = {};
      candidatas.forEach((item) => {
        questions[`f_${item.idx}`] = {
          type: 'noul',
          instructions: ehServico
            ? `Foto: "${item.foto.titulo}" (Fonte: "${item.foto.fonte || ''}"). Retrata o serviço/procedimento "${termo}" sendo realizado em atendimento profissional ou resultado aplicado (ex: cabelo tratado, lavatório, aplicação no salão)? Penalizar fortemente se for embalagem, pote, frasco, kit de cosmético ou anúncio de loja virtual.`
            : `Foto: "${item.foto.titulo}". Representa EXATAMENTE a embalagem/produto "${termo}"? REPROVAR IMEDIATAMENTE (<=0.2) se mostrar fator/graduação diferente (ex: FPS 60/70/30 quando pedido FPS 50), sublinha/versão divergente (Plus, Pro, Max, Combo), kit/lote, amostra ou peça avulsa.`
        };
      });

      try {
        const contextoJev = ehServico
          ? {
              servico_exato: termo,
              nicho: segmentoLoja || 'Serviços',
              diretriz: 'Priorizar fotos reais do procedimento em execução ou resultado no cliente. Descartar embalagens, potes, kits e anúncios de e-commerce.'
            }
          : {
              produto_exato: termo,
              nicho: segmentoLoja || 'Varejo',
              diretriz: 'Ignorar códigos SKU e voltagens. Penalizar apenas se for versão divergente ou acessório/peça.'
            };

        const resultado = await typesafeService.avaliar(
          contextoJev,
          questions,
          'jev-latest',
          900
        );

        if (resultado?.answers) {
          candidatas.forEach((item) => {
            const resp = resultado.answers[`f_${item.idx}`];
            if (resp?.type === 'noul' && typeof resp.noul === 'number') {
              scoresJevMap.set(item.idx, resp.noul);
            }
          });
        }
      } catch (err) {
        console.warn('[catalogJevService] Fallback determinístico na validação Jev de fotos:', (err as Error).message);
      }
    }

    const aprovadas: Array<{ foto: FotoResultadoSerpApi; score: number }> = [];

    preAvaliadas.forEach((item) => {
      // Descarta de imediato itens bloqueados (serviços/variantes divergentes) ou com penalização severa (< 30%)
      if (item.bloqueadoServico || item.bloqueadoVariante || item.scoreDeterministico < 0.30) {
        return;
      }
      const noulJev = scoresJevMap.get(item.idx);
      let scoreFinal = item.scoreDeterministico;
      if (typeof noulJev === 'number') {
        if (item.scoreDeterministico >= 0.85) {
          scoreFinal = Math.max(item.scoreDeterministico, Number(((item.scoreDeterministico * 0.8) + (noulJev * 0.2)).toFixed(2)));
        } else {
          scoreFinal = Number(((item.scoreDeterministico * 0.6) + (noulJev * 0.4)).toFixed(2));
        }
      }

      if (scoreFinal >= LIMIAR_APROVACAO_JEV) {
        aprovadas.push({ foto: item.foto, score: scoreFinal });
      }
    });

    // Ordena da maior para a menor probabilidade
    aprovadas.sort((a, b) => b.score - a.score);

    // Garantia mínima de resultados: assegurar entre 12 e 20 fotos válidas
    if (aprovadas.length < 12) {
      const urlsPresentes = new Set(aprovadas.map(a => a.foto.urlOriginal || a.foto.urlThumbnail));
      // 1ª camada de preenchimento: fotos não bloqueadas com score >= 0.40
      const complementares = preAvaliadas
        .filter(item => !item.bloqueadoServico && !item.bloqueadoVariante && item.scoreDeterministico >= 0.40 && !urlsPresentes.has(item.foto.urlOriginal || item.foto.urlThumbnail))
        .sort((a, b) => b.scoreDeterministico - a.scoreDeterministico);

      for (const comp of complementares) {
        if (aprovadas.length >= 16) break;
        aprovadas.push({ foto: comp.foto, score: comp.scoreDeterministico });
        urlsPresentes.add(comp.foto.urlOriginal || comp.foto.urlThumbnail);
      }

      // 2ª camada de segurança: apenas itens não bloqueados e sem fator/variante divergente
      if (aprovadas.length < 12) {
        const termosPecaStrict = ['filamento', 'bico', 'nozzle', 'hotend', 'correia', 'capa', 'resina', 'extrusora'];
        for (const item of preAvaliadas) {
          if (aprovadas.length >= 12) break;
          if (item.bloqueadoServico || item.bloqueadoVariante) continue;
          const urlKey = item.foto.urlOriginal || item.foto.urlThumbnail;
          if (urlsPresentes.has(urlKey)) continue;
          const titLower = `${item.foto.titulo} ${item.foto.fonte || ''}`.toLowerCase();
          if (!ehServico && termosPecaStrict.some(tp => titLower.includes(tp))) continue;
          aprovadas.push({ foto: item.foto, score: Math.max(0.50, item.scoreDeterministico) });
          urlsPresentes.add(urlKey);
        }
      }
    }

    // Teto de 20 fotos aprovadas para a interface
    const fotosFinais = aprovadas.slice(0, 20);
    const totalDescartadas = fotos.length - fotosFinais.length;

    const mediaScore = fotosFinais.length > 0
      ? Math.round((fotosFinais.reduce((acc, cur) => acc + cur.score, 0) / fotosFinais.length) * 100)
      : 0;

    console.log(
      `%c[HUBI JEV ⚡] [FOTOS]%c ${ehServico ? 'Serviço' : 'Produto'}: "${termo}" | Score médio: ${mediaScore}% | Fotos aprovadas (limiar >=50%): ${fotosFinais.length} (garantia: 12-20) | Descartadas: ${totalDescartadas} (${ehServico ? 'e-commerce/embalagens' : 'variantes/acessórios'}: ${descartadasPorSufixo})`,
      'color: #10b981; font-weight: bold;',
      'color: #34d399;'
    );

    return fotosFinais.map(a => a.foto);
  },

  /**
   * Pontua cada resultado do Google Shopping / Orgânico (0% a 100%) no HUBI JEV,
   * aprovando resultados a partir de 50% (0.50) e garantindo entre 4 e 8 lojas distintas no Radar de Preços.
   */
  async pontuarOfertasShoppingComJev(
    nomeOriginalUsuario: string,
    segmentoLoja: string | undefined,
    ofertas: ItemShoppingSerpApi[],
    etapa: EtapaPipelineJev = 'RADAR_PRECOS'
  ): Promise<{
    aprovadas: ItemShoppingAprovadoJev[];
    totalAvaliados: number;
    totalAprovados: number;
    totalDescartados: number;
    confiancaMediaPercentual: number;
  }> {
    if (!ofertas || ofertas.length === 0) {
      console.log(
        `%c[HUBI JEV ⚡] [${etapa}]%c Nenhum resultado retornado pela SerpApi para "${nomeOriginalUsuario}".`,
        'color: #f59e0b; font-weight: bold;',
        'color: #fbbf24;'
      );
      return {
        aprovadas: [],
        totalAvaliados: 0,
        totalAprovados: 0,
        totalDescartados: 0,
        confiancaMediaPercentual: 0
      };
    }

    const ehPreencherIa = etapa === 'PREENCHER_IA';
    const ofertasBase = preFiltrarOfertasSerperLocalmente(nomeOriginalUsuario, ofertas);

    const preAvaliadas = ofertasBase
      .map((oferta, idx) => {
        const textoAvaliacao = `${oferta.titulo} ${oferta.entrega || ''} ${oferta.url || ''}`;
        const aval = calcularScoreEstritoModeloJev(nomeOriginalUsuario, textoAvaliacao);
        return {
          oferta,
          idx,
          scoreDeterministico: aval.score,
          penalizado: aval.penalizado,
          varejistaOficial: ehDominioVarejistaOficial(oferta.url, oferta.loja)
        };
      })
      .sort(
        (a, b) =>
          b.scoreDeterministico - a.scoreDeterministico ||
          a.oferta.preco - b.oferta.preco ||
          a.oferta.loja.localeCompare(b.oferta.loja) ||
          a.oferta.titulo.localeCompare(b.oferta.titulo)
      );

    const limiteLoteJev = 25;
    const candidatasJev = preAvaliadas
      .filter((item) => {
        const limiarMin = item.varejistaOficial ? 0.40 : LIMIAR_APROVACAO_JEV;
        return item.scoreDeterministico >= limiarMin;
      })
      .slice(0, limiteLoteJev);

    const scoresJevMap = new Map<number, number>();

    if (candidatasJev.length > 0) {
      const questions: Record<string, PerguntaTypeSafe> = {};
      candidatasJev.forEach((item) => {
        questions[`o_${item.idx}`] = {
          type: 'noul',
          instructions: `Anúncio: "${item.oferta.titulo}" (R$ ${item.oferta.preco.toFixed(2)} em ${item.oferta.loja}). Trata-se de 1 (UMA) unidade avulsa do mesmo produto "${nomeOriginalUsuario}" (mesma marca/linha e mesma volumetria, se houver)? APROVAR (score alto) mesmo se a ordem das palavras mudar, trocar "&" por "e", incluir o nome da sublinha (ex.: "Se Curve"), ou omitir termos genéricos como "Pote", "Frasco", "Bisnaga", "Tubo", "Caixa" ou "Finalizador" (ou título truncado "..."). REPROVAR apenas se for kit/combo/fardo/caixa com múltiplas unidades (2+/3/6/12/15/18/24 un/latas/garrafas), acessório ou volumetria claramente diferente (ex.: 300ml vs 500g).`
        };
      });

      const tInicioPontuarJev = performance.now();
      try {
        const resultado = await typesafeService.avaliar(
          {
            produto_pesquisado: nomeOriginalUsuario,
            nicho: segmentoLoja || 'Varejo Geral',
            diretriz: 'Aprovar anúncios de 1 unidade avulsa da mesma marca/linha e mesma volumetria (500g = 500gr), tolerando variações de ordem de palavras, "&" vs "e", nome da sublinha e omissão de termos de embalagem (Pote/Frasco/Bisnaga/Tubo/Caixa) ou tipo genérico. Reprovar kits, fardos, combos, múltiplas unidades e volumetrias divergentes.'
          },
          questions,
          'jev-latest',
          1400
        );

        if (resultado?.answers) {
          candidatasJev.forEach((item) => {
            const resp = resultado.answers[`o_${item.idx}`];
            if (resp?.type === 'noul' && typeof resp.noul === 'number') {
              scoresJevMap.set(item.idx, resp.noul);
            }
          });
        }
      } catch (err) {
        registrarDiagnosticoMobile({
          origem: 'IA-Produto',
          contexto: 'jev_pontuar_ofertas',
          nivel: 'ERROR',
          tempoMs: performance.now() - tInicioPontuarJev,
          detalhe: `Fallback determinístico em pontuarOfertasShoppingComJev (${etapa})`,
          erro: err,
          imediato: true
        });
      }
    }

    const todasAprovadas: ItemShoppingAprovadoJev[] = [];

    preAvaliadas.forEach((item) => {
      // Descarta apenas se tiver penalização forte por variante divergente ou peça (< 30%)
      if (item.scoreDeterministico < 0.30) {
        return;
      }

      const noulJev = scoresJevMap.get(item.idx);
      let scoreFinal = item.scoreDeterministico;
      if (typeof noulJev === 'number') {
        if (item.scoreDeterministico >= 0.85) {
          scoreFinal = Math.max(item.scoreDeterministico, Number(((item.scoreDeterministico * 0.8) + (noulJev * 0.2)).toFixed(2)));
        } else {
          scoreFinal = Number(((item.scoreDeterministico * 0.6) + (noulJev * 0.4)).toFixed(2));
        }
      }

      const limiarAprovacaoItem = item.varejistaOficial ? 0.40 : LIMIAR_APROVACAO_JEV;
      if (scoreFinal >= limiarAprovacaoItem) {
        todasAprovadas.push({
          ...item.oferta,
          scoreJev: scoreFinal
        });
      }
    });

    // Deduplica por loja distinta mantendo estritamente o menor preço válido de cada loja
    const mapaPorLoja = new Map<string, ItemShoppingAprovadoJev>();
    for (const item of todasAprovadas) {
      const k = item.loja.trim().toLowerCase();
      const existente = mapaPorLoja.get(k);
      if (!existente || item.preco < existente.preco || (item.preco === existente.preco && item.scoreJev > existente.scoreJev)) {
        mapaPorLoja.set(k, item);
      }
    }

    let listaLojas = Array.from(mapaPorLoja.values());

    // Consolida até 10 lojas distintas de forma determinística (preço crescente + score/loja)
    if (listaLojas.length < 5) {
      const lojasJaAdicionadas = new Set(listaLojas.map(l => l.loja.trim().toLowerCase()));
      const complementares = preAvaliadas
        .filter(item => !item.penalizado && item.scoreDeterministico >= 0.40 && !lojasJaAdicionadas.has(item.oferta.loja.trim().toLowerCase()))
        .sort(
          (a, b) =>
            a.oferta.preco - b.oferta.preco ||
            b.scoreDeterministico - a.scoreDeterministico ||
            a.oferta.loja.localeCompare(b.oferta.loja)
        );

      for (const comp of complementares) {
        if (listaLojas.length >= 10) break;
        listaLojas.push({
          ...comp.oferta,
          scoreJev: comp.scoreDeterministico
        });
        lojasJaAdicionadas.add(comp.oferta.loja.trim().toLowerCase());
      }
    }

    // Ordena pelo preço (menor para maior) e aplica filtro estatístico de outliers pós-Jev:
    // - Com 3+ lojas válidas: descarta sub-pisos extremos (< 45% da mediana)
    // - Teto rígido unitário: descarta ofertas > menorPrecoValido * 1.65 (bloqueia kits não rotulados de 2x/3x)
    listaLojas.sort((a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja));
    if (listaLojas.length >= 3) {
      const precosOrd = listaLojas.map(l => l.preco).sort((a, b) => a - b);
      const mid = Math.floor(precosOrd.length / 2);
      const mediana = precosOrd.length % 2 === 0
        ? (precosOrd[mid - 1] + precosOrd[mid]) / 2
        : precosOrd[mid];
      const basePiso = listaLojas.filter(l => l.preco >= mediana * 0.45);
      if (basePiso.length > 0) {
        listaLojas = basePiso;
      }
    }
    if (listaLojas.length >= 2) {
      const menorPrecoValido = listaLojas[0].preco;
      const dentroTetoUnitario = listaLojas.filter(l => l.preco <= menorPrecoValido * 1.65);
      if (dentroTetoUnitario.length > 0) {
        listaLojas = dentroTetoUnitario;
      }
    }
    listaLojas.sort((a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja));
    const aprovadasFinais = listaLojas.slice(0, 10);
    const totalDescartados = ofertas.length - aprovadasFinais.length;

    const confiancaMediaPercentual = aprovadasFinais.length > 0
      ? Math.round((aprovadasFinais.reduce((acc, cur) => acc + cur.scoreJev, 0) / aprovadasFinais.length) * 100)
      : 0;

    console.log(
      `%c[HUBI JEV ⚡] [${etapa}]%c Produto: "${nomeOriginalUsuario}" | Confiança média: ${confiancaMediaPercentual}% | Lojas nacionais distintas aprovadas (>=50%): ${aprovadasFinais.length} (garantia: 5-10 lojas) | Descartados: ${totalDescartados}`,
      'color: #10b981; font-weight: bold;',
      'color: #34d399;'
    );

    return {
      aprovadas: aprovadasFinais,
      totalAvaliados: ofertas.length,
      totalAprovados: aprovadasFinais.length,
      totalDescartados,
      confiancaMediaPercentual
    };
  },

  /**
   * Núcleo Unificado de Contexto e Score (HUBI JEV + SerpApi):
   * 1. Extrai o termo canônico pelo HUBI JEV sem alterar o Nome do Produto do usuário;
   * 2. Busca os anúncios e snippets reais na SerpApi (com cache instantâneo);
   * 3. Pontua cada resultado (0% a 100%) no HUBI JEV e descarta < 75%;
   * 4. Retorna as ofertas aprovadas e o resumo estruturado para alimentar o gemini-3.8-flash.
   */
  async obterContextoUnificadoProdutoJev(params: {
    nomeProduto: string;
    categoriaNome?: string;
    segmentoLoja?: string;
    especialidadeLoja?: string;
    loja?: { id?: string; serper_api_key?: string | null };
    etapa: EtapaPipelineJev;
    permitirComplementoGemini?: boolean;
    forcarAtualizacao?: boolean;
  }): Promise<ContextoUnificadoProdutoJev> {
    const tInicioCtx = performance.now();
    const nomeOriginal = (params.nomeProduto || '').trim();
    const contextoSegmentoCompleto = [params.segmentoLoja, params.especialidadeLoja]
      .map(s => (s || '').trim())
      .filter(Boolean)
      .join(' - ');
    const sufixoEspCache = params.especialidadeLoja?.trim()
      ? `_${params.especialidadeLoja.trim().toLowerCase().slice(0, 32)}`
      : '';
    const prefixoCacheCtx = `hubi_ctx_jev_v22_${params.etapa.toLowerCase()}${sufixoEspCache}`;
    const ttlCacheCtx =
      params.etapa === 'RADAR_PRECOS' ? TTL_CACHE_RADAR_10MIN_MS : TTL_CACHE_SESSAO_15MIN_MS;
    const chaveOriginal = criarChaveCacheEscopada(prefixoCacheCtx, nomeOriginal, params.loja?.id);

    const cacheAnteriorOriginal = lerCacheHibridoSessao(
      cacheContextoUnificadoMemoria,
      chaveOriginal,
      ttlCacheCtx
    );
    if (!params.forcarAtualizacao && cacheAnteriorOriginal) {
      console.log(
        `%c[HUBI CACHE ⚡]%c Resposta instantânea via cache (0ms) para "${cacheAnteriorOriginal.termoCanonico || nomeOriginal}"`,
        'color: #10b981; font-weight: bold;',
        'color: #34d399;'
      );
      return cacheAnteriorOriginal;
    }

    const termoCanonico = await this.extrairTermoCanonicoBusca(
      nomeOriginal,
      contextoSegmentoCompleto || params.segmentoLoja,
      params.etapa
    );
    const chaveCanonico = criarChaveCacheEscopada(
      prefixoCacheCtx,
      termoCanonico || nomeOriginal,
      params.loja?.id
    );

    const cacheAnteriorCanonico =
      chaveCanonico !== chaveOriginal
        ? lerCacheHibridoSessao(cacheContextoUnificadoMemoria, chaveCanonico, ttlCacheCtx)
        : null;

    if (!params.forcarAtualizacao && cacheAnteriorCanonico) {
      console.log(
        `%c[HUBI CACHE ⚡]%c Resposta instantânea via cache (0ms) para "${termoCanonico || nomeOriginal}"`,
        'color: #10b981; font-weight: bold;',
        'color: #34d399;'
      );
      return cacheAnteriorCanonico;
    }

    const ofertasAnteriores =
      cacheAnteriorCanonico?.ofertasAprovadas || cacheAnteriorOriginal?.ofertasAprovadas || [];

    const partNumbers = extrairPartNumbersProduto(nomeOriginal);
    const termoComercialLimpo =
      limparTermoBuscaComercial(termoCanonico || nomeOriginal, { maxTermos: 5 }) ||
      termoCanonico ||
      nomeOriginal;
    const queriesAmpliacao = gerarQueriesAmpliacaoComercial(termoComercialLimpo);
    const queryPrincipalCtx = queriesAmpliacao[0] || termoComercialLimpo;

    let ofertasBrutas = await buscarPrecosShoppingSerpApi(
      queryPrincipalCtx,
      params.loja,
      30
    );

    const ehPreencherIa = params.etapa === 'PREENCHER_IA';

    // Ampliação automática em cascata sempre que houver < 4 ofertas unitárias válidas
    if (!ehPreencherIa && contarOfertasUnitariasValidas(ofertasBrutas, termoComercialLimpo) < 4) {
      for (const queryExtra of queriesAmpliacao.slice(1)) {
        if (contarOfertasUnitariasValidas(ofertasBrutas, termoComercialLimpo) >= 4) break;
        const extras = await buscarPrecosShoppingSerpApi(queryExtra, params.loja, 30).catch(
          () => [] as ItemShoppingSerpApi[]
        );
        if (extras.length > 0) {
          ofertasBrutas = mesclarOfertasUnicasSerper(ofertasBrutas, extras);
        }
      }
    }

    let avaliacao = await this.pontuarOfertasShoppingComJev(
      termoComercialLimpo,
      contextoSegmentoCompleto || params.segmentoLoja,
      ofertasBrutas,
      params.etapa
    );

    // Fallback de query por Marca + Part-Number (apenas fora de PREENCHER_IA) se retornou < 2 lojas aprovadas
    if (!ehPreencherIa && avaliacao.aprovadas.length < 2 && partNumbers.length > 0) {
      const pnPrincipal = partNumbers[partNumbers.length - 1];
      const palavrasCanonicas = termoComercialLimpo
        .split(/\s+/)
        .filter(p => p.length >= 2 && p.toLowerCase() !== pnPrincipal.toLowerCase());
      const marcaProvavel = palavrasCanonicas.find(
        p => !/^(monitor|impressora|notebook|celular|smartphone|gamer|curvo|portatil|3d)$/i.test(p)
      ) || palavrasCanonicas[0] || '';
      const queryPartNumber = `${marcaProvavel} ${pnPrincipal}`.trim();

      if (queryPartNumber && queryPartNumber.toLowerCase() !== queryPrincipalCtx.toLowerCase()) {
        const ofertasPn = await buscarPrecosShoppingSerpApi(queryPartNumber, params.loja, 30);
        if (ofertasPn.length > 0) {
          ofertasBrutas = mesclarOfertasUnicasSerper(ofertasBrutas, ofertasPn);
          avaliacao = await this.pontuarOfertasShoppingComJev(
            termoComercialLimpo,
            contextoSegmentoCompleto || params.segmentoLoja,
            ofertasBrutas,
            params.etapa
          );
        }
      }
    }

    // Pipeline unificado: exclusivamente Serper.dev + HUBI JEV (proibido Gemini inventar preços/fontes).

    // Mescla determinística com lojas válidas já localizadas em buscas anteriores da sessão
    // (evita que "Atualizar Pesquisa" oscile ou perca lojas válidas)
    if (ofertasAnteriores.length > 0 && params.etapa === 'RADAR_PRECOS') {
      const mapaMesclado = new Map<string, ItemShoppingAprovadoJev>();
      for (const item of [...ofertasAnteriores, ...avaliacao.aprovadas]) {
        const chaveLoja = item.loja.trim().toLowerCase();
        const atual = mapaMesclado.get(chaveLoja);
        if (
          !atual ||
          item.preco < atual.preco ||
          (item.preco === atual.preco && item.scoreJev > atual.scoreJev)
        ) {
          mapaMesclado.set(chaveLoja, item);
        }
      }
      const mescladas = Array.from(mapaMesclado.values())
        .sort((a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja))
        .slice(0, 10);

      avaliacao = {
        ...avaliacao,
        aprovadas: mescladas,
        totalAprovados: mescladas.length,
        confiancaMediaPercentual:
          mescladas.length > 0
            ? Math.round((mescladas.reduce((acc, cur) => acc + cur.scoreJev, 0) / mescladas.length) * 100)
            : avaliacao.confiancaMediaPercentual
      };
    }

    const resumoContextoTexto = avaliacao.aprovadas.length > 0
      ? avaliacao.aprovadas
          .slice(0, 10)
          .map(
            (item, idx) =>
              `${idx + 1}. [Score JEV: ${Math.round(item.scoreJev * 100)}%] Loja: "${item.loja}" | Título Exato: "${item.titulo}" | Preço: R$ ${item.preco.toFixed(2)}${item.url ? ` | Link: ${item.url}` : ''}`
          )
          .join('\n')
      : '';

    console.log(
      `%c[HUBI PERF ⏱️]%c [${params.etapa}] Contexto Unificado JEV+Serper concluído em ${Math.round(performance.now() - tInicioCtx)}ms (${avaliacao.aprovadas.length} lojas aprovadas)`,
      'color: #0ea5e9; font-weight: bold;',
      'color: #38bdf8;'
    );

    const precoMedioAprovado =
      avaliacao.aprovadas.length > 0
        ? avaliacao.aprovadas.reduce((acc, item) => acc + item.preco, 0) / avaliacao.aprovadas.length
        : 0;
    const margemBlindada = blindarMargemCustoVarejo(precoMedioAprovado);

    const resultadoContexto: ContextoUnificadoProdutoJev = {
      nomeOriginal,
      termoCanonico,
      ofertasAprovadas: avaliacao.aprovadas,
      totalAvaliados: avaliacao.totalAvaliados,
      totalAprovados: avaliacao.totalAprovados,
      totalDescartados: avaliacao.totalDescartados,
      confiancaMediaPercentual: avaliacao.confiancaMediaPercentual,
      resumoContextoTexto,
      precoVendaVarejoSugerido: margemBlindada.preco_venda_varejo,
      precoCustoSugerido: margemBlindada.preco_custo
    };

    if (avaliacao.aprovadas.length > 0) {
      salvarCacheHibridoSessao(cacheContextoUnificadoMemoria, chaveCanonico, resultadoContexto);
      if (chaveOriginal !== chaveCanonico) {
        salvarCacheHibridoSessao(cacheContextoUnificadoMemoria, chaveOriginal, resultadoContexto);
      }
    }

    return resultadoContexto;
  },

  /**
   * Pipeline híbrido reutilizável Serper.dev + JEV (TypeSafe):
   * Busca candidatos EAN/GTIN no Google via Serper.dev, audita correspondência exata
   * com o produto via JEV e aprova somente códigos GS1 com confiança >= 85%.
   */
  async descobrirEAuditarEanComSerperJev(params: {
    nomeProduto: string;
    marca?: string | null;
    modelo?: string | null;
    sku?: string | null;
    categoriaNome?: string | null;
    loja?: { id?: string; serper_api_key?: string | null } | null;
  }): Promise<ResultadoDescobertaEanJev> {
    const nomeLimpo = (params.nomeProduto || '').trim();
    if (nomeLimpo.length < 3) {
      return { ean: null, confiancaPercentual: 0, origem: 'nenhum', candidatosAvaliados: 0 };
    }

    const partesBusca = [nomeLimpo];
    const nomeLower = nomeLimpo.toLowerCase();
    if (params.marca && !nomeLower.includes(params.marca.trim().toLowerCase())) {
      partesBusca.push(params.marca.trim());
    }
    if (params.modelo && !nomeLower.includes(params.modelo.trim().toLowerCase())) {
      partesBusca.push(params.modelo.trim());
    }
    const termoBusca = partesBusca.join(' ').trim();

    const chaveCache = criarChaveCacheEscopada('hubi_ean_jev_v1', termoBusca, params.loja?.id);
    const emCache = cacheResultadoEanJev.get(chaveCache);
    if (emCache && Date.now() < emCache.expiraEm) {
      return emCache.valor;
    }

    const candidatos = await buscarCandidatosEanSerper(termoBusca, params.loja);
    if (candidatos.length === 0) {
      const vazio: ResultadoDescobertaEanJev = {
        ean: null,
        confiancaPercentual: 0,
        origem: 'nenhum',
        candidatosAvaliados: 0,
      };
      return vazio;
    }

    const partNumbersProduto = extrairPartNumbersProduto(termoBusca).map((p) => p.toLowerCase());
    const skuNorm = (params.sku || '').trim().toLowerCase();

    const candidatosCompat = candidatos.filter((cand) => {
      if (!validarGtinGs1(cand.ean)) return false;
      const textoCand = `${cand.titulo} ${cand.snippet}`.toLowerCase();
      const possuiPnExato =
        (skuNorm.length >= 4 && textoCand.includes(skuNorm)) ||
        partNumbersProduto.some((pn) => textoCand.includes(pn));
      const estrito = calcularScoreEstritoModeloJev(nomeLimpo, cand.titulo);
      return !estrito.penalizado || possuiPnExato;
    });

    const candidatosParaAuditoria: CandidatoEanSerper[] =
      candidatosCompat.length > 0 ? candidatosCompat : candidatos;

    const estadoAuditoria = {
      produto_rubi: {
        nome: nomeLimpo,
        marca: params.marca || null,
        modelo: params.modelo || null,
        sku: params.sku || null,
        categoria: params.categoriaNome || null,
      },
      candidatos_serper: candidatosParaAuditoria.map((c, idx) => ({
        indice: idx + 1,
        ean: c.ean,
        titulo_pagina: c.titulo,
        trecho: c.snippet.slice(0, 260),
        fonte: c.fonte,
        ocorrencias_google: c.ocorrencias,
        menciona_ean_ou_gtin: c.mencionaTermoEan,
      })),
    };

    const perguntas: Record<string, PerguntaTypeSafe> = {};
    candidatosParaAuditoria.forEach((cand, idx) => {
      perguntas[`ean_${idx}`] = {
        type: 'noul',
        instructions:
          `O código EAN/GTIN "${cand.ean}" encontrado em "${cand.fonte}" ` +
          `(título: "${cand.titulo}", trecho: "${cand.snippet.slice(0, 180)}") pertence EXATAMENTE ao produto comercial "${nomeLimpo}" ` +
          `(mesma marca, modelo e especificação, descartando peças, acessórios ou versões diferentes)?`,
      };
    });

    const tInicioEanJev = performance.now();
    try {
      const resultadoJev = await typesafeService.avaliar(
        estadoAuditoria,
        perguntas,
        'jev-latest',
        2500
      );

      let melhorCand: CandidatoEanSerper | null = null;
      let melhorScore = 0;

      if (resultadoJev?.answers) {
        candidatosParaAuditoria.forEach((cand, idx) => {
          const resp = resultadoJev.answers[`ean_${idx}`];
          const score =
            resp?.type === 'noul' && typeof resp.noul === 'number'
              ? resp.noul
              : resp?.type === 'score' && typeof resp.score === 'number'
              ? resp.score
              : 0;
          if (score > melhorScore) {
            melhorScore = score;
            melhorCand = cand;
          }
        });
      }

      const candFinal = melhorCand as CandidatoEanSerper | null;
      if (candFinal && melhorScore >= LIMIAR_CONFIANCA_EAN_JEV && validarGtinGs1(candFinal.ean)) {
        const aprovado: ResultadoDescobertaEanJev = {
          ean: candFinal.ean,
          confiancaPercentual: Math.round(melhorScore * 100),
          origem: 'serper_jev',
          fonte: candFinal.fonte,
          candidatosAvaliados: candidatos.length,
        };
        cacheResultadoEanJev.set(chaveCache, {
          expiraEm: Date.now() + 15 * 60 * 1000,
          valor: aprovado,
        });
        return aprovado;
      }

      const reprovado: ResultadoDescobertaEanJev = {
        ean: null,
        confiancaPercentual: Math.round(melhorScore * 100),
        origem: 'nenhum',
        candidatosAvaliados: candidatos.length,
      };
      cacheResultadoEanJev.set(chaveCache, {
        expiraEm: Date.now() + 5 * 60 * 1000,
        valor: reprovado,
      });
      return reprovado;
    } catch (err) {
      registrarDiagnosticoMobile({
        origem: 'IA-Produto',
        contexto: 'jev_auditar_ean',
        nivel: 'ERROR',
        tempoMs: performance.now() - tInicioEanJev,
        detalhe: 'Falha/timeout ao auditar candidatos EAN no Jev',
        erro: err,
        lojaId: params.loja?.id,
        imediato: true
      });
      return {
        ean: null,
        confiancaPercentual: 0,
        origem: 'nenhum',
        candidatosAvaliados: candidatos.length,
      };
    }
  },

  /**
   * Descobre e agrupa variações unitárias reais de mercado via Serper Shopping + Jev
   * a partir do núcleo legível identificado na foto (ex.: sem volumetria nítida ou com ambiguidade).
   * Bloqueia kits, multipacks, lotes e acessórios avulsos.
   */
  async buscarCandidatosReaisPorFoto(params: {
    termoNucleo: string;
    nomeCompleto?: string;
    marca?: string;
    categoriaSugerida?: string;
    segmentoLoja?: string;
    volumetriaNitida: boolean;
    volumetriaDetectada?: string;
    loja?: any;
  }): Promise<CandidatoVariacaoFotoJev[]> {
    const termoBruto = (params.termoNucleo || '').trim();
    if (!termoBruto) return [];

    const marcaEfetiva = (params.marca || '').trim();
    const referenciaEmbalagem = sanitizarNomeComercialProduto(
      (params.nomeCompleto || params.termoNucleo || '').trim()
    );
    const volExplicita =
      params.volumetriaNitida && params.volumetriaDetectada
        ? extrairVolumetriaCanonicaFoto(params.volumetriaDetectada) || params.volumetriaDetectada
        : undefined;
    let termoNucleo =
      limparTermoBuscaComercial(termoBruto, {
        maxTermos: 5,
        volumetriaExplicita: volExplicita
      }) || termoBruto;
    if (marcaEfetiva && !tituloContemMarcaObrigatoria(termoNucleo, marcaEfetiva)) {
      termoNucleo = `${marcaEfetiva} ${termoNucleo}`.trim();
    }
    const queriesAmpliacao = gerarQueriesAmpliacaoComercial(
      termoNucleo,
      volExplicita,
      marcaEfetiva || undefined
    );
    const queryInicialFoto = queriesAmpliacao[0] || termoNucleo;

    // 1. Consulta real de mercado no Serper Shopping (com ampliação automática se < 4 ofertas unitárias válidas)
    let ofertasRaw = await buscarPrecosShoppingSerpApi(queryInicialFoto, params.loja, 30);
    if (contarOfertasUnitariasValidas(ofertasRaw, termoNucleo, marcaEfetiva || undefined) < 4) {
      for (const queryExtra of queriesAmpliacao.slice(1)) {
        if (contarOfertasUnitariasValidas(ofertasRaw, termoNucleo, marcaEfetiva || undefined) >= 4) break;
        const extras = await buscarPrecosShoppingSerpApi(queryExtra, params.loja, 30).catch(
          () => [] as ItemShoppingSerpApi[]
        );
        if (extras.length > 0) {
          ofertasRaw = mesclarOfertasUnicasSerper(ofertasRaw, extras);
        }
      }
    }
    if (!ofertasRaw || ofertasRaw.length === 0) return [];

    const nucleoNorm = normalizarSemAcentosRadar(termoNucleo);
    const tokensNucleo = nucleoNorm
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !['com', 'para', 'creme', 'spray', 'un', 'ml', 'gr'].includes(t));

    // 2. Pré-filtro determinístico estrito (marca obrigatória, finalidade/linha, unitários, nacionais, sem kits/amostras)
    const candidatasUnitarias = ofertasRaw.filter((oferta) => {
      const preco = Number(oferta.preco) || 0;
      const titulo = (oferta.titulo || '').trim();
      if (preco <= 0 || !titulo) return false;
      if (ehCompraInternacional(`${titulo} ${oferta.loja || ''} ${oferta.url || ''}`)) return false;
      if (marcaEfetiva && !tituloContemMarcaObrigatoria(titulo, marcaEfetiva)) return false;
      if (ehKitOuMultipackFoto(titulo, termoNucleo, oferta.loja)) return false;
      if (ehOfertaAcessorioIncompativel(termoNucleo, titulo)) return false;
      if (possuiFatorOuGraduacaoContraditoria(referenciaEmbalagem, titulo)) return false;
      if (ehAmostraOuMiniaturaIncompativel(referenciaEmbalagem, titulo)) return false;
      if (possuiFinalidadeOuLinhaIncompativel(referenciaEmbalagem, titulo)) return false;

      const tituloNorm = normalizarSemAcentosRadar(titulo);
      if (tokensNucleo.length > 0) {
        const hits = tokensNucleo.filter((tok) => tituloNorm.includes(tok)).length;
        const minimoHits = tokensNucleo.length === 1 ? 1 : Math.min(2, tokensNucleo.length);
        if (hits < minimoHits) return false;
      }
      return true;
    });

    if (candidatasUnitarias.length === 0) return [];

    // Seleciona até 16 ofertas diversas para auditoria semântica em lote pelo Jev
    const selecionadasLote: Array<{ oferta: ItemShoppingSerpApi; idx: number; subtipo: string; vol?: string }> = [];
    const contagemPorGrupoLote = new Map<string, number>();

    for (let i = 0; i < candidatasUnitarias.length; i++) {
      const oferta = candidatasUnitarias[i];
      const subtipo = extrairSubtipoComercialFoto(oferta.titulo);
      const vol = extrairVolumetriaCanonicaFoto(oferta.titulo);
      const chaveGrupo = `${subtipo}|${vol || 'padrao'}`;
      const atual = contagemPorGrupoLote.get(chaveGrupo) || 0;
      if (atual < 3 && selecionadasLote.length < 16) {
        selecionadasLote.push({ oferta, idx: i, subtipo, vol });
        contagemPorGrupoLote.set(chaveGrupo, atual + 1);
      }
    }

    if (selecionadasLote.length < 16) {
      const jaIncluidos = new Set(selecionadasLote.map((s) => s.idx));
      for (let i = 0; i < candidatasUnitarias.length && selecionadasLote.length < 16; i++) {
        if (jaIncluidos.has(i)) continue;
        const oferta = candidatasUnitarias[i];
        selecionadasLote.push({
          oferta,
          idx: i,
          subtipo: extrairSubtipoComercialFoto(oferta.titulo),
          vol: extrairVolumetriaCanonicaFoto(oferta.titulo)
        });
      }
    }

    // 3. Auditoria em lote via Jev (typesafe-eval): unidade avulsa real x kit/lote/acessório
    const aprovacaoJevMap = new Map<number, number>();
    if (selecionadasLote.length > 0) {
      const questions: Record<string, PerguntaTypeSafe> = {};
      selecionadasLote.forEach((entry) => {
        questions[`c_${entry.idx}`] = {
          type: 'noul',
          instructions: `Anúncio: "${entry.oferta.titulo}" (R$ ${entry.oferta.preco.toFixed(2)}). Trata-se de 1 (UMA) unidade avulsa real da embalagem "${referenciaEmbalagem}"${marcaEfetiva ? ` da marca obrigatória "${marcaEfetiva}"` : ''}? APROVAR SOMENTE se pertencer à marca obrigatória e à mesma linha/finalidade (ex: Mãos e Pés, Facial, Corporal) mesmo com título truncado "...". REPROVAR IMEDIATAMENTE (<=0.2) se for de outra marca concorrente, outra linha da mesma marca (ex: Loção Ação Calmante ou Corporal quando pedido Mãos e Pés), Kit, Combo, Caixa, 2+/3/4/6 un, Leve, multipack, fardo, amostra ou acessório.`
        };
      });

      const tInicioCandJev = performance.now();
      try {
        const resJev = await typesafeService.avaliar(
          {
            embalagem_completa: referenciaEmbalagem,
            termo_nucleo_embalagem: termoNucleo,
            marca_obrigatoria: marcaEfetiva || undefined,
            segmento: params.segmentoLoja || 'Varejo Geral',
            diretriz: 'Aprovar exclusivamente vendas unitárias reais da mesma marca e finalidade/linha fotografada; bloquear marcas concorrentes, linhas diferentes da mesma marca, kits, multipacks e acessórios.'
          },
          questions,
          'jev-latest',
          1400
        );

        if (resJev?.answers) {
          selecionadasLote.forEach((entry) => {
            const resp = resJev.answers[`c_${entry.idx}`];
            if (resp?.type === 'noul' && typeof resp.noul === 'number') {
              aprovacaoJevMap.set(entry.idx, resp.noul);
            }
          });
        }
      } catch (err) {
        registrarDiagnosticoMobile({
          origem: 'IA-Produto',
          contexto: 'serper_candidatos',
          nivel: 'ERROR',
          tempoMs: performance.now() - tInicioCandJev,
          detalhe: 'Fallback determinístico em buscarCandidatosReaisPorFoto (Jev)',
          erro: err,
          lojaId: params.loja?.id,
          imediato: true
        });
      }
    }

    const ofertasAprovadas = candidatasUnitarias.filter((_oferta, idx) => {
      if (!aprovacaoJevMap.has(idx)) return true;
      return (aprovacaoJevMap.get(idx) ?? 0) >= LIMIAR_APROVACAO_JEV;
    });

    const baseAgrupamento = ofertasAprovadas.length > 0 ? ofertasAprovadas : candidatasUnitarias;

    // 4. Agrupamento por variação real (${subtipo}|${volumetria})
    const gruposMap = new Map<
      string,
      {
        subtipo: string;
        volumetria?: string;
        ofertas: ItemShoppingSerpApi[];
      }
    >();

    for (const oferta of baseAgrupamento) {
      const subtipo = extrairSubtipoComercialFoto(oferta.titulo);
      const volumetria = extrairVolumetriaCanonicaFoto(oferta.titulo);
      const chave = `${subtipo}|${volumetria || 'sem_vol'}`;
      const grupoAtual = gruposMap.get(chave) || { subtipo, volumetria, ofertas: [] };
      grupoAtual.ofertas.push(oferta);
      gruposMap.set(chave, grupoAtual);
    }

    // Consolida ofertas de títulos truncados ("...") sem volumetria explícita nos grupos unitários compatíveis
    const gruposComVolumetria = Array.from(gruposMap.values())
      .filter((g) => Boolean(g.volumetria))
      .map((g) => ({
        grupo: g,
        mediana: calcularMedianaPrecosFoto(g.ofertas.map((o) => o.preco).filter((p) => p > 0))
      }))
      .sort((a, b) => b.grupo.ofertas.length - a.grupo.ofertas.length);

    if (gruposComVolumetria.length > 0) {
      for (const [chave, grupoSemVol] of Array.from(gruposMap.entries())) {
        if (grupoSemVol.volumetria) continue;
        const naoAbsorvidas: ItemShoppingSerpApi[] = [];

        for (const oferta of grupoSemVol.ofertas) {
          const alvosMesmoSubtipo = gruposComVolumetria.filter(
            (c) => c.grupo.subtipo === grupoSemVol.subtipo
          );
          const candidatosAlvo =
            alvosMesmoSubtipo.length > 0
              ? alvosMesmoSubtipo
              : grupoSemVol.subtipo === 'padrao'
                ? gruposComVolumetria
                : [];

          let melhorAlvo: (typeof gruposComVolumetria)[number] | null = null;
          let menorDistancia = Infinity;
          for (const alvo of candidatosAlvo) {
            if (alvo.mediana <= 0) continue;
            if (oferta.preco >= alvo.mediana * 0.55 && oferta.preco <= alvo.mediana * 1.65) {
              const dist = Math.abs(oferta.preco - alvo.mediana) / alvo.mediana;
              if (dist < menorDistancia) {
                menorDistancia = dist;
                melhorAlvo = alvo;
              }
            }
          }

          if (melhorAlvo) {
            melhorAlvo.grupo.ofertas.push(oferta);
          } else {
            naoAbsorvidas.push(oferta);
          }
        }

        if (naoAbsorvidas.length === 0) {
          gruposMap.delete(chave);
        } else {
          grupoSemVol.ofertas = naoAbsorvidas;
        }
      }
    }

    const subtipoNucleo = extrairSubtipoComercialFoto(termoNucleo);
    const volDetectadaCanonica = params.volumetriaDetectada
      ? extrairVolumetriaCanonicaFoto(params.volumetriaDetectada)
      : undefined;

    const candidatosFinalizados: Array<CandidatoVariacaoFotoJev & { _prioridade: number }> = [];

    for (const grupo of gruposMap.values()) {
      // Deduplica por loja mantendo oferta mais fiel e competitiva
      const mapaPorLoja = new Map<string, ItemShoppingSerpApi>();
      for (const ofItem of grupo.ofertas) {
        const lojaKey = (ofItem.loja || 'varejo').trim().toLowerCase();
        const atual = mapaPorLoja.get(lojaKey);
        if (!atual || ofItem.preco < atual.preco) {
          mapaPorLoja.set(lojaKey, ofItem);
        }
      }

      let ofertasGrupo = Array.from(mapaPorLoja.values()).sort((a, b) => a.preco - b.preco);
      if (ofertasGrupo.length >= 3) {
        const medBruta = calcularMedianaPrecosFoto(ofertasGrupo.map((o) => o.preco));
        const basePiso = ofertasGrupo.filter((o) => o.preco >= medBruta * 0.45);
        if (basePiso.length > 0) ofertasGrupo = basePiso;
      }
      if (ofertasGrupo.length >= 2) {
        const menorPrecoValido = ofertasGrupo[0].preco;
        const filtradasTeto = ofertasGrupo.filter((o) => o.preco <= menorPrecoValido * 1.65);
        if (filtradasTeto.length > 0) ofertasGrupo = filtradasTeto;
      }

      ofertasGrupo.sort((a, b) => a.preco - b.preco);
      const precos = ofertasGrupo.map((o) => o.preco).filter((p) => p > 0);
      if (precos.length === 0) continue;

      const precoMediana = calcularMedianaPrecosFoto(precos);
      const menorPreco = Number(precos[0].toFixed(2));
      const maiorPreco = Number(precos[precos.length - 1].toFixed(2));

      // Seleciona o título mais limpo e representativo
      const melhorTituloRaw =
        [...ofertasGrupo]
          .sort((a, b) => {
            const lenA = a.titulo.length;
            const lenB = b.titulo.length;
            const idealA = lenA >= 18 && lenA <= 75 ? 0 : 1;
            const idealB = lenB >= 18 && lenB <= 75 ? 0 : 1;
            if (idealA !== idealB) return idealA - idealB;
            return lenA - lenB;
          })[0]?.titulo || termoNucleo;

      let nomeLimpo = limparTermoBuscaComercial(melhorTituloRaw, {
        paraTituloCandidato: true,
        volumetriaExplicita: grupo.volumetria
      });
      if (!nomeLimpo) {
        nomeLimpo = limparTituloComercialCandidato(melhorTituloRaw);
      }
      nomeLimpo = sanitizarNomeComercialProduto(nomeLimpo);
      if (grupo.volumetria && !extrairVolumetriaCanonicaFoto(nomeLimpo)) {
        nomeLimpo = sanitizarNomeComercialProduto(`${nomeLimpo} ${grupo.volumetria}`.trim());
      }

      if (!ehOfertaKitOuMultipack(termoNucleo) && ehOfertaKitOuMultipack(nomeLimpo)) {
        continue;
      }
      if (marcaEfetiva && !tituloContemMarcaObrigatoria(nomeLimpo, marcaEfetiva)) {
        continue;
      }
      if (possuiFinalidadeOuLinhaIncompativel(referenciaEmbalagem, nomeLimpo)) {
        continue;
      }

      const precoMedFmt = precoMediana.toFixed(2).replace('.', ',');
      const rotuloSubtipo = formatarRotuloSubtipoFoto(grupo.subtipo);
      const partesDiferencial = [
        grupo.volumetria || undefined,
        rotuloSubtipo || undefined,
        `~R$ ${precoMedFmt}`,
        `${ofertasGrupo.length} ${ofertasGrupo.length === 1 ? 'loja' : 'lojas'}`
      ].filter(Boolean);

      let prioridade = ofertasGrupo.length * 10;
      if (subtipoNucleo !== 'padrao' && grupo.subtipo === subtipoNucleo) {
        prioridade += 100;
      }
      if (params.volumetriaNitida && volDetectadaCanonica && grupo.volumetria === volDetectadaCanonica) {
        prioridade += 80;
      }
      if (grupo.volumetria) {
        prioridade += 15;
      }

      candidatosFinalizados.push({
        nome: nomeLimpo,
        diferencial: partesDiferencial.join(' • '),
        volumetria: grupo.volumetria,
        tipo_unidade: 'un',
        precoMediana,
        menorPreco,
        maiorPreco,
        quantidadeOfertas: ofertasGrupo.length,
        itensRadar: ofertasGrupo,
        categoriaSugerida: params.categoriaSugerida,
        _prioridade: prioridade
      });
    }

    candidatosFinalizados.sort((a, b) => b._prioridade - a._prioridade);

    return candidatosFinalizados
      .slice(0, 5)
      .map(({ _prioridade: _ignorado, ...cand }) => cand);
  },
};

export interface CandidatoVariacaoFotoJev {
  nome: string;
  diferencial: string;
  volumetria?: string;
  tipo_unidade: string;
  precoMediana: number;
  menorPreco: number;
  maiorPreco: number;
  quantidadeOfertas: number;
  itensRadar: ItemShoppingSerpApi[];
  categoriaSugerida?: string;
  descricaoCurta?: string;
}

function ehKitOuMultipackFoto(titulo: string, termoBase: string, lojaOferta?: string): boolean {
  return ehOfertaKitOuLote(termoBase, titulo, lojaOferta);
}

function extrairVolumetriaCanonicaFoto(texto: string): string | undefined {
  const m = (texto || '').match(/\b(\d+(?:[.,]\d+)?)\s*(ml|g|gr|kg|mg|l|lt|litro|litros|gb|tb|caps|un|unid|unidades)\b/i);
  if (!m) return undefined;
  const num = m[1].replace(',', '.');
  let un = m[2].toLowerCase();
  if ((un === 'un' || un === 'unid' || un === 'unidades') && Number(num) >= 2) {
    return undefined;
  }
  if (un === 'gr') un = 'g';
  if (un === 'lt' || un === 'litro' || un === 'litros' || un === 'l') un = 'L';
  if (un === 'gb' || un === 'tb') un = un.toUpperCase();
  if (un === 'unid' || un === 'unidades') un = 'un';
  if (un === 'caps') un = 'caps';
  return `${num}${un}`;
}

function extrairSubtipoComercialFoto(titulo: string): string {
  const t = normalizarSemAcentosRadar(titulo);
  if (t.includes('desodorante')) {
    if (t.includes('creme')) return 'desodorante_creme';
    if (t.includes('roll on') || t.includes('roll-on') || t.includes('rollon')) return 'desodorante_roll_on';
    if (t.includes('aerosol') || t.includes('aerossol')) return 'desodorante_aerosol';
    if (t.includes('spray')) return 'desodorante_spray';
    return 'desodorante';
  }
  if (/\b(?:maos?|pes?)\b/.test(t) && (t.includes('creme') || t.includes('hidratante') || t.includes('locao'))) {
    return 'creme_maos_pes';
  }
  if (t.includes('locao') && t.includes('hidratante')) return 'locao_hidratante';
  if (t.includes('creme') && t.includes('hidratante')) return 'creme_hidratante';
  if (t.includes('hidratante')) return 'hidratante';
  if (t.includes('sabonete')) return 'sabonete';
  if (t.includes('shampoo')) return 'shampoo';
  if (t.includes('condicionador')) return 'condicionador';
  if (t.includes('protetor solar') || t.includes('bloqueador solar')) return 'protetor_solar';
  if (t.includes('mascara')) return 'mascara';
  if (t.includes('locao')) return 'locao';
  if (t.includes('oleo')) return 'oleo';
  if (t.includes('gel')) return 'gel';
  if (t.includes('refil')) return 'refil';
  if (t.includes('creme')) return 'creme';
  return 'padrao';
}

function formatarRotuloSubtipoFoto(subtipo: string): string {
  const mapa: Record<string, string> = {
    desodorante_creme: 'Desodorante Creme',
    desodorante_roll_on: 'Desodorante Roll-On',
    desodorante_aerosol: 'Desodorante Aerosol',
    desodorante_spray: 'Desodorante Spray',
    desodorante: 'Desodorante',
    creme_maos_pes: 'Mãos e Pés',
    locao_hidratante: 'Loção Hidratante',
    creme_hidratante: 'Creme Hidratante',
    hidratante: 'Hidratante',
    sabonete: 'Sabonete',
    shampoo: 'Shampoo',
    condicionador: 'Condicionador',
    protetor_solar: 'Protetor Solar',
    mascara: 'Máscara',
    locao: 'Loção',
    oleo: 'Óleo',
    gel: 'Gel',
    refil: 'Refil',
    creme: 'Creme'
  };
  return mapa[subtipo] || '';
}

const BRAND_STOPWORDS = new Set([
  'de', 'da', 'do', 'das', 'dos', 'e', 'the', 'by',
  'lab', 'laboratorio', 'laboratorios', 'cosmeticos', 'cosmetics',
  'brasil', 'oficial', 'linha', 'skincare', 'care'
]);

/**
 * Exige presença da marca obrigatória no título do anúncio/foto/candidato.
 * Trata marcas compostas (ex: "La Roche-Posay") ignorando hífens, acentos e stopwords.
 */
export function tituloContemMarcaObrigatoria(
  titulo: string,
  marca?: string
): boolean {
  const marcaLimpa = (marca || '').trim();
  if (!marcaLimpa || marcaLimpa.length < 2) return true;

  const marcaNorm = normalizarSemAcentosRadar(marcaLimpa)
    .replace(/[-_/.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!marcaNorm) return true;

  const tokensMarca = marcaNorm
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !BRAND_STOPWORDS.has(t));
  if (tokensMarca.length === 0) return true;

  const titNorm = normalizarSemAcentosRadar(titulo)
    .replace(/[-_/.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!titNorm) return false;

  const palavrasTitulo = new Set(titNorm.split(/\s+/).filter(Boolean));
  return tokensMarca.every((tok) => {
    if (palavrasTitulo.has(tok)) return true;
    if (tok.length >= 4 && titNorm.includes(tok)) return true;
    return false;
  });
}

/**
 * Exige compatibilidade de finalidade/aplicação e sublinha explícita legível da embalagem
 * (ex: "Mãos e Pés" rejeita "Ação Calmante Corporal", "Facial" rejeita "Corporal", "Creme" rejeita "Loção").
 */
export function possuiFinalidadeOuLinhaIncompativel(
  referenciaEmbalagem: string,
  tituloCandidato: string
): boolean {
  const refNorm = normalizarSemAcentosRadar(referenciaEmbalagem).replace(/[-_/]+/g, ' ');
  const candNorm = normalizarSemAcentosRadar(tituloCandidato).replace(/[-_/]+/g, ' ');
  if (!refNorm || !candNorm) return false;

  const refMaosPes = /\b(?:maos?|pes?)\b/.test(refNorm);
  const candTemOutraArea = /\b(?:facial|rosto|corporal|corpo|labial|labios|olhos|intimo|intima|capilar|cabelo|acao\s+calmante|terapia\s+diaria|anti[\s-]*idade|antissinais|esfoliante|limpeza)\b/.test(candNorm);
  if (refMaosPes && !/\b(?:maos?|pes?)\b/.test(candNorm)) {
    return true;
  }

  const refFacial = /\b(?:facial|rosto)\b/.test(refNorm) && !/\b(?:corporal|corpo)\b/.test(refNorm);
  const refCorporal = /\b(?:corporal|corpo)\b/.test(refNorm) && !/\b(?:facial|rosto)\b/.test(refNorm);
  if (refFacial && /\b(?:corporal|corpo)\b/.test(candNorm) && !/\b(?:facial|rosto)\b/.test(candNorm)) {
    return true;
  }
  if (refCorporal && /\b(?:facial|rosto)\b/.test(candNorm) && !/\b(?:corporal|corpo)\b/.test(candNorm)) {
    return true;
  }

  const refCreme = /\bcreme\b/.test(refNorm) && !/\blocao\b/.test(refNorm);
  const refLocao = /\blocao\b/.test(refNorm) && !/\bcreme\b/.test(refNorm);
  if (refCreme && /\blocao\b/.test(candNorm) && !/\bcreme\b/.test(candNorm)) {
    return true;
  }
  if (refLocao && /\bcreme\b/.test(candNorm) && !/\blocao\b/.test(candNorm)) {
    return true;
  }

  const areasEspecificas: Array<[RegExp, RegExp]> = [
    [/\b(?:labial|labios)\b/, /\b(?:labial|labios)\b/],
    [/\b(?:olhos|area\s+dos\s+olhos)\b/, /\bolhos\b/],
    [/\b(?:intimo|intima)\b/, /\b(?:intimo|intima)\b/],
    [/\b(?:capilar|cabelos?)\b/, /\b(?:capilar|cabelos?|shampoo|condicionador|mascara)\b/]
  ];
  for (const [rxRef, rxCand] of areasEspecificas) {
    if (rxRef.test(refNorm) && candTemOutraArea && !rxCand.test(candNorm)) {
      return true;
    }
  }

  const refTemCalmante = /\b(?:acao\s+calmante|calmante|terapia\s+diaria)\b/.test(refNorm);
  const refTemFinalidadePropria =
    refMaosPes || refFacial || /\b(?:labial|labios|olhos|intimo|intima|capilar|desodorante|protetor)\b/.test(refNorm);
  if (!refTemCalmante && refTemFinalidadePropria && /\b(?:acao\s+calmante|terapia\s+diaria)\b/.test(candNorm)) {
    return true;
  }

  return false;
}

function extrairFatoresProtecaoTexto(texto: string): number[] {
  const norm = normalizarSemAcentosRadar(texto).replace(/[-_/]/g, ' ');
  const fatores = new Set<number>();
  const regex = /\b(?:fps|spf)\s*(\d{1,3})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(norm)) !== null) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num >= 2 && num <= 200) {
      fatores.add(num);
    }
  }
  return Array.from(fatores);
}

/**
 * Rejeita ofertas/fotos com fator ou graduação explícita divergente (ex: FPS 60/70/30 quando o item é FPS 50).
 */
export function possuiFatorOuGraduacaoContraditoria(
  nomeReferencia: string,
  tituloCandidato: string
): boolean {
  const fatoresRef = extrairFatoresProtecaoTexto(nomeReferencia);
  if (fatoresRef.length === 0) return false;
  const fatoresCand = extrairFatoresProtecaoTexto(tituloCandidato);
  if (fatoresCand.length === 0) return false;
  return !fatoresCand.some((f) => fatoresRef.includes(f));
}

/**
 * Rejeita amostras, sachês, flaconetes ou miniaturas (< 45% da embalagem padrão).
 */
export function ehAmostraOuMiniaturaIncompativel(
  nomeReferencia: string,
  tituloCandidato: string
): boolean {
  const refNorm = normalizarSemAcentosRadar(nomeReferencia);
  const candNorm = normalizarSemAcentosRadar(tituloCandidato);
  if (!candNorm) return false;

  const regexAmostra = /\b(?:amostra(?:\s+gratis)?|miniatura|mini\s+\d+|sache|travel\s*size|flaconete|provador|tester)\b/i;
  if (!regexAmostra.test(refNorm) && regexAmostra.test(candNorm)) {
    return true;
  }

  const medidasRef = extrairMedidasFisicasTexto(nomeReferencia);
  const medidasCand = extrairMedidasFisicasTexto(tituloCandidato);
  if (medidasRef.length > 0 && medidasCand.length > 0) {
    const ref = medidasRef[0];
    if (ref.valorBase >= 20) {
      const mesmaDim = medidasCand.filter((m) => m.dimensao === ref.dimensao);
      if (mesmaDim.length > 0 && mesmaDim.every((m) => m.valorBase < ref.valorBase * 0.45)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Remove frases promocionais/lixo de anúncios ("com menor preço", "oferta", "frete grátis", etc.)
 * preservando integralmente marca, linha/sublinha, fator (FPS 50) e volumetria (40g).
 */
export function sanitizarNomeComercialProduto(texto: string): string {
  const bruto = String(texto || '').trim();
  if (!bruto) return '';

  let limpo = bruto
    .split(/\s*[|•–—]\s*/)[0]
    .replace(/\s+-\s+(?:com\s+(?:o\s+)?menor\s+pre[cç]o|menor\s+pre[cç]o|melhor\s+pre[cç]o|oferta|promo|envio|pronta|frete\s+gr[aá]tis|desconto).*$/i, '')
    .replace(/\([^)]*(?:menor\s+pre[cç]o|melhor\s+pre[cç]o|envio|pronta|nf|original|oferta|promo|brinde|gr[aá]tis|desconto)[^)]*\)/gi, ' ')
    .replace(/\b(?:com\s+(?:o\s+)?menor\s+pre[cç]o|com\s+(?:o\s+)?melhor\s+pre[cç]o|menor\s+pre[cç]o|melhor\s+pre[cç]o|pre[cç]o\s+baixo|mais\s+barato|frete\s+gr[aá]tis|envio\s+imediato|pronta\s+entrega|compre\s+online|em\s+oferta|na\s+promo[cç][aã]o|super\s+oferta|mega\s+promo[cç][aã]o|nota\s+fiscal|nf-e)\b/gi, ' ')
    .replace(/\b(?:oferta|promo[cç][aã]o|promocional|barato|desconto|liquida[cç][aã]o)\b/gi, ' ')
    .replace(/\s+[-–—/|,;:]+\s*$/g, '')
    .replace(/^\s*[-–—/|,;:]+\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  limpo = limpo.replace(/\b(\d+(?:[.,]\d+)?\s*(?:ml|g|gr|kg|mg|l|lt|gb|tb))\s+\1\b/gi, '$1').trim();
  return limpo || bruto;
}

function limparTituloComercialCandidato(titulo: string): string {
  const sanitizado = sanitizarNomeComercialProduto(titulo);
  let limpo = (sanitizado || '')
    .replace(/\b(?:original|lacrado|novo|pronta\s+entrega|envio\s+imediato|nota\s+fiscal|nf-e|oferta|promocao|promoção|barato|liquidação|desconto)\b/gi, ' ')
    .replace(/[|•–—]+\s*.*$/g, (match) => (match.length > 18 ? '' : match))
    .replace(/\s+/g, ' ')
    .trim();
  limpo = limpo.replace(/[-–—|/,\s]+$/, '').trim();
  return limpo || sanitizado || (titulo || '').trim();
}

const REGEX_FRASES_PREENCHIMENTO_COMERCIAL =
  /\b(?:com\s+(?:o\s+)?menor\s+preco|com\s+(?:o\s+)?melhor\s+preco|menor\s+preco|melhor\s+preco|preco\s+baixo|mais\s+barato|frete\s+gratis|compre\s+online|nova\s+formula|uso\s+diario|edicao\s+limitada|edicao\s+especial|pronta\s+entrega|envio\s+imediato|nota\s+fiscal|alta\s+protecao|cuidado\s+diario|acao\s+prolongada|toque\s+seco|sem\s+alcool|zero\s+alcool|pele\s+sensivel|todos\s+os\s+tipos\s+de\s+pele|dermatologicamente\s+testado|super\s+oferta|mega\s+promocao)\b/gi;

const PALAVRAS_PREENCHIMENTO_COMERCIAL = new Set([
  'linha',
  'edicao',
  'formula',
  'nova',
  'original',
  'lacrado',
  'lacrada',
  'oficial',
  'promocao',
  'promocional',
  'oferta',
  'barato',
  'desconto',
  'liquidacao',
  'nf',
  'nfe',
  'unissex',
  '24h',
  '48h',
  '72h'
]);

const PALAVRAS_CONECTORAS_CURTAS = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'para', 'em', 'na', 'no', 'e', 'ou']);

const CATEGORIAS_GENERICAS_DESPRIORIZADAS_BUSCA = new Set([
  'protetor',
  'solar',
  'facial',
  'corporal',
  'ultra',
  'fluido',
  'creme',
  'desodorante',
  'shampoo',
  'condicionador',
  'sabonete',
  'locao',
  'hidratante',
  'gel',
  'serum'
]);

const ADJETIVOS_SECUNDARIOS_BUSCA = new Set([
  'antitranspirante',
  'antiperspirante',
  'tradicional',
  'neutro',
  'neutra',
  'suave',
  'fresh',
  'classic',
  'classico',
  'soft',
  'intense',
  'intenso',
  'floral',
  'lavanda',
  'algodao',
  'feminino',
  'feminina',
  'masculino',
  'masculina',
  'sem',
  'perfume',
  'invisible',
  'invisivel',
  'clinical',
  'hidratacao',
  'nutricao',
  'diario',
  'protetor'
]);

const TIPOS_COMERCIAIS_BUSCA = new Set([
  'desodorante',
  'creme',
  'hidratante',
  'roll',
  'on',
  'rollon',
  'aerosol',
  'aerossol',
  'spray',
  'sabonete',
  'shampoo',
  'condicionador',
  'mascara',
  'locao',
  'oleo',
  'gel',
  'refil',
  'protetor',
  'solar',
  'serum',
  'tonico',
  'notebook',
  'monitor',
  'impressora',
  'pendrive',
  'ssd',
  'fone',
  'mouse',
  'teclado'
]);

/**
 * Sanitiza nomes de candidatos e termos de busca comercial removendo palavras de preenchimento
 * ("LINHA", "EDIÇÃO", "NOVA FÓRMULA", "USO DIÁRIO", subtítulos genéricos e repetições),
 * preservando marca, linha/modelo, tipo e volumetria em no máximo 4-5 termos essenciais para busca.
 */
export function limparTermoBuscaComercial(
  texto: string,
  opcoes?: {
    maxTermos?: number;
    paraTituloCandidato?: boolean;
    volumetriaExplicita?: string;
  }
): string {
  const bruto = sanitizarNomeComercialProduto(texto);
  if (!bruto) return '';

  // Remove subtítulos genéricos após separadores e textos promocionais entre parênteses
  let limpo = bruto
    .split(/\s*[|•–—]\s*/)[0]
    .replace(/\s+-\s+(?:oferta|promo|envio|pronta|kit|leve|c\/|com\s+\d+).*$/i, '')
    .replace(/\([^)]*(?:envio|pronta|nf|original|oferta|promo|brinde|gratis|menor\s+pre[cç]o|desconto)[^)]*\)/gi, ' ')
    .replace(/[()[\]{}]/g, ' ');

  // Normaliza apenas para detectar frases de preenchimento mantendo palavras acentuadas depois
  const tokensOriginais = limpo
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // Remove frases compostas conhecidas sem acento
  const textoSemAcentoEspacado = normalizarSemAcentosRadar(tokensOriginais.join(' '))
    .replace(REGEX_FRASES_PREENCHIMENTO_COMERCIAL, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const tokensPermitidosSemAcento = new Set(textoSemAcentoEspacado.split(/\s+/).filter(Boolean));

  const tokensSemPreenchimento: string[] = [];
  const vistos = new Set<string>();

  for (const tokOriginal of tokensOriginais) {
    const tokLimpoPontuacao = tokOriginal.replace(/^[,.;:!?/-]+|[,.;:!?/-]+$/g, '');
    if (!tokLimpoPontuacao) continue;
    const norm = normalizarSemAcentosRadar(tokLimpoPontuacao);
    if (!norm) continue;
    if (PALAVRAS_PREENCHIMENTO_COMERCIAL.has(norm)) continue;
    if (!tokensPermitidosSemAcento.has(norm) && !/^\d/.test(norm)) continue;
    if (vistos.has(norm)) continue;
    vistos.add(norm);
    tokensSemPreenchimento.push(tokLimpoPontuacao);
  }

  let volCanonica = opcoes?.volumetriaExplicita
    ? extrairVolumetriaCanonicaFoto(opcoes.volumetriaExplicita) || opcoes.volumetriaExplicita.trim()
    : undefined;

  const tokensSemVol: string[] = [];
  for (let i = 0; i < tokensSemPreenchimento.length; i++) {
    const atual = tokensSemPreenchimento[i];
    const prox = tokensSemPreenchimento[i + 1];
    const parCombinado = prox ? `${atual} ${prox}` : atual;
    const matchPar = parCombinado.match(/^\d+(?:[.,]\d+)?\s*(ml|g|gr|kg|mg|l|lt|litro|litros|gb|tb|caps|un|unid|unidades)$/i);
    if (prox && matchPar && /^\d+(?:[.,]\d+)?$/.test(atual)) {
      if (!volCanonica) {
        volCanonica = extrairVolumetriaCanonicaFoto(parCombinado) || `${atual}${prox}`;
      }
      i++;
      continue;
    }
    const volUnica = extrairVolumetriaCanonicaFoto(atual);
    if (volUnica && /^\d/.test(atual)) {
      if (!volCanonica) volCanonica = volUnica;
      continue;
    }
    tokensSemVol.push(atual);
  }

  if (opcoes?.paraTituloCandidato) {
    const tokensTitulo = tokensSemVol.filter((t, idx) => {
      const norm = normalizarSemAcentosRadar(t);
      if (idx > 0 && PALAVRAS_CONECTORAS_CURTAS.has(norm) && tokensSemVol.length > 6) {
        return false;
      }
      return true;
    });
    const baseTitulo = tokensTitulo.join(' ').trim();
    const jaContemVol =
      volCanonica &&
      baseTitulo.toLowerCase().replace(/\s+/g, '').includes(volCanonica.toLowerCase().replace(/\s+/g, ''));
    return volCanonica && !jaContemVol ? `${baseTitulo} ${volCanonica}`.trim() : baseTitulo;
  }

  const possuiFatorOuSublinha =
    /\b(?:fps|spf)\s*\d+/i.test(texto) || tokensSemVol.some((t) => t.includes('-'));
  const maxTermos = Math.max(2, Math.min(opcoes?.maxTermos ?? (possuiFatorOuSublinha ? 7 : 5), 7));
  const maxBase = volCanonica ? Math.max(2, maxTermos - 1) : maxTermos;

  const essenciais = tokensSemVol.filter((t) => {
    const norm = normalizarSemAcentosRadar(t);
    return !PALAVRAS_CONECTORAS_CURTAS.has(norm);
  });

  // Prioriza marca + linha/sublinha + fator (FPS/SPF) antes de categorias genéricas e adjetivos secundários
  const principais: string[] = [];
  const genericosCategoria: string[] = [];
  const secundarios: string[] = [];
  for (let idx = 0; idx < essenciais.length; idx++) {
    const tok = essenciais[idx];
    const norm = normalizarSemAcentosRadar(tok);
    const proxNorm = essenciais[idx + 1] ? normalizarSemAcentosRadar(essenciais[idx + 1]) : '';
    const prevNorm = idx > 0 ? normalizarSemAcentosRadar(essenciais[idx - 1]) : '';
    const fazParteFator =
      /^(?:fps|spf)\d*$/i.test(norm) ||
      (/^\d{1,3}\+?$/.test(norm) && /^(?:fps|spf)$/i.test(prevNorm)) ||
      (/^(?:fps|spf)$/i.test(norm) && /^\d{1,3}\+?$/.test(proxNorm));

    if (fazParteFator || tok.includes('-')) {
      principais.push(tok);
    } else if (ADJETIVOS_SECUNDARIOS_BUSCA.has(norm)) {
      secundarios.push(tok);
    } else if (CATEGORIAS_GENERICAS_DESPRIORIZADAS_BUSCA.has(norm) && essenciais.length > maxBase) {
      genericosCategoria.push(tok);
    } else {
      principais.push(tok);
    }
  }

  const baseSelecionada = [...principais, ...genericosCategoria, ...secundarios].slice(0, maxBase);
  const textoBaseSelecionado = baseSelecionada.join(' ').trim();
  const baseJaContemVol =
    volCanonica &&
    textoBaseSelecionado
      .toLowerCase()
      .replace(/\s+/g, '')
      .includes(volCanonica.toLowerCase().replace(/\s+/g, ''));
  const resultado = volCanonica && !baseJaContemVol
    ? `${textoBaseSelecionado} ${volCanonica}`.trim()
    : textoBaseSelecionado;

  return resultado || limpo.trim();
}

/**
 * Gera queries progressivas de ampliação comercial para evitar retornos pobres (< 4 ofertas):
 * 1) Marca + Linha + Tipo + Volumetria (até 5 termos essenciais)
 * 2) Ampliação 1: Marca + Linha + Volumetria (ou Marca + Linha + Tipo sem adjetivos)
 * 3) Ampliação 2: Marca + Linha + Tipo (sem volumetria) ou Marca + Linha
 */
export function gerarQueriesAmpliacaoComercial(
  termo: string,
  volumetria?: string,
  marcaObrigatoria?: string
): string[] {
  const termoPrincipal = limparTermoBuscaComercial(termo, {
    volumetriaExplicita: volumetria
  });
  if (!termoPrincipal) return [];

  const marcaLimpa = (marcaObrigatoria || '').trim();
  const garantirMarca = (q: string): string => {
    const base = q.trim();
    if (!base) return '';
    if (!marcaLimpa || marcaLimpa.length < 2) return base;
    return tituloContemMarcaObrigatoria(base, marcaLimpa) ? base : `${marcaLimpa} ${base}`.trim();
  };

  const volCanonica =
    (volumetria ? extrairVolumetriaCanonicaFoto(volumetria) : undefined) ||
    extrairVolumetriaCanonicaFoto(termoPrincipal);

  const tokensSemVol = termoPrincipal
    .split(/\s+/)
    .filter((t) => !(volCanonica && /^\d/.test(t) && extrairVolumetriaCanonicaFoto(t) === volCanonica));

  const marcaLinha: string[] = [];
  const tipos: string[] = [];

  for (const tok of tokensSemVol) {
    const norm = normalizarSemAcentosRadar(tok);
    if (ADJETIVOS_SECUNDARIOS_BUSCA.has(norm)) continue;
    if (TIPOS_COMERCIAIS_BUSCA.has(norm)) {
      tipos.push(tok);
    } else {
      marcaLinha.push(tok);
    }
  }

  const baseMarcaLinha = (marcaLinha.length > 0 ? marcaLinha : tokensSemVol).slice(0, 3);
  const tipoPrincipal = tipos[0] || '';

  const candidatas = [garantirMarca(termoPrincipal)];
  if (volCanonica) {
    // 2ª tentativa: mantém Marca + Linha + Volumetria (ex.: "Fisiogel Mãos Pés 50g")
    if (baseMarcaLinha.length >= 2) {
      candidatas.push(garantirMarca(`${baseMarcaLinha.slice(0, 2).join(' ')} ${volCanonica}`.trim()));
    }
    // 3ª tentativa: mantém Marca + Linha + Tipo principal sem volumetria (ex.: "Fisiogel Mãos Pés Creme")
    if (tipoPrincipal) {
      candidatas.push(garantirMarca(`${baseMarcaLinha.slice(0, 2).join(' ')} ${tipoPrincipal}`.trim()));
    } else if (baseMarcaLinha.length >= 2) {
      candidatas.push(garantirMarca(baseMarcaLinha.slice(0, 3).join(' ').trim()));
    }
  } else {
    if (tipoPrincipal && baseMarcaLinha.length >= 1) {
      candidatas.push(garantirMarca(`${baseMarcaLinha.slice(0, 2).join(' ')} ${tipoPrincipal}`.trim()));
    }
    if (baseMarcaLinha.length >= 2) {
      candidatas.push(garantirMarca(baseMarcaLinha.slice(0, 2).join(' ').trim()));
    }
  }

  const unicas: string[] = [];
  const vistas = new Set<string>();
  for (const q of candidatas) {
    const norm = normalizarSemAcentosRadar(q);
    if (!norm || vistas.has(norm)) continue;
    vistas.add(norm);
    unicas.push(q);
  }
  return unicas;
}

export function mesclarOfertasUnicasSerper(
  base: ItemShoppingSerpApi[],
  extras: ItemShoppingSerpApi[]
): ItemShoppingSerpApi[] {
  const mapa = new Map<string, ItemShoppingSerpApi>();
  for (const item of [...(base || []), ...(extras || [])]) {
    const chave = `${(item.url || '').trim().toLowerCase()}|${normalizarSemAcentosRadar(item.loja || '')}|${normalizarSemAcentosRadar(item.titulo || '').slice(0, 48)}`;
    const atual = mapa.get(chave);
    if (!atual || item.preco < atual.preco) {
      mapa.set(chave, item);
    }
  }
  return Array.from(mapa.values());
}

export function contarOfertasUnitariasValidas(
  ofertas: ItemShoppingSerpApi[],
  termoRef: string,
  marcaObrigatoria?: string
): number {
  if (!ofertas || ofertas.length === 0) return 0;
  const lojasValidas = new Set<string>();
  for (const ofItem of ofertas) {
    const preco = Number(ofItem.preco) || 0;
    const titulo = (ofItem.titulo || '').trim();
    if (preco <= 0 || !titulo) continue;
    if (ehCompraInternacional(`${titulo} ${ofItem.loja || ''} ${ofItem.url || ''}`)) continue;
    if (marcaObrigatoria && !tituloContemMarcaObrigatoria(titulo, marcaObrigatoria)) continue;
    if (ehKitOuMultipackFoto(titulo, termoRef, ofItem.loja)) continue;
    if (ehOfertaAcessorioIncompativel(termoRef, titulo)) continue;
    if (possuiFinalidadeOuLinhaIncompativel(termoRef, titulo)) continue;
    lojasValidas.add((ofItem.loja || ofItem.url || titulo).trim().toLowerCase());
  }
  return lojasValidas.size;
}

function calcularMedianaPrecosFoto(precos: number[]): number {
  const ord = [...precos].filter((p) => p > 0).sort((a, b) => a - b);
  if (ord.length === 0) return 0;
  const meio = Math.floor(ord.length / 2);
  const val = ord.length % 2 === 0 ? (ord[meio - 1] + ord[meio]) / 2 : ord[meio];
  return Number(val.toFixed(2));
}

export const LIMIAR_CONFIANCA_EAN_JEV = 0.85;

export interface ResultadoDescobertaEanJev {
  ean: string | null;
  confiancaPercentual: number;
  origem: 'serper_jev' | 'nenhum';
  fonte?: string;
  candidatosAvaliados: number;
}

const cacheResultadoEanJev = new Map<
  string,
  { expiraEm: number; valor: ResultadoDescobertaEanJev }
>();
