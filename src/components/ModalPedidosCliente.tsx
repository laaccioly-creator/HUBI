import React, { useEffect, useState } from 'react';
import { X, Package, Clock, ExternalLink, Loader2, AlertCircle, ShoppingBag, CheckCircle, Truck, Receipt, Scale, CreditCard, Paperclip, Upload, Share2, FileText, Calendar } from 'lucide-react';
import { Pedido, Loja } from '../types';
import { ClienteCatalogoService } from '../services/clienteCatalogoService';
import { agendamentoService } from '../services/agendamentoService';
import { ReciboPedidoModal } from './pedidos/ReciboPedidoModal';
import { ModalPagamentoFechamentoCatalogo } from './catalogo/ModalPagamentoFechamentoCatalogo';
import { montarItensCheckoutOnlinePedido } from './catalogo/regrasDecisaoPagamentoCatalogo';
import { paymentGatewayService } from '../services/paymentGatewayService';
import { isEmailSinteticoHubi } from '../utils/reciboServicoHelper';
import { supabase } from '../lib/supabase';
import { formatarDataHoraLocal } from '../utils/dateTime';
import {
  abrirWhatsappComprovanteDireto,
  enviarComprovantePedidoCatalogo,
  montarLinkWhatsappComprovantePix,
  obterEstadoAcaoPagamentoCatalogo
} from '../services/comprovantePedidoService';

interface ModalPedidosClienteProps {
  isOpen: boolean;
  onClose: () => void;
  lojaId: string;
  loja?: Loja | null;
  clienteId: string;
  corTema?: string;
  onExplorarCatalogo?: () => void;
  onPagarPedido?: (pedido: Pedido) => void;
  onAbrirMinhaAgenda?: () => void;
  onRastrearPedido?: (pedidoIdOuNumero: string) => void;
}

const STATUS_ENCERRADOS_PEDIDO = new Set([
  'CONCLUIDO',
  'FINALIZADO',
  'ENTREGUE',
  'CANCELADO',
  'ENCERRADO',
  'ESTORNADO'
]);

