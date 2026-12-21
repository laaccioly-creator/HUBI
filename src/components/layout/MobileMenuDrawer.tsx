import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  ShoppingCart,
  ShoppingBag,
  Receipt,
  Package,
  Users,
  DollarSign,
  BarChart3,
  Ticket,
  Globe,
  Sparkles,
  Layers,
  UserCheck,
  Settings,
  Store,
  ExternalLink,
  LogOut,
  X,
  Calendar,
  Sun,
  Moon,
  LayoutDashboard,
  Building2,
  ChevronDown,
  Check,
  Plus
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { useDataOperacao } from '../../contexts/DataOperacaoContext';
import { useMenu } from '../../contexts/MenuContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { supabase } from '../../lib/supabase';
import { getCatalogNavigationBaseUrl, usePublicAppUrl } from '../../utils/appUrl'; // 🔴 [INCLUSÃO]

interface MobileMenuDrawerProps {
  aberto?: boolean;
  onFechar?: () => void;
  pedidosConfirmadosCount?: number;
  onAbrirNovaFilial?: () => void;
  ehTrial?: boolean;
  diasRestantesTrial?: number | null;
  onAbrirAssinatura?: () => void;
}

export const MobileMenuDrawer: React.FC<MobileMenuDrawerProps> = ({
  aberto: abertoProp,
  onFechar: onFecharProp,
  pedidosConfirmadosCount: countProp,
  onAbrirNovaFilial,
  ehTrial = false,
  diasRestantesTrial = null,
  onAbrirAssinatura
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { mobileMenuOpen, fecharMenuMobile } = useMenu();
  const aberto = abertoProp !== undefined ? abertoProp : mobileMenuOpen;
  const onFechar = onFecharProp || fecharMenuMobile;

  const { loja, usuario, usuarioLogado, lojasDisponiveis, selecionarLoja, recarregarDadosLoja, desconectarPdv } = useAuth();
  const permissions = usePermissions();
  const { tema, isDark, setTema } = useTheme();
  const publicAppUrl = usePublicAppUrl(); // 🔴 [INCLUSÃO] URL pública reativa antes de retornos condicionais (Rules of Hooks)
  const { dataOperacaoFormatada, modoSimulacaoAtivo, abrirModal } = useDataOperacao();
  const { verificarSaidaComConfirmacao } = useFeedbackModal();
  const [internalCount, setInternalCount] = useState<number>(0);
  const [seletorLojasAberto, setSeletorLojasAberto] = useState<boolean>(false);
  const [trocandoLoja, setTrocandoLoja] = useState<boolean>(false);

  const podeTrocarLojaExplicito = Boolean(
    usuario?.pode_trocar_loja || usuarioLogado?.pode_trocar_loja
  );
  const podeAlternarOuCriarLoja =
    (lojasDisponiveis && lojasDisponiveis.length > 1) ||
    podeTrocarLojaExplicito ||
    permissions.ehSuperAdmin;
  const podeTrocarLoja = podeAlternarOuCriarLoja;

  // Registro automático no overlayStackService (garante ESC e Voltar unificados)
  useRegisterOverlay(aberto, onFechar, 'mobile-menu-drawer', 'drawer');

  // Monitorar contagem de pedidos confirmados em tempo real se não foi passado via prop
  useEffect(() => {
    if (countProp !== undefined) {
      setInternalCount(countProp);
      return;
    }
    if (!loja?.id) return;

    const carregarContagem = async () => {
      let query = supabase
        .from('pedidos')
        .select('*', { count: 'exact', head: true })
        .eq('loja_id', loja.id)
        .eq('status', 'confirmado');

      if (usuario && !permissions.podeVerTransacoesOutros) {
        query = query.eq('vendedor_id', usuario.id);
      }

      const { count } = await query;
      setInternalCount(count || 0);
    };

    carregarContagem();
  }, [loja?.id, usuario?.id, permissions.podeVerTransacoesOutros, countProp]);

  // Fechar no ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && aberto) {
        onFechar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [aberto, onFechar]);

  if (!aberto) return null;

  const catalogPath = loja?.slug_catalogo ? `/catalog/${loja.slug_catalogo}` : '/catalog'; // 🔴 [ALTERAÇÃO]
  const catalogUrl = `${getCatalogNavigationBaseUrl(publicAppUrl)}${catalogPath}`; // 🔴 [ALTERAÇÃO] Usa origin local em localhost/127.0.0.1 ou URL pública em produção
  const pedidosCount = countProp !== undefined ? countProp : internalCount;

  const navegarPara = (caminho: string) => {
    verificarSaidaComConfirmacao(() => {
      onFechar();
      window.dispatchEvent(new CustomEvent('hubi_navegacao_menu', { detail: { path: caminho } }));
      if (caminho === '/config' || caminho === '/configuracoes') {
        window.dispatchEvent(new CustomEvent('hubi_reset_configuracoes'));
      }
      navigate(caminho);
    });
  };

  const modulos = [
    {
      nome: 'Dashboard',
      caminho: '/dashboard',
      icone: LayoutDashboard,
      visivel: permissions.podeAcessarDashboard,
      badge: undefined
    },
    {
      nome: 'Vender (Frente de Caixa)',
      caminho: '/pos',
      icone: ShoppingCart,
      visivel: permissions.podeAcessarPdv,
      badge: undefined
    },
    {
      nome: 'Pedidos',
      caminho: '/orders',
      icone: ShoppingBag,
      visivel: permissions.podeAcessarPedidos,
      badge: pedidosCount > 0 ? pedidosCount : undefined
    },
    {
      nome: 'Vendas',
      caminho: '/sales',
      icone: Receipt,
      visivel: permissions.podeAcessarVendas,
      badge: undefined
    },
    {
      nome: 'Agenda',
      caminho: '/agenda',
      icone: Calendar,
      visivel: loja?.trabalha_com_agenda === true,
      badge: undefined
    },
    {
      nome: 'Produtos & Serviços',
      caminho: '/products',
      icone: Package,
      visivel: permissions.podeAcessarProdutos,
      badge: undefined
    },
    {
      nome: 'Clientes',
      caminho: '/customers',
      icone: Users,
      visivel: permissions.podeAcessarClientes,
      badge: undefined
    },
    {
      nome: 'Finanças & Caixa',
      caminho: '/finances',
      icone: DollarSign,
      visivel: permissions.podeAcessarFinancas,
      badge: undefined
    },
    {
      nome: 'Estatísticas & Relatórios',
      caminho: '/analytics',
      icone: BarChart3,
      visivel: permissions.podeAcessarAnalytics,
      badge: undefined
    },
    {
      nome: 'Cupons de Desconto',
      caminho: '/coupons',
      icone: Ticket,
      visivel: permissions.podeAcessarCupons,
      badge: undefined
    },
    {
      nome: 'Catálogo Online',
      caminho: '/catalog-config',
      icone: Globe,
      visivel: permissions.podeAcessarCatalogo,
      badge: undefined
    },
    {
      nome: 'Assistente Rubi (IA)',
      caminho: '/smart-assistant',
      icone: Sparkles,
      visivel: permissions.podeAcessarRubiIA,
      badge: undefined
    },
    {
      nome: 'Cadastros & Tabelas Auxiliares',
      caminho: '/auxiliares',
      icone: Layers,
      visivel: permissions.podeAcessarAuxiliares,
      badge: undefined
    },
    {
      nome: 'Colaboradores',
      caminho: '/users',
      icone: UserCheck,
      visivel: permissions.podeAcessarUsuarios,
      badge: undefined
    },
    {
      nome: 'Configurações',
      caminho: '/config',
      icone: Settings,
      visivel: permissions.podeAcessarConfig,
      badge: undefined
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex select-none">
      {/* Backdrop com desfoque */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
        onClick={onFechar}
      />

      {/* Painel do Drawer */}
      <div className="relative w-4/5 max-w-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-white h-full flex flex-col z-10 shadow-2xl animate-in slide-in-from-left duration-200 border-r border-slate-200 dark:border-slate-800">
        {/* Header do Drawer com Seletor Global de Loja Ativa */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
          <div className="flex items-center justify-between mb-2.5 gap-2">
            <span className="text-[10px] font-bold text-slate-700 dark:text-slate-400 uppercase tracking-wider truncate">
              {podeTrocarLoja && lojasDisponiveis && lojasDisponiveis.length > 1 ? 'Loja Ativa (Toque p/ Trocar)' : 'Loja Ativa'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {permissions.ehOwner && podeAlternarOuCriarLoja && onAbrirNovaFilial && (
                <button
                  type="button"
                  onClick={() => {
                    onFechar();
                    onAbrirNovaFilial();
                  }}
                  className={`hubi-btn-neutral px-2 py-1 rounded-lg text-[10px] flex items-center gap-1 transition cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold'
                      : 'bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 font-semibold'
                  }`}
                  title="Adicionar nova filial"
                >
                  <Plus className="w-3 h-3" />
                  <span>Nova Filial</span>
                </button>
              )}
              <button
                type="button"
                onClick={onFechar}
                className={`hubi-btn-close-x p-1.5 rounded-xl transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                }`}
                title="Fechar menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {podeTrocarLoja && lojasDisponiveis && lojasDisponiveis.length > 1 ? (
            <div>
              <button
                type="button"
                onClick={() => setSeletorLojasAberto(prev => !prev)}
                className={`w-full flex items-center justify-between p-2.5 rounded-2xl border transition text-left cursor-pointer ${
                  seletorLojasAberto
                    ? 'border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-500/10'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {loja?.nome_fantasia ? (
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-emerald-400 flex items-center justify-center font-black text-slate-950 text-sm shadow-sm shrink-0">
                      {loja.nome_fantasia.slice(0, 2).toUpperCase()}
                    </div>
                  ) : (
                    <img
                      src="/logo.png?v=2"
                      alt="Rubi"
                      className="w-9 h-9 rounded-xl object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <h3 className="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">
                      {loja?.nome_fantasia || 'Rubi PDV'}
                    </h3>
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                      {(usuario?.nome || usuario?.nome_completo || 'Operador').toUpperCase()}
                    </p>
                  </div>
                </div>
                <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${seletorLojasAberto ? 'rotate-180 text-emerald-500' : ''}`} />
              </button>

              {seletorLojasAberto && (
                <div className="mt-2 space-y-1 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 max-h-48 overflow-y-auto animate-in fade-in duration-150">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-400">
                    Alternar Contexto do Sistema
                  </div>
                  {lojasDisponiveis.map((l) => {
                    const ativa = l.id === loja?.id;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        disabled={trocandoLoja}
                        onClick={async () => {
                          if (!ativa) {
                            setTrocandoLoja(true);
                            try {
                              await selecionarLoja(l.id);
                              await recarregarDadosLoja();
                              setSeletorLojasAberto(false);
                              onFechar();
                            } finally {
                              setTrocandoLoja(false);
                            }
                          } else {
                            setSeletorLojasAberto(false);
                          }
                        }}
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition cursor-pointer ${
                          ativa
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Building2 className={`w-3.5 h-3.5 shrink-0 ${ativa ? 'text-emerald-500' : 'text-slate-400'}`} />
                          <span className="truncate">{l.nome_fantasia}</span>
                        </div>
                        {ativa && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0 p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
              {loja?.nome_fantasia ? (
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-emerald-400 flex items-center justify-center font-black text-slate-950 text-sm shadow-sm shrink-0">
                  {loja.nome_fantasia.slice(0, 2).toUpperCase()}
                </div>
              ) : (
                <img
                  src="/logo.png?v=2"
                  alt="Rubi"
                  className="w-9 h-9 rounded-xl object-contain shrink-0"
                />
              )}
              <div className="min-w-0">
                <h3 className="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">
                  {loja?.nome_fantasia || 'Rubi PDV'}
                </h3>
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                  {(usuario?.nome || usuario?.nome_completo || 'Operador').toUpperCase()}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Links de Módulos com Scroll */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1 text-sm bg-white dark:bg-slate-950">
          {modulos
            .filter((m) => m.visivel)
            .map((item) => {
              const Icone = item.icone;
              const searchParams = new URLSearchParams(location.search);
              const origemVendas = searchParams.get('origem') === 'sales';
              const isAtivo = (() => {
                if (item.caminho === '/pos') {
                  return location.pathname === '/pos' || location.pathname === '/';
                }
                if (origemVendas) {
                  if (item.caminho === '/sales') return true;
                  if (item.caminho === '/orders') return false;
                }
                return location.pathname.startsWith(item.caminho);
              })();

              return (
                <button
                  key={item.caminho}
                  type="button"
                  onClick={() => navegarPara(item.caminho)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition ${
                    isAtivo
                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 font-bold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-medium'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icone className={`w-5 h-5 shrink-0 ${isAtivo ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-400'}`} />
                    <span className="truncate">{item.nome}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span className="bg-rose-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
        </div>

        {/* Rodapé do Drawer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50 dark:bg-slate-900/50 shrink-0">
          {ehTrial && onAbrirAssinatura && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30">
              <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 truncate">
                Teste: {diasRestantesTrial} {diasRestantesTrial === 1 ? 'dia restante' : 'dias restantes'}
              </span>
              <button
                type="button"
                onClick={() => {
                  onFechar();
                  onAbrirAssinatura();
                }}
                className="hubi-btn-cta px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] uppercase tracking-wider transition cursor-pointer shrink-0"
              >
                Assinar
              </button>
            </div>
          )}

          {(permissions.ehOwner || permissions.ehAdmin) && (
            <button
              type="button"
              onClick={() => {
                onFechar();
                abrirModal();
              }}
              className={`flex items-center justify-between w-full p-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                modoSimulacaoAtivo
                  ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-sm'
                  : isDark
                  ? 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                  : 'hubi-btn-neutral bg-slate-100 hover:bg-slate-200 text-black border-slate-300 font-semibold'
              }`}
            >
              <div className="flex items-center gap-2">
                <Calendar className={`w-4 h-4 ${modoSimulacaoAtivo ? 'text-slate-950' : 'text-amber-600 dark:text-amber-500'}`} />
                <span>{modoSimulacaoAtivo ? 'Simulando:' : 'Data Operacional:'}</span>
              </div>
              <span className={`px-2 py-0.5 rounded-lg text-[11px] font-mono ${
                modoSimulacaoAtivo ? 'bg-slate-950 text-amber-300 font-black' : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
              }`}>
                {dataOperacaoFormatada}
              </span>
            </button>
          )}

          <a
            href={catalogUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onFechar}
            className={`flex items-center justify-between p-2.5 rounded-xl text-xs border transition ${
              isDark
                ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/30 font-semibold'
                : 'hubi-btn-neutral bg-slate-100 hover:bg-slate-200 text-black border-slate-300 font-semibold'
            }`}
          >
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4" />
              <span>Abrir Catálogo Público</span>
            </div>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          {/* Seletor de Tema do Sistema (Mobile) */}
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs">
            <span className="text-[10px] font-bold text-slate-800 dark:text-slate-400 uppercase tracking-wider block mb-1.5 px-0.5">
              Tema do Sistema
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTema('dark')}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                  tema === 'dark'
                    ? 'bg-slate-900 dark:bg-slate-800 text-amber-300 border border-slate-700 shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-400 hover:text-black border border-slate-300 dark:border-transparent'
                }`}
              >
                <Moon className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>Escuro</span>
              </button>
              <button
                type="button"
                onClick={() => setTema('light')}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                  tema === 'light'
                    ? 'bg-slate-200 text-black border border-slate-400 shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-400 hover:text-black border border-slate-300 dark:border-transparent'
                }`}
              >
                <Sun className="w-4 h-4 text-amber-600 dark:text-amber-500" />
                <span>Claro</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onFechar();
              desconectarPdv();
            }}
            className="flex items-center gap-2 w-full px-3 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-100 text-xs font-bold transition text-left cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </div>
    </div>
  );
};
