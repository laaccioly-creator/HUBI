import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  CheckCircle2,
  Tag,
  Layers,
  Image as ImageIcon,
  Camera,
  Upload,
  Link as LinkIcon,
  Loader2,
  Key,
  Check,
  X, Scale,
  AlertCircle,
  Package,
  Truck,
  Wrench,
  Boxes,
  Eye,
  Star,
  FolderPlus,
  ArrowRight,
  Calculator,
  Percent,
  Search,
  Building2,
  TrendingUp,
  TrendingDown,
  Store,
  ShoppingBag,
  Zap,
  RefreshCw,
  Lock,
  Globe,
  Clock,
  Calendar,
  MapPin,
  UserCheck,
  Home,
  ExternalLink,
  Copy,
  Pencil,
  Maximize2,
  Save
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import {
  ProdutoService,
  normalizarSiglaUnidade,
  formatarErroSalvamentoProduto
} from '../services/produtoService';
import { resolverUnidadeVendaSeguraIA } from '../utils/unidadesAferiveis';
import { overlayStackService } from '../services/overlayStackService';
import {
  ehUrlExternaParaEspelhar,
  ehUrlStorageProjeto,
  espelharImagemParaStorage,
  espelharListaImagensProduto,
  espelharLoteObrigatorioNoStorage
} from '../services/imagemStorageService';
import { agendamentoService } from '../services/agendamentoService';
import { comboService } from '../services/comboService';
import { logger } from '../services/loggerService';
import { formatarDataLocal } from '../utils/dateTime';
import {
  extrairChipsNivel,
  gerarChaveCombinacao,
  gerarCombinacaoNome,
  gerarMatrizCartesiana,
  normalizarChaveVariacao,
  parsearEntradaChips
} from '../utils/variacoesMatriz';
import {
  Categoria,
  Fornecedor,
  UnidadeMedida,
  UsuarioLoja,
  LocalPrestacaoServico,
  ModoTaxaDomicilio,
  ItemComboInput,
  Produto
} from '../types';
import { ConstrutorKitCombo } from './combos/ConstrutorKitCombo';
import { ModalDivergenciaPrecoCombo } from './combos/ModalDivergenciaPrecoCombo';
import { SeletorFotoVariacao } from './produtos/SeletorFotoVariacao';
import {
  obterArvoreCategorias,
  obterSubcategoriasDe,
  obterSubSubcategorias,
  obterCategoriaPaiId,
  obterSubcategoriaIdProduto,
  obterSubSubcategoriaIdProduto,
  resolverContextoTaxonomiaCategoria,
  salvarVinculoCategoriaPaiLocal,
  salvarVinculoSubcategoriaProdutoLocal,
  salvarVinculoSubSubcategoriaProdutoLocal
} from '../utils/categoriasHierarquia';
import { UNIDADES_PADRAO } from './CadastrosAuxiliares';
import { MobileHeader } from './layout/MobileHeader';
import { MoneyInput } from './ui/MoneyInput';
import { ModalGerenciarCategorias } from './ModalGerenciarCategorias';
import { ModalPesquisaFotosInternet } from './ModalPesquisaFotosInternet';
import { ModalConfirmarTipoItemIA } from './ModalConfirmarTipoItemIA';
import {
  ModalVolumetriaProduto,
  aplicarVolumetriaNoNome,
  deveDispensarModalVolumetria, // 🔴 [INCLUSÃO]
  ehValorUnidadePadrao, // 🔴 [INCLUSÃO]
  extrairVolumetriaDoNome,
  removerSufixoUnidadePadrao // 🔴 [INCLUSÃO]
} from './ModalVolumetriaProduto';
import { ModalOnboardingSerpApi } from './ModalOnboardingSerpApi';
import { SpinnerPesquisandoIA } from './SpinnerPesquisandoIA';
import { ModalDuvidaProdutoIA } from './ModalDuvidaProdutoIA';
import { ModalProdutoDuplicado } from './ModalProdutoDuplicado';
import { ModalEditorDescricaoComercial } from './ModalEditorDescricaoComercial';
import { ModalLeitorCodigoBarras } from './ModalLeitorCodigoBarras';
import {
  encontrarEansDuplicados,
  gerarProximoSkuLoja,
  gerarSkusParaVariacoes
} from '../utils/skuGenerator';
import { compararTamanhos, sortSizes, sortVariacoesPorTamanho } from '../utils/sortSizes';
import {
  buscarProdutoDuplicado,
  normalizarTextoProduto,
  type MotivoDuplicidade
} from '../utils/produtoDuplicado';
import {
  atualizarProdutoExistenteComIA,
  obterNomeSegmentoLoja,
  obterEspecialidadeLoja,
  obterLocalizacaoLoja,
  montarTextoContextoRadar,
  pesquisarPrecosRadarUnificadoProxy,
  calcularCustoEstimadoServico,
  calcularCustoConservadorPorRadar,
  getGeminiApiKey,
  salvarGeminiApiKey,
  obterOuBuscarGeminiApiKey,
  extrairDimensoesEPesoTexto,
  estimarDimensoesEPesoProduto,
  extrairJsonDoTexto,
  identificarProdutoPorFoto,
  identificarProdutoPorTextoOuEan,
  identificarTermoBuscaPorFotoIA,
  comprimirImagemParaIA,
  executarRequisicaoGemini,
  gerarDescricaoExclusivaIA
} from '../services/geminiService';
import {
  obterSerpApiKey,
  obterOuBuscarSerpApiKey,
  buscarPrecosShoppingSerpApi,
  ehCompraInternacional,
  ehOfertaKitOuMultipack,
  extrairQuantidadeMultipack,
  extrairTermoPrincipalProduto,
  produtoCombinaComSegmentoLoja,
  revalidarItensCacheUnitario
} from '../services/serpApiService';
import {
  catalogJevService,
  limparTermoBuscaComercial,
  sanitizarNomeComercialProduto
} from '../services/catalogJevService';
import {
  comprimirFotoProduto,
  gerarPayloadBase64IA,
  type CompressResult,
  type PayloadBase64IA
} from '../utils/imageCompressor';
import { ModalCameraCapturaMobile } from './ui/ModalCameraCapturaMobile';
import { SecaoFiscalProduto } from './fiscal/SecaoFiscalProduto';
import { DadosFiscaisProdutoForm } from '../services/fiscal/fiscalTypes';

const DADOS_FISCAIS_PRODUTO_PADRAO: DadosFiscaisProdutoForm = {
  ncm: '',
  cest: '',
  origem_mercadoria: 0,
  cfop_padrao: '5102',
  csosn_padrao: '102',
  unidade_tributavel: 'UN',
};

export interface PrecoConcorrente {
  loja: string;
  preco: number;
  tipo: string;
  url?: string;
}

export interface DadosMercadoIA {
  precoMedio: number;
  menorPreco: number;
  maiorPreco: number;
  totalPesquisados: number;
  concorrentes: PrecoConcorrente[];
  menoresPrecos: PrecoConcorrente[];
  maioresPrecos: PrecoConcorrente[];
  dataConsulta: string;
  tipoItem?: 'produto' | 'servico';
  contextoPesquisa?: string;
  chaveCache?: string;
  volumetriaPesquisada?: string;
}

export interface ProdutoSugeridoIA {
  nome: string;
  categoria_sugerida?: string;
  subcategoria_sugerida?: string;
  preco_venda_estimado?: number;
  preco_custo_estimado?: number;
  descricao?: string;
  tipo_unidade?: string;
  codigo_barras?: string;
  dados_mercado?: DadosMercadoIA;
  itens_radar?: any[];
  duvida?: boolean;
  diferencial?: string;
  opcoes_sugeridas?: ProdutoSugeridoIA[];
  peso_kg?: number;
  altura_cm?: number;
  largura_cm?: number;
  comprimento_cm?: number;
  foto_url?: string;
}

/**
 * Garante que a URL selecionada como Capa ocupe sempre a posição 0 (`fotos_urls[0]`),
 * preservando a ordem relativa das demais fotos sem duplicidades.
 */
export const promoverFotoParaCapa = (fotos: string[], urlCapa?: string): string[] => {
  const listaLimpa = Array.from(
    new Set((fotos || []).map((f) => String(f || '').trim()).filter(Boolean))
  );
  const capaLimpa = String(urlCapa || '').trim();
  if (!capaLimpa) return listaLimpa;
  return [capaLimpa, ...listaLimpa.filter((f) => f !== capaLimpa)];
};

const comprimirArquivoImagem = async (
  file: File | Blob
): Promise<{ blob: Blob; dataUrl: string; previewUrl: string }> => {
  const { blob, dataUrl, previewUrl } = await comprimirFotoProduto(file, {
    maxDimension: 1024,
    quality: 0.78
  });
  return { blob, dataUrl, previewUrl };
};

// Cache em memória do Base64 das fotos para análise instantânea pela IA sem precisar baixar da nuvem
const fotoBase64Cache = new Map<string, string>();
const fotoVisaoIACache = new Map<string, PayloadBase64IA>();

