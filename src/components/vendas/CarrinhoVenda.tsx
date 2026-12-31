// HUBI - Carrinho de Venda (PDV Desktop / Mobile) v1.1
import React, { useState, useMemo, useEffect } from 'react';
import { Store, Truck, FileText, ArrowRight } from 'lucide-react';
import { Cliente, Pedido, StatusPedido } from '../../types';
import { CartItem } from '../../contexts/CartContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { ModalDefinirEnvio } from '../pedidos/ModalDefinirEnvio';
import { ShippingSelectionResult } from '../../types/shipping';
import { supabase } from '../../lib/supabase';
import { ShippingOrchestrator } from '../../services/shippingOrchestrator';
import { formatarMoeda } from '../../utils/formatters';

export interface DadosSalvarPedido {
  cliente_id: string | null;
  itens: CartItem[];
  subtotal: number;
  valor_frete: number;
  valor_total: number;
  status: StatusPedido;
  status_pagamento: 'pago' | 'aguardando_pagamento';
  forma_entrega_id?: string | null;
  selecao_envio?: ShippingSelectionResult | null;
  pedido_id?: string;
}

export interface CarrinhoVendaProps {
  itens: CartItem[];
  cliente?: Cliente | null;
  clienteSelecionado?: Cliente | null;
  loja?: any;
  usuario?: any;
  onFinalizarVenda: (dadosPedido: DadosSalvarPedido) => Promise<void>;
  onSalvarPedido?: (dadosPedido: DadosSalvarPedido) => Promise<void>;
  onLimparCarrinho?: () => void;
}

