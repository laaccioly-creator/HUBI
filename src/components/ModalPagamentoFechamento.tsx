import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  CreditCard,
  Banknote,
  Zap,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Printer,
  Plus,
  Trash2,
  Save,
  FileText,
  Truck,
  AlertTriangle,
  BookOpen
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { logger } from '../services/loggerService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { Pedido, ItemPedido, FormaPagamento, StatusPagamento, TipoPagamento, Loja } from '../types';
import { PrintService } from '../services/printService';
import { SyncService } from '../services/syncService';
import { audioService } from '../services/audioService';
import { caixaService } from '../services/caixaService';
import { useStatusCaixaAtivo } from '../hooks/useStatusCaixaAtivo';
import { ModalCaixaFechadoAviso } from './caixa/ModalCaixaFechadoAviso';
import { CadernetaService } from '../services/cadernetaService';
import { dashboardJevService } from '../services/dashboardJevService';
import { obterDataOperacaoISO } from '../utils/dataOperacao';
import { formatarMoeda, formatarValorBRL } from '../utils/formatters';
import {
  ehPedidoExclusivoServico,
  ehPedidoRetiradaOuSemEntregaExterna,
  resolverStatusPosPagamentoRetirada,
  ehEntregaLocalBaixaAutomatica
} from '../utils/statusPedidoUtils';
import { ModalDefinirEnvio } from './pedidos/ModalDefinirEnvio';
import { ShippingOrchestrator } from '../services/shippingOrchestrator';
import { EstoquePedidoService, STATUS_QUE_BAIXAM_ESTOQUE } from '../services/estoquePedidoService';

interface MoneyInputProps {
  valor: number;
  onChange: (novoValor: number) => void;
  autoFocus?: boolean;
  className?: string;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
}

