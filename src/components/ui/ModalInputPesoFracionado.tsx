import React, { useState, useEffect } from 'react';
import { Scale, Droplets, Ruler, X, Calculator } from 'lucide-react';
import { formatarMoeda } from '../../utils/formatters';
import { useTheme } from '../../contexts/ThemeContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  METADADOS_UNIDADE_AFERIVEL,
  normalizarUnidadeAferivel,
  formatarMedidaComUnidade
} from '../../utils/unidadesAferiveis';

interface ModalInputPesoFracionadoProps {
  aberto: boolean;
  onFechar: () => void;
  produtoNome: string;
  unidadeMedida?: string;
  precoPorKg: number;
  quantidadeAtual?: number;
  onConfirmar: (quantidadeKg: number) => void;
  temaDark?: boolean;
}

export const ModalInputPesoFracionado: React.FC<ModalInputPesoFracionadoProps> = ({
  aberto,
  onFechar,
  produtoNome,
  unidadeMedida = 'KG',
  precoPorKg,
  onConfirmar,
  temaDark: _temaDark = true
}) => {
  const { isDark } = useTheme();
  const unidadeBase = normalizarUnidadeAferivel(unidadeMedida) ?? 'KG';
  const metaBase = METADADOS_UNIDADE_AFERIVEL[unidadeBase];
  const metaMaior = METADADOS_UNIDADE_AFERIVEL[metaBase.unidadePrincipalGrupo];
  const metaMenor = METADADOS_UNIDADE_AFERIVEL[metaBase.unidadeMenorGrupo];
  const fator = metaMaior.fatorParaSubunidade ?? 1000;

  const [modo, setModo] = useState<'maior' | 'menor' | 'valor'>(metaBase.ehUnidadeMaior ? 'maior' : 'menor');
  const [valorMaior, setValorMaior] = useState<string>('');
  const [valorMenor, setValorMenor] = useState<string>('');
  const [valorReais, setValorReais] = useState<string>('');

  useRegisterOverlay(aberto, onFechar, 'modal-input-peso-fracionado', 'modal');

  useEffect(() => {
    if (aberto) {
      setValorMaior('');
      setValorMenor('');
      setValorReais('');
      setModo(metaBase.ehUnidadeMaior ? 'maior' : 'menor');
    }
  }, [aberto, metaBase.ehUnidadeMaior]);

  if (!aberto) return null;

  const converterBaseParaMaior = (qtdBase: number): number =>
    metaBase.ehUnidadeMaior ? qtdBase : qtdBase / fator;

  const converterBaseParaMenor = (qtdBase: number): number =>
    metaBase.ehUnidadeMaior ? qtdBase * fator : qtdBase;

  const formatarValorInput = (val: number, maxCasas: number): string => {
    if (!Number.isFinite(val)) return '';
    return Number(val.toFixed(maxCasas)).toString();
  };

  const handleMudarMaior = (val: string) => {
    setValorMaior(val);
    if (!val.trim()) {
      setValorMenor('');
      setValorReais('');
      return;
    }
    const num = parseFloat(val.replace(',', '.'));
    if (!isNaN(num) && num >= 0) {
      const menor = num * fator;
      const qtdBase = metaBase.ehUnidadeMaior ? num : menor;
      setValorMenor(formatarValorInput(menor, metaMenor.casasDecimais === 0 ? 2 : metaMenor.casasDecimais));
      setValorReais((qtdBase * precoPorKg).toFixed(2));
    }
  };

  const handleMudarMenor = (val: string) => {
    setValorMenor(val);
    if (!val.trim()) {
      setValorMaior('');
      setValorReais('');
      return;
    }
    const num = parseFloat(val.replace(',', '.'));
    if (!isNaN(num) && num >= 0) {
      const maior = num / fator;
      const qtdBase = metaBase.ehUnidadeMaior ? maior : num;
      setValorMaior(formatarValorInput(maior, metaMaior.casasDecimais === 2 ? 3 : metaMaior.casasDecimais));
      setValorReais((qtdBase * precoPorKg).toFixed(2));
    }
  };

  const handleMudarReais = (val: string) => {
    setValorReais(val);
    if (!val.trim()) {
      setValorMaior('');
      setValorMenor('');
      return;
    }
    const num = parseFloat(val.replace(',', '.'));
    if (!isNaN(num) && num >= 0 && precoPorKg > 0) {
      const qtdBase = num / precoPorKg;
      const maior = converterBaseParaMaior(qtdBase);
      const menor = converterBaseParaMenor(qtdBase);
      setValorMaior(formatarValorInput(maior, 3));
      setValorMenor(formatarValorInput(menor, 2));
    }
  };

  const numMaior = parseFloat(valorMaior.replace(',', '.'));
  const numMenor = parseFloat(valorMenor.replace(',', '.'));
  let quantidadeBaseRaw = 0;
  if (metaBase.ehUnidadeMaior) {
    quantidadeBaseRaw = !isNaN(numMaior) && numMaior > 0 ? numMaior : 0;
  } else {
    quantidadeBaseRaw = !isNaN(numMenor) && numMenor > 0 ? numMenor : 0;
  }
  const quantidadeFinalBase = Number(quantidadeBaseRaw.toFixed(3));
  const subtotalCalculado = quantidadeFinalBase * precoPorKg;

  const handleConfirmar = () => {
    if (quantidadeFinalBase > 0) {
      onConfirmar(quantidadeFinalBase);
      onFechar();
    }
  };

  const IconeGrandeza =
    metaBase.grandeza === 'volume' ? Droplets : metaBase.grandeza === 'comprimento' ? Ruler : Scale;

  const labelInputMaior =
    metaBase.grandeza === 'volume'
      ? 'Volume em Litros (até 3 casas decimais):'
      : metaBase.grandeza === 'comprimento'
      ? 'Medida em Metros (até 3 casas decimais):'
      : 'Peso em Quilos (3 casas decimais):';

  const labelInputMenor =
    metaBase.grandeza === 'volume'
      ? 'Quantidade em Mililitros (ml):'
      : metaBase.grandeza === 'comprimento'
      ? 'Quantidade em Centímetros (cm):'
      : 'Quantidade em Gramas (g):';

  const labelConfirmar =
    metaBase.grandeza === 'volume'
      ? 'Confirmar Volume'
      : metaBase.grandeza === 'comprimento'
      ? 'Confirmar Medida'
      : 'Confirmar Peso';

  const equivalenciaTexto =
    quantidadeFinalBase > 0
      ? metaBase.ehUnidadeMaior
        ? formatarMedidaComUnidade(quantidadeFinalBase * fator, metaMenor.unidade)
        : formatarMedidaComUnidade(quantidadeFinalBase / fator, metaMaior.unidade)
      : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="w-full max-w-sm rounded-3xl border shadow-2xl p-6 space-y-5 animate-in zoom-in-95 duration-200 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/20 shrink-0">
              <IconeGrandeza className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm leading-tight text-slate-900 dark:text-slate-100">{produtoNome}</h3>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {formatarMoeda(precoPorKg)} / {metaBase.siglaLower}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className={`hubi-btn-close-x p-1.5 rounded-xl transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Seleção de Modo */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setModo('maior')}
            className={`py-1.5 rounded-xl text-xs transition cursor-pointer ${
              modo === 'maior'
                ? isDark
                  ? 'bg-emerald-600 text-white font-bold shadow-xs'
                  : 'bg-slate-200 border border-slate-500 text-black font-bold shadow-xs'
                : 'text-slate-900 dark:text-slate-300 hover:text-black dark:hover:text-white font-semibold'
            }`}
          >
            {metaBase.labelPrincipal}
          </button>
          <button
            type="button"
            onClick={() => setModo('menor')}
            className={`py-1.5 rounded-xl text-xs transition cursor-pointer ${
              modo === 'menor'
                ? isDark
                  ? 'bg-emerald-600 text-white font-bold shadow-xs'
                  : 'bg-slate-200 border border-slate-500 text-black font-bold shadow-xs'
                : 'text-slate-900 dark:text-slate-300 hover:text-black dark:hover:text-white font-semibold'
            }`}
          >
            {metaBase.labelMenor}
          </button>
          <button
            type="button"
            onClick={() => setModo('valor')}
            className={`py-1.5 rounded-xl text-xs transition cursor-pointer ${
              modo === 'valor'
                ? isDark
                  ? 'bg-emerald-600 text-white font-bold shadow-xs'
                  : 'bg-slate-200 border border-slate-500 text-black font-bold shadow-xs'
                : 'text-slate-900 dark:text-slate-300 hover:text-black dark:hover:text-white font-semibold'
            }`}
          >
            Por R$ (Valor)
          </button>
        </div>

        {/* Input Principal Baseado no Modo */}
        <div className="space-y-2">
          {modo === 'maior' && (
            <div>
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400 block mb-1">
                {labelInputMaior}
              </label>
              <div className="relative">
                <input
                  type="number"
                  step={metaMaior.step}
                  min="0.001"
                  autoFocus
                  value={valorMaior}
                  onChange={(e) => handleMudarMaior(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleConfirmar()}
                  className="w-full pl-4 pr-12 py-3 rounded-2xl text-xl font-black bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-emerald-500 text-center"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-xs text-slate-400">
                  {metaMaior.siglaLower}
                </span>
              </div>
            </div>
          )}

          {modo === 'menor' && (
            <div>
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400 block mb-1">
                {labelInputMenor}
              </label>
              <div className="relative">
                <input
                  type="number"
                  step={metaMenor.step}
                  min="0.1"
                  autoFocus
                  value={valorMenor}
                  onChange={(e) => handleMudarMenor(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleConfirmar()}
                  className="w-full pl-4 pr-12 py-3 rounded-2xl text-xl font-black bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-emerald-500 text-center"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 font-bold text-xs text-slate-400">
                  {metaMenor.siglaLower}
                </span>
              </div>
            </div>
          )}

          {modo === 'valor' && (
            <div>
              <label className="text-xs font-bold text-slate-500 dark:text-slate-400 block mb-1">
                Quanto o cliente deseja comprar em R$:
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-sm text-slate-400">
                  R$
                </span>
                <input
                  type="number"
                  step="0.50"
                  min="0.10"
                  autoFocus
                  value={valorReais}
                  onChange={(e) => handleMudarReais(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleConfirmar()}
                  className="w-full pl-12 pr-4 py-3 rounded-2xl text-xl font-black bg-slate-50 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 focus:outline-none focus:border-emerald-500 text-center"
                />
              </div>
            </div>
          )}
        </div>

        {/* Resumo do Cálculo em Tempo Real */}
        <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 text-center space-y-1">
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 block flex items-center justify-center gap-1">
            <Calculator className="w-3.5 h-3.5" />
            Cálculo em Tempo Real
          </span>
          <div className="text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
            {formatarMedidaComUnidade(quantidadeFinalBase, unidadeBase)}
            <span className="text-xs text-slate-500 dark:text-slate-400 font-normal"> x </span>
            {formatarMoeda(precoPorKg)}
            <span className="text-xs text-slate-500 dark:text-slate-400 font-normal"> = </span>
            <span className="text-slate-900 dark:text-white font-extrabold">{formatarMoeda(subtotalCalculado)}</span>
          </div>
          {equivalenciaTexto && (
            <span className="text-[11px] font-medium text-emerald-700/80 dark:text-emerald-400/80 block tabular-nums">
              Equivale a {equivalenciaTexto}
            </span>
          )}
        </div>

        {/* Botão de Ação */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onFechar}
            className="hubi-btn-neutral w-full px-4 py-2.5 sm:py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-slate-200 transition cursor-pointer text-center whitespace-nowrap"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={quantidadeFinalBase <= 0}
            onClick={handleConfirmar}
            className="hubi-btn-cta w-full px-4 py-2.5 sm:py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center text-center whitespace-nowrap shadow-md shadow-emerald-600/20 transition cursor-pointer"
          >
            {labelConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
};
