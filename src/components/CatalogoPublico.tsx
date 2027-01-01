import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  ShoppingBag,
  ShoppingCart,
  Search,
  Plus,
  Minus,
  Share2,
  X,
  Tag,
  Zap,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Layers,
  ChevronDown,
  Trash2,
  Gift,
  Truck,
  Menu,
  Download,
  Sparkles
} from 'lucide-react';
import { supabase, supabaseUrl } from '../lib/supabase';
import { Loja, Produto, VariacaoProduto, Categoria, FormaEntrega, ModoExibicaoCatalogo, Cupom, Cliente, PedidoEntrega, Pedido, UsuarioLoja, ItemCombo } from '../types';
import { comboService, calcularEstoqueVirtualCombo } from '../services/comboService';
import { LojaShippingConfig, ShippingSelectionResult } from '../types/shipping';
import { ShippingFulfillmentSelector } from './shipping/ShippingFulfillmentSelector';
import { ShippingOrchestrator } from '../services/shippingOrchestrator';
import {
  obterRegrasPrecificacao,
  avaliarNivelCarrinho,
  calcularPrecoUnitarioPorTabela
} from '../services/pricingEngine';
import { LayoutGrid, List, Scale, Smartphone, Info, Copy, QrCode, ExternalLink, Ticket, Check, Loader2, User, Phone, MapPin, UserCheck, Edit2, Banknote, CreditCard, Eye, Store, Bell, Star, Clock, Package, LogOut, ArrowLeft, ArrowRight, Sun, Moon, FileText, Paperclip, Calendar } from 'lucide-react';
import { paymentGatewayService, PixDinamicoResponse } from '../services/paymentGatewayService';
import { CupomService } from '../services/cupomService';
import { audioService } from '../services/audioService';
import { useCart } from '../contexts/CartContext';
import { useTheme } from '../contexts/ThemeContext';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { ModalBuscaClienteCatalogo } from './ModalBuscaClienteCatalogo';
import { ModalContatoClienteCatalogo, DadosContatoCliente } from './ModalContatoClienteCatalogo';
import { ModalEnderecoClienteCatalogo, DadosEnderecoCliente } from './ModalEnderecoClienteCatalogo';
import { ModalDetalhesProdutoCatalogo } from './ModalDetalhesProdutoCatalogo';
import { ModalOnboardingCliente } from './ModalOnboardingCliente';
import { ModalPedidosCliente } from './ModalPedidosCliente';
import { PedidoAndamentoPublico } from './PedidoAndamentoPublico';
import { overlayStackService } from '../services/overlayStackService';
import { ModalFavoritosCliente } from './ModalFavoritosCliente';
import { ModalNotificacoesCliente } from './ModalNotificacoesCliente';
import { ModalCadernetaClienteCatalogo } from './ModalCadernetaClienteCatalogo';
import { ModalPagamentoFechamentoCatalogo } from './catalogo/ModalPagamentoFechamentoCatalogo';
import { ModalDecisaoPagamentoCatalogo, DadosPagamentoEntregaCatalogo } from './catalogo/ModalDecisaoPagamentoCatalogo';
import { avaliarOpcoesDecisaoPagamentoCatalogo } from './catalogo/regrasDecisaoPagamentoCatalogo';
import { ModalMeusDadosCliente } from './catalogo/ModalMeusDadosCliente';
import { ModalAgendarServicoCatalogo } from './catalogo/ModalAgendarServicoCatalogo';
import { ModalAgendaClienteCatalogo } from './catalogo/ModalAgendaClienteCatalogo';
import { PaginaApresentacaoCatalogo } from './catalogo/PaginaApresentacaoCatalogo';
import { BarraNavegacaoApresentacao } from './catalogo/BarraNavegacaoApresentacao';
import { agendamentoService, formatarDataPtBr, validarConflitosAgendaLoteLocal } from '../services/agendamentoService';
import { whatsappWalletService } from '../services/whatsappWalletService';
import type { ItemAgendamentoInfo } from '../types/agendamento';
import { calcularDistanciaEstimadaUrbanaKm } from '../utils/geoUtils';
import { gerarPayloadPixEmv } from '../utils/pixUtils';
import { CadernetaService } from '../services/cadernetaService';
import { ClienteCatalogoService } from '../services/clienteCatalogoService';
import { logger } from '../services/loggerService';
import { montarLinkWhatsappComprovantePix } from '../services/comprovantePedidoService';
import { formatarResumoDescricao } from './DescricaoFormatadaProduto';
import { ChatRubiCatalogo } from './ChatRubiCatalogo';
import {
  CardProdutoVitrine,
  CorInicialSelecao,
  expandirProdutosParaVitrine
} from '../utils/catalogoExpandirCores';
import { getCategoriaPeso } from './PosCheckout';
import { obterDataOperacaoISO, obterDataOperacaoISOParaLoja, definirDataOperacao } from '../utils/dataOperacao';
import { obterDataLocalYYYYMMDD } from '../utils/dateTime';
import { isUuidValido } from '../services/syncService';
import {
  formatarMoeda,
  ehProdutoFracionado,
  formatarQuantidadeUnidade,
  obterSiglaUnidade,
  formatarLinhaCalculoItem,
  extrairDigitosTelefoneNacional,
  formatarTelefoneInput,
  MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO,
  normalizarTelefoneComDDI,
  validarENormalizarCelularBrasil
} from '../utils/formatters';
import { filterOutCanaryItems, loadShieldConfig } from '../../packages/anti-rea-shield/src';
import {
  ehItemAferivel,
  normalizarUnidadeAferivel,
  calcularPesoKgParaPersistencia,
  extrairUnidadesAferiveisDeItens,
  obterRotulosGrandeza,
  obterRotuloStatusAguardandoAfericao
} from '../utils/unidadesAferiveis';
import {
  SELECT_AGENDAMENTO_PUBLICO,
  SELECT_CATEGORIA_PUBLICA,
  SELECT_CLIENTE_PUBLICO,
  SELECT_FORMA_ENTREGA_PUBLICA,
  SELECT_ITEM_PEDIDO_PUBLICO,
  SELECT_LOJA_PUBLICA,
  SELECT_PAGAMENTO_PREVISTO_PUBLICO,
  SELECT_PEDIDO_ENTREGA_PUBLICO,
  SELECT_PEDIDO_PUBLICO,
  SELECT_PRODUTO_CATALOGO_COM_VARIACOES,
  SELECT_PRODUTO_PUBLICO,
  SELECT_PROFISSIONAL_PUBLICO,
  SELECT_VARIACAO_PUBLICA,
} from '../lib/publicSelects';
import { calcularTaxaVisitaPedido } from '../utils/taxaDomicilioUtils';
import { ModalInputPesoFracionado } from './ui/ModalInputPesoFracionado';
import { SeletorCategoriasHibrido } from './ui/SeletorCategoriasHibrido';
import {
  produtoPertenceAoFiltroCategoria,
  agruparProdutosPorBlocosDeCategoria,
  agruparItensPorCategoriaFolha,
  deveAgruparPorSubcategoria,
  obterTextoBadgeCategoriaProduto,
  obterCaminhoCompletoCategoria,
  obterSubcategoriaIdProduto,
  obterSubSubcategoriaIdProduto,
  obterSubSubcategorias,
  obterCategoriaPaiId,
  obterNivelCategoria,
  obterTituloSecaoCatalogo // 🔴 [INCLUSÃO]
} from '../utils/categoriasHierarquia';

interface ItemCarrinhoPublico {
  id: string;
  produto: Produto;
  variacao?: VariacaoProduto | null;
  quantidade: number;
  agendamento?: ItemAgendamentoInfo | null;
}

interface PedidoConcluidoInfo {
  numeroPedido: number;
  whatsAppUrl: string;
  comprovanteWhatsappUrl?: string | null;
  pixInfo?: PixDinamicoResponse | null;
  linkPagamento?: string | null;
  preferenceId?: string | null;
  formaPagamentoEscolhida?: string;
  titulo?: string;
  mensagem?: string;
  aguardandoConfirmacaoGerencia?: boolean;
}

