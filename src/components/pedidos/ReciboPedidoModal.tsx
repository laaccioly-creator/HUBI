import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Store, Printer, Share2, Download, CheckCircle2, MessageCircle, Receipt, ReceiptText, Calendar, Clock, User } from 'lucide-react';
import { Pedido } from '../../types';
import { supabase } from '../../lib/supabase';
import {
  obterDadosPagamentoRecibo,
  formatarDataRecibo,
  formatarDataHoraCurtaRecibo,
  PrintService
} from '../../services/printService';
import { ReceiptPdfService } from '../../services/receiptPdfService';
import { obterInfoVencimentoFiado, extrairInfoPagamentoEntrega } from '../../utils/statusPedidoUtils';
import { extrairObservacaoLimpa, formatarMoeda } from '../../utils/formatters';
import {
  ehUnidadeAferivel,
  formatarMedidaComUnidade,
  obterRotulosGrandeza,
  obterRotuloStatusAguardandoAfericao,
  extrairUnidadesAferiveisDeItens
} from '../../utils/unidadesAferiveis';
import { extrairInfoVisitaPedido } from '../../utils/taxaDomicilioUtils';
import {
  AgendamentoReciboInput,
  resolverDadosReciboPedido
} from '../../utils/reciboServicoHelper';
import { filtrarAgendamentosVigentesDoPedido } from '../../services/agendamentoService';
import { detectarServicoPorCodigo } from '../../utils/correiosValidator';
import { formatarNomeTransportadora } from '../../utils/shippingDisplay';
import { useTheme } from '../../contexts/ThemeContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { formatarDataHoraLocal } from '../../utils/dateTime';
import { ResultadoDisparoHibrido, whatsappWalletService } from '../../services/whatsappWalletService';
import { BotaoEmitirNfce } from '../fiscal/BotaoEmitirNfce';
import { BotaoEmitirNfe } from '../fiscal/BotaoEmitirNfe';
import { ModalConfiguracaoFiscalPendente } from '../fiscal/ModalConfiguracaoFiscalPendente';
import { formatarErroFiscalAmigavel } from '../../services/fiscal/fiscalErrorParser';

export interface ReciboPedidoModalProps {
  isOpen: boolean;
  pedido: Pedido | null;
  loja: any;
  onClose: () => void;
  onImprimir?: (pedido: Pedido) => void;
  onCompartilharWhatsApp?: (pedido: Pedido) => void;
  onCopiarTexto?: (pedido: Pedido) => void;
  onEditarRecibo?: () => void;
}

