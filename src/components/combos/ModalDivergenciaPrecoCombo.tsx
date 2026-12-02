import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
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
      className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={() => {
        if (!salvando) onCancelar();
      }}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-black dark:text-white animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho limpo padrão Rubi */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-black dark:text-white leading-snug">
                Atenção ao Preço do Kit / Combo
              </h3>
              <p className="text-sm text-slate-800 dark:text-slate-300 mt-1 leading-relaxed">
                {precoInfSeguro <= 0 ? (
                  <>
                    O preço de venda informado na tela está zerado ou vazio, enquanto a soma dos itens deste pacote é{' '}
                    <strong className="text-black dark:text-white">{formatarMoeda(precoCalcSeguro)}</strong>.
                  </>
                ) : (
                  <>
                    O preço informado na tela está{' '}
                    <strong className="text-black dark:text-white">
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
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-black border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer shrink-0 disabled:opacity-50"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cards Comparativos */}
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Preço Informado na Tela
            </span>
            <p className="text-xl font-bold font-mono text-black dark:text-white">
              {formatarMoeda(precoInfSeguro)}
            </p>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
              {precoInfSeguro <= 0
                ? 'Não informado'
                : `${percentualDiferenca}% ${estaAbaixo ? 'abaixo' : 'acima'}`}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Soma Calculada dos Itens
            </span>
            <p className="text-xl font-bold font-mono text-black dark:text-white">
              {formatarMoeda(precoCalcSeguro)}
            </p>
            {custoReferencia > 0 ? (
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Custo total de referência: <strong className="text-black dark:text-white">{formatarMoeda(custoReferencia)}</strong>
              </span>
            ) : (
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                Soma dos preços de varejo dos itens
              </span>
            )}
          </div>
        </div>

        {/* Rodapé com as 3 ações alinhadas */}
        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] flex flex-wrap sm:flex-nowrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={salvando}
            onClick={onCancelar}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 text-sm font-medium whitespace-nowrap transition cursor-pointer disabled:opacity-50"
          >
            Voltar
          </button>

          {precoInfSeguro > 0 && (
            <button
              type="button"
              disabled={salvando}
              onClick={onManterPreco}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-600 text-sm font-medium whitespace-nowrap transition cursor-pointer disabled:opacity-50"
            >
              Manter {formatarMoeda(precoInfSeguro)}
            </button>
          )}

          <button
            type="button"
            disabled={salvando || precoCalcSeguro <= 0}
            onClick={onUsarPrecoCalculado}
            className="px-4 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black font-semibold border border-emerald-400 text-sm whitespace-nowrap transition cursor-pointer disabled:opacity-50"
          >
            Usar {formatarMoeda(precoCalcSeguro)}
          </button>
        </div>
      </div>
    </div>
  );
};
