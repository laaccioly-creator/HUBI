import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronDown,
  Clock,
  DollarSign,
  User,
  Share2,
  Receipt,
  X,
  Check,
  CheckCircle2,
  XCircle,
  Calendar,
  CreditCard,
  Wallet,
  Coins,
  Copy,
  Printer,
  Mail,
  ArrowLeft,
  Package,
  MessageCircle,
  Truck,
  Tag,
  AlertTriangle
} from 'lucide-react';
import { Pedido, Cliente, UsuarioLoja } from '../types';
import { PrintService, formatarDataRecibo, obterDadosPagamentoRecibo } from '../services/printService';
import { extrairObservacaoLimpa } from '../utils/formatters';
import {
  formatarDataLocal,
  formatarDataHoraLocal,
  formatarHoraLocal,
  obterDataLocalYYYYMMDD,
  obterInicioDiaISO,
  obterFimDiaISO
} from '../utils/dateTime';
import { obterDataOperacao } from '../utils/dataOperacao';
import {
  obterDataRecebimentoPedidoISO,
  obterDataRecebimentoPedidoDate,
  pedidoCriadoEmDiaDiferenteDoPagamento
} from '../utils/regimeCaixa';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { MelhorEnvioService } from '../services/melhorEnvioService';
import { logger } from '../services/loggerService';
import { supabase } from '../lib/supabase';
import { MobileHeader } from './layout/MobileHeader';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { ReciboPedidoModal } from './pedidos/ReciboPedidoModal';
import { ModalRastreioPedido } from './shipping/ModalRastreioPedido';
import { ModalImprimirEtiqueta } from './shipping/ModalImprimirEtiqueta';

interface VendasHistoricoMobileProps {
  vendas: Pedido[];
  clientes: Cliente[];
  usuarios: UsuarioLoja[];
  carregando: boolean;
  onVerItens: (pedido: Pedido) => void;
  onVerRecibo: (pedido: Pedido) => void;
  onCancelarVenda: (pedido: Pedido) => void;
  filtroTurnoAtivo?: boolean;
  onLimparFiltroTurno?: () => void;
}

function extrairPedidoEntrega(ped: Pedido): any {
  const rawPe = (ped as any)?.pedido_entrega ?? (ped as any)?.pedido_entregas;
  return Array.isArray(rawPe) ? rawPe[0] ?? null : rawPe ?? null;
}

function verificarTemEnvioViaFrete(ped: Pedido): boolean {
  const pe = extrairPedidoEntrega(ped);
  const p = ped as any;

  const tipoAtendimento = String(pe?.tipo_atendimento || '').trim().toLowerCase();
  const provedor = String(pe?.provedor || '').trim().toLowerCase();

  // Retirada na loja não utiliza envio via frete
  if (tipoAtendimento === 'retirada' || provedor === 'retirada_loja') {
    return false;
  }

  const codigoRastreio = String(pe?.codigo_rastreio || p?.codigo_rastreio || '').trim();
  const linkRastreio = String(pe?.link_rastreio || p?.link_rastreio || '').trim();
  const linkEtiqueta = String(
    pe?.link_etiqueta || p?.link_etiqueta || pe?.etiqueta_url || p?.etiqueta_url || ''
  ).trim();
  const mlShipmentId = p?.ml_shipment_id;

  const temDadosLogistica = Boolean(
    codigoRastreio ||
    linkRastreio ||
    linkEtiqueta ||
    (mlShipmentId !== null && mlShipmentId !== undefined && String(mlShipmentId).trim() !== '')
  );

  const valorFrete = Number(pe?.valor_frete ?? p?.valor_frete ?? 0);
  const temFormaEntrega = Boolean(pe?.forma_entrega_id || p?.forma_entrega_id);

  // Pedido composto apenas por serviços sem entrega física não utiliza envio via frete
  const itens = Array.isArray(p?.itens)
    ? p.itens
    : Array.isArray(p?.itens_pedido)
    ? p.itens_pedido
    : [];
  const apenasServicos =
    itens.length > 0 &&
    itens.every(
      (it: any) => String(it?.tipo_item || it?.produto?.tipo_item || '').trim().toLowerCase() === 'servico'
    );

  if (apenasServicos && !temDadosLogistica && !(valorFrete > 0) && tipoAtendimento !== 'entrega') {
    return false;
  }

  if (tipoAtendimento === 'entrega' && provedor !== 'retirada_loja') {
    return true;
  }

  if (temDadosLogistica) {
    return true;
  }

  return temFormaEntrega || valorFrete > 0;
}

