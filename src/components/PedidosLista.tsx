import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Printer,
  Share2,
  CheckCircle2,
  Clock,
  Truck,
  Package,
  XCircle,
  Phone,
  Store,
  X,
  FileText,
  User,
  ArrowUpDown,
  Volume2,
  VolumeX,
  Receipt,
  Check,
  Tag,
  Edit,
  CreditCard,
  Banknote,
  ChevronDown,
  Lock,
  Copy,
  Info,
  Mail,
  Download,
  ArrowLeft,
  DollarSign,
  Loader2,
  RefreshCw,
  Ban,
  Wallet,
  Coins,
  Send,
  HelpCircle,
  ExternalLink,
  MessageCircle,
  Percent,
  Plus,
  AlertTriangle,
  AlertCircle,
  Navigation,
  ShoppingBag,
  Scale,
  Home,
  Calendar,
  Paperclip
} from 'lucide-react';
import { extrairInfoVisitaPedido } from '../utils/taxaDomicilioUtils';
import { ModalVisualizarComprovantePedido } from './pedidos/ModalVisualizarComprovantePedido';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { useCart } from '../contexts/CartContext';
import { ShippingOrchestrator } from '../services/shippingOrchestrator';
import { UberDirectService } from '../services/uberDirectService';
import { MelhorEnvioService } from '../services/melhorEnvioService';
import { mercadoLivreService } from '../services/mercadoLivreService';
import { logger } from '../services/loggerService';
import { Pedido, StatusPedido, StatusPagamento, TabelaPreco, ItemPedido, Produto, Cliente, UsuarioLoja, EventoGatilhoWhatsapp } from '../types';
import { PedidoEntrega, Transportadora } from '../types/shipping';
import { AgendamentoServico } from '../types/agendamento';
import { agendamentoService, filtrarAgendamentosVigentesDoPedido } from '../services/agendamentoService';
import {
  calcularResumoFinanceiroPedido,
  extrairDetalhesAgendamentosPedido,
  type AgendamentoReciboInput,
  type PedidoReciboInput
} from '../utils/reciboServicoHelper';
import { PrintService, formatarDataRecibo, obterDadosPagamentoRecibo, obterRotuloCanalPedido } from '../services/printService';
import { whatsappWalletService } from '../services/whatsappWalletService';
import { dashboardJevService } from '../services/dashboardJevService';
import { extrairObservacaoLimpa, formatarMoeda, normalizarTelefoneComDDI } from '../utils/formatters';
import { validarRastreioCorreios, detectarServicoPorCodigo } from '../utils/correiosValidator';
import { formatarNomeTransportadora, ehPedidoRetiradaLoja } from '../utils/shippingDisplay';
import { audioService } from '../services/audioService';
import { EstoquePedidoService, STATUS_QUE_BAIXAM_ESTOQUE } from '../services/estoquePedidoService';
import { obterDataOperacaoISO } from '../utils/dataOperacao';
import { formatarDataLocal, formatarDataHoraLocal } from '../utils/dateTime';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { ModalNovoCliente } from './ModalNovoCliente';
import { ModalAlterarStatusPedido, getStatusBadgeElement } from './ModalAlterarStatusPedido';
import { ModalItensPedido } from './ModalItensPedido';
import { ModalConferenciaPesagemPedido } from './pedidos/ModalConferenciaPesagemPedido';
import {
  extrairUnidadesAferiveisDeItens,
  obterRotulosGrandeza,
  obterRotuloStatusAguardandoAfericao
} from '../utils/unidadesAferiveis';
import { ModalDetalhesProduto } from './ModalDetalhesProduto';
import { ModalPagamentoFechamento } from './ModalPagamentoFechamento';
import { ModalReceberFiado } from './ModalReceberFiado';
import { ModalConfigurarRecibo } from './ModalConfigurarRecibo';
import { ModalImprimirEtiqueta } from './shipping/ModalImprimirEtiqueta';
import { ModalRastreioPedido } from './shipping/ModalRastreioPedido';
import { ModalDespacharPedido } from './shipping/ModalDespacharPedido';
import { ModalDefinirEnvio } from './pedidos/ModalDefinirEnvio';
import { ReciboPedidoModal } from './pedidos/ReciboPedidoModal';
import { ShippingFulfillmentSelector } from './shipping/ShippingFulfillmentSelector';
import { ShippingSelectionResult } from '../types/shipping';
import { PedidosListaMobile } from './PedidosListaMobile';
import { ModalGerenciarAgendaCombo } from './agendamento/ModalGerenciarAgendaCombo';
import { ModalRemarcarAgendamento } from './agendamento/ModalRemarcarAgendamento';
import { getPublicAppUrl } from '../utils/appUrl';
import {
  ROTULOS_STATUS_PEDIDO,
  ROTULOS_STATUS_PAGAMENTO,
  isStatusPedidoAtivo,
  ehPedidoExclusivoServico,
  obterAbasStatusVisiveis,
  obterOpcoesStatusAlteracao,
  obterInfoVencimentoFiado,
  validarTransicaoStatusPedido,
  podeEditarPedido,
  ehPedidoRetiradaOuSemEntregaExterna,
  resolverStatusPosPagamentoRetirada,
  ehEntregaLocalBaixaAutomatica
} from '../utils/statusPedidoUtils';

import { orderGuardJevService, RestricaoOperacionalPedido } from '../services/orderGuardJevService';
import { caixaService } from '../services/caixaService';
import { useStatusCaixaAtivo } from '../hooks/useStatusCaixaAtivo';
import { ModalCaixaFechadoAviso } from './caixa/ModalCaixaFechadoAviso';

type OrdenacaoCampo = 'data' | 'valor' | 'codigo';
type OrdenacaoDirecao = 'asc' | 'desc';

import {
  HistoricoItem,
  extrairHistoricoPedidoConsolidado,
  formatarDataHoraHistorico
} from '../utils/historicoPedidoUtils';

export const ehUrlEtiquetaValida = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return false;
  const u = url.trim();
  if (!u || u === 'null' || u === 'undefined') return false;
  if (!u.startsWith('http://') && !u.startsWith('https://') && !u.startsWith('blob:')) return false;
  if (u.includes('404')) return false;
  // Bloqueia rotas de autenticação ou painéis administrativos que exigem login
  if (
    u.includes('/painel/envios') ||
    u.includes('/painel/') ||
    u.includes('/portal/login') ||
    u.includes('/login') ||
    u.includes('/entrar') ||
    u.includes('/auth')
  ) {
    return false;
  }

  // Regra estrita para o Melhor Envio e S3: DEVE ser URL de PDF direto ou tokenizada pública
  if (u.includes('melhorenvio.com.br') || u.includes('s3.amazonaws.com')) {
    return (
      (u.includes('.pdf') || u.includes('/portal/imprimir/') || u.includes('/imprimir/')) &&
      !u.includes('/painel') &&
      !u.includes('/login') &&
      !u.includes('/entrar') &&
      !u.includes('/auth')
    );
  }

  // Para outros provedores (PDFs diretos, blobs, etc.)
  if (u.endsWith('.com.br') || u.endsWith('.com.br/')) return false;
  return true;
};

const pedidoElegivelAlertaEntrega = (
  pedido?: Pedido | null,
  entregaExtra?: PedidoEntrega | null
): boolean => {
  if (!pedido) return false;

  const itens = pedido.itens || pedido.itens_pedido;
  if (ehPedidoExclusivoServico(itens)) return false;

  const agendamentos = (pedido as { agendamentos?: unknown[]; agendamentos_servicos?: unknown[] }).agendamentos ||
    (pedido as { agendamentos_servicos?: unknown[] }).agendamentos_servicos;
  if (Array.isArray(itens) && itens.length > 0) {
    const temFisico = itens.some((it) => it?.tipo_item !== 'servico');
    if (!temFisico) return false;
  } else if (Array.isArray(agendamentos) && agendamentos.length > 0) {
    return false;
  }

  const rawPe =
    entregaExtra ||
    (pedido as { pedido_entregas?: PedidoEntrega[] | PedidoEntrega | null }).pedido_entregas ||
    pedido.pedido_entrega;
  const pe = Array.isArray(rawPe) ? rawPe[0] || null : rawPe || null;
  const meta = (pedido.metadados || {}) as {
    tipo_atendimento?: string;
    provedor_frete?: string;
    tipo_entrega?: string;
  };
  const tipoAtendimentoPed = (pedido as { tipo_atendimento?: string }).tipo_atendimento;
  const tipoEntregaPed = (pedido as { tipo_entrega?: string }).tipo_entrega;
  const tipoOperacaoPed = (pedido as { tipo_operacao?: string }).tipo_operacao;
  const endLower = String(pedido.endereco_entrega || '').toLowerCase();

  const ehRetirada =
    pe?.tipo_atendimento === 'retirada' ||
    pe?.provedor === 'retirada_loja' ||
    meta.tipo_atendimento === 'retirada' ||
    meta.tipo_entrega === 'retirada' ||
    meta.provedor_frete === 'retirada_loja' ||
    tipoAtendimentoPed === 'retirada' ||
    tipoEntregaPed === 'retirada' ||
    tipoOperacaoPed === 'retirada' ||
    pedido.forma_entrega?.tipo === 'retirada' ||
    endLower.includes('retirada');

  if (ehRetirada) return false;

  return Boolean(
    pe ||
      (pedido.endereco_entrega && pedido.endereco_entrega.trim().length > 0) ||
      pedido.entregador_nome ||
      Number(pedido.valor_frete || 0) > 0 ||
      tipoOperacaoPed === 'entrega' ||
      tipoEntregaPed === 'entrega' ||
      (pedido.forma_entrega && pedido.forma_entrega.tipo !== 'retirada')
  );
};

// Componente de Alerta de Restrição Operacional em Entregas Físicas
export const BadgeRestricaoPedido: React.FC<{
  observacao: string | null | undefined;
  pedido?: Pedido | null;
  entregaPedido?: PedidoEntrega | null;
  compacto?: boolean;
}> = ({ observacao, pedido, entregaPedido, compacto }) => {
  const [restricao, setRestricao] = useState<RestricaoOperacionalPedido | null>(null);
  const elegivel = pedido ? pedidoElegivelAlertaEntrega(pedido, entregaPedido) : false;

  useEffect(() => {
    if (!observacao || !elegivel) {
      setRestricao(null);
      return;
    }
    let ativo = true;
    orderGuardJevService
      .analisarObservacao(observacao, { possuiItemFisico: true, ehEntrega: true })
      .then((res) => {
        if (ativo) setRestricao(res);
      });
    return () => {
      ativo = false;
    };
  }, [observacao, elegivel]);

  if (!elegivel || !restricao || !restricao.temRestricao) return null;

  if (compacto) {
    return (
      <span
        title={restricao.detalhe}
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
          restricao.cor === 'rose'
            ? 'bg-rose-50 border-rose-300 text-zinc-950 dark:bg-rose-950/40 dark:border-rose-700/60 dark:text-white'
            : restricao.cor === 'amber'
            ? 'bg-amber-50 border-amber-300 text-zinc-950 dark:bg-amber-950/40 dark:border-amber-700/60 dark:text-white'
            : 'bg-sky-50 border-sky-300 text-zinc-950 dark:bg-sky-950/40 dark:border-sky-700/60 dark:text-white'
        }`}
      >
        <AlertTriangle
          className={`w-3 h-3 shrink-0 ${
            restricao.cor === 'rose'
              ? 'text-rose-700 dark:text-rose-400'
              : restricao.cor === 'amber'
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-sky-700 dark:text-sky-400'
          }`}
        />
        <span>{restricao.rotulo}</span>
      </span>
    );
  }

  return (
    <div
      className={`p-3 rounded-2xl border text-xs flex items-start gap-2.5 transition animate-in fade-in ${
        restricao.cor === 'rose'
          ? 'bg-rose-50 border-rose-300 text-zinc-950 dark:bg-rose-950/40 dark:border-rose-700/60 dark:text-white'
          : restricao.cor === 'amber'
          ? 'bg-amber-50 border-amber-300 text-zinc-950 dark:bg-amber-950/40 dark:border-amber-700/60 dark:text-white'
          : 'bg-sky-50 border-sky-300 text-zinc-950 dark:bg-sky-950/40 dark:border-sky-700/60 dark:text-white'
      }`}
    >
      <AlertTriangle
        className={`w-4 h-4 shrink-0 mt-0.5 ${
          restricao.cor === 'rose'
            ? 'text-rose-700 dark:text-rose-400'
            : restricao.cor === 'amber'
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-sky-700 dark:text-sky-400'
        }`}
      />
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <span className="font-bold text-xs uppercase tracking-wide text-zinc-950 dark:text-white">
            {restricao.rotulo}
          </span>
        </div>
        <p className="text-xs text-zinc-950 dark:text-white leading-snug">
          &ldquo;{restricao.detalhe}&rdquo;
        </p>
      </div>
    </div>
  );
};

import { extrairInfoPagamentoEntrega, InfoPagamentoEntrega } from '../utils/statusPedidoUtils';
export type { InfoPagamentoEntrega };
export { extrairInfoPagamentoEntrega };

export const BadgeStatusPagamentoPedido: React.FC<{
  pedido: Pedido;
  statusPag: StatusPagamento;
  isDark: boolean;
}> = ({ pedido, statusPag, isDark }) => {
  const [modalAberto, setModalAberto] = useState(false);

  // Se não estiver pago, nem fiado, nem caderneta, nem pesagem pendente, verifica previsão de pagamento na entrega
  const ehElegivelEntrega = statusPag !== 'pago' && statusPag !== 'fiado' && statusPag !== 'caderneta' && statusPag !== 'aguardando_pesagem' && pedido.status !== 'cancelado';
  const infoEntrega = ehElegivelEntrega ? extrairInfoPagamentoEntrega(pedido) : null;

  if (infoEntrega) {
    let corBadge = '';

    if (infoEntrega.tipo === 'credito') {
      corBadge = isDark
        ? 'bg-amber-600/20 text-amber-200 border-amber-500/40 hover:bg-amber-600/30'
        : 'bg-amber-100/90 text-amber-900 border-amber-300 hover:bg-amber-200/90';
    } else if (infoEntrega.tipo === 'debito') {
      corBadge = isDark
        ? 'bg-orange-500/20 text-orange-200 border-orange-500/40 hover:bg-orange-500/30'
        : 'bg-orange-100 text-orange-900 border-orange-300 hover:bg-orange-200';
    } else if (infoEntrega.temTroco) {
      corBadge = isDark
        ? 'bg-amber-500/25 text-amber-300 border-amber-400/50 hover:bg-amber-500/35 ring-1 ring-amber-500/30'
        : 'bg-amber-200/80 text-amber-950 border-amber-400 hover:bg-amber-300/80 ring-1 ring-amber-400/40';
    } else {
      // Dinheiro sem troco
      corBadge = isDark
        ? 'bg-yellow-500/20 text-yellow-200 border-yellow-500/40 hover:bg-yellow-500/30'
        : 'bg-yellow-100 text-yellow-900 border-yellow-300 hover:bg-yellow-200';
    }

    return (
      <>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setModalAberto(true);
          }}
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer hover:opacity-80 active:scale-95 whitespace-nowrap shadow-2xs select-none ${corBadge}`}
        >
          <span>{infoEntrega.badgeTexto}</span>
        </button>

        {modalAberto && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
            onClick={(e) => {
              e.stopPropagation();
              setModalAberto(false);
            }}
          >
            <div
              className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl animate-in zoom-in-95 duration-150 text-left ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-white shadow-black/80'
                  : 'bg-white border-slate-200 text-slate-900 shadow-slate-900/20'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Cabeçalho */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold leading-tight">
                      Instruções de Cobrança na Entrega
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      Pedido #{pedido.numero_pedido}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Corpo / Card de Informação */}
              <div className="py-4 space-y-3">
                {infoEntrega.tipo === 'dinheiro' && (
                  <div className={`p-4 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <Banknote className="w-4 h-4 text-emerald-500" />
                      <span>Cobrança em Dinheiro / Espécie</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                        <span>Valor da Compra:</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">
                          {formatarMoeda(infoEntrega.valorTotal)}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                        <span>Cliente vai pagar com:</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">
                          {infoEntrega.pagaCom ? formatarMoeda(infoEntrega.pagaCom) : formatarMoeda(infoEntrega.valorTotal)}
                        </span>
                      </div>
                    </div>

                    {infoEntrega.temTroco ? (
                      <div className={`p-3 rounded-lg border text-center ${
                        isDark ? 'bg-amber-500/10 border-amber-500/30' : 'bg-amber-50 border-amber-300'
                      }`}>
                        <span className="text-xs font-bold text-amber-700 dark:text-amber-300 block mb-0.5">
                          Troco a preparar:
                        </span>
                        <span className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono">
                          {formatarMoeda(infoEntrega.troco || 0)}
                        </span>
                      </div>
                    ) : (
                      <div className={`p-2.5 rounded-lg border text-center text-xs font-medium ${
                        isDark ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}>
                        Valor exato em dinheiro • Não necessita de troco
                      </div>
                    )}
                  </div>
                )}

                {infoEntrega.tipo === 'debito' && (
                  <div className={`p-4 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <CreditCard className="w-4 h-4 text-orange-500" />
                      <span>Cobrança com Cartão de Débito na Entrega</span>
                    </div>

                    <div className={`p-3 rounded-lg border text-xs leading-relaxed ${
                      isDark ? 'bg-orange-500/10 border-orange-500/30 text-orange-200' : 'bg-orange-50 border-orange-200 text-orange-900'
                    }`}>
                      <strong>Instrução:</strong> Enviar maquininha de cartão habilitada para função <strong>Débito</strong>.
                    </div>

                    <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-200 dark:border-slate-700/60">
                      <span className="text-slate-600 dark:text-slate-400">Valor a ser passado na máquina:</span>
                      <span className="text-base font-black text-orange-600 dark:text-orange-400 font-mono">
                        {formatarMoeda(infoEntrega.valorTotal)}
                      </span>
                    </div>
                  </div>
                )}

                {infoEntrega.tipo === 'credito' && (
                  <div className={`p-4 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <CreditCard className="w-4 h-4 text-amber-500" />
                      <span>Cobrança com Cartão de Crédito na Entrega</span>
                    </div>

                    <div className={`p-3 rounded-lg border text-xs leading-relaxed ${
                      isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}>
                      <strong>Instrução:</strong> Enviar maquininha de cartão habilitada para função <strong>Crédito</strong>.
                    </div>

                    <div className="space-y-1.5 text-xs pt-1 border-t border-slate-200 dark:border-slate-700/60">
                      <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                        <span>Parcelamento:</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">
                          {infoEntrega.parcelas && infoEntrega.parcelas > 1
                            ? `${infoEntrega.parcelas}x de ${formatarMoeda(infoEntrega.valorParcela || 0)}`
                            : `À vista (1x de ${formatarMoeda(infoEntrega.valorTotal)})`}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                        <span>Valor a ser passado na máquina:</span>
                        <span className="text-base font-black text-amber-600 dark:text-amber-400 font-mono">
                          {formatarMoeda(infoEntrega.valorTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Rodapé com botão Fechar */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs transition cursor-pointer active:scale-98 shadow-sm ${
                    isDark
                      ? 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                  }`}
                >
                  Entendido / Fechar
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // Badges padrão para os demais status
  if (statusPag === 'pago') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
        Pago
      </span>
    );
  }
  if (statusPag === 'caderneta') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 whitespace-nowrap">
        Caderneta
      </span>
    );
  }
  if (statusPag === 'fiado') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 whitespace-nowrap">
        Fiado
      </span>
    );
  }
  if (statusPag === 'aguardando_pesagem') {
    const rotuloAguardando = obterRotuloStatusAguardandoAfericao(
      (pedido as any)?.itens || (pedido as any)?.itens_pedido || []
    );
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 whitespace-nowrap">
        {rotuloAguardando}
      </span>
    );
  }
  if (statusPag === 'parcialmente_pago') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20 whitespace-nowrap">
        Parcial
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-500/10 border border-slate-500/20 whitespace-nowrap">
      Aguardando pgto
    </span>
  );
};

