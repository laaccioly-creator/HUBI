import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CreditCard, Loader2, ShieldCheck, Store, Truck, X } from 'lucide-react';
import { formatarMoeda } from '../../utils/formatters';

export interface ModalDecisaoPagamentoCatalogoProps {
  isOpen: boolean;
  valorTotal: number;
  quantidadeItens: number;
  resumoModalidade: string;
  permitirAcertarNaLoja: boolean;
  mercadoPagoDisponivel: boolean;
  carregandoAcao: 'pagar_agora' | 'acertar_na_loja' | null;
  erroMensagem?: string | null;
  onPagarAgora: () => void;
  onAcertarNaLoja: () => void;
  onCancelar: () => void;
}

/**
 * Modal simples de decisão de pagamento do Catálogo Online (padronizado para desktop e mobile).
 * Não cria o pedido nem limpa o carrinho até o cliente escolher "Pagar agora" ou "Acertar na loja".
 */
export const ModalDecisaoPagamentoCatalogo: React.FC<ModalDecisaoPagamentoCatalogoProps> = ({
  isOpen,
  valorTotal,
  quantidadeItens,
  resumoModalidade,
  permitirAcertarNaLoja,
  mercadoPagoDisponivel,
  carregandoAcao,
  erroMensagem,
  onPagarAgora,
  onAcertarNaLoja,
  onCancelar
}) => {
  const carregando = carregandoAcao !== null;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !carregando) {
        onCancelar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, carregando, onCancelar]);

  if (!isOpen || typeof document === 'undefined') return null;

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
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="titulo-decisao-pagamento-catalogo"
                className="text-base sm:text-lg font-bold text-gray-900 leading-tight"
              >
                Como deseja pagar?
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
        {erroMensagem && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5 text-left">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{erroMensagem}</span>
          </div>
        )}

        {/* Aviso específico quando envio é exclusivo via Transportadora/Correios */}
        {!permitirAcertarNaLoja && (
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-gray-700 text-xs flex items-start gap-2.5 text-left">
            <Truck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              Para envios via Transportadora ou Correios, o pagamento é realizado online antes do despacho.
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
              {permitirAcertarNaLoja ? ' Utilize a opção "Acertar na loja" abaixo.' : ''}
            </p>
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
                    {carregandoAcao === 'acertar_na_loja' ? 'Registrando pedido...' : 'Acertar na loja'}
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
      </div>
    </div>,
    document.body
  );
};
