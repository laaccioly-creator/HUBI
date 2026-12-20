import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, AlertTriangle, ArrowRight, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useStatusCaixaAtivo } from '../../hooks/useStatusCaixaAtivo';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { formatarDataLocal, formatarHoraLocal } from '../../utils/dateTime';
import { ModalAberturaCaixa } from './ModalAberturaCaixa';
import { ModalCaixaFechadoAviso } from './ModalCaixaFechadoAviso';

export interface BadgeStatusCaixaTopoProps {
  compacto?: boolean;
}

export const BadgeStatusCaixaTopo: React.FC<BadgeStatusCaixaTopoProps> = ({ compacto = false }) => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const { podeAbrirFecharCaixa, podeAcessarFinancas } = usePermissions();
  const navigate = useNavigate();

  const {
    temCaixaAberto,
    sessaoAtiva,
    horasAberto,
    alertaCaixaProlongado,
    carregando,
    recarregar
  } = useStatusCaixaAtivo();

  const [modalAberturaAberto, setModalAberturaAberto] = useState(false);
  const [popoverProlongadoAberto, setPopoverProlongadoAberto] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useRegisterOverlay(
    popoverProlongadoAberto,
    () => setPopoverProlongadoAberto(false),
    compacto ? 'popover-caixa-prolongado-mobile' : 'popover-caixa-prolongado-desktop',
    'popover'
  );

  useEffect(() => {
    if (!popoverProlongadoAberto) return;

    const handleClickFora = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverProlongadoAberto(false);
      }
    };

    document.addEventListener('mousedown', handleClickFora);
    return () => document.removeEventListener('mousedown', handleClickFora);
  }, [popoverProlongadoAberto]);

  // Se o caixa foi fechado em outra aba ou voltou para aberto < 20h, fecha o popover
  useEffect(() => {
    if (!alertaCaixaProlongado && popoverProlongadoAberto) {
      setPopoverProlongadoAberto(false);
    }
  }, [alertaCaixaProlongado, popoverProlongadoAberto]);

  const semContextoAutenticado = !loja?.id || !usuario?.id;
  const ocultarBadgeNormal = temCaixaAberto && !alertaCaixaProlongado;

  if (!modalAberturaAberto && (semContextoAutenticado || carregando || ocultarBadgeNormal)) {
    return null;
  }

  const podeFecharCaixa = podeAbrirFecharCaixa || podeAcessarFinancas;
  const horasInteiras = Math.max(20, Math.floor(horasAberto));
  const dataAberturaFormatada = sessaoAtiva?.aberto_em ? formatarDataLocal(sessaoAtiva.aberto_em) : '--/--/----';
  const horaAberturaFormatada = sessaoAtiva?.aberto_em ? formatarHoraLocal(sessaoAtiva.aberto_em) : '--:--';

  const handleIrFecharCaixa = () => {
    setPopoverProlongadoAberto(false);
    navigate('/finances?acao=fechar_caixa');
  };

  return (
    <div ref={containerRef} className="relative inline-flex items-center shrink-0">
      {/* Caso 1: Nenhum caixa aberto */}
      {!temCaixaAberto && !carregando && (
        <button
          type="button"
          onClick={() => setModalAberturaAberto(true)}
          title={
            podeAbrirFecharCaixa
              ? 'Nenhum caixa aberto no momento. Clique para abrir o caixa.'
              : 'Nenhum caixa aberto no momento.'
          }
          className={`inline-flex items-center gap-1.5 rounded-full font-semibold transition cursor-pointer whitespace-nowrap ${
            compacto ? 'h-8 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
          } ${
            isDark
              ? 'bg-red-950/40 text-red-300 border border-red-800/60 hover:bg-red-950/60'
              : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
          <span>Caixa Fechado</span>
        </button>
      )}

      {/* Caso 2: Caixa aberto há 20h ou mais */}
      {alertaCaixaProlongado && (
        <>
          <button
            type="button"
            onClick={() => setPopoverProlongadoAberto((prev) => !prev)}
            title={`Caixa aberto desde ${dataAberturaFormatada} às ${horaAberturaFormatada}. Clique para ver detalhes.`}
            className={`inline-flex items-center gap-1.5 rounded-full font-semibold transition cursor-pointer whitespace-nowrap ${
              compacto ? 'h-8 px-2.5 text-[11px]' : 'h-8 px-3 text-xs'
            } ${
              isDark
                ? 'bg-amber-950/40 text-amber-300 border border-amber-800/60 hover:bg-amber-950/60'
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{compacto ? `Caixa ${horasInteiras}h+` : `Caixa aberto há ${horasInteiras}h`}</span>
          </button>

          {popoverProlongadoAberto && (
            <div
              role="dialog"
              aria-label="Aviso de turno prolongado de caixa"
              className={`absolute right-0 top-full mt-2 w-72 sm:w-80 rounded-2xl shadow-2xl p-4 z-[90] border ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isDark
                        ? 'bg-amber-950/60 text-amber-300 border border-amber-800/60'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wide">
                    Turno Prolongado
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPopoverProlongadoAberto(false)}
                  aria-label="Fechar aviso"
                  className={`p-1 rounded-md transition cursor-pointer ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className={`text-xs leading-relaxed mb-3.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                O caixa está aberto desde <strong>{dataAberturaFormatada}</strong> às{' '}
                <strong>{horaAberturaFormatada}</strong> (há mais de 20 horas). Recomendamos fechar este turno e abrir o caixa do novo dia.
              </p>

              {podeFecharCaixa ? (
                <button
                  type="button"
                  onClick={handleIrFecharCaixa}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                    isDark
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500'
                      : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
                  }`}
                >
                  <span>Fechar Caixa Agora</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <p className={`text-[11px] italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Solicite a um operador autorizado ou administrador para realizar o fechamento.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {/* Modal unificado de abertura de caixa acionado pelo pill */}
      {podeAbrirFecharCaixa ? (
        <ModalAberturaCaixa
          isOpen={modalAberturaAberto}
          onClose={() => setModalAberturaAberto(false)}
          onCaixaAberto={() => {
            void recarregar();
          }}
        />
      ) : (
        <ModalCaixaFechadoAviso
          isOpen={modalAberturaAberto}
          onClose={() => setModalAberturaAberto(false)}
          onCaixaAberto={() => {
            void recarregar();
          }}
          mensagemCustomizada="Nenhum caixa está aberto para esta loja no momento. Abra o caixa para liberar vendas no balcão e movimentações financeiras."
        />
      )}
    </div>
  );
};