export const PedidosLista: React.FC = () => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const permissions = usePermissions();
  const podeGerenciarAgendaCombo =
    permissions.ehOwner ||
    permissions.ehAdmin ||
    permissions.ehGerente ||
    permissions.podeGerenciarAgenda ||
    permissions.podeGerenciarAgendaEquipe;
  const { carregarPedidoParaEdicao } = useCart();
  const navigate = useNavigate();
  const { mostrarSucesso, mostrarAviso, mostrarErro, mostrarToast } = useFeedbackModal();
  const { temCaixaAberto, recarregar: recarregarStatusCaixa } = useStatusCaixaAtivo();
  const [modalCaixaFechadoAberto, setModalCaixaFechadoAberto] = useState<boolean>(false);

  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const pedidosRef = useRef<Pedido[]>([]);
  const primeiraCargaConcluidaRef = useRef<boolean>(false);
  const [sincronizandoFundo, setSincronizandoFundo] = useState<boolean>(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [usuarios, setUsuarios] = useState<UsuarioLoja[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [statusFiltro, setStatusFiltro] = useState<string>('todos');
  const [statusPagamentoFiltro, setStatusPagamentoFiltro] = useState<string>('todos');
  const [busca, setBusca] = useState<string>('');

  // Estados dos menus dropdown dinâmicos
  const [dropdownStatusPedidoAberto, setDropdownStatusPedidoAberto] = useState<boolean>(false);
  const [dropdownStatusPagamentoAberto, setDropdownStatusPagamentoAberto] = useState<boolean>(false);
  const refDropdownStatusPedido = useRef<HTMLDivElement>(null);
  const refDropdownStatusPagamento = useRef<HTMLDivElement>(null);

  // Fecha dropdowns ao clicar fora
  useEffect(() => {
    const handleClickFora = (e: MouseEvent) => {
      if (
        refDropdownStatusPedido.current &&
        !refDropdownStatusPedido.current.contains(e.target as Node)
      ) {
        setDropdownStatusPedidoAberto(false);
      }
      if (
        refDropdownStatusPagamento.current &&
        !refDropdownStatusPagamento.current.contains(e.target as Node)
      ) {
        setDropdownStatusPagamentoAberto(false);
      }
    };

    document.addEventListener('mousedown', handleClickFora);
    return () => {
      document.removeEventListener('mousedown', handleClickFora);
    };
  }, []);
  
  // Parâmetros de URL (?id=... ou ?numero=... e ?origem=sales)
  const [searchParams, setSearchParams] = useSearchParams();
  const pedidoIdParam = searchParams.get('id');
  const numeroPedidoParam = searchParams.get('numero');
  const origemParam = searchParams.get('origem');

  // Modais e Detalhes
  const [pedidoSelecionado, setPedidoSelecionado] = useState<Pedido | null>(null);
  const [pedidoComprovanteModal, setPedidoComprovanteModal] = useState<Pedido | null>(null);

  const handleVoltarListaPedidos = () => {
    setPedidoSelecionado(null);
    if (origemParam === 'sales') {
      navigate('/sales');
    } else if (searchParams.has('id') || searchParams.has('numero') || searchParams.has('origem')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('id');
      nextParams.delete('numero');
      nextParams.delete('origem');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const [pedidoReciboModal, setPedidoReciboModal] = useState<Pedido | null>(null);
  const [pedidoEtiquetaModal, setPedidoEtiquetaModal] = useState<Pedido | null>(null);
  const [pedidoRastreioModal, setPedidoRastreioModal] = useState<Pedido | null>(null);
  const [pedidoEscolherEnvio, setPedidoEscolherEnvio] = useState<Pedido | null>(null);
  const [pedidoItensModal, setPedidoItensModal] = useState<Pedido | null>(null);
  const [pedidoParaPesagem, setPedidoParaPesagem] = useState<Pedido | null>(null);
  const [pedidoReceberModal, setPedidoReceberModal] = useState<Pedido | null>(null);
  const [pedidoReceberFiadoModal, setPedidoReceberFiadoModal] = useState<Pedido | null>(null);
  const [pedidoAlterarStatusModal, setPedidoAlterarStatusModal] = useState<Pedido | null>(null);
  const [atualizandoStatusRapido, setAtualizandoStatusRapido] = useState<boolean>(false);
  const [imprimindoEtiquetaMlId, setImprimindoEtiquetaMlId] = useState<string | null>(null);
  const [imprimindoEtiquetaMeId, setImprimindoEtiquetaMeId] = useState<string | null>(null);
  const [concluirAposReceber, setConcluirAposReceber] = useState<boolean>(false);
  const [agendamentosComboPorPedido, setAgendamentosComboPorPedido] = useState<
    Record<string, AgendamentoServico>
  >({});
  const [agendamentoParaGerenciarCombo, setAgendamentoParaGerenciarCombo] =
    useState<AgendamentoServico | null>(null);
  // [AGENDA-PEDIDOS] Abre o modal de remarcação diretamente sobre a tela de Pedidos
  const [agendamentoParaRemarcar, setAgendamentoParaRemarcar] =
    useState<AgendamentoServico | null>(null);

  const colaboradoresPrestadores = useMemo(
    () =>
      usuarios
        .filter((u) => u.ativo !== false && u.presta_servicos === true)
        .sort((a, b) => (a.nome_completo || '').localeCompare(b.nome_completo || '', 'pt-BR')),
    [usuarios]
  );

  const ehAgendamentoComboOuGerencia = (ag?: AgendamentoServico | null): boolean => {
    if (!ag) return false;
    const ehComboOuEquipe =
      ag.modo_atendimento === 'equipe' ||
      Boolean(ag.combo_multi_dias) ||
      (ag.alocacoes_equipe?.length || 0) > 0 ||
      Boolean(ag.produto?.eh_combo);
    const statusAg = String(ag.status_agendamento || '');
    return (
      ag.requer_acao_gerencia === true ||
      statusAg === 'aguardando_alocacao_gerencia' ||
      (ehComboOuEquipe &&
        statusAg !== 'confirmado' &&
        (Boolean(ag.combo_multi_dias) || statusAg === 'pendente' || statusAg === 'agendado'))
    );
  };

  const pedidoPossuiServicoOuAgendamento = (ped?: Pedido | null): boolean => {
    if (!ped || ped.status === 'cancelado') return false;
    if (agendamentosComboPorPedido[ped.id]) return true;
    const ags = (ped as { agendamentos?: unknown[]; agendamentos_servicos?: unknown[] }).agendamentos ||
      (ped as { agendamentos_servicos?: unknown[] }).agendamentos_servicos;
    if (Array.isArray(ags) && ags.length > 0) return true;
    const itensPed = ped.itens || ped.itens_pedido || [];
    return itensPed.some((it: any) =>
      it?.tipo_item === 'servico' ||
      it?.produto?.tipo_item === 'servico' ||
      it?.requer_agendamento === true ||
      it?.produto?.requer_agendamento === true
    );
  };

  // [AGENDA-PEDIDOS] Busca o agendamento vinculado (loja_id + pedido_id) e abre o modal direto em Pedidos
  const handleAbrirAgendaDoPedido = async (ped: Pedido) => {
    const agCache = agendamentosComboPorPedido[ped.id];
    if (agCache) {
      if (podeGerenciarAgendaCombo && ehAgendamentoComboOuGerencia(agCache)) {
        setAgendamentoParaGerenciarCombo(agCache);
      } else {
        setAgendamentoParaRemarcar(agCache);
      }
      return;
    }

    if (!loja?.id) return;
    try {
      const { data, error } = await supabase
        .from('agendamentos_servicos')
        .select('*')
        .eq('loja_id', loja.id)
        .eq('pedido_id', ped.id)
        .not('status_agendamento', 'in', '("cancelado","concluido","nao_compareceu")')
        .order('data_agendamento', { ascending: true })
        .order('hora_inicio', { ascending: true });

      if (error) {
        logger.error('PedidosLista', 'buscar_agendamento_para_remarcar', error, { loja_id: loja.id });
        mostrarErro('Não foi possível consultar o agendamento deste pedido.');
        return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        mostrarAviso('Nenhum agendamento em aberto encontrado para este pedido.');
        return;
      }

      const hidratados = await agendamentoService.hidratarAgendamentosEmMemoria(
        data as Array<Record<string, unknown>>,
        loja.id
      );
      const agAlvo =
        hidratados.find((a) => ehAgendamentoComboOuGerencia(a)) || hidratados[0];

      if (agAlvo) {
        setAgendamentosComboPorPedido((prev) => ({ ...prev, [ped.id]: agAlvo }));
        if (podeGerenciarAgendaCombo && ehAgendamentoComboOuGerencia(agAlvo)) {
          setAgendamentoParaGerenciarCombo(agAlvo);
        } else {
          setAgendamentoParaRemarcar(agAlvo);
        }
      }
    } catch (err) {
      logger.error('PedidosLista', 'abrir_agenda_do_pedido', err, { loja_id: loja?.id });
      mostrarErro('Erro ao abrir o agendamento deste pedido.');
    }
  };

  const carregarAgendamentosComboPendentes = useCallback(
    async (pedidoIds: string[]) => {
      if (!loja?.id || pedidoIds.length === 0) {
        setAgendamentosComboPorPedido({});
        return;
      }

      try {
        const { data, error } = await supabase
          .from('agendamentos_servicos')
          .select('*')
          .eq('loja_id', loja.id)
          .in('pedido_id', pedidoIds)
          .not('status_agendamento', 'in', '("cancelado","concluido","nao_compareceu")');

        if (error) {
          console.warn('Aviso ao consultar agendamentos_servicos para os pedidos:', error.message);
          setAgendamentosComboPorPedido({});
          return;
        }

        if (!Array.isArray(data) || data.length === 0) {
          setAgendamentosComboPorPedido({});
          return;
        }

        const hidratados = await agendamentoService.hidratarAgendamentosEmMemoria(
          data as Array<Record<string, unknown>>,
          loja.id
        );

        const mapa: Record<string, AgendamentoServico> = {};
        for (const ag of hidratados) {
          if (!ag.pedido_id) continue;
          const atual = mapa[ag.pedido_id];
          // Armazena qualquer agendamento vinculado, priorizando combo/gerência quando houver múltiplos
          if (!atual || (!ehAgendamentoComboOuGerencia(atual) && ehAgendamentoComboOuGerencia(ag))) {
            mapa[ag.pedido_id] = ag;
          }
        }
        setAgendamentosComboPorPedido(mapa);
      } catch (err) {
        console.warn('Aviso ao carregar agendamentos pendentes de organização nos pedidos:', err);
      }
    },
    [loja?.id]
  );

  const pedidoIdsAtivosChave = useMemo(
    () =>
      Array.from(
        new Set(
          pedidos
            .filter((p) => p.status !== 'cancelado' && p.status !== 'concluido')
            .map((p) => p.id)
            .filter(Boolean)
        )
      ).join(','),
    [pedidos]
  );

  useEffect(() => {
    if (!pedidoIdsAtivosChave) {
      setAgendamentosComboPorPedido({});
      return;
    }
    carregarAgendamentosComboPendentes(pedidoIdsAtivosChave.split(','));
  }, [pedidoIdsAtivosChave, carregarAgendamentosComboPendentes]);

  const handleImprimirEtiquetaMl = async (pedido: Pedido) => {
    try {
      setImprimindoEtiquetaMlId(pedido.id);
      await mercadoLivreService.imprimirEtiquetaPedido(pedido.id);
      mostrarSucesso('Etiqueta do Mercado Envios aberta para impressão!', 'Mercado Envios');
      setPedidos((prev) =>
        prev.map((p) => (p.id === pedido.id ? { ...p, ml_etiqueta_impressa: true } : p))
      );
      if (pedidoSelecionado && pedidoSelecionado.id === pedido.id) {
        setPedidoSelecionado((prev) => (prev ? { ...prev, ml_etiqueta_impressa: true } : null));
      }
    } catch (err: any) {
      mostrarErro(err.message || 'Falha ao gerar etiqueta do Mercado Envios.');
    } finally {
      setImprimindoEtiquetaMlId(null);
    }
  };
  const [produtoDetalhesModal, setProdutoDetalhesModal] = useState<Produto | null>(null);
  const [modalNovoClienteAberto, setModalNovoClienteAberto] = useState<boolean>(false);
  const [clienteParaEditar, setClienteParaEditar] = useState<Cliente | null>(null);
  
  // Novos Modais da Especificação (TELA004, TELA005, TELA010)
  const [modalCancelarPedidoAberto, setModalCancelarPedidoAberto] = useState<boolean>(false);
  const [motivoCancelamentoPedido, setMotivoCancelamentoPedido] = useState<string>('');
  const [cancelandoPedido, setCancelandoPedido] = useState<boolean>(false);
  const [gavetaConcluirVendaAberta, setGavetaConcluirVendaAberta] = useState<boolean>(false);
  const [modalConfigurarReciboAberto, setModalConfigurarReciboAberto] = useState<boolean>(false);
  const [modalDescontoAberto, setModalDescontoAberto] = useState<boolean>(false);

  // Estados de Conclusão de Venda (TELA005)
  const [meioPagamentoConclusao, setMeioPagamentoConclusao] = useState<string>('dinheiro');
  const [valorRecebidoConclusao, setValorRecebidoConclusao] = useState<string>('');
  const [salvandoConclusao, setSalvandoConclusao] = useState<boolean>(false);

  // Edição de Desconto e Observação
  const [novoDescontoValor, setNovoDescontoValor] = useState<string>('');
  const [observacaoTexto, setObservacaoTexto] = useState<string>('');
  const [exibirObsRecibo, setExibirObsRecibo] = useState<boolean>(true);

  // Estados de Despacho Logístico e Contingência RBAC
  const [modalDespachoAberto, setModalDespachoAberto] = useState<boolean>(false);
  const [entregadorNomeDespacho, setEntregadorNomeDespacho] = useState<string>('');
  const [contatoEntregadorDespacho, setContatoEntregadorDespacho] = useState<string>('');
  const [codigoRastreioDespacho, setCodigoRastreioDespacho] = useState<string>('');
  const [linkRastreioDespacho, setLinkRastreioDespacho] = useState<string>('');
  const [pinEntregaDespacho, setPinEntregaDespacho] = useState<string>('');
  const [nomeAppDespacho, setNomeAppDespacho] = useState<string>('Uber');
  const [servicoCorreiosDespacho, setServicoCorreiosDespacho] = useState<'PAC' | 'SEDEX'>('SEDEX');
  const [nomeTransportadoraDespacho, setNomeTransportadoraDespacho] = useState<string>('');
  const [despachando, setDespachando] = useState<boolean>(false);
  const [despachandoPedidoId, setDespachandoPedidoId] = useState<string | null>(null);
  const [despachandoMensagem, setDespachandoMensagem] = useState<string>('Solicitando motorista Uber Direct... Por favor, aguarde.');
  const [pedidoParaDespacho, setPedidoParaDespacho] = useState<Pedido | null>(null);
  const [modalContingenciaAberto, setModalContingenciaAberto] = useState<boolean>(false);
  const [executandoContingencia, setExecutandoContingencia] = useState<boolean>(false);
  const [entregaPedido, setEntregaPedido] = useState<PedidoEntrega | null>(null);
  const [agendamentosPedido, setAgendamentosPedido] = useState<AgendamentoServico[]>([]);

  const resolverProvedorEntrega = (
    pedido: Pedido | null,
    entregaState?: PedidoEntrega | null
  ): {
    prov: 'uber' | 'melhor_envio' | 'frete_proprio' | 'retirada_loja';
    provNome: string;
    pe: PedidoEntrega | null;
    rawPe: any;
    isRetirada: boolean;
  } => {
    if (!pedido) {
      return {
        prov: 'frete_proprio',
        provNome: 'Frete Próprio / Entrega Local',
        pe: null,
        rawPe: null,
        isRetirada: false
      };
    }

    const rawPe = entregaState || (pedido as any).pedido_entregas || pedido.pedido_entrega;
    const pe: PedidoEntrega | null = Array.isArray(rawPe) ? (rawPe[0] || null) : (rawPe || null);

    const meta = (pedido as any)?.metadados || {};
    const metaProvedor = String(meta.provedor_frete || '').toLowerCase();
    const metaTransp = String(meta.transportadora_nome || '').trim();
    const metaTipo = String(meta.tipo_atendimento || '').toLowerCase();

    const diretoProvedor = String((pedido as any)?.entrega_provedor || '').toLowerCase();
    const diretoTransp = String(
      (pedido as any)?.transportadora_nome ||
      (pedido as any)?.forma_entrega_nome ||
      (pedido as any)?.forma_entrega?.nome ||
      ''
    ).trim();

    const peProvedor = String(pe?.provedor || '').toLowerCase();
    const peTransp = String(pe?.transportadora_nome || '').trim();
    const peTipo = String(pe?.tipo_atendimento || '').toLowerCase();

    const textoConsolidado = `${metaProvedor} ${metaTransp} ${diretoProvedor} ${diretoTransp} ${peProvedor} ${peTransp} ${pedido.endereco_entrega || ''} ${pedido.observacoes || ''}`.toLowerCase();

    const isRetirada =
      ehPedidoRetiradaLoja(pedido as any, pe as any) ||
      (!pe &&
        (ehPedidoRetiradaOuSemEntregaExterna(pedido, null) ||
          metaTipo === 'retirada' ||
          diretoProvedor === 'retirada_loja' ||
          textoConsolidado.includes('retirada na loja') ||
          textoConsolidado.includes('retirada')));

    let prov: 'uber' | 'melhor_envio' | 'frete_proprio' | 'retirada_loja' = 'frete_proprio';
    let provNome = 'Frete Próprio / Entrega Local';

    const temTransportadoraManualCadastrada = Boolean(pe?.transportadora_id);

    const ehMelhorEnvio =
      peProvedor === 'melhor_envio' ||
      metaProvedor === 'melhor_envio' ||
      diretoProvedor === 'melhor_envio' ||
      textoConsolidado.includes('melhor envio') ||
      textoConsolidado.includes('melhorenvio') ||
      Boolean(meta.melhor_envio_order_id) ||
      (!temTransportadoraManualCadastrada && (
        textoConsolidado.includes('jadlog') ||
        textoConsolidado.includes('.package') ||
        textoConsolidado.includes('.com')
      ));

    const nomeApp = (pedido as any)?.nome_app || pe?.nome_app || (pedido as any)?.metadados?.nome_app;
    const ehUber =
      !ehMelhorEnvio &&
      (peProvedor === 'uber' ||
      metaProvedor === 'uber' ||
      diretoProvedor === 'uber' ||
      peTransp.toLowerCase().includes('uber') ||
      metaTransp.toLowerCase().includes('uber') ||
      diretoTransp.toLowerCase().includes('uber') ||
      String(nomeApp || '').toLowerCase().includes('uber') ||
      textoConsolidado.includes('uber direct') ||
      textoConsolidado.includes('uber flash') ||
      textoConsolidado.includes('uber'));

    const ehAppEntrega =
      !ehUber &&
      (pe?.tipo_operacao === 'app_entrega' ||
      (pedido as any)?.tipo_operacao === 'app_entrega' ||
      Boolean(pe?.app_entrega_id) ||
      Boolean(nomeApp));

    const ehTransportadoraPrivada =
      !ehMelhorEnvio &&
      !ehUber &&
      (temTransportadoraManualCadastrada ||
      ((pe?.tipo_operacao === 'transportadora' || (pedido as any)?.tipo_operacao === 'transportadora') &&
       (peTransp.toLowerCase().includes('transportadora') || metaTransp.toLowerCase().includes('transportadora') || diretoTransp.toLowerCase().includes('transportadora')) &&
       !textoConsolidado.includes('correios')));

    const servicoCorreios =
      (pedido as any)?.servico_correios ||
      pe?.servico_correios ||
      (textoConsolidado.includes('sedex') && !ehTransportadoraPrivada ? 'SEDEX' : '') ||
      (textoConsolidado.includes('pac') && !ehTransportadoraPrivada ? 'PAC' : '') ||
      (!ehTransportadoraPrivada ? detectarServicoPorCodigo(pe?.codigo_rastreio || pedido.codigo_rastreio) : null);

    const ehCorreios =
      !ehMelhorEnvio &&
      !ehUber &&
      !ehTransportadoraPrivada &&
      (peProvedor === 'correios' ||
      metaProvedor === 'correios' ||
      diretoProvedor === 'correios' ||
      pe?.tipo_operacao === 'correios' ||
      (pedido as any)?.tipo_operacao === 'correios' ||
      peTransp.toLowerCase().includes('correios') ||
      metaTransp.toLowerCase().includes('correios') ||
      diretoTransp.toLowerCase().includes('correios') ||
      Boolean(servicoCorreios));

    if (isRetirada) {
      prov = 'retirada_loja';
      provNome = 'Retirada na Loja';
    } else if (ehMelhorEnvio) {
      prov = 'melhor_envio';
      const transpNomeBase = peTransp || metaTransp || diretoTransp || '';
      if (transpNomeBase && !transpNomeBase.toLowerCase().includes('melhor envio')) {
        provNome = `Melhor Envio (${formatarNomeTransportadora(transpNomeBase)})`;
      } else {
        provNome = transpNomeBase || 'Melhor Envio';
      }
    } else if (ehUber) {
      prov = 'uber';
      provNome = peTransp || metaTransp || diretoTransp || (nomeApp && String(nomeApp).toLowerCase().includes('flash') ? 'Uber Flash' : 'Uber Direct');
    } else if (ehAppEntrega) {
      prov = 'frete_proprio';
      provNome = nomeApp || peTransp || 'App de Entrega';
    } else if (ehTransportadoraPrivada) {
      prov = 'frete_proprio';
      provNome = formatarNomeTransportadora(peTransp || metaTransp || diretoTransp || 'Jadlog');
    } else if (ehCorreios) {
      prov = 'frete_proprio';
      provNome = servicoCorreios ? `Correios (${servicoCorreios})` : 'Correios';
    } else if (
      peProvedor === 'frete_proprio' ||
      metaProvedor === 'frete_proprio' ||
      diretoProvedor === 'frete_proprio'
    ) {
      prov = 'frete_proprio';
      provNome = peTransp || metaTransp || diretoTransp || 'Frete Próprio / Entrega Local';
    } else if (Number(pedido.valor_frete || 0) > 0 || pedido.endereco_entrega) {
      prov = 'frete_proprio';
      provNome = peTransp || metaTransp || diretoTransp || 'Frete Próprio / Entrega Local';
    }

    return { prov, provNome, pe, rawPe, isRetirada };
  };

  // Opções de status permitidas para alteração no pedido selecionado
  const opcoesStatusSelecionado = useMemo(() => {
    const rawPeSel = entregaPedido || (pedidoSelecionado as { pedido_entregas?: PedidoEntrega[] | PedidoEntrega | null } | null)?.pedido_entregas || pedidoSelecionado?.pedido_entrega;
    const peSel = Array.isArray(rawPeSel) ? (rawPeSel[0] || null) : (rawPeSel || null);
    const ehRetirada =
      resolverProvedorEntrega(pedidoSelecionado, peSel).isRetirada ||
      ehPedidoRetiradaOuSemEntregaExterna(pedidoSelecionado, peSel);
    const ehExclusivoServico = ehPedidoExclusivoServico(
      pedidoSelecionado?.itens || pedidoSelecionado?.itens_pedido
    );
    return obterOpcoesStatusAlteracao(loja, pedidoSelecionado?.status, ehRetirada, ehExclusivoServico);
  }, [loja, pedidoSelecionado, entregaPedido]);

  // Modal para capturar CPF/CNPJ do cliente para o Melhor Envio sem travar o lojista
  const [modalCpfClienteAberto, setModalCpfClienteAberto] = useState<boolean>(false);
  const [cpfClienteInput, setCpfClienteInput] = useState<string>('');
  const [salvandoCpfEDespachando, setSalvandoCpfEDespachando] = useState<boolean>(false);
  const [pedidoPendenteDespacho, setPedidoPendenteDespacho] = useState<{ ped: Pedido; entrega: PedidoEntrega } | null>(null);
  const [transportadorasLista, setTransportadorasLista] = useState<Transportadora[]>([]);
  const [linkRastreioEditando, setLinkRastreioEditando] = useState<boolean>(false);
  const [linkRastreioInput, setLinkRastreioInput] = useState<string>('');
  const [salvandoLinkRastreio, setSalvandoLinkRastreio] = useState<boolean>(false);

  useEffect(() => {
    if (loja?.id) {
      ShippingOrchestrator.listarTransportadoras(loja.id)
        .then(setTransportadorasLista)
        .catch(() => {});
    }
  }, [loja?.id]);

  const handleRastrearTransportadora = (ped: Pedido) => {
    const raw = (ped as any).pedido_entregas || ped.pedido_entrega || entregaPedido;
    const pe: PedidoEntrega | null = Array.isArray(raw) ? (raw[0] || null) : (raw || null);
    const codRastreio = (pe?.codigo_rastreio || ped.codigo_rastreio || '').trim();

    if (codRastreio) {
      navigator.clipboard.writeText(codRastreio);
    }

    const transpId = pe?.transportadora_id || (ped as any)?.transportadora_id;
    const transpNome = pe?.transportadora_nome || (ped as any)?.nome_transportadora || (ped as any)?.transportadora_nome || '';

    const transpObj = transportadorasLista.find(t =>
      (transpId && t.id === transpId) ||
      (transpNome && t.nome.toLowerCase() === transpNome.toLowerCase()) ||
      (transpNome && t.nome.toLowerCase().includes('jadlog') && transpNome.toLowerCase().includes('jadlog'))
    );

    let siteUrl = transpObj?.site?.trim() || '';
    if (!siteUrl && (transpNome.toLowerCase().includes('jadlog') || String((ped as any)?.forma_entrega_nome || '').toLowerCase().includes('jadlog'))) {
      siteUrl = 'https://www.jadlog.com.br/jadlog/home';
    }

    if (siteUrl) {
      const urlFinal = siteUrl.startsWith('http://') || siteUrl.startsWith('https://')
        ? siteUrl
        : `https://${siteUrl}`;
      window.open(urlFinal, '_blank', 'noopener,noreferrer');
    } else {
      const termo = transpNome ? `rastreamento ${transpNome}` : 'rastreamento transportadora';
      const busca = `https://www.google.com/search?q=${encodeURIComponent(termo)}`;
      window.open(busca, '_blank', 'noopener,noreferrer');
    }
  };

  useEffect(() => {
    if (pedidoSelecionado) {
      const raw = (pedidoSelecionado as any).pedido_entregas || pedidoSelecionado.pedido_entrega;
      if (raw && (Array.isArray(raw) ? raw.length > 0 : true)) {
        setEntregaPedido(Array.isArray(raw) ? raw[0] : raw);
      } else {
        ShippingOrchestrator.buscarPedidoEntrega(pedidoSelecionado.id).then((entrega) => {
          if (entrega) {
            setEntregaPedido(entrega);
            setPedidoSelecionado((prev) => (prev && prev.id === pedidoSelecionado.id ? { ...prev, pedido_entrega: entrega } : prev));
          }
        });
      }
    } else {
      setEntregaPedido(null);
    }
  }, [pedidoSelecionado?.id]);

  useEffect(() => {
    let ativo = true;
    const pedidoId = pedidoSelecionado?.id;
    const lojaId = loja?.id ? String(loja.id) : '';

    if (!pedidoId || !lojaId) {
      setAgendamentosPedido([]);
      return;
    }

    const itensDoPedido = pedidoSelecionado.itens || pedidoSelecionado.itens_pedido || [];
    const iniciais = filtrarAgendamentosVigentesDoPedido(
      (pedidoSelecionado.agendamentos || []) as Array<AgendamentoServico & AgendamentoReciboInput>,
      itensDoPedido
    );
    setAgendamentosPedido(iniciais);

    agendamentoService
      .buscarAgendamentosVigentesDoPedido(lojaId, pedidoId, itensDoPedido)
      .then((vigentes) => {
        if (ativo) {
          setAgendamentosPedido(vigentes);
        }
      })
      .catch(() => {
        // Mantém fallback em memória caso a consulta falhe
      });

    return () => {
      ativo = false;
    };
  }, [pedidoSelecionado?.id, loja?.id]);

  const [copiado, setCopiado] = useState<boolean>(false);
  const [somAtivo, setSomAtivo] = useState<boolean>(true);
  const [campoOrdenacao, setCampoOrdenacao] = useState<OrdenacaoCampo>('data');
  const [direcaoOrdenacao, setDirecaoOrdenacao] = useState<OrdenacaoDirecao>('desc');

  // Seleciona pedido automaticamente se fornecido via parâmetro na URL (?id=... ou ?numero=...)
  useEffect(() => {
    if (!pedidoIdParam && !numeroPedidoParam) return;

    if (
      pedidoSelecionado &&
      (pedidoSelecionado.id === pedidoIdParam ||
        (numeroPedidoParam && String(pedidoSelecionado.numero_pedido) === String(numeroPedidoParam)))
    ) {
      return;
    }

    if (pedidos.length > 0) {
      const match = pedidos.find(
        (p) =>
          p.id === pedidoIdParam ||
          (numeroPedidoParam && String(p.numero_pedido) === String(numeroPedidoParam))
      );
      if (match) {
        setPedidoSelecionado(match);
        return;
      }
    }

    if (loja?.id && !carregando) {
      let q = supabase
        .from('pedidos')
        .select(`
          *,
          cliente:clientes(*),
          vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
          atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
          itens:itens_pedido(*),
          pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*)),
          pagamentos_previstos:pedidos_pagamentos_previstos(*),
          historico:historico_pedidos(*, usuario:usuarios_loja(*)),
          pedido_entregas(*)
        `)
        .eq('loja_id', loja.id);

      if (pedidoIdParam) {
        q = q.eq('id', pedidoIdParam);
      } else if (numeroPedidoParam) {
        q = q.eq('numero_pedido', Number(numeroPedidoParam));
      }

      q.maybeSingle().then(({ data, error }) => {
        if (!error && data) {
          const rawEntrega = (data as any).pedido_entregas || data.pedido_entrega;
          const pe = Array.isArray(rawEntrega) ? (rawEntrega[0] || null) : (rawEntrega || null);
          setPedidoSelecionado({
            ...data,
            pedido_entrega: pe,
            pedido_entregas: rawEntrega
          } as unknown as Pedido);
        }
      });
    }
  }, [pedidoIdParam, numeroPedidoParam, pedidos, loja?.id, carregando]);

  // Escuta reset de navegação do menu superior
  useEffect(() => {
    const handleMenuNav = (e: any) => {
      if (e.detail?.path === '/orders') {
        setPedidoSelecionado(null);
        if (searchParams.has('id') || searchParams.has('numero') || searchParams.has('origem')) {
          const nextParams = new URLSearchParams(searchParams);
          nextParams.delete('id');
          nextParams.delete('numero');
          nextParams.delete('origem');
          setSearchParams(nextParams, { replace: true });
        }
      }
    };
    window.addEventListener('hubi_navegacao_menu', handleMenuNav);
    return () => window.removeEventListener('hubi_navegacao_menu', handleMenuNav);
  }, [searchParams]);


  const handleSalvarObservacao = async () => {
    if (!pedidoSelecionado || !loja?.id || pedidoSelecionado.status === 'cancelado') return;
    const novoTexto = observacaoTexto.trim() || null;
    if (novoTexto === (pedidoSelecionado.observacoes || null)) return;

    try {
      const { error } = await supabase
        .from('pedidos')
        .update({
          observacoes: novoTexto,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', pedidoSelecionado.id)
        .eq('loja_id', loja.id);

      if (error) throw error;

      setPedidoSelecionado((prev) => (prev ? { ...prev, observacoes: novoTexto } : null));
      setPedidos((prev) =>
        prev.map((p) => (p.id === pedidoSelecionado.id ? { ...p, observacoes: novoTexto } : p))
      );
    } catch (err: any) {
      logger.error('PedidosLista', 'salvar_observacao_pedido', err, { loja_id: loja?.id });
    }
  };

  // Identificação e crítica em tempo real para despacho via Correios (SEDEX / PAC)
  const ehDespachoCorreios = useMemo(() => {
    if (!pedidoSelecionado) return false;
    const opTipo = entregaPedido?.tipo_operacao || (pedidoSelecionado as any)?.tipo_operacao || entregaPedido?.tipo_entrega;
    if (opTipo === 'transportadora' || opTipo === 'motoboy' || opTipo === 'app_entrega' || opTipo === 'retirada') {
      return false;
    }
    const { provNome, pe, prov } = resolverProvedorEntrega(pedidoSelecionado, entregaPedido);
    if (prov === 'melhor_envio' || prov === 'uber') {
      return false;
    }
    if (provNome.toLowerCase().includes('jadlog') || provNome.toLowerCase().includes('transportadora')) {
      return false;
    }
    return (
      opTipo === 'correios' ||
      pe?.tipo_operacao === 'correios' ||
      (pedidoSelecionado as any)?.tipo_operacao === 'correios' ||
      (pe?.provedor as any) === 'correios' ||
      provNome.toLowerCase().includes('correios') ||
      String((pedidoSelecionado as any).forma_entrega_nome || pedidoSelecionado.forma_entrega?.nome || '').toLowerCase().includes('correios') ||
      String(pedidoSelecionado.nome_transportadora || '').toLowerCase().includes('correios') ||
      String(entregaPedido?.transportadora_nome || '').toLowerCase().includes('correios') ||
      Boolean(pedidoSelecionado.servico_correios) ||
      Boolean(pe?.servico_correios)
    );
  }, [pedidoSelecionado, entregaPedido]);

  // Identificação para despacho via Transportadora Privada (Jadlog, etc.)
  const ehDespachoTransportadora = useMemo(() => {
    if (!pedidoSelecionado) return false;
    const opTipo = entregaPedido?.tipo_operacao || (pedidoSelecionado as any)?.tipo_operacao || entregaPedido?.tipo_entrega;
    const { provNome, pe, prov } = resolverProvedorEntrega(pedidoSelecionado, entregaPedido);
    if (prov === 'melhor_envio') return false;
    return (
      opTipo === 'transportadora' ||
      pe?.tipo_operacao === 'transportadora' ||
      Boolean(pe?.transportadora_id) ||
      provNome.toLowerCase().includes('transportadora') ||
      provNome.toLowerCase().includes('jadlog') ||
      String(entregaPedido?.transportadora_nome || pedidoSelecionado.nome_transportadora || '').toLowerCase().includes('jadlog')
    );
  }, [pedidoSelecionado, entregaPedido]);

  const validacaoCorreiosDespacho = useMemo(() => {
    if (!ehDespachoCorreios) {
      return { valido: true, motivo: '', codigoFormatado: codigoRastreioDespacho };
    }
    return validarRastreioCorreios(codigoRastreioDespacho, servicoCorreiosDespacho);
  }, [ehDespachoCorreios, codigoRastreioDespacho, servicoCorreiosDespacho]);

  const resolverStatusPagamento = (pedido: Pedido): StatusPagamento => {
    const temCaderneta = Boolean(
      (pedido as any).eh_venda_caderneta ||
      (pedido as any).eh_pagamento_caderneta ||
      (pedido.pagamentos || []).some(
        (p: any) => p.eh_pagamento_caderneta || p.forma_pagamento?.tipo === 'caderneta' || p.tipo === 'caderneta' || (p.forma_pagamento?.nome || '').toLowerCase().includes('caderneta')
      )
    );
    if (temCaderneta && !pedido.fiado_quitado) {
      return 'caderneta';
    }
    const temFiado = (pedido.pagamentos || []).some(
      (p: any) => p.eh_pagamento_fiado || p.forma_pagamento?.tipo === 'fiado'
    );
    if (temFiado && !pedido.fiado_quitado) {
      return 'fiado';
    }
    if (pedido.status_pagamento === 'aguardando_pesagem') return 'aguardando_pesagem';
    if (pedido.status_pagamento === 'pago') return 'pago';
    if (Number(pedido.saldo_devedor) <= 0 && Number(pedido.valor_pago) > 0) return 'pago';
    if (Number(pedido.valor_pago) > 0 && Number(pedido.saldo_devedor) > 0) return 'parcialmente_pago';
    if (pedido.status_pagamento) return pedido.status_pagamento;
    return 'aguardando_pagamento';
  };

  const extrairHistoricoPedido = (pedido: Pedido): HistoricoItem[] => {
    return extrairHistoricoPedidoConsolidado(pedido);
  };

  const adicionarHistoricoMetadados = (pedido: Pedido | null | undefined, novoStatus: string, usuarioNome?: string): Record<string, any> => {
    const historicoAtual = pedido ? extrairHistoricoPedido(pedido) : [];
    const novoItem: HistoricoItem = {
      status: novoStatus,
      data: new Date().toISOString(),
      usuario: usuarioNome || 'Operador',
      tipo: 'status'
    };

    const historicoAtualizado = [...historicoAtual, novoItem];

    const metaBase = (pedido?.metadados && typeof pedido.metadados === 'object')
      ? { ...pedido.metadados }
      : {};

    metaBase.historico_status = historicoAtualizado;
    return metaBase;
  };

  const carregarPedidos = async (tocarAlerta = false, silencioso = false) => {
    if (!loja?.id) return;
    try {
      const temPedidos = pedidosRef.current.length > 0;
      const deveSilenciar = silencioso || temPedidos || primeiraCargaConcluidaRef.current;

      if (!deveSilenciar) {
        setCarregando(true);
      } else {
        setSincronizandoFundo(true);
      }

      supabase.from('clientes').select('*').eq('loja_id', loja.id).then(({ data }) => {
        if (data) setClientes(data);
      });
      supabase.from('usuarios_loja').select('*').eq('loja_id', loja.id).then(({ data }) => {
        if (data) setUsuarios(data);
      });

      let query = supabase
        .from('pedidos')
        .select(`
          *,
          cliente:clientes(*),
          vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
          atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
          itens:itens_pedido(*),
          pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*)),
          pagamentos_previstos:pedidos_pagamentos_previstos(*),
          historico:historico_pedidos(*, usuario:usuarios_loja(*)),
          pedido_entregas(*)
        `)
        .eq('loja_id', loja.id);

      if (usuario && !permissions.podeVerTransacoesOutros) {
        query = query.eq('vendedor_id', usuario.id);
      }

      let { data, error } = await query.order('criado_em', { ascending: false });

      // Fallback retrocompatível se a tabela historico_pedidos ainda não tiver sido criada no Supabase
      if (error && (error.message?.includes('historico_pedidos') || error.code === 'PGRST200')) {
        let fallbackQuery = supabase
          .from('pedidos')
          .select(`
            *,
            cliente:clientes(*),
            vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
            atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
            itens:itens_pedido(*),
            pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*)),
            pedido_entregas(*)
          `)
          .eq('loja_id', loja.id);

        if (usuario && !permissions.podeVerTransacoesOutros) {
          fallbackQuery = fallbackQuery.eq('vendedor_id', usuario.id);
        }
        const fallbackRes = await fallbackQuery.order('criado_em', { ascending: false });
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) throw error;
      if (data) {
        // Sincronizar pedidos com fiado vencido não quitado que ainda não estejam com status 'vencido'
        const pedidosVencidosParaAtualizar = (data as any[]).filter((p: any) => {
          if (p.status === 'concluido' || p.status === 'cancelado' || p.status === 'vencido') return false;
          const temFiado = (p.pagamentos || []).some((pag: any) => pag.eh_pagamento_fiado || pag.forma_pagamento?.tipo === 'fiado');
          return temFiado && !p.fiado_quitado && obterInfoVencimentoFiado(p).estaVencido;
        });

        if (pedidosVencidosParaAtualizar.length > 0 && loja?.id) {
          const ids = pedidosVencidosParaAtualizar.map(p => p.id);
          supabase
            .from('pedidos')
            .update({ status: 'vencido', atualizado_em: new Date().toISOString() })
            .in('id', ids)
            .eq('loja_id', loja.id)
            .then(() => {});
          
          // Refletir imediatamente no estado em memória
          data.forEach((p: any) => {
            if (ids.includes(p.id)) {
              p.status = 'vencido';
            }
          });
        }

        const pedidosNormalizados = (data as any[]).map((p: any) => {
          const rawEntrega = p.pedido_entregas || p.pedido_entrega;
          const pe = Array.isArray(rawEntrega) ? (rawEntrega[0] || null) : (rawEntrega || null);
          return {
            ...p,
            pedido_entrega: pe,
            pedido_entregas: rawEntrega
          };
        });

        // Sincronizar pedidos de entrega pagos/fiado que ficaram como 'confirmado' para 'aguardando_envio' (nunca retirada nem serviços exclusivos)
        const pedidosEntregaParaAguardando = (pedidosNormalizados as any[]).filter((p: any) => {
          if (p.status !== 'confirmado') return false;
          if (ehPedidoExclusivoServico(p.itens || p.itens_pedido)) return false;
          const statusPag = resolverStatusPagamento(p);
          const estaPago = statusPag === 'pago' || statusPag === 'fiado' || statusPag === 'caderneta';
          if (!estaPago) return false;
          const rawEntregaP = p.pedido_entregas || p.pedido_entrega;
          const peP = Array.isArray(rawEntregaP) ? (rawEntregaP[0] || null) : (rawEntregaP || null);
          const { isRetirada } = resolverProvedorEntrega(p, peP);
          if (isRetirada || ehPedidoRetiradaLoja(p, peP) || ehPedidoRetiradaOuSemEntregaExterna(p, peP)) return false;
          const temEntregaExterna =
            Boolean(peP && peP.tipo_atendimento !== 'retirada' && peP.provedor !== 'retirada_loja') ||
            Boolean(Number(p.valor_frete || 0) > 0 || p.forma_entrega_id || p.nome_transportadora);
          return temEntregaExterna;
        });

        if (pedidosEntregaParaAguardando.length > 0 && loja?.id) {
          const idsEntrega = pedidosEntregaParaAguardando.map(p => p.id);
          supabase
            .from('pedidos')
            .update({ status: 'aguardando_envio', atualizado_em: new Date().toISOString() })
            .in('id', idsEntrega)
            .eq('loja_id', loja.id)
            .then(() => {});

          const pedidosSemBaixa = pedidosEntregaParaAguardando.filter((p: any) => p.estoque_baixado !== true);
          if (pedidosSemBaixa.length > 0) {
            void Promise.allSettled(
              pedidosSemBaixa.map(async (p: any) => {
                const resBaixa = await EstoquePedidoService.baixarEstoquePedido({
                  pedidoId: p.id,
                  lojaId: loja.id,
                  usuarioId: usuario?.id || null,
                  itens: p.itens || p.itens_pedido
                });
                if (resBaixa.estoqueBaixado) {
                  setPedidos((prev) => {
                    const atualizados = prev.map((item) =>
                      item.id === p.id ? { ...item, estoque_baixado: true } : item
                    );
                    pedidosRef.current = atualizados;
                    return atualizados;
                  });
                }
              })
            );
          }

          pedidosNormalizados.forEach((p: any) => {
            if (idsEntrega.includes(p.id)) {
              p.status = 'aguardando_envio';
            }
          });
        }

        pedidosRef.current = pedidosNormalizados as unknown as Pedido[];
        setPedidos(pedidosNormalizados as unknown as Pedido[]);
        setPedidoSelecionado((prev) => {
          if (!prev) return null;
          const atualizado = pedidosNormalizados.find((p: any) => p.id === prev.id);
          return atualizado ? (atualizado as unknown as Pedido) : prev;
        });

        // Sincronização automática em segundo plano para pedidos enviados
        const temPedidosEnviados = (pedidosNormalizados as any[]).some((p: any) => p.status === 'enviado');
        if (temPedidosEnviados && loja?.id) {
          const chaveThrottle = `hubi_ultimo_sync_rastreio_${loja.id}`;
          const ultimoSync = sessionStorage.getItem(chaveThrottle);
          const agoraTs = Date.now();
          if (!ultimoSync || agoraTs - parseInt(ultimoSync, 10) > 600000) {
            sessionStorage.setItem(chaveThrottle, String(agoraTs));
            MelhorEnvioService.sincronizarRastreiosPendentes(loja.id).then((res) => {
              if (res.atualizados_para_entregue > 0) {
                carregarPedidos(false, true);
              }
            }).catch(() => {});
          }
        }

        if (tocarAlerta && somAtivo) {
          audioService.playNewOrderSound();
        }
      }
    } catch (err) {
      logger.error('PedidosLista', 'buscar_pedidos', err, { loja_id: loja?.id });
    } finally {
      primeiraCargaConcluidaRef.current = true;
      setCarregando(false);
      setSincronizandoFundo(false);
    }
  };

  useEffect(() => {
    carregarPedidos();

    if (loja?.id) {
      const canalNome = `pedidos_lista_realtime_${loja.id}_${Math.random().toString(36).substring(2, 9)}`;
      const channel = supabase
        .channel(canalNome)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pedidos', filter: `loja_id=eq.${loja.id}` },
          (payload) => {
            if (usuario && !permissions.podeVerTransacoesOutros && (payload.new as any)?.vendedor_id !== usuario.id) {
              return;
            }
            const isNovo = payload.eventType === 'INSERT';
            carregarPedidos(isNovo, true);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pedido_entregas', filter: `loja_id=eq.${loja.id}` },
          () => {
            carregarPedidos(false, true);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pagamentos_pedido', filter: `loja_id=eq.${loja.id}` },
          () => {
            carregarPedidos(false, true);
          }
        )
        .subscribe();

      // Recarrega imediatamente quando o operador retorna à aba ou desbloqueia a tela
      const handleVisibilidadeOuFoco = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          carregarPedidos(false, true);
        }
      };
      window.addEventListener('focus', handleVisibilidadeOuFoco);
      document.addEventListener('visibilitychange', handleVisibilidadeOuFoco);

      // Polling de salvaguarda periódico (25s) para monitorar entregas em tempo real sem depender apenas de WebSockets
      const intervalId = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          carregarPedidos(false, true);
        }
      }, 25000);

      return () => {
        supabase.removeChannel(channel);
        window.removeEventListener('focus', handleVisibilidadeOuFoco);
        document.removeEventListener('visibilitychange', handleVisibilidadeOuFoco);
        clearInterval(intervalId);
      };
    }
  }, [loja?.id, usuario?.id, somAtivo, permissions.podeVerTransacoesOutros]);

  useEffect(() => {
    if (pedidoSelecionado) {
      const obsLimpa = extrairObservacaoLimpa(pedidoSelecionado.observacoes);
      setObservacaoTexto(obsLimpa);
      setValorRecebidoConclusao(Number(pedidoSelecionado.valor_total || 0).toFixed(2));
      setNovoDescontoValor(Number(pedidoSelecionado.valor_desconto || 0).toFixed(2));
    }
  }, [pedidoSelecionado]);

  const handleConsultarProduto = async (item: ItemPedido) => {
    try {
      if (item.produto_id) {
        const { data, error } = await supabase
          .from('produtos')
          .select('*, categoria:categorias!categoria_id(*), variacoes:variacoes_produto(*)')
          .eq('id', item.produto_id)
          .single();

        if (!error && data) {
          setProdutoDetalhesModal(data as Produto);
        }
      }
    } catch (err) {
      logger.error('PedidosLista', 'buscar_detalhes_produto', err, { loja_id: loja?.id });
    }
  };

  const atualizarStatus = async (
    pedidoId: string,
    novoStatus: StatusPedido,
    motivoCancelamento?: string,
    acaoConclusaoDireta: boolean = false
  ) => {
    const pedidosSnapshot = pedidos;
    const pedidoSelecionadoSnapshot = pedidoSelecionado;
    const agendamentosSnapshot = agendamentosPedido;
    let estadoOtimistaAplicado = false;

    try {
      const pedAlvo = pedidos.find((p) => p.id === pedidoId) || pedidoSelecionado;
      if (!pedAlvo) return;

      if (pedAlvo.status === 'cancelado') {
        mostrarAviso('Pedidos cancelados são estritamente somente leitura e não podem ter seu status alterado.', 'Ação Bloqueada');
        return;
      }

      if (pedAlvo.status === 'concluido' && novoStatus !== 'cancelado') {
        mostrarAviso('Pedidos já concluídos (Vendas) são definitivos e não podem ter seu status alterado, exceto por cancelamento da venda.', 'Ação Bloqueada');
        return;
      }

      // Validação estrita: não permitir alterar para status desativados nas configurações da loja
      if (!isStatusPedidoAtivo(novoStatus, loja) && pedAlvo.status !== novoStatus) {
        mostrarAviso(
          `O status "${ROTULOS_STATUS_PEDIDO[novoStatus] || novoStatus}" está desativado em Configurações > Pedidos e Vendas.`,
          'Status Desativado'
        );
        return;
      }

      // Validação da quitação / condição financeira
      const saldoDevedor = Number(pedAlvo.saldo_devedor ?? (Number(pedAlvo.valor_total || 0) - Number(pedAlvo.valor_pago || 0)));
      const temFiadoValido = (pedAlvo.pagamentos || []).some(
        (p: any) => p.eh_pagamento_fiado || p.forma_pagamento?.tipo === 'fiado' || p.forma_pagamento?.tipo === 'caderneta'
      );
      const estaQuitadoOuFiado =
        pedAlvo.status_pagamento === 'pago' ||
        pedAlvo.status_pagamento === 'caderneta' ||
        pedAlvo.status_pagamento === 'fiado' ||
        Boolean((pedAlvo as any).eh_venda_caderneta) ||
        Boolean((pedAlvo as any).eh_venda_fiado) ||
        saldoDevedor <= 0.009 ||
        temFiadoValido;

      const infoProvedor = resolverProvedorEntrega(pedAlvo, entregaPedido);
      const ehRetirada =
        infoProvedor.isRetirada ||
        infoProvedor.prov === 'retirada_loja' ||
        (pedAlvo as { tipo_atendimento?: string }).tipo_atendimento === 'retirada' ||
        (pedAlvo as { tipo_entrega?: string }).tipo_entrega === 'retirada' ||
        pedAlvo.forma_entrega?.tipo === 'retirada';

      let itensPedidoAlvo = pedAlvo.itens || pedAlvo.itens_pedido || [];
      if (itensPedidoAlvo.length === 0) {
        const { data: itensDb } = await supabase
          .from('itens_pedido')
          .select('id, tipo_item, produto_id, quantidade')
          .eq('pedido_id', pedAlvo.id);
        if (itensDb && itensDb.length > 0) {
          itensPedidoAlvo = itensDb as ItemPedido[];
        }
      }
      const pedExclusivoServico = ehPedidoExclusivoServico(itensPedidoAlvo);

      const statusEnvioAtual = String(infoProvedor.pe?.status_envio || '').toLowerCase();
      const temDespachoExternoPendente =
        !ehRetirada &&
        !pedExclusivoServico &&
        (infoProvedor.prov === 'uber' || infoProvedor.prov === 'melhor_envio') &&
        statusEnvioAtual !== 'entregue' &&
        statusEnvioAtual !== 'cancelado';

      const permitirConclusaoDireta =
        novoStatus === 'concluido' &&
        Boolean(
          acaoConclusaoDireta ||
            ehRetirada ||
            pedExclusivoServico ||
            !temDespachoExternoPendente ||
            pedAlvo.status_pagamento === 'pago'
        );

      const validacaoCiclo = validarTransicaoStatusPedido(
        pedAlvo.status,
        novoStatus,
        estaQuitadoOuFiado,
        ehRetirada,
        loja,
        pedAlvo.status_pagamento,
        pedExclusivoServico,
        permitirConclusaoDireta
      );
      if (!validacaoCiclo.permitido) {
        if (validacaoCiclo.requerPagamento) {
          setPedidoReceberModal(pedAlvo);
          setConcluirAposReceber(false);
        }
        mostrarAviso(validacaoCiclo.motivo || 'Transição de status não permitida.', 'Ação Bloqueada');
        return;
      }

      // Validação estrita para Correios: não permite confirmar envio sem código válido
      if (novoStatus === 'enviado') {
        const { pe, provNome } = resolverProvedorEntrega(pedAlvo, entregaPedido);
        const ehPedCorreios =
          pe?.tipo_operacao === 'correios' ||
          (pedAlvo as any)?.tipo_operacao === 'correios' ||
          (pe?.provedor as any) === 'correios' ||
          provNome.toLowerCase().includes('correios') ||
          String((pedAlvo as any).forma_entrega_nome || pedAlvo.forma_entrega?.nome || '').toLowerCase().includes('correios') ||
          String(pedAlvo.nome_transportadora || '').toLowerCase().includes('correios') ||
          Boolean(pedAlvo.servico_correios);

        if (ehPedCorreios) {
          const rastreioAtual = pedAlvo.codigo_rastreio || pe?.codigo_rastreio;
          const servicoAtual = pedAlvo.servico_correios || pe?.servico_correios || 'SEDEX';
          const validacao = validarRastreioCorreios(rastreioAtual, servicoAtual);

          if (!validacao.valido) {
            handleDespacharPedido(pedAlvo);
            mostrarAviso(
              'Para despachar pedidos via Correios, é obrigatório selecionar o serviço (SEDEX ou PAC) e informar o código de rastreamento válido.',
              'Código de Rastreamento Obrigatório'
            );
            return;
          }
        }
      }

      // Limpar tag legada e metadados de cliente em observações caso ainda existam
      let obsLimpa = extrairObservacaoLimpa(pedAlvo?.observacoes);

      const lojaTenantId = loja?.id || pedAlvo.loja_id;
      const dataIsoAlteracao = new Date().toISOString();
      const observacoesAtualizadas = motivoCancelamento
        ? `[Cancelado] ${motivoCancelamento}`
        : (obsLimpa || null);

      const updatePayload: Record<string, unknown> = {
        status: novoStatus,
        observacoes: observacoesAtualizadas,
        atualizado_por: usuario?.id || null,
        atualizado_em: dataIsoAlteracao
      };
      if (motivoCancelamento) {
        updatePayload.motivo_cancelamento = motivoCancelamento;
      }

      const { error } = await supabase
        .from('pedidos')
        .update(updatePayload)
        .eq('id', pedidoId)
        .eq('loja_id', lojaTenantId);

      if (error) throw error;

      // Helper para disparo de notificação WhatsApp não-bloqueante
      const agendarNotificacaoWhatsApp = (): Promise<unknown> | null => {
        if (!loja?.id || !pedAlvo) return null;
        const foneCli = String(
          pedAlvo.cliente?.whatsapp ||
            pedAlvo.cliente?.telefone ||
            (pedAlvo as { telefone_cliente?: string }).telefone_cliente ||
            ''
        ).trim();
        if (!foneCli) return null;

        const formatarNomeAmigavel = (nome?: string | null): string => {
          const limpo = String(nome || '').trim().replace(/\s+/g, ' ');
          if (!limpo) return '';
          const preposicoes = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
          return limpo
            .toLowerCase()
            .split(' ')
            .map((parte, idx) =>
              idx > 0 && preposicoes.has(parte)
                ? parte
                : parte.charAt(0).toUpperCase() + parte.slice(1)
            )
            .join(' ');
        };

        const rotuloStatus = ROTULOS_STATUS_PEDIDO[novoStatus] || novoStatus;
        const numPed = pedAlvo.numero_pedido || pedidoId.slice(0, 6);
        const nomeLojaWpp = loja.nome_fantasia || 'Rubi';
        const nomeClienteFmt = formatarNomeAmigavel(
          pedAlvo.cliente?.nome ||
            (pedAlvo as { cliente_nome_avulso?: string | null }).cliente_nome_avulso
        );
        const saudacaoCliente = `Olá${nomeClienteFmt ? `, *${nomeClienteFmt}*` : ''}`;

        const eventoGatilhoStatus: EventoGatilhoWhatsapp =
          novoStatus === 'pronto_para_retirar'
            ? 'pedido_pronto_retirada'
            : (novoStatus as string) === 'entregue' || novoStatus === 'concluido'
            ? 'pedido_entregue_concluido'
            : 'status_andamento_pedido';

        const ehExclusivoServico = ehPedidoExclusivoServico(
          pedAlvo.itens || pedAlvo.itens_pedido
        );

        const msgStatus =
          eventoGatilhoStatus === 'pedido_entregue_concluido'
            ? ehExclusivoServico
              ? `${saudacaoCliente}! ✨\n\nMuito obrigado pela sua presença e confiança na *${nomeLojaWpp}*! Foi um prazer cuidar de você.\n\nEsperamos que tenha gostado do resultado e estaremos sempre de portas abertas para te receber novamente! 💚`
              : `${saudacaoCliente}! 💚\n\nSeu pedido *#${numPed}* na *${nomeLojaWpp}* foi entregue e concluído!\n\nMuito obrigado pela sua preferência e confiança. Esperamos que aproveite bastante — sempre que precisar, estamos por aqui! ✨`
            : `${saudacaoCliente}! 🛍️\nO status do seu pedido *#${numPed}* na loja *${nomeLojaWpp}* foi atualizado para: *${rotuloStatus}*.`;

        return whatsappWalletService
          .dispararNotificacaoHibrida({
            lojaId: loja.id,
            loja,
            telefoneDestino: foneCli,
            mensagem: msgStatus,
            eventoGatilho: eventoGatilhoStatus,
            pedidoId,
            clienteId: pedAlvo.cliente_id || pedAlvo.cliente?.id || null,
            usuarioId: usuario?.id || null,
          })
          .catch(() => null);
      };

      // Caminho rápido (< 300ms): atualiza estado local + bipe sonoro logo após o UPDATE principal e move tarefas secundárias para background
      if (novoStatus !== 'cancelado') {
        const ehConclusaoOuEntrega = novoStatus === 'concluido' || (novoStatus as string) === 'entregue';
        const estoqueJaBaixado = Boolean(pedAlvo.estoque_baixado);

        estadoOtimistaAplicado = true;
        setPedidos((prev) => {
          const atualizados = prev.map((p) => {
            if (p.id !== pedidoId) return p;
            const peAtual = p.pedido_entrega
              ? {
                  ...p.pedido_entrega,
                  ...(ehConclusaoOuEntrega ? { status_envio: 'entregue' } : {})
                }
              : p.pedido_entrega;
            return {
              ...p,
              status: novoStatus,
              estoque_baixado: estoqueJaBaixado,
              observacoes: observacoesAtualizadas,
              atualizado_em: dataIsoAlteracao,
              ...(peAtual ? { pedido_entrega: peAtual } : {})
            };
          });
          pedidosRef.current = atualizados;
          return atualizados;
        });

        if (pedidoSelecionado?.id === pedidoId) {
          if (novoStatus === 'concluido') {
            setPedidoSelecionado(null);
            setAgendamentosPedido((prev) =>
              prev.map((ag) =>
                ag.status_agendamento === 'agendado' ||
                ag.status_agendamento === 'confirmado' ||
                ag.status_agendamento === 'em_atendimento'
                  ? { ...ag, status_agendamento: 'concluido', atualizado_em: dataIsoAlteracao }
                  : ag
              )
            );
          } else {
            setPedidoSelecionado((prev) =>
              prev
                ? {
                    ...prev,
                    status: novoStatus,
                    estoque_baixado: estoqueJaBaixado,
                    observacoes: observacoesAtualizadas,
                    atualizado_em: dataIsoAlteracao
                  }
                : null
            );
          }
        }

        audioService.playBeep();

        const tarefasBackground: Promise<unknown>[] = [];

        if (ehConclusaoOuEntrega && lojaTenantId) {
          tarefasBackground.push(
            (async () => {
              try {
                // Baixa manual explícita ('entregue') sempre promove; conclusão automática ('concluido')
                // só promove despachado -> entregue em entregas locais (frota própria / apps imediatos).
                if (novoStatus === 'entregue') {
                  const { error: errEntrega } = await supabase
                    .from('pedido_entregas')
                    .update({
                      status_envio: 'entregue',
                      entregue_em: dataIsoAlteracao,
                      atualizado_em: dataIsoAlteracao
                    })
                    .eq('pedido_id', pedidoId)
                    .neq('status_envio', 'entregue');
                  if (errEntrega) {
                    console.warn('Aviso ao atualizar status_envio em pedido_entregas:', errEntrega.message || errEntrega.code);
                  }
                  return;
                }

                let peAtual: Partial<PedidoEntrega> | null = pedAlvo?.pedido_entrega || null;
                if (!peAtual) {
                  const { data: peDb } = await supabase
                    .from('pedido_entregas')
                    .select('id, pedido_id, tipo_atendimento, provedor, tipo_operacao, transportadora_nome, nome_transportadora, servico_codigo, servico_correios, codigo_rastreio, status_envio')
                    .eq('pedido_id', pedidoId)
                    .limit(1)
                    .maybeSingle();
                  peAtual = peDb || null;
                }

                if (
                  peAtual &&
                  String(peAtual.status_envio || '').toLowerCase() === 'despachado' &&
                  ehEntregaLocalBaixaAutomatica(peAtual, pedAlvo)
                ) {
                  const { error: errEntrega } = await supabase
                    .from('pedido_entregas')
                    .update({
                      status_envio: 'entregue',
                      entregue_em: dataIsoAlteracao,
                      atualizado_em: dataIsoAlteracao
                    })
                    .eq('pedido_id', pedidoId)
                    .eq('status_envio', 'despachado');
                  if (errEntrega) {
                    console.warn('Aviso ao atualizar status_envio em pedido_entregas:', errEntrega.message || errEntrega.code);
                  }
                }
              } catch (errEntrega) {
                console.warn('Aviso ao atualizar status_envio em pedido_entregas:', errEntrega);
              }
            })()
          );
        }

        if (novoStatus === 'concluido' && loja?.id) {
          tarefasBackground.push(
            (async () => {
              try {
                await supabase
                  .from('agendamentos_servicos')
                  .update({
                    status_agendamento: 'concluido',
                    atualizado_em: dataIsoAlteracao
                  })
                  .eq('loja_id', String(loja.id))
                  .eq('pedido_id', pedidoId)
                  .in('status_agendamento', ['agendado', 'confirmado', 'em_atendimento', 'aguardando_alocacao_gerencia']);

                const { data: agsVinculados } = await supabase
                  .from('agendamentos_servicos')
                  .select('id')
                  .eq('loja_id', String(loja.id))
                  .eq('pedido_id', pedidoId);
                const agIds = (agsVinculados || []).map((a: { id: string }) => a.id).filter(Boolean);
                if (agIds.length > 0) {
                  await supabase
                    .from('agendamento_alocacoes_equipe')
                    .update({ status_alocacao: 'concluido' })
                    .eq('loja_id', String(loja.id))
                    .in('agendamento_id', agIds)
                    .not('status_alocacao', 'in', '(concluido,cancelado)');
                }
              } catch (errAg) {
                console.warn('Aviso ao sincronizar agendamentos_servicos/alocações na conclusão do pedido:', errAg);
              }
            })()
          );
        }

        if (loja?.id) {
          const rotulo = ROTULOS_STATUS_PEDIDO[novoStatus] || novoStatus;
          const descHist = `Status alterado para ${rotulo} por ${usuario?.nome_completo || 'Operador'}`;
          tarefasBackground.push(
            (async () => {
              try {
                await supabase.from('historico_pedidos').insert({
                  loja_id: loja.id,
                  pedido_id: pedidoId,
                  usuario_id: usuario?.id || null,
                  tipo_evento: novoStatus === 'concluido' ? 'concluido' : 'status_alterado',
                  status_anterior: pedAlvo?.status || null,
                  status_novo: novoStatus,
                  descricao: descHist,
                  motivo: motivoCancelamento || descHist,
                  criado_em: dataIsoAlteracao
                });
              } catch (errHist) {
                console.warn('Aviso ao registrar historico_pedidos:', errHist);
              }
            })()
          );
        }

        // Baixa de estoque idempotente em segundo plano APENAS se ainda não foi baixado
        if (loja?.id && STATUS_QUE_BAIXAM_ESTOQUE.includes(novoStatus) && pedAlvo.estoque_baixado !== true) {
          tarefasBackground.push(
            (async () => {
              try {
                const resBaixa = await EstoquePedidoService.baixarEstoquePedido({
                  pedidoId,
                  lojaId: loja.id,
                  usuarioId: usuario?.id || null,
                  itens: pedAlvo.itens || pedAlvo.itens_pedido
                });
                if (resBaixa.estoqueBaixado) {
                  setPedidos((prev) => {
                    const atualizados = prev.map((p) =>
                      p.id === pedidoId ? { ...p, estoque_baixado: true } : p
                    );
                    pedidosRef.current = atualizados;
                    return atualizados;
                  });
                  setPedidoSelecionado((prev) =>
                    prev && prev.id === pedidoId ? { ...prev, estoque_baixado: true } : prev
                  );
                }
              } catch (errBaixaEstoque) {
                console.warn('Aviso ao baixar estoque do pedido:', errBaixaEstoque);
              }
            })()
          );
        }

        const promiseWpp = agendarNotificacaoWhatsApp();
        if (promiseWpp) {
          tarefasBackground.push(promiseWpp);
        }

        if (tarefasBackground.length > 0) {
          void Promise.allSettled(tarefasBackground);
        }
        return;
      }

      if (loja?.id) {
        try {
          const descHist = motivoCancelamento
            ? `Pedido cancelado por ${usuario?.nome_completo || 'Operador'}. Motivo: ${motivoCancelamento}`
            : `Status alterado para Cancelado por ${usuario?.nome_completo || 'Operador'}`;

          await supabase.from('historico_pedidos').insert({
            loja_id: loja.id,
            pedido_id: pedidoId,
            usuario_id: usuario?.id || null,
            tipo_evento: 'cancelado',
            status_anterior: pedAlvo?.status || null,
            status_novo: novoStatus,
            descricao: descHist,
            motivo: motivoCancelamento || descHist,
            criado_em: dataIsoAlteracao
          });
        } catch (errHist) {
          console.warn('Aviso ao registrar historico_pedidos:', errHist);
        }
      }

      // Se o pedido cancelado continha fiado não quitado, estornar o saldo devedor e devolver o limite de crédito do cliente
      if (novoStatus === 'cancelado' && pedAlvo?.cliente_id && !pedAlvo.fiado_quitado) {
        const fiadoDoPedido = (pedAlvo.pagamentos || [])
          .filter((p: any) => (p.eh_pagamento_fiado || p.forma_pagamento?.tipo === 'fiado') && !p.fiado_quitado)
          .reduce((sum: number, p: any) => sum + Number(p.valor || 0), 0);

        if (fiadoDoPedido > 0 && (loja?.id || pedAlvo.loja_id)) {
          const lojaTenantId = loja?.id || pedAlvo.loja_id;
          try {
            const { data: cliDb } = await supabase
              .from('clientes')
              .select('saldo_devedor_fiado, limite_credito')
              .eq('id', pedAlvo.cliente_id)
              .eq('loja_id', lojaTenantId)
              .single();

            if (cliDb) {
              const novoSaldo = Math.max(0, Number(cliDb.saldo_devedor_fiado || 0) - fiadoDoPedido);
              const novoLimite = Number(cliDb.limite_credito || 0) + fiadoDoPedido;
              await supabase.from('clientes').update({
                saldo_devedor_fiado: novoSaldo,
                limite_credito: novoLimite
              }).eq('id', pedAlvo.cliente_id).eq('loja_id', lojaTenantId);

              setClientes((prev) =>
                prev.map((c) =>
                  c.id === pedAlvo.cliente_id
                    ? { ...c, saldo_devedor_fiado: novoSaldo, limite_credito: novoLimite }
                    : c
                )
              );
            }
          } catch (errEstorno) {
            console.warn('Falha ao estornar fiado do cliente ao cancelar pedido:', errEstorno);
          }
        }
      }

      // 4. Gestão idempotente de estoque (Baixa única ou Estorno no cancelamento)
      let novoEstoqueBaixado = Boolean(pedAlvo.estoque_baixado);
      if (loja?.id) {
        if (novoStatus === 'cancelado') {
          // Gatilho de Estorno: consulta autoritativamente o estado no banco (estoque_baixado === true) e estorna de forma idempotente
          try {
            const resEstorno = await EstoquePedidoService.estornarEstoquePedido({
              pedidoId,
              lojaId: loja.id,
              usuarioId: usuario?.id || null,
              itens: pedAlvo.itens || pedAlvo.itens_pedido
            });
            novoEstoqueBaixado = resEstorno.estoqueBaixado;
          } catch (errEstornoEstoque) {
            console.warn('Aviso ao estornar estoque do pedido cancelado:', errEstornoEstoque);
          }

          // 5. Estorno financeiro e de gaveta de caixa no cancelamento
          try {
            await caixaService.estornarVendaPedido(loja.id, pedidoId, usuario?.id);
          } catch (errEstornoCaixa) {
            console.warn('Falha ao estornar movimentações e transações do caixa:', errEstornoCaixa);
          }

          // 6. Sincronização defensiva de agendamentos de serviços vinculados ao pedido cancelado
          try {
            await agendamentoService.cancelarAgendamentosDoPedido(loja.id, pedidoId, motivoCancelamento);
          } catch (errCancelAg) {
            console.warn('Aviso ao sincronizar cancelamento de agendamentos do pedido:', errCancelAg);
          }

          window.dispatchEvent(
            new CustomEvent('hubi:agenda-atualizada', {
              detail: { lojaId: loja.id, pedidoId, acao: 'cancelado' }
            })
          );
        }
      }

      setPedidos((prev) => {
        const atualizados = prev.map((p) =>
          p.id === pedidoId
            ? { ...p, status: novoStatus, estoque_baixado: novoEstoqueBaixado, observacoes: observacoesAtualizadas }
            : p
        );
        pedidosRef.current = atualizados;
        return atualizados;
      });

      const promiseWppCancelamento = agendarNotificacaoWhatsApp();
      if (promiseWppCancelamento) {
        void promiseWppCancelamento;
      }

      if (pedidoSelecionado && pedidoSelecionado.id === pedidoId) {
        if (novoStatus === 'cancelado') {
          setAgendamentosPedido([]);
        }
        setPedidoSelecionado((prev) =>
          prev
            ? { ...prev, status: novoStatus, estoque_baixado: novoEstoqueBaixado, observacoes: observacoesAtualizadas }
            : null
        );
      }

      audioService.playBeep();
    } catch (err: unknown) {
      if (estadoOtimistaAplicado) {
        setPedidos(pedidosSnapshot);
        pedidosRef.current = pedidosSnapshot;
        setPedidoSelecionado(pedidoSelecionadoSnapshot);
        setAgendamentosPedido(agendamentosSnapshot);
      }
      logger.error('PedidosLista', 'atualizar_status_pedido', err, { loja_id: loja?.id });
      mostrarErro('Não foi possível atualizar o status do pedido. Verifique sua conexão e tente novamente.');
    }
  };

  const handleDespacharPedido = async (pedidoAlvo?: Pedido | React.MouseEvent<any>) => {
    const ped = (pedidoAlvo && typeof pedidoAlvo === 'object' && 'numero_pedido' in pedidoAlvo) ? (pedidoAlvo as Pedido) : pedidoSelecionado;
    if (!ped || !loja?.id || ped.status === 'cancelado') return;

    const statusPagPed = resolverStatusPagamento(ped);
    if (statusPagPed !== 'pago' && statusPagPed !== 'fiado' && statusPagPed !== 'caderneta') {
      mostrarAviso('O pedido só pode ser despachado após a quitação do pagamento.', 'Pagamento Pendente');
      return;
    }

    // Guarda o pedido alvo para despacho manual sem sair da listagem caso chamado da tabela
    setPedidoParaDespacho(ped);
    const foiChamadoDaLista = Boolean(pedidoAlvo && typeof pedidoAlvo === 'object' && 'numero_pedido' in pedidoAlvo);
    if (!foiChamadoDaLista) {
      setPedidoSelecionado(ped);
    }

    const { prov, pe, isRetirada } = resolverProvedorEntrega(ped, ped.id === pedidoSelecionado?.id ? entregaPedido : null);
    const ehRetiradaDespacho =
      isRetirada ||
      prov === 'retirada_loja' ||
      pe?.tipo_atendimento === 'retirada' ||
      pe?.provedor === 'retirada_loja';

    if (ehRetiradaDespacho) {
      await atualizarStatus(ped.id, 'concluido', undefined, true);
      return;
    }

    if (pe) {
      setEntregaPedido(pe);
    } else {
      setEntregaPedido(null);
      ShippingOrchestrator.buscarPedidoEntrega(ped.id).then(res => {
        if (res) setEntregaPedido(res);
      }).catch(() => {});
    }

    // Se for Frete Próprio ou Entrega Manual/Transportadora da Loja, abre modal
    if (prov === 'frete_proprio' || (pe?.provedor === 'frete_proprio' && prov !== 'melhor_envio' && prov !== 'uber')) {
      const servicoDetectado = (ped.servico_correios as any) || (pe?.servico_correios as any) || (detectarServicoPorCodigo(ped.codigo_rastreio || pe?.codigo_rastreio) === 'PAC' ? 'PAC' : 'SEDEX');
      setEntregadorNomeDespacho(ped.entregador_nome || pe?.entregador_nome || '');
      setContatoEntregadorDespacho(ped.contato_entregador || pe?.contato_entregador || '');
      setCodigoRastreioDespacho(ped.codigo_rastreio || pe?.codigo_rastreio || '');
      setLinkRastreioDespacho(ped.link_rastreio || pe?.link_rastreio || '');
      setPinEntregaDespacho(ped.pin_entrega || pe?.pin_entrega || '');
      setNomeAppDespacho(ped.nome_app || pe?.nome_app || '');
      setServicoCorreiosDespacho(servicoDetectado);
      setNomeTransportadoraDespacho(ped.nome_transportadora || pe?.nome_transportadora || pe?.transportadora_nome || '');
      setModalDespachoAberto(true);
      return;
    }

    // Se for Uber Direct ou Melhor Envio, dispara chamada de API integrada
    try {
      setDespachando(true);
      setDespachandoPedidoId(ped.id);
      if (prov === 'uber') {
        setDespachandoMensagem('Solicitando motorista Uber Direct... Por favor, aguarde.');
      } else {
        setDespachandoMensagem('Gerando envio junto à transportadora... Por favor, aguarde.');
      }
      const agora = new Date().toISOString();
      const config = await ShippingOrchestrator.buscarConfigLoja(loja.id);
      if (!config) {
        throw new Error('Configurações logísticas da loja não encontradas.');
      }

      // 1. Buscar a entrega atualizada no banco caso pe esteja nulo ou incompleto
      let entregaValida = pe;
      if (!entregaValida || !entregaValida.destino_logradouro || !entregaValida.destino_cep) {
        try {
          const peDb = await ShippingOrchestrator.buscarPedidoEntrega(ped.id);
          if (peDb) {
            entregaValida = peDb;
          }
        } catch (peErr) {
          console.warn('Falha ao buscar entrega no banco:', peErr);
        }
      }

      if (!entregaValida) {
        entregaValida = {
          pedido_id: ped.id,
          tipo_atendimento: 'entrega',
          valor_frete: Number(ped.valor_frete || 0),
          destino_logradouro: ped.endereco_entrega || '',
          provedor: prov
        };
      }

      // 2. Garantir que dados do cliente (nome, telefone, documento) estejam presentes no pedido
      let pedCompleto = ped;
      if ((!pedCompleto.cliente || !pedCompleto.cliente.whatsapp || !pedCompleto.cliente.numero_documento) && (pedCompleto.cliente_id || pedCompleto.cliente?.id)) {
        try {
          const { data: cliDb } = await supabase
            .from('clientes')
            .select('*')
            .eq('id', pedCompleto.cliente_id || pedCompleto.cliente?.id)
            .eq('loja_id', loja.id)
            .maybeSingle();

          if (cliDb) {
            pedCompleto = { ...pedCompleto, cliente: cliDb };
          }
        } catch (cliErr) {
          console.warn('Falha ao carregar dados do cliente para despacho:', cliErr);
        }
      }

      if (prov === 'uber') {
        const resultado = await ShippingOrchestrator.despacharUberDirect(
          loja,
          config,
          pedCompleto,
          entregaValida,
          usuario?.id || null
        );

        setPedidos((prev) =>
          prev.map((p) =>
            p.id === ped.id
              ? {
                  ...p,
                  status: 'enviado',
                  link_rastreio: resultado.link_rastreio,
                  pin_entrega: resultado.pin_entrega || p.pin_entrega,
                  despachado_em: agora,
                  despachado_por: usuario?.id || null
                }
              : p
          )
        );

        if (pedidoSelecionado && pedidoSelecionado.id === ped.id) {
          setPedidoSelecionado((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'enviado',
                  link_rastreio: resultado.link_rastreio,
                  pin_entrega: resultado.pin_entrega || prev.pin_entrega,
                  despachado_em: agora,
                  despachado_por: usuario?.id || null
                }
              : null
          );
        }

        const entregaAtualizada = await ShippingOrchestrator.buscarPedidoEntrega(ped.id);
        if (entregaAtualizada) setEntregaPedido(entregaAtualizada);

        // Notificação assíncrona ao cliente via WhatsApp (Fire-and-Forget)
        const telCliUber = String(pedCompleto.cliente?.whatsapp || pedCompleto.cliente?.telefone || (pedCompleto as any).telefone_cliente || '').trim();
        if (loja?.id && telCliUber) {
          whatsappWalletService.notificarExpedicao({
            lojaId: loja.id,
            loja,
            pedidoId: ped.id,
            telefoneDestino: telCliUber,
            numeroPedido: ped.numero_pedido || ped.id.slice(0, 6),
            nomeCliente: pedCompleto.cliente?.nome,
            nomeLoja: loja.nome_fantasia,
            meioEnvio: 'Uber Flash / Direct',
            codigoRastreio: resultado.delivery_id,
            linkRastreio: resultado.link_rastreio,
            usuarioId: usuario?.id,
            clienteId: pedCompleto.cliente_id || pedCompleto.cliente?.id
          });
        }
      } else if (prov === 'melhor_envio') {
        const docCliente = (pedCompleto.cliente?.numero_documento || pedCompleto.cliente_documento_avulso || '').replace(/\D/g, '');
        if (!docCliente) {
          setPedidoPendenteDespacho({ ped: pedCompleto, entrega: entregaValida });
          setCpfClienteInput('');
          setModalCpfClienteAberto(true);
          setDespachando(false);
          setDespachandoPedidoId(null);
          return;
        }

        const resultado = await ShippingOrchestrator.despacharMelhorEnvio(
          loja,
          config,
          pedCompleto,
          entregaValida,
          usuario?.id || null
        );

        const urlRastreio = resultado.codigo_rastreio
          ? `https://melhorrastreio.com.br/rastreio/${resultado.codigo_rastreio}`
          : (resultado.link_rastreio && !resultado.link_rastreio.includes('imprimir') ? resultado.link_rastreio : null);

        const codRastreioFinal = resultado.codigo_rastreio || (resultado as any).protocolo || ((resultado as any).ordem_id ? `ORD-${(resultado as any).ordem_id.slice(0, 8)}` : '');
        const linkEtqFinal = resultado.link_etiqueta || '';

        setPedidos((prev) =>
          prev.map((p) =>
            p.id === ped.id
              ? {
                  ...p,
                  status: 'enviado',
                  codigo_rastreio: codRastreioFinal,
                  link_rastreio: urlRastreio,
                  link_etiqueta: linkEtqFinal,
                  despachado_em: agora,
                  despachado_por: usuario?.id || null,
                  pedido_entrega: p.pedido_entrega ? {
                    ...p.pedido_entrega,
                    status_envio: 'despachado',
                    codigo_rastreio: codRastreioFinal,
                    link_rastreio: urlRastreio,
                    link_etiqueta: linkEtqFinal,
                    despachado_em: agora
                  } : p.pedido_entrega
                }
              : p
          )
        );

        if (pedidoSelecionado && pedidoSelecionado.id === ped.id) {
          setPedidoSelecionado((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'enviado',
                  codigo_rastreio: codRastreioFinal,
                  link_rastreio: urlRastreio,
                  link_etiqueta: linkEtqFinal,
                  despachado_em: agora,
                  despachado_por: usuario?.id || null,
                  pedido_entrega: prev.pedido_entrega ? {
                    ...prev.pedido_entrega,
                    status_envio: 'despachado',
                    codigo_rastreio: codRastreioFinal,
                    link_rastreio: urlRastreio,
                    link_etiqueta: linkEtqFinal,
                    despachado_em: agora
                  } : prev.pedido_entrega
                }
              : null
          );
        }

        const entregaAtualizada = await ShippingOrchestrator.buscarPedidoEntrega(ped.id);
        if (entregaAtualizada) setEntregaPedido(entregaAtualizada);

        // Notificação assíncrona ao cliente via WhatsApp (Fire-and-Forget)
        const telCliME = String(pedCompleto.cliente?.whatsapp || pedCompleto.cliente?.telefone || (pedCompleto as any).telefone_cliente || '').trim();
        if (loja?.id && telCliME) {
          whatsappWalletService.notificarExpedicao({
            lojaId: loja.id,
            loja,
            pedidoId: ped.id,
            telefoneDestino: telCliME,
            numeroPedido: ped.numero_pedido || ped.id.slice(0, 6),
            nomeCliente: pedCompleto.cliente?.nome,
            nomeLoja: loja.nome_fantasia,
            meioEnvio: entregaValida.transportadora_nome || 'Melhor Envio',
            codigoRastreio: codRastreioFinal,
            linkRastreio: urlRastreio,
            usuarioId: usuario?.id,
            clienteId: pedCompleto.cliente_id || pedCompleto.cliente?.id
          });
        }

        mostrarSucesso('Envio gerado com sucesso!', 'Pedido despachado via transportadora. Etiqueta e rastreamento disponíveis.');
      }
    } catch (err: any) {
      logger.error('PedidosLista', 'despachar_pedido_api', err, { loja_id: loja?.id });
      let mensagem = err?.message || 'Falha na comunicação com o provedor de frete.';
      const msgLower = mensagem.toLowerCase();

      if (err?.code === 'MELHOR_ENVIO_LIMITE_SEGURO_SEM_NFE' || msgLower.includes('e-crt-0001') || (msgLower.includes('valor segurado') && msgLower.includes('1.000,00'))) {
        mensagem = 'O Melhor Envio limita envios com Declaração de Conteúdo (sem Nota Fiscal) a R$ 1.000,00. Abrindo o Despacho Manual para você concluir o envio com código de rastreio ou transportadora...';
        mostrarErro(mensagem);
        setPedidoParaDespacho(ped);
        setModalDespachoAberto(true);
        return;
      }

      if (msgLower.includes('raio') || msgLower.includes('radius') || msgLower.includes('distance') || msgLower.includes('fora do raio') || msgLower.includes('undeliverable')) {
        mensagem = 'Endereço fora do raio de atendimento da Uber (máx. ~5 km). Utilize o botão "Trocar Frete" para despachar via Frete Próprio ou Melhor Envio.';
      } else if (msgLower.includes('saldo') || msgLower.includes('wallet')) {
        mensagem = 'Saldo insuficiente na carteira do Melhor Envio para gerar a etiqueta. Adicione créditos no painel do Melhor Envio.';
      } else if (msgLower.includes('token') && (msgLower.includes('missing') || msgLower.includes('não configurado'))) {
        mensagem = 'Token do Melhor Envio não configurado nesta loja. Acesse Configurações > Frete e cadastre seu token.';
      } else if (msgLower.includes('cep') && msgLower.includes('inválido')) {
        mensagem = 'CEP de origem ou de entrega inválido para envio. Verifique o endereço do pedido.';
      } else if (msgLower.includes('documento') && msgLower.includes('inválido')) {
        mensagem = 'CPF ou CNPJ do cliente ou da loja inválido para emissão da etiqueta.';
      }
      mostrarErro(mensagem);
    } finally {
      setDespachando(false);
      setDespachandoPedidoId(null);
    }
  };

  const handleImprimirEtiquetaOficialMelhorEnvio = async (ped: Pedido) => {
    const rawPe = (ped as any).pedido_entregas || ped.pedido_entrega;
    const pe = Array.isArray(rawPe) ? rawPe[0] : rawPe;
    const linkEtq = (pe?.link_etiqueta || (ped as any).link_etiqueta || (ped as any).metadados?.link_etiqueta || '').trim();

    // Se já tivermos um PDF público persistido no Supabase Storage ou blob local direto (sem exigir login)
    const ehPdfPublicoDireto = Boolean(
      linkEtq &&
      ehUrlEtiquetaValida(linkEtq) &&
      !linkEtq.includes('melhorenvio.com.br') &&
      !linkEtq.includes('amazonaws.com') &&
      !linkEtq.includes('s3.') &&
      (linkEtq.toLowerCase().includes('.pdf') || linkEtq.includes('/storage/v1/object/public/'))
    );

    if (ehPdfPublicoDireto) {
      window.open(linkEtq, '_blank', 'noopener,noreferrer');
      return;
    }

    try {
      setImprimindoEtiquetaMeId(ped.id);
      mostrarToast('Obtendo etiqueta oficial com o Melhor Envio...', 'info');
      const lojaId = loja?.id || ped.loja_id;
      const ordemId = (ped.metadados as any)?.melhor_envio_order_id || (pe?.codigo_rastreio?.startsWith('ORD-') ? pe?.codigo_rastreio : undefined);
      const urlPdf = await MelhorEnvioService.obterEtiquetaOficialPdf(ped.id, lojaId, ordemId);
      if (urlPdf && !urlPdf.includes('/login') && !urlPdf.includes('/painel')) {
        window.open(urlPdf, '_blank', 'noopener,noreferrer');
        setPedidos((prev) =>
          prev.map((p) =>
            p.id === ped.id
              ? {
                  ...p,
                  link_etiqueta: urlPdf,
                  pedido_entrega: p.pedido_entrega ? { ...p.pedido_entrega, link_etiqueta: urlPdf } : p.pedido_entrega
                }
              : p
          )
        );
        if (pedidoSelecionado?.id === ped.id) {
          setPedidoSelecionado((prev) => prev ? { ...prev, link_etiqueta: urlPdf } : null);
        }
      } else {
        // Fallback nativo: abre o modal de impressão nativa do HUBI
        setPedidoEtiquetaModal(ped);
      }
    } catch (err: any) {
      console.warn('Falha ao obter etiqueta oficial do Melhor Envio, usando modal nativo:', err);
      // Fallback seguro: abre o modal de etiqueta térmica do HUBI em vez de quebrar a tela
      setPedidoEtiquetaModal(ped);
    } finally {
      setImprimindoEtiquetaMeId(null);
    }
  };

  const handleImprimirDeclaracaoConteudoMelhorEnvio = async (ped: Pedido) => {
    try {
      mostrarSucesso('Obtendo declaração de conteúdo oficial...', 'Aguarde um instante');
      const lojaId = loja?.id || ped.loja_id;
      const rawPe = (ped as any).pedido_entregas || ped.pedido_entrega;
      const pe = Array.isArray(rawPe) ? rawPe[0] : rawPe;
      const ordemId = (ped.metadados as any)?.melhor_envio_order_id || (pe?.codigo_rastreio?.startsWith('ORD-') ? pe?.codigo_rastreio : undefined);
      const urlPdf = await MelhorEnvioService.obterEtiquetaOficialPdf(ped.id, lojaId, ordemId);
      if (urlPdf) {
        window.open(urlPdf, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      mostrarErro(err.message || 'Declaração de conteúdo ainda não disponível.');
    }
  };

  const formatarMascaraDocumento = (valor: string) => {
    const limpo = valor.replace(/\D/g, '').slice(0, 14);
    if (limpo.length <= 11) {
      return limpo
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    }
    return limpo
      .replace(/(\d{2})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1/$2')
      .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
  };

  const handleSalvarCpfEContinuarDespacho = async () => {
    if (!pedidoPendenteDespacho || !loja) return;
    const docLimpo = cpfClienteInput.replace(/\D/g, '');
    if (!docLimpo || (docLimpo.length !== 11 && docLimpo.length !== 14)) {
      mostrarErro('Por favor, informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
      return;
    }

    try {
      setSalvandoCpfEDespachando(true);
      const { ped, entrega } = pedidoPendenteDespacho;

      // 1. Atualiza o documento no cliente (se cadastrado) e no pedido
      const clienteIdAlvo = ped.cliente_id || ped.cliente?.id;
      const tipoDoc: 'CPF' | 'CNPJ' = docLimpo.length > 11 ? 'CNPJ' : 'CPF';
      if (clienteIdAlvo) {
        const { error: errCli } = await supabase
          .from('clientes')
          .update({
            numero_documento: docLimpo,
            tipo_documento: tipoDoc,
            atualizado_em: new Date().toISOString()
          })
          .eq('id', clienteIdAlvo)
          .eq('loja_id', loja.id);

        if (errCli) {
          logger.error('PedidosLista', 'atualizar_documento_cliente', errCli, { loja_id: loja?.id });
        }
      }

      await supabase
        .from('pedidos')
        .update({
          cliente_documento_avulso: docLimpo,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', ped.id)
        .eq('loja_id', loja.id);

      setClientes((prev) =>
        prev.map((c) => (c.id === clienteIdAlvo ? { ...c, numero_documento: docLimpo, tipo_documento: tipoDoc } : c))
      );
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === ped.id || (clienteIdAlvo && (p.cliente_id === clienteIdAlvo || p.cliente?.id === clienteIdAlvo))
            ? {
                ...p,
                cliente_documento_avulso: p.id === ped.id ? docLimpo : p.cliente_documento_avulso,
                cliente: p.cliente ? { ...p.cliente, numero_documento: docLimpo, tipo_documento: tipoDoc } : p.cliente
              }
            : p
        )
      );

      const pedAtualizado: Pedido = {
        ...ped,
        cliente_documento_avulso: docLimpo,
        cliente: ped.cliente ? { ...ped.cliente, numero_documento: docLimpo, tipo_documento: tipoDoc } : ped.cliente
      };

      setModalCpfClienteAberto(false);
      setDespachando(true);

      const config = await ShippingOrchestrator.buscarConfigLoja(loja.id);
      if (!config) throw new Error('Configuração de frete não encontrada.');

      const resultado = await ShippingOrchestrator.despacharMelhorEnvio(
        loja,
        config,
        pedAtualizado,
        entrega,
        usuario?.id || null
      );

      const agora = new Date().toISOString();
      const urlRastreio = resultado.codigo_rastreio
        ? `https://melhorrastreio.com.br/rastreio/${resultado.codigo_rastreio}`
        : (resultado.link_rastreio && !resultado.link_rastreio.includes('imprimir') ? resultado.link_rastreio : null);

      setPedidos((prev) =>
        prev.map((p) =>
          p.id === ped.id
            ? {
                ...p,
                status: 'enviado',
                codigo_rastreio: resultado.codigo_rastreio,
                link_rastreio: urlRastreio,
                despachado_em: agora,
                despachado_por: usuario?.id || null
              }
            : p
        )
      );

      if (pedidoSelecionado && pedidoSelecionado.id === ped.id) {
        setPedidoSelecionado((prev) =>
          prev
            ? {
                ...prev,
                status: 'enviado',
                codigo_rastreio: resultado.codigo_rastreio,
                link_rastreio: urlRastreio,
                despachado_em: agora,
                despachado_por: usuario?.id || null
              }
            : null
        );
      }

      const entregaAtualizada = await ShippingOrchestrator.buscarPedidoEntrega(ped.id);
      if (entregaAtualizada) setEntregaPedido(entregaAtualizada);

      mostrarSucesso('Envio gerado com sucesso!', 'Pedido despachado via transportadora. Etiqueta e rastreamento disponíveis.');
    } catch (err: any) {
      logger.error('PedidosLista', 'salvar_cpf_e_despachar', err, { loja_id: loja?.id });
      let mensagem = err?.message || 'Falha na comunicação com o provedor de frete.';
      const msgLower = mensagem.toLowerCase();
      if (msgLower.includes('saldo') || msgLower.includes('wallet')) {
        mensagem = 'Saldo insuficiente na carteira do Melhor Envio para gerar a etiqueta. Adicione créditos no painel do Melhor Envio.';
      }
      mostrarErro(mensagem);
    } finally {
      setSalvandoCpfEDespachando(false);
      setDespachando(false);
      setPedidoPendenteDespacho(null);
    }
  };

  const handleConfirmarDespacho = async () => {
    if (!pedidoSelecionado || pedidoSelecionado.status === 'cancelado') return;

    if (ehDespachoCorreios) {
      const validacao = validarRastreioCorreios(codigoRastreioDespacho, servicoCorreiosDespacho);
      if (!validacao.valido) {
        mostrarAviso(
          validacao.motivo || 'Código de rastreamento inválido para os Correios.',
          'Validação dos Correios'
        );
        return;
      }
    }

    try {
      setDespachando(true);
      const rastreioNormalizado = codigoRastreioDespacho.trim().toUpperCase().replace(/\s+/g, '');
      const agora = new Date().toISOString();
      const { pe } = resolverProvedorEntrega(pedidoSelecionado, entregaPedido);
      const nomeAppFinal = ehDespachoCorreios ? undefined : (nomeAppDespacho.trim() || undefined);
      const nomeTranspFinal = ehDespachoCorreios ? 'Correios' : (nomeTransportadoraDespacho.trim() || undefined);
      const linkRastreioFinal = ehDespachoCorreios && rastreioNormalizado
        ? `https://rastreamento.correios.com.br/app/index.php?objeto=${rastreioNormalizado}`
        : (linkRastreioDespacho.trim() || undefined);

      await ShippingOrchestrator.despacharEntregaManual(
        pedidoSelecionado.id,
        {
          entregadorNome: entregadorNomeDespacho.trim() || undefined,
          contatoEntregador: contatoEntregadorDespacho.trim() || undefined,
          codigoRastreio: rastreioNormalizado || undefined,
          linkRastreio: linkRastreioFinal,
          pinEntrega: pinEntregaDespacho.trim() || undefined,
          nomeApp: nomeAppFinal,
          servicoCorreios: servicoCorreiosDespacho || undefined,
          nomeTransportadora: nomeTranspFinal,
          tipoOperacao: (pe?.tipo_operacao || (pedidoSelecionado as any).tipo_operacao) || undefined,
          usuarioId: usuario?.id || null
        }
      );
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === pedidoSelecionado.id
            ? {
                ...p,
                status: 'enviado',
                entregador_nome: entregadorNomeDespacho.trim() || p.entregador_nome,
                contato_entregador: contatoEntregadorDespacho.trim() || p.contato_entregador,
                codigo_rastreio: rastreioNormalizado || p.codigo_rastreio,
                link_rastreio: linkRastreioFinal || p.link_rastreio,
                pin_entrega: pinEntregaDespacho.trim() || p.pin_entrega,
                nome_app: ehDespachoCorreios ? undefined : (nomeAppFinal || p.nome_app),
                servico_correios: servicoCorreiosDespacho || p.servico_correios,
                nome_transportadora: nomeTranspFinal || p.nome_transportadora,
                despachado_em: agora,
                despachado_por: usuario?.id || null
              }
            : p
        )
      );
      setPedidoSelecionado((prev) =>
        prev
          ? {
              ...prev,
              status: 'enviado',
              entregador_nome: entregadorNomeDespacho.trim() || prev.entregador_nome,
              contato_entregador: contatoEntregadorDespacho.trim() || prev.contato_entregador,
              codigo_rastreio: rastreioNormalizado || prev.codigo_rastreio,
              link_rastreio: linkRastreioFinal || prev.link_rastreio,
              pin_entrega: pinEntregaDespacho.trim() || prev.pin_entrega,
              nome_app: ehDespachoCorreios ? undefined : (nomeAppFinal || prev.nome_app),
              servico_correios: servicoCorreiosDespacho || prev.servico_correios,
              nome_transportadora: nomeTranspFinal || prev.nome_transportadora,
              despachado_em: agora,
              despachado_por: usuario?.id || null
            }
          : null
      );
      const entregaAtualizada = await ShippingOrchestrator.buscarPedidoEntrega(pedidoSelecionado.id);
      if (entregaAtualizada) setEntregaPedido(entregaAtualizada);
      mostrarSucesso('Pedido despachado para entrega com sucesso!');
      setModalDespachoAberto(false);
      setEntregadorNomeDespacho('');
      setContatoEntregadorDespacho('');
      setCodigoRastreioDespacho('');
      setLinkRastreioDespacho('');
      setPinEntregaDespacho('');
      setNomeTransportadoraDespacho('');
    } catch (err: any) {
      logger.error('PedidosLista', 'despachar_pedido', err, { loja_id: loja?.id });
      mostrarErro(`Erro ao despachar pedido: ${err.message || 'Tente novamente.'}`);
    } finally {
      setDespachando(false);
    }
  };

  const handleForcarConclusaoContingencia = async () => {
    if (!pedidoSelecionado || pedidoSelecionado.status === 'cancelado') return;
    try {
      setExecutandoContingencia(true);
      const agora = new Date().toISOString();
      await ShippingOrchestrator.forcarDespachoManual(
        pedidoSelecionado.id,
        usuario?.id || null
      );
      setPedidos((prev) =>
        prev.map((p) =>
          p.id === pedidoSelecionado.id
            ? {
                ...p,
                status: 'enviado',
                despachado_em: agora,
                despachado_por: usuario?.id || null
              }
            : p
        )
      );
      setPedidoSelecionado((prev) =>
        prev
          ? {
              ...prev,
              status: 'enviado',
              despachado_em: agora,
              despachado_por: usuario?.id || null
            }
          : null
      );
      const entregaAtualizada = await ShippingOrchestrator.buscarPedidoEntrega(pedidoSelecionado.id);
      if (entregaAtualizada) setEntregaPedido(entregaAtualizada);
      mostrarSucesso('Despacho manual forçado com sucesso via contingência!');
      setModalContingenciaAberto(false);
    } catch (err: any) {
      logger.error('PedidosLista', 'forcar_despacho_manual', err, { loja_id: loja?.id });
      mostrarErro(`Erro ao forçar despacho manual: ${err.message || 'Tente novamente.'}`);
    } finally {
      setExecutandoContingencia(false);
    }
  };

  const handleAlterarClientePedido = async (novoClienteId: string) => {
    if (!pedidoSelecionado || !loja?.id || pedidoSelecionado.status === 'cancelado') return;
    try {
      const clienteEncontrado = clientes.find((c) => c.id === novoClienteId) || null;
      const clienteIdFinal = novoClienteId === 'avulso' ? null : novoClienteId;

      const { error } = await supabase
        .from('pedidos')
        .update({
          cliente_id: clienteIdFinal,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', pedidoSelecionado.id)
        .eq('loja_id', loja.id);

      if (error) throw error;

      setPedidoSelecionado((prev) => (prev ? { ...prev, cliente_id: clienteIdFinal, cliente: clienteEncontrado } : null));
      setPedidos((prev) =>
        prev.map((p) => (p.id === pedidoSelecionado.id ? { ...p, cliente_id: clienteIdFinal, cliente: clienteEncontrado } : p))
      );

      if (clienteEncontrado) {
        void agendamentoService.sincronizarClienteAgendamentosDoPedido({
          lojaId: loja.id,
          pedidoId: pedidoSelecionado.id,
          clienteId: clienteEncontrado.id,
          clienteNome: clienteEncontrado.nome,
          clienteWhatsapp: clienteEncontrado.whatsapp || clienteEncontrado.telefone || '',
          loja,
          usuarioId: usuario?.id || null
        });
      }

      mostrarSucesso('Cliente do pedido alterado com sucesso!');
    } catch (err: any) {
      logger.error('PedidosLista', 'alterar_cliente_pedido', err, { loja_id: loja?.id });
      mostrarErro(`Erro ao atualizar cliente: ${err.message || 'Tente novamente.'}`);
    }
  };

  const handleClienteCriado = (novoCliente: Cliente) => {
    setClientes((prev) => {
      const existe = prev.some((c) => c.id === novoCliente.id);
      if (existe) {
        return prev.map((c) => (c.id === novoCliente.id ? novoCliente : c));
      }
      return [novoCliente, ...prev];
    });
    setModalNovoClienteAberto(false);
    setClienteParaEditar(null);
    if (pedidoSelecionado) {
      if (pedidoSelecionado.cliente_id === novoCliente.id) {
        setPedidoSelecionado({
          ...pedidoSelecionado,
          cliente: novoCliente
        });
        setPedidos((prev) =>
          prev.map((p) => (p.id === pedidoSelecionado.id ? { ...p, cliente: novoCliente } : p))
        );
        if (loja?.id) {
          void agendamentoService.sincronizarClienteAgendamentosDoPedido({
            lojaId: loja.id,
            pedidoId: pedidoSelecionado.id,
            clienteId: novoCliente.id,
            clienteNome: novoCliente.nome,
            clienteWhatsapp: novoCliente.whatsapp || novoCliente.telefone || '',
            loja,
            usuarioId: usuario?.id || null
          });
        }
        mostrarSucesso('Cadastro do cliente atualizado com sucesso!');
      } else {
        handleAlterarClientePedido(novoCliente.id);
      }
    }
  };

  const handleSalvarMeioPagamento = async () => {
    if (!pedidoSelecionado || !loja?.id) return;
    try {
      setSalvandoConclusao(true);
      const dataIso = obterDataOperacaoISO();

      const { data: fps } = await supabase.from('formas_pagamento').select('*').eq('loja_id', loja.id);
      const listaFPs = fps && fps.length > 0 ? fps : [];
      const fpEncontrada = listaFPs.find(
        (f: any) => f.nome?.toLowerCase().includes(meioPagamentoConclusao) || f.tipo === meioPagamentoConclusao
      ) || listaFPs[0];

      if (fpEncontrada?.id) {
        await supabase
          .from('pagamentos_pedido')
          .delete()
          .eq('pedido_id', pedidoSelecionado.id)
          .eq('loja_id', loja.id);
        const { error: erroPag } = await supabase.from('pagamentos_pedido').insert([
          {
            loja_id: loja.id,
            pedido_id: pedidoSelecionado.id,
            forma_pagamento_id: fpEncontrada.id,
            valor: Number(pedidoSelecionado.valor_total || 0),
            parcelas: 1,
            valor_taxa: 0,
            valor_liquido: Number(pedidoSelecionado.valor_total || 0),
            data_pagamento: meioPagamentoConclusao === 'fiado' ? null : dataIso,
            eh_pagamento_fiado: meioPagamentoConclusao === 'fiado'
          }
        ]);
        if (erroPag) throw erroPag;
      }

      await supabase
        .from('pedidos')
        .update({ atualizado_em: dataIso })
        .eq('id', pedidoSelecionado.id)
        .eq('loja_id', loja.id);

      const { data: pedidoAtualizado } = await supabase
        .from('pedidos')
        .select(`
          *,
          cliente:clientes(*),
          vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
          atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
          itens:itens_pedido(*),
          pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*))
        `)
        .eq('id', pedidoSelecionado.id)
        .eq('loja_id', loja.id)
        .single();

      if (pedidoAtualizado) {
        setPedidoSelecionado(pedidoAtualizado);
        setPedidos((prev) => prev.map((p) => (p.id === pedidoAtualizado.id ? pedidoAtualizado : p)));
      }

      audioService.playBeep();
      setGavetaConcluirVendaAberta(false);
      mostrarSucesso('Pedido salvo com sucesso');
    } catch (err: any) {
      logger.error('PedidosLista', 'salvar_meio_pagamento', err, { loja_id: loja?.id });
      mostrarErro(`Erro ao salvar meio de pagamento: ${err.message || 'Tente novamente.'}`);
    } finally {
      setSalvandoConclusao(false);
    }
  };

  // Concluir Venda (TELA005)
  const handleConfirmarConcluirVenda = async () => {
    if (!pedidoSelecionado || !loja?.id) return;
    if (pedidoSelecionado.status_pagamento !== 'pago' && !temCaixaAberto) {
      const sessaoAtual = await caixaService.obterQualquerSessaoAtiva(loja.id);
      if (!sessaoAtual) {
        setModalCaixaFechadoAberto(true);
        return;
      }
      void recarregarStatusCaixa();
    }
    setSalvandoConclusao(true);

    try {
      const valorTotal = Number(pedidoSelecionado.valor_total || 0);

      const { data: formas } = await supabase
        .from('formas_pagamento')
        .select('*')
        .eq('loja_id', loja.id);

      let formaId = formas?.[0]?.id;
      if (formas && formas.length > 0) {
        const formaEncontrada = formas.find(
          (f) =>
            f.tipo?.toLowerCase() === meioPagamentoConclusao.toLowerCase() ||
            f.nome?.toLowerCase().includes(meioPagamentoConclusao.toLowerCase())
        );
        if (formaEncontrada) formaId = formaEncontrada.id;
      }

      if (formaId) {
        const dataIso = obterDataOperacaoISO();
        await supabase
          .from('pagamentos_pedido')
          .delete()
          .eq('pedido_id', pedidoSelecionado.id)
          .eq('loja_id', loja.id);
        await supabase.from('pagamentos_pedido').insert({
          pedido_id: pedidoSelecionado.id,
          loja_id: loja.id,
          forma_pagamento_id: formaId,
          valor: valorTotal,
          data_pagamento: dataIso,
          criado_em: dataIso
        });
      }

      const pedidoIdConcluido = pedidoSelecionado.id;
      const lojaIdAtual = loja.id;
      const statusAnteriorConclusao = pedidoSelecionado.status || null;
      const obsLimpa = extrairObservacaoLimpa(pedidoSelecionado.observacoes);
      const dataIsoConclusao = obterDataOperacaoISO();
      const dataPagamentoFinal =
        pedidoSelecionado.status_pagamento === 'pago' && pedidoSelecionado.data_pagamento
          ? pedidoSelecionado.data_pagamento
          : dataIsoConclusao;
      const { error } = await supabase
        .from('pedidos')
        .update({
          status: 'concluido',
          status_pagamento: 'pago',
          valor_pago: valorTotal,
          saldo_devedor: 0,
          data_pagamento: dataPagamentoFinal,
          observacoes: obsLimpa || null,
          atualizado_por: usuario?.id || null,
          atualizado_em: dataIsoConclusao
        })
        .eq('id', pedidoIdConcluido)
        .eq('loja_id', lojaIdAtual);

      if (error) throw error;

      // Atualização imediata em memória + feedback sonoro sem aguardar tarefas secundárias nem re-fetch completo
      setPedidos((prev) => {
        const atualizados = prev.map((p) => {
          if (p.id !== pedidoIdConcluido) return p;
          const peAtual =
            p.pedido_entrega &&
            String(p.pedido_entrega.status_envio || '').toLowerCase() === 'despachado' &&
            ehEntregaLocalBaixaAutomatica(p.pedido_entrega, p)
              ? { ...p.pedido_entrega, status_envio: 'entregue' }
              : p.pedido_entrega;
          return {
            ...p,
            status: 'concluido' as StatusPedido,
            status_pagamento: 'pago' as StatusPagamento,
            valor_pago: valorTotal,
            saldo_devedor: 0,
            data_pagamento: dataPagamentoFinal,
            observacoes: obsLimpa || null,
            atualizado_em: dataIsoConclusao,
            ...(peAtual ? { pedido_entrega: peAtual } : {})
          };
        });
        pedidosRef.current = atualizados;
        return atualizados;
      });

      setAgendamentosPedido((prev) =>
        prev.map((ag) =>
          ag.status_agendamento === 'agendado' ||
          ag.status_agendamento === 'confirmado' ||
          ag.status_agendamento === 'em_atendimento'
            ? { ...ag, status_agendamento: 'concluido', atualizado_em: dataIsoConclusao }
            : ag
        )
      );

      setGavetaConcluirVendaAberta(false);
      setPedidoSelecionado(null);
      audioService.playNewOrderSound();

      try {
        dashboardJevService.invalidarCache(lojaIdAtual);
      } catch {}

      // Executar tarefas secundárias em paralelo e sem bloquear a interface
      void Promise.allSettled([
        (async () => {
          try {
            const resBaixa = await EstoquePedidoService.baixarEstoquePedido({
              pedidoId: pedidoIdConcluido,
              lojaId: lojaIdAtual,
              usuarioId: usuario?.id || null,
              itens: pedidoSelecionado.itens || pedidoSelecionado.itens_pedido
            });
            if (resBaixa.estoqueBaixado) {
              setPedidos((prev) => {
                const atualizados = prev.map((p) =>
                  p.id === pedidoIdConcluido ? { ...p, estoque_baixado: true } : p
                );
                pedidosRef.current = atualizados;
                return atualizados;
              });
            }
          } catch (eEst) {
            console.warn('Aviso ao baixar estoque na conclusão direta do pedido:', eEst);
          }
        })(),
        (async () => {
          try {
            let peAtual: Partial<PedidoEntrega> | null = pedidoSelecionado.pedido_entrega || null;
            if (!peAtual) {
              const { data: peDb } = await supabase
                .from('pedido_entregas')
                .select('id, pedido_id, tipo_atendimento, provedor, tipo_operacao, transportadora_nome, nome_transportadora, servico_codigo, servico_correios, codigo_rastreio, status_envio')
                .eq('pedido_id', pedidoIdConcluido)
                .limit(1)
                .maybeSingle();
              peAtual = peDb || null;
            }

            if (
              peAtual &&
              String(peAtual.status_envio || '').toLowerCase() === 'despachado' &&
              ehEntregaLocalBaixaAutomatica(peAtual, pedidoSelecionado)
            ) {
              const { error: errEnt } = await supabase
                .from('pedido_entregas')
                .update({
                  status_envio: 'entregue',
                  entregue_em: dataIsoConclusao,
                  atualizado_em: dataIsoConclusao
                })
                .eq('pedido_id', pedidoIdConcluido)
                .eq('status_envio', 'despachado');
              if (errEnt) {
                console.warn('Aviso ao atualizar status_envio em pedido_entregas:', errEnt.message || errEnt.code);
              }
            }
          } catch (eEnt) {
            console.warn('Aviso ao atualizar status_envio em pedido_entregas:', eEnt);
          }
        })(),
        (async () => {
          try {
            await supabase.from('historico_pedidos').insert({
              loja_id: lojaIdAtual,
              pedido_id: pedidoIdConcluido,
              usuario_id: usuario?.id || null,
              tipo_evento: 'concluido',
              status_anterior: statusAnteriorConclusao,
              status_novo: 'concluido',
              descricao: `Venda concluída e pagamento confirmado por ${usuario?.nome_completo || 'Operador'}`
            });
          } catch (eHist) {
            console.warn('Aviso ao registrar historico_pedidos:', eHist);
          }
        })(),
        (async () => {
          try {
            await supabase
              .from('pedidos_pagamentos_previstos')
              .delete()
              .eq('pedido_id', pedidoIdConcluido)
              .eq('loja_id', lojaIdAtual);
          } catch {}
        })(),
        (async () => {
          try {
            await supabase
              .from('agendamentos_servicos')
              .update({
                status_agendamento: 'concluido',
                atualizado_em: dataIsoConclusao
              })
              .eq('loja_id', String(lojaIdAtual))
              .eq('pedido_id', pedidoIdConcluido)
              .in('status_agendamento', ['agendado', 'confirmado', 'em_atendimento', 'aguardando_alocacao_gerencia']);

            const { data: agsVinculados } = await supabase
              .from('agendamentos_servicos')
              .select('id')
              .eq('loja_id', String(lojaIdAtual))
              .eq('pedido_id', pedidoIdConcluido);
            const agIds = (agsVinculados || []).map((a: { id: string }) => a.id).filter(Boolean);
            if (agIds.length > 0) {
              await supabase
                .from('agendamento_alocacoes_equipe')
                .update({ status_alocacao: 'concluido' })
                .eq('loja_id', String(lojaIdAtual))
                .in('agendamento_id', agIds)
                .not('status_alocacao', 'in', '(concluido,cancelado)');
            }
          } catch (eAg) {
            console.warn('Aviso ao sincronizar agendamentos_servicos/alocações ao concluir venda:', eAg);
          }
        })()
      ]);
    } catch (err: unknown) {
      logger.error('PedidosLista', 'concluir_venda', err, { loja_id: loja?.id });
      mostrarErro('Não foi possível concluir a venda. Verifique sua conexão e tente novamente.', 'Erro ao concluir venda');
    } finally {
      setSalvandoConclusao(false);
    }
  };

  const handleConfirmarCancelarPedido = async () => {
    if (!pedidoSelecionado) return;
    const motivo = motivoCancelamentoPedido.trim();
    if (!motivo) {
      mostrarAviso('Por favor, informe o motivo do cancelamento.', 'Motivo Obrigatório');
      return;
    }
    try {
      setCancelandoPedido(true);
      await atualizarStatus(pedidoSelecionado.id, 'cancelado', motivo);
      setModalCancelarPedidoAberto(false);
      setMotivoCancelamentoPedido('');
      mostrarSucesso('Pedido cancelado com sucesso.');
    } catch (err: any) {
      logger.error('PedidosLista', 'cancelar_pedido', err, { loja_id: loja?.id });
      mostrarErro(err.message || 'Erro ao cancelar pedido.');
    } finally {
      setCancelandoPedido(false);
    }
  };

  const handleSalvarDesconto = async () => {
    if (!pedidoSelecionado || !loja?.id || pedidoSelecionado.status === 'cancelado') return;
    const descontoNum = parseFloat(novoDescontoValor.replace(',', '.')) || 0;
    const subtotal = Number(pedidoSelecionado.subtotal || pedidoSelecionado.valor_total || 0);
    const novoTotal = Math.max(0, subtotal - descontoNum);

    try {
      const { error } = await supabase
        .from('pedidos')
        .update({
          valor_desconto: descontoNum,
          valor_total: novoTotal,
          atualizado_em: new Date().toISOString()
        })
        .eq('id', pedidoSelecionado.id)
        .eq('loja_id', loja.id);

      if (error) throw error;

      setPedidoSelecionado((prev) =>
        prev ? { ...prev, valor_desconto: descontoNum, valor_total: novoTotal } : null
      );
      setModalDescontoAberto(false);
      carregarPedidos();
    } catch (err) {
      logger.error('PedidosLista', 'salvar_desconto', err, { loja_id: loja?.id });
    }
  };

  const handleCopiarLinkAndamento = (pedido: Pedido) => {
    const origin = getPublicAppUrl();
    const link = `${origin}/order-tracking/${pedido.numero_pedido || pedido.id}`;
    navigator.clipboard.writeText(link);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const handleCompartilharWhatsApp = (pedido: Pedido) => {
    const origin = getPublicAppUrl();
    const link = `${origin}/order-tracking/${pedido.numero_pedido || pedido.id}`;
    const texto = `Olá! Acompanhe o andamento do seu pedido #${pedido.numero_pedido} na ${loja?.nome_fantasia || 'nossa loja'} em tempo real pelo link:\n${link}`;
    const tel = pedido.cliente?.whatsapp || pedido.cliente?.telefone || '';
    const cleanTel = normalizarTelefoneComDDI(tel);
    const url = cleanTel
      ? `https://wa.me/${cleanTel}?text=${encodeURIComponent(texto)}`
      : `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, '_blank');
  };

  const handleCompartilharReciboWhatsApp = (pedido: Pedido) => {
    if (!loja) return;
    const msg = PrintService.generateWhatsAppMessage(pedido, loja);
    const tel = pedido.cliente?.whatsapp || pedido.cliente?.telefone || '';
    PrintService.openWhatsApp(tel, msg);
  };

  const handleSalvarLinkRastreio = async (pedidoId: string) => {
    if (!loja?.id) return;
    if (!linkRastreioInput.trim()) {
      mostrarAviso('Por favor, informe uma URL válida.');
      return;
    }
    setSalvandoLinkRastreio(true);
    try {
      const urlFinal = linkRastreioInput.trim();
      const meta = (pedidoSelecionado?.metadados && typeof pedidoSelecionado.metadados === 'object')
        ? { ...pedidoSelecionado.metadados, link_rastreio: urlFinal }
        : { link_rastreio: urlFinal };

      await Promise.all([
        supabase
          .from('pedidos')
          .update({
            link_rastreio: urlFinal,
            metadados: meta
          })
          .eq('id', pedidoId)
          .eq('loja_id', loja.id),
        supabase
          .from('pedido_entregas')
          .update({
            link_rastreio: urlFinal,
            atualizado_em: new Date().toISOString()
          })
          .eq('pedido_id', pedidoId)
      ]);

      mostrarSucesso('Link de acompanhamento salvo com sucesso!');
      setLinkRastreioEditando(false);
      setLinkRastreioInput('');
      await carregarPedidos();
      if (pedidoSelecionado) {
        setPedidoSelecionado((prev: any) => prev ? { ...prev, link_rastreio: urlFinal, metadados: meta } : prev);
      }
    } catch (err: any) {
      logger.error('PedidosLista', 'salvar_link_rastreio', err, { loja_id: loja?.id });
      mostrarErro('Erro ao salvar link de rastreio.');
    } finally {
      setSalvandoLinkRastreio(false);
    }
  };

  const handleCompartilharRastreioUber = (ped: Pedido) => {
    const pe = (ped as any).pedido_entrega || (ped as any).pedido_entregas?.[0];
    const link = ped.link_rastreio || pe?.link_rastreio;
    if (!link) {
      mostrarAviso('Link de rastreio não disponível para este pedido.');
      return;
    }
    const pin = ped.pin_entrega || pe?.pin_entrega;
    const pinTexto = pin ? `\n*PIN de Confirmação:* ${pin}` : '';
    const texto = `🚗 Olá! Seu pedido #${ped.numero_pedido} está a caminho via Uber Flash!\n\nAcompanhe o motorista no mapa ao vivo pelo link:\n${link}${pinTexto}\n\nObrigado por comprar conosco!`;
    const tel = ped.cliente?.whatsapp || ped.cliente?.telefone || '';
    const cleanTel = tel.replace(/\D/g, '');
    const url = cleanTel
      ? `https://wa.me/55${cleanTel}?text=${encodeURIComponent(texto)}`
      : `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, '_blank');
  };

  const handleCopiarRastreioUber = (ped: Pedido) => {
    const pe = (ped as any).pedido_entrega || (ped as any).pedido_entregas?.[0];
    const link = ped.link_rastreio || pe?.link_rastreio;
    if (!link) {
      mostrarAviso('Link de rastreio não disponível para este pedido.');
      return;
    }
    navigator.clipboard.writeText(link);
    mostrarSucesso('Link de rastreio da Uber copiado para a área de transferência!');
  };

  const handleCopiarReciboTexto = (pedido: Pedido) => {
    if (!loja) return;
    const msg = PrintService.generateWhatsAppMessage(pedido, loja);
    navigator.clipboard.writeText(msg);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const [sincronizandoUberId, setSincronizandoUberId] = useState<string | null>(null);

  const handleSincronizarUber = async (ped: Pedido) => {
    if (!loja?.id || !ped?.id) return;
    try {
      setSincronizandoUberId(ped.id);
      const deliveryId = ped.codigo_rastreio || ped.pedido_entrega?.codigo_rastreio;
      const res = await UberDirectService.consultarStatusEntrega(ped.id, loja.id, deliveryId);
      await carregarPedidos(false);
    } catch (err: unknown) {
      console.warn('Erro ao sincronizar com Uber:', err);
      const msg = err instanceof Error ? err.message : 'Falha ao consultar Uber Direct';
      mostrarErro(msg, 'Sincronização Uber');
    } finally {
      setSincronizandoUberId(null);
    }
  };

  const handleEditarPedido = async (pedido: Pedido) => {
    if (!podeEditarPedido(pedido)) {
      mostrarAviso('A alteração de produtos só é permitida para pedidos Pendentes ou com Envio Pendente (aguardando pagamento).', 'Edição Restrita');
      return;
    }
    await carregarPedidoParaEdicao(pedido);
    navigate('/pos');
  };

  // Base de pedidos da listagem (excluindo concluídos e filtrando por busca de texto)
  const pedidosBase = useMemo(() => {
    const termo = busca.toLowerCase().trim();
    const agoraMs = Date.now();
    return pedidos.filter((p) => {
      if (p.status === 'concluido') return false;
      if (p.status === 'pre_venda' && p.expira_em) {
        const expMs = new Date(p.expira_em).getTime();
        if (!Number.isFinite(expMs) || expMs <= agoraMs) return false;
      }
      if (!termo) return true;
      const nomeCli = p.cliente?.nome || 'cliente avulso (balcão)';
      return (
        p.numero_pedido.toString().includes(termo) ||
        nomeCli.toLowerCase().includes(termo) ||
        (p.vendedor?.nome_completo && p.vendedor.nome_completo.toLowerCase().includes(termo)) ||
        p.itens?.some((i) => i.nome_produto.toLowerCase().includes(termo))
      );
    });
  }, [pedidos, busca]);

  // Opções dinâmicas de Status do Pedido (apenas com contagem > 0)
  const opcoesStatusPedido = useMemo(() => {
    const contagens: Record<string, number> = {};

    pedidosBase.forEach((p) => {
      const st = p.status;
      contagens[st] = (contagens[st] || 0) + 1;
    });

    // Contagem de vencidos (caso fiado vencido)
    let vencidosCount = 0;
    pedidosBase.forEach((p) => {
      const infoVenc = obterInfoVencimentoFiado(p);
      const temFiado = (p.pagamentos || []).some(
        (pag: any) => pag.eh_pagamento_fiado || pag.forma_pagamento?.tipo === 'fiado'
      );
      if (
        p.status === 'vencido' ||
        (temFiado && !p.fiado_quitado && infoVenc.estaVencido && p.status !== 'cancelado')
      ) {
        vencidosCount += 1;
      }
    });
    if (vencidosCount > 0 && !contagens['vencido']) {
      contagens['vencido'] = vencidosCount;
    }

    const ordemDesejada = [
      'pre_venda',
      'pendente',
      'confirmado',
      'em_separacao',
      'em_producao',
      'em_expedicao',
      'aguardando_envio',
      'enviado',
      'pronto_para_retirar',
      'entregue',
      'vencido',
      'cancelado'
    ];

    const opcoes: { id: string; label: string; count: number }[] = [];

    ordemDesejada.forEach((id) => {
      const count = contagens[id] || 0;
      if (count > 0) {
        opcoes.push({
          id,
          label: ROTULOS_STATUS_PEDIDO[id] || id,
          count
        });
      }
    });

    Object.keys(contagens).forEach((id) => {
      if (!ordemDesejada.includes(id) && contagens[id] > 0) {
        opcoes.push({
          id,
          label: ROTULOS_STATUS_PEDIDO[id] || id,
          count: contagens[id]
        });
      }
    });

    return opcoes;
  }, [pedidosBase]);

  // Opções dinâmicas de Status de Pagamento (apenas com contagem > 0)
  const opcoesStatusPagamento = useMemo(() => {
    const contagens: Record<string, number> = {};

    pedidosBase.forEach((p) => {
      const sp = p.status_pagamento || 'aguardando_pagamento';
      contagens[sp] = (contagens[sp] || 0) + 1;
    });

    const ordemPagamento = [
      'pago',
      'aguardando_pagamento',
      'caderneta',
      'fiado',
      'parcialmente_pago',
      'aguardando_pesagem',
      'cancelado'
    ];

    const opcoes: { id: string; label: string; count: number }[] = [];

    ordemPagamento.forEach((id) => {
      const count = contagens[id] || 0;
      if (count > 0) {
        opcoes.push({
          id,
          label: ROTULOS_STATUS_PAGAMENTO[id] || id,
          count
        });
      }
    });

    Object.keys(contagens).forEach((id) => {
      if (!ordemPagamento.includes(id) && contagens[id] > 0) {
        opcoes.push({
          id,
          label: ROTULOS_STATUS_PAGAMENTO[id] || id,
          count: contagens[id]
        });
      }
    });

    return opcoes;
  }, [pedidosBase]);

  // Se o filtro selecionado não existir mais na listagem atual, reseta suavemente para 'todos'
  useEffect(() => {
    if (statusFiltro !== 'todos' && !opcoesStatusPedido.some((o) => o.id === statusFiltro)) {
      setStatusFiltro('todos');
    }
  }, [opcoesStatusPedido, statusFiltro]);

  useEffect(() => {
    if (statusPagamentoFiltro !== 'todos' && !opcoesStatusPagamento.some((o) => o.id === statusPagamentoFiltro)) {
      setStatusPagamentoFiltro('todos');
    }
  }, [opcoesStatusPagamento, statusPagamentoFiltro]);

  // Rótulos dinâmicos para exibição nos botões seletores
  const rotuloStatusPedidoBotao = useMemo(() => {
    if (statusFiltro === 'todos') {
      return `Todos (${pedidosBase.length})`;
    }
    const op = opcoesStatusPedido.find((o) => o.id === statusFiltro);
    if (op) {
      return `${op.label} (${op.count})`;
    }
    return `Todos (${pedidosBase.length})`;
  }, [statusFiltro, opcoesStatusPedido, pedidosBase.length]);

  const rotuloStatusPagamentoBotao = useMemo(() => {
    if (statusPagamentoFiltro === 'todos') {
      return `Todos (${pedidosBase.length})`;
    }
    const op = opcoesStatusPagamento.find((o) => o.id === statusPagamentoFiltro);
    if (op) {
      return `${op.label} (${op.count})`;
    }
    return `Todos (${pedidosBase.length})`;
  }, [statusPagamentoFiltro, opcoesStatusPagamento, pedidosBase.length]);

  const pedidosAbertosCount = useMemo(() => {
    return pedidos.filter((p) =>
      ['pendente', 'confirmado', 'em_separacao', 'em_producao', 'em_expedicao', 'aguardando_envio', 'enviado', 'entregue', 'pronto_para_retirar'].includes(p.status)
    ).length;
  }, [pedidos]);

  // Filtragem cruzada da tabela (Status Pedido + Status Pagamento + Busca)
  const pedidosFiltrados = useMemo(() => {
    return pedidosBase
      .filter((p) => {
        // 1. Filtro Status Pedido
        let matchStatus = true;
        if (statusFiltro === 'vencido') {
          const infoVenc = obterInfoVencimentoFiado(p);
          const temFiado = (p.pagamentos || []).some(
            (pag: any) => pag.eh_pagamento_fiado || pag.forma_pagamento?.tipo === 'fiado'
          );
          matchStatus = p.status === 'vencido' || (temFiado && !p.fiado_quitado && infoVenc.estaVencido);
        } else if (statusFiltro !== 'todos') {
          matchStatus = p.status === statusFiltro;
        }

        // 2. Filtro Status Pagamento
        let matchPagamento = true;
        if (statusPagamentoFiltro !== 'todos') {
          const sp = p.status_pagamento || 'aguardando_pagamento';
          matchPagamento = sp === statusPagamentoFiltro;
        }

        return matchStatus && matchPagamento;
      })
      .sort((a, b) => {
        let valA: any = 0;
        let valB: any = 0;

        if (campoOrdenacao === 'data') {
          valA = new Date(a.data_venda || a.criado_em || '').getTime();
          valB = new Date(b.data_venda || b.criado_em || '').getTime();
        } else if (campoOrdenacao === 'valor') {
          valA = Number(a.valor_total || 0);
          valB = Number(b.valor_total || 0);
        } else if (campoOrdenacao === 'codigo') {
          valA = Number(a.numero_pedido || 0);
          valB = Number(b.numero_pedido || 0);
        }

        if (valA < valB) return direcaoOrdenacao === 'asc' ? -1 : 1;
        if (valA > valB) return direcaoOrdenacao === 'asc' ? 1 : -1;
        return 0;
      });
  }, [pedidosBase, statusFiltro, statusPagamentoFiltro, campoOrdenacao, direcaoOrdenacao]);

  const toggleOrdenacao = (campo: OrdenacaoCampo) => {
    if (campoOrdenacao === campo) {
      setDirecaoOrdenacao(direcaoOrdenacao === 'asc' ? 'desc' : 'asc');
    } else {
      setCampoOrdenacao(campo);
      setDirecaoOrdenacao('desc');
    }
  };

  const formatarData = (dataStr: string) => {
    try {
      return formatarDataLocal(dataStr, { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch {
      return dataStr;
    }
  };

  const calcularTotalItens = (pedido: Pedido) => {
    const itens = pedido.itens || pedido.itens_pedido || [];
    return itens.length > 0 ? Math.max(1, Math.round(itens.reduce((acc, i) => acc + Math.round(Number(i.quantidade || 1)), 0))) : 0;
  };

  const calcularLucroEstimado = (pedido: Pedido) => {
    const itens = pedido.itens || pedido.itens_pedido || [];
    const totalVenda = Number(pedido.valor_total || 0);
    const custoTotal = itens.reduce((acc, i) => {
      const custo = Number(i.preco_custo_unitario || (i.preco_venda_unitario * 0.5));
      return acc + (custo * Number(i.quantidade || 1));
    }, 0);
    return Math.max(0, totalVenda - custoTotal);
  };

  const enderecoLojaFormatado = [
    loja?.endereco_logradouro,
    loja?.endereco_numero,
    loja?.endereco_bairro,
    loja?.endereco_cidade
  ].filter(Boolean).join(', ') || 'Endereço da Loja';

  const logoLojaUrl = loja?.url_logo || (loja as any)?.logo_url;

  const getStatusBadge = (status: StatusPedido, pedido?: Pedido) => {
    return getStatusBadgeElement(status, pedido);
  };

  const getStatusPagamentoBadge = (status: StatusPagamento, pedidoCtx?: Pedido) => {
    switch (status) {
      case 'aguardando_pesagem': {
        const rotuloAguardando = obterRotuloStatusAguardandoAfericao(
          pedidoCtx ? pedidoCtx.itens || pedidoCtx.itens_pedido || [] : undefined
        );
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-500 dark:text-amber-400 border border-amber-500/40">⚖️ {rotuloAguardando}</span>;
      }
      case 'pago':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">🟢 Pago</span>;
      case 'fiado':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">🏷️ Fiado</span>;
      case 'parcialmente_pago':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">🟡 Parcial</span>;
      case 'aguardando_pagamento':
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">🕒 Aguardando pagamento</span>;
    }
  };

  return (
    <>
      {/* VISÃO MOBILE DE PEDIDOS (CONFORME TELA001 A TELA010 DISPONIBILIZADAS) */}
      <div className={`md:hidden h-full flex flex-col overflow-hidden ${isDark ? 'bg-[#08131A] text-slate-100' : 'bg-slate-100 text-black'}`}>
        <PedidosListaMobile
          pedidos={pedidos}
          clientes={clientes}
          usuarios={usuarios}
          carregando={carregando}
          pedidoSelecionadoInicial={pedidoSelecionado}
          onVoltarOrigem={handleVoltarListaPedidos}
          onAlterarStatus={atualizarStatus}
          onCancelarPedido={(ped, motivo) => atualizarStatus(ped.id, 'cancelado', motivo)}
          onAbrirReceberPagamento={(ped) => {
            setPedidoSelecionado(ped);
            setPedidoReceberModal(ped);
            setConcluirAposReceber(false);
          }}
          onAbrirReceberFiado={(ped) => {
            setPedidoSelecionado(ped);
            setPedidoReceberFiadoModal(ped);
          }}
          onAbrirDrawerMenu={() => {}}
          onClienteAtualizado={() => carregarPedidos()}
          onRecarregar={carregarPedidos}
          onDespacharPedido={handleDespacharPedido}
          onImprimirEtiquetaMl={handleImprimirEtiquetaMl}
          imprimindoEtiquetaMlId={imprimindoEtiquetaMlId}
          onAbrirNovoCliente={() => {
            setClienteParaEditar(null);
            setModalNovoClienteAberto(true);
          }}
          agendamentosComboPorPedido={agendamentosComboPorPedido}
          podeGerenciarAgendaCombo={podeGerenciarAgendaCombo}
          onAbrirGerenciarAgendaCombo={(ag) => {
            if (podeGerenciarAgendaCombo && ehAgendamentoComboOuGerencia(ag)) {
              setAgendamentoParaGerenciarCombo(ag);
            } else {
              setAgendamentoParaRemarcar(ag);
            }
          }}
          onAbrirRemarcarAgendaPedido={handleAbrirAgendaDoPedido}
        />
      </div>

      {/* VISÃO DESKTOP DE PEDIDOS */}
      <div className={`hidden md:flex flex-col h-full overflow-hidden font-sans ${isDark ? 'bg-[#08131A] text-slate-100' : 'bg-slate-100 text-black'}`}>
        {/* SE UM PEDIDO ESTIVER SELECIONADO: EXIBIR A VISÃO DETALHADA DO PEDIDO (TELA002, TELA002A, TELA002B) */}
        {pedidoSelecionado ? (
        <div className={`flex-1 overflow-y-auto w-full relative ${isDark ? 'bg-[#08131A]' : 'bg-slate-100'}`}>
          {/* HEADER DA VISÃO DETALHADA DO PEDIDO (TELA002) */}
          <div className={`sticky top-0 z-30 w-full border-b shadow-xl ${isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-100 border-slate-300'}`}>
            <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleVoltarListaPedidos}
                className={`p-2 rounded-xl transition cursor-pointer ${isDark ? 'bg-[#000000] border border-slate-700 hover:bg-slate-900 text-slate-300 hover:text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-50 text-black font-bold'}`}
                title={origemParam === 'sales' ? 'Voltar para Vendas' : 'Voltar para a lista de pedidos'}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <h1 className={`text-xl md:text-2xl font-black whitespace-nowrap ${isDark ? 'text-slate-100' : 'text-black'}`}>
                  Pedido #{pedidoSelecionado.origem === 'catalogo_online' ? `c-${pedidoSelecionado.numero_pedido}` : pedidoSelecionado.numero_pedido} ({ROTULOS_STATUS_PEDIDO[pedidoSelecionado.status] || pedidoSelecionado.status})
                </h1>
              </div>
            </div>

            {/* Barra de Ações do Cabeçalho: Linha única horizontal com os 5 botões oficiais */}
            <div className="flex items-center gap-2 flex-nowrap overflow-x-auto py-1 w-full md:w-auto">
              {/* 2. Botão Copiar link */}
              <button
                type="button"
                onClick={() => handleCopiarLinkAndamento(pedidoSelecionado)}
                className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                title="Copiar link da página de andamento do pedido"
              >
                <Copy className={`w-3.5 h-3.5 ${isDark ? 'text-white' : 'text-black'}`} />
                <span>{copiado ? 'Copiado!' : 'Copiar link'}</span>
              </button>

              {/* 3. Botão WhatsApp */}
              <button
                type="button"
                onClick={() => handleCompartilharWhatsApp(pedidoSelecionado)}
                className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                title="Compartilhar link de andamento no WhatsApp"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>

              {/* 4. Botão Etiqueta */}
              {pedidoSelecionado.origem === 'mercadolivre' && pedidoSelecionado.ml_shipment_id ? (
                <button
                  type="button"
                  disabled={imprimindoEtiquetaMlId === pedidoSelecionado.id}
                  onClick={() => handleImprimirEtiquetaMl(pedidoSelecionado)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs active:scale-95 disabled:opacity-50 ${
                    pedidoSelecionado.ml_etiqueta_impressa
                      ? 'bg-emerald-500/10 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                      : 'bg-[#FFE600] hover:bg-[#F5DC00] text-slate-950 border border-amber-400'
                  }`}
                  title="Imprimir etiqueta oficial do Mercado Envios (PDF)"
                >
                  {imprimindoEtiquetaMlId === pedidoSelecionado.id ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Gerando Etiqueta...</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-3.5 h-3.5" />
                      <span>{pedidoSelecionado.ml_etiqueta_impressa ? 'Reimprimir Etiqueta ML' : 'Imprimir Etiqueta ML'}</span>
                    </>
                  )}
                </button>
              ) : (() => {
                const { isRetirada } = resolverProvedorEntrega(pedidoSelecionado, entregaPedido);
                if (pedidoSelecionado.status !== 'cancelado' && !isRetirada) {
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setPedidoEtiquetaModal(pedidoSelecionado);
                      }}
                      className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                      title="Imprimir Etiqueta de Envio"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Etiqueta</span>
                    </button>
                  );
                }
                return null;
              })()}

              {/* 5. Botão Cancelar Pedido (com texto explícito) */}
              {pedidoSelecionado.status !== 'cancelado' && pedidoSelecionado.status !== 'concluido' && (
                <button
                  type="button"
                  onClick={() => setModalCancelarPedidoAberto(true)}
                  className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                  title="Cancelar pedido"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Cancelar Pedido</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6 animate-in fade-in duration-150">
          {/* BANNER VISUAL INFORMATIVO PARA PEDIDO CANCELADO */}
          {pedidoSelecionado.status === 'cancelado' && (
            <div
              className={`p-4 rounded-2xl border flex items-start gap-3 ${
                isDark ? 'bg-red-950/40 border-red-500/40' : 'bg-red-50 border-red-300'
              }`}
            >
              <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${isDark ? 'text-red-400' : 'text-red-700'}`} />
              <div className="space-y-1">
                <span className={`font-extrabold text-sm tracking-wide block ${isDark ? 'text-red-300' : 'text-red-950'}`}>
                  PEDIDO CANCELADO (SOMENTE LEITURA)
                </span>
                <p className={`font-medium text-sm leading-relaxed ${isDark ? 'text-red-200' : 'text-red-900'}`}>
                  Este pedido foi cancelado e está congelado para histórico e auditoria. Não é permitida nenhuma alteração de status, itens, recebimento de pagamento ou despacho.
                </p>
                {pedidoSelecionado.observacoes && (
                  <p className={`font-semibold text-xs pt-1 ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                    Observação / Motivo: {pedidoSelecionado.observacoes}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* GRID PRINCIPAL: COLUNA ESQUERDA (CLIENTE, OBS, ITENS) + COLUNA DIREITA (RESUMO, PAGAMENTO, RECIBO, HISTÓRICO) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* COLUNA ESQUERDA (7 colunas) */}
            <div className="lg:col-span-7 space-y-6">
              {/* Card Cliente (TELA002) */}
              <div className={`rounded-3xl p-5 space-y-3 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-black'}`}>Cliente</span>
                  {pedidoSelecionado.status !== 'cancelado' && (
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <select
                          value={pedidoSelecionado.cliente_id || 'avulso'}
                          onChange={(e) => handleAlterarClientePedido(e.target.value)}
                          className={`rounded-xl pl-2.5 pr-7 py-1 text-xs font-bold focus:outline-none focus:border-emerald-500 cursor-pointer appearance-none max-w-[170px] truncate ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-200 hover:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black hover:border-slate-400'}`}
                          title="Alterar cliente do pedido"
                        >
                          <option value="avulso">Cliente Avulso (Balcão)</option>
                          {clientes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nome}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setClienteParaEditar(null);
                          setModalNovoClienteAberto(true);
                        }}
                        className="hubi-btn-neutral p-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-500 dark:bg-emerald-500/20 dark:hover:bg-emerald-500 text-emerald-600 hover:text-white dark:text-emerald-400 dark:hover:text-slate-950 border border-emerald-300 dark:border-emerald-500/30 transition cursor-pointer"
                        title="Adicionar novo cliente"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>

                      {pedidoSelecionado.cliente && (
                        <button
                          type="button"
                          onClick={() => {
                            setClienteParaEditar(pedidoSelecionado.cliente || null);
                            setModalNovoClienteAberto(true);
                          }}
                          className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                          title="Editar dados cadastrais do cliente"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black text-sm flex items-center justify-center">
                      {pedidoSelecionado.cliente?.nome
                        ? pedidoSelecionado.cliente.nome.slice(0, 2).toUpperCase()
                        : 'AV'}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {pedidoSelecionado.cliente?.nome || 'Cliente Avulso (Balcão)'}
                      </h4>
                      {pedidoSelecionado.cliente?.whatsapp || pedidoSelecionado.cliente?.telefone ? (
                        <a
                          href={`https://wa.me/55${(pedidoSelecionado.cliente.whatsapp || pedidoSelecionado.cliente.telefone || '').replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1.5 mt-0.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>+{pedidoSelecionado.cliente.whatsapp || pedidoSelecionado.cliente.telefone}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-500">Sem telefone cadastrado</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Observação (TELA002) */}
              <div className={`rounded-3xl p-5 space-y-3 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-black'}`}>Observação</span>
                </div>

                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Digite aqui uma observação para o pedido..."
                    value={observacaoTexto}
                    disabled={pedidoSelecionado.status === 'cancelado'}
                    readOnly={pedidoSelecionado.status === 'cancelado'}
                    onChange={(e) => setObservacaoTexto(e.target.value)}
                    onBlur={handleSalvarObservacao}
                    className={`w-full rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-60 disabled:cursor-not-allowed ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-100 placeholder:text-slate-600' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 font-medium'}`}
                  />
                  <label className={`flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 ${pedidoSelecionado.status === 'cancelado' ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      disabled={pedidoSelecionado.status === 'cancelado'}
                      checked={exibirObsRecibo}
                      onChange={(e) => setExibirObsRecibo(e.target.checked)}
                      className="rounded text-emerald-500 focus:ring-emerald-500 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:cursor-not-allowed"
                    />
                    <span>Exibir no recibo</span>
                  </label>

                  {/* Alerta de Restrição Operacional em Entrega Física */}
                  <BadgeRestricaoPedido
                    observacao={observacaoTexto}
                    pedido={pedidoSelecionado}
                    entregaPedido={entregaPedido}
                  />
                </div>
              </div>

              {/* Card Logística & Envio (Desktop) */}
              {(() => {
                const { prov, provNome, pe, isRetirada } = resolverProvedorEntrega(pedidoSelecionado, entregaPedido);

                const temDadosEntrega = Boolean(pe || pedidoSelecionado.endereco_entrega || pedidoSelecionado.entregador_nome || Number(pedidoSelecionado.valor_frete || 0) > 0);
                if (!temDadosEntrega) return null;

                const entregador = pe?.entregador_nome || pedidoSelecionado.entregador_nome;
                const linkRastreio = pe?.link_rastreio || pedidoSelecionado.link_rastreio;
                const codigoRastreio = pe?.codigo_rastreio || pedidoSelecionado.codigo_rastreio;
                const pin = pe?.pin_entrega;
                const despachadoEm = pe?.despachado_em || pedidoSelecionado.despachado_em;

                return (
                  <div className={`rounded-3xl p-5 space-y-3 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                    <div className={`flex items-center justify-between border-b pb-2.5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                      <div className={`flex items-center gap-2 font-bold text-xs uppercase tracking-wider ${isDark ? 'text-slate-200' : 'text-black'}`}>
                        <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Logística & Despacho</span>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
                            {provNome}
                          </span>
                          {pedidoSelecionado.status !== 'concluido' && pedidoSelecionado.status !== 'cancelado' && (
                            <button
                              type="button"
                              onClick={() => setPedidoEscolherEnvio(pedidoSelecionado)}
                              className={`px-2.5 py-1 rounded-xl text-[11px] flex items-center gap-1 transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                              title="Alterar ou redefinir a modalidade de envio deste pedido"
                            >
                              <Edit className={`w-3 h-3 ${isDark ? 'text-white' : 'text-black'}`} />
                              <span>Alterar Frete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs">
                      {(() => {
                        const infoVisita = extrairInfoVisitaPedido(pedidoSelecionado, loja);
                        if (infoVisita.temServicoExterno) {
                          const enderecoEfetivo = infoVisita.enderecoVisita || pedidoSelecionado.endereco_entrega;
                          return (
                            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-950 dark:text-emerald-100 space-y-1 mb-2">
                              <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-700 dark:text-emerald-300">
                                <Home className="w-4 h-4 text-emerald-500" />
                                <span>Local de Prestação do Serviço: No Endereço do Cliente</span>
                              </div>
                              {enderecoEfetivo && (
                                <div className="text-[11px] text-slate-700 dark:text-slate-300 pl-5">
                                  <strong>Endereço:</strong> {enderecoEfetivo}
                                </div>
                              )}
                              {infoVisita.ehPedidoMisto && (
                                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 pl-5 font-semibold">
                                  📦 Levar produto junto na visita do profissional (Frete Grátis)
                                </div>
                              )}
                            </div>
                          );
                        }
                        return null;
                      })()}

                      {pedidoSelecionado.endereco_entrega && (
                        <div>
                          <span className="text-slate-400 block text-[11px]">Endereço de Entrega:</span>
                          <span className="font-semibold text-slate-200">{pedidoSelecionado.endereco_entrega}</span>
                        </div>
                      )}

                      {(() => {
                        const ehUber = prov === 'uber' || (pedidoSelecionado.nome_app && pedidoSelecionado.nome_app.toLowerCase().includes('uber'));
                        const codCorridaRaw = pe?.codigo_corrida || (pedidoSelecionado as any)?.codigo_corrida || (pedidoSelecionado as any)?.metadados?.codigo_corrida;
                        // Para Uber Direct, não expor hash técnico bruto iniciado por 'del_'
                        const codCorridaExibir = codCorridaRaw && !String(codCorridaRaw).startsWith('del_') ? codCorridaRaw : null;
                        
                        if (ehUber) {
                          if (!codCorridaExibir) return null;
                          return (
                            <div className="flex justify-between items-center pt-1 border-t border-slate-800/60">
                              <span className="text-slate-400">Código da Corrida:</span>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-200 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                                  {codCorridaExibir}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(codCorridaExibir);
                                    mostrarSucesso('Código da corrida copiado!');
                                  }}
                                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-emerald-400 transition cursor-pointer"
                                  title="Copiar código da corrida"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        }

                        if (!codCorridaRaw) return null;
                        return (
                          <div className="flex justify-between items-center pt-1 border-t border-slate-800/60">
                            <span className="text-slate-400">Código da Corrida:</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-slate-200 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                                {codCorridaRaw}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(codCorridaRaw);
                                  mostrarSucesso('Código da corrida copiado!');
                                }}
                                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-emerald-400 transition cursor-pointer"
                                title="Copiar código da corrida"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Código de Rastreio (Apenas para Correios / Transportadoras / Melhor Envio; oculto para Uber Direct) */}
                      {(() => {
                        const ehUber = prov === 'uber' || (pedidoSelecionado.nome_app && pedidoSelecionado.nome_app.toLowerCase().includes('uber'));
                        if (ehUber) return null;

                        const temRastreio = Boolean(codigoRastreio || (prov === 'melhor_envio' && (despachadoEm || pedidoSelecionado.status === 'enviado')));
                        if (!temRastreio) return null;

                        return (
                          <div className="flex justify-between items-center pt-1 border-t border-slate-800/60">
                            <span className="text-slate-400">Código de Rastreio:</span>
                            {codigoRastreio ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-200 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                                  {codigoRastreio}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(codigoRastreio);
                                    mostrarSucesso('Código de rastreio copiado!');
                                  }}
                                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-emerald-400 transition cursor-pointer"
                                  title="Copiar código de rastreio"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-amber-400 italic">
                                  Pendente de sincronização
                                </span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      mostrarSucesso('Sincronizando com a transportadora...');
                                      await supabase.functions.invoke('melhor-envio-despacho', {
                                        body: {
                                          pedidoId: pedidoSelecionado.id,
                                          loja_id: loja?.id || pedidoSelecionado.loja_id,
                                          acao: 'sincronizar_rastreio'
                                        }
                                      });
                                      await carregarPedidos();
                                      mostrarSucesso('Rastreamento sincronizado com sucesso!');
                                    } catch {
                                      mostrarErro('Não foi possível sincronizar no momento.');
                                    }
                                  }}
                                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-emerald-400 transition cursor-pointer"
                                  title="Sincronizar código de rastreio agora"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {entregador && (
                        <div className="flex justify-between items-center pt-1 border-t border-slate-800/60">
                          <span className="text-slate-400">Entregador:</span>
                          <span className="font-bold text-slate-200">{entregador}</span>
                        </div>
                      )}

                      {pin && (
                        <div className="flex justify-between items-center pt-1 border-t border-slate-800/60">
                          <span className="text-slate-400">PIN de Confirmação:</span>
                          <span className="font-mono font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                            {pin}
                          </span>
                        </div>
                      )}

                      {despachadoEm && (
                        <div className="flex justify-between items-center pt-1 border-t border-slate-800/60">
                          <span className="text-slate-400">Despachado em:</span>
                          <span className="text-slate-300">{formatarDataHoraLocal(despachadoEm)}</span>
                        </div>
                      )}

                      {(linkRastreio || codigoRastreio || despachadoEm || pedidoSelecionado.status === 'enviado') && (() => {
                        if (prov === 'melhor_envio') {
                          return (
                            <div className="pt-2 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPedidoRastreioModal(pedidoSelecionado)}
                                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs uppercase tracking-wider transition shadow-xs cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                              >
                                <Package className="w-4 h-4" />
                                <span>Rastrear</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setPedidoEtiquetaModal(pedidoSelecionado)}
                                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                title="Imprimir Etiqueta"
                              >
                                <Tag className="w-3.5 h-3.5" />
                                <span>Etiqueta</span>
                              </button>
                            </div>
                          );
                        }

                        if (ehDespachoTransportadora) {
                          return (
                            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleRastrearTransportadora(pedidoSelecionado)}
                                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs uppercase tracking-wider transition shadow-xs cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                              >
                                <ExternalLink className="w-4 h-4" />
                                <span>Rastrear Envio na Transportadora</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setPedidoEtiquetaModal(pedidoSelecionado)}
                                className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                title="Imprimir Etiqueta de Envio"
                              >
                                <Tag className="w-3.5 h-3.5" />
                                <span>Imprimir Etiqueta</span>
                              </button>
                            </div>
                          );
                        }

                        if (ehDespachoCorreios) {
                          const handleRastrearManualCorreios = () => {
                            const cod = (pe?.codigo_rastreio || pedidoSelecionado.codigo_rastreio || '').trim();
                            if (cod) {
                              try {
                                navigator.clipboard.writeText(cod);
                              } catch {
                                // fallback silencioso
                              }
                            }
                            mostrarToast('Código de rastreio copiado! Cole na página dos Correios.');
                            window.open('https://rastreamento.correios.com.br/app/index.php', '_blank');
                          };

                          return (
                            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <button
                                type="button"
                                onClick={handleRastrearManualCorreios}
                                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs uppercase tracking-wider transition shadow-xs cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                title="Copiar código e abrir rastreamento oficial dos Correios"
                              >
                                <Package className="w-4 h-4" />
                                <span>Rastrear</span>
                              </button>

                              {(() => {
                                const linkEtq = pe?.link_etiqueta || (pedidoSelecionado as any).link_etiqueta;
                                const ehPdfValido = Boolean(
                                  linkEtq &&
                                  (linkEtq.toLowerCase().endsWith('.pdf') || linkEtq.toLowerCase().includes('.pdf?') || linkEtq.startsWith('blob:')) &&
                                  !linkEtq.includes('sandbox.melhorenvio.com.br/imprimir') &&
                                  !linkEtq.includes('/painel/envios')
                                );

                                if (ehPdfValido) {
                                  return (
                                    <a
                                      href={linkEtq}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                      title="Imprimir Etiqueta Oficial dos Correios (PDF)"
                                    >
                                      <Tag className="w-3.5 h-3.5" />
                                      <span>Imprimir Etiqueta</span>
                                    </a>
                                  );
                                }

                                return (
                                  <button
                                    type="button"
                                    onClick={() => setPedidoEtiquetaModal(pedidoSelecionado)}
                                    className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                    title="Imprimir Etiqueta Térmica Padrão Rubi"
                                  >
                                    <Tag className="w-3.5 h-3.5" />
                                    <span>Imprimir Etiqueta</span>
                                  </button>
                                );
                              })()}
                            </div>
                          );
                        }

                        const ehAppEntrega =
                          prov === 'uber' ||
                          pe?.tipo_operacao === 'app_entrega' ||
                          Boolean(pe?.nome_app) ||
                          Boolean((pedidoSelecionado as any)?.nome_app) ||
                          Boolean(pedidoSelecionado.nome_app && pedidoSelecionado.nome_app.toLowerCase().includes('uber')) ||
                          Boolean(linkRastreio && (linkRastreio.includes('uber.com') || linkRastreio.includes('ubr.to')));

                        const ehAppOuManual =
                          ehAppEntrega ||
                          prov === 'frete_proprio' ||
                          pe?.tipo_operacao === 'frota_propria' ||
                          (!ehDespachoCorreios && !ehDespachoTransportadora);

                        if (ehAppOuManual) {
                          const linkAtual = (linkRastreio || (pedidoSelecionado as any)?.metadados?.link_rastreio || pe?.link_rastreio || '').trim();

                          const handleClicarRastrear = () => {
                            if (linkAtual) {
                              window.open(linkAtual, '_blank', 'noopener,noreferrer');
                            } else {
                              mostrarAviso('Link de acompanhamento não informado.');
                              setLinkRastreioInput('');
                              setLinkRastreioEditando(true);
                            }
                          };

                          return (
                            <div className="pt-2 space-y-2">
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                <button
                                  type="button"
                                  onClick={handleClicarRastrear}
                                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs uppercase tracking-wider transition shadow-xs cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                  title="Acompanhar corrida em tempo real"
                                >
                                  <Navigation className="w-4 h-4" />
                                  <span>Rastrear</span>
                                  {linkAtual && <ExternalLink className="w-3.5 h-3.5" />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setPedidoEtiquetaModal(pedidoSelecionado)}
                                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs uppercase tracking-wider transition shadow-xs cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                  title="Imprimir Etiqueta"
                                >
                                  <Tag className="w-4 h-4" />
                                  <span>Etiqueta</span>
                                </button>

                                {ehAppEntrega && (
                                  <button
                                    type="button"
                                    onClick={() => handleCompartilharRastreioUber(pedidoSelecionado)}
                                    className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs uppercase tracking-wider transition shadow-xs cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                    title="Enviar link de rastreio para o cliente no WhatsApp"
                                  >
                                    <MessageCircle className="w-4 h-4" />
                                    <span>WhatsApp</span>
                                  </button>
                                )}
                              </div>

                              {/* Edição / Inserção inline de link de acompanhamento */}
                              {linkRastreioEditando && (
                                <div className="mt-2 p-3 bg-slate-950 rounded-2xl border border-slate-800 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-slate-300">Inserir Link de Acompanhamento:</span>
                                    <button
                                      type="button"
                                      onClick={() => setLinkRastreioEditando(false)}
                                      className="text-slate-400 hover:text-white text-xs cursor-pointer"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                  <div className="flex gap-2">
                                    <input
                                      type="url"
                                      value={linkRastreioInput}
                                      onChange={e => setLinkRastreioInput(e.target.value)}
                                      placeholder="https://..."
                                      className="flex-1 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                                    />
                                    <button
                                      type="button"
                                      disabled={salvandoLinkRastreio || !linkRastreioInput.trim()}
                                      onClick={() => handleSalvarLinkRastreio(pedidoSelecionado.id)}
                                      className="hubi-btn-cta px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                                    >
                                      {salvandoLinkRastreio ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                      <span>Salvar</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        }

                        return (
                          <div className="pt-2">
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPedidoRastreioModal(pedidoSelecionado)}
                                className="hubi-btn-neutral inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-400 font-bold text-xs transition cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Acompanhar Rastreio em Tempo Real</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setPedidoEtiquetaModal(pedidoSelecionado)}
                                className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                title="Imprimir Etiqueta de Envio"
                              >
                                <Tag className="w-3.5 h-3.5" />
                                <span>Imprimir Etiqueta</span>
                              </button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Ação Primária de Despacho / Retirada (se ainda não concluído e pagamento já quitado) */}
                      {(() => {
                        const ehRetiradaDetalhe =
                          isRetirada ||
                          prov === 'retirada_loja' ||
                          pe?.tipo_atendimento === 'retirada' ||
                          pe?.provedor === 'retirada_loja';
                        const statusPagDetalhe = resolverStatusPagamento(pedidoSelecionado);
                        const estaPagoDetalhe = statusPagDetalhe === 'pago' || statusPagDetalhe === 'fiado' || statusPagDetalhe === 'caderneta';

                        if (pedidoSelecionado.status === 'cancelado' || pedidoSelecionado.status === 'concluido' || !estaPagoDetalhe) {
                          return null;
                        }

                        if (ehRetiradaDetalhe) {
                          return (
                            <div className="pt-2">
                              <button
                                type="button"
                                onClick={() => atualizarStatus(pedidoSelecionado.id, 'concluido', undefined, true)}
                                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition shadow-sm cursor-pointer active:scale-95 border ${
                                  isDark
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                                    : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                                }`}
                              >
                                <Check className="w-4 h-4 stroke-[2.5]" />
                                <span>Confirmar Retirada</span>
                              </button>
                            </div>
                          );
                        }

                        const isUber = prov === 'uber' || (pe?.transportadora_nome || '').toLowerCase().includes('uber');
                        const isUberDespachado = Boolean(
                          (pe?.codigo_corrida && pe.codigo_corrida.startsWith('del_')) ||
                          (pedidoSelecionado.codigo_rastreio && pedidoSelecionado.codigo_rastreio.startsWith('del_')) ||
                          (pe?.codigo_rastreio && pe.codigo_rastreio.startsWith('del_')) ||
                          pe?.status_envio === 'em_transito' ||
                          pe?.status_envio === 'entregue'
                        );
                        const jaDespachado = isUber ? isUberDespachado : Boolean(linkRastreio || codigoRastreio || despachadoEm || pedidoSelecionado.status === 'enviado');

                        if (jaDespachado) {
                          return null;
                        }

                        return (
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={handleDespacharPedido}
                              disabled={despachando}
                              className="hubi-btn-cta w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider transition shadow-md shadow-emerald-600/20 cursor-pointer active:scale-95 disabled:opacity-50"
                            >
                              {despachando ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Despachando...</span>
                                </>
                              ) : (
                                <>
                                  <Truck className="w-4 h-4" />
                                  <span>
                                    {isUber
                                      ? 'Chamar Uber Direct'
                                      : prov === 'melhor_envio'
                                      ? 'Gerar Etiqueta de Envio'
                                      : 'Confirmar Envio'}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })()}

              {/* Card Agendamento do Serviço */}
              {(() => {
                const detalhesAgendamentos = extrairDetalhesAgendamentosPedido(
                  pedidoSelecionado as PedidoReciboInput,
                  agendamentosPedido as AgendamentoReciboInput[],
                  loja
                );
                if (detalhesAgendamentos.length === 0) return null;

                return (
                  <div className={`rounded-3xl p-5 space-y-4 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-emerald-500" />
                        <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          {detalhesAgendamentos.length > 1 ? 'AGENDAMENTOS DO SERVIÇO' : 'AGENDAMENTO DO SERVIÇO'}
                        </h3>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide border ${
                        detalhesAgendamentos[0].modalidadeLocal === 'externo'
                          ? (isDark ? 'bg-amber-950/50 text-amber-300 border-amber-800/60' : 'bg-amber-50 text-amber-700 border-amber-200')
                          : (isDark ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
                      }`}>
                        {detalhesAgendamentos[0].badgeModalidadeLabel}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {detalhesAgendamentos.map((ag) => (
                        <div
                          key={ag.id}
                          className={`rounded-2xl p-4 space-y-2 border ${
                            isDark
                              ? 'bg-emerald-950/20 border-emerald-800/50'
                              : 'bg-emerald-50/60 border-emerald-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className={`text-xs font-bold leading-snug ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                              Serviço: {ag.servicoNome}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {detalhesAgendamentos.length > 1 && (
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  ag.modalidadeLocal === 'externo'
                                    ? (isDark ? 'bg-amber-950/50 text-amber-300 border-amber-800/60' : 'bg-amber-50 text-amber-700 border-amber-200')
                                    : (isDark ? 'bg-emerald-950/50 text-emerald-300 border-emerald-800/60' : 'bg-emerald-50 text-emerald-700 border-emerald-200')
                                }`}>
                                  {ag.badgeModalidadeLabel}
                                </span>
                              )}
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isDark ? 'bg-slate-900 text-slate-200 border-slate-700' : 'bg-white text-slate-700 border-slate-200'
                              }`}>
                                {ag.statusLabel}
                              </span>
                            </div>
                          </div>

                          <div className={`space-y-1.5 text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            <div className="flex items-center gap-2">
                              <User className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span>
                                Profissional: <strong className={isDark ? 'text-slate-100' : 'text-slate-900'}>{ag.profissionalNome}</strong>
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Clock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span>
                                Data e Horário: <strong className={isDark ? 'text-slate-100' : 'text-slate-900'}>{ag.dataHorarioTexto}</strong>
                              </span>
                            </div>
                            <div className="flex items-start gap-2">
                              {ag.modalidadeLocal === 'externo' ? (
                                <Home className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                              ) : (
                                <Store className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                              )}
                              <span>
                                Local: <strong className={isDark ? 'text-slate-100' : 'text-slate-900'}>{ag.localAtendimentoTexto}</strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Card Itens do Pedido (TELA002 / TELA002A) */}
              <div className={`rounded-3xl p-5 space-y-4 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <span className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    {pedidoSelecionado.itens?.length || 0} itens no pedido
                  </span>
                  {podeEditarPedido(pedidoSelecionado) && (
                    <button
                      type="button"
                      onClick={() => handleEditarPedido(pedidoSelecionado)}
                      className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>Editar itens</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2 max-h-[350px] overflow-y-auto pr-1">
                  {pedidoSelecionado.itens?.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-2xl flex items-center justify-between gap-3 transition ${isDark ? 'bg-[#000000] border border-slate-700 hover:border-slate-600' : 'bg-white border-2 border-slate-200 text-black hover:border-slate-300'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${isDark ? 'bg-slate-900 border border-slate-700 text-slate-300' : 'bg-slate-100 border-2 border-slate-300 text-black'}`}>
                          {item.quantidade}x
                        </div>
                        <div className="min-w-0">
                          <span className={`text-xs font-bold block truncate ${isDark ? 'text-slate-200' : 'text-black'}`}>
                            {item.nome_produto || item.produto?.nome || 'Produto'}
                          </span>
                          {item.codigo_barras && (
                            <span className="text-[10px] text-slate-500 font-mono block">
                              EAN: {item.codigo_barras}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className={`text-xs font-bold block ${isDark ? 'text-slate-100' : 'text-black'}`}>
                          {formatarMoeda(item.subtotal || item.preco_venda_unitario * item.quantidade || 0)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {formatarMoeda(item.preco_venda_unitario || 0)} un
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* COLUNA DIREITA (5 colunas): RESUMO, PAGAMENTO, RECIBO PREVIEW, HISTÓRICO */}
            <div className="lg:col-span-5 space-y-6">
              {/* Card Resumo do Pedido (TELA002) */}
              <div className={`rounded-3xl p-5 space-y-3 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-black'}`}>Resumo do pedido</span>
                  {podeEditarPedido(pedidoSelecionado) && (
                    <button
                      type="button"
                      onClick={() => handleEditarPedido(pedidoSelecionado)}
                      className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-bold cursor-pointer"
                    >
                      Editar
                    </button>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  {(() => {
                    const resumo = calcularResumoFinanceiroPedido(
                      pedidoSelecionado as PedidoReciboInput,
                      agendamentosPedido as AgendamentoReciboInput[]
                    );

                    return (
                      <>
                        {resumo.subtotalProdutos > 0 && (
                          <div className={`flex justify-between ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                            <span>Subtotal dos Produtos:</span>
                            <span className="font-bold">{formatarMoeda(resumo.subtotalProdutos)}</span>
                          </div>
                        )}

                        {resumo.subtotalServicos > 0 && (
                          <div className={`flex justify-between ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                            <span>Subtotal dos Serviços:</span>
                            <span className="font-bold">{formatarMoeda(resumo.subtotalServicos)}</span>
                          </div>
                        )}

                        {resumo.taxaVisitaDomicilio > 0 && (
                          <div className={`flex justify-between ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                            <span>Taxa de Visita (Domicílio):</span>
                            <span className="font-bold">+ {formatarMoeda(resumo.taxaVisitaDomicilio)}</span>
                          </div>
                        )}

                        {resumo.exibirFreteEntrega && (
                          <div className={`flex justify-between ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                            <span>Frete de Entrega:</span>
                            <span className={resumo.valorFreteEntrega === 0 ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'font-bold'}>
                              {resumo.valorFreteEntrega > 0
                                ? `+ ${formatarMoeda(resumo.valorFreteEntrega)}`
                                : formatarMoeda(0)}
                            </span>
                          </div>
                        )}

                        {resumo.valorDesconto > 0 && (
                          <div className="flex justify-between text-rose-600 dark:text-rose-400 font-semibold">
                            <span>Desconto:</span>
                            <span>- {formatarMoeda(resumo.valorDesconto)}</span>
                          </div>
                        )}

                        <div className={`flex justify-between text-base font-black pt-2 border-t ${isDark ? 'border-slate-800 text-slate-100' : 'border-slate-200 text-black'}`}>
                          <span>Total</span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {formatarMoeda(resumo.valorTotal)}
                          </span>
                        </div>
                      </>
                    );
                  })()}

                  {/* Lucro Estimado (TELA002) */}
                  {permissions.podeVerPrecoCusto && (
                    <div className="text-right pt-1">
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        Lucro estimado: {formatarMoeda(calcularLucroEstimado(pedidoSelecionado))}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Card Meios de Pagamento (TELA002) */}
              <div className={`rounded-3xl p-5 space-y-3 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-black'}`}>Meios de pagamento</span>
                </div>

                <div className={`flex items-center justify-between text-xs p-2.5 rounded-xl ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                  <div className={`flex items-center gap-2 font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    <Coins className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="capitalize">
                      {pedidoSelecionado.pagamentos && pedidoSelecionado.pagamentos.length > 0
                        ? pedidoSelecionado.pagamentos[pedidoSelecionado.pagamentos.length - 1]?.forma_pagamento?.nome || 'Dinheiro / Pix'
                        : pedidoSelecionado.forma_pagamento_catalogo === 'pix'
                        ? 'Pix (Catálogo)'
                        : 'Dinheiro / Pix'}
                    </span>
                  </div>
                  <span className={`font-black ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    R$ {Number(pedidoSelecionado.valor_total || 0).toFixed(2)}
                  </span>
                </div>

                {(resolverStatusPagamento(pedidoSelecionado) === 'fiado' || resolverStatusPagamento(pedidoSelecionado) === 'caderneta') && (() => {
                  const infoVenc = obterInfoVencimentoFiado(pedidoSelecionado);
                  return (
                    <div className={`flex items-center justify-between text-xs p-2.5 rounded-xl mt-2 ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                      <span className={`font-semibold ${isDark ? 'text-slate-400' : 'text-black'}`}>Data de Vencimento:</span>
                      <div className="text-right">
                        <span className={`font-bold ${infoVenc.estaVencido ? 'text-rose-600 dark:text-rose-400' : isDark ? 'text-slate-200' : 'text-black'}`}>
                          {infoVenc.formatada}
                        </span>
                        {infoVenc.estaVencido && (
                          <span className="text-[9px] font-black uppercase text-rose-700 bg-rose-50 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/30 px-1.5 py-0.2 rounded ml-1.5">
                            Vencido
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {(() => {
                  const infoEntrega = extrairInfoPagamentoEntrega(pedidoSelecionado);
                  if (!infoEntrega || resolverStatusPagamento(pedidoSelecionado) === 'pago') return null;

                  return (
                    <div className={`p-3 rounded-2xl border text-xs space-y-1.5 mt-2 ${
                      isDark
                        ? 'bg-amber-950/25 border-amber-500/35 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}>
                      <div className="flex items-center gap-1.5 font-bold">
                        <Truck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="text-[10px] font-black uppercase tracking-wider">
                          Expedição • {infoEntrega.badgeTexto}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        {infoEntrega.mensagemPopover}
                      </p>
                    </div>
                  );
                })()}

                {pedidoSelecionado.comprovante_pagamento_url && (
                  <div className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                    isDark
                      ? 'bg-emerald-950/25 border-emerald-500/35 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                  }`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Receipt className="w-4 h-4 text-emerald-500 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-[11px] font-bold block truncate">
                          Comprovante Pix Anexado
                        </span>
                        {pedidoSelecionado.comprovante_enviado_em && (
                          <span className={`text-[10px] block ${isDark ? 'text-emerald-300/80' : 'text-emerald-800/80'}`}>
                            Enviado em {new Date(pedidoSelecionado.comprovante_enviado_em).toLocaleString('pt-BR')}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPedidoComprovanteModal(pedidoSelecionado)}
                      className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition shadow-xs cursor-pointer ${
                        isDark
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
                      }`}
                    >
                      <span>Ver Comprovante Pix</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {resolverStatusPagamento(pedidoSelecionado) !== 'pago' &&
                 resolverStatusPagamento(pedidoSelecionado) !== 'fiado' &&
                 resolverStatusPagamento(pedidoSelecionado) !== 'caderneta' &&
                 pedidoSelecionado.status !== 'cancelado' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPedidoReceberModal(pedidoSelecionado);
                    }}
                    className={`w-full mt-2 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-sm'}`}
                  >
                    <DollarSign className="w-4 h-4" />
                    <span>Receber Pagamento</span>
                  </button>
                )}
              </div>

              {/* Card Recibo Preview (TELA002A) */}
              <div className={`rounded-3xl p-5 space-y-4 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-black'}`}>Recibo</span>
                  <button
                    type="button"
                    onClick={() => setPedidoReciboModal(pedidoSelecionado)}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-bold cursor-pointer"
                  >
                    Ver completo
                  </button>
                </div>

                {/* Mini Preview do Recibo */}
                <div className={`p-4 rounded-2xl text-center space-y-2 ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                  {logoLojaUrl ? (
                    <img src={logoLojaUrl} alt="Logo" className="h-8 max-w-[120px] object-contain mx-auto" />
                  ) : (
                    <Store className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
                  )}
                  <p className={`text-xs font-black ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    RECIBO #{pedidoSelecionado.numero_pedido}
                  </p>
                  {pedidoSelecionado.status === 'cancelado' && (
                    <div
                      className={`inline-block px-2.5 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${
                        isDark ? 'bg-red-950/50 border-red-500/40 text-red-300' : 'bg-red-50 border-red-300 text-red-900'
                      }`}
                    >
                      CANCELADO
                    </div>
                  )}
                  <p className="text-[10px] text-slate-500">
                    {loja?.nome_fantasia || 'Rubi PDV'} • {loja?.whatsapp || loja?.telefone}
                  </p>
                </div>

                {/* Botões de Ação do Recibo (TELA002A) */}
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopiarReciboTexto(pedidoSelecionado)}
                    className={`p-2 rounded-xl text-xs flex flex-col items-center justify-center transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                    title="Copiar texto do recibo"
                  >
                    <Copy className={`w-4 h-4 mb-0.5 ${isDark ? 'text-white' : 'text-black'}`} />
                    <span className="text-[10px]">{copiado ? 'Copiado' : 'Copiar'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => PrintService.printReceipt(pedidoSelecionado, loja, 'a4')}
                    className={`p-2 rounded-xl text-xs flex flex-col items-center justify-center transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                    title="Baixar PDF / A4"
                  >
                    <Download className={`w-4 h-4 mb-0.5 ${isDark ? 'text-white' : 'text-black'}`} />
                    <span className="text-[10px]">PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCompartilharReciboWhatsApp(pedidoSelecionado)}
                    className={`p-2 rounded-xl text-xs flex flex-col items-center justify-center transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                    title="Enviar recibo pelo WhatsApp"
                  >
                    <MessageCircle className={`w-4 h-4 mb-0.5 ${isDark ? 'text-white' : 'text-black'}`} />
                    <span className="text-[10px]">WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => PrintService.printReceipt(pedidoSelecionado, loja, '80mm')}
                    className={`p-2 rounded-xl text-xs flex flex-col items-center justify-center transition cursor-pointer shadow-xs active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300 shadow-sm'}`}
                    title="Imprimir recibo térmico"
                  >
                    <Printer className={`w-4 h-4 mb-0.5 ${isDark ? 'text-white' : 'text-black'}`} />
                    <span className="text-[10px]">Imprimir</span>
                  </button>
                </div>
              </div>

              {/* Card Histórico do Pedido (TELA002B) */}
              <div className={`rounded-3xl p-5 space-y-3 shadow-xs ${isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'}`}>
                <span className={`text-xs font-bold uppercase tracking-wider block border-b pb-2 ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-black'}`}>
                  Histórico do Pedido
                </span>

                <div className="space-y-3 text-xs">
                  {extrairHistoricoPedido(pedidoSelecionado).map((item, idx, arr) => {
                    const isLast = idx === arr.length - 1;
                    const isEdicao = item.tipo === 'edicao';
                    const rotuloStatus = isEdicao ? (item.status || 'Edição no Pedido') : (ROTULOS_STATUS_PEDIDO[item.status] || item.status);
                    return (
                      <div key={idx} className="flex items-start gap-2.5">
                        <div
                          className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                            isEdicao
                              ? 'bg-amber-400 ring-4 ring-amber-400/20'
                              : isLast
                              ? 'bg-emerald-500 ring-4 ring-emerald-500/20'
                              : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        />
                        <div>
                          <p className={`font-bold capitalize ${isEdicao ? 'text-amber-600 dark:text-amber-400' : isLast ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
                            {rotuloStatus}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] text-slate-500 font-normal">
                            <span>{formatarDataHoraHistorico(item.data)}</span>
                            {item.usuario && <span>• Por {item.usuario}</span>}
                          </div>
                          {item.detalhes && (
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detalhes}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      ) : (
        /* SE NENHUM PEDIDO ESTIVER SELECIONADO: EXIBIR A TABELA PRINCIPAL DE PEDIDOS (TELA001) */
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* HEADER DA LISTAGEM DE PEDIDOS (TELA001) */}
          <div className={`p-4 md:p-6 pb-3 space-y-4 border-b ${isDark ? 'bg-[#08131A] border-slate-800' : 'bg-slate-100 border-slate-300'}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-2xl">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <h1 className={`text-xl md:text-2xl font-black flex items-center gap-2 ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    <span>{pedidosAbertosCount} pedidos abertos</span>
                  </h1>
                  <p className={`text-xs mt-0.5 flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
                    <span>{pedidosFiltrados.length} pedidos listados</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      <span className="relative flex h-2 w-2">
                        {sincronizandoFundo && (
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        )}
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                      </span>
                      <span>Tempo real</span>
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSomAtivo(!somAtivo)}
                  className={`p-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    somAtivo
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                      : isDark ? 'bg-[#000000] border-slate-700 text-slate-300 hover:bg-slate-900' : 'bg-white border-2 border-slate-300 text-black hover:bg-slate-50'
                  }`}
                  title={somAtivo ? 'Som de novos pedidos ativado' : 'Som desativado'}
                >
                  {somAtivo ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span className="hidden sm:inline">{somAtivo ? 'Som Ativo' : 'Mudo'}</span>
                </button>
              </div>
            </div>

            {/* Barra de Pesquisa e Dropdowns Dinâmicos de Filtro */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 flex-wrap">
              {/* CAMPO DE BUSCA */}
              <div className="relative w-full md:w-56 lg:w-64 shrink-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Item ou cliente..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className={`w-full rounded-xl pl-9 pr-8 py-2 text-xs focus:outline-none focus:border-emerald-500 transition ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-100 placeholder:text-slate-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 font-medium'}`}
                />
                {busca && (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-0.5"
                    title="Limpar busca"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* DROPDOWN 1: STATUS PEDIDO */}
              <div className="relative shrink-0" ref={refDropdownStatusPedido}>
                <button
                  type="button"
                  onClick={() => {
                    setDropdownStatusPedidoAberto((prev) => !prev);
                    setDropdownStatusPagamentoAberto(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer border ${
                    statusFiltro !== 'todos'
                      ? isDark
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400 shadow-xs'
                        : 'bg-emerald-50 border-2 border-emerald-600 text-emerald-800 shadow-xs'
                      : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>
                    Status Pedido: {rotuloStatusPedidoBotao}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${dropdownStatusPedidoAberto ? 'rotate-180' : ''}`} />
                </button>

                {dropdownStatusPedidoAberto && (
                  <div className={`absolute top-full left-0 mt-1.5 w-60 rounded-2xl shadow-2xl border p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100 ${
                    isDark ? 'bg-[#0B151B] border-slate-700 text-slate-100' : 'bg-white border-2 border-slate-300 text-black'
                  }`}>
                    {/* Opção fixa: Todos os status */}
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFiltro('todos');
                        setDropdownStatusPedidoAberto(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition cursor-pointer font-semibold ${
                        statusFiltro === 'todos'
                          ? isDark
                            ? 'bg-emerald-600 text-white font-bold'
                            : 'bg-emerald-600 text-white font-bold'
                          : isDark
                            ? 'hover:bg-slate-800 text-slate-200'
                            : 'hover:bg-slate-100 text-black font-semibold'
                      }`}
                    >
                      <span>Todos os status</span>
                      <span className="text-[11px] opacity-80">({pedidosBase.length})</span>
                    </button>

                    <div className={`my-1 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`} />

                    {/* Opções dinâmicas (> 0) */}
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {opcoesStatusPedido.map((op) => {
                        const isSelected = statusFiltro === op.id;
                        return (
                          <button
                            key={op.id}
                            type="button"
                            onClick={() => {
                              setStatusFiltro(op.id);
                              setDropdownStatusPedidoAberto(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 rounded-xl text-xs flex items-center justify-between transition cursor-pointer ${
                              isSelected
                                ? isDark
                                  ? 'bg-emerald-600 text-white font-bold'
                                  : 'bg-emerald-600 text-white font-bold'
                                : isDark
                                  ? 'hover:bg-slate-800 text-slate-300 hover:text-white'
                                  : 'hover:bg-slate-100 text-black font-medium'
                            }`}
                          >
                            <span>{op.label}</span>
                            <span className="text-[11px] opacity-80">({op.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* DROPDOWN 2: STATUS PAGAMENTO */}
              <div className="relative shrink-0" ref={refDropdownStatusPagamento}>
                <button
                  type="button"
                  onClick={() => {
                    setDropdownStatusPagamentoAberto((prev) => !prev);
                    setDropdownStatusPedidoAberto(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer border ${
                    statusPagamentoFiltro !== 'todos'
                      ? isDark
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400 shadow-xs'
                        : 'bg-emerald-50 border-2 border-emerald-600 text-emerald-800 shadow-xs'
                      : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'
                  }`}
                >
                  <DollarSign className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>
                    Status Pagamento: {rotuloStatusPagamentoBotao}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${dropdownStatusPagamentoAberto ? 'rotate-180' : ''}`} />
                </button>

                {dropdownStatusPagamentoAberto && (
                  <div className={`absolute top-full left-0 mt-1.5 w-60 rounded-2xl shadow-2xl border p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100 ${
                    isDark ? 'bg-[#0B151B] border-slate-700 text-slate-100' : 'bg-white border-2 border-slate-300 text-black'
                  }`}>
                    {/* Opção fixa: Todos os pagamentos */}
                    <button
                      type="button"
                      onClick={() => {
                        setStatusPagamentoFiltro('todos');
                        setDropdownStatusPagamentoAberto(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition cursor-pointer font-semibold ${
                        statusPagamentoFiltro === 'todos'
                          ? isDark
                            ? 'bg-emerald-600 text-white font-bold'
                            : 'bg-emerald-600 text-white font-bold'
                          : isDark
                            ? 'hover:bg-slate-800 text-slate-200'
                            : 'hover:bg-slate-100 text-black font-semibold'
                      }`}
                    >
                      <span>Todos os pagamentos</span>
                      <span className="text-[11px] opacity-80">({pedidosBase.length})</span>
                    </button>

                    <div className={`my-1 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`} />

                    {/* Opções dinâmicas (> 0) */}
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {opcoesStatusPagamento.map((op) => {
                        const isSelected = statusPagamentoFiltro === op.id;
                        return (
                          <button
                            key={op.id}
                            type="button"
                            onClick={() => {
                              setStatusPagamentoFiltro(op.id);
                              setDropdownStatusPagamentoAberto(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 rounded-xl text-xs flex items-center justify-between transition cursor-pointer ${
                              isSelected
                                ? isDark
                                  ? 'bg-emerald-600 text-white font-bold'
                                  : 'bg-emerald-600 text-white font-bold'
                                : isDark
                                  ? 'hover:bg-slate-800 text-slate-300 hover:text-white'
                                  : 'hover:bg-slate-100 text-black font-medium'
                            }`}
                          >
                            <span>{op.label}</span>
                            <span className="text-[11px] opacity-80">({op.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* BOTÃO LIMPAR FILTROS (SE ATIVO) */}
              {(statusFiltro !== 'todos' || statusPagamentoFiltro !== 'todos' || busca) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFiltro('todos');
                    setStatusPagamentoFiltro('todos');
                    setBusca('');
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                      : 'text-slate-600 hover:text-black hover:bg-slate-200'
                  }`}
                  title="Limpar todos os filtros"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Limpar filtros</span>
                </button>
              )}
            </div>
          </div>

          {/* TABELA DE PEDIDOS (TELA001) */}
          <div className={`flex-1 overflow-auto px-4 md:px-6 pb-4 md:pb-6 ${isDark ? 'bg-[#08131A]' : 'bg-slate-100'}`}>
            {carregando && pedidos.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-slate-400 space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                <p className="text-sm">Carregando pedidos...</p>
              </div>
            ) : pedidosFiltrados.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 text-slate-500 space-y-2">
                <Package className="w-10 h-10 stroke-1" />
                <p className="text-sm font-medium">Nenhum pedido encontrado com os filtros selecionados.</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className={`border-b uppercase font-bold text-[11px] tracking-wider sticky top-0 z-20 shadow-xs ${isDark ? 'border-slate-800 text-slate-100 bg-[#000000]' : 'border-slate-300 text-black bg-white'}`}>
                    <th
                      className="py-2.5 px-2 font-bold cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition min-w-[85px]"
                      onClick={() => toggleOrdenacao('codigo')}
                    >
                      <div className="flex items-center gap-1">
                        <span>Código</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </div>
                    </th>
                    <th
                      className="py-2.5 px-2 font-bold cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition min-w-[95px]"
                      onClick={() => toggleOrdenacao('data')}
                    >
                      <div className="flex items-center gap-1">
                        <span>Data</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </div>
                    </th>
                    <th className="py-2.5 px-2.5 font-bold min-w-[130px]">Cliente</th>
                    <th className="py-2.5 px-2 font-bold min-w-[110px]">Vendedor</th>
                    <th className="py-2.5 px-2 font-bold text-center min-w-[70px]">Itens</th>
                    <th
                      className="py-2.5 px-2 font-bold cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition min-w-[85px]"
                      onClick={() => toggleOrdenacao('valor')}
                    >
                      <div className="flex items-center gap-1">
                        <span>Valor</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </div>
                    </th>
                    <th className="py-2.5 px-2 font-bold text-center min-w-[120px]">Status Pedido</th>
                    <th className="py-2.5 px-2 font-bold text-center min-w-[130px]">Status Pagamento</th>
                    <th className="py-2.5 px-2 font-bold text-center min-w-[115px]">Data Vencimento</th>
                    <th className="py-2.5 px-2 font-bold text-center min-w-[130px]">Ações</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-slate-800/90' : 'divide-slate-200'}`}>
                  {pedidosFiltrados.map((pedido) => {
                    const isCancelado = pedido.status === 'cancelado';
                    const totalItens = calcularTotalItens(pedido);
                    const isCatalogo = pedido.origem === 'catalogo_online';
                    const statusPag = resolverStatusPagamento(pedido);

                    return (
                      <tr
                        key={pedido.id}
                        onClick={() => setPedidoSelecionado(pedido)}
                        className={`transition group border-b cursor-pointer ${isDark ? 'hover:bg-slate-900/40 border-slate-800/90' : 'hover:bg-slate-100/60 border-slate-200'} ${isCancelado ? 'opacity-60' : ''}`}
                      >
                        <td className="py-2.5 px-2 whitespace-nowrap font-medium">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              title="Ver Recibo do Pedido"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPedidoReciboModal(pedido);
                              }}
                              className={`p-1 rounded-lg transition cursor-pointer ${isDark ? 'hover:bg-emerald-500/20 text-slate-400 hover:text-emerald-400' : 'hover:bg-slate-200 text-black hover:text-emerald-600'}`}
                            >
                              <Receipt className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Abrir Detalhes do Pedido (TELA002)"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPedidoSelecionado(pedido);
                              }}
                              className={`font-bold hover:underline cursor-pointer ${
                                isCancelado ? 'line-through text-slate-400' : (isDark ? 'text-slate-200 group-hover:text-emerald-400' : 'text-black group-hover:text-emerald-600')
                              }`}
                            >
                              #{isCatalogo ? `c-${pedido.numero_pedido}` : pedido.numero_pedido}
                            </button>
                          </div>
                        </td>

                        <td className={`py-2.5 px-2 whitespace-nowrap ${isDark ? 'text-slate-300' : 'text-black font-medium'}`}>
                          <span className={isCancelado ? 'line-through' : ''}>
                            {formatarData(pedido.data_venda || pedido.criado_em || '')}
                          </span>
                        </td>

                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <span className={`font-semibold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                              {pedido.cliente?.nome || 'Cliente Avulso (Balcão)'}
                            </span>
                            {pedido.observacoes && (
                              <BadgeRestricaoPedido
                                observacao={pedido.observacoes}
                                pedido={pedido}
                                compacto={true}
                              />
                            )}
                          </div>
                        </td>

                        <td className={`py-2.5 px-2 whitespace-nowrap ${isDark ? 'text-slate-300' : 'text-black font-medium'}`}>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1.5">
                              {pedido.origem === 'mercadolivre' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFE600]/20 border border-[#FFE600]/40 text-amber-500 font-black text-[11px]">
                                  <ShoppingBag className="w-3 h-3 text-[#FFE600]" />
                                  Mercado Livre
                                </span>
                              ) : (
                                <>
                                  <User className={`w-3.5 h-3.5 ${isDark ? 'text-slate-300' : 'text-black'}`} />
                                  <span className={`font-medium ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                    {obterRotuloCanalPedido(pedido, { fallbackVendedor: 'Vendedor' })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPedidoItensModal(pedido);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition cursor-pointer shadow-xs ${
                              isDark
                                ? 'bg-[#000000] border-slate-700 text-slate-200 hover:bg-slate-900'
                                : 'bg-white border-2 border-slate-300 text-black hover:bg-slate-50 font-bold'
                            }`}
                          >
                            <Package className={`w-3 h-3 ${isDark ? 'text-slate-400' : 'text-black'}`} />
                            <span>{totalItens} {totalItens === 1 ? 'item' : 'itens'}</span>
                          </button>
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span className={`font-bold font-mono ${isDark ? 'text-white' : 'text-black'}`}>
                            {formatarMoeda(pedido.valor_total || 0)}
                          </span>
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap text-center">
                          {(() => {
                            const infoVenc = obterInfoVencimentoFiado(pedido);
                            const temFiadoEmAberto = (pedido.pagamentos || []).some((pag: any) => pag.eh_pagamento_fiado || pag.forma_pagamento?.tipo === 'fiado') && !pedido.fiado_quitado;
                            const estaVencido = pedido.status === 'vencido' || (temFiadoEmAberto && pedido.status !== 'concluido' && pedido.status !== 'cancelado' && infoVenc.estaVencido);
                            const statusExibicao = estaVencido ? 'vencido' : pedido.status;
                            const ehEstadoFinal = pedido.status === 'concluido' || pedido.status === 'cancelado';

                            return (
                              <button
                                type="button"
                                disabled={ehEstadoFinal}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!ehEstadoFinal) {
                                    setPedidoAlterarStatusModal(pedido);
                                  }
                                }}
                                title={ehEstadoFinal ? `Status final (${pedido.status})` : 'Clique para alterar o status do pedido'}
                                className={`inline-flex items-center transition-all ${
                                  ehEstadoFinal 
                                    ? 'opacity-85 cursor-default' 
                                    : 'cursor-pointer hover:scale-105 hover:brightness-110 active:scale-95'
                                }`}
                              >
                                {getStatusBadge(statusExibicao as StatusPedido, pedido)}
                              </button>
                            );
                          })()}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap text-center relative">
                          <BadgeStatusPagamentoPedido
                            pedido={pedido}
                            statusPag={statusPag}
                            isDark={isDark}
                          />
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap text-center">
                          {(statusPag === 'fiado' || statusPag === 'caderneta') ? (() => {
                            const infoVenc = obterInfoVencimentoFiado(pedido);
                            return (
                              <span className={`text-xs font-medium ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>
                                {infoVenc.formatada}
                              </span>
                            );
                          })() : (
                            <span className="text-slate-400 font-mono text-xs">-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {pedido.status === 'cancelado' ? (
                              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30">
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Cancelado</span>
                              </div>
                            ) : (
                              <>
                                {Boolean((pedido.comprovante_pagamento_url || '').trim()) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPedidoComprovanteModal(pedido);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900'}`}
                                    title="Visualizar comprovante Pix enviado pelo cliente"
                                  >
                                    <Paperclip className="w-3.5 h-3.5" />
                                    <span>Comprovante</span>
                                  </button>
                                )}

                                {pedidoPossuiServicoOuAgendamento(pedido) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAbrirAgendaDoPedido(pedido);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold whitespace-nowrap bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-xs transition cursor-pointer active:scale-95"
                                    title={
                                      ehAgendamentoComboOuGerencia(agendamentosComboPorPedido[pedido.id])
                                        ? 'Organizar Agenda do Combo'
                                        : 'Abrir Agenda do Serviço'
                                    }
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                    <span>Agenda</span>
                                  </button>
                                )}

                                {podeEditarPedido(pedido) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleEditarPedido(pedido);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'}`}
                                    title="Editar itens e informações do pedido no PDV"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                    <span>Alterar</span>
                                  </button>
                                )}

                                {/* BOTÃO ETIQUETA MERCADO ENVIOS */}
                                {pedido.origem === 'mercadolivre' && pedido.ml_shipment_id && (
                                  <button
                                    type="button"
                                    disabled={imprimindoEtiquetaMlId === pedido.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleImprimirEtiquetaMl(pedido);
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-black shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-50 ${
                                      pedido.ml_etiqueta_impressa
                                        ? 'bg-emerald-500/10 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                                        : 'bg-[#FFE600] hover:bg-[#F5DC00] text-slate-950 border border-amber-400'
                                    }`}
                                    title="Imprimir etiqueta oficial do Mercado Envios (PDF)"
                                  >
                                    {imprimindoEtiquetaMlId === pedido.id ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Gerando...</span>
                                      </>
                                    ) : (
                                      <>
                                        <Printer className="w-3.5 h-3.5" />
                                        <span>{pedido.ml_etiqueta_impressa ? 'Reimprimir' : 'Imprimir Etiqueta'}</span>
                                      </>
                                    )}
                                  </button>
                                )}

                                {statusPag === 'aguardando_pesagem' ? (() => {
                                  const rotulosBtn = obterRotulosGrandeza(
                                    extrairUnidadesAferiveisDeItens(pedido.itens || pedido.itens_pedido || [])
                                  );
                                  return (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setPedidoParaPesagem(pedido);
                                      }}
                                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-medium' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                                      title={rotulosBtn.subtituloModal}
                                    >
                                      <Scale className="w-3.5 h-3.5" />
                                      <span>{rotulosBtn.rotuloBotaoAcao}</span>
                                    </button>
                                  );
                                })() : (!ehPedidoExclusivoServico(pedido.itens || pedido.itens_pedido) && !resolverProvedorEntrega(pedido).isRetirada && pedido.status === 'aguardando_envio' && !pedido.forma_entrega_id && !pedido.nome_transportadora && Number(pedido.valor_frete || 0) === 0 && ((pedido as any).tipo_entrega === 'envio' || (pedido as any).tipo_atendimento === 'entrega')) ? (
                                  /* ETAPA 1: Escolher Envio (obrigatório antes do recebimento quando frete a calcular) */
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPedidoEscolherEnvio(pedido);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'}`}
                                    title="Definir modalidade de envio do pedido"
                                  >
                                    <Truck className="w-3.5 h-3.5" />
                                    <span>Escolher Envio</span>
                                  </button>
                                ) : (!ehPedidoExclusivoServico(pedido.itens || pedido.itens_pedido) && !resolverProvedorEntrega(pedido).isRetirada && resolverProvedorEntrega(pedido).prov !== 'retirada_loja' && (pedido.status === 'aguardando_envio' || pedido.status === 'confirmado' || (pedido.status === 'pendente' && (statusPag === 'pago' || statusPag === 'fiado' || statusPag === 'caderneta')))) ? (
                                  (() => {
                                    const { prov, pe } = resolverProvedorEntrega(pedido);
                                    const isUber = prov === 'uber' || (pe?.transportadora_nome || '').toLowerCase().includes('uber');
                                    const isMelhorEnvio = prov === 'melhor_envio';
                                    const estaPagoOuFiado = statusPag === 'pago' || statusPag === 'fiado' || statusPag === 'caderneta';
                                    const permiteDespachoSemPagamento = prov === 'frete_proprio' || prov === 'retirada_loja';
                                    const isGerando = despachandoPedidoId === pedido.id;

                                    return (
                                      <div className="flex items-center gap-1">
                                        {!estaPagoOuFiado && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setPedidoReceberModal(pedido);
                                            }}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'}`}
                                            title="Receber pagamento"
                                          >
                                            <DollarSign className="w-3.5 h-3.5" />
                                            <span>Receber</span>
                                          </button>
                                        )}

                                        {estaPagoOuFiado && (
                                          <button
                                            type="button"
                                            disabled={isGerando}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleDespacharPedido(pedido);
                                            }}
                                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold shadow-xs transition cursor-pointer active:scale-95 disabled:opacity-60 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-500 text-white' : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-sm'}`}
                                            title={isUber ? 'Chamar Uber Flash / Direct' : isMelhorEnvio ? 'Gerar Envio no Melhor Envio' : 'Confirmar Envio'}
                                          >
                                            {isGerando ? (
                                              <>
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                <span>Gerando...</span>
                                              </>
                                            ) : (
                                              <>
                                                <Truck className="w-3.5 h-3.5" />
                                                <span>
                                                  {isUber ? 'Chamar Uber' : isMelhorEnvio ? 'Gerar Envio' : 'Confirmar Envio'}
                                                </span>
                                              </>
                                            )}
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : statusPag !== 'pago' && statusPag !== 'fiado' && statusPag !== 'caderneta' ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPedidoReceberModal(pedido);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'}`}
                                  >
                                    <DollarSign className="w-3.5 h-3.5" />
                                    <span>Receber</span>
                                  </button>
                                ) : (pedido.status === 'enviado' || pedido.status === 'saiu_para_entrega' || pedido.status === 'entregue') ? (
                                  /* ETAPA 3: Concluir Pedido com ações de rastreio ao vivo para Uber */
                                  <div className="flex items-center gap-1">
                                    {(() => {
                                      const { prov, pe, provNome, isRetirada } = resolverProvedorEntrega(pedido);
                                      const link = (pedido.link_rastreio || pe?.link_rastreio || '').trim();
                                      const cod = (pedido.codigo_rastreio || pe?.codigo_rastreio || '').trim();

                                      const temEtiqueta =
                                        !isRetirada &&
                                        (prov === 'melhor_envio' ||
                                         prov === 'uber' ||
                                         pe?.provedor === 'uber' ||
                                         pe?.tipo_operacao === 'correios' ||
                                         pe?.tipo_operacao === 'transportadora' ||
                                         pe?.servico_correios ||
                                         pe?.nome_transportadora ||
                                         pedido.servico_correios ||
                                         pedido.nome_transportadora ||
                                         Boolean(pedido.endereco_entrega) ||
                                         (pedido as any).tipo_entrega === 'envio');

                                      const ehMelhorEnvio =
                                        prov === 'melhor_envio' ||
                                        pe?.provedor === 'melhor_envio' ||
                                        (pedido as any)?.tipo_operacao === 'melhor_envio';

                                      const ehTranspManual =
                                        !ehMelhorEnvio &&
                                        (provNome.toLowerCase().includes('transportadora') ||
                                        provNome.toLowerCase().includes('jadlog') ||
                                        pe?.tipo_operacao === 'transportadora' ||
                                        (pedido as any)?.tipo_operacao === 'transportadora' ||
                                        Boolean(pe?.transportadora_id));

                                      const ehCorreios =
                                        !ehMelhorEnvio &&
                                        !ehTranspManual &&
                                        (provNome.toLowerCase().includes('correios') ||
                                        pe?.tipo_operacao === 'correios' ||
                                        (pedido as any)?.tipo_operacao === 'correios' ||
                                        Boolean(pedido.servico_correios || pe?.servico_correios) ||
                                        detectarServicoPorCodigo(cod) !== null);

                                      const ehUber =
                                        !ehCorreios &&
                                        !ehMelhorEnvio &&
                                        (prov === 'uber' ||
                                        (pedido.nome_app && pedido.nome_app.toLowerCase().includes('uber')) ||
                                        link.includes('uber.com') ||
                                        link.includes('ubr.to'));

                                      return (
                                        <>
                                          {(ehMelhorEnvio || temEtiqueta) && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setPedidoEtiquetaModal(pedido);
                                              }}
                                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${
                                                ehMelhorEnvio
                                                  ? isDark
                                                    ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200'
                                                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'
                                                  : 'bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200'
                                              }`}
                                              title="Imprimir Etiqueta de Envio"
                                            >
                                              <Tag className="w-3.5 h-3.5" />
                                              <span>Etiqueta</span>
                                            </button>
                                          )}

                                          {ehMelhorEnvio && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setPedidoRastreioModal(pedido);
                                              }}
                                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-200' : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black font-bold'}`}
                                              title="Acompanhar Rastreamento em Tempo Real"
                                            >
                                              <Package className="w-3.5 h-3.5" />
                                              <span>Rastrear</span>
                                            </button>
                                          )}

                                          {ehTranspManual && cod && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleRastrearTransportadora(pedido);
                                              }}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 shadow-xs transition cursor-pointer active:scale-95"
                                              title="Rastrear envio na Transportadora"
                                            >
                                              <ExternalLink className="w-3.5 h-3.5" />
                                              <span>Rastrear</span>
                                            </button>
                                          )}

                                          {ehCorreios && cod && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                try {
                                                  navigator.clipboard.writeText(cod);
                                                } catch {}
                                                mostrarToast('Código de rastreio copiado! Cole na página dos Correios.');
                                                window.open('https://rastreamento.correios.com.br/app/index.php', '_blank');
                                              }}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 shadow-xs transition cursor-pointer active:scale-95"
                                              title="Rastrear"
                                            >
                                              <Package className="w-3.5 h-3.5" />
                                              <span>Rastrear</span>
                                            </button>
                                          )}

                                          {ehUber && (link || cod) && (
                                            <>
                                              {link && ehUrlEtiquetaValida(link) && (
                                                <a
                                                  href={link}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 shadow-xs transition cursor-pointer active:scale-95"
                                                  onClick={(e) => e.stopPropagation()}
                                                  title="Abrir mapa de rastreio ao vivo da Uber Direct"
                                                >
                                                  <Navigation className="w-3 h-3" />
                                                  <span>Rastrear</span>
                                                  <ExternalLink className="w-3 h-3" />
                                                </a>
                                              )}
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleCompartilharRastreioUber(pedido);
                                                }}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 shadow-xs transition cursor-pointer active:scale-95"
                                                title="Enviar link de rastreio da Uber no WhatsApp"
                                              >
                                                <MessageCircle className="w-3.5 h-3.5" />
                                              </button>
                                            </>
                                          )}
                                        </>
                                      );
                                    })()}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        atualizarStatus(pedido.id, 'concluido', undefined, true);
                                      }}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500' : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-sm'}`}
                                      title="Concluir Pedido Entregue"
                                    >
                                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                      <span>Concluir</span>
                                    </button>
                                  </div>
                                ) : (pedido.status === 'pendente' && statusPag !== 'pago' && statusPag !== 'fiado' && statusPag !== 'caderneta') ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      atualizarStatus(pedido.id, 'confirmado');
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500' : 'bg-blue-600 hover:bg-blue-700 text-white border border-blue-700 shadow-sm'}`}
                                    title="Confirmar Pedido (Avançar de Pendente para Confirmado)"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Confirmar</span>
                                  </button>
                                ) : (pedido.status === 'pronto_para_retirar' || ((pedido.status === 'confirmado' || pedido.status === 'pendente' || pedido.status === 'aguardando_envio' || pedido.status === 'em_separacao' || pedido.status === 'em_expedicao') && (resolverProvedorEntrega(pedido).isRetirada || resolverProvedorEntrega(pedido).prov === 'retirada_loja')) || ((pedido.status === 'confirmado' || pedido.status === 'pendente' || pedido.status === 'aguardando_envio') && ehPedidoExclusivoServico(pedido.itens || pedido.itens_pedido))) ? (
                                  (() => {
                                    const ehLabelRetirada = (resolverProvedorEntrega(pedido).isRetirada || resolverProvedorEntrega(pedido).prov === 'retirada_loja') && !ehPedidoExclusivoServico(pedido.itens || pedido.itens_pedido);
                                    return (
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          atualizarStatus(pedido.id, 'concluido', undefined, true);
                                        }}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold shadow-xs transition cursor-pointer active:scale-95 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500' : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-sm'}`}
                                        title={ehLabelRetirada ? 'Confirmar retirada na loja e concluir pedido' : 'Concluir Pedido'}
                                      >
                                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                        <span>{ehLabelRetirada ? 'Confirmar Retirada' : 'Concluir Pedido'}</span>
                                      </button>
                                    );
                                  })()
                                ) : pedido.status !== 'concluido' ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPedidoAlterarStatusModal(pedido);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 border border-slate-300/80 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 shadow-xs transition cursor-pointer active:scale-95"
                                    title="Alterar status do pedido"
                                  >
                                    <span>Alterar</span>
                                  </button>
                                ) : (
                                  <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Concluído</span>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: CANCELAR PEDIDO? (TELA004)                                      */}
      {/* ========================================================================= */}
      {modalCancelarPedidoAberto && pedidoSelecionado && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className={`w-full max-w-md rounded-3xl p-6 space-y-4 shadow-2xl animate-in zoom-in-95 ${isDark ? 'bg-[#08131A] border-2 border-slate-400 text-slate-100' : 'bg-slate-100 border-2 border-slate-300 text-black'}`}>
            <div className="flex items-center justify-between text-xs">
              <span className={`font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                Pedido #{pedidoSelecionado.numero_pedido} • R$ {Number(pedidoSelecionado.valor_total || 0).toFixed(2)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setModalCancelarPedidoAberto(false);
                  setMotivoCancelamentoPedido('');
                }}
                className={`hubi-btn-close-x p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="w-14 h-14 rounded-full bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 flex items-center justify-center mx-auto">
              <Ban className="w-7 h-7" />
            </div>

            <div className="text-center space-y-1">
              <h3 className={`text-lg font-black ${isDark ? 'text-slate-100' : 'text-black'}`}>Cancelar pedido?</h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-900 font-medium'}`}>
                Esta ação cancelará o pedido de <strong className={isDark ? 'text-slate-200' : 'text-black font-bold'}>{pedidoSelecionado.cliente?.nome || 'Cliente Balcão'}</strong>.
              </p>
            </div>

            {/* Aviso de impacto operacional */}
            <div className={`p-3 rounded-2xl space-y-1.5 text-xs text-left ${isDark ? 'bg-[#000000] border border-slate-700 text-amber-300' : 'bg-white border-2 border-slate-300 text-black'}`}>
              <div className="flex items-center gap-1.5 font-bold text-amber-500 dark:text-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Impacto Operacional Automático:</span>
              </div>
              <ul className={`text-[11px] space-y-1 list-disc list-inside leading-tight ${isDark ? 'text-amber-300/90' : 'text-black font-medium'}`}>
                <li><strong className="font-semibold">Estorno de estoque:</strong> As unidades dos itens retornarão automaticamente ao inventário.</li>
                <li><strong className="font-semibold">Cancelamento financeiro:</strong> Lançamentos de fiado e saldo devedor vinculados serão estornados.</li>
              </ul>
            </div>

            {/* Motivo do Cancelamento Obrigatório */}
            <div className="text-left space-y-1">
              <label className={`text-xs font-bold block ${isDark ? 'text-slate-300' : 'text-black'}`}>
                Motivo do Cancelamento <span className="text-rose-500">*</span>:
              </label>
              <textarea
                value={motivoCancelamentoPedido}
                onChange={(e) => setMotivoCancelamentoPedido(e.target.value)}
                placeholder="Informe detalhadamente a razão do cancelamento (ex: Desistência do cliente, erro no pedido)..."
                rows={2}
                className={`w-full rounded-xl p-2.5 text-xs resize-none focus:outline-none ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-rose-500' : 'bg-white border-2 border-slate-300 text-black placeholder:text-slate-400 font-medium focus:border-rose-500'}`}
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setModalCancelarPedidoAberto(false);
                  setMotivoCancelamentoPedido('');
                }}
                disabled={cancelandoPedido}
                className={`hubi-btn-neutral px-5 py-2.5 rounded-xl font-semibold text-xs transition cursor-pointer ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-300' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'}`}
              >
                Voltar
              </button>

              <button
                type="button"
                disabled={!motivoCancelamentoPedido.trim() || cancelandoPedido}
                onClick={handleConfirmarCancelarPedido}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {cancelandoPedido ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                <span>{cancelandoPedido ? 'Cancelando...' : 'Confirmar Cancelamento'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* GAVETA 2: CONCLUIR VENDA (TELA005)                                       */}
      {/* ========================================================================= */}
      {gavetaConcluirVendaAberta && pedidoSelecionado && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end animate-in fade-in">
          <div className={`w-full max-w-md h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-200 ${isDark ? 'bg-[#08131A] border-l-2 border-slate-400 text-slate-100' : 'bg-slate-100 border-l-2 border-slate-300 text-black'}`}>
            <div className={`p-4 border-b flex items-center justify-between ${isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
              <h3 className={`text-base font-bold ${isDark ? 'text-slate-100' : 'text-black'}`}>Concluir venda</h3>
              <button
                type="button"
                onClick={() => setGavetaConcluirVendaAberta(false)}
                className={`hubi-btn-close-x p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div>
                <h4 className={`text-2xl font-black ${isDark ? 'text-slate-100' : 'text-black'}`}>
                  R$ {Number(pedidoSelecionado.valor_total || 0).toFixed(2)}
                </h4>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600 font-medium'}`}>
                  de {pedidoSelecionado.cliente?.nome || 'Cliente Avulso (Balcão)'}
                </p>
              </div>

              <div className="space-y-3">
                <span className="text-xs font-bold text-slate-300 block">Selecione o meio de pagamento</span>

                <div className="space-y-2">
                  {[
                    { id: 'dinheiro', label: 'Dinheiro', icon: Coins },
                    { id: 'cartao_debito', label: 'Cartão de Débito', icon: CreditCard },
                    { id: 'cartao_credito', label: 'Cartão de Crédito', icon: CreditCard },
                    { id: 'pix', label: 'Pix', icon: Wallet },
                    { id: 'fiado', label: 'Venda Fiado', icon: FileText },
                    { id: 'saldo_cliente', label: 'Saldo Cliente', icon: User },
                    { id: 'link_pagamento', label: 'Link de Pagamento', icon: ExternalLink },
                    { id: 'outros', label: 'Outros', icon: DollarSign }
                  ].map((m) => {
                    const IconComp = m.icon;
                    const isSel = meioPagamentoConclusao === m.id;
                    return (
                      <div
                        key={m.id}
                        onClick={() => setMeioPagamentoConclusao(m.id)}
                        className={`p-3 rounded-2xl border transition cursor-pointer flex flex-col gap-2 ${
                          isSel
                            ? isDark ? 'bg-[#000000] border-2 border-emerald-500' : 'bg-white border-2 border-emerald-600 shadow-sm'
                            : isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700' : 'bg-white hover:bg-slate-50 border-2 border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${isSel ? 'border-emerald-400 bg-emerald-500' : 'border-slate-600'}`}>
                            {isSel && <div className="w-1.5 h-1.5 rounded-full bg-slate-950"></div>}
                          </div>
                          <IconComp className={`w-4 h-4 ${isSel ? 'text-emerald-400' : isDark ? 'text-slate-400' : 'text-black'}`} />
                          <span className={`text-xs font-bold ${isSel ? 'text-slate-100' : isDark ? 'text-slate-300' : 'text-black'}`}>
                            {m.label}
                          </span>
                        </div>

                        {/* Se Dinheiro selecionado: input do valor recebido */}
                        {isSel && m.id === 'dinheiro' && (
                          <div className={`pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <label className={`text-[10px] block mb-1 ${isDark ? 'text-slate-400' : 'text-black font-semibold'}`}>Valor recebido</label>
                            <input
                              type="text"
                              value={valorRecebidoConclusao}
                              onChange={(e) => setValorRecebidoConclusao(e.target.value)}
                              className={`w-full rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-500 ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-100' : 'bg-white border-2 border-slate-300 text-black'}`}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className={`p-4 border-t flex items-center justify-end gap-2.5 ${isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
              <button
                type="button"
                onClick={() => setGavetaConcluirVendaAberta(false)}
                className={`px-3.5 py-2.5 rounded-xl text-xs transition cursor-pointer ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-300 font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleSalvarMeioPagamento}
                disabled={salvandoConclusao}
                className={`px-4 py-2.5 rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-emerald-400 font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
              >
                {salvandoConclusao ? (
                  <Loader2 className={`w-4 h-4 animate-spin ${isDark ? 'text-emerald-400' : 'text-black'}`} />
                ) : (
                  <FileText className={`w-4 h-4 ${isDark ? 'text-emerald-400' : 'text-black'}`} />
                )}
                <span>Salvar</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmarConcluirVenda}
                disabled={salvandoConclusao}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-black' : 'bg-emerald-300 hover:bg-emerald-400 border border-emerald-400 text-black'}`}
              >
                {salvandoConclusao ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Concluindo...</span>
                  </>
                ) : (
                  <span>Concluir venda</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: RECIBO COMPLETO (TELA007 / TELA008)                             */}
      {/* ========================================================================= */}
      {pedidoReciboModal && (
        <ReciboPedidoModal
          isOpen={Boolean(pedidoReciboModal)}
          pedido={pedidoReciboModal}
          loja={loja}
          onClose={() => setPedidoReciboModal(null)}
          onEditarRecibo={() => setModalConfigurarReciboAberto(true)}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: EDITAR DESCONTO                                                 */}
      {/* ========================================================================= */}
      {modalDescontoAberto && pedidoSelecionado && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className={`w-full max-w-sm rounded-3xl p-5 space-y-4 shadow-2xl ${isDark ? 'bg-[#08131A] border-2 border-slate-400' : 'bg-slate-100 border-2 border-slate-300'}`}>
            <div className={`flex items-center justify-between border-b pb-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-black'}`}>Editar Desconto</h3>
              <button
                type="button"
                onClick={() => setModalDescontoAberto(false)}
                className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs ${isDark ? 'text-slate-400' : 'text-black font-semibold'}`}>Valor do desconto (R$)</label>
              <input
                type="text"
                value={novoDescontoValor}
                onChange={(e) => setNovoDescontoValor(e.target.value)}
                placeholder="0.00"
                className={`w-full rounded-xl px-3.5 py-2 text-xs font-bold focus:outline-none focus:border-emerald-500 ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-100' : 'bg-white border-2 border-slate-300 text-black'}`}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalDescontoAberto(false)}
                className={`px-4 py-2 rounded-xl text-xs transition cursor-pointer ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-300 hover:bg-slate-900 font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSalvarDesconto}
                className={`px-4 py-2 rounded-xl text-xs transition cursor-pointer ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold shadow-sm'}`}
              >
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CONFIGURAR RECIBO (TELA010) */}
      <ModalConfigurarRecibo
        aberto={modalConfigurarReciboAberto}
        onClose={() => setModalConfigurarReciboAberto(false)}
      />

      {/* MODAL DE ITENS DO PEDIDO (TELA008) */}
      <ModalItensPedido
        isOpen={!!pedidoItensModal}
        pedido={pedidoItensModal}
        onClose={() => setPedidoItensModal(null)}
        onConsultarProduto={handleConsultarProduto}
        onAbrirPesagem={(p) => setPedidoParaPesagem(p)}
      />

      {/* MODAL DE CONFERÊNCIA DE PESAGEM / BALANÇA */}
      <ModalConferenciaPesagemPedido
        isOpen={Boolean(pedidoParaPesagem)}
        pedido={pedidoParaPesagem}
        loja={loja}
        usuarioId={usuario?.id}
        onClose={() => setPedidoParaPesagem(null)}
        onPesagemConfirmada={(pedidoAtualizado) => {
          setPedidos((prev) =>
            prev.map((p) => (p.id === pedidoAtualizado.id ? { ...p, ...pedidoAtualizado } : p))
          );
        }}
      />

      </div>

      {/* MODAL DE DETALHES DO PRODUTO */}
      <ModalDetalhesProduto
        isOpen={!!produtoDetalhesModal}
        produto={produtoDetalhesModal}
        onClose={() => setProdutoDetalhesModal(null)}
      />

      {/* MODAL INTERATIVO DE TROCA DE STATUS DO PEDIDO */}
      <ModalAlterarStatusPedido
        isOpen={Boolean(pedidoAlterarStatusModal)}
        pedido={pedidoAlterarStatusModal}
        loja={loja}
        atualizandoStatusRapido={atualizandoStatusRapido}
        onClose={() => setPedidoAlterarStatusModal(null)}
        onAlterarStatus={async (pedidoId, novoStatus) => {
          setAtualizandoStatusRapido(true);
          await atualizarStatus(pedidoId, novoStatus);
          setAtualizandoStatusRapido(false);
        }}
        onCancelarPedido={(ped) => {
          setPedidoSelecionado(ped);
          setModalCancelarPedidoAberto(true);
        }}
        onReceberPagamento={(ped) => {
          setPedidoReceberModal(ped);
          setConcluirAposReceber(false);
        }}
      />

      {/* MODAL OFICIAL DE PAGAMENTO & FECHAMENTO */}
      <ModalPagamentoFechamento
        isOpen={!!pedidoReceberModal}
        pedido={pedidoReceberModal}
        concluirAoQuitar={concluirAposReceber}
        onClose={() => {
          setPedidoReceberModal(null);
          setConcluirAposReceber(false);
        }}
        onPagamentoConcluido={async (pedidoAtualizado) => {
          setPedidoReceberModal(null);
          setConcluirAposReceber(false);
          if (pedidoAtualizado) {
            // Atualização imediata em memória na lista de /orders (sem esperar refetch completo)
            setPedidos((prev) => {
              const atualizados = prev.map((p) =>
                p.id === pedidoAtualizado.id ? { ...p, ...pedidoAtualizado } : p
              );
              pedidosRef.current = atualizados;
              return atualizados;
            });
            if (pedidoSelecionado?.id === pedidoAtualizado.id) {
              setPedidoSelecionado((prev) => (prev ? { ...prev, ...pedidoAtualizado } : pedidoAtualizado));
            }
            if (pedidoAtualizado.status === 'pendente') {
              let peAtual = (pedidoAtualizado as any).pedido_entregas || pedidoAtualizado.pedido_entrega || null;
              if (!peAtual) {
                peAtual = await ShippingOrchestrator.buscarPedidoEntrega(pedidoAtualizado.id).catch(() => null);
              }
              const peNormalizado = Array.isArray(peAtual) ? (peAtual[0] || null) : peAtual;
              const { isRetirada } = resolverProvedorEntrega(pedidoAtualizado, peNormalizado);
              const ehRetiradaFinal = isRetirada || ehPedidoRetiradaOuSemEntregaExterna(pedidoAtualizado, peNormalizado);
              const ehExclusivoServico = ehPedidoExclusivoServico(
                pedidoAtualizado.itens || pedidoAtualizado.itens_pedido
              );
              const proxStatus = ehExclusivoServico
                ? 'confirmado'
                : ehRetiradaFinal
                ? resolverStatusPosPagamentoRetirada(loja)
                : 'aguardando_envio';
              await atualizarStatus(pedidoAtualizado.id, proxStatus);
            }
          }
          // Refresh completo silencioso em segundo plano (sem ativar spinner global na tabela)
          void carregarPedidos(false, true);
        }}
      />

      {/* MODAL EDITOR COMPLETO DE AGENDA DO COMBO (MULTI-DIAS / HORÁRIOS / EQUIPE) */}
      {agendamentoParaGerenciarCombo && loja && (
        <ModalGerenciarAgendaCombo
          isOpen={Boolean(agendamentoParaGerenciarCombo)}
          onClose={() => setAgendamentoParaGerenciarCombo(null)}
          agendamento={agendamentoParaGerenciarCombo}
          loja={loja}
          usuarioResponsavelId={usuario?.id}
          colaboradoresPrestadores={colaboradoresPrestadores}
          onAgendaConfirmada={(agAtualizado) => {
            setAgendamentoParaGerenciarCombo(null);
            setAgendamentosComboPorPedido((prev) => {
              const next = { ...prev };
              if (agAtualizado.pedido_id) {
                delete next[agAtualizado.pedido_id];
              }
              return next;
            });
            if (pedidoIdsAtivosChave) {
              carregarAgendamentosComboPendentes(pedidoIdsAtivosChave.split(','));
            }
            carregarPedidos(false, true);
          }}
        />
      )}

      {/* [AGENDA-PEDIDOS] MODAL REMARCAR HORÁRIO DO ATENDIMENTO DIRETO EM PEDIDOS */}
      {agendamentoParaRemarcar && loja && (
        <ModalRemarcarAgendamento
          isOpen={Boolean(agendamentoParaRemarcar)}
          onClose={() => setAgendamentoParaRemarcar(null)}
          agendamento={agendamentoParaRemarcar}
          duracaoMinutos={
            agendamentoParaRemarcar.produto?.duracao_estimada_minutos ||
            agendamentoParaRemarcar.duracao_minutos ||
            30
          }
          profissionais={
            colaboradoresPrestadores.length > 0
              ? colaboradoresPrestadores
              : usuarios.filter((u) => u.ativo !== false)
          }
          onRemarcado={() => {
            setAgendamentoParaRemarcar(null);
            mostrarSucesso('Agendamento remarcado com sucesso!');
            if (pedidoIdsAtivosChave) {
              carregarAgendamentosComboPendentes(pedidoIdsAtivosChave.split(','));
            }
            void carregarPedidos(false, true);
          }}
        />
      )}

      {/* MODAL DE RECEBER PAGAMENTO DO FIADO (COM DEVOLUÇÃO DE CRÉDITO) */}
      <ModalReceberFiado
        isOpen={!!pedidoReceberFiadoModal}
        pedido={pedidoReceberFiadoModal}
        cliente={clientes.find(c => c.id === pedidoReceberFiadoModal?.cliente_id) || (pedidoReceberFiadoModal?.cliente as any) || null}
        onClose={() => setPedidoReceberFiadoModal(null)}
        onRecebimentoConcluido={(pedidoAtualizado) => {
          setPedidoReceberFiadoModal(null);
          if (pedidoAtualizado && pedidoSelecionado?.id === pedidoAtualizado.id) {
            setPedidoSelecionado(pedidoAtualizado);
          }
          carregarPedidos();
        }}
      />

      {/* MODAL NOVO CLIENTE */}
      <ModalNovoCliente
        isOpen={modalNovoClienteAberto}
        onClose={() => {
          setModalNovoClienteAberto(false);
          setClienteParaEditar(null);
        }}
        clienteEditar={clienteParaEditar}
        onClienteCadastrado={handleClienteCriado}
      />

      {/* MODAL DESPACHO REUTILIZÁVEL (DESKTOP) */}
      <ModalDespacharPedido
        isOpen={modalDespachoAberto && Boolean(pedidoParaDespacho || pedidoSelecionado)}
        onClose={() => {
          setModalDespachoAberto(false);
          setPedidoParaDespacho(null);
        }}
        pedido={pedidoParaDespacho || pedidoSelecionado}
        entrega={entregaPedido}
        loja={loja}
        onDespachado={() => {
          setModalDespachoAberto(false);
          setPedidoParaDespacho(null);
          carregarPedidos();
        }}
      />



      {/* MODAL IMPRIMIR ETIQUETA DE ENVIO */}
      <ModalImprimirEtiqueta
        isOpen={!!pedidoEtiquetaModal}
        pedido={pedidoEtiquetaModal}
        loja={loja}
        onClose={() => setPedidoEtiquetaModal(null)}
      />

      {/* MODAL RASTREIO E TIMELINE DA ENTREGA */}
      <ModalRastreioPedido
        isOpen={Boolean(pedidoRastreioModal)}
        pedido={pedidoRastreioModal}
        entrega={entregaPedido}
        loja={loja}
        onClose={() => setPedidoRastreioModal(null)}
        onAtualizarStatus={async () => {
          await carregarPedidos();
          if (pedidoRastreioModal) {
            setPedidoRastreioModal((prev: any) => (prev ? { ...prev, status: 'entregue' } : null));
          }
        }}
      />

      {/* MODAL DEFINIR ENVIO (FLUXO ESTÁTICO DE EXPEDIÇÃO COM CONFIRMAÇÃO EXPLÍCITA) */}
      <ModalDefinirEnvio
        isOpen={Boolean(pedidoEscolherEnvio)}
        pedido={pedidoEscolherEnvio}
        loja={loja}
        usuario={usuario}
        onClose={() => setPedidoEscolherEnvio(null)}
        onSucesso={async () => {
          await carregarPedidos();
          if (pedidoEscolherEnvio?.id && loja?.id) {
            try {
              const peAtualizada = await ShippingOrchestrator.buscarPedidoEntrega(pedidoEscolherEnvio.id);
              if (peAtualizada) {
                setEntregaPedido(peAtualizada);
              }
              const { data: pedAtualizado } = await supabase
                .from('pedidos')
                .select(`
                  *,
                  cliente:clientes(*),
                  vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
                  atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
                  itens:itens_pedido(*),
                  pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*)),
                  pagamentos_previstos:pedidos_pagamentos_previstos(*),
                  historico:historico_pedidos(*, usuario:usuarios_loja(*)),
                  pedido_entregas(*)
                `)
                .eq('id', pedidoEscolherEnvio.id)
                .eq('loja_id', loja.id)
                .single();
              if (pedAtualizado) {
                if (pedidoSelecionado?.id === pedidoEscolherEnvio.id) {
                  setPedidoSelecionado(pedAtualizado);
                }
                if (pedidoReciboModal?.id === pedidoEscolherEnvio.id) {
                  setPedidoReciboModal(pedAtualizado);
                }
              }
            } catch (eSync) {
              console.warn('Aviso ao sincronizar pedido após definir envio:', eSync);
            }
          }
        }}
        onFeedbackSucesso={(msg) => mostrarSucesso(msg)}
        onFeedbackErro={(msg) => mostrarErro(msg)}
      />

      {/* MODAL PARA PREENCHER CPF/CNPJ DO CLIENTE (MELHOR ENVIO) */}
      {modalCpfClienteAberto && pedidoPendenteDespacho && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className={`w-full max-w-md rounded-3xl p-6 space-y-5 shadow-2xl animate-in zoom-in-95 ${isDark ? 'bg-[#08131A] border-2 border-slate-400' : 'bg-slate-100 border-2 border-slate-300'}`}>
            <div className={`flex items-center justify-between border-b pb-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-black text-sm ${isDark ? 'text-slate-100' : 'text-black'}`}>
                    CPF/CNPJ do Destinatário
                  </h3>
                  <p className="text-[11px] text-emerald-500 font-semibold uppercase tracking-wider">
                    Melhor Envio (Correios / Jadlog)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalCpfClienteAberto(false);
                  setPedidoPendenteDespacho(null);
                }}
                className={`p-1.5 rounded-xl transition cursor-pointer ${isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'}`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className={`p-3.5 rounded-2xl space-y-1.5 text-xs ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-300' : 'bg-white border-2 border-slate-300 text-black'}`}>
              <p className={`font-bold ${isDark ? 'text-slate-200' : 'text-black'}`}>
                Cliente: {pedidoPendenteDespacho.ped.cliente?.nome || pedidoPendenteDespacho.ped.cliente_nome_avulso || 'Destinatário'}
              </p>
              <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
                As transportadoras parceiras (Correios e Jadlog) exigem obrigatoriamente o CPF ou CNPJ do destinatário para emissão e rastreamento da etiqueta fiscal.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-black'}`}>
                CPF ou CNPJ do Cliente:
              </label>
              <input
                type="text"
                autoFocus
                placeholder="000.000.000-00 ou 00.000.000/0000-00"
                value={cpfClienteInput}
                onChange={(e) => setCpfClienteInput(formatarMascaraDocumento(e.target.value))}
                className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-mono focus:outline-none transition ${isDark ? 'bg-[#000000] border border-slate-700 text-slate-100 focus:border-emerald-500' : 'bg-white border-2 border-slate-300 text-black focus:border-emerald-500'}`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalCpfClienteAberto(false);
                    setPedidoPendenteDespacho(null);
                  }}
                  disabled={salvandoCpfEDespachando}
                  className={`px-4 py-2.5 rounded-xl text-xs transition cursor-pointer ${isDark ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-slate-300 font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'}`}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSalvarCpfEContinuarDespacho}
                  disabled={salvandoCpfEDespachando || !cpfClienteInput.trim()}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-sm transition cursor-pointer active:scale-95 disabled:opacity-50 ${isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-black' : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'}`}
                >
                  {salvandoCpfEDespachando ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Gerando Envio...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Salvar e Gerar Envio</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OVERLAY BLOQUEADOR DE DESPACHO INTEGRADO (UBER DIRECT / MELHOR ENVIO) */}
      {despachando && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center shadow-2xl flex flex-col items-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shadow-inner">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <div>
              <h3 className="text-base font-black text-white tracking-wide">
                Despachando Pedido
              </h3>
              <p className="text-xs text-slate-300 mt-1.5 font-medium leading-relaxed">
                {despachandoMensagem || 'Solicitando motorista Uber Direct... Por favor, aguarde.'}
              </p>
            </div>
            <div className="text-[11px] text-slate-500 font-medium">
              Esta operação pode levar alguns instantes.
            </div>
          </div>
        </div>
      )}
      {/* MODAL INTERNO DE VISUALIZAÇÃO DE COMPROVANTE PIX */}
      <ModalVisualizarComprovantePedido
        isOpen={Boolean(pedidoComprovanteModal)}
        pedido={pedidoComprovanteModal}
        onClose={() => setPedidoComprovanteModal(null)}
      />

      {/* Modal de Governança: Caixa Fechado para Recebimento Presencial */}
      <ModalCaixaFechadoAviso
        isOpen={modalCaixaFechadoAberto}
        onClose={() => setModalCaixaFechadoAberto(false)}
        onCaixaAberto={() => {
          void recarregarStatusCaixa();
        }}
        mensagemCustomizada="Caixa Fechado: Não é possível receber o pagamento presencial deste pedido sem um caixa aberto."
      />
    </>
  );
};