export const VendasHistoricoMobile: React.FC<VendasHistoricoMobileProps> = ({
  vendas,
  clientes,
  usuarios,
  carregando,
  onVerItens,
  onVerRecibo,
  onCancelarVenda,
  filtroTurnoAtivo,
  onLimparFiltroTurno
}) => {
  const navigate = useNavigate();
  const { loja, usuario } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const permissions = usePermissions();

  const { mostrarToast } = useFeedbackModal();
  const [busca, setBusca] = useState<string>('');
  const [drawerFiltrosAberto, setDrawerFiltrosAberto] = useState<boolean>(false);
  const [vendaDetalhes, setVendaDetalhes] = useState<Pedido | null>(null);
  const [modalReciboAberto, setModalReciboAberto] = useState<boolean>(false);
  const [modalRastreioAberto, setModalRastreioAberto] = useState<boolean>(false);
  const [modalEtiquetaAberto, setModalEtiquetaAberto] = useState<boolean>(false);
  const [modalConfirmarCancelamento, setModalConfirmarCancelamento] = useState<boolean>(false);
  const [gerandoEtiqueta, setGerandoEtiqueta] = useState<boolean>(false);

  useRegisterOverlay(Boolean(vendaDetalhes), () => setVendaDetalhes(null), 'venda-detalhes-mobile');
  useRegisterOverlay(modalConfirmarCancelamento, () => setModalConfirmarCancelamento(false), 'modal-cancelar-venda-mobile', 'modal');
  useRegisterOverlay(drawerFiltrosAberto, () => setDrawerFiltrosAberto(false), 'drawer-filtros-vendas-mobile', 'drawer');

  // Filtros
  const [periodoFiltro, setPeriodoFiltro] = useState<string>('todos');
  const [dataInicio, setDataInicio] = useState<string>('');
  const [dataFim, setDataFim] = useState<string>('');
  const [vendedorFiltroId, setVendedorFiltroId] = useState<string>('todos');
  const [meiosPagamentoFiltro, setMeiosPagamentoFiltro] = useState<string[]>([]);

  // Mapas de lookup
  const mapaClientes = useMemo(() => {
    const map = new Map<string, Cliente>();
    clientes.forEach((c) => map.set(c.id, c));
    return map;
  }, [clientes]);

  const mapaUsuarios = useMemo(() => {
    const map = new Map<string, string>();
    usuarios.forEach((u) => map.set(u.id, u.nome_completo));
    return map;
  }, [usuarios]);

  // Filtragem de vendas
  const vendasFiltradas = useMemo(() => {
    return vendas.filter((venda) => {
      // Regra de permissão
      if (!permissions.podeVerTransacoesOutros && usuario && venda.vendedor_id && venda.vendedor_id !== usuario.id) {
        return false;
      }

      // Busca por cliente ou produto
      if (busca.trim()) {
        const termo = busca.toLowerCase();
        const nomeCli = venda.cliente?.nome?.toLowerCase() || '';
        const numPed = String(venda.numero_pedido || '').toLowerCase();
        const temItem = (venda.itens || venda.itens_pedido || []).some((it) =>
          it.nome_produto?.toLowerCase().includes(termo)
        );
        if (!nomeCli.includes(termo) && !numPed.includes(termo) && !temItem) {
          return false;
        }
      }

      // Filtro de vendedor
      if (vendedorFiltroId !== 'todos') {
        if (vendedorFiltroId === 'catalogo') {
          if (venda.origem !== 'catalogo_online') return false;
        } else {
          if (venda.vendedor_id !== vendedorFiltroId) return false;
        }
      }

      // Filtro de meio de pagamento
      if (meiosPagamentoFiltro.length > 0) {
        const tipos = (venda.pagamentos || []).map((p: any) => p.forma_pagamento?.tipo?.toLowerCase());
        const match = meiosPagamentoFiltro.some((m) => tipos.includes(m.toLowerCase()));
        if (!match) return false;
      }

      // Filtro por Data (Regime de Caixa Real pela data do pagamento/recebimento)
      if (periodoFiltro !== 'todos') {
        const dtVenda = obterDataRecebimentoPedidoDate(venda);
        const hoje = obterDataOperacao();
        hoje.setHours(0, 0, 0, 0);

        if (periodoFiltro === 'hoje') {
          if (dtVenda < hoje) return false;
        } else if (periodoFiltro === 'ontem') {
          const ontem = new Date(hoje);
          ontem.setDate(ontem.getDate() - 1);
          if (dtVenda < ontem || dtVenda >= hoje) return false;
        } else if (periodoFiltro === '30dias') {
          const limite = obterDataOperacao();
          limite.setDate(limite.getDate() - 30);
          if (dtVenda < limite) return false;
        } else if (periodoFiltro === 'custom') {
          const rawData = obterDataRecebimentoPedidoISO(venda);
          if (dataInicio && rawData && new Date(rawData) < new Date(obterInicioDiaISO(dataInicio))) return false;
          if (dataFim && rawData && new Date(rawData) > new Date(obterFimDiaISO(dataFim))) return false;
        }
      }

      return true;
    }).sort((a, b) => obterDataRecebimentoPedidoDate(b).getTime() - obterDataRecebimentoPedidoDate(a).getTime());
  }, [vendas, busca, vendedorFiltroId, meiosPagamentoFiltro, periodoFiltro, dataInicio, dataFim, permissions.podeVerTransacoesOutros, usuario]);

  // Agrupamento por Data de Recebimento
  const gruposPorData = useMemo(() => {
    const grupos: { [key: string]: { label: string; vendas: Pedido[]; totalValor: number } } = {};
    const hoje = obterDataOperacao();
    const ontem = obterDataOperacao();
    ontem.setDate(ontem.getDate() - 1);
    const hojeYmd = obterDataLocalYYYYMMDD(hoje);
    const ontemYmd = obterDataLocalYYYYMMDD(ontem);

    vendasFiltradas.forEach((v) => {
      const d = obterDataRecebimentoPedidoDate(v);
      const ymd = obterDataLocalYYYYMMDD(d);
      let label = formatarDataLocal(d);

      if (ymd === hojeYmd) {
        label = 'Hoje';
      } else if (ymd === ontemYmd) {
        label = 'Ontem';
      }

      if (!grupos[label]) {
        grupos[label] = { label, vendas: [], totalValor: 0 };
      }
      grupos[label].vendas.push(v);
      if (v.status !== 'cancelado') {
        grupos[label].totalValor += Number(v.valor_total || 0);
      }
    });

    return Object.values(grupos);
  }, [vendasFiltradas]);

  const totalGeral = useMemo(() => {
    return vendasFiltradas
      .filter((v) => v.status !== 'cancelado')
      .reduce((acc, v) => acc + Number(v.valor_total || 0), 0);
  }, [vendasFiltradas]);

  const obterIconePagamento = (p: Pedido) => {
    const pagInfo = obterDadosPagamentoRecibo(p);
    if (!pagInfo.foiPago) return <Clock className="w-3.5 h-3.5 text-amber-500" />;
    const tipo = (p.pagamentos?.[0] as any)?.forma_pagamento?.tipo?.toLowerCase() || '';
    if (tipo === 'dinheiro') return <Coins className="w-3.5 h-3.5 text-emerald-600" />;
    if (tipo === 'pix') return <Wallet className="w-3.5 h-3.5 text-teal-600" />;
    return <CreditCard className="w-3.5 h-3.5 text-sky-600" />;
  };

  const handleRastrearEnvio = (ped: Pedido) => {
    const rawPe = (ped as any)?.pedido_entrega || (ped as any)?.pedido_entregas;
    const pe = Array.isArray(rawPe) ? rawPe[0] : rawPe;

    const ehUber =
      pe?.provedor === 'uber' ||
      (ped as any)?.provedor_frete === 'uber' ||
      (pe?.nome_app || '').toLowerCase().includes('uber') ||
      ((ped as any)?.nome_app || '').toLowerCase().includes('uber') ||
      (pe?.link_rastreio && pe.link_rastreio.includes('uber.com')) ||
      (ped.link_rastreio && ped.link_rastreio.includes('uber.com')) ||
      (pe?.codigo_corrida && pe.codigo_corrida.startsWith('del_')) ||
      (ped.codigo_rastreio && ped.codigo_rastreio.startsWith('del_'));

    if (ehUber) {
      const linkRastreio = (pe?.link_rastreio || ped.link_rastreio || '').trim();
      if (linkRastreio && (linkRastreio.startsWith('http://') || linkRastreio.startsWith('https://'))) {
        window.open(linkRastreio, '_blank', 'noopener,noreferrer');
        return;
      }
      const deliveryId = pe?.codigo_corrida || pe?.codigo_rastreio || ped.codigo_rastreio || '';
      if (deliveryId) {
        window.open(`https://track.uber.com/v1/deliveries/${deliveryId}`, '_blank', 'noopener,noreferrer');
        return;
      }
      mostrarToast('Link de rastreio ao vivo da Uber não disponível para este pedido.', 'aviso');
      return;
    }

    setModalRastreioAberto(true);
  };

  const handleAbrirEtiqueta = async (ped: Pedido) => {
    if (!loja?.id) {
      mostrarToast('Loja não identificada.', 'erro');
      return;
    }
    const pe: any = (ped as any)?.pedido_entrega || (Array.isArray((ped as any)?.pedido_entregas) ? (ped as any)?.pedido_entregas[0] : null);
    const linkJaSalvo = String(pe?.link_etiqueta || (ped as any)?.link_etiqueta || pe?.etiqueta_url || (ped as any)?.etiqueta_url || '').trim();

    // Evita links do painel administrativo ou páginas de login do Melhor Envio
    const ehLinkLoginOuPainel = linkJaSalvo.includes('/painel') || linkJaSalvo.includes('/portal') || linkJaSalvo.includes('/login');
    const ehPdfOuPublico = (linkJaSalvo.endsWith('.pdf') || linkJaSalvo.includes('/print') || linkJaSalvo.includes('storage') || linkJaSalvo.includes('public')) && !ehLinkLoginOuPainel;

    if (linkJaSalvo && ehPdfOuPublico && !linkJaSalvo.includes('amazonaws.com') && !linkJaSalvo.includes('s3.') && (linkJaSalvo.startsWith('http://') || linkJaSalvo.startsWith('https://'))) {
      window.open(linkJaSalvo, '_blank', 'noopener,noreferrer');
      return;
    }

    const ordemId = pe?.servico_codigo || (ped as any)?.servico_codigo || (ped.codigo_rastreio?.startsWith('ORD-') ? ped.codigo_rastreio : undefined);

    setGerandoEtiqueta(true);
    mostrarToast('Buscando Etiqueta Oficial...', 'info');
    try {
      const url = await MelhorEnvioService.obterEtiquetaOficialPdf(ped.id, loja.id, ordemId, 'etiqueta');
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
        mostrarToast('Etiqueta oficial aberta!', 'sucesso');
        if (pe?.id) {
          supabase
            .from('pedido_entregas')
            .update({ link_etiqueta: url })
            .eq('pedido_id', ped.id)
            .then(({ error: errLink }) => {
              if (errLink) {
                logger.error('VendasHistoricoMobile', 'atualizar_link_etiqueta', errLink, {
                  loja_id: loja.id
                });
              }
            }, (errEx: unknown) => {
              logger.error('VendasHistoricoMobile', 'atualizar_link_etiqueta_excecao', errEx, {
                loja_id: loja.id
              });
            });
        }
      } else {
        mostrarToast('Etiqueta não disponível para esta venda.', 'aviso');
      }
    } catch (err: any) {
      if (linkJaSalvo && (linkJaSalvo.startsWith('http://') || linkJaSalvo.startsWith('https://'))) {
        window.open(linkJaSalvo, '_blank', 'noopener,noreferrer');
      } else {
        mostrarToast(err?.message || 'Etiqueta de envio não encontrada para esta venda.', 'aviso');
      }
    } finally {
      setGerandoEtiqueta(false);
    }
  };

  // Se houver uma venda selecionada para detalhes (Sheet de Detalhes no tema claro)
  if (vendaDetalhes) {
    const cli = vendaDetalhes.cliente_id ? mapaClientes.get(vendaDetalhes.cliente_id) : null;
    const nomeVendedor =
      vendaDetalhes.origem === 'catalogo_online'
        ? 'Catálogo Online'
        : vendaDetalhes.vendedor_id
        ? mapaUsuarios.get(vendaDetalhes.vendedor_id)
        : 'Operador';
    const cancelado = vendaDetalhes.status === 'cancelado';
    const itens = vendaDetalhes.itens || vendaDetalhes.itens_pedido || [];

    return (
      <div className={`fixed inset-0 z-50 flex flex-col justify-between animate-in slide-in-from-right duration-150 select-none ${
        isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'
      }`}>
        {/* Header */}
        <div className={`h-14 border-b px-4 flex items-center justify-between shrink-0 ${
          isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'
        }`}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVendaDetalhes(null)}
              className={`p-1 rounded-full transition ${isDark ? 'hover:bg-[#000000] text-white' : 'hover:bg-white text-black'}`}
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <div>
              <h2 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-black font-black'}`}>
                Venda #{vendaDetalhes.numero_pedido}
              </h2>
              <span className={`text-[10px] ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                Pago em {formatarDataHoraLocal(obterDataRecebimentoPedidoISO(vendaDetalhes))}
                {pedidoCriadoEmDiaDiferenteDoPagamento(vendaDetalhes).diferente
                  ? ` • Pedido: ${pedidoCriadoEmDiaDiferenteDoPagamento(vendaDetalhes).dataPedidoCurta}`
                  : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => PrintService.printReceipt(vendaDetalhes, loja)}
              className={`p-2 rounded-xl transition ${isDark ? 'text-white hover:bg-[#000000]' : 'text-black hover:bg-white'}`}
              title="Imprimir Recibo"
            >
              <Printer className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Conteúdo com Scroll */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Card de Valor Total */}
          <div className={`p-4 rounded-2xl space-y-2.5 shadow-xs ${
            isDark ? 'bg-[#000000] border border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
          }`}>
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black font-extrabold'}`}>Valor Total</span>
              <span className={`text-2xl font-black ${cancelado ? 'line-through text-rose-500' : (isDark ? 'text-white' : 'text-black')}`}>
                R$ {Number(vendaDetalhes.valor_total).toFixed(2)}
              </span>
            </div>

            <div className={`flex items-center justify-between text-xs pt-2.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <span className={isDark ? 'text-slate-300' : 'text-black font-semibold'}>Vendido por:</span>
              <span className={`font-bold ${isDark ? 'text-white' : 'text-black font-extrabold'}`}>{nomeVendedor}</span>
            </div>

            {cli && (
              <div className="flex items-center justify-between text-xs">
                <span className={isDark ? 'text-slate-300' : 'text-black font-semibold'}>Cliente:</span>
                <span className={`font-bold ${isDark ? 'text-white' : 'text-black font-extrabold'}`}>{cli.nome}</span>
              </div>
            )}

            {cancelado && (
              <div className={`p-3 rounded-2xl border flex items-start gap-2.5 mt-2 ${
                isDark ? 'bg-red-950/40 border-red-500/40' : 'bg-red-50 border-red-300'
              }`}>
                <XCircle className={`w-4 h-4 shrink-0 mt-0.5 ${isDark ? 'text-red-400' : 'text-red-600'}`} />
                <div className="text-xs">
                  <span className={`font-black block ${isDark ? 'text-red-200' : 'text-red-950'}`}>
                    Esta venda foi cancelada
                  </span>
                  {vendaDetalhes.motivo_cancelamento && (
                    <span className={`text-[11px] font-medium block mt-0.5 ${isDark ? 'text-red-300/90' : 'text-red-900'}`}>
                      Motivo: {vendaDetalhes.motivo_cancelamento}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Dados do Pagamento */}
          {(() => {
            const pagInfo = obterDadosPagamentoRecibo(vendaDetalhes);
            return (
              <>
                {pagInfo.ehFiado && Number(vendaDetalhes.saldo_devedor) > 0 && (
                  <div className={`p-3 rounded-2xl text-center space-y-0.5 shadow-xs ${
                    isDark ? 'bg-[#000000] border border-amber-500/40' : 'bg-white border-2 border-amber-400'
                  }`}>
                    <span className="text-[10px] font-bold text-amber-500 uppercase tracking-wider block">
                      Saldo a Pagar (Fiado)
                    </span>
                    <span className="text-base font-black text-amber-500">
                      R$ {Number(vendaDetalhes.saldo_devedor).toFixed(2)}
                    </span>
                  </div>
                )}

                <div className={`p-4 rounded-2xl text-xs space-y-2.5 shadow-xs ${
                  isDark ? 'bg-[#000000] border border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                }`}>
                  <div className={`flex justify-between items-center pb-2 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    <span className={`font-bold text-[10px] uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black font-extrabold'}`}>Status Pagamento</span>
                    <span className={`font-black text-[10px] px-2.5 py-0.5 rounded-full border ${
                      pagInfo.foiPago
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                    }`}>
                      {pagInfo.foiPago ? '✓ PAGO' : 'AGUARDANDO PAGAMENTO'}
                    </span>
                  </div>

                  {pagInfo.foiPago && pagInfo.pagamentosDetalhados.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      {pagInfo.pagamentosDetalhados.map((pag, idx) => (
                        <div key={idx} className="flex justify-between items-start text-xs">
                          <div>
                            <span className={`font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>{pag.forma}</span>
                            {pag.origemGateway && (
                              <span className="text-[10px] text-sky-400 block font-semibold">
                                Origem: {pag.origemGateway}
                              </span>
                            )}
                          </div>
                          <span className={`font-black ${isDark ? 'text-white' : 'text-black'}`}>R$ {pag.valor.toFixed(2)}</span>
                        </div>
                      ))}
                      <div className={`flex justify-between font-extrabold pt-2 border-t text-xs ${isDark ? 'border-slate-800 text-emerald-400' : 'border-slate-200 text-emerald-700'}`}>
                        <span className={isDark ? 'text-slate-300' : 'text-black font-bold'}>Valor Pago:</span>
                        <span>R$ {pagInfo.totalPago.toFixed(2)}</span>
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          })()}

          {/* Observações da Venda (se houver) */}
          {(() => {
            const obsLimpa = extrairObservacaoLimpa(vendaDetalhes.observacoes);
            if (!obsLimpa) return null;
            return (
              <div className={`p-3.5 rounded-2xl text-xs space-y-1 border ${
                isDark ? 'bg-[#000000] border-slate-700 text-slate-200' : 'bg-white border-2 border-amber-300 text-black'
              }`}>
                <span className={`font-bold uppercase tracking-wider text-[10px] block ${isDark ? 'text-amber-400' : 'text-amber-800'}`}>
                  Observação da Venda
                </span>
                <p className="whitespace-pre-wrap">{obsLimpa}</p>
              </div>
            );
          })()}

          {/* Lista de Produtos da Venda */}
          <div className="space-y-2">
            <h3 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-black font-black'}`}>
              Itens da Venda ({itens.length})
            </h3>
            <div className={`divide-y rounded-2xl overflow-hidden shadow-xs ${
              isDark ? 'bg-[#000000] border border-slate-700 divide-slate-800 text-white' : 'bg-white border-2 border-slate-300 divide-slate-200 text-black'
            }`}>
              {itens.map((it: any, idx: number) => (
                <div key={idx} className="p-3 flex items-center justify-between text-xs">
                  <div className="min-w-0 flex-1 pr-3">
                    <p className={`font-bold truncate ${isDark ? 'text-white' : 'text-black'}`}>{it.nome_produto}</p>
                    <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-black font-medium'}`}>
                      {it.quantidade}x R$ {Number(it.preco_venda_unitario).toFixed(2)}
                    </p>
                  </div>
                  <span className={`font-bold shrink-0 ${isDark ? 'text-white font-black' : 'text-black font-black'}`}>
                    R$ {(Number(it.quantidade) * Number(it.preco_venda_unitario)).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Ações Padronizadas da Venda (Mobile) */}
          {(() => {
            const temEnvioViaFrete = verificarTemEnvioViaFrete(vendaDetalhes);
            return (
              <div className="space-y-2 pt-2">
                <div className="grid grid-cols-2 gap-2">
                  {/* 1. WhatsApp */}
                  <button
                    type="button"
                    onClick={() => {
                      if (loja && vendaDetalhes) {
                        const msg = PrintService.generateWhatsAppMessage(vendaDetalhes, loja);
                        PrintService.openWhatsApp(vendaDetalhes.cliente?.whatsapp || '', msg);
                      }
                    }}
                    className="hubi-btn-cta h-11 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer active:scale-95"
                    title="Enviar recibo via WhatsApp"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>WhatsApp</span>
                  </button>

                  {/* 2. Recibo */}
                  <button
                    type="button"
                    onClick={() => setModalReciboAberto(true)}
                    className={`hubi-btn-neutral h-11 px-3 rounded-xl border font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer active:scale-95 ${
                      isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                        : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
                    }`}
                    title="Visualizar e imprimir recibo completo"
                  >
                    <Receipt className="w-4 h-4 shrink-0" />
                    <span>Recibo</span>
                  </button>

                  {/* 3. Rastrear (Contextual: Uber Direct ao vivo vs. Correios/Transportadora) */}
                  {temEnvioViaFrete && (
                    <button
                      type="button"
                      onClick={() => handleRastrearEnvio(vendaDetalhes)}
                      className={`hubi-btn-neutral h-11 px-3 rounded-xl border font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer active:scale-95 ${
                        isDark
                          ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                          : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
                      }`}
                      title="Rastrear envio da venda"
                    >
                      <Truck className="w-4 h-4 shrink-0" />
                      <span>Rastrear</span>
                    </button>
                  )}

                  {/* 4. Etiqueta (Aciona Modal Oficial de Etiqueta HUBI) */}
                  {temEnvioViaFrete && (
                    <button
                      type="button"
                      onClick={() => setModalEtiquetaAberto(true)}
                      className={`hubi-btn-neutral h-11 px-3 rounded-xl border font-semibold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer active:scale-95 ${
                        isDark
                          ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                          : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300'
                      }`}
                      title="Abrir ou imprimir etiqueta de envio"
                    >
                      <Tag className="w-4 h-4 shrink-0" />
                      <span>Etiqueta</span>
                    </button>
                  )}
                </div>

                {/* 5. Cancelar Venda (com modal de confirmação defensivo) */}
                {!cancelado && permissions.ehAdmin && (
                  <button
                    type="button"
                    onClick={() => setModalConfirmarCancelamento(true)}
                    className={`w-full mt-2 h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer active:scale-95 border ${
                      isDark ? 'bg-[#000000] border-rose-900/50 text-rose-400 hover:bg-rose-950/20' : 'bg-white border-2 border-rose-300 text-rose-700 hover:bg-rose-50'
                    }`}
                    title="Cancelar venda com estorno de estoque"
                  >
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Cancelar Venda</span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        {/* MODAL CANÔNICO DE RECIBO DA VENDA */}
        {modalReciboAberto && (
          <ReciboPedidoModal
            isOpen={modalReciboAberto}
            pedido={vendaDetalhes}
            loja={loja}
            onClose={() => setModalReciboAberto(false)}
          />
        )}

        {/* MODAL OFICIAL DE RASTREAMENTO */}
        {modalRastreioAberto && (
          <ModalRastreioPedido
            isOpen={modalRastreioAberto}
            pedido={vendaDetalhes}
            entrega={(vendaDetalhes as any)?.pedido_entrega || (Array.isArray((vendaDetalhes as any)?.pedido_entregas) ? (vendaDetalhes as any)?.pedido_entregas[0] : null)}
            loja={loja}
            onClose={() => setModalRastreioAberto(false)}
          />
        )}

        {/* MODAL OFICIAL DE IMPRESSÃO DE ETIQUETA */}
        {modalEtiquetaAberto && (
          <ModalImprimirEtiqueta
            isOpen={modalEtiquetaAberto}
            pedido={vendaDetalhes}
            loja={loja}
            entrega={(vendaDetalhes as any)?.pedido_entrega || (Array.isArray((vendaDetalhes as any)?.pedido_entregas) ? (vendaDetalhes as any)?.pedido_entregas[0] : null)}
            onClose={() => setModalEtiquetaAberto(false)}
          />
        )}

        {/* MODAL DE CONFIRMAÇÃO DEFENSIVO PARA CANCELAMENTO DA VENDA */}
        {modalConfirmarCancelamento && (
          <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
            <div className={`rounded-3xl p-5 w-full max-w-sm space-y-4 shadow-2xl animate-in zoom-in-95 border ${
              isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
            }`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-rose-500" />
                </div>
                <div>
                  <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-black font-black'}`}>Cancelar Venda #{vendaDetalhes.numero_pedido}</h3>
                  <span className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>Confirmação obrigatória</span>
                </div>
              </div>

              <div className={`p-3 rounded-2xl text-xs leading-relaxed font-medium border ${
                isDark ? 'bg-[#000000] border-rose-900/50 text-rose-300' : 'bg-white border-2 border-rose-300 text-rose-800'
              }`}>
                Tem certeza de que deseja cancelar esta venda? Esta ação não pode ser desfeita e os itens retornarão ao estoque.
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalConfirmarCancelamento(false)}
                  className={`flex-1 h-11 rounded-xl text-xs transition cursor-pointer border ${
                    isDark ? 'bg-[#000000] border-slate-700 text-white hover:bg-slate-900 font-bold' : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black font-semibold'
                  }`}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalConfirmarCancelamento(false);
                    const ped = vendaDetalhes;
                    setVendaDetalhes(null);
                    onCancelarVenda(ped);
                  }}
                  className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition cursor-pointer shadow-md active:scale-95"
                >
                  Sim, Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`h-full flex flex-col overflow-hidden select-none ${
      isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'
    }`}>
      {/* 1. Header Superior Mobile Unificado */}
      <MobileHeader
        titulo="Vendas"
        acoesDireita={
          <button
            type="button"
            onClick={() => setDrawerFiltrosAberto(true)}
            className={`p-2 rounded-xl border transition cursor-pointer ${
              periodoFiltro !== 'todos' || vendedorFiltroId !== 'todos' || meiosPagamentoFiltro.length > 0
                ? 'bg-emerald-600 text-white border-emerald-500 font-bold'
                : isDark
                ? 'bg-[#000000] text-white border-slate-700 hover:bg-slate-900 font-bold'
                : 'bg-white text-black border-2 border-slate-300 hover:bg-slate-50 font-bold'
            }`}
            title="Filtros"
          >
            <Filter className="w-4 h-4" />
          </button>
        }
      />

      {/* 2. Campo de Busca Integrado */}
      <div className={`p-3 shrink-0 border-b ${isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-100 border-slate-300'}`}>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar por cliente ou produto..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className={`w-full rounded-xl pl-9 pr-8 py-2 text-xs focus:outline-none focus:border-emerald-500 transition shadow-xs ${
              isDark
                ? 'bg-[#000000] border border-slate-700 text-white placeholder:text-slate-500'
                : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-500'
            }`}
          />
          {busca && (
            <button
              onClick={() => setBusca('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Indicador de Filtro: Turno Atual do Caixa */}
      {filtroTurnoAtivo && (
        <div className={`mx-3 mt-2 px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center justify-between shadow-xs shrink-0 ${
          isDark ? 'bg-[#000000] border-emerald-500/40 text-emerald-400' : 'bg-white border-2 border-emerald-500 text-emerald-800'
        }`}>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Filtrando: Vendas do Turno Atual</span>
          </div>
          {onLimparFiltroTurno && (
            <button
              type="button"
              onClick={onLimparFiltroTurno}
              className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                isDark ? 'bg-slate-900 hover:bg-slate-800 text-white border border-slate-700' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
              title="Exibir todas as vendas"
            >
              <span>Ver todas</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* 3. Lista Agrupada por Data */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {carregando ? (
          <div className={`text-center py-16 text-xs ${isDark ? 'text-slate-400' : 'text-black font-semibold'}`}>Carregando histórico de vendas...</div>
        ) : gruposPorData.length === 0 ? (
          <div className={`text-center py-16 text-xs ${isDark ? 'text-slate-400' : 'text-black font-semibold'}`}>Nenhuma venda encontrada.</div>
        ) : (
          gruposPorData.map((grupo) => (
            <div key={grupo.label} className="space-y-2">
              <div className="px-1 flex items-baseline justify-between">
                <h3 className={`font-bold text-xs ${isDark ? 'text-white' : 'text-black font-extrabold'}`}>{grupo.label}</h3>
                <span className={`text-[10px] font-medium ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                  {grupo.vendas.length} {grupo.vendas.length === 1 ? 'venda' : 'vendas'} • R$ {grupo.totalValor.toFixed(2)}
                </span>
              </div>

              <div className="space-y-1.5">
                {grupo.vendas.map((v) => {
                  const cli = v.cliente_id ? mapaClientes.get(v.cliente_id) : null;
                  const vendedor =
                    v.origem === 'catalogo_online'
                      ? 'Catálogo Online'
                      : v.vendedor_id
                      ? mapaUsuarios.get(v.vendedor_id)
                      : 'Operador';
                  const cancelado = v.status === 'cancelado';
                  const itens = v.itens || v.itens_pedido || [];

                  return (
                    <div
                      key={v.id}
                      onClick={() => setVendaDetalhes(v)}
                      className={`p-3 rounded-2xl transition cursor-pointer space-y-1.5 shadow-xs ${
                        isDark
                          ? 'bg-[#000000] border border-slate-700 hover:bg-slate-900 active:bg-slate-800'
                          : 'bg-white border-2 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {cancelado ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          ) : (
                            obterIconePagamento(v)
                          )}
                          <span className={`font-black ${cancelado ? 'line-through text-rose-500' : (isDark ? 'text-white' : 'text-black font-black')}`}>
                            R$ {Number(v.valor_total).toFixed(2)}
                          </span>
                          <span className={`text-[10px] font-normal ${isDark ? 'text-slate-300' : 'text-black font-medium'}`}>por {vendedor}</span>

                          {!cancelado && (() => {
                            const pagInfo = obterDadosPagamentoRecibo(v);
                            return (
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${
                                pagInfo.foiPago
                                  ? isDark
                                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                                    : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : isDark
                                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                                  : 'bg-amber-100 text-amber-800 border-amber-300'
                              }`}>
                                {pagInfo.foiPago ? 'Pago' : 'Aguardando'}
                              </span>
                            );
                          })()}
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`text-[10px] font-medium block ${isDark ? 'text-slate-300' : 'text-black font-bold'}`}>
                            {formatarHoraLocal(obterDataRecebimentoPedidoISO(v), { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          {pedidoCriadoEmDiaDiferenteDoPagamento(v).diferente && (
                            <span className={`text-[9px] block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              Pedido: {pedidoCriadoEmDiaDiferenteDoPagamento(v).dataPedidoCurta}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={`flex items-center justify-between text-[10px] ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        <span className="truncate max-w-[220px]">
                          {itens.length} itens: {itens.map((i: any) => `${i.quantidade}x ${i.nome_produto}`).join(', ')}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/orders?id=${v.id}&origem=sales`);
                          }}
                          className={`font-mono font-bold transition cursor-pointer ${
                            isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'
                          }`}
                          title={`Abrir Pedido #${v.numero_pedido}`}
                        >
                          #{v.numero_pedido}
                        </button>
                      </div>

                      {cli && (
                        <div className={`flex items-center gap-1 pt-0.5 text-[10px] font-bold uppercase ${isDark ? 'text-white' : 'text-black'}`}>
                          <User className="w-3 h-3 text-slate-400" />
                          <span>{cli.nome}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* 4. Barra Flutuante Inferior de Totais */}
      <div className={`p-3 flex items-center justify-between text-xs shrink-0 shadow-lg ${
        isDark ? 'bg-[#000000] border-t border-slate-800 text-white' : 'bg-white border-t-2 border-slate-300 text-black'
      }`}>
        <span className={`font-medium ${isDark ? 'text-slate-300' : 'text-black font-bold'}`}>Total em vendas</span>
        <span className={`font-black text-sm ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
          R$ {totalGeral.toFixed(2)} em {vendasFiltradas.filter((v) => v.status !== 'cancelado').length} vendas
        </span>
      </div>

      {/* 5. Modal / Gaveta de Filtros Avançados Mobile */}
      {drawerFiltrosAberto && (
        <div className={`fixed inset-0 z-50 flex flex-col justify-between animate-in slide-in-from-right duration-150 ${
          isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'
        }`}>
          <div className={`h-14 border-b px-4 flex items-center justify-between shrink-0 ${
            isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'
          }`}>
            <h2 className={`font-bold text-base ${isDark ? 'text-white' : 'text-black font-black'}`}>Filtros de Vendas</h2>
            <button
              type="button"
              onClick={() => setDrawerFiltrosAberto(false)}
              className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* Período */}
            <div className="space-y-3">
              <div className={`flex items-center gap-2 text-xs font-bold ${isDark ? 'text-white' : 'text-black font-black'}`}>
                <Calendar className="w-4 h-4 text-emerald-500" />
                <span>Período</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'todos', label: 'Tudo' },
                  { id: 'hoje', label: 'Hoje' },
                  { id: 'ontem', label: 'Ontem' },
                  { id: '30dias', label: 'Últimos 30 dias' },
                  { id: 'custom', label: 'Personalizado' }
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPeriodoFiltro(p.id)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition border cursor-pointer ${
                      periodoFiltro === p.id
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                        : isDark
                        ? 'bg-[#000000] border-slate-700 text-white hover:bg-slate-900 font-semibold'
                        : 'bg-white border-2 border-slate-300 text-black font-semibold hover:bg-slate-50'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {periodoFiltro === 'custom' && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className={`text-[10px] font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Data Inicial</label>
                    <input
                      type="date"
                      value={dataInicio}
                      onChange={(e) => setDataInicio(e.target.value)}
                      className={`w-full rounded-xl p-2 text-xs border focus:outline-none ${
                        isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`text-[10px] font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>Data Final</label>
                    <input
                      type="date"
                      value={dataFim}
                      onChange={(e) => setDataFim(e.target.value)}
                      className={`w-full rounded-xl p-2 text-xs border focus:outline-none ${
                        isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                      }`}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Meios de Pagamento */}
            <div className="space-y-3">
              <div className={`flex items-center gap-2 text-xs font-bold ${isDark ? 'text-white' : 'text-black font-black'}`}>
                <CreditCard className="w-4 h-4 text-emerald-500" />
                <span>Meios de Pagamento</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'dinheiro', label: 'Dinheiro' },
                  { id: 'pix', label: 'Pix' },
                  { id: 'cartao_credito', label: 'Crédito' },
                  { id: 'cartao_debito', label: 'Débito' },
                  { id: 'fiado', label: 'Fiado' }
                ].map((mp) => {
                  const ativo = meiosPagamentoFiltro.includes(mp.id);
                  return (
                    <button
                      key={mp.id}
                      type="button"
                      onClick={() =>
                        setMeiosPagamentoFiltro((prev) =>
                          prev.includes(mp.id) ? prev.filter((x) => x !== mp.id) : [...prev, mp.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        ativo
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                          : isDark
                          ? 'bg-[#000000] border-slate-700 text-slate-200'
                          : 'bg-white border-2 border-slate-300 text-black'
                      }`}
                    >
                      {mp.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vendedores */}
            <div className="space-y-3">
              <div className={`flex items-center gap-2 text-xs font-bold ${isDark ? 'text-white' : 'text-black font-black'}`}>
                <User className="w-4 h-4 text-emerald-500" />
                <span>Vendedor / Operador</span>
              </div>

              <select
                value={vendedorFiltroId}
                onChange={(e) => setVendedorFiltroId(e.target.value)}
                className={`w-full rounded-xl p-2.5 text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-[#000000] border border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black font-semibold'
                }`}
              >
                <option value="todos">Todos os vendedores</option>
                <option value="catalogo">Catálogo Online</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome_completo}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={`p-4 border-t flex gap-2 ${isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
            <button
              type="button"
              onClick={() => {
                setPeriodoFiltro('todos');
                setDataInicio('');
                setDataFim('');
                setVendedorFiltroId('todos');
                setMeiosPagamentoFiltro([]);
                setDrawerFiltrosAberto(false);
              }}
              className={`hubi-btn-neutral flex-1 py-3 rounded-xl border text-xs transition cursor-pointer ${
                isDark ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black font-semibold'
              }`}
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={() => setDrawerFiltrosAberto(false)}
              className="hubi-btn-cta flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold border border-emerald-500 shadow-md transition cursor-pointer"
            >
              Aplicar Filtros
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
