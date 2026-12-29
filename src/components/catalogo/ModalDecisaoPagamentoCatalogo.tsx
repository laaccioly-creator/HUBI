import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Check,
  CreditCard,
  Loader2,
  ShieldCheck,
  Store,
  Truck,
  X
} from 'lucide-react';
import { formatarMoeda } from '../../utils/formatters';

export type FormaPagamentoEntregaCatalogo = 'cartao_credito' | 'cartao_debito' | 'dinheiro';

export interface DadosPagamentoEntregaCatalogo {
  formaPagamento: FormaPagamentoEntregaCatalogo;
  precisaTroco: boolean;
  trocoPara: number | null;
}

export interface ModalDecisaoPagamentoCatalogoProps {
  isOpen: boolean;
  valorTotal: number;
  quantidadeItens: number;
  resumoModalidade: string;
  ehEntregaExclusivaTransportadoraOuCorreios?: boolean;
  ehEntregaAppTerceiro?: boolean;
  permitirAcertarNaLoja: boolean;
  permitirPagarNaEntrega?: boolean;
  mercadoPagoDisponivel: boolean;
  carregandoAcao: 'pagar_agora' | 'acertar_na_loja' | 'pagar_na_entrega' | null;
  erroMensagem?: string | null;
  onPagarAgora: () => void;
  onAcertarNaLoja: () => void;
  onPagarNaEntrega?: (dados: DadosPagamentoEntregaCatalogo) => void;
  onCancelar: () => void;
}

const parseValorMoedaInput = (valor: string): number | null => {
  const limpo = valor.replace(/[^\d.,]/g, '').trim();
  if (!limpo) return null;
  const normalizado =
    limpo.includes(',') && limpo.includes('.')
      ? limpo.replace(/\./g, '').replace(',', '.')
      : limpo.replace(',', '.');
  const num = parseFloat(normalizado);
  return Number.isFinite(num) && num > 0 ? Number(num.toFixed(2)) : null;
};

/**
 * Modal simples de decisão de pagamento do Catálogo Online (padronizado para desktop e mobile).
 * Não cria o pedido nem limpa o carrinho até o cliente confirmar a forma de pagamento.
 */
