import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Heart,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  classificarERegistrarFeedback,
  FeedbackSistemaRegistro,
  OrigemFeedback,
  PrioridadeFeedback,
  TipoFeedback,
} from '../../services/feedbackSistemaService';

export interface ModalFeedbackIAProps {
  isOpen: boolean;
  onClose: () => void;
  origem?: OrigemFeedback;
  tipoSugerido?: TipoFeedback | null;
  mensagemInicial?: string;
  onRegistrado?: (registro: FeedbackSistemaRegistro) => void;
}

const OPCOES_ATALHO: Array<{
  tipo: TipoFeedback;
  rotulo: string;
  descricao: string;
}> = [
  {
    tipo: 'erro',
    rotulo: 'Reportar Erro',
    descricao: 'Algo falhou ou não funciona',
  },
  {
    tipo: 'sugestao',
    rotulo: 'Sugestão de Melhoria',
    descricao: 'Ideia ou novo recurso',
  },
  {
    tipo: 'elogio',
    rotulo: 'Elogio',
    descricao: 'Compartilhar algo positivo',
  },
];

const LABEL_TIPO: Record<TipoFeedback, string> = {
  erro: 'Erro',
  sugestao: 'Sugestão de Melhoria',
  elogio: 'Elogio',
};

const LABEL_PRIORIDADE: Record<PrioridadeFeedback, string> = {
  critica: 'Crítica',
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
};