export const ReciboPedidoModal: React.FC<ReciboPedidoModalProps> = ({
  isOpen,
  pedido,
  loja,
  onClose,
  onImprimir,
  onCompartilharWhatsApp,
  onCopiarTexto,
  onEditarRecibo
}) => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  useRegisterOverlay(isOpen && Boolean(pedido), onClose, 'recibo-pedido-modal', 'modal');
  const reciboRef = useRef<HTMLDivElement>(null);
  const ultimoPedidoDisparadoRef = useRef<string | null>(null);
  const [resultadoHibrido, setResultadoHibrido] = useState<ResultadoDisparoHibrido | null>(null);
  const [agendamentosCarregados, setAgendamentosCarregados] = useState<NonNullable<Pedido['agendamentos']>>([]);
  const [clienteCarregado, setClienteCarregado] = useState<Pedido['cliente'] | null>(null);
  const [modalConfigFiscalPendente, setModalConfigFiscalPendente] = useState<{
    aberto: boolean;
    mensagem: string;
    pendencias?: string[];
    ehConfigPendente: boolean;
  }>({ aberto: false, mensagem: '', ehConfigPendente: true });

  const abrirModalAvisoFiscal = (
    mensagem: string | null,
    opcoes?: { ehConfigPendente?: boolean; pendencias?: string[] }
  ) => {
    if (!mensagem) {
      setModalConfigFiscalPendente({
        aberto: false,
        mensagem: '',
        pendencias: undefined,
        ehConfigPendente: true,
      });
      return;
    }
    setModalConfigFiscalPendente({
      aberto: true,
      mensagem: formatarErroFiscalAmigavel({ mensagem, origem: 'interno' }),
      pendencias: opcoes?.pendencias,
      ehConfigPendente: opcoes?.ehConfigPendente ?? false,
    });
  };

  useEffect(() => {
    setModalConfigFiscalPendente({
      aberto: false,
      mensagem: '',
      pendencias: undefined,
      ehConfigPendente: true,
    });
    if (!isOpen || !pedido?.id || !loja?.id) {
      if (!isOpen) {
        setAgendamentosCarregados([]);
        setClienteCarregado(null);
      }
      return;
    }
    let ativo = true;
    void (async () => {
      const itensDoPedido = pedido.itens || pedido.itens_pedido || [];
      const agendamentosPropsFiltrados = filtrarAgendamentosVigentesDoPedido(
        (pedido.agendamentos || []) as AgendamentoReciboInput[],
        itensDoPedido
      ) as NonNullable<Pedido['agendamentos']>;
      const jaTemDadosCompletos =
        agendamentosPropsFiltrados.length > 0 &&
        agendamentosPropsFiltrados.every((ag) => Boolean((ag as AgendamentoReciboInput).profissional));

      if (jaTemDadosCompletos) {
        setAgendamentosCarregados(agendamentosPropsFiltrados);
      } else {
        const { data } = await supabase
          .from('agendamentos_servicos')
          .select(
            '*, produto:produtos(nome), profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)'
          )
          .eq('loja_id', String(loja.id))
          .eq('pedido_id', pedido.id)
          .neq('status_agendamento', 'cancelado')
          .order('atualizado_em', { ascending: false })
          .order('criado_em', { ascending: false });
        if (ativo && data) {
          const ativosDeduplicados = filtrarAgendamentosVigentesDoPedido(
            data as AgendamentoReciboInput[],
            itensDoPedido
          ) as NonNullable<Pedido['agendamentos']>;
          setAgendamentosCarregados(ativosDeduplicados);
        } else if (ativo && agendamentosPropsFiltrados.length > 0) {
          setAgendamentosCarregados(agendamentosPropsFiltrados);
        }
      }

      if (pedido.cliente_id && !pedido.cliente?.endereco_logradouro) {
        const [{ data: cliData }, { data: endData }] = await Promise.all([
          supabase
            .from('clientes')
            .select('id, nome, telefone, whatsapp, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, endereco_principal')
            .eq('id', pedido.cliente_id)
            .maybeSingle(),
          supabase
            .from('cliente_enderecos')
            .select('logradouro, numero, complemento, bairro, cidade, uf, cep, is_principal')
            .eq('cliente_id', pedido.cliente_id)
            .order('is_principal', { ascending: false })
            .limit(1)
            .maybeSingle()
        ]);
        if (ativo) {
          const base = (cliData || pedido.cliente || null) as Pedido['cliente'] | null;
          if (endData?.logradouro && (!base || !base.endereco_logradouro)) {
            setClienteCarregado({
              ...(base || { id: pedido.cliente_id, loja_id: String(loja.id), nome: 'Cliente', tabela_preco_padrao: 'varejo', saldo_devedor_fiado: 0, limite_credito: 0, permite_fiado: false }),
              endereco_logradouro: endData.logradouro,
              endereco_numero: endData.numero,
              endereco_complemento: endData.complemento,
              endereco_bairro: endData.bairro,
              endereco_cidade: endData.cidade,
              endereco_estado: endData.uf,
              endereco_cep: endData.cep
            });
          } else if (base) {
            setClienteCarregado(base);
          }
        }
      }
    })();
    return () => {
      ativo = false;
    };
  }, [isOpen, pedido?.id, pedido?.agendamentos, pedido?.cliente_id, pedido?.cliente, loja?.id]);

  const pedidoComAgendamentos = useMemo<Pedido | null>(() => {
    if (!pedido) return null;
    const itensDoPedido = pedido.itens || pedido.itens_pedido || [];
    const agendamentosBase = filtrarAgendamentosVigentesDoPedido(
      (agendamentosCarregados.length > 0
        ? agendamentosCarregados
        : pedido.agendamentos || []) as AgendamentoReciboInput[],
      itensDoPedido
    ) as NonNullable<Pedido['agendamentos']>;
    const comAg: Pedido = { ...pedido, agendamentos: agendamentosBase };
    if (clienteCarregado) {
      return { ...comAg, cliente: clienteCarregado };
    }
    return comAg;
  }, [pedido, agendamentosCarregados, clienteCarregado]);

  useEffect(() => {
    if (!isOpen || !pedido || !loja?.id) {
      if (!isOpen) {
        setResultadoHibrido(null);
      }
      return;
    }

    const telefoneCliente = String(
      pedido.cliente?.whatsapp ||
        pedido.cliente?.telefone ||
        (pedido as { telefone_cliente?: string }).telefone_cliente ||
        ''
    ).trim();

    if (!telefoneCliente) {
      setResultadoHibrido(null);
      return;
    }

    if (ultimoPedidoDisparadoRef.current === pedido.id) {
      return;
    }
    ultimoPedidoDisparadoRef.current = pedido.id;

    const mensagemRecibo = PrintService.generateWhatsAppMessage(pedido, loja);
    whatsappWalletService
      .dispararNotificacaoHibrida({
        lojaId: String(loja.id),
        loja,
        telefoneDestino: telefoneCliente,
        mensagem: mensagemRecibo,
        eventoGatilho: 'comprovante_recibo_venda',
        pedidoId: pedido.id,
        clienteId: pedido.cliente_id || pedido.cliente?.id || null,
      })
      .then((res) => {
        setResultadoHibrido(res);
      })
      .catch(() => {
        setResultadoHibrido({
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual: Number(loja?.whatsapp_saldo ?? 0),
          manualUrl: whatsappWalletService.construirLinkManualWhatsApp(
            telefoneCliente,
            mensagemRecibo
          ),
        });
      });
  }, [isOpen, pedido, loja]);

  if (!isOpen || !pedido) return null;

  const rawPe = (pedido as any).pedido_entrega || (pedido as any).pedido_entregas;
  const pe = Array.isArray(rawPe) ? rawPe[0] : rawPe;
  const metaTransp = (pedido as any).metadados?.transportadora_nome;
  const metaTipo = (pedido as any).metadados?.tipo_atendimento;
  const transpBrutoModal = String(
    pe?.transportadora_nome || pe?.forma_entrega_nome || metaTransp || pedido.forma_entrega?.nome || (pedido as any).nome_transportadora || ''
  ).trim();
  const transpEhRetiradaModal = /retirada|balc[aã]o|retirar\s+na\s+loja/i.test(transpBrutoModal);
  const ehRetirada = pe?.tipo_atendimento === 'retirada' ||
    metaTipo === 'retirada' ||
    (transpEhRetiradaModal && Number(pedido.valor_frete || 0) === 0) ||
    (!pe && !metaTransp && Number(pedido.valor_frete || 0) === 0 && !pedido.endereco_entrega);

  let formaEntregaTexto = 'RETIRADA NA LOJA';
  const nomeApp = (pedido as any)?.nome_app || pe?.nome_app || (pedido as any)?.metadados?.nome_app;
  const rawCodigoCorrida = (pedido as any)?.codigo_corrida || pe?.codigo_corrida || (pedido as any)?.metadados?.codigo_corrida;
  const codigoCorrida = (rawCodigoCorrida && !String(rawCodigoCorrida).startsWith('dqt_') && (String(rawCodigoCorrida).startsWith('del_') || !String(rawCodigoCorrida).includes('_'))) ? rawCodigoCorrida : null;
  const codigoRastreio = pe?.codigo_rastreio || pedido.codigo_rastreio || (pedido as any)?.metadados?.codigo_rastreio;

  if (!ehRetirada) {
    const provedor = (pe?.provedor || (pedido as any).metadados?.provedor_frete || '').toLowerCase();
    const transp = (pe?.transportadora_nome || pe?.forma_entrega_nome || metaTransp || pedido.forma_entrega?.nome || (pedido as any).nome_transportadora || '').trim();
    const servico = (pe?.servico_codigo || (pedido as any).metadados?.servico_frete_codigo || '').toLowerCase();

    const ehMelhorEnvio =
      provedor === 'melhor_envio' ||
      (pedido as any).metadados?.provedor_frete === 'melhor_envio' ||
      Boolean((pedido as any).metadados?.melhor_envio_order_id) ||
      (pe?.provedor as any) === 'melhor_envio' ||
      transp.toLowerCase().includes('melhor envio') ||
      transp.toLowerCase().includes('melhorenvio');

    const ehTransportadoraPrivada =
      !ehMelhorEnvio &&
      (pe?.tipo_operacao === 'transportadora' ||
      (pedido as any)?.tipo_operacao === 'transportadora' ||
      Boolean(pe?.transportadora_id) ||
      transp.toLowerCase().includes('jadlog') ||
      (transp.toLowerCase().includes('transportadora') && !transp.toLowerCase().includes('correios')));

    const servicoCorreios =
      (pedido as any).servico_correios ||
      pe?.servico_correios ||
      (servico === '1' || servico.includes('sedex') || (transp.toLowerCase().includes('sedex') && !ehTransportadoraPrivada) ? 'SEDEX' : '') ||
      (servico === '2' || servico.includes('pac') || (transp.toLowerCase().includes('pac') && !ehTransportadoraPrivada) ? 'PAC' : '') ||
      (!ehTransportadoraPrivada ? detectarServicoPorCodigo(codigoRastreio) : null);

    const ehCorreios =
      !ehTransportadoraPrivada &&
      (provedor === 'correios' ||
      pe?.tipo_operacao === 'correios' ||
      (pedido as any)?.tipo_operacao === 'correios' ||
      transp.toLowerCase().includes('correios') ||
      servico.includes('correios') ||
      servico === '1' ||
      servico === '2' ||
      Boolean(servicoCorreios));

    const ehAppEntrega =
      pe?.tipo_operacao === 'app_entrega' ||
      (pedido as any)?.tipo_operacao === 'app_entrega' ||
      Boolean(pe?.app_entrega_id) ||
      Boolean(nomeApp) ||
      Boolean(codigoCorrida) ||
      (!ehTransportadoraPrivada && !ehCorreios && (
        transp.toLowerCase().includes('uber') ||
        transp.toLowerCase().includes('99') ||
        transp.toLowerCase().includes('lalamove')
      ));

    if (ehMelhorEnvio) {
      if (transp.toLowerCase().includes('jadlog') || servico.includes('jadlog') || servico === '3' || servico === '4') {
        formaEntregaTexto = 'MELHOR ENVIO (JADLOG)';
      } else if (transp.toLowerCase().includes('correios') || servico.includes('correios') || servico === '1' || servico === '2') {
        formaEntregaTexto = servicoCorreios ? `CORREIOS (${servicoCorreios})` : 'MELHOR ENVIO (CORREIOS)';
      } else {
        formaEntregaTexto = transp ? (transp.toUpperCase().includes('MELHOR ENVIO') ? transp.toUpperCase() : `MELHOR ENVIO (${transp.toUpperCase()})`) : 'MELHOR ENVIO';
      }
    } else if (ehTransportadoraPrivada) {
      formaEntregaTexto = formatarNomeTransportadora(transp || 'Jadlog').toUpperCase();
    } else if (ehCorreios) {
      formaEntregaTexto = servicoCorreios ? `CORREIOS (${servicoCorreios})` : 'CORREIOS';
    } else if (ehAppEntrega) {
      formaEntregaTexto = (nomeApp || (transp && transp.toLowerCase() !== 'entrega' && !transp.toLowerCase().includes('corrida') ? transp : 'Uber Flash')).toUpperCase();
    } else if (provedor === 'uber' || transp.toLowerCase().includes('uber direct') || transp.toLowerCase().includes('uber flash')) {
      formaEntregaTexto = 'UBER FLASH';
    } else if (transp && transp.toLowerCase() !== 'entrega' && transp.toLowerCase() !== 'entrega padrão' && transp.toLowerCase() !== 'envio a definir') {
      formaEntregaTexto = transp.toUpperCase();
    } else if ((pedido.status === 'aguardando_envio' || (pedido.status as string) === 'envio_pendente') && Number(pedido.valor_frete || 0) === 0) {
      formaEntregaTexto = 'ENVIO (A DEFINIR)';
    } else {
      formaEntregaTexto = 'ENTREGA';
    }
  }

  const badgeEstilo = ehRetirada 
    ? 'bg-purple-100 text-purple-800' 
    : 'bg-emerald-100 text-emerald-800';

  const logoLojaUrl = loja?.url_logo || (loja as any)?.logo_url;
  const enderecoLojaFormatado = [
    loja?.endereco_logradouro,
    loja?.endereco_numero,
    loja?.endereco_bairro,
    loja?.endereco_cidade
  ].filter(Boolean).join(', ') || 'Endereço da Loja';

  const enderecoDestino = (() => {
    if (pe?.destino_logradouro) {
      const comp = pe.destino_complemento ? ` - ${pe.destino_complemento}` : '';
      const cep = pe.destino_cep ? ` (CEP: ${pe.destino_cep})` : '';
      return `${pe.destino_logradouro}, ${pe.destino_numero || 'S/N'}${comp}, ${pe.destino_bairro}, ${pe.destino_cidade}-${pe.destino_uf}${cep}`;
    }
    if (pedido.endereco_entrega) {
      return pedido.endereco_entrega;
    }
    if (pedido.cliente?.endereco_principal) {
      return pedido.cliente.endereco_principal;
    }
    return 'Endereço não informado';
  })();

  const formatarData = (dataStr?: string | null) => {
    if (!dataStr) return '';
    try {
      const d = new Date(dataStr);
      if (isNaN(d.getTime())) return '';
      return formatarDataHoraLocal(d, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return '';
    }
  };

  const calcularTotalItens = (ped: Pedido) => {
    const itens = ped.itens || ped.itens_pedido || [];
    if (itens.length === 0) return 0;
    const soma = itens.reduce((acc: number, item: any) => acc + Math.round(Number(item.quantidade || 1)), 0);
    return Math.max(1, Math.round(soma));
  };

  const subtotalProdutos = Number((pedido as any).subtotal_produtos || pedido.subtotal || pedido.valor_total || 0);
  const valorDesconto = Number(pedido.valor_desconto || 0);
  const valorFrete = Number(pedido.valor_frete || 0);
  const valorTotal = Number(pedido.valor_total || 0);
  const pagInfo = obterDadosPagamentoRecibo(pedido);
  const infoEntrega = pedido ? extrairInfoPagamentoEntrega(pedido) : null;
  const infoVisita = extrairInfoVisitaPedido(pedidoComAgendamentos || pedido, loja);
  const dadosRecibo = resolverDadosReciboPedido(
    pedidoComAgendamentos || pedido,
    (pedidoComAgendamentos || pedido).itens || (pedidoComAgendamentos || pedido).itens_pedido,
    loja,
    agendamentosCarregados
  );
  const ehRetiradaOuLoja = Boolean(ehRetirada || (dadosRecibo.isSomenteServico && !dadosRecibo.isAtendimentoDomicilio));
  const obsLimpa = extrairObservacaoLimpa(pedido.observacoes);

  return (
    <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
      <div className={`w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh] border ${
        isDark ? 'bg-[#08131A] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}>
        {/* Header Padrão HUBI com Ícone Circular Esmeralda */}
        <div className={`p-4 border-b flex items-center justify-between shrink-0 ${
          isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-100 bg-white'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-full flex items-center justify-center border ${
              isDark ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-emerald-50 text-emerald-600 border-emerald-200'
            }`}>
              <Receipt className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className={`font-bold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Recibo do Pedido #{pedido.numero_pedido}
              </h3>
              <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {dadosRecibo.subtituloRecibo}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
              isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700' : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={`flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:[scrollbar-width:auto] md:[&::-webkit-scrollbar]:block p-4 sm:p-6 flex justify-center items-start md:custom-scrollbar ${
          isDark ? 'bg-[#000000]' : 'bg-slate-50'
        }`}>
          {/* Bobina de Papel Autêntica (Branca com Tipografia Nítida em Preto/Slate) */}
          <div
            ref={reciboRef}
            data-recibo-root="true"
            data-theme="light"
            style={{ colorScheme: 'light', backgroundColor: '#ffffff', color: '#0f172a' }}
            className="w-full max-w-sm bg-white text-slate-900 rounded-xl p-5 shadow-xl border border-slate-200 font-mono text-xs space-y-3.5 min-h-fit mb-6"
          >
            {/* Logo e Cabeçalho do Recibo */}
            <div className="text-center space-y-1 border-b border-slate-200 border-dashed pb-3">
              {logoLojaUrl ? (
                <img src={logoLojaUrl} alt="Logo" className="h-10 max-w-[160px] object-contain mx-auto mb-2" />
              ) : (
                <Store className="w-8 h-8 text-slate-500 mx-auto mb-1" />
              )}
              <h4 className="font-bold text-sm text-slate-900 uppercase tracking-wider">{loja?.nome_fantasia || 'Rubi PDV'}</h4>
              <p className="text-[11px] text-slate-800">{enderecoLojaFormatado}</p>
              <p className="text-[11px] text-slate-800">{loja?.whatsapp || loja?.telefone}</p>
            </div>

            {/* Número e Data */}
            <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-800 border-b border-slate-200 border-dashed pb-2">
              <span className="font-bold text-slate-900">RECIBO #{pedido.numero_pedido}</span>
              <span className="font-medium text-slate-800">
                Data do Pedido: <strong className="text-slate-900">{formatarDataHoraCurtaRecibo(pedido.data_venda || pedido.criado_em || '')}</strong>
              </span>
            </div>

            {/* Carimbo Visual de Destaque PEDIDO CANCELADO */}
            {pedido.status === 'cancelado' && (
              <div className="py-2 px-3 border-2 border-dashed border-rose-600 bg-rose-50 text-rose-700 text-center rounded-xl select-none my-1 shadow-xs">
                <span className="font-black text-sm tracking-widest uppercase block">
                  PEDIDO CANCELADO
                </span>
                <span className="text-[10px] font-bold text-rose-600 uppercase tracking-wide block mt-0.5">
                  Venda anulada no sistema
                </span>
              </div>
            )}

            {/* Vendedor / Canal (Antes do Cliente) */}
            <div className="space-y-0.5 border-b border-slate-200 border-dashed pb-2 text-[11px]">
              <span className="text-slate-500 font-semibold">
                {pedido.origem === 'catalogo_online' ? 'Canal / Vendedor:' : 'Vendedor:'}
              </span>
              <p className="font-bold text-slate-900">
                {pedido.origem === 'catalogo_online'
                  ? 'Catálogo Online (Pedido Online)'
                  : pedido.vendedor?.nome_completo || 'Caixa / Balcão'}
              </p>
            </div>

            {/* Cliente */}
            <div className="space-y-0.5 border-b border-slate-200 border-dashed pb-2 text-[11px]">
              <span className="text-slate-500 font-semibold">Cliente:</span>
              <p className="font-bold text-slate-900">{pedido.cliente?.nome || 'Cliente Avulso (Balcão)'}</p>
              {pedido.cliente?.whatsapp && <p className="text-slate-800">{pedido.cliente.whatsapp}</p>}
            </div>

            {/* Forma de Entrega / Local do Serviço & Endereço */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="font-bold text-slate-700 uppercase text-[10px] tracking-wider">
                  {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? `${dadosRecibo.rotuloLocalCabecalho}:` : 'Forma de Entrega:'}
                </span>
                <span className={`font-black px-1.5 py-0.5 rounded text-[10px] ${
                  dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? 'bg-emerald-100 text-emerald-800' : badgeEstilo
                }`}>
                  {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                    ? dadosRecibo.badgeLocalValor
                    : infoVisita.temServicoExterno
                    ? 'Em Domicílio'
                    : formaEntregaTexto}
                </span>
              </div>
              <div className="text-slate-700 pt-0.5">
                <strong className="text-slate-900">
                  {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                    ? `${dadosRecibo.rotuloEndereco}:`
                    : infoVisita.temServicoExterno
                    ? 'Local do Atendimento:'
                    : (ehRetirada ? 'Local de Retirada:' : 'Endereço de Entrega:')}{' '}
                </strong>
                <span className="text-slate-700">
                  {dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
                    ? dadosRecibo.enderecoFormatado
                    : infoVisita.temServicoExterno
                    ? (infoVisita.enderecoVisita || enderecoDestino)
                    : (ehRetirada ? enderecoLojaFormatado : enderecoDestino)}
                </span>
              </div>
              {dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao && (
                <div className="text-slate-700 pt-1 border-t border-slate-200/80">
                  <strong className="text-slate-900 uppercase text-[10px] tracking-wider">ENTREGA / RETIRADA DOS PRODUTOS: </strong>
                  <span className="text-slate-800 font-semibold">{dadosRecibo.entregaProdutosDescricao}</span>
                  {dadosRecibo.entregaProdutosEndereco && (
                    <div className="text-slate-800 mt-0.5">
                      Destino: {dadosRecibo.entregaProdutosEndereco}
                    </div>
                  )}
                </div>
              )}
              {codigoCorrida && (
                <div className="text-emerald-700 font-bold pt-0.5">
                  Código da Corrida: {codigoCorrida}
                </div>
              )}
              {pe?.codigo_rastreio && (
                <div className="text-emerald-700 font-bold pt-0.5">
                  Rastreio: {pe.codigo_rastreio}
                </div>
              )}
            </div>

            {/* Itens */}
            <div className="space-y-1.5 border-b border-slate-200 border-dashed pb-2">
              <div className="flex justify-between items-center text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <span>Itens ({calcularTotalItens(pedido)} un)</span>
                <div className="flex items-center gap-2 text-right">
                  <span className="w-14">Unit</span>
                  <span className="w-16">Total</span>
                </div>
              </div>
              {(pedido.itens || []).map((item: any, idx: number) => {
                const qtdSol = Number(item.quantidade_solicitada ?? item.peso_solicitado_kg ?? 0);
                const qtdReal = Number(item.quantidade ?? 0);
                const unidade = (item.unidade_medida || item.tipo_unidade || item.produto?.unidade_medida || item.produto?.tipo_unidade || 'un').toLowerCase();
                const ehAferivel = ehUnidadeAferivel(unidade);
                const teveVariacaoPeso = ehAferivel && qtdSol > 0 && Math.abs(qtdSol - qtdReal) > 0.001;
                const rotuloComp = obterRotulosGrandeza([unidade]).rotuloComparativoRecibo;
                const vlUnitario = Number(item.preco_venda_unitario ?? item.preco_unitario ?? 0);
                const vlTotal = Number(item.subtotal ?? (vlUnitario * (qtdReal || 1)));
                const nomeItem = item.nome_produto || item.produto?.nome || 'Produto';
                const rotuloVar = item.rotulo_variacao ? ` / ${item.rotulo_variacao}` : '';

                return (
                <div key={idx} className="text-xs text-slate-800">
                  <div className="flex items-start justify-between gap-1 py-0.5">
                    <div className="flex items-start gap-1.5 min-w-0 flex-1 mr-1">
                      <span className="font-bold text-slate-900 shrink-0 leading-snug">{item.quantidade}x</span>
                      <span className="text-slate-800 break-words leading-snug overflow-visible whitespace-normal" title={`${nomeItem}${rotuloVar}`}>
                        {nomeItem}{rotuloVar}
                      </span>
                    </div>
                    <span className="font-medium text-slate-800 w-14 text-right shrink-0 leading-snug">
                      {vlUnitario.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    <span className="font-bold text-slate-900 w-16 text-right shrink-0 leading-snug">
                      {vlTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  {teveVariacaoPeso && (
                    <span className="text-[10px] text-amber-700 font-mono font-medium pl-5 block">
                      (Pedido: {formatarMedidaComUnidade(qtdSol, unidade)} | {rotuloComp}: {formatarMedidaComUnidade(qtdReal, unidade)})
                    </span>
                  )}
                </div>
                );
              })}
            </div>

            {/* Fechamento Financeiro */}
            <div className="space-y-1.5 text-xs text-slate-700">
              {dadosRecibo.isPedidoHibrido ? (
                <>
                  <div className="flex justify-between">
                    <span>Subtotal dos Produtos:</span>
                    <span className="font-semibold text-slate-900">
                      {formatarMoeda(dadosRecibo.subtotalProdutos)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Subtotal dos Serviços:</span>
                    <span className="font-semibold text-slate-900">
                      {formatarMoeda(dadosRecibo.subtotalServicos)}
                    </span>
                  </div>
                </>
              ) : dadosRecibo.isSomenteServico ? (
                <div className="flex justify-between">
                  <span>{dadosRecibo.rotuloSubtotal}:</span>
                  <span className="font-semibold text-slate-900">
                    {formatarMoeda(dadosRecibo.subtotalItens)}
                  </span>
                </div>
              ) : (
                <>
                  {infoVisita.subtotalProdutos > 0 && (
                    <div className="flex justify-between">
                      <span>Subtotal dos Produtos:</span>
                      <span className="font-semibold text-slate-900">
                        {formatarMoeda(infoVisita.subtotalProdutos)}
                      </span>
                    </div>
                  )}

                  {infoVisita.subtotalServicos > 0 && (
                    <div className="flex justify-between">
                      <span>Subtotal dos Serviços:</span>
                      <span className="font-semibold text-slate-900">
                        {formatarMoeda(infoVisita.subtotalServicos)}
                      </span>
                    </div>
                  )}

                  {(!infoVisita.temServicoExterno && infoVisita.totalServicos === 0 && infoVisita.subtotalProdutos === 0) && (
                    <div className="flex justify-between">
                      <span>Subtotal dos Produtos:</span>
                      <span className="font-semibold text-slate-900">
                        {formatarMoeda(subtotalProdutos)}
                      </span>
                    </div>
                  )}
                </>
              )}

              {valorDesconto > 0 && (
                <div className="flex justify-between text-rose-600 font-bold">
                  <span>Desconto Aplicado:</span>
                  <span>- {formatarMoeda(valorDesconto)}</span>
                </div>
              )}

              {dadosRecibo.isPedidoHibrido ? (
                <>
                  {dadosRecibo.taxaVisitaDomicilio > 0 ? (
                    <div className="flex justify-between">
                      <span>Taxa de Visita (Domicílio):</span>
                      <span className="font-semibold text-slate-900">
                        + {formatarMoeda(dadosRecibo.taxaVisitaDomicilio)}
                      </span>
                    </div>
                  ) : dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta ? (
                    <div className="flex justify-between">
                      <span>Taxa de Visita (Domicílio):</span>
                      <span className="font-bold text-emerald-600">Isenta (serviço aprovado)</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between">
                    <span>Frete de Entrega:</span>
                    <span className="font-semibold text-slate-900">
                      {dadosRecibo.valorFreteProdutos > 0
                        ? `+ ${formatarMoeda(dadosRecibo.valorFreteProdutos)}`
                        : dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio
                        ? 'R$ 0,00 — Incluso na visita'
                        : 'R$ 0,00 — Grátis'}
                    </span>
                  </div>
                </>
              ) : dadosRecibo.isSomenteServico ? (
                dadosRecibo.taxaVisitaDomicilio > 0 ? (
                  <div className="flex justify-between">
                    <span>{dadosRecibo.rotuloTaxaAdicional || 'Taxa de Visita (Domicílio)'}:</span>
                    <span className="font-semibold text-slate-900">
                      + {formatarMoeda(dadosRecibo.taxaVisitaDomicilio)}
                    </span>
                  </div>
                ) : dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta ? (
                  <div className="flex justify-between">
                    <span>Taxa de Visita (Domicílio):</span>
                    <span className="font-bold text-emerald-600">Isenta (serviço aprovado)</span>
                  </div>
                ) : null
              ) : infoVisita.temServicoExterno ? (
                <div className="flex justify-between">
                  <span>Taxa de Visita (Domicílio):</span>
                  <span className={infoVisita.taxaVisitaIsenta && valorFrete === 0 ? "font-bold text-emerald-600" : "font-semibold text-slate-900"}>
                    {infoVisita.taxaVisitaIsenta && valorFrete === 0
                      ? 'Isenta (serviço aprovado)'
                      : `+ ${formatarMoeda(infoVisita.taxaVisitaCobrada > 0 ? infoVisita.taxaVisitaCobrada : valorFrete)}`}
                  </span>
                </div>
              ) : !ehRetirada ? (
                <div className="flex justify-between">
                  <span>Frete{formaEntregaTexto ? ` (${formaEntregaTexto})` : ''}:</span>
                  <span className="font-semibold text-slate-900">
                    {valorFrete > 0 
                      ? `+ ${formatarMoeda(valorFrete)}` 
                      : (formaEntregaTexto && !formaEntregaTexto.toLowerCase().includes('definir') && !formaEntregaTexto.toLowerCase().includes('combinar'))
                        ? 'Grátis (R$ 0,00)'
                        : 'A Definir'}
                  </span>
                </div>
              ) : null}

              <div className="border-t border-dashed border-slate-200 pt-2 my-1"></div>

              <div className="flex justify-between items-center text-sm font-bold text-slate-900 pt-0.5">
                <span>VALOR TOTAL:</span>
                <span className="text-lg font-black text-slate-900">{formatarMoeda(valorTotal)}</span>
              </div>
            </div>

            {/* Dados do Pagamento (Após o Valor Total) */}
            {((pagInfo.ehFiado || pedido.status_pagamento === 'fiado') && !pagInfo.foiPago) && (
              <div className="mt-2.5 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-0.5">
                <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider block">
                  {pagInfo.ehCaderneta ? 'Saldo Caderneta' : 'Saldo a Pagar (Fiado)'}
                </span>
                <span className="text-sm font-black text-emerald-800 block">
                  {formatarMoeda(Number(pedido.saldo_devedor || pedido.valor_total))}
                </span>
                <span className="text-[11px] font-semibold text-slate-700 block pt-0.5">
                  Data de Vencimento: {obterInfoVencimentoFiado(pedido).formatada}
                </span>
              </div>
            )}

            <div className={`mt-3 p-3 rounded-xl border space-y-2 text-xs ${pagInfo.ehCaderneta ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex justify-between items-center pb-2 border-b border-dashed border-slate-200 gap-2">
                <span className="font-bold text-[10px] text-slate-700 uppercase tracking-wider leading-none">Status Pagamento:</span>
                <span
                  style={{ lineHeight: 1.15 }}
                  className={`inline-flex items-center justify-center font-black text-[10px] px-2.5 py-1.5 rounded border ${
                  pedido.status_pagamento === 'aguardando_pesagem'
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : pagInfo.ehCaderneta
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : (pagInfo.ehFiado || pedido.status_pagamento === 'fiado') && !pagInfo.foiPago
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : pagInfo.foiPago
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : infoEntrega
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-slate-100 text-slate-900 border-slate-300'
                }`}>
                  {pedido.status_pagamento === 'aguardando_pesagem'
                    ? `${obterRotuloStatusAguardandoAfericao(pedido.itens || pedido.itens_pedido || []).toUpperCase()} / SEPARAÇÃO`
                    : pagInfo.ehCaderneta
                    ? 'CADERNETA'
                    : (pagInfo.ehFiado || pedido.status_pagamento === 'fiado') && !pagInfo.foiPago
                    ? 'AGUARDANDO PAGAMENTO (FIADO)'
                    : pagInfo.foiPago
                    ? '✓ PAGO'
                    : infoEntrega
                    ? (ehRetiradaOuLoja
                        ? (infoEntrega.tipo === 'dinheiro' ? 'DINHEIRO NA LOJA' : infoEntrega.tipo === 'debito' ? 'DÉBITO NA LOJA' : 'CRÉDITO NA LOJA')
                        : infoEntrega.badgeTexto.toUpperCase())
                    : 'AGUARDANDO PAGAMENTO'}
                </span>
              </div>
              {pagInfo.foiPago && pagInfo.dataPagamento && (
                <div className="flex justify-between items-center text-[11px] pb-1.5 border-b border-dashed border-slate-200">
                  <span className="font-semibold text-slate-700">Data do Pagamento:</span>
                  <span className="font-bold text-slate-900">{formatarDataHoraCurtaRecibo(pagInfo.dataPagamento)}</span>
                </div>
              )}
              {infoEntrega && !pagInfo.foiPago && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                  <div className="font-bold">
                    Forma de Cobrança: {ehRetiradaOuLoja
                      ? `Pagamento presencial na loja via ${infoEntrega.tipo === 'dinheiro' ? 'Dinheiro' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Efetue o pagamento diretamente na recepção/caixa da loja.`
                      : `Pagamento presencial na entrega via ${infoEntrega.tipo === 'dinheiro' ? 'Dinheiro' : infoEntrega.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Aguarde a chegada do entregador para efetuar o pagamento.`}
                  </div>
                  {infoEntrega.tipo === 'dinheiro' && infoEntrega.temTroco && infoEntrega.troco && infoEntrega.troco > 0 && (
                    <div className="text-[10px] text-amber-800 mt-0.5 font-medium">
                      Troco preparado para {formatarMoeda(infoEntrega.pagaCom || 0)} (Troco a levar: {formatarMoeda(infoEntrega.troco)}).
                    </div>
                  )}
                  {infoEntrega.tipo === 'credito' && infoEntrega.parcelas && infoEntrega.parcelas > 1 && (
                    <div className="text-[10px] text-amber-800 mt-0.5 font-medium">
                      Parcelamento: {infoEntrega.parcelas}x de {formatarMoeda(infoEntrega.valorParcela || 0)}.
                    </div>
                  )}
                </div>
              )}
              {infoEntrega && pagInfo.foiPago && (
                <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold text-center">
                  {ehRetiradaOuLoja
                    ? '✓ Pagamento presencial na loja realizado com sucesso.'
                    : '✓ Pagamento presencial na entrega realizado com sucesso.'}
                </div>
              )}
              {pedido.status_pagamento === 'aguardando_pesagem' && (() => {
                const rotulosRec = obterRotulosGrandeza(extrairUnidadesAferiveisDeItens(pedido.itens || pedido.itens_pedido || []));
                return (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-[11px] leading-relaxed">
                    {rotulosRec.tipo === 'peso'
                      ? '⚠️ AVISO: Valor estimado sujeito a pequena variação após a pesagem real dos produtos na loja. Aguarde a confirmação e a mensagem da loja para efetuar o pagamento.'
                      : `⚠️ AVISO: Valor estimado sujeito a pequena variação após a conferência real (${rotulosRec.substantivoPluralWhatsapp}) na loja. Aguarde a confirmação e a mensagem da loja para efetuar o pagamento.`}
                  </div>
                );
              })()}
              {pagInfo.ehCaderneta && (
                <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 text-xs font-medium text-center">
                  {pagInfo.mensagemCaderneta || (() => {
                    const infoVenc = obterInfoVencimentoFiado(pedido);
                    const partes = (infoVenc.formatada || '').split('/');
                    const textoDiaMes = (partes[0] && partes[1]) ? `${partes[0]}/${partes[1]}` : infoVenc.formatada;
                    return `Anotado na caderneta para pagamento no dia ${textoDiaMes}`;
                  })()}
                </div>
              )}
              {pagInfo.pagamentosDetalhados.length > 0 ? (
                <div className="space-y-1.5 pt-1 text-slate-700">
                  {pagInfo.pagamentosDetalhados.map((pag, idx) => (
                    <div key={idx} className="flex justify-between items-start text-[11px]">
                      <div>
                        <span className="font-semibold text-slate-900 block">{pag.forma}{pag.parcelas ? ` (${pag.parcelas}x)` : ''}:</span>
                        {pag.origemGateway && (
                          <span className="text-[10px] text-slate-800 block font-medium">Origem: {pag.origemGateway}</span>
                        )}
                      </div>
                      <span className="font-bold text-slate-900">{formatarMoeda(pag.valor)}</span>
                    </div>
                  ))}
                  {pagInfo.foiPago && (
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-xs">
                      <span className="text-slate-700 font-medium">Valor Pago:</span>
                      <span className="text-emerald-800 font-black text-sm">{formatarMoeda(pagInfo.totalPago)}</span>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {dadosRecibo.agendamentosFormatados.length > 0 && (
              <div className="border-t border-slate-200 border-dashed pt-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      {dadosRecibo.agendamentosFormatados.length > 1
                        ? 'AGENDAMENTOS DO PEDIDO'
                        : 'AGENDAMENTO DO SERVIÇO'}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {dadosRecibo.agendamentosFormatados.map((ag) => (
                      <div
                        key={ag.id}
                        className="rounded-lg border border-emerald-200/80 bg-white/80 p-2.5 text-xs space-y-1"
                      >
                        <p className="font-bold text-slate-900 leading-snug">
                          Serviço: <span className="font-semibold text-emerald-900">{ag.servicoNome}</span>
                        </p>
                        <p className="text-slate-700 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Profissional: <strong className="text-slate-900">{ag.profissionalNome}</strong>
                          </span>
                        </p>
                        <p className="text-slate-700 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Data e Horário:{' '}
                            <strong className="text-emerald-800">
                              {ag.dataFormatada} {ag.horarioFormatado}
                            </strong>
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {obsLimpa && (
              <div className="border-t border-slate-200 border-dashed pt-2 text-[10px] text-slate-800">
                <strong className="text-slate-900">Obs:</strong> {obsLimpa}
              </div>
            )}
          </div>
        </div>

        {/* STATUS DO MOTOR HÍBRIDO DE WHATSAPP (QUANDO DISPARADO AUTOMATICAMENTE) */}
        {resultadoHibrido && (resultadoHibrido.modoEnvio === 'auto_meta_propria' || resultadoHibrido.modoEnvio === 'auto_janela_24h' || resultadoHibrido.modoEnvio === 'auto_tarifado') && (
          <div
            className={`px-3 py-2 border-t shrink-0 ${
              isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-black">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>✓ Recibo enviado automaticamente no WhatsApp</span>
            </div>
          </div>
        )}

        {/* BOTÕES FISCAIS NFC-e E NF-e (SOMENTE QUANDO modulo_fiscal_ativo === true) */}
        {loja?.modulo_fiscal_ativo === true && (
          <div
            className={`px-3 py-2 border-t flex flex-col gap-1.5 shrink-0 overflow-visible ${
              isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`flex items-center gap-1.5 text-xs font-bold min-w-0 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                <ReceiptText className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="truncate">Documento Fiscal</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <BotaoEmitirNfce
                  pedido={pedidoComAgendamentos || pedido}
                  loja={loja}
                  compacto
                  onFecharRecibo={onClose}
                  onErroFiscal={(msg) =>
                    abrirModalAvisoFiscal(msg, { ehConfigPendente: false })
                  }
                  onConfigPendente={(mensagem, pendencias) =>
                    abrirModalAvisoFiscal(mensagem, {
                      ehConfigPendente: true,
                      pendencias,
                    })
                  }
                />
                <BotaoEmitirNfe
                  pedido={pedidoComAgendamentos || pedido}
                  loja={loja}
                  compacto
                  onFecharRecibo={onClose}
                  onErroFiscal={(msg) =>
                    abrirModalAvisoFiscal(msg, { ehConfigPendente: false })
                  }
                  onConfigPendente={(mensagem, pendencias) =>
                    abrirModalAvisoFiscal(mensagem, {
                      ehConfigPendente: true,
                      pendencias,
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* BOTÕES DE AÇÃO NO RODAPÉ DO MODAL (EXATAMENTE 4 BOTÕES HORIZONTAIS COMPACTOS ALINHADOS) */}
        <div className={`p-2 sm:p-3 border-t grid grid-cols-[1fr_1.22fr_0.75fr_1.15fr] gap-1 sm:flex sm:flex-row sm:items-center sm:justify-between sm:gap-2 shrink-0 ${
          isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-100 bg-white'
        }`}>
          <button
            type="button"
            onClick={() => onImprimir ? onImprimir(pedidoComAgendamentos || pedido) : PrintService.printReceipt(pedidoComAgendamentos || pedido, loja, '80mm')}
            className={`hubi-btn-neutral min-w-0 sm:flex-1 font-bold px-1 sm:px-2 py-2 sm:py-2.5 rounded-xl border transition text-[10px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shadow-xs ${
              isDark
                ? 'border-slate-700 bg-[#000000] hover:bg-slate-900 text-white'
                : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-black font-semibold'
            }`}
            title="Imprimir Cupom Térmico 58mm/80mm"
          >
            <Printer className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>Térmica</span>
          </button>

          <button
            type="button"
            onClick={() => PrintService.printReceipt(pedidoComAgendamentos || pedido, loja, 'a4')}
            className={`hubi-btn-neutral min-w-0 sm:flex-1 font-bold px-1 sm:px-2 py-2 sm:py-2.5 rounded-xl border transition text-[10px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shadow-xs ${
              isDark
                ? 'border-slate-700 bg-[#000000] hover:bg-slate-900 text-white'
                : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-black font-semibold'
            }`}
            title="Imprimir Folha A4"
          >
            <Printer className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>Imprimir A4</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const pedidoEfetivo = pedidoComAgendamentos || pedido;
              if (reciboRef.current) {
                await ReceiptPdfService.baixarPdfRecibo(reciboRef.current, pedidoEfetivo, loja);
              } else {
                PrintService.printReceipt(pedidoEfetivo, loja, 'a4');
              }
            }}
            className={`hubi-btn-neutral min-w-0 sm:flex-1 font-bold px-1 sm:px-2 py-2 sm:py-2.5 rounded-xl border transition text-[10px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shadow-xs ${
              isDark
                ? 'border-slate-700 bg-[#000000] hover:bg-slate-900 text-white'
                : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-black font-semibold'
            }`}
            title="Baixar Recibo em PDF"
          >
            <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const pedidoEfetivo = pedidoComAgendamentos || pedido;
              if (onCompartilharWhatsApp) {
                onCompartilharWhatsApp(pedidoEfetivo);
              } else if (reciboRef.current) {
                ReceiptPdfService.compartilharReciboWhatsApp(reciboRef.current, pedidoEfetivo, loja);
              } else {
                const tel = pedidoEfetivo.cliente?.whatsapp || pedidoEfetivo.cliente?.telefone || '';
                const msg = PrintService.generateWhatsAppMessage(pedidoEfetivo, loja);
                PrintService.openWhatsApp(tel, msg);
              }
            }}
            className="hubi-btn-cta min-w-0 sm:flex-1 font-bold px-1 sm:px-2 py-2 sm:py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition text-[10px] sm:text-xs flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap shadow-xs"
            title="Compartilhar no WhatsApp"
          >
            <Share2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>WhatsApp</span>
          </button>
        </div>
      </div>

      <ModalConfiguracaoFiscalPendente
        aberto={modalConfigFiscalPendente.aberto}
        mensagem={modalConfigFiscalPendente.mensagem}
        pendencias={modalConfigFiscalPendente.pendencias}
        ehConfigPendente={modalConfigFiscalPendente.ehConfigPendente}
        aoFechar={() =>
          setModalConfigFiscalPendente({
            aberto: false,
            mensagem: '',
            pendencias: undefined,
            ehConfigPendente: true,
          })
        }
        onFecharRecibo={onClose}
      />
    </div>
  );
};