const lerParametrosDeepLinkVitrine = (search: string): { buscaInicial: string; abrirVitrine: boolean } => {
  try {
    const params = new URLSearchParams(search);
    const buscaInicial = (params.get('busca') || params.get('q') || '').trim();
    const verParam = (params.get('ver') || '').trim().toLowerCase();
    return {
      buscaInicial,
      abrirVitrine: verParam === 'vitrine' || Boolean(buscaInicial)
    };
  } catch {
    return { buscaInicial: '', abrirVitrine: false };
  }
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const CatalogoPublico: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const cartContext = useCart();
  const { isDark, alternarTema } = useTheme();
  const { mostrarToast } = useFeedbackModal();
  const [loja, setLoja] = useState<Loja | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [profissionaisEquipe, setProfissionaisEquipe] = useState<UsuarioLoja[]>([]);
  const [formasEntrega, setFormasEntrega] = useState<FormaEntrega[]>([]);
  const [forcarVitrineCompleta, setForcarVitrineCompleta] = useState<boolean>(() =>
    typeof window !== 'undefined' ? lerParametrosDeepLinkVitrine(window.location.search).abrirVitrine : false
  );
  const [profissionalPreSelecionado, setProfissionalPreSelecionado] = useState<UsuarioLoja | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);

  const [busca, setBusca] = useState<string>(() =>
    typeof window !== 'undefined' ? lerParametrosDeepLinkVitrine(window.location.search).buscaInicial : ''
  );
  const [categoriaSelecionada, setCategoriaSelecionada] = useState<string>('todas');
  const [filtroTipoCatalogo, setFiltroTipoCatalogo] = useState<'todos' | 'servicos' | 'agendaveis'>('todos');
  const [carrinho, setCarrinho] = useState<ItemCarrinhoPublico[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const slugKey = slug || window.location.pathname.replace(/\/+$/, '').split('/').pop() || 'default';
      const salvo = sessionStorage.getItem(`hubi_carrinho_catalogo_${slugKey}`);
      if (salvo) {
        const parsed = JSON.parse(salvo);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Erro ao carregar carrinho do sessionStorage:', e);
    }
    return [];
  });
  const [drawerCarrinhoAberto, setDrawerCarrinhoAberto] = useState<boolean>(false);
  const [drawerMenuMobileAberto, setDrawerMenuMobileAberto] = useState<boolean>(false);
  const [modalDadosLojaAberto, setModalDadosLojaAberto] = useState<boolean>(false);

  // Controle da visão dedicada de detalhes do produto e assistente Rubi IA
  const [produtoDetalhesModal, setProdutoDetalhesModal] = useState<Produto | null>(null);
  const [corInicialDetalhesModal, setCorInicialDetalhesModal] = useState<CorInicialSelecao | null>(null);
  const pedidosWppConfirmacaoDisparadosRef = useRef<Set<string>>(new Set());

  const dispararConfirmacaoPedidoWhatsApp = (params: {
    pedidoId?: string | null;
    numeroPedido?: number | string | null;
    valorTotal?: number | null;
    telefoneCliente?: string | null;
    nomeCliente?: string | null;
    clienteId?: string | null;
  }) => {
    if (!loja?.id || !loja.whatsapp_auto_ativo || loja.wpp_auto_pedido_confirmado === false) {
      return;
    }

    const pedidoChave = String(params.pedidoId || params.numeroPedido || '').trim();
    if (pedidoChave && pedidosWppConfirmacaoDisparadosRef.current.has(pedidoChave)) {
      return;
    }

    const telefoneDestino = String(
      params.telefoneCliente ||
        whatsappCliente ||
        clienteSelecionado?.whatsapp ||
        clienteSelecionado?.telefone ||
        ''
    ).trim();
    if (!telefoneDestino) return;

    if (pedidoChave) {
      pedidosWppConfirmacaoDisparadosRef.current.add(pedidoChave);
    }

    const nomeCliBruto = String(
      params.nomeCliente || nomeCliente || clienteSelecionado?.nome || 'Cliente'
    ).trim();
    const primeiroNome = nomeCliBruto.split(' ')[0] || 'Cliente';
    const nomeLojaFmt = String(loja.nome_fantasia || 'Nossa Loja').trim();
    const numeroPedFmt = params.numeroPedido != null ? `#${params.numeroPedido}` : 'Confirmado';
    const valorTotalNum = Number(params.valorTotal || 0);
    const valorTotalFmt = `R$ ${valorTotalNum.toFixed(2).replace('.', ',')}`;

    const mensagem = `✅ *Pedido Confirmado - ${nomeLojaFmt}*\n\nOlá, *${primeiroNome}*! Recebemos seu pedido *${numeroPedFmt}* no valor de *${valorTotalFmt}*.\n\nEm breve nossa equipe iniciará o preparo e atualização do seu pedido!`;

    whatsappWalletService
      .dispararNotificacaoHibrida({
        lojaId: loja.id,
        loja,
        telefoneDestino,
        mensagem,
        eventoGatilho: 'pedido_confirmado',
        pedidoId: params.pedidoId || null,
        clienteId: params.clienteId || clienteSelecionado?.id || null,
        templateIdioma: 'pt_BR',
        templateParametros: [primeiroNome, numeroPedFmt, nomeLojaFmt, valorTotalFmt],
      })
      .catch(() => null);
  };

  const abrirDetalhesProduto = (prod: Produto, corInicial?: CorInicialSelecao | null) => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollLeft = 0;
      document.body.scrollLeft = 0;
    }
    setCorInicialDetalhesModal(corInicial ?? null);
    setProdutoDetalhesModal(prod);
  };

  const renderizarIndicadorVariacoesCard = (card: CardProdutoVitrine) => {
    if (card.corNome) {
      return (
        <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 max-w-full truncate">
          {card.rotuloCor || 'Opção'}: {card.corNome}
        </span>
      );
    }

    const resumo = card.resumoVariacoes;
    if (!resumo || resumo.opcoes.length === 0) return null;

    if (resumo.tipo === 'cores') {
      const visiveis = resumo.opcoes.slice(0, 6);
      const restantes = resumo.opcoes.length - visiveis.length;

      return (
        <div
          className="mt-1.5 flex items-center gap-1.5 flex-wrap"
          title={`Cores disponíveis: ${resumo.opcoes.map((o) => o.nome).join(', ')}`}
        >
          <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
            {resumo.rotuloPlural}:
          </span>
          <div className="flex items-center gap-1">
            {visiveis.map((op) => (
              <span
                key={op.nome}
                title={op.nome}
                aria-label={op.nome}
                className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 shadow-2xs shrink-0"
                style={{ backgroundColor: op.hex || '#94A3B8' }}
              />
            ))}
            {restantes > 0 && (
              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 pl-0.5">
                +{restantes}
              </span>
            )}
          </div>
        </div>
      );
    }

    const textoOpcoes = resumo.opcoes.map((o) => o.nome).join(', ');
    return (
      <p
        className="mt-1 text-[10px] font-semibold text-slate-700 dark:text-slate-300 truncate"
        title={`${resumo.rotuloPlural}: ${textoOpcoes}`}
      >
        <span className="font-bold text-slate-900 dark:text-slate-100">{resumo.rotuloPlural}:</span>{' '}
        {textoOpcoes}
      </p>
    );
  };
  const [itensComboPorProduto, setItensComboPorProduto] = useState<Map<string, ItemCombo[]>>(() => new Map());
  const [estoqueReservadoPreVenda, setEstoqueReservadoPreVenda] = useState<Map<string, number>>(() => new Map());
  const [mensagemRubiExterna, setMensagemRubiExterna] = useState<{ id: number; texto: string; produto?: Produto } | null>(null);
  const [rubiAbertaExterna, setRubiAbertaExterna] = useState<boolean>(false);

  // Flag de controle para evitar sobrescrita antes do primeiro carregamento remoto
  const carrinhoRemotoCarregadoRef = React.useRef<boolean>(false);
  const itensAdicionadosAntesSyncRef = React.useRef<boolean>(false);
  const salvarCarrinhoTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincronizar carrinho com sessionStorage para preservar estado contra recarregamentos
  useEffect(() => {
    try {
      const slugKey = slug || window.location.pathname.replace(/\/+$/, '').split('/').pop() || 'default';
      const keyCartCliente = `hubi_carrinho_catalogo_${slugKey}_${clienteSelecionado?.id || 'visitante'}`;
      if (carrinho.length > 0) {
        sessionStorage.setItem(keyCartCliente, JSON.stringify(carrinho));
        sessionStorage.setItem(`hubi_carrinho_catalogo_${slugKey}`, JSON.stringify(carrinho));
      } else if (!clienteSelecionado?.id || carrinhoRemotoCarregadoRef.current) {
        sessionStorage.removeItem(keyCartCliente);
        sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
      }
    } catch (e) {
      console.warn('Erro ao salvar carrinho no sessionStorage:', e);
    }
  }, [carrinho, slug]);

  // Scroll locking: Impede rolagem do catálogo ao fundo quando o Drawer do Carrinho, Menu ou Modal Dados da Loja estiver aberto
  useEffect(() => {
    if (drawerCarrinhoAberto || drawerMenuMobileAberto || modalDadosLojaAberto) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [drawerCarrinhoAberto, drawerMenuMobileAberto, modalDadosLojaAberto]);

  // Referência para medir altura dinâmica do cabeçalho
  const headerRef = React.useRef<HTMLElement>(null);
  const [headerHeight, setHeaderHeight] = useState<number>(64);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const updateHeight = () => {
      if (headerRef.current) {
        setHeaderHeight(headerRef.current.offsetHeight);
      }
    };

    updateHeight();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateHeight);
      resizeObserver.observe(el);
    }

    window.addEventListener('resize', updateHeight);
    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, [loja, forcarVitrineCompleta, categoriaSelecionada, busca]);

  // Modo de exibição
  const [modoExibicaoPublico, setModoExibicaoPublico] = useState<ModoExibicaoCatalogo>('grade');
  const [pedidoConcluidoModal, setPedidoConcluidoModal] = useState<PedidoConcluidoInfo | null>(null);
  const [pedidoAndamentoModalId, setPedidoAndamentoModalId] = useState<string | null>(null);
  const [pixCopiado, setPixCopiado] = useState<boolean>(false);

  // Tratamento do Retorno Mercado Pago & Polling do Pix
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const buscaUrl = (searchParams.get('busca') || searchParams.get('q') || '').trim();
    const verUrl = (searchParams.get('ver') || '').trim().toLowerCase();
    if (buscaUrl) {
      setBusca(buscaUrl);
      setForcarVitrineCompleta(true);
    } else if (verUrl === 'vitrine') {
      setForcarVitrineCompleta(true);
    }
  }, [searchParams]);

  // White-label PWA: aplica manifesto dinâmico e metadados da loja no <head> e restaura o padrão Rubi ao sair
  const headPwaOriginalRef = useRef<{
    title: string;
    manifests: Array<{ el: HTMLLinkElement; href: string }>;
    createdManifest: HTMLLinkElement | null;
    appleTouchIcon: { el: HTMLLinkElement; href: string } | null;
    createdAppleTouchIcon: HTMLLinkElement | null;
    appleCapable: { el: HTMLMetaElement; content: string } | null;
    createdAppleCapable: HTMLMetaElement | null;
    appleTitle: { el: HTMLMetaElement; content: string } | null;
    createdAppleTitle: HTMLMetaElement | null;
    themeColor: { el: HTMLMetaElement; content: string } | null;
    createdThemeColor: HTMLMetaElement | null;
  } | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined' || !loja) return;

    const slugEfetivo = String(loja.slug_catalogo || slug || '').trim();
    if (!slugEfetivo) return;

    if (!headPwaOriginalRef.current) {
      const manifestEls = Array.from(document.querySelectorAll('link[rel="manifest"]')) as HTMLLinkElement[];
      const appleIconEl = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null;
      const appleCapableEl = document.querySelector('meta[name="apple-mobile-web-app-capable"]') as HTMLMetaElement | null;
      const appleTitleEl = document.querySelector('meta[name="apple-mobile-web-app-title"]') as HTMLMetaElement | null;
      const themeColorEl = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;

      headPwaOriginalRef.current = {
        title: document.title || 'Rubi — Gestão Inteligente, PDV e Vendas com IA',
        manifests: manifestEls.map((el) => ({ el, href: el.getAttribute('href') || '/manifest.json?v=3' })),
        createdManifest: null,
        appleTouchIcon: appleIconEl ? { el: appleIconEl, href: appleIconEl.getAttribute('href') || '/apple-touch-icon.png?v=3' } : null,
        createdAppleTouchIcon: null,
        appleCapable: appleCapableEl ? { el: appleCapableEl, content: appleCapableEl.getAttribute('content') || 'yes' } : null,
        createdAppleCapable: null,
        appleTitle: appleTitleEl ? { el: appleTitleEl, content: appleTitleEl.getAttribute('content') || 'Rubi' } : null,
        createdAppleTitle: null,
        themeColor: themeColorEl ? { el: themeColorEl, content: themeColorEl.getAttribute('content') || '#FFFFFF' } : null,
        createdThemeColor: null
      };
    }

    const snap = headPwaOriginalRef.current;
    const baseSupabase = supabaseUrl.replace(/\/+$/, '');
    const manifestUrl = `${baseSupabase}/functions/v1/manifest-loja?slug=${encodeURIComponent(slugEfetivo)}`;

    // Garante exatamente um <link rel="manifest"> ativo apontando para o manifesto dinâmico da loja
    if (snap.manifests.length > 0) {
      const [principal, ...extras] = snap.manifests;
      if (!principal.el.isConnected) {
        document.head.appendChild(principal.el);
      }
      principal.el.setAttribute('href', manifestUrl);
      extras.forEach(({ el }) => {
        if (el.isConnected) el.remove();
      });
    } else {
      const linkManifest = snap.createdManifest || document.createElement('link');
      linkManifest.setAttribute('rel', 'manifest');
      linkManifest.setAttribute('href', manifestUrl);
      if (!linkManifest.isConnected) {
        document.head.appendChild(linkManifest);
      }
      snap.createdManifest = linkManifest;
    }

    const nomeLoja = String(loja.nome_fantasia || 'Catálogo Online').trim();
    const corPrimaria = String(loja.cor_primaria || '').trim() || '#10B981';
    const urlLogo = String(loja.url_logo || '').trim();

    if (urlLogo) {
      if (snap.appleTouchIcon) {
        if (!snap.appleTouchIcon.el.isConnected) {
          document.head.appendChild(snap.appleTouchIcon.el);
        }
        snap.appleTouchIcon.el.setAttribute('href', urlLogo);
      } else {
        const linkApple = snap.createdAppleTouchIcon || document.createElement('link');
        linkApple.setAttribute('rel', 'apple-touch-icon');
        linkApple.setAttribute('href', urlLogo);
        if (!linkApple.isConnected) {
          document.head.appendChild(linkApple);
        }
        snap.createdAppleTouchIcon = linkApple;
      }
    }

    if (snap.appleCapable) {
      snap.appleCapable.el.setAttribute('content', 'yes');
    } else {
      const metaAppleCapable = snap.createdAppleCapable || document.createElement('meta');
      metaAppleCapable.setAttribute('name', 'apple-mobile-web-app-capable');
      metaAppleCapable.setAttribute('content', 'yes');
      if (!metaAppleCapable.isConnected) {
        document.head.appendChild(metaAppleCapable);
      }
      snap.createdAppleCapable = metaAppleCapable;
    }

    if (snap.appleTitle) {
      snap.appleTitle.el.setAttribute('content', nomeLoja);
    } else {
      const metaAppleTitle = snap.createdAppleTitle || document.createElement('meta');
      metaAppleTitle.setAttribute('name', 'apple-mobile-web-app-title');
      metaAppleTitle.setAttribute('content', nomeLoja);
      if (!metaAppleTitle.isConnected) {
        document.head.appendChild(metaAppleTitle);
      }
      snap.createdAppleTitle = metaAppleTitle;
    }

    if (snap.themeColor) {
      snap.themeColor.el.setAttribute('content', corPrimaria);
    } else {
      const metaTheme = snap.createdThemeColor || document.createElement('meta');
      metaTheme.setAttribute('name', 'theme-color');
      metaTheme.setAttribute('content', corPrimaria);
      if (!metaTheme.isConnected) {
        document.head.appendChild(metaTheme);
      }
      snap.createdThemeColor = metaTheme;
    }

    document.title = nomeLoja;
  }, [loja?.slug_catalogo, loja?.nome_fantasia, loja?.cor_primaria, loja?.url_logo, slug]);

  useEffect(() => {
    return () => {
      if (typeof document === 'undefined') return;
      const snap = headPwaOriginalRef.current;
      if (!snap) return;

      document.title = snap.title;

      if (snap.createdManifest && snap.createdManifest.isConnected) {
        snap.createdManifest.remove();
      }
      snap.manifests.forEach(({ el, href }) => {
        el.setAttribute('href', href);
        if (!el.isConnected) {
          document.head.appendChild(el);
        }
      });

      if (snap.createdAppleTouchIcon && snap.createdAppleTouchIcon.isConnected) {
        snap.createdAppleTouchIcon.remove();
      } else if (snap.appleTouchIcon) {
        snap.appleTouchIcon.el.setAttribute('href', snap.appleTouchIcon.href);
      }

      if (snap.createdAppleCapable && snap.createdAppleCapable.isConnected) {
        snap.createdAppleCapable.remove();
      } else if (snap.appleCapable) {
        snap.appleCapable.el.setAttribute('content', snap.appleCapable.content);
      }

      if (snap.createdAppleTitle && snap.createdAppleTitle.isConnected) {
        snap.createdAppleTitle.remove();
      } else if (snap.appleTitle) {
        snap.appleTitle.el.setAttribute('content', snap.appleTitle.content);
      }

      if (snap.createdThemeColor && snap.createdThemeColor.isConnected) {
        snap.createdThemeColor.remove();
      } else if (snap.themeColor) {
        snap.themeColor.el.setAttribute('content', snap.themeColor.content);
      }
    };
  }, []);

  const slugPwaChave = String(loja?.slug_catalogo || slug || '').trim();
  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return Boolean(
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        (window.navigator as any).standalone === true
      );
    } catch {
      return false;
    }
  });
  const { isIOS, isAndroid, isInAppBrowser } = useMemo(() => {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    return {
      isIOS: /iPad|iPhone|iPod/i.test(ua),
      isAndroid: /Android/i.test(ua),
      isInAppBrowser: /FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger/i.test(ua)
    };
  }, []);
  const [modalConvitePwaAberto, setModalConvitePwaAberto] = useState<boolean>(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [modalInstrucoesPwaAberto, setModalInstrucoesPwaAberto] = useState<boolean>(false);
  const [linkPwaCopiado, setLinkPwaCopiado] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    console.info('[PWA]', {
      isStandalone: isStandalonePwa,
      isAndroid,
      isIOS,
      isInAppBrowser,
      hasDeferredPrompt: Boolean(deferredInstallPrompt)
    });
  }, [isStandalonePwa, isAndroid, isIOS, isInAppBrowser, deferredInstallPrompt]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setModalConvitePwaAberto(false);
      setModalInstrucoesPwaAberto(false);
      setIsStandalonePwa(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const fecharModalInstrucoesPwa = () => {
    setModalInstrucoesPwaAberto(false);
    setLinkPwaCopiado(false);
  };

  const copiarLinkAppPwa = async () => {
    if (typeof window === 'undefined') return;
    const urlAtual = window.location.href;
    let copiou = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlAtual);
        copiou = true;
      }
    } catch {
      copiou = false;
    }
    if (!copiou) {
      try {
        const area = document.createElement('textarea');
        area.value = urlAtual;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        copiou = document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        copiou = false;
      }
    }
    if (copiou) {
      setLinkPwaCopiado(true);
      window.setTimeout(() => setLinkPwaCopiado(false), 2500);
    }
  };

  const handleInstalarAppLoja = async () => {
    setModalConvitePwaAberto(false);

    // Prioridade 1: Prompt nativo disponível (beforeinstallprompt)
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        setDeferredInstallPrompt(null);
      } catch {
        setLinkPwaCopiado(false);
        setModalInstrucoesPwaAberto(true);
      }
      return;
    }

    // Sem beforeinstallprompt: abre passo a passo guiado conforme plataforma/WebView
    setLinkPwaCopiado(false);
    setModalInstrucoesPwaAberto(true);
  };

  const [modalRetornoMP, setModalRetornoMP] = useState<{
    aberto: boolean;
    pedidoNumero: number;
    sucesso: boolean;
    mensagem: string;
  } | null>(null);
  const [pixAprovadoEmTempoReal, setPixAprovadoEmTempoReal] = useState<boolean>(false);
  const [verificandoPixManual, setVerificandoPixManual] = useState<boolean>(false);

  const slugKey = slug || (typeof window !== 'undefined' ? window.location.pathname.split('/').pop() : 'default') || 'default';

  const [nomeCliente, setNomeCliente] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const salvo = sessionStorage.getItem(`hubi_nome_cliente_catalogo_${slugKey}`);
      if (salvo) return salvo;
      const salvoCli = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
      if (salvoCli) {
        const c = JSON.parse(salvoCli);
        return c.nome || '';
      }
    } catch {
      return '';
    }
    return '';
  });
  const [whatsappCliente, setWhatsappCliente] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const salvo = sessionStorage.getItem(`hubi_whatsapp_cliente_catalogo_${slugKey}`);
      if (salvo) return salvo;
      const salvoCli = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
      if (salvoCli) {
        const c = JSON.parse(salvoCli);
        return c.whatsapp || c.telefone || c.telefone2 || '';
      }
    } catch {
      return '';
    }
    return '';
  });
  const [enderecoEntrega, setEnderecoEntrega] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      const salvo = sessionStorage.getItem(`hubi_endereco_formatado_catalogo_${slugKey}`);
      if (salvo) return salvo;
      const salvoCli = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
      if (salvoCli) {
        const c = JSON.parse(salvoCli);
        const partes = [
          c.endereco_logradouro || c.rua || c.endereco,
          (c.endereco_numero || c.numero) ? `nº ${c.endereco_numero || c.numero}` : '',
          (c.endereco_complemento || c.complemento) ? `(${c.endereco_complemento || c.complemento})` : '',
          (c.endereco_bairro || c.bairro) ? `- ${c.endereco_bairro || c.bairro}` : '',
          c.endereco_cidade || c.cidade,
          (c.endereco_estado || c.estado) ? `/${c.endereco_estado || c.estado}` : '',
          (c.endereco_cep || c.cep) ? `• CEP: ${c.endereco_cep || c.cep}` : ''
        ].filter(Boolean);
        return partes.join(' ');
      }
    } catch {
      return '';
    }
    return '';
  });
  const [formaEntregaEscolhida, setFormaEntregaEscolhida] = useState<FormaEntrega | null>(null);
  const [pedidoEntrega, setPedidoEntrega] = useState<PedidoEntrega | null>(null);
  const [levarProdutoNoAtendimento, setLevarProdutoNoAtendimento] = useState<boolean>(true);
  const [modalShippingAberto, setModalShippingAberto] = useState<boolean>(false);
  const [draftResultadoShipping, setDraftResultadoShipping] = useState<ShippingSelectionResult | null>(null);
  const [configShippingLoja, setConfigShippingLoja] = useState<LojaShippingConfig | null>(null);
  const [observacoes, setObservacoes] = useState<string>('');
  const [enviandoPedido, setEnviandoPedido] = useState<boolean>(false);

  // Carregar configurações de frete da loja (incluindo frete grátis e retirada)
  useEffect(() => {
    let ativo = true;
    async function carregarConfigShipping() {
      if (!loja?.id) return;
      try {
        const conf = await ShippingOrchestrator.buscarConfigLoja(loja.id);
        if (ativo && conf) {
          setConfigShippingLoja(conf);
          cartContext?.setConfigFrete({
            frete_gratis_ativo: conf.frete_gratis_ativo,
            frete_gratis_valor_minimo: conf.frete_gratis_valor_minimo,
            retirada_loja_ativa: conf.retirada_loja_ativa
          });
          console.log('Configs Frete Carregadas:', {
            frete_gratis_ativo: conf.frete_gratis_ativo,
            frete_gratis_valor_minimo: conf.frete_gratis_valor_minimo
          });
        } else if (ativo && loja) {
          console.log('Configs Frete Carregadas:', {
            frete_gratis_ativo: Boolean(loja.frete_gratis_ativo),
            frete_gratis_valor_minimo: Number(loja.frete_gratis_valor_minimo || 0)
          });
        }
      } catch (err) {
        console.warn('Erro ao carregar configurações de frete no catálogo:', err);
      }
    }
    carregarConfigShipping();
    return () => {
      ativo = false;
    };
  }, [loja?.id]);

  // Estados de Identificação do Cliente (3 Botões)
  const [clienteSelecionado, setClienteSelecionado] = useState<Cliente | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const salvo = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
      if (salvo) return JSON.parse(salvo);
    } catch {
      // Ignore
    }
    return null;
  });
  const logoutManualRef = useRef<boolean>(false);
  const [modalBuscaClienteAberto, setModalBuscaClienteAberto] = useState<boolean>(false);
  const [modalContatoAberto, setModalContatoAberto] = useState<boolean>(false);
  const [modalEnderecoAberto, setModalEnderecoAberto] = useState<boolean>(false);

  // Estados da Área do Cliente & Onboarding
  const [favoritosIds, setFavoritosIds] = useState<Set<string>>(new Set());
  const [contagemNotificacoesNaoLidas, setContagemNotificacoesNaoLidas] = useState<number>(0);
  const [modalOnboardingAberto, setModalOnboardingAberto] = useState<boolean>(false);
  const [modalOnboardingMotivo, setModalOnboardingMotivo] = useState<'carrinho' | 'pedidos' | 'favoritos' | 'geral'>('geral');
  const [modalPedidosAberto, setModalPedidosAberto] = useState<boolean>(false);
  const [modalAgendaClienteAberto, setModalAgendaClienteAberto] = useState<boolean>(false);
  const [qtdAgendamentosFuturosCliente, setQtdAgendamentosFuturosCliente] = useState<number>(0);
  const [modalFavoritosAberto, setModalFavoritosAberto] = useState<boolean>(false);
  const [modalNotificacoesAberto, setModalNotificacoesAberto] = useState<boolean>(false);
  const [modalCadernetaAberto, setModalCadernetaAberto] = useState<boolean>(false);
  const [modalMeusDadosAberto, setModalMeusDadosAberto] = useState<boolean>(false);
  const [servicoParaAgendamento, setServicoParaAgendamento] = useState<Produto | null>(null);
  const [modalPagamentoPedidoPesadoAberto, setModalPagamentoPedidoPesadoAberto] = useState<boolean>(false);
  const [pedidoParaPagamento, setPedidoParaPagamento] = useState<any | null>(null);
  const [pedidoIdPendentePagar, setPedidoIdPendentePagar] = useState<string | null>(null);
  const [modalDecisaoPagamentoAberto, setModalDecisaoPagamentoAberto] = useState<boolean>(false);
  const [acaoDecisaoPagamentoCarregando, setAcaoDecisaoPagamentoCarregando] = useState<'pagar_agora' | 'acertar_na_loja' | 'pagar_na_entrega' | null>(null);
  const [erroDecisaoPagamento, setErroDecisaoPagamento] = useState<string | null>(null);
  const [formaPagamentoCatalogoEscolhida, setFormaPagamentoCatalogoEscolhida] = useState<string>('');
  const [pixCopiadoCheckout, setPixCopiadoCheckout] = useState<boolean>(false);
  const [comprovantePixCheckout, setComprovantePixCheckout] = useState<File | null>(null);
  const [saldoContaClienteReconciliado, setSaldoContaClienteReconciliado] = useState<number>(0);
  const [menuUsuarioAberto, setMenuUsuarioAberto] = useState<boolean>(false);
  const menuUsuarioRef = useRef<HTMLDivElement>(null);
  const menuUsuarioMobileRef = useRef<HTMLDivElement>(null);
  const pedidosProcessadosRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!loja?.id || !loja?.trabalha_com_agenda || !clienteSelecionado?.id) {
      setQtdAgendamentosFuturosCliente(0);
      return;
    }
    let ativo = true;
    agendamentoService
      .listarAgendamentosClienteCatalogo(
        loja.id,
        clienteSelecionado.id,
        clienteSelecionado.whatsapp || clienteSelecionado.telefone || null
      )
      .then((lista) => {
        if (!ativo) return;
        const fut = lista.filter(
          (a) =>
            a.status_agendamento !== 'concluido' &&
            a.status_agendamento !== 'cancelado' &&
            a.status_agendamento !== 'nao_compareceu'
        ).length;
        setQtdAgendamentosFuturosCliente(fut);
      })
      .catch(() => undefined);

    return () => {
      ativo = false;
    };
  }, [loja?.id, loja?.trabalha_com_agenda, clienteSelecionado?.id, clienteSelecionado?.whatsapp, clienteSelecionado?.telefone]);

  const atualizarDadosContaCliente = async () => {
    if (!loja?.id || !clienteSelecionado?.id) {
      setSaldoContaClienteReconciliado(0);
      return;
    }
    try {
      const [resCli, resumoCad] = await Promise.all([
        supabase
          .from('clientes')
          .select(SELECT_CLIENTE_PUBLICO)
          .eq('id', clienteSelecionado.id)
          .eq('loja_id', loja.id)
          .maybeSingle(),
        CadernetaService.obterResumoCliente(loja.id, clienteSelecionado.id)
      ]);
      if (resCli.data) {
        setClienteSelecionado(resCli.data as Cliente);
        try {
          sessionStorage.setItem(`hubi_cliente_catalogo_${slugKey}`, JSON.stringify(resCli.data));
        } catch {
          // ignore
        }
      }
      const saldoCad = Number(resumoCad?.saldoDevedor || resCli.data?.saldo_devedor_caderneta || 0);
      const saldoFiado = Number(resCli.data?.saldo_devedor_fiado || clienteSelecionado?.saldo_devedor_fiado || 0);
      setSaldoContaClienteReconciliado(Math.max(saldoCad, saldoFiado));
    } catch {
      // fallback silencioso
    }
  };

  useEffect(() => {
    if (loja?.id && clienteSelecionado?.id) {
      atualizarDadosContaCliente();
    } else {
      setSaldoContaClienteReconciliado(0);
    }
  }, [loja?.id, clienteSelecionado?.id]);

  useEffect(() => {
    if (!menuUsuarioAberto && !drawerMenuMobileAberto && !modalDadosLojaAberto) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (!menuUsuarioAberto) return;
      const target = event.target as Node;
      const clicouDesktop = Boolean(menuUsuarioRef.current?.contains(target));
      const clicouMobile = Boolean(menuUsuarioMobileRef.current?.contains(target));
      if (!clicouDesktop && !clicouMobile) {
        setMenuUsuarioAberto(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (overlayStackService.handleEscape()) {
          return;
        }
        setMenuUsuarioAberto(false);
        setDrawerMenuMobileAberto(false);
        setModalDadosLojaAberto(false);
      }
    };
    const handlePopstateOverlay = () => {
      overlayStackService.handlePopstate();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopstateOverlay);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopstateOverlay);
    };
  }, [menuUsuarioAberto, drawerMenuMobileAberto, modalDadosLojaAberto]);

  // Bloqueia o scroll do fundo quando o acompanhamento de pedido abre em overlay
  useEffect(() => {
    if (!pedidoAndamentoModalId) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [pedidoAndamentoModalId]);

  // Listener para sincronização e fechamento do modal de pedidos quando navegado a partir do tracking
  useEffect(() => {
    const handleMsg = (e: MessageEvent) => {
      if (e.data?.type === 'HUBI_FECHAR_MODAL_PEDIDOS') {
        setModalPedidosAberto(false);
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'hubi_fechar_pedidos_catalogo') {
        setModalPedidosAberto(false);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('message', handleMsg);
      window.addEventListener('storage', handleStorage);
      const urlParams = new URLSearchParams(window.location.search);
      if (urlParams.get('fechar_pedidos') === 'true') {
        setModalPedidosAberto(false);
      }
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('message', handleMsg);
        window.removeEventListener('storage', handleStorage);
      }
    };
  }, []);

  const [dadosContato, setDadosContato] = useState<DadosContatoCliente>(() => {
    if (typeof window === 'undefined') return { nome: '', telefone: '', telefoneIsWhatsapp: true };
    try {
      const salvo = sessionStorage.getItem(`hubi_contato_catalogo_${slugKey}`);
      if (salvo) return JSON.parse(salvo);
      const salvoCli = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
      if (salvoCli) {
        const c = JSON.parse(salvoCli);
        return {
          nome: c.nome || '',
          telefone: c.whatsapp || c.telefone || c.telefone2 || '',
          telefoneIsWhatsapp: c.telefone_is_whatsapp ?? true,
          telefone2: c.telefone2 || '',
          telefone2IsWhatsapp: c.telefone2_is_whatsapp ?? false,
          cpfCnpj: c.numero_documento || '',
          dataAniversario: c.data_aniversario || '',
          email: c.email || ''
        };
      }
    } catch {
      // Ignore
    }
    return {
      nome: '',
      telefone: '',
      telefoneIsWhatsapp: true
    };
  });
  const [dadosEndereco, setDadosEndereco] = useState<DadosEnderecoCliente>(() => {
    if (typeof window === 'undefined') {
      return { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', estado: '' };
    }
    try {
      const salvo = sessionStorage.getItem(`hubi_endereco_catalogo_${slugKey}`);
      if (salvo) return JSON.parse(salvo);
      const salvoCli = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
      if (salvoCli) {
        const c = JSON.parse(salvoCli);
        return {
          cep: c.endereco_cep || c.cep || '',
          rua: c.endereco_logradouro || c.rua || c.endereco || '',
          numero: c.endereco_numero || c.numero || '',
          complemento: c.endereco_complemento || c.complemento || '',
          bairro: c.endereco_bairro || c.bairro || '',
          cidade: c.endereco_cidade || c.cidade || '',
          estado: c.endereco_estado || c.estado || ''
        };
      }
    } catch {
      // Ignore
    }
    return {
      cep: '',
      rua: '',
      numero: '',
      complemento: '',
      bairro: '',
      cidade: '',
      estado: ''
    };
  });

  // Efeito de herança imediata e sincronização dos dados do cliente logado no carrinho e checkout
  useEffect(() => {
    if (!clienteSelecionado) return;

    if (clienteSelecionado.nome) {
      setNomeCliente(prev => prev || clienteSelecionado.nome || '');
    }
    const tel = clienteSelecionado.whatsapp || clienteSelecionado.telefone || clienteSelecionado.telefone2 || '';
    const telFormatado = formatarTelefoneInput(tel);
    if (telFormatado) {
      setWhatsappCliente(prev => prev || telFormatado);
    }

    setDadosContato(prev => ({
      nome: prev.nome || clienteSelecionado.nome || '',
      telefone: prev.telefone || telFormatado,
      telefoneIsWhatsapp: clienteSelecionado.telefone_is_whatsapp ?? prev.telefoneIsWhatsapp ?? true,
      telefone2: prev.telefone2 || (clienteSelecionado.telefone2 ? formatarTelefoneInput(clienteSelecionado.telefone2) : ''),
      telefone2IsWhatsapp: clienteSelecionado.telefone2_is_whatsapp ?? prev.telefone2IsWhatsapp ?? false,
      cpfCnpj: prev.cpfCnpj || clienteSelecionado.numero_documento || '',
      dataAniversario: prev.dataAniversario || clienteSelecionado.data_aniversario || '',
      email: prev.email || clienteSelecionado.email || ''
    }));

    const temEnderecoCli = Boolean(
      clienteSelecionado.endereco_cep || clienteSelecionado.cep ||
      clienteSelecionado.endereco_logradouro || clienteSelecionado.rua || clienteSelecionado.endereco
    );
    if (temEnderecoCli) {
      const endObj: DadosEnderecoCliente = {
        cep: clienteSelecionado.endereco_cep || clienteSelecionado.cep || '',
        rua: clienteSelecionado.endereco_logradouro || clienteSelecionado.rua || clienteSelecionado.endereco || '',
        numero: clienteSelecionado.endereco_numero || clienteSelecionado.numero || '',
        complemento: clienteSelecionado.endereco_complemento || clienteSelecionado.complemento || '',
        bairro: clienteSelecionado.endereco_bairro || clienteSelecionado.bairro || '',
        cidade: clienteSelecionado.endereco_cidade || clienteSelecionado.cidade || '',
        estado: clienteSelecionado.endereco_estado || clienteSelecionado.estado || ''
      };
      setDadosEndereco(prev => (prev.rua || prev.cep ? prev : endObj));

      const partes = [
        endObj.rua,
        endObj.numero ? `nº ${endObj.numero}` : '',
        endObj.complemento ? `(${endObj.complemento})` : '',
        endObj.bairro ? `- ${endObj.bairro}` : '',
        endObj.cidade,
        endObj.estado ? `/${endObj.estado}` : '',
        endObj.cep ? `• CEP: ${endObj.cep}` : ''
      ].filter(Boolean);
      const formatado = partes.join(' ');
      setEnderecoEntrega(prev => prev || formatado);
      cartContext?.setEnderecoEntrega(formatado);
      cartContext?.setDadosEndereco(endObj);
    }
  }, [clienteSelecionado]);

  const handleSelecionarCliente = (cliente: Cliente) => {
    logoutManualRef.current = false;
    try {
      sessionStorage.removeItem(`hubi_catalogo_logout_manual_${slugKey}`);
    } catch {
      // Ignore
    }
    setClienteSelecionado(cliente);
    try {
      sessionStorage.setItem(`hubi_cliente_catalogo_${slugKey}`, JSON.stringify(cliente));
      localStorage.setItem(`hubi_cliente_catalogo_${slugKey}`, JSON.stringify(cliente));
      cartContext?.setClienteSelecionado(cliente);
    } catch {
      // Ignore
    }
    setNomeCliente(cliente.nome || '');
    const tel = cliente.whatsapp || cliente.telefone || cliente.telefone2 || '';
    setWhatsappCliente(tel);

    const novoContato: DadosContatoCliente = {
      nome: cliente.nome || '',
      telefone: tel,
      telefoneIsWhatsapp: cliente.telefone_is_whatsapp ?? true,
      telefone2: cliente.telefone2 || '',
      telefone2IsWhatsapp: cliente.telefone2_is_whatsapp ?? false,
      cpfCnpj: cliente.numero_documento || '',
      dataAniversario: cliente.data_aniversario || '',
      email: cliente.email || ''
    };
    setDadosContato(novoContato);

    const endObj: DadosEnderecoCliente = {
      cep: cliente.endereco_cep || cliente.cep || '',
      rua: cliente.endereco_logradouro || cliente.rua || cliente.endereco || '',
      numero: cliente.endereco_numero || cliente.numero || '',
      complemento: cliente.endereco_complemento || cliente.complemento || '',
      bairro: cliente.endereco_bairro || cliente.bairro || '',
      cidade: cliente.endereco_cidade || cliente.cidade || '',
      estado: cliente.endereco_estado || cliente.estado || ''
    };
    setDadosEndereco(endObj);

    const partes = [
      endObj.rua,
      endObj.numero ? `nº ${endObj.numero}` : '',
      endObj.complemento ? `(${endObj.complemento})` : '',
      endObj.bairro ? `- ${endObj.bairro}` : '',
      endObj.cidade,
      endObj.estado ? `/${endObj.estado}` : '',
      endObj.cep ? `• CEP: ${endObj.cep}` : ''
    ].filter(Boolean);

    const formatado = partes.join(' ');
    setEnderecoEntrega(formatado);

    try {
      sessionStorage.setItem(`hubi_contato_catalogo_${slugKey}`, JSON.stringify(novoContato));
      sessionStorage.setItem(`hubi_nome_cliente_catalogo_${slugKey}`, cliente.nome || '');
      sessionStorage.setItem(`hubi_whatsapp_cliente_catalogo_${slugKey}`, tel);
      sessionStorage.setItem(`hubi_endereco_catalogo_${slugKey}`, JSON.stringify(endObj));
      sessionStorage.setItem(`hubi_endereco_formatado_catalogo_${slugKey}`, formatado);
      cartContext?.setEnderecoEntrega(formatado);
      cartContext?.setDadosEndereco(endObj);
    } catch {
      // Ignore
    }
  };

  const limparSessaoLocalCliente = useCallback(async (abrirOnboarding: boolean) => {
    carrinhoRemotoCarregadoRef.current = false;
    logoutManualRef.current = true;
    try {
      sessionStorage.setItem(`hubi_catalogo_logout_manual_${slugKey}`, 'true');
    } catch {
      // Ignore
    }

    // Fechar todos os modais secundários e menu de conta
    setMenuUsuarioAberto(false);
    setDrawerMenuMobileAberto(false);
    setModalDadosLojaAberto(false);
    setModalContatoAberto(false);
    setModalEnderecoAberto(false);
    setModalPedidosAberto(false);
    setModalFavoritosAberto(false);
    setModalNotificacoesAberto(false);

    // Item 5: Limpeza total e mandatória do carrinho na sessão ao sair
    setCarrinho([]);
    setPedidoEntrega(null);
    setCupomAplicado(null);
    setDescontoCupom(0);
    setFreteGratisCupom(false);
    setCodigoCupomInput('');
    setMensagemCupom(null);
    setObservacoes('');
    cartContext?.limparCarrinho();

    const cliIdAnterior = clienteSelecionado?.id;
    setClienteSelecionado(null);
    setDadosContato({ nome: '', telefone: '', telefoneIsWhatsapp: true });
    setNomeCliente('');
    setWhatsappCliente('');
    setFavoritosIds(new Set());
    setContagemNotificacoesNaoLidas(0);

    try {
      sessionStorage.removeItem(`hubi_cliente_catalogo_${slugKey}`);
      localStorage.removeItem(`hubi_cliente_catalogo_${slugKey}`);
      sessionStorage.removeItem(`hubi_contato_catalogo_${slugKey}`);
      sessionStorage.removeItem(`hubi_nome_cliente_catalogo_${slugKey}`);
      sessionStorage.removeItem(`hubi_whatsapp_cliente_catalogo_${slugKey}`);
      sessionStorage.removeItem(`hubi_endereco_catalogo_${slugKey}`);
      sessionStorage.removeItem(`hubi_endereco_formatado_catalogo_${slugKey}`);
      sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
      if (cliIdAnterior) {
        sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_${cliIdAnterior}`);
      }
      sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_visitante`);
      localStorage.removeItem('hubi_oauth_catalogo_login');
      localStorage.removeItem('hubi_oauth_catalogo_slug');
      cartContext?.setClienteSelecionado(null);

      // Desconectar sessão se foi login de cliente OAuth
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        await supabase.auth.signOut({ scope: 'local' });
      }
    } catch {
      // Ignore
    }

    // Item 1: Abrir imediatamente a Área do Cliente (Boas-vindas / Login) para feedback claro de saída
    if (abrirOnboarding) {
      setModalOnboardingMotivo('geral');
      setModalOnboardingAberto(true);
    }
  }, [clienteSelecionado?.id, slugKey, cartContext]);

  const handleLogoutCliente = async () => {
    await limparSessaoLocalCliente(true);
  };

  const handleToggleFavorito = async (produtoId: string) => {
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('favoritos');
      setModalOnboardingAberto(true);
      return;
    }
    if (!loja?.id) return;

    const eraFavorito = favoritosIds.has(produtoId);
    setFavoritosIds((prev) => {
      const next = new Set(prev);
      if (eraFavorito) next.delete(produtoId);
      else next.add(produtoId);
      return next;
    });

    try {
      await ClienteCatalogoService.alternarFavorito(loja.id, clienteSelecionado.id, produtoId);
    } catch (err) {
      console.warn('Erro ao alternar favorito:', err);
      // Reverte estado em caso de falha
      setFavoritosIds((prev) => {
        const next = new Set(prev);
        if (eraFavorito) next.add(produtoId);
        else next.delete(produtoId);
        return next;
      });
    }
  };

  // Carregar favoritos e notificações do cliente autenticado
  useEffect(() => {
    let ativo = true;
    async function carregarDadosCliente() {
      if (!loja?.id || !clienteSelecionado?.id) {
        if (ativo) {
          setFavoritosIds(new Set());
          setContagemNotificacoesNaoLidas(0);
        }
        return;
      }
      try {
        const [favs, notifs] = await Promise.all([
          ClienteCatalogoService.listarFavoritosIds(loja.id, clienteSelecionado.id),
          ClienteCatalogoService.listarNotificacoes(loja.id, clienteSelecionado.id)
        ]);
        if (ativo) {
          setFavoritosIds(favs);
          setContagemNotificacoesNaoLidas(notifs.filter((n) => !n.lida).length);
        }
      } catch (err) {
        console.warn('Erro ao carregar dados da Área do Cliente:', err);
      }
    }
    carregarDadosCliente();
    return () => {
      ativo = false;
    };
  }, [loja?.id, clienteSelecionado?.id]);

  const obterChaveProdutoVariacaoCarrinho = (item: Partial<ItemCarrinhoPublico> & { produto_id?: string | null; variacao_id?: string | null }): string => {
    const prodId = String(item?.produto?.id || item?.produto_id || '').trim().toLowerCase();
    const varId = String(item?.variacao?.id || item?.variacao_id || '').trim().toLowerCase();
    return `${prodId}::${varId}`;
  };

  const itemCarrinhoPossuiAgendamento = (item: Partial<ItemCarrinhoPublico>): boolean => {
    const ag = item?.agendamento;
    return Boolean(ag && (ag.data_agendamento || ag.hora_inicio || ag.profissional_nome));
  };

  const lerCarrinhoSessionStorageSincrono = (slugBase: string, cliId?: string | null): ItemCarrinhoPublico[] => {
    if (typeof window === 'undefined') return [];
    const chavesCandidatas = [
      cliId ? `hubi_carrinho_catalogo_${slugBase}_${cliId}` : null,
      `hubi_carrinho_catalogo_${slugBase}`,
      `hubi_carrinho_catalogo_${slugBase}_visitante`
    ].filter((k): k is string => Boolean(k));

    let melhorLista: ItemCarrinhoPublico[] = [];
    for (const chave of chavesCandidatas) {
      try {
        const salvo = sessionStorage.getItem(chave);
        if (!salvo) continue;
        const parsed = JSON.parse(salvo);
        if (!Array.isArray(parsed) || parsed.length === 0) continue;
        const temAgendamento = parsed.some((it) => itemCarrinhoPossuiAgendamento(it));
        const melhorTemAgendamento = melhorLista.some((it) => itemCarrinhoPossuiAgendamento(it));
        if (
          (temAgendamento && !melhorTemAgendamento) ||
          (temAgendamento === melhorTemAgendamento && parsed.length > melhorLista.length)
        ) {
          melhorLista = parsed as ItemCarrinhoPublico[];
        }
      } catch {
        // Ignora entrada corrompida no sessionStorage
      }
    }
    return melhorLista;
  };

  const mesclarCarrinhoSemDuplicidade = (
    itensRemotos: ItemCarrinhoPublico[],
    itensLocais: ItemCarrinhoPublico[]
  ): ItemCarrinhoPublico[] => {
    const agendadosPorChave = new Map<string, ItemCarrinhoPublico[]>();
    const crusLocaisPorChave = new Map<string, ItemCarrinhoPublico>();

    for (const it of itensLocais) {
      const chave = obterChaveProdutoVariacaoCarrinho(it);
      if (chave === '::') continue;
      if (itemCarrinhoPossuiAgendamento(it)) {
        const lista = agendadosPorChave.get(chave) || [];
        const jaExisteMesmoId = lista.some((x) => x.id === it.id);
        if (!jaExisteMesmoId) {
          lista.push(it);
          agendadosPorChave.set(chave, lista);
        }
      } else if (!crusLocaisPorChave.has(chave)) {
        crusLocaisPorChave.set(chave, it);
      }
    }

    const resultado: ItemCarrinhoPublico[] = [];
    const chavesEmitidas = new Set<string>();

    // Percorre na ordem do banco, SUBSTITUINDO qualquer item remoto cru (1 un) pelo agendado (1 vaga) no mesmo lugar
    for (const itDb of itensRemotos) {
      const chaveDb = obterChaveProdutoVariacaoCarrinho(itDb);
      if (chaveDb === '::' || chavesEmitidas.has(chaveDb)) continue;
      chavesEmitidas.add(chaveDb);

      const agendados = agendadosPorChave.get(chaveDb);
      if (agendados && agendados.length > 0) {
        resultado.push(...agendados);
        continue;
      }

      const localCru = crusLocaisPorChave.get(chaveDb);
      if (localCru) {
        resultado.push(localCru);
        continue;
      }

      resultado.push(itDb);
    }

    // Acrescenta apenas itens locais que ainda não constavam no banco (sem duplicar agendados nem crus)
    for (const it of itensLocais) {
      const chave = obterChaveProdutoVariacaoCarrinho(it);
      if (chave === '::' || chavesEmitidas.has(chave)) continue;
      chavesEmitidas.add(chave);

      const agendados = agendadosPorChave.get(chave);
      if (agendados && agendados.length > 0) {
        resultado.push(...agendados);
      } else {
        resultado.push(it);
      }
    }

    return resultado;
  };

  // Sincronizar carrinho relacional do cliente autenticado com o Supabase
  useEffect(() => {
    let ativo = true;
    async function carregarCarrinhoRemoto() {
      if (!loja?.id || !clienteSelecionado?.id || produtos.length === 0) return;
      if (carrinhoRemotoCarregadoRef.current) return;

      const slugEfetivo =
        slug ||
        loja?.slug_catalogo ||
        (typeof window !== 'undefined'
          ? window.location.pathname.replace(/\/+$/, '').split('/').pop() || 'default'
          : 'default');
      // Leitura síncrona imediata do sessionStorage antes da chamada assíncrona ao Supabase
      const itensSessionAntesFetch = lerCarrinhoSessionStorageSincrono(slugEfetivo, clienteSelecionado.id);

      try {
        const itensSalvos = await ClienteCatalogoService.listarCarrinho(loja.id, clienteSelecionado.id);
        if (!ativo) return;

        carrinhoRemotoCarregadoRef.current = true;

        if (itensSalvos && itensSalvos.length > 0) {
          const itensReconstruidos: ItemCarrinhoPublico[] = [];
          const chavesRemotas = new Set<string>();
          for (const itemDb of itensSalvos) {
            const prod = produtos.find((p) => p.id === itemDb.produto_id);
            if (!prod) continue;
            const chaveDb = `${prod.id}::${itemDb.variacao_id || ''}`;
            if (chavesRemotas.has(chaveDb)) continue;
            chavesRemotas.add(chaveDb);
            const variacao = itemDb.variacao_id ? prod.variacoes?.find((v) => v.id === itemDb.variacao_id) || null : null;
            itensReconstruidos.push({
              id: itemDb.variacao_id ? `${prod.id}-${itemDb.variacao_id}` : prod.id,
              produto: prod,
              variacao,
              quantidade: Number(itemDb.quantidade) || 1
            });
          }

          // Fonte única de verdade para cliente logado: substitui pelo estado do banco (sem somar sessionStorage)
          if (itensReconstruidos.length > 0) {
            setCarrinho((prev) => {
              const agendadosEmMemoria = prev.filter((it) => itemCarrinhoPossuiAgendamento(it));
              return mesclarCarrinhoSemDuplicidade(itensReconstruidos, agendadosEmMemoria);
            });
          }
        } else if (itensAdicionadosAntesSyncRef.current) {
          // Usuário adicionou item ativamente nesta sessão antes da resposta remota terminar
          const itensSessionAgora = lerCarrinhoSessionStorageSincrono(slugEfetivo, clienteSelecionado.id);
          const locaisSemDup = mesclarCarrinhoSemDuplicidade([], [...itensSessionAgora, ...itensSessionAntesFetch]);
          if (locaisSemDup.length > 0) {
            setCarrinho(locaisSemDup);
            const itensFormatados = locaisSemDup.map((item) => ({
              produto_id: item.produto.id,
              variacao_id: item.variacao?.id || null,
              quantidade: item.quantidade
            }));
            await ClienteCatalogoService.salvarCarrinho(loja.id, clienteSelecionado.id, itensFormatados);
          }
        } else {
          // Banco está vazio e nenhum item foi adicionado nesta sessão: limpa storage antigo para não ressuscitar pedidos concluídos
          try {
            sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugEfetivo}`);
            sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugEfetivo}_${clienteSelecionado.id}`);
            sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugEfetivo}_visitante`);
            localStorage.removeItem(`hubi_carrinho_catalogo_${slugEfetivo}`);
            localStorage.removeItem(`hubi_carrinho_catalogo_${slugEfetivo}_${clienteSelecionado.id}`);
            localStorage.removeItem(`hubi_carrinho_catalogo_${slugEfetivo}_visitante`);
          } catch {}
          setCarrinho([]);
        }
      } catch (err) {
        console.warn('Erro ao carregar carrinho relacional:', err);
      }
    }

    carregarCarrinhoRemoto();

    return () => {
      ativo = false;
    };
  }, [loja?.id, clienteSelecionado?.id, produtos]);

  // Sincronizar alterações do carrinho no banco relacional do Supabase (debounce 500ms)
  useEffect(() => {
    if (!loja?.id || !clienteSelecionado?.id) return;
    if (!carrinhoRemotoCarregadoRef.current) return;

    if (salvarCarrinhoTimerRef.current) {
      clearTimeout(salvarCarrinhoTimerRef.current);
      salvarCarrinhoTimerRef.current = null;
    }

    salvarCarrinhoTimerRef.current = setTimeout(() => {
      salvarCarrinhoTimerRef.current = null;
      const itensFormatados = carrinho.map((item) => ({
        produto_id: item.produto.id,
        variacao_id: item.variacao?.id || null,
        quantidade: item.quantidade
      }));
      ClienteCatalogoService.salvarCarrinho(loja.id, clienteSelecionado.id, itensFormatados);
    }, 500);

    return () => {
      if (salvarCarrinhoTimerRef.current) {
        clearTimeout(salvarCarrinhoTimerRef.current);
        salvarCarrinhoTimerRef.current = null;
      }
    };
  }, [carrinho, loja?.id, clienteSelecionado?.id]);

  // Garante disparo imediato de onboarding se o visitante abrir o catálogo anônimo (dispensa se houver deep link de pagamento de pedido)
  useEffect(() => {
    const temPagarPedido = Boolean(searchParams.get('pagar_pedido') || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('pagar_pedido')));
    if (!carregando && loja?.id && !clienteSelecionado?.id && !temPagarPedido) {
      setModalOnboardingMotivo('geral');
      setModalOnboardingAberto(true);
    }
  }, [carregando, loja?.id, clienteSelecionado?.id, searchParams]);

  const handleSalvarContato = (novosDados: DadosContatoCliente) => {
    const telMascarado = formatarTelefoneInput(novosDados.telefone);
    const tel2Mascarado = novosDados.telefone2 ? formatarTelefoneInput(novosDados.telefone2) : undefined;
    const dadosHigienizados: DadosContatoCliente = {
      ...novosDados,
      telefone: telMascarado || novosDados.telefone,
      telefone2: tel2Mascarado
    };
    const telDdi = normalizarTelefoneComDDI(novosDados.telefone);
    const tel2Ddi = novosDados.telefone2 ? normalizarTelefoneComDDI(novosDados.telefone2) : undefined;

    setDadosContato(dadosHigienizados);
    setNomeCliente(dadosHigienizados.nome);
    setWhatsappCliente(dadosHigienizados.telefone);

    try {
      sessionStorage.setItem(`hubi_contato_catalogo_${slugKey}`, JSON.stringify(dadosHigienizados));
      sessionStorage.setItem(`hubi_nome_cliente_catalogo_${slugKey}`, dadosHigienizados.nome);
      sessionStorage.setItem(`hubi_whatsapp_cliente_catalogo_${slugKey}`, dadosHigienizados.telefone);
    } catch (e) {
      console.warn('Erro ao salvar contato no sessionStorage:', e);
    }

    if (clienteSelecionado) {
      const cliAtualizado: Cliente = {
        ...clienteSelecionado,
        nome: dadosHigienizados.nome,
        telefone: telDdi || dadosHigienizados.telefone,
        whatsapp: telDdi || dadosHigienizados.telefone,
        telefone_is_whatsapp: dadosHigienizados.telefoneIsWhatsapp,
        telefone2: tel2Ddi || tel2Mascarado,
        telefone2_is_whatsapp: dadosHigienizados.telefone2IsWhatsapp,
        numero_documento: dadosHigienizados.cpfCnpj,
        data_aniversario: dadosHigienizados.dataAniversario,
        email: dadosHigienizados.email
      };
      setClienteSelecionado(cliAtualizado);
      try {
        sessionStorage.setItem(`hubi_cliente_catalogo_${slugKey}`, JSON.stringify(cliAtualizado));
        cartContext?.setClienteSelecionado(cliAtualizado);
      } catch {
        // Ignore
      }
    }
  };

  const handleSalvarEndereco = (novosDados: DadosEnderecoCliente, formatado: string) => {
    setDadosEndereco(novosDados);
    setEnderecoEntrega(formatado);

    try {
      sessionStorage.setItem(`hubi_endereco_catalogo_${slugKey}`, JSON.stringify(novosDados));
      sessionStorage.setItem(`hubi_endereco_formatado_catalogo_${slugKey}`, formatado);
    } catch (e) {
      console.warn('Erro ao salvar endereco no sessionStorage:', e);
    }

    if (clienteSelecionado) {
      const cliAtualizado: Cliente = {
        ...clienteSelecionado,
        endereco_cep: novosDados.cep,
        endereco_logradouro: novosDados.rua,
        endereco_numero: novosDados.numero,
        endereco_complemento: novosDados.complemento,
        endereco_bairro: novosDados.bairro,
        endereco_cidade: novosDados.cidade,
        endereco_estado: novosDados.estado,
        cep: novosDados.cep,
        rua: novosDados.rua,
        numero: novosDados.numero,
        complemento: novosDados.complemento,
        bairro: novosDados.bairro,
        cidade: novosDados.cidade,
        estado: novosDados.estado
      };
      setClienteSelecionado(cliAtualizado);
      try {
        sessionStorage.setItem(`hubi_cliente_catalogo_${slugKey}`, JSON.stringify(cliAtualizado));
        cartContext?.setClienteSelecionado(cliAtualizado);
      } catch {
        // Ignore
      }
    }

    try {
      cartContext?.setEnderecoEntrega(formatado);
      cartContext?.setDadosEndereco(novosDados);
    } catch {
      // Ignore
    }
  };

  const handleClienteAtualizadoPelaRubi = async (dados: { nome?: string; telefone?: string; endereco?: string }) => {
    if (dados.nome) {
      setNomeCliente(dados.nome);
      setDadosContato(prev => ({ ...prev, nome: dados.nome! }));
    }
    if (dados.telefone) {
      const telMascara = formatarTelefoneInput(dados.telefone);
      setWhatsappCliente(telMascara);
      setDadosContato(prev => ({ ...prev, telefone: telMascara, telefoneIsWhatsapp: true }));
    }
    if (dados.endereco) {
      setEnderecoEntrega(dados.endereco);
      setDadosEndereco(prev => ({ ...prev, rua: dados.endereco! }));
    }

    if (loja?.id && (dados.nome || nomeCliente)) {
      const nomeFinal = (dados.nome || nomeCliente).trim();
      const validacaoTelRubi = validarENormalizarCelularBrasil(dados.telefone || whatsappCliente || '');
      const telFinal = validacaoTelRubi.valido ? validacaoTelRubi.telefone13 : '';
      const endFinal = (dados.endereco || enderecoEntrega || '').trim();

      if (nomeFinal && (telFinal || clienteSelecionado?.id)) {
        try {
          const { data: rpcCli, error: rpcCliErr } = await supabase.rpc('salvar_cliente_catalogo', {
            p_loja_id: loja.id,
            p_nome: nomeFinal,
            p_telefone: telFinal || null,
            p_email: dadosContato.email?.trim() || null,
            p_cpf_cnpj: dadosContato.cpfCnpj?.trim() || null,
            p_aniversario: dadosContato.dataAniversario || null,
            p_endereco: endFinal || null,
            p_cliente_id: clienteSelecionado?.id || null
          });

          if (!rpcCliErr && rpcCli?.sucesso && rpcCli?.cliente_id) {
            if (rpcCli.cliente) setClienteSelecionado(rpcCli.cliente);
          } else if (rpcCli && rpcCli.sucesso === false) {
            logger.error(
              'CatalogoPublico',
              'salvar_cliente_catalogo_rubi',
              `${rpcCli.detalhe_erro || rpcCli.erro || 'Falha ao salvar cliente'} | constraint=${rpcCli.constraint_nome || 'n/a'} | tem_cliente_id=${Boolean(clienteSelecionado?.id)}`,
              {
                loja_id: loja.id,
                codigo_erro: rpcCli.codigo_erro || 'RPC_SALVAR_CLIENTE_FALSE'
              }
            );
          } else if (rpcCliErr && rpcCliErr.code !== 'PGRST202' && rpcCliErr.code !== '42883') {
            logger.error('CatalogoPublico', 'salvar_cliente_catalogo_rubi_rpc', rpcCliErr, {
              loja_id: loja.id,
              codigo_erro: rpcCliErr.code || null
            });
          } else if (
            !clienteSelecionado?.id &&
            telFinal &&
            rpcCliErr &&
            (rpcCliErr.code === 'PGRST202' || rpcCliErr.code === '42883')
          ) {
            const { data: novoCli } = await supabase
              .from('clientes')
              .insert([{
                loja_id: loja.id,
                nome: nomeFinal,
                telefone: telFinal,
                whatsapp: telFinal,
                endereco_principal: endFinal || null,
                tabela_preco_padrao: 'varejo'
              }])
              .select()
              .single();
            if (novoCli) {
              setClienteSelecionado(novoCli);
            }
          }
        } catch (err) {
          console.warn('Não foi possível sincronizar cliente detectado pela Rubi:', err);
        }
      }
    }
  };

  // Estados de Cupom de Desconto
  const [codigoCupomInput, setCodigoCupomInput] = useState<string>('');
  const [cupomAplicado, setCupomAplicado] = useState<Cupom | null>(null);
  const [descontoCupom, setDescontoCupom] = useState<number>(0);
  const [freteGratisCupom, setFreteGratisCupom] = useState<boolean>(false);
  const [validandoCupom, setValidandoCupom] = useState<boolean>(false);
  const [mensagemCupom, setMensagemCupom] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    const carregarCatalogo = async () => {
      try {
        setCarregando(true);
        let query = supabase.from('lojas').select(SELECT_LOJA_PUBLICA);
        if (slug && slug.trim()) {
          const termo = slug.trim();
          const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(termo);
          if (isUUID) {
            query = query.or(`slug_catalogo.ilike.${termo},id.eq.${termo}`);
          } else {
            query = query.ilike('slug_catalogo', termo);
          }
        }
        const { data: lojas, error: erroLoja } = await query.limit(1);
        if (erroLoja) {
          logger.error('CatalogoPublico', 'buscar_loja', erroLoja);
        }

        if (lojas && lojas.length > 0) {
          const l = lojas[0];
          l.frete_gratis_ativo = Boolean(l.frete_gratis_ativo);
          l.frete_gratis_valor_minimo = Number(l.frete_gratis_valor_minimo || 0);
          l.retirada_loja_ativa = Boolean(l.retirada_loja_ativa);
          l.aceita_pagamento_na_entrega = l.aceita_pagamento_na_entrega === true;
          setLoja(l as unknown as Loja);
          logger.definirContexto({ lojaId: l.id });

          try {
            const { data: resEstoque } = await supabase.rpc('obter_estoque_reservado_pre_venda', {
              p_loja_id: l.id
            });
            if (Array.isArray(resEstoque)) {
              const mapaRes = new Map<string, number>();
              for (const row of resEstoque as Array<{ produto_id?: string; quantidade_reservada?: number }>) {
                if (row?.produto_id) {
                  mapaRes.set(row.produto_id, Number(row.quantidade_reservada || 0));
                }
              }
              setEstoqueReservadoPreVenda(mapaRes);
            }
          } catch {
            // Não bloqueia carregamento do catálogo
          }

          // Hidrata imediatamente as configurações consolidadas de frete
          try {
            const confFrete = await ShippingOrchestrator.buscarConfigLoja(l.id);
            if (confFrete) {
              setConfigShippingLoja(confFrete);
              cartContext?.setConfigFrete({
                frete_gratis_ativo: confFrete.frete_gratis_ativo,
                frete_gratis_valor_minimo: confFrete.frete_gratis_valor_minimo,
                retirada_loja_ativa: confFrete.retirada_loja_ativa
              });
              console.log('Configs Frete Carregadas:', {
                frete_gratis_ativo: confFrete.frete_gratis_ativo,
                frete_gratis_valor_minimo: confFrete.frete_gratis_valor_minimo
              });
            } else {
              cartContext?.setConfigFrete({
                frete_gratis_ativo: l.frete_gratis_ativo,
                frete_gratis_valor_minimo: l.frete_gratis_valor_minimo,
                retirada_loja_ativa: l.retirada_loja_ativa
              });
              console.log('Configs Frete Carregadas:', {
                frete_gratis_ativo: l.frete_gratis_ativo,
                frete_gratis_valor_minimo: l.frete_gratis_valor_minimo
              });
            }
          } catch (eFrete) {
            console.warn('[CatalogoPublico] Falha ao carregar frete consolidado:', eFrete);
            console.log('Configs Frete Carregadas:', {
              frete_gratis_ativo: l.frete_gratis_ativo,
              frete_gratis_valor_minimo: l.frete_gratis_valor_minimo
            });
          }

          const simLoja = l.configuracoes_extras?.simulacao_data_operacao;
          if (simLoja?.ativa && simLoja?.dataYMD) {
            definirDataOperacao(simLoja.dataYMD, simLoja.horaHM);
          }

          // Configuração de exibição inicial
          const catConfig = l.configuracoes_extras?.catalogo;
          if (catConfig?.modo_exibicao) {
            setModoExibicaoPublico(catConfig.modo_exibicao);
          }

          let prods: any[] | null = null;
          const resProds = await supabase
            .from('produtos')
            .select(SELECT_PRODUTO_CATALOGO_COM_VARIACOES)
            .eq('loja_id', l.id)
            .eq('exibir_catalogo', true)
            .eq('ativo', true)
            .or('exclusivo_combo.is.null,exclusivo_combo.eq.false');

          if (
            resProds.error &&
            (resProds.error.message?.includes('exclusivo_combo') ||
              resProds.error.message?.includes('imagem_url') ||
              resProds.error.message?.includes('imagens_urls'))
          ) {
            const selectProdFallback = resProds.error.message?.includes('exclusivo_combo')
              ? SELECT_PRODUTO_PUBLICO.replace(', exclusivo_combo', '')
              : SELECT_PRODUTO_PUBLICO;
            let selectVarFallback = SELECT_VARIACAO_PUBLICA;
            if (resProds.error.message?.includes('imagens_urls')) {
              selectVarFallback = selectVarFallback.replace(', imagens_urls', '');
            }
            if (resProds.error.message?.includes('imagem_url')) {
              selectVarFallback = selectVarFallback.replace(', imagem_url', '');
            }
            const resFallback = await supabase
              .from('produtos')
              .select(`${selectProdFallback}, variacoes:variacoes_produto(${selectVarFallback})`)
              .eq('loja_id', l.id)
              .eq('exibir_catalogo', true)
              .eq('ativo', true);
            prods = resFallback.data;
          } else {
            prods = resProds.data;
          }

          if (prods) {
            const shieldCfg = loadShieldConfig();
            const produtosSeguros = filterOutCanaryItems(
              prods as unknown as Produto[],
              l.id,
              shieldCfg.secretSeed
            ).filter((p) => p.exclusivo_combo !== true);
            setProdutos(produtosSeguros);

            const comboIds = produtosSeguros.filter((p) => p.eh_combo).map((p) => p.id);
            if (comboIds.length > 0) {
              try {
                const mapaCombos = await comboService.listarItensCombosLoja(l.id, comboIds, { publico: true });
                setItensComboPorProduto(mapaCombos);
              } catch {
                setItensComboPorProduto(new Map());
              }
            } else {
              setItensComboPorProduto(new Map());
            }
          }

          const { data: cats } = await supabase
            .from('categorias')
            .select(SELECT_CATEGORIA_PUBLICA)
            .eq('loja_id', l.id)
            .eq('ativo', true)
            .order('ordem_exibicao');
          if (cats) setCategorias(cats);

          if (l.modo_exibicao_catalogo === 'apresentacao' && l.lp_mostrar_equipe !== false) {
            const { data: profs } = await supabase
              .from('usuarios_loja')
              .select(SELECT_PROFISSIONAL_PUBLICO)
              .eq('loja_id', l.id)
              .eq('ativo', true)
              .eq('presta_servicos', true)
              .order('nome_completo', { ascending: true });
            if (profs) {
              setProfissionaisEquipe(profs as unknown as UsuarioLoja[]);
            }
          } else {
            setProfissionaisEquipe([]);
          }

          const { data: fretes } = await supabase
            .from('formas_entrega')
            .select(SELECT_FORMA_ENTREGA_PUBLICA)
            .eq('loja_id', l.id)
            .eq('ativo', true);
          if (fretes) {
            setFormasEntrega(fretes);
            if (fretes.length > 0) setFormaEntregaEscolhida(fretes[0]);
          }
        }
      } catch (err) {
        logger.error('CatalogoPublico', 'carregar_catalogo', err);
      } finally {
        setCarregando(false);
      }
    };

    carregarCatalogo();
  }, [slug]);

  // Função para higienizar a URL removendo ?pagar_pedido após encerramento ou conclusão
  const limparParametroPagarPedido = useCallback(() => {
    setPedidoIdPendentePagar(null);
    try {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (next.has('pagar_pedido')) {
          next.delete('pagar_pedido');
          return next;
        }
        return prev;
      }, { replace: true });
    } catch {
      // Ignore
    }

    if (typeof window !== 'undefined' && window.location) {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('pagar_pedido')) {
          url.searchParams.delete('pagar_pedido');
          window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : ''));
        }
      } catch {
        // Ignore
      }
    }
  }, [setSearchParams]);

  // Função reutilizável para carregar o pedido pesado e abrir o modal de pagamento
  const carregarPedidoParaPagamento = useCallback(async (pagarPedidoId: string) => {
    if (!pagarPedidoId || !loja?.id) return;

    try {
      let ped: any = null;

      // 1. Tentar via RPC oficial com SECURITY DEFINER (compatível com anon e authenticated)
      try {
        const { data, error } = await supabase.rpc('obter_pedido_para_pagamento_catalogo', {
          p_pedido_id: pagarPedidoId,
          p_slug_catalogo: slug || loja.slug_catalogo || loja.id
        });

        if (!error && data?.sucesso && data?.pedido) {
          ped = data.pedido;
        } else if (error) {
          console.warn('[CatalogoPublico] RPC obter_pedido_para_pagamento_catalogo retornou aviso:', error);
        }
      } catch (rpcErr) {
        console.warn('[CatalogoPublico] Erro na chamada RPC:', rpcErr);
      }

      // 2. Fallback resiliente: busca direta na tabela pedidos com relações estruturadas
      if (!ped) {
        const { data: pedDb, error: pedErr } = await supabase
          .from('pedidos')
          .select(`
            ${SELECT_PEDIDO_PUBLICO},
            cliente:clientes(${SELECT_CLIENTE_PUBLICO}),
            itens:itens_pedido(${SELECT_ITEM_PEDIDO_PUBLICO}),
            pedido_entregas:pedido_entregas(${SELECT_PEDIDO_ENTREGA_PUBLICO}),
            pagamentos_previstos:pedidos_pagamentos_previstos(${SELECT_PAGAMENTO_PREVISTO_PUBLICO})
          `)
          .eq('id', pagarPedidoId)
          .eq('loja_id', loja.id)
          .maybeSingle();

        if (pedErr) {
          console.warn('[CatalogoPublico] Busca direta de pedido falhou:', pedErr);
        } else if (pedDb) {
          ped = pedDb;
        }
      }

      if (!ped) {
        console.warn('[CatalogoPublico] Pedido para pagamento não localizado por nenhum método.');
        return;
      }

      // 3. Normalizar itens e entregas
      if (!ped.itens && ped.itens_pedido) {
        ped.itens = ped.itens_pedido;
      }
      if (!ped.pedido_entrega && ped.pedido_entregas) {
        ped.pedido_entrega = Array.isArray(ped.pedido_entregas) ? ped.pedido_entregas[0] : ped.pedido_entregas;
      }

      // 4. Blindagem contra sessão cruzada (?pagar_pedido=):
      // compara cliente_id (e telefone normalizado como fallback) da sessão local com o pedido
      let cliSessaoSalvo: any = null;
      try {
        const rawCli =
          sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) ||
          localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
        if (rawCli) cliSessaoSalvo = JSON.parse(rawCli);
      } catch {
        cliSessaoSalvo = null;
      }

      const clienteIdSessao = clienteSelecionado?.id || cliSessaoSalvo?.id || null;
      const telSessaoNorm = normalizarTelefoneComDDI(
        clienteSelecionado?.whatsapp ||
          clienteSelecionado?.telefone ||
          cliSessaoSalvo?.whatsapp ||
          cliSessaoSalvo?.telefone ||
          whatsappCliente ||
          ''
      );
      const clienteIdPedido = ped.cliente_id || ped.cliente?.id || null;
      const telPedidoNorm = normalizarTelefoneComDDI(
        ped.cliente?.whatsapp ||
          ped.cliente?.telefone ||
          ped.cliente_telefone_avulso ||
          ''
      );

      const temSessaoLocal = Boolean(clienteIdSessao || telSessaoNorm);
      const sessaoOutroCliente =
        temSessaoLocal &&
        (clienteIdSessao && clienteIdPedido
          ? clienteIdSessao !== clienteIdPedido
          : telSessaoNorm && telPedidoNorm
            ? telSessaoNorm !== telPedidoNorm
            : Boolean(clienteIdSessao));

      if (sessaoOutroCliente) {
        await limparSessaoLocalCliente(false);
      }

      // Mantém dados do cliente apenas no objeto do pedido para o modal de pagamento,
      // sem autenticar automaticamente via URL (evita login sem senha).
      if (!ped.cliente && ped.cliente_id) {
        const { data: cliData } = await supabase
          .from('clientes')
          .select(SELECT_CLIENTE_PUBLICO)
          .eq('id', ped.cliente_id)
          .maybeSingle();
        if (cliData) {
          ped.cliente = cliData;
        }
      }

      if (!sessaoOutroCliente && ped.cliente_nome_avulso && !nomeCliente) {
        setNomeCliente(ped.cliente_nome_avulso);
      }
      if (!sessaoOutroCliente && ped.cliente_telefone_avulso && !whatsappCliente) {
        setWhatsappCliente(ped.cliente_telefone_avulso);
      }

      // 5. Verificar se já quitado, registrado na caderneta/fiado ou ainda em pesagem
      const jaRegistradoOuPago =
        ped.status_pagamento === 'pago' ||
        ped.status_pagamento === 'caderneta' ||
        ped.status_pagamento === 'fiado' ||
        (Array.isArray(ped.pagamentos_previstos) && ped.pagamentos_previstos.length > 0);

      if (jaRegistradoOuPago) {
        pedidosProcessadosRef.current.add(pagarPedidoId);
        if (ped.id) pedidosProcessadosRef.current.add(ped.id);

        limparParametroPagarPedido();
        setPedidoParaPagamento(null);
        setModalPagamentoPedidoPesadoAberto(false);

        const lojaPhone = (loja.whatsapp || (loja as any).telefone || '').replace(/\D/g, '');
        const phoneFinal = lojaPhone.startsWith('55') ? lojaPhone : `55${lojaPhone}`;
        const msgWhatsApp = `🛍️ *PEDIDO ONLINE #${ped.numero_pedido}*\n\nOlá, ${loja.nome_fantasia}! O pedido #${ped.numero_pedido} já se encontra registrado.\nValor Total: R$ ${Number(ped.valor_total || 0).toFixed(2)}`;
        const urlWhats = lojaPhone ? `https://api.whatsapp.com/send?phone=${phoneFinal}&text=${encodeURIComponent(msgWhatsApp)}` : '';
        const pagamentoConfirmado = ped.status_pagamento === 'pago';

        setPedidoConcluidoModal({
          numeroPedido: ped.numero_pedido || 0,
          whatsAppUrl: urlWhats,
          formaPagamentoEscolhida: ped.status_pagamento || ped.forma_pagamento_catalogo,
          titulo: pagamentoConfirmado
            ? `Pedido #${ped.numero_pedido} com Pagamento Confirmado!`
            : `Pedido #${ped.numero_pedido} Registrado!`,
          mensagem: pagamentoConfirmado
            ? 'O pagamento deste pedido já foi confirmado.'
            : 'Seu pedido foi registrado e aguarda confirmação do pagamento.'
        });
        return;
      }

      if (ped.status_pagamento === 'aguardando_pesagem') {
        const rotulosPed = obterRotulosGrandeza(extrairUnidadesAferiveisDeItens(ped.itens || ped.itens_pedido || []));
        alert(
          rotulosPed.tipo === 'peso'
            ? `O pedido #${ped.numero_pedido} ainda está aguardando conferência e pesagem na balança pelo estabelecimento. Assim que os pesos forem aferidos, o pagamento será liberado!`
            : `O pedido #${ped.numero_pedido} ainda está aguardando conferência e aferição pelo estabelecimento. Assim que ${rotulosPed.substantivoPluralWhatsapp} forem confirmadas, o pagamento será liberado!`
        );
        return;
      }

      // Fecha qualquer modal de onboarding / login para dispensar a tela inicial
      setModalOnboardingAberto(false);

      // Abre imediatamente o ModalPagamentoFechamentoCatalogo com os dados atualizados do pedido
      setPedidoParaPagamento(ped);
      setModalPagamentoPedidoPesadoAberto(true);
      setPedidoIdPendentePagar(null);
    } catch (err) {
      logger.error('CatalogoPublico', 'carregar_pedido_para_pagamento', err, { loja_id: loja?.id });
    }
  }, [loja?.id, loja?.slug_catalogo, slug, slugKey, clienteSelecionado, nomeCliente, whatsappCliente, limparSessaoLocalCliente, limparParametroPagarPedido]);

  // Tratamento de Deep Link para Pagamento de Pedido Pesado (?pagar_pedido={pedido_id})
  useEffect(() => {
    const pagarPedidoId = searchParams.get('pagar_pedido') || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('pagar_pedido') : null);
    if (!pagarPedidoId || !loja?.id) return;

    if (pedidosProcessadosRef.current.has(pagarPedidoId)) {
      limparParametroPagarPedido();
      return;
    }

    setPedidoIdPendentePagar(pagarPedidoId);

    // Carrega o pedido imediatamente sem exigir login prévio
    carregarPedidoParaPagamento(pagarPedidoId);
  }, [searchParams, loja?.id, carregarPedidoParaPagamento, limparParametroPagarPedido]);

  // 1. Tratar Retorno do Mercado Pago (Redirecionamento pós-checkout)
  useEffect(() => {
    if (!loja?.id) return;

    const statusParam = searchParams.get('status') || searchParams.get('collection_status');
    const rawPedido = searchParams.get('pedido') || searchParams.get('external_reference')?.replace('PEDIDO_', '');
    const paymentId = searchParams.get('payment_id') || searchParams.get('collection_id');
    const paymentType = searchParams.get('payment_type');
    const paymentMethodId = searchParams.get('payment_method_id');

    if (!statusParam || !rawPedido) return;

    const pedidoNumero = Number(rawPedido);
    if (!pedidoNumero) return;

    const statusLimpo = statusParam.toLowerCase();
    const isAprovado = ['aprovado', 'approved'].includes(statusLimpo);
    const isPendente = ['pendente', 'pending', 'in_process'].includes(statusLimpo);

    const processarRetornoMP = async () => {
      if (isAprovado) {
        try {
          const accessToken = loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.access_token;
          const res = await paymentGatewayService.confirmarPagamentoMercadoPago({
            lojaId: loja.id,
            pedidoNumero,
            paymentId: paymentId || undefined,
            status: 'approved',
            accessToken,
            paymentType: paymentType || undefined,
            paymentMethod: paymentMethodId || undefined
          });

          audioService.playNewOrderSound();

          setModalRetornoMP({
            aberto: true,
            pedidoNumero,
            sucesso: true,
            mensagem: res.sucesso
              ? `Pagamento do Pedido #${pedidoNumero} confirmado com sucesso no Mercado Pago! O status do seu pedido já está PAGO e foi enviado para a loja preparar.`
              : `Pagamento do Pedido #${pedidoNumero} recebido! Atualizando status no sistema.`
          });
        } catch (err: any) {
          logger.error('CatalogoPublico', 'confirmar_retorno_mercado_pago', err, { loja_id: loja.id });
          setModalRetornoMP({
            aberto: true,
            pedidoNumero,
            sucesso: true,
            mensagem: `Pagamento do Pedido #${pedidoNumero} processado com sucesso!`
          });
        }
      } else if (isPendente) {
        setModalRetornoMP({
          aberto: true,
          pedidoNumero,
          sucesso: false,
          mensagem: `O pagamento do Pedido #${pedidoNumero} está em análise/processamento no Mercado Pago. Assim que for compensado, o status será atualizado automaticamente.`
        });
      } else {
        setModalRetornoMP({
          aberto: true,
          pedidoNumero,
          sucesso: false,
          mensagem: `O pagamento do Pedido #${pedidoNumero} não foi concluído ou foi cancelado no Mercado Pago.`
        });
      }

      // Limpar parâmetros da URL para evitar loops ao recarregar a página
      window.history.replaceState({}, document.title, window.location.pathname);
    };

    processarRetornoMP();
  }, [loja?.id, searchParams]);

  // 2. Polling em Tempo Real para Pix Dinâmico no Modal
  useEffect(() => {
    if (!pedidoConcluidoModal?.pixInfo?.transacaoId || pixAprovadoEmTempoReal || !loja?.id) {
      return;
    }

    const transacaoId = pedidoConcluidoModal.pixInfo.transacaoId;
    const pedidoNumero = pedidoConcluidoModal.numeroPedido;
    const accessToken = loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.access_token;

    let ativo = true;

    const checarStatusPix = async () => {
      try {
        const res = await paymentGatewayService.confirmarPagamentoMercadoPago({
          lojaId: loja.id,
          pedidoNumero,
          paymentId: transacaoId,
          accessToken,
          paymentType: 'bank_transfer',
          paymentMethod: 'pix'
        });

        if (ativo && (res.status === 'approved' || res.status === 'pago' || res.jaPago)) {
          setPixAprovadoEmTempoReal(true);
          audioService.playNewOrderSound();
        }
      } catch (err) {
        console.warn('Checagem em segundo plano do Pix:', err);
      }
    };

    const intervalId = setInterval(checarStatusPix, 4000);

    return () => {
      ativo = false;
      clearInterval(intervalId);
    };
  }, [pedidoConcluidoModal, pixAprovadoEmTempoReal, loja?.id]);

  const handleVerificarPixManualmente = async () => {
    if (!pedidoConcluidoModal?.pixInfo?.transacaoId || !loja?.id) return;
    setVerificandoPixManual(true);
    try {
      const transacaoId = pedidoConcluidoModal.pixInfo.transacaoId;
      const pedidoNumero = pedidoConcluidoModal.numeroPedido;
      const accessToken = loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.access_token;

      const res = await paymentGatewayService.confirmarPagamentoMercadoPago({
        lojaId: loja.id,
        pedidoNumero,
        paymentId: transacaoId,
        accessToken,
        paymentType: 'bank_transfer',
        paymentMethod: 'pix'
      });

      if (res.status === 'approved' || res.status === 'pago' || res.jaPago) {
        setPixAprovadoEmTempoReal(true);
        audioService.playNewOrderSound();
      } else {
        alert('O pagamento ainda não foi identificado como aprovado pelo banco. Aguarde alguns instantes e tente novamente.');
      }
    } catch (err: any) {
      alert(`Não foi possível verificar no momento: ${err.message || 'Tente novamente em instantes.'}`);
    } finally {
      setVerificandoPixManual(false);
    }
  };

  // Diretriz Visual Institucional: Branco no tema escuro e Preto no tema claro
  const corTema = isDark ? '#FFFFFF' : '#000000';

  // Carregar e Avaliar Regras de Precificação em Tempo Real
  const regrasAtivas = useMemo(() => obterRegrasPrecificacao(loja), [loja]);

  const unidadesAferiveisCarrinho = useMemo(() => {
    return extrairUnidadesAferiveisDeItens(
      carrinho.map((item) => ({
        tipo_unidade: item.produto?.tipo_unidade,
        unidade_medida: item.produto?.unidade_medida,
        venda_por_peso: (item.produto as any)?.venda_por_peso,
        permite_fracionado: (item.produto as any)?.permite_fracionado,
        pesavel: (item.produto as any)?.pesavel,
        tipo_item: item.produto?.tipo_item,
        variacao: item.variacao
      }))
    );
  }, [carrinho]);

  const temItemPorQuiloNoCarrinho = useMemo(() => {
    return carrinho.some(item => ehItemAferivel(item.produto, item.variacao));
  }, [carrinho]);

  const rotulosAfericaoCarrinho = useMemo(
    () => obterRotulosGrandeza(unidadesAferiveisCarrinho),
    [unidadesAferiveisCarrinho]
  );

  const rotuloStatusAfericaoCarrinho = useMemo(
    () => obterRotuloStatusAguardandoAfericao(unidadesAferiveisCarrinho),
    [unidadesAferiveisCarrinho]
  );

  const exigePesagemPrevia = Boolean(loja?.exigir_pesagem_previa_pagamento && temItemPorQuiloNoCarrinho);

  const avaliacaoCarrinho = useMemo(() => {
    return avaliarNivelCarrinho(carrinho, regrasAtivas);
  }, [carrinho, regrasAtivas]);

  const contextoRubi = useMemo(() => {
    if (!loja) return null;
    const produtosDaLojaAtiva = produtos.filter(
      p => p.ativo !== false && (!p.loja_id || p.loja_id === loja.id)
    );
    return {
      loja,
      categorias,
      produtos: produtosDaLojaAtiva,
      formasEntrega,
      regrasAtivas,
      clienteAtual: clienteSelecionado,
      nomeClienteAtual: nomeCliente,
      configShippingLoja,
      equipeAtiva: loja.lp_mostrar_equipe !== false && profissionaisEquipe.length > 0,
      profissionaisEquipe,
      resumoCarrinho: {
        itens: carrinho.map(item => ({
          produtoId: item.produto.id,
          variacaoId: item.variacao?.id || null,
          nome: item.produto.nome,
          quantidade: item.quantidade
        })),
        total: avaliacaoCarrinho.totalFinal
      }
    };
  }, [loja, categorias, produtos, formasEntrega, regrasAtivas, clienteSelecionado, nomeCliente, configShippingLoja, profissionaisEquipe, carrinho, avaliacaoCarrinho.totalFinal]);

  const totalItens = avaliacaoCarrinho.totalPecas;
  const subtotal = avaliacaoCarrinho.totalFinal;

  const apenasServicosNaLoja = carrinho.length > 0 && carrinho.every(
    it => it.produto.tipo_item === 'servico' && (!it.agendamento || it.agendamento.modalidade_local === 'loja')
  );
  const isItemServicoCatalogo = (it: (typeof carrinho)[number]): boolean =>
    String(it.produto?.tipo_item || '').toLowerCase() === 'servico' || Boolean(it.agendamento);
  const temProdutoFisicoCatalogo = carrinho.some((it) => !isItemServicoCatalogo(it));
  const temServicoCatalogo = carrinho.some((it) => isItemServicoCatalogo(it));
  const subtotalProdutosFisicosCatalogo = useMemo(() => {
    const descTabela =
      avaliacaoCarrinho.tabelaAtiva === 'autoatacado'
        ? regrasAtivas.descontoAutoatacado
        : regrasAtivas.descontoAtacado;
    return Number(
      carrinho
        .filter((it) => !isItemServicoCatalogo(it))
        .reduce((acc, it) => {
          const precoUnit = calcularPrecoUnitarioPorTabela(
            it.produto,
            it.variacao,
            avaliacaoCarrinho.tabelaAtiva,
            descTabela,
            it.quantidade,
            regrasAtivas
          );
          return acc + precoUnit * it.quantidade;
        }, 0)
        .toFixed(2)
    );
  }, [carrinho, avaliacaoCarrinho.tabelaAtiva, regrasAtivas]);
  const isPedidoHibridoCatalogo = temProdutoFisicoCatalogo && temServicoCatalogo;
  const temServicoDomicilioCatalogo = carrinho.some(
    it => it.produto.tipo_item === 'servico' && it.agendamento?.modalidade_local === 'externo'
  );
  const infoTaxaVisitaCatalogo = useMemo(
    () => calcularTaxaVisitaPedido(carrinho, loja),
    [carrinho, loja]
  );
  const valorTaxaDomicilioCatalogo = infoTaxaVisitaCatalogo.temServicoExterno
    ? infoTaxaVisitaCatalogo.taxaVisitaCobrada
    : 0;
  const isEntregaIntegradaNaVisita =
    isPedidoHibridoCatalogo && temServicoDomicilioCatalogo && levarProdutoNoAtendimento;

  const decisaoPagamentoContexto = useMemo(
    () =>
      avaliarOpcoesDecisaoPagamentoCatalogo({
        temProdutoFisico: temProdutoFisicoCatalogo,
        temServico: temServicoCatalogo,
        isEntregaIntegradaNaVisita,
        aceitaPagamentoNaEntrega: loja?.aceita_pagamento_na_entrega === true,
        pedidoEntrega,
        formaEntregaEscolhida
      }),
    [
      temProdutoFisicoCatalogo,
      temServicoCatalogo,
      isEntregaIntegradaNaVisita,
      loja?.aceita_pagamento_na_entrega,
      pedidoEntrega,
      formaEntregaEscolhida
    ]
  );

  const mercadoPagoDisponivelCatalogo = Boolean(
    loja?.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo
  );

  const freteGratisAtivoLoja = Boolean(configShippingLoja?.frete_gratis_ativo ?? loja?.frete_gratis_ativo ?? cartContext?.freteGratisAtivo);
  const freteGratisMinimoLoja = Number(configShippingLoja?.frete_gratis_valor_minimo ?? loja?.frete_gratis_valor_minimo ?? cartContext?.freteGratisValorMinimo ?? 0);
  const elegivelFreteGratisLoja =
    temProdutoFisicoCatalogo &&
    freteGratisAtivoLoja &&
    freteGratisMinimoLoja > 0 &&
    subtotalProdutosFisicosCatalogo >= freteGratisMinimoLoja;

  const valorFrete = pedidoEntrega 
    ? Number(pedidoEntrega.valor_frete || 0) 
    : Number(formaEntregaEscolhida?.valor_taxa || 0);

  const valorFreteBase = pedidoEntrega 
    ? valorFrete 
    : (elegivelFreteGratisLoja ? 0 : valorFrete);

  const valorFreteEfetivo = (apenasServicosNaLoja || !temProdutoFisicoCatalogo || isEntregaIntegradaNaVisita)
    ? 0
    : (freteGratisCupom || (elegivelFreteGratisLoja && (!pedidoEntrega || pedidoEntrega.is_frete_gratis || pedidoEntrega.valor_frete === 0))) 
    ? 0 
    : valorFreteBase;

  const total = Math.max(0, subtotal - descontoCupom) + valorFreteEfetivo + valorTaxaDomicilioCatalogo;

  // Revalidar cupom caso o subtotal mude
  useEffect(() => {
    if (cupomAplicado && loja?.id) {
      CupomService.validarCupomCatalogo(loja.id, cupomAplicado.codigo, subtotal).then(res => {
        if (res.valido) {
          setDescontoCupom(res.descontoCalculado);
          setFreteGratisCupom(res.freteGratis);
        } else {
          setCupomAplicado(null);
          setDescontoCupom(0);
          setFreteGratisCupom(false);
          setMensagemCupom({ tipo: 'erro', texto: res.mensagem || 'Cupom removido.' });
        }
      });
    }
  }, [subtotal, cupomAplicado?.codigo, loja?.id]);

  const handleAplicarCupom = async () => {
    if (!loja?.id || !codigoCupomInput.trim()) return;
    setValidandoCupom(true);
    setMensagemCupom(null);
    try {
      const res = await CupomService.validarCupomCatalogo(loja.id, codigoCupomInput, subtotal);
      if (res.valido && res.cupom) {
        setCupomAplicado(res.cupom);
        setDescontoCupom(res.descontoCalculado);
        setFreteGratisCupom(res.freteGratis);
        setMensagemCupom({
          tipo: 'sucesso',
          texto: res.freteGratis
            ? 'Cupom de Frete Grátis aplicado com sucesso! 🚚'
            : `Cupom ${res.cupom.codigo} aplicado: R$ ${res.descontoCalculado.toFixed(2)} de desconto! 🎉`
        });
      } else {
        setCupomAplicado(null);
        setDescontoCupom(0);
        setFreteGratisCupom(false);
        setMensagemCupom({
          tipo: 'erro',
          texto: res.mensagem || 'Cupom inválido ou não encontrado.'
        });
      }
    } catch (err) {
      setMensagemCupom({ tipo: 'erro', texto: 'Erro ao validar cupom.' });
    } finally {
      setValidandoCupom(false);
    }
  };

  const handleRemoverCupom = () => {
    setCupomAplicado(null);
    setDescontoCupom(0);
    setFreteGratisCupom(false);
    setCodigoCupomInput('');
    setMensagemCupom(null);
  };

  const [itemPesagemCatalogo, setItemPesagemCatalogo] = useState<{
    produto: Produto;
    variacao?: VariacaoProduto | null;
    quantidadeAtual: number;
    indexCarrinho?: number;
  } | null>(null);

  const adicionarAoCarrinho = (
    produto: Produto,
    variacao?: VariacaoProduto | null,
    quantidade: number = 1,
    pesoConfirmado: boolean = false,
    agendamento?: ItemAgendamentoInfo | null
  ) => {
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('carrinho');
      setModalOnboardingAberto(true);
      return;
    }

    if (produto.tipo_item === 'servico' && produto.requer_agendamento && !agendamento) {
      setServicoParaAgendamento(produto);
      return;
    }

    if (ehProdutoFracionado(produto) && !pesoConfirmado) {
      const keyExistente = variacao ? `${produto.id}-${variacao.id}` : `${produto.id}`;
      const idxExistente = carrinho.findIndex(i => i.id === keyExistente);
      setItemPesagemCatalogo({
        produto,
        variacao,
        quantidadeAtual: idxExistente >= 0 ? carrinho[idxExistente].quantidade : 1,
        indexCarrinho: idxExistente >= 0 ? idxExistente : undefined
      });
      return;
    }

    const key = agendamento
      ? `${produto.id}-agendamento-${agendamento.data_agendamento}-${agendamento.hora_inicio}`
      : (variacao ? `${produto.id}-${variacao.id}` : `${produto.id}`);
    
    if (!carrinhoRemotoCarregadoRef.current) {
      itensAdicionadosAntesSyncRef.current = true;
    }

    setCarrinho(prev => {
      const idx = prev.findIndex(i => i.id === key);
      if (idx >= 0) {
        const cp = [...prev];
        cp[idx] = {
          ...cp[idx],
          quantidade: Number((cp[idx].quantidade + quantidade).toFixed(3)),
          agendamento: agendamento || cp[idx].agendamento
        };
        return cp;
      } else {
        return [
          ...prev,
          {
            id: key,
            produto,
            variacao,
            quantidade: Number(quantidade.toFixed(3)),
            agendamento: agendamento || null
          }
        ];
      }
    });
  };

  const sincronizarRemocaoCarrinhoRemoto = (restante: ItemCarrinhoPublico[]) => {
    if (!loja?.id || !clienteSelecionado?.id) return;
    if (restante.length === 0) {
      void ClienteCatalogoService.limparCarrinho(loja.id, clienteSelecionado.id);
      return;
    }
    const itensFormatados = restante.map((item) => ({
      produto_id: item.produto.id,
      variacao_id: item.variacao?.id || null,
      quantidade: item.quantidade
    }));
    void ClienteCatalogoService.salvarCarrinho(loja.id, clienteSelecionado.id, itensFormatados);
  };

  const removerItemCarrinho = (index: number) => {
    const restante = carrinho.filter((_, i) => i !== index);
    setCarrinho(restante);
    sincronizarRemocaoCarrinhoRemoto(restante);
    audioService.playRemoveSound();
  };

  const atualizarQtdCarrinho = (index: number, novaQtd: number) => {
    if (novaQtd <= 0) {
      const restante = carrinho.filter((_, i) => i !== index);
      setCarrinho(restante);
      sincronizarRemocaoCarrinhoRemoto(restante);
      audioService.playRemoveSound();
      return;
    }
    if (!carrinhoRemotoCarregadoRef.current) {
      itensAdicionadosAntesSyncRef.current = true;
    }

    setCarrinho(prev => {
      const cp = [...prev];
      cp[index] = {
        ...cp[index],
        quantidade: novaQtd
      };
      return cp;
    });
  };

  const limparCarrinhoTotalAposPedido = () => {
    if (salvarCarrinhoTimerRef.current) {
      clearTimeout(salvarCarrinhoTimerRef.current);
      salvarCarrinhoTimerRef.current = null;
    }
    itensAdicionadosAntesSyncRef.current = false;
    setCarrinho([]);
    setPedidoEntrega(null);
    setFormaEntregaEscolhida(null);
    setCupomAplicado(null);
    setDescontoCupom(0);
    setFreteGratisCupom(false);
    setCodigoCupomInput('');
    setMensagemCupom(null);
    try {
      const slugKey = slug || window.location.pathname.replace(/\/+$/, '').split('/').pop() || 'default';
      sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
      localStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
      if (clienteSelecionado?.id) {
        sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_${clienteSelecionado.id}`);
        localStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_${clienteSelecionado.id}`);
      }
      sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_visitante`);
      localStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_visitante`);
    } catch {}
    if (loja?.id && clienteSelecionado?.id) {
      void ClienteCatalogoService.limparCarrinho(loja.id, clienteSelecionado.id);
    }
  };

  const handleLimparCarrinho = () => {
    if (carrinho.length === 0) return;
    setCarrinho([]);
    setPedidoEntrega(null);
    setFormaEntregaEscolhida(null);
    setCupomAplicado(null);
    setDescontoCupom(0);
    setFreteGratisCupom(false);
    setCodigoCupomInput('');
    setMensagemCupom(null);
    try {
      const slugKey = slug || window.location.pathname.split('/').pop() || 'default';
      sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
      if (clienteSelecionado?.id) {
        sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_${clienteSelecionado.id}`);
      }
      sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}_visitante`);
    } catch (e) {}
    if (loja?.id && clienteSelecionado?.id) {
      void ClienteCatalogoService.limparCarrinho(loja.id, clienteSelecionado.id);
    }
    audioService.playRemoveSound();
  };

  const handleEnviarConsultaWhatsApp = () => {
    if (!loja?.id || carrinho.length === 0) return;
    const itensMsg = carrinho
      .map(i => {
        const precoUnitario = calcularPrecoUnitarioPorTabela(
          i.produto,
          i.variacao,
          avaliacaoCarrinho.tabelaAtiva,
          avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? regrasAtivas.descontoAutoatacado : regrasAtivas.descontoAtacado,
          i.quantidade,
          regrasAtivas
        );
        const subtotalItem = precoUnitario * i.quantidade;
        return `▫️ *${i.quantidade}x* ${i.produto.nome} ${i.variacao ? `(${i.variacao.valor_variacao_1})` : ''} - R$ ${subtotalItem.toFixed(2)}`;
      })
      .join('\n');

    const msgWhatsApp = `Olá, ${loja.nome_fantasia}! Gostaria de consultar a disponibilidade dos seguintes produtos:\n\n${itensMsg}\n\n*Total Estimado:* R$ ${total.toFixed(2)}`;
    const lojaPhone = loja.whatsapp.replace(/\D/g, '');
    window.open(`https://api.whatsapp.com/send?phone=55${lojaPhone}&text=${encodeURIComponent(msgWhatsApp)}`, '_blank');
  };

  const handleClicarFormaEntregaCatalogo = () => {
    // 1. Identificar se há sessão ativa de cliente (clienteSelecionado ou sessionStorage / localStorage)
    const clienteAtivo = clienteSelecionado || (() => {
      try {
        const salvo = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
        return salvo ? JSON.parse(salvo) : null;
      } catch {
        return null;
      }
    })();

    if (clienteAtivo?.id) {
      // Se logado, herdar imediatamente nome, whatsapp e endereços, liberando a seleção de frete/retirada diretamente sem exibir aviso nem abrir modal de contato.
      if (!nomeCliente && clienteAtivo.nome) {
        setNomeCliente(clienteAtivo.nome);
      }
      const tel = clienteAtivo.whatsapp || clienteAtivo.telefone || clienteAtivo.telefone2 || '';
      if (!whatsappCliente && tel) {
        setWhatsappCliente(tel);
      }
      setDraftResultadoShipping(null);
      setModalShippingAberto(true);
      return;
    }

    // Exigir contato apenas se for visitante anônimo
    const nomeLimpo = nomeCliente.trim();
    const telNumeros = whatsappCliente.replace(/\D/g, '');

    if (!nomeLimpo || telNumeros.length < 10) {
      alert('Para selecionar uma forma de entrega, primeiro informe seu Nome e WhatsApp no botão "Contato".');
      setModalContatoAberto(true);
      return;
    }

    setDraftResultadoShipping(null);
    setModalShippingAberto(true);
  };

  const opcoesPagamentoCatalogoAtivas = useMemo(() => {
    const pagConfig = (loja?.configuracoes_extras as any)?.pagamentos || {};
    const pagDigitais = (loja?.configuracoes_extras as any)?.pagamentos_digitais || {};
    const cadernetaAtivaLoja = Boolean(loja?.caderneta_ativa ?? pagConfig?.caderneta_ativa);
    const fiadoAtivoLoja = !cadernetaAtivaLoja && Boolean(pagConfig?.permitir_fiado ?? true);

    const lista: {
      id: string;
      nome: string;
      descricao: string;
      tipo: 'pix' | 'dinheiro' | 'cartao_debito' | 'cartao_credito' | 'mercado_pago' | 'caderneta' | 'fiado';
      desabilitado?: boolean;
      motivoDesabilitado?: string;
    }[] = [];

    if (pagConfig.pix_ativo ?? true) {
      const chave = pagConfig.pix_chave || (loja as any)?.chave_pix || '';
      lista.push({
        id: 'pix',
        tipo: 'pix',
        nome: 'Pix',
        descricao: chave ? `Chave Pix: ${chave}` : 'Transferência instantânea via Pix'
      });
    }

    if (pagDigitais?.mercado_pago?.ativo) {
      lista.push({
        id: 'mercado_pago',
        tipo: 'mercado_pago',
        nome: 'Mercado Pago',
        descricao: 'Pix automático ou Cartão via checkout online'
      });
    }

    // Validação Geográfica para Pagamentos Presenciais
    const ehRetirada = pedidoEntrega?.tipo_atendimento === 'retirada' || formaEntregaEscolhida?.tipo === 'retirada' || (enderecoEntrega && enderecoEntrega.toLowerCase().includes('retirada'));
    let presencialPermitido = true;
    let motivoBloqueioPresencial = '';

    if (!ehRetirada) {
      const provedor = (pedidoEntrega?.provedor || '').toLowerCase();
      const transpNome = (pedidoEntrega?.transportadora_nome || formaEntregaEscolhida?.nome || '').toLowerCase();
      const servicoCorreios = (pedidoEntrega?.servico_correios || '').toLowerCase();

      const ehOperadoraExterna = 
        provedor === 'melhor_envio' ||
        provedor === 'correios' ||
        Boolean(servicoCorreios) ||
        transpNome.includes('correios') ||
        transpNome.includes('sedex') ||
        transpNome.includes('pac') ||
        transpNome.includes('jadlog') ||
        transpNome.includes('azul cargo') ||
        transpNome.includes('loggi') ||
        transpNome.includes('latam');

      if (ehOperadoraExterna) {
        presencialPermitido = false;
        motivoBloqueioPresencial = 'Indisponível para entregas via transportadora/Correios. Use Pix ou Mercado Pago.';
      } else {
        const shippingConfig = (loja as any)?.configuracoes_extras?.shipping || {};
        const raioMaximoKm = Number(
          shippingConfig.frete_proprio_raio_maximo_km ||
          (loja as any)?.raio_entrega_km ||
          15.0
        );
        const origLat = Number(shippingConfig.origem_latitude || (loja as any)?.latitude);
        const origLng = Number(shippingConfig.origem_longitude || (loja as any)?.longitude);
        const destLat = Number(pedidoEntrega?.destino_latitude || (clienteSelecionado as any)?.endereco_latitude || (clienteSelecionado as any)?.latitude);
        const destLng = Number(pedidoEntrega?.destino_longitude || (clienteSelecionado as any)?.endereco_longitude || (clienteSelecionado as any)?.longitude);

        if (!isNaN(origLat) && !isNaN(origLng) && origLat !== 0 && origLng !== 0 &&
            !isNaN(destLat) && !isNaN(destLng) && destLat !== 0 && destLng !== 0) {
          const distKm = calcularDistanciaEstimadaUrbanaKm(origLat, origLng, destLat, destLng);
          if (distKm > raioMaximoKm) {
            presencialPermitido = false;
            motivoBloqueioPresencial = `Fora do raio de entrega local (${distKm.toFixed(1)} km > ${raioMaximoKm} km). Use Pix ou Mercado Pago.`;
          }
        }
      }
    }

    if (presencialPermitido) {
      if (pagConfig.dinheiro_ativo ?? true) {
        lista.push({
          id: 'dinheiro',
          tipo: 'dinheiro',
          nome: 'Dinheiro',
          descricao: ehRetirada ? 'Pagamento na retirada' : 'Pagamento na entrega'
        });
      }

      if (pagConfig.debito_ativo ?? true) {
        lista.push({
          id: 'cartao_debito',
          tipo: 'cartao_debito',
          nome: 'Cartão de Débito',
          descricao: ehRetirada ? 'Pagamento na retirada' : 'Pagamento na entrega'
        });
      }

      if (pagConfig.credito_ativo ?? true) {
        lista.push({
          id: 'cartao_credito',
          tipo: 'cartao_credito',
          nome: 'Cartão de Crédito',
          descricao: ehRetirada ? 'Pagamento na retirada' : 'Pagamento na entrega'
        });
      }
    }

    // Exclusividade mútua entre Caderneta de Mercadinho e Fiado / Venda a Prazo
    if (cadernetaAtivaLoja) {
      const limiteCad = Number(clienteSelecionado?.limite_caderneta || 0);
      const saldoCad = Math.max(Number(clienteSelecionado?.saldo_devedor_caderneta || 0), saldoContaClienteReconciliado);
      const dispCad = Math.max(0, Number((limiteCad - saldoCad).toFixed(2)));
      if (clienteSelecionado?.permite_caderneta && limiteCad > 0) {
        const semLimite = dispCad < total;
        lista.push({
          id: 'caderneta',
          tipo: 'caderneta',
          nome: 'Caderneta de Mercadinho',
          descricao: `Limite Disponível: ${formatarMoeda(dispCad)}${semLimite ? ' (Saldo insuficiente para este pedido)' : ''}`,
          desabilitado: semLimite,
          motivoDesabilitado: semLimite ? 'Limite disponível insuficiente' : undefined
        });
      }
    } else if (fiadoAtivoLoja) {
      const limiteFiado = Number(clienteSelecionado?.limite_credito || 0);
      const saldoFiado = Number(clienteSelecionado?.saldo_devedor_fiado || 0);
      const dispFiado = Math.max(0, Number((limiteFiado - saldoFiado).toFixed(2)));
      if (clienteSelecionado?.permite_fiado && limiteFiado > 0) {
        const semLimite = dispFiado < total;
        lista.push({
          id: 'fiado',
          tipo: 'fiado',
          nome: 'Fiado / Venda a Prazo',
          descricao: `Limite Disponível: ${formatarMoeda(dispFiado)}${semLimite ? ' (Saldo insuficiente para este pedido)' : ''}`,
          desabilitado: semLimite,
          motivoDesabilitado: semLimite ? 'Limite disponível insuficiente' : undefined
        });
      }
    }

    return lista;
  }, [loja, clienteSelecionado, saldoContaClienteReconciliado, total, pedidoEntrega, formaEntregaEscolhida, enderecoEntrega]);

  const handleFinalizarPedido = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!loja?.id || carrinho.length === 0) return;

    if (!aceitaPedidos) {
      handleEnviarConsultaWhatsApp();
      return;
    }

    // Interceptor de Autenticação Obrigatória para Clientes
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('carrinho');
      setModalOnboardingAberto(true);
      return;
    }

    const clienteAtivo = clienteSelecionado || (() => {
      try {
        const salvo = sessionStorage.getItem(`hubi_cliente_catalogo_${slugKey}`) || localStorage.getItem(`hubi_cliente_catalogo_${slugKey}`);
        return salvo ? JSON.parse(salvo) : null;
      } catch {
        return null;
      }
    })();

    let nomeEfetivo = nomeCliente.trim();
    let validacaoTelEfetivo = validarENormalizarCelularBrasil(whatsappCliente);

    if (clienteAtivo?.id) {
      if (!nomeEfetivo && clienteAtivo.nome) {
        nomeEfetivo = clienteAtivo.nome.trim();
        setNomeCliente(clienteAtivo.nome);
      }
      const telCliBruto = clienteAtivo.whatsapp || clienteAtivo.telefone || clienteAtivo.telefone2 || '';
      const validacaoCli = validarENormalizarCelularBrasil(telCliBruto);
      if (!validacaoTelEfetivo.valido && validacaoCli.valido) {
        validacaoTelEfetivo = validacaoCli;
        setWhatsappCliente(formatarTelefoneInput(validacaoCli.telefone13));
      }
    }

    if (!nomeEfetivo || !validacaoTelEfetivo.valido) {
      setModalContatoAberto(true);
      alert(
        !validacaoTelEfetivo.valido
          ? MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO
          : 'Identificação obrigatória: Por favor, informe seu Nome e um celular válido no botão "Contato" para finalizar o pedido.'
      );
      return;
    }

    const temServicoExterno = carrinho.some(
      (it) => it.agendamento?.modalidade_local === 'externo'
    );
    if (temServicoExterno) {
      const temEndereco = Boolean(
        enderecoEntrega ||
        dadosEndereco?.rua ||
        clienteSelecionado?.endereco_logradouro ||
        pedidoEntrega?.destino_logradouro
      );
      if (!temEndereco) {
        alert('Seu pedido contém serviço com atendimento a domicílio. Por favor, cadastre ou selecione o endereço de atendimento no botão "Endereço".');
        setModalEnderecoAberto(true);
        return;
      }
    }

    if (!pedidoEntrega) {
      if (apenasServicosNaLoja || !temProdutoFisicoCatalogo || isEntregaIntegradaNaVisita) {
        setPedidoEntrega({
          pedido_id: '',
          tipo_atendimento: 'retirada',
          transportadora_nome: isEntregaIntegradaNaVisita
            ? 'Levar junto no atendimento técnico'
            : temServicoDomicilioCatalogo
            ? 'Atendimento em Domicílio'
            : 'Atendimento na Loja',
          provedor: 'retirada_loja',
          servico_codigo: 'retirada',
          valor_frete: 0,
          valor_original: 0,
          valor_subsidio: 0,
          is_frete_gratis: true,
          status_envio: 'pendente'
        });
      } else {
        alert('Por favor, selecione a Forma de Entrega (Retirada ou Entrega) no carrinho antes de finalizar seu pedido.');
        setModalShippingAberto(true);
        return;
      }
    }

    // Seleciona primeira opção válida se ainda não houver seleção válida
    const opcaoValidaAtual = opcoesPagamentoCatalogoAtivas.find(
      (op) => op.id === formaPagamentoCatalogoEscolhida && !op.desabilitado
    );
    if (!opcaoValidaAtual) {
      const primeiraHabilitada = opcoesPagamentoCatalogoAtivas.find((op) => !op.desabilitado);
      setFormaPagamentoCatalogoEscolhida(primeiraHabilitada?.id || '');
    }

    // Se a loja exige pesagem prévia para itens vendidos por quilo e o carrinho contém item por quilo,
    // o checkout pula a seleção de pagamento imediato e envia para pesagem / separação
    if (exigePesagemPrevia) {
      confirmarEnvioPedidoCatalogo({ ehPesagemPrevia: true });
      return;
    }

    // Abre o modal simples de decisão de pagamento sem gravar pedido nem limpar o carrinho antecipadamente
    setErroDecisaoPagamento(null);
    setModalDecisaoPagamentoAberto(true);
  };

  const confirmarEnvioPedidoCatalogo = async (options?: {
    ehPesagemPrevia?: boolean;
    abrirModalPagamento?: boolean;
    decisaoPagamento?: 'pagar_agora' | 'acertar_na_loja' | 'pagar_na_entrega';
    pagamentoEntrega?: DadosPagamentoEntregaCatalogo;
  }) => {
    if (!loja?.id || carrinho.length === 0) return;

    const ehPesagemPrevia = Boolean(options?.ehPesagemPrevia || exigePesagemPrevia);
    const abrirModalPagamento = Boolean(options?.abrirModalPagamento);
    const decisaoPagamento = options?.decisaoPagamento;
    const pagamentoEntrega = options?.pagamentoEntrega;

    const telFallbackCliente =
      clienteSelecionado?.whatsapp || clienteSelecionado?.telefone || clienteSelecionado?.telefone2 || '';
    const validacaoTelCheckout = validarENormalizarCelularBrasil(whatsappCliente || telFallbackCliente);
    if (!validacaoTelCheckout.valido) {
      if (decisaoPagamento) {
        setErroDecisaoPagamento(MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO);
      } else {
        setModalContatoAberto(true);
        alert(MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO);
      }
      return;
    }

    if (decisaoPagamento === 'pagar_agora' && !mercadoPagoDisponivelCatalogo) {
      setErroDecisaoPagamento(
        'O pagamento online (Mercado Pago) não está configurado para esta loja no momento.'
      );
      return;
    }

    if (decisaoPagamento === 'pagar_na_entrega') {
      if (!decisaoPagamentoContexto.permitirPagarNaEntrega || loja?.aceita_pagamento_na_entrega !== true) {
        setErroDecisaoPagamento(
          'Esta loja não aceita pagamento presencial na entrega. Selecione "Pagar agora".'
        );
        return;
      }
      if (!pagamentoEntrega?.formaPagamento) {
        setErroDecisaoPagamento('Selecione a forma de pagamento que você usará na entrega.');
        return;
      }
    }

    let opcaoEscolhidaObj = null;
    if (!ehPesagemPrevia && !abrirModalPagamento && !decisaoPagamento) {
      opcaoEscolhidaObj = opcoesPagamentoCatalogoAtivas.find(
        (op) => op.id === formaPagamentoCatalogoEscolhida && !op.desabilitado
      );
      if (!opcaoEscolhidaObj) {
        alert('Por favor, escolha uma forma de pagamento disponível para concluir seu pedido.');
        return;
      }
    }

    try {
      setEnviandoPedido(true);
      if (decisaoPagamento) {
        setErroDecisaoPagamento(null);
        setAcaoDecisaoPagamentoCarregando(decisaoPagamento);
      }

      // Dupla crítica na agenda do cliente (lote local + agendamentos ativos no banco)
      const itensAgendadosCat = carrinho.filter(
        (it) => Boolean(it.agendamento?.data_agendamento && it.agendamento?.hora_inicio && it.agendamento?.hora_fim)
      );
      if (itensAgendadosCat.length > 0) {
        const loteCat = validarConflitosAgendaLoteLocal(
          itensAgendadosCat.map((it) => ({
            produtoId: it.produto.id,
            produtoNome: it.produto.nome,
            profissionalNome: it.agendamento!.profissional_nome,
            dataAgendamento: it.agendamento!.data_agendamento,
            horaInicio: it.agendamento!.hora_inicio,
            horaFim: it.agendamento!.hora_fim
          }))
        );
        if (loteCat.conflito) {
          alert(loteCat.mensagem || 'Conflito entre agendamentos no mesmo carrinho.');
          setEnviandoPedido(false);
          return;
        }

        const foneValidacaoCat =
          whatsappCliente.trim() ||
          clienteSelecionado?.whatsapp ||
          clienteSelecionado?.telefone ||
          null;
        const clienteIdValidacaoCat = clienteSelecionado?.id || null;

        if (clienteIdValidacaoCat || foneValidacaoCat) {
          for (const itAg of itensAgendadosCat) {
            const resConflitoCat = await agendamentoService.validarConflitosAgendaCliente({
              lojaId: loja.id,
              produtoId: itAg.produto.id,
              dataAgendamento: itAg.agendamento!.data_agendamento,
              horaInicio: itAg.agendamento!.hora_inicio,
              horaFim: itAg.agendamento!.hora_fim,
              clienteId: clienteIdValidacaoCat,
              clienteWhatsapp: foneValidacaoCat
            });
            if (resConflitoCat.conflito) {
              alert(resConflitoCat.mensagem || 'Conflito na agenda do cliente.');
              setEnviandoPedido(false);
              return;
            }
          }
        }
      }

      // Validação de concorrência dos agendamentos no carrinho
      for (const it of carrinho) {
        if (it.agendamento) {
          try {
            const ehEquipeItem = Boolean(
              it.produto.eh_combo ||
                it.agendamento.modo_atendimento === 'equipe' ||
                it.produto.modo_atendimento === 'equipe'
            );

            if (ehEquipeItem) {
              const slotsEquipeLivres = await agendamentoService.calcularDisponibilidadeEquipe(
                loja.id,
                it.produto.id,
                it.agendamento.data_agendamento,
                it.produto.duracao_estimada_minutos || 60,
                0,
                Number(loja?.limite_horas_combo_dia || 6),
                it.agendamento.data_evento || null
              );
              const slotEquipeAtual = slotsEquipeLivres.find(
                (s) => s.hora_inicio === it.agendamento?.hora_inicio
              );
              if (slotEquipeAtual) {
                const primeiraAlocada = slotEquipeAtual.alocacoesSugeridas.find((a) => a.profissional_id);
                const ehMultiDias = Boolean(
                  slotEquipeAtual.comboMultiDias || it.agendamento.combo_multi_dias
                );
                const requerGerencia = !slotEquipeAtual.disponivelCompleto || ehMultiDias;
                const motivosTexto = [
                  ...(slotEquipeAtual.motivosEscalonamento || []),
                  ...(!slotEquipeAtual.disponivelCompleto && slotEquipeAtual.etapasDescobertas.length > 0
                    ? [
                        `Sem profissional livre em ${formatarDataPtBr(it.agendamento.data_agendamento)} às ${slotEquipeAtual.hora_inicio} para: ${slotEquipeAtual.etapasDescobertas.join(', ')}`
                      ]
                    : [])
                ]
                  .filter(Boolean)
                  .join(' | ');

                it.agendamento = {
                  ...it.agendamento,
                  modo_atendimento: 'equipe',
                  combo_multi_dias: ehMultiDias,
                  profissional_id: primeiraAlocada?.profissional_id || null,
                  profissional_nome: requerGerencia
                    ? ehMultiDias
                      ? 'Equipe (Cronograma Multi-Dias em Pré-Agenda)'
                      : 'Equipe (Confirmação prioritária da gerência)'
                    : 'Equipe Especializada',
                  requer_acao_gerencia: requerGerencia,
                  motivo_escalonamento: requerGerencia
                    ? motivosTexto || 'Aguardando confirmação da coordenação da equipe.'
                    : null,
                  alocacoes_equipe: slotEquipeAtual.alocacoesSugeridas
                };
              }
            } else {
              const slotsLivres = await agendamentoService.calcularSlotsDisponiveis(
                loja.id,
                it.produto.id,
                it.agendamento.profissional_id || '',
                it.agendamento.data_agendamento,
                it.produto.duracao_estimada_minutos || 30
              );
              const slotContinuaLivre = slotsLivres.some(
                (s) => s.hora_inicio === it.agendamento?.hora_inicio && s.disponivel
              );
              if (!slotContinuaLivre) {
                alert(
                  `⚠️ O horário das ${it.agendamento.hora_inicio} em ${formatarDataPtBr(
                    it.agendamento.data_agendamento
                  )} para o serviço "${it.produto.nome}" com ${
                    it.agendamento.profissional_nome
                  } não está mais disponível. Por favor, escolha outro horário.`
                );
                setServicoParaAgendamento(it.produto);
                setEnviandoPedido(false);
                return;
              }
            }
          } catch (slotCheckErr) {
            console.warn('Erro ao checar concorrência do slot:', slotCheckErr);
          }
        }
      }

      // 1. Criar ou Atualizar Cliente na base de dados do HUBI
      let clienteFinalId = clienteSelecionado?.id || null;
      const telefonePedidoDdi = validacaoTelCheckout.telefone13;

      const contextoEtapaPedido =
        decisaoPagamento || (ehPesagemPrevia ? 'pesagem_previa' : abrirModalPagamento ? 'abrir_modal' : 'padrao');

      try {
        const { data: rpcCli, error: rpcCliErr } = await supabase.rpc('salvar_cliente_catalogo', {
          p_loja_id: loja.id,
          p_nome: nomeCliente.trim(),
          p_telefone: telefonePedidoDdi,
          p_email: dadosContato.email?.trim() || null,
          p_cpf_cnpj: dadosContato.cpfCnpj?.trim() || null,
          p_aniversario: dadosContato.dataAniversario || null,
          p_endereco: enderecoEntrega || null,
          p_cliente_id: clienteFinalId
        });

        if (!rpcCliErr && rpcCli?.sucesso && rpcCli?.cliente_id) {
          clienteFinalId = rpcCli.cliente_id;
          if (rpcCli.cliente) setClienteSelecionado(rpcCli.cliente);
        } else if (rpcCli && rpcCli.sucesso === false && rpcCli.erro) {
          const codigoRpcCli = String(rpcCli.codigo_erro || 'RPC_SALVAR_CLIENTE_FALSE');
          logger.error(
            'CatalogoPublico',
            'salvar_cliente_catalogo_checkout',
            `${rpcCli.detalhe_erro || rpcCli.erro} | constraint=${rpcCli.constraint_nome || 'n/a'} | etapa=${contextoEtapaPedido} | tem_cliente_id=${Boolean(clienteFinalId)} | servico=${temServicoCatalogo}`,
            {
              loja_id: loja.id,
              codigo_erro: codigoRpcCli
            }
          );
          throw Object.assign(new Error(rpcCli.erro), {
            erroValidacaoCliente: true,
            codigoErro: codigoRpcCli,
            jaLogado: true
          });
        } else if (
          rpcCliErr &&
          (rpcCliErr.code === 'PGRST202' || rpcCliErr.code === '42883')
        ) {
          // Fallback para operação direta na tabela caso RPC ainda não exista
          if (!clienteFinalId) {
            const { data: novoCliente, error: erroNovoCliente } = await supabase
              .from('clientes')
              .insert([
                {
                  loja_id: loja.id,
                  nome: nomeCliente.trim(),
                  telefone: telefonePedidoDdi,
                  whatsapp: telefonePedidoDdi,
                  email: dadosContato.email?.trim() || null,
                  numero_documento: dadosContato.cpfCnpj?.trim() || null,
                  data_aniversario: dadosContato.dataAniversario || null,
                  endereco_principal: enderecoEntrega || null,
                  tabela_preco_padrao: 'varejo'
                }
              ])
              .select()
              .single();

            if (erroNovoCliente) {
              logger.error('CatalogoPublico', 'salvar_cliente_fallback_insert', erroNovoCliente, {
                loja_id: loja.id,
                codigo_erro: erroNovoCliente.code || null
              });
              console.warn('Erro ao salvar novo cliente no Supabase:', erroNovoCliente.message);
            } else if (novoCliente) {
              clienteFinalId = novoCliente.id;
              setClienteSelecionado(novoCliente);
            }
          } else {
            const { data: cliAtualizado, error: erroAtualizar } = await supabase
              .from('clientes')
              .update({
                nome: nomeCliente.trim(),
                telefone: telefonePedidoDdi,
                whatsapp: telefonePedidoDdi,
                email: dadosContato.email?.trim() || null,
                numero_documento: dadosContato.cpfCnpj?.trim() || null,
                data_aniversario: dadosContato.dataAniversario || null,
                endereco_principal: enderecoEntrega || null
              })
              .eq('id', clienteFinalId)
              .eq('loja_id', loja.id)
              .select()
              .single();

            if (erroAtualizar) {
              logger.error('CatalogoPublico', 'salvar_cliente_fallback_update', erroAtualizar, {
                loja_id: loja.id,
                codigo_erro: erroAtualizar.code || null
              });
              console.warn('Aviso ao atualizar cliente:', erroAtualizar.message);
            } else if (cliAtualizado) {
              setClienteSelecionado(cliAtualizado);
            }
          }
        } else if (rpcCliErr) {
          logger.error(
            'CatalogoPublico',
            'salvar_cliente_catalogo_rpc_err',
            Object.assign(
              new Error(
                `${rpcCliErr.message || 'Erro RPC salvar_cliente_catalogo'} | etapa=${contextoEtapaPedido} | tem_cliente_id=${Boolean(clienteFinalId)} | servico=${temServicoCatalogo}`
              ),
              { code: rpcCliErr.code || undefined }
            ),
            {
              loja_id: loja.id,
              codigo_erro: rpcCliErr.code || null
            }
          );
        }
      } catch (cliErr: any) {
        if (cliErr?.erroValidacaoCliente) {
          throw cliErr;
        }
        logger.error('CatalogoPublico', 'salvar_cliente_catalogo_excecao', cliErr, {
          loja_id: loja.id,
          codigo_erro: cliErr?.code || cliErr?.codigoErro || null
        });
        console.warn('Exceção ao persistir cliente no checkout:', cliErr);
      }

      const dataOperacaoIso = obterDataOperacaoISOParaLoja(loja);

      const formaEntregaIdSanitizada = (
        (pedidoEntrega?.forma_entrega_id && isUuidValido(pedidoEntrega.forma_entrega_id))
          ? pedidoEntrega.forma_entrega_id
          : (formaEntregaEscolhida?.id && isUuidValido(formaEntregaEscolhida.id))
            ? formaEntregaEscolhida.id
            : null
      );

      const formaPagamentoEfetiva = ehPesagemPrevia
        ? 'aguardando_pesagem'
        : decisaoPagamento === 'pagar_agora'
        ? 'mercado_pago'
        : decisaoPagamento === 'pagar_na_entrega' && pagamentoEntrega
        ? pagamentoEntrega.formaPagamento
        : decisaoPagamento === 'acertar_na_loja'
        ? 'acertar_na_loja'
        : abrirModalPagamento
        ? 'a_definir'
        : formaPagamentoCatalogoEscolhida;
      const ehFiado = formaPagamentoEfetiva === 'fiado';
      const ehCaderneta = formaPagamentoEfetiva === 'caderneta';
      const trocoParaEntrega =
        decisaoPagamento === 'pagar_na_entrega' &&
        pagamentoEntrega?.formaPagamento === 'dinheiro' &&
        pagamentoEntrega.precisaTroco &&
        pagamentoEntrega.trocoPara &&
        pagamentoEntrega.trocoPara > 0
          ? Number(pagamentoEntrega.trocoPara.toFixed(2))
          : null;
      const rotuloPagamentoEntrega =
        pagamentoEntrega?.formaPagamento === 'cartao_credito'
          ? 'Cartão de Crédito'
          : pagamentoEntrega?.formaPagamento === 'cartao_debito'
          ? 'Cartão de Débito'
          : 'Dinheiro';
      const observacaoBase = observacoes?.trim() || '';
      const observacoesComTroco =
        decisaoPagamento === 'pagar_na_entrega'
          ? [
              observacaoBase,
              trocoParaEntrega !== null
                ? `Pagamento na entrega: Dinheiro (Troco para R$ ${trocoParaEntrega.toFixed(2).replace('.', ',')})`
                : `Pagamento na entrega: ${rotuloPagamentoEntrega}`
            ]
              .filter(Boolean)
              .join(' | ')
          : observacaoBase;

      const ehSomenteServicoCheckout = temServicoCatalogo && !temProdutoFisicoCatalogo;
      const enderecoEntregaCheckout = ehSomenteServicoCheckout
        ? (temServicoDomicilioCatalogo ? (enderecoEntrega?.trim() || null) : null)
        : (pedidoEntrega?.destino_logradouro
            ? `${pedidoEntrega.destino_logradouro}, ${pedidoEntrega.destino_numero || 'S/N'}${pedidoEntrega.destino_complemento ? ` - ${pedidoEntrega.destino_complemento}` : ''}, ${pedidoEntrega.destino_bairro}, ${pedidoEntrega.destino_cidade}-${pedidoEntrega.destino_uf}`
            : `${formaEntregaEscolhida?.nome || 'Entrega'} - ${enderecoEntrega || 'Retirada'}`);

      const payloadPedido = {
        loja_id: loja.id,
        cliente_id: (clienteFinalId && isUuidValido(clienteFinalId)) ? clienteFinalId : null,
        origem: 'catalogo_online',
        status: 'pendente',
        status_pagamento: ehPesagemPrevia ? 'aguardando_pesagem' : (ehFiado || ehCaderneta) ? 'fiado' : 'aguardando_pagamento',
        forma_pagamento_catalogo: ehPesagemPrevia ? 'aguardando_pesagem' : formaPagamentoEfetiva === 'padrao' ? 'a_combinar' : formaPagamentoEfetiva,
        eh_venda_caderneta: ehCaderneta,
        ciclo_referencia_caderneta: ehCaderneta ? CadernetaService.obterCicloReferenciaAtual() : null,
        data_vencimento_fiado: ehCaderneta
          ? CadernetaService.calcularProximoVencimento(Number(clienteSelecionado?.dia_vencimento_caderneta || loja?.dia_vencimento_padrao_caderneta || loja?.configuracoes_extras?.pagamentos?.dia_vencimento_padrao_caderneta || 10))
          : ehFiado
            ? obterDataLocalYYYYMMDD(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000))
            : null,
        fiado_quitado: (ehFiado || ehCaderneta) ? false : false,
        tabela_preco_aplicada: avaliacaoCarrinho.tabelaAtiva,
        subtotal,
        subtotal_produtos: Number(subtotalProdutosFisicosCatalogo.toFixed(2)),
        valor_frete: valorFreteEfetivo,
        valor_taxa_domicilio: valorTaxaDomicilioCatalogo,
        levar_produto_no_atendimento: isEntregaIntegradaNaVisita,
        valor_desconto: Number(descontoCupom || 0),
        valor_total: total,
        saldo_devedor: total,
        troco_para: trocoParaEntrega,
        cupom_id: (cupomAplicado?.id && isUuidValido(cupomAplicado.id)) ? cupomAplicado.id : null,
        cupom_codigo: cupomAplicado?.codigo || null,
        valor_desconto_cupom: Number(descontoCupom || 0),
        endereco_entrega: enderecoEntregaCheckout,
        observacoes: observacoesComTroco || null,
        forma_entrega_id: ehSomenteServicoCheckout ? null : formaEntregaIdSanitizada,
        nome_transportadora: ehSomenteServicoCheckout
          ? null
          : (pedidoEntrega?.transportadora_nome || (formaEntregaEscolhida?.nome || null)),
        servico_correios: ehSomenteServicoCheckout
          ? null
          : (pedidoEntrega?.servico_correios || (() => {
              const tNome = String(pedidoEntrega?.transportadora_nome || '').toUpperCase();
              const ehPrivada = /\b(JADLOG|AZUL|LOGGI|LATAM|BUSLOG|JET|TOTAL\s*EXPRESS)\b/.test(tNome);
              if (ehPrivada || tNome.includes('PACKAGE') || tNome.includes('.COM')) return null;
              if (/\bSEDEX\b/.test(tNome)) return 'SEDEX';
              if (/\bPAC\b/.test(tNome)) return 'PAC';
              return null;
            })()),
        tipo_operacao: ehSomenteServicoCheckout
          ? (temServicoDomicilioCatalogo ? 'entrega' : 'retirada') as any
          : (pedidoEntrega?.tipo_atendimento || (formaEntregaEscolhida?.tipo === 'entrega' ? 'entrega' : 'retirada')) as any,
        cliente_nome_avulso: nomeCliente || null,
        cliente_telefone_avulso: telefonePedidoDdi || null,
        cliente_documento_avulso: dadosContato.cpfCnpj || null,
        cliente_email_avulso: dadosContato.email || null,
        metadados: null,
        data_venda: dataOperacaoIso,
        criado_em: dataOperacaoIso,
        atualizado_em: dataOperacaoIso
      };

      // Montar itens de exibição / fallback (em modo RPC os preços são recalculados no servidor)
      const montarItensFormatados = (pedidoIdRef: string) =>
        carrinho.map((item) => {
          const precoUnitario = calcularPrecoUnitarioPorTabela(
            item.produto,
            item.variacao,
            avaliacaoCarrinho.tabelaAtiva,
            avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? regrasAtivas.descontoAutoatacado : regrasAtivas.descontoAtacado,
            item.quantidade,
            regrasAtivas
          );
          const tipoUnidade = String(item.produto?.tipo_unidade || item.produto?.unidade_medida || 'un').toLowerCase();
          const unidadeAferivel = normalizarUnidadeAferivel(tipoUnidade);
          return {
            loja_id: loja.id,
            pedido_id: pedidoIdRef,
            produto_id: item.produto.id,
            tipo_item: item.produto?.tipo_item || 'produto',
            variacao_id: item.variacao?.id || null,
            tabela_preco_utilizada: avaliacaoCarrinho.tabelaAtiva,
            nome_produto: item.produto.nome,
            rotulo_variacao: item.variacao ? `${item.variacao.valor_variacao_1} ${item.variacao.valor_variacao_2 || ''}`.trim() : null,
            preco_custo_unitario: item.variacao?.preco_custo || item.produto.preco_custo || 0,
            preco_venda_unitario: precoUnitario,
            quantidade: item.quantidade,
            quantidade_solicitada: item.quantidade,
            unidade_medida: unidadeAferivel ?? (item.produto?.unidade_medida ? item.produto.unidade_medida.toUpperCase() : 'UN'),
            tipo_unidade: unidadeAferivel ? unidadeAferivel.toLowerCase() : tipoUnidade,
            peso_solicitado_kg: calcularPesoKgParaPersistencia(unidadeAferivel ?? tipoUnidade, item.quantidade),
            subtotal: precoUnitario * item.quantidade,
            criado_em: dataOperacaoIso
          };
        });

      let pedidoCriado: any = null;
      let itensInseridos: any[] | null = null;
      let itensFormatados: any[] = [];

      // 1. Tentativa Zero-Trust via RPC SECURITY DEFINER (recalcula preços, cupom e frete no servidor)
      const { data: rpcPedidoRows, error: erroRpcPedido } = await supabase.rpc(
        'rpc_criar_pedido_catalogo_seguro',
        {
          p_loja_id: loja.id,
          p_produto_ids: carrinho.map((item) => item.produto.id),
          p_variacao_ids: carrinho.map((item) => item.variacao?.id || null),
          p_quantidades: carrinho.map((item) => Number(item.quantidade || 0)),
          p_cliente_id: payloadPedido.cliente_id,
          p_tabela_preco_solicitada: avaliacaoCarrinho.tabelaAtiva,
          p_cupom_id: payloadPedido.cupom_id,
          p_forma_entrega_id: payloadPedido.forma_entrega_id,
          p_valor_frete: payloadPedido.valor_frete,
          p_valor_taxa_domicilio: payloadPedido.valor_taxa_domicilio,
          p_levar_produto_no_atendimento: payloadPedido.levar_produto_no_atendimento,
          p_status_pagamento: payloadPedido.status_pagamento,
          p_forma_pagamento_catalogo: payloadPedido.forma_pagamento_catalogo,
          p_eh_venda_caderneta: payloadPedido.eh_venda_caderneta,
          p_ciclo_referencia_caderneta: payloadPedido.ciclo_referencia_caderneta,
          p_data_vencimento_fiado: payloadPedido.data_vencimento_fiado,
          p_endereco_entrega: payloadPedido.endereco_entrega,
          p_observacoes: payloadPedido.observacoes,
          p_nome_transportadora: payloadPedido.nome_transportadora,
          p_servico_correios: payloadPedido.servico_correios,
          p_tipo_operacao: payloadPedido.tipo_operacao,
          p_cliente_nome_avulso: payloadPedido.cliente_nome_avulso,
          p_cliente_telefone_avulso: payloadPedido.cliente_telefone_avulso,
          p_cliente_documento_avulso: payloadPedido.cliente_documento_avulso,
          p_cliente_email_avulso: payloadPedido.cliente_email_avulso,
          p_data_venda: payloadPedido.data_venda,
        }
      );

      if (!erroRpcPedido && rpcPedidoRows) {
        const rpcRes = Array.isArray(rpcPedidoRows) ? rpcPedidoRows[0] : rpcPedidoRows;
        if (rpcRes?.pedido_id) {
          pedidoCriado = {
            ...payloadPedido,
            id: rpcRes.pedido_id,
            numero_pedido: rpcRes.numero_pedido,
            subtotal: Number(rpcRes.subtotal ?? payloadPedido.subtotal),
            subtotal_produtos: Number(payloadPedido.subtotal_produtos),
            valor_desconto: Number(rpcRes.valor_desconto ?? payloadPedido.valor_desconto),
            valor_desconto_cupom: Number(rpcRes.valor_desconto ?? payloadPedido.valor_desconto_cupom),
            valor_frete: Number(rpcRes.valor_frete ?? payloadPedido.valor_frete),
            valor_total: Number(rpcRes.valor_total ?? payloadPedido.valor_total),
            saldo_devedor: Number(rpcRes.valor_total ?? payloadPedido.saldo_devedor),
          };
          itensFormatados = montarItensFormatados(pedidoCriado.id);
          const idsGerados: string[] = Array.isArray(rpcRes.itens_ids) ? rpcRes.itens_ids : [];
          itensInseridos = itensFormatados.map((item, idx) => ({
            ...item,
            id: idsGerados[idx] || undefined,
          }));
        }
      } else if (
        erroRpcPedido &&
        erroRpcPedido.code !== 'PGRST202' &&
        erroRpcPedido.code !== '42883'
      ) {
        throw erroRpcPedido;
      }

      // 2. Fallback seguro caso a migration da RPC ainda não tenha sido aplicada no banco
      if (!pedidoCriado) {
        let { data: pedFallback, error: erroPedido } = await supabase
          .from('pedidos')
          .insert([payloadPedido])
          .select('id, numero_pedido, loja_id, cliente_id, status, status_pagamento, subtotal, valor_desconto, valor_frete, valor_total, saldo_devedor')
          .single();

        if (erroPedido && (erroPedido.message?.includes('forma_pagamento') || (erroPedido as any).details?.includes('forma_pagamento'))) {
          console.warn('Campo forma_pagamento_catalogo ausente na tabela pedidos. Tentando salvar sem ele...');
          const { forma_pagamento_catalogo, ...payloadSemForma } = payloadPedido;
          const retry = await supabase
            .from('pedidos')
            .insert([payloadSemForma])
            .select('id, numero_pedido, loja_id, cliente_id, status, status_pagamento, subtotal, valor_desconto, valor_frete, valor_total, saldo_devedor')
            .single();
          pedFallback = retry.data;
          erroPedido = retry.error;
        }

        if (erroPedido || !pedFallback) throw erroPedido;
        pedidoCriado = { ...payloadPedido, ...pedFallback };
        itensFormatados = montarItensFormatados(pedidoCriado.id);
      }

      const enderecoLowerCheck = String(enderecoEntregaCheckout || enderecoEntrega || '').toLowerCase();
      const ehRetiradaCatalogo =
        pedidoEntrega?.tipo_atendimento === 'retirada' ||
        pedidoEntrega?.provedor === 'retirada_loja' ||
        (pedidoEntrega as any)?.tipo_operacao === 'retirada' ||
        formaEntregaEscolhida?.tipo === 'retirada' ||
        enderecoLowerCheck.includes('retirada na loja') ||
        enderecoLowerCheck.includes('retirada no balcão') ||
        enderecoLowerCheck.includes('retirada no balcao');
      const ehEntregaFallback =
        !ehRetiradaCatalogo &&
        (formaEntregaEscolhida?.tipo === 'entrega' ||
          Boolean(enderecoEntrega && !enderecoEntrega.toLowerCase().includes('retirada')));
      const entregaPayload = pedidoEntrega ? {
        ...pedidoEntrega,
        tipo_atendimento: ehRetiradaCatalogo ? 'retirada' : pedidoEntrega.tipo_atendimento,
        provedor: ehRetiradaCatalogo ? 'retirada_loja' : pedidoEntrega.provedor,
        transportadora_nome: ehRetiradaCatalogo ? 'Retirada na Loja' : pedidoEntrega.transportadora_nome,
        pedido_id: pedidoCriado.id,
        status_envio: 'pendente',
        valor_frete: ehRetiradaCatalogo ? 0 : (pedidoCriado.valor_frete ?? valorFreteEfetivo),
        forma_entrega_id: formaEntregaIdSanitizada,
        servico_correios: pedidoEntrega.servico_correios || (() => {
          const tNome = String(pedidoEntrega.transportadora_nome || '').toUpperCase();
          const ehPrivada = /\b(JADLOG|AZUL|LOGGI|LATAM|BUSLOG|JET|TOTAL\s*EXPRESS)\b/.test(tNome);
          if (ehPrivada || tNome.includes('PACKAGE') || tNome.includes('.COM')) return null;
          if (/\bSEDEX\b/.test(tNome)) return 'SEDEX';
          if (/\bPAC\b/.test(tNome)) return 'PAC';
          return null;
        })(),
        is_frete_gratis: ehRetiradaCatalogo || ((pedidoCriado.valor_frete ?? valorFreteEfetivo) === 0 && (freteGratisCupom || elegivelFreteGratisLoja))
      } : {
        pedido_id: pedidoCriado.id,
        tipo_atendimento: (!ehRetiradaCatalogo && (ehEntregaFallback || (pedidoCriado.valor_frete ?? valorFreteEfetivo) > 0) ? 'entrega' : 'retirada') as any,
        valor_frete: ehRetiradaCatalogo ? 0 : (pedidoCriado.valor_frete ?? valorFreteEfetivo),
        provedor: (!ehRetiradaCatalogo && (ehEntregaFallback || (pedidoCriado.valor_frete ?? valorFreteEfetivo) > 0) ? 'frete_proprio' : 'retirada_loja') as any,
        transportadora_nome: (!ehRetiradaCatalogo && (ehEntregaFallback || (pedidoCriado.valor_frete ?? valorFreteEfetivo) > 0)) ? (formaEntregaEscolhida?.nome || 'Entrega Padrão') : 'Retirada na Loja',
        status_envio: 'pendente',
        forma_entrega_id: formaEntregaIdSanitizada,
        is_frete_gratis: ehRetiradaCatalogo || ((pedidoCriado.valor_frete ?? valorFreteEfetivo) === 0 && (freteGratisCupom || elegivelFreteGratisLoja))
      };

      // Disparar entrega (e inserção de itens apenas no fallback legado)
      const deveGravarEntrega = temProdutoFisicoCatalogo && !isEntregaIntegradaNaVisita;
      if (!itensInseridos) {
        const [itensResult] = await Promise.all([
          supabase.from('itens_pedido').insert(itensFormatados).select('id, pedido_id, produto_id, variacao_id, nome_produto, quantidade, preco_venda_unitario, subtotal'),
          deveGravarEntrega ? ShippingOrchestrator.salvarPedidoEntrega(pedidoCriado.id, entregaPayload) : Promise.resolve(null)
        ]);
        itensInseridos = itensResult?.data || null;
      } else if (deveGravarEntrega) {
        await ShippingOrchestrator.salvarPedidoEntrega(pedidoCriado.id, entregaPayload);
      }

      let possuiEscalonamentoGerencia = carrinho.some((c) => Boolean(c.agendamento?.requer_acao_gerencia));

      // Gravação dos agendamentos de serviços (Individual e Equipe + Alerta Gerencial / WhatsApp)
      try {
        const itensParaAgendar = carrinho
          .map((cartItem, idx) => {
            if (!cartItem.agendamento || !itensInseridos || !itensInseridos[idx]) return null;
            return {
              itemPedidoId: itensInseridos[idx].id as string,
              produto: cartItem.produto,
              agendamento: cartItem.agendamento
            };
          })
          .filter(
            (
              x
            ): x is {
              itemPedidoId: string;
              produto: Produto;
              agendamento: ItemAgendamentoInfo;
            } => x !== null
          );

        if (itensParaAgendar.length > 0) {
          const resAgendamentos = await agendamentoService.criarAgendamentosPedidoCatalogo({
            loja,
            pedidoId: pedidoCriado.id,
            clienteId: clienteFinalId && isUuidValido(clienteFinalId) ? clienteFinalId : null,
            clienteNome: nomeCliente.trim() || 'Cliente',
            clienteWhatsapp: whatsappCliente.trim() || clienteSelecionado?.whatsapp || clienteSelecionado?.telefone || '',
            enderecoEntregaSnapshot: enderecoEntrega || pedidoEntrega?.destino_logradouro || null,
            itens: itensParaAgendar
          });
          if (resAgendamentos.escalonadosGerencia > 0) {
            possuiEscalonamentoGerencia = true;
          }
        }
      } catch (errAgendamentoDb) {
        logger.error('CatalogoPublico', 'persistir_agendamentos_catalogo', errAgendamentoDb, { loja_id: loja.id });
      }

      // Registro não-bloqueante de auditoria em segundo plano (resiliente a RLS anon 401)
      try {
        Promise.resolve(
          supabase.from('historico_pedidos').insert({
            loja_id: loja.id,
            pedido_id: pedidoCriado.id,
            usuario_id: null,
            tipo_evento: 'criacao',
            status_anterior: null,
            status_novo: 'pendente',
            motivo: 'Pedido recebido via catálogo online',
            criado_em: dataOperacaoIso
          })
        ).then(({ error }) => {
          if (error) {
            console.warn('[CatalogoPublico] Registro histórico de criação não gravado (não-bloqueante):', error.message);
          }
        }).catch(() => {});
      } catch (errHist) {
        // Silencioso para não bloquear fluxo público do catálogo (RLS anon)
      }

      // Se solicitado abrir o modal unificado de pagamento do catálogo (retém no Cenário B aguardando confirmação gerencial):
      if (abrirModalPagamento && !possuiEscalonamentoGerencia) {
        setCarrinho([]);
        setDrawerCarrinhoAberto(false);
        setPixAprovadoEmTempoReal(false);
        try {
          const slugKey = slug || window.location.pathname.split('/').pop() || 'default';
          sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
        } catch (e) {}
        if (loja?.id && clienteSelecionado?.id) {
          ClienteCatalogoService.limparCarrinho(loja.id, clienteSelecionado.id);
        }

        const pedidoCompleto = {
          ...pedidoCriado,
          cliente: clienteSelecionado || undefined,
          itens: itensFormatados,
          pedido_entrega: deveGravarEntrega ? entregaPayload : undefined,
          pedido_entregas: deveGravarEntrega ? [entregaPayload] : []
        } as unknown as Pedido;

        setPedidoParaPagamento(pedidoCompleto);
        setModalPagamentoPedidoPesadoAberto(true);
        return;
      }

      // Tratamento Contábil para Meios a Prazo (Fiado e Caderneta) — retido quando há escalonamento gerencial
      if (!possuiEscalonamentoGerencia && ehFiado && clienteFinalId) {
        try {
          const { data: cliAtual } = await supabase
            .from('clientes')
            .select('saldo_devedor_fiado')
            .eq('id', clienteFinalId)
            .single();

          const saldoAtual = Number(cliAtual?.saldo_devedor_fiado || 0);
          await supabase
            .from('clientes')
            .update({ saldo_devedor_fiado: saldoAtual + total })
            .eq('id', clienteFinalId);

          await supabase.from('pagamentos_pedido').insert([{
            loja_id: loja.id,
            pedido_id: pedidoCriado.id,
            valor: total,
            parcelas: 1,
            valor_taxa: 0,
            valor_liquido: total,
            data_pagamento: null,
            eh_pagamento_fiado: true
          }]);
          await atualizarDadosContaCliente();
        } catch (errFiado) {
          console.warn('Aviso ao registrar pagamento fiado no catálogo:', errFiado);
        }
      } else if (!possuiEscalonamentoGerencia && ehCaderneta && clienteFinalId) {
        try {
          await CadernetaService.registrarCompraCaderneta({
            lojaId: loja.id,
            clienteId: clienteFinalId,
            pedidoId: pedidoCriado.id,
            valor: total,
            numeroPedido: pedidoCriado.numero_pedido
          });

          await supabase.from('pagamentos_pedido').insert([{
            loja_id: loja.id,
            pedido_id: pedidoCriado.id,
            valor: total,
            parcelas: 1,
            valor_taxa: 0,
            valor_liquido: total,
            data_pagamento: null,
            eh_pagamento_caderneta: true
          }]);
          await atualizarDadosContaCliente();
        } catch (errCad) {
          console.warn('Aviso ao registrar compra na caderneta no catálogo:', errCad);
        }
      } else if (formaPagamentoEfetiva && formaPagamentoEfetiva !== 'acertar_na_loja' && formaPagamentoEfetiva !== 'a_definir' && formaPagamentoEfetiva !== 'aguardando_pesagem') {
        try {
          const { data: formasBanco } = await supabase
            .from('formas_pagamento')
            .select('id, nome, tipo')
            .eq('loja_id', loja.id)
            .eq('ativo', true);

          const formaCorrespondente = (formasBanco || []).find((f: any) => {
            const t = (f.tipo || '').toLowerCase();
            const n = (f.nome || '').toLowerCase();
            if (formaPagamentoEfetiva === 'pix') return t === 'pix' || n.includes('pix');
            if (formaPagamentoEfetiva === 'dinheiro') return t === 'dinheiro' || n.includes('dinheiro');
            if (formaPagamentoEfetiva === 'cartao_debito') return t === 'cartao_debito' || n.includes('débito') || n.includes('debito');
            if (formaPagamentoEfetiva === 'cartao_credito') return t === 'cartao_credito' || n.includes('crédito') || n.includes('credito');
            return false;
          });

          const formaIdReal = formaCorrespondente?.id || null;
          await supabase.from('pedidos_pagamentos_previstos').insert([{
            loja_id: loja.id,
            pedido_id: pedidoCriado.id,
            forma_pagamento_id: formaIdReal,
            forma_tipo: formaPagamentoEfetiva,
            forma_nome:
              formaCorrespondente?.nome ||
              (formaPagamentoEfetiva === 'mercado_pago'
                ? 'Mercado Pago'
                : decisaoPagamento === 'pagar_na_entrega'
                ? rotuloPagamentoEntrega
                : formaPagamentoEfetiva),
            valor: total,
            valor_entregue: trocoParaEntrega,
            parcelas: 1
          }]);
          if (trocoParaEntrega !== null) {
            await supabase
              .from('pedidos')
              .update({ troco_para: trocoParaEntrega })
              .eq('id', pedidoCriado.id)
              .eq('loja_id', loja.id);
          }
        } catch (errPagCat) {
          console.warn('Aviso ao vincular forma de pagamento prevista do catálogo:', errPagCat);
        }
      }

      // Gerar preferência Mercado Pago se estiver ativo na loja e não for meio a prazo
      let pixInfoRes: PixDinamicoResponse | null = null;
      let linkPagamentoUrl: string | null = null;
      let linkPreferenceId: string | null = null;

      if (!possuiEscalonamentoGerencia && !ehFiado && !ehCaderneta && formaPagamentoEfetiva === 'mercado_pago' && loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo) {
        const emailEfetivo = dadosContato.email?.trim() || clienteSelecionado?.email?.trim() || undefined;

        try {
          const itensPreference = carrinho.map(c => {
            const precoUnitario = calcularPrecoUnitarioPorTabela(
              c.produto,
              c.variacao,
              avaliacaoCarrinho.tabelaAtiva,
              avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? regrasAtivas.descontoAutoatacado : regrasAtivas.descontoAtacado,
              c.quantidade,
              regrasAtivas
            );
            return {
              titulo: `${c.produto.nome}${c.variacao ? ` - ${c.variacao.valor_variacao_1}` : ''}`,
              quantidade: c.quantidade,
              precoUnitario: precoUnitario
            };
          });

          if (valorFreteEfetivo > 0) {
            itensPreference.push({
              titulo: `Frete / Entrega (${formaEntregaEscolhida?.nome || 'Padrão'})`,
              quantidade: 1,
              precoUnitario: valorFreteEfetivo
            });
          }

          const linkRes = await paymentGatewayService.gerarLinkMercadoPago({
            loja,
            itens: itensPreference,
            pedidoNumero: pedidoCriado.numero_pedido,
            pedidoId: pedidoCriado.id,
            clienteEmail: emailEfetivo
          });

          if (linkRes.sucesso && linkRes.linkPagamento) {
            linkPagamentoUrl = linkRes.linkPagamento;
            linkPreferenceId = linkRes.preferenceId || null;
          }
        } catch (errLink) {
          console.warn('Aviso ao gerar Link Mercado Pago:', errLink);
        }
      }

      const itensMsg = carrinho
        .map(i => {
          const precoUnitario = calcularPrecoUnitarioPorTabela(
            i.produto,
            i.variacao,
            avaliacaoCarrinho.tabelaAtiva,
            avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? regrasAtivas.descontoAutoatacado : regrasAtivas.descontoAtacado,
            i.quantidade,
            regrasAtivas
          );
          const subtotalItem = precoUnitario * i.quantidade;
          const infoAg = i.agendamento
            ? `\n   📅 *Agendado:* ${formatarDataPtBr(i.agendamento.data_agendamento)} às ${i.agendamento.hora_inicio} • Profissional: ${i.agendamento.profissional_nome} (${i.agendamento.modalidade_local === 'externo' ? 'A Domicílio' : 'Na Loja'})`
            : '';
          return `▫️ *${i.quantidade}x* ${i.produto.nome} ${i.variacao ? `(${i.variacao.valor_variacao_1})` : ''} - R$ ${subtotalItem.toFixed(2)}${infoAg}`;
        })
        .join('\n');

      const tabelaTexto =
        avaliacaoCarrinho.tabelaAtiva === 'autoatacado'
          ? '⚡ Distribuidor'
          : avaliacaoCarrinho.tabelaAtiva === 'atacado'
          ? '🏷️ Atacado'
          : '🛒 Varejo';

      const textoFormaPagamento = ehPesagemPrevia
        ? `${rotulosAfericaoCarrinho.emojiWhatsapp} ${rotuloStatusAfericaoCarrinho} (estimativa)`
        : decisaoPagamento === 'pagar_agora'
        ? 'Pagamento Online (Mercado Pago)'
        : decisaoPagamento === 'pagar_na_entrega'
        ? `Pagar na entrega (${rotuloPagamentoEntrega}${trocoParaEntrega !== null ? ` — troco para R$ ${trocoParaEntrega.toFixed(2).replace('.', ',')}` : ''})`
        : decisaoPagamento === 'acertar_na_loja'
        ? 'Acertar na loja'
        : (opcaoEscolhidaObj?.nome || (
            ehCaderneta
              ? 'Caderneta de Mercadinho'
              : ehFiado
              ? 'Fiado / Compra a Prazo'
              : 'A combinar com a loja'
          ));
      const avisoPesagemMsg = ehPesagemPrevia
        ? rotulosAfericaoCarrinho.tipo === 'peso'
          ? '\n⚠️ *Atenção:* Este pedido contém itens vendidos por peso e o valor acima é uma estimativa. O valor exato será confirmado após a pesagem na balança pelo estabelecimento.\n'
          : `\n⚠️ *Atenção:* Este pedido contém itens vendidos por medida/volume/peso e o valor acima é uma estimativa. O valor exato será confirmado após a conferência (${rotulosAfericaoCarrinho.substantivoPluralWhatsapp}) pelo estabelecimento.\n`
        : '';

      const entregaTextoMsg = pedidoEntrega?.tipo_atendimento === 'retirada'
        ? 'Retirada na Loja'
        : pedidoEntrega?.servico_codigo === 'frete_a_combinar' || formaEntregaEscolhida?.nome === 'Frete a Combinar'
        ? 'Frete a Combinar (a definir com a loja)'
        : `${formaEntregaEscolhida?.nome || 'Entrega'} ${valorFreteEfetivo === 0 ? '(Frete Grátis 🎉)' : `(+ R$ ${valorFreteEfetivo.toFixed(2)})`}`;

      const msgWhatsApp = `🛍️ *NOVO PEDIDO ONLINE #${pedidoCriado.numero_pedido}*

Olá, ${loja.nome_fantasia}! Gostaria de confirmar meu pedido feito pelo catálogo online:

${itensMsg}

━━━━━━━━━━━━━━━━━━━━
🏷️ *Tabela Aplicada:* ${tabelaTexto}
${avaliacaoCarrinho.economiaTotal > 0 ? `💰 *Economia Obtida:* R$ ${avaliacaoCarrinho.economiaTotal.toFixed(2)}\n` : ''}💰 *Subtotal:* R$ ${subtotal.toFixed(2)}
🛵 *Entrega:* ${entregaTextoMsg}
💳 *Pagamento:* ${textoFormaPagamento}${comprovantePixCheckout ? `\n📎 *Comprovante Pix:* ${comprovantePixCheckout.name} (enviando em anexo nesta conversa)` : ''}
💵 *TOTAL ESTIMADO:* R$ ${total.toFixed(2)}${avisoPesagemMsg}
━━━━━━━━━━━━━━━━━━━━
👤 *Nome:* ${nomeCliente}
📱 *WhatsApp:* ${whatsappCliente}
📍 *Endereço:* ${enderecoEntrega || (pedidoEntrega?.tipo_atendimento === 'retirada' ? 'Retirada na Loja' : 'A combinar')}
${observacoes ? `📝 *Observação:* ${observacoes}\n` : ''}
Fico no aguardo da confirmação! ✨`;

      const lojaPhone = (loja.whatsapp || (loja as any).telefone || '').replace(/\D/g, '');
      const phoneFinal = lojaPhone.startsWith('55') ? lojaPhone : `55${lojaPhone}`;
      const urlWhats = `https://api.whatsapp.com/send?phone=${phoneFinal}&text=${encodeURIComponent(msgWhatsApp)}`;

      // Disparo automático outbound ao WhatsApp do cliente (respeita chave mestra + wpp_auto_pedido_confirmado)
      const possuiAgendamentoComComprovante = carrinho.some((c) => Boolean(c.agendamento));
      if (!possuiEscalonamentoGerencia && (temProdutoFisicoCatalogo || !possuiAgendamentoComComprovante)) {
        if (!(formaPagamentoEfetiva === 'mercado_pago' && linkPagamentoUrl)) {
          dispararConfirmacaoPedidoWhatsApp({
            pedidoId: pedidoCriado.id,
            numeroPedido: pedidoCriado.numero_pedido,
            valorTotal: pedidoCriado.valor_total ?? total,
            telefoneCliente: telefonePedidoDdi,
            nomeCliente: nomeCliente.trim(),
            clienteId: clienteFinalId && isUuidValido(clienteFinalId) ? clienteFinalId : null,
          });
        }
      }

      setModalDecisaoPagamentoAberto(false);
      setErroDecisaoPagamento(null);
      setCarrinho([]);
      setDrawerCarrinhoAberto(false);
      setPixAprovadoEmTempoReal(false);
      try {
        const slugKey = slug || window.location.pathname.split('/').pop() || 'default';
        sessionStorage.removeItem(`hubi_carrinho_catalogo_${slugKey}`);
      } catch (e) {}
      if (loja?.id && clienteSelecionado?.id) {
        ClienteCatalogoService.limparCarrinho(loja.id, clienteSelecionado.id);
      }

      // Redirecionamento IMEDIATO para o Mercado Pago quando o cliente escolhe "Pagar agora"
      if (!possuiEscalonamentoGerencia && formaPagamentoEfetiva === 'mercado_pago' && linkPagamentoUrl) {
        window.location.href = linkPagamentoUrl;
        return;
      }

      const tituloModalPosPedido = possuiEscalonamentoGerencia
        ? `Solicitação #${pedidoCriado.numero_pedido} Recebida!`
        : decisaoPagamento === 'pagar_na_entrega'
        ? `Pedido #${pedidoCriado.numero_pedido} Registrado!`
        : decisaoPagamento === 'acertar_na_loja'
        ? `Pedido #${pedidoCriado.numero_pedido} Registrado!`
        : decisaoPagamento === 'pagar_agora'
        ? `Pedido #${pedidoCriado.numero_pedido} Registrado!`
        : undefined;

      const mensagemModalPosPedido = possuiEscalonamentoGerencia
        ? 'Recebemos sua solicitação para a data desejada! Nossa gerência já foi acionada para organizar a equipe e confirmar seu horário pelo WhatsApp. O pagamento ficará retido e só será liberado após a confirmação.'
        : decisaoPagamento === 'pagar_na_entrega'
        ? `Seu pedido foi registrado com sucesso! O pagamento será feito na entrega via ${rotuloPagamentoEntrega}${trocoParaEntrega !== null ? ` (troco para R$ ${trocoParaEntrega.toFixed(2).replace('.', ',')})` : ''}.`
        : decisaoPagamento === 'acertar_na_loja'
        ? 'Seu pedido foi registrado com sucesso e aguarda pagamento diretamente na loja.'
        : decisaoPagamento === 'pagar_agora'
        ? 'Seu pedido foi registrado como pendente de pagamento. Clique abaixo para concluir pelo Mercado Pago ou acesse Meus Pedidos.'
        : undefined;

      setPedidoConcluidoModal({
        numeroPedido: pedidoCriado.numero_pedido,
        whatsAppUrl: urlWhats,
        pixInfo: null,
        linkPagamento: possuiEscalonamentoGerencia ? null : linkPagamentoUrl,
        preferenceId: possuiEscalonamentoGerencia ? null : linkPreferenceId,
        formaPagamentoEscolhida: formaPagamentoEfetiva,
        ...(possuiEscalonamentoGerencia ? { aguardandoConfirmacaoGerencia: true } : {}),
        ...(tituloModalPosPedido ? { titulo: tituloModalPosPedido } : {}),
        ...(mensagemModalPosPedido ? { mensagem: mensagemModalPosPedido } : {})
      });
      setFormaPagamentoCatalogoEscolhida('');
    } catch (err: any) {
      if (!err?.jaLogado) {
        logger.error(
          'CatalogoPublico',
          'confirmar_envio_pedido_catalogo',
          Object.assign(
            new Error(
              `${err?.message || 'Erro ao enviar pedido'} | etapa=${decisaoPagamento || (ehPesagemPrevia ? 'pesagem_previa' : abrirModalPagamento ? 'abrir_modal' : 'padrao')} | servico=${temServicoCatalogo}`
            ),
            { stack: err?.stack, code: err?.code || err?.codigoErro || undefined }
          ),
          {
            loja_id: loja.id,
            codigo_erro: err?.code || err?.codigoErro || null
          }
        );
      }
      const msgErro = err?.message || '';
      let mensagemAmigavel = 'Não foi possível concluir seu pedido no momento. Por favor, tente novamente.';
      if (msgErro.includes('uuid') || msgErro.includes('22P02')) {
        mensagemAmigavel = 'Houve uma inconsistência na opção de entrega selecionada. Por favor, selecione novamente a entrega antes de finalizar.';
      } else if (msgErro && !msgErro.includes('relation') && !msgErro.includes('syntax') && !msgErro.includes('violates') && !msgErro.includes('duplicate') && !msgErro.includes('SQLSTATE')) {
        mensagemAmigavel = msgErro;
      }
      if (decisaoPagamento) {
        setErroDecisaoPagamento(mensagemAmigavel);
      } else {
        alert(`Erro ao finalizar pedido: ${mensagemAmigavel}`);
      }
    } finally {
      setAcaoDecisaoPagamentoCarregando(null);
      setEnviandoPedido(false);
    }
  };

  const handleAbrirCheckoutMP = () => {
    if (!pedidoConcluidoModal) return;

    const MP_SDK = (window as any).MercadoPago;
    const publicKey = loja?.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.public_key;

    if (MP_SDK && publicKey && pedidoConcluidoModal.preferenceId) {
      try {
        console.info('🚀 [Mercado Pago SDK] Abrindo Checkout Modal oficial (padrão TSB)...', {
          publicKey,
          preferenceId: pedidoConcluidoModal.preferenceId
        });
        const mp = new MP_SDK(publicKey.trim(), { locale: 'pt-BR' });
        mp.checkout({
          preference: { id: pedidoConcluidoModal.preferenceId },
          autoOpen: true,
          theme: {
            elementsColor: '#FFE600',
            headerColor: '#FFE600'
          }
        });

        // Limpeza de segurança caso o usuário feche o modal do MP
        const limparOverlaysMP = () => {
          const wrappers = document.querySelectorAll('.mp-mercadopago-checkout-wrapper, .mercadopago-modal-overlay');
          wrappers.forEach((el) => {
            if (el.parentNode && (el as HTMLElement).style.display === 'none') {
              el.parentNode.removeChild(el);
            }
          });
        };
        window.addEventListener('focus', limparOverlaysMP, { once: true });
        return;
      } catch (err) {
        console.warn('⚠️ Falha ao abrir modal SDK, usando redirecionamento direto:', err);
      }
    }

    if (pedidoConcluidoModal.linkPagamento) {
      console.info('🌐 [Mercado Pago Fallback] Abrindo link de pagamento em nova aba:', pedidoConcluidoModal.linkPagamento);
      window.open(pedidoConcluidoModal.linkPagamento, '_blank');
    }
  };

  const getEstoqueTotal = (p: Produto) => {
    const reservadoPre = estoqueReservadoPreVenda.get(p.id) || 0;
    if (p.tipo_item !== 'servico' && p.eh_combo) {
      const composicao = itensComboPorProduto.get(p.id);
      if (composicao && composicao.length > 0) {
        return Math.max(
          0,
          calcularEstoqueVirtualCombo(
            composicao.map((ic) => ({
              quantidade: Number(ic.quantidade || 1),
              estoqueDisponivel: ic.variacao_filho
                ? Number(ic.variacao_filho.quantidade_estoque || 0)
                : Number(ic.produto_filho?.quantidade_estoque || 0)
            }))
          ) - reservadoPre
        );
      }
    }
    if (p.tem_variacoes && Array.isArray(p.variacoes) && p.variacoes.length > 0) {
      const somaVar = p.variacoes.reduce((acc, v) => acc + Number(v.quantidade_estoque || 0), 0);
      return Math.max(0, somaVar - reservadoPre);
    }
    return Math.max(0, Number(p.quantidade_estoque || 0) - reservadoPre);
  };

  const isProdutoEsgotado = (p: Produto): boolean => {
    if (p.tipo_item === 'servico') return false;
    const controlaEstoque = loja?.configuracoes_extras?.controlar_estoque !== false;
    if (!controlaEstoque) return false;
    return getEstoqueTotal(p) <= 0;
  };

  const isVariacaoEsgotada = (p: Produto, v: VariacaoProduto): boolean => {
    if (p.tipo_item === 'servico') return false;
    const controlaEstoque = loja?.configuracoes_extras?.controlar_estoque !== false;
    if (!controlaEstoque) return false;
    return Number(v.quantidade_estoque || 0) <= 0;
  };

  const catConfig = loja?.configuracoes_extras?.catalogo;
  const semEstoqueModo = catConfig?.produtos_sem_estoque || 'exibir';
  const exibirSemFoto = catConfig?.exibir_produtos_sem_foto ?? false;
  const bannerAtivo = (catConfig?.exibir_banner ?? Boolean(loja?.url_banner)) && Boolean(loja?.url_banner);
  const aceitaPedidos = loja?.aceita_pedidos_online ?? true;
  const expandirCoresVitrine = Boolean(loja?.catalogo_expandir_cores);
  const controlaEstoqueLoja = loja?.configuracoes_extras?.controlar_estoque !== false;

  const categoriasOrdenadas = useMemo(() => {
    return [...categorias].sort((a, b) => {
      const pesoA = getCategoriaPeso(a.nome);
      const pesoB = getCategoriaPeso(b.nome);
      if (pesoA !== pesoB) return pesoA - pesoB;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [categorias]);

  const mapaCategorias = useMemo(() => {
    const mapa = new Map<string, { nome: string; peso: number }>();
    categorias.forEach(c => {
      mapa.set(c.id, { nome: c.nome, peso: getCategoriaPeso(c.nome) });
    });
    return mapa;
  }, [categorias]);

  const produtosFiltrados = useMemo(() => {
    const normalizarBusca = (valor: string) =>
      valor
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
    const termo = normalizarBusca(busca);

    const filtrados = produtos.filter(p => {
      if (p.exclusivo_combo === true) return false;
      const matchBusca =
        !termo ||
        normalizarBusca(p.nome || '').includes(termo) ||
        (p.codigo_interno && normalizarBusca(p.codigo_interno).includes(termo));
      const matchCat = produtoPertenceAoFiltroCategoria(p, categoriaSelecionada, categorias, loja?.id);
      if (!matchCat) return false;

      if (filtroTipoCatalogo === 'servicos') {
        if (String(p.tipo_item || '').toLowerCase() !== 'servico') return false;
      } else if (filtroTipoCatalogo === 'agendaveis') {
        if (String(p.tipo_item || '').toLowerCase() !== 'servico' || p.requer_agendamento === false) {
          return false;
        }
      }

      // Regra de produtos sem estoque: Ocultar produtos sem estoque ou esgotados
      if (p.tipo_item !== 'servico') {
        const est = getEstoqueTotal(p);
        if (est <= 0) return false;
      }

      // Regra de produtos sem foto (padrão desligado / false)
      if (!exibirSemFoto) {
        const temFoto = p.fotos_urls && Array.isArray(p.fotos_urls) && p.fotos_urls.length > 0 && Boolean(p.fotos_urls[0]);
        if (!temFoto) return false;
      }

      return matchBusca;
    });

    // Ordenação com prioridade: 1º Cosméticos, 2º Brinquedos Eróticos, 3º Próteses, 4º Fantasias, 5º Couro/Sado
    return filtrados.sort((a, b) => {
      const pesoA = a.categoria_id ? (mapaCategorias.get(a.categoria_id)?.peso ?? 999) : 999;
      const pesoB = b.categoria_id ? (mapaCategorias.get(b.categoria_id)?.peso ?? 999) : 999;
      if (pesoA !== pesoB) return pesoA - pesoB;
      return a.nome.localeCompare(b.nome, 'pt-BR');
    });
  }, [produtos, busca, categoriaSelecionada, filtroTipoCatalogo, semEstoqueModo, exibirSemFoto, mapaCategorias, categorias, loja?.id]);

  const blocosProdutosCatalogo = useMemo(() => {
    if (categoriaSelecionada === 'todas') {
      return agruparProdutosPorBlocosDeCategoria(produtosFiltrados, categoriasOrdenadas, loja?.id);
    }
    return [
      {
        categoriaId: categoriaSelecionada,
        categoriaNome: '',
        emoji: '',
        produtos: produtosFiltrados
      }
    ];
  }, [produtosFiltrados, categoriaSelecionada, categoriasOrdenadas, loja?.id]);

  if (carregando) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center p-4">
        <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-4 text-xs font-medium text-slate-400">Carregando catálogo...</p>
      </div>
    );
  }

  if (!loja) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-center items-center p-4 text-center">
        <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl max-w-md">
          <p className="text-base font-semibold text-slate-200">Catálogo não encontrado</p>
          <p className="text-xs text-slate-400 mt-2">Esta loja não foi encontrada ou o link informado está incorreto.</p>
        </div>
      </div>
    );
  }

  // Navegação livre na vitrine: clientes e visitantes podem ver os produtos,
  // abrindo o modal de onboarding sob demanda quando necessário.
  const saldoContaClienteExibicao = Math.max(
    saldoContaClienteReconciliado,
    Number(clienteSelecionado?.saldo_devedor_caderneta || 0),
    Number(clienteSelecionado?.saldo_devedor_fiado || 0)
  );
  const cadernetaAtiva = loja?.caderneta_ativa === true;
  const exibirCadernetaCliente = Boolean(
    cadernetaAtiva &&
    clienteSelecionado &&
    (saldoContaClienteExibicao > 0 || clienteSelecionado.permite_caderneta)
  );

  const voltarInicioCatalogo = () => {
    setProdutoDetalhesModal(null);
    setCorInicialDetalhesModal(null);
    setCategoriaSelecionada('todas');
    setBusca('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const abrirPedidosCliente = () => {
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('pedidos');
      setModalOnboardingAberto(true);
    } else {
      setModalPedidosAberto(true);
    }
  };

  const abrirAgendaCliente = () => {
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('pedidos');
      setModalOnboardingAberto(true);
    } else {
      setModalAgendaClienteAberto(true);
    }
  };

  const abrirFavoritosCliente = () => {
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('favoritos');
      setModalOnboardingAberto(true);
    } else {
      setModalFavoritosAberto(true);
    }
  };

  const abrirNotificacoesCliente = () => {
    if (!clienteSelecionado?.id) {
      setModalOnboardingMotivo('geral');
      setModalOnboardingAberto(true);
    } else {
      setModalNotificacoesAberto(true);
    }
  };

  const renderDropdownUsuario = () => {
    if (!clienteSelecionado || !menuUsuarioAberto) return null;
    return (
      <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-2 z-50 animate-in fade-in zoom-in-95">
        <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{clienteSelecionado.nome}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{clienteSelecionado.telefone || clienteSelecionado.whatsapp}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setMenuUsuarioAberto(false);
            setModalMeusDadosAberto(true);
          }}
          className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer font-semibold"
        >
          <User className="w-3.5 h-3.5 text-emerald-500" />
          <span>Meus Dados</span>
        </button>
        {cadernetaAtiva && (
          <button
            type="button"
            onClick={() => {
              setMenuUsuarioAberto(false);
              setModalCadernetaAberto(true);
            }}
            className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer font-semibold"
          >
            <FileText className="w-3.5 h-3.5 text-amber-500" />
            <span>Minha Conta</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMenuUsuarioAberto(false);
            setModalPedidosAberto(true);
          }}
          className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
        >
          <Package className="w-3.5 h-3.5 text-sky-500" />
          <span>Meus Pedidos</span>
        </button>
        {loja?.trabalha_com_agenda && (
          <button
            type="button"
            onClick={() => {
              setMenuUsuarioAberto(false);
              setModalAgendaClienteAberto(true);
            }}
            className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer font-semibold"
          >
            <span className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              <span>Minha Agenda</span>
            </span>
            {qtdAgendamentosFuturosCliente > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-300 text-black border border-emerald-400 text-[10px] font-black leading-none">
                {qtdAgendamentosFuturosCliente}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setMenuUsuarioAberto(false);
            setModalFavoritosAberto(true);
          }}
          className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
        >
          <Star className="w-3.5 h-3.5 text-amber-500" />
          <span>Favoritos</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMenuUsuarioAberto(false);
            handleLogoutCliente();
          }}
          className="w-full px-3.5 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer border-t border-slate-100 dark:border-slate-800 mt-1 font-semibold"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sair da Conta</span>
        </button>
      </div>
    );
  };

  const modoApresentacaoAtivo = loja?.modo_exibicao_catalogo === 'apresentacao';
  const exibindoPaginaApresentacao =
    modoApresentacaoAtivo &&
    !forcarVitrineCompleta &&
    categoriaSelecionada === 'todas' &&
    !busca.trim();
  const equipeApresentacaoAtiva =
    loja?.lp_mostrar_equipe !== false && profissionaisEquipe.length > 0;
  const galeriaApresentacaoAtiva =
    Array.isArray(loja?.lp_galeria_urls) &&
    loja.lp_galeria_urls.some((u) => typeof u === 'string' && u.trim().length > 0);

  const limparDeepLinkVitrineUrl = () => {
    if (searchParams.has('busca') || searchParams.has('q') || searchParams.has('ver')) {
      const next = new URLSearchParams(searchParams);
      next.delete('busca');
      next.delete('q');
      next.delete('ver');
      setSearchParams(next, { replace: true });
    }
  };

  const voltarParaApresentacaoInicial = () => {
    setProdutoDetalhesModal(null);
    setCorInicialDetalhesModal(null);
    setCategoriaSelecionada('todas');
    setFiltroTipoCatalogo('todos');
    setBusca('');
    setForcarVitrineCompleta(false);
    setProfissionalPreSelecionado(null);
    limparDeepLinkVitrineUrl();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAcaoCtaRubi = (acao: {
    tipo: 'ver_servicos' | 'escolher_servico_agendar' | 'ver_equipe' | 'ver_carrinho' | 'ver_opcoes_busca';
    label?: string;
    termoBusca?: string;
    categoriaId?: string;
  }) => {
    if (acao.tipo === 'ver_opcoes_busca') {
      setProdutoDetalhesModal(null);
      setCorInicialDetalhesModal(null);
      setFiltroTipoCatalogo('todos');
      setCategoriaSelecionada(acao.categoriaId || 'todas');
      setBusca((acao.termoBusca || '').trim());
      setForcarVitrineCompleta(true);

      window.setTimeout(() => {
        const vitrineEl = document.getElementById('catalogo-vitrine');
        if (vitrineEl) {
          vitrineEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }, 100);
      return;
    }

    if (acao.tipo === 'ver_carrinho') {
      setDrawerCarrinhoAberto(true);
      return;
    }

    if (acao.tipo === 'ver_equipe') {
      if (equipeApresentacaoAtiva) {
        navegarSecaoApresentacao('lp-profissionais');
      }
      return;
    }

    const possuiProdutosNaoServico = produtos.some(
      (p) => p.ativo !== false && String(p.tipo_item || 'produto').toLowerCase() !== 'servico'
    );
    const possuiServicosAgendaveis = produtos.some(
      (p) =>
        p.ativo !== false &&
        String(p.tipo_item || '').toLowerCase() === 'servico' &&
        p.requer_agendamento !== false
    );
    const possuiServicosNaoAgendaveis = produtos.some(
      (p) =>
        p.ativo !== false &&
        String(p.tipo_item || '').toLowerCase() === 'servico' &&
        p.requer_agendamento === false
    );

    setProdutoDetalhesModal(null);
    setCorInicialDetalhesModal(null);
    setCategoriaSelecionada('todas');
    setBusca('');
    setForcarVitrineCompleta(true);

    if (acao.tipo === 'escolher_servico_agendar' && possuiServicosAgendaveis && (possuiProdutosNaoServico || possuiServicosNaoAgendaveis)) {
      setFiltroTipoCatalogo('agendaveis');
    } else if (possuiProdutosNaoServico) {
      setFiltroTipoCatalogo('servicos');
    } else {
      setFiltroTipoCatalogo('todos');
    }

    window.setTimeout(() => {
      const vitrineEl = document.getElementById('catalogo-vitrine');
      if (vitrineEl) {
        vitrineEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 100);
  };

  const navegarSecaoApresentacao = (idSecao: string) => {
    if (exibindoPaginaApresentacao) {
      if (idSecao === 'lp-inicio') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        document.getElementById(idSecao)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }

    setCategoriaSelecionada('todas');
    setBusca('');
    setForcarVitrineCompleta(false);
    setProfissionalPreSelecionado(null);
    limparDeepLinkVitrineUrl();

    window.setTimeout(() => {
      if (idSecao === 'lp-inicio') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        document.getElementById(idSecao)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
  };

  return (
    <div className="min-h-screen max-w-full overflow-x-clip bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col selection:bg-emerald-500 selection:text-white transition-colors duration-200">
      {/* MENU SUPERIOR DA PÁGINA DE APRESENTAÇÃO (OCULTO AO ENTRAR NA VITRINE) */}
      {exibindoPaginaApresentacao && loja && (
        <BarraNavegacaoApresentacao
          ref={headerRef}
          loja={loja}
          isDark={isDark}
          mostrarEquipe={equipeApresentacaoAtiva}
          mostrarGaleria={galeriaApresentacaoAtiva}
          estaNaVitrine={false}
          onNavegarSecao={navegarSecaoApresentacao}
          onAbrirVitrineCompleta={() => {
            setProdutoDetalhesModal(null);
            setCorInicialDetalhesModal(null);
            setForcarVitrineCompleta(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onVoltarApresentacao={voltarParaApresentacaoInicial}
        />
      )}

      {/* HEADER NATIVO DA VITRINE COMPLETA OU CATÁLOGO PADRÃO */}
      {!exibindoPaginaApresentacao && (
        <header
          ref={headerRef}
          className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-4 pt-[max(14px,env(safe-area-inset-top))] pb-2.5 md:py-3 shadow-xs"
        >
        {/* VERSÃO MOBILE: ÍCONES NAS EXTREMIDADES + HAMBÚRGUER + CENTRO PROTEGIDO (CÂMERA PUNCH-HOLE) */}
        <div className="flex md:hidden w-full items-center justify-between gap-1.5">
          {/* Grupo Esquerdo: Logo Loja + Hambúrguer + Pedidos + Favoritos + Caderneta */}
          <div className="flex items-center gap-1 min-[390px]:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={voltarInicioCatalogo}
              className="shrink-0 bg-transparent border-0 p-0 cursor-pointer"
              title={loja?.nome_fantasia || 'Catálogo Online'}
              aria-label="Início do catálogo"
            >
              {loja?.url_logo ? (
                <img
                  src={loja.url_logo}
                  alt={loja.nome_fantasia}
                  className="h-8 w-auto max-w-[130px] object-contain shrink-0 bg-transparent border-0 p-0"
                />
              ) : (
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-white shadow text-xs ${
                    isDark ? 'bg-slate-800 border border-slate-700' : 'bg-emerald-600 border border-emerald-500'
                  }`}
                >
                  {loja?.nome_fantasia ? loja.nome_fantasia.slice(0, 2).toUpperCase() : 'HB'}
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDrawerMenuMobileAberto(true)}
              className="h-10 w-10 rounded-xl bg-emerald-50 hover:bg-emerald-100 border-2 border-emerald-500/80 text-emerald-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-emerald-400 dark:border-2 dark:border-emerald-400 font-bold transition flex items-center justify-center cursor-pointer shadow-sm shrink-0"
              title="Abrir menu do catálogo"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5 stroke-[2.25]" />
            </button>

            {modoApresentacaoAtivo && (
              <button
                type="button"
                onClick={voltarParaApresentacaoInicial}
                className="p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
                title="Voltar para Apresentação"
                aria-label="Voltar para Apresentação"
              >
                <ArrowLeft className="w-4 h-4 text-slate-700 dark:text-slate-200" />
              </button>
            )}

            <button
              type="button"
              onClick={abrirPedidosCliente}
              className="p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
              title="Meus Pedidos & Rastreamento"
              aria-label="Meus Pedidos"
            >
              <Package className="w-4 h-4 text-sky-500" />
            </button>

            {loja?.trabalha_com_agenda && (
              <button
                type="button"
                onClick={abrirAgendaCliente}
                className="relative p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
                title="Minha Agenda de Serviços"
                aria-label="Minha Agenda"
              >
                <Calendar className="w-4 h-4 text-emerald-600" />
                {qtdAgendamentosFuturosCliente > 0 && (
                  <span className="absolute -top-1 -right-1 bg-emerald-300 text-black text-[9px] font-black min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center leading-none border border-emerald-500">
                    {qtdAgendamentosFuturosCliente}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={abrirFavoritosCliente}
              className="relative p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
              title="Produtos Favoritos"
              aria-label="Favoritos"
            >
              <Star className={`w-4 h-4 ${favoritosIds.size > 0 ? 'text-amber-500 fill-amber-500' : 'text-slate-500 dark:text-slate-300'}`} />
              {favoritosIds.size > 0 && (
                <span className="absolute -top-1 -right-1 bg-amber-500 text-slate-950 text-[9px] font-black min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center leading-none border border-white dark:border-slate-900">
                  {favoritosIds.size}
                </span>
              )}
            </button>

            {exibirCadernetaCliente && (
              <button
                type="button"
                onClick={() => setModalCadernetaAberto(true)}
                className="p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
                title="Minha Caderneta — Extrato e Liquidação"
                aria-label="Minha Caderneta"
              >
                <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </button>
            )}
          </div>

          {/* Espaço Central Vazio (Proteção contra câmera frontal / punch-hole) */}
          <div className="flex-1 min-w-[8px]" aria-hidden="true" />

          {/* Grupo Direito: Notificações + Tema */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={abrirNotificacoesCliente}
              className="relative p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
              title="Notificações e Avisos"
              aria-label="Notificações"
            >
              <Bell className="w-4 h-4 text-slate-700 dark:text-slate-200" />
              {contagemNotificacoesNaoLidas > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse border-2 border-white dark:border-slate-900"></span>
              )}
            </button>

            <button
              type="button"
              onClick={alternarTema}
              className="p-1.5 min-[390px]:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
              title={isDark ? 'Alternar para Tema Claro' : 'Alternar para Tema Escuro'}
              aria-label="Alternar tema"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>
          </div>
        </div>

        {/* VERSÃO DESKTOP: CABEÇALHO ORIGINAL PRESERVADO INTEGRALMENTE */}
        <div className="hidden md:flex w-full items-center justify-between gap-4">
          {/* Identidade da Loja e Mensagem Institucional (Esquerda) */}
          <button
            type="button"
            onClick={voltarInicioCatalogo}
            className="flex items-center gap-3 min-w-0 max-w-[50%] lg:max-w-[45%] text-left cursor-pointer bg-transparent border-0 p-0"
            title={loja?.nome_fantasia ? `Voltar para a vitrine de ${loja.nome_fantasia}` : 'Voltar para a vitrine'}
          >
            {loja?.url_logo ? (
              <img src={loja.url_logo} alt={loja.nome_fantasia} className="h-10 w-auto max-w-[180px] object-contain shrink-0 bg-transparent border-0 p-0" />
            ) : (
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-white shadow text-base shrink-0 ${
                  isDark ? 'bg-slate-800 border border-slate-700' : 'bg-emerald-600 border border-emerald-500'
                }`}
              >
                {loja?.nome_fantasia ? loja.nome_fantasia.slice(0, 2).toUpperCase() : 'HB'}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="font-extrabold text-sm text-slate-900 dark:text-white leading-tight truncate">
                  {loja?.nome_fantasia || 'Catálogo Online'}
                </h1>
                <span className="text-[11px] font-semibold flex items-center gap-1 truncate text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full animate-pulse shrink-0 bg-emerald-500"></span>
                  {aceitaPedidos ? 'Aberto' : 'Mostruário'}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium leading-tight truncate mt-0.5">
                Bem-vindo ao catálogo da <strong className="font-bold text-slate-950 dark:text-white">{loja?.nome_fantasia || 'Hotamazon'}</strong>. Faça seus pedidos online aqui.
              </p>
            </div>
          </button>

          {/* Cluster de Ações da Área do Cliente (Canto Superior Direito) */}
          <div className="flex items-center gap-2 shrink-0">
            {modoApresentacaoAtivo && (
              <button
                type="button"
                onClick={voltarParaApresentacaoInicial}
                className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
                title="Voltar para a Página de Apresentação"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span>Apresentação</span>
              </button>
            )}

            {/* 1. Compras / Vitrine */}
            <button
              type="button"
              onClick={voltarInicioCatalogo}
              className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/90 dark:hover:bg-slate-800 dark:text-white dark:border-2 dark:border-emerald-400 font-bold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
              title="Início do catálogo de produtos"
            >
              <Store className="w-4 h-4 text-emerald-500" />
              <span className="hidden xl:inline">Vitrine</span>
            </button>

            {/* 2. Pedidos */}
            <button
              type="button"
              onClick={abrirPedidosCliente}
              className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
              title="Meus Pedidos & Rastreamento"
            >
              <Package className="w-4 h-4 text-sky-500" />
              <span className="hidden lg:inline">Pedidos</span>
            </button>

            {/* 2.1. Minha Agenda */}
            {loja?.trabalha_com_agenda && (
              <button
                type="button"
                onClick={abrirAgendaCliente}
                className="relative px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
                title="Minha Agenda de Serviços"
              >
                <Calendar className="w-4 h-4 text-emerald-600" />
                <span className="hidden lg:inline">Minha Agenda</span>
                {qtdAgendamentosFuturosCliente > 0 && (
                  <span className="bg-emerald-300 text-black border border-emerald-400 text-[10px] font-black px-1.5 py-0.2 rounded-full leading-none">
                    {qtdAgendamentosFuturosCliente}
                  </span>
                )}
              </button>
            )}

            {/* 3. Favoritos */}
            <button
              type="button"
              onClick={abrirFavoritosCliente}
              className="relative px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
              title="Produtos Favoritos"
            >
              <Star className={`w-4 h-4 ${favoritosIds.size > 0 ? 'text-amber-500 fill-amber-500' : 'text-slate-500 dark:text-slate-300'}`} />
              <span className="hidden lg:inline">Favoritos</span>
              {favoritosIds.size > 0 && (
                <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-1.5 py-0.2 rounded-full leading-none">
                  {favoritosIds.size}
                </span>
              )}
            </button>

            {/* 3.1 Botão Minha Conta */}
            {exibirCadernetaCliente && (
              <button
                type="button"
                onClick={() => setModalCadernetaAberto(true)}
                className="relative px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs shrink-0"
                title="Minha Conta — Extrato e Liquidação"
              >
                <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden lg:inline">Minha Conta</span>
                {saldoContaClienteExibicao > 0 && (
                  <span className="font-bold text-slate-700 dark:text-slate-300 ml-0.5">
                    {formatarMoeda(saldoContaClienteExibicao)}
                  </span>
                )}
              </button>
            )}

            {/* 4. Notificações */}
            <button
              type="button"
              onClick={abrirNotificacoesCliente}
              className="relative px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
              title="Notificações e Avisos"
            >
              <Bell className="w-4 h-4 text-slate-700 dark:text-slate-200" />
              {contagemNotificacoesNaoLidas > 0 && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse border-2 border-white dark:border-slate-900"></span>
              )}
            </button>

            {/* Toggle de Tema (Claro / Escuro) */}
            <button
              type="button"
              onClick={alternarTema}
              className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
              title={isDark ? 'Alternar para Tema Claro' : 'Alternar para Tema Escuro'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>

            {/* 5. Carrinho */}
            <button
              type="button"
              onClick={() => setDrawerCarrinhoAberto(true)}
              className="relative px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-white dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs shrink-0"
              title="Ver Carrinho de Compras"
            >
              <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden lg:inline text-slate-800 dark:text-slate-100 font-semibold">Carrinho</span>
              {totalItens > 0 && (
                <span className="font-bold text-emerald-700 dark:text-emerald-400 ml-0.5">
                  {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(total)}
                </span>
              )}
            </button>

            {/* 6. Identificação / Conta */}
            {clienteSelecionado ? (
              <div ref={menuUsuarioRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuUsuarioAberto(!menuUsuarioAberto)}
                  className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 dark:bg-slate-800/90 dark:hover:bg-slate-750 dark:border-slate-700 dark:text-slate-100 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                  title="Minha Conta"
                >
                  <div className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                    {clienteSelecionado.nome.charAt(0).toUpperCase()}
                  </div>
                  <span className="inline max-w-[120px] truncate text-slate-900 dark:text-slate-100 font-semibold">
                    Olá, {clienteSelecionado.nome.split(' ')[0]}
                  </span>
                </button>
                {renderDropdownUsuario()}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setModalOnboardingMotivo('geral');
                  setModalOnboardingAberto(true);
                }}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                title="Entrar ou Cadastrar"
              >
                <User className="w-3.5 h-3.5 text-emerald-500" />
                <span>Entrar</span>
              </button>
            )}
          </div>
        </div>
        </header>
      )}

      {/* CONTEÚDO PRINCIPAL: VISÃO DEDICADA DO PRODUTO, PÁGINA DE APRESENTAÇÃO OU VITRINE PADRÃO */}
      {produtoDetalhesModal ? (
        <ModalDetalhesProdutoCatalogo
          isOpen={Boolean(produtoDetalhesModal)}
          onClose={() => {
            setProdutoDetalhesModal(null);
            setCorInicialDetalhesModal(null);
          }}
          produto={produtoDetalhesModal}
          corInicial={corInicialDetalhesModal}
          itensCombo={itensComboPorProduto.get(produtoDetalhesModal.id) || []}
          categoriaNome={
            produtoDetalhesModal.categoria_id
              ? mapaCategorias.get(produtoDetalhesModal.categoria_id)?.nome
              : (produtoDetalhesModal as any).categoria?.nome || 'Geral'
          }
          breadcrumbCaminho={
            obterCaminhoCompletoCategoria(
              categoriasOrdenadas,
              produtoDetalhesModal.categoria_id,
              obterSubcategoriaIdProduto(produtoDetalhesModal, loja?.id),
              obterSubSubcategoriaIdProduto(produtoDetalhesModal, loja?.id),
              loja?.id
            ) || undefined
          }
          corTema={corTema}
          modoPaginaCompleta={true}
          onAdicionarAoCarrinho={adicionarAoCarrinho}
          onAbrirModalVariacao={(prod) => abrirDetalhesProduto(prod)}
          onPerguntarRubi={(prod) => {
            setMensagemRubiExterna({
              id: Date.now(),
              texto: `Olá Rubi! Gostaria de tirar uma dúvida sobre o produto "${prod.nome}". Pode me dar mais informações sobre ele?`,
              produto: prod
            });
            setRubiAbertaExterna(true);
          }}
          onVerCarrinho={() => setDrawerCarrinhoAberto(true)}
          totalItensCarrinho={totalItens}
          valorTotalCarrinho={total}
          isEsgotado={isProdutoEsgotado(produtoDetalhesModal)}
          isFavorito={Boolean(produtoDetalhesModal && favoritosIds.has(produtoDetalhesModal.id))}
          onToggleFavorito={handleToggleFavorito}
          onAgendarServico={(prod) => {
            setProdutoDetalhesModal(null);
            setCorInicialDetalhesModal(null);
            setServicoParaAgendamento(prod);
          }}
        />
      ) : exibindoPaginaApresentacao ? (
        <PaginaApresentacaoCatalogo
          loja={loja}
          categorias={categoriasOrdenadas}
          produtos={produtos}
          profissionais={profissionaisEquipe}
          isDark={isDark}
          onAbrirVitrineCompleta={() => {
            setProdutoDetalhesModal(null);
            setCorInicialDetalhesModal(null);
            setForcarVitrineCompleta(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelecionarEspecialidade={(categoriaId) => {
            setCategoriaSelecionada(categoriaId);
            setForcarVitrineCompleta(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onAgendarComProfissional={(prof) => {
            setProfissionalPreSelecionado(prof);
            setForcarVitrineCompleta(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      ) : (
        <>
          {/* BANNER DA LOJA SE HABILITADO */}
          {bannerAtivo && loja?.url_banner && (
        <div className="w-full bg-slate-950 border-b border-slate-800/80 overflow-hidden">
          <div className="max-w-6xl mx-auto">
            <img
              src={loja.url_banner}
              alt="Banner Promocional"
              className="w-full max-h-48 sm:max-h-64 object-cover"
            />
          </div>
        </div>
      )}

      {/* AVISO DE CATÁLOGO APENAS PARA CONSULTA */}
      {!aceitaPedidos && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 text-center text-xs text-amber-300 flex items-center justify-center gap-2">
          <Info className="w-4 h-4" />
          <span>Nosso catálogo online está no momento configurado apenas para consulta e mostruário de produtos.</span>
        </div>
      )}

      {loja?.sobre_loja && !loja.sobre_loja.toLowerCase().includes('faça seus pedidos online') && (
        <div className="bg-gradient-to-r from-slate-900 via-slate-950 to-slate-900 p-4 border-b border-slate-800/80 text-center">
          <p className="text-xs text-slate-300 max-w-xl mx-auto italic">
            "{loja.sobre_loja}"
          </p>
        </div>
      )}

      {/* BARRA FIXA: SELETOR DE CATEGORIAS, PESQUISA E MODOS DE EXIBIÇÃO */}
      <div
        className="sticky z-20 bg-slate-100/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 shadow-sm py-2.5 sm:py-3 transition-all"
        style={{ top: `${headerHeight}px` }}
      >
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {/* Linha Dividida: Seletor de Categorias (50%) | Botão de Carrinho (50%) */}
            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center shrink-0 order-2 sm:order-1">
              {/* Coluna Esquerda (50%): Seletor Híbrido de Categorias (Desktop Flyout / Mobile Gaveta Lateral) */}
              <div className="relative w-full sm:w-52 md:w-60">
                <SeletorCategoriasHibrido
                  categorias={categoriasOrdenadas}
                  produtos={produtos}
                  valorSelecionado={categoriaSelecionada}
                  aoSelecionar={(novaCat) => {
                    setFiltroTipoCatalogo('todos');
                    setCategoriaSelecionada(novaCat);
                  }}
                  valorTodas="todas"
                  rotuloTodas="Todas as Categorias"
                  lojaId={loja?.id}
                  isDark={isDark}
                  exibirContagem={false}
                  idOverlay="catalogo-categorias-drawer"
                  classNameBotao="w-full flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-2 dark:border-slate-400 hover:border-slate-400 dark:hover:border-emerald-400 focus:border-emerald-500 rounded-2xl pl-9 pr-3 py-2.5 sm:py-3 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none transition cursor-pointer shadow-xs relative text-left"
                />
              </div>

              {/* Coluna Direita (50%): Botão Proeminente de Carrinho de Compras */}
              <button
                type="button"
                onClick={() => setDrawerCarrinhoAberto(true)}
                className="hubi-btn-neutral w-full sm:w-auto sm:px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white border border-emerald-500 rounded-2xl px-3 py-2.5 sm:py-3 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
                title="Abrir Carrinho de Compras"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span className="truncate">Carrinho</span>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-black bg-white text-emerald-700 shadow-xs">
                  {totalItens}
                </span>
              </button>
            </div>

            {/* BUSCA E SELETORES DE MODO DE EXIBIÇÃO */}
            <div className="flex items-center gap-2 flex-1 min-w-0 order-1 sm:order-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-500 dark:text-slate-300 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="O que você está procurando hoje?"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-2 dark:border-slate-400 rounded-2xl pl-10 pr-4 py-2.5 sm:py-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-300 focus:outline-none focus:border-emerald-500 shadow-xs"
                />
              </div>

              {/* BOTÕES DE ALTERNAR MODO DE EXIBIÇÃO (LISTA / GRADE / INSTAVIEW) */}
              <div className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-2 dark:border-slate-400 rounded-2xl p-1 flex items-center gap-1 shrink-0 shadow-xs">
                <button
                  type="button"
                  onClick={() => setModoExibicaoPublico('lista')}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    modoExibicaoPublico === 'lista' ? 'bg-slate-200 dark:bg-slate-800 text-slate-950 dark:text-white font-bold shadow-xs' : 'text-slate-500 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                  title="Modo Lista"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setModoExibicaoPublico('grade')}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    modoExibicaoPublico === 'grade' ? 'bg-slate-200 dark:bg-slate-800 text-slate-950 dark:text-white font-bold shadow-xs' : 'text-slate-500 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                  title="Modo Grade"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setModoExibicaoPublico('instaview')}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    modoExibicaoPublico === 'instaview' ? 'bg-slate-200 dark:bg-slate-800 text-slate-950 dark:text-white font-bold shadow-xs' : 'text-slate-500 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                  title="Modo Instaview"
                >
                  <Smartphone className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div id="catalogo-vitrine" className="scroll-mt-28 max-w-6xl mx-auto w-full p-4 space-y-4 flex-1">
        {filtroTipoCatalogo !== 'todos' && (
          <div className="flex items-center gap-2 pb-1">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-800 dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {filtroTipoCatalogo === 'agendaveis'
                  ? 'Exibindo: Serviços para agendar'
                  : 'Exibindo: Todos os serviços'}
              </span>
              <button
                type="button"
                onClick={() => setFiltroTipoCatalogo('todos')}
                className="ml-1 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                title="Mostrar todo o catálogo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
        {profissionalPreSelecionado && (
          <div className="flex items-center justify-between gap-2 pb-1">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-300/25 border border-emerald-500/40 text-xs font-bold text-emerald-900 dark:text-emerald-300">
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Agendando com <strong>{profissionalPreSelecionado.nome_completo}</strong> — escolha o serviço desejado abaixo
              </span>
              <button
                type="button"
                onClick={() => setProfissionalPreSelecionado(null)}
                className="ml-1 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                title="Limpar profissional selecionado"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* PÍLULAS DE GRUPOS (NÍVEL 3) QUANDO SUBCATEGORIA OU GRUPO ATIVO */}
        {categoriaSelecionada !== 'todas' && (() => {
          const catAtivaObj = categoriasOrdenadas.find((c) => c.id === categoriaSelecionada);
          if (!catAtivaObj) return null;
          const nivelAtual = obterNivelCategoria(catAtivaObj.id, categoriasOrdenadas, loja?.id);
          let subcategoriaRef: Categoria | undefined;
          if (nivelAtual === 2) {
            subcategoriaRef = catAtivaObj;
          } else if (nivelAtual === 3) {
            const paiId = obterCategoriaPaiId(catAtivaObj, loja?.id);
            subcategoriaRef = paiId ? categoriasOrdenadas.find((c) => c.id === paiId) : undefined;
          }
          if (!subcategoriaRef) return null;
          const gruposNivel3 = obterSubSubcategorias(categoriasOrdenadas, subcategoriaRef.id, loja?.id);
          if (gruposNivel3.length === 0) return null;

          const totalSub = produtos.filter((p) =>
            produtoPertenceAoFiltroCategoria(p, subcategoriaRef!.id, categorias, loja?.id)
          ).length;

          return (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setCategoriaSelecionada(subcategoriaRef!.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs shrink-0 transition cursor-pointer ${
                  categoriaSelecionada === subcategoriaRef.id
                    ? isDark
                      ? 'bg-emerald-600 text-white border border-emerald-500 font-bold shadow-xs'
                      : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold shadow-xs'
                    : isDark
                    ? 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-semibold'
                    : 'bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-semibold'
                }`}
              >
                Todos de {subcategoriaRef.nome} ({totalSub})
              </button>
              {gruposNivel3.map((grupo) => {
                const ativo = categoriaSelecionada === grupo.id;
                const qtdGrupo = produtos.filter((p) =>
                  produtoPertenceAoFiltroCategoria(p, grupo.id, categorias, loja?.id)
                ).length;
                return (
                  <button
                    key={grupo.id}
                    type="button"
                    onClick={() => setCategoriaSelecionada(grupo.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs shrink-0 transition cursor-pointer ${
                      ativo
                        ? isDark
                          ? 'bg-emerald-600 text-white border border-emerald-500 font-bold shadow-xs'
                          : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold shadow-xs'
                        : isDark
                        ? 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-semibold'
                        : 'bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-semibold'
                    }`}
                  >
                    {grupo.nome} ({qtdGrupo})
                  </button>
                );
              })}
            </div>
          );
        })()}

        {/* LISTAGEM DE PRODUTOS NOS 3 MODOS (COM AGRUPAMENTO EM BLOCOS) */}
        {carregando ? (
          <div className="text-center py-20 text-slate-500 text-sm">Carregando catálogo...</div>
        ) : produtosFiltrados.length === 0 ? (
          <div className="text-center py-20 text-slate-500 text-sm">Nenhum produto disponível no momento.</div>
        ) : (
          <div className="space-y-6 pt-2">
            {blocosProdutosCatalogo.map((bloco) => {
              const agruparPorSubcategoria = deveAgruparPorSubcategoria(
                categoriaSelecionada,
                categoriasOrdenadas,
                loja?.id
              );
              const subgruposFolhaBrutos = agruparPorSubcategoria // 🔴 [ALTERAÇÃO]
                ? agruparItensPorCategoriaFolha(bloco.produtos, categoriasOrdenadas, loja?.id)
                : [{ categoriaId: bloco.categoriaId, categoriaNome: '', itens: bloco.produtos }];
              // 🔴 [INCLUSÃO] Ordena seções alfabeticamente pelo título exibido (mantendo Outros/Geral ao final), ordena itens (pt-BR) e expande cores quando ativo
              const subgruposFolha = subgruposFolhaBrutos
                .map((subgrupo) => {
                  const itensOrdenados = [...subgrupo.itens].sort((a, b) =>
                    (a.nome || '').localeCompare(b.nome || '', 'pt-BR', { sensitivity: 'base' })
                  );
                  const cards = expandirProdutosParaVitrine(itensOrdenados, {
                    expandirCores: expandirCoresVitrine,
                    controlaEstoque: controlaEstoqueLoja,
                    getEstoqueTotal,
                    isProdutoEsgotado
                  });
                  return {
                    ...subgrupo,
                    tituloExibicao: subgrupo.categoriaNome
                      ? obterTituloSecaoCatalogo(subgrupo, categoriasOrdenadas, loja?.id)
                      : '',
                    itens: itensOrdenados,
                    cards,
                  };
                })
                .filter((subgrupo) => subgrupo.cards.length > 0)
                .sort((a, b) => {
                  const ehOutrosA =
                    !a.categoriaId || /^(outros|geral(\s*\/\s*outros)?)$/i.test(a.tituloExibicao.trim());
                  const ehOutrosB =
                    !b.categoriaId || /^(outros|geral(\s*\/\s*outros)?)$/i.test(b.tituloExibicao.trim());
                  if (ehOutrosA !== ehOutrosB) return ehOutrosA ? 1 : -1;
                  return a.tituloExibicao.localeCompare(b.tituloExibicao, 'pt-BR', { sensitivity: 'base' });
                });
              if (subgruposFolha.length === 0) return null;
              const totalCardsBloco = subgruposFolha.reduce((acc, sg) => acc + sg.cards.length, 0);
              const ocultarCabecalhoSubgrupoUnico =
                Boolean(bloco.categoriaNome) &&
                subgruposFolha.length === 1 &&
                subgruposFolha[0].categoriaId === bloco.categoriaId;

              return (
              <section key={bloco.categoriaId} className="space-y-4">
                {categoriaSelecionada === 'todas' && bloco.categoriaNome && (
                  <div className="flex items-center gap-2.5 pt-2 pb-1 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-base leading-none" aria-hidden="true">
                      {bloco.emoji}
                    </span>
                    <h2 className="text-sm sm:text-base font-black tracking-tight text-slate-900 dark:text-slate-100">
                      {bloco.categoriaNome}
                    </h2>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                      {totalCardsBloco}
                    </span>
                  </div>
                )}

                <div className="space-y-5">
                  {subgruposFolha.map((subgrupo) => (
                    <div key={subgrupo.categoriaId || 'sem-categoria'} className="space-y-3">
                      {agruparPorSubcategoria &&
                        subgrupo.categoriaNome &&
                        !ocultarCabecalhoSubgrupoUnico && (
                          <div className="flex items-center gap-2 pl-2.5 border-l-4 border-emerald-500 py-0.5">
                            <h3 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                              {/* 🔴 [ALTERAÇÃO] Exibe o título pré-resolvido e ordenado (Subcategoria + Grupo quando Nível 3) */}
                              {subgrupo.tituloExibicao}
                            </h3>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {subgrupo.cards.length}
                            </span>
                          </div>
                        )}

                      {modoExibicaoPublico === 'lista' ? (
                        /* ================= MODO LISTA ================= */
                        <div className="space-y-2.5">
                          {subgrupo.cards.map((card: CardProdutoVitrine) => {
                            const { produto, fotoUrl, esgotado, corNome, eixoCor } = card;
                            const corInicialCard: CorInicialSelecao | null =
                              corNome && eixoCor ? { valor: corNome, eixo: eixoCor } : null;
                            const badgeCatTexto = obterTextoBadgeCategoriaProduto(produto, categorias, loja?.id);

                            return (
                              <div
                                key={card.cardKey}
                                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex items-center justify-between gap-3 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div
                                    onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                    className="relative w-14 aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900/60 shrink-0 cursor-pointer hover:opacity-90 transition group/photo"
                                    title="Clique para ver fotos e detalhes"
                                  >
                                    {fotoUrl ? (
                                      <img src={fotoUrl} alt={corNome ? `${produto.nome} - ${corNome}` : produto.nome} className="w-full h-full object-cover object-center group-hover/photo:scale-105 transition duration-200" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 select-none">
                                        <span className="text-[10px] sm:text-xs font-medium text-center leading-tight select-none">Sem foto</span>
                                      </div>
                                    )}
                                    {esgotado && (
                                      <span className="absolute inset-0 bg-black/70 flex items-center justify-center text-[9px] font-black text-rose-300">
                                        ESGOTADO
                                      </span>
                                    )}
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                      {!agruparPorSubcategoria && badgeCatTexto && (
                                        <span className="inline-block px-1.5 py-0.2 rounded text-[9px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                                          {badgeCatTexto}
                                        </span>
                                      )}
                                      {produto.eh_combo && (
                                        <span className="inline-block px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-300 text-black border border-emerald-400 uppercase tracking-wider">
                                          Kit / Combo
                                        </span>
                                      )}
                                    </div>
                                    <h3
                                      onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                      className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate cursor-pointer hover:underline"
                                      title={corNome ? `${produto.nome} - ${corNome}` : 'Ver detalhes do produto'}
                                    >
                                      {produto.nome}
                                    </h3>
                                    {renderizarIndicadorVariacoesCard(card)}
                                    {produto.descricao && (
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{formatarResumoDescricao(produto.descricao)}</p>
                                    )}
                                    <div className="flex items-baseline gap-2 mt-1">
                                      {card.precoOriginalRiscado && (
                                        <span className="text-[11px] text-slate-400 dark:text-slate-500 line-through">
                                          {formatarMoeda(card.precoOriginalRiscado)}
                                        </span>
                                      )}
                                      <span className="font-black text-sm text-slate-950 dark:text-white">
                                        {card.precoMaximo > card.precoMinimo
                                          ? `A partir de ${formatarMoeda(card.precoMinimo)}`
                                          : formatarMoeda(card.precoMinimo)}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleFavorito(produto.id);
                                    }}
                                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition cursor-pointer text-slate-400 hover:text-amber-500"
                                    title={favoritosIds.has(produto.id) ? 'Remover dos favoritos' : 'Favoritar produto'}
                                  >
                                    <Star
                                      className={`w-4 h-4 ${
                                        favoritosIds.has(produto.id) ? 'text-amber-500 fill-amber-500 dark:text-amber-400 dark:fill-amber-400' : 'text-slate-400'
                                      }`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                    className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
                                    title="Ver Detalhes do Produto"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200 shrink-0" />
                                    <span className="hidden sm:inline">Detalhar</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={esgotado}
                                    onClick={() => {
                                      if (esgotado) return;
                                      if (corNome) {
                                        if (card.variacaoUnicaDisponivel) {
                                          adicionarAoCarrinho(produto, card.variacaoUnicaDisponivel);
                                        } else {
                                          abrirDetalhesProduto(produto, corInicialCard);
                                        }
                                      } else if (produto.tem_variacoes && produto.variacoes && produto.variacoes.length > 0) {
                                        abrirDetalhesProduto(produto);
                                      } else if (produto.tipo_item === 'servico' && produto.requer_agendamento) {
                                        setServicoParaAgendamento(produto);
                                      } else {
                                        adicionarAoCarrinho(produto);
                                      }
                                    }}
                                    className={`px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 transition shadow-xs ${
                                      esgotado
                                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 font-semibold cursor-not-allowed opacity-60'
                                        : 'hubi-btn-neutral bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 dark:border-2 dark:border-emerald-400 cursor-pointer active:scale-95'
                                    }`}
                                  >
                                    {esgotado ? (
                                      <span>Esgotado</span>
                                    ) : produto.tipo_item === 'servico' && produto.requer_agendamento ? (
                                      <>
                                        <Calendar className="w-3.5 h-3.5" />
                                        <span>Agendar Horário</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="w-3.5 h-3.5" />
                                        <span className="hidden sm:inline">Adicionar</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : modoExibicaoPublico === 'instaview' ? (
                        /* ================= MODO INSTAVIEW (FEED) ================= */
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-4xl mx-auto">
                          {subgrupo.cards.map((card: CardProdutoVitrine) => {
                            const { produto, fotoUrl, esgotado, corNome, eixoCor } = card;
                            const corInicialCard: CorInicialSelecao | null =
                              corNome && eixoCor ? { valor: corNome, eixo: eixoCor } : null;

                            return (
                              <div
                                key={card.cardKey}
                                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm flex flex-col justify-between"
                              >
                                <div
                                  onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                  className="relative aspect-square w-full overflow-hidden bg-slate-100 dark:bg-slate-900/60 cursor-pointer hover:opacity-95 transition group/photo"
                                  title="Clique para ver fotos e detalhes"
                                >
                                  {fotoUrl ? (
                                    <img src={fotoUrl} alt={corNome ? `${produto.nome} - ${corNome}` : produto.nome} className="w-full h-full object-cover object-center group-hover/photo:scale-102 transition duration-300" />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center p-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 select-none">
                                      <span className="text-[10px] sm:text-xs font-medium text-center leading-tight select-none">Sem foto</span>
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleFavorito(produto.id);
                                    }}
                                    className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/90 dark:bg-slate-900/80 backdrop-blur-xs flex items-center justify-center border border-slate-200 dark:border-slate-700/60 shadow transition hover:scale-110 active:scale-95 cursor-pointer"
                                    title={favoritosIds.has(produto.id) ? 'Remover dos favoritos' : 'Favoritar produto'}
                                  >
                                    <Star
                                      className={`w-4 h-4 transition-colors ${
                                        favoritosIds.has(produto.id)
                                          ? 'text-amber-500 fill-amber-500 dark:text-amber-400 dark:fill-amber-400'
                                          : 'text-slate-400 hover:text-amber-500'
                                      }`}
                                    />
                                  </button>
                                  {esgotado && (
                                    <div className="absolute inset-0 bg-black/75 flex items-center justify-center">
                                      <span className="bg-rose-600 text-white font-black text-xs px-4 py-1 rounded-full shadow-lg">
                                        ESGOTADO
                                      </span>
                                    </div>
                                  )}
                                  {produto.eh_combo && (
                                    <span className="absolute top-3 left-3 z-10 bg-emerald-300 text-black border border-emerald-400 font-bold text-[10px] px-2.5 py-0.5 rounded-full shadow">
                                      Kit / Combo
                                    </span>
                                  )}
                                  {produto.destaque && (
                                    <span className="absolute bottom-3 left-3 bg-amber-500 text-slate-950 font-black text-[10px] px-2.5 py-0.5 rounded-full shadow">
                                      ★ Destaque
                                    </span>
                                  )}
                                </div>

                                <div className="p-4 space-y-3">
                                  <div>
                                    <h3
                                      onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                      className="font-bold text-sm text-slate-900 dark:text-slate-100 cursor-pointer hover:underline"
                                      title={corNome ? `${produto.nome} - ${corNome}` : 'Ver detalhes'}
                                    >
                                      {produto.nome}
                                    </h3>
                                    {renderizarIndicadorVariacoesCard(card)}
                                    {produto.descricao && (
                                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">{formatarResumoDescricao(produto.descricao)}</p>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                                    <div>
                                      {card.precoOriginalRiscado && (
                                        <span className="text-[11px] text-slate-400 dark:text-slate-500 line-through block leading-none">
                                          {formatarMoeda(card.precoOriginalRiscado)}
                                        </span>
                                      )}
                                      <span className="text-base font-black text-slate-950 dark:text-white">
                                        {card.precoMaximo > card.precoMinimo
                                          ? `A partir de ${formatarMoeda(card.precoMinimo)}`
                                          : formatarMoeda(card.precoMinimo)}
                                      </span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center gap-1.5 cursor-pointer text-xs shadow-xs"
                                        title="Ver detalhes do produto"
                                      >
                                        <Eye className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0" />
                                        <span>Detalhar</span>
                                      </button>

                                      <button
                                        type="button"
                                        disabled={esgotado}
                                        onClick={() => {
                                          if (esgotado) return;
                                          if (corNome) {
                                            if (card.variacaoUnicaDisponivel) {
                                              adicionarAoCarrinho(produto, card.variacaoUnicaDisponivel);
                                            } else {
                                              abrirDetalhesProduto(produto, corInicialCard);
                                            }
                                          } else if (produto.tem_variacoes && produto.variacoes && produto.variacoes.length > 0) {
                                            abrirDetalhesProduto(produto);
                                          } else if (produto.tipo_item === 'servico' && produto.requer_agendamento) {
                                            setServicoParaAgendamento(produto);
                                          } else {
                                            adicionarAoCarrinho(produto);
                                          }
                                        }}
                                        className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition ${
                                          esgotado
                                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 font-semibold cursor-not-allowed opacity-60'
                                            : 'hubi-btn-neutral bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 dark:border-2 dark:border-emerald-400 cursor-pointer active:scale-95'
                                        }`}
                                      >
                                        {esgotado ? (
                                          <span>Esgotado</span>
                                        ) : produto.tipo_item === 'servico' && produto.requer_agendamento ? (
                                          <>
                                            <Calendar className="w-4 h-4" />
                                            <span>Agendar Horário</span>
                                          </>
                                        ) : (
                                          <>
                                            <ShoppingBag className="w-4 h-4" />
                                            <span>Adicionar</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        /* ================= MODO GRADE (DEFAULT) ================= */
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 md:gap-4">
                          {subgrupo.cards.map((card: CardProdutoVitrine) => {
                            const { produto, fotoUrl, esgotado, corNome, eixoCor } = card;
                            const corInicialCard: CorInicialSelecao | null =
                              corNome && eixoCor ? { valor: corNome, eixo: eixoCor } : null;

                            return (
                              <div
                                key={card.cardKey}
                                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col justify-between shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition group"
                              >
                                <div>
                                  <div
                                    onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                    className="relative aspect-square w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900/60 mb-2.5 cursor-pointer hover:opacity-95 transition group/photo"
                                    title="Clique para ver fotos e detalhes"
                                  >
                                    {fotoUrl ? (
                                      <img
                                        src={fotoUrl}
                                        alt={corNome ? `${produto.nome} - ${corNome}` : produto.nome}
                                        className="w-full h-full object-cover object-center group-hover/photo:scale-105 transition duration-300"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center p-2 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 select-none">
                                        <span className="text-[10px] sm:text-xs font-medium text-center leading-tight select-none">Sem foto</span>
                                      </div>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleFavorito(produto.id);
                                      }}
                                      className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-white/90 dark:bg-slate-900/80 backdrop-blur-xs flex items-center justify-center border border-slate-200 dark:border-slate-700/60 shadow transition hover:scale-110 active:scale-95 cursor-pointer"
                                      title={favoritosIds.has(produto.id) ? 'Remover dos favoritos' : 'Favoritar produto'}
                                    >
                                      <Star
                                        className={`w-3.5 h-3.5 transition-colors ${
                                          favoritosIds.has(produto.id)
                                            ? 'text-amber-500 fill-amber-500 dark:text-amber-400 dark:fill-amber-400'
                                            : 'text-slate-400 hover:text-amber-500'
                                        }`}
                                      />
                                    </button>
                                    {produto.eh_combo && (
                                      <span className="absolute top-2 left-2 z-10 bg-emerald-300 text-black border border-emerald-400 text-[9px] font-bold px-1.5 py-0.5 rounded shadow">
                                        Kit / Combo
                                      </span>
                                    )}
                                    {esgotado ? (
                                      <div className="absolute inset-0 bg-black/70 flex items-center justify-center">
                                        <span className="bg-rose-600 text-white font-black text-[9px] px-2 py-0.5 rounded shadow">
                                          ESGOTADO
                                        </span>
                                      </div>
                                    ) : (
                                      produto.promocao_ativa && produto.preco_promocional && (
                                        <span className="absolute bottom-2 left-2 bg-rose-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded shadow">
                                          OFERTA
                                        </span>
                                      )
                                    )}
                                  </div>

                                  <h3
                                    onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                    className="font-bold text-xs text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug cursor-pointer hover:underline"
                                    title={corNome ? `${produto.nome} - ${corNome}` : 'Ver detalhes do produto'}
                                  >
                                    {produto.nome}
                                  </h3>
                                  {renderizarIndicadorVariacoesCard(card)}
                                </div>

                                <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    {card.precoOriginalRiscado && (
                                      <span className="text-[10px] text-slate-400 dark:text-slate-500 line-through block leading-none">
                                        {formatarMoeda(card.precoOriginalRiscado)}
                                      </span>
                                    )}
                                    <span className="font-black text-sm text-slate-950 dark:text-white leading-tight block">
                                      {card.precoMaximo > card.precoMinimo && (
                                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block leading-none">
                                          A partir de
                                        </span>
                                      )}
                                      {formatarMoeda(card.precoMinimo)}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => abrirDetalhesProduto(produto, corInicialCard)}
                                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-900 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 dark:text-slate-100 dark:border-2 dark:border-slate-400 font-semibold transition flex items-center justify-center cursor-pointer shadow-xs"
                                      title="Ver Detalhes do Produto"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-slate-700 dark:text-slate-200" />
                                    </button>

                                    <button
                                      type="button"
                                      disabled={esgotado}
                                      onClick={() => {
                                        if (esgotado) return;
                                        if (corNome) {
                                          if (card.variacaoUnicaDisponivel) {
                                            adicionarAoCarrinho(produto, card.variacaoUnicaDisponivel);
                                          } else {
                                            abrirDetalhesProduto(produto, corInicialCard);
                                          }
                                        } else if (produto.tem_variacoes && produto.variacoes && produto.variacoes.length > 0) {
                                          abrirDetalhesProduto(produto);
                                        } else if (produto.tipo_item === 'servico' && produto.requer_agendamento) {
                                          setServicoParaAgendamento(produto);
                                        } else {
                                          adicionarAoCarrinho(produto);
                                        }
                                      }}
                                      className={`w-8 h-8 rounded-xl flex items-center justify-center transition shadow-xs font-bold ${
                                        esgotado
                                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 font-semibold cursor-not-allowed opacity-60'
                                          : 'hubi-btn-neutral bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 dark:border-2 dark:border-emerald-400 cursor-pointer active:scale-95'
                                      }`}
                                      title={esgotado ? 'Produto Esgotado' : produto.tipo_item === 'servico' && produto.requer_agendamento ? 'Agendar Horário' : 'Adicionar ao Pedido'}
                                    >
                                      {esgotado ? (
                                        <X className="w-4 h-4 text-slate-400" />
                                      ) : produto.tipo_item === 'servico' && produto.requer_agendamento ? (
                                        <Calendar className="w-4 h-4" />
                                      ) : (
                                        <Plus className="w-4 h-4" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
              );
            })}
          </div>
        )}
      </div>
        </>
      )}

      {drawerCarrinhoAberto && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerCarrinhoAberto(false);
          }}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex justify-end z-[60] animate-in fade-in overscroll-contain cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col animate-in slide-in-from-right duration-200 cursor-default"
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>Seu Pedido</span>
              </h3>
              <div className="flex items-center gap-2">
                {carrinho.length > 0 && (
                  <button
                    type="button"
                    onClick={handleLimparCarrinho}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 hover:border-rose-500/40 transition cursor-pointer"
                    title="Limpar todos os itens do carrinho"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Limpar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerCarrinhoAberto(false)}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* TERMÔMETROS ULTRA-COMPACTOS (ATACADO & FRETE GRÁTIS) */}
            {carrinho.length > 0 && (() => {
              const atacadoAtivoNaLoja = Boolean(
                regrasAtivas?.tiposVendaAtivos?.atacado ||
                regrasAtivas?.tiposVendaAtivos?.distribuidor
              );
              const temMetaGlobalAtacado = Boolean(
                regrasAtivas?.tiposVendaAtivos?.atacado &&
                regrasAtivas?.tipoMinimoAtacado !== 'minimo_sku' &&
                (Number(regrasAtivas?.qtdTotalMinimaAtacado || 0) > 0 || Number(regrasAtivas?.valorMinimoAtacado || 0) > 0)
              );
              const temMetaGlobalAuto = Boolean(
                regrasAtivas?.tiposVendaAtivos?.distribuidor &&
                regrasAtivas?.tipoMinimoDistribuidor !== 'minimo_sku' &&
                (Number(regrasAtivas?.qtdTotalMinimaAutoatacado || 0) > 0 || Number(regrasAtivas?.valorMinimoAutoatacado || 0) > 0)
              );

              const temRegraAtacado = Boolean(
                atacadoAtivoNaLoja && (
                  temMetaGlobalAtacado ||
                  temMetaGlobalAuto ||
                  avaliacaoCarrinho.proximoNivel ||
                  avaliacaoCarrinho.tabelaAtiva !== 'varejo'
                )
              );

              const freteGratisAtivo = Boolean(configShippingLoja?.frete_gratis_ativo ?? loja?.frete_gratis_ativo ?? cartContext?.freteGratisAtivo);
              const valorMinimoFreteGratis = Number(configShippingLoja?.frete_gratis_valor_minimo ?? loja?.frete_gratis_valor_minimo ?? cartContext?.freteGratisValorMinimo) || 0;
              const isRetiradaSelecionada = pedidoEntrega?.tipo_atendimento === 'retirada';
              const temRegraFreteGratis =
                temProdutoFisicoCatalogo && !isRetiradaSelecionada && freteGratisAtivo && valorMinimoFreteGratis > 0;
              const valorFaltante = Math.max(0, valorMinimoFreteGratis - subtotalProdutosFisicosCatalogo);
              const percentual = valorMinimoFreteGratis > 0 
                ? Math.min(100, Math.round((subtotalProdutosFisicosCatalogo / valorMinimoFreteGratis) * 100)) 
                : 0;

              if (!temRegraAtacado && !temRegraFreteGratis) return null;

              return (
                <div className="px-3.5 py-2.5 mx-4 mt-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm">
                  {/* Linha 1: Atacado / Volume */}
                  {temRegraAtacado && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs sm:text-[13px]">
                        <span className="text-slate-900 dark:text-slate-100 font-bold flex items-center gap-1.5 truncate">
                          {avaliacaoCarrinho.proximoNivel ? (
                            <>
                              <Tag className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="truncate">
                                Faltam <b className="text-emerald-600 dark:text-emerald-400 font-black">
                                  {(() => {
                                    const isAuto = avaliacaoCarrinho.proximoNivel === 'autoatacado';
                                    const tipoMin = isAuto ? regrasAtivas.tipoMinimoDistribuidor : regrasAtivas.tipoMinimoAtacado;
                                    const qtdMin = isAuto ? regrasAtivas.qtdTotalMinimaAutoatacado : regrasAtivas.qtdTotalMinimaAtacado;
                                    const valMin = isAuto ? regrasAtivas.valorMinimoAutoatacado : regrasAtivas.valorMinimoAtacado;

                                    if (tipoMin === 'quantidade' || tipoMin === 'quantidade_total' || (Number(qtdMin) > 0 && (!valMin || Number(valMin) <= 0))) {
                                      const faltamPecas = avaliacaoCarrinho.faltaPecasParaProximo;
                                      return `${faltamPecas} ${faltamPecas === 1 ? 'peça' : 'peças'}`;
                                    }
                                    return `R$ ${avaliacaoCarrinho.faltaValorParaProximo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                                  })()}
                                </b> para {avaliacaoCarrinho.proximoNivel === 'autoatacado' ? 'Distribuidor' : 'Atacado'}!
                              </span>
                            </>
                          ) : avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? (
                            <>
                              <Zap className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                              <span className="text-amber-600 dark:text-amber-300 font-black">Distribuidor Conquistado!</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="text-emerald-600 dark:text-emerald-300 font-black">Preço de Atacado Liberado!</span>
                            </>
                          )}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                            {avaliacaoCarrinho.progressoGeralPercent}%
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-950 rounded-full overflow-hidden border border-slate-300 dark:border-slate-800/80">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                          style={{ width: `${avaliacaoCarrinho.progressoGeralPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Linha 2: Frete Grátis com Subsídio em Upgrade */}
                  {temRegraFreteGratis && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs sm:text-[13px]">
                        <span className="text-slate-900 dark:text-slate-100 font-bold flex items-center gap-1.5 truncate">
                          {valorFaltante === 0 ? (
                            <>
                              <Gift className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="text-emerald-600 dark:text-emerald-400 font-black truncate">🎉 Você ganhou Frete Grátis!</span>
                            </>
                          ) : (
                            <>
                              <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span className="truncate">
                                Faltam <b className="text-emerald-600 dark:text-emerald-400 font-black">
                                  R$ {valorFaltante.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </b> para Frete Grátis!
                              </span>
                            </>
                          )}
                        </span>
                        <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                          {percentual}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                          style={{ width: `${percentual}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
              {carrinho.length === 0 ? (
                <div className="text-center py-16 text-slate-500 text-sm">Seu carrinho está vazio.</div>
              ) : (
                carrinho.map((item, idx) => {
                  const precoVarejoItem = Number(item.variacao ? item.variacao.preco_venda_varejo : item.produto.preco_venda_varejo) || 0;
                  const precoUnitarioAtivo = calcularPrecoUnitarioPorTabela(
                    item.produto,
                    item.variacao,
                    avaliacaoCarrinho.tabelaAtiva,
                    avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? regrasAtivas.descontoAutoatacado : regrasAtivas.descontoAtacado,
                    item.quantidade,
                    regrasAtivas
                  );
                  const subtotalItem = precoUnitarioAtivo * item.quantidade;
                  const minAtacado = (regrasAtivas.tipoMinimoAtacado === 'minimo_sku' && item.produto.tipo_minimo_atacado === 'minimo_sku' && Number(item.produto.qtd_minima_atacado) > 0) ? Number(item.produto.qtd_minima_atacado) : 0;
                  const minDistribuidor = (regrasAtivas.tipoMinimoDistribuidor === 'minimo_sku' && item.produto.tipo_minimo_autoatacado === 'minimo_sku' && Number(item.produto.qtd_minima_autoatacado) > 0) ? Number(item.produto.qtd_minima_autoatacado) : 0;
                  const msgVolume = minDistribuidor > 0 && (item.quantidade >= minAtacado || minAtacado === 0)
                    ? `Mínimo ${minDistribuidor} para distribuidor`
                    : minAtacado > 0
                    ? `Mínimo ${minAtacado} para atacado`
                    : null;

                  return (
                    <div key={item.id || idx} className="bg-slate-50 dark:bg-slate-800/60 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate">{item.produto.nome}</h4>
                          {item.variacao && (
                            <span className="text-[10px] text-slate-400 block">
                              {item.variacao.valor_variacao_1} {item.variacao.valor_variacao_2 ? `- ${item.variacao.valor_variacao_2}` : ''}
                            </span>
                          )}
                          <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                            {precoUnitarioAtivo < precoVarejoItem && (
                              <span className="text-[10px] text-slate-500 line-through">
                                R$ {(precoVarejoItem * item.quantidade).toFixed(2)}
                              </span>
                            )}
                            <span className="text-xs font-bold text-emerald-400">
                              R$ {subtotalItem.toFixed(2)}
                            </span>
                            {msgVolume ? (
                              <span className="text-[10px] text-amber-500 dark:text-amber-400 font-medium">
                                • {msgVolume}
                              </span>
                            ) : ehProdutoFracionado(item.produto) ? (
                              <span className="text-[10px] text-slate-400">
                                ({formatarLinhaCalculoItem(item.quantidade, precoUnitarioAtivo, obterSiglaUnidade(item.produto))})
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => removerItemCarrinho(idx)}
                            className="p-1.5 rounded-lg text-rose-400/80 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                            title="Remover produto do carrinho"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>

                          {item.agendamento ? (
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 px-2">1 vaga</span>
                          ) : (
                            <div className="flex items-center border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
                              <button
                                type="button"
                                onClick={() => {
                                  const passo = ehProdutoFracionado(item.produto) ? 0.1 : 1;
                                  atualizarQtdCarrinho(idx, Number((item.quantidade - passo).toFixed(3)));
                                }}
                                className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span
                                onClick={() => {
                                  if (ehProdutoFracionado(item.produto)) {
                                    setItemPesagemCatalogo({
                                      produto: item.produto,
                                      variacao: item.variacao,
                                      quantidadeAtual: item.quantidade,
                                      indexCarrinho: idx
                                    });
                                  }
                                }}
                                title={ehProdutoFracionado(item.produto) ? "Clique para informar a quantidade/medida" : undefined}
                                className={`px-2 text-xs font-bold text-slate-900 dark:text-slate-100 min-w-[20px] text-center ${
                                  ehProdutoFracionado(item.produto) ? 'cursor-pointer hover:text-emerald-400 underline decoration-dotted' : ''
                                }`}
                              >
                                {formatarQuantidadeUnidade(item.quantidade, obterSiglaUnidade(item.produto))}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const passo = ehProdutoFracionado(item.produto) ? 0.1 : 1;
                                  atualizarQtdCarrinho(idx, Number((item.quantidade + passo).toFixed(3)));
                                }}
                                className="p-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {item.agendamento && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 flex items-center gap-2 text-[11px] text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-2.5 py-1.5 rounded-lg">
                          <Calendar className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                          <span className="truncate">
                            <strong>{formatarDataPtBr(item.agendamento.data_agendamento)}</strong> às <strong>{item.agendamento.hora_inicio}</strong> • {item.agendamento.profissional_nome} ({item.agendamento.modalidade_local === 'loja' ? 'Na Loja' : 'A Domicílio'})
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {carrinho.length > 0 && (
                <form id="formCheckout" onSubmit={handleFinalizarPedido} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div>
                    <input
                      type="text"
                      placeholder="Observações do pedido (opcional)..."
                      value={observacoes}
                      onChange={(e) => setObservacoes(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>

                  {/* CAMPO DE CUPOM DE DESCONTO */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Possui cupom de desconto?</span>
                    </span>

                    {cupomAplicado ? (
                      <div className="p-2.5 bg-slate-100 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-500/40 rounded-xl flex items-center justify-between shadow-2xs">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold text-xs">
                            ✓
                          </div>
                          <div>
                            <span className="text-xs font-black text-slate-900 dark:text-slate-100">{cupomAplicado.codigo}</span>
                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block">
                              {freteGratisCupom ? 'Frete Grátis Aplicado' : `R$ ${descontoCupom.toFixed(2)} OFF`}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoverCupom}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition text-xs cursor-pointer"
                          title="Remover cupom"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="CÓDIGO DO CUPOM"
                            value={codigoCupomInput}
                            onChange={(e) => setCodigoCupomInput(e.target.value.toUpperCase())}
                            className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 font-bold placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:font-normal focus:outline-none focus:border-emerald-500 tracking-wider"
                          />
                          <button
                            type="button"
                            onClick={handleAplicarCupom}
                            disabled={!codigoCupomInput.trim() || validandoCupom}
                            className="hubi-btn-neutral px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs transition cursor-pointer shrink-0"
                          >
                            {validandoCupom ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Aplicar'}
                          </button>
                        </div>

                        {mensagemCupom && (
                          <span
                            className={`text-[10px] block ${
                              mensagemCupom.tipo === 'sucesso' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-medium'
                            }`}
                          >
                            {mensagemCupom.texto}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </form>
              )}
            </div>

            {carrinho.length > 0 && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 space-y-3">
                <div className="space-y-2">
                  {/* Linha Subtotal */}
                  <div className="flex items-center justify-between py-1 px-1">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 text-left">
                      Subtotal:
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums w-28 text-right">
                        {formatarMoeda(subtotal)}
                      </span>
                      <div className="w-20 shrink-0" aria-hidden="true" />
                    </div>
                  </div>

                  {/* Desconto de Cupom se houver */}
                  {descontoCupom > 0 && (
                    <div className="flex items-center justify-between py-0.5 px-1 text-emerald-600 dark:text-emerald-400">
                      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 text-left">
                        Desconto Cupom ({cupomAplicado?.codigo}):
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums w-28 text-right">
                          - {formatarMoeda(descontoCupom)}
                        </span>
                        <div className="w-20 shrink-0" aria-hidden="true" />
                      </div>
                    </div>
                  )}

                  {/* Seletor de Entrega para Pedido Híbrido (Produto Físico + Serviço em Domicílio) */}
                  {isPedidoHibridoCatalogo && temServicoDomicilioCatalogo && (
                    <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700/50 space-y-1.5">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 block text-left">
                        Como deseja receber os produtos físicos?
                      </span>
                      <div className="grid grid-cols-1 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLevarProdutoNoAtendimento(true);
                            setPedidoEntrega(null);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            levarProdutoNoAtendimento
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Receber produtos junto com o técnico no dia do atendimento (Frete Grátis)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLevarProdutoNoAtendimento(false);
                          }}
                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                            !levarProdutoNoAtendimento
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          Receber produtos antes por entrega/frete
                        </button>
                      </div>
                    </div>
                  )}

                  {valorTaxaDomicilioCatalogo > 0 && (
                    <div className="flex items-center justify-between py-2 px-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 shadow-xs">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 text-left">
                        Taxa de Visita (Domicílio):
                      </span>
                      <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        + {formatarMoeda(valorTaxaDomicilioCatalogo)}
                      </span>
                    </div>
                  )}

                  {/* Linha Forma de Entrega */}
                  {temProdutoFisicoCatalogo && !isEntregaIntegradaNaVisita && (
                  <div className="flex items-center justify-between py-2 px-2.5 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 shadow-xs">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 text-left">
                      Forma de Entrega:
                    </span>
                    <div className="flex items-center gap-2">
                      <div className="text-sm font-bold tabular-nums w-28 text-right truncate">
                        {!pedidoEntrega ? (
                          elegivelFreteGratisLoja ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">Frete Grátis</span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400 font-medium text-xs">Não selecionada</span>
                          )
                        ) : pedidoEntrega.tipo_atendimento === 'retirada' ? (
                          <span className="text-slate-900 dark:text-slate-200 font-bold text-xs">Retirar na Loja</span>
                        ) : (pedidoEntrega.servico_codigo === 'frete_a_combinar' || pedidoEntrega.forma_entrega_nome === 'Frete a Combinar') ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">A Combinar</span>
                        ) : (pedidoEntrega.is_frete_gratis || valorFreteEfetivo === 0 || freteGratisCupom) ? (
                          <div className="flex flex-col items-end leading-tight">
                            {pedidoEntrega.valor_original != null && pedidoEntrega.valor_original > 0 && (
                              <span className="text-[10px] line-through text-slate-400 dark:text-slate-300 font-semibold">
                                {formatarMoeda(pedidoEntrega.valor_original)}
                              </span>
                            )}
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">Frete Grátis</span>
                          </div>
                        ) : pedidoEntrega.valor_subsidio && pedidoEntrega.valor_subsidio > 0 && pedidoEntrega.valor_original ? (
                          <div className="flex flex-col items-end leading-tight">
                            <span className="text-[10px] line-through text-slate-400 dark:text-slate-300 font-semibold">
                              {formatarMoeda(pedidoEntrega.valor_original)}
                            </span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                              {formatarMoeda(valorFreteEfetivo)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">{formatarMoeda(valorFreteEfetivo)}</span>
                        )}
                      </div>

                      <div className="w-20 flex justify-end shrink-0">
                        <button
                          type="button"
                          onClick={handleClicarFormaEntregaCatalogo}
                          className={`px-2 py-1 rounded-lg font-bold text-xs transition cursor-pointer ${
                            !pedidoEntrega
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs'
                              : 'text-emerald-600 dark:text-emerald-400 hover:text-emerald-500 underline'
                          }`}
                        >
                          {!pedidoEntrega ? 'Selecionar' : 'Alterar'}
                        </button>
                      </div>
                    </div>
                  </div>
                  )}

                  {/* Linha Total do Pedido */}
                  <div className="flex items-center justify-between py-1.5 px-1 border-t border-slate-200 dark:border-slate-800 pt-2.5">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 text-left">
                      Total do Pedido:
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums w-28 text-right">
                        {formatarMoeda(total)}
                      </span>
                      <div className="w-20 shrink-0" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                {exigePesagemPrevia && (
                  <div className="p-3.5 mb-2 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-2xl text-left space-y-1.5 text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                      <Scale className="w-4 h-4 shrink-0" />
                      <span>
                        {rotulosAfericaoCarrinho.tipo === 'peso'
                          ? 'Itens por Peso / Pesagem na Balança'
                          : `${rotulosAfericaoCarrinho.tituloLista} / Conferência Prévia`}
                      </span>
                    </div>
                    <p className="text-[12px] text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
                      {rotulosAfericaoCarrinho.tipo === 'peso'
                        ? '⚠️ Atenção: O valor exibido é apenas uma estimativa. Como seu pedido contém produtos vendidos por peso, a cobrança exata será liberada após a conferência e pesagem na balança pelo estabelecimento.'
                        : `⚠️ Atenção: O valor exibido é apenas uma estimativa. Como seu pedido contém itens sujeitos a aferição, a cobrança exata será liberada após a conferência (${rotulosAfericaoCarrinho.substantivoPluralWhatsapp}) pelo estabelecimento.`}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDrawerCarrinhoAberto(false)}
                    className="w-full py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer active:scale-98 order-2 sm:order-1"
                  >
                    <span>Continuar Comprando</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleFinalizarPedido}
                    disabled={enviandoPedido}
                    className="hubi-btn-cta w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer active:scale-98 order-1 sm:order-2"
                  >
                    {exigePesagemPrevia ? (
                      <>
                        <Scale className="w-4 h-4 shrink-0" />
                        <span>
                          {enviandoPedido
                            ? 'Enviando...'
                            : rotulosAfericaoCarrinho.tipo === 'peso'
                            ? 'Enviar Pedido para Separação / Pesagem'
                            : 'Enviar Pedido para Separação / Aferição'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span>{enviandoPedido ? 'Enviando...' : aceitaPedidos ? 'Finalizar Pedido' : 'Enviar Consulta'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL SIMPLES DE DECISÃO DE PAGAMENTO DO CATÁLOGO (DESKTOP E MOBILE) */}
      <ModalDecisaoPagamentoCatalogo
        isOpen={modalDecisaoPagamentoAberto}
        valorTotal={total}
        quantidadeItens={totalItens}
        resumoModalidade={decisaoPagamentoContexto.resumoModalidade}
        ehEntregaExclusivaTransportadoraOuCorreios={
          decisaoPagamentoContexto.ehEntregaExclusivaTransportadoraOuCorreios
        }
        ehEntregaAppTerceiro={Boolean(decisaoPagamentoContexto.ehEntregaAppTerceiro)}
        permitirAcertarNaLoja={decisaoPagamentoContexto.permitirAcertarNaLoja}
        permitirPagarNaEntrega={decisaoPagamentoContexto.permitirPagarNaEntrega}
        mercadoPagoDisponivel={mercadoPagoDisponivelCatalogo}
        carregandoAcao={acaoDecisaoPagamentoCarregando}
        erroMensagem={erroDecisaoPagamento}
        onPagarAgora={() => {
          void confirmarEnvioPedidoCatalogo({ decisaoPagamento: 'pagar_agora' });
        }}
        onAcertarNaLoja={() => {
          void confirmarEnvioPedidoCatalogo({ decisaoPagamento: 'acertar_na_loja' });
        }}
        onPagarNaEntrega={(dados) => {
          void confirmarEnvioPedidoCatalogo({
            decisaoPagamento: 'pagar_na_entrega',
            pagamentoEntrega: dados
          });
        }}
        onCancelar={() => {
          if (acaoDecisaoPagamentoCarregando !== null) return;
          setModalDecisaoPagamentoAberto(false);
          setErroDecisaoPagamento(null);
        }}
      />

      {/* MODAL DE PAGAMENTO PARA PEDIDO (DEDICADO AO CATÁLOGO) */}
      {modalPagamentoPedidoPesadoAberto && pedidoParaPagamento && loja && (
        <ModalPagamentoFechamentoCatalogo
          isOpen={modalPagamentoPedidoPesadoAberto}
          onClose={() => {
            setModalPagamentoPedidoPesadoAberto(false);
            setPedidoParaPagamento(null);
            limparParametroPagarPedido();
          }}
          loja={loja}
          cliente={clienteSelecionado}
          origem="catalogo"
          pedido={pedidoParaPagamento}
          onPagamentoConcluido={(pedAtualizado) => {
            const pedFinal = pedAtualizado || pedidoParaPagamento;
            setModalPagamentoPedidoPesadoAberto(false);
            setPedidoParaPagamento(null);
            limparParametroPagarPedido();
            if (pedFinal?.id) {
              pedidosProcessadosRef.current.add(pedFinal.id);
            }
            if (pedidoIdPendentePagar) {
              pedidosProcessadosRef.current.add(pedidoIdPendentePagar);
            }
            const pagamentoConfirmado = pedFinal?.status_pagamento === 'pago';
            mostrarToast?.(
              pagamentoConfirmado ? 'Pagamento confirmado com sucesso!' : 'Pedido registrado com sucesso!',
              'sucesso'
            );
            audioService.playNewOrderSound();
            if (pedFinal) {
              dispararConfirmacaoPedidoWhatsApp({
                pedidoId: pedFinal.id,
                numeroPedido: pedFinal.numero_pedido,
                valorTotal: Number(pedFinal.valor_total || 0),
                telefoneCliente:
                  pedFinal.cliente_telefone_avulso ||
                  clienteSelecionado?.whatsapp ||
                  clienteSelecionado?.telefone ||
                  whatsappCliente,
                nomeCliente:
                  clienteSelecionado?.nome || pedFinal.cliente_nome_avulso || nomeCliente,
                clienteId: pedFinal.cliente_id || clienteSelecionado?.id || null,
              });
              const lojaPhone = (loja.whatsapp || (loja as any).telefone || '').replace(/\D/g, '');
              const phoneFinal = lojaPhone.startsWith('55') ? lojaPhone : `55${lojaPhone}`;
              const msgWhatsApp = `🛍️ *PEDIDO ONLINE #${pedFinal.numero_pedido}*\n\nOlá, ${loja.nome_fantasia}! Acabei de registrar a forma de pagamento do meu pedido #${pedFinal.numero_pedido}.\nValor Total: R$ ${Number(pedFinal.valor_total || 0).toFixed(2)}`;
              const urlWhats = lojaPhone ? `https://api.whatsapp.com/send?phone=${phoneFinal}&text=${encodeURIComponent(msgWhatsApp)}` : '';
              const urlComprovanteWpp = Boolean((pedFinal.comprovante_pagamento_url || '').trim())
                ? montarLinkWhatsappComprovantePix({
                    whatsappLoja: loja.whatsapp || (loja as any).telefone,
                    numeroPedido: pedFinal.numero_pedido,
                    nomeCliente: clienteSelecionado?.nome || pedFinal.cliente_nome_avulso || 'Cliente',
                    valorTotal: Number(pedFinal.valor_total || 0),
                    comprovanteUrl: pedFinal.comprovante_pagamento_url
                  })
                : null;
              setPedidoConcluidoModal({
                numeroPedido: pedFinal.numero_pedido || 0,
                whatsAppUrl: urlWhats,
                comprovanteWhatsappUrl: urlComprovanteWpp,
                formaPagamentoEscolhida: pedFinal.status_pagamento,
                titulo: pagamentoConfirmado
                  ? `Pagamento do Pedido #${pedFinal.numero_pedido} Confirmado!`
                  : `Pedido #${pedFinal.numero_pedido} Registrado!`,
                mensagem: pagamentoConfirmado
                  ? 'Seu pagamento foi confirmado com sucesso.'
                  : 'Seu pedido e sua escolha de pagamento foram registrados e aguardam confirmação.'
              });
            }
          }}
        />
      )}



      {/* MODAL DE SUCESSO / ORIENTAÇÕES PÓS-PEDIDO */}
      {pedidoConcluidoModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-[65] animate-in fade-in">
          <div className="relative bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            {/* Botão Fechar rápido no topo superior direito */}
            <button
              type="button"
              onClick={() => {
                setPedidoConcluidoModal(null);
                setPixAprovadoEmTempoReal(false);
              }}
              className="hubi-btn-close-x absolute top-4 right-4 p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
              title="Fechar"
              aria-label="Fechar modal de pedido enviado"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div>
              <h3 className="text-lg font-black text-slate-100">
                {pedidoConcluidoModal.titulo || `Pedido #${pedidoConcluidoModal.numeroPedido} Enviado com Sucesso!`}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {pedidoConcluidoModal.mensagem || 'Seu pedido foi registrado e encaminhado para o estabelecimento.'}
              </p>
            </div>

            {/* Mensagem Personalizada de Orientações Pós-Pedido da Loja */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 text-xs text-slate-300 text-left whitespace-pre-wrap leading-relaxed shadow-2xs">
              {loja?.instrucoes_pos_pedido || 'Em breve entraremos em contato para confirmar os detalhes da sua compra. Agradecemos pela preferência!'}
            </div>

            {/* SE PIX FOI APROVADO EM TEMPO REAL */}
            {pixAprovadoEmTempoReal && (
              <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/50 text-center space-y-2 animate-in zoom-in-95 duration-200">
                <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h4 className="text-sm font-black text-emerald-400">Pagamento Confirmado! 🎉</h4>
                <p className="text-xs text-slate-300">
                  Identificamos o seu pagamento com sucesso! O pedido está como <strong>PAGO</strong> e já foi enviado para a produção.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const idAlvo = String(pedidoConcluidoModal.numeroPedido);
                    setPedidoConcluidoModal(null);
                    setPixAprovadoEmTempoReal(false);
                    setPedidoAndamentoModalId(idAlvo);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-400 underline hover:text-emerald-300 font-semibold pt-1 cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Acompanhar status do pedido</span>
                </button>
              </div>
            )}

            {/* AVISO DE RETENÇÃO DE PAGAMENTO NO CENÁRIO B (AGUARDANDO CONFIRMAÇÃO DA EQUIPE PELA GERÊNCIA) */}
            {pedidoConcluidoModal.aguardandoConfirmacaoGerencia && (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-black text-left space-y-1.5 shadow-xs">
                <span className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-amber-900">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Pagamento Retido até Confirmação</span>
                </span>
                <p className="text-xs leading-relaxed text-black">
                  Nenhuma cobrança foi realizada agora. Assim que nossa gerência confirmar a escala dos profissionais para a data desejada, entraremos em contato pelo WhatsApp para confirmar seu atendimento e liberar o pagamento.
                </p>
              </div>
            )}

            {/* STATUS DO MEIO A PRAZO */}
            {!pedidoConcluidoModal.aguardandoConfirmacaoGerencia && (pedidoConcluidoModal.formaPagamentoEscolhida === 'fiado' || pedidoConcluidoModal.formaPagamentoEscolhida === 'caderneta') && (
              <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/30 text-center space-y-1.5 shadow-xs">
                <span className="text-xs font-black text-emerald-400 flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{pedidoConcluidoModal.formaPagamentoEscolhida === 'caderneta' ? 'Lançado na Caderneta' : 'Lançado no Fiado'}</span>
                </span>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {pedidoConcluidoModal.formaPagamentoEscolhida === 'caderneta'
                    ? 'Esta compra foi registrada na sua Caderneta de Mercadinho para acerto no fechamento do ciclo.'
                    : 'Esta compra foi debitada do seu limite de crédito e lançada no Fiado a prazo.'}
                </p>
              </div>
            )}

            {/* BOTÃO PAGAR COM MERCADO PAGO (APENAS SE NÃO FOR FIADO/CADERNETA NEM RETIDO POR ESCALONAMENTO) */}
            {!pedidoConcluidoModal.aguardandoConfirmacaoGerencia && !pixAprovadoEmTempoReal && pedidoConcluidoModal.formaPagamentoEscolhida !== 'fiado' && pedidoConcluidoModal.formaPagamentoEscolhida !== 'caderneta' && pedidoConcluidoModal.linkPagamento && (
              <button
                type="button"
                onClick={handleAbrirCheckoutMP}
                className="w-full py-3.5 rounded-2xl bg-[#FFE600] hover:bg-[#F5DC00] text-slate-950 font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-400/20 transition cursor-pointer active:scale-98 border border-amber-300"
              >
                <span>Pagar com Mercado Pago</span>
                <ExternalLink className="w-4 h-4 text-slate-950" />
              </button>
            )}

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const idAlvo = String(pedidoConcluidoModal.numeroPedido);
                  setPedidoConcluidoModal(null);
                  setPixAprovadoEmTempoReal(false);
                  setPedidoAndamentoModalId(idAlvo);
                }}
                className="hubi-btn-neutral w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-600/25 active:scale-98"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Acompanhar Pedido #{pedidoConcluidoModal.numeroPedido}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPedidoConcluidoModal(null);
                  setPixAprovadoEmTempoReal(false);
                  setModalPedidosAberto(true);
                }}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium text-xs flex items-center justify-center gap-2 border border-slate-700 transition cursor-pointer shadow-xs active:scale-98"
              >
                <Package className="w-4 h-4 text-sky-400" />
                <span>Meus Pedidos</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPedidoConcluidoModal(null);
                  setPixAprovadoEmTempoReal(false);
                }}
                className="w-full py-2.5 rounded-xl bg-slate-900/60 hover:bg-slate-800 text-slate-400 hover:text-slate-200 font-medium text-xs border border-slate-800 transition cursor-pointer shadow-xs active:scale-98"
              >
                Voltar ao Catálogo
              </button>

              {pedidoConcluidoModal.comprovanteWhatsappUrl && (
                <a
                  href={pedidoConcluidoModal.comprovanteWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 rounded-xl bg-transparent hover:bg-slate-800/60 text-slate-400 hover:text-emerald-300 font-medium text-[11px] flex items-center justify-center gap-1.5 border border-slate-800/80 transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Reabrir WhatsApp com Comprovante</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE RETORNO DO MERCADO PAGO */}
      {modalRetornoMP && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-[65] animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 text-center space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-lg ${
                modalRetornoMP.sucesso ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
              }`}
            >
              {modalRetornoMP.sucesso ? (
                <CheckCircle2 className="w-10 h-10" />
              ) : (
                <AlertTriangle className="w-10 h-10" />
              )}
            </div>

            <div>
              <h3 className="text-lg font-black text-slate-100">
                {modalRetornoMP.sucesso ? `Pagamento Pedido #${modalRetornoMP.pedidoNumero} Confirmado!` : `Pagamento Pedido #${modalRetornoMP.pedidoNumero}`}
              </h3>
              <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                {modalRetornoMP.mensagem}
              </p>
            </div>

            <div className="space-y-2 pt-2">
              {modalRetornoMP.sucesso && (
                <button
                  type="button"
                  onClick={() => {
                    const idAlvo = String(modalRetornoMP.pedidoNumero);
                    setModalRetornoMP(null);
                    setPedidoAndamentoModalId(idAlvo);
                  }}
                  className="hubi-btn-neutral w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Acompanhar Pedido Online</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setModalRetornoMP(null)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL BUSCA CLIENTE (JÁ TENHO CADASTRO) */}
      {loja && (
        <ModalBuscaClienteCatalogo
          isOpen={modalBuscaClienteAberto}
          onClose={() => setModalBuscaClienteAberto(false)}
          lojaId={loja.id}
          onSelectCliente={handleSelecionarCliente}
        />
      )}

      {/* MODAL CONTATO DO CLIENTE */}
      <ModalContatoClienteCatalogo
        isOpen={modalContatoAberto}
        onClose={() => setModalContatoAberto(false)}
        dadosIniciais={dadosContato}
        onSalvar={handleSalvarContato}
      />

      {/* MODAL ENDEREÇO DO CLIENTE */}
      <ModalEnderecoClienteCatalogo
        isOpen={modalEnderecoAberto}
        onClose={() => setModalEnderecoAberto(false)}
        dadosIniciais={dadosEndereco}
        onSalvar={handleSalvarEndereco}
        clienteId={clienteSelecionado?.id || null}
        lojaId={loja?.id || null}
        cliente={clienteSelecionado}
      />

      {/* NOVO MODAL DE ONBOARDING E AUTENTICAÇÃO DO CLIENTE */}
      <ModalOnboardingCliente
        isOpen={modalOnboardingAberto}
        onClose={clienteSelecionado?.id ? () => setModalOnboardingAberto(false) : undefined}
        lojaId={loja?.id || ''}
        nomeLoja={loja?.nome_fantasia || 'Rubi'}
        corTema={corTema}
        motivoAbertura={modalOnboardingMotivo}
        bloqueioObrigatorio={!clienteSelecionado?.id}
        onSucesso={(cliente) => {
          handleSelecionarCliente(cliente);
          setModalOnboardingAberto(false);
          const pedPendente = pedidoIdPendentePagar || searchParams.get('pagar_pedido');
          if (pedPendente) {
            carregarPedidoParaPagamento(pedPendente);
          } else if (slugPwaChave && !isStandalonePwa && typeof window !== 'undefined') {
            try {
              const chaveConvite = `pwa_prompt_shown_after_signup_${slugPwaChave}`;
              if (!window.localStorage.getItem(chaveConvite)) {
                window.localStorage.setItem(chaveConvite, 'true');
                setModalConvitePwaAberto(true);
              }
            } catch {
              // Ignora indisponibilidade de storage
            }
          }
        }}
      />

      {/* OVERLAY DE BLOQUEIO DA VITRINE QUANDO NÃO AUTENTICADO (DISPENSADO SE HOUVER DEEP LINK OU MODAL DE PAGAMENTO ATIVO) */}
      {!clienteSelecionado?.id && !carregando && !modalOnboardingAberto && !searchParams.get('pagar_pedido') && !pedidoParaPagamento && !modalPagamentoPedidoPesadoAberto && (
        <div className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-3xl p-6 sm:p-8 max-w-md w-full space-y-4 shadow-2xl animate-in zoom-in-95">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <ShoppingBag className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white">Identifique-se para Comprar</h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Para consultar os preços, montar sua sacola e aproveitar formas de pagamento personalizadas, entre ou faça seu cadastro na loja.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setModalOnboardingMotivo('geral');
                setModalOnboardingAberto(true);
              }}
              className="hubi-btn-neutral w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm shadow-lg shadow-emerald-600/30 transition cursor-pointer active:scale-95"
            >
              Acessar Minha Conta / Cadastrar
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE HISTÓRICO DE PEDIDOS */}
      <ModalPedidosCliente
        isOpen={modalPedidosAberto}
        onClose={() => setModalPedidosAberto(false)}
        lojaId={loja?.id || ''}
        loja={loja}
        clienteId={clienteSelecionado?.id || ''}
        corTema={corTema}
        onExplorarCatalogo={() => {
          setCategoriaSelecionada('todas');
          setBusca('');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onPagarPedido={(ped) => {
          setPedidoParaPagamento(ped);
          setModalPedidosAberto(false);
          setModalPagamentoPedidoPesadoAberto(true);
        }}
        onAbrirMinhaAgenda={() => {
          setModalPedidosAberto(false);
          abrirAgendaCliente();
        }}
        onRastrearPedido={(idOuNumero) => {
          setPedidoAndamentoModalId(idOuNumero);
        }}
      />

      {/* OVERLAY DE ANDAMENTO DO PEDIDO DENTRO DO CATÁLOGO */}
      {pedidoAndamentoModalId && (
        <div
          className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-slate-950/60 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={`Andamento do pedido ${pedidoAndamentoModalId}`}
        >
          <PedidoAndamentoPublico
            pedidoId={pedidoAndamentoModalId}
            isModal
            onClose={() => setPedidoAndamentoModalId(null)}
          />
        </div>
      )}

      {/* MODAL MINHA AGENDA DO CLIENTE */}
      {loja && loja.trabalha_com_agenda && (
        <ModalAgendaClienteCatalogo
          isOpen={modalAgendaClienteAberto}
          onClose={() => setModalAgendaClienteAberto(false)}
          loja={loja}
          clienteId={clienteSelecionado?.id || null}
          clienteWhatsapp={clienteSelecionado?.whatsapp || clienteSelecionado?.telefone || null}
          corTema={corTema}
          onContagemAtualizada={setQtdAgendamentosFuturosCliente}
        />
      )}

      {/* MODAL DE PRODUTOS FAVORITOS */}
      <ModalFavoritosCliente
        isOpen={modalFavoritosAberto}
        onClose={() => setModalFavoritosAberto(false)}
        lojaId={loja?.id || ''}
        clienteId={clienteSelecionado?.id || ''}
        corTema={corTema}
        onAdicionarAoCarrinho={(prod) => {
          adicionarAoCarrinho(prod);
        }}
        onRemoverFavorito={(prodId) => {
          setFavoritosIds((prev) => {
            const next = new Set(prev);
            next.delete(prodId);
            return next;
          });
        }}
        onExplorarCatalogo={() => {
          setCategoriaSelecionada('todas');
          setBusca('');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {/* MODAL DE NOTIFICAÇÕES */}
      <ModalNotificacoesCliente
        isOpen={modalNotificacoesAberto}
        onClose={() => setModalNotificacoesAberto(false)}
        lojaId={loja?.id || ''}
        clienteId={clienteSelecionado?.id || ''}
        corTema={corTema}
        onAtualizarContador={() => {
          if (loja?.id && clienteSelecionado?.id) {
            ClienteCatalogoService.listarNotificacoes(loja.id, clienteSelecionado.id).then((notifs) =>
              setContagemNotificacoesNaoLidas(notifs.filter((n) => !n.lida).length)
            );
          }
        }}
      />

      {/* MODAL DA CADERNETA / MINHA CONTA DO CLIENTE NO CATÁLOGO */}
      {modalCadernetaAberto && cadernetaAtiva && (
        <ModalCadernetaClienteCatalogo
          isOpen={modalCadernetaAberto}
          onClose={() => setModalCadernetaAberto(false)}
          cliente={clienteSelecionado}
          loja={loja}
          onAtualizado={atualizarDadosContaCliente}
        />
      )}

      {/* MODAL MEUS DADOS E GESTÃO DE ENDEREÇOS DO CLIENTE */}
      {modalMeusDadosAberto && clienteSelecionado && loja && (
        <ModalMeusDadosCliente
          isOpen={modalMeusDadosAberto}
          onClose={() => setModalMeusDadosAberto(false)}
          cliente={clienteSelecionado}
          lojaId={loja.id}
          slugKey={slug}
          onClienteAtualizado={(novoCli) => {
            setClienteSelecionado(novoCli);
            setNomeCliente(novoCli.nome || '');
            setWhatsappCliente(formatarTelefoneInput(novoCli.whatsapp || novoCli.telefone || ''));
          }}
        />
      )}

      {/* MODAL DE AGENDAMENTO DE SERVIÇO NO CATÁLOGO */}
      {servicoParaAgendamento && loja && (
        <ModalAgendarServicoCatalogo
          isOpen={Boolean(servicoParaAgendamento)}
          onClose={() => setServicoParaAgendamento(null)}
          produto={servicoParaAgendamento}
          lojaId={loja.id}
          profissionalInicialId={profissionalPreSelecionado?.id || null}
          limiteHorasComboDia={Number(loja?.limite_horas_combo_dia || 6)}
          clienteId={clienteSelecionado?.id || null}
          clienteWhatsapp={whatsappCliente.trim() || clienteSelecionado?.whatsapp || clienteSelecionado?.telefone || null}
          itensCarrinhoExistentes={carrinho.map((c) => ({
            produtoId: c.produto.id,
            produtoNome: c.produto.nome,
            agendamento: c.agendamento || null
          }))}
          onConfirmarAgendamento={(dadosAgendamento) => {
            adicionarAoCarrinho(servicoParaAgendamento, null, 1, false, dadosAgendamento);
            setServicoParaAgendamento(null);
            setDrawerCarrinhoAberto(true);
          }}
        />
      )}

      {/* ASSISTENTE VIRTUAL RUBI IA NO CATÁLOGO */}
      {contextoRubi && (
        <ChatRubiCatalogo
          contexto={contextoRubi}
          onAdicionarAoCarrinho={adicionarAoCarrinho}
          onAbrirModalVariacao={(prod) => abrirDetalhesProduto(prod)}
          onClienteAtualizado={handleClienteAtualizadoPelaRubi}
          corTema={loja?.cor_primaria || '#6366f1'}
          mensagemExterna={mensagemRubiExterna}
          abertoExterno={rubiAbertaExterna}
          onFecharExterno={() => setRubiAbertaExterna(false)}
          ocultarBotaoFlutuante={Boolean(produtoDetalhesModal || servicoParaAgendamento)}
          onExecutarAcaoCta={handleAcaoCtaRubi}
          onLimparCarrinhoAposPedido={limparCarrinhoTotalAposPedido}
        />
      )}

      {/* MODAL DE SELEÇÃO DE FRETE E ENTREGA NO CATÁLOGO */}
      {modalShippingAberto && loja && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setDraftResultadoShipping(null);
              setModalShippingAberto(false);
            }
          }}
          className={`fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-[65] animate-in fade-in transition-opacity duration-200 ${
            modalEnderecoAberto ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-xl p-5 sm:p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    Escolha Como Deseja Receber
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Retirada presencial na loja física ou entrega no seu endereço
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftResultadoShipping(null);
                  setModalShippingAberto(false);
                }}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ShippingFulfillmentSelector
              lojaId={loja.id}
              loja={loja}
              clienteId={clienteSelecionado?.id || null}
              cliente={{
                ...(clienteSelecionado || {}),
                id: clienteSelecionado?.id,
                nome: clienteSelecionado?.nome || nomeCliente,
                whatsapp: clienteSelecionado?.whatsapp || whatsappCliente,
                telefone: clienteSelecionado?.telefone || whatsappCliente,
                cep: dadosEndereco.cep || clienteSelecionado?.endereco_cep || clienteSelecionado?.cep,
                rua: dadosEndereco.rua || clienteSelecionado?.endereco_logradouro || clienteSelecionado?.rua,
                numero: dadosEndereco.numero || clienteSelecionado?.endereco_numero || clienteSelecionado?.numero,
                complemento: dadosEndereco.complemento || clienteSelecionado?.endereco_complemento || clienteSelecionado?.complemento,
                bairro: dadosEndereco.bairro || clienteSelecionado?.endereco_bairro || clienteSelecionado?.bairro,
                cidade: dadosEndereco.cidade || clienteSelecionado?.endereco_cidade || clienteSelecionado?.cidade,
                estado: dadosEndereco.estado || clienteSelecionado?.endereco_estado || clienteSelecionado?.estado,
                endereco_cep: dadosEndereco.cep || clienteSelecionado?.endereco_cep,
                endereco_logradouro: dadosEndereco.rua || clienteSelecionado?.endereco_logradouro,
                endereco_numero: dadosEndereco.numero || clienteSelecionado?.endereco_numero,
                endereco_complemento: dadosEndereco.complemento || clienteSelecionado?.endereco_complemento,
                endereco_bairro: dadosEndereco.bairro || clienteSelecionado?.endereco_bairro,
                endereco_cidade: dadosEndereco.cidade || clienteSelecionado?.endereco_cidade,
                endereco_estado: dadosEndereco.estado || clienteSelecionado?.endereco_estado
              }}
              subtotal={subtotal}
              itens={carrinho.map(i => ({
                nome: i.produto.nome,
                quantidade: i.quantidade,
                preco_unitario: i.produto.preco_venda_varejo || 0,
                peso_kg: (i.produto as any)?.peso_kg || undefined,
                largura_cm: (i.produto as any)?.largura_cm || undefined,
                altura_cm: (i.produto as any)?.altura_cm || undefined,
                comprimento_cm: (i.produto as any)?.comprimento_cm || undefined
              }))}
              valorFreteAtual={valorFreteEfetivo}
              opcaoSelecionadaId={(pedidoEntrega as any)?.id || pedidoEntrega?.servico_codigo}
              tipoAtendimentoAtual={pedidoEntrega?.tipo_atendimento}
              modoCatalogo={true}
              temaDark={isDark}
              onSolicitarAtualizarEndereco={() => setModalEnderecoAberto(true)}
              onChange={(resultado) => {
                setDraftResultadoShipping(resultado);
              }}
            />

            <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (draftResultadoShipping) {
                    const resultado = draftResultadoShipping;
                    setPedidoEntrega(resultado.pedido_entrega as PedidoEntrega);
                    if (resultado.tipo_atendimento === 'entrega' && resultado.endereco_selecionado) {
                      const end = resultado.endereco_selecionado;
                      const novoTxt = `${end.logradouro}, ${end.numero} ${end.complemento ? `(${end.complemento})` : ''} - ${end.bairro}, ${end.cidade}/${end.uf}`;
                      setEnderecoEntrega(novoTxt);
                      cartContext?.setEnderecoEntrega(novoTxt);
                      const novosDadosEnd = {
                        cep: end.cep,
                        rua: end.logradouro,
                        numero: end.numero,
                        complemento: end.complemento || '',
                        bairro: end.bairro,
                        cidade: end.cidade,
                        estado: end.uf
                      };
                      setDadosEndereco(novosDadosEnd);
                      cartContext?.setDadosEndereco(novosDadosEnd);
                    }
                    const formaIdRelacional = (resultado.pedido_entrega?.forma_entrega_id && isUuidValido(resultado.pedido_entrega.forma_entrega_id))
                      ? resultado.pedido_entrega.forma_entrega_id
                      : (resultado.tipo_atendimento === 'retirada' ? 'retirada' : 'entrega_shipping');

                    setFormaEntregaEscolhida({
                      id: formaIdRelacional,
                      loja_id: loja.id,
                      nome: resultado.tipo_atendimento === 'retirada' 
                        ? 'Retirar na Loja' 
                        : (resultado.opcao_selecionada?.transportadora_nome || 'Entrega a Domicílio'),
                      tipo: resultado.tipo_atendimento === 'retirada' ? 'retirada' : 'taxa_fixa',
                      valor_taxa: resultado.valor_frete,
                      valor_por_km: 0,
                      tempo_estimado: resultado.opcao_selecionada?.prazo_estimado_texto || '60 minutos',
                      ativo: true
                    });
                    try {
                      cartContext?.setPedidoEntrega(resultado.pedido_entrega as PedidoEntrega);
                      cartContext?.setTaxaEntrega(resultado.valor_frete || 0);
                    } catch {
                      // Ignore
                    }
                  }
                  setModalShippingAberto(false);
                }}
                className="hubi-btn-cta px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-emerald-600 hover:bg-emerald-700 transition active:scale-95 shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                Confirmar Opção
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PESAGEM FRACIONADA NO CATÁLOGO ONLINE */}
      {itemPesagemCatalogo && (
        <ModalInputPesoFracionado
          aberto={Boolean(itemPesagemCatalogo)}
          onFechar={() => setItemPesagemCatalogo(null)}
          produtoNome={itemPesagemCatalogo.produto.nome}
          unidadeMedida={obterSiglaUnidade(itemPesagemCatalogo.produto).toUpperCase()}
          precoPorKg={calcularPrecoUnitarioPorTabela(
            itemPesagemCatalogo.produto,
            itemPesagemCatalogo.variacao,
            avaliacaoCarrinho.tabelaAtiva,
            avaliacaoCarrinho.tabelaAtiva === 'autoatacado' ? regrasAtivas.descontoAutoatacado : regrasAtivas.descontoAtacado
          )}
          quantidadeAtual={itemPesagemCatalogo.quantidadeAtual || 1}
          temaDark={false}
          onConfirmar={(pesoKg: number) => {
            if (typeof itemPesagemCatalogo.indexCarrinho === 'number') {
              atualizarQtdCarrinho(itemPesagemCatalogo.indexCarrinho, pesoKg);
            } else {
              adicionarAoCarrinho(itemPesagemCatalogo.produto, itemPesagemCatalogo.variacao, pesoKg, true);
            }
            setItemPesagemCatalogo(null);
          }}
        />
      )}

      {/* MENU LATERAL MOBILE (DRAWER DO CATÁLOGO ONLINE) */}
      {drawerMenuMobileAberto && (
        <div className="fixed inset-0 z-50 flex md:hidden select-none">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setDrawerMenuMobileAberto(false)}
          />

          <aside className="relative w-[84%] max-w-xs h-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800 shadow-2xl z-10 flex flex-col animate-in slide-in-from-left duration-200 pt-[max(1rem,env(safe-area-inset-top))]">
            {/* Topo do Drawer: Identidade da Loja + Saudação / Login */}
            <div className="px-4 pb-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {loja?.url_logo ? (
                    <img
                      src={loja.url_logo}
                      alt={loja.nome_fantasia}
                      className="h-10 w-auto max-w-[160px] object-contain shrink-0 bg-transparent border-0 p-0"
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-white shadow text-sm shrink-0 ${
                        isDark ? 'bg-slate-800 border border-slate-700' : 'bg-emerald-600 border border-emerald-500'
                      }`}
                    >
                      {loja?.nome_fantasia ? loja.nome_fantasia.slice(0, 2).toUpperCase() : 'HB'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-black text-sm text-slate-900 dark:text-white truncate">
                      {loja?.nome_fantasia || 'Catálogo Online'}
                    </h2>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {aceitaPedidos ? 'Aberto para pedidos' : 'Mostruário'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDrawerMenuMobileAberto(false)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 transition cursor-pointer shrink-0"
                  title="Fechar menu"
                  aria-label="Fechar menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {clienteSelecionado ? (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                      {clienteSelecionado.nome.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        Olá, {clienteSelecionado.nome.split(' ')[0]}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {clienteSelecionado.whatsapp || clienteSelecionado.telefone}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerMenuMobileAberto(false);
                      setModalMeusDadosAberto(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 transition cursor-pointer shrink-0"
                  >
                    Meus Dados
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMenuMobileAberto(false);
                    setModalOnboardingMotivo('geral');
                    setModalOnboardingAberto(true);
                  }}
                  className="w-full py-2.5 px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <User className="w-4 h-4" />
                  <span>Entrar / Cadastrar</span>
                </button>
              )}
            </div>

            {/* Opções de Navegação Descritivas */}
            <nav className="flex-1 overflow-y-auto p-3 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerMenuMobileAberto(false);
                  voltarInicioCatalogo();
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
              >
                <Store className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="flex-1">Catálogo de Produtos</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerMenuMobileAberto(false);
                  abrirPedidosCliente();
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
              >
                <Package className="w-4 h-4 text-sky-500 shrink-0" />
                <span className="flex-1">Meus Pedidos</span>
              </button>

              {loja?.trabalha_com_agenda && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMenuMobileAberto(false);
                    abrirAgendaCliente();
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
                >
                  <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="flex-1">Minha Agenda</span>
                  {qtdAgendamentosFuturosCliente > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-300 text-black border border-emerald-400 text-[11px] font-black">
                      {qtdAgendamentosFuturosCliente}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setDrawerMenuMobileAberto(false);
                  abrirFavoritosCliente();
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
              >
                <Star className={`w-4 h-4 shrink-0 ${favoritosIds.size > 0 ? 'text-amber-500 fill-amber-500' : 'text-amber-500'}`} />
                <span className="flex-1">Meus Favoritos</span>
                {favoritosIds.size > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 text-[11px] font-black">
                    {favoritosIds.size}
                  </span>
                )}
              </button>

              {cadernetaAtiva && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMenuMobileAberto(false);
                    if (!clienteSelecionado?.id) {
                      setModalOnboardingMotivo('geral');
                      setModalOnboardingAberto(true);
                    } else {
                      setModalCadernetaAberto(true);
                    }
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
                >
                  <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="flex-1">Minha Caderneta</span>
                  {saldoContaClienteExibicao > 0 && (
                    <span className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                      {formatarMoeda(saldoContaClienteExibicao)}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setDrawerMenuMobileAberto(false);
                  abrirNotificacoesCliente();
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
              >
                <Bell className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="flex-1">Notificações</span>
                {contagemNotificacoesNaoLidas > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                    {contagemNotificacoesNaoLidas}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setDrawerMenuMobileAberto(false);
                  setModalDadosLojaAberto(true);
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
              >
                <Clock className="w-4 h-4 text-teal-500 shrink-0" />
                <span className="flex-1">Dados e Horários da Loja</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  alternarTema();
                }}
                className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer text-left"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-600 shrink-0" />
                )}
                <span className="flex-1">Alternar Tema (Claro / Escuro)</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {isDark ? 'Escuro' : 'Claro'}
                </span>
              </button>

              {!isStandalonePwa && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMenuMobileAberto(false);
                    handleInstalarAppLoja();
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl flex items-center gap-3 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/25 transition cursor-pointer text-left"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="flex-1">Instalar app</span>
                </button>
              )}
            </nav>

            {/* Rodapé do Drawer */}
            {clienteSelecionado && (
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDrawerMenuMobileAberto(false);
                    handleLogoutCliente();
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl flex items-center justify-center gap-2 text-xs font-extrabold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-900/50 transition cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sair da Conta</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* MODAL DADOS E HORÁRIOS DA LOJA */}
      {modalDadosLojaAberto && loja && (
        <div
          className="fixed inset-0 z-[65] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
          onClick={() => setModalDadosLojaAberto(false)}
        >
          <div
            className="w-full max-w-md max-h-[88vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    Dados e Horários da Loja
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {loja.nome_fantasia}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalDadosLojaAberto(false)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
              {/* Funcionamento */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                  <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Atendimento & Funcionamento</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                    aceitaPedidos
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                  }`}>
                    {aceitaPedidos ? 'Aberto para Pedidos Online' : 'Modo Mostruário (Consulta)'}
                  </span>
                  {Boolean(loja.retirada_loja_ativa) && (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30">
                      Retirada na loja disponível
                    </span>
                  )}
                </div>
                {loja.sobre_loja && (
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {loja.sobre_loja}
                  </p>
                )}
                {Number(loja.valor_minimo_pedido || 0) > 0 && (
                  <p className="text-slate-700 dark:text-slate-200 font-semibold">
                    Pedido mínimo: {formatarMoeda(Number(loja.valor_minimo_pedido))}
                  </p>
                )}
              </div>

              {/* Endereço */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                  <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>Endereço da Loja</span>
                </div>
                {loja.endereco_logradouro || loja.endereco_cidade || loja.endereco_bairro ? (
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {[
                      [loja.endereco_logradouro, loja.endereco_numero].filter(Boolean).join(', '),
                      loja.endereco_complemento,
                      loja.endereco_bairro,
                      [loja.endereco_cidade, loja.endereco_estado].filter(Boolean).join(' - '),
                      loja.endereco_cep ? `CEP ${loja.endereco_cep}` : ''
                    ].filter(Boolean).join(' • ')}
                  </p>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">
                    Endereço não informado pelo lojista.
                  </p>
                )}
              </div>

              {/* Contato / WhatsApp */}
              {(loja.whatsapp || loja.telefone) && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                    <Phone className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Contato & WhatsApp</span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 font-semibold">
                    {loja.whatsapp || loja.telefone}
                  </p>
                  {(() => {
                    const digits = String(loja.whatsapp || loja.telefone || '').replace(/\D/g, '');
                    if (digits.length < 10) return null;
                    const numeroWa = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
                    return (
                      <a
                        href={`https://wa.me/${numeroWa}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Falar no WhatsApp</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    );
                  })()}
                </div>
              )}

              {/* Formas de Pagamento */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                  <CreditCard className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>Formas de Pagamento Aceitas</span>
                </div>
                {opcoesPagamentoCatalogoAtivas.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {opcoesPagamentoCatalogoAtivas.map((op) => (
                      <span
                        key={op.id}
                        className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-200"
                      >
                        {op.nome}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">
                    Consulte as opções disponíveis no checkout.
                  </p>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setModalDadosLojaAberto(false)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-xs transition cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONVITE ÚNICO PÓS-CADASTRO PARA INSTALAÇÃO PWA DA LOJA */}
      {!isStandalonePwa && modalConvitePwaAberto && loja && (() => {
        const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        return (
        <div className="fixed inset-0 z-[65] bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {loja.url_logo ? (
                  <img
                    src={loja.url_logo}
                    alt={loja.nome_fantasia}
                    className="w-11 h-11 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-white"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5 text-emerald-500" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                    App da {loja.nome_fantasia}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isMobile ? 'Acesso rápido direto da tela inicial' : 'Acesso rápido direto do seu computador'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConvitePwaAberto(false)}
                aria-label="Fechar convite de instalação"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              {isMobile ? (
                <>Deseja instalar o app da <strong className="font-extrabold">{loja.nome_fantasia}</strong> na tela inicial do seu celular?</>
              ) : (
                <>Deseja instalar o app da <strong className="font-extrabold">{loja.nome_fantasia}</strong> no seu computador?</>
              )}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalConvitePwaAberto(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Agora não
              </button>
              <button
                type="button"
                onClick={handleInstalarAppLoja}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Sim, instalar app</span>
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* MODAL DE PASSO A PASSO PARA INSTALAÇÃO MANUAL DO APP DA LOJA */}
      {!isStandalonePwa && modalInstrucoesPwaAberto && loja && (() => {
        const intentUrlAndroid =
          typeof window !== 'undefined'
            ? `intent://${window.location.host}${window.location.pathname}${window.location.search}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${encodeURIComponent(window.location.href)};end`
            : '#';

        return (
          <div className="fixed inset-0 z-[65] bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      Instalar app da {loja.nome_fantasia}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Adicione à tela inicial do seu celular
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={fecharModalInstrucoesPwa}
                  aria-label="Fechar instruções de instalação"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {isAndroid && isInAppBrowser ? (
                  <>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        Para instalar o app da <strong className="font-extrabold">{loja.nome_fantasia}</strong>, vamos abrir esta página no navegador do celular. Lá, toque nos 3 pontinhos (⋮) no topo e selecione &apos;Instalar aplicativo&apos;.
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      <a
                        href={intentUrlAndroid}
                        className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Abrir no navegador</span>
                      </a>
                      <button
                        type="button"
                        onClick={copiarLinkAppPwa}
                        className="w-full px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        {linkPwaCopiado ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{linkPwaCopiado ? 'Link copiado!' : 'Copiar link'}</span>
                      </button>
                    </div>
                  </>
                ) : isIOS && isInAppBrowser ? (
                  <>
                    <div className="space-y-2">
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                          1
                        </span>
                        <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                          Toque no ícone do <strong className="font-extrabold">Safari</strong> (bússola) para abrir fora do WhatsApp — ou use o botão abaixo para copiar o link.
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                          2
                        </span>
                        <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                          No Safari, toque em <strong className="font-extrabold">Compartilhar</strong> (quadrado com seta pra cima) e depois em <strong className="font-extrabold">Adicionar à Tela de Início</strong>.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={copiarLinkAppPwa}
                      className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {linkPwaCopiado ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>{linkPwaCopiado ? 'Link copiado!' : 'Copiar link'}</span>
                    </button>
                  </>
                ) : isIOS ? (
                  <div className="space-y-2">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                        1
                      </span>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        Toque no ícone de <strong className="font-extrabold">Compartilhar</strong> (quadrado com seta pra cima) na barra inferior do Safari.
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                        2
                      </span>
                      <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        Role para baixo e toque em <strong className="font-extrabold">Adicionar à Tela de Início</strong> → <strong className="font-extrabold">Adicionar</strong>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                    <p className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{isAndroid ? 'Android / Navegador' : 'Navegador'}</span>
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      Toque no menu do navegador (⋮) no canto superior direito e selecione &apos;Instalar aplicativo&apos; ou &apos;Adicionar à tela inicial&apos;.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end pt-1">
                <button
                  type="button"
                  onClick={fecharModalInstrucoesPwa}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