export const ModalFeedbackIA: React.FC<ModalFeedbackIAProps> = ({
  isOpen,
  onClose,
  origem,
  tipoSugerido = null,
  mensagemInicial = '',
  onRegistrado,
}) => {
  const { loja, usuario, usuarioLogado } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  const [tipoSelecionado, setTipoSelecionado] = useState<TipoFeedback | null>(tipoSugerido);
  const [mensagem, setMensagem] = useState<string>(mensagemInicial);
  const [enviando, setEnviando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);
  const [registroConfirmado, setRegistroConfirmado] = useState<FeedbackSistemaRegistro | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useRegisterOverlay(isOpen, onClose, 'modal-feedback-ia', 'modal');

  useEffect(() => {
    if (!isOpen) return;
    setTipoSelecionado(tipoSugerido ?? null);
    setMensagem(mensagemInicial ?? '');
    setErro(null);
    setRegistroConfirmado(null);
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, tipoSugerido, mensagemInicial]);

  if (!isOpen) return null;

  const resolverOrigem = (): OrigemFeedback => {
    if (origem) return origem;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'sistema_mobile';
    }
    return 'sistema_desktop';
  };

  const handleEnviar = async (e: React.FormEvent) => {
    e.preventDefault();
    const textoLimpo = mensagem.trim();
    if (!textoLimpo) {
      setErro('Descreva seu relato, ideia ou elogio antes de enviar.');
      return;
    }
    if (!loja?.id) {
      setErro('Não foi possível identificar a loja ativa. Recarregue a página e tente novamente.');
      return;
    }

    setEnviando(true);
    setErro(null);

    try {
      const rotaAtual =
        typeof window !== 'undefined'
          ? `${window.location.pathname}${window.location.search}`
          : '';
      const infoDispositivo =
        typeof navigator !== 'undefined' ? navigator.userAgent : 'indisponivel';

      const registro = await classificarERegistrarFeedback({
        lojaId: loja.id,
        usuarioId: usuario?.id ?? usuarioLogado?.id ?? null,
        origem: resolverOrigem(),
        mensagem: textoLimpo,
        rotaUrl: rotaAtual,
        dispositivoInfo: infoDispositivo,
        tipoSugerido: tipoSelecionado,
      });

      setRegistroConfirmado(registro);
      onRegistrado?.(registro);
    } catch (err: unknown) {
      setErro(
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar seu feedback agora. Tente novamente.'
      );
    } finally {
      setEnviando(false);
    }
  };

  const handleNovoEnvio = () => {
    setTipoSelecionado(null);
    setMensagem('');
    setErro(null);
    setRegistroConfirmado(null);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const renderIconeAtalho = (tipo: TipoFeedback) => {
    if (tipo === 'erro') return <AlertCircle className="w-4 h-4 shrink-0" />;
    if (tipo === 'sugestao') return <Lightbulb className="w-4 h-4 shrink-0" />;
    return <Heart className="w-4 h-4 shrink-0" />;
  };

  const obterEstiloAtalho = (tipo: TipoFeedback, ativo: boolean) => {
    if (ativo) {
      if (isDark) {
        if (tipo === 'erro') return 'bg-rose-950/70 border-rose-500/60 text-rose-200';
        if (tipo === 'sugestao') return 'bg-amber-950/70 border-amber-500/60 text-amber-200';
        return 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200';
      }
      return 'bg-slate-200 border-slate-500 text-black font-bold shadow-xs';
    }
    return isDark
      ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800 hover:border-slate-600'
      : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200';
  };

  const protocoloCurto = registroConfirmado
    ? `#${registroConfirmado.id.slice(0, 8).toUpperCase()}`
    : '';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !enviando) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-feedback-ia"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`flex items-center justify-between gap-3 px-5 py-4 border-b ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                isDark
                  ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-400'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-800'
              }`}
            >
              <MessageSquarePlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="titulo-modal-feedback-ia"
                className="text-sm font-black tracking-tight truncate"
              >
                Feedback / Reportar Erro
              </h2>
              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                A IA classifica e direciona automaticamente para a equipe HUBI
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={enviando}
            aria-label="Fechar modal de feedback"
            className={`p-1.5 rounded-lg border transition cursor-pointer shrink-0 disabled:opacity-50 ${
              isDark
                ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 border-slate-300 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-5">
          {registroConfirmado ? (
            <div className="space-y-4">
              <div
                className={`rounded-xl border p-4 space-y-3 ${
                  isDark
                    ? 'bg-emerald-950/35 border-emerald-500/40'
                    : 'bg-emerald-50 border-emerald-300'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      isDark ? 'text-emerald-400' : 'text-emerald-700'
                    }`}
                  />
                  <div className="space-y-1 min-w-0">
                    <p
                      className={`text-sm font-black ${
                        isDark ? 'text-emerald-200' : 'text-emerald-950'
                      }`}
                    >
                      Feedback registrado com sucesso!
                    </p>
                    <p className={`text-xs ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                      {registroConfirmado.resposta_ia ||
                        'Recebemos sua mensagem e ela já foi encaminhada para análise da equipe HUBI.'}
                    </p>
                  </div>
                </div>

                <div
                  className={`flex flex-wrap items-center gap-2 pt-2 border-t text-[11px] font-bold ${
                    isDark ? 'border-emerald-500/20' : 'border-emerald-200'
                  }`}
                >
                  <span
                    className={`px-2 py-0.5 rounded-md border font-mono ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    Protocolo {protocoloCurto}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-800'
                    }`}
                  >
                    Tipo: {LABEL_TIPO[registroConfirmado.tipo]}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-800'
                    }`}
                  >
                    Prioridade: {LABEL_PRIORIDADE[registroConfirmado.prioridade]}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleNovoEnvio}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  Enviar outro
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className={`px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    isDark
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                      : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                  }`}
                >
                  Fechar
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleEnviar} className="space-y-4">
              {/* Atalhos rápidos opcionais */}
              <div className="space-y-2">
                <p className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Atalho rápido (opcional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {OPCOES_ATALHO.map((opcao) => {
                    const ativo = tipoSelecionado === opcao.tipo;
                    return (
                      <button
                        key={opcao.tipo}
                        type="button"
                        onClick={() => setTipoSelecionado(ativo ? null : opcao.tipo)}
                        aria-pressed={ativo}
                        className={`flex flex-col items-start gap-0.5 p-2.5 rounded-xl border text-left transition cursor-pointer ${obterEstiloAtalho(
                          opcao.tipo,
                          ativo
                        )}`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          {renderIconeAtalho(opcao.tipo)}
                          <span>{opcao.rotulo}</span>
                        </span>
                        <span
                          className={`text-[10px] leading-tight ${
                            ativo && !isDark
                              ? 'text-slate-700 font-medium'
                              : isDark
                                ? 'text-slate-400'
                                : 'text-slate-600'
                          }`}
                        >
                          {opcao.descricao}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mensagem */}
              <div className="space-y-1.5">
                <label
                  htmlFor="campo-mensagem-feedback-ia"
                  className={`text-xs font-bold flex items-center gap-1.5 ${
                    isDark ? 'text-slate-200' : 'text-slate-800'
                  }`}
                >
                  <Sparkles className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`} />
                  <span>Conte o que aconteceu ou o que podemos melhorar</span>
                </label>
                <textarea
                  ref={textareaRef}
                  id="campo-mensagem-feedback-ia"
                  rows={4}
                  value={mensagem}
                  onChange={(e) => {
                    setMensagem(e.target.value);
                    if (erro) setErro(null);
                  }}
                  disabled={enviando}
                  placeholder="Pode digitar direto mesmo sem escolher um atalho acima. Ex.: ao salvar produto com variação a tela não atualizou..."
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-xs outline-none transition resize-none ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-emerald-500'
                      : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-emerald-500 focus:bg-white'
                  }`}
                />
                <p className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
                  A tela atual e informações básicas do navegador são anexadas automaticamente para facilitar a análise.
                </p>
              </div>

              {erro && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs font-medium flex items-center gap-2 ${
                    isDark
                      ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{erro}</span>
                </div>
              )}

              {/* Ações */}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={enviando}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviando || !mensagem.trim()}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    isDark
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                      : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                  }`}
                >
                  {enviando ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Enviando...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar Feedback</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
