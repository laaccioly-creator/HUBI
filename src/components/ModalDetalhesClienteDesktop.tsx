import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  FileText,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Receipt,
  Search,
  Wallet,
  X
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { Cliente } from '../types';
import { formatarDataLocal, formatarHoraLocal } from '../utils/dateTime';
import { formatarMoeda, formatarTelefone, normalizarTelefoneComDDI } from '../utils/formatters';

interface ItemResumoPedido {
  quantidade?: number;
  nome_produto?: string;
}

interface PedidoResumoCliente {
  id: string;
  numero_pedido: number;
  status: string;
  valor_total: number;
  data_venda: string;
  itens?: ItemResumoPedido[];
  itens_pedido?: ItemResumoPedido[];
}

interface MovimentacaoSaldo {
  id: string;
  tipo: 'adicionar' | 'subtrair' | string;
  valor: number;
  saldo_anterior?: number;
  saldo_posterior?: number;
  observacao?: string | null;
  criado_em?: string;
}

export interface ModalDetalhesClienteDesktopProps {
  cliente: Cliente | null;
  onClose: () => void;
  onEditarCliente: (cliente: Cliente) => void;
  onClienteAtualizado: (cliente: Cliente) => void;
}

const obterIniciais = (nome: string): string => {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'CL';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
};

const formatarEnderecoCliente = (cliente: Cliente): string => {
  if (cliente.endereco_principal) return cliente.endereco_principal;
  const partes = [
    cliente.endereco_logradouro
      ? `${cliente.endereco_logradouro}${cliente.endereco_numero ? `, ${cliente.endereco_numero}` : ''}`
      : '',
    cliente.endereco_bairro || '',
    cliente.endereco_cidade
      ? `${cliente.endereco_cidade}${cliente.endereco_estado ? ` - ${cliente.endereco_estado}` : ''}`
      : ''
  ].filter(Boolean);
  return partes.join(' • ');
};

