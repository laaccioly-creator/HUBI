import React from 'react';
import { AlertCircle, AlertTriangle, Settings, X } from 'lucide-react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { useTheme } from '../../contexts/ThemeContext';

interface ModalConfiguracaoFiscalPendenteProps {
  aberto: boolean;
  mensagem: string;
  pendencias?: string[];
  ehConfigPendente?: boolean;
  aoFechar: () => void;
  onFecharRecibo?: () => void;
}

const ModalNavegadorConfigFiscal: React.FC<{
  onFechar: () => void;
  onFecharRecibo?: () => void;
  children: (navegar: () => void) => React.ReactNode;
}> = ({ onFechar, onFecharRecibo, children }) => {
  const navigate = useNavigate();
  const handleIrConfiguracoes = () => {
    onFechar();
    onFecharRecibo?.();
    navigate('/config?tab=fiscal');
  };
  return <>{children(handleIrConfiguracoes)}</>;
};

export const ModalConfiguracaoFiscalPendente: React.FC<
  ModalConfiguracaoFiscalPendenteProps
> = ({ aberto, mensagem, pendencias = [], ehConfigPendente = true, aoFechar, onFecharRecibo }) => {
  const { isDark } = useTheme();
  const emRouter = useInRouterContext();

  if (!aberto) return null;

  const renderConteudo = (irParaConfiguracoes: () => void) => (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      onClick={aoFechar}
    >
      <div
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-600 text-slate-100'
            : 'bg-white border-slate-400 text-black'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {ehConfigPendente ? (
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
            )}
            <h3 className="text-base font-bold">
              {ehConfigPendente
                ? 'Configuração Fiscal Pendente'
                : 'Não foi possível emitir a nota'}
            </h3>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              isDark
                ? 'text-slate-300 hover:text-white hover:bg-slate-800'
                : 'text-slate-700 hover:text-black hover:bg-slate-100'
            }`}
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className={`text-sm font-medium ${isDark ? 'text-slate-200' : 'text-black'}`}>
            {mensagem}
          </p>

          {ehConfigPendente && pendencias.length > 0 && (
            <ul
              className={`rounded-xl border p-3.5 space-y-1.5 text-sm font-medium list-disc list-inside ${
                isDark
                  ? 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                  : 'border-amber-500 bg-amber-50 text-amber-950'
              }`}
            >
              {pendencias.map((item, idx) => (
                <li key={`${item}-${idx}`}>{item}</li>
              ))}
            </ul>
          )}

          {ehConfigPendente && (
            <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
              Acesse a aba <strong>Módulo Fiscal</strong> nas configurações da loja para concluir os dados obrigatórios.
            </p>
          )}
        </div>

        <div
          className={`px-5 py-3.5 border-t flex items-center justify-end gap-2.5 ${
            isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={aoFechar}
            className={
              ehConfigPendente
                ? `px-4 py-2 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-100'
                      : 'border-slate-400 bg-slate-100 hover:bg-slate-200 text-black'
                  }`
                : 'px-4 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold transition cursor-pointer shadow-xs'
            }
          >
            OK
          </button>
          {ehConfigPendente && (
            <button
              type="button"
              onClick={irParaConfiguracoes}
              className="px-4 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Settings className="w-4 h-4" />
              <span>Ir para Configurações</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (emRouter) {
    return (
      <ModalNavegadorConfigFiscal onFechar={aoFechar} onFecharRecibo={onFecharRecibo}>
        {(navegar) => renderConteudo(navegar)}
      </ModalNavegadorConfigFiscal>
    );
  }

  return renderConteudo(() => {
    aoFechar();
    onFecharRecibo?.();
    if (typeof window !== 'undefined') {
      window.location.assign('/config?tab=fiscal');
    }
  });
};
