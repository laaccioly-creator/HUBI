import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  Store,
  Settings,
  CreditCard,
  Truck,
  Receipt,
  Download,
  Share2,
  Lock,
  Package,
  Globe,
  Sliders,
  DollarSign,
  Info,
  Clock,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Plus,
  Trash2,
  Edit2,
  Layers,
  BarChart3,
  Mail,
  Printer,
  Copy,
  Calendar,
  Save,
  Search,
  ArrowLeft,
  ShoppingBag,
  ChevronDown,
  ChevronRight,
  Percent,
  Upload,
  Zap,
  Smartphone,
  X,
  Check,
  FileText,
  FileSpreadsheet,
  Sparkles,
  Key,
  ExternalLink,
  RefreshCw,
  Loader2,
  Gift,
  Target,
  Tag,
  Bot,
  Home,
  Eye,
  EyeOff,
  FileCheck2
} from 'lucide-react';
import { MoneyInput } from './ui/MoneyInput';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { ShippingOrchestrator } from '../services/shippingOrchestrator';
import {
  Loja,
  FormaPagamento,
  FormaEntrega,
  Categoria,
  StatusPedidoPersonalizado,
  ModoExibicaoCatalogo,
  ComportamentoSemEstoque,
  CicloCaderneta,
  ConfiguracoesPlataformaHubi
} from '../types';
import {
  DIAS_SEMANA_CADERNETA,
  obterConfigCicloLoja,
  sugerirSegundoDiaQuinzenal
} from '../utils/cadernetaCiclo';
import { PrintService } from '../services/printService';
import { feedExportService } from '../services/feedExportService';
import { obterCoordenadasPorCepOuEndereco } from '../utils/geoUtils';
import { paymentGatewayService } from '../services/paymentGatewayService';
import { obterDataLocalYYYYMMDD, obterInicioDiaISO, obterFimDiaISO } from '../utils/dateTime';
import { configuracoesPlataformaService } from '../services/configuracoesPlataformaService';
import { ImportarExportarProdutos } from './ImportarExportarProdutos';
import { CentralImportarExportar } from './CentralImportarExportar';
import { ConfiguracoesMetas } from './configuracoes/ConfiguracoesMetas';
import { ConfiguracoesWhatsAppIA } from './configuracoes/ConfiguracoesWhatsAppIA';
import { ConfiguracoesFiscal } from './fiscal/ConfiguracoesFiscal';
import { MobileHeader } from './layout/MobileHeader';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { setGoogleSearchConfig, testarChaveGemini } from '../services/geminiService';
import { testarConexaoSerpApi, salvarSerpApiKey } from '../services/serpApiService';
import { useTheme } from '../contexts/ThemeContext';
import { CardConexaoMercadoLivre } from './mercadolivre/CardConexaoMercadoLivre';
import { CardConexaoShopee } from './shopee/CardConexaoShopee';
import { CardParametrosHubiAdmin } from './configuracoes/CardParametrosHubiAdmin';
import { ModalComoObterGeminiApiKey } from './configuracoes/ModalComoObterGeminiApiKey';
import { comprimirLogoComTransparencia } from '../utils/imageCompressor';
import { useLojaProntidao } from '../hooks/useLojaProntidao';
import { getPublicAppUrl } from '../utils/appUrl';
import {
  notificarConfiguracaoSalvaParaOnboarding,
  salvarRespostasOnboarding,
  solicitarAberturaQuestionarioOnboarding,
} from '../services/onboardingSetupService';

type SubTelaConfig =
  | 'menu'
  | 'geral'
  | 'tipos-venda'
  | 'metas'
  | 'whatsapp-ia'
  | 'dados-loja'
  | 'produtos'
  | 'catalogo'
  | 'recibo'
  | 'pagamentos'
  | 'fiscal'
  | 'pagamentos-automaticos'
  | 'prazos-taxas'
  | 'pedidos-vendas'
  | 'status-pedidos'
  | 'entrega'
  | 'retirada'
  | 'exportar'
  | 'importar-exportar'
  | 'importar-exportar-produtos'
  | 'parceiros';

export const SEGMENTOS_NEGOCIO = [
  {
    id: 'restaurante',
    nome: 'Restaurante / Bar / Gastronomia',
    icone: '🍽️',
    papel: 'Maître & Atendente Gourmet',
    descricao: 'Pizzarias, lanchonetes, bares, confeitarias e delivery',
    exemploFala: 'Olá! Sou a Rubi, sua maître virtual! O que gostaria de saborear hoje? Temos pratos deliciosos, porções e bebidas especiais!'
  },
  {
    id: 'motepecas',
    nome: 'Motopeças / Autopeças / Oficina',
    icone: '🏍️',
    papel: 'Consultor Técnico Especialista',
    descricao: 'Peças para motos, carros, ferramentas e acessórios mecânicos',
    exemploFala: 'E aí, tudo bem? Sou a Rubi, especialista em peças automotivas e de motos. Qual o modelo e ano do seu veículo para eu indicar a peça certa?'
  },
  {
    id: 'moda',
    nome: 'Moda / Vestuário / Calçados',
    icone: '👗',
    papel: 'Consultora de Estilo e Moda',
    descricao: 'Roupas masculinas, femininas, infantis, sapatos e acessórios',
    exemploFala: 'Olá, que alegria ter você aqui! Sou a Rubi, sua consultora de moda e estilo. Procurando um look para o dia a dia ou para uma ocasião especial?'
  },
  {
    id: 'lingerie',
    nome: 'Lingerie / Moda Íntima / Praia',
    icone: '👙',
    papel: 'Consultora Íntima e Delicadeza',
    descricao: 'Lingeries, moda íntima, pijamas, moda praia e fitness',
    exemploFala: 'Olá! Sou a Rubi. Estou aqui para te ajudar a escolher as peças mais confortáveis e elegantes, com todo cuidado e discrição.'
  },
  {
    id: 'sexshop',
    nome: 'Sex Shop / Produtos Eróticos / Bem-Estar Íntimo',
    icone: '🔥',
    papel: 'Consultora Especialista em Produtos Eróticos',
    descricao: 'Vibradores, cosméticos eróticos, lubrificantes, fetiches, géis, fantasias e bem-estar sexual',
    exemploFala: 'Olá! Sou a Rubi, sua consultora de produtos eróticos e bem-estar íntimo. Estou aqui para tirar dúvidas com total discrição e te ajudar a escolher as melhores sensações e experiências!'
  },
  {
    id: 'cosmeticos',
    nome: 'Beleza / Cosméticos / Perfumes',
    icone: '💄',
    papel: 'Especialista em Beleza e Cuidados',
    descricao: 'Maquiagens, skincare, perfumes e produtos capilares',
    exemploFala: 'Olá! Sou a Rubi, sua consultora de beleza. Me conta: qual tipo de cuidado para pele, cabelo ou maquiagem você procura hoje?'
  },
  {
    id: 'salao_beleza',
    nome: 'Salão de Beleza / Barbearia / Estética',
    icone: '💇‍♀️',
    papel: 'Consultora de Beleza e Agendamentos',
    descricao: 'Cortes, coloração, escova, manicure, design de sobrancelhas, estética e barba',
    exemploFala: 'Olá! Sou a Rubi, sua consultora de beleza e agendamentos. Qual serviço você deseja realizar hoje — corte, coloração, escova, manicure, estética ou barba?'
  },
  {
    id: 'mercado',
    nome: 'Mercado / Mercearia / Empório',
    icone: '🛒',
    papel: 'Atendente Prático de Compras',
    descricao: 'Alimentos, bebidas, hortifrúti, despensa e itens de limpeza',
    exemploFala: 'Olá! Sou a Rubi, pronta para te ajudar a encher a cesta com os melhores produtos e ofertas da nossa loja!'
  },
  {
    id: 'petshop',
    nome: 'Pet Shop / Veterinária / Agro',
    icone: '🐾',
    papel: 'Consultor Amigo dos Pets',
    descricao: 'Rações, brinquedos, medicamentos, petiscos e acessórios',
    exemploFala: 'Olá! Sou a Rubi, apaixonada por pets! Seu melhor amigo é um cãozinho, gato ou outro pet? Me conta o que ele está precisando!'
  },
  {
    id: 'eletronicos',
    nome: 'Eletrônicos / Celulares / Informática',
    icone: '📱',
    papel: 'Especialista em Tecnologia',
    descricao: 'Smartphones, cabos, carregadores, fones e periféricos',
    exemploFala: 'Fala aí! Sou a Rubi, especialista em eletrônicos. Qual aparelho ou acessório você precisa? Garanto compatibilidade e máxima performance!'
  },
  {
    id: 'farmacia',
    nome: 'Farmácia / Suplementos / Saúde',
    icone: '💊',
    papel: 'Consultor de Bem-Estar e Saúde',
    descricao: 'Suplementos esportivos, vitaminas e cuidados diários',
    exemploFala: 'Olá! Sou a Rubi, sua parceira de saúde e bem-estar. Posso te indicar as melhores opções em suplementos, vitaminas e cuidados diários!'
  },
  {
    id: 'construcao',
    nome: 'Construção / Ferramentas / Tintas',
    icone: '🛠️',
    papel: 'Consultor Prático de Reformas',
    descricao: 'Materiais elétricos, hidráulicos, ferramentas e reparos',
    exemploFala: 'Olá! Sou a Rubi, especialista em materiais e ferramentas. Qual reforma, conserto ou projeto você está executando hoje?'
  },
  {
    id: 'geral',
    nome: 'Varejo Geral / Outro Segmento',
    icone: '🏪',
    papel: 'Vendedora Consultiva Dedicada',
    descricao: 'Presentes, utilidades, papelaria e comércio variado',
    exemploFala: 'Olá! Sou a Rubi, sua consultora de compras. O que você gostaria de encontrar hoje? Posso te sugerir os melhores produtos e novidades!'
  }
];

const gerarSnapshotConfig = (dados: any) => {
  return JSON.stringify({
    moeda: dados.moeda || 'BR - R$',
    casasDecimais: Boolean(dados.casasDecimais),
    controlarEstoque: Boolean(dados.controlarEstoque),
    transacoesCanceladas: dados.transacoesCanceladas || 'riscadas',
    ordenarProdutosPdv: dados.ordenarProdutosPdv || 'cadastro',
    segmentoNegocio: dados.segmentoNegocio || 'geral',
    especialidadeNegocio: (dados.especialidadeNegocio || '').trim(),
    tomVozRubi: dados.tomVozRubi || 'consultivo',
    geminiApiKey: (dados.geminiApiKey || '').trim(),
    googleSearchApiKey: (dados.googleSearchApiKey || '').trim(),
    googleSearchCx: (dados.googleSearchCx || '').trim(),
    serpApiKey: (dados.serpApiKey || '').trim(),
    nomeLoja: (dados.nomeLoja || '').trim(),
    urlLogo: dados.urlLogo || '',
    telefone: (dados.telefone || '').trim(),
    whatsapp: (dados.whatsapp || '').trim(),
    email: (dados.email || '').trim(),
    instagram: (dados.instagram || '').trim(),
    sobreLoja: (dados.sobreLoja || '').trim(),
    enderecoLogradouro: (dados.enderecoLogradouro || '').trim(),
    enderecoNumero: (dados.enderecoNumero || '').trim(),
    enderecoBairro: (dados.enderecoBairro || '').trim(),
    enderecoComplemento: (dados.enderecoComplemento || '').trim(),
    enderecoCep: (dados.enderecoCep || '').trim(),
    enderecoCidade: (dados.enderecoCidade || '').trim(),
    enderecoEstado: dados.enderecoEstado || 'CE',
    documento: (dados.documento || '').trim(),
    razaoSocial: (dados.razaoSocial || '').trim(),
    reciboAdicionarCliente: Boolean(dados.reciboAdicionarCliente),
    reciboExibirCodigo: Boolean(dados.reciboExibirCodigo),
    reciboCabecalho: (dados.reciboCabecalho || '').trim(),
    reciboRodape: (dados.reciboRodape || '').trim(),
    tipoImpressaoPadrao: dados.tipoImpressaoPadrao || 'termica_80mm',
    provedorDigital: dados.provedorDigital || 'nenhum',
    mpPublicKey: (dados.mpPublicKey || '').trim(),
    mpAccessToken: (dados.mpAccessToken || '').trim(),
    mpTaxaCredito: Number(dados.mpTaxaCredito ?? 2.99),
    mpTaxaPix: Number(dados.mpTaxaPix ?? 0.99),
    mpPrazoDias: Number(dados.mpPrazoDias ?? 2),
    mpMaxParcelas: Number(dados.mpMaxParcelas ?? 10),
    pagseguroEmail: (dados.pagseguroEmail || '').trim(),
    pagseguroToken: (dados.pagseguroToken || '').trim(),
    pagseguroPublicKey: (dados.pagseguroPublicKey || '').trim(),
    googlePayMerchantId: (dados.googlePayMerchantId || '').trim(),
    asaasApiKey: (dados.asaasApiKey || '').trim(),
    asaasAmbiente: 'producao',
    stripePublishableKey: (dados.stripePublishableKey || '').trim(),
    stripeSecretKey: (dados.stripeSecretKey || '').trim(),
    picpayToken: (dados.picpayToken || '').trim(),
    picpaySellerToken: (dados.picpaySellerToken || '').trim(),
    aceitaPagamentoNaEntrega: dados.aceitaPagamentoNaEntrega === true,
    pixAtivo: Boolean(dados.pixAtivo),
    pixChave: (dados.pixChave || '').trim(),
    pixOrientacoes: (dados.pixOrientacoes || '').trim(),
    dinheiroAtivo: Boolean(dados.dinheiroAtivo),
    dinheiroDescricao: (dados.dinheiroDescricao || '').trim(),
    debitoAtivo: Boolean(dados.debitoAtivo),
    debitoDescricao: (dados.debitoDescricao || '').trim(),
    creditoAtivo: Boolean(dados.creditoAtivo),
    creditoDescricao: (dados.creditoDescricao || '').trim(),
    outrosAtivo: Boolean(dados.outrosAtivo),
    outrosDescricao: (dados.outrosDescricao || '').trim(),
    permitirFiado: Boolean(dados.permitirFiado),
    cadernetaAtiva: Boolean(dados.cadernetaAtiva),
    cicloPadraoCaderneta: dados.cicloPadraoCaderneta || 'mensal',
    diaVencimentoPadraoCaderneta: Number(dados.diaVencimentoPadraoCaderneta ?? 10),
    diaSemanaPadraoCaderneta: Number(dados.diaSemanaPadraoCaderneta ?? 5),
    diaVencimento2PadraoCaderneta: Number(dados.diaVencimento2PadraoCaderneta ?? 25),
    maqCreditoAtivo: Boolean(dados.maqCreditoAtivo),
    maqCreditoDias: Number(dados.maqCreditoDias ?? 30),
    maqCreditoTaxa: Number(dados.maqCreditoTaxa ?? 2.99),
    maqDebitoAtivo: Boolean(dados.maqDebitoAtivo),
    maqDebitoDias: Number(dados.maqDebitoDias ?? 1),
    maqDebitoTaxa: Number(dados.maqDebitoTaxa ?? 1.49),
    exigirPesagemPreviaPagamento: Boolean(dados.exigirPesagemPreviaPagamento),
    usarTaxaVenda: Boolean(dados.usarTaxaVenda),
    nomeTaxaVenda: (dados.nomeTaxaVenda || 'Taxa de Serviço').trim(),
    valorTaxaVenda: Number(dados.valorTaxaVenda ?? 10),
    tipoTaxaVenda: dados.tipoTaxaVenda || 'percentual',
    aplicarTaxaVenda: dados.aplicarTaxaVenda || 'adicionar',
    taxaVendaOpcional: Boolean(dados.taxaVendaOpcional),
    usarTaxaCatalogo: Boolean(dados.usarTaxaCatalogo),
    nomeTaxaCatalogo: (dados.nomeTaxaCatalogo || 'Taxa de Conveniência').trim(),
    valorTaxaCatalogo: Number(dados.valorTaxaCatalogo ?? 5),
    tipoTaxaCatalogo: dados.tipoTaxaCatalogo || 'percentual',
    aplicarTaxaCatalogo: dados.aplicarTaxaCatalogo || 'adicionar',
    taxaCatalogoSomenteEntrega: Boolean(dados.taxaCatalogoSomenteEntrega),
    statusEmSeparacao: Boolean(dados.statusEmSeparacao ?? dados.statusEmProducao ?? true),
    statusEmExpedicao: Boolean(dados.statusEmExpedicao ?? true),
    statusAguardandoEnvio: Boolean(dados.statusAguardandoEnvio ?? true),
    statusEnviado: Boolean(dados.statusEnviado ?? dados.statusSaiuEntrega ?? true),
    statusEntregue: Boolean(dados.statusEntregue ?? true),
    statusProntoRetirar: Boolean(dados.statusProntoRetirar ?? true),
    trabalhoComEntregas: Boolean(dados.trabalhoComEntregas),
    descricaoEntregas: (dados.descricaoEntregas || '').trim(),
    trabalhoComRetirada: Boolean(dados.trabalhoComRetirada),
    descricaoRetirada: (dados.descricaoRetirada || '').trim(),
    freteGratisAtivo: Boolean(dados.freteGratisAtivo),
    freteGratisValorMinimo: Number(dados.freteGratisValorMinimo ?? 0),
    trabalhaComAgenda: Boolean(dados.trabalhaComAgenda),
    atendimentoDomicilioAtivo: Boolean(dados.trabalhaComAgenda && dados.atendimentoDomicilioAtivo),
    taxaPadraoDomicilio: Number(dados.taxaPadraoDomicilio ?? 0),
    abaterTaxaDomicilioAoFechar: Boolean(dados.abaterTaxaDomicilioAoFechar),
    facebookPixelId: (dados.facebookPixelId || '').trim(),
    tiktokPixelId: (dados.tiktokPixelId || '').trim(),
    tipoVendaVarejo: Boolean(dados.tipoVendaVarejo ?? true),
    tipoVendaAtacado: Boolean(dados.tipoVendaAtacado ?? true),
    tipoVendaDistribuidor: Boolean(dados.tipoVendaDistribuidor ?? true)
  });
};

const EXIBIR_INTEGRACOES_PARCEIROS_MARKETING = false;

interface ConfiguracoesLojaProps {
  subTelaInicial?: SubTelaConfig;
}