const uploadResultadoComprimidoParaSupabase = async (
  blob: Blob,
  dataUrl: string,
  lojaId: string
): Promise<{ publicUrl: string; dataUrl: string; payloadVisaoIA: PayloadBase64IA }> => {
  const ext = 'jpg';
  const nomeArquivo = `${lojaId || 'geral'}/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;
  const payloadVisaoIA = await gerarPayloadBase64IA(blob);

  // Salvar no cache local imediatamente
  fotoBase64Cache.set(dataUrl, dataUrl);
  fotoVisaoIACache.set(dataUrl, payloadVisaoIA);

  try {
    const { error } = await supabase.storage
      .from('produtos')
      .upload(nomeArquivo, blob, {
        contentType: 'image/jpeg',
        upsert: true
      });

    if (error) {
      console.warn('Aviso: Bucket "produtos" no Supabase Storage não disponível ou sem permissão pública. Usando imagem local temporária.', error);
      fotoBase64Cache.set(dataUrl, dataUrl);
      fotoVisaoIACache.set(dataUrl, payloadVisaoIA);
      return { publicUrl: dataUrl, dataUrl, payloadVisaoIA };
    }

    const { data: publicData } = supabase.storage
      .from('produtos')
      .getPublicUrl(nomeArquivo);

    const finalUrl = publicData?.publicUrl || dataUrl;
    fotoBase64Cache.set(finalUrl, dataUrl);
    fotoVisaoIACache.set(finalUrl, payloadVisaoIA);

    return {
      publicUrl: finalUrl,
      dataUrl,
      payloadVisaoIA
    };
  } catch (err) {
    console.warn('Erro ao salvar no Storage:', err);
    return { publicUrl: dataUrl, dataUrl, payloadVisaoIA };
  }
};

const uploadFotoParaSupabase = async (
  file: File,
  lojaId: string
): Promise<{ publicUrl: string; dataUrl: string; payloadVisaoIA: PayloadBase64IA }> => {
  const { blob, dataUrl, previewUrl } = await comprimirArquivoImagem(file);
  try {
    return await uploadResultadoComprimidoParaSupabase(blob, dataUrl, lojaId);
  } finally {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
  }
};

const processarListaConcorrentes = (
  rawList: any[],
  precoMedioFallback: number,
  precoCustoRef?: number,
  tipoItem?: 'produto' | 'servico'
): DadosMercadoIA => {
  const listaBruta: PrecoConcorrente[] = (Array.isArray(rawList) ? rawList : [])
    .map((c: any) => ({
      loja: String(c.loja || c.estabelecimento || 'Loja de Varejo'),
      preco: Number(c.preco || c.valor) || 0,
      tipo: String(c.tipo || 'Varejo Online'),
      observacao: c.observacao ? String(c.observacao) : undefined,
      url: (c.url || c.link || c.uri) ? String(c.url || c.link || c.uri) : undefined
    }))
    .filter(
      (c: PrecoConcorrente) =>
        c.preco > 0 && (tipoItem === 'servico' || !ehOfertaKitOuMultipack('', c.loja))
    );

  if (listaBruta.length === 0) {
    const fallback = Number(precoMedioFallback) || 0;
    return {
      precoMedio: fallback,
      menorPreco: fallback,
      maiorPreco: fallback,
      totalPesquisados: 0,
      concorrentes: [],
      menoresPrecos: [],
      maioresPrecos: [],
      dataConsulta: formatarDataLocal(new Date())
    };
  }

  // Remove qualquer eventual compra internacional antes do cálculo da mediana
  const listaNacional = listaBruta.filter(c => !ehCompraInternacional(`${c.loja} ${c.url || ''}`));
  const baseCalculo = listaNacional.length > 0 ? listaNacional : listaBruta;

  // Deduplica por loja mantendo estritamente o menor preço válido de cada loja
  const mapaLojasPre = new Map<string, PrecoConcorrente>();
  for (const item of baseCalculo) {
    const chaveLoja = item.loja.trim().toLowerCase();
    const existente = mapaLojasPre.get(chaveLoja);
    if (!existente || item.preco < existente.preco) {
      mapaLojasPre.set(chaveLoja, item);
    }
  }
  const baseDeduplicada = Array.from(mapaLojasPre.values()).sort(
    (a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja)
  );

  // Ordenar para calcular a mediana e aplicar piso/teto determinísticos
  const precosOrdenados = baseDeduplicada.map(c => c.preco);
  const meio = Math.floor(precosOrdenados.length / 2);
  const mediana = precosOrdenados.length % 2 === 0
    ? (precosOrdenados[meio - 1] + precosOrdenados[meio]) / 2
    : precosOrdenados[meio];

  const listaSemSubPiso = baseDeduplicada.filter(c => {
    if (precosOrdenados.length >= 3 && c.preco < mediana * 0.45) {
      return false;
    }
    if (precoCustoRef && precoCustoRef > 0 && c.preco < precoCustoRef * 0.65) {
      return false;
    }
    return true;
  });

  let baseFiltrada = listaSemSubPiso.length > 0 ? listaSemSubPiso : baseDeduplicada;
  if (tipoItem !== 'servico' && baseFiltrada.length >= 2) {
    const ordenadasPiso = [...baseFiltrada].sort((a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja));
    const menorPrecoValido = ordenadasPiso[0].preco;
    const dentroTetoUnitario = ordenadasPiso.filter(c => c.preco <= menorPrecoValido * 1.65);
    if (dentroTetoUnitario.length > 0) {
      baseFiltrada = dentroTetoUnitario;
    }
  }

  const ordenados = [...baseFiltrada]
    .sort((a, b) => a.preco - b.preco || a.loja.localeCompare(b.loja))
    .slice(0, 10);

  // Evitar repetir as mesmas lojas nas colunas "Menores Preços" e "Maiores Preços"
  let menoresPrecos: PrecoConcorrente[] = [];
  let maioresPrecos: PrecoConcorrente[] = [];

  if (ordenados.length === 1) {
    menoresPrecos = [ordenados[0]];
    maioresPrecos = [];
  } else if (ordenados.length >= 2) {
    const qtdMenores = Math.min(5, Math.ceil(ordenados.length / 2));
    menoresPrecos = ordenados.slice(0, qtdMenores);
    maioresPrecos = [...ordenados.slice(qtdMenores)].reverse().slice(0, 5);
  }

  const meioFinal = Math.floor(ordenados.length / 2);
  const medianaFinal =
    ordenados.length === 0
      ? 0
      : ordenados.length % 2 === 0
        ? (ordenados[meioFinal - 1].preco + ordenados[meioFinal].preco) / 2
        : ordenados[meioFinal].preco;
  const precoSugeridoMediana = Number(medianaFinal.toFixed(2));

  return {
    precoMedio: precoSugeridoMediana,
    menorPreco: ordenados.length > 0 ? ordenados[0].preco : precoSugeridoMediana,
    maiorPreco: ordenados.length > 0 ? ordenados[ordenados.length - 1].preco : precoSugeridoMediana,
    totalPesquisados: ordenados.length,
    concorrentes: ordenados,
    menoresPrecos,
    maioresPrecos,
    dataConsulta: formatarDataLocal(new Date())
  };
};

// Cache em Memória + localStorage para o Radar de Preços de Mercado (0ms para o mesmo termo e contexto pesquisados)
const cacheRadarMercadoMemoria = new Map<string, { timestamp: number; dados: DadosMercadoIA }>();

export const montarChaveCacheRadar = (
  termo: string,
  contexto?: {
    tipoItem?: 'produto' | 'servico';
    volumetria?: string;
    segmento?: string;
    especialidade?: string;
    categoriaNome?: string;
    subcategoriaNome?: string;
    grupoNome?: string;
    trilhaCategoria?: string;
    cidade?: string;
    estado?: string;
  }
): string => {
  const normalizar = (v?: string) =>
    (v || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
  const tipo = contexto?.tipoItem === 'servico' ? 'servico' : 'produto';
  return `hubi_radar_precos_cache_v9_${tipo}_${normalizar(termo)}`;
};

const sanitizarDadosRadarCache = (
  termo: string,
  dados: DadosMercadoIA | null | undefined,
  tipoItem?: 'produto' | 'servico'
): DadosMercadoIA | null => {
  if (!dados || !Array.isArray(dados.concorrentes) || dados.concorrentes.length === 0) {
    return null;
  }
  if ((dados.tipoItem || tipoItem) === 'servico') {
    return dados.totalPesquisados > 0 ? dados : null;
  }
  const validos = revalidarItensCacheUnitario(
    termo,
    dados.concorrentes.map((c) => ({
      titulo: termo,
      loja: c.loja,
      preco: c.preco,
      precoTexto: `R$ ${Number(c.preco || 0).toFixed(2)}`,
      url: c.url || '',
      tipo: c.tipo || 'Varejo'
    }))
  );
  if (validos.length === 0) return null;
  const ordenados = validos
    .map((v) => ({ loja: v.loja, preco: v.preco, tipo: v.tipo, url: v.url || undefined }))
    .sort((a, b) => a.preco - b.preco);
  const meio = Math.floor(ordenados.length / 2);
  const mediana =
    ordenados.length % 2 === 0
      ? (ordenados[meio - 1].preco + ordenados[meio].preco) / 2
      : ordenados[meio].preco;
  return {
    ...dados,
    precoMedio: Number(mediana.toFixed(2)),
    menorPreco: ordenados[0].preco,
    maiorPreco: ordenados[ordenados.length - 1].preco,
    totalPesquisados: ordenados.length,
    concorrentes: ordenados,
    menoresPrecos: ordenados.slice(0, 5),
    maioresPrecos: [...ordenados].reverse().slice(0, 5)
  };
};

export const obterCacheRadarMercado = (
  termo: string,
  contexto?: {
    tipoItem?: 'produto' | 'servico';
    volumetria?: string;
    segmento?: string;
    especialidade?: string;
    categoriaNome?: string;
    subcategoriaNome?: string;
    grupoNome?: string;
    trilhaCategoria?: string;
    cidade?: string;
    estado?: string;
  }
): DadosMercadoIA | null => {
  const chave = montarChaveCacheRadar(termo, contexto);
  const TTL_MS = 1000 * 60 * 60 * 6; // 6 horas
  const emMem = cacheRadarMercadoMemoria.get(chave);
  if (emMem && Date.now() - emMem.timestamp < TTL_MS && emMem.dados.totalPesquisados > 0) {
    return sanitizarDadosRadarCache(termo, emMem.dados, contexto?.tipoItem);
  }
  try {
    const salvo = localStorage.getItem(chave) || sessionStorage.getItem(chave);
    if (salvo) {
      const parsed = JSON.parse(salvo);
      if (Date.now() - parsed.timestamp < TTL_MS && parsed.dados?.totalPesquisados > 0) {
        const sanitizado = sanitizarDadosRadarCache(termo, parsed.dados, contexto?.tipoItem);
        if (sanitizado) {
          cacheRadarMercadoMemoria.set(chave, { timestamp: parsed.timestamp, dados: sanitizado });
          return sanitizado;
        }
      }
    }
  } catch {}
  return null;
};

export const salvarCacheRadarMercado = (
  termo: string,
  dados: DadosMercadoIA,
  contexto?: {
    tipoItem?: 'produto' | 'servico';
    volumetria?: string;
    segmento?: string;
    especialidade?: string;
    categoriaNome?: string;
    subcategoriaNome?: string;
    grupoNome?: string;
    trilhaCategoria?: string;
    cidade?: string;
    estado?: string;
  }
) => {
  if (!dados || dados.totalPesquisados === 0) return;
  const chave = montarChaveCacheRadar(termo, contexto);
  const item = { timestamp: Date.now(), dados };
  cacheRadarMercadoMemoria.set(chave, item);
  const serializado = JSON.stringify(item);
  try {
    localStorage.setItem(chave, serializado);
  } catch {}
  try {
    sessionStorage.setItem(chave, serializado);
  } catch {}
};

export const pesquisarPrecosMercadoIA = async (
  nomeProduto: string,
  categoriaNome?: string,
  barcode?: string,
  loja?: any,
  segmentoLoja?: string,
  opcoesExtras?: {
    descricao?: string;
    precoCusto?: number;
    precoVendaAtual?: number;
    tipoUnidade?: string;
    forcarAtualizacao?: boolean;
    tipoItem?: 'produto' | 'servico';
    volumetria?: string;
    segmento?: string;
    especialidade?: string;
    subcategoriaNome?: string;
    grupoNome?: string;
    trilhaCategoria?: string;
    cidade?: string;
    estado?: string;
  }
): Promise<DadosMercadoIA> => {
  const tInicioRadar = performance.now();
  const nomeOriginal = sanitizarNomeComercialProduto(nomeProduto || '');
  const tipoItemAtual: 'produto' | 'servico' = opcoesExtras?.tipoItem === 'servico' ? 'servico' : 'produto';
  const volumetriaBrutaRadar =
    tipoItemAtual === 'produto'
      ? (opcoesExtras?.volumetria?.trim() || extrairVolumetriaDoNome(nomeOriginal) || undefined)
      : undefined; // 🔴 [ALTERAÇÃO]
  const volumetriaEfetiva =
    volumetriaBrutaRadar && !ehValorUnidadePadrao(volumetriaBrutaRadar) ? volumetriaBrutaRadar : undefined; // 🔴 [INCLUSÃO] Ignora '1 Unidade (padrão)' na busca/cache
  const segmento = (opcoesExtras?.segmento || segmentoLoja || (loja ? obterNomeSegmentoLoja(loja) : '') || '').trim();
  const especialidade = (opcoesExtras?.especialidade ?? (loja ? obterEspecialidadeLoja(loja) : '')).trim();
  const locLoja = obterLocalizacaoLoja(loja);
  const cidade = (opcoesExtras?.cidade ?? locLoja.cidade).trim();
  const estado = (opcoesExtras?.estado ?? locLoja.estado).trim().toUpperCase();
  const trilhaCategoria = (
    opcoesExtras?.trilhaCategoria ||
    [categoriaNome, opcoesExtras?.subcategoriaNome, opcoesExtras?.grupoNome].filter(Boolean).join(' > ')
  ).trim();

  const nichoCompativelRadar = produtoCombinaComSegmentoLoja(nomeOriginal, `${segmento} ${especialidade}`);
  const contextoCache = {
    tipoItem: tipoItemAtual,
    volumetria: volumetriaEfetiva,
    segmento: nichoCompativelRadar ? segmento : undefined,
    especialidade: nichoCompativelRadar ? especialidade : undefined,
    categoriaNome: categoriaNome?.trim() || undefined,
    subcategoriaNome: opcoesExtras?.subcategoriaNome?.trim() || undefined,
    grupoNome: opcoesExtras?.grupoNome?.trim() || undefined,
    trilhaCategoria: trilhaCategoria || undefined,
    cidade,
    estado
  };
  const contextoPesquisaTexto = montarTextoContextoRadar(contextoCache);
  const termoCache = nomeOriginal.toLowerCase();
  const chaveAtual = montarChaveCacheRadar(termoCache, contextoCache);

  // 1. Verificação instantânea no Cache Local (Memória + localStorage) em 0ms
  if (!opcoesExtras?.forcarAtualizacao && termoCache) {
    const radarEmCache = obterCacheRadarMercado(termoCache, contextoCache);
    if (radarEmCache && radarEmCache.totalPesquisados > 0) {
      console.log(
        `%c[HUBI PERF ⏱️]%c [RADAR_PRECOS] ⚡ [CACHE INSTANTÂNEO] ${radarEmCache.totalPesquisados} fontes em ${Math.round(performance.now() - tInicioRadar)}ms para "${nomeOriginal}" (${contextoPesquisaTexto})`,
        'color: #0ea5e9; font-weight: bold;',
        'color: #38bdf8;'
      );
      return {
        ...radarEmCache,
        tipoItem: tipoItemAtual,
        contextoPesquisa: radarEmCache.contextoPesquisa || contextoPesquisaTexto,
        chaveCache: chaveAtual,
        volumetriaPesquisada: radarEmCache.volumetriaPesquisada || volumetriaEfetiva
      };
    }
  }

  // 2. Validação prévia apenas se não houver loja nem chave local (a Edge Function resolve herança/plataforma/secret)
  let serperKey = obterSerpApiKey(loja);
  if (!serperKey && loja?.id) {
    serperKey = await obterOuBuscarSerpApiKey(loja);
  }
  if (!serperKey && !loja?.id) {
    throw new Error(
      'Chave do Serper.dev não configurada para esta loja. Cadastre sua chave gratuita (2.500 consultas gratuitas em https://serper.dev/api-key) nas Configurações da Loja para usar o Radar de Preços.'
    );
  }

  // 3. Pipeline Unificado Ultrarrápido (Serper.dev ~300ms + 1 chamada Zero-Trust no gemini-proxy com gemini-3.5-flash-lite)
  const itensRadar = await pesquisarPrecosRadarUnificadoProxy({
    nomeItem: nomeOriginal,
    tipoItem: tipoItemAtual,
    volumetria: volumetriaEfetiva,
    categoriaNome,
    subcategoriaNome: opcoesExtras?.subcategoriaNome,
    grupoNome: opcoesExtras?.grupoNome,
    trilhaCategoria: trilhaCategoria || undefined,
    segmento,
    especialidade,
    cidade,
    estado,
    loja,
    ignorarCache: Boolean(opcoesExtras?.forcarAtualizacao)
  });

  console.log(
    `%c[HUBI PERF ⏱️]%c [RADAR_PRECOS:${tipoItemAtual.toUpperCase()}] Concluído em ${Math.round(performance.now() - tInicioRadar)}ms (${itensRadar.length} fontes via Serper + gemini-proxy)`,
    'color: #0ea5e9; font-weight: bold;',
    'color: #38bdf8;'
  );

  const precosOrdenadosRadar = itensRadar.map((i) => i.preco).filter((p) => p > 0).sort((a, b) => a - b);
  const meioRadar = Math.floor(precosOrdenadosRadar.length / 2);
  const medianaCalculada =
    precosOrdenadosRadar.length > 0
      ? Number(
          (
            precosOrdenadosRadar.length % 2 === 0
              ? (precosOrdenadosRadar[meioRadar - 1] + precosOrdenadosRadar[meioRadar]) / 2
              : precosOrdenadosRadar[meioRadar]
          ).toFixed(2)
        )
      : 0;

  const rawList = itensRadar.map((item) => ({
    loja: item.loja,
    preco: item.preco,
    tipo: item.tipo || (tipoItemAtual === 'servico' ? 'Estabelecimento Local' : 'Marketplace'),
    url: item.url
  }));

  const resultadoProcessado: DadosMercadoIA = {
    ...processarListaConcorrentes(
      rawList,
      medianaCalculada,
      undefined,
      tipoItemAtual
    ),
    tipoItem: tipoItemAtual,
    contextoPesquisa: contextoPesquisaTexto,
    chaveCache: chaveAtual,
    volumetriaPesquisada: volumetriaEfetiva
  };

  salvarCacheRadarMercado(termoCache, resultadoProcessado, contextoCache);
  return resultadoProcessado;
};

export const construirDadosMercadoDeItensRadar = (params: {
  nomeItem: string;
  itensRadar: Array<{ loja: string; preco: number; tipo?: string; url?: string }>;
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
}): DadosMercadoIA | null => {
  const nomeLimpo = (params.nomeItem || '').trim();
  if (!nomeLimpo || !Array.isArray(params.itensRadar) || params.itensRadar.length === 0) {
    return null;
  }

  const tipoItemAtual: 'produto' | 'servico' = params.tipoItem === 'servico' ? 'servico' : 'produto';
  const volumetriaBrutaParams = params.volumetria?.trim() || undefined; // 🔴 [INCLUSÃO]
  const volumetriaEfetiva =
    tipoItemAtual === 'produto' && volumetriaBrutaParams && !ehValorUnidadePadrao(volumetriaBrutaParams)
      ? volumetriaBrutaParams
      : undefined; // 🔴 [ALTERAÇÃO] Não propaga '1 Unidade (padrão)' para dadosMercado/UI
  const trilhaCategoria = (
    params.trilhaCategoria ||
    [params.categoriaNome, params.subcategoriaNome, params.grupoNome].filter(Boolean).join(' > ')
  ).trim();

  const contextoCache = {
    tipoItem: tipoItemAtual,
    volumetria: volumetriaEfetiva,
    segmento: (params.segmento || '').trim(),
    especialidade: (params.especialidade || '').trim(),
    categoriaNome: params.categoriaNome?.trim() || undefined,
    subcategoriaNome: params.subcategoriaNome?.trim() || undefined,
    grupoNome: params.grupoNome?.trim() || undefined,
    trilhaCategoria: trilhaCategoria || undefined,
    cidade: (params.cidade || '').trim(),
    estado: (params.estado || '').trim().toUpperCase()
  };

  const contextoPesquisaTexto = montarTextoContextoRadar(contextoCache);
  const termoCache = nomeLimpo.toLowerCase();
  const chaveAtual = montarChaveCacheRadar(termoCache, contextoCache);

  const precosOrdenados = params.itensRadar
    .map((i) => Number(i.preco) || 0)
    .filter((p) => p > 0)
    .sort((a, b) => a - b);
  const meio = Math.floor(precosOrdenados.length / 2);
  const medianaCalculada =
    precosOrdenados.length > 0
      ? Number(
          (
            precosOrdenados.length % 2 === 0
              ? (precosOrdenados[meio - 1] + precosOrdenados[meio]) / 2
              : precosOrdenados[meio]
          ).toFixed(2)
        )
      : 0;

  const rawList = params.itensRadar.map((item) => ({
    loja: item.loja,
    preco: item.preco,
    tipo: item.tipo || (tipoItemAtual === 'servico' ? 'Estabelecimento Local' : 'Marketplace'),
    url: item.url
  }));

  const resultado: DadosMercadoIA = {
    ...processarListaConcorrentes(rawList, medianaCalculada, undefined, tipoItemAtual),
    tipoItem: tipoItemAtual,
    contextoPesquisa: contextoPesquisaTexto,
    chaveCache: chaveAtual,
    volumetriaPesquisada: volumetriaEfetiva
  };

  if (resultado.totalPesquisados > 0) {
    salvarCacheRadarMercado(termoCache, resultado, contextoCache);
  }
  return resultado;
};


export const ProdutoCadastro: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { id } = useParams<{ id?: string }>();
  const ehEdicao = Boolean(id);
  const clonarId = !ehEdicao ? searchParams.get('clonar') : null;
  const retornoComboRaw = searchParams.get('retorno_combo');
  const retornoCombo =
    retornoComboRaw && retornoComboRaw.startsWith('/') && !retornoComboRaw.startsWith('//')
      ? retornoComboRaw
      : null;
  const [recarregarComboChave, setRecarregarComboChave] = useState<number>(0);
  const [focarItemComboId, setFocarItemComboId] = useState<string | null>(null);
  const nomeInputRef = useRef<HTMLInputElement | null>(null);
  const [nomeOrigemClone, setNomeOrigemClone] = useState<string | null>(null);
  const { loja, setLoja } = useAuth();
  const permissions = usePermissions();
  const { mostrarSucesso, mostrarAviso, mostrarErro } = useFeedbackModal();
  const segmentoLoja = useMemo(() => obterNomeSegmentoLoja(loja), [loja]);
  const especialidadeLoja = useMemo(() => obterEspecialidadeLoja(loja), [loja]);
  const localizacaoLoja = useMemo(() => obterLocalizacaoLoja(loja), [loja]);

  const [produtosDaLoja, setProdutosDaLoja] = useState<Produto[]>([]);
  const [duplicadoModal, setDuplicadoModal] = useState<{
    produto: Produto;
    motivo: MotivoDuplicidade;
    origem: 'ia' | 'salvar';
    fotoCapturada?: string;
  } | null>(null);
  const duplicidadeConfirmadaChaveRef = useRef<string | null>(null);

  useEffect(() => {
    if (!permissions.podeCadastrarAlterarProdutos) {
      navigate('/products');
    }
  }, [permissions.podeCadastrarAlterarProdutos, navigate]);

  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [carregandoProduto, setCarregandoProduto] = useState<boolean>(false);
  const [analisandoIA, setAnalisandoIA] = useState<boolean>(false);
  const [redigindoDescricaoIA, setRedigindoDescricaoIA] = useState<boolean>(false);
  const descricaoEditadaManualRef = useRef<boolean>(false);
  const [sucessoIAMsg, setSucessoIAMsg] = useState<string | null>(null);
  const [sugestaoPrecoIAPendente, setSugestaoPrecoIAPendente] = useState<{
    precoVenda: number;
    precoCusto: number;
    precoAtual: number;
  } | null>(null);

  // Modal de Categorias
  const [modalCategorias, setModalCategorias] = useState<boolean>(false);

  // Modal / Aba de Modo de Preenchimento Inteligente
  const [modoPreenchimentoIA, setModoPreenchimentoIA] = useState<'foto' | 'descricao' | 'barcode'>('foto');
  const [textoDescricaoIA, setTextoDescricaoIA] = useState<string>('');
  const [codigoBarrasIA, setCodigoBarrasIA] = useState<string>('');

  // Modal de Pesquisa de Fotos na Internet & Onboarding SerpApi (BYOK)
  const [modalFotosInternetAberto, setModalFotosInternetAberto] = useState<boolean>(false);
  const [modalOnboardingSerpApiAberto, setModalOnboardingSerpApiAberto] = useState<boolean>(false);

  // Confirmação única do Tipo do Item antes da primeira consulta de IA ou pesquisa de fotos
  const [tipoItemDefinidoPeloUsuario, setTipoItemDefinidoPeloUsuario] = useState<boolean>(() => Boolean(id));
  const [acaoPendenteConfirmacaoTipo, setAcaoPendenteConfirmacaoTipo] = useState<'ia' | 'fotos' | null>(null);
  const [acaoPendenteVolumetria, setAcaoPendenteVolumetria] = useState<
    | null
    | { acao: 'radar' }
    | { acao: 'fotos' }
    | { acao: 'preencher_ia'; modoAcao: 'preencher' | 'atualizar'; tipoItemEfetivo: 'produto' | 'servico' }
  >(null);
  const [volumetriaAtivaRadar, setVolumetriaAtivaRadar] = useState<string | undefined>(undefined);
  const [nomeBuscaFotosOverride, setNomeBuscaFotosOverride] = useState<string | null>(null);
  const medidaJaPerguntadaRef = useRef<boolean>(false); // 🔴 [INCLUSÃO] Exibe modal de tamanho/volumetria no máximo 1x por cadastro

  const verificarVolumetriaAntesDeAcaoIA = (
    acaoPendente:
      | { acao: 'radar' }
      | { acao: 'fotos' }
      | { acao: 'preencher_ia'; modoAcao: 'preencher' | 'atualizar'; tipoItemEfetivo: 'produto' | 'servico' },
    opcoes?: {
      tipoItemOverride?: 'produto' | 'servico';
      nomeOverride?: string;
      pularVolumetria?: boolean;
    }
  ): boolean => {
    const tipoEfetivo: 'produto' | 'servico' =
      (opcoes?.tipoItemOverride ?? tipoItem) === 'servico' ? 'servico' : 'produto';
    const nomeEfetivo = (opcoes?.nomeOverride ?? nome).trim();
    const segmentoEfetivoVolumetria = [
      segmentoLoja,
      (loja as any)?.segmento,
      (loja as any)?.ramo_negocio,
      (loja as any)?.configuracoes_extras?.perfil_negocio?.segmento
    ]
      .filter(Boolean)
      .join(' '); // 🔴 [INCLUSÃO]

    if (
      tipoEfetivo === 'produto' &&
      nomeEfetivo &&
      !opcoes?.pularVolumetria &&
      !deveDispensarModalVolumetria({ // 🔴 [ALTERAÇÃO]
        nome: nomeEfetivo,
        unidade: tipoUnidade,
        segmentoLoja: segmentoEfetivoVolumetria,
        medidaJaPerguntada: medidaJaPerguntadaRef.current
      })
    ) {
      setAcaoPendenteVolumetria(acaoPendente);
      return true;
    }
    return false;
  };

  const executarAbrirPesquisaFotos = async (opcoes?: {
    tipoItemOverride?: 'produto' | 'servico';
    nomeOverride?: string;
    pularVolumetria?: boolean;
  }) => {
    const nomeEfetivo = (opcoes?.nomeOverride ?? nome).trim();
    const eanEfetivo = tipoItem === 'produto' ? codigoBarras.trim() : '';
    const fotoExistente = fotoPrincipal || fotosUrls[0];

    if (!nomeEfetivo && !eanEfetivo && !fotoExistente) {
      mostrarAviso(
        'Informe o nome do produto ou adicione uma foto antes de pesquisar fotos na internet.',
        'Fotos na Internet'
      );
      return;
    }

    if (nomeEfetivo && verificarVolumetriaAntesDeAcaoIA({ acao: 'fotos' }, opcoes)) {
      return;
    }

    let chave = obterSerpApiKey(loja);
    if (!chave && loja?.id) {
      chave = await obterOuBuscarSerpApiKey(loja);
      if (chave && setLoja && loja) {
        setLoja({ ...loja, serper_api_key: chave });
      }
    }

    if (!chave && !loja?.id) {
      mostrarAviso(
        'Cadastre a sua chave gratuita do Serper.dev (2.500 consultas gratuitas em https://serper.dev/api-key) nas Configurações da Loja (ou preencha no assistente a seguir) para buscar fotos de produtos.',
        'Chave Serper.dev Necessária'
      );
      setModalOnboardingSerpApiAberto(true);
      return;
    }

    let nomeIdentificado = '';
    if (!nomeEfetivo && !eanEfetivo && fotoExistente) {
      setAnalisandoIA(true);
      try {
        let payloadEfetivo = obterPayloadVisaoIAParaUrl(fotoExistente);
        if (!payloadEfetivo) {
          const conv = await comprimirImagemParaIA(fotoExistente);
          payloadEfetivo = { base64Limpo: conv.base64, mimeType: conv.mimeType };
        }
        const ident = await identificarTermoBuscaPorFotoIA(
          fotoExistente,
          segmentoLoja,
          loja,
          undefined,
          payloadEfetivo
        );
        if (ident?.termoCompleto) {
          nomeIdentificado = ident.termoCompleto.trim();
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Não foi possível identificar a foto.';
        mostrarAviso(
          `Não foi possível identificar o nome pela foto (${msg}). Digite o termo de busca no campo abaixo.`,
          'Fotos na Internet'
        );
      } finally {
        setAnalisandoIA(false);
      }
    }

    setNomeBuscaFotosOverride(nomeIdentificado || opcoes?.nomeOverride || null);
    setModalFotosInternetAberto(true);
  };

  const handleAbrirPesquisaFotos = async () => {
    const nomeAtual = nome.trim();
    const eanAtual = tipoItem === 'produto' ? codigoBarras.trim() : '';
    const fotoAtual = fotoPrincipal || fotosUrls[0];

    if (!nomeAtual && !eanAtual && !fotoAtual) {
      mostrarAviso(
        'Informe o nome do produto ou adicione uma foto antes de pesquisar fotos na internet.',
        'Fotos na Internet'
      );
      return;
    }

    if (!tipoItemDefinidoPeloUsuario) {
      setAcaoPendenteConfirmacaoTipo('fotos');
      return;
    }

    if (!nomeAtual && !eanAtual && fotoAtual) {
      await executarAbrirPesquisaFotos();
      return;
    }
    await executarAbrirPesquisaFotos();
  };

  // Modal de Dúvida / Seleção de Produto pela IA
  const [modalDuvidaAberto, setModalDuvidaAberto] = useState<boolean>(false);
  const [opcoesDuvidaIA, setOpcoesDuvidaIA] = useState<ProdutoSugeridoIA[]>([]);

  // Refs de Galeria e Controle de ObjectURLs temporárias
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  const registrarPreviewUrl = useCallback((url?: string) => {
    if (url && url.startsWith('blob:')) {
      previewUrlsRef.current.add(url);
    }
  }, []);

  const revogarPreviewUrl = useCallback((url?: string) => {
    if (url && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignora caso já tenha sido revogada
      }
      previewUrlsRef.current.delete(url);
    }
  }, []);

  const revogarPreviewUrls = useCallback(() => {
    previewUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignora caso já tenha sido revogada
      }
    });
    previewUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      revogarPreviewUrls();
    };
  }, [revogarPreviewUrls]);

  // Câmera Ao Vivo In-App (ModalCameraCapturaMobile - anti-OOM no Android)
  const [modalCameraAoVivoAberto, setModalCameraAoVivoAberto] = useState<boolean>(false);
  const capturaCameraParaIARef = useRef<boolean>(false);

  const CHAVE_RASCUNHO = `hubi_rascunho_novo_produto_${loja?.id || 'padrao'}`;

  // Recupera rascunho salvo do formulário exclusivamente ao retornar de cadastros auxiliares (categorias/fornecedores/unidades)
  const rascunhoSalvo = useMemo(() => {
    if (ehEdicao || clonarId) return null;
    try {
      const vindoDeAuxiliares = sessionStorage.getItem('hubi_origem_cadastro_produto');
      if (vindoDeAuxiliares) {
        sessionStorage.removeItem('hubi_origem_cadastro_produto');
        const salvo = sessionStorage.getItem(`hubi_rascunho_novo_produto_${loja?.id || 'padrao'}`);
        if (salvo) return JSON.parse(salvo);
      } else {
        // Se entrou de forma direta para cadastrar um novo produto, limpa qualquer rascunho órfão residual
        sessionStorage.removeItem(`hubi_rascunho_novo_produto_${loja?.id || 'padrao'}`);
      }
    } catch {}
    return null;
  }, [ehEdicao, clonarId, loja?.id]);

  // Estados do Produto (Fotos - até 7)
  const [fotosUrls, setFotosUrls] = useState<string[]>(() =>
    promoverFotoParaCapa(rascunhoSalvo?.fotosUrls || [], rascunhoSalvo?.fotoPrincipal)
  );
  const [fotoPrincipal, setFotoPrincipal] = useState<string>(
    () =>
      promoverFotoParaCapa(rascunhoSalvo?.fotosUrls || [], rascunhoSalvo?.fotoPrincipal)[0] || ''
  );

  const handleDefinirFotoCapa = (urlSelecionada: string) => {
    setFotosUrls((prev) => promoverFotoParaCapa(prev, urlSelecionada));
    setFotoPrincipal(urlSelecionada);
  };
  const [fotoPrincipalBase64IA, setFotoPrincipalBase64IA] = useState<{
    url: string;
    payload: PayloadBase64IA;
  } | null>(null);

  const obterPayloadVisaoIAParaUrl = (url?: string | null): PayloadBase64IA | null => {
    if (!url) return null;
    const cached = fotoVisaoIACache.get(url);
    if (cached) return cached;
    if (fotoPrincipalBase64IA && fotoPrincipalBase64IA.url === url) {
      return fotoPrincipalBase64IA.payload;
    }
    return null;
  };
  const [novaFotoUrl, setNovaFotoUrl] = useState<string>('');
  const [mostrarUrlInput, setMostrarUrlInput] = useState<boolean>(false);
  const [fazendoUploadFoto, setFazendoUploadFoto] = useState<boolean>(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string>('');

  const [ativo, setAtivo] = useState<boolean>(() => rascunhoSalvo?.ativo ?? true);
  const [tipoItem, setTipoItem] = useState<'produto' | 'servico'>(() => (rascunhoSalvo?.tipoItem as any) || 'produto');
  const [nome, setNome] = useState<string>(() => rascunhoSalvo?.nome || '');
  const [codigoInterno, setCodigoInterno] = useState<string>(() => rascunhoSalvo?.codigoInterno || '');
  const [codigoBarras, setCodigoBarras] = useState<string>(() => rascunhoSalvo?.codigoBarras || '');
  const [categoriaId, setCategoriaId] = useState<string>(() => rascunhoSalvo?.categoriaId || '');
  const [subcategoriaId, setSubcategoriaId] = useState<string>(() => rascunhoSalvo?.subcategoriaId || '');
  const [subSubcategoriaId, setSubSubcategoriaId] = useState<string>(() => (rascunhoSalvo as any)?.subSubcategoriaId || '');
  const [criandoGrupoInline, setCriandoGrupoInline] = useState<boolean>(false);
  const [novoGrupoInlineNome, setNovoGrupoInlineNome] = useState<string>('');
  const [salvandoGrupoInline, setSalvandoGrupoInline] = useState<boolean>(false);
  const [fornecedorId, setFornecedorId] = useState<string>(() => rascunhoSalvo?.fornecedorId || '');

  // Estados do Módulo de Agendamento de Serviços e Kits/Combos Unificados
  const [ehCombo, setEhCombo] = useState<boolean>(() => Boolean((rascunhoSalvo as any)?.ehCombo || false));
  const [totaisReferenciaCombo, setTotaisReferenciaCombo] = useState<{ precoAvulsoTotal: number; custoTotal: number }>({
    precoAvulsoTotal: 0,
    custoTotal: 0
  });
  const [modalDivergenciaPrecoComboAberto, setModalDivergenciaPrecoComboAberto] = useState<boolean>(false);
  const [exclusivoCombo, setExclusivoCombo] = useState<boolean>(() => Boolean((rascunhoSalvo as any)?.exclusivoCombo || false));
  const [itensCombo, setItensCombo] = useState<ItemComboInput[]>(() =>
    Array.isArray((rascunhoSalvo as any)?.itensCombo) ? (rascunhoSalvo as any).itensCombo : []
  );
  const [requerAgendamento, setRequerAgendamento] = useState<boolean>(() => Boolean((rascunhoSalvo as any)?.requerAgendamento || false));
  const [permiteEscalonamentoGerencia, setPermiteEscalonamentoGerencia] = useState<boolean>(() => (rascunhoSalvo as any)?.permiteEscalonamentoGerencia !== false);
  const [duracaoEstimadaMinutos, setDuracaoEstimadaMinutos] = useState<number>(() => Number((rascunhoSalvo as any)?.duracaoEstimadaMinutos) || 30);
  const [diasAntecedenciaPadrao, setDiasAntecedenciaPadrao] = useState<number>(() => Math.max(0, Number((rascunhoSalvo as any)?.diasAntecedenciaPadrao) || 0));
  const [requerDataEvento, setRequerDataEvento] = useState<boolean>(() => Boolean((rascunhoSalvo as any)?.requerDataEvento || false));
  const [localPrestacaoServico, setLocalPrestacaoServico] = useState<LocalPrestacaoServico>(() => (rascunhoSalvo as any)?.localPrestacaoServico || 'loja');
  const [profissionaisHabilitadosIds, setProfissionaisHabilitadosIds] = useState<string[]>([]);
  const [colaboradoresPrestadoresLoja, setColaboradoresPrestadoresLoja] = useState<UsuarioLoja[]>([]);

  // Taxa de Atendimento a Domicílio / Visita Técnica (Exceção por Serviço)
  const [modoTaxaDomicilio, setModoTaxaDomicilio] = useState<ModoTaxaDomicilio>(
    () => (rascunhoSalvo as any)?.modoTaxaDomicilio || 'padrao'
  );
  const [taxaDeslocamentoEspecifica, setTaxaDeslocamentoEspecifica] = useState<number | string>(
    () => (rascunhoSalvo as any)?.taxaDeslocamentoEspecifica ?? 0
  );
  const [abaterTaxaDomicilioAoFecharServico, setAbaterTaxaDomicilioAoFecharServico] = useState<boolean>(
    () => Boolean((rascunhoSalvo as any)?.abaterTaxaDomicilioAoFecharServico)
  );

  // Categorias principais (aquelas onde categoria_pai_id é nulo/vazio)
  const categoriasPrincipais = useMemo(() => {
    return categorias
      .filter(c => !c.categoria_pai_id && !obterCategoriaPaiId(c, loja?.id))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [categorias, loja?.id]);

  // Subcategorias disponíveis da categoria principal selecionada
  const subcategoriasDisponiveis = useMemo(() => {
    if (!categoriaId) return [];
    return categorias
      .filter(c => c.categoria_pai_id === categoriaId || (loja?.id ? obterCategoriaPaiId(c, loja.id) === categoriaId : false))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [categorias, categoriaId, loja?.id]);

  // Grupos / Sub-subcategorias (Nível 3) disponíveis da subcategoria selecionada
  const subSubcategoriasDisponiveis = useMemo(() => {
    return obterSubSubcategorias(categorias, subcategoriaId, loja?.id);
  }, [categorias, subcategoriaId, loja?.id]);

  const contextoTaxonomia = useMemo(
    () => resolverContextoTaxonomiaCategoria(categorias, categoriaId, subcategoriaId, subSubcategoriaId, loja?.id),
    [categorias, categoriaId, subcategoriaId, subSubcategoriaId, loja?.id]
  );
  const [descricao, setDescricao] = useState<string>(() => rascunhoSalvo?.descricao || '');
  const [tipoUnidade, setTipoUnidade] = useState<string>(() => rascunhoSalvo?.tipoUnidade || 'un');
  const [vendaPorPeso, setVendaPorPeso] = useState<boolean>(() => Boolean((rascunhoSalvo as any)?.vendaPorPeso || false));
  const [codigoBalanca, setCodigoBalanca] = useState<string>(() => (rascunhoSalvo as any)?.codigoBalanca || '');

  // Dimensões e Peso para Frete (Preenchido Automaticamente por IA / Regex)
  const [pesoKg, setPesoKg] = useState<string>(() => rascunhoSalvo?.pesoKg || '');
  const [alturaCm, setAlturaCm] = useState<string>(() => rascunhoSalvo?.alturaCm || '');
  const [larguraCm, setLarguraCm] = useState<string>(() => rascunhoSalvo?.larguraCm || '');
  const [comprimentoCm, setComprimentoCm] = useState<string>(() => rascunhoSalvo?.comprimentoCm || '');
  const [dadosFiscais, setDadosFiscais] = useState<DadosFiscaisProdutoForm>(DADOS_FISCAIS_PRODUTO_PADRAO);
  const [detectandoDimensoes, setDetectandoDimensoes] = useState<boolean>(false);
  const [melhorandoDescricaoIA, setMelhorandoDescricaoIA] = useState<boolean>(false);
  const [modalEditorDescricaoAberto, setModalEditorDescricaoAberto] = useState<boolean>(false);

  // Preços
  const [precoCusto, setPrecoCusto] = useState<string>(() => rascunhoSalvo?.precoCusto || '0.00');
  const [precoVendaVarejo, setPrecoVendaVarejo] = useState<string>(() => rascunhoSalvo?.precoVendaVarejo || '');

  const [precoVendaAtacado, setPrecoVendaAtacado] = useState<string>(() => rascunhoSalvo?.precoVendaAtacado || '');
  const [tipoMinimoAtacado, setTipoMinimoAtacado] = useState<'quantidade' | 'valor'>(() => rascunhoSalvo?.tipoMinimoAtacado || 'quantidade');
  const [qtdMinimaAtacado, setQtdMinimaAtacado] = useState<string>(() => {
    const val = rascunhoSalvo?.qtdMinimaAtacado;
    return val && val !== '6' && Number(val) > 0 ? String(val) : '';
  });
  const [atacadoMinimoAtivo, setAtacadoMinimoAtivo] = useState<boolean>(() => Boolean(rascunhoSalvo?.atacadoMinimoAtivo));
  const [valorMinimoAtacado, setValorMinimoAtacado] = useState<string>(() => rascunhoSalvo?.valorMinimoAtacado || '300.00');

  const [precoVendaAutoatacado, setPrecoVendaAutoatacado] = useState<string>(() => rascunhoSalvo?.precoVendaAutoatacado || '');
  const [tipoMinimoAutoatacado, setTipoMinimoAutoatacado] = useState<'quantidade' | 'valor'>(() => rascunhoSalvo?.tipoMinimoAutoatacado || 'quantidade');
  const [qtdMinimaAutoatacado, setQtdMinimaAutoatacado] = useState<string>(() => {
    const val = rascunhoSalvo?.qtdMinimaAutoatacado;
    return val && val !== '24' && Number(val) > 0 ? String(val) : '';
  });
  const [distribuidorMinimoAtivo, setDistribuidorMinimoAtivo] = useState<boolean>(() => Boolean(rascunhoSalvo?.distribuidorMinimoAtivo));
  const [valorMinimoAutoatacado, setValorMinimoAutoatacado] = useState<string>(() => rascunhoSalvo?.valorMinimoAutoatacado || '1000.00');

  const [precoPromocional, setPrecoPromocional] = useState<string>(() => rascunhoSalvo?.precoPromocional || '');
  const [promocaoAtiva, setPromocaoAtiva] = useState<boolean>(() => rascunhoSalvo?.promocaoAtiva ?? false);

  // Modalidades comerciais habilitadas em Configurações -> Tipos de Venda
  const { atacadoLojaAtivo, distribuidorLojaAtivo } = useMemo(() => {
    const tiposVendaLoja = (loja as any)?.tipos_venda || (loja as any)?.configuracoes_extras?.tipos_venda_ativos || {};
    const atacado =
      tiposVendaLoja.atacado !== undefined
        ? Boolean(tiposVendaLoja.atacado)
        : (loja as any)?.permite_atacado !== undefined
          ? Boolean((loja as any).permite_atacado)
          : true;
    const distribuidor =
      tiposVendaLoja.distribuidor !== undefined
        ? Boolean(tiposVendaLoja.distribuidor)
        : (loja as any)?.permite_distribuidor !== undefined
          ? Boolean((loja as any).permite_distribuidor)
          : true;
    return { atacadoLojaAtivo: atacado, distribuidorLojaAtivo: distribuidor };
  }, [loja]);

  // Estoque & Visibilidade
  const [quantidadeEstoque, setQuantidadeEstoque] = useState<string>(() => rascunhoSalvo?.quantidadeEstoque || '0');
  const [estoqueMinimoAlerta, setEstoqueMinimoAlerta] = useState<string>(() => rascunhoSalvo?.estoqueMinimoAlerta || '5');
  const [dataValidade, setDataValidade] = useState<string>(() => rascunhoSalvo?.dataValidade || '');
  const [exibirCatalogo, setExibirCatalogo] = useState<boolean>(() => rascunhoSalvo?.exibirCatalogo ?? true);
  const [destaque, setDestaque] = useState<boolean>(() => rascunhoSalvo?.destaque ?? false);

  // Variações Simplificadas e Grade 2 Níveis
  const [temVariacoes, setTemVariacoes] = useState<boolean>(() => rascunhoSalvo?.temVariacoes ?? false);
  const [nomeTipoVariacao, setNomeTipoVariacao] = useState<string>(() => rascunhoSalvo?.nomeTipoVariacao || ''); // Ex: "Cor", "Tamanho", "Sabor"
  const [temSegundoNivelVariacao, setTemSegundoNivelVariacao] = useState<boolean>(() => rascunhoSalvo?.temSegundoNivelVariacao ?? false);
  const [nomeTipoVariacao2, setNomeTipoVariacao2] = useState<string>(() => rascunhoSalvo?.nomeTipoVariacao2 || ''); // Ex: "Cor", "Voltagem"
  const [etapaVariacao, setEtapaVariacao] = useState<number>(() => rascunhoSalvo?.etapaVariacao || 1); // 1: Nome do Tipo, 2: Opções e Estoques
  const [opcoesVariacao, setOpcoesVariacao] = useState<Array<{
    id: string;
    nome: string;
    valor2?: string;
    combinacaoNome?: string;
    estoque: string;
    precoVarejo: string;
    precoAtacado: string;
    sku?: string;
    barcode: string;
    imagemUrl?: string;
    imagensUrls?: string[];
  }>>(() => rascunhoSalvo?.opcoesVariacao || []);
  const [opcoesNivel1Chips, setOpcoesNivel1Chips] = useState<string[]>(() => rascunhoSalvo?.opcoesNivel1Chips || []);
  const [opcoesNivel2Chips, setOpcoesNivel2Chips] = useState<string[]>(() => rascunhoSalvo?.opcoesNivel2Chips || []);
  const [fotosPorNivel2, setFotosPorNivel2] = useState<Record<string, string[]>>({});
  const [novoChipNivel1, setNovoChipNivel1] = useState<string>('');
  const [novoChipNivel2, setNovoChipNivel2] = useState<string>('');
  const [novaOpcaoNome, setNovaOpcaoNome] = useState<string>('');
  const [novaOpcaoEstoque, setNovaOpcaoEstoque] = useState<string>('');
  const [gerandoSku, setGerandoSku] = useState<boolean>(false);
  const [scannerAlvo, setScannerAlvo] = useState<
    null | { tipo: 'produto' } | { tipo: 'variacao'; id: string; rotulo?: string }
  >(null);

  const skuPaiEditadoManualmenteRef = useRef<boolean>(false);
  const skusVariacoesManuaisRef = useRef<Set<string>>(new Set());
  const eanVariacoesInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [unidadesLista, setUnidadesLista] = useState<Array<{ sigla: string; nome: string }>>(
    UNIDADES_PADRAO.map(u => ({ sigla: u.sigla, nome: u.nome }))
  );

  // Radar de Preços de Mercado (IA)
  const [modalRadarAberto, setModalRadarAberto] = useState<boolean>(false);
  const [dadosMercado, setDadosMercado] = useState<DadosMercadoIA | null>(() => rascunhoSalvo?.dadosMercado || null);
  const [buscandoMercado, setBuscandoMercado] = useState<boolean>(false);
  const [erroMercado, setErroMercado] = useState<string | null>(null);

  // Regras de Precificação (Descontos padrão da loja)
  const [regrasPrecificacao, setRegrasPrecificacao] = useState<{
    descontoAtacado: number;
    tipoMinimoAtacado: 'quantidade' | 'valor' | 'hibrido' | 'minimo_sku' | string;
    qtdMinimaAtacado: number;
    valorMinimoAtacado: number;
    descontoAutoatacado: number;
    tipoMinimoAutoatacado: 'quantidade' | 'valor' | 'hibrido' | 'minimo_sku' | string;
    qtdMinimaAutoatacado: number;
    valorMinimoAutoatacado: number;
  }>({
    descontoAtacado: 20,
    tipoMinimoAtacado: 'quantidade',
    qtdMinimaAtacado: 6,
    valorMinimoAtacado: 300,
    descontoAutoatacado: 25,
    tipoMinimoAutoatacado: 'quantidade',
    qtdMinimaAutoatacado: 24,
    valorMinimoAutoatacado: 1000
  });

  const { setTemAlteracoesNaoSalvas, verificarSaidaComConfirmacao } = useFeedbackModal();
  const [snapshotInicial, setSnapshotInicial] = useState<string>('');

  const gerarSnapshotProduto = useCallback((dados: any) => {
    return JSON.stringify({
      nome: (dados.nome || '').trim(),
      codigoInterno: (dados.codigoInterno || '').trim(),
      codigoBarras: (dados.codigoBarras || '').trim(),
      categoriaId: dados.categoriaId || '',
      subcategoriaId: dados.subcategoriaId || '',
      subSubcategoriaId: dados.subSubcategoriaId || '',
      fornecedorId: dados.fornecedorId || '',
      descricao: (dados.descricao || '').trim(),
      tipoUnidade: dados.tipoUnidade || 'un',
      precoCusto: dados.precoCusto ? Number(dados.precoCusto).toFixed(2) : '0.00',
      precoVendaVarejo: dados.precoVendaVarejo ? Number(dados.precoVendaVarejo).toFixed(2) : '',
      precoVendaAtacado: dados.precoVendaAtacado ? Number(dados.precoVendaAtacado).toFixed(2) : '',
      tipoMinimoAtacado: dados.tipoMinimoAtacado || 'quantidade',
      qtdMinimaAtacado: dados.qtdMinimaAtacado && Number(dados.qtdMinimaAtacado) > 0 ? String(dados.qtdMinimaAtacado) : '',
      valorMinimoAtacado: dados.valorMinimoAtacado ? String(dados.valorMinimoAtacado) : '300.00',
      precoVendaAutoatacado: dados.precoVendaAutoatacado ? Number(dados.precoVendaAutoatacado).toFixed(2) : '',
      tipoMinimoAutoatacado: dados.tipoMinimoAutoatacado || 'quantidade',
      qtdMinimaAutoatacado: dados.qtdMinimaAutoatacado && Number(dados.qtdMinimaAutoatacado) > 0 ? String(dados.qtdMinimaAutoatacado) : '',
      valorMinimoAutoatacado: dados.valorMinimoAutoatacado ? String(dados.valorMinimoAutoatacado) : '1000.00',
      precoPromocional: dados.precoPromocional ? Number(dados.precoPromocional).toFixed(2) : '',
      promocaoAtiva: Boolean(dados.promocaoAtiva),
      quantidadeEstoque: String(dados.quantidadeEstoque || 0),
      estoqueMinimoAlerta: String(dados.estoqueMinimoAlerta || 5),
      dataValidade: dados.dataValidade || '',
      exibirCatalogo: Boolean(dados.exibirCatalogo),
      exclusivoCombo: Boolean(dados.exclusivoCombo),
      ehCombo: Boolean(dados.ehCombo),
      destaque: Boolean(dados.destaque),
      ativo: dados.ativo !== false,
      tipoItem: dados.tipoItem || 'produto',
      requerAgendamento: Boolean(dados.requerAgendamento),
      profissionaisHabilitadosIds: Array.isArray(dados.profissionaisHabilitadosIds)
        ? [...dados.profissionaisHabilitadosIds].sort()
        : [],
      fotosUrls: Array.isArray(dados.fotosUrls) ? dados.fotosUrls : [],
      fotoPrincipal: dados.fotoPrincipal || '',
      temVariacoes: Boolean(dados.temVariacoes),
      nomeTipoVariacao: dados.nomeTipoVariacao || 'Opção',
      temSegundoNivelVariacao: Boolean(dados.temSegundoNivelVariacao),
      nomeTipoVariacao2: dados.nomeTipoVariacao2 || '',
      opcoesVariacao: (dados.opcoesVariacao || []).map((v: any) => {
        const imgs = Array.isArray(v.imagensUrls) && v.imagensUrls.length > 0
          ? v.imagensUrls.map((u: any) => String(u || '').trim()).filter(Boolean).slice(0, 5)
          : v.imagemUrl
          ? [String(v.imagemUrl).trim()]
          : [];
        return {
          id: v.id || '',
          nome: (v.nome || '').trim(),
          valor2: (v.valor2 || '').trim(),
          estoque: String(v.estoque || 0),
          precoVarejo: v.precoVarejo ? Number(v.precoVarejo).toFixed(2) : '',
          precoAtacado: v.precoAtacado ? Number(v.precoAtacado).toFixed(2) : '',
          sku: (v.sku || '').trim(),
          barcode: v.barcode || '',
          imagemUrl: imgs[0] || '',
          imagensUrls: imgs
        };
      }),
      dadosFiscais: dados.dadosFiscais || DADOS_FISCAIS_PRODUTO_PADRAO
    });
  }, []);

  const snapshotAtual = useMemo(() => {
    return gerarSnapshotProduto({
      nome,
      codigoInterno,
      codigoBarras,
      categoriaId,
      subcategoriaId,
      subSubcategoriaId,
      fornecedorId,
      descricao,
      tipoUnidade,
      precoCusto,
      precoVendaVarejo,
      precoVendaAtacado,
      tipoMinimoAtacado,
      qtdMinimaAtacado,
      valorMinimoAtacado,
      precoVendaAutoatacado,
      tipoMinimoAutoatacado,
      qtdMinimaAutoatacado,
      valorMinimoAutoatacado,
      precoPromocional,
      promocaoAtiva,
      quantidadeEstoque,
      estoqueMinimoAlerta,
      dataValidade,
      exibirCatalogo,
      exclusivoCombo,
      ehCombo,
      destaque,
      ativo,
      tipoItem,
      requerAgendamento,
      profissionaisHabilitadosIds,
      fotosUrls,
      fotoPrincipal,
      temVariacoes,
      nomeTipoVariacao,
      temSegundoNivelVariacao,
      nomeTipoVariacao2,
      opcoesVariacao,
      dadosFiscais
    });
  }, [
    gerarSnapshotProduto,
    nome,
    codigoInterno,
    codigoBarras,
    categoriaId,
    subcategoriaId,
    subSubcategoriaId,
    fornecedorId,
    descricao,
    tipoUnidade,
    precoCusto,
    precoVendaVarejo,
    precoVendaAtacado,
    tipoMinimoAtacado,
    qtdMinimaAtacado,
    valorMinimoAtacado,
    precoVendaAutoatacado,
    tipoMinimoAutoatacado,
    qtdMinimaAutoatacado,
    valorMinimoAutoatacado,
    precoPromocional,
    promocaoAtiva,
    quantidadeEstoque,
    estoqueMinimoAlerta,
    dataValidade,
    exibirCatalogo,
    exclusivoCombo,
    ehCombo,
    destaque,
    ativo,
    tipoItem,
    requerAgendamento,
    profissionaisHabilitadosIds,
    fotosUrls,
    fotoPrincipal,
    temVariacoes,
    nomeTipoVariacao,
    temSegundoNivelVariacao,
    nomeTipoVariacao2,
    opcoesVariacao,
    dadosFiscais
  ]);

  useEffect(() => {
    if (!ehEdicao && !snapshotInicial && snapshotAtual) {
      setSnapshotInicial(snapshotAtual);
    }
  }, [ehEdicao, snapshotInicial, snapshotAtual]);

  const isDirty = Boolean(!carregandoProduto && snapshotInicial && snapshotAtual !== snapshotInicial);

  useEffect(() => {
    setTemAlteracoesNaoSalvas(isDirty);
    return () => {
      setTemAlteracoesNaoSalvas(false);
    };
  }, [isDirty, setTemAlteracoesNaoSalvas]);

  const aplicarTipoItemNoFormulario = useCallback((novoTipo: 'produto' | 'servico') => {
    setTipoItemDefinidoPeloUsuario(true);
    setItensCombo([]);
    if (novoTipo === 'produto') {
      setTipoItem('produto');
      return;
    }

    setTipoItem('servico');
    setQuantidadeEstoque('0');
    setEstoqueMinimoAlerta('0');
    setTemVariacoes(false);
    setVendaPorPeso(false);
    setCodigoBalanca('');
    setCodigoBarras('');
    setFornecedorId('');
    setPrecoVendaAtacado('');
    setPrecoVendaAutoatacado('');
    setAtacadoMinimoAtivo(false);
    setDistribuidorMinimoAtivo(false);
    if (ehCombo) {
      setRequerAgendamento(true);
    }
  }, [ehCombo]);

  // Limpeza completa do formulário e descarte de rascunho
  const limparFormularioCompleto = useCallback(() => {
    try {
      sessionStorage.removeItem(CHAVE_RASCUNHO);
      sessionStorage.removeItem('hubi_origem_cadastro_produto');
    } catch {}

    setSnapshotInicial('');
    setNome('');
    setCodigoInterno('');
    setCodigoBarras('');
    skuPaiEditadoManualmenteRef.current = false;
    skusVariacoesManuaisRef.current = new Set();
    setCategoriaId('');
    setSubcategoriaId('');
    setSubSubcategoriaId('');
    setCriandoGrupoInline(false);
    setNovoGrupoInlineNome('');
    setFornecedorId('');
    setDescricao('');
    setTipoUnidade('un');
    setTipoItem('produto');
    setTipoItemDefinidoPeloUsuario(false);
    setAcaoPendenteConfirmacaoTipo(null);
    medidaJaPerguntadaRef.current = false; // 🔴 [INCLUSÃO] Reseta controle ao limpar cadastro
    setAtivo(true);
    setFotosUrls([]);
    setFotoPrincipal('');
    setNovaFotoUrl('');
    setMostrarUrlInput(false);
    setFazendoUploadFoto(false);
    setUploadStatusMsg('');
    setPesoKg('');
    setAlturaCm('');
    setLarguraCm('');
    setComprimentoCm('');
    setDadosFiscais(DADOS_FISCAIS_PRODUTO_PADRAO);
    setDetectandoDimensoes(false);
    setMelhorandoDescricaoIA(false);
    setPrecoCusto('0.00');
    setPrecoVendaVarejo('');
    setPrecoVendaAtacado('');
    setTipoMinimoAtacado('quantidade');
    setQtdMinimaAtacado('');
    setAtacadoMinimoAtivo(false);
    setValorMinimoAtacado('300.00');
    setPrecoVendaAutoatacado('');
    setTipoMinimoAutoatacado('quantidade');
    setQtdMinimaAutoatacado('');
    setDistribuidorMinimoAtivo(false);
    setValorMinimoAutoatacado('1000.00');
    setPrecoPromocional('');
    setPromocaoAtiva(false);
    setQuantidadeEstoque('0');
    setEstoqueMinimoAlerta('5');
    setDataValidade('');
    setExibirCatalogo(true);
    setDestaque(false);
    setEhCombo(false);
    setExclusivoCombo(false);
    setItensCombo([]);
    setRequerAgendamento(false);
    setPermiteEscalonamentoGerencia(true);
    setDuracaoEstimadaMinutos(30);
    setDiasAntecedenciaPadrao(0);
    setRequerDataEvento(false);
    setLocalPrestacaoServico('loja');
    setModoTaxaDomicilio('padrao');
    setTaxaDeslocamentoEspecifica(0);
    setAbaterTaxaDomicilioAoFecharServico(false);
    setProfissionaisHabilitadosIds([]);
    setTemVariacoes(false);
    setNomeTipoVariacao('');
    setTemSegundoNivelVariacao(false);
    setNomeTipoVariacao2('');
    setEtapaVariacao(1);
    setOpcoesVariacao([]);
    setOpcoesNivel1Chips([]);
    setOpcoesNivel2Chips([]);
    setFotosPorNivel2({});
    setNovoChipNivel1('');
    setNovoChipNivel2('');
    setNovaOpcaoNome('');
    setNovaOpcaoEstoque('');
    setDadosMercado(null);
    setSucessoIAMsg(null);
    setSugestaoPrecoIAPendente(null);
    setOpcoesDuvidaIA([]);
    revogarPreviewUrls();
    setTemAlteracoesNaoSalvas(false);
  }, [CHAVE_RASCUNHO, revogarPreviewUrls, setTemAlteracoesNaoSalvas]);

  // Listener para evento global de descarte de alterações
  useEffect(() => {
    const handleDescarte = () => {
      limparFormularioCompleto();
    };
    window.addEventListener('hubi_descartar_alteracoes_pendentes', handleDescarte);
    return () => {
      window.removeEventListener('hubi_descartar_alteracoes_pendentes', handleDescarte);
    };
  }, [limparFormularioCompleto]);

  const CHAVE_RASCUNHO_COMBO = loja?.id ? `hubi_combo_edit_draft_${loja.id}` : '';

  const voltarParaOrigem = useCallback(() => {
    navigate(retornoCombo || '/products');
  }, [navigate, retornoCombo]);

  // Saída confirmada para a origem (Combo pai se em edição rápida, ou listagem de produtos)
  const handleVoltarParaProdutos = useCallback(() => {
    verificarSaidaComConfirmacao(() => {
      revogarPreviewUrls();
      setTemAlteracoesNaoSalvas(false);
      setSnapshotInicial('');
      try {
        if (!retornoCombo) {
          sessionStorage.removeItem(CHAVE_RASCUNHO);
          sessionStorage.removeItem('hubi_origem_cadastro_produto');
          if (CHAVE_RASCUNHO_COMBO) {
            sessionStorage.removeItem(CHAVE_RASCUNHO_COMBO);
          }
        }
      } catch {}
      voltarParaOrigem();
    });
  }, [
    verificarSaidaComConfirmacao,
    revogarPreviewUrls,
    setTemAlteracoesNaoSalvas,
    CHAVE_RASCUNHO,
    CHAVE_RASCUNHO_COMBO,
    retornoCombo,
    voltarParaOrigem
  ]);

  const restaurarRascunhoComboSeExistir = useCallback((): boolean => {
    if (retornoCombo || !CHAVE_RASCUNHO_COMBO) return false;
    try {
      const raw = sessionStorage.getItem(CHAVE_RASCUNHO_COMBO);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const rotaAtual = `${location.pathname}${location.search}`;
      if (!parsed || parsed.rotaOrigem !== rotaAtual) return false;
      if (parsed.timestamp && Date.now() - Number(parsed.timestamp) > 2 * 60 * 60 * 1000) {
        sessionStorage.removeItem(CHAVE_RASCUNHO_COMBO);
        return false;
      }

      sessionStorage.removeItem(CHAVE_RASCUNHO_COMBO);
      if (parsed.ativo !== undefined) setAtivo(Boolean(parsed.ativo));
      if (parsed.nome !== undefined) setNome(String(parsed.nome));
      if (parsed.codigoInterno !== undefined) setCodigoInterno(String(parsed.codigoInterno));
      if (parsed.codigoBarras !== undefined) setCodigoBarras(String(parsed.codigoBarras));
      if (parsed.categoriaId !== undefined) setCategoriaId(String(parsed.categoriaId));
      if (parsed.subcategoriaId !== undefined) setSubcategoriaId(String(parsed.subcategoriaId));
      if (parsed.subSubcategoriaId !== undefined) setSubSubcategoriaId(String(parsed.subSubcategoriaId));
      if (parsed.fornecedorId !== undefined) setFornecedorId(String(parsed.fornecedorId));
      if (parsed.descricao !== undefined) setDescricao(String(parsed.descricao));
      if (parsed.tipoUnidade !== undefined) setTipoUnidade(String(parsed.tipoUnidade));
      if (parsed.tipoItem === 'produto' || parsed.tipoItem === 'servico') setTipoItem(parsed.tipoItem);
      if (parsed.precoCusto !== undefined) setPrecoCusto(String(parsed.precoCusto));
      if (parsed.precoVendaVarejo !== undefined) setPrecoVendaVarejo(String(parsed.precoVendaVarejo));
      if (parsed.precoVendaAtacado !== undefined) setPrecoVendaAtacado(String(parsed.precoVendaAtacado));
      if (parsed.tipoMinimoAtacado !== undefined) setTipoMinimoAtacado(parsed.tipoMinimoAtacado);
      if (parsed.qtdMinimaAtacado !== undefined) setQtdMinimaAtacado(String(parsed.qtdMinimaAtacado));
      if (parsed.valorMinimoAtacado !== undefined) setValorMinimoAtacado(String(parsed.valorMinimoAtacado));
      if (parsed.precoVendaAutoatacado !== undefined) setPrecoVendaAutoatacado(String(parsed.precoVendaAutoatacado));
      if (parsed.tipoMinimoAutoatacado !== undefined) setTipoMinimoAutoatacado(parsed.tipoMinimoAutoatacado);
      if (parsed.qtdMinimaAutoatacado !== undefined) setQtdMinimaAutoatacado(String(parsed.qtdMinimaAutoatacado));
      if (parsed.valorMinimoAutoatacado !== undefined) setValorMinimoAutoatacado(String(parsed.valorMinimoAutoatacado));
      if (parsed.precoPromocional !== undefined) setPrecoPromocional(String(parsed.precoPromocional));
      if (parsed.promocaoAtiva !== undefined) setPromocaoAtiva(Boolean(parsed.promocaoAtiva));
      if (parsed.quantidadeEstoque !== undefined) setQuantidadeEstoque(String(parsed.quantidadeEstoque));
      if (parsed.estoqueMinimoAlerta !== undefined) setEstoqueMinimoAlerta(String(parsed.estoqueMinimoAlerta));
      if (parsed.dataValidade !== undefined) setDataValidade(String(parsed.dataValidade));
      if (parsed.exibirCatalogo !== undefined) setExibirCatalogo(Boolean(parsed.exibirCatalogo));
      if (parsed.exclusivoCombo !== undefined) setExclusivoCombo(Boolean(parsed.exclusivoCombo));
      if (parsed.ehCombo !== undefined) setEhCombo(Boolean(parsed.ehCombo));
      if (parsed.destaque !== undefined) setDestaque(Boolean(parsed.destaque));
      if (parsed.requerAgendamento !== undefined) setRequerAgendamento(Boolean(parsed.requerAgendamento));
      if (parsed.duracaoEstimadaMinutos !== undefined) {
        setDuracaoEstimadaMinutos(Number(parsed.duracaoEstimadaMinutos) || 30);
      }
      if (parsed.diasAntecedenciaPadrao !== undefined) {
        setDiasAntecedenciaPadrao(Math.max(0, Number(parsed.diasAntecedenciaPadrao) || 0));
      }
      if (parsed.requerDataEvento !== undefined) {
        setRequerDataEvento(Boolean(parsed.requerDataEvento));
      }
      if (parsed.localPrestacaoServico !== undefined) setLocalPrestacaoServico(parsed.localPrestacaoServico);
      if (parsed.modoTaxaDomicilio !== undefined) setModoTaxaDomicilio(parsed.modoTaxaDomicilio);
      if (parsed.taxaDeslocamentoEspecifica !== undefined) {
        setTaxaDeslocamentoEspecifica(parsed.taxaDeslocamentoEspecifica);
      }
      if (parsed.abaterTaxaDomicilioAoFecharServico !== undefined) {
        setAbaterTaxaDomicilioAoFecharServico(Boolean(parsed.abaterTaxaDomicilioAoFecharServico));
      }
      if (parsed.permiteEscalonamentoGerencia !== undefined) {
        setPermiteEscalonamentoGerencia(Boolean(parsed.permiteEscalonamentoGerencia));
      }
      if (Array.isArray(parsed.itensCombo)) {
        setItensCombo(parsed.itensCombo);
      }
      if (Array.isArray(parsed.fotosUrls)) {
        const cap = parsed.fotoPrincipal || parsed.fotosUrls[0] || '';
        setFotosUrls(promoverFotoParaCapa(parsed.fotosUrls, cap));
        setFotoPrincipal(cap);
      }
      if (parsed.itemEditadoId) {
        setFocarItemComboId(String(parsed.itemEditadoId));
      }
      setRecarregarComboChave((v) => v + 1);
      return true;
    } catch {
      return false;
    }
  }, [CHAVE_RASCUNHO_COMBO, location.pathname, location.search, retornoCombo]);

  // Restaura rascunho de combo ao retornar no modo criação (/products/create ou /products/new)
  useEffect(() => {
    if (ehEdicao || clonarId || retornoCombo || !loja?.id) return;
    restaurarRascunhoComboSeExistir();
  }, [ehEdicao, clonarId, retornoCombo, loja?.id, restaurarRascunhoComboSeExistir]);

  const handleEditarItemFilhoCombo = useCallback(
    (produtoFilhoId: string) => {
      if (!produtoFilhoId || !loja?.id) return;
      const rotaAtual = `${location.pathname}${location.search}`;
      try {
        const payload = {
          rotaOrigem: rotaAtual,
          itemEditadoId: produtoFilhoId,
          ativo,
          nome,
          codigoInterno,
          codigoBarras,
          categoriaId,
          subcategoriaId,
          subSubcategoriaId,
          fornecedorId,
          descricao,
          tipoUnidade,
          tipoItem,
          precoCusto,
          precoVendaVarejo,
          precoVendaAtacado,
          tipoMinimoAtacado,
          qtdMinimaAtacado,
          valorMinimoAtacado,
          precoVendaAutoatacado,
          tipoMinimoAutoatacado,
          qtdMinimaAutoatacado,
          valorMinimoAutoatacado,
          precoPromocional,
          promocaoAtiva,
          quantidadeEstoque,
          estoqueMinimoAlerta,
          dataValidade,
          exibirCatalogo,
          exclusivoCombo,
          ehCombo,
          destaque,
          requerAgendamento,
          duracaoEstimadaMinutos,
          diasAntecedenciaPadrao,
          requerDataEvento,
          localPrestacaoServico,
          modoTaxaDomicilio,
          taxaDeslocamentoEspecifica,
          abaterTaxaDomicilioAoFecharServico,
          permiteEscalonamentoGerencia,
          itensCombo,
          fotosUrls,
          fotoPrincipal,
          timestamp: Date.now()
        };
        if (CHAVE_RASCUNHO_COMBO) {
          sessionStorage.setItem(CHAVE_RASCUNHO_COMBO, JSON.stringify(payload));
        }
      } catch (e) {
        console.warn('Erro ao salvar rascunho do combo:', e);
      }

      setTemAlteracoesNaoSalvas(false);
      navigate(`/products/edit/${produtoFilhoId}?retorno_combo=${encodeURIComponent(rotaAtual)}`);
    },
    [
      loja?.id,
      location.pathname,
      location.search,
      CHAVE_RASCUNHO_COMBO,
      ativo,
      nome,
      codigoInterno,
      codigoBarras,
      categoriaId,
      subcategoriaId,
      subSubcategoriaId,
      fornecedorId,
      descricao,
      tipoUnidade,
      tipoItem,
      precoCusto,
      precoVendaVarejo,
      precoVendaAtacado,
      tipoMinimoAtacado,
      qtdMinimaAtacado,
      valorMinimoAtacado,
      precoVendaAutoatacado,
      tipoMinimoAutoatacado,
      qtdMinimaAutoatacado,
      valorMinimoAutoatacado,
      precoPromocional,
      promocaoAtiva,
      quantidadeEstoque,
      estoqueMinimoAlerta,
      dataValidade,
      exibirCatalogo,
      exclusivoCombo,
      ehCombo,
      destaque,
      requerAgendamento,
      duracaoEstimadaMinutos,
      diasAntecedenciaPadrao,
      requerDataEvento,
      localPrestacaoServico,
      modoTaxaDomicilio,
      taxaDeslocamentoEspecifica,
      abaterTaxaDomicilioAoFecharServico,
      permiteEscalonamentoGerencia,
      itensCombo,
      fotosUrls,
      fotoPrincipal,
      setTemAlteracoesNaoSalvas,
      navigate
    ]
  );

  // Interceptação de ESC para sair do formulário retornando à origem sem fechar sobre modais filhos
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (
          overlayStackService.getCount() > 0 ||
          modalCategorias ||
          modalFotosInternetAberto ||
          modalOnboardingSerpApiAberto ||
          modalCameraAoVivoAberto ||
          modalDuvidaAberto ||
          modalRadarAberto ||
          Boolean(duplicadoModal) ||
          modalDivergenciaPrecoComboAberto ||
          acaoPendenteConfirmacaoTipo !== null ||
          acaoPendenteVolumetria !== null
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        handleVoltarParaProdutos();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [
    handleVoltarParaProdutos,
    modalCategorias,
    modalFotosInternetAberto,
    modalOnboardingSerpApiAberto,
    modalCameraAoVivoAberto,
    modalDuvidaAberto,
    modalRadarAberto,
    duplicadoModal,
    modalDivergenciaPrecoComboAberto,
    acaoPendenteConfirmacaoTipo,
    acaoPendenteVolumetria
  ]);

  // Salva o rascunho em sessionStorage para que, se o usuário for para Cadastros & Tabelas, volte com tudo preenchido
  const salvarRascunhoFormulario = () => {
    if (ehEdicao || clonarId) return;
    try {
      const payload = {
        nome,
        codigoInterno,
        codigoBarras,
        categoriaId,
        subcategoriaId,
        subSubcategoriaId,
        fornecedorId,
        descricao,
        tipoUnidade,
        tipoItem,
        precoCusto,
        precoVendaVarejo,
        precoVendaAtacado,
        tipoMinimoAtacado,
        qtdMinimaAtacado,
        valorMinimoAtacado,
        precoVendaAutoatacado,
        tipoMinimoAutoatacado,
        qtdMinimaAutoatacado,
        valorMinimoAutoatacado,
        precoPromocional,
        promocaoAtiva,
        quantidadeEstoque,
        estoqueMinimoAlerta,
        dataValidade,
        exibirCatalogo,
        exclusivoCombo,
        ehCombo,
        destaque,
        requerAgendamento,
        duracaoEstimadaMinutos,
        diasAntecedenciaPadrao,
        localPrestacaoServico,
        modoTaxaDomicilio,
        taxaDeslocamentoEspecifica,
        abaterTaxaDomicilioAoFecharServico,
        temVariacoes,
        nomeTipoVariacao,
        temSegundoNivelVariacao,
        nomeTipoVariacao2,
        etapaVariacao,
        opcoesVariacao,
        opcoesNivel1Chips,
        opcoesNivel2Chips,
        fotosUrls,
        fotoPrincipal,
        dadosMercado,
        timestamp: Date.now()
      };
      sessionStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(payload));
    } catch (e) {
      console.warn('Erro ao salvar rascunho de produto:', e);
    }
  };

  // Navegar para Cadastros & Tabelas (Unidades, Fornecedores, etc.) garantindo preservação de todos os dados
  const handleNavegarParaAuxiliares = (tab: 'unidades' | 'fornecedores' | 'categorias') => {
    salvarRascunhoFormulario();
    sessionStorage.setItem('hubi_origem_cadastro_produto', ehEdicao && id ? `/products/edit/${id}` : '/products/create');
    navigate(`/auxiliares?tab=${tab}&origem=produto`);
  };

  // Auto-salvar rascunho sempre que o usuário preenche qualquer dado
  useEffect(() => {
    if (ehEdicao || clonarId) return;
    const temAlgumDado = Boolean(
      nome.trim() ||
      codigoInterno.trim() ||
      codigoBarras.trim() ||
      categoriaId ||
      fornecedorId ||
      descricao.trim() ||
      (precoVendaVarejo && precoVendaVarejo !== '0.00') ||
      fotosUrls.length > 0 ||
      temVariacoes
    );
    if (temAlgumDado) {
      salvarRascunhoFormulario();
    }
  }, [
    ehEdicao,
    nome,
    codigoInterno,
    codigoBarras,
    categoriaId,
    subcategoriaId,
    subSubcategoriaId,
    fornecedorId,
    descricao,
    tipoUnidade,
    precoCusto,
    precoVendaVarejo,
    precoVendaAtacado,
    tipoMinimoAtacado,
    qtdMinimaAtacado,
    valorMinimoAtacado,
    precoVendaAutoatacado,
    tipoMinimoAutoatacado,
    qtdMinimaAutoatacado,
    valorMinimoAutoatacado,
    precoPromocional,
    promocaoAtiva,
    quantidadeEstoque,
    estoqueMinimoAlerta,
    dataValidade,
    exibirCatalogo,
    exclusivoCombo,
    ehCombo,
    destaque,
    temVariacoes,
    nomeTipoVariacao,
    temSegundoNivelVariacao,
    nomeTipoVariacao2,
    etapaVariacao,
    opcoesVariacao,
    opcoesNivel1Chips,
    opcoesNivel2Chips,
    fotosUrls,
    fotoPrincipal,
    dadosMercado
  ]);

  const carregarAux = async () => {
    if (!loja?.id) return;
    try {
      const { data: c } = await supabase
        .from('categorias')
        .select('*')
        .eq('loja_id', loja.id)
        .order('nome');
      if (c) {
        setCategorias(c);
        const recemCriadaCat = sessionStorage.getItem('hubi_recem_criado_categoria');
        if (recemCriadaCat) {
          setCategoriaId(recemCriadaCat);
          sessionStorage.removeItem('hubi_recem_criado_categoria');
        }
      }
      const { data: f } = await supabase.from('fornecedores').select('*').eq('loja_id', loja.id);
      if (f) {
        setFornecedores(f);
        const recemCriadoForn = sessionStorage.getItem('hubi_recem_criado_fornecedor');
        if (recemCriadoForn) {
          setFornecedorId(recemCriadoForn);
          sessionStorage.removeItem('hubi_recem_criado_fornecedor');
        }
      }

      // Carregar unidades de medida do banco ou padrão
      try {
        const { data: u } = await supabase.from('unidades_medida').select('sigla, nome').eq('loja_id', loja.id).order('sigla');
        const combinadas: Array<{ sigla: string; nome: string }> = [];
        if (u && u.length > 0) {
          combinadas.push(...u);
        }
        UNIDADES_PADRAO.forEach(up => {
          if (!combinadas.some(item => item.sigla.toLowerCase() === up.sigla.toLowerCase())) {
            combinadas.push({ sigla: up.sigla, nome: up.nome });
          }
        });
        setUnidadesLista(combinadas);

        // Se uma unidade acabou de ser criada em Cadastros & Tabelas, auto-seleciona
        const recemCriadaUnidade = sessionStorage.getItem('hubi_recem_criado_unidade');
        if (recemCriadaUnidade) {
          setTipoUnidade(recemCriadaUnidade);
          sessionStorage.removeItem('hubi_recem_criado_unidade');
        }
      } catch (e) {
        // Fallback já inicializado com UNIDADES_PADRAO
      }

      // Limpeza única de valores padrão legados (6 / 24) no banco da loja
      try {
        const flagReset = `hubi_reset_default_6_atacarejo_v1_${loja.id}`;
        if (!localStorage.getItem(flagReset)) {
          localStorage.setItem(flagReset, 'true');
          await supabase
            .from('produtos')
            .update({ qtd_minima_atacado: 0, tipo_minimo_atacado: 'quantidade' })
            .eq('loja_id', loja.id)
            .eq('qtd_minima_atacado', 6);
          await supabase
            .from('produtos')
            .update({ qtd_minima_autoatacado: 0, tipo_minimo_autoatacado: 'quantidade' })
            .eq('loja_id', loja.id)
            .eq('qtd_minima_autoatacado', 24);
        }
      } catch (eReset) {}

      // Carregar regras de precificação
      const keyStorage = `hubi_regras_precificacao_${loja.id}`;
      const regrasSalvas = localStorage.getItem(keyStorage);
      if (regrasSalvas) {
        try {
          const parsed = JSON.parse(regrasSalvas);
          const tipoAtac = parsed.tipoMinimoAtacado || (Number(parsed.qtdMinimaSkuAtacado || 0) > 0 && Number(parsed.valorMinimoAtacado || 0) === 0 && Number(parsed.qtdTotalMinimaAtacado || 0) === 0 ? 'minimo_sku' : (loja.tipo_minimo_padrao_atacado || 'hibrido'));
          const tipoAuto = parsed.tipoMinimoDistribuidor || parsed.tipoMinimoAutoatacado || (Number(parsed.qtdMinimaSkuAutoatacado || 0) > 0 && Number(parsed.valorMinimoAutoatacado || 0) === 0 && Number(parsed.qtdTotalMinimaAutoatacado || 0) === 0 ? 'minimo_sku' : (loja.tipo_minimo_padrao_autoatacado || 'hibrido'));
          setRegrasPrecificacao({
            descontoAtacado: Number(parsed.descontoAtacado) || 20,
            tipoMinimoAtacado: tipoAtac,
            qtdMinimaAtacado: Number(parsed.qtdTotalMinimaAtacado ?? parsed.qtdMinimaAtacado) || 6,
            valorMinimoAtacado: Number(parsed.valorMinimoAtacado) || 300,

            descontoAutoatacado: Number(parsed.descontoAutoatacado) || 25,
            tipoMinimoAutoatacado: tipoAuto,
            qtdMinimaAutoatacado: Number(parsed.qtdTotalMinimaAutoatacado ?? parsed.qtdMinimaAutoatacado) || 24,
            valorMinimoAutoatacado: Number(parsed.valorMinimoAutoatacado) || 1000
          });
        } catch (err) {}
      } else if (loja.desconto_padrao_atacado_percentual) {
        setRegrasPrecificacao({
          descontoAtacado: Number(loja.desconto_padrao_atacado_percentual) || 20,
          tipoMinimoAtacado: loja.tipo_minimo_padrao_atacado || 'hibrido',
          qtdMinimaAtacado: Number(loja.qtd_minima_padrao_atacado) || 6,
          valorMinimoAtacado: Number(loja.valor_minimo_padrao_atacado) || 300,

          descontoAutoatacado: Number(loja.desconto_padrao_autoatacado_percentual) || 25,
          tipoMinimoAutoatacado: loja.tipo_minimo_padrao_autoatacado || 'hibrido',
          qtdMinimaAutoatacado: Number(loja.qtd_minima_padrao_autoatacado) || 24,
          valorMinimoAutoatacado: Number(loja.valor_minimo_padrao_autoatacado) || 1000
        });
      }
    } catch (err) {
      logger.error('ProdutoCadastro', 'carregar_dados_auxiliares', err, { loja_id: loja?.id });
    }
  };

  useEffect(() => {
    carregarAux();
  }, [loja?.id]);

  // Sugestão Automática de Preços de Atacado e Autoatacado ao alterar o Preço de Varejo
  const handlePrecoVarejoChange = (valor: string) => {
    setPrecoVendaVarejo(valor);
    const num = parseFloat(valor);
    if (!isNaN(num) && num > 0) {
      const descAtacado = regrasPrecificacao.descontoAtacado || 20;
      const descAuto = regrasPrecificacao.descontoAutoatacado || 25;

      const atacadoCalc = (num * (1 - descAtacado / 100)).toFixed(2);
      const autoCalc = (num * (1 - descAuto / 100)).toFixed(2);

      setPrecoVendaAtacado(atacadoCalc);
      setTipoMinimoAtacado(regrasPrecificacao.tipoMinimoAtacado === 'valor' ? 'valor' : 'quantidade');
      setValorMinimoAtacado(String(regrasPrecificacao.valorMinimoAtacado || 300));

      setPrecoVendaAutoatacado(autoCalc);
      setTipoMinimoAutoatacado(regrasPrecificacao.tipoMinimoAutoatacado === 'valor' ? 'valor' : 'quantidade');
      setValorMinimoAutoatacado(String(regrasPrecificacao.valorMinimoAutoatacado || 1000));
    }
  };

  // Carregar colaboradores habilitados a prestar serviços na loja
  useEffect(() => {
    if (!loja?.id) return;
    supabase
      .from('usuarios_loja')
      .select('*')
      .eq('loja_id', loja.id)
      .eq('ativo', true)
      .eq('presta_servicos', true)
      .order('nome_completo', { ascending: true })
      .then(({ data: users, error: errUsers }) => {
        if (errUsers) {
          logger.error('ProdutoCadastro', 'carregarColaboradoresPrestadores', errUsers, {
            loja_id: loja.id
          });
          return;
        }
        if (users) setColaboradoresPrestadoresLoja(users as UsuarioLoja[]);
      });
  }, [loja?.id]);

  // Carregar produtos ativos da loja para detecção instantânea de duplicidade na criação
  useEffect(() => {
    if (ehEdicao || !loja?.id) return;
    supabase
      .from('produtos')
      .select('id, loja_id, nome, codigo_barras, fotos_urls, preco_venda_varejo, quantidade_estoque, tipo_unidade, categoria_id, ativo')
      .eq('loja_id', loja.id)
      .then(({ data }) => {
        if (Array.isArray(data)) {
          setProdutosDaLoja(data as Produto[]);
        }
      });
  }, [ehEdicao, clonarId, loja?.id]);

  // Carregar dados do produto para edição se houver ID na rota
  useEffect(() => {
    const carregarProdutoEdicao = async () => {
      if (!id || !loja?.id) return;
      medidaJaPerguntadaRef.current = false; // 🔴 [INCLUSÃO] Reseta controle ao carregar produto distinto para edição
      try {
        setCarregandoProduto(true);
        const { data: prod, error } = await supabase
          .from('produtos')
          .select('*, variacoes:variacoes_produto(*)')
          .eq('id', id)
          .eq('loja_id', loja.id)
          .single();

        if (error) throw error;
        if (prod) {
          setNome(prod.nome || '');
          setCodigoInterno(prod.codigo_interno || '');
          setCodigoBarras(prod.codigo_barras || '');
          skuPaiEditadoManualmenteRef.current = Boolean(prod.codigo_interno && prod.codigo_interno.trim());
          setCategoriaId(prod.categoria_id || '');
          const subLoaded = prod.subcategoria_id || (loja?.id ? obterSubcategoriaIdProduto(prod as any, loja.id) : '') || '';
          const subSubLoaded = (prod as any).sub_subcategoria_id || (loja?.id ? obterSubSubcategoriaIdProduto(prod as any, loja.id) : '') || '';
          setSubcategoriaId(subLoaded);
          setSubSubcategoriaId(subSubLoaded);
          setFornecedorId(prod.fornecedor_id || '');
          setDescricao(prod.descricao || '');
          setTipoUnidade(prod.tipo_unidade || 'un');
          setVendaPorPeso(Boolean(prod.venda_por_peso === true || prod.permite_fracionado === true));
          setCodigoBalanca(prod.codigo_balanca != null ? String(prod.codigo_balanca) : '');
          setTipoItem((prod.tipo_item as any) || 'produto');
          setTipoItemDefinidoPeloUsuario(true);
          const prodEhCombo = Boolean((prod as any).eh_combo);
          setEhCombo(prodEhCombo);
          setExclusivoCombo(Boolean((prod as any).exclusivo_combo));
          if (prodEhCombo && loja?.id) {
            try {
              const itensCarregados = await comboService.listarItensCombo(loja.id, prod.id);
              setItensCombo(
                itensCarregados.map((ic, idx) => ({
                  produto_filho_id: ic.produto_filho_id,
                  variacao_filho_id: ic.variacao_filho_id || null,
                  quantidade: Number(ic.quantidade || 1),
                  ordem: Number(ic.ordem || idx + 1),
                  offset_minutos: Number(ic.offset_minutos || 0),
                  duracao_override_minutos: ic.duracao_override_minutos ?? null,
                  dias_antecedencia: Math.max(0, Number(ic.dias_antecedencia || 0))
                }))
              );
            } catch {
              setItensCombo([]);
            }
          } else {
            setItensCombo([]);
          }

          let profissionaisCarregadosIds: string[] = [];

          if (prod.tipo_item === 'servico') {
            setRequerAgendamento(Boolean((prod as any).requer_agendamento));
            setPermiteEscalonamentoGerencia((prod as any).permite_escalonamento_gerencia !== false);
            setDuracaoEstimadaMinutos(Number((prod as any).duracao_estimada_minutos) || 30);
            setDiasAntecedenciaPadrao(Math.max(0, Number((prod as any).dias_antecedencia_padrao) || 0));
            setRequerDataEvento(Boolean((prod as any).requer_data_evento));
            setLocalPrestacaoServico(((prod as any).local_prestacao_servico as any) || 'loja');

            // Taxa de deslocamento a domicílio / visita técnica (Nível 2 - Exceção do Serviço)
            const taxaServico = (prod as any).taxa_deslocamento_domicilio;
            if (taxaServico === null || taxaServico === undefined) {
              setModoTaxaDomicilio('padrao');
              setTaxaDeslocamentoEspecifica(0);
              setAbaterTaxaDomicilioAoFecharServico(false);
            } else if (Number(taxaServico) === 0) {
              setModoTaxaDomicilio('gratis');
              setTaxaDeslocamentoEspecifica(0);
              setAbaterTaxaDomicilioAoFecharServico(false);
            } else {
              setModoTaxaDomicilio('especifico');
              setTaxaDeslocamentoEspecifica(Number(taxaServico));
              setAbaterTaxaDomicilioAoFecharServico(Boolean((prod as any).abater_taxa_domicilio_ao_fechar));
            }

            try {
              profissionaisCarregadosIds = await agendamentoService.listarIdsProfissionaisDoServico(loja.id, prod.id);
              setProfissionaisHabilitadosIds(profissionaisCarregadosIds);
            } catch (errVincs: unknown) {
              logger.error('ProdutoCadastro', 'carregarProdutoEdicao:servico_profissionais', errVincs, {
                loja_id: loja.id
              });
              mostrarErro(
                errVincs instanceof Error
                  ? errVincs.message
                  : 'Não foi possível carregar os profissionais habilitados deste serviço.',
                'Erro ao carregar profissionais'
              );
            }
          } else {
            setPermiteEscalonamentoGerencia(true);
            setProfissionaisHabilitadosIds([]);
          }

          setPrecoCusto(prod.preco_custo ? Number(prod.preco_custo).toFixed(2) : '0.00');
          setPrecoVendaVarejo(prod.preco_venda_varejo ? Number(prod.preco_venda_varejo).toFixed(2) : '');
          
          setPrecoVendaAtacado(prod.preco_venda_atacado ? Number(prod.preco_venda_atacado).toFixed(2) : '');
          setTipoMinimoAtacado(prod.tipo_minimo_atacado || 'quantidade');
          const flagResetJaFeito = loja?.id ? Boolean(localStorage.getItem(`hubi_reset_default_6_atacarejo_v1_${loja.id}`)) : false;
          const qtdAtacValida = prod.tipo_minimo_atacado === 'minimo_sku' && Number(prod.qtd_minima_atacado) > 0 && (flagResetJaFeito || Number(prod.qtd_minima_atacado) !== 6)
            ? String(prod.qtd_minima_atacado)
            : '';
          setQtdMinimaAtacado(qtdAtacValida);
          setAtacadoMinimoAtivo(Boolean(qtdAtacValida));
          setValorMinimoAtacado(prod.valor_minimo_atacado ? String(prod.valor_minimo_atacado) : '300.00');

          setPrecoVendaAutoatacado(prod.preco_venda_autoatacado ? Number(prod.preco_venda_autoatacado).toFixed(2) : '');
          setTipoMinimoAutoatacado(prod.tipo_minimo_autoatacado || 'quantidade');
          const qtdAutoValida = prod.tipo_minimo_autoatacado === 'minimo_sku' && Number(prod.qtd_minima_autoatacado) > 0 && (flagResetJaFeito || Number(prod.qtd_minima_autoatacado) !== 24)
            ? String(prod.qtd_minima_autoatacado)
            : '';
          setQtdMinimaAutoatacado(qtdAutoValida);
          setDistribuidorMinimoAtivo(Boolean(qtdAutoValida));
          setValorMinimoAutoatacado(prod.valor_minimo_autoatacado ? String(prod.valor_minimo_autoatacado) : '1000.00');

          setPrecoPromocional(prod.preco_promocional ? Number(prod.preco_promocional).toFixed(2) : '');
          setPromocaoAtiva(Boolean(prod.promocao_ativa));

          setQuantidadeEstoque(String(prod.quantidade_estoque || 0));
          setEstoqueMinimoAlerta(String(prod.estoque_minimo_alerta || 5));
          setDataValidade(prod.data_validade || '');
          setExibirCatalogo(Boolean(prod.exibir_catalogo));
          setDestaque(Boolean(prod.destaque));
          setAtivo(prod.ativo !== false);

          setPesoKg((prod as any).peso_kg !== null && (prod as any).peso_kg !== undefined ? String((prod as any).peso_kg) : '');
          setAlturaCm((prod as any).altura_cm !== null && (prod as any).altura_cm !== undefined ? String((prod as any).altura_cm) : '');
          setLarguraCm((prod as any).largura_cm !== null && (prod as any).largura_cm !== undefined ? String((prod as any).largura_cm) : '');
          setComprimentoCm((prod as any).comprimento_cm !== null && (prod as any).comprimento_cm !== undefined ? String((prod as any).comprimento_cm) : '');
          const fiscaisCarregados: DadosFiscaisProdutoForm = {
            ncm: (prod as any).ncm || '',
            cest: (prod as any).cest || '',
            origem_mercadoria: Number((prod as any).origem_mercadoria ?? 0),
            cfop_padrao: (prod as any).cfop_padrao || '5102',
            csosn_padrao: (prod as any).csosn_padrao || '102',
            unidade_tributavel: (prod as any).unidade_tributavel || 'UN',
          };
          setDadosFiscais(fiscaisCarregados);

          const fotosDb = Array.isArray(prod.fotos_urls)
            ? prod.fotos_urls.map((f: any) => String(f || '').trim()).filter(Boolean)
            : [];
          const fotoReaproveitada = (
            location.state as { fotoParaReaproveitar?: string } | null
          )?.fotoParaReaproveitar;
          const fotos =
            fotosDb.length === 0 && fotoReaproveitada ? [fotoReaproveitada] : fotosDb;
          setFotosUrls(fotos);
          setFotoPrincipal(fotos[0] || '');

          const temNivel2Carregado = Boolean(
            (prod.rotulo_variacao_2 && String(prod.rotulo_variacao_2).trim()) ||
            (Array.isArray(prod.variacoes) && prod.variacoes.some((v: any) => v.valor_variacao_2 && String(v.valor_variacao_2).trim()))
          );
          const variacoesOrdenadasDb = sortVariacoesPorTamanho((prod.variacoes || []) as any[]);
          const variacoesFormatadasLoad = variacoesOrdenadasDb.map((v: any) => {
            const v1 = v.valor_variacao_1 || '';
            const v2 = v.valor_variacao_2 || '';
            const imgsDb = Array.isArray(v.imagens_urls) && v.imagens_urls.length > 0
              ? v.imagens_urls.map((u: any) => String(u || '').trim()).filter(Boolean).slice(0, 5)
              : v.imagem_url
              ? [String(v.imagem_url).trim()]
              : [];
            return {
              id: v.id || '',
              nome: v1,
              valor2: v2,
              combinacaoNome: v.combinacao_nome || gerarCombinacaoNome(v1, v2),
              estoque: String(v.quantidade_estoque || 0),
              precoVarejo: v.preco_venda_varejo ? Number(v.preco_venda_varejo).toFixed(2) : '',
              precoAtacado: v.preco_venda_atacado ? Number(v.preco_venda_atacado).toFixed(2) : '',
              sku: v.sku || '',
              barcode: v.codigo_barras || '',
              imagemUrl: imgsDb[0] || '',
              imagensUrls: imgsDb
            };
          });

          if (prod.tem_variacoes && Array.isArray(prod.variacoes) && prod.variacoes.length > 0) {
            skusVariacoesManuaisRef.current = new Set(
              variacoesFormatadasLoad
                .filter((v: any) => Boolean(v.sku && String(v.sku).trim()))
                .map((v: any) => String(v.id))
            );
            setTemVariacoes(true);
            setNomeTipoVariacao(prod.rotulo_variacao_1 || 'Opção');
            setTemSegundoNivelVariacao(temNivel2Carregado);
            setNomeTipoVariacao2(prod.rotulo_variacao_2 || '');
            setEtapaVariacao(2);
            setOpcoesVariacao(variacoesFormatadasLoad);
            if (temNivel2Carregado) {
              setOpcoesNivel1Chips(sortSizes(extrairChipsNivel(variacoesFormatadasLoad.map((v: any) => v.nome))));
              setOpcoesNivel2Chips(sortSizes(extrairChipsNivel(variacoesFormatadasLoad.map((v: any) => v.valor2))));
              const mapaFotosInit: Record<string, string[]> = {};
              for (const v of variacoesFormatadasLoad) {
                const chave = normalizarChaveVariacao(v.valor2 || '');
                const imgs = Array.isArray(v.imagensUrls) && v.imagensUrls.length > 0
                  ? v.imagensUrls
                  : v.imagemUrl
                  ? [v.imagemUrl]
                  : [];
                if (chave && imgs.length > 0 && !mapaFotosInit[chave]) {
                  mapaFotosInit[chave] = imgs;
                }
              }
              setFotosPorNivel2(mapaFotosInit);
            } else {
              setOpcoesNivel1Chips([]);
              setOpcoesNivel2Chips([]);
              setFotosPorNivel2({});
            }
          }

          const snapStr = gerarSnapshotProduto({
            nome: prod.nome || '',
            codigoInterno: prod.codigo_interno || '',
            codigoBarras: prod.codigo_barras || '',
            categoriaId: prod.categoria_id || '',
            subcategoriaId: subLoaded,
            subSubcategoriaId: subSubLoaded,
            fornecedorId: prod.fornecedor_id || '',
            descricao: prod.descricao || '',
            tipoUnidade: prod.tipo_unidade || 'un',
            precoCusto: prod.preco_custo ? Number(prod.preco_custo).toFixed(2) : '0.00',
            precoVendaVarejo: prod.preco_venda_varejo ? Number(prod.preco_venda_varejo).toFixed(2) : '',
            precoVendaAtacado: prod.preco_venda_atacado ? Number(prod.preco_venda_atacado).toFixed(2) : '',
            tipoMinimoAtacado: prod.tipo_minimo_atacado || 'quantidade',
            qtdMinimaAtacado: qtdAtacValida,
            valorMinimoAtacado: prod.valor_minimo_atacado ? String(prod.valor_minimo_atacado) : '300.00',
            precoVendaAutoatacado: prod.preco_venda_autoatacado ? Number(prod.preco_venda_autoatacado).toFixed(2) : '',
            tipoMinimoAutoatacado: prod.tipo_minimo_autoatacado || 'quantidade',
            qtdMinimaAutoatacado: qtdAutoValida,
            valorMinimoAutoatacado: prod.valor_minimo_autoatacado ? String(prod.valor_minimo_autoatacado) : '1000.00',
            precoPromocional: prod.preco_promocional ? Number(prod.preco_promocional).toFixed(2) : '',
            promocaoAtiva: Boolean(prod.promocao_ativa),
            quantidadeEstoque: String(prod.quantidade_estoque || 0),
            estoqueMinimoAlerta: String(prod.estoque_minimo_alerta || 5),
            dataValidade: prod.data_validade || '',
            exibirCatalogo: Boolean(prod.exibir_catalogo),
            exclusivoCombo: Boolean((prod as any).exclusivo_combo),
            ehCombo: prodEhCombo,
            destaque: Boolean(prod.destaque),
            ativo: prod.ativo !== false,
            tipoItem: prod.tipo_item || 'produto',
            requerAgendamento: Boolean((prod as { requer_agendamento?: boolean }).requer_agendamento),
            profissionaisHabilitadosIds: profissionaisCarregadosIds,
            fotosUrls: fotosDb,
            fotoPrincipal: fotosDb[0] || '',
            temVariacoes: Boolean(prod.tem_variacoes && Array.isArray(prod.variacoes) && prod.variacoes.length > 0),
            nomeTipoVariacao: prod.rotulo_variacao_1 || 'Opção',
            temSegundoNivelVariacao: temNivel2Carregado,
            nomeTipoVariacao2: prod.rotulo_variacao_2 || '',
            opcoesVariacao: variacoesFormatadasLoad,
            dadosFiscais: fiscaisCarregados
          });
          setSnapshotInicial(snapStr);
          setTemAlteracoesNaoSalvas(false);
          restaurarRascunhoComboSeExistir();
        }
      } catch (err) {
        logger.error('ProdutoCadastro', 'carregar_produto_alteracao', err, { loja_id: loja?.id });
        mostrarErro('Não foi possível carregar os dados deste produto para edição.');
      } finally {
        setCarregandoProduto(false);
      }
    };

    carregarProdutoEdicao();
  }, [id, loja?.id]);

  // Carregar dados de um produto/serviço existente para clonagem rápida (?clonar=<id>) em modo INSERT
  useEffect(() => {
    const carregarProdutoClonagem = async () => {
      if (ehEdicao || !clonarId || !loja?.id) return;
      try {
        setCarregandoProduto(true);
        const { data: prod, error } = await supabase
          .from('produtos')
          .select('*, variacoes:variacoes_produto(*)')
          .eq('id', clonarId)
          .eq('loja_id', loja.id)
          .maybeSingle();

        if (error) throw error;
        if (!prod) {
          mostrarAviso('O item de origem para clonagem não foi encontrado.', 'Clonagem');
          return;
        }

        const nomeOriginal = (prod.nome || 'Item').trim();
        const nomeClone = `${nomeOriginal} (Cópia)`;
        const subLoaded = prod.subcategoria_id || obterSubcategoriaIdProduto(prod as any, loja.id) || '';
        const subSubLoaded = (prod as any).sub_subcategoria_id || obterSubSubcategoriaIdProduto(prod as any, loja.id) || '';
        const prodEhCombo = Boolean((prod as any).eh_combo);
        const flagResetJaFeito = Boolean(localStorage.getItem(`hubi_reset_default_6_atacarejo_v1_${loja.id}`));

        // Campos sanitizados para evitar conflito/duplicidade
        setNome(nomeClone);
        setCodigoInterno('');
        setCodigoBarras('');
        setCodigoBalanca('');
        setQuantidadeEstoque('0');
        setFotosUrls([]);
        setFotoPrincipal('');
        setAtivo(true);
        setDestaque(false);

        // Campos estruturais e comerciais clonados
        setCategoriaId(prod.categoria_id || '');
        setSubcategoriaId(subLoaded);
        setSubSubcategoriaId(subSubLoaded);
        setFornecedorId(prod.fornecedor_id || '');
        setDescricao(prod.descricao || '');
        setTipoUnidade(prod.tipo_unidade || 'un');
        setVendaPorPeso(
          Boolean(prod.venda_por_peso === true || prod.permite_fracionado === true)
        );
        setTipoItem((prod.tipo_item as any) || 'produto');
        setTipoItemDefinidoPeloUsuario(true);
        setEhCombo(prodEhCombo);
        setExclusivoCombo(Boolean((prod as any).exclusivo_combo));
        setExibirCatalogo(Boolean(prod.exibir_catalogo));
        setEstoqueMinimoAlerta(String(prod.estoque_minimo_alerta || 5));
        setDataValidade('');

        setPesoKg((prod as any).peso_kg != null ? String((prod as any).peso_kg) : '');
        setAlturaCm((prod as any).altura_cm != null ? String((prod as any).altura_cm) : '');
        setLarguraCm((prod as any).largura_cm != null ? String((prod as any).largura_cm) : '');
        setComprimentoCm((prod as any).comprimento_cm != null ? String((prod as any).comprimento_cm) : '');
        const fiscaisDuplicados: DadosFiscaisProdutoForm = {
          ncm: (prod as any).ncm || '',
          cest: (prod as any).cest || '',
          origem_mercadoria: Number((prod as any).origem_mercadoria ?? 0),
          cfop_padrao: (prod as any).cfop_padrao || '5102',
          csosn_padrao: (prod as any).csosn_padrao || '102',
          unidade_tributavel: (prod as any).unidade_tributavel || 'UN',
        };
        setDadosFiscais(fiscaisDuplicados);

        setPrecoCusto(prod.preco_custo ? Number(prod.preco_custo).toFixed(2) : '0.00');
        setPrecoVendaVarejo(prod.preco_venda_varejo ? Number(prod.preco_venda_varejo).toFixed(2) : '');

        setPrecoVendaAtacado(prod.preco_venda_atacado ? Number(prod.preco_venda_atacado).toFixed(2) : '');
        setTipoMinimoAtacado(prod.tipo_minimo_atacado || 'quantidade');
        const qtdAtacValida =
          prod.tipo_minimo_atacado === 'minimo_sku' &&
          Number(prod.qtd_minima_atacado) > 0 &&
          (flagResetJaFeito || Number(prod.qtd_minima_atacado) !== 6)
            ? String(prod.qtd_minima_atacado)
            : '';
        setQtdMinimaAtacado(qtdAtacValida);
        setAtacadoMinimoAtivo(Boolean(qtdAtacValida));
        setValorMinimoAtacado(prod.valor_minimo_atacado ? String(prod.valor_minimo_atacado) : '300.00');

        setPrecoVendaAutoatacado(prod.preco_venda_autoatacado ? Number(prod.preco_venda_autoatacado).toFixed(2) : '');
        setTipoMinimoAutoatacado(prod.tipo_minimo_autoatacado || 'quantidade');
        const qtdAutoValida =
          prod.tipo_minimo_autoatacado === 'minimo_sku' &&
          Number(prod.qtd_minima_autoatacado) > 0 &&
          (flagResetJaFeito || Number(prod.qtd_minima_autoatacado) !== 24)
            ? String(prod.qtd_minima_autoatacado)
            : '';
        setQtdMinimaAutoatacado(qtdAutoValida);
        setDistribuidorMinimoAtivo(Boolean(qtdAutoValida));
        setValorMinimoAutoatacado(prod.valor_minimo_autoatacado ? String(prod.valor_minimo_autoatacado) : '1000.00');

        setPrecoPromocional(prod.preco_promocional ? Number(prod.preco_promocional).toFixed(2) : '');
        setPromocaoAtiva(Boolean(prod.promocao_ativa));

        if (prodEhCombo) {
          try {
            const itensCarregados = await comboService.listarItensCombo(loja.id, prod.id);
            setItensCombo(
              itensCarregados.map((ic, idx) => ({
                produto_filho_id: ic.produto_filho_id,
                variacao_filho_id: ic.variacao_filho_id || null,
                quantidade: Number(ic.quantidade || 1),
                ordem: Number(ic.ordem || idx + 1),
                offset_minutos: Number(ic.offset_minutos || 0),
                duracao_override_minutos: ic.duracao_override_minutos ?? null,
                dias_antecedencia: Math.max(0, Number(ic.dias_antecedencia || 0))
              }))
            );
          } catch {
            setItensCombo([]);
          }
        } else {
          setItensCombo([]);
        }

        let profissionaisCarregadosIds: string[] = [];
        if (prod.tipo_item === 'servico') {
          setRequerAgendamento(Boolean((prod as any).requer_agendamento));
          setPermiteEscalonamentoGerencia((prod as any).permite_escalonamento_gerencia !== false);
          setDuracaoEstimadaMinutos(Number((prod as any).duracao_estimada_minutos) || 30);
          setDiasAntecedenciaPadrao(Math.max(0, Number((prod as any).dias_antecedencia_padrao) || 0));
          setRequerDataEvento(Boolean((prod as any).requer_data_evento));
          setLocalPrestacaoServico(((prod as any).local_prestacao_servico as any) || 'loja');

          const taxaServico = (prod as any).taxa_deslocamento_domicilio;
          if (taxaServico === null || taxaServico === undefined) {
            setModoTaxaDomicilio('padrao');
            setTaxaDeslocamentoEspecifica(0);
            setAbaterTaxaDomicilioAoFecharServico(false);
          } else if (Number(taxaServico) === 0) {
            setModoTaxaDomicilio('gratis');
            setTaxaDeslocamentoEspecifica(0);
            setAbaterTaxaDomicilioAoFecharServico(false);
          } else {
            setModoTaxaDomicilio('especifico');
            setTaxaDeslocamentoEspecifica(Number(taxaServico));
            setAbaterTaxaDomicilioAoFecharServico(Boolean((prod as any).abater_taxa_domicilio_ao_fechar));
          }

          if (!prodEhCombo) {
            try {
              profissionaisCarregadosIds = await agendamentoService.listarIdsProfissionaisDoServico(loja.id, prod.id);
              setProfissionaisHabilitadosIds(profissionaisCarregadosIds);
            } catch {
              setProfissionaisHabilitadosIds([]);
            }
          } else {
            setProfissionaisHabilitadosIds([]);
          }
        } else {
          setPermiteEscalonamentoGerencia(true);
          setProfissionaisHabilitadosIds([]);
        }

        const temNivel2Clone = Boolean(
          (prod.rotulo_variacao_2 && String(prod.rotulo_variacao_2).trim()) ||
          (Array.isArray(prod.variacoes) && prod.variacoes.some((v: any) => v.valor_variacao_2 && String(v.valor_variacao_2).trim()))
        );
        const variacoesClonadas =
          prod.tipo_item !== 'servico' &&
          !prodEhCombo &&
          prod.tem_variacoes &&
          Array.isArray(prod.variacoes) &&
          prod.variacoes.length > 0
            ? (prod.variacoes as any[]).map((v, idxClone) => {
                const v1 = v.valor_variacao_1 || '';
                const v2 = v.valor_variacao_2 || '';
                const imgsClone = Array.isArray(v.imagens_urls) && v.imagens_urls.length > 0
                  ? v.imagens_urls.map((u: any) => String(u || '').trim()).filter(Boolean).slice(0, 5)
                  : v.imagem_url
                  ? [String(v.imagem_url).trim()]
                  : [];
                return {
                  id: `tmp_clone_${Date.now()}_${idxClone}`,
                  nome: v1,
                  valor2: v2,
                  combinacaoNome: v.combinacao_nome || gerarCombinacaoNome(v1, v2),
                  estoque: '0',
                  precoVarejo: v.preco_venda_varejo ? Number(v.preco_venda_varejo).toFixed(2) : '',
                  precoAtacado: v.preco_venda_atacado ? Number(v.preco_venda_atacado).toFixed(2) : '',
                  sku: '',
                  barcode: '',
                  imagemUrl: imgsClone[0] || '',
                  imagensUrls: imgsClone
                };
              })
            : [];

        if (variacoesClonadas.length > 0) {
          setTemVariacoes(true);
          setNomeTipoVariacao(prod.rotulo_variacao_1 || 'Opção');
          setTemSegundoNivelVariacao(temNivel2Clone);
          setNomeTipoVariacao2(prod.rotulo_variacao_2 || '');
          setEtapaVariacao(2);
          setOpcoesVariacao(variacoesClonadas);
          if (temNivel2Clone) {
            setOpcoesNivel1Chips(extrairChipsNivel(variacoesClonadas.map((v) => v.nome)));
            setOpcoesNivel2Chips(extrairChipsNivel(variacoesClonadas.map((v) => v.valor2)));
            const mapaFotosClone: Record<string, string[]> = {};
            for (const v of variacoesClonadas) {
              const chave = normalizarChaveVariacao(v.valor2 || '');
              const imgs = Array.isArray(v.imagensUrls) && v.imagensUrls.length > 0
                ? v.imagensUrls
                : v.imagemUrl
                ? [v.imagemUrl]
                : [];
              if (chave && imgs.length > 0 && !mapaFotosClone[chave]) {
                mapaFotosClone[chave] = imgs;
              }
            }
            setFotosPorNivel2(mapaFotosClone);
          } else {
            setOpcoesNivel1Chips([]);
            setOpcoesNivel2Chips([]);
            setFotosPorNivel2({});
          }
        } else {
          setTemVariacoes(false);
          setNomeTipoVariacao('');
          setTemSegundoNivelVariacao(false);
          setNomeTipoVariacao2('');
          setEtapaVariacao(1);
          setOpcoesVariacao([]);
          setOpcoesNivel1Chips([]);
          setOpcoesNivel2Chips([]);
          setFotosPorNivel2({});
        }

        setNomeOrigemClone(nomeOriginal);

        const snapStr = gerarSnapshotProduto({
          nome: nomeClone,
          codigoInterno: '',
          codigoBarras: '',
          categoriaId: prod.categoria_id || '',
          subcategoriaId: subLoaded,
          subSubcategoriaId: subSubLoaded,
          fornecedorId: prod.fornecedor_id || '',
          descricao: prod.descricao || '',
          tipoUnidade: prod.tipo_unidade || 'un',
          precoCusto: prod.preco_custo ? Number(prod.preco_custo).toFixed(2) : '0.00',
          precoVendaVarejo: prod.preco_venda_varejo ? Number(prod.preco_venda_varejo).toFixed(2) : '',
          precoVendaAtacado: prod.preco_venda_atacado ? Number(prod.preco_venda_atacado).toFixed(2) : '',
          tipoMinimoAtacado: prod.tipo_minimo_atacado || 'quantidade',
          qtdMinimaAtacado: qtdAtacValida,
          valorMinimoAtacado: prod.valor_minimo_atacado ? String(prod.valor_minimo_atacado) : '300.00',
          precoVendaAutoatacado: prod.preco_venda_autoatacado ? Number(prod.preco_venda_autoatacado).toFixed(2) : '',
          tipoMinimoAutoatacado: prod.tipo_minimo_autoatacado || 'quantidade',
          qtdMinimaAutoatacado: qtdAutoValida,
          valorMinimoAutoatacado: prod.valor_minimo_autoatacado ? String(prod.valor_minimo_autoatacado) : '1000.00',
          precoPromocional: prod.preco_promocional ? Number(prod.preco_promocional).toFixed(2) : '',
          promocaoAtiva: Boolean(prod.promocao_ativa),
          quantidadeEstoque: '0',
          estoqueMinimoAlerta: String(prod.estoque_minimo_alerta || 5),
          dataValidade: '',
          exibirCatalogo: Boolean(prod.exibir_catalogo),
          exclusivoCombo: Boolean((prod as any).exclusivo_combo),
          ehCombo: prodEhCombo,
          destaque: false,
          ativo: true,
          tipoItem: prod.tipo_item || 'produto',
          requerAgendamento: Boolean((prod as { requer_agendamento?: boolean }).requer_agendamento),
          profissionaisHabilitadosIds: profissionaisCarregadosIds,
          fotosUrls: [],
          fotoPrincipal: '',
          temVariacoes: variacoesClonadas.length > 0,
          nomeTipoVariacao: prod.rotulo_variacao_1 || 'Opção',
          temSegundoNivelVariacao: variacoesClonadas.length > 0 && temNivel2Clone,
          nomeTipoVariacao2: variacoesClonadas.length > 0 ? (prod.rotulo_variacao_2 || '') : '',
          opcoesVariacao: variacoesClonadas,
          dadosFiscais: fiscaisDuplicados
        });
        setSnapshotInicial(snapStr);
        setTemAlteracoesNaoSalvas(false);

        setTimeout(() => {
          nomeInputRef.current?.focus();
          nomeInputRef.current?.select();
        }, 80);
      } catch (err) {
        logger.error('ProdutoCadastro', 'carregar_item_clonagem', err, { loja_id: loja?.id });
        mostrarErro('Não foi possível carregar os dados do item selecionado para clonagem.');
      } finally {
        setCarregandoProduto(false);
      }
    };

    carregarProdutoClonagem();
  }, [ehEdicao, clonarId, loja?.id]);

  // Sugestão automática de SKU inicial ao criar novo produto
  useEffect(() => {
    if (ehEdicao || clonarId || !loja?.id) return;
    if (codigoInterno.trim() || skuPaiEditadoManualmenteRef.current) return;

    let cancelado = false;
    const catAtual = categorias.find((c) => c.id === categoriaId);
    gerarProximoSkuLoja(loja.id, catAtual?.nome)
      .then((skuSugerido) => {
        if (cancelado || skuPaiEditadoManualmenteRef.current) return;
        setCodigoInterno((prev) => (prev.trim() ? prev : skuSugerido));
        setOpcoesVariacao((prev) => aplicarSkusSugeridosNaLista(skuSugerido, prev));
        if (!nome.trim() && !codigoBarras.trim() && !precoVendaVarejo) {
          setSnapshotInicial('');
        }
      })
      .catch(() => {});

    return () => {
      cancelado = true;
    };
  }, [ehEdicao, clonarId, loja?.id]);

  // Sugerir Código Interno baseado na Categoria (Ex: Fitness -> FIT-0001)
  const gerarCodigoInternoSugerido = async (catId: string, listaCategorias: Categoria[] = categorias) => {
    if (!catId || !loja?.id || ehEdicao || skuPaiEditadoManualmenteRef.current) return;
    const cat = listaCategorias.find(c => c.id === catId);
    if (!cat || !cat.nome) return;

    try {
      const codigoSugerido = await gerarProximoSkuLoja(loja.id, cat.nome);
      if (!skuPaiEditadoManualmenteRef.current) {
        aplicarSkuPaiEReativo(codigoSugerido, false);
      }
    } catch (err) {
      console.warn('Não foi possível sugerir o código interno automaticamente:', err);
    }
  };

  const aplicarSkusSugeridosNaLista = useCallback(
    <T extends { id: string; nome: string; valor2?: string; sku?: string }>(
      skuPaiValor: string,
      lista: T[]
    ): T[] => {
      if (lista.length === 0) return lista;
      const mapaSkus = gerarSkusParaVariacoes(
        skuPaiValor,
        lista.map((o) => ({ id: o.id, sku: o.sku, valor1: o.nome, valor2: o.valor2 })),
        skusVariacoesManuaisRef.current
      );
      return lista.map((o) => {
        const skuCalc = mapaSkus.get(o.id);
        return skuCalc !== undefined ? { ...o, sku: skuCalc } : o;
      });
    },
    []
  );

  const aplicarSkuPaiEReativo = (novoSkuPai: string, editadoPeloUsuario: boolean) => {
    if (editadoPeloUsuario) {
      skuPaiEditadoManualmenteRef.current = true;
    }
    setCodigoInterno(novoSkuPai);
    setOpcoesVariacao((prev) => aplicarSkusSugeridosNaLista(novoSkuPai, prev));
  };

  const handleGerarSkuSobDemanda = async () => {
    if (!loja?.id) return;
    try {
      setGerandoSku(true);
      const catAtual = categorias.find((c) => c.id === categoriaId);
      const skuSugerido = await gerarProximoSkuLoja(loja.id, catAtual?.nome);
      skuPaiEditadoManualmenteRef.current = false;
      aplicarSkuPaiEReativo(skuSugerido, false);
    } catch {
      mostrarAviso('Não foi possível gerar o código SKU automaticamente.');
    } finally {
      setGerandoSku(false);
    }
  };

  const eansVariacoesDuplicados = useMemo(
    () => encontrarEansDuplicados(opcoesVariacao),
    [opcoesVariacao]
  );

  const handleSelecionarCategoria = (catId: string) => {
    setCategoriaId(catId);
    const filhasDaNovaCat = categorias.filter(
      c => c.categoria_pai_id === catId || (loja?.id ? obterCategoriaPaiId(c, loja.id) === catId : false)
    );
    if (!filhasDaNovaCat.some(sub => sub.id === subcategoriaId)) {
      setSubcategoriaId('');
      setSubSubcategoriaId('');
      setCriandoGrupoInline(false);
      setNovoGrupoInlineNome('');
    }
    if (catId) {
      gerarCodigoInternoSugerido(catId);
    }
  };

  const handleSelecionarSubcategoria = (subId: string) => {
    setSubcategoriaId(subId);
    setSubSubcategoriaId('');
    setCriandoGrupoInline(false);
    setNovoGrupoInlineNome('');
  };

  const handleCriarGrupoInline = async () => {
    const nomeLimpo = novoGrupoInlineNome.trim();
    if (!loja?.id || !subcategoriaId || !nomeLimpo) return;
    try {
      setSalvandoGrupoInline(true);
      let { data: novoGrupo, error } = await supabase
        .from('categorias')
        .insert([
          {
            loja_id: loja.id,
            nome: nomeLimpo,
            categoria_pai_id: subcategoriaId,
            ordem_exibicao: categorias.length + 1,
            ativo: true
          }
        ])
        .select()
        .single();

      if (error) {
        const fallback = await supabase
          .from('categorias')
          .insert([
            {
              loja_id: loja.id,
              nome: nomeLimpo,
              ordem_exibicao: categorias.length + 1,
              ativo: true
            }
          ])
          .select()
          .single();
        novoGrupo = fallback.data;
        error = fallback.error;
      }

      if (error || !novoGrupo) throw error;

      salvarVinculoCategoriaPaiLocal(loja.id, novoGrupo.id, subcategoriaId);
      setCategorias((prev) => [...prev, { ...novoGrupo, categoria_pai_id: subcategoriaId } as Categoria]);
      setSubSubcategoriaId(novoGrupo.id);
      setNovoGrupoInlineNome('');
      setCriandoGrupoInline(false);
    } catch {
      mostrarErro('Não foi possível criar o grupo / sub-subcategoria.');
    } finally {
      setSalvandoGrupoInline(false);
    }
  };

  // Se categoriaId for uma subcategoria (ex: produto legado vinculado direto à subcategoria), ajusta pai e filha
  useEffect(() => {
    if (!categoriaId || categorias.length === 0) return;
    const catAtual = categorias.find(c => c.id === categoriaId);
    if (!catAtual) return;
    const catPaiId = catAtual.categoria_pai_id || (loja?.id ? obterCategoriaPaiId(catAtual, loja.id) : null);
    if (catPaiId) {
      setCategoriaId(catPaiId);
      setSubcategoriaId(catAtual.id);
    }
  }, [categorias, categoriaId, loja?.id]);

  // Manipular upload de imagens (Câmera ou Galeria) permitindo até 7 fotos
  const handleProcessarArquivosImagens = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const arrayFiles = Array.from(files);

    const espacoDisponivel = 7 - fotosUrls.length;
    if (espacoDisponivel <= 0) {
      mostrarAviso('Você já atingiu o limite máximo de 7 fotos para este produto.');
      return;
    }

    const filesParaProcessar = arrayFiles.slice(0, espacoDisponivel);

    try {
      setFazendoUploadFoto(true);
      const novasUrls: string[] = [];
      let primeiroPayloadVisaoIA: PayloadBase64IA | null = null;

      for (let i = 0; i < filesParaProcessar.length; i++) {
        setUploadStatusMsg(`Enviando foto ${i + 1} de ${filesParaProcessar.length}...`);
        const file = filesParaProcessar[i];
        const { publicUrl, dataUrl, payloadVisaoIA } = await uploadFotoParaSupabase(file, loja?.id || 'geral');
        const urlFinal = publicUrl || dataUrl;
        if (urlFinal && !fotosUrls.includes(urlFinal) && !novasUrls.includes(urlFinal)) {
          novasUrls.push(urlFinal);
          if (!primeiroPayloadVisaoIA) {
            primeiroPayloadVisaoIA = payloadVisaoIA;
          }
        }
      }

      if (novasUrls.length > 0) {
        setFotosUrls(prev => {
          const combinadas = [...novasUrls, ...prev];
          return combinadas.slice(0, 7);
        });
        if (!fotoPrincipal) {
          setFotoPrincipal(novasUrls[0]);
          if (primeiroPayloadVisaoIA) {
            setFotoPrincipalBase64IA({ url: novasUrls[0], payload: primeiroPayloadVisaoIA });
          }
        }
      }
    } catch (err: any) {
      logger.error('ProdutoCadastro', 'processar_imagens', err, { loja_id: loja?.id });
      mostrarErro(err?.message || 'Falha ao processar e comprimir a imagem da câmera.');
    } finally {
      setFazendoUploadFoto(false);
      setUploadStatusMsg('');
    }
  };

  // Recebe foto já comprimida da Câmera In-App (ModalCameraCapturaMobile)
  const handleFotoCapturadaCamera = async (resultado: CompressResult) => {
    const dispararAnaliseIA = capturaCameraParaIARef.current;
    capturaCameraParaIARef.current = false;
    registrarPreviewUrl(resultado.previewUrl);

    if (fotosUrls.length >= 7) {
      revogarPreviewUrl(resultado.previewUrl);
      mostrarAviso('Você já atingiu o limite máximo de 7 fotos para este produto.');
      return;
    }

    try {
      setFazendoUploadFoto(true);
      setUploadStatusMsg('Enviando foto capturada...');

      const { publicUrl, dataUrl, payloadVisaoIA } = await uploadResultadoComprimidoParaSupabase(
        resultado.blob,
        resultado.dataUrl,
        loja?.id || 'geral'
      );
      const urlFinal = publicUrl || dataUrl;

      if (urlFinal) {
        setFotosUrls(prev => {
          if (prev.includes(urlFinal)) return prev;
          return [urlFinal, ...prev].slice(0, 7);
        });
        if (!fotoPrincipal) {
          setFotoPrincipal(urlFinal);
          setFotoPrincipalBase64IA({ url: urlFinal, payload: payloadVisaoIA });
        }
      }

      if (dispararAnaliseIA) {
        await analisarFotoParaPreenchimentoIA(urlFinal || resultado.dataUrl, payloadVisaoIA);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar a foto capturada.';
      logger.error('ProdutoCadastro', 'capturar_foto_in_app', err, { loja_id: loja?.id });
      mostrarErro(msg);
    } finally {
      revogarPreviewUrl(resultado.previewUrl);
      setFazendoUploadFoto(false);
      setUploadStatusMsg('');
    }
  };

  // Aplicar dados retornados pela IA nos estados do produto
  const aplicarDadosSugeridosIA = async (
    dadosSugeridos: ProdutoSugeridoIA,
    opcoes?: { preservarNome?: boolean; preservarDescricao?: boolean; preservarPrecos?: boolean; pularClassificacaoJev?: boolean }
  ) => {
    const nomeExistente = nome.trim();
    const devePreservarNome = opcoes?.preservarNome ?? (nomeExistente.length > 0);

    // Só preenche o Nome do Produto se o campo estiver completamente vazio
    const nomeSugeridoLimpo = dadosSugeridos.nome
      ? sanitizarNomeComercialProduto(dadosSugeridos.nome)
      : '';
    if (!devePreservarNome && !nomeExistente && nomeSugeridoLimpo) {
      setNome(nomeSugeridoLimpo);
    }

    const nomeReferenciaPrincipal = nomeExistente || nomeSugeridoLimpo || '';

    if (dadosSugeridos.descricao && !opcoes?.preservarDescricao) {
      setDescricao(dadosSugeridos.descricao);
    }

    // Regra padrão: Mediana exata do Radar de Preços (com até 2 casas decimais)
    const precoSugerido = dadosSugeridos.dados_mercado?.precoMedio || dadosSugeridos.preco_venda_estimado;
    const precoSugeridoFinal = precoSugerido && precoSugerido > 0 ? Number(Number(precoSugerido).toFixed(2)) : 0;
    const precoVendaAtualNum = Number(precoVendaVarejo) || 0;
    const ehServicoAtual = tipoItem === 'servico';

    const calcularCustoSeguro = (valorVenda: number): number => {
      const custoIa = Number(dadosSugeridos.preco_custo_estimado) || 0;
      if (ehServicoAtual) {
        if (custoIa > 0 && custoIa < valorVenda && custoIa <= Math.ceil(valorVenda * 0.35)) {
          return custoIa;
        }
        return calcularCustoEstimadoServico(valorVenda);
      }
      const menorRadar = Number(dadosSugeridos.dados_mercado?.menorPreco) || 0;
      const tetoPermitido =
        menorRadar > 0 ? Math.min(valorVenda * 0.6, menorRadar * 0.85) : valorVenda * 0.6;
      if (custoIa > 0 && custoIa < valorVenda && custoIa <= tetoPermitido) {
        return Number(custoIa.toFixed(2));
      }
      return calcularCustoConservadorPorRadar(valorVenda, menorRadar > 0 ? menorRadar : undefined);
    };

    if (opcoes?.preservarPrecos && precoVendaAtualNum > 0) {
      if (
        precoSugeridoFinal > 0 &&
        Math.abs(precoSugeridoFinal - precoVendaAtualNum) >= 0.01
      ) {
        setSugestaoPrecoIAPendente({
          precoVenda: precoSugeridoFinal,
          precoCusto: calcularCustoSeguro(precoSugeridoFinal),
          precoAtual: precoVendaAtualNum
        });
      }
    } else {
      const precoVarejoFinal = precoSugeridoFinal > 0
        ? precoSugeridoFinal
        : precoVendaAtualNum;
      if (precoSugeridoFinal > 0) {
        handlePrecoVarejoChange(precoVarejoFinal.toFixed(2));
      }
      const precoCustoFinal = precoVarejoFinal > 0 ? calcularCustoSeguro(precoVarejoFinal) : 0;
      if (precoCustoFinal > 0) {
        setPrecoCusto(precoCustoFinal.toFixed(2));
      } else if (ehServicoAtual && precoVarejoFinal > 0) {
        setPrecoCusto('0.00');
      }
    }
    if (dadosSugeridos.tipo_unidade) {
      const nomeRefUnidade = dadosSugeridos.nome || nome || '';
      const unidadeSegura = resolverUnidadeVendaSeguraIA(
        dadosSugeridos.tipo_unidade,
        nomeRefUnidade,
        ehServicoAtual
      );
      setTipoUnidade(normalizarSiglaUnidade(unidadeSegura, 'lower'));
    }
    if (dadosSugeridos.codigo_barras && !codigoBarras.trim()) {
      setCodigoBarras(dadosSugeridos.codigo_barras);
    }
    if (dadosSugeridos.foto_url && !fotoPrincipal) {
      const urlIaOriginal = dadosSugeridos.foto_url;
      setFotoPrincipal(urlIaOriginal);
      setFotosUrls(prev => [urlIaOriginal, ...prev.filter(f => f !== urlIaOriginal)]);
      if (loja?.id) {
        void espelharImagemParaStorage(urlIaOriginal, loja.id, id).then((urlEspelhada) => {
          if (urlEspelhada && urlEspelhada !== urlIaOriginal) {
            setFotoPrincipal(prev => (prev === urlIaOriginal ? urlEspelhada : prev));
            setFotosUrls(prev => prev.map(f => (f === urlIaOriginal ? urlEspelhada : f)));
          }
        });
      }
    }

    // Preenchimento Automático das Dimensões e Peso de Frete via IA ou Regex
    if (dadosSugeridos.peso_kg !== undefined && dadosSugeridos.peso_kg !== null && Number(dadosSugeridos.peso_kg) > 0) {
      setPesoKg(String(dadosSugeridos.peso_kg));
    }
    if (dadosSugeridos.altura_cm !== undefined && dadosSugeridos.altura_cm !== null && Number(dadosSugeridos.altura_cm) > 0) {
      setAlturaCm(String(dadosSugeridos.altura_cm));
    }
    if (dadosSugeridos.largura_cm !== undefined && dadosSugeridos.largura_cm !== null && Number(dadosSugeridos.largura_cm) > 0) {
      setLarguraCm(String(dadosSugeridos.largura_cm));
    }
    if (dadosSugeridos.comprimento_cm !== undefined && dadosSugeridos.comprimento_cm !== null && Number(dadosSugeridos.comprimento_cm) > 0) {
      setComprimentoCm(String(dadosSugeridos.comprimento_cm));
    }

    // Salvar dados de concorrentes e mercado identificados pela IA em memória e cache compartilhado
    if (dadosSugeridos.dados_mercado) {
      setDadosMercado(dadosSugeridos.dados_mercado);
      const nomeCacheAplicado = (nomeExistente || nomeSugeridoLimpo || '').trim();
      if (nomeCacheAplicado && dadosSugeridos.dados_mercado.totalPesquisados > 0) {
        salvarCacheRadarMercado(nomeCacheAplicado, dadosSugeridos.dados_mercado, { tipoItem });
      }
    }

    // Vincular categoria e subcategoria reais da loja usando o nome exato do usuário como referência principal
    if (categorias.length > 0 && !categoriaId) {
      const catSugeridaLower = (dadosSugeridos.categoria_sugerida || '').trim().toLowerCase();
      const subSugeridaLower = (dadosSugeridos.subcategoria_sugerida || '').trim().toLowerCase();

      // 1. Tenta match direto instantâneo (0ms) nas categorias principais da loja
      let catPrincipalEncontrada = catSugeridaLower
        ? categoriasPrincipais.find(
            c =>
              c.nome.toLowerCase() === catSugeridaLower ||
              c.nome.toLowerCase().includes(catSugeridaLower) ||
              catSugeridaLower.includes(c.nome.toLowerCase())
          )
        : undefined;

      // 2. Se não encontrou direta, solicita classificação ao Jev usando o nome exato do usuário (pulando no Estágio 1 parcial)
      if (!catPrincipalEncontrada && !opcoes?.pularClassificacaoJev) {
        const tEtapa3 = performance.now();
        try {
          const catClassificada = await catalogJevService.classificarCategoriaLoja(
            { nome: nomeReferenciaPrincipal, descricao: dadosSugeridos.descricao },
            categoriasPrincipais.length > 0 ? categoriasPrincipais : categorias
          );
          if (catClassificada) {
            catPrincipalEncontrada = categorias.find(c => c.id === catClassificada.id);
          }
        } catch {}
        console.log(`[IA-Produto] Etapa 3: Jev TypeSafe em ${Math.round(performance.now() - tEtapa3)}ms`);
      }

      if (catPrincipalEncontrada) {
        setCategoriaId(catPrincipalEncontrada.id);
        gerarCodigoInternoSugerido(catPrincipalEncontrada.id);

        // Verifica se há subcategoria compatível vinculada a esta categoria principal
        if (subSugeridaLower) {
          const filhas = categorias.filter(
            c =>
              c.categoria_pai_id === catPrincipalEncontrada!.id ||
              (loja?.id ? obterCategoriaPaiId(c, loja.id) === catPrincipalEncontrada!.id : false)
          );
          const subMatch = filhas.find(
            s =>
              s.nome.toLowerCase().includes(subSugeridaLower) ||
              subSugeridaLower.includes(s.nome.toLowerCase())
          );
          if (subMatch) {
            setSubcategoriaId(subMatch.id);
          }
        }
      }
    }
  };

  // Analisa uma foto específica com IA multimodal (reaproveitada tanto na foto já existente quanto após captura)
  const analisarFotoParaPreenchimentoIA = async (
    fotoAlvoParaAnalise: string,
    payloadPronto?: PayloadBase64IA | null
  ) => {
    setAnalisandoIA(true);
    setRedigindoDescricaoIA(false);
    descricaoEditadaManualRef.current = false;
    setSucessoIAMsg(null);
    try {
      if (!loja?.id) {
        throw new Error('Loja não identificada para consultar a IA (loja_id ausente). Recarregue a página e tente novamente.');
      }

      const fotoParaIA = fotoBase64Cache.get(fotoAlvoParaAnalise) || fotoAlvoParaAnalise;
      let payloadIA = payloadPronto || obterPayloadVisaoIAParaUrl(fotoAlvoParaAnalise);
      if (!payloadIA) {
        const conv = await comprimirImagemParaIA(fotoParaIA);
        payloadIA = { base64Limpo: conv.base64, mimeType: conv.mimeType };
      }
      const dadosSugeridos = await identificarProdutoPorFoto(fotoParaIA, segmentoLoja, loja, payloadIA, {
        tipoItem
      });
      if (!dadosSugeridos) {
        throw new Error('A IA não conseguiu identificar o produto nesta foto. Tente outra imagem ou informe o nome.');
      }

      if (dadosSugeridos) {
        const opcoesSugeridas = Array.isArray(dadosSugeridos.opcoes_sugeridas) ? dadosSugeridos.opcoes_sugeridas : [];
        if (dadosSugeridos.duvida && opcoesSugeridas.length >= 2) {
          setOpcoesDuvidaIA(opcoesSugeridas);
          setModalDuvidaAberto(true);
        } else {
          const dadosAplicar =
            opcoesSugeridas.length === 1
              ? {
                  ...dadosSugeridos,
                  ...opcoesSugeridas[0],
                  duvida: false,
                  descricao: opcoesSugeridas[0].descricao || dadosSugeridos.descricao,
                  itens_radar:
                    Array.isArray(opcoesSugeridas[0].itens_radar) && opcoesSugeridas[0].itens_radar.length > 0
                      ? opcoesSugeridas[0].itens_radar
                      : dadosSugeridos.itens_radar
                }
              : dadosSugeridos;

          if (Array.isArray(dadosAplicar.itens_radar) && dadosAplicar.itens_radar.length > 0) {
            const nomeFinalAplicado = sanitizarNomeComercialProduto(
              (nome.trim() || dadosAplicar.nome || '').trim()
            );
            const volumetriaFoto =
              tipoItem === 'produto' ? extrairVolumetriaDoNome(nomeFinalAplicado) || undefined : undefined;
            const dadosRadarCache = construirDadosMercadoDeItensRadar({
              nomeItem: nomeFinalAplicado,
              itensRadar: dadosAplicar.itens_radar,
              tipoItem,
              volumetria: volumetriaFoto,
              categoriaNome: contextoTaxonomia.categoriaNome || dadosAplicar.categoria_sugerida,
              subcategoriaNome: contextoTaxonomia.subcategoriaNome,
              grupoNome: contextoTaxonomia.grupoNome,
              trilhaCategoria: contextoTaxonomia.trilhaCategoria,
              segmento: segmentoLoja,
              especialidade: especialidadeLoja,
              cidade: localizacaoLoja.cidade,
              estado: localizacaoLoja.estado
            });
            if (dadosRadarCache && dadosRadarCache.totalPesquisados > 0) {
              setDadosMercado(dadosRadarCache);
              setVolumetriaAtivaRadar(volumetriaFoto);
              dadosAplicar.dados_mercado = dadosRadarCache;
            }
          }
          await aplicarDadosSugeridosIA(dadosAplicar, { preservarNome: false });
          setSucessoIAMsg('✨ Informações e preços de mercado do produto identificados com sucesso a partir da foto!');

          if (!ehEdicao) {
            const resDup = buscarProdutoDuplicado(produtosDaLoja, {
              nome: dadosAplicar.nome || '',
              codigoBarras: dadosAplicar.codigo_barras
            });
            if (resDup.encontrado && resDup.produto && resDup.motivo) {
              setDuplicadoModal({
                produto: resDup.produto,
                motivo: resDup.motivo,
                origem: 'ia',
                fotoCapturada: fotoPrincipal || fotosUrls[0] || fotoAlvoParaAnalise
              });
            }
          }
        }
      }
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : String(err || '')).trim() || 'Tente novamente';
      logger.error('ProdutoCadastro', 'rotina_ia_por_foto', err, { loja_id: loja?.id });
      mostrarErro(`Não foi possível processar a foto com a IA: ${msg}`, 'Preenchimento com IA');
    } finally {
      setAnalisandoIA(false);
      setRedigindoDescricaoIA(false);
    }
  };

  // Rotina Unificada de Preenchimento / Atualização com Inteligência Artificial
  const handleExecutarPreenchimentoIA = async (
    modoAcao: 'atualizar' | 'preencher' = 'preencher',
    tipoItemOverride?: 'produto' | 'servico',
    opcoesVolumetria?: { nomeOverride?: string; volumetriaOverride?: string; pularVolumetria?: boolean } // 🔴 [ALTERAÇÃO]
  ) => {
    const nomeInformado = (opcoesVolumetria?.nomeOverride ?? nome).trim();
    const fotoAlvo = fotoPrincipal || fotosUrls[0];

    if (modoAcao === 'preencher' && !tipoItemDefinidoPeloUsuario && !tipoItemOverride) {
      setAcaoPendenteConfirmacaoTipo('ia');
      return;
    }

    if (modoAcao === 'preencher' && !nomeInformado && fotoAlvo) {
      setAnalisandoIA(true);
      await analisarFotoParaPreenchimentoIA(fotoAlvo);
      return;
    }

    // 1. Validação / Captura sob demanda:
    if (!nomeInformado && !fotoAlvo) {
      if (modoAcao === 'preencher') {
        capturaCameraParaIARef.current = true;
        setModalCameraAoVivoAberto(true);
      } else {
        mostrarAviso('Para usar a Inteligência Artificial, informe pelo menos o nome do produto ou adicione uma foto.');
      }
      return;
    }

    if (!nomeInformado && fotoAlvo) {
      await analisarFotoParaPreenchimentoIA(fotoAlvo);
      return;
    }

    const tipoItemAtual: 'produto' | 'servico' = (tipoItemOverride ?? tipoItem) === 'servico' ? 'servico' : 'produto';
    if (
      verificarVolumetriaAntesDeAcaoIA(
        { acao: 'preencher_ia', modoAcao, tipoItemEfetivo: tipoItemAtual },
        {
          tipoItemOverride: tipoItemAtual,
          nomeOverride: nomeInformado,
          pularVolumetria: Boolean(opcoesVolumetria?.pularVolumetria || opcoesVolumetria?.volumetriaOverride) // 🔴 [ALTERAÇÃO]
        }
      )
    ) {
      return;
    }

    const volumetriaBrutaIA = opcoesVolumetria?.volumetriaOverride || extrairVolumetriaDoNome(nomeInformado); // 🔴 [INCLUSÃO]
    const volumetriaEfetiva =
      tipoItemAtual === 'produto' && volumetriaBrutaIA && !ehValorUnidadePadrao(volumetriaBrutaIA)
        ? volumetriaBrutaIA
        : undefined; // 🔴 [ALTERAÇÃO] Não envia '1 Unidade (padrão)' para IA/Radar

    try {
      setAnalisandoIA(true);
      setRedigindoDescricaoIA(false);
      descricaoEditadaManualRef.current = false;
      setSucessoIAMsg(null);
      setSugestaoPrecoIAPendente(null);

      // 2. Se o Nome do Produto já foi digitado:
      // - NUNCA envia as imagens da galeria na requisição para o Gemini (reduz drasticamente a latência)
      // - NUNCA sobrescreve o Nome do Produto digitado pelo usuário
      // - Opera em 2 estágios progressivos: Estágio 1 (Preços/Categoria) destrava a tela; Estágio 2 (Descrição) preenche em background
      const devePreservarPrecos = (ehEdicao || modoAcao === 'atualizar') && Number(precoVendaVarejo) > 0;
      const especialidadeLoja =
        loja?.configuracoes_extras?.perfil_negocio?.descricao_especialidade ||
        loja?.sobre_loja ||
        undefined;
      const dadosAtualizados = await atualizarProdutoExistenteComIA({
        nome: nomeInformado,
        tipo: tipoItemAtual,
        volumetria: volumetriaEfetiva,
        duracaoMinutos: tipoItemAtual === 'servico' ? duracaoEstimadaMinutos : undefined,
        localPrestacao: tipoItemAtual === 'servico' ? localPrestacaoServico : undefined,
        descricao: descricao.trim(),
        fotos: fotosUrls,
        possuiImagens: Boolean(fotoPrincipal || fotosUrls.length > 0),
        categoriaNome: contextoTaxonomia.categoriaNome,
        subcategoriaNome: contextoTaxonomia.subcategoriaNome,
        grupoNome: contextoTaxonomia.grupoNome,
        trilhaCategoria: contextoTaxonomia.trilhaCategoria,
        codigoBarras: codigoBarras.trim(),
        precoVendaAtual: Number(precoVendaVarejo) || undefined,
        segmentoLoja,
        especialidadeLoja,
        loja,
        onEstagio1Pronto: (parcialEstagio1) => {
          const itensEstagio1 = (parcialEstagio1 as { itens_radar?: Array<{ loja: string; preco: number; tipo?: string; url?: string }> })?.itens_radar;
          if (Array.isArray(itensEstagio1) && itensEstagio1.length > 0) {
            const nomeFinalEstagio1 = (nomeInformado || parcialEstagio1.nome || '').trim();
            const dadosRadarEstagio1 = construirDadosMercadoDeItensRadar({
              nomeItem: nomeFinalEstagio1,
              itensRadar: itensEstagio1,
              tipoItem: tipoItemAtual,
              volumetria: volumetriaEfetiva,
              categoriaNome: contextoTaxonomia.categoriaNome,
              subcategoriaNome: contextoTaxonomia.subcategoriaNome,
              grupoNome: contextoTaxonomia.grupoNome,
              trilhaCategoria: contextoTaxonomia.trilhaCategoria,
              segmento: segmentoLoja,
              especialidade: especialidadeLoja,
              cidade: localizacaoLoja.cidade,
              estado: localizacaoLoja.estado
            });
            if (dadosRadarEstagio1 && dadosRadarEstagio1.totalPesquisados > 0) {
              setDadosMercado(dadosRadarEstagio1);
              setVolumetriaAtivaRadar(volumetriaEfetiva);
              (parcialEstagio1 as { dados_mercado?: DadosMercadoIA }).dados_mercado = dadosRadarEstagio1;
            }
          }
          void aplicarDadosSugeridosIA(parcialEstagio1, {
            preservarNome: true,
            preservarDescricao: true,
            preservarPrecos: devePreservarPrecos,
            pularClassificacaoJev: true
          });
          setAnalisandoIA(false);
          setRedigindoDescricaoIA(true);
        },
        onEanDescoberto: (ean) => {
          setCodigoBarras(prev => (prev.trim() ? prev : ean));
        }
      });

      if (dadosAtualizados) {
        if (Array.isArray(dadosAtualizados.itens_radar) && dadosAtualizados.itens_radar.length > 0) {
          const dadosRadarCache = construirDadosMercadoDeItensRadar({
            nomeItem: nomeInformado,
            itensRadar: dadosAtualizados.itens_radar,
            tipoItem: tipoItemAtual,
            volumetria: volumetriaEfetiva,
            categoriaNome: contextoTaxonomia.categoriaNome,
            subcategoriaNome: contextoTaxonomia.subcategoriaNome,
            grupoNome: contextoTaxonomia.grupoNome,
            trilhaCategoria: contextoTaxonomia.trilhaCategoria,
            segmento: segmentoLoja,
            especialidade: especialidadeLoja,
            cidade: localizacaoLoja.cidade,
            estado: localizacaoLoja.estado
          });
          if (dadosRadarCache && dadosRadarCache.totalPesquisados > 0) {
            setDadosMercado(dadosRadarCache);
            setVolumetriaAtivaRadar(volumetriaEfetiva);
            dadosAtualizados.dados_mercado = dadosRadarCache;
          }
        }
        await aplicarDadosSugeridosIA(dadosAtualizados, {
          preservarNome: true,
          preservarDescricao: descricaoEditadaManualRef.current,
          preservarPrecos: devePreservarPrecos
        });
        setSucessoIAMsg(
          modoAcao === 'atualizar'
            ? '✨ Informações e ficha técnica atualizadas com sucesso pela IA!'
            : '✨ Informações comerciais preenchidas com sucesso a partir do nome!'
        );
      }
    } catch (err: any) {
      logger.error('ProdutoCadastro', 'rotina_ia', err, { loja_id: loja?.id });
      mostrarErro(`Não foi possível processar com a IA: ${err.message || 'Tente novamente'}`);
    } finally {
      setAnalisandoIA(false);
      setRedigindoDescricaoIA(false);
    }
  };

  const handlePreencherComIA = () => handleExecutarPreenchimentoIA('preencher');
  const handleAtualizarComIA = () => handleExecutarPreenchimentoIA('atualizar');

  const handleMelhorarDescricaoComIA = async (rascunhoOverride?: string) => {
    const descricaoBase = rascunhoOverride !== undefined ? rascunhoOverride : descricao;
    if (!nome.trim() && !descricaoBase.trim()) {
      mostrarAviso('Por favor, informe o Nome ou rascunho da Descrição para que a IA possa aprimorar.', 'Descrição Comercial');
      return;
    }
    setMelhorandoDescricaoIA(true);
    try {
      const tipoItemAtual: 'produto' | 'servico' = tipoItem === 'servico' ? 'servico' : 'produto';
      const especialidadeLoja =
        loja?.configuracoes_extras?.perfil_negocio?.descricao_especialidade ||
        loja?.sobre_loja ||
        undefined;
      const novaDescricao = await gerarDescricaoExclusivaIA({
        nome: nome.trim(),
        tipoItem: tipoItemAtual,
        descricaoAtual: descricaoBase,
        categoriaNome: contextoTaxonomia.categoriaNome,
        subcategoriaNome: contextoTaxonomia.subcategoriaNome,
        grupoNome: contextoTaxonomia.grupoNome,
        trilhaCategoria: contextoTaxonomia.trilhaCategoria,
        duracaoMinutos: tipoItemAtual === 'servico' ? duracaoEstimadaMinutos : undefined,
        localPrestacao: tipoItemAtual === 'servico' ? localPrestacaoServico : undefined,
        segmentoLoja,
        especialidadeLoja,
        loja
      });
      if (novaDescricao) {
        setDescricao(novaDescricao);
        mostrarSucesso('Descrição comercial aprimorada com sucesso!');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível gerar a descrição com IA.';
      logger.error('ProdutoCadastro', 'aprimorar_descricao_ia', err, { loja_id: loja?.id });
      mostrarErro(msg);
    } finally {
      setMelhorandoDescricaoIA(false);
    }
  };

  const contextoRadarTexto = useMemo(
    () =>
      montarTextoContextoRadar({
        tipoItem,
        segmento: segmentoLoja,
        especialidade: especialidadeLoja,
        categoriaNome: contextoTaxonomia.categoriaNome,
        subcategoriaNome: contextoTaxonomia.subcategoriaNome,
        grupoNome: contextoTaxonomia.grupoNome,
        trilhaCategoria: contextoTaxonomia.trilhaCategoria,
        cidade: localizacaoLoja.cidade,
        estado: localizacaoLoja.estado
      }),
    [tipoItem, segmentoLoja, especialidadeLoja, contextoTaxonomia, localizacaoLoja]
  );

  // Funções do Radar de Preços de Mercado
  const handleAbrirRadarPrecos = async (opcoes?: { nomeOverride?: string; volumetriaOverride?: string; pularVolumetria?: boolean }) => { // 🔴 [ALTERAÇÃO]
    const nomeEfetivo = sanitizarNomeComercialProduto((opcoes?.nomeOverride ?? nome).trim());

    if (!nomeEfetivo) {
      setModalRadarAberto(true);
      setDadosMercado(null);
      setErroMercado(
        tipoItem === 'servico'
          ? 'Por favor, informe o nome do serviço no formulário primeiro para pesquisar os preços na região.'
          : 'Por favor, informe o nome do produto no formulário primeiro para pesquisar os concorrentes.'
      );
      return;
    }

    if (
      verificarVolumetriaAntesDeAcaoIA(
        { acao: 'radar' },
        {
          nomeOverride: nomeEfetivo,
          pularVolumetria: Boolean(opcoes?.pularVolumetria || opcoes?.volumetriaOverride) // 🔴 [ALTERAÇÃO]
        }
      )
    ) {
      return;
    }

    const volumetriaBrutaRadar = opcoes?.volumetriaOverride || extrairVolumetriaDoNome(nomeEfetivo); // 🔴 [INCLUSÃO]
    const volumetriaEfetiva =
      tipoItem === 'produto' && volumetriaBrutaRadar && !ehValorUnidadePadrao(volumetriaBrutaRadar)
        ? volumetriaBrutaRadar
        : undefined; // 🔴 [ALTERAÇÃO] Não polui Radar com '1 Unidade (padrão)'
    setVolumetriaAtivaRadar(volumetriaEfetiva);
    setModalRadarAberto(true);
    setErroMercado(null);

    const contextoCache = {
      tipoItem,
      volumetria: volumetriaEfetiva,
      segmento: segmentoLoja,
      especialidade: especialidadeLoja,
      categoriaNome: contextoTaxonomia.categoriaNome,
      subcategoriaNome: contextoTaxonomia.subcategoriaNome,
      grupoNome: contextoTaxonomia.grupoNome,
      trilhaCategoria: contextoTaxonomia.trilhaCategoria,
      cidade: localizacaoLoja.cidade,
      estado: localizacaoLoja.estado
    };
    const chaveAtual = montarChaveCacheRadar(nomeEfetivo, contextoCache);

    if (!dadosMercado || dadosMercado.chaveCache !== chaveAtual) {
      setDadosMercado(null);
    }

    let serperKey = obterSerpApiKey(loja);
    if (!serperKey && loja?.id) {
      serperKey = await obterOuBuscarSerpApiKey(loja);
      if (serperKey && setLoja && loja) {
        setLoja({ ...loja, serper_api_key: serperKey });
      }
    }
    if (!serperKey && !loja?.id) {
      setErroMercado(
        'Chave do Serper.dev não configurada para esta loja. Cadastre sua chave gratuita (2.500 consultas gratuitas em https://serper.dev/api-key) nas Configurações da Loja para usar o Radar de Preços.'
      );
      return;
    }

    if (
      dadosMercado &&
      dadosMercado.totalPesquisados > 0 &&
      dadosMercado.chaveCache === chaveAtual
    ) {
      return;
    }

    // Verifica cache instantâneo (Memória / localStorage) em 0ms
    const emCache = obterCacheRadarMercado(nomeEfetivo, contextoCache);
    if (emCache && emCache.totalPesquisados > 0) {
      console.log(
        `%c[HUBI SERPAPI ✅]%c ⚡ [CACHE INSTANTÂNEO] Recuperadas ${emCache.totalPesquisados} fontes em 0ms para "${nomeEfetivo}"`,
        'background: #16a34a; color: #ffffff; font-weight: bold; padding: 2px 6px; border-radius: 4px;',
        'color: #16a34a; font-weight: bold;'
      );
      setDadosMercado({
        ...emCache,
        tipoItem,
        contextoPesquisa: emCache.contextoPesquisa || contextoRadarTexto,
        chaveCache: chaveAtual,
        volumetriaPesquisada: emCache.volumetriaPesquisada || volumetriaEfetiva
      });
      return;
    }

    await buscarConcorrentesMercado(false, nomeEfetivo, volumetriaEfetiva);
  };

  const buscarConcorrentesMercado = async (
    forcarAtualizacao = false,
    nomeOverride?: string,
    volumetriaOverride?: string
  ) => {
    const nomeEfetivo = sanitizarNomeComercialProduto((nomeOverride ?? nome).trim());
    if (!nomeEfetivo) {
      setDadosMercado(null);
      setErroMercado(
        tipoItem === 'servico'
          ? 'Informe o nome do serviço para realizar a pesquisa regional.'
          : 'Informe o nome do produto para realizar a pesquisa de mercado.'
      );
      return;
    }
    const volumetriaEfetiva =
      tipoItem === 'produto'
        ? volumetriaOverride ?? volumetriaAtivaRadar ?? extrairVolumetriaDoNome(nomeEfetivo)
        : undefined;
    const contextoCache = {
      tipoItem,
      volumetria: volumetriaEfetiva,
      segmento: segmentoLoja,
      especialidade: especialidadeLoja,
      categoriaNome: contextoTaxonomia.categoriaNome,
      subcategoriaNome: contextoTaxonomia.subcategoriaNome,
      grupoNome: contextoTaxonomia.grupoNome,
      trilhaCategoria: contextoTaxonomia.trilhaCategoria,
      cidade: localizacaoLoja.cidade,
      estado: localizacaoLoja.estado
    };
    const chaveAtual = montarChaveCacheRadar(nomeEfetivo, contextoCache);
    if (forcarAtualizacao || !dadosMercado || dadosMercado.chaveCache !== chaveAtual) {
      setDadosMercado(null);
    }
    try {
      setBuscandoMercado(true);
      setErroMercado(null);
      const resultado = await pesquisarPrecosMercadoIA(
        nomeEfetivo,
        contextoTaxonomia.categoriaNome,
        codigoBarras,
        loja,
        segmentoLoja,
        {
          forcarAtualizacao,
          tipoItem,
          volumetria: volumetriaEfetiva,
          segmento: segmentoLoja,
          especialidade: especialidadeLoja,
          subcategoriaNome: contextoTaxonomia.subcategoriaNome,
          grupoNome: contextoTaxonomia.grupoNome,
          trilhaCategoria: contextoTaxonomia.trilhaCategoria,
          cidade: localizacaoLoja.cidade,
          estado: localizacaoLoja.estado
        }
      );
      setDadosMercado(resultado);
    } catch (err: any) {
      setErroMercado(err.message || 'Erro ao pesquisar preços de mercado.');
    } finally {
      setBuscandoMercado(false);
    }
  };

  const handleAplicarPrecoMercado = (novoPreco: number) => {
    // Aplica sempre sem centavos (ex: 37,40 vira 37,00)
    const precoSemCentavos = Math.floor(novoPreco);
    handlePrecoVarejoChange(precoSemCentavos.toFixed(2));
    setModalRadarAberto(false);
  };

  // Gerenciamento de Opções da Variação
  const handleAdicionarOpcao = () => {
    if (!novaOpcaoNome.trim()) {
      mostrarAviso(`Por favor, digite o nome da opção para ${nomeTipoVariacao || 'a variação'}.`);
      return;
    }
    const estoqueNum = Number(novaOpcaoEstoque) || 0;
    if (estoqueNum < 0) {
      mostrarAviso('O estoque não pode ser negativo.');
      return;
    }

    const novaOpcao = {
      id: Date.now().toString(),
      nome: novaOpcaoNome.trim(),
      estoque: novaOpcaoEstoque || '0',
      precoVarejo: precoVendaVarejo || '0.00',
      precoAtacado: precoVendaAtacado || '0.00',
      sku: '',
      barcode: ''
    };

    const novasOpcoesOrdenadas = [...opcoesVariacao, novaOpcao].sort((a, b) =>
      compararTamanhos(a.nome, b.nome)
    );
    const novasOpcoes = aplicarSkusSugeridosNaLista(codigoInterno, novasOpcoesOrdenadas);
    setOpcoesVariacao(novasOpcoes);
    setNovaOpcaoNome('');
    setNovaOpcaoEstoque('');

    // Sincroniza automaticamente a soma com o estoque total do produto
    const somaTotal = novasOpcoes.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
    setQuantidadeEstoque(somaTotal.toString());
  };

  const handleRemoverOpcao = (id: string) => {
    skusVariacoesManuaisRef.current.delete(id);
    const novasOpcoes = opcoesVariacao.filter(o => o.id !== id);
    setOpcoesVariacao(novasOpcoes);
    const somaTotal = novasOpcoes.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
    setQuantidadeEstoque(somaTotal.toString());
  };

  const handleAtualizarEstoqueOpcao = (id: string, novoEstoque: string) => {
    const novasOpcoes = opcoesVariacao.map(o => o.id === id ? { ...o, estoque: novoEstoque } : o);
    setOpcoesVariacao(novasOpcoes);
    const somaTotal = novasOpcoes.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
    setQuantidadeEstoque(somaTotal.toString());
  };

  const handleAtualizarCampoOpcao = (
    id: string,
    campo: 'estoque' | 'precoVarejo' | 'sku' | 'barcode',
    valor: string
  ) => {
    const valorTratado =
      campo === 'barcode'
        ? valor.replace(/[\r\n]+/g, '')
        : campo === 'sku'
        ? valor.replace(/[\r\n]+/g, '').toUpperCase()
        : valor;

    if (campo === 'sku') {
      if (valorTratado.trim()) {
        skusVariacoesManuaisRef.current.add(id);
      } else {
        skusVariacoesManuaisRef.current.delete(id);
      }
    }

    const novasOpcoes = opcoesVariacao.map(o => o.id === id ? { ...o, [campo]: valorTratado } : o);
    setOpcoesVariacao(novasOpcoes);
    if (campo === 'estoque') {
      const somaTotal = novasOpcoes.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
      setQuantidadeEstoque(somaTotal.toString());
    }
  };

  const handleConfirmarEanVariacao = (id: string, idx: number, valorBruto: string, avancarFoco: boolean) => {
    const limpo = valorBruto.trim();
    const atualizadas = opcoesVariacao.map((o) => (o.id === id ? { ...o, barcode: limpo } : o));
    setOpcoesVariacao(atualizadas);

    if (limpo) {
      const duplicadoEmOutra = atualizadas.some(
        (o) => o.id !== id && (o.barcode || '').trim() === limpo
      );
      if (duplicadoEmOutra) {
        mostrarAviso(`O código de barras "${limpo}" já foi bipado em outra variação deste produto.`);
      }
    }

    if (avancarFoco) {
      const proximoInput = eanVariacoesInputRefs.current[idx + 1];
      if (proximoInput) {
        proximoInput.focus();
        proximoInput.select();
      } else {
        eanVariacoesInputRefs.current[idx]?.blur();
      }
    }
  };

  const sincronizarMatriz2Niveis = (chips1: string[], chips2: string[]) => {
    if (chips1.length === 0 || chips2.length === 0) {
      setOpcoesVariacao([]);
      setQuantidadeEstoque('0');
      return;
    }

    const fotosPorCor = new Map<string, string[]>();
    for (const [chaveCor, imgs] of Object.entries(fotosPorNivel2)) {
      if (chaveCor && Array.isArray(imgs) && imgs.length > 0) {
        fotosPorCor.set(chaveCor, imgs);
      }
    }
    for (const opc of opcoesVariacao) {
      const chaveCor = normalizarChaveVariacao(opc.valor2 || '');
      const imgs = Array.isArray(opc.imagensUrls) && opc.imagensUrls.length > 0
        ? opc.imagensUrls
        : opc.imagemUrl
        ? [opc.imagemUrl]
        : [];
      if (chaveCor && imgs.length > 0 && !fotosPorCor.has(chaveCor)) {
        fotosPorCor.set(chaveCor, imgs);
      }
    }

    const matriz = gerarMatrizCartesiana(
      chips1,
      chips2,
      opcoesVariacao,
      (item) => gerarChaveCombinacao(item.nome, item.valor2 || ''),
      (existente, v1, v2, combinacaoNome) => ({
        ...existente,
        nome: v1,
        valor2: v2,
        combinacaoNome
      }),
      (v1, v2, combinacaoNome, idx) => {
        const imgsHerdadas = fotosPorCor.get(normalizarChaveVariacao(v2)) || [];
        return {
          id: `tmp_${Date.now()}_${idx}`,
          nome: v1,
          valor2: v2,
          combinacaoNome,
          estoque: '0',
          precoVarejo: precoVendaVarejo || '0.00',
          precoAtacado: precoVendaAtacado || '',
          sku: '',
          barcode: '',
          imagemUrl: imgsHerdadas[0] || '',
          imagensUrls: imgsHerdadas
        };
      }
    );

    const matrizComSku = aplicarSkusSugeridosNaLista(codigoInterno, matriz);
    setOpcoesVariacao(matrizComSku);
    const somaTotal = matrizComSku.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
    setQuantidadeEstoque(somaTotal.toString());
  };

  const handleAtualizarFotosOpcao = (id: string, novasUrls: string[]) => {
    const imgsLimpas = Array.from(new Set(novasUrls.map((u) => u.trim()).filter(Boolean))).slice(0, 5);
    const capa = imgsLimpas[0] || '';
    const alvo = opcoesVariacao.find(o => o.id === id);
    const chaveCor = temSegundoNivelVariacao && alvo?.valor2
      ? normalizarChaveVariacao(alvo.valor2)
      : '';

    if (chaveCor) {
      setFotosPorNivel2(prev => ({ ...prev, [chaveCor]: imgsLimpas }));
    }

    setOpcoesVariacao(prev => prev.map(o => {
      if (chaveCor) {
        if (normalizarChaveVariacao(o.valor2 || '') === chaveCor) {
          return { ...o, imagemUrl: capa, imagensUrls: imgsLimpas };
        }
        return o;
      }
      return o.id === id ? { ...o, imagemUrl: capa, imagensUrls: imgsLimpas } : o;
    }));
  };

  const handleAtualizarFotosPorNivel2 = (chipNivel2: string, novasUrls: string[]) => {
    const imgsLimpas = Array.from(new Set(novasUrls.map((u) => u.trim()).filter(Boolean))).slice(0, 5);
    const capa = imgsLimpas[0] || '';
    const chaveCor = normalizarChaveVariacao(chipNivel2);
    if (!chaveCor) return;

    setFotosPorNivel2(prev => ({ ...prev, [chaveCor]: imgsLimpas }));
    setOpcoesVariacao(prev =>
      prev.map(o =>
        normalizarChaveVariacao(o.valor2 || '') === chaveCor
          ? { ...o, imagemUrl: capa, imagensUrls: imgsLimpas }
          : o
      )
    );
  };

  const handleAtivarSegundoNivel = () => {
    setTemSegundoNivelVariacao(true);
    setEtapaVariacao(2);
    if (!nomeTipoVariacao.trim()) {
      setNomeTipoVariacao('Tamanho');
    }
    if (!nomeTipoVariacao2.trim()) {
      setNomeTipoVariacao2('Cor');
    }

    const chips1Base = opcoesNivel1Chips.length > 0
      ? opcoesNivel1Chips
      : extrairChipsNivel(opcoesVariacao.map(o => o.nome));
    const chips2Base = opcoesNivel2Chips.length > 0
      ? opcoesNivel2Chips
      : extrairChipsNivel(opcoesVariacao.map(o => o.valor2));

    setOpcoesNivel1Chips(chips1Base);
    setOpcoesNivel2Chips(chips2Base);

    if (chips1Base.length > 0 && chips2Base.length > 0) {
      sincronizarMatriz2Niveis(chips1Base, chips2Base);
    }
  };

  const handleRemoverSegundoNivel = () => {
    setTemSegundoNivelVariacao(false);
    setNomeTipoVariacao2('');
    setOpcoesNivel2Chips([]);
    setFotosPorNivel2({});
    setNovoChipNivel2('');

    const mapaUnico = new Map<string, typeof opcoesVariacao[number]>();
    for (const opc of opcoesVariacao) {
      const v1 = (opc.nome || '').trim();
      if (!v1) continue;
      const chave = normalizarChaveVariacao(v1);
      const existente = mapaUnico.get(chave);
      if (!existente) {
        mapaUnico.set(chave, {
          ...opc,
          nome: v1,
          valor2: '',
          combinacaoNome: v1
        });
      } else {
        const estoqueSomado = (Number(existente.estoque) || 0) + (Number(opc.estoque) || 0);
        mapaUnico.set(chave, {
          ...existente,
          estoque: String(estoqueSomado)
        });
      }
    }

    const colapsado = Array.from(mapaUnico.values());
    setOpcoesVariacao(colapsado);
    const somaTotal = colapsado.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
    setQuantidadeEstoque(somaTotal.toString());
  };

  const handleAdicionarChipsNivel = (nivel: 1 | 2) => {
    const texto = nivel === 1 ? novoChipNivel1 : novoChipNivel2;
    const novos = parsearEntradaChips(texto);
    if (novos.length === 0) {
      mostrarAviso(`Digite ao menos uma opção para o Nível ${nivel} (ex: separe por vírgula).`);
      return;
    }

    const atuais = nivel === 1 ? opcoesNivel1Chips : opcoesNivel2Chips;
    const atualizados = sortSizes(extrairChipsNivel([...atuais, ...novos]));

    if (nivel === 1) {
      setOpcoesNivel1Chips(atualizados);
      setNovoChipNivel1('');
      if (atualizados.length > 0 && opcoesNivel2Chips.length > 0) {
        sincronizarMatriz2Niveis(atualizados, opcoesNivel2Chips);
      }
    } else {
      setOpcoesNivel2Chips(atualizados);
      setNovoChipNivel2('');
      if (opcoesNivel1Chips.length > 0 && atualizados.length > 0) {
        sincronizarMatriz2Niveis(opcoesNivel1Chips, atualizados);
      }
    }
  };

  const handleRemoverChipNivel = (nivel: 1 | 2, chip: string) => {
    const chaveAlvo = normalizarChaveVariacao(chip);
    if (nivel === 1) {
      const atualizados = opcoesNivel1Chips.filter(c => normalizarChaveVariacao(c) !== chaveAlvo);
      setOpcoesNivel1Chips(atualizados);
      sincronizarMatriz2Niveis(atualizados, opcoesNivel2Chips);
    } else {
      const atualizados = opcoesNivel2Chips.filter(c => normalizarChaveVariacao(c) !== chaveAlvo);
      setOpcoesNivel2Chips(atualizados);
      setFotosPorNivel2(prev => {
        if (!Object.prototype.hasOwnProperty.call(prev, chaveAlvo)) return prev;
        const proximo = { ...prev };
        delete proximo[chaveAlvo];
        return proximo;
      });
      sincronizarMatriz2Niveis(opcoesNivel1Chips, atualizados);
    }
  };

  const executarSalvamentoProduto = async (
    ignorarDuplicidade = false,
    opcoes?: {
      ignorarDivergenciaPrecoCombo?: boolean;
      precoVendaOverride?: number;
      precoCustoOverride?: number;
    }
  ) => {
    if (!loja?.id || !nome.trim()) {
      mostrarAviso('Preencha o nome do produto.');
      return;
    }

    if (ehCombo && itensCombo.length === 0) {
      mostrarAviso(
        tipoItem === 'servico'
          ? 'Adicione pelo menos 1 serviço cadastrado para formar este Combo de Serviços.'
          : 'Adicione pelo menos 1 produto para formar este Kit / Combo.'
      );
      return;
    }

    const precoVendaEfetivo =
      opcoes?.precoVendaOverride !== undefined
        ? Number(opcoes.precoVendaOverride)
        : parseFloat(String(precoVendaVarejo || '0').replace(',', '.')) || 0;
    const precoCustoEfetivo =
      opcoes?.precoCustoOverride !== undefined
        ? Number(opcoes.precoCustoOverride)
        : parseFloat(String(precoCusto || '0').replace(',', '.')) || 0;

    if (
      ehCombo &&
      itensCombo.length > 0 &&
      totaisReferenciaCombo.precoAvulsoTotal > 0 &&
      !opcoes?.ignorarDivergenciaPrecoCombo
    ) {
      const diferencaAbsoluta = Math.abs(precoVendaEfetivo - totaisReferenciaCombo.precoAvulsoTotal);
      const percentualDiferenca = (diferencaAbsoluta / totaisReferenciaCombo.precoAvulsoTotal) * 100;
      if (precoVendaEfetivo <= 0 || percentualDiferenca >= 20) {
        setModalDivergenciaPrecoComboAberto(true);
        return;
      }
    }

    if (precoVendaEfetivo <= 0) {
      mostrarAviso('Preencha o nome do produto e o preço de venda de varejo.');
      return;
    }

    if (!ehEdicao && !ignorarDuplicidade) {
      const chaveAtual = `${normalizarTextoProduto(nome)}::${codigoBarras.trim()}`;
      if (duplicidadeConfirmadaChaveRef.current !== chaveAtual) {
        const resDup = buscarProdutoDuplicado(produtosDaLoja, {
          nome,
          codigoBarras
        });
        if (resDup.encontrado && resDup.produto && resDup.motivo) {
          setDuplicadoModal({
            produto: resDup.produto,
            motivo: resDup.motivo,
            origem: 'salvar',
            fotoCapturada: fotoPrincipal || fotosUrls[0]
          });
          return;
        }
      }
    }

    // Validação de estoque com variações
    if (tipoItem !== 'servico' && temVariacoes && opcoesVariacao.length > 0) {
      const somaEstoqueVariacoes = opcoesVariacao.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0);
      const estoqueInformado = Number(quantidadeEstoque) || 0;

      if (somaEstoqueVariacoes !== estoqueInformado) {
        setQuantidadeEstoque(String(somaEstoqueVariacoes));
      }
    }

    try {
      setSalvando(true);

      const todasFotos = promoverFotoParaCapa(fotosUrls, fotoPrincipal).slice(0, 7);
      const precisaEspelhar = todasFotos.some((u) => ehUrlExternaParaEspelhar(u));

      // Garante que apenas URLs externas novas sejam espelhadas, com timeout curto (3s)
      const fotosEspelhadas = precisaEspelhar
        ? await espelharListaImagensProduto(todasFotos, loja.id, id, 3000)
        : todasFotos;
      if (precisaEspelhar) {
        setFotosUrls(fotosEspelhadas);
        setFotoPrincipal(fotosEspelhadas[0] || '');
      }

      const estoqueFinal = temVariacoes && opcoesVariacao.length > 0
        ? opcoesVariacao.reduce((acc, v) => acc + (Number(v.estoque) || 0), 0)
        : Number(quantidadeEstoque) || 0;

      const novoProduto = {
        loja_id: loja.id,
        nome,
        codigo_interno: codigoInterno || null,
        codigo_barras: tipoItem === 'servico' ? null : (codigoBarras || null),
        categoria_id: categoriaId || null,
        subcategoria_id: subcategoriaId || null,
        sub_subcategoria_id: subSubcategoriaId || null,
        fornecedor_id: tipoItem === 'servico' ? null : (fornecedorId || null),
        descricao,
        tipo_unidade: tipoItem === 'servico' ? 'un' : normalizarSiglaUnidade(tipoUnidade, 'lower').trim().slice(0, 10),
        unidade_medida: tipoItem === 'servico' ? 'UN' : normalizarSiglaUnidade(tipoUnidade, 'upper').trim().slice(0, 10),
        venda_por_peso: tipoItem === 'servico' ? false : vendaPorPeso,
        permite_fracionado: tipoItem === 'servico' ? false : vendaPorPeso,
        codigo_balanca: tipoItem === 'servico' ? null : (codigoBalanca ? parseInt(codigoBalanca, 10) : null),
        tipo_item: tipoItem,
        fotos_urls: fotosEspelhadas.slice(0, 7),
        preco_custo: precoCustoEfetivo,
        preco_venda_varejo: precoVendaEfetivo,
        preco_venda_atacado: (tipoItem === 'servico' || !atacadoLojaAtivo) ? null : (precoVendaAtacado ? Number(precoVendaAtacado) : null),
        tipo_minimo_atacado: (tipoItem === 'servico' || !atacadoLojaAtivo) ? null : ((regrasPrecificacao.tipoMinimoAtacado === 'minimo_sku' && atacadoMinimoAtivo && Number(qtdMinimaAtacado) > 0) ? 'minimo_sku' : tipoMinimoAtacado),
        qtd_minima_atacado: (tipoItem === 'servico' || !atacadoLojaAtivo) ? 0 : ((regrasPrecificacao.tipoMinimoAtacado === 'minimo_sku' && atacadoMinimoAtivo && Number(qtdMinimaAtacado) > 0) ? Number(qtdMinimaAtacado) : 0),
        valor_minimo_atacado: (tipoItem === 'servico' || !atacadoLojaAtivo) ? null : (tipoMinimoAtacado === 'valor' && regrasPrecificacao.tipoMinimoAtacado !== 'minimo_sku' ? (Number(valorMinimoAtacado) || 0) : null),
        preco_venda_autoatacado: (tipoItem === 'servico' || !distribuidorLojaAtivo) ? null : (precoVendaAutoatacado ? Number(precoVendaAutoatacado) : null),
        tipo_minimo_autoatacado: (tipoItem === 'servico' || !distribuidorLojaAtivo) ? null : ((regrasPrecificacao.tipoMinimoAutoatacado === 'minimo_sku' && distribuidorMinimoAtivo && Number(qtdMinimaAutoatacado) > 0) ? 'minimo_sku' : tipoMinimoAutoatacado),
        qtd_minima_autoatacado: (tipoItem === 'servico' || !distribuidorLojaAtivo) ? 0 : ((regrasPrecificacao.tipoMinimoAutoatacado === 'minimo_sku' && distribuidorMinimoAtivo && Number(qtdMinimaAutoatacado) > 0) ? Number(qtdMinimaAutoatacado) : 0),
        valor_minimo_autoatacado: (tipoItem === 'servico' || !distribuidorLojaAtivo) ? null : (tipoMinimoAutoatacado === 'valor' && regrasPrecificacao.tipoMinimoAutoatacado !== 'minimo_sku' ? (Number(valorMinimoAutoatacado) || 0) : null),
        preco_promocional: (promocaoAtiva && precoPromocional) ? Number(precoPromocional) : null,
        promocao_ativa: Boolean(promocaoAtiva && precoPromocional && Number(precoPromocional) > 0),
        quantidade_estoque: tipoItem === 'servico' ? 0 : estoqueFinal,
        estoque_minimo_alerta: tipoItem === 'servico' ? 0 : (Number(estoqueMinimoAlerta) || 0),
        tem_variacoes: (tipoItem === 'servico' || ehCombo) ? false : (temVariacoes && opcoesVariacao.length > 0),
        rotulo_variacao_1: (tipoItem === 'servico' || ehCombo) ? null : (temVariacoes ? nomeTipoVariacao.trim() || 'Opção' : null),
        rotulo_variacao_2: (tipoItem === 'servico' || ehCombo)
          ? null
          : (temVariacoes && temSegundoNivelVariacao
              ? (nomeTipoVariacao2.trim() || (opcoesVariacao.some(v => (v.valor2 || '').trim()) ? 'Atributo 2' : null))
              : null),
        eh_combo: ehCombo,
        exclusivo_combo: Boolean(exclusivoCombo),
        data_validade: dataValidade || null,
        exibir_catalogo: exibirCatalogo,
        destaque: destaque,
        ativo: ativo,
        peso_kg: pesoKg.trim() ? Number(pesoKg.replace(',', '.')) : null,
        altura_cm: alturaCm.trim() ? Number(alturaCm.replace(',', '.')) : null,
        largura_cm: larguraCm.trim() ? Number(larguraCm.replace(',', '.')) : null,
        comprimento_cm: comprimentoCm.trim() ? Number(comprimentoCm.replace(',', '.')) : null,
        ncm: tipoItem === 'servico' ? null : (dadosFiscais.ncm.trim() || null),
        cest: tipoItem === 'servico' ? null : (dadosFiscais.cest.trim() || null),
        origem_mercadoria: Number(dadosFiscais.origem_mercadoria ?? 0),
        cfop_padrao: dadosFiscais.cfop_padrao.trim() || '5102',
        csosn_padrao: dadosFiscais.csosn_padrao.trim() || '102',
        unidade_tributavel: dadosFiscais.unidade_tributavel.trim() || 'UN',
        requer_agendamento: tipoItem === 'servico' ? (ehCombo ? true : requerAgendamento) : false,
        modo_atendimento: tipoItem === 'servico' && ehCombo ? 'equipe' : 'individual',
        permite_escalonamento_gerencia: tipoItem === 'servico' && ehCombo ? permiteEscalonamentoGerencia : true,
        duracao_estimada_minutos: tipoItem === 'servico' ? duracaoEstimadaMinutos : 30,
        dias_antecedencia_padrao:
          tipoItem === 'servico' && requerAgendamento && !ehCombo
            ? Math.max(0, Math.round(Number(diasAntecedenciaPadrao) || 0))
            : 0,
        requer_data_evento: tipoItem === 'servico' && (requerAgendamento || ehCombo) ? Boolean(requerDataEvento) : false,
        local_prestacao_servico: tipoItem === 'servico' ? localPrestacaoServico : 'loja',
        taxa_deslocamento_domicilio: (tipoItem === 'servico' && (localPrestacaoServico === 'externo' || localPrestacaoServico === 'ambos'))
          ? (modoTaxaDomicilio === 'especifico'
              ? (typeof taxaDeslocamentoEspecifica === 'number'
                  ? taxaDeslocamentoEspecifica
                  : (parseFloat(String(taxaDeslocamentoEspecifica).replace(',', '.')) || 0))
              : (modoTaxaDomicilio === 'gratis' ? 0 : null))
          : null,
        abater_taxa_domicilio_ao_fechar: (tipoItem === 'servico' && (localPrestacaoServico === 'externo' || localPrestacaoServico === 'ambos'))
          ? (modoTaxaDomicilio === 'especifico'
              ? Boolean(abaterTaxaDomicilioAoFecharServico)
              : (modoTaxaDomicilio === 'gratis' ? false : null))
          : null
      };

      let produtoIdSalvo: string | undefined = id;

      if (ehEdicao) {
        let { error: erroUpdate } = await supabase
          .from('produtos')
          .update(novoProduto)
          .eq('id', id)
          .eq('loja_id', loja.id);

        // Fallback caso colunas de dimensões, subcategoria_id, sub_subcategoria_id ou tipo_item ainda não existam no schema do banco
        if (erroUpdate && (
          erroUpdate.message?.includes('subcategoria_id') ||
          erroUpdate.message?.includes('sub_subcategoria_id') ||
          erroUpdate.message?.includes('tipo_item') || 
          erroUpdate.message?.includes('peso_kg') || 
          erroUpdate.message?.includes('altura_cm') ||
          erroUpdate.message?.includes('taxa_deslocamento_domicilio') ||
          erroUpdate.message?.includes('modo_atendimento') ||
          erroUpdate.message?.includes('permite_escalonamento_gerencia') ||
          erroUpdate.message?.includes('exclusivo_combo') ||
          erroUpdate.message?.includes('dias_antecedencia_padrao') ||
          erroUpdate.message?.includes('requer_data_evento') ||
          (erroUpdate as any).details?.includes('peso_kg')
        )) {
          console.warn('Colunas novas ausentes no schema de produtos. Tentando atualizar com payload base...');
          const { subcategoria_id, sub_subcategoria_id, tipo_item, peso_kg, altura_cm, largura_cm, comprimento_cm, taxa_deslocamento_domicilio, abater_taxa_domicilio_ao_fechar, modo_atendimento, permite_escalonamento_gerencia, exclusivo_combo, dias_antecedencia_padrao, requer_data_evento, ...dadosSemNovasColunas } = novoProduto;
          const retry = await supabase
            .from('produtos')
            .update(dadosSemNovasColunas)
            .eq('id', id)
            .eq('loja_id', loja.id);
          erroUpdate = retry.error;
        }

        if (erroUpdate) throw erroUpdate;
        if (id) {
          salvarVinculoSubcategoriaProdutoLocal(loja.id, id, subcategoriaId || null);
          salvarVinculoSubSubcategoriaProdutoLocal(loja.id, id, subSubcategoriaId || null);
        }
      } else {
        let { data: prodCriado, error: erroProd } = await supabase
          .from('produtos')
          .insert([novoProduto])
          .select()
          .single();

        // Fallback caso colunas de dimensões, subcategoria_id, sub_subcategoria_id ou tipo_item ainda não existam no schema do banco
        if (erroProd && (
          erroProd.message?.includes('subcategoria_id') ||
          erroProd.message?.includes('sub_subcategoria_id') ||
          erroProd.message?.includes('tipo_item') || 
          erroProd.message?.includes('peso_kg') || 
          erroProd.message?.includes('altura_cm') ||
          erroProd.message?.includes('taxa_deslocamento_domicilio') ||
          erroProd.message?.includes('modo_atendimento') ||
          erroProd.message?.includes('permite_escalonamento_gerencia') ||
          erroProd.message?.includes('exclusivo_combo') ||
          erroProd.message?.includes('dias_antecedencia_padrao') ||
          erroProd.message?.includes('requer_data_evento') ||
          (erroProd as any).details?.includes('peso_kg')
        )) {
          console.warn('Colunas novas ausentes no schema de produtos. Tentando cadastrar com payload base...');
          const { subcategoria_id, sub_subcategoria_id, tipo_item, peso_kg, altura_cm, largura_cm, comprimento_cm, taxa_deslocamento_domicilio, abater_taxa_domicilio_ao_fechar, modo_atendimento, permite_escalonamento_gerencia, exclusivo_combo, dias_antecedencia_padrao, requer_data_evento, ...dadosSemNovasColunas } = novoProduto;
          const retry = await supabase
            .from('produtos')
            .insert([dadosSemNovasColunas])
            .select()
            .single();
          prodCriado = retry.data;
          erroProd = retry.error;
        }

        if (erroProd && !prodCriado) throw erroProd;
        if (erroProd || !prodCriado) throw erroProd;
        produtoIdSalvo = prodCriado.id;
        salvarVinculoSubcategoriaProdutoLocal(loja.id, prodCriado.id, subcategoriaId || null);
        salvarVinculoSubSubcategoriaProdutoLocal(loja.id, prodCriado.id, subSubcategoriaId || null);
      }

      // Persistência relacional em paralelo (variações, composição de combo e profissionais)
      if (produtoIdSalvo) {
        const tarefasRelacionais: Array<Promise<{ erroTitulo?: string; erroMsg?: string }>> = [];

        if (tipoItem !== 'servico' && (ehEdicao || (temVariacoes && opcoesVariacao.length > 0))) {
          const variacoesDelta = opcoesVariacao.map(v => {
            const v1 = (v.nome || '').trim() || 'Padrão';
            const v2 = temSegundoNivelVariacao ? ((v.valor2 || '').trim() || null) : null;
            const combNome = v2 ? gerarCombinacaoNome(v1, v2) : v1;
            const imgs = Array.isArray(v.imagensUrls) && v.imagensUrls.length > 0
              ? v.imagensUrls.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 5)
              : v.imagemUrl
              ? [String(v.imagemUrl).trim()]
              : [];
            return {
              id: v.id || null,
              valor_variacao_1: v1,
              valor_variacao_2: v2,
              combinacao_nome: combNome,
              sku: (v.sku || '').trim() || null,
              codigo_barras: (v.barcode || '').trim() || null,
              imagem_url: imgs[0] || null,
              imagens_urls: imgs,
              preco_venda_varejo: Number(v.precoVarejo) || precoVendaEfetivo,
              preco_venda_atacado: atacadoLojaAtivo && v.precoAtacado ? Number(v.precoAtacado) : null,
              quantidade_estoque: Number(v.estoque) || 0,
              estoque_minimo_alerta: Number(estoqueMinimoAlerta) || 0,
              ativo: true
            };
          });
          tarefasRelacionais.push(
            ProdutoService.sincronizarVariacoesDelta(
              loja.id,
              produtoIdSalvo,
              variacoesDelta,
              Boolean(temVariacoes && opcoesVariacao.length > 0)
            ).then(() => ({}))
          );
        }

        if (ehEdicao || ehCombo) {
          tarefasRelacionais.push(
            comboService
              .salvarComposicaoCombo({
                lojaId: loja.id,
                produtoComboId: produtoIdSalvo,
                tipoItem,
                itens: itensCombo,
                ativoCombo: ehCombo,
                ehNovoRegistro: !ehEdicao
              })
              .then(() => ({}))
              .catch((errCombo: unknown) => {
                const msgCombo = errCombo instanceof Error ? errCombo.message : 'Erro desconhecido ao salvar Kit/Combo.';
                logger.error('ProdutoCadastro', 'salvarProduto:itens_combo', errCombo, {
                  loja_id: loja.id
                });
                return {
                  erroTitulo: 'Erro ao salvar composição',
                  erroMsg: `O item foi salvo, mas ocorreu um erro ao gravar a composição do Kit/Combo: ${msgCombo}`
                };
              })
          );
        }

        if (tipoItem === 'servico' && !ehCombo) {
          tarefasRelacionais.push(
            agendamentoService
              .salvarProfissionaisDoServico(loja.id, produtoIdSalvo, profissionaisHabilitadosIds)
              .then(() => ({}))
              .catch((errProf: unknown) => {
                const msgProf = errProf instanceof Error ? errProf.message : 'Erro desconhecido ao vincular profissionais.';
                logger.error('ProdutoCadastro', 'salvarProduto:servico_profissionais', errProf, {
                  loja_id: loja.id
                });
                return {
                  erroTitulo: 'Erro ao vincular profissionais',
                  erroMsg: `O serviço foi salvo, mas ocorreu um erro ao gravar os profissionais habilitados: ${msgProf}`
                };
              })
          );
        }

        if (tarefasRelacionais.length > 0) {
          const resultadosRelacionais = await Promise.all(tarefasRelacionais);
          const falhaRelacional = resultadosRelacionais.find((r) => r.erroMsg);
          if (falhaRelacional?.erroMsg) {
            mostrarErro(falhaRelacional.erroMsg, falhaRelacional.erroTitulo || 'Erro ao salvar vínculos');
            return;
          }
        }
      }

      setSalvando(false);
      revogarPreviewUrls();
      if (!retornoCombo) {
        sessionStorage.removeItem(CHAVE_RASCUNHO);
        sessionStorage.removeItem('hubi_origem_cadastro_produto');
      } else if (produtoIdSalvo) {
        const novosDiasAnt =
          tipoItem === 'servico' ? Math.max(0, Math.round(Number(diasAntecedenciaPadrao) || 0)) : 0;
        if (CHAVE_RASCUNHO_COMBO) {
          try {
            const rawDraft = sessionStorage.getItem(CHAVE_RASCUNHO_COMBO);
            if (rawDraft) {
              const parsedDraft = JSON.parse(rawDraft);
              parsedDraft.itemEditadoId = produtoIdSalvo;
              if (tipoItem === 'servico' && Array.isArray(parsedDraft.itensCombo)) {
                parsedDraft.itensCombo = parsedDraft.itensCombo.map((ic: ItemComboInput) =>
                  ic.produto_filho_id === produtoIdSalvo
                    ? {
                        ...ic,
                        dias_antecedencia: novosDiasAnt,
                        ...(Number(ic.dias_antecedencia || 0) !== novosDiasAnt ? { offset_minutos: 0 } : {})
                      }
                    : ic
                );
              }
              sessionStorage.setItem(CHAVE_RASCUNHO_COMBO, JSON.stringify(parsedDraft));
            }
          } catch {}
        }

        const matchComboEdit = retornoCombo.match(/^\/products\/edit\/([^/?#]+)/);
        if (matchComboEdit?.[1] && tipoItem === 'servico') {
          try {
            await comboService.atualizarDiasAntecedenciaItemCombo(
              loja.id,
              matchComboEdit[1],
              produtoIdSalvo,
              novosDiasAnt
            );
          } catch {}
        }
      }
      setSnapshotInicial(snapshotAtual);
      setTemAlteracoesNaoSalvas(false);
      mostrarSucesso(
        tipoItem === 'servico'
          ? (ehEdicao ? 'Serviço atualizado com sucesso!' : 'Serviço cadastrado com sucesso!')
          : (ehEdicao ? 'Produto atualizado com sucesso!' : 'Produto cadastrado com sucesso!')
      );
      voltarParaOrigem();
    } catch (err: unknown) {
      const mensagemErro = formatarErroSalvamentoProduto(err);
      logger.error('ProdutoCadastro', 'salvarProduto', err, {
        loja_id: loja?.id ?? null
      });
      mostrarErro(`Erro ao salvar ${tipoItem === 'servico' ? 'serviço' : 'produto'}: ${mensagemErro}`);
    } finally {
      setSalvando(false);
    }
  };

  const salvarProduto = (e: React.FormEvent) => {
    e.preventDefault();
    void executarSalvamentoProduto(false);
  };

  if (carregandoProduto) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-slate-950 text-slate-400 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
        <p className="text-sm">Carregando dados do produto...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-slate-100 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 p-0 sm:px-6 lg:px-8 sm:pb-6 lg:pb-8 sm:pt-0 font-sans">
      {/* Header Superior Mobile Unificado */}
      <div className="block sm:hidden shrink-0 sticky top-0 z-30 bg-slate-100 dark:bg-[#0B0F17]">
        <MobileHeader
          titulo={ehEdicao ? 'Editar Produto / Serviço' : 'Cadastrar Produto / Serviço'}
          subtitulo="Preencha as informações abaixo ou tire uma foto para preenchimento automático por IA"
          fallbackVoltar={retornoCombo || '/products'}
          onVoltar={handleVoltarParaProdutos}
          acoesDireita={
            <button
              type="submit"
              form="form-produto-cadastro"
              disabled={!isDirty || salvando}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs border transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                isDirty && !salvando
                  ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>{ehEdicao ? 'Salvar Alterações' : (tipoItem === 'servico' ? 'Salvar Serviço' : 'Salvar Produto')}</span>
                </>
              )}
            </button>
          }
        />
      </div>

      {/* Header Superior Desktop Fixo (Sticky, 100% opaco, encostado no header do AppLayout) */}
      <div className="hidden sm:block shrink-0 sticky top-0 z-30 sm:-mx-6 lg:-mx-8 sm:px-6 lg:px-8 bg-slate-100 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="max-w-4xl mx-auto w-full py-2 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleVoltarParaProdutos}
              className="p-1.5 rounded-xl bg-white dark:bg-[#000000] border border-slate-200 dark:border-[#1E293B] text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white transition cursor-pointer shrink-0"
              title={retornoCombo ? 'Voltar para o Kit / Combo' : 'Voltar para Produtos'}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100 leading-tight truncate">
                {ehEdicao ? 'Editar Produto / Serviço' : 'Cadastrar Produto / Serviço'}
              </h1>
              <p className="text-xs leading-snug text-black dark:text-slate-300 mt-0.5 truncate">
                Preencha as informações abaixo ou tire uma foto para preenchimento automático por IA
              </p>
            </div>
          </div>

          <button
            type="submit"
            form="form-produto-cadastro"
            disabled={!isDirty || salvando}
            className={`px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-2 border transition whitespace-nowrap shrink-0 ${
              isDirty && !salvando
                ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
            }`}
          >
            {salvando ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{ehEdicao ? 'Salvar Alterações' : (tipoItem === 'servico' ? 'Salvar Serviço' : 'Salvar Produto')}</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto w-full space-y-6 p-3 sm:px-0 sm:pb-0 sm:pt-4">

        {/* Banner Informativo de Edição Rápida de Item de Kit / Combo */}
        {retornoCombo && (
          <div className="p-3.5 rounded-2xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-black dark:text-emerald-100 flex items-center justify-between gap-3 text-sm shadow-2xs animate-in fade-in flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <Pencil className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>
                Editando item de um Kit / Combo. Ao salvar, voltar ou pressionar <strong>ESC</strong>, você retornará automaticamente para o combo.
              </span>
            </div>
            <button
              type="button"
              onClick={handleVoltarParaProdutos}
              className="px-3 py-1 rounded-xl bg-white hover:bg-slate-100 text-black border border-slate-300 text-xs font-bold cursor-pointer shrink-0 transition"
            >
              Voltar ao Combo
            </button>
          </div>
        )}

        {/* Banner Informativo de Clonagem Rápida */}
        {!ehEdicao && nomeOrigemClone && (
          <div className="p-3.5 rounded-2xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-black dark:text-emerald-100 flex items-center gap-2.5 text-sm shadow-2xs animate-in fade-in">
            <Copy className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              Clonando dados de: <strong>{nomeOrigemClone}</strong>. Ajuste o nome e salve para criar o novo item.
            </span>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SEÇÃO 1: FOTOS DO PRODUTO & AÇÕES INTELIGENTES                           */}
        {/* ========================================================================= */}
        <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-4 shadow-sm relative overflow-hidden">
          {/* Mensagem de Sucesso da IA */}
          {sucessoIAMsg && (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 rounded-xl flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{sucessoIAMsg}</span>
            </div>
          )}

          {/* Confirmação opcional antes de sobrescrever preço já definido manualmente */}
          {sugestaoPrecoIAPendente && (
            <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-500/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs animate-in fade-in">
              <div className="space-y-0.5">
                <span className="font-bold text-black dark:text-amber-200 block">
                  Preço atual mantido: R$ {sugestaoPrecoIAPendente.precoAtual.toFixed(2)}
                </span>
                <span className="text-slate-700 dark:text-slate-300 block">
                  A IA encontrou média de mercado de <b>R$ {sugestaoPrecoIAPendente.precoVenda.toFixed(2)}</b>
                  {sugestaoPrecoIAPendente.precoCusto > 0
                    ? ` (custo estimado: R$ ${sugestaoPrecoIAPendente.precoCusto.toFixed(2)}).`
                    : '.'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handlePrecoVarejoChange(sugestaoPrecoIAPendente.precoVenda.toFixed(2));
                    if (sugestaoPrecoIAPendente.precoCusto > 0) {
                      setPrecoCusto(sugestaoPrecoIAPendente.precoCusto.toFixed(2));
                    }
                    setSugestaoPrecoIAPendente(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-extrabold transition cursor-pointer"
                >
                  Aplicar Preço Sugerido
                </button>
                <button
                  type="button"
                  onClick={() => setSugestaoPrecoIAPendente(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 font-bold transition cursor-pointer"
                >
                  Manter Atual
                </button>
              </div>
            </div>
          )}

          {/* Input invisível para Galeria (Múltiplas Fotos, sem capture para evitar OOM no Android) */}
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) handleProcessarArquivosImagens(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Grid: Coluna Foto (Capa) + Coluna de Ações Verticais e Miniaturas */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            {/* Foto Principal / Preview */}
            <div className="md:col-span-5 flex flex-col items-center justify-center">
              {fazendoUploadFoto ? (
                <div className="w-full aspect-square max-w-[280px] rounded-2xl border-2 border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/40 flex flex-col items-center justify-center p-6 text-center space-y-3 animate-pulse">
                  <Loader2 className="w-10 h-10 text-emerald-500 animate-spin" />
                  <div>
                    <span className="font-bold text-sm text-emerald-800 dark:text-emerald-200 block">
                      {uploadStatusMsg || 'Comprimindo & Enviando...'}
                    </span>
                    <span className="text-sm leading-relaxed text-black dark:text-slate-300 block mt-0.5">
                      Salvando foto otimizada na nuvem
                    </span>
                  </div>
                </div>
              ) : (fotosUrls[0] || fotoPrincipal) ? (
                <div className="relative w-full aspect-square max-w-[280px] rounded-2xl overflow-hidden border-2 border-slate-200 dark:border-[#1E293B] bg-slate-100/80 dark:bg-white/5 shadow-sm group">
                  {/* 🔴 [ALTERAÇÃO] Pré-visualização principal inteira sem corte (object-contain) */}
                  <img
                    src={fotosUrls[0] || fotoPrincipal}
                    alt="Foto do Produto"
                    className="w-full h-full object-contain p-2"
                  />
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition backdrop-blur-xs">
                    {fotosUrls.length < 7 && (
                      <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        className="p-2.5 rounded-xl bg-slate-800 text-emerald-400 hover:bg-slate-700 transition cursor-pointer"
                        title="Adicionar outra foto da galeria"
                      >
                        <Upload className="w-5 h-5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const capaAtual = fotosUrls[0] || fotoPrincipal;
                        const restantes = fotosUrls.filter(f => f !== capaAtual);
                        setFotosUrls(restantes);
                        setFotoPrincipal(restantes[0] || '');
                      }}
                      className="p-2.5 rounded-xl bg-rose-500/20 text-rose-400 hover:bg-rose-500/40 transition cursor-pointer"
                      title="Remover foto"
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => galleryInputRef.current?.click()}
                  className="w-full aspect-square max-w-[280px] rounded-2xl border-2 border-dashed border-slate-300 dark:border-[#1E293B] hover:border-emerald-500 dark:hover:border-emerald-400 bg-slate-50 dark:bg-[#000000] hover:bg-slate-100 dark:hover:bg-[#0D111A] flex flex-col items-center justify-center p-6 text-center space-y-3 cursor-pointer transition group"
                >
                  <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 flex items-center justify-center group-hover:scale-110 transition shadow-sm border border-emerald-200 dark:border-emerald-500/30">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div>
                    <span className="font-bold text-sm text-black dark:text-slate-100 block">
                      Toque para Selecionar Foto
                    </span>
                    <span className="text-sm leading-relaxed text-black dark:text-slate-300 block mt-0.5">
                      JPG, PNG ou WebP até 7 fotos
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Coluna de Ações Verticais e Miniaturas */}
            <div className="md:col-span-7 flex flex-col gap-2.5">
              {/* Botão Câmera (Mobile Only) */}
              <button
                type="button"
                disabled={fotosUrls.length >= 7}
                onClick={() => setModalCameraAoVivoAberto(true)}
                className="w-full h-10 px-3.5 rounded-xl text-xs font-semibold flex md:hidden items-center justify-between gap-2 cursor-pointer bg-white hover:bg-slate-50 dark:bg-[#000000] dark:hover:bg-[#0D111A] border border-slate-300 dark:border-[#1E293B] text-slate-700 dark:text-slate-200 transition-all duration-150 disabled:opacity-40"
              >
                <div className="flex items-center gap-2 truncate">
                  <Camera className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                  <span className="font-bold truncate">Tirar Foto</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono shrink-0">
                  ({fotosUrls.length}/7)
                </span>
              </button>



              {/* 2. Atualizar o Produto com nossa IA (exclusivo para edição) */}
              {ehEdicao && (
                <button
                  type="button"
                  disabled={analisandoIA}
                  onClick={() => handleExecutarPreenchimentoIA('atualizar')}
                  className="w-full h-10 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer bg-white hover:bg-emerald-500/15 dark:bg-[#000000] dark:hover:bg-emerald-500/20 border border-slate-300 hover:border-emerald-500/70 dark:border-[#1E293B] dark:hover:border-emerald-500/70 text-slate-700 hover:text-emerald-950 dark:text-slate-200 dark:hover:text-white transition-all duration-150 select-none disabled:opacity-50 disabled:cursor-not-allowed group"
                  title="Atualizar o produto com nossa inteligência artificial"
                >
                  <div className="flex items-center gap-2 truncate">
                    {analisandoIA ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-500 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <RefreshCw className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                    )}
                    <span className="font-bold truncate">Atualizar o Produto com nossa IA</span>
                  </div>
                </button>
              )}

              {/* 3. Preencher com nossa IA (exclusivo para novo cadastro) */}
              {!ehEdicao && (
                <button
                  type="button"
                  disabled={analisandoIA}
                  onClick={() => handleExecutarPreenchimentoIA('preencher')}
                  className="w-full h-10 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer bg-white hover:bg-emerald-500/15 dark:bg-[#000000] dark:hover:bg-emerald-500/20 border border-slate-300 hover:border-emerald-500/70 dark:border-[#1E293B] dark:hover:border-emerald-500/70 text-slate-700 hover:text-emerald-950 dark:text-slate-200 dark:hover:text-white transition-all duration-150 select-none disabled:opacity-50 disabled:cursor-not-allowed group"
                  title="Preencher com nossa IA (a partir da foto ou nome do produto)"
                >
                  <div className="flex items-center gap-2 truncate">
                    {analisandoIA ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-500 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                    )}
                    <span className="font-bold truncate">Preencher com nossa IA</span>
                  </div>
                  <span className="text-sm text-black dark:text-slate-300 font-normal shrink-0 hidden sm:inline">
                    (a partir da foto ou nome do produto)
                  </span>
                </button>
              )}

              {/* 4. Galeria (Até 7 fotos) */}
              <button
                type="button"
                disabled={fotosUrls.length >= 7}
                onClick={() => galleryInputRef.current?.click()}
                className="w-full h-10 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer bg-white hover:bg-emerald-500/15 dark:bg-[#000000] dark:hover:bg-emerald-500/20 border border-slate-300 hover:border-emerald-500/70 dark:border-[#1E293B] dark:hover:border-emerald-500/70 text-slate-700 hover:text-emerald-950 dark:text-slate-200 dark:hover:text-white transition-all duration-150 select-none disabled:opacity-40 disabled:cursor-not-allowed group"
                title="Escolher fotos do dispositivo"
              >
                <div className="flex items-center gap-2 truncate">
                  <Upload className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                  <span className="font-bold truncate">Galeria (Até 7 fotos)</span>
                </div>
                <span className="text-xs text-black dark:text-slate-300 font-mono shrink-0">
                  ({fotosUrls.length}/7)
                </span>
              </button>

              {/* 5. Pesquisar Fotos na Internet */}
              <button
                type="button"
                disabled={fotosUrls.length >= 7}
                onClick={handleAbrirPesquisaFotos}
                className="w-full h-10 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer bg-white hover:bg-emerald-500/15 dark:bg-[#000000] dark:hover:bg-emerald-500/20 border border-slate-300 hover:border-emerald-500/70 dark:border-[#1E293B] dark:hover:border-emerald-500/70 text-slate-700 hover:text-emerald-950 dark:text-slate-200 dark:hover:text-white transition-all duration-150 select-none disabled:opacity-40 disabled:cursor-not-allowed group"
                title="Pesquisar fotos na internet com boa qualidade"
              >
                <div className="flex items-center gap-2 truncate">
                  <Globe className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                  <span className="font-bold truncate">Pesquisar Fotos na Internet</span>
                </div>
              </button>

              {/* Miniaturas das Fotos Cadastradas e Botão + Foto */}
              {fotosUrls.length > 0 && (
                <div className="pt-2.5 mt-1 border-t border-slate-200 dark:border-[#1E293B] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-black dark:text-slate-200">Fotos Cadastradas ({fotosUrls.length}/7):</span>
                    <span className="text-sm leading-relaxed text-black dark:text-slate-300">Clique para definir a foto principal</span>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {fotosUrls.map((url, i) => {
                      const ehPrincipal = i === 0;
                      return (
                        <div
                          key={`${url}-${i}`}
                          className={`relative aspect-square rounded-xl overflow-hidden bg-slate-100/80 dark:bg-white/5 border transition group ${
                            ehPrincipal ? 'border-emerald-500 ring-2 ring-emerald-500/40' : 'border-slate-200 dark:border-[#1E293B] hover:border-slate-400 dark:hover:border-slate-600'
                          }`}
                        >
                          {/* 🔴 [ALTERAÇÃO] Miniaturas da galeria sem corte (object-contain) */}
                          <img
                            src={url}
                            alt={`Foto ${i + 1}`}
                            onClick={() => handleDefinirFotoCapa(url)}
                            className="w-full h-full object-contain p-1 cursor-pointer"
                          />
                          {ehPrincipal && (
                            <span className="absolute bottom-0 inset-x-0 bg-emerald-600/90 text-white text-[9px] font-bold text-center py-0.5">
                              Capa
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const novas = fotosUrls.filter(f => f !== url);
                              setFotosUrls(novas);
                              setFotoPrincipal(novas[0] || '');
                            }}
                            className="absolute top-1 right-1 p-1 bg-black/70 hover:bg-rose-600 text-slate-300 hover:text-white rounded-md opacity-0 group-hover:opacity-100 transition cursor-pointer"
                            title="Remover foto"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}

                    {/* Slot para adicionar mais foto se < 7 */}
                    {fotosUrls.length < 7 && (
                      <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        className="aspect-square rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-500 dark:border-[#1E293B] dark:hover:border-emerald-400 bg-white hover:bg-emerald-500/15 dark:bg-[#000000] dark:hover:bg-emerald-500/20 flex flex-col items-center justify-center text-slate-500 hover:text-emerald-700 dark:text-slate-300 dark:hover:text-emerald-300 font-medium transition cursor-pointer shadow-xs"
                        title="Adicionar mais foto"
                      >
                        <Plus className="w-4 h-4" />
                        <span className="text-[9px] font-bold mt-0.5">+ Foto</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* FORMULÁRIO DE CADASTRO COMPLETO                                           */}
        {/* ========================================================================= */}
        <form id="form-produto-cadastro" onSubmit={salvarProduto} className="space-y-6">
          {/* SEÇÃO 2: IDENTIFICAÇÃO DO PRODUTO (ORDEM AJUSTADA) */}
          <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-4 shadow-sm">
            {/* Header da Seção com Toggle de Produto Ativo */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#1E293B]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Tag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{tipoItem === 'servico' ? '2. Identificação do Serviço' : '2. Identificação do Produto'}</span>
              </h2>

              {/* Interruptor (Toggle Switch) Produto Ativo */}
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-black dark:text-slate-200">Produto:</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ativo}
                  onClick={() => setAtivo(!ativo)}
                  className="flex items-center gap-2.5 cursor-pointer select-none group"
                  title={ativo ? 'Clique para inativar o produto' : 'Clique para ativar o produto'}
                >
                  <span className={`text-sm font-bold transition ${ativo ? 'text-emerald-600 dark:text-emerald-400' : 'text-black dark:text-slate-400'}`}>
                    {ativo ? 'Ativo' : 'Inativo'}
                  </span>
                  <div
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      ativo ? 'bg-emerald-500 dark:bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        ativo ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </button>
              </div>
            </div>

            {/* Compactação do Tipo do Item (Posicionado logo abaixo do toggle de ativo em linha única) */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-1">
              <div>
                <label className="text-sm font-semibold text-black dark:text-slate-200 block">Tipo do Item *</label>
                <span className="text-sm leading-relaxed text-black dark:text-slate-300">Mercadoria física ou serviço / cobrança de taxa</span>
              </div>
              <div className="inline-flex p-1 bg-slate-100 dark:bg-[#000000] rounded-xl border border-slate-200 dark:border-[#1E293B] gap-1 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => aplicarTipoItemNoFormulario('produto')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    tipoItem === 'produto'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Produto Físico</span>
                </button>
                <button
                  type="button"
                  onClick={() => aplicarTipoItemNoFormulario('servico')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    tipoItem === 'servico'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Serviço / Taxa</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* Nome do Produto / Serviço */}
              <div className="md:col-span-2 space-y-1">
                <label className="text-sm font-semibold text-black dark:text-slate-200">
                  {tipoItem === 'servico' ? 'Nome do Serviço *' : 'Nome do Produto *'}
                </label>
                <input
                  ref={nomeInputRef}
                  type="text"
                  required
                  placeholder={
                    tipoItem === 'servico'
                      ? 'Ex: Corte Degradê, Troca de Óleo, Consultoria, Mão de Obra...'
                      : 'Ex: Coca-Cola Lata 350ml ou Camiseta Algodão Básica'
                  }
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full h-11 bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl px-3.5 text-sm focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 font-medium"
                />
              </div>

              {/* LINHA 1: Categoria * ao lado de Unidade de Medida */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Categoria *</label>
                  <button
                    type="button"
                    onClick={() => setModalCategorias(true)}
                    className="text-sm text-emerald-700 dark:text-emerald-400 hover:text-emerald-600 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>+ Criar / Gerenciar</span>
                  </button>
                </div>
                <select
                  value={categoriaId}
                  onChange={(e) => handleSelecionarCategoria(e.target.value)}
                  className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="">Selecione uma Categoria...</option>
                  {categoriasPrincipais.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </div>

              {/* Unidade de Medida - Exibido apenas para Produto Físico */}
              {tipoItem === 'produto' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-black dark:text-slate-200">Unidade de Medida</label>
                    <button
                      type="button"
                      onClick={() => handleNavegarParaAuxiliares('unidades')}
                      className="text-sm text-black dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-semibold cursor-pointer"
                      title="Gerenciar Unidades de Medida"
                    >
                      + Gerenciar
                    </button>
                  </div>
                  <select
                    value={tipoUnidade}
                    onChange={(e) => {
                      const novaUn = e.target.value;
                      setTipoUnidade(novaUn);
                    }}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                  >
                    {unidadesLista.map(u => (
                      <option key={u.sigla} value={u.sigla}>
                        {u.sigla.toUpperCase()} - {u.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* LOGO ABAIXO DESSA LINHA: Subcategoria Condicional */}
              {subcategoriasDisponiveis.length > 0 && (
                <div className={`space-y-1 animate-in fade-in ${tipoItem === 'servico' ? '' : 'md:col-span-2'}`}>
                  <label className="text-sm font-semibold text-black dark:text-slate-200 block">
                    Subcategoria (Opcional)
                  </label>
                  <select
                    value={subcategoriaId}
                    onChange={(e) => handleSelecionarSubcategoria(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-emerald-500/40 dark:border-emerald-500/40 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="">[ Nenhuma subcategoria selecionada ]</option>
                    {subcategoriasDisponiveis.map(sub => (
                      <option key={sub.id} value={sub.id}>{sub.nome}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* NÍVEL 3: Grupo / Sub-subcategoria (exibido quando há subcategoria selecionada) */}
              {subcategoriaId && (
                <div className={`space-y-1.5 animate-in fade-in ${tipoItem === 'servico' ? '' : 'md:col-span-2'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-sm font-semibold text-black dark:text-slate-200">
                      Grupo / Sub-subcategoria (Opcional)
                    </label>
                    <button
                      type="button"
                      onClick={() => setCriandoGrupoInline((prev) => !prev)}
                      className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {criandoGrupoInline ? 'Cancelar novo grupo' : '+ Novo Grupo'}
                    </button>
                  </div>

                  {subSubcategoriasDisponiveis.length > 0 && (
                    <select
                      value={subSubcategoriaId}
                      onChange={(e) => setSubSubcategoriaId(e.target.value)}
                      className="w-full bg-white dark:bg-[#000000] border border-emerald-500/40 dark:border-emerald-500/40 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    >
                      <option value="">[ Nenhum grupo / sub-subcategoria selecionado ]</option>
                      {subSubcategoriasDisponiveis.map((grupo) => (
                        <option key={grupo.id} value={grupo.id}>{grupo.nome}</option>
                      ))}
                    </select>
                  )}

                  {criandoGrupoInline && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <input
                        type="text"
                        value={novoGrupoInlineNome}
                        onChange={(e) => setNovoGrupoInlineNome(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleCriarGrupoInline();
                          }
                        }}
                        placeholder="Nome do novo grupo (ex: Spa dos Pés)..."
                        className="flex-1 bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        disabled={salvandoGrupoInline || !novoGrupoInlineNome.trim()}
                        onClick={() => void handleCriarGrupoInline()}
                        className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs transition cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {salvandoGrupoInline ? 'Salvando...' : 'Salvar Grupo'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Configuração de Balança e Fracionamento - Exibido apenas para Produto Físico */}
              {tipoItem === 'produto' && (
                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Scale className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div>
                        <span className="text-sm font-bold text-black dark:text-slate-100 block">
                          Venda por Peso / Medida / Fracionado
                        </span>
                        <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                          Produtos em KG, G, L, ML, M ou CM entram automaticamente no fluxo de medida/aferição (embalados de preço fechado devem usar UN).
                        </span>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={vendaPorPeso}
                        onChange={(e) => setVendaPorPeso(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-500"></div>
                    </label>
                  </div>

                  {vendaPorPeso && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1">
                        <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">
                          Código do Produto na Balança (PLU de 4 a 6 dígitos):
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="999999"
                          placeholder="Ex: 104"
                          value={codigoBalanca}
                          onChange={(e) => setCodigoBalanca(e.target.value)}
                          className="w-full bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <p className="text-sm leading-relaxed text-black dark:text-slate-300 sm:max-w-xs">
                        Ao ler o código impresso pela balança (ex: 2001040008005), o PDV identifica este produto e o peso/preço automaticamente.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* LINHA 2: Código Interno (SKU) */}
              <div className={`space-y-1 ${tipoItem === 'servico' && subcategoriasDisponiveis.length > 0 ? 'md:col-span-2' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Código Interno (SKU)</label>
                  {!ehEdicao && codigoInterno && (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                      {skuPaiEditadoManualmenteRef.current ? 'Personalizado' : 'Sugerido automaticamente'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Ex: PRD-0001"
                    value={codigoInterno}
                    onChange={(e) => aplicarSkuPaiEReativo(e.target.value.replace(/[\r\n]+/g, '').toUpperCase(), true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                    }}
                    className="flex-1 bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 uppercase font-mono"
                  />
                  {ehEdicao && !codigoInterno.trim() && (
                    <button
                      type="button"
                      disabled={gerandoSku}
                      onClick={() => { void handleGerarSkuSobDemanda(); }}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-slate-100 border border-slate-300 dark:border-slate-700 text-xs font-bold transition cursor-pointer shrink-0 disabled:opacity-50"
                      title="Gerar sugestão sequencial de SKU"
                    >
                      {gerandoSku ? 'Gerando...' : 'Gerar SKU'}
                    </button>
                  )}
                </div>
              </div>

              {/* Código de Barras - Exibido apenas para Produto Físico */}
              {tipoItem === 'produto' && (
                <div className="space-y-1">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Código de Barras (EAN / Leitor)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Bipe com leitor ou digite (Ex: 789123456789)"
                      value={codigoBarras}
                      onChange={(e) => setCodigoBarras(e.target.value.replace(/[\r\n]+/g, ''))}
                      onBlur={() => setCodigoBarras((prev) => prev.trim())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          setCodigoBarras((prev) => prev.trim());
                          e.currentTarget.blur();
                        }
                      }}
                      className="flex-1 bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerAlvo({ tipo: 'produto' })}
                      className="flex md:hidden p-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 transition cursor-pointer shrink-0 items-center justify-center shadow-xs"
                      title="Ler código de barras com a câmera"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Fornecedor (Opcional) - Exibido apenas para Produto Físico */}
              {tipoItem === 'produto' && (
                <div className="space-y-1 md:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-black dark:text-slate-200">Fornecedor (Opcional)</label>
                    <button
                      type="button"
                      onClick={() => handleNavegarParaAuxiliares('fornecedores')}
                      className="text-sm text-black dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-semibold cursor-pointer"
                      title="Gerenciar Fornecedores"
                    >
                      + Gerenciar
                    </button>
                  </div>
                  <select
                    value={fornecedorId}
                    onChange={(e) => setFornecedorId(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                  >
                    <option value="">Nenhum Fornecedor Vinculado</option>
                    {fornecedores.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                </div>
              )}

              {/* Descrição Comercial */}
              <div className="md:col-span-2 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="text-sm font-semibold text-black dark:text-slate-200">
                      Descrição Comercial (Catálogo & WhatsApp)
                    </label>
                    {redigindoDescricaoIA && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Redigindo descrição com IA...</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setModalEditorDescricaoAberto(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 text-[11px] font-bold transition shadow-2xs cursor-pointer"
                      title="Abrir editor amplo da descrição comercial"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Expandir / Editar</span>
                    </button>
                    <button
                      type="button"
                      disabled={melhorandoDescricaoIA}
                      onClick={() => void handleMelhorarDescricaoComIA()}
                      className="hubi-btn-neutral inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-900/50 text-[11px] font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                      title="Aprimorar descrição comercial com inteligência artificial"
                    >
                      {melhorandoDescricaoIA ? (
                        <>
                          <Loader2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 animate-spin" />
                          <span>Melhorando...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>Melhorar com IA</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  placeholder={
                    tipoItem === 'servico'
                      ? 'Escopo do serviço, o que está incluso, prazos e diferenciais de atendimento...'
                      : 'Informações adicionais do produto, material, diferenciais e modo de uso...'
                  }
                  value={descricao}
                  onChange={(e) => {
                    descricaoEditadaManualRef.current = true;
                    setDescricao(e.target.value);
                  }}
                  className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl p-3 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500 resize-none"
                ></textarea>
              </div>
            </div>
          </div>

          {/* SEÇÃO 3: PREÇOS E CUSTOS */}
          <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-[#1E293B] pb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Tag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>3. Tabelas de Preço & Custos</span>
              </h2>

              {/* BOTÃO RADAR DE PREÇOS NO LUGAR DO PERCENTUAL DE DESCONTO */}
              <button
                type="button"
                onClick={() => void handleAbrirRadarPrecos()}
                className="hubi-btn-neutral inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-[#000000] dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-[#0D111A] text-xs font-bold transition shadow-xs cursor-pointer group"
                title="Comparar preços praticados por concorrentes e marketplaces na internet"
              >
                <Search className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 group-hover:scale-110 transition" />
                <span>Radar de Preços</span>
                <span className="text-[9px] bg-emerald-200 dark:bg-emerald-500/30 text-emerald-900 dark:text-emerald-200 px-1.5 py-0.2 rounded-full font-black">
                  IA
                </span>
              </button>
            </div>

            {(() => {
              const mostrarCampoAtacado = tipoItem === 'produto' && atacadoLojaAtivo;
              const mostrarCampoDistribuidor = tipoItem === 'produto' && distribuidorLojaAtivo;
              const totalColunasPreco = 2 + (mostrarCampoAtacado ? 1 : 0) + (mostrarCampoDistribuidor ? 1 : 0);
              const gridColunasPrecoCls =
                totalColunasPreco >= 4
                  ? 'md:grid-cols-4'
                  : totalColunasPreco === 3
                    ? 'md:grid-cols-3'
                    : 'md:grid-cols-2';

              return (
                <div className={`grid grid-cols-1 sm:grid-cols-2 ${gridColunasPrecoCls} gap-4`}>
                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-black dark:text-slate-200">
                      {tipoItem === 'servico' ? 'Custo Estimado (R$) (Opcional)' : 'Preço de Custo (R$)'}
                    </label>
                    <MoneyInput
                      value={precoCusto}
                      onChange={(val) => setPrecoCusto(val > 0 ? val.toFixed(2) : '0.00')}
                      placeholder="0,00"
                      className="py-2"
                    />
                    <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                      {tipoItem === 'servico' ? 'Custo com insumos ou execução' : 'Custo de compra/produção'}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                      {tipoItem === 'servico' ? 'Preço do Serviço (R$) *' : 'Preço Varejo (R$) *'}
                    </label>
                    <MoneyInput
                      value={precoVendaVarejo}
                      onChange={(val) => handlePrecoVarejoChange(val > 0 ? val.toFixed(2) : '')}
                      placeholder="0,00"
                      className="py-2 border-2 border-emerald-500/70 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-400"
                    />
                    <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                      {tipoItem === 'servico' ? 'Preço cobrado pelo serviço' : 'Preço base de balcão'}
                    </span>
                  </div>

                  {mostrarCampoAtacado && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-semibold text-black dark:text-slate-200">Preço Atacado (R$)</label>
                        {precoVendaVarejo && (
                          <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-[#000000] dark:text-emerald-400 dark:border-emerald-800/40 px-1.5 py-0.5 rounded-lg font-bold">
                            -{regrasPrecificacao.descontoAtacado}%
                          </span>
                        )}
                      </div>
                      <MoneyInput
                        value={precoVendaAtacado}
                        onChange={(val) => setPrecoVendaAtacado(val > 0 ? val.toFixed(2) : '')}
                        permitirVazio
                        placeholder="0,00"
                        className="py-2"
                      />
                      <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Conforme regra da loja</span>
                    </div>
                  )}

                  {mostrarCampoDistribuidor && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-semibold text-black dark:text-slate-200">Preço Distribuidor (R$)</label>
                        {precoVendaVarejo && (
                          <span className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-[#000000] dark:text-indigo-300 dark:border-indigo-800/40 px-1.5 py-0.5 rounded-lg font-bold">
                            -{regrasPrecificacao.descontoAutoatacado}%
                          </span>
                        )}
                      </div>
                      <MoneyInput
                        value={precoVendaAutoatacado}
                        onChange={(val) => setPrecoVendaAutoatacado(val > 0 ? val.toFixed(2) : '')}
                        permitirVazio
                        placeholder="0,00"
                        className="py-2"
                      />
                      <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Conforme regra da loja</span>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Linha Horizontal de Chaves: Ativar Preço Promocional | Ativar Atacado | Ativar Distribuidor */}
            {(() => {
              const exibirSwitchAtacado = tipoItem === 'produto' && atacadoLojaAtivo && (regrasPrecificacao.tipoMinimoAtacado === 'minimo_sku' || loja?.tipo_minimo_padrao_atacado === 'minimo_sku');
              const exibirSwitchDistribuidor = tipoItem === 'produto' && distribuidorLojaAtivo && (regrasPrecificacao.tipoMinimoAutoatacado === 'minimo_sku' || loja?.tipo_minimo_padrao_autoatacado === 'minimo_sku');
              const qtdSwitchesVisiveis = 1 + (exibirSwitchAtacado ? 1 : 0) + (exibirSwitchDistribuidor ? 1 : 0);
              const gridSwitchesCls =
                qtdSwitchesVisiveis >= 3
                  ? 'md:grid-cols-3'
                  : qtdSwitchesVisiveis === 2
                    ? 'md:grid-cols-2'
                    : 'max-w-md';

              return (
                <div className={`pt-4 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-1 ${gridSwitchesCls} gap-5 items-start`}>
                  {/* 1. Ativar Preço Promocional */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={promocaoAtiva}
                          onChange={(e) => {
                            const ativo = e.target.checked;
                            setPromocaoAtiva(ativo);
                            if (!ativo) setPrecoPromocional('');
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-600"></div>
                      </label>
                      <div>
                        <span className="text-sm font-bold text-black dark:text-slate-100 block">
                          Ativar Preço Promocional
                        </span>
                        <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                          Exibe o preço de varejo riscado no PDV e catálogo vitrine
                        </span>
                      </div>
                    </div>

                    {promocaoAtiva && (
                      <div className="w-full space-y-1 animate-in fade-in">
                        <label className="text-sm font-semibold text-amber-700 dark:text-amber-400 flex items-center justify-between">
                          <span>Preço Promocional (R$) *</span>
                          {precoVendaVarejo && Number(precoPromocional) > 0 && (
                            <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40 px-1.5 py-0.2 rounded-lg font-bold">
                              {Math.round(((Number(precoVendaVarejo) - Number(precoPromocional)) / Number(precoVendaVarejo)) * 100)}% OFF
                            </span>
                          )}
                        </label>
                        <MoneyInput
                          value={precoPromocional}
                          onChange={(val) => setPrecoPromocional(val > 0 ? val.toFixed(2) : '')}
                          placeholder="0,00"
                          className="py-2 border-2 border-amber-500/70 dark:border-amber-500/50 text-amber-600 dark:text-amber-400 font-bold"
                        />
                        <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                          Substitui o preço de varejo nas vendas enquanto ativo
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 2. Ativar Atacado */}
                  {exibirSwitchAtacado && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={atacadoMinimoAtivo}
                            onChange={(e) => {
                              const ativo = e.target.checked;
                              setAtacadoMinimoAtivo(ativo);
                              if (!ativo) setQtdMinimaAtacado('');
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-600"></div>
                        </label>
                        <div>
                          <span className="text-sm font-bold text-black dark:text-slate-100 block">
                            Ativar Atacado
                          </span>
                          <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                            Aplica preço de atacado por quantidade mínima deste produto
                          </span>
                        </div>
                      </div>

                      {atacadoMinimoAtivo && (
                        <div className="w-full space-y-1 animate-in fade-in">
                          <label className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 block">
                            Quantidade Mínima para Atacado (Un) *
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={qtdMinimaAtacado}
                            onChange={(e) => setQtdMinimaAtacado(e.target.value)}
                            placeholder="Informe a quantidade mínima"
                            className="w-full px-3 py-2 text-sm font-bold rounded-xl border-2 border-emerald-500/70 dark:border-emerald-500/50 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                          />
                          <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                            Atacarejo direto ao atingir esta quantidade no carrinho
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. Ativar Distribuidor */}
                  {exibirSwitchDistribuidor && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={distribuidorMinimoAtivo}
                            onChange={(e) => {
                              const ativo = e.target.checked;
                              setDistribuidorMinimoAtivo(ativo);
                              if (!ativo) setQtdMinimaAutoatacado('');
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-600"></div>
                        </label>
                        <div>
                          <span className="text-sm font-bold text-black dark:text-slate-100 block">
                            Ativar Distribuidor
                          </span>
                          <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                            Aplica preço de distribuidor por quantidade mínima deste produto
                          </span>
                        </div>
                      </div>

                      {distribuidorMinimoAtivo && (
                        <div className="w-full space-y-1 animate-in fade-in">
                          <label className="text-sm font-semibold text-indigo-700 dark:text-indigo-400 block">
                            Quantidade Mínima para Distribuidor (Un) *
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={qtdMinimaAutoatacado}
                            onChange={(e) => setQtdMinimaAutoatacado(e.target.value)}
                            placeholder="Informe a quantidade mínima"
                            className="w-full px-3 py-2 text-sm font-bold rounded-xl border-2 border-indigo-500/70 dark:border-indigo-500/50 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                          />
                          <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                            Preço de distribuidor ao atingir esta quantidade no carrinho
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* CONFIGURAÇÕES DE AGENDAMENTO E EXECUÇÃO DO SERVIÇO */}
          {tipoItem === 'servico' && (
            <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-6 shadow-sm">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Configurações de Agendamento e Execução do Serviço</span>
                </h2>
                <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                  Defina se este serviço exige reserva de horário na grade de atendimentos e quais colaboradores estão habilitados.
                </p>
              </div>

                {/* Construtor de Combo / Pacote de Serviços com Herança Automática de Profissionais */}
                {loja?.id && (
                  <ConstrutorKitCombo
                    lojaId={loja.id}
                    produtoAtualId={id || null}
                    tipoItem="servico"
                    ehCombo={ehCombo}
                    onChangeEhCombo={(val) => {
                      setEhCombo(val);
                      if (val) {
                        setRequerAgendamento(true);
                      }
                    }}
                    itens={itensCombo}
                    onChangeItens={setItensCombo}
                    permiteEscalonamentoGerencia={permiteEscalonamentoGerencia}
                    onChangePermiteEscalonamentoGerencia={setPermiteEscalonamentoGerencia}
                    limiteHorasComboDia={Number(loja?.limite_horas_combo_dia || 6)}
                    onEditarItemFilho={handleEditarItemFilhoCombo}
                    recarregarChave={recarregarComboChave}
                    focarItemId={focarItemComboId}
                    onFocarItemConcluido={() => setFocarItemComboId(null)}
                    onAplicarCustoCalculado={(custo) => setPrecoCusto(custo.toFixed(2))}
                    onAplicarPrecoSugerido={(precoAvulso) => setPrecoVendaVarejo(precoAvulso.toFixed(2))}
                    onDuracaoTotalCalculada={(totalMin) => setDuracaoEstimadaMinutos(totalMin)}
                    onTotaisReferenciaCalculados={setTotaisReferenciaCombo}
                  />
                )}

                {/* Duração Estimada & Atalhos (sempre editável para serviços avulsos ou herdada em combos) */}
                {!ehCombo && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-emerald-500" />
                        <span>Duração Estimada do Atendimento</span>
                      </label>
                      <span className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-400">
                        {duracaoEstimadaMinutos} minutos
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {[15, 30, 45, 60, 90, 120].map((min) => (
                        <button
                          key={min}
                          type="button"
                          onClick={() => setDuracaoEstimadaMinutos(min)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border ${
                            duracaoEstimadaMinutos === min
                              ? 'bg-emerald-300 text-black border-emerald-400 shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                          }`}
                        >
                          {min}m
                        </button>
                      ))}
                      <div className="flex items-center gap-1.5 ml-2">
                        <span className="text-sm text-black dark:text-slate-300">Outro:</span>
                        <input
                          type="number"
                          min="5"
                          max="720"
                          step="5"
                          value={duracaoEstimadaMinutos}
                          onChange={(e) => setDuracaoEstimadaMinutos(Math.max(5, parseInt(e.target.value || '30', 10)))}
                          className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-xs font-bold focus:outline-none focus:border-emerald-500"
                        />
                        <span className="text-sm text-black dark:text-slate-300">min</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Switch: Serviço com Hora Marcada */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="space-y-0.5">
                    <span className="text-sm font-bold text-black dark:text-white block">
                      Serviço com Hora Marcada (Exige Agendamento)
                    </span>
                    <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                      Habilita o fluxo de escolha de profissional, data e horário no catálogo e no PDV.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={requerAgendamento}
                      onChange={(e) => setRequerAgendamento(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 bg-slate-300 dark:bg-slate-700"></div>
                  </label>
                </div>

                {(requerAgendamento || ehCombo) && (
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50">
                    <div className="space-y-0.5">
                      <span className="text-sm font-bold text-black dark:text-white block">
                        Exige Data do Evento (Casamento, Formatura, Festa...)
                      </span>
                      <span className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300 block">
                        Cliente informa a data do evento e escolhe livremente a data de início; os dias de antecedência atuam como orientação ideal (sem trava).
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={requerDataEvento}
                        onChange={(e) => setRequerDataEvento(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 bg-slate-300 dark:bg-slate-700"></div>
                    </label>
                  </div>
                )}

                {requerAgendamento && (
                  <div className="space-y-6 animate-in fade-in duration-200 pt-1">
                    {/* Antecedência padrão em dias (apenas para serviço individual com agendamento e data do evento) */}
                    {!ehCombo && requerDataEvento && (
                      <div className="space-y-2 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                        <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5 leading-snug">
                          <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Antecedência padrão (dias antes do evento)</span>
                        </label>
                        <p className="text-xs text-slate-700 dark:text-slate-300">
                          Ao incluir este serviço em um Combo/Pacote, o sistema sugerirá automaticamente esta antecedência em relação ao dia principal.
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {[
                            { dias: 0, label: 'No mesmo dia (0)' },
                            { dias: 1, label: '1 dia antes' },
                            { dias: 7, label: '7 dias antes' }
                          ].map((opt) => (
                            <button
                              key={opt.dias}
                              type="button"
                              onClick={() => setDiasAntecedenciaPadrao(opt.dias)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer border ${
                                diasAntecedenciaPadrao === opt.dias
                                  ? 'bg-emerald-300 text-black border-emerald-400 shadow-xs'
                                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-black dark:text-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                          <div className="flex items-center gap-1.5 ml-1">
                            <span className="text-xs font-semibold text-black dark:text-slate-300">Outro:</span>
                            <input
                              type="number"
                              min="0"
                              max="365"
                              value={diasAntecedenciaPadrao}
                              onChange={(e) =>
                                setDiasAntecedenciaPadrao(Math.max(0, Math.round(Number(e.target.value) || 0)))
                              }
                              className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-black dark:text-white focus:outline-none focus:border-emerald-500"
                            />
                            <span className="text-xs text-slate-700 dark:text-slate-300">dias</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Local de Prestação do Serviço */}
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-emerald-500" />
                        <span>Local de Prestação do Serviço</span>
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {[
                          { id: 'loja', rotulo: 'Na Própria Loja', desc: 'Atendimento presencial no balcão da loja' },
                          { id: 'externo', rotulo: 'No Endereço do Cliente', desc: 'Atendimento a domicílio ou empresa' },
                          { id: 'ambos', rotulo: 'Ambos (Cliente Escolhe)', desc: 'Cliente define na contratação' }
                        ].map((loc) => (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() => setLocalPrestacaoServico(loc.id as LocalPrestacaoServico)}
                            className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                              localPrestacaoServico === loc.id
                                ? 'bg-emerald-500/10 border-emerald-500 text-black dark:text-white ring-1 ring-emerald-500/30'
                                : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-black dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            <span className="text-sm font-bold">{loc.rotulo}</span>
                            <span className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">{loc.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Taxa de Atendimento a Domicílio / Visita Técnica (quando externo ou ambos) */}
                    {(localPrestacaoServico === 'externo' || localPrestacaoServico === 'ambos') && (
                      <div className="p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 space-y-3.5">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-500">
                            <Home className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-sm font-bold text-black dark:text-slate-100 block">
                              Taxa de Deslocamento / Atendimento a Domicílio
                            </span>
                            <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                              Defina se este serviço segue a taxa padrão da loja ou possui regra diferenciada.
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {/* Opção 1: Usar Padrão da Loja */}
                          <label
                            className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                              modoTaxaDomicilio === 'padrao'
                                ? 'bg-emerald-500/10 border-emerald-500 text-black dark:text-white ring-1 ring-emerald-500/30'
                                : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-black dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="modoTaxaDomicilio"
                                value="padrao"
                                checked={modoTaxaDomicilio === 'padrao'}
                                onChange={() => setModoTaxaDomicilio('padrao')}
                                className="text-emerald-500 focus:ring-emerald-500"
                              />
                              <span className="text-sm font-bold">Padrão da Loja</span>
                            </div>
                            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/50">
                              <span className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-400 block">
                                R$ {Number(loja?.taxa_padrao_domicilio ?? 0).toFixed(2).replace('.', ',')}
                              </span>
                              <span className="text-sm leading-relaxed text-black dark:text-slate-300 block mt-0.5">
                                {loja?.abater_taxa_domicilio_ao_fechar ? 'Abate ao fechar' : 'Taxa não abatida'}
                              </span>
                            </div>
                          </label>

                          {/* Opção 2: Definir valor específico */}
                          <label
                            className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                              modoTaxaDomicilio === 'especifico'
                                ? 'bg-emerald-500/10 border-emerald-500 text-black dark:text-white ring-1 ring-emerald-500/30'
                                : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-black dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="modoTaxaDomicilio"
                                value="especifico"
                                checked={modoTaxaDomicilio === 'especifico'}
                                onChange={() => setModoTaxaDomicilio('especifico')}
                                className="text-emerald-500 focus:ring-emerald-500"
                              />
                              <span className="text-sm font-bold">Valor Específico</span>
                            </div>
                            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/50">
                              <span className="text-sm font-semibold text-black dark:text-slate-200 block">
                                Personalizar taxa
                              </span>
                              <span className="text-sm leading-relaxed text-black dark:text-slate-300 block mt-0.5">
                                Definir valor exclusivo
                              </span>
                            </div>
                          </label>

                          {/* Opção 3: Deslocamento Grátis */}
                          <label
                            className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                              modoTaxaDomicilio === 'gratis'
                                ? 'bg-emerald-500/10 border-emerald-500 text-black dark:text-white ring-1 ring-emerald-500/30'
                                : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-black dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="modoTaxaDomicilio"
                                value="gratis"
                                checked={modoTaxaDomicilio === 'gratis'}
                                onChange={() => setModoTaxaDomicilio('gratis')}
                                className="text-emerald-500 focus:ring-emerald-500"
                              />
                              <span className="text-sm font-bold">Deslocamento Grátis</span>
                            </div>
                            <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-700/50">
                              <span className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-400 block">
                                R$ 0,00
                              </span>
                              <span className="text-sm leading-relaxed text-black dark:text-slate-300 block mt-0.5">
                                Sem taxa para o cliente
                              </span>
                            </div>
                          </label>
                        </div>

                        {/* Seletor Específico: Input de Valor e Checkbox de Abatimento */}
                        {modoTaxaDomicilio === 'especifico' && (
                          <div className="pt-2 pl-3 sm:pl-4 border-l-2 border-emerald-500/50 space-y-3 animate-in fade-in">
                            <div className="max-w-xs">
                              <label className="block text-sm font-bold text-black dark:text-slate-200 mb-1">
                                Valor da Taxa para este Serviço (R$) *
                              </label>
                              <MoneyInput
                                value={taxaDeslocamentoEspecifica}
                                onChange={(val) => setTaxaDeslocamentoEspecifica(val)}
                                className="w-full px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                              />
                              <span className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1 block">
                                Cobrado na visita para a realização deste serviço no local do cliente.
                              </span>
                            </div>

                            <label className="flex items-start gap-2.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={abaterTaxaDomicilioAoFecharServico}
                                onChange={(e) => setAbaterTaxaDomicilioAoFecharServico(e.target.checked)}
                                className="mt-1 rounded text-emerald-500 focus:ring-emerald-500 cursor-pointer"
                              />
                              <div>
                                <span className="text-sm font-semibold text-black dark:text-slate-100 block">
                                  Isentar / abater esta taxa se o cliente fechar o serviço
                                </span>
                                <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                                  Ideal para orçamentos técnicos: cobra apenas se o cliente não autorizar o conserto/serviço.
                                </span>
                              </div>
                            </label>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Profissionais Habilitados para este Serviço (exibido diretamente quando NÃO for Combo) */}
                {!ehCombo && (
                  <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-emerald-500" />
                        <span>Profissionais Habilitados para este Serviço</span>
                      </label>
                      {colaboradoresPrestadoresLoja.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const idsPrestadoresAtivos = colaboradoresPrestadoresLoja.map(c => c.id);
                            const todosMarcados = idsPrestadoresAtivos.every(cid =>
                              profissionaisHabilitadosIds.includes(cid)
                            );
                            if (todosMarcados) {
                              setProfissionaisHabilitadosIds([]);
                            } else {
                              setProfissionaisHabilitadosIds(Array.from(new Set(idsPrestadoresAtivos)));
                            }
                          }}
                          className="text-sm font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {colaboradoresPrestadoresLoja.every(c => profissionaisHabilitadosIds.includes(c.id))
                            ? 'Desmarcar todos'
                            : 'Selecionar todos'}
                        </button>
                      )}
                    </div>

                    {colaboradoresPrestadoresLoja.length === 0 ? (
                      <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-black dark:text-amber-200 text-sm flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-1 text-amber-600 dark:text-amber-400" />
                        <div>
                          <span className="font-bold block">Nenhum colaborador com serviços agendáveis ativo</span>
                          <span className="text-sm leading-relaxed block mt-0.5">
                            Acesse a aba <strong>Usuários</strong> e ative a opção <em>"Este funcionário presta serviços agendáveis"</em> nos colaboradores que executam serviços.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {colaboradoresPrestadoresLoja.map((colab) => {
                          const checked = profissionaisHabilitadosIds.includes(colab.id);
                          return (
                            <label
                              key={colab.id}
                              className={`flex items-center gap-3 p-3 rounded-xl border transition cursor-pointer select-none ${
                                checked
                                  ? 'bg-emerald-500/10 border-emerald-500/50 text-black dark:text-white'
                                  : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 text-black dark:text-slate-300 hover:border-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setProfissionaisHabilitadosIds(prev =>
                                      prev.includes(colab.id) ? prev : [...prev, colab.id]
                                    );
                                  } else {
                                    setProfissionaisHabilitadosIds(prev => prev.filter(itemId => itemId !== colab.id));
                                  }
                                }}
                                className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                              />
                              <div className="min-w-0">
                                <span className="text-sm font-bold block truncate">
                                  {colab.nome_completo || colab.nome}
                                </span>
                                {colab.especialidade_cargo && (
                                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block truncate">
                                    {colab.especialidade_cargo}
                                  </span>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
          )}

          {/* SEÇÃO 4: COMPOSIÇÃO DE KIT / COMBO & CONTROLE DE ESTOQUE (PRODUTO FÍSICO) */}
          {tipoItem === 'produto' && (
            <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-5 shadow-sm">
              {loja?.id && (
                <ConstrutorKitCombo
                  lojaId={loja.id}
                  produtoAtualId={id || null}
                  tipoItem="produto"
                  ehCombo={ehCombo}
                  onChangeEhCombo={(val) => {
                    setEhCombo(val);
                    if (val) {
                      setTemVariacoes(false);
                    }
                  }}
                  itens={itensCombo}
                  onChangeItens={setItensCombo}
                  onEditarItemFilho={handleEditarItemFilhoCombo}
                  recarregarChave={recarregarComboChave}
                  focarItemId={focarItemComboId}
                  onFocarItemConcluido={() => setFocarItemComboId(null)}
                  onAplicarCustoCalculado={(custo) => setPrecoCusto(custo.toFixed(2))}
                  onAplicarPrecoSugerido={(precoAvulso) => setPrecoVendaVarejo(precoAvulso.toFixed(2))}
                  onEstoqueVirtualCalculado={(est) => setQuantidadeEstoque(String(est))}
                  onTotaisReferenciaCalculados={setTotaisReferenciaCombo}
                />
              )}
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>4. Controle de Estoque & Entrada Inicial</span>
                </h2>
                <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                  Informe a quantidade inicial que você tem agora em loja. Você poderá dar entrada em novas compras a qualquer momento.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">Estoque Inicial em Loja</label>
                  <input
                    type="number"
                    value={quantidadeEstoque}
                    onChange={(e) => setQuantidadeEstoque(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border-2 border-emerald-500/70 dark:border-emerald-500/50 rounded-xl px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Saldo inicial para venda</span>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Alerta de Estoque Mínimo</label>
                  <input
                    type="number"
                    value={estoqueMinimoAlerta}
                    onChange={(e) => setEstoqueMinimoAlerta(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Avisa quando estiver acabando</span>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Data de Validade (Opcional)</label>
                  <input
                    type="date"
                    value={dataValidade}
                    onChange={(e) => setDataValidade(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Para perecíveis / cosméticos</span>
                </div>
              </div>
            </div>
          )}

          {/* SEÇÃO 5: GRADE DE VARIAÇÕES (SIMPLIFICADA E INTUITIVA) */}
          {tipoItem === 'produto' && !ehCombo && (
            <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-5 md:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>5. Variações do Produto (Cor, Tamanho, Sabor...)</span>
                </h2>
                <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                  Ative se o produto tiver opções diferentes com controle de estoque individual.
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={temVariacoes}
                  onChange={(e) => {
                    setTemVariacoes(e.target.checked);
                    if (e.target.checked && !nomeTipoVariacao) {
                      setEtapaVariacao(1);
                    }
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {temVariacoes && (
              <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-[#1E293B] animate-in fade-in">
                {temSegundoNivelVariacao ? (
                  /* GRADE BIDIMENSIONAL (2 NÍVEIS DE VARIAÇÃO) */
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-[#000000] px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-black dark:text-slate-200">Grade 2 Níveis:</span>
                        <span className="text-xs font-black text-black bg-emerald-300 border border-emerald-400 px-2.5 py-0.5 rounded-lg uppercase tracking-wide">
                          {nomeTipoVariacao || 'Nível 1'} × {nomeTipoVariacao2 || 'Nível 2'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoverSegundoNivel}
                        className="text-xs font-bold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Remover 2º nível (voltar para 1 eixo)</span>
                      </button>
                    </div>

                    {/* Rótulos dos 2 Níveis */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                        <label className="text-xs font-bold uppercase tracking-wide text-black dark:text-slate-200 block">
                          Rótulo 1 (ex: TAMANHO)
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: TAMANHO"
                          value={nomeTipoVariacao}
                          onChange={(e) => setNomeTipoVariacao(e.target.value)}
                          className="w-full bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 focus:border-emerald-600 rounded-xl px-3.5 py-2 text-xs font-bold text-black dark:text-white placeholder-slate-400 focus:outline-none"
                        />

                        <label className="text-xs font-semibold text-black dark:text-slate-300 block pt-1">
                          Opções do Nível 1 (separe por vírgula ou adicione uma a uma)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Ex: P, M, G"
                            value={novoChipNivel1}
                            onChange={(e) => setNovoChipNivel1(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAdicionarChipsNivel(1);
                              }
                            }}
                            className="flex-1 bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 focus:border-emerald-600 rounded-xl px-3 py-2 text-xs text-black dark:text-white placeholder-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleAdicionarChipsNivel(1)}
                            className="px-3.5 py-2 bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs rounded-xl transition cursor-pointer flex items-center gap-1 shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar</span>
                          </button>
                        </div>

                        {opcoesNivel1Chips.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {opcoesNivel1Chips.map((chip) => (
                              <span
                                key={chip}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-100 dark:bg-emerald-950/60 text-black dark:text-emerald-200 border border-emerald-400/70"
                              >
                                <span>{chip}</span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoverChipNivel(1, chip)}
                                  className="text-black/70 dark:text-emerald-300 hover:text-rose-700 cursor-pointer"
                                  title={`Remover ${chip}`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5">
                        <label className="text-xs font-bold uppercase tracking-wide text-black dark:text-slate-200 block">
                          Rótulo 2 (ex: COR, Voltagem)
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: COR"
                          value={nomeTipoVariacao2}
                          onChange={(e) => setNomeTipoVariacao2(e.target.value)}
                          className="w-full bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 focus:border-emerald-600 rounded-xl px-3.5 py-2 text-xs font-bold text-black dark:text-white placeholder-slate-400 focus:outline-none"
                        />

                        <label className="text-xs font-semibold text-black dark:text-slate-300 block pt-1">
                          Opções do Nível 2 (separe por vírgula ou adicione uma a uma)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Ex: Preto, Branco, Azul"
                            value={novoChipNivel2}
                            onChange={(e) => setNovoChipNivel2(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAdicionarChipsNivel(2);
                              }
                            }}
                            className="flex-1 bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 focus:border-emerald-600 rounded-xl px-3 py-2 text-xs text-black dark:text-white placeholder-slate-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleAdicionarChipsNivel(2)}
                            className="px-3.5 py-2 bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs rounded-xl transition cursor-pointer flex items-center gap-1 shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Adicionar</span>
                          </button>
                        </div>

                        {opcoesNivel2Chips.length > 0 && (
                          <div className="space-y-2 pt-1">
                            <div className="flex flex-wrap gap-1.5">
                              {opcoesNivel2Chips.map((chip) => (
                                <span
                                  key={chip}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-200 dark:bg-slate-800 text-black dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                                >
                                  <span>{chip}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoverChipNivel(2, chip)}
                                    className="text-black/70 dark:text-slate-300 hover:text-rose-700 cursor-pointer"
                                    title={`Remover ${chip}`}
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>

                            {/* Seletor compacto de foto por opção do Nível 2 */}
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                                Foto por opção de {(nomeTipoVariacao2 || 'Nível 2').toUpperCase()} (opcional)
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {opcoesNivel2Chips.map((chip) => {
                                  const chaveChip = normalizarChaveVariacao(chip);
                                  const varChip = opcoesVariacao.find(
                                    (o) => normalizarChaveVariacao(o.valor2 || '') === chaveChip
                                  );
                                  const fotosAtualChip = Object.prototype.hasOwnProperty.call(fotosPorNivel2, chaveChip)
                                    ? fotosPorNivel2[chaveChip]
                                    : varChip?.imagensUrls && varChip.imagensUrls.length > 0
                                    ? varChip.imagensUrls
                                    : varChip?.imagemUrl
                                    ? [varChip.imagemUrl]
                                    : [];
                                  return (
                                    <div
                                      key={`foto-n2-${chip}`}
                                      className="flex flex-col items-center gap-1 p-1.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                                    >
                                      <SeletorFotoVariacao
                                        valorUrl={fotosAtualChip[0] || ''}
                                        valorUrls={fotosAtualChip}
                                        maxFotos={5}
                                        fotosGaleria={fotosUrls}
                                        lojaId={loja?.id}
                                        rotuloContexto={chip}
                                        onChangeUrls={(novasUrls) => handleAtualizarFotosPorNivel2(chip, novasUrls)}
                                      />
                                      <span className="text-[10px] font-bold text-black dark:text-slate-200 max-w-[54px] truncate">
                                        {chip}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Tabela de Matriz Cartesiana: Opções Cadastradas */}
                    {opcoesVariacao.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-sm text-black dark:text-slate-200 px-1">
                          <span className="font-bold">Opções cadastradas ({opcoesVariacao.length}):</span>
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-400">
                            {nomeTipoVariacao || 'Nível 1'} × {nomeTipoVariacao2 || 'Nível 2'}
                          </span>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-100 dark:bg-slate-900/90 text-black dark:text-slate-200 border-b border-slate-200 dark:border-slate-800">
                                <th className="py-2.5 px-3 font-bold">Combinação</th>
                                <th className="py-2.5 px-2 font-bold text-center">Estoque</th>
                                <th className="py-2.5 px-2 font-bold text-right">Preço Varejo (R$)</th>
                                <th className="py-2.5 px-2 font-bold">SKU</th>
                                <th className="py-2.5 px-2 font-bold">EAN / Barras</th>
                                <th className="py-2.5 px-2 font-bold text-center">Ação</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-[#000000]">
                              {opcoesVariacao.map((opc, idx) => {
                                const eanLimpo = (opc.barcode || '').trim();
                                const eanDuplicado = Boolean(eanLimpo && eansVariacoesDuplicados.has(eanLimpo));
                                return (
                                  <tr key={opc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                                    <td className="py-2.5 px-3">
                                      <div className="flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                                        <span className="font-bold text-black dark:text-slate-100">
                                          {opc.combinacaoNome || gerarCombinacaoNome(opc.nome, opc.valor2)}
                                        </span>
                                      </div>
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      <input
                                        type="number"
                                        min="0"
                                        value={opc.estoque}
                                        onChange={(e) => handleAtualizarCampoOpcao(opc.id, 'estoque', e.target.value)}
                                        className="w-20 bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-center font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-emerald-600"
                                      />
                                    </td>
                                    <td className="py-2 px-2 text-right">
                                      <input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={opc.precoVarejo}
                                        placeholder={precoVendaVarejo || '0.00'}
                                        onChange={(e) => handleAtualizarCampoOpcao(opc.id, 'precoVarejo', e.target.value)}
                                        className="w-24 bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs text-right font-bold text-black dark:text-white focus:outline-none focus:border-emerald-600"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <input
                                        type="text"
                                        value={opc.sku || ''}
                                        placeholder="SKU"
                                        onChange={(e) => handleAtualizarCampoOpcao(opc.id, 'sku', e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                          }
                                        }}
                                        className="w-28 bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono font-semibold text-black dark:text-white uppercase focus:outline-none focus:border-emerald-600"
                                      />
                                    </td>
                                    <td className="py-2 px-2">
                                      <div className="space-y-1">
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            ref={(el) => { eanVariacoesInputRefs.current[idx] = el; }}
                                            type="text"
                                            value={opc.barcode || ''}
                                            placeholder="EAN / Código"
                                            onChange={(e) => handleAtualizarCampoOpcao(opc.id, 'barcode', e.target.value)}
                                            onBlur={(e) => handleConfirmarEanVariacao(opc.id, idx, e.target.value, false)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                handleConfirmarEanVariacao(opc.id, idx, e.currentTarget.value, true);
                                              }
                                            }}
                                            className={`w-28 sm:w-32 bg-white dark:bg-[#000000] border rounded-lg px-2 py-1 text-xs font-mono font-semibold text-black dark:text-white focus:outline-none ${
                                              eanDuplicado
                                                ? 'border-rose-500 ring-1 ring-rose-500/40'
                                                : 'border-slate-300 dark:border-slate-700 focus:border-emerald-600'
                                            }`}
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setScannerAlvo({
                                                tipo: 'variacao',
                                                id: opc.id,
                                                rotulo: opc.combinacaoNome || gerarCombinacaoNome(opc.nome, opc.valor2)
                                              })
                                            }
                                            className="md:hidden p-1.5 rounded-lg bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 transition cursor-pointer shrink-0"
                                            title="Ler código de barras com a câmera"
                                          >
                                            <Camera className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                        {eanDuplicado && (
                                          <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block">
                                            EAN duplicado nesta grade
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-2 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleRemoverOpcao(opc.id)}
                                        className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                                        title="Remover combinação"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center p-4 bg-slate-50 dark:bg-[#000000] rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-sm leading-relaxed text-black dark:text-slate-300">
                        Adicione pelo menos uma opção no Nível 1 e uma opção no Nível 2 acima para gerar automaticamente a matriz de combinações.
                      </div>
                    )}

                    {/* Resumo de Conferência de Estoque (2 Níveis) */}
                    {opcoesVariacao.length > 0 && (
                      <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            Soma do estoque das variações: <strong>{opcoesVariacao.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0)} un</strong>
                          </span>
                        </div>
                        <span className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-400 font-medium">
                          O estoque total do produto será sincronizado com {opcoesVariacao.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0)} un
                        </span>
                      </div>
                    )}
                  </div>
                ) : etapaVariacao === 1 ? (
                  /* ETAPA 1 (1 NÍVEL): Definir o Nome do Tipo da Variação */
                  <div className="bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block">
                      Qual é o tipo de variação deste produto?
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        placeholder="Exemplo: Cor, Tamanho ou Sabor"
                        value={nomeTipoVariacao}
                        onChange={(e) => setNomeTipoVariacao(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (nomeTipoVariacao.trim()) setEtapaVariacao(2);
                          }
                        }}
                        className="flex-1 bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!nomeTipoVariacao.trim()) {
                            mostrarAviso('Por favor, informe o nome da variação (ex: Cor, Tamanho ou Sabor).');
                            return;
                          }
                          setEtapaVariacao(2);
                        }}
                        className="px-5 py-2.5 bg-emerald-300 hover:bg-emerald-400 font-bold text-black border border-emerald-400 text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 shadow-sm"
                      >
                        <span>Continuar</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={handleAtivarSegundoNivel}
                        className="px-3.5 py-2 bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs rounded-xl transition cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Adicionar 2º nível de variação (ex: Cor, Voltagem...)</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* ETAPA 2 (1 NÍVEL): Adicionar Opções e Gerenciar Estoques */
                  <div className="space-y-4">
                    {/* Header do Tipo Ativo */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-[#000000] px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-black dark:text-slate-300">Tipo de variação:</span>
                        <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-wide bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-0.5 rounded-lg">
                          {nomeTipoVariacao}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleAtivarSegundoNivel}
                          className="px-3 py-1.5 bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs rounded-lg transition cursor-pointer inline-flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar 2º nível de variação (ex: Cor, Voltagem...)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEtapaVariacao(1)}
                          className="text-sm text-black dark:text-slate-300 hover:text-emerald-700 dark:hover:text-slate-100 font-semibold underline cursor-pointer"
                        >
                          Alterar tipo
                        </button>
                      </div>
                    </div>

                    {/* Formulário para Inserir Nova Opção */}
                    <div className="bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                      <span className="text-sm font-semibold text-black dark:text-slate-200 block">Adicionar nova opção:</span>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-7 space-y-1">
                          <label className="text-sm text-black dark:text-slate-300 block">
                            Digite uma opção para {nomeTipoVariacao || 'a variação'}
                          </label>
                          <input
                            type="text"
                            placeholder={`Ex: ${nomeTipoVariacao.toLowerCase().includes('cor') ? 'Azul, Preto, Branco' : nomeTipoVariacao.toLowerCase().includes('tamanho') ? 'P, M, G, GG' : 'Morango, Baunilha, Chocolate'}`}
                            value={novaOpcaoNome}
                            onChange={(e) => setNovaOpcaoNome(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAdicionarOpcao();
                              }
                            }}
                            className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-sm text-black dark:text-slate-300 block">Estoque da opção</label>
                          <input
                            type="number"
                            min="0"
                            placeholder="Qtd (ex: 5)"
                            value={novaOpcaoEstoque}
                            onChange={(e) => setNovaOpcaoEstoque(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAdicionarOpcao();
                              }
                            }}
                            className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            onClick={handleAdicionarOpcao}
                            className="w-full py-2 bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1 shadow-sm"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Adicionar</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Lista de Opções Cadastradas */}
                    {opcoesVariacao.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-sm text-black dark:text-slate-300 px-1">
                          <span className="font-semibold">Opções cadastradas ({opcoesVariacao.length}):</span>
                          <span>Estoque individual</span>
                        </div>

                        <div className="space-y-2">
                          {opcoesVariacao.map((opc, idx) => {
                            const eanLimpo = (opc.barcode || '').trim();
                            const eanDuplicado = Boolean(eanLimpo && eansVariacoesDuplicados.has(eanLimpo));
                            return (
                              <div
                                key={opc.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between bg-slate-50 dark:bg-[#000000] p-3 rounded-xl border border-slate-200 dark:border-slate-800 gap-3"
                              >
                                <div className="flex items-center gap-2.5">
                                  <SeletorFotoVariacao
                                    valorUrl={opc.imagemUrl}
                                    valorUrls={opc.imagensUrls}
                                    maxFotos={5}
                                    fotosGaleria={fotosUrls}
                                    lojaId={loja?.id}
                                    rotuloContexto={opc.nome}
                                    onChangeUrls={(novasUrls) => handleAtualizarFotosOpcao(opc.id, novasUrls)}
                                  />
                                  <span className="text-sm font-bold text-black dark:text-slate-100">{opc.nome}</span>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-black dark:text-slate-300">SKU:</span>
                                    <input
                                      type="text"
                                      value={opc.sku || ''}
                                      placeholder="SKU"
                                      onChange={(e) => handleAtualizarCampoOpcao(opc.id, 'sku', e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                        }
                                      }}
                                      className="w-28 bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs font-mono font-semibold text-black dark:text-white uppercase focus:outline-none focus:border-emerald-600"
                                    />
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-black dark:text-slate-300">EAN:</span>
                                    <input
                                      ref={(el) => { eanVariacoesInputRefs.current[idx] = el; }}
                                      type="text"
                                      value={opc.barcode || ''}
                                      placeholder="EAN / Código"
                                      onChange={(e) => handleAtualizarCampoOpcao(opc.id, 'barcode', e.target.value)}
                                      onBlur={(e) => handleConfirmarEanVariacao(opc.id, idx, e.target.value, false)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          handleConfirmarEanVariacao(opc.id, idx, e.currentTarget.value, true);
                                        }
                                      }}
                                      className={`w-28 bg-white dark:bg-[#000000] border rounded-lg px-2 py-1 text-xs font-mono font-semibold text-black dark:text-white focus:outline-none ${
                                        eanDuplicado
                                          ? 'border-rose-500 ring-1 ring-rose-500/40'
                                          : 'border-slate-200 dark:border-slate-800 focus:border-emerald-600'
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setScannerAlvo({
                                          tipo: 'variacao',
                                          id: opc.id,
                                          rotulo: opc.nome
                                        })
                                      }
                                      className="md:hidden p-1.5 rounded-lg bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 transition cursor-pointer shrink-0"
                                      title="Ler código de barras com a câmera"
                                    >
                                      <Camera className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm text-black dark:text-slate-300">Estoque:</span>
                                    <input
                                      type="number"
                                      min="0"
                                      value={opc.estoque}
                                      onChange={(e) => handleAtualizarEstoqueOpcao(opc.id, e.target.value)}
                                      className="w-16 bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-xs text-center font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                                    />
                                    <span className="text-sm text-black dark:text-slate-300">un</span>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleRemoverOpcao(opc.id)}
                                    className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                                    title="Remover opção"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                                {eanDuplicado && (
                                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                    EAN duplicado nesta grade
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="text-center p-4 bg-slate-50 dark:bg-[#000000] rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm leading-relaxed text-black dark:text-slate-300">
                        Nenhuma opção adicionada ainda. Digite uma opção acima (ex: Azul, P, Sabor Morango) e clique em Adicionar.
                      </div>
                    )}

                    {/* Resumo de Conferência de Estoque */}
                    {opcoesVariacao.length > 0 && (
                      <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                        <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            Soma do estoque das variações: <strong>{opcoesVariacao.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0)} un</strong>
                          </span>
                        </div>
                        <span className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-400 font-medium">
                          O estoque total do produto será sincronizado com {opcoesVariacao.reduce((acc, o) => acc + (Number(o.estoque) || 0), 0)} un
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* SEÇÃO 6: DIMENSÕES E PESO PARA FRETE (IA / CORREIOS / JADLOG) */}
          {tipoItem !== 'servico' && (
            <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-4 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>6. Dimensões e Peso para Envio (Melhor Envio / Correios / Jadlog)</span>
                  </h2>
                  <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                    Preenchido automaticamente pela Rubi IA. Usado para cotação exata de frete e emissão de etiquetas.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={detectandoDimensoes}
                  onClick={async () => {
                    if (!nome.trim() && !descricao.trim()) {
                      mostrarAviso('Por favor, informe o Nome ou Descrição do produto para que a IA possa estimar as medidas e o peso.', 'Identificação do Produto');
                      return;
                    }

                    setDetectandoDimensoes(true);
                    try {
                      const catNome = categorias.find(c => c.id === categoriaId)?.nome;
                      const res = await estimarDimensoesEPesoProduto(nome, descricao, catNome, loja);

                      if (res.peso_kg != null) setPesoKg(String(res.peso_kg));
                      if (res.altura_cm != null) setAlturaCm(String(res.altura_cm));
                      if (res.largura_cm != null) setLarguraCm(String(res.largura_cm));
                      if (res.comprimento_cm != null) setComprimentoCm(String(res.comprimento_cm));

                      mostrarSucesso('Medidas e peso de envio preenchidos com sucesso pela IA!');
                    } catch (err: any) {
                      logger.error('ProdutoCadastro', 'estimar_medidas', err, { loja_id: loja?.id });
                      setPesoKg(prev => prev || '0.35');
                      setAlturaCm(prev => prev || '4');
                      setLarguraCm(prev => prev || '12');
                      setComprimentoCm(prev => prev || '17');
                      mostrarSucesso('Medidas padrão de envio aplicadas com sucesso!');
                    } finally {
                      setDetectandoDimensoes(false);
                    }
                  }}
                  className="hubi-btn-neutral inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-900/50 text-xs font-bold transition shadow-xs cursor-pointer self-start sm:self-auto group disabled:opacity-50"
                  title="Detectar ou estimar medidas e peso com inteligência artificial"
                >
                  {detectandoDimensoes ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 animate-spin shrink-0" />
                      <span>Estimando com IA...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 group-hover:scale-110 transition shrink-0" />
                      <span>Auto-detectar com IA</span>
                      <span className="text-[9px] bg-emerald-200 dark:bg-emerald-500/30 text-emerald-900 dark:text-emerald-200 px-1.5 py-0.2 rounded-full font-black">
                        IA
                      </span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-black dark:text-slate-200">Peso (kg)</label>
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">Balança</span>
                  </div>
                  <input
                    type="number"
                    step="0.001"
                    min="0.01"
                    placeholder="Ex: 0.350"
                    value={pesoKg}
                    onChange={(e) => setPesoKg(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Ex: 0.500 para 500g</span>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Altura (cm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    placeholder="Ex: 10"
                    value={alturaCm}
                    onChange={(e) => setAlturaCm(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Mínimo: 4 cm</span>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Largura (cm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    placeholder="Ex: 15"
                    value={larguraCm}
                    onChange={(e) => setLarguraCm(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Mínimo: 10 cm</span>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-semibold text-black dark:text-slate-200">Comprimento (cm)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    placeholder="Ex: 20"
                    value={comprimentoCm}
                    onChange={(e) => setComprimentoCm(e.target.value)}
                    className="w-full bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-800 focus:border-emerald-600 dark:focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none"
                  />
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Mínimo: 15 cm</span>
                </div>
              </div>
            </div>
          )}

          {tipoItem !== 'servico' && (
            <SecaoFiscalProduto
              lojaId={loja?.id}
              nomeProduto={nome}
              descricaoProduto={descricao}
              categoriaNome={contextoTaxonomia?.categoriaNome}
              codigoBarras={codigoBarras}
              unidadeMedida={tipoUnidade}
              dados={dadosFiscais}
              onChange={setDadosFiscais}
            />
          )}

          {/* SEÇÃO 7: CATÁLOGO ONLINE E DESTAQUE */}
          <div className="bg-white dark:bg-[#000000] border border-slate-200/80 dark:border-[#1E293B] rounded-2xl p-4 sm:p-6 md:p-8 space-y-4 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>7. Visibilidade no Catálogo Online</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center gap-3 p-3.5 bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-2xl cursor-pointer hover:border-emerald-500 dark:hover:border-emerald-500 transition">
                <input
                  type="checkbox"
                  checked={exibirCatalogo}
                  onChange={(e) => setExibirCatalogo(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-0"
                />
                <div>
                  <span className="font-bold text-sm text-black dark:text-slate-100 block">Exibir no Catálogo Online</span>
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Ficará visível para os clientes comprarem pelo link</span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3.5 bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-2xl cursor-pointer hover:border-amber-500 dark:hover:border-amber-500 transition">
                <input
                  type="checkbox"
                  checked={destaque}
                  onChange={(e) => setDestaque(e.target.checked)}
                  className="w-4 h-4 rounded text-amber-500 focus:ring-0"
                />
                <div>
                  <span className="font-bold text-sm text-black dark:text-slate-100 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                    <span>Destacar Produto na Vitrine</span>
                  </span>
                  <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">Aparecerá no topo da página de vendas</span>
                </div>
              </label>
            </div>

            {/* Switch: Exclusivo para Kit / Combo */}
            <label className="flex items-start gap-3 p-3.5 bg-slate-50 dark:bg-[#000000] border border-slate-200 dark:border-slate-800 rounded-2xl cursor-pointer hover:border-emerald-500 dark:hover:border-emerald-500 transition">
              <input
                type="checkbox"
                checked={exclusivoCombo}
                onChange={(e) => setExclusivoCombo(e.target.checked)}
                className="w-4 h-4 mt-0.5 rounded text-emerald-600 focus:ring-0 shrink-0"
              />
              <div>
                <span className="font-bold text-sm text-black dark:text-slate-100 block">
                  Exclusivo para Kit / Combo
                </span>
                <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                  Quando ativado, este item não aparece para venda avulsa no Catálogo Online nem no PDV, servindo apenas para compor combos.
                </span>
              </div>
            </label>
          </div>

          {/* Botão Secundário de Cancelamento no Rodapé */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={salvando}
              onClick={handleVoltarParaProdutos}
              className="sm:w-44 py-3 bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 font-bold rounded-xl shadow-xs transition-colors flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer"
            >
              <span>Cancelar</span>
            </button>
          </div>
        </form>
      </div>

      {/* Modal Radar de Preços de Mercado (IA) */}
      {modalRadarAberto && (
        <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
          <div className="bg-white dark:bg-[#000000] border border-slate-200 dark:border-[#1E293B] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden animate-in zoom-in-95 duration-150">
            {/* Header do Modal */}
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between gap-3 bg-white dark:bg-[#000000]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 dark:bg-emerald-500 flex items-center justify-center text-white shadow-sm shrink-0">
                  <Search className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                      Radar de Preços de Mercado
                    </h3>
                    <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30 px-2 py-0.5 rounded-full font-bold shrink-0">
                      Serper + Jev
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-md mt-0.5">
                    {nome
                      ? tipoItem === 'servico'
                        ? `Pesquisa regional de serviços para: "${nome}"`
                        : `Comparativo de concorrentes para: "${nome}"`
                      : 'Pesquisa de preços na internet'}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    {produtoCombinaComSegmentoLoja(nome, dadosMercado?.contextoPesquisa || contextoRadarTexto) && (
                      <span className="inline-flex items-center text-[11px] bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 px-2 py-0.5 rounded-lg font-medium max-w-full truncate">
                        {dadosMercado?.contextoPesquisa || contextoRadarTexto}
                      </span>
                    )}
                    {tipoItem === 'produto' &&
                      (dadosMercado?.volumetriaPesquisada || volumetriaAtivaRadar || extrairVolumetriaDoNome(nome)) && (
                        <span className="inline-flex items-center text-[11px] bg-emerald-300 text-black border border-emerald-400 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 px-2 py-0.5 rounded-lg font-bold shrink-0">
                          Medida: {dadosMercado?.volumetriaPesquisada || volumetriaAtivaRadar || extrairVolumetriaDoNome(nome)}
                        </span>
                      )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalRadarAberto(false)}
                className="hubi-btn-close-x p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#0D111A] text-slate-400 hover:text-slate-700 dark:hover:text-white transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo do Modal */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              {buscandoMercado ? (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <SpinnerPesquisandoIA
                    texto="Pesquisando"
                    subtexto={
                      tipoItem === 'servico'
                        ? `Pesquisando valores praticados por estabelecimentos na região para "${nome}"...`
                        : `Pesquisando cotações de concorrentes para "${nome}"...`
                    }
                  />
                </div>
              ) : erroMercado ? (
                <div className="p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-xl space-y-3 text-center">
                  <AlertCircle className="w-8 h-8 text-rose-500 dark:text-rose-400 mx-auto" />
                  <div>
                    <h4 className="font-bold text-xs text-rose-700 dark:text-rose-300">Não foi possível consultar os preços</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{erroMercado}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => buscarConcorrentesMercado(true)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Tentar Novamente
                  </button>
                </div>
              ) : dadosMercado ? (
                <>
                  {/* CARD DE RESUMO GERAL (MÉDIA & DESTAQUES) */}
                  {dadosMercado.totalPesquisados === 0 || dadosMercado.precoMedio <= 0 ? (
                    <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/20 text-center space-y-1.5">
                      <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 mx-auto" />
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        Nenhuma oferta unitária confiável encontrada para este item.
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Informe o preço manualmente ou tente atualizar a pesquisa.
                      </p>
                    </div>
                  ) : (
                  <>
                  <div className={`p-4 rounded-xl border space-y-3 shadow-xs ${
                    dadosMercado.totalPesquisados <= 1
                      ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300 dark:border-amber-700/60'
                      : 'bg-slate-50 dark:bg-[#000000] border-slate-200 dark:border-slate-800'
                  }`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className={`text-[10px] uppercase tracking-wider font-bold block ${
                          dadosMercado.totalPesquisados <= 1
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}>
                          {dadosMercado.totalPesquisados <= 1
                            ? 'Apenas 1 oferta localizada (baixa confiança)'
                            : tipoItem === 'servico'
                              ? 'Preço Médio na Região'
                              : 'Preço Médio de Mercado'}
                        </span>
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-0.5">
                          <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                            R$ {dadosMercado.precoMedio.toFixed(2)}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                            {dadosMercado.totalPesquisados <= 1
                              ? '(Confira o valor unitário antes de aplicar — pode ser pack ou fardo)'
                              : (dadosMercado.tipoItem || tipoItem) === 'servico'
                                ? `(Baseado em ${dadosMercado.totalPesquisados} estabelecimentos na região)`
                                : `(Baseado em ${dadosMercado.totalPesquisados} lojas)`}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAplicarPrecoMercado(dadosMercado.precoMedio)}
                        className={`px-4 py-2.5 rounded-xl font-semibold text-xs shadow-sm flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
                          dadosMercado.totalPesquisados <= 1
                            ? 'bg-white dark:bg-slate-900 border border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-300 hover:bg-amber-100/60'
                            : 'hubi-btn-cta bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <Zap className="w-4 h-4 fill-current" />
                        <span>
                          {dadosMercado.totalPesquisados <= 1
                            ? `Aplicar mesmo assim (R$ ${Math.floor(dadosMercado.precoMedio).toFixed(2)})`
                            : `Aplicar Preço Sugerido (R$ ${Math.floor(dadosMercado.precoMedio).toFixed(2)})`}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold">
                        <TrendingDown className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          Menor: <b>R$ {dadosMercado.menorPreco.toFixed(2)}</b> ({dadosMercado.menoresPrecos[0]?.loja || 'Concorrente'})
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-semibold">
                        <TrendingUp className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          Maior: <b>R$ {dadosMercado.maiorPreco.toFixed(2)}</b> ({dadosMercado.maioresPrecos[0]?.loja || 'Concorrente'})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* DUAS COLUNAS: 5 MENORES VS 5 MAIORES PREÇOS */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* 5 MENORES PREÇOS */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400 px-1">
                        <span className="flex items-center gap-1.5">
                          <TrendingDown className="w-3.5 h-3.5" />
                          {dadosMercado.menoresPrecos.length > 0 ? `${dadosMercado.menoresPrecos.length} ` : ''}Menores Preços Localizados
                        </span>
                        <span className="text-[10px] text-slate-500 font-normal">Mais competitivos</span>
                      </div>

                      <div className="space-y-2">
                        {dadosMercado.menoresPrecos.length === 0 ? (
                          <div className="text-center py-6 text-slate-400 text-xs">Nenhum registro listado.</div>
                        ) : (
                          dadosMercado.menoresPrecos.map((item, idx) => (
                            <div
                              key={idx}
                              className="bg-slate-50 hover:bg-slate-100 dark:bg-[#000000] dark:hover:bg-[#0D111A] border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2 transition group"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <Store className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                  <h5 className="font-semibold text-xs text-slate-800 dark:text-slate-200 truncate">{item.loja}</h5>
                                  {/loja oficial da marca/i.test(item.tipo || '') && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 shrink-0">
                                      Fabricante / Oficial
                                    </span>
                                  )}
                                  {item.url && (
                                    <a
                                      href={item.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="Ver oferta na fonte"
                                      className="text-slate-400 hover:text-emerald-500 transition-colors shrink-0"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
                                  {item.tipo ||
                                    ((dadosMercado.tipoItem || tipoItem) === 'servico'
                                      ? /sal[aã]o|beleza|barbearia|est[eé]tica/i.test(segmentoLoja)
                                        ? 'Salão / Barbearia Local'
                                        : 'Estabelecimento Local'
                                      : 'Varejo')}
                                </span>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="font-bold text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 block">
                                  R$ {item.preco.toFixed(2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAplicarPrecoMercado(item.preco)}
                                  className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline mt-0.5 cursor-pointer block"
                                >
                                  Usar este
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* 5 MAIORES PREÇOS */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 px-1">
                        <span className="flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5" />
                          {dadosMercado.maioresPrecos.length > 0 ? `${dadosMercado.maioresPrecos.length} ` : ''}Maiores Preços Localizados
                        </span>
                        <span className="text-[10px] text-slate-500 font-normal">Teto de mercado</span>
                      </div>

                      <div className="space-y-2">
                        {dadosMercado.maioresPrecos.length === 0 ? (
                          <div className="text-center py-6 text-slate-400 text-xs">Nenhum registro listado.</div>
                        ) : (
                          dadosMercado.maioresPrecos.map((item, idx) => (
                            <div
                              key={idx}
                              className="bg-slate-50 hover:bg-slate-100 dark:bg-[#000000] dark:hover:bg-[#0D111A] border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2 transition group"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <Building2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                  <h5 className="font-semibold text-xs text-slate-800 dark:text-slate-200 truncate">{item.loja}</h5>
                                  {/loja oficial da marca/i.test(item.tipo || '') && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 shrink-0">
                                      Fabricante / Oficial
                                    </span>
                                  )}
                                  {item.url && (
                                    <a
                                      href={item.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="Ver oferta na fonte"
                                      className="text-slate-400 hover:text-emerald-500 transition-colors shrink-0"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                </div>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
                                  {item.tipo ||
                                    ((dadosMercado.tipoItem || tipoItem) === 'servico'
                                      ? /sal[aã]o|beleza|barbearia|est[eé]tica/i.test(segmentoLoja)
                                        ? 'Salão / Barbearia Local'
                                        : 'Estabelecimento Local'
                                      : 'Varejo')}
                                </span>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200 block">
                                  R$ {item.preco.toFixed(2)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleAplicarPrecoMercado(item.preco)}
                                  className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 underline mt-0.5 cursor-pointer block"
                                >
                                  Usar este
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                  </>
                  )}
                </>
              ) : (
                <div className="text-center py-12 text-slate-500 dark:text-slate-400 space-y-2">
                  <Search className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
                  <p className="text-xs">Nenhuma pesquisa realizada ainda.</p>
                  <button
                    type="button"
                    onClick={() => buscarConcorrentesMercado(false)}
                    className="hubi-btn-cta px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition cursor-pointer shadow-sm"
                  >
                    Iniciar Pesquisa
                  </button>
                </div>
              )}
            </div>

            {/* Rodapé do Modal */}
            <div className="p-4 border-t border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#000000] flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {dadosMercado ? `Pesquisa atualizada em ${dadosMercado.dataConsulta}` : 'Inteligência de mercado integrada'}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => buscarConcorrentesMercado(true)}
                  disabled={buscandoMercado || !nome.trim()}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#0D111A] text-slate-700 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  title="Atualizar cotações de concorrentes"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${buscandoMercado ? 'animate-spin' : ''}`} />
                  <span>Atualizar Pesquisa</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalRadarAberto(false)}
                  className="hubi-btn-cta px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition cursor-pointer shadow-sm"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Gerenciar Categorias */}
      <ModalGerenciarCategorias
        isOpen={modalCategorias}
        onClose={() => setModalCategorias(false)}
        categorias={categorias}
        onCategoriasAtualizadas={carregarAux}
        onCategoriaCriada={(novaCat) => {
          setCategoriaId(novaCat.id);
        }}
      />

      {/* Modal Pesquisa de Fotos na Internet */}
      <ModalPesquisaFotosInternet
        isOpen={modalFotosInternetAberto}
        onClose={() => {
          setModalFotosInternetAberto(false);
          setNomeBuscaFotosOverride(null);
        }}
        nomeInicial={sanitizarNomeComercialProduto(nomeBuscaFotosOverride || nome)}
        codigoBarrasInicial={tipoItem === 'produto' ? codigoBarras : ''}
        fotosAtuaisCount={fotosUrls.length}
        maxFotos={7}
        fotoReferencia={fotoPrincipal || fotosUrls[0] || undefined}
        fotoReferenciaBase64={obterPayloadVisaoIAParaUrl(fotoPrincipal || fotosUrls[0])}
        segmentoLoja={segmentoLoja}
        especialidadeLoja={especialidadeLoja}
        loja={loja}
        lojaId={loja?.id}
        tipoItem={tipoItem}
        categoriaId={categoriaId}
        categoriasDisponiveis={categoriasPrincipais}
        categoriaNome={contextoTaxonomia.categoriaNome}
        subcategoriaNome={contextoTaxonomia.subcategoriaNome}
        grupoNome={contextoTaxonomia.grupoNome}
        trilhaCategoria={contextoTaxonomia.trilhaCategoria}
        onAlterarTipoItem={(novoTipo) => aplicarTipoItemNoFormulario(novoTipo)}
        onAlterarCategoria={(novaCatId) => {
          setCategoriaId(novaCatId);
          setSubcategoriaId('');
          setSubSubcategoriaId('');
        }}
        onAbrirConfiguracaoChave={() => setModalOnboardingSerpApiAberto(true)}
        onAdicionarFotos={async (novas) => {
          const urlsValidas: string[] = [];
          const externasParaEspelhar: string[] = [];

          for (const urlItem of novas) {
            const limpa = String(urlItem || '').trim();
            if (!limpa) continue;
            if (ehUrlStorageProjeto(limpa) || limpa.startsWith('data:image/')) {
              urlsValidas.push(limpa);
            } else {
              externasParaEspelhar.push(limpa);
            }
          }

          if (externasParaEspelhar.length > 0 && loja?.id) {
            try {
              setFazendoUploadFoto(true);
              setUploadStatusMsg('Salvando fotos na galeria...');
              const { urlsSalvas } = await espelharLoteObrigatorioNoStorage(
                externasParaEspelhar.map((u) => ({ imageUrl: u })),
                loja.id,
                id
              );
              urlsValidas.push(...urlsSalvas);
            } finally {
              setFazendoUploadFoto(false);
              setUploadStatusMsg('');
            }
          }

          if (urlsValidas.length === 0) return;

          setFotosUrls(prev => {
            const combinadas = [...prev];
            for (const n of urlsValidas) {
              if (!combinadas.includes(n) && combinadas.length < 7) {
                combinadas.push(n);
              }
            }
            return combinadas;
          });
          const primeira = !fotoPrincipal ? urlsValidas[0] : fotoPrincipal;
          if (!fotoPrincipal && urlsValidas[0]) {
            setFotoPrincipal(urlsValidas[0]);
          }
          // Pré-carrega no cache para que 'Preencher Ficha a partir da Foto' seja instantâneo (< 2s)
          if (primeira && !fotoVisaoIACache.has(primeira)) {
            comprimirImagemParaIA(primeira)
              .then(res => {
                if (res.base64) {
                  fotoBase64Cache.set(primeira, `data:${res.mimeType};base64,${res.base64}`);
                  fotoVisaoIACache.set(primeira, {
                    base64Limpo: res.base64,
                    mimeType: res.mimeType || 'image/jpeg'
                  });
                }
              })
              .catch(() => {});
          }
        }}
      />

      {/* Modal Onboarding SerpApi (BYOK) */}
      <ModalOnboardingSerpApi
        isOpen={modalOnboardingSerpApiAberto}
        onClose={() => setModalOnboardingSerpApiAberto(false)}
        loja={loja}
        onChaveSalvaComSucesso={(novaChave) => {
          if (loja) {
            setLoja({
              ...loja,
              serper_api_key: novaChave
            });
          }
          setModalFotosInternetAberto(true);
        }}
      />

      {/* Modal de Dúvida / Seleção de Produto pela IA */}
      <ModalDuvidaProdutoIA
        isOpen={modalDuvidaAberto && opcoesDuvidaIA.length >= 2}
        onClose={() => setModalDuvidaAberto(false)}
        opcoes={opcoesDuvidaIA}
        fotoUrl={fotoPrincipal || fotosUrls[0]}
        loja={loja}
        onSelecionarOpcao={(opcaoEscolhida) => {
          void (async () => {
            medidaJaPerguntadaRef.current = true;
            const nomeHigienizado = sanitizarNomeComercialProduto(
              limparTermoBuscaComercial(opcaoEscolhida.nome, { paraTituloCandidato: true }) ||
                opcaoEscolhida.nome
            );
            const nomeRadarOpcao = (nome.trim() || nomeHigienizado || '').trim();
            const volumetriaOpcao =
              tipoItem === 'produto' ? extrairVolumetriaDoNome(nomeRadarOpcao) || undefined : undefined;
            let itensUnificados = Array.isArray(opcaoEscolhida.itens_radar) ? opcaoEscolhida.itens_radar : [];
            if (loja?.id && nomeRadarOpcao) {
              try {
                setAnalisandoIA(true);
                const resultadoUnificado = await pesquisarPrecosRadarUnificadoProxy({
                  nomeItem: nomeRadarOpcao,
                  marca: opcaoEscolhida.marca || undefined,
                  tipoItem,
                  volumetria: volumetriaOpcao,
                  categoriaNome: contextoTaxonomia.categoriaNome || opcaoEscolhida.categoria_sugerida,
                  subcategoriaNome: contextoTaxonomia.subcategoriaNome,
                  grupoNome: contextoTaxonomia.grupoNome,
                  trilhaCategoria: contextoTaxonomia.trilhaCategoria,
                  segmento: segmentoLoja,
                  especialidade: especialidadeLoja,
                  cidade: localizacaoLoja.cidade,
                  estado: localizacaoLoja.estado,
                  loja
                });
                if (resultadoUnificado.length > 0) {
                  itensUnificados = resultadoUnificado;
                }
              } catch {
                // Mantém os itens já descobertos no candidato em caso de falha na rede
              } finally {
                setAnalisandoIA(false);
              }
            }
            let opcaoComRadar: typeof opcaoEscolhida = {
              ...opcaoEscolhida,
              nome: nomeHigienizado,
              itens_radar: itensUnificados
            };
            if (itensUnificados.length > 0) {
              const dadosRadarCache = construirDadosMercadoDeItensRadar({
                nomeItem: nomeRadarOpcao,
                itensRadar: itensUnificados,
                tipoItem,
                volumetria: volumetriaOpcao,
                categoriaNome: contextoTaxonomia.categoriaNome || opcaoEscolhida.categoria_sugerida,
                subcategoriaNome: contextoTaxonomia.subcategoriaNome,
                grupoNome: contextoTaxonomia.grupoNome,
                trilhaCategoria: contextoTaxonomia.trilhaCategoria,
                segmento: segmentoLoja,
                especialidade: especialidadeLoja,
                cidade: localizacaoLoja.cidade,
                estado: localizacaoLoja.estado
              });
              if (dadosRadarCache && dadosRadarCache.totalPesquisados > 0) {
                setDadosMercado(dadosRadarCache);
                setVolumetriaAtivaRadar(volumetriaOpcao);
                opcaoComRadar = {
                  ...opcaoComRadar,
                  preco_venda_estimado: dadosRadarCache.precoMedio || opcaoComRadar.preco_venda_estimado,
                  dados_mercado: dadosRadarCache
                };
              }
            }

            await aplicarDadosSugeridosIA(opcaoComRadar, { preservarNome: false });
            setSucessoIAMsg(`✨ Produto preenchido com base na opção selecionada: "${opcaoEscolhida.nome}"!`);
            if (!ehEdicao) {
              const resDup = buscarProdutoDuplicado(produtosDaLoja, {
                nome: opcaoEscolhida.nome || '',
                codigoBarras: opcaoEscolhida.codigo_barras
              });
              if (resDup.encontrado && resDup.produto && resDup.motivo) {
                setDuplicadoModal({
                  produto: resDup.produto,
                  motivo: resDup.motivo,
                  origem: 'ia',
                  fotoCapturada: fotoPrincipal || fotosUrls[0]
                });
              }
            }
          })();
        }}
      />

      {/* Modal Anti-Duplicidade de Produto */}
      <ModalProdutoDuplicado
        isOpen={Boolean(duplicadoModal)}
        produtoExistente={duplicadoModal?.produto || null}
        motivo={duplicadoModal?.motivo || 'nome_similar'}
        categoriaNome={
          duplicadoModal?.produto?.categoria_id
            ? categorias.find(c => c.id === duplicadoModal.produto.categoria_id)?.nome
            : undefined
        }
        onAtualizarExistente={(prodExistente) => {
          const fotoNova = fotoPrincipal || fotosUrls[0] || duplicadoModal?.fotoCapturada;
          setDuplicadoModal(null);
          duplicidadeConfirmadaChaveRef.current = null;
          setTemAlteracoesNaoSalvas(false);
          try {
            sessionStorage.removeItem(CHAVE_RASCUNHO);
            sessionStorage.removeItem('hubi_origem_cadastro_produto');
          } catch {}
          navigate(`/products/edit/${prodExistente.id}`, {
            state: fotoNova ? { fotoParaReaproveitar: fotoNova } : undefined
          });
        }}
        onCadastrarNovo={() => {
          duplicidadeConfirmadaChaveRef.current = `${normalizarTextoProduto(nome)}::${codigoBarras.trim()}`;
          const origem = duplicadoModal?.origem;
          setDuplicadoModal(null);
          if (origem === 'salvar') {
            void executarSalvamentoProduto(true);
          }
        }}
        onCancelar={() => setDuplicadoModal(null)}
      />

      {/* Modal de Confirmação de Tipo do Item (Produto Físico vs Serviço) antes da IA / Fotos */}
      <ModalConfirmarTipoItemIA
        isOpen={acaoPendenteConfirmacaoTipo !== null}
        nomeItem={nome}
        onClose={() => setAcaoPendenteConfirmacaoTipo(null)}
        overlayId="modal-confirmar-tipo-item-ia-desktop"
        onSelecionarTipo={(tipoEscolhido) => {
          const acao = acaoPendenteConfirmacaoTipo;
          aplicarTipoItemNoFormulario(tipoEscolhido);
          setAcaoPendenteConfirmacaoTipo(null);
          if (acao === 'ia') {
            void handleExecutarPreenchimentoIA('preencher', tipoEscolhido);
          } else if (acao === 'fotos') {
            void executarAbrirPesquisaFotos({ tipoItemOverride: tipoEscolhido });
          }
        }}
      />

      {/* Modal de Volumetria / Tamanho antes do Radar de Preços, Fotos ou Sugestão IA */}
      <ModalVolumetriaProduto
        isOpen={acaoPendenteVolumetria !== null}
        nomeProduto={nome}
        categoriaNome={contextoTaxonomia.categoriaNome}
        acaoDestino={acaoPendenteVolumetria?.acao || 'radar'}
        overlayId="modal-volumetria-produto-desktop"
        onClose={() => {
          medidaJaPerguntadaRef.current = true; // 🔴 [INCLUSÃO] Pular uma vez evita reabertura no mesmo cadastro
          setAcaoPendenteVolumetria(null);
        }}
        onConfirmar={({ medida, ehUnidadePadrao, adicionarAoNome }) => {
          const pendente = acaoPendenteVolumetria;
          medidaJaPerguntadaRef.current = true; // 🔴 [INCLUSÃO] Nunca reabre nos próximos botões deste cadastro
          setAcaoPendenteVolumetria(null);
          if (!pendente) return;

          const ehUnidadeUnitaria = ehUnidadePadrao || ehValorUnidadePadrao(medida); // 🔴 [INCLUSÃO]
          const volumetriaLimpa = ehUnidadeUnitaria ? undefined : medida; // 🔴 [INCLUSÃO] Não anexa '1 Unidade' na busca
          const nomeBaseLimpo = removerSufixoUnidadePadrao(nome); // 🔴 [INCLUSÃO]
          const nomeAtualizado =
            adicionarAoNome && !ehUnidadeUnitaria
              ? aplicarVolumetriaNoNome(nomeBaseLimpo, medida)
              : nomeBaseLimpo; // 🔴 [ALTERAÇÃO]

          if (nomeAtualizado !== nome) { // 🔴 [ALTERAÇÃO]
            setNome(nomeAtualizado);
          }

          if (pendente.acao === 'radar') {
            void handleAbrirRadarPrecos({
              nomeOverride: nomeAtualizado,
              volumetriaOverride: volumetriaLimpa, // 🔴 [ALTERAÇÃO]
              pularVolumetria: true // 🔴 [INCLUSÃO]
            });
          } else if (pendente.acao === 'fotos') {
            const nomeParaFotos = !ehUnidadeUnitaria
              ? aplicarVolumetriaNoNome(nomeBaseLimpo, medida)
              : nomeBaseLimpo; // 🔴 [ALTERAÇÃO]
            void executarAbrirPesquisaFotos({
              nomeOverride: nomeParaFotos,
              pularVolumetria: true
            });
          } else {
            void handleExecutarPreenchimentoIA(pendente.modoAcao, pendente.tipoItemEfetivo, {
              nomeOverride: nomeAtualizado,
              volumetriaOverride: volumetriaLimpa, // 🔴 [ALTERAÇÃO]
              pularVolumetria: true // 🔴 [INCLUSÃO]
            });
          }
        }}
      />

      {/* Modal Câmera Ao Vivo In-App Unificado (WebRTC Stream - Anti-OOM no Mobile) */}
      <ModalCameraCapturaMobile
        isOpen={modalCameraAoVivoAberto}
        onClose={() => {
          capturaCameraParaIARef.current = false;
          setModalCameraAoVivoAberto(false);
        }}
        onCapturar={handleFotoCapturadaCamera}
        titulo="Câmera do Produto"
        subtitulo="Enquadre o produto na guia"
        overlayId="modal-camera-cadastro-produto"
      />

      {/* Modal de Divergência Preventiva de Preço de Kit / Combo */}
      <ModalDivergenciaPrecoCombo
        isOpen={modalDivergenciaPrecoComboAberto}
        onCancelar={() => setModalDivergenciaPrecoComboAberto(false)}
        onManterPreco={() => {
          setModalDivergenciaPrecoComboAberto(false);
          void executarSalvamentoProduto(false, { ignorarDivergenciaPrecoCombo: true });
        }}
        onUsarPrecoCalculado={() => {
          const precoCalc = totaisReferenciaCombo.precoAvulsoTotal;
          const custoCalc = totaisReferenciaCombo.custoTotal;
          setPrecoVendaVarejo(precoCalc.toFixed(2));
          if (custoCalc > 0) {
            setPrecoCusto(custoCalc.toFixed(2));
          }
          setModalDivergenciaPrecoComboAberto(false);
          void executarSalvamentoProduto(false, {
            ignorarDivergenciaPrecoCombo: true,
            precoVendaOverride: precoCalc,
            precoCustoOverride: custoCalc > 0 ? custoCalc : undefined
          });
        }}
        precoInformado={parseFloat(String(precoVendaVarejo || '0').replace(',', '.')) || 0}
        precoCalculado={totaisReferenciaCombo.precoAvulsoTotal}
        custoReferencia={totaisReferenciaCombo.custoTotal}
        salvando={salvando}
      />

      {/* Modal de Edição Ampliada da Descrição Comercial */}
      <ModalEditorDescricaoComercial
        isOpen={modalEditorDescricaoAberto}
        onClose={() => setModalEditorDescricaoAberto(false)}
        valorAtual={descricao}
        nomeItem={nome}
        tipoItem={tipoItem === 'servico' ? 'servico' : 'produto'}
        melhorandoIA={melhorandoDescricaoIA}
        onAplicar={(novoTexto) => {
          descricaoEditadaManualRef.current = true;
          setDescricao(novoTexto);
        }}
        onMelhorarComIA={async (rascunhoAtual) => {
          descricaoEditadaManualRef.current = true;
          await handleMelhorarDescricaoComIA(rascunhoAtual);
        }}
      />

      {/* Modal de Leitura de Código de Barras via Câmera */}
      <ModalLeitorCodigoBarras
        isOpen={Boolean(scannerAlvo)}
        onClose={() => setScannerAlvo(null)}
        tituloContexto={scannerAlvo?.tipo === 'variacao' ? scannerAlvo.rotulo : 'Produto Principal'}
        onBarcodeDetected={(codigoLido) => {
          const limpo = codigoLido.trim();
          if (!limpo || !scannerAlvo) return;
          if (scannerAlvo.tipo === 'produto') {
            setCodigoBarras(limpo);
          } else {
            const idxVar = opcoesVariacao.findIndex((o) => o.id === scannerAlvo.id);
            handleConfirmarEanVariacao(scannerAlvo.id, idxVar >= 0 ? idxVar : 0, limpo, false);
          }
          setScannerAlvo(null);
        }}
      />

      {/* Overlay com Spinner circular e "Pesquisando" centralizado durante operações de IA */}
      {analisandoIA && (
        <SpinnerPesquisandoIA
          fullScreen
          texto="Pesquisando"
          subtexto="Processando com Inteligência Artificial..."
        />
      )}
    </div>
  );
};
