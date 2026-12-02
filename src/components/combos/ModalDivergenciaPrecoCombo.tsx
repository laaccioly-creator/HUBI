import React from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { formatarMoeda } from '../../utils/formatters';

export interface ModalDivergenciaPrecoComboProps {
  isOpen: boolean;
  onCancelar: () => void;
  onManterPreco: () => void;
  onUsarPrecoCalculado: () => void;
  precoInformado: number;
  precoCalculado: number;
  custoReferencia?: number;
  salvando?: boolean;
}

export const ModalDivergenciaPrecoCombo: React.FC<ModalDivergenciaPrecoComboProps> = ({
  isOpen,
  onCancelar,
  onManterPreco,
  onUsarPrecoCalculado,
  precoInformado,
  precoCalculado,
  custoReferencia = 0,
  salvando = false
}) => {
  useRegisterOverlay(
    isOpen,
    () => {
      if (!salvando) onCancelar();
    },
    'modal-divergencia-preco-combo',
    'modal'
  );

  if (!isOpen) return null;

  const precoInfSeguro = Math.max(0, Number(precoInformado) || 0);
  const precoCalcSeguro = Math.max(0, Number(precoCalculado) || 0);
  const diferencaAbsoluta = Math.abs(precoInfSeguro - precoCalcSeguro);
  const percentualDiferenca =
    precoCalcSeguro > 0 ? Math.round((diferencaAbsoluta / precoCalcSeguro) * 100) : 0;
  const estaAbaixo = precoInfSeguro <= precoCalcSeguro;

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={() => {
        if (!salvando) onCancelar();
      }}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 shadow-2xl overflow-hidden text-black dark:text-white animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-amber-50 dark:bg-amber-950/30 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-200 text-black border border-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-800" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-black dark:text-white">
                Atenção ao Preço do Kit / Combo
              </h3>
              <p className="text-xs sm:text-sm text-black dark:text-slate-300 mt-0.5 leading-relaxed">
                {precoInfSeguro <= 0 ? (
                  <>
                    O preço de venda informado na tela está zerado ou vazio, enquanto a soma dos itens deste pacote é{' '}
                    <strong>{formatarMoeda(precoCalcSeguro)}</strong>.
                  </>
                ) : (
                  <>
                    O preço informado na tela está{' '}
                    <strong>
                      {percentualDiferenca}% {estaAbaixo ? 'abaixo' : 'acima'}
                    </strong>{' '}
                    da soma individual dos itens que compõem este pacote.
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={salvando}
            onClick={onCancelar}
            className="p-2 rounded-xl bg-white hover:bg-slate-100 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer shrink-0 disabled:opacity-50"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cards Comparativos */}
        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div
            className={`p-4 rounded-xl border space-y-1.5 ${
              precoInfSeguro <= 0
                ? 'bg-rose-50 border-rose-300 dark:bg-rose-950/30 dark:border-rose-500/40'
                : 'bg-amber-50/80 border-amber-300 dark:bg-amber-950/20 dark:border-amber-500/40'
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-300 block">
              Preço Informado na Tela
            </span>
            <p className="text-xl font-black font-mono text-black dark:text-white">
              {formatarMoeda(precoInfSeguro)}
            </p>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-200 text-black border border-amber-400">
              {precoInfSeguro <= 0
                ? 'Não informado'
                : `${percentualDiferenca}% ${estaAbaixo ? 'abaixo' : 'acima'} da soma`}
            </span>
          </div>

          <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/25 dark:border-emerald-500/40 space-y-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 block">
              Soma Calculada dos Itens
            </span>
            <p className="text-xl font-black font-mono text-black dark:text-white">
              {formatarMoeda(precoCalcSeguro)}
            </p>
            {custoReferencia > 0 ? (
              <span className="text-xs font-semibold text-black dark:text-slate-300 block">
                Custo total de referência: <strong>{formatarMoeda(custoReferencia)}</strong>
              </span>
            ) : (
              <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300 block">
                Soma dos preços de varejo dos componentes
              </span>
            )}
          </div>
        </div>

        {/* Rodapé com as 3 ações */}
        <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-end gap-2">
          <button
            type="button"
            disabled={salvando}
            onClick={onCancelar}
            className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            Cancelar / Voltar
          </button>

          {precoInfSeguro > 0 && (
            <button
              type="button"
              disabled={salvando}
              onClick={onManterPreco}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-600 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              Manter Preço Informado ({formatarMoeda(precoInfSeguro)})
            </button>
          )}

          <button
            type="button"
            disabled={salvando || precoCalcSeguro <= 0}
            onClick={onUsarPrecoCalculado}
            className="px-4 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 shadow-xs"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Usar Preço Calculado ({formatarMoeda(precoCalcSeguro)})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