function normalizarStatusParaComparacao(status?: string | null): string {
  return String(status || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export function lojaDeveAbrirModalMeiosPagamento(
  loja?: Pick<Loja, 'aceita_pagamento_na_entrega'> | null
): boolean {
  return loja?.aceita_pagamento_na_entrega === true;
}

/**
 * Determina se o botão "Ver Minha Agenda" deve aparecer no card do pedido em "Meus Pedidos".
 * Exibe apenas quando há serviço/agendamento vinculado E o pedido ainda está em aberto/pendente.
 */
export function deveExibirBotaoVerMinhaAgendaPedido(params: {
  statusPedido?: string | null;
  statusEnvio?: string | null;
  possuiServicoOuAgendamento: boolean;
}): boolean {
  if (!params.possuiServicoOuAgendamento) return false;

  const statusPedidoNorm = normalizarStatusParaComparacao(params.statusPedido);
  if (!statusPedidoNorm || STATUS_ENCERRADOS_PEDIDO.has(statusPedidoNorm)) {
    return false;
  }

  const statusEnvioNorm = normalizarStatusParaComparacao(params.statusEnvio);
  if (statusEnvioNorm && STATUS_ENCERRADOS_PEDIDO.has(statusEnvioNorm)) {
    return false;
  }

  return true;
}

function obterInfoPagamentoEntregaCliente(ped: Pedido): { ehPresencial: boolean; tipo: 'credito' | 'debito' | 'dinheiro' | null; label: string } {
  // Se já concluído, pago ou cancelado, não se aplica
  if (ped.status === 'cancelado' || ped.status_pagamento === 'pago') {
    return { ehPresencial: false, tipo: null, label: '' };
  }

  // 1. Inspecionar pagamentos_previstos
  const previstos = (ped as any).pagamentos_previstos || [];
  if (Array.isArray(previstos) && previstos.length > 0) {
    const prevDinheiro = previstos.find((p: any) => 
      p.forma_tipo === 'dinheiro' || 
      (p.forma_nome || '').toLowerCase().includes('dinheiro')
    );
    if (prevDinheiro) {
      return { ehPresencial: true, tipo: 'dinheiro', label: 'Dinheiro na entrega' };
    }

    const prevDebito = previstos.find((p: any) => 
      p.forma_tipo === 'cartao_debito' || 
      p.forma_tipo === 'debito' ||
      (p.forma_nome || '').toLowerCase().includes('débito') ||
      (p.forma_nome || '').toLowerCase().includes('debito')
    );
    if (prevDebito) {
      return { ehPresencial: true, tipo: 'debito', label: 'Débito na entrega' };
    }

    const prevCredito = previstos.find((p: any) => 
      p.forma_tipo === 'cartao_credito' || 
      p.forma_tipo === 'credito' ||
      (p.forma_nome || '').toLowerCase().includes('crédito') ||
      (p.forma_nome || '').toLowerCase().includes('credito') ||
      (p.forma_nome || '').toLowerCase().includes('cartão') ||
      (p.forma_nome || '').toLowerCase().includes('cartao')
    );
    if (prevCredito) {
      return { ehPresencial: true, tipo: 'credito', label: 'Crédito na entrega' };
    }
  }

  // 2. Inspecionar forma_pagamento_catalogo e metadados
  const fpc = String((ped as any).forma_pagamento_catalogo || (ped.metadados as any)?.forma_pagamento || '').toLowerCase();
  if (fpc === 'dinheiro' || fpc.includes('dinheiro') || fpc === 'dinheiro_entrega') {
    return { ehPresencial: true, tipo: 'dinheiro', label: 'Dinheiro na entrega' };
  }
  if (fpc === 'cartao_debito' || fpc === 'debito' || fpc === 'debito_entrega' || fpc.includes('debito') || fpc.includes('débito')) {
    return { ehPresencial: true, tipo: 'debito', label: 'Débito na entrega' };
  }
  if (
    fpc === 'cartao_credito' || fpc === 'credito' || fpc === 'credito_entrega' ||
    fpc.includes('cartao') || fpc.includes('cartão') || fpc.includes('credito') || fpc.includes('crédito')
  ) {
    return { ehPresencial: true, tipo: 'credito', label: 'Crédito na entrega' };
  }

  // 3. Inspecionar pagamentos_pedido se houver
  if (ped.pagamentos && ped.pagamentos.length > 0) {
    const pagD = ped.pagamentos.find((p: any) => p.forma_tipo === 'dinheiro' || p.forma_pagamento?.tipo === 'dinheiro' || p.forma_pagamento?.nome?.toLowerCase().includes('dinheiro'));
    const pagB = ped.pagamentos.find((p: any) => p.forma_tipo === 'cartao_debito' || p.forma_pagamento?.tipo === 'cartao_debito' || p.forma_pagamento?.nome?.toLowerCase().includes('débito') || p.forma_pagamento?.nome?.toLowerCase().includes('debito'));
    const pagC = ped.pagamentos.find((p: any) => p.forma_tipo === 'cartao_credito' || p.forma_pagamento?.tipo === 'cartao_credito' || p.forma_pagamento?.nome?.toLowerCase().includes('crédito') || p.forma_pagamento?.nome?.toLowerCase().includes('credito') || p.forma_pagamento?.nome?.toLowerCase().includes('cartão') || p.forma_pagamento?.nome?.toLowerCase().includes('cartao'));
    if (pagD) return { ehPresencial: true, tipo: 'dinheiro', label: 'Dinheiro na entrega' };
    if (pagB) return { ehPresencial: true, tipo: 'debito', label: 'Débito na entrega' };
    if (pagC) return { ehPresencial: true, tipo: 'credito', label: 'Crédito na entrega' };
  }

  // 4. Inspecionar observações por menções a troco / pagamento presencial
  if (ped.observacoes) {
    const obs = ped.observacoes.toLowerCase();
    if (obs.includes('troco') || obs.includes('dinheiro na entrega') || obs.includes('pagamento em dinheiro')) {
      return { ehPresencial: true, tipo: 'dinheiro', label: 'Dinheiro na entrega' };
    }
    if (obs.includes('débito na entrega') || obs.includes('debito na entrega') || obs.includes('débito') || obs.includes('debito')) {
      return { ehPresencial: true, tipo: 'debito', label: 'Débito na entrega' };
    }
    if (obs.includes('crédito na entrega') || obs.includes('credito na entrega') || obs.includes('cartão na entrega') || obs.includes('cartao na entrega') || obs.includes('máquina na entrega') || obs.includes('maquininha')) {
      return { ehPresencial: true, tipo: 'credito', label: 'Crédito na entrega' };
    }
  }

  return { ehPresencial: false, tipo: null, label: '' };
}

export const ModalPedidosCliente: React.FC<ModalPedidosClienteProps> = ({
  isOpen,
  onClose,
  lojaId,
  loja,
  clienteId,
  corTema = '#10B981',
  onExplorarCatalogo,
  onPagarPedido,
  onAbrirMinhaAgenda,
  onRastrearPedido
}) => {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [pedidoIdsComAgendamento, setPedidoIdsComAgendamento] = useState<Set<string>>(new Set());
  const [pedidoReciboModal, setPedidoReciboModal] = useState<Pedido | null>(null);
  const [pedidoPagamentoModal, setPedidoPagamentoModal] = useState<Pedido | null>(null);
  const [pedidoEnvioComprovante, setPedidoEnvioComprovante] = useState<Pedido | null>(null);
  const [arquivoComprovante, setArquivoComprovante] = useState<File | null>(null);
  const [previewComprovanteUrl, setPreviewComprovanteUrl] = useState<string | null>(null);
  const [enviandoComprovante, setEnviandoComprovante] = useState<boolean>(false);
  const [comprovanteEnviadoSucesso, setComprovanteEnviadoSucesso] = useState<boolean>(false);
  const [linkWhatsappComprovante, setLinkWhatsappComprovante] = useState<string | null>(null);
  const [erroComprovante, setErroComprovante] = useState<string | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [pagandoPedidoId, setPagandoPedidoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!arquivoComprovante || !arquivoComprovante.type.startsWith('image/')) {
      setPreviewComprovanteUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(arquivoComprovante);
    setPreviewComprovanteUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [arquivoComprovante]);

  const handleSalvarComprovante = async () => {
    if (!pedidoEnvioComprovante || !arquivoComprovante) return;
    try {
      setEnviandoComprovante(true);
      setErroComprovante(null);

      const arquivoSelecionado = arquivoComprovante;
      const resultado = await enviarComprovantePedidoCatalogo({
        pedidoId: pedidoEnvioComprovante.id,
        lojaId,
        arquivo: arquivoSelecionado
      });

      setPedidos((prev) =>
        prev.map((item) =>
          item.id === pedidoEnvioComprovante.id
            ? {
                ...item,
                comprovante_pagamento_url: resultado.url,
                comprovante_enviado_em: resultado.enviadoEm,
                forma_pagamento_catalogo:
                  resultado.formaPagamentoCatalogo || item.forma_pagamento_catalogo || 'pix'
              }
            : item
        )
      );

      const urlWpp = montarLinkWhatsappComprovantePix({
        whatsappLoja: loja?.whatsapp || loja?.telefone,
        numeroPedido: pedidoEnvioComprovante.numero_pedido,
        nomeCliente:
          pedidoEnvioComprovante.cliente?.nome ||
          pedidoEnvioComprovante.cliente_nome_avulso ||
          'Cliente',
        valorTotal: Number(pedidoEnvioComprovante.valor_total || 0),
        comprovanteUrl: resultado.url
      });
      setLinkWhatsappComprovante(urlWpp);
      if (urlWpp) {
        abrirWhatsappComprovanteDireto(urlWpp);
      }

      setComprovanteEnviadoSucesso(true);
    } catch (err: any) {
      setErroComprovante(
        err?.message || 'Não foi possível enviar o comprovante. Tente novamente.'
      );
    } finally {
      setEnviandoComprovante(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setPagandoPedidoId(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleClicarPagarPedido = async (ped: Pedido) => {
    if (lojaDeveAbrirModalMeiosPagamento(loja)) {
      if (onPagarPedido) {
        onPagarPedido(ped);
      } else {
        setPedidoPagamentoModal(ped);
      }
      return;
    }

    if (pagandoPedidoId !== null) return;
    setErro(null);

    const mercadoPagoAtivo = Boolean(
      (loja as any)?.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo
    );
    if (!loja || !mercadoPagoAtivo) {
      setErro(
        'O pagamento online (Mercado Pago) não está ativo nesta loja no momento. Entre em contato com a loja para concluir o pagamento.'
      );
      return;
    }

    try {
      setPagandoPedidoId(ped.id);

      const itensPedido = (ped.itens || (ped as any).itens_pedido || []) as any[];
      const itensPreference = montarItensCheckoutOnlinePedido({
        numeroPedido: ped.numero_pedido,
        nomeLoja: loja.nome_fantasia,
        valorTotal: Number(ped.valor_total || 0),
        saldoDevedor: Number(ped.saldo_devedor || 0),
        valorDesconto: Number(ped.valor_desconto || 0),
        valorFrete: Number(ped.valor_frete || 0),
        valorTaxaDomicilio: Number((ped as any).valor_taxa_domicilio || 0),
        itens: itensPedido
      });

      const emailBruto = (ped.cliente_email_avulso || ped.cliente?.email || '').trim();
      const emailEfetivo =
        emailBruto && !isEmailSinteticoHubi(emailBruto) ? emailBruto : undefined;

      const linkRes = await paymentGatewayService.gerarLinkMercadoPago({
        loja,
        itens: itensPreference,
        pedidoNumero: ped.numero_pedido || 0,
        pedidoId: ped.id,
        clienteEmail: emailEfetivo
      });

      if (linkRes.sucesso && linkRes.linkPagamento) {
        window.location.href = linkRes.linkPagamento;
        return;
      }

      setErro(
        'Não foi possível iniciar o pagamento online agora. Tente novamente em instantes ou fale com a loja.'
      );
    } catch {
      console.warn('[ModalPedidosCliente] Falha ao iniciar pagamento online do pedido.');
      setErro(
        'Não foi possível iniciar o pagamento online agora. Tente novamente em instantes ou fale com a loja.'
      );
    } finally {
      setPagandoPedidoId(null);
    }
  };

  useEffect(() => {
    let ativo = true;

    async function carregar() {
      if (!isOpen || !lojaId || !clienteId) return;

      try {
        setCarregando(true);
        setErro(null);
        const [data, ags] = await Promise.all([
          ClienteCatalogoService.listarPedidosCliente(lojaId, clienteId),
          loja?.trabalha_com_agenda
            ? agendamentoService.listarAgendamentosClienteCatalogo(lojaId, clienteId).catch(() => [])
            : Promise.resolve([])
        ]);
        if (ativo) {
          setPedidos(data);
          setPedidoIdsComAgendamento(
            new Set(ags.map((a) => a.pedido_id).filter((id): id is string => Boolean(id)))
          );
        }
      } catch (e: any) {
        if (ativo) {
          setErro('Não foi possível carregar o histórico de pedidos.');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    carregar();

    return () => {
      ativo = false;
    };
  }, [isOpen, lojaId, clienteId]);

  if (!isOpen) return null;

  const formatarData = (iso?: string) => {
    if (!iso) return '';
    try {
      return formatarDataHoraLocal(iso, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return iso;
    }
  };

  const getStatusBadge = (status: string, statusPagamento?: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'concluido' || s === 'entregue') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1">
          <CheckCircle className="w-3 h-3" />
          <span>{status.toUpperCase()}</span>
        </span>
      );
    }
    if (s === 'em_rota' || s === 'despachado') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-500/30 flex items-center gap-1">
          <Truck className="w-3 h-3" />
          <span>EM ROTA</span>
        </span>
      );
    }
    if (s === 'preparando' || s === 'aprovado') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 flex items-center gap-1">
          <Clock className="w-3 h-3" />
          <span>PREPARANDO</span>
        </span>
      );
    }
    if (statusPagamento === 'aguardando_pesagem') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1">
          <Scale className="w-3 h-3" />
          <span>AGUARDANDO PESAGEM</span>
        </span>
      );
    }
    if (s === 'cancelado') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30">
          CANCELADO
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center gap-1">
        <Clock className="w-3 h-3" />
        <span>{status.toUpperCase()}</span>
      </span>
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 cursor-default"
      >
        {/* Cabeçalho */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-950/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow bg-emerald-600">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-slate-100">Meus Pedidos</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Histórico de compras e rastreamento em tempo real</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mensagem de Erro */}
        {erro && (
          <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
            <span>{erro}</span>
          </div>
        )}

        {/* Lista de Pedidos */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {carregando ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs">Carregando seus pedidos...</span>
            </div>
          ) : pedidos.length === 0 ? (
            <div className="py-12 text-center flex flex-col items-center justify-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500">
                <ShoppingBag className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-200">Nenhum pedido encontrado</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                  Você ainda não finalizou compras com este cadastro nesta loja.
                </p>
              </div>
              {onExplorarCatalogo && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onExplorarCatalogo();
                  }}
                  className="mt-2 px-4 py-2 rounded-xl text-xs font-bold text-white shadow transition hover:bg-emerald-500 bg-emerald-600 cursor-pointer"
                >
                  Explorar Vitrine
                </button>
              )}
            </div>
          ) : (
            pedidos.map((ped) => {
              const infoPresencial = obterInfoPagamentoEntregaCliente(ped);
              const estadoAcao = obterEstadoAcaoPagamentoCatalogo(ped, {
                ehPresencial: infoPresencial.ehPresencial
              });
              const mostrarBadgeComprovanteTopo =
                Boolean((ped.comprovante_pagamento_url || '').trim()) &&
                ped.status_pagamento !== 'pago' &&
                ped.status !== 'cancelado';
              const possuiServicoOuAgendamento =
                pedidoIdsComAgendamento.has(ped.id) ||
                Boolean(
                  (ped as any).itens?.some(
                    (it: any) =>
                      String(it.tipo_item || it.produto?.tipo_item || '').toLowerCase() === 'servico'
                  )
                );
              const entregaRaw = (ped as any).pedido_entrega;
              const statusEnvioPedido =
                (Array.isArray(entregaRaw) ? entregaRaw[0]?.status_envio : entregaRaw?.status_envio) ||
                (ped as any).pedido_entregas?.[0]?.status_envio ||
                null;
              const exibirVerMinhaAgenda =
                Boolean(onAbrirMinhaAgenda) &&
                deveExibirBotaoVerMinhaAgendaPedido({
                  statusPedido: ped.status,
                  statusEnvio: statusEnvioPedido,
                  possuiServicoOuAgendamento
                });

              return (
              <div
                key={ped.id}
                className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-3.5 space-y-2.5 transition"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-black text-slate-900 dark:text-white shrink-0">Pedido #{ped.numero_pedido}</span>
                    <span className="text-[10px] text-slate-700 dark:text-slate-300 font-medium truncate">
                      • {formatarData(ped.criado_em || ped.data_venda)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {mostrarBadgeComprovanteTopo && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 whitespace-nowrap">
                        <CheckCircle className="w-3 h-3 shrink-0" />
                        <span>Comprovante Enviado</span>
                      </span>
                    )}
                    {getStatusBadge(ped.status, ped.status_pagamento)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-800/60 text-xs">
                  <div className="shrink-0">
                    <span className="text-slate-700 dark:text-slate-300 text-[11px] font-medium">Total: </span>
                    <strong className="text-slate-900 dark:text-white font-extrabold font-mono">
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                        ped.valor_total || 0
                      )}
                    </strong>
                  </div>

                  <div className="flex flex-row items-center justify-end gap-1.5 flex-wrap">
                    {/* Tag informativa de Pagamento na Entrega se definido */}
                    {infoPresencial.ehPresencial && (
                      <span className="inline-flex items-center px-2 py-1 rounded-xl text-[11px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap shadow-2xs">
                        {infoPresencial.label}
                      </span>
                    )}

                    {/* Botão Enviar Comprovante compacto (exibido exclusivamente quando Pix sem comprovante) */}
                    {estadoAcao === 'enviar_comprovante_pix' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPedidoEnvioComprovante(ped);
                          setArquivoComprovante(null);
                          setComprovanteEnviadoSucesso(false);
                          setLinkWhatsappComprovante(null);
                          setErroComprovante(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[11px] shadow-xs transition cursor-pointer active:scale-95 whitespace-nowrap"
                        title="Enviar comprovante do Pix para o estabelecimento"
                      >
                        <Paperclip className="w-3 h-3" />
                        <span>Enviar Comprovante</span>
                      </button>
                    )}

                    {/* Botão Pagar Pedido compacto (condicional conforme aceita_pagamento_na_entrega da loja) */}
                    {estadoAcao === 'pagar_pedido' && (
                      <button
                        type="button"
                        disabled={pagandoPedidoId !== null}
                        onClick={() => {
                          void handleClicarPagarPedido(ped);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-[11px] shadow-xs transition cursor-pointer disabled:cursor-not-allowed active:scale-95 whitespace-nowrap"
                        title="Efetuar pagamento do pedido"
                      >
                        {pagandoPedidoId === ped.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Redirecionando...</span>
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-3 h-3" />
                            <span>Pagar Pedido</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        if (ped.itens && ped.itens.length > 0) {
                          setPedidoReciboModal(ped);
                          return;
                        }
                        try {
                          const [resItens, resPags] = await Promise.all([
                            supabase.from('itens_pedido').select('*').eq('pedido_id', ped.id).eq('loja_id', lojaId),
                            supabase.from('pagamentos_pedido').select('*, forma_pagamento:formas_pagamento(*)').eq('pedido_id', ped.id).eq('loja_id', lojaId)
                          ]);
                          setPedidoReciboModal({
                            ...ped,
                            itens: (resItens.data as any[]) || ped.itens || [],
                            pagamentos: (resPags.data as any[]) || ped.pagamentos || []
                          });
                        } catch {
                          setPedidoReciboModal(ped);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-medium text-[11px] border border-slate-300 dark:border-slate-600 transition cursor-pointer active:scale-95 shadow-xs whitespace-nowrap"
                      title="Visualizar Recibo do Pedido"
                    >
                      <Receipt className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Recibo</span>
                    </button>

                    {exibirVerMinhaAgenda && onAbrirMinhaAgenda && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onAbrirMinhaAgenda();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black font-bold text-[11px] border border-emerald-400 transition cursor-pointer shadow-xs whitespace-nowrap"
                        title="Abrir Minha Agenda de Serviços"
                      >
                        <Calendar className="w-3 h-3" />
                        <span>Ver Minha Agenda</span>
                      </button>
                    )}

                    {onRastrearPedido ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onRastrearPedido(String(ped.id || ped.numero_pedido));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 font-medium text-[11px] border border-slate-300 dark:border-slate-600 transition cursor-pointer shadow-xs whitespace-nowrap"
                      >
                        <span>Rastrear</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    ) : (
                      <a
                        href={`/order-tracking/${ped.id || ped.numero_pedido}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 font-medium text-[11px] border border-slate-300 dark:border-slate-600 transition cursor-pointer shadow-xs whitespace-nowrap"
                      >
                        <span>Rastrear</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      </div>

      {/* Modal de Recibo Oficial do Pedido */}
      <ReciboPedidoModal
        isOpen={!!pedidoReciboModal}
        onClose={() => setPedidoReciboModal(null)}
        pedido={pedidoReciboModal}
        loja={loja}
      />

      {/* Modal Oficial de Pagamento para Pedidos Pendentes (Catálogo) */}
      {pedidoPagamentoModal && loja && (
        <ModalPagamentoFechamentoCatalogo
          isOpen={!!pedidoPagamentoModal}
          onClose={() => setPedidoPagamentoModal(null)}
          loja={loja}
          origem="catalogo"
          pedido={pedidoPagamentoModal}
          onPagamentoConcluido={() => {
            setPedidoPagamentoModal(null);
            const carregarAposPagar = async () => {
              const lista = await ClienteCatalogoService.listarPedidosCliente(lojaId, clienteId);
              setPedidos(lista);
            };
            carregarAposPagar();
          }}
        />
      )}

      {/* Modal de Envio de Comprovante Pix */}
      {pedidoEnvioComprovante && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-[10000] animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-sm p-5 space-y-4 shadow-2xl text-slate-900 dark:text-white animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                  <Paperclip className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-sm">Enviar Comprovante Pix</h4>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pedido #{pedidoEnvioComprovante.numero_pedido}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPedidoEnvioComprovante(null);
                  setArquivoComprovante(null);
                  setComprovanteEnviadoSucesso(false);
                  setLinkWhatsappComprovante(null);
                  setErroComprovante(null);
                }}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {comprovanteEnviadoSucesso ? (
              <div className="py-3 text-center space-y-3">
                <div className="w-12 h-12 bg-emerald-500/20 text-emerald-500 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h5 className="font-bold text-sm text-emerald-600 dark:text-emerald-400">Comprovante Anexado com Sucesso!</h5>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    O comprovante foi salvo no pedido e enviado para conferência da loja.
                  </p>
                </div>
                <div className="space-y-2 pt-1">
                  {linkWhatsappComprovante && (
                    <a
                      href={linkWhatsappComprovante}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                    >
                      <Share2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Reabrir WhatsApp da Loja</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPedidoEnvioComprovante(null);
                      setArquivoComprovante(null);
                      setComprovanteEnviadoSucesso(false);
                      setLinkWhatsappComprovante(null);
                      setErroComprovante(null);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-slate-200 transition cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {erroComprovante && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{erroComprovante}</span>
                  </div>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Selecione a imagem ou PDF do comprovante da transferência Pix para enviar à loja:
                </p>

                <label className="cursor-pointer flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl hover:border-emerald-500/60 bg-slate-50 dark:bg-slate-950/60 transition gap-2 text-center">
                  {previewComprovanteUrl ? (
                    <img
                      src={previewComprovanteUrl}
                      alt="Prévia do comprovante selecionado"
                      className="max-h-36 w-auto object-contain rounded-xl border border-slate-200 dark:border-slate-700"
                    />
                  ) : arquivoComprovante ? (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <FileText className="w-5 h-5 text-emerald-500 shrink-0" />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                        {arquivoComprovante.name}
                      </span>
                    </div>
                  ) : (
                    <Upload className="w-6 h-6 text-emerald-500" />
                  )}

                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate max-w-full px-2">
                    {arquivoComprovante ? arquivoComprovante.name : 'Clique para escolher o arquivo'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {arquivoComprovante
                      ? `${(arquivoComprovante.size / 1024).toFixed(0)} KB • Clique para trocar`
                      : 'JPG, PNG, WEBP ou PDF'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setArquivoComprovante(f);
                        setErroComprovante(null);
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={!arquivoComprovante || enviandoComprovante}
                  onClick={handleSalvarComprovante}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-300 hover:bg-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-black dark:text-white border border-emerald-400 dark:border-emerald-500 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-xs active:scale-95"
                >
                  {enviandoComprovante ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Paperclip className="w-4 h-4" />
                  )}
                  <span>Enviar Comprovante</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