export const ModalDetalhesClienteDesktop: React.FC<ModalDetalhesClienteDesktopProps> = ({
  cliente,
  onClose,
  onEditarCliente,
  onClienteAtualizado
}) => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const { mostrarErro, mostrarSucesso, mostrarAviso } = useFeedbackModal();

  const [pedidosCliente, setPedidosCliente] = useState<PedidoResumoCliente[]>([]);
  const [carregandoPedidos, setCarregandoPedidos] = useState<boolean>(false);
  const [buscaPedidos, setBuscaPedidos] = useState<string>('');
  const [buscaVendas, setBuscaVendas] = useState<string>('');

  const [saldoCredito, setSaldoCredito] = useState<number>(Number(cliente?.saldo_credito || 0));

  const [modalAjusteSaldo, setModalAjusteSaldo] = useState<boolean>(false);
  const [tipoAjuste, setTipoAjuste] = useState<'adicionar' | 'subtrair'>('adicionar');
  const [valorAjusteStr, setValorAjusteStr] = useState<string>('');
  const [observacaoAjuste, setObservacaoAjuste] = useState<string>('');
  const [processandoAjuste, setProcessandoAjuste] = useState<boolean>(false);

  const [modalExtrato, setModalExtrato] = useState<boolean>(false);
  const [movimentacoes, setMovimentacoes] = useState<MovimentacaoSaldo[]>([]);
  const [carregandoExtrato, setCarregandoExtrato] = useState<boolean>(false);

  useRegisterOverlay(Boolean(cliente) && !modalAjusteSaldo && !modalExtrato, onClose, 'modal-detalhes-cliente-desktop', 'modal');
  useRegisterOverlay(modalAjusteSaldo, () => setModalAjusteSaldo(false), 'modal-ajuste-saldo-cliente-desktop', 'modal');
  useRegisterOverlay(modalExtrato, () => setModalExtrato(false), 'modal-extrato-saldo-cliente-desktop', 'modal');

  useEffect(() => {
    setSaldoCredito(Number(cliente?.saldo_credito || 0));
    setBuscaPedidos('');
    setBuscaVendas('');
    setPedidosCliente([]);
    setMovimentacoes([]);
    setModalAjusteSaldo(false);
    setModalExtrato(false);
  }, [cliente?.id, cliente?.saldo_credito]);

  useEffect(() => {
    if (!cliente?.id || !loja?.id) return;
    let ativo = true;

    const carregarPedidos = async () => {
      try {
        setCarregandoPedidos(true);
        const { data, error } = await supabase
          .from('pedidos')
          .select(`
            id,
            numero_pedido,
            status,
            valor_total,
            data_venda,
            itens:itens_pedido(quantidade, nome_produto),
            itens_pedido(quantidade, nome_produto)
          `)
          .eq('cliente_id', cliente.id)
          .eq('loja_id', loja.id)
          .order('data_venda', { ascending: false });

        if (error) throw error;
        if (ativo && data) {
          setPedidosCliente(data as unknown as PedidoResumoCliente[]);
        }
      } catch {
        if (ativo) {
          mostrarErro('Não foi possível carregar o histórico de pedidos deste cliente.');
        }
      } finally {
        if (ativo) setCarregandoPedidos(false);
      }
    };

    void carregarPedidos();
    return () => {
      ativo = false;
    };
  }, [cliente?.id, loja?.id, mostrarErro]);

  const carregarExtratoCreditos = async () => {
    if (!cliente?.id || !loja?.id) return;
    try {
      setCarregandoExtrato(true);
      const { data, error } = await supabase
        .from('movimentacoes_saldo_cliente')
        .select('*')
        .eq('cliente_id', cliente.id)
        .eq('loja_id', loja.id)
        .order('criado_em', { ascending: false });

      if (error) throw error;
      setMovimentacoes((data as MovimentacaoSaldo[]) || []);
    } catch {
      mostrarErro('Não foi possível carregar o extrato de créditos deste cliente.');
    } finally {
      setCarregandoExtrato(false);
    }
  };

  const handleConfirmarAjusteSaldo = async () => {
    if (!cliente?.id || !loja?.id) return;
    const valor = parseFloat(valorAjusteStr.replace(',', '.')) || 0;
    if (valor <= 0) {
      mostrarAviso('Informe um valor válido maior que zero.');
      return;
    }

    const saldoAnterior = saldoCredito;
    const novoSaldo =
      tipoAjuste === 'adicionar'
        ? saldoAnterior + valor
        : Math.max(0, saldoAnterior - valor);

    try {
      setProcessandoAjuste(true);

      const { error: errCli } = await supabase
        .from('clientes')
        .update({ saldo_credito: novoSaldo })
        .eq('id', cliente.id)
        .eq('loja_id', loja.id);

      if (errCli) throw errCli;

      try {
        await supabase.from('movimentacoes_saldo_cliente').insert([
          {
            loja_id: loja.id,
            cliente_id: cliente.id,
            tipo: tipoAjuste,
            valor,
            saldo_anterior: saldoAnterior,
            saldo_posterior: novoSaldo,
            observacao:
              observacaoAjuste.trim() ||
              (tipoAjuste === 'adicionar' ? 'Crédito manual' : 'Subtração manual'),
            usuario_id: usuario?.id
          }
        ]);
      } catch {
        // Segue com saldo já atualizado caso o histórico não esteja disponível
      }

      setSaldoCredito(novoSaldo);
      onClienteAtualizado({ ...cliente, saldo_credito: novoSaldo });
      setModalAjusteSaldo(false);
      setValorAjusteStr('');
      setObservacaoAjuste('');
      mostrarSucesso(`Saldo ajustado com sucesso! Novo saldo: ${formatarMoeda(novoSaldo)}`);
    } catch {
      mostrarErro('Não foi possível ajustar o saldo do cliente.');
    } finally {
      setProcessandoAjuste(false);
    }
  };

  const pedidosAtivos = useMemo(() => {
    const lista = pedidosCliente.filter(
      (p) => p.status !== 'concluido' && p.status !== 'cancelado'
    );
    const termo = buscaPedidos.toLowerCase().trim();
    if (!termo) return lista;
    return lista.filter((p) => {
      const its = p.itens || p.itens_pedido || [];
      return (
        String(p.numero_pedido).includes(termo) ||
        its.some((i) => String(i.nome_produto || '').toLowerCase().includes(termo))
      );
    });
  }, [pedidosCliente, buscaPedidos]);

  const vendasConcluidas = useMemo(() => {
    const lista = pedidosCliente.filter((p) => p.status === 'concluido');
    const termo = buscaVendas.toLowerCase().trim();
    if (!termo) return lista;
    return lista.filter((p) => {
      const its = p.itens || p.itens_pedido || [];
      return (
        String(p.numero_pedido).includes(termo) ||
        its.some((i) => String(i.nome_produto || '').toLowerCase().includes(termo))
      );
    });
  }, [pedidosCliente, buscaVendas]);

  const totalPedidosAtivos = useMemo(
    () => pedidosAtivos.reduce((acc, p) => acc + Number(p.valor_total || 0), 0),
    [pedidosAtivos]
  );

  const totalVendasConcluidas = useMemo(
    () => vendasConcluidas.reduce((acc, p) => acc + Number(p.valor_total || 0), 0),
    [vendasConcluidas]
  );

  if (!cliente) return null;

  const telefonePrincipal = cliente.whatsapp || cliente.telefone || '';
  const whatsappDdi = telefonePrincipal ? normalizarTelefoneComDDI(telefonePrincipal) : '';
  const enderecoCompleto = formatarEnderecoCliente(cliente);

  const cardCls = isDark
    ? 'bg-[#000000] border border-slate-800 text-white'
    : 'bg-white border border-slate-200 text-slate-900 shadow-xs';

  const inputCls = isDark
    ? 'bg-[#0B0F17] border border-slate-700 text-white placeholder:text-slate-500 focus:border-emerald-500'
    : 'bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-emerald-500';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${cliente.nome}`}
    >
      <div
        className={`w-full max-w-6xl max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-[#08131A] border-slate-700 text-white'
            : 'bg-slate-50 border-slate-300 text-slate-900'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`px-6 py-4 border-b flex items-center justify-between gap-4 shrink-0 ${
            isDark ? 'bg-[#05080f] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl font-black text-base flex items-center justify-center shrink-0 border ${
                isDark
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-700'
              }`}
            >
              {obterIniciais(cliente.nome)}
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-black truncate">{cliente.nome}</h2>
              <div className="flex items-center flex-wrap gap-2 mt-0.5 text-xs">
                <span
                  className={`px-2 py-0.5 rounded-full font-bold capitalize border ${
                    isDark
                      ? 'bg-slate-900 border-slate-700 text-slate-300'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  Tabela: {cliente.tabela_preco_padrao || 'Varejo'}
                </span>
                {telefonePrincipal && (
                  <span className={isDark ? 'text-slate-400 font-medium' : 'text-slate-600 font-medium'}>
                    {formatarTelefone(telefonePrincipal)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {whatsappDdi && (
              <a
                href={`https://wa.me/${whatsappDdi}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`hubi-btn-close-x p-2 rounded-xl border transition cursor-pointer ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Fechar"
              aria-label="Fechar detalhes do cliente"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Corpo em 2 colunas amplas */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Coluna Esquerda: Dados + Conta / Créditos */}
          <div className="lg:col-span-5 space-y-5">
            {/* DADOS */}
            <section className={`rounded-2xl p-5 space-y-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-black uppercase tracking-wider">Dados do Cliente</h3>
                <button
                  type="button"
                  onClick={() => onEditarCliente(cliente)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                    isDark
                      ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
              </div>

              <div className="space-y-2.5 text-sm">
                <div>
                  <span className={`text-[11px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Nome
                  </span>
                  <span className="font-bold">{cliente.nome}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <span className={`text-[11px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Celular / WhatsApp
                    </span>
                    <span className="font-semibold inline-flex items-center gap-1.5 mt-0.5 text-xs">
                      <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      {telefonePrincipal ? formatarTelefone(telefonePrincipal) : 'Não informado'}
                    </span>
                  </div>

                  {cliente.telefone2 && (
                    <div>
                      <span className={`text-[11px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Telefone 2
                      </span>
                      <span className="font-medium inline-flex items-center gap-1.5 mt-0.5 text-xs">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {formatarTelefone(cliente.telefone2)}
                      </span>
                    </div>
                  )}
                </div>

                {cliente.numero_documento && (
                  <div className="flex items-center gap-2 text-xs">
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-medium">CPF/CNPJ: {cliente.numero_documento}</span>
                  </div>
                )}

                {cliente.email && !cliente.email.endsWith('@hubi.app') && (
                  <div className="flex items-center gap-2 text-xs">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-medium truncate">{cliente.email}</span>
                  </div>
                )}

                {cliente.data_aniversario && (
                  <div className="flex items-center gap-2 text-xs">
                    <Calendar className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span className="font-medium">
                      Aniversário:{' '}
                      {new Date(cliente.data_aniversario).toLocaleDateString('pt-BR', {
                        timeZone: 'UTC'
                      })}
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                  <span className={`text-[11px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Endereço
                  </span>
                  <div className="flex items-start gap-2 text-xs font-medium">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {enderecoCompleto || 'Nenhum endereço cadastrado.'}
                    </span>
                  </div>
                </div>

                {cliente.observacoes && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <span className={`text-[11px] font-bold uppercase block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Observações
                    </span>
                    <p className={`text-xs italic leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      "{cliente.observacoes}"
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* CONTA / CRÉDITOS NA LOJA */}
            <section className={`rounded-2xl p-5 space-y-4 ${cardCls}`}>
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Conta / Créditos na Loja</span>
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    isDark
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  }`}
                >
                  Adiantamentos
                </span>
              </div>

              <div className="text-center py-2">
                <span className={`text-[11px] font-bold uppercase tracking-wider block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Saldo Disponível
                </span>
                <div className="text-3xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap mt-0.5">
                  {formatarMoeda(saldoCredito)}
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setTipoAjuste('adicionar');
                    setValorAjusteStr('');
                    setObservacaoAjuste('');
                    setModalAjusteSaldo(true);
                  }}
                  className="w-full h-10 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold transition cursor-pointer shadow-xs"
                >
                  Adicionar créditos
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTipoAjuste('subtrair');
                      setValorAjusteStr('');
                      setObservacaoAjuste('');
                      setModalAjusteSaldo(true);
                    }}
                    className={`h-9 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      isDark
                        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                    }`}
                  >
                    Ajuste de saldo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void carregarExtratoCreditos();
                      setModalExtrato(true);
                    }}
                    className={`h-9 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      isDark
                        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Extrato da conta</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Coluna Direita: Pedidos Ativos + Vendas (Histórico) */}
          <div className="lg:col-span-7 space-y-5">
            {/* PEDIDOS ATIVOS */}
            <section className={`rounded-2xl overflow-hidden flex flex-col ${cardCls}`}>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0">
                  <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Pedidos Ativos ({pedidosAtivos.length})</span>
                </h3>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={buscaPedidos}
                    onChange={(e) => setBuscaPedidos(e.target.value)}
                    placeholder="Buscar por item ou código"
                    className={`w-full h-8 rounded-lg pl-8 pr-3 text-xs outline-none transition ${inputCls}`}
                  />
                </div>
              </div>

              <div className="p-4 space-y-2.5 max-h-64 overflow-y-auto">
                {carregandoPedidos ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                    <span>Carregando pedidos...</span>
                  </div>
                ) : pedidosAtivos.length === 0 ? (
                  <p className={`py-8 text-center text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Nenhum pedido em andamento para este cliente.
                  </p>
                ) : (
                  pedidosAtivos.map((pedido) => {
                    const its = pedido.itens || pedido.itens_pedido || [];
                    return (
                      <div
                        key={pedido.id}
                        className={`p-3 rounded-xl border space-y-1 ${
                          isDark
                            ? 'bg-[#0B0F17] border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-black">#{pedido.numero_pedido}</span>
                            <span className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                              {pedido.status}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap tabular-nums">
                            <span className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              {formatarDataLocal(pedido.data_venda)} • {formatarHoraLocal(pedido.data_venda, { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            <span className="font-black text-slate-900 dark:text-white">
                              {formatarMoeda(Number(pedido.valor_total || 0))}
                            </span>
                          </div>
                        </div>
                        <p className={`text-xs truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                          {its.length} {its.length === 1 ? 'item' : 'itens'}:{' '}
                          {its.map((i) => `${i.quantidade}x ${i.nome_produto}`).join(', ')}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <div
                className={`px-4 py-2.5 border-t text-xs flex items-center justify-between gap-2 ${
                  isDark
                    ? 'bg-[#05080f] border-slate-800 text-slate-300'
                    : 'bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <span className="font-bold">Total em pedidos ativos:</span>
                <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                  {formatarMoeda(totalPedidosAtivos)} em {pedidosAtivos.length} pedido(s)
                </span>
              </div>
            </section>

            {/* VENDAS (HISTÓRICO) */}
            <section className={`rounded-2xl overflow-hidden flex flex-col ${cardCls}`}>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0">
                  <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Vendas / Histórico ({vendasConcluidas.length})</span>
                </h3>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={buscaVendas}
                    onChange={(e) => setBuscaVendas(e.target.value)}
                    placeholder="Buscar por item ou código"
                    className={`w-full h-8 rounded-lg pl-8 pr-3 text-xs outline-none transition ${inputCls}`}
                  />
                </div>
              </div>

              <div className="p-4 space-y-2.5 max-h-72 overflow-y-auto">
                {carregandoPedidos ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500 font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                    <span>Carregando vendas...</span>
                  </div>
                ) : vendasConcluidas.length === 0 ? (
                  <p className={`py-8 text-center text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Sem vendas concluídas para este cliente.
                  </p>
                ) : (
                  vendasConcluidas.map((pedido) => {
                    const its = pedido.itens || pedido.itens_pedido || [];
                    return (
                      <div
                        key={pedido.id}
                        className={`p-3 rounded-xl border space-y-1 ${
                          isDark
                            ? 'bg-[#0B0F17] border-slate-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                            {formatarMoeda(Number(pedido.valor_total || 0))}
                          </span>
                          <span className={`text-[11px] font-bold whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            #{pedido.numero_pedido} • {formatarDataLocal(pedido.data_venda)}
                          </span>
                        </div>
                        <p className={`text-xs truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                          {its.map((i) => `${i.quantidade}x ${i.nome_produto}`).join(', ')}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <div
                className={`px-4 py-2.5 border-t text-xs flex items-center justify-between gap-2 ${
                  isDark
                    ? 'bg-[#05080f] border-slate-800 text-slate-300'
                    : 'bg-slate-100 border-slate-200 text-slate-800'
                }`}
              >
                <span className="font-bold">Total em vendas concluídas:</span>
                <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                  {formatarMoeda(totalVendasConcluidas)} em {vendasConcluidas.length} venda(s)
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Submodal: Ajuste / Adição de Saldo */}
      {modalAjusteSaldo && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`w-full max-w-sm rounded-3xl border p-5 space-y-4 shadow-2xl ${
              isDark
                ? 'bg-[#08131A] border-slate-600 text-white'
                : 'bg-white border-slate-300 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-2.5 border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-black">
                {tipoAjuste === 'adicionar' ? 'Adicionar Créditos' : 'Ajuste de Saldo'}
              </h3>
              <button
                type="button"
                onClick={() => setModalAjusteSaldo(false)}
                className={`p-1.5 rounded-xl border cursor-pointer ${
                  isDark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipoAjuste('adicionar')}
                className={`h-9 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  tipoAjuste === 'adicionar'
                    ? 'bg-emerald-300 text-black border-emerald-400'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                + Adicionar
              </button>
              <button
                type="button"
                onClick={() => setTipoAjuste('subtrair')}
                className={`h-9 rounded-xl border text-xs font-bold cursor-pointer transition ${
                  tipoAjuste === 'subtrair'
                    ? 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                − Subtrair
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold uppercase block mb-1 text-slate-600 dark:text-slate-400">
                  Valor (R$)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={valorAjusteStr}
                  onChange={(e) => setValorAjusteStr(e.target.value)}
                  placeholder="0,00"
                  className={`w-full h-10 rounded-xl px-3 text-sm font-bold outline-none ${inputCls}`}
                />
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase block mb-1 text-slate-600 dark:text-slate-400">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={observacaoAjuste}
                  onChange={(e) => setObservacaoAjuste(e.target.value)}
                  placeholder={tipoAjuste === 'adicionar' ? 'Ex.: Adiantamento em Pix' : 'Ex.: Correção de lançamento'}
                  className={`w-full h-10 rounded-xl px-3 text-xs outline-none ${inputCls}`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalAjusteSaldo(false)}
                className={`h-9 px-4 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={processandoAjuste}
                onClick={() => void handleConfirmarAjusteSaldo()}
                className="h-9 px-4 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {processandoAjuste && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirmar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submodal: Extrato de Créditos */}
      {modalExtrato && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md max-h-[80vh] rounded-3xl border p-5 flex flex-col space-y-3 shadow-2xl ${
              isDark
                ? 'bg-[#08131A] border-slate-600 text-white'
                : 'bg-white border-slate-300 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-2.5 border-slate-200 dark:border-slate-800 shrink-0">
              <h3 className="text-sm font-black">Extrato de Créditos</h3>
              <button
                type="button"
                onClick={() => setModalExtrato(false)}
                className={`p-1.5 rounded-xl border cursor-pointer ${
                  isDark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {carregandoExtrato ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                  <span>Carregando histórico...</span>
                </div>
              ) : movimentacoes.length === 0 ? (
                <p className="py-8 text-center text-xs font-semibold text-slate-500">
                  Nenhuma movimentação de crédito registrada.
                </p>
              ) : (
                movimentacoes.map((m) => (
                  <div key={m.id} className="py-2.5 first:pt-0 space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-black tabular-nums whitespace-nowrap ${
                          m.tipo === 'adicionar'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {m.tipo === 'adicionar' ? '+' : '-'} {formatarMoeda(Number(m.valor || 0))}
                      </span>
                      <span className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {m.criado_em ? formatarDataLocal(m.criado_em) : ''}
                      </span>
                    </div>
                    {m.observacao && (
                      <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {m.observacao}
                      </p>
                    )}
                    <span className={`text-[10px] block tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Saldo após: {formatarMoeda(Number(m.saldo_posterior || 0))}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
