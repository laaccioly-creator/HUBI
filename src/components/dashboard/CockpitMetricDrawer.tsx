import React, { useEffect, useMemo } from 'react';
import {
  X,
  Sparkles,
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingBag,
  Clock,
  Layers,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
  Receipt,
  CreditCard,
  QrCode,
  Banknote,
  Boxes,
  HelpCircle,
  ShieldCheck,
  ChevronRight,
  Loader2
} from 'lucide-react';
import {
  PayloadDashboardExecutivo,
  ProdutoEstoqueRisco,
  ItemInadimplente
} from '../../services/dashboardJevService';
import { useTheme } from '../../contexts/ThemeContext';
import { formatarDataLocal, formatarDataHoraLocal, obterDataLocalYYYYMMDD } from '../../utils/dateTime';
import { formatarMoeda } from '../../utils/formatters';

const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.34.14 11.91c0 2.1.55 4.15 1.59 5.96L0 24l6.29-1.65a11.86 11.86 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.34 11.92-11.91 0-3.18-1.24-6.17-3.47-8.43Zm-8.46 18.32h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.84 9.84 0 0 1-1.52-5.27c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 6.99 2.9a9.83 9.83 0 0 1 2.9 7c0 5.45-4.44 9.88-9.89 9.88Zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.25-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
  </svg>
);

function separarTurnoEHorario(label: string): { turno: string; horario: string } {
  const match = label.match(/^(.+?)\s*\((\d{2}h)\s*-\s*(\d{2}h)\)$/);
  if (match) {
    return {
      turno: match[1].trim(),
      horario: `${match[2]} às ${match[3]}`
    };
  }
  return { turno: label, horario: '' };
}

function formatarNomeFormaPagamento(forma: string): string {
  return String(forma || '').replace(/\s*\(Imediato\)/gi, '').trim();
}

function separarTituloEDetalheDespesa(
  descricao: string,
  categoria: string
): { titulo: string; detalheSecundario: string } {
  const descLimpa = String(descricao || '').trim();
  const catLimpa = String(categoria || '').trim();
  const match = descLimpa.match(/^(.+?)\s*(?:-|—|:)\s+(.+)$/);

  let titulo = descLimpa;
  let detalhe = '';

  if (match && match[1].trim().length >= 3 && match[2].trim().length >= 2) {
    titulo = match[1].trim();
    detalhe = match[2].trim();
  }

  if (detalhe) {
    return { titulo, detalheSecundario: detalhe };
  }

  const tituloNorm = titulo.toLowerCase();
  const catNorm = catLimpa.toLowerCase();
  const catRedundante =
    !catLimpa ||
    tituloNorm.includes(catNorm) ||
    catNorm.includes(tituloNorm) ||
    (tituloNorm.includes('compra') && tituloNorm.includes('estoque') && catNorm.includes('estoque'));

  return {
    titulo,
    detalheSecundario: catRedundante ? '' : catLimpa
  };
}

export type TipoMetricaCockpitDrawer =
  | 'faturamento'
  | 'pedidos'
  | 'lucro'
  | 'ticket'
  | 'despesas'
  | 'inadimplencia'
  | 'saude_estoque';

export interface CockpitMetricDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  tipoMetrica: TipoMetricaCockpitDrawer | null;
  payload: PayloadDashboardExecutivo | null;
  onAbrirEntradaEstoque?: (produto?: ProdutoEstoqueRisco) => void;
  nomeLojaContexto?: string;
  lojaIdAlvo?: string | null;
  carregando?: boolean;
  periodoLabelFallback?: string;
}

