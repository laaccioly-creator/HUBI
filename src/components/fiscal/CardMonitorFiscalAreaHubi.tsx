import React from 'react';
import { FileCheck2, ReceiptText, Store, Wallet } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { MonitorFiscalAreaHubi } from '../../services/areaHubiService';
import { formatarMoeda } from '../../utils/formatters';

interface CardMonitorFiscalAreaHubiProps {
  monitor: MonitorFiscalAreaHubi | null;
  carregando?: boolean;
}

export const CardMonitorFiscalAreaHubi: React.FC<CardMonitorFiscalAreaHubiProps> = ({
  monitor,
  carregando = false,
}) => {
  const { isDark } = useTheme();

  const notas = monitor?.notas_autorizadas_mes ?? 0;
  const franquia = Math.max(1, monitor?.franquia_notas_mensal ?? 400);
  const percentual = Math.min(100, Math.round((notas / franquia) * 1000) / 10);

  // Barra verde até 70%, amarelo 70–90%, vermelho acima de 90%
  const corBarra =
    percentual > 90
      ? 'bg-rose-500'
      : percentual >= 70
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  const corBadge =
    percentual > 90
      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
      : percentual >= 70
      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
        isDark
          ? 'bg-[#000000] border-slate-700 text-slate-100'
          : 'bg-white border-slate-300 text-black shadow-sm'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
              Monitor Fiscal — Consumo vs. Franquia Mensal
            </h2>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
              Provedor: <span className="font-bold uppercase">{monitor?.fiscal_provedor || 'inotafiscal'}</span> • Ambiente:{' '}
              <span className="font-bold uppercase">{monitor?.fiscal_ambiente || 'homologacao'}</span> • Tarifa:{' '}
              <span className="font-bold">{formatarMoeda(monitor?.custo_emissao_nota_fiscal ?? 0.1)}</span>/nota
            </p>
          </div>
        </div>

        <span className={`text-xs font-black px-2.5 py-1 rounded-full border ${corBadge}`}>
          {carregando ? '...' : `${percentual}% da franquia`}
        </span>
      </div>

      {/* Barra de Progresso Franquia Mensal */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-bold">
          <span>Notas autorizadas no mês corrente</span>
          <span>
            {carregando ? '...' : `${notas} / ${franquia} notas`}
          </span>
        </div>
        <div
          className={`w-full h-3 rounded-full overflow-hidden ${
            isDark ? 'bg-slate-800' : 'bg-slate-200'
          }`}
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${corBarra}`}
            style={{ width: `${Math.min(100, Math.max(0, percentual))}%` }}
          />
        </div>
      </div>

      {/* Métricas consolidadas do módulo fiscal */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          className={`p-3 rounded-xl border ${
            isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <ReceiptText className="w-3.5 h-3.5 text-emerald-500" />
            <span>Notas Autorizadas (Mês)</span>
          </div>
          <div className="text-xl font-black mt-1">
            {carregando ? '...' : notas}
          </div>
        </div>

        <div
          className={`p-3 rounded-xl border ${
            isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Wallet className="w-3.5 h-3.5 text-emerald-500" />
            <span>Receita Recargas Fiscais (Mês)</span>
          </div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {carregando ? '...' : formatarMoeda(monitor?.receita_recargas_mes ?? 0)}
          </div>
        </div>

        <div
          className={`p-3 rounded-xl border ${
            isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Store className="w-3.5 h-3.5 text-emerald-500" />
            <span>Lojas com Fiscal Ativo</span>
          </div>
          <div className="text-xl font-black mt-1">
            {carregando ? '...' : monitor?.lojas_fiscal_ativo ?? 0}
          </div>
        </div>
      </div>
    </div>
  );
};