export const CarrinhoVenda: React.FC<CarrinhoVendaProps> = ({
  itens,
  cliente,
  clienteSelecionado,
  loja: lojaProp,
  usuario: usuarioProp,
  onFinalizarVenda,
  onSalvarPedido,
  onLimparCarrinho
}) => {
  const { loja: lojaAuth, usuario: usuarioAuth } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const loja = lojaProp || lojaAuth;
  const usuario = usuarioProp || usuarioAuth;
  const clienteAtivo = clienteSelecionado !== undefined ? clienteSelecionado : (cliente || null);

  const [tipoEntrega, setTipoEntrega] = useState<'retirada' | 'envio'>('retirada');
  const [salvando, setSalvando] = useState<boolean>(false);
  const [modalEnvioAberto, setModalEnvioAberto] = useState<boolean>(false);
  const [freteConfirmado, setFreteConfirmado] = useState<boolean>(false);
  const [valorFrete, setValorFrete] = useState<number>(0);
  const [selecaoEnvio, setSelecaoEnvio] = useState<ShippingSelectionResult | null>(null);

  const subtotal = itens.reduce((acc, item) => acc + (item.precoUnitario || 0) * item.quantidade, 0);
  const ehEnvio = tipoEntrega === 'envio';
  const temCliente = Boolean(clienteAtivo && clienteAtivo.id);

  // Resetar frete ao esvaziar carrinho ou alterar cliente
  useEffect(() => {
    if (itens.length === 0) {
      setFreteConfirmado(false);
      setValorFrete(0);
      setSelecaoEnvio(null);
    }
  }, [itens.length]);

  useEffect(() => {
    setFreteConfirmado(false);
    setValorFrete(0);
    setSelecaoEnvio(null);
  }, [clienteAtivo?.id]);

  const valorFreteEfetivo = ehEnvio && freteConfirmado ? valorFrete : 0;
  const valorTotal = subtotal + valorFreteEfetivo;

  const pedidoParaEnvio: Pedido = useMemo(() => {
    return {
      id: 'carrinho_temp',
      numero_pedido: 'PDV',
      loja_id: loja?.id || '',
      cliente_id: clienteAtivo?.id || null,
      cliente: clienteAtivo || undefined,
      subtotal,
      valor_total: valorTotal,
      valor_frete: valorFrete,
      status: 'pendente',
      status_pagamento: 'aguardando_pagamento',
      itens: itens.map((item, idx) => ({
        id: `item_${idx}`,
        pedido_id: 'carrinho_temp',
        produto_id: item.produto.id,
        produto: item.produto,
        quantidade: item.quantidade,
        preco_unitario: item.precoUnitario || 0,
        preco_venda_unitario: item.precoUnitario || 0,
        valor_total: (item.precoUnitario || 0) * item.quantidade,
        nome_produto: item.produto.nome
      })) as any
    } as unknown as Pedido;
  }, [itens, clienteAtivo, loja?.id, subtotal, valorTotal, valorFrete]);

  const handleSalvarPedido = async () => {
    if (itens.length === 0 || salvando) return;
    try {
      setSalvando(true);
      const dataIso = new Date().toISOString();
      const ehEnvioComOpcao = ehEnvio && Boolean(selecaoEnvio);

      const statusFinal: StatusPedido = ehEnvioComOpcao ? 'aguardando_envio' : 'pendente';
      const valorFreteFinal = ehEnvioComOpcao ? Number(selecaoEnvio?.valor_frete || valorFrete || 0) : 0;
      const formaEntregaIdFinal = ehEnvioComOpcao ? (selecaoEnvio?.pedido_entrega?.forma_entrega_id || null) : null;
      const valorTotalFinal = subtotal + valorFreteFinal;

      let pedidoIdCriado: string | null = null;

      if (loja?.id) {
        // Gravação direta no Supabase com integridade relacional
        const dadosBasePedido = {
          loja_id: loja.id,
          cliente_id: clienteAtivo?.id || null,
          origem: 'pdv_desktop' as const,
          status: statusFinal,
          status_pagamento: 'aguardando_pagamento' as const,
          subtotal,
          subtotal_produtos: Number(
            itens
              .filter((it) => (it.produto?.tipo_item || 'produto') !== 'servico')
              .reduce((acc, it) => acc + Number(it.precoUnitario || 0) * Number(it.quantidade || 0), 0)
              .toFixed(2)
          ),
          valor_desconto: 0,
          valor_frete: valorFreteFinal,
          forma_entrega_id: formaEntregaIdFinal,
          valor_total: valorTotalFinal,
          valor_pago: 0,
          saldo_devedor: valorTotalFinal,
          atualizado_por: usuario?.id || null,
          data_venda: dataIso,
          criado_em: dataIso,
          atualizado_em: dataIso
        };

        const { data: pedidoCriado, error: erroPedido } = await supabase
          .from('pedidos')
          .insert([dadosBasePedido])
          .select()
          .single();

        if (erroPedido || !pedidoCriado) throw erroPedido;
        pedidoIdCriado = pedidoCriado.id;

        const itensFormatados = itens.map(item => ({
          loja_id: loja.id,
          pedido_id: pedidoCriado.id,
          produto_id: item.produto.id,
          variacao_id: item.variacao?.id || null,
          nome_produto: item.produto.nome,
          preco_venda_unitario: item.precoUnitario,
          preco_custo_unitario: item.produto.preco_custo || 0,
          quantidade: item.quantidade,
          subtotal: (item.precoUnitario || 0) * item.quantidade
        }));

        await supabase.from('itens_pedido').insert(itensFormatados);

        // Se houver opção de envio selecionada, persistir em public.pedido_entregas
        if (ehEnvioComOpcao && selecaoEnvio) {
          const entregaPayload = selecaoEnvio.pedido_entrega ? {
            ...selecaoEnvio.pedido_entrega,
            pedido_id: pedidoCriado.id,
            valor_frete: valorFreteFinal
          } : {
            pedido_id: pedidoCriado.id,
            tipo_atendimento: 'entrega' as const,
            valor_frete: valorFreteFinal,
            provedor: (selecaoEnvio.opcao_frete?.provedor || 'frete_proprio') as any,
            transportadora_nome: selecaoEnvio.opcao_frete?.transportadora_nome || 'Envio',
            status_envio: 'pendente' as const
          };

          await ShippingOrchestrator.salvarPedidoEntrega(pedidoCriado.id, entregaPayload);
        }
      }

      const payload: DadosSalvarPedido = {
        cliente_id: clienteAtivo?.id || null,
        itens,
        subtotal,
        valor_frete: valorFreteFinal,
        valor_total: valorTotalFinal,
        status: statusFinal,
        status_pagamento: 'aguardando_pagamento',
        forma_entrega_id: formaEntregaIdFinal,
        selecao_envio: selecaoEnvio,
        pedido_id: pedidoIdCriado || undefined
      };

      if (onSalvarPedido) {
        await onSalvarPedido(payload);
      } else if (!loja?.id) {
        await onFinalizarVenda(payload);
      }

      onLimparCarrinho?.();
      setFreteConfirmado(false);
      setValorFrete(0);
      setSelecaoEnvio(null);
    } catch (err) {
      console.error('Erro ao salvar pedido no carrinho:', err);
    } finally {
      setSalvando(false);
    }
  };

  const handleFinalizarVenda = async () => {
    if (itens.length === 0 || salvando) return;
    if (ehEnvio && !freteConfirmado) return;

    try {
      setSalvando(true);
      await onFinalizarVenda({
        cliente_id: clienteAtivo?.id || null,
        itens,
        subtotal,
        valor_frete: valorFreteEfetivo,
        valor_total: valorTotal,
        status: ehEnvio ? 'aguardando_envio' : 'concluido',
        status_pagamento: 'pago',
        forma_entrega_id: selecaoEnvio?.pedido_entrega?.forma_entrega_id || null,
        selecao_envio: selecaoEnvio
      });
      onLimparCarrinho?.();
      setFreteConfirmado(false);
      setValorFrete(0);
      setSelecaoEnvio(null);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className={`flex flex-col gap-3 p-4 rounded-xl border ${
      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-[#E2E8F0] shadow-sm'
    }`}>
      <div className={`flex items-center justify-between pb-2 border-b ${
        isDark ? 'border-slate-800' : 'border-[#E2E8F0]'
      }`}>
        <span className={`text-xs font-semibold ${isDark ? 'text-slate-400' : 'text-[#475569]'}`}>Forma de Entrega:</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTipoEntrega('retirada')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
              tipoEntrega === 'retirada'
                ? 'bg-emerald-600 text-white shadow-sm'
                : isDark
                ? 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                : 'bg-[#F1F5F9] text-[#334155] hover:text-[#0F172A] border border-[#E2E8F0]'
            }`}
          >
            <Store className="w-3 h-3" />
            Retirada
          </button>
          <button
            type="button"
            onClick={() => setTipoEntrega('envio')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
              tipoEntrega === 'envio'
                ? 'bg-emerald-600 text-white shadow-sm'
                : isDark
                ? 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                : 'bg-[#F1F5F9] text-[#334155] hover:text-[#0F172A] border border-[#E2E8F0]'
            }`}
          >
            <Truck className="w-3 h-3" />
            Envio
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5 pt-1">
        <div className={`flex items-center justify-between text-xs ${isDark ? 'text-slate-400' : 'text-[#475569]'}`}>
          <span>Subtotal:</span>
          <span className={`font-semibold ${isDark ? 'text-slate-200' : 'text-[#0F172A]'}`}>
            {formatarMoeda(subtotal)}
          </span>
        </div>

        {ehEnvio && freteConfirmado && (
          <div className={`flex items-center justify-between text-xs ${isDark ? 'text-slate-400' : 'text-[#475569]'}`}>
            <span>Frete ({selecaoEnvio?.pedido_entrega?.transportadora_nome || selecaoEnvio?.opcao_frete?.transportadora_nome || 'Envio'}):</span>
            <span className="font-semibold text-emerald-600">
              {valorFrete > 0 ? formatarMoeda(valorFrete) : 'Grátis'}
            </span>
          </div>
        )}

        <div className={`flex items-center justify-between pt-1 border-t text-sm font-bold ${
          isDark ? 'border-slate-800 text-white' : 'border-[#E2E8F0] text-[#0F172A]'
        }`}>
          <span>Total:</span>
          <span className="text-base font-black text-emerald-600">
            {formatarMoeda(valorTotal)}
          </span>
        </div>
      </div>

      <div className="flex flex-row items-center gap-2 pt-1">

        {/* Botão Salvar */}
        <button
          type="button"
          disabled={itens.length === 0 || salvando}
          onClick={handleSalvarPedido}
          className="hubi-btn-neutral flex-1 py-2 px-2.5 min-h-[44px] rounded-xl font-bold text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 shadow flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed text-center"
          title="Salvar pedido como orçamento/pendente"
        >
          <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Salvar</span>
        </button>

        {/* Botão Opções de Envio (visível exclusivamente quando tipoEntrega === 'envio') */}
        {ehEnvio && (
          <button
            type="button"
            disabled={!temCliente || salvando || itens.length === 0}
            onClick={() => setModalEnvioAberto(true)}
            className={`hubi-btn-neutral flex-1 py-2 px-2 min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition text-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              freteConfirmado
                ? 'bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60 shadow-sm'
                : 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 shadow'
            }`}
            title={
              !temCliente
                ? 'Selecione um cliente para cotar o frete'
                : freteConfirmado
                ? 'Frete definido! Clique para alterar opções'
                : 'Definir opções de envio'
            }
          >
            <Truck className={`w-3.5 h-3.5 shrink-0 ${freteConfirmado ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span className="leading-tight">
              Opções<br />de Envio
            </span>
          </button>
        )}

        {/* Botão Finalizar Venda */}
        <button
          type="button"
          disabled={
            itens.length === 0 ||
            salvando ||
            (ehEnvio && !freteConfirmado)
          }
          onClick={handleFinalizarVenda}
          className={`flex-1 py-2 px-2 min-h-[44px] rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition text-center ${
            ehEnvio && !freteConfirmado
              ? 'hubi-btn-neutral bg-slate-800 border border-slate-700 text-slate-500 opacity-50 cursor-not-allowed'
              : 'hubi-btn-cta bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white shadow-lg shadow-emerald-500/25 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
          }`}
          title={
            ehEnvio && !freteConfirmado
              ? 'Defina as opções de frete antes de finalizar a venda'
              : 'Abrir tela de pagamento e concluir venda'
          }
        >
          <span className="leading-tight">
            Finalizar<br />Venda
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>

      {/* Modal de Definição de Envio */}
      {modalEnvioAberto && (
        <ModalDefinirEnvio
          isOpen={modalEnvioAberto}
          pedido={pedidoParaEnvio}
          loja={loja}
          usuario={usuario}
          onClose={() => setModalEnvioAberto(false)}
          onSucesso={() => {}}
          onConfirmarEnvio={(resultado: ShippingSelectionResult) => {
            setFreteConfirmado(true);
            setValorFrete(Number(resultado.valor_frete || 0));
            setSelecaoEnvio(resultado);
            setModalEnvioAberto(false);
          }}
        />
      )}
    </div>
  );
};