export const ConfiguracoesLoja: React.FC<ConfiguracoesLojaProps> = ({ subTelaInicial }) => {
  const { isDark } = useTheme();
  const { loja, setLoja, recarregarDadosLoja, usuario, session } = useAuth();
  const permissions = usePermissions();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { mostrarErro, mostrarSucesso, mostrarAviso, setTemAlteracoesNaoSalvas, verificarSaidaComConfirmacao } = useFeedbackModal();

  useEffect(() => {
    if (!permissions.podeAcessarConfig) {
      navigate('/pos');
    }
  }, [permissions.podeAcessarConfig, navigate]);

  const location = useLocation();
  const [subTela, setSubTela] = useState<SubTelaConfig>('menu');
  const [campoDestaqueOnboarding, setCampoDestaqueOnboarding] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<boolean>(false);
  const {
    totalConcluidas,
    totalEtapasAtivas,
    percentual,
    tudoPronto,
    statusOnboarding,
    carregando: carregandoProntidao,
  } = useLojaProntidao();
  const [drawerMenuAberto, setDrawerMenuAberto] = useState<boolean>(false);
  const [mensagemToast, setMensagemToast] = useState<string>('');
  const [copiadoTexto, setCopiadoTexto] = useState<string>('');
  const [snapshotInicial, setSnapshotInicial] = useState<string>('');
  const houveInteracaoFisicaRef = useRef<boolean>(false);
  const [houveInteracaoFisica, setHouveInteracaoFisica] = useState<boolean>(false);

  const marcarInteracaoFisica = useCallback(() => {
    houveInteracaoFisicaRef.current = true;
    setHouveInteracaoFisica(true);
  }, []);

  const limparInteracaoFisica = useCallback(() => {
    houveInteracaoFisicaRef.current = false;
    setHouveInteracaoFisica(false);
  }, []);

  useEffect(() => {
    limparInteracaoFisica();
  }, [subTela, limparInteracaoFisica]);

  const salvouRecenteRef = useRef<boolean>(false);
  const lojaIdCarregadaRef = useRef<string | null>(null);
  const forcarHidratacaoAposSalvarRef = useRef<boolean>(false);
  const hasUnsavedChangesRef = useRef<boolean>(false);
  const whatsappIaRef = useRef<{ salvar: () => Promise<void> } | null>(null);
  const [salvandoWhatsAppIA, setSalvandoWhatsAppIA] = useState<boolean>(false);
  const [whatsappIaDirty, setWhatsappIaDirty] = useState<boolean>(false);
  const metasRef = useRef<{ salvar: () => Promise<void> } | null>(null);
  const [salvandoMetas, setSalvandoMetas] = useState<boolean>(false);
  const [metasDirty, setMetasDirty] = useState<boolean>(false);
  const [metasPodeEditar, setMetasPodeEditar] = useState<boolean>(false);

  const [parametrosGlobais, setParametrosGlobais] = useState<ConfiguracoesPlataformaHubi | null>(null);
  const [carregandoParametrosGlobais, setCarregandoParametrosGlobais] = useState<boolean>(false);
  const [origemParametrosGlobais, setOrigemParametrosGlobais] = useState<
    'banco' | 'sessao_ausente' | 'nao_autorizado' | 'erro'
  >('banco');
  const [erroParametrosGlobais, setErroParametrosGlobais] = useState<string | null>(null);

  const carregarParametrosGlobais = useCallback(async () => {
    if (!permissions.ehSuperAdmin) return;
    try {
      setCarregandoParametrosGlobais(true);
      const res = await configuracoesPlataformaService.obterParametrosSuperAdminDetalhado();
      setOrigemParametrosGlobais(res.origem);
      setErroParametrosGlobais(res.mensagemErro || null);
      if (res.dados) {
        setParametrosGlobais(res.dados);
      }
    } catch {
      setOrigemParametrosGlobais('erro');
      setErroParametrosGlobais('Falha ao carregar os parâmetros globais da plataforma.');
    } finally {
      setCarregandoParametrosGlobais(false);
    }
  }, [permissions.ehSuperAdmin]);

  useEffect(() => {
    if (!permissions.ehSuperAdmin) return;
    void carregarParametrosGlobais();
  }, [permissions.ehSuperAdmin, session?.access_token, carregarParametrosGlobais]);

  useEffect(() => {
    if (!permissions.ehSuperAdmin) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, novaSessao) => {
      if (
        novaSessao?.user &&
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')
      ) {
        void carregarParametrosGlobais();
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [permissions.ehSuperAdmin, carregarParametrosGlobais]);

  useEffect(() => {
    const stateNav = location.state as { abaAlvo?: string; campoAlvo?: string } | null;
    const rawTab = searchParams.get('tab') || searchParams.get('aba') || stateNav?.abaAlvo || '';
    const normalizarSubTela = (valor: string): string => {
      const limpo = valor.trim();
      if (limpo === 'dados_loja') return 'dados-loja';
      if (limpo === 'tipos_venda') return 'tipos-venda';
      if (limpo === 'whatsapp_ia') return 'whatsapp-ia';
      return limpo;
    };
    const tabParam = normalizarSubTela(rawTab);

    if (location.pathname.includes('tipos-venda') || subTelaInicial === 'tipos-venda' || tabParam === 'tipos-venda') {
      setSubTela('tipos-venda');
    } else if (tabParam) {
      setSubTela(tabParam as SubTelaConfig);
    } else if (subTelaInicial) {
      setSubTela(subTelaInicial);
    } else {
      setSubTela('menu');
    }
  }, [searchParams, location.pathname, location.state, subTelaInicial]);

  useEffect(() => {
    const stateNav = location.state as { campoAlvo?: string } | null;
    const campoAlvo =
      searchParams.get('campo') ||
      (searchParams.get('secao') === 'identidade' ? 'identidade_negocio' : '') ||
      stateNav?.campoAlvo ||
      '';

    if (!campoAlvo || subTela === 'menu') {
      return;
    }

    let limparDestaqueTimer: number | undefined;
    const focoTimer = window.setTimeout(() => {
      if (campoAlvo === 'topo') {
        const scrollers = document.querySelectorAll<HTMLElement>('.overflow-y-auto');
        const scrollerVisivel = Array.from(scrollers).find((el) => el.offsetParent !== null);
        if (scrollerVisivel) {
          scrollerVisivel.scrollTo({ top: 0, behavior: 'smooth' });
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const alvos = document.querySelectorAll<HTMLElement>(`[data-campo-onboarding="${campoAlvo}"]`);
      const alvoVisivel = Array.from(alvos).find((el) => el.offsetParent !== null) || alvos[0];
      if (!alvoVisivel) return;

      alvoVisivel.scrollIntoView({ behavior: 'smooth', block: 'center' });

      const inputAlvo =
        alvoVisivel instanceof HTMLInputElement || alvoVisivel instanceof HTMLSelectElement
          ? alvoVisivel
          : alvoVisivel.querySelector<HTMLElement>('[data-campo-foco="identidade_negocio"], input, select');
      inputAlvo?.focus({ preventScroll: true });

      setCampoDestaqueOnboarding(campoAlvo);
      limparDestaqueTimer = window.setTimeout(() => {
        setCampoDestaqueOnboarding((atual) => (atual === campoAlvo ? null : atual));
      }, 2500);
    }, 150);

    return () => {
      window.clearTimeout(focoTimer);
      if (limparDestaqueTimer !== undefined) {
        window.clearTimeout(limparDestaqueTimer);
      }
    };
  }, [subTela, searchParams, location.key, location.state]);

  useEffect(() => {
    const handleResetSubTela = (e: any) => {
      if (!e?.detail?.path || e.detail.path === '/config' || e.detail.path === '/configuracoes') {
        setSubTela('menu');
      }
    };

    window.addEventListener('hubi_navegacao_menu', handleResetSubTela);
    window.addEventListener('hubi_reset_configuracoes', handleResetSubTela);
    return () => {
      window.removeEventListener('hubi_navegacao_menu', handleResetSubTela);
      window.removeEventListener('hubi_reset_configuracoes', handleResetSubTela);
    };
  }, []);

  // 1. GERAL
  const [moeda, setMoeda] = useState<string>('BR - R$');
  const [casasDecimais, setCasasDecimais] = useState<boolean>(true);
  const [controlarEstoque, setControlarEstoque] = useState<boolean>(true);
  const [transacoesCanceladas, setTransacoesCanceladas] = useState<'riscadas' | 'ocultar'>('riscadas');
  const [ordenarProdutosPdv, setOrdenarProdutosPdv] = useState<'cadastro' | 'alfabetica'>('cadastro');

  // 1.1 TIPOS DE VENDA ATIVOS (VAREJO, ATACADO, DISTRIBUIDOR) & REGRAS DE PRECIFICAÇÃO
  const [tipoVendaVarejo, setTipoVendaVarejo] = useState<boolean>(true);
  const [tipoVendaAtacado, setTipoVendaAtacado] = useState<boolean>(true);
  const [tipoVendaDistribuidor, setTipoVendaDistribuidor] = useState<boolean>(true);
  const [erroTiposVenda, setErroTiposVenda] = useState<string | null>(null);
  const [carregandoTiposVenda, setCarregandoTiposVenda] = useState<boolean>(false);
  const [salvandoTiposVenda, setSalvandoTiposVenda] = useState<boolean>(false);

  // Regras de Precificação Unificadas
  const [descontoAtacado, setDescontoAtacado] = useState<string>('20');
  const [tipoMinimoAtacado, setTipoMinimoAtacado] = useState<'valor' | 'quantidade_total' | 'minimo_sku'>('valor');
  const [valorMinimoAtacado, setValorMinimoAtacado] = useState<string>('1500.00');
  const [qtdTotalMinimaAtacado, setQtdTotalMinimaAtacado] = useState<string>('50');
  const [qtdMinimaSkuAtacado, setQtdMinimaSkuAtacado] = useState<string>('6');

  const [descontoAutoatacado, setDescontoAutoatacado] = useState<string>('25');
  const [tipoMinimoDistribuidor, setTipoMinimoDistribuidor] = useState<'valor' | 'quantidade_total' | 'minimo_sku'>('valor');
  const [valorMinimoAutoatacado, setValorMinimoAutoatacado] = useState<string>('3000.00');
  const [qtdTotalMinimaAutoatacado, setQtdTotalMinimaAutoatacado] = useState<string>('100');
  const [qtdMinimaSkuAutoatacado, setQtdMinimaSkuAutoatacado] = useState<string>('6');
  const [snapshotTiposVendaInicial, setSnapshotTiposVendaInicial] = useState<string>('');

  const snapshotTiposVendaAtual = useMemo(() => JSON.stringify({
    varejo: Boolean(tipoVendaVarejo),
    atacado: Boolean(tipoVendaAtacado),
    distribuidor: Boolean(tipoVendaDistribuidor),
    descontoAtacado: String(descontoAtacado ?? ''),
    tipoMinimoAtacado,
    valorMinimoAtacado: String(valorMinimoAtacado ?? ''),
    qtdTotalMinimaAtacado: String(qtdTotalMinimaAtacado ?? ''),
    qtdMinimaSkuAtacado: String(qtdMinimaSkuAtacado ?? ''),
    descontoAutoatacado: String(descontoAutoatacado ?? ''),
    tipoMinimoDistribuidor,
    valorMinimoAutoatacado: String(valorMinimoAutoatacado ?? ''),
    qtdTotalMinimaAutoatacado: String(qtdTotalMinimaAutoatacado ?? ''),
    qtdMinimaSkuAutoatacado: String(qtdMinimaSkuAutoatacado ?? '')
  }), [
    tipoVendaVarejo,
    tipoVendaAtacado,
    tipoVendaDistribuidor,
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

  const isDirtyTiposVenda = Boolean(
    !carregandoTiposVenda &&
    snapshotTiposVendaInicial &&
    snapshotTiposVendaAtual !== snapshotTiposVendaInicial
  );

  const carregarTiposVendaDoBanco = async () => {
    if (!loja?.id) return;
    try {
      setCarregandoTiposVenda(true);
      const { data, error } = await supabase
        .from('lojas')
        .select('*')
        .eq('id', loja.id)
        .single();

      if (error) throw error;

      if (data) {
        const configBanco = (data as any)?.tipos_venda || (data as any)?.configuracoes_extras?.tipos_venda_ativos || {};
        setTipoVendaVarejo(configBanco.varejo !== false);
        setTipoVendaAtacado(configBanco.atacado !== false);
        setTipoVendaDistribuidor(configBanco.distribuidor !== false);

        // Hidratar regras de precificação (prioriza localStorage, fallback para colunas do banco)
        const keyStorage = `hubi_regras_precificacao_${loja.id}`;
        const regrasSalvas = localStorage.getItem(keyStorage);

        let initDescAtacado = '20';
        let initTipoMinimoAtacado: 'valor' | 'quantidade_total' | 'minimo_sku' = 'valor';
        let initValorMinimoAtacado = '1500.00';
        let initQtdTotalMinimaAtacado = '50';
        let initQtdMinimaSkuAtacado = '6';

        let initDescAuto = '25';
        let initTipoMinimoDistribuidor: 'valor' | 'quantidade_total' | 'minimo_sku' = 'valor';
        let initValorMinimoAutoatacado = '3000.00';
        let initQtdTotalMinimaAutoatacado = '100';
        let initQtdMinimaSkuAutoatacado = '6';

        if (regrasSalvas) {
          try {
            const parsed = JSON.parse(regrasSalvas);
            if (parsed.descontoAtacado !== undefined) initDescAtacado = String(parsed.descontoAtacado);
            if (parsed.tipoMinimoAtacado === 'minimo_sku' || (!parsed.tipoMinimoAtacado && Number(parsed.qtdMinimaSkuAtacado) > 0 && !parsed.qtdTotalMinimaAtacado && !parsed.valorMinimoAtacado)) {
              initTipoMinimoAtacado = 'minimo_sku';
              initQtdMinimaSkuAtacado = String(parsed.qtdMinimaSkuAtacado || '6');
              initValorMinimoAtacado = '';
              initQtdTotalMinimaAtacado = '';
            } else if (parsed.tipoMinimoAtacado === 'quantidade_total' || parsed.tipoMinimoAtacado === 'quantidade' || Number(parsed.qtdTotalMinimaAtacado) > 0) {
              initTipoMinimoAtacado = 'quantidade_total';
              initQtdTotalMinimaAtacado = String(parsed.qtdTotalMinimaAtacado || '50');
              initValorMinimoAtacado = '';
              initQtdMinimaSkuAtacado = '';
            } else {
              initTipoMinimoAtacado = 'valor';
              initValorMinimoAtacado = String(parsed.valorMinimoAtacado ?? '1500.00');
              initQtdTotalMinimaAtacado = '';
              initQtdMinimaSkuAtacado = '';
            }

            if (parsed.descontoAutoatacado !== undefined) initDescAuto = String(parsed.descontoAutoatacado);
            if (parsed.tipoMinimoDistribuidor === 'minimo_sku' || (!parsed.tipoMinimoDistribuidor && Number(parsed.qtdMinimaSkuAutoatacado) > 0 && !parsed.qtdTotalMinimaAutoatacado && !parsed.valorMinimoAutoatacado)) {
              initTipoMinimoDistribuidor = 'minimo_sku';
              initQtdMinimaSkuAutoatacado = String(parsed.qtdMinimaSkuAutoatacado || '6');
              initValorMinimoAutoatacado = '';
              initQtdTotalMinimaAutoatacado = '';
            } else if (parsed.tipoMinimoDistribuidor === 'quantidade_total' || parsed.tipoMinimoDistribuidor === 'quantidade' || Number(parsed.qtdTotalMinimaAutoatacado) > 0) {
              initTipoMinimoDistribuidor = 'quantidade_total';
              initQtdTotalMinimaAutoatacado = String(parsed.qtdTotalMinimaAutoatacado || '100');
              initValorMinimoAutoatacado = '';
              initQtdMinimaSkuAutoatacado = '';
            } else {
              initTipoMinimoDistribuidor = 'valor';
              initValorMinimoAutoatacado = String(parsed.valorMinimoAutoatacado ?? '3000.00');
              initQtdTotalMinimaAutoatacado = '';
              initQtdMinimaSkuAutoatacado = '';
            }
          } catch (e) {
            // Ignora erro de parse
          }
        } else {
          if ((data as any).desconto_padrao_atacado_percentual !== undefined && (data as any).desconto_padrao_atacado_percentual !== null) {
            initDescAtacado = String((data as any).desconto_padrao_atacado_percentual);
          }
          if ((data as any).valor_minimo_padrao_atacado !== undefined && (data as any).valor_minimo_padrao_atacado !== null && Number((data as any).valor_minimo_padrao_atacado) > 0) {
            initTipoMinimoAtacado = 'valor';
            initValorMinimoAtacado = String((data as any).valor_minimo_padrao_atacado);
            initQtdTotalMinimaAtacado = '';
            initQtdMinimaSkuAtacado = '';
          } else if ((data as any).qtd_minima_sku_padrao_atacado !== undefined && Number((data as any).qtd_minima_sku_padrao_atacado) > 0 && !(data as any).qtd_minima_padrao_atacado) {
            initTipoMinimoAtacado = 'minimo_sku';
            initQtdMinimaSkuAtacado = String((data as any).qtd_minima_sku_padrao_atacado);
            initValorMinimoAtacado = '';
            initQtdTotalMinimaAtacado = '';
          } else if ((data as any).qtd_minima_padrao_atacado !== undefined && Number((data as any).qtd_minima_padrao_atacado) > 0) {
            initTipoMinimoAtacado = 'quantidade_total';
            initQtdTotalMinimaAtacado = String((data as any).qtd_minima_padrao_atacado);
            initValorMinimoAtacado = '';
            initQtdMinimaSkuAtacado = '';
          }

          if ((data as any).desconto_padrao_autoatacado_percentual !== undefined && (data as any).desconto_padrao_autoatacado_percentual !== null) {
            initDescAuto = String((data as any).desconto_padrao_autoatacado_percentual);
          }
          if ((data as any).valor_minimo_padrao_autoatacado !== undefined && (data as any).valor_minimo_padrao_autoatacado !== null && Number((data as any).valor_minimo_padrao_autoatacado) > 0) {
            initTipoMinimoDistribuidor = 'valor';
            initValorMinimoAutoatacado = String((data as any).valor_minimo_padrao_autoatacado);
            initQtdTotalMinimaAutoatacado = '';
            initQtdMinimaSkuAutoatacado = '';
          } else if ((data as any).qtd_minima_sku_padrao_autoatacado !== undefined && Number((data as any).qtd_minima_sku_padrao_autoatacado) > 0 && !(data as any).qtd_minima_padrao_autoatacado) {
            initTipoMinimoDistribuidor = 'minimo_sku';
            initQtdMinimaSkuAutoatacado = String((data as any).qtd_minima_sku_padrao_autoatacado);
            initValorMinimoAutoatacado = '';
            initQtdTotalMinimaAutoatacado = '';
          } else if ((data as any).qtd_minima_padrao_autoatacado !== undefined && Number((data as any).qtd_minima_padrao_autoatacado) > 0) {
            initTipoMinimoDistribuidor = 'quantidade_total';
            initQtdTotalMinimaAutoatacado = String((data as any).qtd_minima_padrao_autoatacado);
            initValorMinimoAutoatacado = '';
            initQtdMinimaSkuAutoatacado = '';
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

        setSnapshotTiposVendaInicial(JSON.stringify({
          varejo: configBanco.varejo !== false,
          atacado: configBanco.atacado !== false,
          distribuidor: configBanco.distribuidor !== false,
          descontoAtacado: String(initDescAtacado ?? ''),
          tipoMinimoAtacado: initTipoMinimoAtacado,
          valorMinimoAtacado: String(initValorMinimoAtacado ?? ''),
          qtdTotalMinimaAtacado: String(initQtdTotalMinimaAtacado ?? ''),
          qtdMinimaSkuAtacado: String(initQtdMinimaSkuAtacado ?? ''),
          descontoAutoatacado: String(initDescAuto ?? ''),
          tipoMinimoDistribuidor: initTipoMinimoDistribuidor,
          valorMinimoAutoatacado: String(initValorMinimoAutoatacado ?? ''),
          qtdTotalMinimaAutoatacado: String(initQtdTotalMinimaAutoatacado ?? ''),
          qtdMinimaSkuAutoatacado: String(initQtdMinimaSkuAutoatacado ?? '')
        }));
      }
    } catch (err: any) {
      console.warn('Erro ao carregar tipos de venda diretamente do Supabase:', err);
    } finally {
      setCarregandoTiposVenda(false);
    }
  };

  useEffect(() => {
    if (subTela === 'tipos-venda' && loja?.id) {
      carregarTiposVendaDoBanco();
    }
  }, [subTela, loja?.id]);

  const handleToggleTipoVenda = (tipo: 'varejo' | 'atacado' | 'distribuidor') => {
    const atual = {
      varejo: tipoVendaVarejo,
      atacado: tipoVendaAtacado,
      distribuidor: tipoVendaDistribuidor
    };
    const novoValor = !atual[tipo];
    const proximos = { ...atual, [tipo]: novoValor };
    const ativos = Object.values(proximos).filter(Boolean).length;

    if (ativos === 0) {
      setErroTiposVenda('Pelo menos um modelo de venda deve permanecer ativo na loja.');
      setTimeout(() => setErroTiposVenda(null), 4000);
      return;
    }

    setErroTiposVenda(null);
    if (tipo === 'varejo') setTipoVendaVarejo(novoValor);
    if (tipo === 'atacado') setTipoVendaAtacado(novoValor);
    if (tipo === 'distribuidor') setTipoVendaDistribuidor(novoValor);
  };

  const handleSalvarTiposVenda = async () => {
    if (!loja?.id) return;

    if (!tipoVendaVarejo && !tipoVendaAtacado && !tipoVendaDistribuidor) {
      setErroTiposVenda('Pelo menos uma modalidade de venda deve permanecer ativa na loja.');
      mostrarAviso('Pelo menos uma modalidade de venda deve permanecer ativa.', 'Seleção Obrigatória');
      return;
    }

    try {
      setSalvandoTiposVenda(true);
      setErroTiposVenda(null);

      const payloadTiposVenda = {
        varejo: Boolean(tipoVendaVarejo),
        atacado: Boolean(tipoVendaAtacado),
        distribuidor: Boolean(tipoVendaDistribuidor)
      };

      const extrasAtuais = (loja as any)?.configuracoes_extras || {};
      const novasExtras = {
        ...extrasAtuais,
        tipos_venda_ativos: payloadTiposVenda
      };

      // 1. Gravar explicitamente na coluna tipos_venda e espelhar em configuracoes_extras.tipos_venda_ativos
      const { error: erroComColuna } = await supabase
        .from('lojas')
        .update({
          tipos_venda: payloadTiposVenda,
          configuracoes_extras: novasExtras
        })
        .eq('id', loja.id);

      if (erroComColuna) {
        if (erroComColuna.code === '42703' || erroComColuna.message?.includes('tipos_venda')) {
          const { error: erroFallback } = await supabase
            .from('lojas')
            .update({
              configuracoes_extras: novasExtras
            })
            .eq('id', loja.id);
          if (erroFallback) throw erroFallback;
        } else {
          throw erroComColuna;
        }
      }

      // Processar regras de precificação com exclusão mútua estrita
      const descAtacadoNum = Number(descontoAtacado) || 0;
      const valAtacadoNum = tipoMinimoAtacado === 'valor' ? (Number(valorMinimoAtacado) || 0) : 0;
      const qtdTotAtacadoNum = tipoMinimoAtacado === 'quantidade_total' ? (Number(qtdTotalMinimaAtacado) || 0) : 0;
      const qtdSkuAtacadoNum = tipoMinimoAtacado === 'minimo_sku' ? (Number(qtdMinimaSkuAtacado) || 0) : 0;

      const descAutoNum = Number(descontoAutoatacado) || 0;
      const valAutoNum = tipoMinimoDistribuidor === 'valor' ? (Number(valorMinimoAutoatacado) || 0) : 0;
      const qtdTotAutoNum = tipoMinimoDistribuidor === 'quantidade_total' ? (Number(qtdTotalMinimaAutoatacado) || 0) : 0;
      const qtdSkuAutoNum = tipoMinimoDistribuidor === 'minimo_sku' ? (Number(qtdMinimaSkuAutoatacado) || 0) : 0;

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

      // Notificar outros componentes / abas sobre alteração nas regras de precificação
      window.dispatchEvent(new CustomEvent('hubi_regras_precificacao_alteradas', {
        detail: { lojaId: loja.id }
      }));

      // 2. Atualizar colunas de precificação e tipos de venda no Supabase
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

      salvouRecenteRef.current = true;
      forcarHidratacaoAposSalvarRef.current = true;
      hasUnsavedChangesRef.current = false;
      if (loja) {
        setLoja({
          ...loja,
          tipos_venda: payloadTiposVenda,
          configuracoes_extras: novasExtras
        });
      }
      await recarregarDadosLoja();
      limparInteracaoFisica();
      setSnapshotTiposVendaInicial(snapshotTiposVendaAtual);
      setSnapshotInicial(snapshotAtual);
      setTemAlteracoesNaoSalvas(false);

      mostrarToast('Tipos de venda e regras de precificação salvas com sucesso!');
      notificarConfiguracaoSalvaParaOnboarding('tipos_venda');
      mostrarSucesso('As modalidades e regras de precificação foram salvas e sincronizadas com o PDV e Catálogo.', 'Configurações Salvas');
    } catch (err: any) {
      console.error('Erro ao salvar tipos de venda:', err);
      const msg = err?.message || 'Falha ao gravar modalidades no banco de dados. Verifique a conexão e permissões.';
      setErroTiposVenda(msg);
      mostrarErro(msg, 'Erro ao Salvar');
    } finally {
      setSalvandoTiposVenda(false);
    }
  };

  // 2. DADOS DA LOJA & IDENTIFICAÇÃO
  const [nomeLoja, setNomeLoja] = useState<string>('');
  const [urlLogo, setUrlLogo] = useState<string>('');
  const [telefone, setTelefone] = useState<string>('');
  const [whatsapp, setWhatsapp] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [instagram, setInstagram] = useState<string>('');
  const [sobreLoja, setSobreLoja] = useState<string>('');
  const [enderecoLogradouro, setEnderecoLogradouro] = useState<string>('');
  const [enderecoNumero, setEnderecoNumero] = useState<string>('');
  const [enderecoBairro, setEnderecoBairro] = useState<string>('');
  const [enderecoComplemento, setEnderecoComplemento] = useState<string>('');
  const [enderecoCep, setEnderecoCep] = useState<string>('');
  const [enderecoCidade, setEnderecoCidade] = useState<string>('');
  const [enderecoEstado, setEnderecoEstado] = useState<string>('CE');
  const [buscandoCepLoja, setBuscandoCepLoja] = useState<boolean>(false);
  const [documento, setDocumento] = useState<string>('');
  const [razaoSocial, setRazaoSocial] = useState<string>('');

  const handleCepLojaChange = async (valorRaw: string) => {
    const digitos = valorRaw.replace(/\D/g, '').slice(0, 8);
    const formatado = digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;
    setEnderecoCep(formatado);

    if (digitos.length === 8) {
      setBuscandoCepLoja(true);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digitos}/json/`);
        if (res.ok) {
          const dados = await res.json();
          if (dados && !dados.erro) {
            if (dados.logradouro) setEnderecoLogradouro(dados.logradouro);
            if (dados.bairro) setEnderecoBairro(dados.bairro);
            if (dados.localidade) setEnderecoCidade(dados.localidade);
            if (dados.uf) setEnderecoEstado(String(dados.uf).toUpperCase().slice(0, 2));
          }
        }
      } catch {
        // Silencioso: mantém campos editáveis manualmente caso ViaCEP esteja indisponível
      } finally {
        setBuscandoCepLoja(false);
      }
    }
  };

  // 2.1 PERFIL DO NEGÓCIO & ESPECIALIZAÇÃO DA RUBI IA
  const [segmentoNegocio, setSegmentoNegocio] = useState<string>('geral');
  const [especialidadeNegocio, setEspecialidadeNegocio] = useState<string>('');
  const [tomVozRubi, setTomVozRubi] = useState<'consultivo' | 'tecnico' | 'amigavel' | 'formal'>('consultivo');
  const [geminiApiKey, setGeminiApiKey] = useState<string>('');
  const [mostrarGeminiKey, setMostrarGeminiKey] = useState<boolean>(false);
  const [copiadoGeminiKey, setCopiadoGeminiKey] = useState<boolean>(false);
  const [testandoGeminiKey, setTestandoGeminiKey] = useState<boolean>(false);
  const [resultadoTesteGemini, setResultadoTesteGemini] = useState<{
    sucesso: boolean;
    mensagem: string;
    modelo?: string;
  } | null>(null);
  const [modalComoObterGeminiApiKeyAberto, setModalComoObterGeminiApiKeyAberto] = useState<boolean>(false);
  const [googleSearchApiKey, setGoogleSearchApiKey] = useState<string>('');
  const [googleSearchCx, setGoogleSearchCx] = useState<string>('');

  const handleCopiarGeminiKey = async () => {
    const chaveLimpa = geminiApiKey.trim();
    if (!chaveLimpa) return;
    try {
      await navigator.clipboard.writeText(chaveLimpa);
      setCopiadoGeminiKey(true);
      setTimeout(() => setCopiadoGeminiKey(false), 2000);
    } catch {
      // Fallback silencioso sem expor a chave em logs
    }
  };

  const handleTestarGeminiKey = async () => {
    const chaveLimpa = geminiApiKey.trim();
    if (!chaveLimpa) {
      setResultadoTesteGemini({
        sucesso: false,
        mensagem: 'Informe a Chave de API do Google Gemini antes de testar.'
      });
      return;
    }

    try {
      setTestandoGeminiKey(true);
      setResultadoTesteGemini(null);
      const res = await testarChaveGemini(chaveLimpa);
      setResultadoTesteGemini(res);
    } catch {
      setResultadoTesteGemini({
        sucesso: false,
        mensagem: 'Erro ao testar a chave do Google Gemini.'
      });
    } finally {
      setTestandoGeminiKey(false);
    }
  };

  // 2.2 BUSCA DE FOTOS E RADAR DE PREÇOS SERPER.DEV (BYOK)
  const [serpApiKey, setSerpApiKey] = useState<string>('');
  const [mostrarSerperKey, setMostrarSerperKey] = useState<boolean>(false);
  const [testandoSerpApi, setTestandoSerpApi] = useState<boolean>(false);
  const [resultadoTesteSerpApi, setResultadoTesteSerpApi] = useState<{
    sucesso: boolean;
    mensagem: string;
    plano?: string;
    buscasRestantes?: number;
  } | null>(null);

  const handleTestarSerperKey = async () => {
    try {
      setTestandoSerpApi(true);
      setResultadoTesteSerpApi(null);
      const res = await testarConexaoSerpApi(serpApiKey);
      setResultadoTesteSerpApi(res);
    } catch (err: any) {
      setResultadoTesteSerpApi({
        sucesso: false,
        mensagem: err?.message || 'Erro ao testar a chave do Serper.dev.'
      });
    } finally {
      setTestandoSerpApi(false);
    }
  };

  // 3. RECIBO
  const [reciboAdicionarCliente, setReciboAdicionarCliente] = useState<boolean>(true);
  const [reciboExibirCodigo, setReciboExibirCodigo] = useState<boolean>(false);
  const [reciboCabecalho, setReciboCabecalho] = useState<string>('');
  const [reciboRodape, setReciboRodape] = useState<string>('');
  const [tipoImpressaoPadrao, setTipoImpressaoPadrao] = useState<'termica_80mm' | 'termica_58mm' | 'a4'>('termica_80mm');
  const [modalPreviewRecibo, setModalPreviewRecibo] = useState<boolean>(false);

  // 4. MEIOS DE PAGAMENTO & GATEWAYS
  const [provedorDigital, setProvedorDigital] = useState<
    'nenhum' | 'mercado_pago' | 'pagseguro' | 'asaas' | 'stripe' | 'picpay' | 'google_pay'
  >('nenhum');
  const [modalProvedor, setModalProvedor] = useState<boolean>(false);

  const [mpPublicKey, setMpPublicKey] = useState<string>('');
  const [mpAccessToken, setMpAccessToken] = useState<string>('');
  const mpAmbiente: 'producao' = 'producao';
  const [mpTaxaCredito, setMpTaxaCredito] = useState<number>(2.99);
  const [mpTaxaPix, setMpTaxaPix] = useState<number>(0.99);
  const [mpPrazoDias, setMpPrazoDias] = useState<number>(2);
  const [mpMaxParcelas, setMpMaxParcelas] = useState<number>(10);

  const [pagseguroEmail, setPagseguroEmail] = useState<string>('');
  const [pagseguroToken, setPagseguroToken] = useState<string>('');
  const [pagseguroPublicKey, setPagseguroPublicKey] = useState<string>('');

  const [asaasApiKey, setAsaasApiKey] = useState<string>('');
  const asaasAmbiente: 'producao' = 'producao';

  const [stripePublishableKey, setStripePublishableKey] = useState<string>('');
  const [stripeSecretKey, setStripeSecretKey] = useState<string>('');

  const [picpayToken, setPicpayToken] = useState<string>('');
  const [picpaySellerToken, setPicpaySellerToken] = useState<string>('');

  const [googlePayMerchantId, setGooglePayMerchantId] = useState<string>('');
  const [credencialPagamentoCopiada, setCredencialPagamentoCopiada] = useState<string | null>(null);
  const [credenciaisPagamentoVisiveis, setCredenciaisPagamentoVisiveis] = useState<Record<string, boolean>>({});
  const timerCopiaCredencialPagamentoRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerCopiaCredencialPagamentoRef.current !== null) {
        window.clearTimeout(timerCopiaCredencialPagamentoRef.current);
      }
    };
  }, []);

  const handleCopiarCredencialPagamento = async (chaveCampo: string, valor: string) => {
    if (!valor) return;
    try {
      await navigator.clipboard.writeText(valor);
      if (timerCopiaCredencialPagamentoRef.current !== null) {
        window.clearTimeout(timerCopiaCredencialPagamentoRef.current);
      }
      setCredencialPagamentoCopiada(chaveCampo);
      setMensagemToast('Copiado!');
      timerCopiaCredencialPagamentoRef.current = window.setTimeout(() => {
        setCredencialPagamentoCopiada((atual) => (atual === chaveCampo ? null : atual));
        setMensagemToast((atual) => (atual === 'Copiado!' ? '' : atual));
      }, 2000);
    } catch {
      // Fallback silencioso sem expor credenciais em logs
    }
  };

  const alternarVisibilidadeCredencialPagamento = (chaveCampo: string) => {
    setCredenciaisPagamentoVisiveis((prev) => ({
      ...prev,
      [chaveCampo]: !prev[chaveCampo],
    }));
  };

  const renderAcoesCredencialPagamento = (
    chaveCampo: string,
    valor: string,
    rotuloCampo: string,
    mascaravel: boolean
  ) => {
    const copiado = credencialPagamentoCopiada === chaveCampo;
    const visivel = Boolean(credenciaisPagamentoVisiveis[chaveCampo]);
    return (
      <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
        <button
          type="button"
          onClick={() => void handleCopiarCredencialPagamento(chaveCampo, valor)}
          disabled={!valor}
          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition"
          title={`Copiar ${rotuloCampo}`}
          aria-label={`Copiar ${rotuloCampo}`}
        >
          {copiado ? (
            <>
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Copiado!</span>
            </>
          ) : (
            <Copy className="w-4 h-4" />
          )}
        </button>
        {mascaravel && (
          <button
            type="button"
            onClick={() => alternarVisibilidadeCredencialPagamento(chaveCampo)}
            className="text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer transition"
            title={visivel ? `Ocultar ${rotuloCampo}` : `Exibir ${rotuloCampo}`}
            aria-label={visivel ? `Ocultar ${rotuloCampo}` : `Exibir ${rotuloCampo}`}
          >
            {visivel ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    );
  };

  // Meios Manuais / Presenciais
  const [aceitaPagamentoNaEntrega, setAceitaPagamentoNaEntrega] = useState<boolean>(loja?.aceita_pagamento_na_entrega === true);
  const [pixAtivo, setPixAtivo] = useState<boolean>(true);
  const [pixChave, setPixChave] = useState<string>('');
  const [pixOrientacoes, setPixOrientacoes] = useState<string>('');
  const [dinheiroAtivo, setDinheiroAtivo] = useState<boolean>(true);
  const [dinheiroDescricao, setDinheiroDescricao] = useState<string>('');
  const [debitoAtivo, setDebitoAtivo] = useState<boolean>(true);
  const [debitoDescricao, setDebitoDescricao] = useState<string>('');
  const [creditoAtivo, setCreditoAtivo] = useState<boolean>(true);
  const [creditoDescricao, setCreditoDescricao] = useState<string>('');
  const [outrosAtivo, setOutrosAtivo] = useState<boolean>(false);
  const [outrosDescricao, setOutrosDescricao] = useState<string>('');
  const [cadernetaAtiva, setCadernetaAtiva] = useState<boolean>(Boolean(loja?.caderneta_ativa ?? loja?.configuracoes_extras?.pagamentos?.caderneta_ativa));
  const [permitirFiado, setPermitirFiado] = useState<boolean>(
    Boolean(loja?.caderneta_ativa ?? loja?.configuracoes_extras?.pagamentos?.caderneta_ativa)
      ? false
      : (loja?.configuracoes_extras?.pagamentos?.permitir_fiado ?? true)
  );
  const [cicloPadraoCaderneta, setCicloPadraoCaderneta] = useState<CicloCaderneta>(() =>
    obterConfigCicloLoja(loja).ciclo
  );
  const [diaVencimentoPadraoCaderneta, setDiaVencimentoPadraoCaderneta] = useState<number>(() =>
    obterConfigCicloLoja(loja).diaVencimento1
  );
  const [diaSemanaPadraoCaderneta, setDiaSemanaPadraoCaderneta] = useState<number>(() =>
    obterConfigCicloLoja(loja).diaSemana
  );
  const [diaVencimento2PadraoCaderneta, setDiaVencimento2PadraoCaderneta] = useState<number>(() =>
    obterConfigCicloLoja(loja).diaVencimento2
  );

  // Prazos e Taxas Maquininha
  const [maqCreditoAtivo, setMaqCreditoAtivo] = useState<boolean>(true);
  const [maqCreditoDias, setMaqCreditoDias] = useState<number>(30);
  const [maqCreditoTaxa, setMaqCreditoTaxa] = useState<number>(2.99);
  const [maqDebitoAtivo, setMaqDebitoAtivo] = useState<boolean>(true);
  const [maqDebitoDias, setMaqDebitoDias] = useState<number>(1);
  const [maqDebitoTaxa, setMaqDebitoTaxa] = useState<number>(1.49);

  // 5. PEDIDOS, VENDAS E TAXAS
  const [exigirPesagemPreviaPagamento, setExigirPesagemPreviaPagamento] = useState<boolean>(false);
  const [usarTaxaVenda, setUsarTaxaVenda] = useState<boolean>(false);
  const [nomeTaxaVenda, setNomeTaxaVenda] = useState<string>('Taxa de Serviço');
  const [valorTaxaVenda, setValorTaxaVenda] = useState<number>(10);
  const [tipoTaxaVenda, setTipoTaxaVenda] = useState<'percentual' | 'fixo'>('percentual');
  const [aplicarTaxaVenda, setAplicarTaxaVenda] = useState<'adicionar' | 'incluida'>('adicionar');
  const [taxaVendaOpcional, setTaxaVendaOpcional] = useState<boolean>(false);

  const [usarTaxaCatalogo, setUsarTaxaCatalogo] = useState<boolean>(false);
  const [nomeTaxaCatalogo, setNomeTaxaCatalogo] = useState<string>('Taxa de Conveniência');
  const [valorTaxaCatalogo, setValorTaxaCatalogo] = useState<number>(5);
  const [tipoTaxaCatalogo, setTipoTaxaCatalogo] = useState<'percentual' | 'fixo'>('percentual');
  const [aplicarTaxaCatalogo, setAplicarTaxaCatalogo] = useState<'adicionar' | 'incluida'>('adicionar');
  const [taxaCatalogoSomenteEntrega, setTaxaCatalogoSomenteEntrega] = useState<boolean>(true);

  // Status de Pedidos (Opcionais com fallback padrão)
  const [statusEmSeparacao, setStatusEmSeparacao] = useState<boolean>(true);
  const [statusEmExpedicao, setStatusEmExpedicao] = useState<boolean>(true);
  const [statusAguardandoEnvio, setStatusAguardandoEnvio] = useState<boolean>(true);
  const [statusEnviado, setStatusEnviado] = useState<boolean>(true);
  const [statusEntregue, setStatusEntregue] = useState<boolean>(true);
  const [statusProntoRetirar, setStatusProntoRetirar] = useState<boolean>(true);
  const [statusCustomizados, setStatusCustomizados] = useState<StatusPedidoPersonalizado[]>([]);
  const [novoStatusNome, setNovoStatusNome] = useState<string>('');
  const [modalNovoStatus, setModalNovoStatus] = useState<boolean>(false);

  // 6. ENTREGA E RETIRADA
  const [trabalhoComEntregas, setTrabalhoComEntregas] = useState<boolean>(true);
  const [descricaoEntregas, setDescricaoEntregas] = useState<string>(
    'Entregas feitas via UBER envios / Motoboy para Fortaleza e região metropolitana.'
  );
  const [trabalhoComRetirada, setTrabalhoComRetirada] = useState<boolean>(false);
  const [descricaoRetirada, setDescricaoRetirada] = useState<string>(
    'Retirada disponível no balcão da loja em horário comercial.'
  );
  const [freteGratisAtivo, setFreteGratisAtivo] = useState<boolean>(false);
  const [freteGratisValorMinimo, setFreteGratisValorMinimo] = useState<number | string>(0);
  const [listaFormasEntrega, setListaFormasEntrega] = useState<FormaEntrega[]>([]);

  // Agenda & Atendimento a Domicílio / Visita Técnica
  const [trabalhaComAgenda, setTrabalhaComAgenda] = useState<boolean>(false);
  const [atendimentoDomicilioAtivo, setAtendimentoDomicilioAtivo] = useState<boolean>(false);
  const [taxaPadraoDomicilio, setTaxaPadraoDomicilio] = useState<number | string>(0);
  const [abaterTaxaDomicilioAoFechar, setAbaterTaxaDomicilioAoFechar] = useState<boolean>(false);
  const [limiteHorasComboDia, setLimiteHorasComboDia] = useState<number>(6);
  const [antecedenciaMinimaRemarcacaoHoras, setAntecedenciaMinimaRemarcacaoHoras] = useState<number>(2);
  const [limiteRemarcacoesCliente, setLimiteRemarcacoesCliente] = useState<number>(2);
  const [antecedenciaLembreteHoras, setAntecedenciaLembreteHoras] = useState<number>(24);

  // 7. EXPORTAÇÃO DE RELATÓRIOS
  const [dataInicioExport, setDataInicioExport] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return obterDataLocalYYYYMMDD(d);
  });
  const [dataFimExport, setDataFimExport] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [exportarVendas, setExportarVendas] = useState<boolean>(true);
  const [exportarProdutos, setExportarProdutos] = useState<boolean>(false);
  const [exportarClientes, setExportarClientes] = useState<boolean>(false);
  const [modalExportConcluido, setModalExportConcluido] = useState<boolean>(false);

  // 8. INTEGRAÇÃO COM PARCEIROS
  const [facebookPixelId, setFacebookPixelId] = useState<string>('');
  const [tiktokPixelId, setTiktokPixelId] = useState<string>('');
  const [modalTutorialParceiro, setModalTutorialParceiro] = useState<string | null>(null);

  // Registros na pilha de navegação (ESC Desktop e Voltar Mobile)
  useRegisterOverlay(modalProvedor, () => setModalProvedor(false), 'config-modal-provedor');
  useRegisterOverlay(modalPreviewRecibo, () => setModalPreviewRecibo(false), 'config-modal-preview');
  useRegisterOverlay(modalExportConcluido, () => setModalExportConcluido(false), 'config-modal-export');
  useRegisterOverlay(modalNovoStatus, () => setModalNovoStatus(false), 'config-modal-status');
  useRegisterOverlay(subTela !== 'menu', () => {
    verificarSaidaComConfirmacao(() => setSubTela('menu'));
  }, 'config-subtela');

  // Inicialização com dados da Loja
  useEffect(() => {
    if (loja) {
      const mesmaLojaJaCarregada = lojaIdCarregadaRef.current === loja.id;
      if (mesmaLojaJaCarregada && !forcarHidratacaoAposSalvarRef.current) {
        return;
      }
      forcarHidratacaoAposSalvarRef.current = false;
      salvouRecenteRef.current = false;
      lojaIdCarregadaRef.current = loja.id;
      const extras = loja.configuracoes_extras || {};
      const geral = extras.geral || {};
      const recibo = extras.recibo || {};
      const pagDigitais = extras.pagamentos_digitais || {};
      const mp = pagDigitais.mercado_pago || {};
      const pagSeg = pagDigitais.pagseguro || {};
      const gpay = pagDigitais.google_pay || {};
      const asaas = pagDigitais.asaas || {};
      const stripe = pagDigitais.stripe || {};
      const picpay = pagDigitais.picpay || {};
      const prazosMaq = extras.prazos_taxas_maquininhas || {};
      const pagManuais = extras.pagamentos || {};
      const taxas = extras.taxas_venda || {};
      const statusAtivos = extras.status_pedidos_ativos || {};
      const entregaRet = extras.entrega_retirada || {};
      const parceiros = extras.integracoes_parceiros || {};

      // Tipos de Venda (prioriza coluna tipos_venda com fallback para configuracoes_extras.tipos_venda_ativos)
      const tiposVenda = (loja as any)?.tipos_venda || extras.tipos_venda_ativos || {};
      setTipoVendaVarejo(tiposVenda.varejo !== false);
      setTipoVendaAtacado(tiposVenda.atacado !== false);
      setTipoVendaDistribuidor(tiposVenda.distribuidor !== false);

      // Geral
      setMoeda(geral.moeda || 'BR - R$');
      setCasasDecimais(geral.casas_decimais ?? extras.preferencias_gerais?.casas_decimais ?? true);
      setControlarEstoque(extras.controlar_estoque ?? geral.controlar_estoque ?? true);
      setTransacoesCanceladas(geral.transacoes_canceladas || extras.preferencias_gerais?.transacoes_canceladas || 'riscadas');
      setOrdenarProdutosPdv(geral.ordenar_produtos_pdv || 'cadastro');

      // Dados da Loja
      setNomeLoja(loja.nome_fantasia || '');
      setUrlLogo(loja.url_logo || '');
      setTelefone(loja.telefone || '');
      setWhatsapp(loja.whatsapp || '');
      setEmail(loja.email || '');
      setInstagram(loja.instagram || '');
      setSobreLoja(loja.sobre_loja || '');
      setEnderecoLogradouro(loja.endereco_logradouro || '');
      setEnderecoNumero(loja.endereco_numero || '');
      setEnderecoBairro(loja.endereco_bairro || '');
      setEnderecoComplemento(loja.endereco_complemento || '');
      setEnderecoCep(loja.endereco_cep || '');
      setEnderecoCidade(loja.endereco_cidade || '');
      setEnderecoEstado(loja.endereco_estado || 'CE');
      setDocumento(loja.numero_documento || '');
      setRazaoSocial(loja.razao_social || '');

      // Perfil do Negócio & Rubi IA
      const perfilNegocio = extras.perfil_negocio || {};
      const iaConfig = extras.ia || {};
      const segmentoOriginal = perfilNegocio.segmento || iaConfig.segmento || (loja as any)?.segmento || 'geral';
      setSegmentoNegocio(segmentoOriginal);
      setEspecialidadeNegocio(perfilNegocio.descricao_especialidade || '');
      setTomVozRubi(perfilNegocio.tom_voz || 'consultivo');
      setGeminiApiKey(loja.gemini_api_key || iaConfig.gemini_api_key || '');
      setGoogleSearchApiKey(iaConfig.google_search_api_key || localStorage.getItem('hubi_google_search_api_key') || '');
      setGoogleSearchCx(iaConfig.google_search_cx || localStorage.getItem('hubi_google_search_cx') || '');
      setSerpApiKey(loja.serper_api_key || '');

      // Recibo
      setReciboAdicionarCliente(recibo.adicionar_cliente ?? true);
      setReciboExibirCodigo(recibo.exibir_codigo_produto ?? false);
      setReciboCabecalho(recibo.cabecalho || '');
      setReciboRodape(recibo.rodape || '');
      setTipoImpressaoPadrao(recibo.tipo_impressao_padrao || 'termica_80mm');

      // Pagamentos Digitais
      const provAtivo =
        pagDigitais.provedor_ativo ||
        (mp.ativo
          ? 'mercado_pago'
          : pagSeg.ativo
          ? 'pagseguro'
          : asaas.ativo
          ? 'asaas'
          : stripe.ativo
          ? 'stripe'
          : picpay.ativo
          ? 'picpay'
          : gpay.ativo
          ? 'google_pay'
          : 'nenhum');
      setProvedorDigital(provAtivo as any);

      setMpPublicKey(mp.public_key || '');
      setMpAccessToken(mp.access_token || '');
      setMpTaxaCredito(Number(mp.taxa_credito_percentual ?? 2.99));
      setMpTaxaPix(Number(mp.taxa_pix_percentual ?? 0.99));
      setMpPrazoDias(Number(mp.prazo_dias ?? 2));
      setMpMaxParcelas(Number(mp.max_parcelas ?? 10));

      setPagseguroEmail(pagSeg.email || '');
      setPagseguroToken(pagSeg.token || '');
      setPagseguroPublicKey(pagSeg.public_key || '');

      setGooglePayMerchantId(gpay.merchant_id || '');

      setAsaasApiKey(asaas.api_key || '');

      setStripePublishableKey(stripe.publishable_key || '');
      setStripeSecretKey(stripe.secret_key || '');

      setPicpayToken(picpay.token || '');
      setPicpaySellerToken(picpay.seller_token || '');

      // Pagamentos Manuais
      setAceitaPagamentoNaEntrega(loja.aceita_pagamento_na_entrega === true);
      setPixAtivo(pagManuais.pix_ativo ?? true);
      setPixChave(pagManuais.pix_chave || loja.whatsapp || '');
      setPixOrientacoes(pagManuais.pix_orientacoes || '');
      setDinheiroAtivo(pagManuais.dinheiro_ativo ?? true);
      setDinheiroDescricao(pagManuais.dinheiro_orientacoes || '');
      setDebitoAtivo(pagManuais.debito_ativo ?? true);
      setDebitoDescricao(pagManuais.debito_orientacoes || '');
      setCreditoAtivo(pagManuais.credito_ativo ?? true);
      setCreditoDescricao(pagManuais.credito_orientacoes || '');
      setOutrosAtivo(pagManuais.outros_ativo ?? false);
      setOutrosDescricao(pagManuais.outros_orientacoes || '');
      const cadernetaInicial = Boolean(loja.caderneta_ativa ?? pagManuais.caderneta_ativa);
      const fiadoInicial = cadernetaInicial ? false : (pagManuais.permitir_fiado ?? true);
      const cicloCadernetaIni = obterConfigCicloLoja(loja);
      setPermitirFiado(fiadoInicial);
      setCadernetaAtiva(cadernetaInicial);
      setCicloPadraoCaderneta(cicloCadernetaIni.ciclo);
      setDiaVencimentoPadraoCaderneta(cicloCadernetaIni.diaVencimento1);
      setDiaSemanaPadraoCaderneta(cicloCadernetaIni.diaSemana);
      setDiaVencimento2PadraoCaderneta(cicloCadernetaIni.diaVencimento2);

      // Maquininhas Prazos
      setMaqCreditoAtivo(prazosMaq.credito_ativo ?? true);
      setMaqCreditoDias(Number(prazosMaq.credito_dias ?? 30));
      setMaqCreditoTaxa(Number(prazosMaq.credito_taxa_percentual ?? 2.99));
      setMaqDebitoAtivo(prazosMaq.debito_ativo ?? true);
      setMaqDebitoDias(Number(prazosMaq.debito_dias ?? 1));
      setMaqDebitoTaxa(Number(prazosMaq.debito_taxa_percentual ?? 1.49));

      // Taxas
      setExigirPesagemPreviaPagamento(Boolean(loja.exigir_pesagem_previa_pagamento));
      setUsarTaxaVenda(taxas.usar_taxa_pdv ?? false);
      setNomeTaxaVenda(taxas.nome_taxa_pdv || 'Taxa de Serviço');
      setValorTaxaVenda(Number(taxas.valor_taxa_pdv ?? 10));
      setTipoTaxaVenda(taxas.tipo_taxa_pdv || 'percentual');
      setAplicarTaxaVenda(taxas.aplicar_taxa_pdv || 'adicionar');
      setTaxaVendaOpcional(taxas.taxa_pdv_opcional ?? false);

      setUsarTaxaCatalogo(taxas.usar_taxa_catalogo ?? false);
      setNomeTaxaCatalogo(taxas.nome_taxa_catalogo || 'Taxa de Conveniência');
      setValorTaxaCatalogo(Number(taxas.valor_taxa_catalogo ?? 5));
      setTipoTaxaCatalogo(taxas.tipo_taxa_catalogo || 'percentual');
      setAplicarTaxaCatalogo(taxas.aplicar_taxa_catalogo || 'adicionar');
      setTaxaCatalogoSomenteEntrega(taxas.taxa_catalogo_somente_entrega ?? true);

      // Status Operacionais Opcionais (com fallback padrão)
      setStatusEmSeparacao(statusAtivos.em_separacao ?? statusAtivos.em_producao ?? true);
      setStatusEmExpedicao(statusAtivos.em_expedicao ?? true);
      setStatusAguardandoEnvio(statusAtivos.aguardando_envio ?? true);
      setStatusEnviado(statusAtivos.enviado ?? statusAtivos.saiu_para_entrega ?? true);
      setStatusEntregue(statusAtivos.entregue ?? true);
      setStatusProntoRetirar(statusAtivos.pronto_para_retirar ?? true);
      setStatusCustomizados(statusAtivos.status_personalizados || []);

      // Entrega / Retirada
      setTrabalhoComEntregas(entregaRet.trabalho_com_entregas ?? true);
      setDescricaoEntregas(entregaRet.descricao_entregas || '');
      const retiradaAtivaIni = loja.retirada_loja_ativa ?? entregaRet.trabalho_com_retirada ?? false;
      setTrabalhoComRetirada(retiradaAtivaIni);
      setDescricaoRetirada(entregaRet.descricao_retirada || '');
      const freteGratisAtivoIni = Boolean(loja.frete_gratis_ativo);
      const freteGratisValorMinIni = Number(loja.frete_gratis_valor_minimo ?? 0);
      setFreteGratisAtivo(freteGratisAtivoIni);
      setFreteGratisValorMinimo(freteGratisValorMinIni);

      // Agenda & Atendimento a Domicílio / Visita Técnica
      const trabalhaComAgendaIni = Boolean(loja.trabalha_com_agenda);
      const atendimentoDomicilioIni = Boolean(
        loja.trabalha_com_agenda && loja.atendimento_domicilio_ativo
      );
      const taxaDomicilioIni = Number(loja.taxa_padrao_domicilio ?? 0);
      const abaterTaxaIni = Boolean(loja.abater_taxa_domicilio_ao_fechar);
      setTrabalhaComAgenda(trabalhaComAgendaIni);
      setAtendimentoDomicilioAtivo(atendimentoDomicilioIni);
      setTaxaPadraoDomicilio(taxaDomicilioIni);
      setAbaterTaxaDomicilioAoFechar(abaterTaxaIni);
      setLimiteHorasComboDia(Math.max(1, Math.min(24, Number(loja.limite_horas_combo_dia ?? 6) || 6)));
      setAntecedenciaMinimaRemarcacaoHoras(
        Math.max(0, Math.round(Number(loja.antecedencia_minima_remarcacao_horas ?? 2)))
      );
      setLimiteRemarcacoesCliente(
        Math.max(0, Math.round(Number(loja.limite_remarcacoes_cliente ?? 2)))
      );
      setAntecedenciaLembreteHoras(
        Math.max(1, Math.round(Number(loja.antecedencia_lembrete_horas ?? 24) || 24))
      );

      let retBalcaoFinal = retiradaAtivaIni;
      let freteGratisFinal = freteGratisAtivoIni;
      let freteMinimoFinal = freteGratisValorMinIni;

      // Carga direta e prioritária das colunas booleanas de status da loja e shipping configs
      const inicializarConfiguracoesAsync = async () => {
        let statusLojaData: {
          status_em_separacao?: boolean | null;
          status_em_expedicao?: boolean | null;
          status_aguardando_envio?: boolean | null;
          status_enviado?: boolean | null;
          status_entregue?: boolean | null;
          status_pronto_para_retirar?: boolean | null;
        } | null = null;

        try {
          const { data } = await supabase
            .from('lojas')
            .select('status_em_separacao, status_em_expedicao, status_aguardando_envio, status_enviado, status_entregue, status_pronto_para_retirar')
            .eq('id', loja.id)
            .single();

          statusLojaData = data;

          if (statusLojaData) {
            if (typeof statusLojaData.status_em_separacao === 'boolean') {
              setStatusEmSeparacao(statusLojaData.status_em_separacao);
            }
            if (typeof statusLojaData.status_em_expedicao === 'boolean') {
              setStatusEmExpedicao(statusLojaData.status_em_expedicao);
            }
            if (typeof statusLojaData.status_aguardando_envio === 'boolean') {
              setStatusAguardandoEnvio(statusLojaData.status_aguardando_envio);
            }
            if (typeof statusLojaData.status_enviado === 'boolean') {
              setStatusEnviado(statusLojaData.status_enviado);
            }
            if (typeof statusLojaData.status_entregue === 'boolean') {
              setStatusEntregue(statusLojaData.status_entregue);
            }
            if (typeof statusLojaData.status_pronto_para_retirar === 'boolean') {
              setStatusProntoRetirar(statusLojaData.status_pronto_para_retirar);
            }
          }

          const { data: configData, error: errShip } = await supabase
            .from('loja_shipping_configs')
            .select('*')
            .eq('loja_id', loja.id)
            .maybeSingle();

          if (!errShip && configData) {
            retBalcaoFinal = Boolean(configData.retirada_balcao_ativa);
            freteGratisFinal = Boolean(configData.frete_gratis_ativo);
            freteMinimoFinal = Number(configData.frete_gratis_valor_minimo) || 0;
            setTrabalhoComRetirada(retBalcaoFinal);
            setFreteGratisAtivo(freteGratisFinal);
            setFreteGratisValorMinimo(freteMinimoFinal);
          }
        } catch (err: unknown) {
          console.warn('Erro ao carregar shipping config:', err);
        }

        // Leitura relacional de formas_pagamento para garantir estado exato de Fiado vs Caderneta vs Nenhum
        let fiadoInicialFinal = cadernetaInicial ? false : Boolean(pagManuais.permitir_fiado ?? false);
        try {
          const { data: fpsCrediario } = await supabase
            .from('formas_pagamento')
            .select('id, tipo, ativo')
            .eq('loja_id', loja.id)
            .eq('tipo', 'fiado');

          if (Array.isArray(fpsCrediario) && fpsCrediario.length > 0) {
            fiadoInicialFinal = cadernetaInicial ? false : fpsCrediario.some((fp) => Boolean(fp.ativo));
          }
        } catch (errFpRead) {
          console.warn('Aviso ao ler formas_pagamento (fiado):', errFpRead);
        }
        setPermitirFiado(fiadoInicialFinal);

        // Parceiros
        setFacebookPixelId(parceiros.facebook_pixel_id || '');
        setTiktokPixelId(parceiros.tiktok_pixel_id || '');

        setSnapshotInicial(
        gerarSnapshotConfig({
          moeda: geral.moeda || 'BR - R$',
          casasDecimais: geral.casas_decimais ?? extras.preferencias_gerais?.casas_decimais ?? true,
          controlarEstoque: extras.controlar_estoque ?? geral.controlar_estoque ?? true,
          transacoesCanceladas: geral.transacoes_canceladas || extras.preferencias_gerais?.transacoes_canceladas || 'riscadas',
          ordenarProdutosPdv: geral.ordenar_produtos_pdv || 'cadastro',
          segmentoNegocio: perfilNegocio.segmento || iaConfig.segmento || (loja as any)?.segmento || 'geral',
          especialidadeNegocio: perfilNegocio.descricao_especialidade || '',
          tomVozRubi: perfilNegocio.tom_voz || 'consultivo',
          geminiApiKey: loja.gemini_api_key || iaConfig.gemini_api_key || '',
          googleSearchApiKey: iaConfig.google_search_api_key || localStorage.getItem('hubi_google_search_api_key') || '',
          googleSearchCx: iaConfig.google_search_cx || localStorage.getItem('hubi_google_search_cx') || '',
          serpApiKey: loja.serper_api_key || '',
          nomeLoja: loja.nome_fantasia || '',
          urlLogo: loja.url_logo || '',
          telefone: loja.telefone || '',
          whatsapp: loja.whatsapp || '',
          email: loja.email || '',
          instagram: loja.instagram || '',
          sobreLoja: loja.sobre_loja || '',
          enderecoLogradouro: loja.endereco_logradouro || '',
          enderecoNumero: loja.endereco_numero || '',
          enderecoBairro: loja.endereco_bairro || '',
          enderecoComplemento: loja.endereco_complemento || '',
          enderecoCep: loja.endereco_cep || '',
          enderecoCidade: loja.endereco_cidade || '',
          enderecoEstado: loja.endereco_estado || 'CE',
          documento: loja.numero_documento || '',
          razaoSocial: loja.razao_social || '',
          reciboAdicionarCliente: recibo.adicionar_cliente ?? true,
          reciboExibirCodigo: recibo.exibir_codigo_produto ?? false,
          reciboCabecalho: recibo.cabecalho || '',
          reciboRodape: recibo.rodape || '',
          tipoImpressaoPadrao: recibo.tipo_impressao_padrao || 'termica_80mm',
          provedorDigital: provAtivo,
          mpPublicKey: mp.public_key || '',
          mpAccessToken: mp.access_token || '',
          mpTaxaCredito: mp.taxa_credito_percentual ?? 2.99,
          mpTaxaPix: mp.taxa_pix_percentual ?? 0.99,
          mpPrazoDias: mp.prazo_dias ?? 2,
          mpMaxParcelas: mp.max_parcelas ?? 10,
          pagseguroEmail: pagSeg.email || '',
          pagseguroToken: pagSeg.token || '',
          pagseguroPublicKey: pagSeg.public_key || '',
          googlePayMerchantId: gpay.merchant_id || '',
          asaasApiKey: asaas.api_key || '',
          asaasAmbiente: 'producao',
          stripePublishableKey: stripe.publishable_key || '',
          stripeSecretKey: stripe.secret_key || '',
          picpayToken: picpay.token || '',
          picpaySellerToken: picpay.seller_token || '',
          aceitaPagamentoNaEntrega: loja.aceita_pagamento_na_entrega === true,
          pixAtivo: pagManuais.pix_ativo ?? true,
          pixChave: pagManuais.pix_chave || loja.whatsapp || '',
          pixOrientacoes: pagManuais.pix_orientacoes || '',
          dinheiroAtivo: pagManuais.dinheiro_ativo ?? true,
          dinheiroDescricao: pagManuais.dinheiro_orientacoes || '',
          debitoAtivo: pagManuais.debito_ativo ?? true,
          debitoDescricao: pagManuais.debito_orientacoes || '',
          creditoAtivo: pagManuais.credito_ativo ?? true,
          creditoDescricao: pagManuais.credito_orientacoes || '',
          outrosAtivo: pagManuais.outros_ativo ?? false,
          outrosDescricao: pagManuais.outros_orientacoes || '',
          permitirFiado: fiadoInicialFinal,
          cadernetaAtiva: cadernetaInicial,
          cicloPadraoCaderneta: cicloCadernetaIni.ciclo,
          diaVencimentoPadraoCaderneta: cicloCadernetaIni.diaVencimento1,
          diaSemanaPadraoCaderneta: cicloCadernetaIni.diaSemana,
          diaVencimento2PadraoCaderneta: cicloCadernetaIni.diaVencimento2,
          maqCreditoAtivo: prazosMaq.credito_ativo ?? true,
          maqCreditoDias: prazosMaq.credito_dias ?? 30,
          maqCreditoTaxa: prazosMaq.credito_taxa_percentual ?? 2.99,
          maqDebitoAtivo: prazosMaq.debito_ativo ?? true,
          maqDebitoDias: prazosMaq.debito_dias ?? 1,
          maqDebitoTaxa: prazosMaq.debito_taxa_percentual ?? 1.49,
          usarTaxaVenda: taxas.usar_taxa_pdv ?? false,
          nomeTaxaVenda: taxas.nome_taxa_pdv || 'Taxa de Serviço',
          valorTaxaVenda: taxas.valor_taxa_pdv ?? 10,
          tipoTaxaVenda: taxas.tipo_taxa_pdv || 'percentual',
          aplicarTaxaVenda: taxas.aplicar_taxa_pdv || 'adicionar',
          taxaVendaOpcional: taxas.taxa_pdv_opcional ?? false,
          usarTaxaCatalogo: taxas.usar_taxa_catalogo ?? false,
          nomeTaxaCatalogo: taxas.nome_taxa_catalogo || 'Taxa de Conveniência',
          valorTaxaCatalogo: taxas.valor_taxa_catalogo ?? 5,
          tipoTaxaCatalogo: taxas.tipo_taxa_catalogo || 'percentual',
          aplicarTaxaCatalogo: taxas.aplicar_taxa_catalogo || 'adicionar',
          taxaCatalogoSomenteEntrega: taxas.taxa_catalogo_somente_entrega ?? true,
          statusEmSeparacao: typeof statusLojaData?.status_em_separacao === 'boolean' ? statusLojaData.status_em_separacao : (statusAtivos.em_separacao ?? statusAtivos.em_producao ?? true),
          statusEmExpedicao: typeof statusLojaData?.status_em_expedicao === 'boolean' ? statusLojaData.status_em_expedicao : (statusAtivos.em_expedicao ?? true),
          statusAguardandoEnvio: typeof statusLojaData?.status_aguardando_envio === 'boolean' ? statusLojaData.status_aguardando_envio : (statusAtivos.aguardando_envio ?? true),
          statusEnviado: typeof statusLojaData?.status_enviado === 'boolean' ? statusLojaData.status_enviado : (statusAtivos.enviado ?? statusAtivos.saiu_para_entrega ?? true),
          statusEntregue: typeof statusLojaData?.status_entregue === 'boolean' ? statusLojaData.status_entregue : (statusAtivos.entregue ?? true),
          statusProntoRetirar: typeof statusLojaData?.status_pronto_para_retirar === 'boolean' ? statusLojaData.status_pronto_para_retirar : (statusAtivos.pronto_para_retirar ?? true),
          trabalhoComEntregas: entregaRet.trabalho_com_entregas ?? true,
          descricaoEntregas: entregaRet.descricao_entregas || '',
          trabalhoComRetirada: retBalcaoFinal,
          descricaoRetirada: entregaRet.descricao_retirada || '',
          freteGratisAtivo: freteGratisFinal,
          freteGratisValorMinimo: freteMinimoFinal,
          trabalhaComAgenda: trabalhaComAgendaIni,
          atendimentoDomicilioAtivo: atendimentoDomicilioIni,
          taxaPadraoDomicilio: taxaDomicilioIni,
          abaterTaxaDomicilioAoFechar: abaterTaxaIni,
          facebookPixelId: parceiros.facebook_pixel_id || '',
          tiktokPixelId: parceiros.tiktok_pixel_id || '',
          tipoVendaVarejo: tiposVenda.varejo !== false,
          tipoVendaAtacado: tiposVenda.atacado !== false,
          tipoVendaDistribuidor: tiposVenda.distribuidor !== false
        })
      );

      setTemAlteracoesNaoSalvas(false);
      carregarFormasEntrega();
    };

    inicializarConfiguracoesAsync();
  }
}, [loja]);

  const carregarFormasEntrega = async () => {
    if (!loja?.id) return;
    const { data } = await supabase
      .from('formas_entrega')
      .select('*')
      .eq('loja_id', loja.id)
      .order('criado_em');
    if (data) setListaFormasEntrega(data);
  };

  const mostrarToast = (msg: string) => {
    setMensagemToast(msg);
    setTimeout(() => setMensagemToast(''), 3500);
  };

  const copiarTexto = async (texto: string, label: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoTexto(label);
      setTimeout(() => setCopiadoTexto(''), 2500);
    } catch (err) {
      console.error('Falha ao copiar:', err);
    }
  };

  const handleSelecionarSegmento = (segId: string) => {
    setSegmentoNegocio(segId);
    marcarInteracaoFisica();
  };

  const handleSalvarTodasConfiguracoes = async () => {
    if (!loja?.id) return;
    if (!geminiApiKey.trim()) {
      mostrarAviso(
        'A Chave de API do Google Gemini é obrigatória para salvar as configurações da loja. Por favor, preencha o campo em Dados da Loja / IA.',
        'Chave do Gemini Obrigatória'
      );
      setSubTela('dados-loja');
      setSalvando(false);
      return;
    }
    try {
      setSalvando(true);
      const extrasAtuais = loja.configuracoes_extras || {};

      const novasExtras = {
        ...extrasAtuais,
        tipos_venda_ativos: {
          varejo: tipoVendaVarejo,
          atacado: tipoVendaAtacado,
          distribuidor: tipoVendaDistribuidor
        },
        controlar_estoque: controlarEstoque,
        geral: {
          moeda,
          casas_decimais: casasDecimais,
          controlar_estoque: controlarEstoque,
          transacoes_canceladas: transacoesCanceladas,
          ordenar_produtos_pdv: ordenarProdutosPdv
        },
        preferencias_gerais: {
          casas_decimais: casasDecimais,
          controlar_estoque: controlarEstoque,
          transacoes_canceladas: transacoesCanceladas
        },
        recibo: {
          ...extrasAtuais.recibo,
          adicionar_cliente: reciboAdicionarCliente,
          exibir_codigo_produto: reciboExibirCodigo,
          cabecalho: reciboCabecalho,
          rodape: reciboRodape,
          tipo_impressao_padrao: tipoImpressaoPadrao
        },
        taxas_venda: {
          usar_taxa_pdv: usarTaxaVenda,
          nome_taxa_pdv: nomeTaxaVenda,
          valor_taxa_pdv: Number(valorTaxaVenda),
          tipo_taxa_pdv: tipoTaxaVenda,
          aplicar_taxa_pdv: aplicarTaxaVenda,
          taxa_pdv_opcional: taxaVendaOpcional,
          usar_taxa_catalogo: usarTaxaCatalogo,
          nome_taxa_catalogo: nomeTaxaCatalogo,
          valor_taxa_catalogo: Number(valorTaxaCatalogo),
          tipo_taxa_catalogo: tipoTaxaCatalogo,
          aplicar_taxa_catalogo: aplicarTaxaCatalogo,
          taxa_catalogo_somente_entrega: taxaCatalogoSomenteEntrega
        },
        status_pedidos_ativos: {
          em_separacao: statusEmSeparacao,
          em_expedicao: statusEmExpedicao,
          aguardando_envio: statusAguardandoEnvio,
          enviado: statusEnviado,
          entregue: statusEntregue,
          pronto_para_retirar: statusProntoRetirar,
          // Retrocompatibilidade
          em_producao: statusEmSeparacao,
          saiu_para_entrega: statusEnviado,
          status_personalizados: statusCustomizados
        },
        entrega_retirada: {
          trabalho_com_entregas: trabalhoComEntregas,
          descricao_entregas: descricaoEntregas,
          trabalho_com_retirada: trabalhoComRetirada,
          descricao_retirada: descricaoRetirada
        },
        atendimento_domicilio: {
          taxa_padrao: typeof taxaPadraoDomicilio === 'number'
            ? taxaPadraoDomicilio
            : (parseFloat(String(taxaPadraoDomicilio).replace(',', '.')) || 0.00),
          abater_ao_fechar: Boolean(abaterTaxaDomicilioAoFechar)
        },
        pagamentos: {
          permitir_fiado: cadernetaAtiva ? false : Boolean(permitirFiado),
          caderneta_ativa: Boolean(cadernetaAtiva),
          ciclo_padrao_caderneta: cicloPadraoCaderneta,
          dia_vencimento_padrao_caderneta: Number(diaVencimentoPadraoCaderneta || 10),
          dia_semana_padrao_caderneta: cicloPadraoCaderneta === 'semanal' ? Number(diaSemanaPadraoCaderneta) : null,
          dia_vencimento_2_padrao_caderneta: cicloPadraoCaderneta === 'quinzenal' ? Number(diaVencimento2PadraoCaderneta || 25) : null,
          pix_ativo: Boolean(pixAtivo),
          pix_chave: pixChave,
          pix_orientacoes: pixOrientacoes,
          dinheiro_ativo: Boolean(dinheiroAtivo),
          dinheiro_orientacoes: dinheiroDescricao,
          debito_ativo: Boolean(debitoAtivo),
          debito_orientacoes: debitoDescricao,
          credito_ativo: Boolean(creditoAtivo),
          credito_orientacoes: creditoDescricao,
          outros_ativo: Boolean(outrosAtivo),
          outros_orientacoes: outrosDescricao
        },
        pagamentos_digitais: {
          provedor_ativo: provedorDigital,
          mercado_pago: {
            ativo: provedorDigital === 'mercado_pago',
            ambiente: mpAmbiente,
            public_key: mpPublicKey,
            access_token: mpAccessToken,
            taxa_credito_percentual: mpTaxaCredito,
            taxa_pix_percentual: mpTaxaPix,
            prazo_dias: mpPrazoDias,
            max_parcelas: mpMaxParcelas
          },
          pagseguro: {
            ativo: provedorDigital === 'pagseguro',
            email: pagseguroEmail,
            token: pagseguroToken,
            public_key: pagseguroPublicKey
          },
          google_pay: {
            ativo: provedorDigital === 'google_pay',
            merchant_id: googlePayMerchantId,
            merchant_name: nomeLoja
          },
          asaas: {
            ativo: provedorDigital === 'asaas',
            api_key: asaasApiKey,
            ambiente: asaasAmbiente
          },
          stripe: {
            ativo: provedorDigital === 'stripe',
            publishable_key: stripePublishableKey,
            secret_key: stripeSecretKey
          },
          picpay: {
            ativo: provedorDigital === 'picpay',
            token: picpayToken,
            seller_token: picpaySellerToken
          }
        },
        prazos_taxas_maquininhas: {
          credito_ativo: maqCreditoAtivo,
          credito_dias: maqCreditoDias,
          credito_taxa_percentual: maqCreditoTaxa,
          debito_ativo: maqDebitoAtivo,
          debito_dias: maqDebitoDias,
          debito_taxa_percentual: maqDebitoTaxa
        },
        integracoes_parceiros: {
          facebook_pixel_id: facebookPixelId,
          tiktok_pixel_id: tiktokPixelId,
          facebook_catalog_feed_ativo: true,
          google_merchant_feed_ativo: true
        },
        perfil_negocio: {
          segmento: segmentoNegocio,
          descricao_especialidade: especialidadeNegocio.trim(),
          tom_voz: tomVozRubi
        },
        ia: {
          segmento: segmentoNegocio,
          gemini_api_key: geminiApiKey.trim(),
          google_search_api_key: googleSearchApiKey.trim(),
          google_search_cx: googleSearchCx.trim(),
          serper_api_key: serpApiKey.trim() || undefined
        }
      };

      const { error } = await supabase
        .from('lojas')
        .update({
          nome_fantasia: nomeLoja,
          razao_social: razaoSocial,
          numero_documento: documento,
          tipo_documento: documento.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF',
          telefone,
          whatsapp,
          email,
          instagram,
          sobre_loja: sobreLoja,
          url_logo: urlLogo,
          endereco_logradouro: enderecoLogradouro,
          endereco_numero: enderecoNumero,
          endereco_bairro: enderecoBairro,
          endereco_complemento: enderecoComplemento,
          endereco_cep: enderecoCep,
          endereco_cidade: enderecoCidade,
          endereco_estado: enderecoEstado,
          gemini_api_key: geminiApiKey.trim(),
          serper_api_key: serpApiKey.trim() || null,
          retirada_loja_ativa: Boolean(trabalhoComRetirada),
          aceita_pagamento_na_entrega: Boolean(aceitaPagamentoNaEntrega),
          exigir_pesagem_previa_pagamento: Boolean(exigirPesagemPreviaPagamento),
          frete_gratis_ativo: Boolean(freteGratisAtivo),
          frete_gratis_valor_minimo: typeof freteGratisValorMinimo === 'number'
            ? freteGratisValorMinimo
            : (parseFloat(String(freteGratisValorMinimo).replace(',', '.')) || 0.00),
          trabalha_com_agenda: Boolean(trabalhaComAgenda),
          atendimento_domicilio_ativo: Boolean(trabalhaComAgenda && atendimentoDomicilioAtivo),
          taxa_padrao_domicilio: typeof taxaPadraoDomicilio === 'number'
            ? taxaPadraoDomicilio
            : (parseFloat(String(taxaPadraoDomicilio).replace(',', '.')) || 0.00),
          abater_taxa_domicilio_ao_fechar: Boolean(abaterTaxaDomicilioAoFechar),
          limite_horas_combo_dia: Math.max(1, Math.min(24, Math.round(Number(limiteHorasComboDia) || 6))),
          antecedencia_minima_remarcacao_horas: Math.max(0, Math.round(Number(antecedenciaMinimaRemarcacaoHoras) || 0)),
          limite_remarcacoes_cliente: Math.max(0, Math.round(Number(limiteRemarcacoesCliente) || 0)),
          antecedencia_lembrete_horas: Math.max(1, Math.round(Number(antecedenciaLembreteHoras) || 24)),
          status_em_separacao: statusEmSeparacao,
          status_em_expedicao: statusEmExpedicao,
          status_aguardando_envio: statusAguardandoEnvio,
          status_enviado: statusEnviado,
          status_entregue: statusEntregue,
          status_pronto_para_retirar: statusProntoRetirar,
          caderneta_ativa: Boolean(cadernetaAtiva),
          ciclo_padrao_caderneta: cicloPadraoCaderneta,
          dia_vencimento_padrao_caderneta: Number(diaVencimentoPadraoCaderneta || 10),
          dia_semana_padrao_caderneta: cicloPadraoCaderneta === 'semanal' ? Number(diaSemanaPadraoCaderneta) : null,
          dia_vencimento_2_padrao_caderneta: cicloPadraoCaderneta === 'quinzenal' ? Number(diaVencimento2PadraoCaderneta || 25) : null,
          tipos_venda: {
            varejo: tipoVendaVarejo,
            atacado: tipoVendaAtacado,
            distribuidor: tipoVendaDistribuidor
          },
          configuracoes_extras: novasExtras
        })
        .eq('id', loja.id);

      if (error) {
        if (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('column') || error.message?.includes('tipos_venda')) {
          const { error: erroFallback } = await supabase
            .from('lojas')
            .update({
              nome_fantasia: nomeLoja,
              razao_social: razaoSocial,
              numero_documento: documento,
              tipo_documento: documento.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF',
              telefone,
              whatsapp,
              email,
              instagram,
              sobre_loja: sobreLoja,
              url_logo: urlLogo,
              endereco_logradouro: enderecoLogradouro,
              endereco_numero: enderecoNumero,
              endereco_bairro: enderecoBairro,
              endereco_complemento: enderecoComplemento,
              endereco_cep: enderecoCep,
              endereco_cidade: enderecoCidade,
              endereco_estado: enderecoEstado,
              gemini_api_key: geminiApiKey.trim(),
              serper_api_key: serpApiKey.trim() || null,
              retirada_loja_ativa: Boolean(trabalhoComRetirada),
              aceita_pagamento_na_entrega: Boolean(aceitaPagamentoNaEntrega),
              exigir_pesagem_previa_pagamento: Boolean(exigirPesagemPreviaPagamento),
              frete_gratis_ativo: Boolean(freteGratisAtivo),
              frete_gratis_valor_minimo: typeof freteGratisValorMinimo === 'number'
                ? freteGratisValorMinimo
                : (parseFloat(String(freteGratisValorMinimo).replace(',', '.')) || 0.00),
              trabalha_com_agenda: Boolean(trabalhaComAgenda),
              atendimento_domicilio_ativo: Boolean(trabalhaComAgenda && atendimentoDomicilioAtivo),
              taxa_padrao_domicilio: typeof taxaPadraoDomicilio === 'number'
                ? taxaPadraoDomicilio
                : (parseFloat(String(taxaPadraoDomicilio).replace(',', '.')) || 0.00),
              abater_taxa_domicilio_ao_fechar: Boolean(abaterTaxaDomicilioAoFechar),
              status_em_separacao: statusEmSeparacao,
              status_em_expedicao: statusEmExpedicao,
              status_aguardando_envio: statusAguardandoEnvio,
              status_enviado: statusEnviado,
              status_entregue: statusEntregue,
              status_pronto_para_retirar: statusProntoRetirar,
              caderneta_ativa: Boolean(cadernetaAtiva),
              dia_vencimento_padrao_caderneta: Number(diaVencimentoPadraoCaderneta || 10),
              configuracoes_extras: novasExtras
            })
            .eq('id', loja.id);
          if (erroFallback) {
            const { error: erroMinimo } = await supabase
              .from('lojas')
              .update({
                nome_fantasia: nomeLoja,
                razao_social: razaoSocial,
                numero_documento: documento,
                tipo_documento: documento.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF',
                telefone,
                whatsapp,
                email,
                instagram,
                sobre_loja: sobreLoja,
                url_logo: urlLogo,
                endereco_logradouro: enderecoLogradouro,
                endereco_numero: enderecoNumero,
                endereco_bairro: enderecoBairro,
                endereco_complemento: enderecoComplemento,
                endereco_cep: enderecoCep,
                endereco_cidade: enderecoCidade,
                endereco_estado: enderecoEstado,
                gemini_api_key: geminiApiKey.trim(),
                aceita_pagamento_na_entrega: Boolean(aceitaPagamentoNaEntrega),
                configuracoes_extras: novasExtras
              })
              .eq('id', loja.id);
            if (erroMinimo) {
              const { error: erroMinimoSemCol } = await supabase
                .from('lojas')
                .update({
                  nome_fantasia: nomeLoja,
                  razao_social: razaoSocial,
                  numero_documento: documento,
                  tipo_documento: documento.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF',
                  telefone,
                  whatsapp,
                  email,
                  instagram,
                  sobre_loja: sobreLoja,
                  url_logo: urlLogo,
                  endereco_logradouro: enderecoLogradouro,
                  endereco_numero: enderecoNumero,
                  endereco_bairro: enderecoBairro,
                  endereco_complemento: enderecoComplemento,
                  endereco_cep: enderecoCep,
                  endereco_cidade: enderecoCidade,
                  endereco_estado: enderecoEstado,
                  gemini_api_key: geminiApiKey.trim(),
                  configuracoes_extras: novasExtras
                })
                .eq('id', loja.id);
              if (erroMinimoSemCol) throw erroMinimoSemCol;
              console.warn('[ConfiguracoesLoja] Não foi possível salvar aceita_pagamento_na_entrega:', erroMinimo.message);
            }
          }
        } else {
          throw error;
        }
      }

      // Sincronizar status ativo na tabela formas_pagamento da loja
      try {
        const fiadoEfetivo = cadernetaAtiva ? false : Boolean(permitirFiado);
        const mapaAtivosPorTipo: Record<string, boolean> = {
          pix: Boolean(pixAtivo),
          dinheiro: Boolean(dinheiroAtivo),
          cartao_debito: Boolean(debitoAtivo),
          cartao_credito: Boolean(creditoAtivo),
          fiado: fiadoEfetivo,
          caderneta: Boolean(cadernetaAtiva)
        };
        await Promise.all(
          Object.entries(mapaAtivosPorTipo).map(([tipoFp, ativoFp]) =>
            supabase
              .from('formas_pagamento')
              .update({ ativo: ativoFp })
              .eq('loja_id', loja.id)
              .eq('tipo', tipoFp)
          )
        );

        if (fiadoEfetivo) {
          const { data: fpFiadoExistente } = await supabase
            .from('formas_pagamento')
            .select('id')
            .eq('loja_id', loja.id)
            .eq('tipo', 'fiado')
            .limit(1);

          if (!fpFiadoExistente || fpFiadoExistente.length === 0) {
            await supabase.from('formas_pagamento').insert({
              loja_id: loja.id,
              nome: 'Fiado / Venda a Prazo',
              tipo: 'fiado',
              ativo: true,
              exibir_catalogo: false
            });
          }
        }

        window.dispatchEvent(
          new CustomEvent('hubi:pagamentos-atualizados', {
            detail: {
              lojaId: loja.id,
              cadernetaAtiva: Boolean(cadernetaAtiva),
              fiadoAtivo: fiadoEfetivo
            }
          })
        );
      } catch (errFpSync) {
        console.warn('Aviso ao sincronizar formas_pagamento:', errFpSync);
      }

      const valorMinimoNum = typeof freteGratisValorMinimo === 'number'
        ? freteGratisValorMinimo
        : (parseFloat(String(freteGratisValorMinimo).replace(',', '.')) || 0.00);

      const cepOrigemLimpo = (enderecoCep || '').replace(/\D/g, '');
      let coordsOrigemResolvidas: { latitude: number; longitude: number } | null = null;
      if (cepOrigemLimpo.length === 8 || enderecoLogradouro.trim() || enderecoCidade.trim()) {
        const linhaEndOrigem = [
          enderecoLogradouro.trim(),
          enderecoNumero.trim(),
          enderecoBairro.trim(),
          enderecoCidade.trim(),
          enderecoEstado.trim().toUpperCase(),
          cepOrigemLimpo
        ]
          .filter(Boolean)
          .join(', ');
        coordsOrigemResolvidas = await obterCoordenadasPorCepOuEndereco(cepOrigemLimpo, linhaEndOrigem, {
          logradouro: enderecoLogradouro.trim(),
          numero: enderecoNumero.trim(),
          bairro: enderecoBairro.trim(),
          cidade: enderecoCidade.trim(),
          uf: enderecoEstado.trim().toUpperCase()
        });
      }

      // Inclusão obrigatória no Payload do UPDATE para loja_shipping_configs
      const payloadShipping: Record<string, unknown> = {
        retirada_balcao_ativa: Boolean(trabalhoComRetirada),
        retirada_loja_ativa: Boolean(trabalhoComRetirada),
        permite_retirada_loja: Boolean(trabalhoComRetirada),
        frete_gratis_ativo: Boolean(freteGratisAtivo),
        frete_gratis_valor_minimo: Number(valorMinimoNum) || 0.00,
        ...(cepOrigemLimpo ? { origem_cep: cepOrigemLimpo } : {}),
        ...(enderecoLogradouro.trim() ? { origem_logradouro: enderecoLogradouro.trim() } : {}),
        ...(enderecoNumero.trim() ? { origem_numero: enderecoNumero.trim() } : {}),
        origem_complemento: enderecoComplemento.trim() || null,
        ...(enderecoBairro.trim() ? { origem_bairro: enderecoBairro.trim() } : {}),
        ...(enderecoCidade.trim() ? { origem_cidade: enderecoCidade.trim() } : {}),
        ...(enderecoEstado.trim() ? { origem_uf: enderecoEstado.trim().toUpperCase() } : {}),
        ...(coordsOrigemResolvidas
          ? {
              origem_latitude: coordsOrigemResolvidas.latitude,
              origem_longitude: coordsOrigemResolvidas.longitude
            }
          : {}),
        atualizado_em: new Date().toISOString(),
      };

      const { error: erroShipping } = await supabase
        .from('loja_shipping_configs')
        .update(payloadShipping)
        .eq('loja_id', loja.id);

      if (erroShipping) {
        console.warn('Aviso ao atualizar loja_shipping_configs:', erroShipping);
      }

      await salvarSerpApiKey(
        serpApiKey.trim(),
        loja.id,
        { ...loja, configuracoes_extras: novasExtras },
        true
      );
      setGoogleSearchConfig(googleSearchApiKey.trim(), googleSearchCx.trim());
      const taxaDomicilioFinal = typeof taxaPadraoDomicilio === 'number'
        ? taxaPadraoDomicilio
        : (parseFloat(String(taxaPadraoDomicilio).replace(',', '.')) || 0.00);
      setLoja({
        ...loja,
        nome_fantasia: nomeLoja,
        telefone,
        whatsapp,
        url_logo: urlLogo,
        gemini_api_key: geminiApiKey.trim() || null,
        serper_api_key: serpApiKey.trim() || null,
        aceita_pagamento_na_entrega: Boolean(aceitaPagamentoNaEntrega),
        caderneta_ativa: Boolean(cadernetaAtiva),
        ciclo_padrao_caderneta: cicloPadraoCaderneta,
        dia_vencimento_padrao_caderneta: Number(diaVencimentoPadraoCaderneta || 10),
        dia_semana_padrao_caderneta: cicloPadraoCaderneta === 'semanal' ? Number(diaSemanaPadraoCaderneta) : null,
        dia_vencimento_2_padrao_caderneta: cicloPadraoCaderneta === 'quinzenal' ? Number(diaVencimento2PadraoCaderneta || 25) : null,
        trabalha_com_agenda: Boolean(trabalhaComAgenda),
        atendimento_domicilio_ativo: Boolean(trabalhaComAgenda && atendimentoDomicilioAtivo),
        taxa_padrao_domicilio: taxaDomicilioFinal,
        abater_taxa_domicilio_ao_fechar: Boolean(abaterTaxaDomicilioAoFechar),
        limite_horas_combo_dia: Math.max(1, Math.min(24, Math.round(Number(limiteHorasComboDia) || 6))),
        antecedencia_minima_remarcacao_horas: Math.max(0, Math.round(Number(antecedenciaMinimaRemarcacaoHoras) || 0)),
        limite_remarcacoes_cliente: Math.max(0, Math.round(Number(limiteRemarcacoesCliente) || 0)),
        antecedencia_lembrete_horas: Math.max(1, Math.round(Number(antecedenciaLembreteHoras) || 24)),
        configuracoes_extras: novasExtras
      });
      salvouRecenteRef.current = true;
      forcarHidratacaoAposSalvarRef.current = true;
      hasUnsavedChangesRef.current = false;
      limparInteracaoFisica();
      setSnapshotInicial(
        gerarSnapshotConfig({
          ...JSON.parse(snapshotAtual),
          permitirFiado: cadernetaAtiva ? false : Boolean(permitirFiado),
          cadernetaAtiva: Boolean(cadernetaAtiva)
        })
      );
      setTemAlteracoesNaoSalvas(false);
      await recarregarDadosLoja();
      mostrarToast('Configurações salvas com sucesso!');
      await salvarRespostasOnboarding(loja.id, { perfil_ia_conferido: true }).catch(() => {});
      notificarConfiguracaoSalvaParaOnboarding('configuracoes_loja');
      setSubTela('menu');
    } catch (err: any) {
      console.error('Erro ao salvar:', err);
      mostrarErro(err.message || 'Tente novamente.', 'Erro ao salvar configurações');
    } finally {
      setSalvando(false);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !loja?.id) return;
    let previewUrlParaRevogar: string | undefined;
    try {
      const ehPngOriginal = file.type === 'image/png' || /\.png$/i.test(file.name);
      const ehWebpOriginal = file.type === 'image/webp' || /\.webp$/i.test(file.name);

      let blobFinal: Blob;
      let mimeFinal: string;
      let dataUrlFallback: string | null = null;

      if ((ehPngOriginal || ehWebpOriginal) && file.size <= 2 * 1024 * 1024) {
        blobFinal = file;
        mimeFinal = ehWebpOriginal ? 'image/webp' : 'image/png';
      } else {
        const comprimido = await comprimirLogoComTransparencia(file, {
          maxDimension: 600,
          quality: 0.92
        });
        previewUrlParaRevogar = comprimido.previewUrl;
        blobFinal = comprimido.blob;
        mimeFinal = comprimido.mimeType;
        dataUrlFallback = comprimido.dataUrl;
      }

      const timestamp = Date.now();
      const ext = mimeFinal === 'image/webp' ? 'webp' : 'png';
      const fileName = `logos/${loja.id}_${timestamp}.${ext}`;

      let bucketEscolhido = 'produtos';
      let uploadRes = await supabase.storage
        .from(bucketEscolhido)
        .upload(fileName, blobFinal, { upsert: true, contentType: mimeFinal });

      if (uploadRes.error) {
        bucketEscolhido = 'fotos';
        uploadRes = await supabase.storage
          .from(bucketEscolhido)
          .upload(fileName, blobFinal, { upsert: true, contentType: mimeFinal });
      }

      let urlFinal = '';
      if (!uploadRes.error) {
        const { data } = supabase.storage.from(bucketEscolhido).getPublicUrl(fileName);
        if (data?.publicUrl) {
          const separador = data.publicUrl.includes('?') ? '&' : '?';
          urlFinal = `${data.publicUrl}${separador}t=${timestamp}`;
        }
      }

      if (!urlFinal) {
        if (dataUrlFallback) {
          urlFinal = dataUrlFallback;
        } else {
          urlFinal = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => resolve('');
            reader.readAsDataURL(blobFinal);
          });
        }
      }

      if (urlFinal) {
        setUrlLogo(urlFinal);
        marcarInteracaoFisica();
        const { error: erroUpdateLogo } = await supabase
          .from('lojas')
          .update({ url_logo: urlFinal })
          .eq('id', loja.id);
        if (!erroUpdateLogo) {
          setLoja({ ...loja, url_logo: urlFinal });
        }
      }
    } catch (err) {
      console.error('Erro no upload logo:', err);
    } finally {
      if (previewUrlParaRevogar && previewUrlParaRevogar.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(previewUrlParaRevogar);
        } catch {
          // Ignora caso já tenha sido revogada
        }
      }
      e.target.value = '';
    }
  };

  const handleExportarRelatorios = async () => {
    if (!loja?.id) return;
    try {
      setSalvando(true);
      if (exportarVendas) {
        const { data: vendas } = await supabase
          .from('pedidos')
          .select('*, cliente:clientes(*), forma_pagamento:formas_pagamento(*), itens:itens_pedido(*, produto:produtos(*))')
          .eq('loja_id', loja.id)
          .gte('data_venda', obterInicioDiaISO(dataInicioExport))
          .lte('data_venda', obterFimDiaISO(dataFimExport));
        if (vendas) feedExportService.exportarCsvRelatorio('vendas', vendas, dataInicioExport, dataFimExport);
      }

      if (exportarProdutos) {
        const { data: prods } = await supabase
          .from('produtos')
          .select('*, categoria:categorias!categoria_id(*)')
          .eq('loja_id', loja.id);
        if (prods) feedExportService.exportarCsvRelatorio('produtos', prods, dataInicioExport, dataFimExport);
      }

      if (exportarClientes) {
        const { data: clients } = await supabase
          .from('clientes')
          .select('*')
          .eq('loja_id', loja.id);
        if (clients) feedExportService.exportarCsvRelatorio('clientes', clients, dataInicioExport, dataFimExport);
      }

      setModalExportConcluido(true);
    } catch (err: any) {
      mostrarErro(err.message, 'Erro na exportação');
    } finally {
      setSalvando(false);
    }
  };

  const snapshotAtual = useMemo(() => {
    return gerarSnapshotConfig({
      moeda,
      casasDecimais,
      controlarEstoque,
      transacoesCanceladas,
      ordenarProdutosPdv,
      segmentoNegocio,
      especialidadeNegocio,
      tomVozRubi,
      geminiApiKey,
      googleSearchApiKey,
      googleSearchCx,
      serpApiKey,
      nomeLoja,
      urlLogo,
      telefone,
      whatsapp,
      email,
      instagram,
      sobreLoja,
      enderecoLogradouro,
      enderecoNumero,
      enderecoBairro,
      enderecoComplemento,
      enderecoCep,
      enderecoCidade,
      enderecoEstado,
      documento,
      razaoSocial,
      reciboAdicionarCliente,
      reciboExibirCodigo,
      reciboCabecalho,
      reciboRodape,
      tipoImpressaoPadrao,
      provedorDigital,
      mpPublicKey,
      mpAccessToken,
      mpTaxaCredito,
      mpTaxaPix,
      mpPrazoDias,
      mpMaxParcelas,
      pagseguroEmail,
      pagseguroToken,
      pagseguroPublicKey,
      googlePayMerchantId,
      asaasApiKey,
      asaasAmbiente,
      stripePublishableKey,
      stripeSecretKey,
      picpayToken,
      picpaySellerToken,
      aceitaPagamentoNaEntrega,
      pixAtivo,
      pixChave,
      pixOrientacoes,
      dinheiroAtivo,
      dinheiroDescricao,
      debitoAtivo,
      debitoDescricao,
      creditoAtivo,
      creditoDescricao,
      outrosAtivo,
      outrosDescricao,
      permitirFiado,
      cadernetaAtiva,
      cicloPadraoCaderneta,
      diaVencimentoPadraoCaderneta,
      diaSemanaPadraoCaderneta,
      diaVencimento2PadraoCaderneta,
      maqCreditoAtivo,
      maqCreditoDias,
      maqCreditoTaxa,
      maqDebitoAtivo,
      maqDebitoDias,
      maqDebitoTaxa,
      exigirPesagemPreviaPagamento,
      usarTaxaVenda,
      nomeTaxaVenda,
      valorTaxaVenda,
      tipoTaxaVenda,
      aplicarTaxaVenda,
      taxaVendaOpcional,
      usarTaxaCatalogo,
      nomeTaxaCatalogo,
      valorTaxaCatalogo,
      tipoTaxaCatalogo,
      aplicarTaxaCatalogo,
      taxaCatalogoSomenteEntrega,
      statusEmSeparacao,
      statusEmExpedicao,
      statusAguardandoEnvio,
      statusEnviado,
      statusEntregue,
      statusProntoRetirar,
      trabalhoComEntregas,
      descricaoEntregas,
      trabalhoComRetirada,
      descricaoRetirada,
      freteGratisAtivo,
      freteGratisValorMinimo,
      trabalhaComAgenda,
      atendimentoDomicilioAtivo,
      taxaPadraoDomicilio,
      abaterTaxaDomicilioAoFechar,
      facebookPixelId,
      tiktokPixelId,
      tipoVendaVarejo,
      tipoVendaAtacado,
      tipoVendaDistribuidor
    });
  }, [
    moeda,
    casasDecimais,
    controlarEstoque,
    transacoesCanceladas,
    ordenarProdutosPdv,
    segmentoNegocio,
    especialidadeNegocio,
    tomVozRubi,
    geminiApiKey,
    googleSearchApiKey,
    googleSearchCx,
    serpApiKey,
    nomeLoja,
    urlLogo,
    telefone,
    whatsapp,
    email,
    instagram,
    sobreLoja,
    enderecoLogradouro,
    enderecoNumero,
    enderecoBairro,
    enderecoComplemento,
    enderecoCep,
    enderecoCidade,
    enderecoEstado,
    documento,
    razaoSocial,
    reciboAdicionarCliente,
    reciboExibirCodigo,
    reciboCabecalho,
    reciboRodape,
    tipoImpressaoPadrao,
    provedorDigital,
    mpPublicKey,
    mpAccessToken,
    mpTaxaCredito,
    mpTaxaPix,
    mpPrazoDias,
    mpMaxParcelas,
    pagseguroEmail,
    pagseguroToken,
    pagseguroPublicKey,
    googlePayMerchantId,
    asaasApiKey,
    asaasAmbiente,
    stripePublishableKey,
    stripeSecretKey,
    picpayToken,
    picpaySellerToken,
    aceitaPagamentoNaEntrega,
    pixAtivo,
    pixChave,
    pixOrientacoes,
    dinheiroAtivo,
    dinheiroDescricao,
    debitoAtivo,
    debitoDescricao,
    creditoAtivo,
    creditoDescricao,
    outrosAtivo,
    outrosDescricao,
    permitirFiado,
    cadernetaAtiva,
    cicloPadraoCaderneta,
    diaVencimentoPadraoCaderneta,
    diaSemanaPadraoCaderneta,
    diaVencimento2PadraoCaderneta,
    maqCreditoAtivo,
    maqCreditoDias,
    maqCreditoTaxa,
    maqDebitoAtivo,
    maqDebitoDias,
    maqDebitoTaxa,
    exigirPesagemPreviaPagamento,
    usarTaxaVenda,
    nomeTaxaVenda,
    valorTaxaVenda,
    tipoTaxaVenda,
    aplicarTaxaVenda,
    taxaVendaOpcional,
    usarTaxaCatalogo,
    nomeTaxaCatalogo,
    valorTaxaCatalogo,
    tipoTaxaCatalogo,
    aplicarTaxaCatalogo,
    taxaCatalogoSomenteEntrega,
    statusEmSeparacao,
    statusEmExpedicao,
    statusAguardandoEnvio,
    statusEnviado,
    statusEntregue,
    statusProntoRetirar,
    trabalhoComEntregas,
    descricaoEntregas,
    trabalhoComRetirada,
    descricaoRetirada,
    freteGratisAtivo,
    freteGratisValorMinimo,
    trabalhaComAgenda,
    atendimentoDomicilioAtivo,
    taxaPadraoDomicilio,
    abaterTaxaDomicilioAoFechar,
    facebookPixelId,
    tiktokPixelId,
    tipoVendaVarejo,
    tipoVendaAtacado,
    tipoVendaDistribuidor
  ]);

  const isTaxaDomicilioAlterada = useMemo(() => {
    const agendaOriginal = Boolean(loja?.trabalha_com_agenda);
    const domicilioOriginal = Boolean(loja?.trabalha_com_agenda && loja?.atendimento_domicilio_ativo);
    const taxaOriginal = Number(loja?.taxa_padrao_domicilio ?? 0);
    const abaterOriginal = Boolean(loja?.abater_taxa_domicilio_ao_fechar);
    const taxaAtual = typeof taxaPadraoDomicilio === 'number'
      ? taxaPadraoDomicilio
      : (parseFloat(String(taxaPadraoDomicilio).replace(',', '.')) || 0);
    const limiteHorasOriginal = Math.max(1, Math.min(24, Number(loja?.limite_horas_combo_dia ?? 6) || 6));
    const limiteHorasAtual = Math.max(1, Math.min(24, Math.round(Number(limiteHorasComboDia) || 6)));
    const antRemarcacaoOriginal = Math.max(0, Math.round(Number(loja?.antecedencia_minima_remarcacao_horas ?? 2)));
    const antRemarcacaoAtual = Math.max(0, Math.round(Number(antecedenciaMinimaRemarcacaoHoras) || 0));
    const limiteRemarcOriginal = Math.max(0, Math.round(Number(loja?.limite_remarcacoes_cliente ?? 2)));
    const limiteRemarcAtual = Math.max(0, Math.round(Number(limiteRemarcacoesCliente) || 0));
    const antLembreteOriginal = Math.max(1, Math.round(Number(loja?.antecedencia_lembrete_horas ?? 24) || 24));
    const antLembreteAtual = Math.max(1, Math.round(Number(antecedenciaLembreteHoras) || 24));
    return (
      Boolean(trabalhaComAgenda) !== agendaOriginal ||
      Boolean(trabalhaComAgenda && atendimentoDomicilioAtivo) !== domicilioOriginal ||
      Math.abs(taxaAtual - taxaOriginal) > 0.001 ||
      Boolean(abaterTaxaDomicilioAoFechar) !== abaterOriginal ||
      limiteHorasAtual !== limiteHorasOriginal ||
      antRemarcacaoAtual !== antRemarcacaoOriginal ||
      limiteRemarcAtual !== limiteRemarcOriginal ||
      antLembreteAtual !== antLembreteOriginal
    );
  }, [
    trabalhaComAgenda,
    atendimentoDomicilioAtivo,
    taxaPadraoDomicilio,
    abaterTaxaDomicilioAoFechar,
    limiteHorasComboDia,
    antecedenciaMinimaRemarcacaoHoras,
    limiteRemarcacoesCliente,
    antecedenciaLembreteHoras,
    loja
  ]);

  const isSegmentoAlterado = useMemo(() => {
    const segOriginal =
      loja?.configuracoes_extras?.perfil_negocio?.segmento ||
      loja?.configuracoes_extras?.ia?.segmento ||
      (loja as any)?.segmento ||
      'geral';
    return segmentoNegocio !== segOriginal;
  }, [segmentoNegocio, loja]);

  const isDirty = Boolean(
    subTela !== 'menu' &&
    !['metas', 'whatsapp-ia', 'exportar', 'importar-exportar', 'importar-exportar-produtos'].includes(subTela) &&
    (
      (houveInteracaoFisica && snapshotInicial && snapshotAtual !== snapshotInicial) ||
      isSegmentoAlterado ||
      isTaxaDomicilioAlterada
    )
  );
  hasUnsavedChangesRef.current = isDirty;

  useEffect(() => {
    const handleDescartar = () => {
      limparInteracaoFisica();
      setSnapshotInicial(snapshotAtual);
    };
    window.addEventListener('hubi_descartar_alteracoes_pendentes', handleDescartar);
    return () => {
      window.removeEventListener('hubi_descartar_alteracoes_pendentes', handleDescartar);
    };
  }, [snapshotAtual, limparInteracaoFisica]);

  useEffect(() => {
    setTemAlteracoesNaoSalvas(isDirty);
    return () => {
      setTemAlteracoesNaoSalvas(false);
    };
  }, [isDirty, setTemAlteracoesNaoSalvas]);

  // Itens do Menu Principal de Configurações em Botões
  const podeGerenciarMetas = permissions.ehOwner || permissions.ehAdmin || permissions.ehGerente || permissions.podeAcessarConfig;

  const itensMenu: { id: string; label: string; icon: any }[] = [
    { id: 'geral', label: 'Geral', icon: Settings },
    { id: 'tipos-venda', label: 'Tipos de Venda', icon: Tag },
    ...(podeGerenciarMetas ? [{ id: 'metas', label: 'Metas da Loja', icon: Target }] : []),
    { id: 'whatsapp-ia', label: 'WhatsApp com IA', icon: Bot },
    { id: 'pagamentos', label: 'Opções de Pagamento', icon: CreditCard },
    { id: 'fiscal', label: 'Módulo Fiscal', icon: FileCheck2 },
    { id: 'importar-exportar', label: 'Importar / Exportar', icon: FileSpreadsheet },
    { id: 'dados-loja', label: 'Dados da Loja', icon: Store },
    { id: 'catalogo', label: 'Catálogo Online', icon: Globe },
    { id: 'recibo', label: 'Meu Recibo', icon: Receipt },
    { id: 'pedidos-vendas', label: 'Pedidos e Vendas', icon: Percent },
    { id: 'entrega', label: 'Opções de Frete e Entrega', icon: Truck },
    { id: 'exportar', label: 'Exportar Relatórios', icon: Download },
    { id: 'parceiros', label: 'Integrar com Parceiros', icon: Share2 }
  ];

  return (
    <div
      className="h-full w-full overflow-hidden select-none"
      onInput={marcarInteracaoFisica}
      onChange={marcarInteracaoFisica}
    >
      {/* 1. VISÃO MOBILE EXCLUSIVA (TEMA CLARO & ESCURO VENDER PDV) */}
      <div className={`block md:hidden h-full flex flex-col overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden font-sans ${
        isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'
      }`}>
        {/* Header Superior Mobile Unificado */}
        <MobileHeader
          titulo={
            subTela === 'menu' ? 'Configurações' :
            subTela === 'geral' ? 'Geral' :
            subTela === 'tipos-venda' ? 'Tipos de Venda' :
            subTela === 'metas' ? 'Metas da Loja' :
            subTela === 'whatsapp-ia' ? 'WhatsApp com IA' :
            subTela === 'pagamentos' ? 'Opções de Pagamento' :
            subTela === 'fiscal' ? 'Módulo Fiscal' :
            subTela === 'dados-loja' ? 'Dados da Loja' :
            subTela === 'recibo' ? 'Meu Recibo' :
            subTela === 'pedidos-vendas' ? 'Pedidos e Vendas' :
            subTela === 'entrega' ? 'Opções de Entrega' :
            subTela === 'exportar' ? 'Exportar Relatórios' :
            (subTela === 'importar-exportar' || subTela === 'importar-exportar-produtos') ? 'Importar / Exportar' :
            subTela === 'parceiros' ? 'Integrações' : 'Configurações'
          }
          mostrarMenu={subTela === 'menu'}
          onVoltar={() => {
            verificarSaidaComConfirmacao(() => {
              if (subTela !== 'menu') {
                setSubTela('menu');
              } else {
                if (typeof window !== 'undefined' && window.history && window.history.length > 1) {
                  navigate(-1);
                } else {
                  navigate('/pos');
                }
              }
            });
          }}
          acoesDireita={
            subTela === 'tipos-venda' ? (
              <button
                type="button"
                onClick={handleSalvarTiposVenda}
                disabled={!isDirtyTiposVenda || salvandoTiposVenda || (!tipoVendaVarejo && !tipoVendaAtacado && !tipoVendaDistribuidor)}
                className={`px-3.5 py-1.5 rounded-xl font-bold text-xs border transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  isDirtyTiposVenda && !salvandoTiposVenda && (tipoVendaVarejo || tipoVendaAtacado || tipoVendaDistribuidor)
                    ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                }`}
              >
                {salvandoTiposVenda ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Salvar Alterações</span>
                )}
              </button>
            ) : subTela === 'whatsapp-ia' ? (
              <button
                type="button"
                onClick={() => whatsappIaRef.current?.salvar()}
                disabled={!whatsappIaDirty || salvandoWhatsAppIA}
                className={`px-3.5 py-1.5 rounded-xl font-bold text-xs border transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  whatsappIaDirty && !salvandoWhatsAppIA
                    ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                }`}
              >
                {salvandoWhatsAppIA ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Salvar Alterações</span>
                )}
              </button>
            ) : subTela === 'metas' && metasPodeEditar ? (
              <button
                type="button"
                onClick={() => metasRef.current?.salvar()}
                disabled={!metasDirty || salvandoMetas}
                className={`px-3.5 py-1.5 rounded-xl font-bold text-xs border transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  metasDirty && !salvandoMetas
                    ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                }`}
              >
                {salvandoMetas ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar</span>
                  </>
                )}
              </button>
            ) : subTela !== 'menu' && !['metas', 'exportar', 'importar-exportar', 'importar-exportar-produtos', 'fiscal'].includes(subTela) ? (
              <button
                type="button"
                onClick={handleSalvarTodasConfiguracoes}
                disabled={!isDirty || salvando}
                className={`px-3.5 py-1.5 rounded-xl font-bold text-xs border transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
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
                  <span>Salvar Alterações</span>
                )}
              </button>
            ) : null
          }
        />

        {/* Conteúdo Mobile */}
        <div className="p-4 space-y-4 flex-1">
          {/* MENU EM GRADE MOBILE */}
          {subTela === 'menu' && (
            <div className="space-y-4">
              <div
                className={`rounded-2xl p-4 border shadow-sm space-y-3 ${
                  isDark
                    ? 'bg-[#000000] border-emerald-800/60 text-white'
                    : 'bg-white border-2 border-emerald-200 text-black'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="font-black text-sm">Passo a Passo da Implantação</span>
                  </div>
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                    {totalConcluidas}/{totalEtapasAtivas} ({percentual}%)
                  </span>
                </div>
                <div className={`w-full h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                    style={{ width: `${percentual}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => solicitarAberturaQuestionarioOnboarding()}
                    className={`flex-1 px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      isDark
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 font-black'
                        : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Abrir Questionário</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
              {itensMenu.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'catalogo') {
                      navigate('/catalog-config');
                    } else if (item.id === 'produtos') {
                      navigate('/auxiliares');
                    } else if (item.id === 'entrega') {
                      navigate('/configuracoes/frete');
                    } else {
                      setSubTela(item.id as SubTelaConfig);
                    }
                  }}
                  className={`p-4 rounded-2xl flex flex-col items-center justify-center text-center gap-2.5 transition shadow-sm cursor-pointer ${
                    isDark
                      ? 'bg-[#000000] border border-slate-700 hover:bg-slate-900 active:bg-slate-800'
                      : 'bg-white border-2 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                  }`}
                >
                  <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-xs ${
                    isDark
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                  }`}>
                    <item.icon className="w-5 h-5" />
                  </div>
                  <span className={`font-black text-xs leading-tight ${
                    isDark ? 'text-white' : 'text-black'
                  }`}>
                    {item.label}
                  </span>
                </button>
              ))}
              </div>
            </div>
          )}

          {/* SUBTELA GERAL MOBILE */}
          {subTela === 'geral' && (
            <div className="space-y-3 pb-6 overflow-x-hidden">
              {/* Controlar Estoque */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center justify-between">
                <div className="space-y-1 max-w-[75%]">
                  <span className="font-bold text-sm text-black block">Controlar estoque</span>
                  <span className="text-sm text-black font-medium block leading-relaxed">
                    Quando ligado, bloqueia vendas que excedam o estoque disponível no PDV e Catálogo.
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={controlarEstoque}
                    onChange={(e) => setControlarEstoque(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* Chaves Progressivas: Agenda & Atendimento a Domicílio / Visita Técnica */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 max-w-[78%]">
                    <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <span className="font-bold text-sm text-black block">
                        Trabalha com Agenda / Atendimento Agendado
                      </span>
                      <span className="text-xs text-slate-700 font-medium block leading-relaxed">
                        Exibe o menu Agenda e habilita agendamentos com hora marcada.
                      </span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={trabalhaComAgenda}
                      onChange={(e) => {
                        const ligado = e.target.checked;
                        setTrabalhaComAgenda(ligado);
                        if (!ligado) {
                          setAtendimentoDomicilioAtivo(false);
                        }
                        marcarInteracaoFisica();
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {trabalhaComAgenda && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 max-w-[78%]">
                        <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                          <Home className="w-4 h-4" />
                        </div>
                        <div className="space-y-0.5">
                          <span className="font-bold text-sm text-black block">
                            Realiza Atendimento a Domicílio / Visita Técnica
                          </span>
                          <span className="text-xs text-slate-700 font-medium block leading-relaxed">
                            Permite cobrar taxa de deslocamento padrão para visitas externas.
                          </span>
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={atendimentoDomicilioAtivo}
                          onChange={(e) => {
                            setAtendimentoDomicilioAtivo(e.target.checked);
                            marcarInteracaoFisica();
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                      </label>
                    </div>

                    {atendimentoDomicilioAtivo && (
                      <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in duration-150">
                        <div>
                          <label className="block text-sm font-bold text-black mb-1">
                            Taxa Padrão de Visita (R$)
                          </label>
                          <MoneyInput
                            value={taxaPadraoDomicilio}
                            onChange={(val) => {
                              setTaxaPadraoDomicilio(val);
                              marcarInteracaoFisica();
                            }}
                            className="w-full px-3 py-2 rounded-xl text-sm font-bold border border-slate-300 bg-white text-black focus:ring-2 focus:ring-emerald-500 outline-none"
                          />
                          <span className="text-xs text-slate-700 font-medium mt-1.5 block leading-relaxed">
                            Valor único cobrado por visita quando o cliente solicitar serviço em seu endereço (aplicado a todos os serviços, salvo exceções).
                          </span>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                          <div className="space-y-1 max-w-[75%]">
                            <span className="font-bold text-sm text-black block">
                              Isentar / abater esta taxa ao fechar o serviço principal
                            </span>
                            <span className="text-xs text-slate-700 font-medium block leading-relaxed">
                              Ideal para visitas de orçamento: cobra apenas se o cliente não aprovar o serviço.
                            </span>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={abaterTaxaDomicilioAoFechar}
                              onChange={(e) => {
                                setAbaterTaxaDomicilioAoFechar(e.target.checked);
                                marcarInteracaoFisica();
                              }}
                              className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                          </label>
                        </div>
                      </div>
                    )}

                    {/* Limite automático de horas por dia para Combo de Serviço (Mobile) */}
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <label className="block text-sm font-bold text-black">
                        Limite automático de horas por dia para Combo de Serviço
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          max="24"
                          value={limiteHorasComboDia}
                          onChange={(e) => {
                            setLimiteHorasComboDia(Math.max(1, Math.min(24, Math.round(Number(e.target.value) || 6))));
                            marcarInteracaoFisica();
                          }}
                          className="w-24 px-3 py-2 rounded-xl text-sm font-bold border border-slate-300 bg-white text-black focus:ring-2 focus:ring-emerald-500 outline-none text-center"
                        />
                        <span className="text-xs font-bold text-black">horas por dia</span>
                      </div>
                      <span className="text-xs text-slate-700 font-medium block leading-relaxed">
                        Acima deste limite contínuo (ou quando o combo tiver serviços em dias anteriores), o sistema gera pré-agenda multi-dias para revisão da equipe.
                      </span>
                    </div>

                    {/* Regras de Agenda, Lembretes e Remarcação pelo Cliente (Mobile) */}
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <span className="text-sm font-black text-black block">
                        Regras de Agenda, Lembretes e Remarcação pelo Cliente
                      </span>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-black">
                          Antecedência mínima para o cliente remarcar (horas antes do horário marcado)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            value={antecedenciaMinimaRemarcacaoHoras}
                            onChange={(e) => {
                              setAntecedenciaMinimaRemarcacaoHoras(Math.max(0, Math.round(Number(e.target.value) || 0)));
                              marcarInteracaoFisica();
                            }}
                            className="w-24 px-3 py-2 rounded-xl text-sm font-bold border border-slate-300 bg-white text-black focus:ring-2 focus:ring-emerald-500 outline-none text-center"
                          />
                          <span className="text-xs font-bold text-black">horas</span>
                        </div>
                        <span className="text-xs text-slate-700 font-medium block leading-relaxed">
                          Ex.: Com 2h, um atendimento às 14:00 só pode ser remarcado pelo cliente até 12:00. Após o horário vencido, apenas a loja pode remarcar.
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-black">
                          Limite máximo de remarcações pelo cliente
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            value={limiteRemarcacoesCliente}
                            onChange={(e) => {
                              setLimiteRemarcacoesCliente(Math.max(0, Math.round(Number(e.target.value) || 0)));
                              marcarInteracaoFisica();
                            }}
                            className="w-24 px-3 py-2 rounded-xl text-sm font-bold border border-slate-300 bg-white text-black focus:ring-2 focus:ring-emerald-500 outline-none text-center"
                          />
                          <span className="text-xs font-bold text-black">remarcação(ões)</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-black">
                          Antecedência para disparo de lembrete (horas antes)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            value={antecedenciaLembreteHoras}
                            onChange={(e) => {
                              setAntecedenciaLembreteHoras(Math.max(1, Math.round(Number(e.target.value) || 1)));
                              marcarInteracaoFisica();
                            }}
                            className="w-24 px-3 py-2 rounded-xl text-sm font-bold border border-slate-300 bg-white text-black focus:ring-2 focus:ring-emerald-500 outline-none text-center"
                          />
                          <span className="text-xs font-bold text-black">horas antes</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Transações Canceladas */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2">
                <span className="text-sm font-bold text-black block">Transações canceladas</span>
                <div className="space-y-2">
                  {[
                    { id: 'riscadas', label: 'Exibir riscada' },
                    { id: 'ocultar', label: 'Ocultar' }
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between p-3 rounded-xl border transition cursor-pointer ${
                        transacoesCanceladas === opt.id
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                          : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-sm font-medium">{opt.label}</span>
                      <input
                        type="radio"
                        name="transacoesCanceladasMobile"
                        checked={transacoesCanceladas === opt.id}
                        onChange={() => setTransacoesCanceladas(opt.id as any)}
                        className="text-emerald-500 focus:ring-emerald-500 bg-white border-slate-300"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Ordenar produtos em Vender por */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2">
                <span className="text-sm font-bold text-black block">Ordenar produtos em Vender por</span>
                <div className="space-y-2">
                  {[
                    { id: 'cadastro', label: 'Data do cadastro' },
                    { id: 'alfabetica', label: 'Ordem alfabética A-Z' }
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-center justify-between p-3 rounded-xl border transition cursor-pointer ${
                        ordenarProdutosPdv === opt.id
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                          : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-sm font-medium">{opt.label}</span>
                      <input
                        type="radio"
                        name="ordenarProdutosPdvMobile"
                        checked={ordenarProdutosPdv === opt.id}
                        onChange={() => setOrdenarProdutosPdv(opt.id as any)}
                        className="text-emerald-500 focus:ring-emerald-500 bg-white border-slate-300"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* CARD EXCLUSIVO DE PARÂMETROS GLOBAIS (SUPER ADMIN) */}
              {permissions.ehSuperAdmin && (
                <div className="pt-2">
                  <CardParametrosHubiAdmin
                    emailLogado={session?.user?.email || usuario?.email || loja?.email || '5585997374372@hubi.app'}
                    lojaId={loja?.id}
                    parametrosGlobais={parametrosGlobais}
                    carregandoExterno={carregandoParametrosGlobais}
                    origemExterna={origemParametrosGlobais}
                    erroExterno={erroParametrosGlobais}
                    onRecarregarExterno={carregarParametrosGlobais}
                    onParametrosGlobaisSalvos={(atualizado) => {
                      setParametrosGlobais(atualizado);
                      setOrigemParametrosGlobais('banco');
                      setErroParametrosGlobais(null);
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* SUBTELA DADOS DA LOJA MOBILE */}
          {subTela === 'dados-loja' && (
            <form
              autoComplete="off"
              onSubmit={(e) => e.preventDefault()}
              className="space-y-4 pb-6"
            >
              {/* Bloco 1: Logo + Identificação + Endereço */}
              <div
                className={`rounded-2xl p-4 shadow-xs space-y-4 border ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-white'
                    : 'bg-white border-slate-200 text-black'
                }`}
              >
                <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-white' : 'text-black'}`}>
                  Logo da Loja
                </span>

                <div
                  className={`flex flex-col items-center justify-center p-4 rounded-2xl border space-y-3 ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  {urlLogo ? (
                    <div className="flex flex-col items-center gap-2.5">
                      <div className="h-20 w-auto max-w-[220px] px-4 rounded-2xl overflow-hidden border border-slate-700 bg-neutral-900 flex items-center justify-center">
                        <img src={urlLogo} alt="Logo da Loja" className="h-14 w-auto max-w-full object-contain bg-transparent border-0 p-0" />
                      </div>
                      <label className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition shadow-xs">
                        <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
                        <Upload className="w-3.5 h-3.5" />
                        <span>Trocar Logo</span>
                      </label>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center cursor-pointer space-y-2 py-2">
                      <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
                      <div
                        className={`w-16 h-16 rounded-2xl border flex items-center justify-center shadow-xs ${
                          isDark
                            ? 'bg-slate-900 border-slate-700 text-emerald-400'
                            : 'bg-white border-slate-200 text-emerald-600'
                        }`}
                      >
                        <Upload className="w-6 h-6" />
                      </div>
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        Upload de sua marca
                      </span>
                    </label>
                  )}
                </div>

                <span className={`text-sm font-black uppercase tracking-wider block pt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                  Identificação
                </span>

                <div className="space-y-1">
                  <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    Nome Fantasia da Loja
                  </label>
                  <input
                    type="text"
                    value={nomeLoja}
                    onChange={(e) => setNomeLoja(e.target.value)}
                    placeholder="Nome Fantasia da sua loja"
                    className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-bold border focus:border-emerald-500 outline-hidden ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3">
                  <div className="space-y-1">
                    <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                      WhatsApp Principal
                    </label>
                    <input
                      type="tel"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="5585986072144"
                      className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                          : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                      Telefone / Celular (Opcional)
                    </label>
                    <input
                      type="tel"
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      placeholder="Telefone adicional"
                      className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                          : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    CPF ou CNPJ
                  </label>
                  <input
                    type="text"
                    value={documento}
                    onChange={(e) => setDocumento(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-mono border focus:border-emerald-500 outline-hidden ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    Razão Social
                  </label>
                  <input
                    type="text"
                    value={razaoSocial}
                    onChange={(e) => setRazaoSocial(e.target.value)}
                    placeholder="NOME DA EMPRESA LTDA"
                    className={`w-full rounded-xl px-3.5 py-2.5 text-sm uppercase border focus:border-emerald-500 outline-hidden ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                    }`}
                  />
                </div>

                <p
                  className={`text-sm font-medium leading-relaxed p-3 rounded-xl border ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-slate-300'
                      : 'bg-slate-100/70 border-slate-200 text-black'
                  }`}
                >
                  Estes dados não serão exibidos no catálogo público. O CPF ou CNPJ é utilizado para emissão fiscal e integrações de logística.
                </p>

                <div className="space-y-2.5 pt-1">
                  <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-white' : 'text-black'}`}>
                    Endereço
                  </span>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-black'}`}>CEP</label>
                      {buscandoCepLoja && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Buscando...</span>
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={9}
                      value={enderecoCep}
                      onChange={(e) => handleCepLojaChange(e.target.value)}
                      placeholder="00000-000"
                      className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-mono border focus:border-emerald-500 outline-hidden ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                          : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-12 gap-2.5">
                    <div className="col-span-8 space-y-1">
                      <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                        Logradouro / Rua
                      </label>
                      <input
                        type="text"
                        value={enderecoLogradouro}
                        onChange={(e) => setEnderecoLogradouro(e.target.value)}
                        placeholder="Ex: Rua Bélgica"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                    <div className="col-span-4 space-y-1">
                      <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                        Número
                      </label>
                      <input
                        type="text"
                        value={enderecoNumero}
                        onChange={(e) => setEnderecoNumero(e.target.value)}
                        placeholder="945 ou S/N"
                        className={`w-full rounded-xl px-3 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                        Complemento
                      </label>
                      <input
                        type="text"
                        value={enderecoComplemento}
                        onChange={(e) => setEnderecoComplemento(e.target.value)}
                        placeholder="Apto, Sala..."
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                        Bairro
                      </label>
                      <input
                        type="text"
                        value={enderecoBairro}
                        onChange={(e) => setEnderecoBairro(e.target.value)}
                        placeholder="Bairro"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-2.5">
                    <div className="col-span-8 space-y-1">
                      <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                        Cidade
                      </label>
                      <input
                        type="text"
                        value={enderecoCidade}
                        onChange={(e) => setEnderecoCidade(e.target.value)}
                        placeholder="Cidade"
                        className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                    <div className="col-span-4 space-y-1">
                      <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                        UF
                      </label>
                      <input
                        type="text"
                        maxLength={2}
                        value={enderecoEstado}
                        onChange={(e) => setEnderecoEstado(e.target.value.toUpperCase())}
                        placeholder="CE"
                        className={`w-full rounded-xl px-3 py-2.5 text-sm uppercase border focus:border-emerald-500 outline-hidden ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Bloco 2: Segmento de Atuação & Especialização da Rubi IA */}
              <div
                data-secao-identidade="true"
                data-campo-onboarding="identidade_negocio"
                className={`rounded-2xl p-4 shadow-xs space-y-4 border transition-all duration-300 ${
                  campoDestaqueOnboarding === 'identidade_negocio'
                    ? 'ring-2 ring-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30 border-emerald-400'
                    : isDark
                      ? 'bg-[#000000] border-slate-700 text-white'
                      : 'bg-white border-slate-200 text-black'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                      <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>
                        Segmento de Atuação & Especialização da Rubi IA
                      </h3>
                    </div>
                    <p className={`text-xs mt-1 font-medium leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Direcione o comportamento, vocabulário e papel de vendedora da IA para o nicho da sua empresa no Catálogo Online.
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider shrink-0">
                    IA
                  </span>
                </div>

                <div className="space-y-2">
                  <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    Selecione o Ramo do seu Negócio:
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {SEGMENTOS_NEGOCIO.map((seg) => {
                      const isSelected = segmentoNegocio === seg.id;
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          onClick={() => handleSelecionarSegmento(seg.id)}
                          className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500 shadow-xs'
                              : isDark
                                ? 'bg-slate-950 border-slate-800 hover:border-slate-700'
                                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <span
                            className={`text-lg shrink-0 p-1.5 rounded-xl border ${
                              isSelected
                                ? 'bg-emerald-100 dark:bg-slate-900 border-emerald-200 dark:border-slate-700'
                                : isDark
                                  ? 'bg-slate-900 border-slate-800'
                                  : 'bg-white border-slate-200'
                            }`}
                          >
                            {seg.icone}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`font-bold text-sm leading-snug ${
                                  isSelected
                                    ? 'text-emerald-950 dark:text-emerald-300'
                                    : isDark
                                      ? 'text-white'
                                      : 'text-black'
                                }`}
                              >
                                {seg.nome}
                              </span>
                              {isSelected && (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                            </div>
                            <span
                              className={`text-xs block font-semibold mt-0.5 ${
                                isSelected
                                  ? 'text-emerald-900 dark:text-slate-200'
                                  : isDark
                                    ? 'text-slate-300'
                                    : 'text-slate-700'
                              }`}
                            >
                              {seg.papel}
                            </span>
                            <span
                              className={`text-xs block mt-1 leading-relaxed ${
                                isDark ? 'text-slate-400' : 'text-slate-600'
                              }`}
                            >
                              {seg.descricao}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    Especialidade ou Foco Principal da Loja (Opcional):
                  </label>
                  <input
                    type="text"
                    name="loja_especialidade_nicho"
                    data-campo-foco="identidade_negocio"
                    autoComplete="off"
                    value={especialidadeNegocio}
                    onChange={(e) => setEspecialidadeNegocio(e.target.value)}
                    placeholder="Ex: Roupas femininas, peças Honda e Yamaha, mercadinho de bairro..."
                    className={`w-full rounded-xl px-3.5 py-2.5 text-sm border focus:border-emerald-500 outline-hidden ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={`text-sm font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    Estilo e Tom de Voz da Rubi:
                  </label>
                  <select
                    value={tomVozRubi}
                    onChange={(e) => setTomVozRubi(e.target.value as any)}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-medium border focus:border-emerald-500 outline-hidden ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-black'
                    }`}
                  >
                    <option value="consultivo">🤝 Consultivo & Atencioso (Recomendado)</option>
                    <option value="tecnico">🔧 Técnico & Especialista (Foco em compatibilidade e precisão)</option>
                    <option value="amigavel">✨ Amigável & Descontraído (Linguagem leve e calorosa)</option>
                    <option value="formal">👔 Formal & Elegante (Atendimento requintado e polido)</option>
                  </select>
                </div>

                <div
                  className={`p-3 rounded-xl border space-y-1 ${
                    isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Exemplo de Saudação da Rubi
                  </span>
                  <p className={`text-xs font-medium italic leading-relaxed ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    "{SEGMENTOS_NEGOCIO.find((s) => s.id === segmentoNegocio)?.exemploFala || SEGMENTOS_NEGOCIO[0].exemploFala}"
                  </p>
                </div>
              </div>

              {/* Bloco 3: Credenciais de Inteligência Artificial */}
              <div
                className={`rounded-2xl p-4 shadow-xs space-y-4 border ${
                  isDark
                    ? 'bg-[#000000] border-slate-700 text-white'
                    : 'bg-white border-slate-200 text-black'
                }`}
              >
                <span className={`text-sm font-black uppercase tracking-wider block ${isDark ? 'text-white' : 'text-black'}`}>
                  Credenciais de IA
                </span>

                {/* Google Gemini API Key (Obrigatório) */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className={`text-sm font-bold flex items-center gap-1.5 ${isDark ? 'text-slate-100' : 'text-black'}`}>
                      <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Chave de API do Google Gemini (Obrigatório)</span>
                      <span className="text-rose-500 font-black">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setModalComoObterGeminiApiKeyAberto(true)}
                      className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>[ Como obter a chave ]</span>
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type={mostrarGeminiKey ? 'text' : 'password'}
                      name="loja_gemini_api_key"
                      data-campo-onboarding="gemini_api_key"
                      autoComplete="new-password"
                      value={geminiApiKey}
                      onChange={(e) => {
                        setGeminiApiKey(e.target.value);
                        if (resultadoTesteGemini) setResultadoTesteGemini(null);
                      }}
                      placeholder="AIzaSy..."
                      required
                      className={`w-full rounded-xl px-3.5 ${copiadoGeminiKey ? 'pr-36' : 'pr-20'} py-2.5 text-sm font-mono border focus:border-emerald-500 outline-hidden transition-all duration-300 ${
                        campoDestaqueOnboarding === 'gemini_api_key'
                          ? 'ring-2 ring-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30 border-emerald-400 text-black dark:text-white placeholder:text-slate-500'
                          : isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                      }`}
                    />
                    <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleCopiarGeminiKey}
                        disabled={!geminiApiKey.trim()}
                        className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Copiar chave Gemini"
                      >
                        {copiadoGeminiKey ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-500" />
                            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">Copiado!</span>
                          </>
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMostrarGeminiKey((prev) => !prev)}
                        className="text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer"
                        title={mostrarGeminiKey ? 'Ocultar chave Gemini' : 'Exibir chave Gemini'}
                      >
                        {mostrarGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleTestarGeminiKey}
                    disabled={testandoGeminiKey || !geminiApiKey.trim()}
                    className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl border font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                      isDark
                        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
                    }`}
                  >
                    {testandoGeminiKey ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                        <span>Testando...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 text-emerald-500" />
                        <span>Testar Chave</span>
                      </>
                    )}
                  </button>

                  {resultadoTesteGemini && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                        resultadoTesteGemini.sucesso
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {resultadoTesteGemini.sucesso ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span>{resultadoTesteGemini.mensagem}</span>
                    </div>
                  )}

                  <p className={`text-xs leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Credencial oficial do <strong>Google AI Studio</strong> usada pela Rubi IA, autopreenchimento por foto e leitura de rótulos. Se uma filial não tiver chave própria, pode herdar automaticamente da matriz da mesma organização.
                  </p>
                </div>

                {/* Serper.dev API Key */}
                <div className={`pt-3 border-t space-y-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label className={`text-sm font-bold flex items-center gap-1.5 ${isDark ? 'text-slate-100' : 'text-black'}`}>
                      <Key className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Serper.dev API Key (Busca de Fotos e Radar de Preços)</span>
                    </label>
                    <a
                      href="https://serper.dev/api-key"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      <span>Criar conta grátis</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="relative">
                    <input
                      type={mostrarSerperKey ? 'text' : 'password'}
                      name="loja_serper_api_key"
                      data-campo-onboarding="serper_api_key"
                      autoComplete="new-password"
                      value={serpApiKey}
                      onChange={(e) => {
                        setSerpApiKey(e.target.value);
                        if (resultadoTesteSerpApi) setResultadoTesteSerpApi(null);
                      }}
                      placeholder="Cole a sua chave API do Serper.dev..."
                      className={`w-full rounded-xl px-3.5 pr-11 py-2.5 text-sm font-mono border focus:border-emerald-500 outline-hidden transition-all duration-300 ${
                        campoDestaqueOnboarding === 'serper_api_key'
                          ? 'ring-2 ring-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30 border-emerald-400 text-black dark:text-white placeholder:text-slate-500'
                          : isDark
                            ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500'
                            : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarSerperKey((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer"
                      title={mostrarSerperKey ? 'Ocultar chave Serper' : 'Exibir chave Serper'}
                    >
                      {mostrarSerperKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleTestarSerperKey}
                    disabled={testandoSerpApi || !serpApiKey.trim()}
                    className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl border font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                      isDark
                        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-100'
                        : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
                    }`}
                  >
                    {testandoSerpApi ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                        <span>Testando...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 text-emerald-500" />
                        <span>Testar Chave</span>
                      </>
                    )}
                  </button>

                  {resultadoTesteSerpApi && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                        resultadoTesteSerpApi.sucesso
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {resultadoTesteSerpApi.sucesso ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span>{resultadoTesteSerpApi.mensagem}</span>
                    </div>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* SUBTELA MEU RECIBO MOBILE */}
          {subTela === 'recibo' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-bold text-black">Cabeçalho do Recibo</label>
                <textarea
                  rows={2}
                  value={reciboCabecalho}
                  onChange={(e) => setReciboCabecalho(e.target.value)}
                  placeholder="Ex: Agradecemos a preferência!"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm text-black focus:border-emerald-500 focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-bold text-black">Rodapé do Recibo</label>
                <textarea
                  rows={2}
                  value={reciboRodape}
                  onChange={(e) => setReciboRodape(e.target.value)}
                  placeholder="Ex: Volte sempre!"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-sm text-black focus:border-emerald-500 focus:bg-white"
                />
              </div>

              <button
                type="button"
                onClick={() => setModalPreviewRecibo(true)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Receipt className="w-4 h-4" />
                <span>Visualizar Preview do Recibo</span>
              </button>
            </div>
          )}

          {/* SUBTELA EXPORTAR RELATÓRIOS MOBILE */}
          {subTela === 'exportar' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
              <span className="text-sm font-bold text-black uppercase tracking-wider block">Relatórios e Feeds</span>
              <p className="text-sm leading-relaxed text-black">
                Exporte produtos e relatórios de vendas para planilhas ou integre com o catálogo do Facebook / Google Shopping.
              </p>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`${getPublicAppUrl()}/catalog/${loja?.slug_catalogo || loja?.id || ''}`);
                  setMensagemToast('Link do catálogo copiado!');
                  setTimeout(() => setMensagemToast(''), 3000);
                }}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 flex items-center justify-center gap-2 transition"
              >
                <Share2 className="w-4 h-4" />
                <span>Copiar Link do Catálogo Público</span>
              </button>
            </div>
          )}

          {/* SUBTELA IMPORTAR E EXPORTAR MOBILE */}
          {(subTela === 'importar-exportar' || subTela === 'importar-exportar-produtos') && (
            <CentralImportarExportar onVoltar={() => setSubTela('menu')} />
          )}

          {/* SUBTELA PAGAMENTOS MOBILE */}
          {subTela === 'pagamentos' && (
            <div className="space-y-4">
              {/* Integração Digital / Provedores */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  Integração de Pagamento Digital
                </span>

                <div
                  onClick={() => setModalProvedor(true)}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 flex items-center justify-between cursor-pointer transition"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-xs ${
                        provedorDigital === 'mercado_pago'
                          ? 'bg-sky-50 text-sky-600 border border-sky-200'
                          : provedorDigital === 'pagseguro'
                          ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                          : provedorDigital === 'asaas'
                          ? 'bg-purple-50 text-purple-600 border border-purple-200'
                          : provedorDigital === 'stripe'
                          ? 'bg-indigo-50 text-indigo-600 border border-indigo-200'
                          : provedorDigital === 'picpay'
                          ? 'bg-teal-50 text-teal-600 border border-teal-200'
                          : provedorDigital === 'google_pay'
                          ? 'bg-amber-50 text-amber-600 border border-amber-200'
                          : 'bg-slate-100 text-slate-400 border border-slate-200'
                      }`}
                    >
                      {provedorDigital === 'mercado_pago' && 'MP'}
                      {provedorDigital === 'pagseguro' && 'PAG'}
                      {provedorDigital === 'asaas' && 'AS'}
                      {provedorDigital === 'stripe' && 'ST'}
                      {provedorDigital === 'picpay' && 'PIC'}
                      {provedorDigital === 'google_pay' && 'GP'}
                      {provedorDigital === 'nenhum' && <Lock className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-800">Provedor Ativo</span>
                        {provedorDigital !== 'nenhum' ? (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black px-2 py-0.5 rounded-full">
                            ATIVO
                          </span>
                        ) : (
                          <span className="bg-slate-100 text-slate-500 text-[10px] font-bold px-2 py-0.5 rounded-full">
                            DESATIVADO
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-sky-600 block mt-0.5">
                        {provedorDigital === 'mercado_pago' && 'Mercado Pago'}
                        {provedorDigital === 'pagseguro' && 'PagBank (PagSeguro)'}
                        {provedorDigital === 'asaas' && 'Asaas'}
                        {provedorDigital === 'stripe' && 'Stripe'}
                        {provedorDigital === 'picpay' && 'PicPay E-commerce'}
                        {provedorDigital === 'google_pay' && 'Google Pay'}
                        {provedorDigital === 'nenhum' && 'Toque para escolher o provedor'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>

                {/* Mercado Pago */}
                {provedorDigital === 'mercado_pago' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-sky-700">Credenciais Mercado Pago</span>
                      <button
                        type="button"
                        onClick={() => setProvedorDigital('nenhum')}
                        className="text-xs text-rose-500 font-bold hover:underline cursor-pointer"
                      >
                        Desativar
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-semibold text-black dark:text-slate-200 block">
                        Access Token
                      </label>
                      <div className="relative">
                        <input
                          type={credenciaisPagamentoVisiveis['mp_access_token'] ? 'text' : 'password'}
                          value={mpAccessToken}
                          onChange={(e) => setMpAccessToken(e.target.value)}
                          placeholder="APP_USR-xxxxxxxxxxxxxxxxxxxxxxxx"
                          className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3 ${credencialPagamentoCopiada === 'mp_access_token' ? 'pr-36' : 'pr-20'} py-2 text-sm text-black placeholder:text-slate-500 font-mono focus:border-sky-500 focus:bg-white`}
                        />
                        {renderAcoesCredencialPagamento('mp_access_token', mpAccessToken, 'Access Token do Mercado Pago', true)}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-semibold text-black dark:text-slate-200 block">Public Key</label>
                      <div className="relative">
                        <input
                          type="text"
                          value={mpPublicKey}
                          onChange={(e) => setMpPublicKey(e.target.value)}
                          placeholder="APP_USR-xxxxxxxx"
                          className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3 ${credencialPagamentoCopiada === 'mp_public_key' ? 'pr-28' : 'pr-11'} py-2 text-sm text-black placeholder:text-slate-500 font-mono focus:border-sky-500 focus:bg-white`}
                        />
                        {renderAcoesCredencialPagamento('mp_public_key', mpPublicKey, 'Public Key do Mercado Pago', false)}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-sm font-semibold text-black dark:text-slate-200 block">Taxa Pix (%)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={mpTaxaPix}
                          onChange={(e) => setMpTaxaPix(parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-black placeholder:text-slate-500 focus:border-sky-500 focus:bg-white"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-sm font-semibold text-black dark:text-slate-200 block">Taxa Crédito (%)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={mpTaxaCredito}
                          onChange={(e) => setMpTaxaCredito(parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-black placeholder:text-slate-500 focus:border-sky-500 focus:bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* PagBank / PagSeguro */}
                {provedorDigital === 'pagseguro' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-emerald-700">Credenciais PagBank</span>
                      <button
                        type="button"
                        onClick={() => setProvedorDigital('nenhum')}
                        className="text-xs text-rose-500 font-bold hover:underline cursor-pointer"
                      >
                        Desativar
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-semibold text-black dark:text-slate-200 block">E-mail da Conta</label>
                      <div className="relative">
                        <input
                          type="email"
                          value={pagseguroEmail}
                          onChange={(e) => setPagseguroEmail(e.target.value)}
                          placeholder="seu-email@pagseguro.com.br"
                          className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3 ${credencialPagamentoCopiada === 'pagbank_email' ? 'pr-28' : 'pr-11'} py-2 text-sm text-black placeholder:text-slate-500`}
                        />
                        {renderAcoesCredencialPagamento('pagbank_email', pagseguroEmail, 'E-mail da Conta PagBank', false)}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-semibold text-black dark:text-slate-200 block">Token</label>
                      <div className="relative">
                        <input
                          type={credenciaisPagamentoVisiveis['pagbank_token'] ? 'text' : 'password'}
                          value={pagseguroToken}
                          onChange={(e) => setPagseguroToken(e.target.value)}
                          placeholder="Token gerado no painel"
                          className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3 ${credencialPagamentoCopiada === 'pagbank_token' ? 'pr-36' : 'pr-20'} py-2 text-sm text-black placeholder:text-slate-500 font-mono`}
                        />
                        {renderAcoesCredencialPagamento('pagbank_token', pagseguroToken, 'Token do PagBank', true)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Asaas */}
                {provedorDigital === 'asaas' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-purple-700">Credenciais Asaas</span>
                      <button
                        type="button"
                        onClick={() => setProvedorDigital('nenhum')}
                        className="text-xs text-rose-500 font-bold hover:underline cursor-pointer"
                      >
                        Desativar
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-semibold text-black dark:text-slate-200 block">API Key ($aact_...)</label>
                      <div className="relative">
                        <input
                          type={credenciaisPagamentoVisiveis['asaas_api_key'] ? 'text' : 'password'}
                          value={asaasApiKey}
                          onChange={(e) => setAsaasApiKey(e.target.value)}
                          placeholder="$aact_..."
                          className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3 ${credencialPagamentoCopiada === 'asaas_api_key' ? 'pr-36' : 'pr-20'} py-2 text-sm text-black placeholder:text-slate-500 font-mono`}
                        />
                        {renderAcoesCredencialPagamento('asaas_api_key', asaasApiKey, 'API Key do Asaas', true)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Stripe */}
                {provedorDigital === 'stripe' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-indigo-700">Credenciais Stripe</span>
                      <button
                        type="button"
                        onClick={() => setProvedorDigital('nenhum')}
                        className="text-xs text-rose-500 font-bold hover:underline cursor-pointer"
                      >
                        Desativar
                      </button>
                    </div>
                    <div className="space-y-1">
                      <label className="text-sm font-semibold text-black dark:text-slate-200 block">Publishable Key</label>
                      <div className="relative">
                        <input
                          type="text"
                          value={stripePublishableKey}
                          onChange={(e) => setStripePublishableKey(e.target.value)}
                          placeholder="pk_live_..."
                          className={`w-full bg-slate-50 border border-slate-300 rounded-xl px-3 ${credencialPagamentoCopiada === 'stripe_publishable_key' ? 'pr-28' : 'pr-11'} py-2 text-sm text-black placeholder:text-slate-500 font-mono`}
                        />
                        {renderAcoesCredencialPagamento('stripe_publishable_key', stripePublishableKey, 'Publishable Key da Stripe', false)}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Meios Presenciais / Balcão */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                <span className="text-sm font-bold text-black uppercase tracking-wider block">
                  Meios de Pagamento Aceitos
                </span>
                <div className="space-y-2">
                  <label className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                    <div>
                      <span className="text-sm font-bold text-black block">Aceitar pagamento na entrega</span>
                      <span className="text-xs text-slate-700 leading-snug block">
                        Controla se Dinheiro, Cartão de Débito e Cartão de Crédito na maquininha aparecem para entregas no Catálogo Online.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={aceitaPagamentoNaEntrega}
                      onChange={(e) => setAceitaPagamentoNaEntrega(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500 mt-0.5 shrink-0"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 cursor-pointer">
                    <span className="text-sm font-bold text-black">Pix (Manual / Chave)</span>
                    <input
                      type="checkbox"
                      checked={pixAtivo}
                      onChange={(e) => setPixAtivo(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                  {pixAtivo && (
                    <input
                      type="text"
                      value={pixChave}
                      onChange={(e) => setPixChave(e.target.value)}
                      placeholder="Chave Pix (CNPJ, E-mail, Celular, etc.)"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-black"
                    />
                  )}
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 cursor-pointer">
                    <div>
                      <span className="text-sm font-bold text-black block">Dinheiro</span>
                      <span className="text-xs text-slate-600 block">
                        {aceitaPagamentoNaEntrega ? 'Na entrega ou balcão' : 'No balcão (retirada/PDV)'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={dinheiroAtivo}
                      onChange={(e) => setDinheiroAtivo(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 cursor-pointer">
                    <div>
                      <span className="text-sm font-bold text-black block">Cartão de Débito</span>
                      <span className="text-xs text-slate-600 block">
                        {aceitaPagamentoNaEntrega ? 'Na entrega ou balcão' : 'No balcão (retirada/PDV)'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={debitoAtivo}
                      onChange={(e) => setDebitoAtivo(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 cursor-pointer">
                    <div>
                      <span className="text-sm font-bold text-black block">Cartão de Crédito</span>
                      <span className="text-xs text-slate-600 block">
                        {aceitaPagamentoNaEntrega ? 'Na entrega ou balcão' : 'No balcão (retirada/PDV)'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={creditoAtivo}
                      onChange={(e) => setCreditoAtivo(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 cursor-pointer">
                    <div>
                      <span className="text-sm font-bold text-black block">Fiado / Venda a Prazo</span>
                      <span className="text-sm text-black">Saldo por cliente com limite</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={permitirFiado}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPermitirFiado(checked);
                        if (checked) setCadernetaAtiva(false);
                        marcarInteracaoFisica();
                      }}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                  <div className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200/60 space-y-2">
                    <label className="flex items-center justify-between cursor-pointer">
                      <div>
                        <span className="text-sm font-bold text-black block">Caderneta de Mercadinho</span>
                        <span className="text-sm text-black">Acerto mensal contínuo</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={cadernetaAtiva}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCadernetaAtiva(checked);
                          if (checked) setPermitirFiado(false);
                          marcarInteracaoFisica();
                        }}
                        className="rounded text-amber-600 focus:ring-amber-500"
                      />
                    </label>
                    {cadernetaAtiva && (
                      <div className="pt-2.5 border-t border-amber-200/50 space-y-2.5 text-sm">
                        <div className="space-y-1.5">
                          <span className="text-xs font-bold text-black block">
                            Frequência de fechamento padrão:
                          </span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {([
                              { id: 'semanal', label: 'Semanal' },
                              { id: 'quinzenal', label: 'Quinzenal' },
                              { id: 'mensal', label: 'Mensal' }
                            ] as const).map((opc) => (
                              <button
                                key={opc.id}
                                type="button"
                                onClick={() => {
                                  setCicloPadraoCaderneta(opc.id);
                                  if (opc.id === 'quinzenal') {
                                    setDiaVencimento2PadraoCaderneta(
                                      sugerirSegundoDiaQuinzenal(diaVencimentoPadraoCaderneta)
                                    );
                                  }
                                  marcarInteracaoFisica();
                                }}
                                className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                  cicloPadraoCaderneta === opc.id
                                    ? 'bg-emerald-300 border-emerald-400 text-black'
                                    : 'bg-white border-slate-300 text-black hover:bg-slate-100'
                                }`}
                              >
                                {opc.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {cicloPadraoCaderneta === 'semanal' && (
                          <div className="space-y-1">
                            <span className="text-xs font-bold text-black block">
                              Dia da semana do acerto:
                            </span>
                            <select
                              value={diaSemanaPadraoCaderneta}
                              onChange={(e) => {
                                setDiaSemanaPadraoCaderneta(Number(e.target.value));
                                marcarInteracaoFisica();
                              }}
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-black"
                            >
                              {DIAS_SEMANA_CADERNETA.map((d) => (
                                <option key={d.valor} value={d.valor}>
                                  {d.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {cicloPadraoCaderneta === 'quinzenal' && (
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <span className="text-xs font-bold text-black block">
                                1º Dia do mês:
                              </span>
                              <select
                                value={diaVencimentoPadraoCaderneta}
                                onChange={(e) => {
                                  const novoDia = Number(e.target.value);
                                  setDiaVencimentoPadraoCaderneta(novoDia);
                                  setDiaVencimento2PadraoCaderneta(
                                    sugerirSegundoDiaQuinzenal(novoDia)
                                  );
                                  marcarInteracaoFisica();
                                }}
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold text-black"
                              >
                                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                  <option key={d} value={d}>
                                    Todo dia {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1">
                              <span className="text-xs font-bold text-black block">
                                2º Dia do mês:
                              </span>
                              <select
                                value={diaVencimento2PadraoCaderneta}
                                onChange={(e) => {
                                  setDiaVencimento2PadraoCaderneta(Number(e.target.value));
                                  marcarInteracaoFisica();
                                }}
                                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs font-bold text-black"
                              >
                                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                  <option key={d} value={d}>
                                    Todo dia {d}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}

                        {cicloPadraoCaderneta === 'mensal' && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-black">
                              Dia fixo de fechamento/acerto:
                            </span>
                            <select
                              value={diaVencimentoPadraoCaderneta}
                              onChange={(e) => {
                                setDiaVencimentoPadraoCaderneta(Number(e.target.value));
                                marcarInteracaoFisica();
                              }}
                              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-bold text-black"
                            >
                              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                <option key={d} value={d}>
                                  Todo dia {d} do mês
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SUBTELA METAS MOBILE */}
          {subTela === 'metas' && (
            <ConfiguracoesMetas
              lojaId={loja?.id}
              onVoltar={() => setSubTela('menu')}
              saveRef={metasRef}
              onDirtyChange={setMetasDirty}
              onSalvandoChange={setSalvandoMetas}
              onPodeEditarChange={setMetasPodeEditar}
              ocultarCabecalhoMobile
            />
          )}

          {/* SUBTELA WHATSAPP IA MOBILE */}
          {subTela === 'whatsapp-ia' && (
            <ConfiguracoesWhatsAppIA
              lojaId={loja?.id}
              onVoltar={() => setSubTela('menu')}
              saveRef={whatsappIaRef}
              onSalvandoChange={setSalvandoWhatsAppIA}
              onDirtyChange={setWhatsappIaDirty}
            />
          )}

          {/* SUBTELA MÓDULO FISCAL MOBILE */}
          {subTela === 'fiscal' && loja && (
            <ConfiguracoesFiscal
              loja={loja}
              usuarioId={usuario?.id}
              aoAtualizarLoja={(parcial) => {
                if (parcial) {
                  setLoja({ ...loja, ...parcial });
                }
                void recarregarDadosLoja();
              }}
              onIrParaDadosLoja={() => setSubTela('dados-loja')}
            />
          )}

          {/* SUBTELA TIPOS DE VENDA MOBILE */}
          {subTela === 'tipos-venda' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-1">
                <span className="font-bold text-sm text-black dark:text-white block">Modalidades de Venda da Loja</span>
                <span className="text-sm text-black dark:text-slate-300 font-medium block leading-relaxed">
                  Defina quais modalidades de preço estão ativas na sua operação. Pelo menos uma deve permanecer habilitada.
                </span>
              </div>

              {carregandoTiposVenda && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs flex items-center gap-2 animate-pulse">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                  <span>Sincronizando dados com o Supabase...</span>
                </div>
              )}

              {erroTiposVenda && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{erroTiposVenda}</span>
                </div>
              )}

              <div className="space-y-3">
                {/* Varejo */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex items-center justify-between">
                  <div className="space-y-0.5 max-w-[75%]">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-800">Varejo</span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400">Padrão</span>
                    </div>
                    <span className="text-sm text-emerald-700 dark:text-emerald-400 block leading-relaxed font-medium">
                      Venda padrão unitária
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={tipoVendaVarejo}
                      onChange={() => handleToggleTipoVenda('varejo')}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {/* Atacado */}
                <div className={`rounded-2xl p-4 shadow-xs border space-y-3 transition-all ${
                  isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                } ${!tipoVendaAtacado ? 'opacity-60' : ''}`}>
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5 max-w-[75%]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs">Atacado</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400">Volume</span>
                      </div>
                      <span className="text-sm text-emerald-700 dark:text-emerald-400 block leading-relaxed font-medium">
                        Desconto por volume
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={tipoVendaAtacado}
                        onChange={() => handleToggleTipoVenda('atacado')}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                    </label>
                  </div>

                  {tipoVendaAtacado && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <div>
                        <label className="text-sm font-bold block mb-1 text-black dark:text-slate-300">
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
                            className={`w-full rounded-xl px-3 py-1.5 text-xs font-black focus:outline-none transition border ${
                              isDark
                                ? 'bg-[#08131A] border-slate-700 text-emerald-400 focus:border-emerald-500'
                                : 'bg-slate-50 border-slate-300 text-emerald-600 focus:border-emerald-500'
                            }`}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                        </div>
                      </div>

                      <div
                        onClick={() => {
                          setTipoMinimoAtacado('valor');
                          setQtdTotalMinimaAtacado('');
                          setQtdMinimaSkuAtacado('');
                        }}
                        className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          tipoMinimoAtacado === 'valor'
                            ? isDark
                              ? 'bg-[#08131A] border-emerald-500'
                              : 'bg-emerald-50/40 border-emerald-500'
                            : isDark
                            ? 'bg-[#000000] border-slate-800 opacity-60'
                            : 'bg-white border-slate-200 opacity-60'
                        }`}
                      >
                        <label className="text-xs font-black flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="tipo_minimo_atacado_mob"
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
                        <div className="relative pt-0.5">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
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
                            className={`w-full rounded-xl pl-8 pr-2.5 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                              isDark
                                ? 'bg-[#000000] border-slate-700 text-white focus:border-emerald-500'
                                : 'bg-white border-slate-300 text-black focus:border-emerald-500'
                            }`}
                          />
                        </div>
                      </div>

                      <div
                        onClick={() => {
                          setTipoMinimoAtacado('quantidade_total');
                          setValorMinimoAtacado('');
                          setQtdMinimaSkuAtacado('');
                        }}
                        className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          tipoMinimoAtacado === 'quantidade_total'
                            ? isDark
                              ? 'bg-[#08131A] border-emerald-500'
                              : 'bg-emerald-50/40 border-emerald-500'
                            : isDark
                            ? 'bg-[#000000] border-slate-800 opacity-60'
                            : 'bg-white border-slate-200 opacity-60'
                        }`}
                      >
                        <label className="text-xs font-black flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="tipo_minimo_atacado_mob"
                            checked={tipoMinimoAtacado === 'quantidade_total'}
                            onChange={() => {
                              setTipoMinimoAtacado('quantidade_total');
                              setValorMinimoAtacado('');
                              setQtdMinimaSkuAtacado('');
                            }}
                            className="text-emerald-500 focus:ring-emerald-500"
                          />
                          <span>2. Por Qtd Global de Peças</span>
                        </label>
                        <div className="pt-0.5">
                          <input
                            type="number"
                            min="1"
                            disabled={tipoMinimoAtacado !== 'quantidade_total'}
                            placeholder="50 peças somadas"
                            value={qtdTotalMinimaAtacado}
                            onChange={(e) => setQtdTotalMinimaAtacado(e.target.value)}
                            className={`w-full rounded-xl px-2 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                              isDark
                                ? 'bg-[#000000] border-slate-700 text-white focus:border-emerald-500'
                                : 'bg-white border-slate-300 text-black focus:border-emerald-500'
                            }`}
                          />
                        </div>
                      </div>

                      <div
                        onClick={() => {
                          setTipoMinimoAtacado('minimo_sku');
                          setValorMinimoAtacado('');
                          setQtdTotalMinimaAtacado('');
                          if (!qtdMinimaSkuAtacado) setQtdMinimaSkuAtacado('1');
                        }}
                        className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          tipoMinimoAtacado === 'minimo_sku'
                            ? isDark
                              ? 'bg-[#08131A] border-emerald-500'
                              : 'bg-emerald-50/40 border-emerald-500'
                            : isDark
                            ? 'bg-[#000000] border-slate-800 opacity-60'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        <label className="text-xs font-black flex items-center justify-between cursor-pointer">
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="tipo_minimo_atacado_mob"
                              checked={tipoMinimoAtacado === 'minimo_sku'}
                              onChange={() => {
                                setTipoMinimoAtacado('minimo_sku');
                                setValorMinimoAtacado('');
                                setQtdTotalMinimaAtacado('');
                                if (!qtdMinimaSkuAtacado) setQtdMinimaSkuAtacado('1');
                              }}
                              className="text-emerald-500 focus:ring-emerald-500"
                            />
                            <span>3. Mínimo por Produto (Atacarejo direto)</span>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                            {tipoMinimoAtacado === 'minimo_sku' ? 'Ativo' : 'Inativo'}
                          </span>
                        </label>
                        <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          A quantidade mínima é definida individualmente em cada produto cadastrado.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Distribuidor */}
                <div className={`rounded-2xl p-4 shadow-xs border space-y-3 transition-all ${
                  isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                } ${!tipoVendaDistribuidor ? 'opacity-60' : ''}`}>
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5 max-w-[75%]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs">Distribuidor</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400">Lotes/Fardos</span>
                      </div>
                      <span className="text-sm text-emerald-700 dark:text-emerald-400 block leading-relaxed font-medium">
                        Lotes / Fardos
                      </span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={tipoVendaDistribuidor}
                        onChange={() => handleToggleTipoVenda('distribuidor')}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                    </label>
                  </div>

                  <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Permite aplicar automaticamente o preço de distribuidor quando o carrinho atingir a quantidade mínima de itens ou valor configurado.
                  </p>

                  {tipoVendaDistribuidor && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
                      <div>
                        <label className="text-sm font-bold block mb-1 text-black dark:text-slate-300">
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
                            className={`w-full rounded-xl px-3 py-1.5 text-xs font-black focus:outline-none transition border ${
                              isDark
                                ? 'bg-[#08131A] border-slate-700 text-indigo-400 focus:border-indigo-500'
                                : 'bg-slate-50 border-slate-300 text-indigo-600 focus:border-indigo-500'
                            }`}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                        </div>
                      </div>

                      <div
                        onClick={() => {
                          setTipoMinimoDistribuidor('valor');
                          setQtdTotalMinimaAutoatacado('');
                          setQtdMinimaSkuAutoatacado('');
                        }}
                        className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          tipoMinimoDistribuidor === 'valor'
                            ? isDark
                              ? 'bg-[#08131A] border-indigo-500'
                              : 'bg-indigo-50/40 border-indigo-500'
                            : isDark
                            ? 'bg-[#000000] border-slate-800 opacity-60'
                            : 'bg-white border-slate-200 opacity-60'
                        }`}
                      >
                        <label className="text-xs font-black flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="tipo_minimo_distribuidor_mob"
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
                        <div className="relative pt-0.5">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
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
                            className={`w-full rounded-xl pl-8 pr-2.5 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                              isDark
                                ? 'bg-[#000000] border-slate-700 text-white focus:border-indigo-500'
                                : 'bg-white border-slate-300 text-black focus:border-indigo-500'
                            }`}
                          />
                        </div>
                      </div>

                      <div
                        onClick={() => {
                          setTipoMinimoDistribuidor('quantidade_total');
                          setValorMinimoAutoatacado('');
                          setQtdMinimaSkuAutoatacado('');
                        }}
                        className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          tipoMinimoDistribuidor === 'quantidade_total'
                            ? isDark
                              ? 'bg-[#08131A] border-indigo-500'
                              : 'bg-indigo-50/40 border-indigo-500'
                            : isDark
                            ? 'bg-[#000000] border-slate-800 opacity-60'
                            : 'bg-white border-slate-200 opacity-60'
                        }`}
                      >
                        <label className="text-xs font-black flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="tipo_minimo_distribuidor_mob"
                            checked={tipoMinimoDistribuidor === 'quantidade_total'}
                            onChange={() => {
                              setTipoMinimoDistribuidor('quantidade_total');
                              setValorMinimoAutoatacado('');
                              setQtdMinimaSkuAutoatacado('');
                            }}
                            className="text-indigo-500 focus:ring-indigo-500"
                          />
                          <span>2. Por Qtd Global de Peças</span>
                        </label>
                        <div className="pt-0.5">
                          <input
                            type="number"
                            min="1"
                            disabled={tipoMinimoDistribuidor !== 'quantidade_total'}
                            placeholder="100 peças somadas"
                            value={qtdTotalMinimaAutoatacado}
                            onChange={(e) => setQtdTotalMinimaAutoatacado(e.target.value)}
                            className={`w-full rounded-xl px-2 py-1 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                              isDark
                                ? 'bg-[#000000] border-slate-700 text-white focus:border-indigo-500'
                                : 'bg-white border-slate-300 text-black focus:border-indigo-500'
                            }`}
                          />
                        </div>
                      </div>

                      <div
                        onClick={() => {
                          setTipoMinimoDistribuidor('minimo_sku');
                          setValorMinimoAutoatacado('');
                          setQtdTotalMinimaAutoatacado('');
                          if (!qtdMinimaSkuAutoatacado) setQtdMinimaSkuAutoatacado('1');
                        }}
                        className={`p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                          tipoMinimoDistribuidor === 'minimo_sku'
                            ? isDark
                              ? 'bg-[#08131A] border-indigo-500'
                              : 'bg-indigo-50/40 border-indigo-500'
                            : isDark
                            ? 'bg-[#000000] border-slate-800 opacity-60'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        <label className="text-xs font-black flex items-center justify-between cursor-pointer">
                          <div className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="tipo_minimo_distribuidor_mob"
                              checked={tipoMinimoDistribuidor === 'minimo_sku'}
                              onChange={() => {
                                setTipoMinimoDistribuidor('minimo_sku');
                                setValorMinimoAutoatacado('');
                                setQtdTotalMinimaAutoatacado('');
                                if (!qtdMinimaSkuAutoatacado) setQtdMinimaSkuAutoatacado('1');
                              }}
                              className="text-indigo-500 focus:ring-indigo-500"
                            />
                            <span>3. Mínimo por Produto (Lotes fechados)</span>
                          </div>
                          <span className="text-[10px] font-bold text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded-full">
                            {tipoMinimoDistribuidor === 'minimo_sku' ? 'Ativo' : 'Inativo'}
                          </span>
                        </label>
                        <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          A quantidade mínima de lote é definida individualmente em cada produto cadastrado.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>


            </div>
          )}

          {/* SUBTELA PARCEIROS MOBILE */}
          {subTela === 'parceiros' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-1">
                <span className="font-bold text-sm text-black dark:text-slate-100 block">Integrar com Parceiros & Marketplaces</span>
                <span className="text-sm text-black dark:text-slate-300 font-medium block leading-relaxed">
                  Conecte o Mercado Livre e canais externos para sincronizar estoque e pedidos automaticamente.
                </span>
              </div>
              <CardConexaoMercadoLivre lojaId={loja?.id} isDark={isDark} />
              <CardConexaoShopee lojaId={loja?.id} isDark={isDark} />
            </div>
          )}

          {/* DEMAIS SUBTELAS */}
          {subTela !== 'menu' && subTela !== 'geral' && subTela !== 'tipos-venda' && subTela !== 'dados-loja' && subTela !== 'recibo' && subTela !== 'exportar' && subTela !== 'pagamentos' && subTela !== 'fiscal' && subTela !== 'metas' && subTela !== 'whatsapp-ia' && subTela !== 'parceiros' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
              <h3 className="font-bold text-base text-black">Configurações desta seção</h3>
              <p className="text-sm leading-relaxed text-black">
                Para configurações avançadas desta categoria, você também pode acessar pelo computador.
              </p>
              <button
                type="button"
                onClick={() => setSubTela('menu')}
                className="w-full py-2.5 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-xs border border-emerald-200"
              >
                Voltar ao Menu
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. VISÃO DESKTOP (RESPONSIVA: MODO CLARO & ESCURO VENDER PDV) */}
      <div className={`hidden md:flex flex-col flex-1 h-full overflow-y-auto ${
        isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'
      }`}>
        {/* HEADER DA PÁGINA */}
      <div className={`sticky top-0 z-20 backdrop-blur-md border-b px-4 sm:px-8 py-3.5 flex items-center justify-between ${
        isDark ? 'bg-[#000000]/95 border-slate-800 text-white' : 'bg-white/95 border-slate-200 text-black'
      }`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              verificarSaidaComConfirmacao(() => {
                if (subTela !== 'menu') {
                  setSubTela('menu');
                } else {
                  navigate(-1);
                }
              });
            }}
            className={`p-2 rounded-xl transition cursor-pointer ${
              isDark
                ? 'bg-[#000000] hover:bg-slate-800 text-white border border-slate-700'
                : 'bg-white hover:bg-slate-100 text-black border-2 border-slate-300'
            }`}
            title="Voltar"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className={`text-base sm:text-lg font-black flex items-center gap-2 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <Settings className="w-5 h-5 text-emerald-500" />
              <span>Configurações</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!carregandoProntidao && statusOnboarding !== null && !tudoPronto && (
            <button
              type="button"
              onClick={() => solicitarAberturaQuestionarioOnboarding()}
              className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 font-bold text-xs transition cursor-pointer shadow-sm active:scale-95 ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:border-amber-500/50'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-amber-500/50'
              }`}
              title="Abrir Questionário de Implantação da Loja"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">Questionário</span>
              <span className="bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold px-2 py-0.5 rounded-full text-xs">
                {totalConcluidas}/{totalEtapasAtivas}
              </span>
            </button>
          )}

          {subTela === 'tipos-venda' ? (
            <button
              type="button"
              onClick={handleSalvarTiposVenda}
              disabled={!isDirtyTiposVenda || salvandoTiposVenda || (!tipoVendaVarejo && !tipoVendaAtacado && !tipoVendaDistribuidor)}
              className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 border transition ${
                isDirtyTiposVenda && !salvandoTiposVenda && (tipoVendaVarejo || tipoVendaAtacado || tipoVendaDistribuidor)
                  ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvandoTiposVenda ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          ) : subTela === 'whatsapp-ia' ? (
            <button
              type="button"
              onClick={() => whatsappIaRef.current?.salvar()}
              disabled={!whatsappIaDirty || salvandoWhatsAppIA}
              className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 border transition ${
                whatsappIaDirty && !salvandoWhatsAppIA
                  ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvandoWhatsAppIA ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          ) : subTela !== 'menu' && !['metas', 'exportar', 'importar-exportar', 'importar-exportar-produtos', 'fiscal'].includes(subTela) ? (
            <button
              type="button"
              onClick={handleSalvarTodasConfiguracoes}
              disabled={!isDirty || salvando}
              className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 border transition ${
                isDirty && !salvando
                  ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </>
              )}
            </button>
          ) : null}
        </div>
      </div>

      {/* TOAST FEEDBACK */}
      {mensagemToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-bottom-4">
          <CheckCircle2 className="w-4 h-4" />
          <span>{mensagemToast}</span>
        </div>
      )}

      {/* CONTAINER PRINCIPAL */}
      <div className="max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-6">

        {/* ========================================================================= */}
        {/* MENU PRINCIPAL (GRID DE BOTÕES DE CONFIGURAÇÃO) */}
        {/* ========================================================================= */}
        {subTela === 'menu' && (
          <div className="space-y-5 animate-in fade-in duration-150">
            <div
              className={`rounded-3xl p-5 border shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                isDark
                  ? 'bg-[#000000] border-emerald-800/60 text-white'
                  : 'bg-white border-2 border-emerald-200 text-black'
              }`}
            >
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Sparkles className="w-5 h-5 text-emerald-500 shrink-0" />
                  <h2 className="font-black text-base">Passo a Passo da Implantação</h2>
                  <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    {totalConcluidas} de {totalEtapasAtivas} etapas ({percentual}%)
                  </span>
                </div>
                <div className={`w-full max-w-md h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                    style={{ width: `${percentual}%` }}
                  />
                </div>
                {statusOnboarding?.proximaEtapaPendente && (
                  <p className={`text-xs font-medium ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                    Próximo passo:{' '}
                    <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                      {statusOnboarding.proximaEtapaPendente.titulo}
                    </strong>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => solicitarAberturaQuestionarioOnboarding()}
                  className={`px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 transition cursor-pointer shadow-sm ${
                    isDark
                      ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-black'
                      : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Abrir Questionário</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
            {itensMenu.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'catalogo') {
                    navigate('/catalog-config');
                  } else if (item.id === 'produtos') {
                    navigate('/auxiliares');
                  } else if (item.id === 'entrega') {
                    navigate('/configuracoes/frete');
                  } else {
                    setSubTela(item.id as SubTelaConfig);
                  }
                }}
                className={`p-4 sm:p-5 rounded-2xl flex flex-col items-center justify-center text-center gap-3 transition-all duration-200 cursor-pointer group relative shadow-sm ${
                  isDark
                    ? 'bg-[#000000] border border-slate-700 hover:border-emerald-500/50 hover:bg-slate-900 hover:shadow-md hover:shadow-emerald-500/10'
                    : 'bg-white border-2 border-slate-300 hover:border-emerald-500/50 hover:bg-slate-50 hover:shadow-md'
                }`}
              >
                <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center transition-all group-hover:scale-110 ${
                  isDark
                    ? 'bg-[#08131A] border-slate-800 text-emerald-400 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/30'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700 group-hover:bg-emerald-100 group-hover:border-emerald-300'
                }`}>
                  <item.icon className="w-6 h-6" />
                </div>
                <span className={`font-black text-xs sm:text-sm transition leading-tight ${
                  isDark ? 'text-white group-hover:text-emerald-400' : 'text-black group-hover:text-emerald-700'
                }`}>
                  {item.label}
                </span>
              </button>
            ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: GERAL */}
        {/* ========================================================================= */}
        {subTela === 'geral' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Geral</h2>
              <p className={`text-sm mt-0.5 font-medium leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Preferências gerais de funcionamento da loja</p>
            </div>

            {/* Controlar Estoque */}
            <div className={`flex items-center justify-between p-4 rounded-2xl ${
              isDark ? 'bg-[#000000] border border-slate-800' : 'bg-slate-50 border border-slate-200'
            }`}>
              <div className="space-y-0.5 max-w-[80%]">
                <span className={`font-black text-sm block ${isDark ? 'text-white' : 'text-black'}`}>Controlar estoque</span>
                <span className={`text-sm block leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                  Quando ligado, bloqueia vendas que excedam o estoque disponível no PDV e Catálogo. Quando desligado, permite vendas livres.
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={controlarEstoque}
                  onChange={(e) => setControlarEstoque(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Chaves Progressivas: Agenda & Atendimento a Domicílio / Visita Técnica */}
            <div className={`p-4 rounded-2xl space-y-4 ${
              isDark ? 'bg-[#000000] border border-slate-800' : 'bg-slate-50 border border-slate-200'
            }`}>
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 max-w-[82%]">
                  <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className={`font-black text-sm block ${isDark ? 'text-white' : 'text-black'}`}>
                      Trabalha com Agenda / Atendimento Agendado
                    </h3>
                    <p className={`text-sm block leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Ativa o módulo de Agenda no menu e libera agendamentos com hora marcada.
                    </p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={trabalhaComAgenda}
                    onChange={(e) => {
                      const ligado = e.target.checked;
                      setTrabalhaComAgenda(ligado);
                      if (!ligado) {
                        setAtendimentoDomicilioAtivo(false);
                      }
                      marcarInteracaoFisica();
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {trabalhaComAgenda && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 max-w-[82%]">
                      <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 shrink-0">
                        <Home className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className={`font-black text-sm block ${isDark ? 'text-white' : 'text-black'}`}>
                          Realiza Atendimento a Domicílio / Visita Técnica
                        </h4>
                        <p className={`text-sm block leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Habilita taxa padrão de deslocamento cobrada para atendimentos externos.
                        </p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={atendimentoDomicilioAtivo}
                        onChange={(e) => {
                          setAtendimentoDomicilioAtivo(e.target.checked);
                          marcarInteracaoFisica();
                        }}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                    </label>
                  </div>

                  {atendimentoDomicilioAtivo && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4 animate-in fade-in duration-150">
                      <div className="max-w-md">
                        <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Taxa Padrão de Visita (R$)
                        </label>
                        <MoneyInput
                          value={taxaPadraoDomicilio}
                          onChange={(val) => {
                            setTaxaPadraoDomicilio(val);
                            marcarInteracaoFisica();
                          }}
                          className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-bold border outline-none focus:ring-2 focus:ring-emerald-500 ${
                            isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                          }`}
                        />
                        <span className={`text-sm mt-1.5 block leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Valor único cobrado por visita quando o cliente solicitar serviço em seu endereço (aplicado a todos os serviços, salvo exceções).
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="space-y-0.5 max-w-[80%]">
                          <span className={`font-black text-sm block ${isDark ? 'text-white' : 'text-black'}`}>
                            Isentar / abater esta taxa ao fechar o serviço principal
                          </span>
                          <span className={`text-sm block leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                            Ideal para visitas de orçamento: cobra apenas se o cliente não aprovar o serviço.
                          </span>
                        </div>
                        <label className="relative inline-flex items-center cursor-pointer shrink-0">
                          <input
                            type="checkbox"
                            checked={abaterTaxaDomicilioAoFechar}
                            onChange={(e) => {
                              setAbaterTaxaDomicilioAoFechar(e.target.checked);
                              marcarInteracaoFisica();
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Limite automático de horas por dia para Combo de Serviço (Desktop) */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <label className={`block text-sm font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                      Limite automático de horas por dia para Combo de Serviço
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        type="number"
                        min="1"
                        max="24"
                        value={limiteHorasComboDia}
                        onChange={(e) => {
                          setLimiteHorasComboDia(Math.max(1, Math.min(24, Math.round(Number(e.target.value) || 6))));
                          marcarInteracaoFisica();
                        }}
                        className={`w-28 px-3.5 py-2 rounded-xl text-sm font-bold border outline-none focus:ring-2 focus:ring-emerald-500 text-center ${
                          isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                        }`}
                      />
                      <span className={`text-sm font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                        horas por dia
                      </span>
                    </div>
                    <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Usado como teto automático na pré-montagem de pacotes/combos (padrão 6h). Na edição manual da Agenda, a equipe autorizada pode ajustar ou ultrapassar com aviso informativo.
                    </p>
                  </div>

                  {/* Regras de Agenda, Lembretes e Remarcação pelo Cliente (Desktop) */}
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                    <h4 className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                      Regras de Agenda, Lembretes e Remarcação pelo Cliente
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <label className={`block text-xs font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Antecedência mínima para remarcar (horas antes)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            value={antecedenciaMinimaRemarcacaoHoras}
                            onChange={(e) => {
                              setAntecedenciaMinimaRemarcacaoHoras(Math.max(0, Math.round(Number(e.target.value) || 0)));
                              marcarInteracaoFisica();
                            }}
                            className={`w-24 px-3 py-2 rounded-xl text-sm font-bold border outline-none focus:ring-2 focus:ring-emerald-500 text-center ${
                              isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                            }`}
                          />
                          <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>horas</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className={`block text-xs font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Limite máximo de remarcações pelo cliente
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            value={limiteRemarcacoesCliente}
                            onChange={(e) => {
                              setLimiteRemarcacoesCliente(Math.max(0, Math.round(Number(e.target.value) || 0)));
                              marcarInteracaoFisica();
                            }}
                            className={`w-24 px-3 py-2 rounded-xl text-sm font-bold border outline-none focus:ring-2 focus:ring-emerald-500 text-center ${
                              isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                            }`}
                          />
                          <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>vezes</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className={`block text-xs font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Antecedência para disparo de lembrete
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            value={antecedenciaLembreteHoras}
                            onChange={(e) => {
                              setAntecedenciaLembreteHoras(Math.max(1, Math.round(Number(e.target.value) || 1)));
                              marcarInteracaoFisica();
                            }}
                            className={`w-24 px-3 py-2 rounded-xl text-sm font-bold border outline-none focus:ring-2 focus:ring-emerald-500 text-center ${
                              isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-black'
                            }`}
                          />
                          <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>horas antes</span>
                        </div>
                      </div>
                    </div>

                    <p className={`text-xs leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Ex.: Com 2h, um atendimento às 14:00 só pode ser remarcado pelo cliente até 12:00. Após o horário vencido, apenas a loja pode remarcar.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Transações Canceladas */}
            <div className="space-y-2">
              <span className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>Transações canceladas</span>
              <div className="space-y-2">
                {[
                  { id: 'riscadas', label: 'Exibir riscada' },
                  { id: 'ocultar', label: 'Ocultar' }
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border transition cursor-pointer ${
                      transacoesCanceladas === opt.id
                        ? isDark
                          ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400 font-bold'
                          : 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                        : isDark
                          ? 'bg-[#000000] border-slate-800 text-slate-300 hover:bg-slate-900'
                          : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-bold text-sm">{opt.label}</span>
                    <input
                      type="radio"
                      name="transacoesCanceladas"
                      checked={transacoesCanceladas === opt.id}
                      onChange={() => setTransacoesCanceladas(opt.id as any)}
                      className="text-emerald-500 focus:ring-emerald-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Ordenar produtos em Vender */}
            <div className="space-y-2">
              <span className={`text-sm font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>Ordenar produtos em Vender por</span>
              <div className="space-y-2">
                {[
                  { id: 'cadastro', label: 'Data do cadastro' },
                  { id: 'alfabetica', label: 'Ordem alfabética A-Z' }
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border transition cursor-pointer ${
                      ordenarProdutosPdv === opt.id
                        ? isDark
                          ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400 font-bold'
                          : 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                        : isDark
                          ? 'bg-[#000000] border-slate-800 text-slate-300 hover:bg-slate-900'
                          : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100'
                    }`}
                  >
                    <span className="font-bold text-sm">{opt.label}</span>
                    <input
                      type="radio"
                      name="ordenarProdutosPdv"
                      checked={ordenarProdutosPdv === opt.id}
                      onChange={() => setOrdenarProdutosPdv(opt.id as any)}
                      className="text-emerald-500 focus:ring-emerald-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* CARD EXCLUSIVO DE PARÂMETROS GLOBAIS (SUPER ADMIN) */}
            {permissions.ehSuperAdmin && (
              <div className="pt-2">
                <CardParametrosHubiAdmin
                  emailLogado={session?.user?.email || usuario?.email || loja?.email || '5585997374372@hubi.app'}
                  lojaId={loja?.id}
                  parametrosGlobais={parametrosGlobais}
                  carregandoExterno={carregandoParametrosGlobais}
                  origemExterna={origemParametrosGlobais}
                  erroExterno={erroParametrosGlobais}
                  onRecarregarExterno={carregarParametrosGlobais}
                  onParametrosGlobaisSalvos={(atualizado) => {
                    setParametrosGlobais(atualizado);
                    setOrigemParametrosGlobais('banco');
                    setErroParametrosGlobais(null);
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: TIPOS DE VENDA (PARAMETRIZAÇÃO FLEXÍVEL NO PDV) */}
        {/* ========================================================================= */}
        {subTela === 'tipos-venda' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className={`font-black text-base flex items-center gap-2 ${
                  isDark ? 'text-white' : 'text-black'
                }`}>
                  <Tag className="w-5 h-5 text-emerald-500" />
                  <span>Tipos de Venda</span>
                </h2>
                <p className={`text-sm mt-1 font-medium leading-relaxed ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}>
                  Configure quais modalidades comerciais e tabelas de preço estão ativas na loja e no PDV.
                </p>
              </div>
            </div>

            {carregandoTiposVenda && (
              <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs flex items-center gap-2.5 animate-pulse">
                <Loader2 className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                <span>Buscando configurações reais de tipos de venda no Supabase...</span>
              </div>
            )}

            {erroTiposVenda && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 text-amber-400" />
                <span>{erroTiposVenda}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Card Varejo */}
              <div className={`p-5 rounded-2xl border transition-all ${
                tipoVendaVarejo
                  ? isDark
                    ? 'bg-[#000000] border-emerald-500/50 shadow-sm'
                    : 'bg-white border-2 border-emerald-500 shadow-sm'
                  : isDark
                    ? 'bg-[#000000] border-slate-800 opacity-60'
                    : 'bg-slate-50 border-2 border-slate-200 opacity-60'
              }`}>
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-black text-xs">
                      1
                    </span>
                    <div>
                      <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Varejo</h3>
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold">Venda padrão unitária</span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={tipoVendaVarejo}
                      onChange={() => handleToggleTipoVenda('varejo')}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>
                <p className={`text-sm leading-relaxed font-medium min-h-[64px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Modalidade essencial para vendas unitárias no PDV e visualização de preços regulares no Catálogo Online.
                </p>
              </div>

              {/* Card Atacado */}
              <div className={`p-5 rounded-2xl border transition-all space-y-4 ${
                tipoVendaAtacado
                  ? isDark
                    ? 'bg-[#000000] border-emerald-500/50 shadow-sm'
                    : 'bg-white border-2 border-emerald-500 shadow-sm'
                  : isDark
                    ? 'bg-[#000000] border-slate-800 opacity-60'
                    : 'bg-slate-50 border-2 border-slate-200 opacity-60'
              }`}>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-black text-xs">
                      2
                    </span>
                    <div>
                      <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Atacado</h3>
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold">Desconto por volume</span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={tipoVendaAtacado}
                      onChange={() => handleToggleTipoVenda('atacado')}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                <p className={`text-sm leading-relaxed font-medium min-h-[64px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Permite aplicar automaticamente o preço de atacado quando o carrinho atingir a quantidade mínima de itens ou valor configurado.
                </p>

                {tipoVendaAtacado && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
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
                          className={`w-full rounded-xl px-3 py-1.5 text-xs font-black focus:outline-none transition border ${
                            isDark
                              ? 'bg-[#08131A] border-slate-700 text-emerald-400 focus:border-emerald-500'
                              : 'bg-slate-50 border-slate-300 text-emerald-600 focus:border-emerald-500'
                          }`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                      </div>
                    </div>

                    {/* OPÇÃO 1: POR VALOR TOTAL MÍNIMO */}
                    <div
                      onClick={() => {
                        setTipoMinimoAtacado('valor');
                        setQtdTotalMinimaAtacado('');
                        setQtdMinimaSkuAtacado('');
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        tipoMinimoAtacado === 'valor'
                          ? isDark
                            ? 'bg-[#08131A] border-emerald-500 shadow-2xs'
                            : 'bg-emerald-50/40 border-emerald-500 shadow-2xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-800 opacity-60'
                          : 'bg-white border-slate-200 opacity-60'
                      }`}
                    >
                      <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                        isDark ? 'text-white' : 'text-black'
                      }`}>
                        <input
                          type="radio"
                          name="tipo_minimo_atacado_desk"
                          checked={tipoMinimoAtacado === 'valor'}
                          onChange={() => {
                            setTipoMinimoAtacado('valor');
                            setQtdTotalMinimaAtacado('');
                            setQtdMinimaSkuAtacado('');
                          }}
                          className="text-emerald-500 focus:ring-emerald-500"
                        />
                        <span>1. Por Valor Mínimo Total (R$)</span>
                      </label>
                      <div className="relative pt-0.5">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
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

                    {/* OPÇÃO 2: POR QUANTIDADE GLOBAL DE PEÇAS */}
                    <div
                      onClick={() => {
                        setTipoMinimoAtacado('quantidade_total');
                        setValorMinimoAtacado('');
                        setQtdMinimaSkuAtacado('');
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        tipoMinimoAtacado === 'quantidade_total'
                          ? isDark
                            ? 'bg-[#08131A] border-emerald-500 shadow-2xs'
                            : 'bg-emerald-50/40 border-emerald-500 shadow-2xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-800 opacity-60'
                          : 'bg-white border-slate-200 opacity-60'
                      }`}
                    >
                      <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                        isDark ? 'text-white' : 'text-black'
                      }`}>
                        <input
                          type="radio"
                          name="tipo_minimo_atacado_desk"
                          checked={tipoMinimoAtacado === 'quantidade_total'}
                          onChange={() => {
                            setTipoMinimoAtacado('quantidade_total');
                            setValorMinimoAtacado('');
                            setQtdMinimaSkuAtacado('');
                          }}
                          className="text-emerald-500 focus:ring-emerald-500"
                        />
                        <span>2. Por Quantidade Global de Peças</span>
                      </label>
                      <div className="pt-0.5">
                        <input
                          type="number"
                          min="1"
                          disabled={tipoMinimoAtacado !== 'quantidade_total'}
                          placeholder="Ex: 50 peças somadas no pedido"
                          value={qtdTotalMinimaAtacado}
                          onChange={(e) => setQtdTotalMinimaAtacado(e.target.value)}
                          className={`w-full rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                            isDark
                              ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
                              : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-emerald-500'
                          }`}
                        />
                      </div>
                    </div>

                    {/* OPÇÃO 3: POR MÍNIMO POR PRODUTO (ATACAREJO DIRETO) */}
                    <div
                      onClick={() => {
                        setTipoMinimoAtacado('minimo_sku');
                        setValorMinimoAtacado('');
                        setQtdTotalMinimaAtacado('');
                        if (!qtdMinimaSkuAtacado) setQtdMinimaSkuAtacado('1');
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        tipoMinimoAtacado === 'minimo_sku'
                          ? isDark
                            ? 'bg-[#08131A] border-emerald-500 shadow-2xs'
                            : 'bg-emerald-50/40 border-emerald-500 shadow-2xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-800 opacity-60'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      <label className={`text-xs font-black flex items-center justify-between cursor-pointer ${
                        isDark ? 'text-white' : 'text-black'
                      }`}>
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="tipo_minimo_atacado_desk"
                            checked={tipoMinimoAtacado === 'minimo_sku'}
                            onChange={() => {
                              setTipoMinimoAtacado('minimo_sku');
                              setValorMinimoAtacado('');
                              setQtdTotalMinimaAtacado('');
                              if (!qtdMinimaSkuAtacado) setQtdMinimaSkuAtacado('1');
                            }}
                            className="text-emerald-500 focus:ring-emerald-500"
                          />
                          <span>3. Mínimo por Produto (Atacarejo direto)</span>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                          {tipoMinimoAtacado === 'minimo_sku' ? 'Ativo' : 'Inativo'}
                        </span>
                      </label>
                      <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        A quantidade mínima é definida individualmente em cada produto cadastrado.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Card Distribuidor */}
              <div className={`p-5 rounded-2xl border transition-all space-y-4 ${
                tipoVendaDistribuidor
                  ? isDark
                    ? 'bg-[#000000] border-emerald-500/50 shadow-sm'
                    : 'bg-white border-2 border-emerald-500 shadow-sm'
                  : isDark
                    ? 'bg-[#000000] border-slate-800 opacity-60'
                    : 'bg-slate-50 border-2 border-slate-200 opacity-60'
              }`}>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-black text-xs">
                      3
                    </span>
                    <div>
                      <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Distribuidor</h3>
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold">Lotes / Fardos</span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={tipoVendaDistribuidor}
                      onChange={() => handleToggleTipoVenda('distribuidor')}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                <p className={`text-sm leading-relaxed font-medium min-h-[64px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Permite aplicar automaticamente o preço de distribuidor quando o carrinho atingir a quantidade mínima de itens ou valor configurado.
                </p>

                {tipoVendaDistribuidor && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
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
                          className={`w-full rounded-xl px-3 py-1.5 text-xs font-black focus:outline-none transition border ${
                            isDark
                              ? 'bg-[#08131A] border-slate-700 text-indigo-400 focus:border-indigo-500'
                              : 'bg-slate-50 border-slate-300 text-indigo-600 focus:border-indigo-500'
                          }`}
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-black dark:text-slate-300">%</span>
                      </div>
                    </div>

                    {/* OPÇÃO 1: POR VALOR TOTAL MÍNIMO */}
                    <div
                      onClick={() => {
                        setTipoMinimoDistribuidor('valor');
                        setQtdTotalMinimaAutoatacado('');
                        setQtdMinimaSkuAutoatacado('');
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        tipoMinimoDistribuidor === 'valor'
                          ? isDark
                            ? 'bg-[#08131A] border-indigo-500 shadow-2xs'
                            : 'bg-indigo-50/40 border-indigo-500 shadow-2xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-800 opacity-60'
                          : 'bg-white border-slate-200 opacity-60'
                      }`}
                    >
                      <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                        isDark ? 'text-white' : 'text-black'
                      }`}>
                        <input
                          type="radio"
                          name="tipo_minimo_distribuidor_desk"
                          checked={tipoMinimoDistribuidor === 'valor'}
                          onChange={() => {
                            setTipoMinimoDistribuidor('valor');
                            setQtdTotalMinimaAutoatacado('');
                            setQtdMinimaSkuAutoatacado('');
                          }}
                          className="text-indigo-500 focus:ring-indigo-500"
                        />
                        <span>1. Por Valor Mínimo Total (R$)</span>
                      </label>
                      <div className="relative pt-0.5">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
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

                    {/* OPÇÃO 2: POR QUANTIDADE GLOBAL DE PEÇAS */}
                    <div
                      onClick={() => {
                        setTipoMinimoDistribuidor('quantidade_total');
                        setValorMinimoAutoatacado('');
                        setQtdMinimaSkuAutoatacado('');
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        tipoMinimoDistribuidor === 'quantidade_total'
                          ? isDark
                            ? 'bg-[#08131A] border-indigo-500 shadow-2xs'
                            : 'bg-indigo-50/40 border-indigo-500 shadow-2xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-800 opacity-60'
                          : 'bg-white border-slate-200 opacity-60'
                      }`}
                    >
                      <label className={`text-xs font-black flex items-center gap-2 cursor-pointer ${
                        isDark ? 'text-white' : 'text-black'
                      }`}>
                        <input
                          type="radio"
                          name="tipo_minimo_distribuidor_desk"
                          checked={tipoMinimoDistribuidor === 'quantidade_total'}
                          onChange={() => {
                            setTipoMinimoDistribuidor('quantidade_total');
                            setValorMinimoAutoatacado('');
                            setQtdMinimaSkuAutoatacado('');
                          }}
                          className="text-indigo-500 focus:ring-indigo-500"
                        />
                        <span>2. Por Quantidade Global de Peças</span>
                      </label>
                      <div className="pt-0.5">
                        <input
                          type="number"
                          min="1"
                          disabled={tipoMinimoDistribuidor !== 'quantidade_total'}
                          placeholder="Ex: 100 peças somadas no pedido"
                          value={qtdTotalMinimaAutoatacado}
                          onChange={(e) => setQtdTotalMinimaAutoatacado(e.target.value)}
                          className={`w-full rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none transition border disabled:opacity-40 ${
                            isDark
                              ? 'bg-[#000000] border-slate-700 text-white placeholder:text-slate-500 focus:border-indigo-500'
                              : 'bg-white border-slate-300 text-black placeholder:text-slate-400 focus:border-indigo-500'
                          }`}
                        />
                      </div>
                    </div>

                    {/* OPÇÃO 3: POR MÍNIMO POR PRODUTO (LOTES FECHADOS) */}
                    <div
                      onClick={() => {
                        setTipoMinimoDistribuidor('minimo_sku');
                        setValorMinimoAutoatacado('');
                        setQtdTotalMinimaAutoatacado('');
                        if (!qtdMinimaSkuAutoatacado) setQtdMinimaSkuAutoatacado('1');
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer space-y-1.5 ${
                        tipoMinimoDistribuidor === 'minimo_sku'
                          ? isDark
                            ? 'bg-[#08131A] border-indigo-500 shadow-2xs'
                            : 'bg-indigo-50/40 border-indigo-500 shadow-2xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-800 opacity-60'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      <label className={`text-xs font-black flex items-center justify-between cursor-pointer ${
                        isDark ? 'text-white' : 'text-black'
                      }`}>
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="tipo_minimo_distribuidor_desk"
                            checked={tipoMinimoDistribuidor === 'minimo_sku'}
                            onChange={() => {
                              setTipoMinimoDistribuidor('minimo_sku');
                              setValorMinimoAutoatacado('');
                              setQtdTotalMinimaAutoatacado('');
                              if (!qtdMinimaSkuAutoatacado) setQtdMinimaSkuAutoatacado('1');
                            }}
                            className="text-indigo-500 focus:ring-indigo-500"
                          />
                          <span>3. Mínimo por Produto (Lotes fechados)</span>
                        </div>
                        <span className="text-[10px] font-bold text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded-full">
                          {tipoMinimoDistribuidor === 'minimo_sku' ? 'Ativo' : 'Inativo'}
                        </span>
                      </label>
                      <p className={`text-sm leading-relaxed font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        A quantidade mínima é definida individualmente em cada produto cadastrado.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Informações de Comportamento Dinâmico */}
            <div className={`p-4 rounded-2xl space-y-2 ${
              isDark ? 'bg-[#000000] border border-slate-800 text-slate-300' : 'bg-slate-50 border border-slate-200 text-black'
            }`}>
              <span className={`text-base font-bold flex items-center gap-1.5 ${
                isDark ? 'text-white' : 'text-black'
              }`}>
                <Info className="w-4 h-4 text-emerald-500" />
                Comportamento Dinâmico no PDV e Precificação
              </span>
              <ul className="text-sm leading-relaxed space-y-1.5 list-disc list-inside font-medium">
                <li><strong className={isDark ? 'text-white' : 'text-black'}>Apenas 1 modalidade ativa:</strong> O seletor manual de tipo de venda no cabeçalho do carrinho e os termômetros de progressão de atacado/distribuidor são automaticamente ocultados.</li>
                <li><strong className={isDark ? 'text-white' : 'text-black'}>2 ou mais modalidades ativas:</strong> O operador do PDV visualiza apenas os botões das modalidades habilitadas e os termômetros calculam o próximo nível aplicável.</li>
                <li><strong className={isDark ? 'text-white' : 'text-black'}>Regras de Precificação Unificadas:</strong> Configure percentuais de desconto e regras de ativação diretamente nos cards de Atacado e Distribuidor desta tela.</li>
              </ul>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: DADOS DA LOJA */}
        {/* ========================================================================= */}
        {subTela === 'dados-loja' && (
          <form
            autoComplete="off"
            onSubmit={(e) => e.preventDefault()}
            className={`rounded-3xl p-6 shadow-sm space-y-5 animate-in fade-in ${
              isDark
                ? 'bg-[#000000] border border-slate-700 text-white'
                : 'bg-white border-2 border-slate-300 text-black'
            }`}
          >
            <div>
              <h2 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Dados da Loja</h2>
              <p className={`text-sm mt-1 font-medium leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Nome, logo, telefone, WhatsApp e endereço</p>
            </div>

            {/* Logo */}
            <div className="flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
              {urlLogo ? (
                <div className="relative group h-24 w-auto max-w-[260px] px-5 rounded-2xl overflow-hidden border border-slate-700 bg-neutral-900 flex items-center justify-center">
                  <img src={urlLogo} alt="Logo" className="h-16 w-auto max-w-full object-contain bg-transparent border-0 p-0" />
                  <label className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-[10px] font-bold text-white cursor-pointer">
                    <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
                    Trocar Logo
                  </label>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center cursor-pointer space-y-2">
                  <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
                  <div className="w-16 h-16 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-emerald-500 dark:text-emerald-400 shadow-xs">
                    <Upload className="w-6 h-6" />
                  </div>
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Upload de sua marca</span>
                </label>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">Nome da Loja</label>
                <input
                  type="text"
                  value={nomeLoja}
                  onChange={(e) => setNomeLoja(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 font-bold focus:border-emerald-500 outline-hidden transition"
                  placeholder="Nome Fantasia da sua loja"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">WhatsApp (Principal)</label>
                  <input
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                    placeholder="5585986072144"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">Telefone/Celular (Opcional)</label>
                  <input
                    type="tel"
                    value={telefone}
                    onChange={(e) => setTelefone(e.target.value)}
                    className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                    placeholder="Telefone adicional"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">CPF ou CNPJ</label>
                  <input
                    type="text"
                    value={documento}
                    onChange={(e) => setDocumento(e.target.value)}
                    className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 font-mono focus:border-emerald-500 outline-hidden transition"
                    placeholder="00.000.000/0001-00"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">Razão Social</label>
                  <input
                    type="text"
                    value={razaoSocial}
                    onChange={(e) => setRazaoSocial(e.target.value)}
                    className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 uppercase focus:border-emerald-500 outline-hidden transition"
                    placeholder="NOME DA EMPRESA LTDA"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0 mt-1" />
                <p className="text-sm text-black dark:text-slate-300 leading-relaxed font-medium">
                  Estes dados não serão exibidos no catálogo público. O CPF ou CNPJ é utilizado para emissão fiscal e integrações de logística.
                </p>
              </div>

              {/* Endereço Relacional Completo da Loja */}
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-sm font-semibold text-black dark:text-white">CEP</label>
                    {buscandoCepLoja && (
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Consultando ViaCEP...</span>
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={9}
                    value={enderecoCep}
                    onChange={(e) => handleCepLojaChange(e.target.value)}
                    className="w-full sm:w-56 bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 font-mono focus:border-emerald-500 outline-hidden transition"
                    placeholder="00000-000"
                  />
                </div>

                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-8 md:col-span-9">
                    <label className="text-sm font-semibold text-black dark:text-white block mb-1">Logradouro / Rua</label>
                    <input
                      type="text"
                      value={enderecoLogradouro}
                      onChange={(e) => setEnderecoLogradouro(e.target.value)}
                      className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                      placeholder="Ex: Rua Bélgica"
                    />
                  </div>
                  <div className="col-span-4 md:col-span-3">
                    <label className="text-sm font-semibold text-black dark:text-white block mb-1">Número</label>
                    <input
                      type="text"
                      value={enderecoNumero}
                      onChange={(e) => setEnderecoNumero(e.target.value)}
                      className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                      placeholder="Ex: 945 ou S/N"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-white block mb-1">Complemento</label>
                    <input
                      type="text"
                      value={enderecoComplemento}
                      onChange={(e) => setEnderecoComplemento(e.target.value)}
                      className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                      placeholder="Apto, Sala, Bloco..."
                    />
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-white block mb-1">Bairro</label>
                    <input
                      type="text"
                      value={enderecoBairro}
                      onChange={(e) => setEnderecoBairro(e.target.value)}
                      className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                      placeholder="Bairro"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-12 gap-3">
                  <div className="col-span-8 sm:col-span-9">
                    <label className="text-sm font-semibold text-black dark:text-white block mb-1">Cidade</label>
                    <input
                      type="text"
                      value={enderecoCidade}
                      onChange={(e) => setEnderecoCidade(e.target.value)}
                      className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                      placeholder="Cidade"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-3">
                    <label className="text-sm font-semibold text-black dark:text-white block mb-1">UF / Estado</label>
                    <input
                      type="text"
                      maxLength={2}
                      value={enderecoEstado}
                      onChange={(e) => setEnderecoEstado(e.target.value.toUpperCase())}
                      className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-black dark:text-slate-100 uppercase focus:border-emerald-500 outline-hidden transition"
                      placeholder="CE"
                    />
                  </div>
                </div>
              </div>

              {/* SEÇÃO: SEGMENTO DO NEGÓCIO & ESPECIALIZAÇÃO DA RUBI IA */}
              <div
                data-secao-identidade="true"
                data-campo-onboarding="identidade_negocio"
                className={`pt-6 border-t border-slate-200 dark:border-slate-800 space-y-4 transition-all duration-300 ${
                  campoDestaqueOnboarding === 'identidade_negocio'
                    ? 'rounded-2xl p-4 ring-2 ring-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-500 animate-pulse" />
                      <h3 className="font-extrabold text-sm sm:text-base text-black dark:text-slate-100">
                        Segmento de Atuação & Especialização da Rubi IA
                      </h3>
                    </div>
                    <p className="text-sm text-black dark:text-slate-300 mt-1 font-medium leading-relaxed">
                      Direcione o comportamento, vocabulário e papel de vendedora da IA para o nicho da sua empresa no Catálogo Online!
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-black uppercase tracking-wider shrink-0">
                    Especialização IA
                  </span>
                </div>

                {/* Grade de Segmentos */}
                <div>
                  <label className="text-sm font-bold text-black dark:text-slate-200 block mb-2.5">
                    Selecione o Ramo do seu Negócio:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {SEGMENTOS_NEGOCIO.map((seg) => {
                      const isSelected = segmentoNegocio === seg.id;
                      return (
                        <button
                          key={seg.id}
                          type="button"
                          onClick={() => handleSelecionarSegmento(seg.id)}
                          className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between relative group ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 shadow-sm ring-1 ring-emerald-500'
                              : 'bg-slate-50 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className={`text-xl shrink-0 p-1.5 rounded-xl border ${
                              isSelected
                                ? 'bg-emerald-100 dark:bg-slate-900 border-emerald-200 dark:border-slate-800'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                            }`}>
                              {seg.icone}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <span className={`font-bold text-sm truncate ${isSelected ? 'text-emerald-950 dark:text-emerald-300' : 'text-black dark:text-slate-100'}`}>
                                  {seg.nome}
                                </span>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 ml-1" />
                                )}
                              </div>
                              <span className={`text-sm block mt-0.5 font-semibold leading-relaxed ${isSelected ? 'text-emerald-900 dark:text-slate-200' : 'text-black dark:text-slate-300'}`}>
                                {seg.papel}
                              </span>
                            </div>
                          </div>
                          <span className={`text-sm line-clamp-3 mt-2 leading-relaxed font-medium ${isSelected ? 'text-emerald-950 dark:text-slate-200' : 'text-black dark:text-slate-300'}`}>
                            {seg.descricao}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Especialidade ou Foco da Empresa */}
                <div>
                  <label className="text-sm font-bold text-black dark:text-slate-200 block mb-1.5">
                    Especialidade ou Foco Principal da Loja (Opcional):
                  </label>
                  <input
                    type="text"
                    name="loja_especialidade_nicho"
                    data-campo-foco="identidade_negocio"
                    autoComplete="off"
                    value={especialidadeNegocio}
                    onChange={(e) => setEspecialidadeNegocio(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl p-3 text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-600 focus:border-emerald-500 outline-hidden transition"
                    placeholder="Ex: Especializados em vestidos de festa femininos / Peças originais Honda e Yamaha / Pizzas artesanais..."
                  />
                  <span className="text-sm text-black dark:text-slate-300 mt-1.5 block font-medium leading-relaxed">
                    A Rubi usará essa descrição para destacar seus produtos favoritos e diferenciais exclusivos nas conversas.
                  </span>
                </div>

                {/* Tom de Voz da IA & Prévia */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-bold text-black dark:text-slate-200 block mb-1.5">
                      Estilo e Tom de Voz da Rubi:
                    </label>
                    <select
                      value={tomVozRubi}
                      onChange={(e) => setTomVozRubi(e.target.value as any)}
                      className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl p-3 text-sm text-black dark:text-slate-200 font-medium cursor-pointer focus:border-emerald-500 outline-hidden"
                    >
                      <option value="consultivo">🤝 Consultivo & Atencioso (Recomendado)</option>
                      <option value="tecnico">🔧 Técnico & Especialista (Foco em compatibilidade e precisão)</option>
                      <option value="amigavel">✨ Amigável & Descontraído (Linguagem leve e calorosa)</option>
                      <option value="formal">👔 Formal & Elegante (Atendimento requintado e polido)</option>
                    </select>
                  </div>

                  {/* Prévia da Abordagem */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800/80 flex flex-col justify-center">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Exemplo de Saudação da Rubi
                    </span>
                    <p className="text-sm text-black dark:text-slate-200 font-medium italic mt-1 leading-relaxed">
                      "{SEGMENTOS_NEGOCIO.find(s => s.id === segmentoNegocio)?.exemploFala || SEGMENTOS_NEGOCIO[0].exemploFala}"
                    </p>
                  </div>
                </div>

                {/* Chave de API Google Gemini (Obrigatório) */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
                    <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>Chave de API do Google Gemini (Obrigatório)</span>
                      <span className="text-rose-500 font-black">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setModalComoObterGeminiApiKeyAberto(true)}
                      className="inline-flex items-center gap-1.5 text-sm text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 font-bold transition hover:underline cursor-pointer self-start sm:self-auto"
                    >
                      <HelpCircle className="w-4 h-4" />
                      <span>[ Como obter a chave ]</span>
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={mostrarGeminiKey ? 'text' : 'password'}
                        name="loja_gemini_api_key"
                        data-campo-onboarding="gemini_api_key"
                        autoComplete="new-password"
                        value={geminiApiKey}
                        onChange={(e) => {
                          setGeminiApiKey(e.target.value);
                          if (resultadoTesteGemini) setResultadoTesteGemini(null);
                        }}
                        placeholder="AIzaSy..."
                        required
                        className={`w-full rounded-xl p-3 ${copiadoGeminiKey ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-600 focus:border-emerald-500 outline-hidden transition font-mono border ${
                          campoDestaqueOnboarding === 'gemini_api_key'
                            ? 'ring-2 ring-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30 border-emerald-400'
                            : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800'
                        }`}
                      />
                      <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleCopiarGeminiKey}
                          disabled={!geminiApiKey.trim()}
                          className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Copiar chave Gemini"
                        >
                          {copiadoGeminiKey ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-500" />
                              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Copiado!</span>
                            </>
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMostrarGeminiKey((prev) => !prev)}
                          className="text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 p-1 cursor-pointer"
                          title={mostrarGeminiKey ? 'Ocultar chave' : 'Exibir chave'}
                        >
                          {mostrarGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestarGeminiKey}
                      disabled={testandoGeminiKey || !geminiApiKey.trim()}
                      className="px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-black dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {testandoGeminiKey ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                          <span>Testando...</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Testar Chave</span>
                        </>
                      )}
                    </button>
                  </div>

                  {resultadoTesteGemini && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2 ${
                        resultadoTesteGemini.sucesso
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {resultadoTesteGemini.sucesso ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span>{resultadoTesteGemini.mensagem}</span>
                    </div>
                  )}
                  <p className="text-sm text-black dark:text-slate-300 mt-1.5 leading-relaxed font-medium">
                    Credencial oficial e obrigatória do <strong>Google AI Studio</strong>. Ponto único e exclusivo de configuração utilizado de forma transparente por todas as inteligências da Rubi (Rubi IA, Vendedora IA no Catálogo Online, Reconhecimento Multimodal de Produtos e Atendimento no WhatsApp).
                  </p>
                </div>

                {/* Chave de API Serper.dev (Busca de Fotos e Radar de Preços por Loja) */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
                    <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                      <Key className="w-4 h-4 text-emerald-500" />
                      <span>Serper.dev API Key (Busca de Fotos e Radar de Preços)</span>
                    </label>
                    <a
                      href="https://serper.dev/api-key"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 font-bold transition hover:underline cursor-pointer self-start sm:self-auto"
                    >
                      <span>Criar conta gratuita no Serper.dev (2.500 consultas grátis)</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={mostrarSerperKey ? 'text' : 'password'}
                        name="loja_serper_api_key"
                        data-campo-onboarding="serper_api_key"
                        autoComplete="new-password"
                        value={serpApiKey}
                        onChange={(e) => {
                          setSerpApiKey(e.target.value);
                          if (resultadoTesteSerpApi) setResultadoTesteSerpApi(null);
                        }}
                        placeholder="Cole a sua chave API do Serper.dev..."
                        className={`w-full rounded-xl p-3 pr-10 text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-600 focus:border-emerald-500 outline-hidden transition font-mono border ${
                          campoDestaqueOnboarding === 'serper_api_key'
                            ? 'ring-2 ring-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30 border-emerald-400'
                            : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-800'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarSerperKey(!mostrarSerperKey)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-slate-200 cursor-pointer"
                        title={mostrarSerperKey ? 'Ocultar chave' : 'Exibir chave'}
                      >
                        {mostrarSerperKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestarSerperKey}
                      disabled={testandoSerpApi || !serpApiKey.trim()}
                      className="px-3.5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-black dark:text-slate-100 font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {testandoSerpApi ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                          <span>Testando...</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Testar Chave</span>
                        </>
                      )}
                    </button>
                  </div>

                  {resultadoTesteSerpApi && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-sm font-semibold flex items-center gap-2 ${
                        resultadoTesteSerpApi.sucesso
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {resultadoTesteSerpApi.sucesso ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span>{resultadoTesteSerpApi.mensagem}</span>
                    </div>
                  )}

                  <p className="text-sm text-black dark:text-slate-300 mt-2 leading-relaxed font-medium">
                    Chave individual da sua loja no <strong>Serper.dev</strong> utilizada exclusivamente para buscar fotografias de produtos na internet e pesquisar concorrentes no Radar de Preços. Cadastre-se grátis em{' '}
                    <a
                      href="https://serper.dev/api-key"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 font-bold underline"
                    >
                      https://serper.dev/api-key
                    </a>{' '}
                    e ganhe <strong>2.500 consultas gratuitas</strong>.
                  </p>
                </div>
              </div>
            </div>
          </form>
        )}


        {/* ========================================================================= */}
        {/* SUB-TELA: MEU RECIBO */}
        {/* ========================================================================= */}
        {subTela === 'recibo' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-5 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className={`font-black text-base sm:text-lg ${isDark ? 'text-white' : 'text-black'}`}>Meu Recibo</h2>
                <p className={`text-sm font-medium mt-0.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Cabeçalho, rodapé e formato de impressão</p>
              </div>
              <button
                type="button"
                onClick={() => setModalPreviewRecibo(true)}
                className="hubi-btn-cta px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 border border-emerald-500 text-white font-black text-xs flex items-center gap-1.5 transition cursor-pointer shadow-md active:scale-95"
              >
                <Receipt className="w-4 h-4" />
                <span>Ver meu recibo</span>
              </button>
            </div>

            <div className="space-y-4">
              {/* Adicionar dados do cliente */}
              <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="font-bold text-sm text-black dark:text-slate-100 block">Adicionar dados do cliente</span>
                  <span className="text-sm text-black dark:text-slate-300 font-medium leading-relaxed">Nome, Endereço e Telefone no corpo do recibo</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reciboAdicionarCliente}
                    onChange={(e) => setReciboAdicionarCliente(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* Cabeçalho */}
              <div>
                <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">Texto do cabeçalho (opcional)</label>
                <textarea
                  rows={2}
                  value={reciboCabecalho}
                  onChange={(e) => setReciboCabecalho(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                  placeholder="Ex: Sejam muito bem-vindos à nossa loja!"
                />
              </div>

              {/* Rodapé */}
              <div>
                <label className="text-sm font-semibold text-slate-900 dark:text-white block mb-1">Texto do rodapé (opcional)</label>
                <textarea
                  rows={2}
                  value={reciboRodape}
                  onChange={(e) => setReciboRodape(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                  placeholder="Ex: Trocas em até 7 dias com esta via. Volte sempre!"
                />
              </div>

              {/* Impressora Padrão */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 block">Formato de Impressão Padrão</span>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'termica_80mm', label: 'Térmica 80mm' },
                    { id: 'termica_58mm', label: 'Térmica 58mm' },
                    { id: 'a4', label: 'Folha A4' }
                  ].map((imp) => (
                    <button
                      key={imp.id}
                      type="button"
                      onClick={() => setTipoImpressaoPadrao(imp.id as any)}
                      className={`p-3 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                        tipoImpressaoPadrao === imp.id
                          ? 'bg-emerald-200 hover:bg-emerald-300 border border-emerald-300/60 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:border-emerald-500 text-slate-900 dark:text-white shadow-sm'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-300 hover:text-black dark:hover:text-white'
                      }`}
                    >
                      {imp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: OPÇÕES DE PAGAMENTO & GATEWAYS */}
        {/* ========================================================================= */}
        {subTela === 'pagamentos' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base sm:text-lg ${isDark ? 'text-white' : 'text-black'}`}>Opções de Pagamento</h2>
              <p className={`text-sm font-medium mt-0.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Mercado Pago, PagBank, Asaas, Pix e Maquininhas</p>
            </div>

            {/* INTEGRAÇÕES DIGITAIS (AUTOMÁTICAS) */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-300 uppercase tracking-wider block">
                INTEGRAÇÃO DE PAGAMENTO DIGITAL
              </span>

              {/* SELETOR PRINCIPAL DO PROVEDOR COM SETA > */}
              <div
                onClick={() => setModalProvedor(true)}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 flex items-center justify-between cursor-pointer transition group shadow-xs"
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-xs transition ${
                      provedorDigital === 'mercado_pago'
                        ? 'bg-sky-50 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400'
                        : provedorDigital === 'pagseguro'
                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                        : provedorDigital === 'asaas'
                        ? 'bg-purple-50 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400'
                        : provedorDigital === 'stripe'
                        ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400'
                        : provedorDigital === 'picpay'
                        ? 'bg-teal-50 dark:bg-teal-500/20 text-teal-600 dark:text-teal-400'
                        : provedorDigital === 'google_pay'
                        ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400'
                        : 'bg-slate-100 dark:bg-slate-900 text-slate-400'
                    }`}
                  >
                    {provedorDigital === 'mercado_pago' && 'MP'}
                    {provedorDigital === 'pagseguro' && 'PAG'}
                    {provedorDigital === 'asaas' && 'AS'}
                    {provedorDigital === 'stripe' && 'ST'}
                    {provedorDigital === 'picpay' && 'PIC'}
                    {provedorDigital === 'google_pay' && 'GP'}
                    {provedorDigital === 'nenhum' && <Lock className="w-5 h-5" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900 dark:text-slate-100">Provedor Selecionado</span>
                      {provedorDigital !== 'nenhum' ? (
                        <span className="bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-full">
                          ATIVO
                        </span>
                      ) : (
                        <span className="bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-bold px-2 py-0.5 rounded-full">
                          DESATIVADO
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-extrabold block mt-0.5 text-emerald-600 dark:text-emerald-400">
                      {provedorDigital === 'mercado_pago' && 'Mercado Pago'}
                      {provedorDigital === 'pagseguro' && 'PagBank (PagSeguro)'}
                      {provedorDigital === 'asaas' && 'Asaas'}
                      {provedorDigital === 'stripe' && 'Stripe'}
                      {provedorDigital === 'picpay' && 'PicPay E-commerce'}
                      {provedorDigital === 'google_pay' && 'Google Pay & Carteiras'}
                      {provedorDigital === 'nenhum' && 'Nenhum selecionado (Toque para escolher)'}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition" />
              </div>

              {/* CAMPOS CONTEXTUAIS CONFORME O PROVEDOR SELECIONADO */}
              {provedorDigital === 'mercado_pago' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-sky-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-sm text-sky-600 dark:text-sky-400">Credenciais Mercado Pago</span>
                    <button
                      type="button"
                      onClick={() => setProvedorDigital('nenhum')}
                      className="text-[11px] text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Desativar
                    </button>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">
                      Access Token
                    </label>
                    <div className="relative">
                      <input
                        type={credenciaisPagamentoVisiveis['mp_access_token'] ? 'text' : 'password'}
                        value={mpAccessToken}
                        onChange={(e) => setMpAccessToken(e.target.value)}
                        placeholder="APP_USR-xxxxxxxxxxxxxxxxxxxxxxxx"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'mp_access_token' ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('mp_access_token', mpAccessToken, 'Access Token do Mercado Pago', true)}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Public Key</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={mpPublicKey}
                        onChange={(e) => setMpPublicKey(e.target.value)}
                        placeholder="APP_USR-xxxxxxxx"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'mp_public_key' ? 'pr-28' : 'pr-11'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('mp_public_key', mpPublicKey, 'Public Key do Mercado Pago', false)}
                    </div>
                  </div>
                </div>
              )}

              {provedorDigital === 'pagseguro' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-emerald-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400">Credenciais PagBank (PagSeguro)</span>
                    <button
                      type="button"
                      onClick={() => setProvedorDigital('nenhum')}
                      className="text-[11px] text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Desativar
                    </button>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">E-mail da Conta PagBank</label>
                    <div className="relative">
                      <input
                        type="email"
                        value={pagseguroEmail}
                        onChange={(e) => setPagseguroEmail(e.target.value)}
                        placeholder="seu-email@pagseguro.com.br"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'pagbank_email' ? 'pr-28' : 'pr-11'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('pagbank_email', pagseguroEmail, 'E-mail da Conta PagBank', false)}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Token de Integração</label>
                    <div className="relative">
                      <input
                        type={credenciaisPagamentoVisiveis['pagbank_token'] ? 'text' : 'password'}
                        value={pagseguroToken}
                        onChange={(e) => setPagseguroToken(e.target.value)}
                        placeholder="Token gerado no painel PagBank"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'pagbank_token' ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('pagbank_token', pagseguroToken, 'Token do PagBank', true)}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Chave Pública (Public Key)</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={pagseguroPublicKey}
                        onChange={(e) => setPagseguroPublicKey(e.target.value)}
                        placeholder="Public Key PagBank"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'pagbank_public_key' ? 'pr-28' : 'pr-11'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('pagbank_public_key', pagseguroPublicKey, 'Chave Pública do PagBank', false)}
                    </div>
                  </div>
                </div>
              )}

              {provedorDigital === 'asaas' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-purple-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-sm text-purple-600 dark:text-purple-400">Credenciais Asaas</span>
                    <button
                      type="button"
                      onClick={() => setProvedorDigital('nenhum')}
                      className="text-[11px] text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Desativar
                    </button>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">API Key ($aact_...)</label>
                    <div className="relative">
                      <input
                        type={credenciaisPagamentoVisiveis['asaas_api_key'] ? 'text' : 'password'}
                        value={asaasApiKey}
                        onChange={(e) => setAsaasApiKey(e.target.value)}
                        placeholder="$aact_YTU5YTE0M2M6N2Z..."
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'asaas_api_key' ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('asaas_api_key', asaasApiKey, 'API Key do Asaas', true)}
                    </div>
                  </div>
                </div>
              )}

              {provedorDigital === 'stripe' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-indigo-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-sm text-indigo-600 dark:text-indigo-400">Credenciais Stripe</span>
                    <button
                      type="button"
                      onClick={() => setProvedorDigital('nenhum')}
                      className="text-[11px] text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Desativar
                    </button>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Publishable Key (pk_live_...)</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={stripePublishableKey}
                        onChange={(e) => setStripePublishableKey(e.target.value)}
                        placeholder="pk_live_..."
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'stripe_publishable_key' ? 'pr-28' : 'pr-11'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('stripe_publishable_key', stripePublishableKey, 'Publishable Key da Stripe', false)}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Secret Key (sk_live_...)</label>
                    <div className="relative">
                      <input
                        type={credenciaisPagamentoVisiveis['stripe_secret_key'] ? 'text' : 'password'}
                        value={stripeSecretKey}
                        onChange={(e) => setStripeSecretKey(e.target.value)}
                        placeholder="sk_live_..."
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'stripe_secret_key' ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('stripe_secret_key', stripeSecretKey, 'Secret Key da Stripe', true)}
                    </div>
                  </div>
                </div>
              )}

              {provedorDigital === 'picpay' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-teal-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-sm text-teal-600 dark:text-teal-400">Credenciais PicPay E-commerce</span>
                    <button
                      type="button"
                      onClick={() => setProvedorDigital('nenhum')}
                      className="text-[11px] text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Desativar
                    </button>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">PicPay Token</label>
                    <div className="relative">
                      <input
                        type={credenciaisPagamentoVisiveis['picpay_token'] ? 'text' : 'password'}
                        value={picpayToken}
                        onChange={(e) => setPicpayToken(e.target.value)}
                        placeholder="Token PicPay E-commerce"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'picpay_token' ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('picpay_token', picpayToken, 'PicPay Token', true)}
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Seller Token</label>
                    <div className="relative">
                      <input
                        type={credenciaisPagamentoVisiveis['picpay_seller_token'] ? 'text' : 'password'}
                        value={picpaySellerToken}
                        onChange={(e) => setPicpaySellerToken(e.target.value)}
                        placeholder="Seller Token PicPay"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'picpay_seller_token' ? 'pr-36' : 'pr-20'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('picpay_seller_token', picpaySellerToken, 'Seller Token do PicPay', true)}
                    </div>
                  </div>
                </div>
              )}

              {provedorDigital === 'google_pay' && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-amber-500/30 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-bold text-sm text-amber-600 dark:text-amber-400">Google Pay & Carteiras Digitais</span>
                    <button
                      type="button"
                      onClick={() => setProvedorDigital('nenhum')}
                      className="text-[11px] text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                    >
                      Desativar
                    </button>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Google Merchant ID</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={googlePayMerchantId}
                        onChange={(e) => setGooglePayMerchantId(e.target.value)}
                        placeholder="BCR2DN6TZ6XXXXXX"
                        className={`w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 ${credencialPagamentoCopiada === 'google_pay_merchant_id' ? 'pr-28' : 'pr-11'} text-sm text-black dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono focus:border-emerald-500 outline-hidden transition`}
                      />
                      {renderAcoesCredencialPagamento('google_pay_merchant_id', googlePayMerchantId, 'Google Merchant ID', false)}
                    </div>
                  </div>
                </div>
              )}

              {/* Botão de Atalho para Prazos e Taxas */}
              <div
                onClick={() => setSubTela('prazos-taxas')}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 flex items-center justify-between cursor-pointer transition shadow-xs"
              >
                <div>
                  <span className="font-bold text-sm text-black dark:text-slate-200 block">Prazos e taxas das Maquininhas</span>
                  <span className="text-sm text-black dark:text-slate-300 font-medium leading-relaxed">Configure os prazos de recebimento para previsão no financeiro</span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </div>

            {/* OPÇÕES DE PAGAMENTO PRESENCIAIS / MANUAIS */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-300 uppercase tracking-wider block">
                OPÇÕES DE PAGAMENTO (CATÁLOGO E PDV)
              </span>

              {/* TOGGLE ACEITAR PAGAMENTO NA ENTREGA */}
              <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between gap-4 shadow-xs">
                <div className="flex items-center gap-3">
                  <Truck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-white block">Aceitar pagamento na entrega</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">
                      Controla se Dinheiro, Cartão de Débito e Cartão de Crédito na maquininha aparecem para entregas no Catálogo Online. Quando desligado, pedidos de entrega aceitam apenas Pix, Mercado Pago ou Caderneta.
                    </span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={aceitaPagamentoNaEntrega}
                    onChange={(e) => setAceitaPagamentoNaEntrega(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* PIX */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Zap className="w-5 h-5 text-emerald-500" />
                    <div>
                      <span className="font-bold text-base text-slate-900 dark:text-white block">Pix Manual / Chave</span>
                      <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Chave Pix para transferências diretas</span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pixAtivo}
                      onChange={(e) => setPixAtivo(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>
                {pixAtivo && (
                  <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <input
                      type="text"
                      value={pixChave}
                      onChange={(e) => setPixChave(e.target.value)}
                      placeholder="Sua chave Pix (CPF, CNPJ, E-mail ou Telefone)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition font-medium"
                    />
                    <input
                      type="text"
                      value={pixOrientacoes}
                      onChange={(e) => setPixOrientacoes(e.target.value)}
                      placeholder="Orientações adicionais (ex: Enviar comprovante no WhatsApp)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition font-medium"
                    />
                  </div>
                )}
              </div>

              {/* DINHEIRO */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <DollarSign className="w-5 h-5 text-emerald-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-white block">Dinheiro</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">
                      {aceitaPagamentoNaEntrega ? 'Pagamento em espécie na entrega ou balcão' : 'No balcão (retirada/PDV)'}
                    </span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dinheiroAtivo}
                    onChange={(e) => setDinheiroAtivo(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* CARTÃO DE DÉBITO */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <CreditCard className="w-5 h-5 text-indigo-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-white block">Cartão de Débito</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">
                      {aceitaPagamentoNaEntrega ? 'Maquininha de cartão no local da entrega ou balcão' : 'No balcão (retirada/PDV)'}
                    </span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={debitoAtivo}
                    onChange={(e) => setDebitoAtivo(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* CARTÃO DE CRÉDITO */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <CreditCard className="w-5 h-5 text-amber-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-white block">Cartão de Crédito</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">
                      {aceitaPagamentoNaEntrega ? 'Parcelamento ou à vista na maquininha (na entrega ou balcão)' : 'No balcão (retirada/PDV)'}
                    </span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={creditoAtivo}
                    onChange={(e) => setCreditoAtivo(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* FIADO */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <Clock className="w-5 h-5 text-rose-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-white block">Fiado / Venda a Prazo</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Controle de saldo pendente por cliente com limite</span>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={permitirFiado}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setPermitirFiado(checked);
                      if (checked) setCadernetaAtiva(false);
                      marcarInteracaoFisica();
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {/* CADERNETA DE MERCADINHO */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-amber-500" />
                    <div>
                      <span className="font-bold text-base text-slate-900 dark:text-white block">Caderneta de Mercadinho</span>
                      <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Conta corrente contínua com ciclo de acerto mensal por cliente</span>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cadernetaAtiva}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setCadernetaAtiva(checked);
                        if (checked) setPermitirFiado(false);
                        marcarInteracaoFisica();
                      }}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>

                {cadernetaAtiva && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-slate-100 block">
                          Frequência Padrão de Fechamento da Caderneta:
                        </span>
                        <span className="text-sm leading-relaxed text-black dark:text-slate-300">
                          Sugerido automaticamente ao cadastrar novos clientes na caderneta
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 shrink-0">
                        {([
                          { id: 'semanal', label: 'Semanal' },
                          { id: 'quinzenal', label: 'Quinzenal' },
                          { id: 'mensal', label: 'Mensal' }
                        ] as const).map((opc) => (
                          <button
                            key={opc.id}
                            type="button"
                            onClick={() => {
                              setCicloPadraoCaderneta(opc.id);
                              if (opc.id === 'quinzenal') {
                                setDiaVencimento2PadraoCaderneta(
                                  sugerirSegundoDiaQuinzenal(diaVencimentoPadraoCaderneta)
                                );
                              }
                              marcarInteracaoFisica();
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              cicloPadraoCaderneta === opc.id
                                ? 'bg-emerald-300 border-emerald-400 text-black'
                                : isDark
                                ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                : 'bg-white border-slate-300 text-slate-900 hover:bg-slate-100'
                            }`}
                          >
                            {opc.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {cicloPadraoCaderneta === 'semanal' && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          Dia da Semana do Acerto:
                        </span>
                        <select
                          value={diaSemanaPadraoCaderneta}
                          onChange={(e) => {
                            setDiaSemanaPadraoCaderneta(Number(e.target.value));
                            marcarInteracaoFisica();
                          }}
                          className={`border rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer ${
                            isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        >
                          {DIAS_SEMANA_CADERNETA.map((d) => (
                            <option key={d.valor} value={d.valor}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {cicloPadraoCaderneta === 'quinzenal' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            1º Dia do Mês:
                          </span>
                          <select
                            value={diaVencimentoPadraoCaderneta}
                            onChange={(e) => {
                              const novoDia = Number(e.target.value);
                              setDiaVencimentoPadraoCaderneta(novoDia);
                              setDiaVencimento2PadraoCaderneta(
                                sugerirSegundoDiaQuinzenal(novoDia)
                              );
                              marcarInteracaoFisica();
                            }}
                            className={`border rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer ${
                              isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          >
                            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                              <option key={d} value={d}>
                                Todo dia {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            2º Dia do Mês:
                          </span>
                          <select
                            value={diaVencimento2PadraoCaderneta}
                            onChange={(e) => {
                              setDiaVencimento2PadraoCaderneta(Number(e.target.value));
                              marcarInteracaoFisica();
                            }}
                            className={`border rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer ${
                              isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          >
                            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                              <option key={d} value={d}>
                                Todo dia {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {cicloPadraoCaderneta === 'mensal' && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          Dia Fixo de Fechamento/Acerto:
                        </span>
                        <select
                          value={diaVencimentoPadraoCaderneta}
                          onChange={(e) => {
                            setDiaVencimentoPadraoCaderneta(Number(e.target.value));
                            marcarInteracaoFisica();
                          }}
                          className={`border rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none cursor-pointer ${
                            isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        >
                          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                            <option key={d} value={d}>
                              Todo dia {d} do mês
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: PRAZOS E TAXAS (MAQUININHAS) */}
        {/* ========================================================================= */}
        {subTela === 'prazos-taxas' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Prazos e taxas das Maquininhas</h2>
              <p className={`text-sm mt-0.5 font-medium leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Prazos de recebimento e taxas para previsão no financeiro</p>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl text-sm text-black dark:text-slate-300 font-medium leading-relaxed flex items-start gap-3">
              <Info className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              <p>
                Configure os prazos e taxas da sua maquininha para calcular os valores líquidos exatos e acompanhar a previsão de entradas no módulo financeiro.
              </p>
            </div>

            {/* Crédito */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-black dark:text-slate-100">Cartões de crédito</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={maqCreditoAtivo}
                    onChange={(e) => setMaqCreditoAtivo(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {maqCreditoAtivo && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Prazo de Recebimento</label>
                    <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm">
                      <input
                        type="number"
                        value={maqCreditoDias}
                        onChange={(e) => setMaqCreditoDias(Number(e.target.value))}
                        className="bg-transparent text-black dark:text-slate-100 font-bold outline-none w-16"
                      />
                      <span className="text-black dark:text-slate-300 text-sm font-medium">dias corridos</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Taxa da Maquininha (%)</label>
                    <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm">
                      <input
                        type="number"
                        step="0.01"
                        value={maqCreditoTaxa}
                        onChange={(e) => setMaqCreditoTaxa(Number(e.target.value))}
                        className="bg-transparent text-black dark:text-slate-100 font-bold outline-none w-16"
                      />
                      <span className="text-black dark:text-slate-300 text-sm font-medium">%</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Débito */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-black dark:text-slate-100">Cartões de débito</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={maqDebitoAtivo}
                    onChange={(e) => setMaqDebitoAtivo(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {maqDebitoAtivo && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Prazo de Recebimento</label>
                    <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm">
                      <input
                        type="number"
                        value={maqDebitoDias}
                        onChange={(e) => setMaqDebitoDias(Number(e.target.value))}
                        className="bg-transparent text-black dark:text-slate-100 font-bold outline-none w-16"
                      />
                      <span className="text-black dark:text-slate-300 text-sm font-medium">dias corridos</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-sm font-semibold text-black dark:text-slate-200 block mb-1">Taxa da Maquininha (%)</label>
                    <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-sm">
                      <input
                        type="number"
                        step="0.01"
                        value={maqDebitoTaxa}
                        onChange={(e) => setMaqDebitoTaxa(Number(e.target.value))}
                        className="bg-transparent text-black dark:text-slate-100 font-bold outline-none w-16"
                      />
                      <span className="text-black dark:text-slate-300 text-sm font-medium">%</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: PEDIDOS E VENDAS (TAXAS & STATUS) */}
        {/* ========================================================================= */}
        {subTela === 'pedidos-vendas' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base sm:text-lg ${isDark ? 'text-white' : 'text-black'}`}>Pedidos e Vendas</h2>
              <p className={`text-sm font-medium mt-0.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Status de pedidos e taxas de venda adicionais</p>
            </div>

            {/* Atalho para Status de Pedidos */}
            <div
              onClick={() => setSubTela('status-pedidos')}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 flex items-center justify-between cursor-pointer transition shadow-xs"
            >
              <div>
                <span className="font-bold text-sm text-black dark:text-slate-200 block">Status de Pedidos</span>
                <span className="text-sm text-black dark:text-slate-300 font-medium leading-relaxed">Ative ou crie novas etapas do fluxo operacional</span>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400" />
            </div>

            {/* EXIGIR PESAGEM PRÉVIA PARA PRODUTOS EM KG */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs">
              <div className="flex items-center justify-between gap-4">
                <div className="pr-2">
                  <span className="font-bold text-sm text-black dark:text-slate-100 block">
                    Exigir pesagem prévia para itens vendidos por quilo
                  </span>
                  <span className="text-sm text-black dark:text-slate-300 font-medium leading-relaxed block mt-0.5">
                    Quando ativado, pedidos no catálogo com produtos vendidos por quilo (kg) terão o pagamento bloqueado inicialmente e só serão liberados após o lojista informar o peso real aferido na balança. Quando desativado, o pagamento é liberado imediatamente com o valor estimado.
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={exigirPesagemPreviaPagamento}
                    onChange={(e) => setExigirPesagemPreviaPagamento(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>
            </div>

            {/* TAXA DE VENDA PDV */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-sm text-black dark:text-slate-100 block">Usar taxa de vendas no PDV</span>
                  <span className="text-sm text-black dark:text-slate-300 font-medium leading-relaxed">Taxa de serviço ou acréscimo automático</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={usarTaxaVenda}
                    onChange={(e) => setUsarTaxaVenda(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              {usarTaxaVenda && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-sm font-bold text-black dark:text-slate-200 block mb-1">Nome da Taxa</label>
                      <input
                        type="text"
                        value={nomeTaxaVenda}
                        onChange={(e) => setNomeTaxaVenda(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                        placeholder="Ex: Taxa de Serviço"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-bold text-black dark:text-slate-200 block mb-1">Valor da Taxa</label>
                      <input
                        type="number"
                        value={valorTaxaVenda}
                        onChange={(e) => setValorTaxaVenda(Number(e.target.value))}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <span className="text-sm text-black dark:text-slate-200 font-semibold">Taxa opcional (removível no PDV)</span>
                    <input
                      type="checkbox"
                      checked={taxaVendaOpcional}
                      onChange={(e) => setTaxaVendaOpcional(e.target.checked)}
                      className="rounded text-emerald-500 focus:ring-emerald-500 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 w-4 h-4"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: STATUS DE PEDIDOS */}
        {/* ========================================================================= */}
        {subTela === 'status-pedidos' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-5 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base sm:text-lg ${isDark ? 'text-white' : 'text-black'}`}>Status de Pedidos</h2>
              <p className={`text-sm font-medium mt-0.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Ative ou crie novas etapas do fluxo operacional</p>
            </div>

            <div className="space-y-3">
              {/* Status Fixos Obrigatórios (Badge PADRÃO, sempre ativos, sem switch) */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <Clock className="w-5 h-5 text-amber-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-slate-100 block">Pendente</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Pedido recém-criado que aguarda confirmação comercial</span>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  PADRÃO
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-slate-100 block">Confirmado</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Pedido aceito e validado pela loja</span>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  PADRÃO
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <X className="w-5 h-5 text-rose-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-slate-100 block">Cancelado</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Interrupção do fluxo com cancelamento operacional</span>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  PADRÃO
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-teal-500" />
                  <div>
                    <span className="font-bold text-base text-slate-900 dark:text-slate-100 block">Concluído</span>
                    <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Pedido finalizado, pago e entregue</span>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  PADRÃO
                </span>
              </div>

              {/* Status Operacionais Opcionais (Toggle Switches individuais) */}
              <div className="pt-2">
                <span className="text-sm font-bold text-black dark:text-slate-200 uppercase tracking-wider block mb-2">
                  Status Operacionais Opcionais
                </span>
              </div>

              {[
                {
                  id: 'em_separacao',
                  titulo: 'Em separação',
                  descricao: 'Separação de itens no estoque',
                  dotClass: 'bg-rose-500',
                  ativo: statusEmSeparacao,
                  setAtivo: setStatusEmSeparacao
                },
                {
                  id: 'em_expedicao',
                  titulo: 'Em expedição',
                  descricao: 'Conferência interna e embalagem',
                  dotClass: 'bg-amber-500',
                  ativo: statusEmExpedicao,
                  setAtivo: setStatusEmExpedicao
                },
                {
                  id: 'aguardando_envio',
                  titulo: 'Aguardando envio',
                  descricao: 'Etapa intermediária de coleta/espera',
                  dotClass: 'bg-yellow-400',
                  ativo: statusAguardandoEnvio,
                  setAtivo: setStatusAguardandoEnvio
                },
                {
                  id: 'enviado',
                  titulo: 'Enviado',
                  descricao: 'Mercadoria despachada em trânsito com transportadora, Correios ou motoboy',
                  dotClass: 'bg-blue-500',
                  ativo: statusEnviado,
                  setAtivo: setStatusEnviado
                },
                {
                  id: 'entregue',
                  titulo: 'Entregue',
                  descricao: 'Mercadoria entregue ao cliente final',
                  dotClass: 'bg-teal-500',
                  ativo: statusEntregue,
                  setAtivo: setStatusEntregue
                },
                {
                  id: 'pronto_para_retirar',
                  titulo: 'Pronto para retirar',
                  descricao: 'Pacote disponível no balcão da loja física para retirada presencial',
                  dotClass: 'bg-sky-400',
                  ativo: statusProntoRetirar,
                  setAtivo: setStatusProntoRetirar
                }
              ].map((item) => {
                const alternarStatus = () => {
                  item.setAtivo(!item.ativo);
                  marcarInteracaoFisica();
                };

                return (
                  <div
                    key={item.id}
                    onClick={alternarStatus}
                    className={`p-4 rounded-2xl border flex items-center justify-between gap-4 shadow-xs cursor-pointer transition-colors duration-200 select-none ${
                      item.ativo
                        ? 'border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/30 dark:bg-emerald-950/10'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-3 h-3 rounded-full ${item.dotClass} shrink-0`} />
                      <div className="min-w-0">
                        <span className="font-bold text-base text-black dark:text-slate-100 block">{item.titulo}</span>
                        <span className="text-sm text-black dark:text-slate-300 font-medium">{item.descricao}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-sm font-semibold transition-colors ${
                          item.ativo
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-black dark:text-slate-300'
                        }`}
                      >
                        {item.ativo ? 'Ativo' : 'Desativado'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.ativo}
                        aria-label={`${item.titulo}: ${item.ativo ? 'Ativo' : 'Desativado'}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          alternarStatus();
                        }}
                        className={`relative inline-flex h-6 w-[42px] shrink-0 items-center rounded-full transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 ${
                          item.ativo
                            ? 'bg-emerald-500 dark:bg-emerald-600'
                            : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white manter-branco shadow-sm ring-0 transition-transform duration-200 ease-in-out ${
                            item.ativo ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: EXPORTAR RELATÓRIOS */}
        {/* ========================================================================= */}
        {subTela === 'exportar' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Exportar Relatórios</h2>
              <p className={`text-sm font-medium mt-0.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Download CSV de vendas, produtos e clientes</p>
            </div>

            {/* Período */}
            <div className="space-y-2">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-500" />
                <span>Informe o período</span>
              </span>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-bold text-black dark:text-slate-200 block mb-1">Data Inicial</label>
                  <input
                    type="date"
                    value={dataInicioExport}
                    onChange={(e) => setDataInicioExport(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold text-black dark:text-slate-200 block mb-1">Data Final</label>
                  <input
                    type="date"
                    value={dataFimExport}
                    onChange={(e) => setDataFimExport(e.target.value)}
                    className="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-3 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-500 outline-hidden transition"
                  />
                </div>
              </div>
            </div>

            {/* Seleção de Relatórios */}
            <div className="space-y-3">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 block">Quais relatórios deseja exportar?</span>
              <div className="grid grid-cols-3 gap-3">
                <label className="flex items-center gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-xs">
                  <input
                    type="checkbox"
                    checked={exportarVendas}
                    onChange={(e) => setExportarVendas(e.target.checked)}
                    className="rounded text-emerald-500"
                  />
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">Vendas</span>
                </label>
                <label className="flex items-center gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-xs">
                  <input
                    type="checkbox"
                    checked={exportarProdutos}
                    onChange={(e) => setExportarProdutos(e.target.checked)}
                    className="rounded text-emerald-500"
                  />
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">Produtos</span>
                </label>
                <label className="flex items-center gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-xs">
                  <input
                    type="checkbox"
                    checked={exportarClientes}
                    onChange={(e) => setExportarClientes(e.target.checked)}
                    className="rounded text-emerald-500"
                  />
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200">Clientes</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportarRelatorios}
              disabled={salvando || (!exportarVendas && !exportarProdutos && !exportarClientes)}
              className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-40 ${
                isDark
                  ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'
              }`}
            >
              <Download className="w-5 h-5" />
              <span>{salvando ? 'Gerando arquivo...' : 'Exportar Arquivos (CSV / Excel)'}</span>
            </button>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: IMPORTAR E EXPORTAR DADOS (CLIENTES, PRODUTOS E PEDIDOS) */}
        {/* ========================================================================= */}
        {(subTela === 'importar-exportar' || subTela === 'importar-exportar-produtos') && (
          <CentralImportarExportar onVoltar={() => setSubTela('menu')} />
        )}

        {/* ========================================================================= */}
        {/* SUB-TELA: INTEGRAR COM PARCEIROS (INSTAGRAM, FACEBOOK, GOOGLE, TIKTOK) */}
        {/* ========================================================================= */}
        {subTela === 'parceiros' && (
          <div className={`rounded-3xl p-6 shadow-sm space-y-6 animate-in fade-in ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div>
              <h2 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Integrar com Parceiros & Marketplaces</h2>
              <p className={`text-sm font-medium mt-0.5 leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>
                {EXIBIR_INTEGRACOES_PARCEIROS_MARKETING
                  ? 'Mercado Livre, Instagram Shopping, Facebook Pixel, Google Merchant e TikTok'
                  : 'Mercado Livre e Shopee'}
              </p>
            </div>

            {/* MERCADO LIVRE NATIVO */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                <ShoppingBag className="w-4 h-4 text-[#FFE600]" /> Marketplace Mercado Livre
              </span>
              <CardConexaoMercadoLivre lojaId={loja?.id} isDark={isDark} />
            </div>

            {/* SHOPEE NATIVA */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                <Store className="w-4 h-4 text-[#EE4D2D]" /> Marketplace Shopee
              </span>
              <CardConexaoShopee lojaId={loja?.id} isDark={isDark} />
            </div>

            {EXIBIR_INTEGRACOES_PARCEIROS_MARKETING && (
              <>
                {/* FACEBOOK & INSTAGRAM */}
                <div className="space-y-3">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                    <Share2 className="w-4 h-4 text-pink-500" /> Facebook & Instagram
                  </span>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-base text-black dark:text-slate-100">Instagram Shopping & Loja do Facebook</h4>
                        <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">Feed de produtos para etiquetar itens nos posts e stories</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copiarTexto(`${window.location.origin}/feed/facebook/${loja?.slug_catalogo || loja?.id}`, 'fb_feed')}
                        className={`px-3.5 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                          isDark
                            ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white'
                            : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'
                        }`}
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiadoTexto === 'fb_feed' ? 'Copiado!' : 'Copiar Link XML'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs">
                    <span className="font-bold text-sm text-black dark:text-slate-100 block">Facebook Pixel</span>
                    <input
                      type="text"
                      value={facebookPixelId}
                      onChange={(e) => setFacebookPixelId(e.target.value)}
                      placeholder="ID do Pixel (Ex: 123456789012345)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 text-sm text-black dark:text-slate-100 placeholder:text-slate-500 font-mono focus:border-emerald-500 outline-hidden transition"
                    />
                  </div>
                </div>

                {/* GOOGLE SHOPPING */}
                <div className="space-y-3">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                    <Globe className="w-4 h-4 text-sky-500" /> Google Shopping (Merchant Center)
                  </span>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-base text-black dark:text-slate-100">Feed Google Merchant Center</h4>
                        <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">Alcance clientes nas pesquisas do Google Shopping</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copiarTexto(`${window.location.origin}/feed/google/${loja?.slug_catalogo || loja?.id}`, 'google_feed')}
                        className={`px-3.5 py-2 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                          isDark
                            ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white'
                            : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'
                        }`}
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiadoTexto === 'google_feed' ? 'Copiado!' : 'Copiar Link XML'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* TIKTOK BUSINESS */}
                <div className="space-y-3">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-300 flex items-center gap-2 uppercase tracking-wider">
                    <Smartphone className="w-4 h-4 text-rose-500" /> TikTok Business
                  </span>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 shadow-xs">
                    <span className="font-bold text-sm text-black dark:text-slate-100 block">TikTok Pixel ID</span>
                    <input
                      type="text"
                      value={tiktokPixelId}
                      onChange={(e) => setTiktokPixelId(e.target.value)}
                      placeholder="ID do TikTok Pixel"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 text-sm text-black dark:text-slate-100 placeholder:text-slate-500 font-mono focus:border-emerald-500 outline-hidden transition"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* SUBTELA: METAS DA LOJA (COCKPIT F1) */}
        {/* ========================================================================= */}
        {subTela === 'metas' && (
          <ConfiguracoesMetas
            lojaId={loja?.id}
            onVoltar={() => setSubTela('menu')}
          />
        )}

        {/* ========================================================================= */}
        {/* SUBTELA: ATENDIMENTO WHATSAPP COM IA (BYOK + META CLOUD API) */}
        {/* ========================================================================= */}
        {subTela === 'whatsapp-ia' && (
          <ConfiguracoesWhatsAppIA
            lojaId={loja?.id}
            onVoltar={() => setSubTela('menu')}
            saveRef={whatsappIaRef}
            onSalvandoChange={setSalvandoWhatsAppIA}
            onDirtyChange={setWhatsappIaDirty}
          />
        )}

        {/* ========================================================================= */}
        {/* SUBTELA: MÓDULO FISCAL INTELIGENTE (NFC-e & NF-e + CARTEIRA PRÉ-PAGA) */}
        {/* ========================================================================= */}
        {subTela === 'fiscal' && loja && (
          <ConfiguracoesFiscal
            loja={loja}
            usuarioId={usuario?.id}
            aoAtualizarLoja={(parcial) => {
              if (parcial) {
                setLoja({ ...loja, ...parcial });
              }
              void recarregarDadosLoja();
            }}
            onIrParaDadosLoja={() => setSubTela('dados-loja')}
          />
        )}

      </div>
      </div>


      {/* ========================================================================= */}
      {/* MODAL: PREVIEW DO RECIBO */}
      {/* ========================================================================= */}
      {modalPreviewRecibo && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className="flex items-center justify-between">
              <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Recibo da Loja (Preview)</h3>
              <button onClick={() => setModalPreviewRecibo(false)} className={`transition cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'
              }`}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-white text-slate-900 rounded-2xl p-4 font-mono text-xs shadow-inner space-y-3 border border-slate-200">
              {urlLogo && (
                <img src={urlLogo} alt="Logo" className="w-16 h-16 object-contain mx-auto" />
              )}
              <div className="text-center">
                <h4 className="font-extrabold text-sm">{nomeLoja || 'SUA LOJA'}</h4>
                <p className="text-xs text-black">{enderecoLogradouro} • {whatsapp}</p>
              </div>

              {reciboCabecalho && (
                <p className="text-center italic text-sm text-black border-b pb-2">{reciboCabecalho}</p>
              )}

              <div className="border-b pb-2 text-xs text-black space-y-1">
                <div className="flex justify-between">
                  <span className="text-black font-bold">Vendedor:</span>
                  <span className="font-bold text-black">Catálogo Online / Vendedor</span>
                </div>
                {reciboAdicionarCliente && (
                  <div className="flex justify-between">
                    <span className="text-black font-bold">Cliente:</span>
                    <span className="font-bold text-black">Cliente Exemplo</span>
                  </div>
                )}
              </div>

              <div className="border-t border-b py-2 space-y-1">
                <div className="flex justify-between font-bold">
                  <span>1x Camiseta Exemplo</span>
                  <span>R$ 89,90</span>
                </div>
              </div>

              <div className="flex justify-between font-black text-sm pt-1">
                <span>TOTAL:</span>
                <span>R$ 89,90</span>
              </div>

              <div className="mt-2 p-2 rounded bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                <div className="flex justify-between items-center pb-1 border-b border-dashed border-emerald-200">
                  <span className="font-bold text-black">STATUS:</span>
                  <span className="font-black text-emerald-800 bg-emerald-100 px-1 rounded">✓ PAGO</span>
                </div>
                <div className="flex justify-between text-black">
                  <span>Pix (Mercado Pago)</span>
                  <span className="font-bold text-black">R$ 89,90</span>
                </div>
                <div className="flex justify-between font-extrabold text-emerald-900 pt-1 border-t border-emerald-200">
                  <span>Valor Pago:</span>
                  <span>R$ 89,90</span>
                </div>
              </div>

              {reciboRodape && (
                <p className="text-center italic text-xs pt-2 text-black font-medium">{reciboRodape}</p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={() => PrintService.printReceipt(
                  {
                    id: 'preview',
                    loja_id: loja?.id || '',
                    numero_pedido: 1,
                    valor_total: 89.9,
                    subtotal: 89.9,
                    status: 'concluido',
                    itens: [{ nome_produto: 'Camiseta Exemplo', quantidade: 1, preco_venda_unitario: 89.9, subtotal: 89.9 }]
                  } as any,
                  {
                    nome_fantasia: nomeLoja,
                    whatsapp,
                    endereco_logradouro: enderecoLogradouro,
                    url_logo: urlLogo,
                    configuracoes_extras: {
                      recibo: {
                        cabecalho: reciboCabecalho,
                        rodape: reciboRodape,
                        adicionar_cliente: reciboAdicionarCliente
                      }
                    }
                  } as any,
                  '80mm'
                )}
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir</span>
              </button>

              <button
                type="button"
                onClick={() => PrintService.printReceipt(
                  {
                    id: 'preview',
                    loja_id: loja?.id || '',
                    numero_pedido: 1,
                    valor_total: 89.9,
                    subtotal: 89.9,
                    status: 'concluido',
                    itens: [{ nome_produto: 'Camiseta Exemplo', quantidade: 1, preco_venda_unitario: 89.9, subtotal: 89.9 }]
                  } as any,
                  {
                    nome_fantasia: nomeLoja,
                    whatsapp,
                    endereco_logradouro: enderecoLogradouro,
                    url_logo: urlLogo,
                    configuracoes_extras: {
                      recibo: {
                        cabecalho: reciboCabecalho,
                        rodape: reciboRodape,
                        adicionar_cliente: reciboAdicionarCliente
                      }
                    }
                  } as any,
                  'a4'
                )}
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Folha A4</span>
              </button>

              <button
                type="button"
                onClick={() => setModalPreviewRecibo(false)}
                className="hubi-btn-cta p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center cursor-pointer shadow-sm transition"
              >
                <span>Fechar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: EXPORTAÇÃO CONCLUÍDA */}
      {/* ========================================================================= */}
      {modalExportConcluido && (
        <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`rounded-3xl w-full max-w-sm p-6 text-center space-y-4 shadow-2xl ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center ${
              isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-50 text-emerald-600'
            }`}>
              <Download className="w-7 h-7" />
            </div>
            <div>
              <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Seus relatórios estão prontos! 🎉</h3>
              <p className={`text-sm mt-1 font-medium leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>O download do arquivo CSV/Excel foi iniciado no seu dispositivo.</p>
            </div>
            <button
              type="button"
              onClick={() => setModalExportConcluido(false)}
              className="hubi-btn-cta w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 border border-emerald-500 text-white font-black text-xs cursor-pointer shadow-md active:scale-95 transition"
            >
              Voltar
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SELECIONAR PROVEDOR DIGITAL */}
      {/* ========================================================================= */}
      {modalProvedor && (
        <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className={`rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-white'
              : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Provedor de Pagamento Digital</h3>
                <p className={`text-sm mt-0.5 font-medium leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Selecione o provedor para integração automática</p>
              </div>
              <button
                type="button"
                onClick={() => setModalProvedor(false)}
                className={`p-1 cursor-pointer transition ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-black'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
              {[
                {
                  id: 'nenhum',
                  nome: 'Nenhum (Desativado)',
                  desc: 'Não utilizar integração automática online',
                  cor: 'text-slate-500 bg-slate-100 dark:text-slate-400 dark:bg-slate-800/40',
                  badge: 'OFF'
                },
                {
                  id: 'mercado_pago',
                  nome: 'Mercado Pago',
                  desc: 'Pix dinâmico com QR Code, link de pagamento e cartão',
                  cor: 'text-sky-600 bg-sky-50 dark:text-sky-400 dark:bg-sky-500/20',
                  badge: 'MP'
                },
                {
                  id: 'pagseguro',
                  nome: 'PagBank (PagSeguro)',
                  desc: 'Checkout transparente, Pix e cartão de crédito',
                  cor: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-500/20',
                  badge: 'PAG'
                },
                {
                  id: 'asaas',
                  nome: 'Asaas',
                  desc: 'Pix dinâmico com webhook, boleto bancário e cartão',
                  cor: 'text-purple-600 bg-purple-50 dark:text-purple-400 dark:bg-purple-500/20',
                  badge: 'AS'
                },
                {
                  id: 'stripe',
                  nome: 'Stripe',
                  desc: 'Cartões nacionais e internacionais, Apple Pay',
                  cor: 'text-indigo-600 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-500/20',
                  badge: 'ST'
                },
                {
                  id: 'picpay',
                  nome: 'PicPay E-commerce',
                  desc: 'Pagamento via aplicativo PicPay e QR Code',
                  cor: 'text-teal-600 bg-teal-50 dark:text-teal-400 dark:bg-teal-500/20',
                  badge: 'PIC'
                },
                {
                  id: 'google_pay',
                  nome: 'Google Pay & Carteiras',
                  desc: 'Pagamento com 1 clique em dispositivos Android/Chrome',
                  cor: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-500/20',
                  badge: 'GP'
                }
              ].map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    setProvedorDigital(item.id as any);
                    setModalProvedor(false);
                  }}
                  className={`flex items-center justify-between p-3.5 rounded-2xl border transition cursor-pointer ${
                    provedorDigital === item.id
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-500 text-slate-900 dark:text-slate-100 font-bold'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-[11px] shrink-0 ${item.cor}`}
                    >
                      {item.badge}
                    </div>
                    <div>
                      <span className="font-bold text-sm text-black dark:text-slate-100 block">{item.nome}</span>
                      <span className="text-sm text-black dark:text-slate-300 font-medium leading-relaxed block mt-0.5">{item.desc}</span>
                    </div>
                  </div>
                  {provedorDigital === item.id && (
                    <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL COMO OBTER CHAVE GEMINI AI STUDIO */}
      <ModalComoObterGeminiApiKey
        isOpen={modalComoObterGeminiApiKeyAberto}
        onClose={() => setModalComoObterGeminiApiKeyAberto(false)}
        onPreencherChave={(chave) => {
          setGeminiApiKey(chave);
          marcarInteracaoFisica();
        }}
      />

    </div>
  );
};