export const CockpitMetricDrawer: React.FC<CockpitMetricDrawerProps> = ({
  isOpen,
  onClose,
  tipoMetrica,
  payload,
  onAbrirEntradaEstoque,
  nomeLojaContexto,
  lojaIdAlvo,
  carregando = false,
  periodoLabelFallback
}) => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const cardBorderClass = isDark ? 'border-2 border-slate-400' : 'border border-slate-300';
  const drawerBorderClass = isDark ? 'border-l-2 border-slate-400' : 'border-l border-slate-300';
  const buttonBorderClass = isDark ? 'border-2 border-slate-400' : 'border border-slate-300';
  const drawerBgClass = isDark ? 'bg-[#08131A]' : 'bg-slate-100';
  const drawerHeaderFooterBgClass = isDark ? 'bg-[#08131A]/95' : 'bg-slate-100/95';

  // Botões: no tema claro utilizam cinza neutro sóbrio (bg-slate-100) com letras pretas; botão X limpo sem fundo colorido
  const closeButtonClass = isDark
    ? `p-2 rounded-xl bg-[#000000] ${buttonBorderClass} text-slate-200 hover:bg-slate-900 transition cursor-pointer shadow-xs`
    : 'p-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition cursor-pointer shadow-xs';

  const footerCloseButtonClass = isDark
    ? `px-4 py-2 rounded-xl bg-[#000000] hover:bg-slate-900 ${buttonBorderClass} text-slate-200 font-semibold transition cursor-pointer shadow-xs`
    : 'px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 transition cursor-pointer shadow-xs';

  const secondaryButtonClass = isDark
    ? 'bg-[#000000] hover:bg-slate-900 border-2 border-slate-400 text-slate-200 font-semibold'
    : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-xs';

  const [limiteVendasExibidas, setLimiteVendasExibidas] = React.useState<number>(50);

  // Reseta limite de vendas ao trocar métrica ou reabrir
  useEffect(() => {
    setLimiteVendasExibidas(50);
  }, [tipoMetrica, isOpen]);
  // Fecha com a tecla Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Trava o scroll do body quando aberto
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const payloadCorrespondeAlvo = !lojaIdAlvo || (Boolean(payload) && payload?.lojaId === lojaIdAlvo);
  const exibindoCarregamento = Boolean(carregando) || !payload || !payloadCorrespondeAlvo;

  // Filtragem defensiva por loja_id (camada extra de blindagem contra vazamento entre filiais)
  const vendasSumarizadasFiltradas = useMemo(() => {
    if (exibindoCarregamento || !payload) return [];
    return (payload.decomposicoes.faturamento.vendasSumarizadas || []).filter(
      (v) => !lojaIdAlvo || !v.lojaId || v.lojaId === lojaIdAlvo
    );
  }, [exibindoCarregamento, payload, lojaIdAlvo]);

  const despesasRecentesFiltradas = useMemo(() => {
    if (exibindoCarregamento || !payload) return [];
    return (payload.decomposicoes.despesas.itensRecentes || []).filter(
      (item) => !lojaIdAlvo || !item.lojaId || item.lojaId === lojaIdAlvo
    );
  }, [exibindoCarregamento, payload, lojaIdAlvo]);

  const itensAtrasadosFiltrados = useMemo(() => {
    if (exibindoCarregamento || !payload) return [];
    return (payload.decomposicoes.inadimplencia.itensAtrasados || []).filter(
      (it) => !lojaIdAlvo || !it.lojaId || it.lojaId === lojaIdAlvo
    );
  }, [exibindoCarregamento, payload, lojaIdAlvo]);

  const produtosEmRiscoFiltrados = useMemo(() => {
    if (exibindoCarregamento || !payload) return [];
    return (payload.decomposicoes.saudeEstoque.produtosEmRisco || []).filter(
      (prod) => !lojaIdAlvo || !prod.lojaId || prod.lojaId === lojaIdAlvo
    );
  }, [exibindoCarregamento, payload, lojaIdAlvo]);

  if (!isOpen || !tipoMetrica) {
    return null;
  }

  // Formatação de Moeda
  const formMoeda = (val: number) => formatarMoeda(val);

  // Informações do Cabeçalho por Tipo de Métrica
  const configsCabecalho: Record<
    TipoMetricaCockpitDrawer,
    { titulo: string; subtitulo: string; icone: React.ElementType; cor: string }
  > = {
    faturamento: {
      titulo: 'Auditoria de Faturamento Bruto',
      subtitulo: 'Decomposição de vendas por canal e meios de pagamento',
      icone: DollarSign,
      cor: 'emerald'
    },
    pedidos: {
      titulo: 'Breakdown de Volume de Pedidos',
      subtitulo: 'Status de atendimento, taxas de conversão e horários de pico',
      icone: ShoppingBag,
      cor: 'emerald'
    },
    lucro: {
      titulo: 'Mini DRE Analítico (Lucro Líquido Real)',
      subtitulo: 'Apuração real: Faturamento (-) CMV (-) Taxas (-) Despesas',
      icone: Layers,
      cor: 'emerald'
    },
    ticket: {
      titulo: 'Dispersão & Ticket Médio',
      subtitulo: 'Distribuição dos valores por compra e itens por cesta',
      icone: Receipt,
      cor: 'emerald'
    },
    despesas: {
      titulo: 'Auditoria de Despesas Operacionais',
      subtitulo: 'Centro de custos, teto orçamentário e saídas de caixa',
      icone: Banknote,
      cor: 'emerald'
    },
    inadimplencia: {
      titulo: 'Auditoria de Inadimplência',
      subtitulo: 'Títulos em atraso, vencimentos e cobrança preventiva',
      icone: AlertTriangle,
      cor: 'amber'
    },
    saude_estoque: {
      titulo: 'Saúde do Estoque & Ruptura',
      subtitulo: (!exibindoCarregamento && payload?.decomposicoes?.saudeEstoque?.subtituloTag) || 'Auditoria de rupturas e excessos',
      icone: Boxes,
      cor: 'emerald'
    }
  };

  const configAtual = configsCabecalho[tipoMetrica];
  const IconeCabecalho = configAtual.icone;
  const intervaloLabelExibicao = (!exibindoCarregamento && payload?.intervalo?.label) || periodoLabelFallback || '';
  const decomposicoes = !exibindoCarregamento && payload ? payload.decomposicoes : undefined!;
  const metricasEfetivas = !exibindoCarregamento && payload ? payload.metricas : undefined!;
  const metasEfetivas = !exibindoCarregamento && payload ? payload.metasProporcionais : undefined!;
  const parecerJev = !exibindoCarregamento && payload ? payload.parecerJev : null;

  // Disparo de mensagem no WhatsApp sanitizada
  const abrirWhatsAppCobranca = (item: ItemInadimplente) => {
    if (!item.clienteTelefoneBruto) return;
    const foneLimpo = item.clienteTelefoneBruto.replace(/\D/g, '');
    const mensagem = encodeURIComponent(
      `Olá, ${item.clienteNome}! Tudo bem? Passando para lembrar sobre a pendência do seu pedido #${item.numeroPedido} no valor de ${formMoeda(item.valorDevido)}, com vencimento em ${formatarDataLocal(item.dataVencimento)}. Caso precise da chave Pix ou maiores detalhes, estamos à disposição!`
    );
    window.open(`https://wa.me/55${foneLimpo}?text=${mensagem}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-in fade-in duration-200">
      {/* Backdrop com Blur Escuro */}
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 w-full sm:w-auto max-w-full flex sm:pl-10">
        <div className={`w-full sm:w-[672px] sm:max-w-2xl ${drawerBorderClass} flex flex-col shadow-2xl animate-in slide-in-from-right duration-300 ${drawerBgClass} text-black dark:text-white`}>
          
          {/* ================================================================= */}
          {/* TOPO DO DRAWER */}
          {/* ================================================================= */}
          <div className={`p-4 sm:p-5 border-b sticky top-0 z-10 border-slate-300 dark:border-slate-800 ${drawerHeaderFooterBgClass} backdrop-blur-md`}>
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                  <IconeCabecalho className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold flex items-center flex-wrap gap-2 text-black dark:text-white">
                    <span>{configAtual.titulo}</span>
                    {nomeLojaContexto && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                        {nomeLojaContexto}
                      </span>
                    )}
                  </h2>
                  <p className="text-xs mt-0.5 text-black dark:text-slate-400 font-medium">
                    {configAtual.subtitulo}
                    {intervaloLabelExibicao && (
                      <>
                        {' '}• <span className="font-bold text-black dark:text-slate-200">{intervaloLabelExibicao}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className={closeButtonClass}
                title="Fechar Gaveta (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Parecer do Jev System 1 (Diagnóstico Rápido) */}
            <div className={`mt-4 p-3.5 sm:p-4 rounded-2xl flex items-start gap-2.5 bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
              <div className="p-1.5 rounded-lg shrink-0 mt-0.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-500/30">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div className="text-xs space-y-0.5 flex-1 min-w-0">
                <div className="flex items-center gap-1.5 font-bold text-black dark:text-slate-100">
                  <span>Diagnóstico Jev AI</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded uppercase tracking-wider font-mono bg-slate-100 dark:bg-[#000000] text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-slate-800">
                    System 1
                  </span>
                </div>
                {exibindoCarregamento || !parecerJev ? (
                  <div className="space-y-1.5 mt-1.5 animate-pulse">
                    <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                ) : (
                  <p className="leading-relaxed text-black dark:text-slate-400 mt-0.5">
                    {parecerJev.diagnosticoRapido} <strong className="text-black dark:text-slate-200">{parecerJev.prioridadeImediata}</strong>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* ================================================================= */}
          {/* CONTEÚDO ESPECÍFICO DE CADA UMA DAS 6 MÉTRICAS */}
          {/* ================================================================= */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {exibindoCarregamento || !payload ? (
              <div className="space-y-5 animate-in fade-in duration-150">
                <div className={`p-5 rounded-2xl bg-white dark:bg-[#000000] ${cardBorderClass} flex flex-col items-center justify-center text-center gap-2.5 shadow-xs`}>
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Carregando auditoria isolada da filial...
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Buscando exclusivamente os registros de {nomeLojaContexto || 'filial selecionada'} no período.
                    </p>
                  </div>
                </div>

                {/* Skeleton dos cards de KPI */}
                <div className="grid grid-cols-3 gap-2.5 animate-pulse">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs flex flex-col items-center gap-2`}
                    >
                      <div className="h-2.5 w-16 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-5 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>

                {/* Skeleton da listagem analítica */}
                <div className="space-y-2.5 animate-pulse">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs space-y-2`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                        <div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                      </div>
                      <div className="h-3 w-56 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>

            {/* ------------------------------------------------------------- */}
            {/* 1. GAVETA: FATURAMENTO BRUTO */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'faturamento' && (
              <div className="space-y-6">
                {/* Cards de Resumo */}
                <div className="grid grid-cols-2 gap-3">
                  <div className={`px-2.5 py-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[11px] font-bold text-black dark:text-slate-300 uppercase tracking-wider leading-tight">Faturado no Período</span>
                    <div className="text-base sm:text-xl font-bold text-black dark:text-white whitespace-nowrap tabular-nums">
                      {formMoeda(decomposicoes.faturamento.totalFaturamento)}
                    </div>
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1 font-semibold whitespace-nowrap tabular-nums">
                      Meta: {formMoeda(metasEfetivas.meta_faturamento)}
                    </span>
                  </div>

                  <div className={`px-2.5 py-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[11px] font-bold text-black dark:text-slate-300 uppercase tracking-wider leading-tight">Total de Vendas</span>
                    <div className="text-base sm:text-xl font-bold text-black dark:text-white whitespace-nowrap tabular-nums">
                      {metricasEfetivas.pedidos}
                    </div>
                    <span className="text-[11px] text-black dark:text-slate-400 font-semibold whitespace-nowrap tabular-nums">
                      Ticket: {formMoeda(metricasEfetivas.ticket_medio)}
                    </span>
                  </div>
                </div>

                {/* Decomposição por Canal */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Faturamento por Canal de Venda</span>
                  </h3>
                  <div className={`space-y-2 bg-white dark:bg-[#000000] p-3.5 rounded-xl ${cardBorderClass} shadow-xs`}>
                    {Object.keys(decomposicoes.faturamento.porCanal).length === 0 ? (
                      <p className="text-xs text-black dark:text-slate-400 py-2 text-center">Nenhuma venda faturada no período.</p>
                    ) : (
                      Object.entries(decomposicoes.faturamento.porCanal).map(([canal, d]) => (
                        <div key={canal} className="space-y-1">
                          <div className="flex justify-between text-xs font-medium">
                            <span className="text-black dark:text-slate-300">{canal} ({d.quantidade} vendas)</span>
                            <span className="text-black dark:text-white font-mono font-bold">{formMoeda(d.total)} ({d.percentual}%)</span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, d.percentual)}%` }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Decomposição por Meios de Pagamento */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Decomposição por Forma de Pagamento</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Object.entries(decomposicoes.faturamento.porFormaPagamento).map(([forma, d]) => (
                      <div
                        key={forma}
                        className={`py-2.5 px-3 bg-white dark:bg-[#000000] ${cardBorderClass} rounded-xl flex items-center justify-between gap-2 shadow-xs text-xs sm:text-sm`}
                      >
                        <span className="min-w-0 truncate text-black dark:text-slate-300 font-bold">
                          {formatarNomeFormaPagamento(forma)}{' '}
                          <span className="font-medium text-slate-600 dark:text-slate-400">({d.quantidade})</span>
                        </span>
                        <div className="shrink-0 flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                          <span className="font-bold text-black dark:text-white">{formMoeda(d.total)}</span>
                          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">{d.percentual}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Vendas Sumarizadas com Paginação Dinâmica em Blocos de 50 */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider">
                      Vendas do Período ({vendasSumarizadasFiltradas.length})
                    </h3>
                    <span className="text-[11px] text-black dark:text-slate-400 font-medium">
                      Exibindo {Math.min(limiteVendasExibidas, vendasSumarizadasFiltradas.length)} de {vendasSumarizadasFiltradas.length}
                    </span>
                  </div>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {vendasSumarizadasFiltradas.slice(0, limiteVendasExibidas).map((v) => (
                      <div
                        key={v.id}
                        className={`p-3 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} flex items-center justify-between gap-3 text-xs hover:border-slate-400 dark:hover:border-slate-300 transition shadow-xs`}
                      >
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-black dark:text-white">#{v.numero_pedido}</span>
                            <span className="text-black dark:text-slate-400 font-medium truncate">• {v.clienteNome}</span>
                          </div>
                          <div className="text-[11px] text-black dark:text-slate-400 font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>Pago em {formatarDataHoraLocal(v.data, { dateStyle: 'short', timeStyle: 'short' })}</span>
                            {v.dataPedido && obterDataLocalYYYYMMDD(v.dataPedido) !== obterDataLocalYYYYMMDD(v.data) && (
                              <span className="text-slate-600 dark:text-slate-400">
                                • Pedido de {formatarDataLocal(v.dataPedido, { day: '2-digit', month: '2-digit' })}
                              </span>
                            )}
                            <span>• {v.canal}</span>
                            <span>• {formatarNomeFormaPagamento(v.formaPagamento)}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0 whitespace-nowrap tabular-nums">
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm whitespace-nowrap tabular-nums">{formMoeda(v.valor)}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Botão para carregar mais 50 vendas */}
                  {vendasSumarizadasFiltradas.length > limiteVendasExibidas && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setLimiteVendasExibidas(prev => prev + 50)}
                        className={`w-full py-2.5 rounded-xl ${secondaryButtonClass} text-xs transition cursor-pointer shadow-xs`}
                      >
                        Carregar mais 50 vendas... (Restam {vendasSumarizadasFiltradas.length - limiteVendasExibidas})
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 2. GAVETA: VOLUME DE PEDIDOS */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'pedidos' && (
              <div className="space-y-6">
                {/* 4 Cards de Breakdown de Status */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-black dark:text-slate-300 uppercase font-bold">Total Pedidos</span>
                    <div className="text-xl font-black text-black dark:text-white font-mono mt-1">{decomposicoes.pedidos.totalPedidos}</div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase font-bold">Concluídos</span>
                    <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">{decomposicoes.pedidos.concluidos}</div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 uppercase font-bold">Pendentes</span>
                    <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">{decomposicoes.pedidos.pendentes}</div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-rose-600 dark:text-rose-400 uppercase font-bold">Cancelados</span>
                    <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono mt-1">{decomposicoes.pedidos.cancelados}</div>
                  </div>
                </div>

                {/* Taxa de Conclusão */}
                <div className={`p-4 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs flex items-center justify-between`}>
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-black dark:text-slate-300">Taxa de Conclusão Operacional</span>
                    <p className="text-[11px] text-black dark:text-slate-400 font-medium">Pedidos concluídos sobre o volume total recebido</p>
                  </div>
                  <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                    {decomposicoes.pedidos.taxaConclusao}%
                  </div>
                </div>

                {/* Distribuição por Faixa Horária */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Volume & Ticket por Faixa Horária</span>
                    </h3>
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/20">
                      Pico: {decomposicoes.pedidos.faixaPico}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {Object.values(decomposicoes.pedidos.porFaixaHoraria).map((faixa) => {
                      const pct = decomposicoes.pedidos.totalPedidos > 0
                        ? Math.round((faixa.qtd / decomposicoes.pedidos.totalPedidos) * 100)
                        : 0;
                      const { turno, horario } = separarTurnoEHorario(faixa.label);
                      return (
                        <div key={faixa.label} className={`p-3 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} space-y-2 shadow-xs`}>
                          {/* Desktop (preservado) */}
                          <div className="hidden md:flex items-center justify-between text-xs">
                            <span className="text-black dark:text-slate-200 font-bold">{faixa.label}</span>
                            <div className="flex items-center gap-3">
                              <span className="text-black dark:text-slate-400 text-[11px] font-medium">Ticket Médio: <strong className="text-black dark:text-slate-200 font-mono">{formMoeda(faixa.ticketMedio)}</strong></span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">{faixa.qtd} pedidos ({pct}%)</span>
                            </div>
                          </div>

                          {/* Mobile: 3 Colunas Fixas perfeitamente alinhadas */}
                          <div className="grid md:hidden grid-cols-[1.1fr_1.1fr_0.8fr] items-center gap-2 text-xs">
                            {/* Coluna 1: Turno + Horário */}
                            <div className="min-w-0">
                              <span className="block font-bold text-slate-900 dark:text-white leading-tight">{turno}</span>
                              {horario && (
                                <span className="block text-[11px] text-slate-600 dark:text-slate-400 font-medium leading-tight mt-0.5 whitespace-nowrap">
                                  {horario}
                                </span>
                              )}
                            </div>

                            {/* Coluna 2: Ticket Médio */}
                            <div className="min-w-0">
                              <span className="block text-[11px] text-slate-600 dark:text-slate-400 font-medium leading-tight">
                                Ticket Médio
                              </span>
                              <span className="block font-mono font-bold text-slate-900 dark:text-slate-100 leading-tight mt-0.5 whitespace-nowrap">
                                {formMoeda(faixa.ticketMedio)}
                              </span>
                            </div>

                            {/* Coluna 3: Volume + Percentual */}
                            <div className="text-right min-w-0">
                              <span className="block font-mono font-bold text-emerald-600 dark:text-emerald-400 leading-tight whitespace-nowrap">
                                {faixa.qtd} {faixa.qtd === 1 ? 'pedido' : 'pedidos'}
                              </span>
                              <span className="block text-[11px] font-mono font-semibold text-emerald-700/90 dark:text-emerald-400/90 leading-tight mt-0.5">
                                ({pct}%)
                              </span>
                            </div>
                          </div>

                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 3. GAVETA: LUCRO LÍQUIDO REAL (MINI DRE ANALÍTICO) */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'lucro' && (
              <div className="space-y-6">
                {/* Destaque do Lucro Líquido Real */}
                <div className="grid grid-cols-2 gap-3">
                  <div className={`p-4 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs space-y-1`}>
                    <span className="text-[11px] font-bold text-black dark:text-slate-300 uppercase tracking-wider">Lucro Líquido Real</span>
                    <div className="text-xl sm:text-2xl font-black text-black dark:text-white font-mono">
                      {formMoeda(decomposicoes.lucro.lucroLiquidoReal)}
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Margem Líquida: {decomposicoes.lucro.margemLiquidaPercentual}%
                    </span>
                  </div>

                  <div className={`p-4 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs space-y-1`}>
                    <span className="text-[11px] font-bold text-black dark:text-slate-300 uppercase tracking-wider">Meta do Período</span>
                    <div className="text-xl sm:text-2xl font-black text-black dark:text-white font-mono">
                      {formMoeda(metasEfetivas.meta_lucro_liquido)}
                    </div>
                    <span className="text-[11px] text-black dark:text-slate-400 font-semibold">
                      Proporcional ao período
                    </span>
                  </div>
                </div>

                {/* Estrutura do Mini DRE */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Demonstrativo de Resultado do Período (DRE)</span>
                  </h3>

                  <div className={`bg-white dark:bg-[#000000] rounded-2xl ${cardBorderClass} divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono shadow-xs`}>
                    {/* Faturamento Bruto */}
                    <div className="p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold flex items-center justify-center text-[11px]">+</span>
                        <span className="text-black dark:text-slate-200 font-sans font-bold">Faturamento Bruto</span>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-emerald-600 dark:text-emerald-400">{formMoeda(decomposicoes.lucro.faturamentoBruto)}</div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">100.0% da receita</div>
                      </div>
                    </div>

                    {/* CMV */}
                    <div className="p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold flex items-center justify-center text-[11px]">-</span>
                        <span className="text-black dark:text-slate-300 font-sans font-bold">Custo de Mercadorias Vendidas (CMV)</span>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-rose-600 dark:text-rose-400">-{formMoeda(decomposicoes.lucro.cmv)}</div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">{decomposicoes.lucro.percentualCmv}% do faturamento</div>
                      </div>
                    </div>

                    {/* Taxas de Meios de Pagamento */}
                    <div className="p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold flex items-center justify-center text-[11px]">-</span>
                        <div>
                          <span className="text-black dark:text-slate-300 font-sans font-bold">Taxas de Cartão / Meios de Pagamento</span>
                          {decomposicoes.lucro.taxasGateways === 0 && (
                            <span className="block text-[10px] text-black dark:text-slate-400 font-sans font-medium">Sem dedução (taxas não habilitadas no PDV)</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`font-bold ${decomposicoes.lucro.taxasGateways === 0 ? 'text-black dark:text-slate-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {decomposicoes.lucro.taxasGateways > 0 ? `-${formMoeda(decomposicoes.lucro.taxasGateways)}` : formMoeda(0)}
                        </div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">
                          {decomposicoes.lucro.taxasGateways > 0 ? `${decomposicoes.lucro.percentualTaxas}% do faturamento` : 'Isento / Não aplicável'}
                        </div>
                      </div>
                    </div>

                    {/* Custos Operacionais / Despesas */}
                    <div className="p-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold flex items-center justify-center text-[11px]">-</span>
                        <div>
                          <span className="text-black dark:text-slate-300 font-sans font-bold">Despesas Fixas & Operacionais</span>
                          {decomposicoes.lucro.custosOperacionais === 0 && (
                            <span className="block text-[10px] text-black dark:text-slate-400 font-sans font-medium">Nenhum lançamento de despesa no período</span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className={`font-bold ${decomposicoes.lucro.custosOperacionais === 0 ? 'text-black dark:text-slate-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {decomposicoes.lucro.custosOperacionais > 0 ? `-${formMoeda(decomposicoes.lucro.custosOperacionais)}` : formMoeda(0)}
                        </div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">
                          {decomposicoes.lucro.custosOperacionais > 0 ? `${decomposicoes.lucro.percentualDespesas}% do faturamento` : '0 lançamentos no caixa'}
                        </div>
                      </div>
                    </div>

                    {/* Resultado Final */}
                    <div className="p-4 bg-emerald-50/70 dark:bg-emerald-950/20 flex items-center justify-between border-t border-emerald-200/60 dark:border-emerald-500/20">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded bg-emerald-500 text-white dark:text-slate-950 font-black flex items-center justify-center text-[11px]">=</span>
                        <span className="text-black dark:text-white font-sans font-bold text-sm">Lucro Líquido Real</span>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-emerald-600 dark:text-emerald-400 text-base">{formMoeda(decomposicoes.lucro.lucroLiquidoReal)}</div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400/90 font-bold">Margem Líquida: {decomposicoes.lucro.margemLiquidaPercentual}%</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 4. GAVETA: TICKET MÉDIO */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'ticket' && (
              <div className="space-y-6">
                {/* 3 Métricas Principais de Dispersão */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-black dark:text-slate-300 uppercase font-bold">Menor Venda</span>
                    <div className="text-base font-black text-black dark:text-white font-mono mt-1">{formMoeda(decomposicoes.ticket.menorVenda)}</div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase font-bold">Ticket Médio</span>
                    <div className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">{formMoeda(decomposicoes.ticket.ticketMedio)}</div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-black dark:text-slate-300 uppercase font-bold">Maior Venda</span>
                    <div className="text-base font-black text-black dark:text-white font-mono mt-1">{formMoeda(decomposicoes.ticket.maiorVenda)}</div>
                  </div>
                </div>

                {/* Correlação com Quantidade de Itens por Cesta */}
                <div className={`p-4 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs flex items-center justify-between`}>
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-black dark:text-slate-300">Itens por Cesta de Compras</span>
                    <p className="text-[11px] text-black dark:text-slate-400 font-medium">
                      Total de {decomposicoes.ticket.quantidadeItensTotal} unidades vendidas em {metricasEfetivas.pedidos} pedidos
                    </p>
                  </div>
                  <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                    {decomposicoes.ticket.mediaItensPorPedido} un/cesta
                  </div>
                </div>

                {/* Gráfico de Dispersão por Faixa de Compra */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider">
                    Dispersão de Vendas por Faixa de Valor
                  </h3>
                  <div className="space-y-2.5">
                    {decomposicoes.ticket.dispersaoCompras.map((faixa) => (
                      <div key={faixa.faixa} className={`p-3 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} space-y-1.5 shadow-xs`}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-black dark:text-slate-300 font-medium">{faixa.faixa}</span>
                          <span className="font-mono font-bold text-black dark:text-white">
                            {faixa.quantidade} vendas ({faixa.percentual}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                            style={{ width: `${faixa.percentual}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* GAVETA: DESPESAS OPERACIONAIS */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'despesas' && decomposicoes.despesas && (
              <div className="space-y-6">
                {/* Cards de Resumo Orçamentário */}
                <div className="grid grid-cols-2 gap-3">
                  <div className={`px-2.5 py-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[11px] font-bold text-black dark:text-slate-300 uppercase tracking-wider leading-tight">Despesas Realizadas</span>
                    <div className="text-base sm:text-xl font-bold text-black dark:text-white whitespace-nowrap tabular-nums">
                      {formMoeda(decomposicoes.despesas.totalDespesas)}
                    </div>
                    <span className={`text-[11px] font-semibold whitespace-nowrap tabular-nums ${
                      decomposicoes.despesas.percentualConsumido <= 80
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : decomposicoes.despesas.percentualConsumido <= 100
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}>
                      {decomposicoes.despesas.percentualConsumido}% do orçamento
                    </span>
                  </div>

                  <div className={`px-2.5 py-3.5 sm:p-4 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[11px] font-bold text-black dark:text-slate-300 uppercase tracking-wider leading-tight">Teto Orçamentário</span>
                    <div className="text-base sm:text-xl font-bold text-black dark:text-white whitespace-nowrap tabular-nums">
                      {formMoeda(decomposicoes.despesas.tetoOrcamentario)}
                    </div>
                    <span className="text-[11px] text-black dark:text-slate-400 font-medium">
                      Saldo restante: <strong className="text-black dark:text-slate-200 whitespace-nowrap tabular-nums">{formMoeda(decomposicoes.despesas.saldoRestante)}</strong>
                    </span>
                  </div>
                </div>

                {/* Decomposição por Categorias de Centro de Custo */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Centro de Custos por Categoria</span>
                  </h3>
                  <div className={`space-y-2.5 bg-white dark:bg-[#000000] p-3.5 rounded-xl ${cardBorderClass} shadow-xs`}>
                    {Object.keys(decomposicoes.despesas.porCategoria).length === 0 ? (
                      <p className="text-xs text-black dark:text-slate-400 py-2 text-center">Nenhuma despesa ou saída registrada no período.</p>
                    ) : (
                      Object.entries(decomposicoes.despesas.porCategoria).map(([cat, d]) => (
                        <div key={cat} className="space-y-1.5">
                          {/* Desktop (preservado) */}
                          <div className="hidden md:flex justify-between text-xs font-medium">
                            <span className="text-black dark:text-slate-300">{cat} ({d.quantidade} lançamentos)</span>
                            <span className="text-black dark:text-white font-mono font-bold">{formMoeda(d.total)} ({d.percentual}%)</span>
                          </div>

                          {/* Mobile: 2 áreas fixas sem quebra de contagem */}
                          <div className="flex md:hidden justify-between items-start gap-3 text-xs">
                            <div className="flex-1 min-w-0">
                              <span className="block font-semibold text-slate-900 dark:text-slate-200 line-clamp-2 leading-snug">
                                {cat}
                              </span>
                              <span className="block text-[11px] text-slate-600 dark:text-slate-400 font-medium mt-0.5">
                                {d.quantidade} {d.quantidade === 1 ? 'lançamento' : 'lançamentos'}
                              </span>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="block text-slate-900 dark:text-white font-mono font-bold whitespace-nowrap leading-snug">
                                {formMoeda(d.total)}
                              </span>
                              <span className="block text-[11px] text-slate-600 dark:text-slate-400 font-mono font-semibold mt-0.5">
                                ({d.percentual}%)
                              </span>
                            </div>
                          </div>

                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-900 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, d.percentual)}%` }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Últimas Saídas / Despesas Lançadas */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Saídas e Despesas do Período ({despesasRecentesFiltradas.length})</span>
                  </h3>
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {despesasRecentesFiltradas.length === 0 ? (
                      <p className="text-xs text-black dark:text-slate-400 py-4 text-center">Nenhum lançamento no período.</p>
                    ) : (
                      despesasRecentesFiltradas.map((item) => {
                        const { titulo, detalheSecundario } = separarTituloEDetalheDespesa(item.descricao, item.categoria);
                        const dataDespesaFmt = formatarDataLocal(item.data);
                        return (
                          <div
                            key={item.id}
                            className={`p-3 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} hover:border-slate-400 dark:hover:border-slate-300 transition shadow-xs`}
                          >
                            {/* Desktop (sem a tag FINANCEIRO) */}
                            <div className="hidden md:flex items-center justify-between text-xs">
                              <div className="space-y-0.5 min-w-0 pr-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-black dark:text-white truncate">{item.descricao}</span>
                                  {item.origem === 'caixa' && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-900 text-black dark:text-slate-300 border border-slate-200 dark:border-slate-800 shrink-0">
                                      Frente de Caixa
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-black dark:text-slate-400 font-medium flex items-center gap-2">
                                  <span>{dataDespesaFmt}</span>
                                  <span>• {item.categoria}</span>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm">
                                  - {formMoeda(item.valor)}
                                </span>
                              </div>
                            </div>

                            {/* Mobile (largura total sem tag FINANCEIRO) */}
                            <div className="flex md:hidden flex-col gap-1 text-xs">
                              <div className="flex justify-between items-start gap-2">
                                <span className="font-semibold text-slate-900 dark:text-white leading-snug flex-1 min-w-0">
                                  {titulo}
                                </span>
                                <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm whitespace-nowrap shrink-0">
                                  - {formMoeda(item.valor)}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-700 dark:text-slate-400 font-medium line-clamp-2 leading-snug">
                                {dataDespesaFmt}
                                {detalheSecundario ? ` • ${detalheSecundario}` : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 5. GAVETA: INADIMPLÊNCIA FIADO */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'inadimplencia' && (
              <div className="space-y-6">
                {/* Resumo de Inadimplência */}
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                  <div className={`px-1.5 py-3 sm:p-3 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[10px] text-rose-600 dark:text-rose-400 uppercase font-bold leading-tight">Total em Atraso</span>
                    <div className="text-[13px] sm:text-lg font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap tabular-nums">
                      {formMoeda(decomposicoes.inadimplencia.totalInadimplente)}
                    </div>
                  </div>
                  <div className={`px-1.5 py-3 sm:p-3 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[10px] text-black dark:text-slate-300 uppercase font-bold leading-tight">Total a Receber</span>
                    <div className="text-[13px] sm:text-lg font-bold text-black dark:text-white whitespace-nowrap tabular-nums">
                      {formMoeda(decomposicoes.inadimplencia.totalReceber)}
                    </div>
                  </div>
                  <div className={`px-1.5 py-3 sm:p-3 rounded-xl text-center flex flex-col items-center justify-start bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs gap-1.5`}>
                    <span className="min-h-[2rem] flex items-start justify-center text-[10px] text-amber-600 dark:text-amber-400 uppercase font-bold leading-tight">Taxa Inadimplência</span>
                    <div className="text-[13px] sm:text-lg font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap tabular-nums">
                      {decomposicoes.inadimplencia.taxaInadimplencia}%
                    </div>
                  </div>
                </div>

                {/* Caso 0.0%: Status de Conformidade Total */}
                {itensAtrasadosFiltrados.length === 0 || decomposicoes.inadimplencia.taxaInadimplencia === 0 ? (
                  <div className="p-5 rounded-2xl bg-white dark:bg-[#000000] border border-emerald-300 dark:border-emerald-500/50 text-center space-y-2 shadow-xs">
                    <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <h4 className="text-sm font-bold text-black dark:text-white">Nenhum título em aberto ou vencido no período</h4>
                    <p className="text-xs text-black dark:text-slate-400 font-medium max-w-md mx-auto">
                      Excelente! A sua {payload.usaCaderneta ? 'carteira da caderneta' : 'carteira de clientes'} está 100% conciliada e em conformidade de crédito.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider">
                      Títulos & Parcelas em Atraso ({itensAtrasadosFiltrados.length})
                    </h3>

                    <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                      {itensAtrasadosFiltrados.map((it) => (
                        <div
                          key={it.pedidoId}
                          className={`p-3.5 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} hover:border-slate-400 dark:hover:border-slate-300 transition shadow-xs`}
                        >
                          {/* Desktop (botão WhatsApp verde padrão oficial) */}
                          <div className="hidden md:flex items-center justify-between gap-3">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-black dark:text-white text-xs truncate">{it.clienteNome}</span>
                                <span className="text-[10px] font-mono text-black dark:text-slate-400 font-bold">#{it.numeroPedido}</span>
                              </div>
                              <div className="text-[11px] text-black dark:text-slate-400 font-medium flex items-center gap-2">
                                <span>Contato: <strong className="text-black dark:text-slate-300">{it.clienteContatoSeguro}</strong></span>
                                <span>•</span>
                                <span className="text-rose-600 dark:text-rose-400 font-bold">{it.diasAtraso} dias de atraso</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right">
                                <div className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm">{formMoeda(it.valorDevido)}</div>
                                <div className="text-[10px] text-black dark:text-slate-400 font-medium">
                                  Venc: {formatarDataLocal(it.dataVencimento)}
                                </div>
                              </div>

                              {it.clienteTelefoneBruto && (
                                <button
                                  type="button"
                                  onClick={() => abrirWhatsAppCobranca(it)}
                                  className="p-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white border border-[#1ebe5d] transition cursor-pointer shadow-xs"
                                  title="Enviar lembrete amigável no WhatsApp"
                                >
                                  <WhatsAppIcon className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Mobile: 2 linhas estruturadas + botão oficial WhatsApp */}
                          <div className="flex md:hidden flex-col gap-2">
                            {/* Linha Superior: Nome #pedido | dias de atraso | Valor */}
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                <span className="font-bold text-slate-900 dark:text-white text-xs truncate">
                                  {it.clienteNome}
                                </span>
                                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400 font-bold shrink-0">
                                  #{it.numeroPedido}
                                </span>
                              </div>

                              <span className="text-[11px] text-rose-600 dark:text-rose-400 font-bold whitespace-nowrap shrink-0">
                                {it.diasAtraso} {it.diasAtraso === 1 ? 'dia' : 'dias'} de atraso
                              </span>

                              <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm whitespace-nowrap shrink-0">
                                {formMoeda(it.valorDevido)}
                              </span>
                            </div>

                            {/* Linha Inferior: Contato | Vencimento + Botão WhatsApp */}
                            <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                              <div className="min-w-0 text-[11px] text-slate-700 dark:text-slate-400 font-medium leading-snug">
                                <span>Contato: </span>
                                <strong className="text-slate-900 dark:text-slate-200 break-words">
                                  {it.clienteContatoSeguro}
                                </strong>
                              </div>

                              <div className="shrink-0 flex flex-col items-end gap-1.5">
                                <span className="text-[11px] text-slate-600 dark:text-slate-400 font-medium whitespace-nowrap">
                                  Venc: {formatarDataLocal(it.dataVencimento)}
                                </span>

                                {it.clienteTelefoneBruto && (
                                  <button
                                    type="button"
                                    onClick={() => abrirWhatsAppCobranca(it)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold text-xs shadow-xs transition cursor-pointer"
                                    title="Enviar lembrete amigável no WhatsApp"
                                  >
                                    <WhatsAppIcon className="w-3.5 h-3.5" />
                                    <span>WhatsApp</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 6. GAVETA: SAÚDE DO ESTOQUE (HÍBRIDA FASE 1 / FASE 2) */}
            {/* ------------------------------------------------------------- */}
            {tipoMetrica === 'saude_estoque' && (
              <div className="space-y-6">
                {/* Métricas do Estoque */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-rose-600 dark:text-rose-400 uppercase font-bold">Itens em Risco</span>
                    <div className="text-lg font-black text-rose-600 dark:text-rose-400 font-mono mt-1">
                      {decomposicoes.saudeEstoque.totalItensEmRisco}
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-black dark:text-slate-300 uppercase font-bold">Monitorados</span>
                    <div className="text-lg font-black text-black dark:text-white font-mono mt-1">
                      {decomposicoes.saudeEstoque.totalItensMonitorados}
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl text-center flex flex-col items-center justify-center bg-white dark:bg-[#000000] ${cardBorderClass} shadow-xs`}>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 uppercase font-bold">Índice Ruptura</span>
                    <div className="text-lg font-black font-mono mt-1 text-amber-600 dark:text-amber-400">
                      {decomposicoes.saudeEstoque.indiceRuptura}%
                    </div>
                  </div>
                </div>

                {/* Se Fase 2: Exibe Distribuição Gráfica da Curva ABC */}
                {decomposicoes.saudeEstoque.fase === 'fase2' && decomposicoes.saudeEstoque.curvaAbc && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider">
                      Distribuição do Catálogo (Curva ABC)
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5">
                      {/* Classe A */}
                      <div className="p-3 rounded-xl bg-white dark:bg-[#000000] border border-emerald-300 dark:border-emerald-500/50 space-y-1 shadow-xs">
                        <div className="flex items-center justify-between text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          <span>Classe A</span>
                          <span>80% da receita</span>
                        </div>
                        <div className="text-base font-black text-black dark:text-white font-mono">
                          {decomposicoes.saudeEstoque.curvaAbc.classeA.qtdProdutos} itens
                        </div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">
                          {formMoeda(decomposicoes.saudeEstoque.curvaAbc.classeA.receitaTotal)}
                        </div>
                      </div>

                      {/* Classe B */}
                      <div className="p-3 rounded-xl bg-white dark:bg-[#000000] border border-cyan-300 dark:border-cyan-500/50 space-y-1 shadow-xs">
                        <div className="flex items-center justify-between text-xs font-bold text-cyan-600 dark:text-cyan-400">
                          <span>Classe B</span>
                          <span>15% da receita</span>
                        </div>
                        <div className="text-base font-black text-black dark:text-white font-mono">
                          {decomposicoes.saudeEstoque.curvaAbc.classeB.qtdProdutos} itens
                        </div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">
                          {formMoeda(decomposicoes.saudeEstoque.curvaAbc.classeB.receitaTotal)}
                        </div>
                      </div>

                      {/* Classe C */}
                      <div className={`p-3 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} space-y-1 shadow-xs`}>
                        <div className="flex items-center justify-between text-xs font-bold text-black dark:text-slate-400">
                          <span>Classe C</span>
                          <span>5% da receita</span>
                        </div>
                        <div className="text-base font-black text-black dark:text-white font-mono">
                          {decomposicoes.saudeEstoque.curvaAbc.classeC.qtdProdutos} itens
                        </div>
                        <div className="text-[10px] text-black dark:text-slate-400 font-medium">
                          {formMoeda(decomposicoes.saudeEstoque.curvaAbc.classeC.receitaTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Lista de Produtos em Risco / Ruptura com Ação de Reposição */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-black dark:text-slate-300 uppercase tracking-wider">
                      {decomposicoes.saudeEstoque.fase === 'fase2'
                        ? 'Produtos Classe A em Risco de Ruptura'
                        : 'Produtos Abaixo do Estoque Mínimo ou Zerados'} ({produtosEmRiscoFiltrados.length})
                    </h3>
                  </div>

                  {produtosEmRiscoFiltrados.length === 0 ? (
                    <div className="p-5 rounded-2xl bg-white dark:bg-[#000000] border border-emerald-300 dark:border-emerald-500/50 text-center space-y-1 shadow-xs">
                      <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
                      <h4 className="text-sm font-bold text-black dark:text-white">Nenhum produto em risco de desabastecimento!</h4>
                      <p className="text-xs text-black dark:text-slate-400">
                        {decomposicoes.saudeEstoque.totalItensMonitorados === 0
                          ? 'Esta unidade opera exclusivamente com serviços ou não possui mercadorias físicas monitoradas.'
                          : decomposicoes.saudeEstoque.fase === 'fase2'
                          ? 'Todos os produtos da Classe A estão com estoque seguro acima do mínimo.'
                          : 'Todos os produtos ativos estão com níveis saudáveis de estoque.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                      {produtosEmRiscoFiltrados.map((prod) => (
                        <div
                          key={prod.id}
                          className={`p-3.5 rounded-xl bg-white dark:bg-[#000000] ${cardBorderClass} hover:border-slate-400 dark:hover:border-slate-300 transition shadow-xs`}
                        >
                          {/* Desktop (sem badge Classe A/B/C) */}
                          <div className="hidden md:flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {prod.fotoUrl ? (
                                <img
                                  src={prod.fotoUrl}
                                  alt={prod.nome}
                                  className="w-10 h-10 rounded-lg object-cover bg-slate-100 dark:bg-slate-900 shrink-0 border border-slate-200 dark:border-slate-800"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center p-0.5 text-slate-400 dark:text-slate-500 shrink-0 border border-slate-200 dark:border-slate-700 select-none">
                                  <span className="text-[9px] font-medium text-center leading-tight select-none">Sem foto</span>
                                </div>
                              )}

                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-black dark:text-white text-xs truncate">{prod.nome}</span>
                                </div>
                                <div className="text-[11px] text-black dark:text-slate-400 font-medium flex items-center gap-2">
                                  <span>Estoque Atual: <strong className={prod.estoqueAtual <= 0 ? 'text-rose-600 dark:text-rose-400 font-mono' : 'text-amber-600 dark:text-amber-400 font-mono'}>{prod.estoqueAtual} un</strong></span>
                                  <span>• Mínimo: {prod.estoqueMinimo} un</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                                  prod.status === 'zerado'
                                    ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30'
                                    : 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30'
                                }`}
                              >
                                {prod.status === 'zerado' ? 'Zerado' : 'Baixo'}
                              </span>

                              {onAbrirEntradaEstoque && (
                                <button
                                  type="button"
                                  onClick={() => onAbrirEntradaEstoque(prod)}
                                  className={`px-2.5 py-1 rounded-xl ${secondaryButtonClass} text-xs flex items-center gap-1 transition cursor-pointer shadow-xs`}
                                  title="Repor Estoque deste produto"
                                >
                                  <span>+ Repor</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Mobile: Parte superior foto + nome completo (até 2 linhas); Parte inferior estoque + status + repor */}
                          <div className="flex md:hidden flex-col">
                            <div className="flex items-start gap-3">
                              {prod.fotoUrl ? (
                                <img
                                  src={prod.fotoUrl}
                                  alt={prod.nome}
                                  className="w-11 h-11 rounded-lg object-cover bg-slate-100 dark:bg-slate-900 shrink-0 border border-slate-200 dark:border-slate-800"
                                />
                              ) : (
                                <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center p-0.5 text-slate-400 dark:text-slate-500 shrink-0 border border-slate-200 dark:border-slate-700 select-none">
                                  <span className="text-[9px] font-medium text-center leading-tight select-none">Sem foto</span>
                                </div>
                              )}
                              <span className="font-bold text-slate-900 dark:text-white text-xs leading-snug line-clamp-2 flex-1 min-w-0">
                                {prod.nome}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                              <div className="text-[11px] text-slate-700 dark:text-slate-400 font-medium min-w-0">
                                <span>Estoque Atual: </span>
                                <strong className={prod.estoqueAtual <= 0 ? 'text-rose-600 dark:text-rose-400 font-mono font-bold' : 'text-amber-600 dark:text-amber-400 font-mono font-bold'}>
                                  {prod.estoqueAtual} un
                                </strong>
                                {prod.estoqueMinimo > 0 && (
                                  <span className="text-slate-500 dark:text-slate-400"> • Mín: {prod.estoqueMinimo} un</span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                                    prod.estoqueAtual <= 0
                                      ? 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30'
                                      : 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30'
                                  }`}
                                >
                                  {prod.estoqueAtual <= 0 ? 'ZERADO' : 'BAIXO'}
                                </span>

                                {onAbrirEntradaEstoque && (
                                  <button
                                    type="button"
                                    onClick={() => onAbrirEntradaEstoque(prod)}
                                    className={`px-2.5 py-1 rounded-xl ${secondaryButtonClass} text-xs flex items-center gap-1 transition cursor-pointer shadow-xs`}
                                    title="Repor Estoque deste produto"
                                  >
                                    <span>+ Repor</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
              </>
            )}

          </div>

          {/* ================================================================= */}
          {/* RODAPÉ DO DRAWER */}
          {/* ================================================================= */}
          <div className={`hidden md:flex p-4 border-t border-slate-300 dark:border-slate-800 ${drawerHeaderFooterBgClass} backdrop-blur-md items-center justify-between text-xs text-black dark:text-slate-400 font-medium`}>
            <span>Pressione <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-800 text-black dark:text-slate-300 font-mono text-[10px]">Esc</kbd> para fechar</span>
            <button
              type="button"
              onClick={onClose}
              className={footerCloseButtonClass}
            >
              Fechar
            </button>
          </div>

        </div>
      </div>
    </div>
  );
};