export const ModalDecisaoPagamentoCatalogo: React.FC<ModalDecisaoPagamentoCatalogoProps> = ({
  isOpen,
  valorTotal,
  quantidadeItens,
  resumoModalidade,
  ehEntregaExclusivaTransportadoraOuCorreios = false,
  ehEntregaAppTerceiro = false,
  permitirAcertarNaLoja,
  permitirPagarNaEntrega = false,
  mercadoPagoDisponivel,
  carregandoAcao,
  erroMensagem,
  onPagarAgora,
  onAcertarNaLoja,
  onPagarNaEntrega,
  onCancelar
}) => {
  const carregando = carregandoAcao !== null;
  const [etapaEntrega, setEtapaEntrega] = useState<boolean>(false);
  const [formaEntregaEscolhida, setFormaEntregaEscolhida] =
    useState<FormaPagamentoEntregaCatalogo | null>(null);
  const [precisaTroco, setPrecisaTroco] = useState<boolean>(false);
  const [trocoParaTexto, setTrocoParaTexto] = useState<string>('');
  const [erroLocalEntrega, setErroLocalEntrega] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setEtapaEntrega(false);
      setFormaEntregaEscolhida(null);
      setPrecisaTroco(false);
      setTrocoParaTexto('');
      setErroLocalEntrega(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !carregando) {
        if (etapaEntrega) {
          setEtapaEntrega(false);
          setErroLocalEntrega(null);
        } else {
          onCancelar();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, carregando, etapaEntrega, onCancelar]);

  const handleConfirmarPagamentoEntrega = () => {
    if (!formaEntregaEscolhida) {
      setErroLocalEntrega('Selecione a forma de pagamento que você usará na entrega.');
      return;
    }

    let trocoNumero: number | null = null;
    if (formaEntregaEscolhida === 'dinheiro' && precisaTroco) {
      trocoNumero = parseValorMoedaInput(trocoParaTexto);
      if (trocoNumero === null) {
        setErroLocalEntrega('Informe para qual valor você precisa de troco.');
        return;
      }
      if (trocoNumero < Number(valorTotal.toFixed(2))) {
        setErroLocalEntrega(
          `O valor para troco deve ser igual ou maior que ${formatarMoeda(valorTotal)}.`
        );
        return;
      }
    }

    setErroLocalEntrega(null);
    onPagarNaEntrega?.({
      formaPagamento: formaEntregaEscolhida,
      precisaTroco: formaEntregaEscolhida === 'dinheiro' && precisaTroco,
      trocoPara: formaEntregaEscolhida === 'dinheiro' && precisaTroco ? trocoNumero : null
    });
  };

  if (!isOpen || typeof document === 'undefined') return null;

  const exibirErro = erroLocalEntrega || erroMensagem;
  const semOpcaoPresencial = !permitirAcertarNaLoja && !permitirPagarNaEntrega;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-decisao-pagamento-catalogo"
      onClick={() => {
        if (!carregando) onCancelar();
      }}
    >
      <div
        className="relative w-full max-w-md bg-white border border-gray-200 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-gray-900 animate-in zoom-in-95 duration-150 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
              {etapaEntrega ? <Truck className="w-5 h-5" /> : <CreditCard className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3
                id="titulo-decisao-pagamento-catalogo"
                className="text-base sm:text-lg font-bold text-gray-900 leading-tight"
              >
                {etapaEntrega ? 'Como vai pagar na entrega?' : 'Como deseja pagar?'}
              </h3>
              <p className="text-xs text-gray-600 mt-0.5 truncate">{resumoModalidade}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={carregando}
            onClick={onCancelar}
            aria-label="Fechar modal de pagamento"
            className="hubi-btn-close-x p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-900 border border-gray-200 transition cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Resumo do Pedido */}
        <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-600 block">
              Total do Pedido
            </span>
            <span className="text-xs text-gray-600">
              {quantidadeItens} {quantidadeItens === 1 ? 'item no carrinho' : 'itens no carrinho'}
            </span>
          </div>
          <span className="text-xl sm:text-2xl font-bold text-emerald-600 tabular-nums">
            {formatarMoeda(valorTotal)}
          </span>
        </div>

        {/* Alerta de erro amigável */}
        {exibirErro && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5 text-left">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{exibirErro}</span>
          </div>
        )}

        {etapaEntrega ? (
          <div className="space-y-3">
            <div className="space-y-2">
              {[
                { id: 'cartao_credito' as const, label: 'Cartão de Crédito', icon: CreditCard },
                { id: 'cartao_debito' as const, label: 'Cartão de Débito', icon: CreditCard },
                { id: 'dinheiro' as const, label: 'Dinheiro', icon: Banknote }
              ].map((opcao) => {
                const selecionado = formaEntregaEscolhida === opcao.id;
                const Icone = opcao.icon;
                return (
                  <button
                    key={opcao.id}
                    type="button"
                    disabled={carregando}
                    onClick={() => {
                      setFormaEntregaEscolhida(opcao.id);
                      setErroLocalEntrega(null);
                      if (opcao.id !== 'dinheiro') {
                        setPrecisaTroco(false);
                        setTrocoParaTexto('');
                      }
                    }}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition cursor-pointer disabled:opacity-50 ${
                      selecionado
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-xs'
                        : 'bg-white border-gray-200 hover:border-emerald-300 text-gray-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selecionado
                            ? 'bg-emerald-600 text-white'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        <Icone className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-semibold">{opcao.label}</span>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                        selecionado
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-gray-300 bg-white'
                      }`}
                    >
                      {selecionado && <Check className="w-3 h-3" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {formaEntregaEscolhida === 'dinheiro' && (
              <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200 space-y-2.5">
                <span className="text-xs font-semibold text-gray-800 block">
                  Precisa de troco?
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={carregando}
                    onClick={() => {
                      setPrecisaTroco(false);
                      setTrocoParaTexto('');
                      setErroLocalEntrega(null);
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      !precisaTroco
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    Não preciso
                  </button>
                  <button
                    type="button"
                    disabled={carregando}
                    onClick={() => {
                      setPrecisaTroco(true);
                      setErroLocalEntrega(null);
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      precisaTroco
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    Sim, preciso
                  </button>
                </div>

                {precisaTroco && (
                  <div className="space-y-1 pt-1">
                    <label
                      htmlFor="input-troco-entrega-catalogo"
                      className="text-[11px] font-medium text-gray-700 block"
                    >
                      Troco para quanto?
                    </label>
                    <input
                      id="input-troco-entrega-catalogo"
                      type="text"
                      inputMode="decimal"
                      placeholder="Ex: 50,00 ou 100,00"
                      value={trocoParaTexto}
                      onChange={(e) => {
                        setTrocoParaTexto(e.target.value);
                        setErroLocalEntrega(null);
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-gray-300 bg-white text-sm text-gray-900 focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={carregando || !formaEntregaEscolhida}
              onClick={handleConfirmarPagamentoEntrega}
              className="hubi-btn-cta w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
            >
              {carregandoAcao === 'pagar_na_entrega' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Registrando pedido...</span>
                </>
              ) : (
                <span>Confirmar pedido (Pagar na entrega)</span>
              )}
            </button>

            <div className="pt-1 border-t border-gray-200">
              <button
                type="button"
                disabled={carregando}
                onClick={() => {
                  setEtapaEntrega(false);
                  setErroLocalEntrega(null);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-200 font-medium text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Voltar</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Aviso específico quando não há pagamento presencial / na entrega */}
            {semOpcaoPresencial && (
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-gray-700 text-xs flex items-start gap-2.5 text-left">
                <Truck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {ehEntregaExclusivaTransportadoraOuCorreios
                    ? 'Para envios via Transportadora ou Correios, o pagamento é realizado online antes do despacho.'
                    : ehEntregaAppTerceiro
                    ? 'Para entregas via aplicativo (ex.: Uber Direct), o pagamento é realizado online antes do despacho.'
                    : 'Esta loja aceita apenas pagamento online para pedidos com entrega.'}
                </span>
              </div>
            )}

            {/* Opções de decisão */}
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={carregando || !mercadoPagoDisponivel}
                onClick={onPagarAgora}
                className={`w-full p-4 rounded-2xl text-left flex items-center justify-between gap-3 transition active:scale-[0.99] ${
                  mercadoPagoDisponivel
                    ? 'hubi-btn-cta bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer disabled:opacity-60'
                    : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      mercadoPagoDisponivel ? 'bg-white/20' : 'bg-gray-300/60'
                    }`}
                  >
                    {carregandoAcao === 'pagar_agora' ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="block text-sm sm:text-base font-bold leading-tight">
                      {carregandoAcao === 'pagar_agora' ? 'Redirecionando...' : 'Pagar agora'}
                    </span>
                    <span
                      className={`block text-[11px] sm:text-xs mt-0.5 ${
                        mercadoPagoDisponivel ? 'text-emerald-50' : 'text-gray-500'
                      }`}
                    >
                      Pagamento online seguro via Mercado Pago
                    </span>
                  </div>
                </div>
              </button>

              {!mercadoPagoDisponivel && (
                <p className="text-[11px] text-amber-700 px-1 text-left leading-relaxed">
                  O pagamento online ainda não foi ativado por esta loja.
                  {permitirPagarNaEntrega
                    ? ' Utilize a opção "Pagar na entrega" abaixo.'
                    : permitirAcertarNaLoja
                    ? ' Utilize a opção "Acertar na loja" abaixo.'
                    : ''}
                </p>
              )}

              {permitirPagarNaEntrega && (
                <button
                  type="button"
                  disabled={carregando}
                  onClick={() => {
                    setErroLocalEntrega(null);
                    setEtapaEntrega(true);
                  }}
                  className="w-full p-4 rounded-2xl bg-white hover:bg-gray-50 border border-gray-200 hover:border-emerald-300 text-left flex items-center justify-between gap-3 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-sm sm:text-base font-semibold text-gray-900 leading-tight">
                        Pagar na entrega
                      </span>
                      <span className="block text-[11px] sm:text-xs text-gray-600 mt-0.5">
                        Registrar pedido e pagar ao receber
                      </span>
                    </div>
                  </div>
                </button>
              )}

              {permitirAcertarNaLoja && (
                <button
                  type="button"
                  disabled={carregando}
                  onClick={onAcertarNaLoja}
                  className="w-full p-4 rounded-2xl bg-white hover:bg-gray-50 border border-gray-200 hover:border-emerald-300 text-left flex items-center justify-between gap-3 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      {carregandoAcao === 'acertar_na_loja' ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Store className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="block text-sm sm:text-base font-semibold text-gray-900 leading-tight">
                        {carregandoAcao === 'acertar_na_loja'
                          ? 'Registrando pedido...'
                          : 'Acertar na loja'}
                      </span>
                      <span className="block text-[11px] sm:text-xs text-gray-600 mt-0.5">
                        Registrar pedido agora e pagar diretamente com a loja
                      </span>
                    </div>
                  </div>
                </button>
              )}
            </div>

            {/* Cancelar mantendo carrinho intacto */}
            <div className="pt-2 border-t border-gray-200">
              <button
                type="button"
                disabled={carregando}
                onClick={onCancelar}
                className="w-full py-3 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-200 font-medium text-xs sm:text-sm transition cursor-pointer disabled:opacity-40"
              >
                Cancelar
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
