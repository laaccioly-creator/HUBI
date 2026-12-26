import React, { useState, useEffect, useMemo } from 'react';
import {
  FolderTree,
  Ruler,
  Truck,
  Percent,
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  Save,
  AlertCircle,
  HelpCircle,
  Calculator,
  ArrowRight,
  Sparkles,
  Phone,
  Mail,
  FileText,
  Layers,
  X,
  Loader2,
  Check,
  CreditCard,
  Banknote,
  Zap,
  ArrowLeft,
  Navigation,
  Globe,
  ExternalLink,
  MessageSquare,
  Store,
  PackageCheck,
  Box,
  CornerDownRight,
  Tags,
  Image as ImageIcon,
  Upload,
  Scissors,
  Package
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { Categoria, Fornecedor, UnidadeMedida, FormaPagamento, TipoPagamento, FormaEntrega, TipoEntrega, Produto } from '../types';
import {
  obterArvoreCategorias,
  obterCategoriaPaiId,
  obterNivelCategoria,
  salvarVinculoCategoriaPaiLocal,
  obterSubcategoriaIdProduto,
  obterSubSubcategoriaIdProduto
} from '../utils/categoriasHierarquia';
import { AppEntrega, Transportadora } from '../types/shipping';
import { ShippingOrchestrator } from '../services/shippingOrchestrator';
import { SyncService } from '../services/syncService';
import { MobileHeader } from './layout/MobileHeader';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { ModalConfirmacaoExclusao } from './ModalConfirmacaoExclusao';
import { ModalPesquisaFotosInternet } from './ModalPesquisaFotosInternet';
import { uploadImagemComprimidaStorage } from '../utils/storageUpload';
import { espelharImagemParaStorage } from '../services/imagemStorageService';
import { obterNomeSegmentoLoja } from '../services/geminiService';
import { formatarMoeda } from '../utils/formatters';

export const UNIDADES_PADRAO: Array<{ sigla: string; nome: string; permite_fracionado: boolean; padrao?: boolean }> = [
  { sigla: 'un', nome: 'Unidade', permite_fracionado: false, padrao: true },
  { sigla: 'kg', nome: 'Quilograma', permite_fracionado: true },
  { sigla: 'g', nome: 'Grama', permite_fracionado: true },
  { sigla: 'l', nome: 'Litro', permite_fracionado: true },
  { sigla: 'ml', nome: 'Mililitro', permite_fracionado: true },
  { sigla: 'cx', nome: 'Caixa', permite_fracionado: false },
  { sigla: 'pc', nome: 'Peça', permite_fracionado: false },
  { sigla: 'par', nome: 'Par', permite_fracionado: false },
  { sigla: 'm', nome: 'Metro', permite_fracionado: true },
  { sigla: 'cm', nome: 'Centímetro', permite_fracionado: true },
  { sigla: 'fd', nome: 'Fardo', permite_fracionado: false },
  { sigla: 'kit', nome: 'Kit', permite_fracionado: false },
  { sigla: 'dz', nome: 'Dúzia', permite_fracionado: false }
];

export const CadastrosAuxiliares: React.FC = () => {
  const { loja } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const permissions = usePermissions();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { mostrarSucesso, mostrarErro, mostrarAviso, setTemAlteracoesNaoSalvas, verificarSaidaComConfirmacao } = useFeedbackModal();

  const tiposVendaLoja = loja?.tipos_venda || loja?.configuracoes_extras?.tipos_venda_ativos;
  const atacadoHabilitado = tiposVendaLoja?.atacado !== false;
  const distribuidorHabilitado = tiposVendaLoja?.distribuidor !== false;

  useEffect(() => {
    if (!permissions.podeAcessarAuxiliares) {
      navigate('/pos');
    }
  }, [permissions.podeAcessarAuxiliares, navigate]);

  type AbaCadastro = 'categorias' | 'unidades' | 'fornecedores' | 'pagamentos' | 'precificacao' | 'formas_envio' | 'apps_corrida' | 'transportadoras';
  const [modalSecaoAberta, setModalSecaoAberta] = useState<AbaCadastro | null>(null);
  const [abaAtiva, setAbaAtiva] = useState<AbaCadastro>('categorias');
  const [busca, setBusca] = useState<string>('');
  const [drawerMenuAberto, setDrawerMenuAberto] = useState<boolean>(false);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const tabsValidas: AbaCadastro[] = ['categorias', 'unidades', 'fornecedores', 'pagamentos', 'precificacao', 'formas_envio', 'apps_corrida', 'transportadoras'];
    if (tabParam === 'formas_envio') {
      navigate('/configuracoes/frete');
      return;
    }
    if (tabParam && tabsValidas.includes(tabParam as AbaCadastro)) {
      setModalSecaoAberta(tabParam as AbaCadastro);
      setAbaAtiva(tabParam as AbaCadastro);
    }
  }, [searchParams]);

  // Suporte a retorno automático para criação/edição de produto
  const origemParam = searchParams.get('origem');
  const rotaOrigem = origemParam === 'produto'
    ? (sessionStorage.getItem('hubi_origem_cadastro_produto') || '/products/create')
    : null;

  const handleVoltar = () => {
    if (rotaOrigem) {
      sessionStorage.removeItem('hubi_origem_cadastro_produto');
      navigate(rotaOrigem);
    } else {
      navigate(-1);
    }
  };

  // Estados de Dados
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [unidades, setUnidades] = useState<UnidadeMedida[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [formasPagamento, setFormasPagamento] = useState<FormaPagamento[]>([]);
  const [contagemProdutosCat, setContagemProdutosCat] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState<boolean>(true);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);

  // Regras de Precificação (Mutuamente exclusivos: Valor OU Quantidade)
  const [descontoAtacado, setDescontoAtacado] = useState<string>('20');
  const [tipoMinimoAtacado, setTipoMinimoAtacado] = useState<'valor' | 'quantidade'>('valor');
  const [valorMinimoAtacado, setValorMinimoAtacado] = useState<string>('1500.00');
  const [qtdTotalMinimaAtacado, setQtdTotalMinimaAtacado] = useState<string>('50');
  const [qtdMinimaSkuAtacado, setQtdMinimaSkuAtacado] = useState<string>('6');

  const [descontoAutoatacado, setDescontoAutoatacado] = useState<string>('25');
  const [tipoMinimoDistribuidor, setTipoMinimoDistribuidor] = useState<'valor' | 'quantidade'>('valor');
  const [valorMinimoAutoatacado, setValorMinimoAutoatacado] = useState<string>('3000.00');
  const [qtdTotalMinimaAutoatacado, setQtdTotalMinimaAutoatacado] = useState<string>('100');
  const [qtdMinimaSkuAutoatacado, setQtdMinimaSkuAutoatacado] = useState<string>('6');
  const [snapshotPrecificacaoInicial, setSnapshotPrecificacaoInicial] = useState<string>('');

  // Modais de Cadastro / Edição
  const [modalCategoriaAberta, setModalCategoriaAberta] = useState<boolean>(false);
  const [catEditando, setCatEditando] = useState<Categoria | null>(null);
  const [catPaiSelecionadaId, setCatPaiSelecionadaId] = useState<string>('');
  const [catModoModal, setCatModoModal] = useState<'nivel1' | 'nivel2' | 'nivel3'>('nivel1');
  const [catNome, setCatNome] = useState<string>('');
  const [catIcone, setCatIcone] = useState<string>('📦');
  const [catImagemUrl, setCatImagemUrl] = useState<string | null>(null);
  const [uploadingFotoCat, setUploadingFotoCat] = useState<boolean>(false);
  const [modalFotoInternetCatAberto, setModalFotoInternetCatAberto] = useState<boolean>(false);
  const [inputSubcategoria, setInputSubcategoria] = useState<string>('');
  const [subcategoriasForm, setSubcategoriasForm] = useState<{ id?: string; nome: string; imagem_url?: string | null }[]>([]);
  const [idsSubcategoriasExcluidas, setIdsSubcategoriasExcluidas] = useState<string[]>([]);
  const [gruposRapidosForm, setGruposRapidosForm] = useState<string[]>([]);
  const inputGruposRef = React.useRef<HTMLInputElement>(null);

  const [modalUnidadeAberta, setModalUnidadeAberta] = useState<boolean>(false);
  const [unidadeEditando, setUnidadeEditando] = useState<UnidadeMedida | null>(null);
  const [unidadeSigla, setUnidadeSigla] = useState<string>('');
  const [unidadeNome, setUnidadeNome] = useState<string>('');
  const [unidadeFracionada, setUnidadeFracionada] = useState<boolean>(false);

  const [modalFornecedorAberta, setModalFornecedorAberta] = useState<boolean>(false);
  const [fornecedorEditando, setFornecedorEditando] = useState<Fornecedor | null>(null);
  const [fornNome, setFornNome] = useState<string>('');
  const [fornContato, setFornContato] = useState<string>('');
  const [fornDoc, setFornDoc] = useState<string>('');
  const [fornWhatsapp, setFornWhatsapp] = useState<string>('');
  const [fornEmail, setFornEmail] = useState<string>('');
  const [fornObs, setFornObs] = useState<string>('');

  const [modalPagamentoAberta, setModalPagamentoAberta] = useState<boolean>(false);
  const [pagEditando, setPagEditando] = useState<FormaPagamento | null>(null);
  const [pagNome, setPagNome] = useState<string>('');
  const [pagTipo, setPagTipo] = useState<TipoPagamento>('dinheiro');
  const [pagTaxaPercentual, setPagTaxaPercentual] = useState<string>('0');
  const [pagTaxaFixa, setPagTaxaFixa] = useState<string>('0');
  const [pagMaximoParcelas, setPagMaximoParcelas] = useState<string>('1');
  const [pagPrazoDias, setPagPrazoDias] = useState<string>('30');
  const [pagAtivo, setPagAtivo] = useState<boolean>(true);
  const [pagExibirCatalogo, setPagExibirCatalogo] = useState<boolean>(true);

  // 6. Formas de Envio (formas_entrega)
  const [formasEntrega, setFormasEntrega] = useState<FormaEntrega[]>([]);
  const [modalFormaAberta, setModalFormaAberta] = useState<boolean>(false);
  const [formaEditando, setFormaEditando] = useState<FormaEntrega | null>(null);
  const [formaNome, setFormaNome] = useState<string>('');
  const [formaTipo, setFormaTipo] = useState<TipoEntrega>('frota_propria');
  const [formaValorTaxa, setFormaValorTaxa] = useState<string>('0.00');
  const [formaRequerEntregador, setFormaRequerEntregador] = useState<boolean>(true);
  const [formaRequerRastreio, setFormaRequerRastreio] = useState<boolean>(false);
  const [formaRequerLinkRastreio, setFormaRequerLinkRastreio] = useState<boolean>(false);
  const [formaRequerPin, setFormaRequerPin] = useState<boolean>(false);

  // 7. Apps de Corrida (apps_entrega)
  const [appsEntrega, setAppsEntrega] = useState<AppEntrega[]>([]);
  const [modalAppAberta, setModalAppAberta] = useState<boolean>(false);
  const [appNome, setAppNome] = useState<string>('');

  // 8. Transportadoras Privadas (transportadoras)
  const [transportadoras, setTransportadoras] = useState<Transportadora[]>([]);
  const [modalTranspAberta, setModalTranspAberta] = useState<boolean>(false);
  const [transpEditando, setTranspEditando] = useState<Transportadora | null>(null);
  const [transpNome, setTranspNome] = useState<string>('');
  const [transpSite, setTranspSite] = useState<string>('');
  const [transpUrlRastreio, setTranspUrlRastreio] = useState<string>('');
  const [transpContato, setTranspContato] = useState<string>('');
  const [transpTelefone, setTranspTelefone] = useState<string>('');
  const [transpWhatsapp, setTranspWhatsapp] = useState<string>('');
  const [transpObservacoes, setTranspObservacoes] = useState<string>('');

  // Estado para Modal de Exclusão Padronizado (Design System HUBI)
  const [modalExclusaoConfig, setModalExclusaoConfig] = useState<{
    aberto: boolean;
    titulo: string;
    mensagem: string;
    itemNome?: string;
    descricao?: string;
    carregando: boolean;
    onConfirmar: () => Promise<void>;
  }>({
    aberto: false,
    titulo: 'Confirmar Exclusão',
    mensagem: '',
    carregando: false,
    onConfirmar: async () => {}
  });

  const fecharModalExclusao = () => {
    setModalExclusaoConfig(prev => ({ ...prev, aberto: false, carregando: false }));
  };

  // 1. Carregar Dados Iniciais
  const carregarDados = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);

      // Carregar Categorias
      const { data: catData } = await supabase
        .from('categorias')
        .select('*')
        .eq('loja_id', loja.id)
        .order('ordem_exibicao');
      if (catData) setCategorias(catData);

      // Carregar Formas de Pagamento
      const { data: fpsData } = await supabase
        .from('formas_pagamento')
        .select('*')
        .eq('loja_id', loja.id)
        .order('criado_em', { ascending: true });

      if (fpsData && fpsData.length > 0) {
        setFormasPagamento(fpsData);
      } else {
        const dados = await SyncService.baixarDadosParaOffline(loja.id);
        if (dados.formasPagamento) setFormasPagamento(dados.formasPagamento);
      }

      // Contagem deduplicada de produtos nos 3 níveis (Categoria > Subcategoria > Grupo)
      let prods: any[] | null = null;
      try {
        const resProds = await supabase
          .from('produtos')
          .select('id, categoria_id, subcategoria_id, sub_subcategoria_id')
          .eq('loja_id', loja.id);
        if (resProds.error) throw resProds.error;
        prods = resProds.data;
      } catch {
        try {
          const resProds2 = await supabase
            .from('produtos')
            .select('id, categoria_id, subcategoria_id')
            .eq('loja_id', loja.id);
          if (resProds2.error) throw resProds2.error;
          prods = resProds2.data;
        } catch {
          const resProdsFallback = await supabase
            .from('produtos')
            .select('id, categoria_id')
            .eq('loja_id', loja.id);
          prods = resProdsFallback.data;
        }
      }
      if (prods) {
        const catsBase = (catData || categorias) as Categoria[];
        const mapaPai = new Map<string, string | null>();
        catsBase.forEach((c) => {
          mapaPai.set(c.id, obterCategoriaPaiId(c, loja.id));
        });
        const conjuntos: Record<string, Set<string>> = {};
        const marcarComAncestrais = (catId: string | null | undefined, prodKey: string) => {
          let atual = catId || null;
          const visitados = new Set<string>();
          let passos = 0;
          while (atual && !visitados.has(atual) && passos < 4) {
            visitados.add(atual);
            if (!conjuntos[atual]) conjuntos[atual] = new Set<string>();
            conjuntos[atual].add(prodKey);
            atual = mapaPai.get(atual) || null;
            passos += 1;
          }
        };

        prods.forEach((p, idx) => {
          const prodKey = p.id || `idx-${idx}`;
          marcarComAncestrais(p.categoria_id, prodKey);
          const subId = p.subcategoria_id || (loja?.id ? obterSubcategoriaIdProduto(p as Produto, loja.id) : null);
          marcarComAncestrais(subId, prodKey);
          const subSubId = p.sub_subcategoria_id || (loja?.id ? obterSubSubcategoriaIdProduto(p as Produto, loja.id) : null);
          marcarComAncestrais(subSubId, prodKey);
        });

        const contagem: Record<string, number> = {};
        Object.entries(conjuntos).forEach(([catId, setIds]) => {
          contagem[catId] = setIds.size;
        });
        setContagemProdutosCat(contagem);
      }

      // Carregar Fornecedores
      const { data: fornData } = await supabase
        .from('fornecedores')
        .select('*')
        .eq('loja_id', loja.id)
        .order('nome');
      if (fornData) setFornecedores(fornData);

      // Carregar Unidades de Medida
      try {
        const { data: unData } = await supabase
          .from('unidades_medida')
          .select('*')
          .eq('loja_id', loja.id)
          .order('sigla');

        if (unData && unData.length > 0) {
          setUnidades(unData);
        } else {
          // Inicializar com padrões locais se não houver registros
          const defaultList: UnidadeMedida[] = UNIDADES_PADRAO.map((u, i) => ({
            id: `padrao_${u.sigla}_${i}`,
            loja_id: loja.id,
            sigla: u.sigla,
            nome: u.nome,
            permite_fracionado: u.permite_fracionado,
            padrao: u.padrao || false
          }));
          setUnidades(defaultList);
        }
      } catch (err) {
        console.warn('Tabela unidades_medida ainda não criada no Supabase, usando lista padrão.');
        setUnidades(
          UNIDADES_PADRAO.map((u, i) => ({
            id: `padrao_${u.sigla}_${i}`,
            loja_id: loja.id,
            sigla: u.sigla,
            nome: u.nome,
            permite_fracionado: u.permite_fracionado,
            padrao: u.padrao || false
          }))
        );
      }

      // Carregar Regras de Precificação
      const keyStorage = `hubi_regras_precificacao_${loja.id}`;
      const regrasSalvas = localStorage.getItem(keyStorage);
      let initDescAtacado = '20';
      let initTipoMinimoAtacado: 'valor' | 'quantidade' = 'valor';
      let initValorMinimoAtacado = '1500.00';
      let initQtdTotalMinimaAtacado = '50';
      let initQtdMinimaSkuAtacado = '6';

      let initDescAuto = '25';
      let initTipoMinimoDistribuidor: 'valor' | 'quantidade' = 'valor';
      let initValorMinimoAutoatacado = '3000.00';
      let initQtdTotalMinimaAutoatacado = '100';
      let initQtdMinimaSkuAutoatacado = '6';

      if (regrasSalvas) {
        try {
          const parsed = JSON.parse(regrasSalvas);
          if (parsed.descontoAtacado !== undefined) initDescAtacado = String(parsed.descontoAtacado);
          
          if (parsed.valorMinimoAtacado && Number(parsed.valorMinimoAtacado) > 0) {
            initTipoMinimoAtacado = 'valor';
            initValorMinimoAtacado = String(parsed.valorMinimoAtacado);
            initQtdTotalMinimaAtacado = '';
            initQtdMinimaSkuAtacado = '';
          } else if (parsed.qtdTotalMinimaAtacado && Number(parsed.qtdTotalMinimaAtacado) > 0) {
            initTipoMinimoAtacado = 'quantidade';
            initValorMinimoAtacado = '';
            initQtdTotalMinimaAtacado = String(parsed.qtdTotalMinimaAtacado);
            initQtdMinimaSkuAtacado = String(parsed.qtdMinimaSkuAtacado || '6');
          } else {
            initValorMinimoAtacado = String(parsed.valorMinimoAtacado ?? '1500.00');
            initQtdTotalMinimaAtacado = String(parsed.qtdTotalMinimaAtacado ?? '50');
            initQtdMinimaSkuAtacado = String(parsed.qtdMinimaSkuAtacado ?? '6');
          }

          if (parsed.descontoAutoatacado !== undefined) initDescAuto = String(parsed.descontoAutoatacado);
          
          if (parsed.valorMinimoAutoatacado && Number(parsed.valorMinimoAutoatacado) > 0) {
            initTipoMinimoDistribuidor = 'valor';
            initValorMinimoAutoatacado = String(parsed.valorMinimoAutoatacado);
            initQtdTotalMinimaAutoatacado = '';
            initQtdMinimaSkuAutoatacado = '';
          } else if (parsed.qtdTotalMinimaAutoatacado && Number(parsed.qtdTotalMinimaAutoatacado) > 0) {
            initTipoMinimoDistribuidor = 'quantidade';
            initValorMinimoAutoatacado = '';
            initQtdTotalMinimaAutoatacado = String(parsed.qtdTotalMinimaAutoatacado);
            initQtdMinimaSkuAutoatacado = String(parsed.qtdMinimaSkuAutoatacado || '6');
          } else {
            initValorMinimoAutoatacado = String(parsed.valorMinimoAutoatacado ?? '3000.00');
            initQtdTotalMinimaAutoatacado = String(parsed.qtdTotalMinimaAutoatacado ?? '100');
            initQtdMinimaSkuAutoatacado = String(parsed.qtdMinimaSkuAutoatacado ?? '6');
          }
        } catch (e) {
          // Ignora
        }
      } else {
        if (loja.desconto_padrao_atacado_percentual !== undefined && loja.desconto_padrao_atacado_percentual !== null) {
          initDescAtacado = String(loja.desconto_padrao_atacado_percentual);
        }
        if (loja.valor_minimo_padrao_atacado !== undefined && loja.valor_minimo_padrao_atacado !== null && Number(loja.valor_minimo_padrao_atacado) > 0) {
          initTipoMinimoAtacado = 'valor';
          initValorMinimoAtacado = String(loja.valor_minimo_padrao_atacado);
          initQtdTotalMinimaAtacado = '';
        } else if (loja.qtd_minima_padrao_atacado !== undefined && loja.qtd_minima_padrao_atacado !== null && Number(loja.qtd_minima_padrao_atacado) > 0) {
          initTipoMinimoAtacado = 'quantidade';
          initValorMinimoAtacado = '';
          initQtdTotalMinimaAtacado = String(loja.qtd_minima_padrao_atacado);
          initQtdMinimaSkuAtacado = String(loja.qtd_minima_sku_padrao_atacado || '6');
        }

        if (loja.desconto_padrao_autoatacado_percentual !== undefined && loja.desconto_padrao_autoatacado_percentual !== null) {
          initDescAuto = String(loja.desconto_padrao_autoatacado_percentual);
        }
        if (loja.valor_minimo_padrao_autoatacado !== undefined && loja.valor_minimo_padrao_autoatacado !== null && Number(loja.valor_minimo_padrao_autoatacado) > 0) {
          initTipoMinimoDistribuidor = 'valor';
          initValorMinimoAutoatacado = String(loja.valor_minimo_padrao_autoatacado);
          initQtdTotalMinimaAutoatacado = '';
        } else if (loja.qtd_minima_padrao_autoatacado !== undefined && loja.qtd_minima_padrao_autoatacado !== null && Number(loja.qtd_minima_padrao_autoatacado) > 0) {
          initTipoMinimoDistribuidor = 'quantidade';
          initValorMinimoAutoatacado = '';
          initQtdTotalMinimaAutoatacado = String(loja.qtd_minima_padrao_autoatacado);
          initQtdMinimaSkuAutoatacado = String(loja.qtd_minima_sku_padrao_autoatacado || '6');
        }
      }

      setDescontoAtacado(initDescAtacado);
      setTipoMinimoAtacado(initTipoMinimoAtacado);
      setValorMinimoAtacado(initValorMinimoAtacado);
      setQtdTotalMinimaAtacado(initQtdTotalMinimaAtacado);
      setQtdMinimaSkuAtacado(initQtdMinimaSkuAtacado);

      setDescontoAutoatacado(initDescAuto);
      setTipoMinimoDistribuidor(initTipoMinimoDistribuidor);
      setValorMinimoAutoatacado(initValorMinimoAutoatacado);
      setQtdTotalMinimaAutoatacado(initQtdTotalMinimaAutoatacado);
      setQtdMinimaSkuAutoatacado(initQtdMinimaSkuAutoatacado);

      setSnapshotPrecificacaoInicial(JSON.stringify({
        descontoAtacado: initDescAtacado,
        tipoMinimoAtacado: initTipoMinimoAtacado,
        valorMinimoAtacado: initValorMinimoAtacado,
        qtdTotalMinimaAtacado: initQtdTotalMinimaAtacado,
        qtdMinimaSkuAtacado: initQtdMinimaSkuAtacado,
        descontoAutoatacado: initDescAuto,
        tipoMinimoDistribuidor: initTipoMinimoDistribuidor,
        valorMinimoAutoatacado: initValorMinimoAutoatacado,
        qtdTotalMinimaAutoatacado: initQtdTotalMinimaAutoatacado,
        qtdMinimaSkuAutoatacado: initQtdMinimaSkuAutoatacado
      }));

      // Carregar Formas de Envio, Apps de Corrida e Transportadoras
      try {
        const [formas, apps, transps] = await Promise.all([
          ShippingOrchestrator.listarFormasEntrega(loja.id),
          ShippingOrchestrator.listarAppsEntrega(loja.id),
          ShippingOrchestrator.listarTransportadoras(loja.id)
        ]);
        setFormasEntrega(formas);
        setAppsEntrega(apps);
        setTransportadoras(transps);
      } catch (logErr) {
        console.warn('Erro ao carregar dados de logística em cadastros:', logErr);
      }
    } catch (err) {
      console.error('Erro ao carregar cadastros auxiliares:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarDados();
  }, [loja?.id]);

  const exibirAlertaSucesso = (msg: string) => {
    setMensagemSucesso(msg);
    setTimeout(() => setMensagemSucesso(null), 3500);
  };

  // ============================================================================
  // FUNÇÕES DE CATEGORIAS & SUBCATEGORIAS (3 NÍVEIS + BLOCOS VISUAIS)
  // ============================================================================
  const arvoreCategorias = useMemo(
    () => obterArvoreCategorias(categorias, loja?.id),
    [categorias, loja?.id]
  );

  const segmentoLoja = useMemo(() => obterNomeSegmentoLoja(loja), [loja]);

  const nivelAtualModalCat: 1 | 2 | 3 =
    catModoModal === 'nivel3' ? 3 : catModoModal === 'nivel2' ? 2 : 1;

  const renderIconeCategoria = (nome: string, className = 'w-5 h-5 text-emerald-700 dark:text-emerald-400') => {
    const n = (nome || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (
      n.includes('servic') ||
      n.includes('cort') ||
      n.includes('cabel') ||
      n.includes('barb') ||
      n.includes('salao') ||
      n.includes('manic') ||
      n.includes('pedic') ||
      n.includes('depil') ||
      n.includes('sobranc') ||
      n.includes('estetic') ||
      n.includes('reflex')
    ) {
      return <Scissors className={className} />;
    }
    if (
      n.includes('trat') ||
      n.includes('spa') ||
      n.includes('quim') ||
      n.includes('color') ||
      n.includes('hidrat') ||
      n.includes('esmal') ||
      n.includes('belez') ||
      n.includes('maqui')
    ) {
      return <Sparkles className={className} />;
    }
    return <Package className={className} />;
  };

  const handleUploadFotoCategoria = async (file?: File) => {
    if (!file || !loja?.id) return;
    try {
      setUploadingFotoCat(true);
      const url = await uploadImagemComprimidaStorage(loja.id, 'categorias', file, {
        maxDimension: 1024,
        quality: 0.8
      });
      setCatImagemUrl(url);
    } catch {
      mostrarErro('Não foi possível enviar a imagem selecionada. Tente novamente.', 'Erro no Upload');
    } finally {
      setUploadingFotoCat(false);
    }
  };

  const handleSelecionarFotoInternetCat = async (urls: string[]) => {
    const urlSelecionada = urls?.[0];
    setModalFotoInternetCatAberto(false);
    if (!urlSelecionada || !loja?.id) return;
    try {
      setUploadingFotoCat(true);
      const urlFinal = await espelharImagemParaStorage(urlSelecionada, loja.id);
      setCatImagemUrl(urlFinal);
    } catch {
      mostrarErro('Não foi possível aplicar a foto selecionada.', 'Erro na Foto');
    } finally {
      setUploadingFotoCat(false);
    }
  };

  const adicionarSubcategoriaChip = (e?: React.MouseEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    const raw = inputSubcategoria.trim();
    if (!raw) return;
    const nomes = raw.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    setSubcategoriasForm(prev => {
      const novos = [...prev];
      for (const n of nomes) {
        if (!novos.some(item => item.nome.toUpperCase() === n)) {
          novos.push({ nome: n });
        }
      }
      return novos;
    });
    setInputSubcategoria('');
  };

  const removerSubcategoriaChip = (idx: number) => {
    setSubcategoriasForm(prev => {
      const alvo = prev[idx];
      if (alvo?.id) {
        setIdsSubcategoriasExcluidas(ex => [...ex, alvo.id!]);
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const adicionarGrupoNaFilaRapida = (e?: React.MouseEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    const raw = catNome.trim();
    if (!raw) return;
    const nomes = raw.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    setGruposRapidosForm((prev) => {
      const novos = [...prev];
      for (const n of nomes) {
        if (!novos.includes(n)) novos.push(n);
      }
      return novos;
    });
    setCatNome('');
  };

  const abrirModalNovaCategoria = () => {
    setCatEditando(null);
    setCatModoModal('nivel1');
    setCatPaiSelecionadaId('');
    setCatNome('');
    setCatIcone('📦');
    setCatImagemUrl(null);
    setSubcategoriasForm([]);
    setInputSubcategoria('');
    setIdsSubcategoriasExcluidas([]);
    setGruposRapidosForm([]);
    setModalCategoriaAberta(true);
  };

  const abrirModalNovaSubcategoria = (catPai: Categoria) => {
    setCatEditando(null);
    setCatModoModal('nivel2');
    setCatPaiSelecionadaId(catPai.id);
    setCatNome('');
    setCatIcone('📦');
    setCatImagemUrl(null);
    setSubcategoriasForm([]);
    setInputSubcategoria('');
    setIdsSubcategoriasExcluidas([]);
    setGruposRapidosForm([]);
    setModalCategoriaAberta(true);
  };

  const abrirModalNovoGrupo = (subcategoria: Categoria) => {
    setCatEditando(null);
    setCatModoModal('nivel3');
    setCatPaiSelecionadaId(subcategoria.id);
    setCatNome('');
    setCatIcone('📦');
    setCatImagemUrl(null);
    setSubcategoriasForm([]);
    setInputSubcategoria('');
    setIdsSubcategoriasExcluidas([]);
    setGruposRapidosForm([]);
    setModalCategoriaAberta(true);
  };

  const abrirModalEditarCategoria = (cat: Categoria, focarGrupos = false) => {
    const paiId = obterCategoriaPaiId(cat, loja?.id) || '';
    const nivel = obterNivelCategoria(cat.id, categorias, loja?.id);
    setCatEditando(cat);
    setCatModoModal(nivel === 3 ? 'nivel3' : nivel === 2 ? 'nivel2' : 'nivel1');
    setCatPaiSelecionadaId(paiId);
    setCatNome(cat.nome);
    setCatIcone(cat.icone || '📦');
    setCatImagemUrl(cat.imagem_url || null);
    const filhas = categorias.filter(
      (c) => c.categoria_pai_id === cat.id || obterCategoriaPaiId(c, loja?.id) === cat.id
    );
    setSubcategoriasForm(
      nivel < 3 ? filhas.map((f) => ({ id: f.id, nome: f.nome, imagem_url: f.imagem_url || null })) : []
    );
    setInputSubcategoria('');
    setIdsSubcategoriasExcluidas([]);
    setGruposRapidosForm([]);
    setModalCategoriaAberta(true);
    if (focarGrupos) {
      window.setTimeout(() => {
        inputGruposRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        inputGruposRef.current?.focus();
      }, 120);
    }
  };

  const salvarCategoria = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id) return;

    // Bloqueio explícito contra criação de Nível 4
    if (catPaiSelecionadaId) {
      const nivelPai = obterNivelCategoria(catPaiSelecionadaId, categorias, loja.id);
      if (nivelPai >= 3) {
        mostrarAviso(
          'Não é possível criar um 4º nível. O limite máximo da hierarquia é de 3 níveis (Categoria > Subcategoria > Grupo).',
          'Limite de Hierarquia'
        );
        return;
      }
    }

    // Criação rápida de 1 ou mais grupos no Nível 3
    if (!catEditando && catModoModal === 'nivel3') {
      const nomesParaCriar = [...gruposRapidosForm];
      if (catNome.trim()) {
        catNome
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
          .forEach((n) => {
            if (!nomesParaCriar.includes(n)) nomesParaCriar.push(n);
          });
      }
      if (nomesParaCriar.length === 0 || !catPaiSelecionadaId) return;

      try {
        setSalvando(true);
        let ordemAtual = categorias.length > 0 ? Math.max(...categorias.map((c) => c.ordem_exibicao || 0)) + 1 : 1;
        for (const nomeGrupo of nomesParaCriar) {
          let { data: novoGrupo, error } = await supabase
            .from('categorias')
            .insert([{
              loja_id: loja.id,
              nome: nomeGrupo,
              icone: null,
              ordem_exibicao: ordemAtual++,
              ativo: true,
              categoria_pai_id: catPaiSelecionadaId
            }])
            .select()
            .single();
          if (error) {
            const fallback = await supabase
              .from('categorias')
              .insert([{
                loja_id: loja.id,
                nome: nomeGrupo,
                icone: null,
                ordem_exibicao: ordemAtual,
                ativo: true
              }])
              .select()
              .single();
            novoGrupo = fallback.data;
            error = fallback.error;
          }
          if (error) throw error;
          if (novoGrupo?.id) {
            salvarVinculoCategoriaPaiLocal(loja.id, novoGrupo.id, catPaiSelecionadaId);
          }
        }
        exibirAlertaSucesso(
          nomesParaCriar.length > 1
            ? `${nomesParaCriar.length} grupos criados com sucesso!`
            : 'Novo grupo criado com sucesso!'
        );
        setModalCategoriaAberta(false);
        setCatEditando(null);
        setCatPaiSelecionadaId('');
        setCatNome('');
        setCatImagemUrl(null);
        setGruposRapidosForm([]);
        setModalSecaoAberta('categorias');
        carregarDados();
      } catch (err: any) {
        mostrarErro(err.message || 'Tente novamente', 'Erro ao salvar grupo');
      } finally {
        setSalvando(false);
      }
      return;
    }

    if (!catNome.trim()) return;

    try {
      setSalvando(true);
      let categoriaSalvaId = catEditando?.id;
      const paiIdFinal = catPaiSelecionadaId || null;
      const imagemLimpa = catImagemUrl?.trim() || null;

      if (catEditando) {
        const { error } = await supabase
          .from('categorias')
          .update({
            nome: catNome.trim().toUpperCase(),
            icone: catEditando.icone || null,
            imagem_url: imagemLimpa,
            categoria_pai_id: paiIdFinal
          })
          .eq('id', catEditando.id)
          .eq('loja_id', loja.id);
        if (error) {
          const fallbackUpd = await supabase
            .from('categorias')
            .update({
              nome: catNome.trim().toUpperCase(),
              icone: catEditando.icone || null,
              imagem_url: imagemLimpa
            })
            .eq('id', catEditando.id)
            .eq('loja_id', loja.id);
          if (fallbackUpd.error) throw fallbackUpd.error;
        }
        salvarVinculoCategoriaPaiLocal(loja.id, catEditando.id, paiIdFinal);
        sessionStorage.setItem('hubi_recem_criado_categoria', catEditando.id);
        exibirAlertaSucesso('Alterações salvas com sucesso!');
      } else {
        const maxOrdem = categorias.length > 0 ? Math.max(...categorias.map(c => c.ordem_exibicao || 0)) + 1 : 1;
        let { data: novaCat, error } = await supabase
          .from('categorias')
          .insert([{
            loja_id: loja.id,
            nome: catNome.trim().toUpperCase(),
            icone: null,
            imagem_url: imagemLimpa,
            ordem_exibicao: maxOrdem,
            ativo: true,
            categoria_pai_id: paiIdFinal
          }])
          .select()
          .single();
        if (error) {
          const fallbackIns = await supabase
            .from('categorias')
            .insert([{
              loja_id: loja.id,
              nome: catNome.trim().toUpperCase(),
              icone: null,
              imagem_url: imagemLimpa,
              ordem_exibicao: maxOrdem,
              ativo: true
            }])
            .select()
            .single();
          novaCat = fallbackIns.data;
          error = fallbackIns.error;
        }
        if (error) throw error;
        if (novaCat?.id) {
          categoriaSalvaId = novaCat.id;
          salvarVinculoCategoriaPaiLocal(loja.id, novaCat.id, paiIdFinal);
          sessionStorage.setItem('hubi_recem_criado_categoria', novaCat.id);
        }
        exibirAlertaSucesso(
          nivelAtualModalCat === 2
            ? 'Nova subcategoria criada com sucesso!'
            : 'Nova categoria criada com sucesso!'
        );
      }

      // Deletar do banco os filhos removidos durante edição (e seus eventuais descendentes)
      if (idsSubcategoriasExcluidas.length > 0) {
        const idsNetosRemovidos = categorias
          .filter((c) => {
            const p = obterCategoriaPaiId(c, loja.id);
            return Boolean(p && idsSubcategoriasExcluidas.includes(p));
          })
          .map((c) => c.id);
        if (idsNetosRemovidos.length > 0) {
          await supabase
            .from('categorias')
            .delete()
            .in('id', idsNetosRemovidos)
            .eq('loja_id', loja.id);
          idsNetosRemovidos.forEach((idN) => salvarVinculoCategoriaPaiLocal(loja.id, idN, null));
        }

        await supabase
          .from('categorias')
          .delete()
          .in('id', idsSubcategoriasExcluidas)
          .eq('loja_id', loja.id);
        idsSubcategoriasExcluidas.forEach((idF) => salvarVinculoCategoriaPaiLocal(loja.id, idF, null));
      }

      // Salvar filhas vinculadas apenas para Nível 1 e Nível 2 (Nível 4 bloqueado)
      if (nivelAtualModalCat < 3 && categoriaSalvaId) {
        const listaSubsParaSalvar = [...subcategoriasForm];
        if (inputSubcategoria.trim()) {
          const nomesExtras = inputSubcategoria
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);
          for (const n of nomesExtras) {
            if (!listaSubsParaSalvar.some((item) => item.nome.toUpperCase() === n)) {
              listaSubsParaSalvar.push({ nome: n });
            }
          }
        }

        for (const sub of listaSubsParaSalvar) {
          if (!sub.nome.trim()) continue;
          if (sub.id) {
            await supabase
              .from('categorias')
              .update({
                nome: sub.nome.trim().toUpperCase(),
                categoria_pai_id: categoriaSalvaId
              })
              .eq('id', sub.id)
              .eq('loja_id', loja.id);
            salvarVinculoCategoriaPaiLocal(loja.id, sub.id, categoriaSalvaId);
          } else {
            const { data: subCriada } = await supabase
              .from('categorias')
              .insert([{
                loja_id: loja.id,
                nome: sub.nome.trim().toUpperCase(),
                icone: null,
                categoria_pai_id: categoriaSalvaId,
                ativo: true
              }])
              .select()
              .single();
            if (subCriada?.id) {
              salvarVinculoCategoriaPaiLocal(loja.id, subCriada.id, categoriaSalvaId);
            }
          }
        }
      }

      setModalCategoriaAberta(false);
      setCatEditando(null);
      setCatPaiSelecionadaId('');
      setCatNome('');
      setCatIcone('📦');
      setCatImagemUrl(null);
      setSubcategoriasForm([]);
      setInputSubcategoria('');
      setIdsSubcategoriasExcluidas([]);
      setGruposRapidosForm([]);
      setModalSecaoAberta('categorias');
      carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar categoria:', err);
      mostrarErro(err.message || 'Tente novamente', 'Erro ao salvar categoria');
    } finally {
      setSalvando(false);
    }
  };

  const excluirCategoria = (cat: Categoria) => {
    if (!loja?.id) return;
    const filhas = categorias.filter(
      (c) => c.categoria_pai_id === cat.id || (loja?.id ? obterCategoriaPaiId(c, loja.id) === cat.id : false)
    );
    const idsFilhas = filhas.map((f) => f.id);
    const netas = categorias.filter((c) => {
      const p = obterCategoriaPaiId(c, loja.id);
      return Boolean(p && idsFilhas.includes(p));
    });
    const totalProds = contagemProdutosCat[cat.id] || 0;

    if (totalProds > 0) {
      mostrarAviso(
        `Não é possível excluir a categoria "${cat.nome}" pois ela ou suas subcategorias/grupos possuem ${totalProds} produto(s) vinculado(s). Reclassifique os produtos antes de excluir.`,
        'Categoria em Uso'
      );
      return;
    }

    setModalExclusaoConfig({
      aberto: true,
      titulo: filhas.length > 0 ? 'Excluir Categoria e Subníveis' : 'Excluir Categoria',
      itemNome: cat.nome,
      mensagem: `Deseja realmente excluir a categoria "${cat.nome}"${filhas.length > 0 ? ` e seus ${filhas.length + netas.length} subnível(eis)?` : '?' }`,
      descricao: 'Esta ação removerá a categoria do catálogo. Esta operação não poderá ser desfeita.',
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          const idsNetas = netas.map((n) => n.id);
          if (idsNetas.length > 0) {
            const { error: errNetas } = await supabase
              .from('categorias')
              .delete()
              .in('id', idsNetas)
              .eq('loja_id', loja.id);
            if (errNetas) throw errNetas;
          }
          if (idsFilhas.length > 0) {
            const { error: errFilhas } = await supabase
              .from('categorias')
              .delete()
              .in('id', idsFilhas)
              .eq('loja_id', loja.id);
            if (errFilhas) throw errFilhas;
          }
          const { error } = await supabase
            .from('categorias')
            .delete()
            .eq('id', cat.id)
            .eq('loja_id', loja.id);
          if (error) throw error;

          const idsParaExcluir = [cat.id, ...idsFilhas, ...idsNetas];
          idsParaExcluir.forEach((idEx) => salvarVinculoCategoriaPaiLocal(loja.id, idEx, null));
          exibirAlertaSucesso('Categoria removida com sucesso.');
          setCategorias(prev => prev.filter(c => !idsParaExcluir.includes(c.id)));
          fecharModalExclusao();
          setModalSecaoAberta('categorias');
        } catch (err: any) {
          mostrarErro(err.message, 'Erro ao excluir categoria');
          fecharModalExclusao();
        }
      }
    });
  };

  const excluirSubcategoriaIndividual = (sub: Categoria, nomePai: string) => {
    if (!loja?.id) return;
    const gruposFilhos = categorias.filter(
      (c) => obterCategoriaPaiId(c, loja.id) === sub.id
    );
    const totalProds = contagemProdutosCat[sub.id] || 0;
    if (totalProds > 0) {
      mostrarAviso(
        `Não é possível excluir "${sub.nome}" pois possui ${totalProds} produto(s) vinculado(s). Reclassifique os produtos antes de excluir.`,
        'Subnível em Uso'
      );
      return;
    }

    setModalExclusaoConfig({
      aberto: true,
      titulo: gruposFilhos.length > 0 ? 'Excluir Subcategoria e Grupos' : 'Excluir Subnível',
      itemNome: sub.nome,
      mensagem: `Deseja realmente excluir "${sub.nome}" vinculado a "${nomePai}"${gruposFilhos.length > 0 ? ` e seus ${gruposFilhos.length} grupo(s)` : ''}?`,
      descricao: 'Esta ação removerá este subnível do catálogo permanentemente.',
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          const idsFilhos = gruposFilhos.map((g) => g.id);
          if (idsFilhos.length > 0) {
            const { error: errFilhos } = await supabase
              .from('categorias')
              .delete()
              .in('id', idsFilhos)
              .eq('loja_id', loja.id);
            if (errFilhos) throw errFilhos;
          }
          const { error } = await supabase
            .from('categorias')
            .delete()
            .eq('id', sub.id)
            .eq('loja_id', loja.id);
          if (error) throw error;
          const idsExcluidos = [sub.id, ...idsFilhos];
          idsExcluidos.forEach((idEx) => salvarVinculoCategoriaPaiLocal(loja.id, idEx, null));
          exibirAlertaSucesso('Item removido com sucesso.');
          setCategorias(prev => prev.filter(c => !idsExcluidos.includes(c.id)));
          fecharModalExclusao();
          setModalSecaoAberta('categorias');
        } catch (err: any) {
          mostrarErro(err.message, 'Erro ao excluir subcategoria');
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE UNIDADES DE MEDIDA
  // ============================================================================
  const salvarUnidade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unidadeSigla.trim() || !unidadeNome.trim() || !loja?.id) return;

    const siglaLimpa = unidadeSigla.trim().toLowerCase();
    const nomeLimpo = unidadeNome.trim();

    try {
      setSalvando(true);
      if (unidadeEditando && !unidadeEditando.id.startsWith('padrao_')) {
        const { error } = await supabase
          .from('unidades_medida')
          .update({
            sigla: siglaLimpa,
            nome: nomeLimpo,
            permite_fracionado: unidadeFracionada
          })
          .eq('id', unidadeEditando.id)
          .eq('loja_id', loja.id);
        if (error) throw error;
      } else {
        try {
          const { error } = await supabase
            .from('unidades_medida')
            .insert([{
              loja_id: loja.id,
              sigla: siglaLimpa,
              nome: nomeLimpo,
              permite_fracionado: unidadeFracionada,
              padrao: false
            }]);
          if (error) throw error;
        } catch (dbErr) {
          console.warn('Fallback local para unidade de medida:', dbErr);
        }
      }

      sessionStorage.setItem('hubi_recem_criado_unidade', siglaLimpa);
      exibirAlertaSucesso('Unidade de medida salva com sucesso!');
      setModalUnidadeAberta(false);
      setUnidadeEditando(null);
      setUnidadeSigla('');
      setUnidadeNome('');
      setUnidadeFracionada(false);
      setModalSecaoAberta('unidades');
      carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar unidade:', err);
      mostrarErro(err.message || 'Tente novamente', 'Erro ao salvar unidade');
    } finally {
      setSalvando(false);
    }
  };

  const excluirUnidade = async (un: UnidadeMedida) => {
    if (un.sigla === 'un') {
      mostrarAviso('A unidade padrão "UN" (Unidade) não pode ser excluída.', 'Ação Não Permitida');
      return;
    }

    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Unidade de Medida',
      mensagem: 'Esta ação não poderá ser desfeita e removerá a unidade do sistema.',
      itemNome: `${un.sigla.toUpperCase()} - ${un.nome}`,
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          if (!un.id.startsWith('padrao_') && loja?.id) {
            await supabase.from('unidades_medida').delete().eq('id', un.id).eq('loja_id', loja.id);
          }
          setUnidades(prev => prev.filter(u => u.id !== un.id));
          setModalSecaoAberta('unidades');
          exibirAlertaSucesso('Unidade de medida removida.');
        } catch (err: any) {
          mostrarErro(err.message, 'Erro ao excluir unidade');
        } finally {
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE FORNECEDORES
  // ============================================================================
  const salvarFornecedor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fornNome.trim() || !loja?.id) return;

    try {
      setSalvando(true);
      const payload = {
        loja_id: loja.id,
        nome: fornNome.trim(),
        pessoa_contato: fornContato.trim() || null,
        numero_documento: fornDoc.trim() || null,
        whatsapp: fornWhatsapp.trim() || null,
        telefone: fornWhatsapp.trim() || null,
        email: fornEmail.trim() || null,
        observacoes: fornObs.trim() || null
      };

      if (fornecedorEditando) {
        const { error } = await supabase
          .from('fornecedores')
          .update(payload)
          .eq('id', fornecedorEditando.id)
          .eq('loja_id', loja.id);
        if (error) throw error;
        sessionStorage.setItem('hubi_recem_criado_fornecedor', fornecedorEditando.id);
        exibirAlertaSucesso('Fornecedor atualizado com sucesso!');
      } else {
        const { data: novoForn, error } = await supabase
          .from('fornecedores')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;
        if (novoForn?.id) {
          sessionStorage.setItem('hubi_recem_criado_fornecedor', novoForn.id);
        }
        exibirAlertaSucesso('Fornecedor cadastrado com sucesso!');
      }

      setModalFornecedorAberta(false);
      setFornecedorEditando(null);
      setFornNome('');
      setFornContato('');
      setFornDoc('');
      setFornWhatsapp('');
      setFornEmail('');
      setFornObs('');
      setModalSecaoAberta('fornecedores');
      carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar fornecedor:', err);
      mostrarErro(err.message || 'Tente novamente', 'Erro ao salvar fornecedor');
    } finally {
      setSalvando(false);
    }
  };

  const excluirFornecedor = async (forn: Fornecedor) => {
    if (!loja?.id) return;
    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Fornecedor',
      mensagem: 'Tem certeza que deseja remover este fornecedor? Esta ação não pode ser desfeita.',
      itemNome: forn.nome,
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          const { error } = await supabase
            .from('fornecedores')
            .delete()
            .eq('id', forn.id)
            .eq('loja_id', loja.id);
          if (error) throw error;
          exibirAlertaSucesso('Fornecedor removido com sucesso.');
          setFornecedores(prev => prev.filter(f => f.id !== forn.id));
          setModalSecaoAberta('fornecedores');
        } catch (err: any) {
          mostrarErro(err.message, 'Erro ao excluir fornecedor');
        } finally {
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE FORMAS DE PAGAMENTO
  // ============================================================================
  const abrirModalNovoPagamento = () => {
    setPagEditando(null);
    setPagNome('');
    setPagTipo('dinheiro');
    setPagTaxaPercentual('0');
    setPagTaxaFixa('0');
    setPagMaximoParcelas('1');
    setPagPrazoDias('30');
    setPagAtivo(true);
    setPagExibirCatalogo(true);
    setModalPagamentoAberta(true);
  };

  const abrirModalEditarPagamento = (fp: FormaPagamento) => {
    setPagEditando(fp);
    setPagNome(fp.nome);
    setPagTipo(fp.tipo);
    setPagTaxaPercentual(String(fp.taxa_percentual || 0));
    setPagTaxaFixa(String(fp.taxa_fixa || 0));
    setPagMaximoParcelas(String(fp.maximo_parcelas || 1));
    setPagPrazoDias(String(fp.prazo_dias || 30));
    setPagAtivo(fp.ativo ?? true);
    setPagExibirCatalogo(fp.exibir_catalogo ?? true);
    setModalPagamentoAberta(true);
  };

  const salvarFormaPagamento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pagNome.trim() || !loja?.id) return;

    try {
      setSalvando(true);
      const payload: any = {
        loja_id: loja.id,
        nome: pagNome.trim(),
        tipo: pagTipo,
        taxa_percentual: Number(pagTaxaPercentual) || 0,
        taxa_fixa: Number(pagTaxaFixa) || 0,
        maximo_parcelas: Number(pagMaximoParcelas) || 1,
        prazo_dias: pagTipo === 'fiado' ? (Number(pagPrazoDias) || 30) : null,
        ativo: pagAtivo,
        exibir_catalogo: pagExibirCatalogo
      };

      try {
        if (pagEditando && !pagEditando.id.startsWith('padrao_') && !pagEditando.id.startsWith('fp_')) {
          const { error } = await supabase
            .from('formas_pagamento')
            .update(payload)
            .eq('id', pagEditando.id)
            .eq('loja_id', loja.id);
          if (error) throw error;
          exibirAlertaSucesso('Forma de pagamento atualizada com sucesso!');
        } else {
          const { error } = await supabase
            .from('formas_pagamento')
            .insert([payload]);
          if (error) throw error;
          exibirAlertaSucesso('Nova forma de pagamento criada com sucesso!');
        }
      } catch (dbErr: any) {
        // Se a coluna prazo_dias ainda não foi adicionada no Supabase, tenta salvar sem a coluna para não quebrar a aplicação
        if (dbErr?.message?.includes('prazo_dias')) {
          delete payload.prazo_dias;
          if (pagEditando && !pagEditando.id.startsWith('padrao_') && !pagEditando.id.startsWith('fp_')) {
            const { error: errRetry } = await supabase
              .from('formas_pagamento')
              .update(payload)
              .eq('id', pagEditando.id)
              .eq('loja_id', loja.id);
            if (errRetry) throw errRetry;
            exibirAlertaSucesso('Forma de pagamento atualizada com sucesso!');
          } else {
            const { error: errRetry } = await supabase
              .from('formas_pagamento')
              .insert([payload]);
            if (errRetry) throw errRetry;
            exibirAlertaSucesso('Nova forma de pagamento criada com sucesso!');
          }
        } else {
          throw dbErr;
        }
      }

      setModalPagamentoAberta(false);
      setPagEditando(null);
      setModalSecaoAberta('pagamentos');
      carregarDados();
    } catch (err: any) {
      console.error('Erro ao salvar forma de pagamento:', err);
      mostrarErro(err.message || 'Tente novamente', 'Erro ao salvar forma de pagamento');
    } finally {
      setSalvando(false);
    }
  };

  const alternarStatusPagamento = async (fp: FormaPagamento) => {
    try {
      const novoStatus = !fp.ativo;
      setFormasPagamento(prev => prev.map(item => item.id === fp.id ? { ...item, ativo: novoStatus } : item));

      if (!fp.id.startsWith('padrao_') && !fp.id.startsWith('fp_')) {
        await supabase
          .from('formas_pagamento')
          .update({ ativo: novoStatus })
          .eq('id', fp.id)
          .eq('loja_id', loja?.id);
      }
      exibirAlertaSucesso(`Forma de pagamento ${novoStatus ? 'ativada' : 'desativada'}.`);
    } catch (err: any) {
      mostrarErro(err.message, 'Erro ao alterar status');
    }
  };

  const excluirFormaPagamento = async (fp: FormaPagamento) => {
    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Forma de Pagamento',
      mensagem: 'Esta forma de pagamento não estará mais disponível para novas vendas.',
      itemNome: fp.nome,
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          if (!fp.id.startsWith('padrao_') && !fp.id.startsWith('fp_')) {
            const { error } = await supabase
              .from('formas_pagamento')
              .delete()
              .eq('id', fp.id)
              .eq('loja_id', loja?.id);
            if (error) throw error;
          }
          setFormasPagamento(prev => prev.filter(item => item.id !== fp.id));
          setModalSecaoAberta('pagamentos');
          exibirAlertaSucesso('Forma de pagamento removida com sucesso.');
        } catch (err: any) {
          mostrarErro(err.message, 'Erro ao excluir forma de pagamento');
        } finally {
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE FORMAS DE ENVIO E ENTREGA (formas_entrega)
  // ============================================================================
  const abrirModalNovaForma = () => {
    setFormaEditando(null);
    setFormaNome('');
    setFormaTipo('frota_propria');
    setFormaValorTaxa('0.00');
    setFormaRequerEntregador(true);
    setFormaRequerRastreio(false);
    setFormaRequerLinkRastreio(false);
    setFormaRequerPin(false);
    setModalFormaAberta(true);
  };

  const abrirModalEditarForma = (forma: FormaEntrega) => {
    setFormaEditando(forma);
    setFormaNome(forma.nome);
    const tipoMapeado = (forma.tipo === 'proprio' ? 'frota_propria' : forma.tipo) as TipoEntrega;
    setFormaTipo(tipoMapeado);
    setFormaValorTaxa(forma.valor_taxa != null ? String(forma.valor_taxa) : '0.00');
    setFormaRequerEntregador(Boolean(forma.requer_entregador));
    setFormaRequerRastreio(Boolean(forma.requer_codigo_rastreio));
    setFormaRequerLinkRastreio(Boolean(forma.requer_link_rastreio));
    setFormaRequerPin(Boolean(forma.requer_pin));
    setModalFormaAberta(true);
  };

  const handleMudarTipoForma = (novoTipo: TipoEntrega) => {
    setFormaTipo(novoTipo);
    if (novoTipo === 'retirada') {
      setFormaRequerEntregador(false);
      setFormaRequerRastreio(false);
      setFormaRequerLinkRastreio(false);
      setFormaRequerPin(false);
    } else if (novoTipo === 'frota_propria' || novoTipo === 'motoboy' || novoTipo === 'proprio') {
      setFormaRequerEntregador(true);
      setFormaRequerRastreio(false);
      setFormaRequerLinkRastreio(false);
      setFormaRequerPin(false);
    } else if (novoTipo === 'app_entrega') {
      setFormaRequerEntregador(false);
      setFormaRequerRastreio(false);
      setFormaRequerLinkRastreio(true);
      setFormaRequerPin(true);
    } else if (novoTipo === 'correios' || novoTipo === 'transportadora') {
      setFormaRequerEntregador(false);
      setFormaRequerRastreio(true);
      setFormaRequerLinkRastreio(false);
      setFormaRequerPin(false);
    }
  };

  const salvarFormaEnvio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !formaNome.trim()) return;

    try {
      setSalvando(true);
      await ShippingOrchestrator.salvarFormaEntrega(loja.id, {
        ...(formaEditando?.id ? { id: formaEditando.id } : {}),
        loja_id: loja.id,
        nome: formaNome.trim(),
        tipo: formaTipo,
        valor_taxa: parseFloat(formaValorTaxa.replace(',', '.')) || 0,
        requer_entregador: Boolean(formaRequerEntregador),
        requer_codigo_rastreio: Boolean(formaRequerRastreio),
        requer_link_rastreio: Boolean(formaRequerLinkRastreio),
        requer_pin: Boolean(formaRequerPin),
        ativo: formaEditando ? formaEditando.ativo : true,
        atualizado_em: new Date().toISOString()
      });

      const lista = await ShippingOrchestrator.listarFormasEntrega(loja.id);
      setFormasEntrega(lista);
      setModalFormaAberta(false);
      setFormaEditando(null);
      setModalSecaoAberta('formas_envio');
      exibirAlertaSucesso(formaEditando ? 'Forma de envio atualizada com sucesso!' : 'Forma de envio cadastrada com sucesso!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar forma de envio.';
      mostrarErro(msg, 'Erro ao salvar forma de envio');
    } finally {
      setSalvando(false);
    }
  };

  const alternarStatusForma = async (forma: FormaEntrega) => {
    if (!loja?.id) return;
    try {
      const novoAtivo = !forma.ativo;
      setFormasEntrega(prev => prev.map(f => f.id === forma.id ? { ...f, ativo: novoAtivo } : f));
      await ShippingOrchestrator.alternarStatusFormaEntrega(forma.id, loja.id, novoAtivo);
      exibirAlertaSucesso(`Forma de envio ${novoAtivo ? 'ativada' : 'desativada'}.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao alterar status.';
      mostrarErro(msg, 'Erro ao alterar status');
      if (loja?.id) {
        const lista = await ShippingOrchestrator.listarFormasEntrega(loja.id);
        setFormasEntrega(lista);
      }
    }
  };

  const excluirForma = async (forma: FormaEntrega) => {
    if (!loja?.id) return;
    if (forma.tipo === 'retirada') {
      mostrarAviso('A modalidade de retirada não pode ser excluída.', 'Ação Não Permitida');
      return;
    }

    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Forma de Envio',
      mensagem: 'Tem certeza que deseja remover esta modalidade de entrega?',
      itemNome: forma.nome,
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          await ShippingOrchestrator.removerFormaEntrega(forma.id, loja.id);
          setFormasEntrega(prev => prev.filter(f => f.id !== forma.id));
          setModalSecaoAberta('formas_envio');
          exibirAlertaSucesso('Forma de envio removida com sucesso.');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Erro ao remover modalidade.';
          mostrarErro(msg, 'Erro ao excluir');
        } finally {
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE APLICATIVOS DE CORRIDA (apps_entrega)
  // ============================================================================
  const salvarAppCorrida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !appNome.trim()) return;

    try {
      setSalvando(true);
      await ShippingOrchestrator.criarAppEntrega(loja.id, appNome.trim());
      const lista = await ShippingOrchestrator.listarAppsEntrega(loja.id);
      setAppsEntrega(lista);
      setModalAppAberta(false);
      setAppNome('');
      setModalSecaoAberta('apps_corrida');
      exibirAlertaSucesso('Aplicativo de corrida cadastrado com sucesso!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao cadastrar aplicativo.';
      mostrarErro(msg, 'Erro ao cadastrar aplicativo');
    } finally {
      setSalvando(false);
    }
  };

  const alternarStatusApp = async (app: AppEntrega) => {
    if (!loja?.id) return;
    try {
      const novoAtivo = !app.ativo;
      setAppsEntrega(prev => prev.map(a => a.id === app.id ? { ...a, ativo: novoAtivo } : a));
      await ShippingOrchestrator.atualizarAppEntrega(app.id, loja.id, { ativo: novoAtivo });
      exibirAlertaSucesso(`Aplicativo ${novoAtivo ? 'ativado' : 'desativado'}.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar status.';
      mostrarErro(msg, 'Erro ao atualizar status');
    }
  };

  const excluirApp = async (app: AppEntrega) => {
    if (!loja?.id) return;
    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Aplicativo de Corrida',
      mensagem: 'Tem certeza que deseja remover este aplicativo de entrega rápida?',
      itemNome: app.nome,
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          await ShippingOrchestrator.excluirAppEntrega(app.id, loja.id);
          setAppsEntrega(prev => prev.filter(a => a.id !== app.id));
          setModalSecaoAberta('apps_corrida');
          exibirAlertaSucesso('Aplicativo excluído com sucesso!');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Erro ao excluir aplicativo.';
          mostrarErro(msg, 'Erro ao excluir aplicativo');
        } finally {
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE TRANSPORTADORAS (transportadoras)
  // ============================================================================
  const abrirModalNovaTransp = () => {
    setTranspEditando(null);
    setTranspNome('');
    setTranspSite('');
    setTranspUrlRastreio('');
    setTranspContato('');
    setTranspTelefone('');
    setTranspWhatsapp('');
    setTranspObservacoes('');
    setModalTranspAberta(true);
  };

  const abrirModalEditarTransp = (t: Transportadora) => {
    setTranspEditando(t);
    setTranspNome(t.nome || '');
    setTranspSite(t.site || '');
    setTranspUrlRastreio(t.url_rastreio || '');
    setTranspContato(t.pessoa_contato || '');
    setTranspTelefone(t.telefone || '');
    setTranspWhatsapp(t.whatsapp || '');
    setTranspObservacoes(t.observacoes || '');
    setModalTranspAberta(true);
  };

  const salvarTransportadora = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !transpNome.trim()) return;

    try {
      setSalvando(true);
      const dados = {
        nome: transpNome.trim(),
        site: transpSite.trim() || null,
        url_rastreio: transpUrlRastreio.trim() || null,
        pessoa_contato: transpContato.trim() || null,
        telefone: transpTelefone.trim() || null,
        whatsapp: transpWhatsapp.trim() || null,
        observacoes: transpObservacoes.trim() || null,
        ativo: transpEditando ? transpEditando.ativo : true
      };

      if (transpEditando) {
        await ShippingOrchestrator.atualizarTransportadora(transpEditando.id, loja.id, dados);
        exibirAlertaSucesso('Transportadora atualizada com sucesso!');
      } else {
        await ShippingOrchestrator.criarTransportadora(loja.id, dados);
        exibirAlertaSucesso('Transportadora cadastrada com sucesso!');
      }

      const lista = await ShippingOrchestrator.listarTransportadoras(loja.id);
      setTransportadoras(lista);
      setModalTranspAberta(false);
      setTranspEditando(null);
      setModalSecaoAberta('transportadoras');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar transportadora.';
      mostrarErro(msg, 'Erro ao salvar transportadora');
    } finally {
      setSalvando(false);
    }
  };

  const alternarStatusTransp = async (t: Transportadora) => {
    if (!loja?.id) return;
    try {
      const novoAtivo = !t.ativo;
      setTransportadoras(prev => prev.map(item => item.id === t.id ? { ...item, ativo: novoAtivo } : item));
      await ShippingOrchestrator.atualizarTransportadora(t.id, loja.id, { ativo: novoAtivo });
      exibirAlertaSucesso(`Transportadora ${novoAtivo ? 'ativada' : 'desativada'}.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao alterar status.';
      mostrarErro(msg, 'Erro ao alterar status');
    }
  };

  const excluirTransportadora = async (t: Transportadora) => {
    if (!loja?.id) return;
    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Transportadora',
      mensagem: 'Tem certeza que deseja remover esta empresa transportadora?',
      itemNome: t.nome,
      carregando: false,
      onConfirmar: async () => {
        try {
          setModalExclusaoConfig(prev => ({ ...prev, carregando: true }));
          await ShippingOrchestrator.excluirTransportadora(t.id, loja.id);
          setTransportadoras(prev => prev.filter(item => item.id !== t.id));
          setModalSecaoAberta('transportadoras');
          exibirAlertaSucesso('Transportadora removida com sucesso!');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Erro ao excluir transportadora.';
          mostrarErro(msg, 'Erro ao excluir transportadora');
        } finally {
          fecharModalExclusao();
        }
      }
    });
  };

  // ============================================================================
  // FUNÇÕES DE REGRAS DE PRECIFICAÇÃO
  // ============================================================================
  const salvarRegrasPrecificacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id) return;

    try {
      setSalvando(true);
      const descAtacadoNum = Number(descontoAtacado) || 0;
      const valAtacadoNum = tipoMinimoAtacado === 'valor' ? (Number(valorMinimoAtacado) || 0) : 0;
      const qtdTotAtacadoNum = tipoMinimoAtacado === 'quantidade' ? (Number(qtdTotalMinimaAtacado) || 0) : 0;
      const qtdSkuAtacadoNum = tipoMinimoAtacado === 'quantidade' ? (Number(qtdMinimaSkuAtacado) || 1) : 0;

      const descAutoNum = Number(descontoAutoatacado) || 0;
      const valAutoNum = tipoMinimoDistribuidor === 'valor' ? (Number(valorMinimoAutoatacado) || 0) : 0;
      const qtdTotAutoNum = tipoMinimoDistribuidor === 'quantidade' ? (Number(qtdTotalMinimaAutoatacado) || 0) : 0;
      const qtdSkuAutoNum = tipoMinimoDistribuidor === 'quantidade' ? (Number(qtdMinimaSkuAutoatacado) || 1) : 0;

      // 1. Salvar no localStorage para uso instantâneo pelo pricingEngine
      const keyStorage = `hubi_regras_precificacao_${loja.id}`;
      localStorage.setItem(
        keyStorage,
        JSON.stringify({
          descontoAtacado: descAtacadoNum,
          tipoMinimoAtacado,
          valorMinimoAtacado: valAtacadoNum,
          qtdTotalMinimaAtacado: qtdTotAtacadoNum,
          qtdMinimaSkuAtacado: qtdSkuAtacadoNum,

          descontoAutoatacado: descAutoNum,
          tipoMinimoDistribuidor,
          valorMinimoAutoatacado: valAutoNum,
          qtdTotalMinimaAutoatacado: qtdTotAutoNum,
          qtdMinimaSkuAutoatacado: qtdSkuAutoNum
        })
      );

      // 2. Atualizar na tabela lojas no Supabase
      try {
        await supabase
          .from('lojas')
          .update({
            desconto_padrao_atacado_percentual: descAtacadoNum,
            tipo_minimo_padrao_atacado: tipoMinimoAtacado,
            valor_minimo_padrao_atacado: valAtacadoNum,
            qtd_minima_padrao_atacado: qtdTotAtacadoNum,
            qtd_minima_sku_padrao_atacado: qtdSkuAtacadoNum,

            desconto_padrao_autoatacado_percentual: descAutoNum,
            tipo_minimo_padrao_autoatacado: tipoMinimoDistribuidor,
            valor_minimo_padrao_autoatacado: valAutoNum,
            qtd_minima_padrao_autoatacado: qtdTotAutoNum,
            qtd_minima_sku_padrao_autoatacado: qtdSkuAutoNum
          })
          .eq('id', loja.id);
      } catch (e) {
        console.warn('Colunas de desconto na tabela lojas não disponíveis ainda no schema.', e);
      }

      exibirAlertaSucesso('Regras de precificação salvas com sucesso!');
      setSnapshotPrecificacaoInicial(snapshotPrecificacaoAtual);
      setModalSecaoAberta('precificacao');
    } catch (err: any) {
      mostrarErro(err.message, 'Erro ao salvar regras');
    } finally {
      setSalvando(false);
    }
  };

  const snapshotPrecificacaoAtual = useMemo(() => {
    return JSON.stringify({
      descontoAtacado,
      tipoMinimoAtacado,
      valorMinimoAtacado,
      qtdTotalMinimaAtacado,
      qtdMinimaSkuAtacado,
      descontoAutoatacado,
      tipoMinimoDistribuidor,
      valorMinimoAutoatacado,
      qtdTotalMinimaAutoatacado,
      qtdMinimaSkuAutoatacado
    });
  }, [
    descontoAtacado,
    tipoMinimoAtacado,
    valorMinimoAtacado,
    qtdTotalMinimaAtacado,
    qtdMinimaSkuAtacado,
    descontoAutoatacado,
    tipoMinimoDistribuidor,
    valorMinimoAutoatacado,
    qtdTotalMinimaAutoatacado,
    qtdMinimaSkuAutoatacado
  ]);

  const isDirtyPrecificacao = Boolean(modalSecaoAberta === 'precificacao' && snapshotPrecificacaoInicial && snapshotPrecificacaoAtual !== snapshotPrecificacaoInicial);
  const isDirtyCategoria = modalCategoriaAberta && Boolean(
    catEditando
      ? catNome.trim() !== (catEditando.nome || '').trim() ||
        (catImagemUrl || null) !== (catEditando.imagem_url || null) ||
        inputSubcategoria.trim().length > 0 ||
        idsSubcategoriasExcluidas.length > 0 ||
        gruposRapidosForm.length > 0 ||
        subcategoriasForm.some((s: any) => !s.id)
      : Boolean(catNome.trim() || catImagemUrl || inputSubcategoria.trim() || gruposRapidosForm.length > 0 || subcategoriasForm.length > 0)
  );
  const isDirtyUnidade = modalUnidadeAberta && Boolean(
    unidadeEditando
      ? (unidadeSigla.trim() !== (unidadeEditando.sigla || '').trim() || unidadeNome.trim() !== (unidadeEditando.nome || '').trim() || unidadeFracionada !== Boolean(unidadeEditando.permite_fracionado))
      : (unidadeSigla.trim() || unidadeNome.trim() || unidadeFracionada)
  );
  const isDirtyFornecedor = modalFornecedorAberta && Boolean(
    fornecedorEditando
      ? (
          fornNome.trim() !== (fornecedorEditando.nome || '').trim() ||
          fornContato.trim() !== (fornecedorEditando.pessoa_contato || '').trim() ||
          fornDoc.trim() !== (fornecedorEditando.numero_documento || '').trim() ||
          fornWhatsapp.trim() !== (fornecedorEditando.whatsapp || '').trim() ||
          fornEmail.trim() !== (fornecedorEditando.email || '').trim() ||
          fornObs.trim() !== (fornecedorEditando.observacoes || '').trim()
        )
      : (fornNome.trim() || fornContato.trim() || fornDoc.trim() || fornWhatsapp.trim() || fornEmail.trim() || fornObs.trim())
  );
  const isDirtyPagamento = modalPagamentoAberta && Boolean(
    pagEditando
      ? (
          pagNome.trim() !== (pagEditando.nome || '').trim() ||
          pagTipo !== pagEditando.tipo ||
          pagTaxaPercentual.trim() !== String(pagEditando.taxa_percentual || 0).trim() ||
          pagTaxaFixa.trim() !== String(pagEditando.taxa_fixa || 0).trim() ||
          pagMaximoParcelas.trim() !== String(pagEditando.maximo_parcelas || 1).trim() ||
          pagPrazoDias.trim() !== String(pagEditando.prazo_dias || 30).trim() ||
          pagAtivo !== (pagEditando.ativo !== false) ||
          pagExibirCatalogo !== (pagEditando.exibir_catalogo !== false)
        )
      : (pagNome.trim() || pagTipo !== 'dinheiro')
  );

  const isDirtyFormaEnvio = modalFormaAberta && Boolean(
    formaEditando
      ? (
          formaNome.trim() !== (formaEditando.nome || '').trim() ||
          formaTipo !== ((formaEditando.tipo === 'proprio' ? 'frota_propria' : formaEditando.tipo) as TipoEntrega) ||
          formaValorTaxa.trim() !== String(formaEditando.valor_taxa ?? 0).trim() ||
          formaRequerEntregador !== Boolean(formaEditando.requer_entregador) ||
          formaRequerRastreio !== Boolean(formaEditando.requer_codigo_rastreio) ||
          formaRequerLinkRastreio !== Boolean(formaEditando.requer_link_rastreio) ||
          formaRequerPin !== Boolean(formaEditando.requer_pin)
        )
      : Boolean(formaNome.trim())
  );
  const isDirtyAppCorrida = modalAppAberta && Boolean(appNome.trim());
  const isDirtyTransportadora = modalTranspAberta && Boolean(
    transpEditando
      ? (
          transpNome.trim() !== (transpEditando.nome || '').trim() ||
          transpSite.trim() !== (transpEditando.site || '').trim() ||
          transpUrlRastreio.trim() !== (transpEditando.url_rastreio || '').trim() ||
          transpContato.trim() !== (transpEditando.pessoa_contato || '').trim() ||
          transpTelefone.trim() !== (transpEditando.telefone || '').trim() ||
          transpWhatsapp.trim() !== (transpEditando.whatsapp || '').trim() ||
          transpObservacoes.trim() !== (transpEditando.observacoes || '').trim()
        )
      : Boolean(transpNome.trim())
  );

  const isDirtyGeral =
    isDirtyPrecificacao ||
    isDirtyCategoria ||
    isDirtyUnidade ||
    isDirtyFornecedor ||
    isDirtyPagamento ||
    isDirtyFormaEnvio ||
    isDirtyAppCorrida ||
    isDirtyTransportadora;

  useEffect(() => {
    setTemAlteracoesNaoSalvas(isDirtyGeral);
    return () => {
      setTemAlteracoesNaoSalvas(false);
    };
  }, [isDirtyGeral, setTemAlteracoesNaoSalvas]);

  // Handlers seguros de fechamento com verificação de dirty
  const fecharModalCategoria = () => {
    const fechar = () => {
      setModalCategoriaAberta(false);
      setCatEditando(null);
      setCatPaiSelecionadaId('');
      setCatNome('');
      setCatIcone('📦');
      setCatImagemUrl(null);
      setModalFotoInternetCatAberto(false);
      setSubcategoriasForm([]);
      setInputSubcategoria('');
      setIdsSubcategoriasExcluidas([]);
      setGruposRapidosForm([]);
      setModalSecaoAberta('categorias');
    };
    if (isDirtyCategoria) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalUnidade = () => {
    const fechar = () => {
      setModalUnidadeAberta(false);
      setUnidadeEditando(null);
      setUnidadeSigla('');
      setUnidadeNome('');
      setUnidadeFracionada(false);
      setModalSecaoAberta('unidades');
    };
    if (isDirtyUnidade) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalFornecedor = () => {
    const fechar = () => {
      setModalFornecedorAberta(false);
      setFornecedorEditando(null);
      setFornNome('');
      setFornContato('');
      setFornDoc('');
      setFornWhatsapp('');
      setFornEmail('');
      setFornObs('');
      setModalSecaoAberta('fornecedores');
    };
    if (isDirtyFornecedor) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalPagamento = () => {
    const fechar = () => {
      setModalPagamentoAberta(false);
      setPagEditando(null);
      setPagNome('');
      setPagTipo('dinheiro');
      setPagTaxaPercentual('0');
      setPagTaxaFixa('0');
      setPagMaximoParcelas('1');
      setPagPrazoDias('30');
      setPagAtivo(true);
      setPagExibirCatalogo(true);
      setModalSecaoAberta('pagamentos');
    };
    if (isDirtyPagamento) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalSecao = () => {
    const fechar = () => {
      setModalSecaoAberta(null);
      setBusca('');
    };
    if (modalSecaoAberta === 'precificacao' && isDirtyPrecificacao) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalForma = () => {
    const fechar = () => {
      setModalFormaAberta(false);
      setFormaEditando(null);
      setModalSecaoAberta('formas_envio');
    };
    if (isDirtyFormaEnvio) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalApp = () => {
    const fechar = () => {
      setModalAppAberta(false);
      setAppNome('');
      setModalSecaoAberta('apps_corrida');
    };
    if (isDirtyAppCorrida) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharModalTransp = () => {
    const fechar = () => {
      setModalTranspAberta(false);
      setTranspEditando(null);
      setModalSecaoAberta('transportadoras');
    };
    if (isDirtyTransportadora) {
      verificarSaidaComConfirmacao(fechar);
    } else {
      fechar();
    }
  };

  const fecharDrawerMenu = () => {
    setDrawerMenuAberto(false);
  };

  // Flag indicando se algum formulário filho ou confirmação de exclusão está ativo
  const temModalFilhoAberto = Boolean(
    modalExclusaoConfig.aberto ||
    modalCategoriaAberta ||
    modalUnidadeAberta ||
    modalFornecedorAberta ||
    modalPagamentoAberta ||
    modalFormaAberta ||
    modalAppAberta ||
    modalTranspAberta
  );

  // Tratamento de tecla Escape em pilha local (LIFO) para não colidir com o histórico do navegador
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;

      if (modalExclusaoConfig.aberto) {
        e.stopPropagation();
        fecharModalExclusao();
      } else if (modalCategoriaAberta) {
        e.stopPropagation();
        fecharModalCategoria();
      } else if (modalUnidadeAberta) {
        e.stopPropagation();
        fecharModalUnidade();
      } else if (modalFornecedorAberta) {
        e.stopPropagation();
        fecharModalFornecedor();
      } else if (modalPagamentoAberta) {
        e.stopPropagation();
        fecharModalPagamento();
      } else if (modalFormaAberta) {
        e.stopPropagation();
        fecharModalForma();
      } else if (modalAppAberta) {
        e.stopPropagation();
        fecharModalApp();
      } else if (modalTranspAberta) {
        e.stopPropagation();
        fecharModalTransp();
      } else if (drawerMenuAberto) {
        e.stopPropagation();
        fecharDrawerMenu();
      } else if (modalSecaoAberta) {
        e.stopPropagation();
        fecharModalSecao();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    modalExclusaoConfig.aberto,
    modalCategoriaAberta,
    modalUnidadeAberta,
    modalFornecedorAberta,
    modalPagamentoAberta,
    modalFormaAberta,
    modalAppAberta,
    modalTranspAberta,
    drawerMenuAberto,
    modalSecaoAberta,
    isDirtyCategoria,
    isDirtyUnidade,
    isDirtyFornecedor,
    isDirtyPagamento,
    isDirtyPrecificacao,
    isDirtyFormaEnvio,
    isDirtyAppCorrida,
    isDirtyTransportadora
  ]);

  // Registro na pilha global do modal da seção e do modal de categorias
  useRegisterOverlay(Boolean(modalSecaoAberta && !temModalFilhoAberto), fecharModalSecao, 'modal-secao-aux');
  useRegisterOverlay(modalCategoriaAberta, fecharModalCategoria, 'modal-categoria-aux', 'modal');

  // Filtros de busca (inclui Nível 1, Nível 2 e Nível 3)
  const categoriasPrincipaisFiltradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    if (!q) return arvoreCategorias;
    return arvoreCategorias.filter((pai) => {
      const matchPai = pai.nome.toLowerCase().includes(q);
      const matchFilhas = (pai.subcategorias || []).some(
        (f) =>
          f.nome.toLowerCase().includes(q) ||
          (f.subcategorias || []).some((g) => g.nome.toLowerCase().includes(q))
      );
      return matchPai || matchFilhas;
    });
  }, [arvoreCategorias, busca]);
  const categoriasFiltradas = categorias.filter(c =>
    c.nome.toLowerCase().includes(busca.toLowerCase())
  );
  const unidadesFiltradas = unidades.filter(u =>
    u.sigla.toLowerCase().includes(busca.toLowerCase()) ||
    u.nome.toLowerCase().includes(busca.toLowerCase())
  );
  const fornecedoresFiltrados = fornecedores.filter(f =>
    f.nome.toLowerCase().includes(busca.toLowerCase()) ||
    (f.pessoa_contato && f.pessoa_contato.toLowerCase().includes(busca.toLowerCase())) ||
    (f.whatsapp && f.whatsapp.includes(busca))
  );
  const formasPagamentoFiltradas = formasPagamento.filter(fp =>
    fp.nome.toLowerCase().includes(busca.toLowerCase()) ||
    fp.tipo.toLowerCase().includes(busca.toLowerCase())
  );
  const formasEntregaFiltradas = formasEntrega.filter(fe =>
    fe.nome.toLowerCase().includes(busca.toLowerCase()) ||
    fe.tipo.toLowerCase().includes(busca.toLowerCase())
  );
  const appsEntregaFiltrados = appsEntrega.filter(a =>
    a.nome.toLowerCase().includes(busca.toLowerCase())
  );
  const transportadorasFiltradas = transportadoras.filter(t =>
    t.nome.toLowerCase().includes(busca.toLowerCase()) ||
    (t.pessoa_contato && t.pessoa_contato.toLowerCase().includes(busca.toLowerCase())) ||
    (t.telefone && t.telefone.includes(busca)) ||
    (t.whatsapp && t.whatsapp.includes(busca))
  );

  // Lista padronizada dos 8 botões de Cadastros & Tabelas
  const itensMenuCadastros = [
    {
      id: 'categorias' as const,
      label: 'Categoria',
      icon: FolderTree,
      badge: `${categorias.length} ${categorias.length === 1 ? 'item' : 'itens'}`,
      descricao: 'Organize seu catálogo por departamentos e categorias'
    },
    {
      id: 'unidades' as const,
      label: 'Unidade de Medida',
      icon: Ruler,
      badge: `${unidades.length} ${unidades.length === 1 ? 'unidade' : 'unidades'}`,
      descricao: 'Unidades de venda (un, kg, g, l, cx, par, kit)'
    },
    {
      id: 'fornecedores' as const,
      label: 'Fornecedores',
      icon: Truck,
      badge: `${fornecedores.length} ${fornecedores.length === 1 ? 'parceiro' : 'parceiros'}`,
      descricao: 'Gestão de parceiros, contatos e faturamentos'
    },
    {
      id: 'pagamentos' as const,
      label: 'Forma de Pagamento',
      icon: CreditCard,
      badge: `${formasPagamento.length} ${formasPagamento.length === 1 ? 'forma' : 'formas'}`,
      descricao: 'PIX, dinheiro, cartões, maquininhas e taxas'
    },
    {
      id: 'apps_corrida' as const,
      label: 'Apps de Corrida',
      icon: Navigation,
      badge: `${appsEntrega.length} ${appsEntrega.length === 1 ? 'app' : 'apps'}`,
      descricao: 'Uber Flash, 99Entrega e Lalamove para despachos rápidos'
    },
    {
      id: 'transportadoras' as const,
      label: 'Transportadoras',
      icon: PackageCheck,
      badge: `${transportadoras.length} ${transportadoras.length === 1 ? 'empresa' : 'empresas'}`,
      descricao: 'Jadlog, Braspress, Total Express e rastreamento'
    }
  ];

  return (
    <div className="h-full w-full overflow-hidden select-none">
      {/* 1. VISÃO MOBILE EXCLUSIVA (TEMA DUAL VENDER PDV) */}
      <div className={`block md:hidden h-full flex flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden font-sans ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* Header Superior Mobile Unificado */}
        <MobileHeader
          titulo="Cadastros & Tabelas"
          subtitulo={rotaOrigem ? "Voltar ao Produto" : undefined}
          onVoltar={handleVoltar}
        />

        {/* Grade de Botões Mobile */}
        <div className="p-4 space-y-4 flex-1">
          <p className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Selecione uma opção para abrir o painel de gerenciamento correspondente:
          </p>
          <div className="grid grid-cols-2 gap-3">
            {itensMenuCadastros.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setBusca('');
                  setAbaAtiva(item.id);
                  setModalSecaoAberta(item.id);
                }}
                className={`p-4 rounded-2xl flex flex-col items-center justify-center text-center gap-2.5 transition shadow-xs cursor-pointer ${
                  isDark
                    ? 'bg-[#000000] border border-slate-700 hover:bg-slate-900 active:bg-slate-800 text-white'
                    : 'bg-white border-2 border-slate-300 hover:bg-slate-50 active:bg-slate-100 text-black'
                }`}
              >
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shadow-2xs">
                  <item.icon className="w-5 h-5" />
                </div>
                <span className={`font-black text-xs leading-tight ${isDark ? 'text-white' : 'text-black'}`}>
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2. VISÃO DESKTOP (PADRÃO VENDER PDV NOS TEMAS CLARO E ESCURO) */}
      <div className={`hidden md:flex flex-col h-full overflow-y-auto p-4 sm:p-6 lg:p-8 font-sans ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        <div className="max-w-6xl mx-auto w-full space-y-6">
          {/* HEADER DA PÁGINA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => verificarSaidaComConfirmacao(handleVoltar)}
                className={`p-2.5 rounded-2xl border transition cursor-pointer flex items-center gap-2 ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white'
                    : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'
                }`}
                title={rotaOrigem ? "Voltar ao Cadastro de Produto" : "Voltar"}
              >
                <ArrowLeft className="w-5 h-5" />
                {rotaOrigem && <span className="text-xs font-black text-emerald-500 pr-1">Voltar ao Produto</span>}
              </button>
              <div>
                <div className="flex items-center gap-2 text-emerald-500 font-bold text-xs uppercase tracking-wider mb-1">
                  <Layers className="w-4 h-4" />
                  <span>Cadastros Base & Parâmetros</span>
                </div>
                <h1 className={`text-2xl sm:text-3xl font-black ${isDark ? 'text-white' : 'text-black'}`}>Cadastros & Tabelas</h1>
                <p className={`text-sm leading-relaxed font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Gerencie categorias, unidades de medida, fornecedores, formas de pagamento e padronize regras da loja.
                </p>
              </div>
            </div>

            {mensagemSucesso && (
              <div className="inline-flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 px-4 py-2 rounded-2xl text-xs font-bold animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{mensagemSucesso}</span>
              </div>
            )}
          </div>

          {/* BOTÕES DE CADASTROS (GRADE HARMONIOSA DE 4 COLUNAS: 8 OPÇÕES) */}
          <div className="pt-6 sm:pt-8 max-w-6xl mx-auto w-full animate-in fade-in duration-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {itensMenuCadastros.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setBusca('');
                    setAbaAtiva(item.id);
                    setModalSecaoAberta(item.id);
                  }}
                  className={`p-5 sm:p-6 rounded-2xl border flex flex-col items-center justify-center text-center gap-3 transition-all duration-200 cursor-pointer group relative min-h-[175px] ${
                    isDark
                      ? 'bg-[#000000] border-slate-700 hover:border-emerald-500/60 hover:bg-slate-900/80 hover:shadow-xl hover:shadow-emerald-500/10 text-white'
                      : 'bg-white border-2 border-slate-300 hover:border-emerald-500/60 hover:bg-slate-50 hover:shadow-xl hover:shadow-emerald-500/10 text-black'
                  }`}
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 group-hover:bg-emerald-500/20 text-emerald-500 flex items-center justify-center transition-all group-hover:scale-110">
                    <item.icon className="w-6 h-6 sm:w-7 sm:h-7" />
                  </div>
                  <div>
                    <span className={`font-black text-sm sm:text-base group-hover:text-emerald-500 transition leading-tight block ${
                      isDark ? 'text-white' : 'text-black'
                    }`}>
                      {item.label}
                    </span>
                    <span className={`text-sm leading-relaxed font-medium mt-1.5 block line-clamp-2 ${
                      isDark ? 'text-slate-300' : 'text-black'
                    }`}>
                      {item.descricao}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL DA OPÇÃO SELECIONADA                                                */}
      {/* ========================================================================= */}
      {modalSecaoAberta && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-40 animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !temModalFilhoAberto) {
              setModalSecaoAberta(null);
              setBusca('');
            }
          }}
        >
          <div className={`w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            {/* CABEÇALHO DO MODAL */}
            <div className={`p-4 sm:p-6 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDark ? 'border-slate-800' : 'border-slate-200'
            }`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  {modalSecaoAberta === 'categorias' && <FolderTree className="w-5 h-5" />}
                  {modalSecaoAberta === 'unidades' && <Ruler className="w-5 h-5" />}
                  {modalSecaoAberta === 'fornecedores' && <Truck className="w-5 h-5" />}
                  {modalSecaoAberta === 'pagamentos' && <CreditCard className="w-5 h-5" />}
                  {modalSecaoAberta === 'precificacao' && <Percent className="w-5 h-5" />}
                  {modalSecaoAberta === 'formas_envio' && <Truck className="w-5 h-5" />}
                  {modalSecaoAberta === 'apps_corrida' && <Navigation className="w-5 h-5" />}
                  {modalSecaoAberta === 'transportadoras' && <PackageCheck className="w-5 h-5" />}
                </div>
                <div>
                  <h2 className={`text-base sm:text-lg font-black ${isDark ? 'text-white' : 'text-black'}`}>
                    {modalSecaoAberta === 'categorias' && 'Categorias'}
                    {modalSecaoAberta === 'unidades' && 'Unidades de Medida'}
                    {modalSecaoAberta === 'fornecedores' && 'Fornecedores'}
                    {modalSecaoAberta === 'pagamentos' && 'Formas de Pagamento'}
                    {modalSecaoAberta === 'precificacao' && 'Regras de Precificação'}
                    {modalSecaoAberta === 'formas_envio' && 'Formas de Envio e Entrega da Loja'}
                    {modalSecaoAberta === 'apps_corrida' && 'Aplicativos de Corrida & Entregas Rápidas'}
                    {modalSecaoAberta === 'transportadoras' && 'Transportadoras Privadas & Cargas'}
                  </h2>
                  <p className={`text-sm leading-relaxed font-semibold hidden sm:block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    {modalSecaoAberta === 'categorias' && 'Gerencie os departamentos e categorias do seu catálogo'}
                    {modalSecaoAberta === 'unidades' && 'Gerencie siglas e regras de fracionamento de medidas'}
                    {modalSecaoAberta === 'fornecedores' && 'Cadastre parceiros, contatos e faturamentos'}
                    {modalSecaoAberta === 'pagamentos' && 'Configure meios de recebimento, taxas e prazos'}
                    {modalSecaoAberta === 'precificacao' && 'Defina percentuais e mínimos para atacado e distribuidor'}
                    {modalSecaoAberta === 'formas_envio' && 'Cadastre e personalize os meios de entrega próprios ou parceiros oferecidos no checkout'}
                    {modalSecaoAberta === 'apps_corrida' && 'Cadastre os serviços de corrida usados nos despachos manuais (ex: Uber Flash, 99Entrega)'}
                    {modalSecaoAberta === 'transportadoras' && 'Cadastre empresas de logística parceiras com URLs de rastreamento direto e canais de contato'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {modalSecaoAberta === 'categorias' && (
                  <button
                    type="button"
                    onClick={abrirModalNovaCategoria}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Nova Categoria</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'unidades' && (
                  <button
                    type="button"
                    onClick={() => {
                      setUnidadeEditando(null);
                      setUnidadeSigla('');
                      setUnidadeNome('');
                      setUnidadeFracionada(false);
                      setModalUnidadeAberta(true);
                    }}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Nova Unidade</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'fornecedores' && (
                  <button
                    type="button"
                    onClick={() => {
                      setFornecedorEditando(null);
                      setFornNome('');
                      setFornContato('');
                      setFornDoc('');
                      setFornWhatsapp('');
                      setFornEmail('');
                      setFornObs('');
                      setModalFornecedorAberta(true);
                    }}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Novo Fornecedor</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'pagamentos' && (
                  <button
                    type="button"
                    onClick={abrirModalNovoPagamento}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Nova Forma</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'formas_envio' && (
                  <button
                    type="button"
                    onClick={abrirModalNovaForma}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Nova Forma de Envio</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'apps_corrida' && (
                  <button
                    type="button"
                    onClick={() => {
                      setAppNome('');
                      setModalAppAberta(true);
                    }}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Novo Aplicativo</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'transportadoras' && (
                  <button
                    type="button"
                    onClick={abrirModalNovaTransp}
                    className="hubi-btn-cta whitespace-nowrap inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 sm:bg-emerald-600 sm:hover:bg-emerald-700 sm:text-white sm:border-emerald-500 text-sm sm:text-xs font-black shadow-md transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Nova Transportadora</span>
                    <span className="sm:hidden">Novo</span>
                  </button>
                )}

                {modalSecaoAberta === 'precificacao' && (
                  <button
                    type="submit"
                    form="form-regras-precificacao"
                    disabled={!isDirtyPrecificacao || salvando}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                      isDirtyPrecificacao && !salvando
                        ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                    }`}
                  >
                    {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{salvando ? 'Salvando...' : 'Salvar Alterações'}</span>
                  </button>
                )}

                {rotaOrigem && (
                  <button
                    type="button"
                    onClick={handleVoltar}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      isDark
                        ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white'
                        : 'bg-white border-slate-300 hover:bg-slate-100 text-black'
                    }`}
                    title="Concluir e voltar ao cadastro do produto"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Voltar ao Produto</span>
                    <span className="sm:hidden">Produto</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (rotaOrigem) {
                      verificarSaidaComConfirmacao(handleVoltar);
                    } else {
                      fecharModalSecao();
                    }
                  }}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'text-slate-500 hover:text-black hover:bg-slate-100'
                  }`}
                  title={rotaOrigem ? "Voltar ao Produto" : "Fechar"}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* BARRA DE PESQUISA (QUANDO NÃO É PRECIFICAÇÃO) */}
            {modalSecaoAberta !== 'precificacao' && (
              <div className={`p-3 sm:px-6 border-b shrink-0 ${
                isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder={
                      modalSecaoAberta === 'categorias'
                        ? 'Buscar categoria por nome...'
                        : modalSecaoAberta === 'unidades'
                        ? 'Buscar por sigla ou nome...'
                        : modalSecaoAberta === 'fornecedores'
                        ? 'Buscar por nome, contato ou telefone...'
                        : modalSecaoAberta === 'pagamentos'
                        ? 'Buscar forma de pagamento...'
                        : modalSecaoAberta === 'formas_envio'
                        ? 'Buscar forma de envio por nome ou tipo...'
                        : modalSecaoAberta === 'apps_corrida'
                        ? 'Buscar aplicativo de corrida...'
                        : 'Buscar transportadora por nome, contato ou telefone...'
                    }
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    className={`w-full rounded-xl pl-10 pr-8 py-2 text-xs font-semibold focus:outline-none transition ${
                      isDark
                        ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                    }`}
                  />
                  {busca && (
                    <button
                      onClick={() => setBusca('')}
                      className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer transition ${
                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-black'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* CORPO DO MODAL (COM SCROLL) */}
            <div className={`flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:[scrollbar-width:auto] md:[&::-webkit-scrollbar]:auto p-4 sm:p-6 space-y-4 ${
              isDark ? 'bg-[#08131A]' : 'bg-slate-50/50'
            }`}>
              {/* 1. MODAL CATEGORIAS */}
              {modalSecaoAberta === 'categorias' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : categoriasPrincipaisFiltradas.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    Nenhuma categoria encontrada. Clique em <strong>Nova Categoria</strong> para adicionar.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {categoriasPrincipaisFiltradas.map((cat) => {
                      const subcategorias = cat.subcategorias || [];
                      const qtdProdsTotal = contagemProdutosCat[cat.id] || 0;
                      const qtdGruposNivel3 = subcategorias.reduce(
                        (acc, sub) => acc + (sub.subcategorias || []).length,
                        0
                      );

                      return (
                        <section
                          key={cat.id}
                          className={`rounded-2xl border overflow-hidden transition shadow-xs ${
                            isDark
                              ? 'bg-[#000000] border-slate-700'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          {/* Cabeçalho do Bloco (Categoria Raiz) */}
                          <div
                            className={`px-4 sm:px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              isDark
                                ? 'bg-slate-900/70 border-slate-800'
                                : 'bg-slate-50/80 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              {/* 🔴 [ALTERAÇÃO] Exibe miniatura da categoria inteira sem corte (object-contain) */}
                              {cat.imagem_url ? (
                                <img
                                  src={cat.imagem_url}
                                  alt={cat.nome}
                                  className="w-11 h-11 rounded-xl object-contain bg-slate-100/80 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                                  {renderIconeCategoria(cat.nome)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <h3
                                  className={`text-lg font-bold leading-tight break-words ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                  }`}
                                >
                                  {cat.nome}
                                </h3>
                                <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold mt-0.5 ${
                                  isDark ? 'text-slate-300' : 'text-slate-700'
                                }`}>
                                  <span>
                                    {subcategorias.length}{' '}
                                    {subcategorias.length === 1 ? 'subcategoria' : 'subcategorias'}
                                  </span>
                                  <span>•</span>
                                  <span>
                                    {qtdGruposNivel3} {qtdGruposNivel3 === 1 ? 'grupo' : 'grupos'}
                                  </span>
                                  <span>•</span>
                                  <span>
                                    {qtdProdsTotal} {qtdProdsTotal === 1 ? 'item' : 'itens'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <button
                                type="button"
                                onClick={() => abrirModalNovaSubcategoria(cat)}
                                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                  isDark
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500'
                                    : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
                                }`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Nova Subcategoria</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => abrirModalEditarCategoria(cat)}
                                className={`p-2 rounded-xl border transition cursor-pointer ${
                                  isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                                    : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
                                }`}
                                title={`Editar categoria "${cat.nome}"`}
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => excluirCategoria(cat)}
                                className={`p-2 rounded-xl border text-rose-600 dark:text-rose-400 transition cursor-pointer ${
                                  isDark
                                    ? 'bg-slate-800 hover:bg-rose-500/15 border-slate-700'
                                    : 'bg-slate-100 hover:bg-rose-50 border-slate-300'
                                }`}
                                title={`Excluir categoria "${cat.nome}"`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Corpo do Bloco: Grid de Cards Visuais ou Faixa Vazia Compacta */}
                          <div className="p-4 sm:p-5">
                            {subcategorias.length === 0 ? (
                              <div
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-dashed ${
                                  isDark
                                    ? 'bg-slate-900/40 border-slate-700 text-slate-300'
                                    : 'bg-slate-50 border-slate-300 text-slate-800'
                                }`}
                              >
                                <span className="text-xs sm:text-sm font-semibold">
                                  Nenhuma subcategoria cadastrada em <strong>{cat.nome}</strong>.
                                </span>
                                <button
                                  type="button"
                                  onClick={() => abrirModalNovaSubcategoria(cat)}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer self-start sm:self-auto ${
                                    isDark
                                      ? 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700'
                                      : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
                                  }`}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Adicionar primeira subcategoria</span>
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {subcategorias.map((sub) => {
                                  const qtdSub = contagemProdutosCat[sub.id] || 0;
                                  const gruposNivel3 = sub.subcategorias || [];
                                  const fotoSub = sub.imagem_url || cat.imagem_url || null;

                                  return (
                                    <div
                                      key={sub.id}
                                      className={`h-full rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                                        isDark
                                          ? 'bg-slate-900/60 border-slate-700 hover:border-emerald-500/60'
                                          : 'bg-white border-slate-200 hover:border-emerald-400 shadow-2xs'
                                      }`}
                                    >
                                      <div className="flex items-start gap-3">
                                        {/* 🔴 [ALTERAÇÃO] Exibe miniatura da subcategoria/grupo inteira sem corte (object-contain) */}
                                        {fotoSub ? (
                                          <img
                                            src={fotoSub}
                                            alt={sub.nome}
                                            className="w-14 h-14 rounded-xl object-contain bg-slate-100/80 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
                                          />
                                        ) : (
                                          <div className="w-14 h-14 rounded-xl bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                                            {renderIconeCategoria(sub.nome, 'w-6 h-6 text-emerald-700 dark:text-emerald-400')}
                                          </div>
                                        )}

                                        <div className="flex-1 min-w-0">
                                          <h4
                                            className={`text-sm font-semibold leading-snug line-clamp-3 break-normal ${
                                              isDark ? 'text-white' : 'text-slate-900'
                                            }`}
                                            title={sub.nome}
                                          >
                                            {sub.nome}
                                          </h4>
                                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                            <button
                                              type="button"
                                              onClick={() => abrirModalEditarCategoria(sub, true)}
                                              title="Ver e gerenciar grupos desta subcategoria"
                                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                                                isDark
                                                  ? 'bg-slate-800 hover:bg-emerald-500/20 text-emerald-300 border-slate-700 hover:border-emerald-500/50'
                                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200 hover:border-emerald-400'
                                              }`}
                                            >
                                              {gruposNivel3.length}{' '}
                                              {gruposNivel3.length === 1 ? 'grupo' : 'grupos'}
                                            </button>
                                            <span
                                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                                isDark
                                                  ? 'bg-slate-800 text-slate-200 border-slate-700'
                                                  : 'bg-slate-100 text-slate-800 border-slate-200'
                                              }`}
                                            >
                                              {qtdSub} {qtdSub === 1 ? 'item' : 'itens'}
                                            </span>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Rodapé de Ações do Card */}
                                      <div
                                        className={`pt-2.5 border-t flex items-center justify-between gap-2 ${
                                          isDark ? 'border-slate-800' : 'border-slate-100'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => abrirModalNovoGrupo(sub)}
                                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                                            isDark
                                              ? 'bg-slate-800 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-slate-700'
                                              : 'bg-transparent text-slate-700 border border-slate-200 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                                          }`}
                                          title={`Adicionar Grupo (3º nível) em "${sub.nome}"`}
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                          <span>Grupo</span>
                                        </button>

                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => abrirModalEditarCategoria(sub)}
                                            className={`p-1.5 rounded-xl border transition cursor-pointer ${
                                              isDark
                                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                                                : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
                                            }`}
                                            title={`Editar "${sub.nome}", foto e grupos`}
                                          >
                                            <Edit2 className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => excluirSubcategoriaIndividual(sub, cat.nome)}
                                            className={`p-1.5 rounded-xl border text-rose-600 dark:text-rose-400 transition cursor-pointer ${
                                              isDark
                                                ? 'bg-slate-800 hover:bg-rose-500/15 border-slate-700'
                                                : 'bg-slate-100 hover:bg-rose-50 border-slate-300'
                                            }`}
                                            title={`Excluir "${sub.nome}"`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )
              )}

              {/* 2. MODAL UNIDADES DE MEDIDA */}
              {modalSecaoAberta === 'unidades' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : unidadesFiltradas.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    Nenhuma unidade encontrada.
                  </div>
                ) : (
                  <div className={`rounded-2xl overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shadow-2xs border ${
                    isDark ? 'border-slate-700' : 'border-2 border-slate-300'
                  }`}>
                    <table className="w-full text-left text-sm">
                      <thead className={`font-black border-b uppercase text-xs tracking-wider ${
                        isDark ? 'bg-[#000000] text-slate-300 border-slate-800' : 'bg-slate-100 text-black border-slate-300'
                      }`}>
                        <tr>
                          <th className="p-2.5 sm:p-3.5 whitespace-nowrap">Sigla</th>
                          <th className="p-2.5 sm:p-3.5">Descrição</th>
                          <th className="hidden md:table-cell p-3.5">Permite Fracionado</th>
                          <th className="p-2.5 sm:p-3.5 text-right whitespace-nowrap">Ações</th>
                        </tr>
                      </thead>
                      <tbody className={`divide-y ${
                        isDark ? 'divide-slate-800 bg-[#000000]' : 'divide-slate-200 bg-white'
                      }`}>
                        {unidadesFiltradas.map((u) => (
                          <tr key={u.id} className={`transition ${isDark ? 'hover:bg-slate-900/60' : 'hover:bg-slate-50'}`}>
                            <td className="p-2.5 sm:p-3.5 font-mono font-bold text-emerald-500 whitespace-nowrap">
                              <span className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 font-mono">
                                {u.sigla.toUpperCase()}
                              </span>
                            </td>
                            <td className={`p-2.5 sm:p-3.5 font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                              {u.nome}
                            </td>
                            <td className="hidden md:table-cell p-3.5">
                              {u.permite_fracionado ? (
                                <span className="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded text-xs font-bold">
                                  Sim (decimais)
                                </span>
                              ) : (
                                <span className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                  isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-black'
                                }`}>
                                  Apenas Inteiro
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 sm:p-3.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUnidadeEditando(u);
                                    setUnidadeSigla(u.sigla);
                                    setUnidadeNome(u.nome);
                                    setUnidadeFracionada(u.permite_fracionado);
                                    setModalUnidadeAberta(true);
                                  }}
                                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                                  }`}
                                  title="Editar Unidade"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                {u.sigla !== 'un' && (
                                  <button
                                    type="button"
                                    onClick={() => excluirUnidade(u)}
                                    className={`p-1.5 rounded-lg text-rose-500 transition cursor-pointer ${
                                      isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'
                                    }`}
                                    title="Excluir Unidade"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {/* 3. MODAL FORNECEDORES */}
              {modalSecaoAberta === 'fornecedores' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : fornecedoresFiltrados.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    Nenhum fornecedor cadastrado. Clique em <strong>Novo Fornecedor</strong> para adicionar.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {fornecedoresFiltrados.map((forn) => (
                      <div
                        key={forn.id}
                        className={`p-4 rounded-2xl flex flex-col justify-between transition shadow-2xs group border ${
                          isDark
                            ? 'bg-[#000000] border-slate-700 hover:border-slate-600'
                            : 'bg-white border-2 border-slate-300 hover:border-slate-400'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className={`font-bold text-xs sm:text-sm group-hover:text-emerald-500 transition truncate ${
                                isDark ? 'text-white' : 'text-black'
                              }`}>
                                {forn.nome}
                              </h3>
                              {forn.pessoa_contato && (
                                <p className={`text-sm font-semibold flex items-center gap-1 mt-0.5 ${
                                  isDark ? 'text-slate-300' : 'text-slate-700'
                                }`}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                  Contato: {forn.pessoa_contato}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setFornecedorEditando(forn);
                                  setFornNome(forn.nome);
                                  setFornContato(forn.pessoa_contato || '');
                                  setFornDoc(forn.numero_documento || '');
                                  setFornWhatsapp(forn.whatsapp || forn.telefone || '');
                                  setFornEmail(forn.email || '');
                                  setFornObs(forn.observacoes || '');
                                  setModalFornecedorAberta(true);
                                }}
                                className={`p-1.5 rounded-lg transition cursor-pointer ${
                                  isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                                }`}
                                title="Editar Fornecedor"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => excluirFornecedor(forn)}
                                className={`p-1.5 rounded-lg text-rose-500 transition cursor-pointer ${
                                  isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'
                                }`}
                                title="Excluir Fornecedor"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className={`text-sm space-y-1 pt-2 border-t font-medium ${
                            isDark ? 'text-slate-300 border-slate-800' : 'text-slate-700 border-slate-200'
                          }`}>
                            {forn.numero_documento && (
                              <div className="flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-slate-400" />
                                <span>CNPJ/CPF: {forn.numero_documento}</span>
                              </div>
                            )}
                            {forn.whatsapp && (
                              <div className="flex items-center gap-1.5">
                                <Phone className="w-3.5 h-3.5 text-emerald-500" />
                                <span className={`font-bold ${isDark ? 'text-white' : 'text-black'}`}>{forn.whatsapp}</span>
                              </div>
                            )}
                            {forn.email && (
                              <div className="flex items-center gap-1.5">
                                <Mail className="w-3.5 h-3.5 text-slate-400" />
                                <span className="truncate">{forn.email}</span>
                              </div>
                            )}
                            {forn.observacoes && (
                              <p className={`text-sm italic mt-1 p-2 rounded-lg border line-clamp-2 ${
                                isDark ? 'text-slate-300 bg-[#08131A] border-slate-800' : 'text-slate-700 bg-slate-50 border-slate-200'
                              }`}>
                                "{forn.observacoes}"
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* 4. MODAL FORMAS DE PAGAMENTO */}
              {modalSecaoAberta === 'pagamentos' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : formasPagamentoFiltradas.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm space-y-2 font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    <p>Nenhuma forma de pagamento cadastrada.</p>
                    <button
                      onClick={abrirModalNovoPagamento}
                      className="text-emerald-500 font-bold hover:underline"
                    >
                      Clique aqui para adicionar a primeira forma de pagamento
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {formasPagamentoFiltradas.map((fp) => {
                      const ehAtivo = fp.ativo !== false;

                      return (
                        <div
                          key={fp.id}
                          className={`border rounded-2xl p-4 space-y-3 transition shadow-xs ${
                            ehAtivo
                              ? isDark
                                ? 'bg-[#000000] border-slate-700 hover:border-slate-600'
                                : 'bg-white border-2 border-slate-300 hover:border-slate-400'
                              : isDark
                              ? 'bg-[#000000]/50 border-slate-800 opacity-60'
                              : 'bg-slate-100 border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                                fp.tipo === 'dinheiro' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500' :
                                fp.tipo === 'pix' ? 'bg-cyan-500/10 border-cyan-500/20 text-cyan-500' :
                                fp.tipo === 'cartao_credito' ? 'bg-purple-500/10 border-purple-500/20 text-purple-500' :
                                fp.tipo === 'cartao_debito' ? 'bg-blue-500/10 border-blue-500/20 text-blue-500' :
                                fp.tipo === 'fiado' ? 'bg-amber-500/10 border-amber-500/20 text-amber-500' :
                                isDark ? 'bg-[#08131A] border-slate-700 text-slate-300' : 'bg-slate-100 border-slate-300 text-black'
                              }`}>
                                {fp.tipo === 'dinheiro' && <Banknote className="w-4 h-4" />}
                                {fp.tipo === 'pix' && <Zap className="w-4 h-4" />}
                                {fp.tipo === 'cartao_credito' && <CreditCard className="w-4 h-4" />}
                                {fp.tipo === 'cartao_debito' && <CreditCard className="w-4 h-4" />}
                                {fp.tipo === 'fiado' && <FileText className="w-4 h-4" />}
                                {fp.tipo !== 'dinheiro' && fp.tipo !== 'pix' && fp.tipo !== 'cartao_credito' && fp.tipo !== 'cartao_debito' && fp.tipo !== 'fiado' && (
                                  <CreditCard className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <h3 className={`font-bold text-xs sm:text-sm truncate ${isDark ? 'text-white' : 'text-black'}`}>
                                  {fp.nome}
                                </h3>
                                <span className={`text-xs uppercase font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  {fp.tipo === 'dinheiro' && 'Dinheiro'}
                                  {fp.tipo === 'pix' && 'PIX'}
                                  {fp.tipo === 'cartao_credito' && 'Crédito'}
                                  {fp.tipo === 'cartao_debito' && 'Débito'}
                                  {fp.tipo === 'fiado' && 'Fiado'}
                                  {fp.tipo === 'outro' && 'Outro'}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => abrirModalEditarPagamento(fp)}
                                className={`p-1.5 rounded-lg transition cursor-pointer ${
                                  isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                                }`}
                                title="Editar Forma de Pagamento"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => excluirFormaPagamento(fp)}
                                className={`p-1.5 rounded-lg text-rose-500 transition cursor-pointer ${
                                  isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'
                                }`}
                                title="Excluir Forma de Pagamento"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Taxas e Prazos */}
                          <div className={`grid grid-cols-2 gap-2 text-xs pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <div className={`p-2 rounded-xl border ${
                              isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}>
                              <span className={`text-xs block font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>Taxa:</span>
                              <span className={`font-bold text-sm ${isDark ? 'text-white' : 'text-black'}`}>
                                {Number(fp.taxa_percentual || 0) > 0 ? `${fp.taxa_percentual}%` : 'Sem taxa'}
                              </span>
                            </div>

                            <div className={`p-2 rounded-xl border ${
                              isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-50 border-slate-200'
                            }`}>
                              <span className={`text-xs block font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                {fp.tipo === 'fiado' ? 'Prazo de Pagamento:' : 'Parcelamento:'}
                              </span>
                              <span className={`font-bold text-sm ${isDark ? 'text-white' : 'text-black'}`}>
                                {fp.tipo === 'fiado'
                                  ? `${fp.prazo_dias || 30} dias`
                                  : fp.tipo === 'cartao_credito'
                                  ? `Até ${fp.maximo_parcelas || 1}x`
                                  : 'À vista'}
                              </span>
                            </div>
                          </div>

                          {/* Switches de Status */}
                          <div className="flex items-center justify-between pt-1 text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className={`w-2 h-2 rounded-full ${fp.exibir_catalogo ? 'bg-cyan-500' : 'bg-slate-400'}`} />
                              <span className={`text-sm font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                {fp.exibir_catalogo ? 'No Catálogo' : 'Apenas PDV'}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => alternarStatusPagamento(fp)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                                ehAtivo
                                  ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                                  : 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                              }`}
                            >
                              {ehAtivo ? 'Ativo' : 'Inativo'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* 5. MODAL REGRAS DE PRECIFICAÇÃO */}
              {modalSecaoAberta === 'precificacao' && (
                <form id="form-regras-precificacao" onSubmit={salvarRegrasPrecificacao} className="space-y-5">
                  <div className={`p-3.5 rounded-2xl flex items-start gap-2.5 border ${
                    isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                  }`}>
                    <Sparkles className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-0.5">
                      <h4 className={`font-black text-xs sm:text-sm ${isDark ? 'text-white' : 'text-black'}`}>Sugestão de Preços na Rubi</h4>
                      <p className={`text-sm leading-relaxed font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Defina os descontos padrão e o critério de ativação para vendas no atacado e para distribuidores (por valor em R$ ou quantidade de peças).
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* ATACADO */}
                    <div className={`rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs border ${
                      isDark
                        ? 'bg-[#000000] border-slate-700 text-white'
                        : 'bg-white border-2 border-slate-300 text-black'
                    } ${!atacadoHabilitado ? 'opacity-60' : ''}`}>
                      <div className={`flex items-center justify-between border-b pb-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                        <div className="flex items-center gap-2 text-emerald-500">
                          <Percent className="w-5 h-5" />
                          <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Atacado</h3>
                        </div>
                        {!atacadoHabilitado && (
                          <span className="text-[10px] font-bold text-amber-500 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                            Desativado em Configurações
                          </span>
                        )}
                      </div>

                      <div className={`space-y-3.5 ${!atacadoHabilitado ? 'pointer-events-none select-none' : ''}`}>
                        <div>
                          <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            Desconto Padrão (%):
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              value={descontoAtacado}
                              onChange={(e) => setDescontoAtacado(e.target.value)}
                              className={`w-full rounded-xl px-3 py-2 text-xs font-black focus:outline-none transition border ${
                                isDark
                                  ? 'bg-[#08131A] border-slate-700 text-emerald-400 focus:border-emerald-500'
                                  : 'bg-slate-50 border-slate-300 text-emerald-600 focus:border-emerald-500'
                              }`}
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                          </div>
                        </div>

                        {/* OPÇÃO 1: VALOR */}
                        <div
                          onClick={() => {
                            setTipoMinimoAtacado('valor');
                            setQtdTotalMinimaAtacado('');
                            setQtdMinimaSkuAtacado('');
                          }}
                          className={`p-3 rounded-xl border transition cursor-pointer space-y-2 ${
                            tipoMinimoAtacado === 'valor'
                              ? isDark
                                ? 'bg-[#08131A] border-emerald-500 shadow-2xs'
                                : 'bg-slate-50 border-emerald-500 shadow-2xs'
                              : isDark
                              ? 'bg-[#000000] border-slate-800 opacity-60'
                              : 'bg-white border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                              isDark ? 'text-white' : 'text-black'
                            }`}>
                              <input
                                type="radio"
                                name="tipo_minimo_atacado"
                                checked={tipoMinimoAtacado === 'valor'}
                                onChange={() => {
                                  setTipoMinimoAtacado('valor');
                                  setQtdTotalMinimaAtacado('');
                                  setQtdMinimaSkuAtacado('');
                                }}
                                className="text-emerald-500 focus:ring-emerald-500"
                              />
                              <span>Por Valor Mínimo (R$)</span>
                            </label>
                          </div>

                          <div className="relative pt-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={tipoMinimoAtacado !== 'valor'}
                              placeholder="1500.00"
                              value={valorMinimoAtacado}
                              onChange={(e) => {
                                setTipoMinimoAtacado('valor');
                                setValorMinimoAtacado(e.target.value);
                              }}
                              className={`w-full rounded-xl pl-9 pr-3 py-1.5 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                                isDark
                                  ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                                  : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                              }`}
                            />
                          </div>
                        </div>

                        {/* OPÇÃO 2: QUANTIDADE */}
                        <div
                          onClick={() => {
                            setTipoMinimoAtacado('quantidade');
                            setValorMinimoAtacado('');
                          }}
                          className={`p-3 rounded-xl border transition cursor-pointer space-y-2 ${
                            tipoMinimoAtacado === 'quantidade'
                              ? isDark
                                ? 'bg-[#08131A] border-emerald-500 shadow-2xs'
                                : 'bg-slate-50 border-emerald-500 shadow-2xs'
                              : isDark
                              ? 'bg-[#000000] border-slate-800 opacity-60'
                              : 'bg-white border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                              isDark ? 'text-white' : 'text-black'
                            }`}>
                              <input
                                type="radio"
                                name="tipo_minimo_atacado"
                                checked={tipoMinimoAtacado === 'quantidade'}
                                onChange={() => {
                                  setTipoMinimoAtacado('quantidade');
                                  setValorMinimoAtacado('');
                                }}
                                className="text-emerald-500 focus:ring-emerald-500"
                              />
                              <span>Por Quantidade de Peças</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div>
                              <label className={`text-xs font-bold block mb-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>Qtd Total:</label>
                              <input
                                type="number"
                                min="1"
                                disabled={tipoMinimoAtacado !== 'quantidade'}
                                placeholder="50"
                                value={qtdTotalMinimaAtacado}
                                onChange={(e) => setQtdTotalMinimaAtacado(e.target.value)}
                                className={`w-full rounded-xl px-2.5 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                                  isDark
                                    ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                                    : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                                }`}
                              />
                            </div>
                            <div>
                              <label className={`text-xs font-bold block mb-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>Mín por SKU:</label>
                              <input
                                type="number"
                                min="1"
                                disabled={tipoMinimoAtacado !== 'quantidade'}
                                placeholder="6"
                                value={qtdMinimaSkuAtacado}
                                onChange={(e) => setQtdMinimaSkuAtacado(e.target.value)}
                                className={`w-full rounded-xl px-2.5 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                                  isDark
                                    ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                                    : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                                }`}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* DISTRIBUIDOR / AUTOATACADO */}
                    <div className={`rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs border ${
                      isDark
                        ? 'bg-[#000000] border-slate-700 text-white'
                        : 'bg-white border-2 border-slate-300 text-black'
                    } ${!distribuidorHabilitado ? 'opacity-60' : ''}`}>
                      <div className={`flex items-center justify-between border-b pb-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                        <div className="flex items-center gap-2 text-indigo-500">
                          <Percent className="w-5 h-5" />
                          <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Distribuidor</h3>
                        </div>
                        {!distribuidorHabilitado && (
                          <span className="text-[10px] font-bold text-amber-500 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                            Desativado em Configurações
                          </span>
                        )}
                      </div>

                      <div className={`space-y-3.5 ${!distribuidorHabilitado ? 'pointer-events-none select-none' : ''}`}>
                        <div>
                          <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            Desconto Padrão (%):
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              value={descontoAutoatacado}
                              onChange={(e) => setDescontoAutoatacado(e.target.value)}
                              className={`w-full rounded-xl px-3 py-2 text-xs font-black focus:outline-none transition border ${
                                isDark
                                  ? 'bg-[#08131A] border-slate-700 text-indigo-400 focus:border-indigo-500'
                                  : 'bg-slate-50 border-slate-300 text-indigo-600 focus:border-indigo-500'
                              }`}
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                          </div>
                        </div>

                        {/* OPÇÃO 1: VALOR */}
                        <div
                          onClick={() => {
                            setTipoMinimoDistribuidor('valor');
                            setQtdTotalMinimaAutoatacado('');
                            setQtdMinimaSkuAutoatacado('');
                          }}
                          className={`p-3 rounded-xl border transition cursor-pointer space-y-2 ${
                            tipoMinimoDistribuidor === 'valor'
                              ? isDark
                                ? 'bg-[#08131A] border-indigo-500 shadow-2xs'
                                : 'bg-slate-50 border-indigo-500 shadow-2xs'
                              : isDark
                              ? 'bg-[#000000] border-slate-800 opacity-60'
                              : 'bg-white border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                              isDark ? 'text-white' : 'text-black'
                            }`}>
                              <input
                                type="radio"
                                name="tipo_minimo_distribuidor"
                                checked={tipoMinimoDistribuidor === 'valor'}
                                onChange={() => {
                                  setTipoMinimoDistribuidor('valor');
                                  setQtdTotalMinimaAutoatacado('');
                                  setQtdMinimaSkuAutoatacado('');
                                }}
                                className="text-indigo-500 focus:ring-indigo-500"
                              />
                              <span>Por Valor Mínimo (R$)</span>
                            </label>
                          </div>

                          <div className="relative pt-1">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              disabled={tipoMinimoDistribuidor !== 'valor'}
                              placeholder="3000.00"
                              value={valorMinimoAutoatacado}
                              onChange={(e) => {
                                setTipoMinimoDistribuidor('valor');
                                setValorMinimoAutoatacado(e.target.value);
                              }}
                              className={`w-full rounded-xl pl-9 pr-3 py-1.5 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                                isDark
                                  ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-500'
                                  : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-indigo-500'
                              }`}
                            />
                          </div>
                        </div>

                        {/* OPÇÃO 2: QUANTIDADE */}
                        <div
                          onClick={() => {
                            setTipoMinimoDistribuidor('quantidade');
                            setValorMinimoAutoatacado('');
                          }}
                          className={`p-3 rounded-xl border transition cursor-pointer space-y-2 ${
                            tipoMinimoDistribuidor === 'quantidade'
                              ? isDark
                                ? 'bg-[#08131A] border-indigo-500 shadow-2xs'
                                : 'bg-slate-50 border-indigo-500 shadow-2xs'
                              : isDark
                              ? 'bg-[#000000] border-slate-800 opacity-60'
                              : 'bg-white border-slate-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                              isDark ? 'text-white' : 'text-black'
                            }`}>
                              <input
                                type="radio"
                                name="tipo_minimo_distribuidor"
                                checked={tipoMinimoDistribuidor === 'quantidade'}
                                onChange={() => {
                                  setTipoMinimoDistribuidor('quantidade');
                                  setValorMinimoAutoatacado('');
                                }}
                                className="text-indigo-500 focus:ring-indigo-500"
                              />
                              <span>Por Quantidade de Peças</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div>
                              <label className={`text-xs font-bold block mb-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>Qtd Total:</label>
                              <input
                                type="number"
                                min="1"
                                disabled={tipoMinimoDistribuidor !== 'quantidade'}
                                placeholder="100"
                                value={qtdTotalMinimaAutoatacado}
                                onChange={(e) => setQtdTotalMinimaAutoatacado(e.target.value)}
                                className={`w-full rounded-xl px-2.5 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                                  isDark
                                    ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-500'
                                    : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-indigo-500'
                                }`}
                              />
                            </div>
                            <div>
                              <label className={`text-xs font-bold block mb-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>Mín por SKU:</label>
                              <input
                                type="number"
                                min="1"
                                disabled={tipoMinimoDistribuidor !== 'quantidade'}
                                placeholder="6"
                                value={qtdMinimaSkuAutoatacado}
                                onChange={(e) => setQtdMinimaSkuAutoatacado(e.target.value)}
                                className={`w-full rounded-xl px-2.5 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                                  isDark
                                    ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-500'
                                    : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-indigo-500'
                                }`}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
              )}

              {/* 6. MODAL FORMAS DE ENVIO E ENTREGA */}
              {modalSecaoAberta === 'formas_envio' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : formasEntregaFiltradas.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    Nenhuma modalidade de envio encontrada. Clique em <strong>Nova Forma de Envio</strong> para adicionar.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {formasEntregaFiltradas.map((forma) => (
                      <div
                        key={forma.id}
                        className={`p-3.5 rounded-2xl border transition flex items-center justify-between gap-3 shadow-2xs ${
                          forma.ativo
                            ? isDark
                              ? 'bg-[#000000] border-slate-700 hover:border-slate-600'
                              : 'bg-white border-2 border-slate-300 hover:border-slate-400'
                            : isDark
                            ? 'bg-[#000000]/50 border-slate-800 opacity-60'
                            : 'bg-slate-100 border-slate-200 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            forma.tipo === 'retirada'
                              ? 'bg-purple-500/10 text-purple-500'
                              : forma.tipo === 'transportadora'
                              ? 'bg-amber-500/10 text-amber-500'
                              : 'bg-emerald-500/10 text-emerald-500'
                          }`}>
                            {forma.tipo === 'retirada' ? <Store className="w-5 h-5" /> : <Truck className="w-5 h-5" />}
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-black'}`}>
                                {forma.nome}
                              </span>
                              {forma.tipo === 'retirada' && forma.padrao && (
                                <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded border ${
                                  isDark ? 'bg-slate-800 border-slate-700 text-slate-300' : 'bg-slate-200 border-slate-300 text-slate-700'
                                }`}>
                                  Padrão
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                {forma.tipo === 'retirada' ? 'Retirada na Loja' :
                                 forma.tipo === 'frota_propria' || forma.tipo === 'proprio' ? 'Frota Própria' :
                                 forma.tipo === 'motoboy' ? 'Motoboy' :
                                 forma.tipo === 'app_entrega' ? 'App de Corrida' :
                                 forma.tipo === 'correios' ? 'Correios' :
                                 forma.tipo === 'transportadora' ? 'Transportadora' : forma.tipo}
                              </span>
                              {forma.valor_taxa !== undefined && forma.valor_taxa > 0 && (
                                <span className="text-[10px] font-bold text-emerald-500">
                                  • {formatarMoeda(forma.valor_taxa)}
                                </span>
                              )}
                              {forma.requer_entregador && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 border border-blue-500/20">
                                  Motoboy
                                </span>
                              )}
                              {forma.requer_codigo_rastreio && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20">
                                  Rastreio
                                </span>
                              )}
                              {forma.requer_link_rastreio && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                                  Link Corrida
                                </span>
                              )}
                              {forma.requer_pin && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-500 border border-purple-500/20">
                                  PIN
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => abrirModalEditarForma(forma)}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                            }`}
                            title="Editar forma de envio"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>

                          {forma.tipo !== 'retirada' && (
                            <button
                              type="button"
                              onClick={() => excluirForma(forma)}
                              className={`p-1.5 rounded-lg text-rose-500 transition cursor-pointer ${
                                isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'
                              }`}
                              title="Excluir modalidade"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}

                          <label className="relative inline-flex items-center cursor-pointer ml-1">
                            <input
                              type="checkbox"
                              checked={forma.ativo}
                              onChange={() => alternarStatusForma(forma)}
                              className="sr-only peer"
                            />
                            <div className="w-8 h-4.5 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-500"></div>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* 7. MODAL APPS DE CORRIDA */}
              {modalSecaoAberta === 'apps_corrida' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : appsEntregaFiltrados.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    Nenhum aplicativo cadastrado. Clique em <strong>Novo Aplicativo</strong> para adicionar (ex: Uber Flash, 99Entrega, Lalamove).
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {appsEntregaFiltrados.map((app) => (
                      <div
                        key={app.id}
                        className={`p-3.5 rounded-2xl border transition flex items-center justify-between gap-3 shadow-2xs ${
                          app.ativo
                            ? isDark
                              ? 'bg-[#000000] border-slate-700 hover:border-slate-600'
                              : 'bg-white border-2 border-slate-300 hover:border-slate-400'
                            : isDark
                            ? 'bg-[#000000]/50 border-slate-800 opacity-60'
                            : 'bg-slate-100 border-slate-200 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                            <Navigation className="w-4 h-4" />
                          </div>
                          <span className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-black'}`}>
                            {app.nome}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => excluirApp(app)}
                            className={`p-1.5 rounded-lg text-rose-500 transition cursor-pointer ${
                              isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'
                            }`}
                            title="Excluir aplicativo"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>

                          <label className="relative inline-flex items-center cursor-pointer ml-1">
                            <input
                              type="checkbox"
                              checked={app.ativo}
                              onChange={() => alternarStatusApp(app)}
                              className="sr-only peer"
                            />
                            <div className="w-8 h-4.5 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-500"></div>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* 8. MODAL TRANSPORTADORAS */}
              {modalSecaoAberta === 'transportadoras' && (
                carregando ? (
                  <div className="py-12 flex justify-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin text-emerald-500" /></div>
                ) : transportadorasFiltradas.length === 0 ? (
                  <div className={`text-center py-12 border border-dashed rounded-2xl text-sm font-semibold ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-300 text-black'
                  }`}>
                    Nenhuma transportadora cadastrada. Clique em <strong>Nova Transportadora</strong> para adicionar (ex: Jadlog, Braspress, Total Express).
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {transportadorasFiltradas.map((t) => (
                      <div
                        key={t.id}
                        className={`p-4 rounded-2xl border transition flex flex-col justify-between gap-3 shadow-2xs ${
                          t.ativo
                            ? isDark
                              ? 'bg-[#000000] border-slate-700 hover:border-slate-600'
                              : 'bg-white border-2 border-slate-300 hover:border-slate-400'
                            : isDark
                            ? 'bg-[#000000]/50 border-slate-800 opacity-60'
                            : 'bg-slate-100 border-slate-200 opacity-60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0 font-black">
                              <Truck className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <span className={`text-xs font-bold block truncate ${isDark ? 'text-white' : 'text-black'}`}>
                                {t.nome}
                              </span>
                              {t.pessoa_contato && (
                                <span className={`text-sm font-medium block truncate ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  Contato: {t.pessoa_contato}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => abrirModalEditarTransp(t)}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                              }`}
                              title="Editar transportadora"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => excluirTransportadora(t)}
                              className={`p-1.5 rounded-lg text-rose-500 transition cursor-pointer ${
                                isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'
                              }`}
                              title="Excluir transportadora"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>

                            <label className="relative inline-flex items-center cursor-pointer ml-1">
                              <input
                                type="checkbox"
                                checked={t.ativo}
                                onChange={() => alternarStatusTransp(t)}
                                className="sr-only peer"
                              />
                              <div className="w-8 h-4.5 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-500"></div>
                            </label>
                          </div>
                        </div>

                        {/* Detalhes de contato e rastreio */}
                        <div className={`space-y-1.5 pt-2 border-t text-sm font-medium ${
                          isDark ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-black'
                        }`}>
                          {t.site && (
                            <div className="flex items-center gap-1.5 truncate">
                              <Globe className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                              <a
                                href={t.site.startsWith('http') ? t.site : `https://${t.site}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-500 hover:underline truncate font-semibold"
                              >
                                {t.site}
                              </a>
                            </div>
                          )}
                          <div className="flex items-center gap-3 flex-wrap pt-0.5">
                            {t.telefone && (
                              <div className="flex items-center gap-1">
                                <Phone className={`w-3.5 h-3.5 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                                <span>{t.telefone}</span>
                              </div>
                            )}
                            {t.whatsapp && (
                              <div className="flex items-center gap-1 text-emerald-500 font-semibold">
                                <MessageSquare className="w-3 h-3" />
                                <span>{t.whatsapp}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL CATEGORIA                                                           */}
      {/* ========================================================================= */}
      {modalCategoriaAberta && (() => {
        const paiAtualObj = catPaiSelecionadaId
          ? categorias.find((c) => c.id === catPaiSelecionadaId) || null
          : null;

        return (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
            <div className={`w-full max-w-lg p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col ${
              isDark
                ? 'bg-[#000000] border border-slate-700 text-white'
                : 'bg-white border-2 border-slate-300 text-black'
            }`}>
              <div className={`flex items-start justify-between gap-3 border-b pb-3 shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className="min-w-0">
                  <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>
                    {catModoModal === 'nivel3'
                      ? catEditando
                        ? `Editar Grupo: ${catEditando.nome}`
                        : `Novo Grupo em ${paiAtualObj?.nome || 'Subcategoria'}`
                      : catModoModal === 'nivel2'
                      ? catEditando
                        ? `Editar Subcategoria${paiAtualObj ? ` (em ${paiAtualObj.nome})` : ''}`
                        : `Nova Subcategoria${paiAtualObj ? ` (em ${paiAtualObj.nome})` : ''}`
                      : catEditando
                      ? `Editar Categoria: ${catEditando.nome}`
                      : 'Nova Categoria Principal'}
                  </h3>
                  {paiAtualObj && (
                    <p className={`text-xs font-semibold mt-0.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                      {catModoModal === 'nivel3' ? `Subcategoria pai: ${paiAtualObj.nome}` : `Categoria pai: ${paiAtualObj.nome}`}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="submit"
                    form="form-aux-categoria"
                    disabled={!isDirtyCategoria || salvando || uploadingFotoCat}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                      isDirtyCategoria && !salvando && !uploadingFotoCat
                        ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                    }`}
                  >
                    {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{salvando ? 'Salvando...' : catEditando ? 'Salvar Alterações' : catModoModal === 'nivel3' ? 'Salvar Grupo(s)' : catModoModal === 'nivel2' ? 'Salvar Subcategoria' : 'Salvar Categoria'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={fecharModalCategoria}
                    className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${
                      isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                    }`}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <form id="form-aux-categoria" onSubmit={salvarCategoria} className="space-y-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pr-0.5 flex-1">
                {/* Campo Principal: Nome */}
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    {catModoModal === 'nivel3'
                      ? 'Nome do Grupo *'
                      : catModoModal === 'nivel2'
                      ? 'Nome da Subcategoria *'
                      : 'Nome da Categoria *'}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={
                        catModoModal === 'nivel3'
                          ? 'Ex: Corte Masculino, Spa dos Pés...'
                          : catModoModal === 'nivel2'
                          ? 'Ex: CORTES, COLORAÇÃO E QUÍMICA...'
                          : 'Ex: SERVIÇOS, PRODUTOS...'
                      }
                      value={catNome}
                      onChange={(e) => setCatNome(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && catModoModal === 'nivel3' && !catEditando && gruposRapidosForm.length > 0 && catNome.trim()) {
                          e.preventDefault();
                          adicionarGrupoNaFilaRapida();
                        }
                      }}
                      className={`flex-1 rounded-xl px-3.5 py-2.5 text-xs font-bold uppercase focus:outline-none transition border ${
                        isDark
                          ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                          : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                      }`}
                      required={catModoModal !== 'nivel3' || Boolean(catEditando) || gruposRapidosForm.length === 0}
                    />
                    {catModoModal === 'nivel3' && !catEditando && (
                      <button
                        type="button"
                        onClick={adicionarGrupoNaFilaRapida}
                        disabled={!catNome.trim()}
                        className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 ${
                          isDark
                            ? 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700'
                            : 'bg-slate-200 hover:bg-slate-300 text-black border border-slate-300'
                        }`}
                        title="Adicionar à fila para cadastrar vários grupos de uma vez"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Na fila</span>
                      </button>
                    )}
                  </div>
                  {catModoModal === 'nivel3' && !catEditando && (
                    <p className={`text-[11px] font-medium mt-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Dica: separe por vírgula ou clique em &quot;+ Na fila&quot; para criar vários grupos em sequência.
                    </p>
                  )}
                </div>

                {/* Fila de grupos rápidos (quando Nível 3 em criação) */}
                {catModoModal === 'nivel3' && !catEditando && gruposRapidosForm.length > 0 && (
                  <div className={`p-3 rounded-xl border space-y-2 ${isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                    <span className={`text-xs font-bold block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Grupos na fila ({gruposRapidosForm.length}):
                    </span>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {gruposRapidosForm.map((nomeG, idx) => (
                        <div
                          key={`${nomeG}-${idx}`}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-bold ${
                            isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-white border-slate-200 text-black'
                          }`}
                        >
                          <span className="break-words flex-1">{nomeG}</span>
                          <button
                            type="button"
                            onClick={() => setGruposRapidosForm((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-rose-500 transition cursor-pointer shrink-0"
                            title="Remover da fila"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Foto / Imagem Opcional (Nível 1 e Nível 2) */}
                {catModoModal !== 'nivel3' && (
                  <div className={`p-3 rounded-2xl border space-y-2.5 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-14 h-14 rounded-xl border overflow-hidden flex items-center justify-center shrink-0 ${
                        isDark ? 'bg-white/5 border-slate-700' : 'bg-slate-100/80 border-slate-300'
                      }`}>
                        {/* 🔴 [ALTERAÇÃO] Pré-visualização da categoria/subcategoria sem corte (object-contain) */}
                        {uploadingFotoCat ? (
                          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                        ) : catImagemUrl ? (
                          <img src={catImagemUrl} alt="Prévia da imagem" className="w-full h-full object-contain p-1" />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <span className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          {catModoModal === 'nivel2'
                            ? 'Foto / Imagem da Subcategoria (Opcional)'
                            : 'Foto / Imagem da Categoria (Opcional)'}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                            isDark
                              ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700'
                              : 'bg-slate-200 hover:bg-slate-300 text-black border-slate-300'
                          }`}>
                            <Upload className="w-3 h-3" />
                            <span>{catImagemUrl ? 'Trocar' : 'Enviar Foto'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingFotoCat}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleUploadFotoCategoria(file);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={uploadingFotoCat}
                            onClick={() => setModalFotoInternetCatAberto(true)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                              isDark
                                ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-700'
                                : 'bg-slate-200 hover:bg-slate-300 text-black border-slate-300'
                            }`}
                          >
                            <Globe className="w-3 h-3" />
                            <span>Buscar Foto</span>
                          </button>
                          {catImagemUrl && (
                            <button
                              type="button"
                              onClick={() => setCatImagemUrl(null)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                                isDark
                                  ? 'bg-slate-800 hover:bg-rose-950/50 text-slate-200 hover:text-rose-300 border-slate-700'
                                  : 'bg-slate-200 hover:bg-rose-100 text-black hover:text-rose-700 border-slate-300'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remover</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <input
                      type="url"
                      value={catImagemUrl || ''}
                      onChange={(e) => setCatImagemUrl(e.target.value || null)}
                      placeholder="Ou cole a URL da imagem (opcional)..."
                      className={`w-full rounded-xl px-3 py-1.5 text-xs focus:outline-none border ${
                        isDark
                          ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                          : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                      }`}
                    />
                  </div>
                )}

                {/* SEÇÃO VERTICAL LIMPA DE FILHOS (Nível 1 -> Subcategorias | Nível 2 -> Grupos 3º Nível) */}
                {catModoModal !== 'nivel3' && (
                  <div className={`pt-3 border-t space-y-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <div className="flex items-center justify-between">
                      <label className={`text-sm font-bold flex items-center gap-1.5 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                        <Tags className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          {catModoModal === 'nivel2'
                            ? 'Grupos / 3º Nível (Opcional)'
                            : 'Subcategorias vinculadas (Opcional)'}
                        </span>
                      </label>
                      <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        {subcategoriasForm.length} {subcategoriasForm.length === 1 ? 'item' : 'itens'}
                      </span>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        ref={catModoModal === 'nivel2' ? inputGruposRef : undefined}
                        type="text"
                        value={inputSubcategoria}
                        onChange={(e) => setInputSubcategoria(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            adicionarSubcategoriaChip();
                          }
                        }}
                        placeholder={
                          catModoModal === 'nivel2'
                            ? 'Ex: Corte Masculino, Corte Feminino...'
                            : 'Ex: Cortes, Coloração, Pedicure...'
                        }
                        className={`flex-1 rounded-xl px-3 py-2 text-xs font-medium uppercase focus:outline-none transition border ${
                          isDark
                            ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                            : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={adicionarSubcategoriaChip}
                        className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shrink-0 ${
                          isDark
                            ? 'hubi-btn-cta bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{catModoModal === 'nivel2' ? 'Adicionar Grupo' : 'Adicionar Subcategoria'}</span>
                      </button>
                    </div>

                    {/* Lista vertical organizada (1 item por linha, sem cortar texto) */}
                    {subcategoriasForm.length > 0 && (
                      <div className={`space-y-1.5 max-h-60 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-2 rounded-xl border ${
                        isDark ? 'bg-slate-900/50 border-slate-800' : 'bg-slate-50 border-slate-200'
                      }`}>
                        {subcategoriasForm.map((sub, idx) => {
                          const qtdItensFilho = sub.id ? (contagemProdutosCat[sub.id] || 0) : 0;
                          const qtdGruposFilho = sub.id
                            ? categorias.filter((c) => obterCategoriaPaiId(c, loja?.id) === sub.id).length
                            : 0;

                          return (
                            <div
                              key={sub.id || `linha_${idx}_${sub.nome}`}
                              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                                isDark ? 'bg-[#08131A] border-slate-700' : 'bg-white border-slate-200'
                              }`}
                            >
                              {catModoModal === 'nivel2' ? (
                                <input
                                  type="text"
                                  value={sub.nome}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setSubcategoriasForm((prev) =>
                                      prev.map((item, i) => (i === idx ? { ...item, nome: val } : item))
                                    );
                                  }}
                                  className={`flex-1 min-w-0 bg-transparent text-xs font-bold uppercase focus:outline-none ${
                                    isDark ? 'text-white' : 'text-black'
                                  }`}
                                />
                              ) : (
                                <div className="flex-1 min-w-0">
                                  <span className={`text-xs font-bold block break-words ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    {sub.nome}
                                  </span>
                                  {sub.id && (
                                    <span className={`text-[11px] font-medium block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                      {qtdGruposFilho} {qtdGruposFilho === 1 ? 'grupo' : 'grupos'} • {qtdItensFilho}{' '}
                                      {qtdItensFilho === 1 ? 'item' : 'itens'}
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="flex items-center gap-1 shrink-0">
                                {catModoModal === 'nivel1' && sub.id && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const subObj = categorias.find((c) => c.id === sub.id);
                                      if (subObj) abrirModalEditarCategoria(subObj);
                                    }}
                                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                                      isDark ? 'text-slate-400 hover:text-emerald-400 hover:bg-slate-800' : 'text-slate-600 hover:text-black hover:bg-slate-100'
                                    }`}
                                    title={`Editar subcategoria "${sub.nome}" e seus grupos`}
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => removerSubcategoriaChip(idx)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 transition cursor-pointer"
                                  title={`Excluir "${sub.nome}"`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end pt-2 shrink-0">
                  <button
                    type="button"
                    onClick={fecharModalCategoria}
                    className={`px-5 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-slate-200 border-slate-300 hover:bg-slate-300 text-black'
                    }`}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL UNIDADE DE MEDIDA                                                   */}
      {/* ========================================================================= */}
      {modalUnidadeAberta && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`w-full max-w-md p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between gap-2 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`font-black text-base truncate ${isDark ? 'text-white' : 'text-black'}`}>
                {unidadeEditando ? 'Editar Unidade de Medida' : 'Nova Unidade de Medida'}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-aux-unidade"
                  disabled={!isDirtyUnidade || salvando}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                    isDirtyUnidade && !salvando
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{salvando ? 'Salvando...' : unidadeEditando ? 'Salvar Alterações' : 'Salvar Unidade'}</span>
                </button>
                <button
                  type="button"
                  onClick={fecharModalUnidade}
                  className={`p-1 rounded-lg transition cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-aux-unidade" onSubmit={salvarUnidade} className="space-y-4">
              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Sigla (ex: un, kg, cx, par):*</label>
                <input
                  type="text"
                  maxLength={10}
                  placeholder="Ex: cx, kg, par, kit..."
                  value={unidadeSigla}
                  onChange={(e) => setUnidadeSigla(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold uppercase focus:outline-none transition border ${
                    isDark
                      ? 'bg-[#08131A] border-slate-700 text-emerald-400 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-emerald-600 focus:border-emerald-500'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Descrição Completa:*</label>
                <input
                  type="text"
                  placeholder="Ex: Caixa com 12 unidades, Quilograma, Metro..."
                  value={unidadeNome}
                  onChange={(e) => setUnidadeNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${
                    isDark
                      ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                  }`}
                  required
                />
              </div>

              <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                isDark ? 'bg-[#08131A] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-black'
              }`}>
                <input
                  type="checkbox"
                  checked={unidadeFracionada}
                  onChange={(e) => setUnidadeFracionada(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-0"
                />
                <div>
                  <span className={`text-sm font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Permite Venda Fracionada (Decimais)</span>
                  <span className={`text-sm leading-relaxed font-medium block ${isDark ? 'text-slate-300' : 'text-black'}`}>Ex: 0.500 kg, 1.25 metros</span>
                </div>
              </label>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={fecharModalUnidade}
                  className={`px-5 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-slate-300 hover:bg-slate-100 text-black'
                  }`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL FORNECEDOR                                                          */}
      {/* ========================================================================= */}
      {modalFornecedorAberta && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`w-full max-w-lg p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className={`flex items-center justify-between gap-2 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`font-black text-base truncate ${isDark ? 'text-white' : 'text-black'}`}>
                {fornecedorEditando ? 'Editar Fornecedor' : 'Novo Fornecedor'}
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-aux-fornecedor"
                  disabled={!isDirtyFornecedor || salvando}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                    isDirtyFornecedor && !salvando
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{salvando ? 'Salvando...' : fornecedorEditando ? 'Salvar Alterações' : 'Salvar Fornecedor'}</span>
                </button>
                <button
                  type="button"
                  onClick={fecharModalFornecedor}
                  className={`p-1 rounded-lg transition cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-aux-fornecedor" onSubmit={salvarFornecedor} className="space-y-3">
              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Nome / Razão Social:*</label>
                <input
                  type="text"
                  placeholder="Ex: Distribuidora Nacional de Bebidas Ltda"
                  value={fornNome}
                  onChange={(e) => setFornNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${
                    isDark
                      ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                  }`}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Pessoa de Contato:</label>
                  <input
                    type="text"
                    placeholder="Ex: Carlos Representante"
                    value={fornContato}
                    onChange={(e) => setFornContato(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${
                      isDark
                        ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                    }`}
                  />
                </div>
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>CNPJ / CPF:</label>
                  <input
                    type="text"
                    placeholder="00.000.000/0000-00"
                    value={fornDoc}
                    onChange={(e) => setFornDoc(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${
                      isDark
                        ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>WhatsApp / Telefone:</label>
                  <input
                    type="text"
                    placeholder="(11) 99999-9999"
                    value={fornWhatsapp}
                    onChange={(e) => setFornWhatsapp(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${
                      isDark
                        ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                    }`}
                  />
                </div>
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>E-mail:</label>
                  <input
                    type="email"
                    placeholder="pedidos@fornecedor.com.br"
                    value={fornEmail}
                    onChange={(e) => setFornEmail(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${
                      isDark
                        ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                        : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Observações / Condições Comerciais:</label>
                <textarea
                  rows={2}
                  placeholder="Ex: Prazo de entrega de 3 dias úteis, faturamento mínimo de R$ 500,00..."
                  value={fornObs}
                  onChange={(e) => setFornObs(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none transition border ${
                    isDark
                      ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                  }`}
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={fecharModalFornecedor}
                  className={`px-5 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-slate-300 hover:bg-slate-100 text-black'
                  }`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: FORMA DE PAGAMENTO                                                */}
      {/* ========================================================================= */}
      {modalPagamentoAberta && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`w-full max-w-lg p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <div className={`flex items-center justify-between gap-2 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`font-black text-base flex items-center gap-2 min-w-0 ${isDark ? 'text-white' : 'text-black'}`}>
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-emerald-100 border border-emerald-300 text-emerald-700'}`}>
                  <CreditCard className="w-4 h-4" />
                </div>
                <span className="truncate">{pagEditando ? 'Editar Meio de Pagamento' : 'Novo Meio de Pagamento'}</span>
              </h3>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-aux-pagamento"
                  disabled={!isDirtyPagamento || salvando}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                    isDirtyPagamento && !salvando
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{salvando ? 'Salvando...' : pagEditando ? 'Salvar Alterações' : 'Salvar Meio'}</span>
                </button>
                <button
                  type="button"
                  onClick={fecharModalPagamento}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-aux-pagamento" onSubmit={salvarFormaPagamento} className="space-y-3.5">
              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nome de Exibição:*
                </label>
                <input
                  type="text"
                  placeholder="Ex: Cartão de Crédito - Maquininha Stone"
                  value={pagNome}
                  onChange={(e) => setPagNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Tipo / Modalidade:*
                  </label>
                  <select
                    value={pagTipo}
                    onChange={(e) => setPagTipo(e.target.value as TipoPagamento)}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border cursor-pointer ${isDark ? 'bg-[#08131A] border-slate-700 text-white focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-500'}`}
                  >
                    <option value="dinheiro">Dinheiro (Espécie)</option>
                    <option value="pix">PIX (Instantâneo)</option>
                    <option value="cartao_debito">Cartão de Débito</option>
                    <option value="cartao_credito">Cartão de Crédito</option>
                    <option value="fiado">Fiado / A Prazo</option>
                    <option value="outro">Outro Meio</option>
                  </select>
                </div>

                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Parcelamento Máximo:
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="48"
                    placeholder="1"
                    value={pagMaximoParcelas}
                    onChange={(e) => setPagMaximoParcelas(e.target.value)}
                    disabled={pagTipo !== 'cartao_credito' && pagTipo !== 'outro'}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                  />
                </div>
              </div>

              {/* Se for fiado, solicita obrigatoriamente o prazo para pagamento em dias */}
              {pagTipo === 'fiado' && (
                <div className={`p-3.5 rounded-2xl space-y-1.5 animate-in fade-in duration-150 border ${isDark ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50 border-2 border-amber-300'}`}>
                  <label className={`text-xs font-black block ${isDark ? 'text-amber-400' : 'text-amber-900'}`}>
                    Prazo para Pagamento do Fiado (em dias):*
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    placeholder="30"
                    value={pagPrazoDias}
                    onChange={(e) => setPagPrazoDias(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-black focus:outline-none border ${isDark ? 'bg-[#08131A] border-amber-500/50 text-white focus:border-amber-400' : 'bg-white border-2 border-amber-400 text-black focus:border-amber-600'}`}
                    required
                  />
                  <span className={`text-sm leading-relaxed block mt-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Ao realizar uma venda com fiado, a data de vencimento será calculada automaticamente: <b>Data da Compra + este prazo em dias</b>.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Taxa da Maquininha (%):
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      placeholder="0.00"
                      value={pagTaxaPercentual}
                      onChange={(e) => setPagTaxaPercentual(e.target.value)}
                      className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border pr-8 ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                  </div>
                </div>

                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Taxa Fixa por Venda (R$):
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">R$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={pagTaxaFixa}
                      onChange={(e) => setPagTaxaFixa(e.target.value)}
                      className={`w-full rounded-xl pl-9 pr-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                    />
                  </div>
                </div>
              </div>

              {/* Switches de Comportamento */}
              <div className={`p-3.5 rounded-2xl space-y-2.5 border ${isDark ? 'bg-[#08131A] border-slate-700' : 'bg-slate-50 border-2 border-slate-300'}`}>
                <label className="flex items-center justify-between cursor-pointer">
                  <div className="space-y-0.5">
                    <span className={`text-sm font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Ativo para Vendas</span>
                    <span className={`text-sm leading-relaxed block ${isDark ? 'text-slate-300' : 'text-black'}`}>Disponibilizar esta opção no PDV e fechamento de vendas</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={pagAtivo}
                    onChange={(e) => setPagAtivo(e.target.checked)}
                    className={`w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500/20 cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-2 border-slate-300'}`}
                  />
                </label>

                <div className={`border-t pt-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <label className="flex items-center justify-between cursor-pointer">
                    <div className="space-y-0.5">
                      <span className={`text-sm font-bold block ${isDark ? 'text-white' : 'text-black'}`}>Exibir no Catálogo Online</span>
                      <span className={`text-sm leading-relaxed block ${isDark ? 'text-slate-300' : 'text-black'}`}>Mostrar este meio de pagamento aos clientes no catálogo público</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={pagExibirCatalogo}
                      onChange={(e) => setPagExibirCatalogo(e.target.checked)}
                      className={`w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500/20 cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-2 border-slate-300'}`}
                    />
                  </label>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={fecharModalPagamento}
                  className={`px-5 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'}`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL FORMA DE ENVIO                                                      */}
      {/* ========================================================================= */}
      {modalFormaAberta && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`w-full max-w-md p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <div className={`flex items-center justify-between gap-2 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-emerald-100 border border-emerald-300 text-emerald-700'}`}>
                  <Truck className="w-4 h-4" />
                </div>
                <h3 className={`font-black text-base truncate ${isDark ? 'text-white' : 'text-black'}`}>
                  {formaEditando ? 'Editar Forma de Envio' : 'Nova Forma de Envio'}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-aux-forma-envio"
                  disabled={!isDirtyFormaEnvio || salvando}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                    isDirtyFormaEnvio && !salvando
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{salvando ? 'Salvando...' : formaEditando ? 'Salvar Alterações' : 'Salvar Modalidade'}</span>
                </button>
                <button
                  type="button"
                  onClick={fecharModalForma}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-aux-forma-envio" onSubmit={salvarFormaEnvio} className="space-y-4">
              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nome da Modalidade *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Entrega Expressa, Motoboy Terceirizado, Retirada no Balcão"
                  value={formaNome}
                  onChange={(e) => setFormaNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Tipo de Entrega:
                  </label>
                  <select
                    value={formaTipo}
                    onChange={(e) => handleMudarTipoForma(e.target.value as TipoEntrega)}
                    className={`w-full rounded-xl px-3 py-2.5 text-xs font-bold focus:outline-none transition border cursor-pointer ${isDark ? 'bg-[#08131A] border-slate-700 text-white focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-500'}`}
                  >
                    <option value="frota_propria">Frota Própria</option>
                    <option value="motoboy">Motoboy</option>
                    <option value="retirada">Retirada na Loja</option>
                    <option value="app_entrega">App de Corrida</option>
                    <option value="correios">Correios</option>
                    <option value="transportadora">Transportadora</option>
                  </select>
                </div>

                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Taxa Base (R$):
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">R$</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={formaValorTaxa}
                      onChange={(e) => setFormaValorTaxa(e.target.value)}
                      className={`w-full rounded-xl pl-9 pr-3 py-2.5 text-xs font-black focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                    />
                  </div>
                </div>
              </div>

              {/* Requisitos Operacionais para o Despacho */}
              <div className={`p-3.5 rounded-2xl border space-y-2.5 text-xs ${isDark ? 'bg-[#08131A] border-slate-700' : 'bg-slate-50 border-2 border-slate-300'}`}>
                <span className={`text-xs font-black uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Requisitos ao Despachar Pedidos
                </span>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formaRequerEntregador}
                    onChange={(e) => setFormaRequerEntregador(e.target.checked)}
                    className={`w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500/20 cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-2 border-slate-300'}`}
                  />
                  <span className={isDark ? 'text-slate-200 font-bold' : 'text-black font-bold'}>Exigir identificação do entregador / motoboy</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formaRequerRastreio}
                    onChange={(e) => setFormaRequerRastreio(e.target.checked)}
                    className={`w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500/20 cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-2 border-slate-300'}`}
                  />
                  <span className={isDark ? 'text-slate-200 font-bold' : 'text-black font-bold'}>Exigir código de rastreamento</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formaRequerLinkRastreio}
                    onChange={(e) => setFormaRequerLinkRastreio(e.target.checked)}
                    className={`w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500/20 cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-2 border-slate-300'}`}
                  />
                  <span className={isDark ? 'text-slate-200 font-bold' : 'text-black font-bold'}>Exigir link de acompanhamento ao vivo / corrida</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formaRequerPin}
                    onChange={(e) => setFormaRequerPin(e.target.checked)}
                    className={`w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500/20 cursor-pointer ${isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-2 border-slate-300'}`}
                  />
                  <span className={isDark ? 'text-slate-200 font-bold' : 'text-black font-bold'}>Exigir código PIN de 4 dígitos</span>
                </label>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={fecharModalForma}
                  className={`px-5 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'}`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL APP DE CORRIDA                                                      */}
      {/* ========================================================================= */}
      {modalAppAberta && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`w-full max-w-sm p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <div className={`flex items-center justify-between gap-2 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-emerald-100 border border-emerald-300 text-emerald-700'}`}>
                  <Navigation className="w-4 h-4" />
                </div>
                <h3 className={`font-black text-base truncate ${isDark ? 'text-white' : 'text-black'}`}>
                  Novo Aplicativo de Corrida
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-aux-app-corrida"
                  disabled={!isDirtyAppCorrida || salvando}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                    isDirtyAppCorrida && !salvando
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{salvando ? 'Salvando...' : 'Salvar App'}</span>
                </button>
                <button
                  type="button"
                  onClick={fecharModalApp}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-aux-app-corrida" onSubmit={salvarAppCorrida} className="space-y-4">
              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nome do Aplicativo *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Uber Flash, 99Entrega, Lalamove, Borzo"
                  value={appNome}
                  onChange={(e) => setAppNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'}`}
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={fecharModalApp}
                  className={`px-5 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'}`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL TRANSPORTADORA                                                      */}
      {/* ========================================================================= */}
      {modalTranspAberta && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`w-full max-w-lg max-h-[90vh] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-5 sm:p-6 space-y-4 rounded-3xl shadow-2xl animate-in zoom-in-95 duration-150 border ${isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'}`}>
            <div className={`flex items-center justify-between gap-2 border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' : 'bg-amber-100 border border-amber-300 text-amber-700'}`}>
                  <PackageCheck className="w-4 h-4" />
                </div>
                <h3 className={`font-black text-base leading-tight ${isDark ? 'text-white' : 'text-black'}`}>
                  {transpEditando ? 'Editar Transportadora' : 'Nova Transportadora'}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-aux-transportadora"
                  disabled={!isDirtyTransportadora || salvando}
                  className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap flex items-center gap-1.5 ${
                    isDirtyTransportadora && !salvando
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  {salvando ? (
                    <span>Salvando...</span>
                  ) : (
                    <>
                      <span className="hidden sm:inline">{transpEditando ? 'Salvar Alterações' : 'Salvar Transportadora'}</span>
                      <span className="sm:hidden">Salvar</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={fecharModalTransp}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-black hover:bg-slate-100'}`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-aux-transportadora" onSubmit={salvarTransportadora} className="space-y-3.5 text-xs">
              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Nome da Transportadora *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Jadlog, Braspress, Total Express, Azul Cargo"
                  value={transpNome}
                  onChange={(e) => setTranspNome(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-amber-500'}`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Website Oficial:
                  </label>
                  <input
                    type="text"
                    placeholder="https://transportadora.com.br"
                    value={transpSite}
                    onChange={(e) => setTranspSite(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-amber-500'}`}
                  />
                </div>

                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Pessoa / Setor de Contato:
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: João (Coleta) ou Comercial"
                    value={transpContato}
                    onChange={(e) => setTranspContato(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-amber-500'}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Telefone Comercial:
                  </label>
                  <input
                    type="text"
                    placeholder="(11) 4000-0000"
                    value={transpTelefone}
                    onChange={(e) => setTranspTelefone(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-amber-500'}`}
                  />
                </div>

                <div>
                  <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    WhatsApp:
                  </label>
                  <input
                    type="text"
                    placeholder="(11) 99999-9999"
                    value={transpWhatsapp}
                    onChange={(e) => setTranspWhatsapp(e.target.value)}
                    className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-amber-500'}`}
                  />
                </div>
              </div>

              <div>
                <label className={`text-sm font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Observações / Horário de Coleta:
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex: Coletas diárias às 15h; exige nota fiscal afixada"
                  value={transpObservacoes}
                  onChange={(e) => setTranspObservacoes(e.target.value)}
                  className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none transition border resize-none ${isDark ? 'bg-[#08131A] border-slate-700 text-white placeholder:text-slate-500 focus:border-amber-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 focus:border-amber-500'}` }
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={fecharModalTransp}
                  className={`px-5 py-2.5 rounded-xl border text-xs font-black transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-800 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-100 text-black'}`}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO (DESIGN SYSTEM HUBI) */}
      <ModalConfirmacaoExclusao
        isOpen={modalExclusaoConfig.aberto}
        onClose={fecharModalExclusao}
        onConfirmar={modalExclusaoConfig.onConfirmar}
        titulo={modalExclusaoConfig.titulo}
        mensagem={modalExclusaoConfig.mensagem}
        itemNome={modalExclusaoConfig.itemNome}
        descricao={modalExclusaoConfig.descricao}
        carregando={modalExclusaoConfig.carregando}
      />

      {modalFotoInternetCatAberto && (
        <ModalPesquisaFotosInternet
          isOpen={modalFotoInternetCatAberto}
          onClose={() => setModalFotoInternetCatAberto(false)}
          onAdicionarFotos={(urls) => void handleSelecionarFotoInternetCat(urls)}
          nomeInicial={catNome.trim()}
          fotosAtuaisCount={0}
          maxFotos={1}
          segmentoLoja={segmentoLoja}
          loja={loja}
        />
      )}
    </div>
  );
};
export default CadastrosAuxiliares;
