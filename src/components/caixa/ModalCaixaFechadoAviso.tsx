import React, { useState, useEffect } from 'react';
import { Lock, DollarSign, X, Loader2, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { caixaService } from '../../services/caixaService';
import { MoneyInput } from '../ui/MoneyInput';

export interface ModalCaixaFechadoAvisoProps {
  isOpen: boolean;
  onClose: () => void;
  onCaixaAberto?: () => void;
  tituloCustomizado?: string;
  mensagemCustomizada?: string;
  abrirFormularioInicial?: boolean;
}

export const ModalCaixaFechadoAviso: React.FC<ModalCaixaFechadoAvisoProps> = ({
  isOpen,
  onClose,
  onCaixaAberto,
  tituloCustomizado,
  mensagemCustomizada,
  abrirFormularioInicial = false
}) => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const { mostrarSucesso, mostrarErro } = useFeedbackModal();
  const { podeAbrirFecharCaixa } = usePermissions();

  const [modoAbertura, setModoAbertura] = useState<boolean>(false);
  const [fundoInicial, setFundoInicial] = useState<number>(0);
  const [salvando, setSalvando] = useState<boolean>(false);

  useRegisterOverlay(isOpen, onClose, 'modal-caixa-fechado-aviso', 'modal');

  useEffect(() => {
    if (isOpen) {
      setModoAbertura(Boolean(abrirFormularioInicial && podeAbrirFecharCaixa));
      setFundoInicial(0);
      setSalvando(false);
    }
  }, [isOpen, abrirFormularioInicial, podeAbrirFecharCaixa]);

  if (!isOpen) return null;

  const terminalId = caixaService.obterTerminalId();

  const handleConfirmarAbertura = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !usuario?.id) {
      mostrarErro('Não foi possível identificar a loja ou o operador ativo.');
      return;
    }
    if (!podeAbrirFecharCaixa) {
      mostrarErro('Você não possui permissão para abrir o caixa.');
      return;
    }

    setSalvando(true);
    try {
      await caixaService.abrirSessao(loja.id, usuario.id, Number(fundoInicial || 0), terminalId);
      mostrarSucesso('Caixa aberto com sucesso! Operações presenciais liberadas.');
      onCaixaAberto?.();
      onClose();
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Não foi possível abrir o caixa agora.';
      mostrarErro(msg);
    } finally {
      setSalvando(false);
    }
  };

  const btnPrimarioCls = isDark
    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500'
    : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400';

  const btnSecundarioCls = isDark
    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
    : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-caixa-fechado"
      onClick={(e) => {
        if (e.target === e.currentTarget && !salvando) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full max-w-md rounded-2xl shadow-2xl overflow-hidden transition-all ${
          isDark
            ? 'bg-slate-900 border border-slate-700 text-slate-100'
            : 'bg-white border border-slate-200 text-slate-900'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            isDark ? 'border-slate-800 bg-slate-900/90' : 'border-slate-100 bg-slate-50/70'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                modoAbertura
                  ? isDark
                    ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-700/60'
                    : 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                  : isDark
                  ? 'bg-red-950/50 text-red-400 border border-red-800/60'
                  : 'bg-red-50 text-red-600 border border-red-200'
              }`}
            >
              {modoAbertura ? <DollarSign className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3
                id="titulo-modal-caixa-fechado"
                className={`text-base font-bold leading-tight truncate ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                {modoAbertura
                  ? 'Abrir Caixa Agora'
                  : tituloCustomizado || 'Caixa Fechado'}
              </h3>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {modoAbertura
                  ? `Terminal: ${terminalId}`
                  : 'Governança Operacional de Caixa'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={salvando}
            aria-label="Fechar modal"
            className={`p-1.5 rounded-lg transition cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo */}
        {!modoAbertura ? (
          <div className="p-5 space-y-5">
            <div
              className={`rounded-xl p-4 text-sm leading-relaxed border ${
                isDark
                  ? 'bg-red-950/25 border-red-800/50 text-slate-200'
                  : 'bg-red-50/70 border-red-200 text-slate-900'
              }`}
            >
              {mensagemCustomizada ||
                'Caixa Fechado: Não é possível registrar vendas no balcão sem um caixa aberto.'}
            </div>

            {!podeAbrirFecharCaixa && (
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Seu perfil não possui permissão para abrir o caixa. Solicite a um administrador ou operador autorizado que realize a abertura do turno.
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${btnSecundarioCls}`}
              >
                Fechar
              </button>
              {podeAbrirFecharCaixa && (
                <button
                  type="button"
                  onClick={() => setModoAbertura(true)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2 ${btnPrimarioCls}`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Abrir Caixa Agora
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmarAbertura} className="p-5 space-y-4">
            <div>
              <label
                htmlFor="fundo-inicial-abertura-rapida"
                className={`block text-xs font-bold uppercase tracking-wide mb-1.5 ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Fundo de Troco Inicial (R$)
              </label>
              <MoneyInput
                id="fundo-inicial-abertura-rapida"
                value={fundoInicial}
                onChange={(val) => setFundoInicial(val)}
                className={`w-full font-bold text-base ${isDark ? 'text-white' : 'text-slate-900'}`}
                autoFocus
              />
              <p className={`text-[11px] mt-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Informe o valor em dinheiro disponível na gaveta para troco (pode ser R$ 0,00).
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => (abrirFormularioInicial ? onClose() : setModoAbertura(false))}
                disabled={salvando}
                className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 ${btnSecundarioCls}`}
              >
                {!abrirFormularioInicial && <ArrowLeft className="w-3.5 h-3.5" />}
                {abrirFormularioInicial ? 'Fechar' : 'Voltar'}
              </button>
              <button
                type="submit"
                disabled={salvando}
                className={`px-4 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 ${btnPrimarioCls}`}
              >
                {salvando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Abrindo...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Confirmar Abertura
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