const MoneyInput: React.FC<MoneyInputProps> = ({
  valor,
  onChange,
  autoFocus,
  className,
  placeholder = "0,00",
  inputRef
}) => {
  const [texto, setTexto] = useState<string>(() =>
    valor > 0 ? formatarValorBRL(valor) : ''
  );
  const [focado, setFocado] = useState(false);

  useEffect(() => {
    if (!focado) {
      setTexto(valor > 0 ? formatarValorBRL(valor) : '');
    }
  }, [valor, focado]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const sanitizado = raw.replace(/[^\d.,]/g, '');
    setTexto(sanitizado);

    if (!sanitizado) {
      onChange(0);
      return;
    }

    let normalizado = sanitizado;
    if (normalizado.includes(',')) {
      normalizado = normalizado.replace(/\./g, '').replace(',', '.');
    }
    const parsed = parseFloat(normalizado);
    onChange(isNaN(parsed) ? 0 : parsed);
  };

  const handleBlur = () => {
    setFocado(false);
    if (valor > 0) {
      setTexto(formatarValorBRL(valor));
    } else {
      setTexto('');
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      autoFocus={autoFocus}
      onFocus={(e) => {
        setFocado(true);
        e.target.select();
      }}
      onBlur={handleBlur}
      value={texto}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
    />
  );
};

export interface LinhaPagamentoRecebimento {
  id: string;
  forma_pagamento_id: string;
  forma_tipo: TipoPagamento;
  forma_nome: string;
  valor: number;
  valor_entregue?: number | null;
  parcelas?: number;
}

export interface ModalPagamentoFechamentoProps {
  isOpen: boolean;
  onClose: () => void;
  pedido: Pedido | null;
  onPagamentoConcluido: (pedidoAtualizado?: Pedido) => void;
  concluirAoQuitar?: boolean;
  onSalvar?: (linhas: LinhaPagamentoRecebimento[]) => Promise<void>;
  loja?: Loja | null;
  temItemAguardandoGerenciaAgenda?: boolean;
}

export const ModalPagamentoFechamento: React.FC<ModalPagamentoFechamentoProps> = ({
  isOpen,
  onClose,
  pedido,
  onPagamentoConcluido,
  concluirAoQuitar = false,
  onSalvar,
  loja: lojaProp,
  temItemAguardandoGerenciaAgenda = false
}) => {
  const auth = useAuth();
  const loja = lojaProp || auth?.loja;
  const usuario = auth?.usuario;
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  const [formasPagamento, setFormasPagamento] = useState<FormaPagamento[]>([]);
  const [linhasPagamento, setLinhasPagamento] = useState<LinhaPagamentoRecebimento[]>([]);
  const [concluirAoQuitarCheck, setConcluirAoQuitarCheck] = useState<boolean>(concluirAoQuitar);
  const [processando, setProcessando] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [sucessoModal, setSucessoModal] = useState<boolean>(false);
  const [pedidoAtualizado, setPedidoAtualizado] = useState<Pedido | null>(null);
  const [pedidoLocal, setPedidoLocal] = useState<Pedido | null>(pedido);
  const [modalDefinirEnvioAberto, setModalDefinirEnvioAberto] = useState<boolean>(false);
  const [agendaPendenteGerenciaDb, setAgendaPendenteGerenciaDb] = useState<boolean>(false);
  const [modalCaixaFechadoAberto, setModalCaixaFechadoAberto] = useState<boolean>(false);
  const { temCaixaAberto, sessaoAtiva: sessaoCaixaAtiva, recarregar: recarregarStatusCaixa } = useStatusCaixaAtivo();
  const inputPrimeiroValorRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPedidoLocal(pedido);
  }, [pedido]);

  useEffect(() => {
    const pedId = (pedidoLocal || pedido)?.id;
    if (!isOpen || !pedId || !loja?.id) {
      setAgendaPendenteGerenciaDb(false);
      return;
    }
    let ativo = true;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('agendamentos_servicos')
          .select('id')
          .eq('loja_id', loja.id)
          .eq('pedido_id', pedId)
          .eq('requer_acao_gerencia', true)
          .not('status_agendamento', 'in', '(cancelado,concluido)')
          .limit(1);
        if (ativo && !error) {
          setAgendaPendenteGerenciaDb(Boolean(data && data.length > 0));
        }
      } catch {
        if (ativo) setAgendaPendenteGerenciaDb(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [isOpen, pedidoLocal, pedido, loja?.id]);

  const agendaPendenteNoPedido = Boolean(
    ((pedidoLocal || pedido) as (Pedido & { agendamentos?: Array<{ requer_acao_gerencia?: boolean; status_agendamento?: string }> }) | null)?.agendamentos?.some(
      (ag) =>
        Boolean(ag?.requer_acao_gerencia) &&
        ag?.status_agendamento !== 'cancelado' &&
        ag?.status_agendamento !== 'concluido'
    )
  );
  const bloqueadoPorAgendaGerencia = Boolean(
    temItemAguardandoGerenciaAgenda || agendaPendenteGerenciaDb || agendaPendenteNoPedido
  );

  const recarregarPedido = async () => {
    if (!pedido?.id || !loja?.id) return;
    try {
      const { data, error } = await supabase
        .from('pedidos')
        .select(`
          *,
          cliente:clientes(*),
          vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
          itens:itens_pedido(*, produto:produtos(tipo_item)),
          agendamentos:agendamentos_servicos(id, modalidade_local),
          pedido_entregas(*),
          pagamentos:pagamentos_pedido(*)
        `)
        .eq('loja_id', loja.id)
        .eq('id', pedido.id)
        .single();

      if (!error && data) {
        const pe = Array.isArray(data.pedido_entregas) ? data.pedido_entregas[0] : (data.pedido_entregas || null);
        const pedidoComEntrega = {
          ...data,
          pedido_entrega: pe
        } as unknown as Pedido;
        setPedidoLocal(pedidoComEntrega);
        const nTot = Number(pedidoComEntrega.valor_total || 0);
        const nPago = Number(pedidoComEntrega.valor_pago || 0);
        const nSaldo = Math.max(0, Number(pedidoComEntrega.saldo_devedor ?? (nTot - nPago)));
        setLinhasPagamento(prev => prev.map((l, idx) => idx === 0 ? { ...l, valor: Number(nSaldo.toFixed(2)) } : l));
      }
    } catch (e) {
      console.warn('Erro ao recarregar pedido:', e);
    }
  };

  useEffect(() => {
    if (!isOpen || !pedido?.id || !loja?.id) return;
    const possuiItens = Boolean(
      (pedido.itens && pedido.itens.length > 0) ||
      (pedido.itens_pedido && pedido.itens_pedido.length > 0)
    );
    const possuiAgendamentos = Array.isArray(pedido.agendamentos);
    if (!possuiItens || !possuiAgendamentos) {
      void recarregarPedido();
    }
  }, [isOpen, pedido?.id, loja?.id]);

  const FORMAS_PADRAO: FormaPagamento[] = [
    { id: `fp_dinheiro_${loja?.id || 'default'}`, loja_id: loja?.id || '', nome: 'Dinheiro', tipo: 'dinheiro', taxa_percentual: 0, taxa_fixa: 0, maximo_parcelas: 1, ativo: true, exibir_catalogo: true },
    { id: `fp_pix_${loja?.id || 'default'}`, loja_id: loja?.id || '', nome: 'Pix', tipo: 'pix', taxa_percentual: 0, taxa_fixa: 0, maximo_parcelas: 1, ativo: true, exibir_catalogo: true },
    { id: `fp_credito_${loja?.id || 'default'}`, loja_id: loja?.id || '', nome: 'Cartão de Crédito', tipo: 'cartao_credito', taxa_percentual: 3.2, taxa_fixa: 0, maximo_parcelas: 12, ativo: true, exibir_catalogo: true },
    { id: `fp_debito_${loja?.id || 'default'}`, loja_id: loja?.id || '', nome: 'Cartão de Débito', tipo: 'cartao_debito', taxa_percentual: 1.5, taxa_fixa: 0, maximo_parcelas: 1, ativo: true, exibir_catalogo: true },
    { id: `fp_fiado_${loja?.id || 'default'}`, loja_id: loja?.id || '', nome: 'Fiado', tipo: 'fiado', taxa_percentual: 0, taxa_fixa: 0, maximo_parcelas: 1, ativo: true, exibir_catalogo: false },
    { id: `fp_caderneta_${loja?.id || 'default'}`, loja_id: loja?.id || '', nome: 'Caderneta', tipo: 'caderneta', taxa_percentual: 0, taxa_fixa: 0, maximo_parcelas: 1, ativo: true, exibir_catalogo: false }
  ];

  // Carregar formas de pagamento cadastradas da loja
  useEffect(() => {
    if (!loja?.id || !isOpen) return;
    const buscarFormas = async () => {
      try {
        const { data, error } = await supabase
          .from('formas_pagamento')
          .select('*')
          .eq('loja_id', loja.id)
          .eq('ativo', true)
          .order('nome');

        const pagCfg = loja?.configuracoes_extras?.pagamentos;
        const cadernetaAtivaLoja = Boolean(loja?.caderneta_ativa ?? pagCfg?.caderneta_ativa);
        const fiadoAtivoLoja = !cadernetaAtivaLoja && Boolean(pagCfg?.permitir_fiado ?? true);

        const metodoPermitidoNaLoja = (fp: FormaPagamento) => {
          const t = (fp.tipo || '').toLowerCase();
          if (t === 'pix') return pagCfg?.pix_ativo !== false;
          if (t === 'dinheiro') return pagCfg?.dinheiro_ativo !== false;
          if (t === 'cartao_debito') return pagCfg?.debito_ativo !== false;
          if (t === 'cartao_credito') return pagCfg?.credito_ativo !== false;
          if (t === 'fiado') return fiadoAtivoLoja;
          if (t === 'caderneta') return cadernetaAtivaLoja;
          return true;
        };

        let lista = FORMAS_PADRAO.filter(metodoPermitidoNaLoja);
        if (!error && data && data.length > 0) {
          lista = data
            .map((fp: any) =>
              (fp.tipo === 'caderneta' || fp.nome?.toLowerCase().includes('caderneta'))
                ? { ...fp, tipo: 'caderneta' }
                : fp
            )
            .filter(metodoPermitidoNaLoja);
          // Assegura que Fiado esteja na lista se a loja permitir
          if (fiadoAtivoLoja && !lista.some(f => f.tipo === 'fiado')) {
            const fiadoPadrao = FORMAS_PADRAO.find(f => f.tipo === 'fiado');
            if (fiadoPadrao) lista = [...lista, fiadoPadrao];
          }
          // Assegura que Caderneta esteja na lista se a loja tiver caderneta ativa
          if (cadernetaAtivaLoja && !lista.some(f => f.tipo === 'caderneta')) {
            const cadernetaPadrao = FORMAS_PADRAO.find(f => f.tipo === 'caderneta');
            if (cadernetaPadrao) lista = [...lista, cadernetaPadrao];
          }
        }
        setFormasPagamento(lista);
      } catch (err) {
        console.warn('Fallback formas de pagamento:', err);
        setFormasPagamento(FORMAS_PADRAO);
      }
    };

    buscarFormas();
  }, [loja?.id, loja?.caderneta_ativa, loja?.configuracoes_extras?.pagamentos, isOpen]);

  // Carrega dados frescos de crédito e caderneta do cliente
  const [dadosClienteFresco, setDadosClienteFresco] = useState<any>(null);

  useEffect(() => {
    if (!isOpen || !loja?.id) return;
    const cliId = pedido?.cliente_id || (pedido as any)?.cliente?.id;
    if (!cliId) {
      setDadosClienteFresco(null);
      return;
    }
    const carregarCliente = async () => {
      try {
        const { data, error } = await supabase
          .from('clientes')
          .select('id, nome, telefone, permite_fiado, limite_credito, saldo_devedor_fiado, permite_caderneta, limite_caderneta, saldo_devedor_caderneta, dia_vencimento_caderneta')
          .eq('loja_id', loja.id)
          .eq('id', cliId)
          .single();
        if (!error && data) {
          setDadosClienteFresco(data);
        }
      } catch (err) {
        console.warn('Erro ao carregar dados frescos do cliente:', err);
      }
    };
    carregarCliente();
  }, [isOpen, loja?.id, pedido?.cliente_id, (pedido as any)?.cliente?.id]);

  // Inicializar linhas de pagamento quando o modal abrir para um pedido
  useEffect(() => {
    if (pedido && isOpen) {
      setConcluirAoQuitarCheck(concluirAoQuitar);
      const valorTot = Number(pedido.valor_total || 0);
      const valorJaPago = Number(pedido.valor_pago || 0);
      const saldoRestante = Math.max(0, Number(pedido.saldo_devedor ?? (valorTot - valorJaPago)));
      const valorSugerido = saldoRestante > 0 ? saldoRestante : (valorTot > 0 ? valorTot : 0);

      const fpsDisponiveis = formasPagamento && formasPagamento.length > 0 ? formasPagamento : FORMAS_PADRAO;
      const fpInicial = fpsDisponiveis.find(f => f.tipo === 'dinheiro') || fpsDisponiveis[0];

      setLinhasPagamento([
        {
          id: `linha_${Date.now()}`,
          forma_pagamento_id: fpInicial.id,
          forma_tipo: fpInicial.tipo,
          forma_nome: fpInicial.nome,
          valor: Number(valorSugerido.toFixed(2)),
          valor_entregue: null,
          parcelas: 1
        }
      ]);

      setErroMsg(null);
      setSucessoModal(false);
      setPedidoAtualizado(null);

      const timer = setTimeout(() => {
        if (inputPrimeiroValorRef.current) {
          inputPrimeiroValorRef.current.focus();
          inputPrimeiroValorRef.current.select();
        }
      }, 150);

      return () => clearTimeout(timer);
    }
  }, [pedido?.id, isOpen, concluirAoQuitar]);

  const clientePedidoMemo = dadosClienteFresco || pedidoLocal?.cliente || pedido?.cliente;

  const limiteDisponivelCaderneta = useMemo(() => {
    if (!clientePedidoMemo?.permite_caderneta) return 0;
    const limite = Number(clientePedidoMemo.limite_caderneta || 0);
    const saldoDevedor = Number(clientePedidoMemo.saldo_devedor_caderneta || 0);
    return Math.max(0, limite - saldoDevedor);
  }, [clientePedidoMemo]);

  const clienteAptoFiado = useMemo(() => {
    return Boolean(
      clientePedidoMemo?.id &&
      clientePedidoMemo.permite_fiado === true &&
      Number(clientePedidoMemo.limite_credito || 0) > 0
    );
  }, [clientePedidoMemo]);

  const clienteAptoCaderneta = useMemo(() => {
    return Boolean(
      loja?.caderneta_ativa &&
      clientePedidoMemo?.id &&
      clientePedidoMemo.permite_caderneta === true &&
      limiteDisponivelCaderneta > 0
    );
  }, [loja?.caderneta_ativa, clientePedidoMemo, limiteDisponivelCaderneta]);

  const pedAtivo = pedidoLocal || pedido;
  const rawPe = (pedAtivo as any)?.pedido_entrega || (Array.isArray((pedAtivo as any)?.pedido_entregas) ? (pedAtivo as any)?.pedido_entregas[0] : null);
  const meta = (pedAtivo as any)?.metadados || {};
  const metaTipo = String(meta.tipo_atendimento || '').toLowerCase();
  const peTipo = String(rawPe?.tipo_atendimento || '').toLowerCase();

  const ehRetirada = (
    peTipo === 'retirada' ||
    metaTipo === 'retirada' ||
    (pedAtivo as any)?.tipo_atendimento === 'retirada' ||
    String(pedAtivo?.endereco_entrega || '').toLowerCase().includes('retirada') ||
    rawPe?.provedor === 'retirada_loja'
  );

  const ehEnvio = !ehRetirada && (
    peTipo === 'entrega' ||
    metaTipo === 'entrega' ||
    (pedAtivo as any)?.tipo_entrega === 'envio' ||
    (pedAtivo as any)?.tipo_atendimento === 'entrega' ||
    Boolean(pedAtivo?.endereco_entrega)
  );

  const formasDisponiveis: FormaPagamento[] = useMemo(() => {
    const lista = formasPagamento.length > 0 ? formasPagamento : FORMAS_PADRAO;
    return lista
      .filter((fp: FormaPagamento) => {
        if (!fp.ativo) return false;

        if (fp.tipo === 'fiado') {
          const linhaJaUsaFiado = linhasPagamento.some(l => l.forma_tipo === 'fiado' || l.forma_pagamento_id === fp.id);
          return clienteAptoFiado || linhaJaUsaFiado;
        }
        if (fp.tipo === 'caderneta') {
          const linhaJaUsaCaderneta = linhasPagamento.some(l => l.forma_tipo === 'caderneta' || l.forma_pagamento_id === fp.id);
          return clienteAptoCaderneta || linhaJaUsaCaderneta;
        }
        return true;
      })
      .map((fp: FormaPagamento) => {
        let nomeLimpo = fp.nome || '';
        if (fp.tipo === 'pix') {
          nomeLimpo = 'Pix';
        } else if (fp.tipo === 'cartao_debito' && (!nomeLimpo || nomeLimpo.toLowerCase().includes('maquininha'))) {
          nomeLimpo = 'Cartão de Débito';
        } else if (fp.tipo === 'cartao_credito' && (!nomeLimpo || nomeLimpo.toLowerCase().includes('maquininha'))) {
          nomeLimpo = 'Cartão de Crédito';
        } else {
          nomeLimpo = nomeLimpo
            .replace(/\s*\([Mm]aquininha\)/g, '')
            .replace(/\s*[Mm]aquininha/g, '')
            .replace(/\s*\([Ii]mediato\)/g, '')
            .trim();
        }
        return {
          ...fp,
          nome: nomeLimpo
        };
      });
  }, [formasPagamento, clienteAptoFiado, clienteAptoCaderneta, linhasPagamento]);

  const pedRaw = pedidoLocal || pedido;

  const itensDoPedido: ItemPedido[] = useMemo(() => {
    const lista =
      pedRaw?.itens_pedido && pedRaw.itens_pedido.length > 0
        ? pedRaw.itens_pedido
        : pedRaw?.itens || [];
    return Array.isArray(lista) ? lista : [];
  }, [pedRaw]);

  const agendamentosDoPedido = useMemo(
    () => (Array.isArray(pedRaw?.agendamentos) ? pedRaw.agendamentos : []),
    [pedRaw]
  );

  const isItemServico = (item: ItemPedido): boolean => {
    if (
      String(item.tipo_item || item.produto?.tipo_item || '').toLowerCase() === 'servico' ||
      Boolean((item as ItemPedido & { agendamento?: unknown }).agendamento)
    ) {
      return true;
    }
    return agendamentosDoPedido.some(
      (ag) =>
        (Boolean(ag.item_pedido_id) && ag.item_pedido_id === item.id) ||
        (Boolean(ag.produto_id) && ag.produto_id === item.produto_id)
    );
  };

  const calcularSubtotalItem = (item: ItemPedido): number => {
    const sub = Number(item.subtotal);
    if (!Number.isNaN(sub) && item.subtotal !== undefined && item.subtotal !== null) {
      return sub;
    }
    return Number(item.preco_venda_unitario || item.preco_unitario || 0) * Number(item.quantidade || 0);
  };

  const valorFreteNum = Number(pedRaw?.valor_frete || 0);
  const valorTaxaDomicilioNum = Number(pedRaw?.valor_taxa_domicilio || 0);
  const valorDescontoNum = Number(pedRaw?.valor_desconto || 0);

  const subtotalBasePedido = Number(
    pedRaw?.subtotal_produtos ??
      pedRaw?.subtotal ??
      Math.max(
        0,
        Number(pedRaw?.valor_total || 0) -
          valorFreteNum -
          valorTaxaDomicilioNum +
          valorDescontoNum
      )
  );

  const subtotalServicos =
    itensDoPedido.length > 0
      ? Number(
          itensDoPedido
            .filter((item) => isItemServico(item))
            .reduce((acc, item) => acc + calcularSubtotalItem(item), 0)
            .toFixed(2)
        )
      : 0;

  const subtotalProdutos =
    itensDoPedido.length > 0
      ? Number(
          itensDoPedido
            .filter((item) => !isItemServico(item))
            .reduce((acc, item) => acc + calcularSubtotalItem(item), 0)
            .toFixed(2)
        )
      : subtotalBasePedido;

  const temProdutos = itensDoPedido.length > 0
    ? itensDoPedido.some((item) => !isItemServico(item))
    : subtotalProdutos > 0;
  const temServicos = itensDoPedido.some((item) => isItemServico(item));
  const temProdutoFisico = temProdutos;
  const taxaVisitaEfetiva = !temProdutoFisico
    ? valorTaxaDomicilioNum > 0
      ? valorTaxaDomicilioNum
      : valorFreteNum
    : valorTaxaDomicilioNum;
  const freteEfetivo = temProdutoFisico ? valorFreteNum : 0;

  const somaSubtotais = Number((subtotalProdutos + subtotalServicos).toFixed(2));
  const subtotalGeralPedido = somaSubtotais > 0 ? somaSubtotais : subtotalBasePedido;

  const valorTotalCalculado = Math.max(
    0,
    Number(
      (subtotalGeralPedido - valorDescontoNum + taxaVisitaEfetiva + freteEfetivo).toFixed(2)
    )
  );

  const valorTotal =
    subtotalGeralPedido > 0 || taxaVisitaEfetiva > 0 || freteEfetivo > 0
      ? valorTotalCalculado
      : Number(pedRaw?.valor_total || 0);

  const valorJaPago = Number(pedRaw?.valor_pago || 0);
  const saldoDevedorAtual = Math.max(0, Number(pedRaw?.saldo_devedor ?? (valorTotal - valorJaPago)));

  // Ponto 12: Quando houver apenas 1 linha de pagamento (sem split), sincronizar automaticamente com o saldo devedor atualizado
  useEffect(() => {
    if (!isOpen || !pedido) return;
    if (linhasPagamento.length === 1) {
      const valorAlvo = Number(saldoDevedorAtual.toFixed(2));
      if (Math.abs((linhasPagamento[0].valor || 0) - valorAlvo) > 0.009) {
        setLinhasPagamento(prev => {
          if (prev.length === 1 && Math.abs((prev[0].valor || 0) - valorAlvo) > 0.009) {
            return [{ ...prev[0], valor: valorAlvo }];
          }
          return prev;
        });
      }
    }
  }, [isOpen, pedido, saldoDevedorAtual, linhasPagamento.length]);

  if (!isOpen || !pedido) return null;

  const pedSeguro = (pedidoLocal || pedido)!;

  const isFreteFormalizado = Boolean(
    !ehEnvio ||
    (
      rawPe &&
      rawPe.servico_codigo &&
      rawPe.servico_codigo !== 'pendente' &&
      rawPe.transportadora_nome &&
      rawPe.transportadora_nome !== 'Envio a Definir'
    ) ||
    pedSeguro.forma_entrega_id ||
    pedSeguro.nome_transportadora ||
    pedSeguro.codigo_rastreio ||
    pedSeguro.link_rastreio
  );

  const exibirFreteEntrega = temProdutoFisico;

  const nomeTranspBruto = String(rawPe?.transportadora_nome || pedSeguro.nome_transportadora || '').trim();
  const nomeTransportadoraReal =
    nomeTranspBruto &&
    !nomeTranspBruto.toLowerCase().includes('retirada na loja') &&
    !nomeTranspBruto.toLowerCase().includes('envio a definir') &&
    nomeTranspBruto.toLowerCase() !== 'retirada'
      ? nomeTranspBruto
      : '';

  const freteADefinir = exibirFreteEntrega && ehEnvio && !isFreteFormalizado;

  const totalLinhasPagamento = linhasPagamento.reduce((acc, l) => acc + (Number(l.valor) || 0), 0);
  const diferencaPagamento = Number((saldoDevedorAtual - totalLinhasPagamento).toFixed(2));

  const clientePedido = pedSeguro?.cliente || clientePedidoMemo;

  const handleAdicionarLinha = () => {
    const somaAtual = linhasPagamento.reduce((acc, l) => acc + (Number(l.valor) || 0), 0);
    const valorRestanteSugerido = Math.max(0, Number((saldoDevedorAtual - somaAtual).toFixed(2)));
    const fpPadrao = formasDisponiveis.find((f: FormaPagamento) => f.tipo === 'pix') || formasDisponiveis[0];

    const novaLinha: LinhaPagamentoRecebimento = {
      id: `linha_${Date.now()}_${Math.random()}`,
      forma_pagamento_id: fpPadrao.id,
      forma_tipo: fpPadrao.tipo,
      forma_nome: fpPadrao.nome,
      valor: Number(valorRestanteSugerido.toFixed(2)),
      valor_entregue: null,
      parcelas: 1
    };

    setLinhasPagamento(prev => [...prev, novaLinha]);
  };

  const handleRemoverLinha = (idLinha: string) => {
    if (linhasPagamento.length <= 1) return;
    setLinhasPagamento(prev => prev.filter(l => l.id !== idLinha));
  };

  const handleAlterarFormaLinha = (idLinha: string, novaForma: FormaPagamento) => {
    setLinhasPagamento(prev => prev.map(l => {
      if (l.id === idLinha) {
        return {
          ...l,
          forma_pagamento_id: novaForma.id,
          forma_tipo: novaForma.tipo,
          forma_nome: novaForma.nome,
          valor_entregue: novaForma.tipo === 'dinheiro' ? l.valor_entregue : null,
          parcelas: novaForma.tipo === 'cartao_credito' ? (l.parcelas || 1) : 1
        };
      }
      return l;
    }));
  };

  const handleAlterarValorLinha = (idLinha: string, novoValor: number) => {
    setLinhasPagamento(prev => prev.map(l => {
      if (l.id === idLinha) {
        return { ...l, valor: Math.max(0, novoValor) };
      }
      return l;
    }));
  };

  const handleAlterarEntregueLinha = (idLinha: string, novoEntregue: number) => {
    setLinhasPagamento(prev => prev.map(l => {
      if (l.id === idLinha) {
        return { ...l, valor_entregue: Math.max(0, novoEntregue) };
      }
      return l;
    }));
  };

  const handleAlterarParcelasLinha = (idLinha: string, parcelas: number) => {
    setLinhasPagamento(prev => prev.map(l => {
      if (l.id === idLinha) {
        return { ...l, parcelas: Math.max(1, parcelas) };
      }
      return l;
    }));
  };

  const handleSalvarPrevisto = async () => {
    if (!pedido || !loja?.id) return;
    const linhasValidas = linhasPagamento.filter(l => Number(l.valor) > 0);
    if (linhasValidas.length === 0) {
      setErroMsg('Informe ao menos uma forma de pagamento com valor maior que zero.');
      return;
    }

    setSalvando(true);
    setErroMsg(null);
    try {
      if (onSalvar) {
        await onSalvar(linhasValidas);
      } else {
        const dataIso = obterDataOperacaoISO();
        await supabase.from('pagamentos_pedido').delete().eq('pedido_id', pedido.id);
        try {
          await supabase.from('pedidos_pagamentos_previstos').delete().eq('pedido_id', pedido.id);
        } catch {}

        const pagamentosParaDb = await Promise.all(linhasValidas.map(async (l) => {
          const fpRealId = await SyncService.resolverFormaPagamentoId(loja.id, l.forma_pagamento_id, l.forma_tipo);
          return {
            loja_id: loja.id,
            pedido_id: pedido.id,
            forma_pagamento_id: fpRealId,
            valor: Number(l.valor),
            parcelas: l.parcelas || 1,
            valor_taxa: 0,
            valor_liquido: Number(l.valor),
            data_pagamento: (l.forma_tipo === 'fiado' || l.forma_tipo === 'caderneta') ? null : dataIso,
            eh_pagamento_fiado: l.forma_tipo === 'fiado'
          };
        }));

        const { error: errPag } = await supabase.from('pagamentos_pedido').insert(pagamentosParaDb);
        if (errPag) throw errPag;

        audioService.playBeep();
        onPagamentoConcluido(pedido);
        onClose();
      }
    } catch (err: any) {
      logger.error('ModalPagamentoFechamento', 'salvar_formas_pagamento_pedido', err, { loja_id: loja?.id });
      setErroMsg(err.message || 'Erro ao salvar formas de pagamento.');
    } finally {
      setSalvando(false);
    }
  };

  const handleConfirmarRecebimento = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroMsg(null);

    if (bloqueadoPorAgendaGerencia) {
      setErroMsg('Agenda pendente de confirmação da gerência antes do pagamento. Use Salvar Previsto ou aguarde a aprovação na Agenda de Serviços.');
      return;
    }

    if (freteADefinir) {
      setErroMsg('Para efetuar o pagamento, primeiro é necessário definir a opção de frete.');
      return;
    }

    const linhasAtivas = linhasPagamento.filter(l => Number(l.valor) > 0);
    if (linhasAtivas.length === 0) {
      setErroMsg('Informe ao menos uma forma de pagamento com valor maior que zero.');
      return;
    }

    if (Math.abs(diferencaPagamento) > 0.01) {
      setErroMsg(`O total das formas de pagamento deve equivaler exatamente ao saldo devedor de R$ ${saldoDevedorAtual.toFixed(2)}.`);
      return;
    }

    // Validação de limite e elegibilidade da Caderneta
    const totalCaderneta = linhasAtivas
      .filter(l => l.forma_tipo === 'caderneta')
      .reduce((acc, l) => acc + Number(l.valor || 0), 0);

    if (totalCaderneta > 0) {
      if (!clientePedidoMemo?.permite_caderneta) {
        setErroMsg('O cliente vinculado a este pedido não possui permissão ativa para compra na Caderneta.');
        return;
      }
      if (totalCaderneta > limiteDisponivelCaderneta + 0.009) {
        setErroMsg(`O valor na Caderneta (${formatarMoeda(totalCaderneta)}) excede o limite disponível de ${formatarMoeda(limiteDisponivelCaderneta)}.`);
        return;
      }
    }

    let sessaoCaixaEfetiva = sessaoCaixaAtiva;
    if (loja?.id && !temCaixaAberto) {
      const sessaoAtual = await caixaService.obterQualquerSessaoAtiva(loja.id);
      if (!sessaoAtual) {
        setModalCaixaFechadoAberto(true);
        return;
      }
      sessaoCaixaEfetiva = sessaoAtual;
      void recarregarStatusCaixa();
    }

    setProcessando(true);

    try {
      const dataIso = obterDataOperacaoISO();

      // Identificar se há valor em Fiado ou Caderneta (formas a prazo)
      const valorFiadoRecebimento = linhasAtivas
        .filter(l => l.forma_tipo === 'fiado' || (l.forma_nome || '').toLowerCase().includes('fiado'))
        .reduce((acc, l) => acc + Number(l.valor || 0), 0);

      const valorCadernetaRecebimento = linhasAtivas
        .filter(l => l.forma_tipo === 'caderneta' || (l.forma_nome || '').toLowerCase().includes('caderneta'))
        .reduce((acc, l) => acc + Number(l.valor || 0), 0);

      // Pagamento imediato (numerário real): dinheiro, pix, cartões
      const valorRealPagoNestaOperacao = linhasAtivas
        .filter(l => 
          l.forma_tipo !== 'fiado' && 
          l.forma_tipo !== 'caderneta' && 
          !(l.forma_nome || '').toLowerCase().includes('fiado') && 
          !(l.forma_nome || '').toLowerCase().includes('caderneta')
        )
        .reduce((acc, l) => acc + Number(l.valor || 0), 0);

      const temFiado = valorFiadoRecebimento > 0;
      const temCaderneta = valorCadernetaRecebimento > 0;
      const temCreditoAPrazo = temFiado || temCaderneta;

      // O valor pago real soma apenas as formas imediatas (dinheiro, pix, cartões). Fiado e Caderneta são faturamentos a prazo, não numerário quitado!
      const novoValorPago = Number((valorJaPago + valorRealPagoNestaOperacao).toFixed(2));
      const novoSaldoDevedor = Number(Math.max(0, valorTotal - novoValorPago).toFixed(2));

      // Quitado apenas se não houver fiado/caderneta em aberto e o saldo devedor for zero
      const quitado = !temCreditoAPrazo && novoSaldoDevedor <= 0.009;

      const novoStatusPagamento: StatusPagamento = temFiado
        ? 'fiado'
        : temCaderneta
        ? 'caderneta'
        : quitado
        ? 'pago'
        : novoValorPago > 0
        ? 'parcialmente_pago'
        : 'aguardando_pagamento';

      let dataVencimentoCalculada: string | null = null;
      if (temFiado) {
        const formaFiado = (formasDisponiveis || []).find((f: FormaPagamento) => f.tipo === 'fiado');
        const prazoDias = (formaFiado && formaFiado.prazo_dias != null && formaFiado.prazo_dias > 0)
          ? Number(formaFiado.prazo_dias)
          : (Number((loja?.configuracoes_extras?.pagamentos as any)?.dias_vencimento_fiado) || 30);

        const dataBase = pedido.data_venda
          ? new Date(pedido.data_venda)
          : pedido.criado_em
          ? new Date(pedido.criado_em)
          : new Date();

        const dataVencimento = new Date(dataBase);
        dataVencimento.setDate(dataVencimento.getDate() + prazoDias);

        const ano = dataVencimento.getFullYear();
        const mes = String(dataVencimento.getMonth() + 1).padStart(2, '0');
        const dia = String(dataVencimento.getDate()).padStart(2, '0');
        dataVencimentoCalculada = `${ano}-${mes}-${dia}`;
      }

      // Reaproveita pedido_entregas já carregado em memória quando disponível
      const temRelacaoPeCarregada =
        Array.isArray((pedido as any).pedido_entregas) || Boolean((pedido as any).pedido_entrega);
      const rawPeMem = (pedido as any).pedido_entregas || (pedido as any).pedido_entrega;
      const peMem = Array.isArray(rawPeMem) ? (rawPeMem[0] || null) : (rawPeMem || null);

      const prepararPagamentosPromise = Promise.all(
        linhasAtivas.map(async (linha) => {
          let fpRealId = linha.forma_pagamento_id;
          if (!fpRealId || !SyncService.isUuidValido(fpRealId) || String(fpRealId).startsWith('fp_')) {
            fpRealId = await SyncService.resolverFormaPagamentoId(loja?.id || '', linha.forma_pagamento_id, linha.forma_tipo);
          }
          const fpRef = formasDisponiveis.find((f: FormaPagamento) => f.id === linha.forma_pagamento_id || f.tipo === linha.forma_tipo);
          const taxaPerc = Number(fpRef?.taxa_percentual || 0);
          const taxaValor = Number(((linha.valor * taxaPerc) / 100).toFixed(2));
          const valorLiquido = Number((linha.valor - taxaValor).toFixed(2));

          const ehLinhaFiado = linha.forma_tipo === 'fiado' || (linha.forma_nome || '').toLowerCase().includes('fiado');
          const ehLinhaCaderneta = linha.forma_tipo === 'caderneta' || (linha.forma_nome || '').toLowerCase().includes('caderneta');

          return {
            loja_id: loja?.id,
            pedido_id: pedido.id,
            forma_pagamento_id: fpRealId,
            valor: linha.valor,
            parcelas: linha.parcelas || 1,
            valor_taxa: taxaValor,
            valor_liquido: valorLiquido,
            data_pagamento: (ehLinhaFiado || ehLinhaCaderneta) ? null : dataIso,
            eh_pagamento_fiado: ehLinhaFiado,
            eh_pagamento_caderneta: ehLinhaCaderneta
          };
        })
      );

      const buscarPeSeNecessarioPromise = temRelacaoPeCarregada
        ? Promise.resolve(peMem)
        : Promise.resolve(
            supabase
              .from('pedido_entregas')
              .select('id, pedido_id, tipo_atendimento, provedor, tipo_operacao, transportadora_nome, nome_transportadora, servico_codigo, servico_correios, codigo_rastreio, status_envio, valor_frete')
              .eq('pedido_id', pedido.id)
              .limit(1)
              .maybeSingle()
          )
            .then(({ data }) => data || null)
            .catch(() => null);

      const [pagamentosParaDb, peEfetivo] = await Promise.all([
        prepararPagamentosPromise,
        buscarPeSeNecessarioPromise
      ]);

      // Monta atualização de status e valores do pedido
      const payloadUpdate: any = {
        status_pagamento: novoStatusPagamento,
        valor_pago: novoValorPago,
        saldo_devedor: novoSaldoDevedor,
        fiado_quitado: quitado,
        data_pagamento:
          novoStatusPagamento === 'pago'
            ? dataIso
            : ['aguardando_pagamento', 'aguardando_pesagem'].includes(novoStatusPagamento)
            ? null
            : pedido.data_pagamento ?? null,
        atualizado_em: dataIso,
        atualizado_por: usuario?.id || null
      };

      if (temFiado && dataVencimentoCalculada) {
        payloadUpdate.data_vencimento_fiado = dataVencimentoCalculada;
      }

      // Se o pedido estava pendente e teve pagamento registrado (ou se foi quitado), transiciona automaticamente
      const ehExclusivoServico = ehPedidoExclusivoServico(pedido.itens || pedido.itens_pedido);
      const ehRetiradaOuSemEntrega = ehPedidoRetiradaOuSemEntregaExterna(pedido, peEfetivo);
      const isStatusLogistico =
        pedido.status === 'concluido' ||
        (!ehExclusivoServico && !ehRetiradaOuSemEntrega && ['aguardando_envio', 'em_expedicao', 'enviado', 'entregue'].includes(pedido.status)) ||
        ((ehExclusivoServico || ehRetiradaOuSemEntrega) && ['em_expedicao', 'enviado', 'entregue'].includes(pedido.status));

      if (!isStatusLogistico) {
        const estaPagoOuCredito =
          quitado ||
          novoStatusPagamento === 'pago' ||
          novoStatusPagamento === 'fiado' ||
          novoStatusPagamento === 'caderneta';

        if (ehExclusivoServico) {
          if (quitado && concluirAoQuitarCheck) {
            payloadUpdate.status = 'concluido';
          } else if (['pendente', 'aguardando_envio', 'envio_pendente'].includes(pedido.status)) {
            payloadUpdate.status = 'confirmado';
          }
        } else if (ehRetiradaOuSemEntrega) {
          if (quitado && concluirAoQuitarCheck) {
            payloadUpdate.status = 'concluido';
          } else if (estaPagoOuCredito) {
            if (['pendente', 'confirmado', 'aguardando_envio', 'envio_pendente'].includes(pedido.status)) {
              payloadUpdate.status = resolverStatusPosPagamentoRetirada(loja);
            }
          } else if (pedido.status === 'pendente') {
            payloadUpdate.status = 'confirmado';
          }
        } else {
          if (estaPagoOuCredito) {
            payloadUpdate.status = 'aguardando_envio';
          } else if (pedido.status === 'pendente') {
            payloadUpdate.status = 'confirmado';
          }
        }
      }

      const lojaIdEfetivo = loja?.id || pedido.loja_id;

      // 1 e 2. Grava pagamentos_pedido e atualiza pedidos em paralelo (select enxuto sem JOINs pesados)
      const [resInsertPag, resUpdatePed] = await Promise.all([
        supabase
          .from('pagamentos_pedido')
          .insert(pagamentosParaDb)
          .select('id, forma_pagamento_id, valor, parcelas, valor_taxa, valor_liquido, data_pagamento, eh_pagamento_fiado, eh_pagamento_caderneta'),
        supabase
          .from('pedidos')
          .update(payloadUpdate)
          .eq('id', pedido.id)
          .eq('loja_id', lojaIdEfetivo)
          .select('id, status, status_pagamento, valor_pago, saldo_devedor, fiado_quitado, data_pagamento, data_vencimento_fiado, estoque_baixado, atualizado_em, atualizado_por')
          .single()
      ]);

      if (resInsertPag.error) throw resInsertPag.error;
      if (resUpdatePed.error) throw resUpdatePed.error;

      const pagsInseridos = resInsertPag.data || [];
      const pedUpd = resUpdatePed.data;

      const statusEfetivo = String(pedUpd?.status || payloadUpdate.status || pedido.status || '');
      let estoqueBaixadoConfirmado = pedUpd?.estoque_baixado === true;

      // 3 e 4. Operações financeiras/operacionais independentes executadas em paralelo
      const tarefasFinanceirasSecundarias: Promise<unknown>[] = [];

      // Caderneta: lança no livro razão e incrementa saldo devedor do cliente
      if (pedido.cliente_id && loja?.id && pagsInseridos.length > 0) {
        const pagsCaderneta = pagsInseridos.filter((p: any) => p.eh_pagamento_caderneta);
        for (const pCad of pagsCaderneta) {
          tarefasFinanceirasSecundarias.push(
            CadernetaService.registrarCompraCaderneta({
              lojaId: loja.id,
              clienteId: pedido.cliente_id,
              pedidoId: pedido.id,
              pagamentoPedidoId: pCad.id,
              valor: Number(pCad.valor || 0),
              usuarioId: usuario?.id,
              numeroPedido: pedido.numero_pedido
            }).catch((errCad) => {
              logger.error('ModalPagamentoFechamento', 'registrar_lancamento_caderneta', errCad, { loja_id: loja?.id });
            })
          );
        }
      }

      // Baixa de estoque (idempotente, aproveita itens em memória)
      if (lojaIdEfetivo && STATUS_QUE_BAIXAM_ESTOQUE.includes(statusEfetivo) && pedUpd?.estoque_baixado !== true) {
        tarefasFinanceirasSecundarias.push(
          EstoquePedidoService.baixarEstoquePedido({
            pedidoId: pedido.id,
            lojaId: lojaIdEfetivo,
            usuarioId: usuario?.id || null,
            itens: pedido.itens || pedido.itens_pedido
          })
            .then((resBaixa) => {
              if (resBaixa.estoqueBaixado) {
                estoqueBaixadoConfirmado = true;
              }
            })
            .catch((errBaixaEst) => {
              logger.error('ModalPagamentoFechamento', 'baixar_estoque_recebimento', errBaixaEst, { loja_id: lojaIdEfetivo });
            })
        );
      }

      // Saldo devedor do cliente e auditoria contábil (Fiado)
      const totalAbatimentoFiado = linhasAtivas
        .filter(l => l.forma_tipo !== 'fiado' && l.forma_tipo !== 'caderneta')
        .reduce((acc, l) => acc + Number(l.valor || 0), 0);

      const ehVendaOriginalmenteFiado = Boolean(
        pedido.status_pagamento === 'fiado' ||
        (pedido.pagamentos && pedido.pagamentos.some((p: any) => p.eh_pagamento_fiado))
      );

      // Caso A: Se recebeu/faturou em Fiado nesta operação -> DEBITA a conta do cliente e registra movimentação
      if (pedido.cliente_id && valorFiadoRecebimento > 0 && loja?.id) {
        const clienteId = pedido.cliente_id;
        const lojaIdCli = loja.id;
        tarefasFinanceirasSecundarias.push(
          (async () => {
            try {
              const { data: clienteAtual } = await supabase
                .from('clientes')
                .select('saldo_devedor_fiado, limite_credito')
                .eq('id', clienteId)
                .eq('loja_id', lojaIdCli)
                .single();

              const saldoAnterior = Number(clienteAtual?.saldo_devedor_fiado || 0);
              const limiteAnterior = Number(clienteAtual?.limite_credito || 0);
              const novoSaldo = Number((saldoAnterior + valorFiadoRecebimento).toFixed(2));
              const novoLimite = Math.max(0, Number((limiteAnterior - valorFiadoRecebimento).toFixed(2)));

              await Promise.all([
                supabase
                  .from('clientes')
                  .update({
                    saldo_devedor_fiado: novoSaldo,
                    limite_credito: novoLimite
                  })
                  .eq('id', clienteId)
                  .eq('loja_id', lojaIdCli),
                supabase
                  .from('movimentacoes_saldo_cliente')
                  .insert([{
                    loja_id: lojaIdCli,
                    cliente_id: clienteId,
                    tipo: 'debito_venda',
                    valor: valorFiadoRecebimento,
                    saldo_anterior: saldoAnterior,
                    saldo_posterior: novoSaldo,
                    observacao: `Faturamento Fiado via Recebimento Pedido #${pedido.numero_pedido}`,
                    usuario_id: usuario?.id || null
                  }])
              ]);
            } catch (errFiadoCli) {
              logger.error('ModalPagamentoFechamento', 'debitar_saldo_fiado_cliente', errFiadoCli, { loja_id: lojaIdCli });
            }
          })()
        );
      }
      // Caso B: Se for quitação com numerário real de um pedido que era originalmente fiado -> ABATE a dívida e devolve limite
      else if (pedido.cliente_id && totalAbatimentoFiado > 0 && ehVendaOriginalmenteFiado && !temFiado && loja?.id) {
        const clienteId = pedido.cliente_id;
        const lojaIdCli = loja.id;
        tarefasFinanceirasSecundarias.push(
          (async () => {
            try {
              const { data: cliData } = await supabase
                .from('clientes')
                .select('saldo_devedor_fiado, limite_credito')
                .eq('id', clienteId)
                .eq('loja_id', lojaIdCli)
                .single();

              if (cliData) {
                const debitoCli = Number(cliData.saldo_devedor_fiado || 0);
                const novoDebitoCli = Math.max(0, Number((debitoCli - totalAbatimentoFiado).toFixed(2)));
                const limiteAtual = Number(cliData.limite_credito || 0);
                const novoLimite = Number((limiteAtual + totalAbatimentoFiado).toFixed(2));

                await Promise.all([
                  supabase
                    .from('clientes')
                    .update({
                      saldo_devedor_fiado: novoDebitoCli,
                      limite_credito: novoLimite
                    })
                    .eq('id', clienteId)
                    .eq('loja_id', lojaIdCli),
                  supabase
                    .from('movimentacoes_saldo_cliente')
                    .insert([{
                      loja_id: lojaIdCli,
                      cliente_id: clienteId,
                      tipo: 'credito_pagamento',
                      valor: totalAbatimentoFiado,
                      saldo_anterior: debitoCli,
                      saldo_posterior: novoDebitoCli,
                      observacao: `Quitação Fiado via Recebimento Pedido #${pedido.numero_pedido}`,
                      usuario_id: usuario?.id || null
                    }])
                ]);
              }
            } catch (cliErr) {
              logger.error('ModalPagamentoFechamento', 'abater_fiado_cliente', cliErr, { loja_id: lojaIdCli });
            }
          })()
        );
      }

      // Registro na sessão de caixa ativa para formas reais (exclui fiado e caderneta)
      const pagamentosCaixa = linhasAtivas.filter(l => l.forma_tipo !== 'fiado' && l.forma_tipo !== 'caderneta' && Number(l.valor) > 0);
      if (loja?.id && pagamentosCaixa.length > 0) {
        const pedidoParaCaixa = { ...pedido, ...pedUpd } as Pedido;
        tarefasFinanceirasSecundarias.push(
          caixaService.registrarVendaPedido({
            lojaId: loja.id,
            pedido: pedidoParaCaixa,
            pagamentos: pagamentosCaixa.map(l => ({
              forma_nome: l.forma_nome,
              forma_tipo: l.forma_tipo,
              valor: l.valor
            })),
            usuarioId: usuario?.id || '',
            dataPagamentoIso: dataIso,
            sessaoAtiva: sessaoCaixaEfetiva
          }).catch((errCaixa) => {
            logger.error('ModalPagamentoFechamento', 'registrar_recebimento_caixa', errCaixa, { loja_id: loja?.id });
          })
        );
      }

      // Sincronização de entrega, agendamentos e alocações de equipe ao concluir pedido
      if (lojaIdEfetivo && statusEfetivo === 'concluido') {
        tarefasFinanceirasSecundarias.push(
          (async () => {
            try {
              if (
                peEfetivo &&
                String(peEfetivo.status_envio || '').toLowerCase() === 'despachado' &&
                ehEntregaLocalBaixaAutomatica(peEfetivo, pedido)
              ) {
                await supabase
                  .from('pedido_entregas')
                  .update({
                    status_envio: 'entregue',
                    entregue_em: dataIso,
                    atualizado_em: dataIso
                  })
                  .eq('pedido_id', pedido.id)
                  .eq('status_envio', 'despachado');
              }
            } catch (errEnt) {
              logger.warn('ModalPagamentoFechamento', 'sincronizar_entrega_conclusao', String(errEnt), { loja_id: lojaIdEfetivo });
            }
          })(),
          (async () => {
            try {
              await supabase
                .from('agendamentos_servicos')
                .update({
                  status_agendamento: 'concluido',
                  atualizado_em: dataIso
                })
                .eq('loja_id', lojaIdEfetivo)
                .eq('pedido_id', pedido.id)
                .in('status_agendamento', ['agendado', 'confirmado', 'em_atendimento', 'aguardando_alocacao_gerencia']);

              const { data: agsVinculados } = await supabase
                .from('agendamentos_servicos')
                .select('id')
                .eq('loja_id', lojaIdEfetivo)
                .eq('pedido_id', pedido.id);
              const agIds = (agsVinculados || []).map((a: { id: string }) => a.id).filter(Boolean);
              if (agIds.length > 0) {
                await supabase
                  .from('agendamento_alocacoes_equipe')
                  .update({ status_alocacao: 'concluido' })
                  .eq('loja_id', lojaIdEfetivo)
                  .in('agendamento_id', agIds)
                  .not('status_alocacao', 'in', '(concluido,cancelado)');
              }
            } catch (errAg) {
              logger.warn('ModalPagamentoFechamento', 'sincronizar_agendamentos_conclusao', String(errAg), { loja_id: lojaIdEfetivo });
            }
          })()
        );
      }

      if (tarefasFinanceirasSecundarias.length > 0) {
        await Promise.all(tarefasFinanceirasSecundarias);
      }

      // 5. Registrar evento financeiro de quitação/recebimento no histórico do pedido em background assíncrono
      if (loja?.id && totalLinhasPagamento > 0) {
        const resumoFormas = linhasAtivas
          .filter(l => Number(l.valor) > 0)
          .map(l => `${l.forma_nome}: R$ ${Number(l.valor).toFixed(2).replace('.', ',')}`)
          .join(', ');
        const descPag = temFiado
          ? `Venda a prazo (Fiado) registrada no valor de R$ ${totalLinhasPagamento.toFixed(2).replace('.', ',')} (${resumoFormas}). Vencimento: ${dataVencimentoCalculada ? dataVencimentoCalculada.split('-').reverse().join('/') : '30 dias'}.`
          : quitado
          ? `Pagamento integral registrado no valor de R$ ${totalLinhasPagamento.toFixed(2).replace('.', ',')} (${resumoFormas}). Pedido quitado.`
          : `Pagamento parcial registrado no valor de R$ ${totalLinhasPagamento.toFixed(2).replace('.', ',')} (${resumoFormas}). Saldo restante: R$ ${novoSaldoDevedor.toFixed(2).replace('.', ',')}.`;

        Promise.resolve(supabase.from('historico_pedidos').insert([
          {
            loja_id: loja.id,
            pedido_id: pedido.id,
            usuario_id: usuario?.id || null,
            tipo_evento: 'pagamento_recebido',
            status_anterior: pedido.status,
            status_novo: payloadUpdate.status || pedido.status,
            descricao: descPag
          }
        ])).catch((errHist: any) => {
          console.warn('Aviso ao registrar histórico de pagamento:', errHist);
        });
      }

      try {
        dashboardJevService.invalidarCache(lojaIdEfetivo);
      } catch {}

      audioService.playNewOrderSound();

      // Reconstrói o pedido atualizado em memória reaproveitando relações já carregadas
      const pagamentosComForma = pagsInseridos.map((p: any) => {
        const fpRef = formasDisponiveis.find((f: FormaPagamento) => f.id === p.forma_pagamento_id);
        return {
          ...p,
          loja_id: lojaIdEfetivo,
          pedido_id: pedido.id,
          ...(fpRef ? { forma_pagamento: fpRef } : {})
        };
      });
      const objAtualizado: Pedido = {
        ...pedido,
        ...payloadUpdate,
        ...(pedUpd || {}),
        estoque_baixado: estoqueBaixadoConfirmado,
        pagamentos: [...(pedido.pagamentos || []), ...pagamentosComForma],
        ...(peEfetivo ? { pedido_entrega: peEfetivo, pedido_entregas: [peEfetivo] } : {})
      } as Pedido;

      setPedidoAtualizado(objAtualizado);
      setSucessoModal(true);
      onPagamentoConcluido(objAtualizado);
    } catch (err: any) {
      logger.error('ModalPagamentoFechamento', 'receber_pagamento_pedido', err, { loja_id: loja?.id });
      setErroMsg(err.message || 'Erro ao registrar pagamento. Tente novamente.');
    } finally {
      setProcessando(false);
    }
  };

  const handleImprimirComprovante = () => {
    if (pedidoAtualizado || pedido) {
      PrintService.printReceipt(pedidoAtualizado || pedido, loja, '80mm');
    }
  };

  const handleFecharTudo = () => {
    setSucessoModal(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 z-[70] animate-in fade-in">
      <div className={`border rounded-3xl w-full ${sucessoModal ? 'max-w-xl' : 'max-w-xl md:max-w-3xl lg:max-w-4xl'} p-4 sm:p-5 flex flex-col gap-2.5 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[94vh] overflow-hidden ${
        isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
      }`}>
        {/* Header Oficial Unificado */}
        <div className={`flex items-center justify-between border-b pb-2.5 shrink-0 ${
          isDark ? 'border-slate-800' : 'border-slate-200'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-2xl font-bold flex items-center justify-center ${
              isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-50 text-emerald-600'
            }`}>
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`font-bold text-base flex items-center gap-2 ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}>
                <span>Pagamento & Fechamento</span>
                <span className={`text-xs font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  #{pedido.origem === 'catalogo_online' ? `c-${pedido.numero_pedido}` : pedido.numero_pedido}
                </span>
              </h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Cliente: <span className={`font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{pedido.cliente?.nome || 'Cliente Balcão'}</span>
              </p>
            </div>
          </div>
          <button
            onClick={handleFecharTudo}
            className={`p-1.5 rounded-xl transition cursor-pointer ${
              isDark ? 'hover:bg-slate-800 text-slate-400 hover:text-white' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {erroMsg && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-2xl flex items-center gap-2 text-xs text-rose-500 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{erroMsg}</span>
          </div>
        )}

        {sucessoModal ? (
          /* TELA DE SUCESSO DO RECEBIMENTO */
          <div className="py-6 text-center space-y-4 animate-in fade-in">
            <div className="w-16 h-16 bg-emerald-500/20 text-emerald-500 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto border border-emerald-500/40 shadow-lg shadow-emerald-500/15">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h4 className={`text-lg font-black ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>Pagamento Recebido com Sucesso!</h4>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                O valor de <span className="text-emerald-600 dark:text-emerald-400 font-bold">{formatarMoeda(totalLinhasPagamento)}</span> foi registrado no pedido.
              </p>
            </div>

            <div className={`p-4 rounded-2xl border text-xs space-y-1.5 text-left max-w-sm mx-auto ${
              isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className={`flex justify-between ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>Total do Pedido:</span>
                <span className={`font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{formatarMoeda(valorTotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                <span>Total Pago até agora:</span>
                <span className="font-bold">{formatarMoeda(valorJaPago + totalLinhasPagamento)}</span>
              </div>
              <div className={`flex justify-between pt-1 border-t ${
                isDark ? 'text-slate-400 border-slate-800' : 'text-slate-500 border-slate-200'
              }`}>
                <span>Saldo Devedor Restante:</span>
                <span className={`font-bold ${Math.max(0, valorTotal - (valorJaPago + totalLinhasPagamento)) <= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {formatarMoeda(Math.max(0, valorTotal - (valorJaPago + totalLinhasPagamento)))}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleImprimirComprovante}
                className={`px-4 py-2.5 rounded-xl text-xs transition flex items-center gap-2 cursor-pointer shadow-xs border ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700 font-bold'
                    : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300 font-semibold'
                }`}
              >
                <Printer className="w-4 h-4" />
                <span>Imprimir Recibo</span>
              </button>
              <button
                type="button"
                onClick={handleFecharTudo}
                className={`px-6 py-2.5 rounded-xl text-xs transition cursor-pointer active:scale-95 ${
                  isDark
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-black shadow-lg shadow-emerald-600/25'
                    : 'bg-emerald-300 hover:bg-emerald-400 border border-emerald-400 text-black font-bold shadow-xs'
                }`}
              >
                Concluir
              </button>
            </div>
          </div>
        ) : (
          /* FORMULÁRIO DE RECEBIMENTO UNIFICADO (PADRÃO POSCHECKOUT) */
          <form onSubmit={handleConfirmarRecebimento} className="flex-1 min-h-0 flex flex-col gap-2.5">
            {/* Corpo em Grid de 2 colunas no desktop (empilhado no mobile) */}
            <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
              {/* COLUNA ESQUERDA: Linhas de Pagamento */}
              <div className="order-2 lg:order-1 lg:col-span-7 space-y-2 lg:max-h-[calc(94vh-148px)] lg:overflow-y-auto lg:pr-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    Meios de Pagamento
                  </span>
                  <span className={`text-[11px] font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    Permite dividir o total em vários meios
                  </span>
                </div>

                {linhasPagamento.map((linha, idx) => (
                  <div
                    key={linha.id}
                    className={`p-2.5 sm:p-3 rounded-2xl border space-y-2 shadow-xs ${
                      isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {linhasPagamento.length > 1 ? `Pagamento ${idx + 1}` : 'Pagamento'}
                      </span>
                      {linhasPagamento.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoverLinha(linha.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition cursor-pointer"
                          title="Remover este pagamento"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Seleção da Forma de Pagamento em grid 2x2 alinhado */}
                    <div className="grid grid-cols-2 gap-2.5">
                      {[...formasDisponiveis]
                        .sort((a, b) => {
                          const ordem: Record<string, number> = {
                            dinheiro: 0,
                            pix: 1,
                            cartao_debito: 2,
                            cartao_credito: 3,
                          };
                          return (ordem[a.tipo] ?? 99) - (ordem[b.tipo] ?? 99);
                        })
                        .map((fp: FormaPagamento) => {
                          const estaSelecionado = linha.forma_pagamento_id === fp.id || (!linha.forma_pagamento_id && linha.forma_tipo === fp.tipo);
                          const labelForma =
                            fp.tipo === 'pix'
                              ? 'Pix'
                              : fp.tipo === 'cartao_credito'
                              ? (fp.nome || 'Cartão de Crédito')
                                  .replace(/(?:\s*[-–—]\s*|\s+)\(?\b1x\b\)?/gi, '')
                                  .replace(/\s*\([Ii]mediato\)/g, '')
                                  .replace(/\s{2,}/g, ' ')
                                  .trim() || 'Cartão de Crédito'
                              : (fp.nome || '')
                                  .replace(/\s*\([Ii]mediato\)/g, '')
                                  .replace(/\s{2,}/g, ' ')
                                  .trim();

                          return (
                            <button
                              key={fp.id}
                              type="button"
                              onClick={() => handleAlterarFormaLinha(linha.id, fp)}
                              className={`w-full px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 text-center ${
                                estaSelecionado
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-500/40 shadow-xs'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              {fp.tipo === 'dinheiro' && <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                              {fp.tipo === 'pix' && <Zap className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />}
                              {fp.tipo === 'cartao_debito' && <CreditCard className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />}
                              {fp.tipo === 'cartao_credito' && <CreditCard className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />}
                              {fp.tipo === 'fiado' && <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                              {fp.tipo === 'caderneta' && <BookOpen className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />}
                              {fp.tipo !== 'dinheiro' && fp.tipo !== 'pix' && fp.tipo !== 'cartao_debito' && fp.tipo !== 'cartao_credito' && fp.tipo !== 'fiado' && fp.tipo !== 'caderneta' && (
                                <CreditCard className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span className="whitespace-nowrap">{labelForma}</span>
                            </button>
                          );
                        })}
                    </div>

                    {/* Valor a pagar (+ Valor Entregue ou Parcelas lado a lado) */}
                    <div className={`grid ${linha.forma_tipo === 'dinheiro' || linha.forma_tipo === 'cartao_credito' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-2.5 pt-1.5 border-t ${
                      isDark ? 'border-slate-800' : 'border-slate-200'
                    }`}>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>Valor a pagar:</span>
                          {(() => {
                            const somaOutras = linhasPagamento.filter(l => l.id !== linha.id).reduce((acc, l) => acc + (Number(l.valor) || 0), 0);
                            const restanteParaEstaLinha = Number((saldoDevedorAtual - somaOutras).toFixed(2));
                            if (restanteParaEstaLinha > 0 && Math.abs(linha.valor - restanteParaEstaLinha) > 0.01) {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleAlterarValorLinha(linha.id, restanteParaEstaLinha)}
                                  className="text-[10px] text-emerald-500 hover:text-emerald-400 underline font-bold cursor-pointer"
                                  title="Preencher com o saldo restante da venda"
                                >
                                  + Restante ({formatarMoeda(restanteParaEstaLinha)})
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                        <div className={`flex items-center gap-1 border rounded-xl px-2.5 py-1.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 ${
                          isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'
                        }`}>
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">R$</span>
                          <MoneyInput
                            inputRef={idx === 0 ? inputPrimeiroValorRef : undefined}
                            autoFocus={idx === 0}
                            valor={linha.valor}
                            onChange={(novoValor) => handleAlterarValorLinha(linha.id, novoValor)}
                            placeholder="0,00"
                            className={`w-full bg-transparent text-right text-xs font-bold focus:outline-none placeholder:text-slate-400 ${
                              isDark ? 'text-white' : 'text-slate-900'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Dinheiro: Valor Entregue lado a lado */}
                      {linha.forma_tipo === 'dinheiro' && (
                        <div className="space-y-1">
                          <span className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>Valor Entregue pelo Cliente:</span>
                          <div className={`flex items-center gap-1 border rounded-xl px-2.5 py-1.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 ${
                            isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'
                          }`}>
                            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">R$</span>
                            <MoneyInput
                              valor={linha.valor_entregue != null && linha.valor_entregue > 0 ? linha.valor_entregue : 0}
                              onChange={(novoValor) => handleAlterarEntregueLinha(linha.id, novoValor)}
                              placeholder="0,00"
                              className={`w-full bg-transparent text-right text-xs font-bold focus:outline-none placeholder:text-slate-400 ${
                                isDark ? 'text-white' : 'text-slate-900'
                              }`}
                            />
                          </div>
                        </div>
                      )}

                      {/* Cartão de Crédito: Parcelas lado a lado */}
                      {linha.forma_tipo === 'cartao_credito' && (
                        <div className="space-y-1">
                          <span className={`text-xs block ${isDark ? 'text-slate-300' : 'text-slate-700 font-bold'}`}>Número de Parcelas:</span>
                          <select
                            value={linha.parcelas || 1}
                            onChange={(e) => handleAlterarParcelasLinha(linha.id, parseInt(e.target.value, 10) || 1)}
                            className={`w-full border rounded-xl px-2.5 py-1.5 text-xs font-bold focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none cursor-pointer ${
                              isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          >
                            {Array.from({ length: 12 }, (_, i) => i + 1).map(p => (
                              <option key={p} value={p}>
                                {p}x {linha.valor > 0 ? `de ${formatarMoeda(linha.valor / p)}` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Dinheiro: Aviso e Troco */}
                    {linha.forma_tipo === 'dinheiro' && (linha.valor_entregue != null) && (
                      <div className={`space-y-1 pt-1.5 border-t text-xs ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                      }`}>
                        {linha.valor_entregue > 0 && linha.valor_entregue < linha.valor && (
                          <div className="flex items-center justify-between text-[11px] text-amber-500">
                            <span>Valor entregue menor que a parcela.</span>
                            <button
                              type="button"
                              onClick={() => {
                                if (linha.valor_entregue != null && linha.valor_entregue > 0) {
                                  handleAlterarValorLinha(linha.id, linha.valor_entregue);
                                }
                              }}
                              className="underline font-bold hover:text-amber-400 cursor-pointer"
                            >
                              Pagar R$ {formatarValorBRL(linha.valor_entregue)} nesta forma
                            </button>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>Troco a devolver:</span>
                          <div className={`flex items-center gap-1 border rounded-xl px-2.5 py-1 ${
                            isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'
                          }`}>
                            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">R$</span>
                            <span className={`text-right text-xs font-bold ${
                              linha.valor_entregue >= linha.valor ? 'text-emerald-500' : (isDark ? 'text-slate-400' : 'text-slate-500')
                            }`}>
                              {formatarValorBRL(Math.max(0, linha.valor_entregue - linha.valor))}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Fiado: Informações do Cliente e Limite */}
                    {linha.forma_tipo === 'fiado' && (
                      <div className={`p-2.5 rounded-xl border space-y-1.5 text-xs ${
                        isDark
                          ? 'bg-amber-950/30 border-amber-500/30 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}>
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-700 dark:text-amber-400">Cliente Fiado:</span>
                          <span className={`font-semibold truncate max-w-[200px] ${
                            isDark ? 'text-slate-200' : 'text-slate-800'
                          }`}>
                            {clientePedidoMemo?.nome || pedido.cliente?.nome || 'Nenhum selecionado'}
                          </span>
                        </div>
                        <div className={`flex justify-between text-[11px] ${
                          isDark ? 'text-slate-400' : 'text-slate-600'
                        }`}>
                          <span>Limite de Crédito Disponível:</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {formatarMoeda(Number(clientePedidoMemo?.limite_credito || pedido.cliente?.limite_credito || 0))}
                          </span>
                        </div>
                        {linha.valor > Number(clientePedidoMemo?.limite_credito || pedido.cliente?.limite_credito || 0) && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold">
                            ⚠️ Valor informado excede o limite disponível de {formatarMoeda(Number(clientePedidoMemo?.limite_credito || pedido.cliente?.limite_credito || 0))}.
                          </p>
                        )}
                      </div>
                    )}

                    {/* Caderneta: Informações do Cliente e Limite Disponível */}
                    {linha.forma_tipo === 'caderneta' && (
                      <div className={`p-3 rounded-2xl border space-y-1.5 text-xs ${
                        isDark
                          ? 'bg-slate-950 border-slate-800 text-slate-100'
                          : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}>
                        <div className={`flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                          <span className="font-medium flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Caderneta Mensal:</span>
                          </span>
                          <span className={`font-semibold truncate max-w-[200px] ${
                            isDark ? 'text-slate-100' : 'text-slate-900'
                          }`}>
                            {clientePedidoMemo?.nome || pedido.cliente?.nome || 'Nenhum selecionado'}
                          </span>
                        </div>
                        <div className={`flex justify-between items-center ${
                          isDark ? 'text-slate-300' : 'text-slate-800'
                        }`}>
                          <span className="font-medium">Saldo Devedor Atual:</span>
                          <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                            {formatarMoeda(Number(clientePedidoMemo?.saldo_devedor_caderneta || (pedido.cliente as any)?.saldo_devedor_caderneta || 0))}
                          </span>
                        </div>
                        <div className={`flex justify-between items-center ${
                          isDark ? 'text-slate-300' : 'text-slate-800'
                        }`}>
                          <span className="font-medium">Limite Disponível na Caderneta:</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {formatarMoeda(limiteDisponivelCaderneta)}
                          </span>
                        </div>
                        <div className={`flex justify-between items-center ${
                          isDark ? 'text-slate-300' : 'text-slate-800'
                        }`}>
                          <span className="font-medium">Ciclo de Acerto / Vencimento:</span>
                          <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                            Todo dia {clientePedidoMemo?.dia_vencimento_caderneta || loja?.dia_vencimento_padrao_caderneta || 10}
                          </span>
                        </div>
                        {linha.valor > limiteDisponivelCaderneta && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold">
                            ⚠️ Valor informado excede o limite disponível de {formatarMoeda(limiteDisponivelCaderneta)}.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {/* Botão Adicionar Outro Meio de Pagamento */}
                <button
                  type="button"
                  onClick={handleAdicionarLinha}
                  className="w-full py-2 px-3 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500/60 bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-98"
                >
                  <Plus className="w-4 h-4" />
                  <span>
                    Adicionar outro meio de pagamento {diferencaPagamento > 0 ? `(Faltam ${formatarMoeda(diferencaPagamento)})` : ''}
                  </span>
                </button>
              </div>

              {/* COLUNA DIREITA: Total, Resumo Financeiro e Concluir ao Quitar */}
              <div className="order-1 lg:order-2 lg:col-span-5 space-y-2.5">
                {/* Card de Destaque do Valor Total / Saldo Pendente */}
                <div className={`py-2 px-3.5 rounded-2xl border text-center space-y-0.5 ${
                  isDark
                    ? 'bg-emerald-950/40 border-emerald-800'
                    : 'bg-emerald-50 border-emerald-100'
                }`}>
                  <span className={`text-xs block font-semibold ${
                    isDark ? 'text-emerald-400/80' : 'text-emerald-800/80'
                  }`}>
                    {valorJaPago > 0 ? 'Saldo Restante a Quitar' : 'Valor Total da Venda'}
                  </span>
                  <span className={`text-2xl sm:text-3xl font-bold leading-tight block ${
                    isDark ? 'text-emerald-400' : 'text-emerald-600'
                  }`}>
                    {formatarMoeda(saldoDevedorAtual)}
                  </span>
                  {valorJaPago > 0 && (
                    <div className={`flex justify-center items-center gap-3 text-[11px] pt-0.5 ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}>
                      <span>Total: {formatarMoeda(valorTotal)}</span>
                      <span>•</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Já Pago: {formatarMoeda(valorJaPago)}</span>
                    </div>
                  )}
                </div>

                {/* Resumo de Conferência dos Valores com Discriminação */}
                <div className={`p-3 rounded-2xl border space-y-1.5 text-xs ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  {(subtotalProdutos > 0 || (temProdutos && !temServicos)) && (
                    <div className={`flex justify-between items-center ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                      <span className="font-medium">Subtotal dos Produtos:</span>
                      <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                        {formatarMoeda(subtotalProdutos)}
                      </span>
                    </div>
                  )}

                  {(subtotalServicos > 0 || temServicos) && (
                    <div className={`flex justify-between items-center ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                      <span className="font-medium">Subtotal dos Serviços:</span>
                      <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                        {formatarMoeda(subtotalServicos)}
                      </span>
                    </div>
                  )}

                  {valorDescontoNum > 0 && (
                    <div className={`flex justify-between items-center ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                      <span className="font-medium">
                        Desconto {pedSeguro.cupom_codigo ? `(Cupom: ${pedSeguro.cupom_codigo})` : 'Aplicado'}:
                      </span>
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        - {formatarMoeda(valorDescontoNum)}
                      </span>
                    </div>
                  )}

                  {/* Linha 1 — Taxa de Visita a Domicílio (somente se > 0) */}
                  {taxaVisitaEfetiva > 0 && (
                    <div className={`flex justify-between items-center ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                      <span className="font-medium">Taxa de Visita a Domicílio:</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatarMoeda(taxaVisitaEfetiva)}
                      </span>
                    </div>
                  )}

                  {/* Linha 2 — Frete de Entrega (somente se houver produtos físicos) */}
                  {exibirFreteEntrega && (
                    <div className={`flex justify-between items-center gap-2 ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                      <span className="flex items-center gap-1.5 font-medium min-w-0">
                        <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">Frete de Entrega:</span>
                      </span>
                      {freteADefinir ? (
                        <button
                          type="button"
                          onClick={() => setModalDefinirEnvioAberto(true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition cursor-pointer active:scale-95 shadow-2xs shrink-0"
                          title="Definir opções de frete agora"
                        >
                          <span>A definir</span>
                          <span className="text-[11px]">✏️</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {nomeTransportadoraReal ? (
                              <span>
                                {nomeTransportadoraReal}
                                {freteEfetivo > 0
                                  ? ` (+ ${formatarMoeda(freteEfetivo)})`
                                  : ` (${formatarMoeda(0)})`}
                              </span>
                            ) : freteEfetivo > 0 ? (
                              `+ ${formatarMoeda(freteEfetivo)}`
                            ) : (
                              formatarMoeda(0)
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => setModalDefinirEnvioAberto(true)}
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition cursor-pointer"
                            title="Alterar opção de frete"
                          >
                            <span className="text-[11px]">✏️</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Alerta de Frete a Definir no Fechamento */}
                  {freteADefinir && (
                    <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Para efetuar o pagamento, primeiro é necessário definir a opção de frete.</span>
                    </div>
                  )}

                  {/* TOTAL DA VENDA (EM DESTAQUE) */}
                  <div className={`pt-1.5 border-t flex justify-between items-center font-bold text-sm ${
                    isDark ? 'border-slate-800 text-white' : 'border-slate-200 text-slate-900'
                  }`}>
                    <span>Total da Venda:</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-black text-base">{formatarMoeda(valorTotal)}</span>
                  </div>

                  {valorJaPago > 0 && (
                    <div className={`flex justify-between items-center pt-1 border-t border-dashed ${
                      isDark ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-800'
                    }`}>
                      <span className="font-medium">Já Quitado Anteriormente:</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{formatarMoeda(valorJaPago)}</span>
                    </div>
                  )}

                  {/* Total dos Meios Informados */}
                  <div className={`flex justify-between items-center pt-1 border-t border-dashed ${
                    isDark ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-800'
                  }`}>
                    <span className="font-medium">Total dos Meios Informados:</span>
                    <span className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{formatarMoeda(totalLinhasPagamento)}</span>
                  </div>

                  {/* Saldo Restante (exibido apenas se houver diferença pendente no split de pagamento) */}
                  {diferencaPagamento > 0.009 && (
                    <div className={`flex justify-between items-center font-medium pt-1 border-t ${
                      isDark ? 'border-slate-800/80 text-slate-300' : 'border-slate-200 text-slate-800'
                    }`}>
                      <span className="text-amber-700 dark:text-amber-400 font-medium">Saldo Restante:</span>
                      <span className="font-semibold text-amber-700 dark:text-amber-400">{formatarMoeda(diferencaPagamento)}</span>
                    </div>
                  )}
                </div>

                {/* Toggle / Checkbox Concluir ao Quitar */}
                <div className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 ${
                  isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div>
                    <span className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      Concluir Automaticamente ao Quitar
                    </span>
                    <span className={`text-[11px] block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Marca como "Concluído" se o saldo for 100% quitado
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={concluirAoQuitarCheck}
                    onChange={(e) => setConcluirAoQuitarCheck(e.target.checked)}
                    className="w-5 h-5 shrink-0 rounded-lg text-emerald-600 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 focus:ring-emerald-500 cursor-pointer accent-emerald-500"
                  />
                </div>

                {bloqueadoPorAgendaGerencia && (
                  <div className="p-2.5 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-950 dark:text-amber-100 text-xs font-medium flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Agenda pendente de confirmação da gerência antes do pagamento. Utilize <strong>Salvar Previsto</strong> ou aguarde a aprovação na Agenda de Serviços.
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Botões de Rodapé: [ Cancelar ], [ Salvar ] e [ Confirmar Pagamento ] */}
            <div className={`flex items-center gap-2 pt-2.5 border-t shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <button
                type="button"
                onClick={handleFecharTudo}
                className={`py-2.5 px-3 rounded-2xl text-xs border transition cursor-pointer shadow-xs ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700 font-bold'
                    : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300 font-semibold'
                }`}
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={salvando || processando || totalLinhasPagamento <= 0}
                onClick={handleSalvarPrevisto}
                className={`flex-1 py-2.5 px-3 rounded-2xl text-xs border shadow-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-slate-900 hover:bg-slate-800 text-emerald-400 border-emerald-500/40 font-bold'
                    : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300 font-semibold'
                }`}
              >
                {salvando ? (
                  <Loader2 className={`w-4 h-4 animate-spin ${isDark ? 'text-emerald-500' : 'text-black'}`} />
                ) : (
                  <Save className={`w-4 h-4 ${isDark ? 'text-emerald-500' : 'text-black'}`} />
                )}
                <span>Salvar Previsto</span>
              </button>

              <button
                type="submit"
                disabled={processando || salvando || bloqueadoPorAgendaGerencia || freteADefinir || totalLinhasPagamento <= 0 || Math.abs(diferencaPagamento) > 0.01 || linhasPagamento.some(l => Number(l.valor) <= 0)}
                title={bloqueadoPorAgendaGerencia ? 'Agenda pendente de confirmação da gerência antes do pagamento.' : undefined}
                className={`flex-[2] py-2.5 px-3 rounded-2xl text-xs flex items-center justify-center gap-1.5 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-98 ${
                  isDark
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-black shadow-lg shadow-emerald-600/25'
                    : 'bg-emerald-300 hover:bg-emerald-400 border border-emerald-400 text-black font-bold shadow-xs'
                }`}
              >
                {processando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Processando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="truncate">Confirmar Pagamento</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Modal de Definição de Envio Integrado ao Fechamento */}
        {modalDefinirEnvioAberto && pedAtivo && (
          <ModalDefinirEnvio
            isOpen={modalDefinirEnvioAberto}
            pedido={pedAtivo}
            loja={loja}
            usuario={usuario}
            onClose={() => setModalDefinirEnvioAberto(false)}
            onConfirmarEnvio={async (resultado) => {
              try {
                await ShippingOrchestrator.definirEnvioPedido(
                  pedAtivo.id,
                  resultado,
                  usuario?.id || null
                );
                await recarregarPedido();
                setModalDefinirEnvioAberto(false);
              } catch (err: any) {
                logger.error('ModalPagamentoFechamento', 'confirmar_frete_fechamento', err, { loja_id: loja?.id });
                setErroMsg(err?.message || 'Erro ao definir opção de frete.');
              }
            }}
            onSucesso={async () => {
              setModalDefinirEnvioAberto(false);
              await recarregarPedido();
            }}
          />
        )}

        <ModalCaixaFechadoAviso
          isOpen={modalCaixaFechadoAberto}
          onClose={() => setModalCaixaFechadoAberto(false)}
          onCaixaAberto={() => {
            void recarregarStatusCaixa();
          }}
          mensagemCustomizada="Caixa Fechado: Não é possível concluir recebimentos presenciais sem um caixa aberto."
        />
      </div>
    </div>
  );
};
