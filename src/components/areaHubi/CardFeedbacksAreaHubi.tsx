import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Clock,
  Heart,
  Lightbulb,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Route,
  Sparkles,
  Store,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import {
  atualizarStatusFeedback,
  FeedbackSistemaRegistro,
  listarFeedbacksAreaHubi,
  OrigemFeedback,
  PrioridadeFeedback,
  StatusFeedback,
  TipoFeedback,
} from '../../services/feedbackSistemaService';

type FiltroTipoUI = 'todos' | TipoFeedback;
type FiltroStatusUI = 'abertos' | 'em_analise' | 'resolvido' | 'todos';

const ORDEM_TIPO: Record<TipoFeedback, number> = {
  erro: 0,
  sugestao: 1,
  elogio: 2,
};

const ORDEM_PRIORIDADE: Record<PrioridadeFeedback, number> = {
  critica: 0,
  alta: 1,
  media: 2,
  baixa: 3,
};

const LABEL_TIPO: Record<TipoFeedback, string> = {
  erro: 'Erro',
  sugestao: 'Sugestão',
  elogio: 'Elogio',
};

const LABEL_PRIORIDADE: Record<PrioridadeFeedback, string> = {
  critica: 'Crítica',
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
};

const LABEL_STATUS: Record<StatusFeedback, string> = {
  novo: 'Novo',
  em_analise: 'Em análise',
  resolvido: 'Resolvido',
  arquivado: 'Arquivado',
};

const LABEL_ORIGEM: Record<OrigemFeedback, string> = {
  sistema_desktop: 'Sistema Desktop',
  sistema_mobile: 'Sistema Mobile',
  chat_rubi: 'Chat Rubi',
  chat_ajuda: 'Chat Ajuda',
};

const formatarDataHoraPtBr = (iso: string): string => {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

const ordenarFeedbacks = (lista: FeedbackSistemaRegistro[]): FeedbackSistemaRegistro[] => {
  return [...lista].sort((a, b) => {
    const diffTipo = (ORDEM_TIPO[a.tipo] ?? 9) - (ORDEM_TIPO[b.tipo] ?? 9);
    if (diffTipo !== 0) return diffTipo;

    const diffPrioridade =
      (ORDEM_PRIORIDADE[a.prioridade] ?? 9) - (ORDEM_PRIORIDADE[b.prioridade] ?? 9);
    if (diffPrioridade !== 0) return diffPrioridade;

    return new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime();
  });
};

export const CardFeedbacksAreaHubi: React.FC = () => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  const [feedbacks, setFeedbacks] = useState<FeedbackSistemaRegistro[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erro, setErro] = useState<string | null>(null);
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null);

  const [filtroTipo, setFiltroTipo] = useState<FiltroTipoUI>('todos');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatusUI>('abertos');

  const carregarFeedbacks = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await listarFeedbacksAreaHubi();
      setFeedbacks(ordenarFeedbacks(dados));
    } catch (err: unknown) {
      setErro(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os feedbacks da plataforma.'
      );
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregarFeedbacks();
  }, [carregarFeedbacks]);

  const contadores = useMemo(() => {
    const errosEmAberto = feedbacks.filter(
      (f) => f.tipo === 'erro' && (f.status === 'novo' || f.status === 'em_analise')
    ).length;
    const sugestoes = feedbacks.filter((f) => f.tipo === 'sugestao').length;
    const elogios = feedbacks.filter((f) => f.tipo === 'elogio').length;
    return { errosEmAberto, sugestoes, elogios };
  }, [feedbacks]);

  const itensFiltrados = useMemo(() => {
    const filtrados = feedbacks.filter((item) => {
      if (filtroTipo !== 'todos' && item.tipo !== filtroTipo) return false;
      if (filtroStatus === 'abertos') {
        return item.status === 'novo' || item.status === 'em_analise';
      }
      if (filtroStatus === 'em_analise') {
        return item.status === 'em_analise';
      }
      if (filtroStatus === 'resolvido') {
        return item.status === 'resolvido';
      }
      return true;
    });
    return ordenarFeedbacks(filtrados);
  }, [feedbacks, filtroTipo, filtroStatus]);

  const handleAlterarStatus = async (id: string, novoStatus: StatusFeedback) => {
    setAtualizandoId(id);
    setErro(null);
    try {
      const atualizado = await atualizarStatusFeedback(id, { status: novoStatus });
      setFeedbacks((prev) =>
        ordenarFeedbacks(prev.map((item) => (item.id === id ? atualizado : item)))
      );
    } catch (err: unknown) {
      setErro(
        err instanceof Error ? err.message : 'Falha ao atualizar o status do feedback.'
      );
    } finally {
      setAtualizandoId(null);
    }
  };

  const estiloBadgeTipo = (tipo: TipoFeedback) => {
    if (tipo === 'erro') {
      return isDark
        ? 'bg-rose-950/70 text-rose-200 border-rose-500/40'
        : 'bg-rose-100 text-rose-900 border-rose-300';
    }
    if (tipo === 'sugestao') {
      return isDark
        ? 'bg-amber-950/70 text-amber-200 border-amber-500/40'
        : 'bg-amber-100 text-amber-900 border-amber-300';
    }
    return isDark
      ? 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40'
      : 'bg-emerald-100 text-emerald-900 border-emerald-300';
  };

  const estiloBadgePrioridade = (prioridade: PrioridadeFeedback) => {
    if (prioridade === 'critica') {
      return isDark
        ? 'bg-rose-600 text-white border-rose-500'
        : 'bg-rose-600 text-white border-rose-700';
    }
    if (prioridade === 'alta') {
      return isDark
        ? 'bg-orange-950/70 text-orange-200 border-orange-500/40'
        : 'bg-orange-100 text-orange-900 border-orange-300';
    }
    if (prioridade === 'media') {
      return isDark
        ? 'bg-slate-800 text-amber-200 border-slate-600'
        : 'bg-slate-100 text-slate-800 border-slate-300';
    }
    return isDark
      ? 'bg-slate-800 text-emerald-200 border-slate-600'
      : 'bg-slate-100 text-slate-700 border-slate-300';
  };

  const estiloBotaoFiltro = (ativo: boolean) => {
    if (ativo) {
      return isDark
        ? 'bg-emerald-600 text-white border-emerald-500'
        : 'bg-slate-300 text-black border-slate-500 font-black';
    }
    return isDark
      ? 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
      : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200';
  };

  const botaoSecundarioClass = isDark
    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
    : 'bg-slate-100 hover:bg-slate-200 text-black border-slate-300';

  const botaoPrincipalEmeraldClass = isDark
    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
    : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400';

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
        isDark
          ? 'bg-[#000000] border-slate-700 text-slate-100'
          : 'bg-white border-slate-300 text-black shadow-sm'
      }`}
    >
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
            <MessageSquareText className="w-5 h-5" />
          </div>
          <div>
            <h2 className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
              Central de Feedbacks com IA — Fila Priorizada
            </h2>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
              Ordenação fixa: Erros primeiro (Crítica → Alta), Sugestões (Média) e Elogios (Baixa)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={carregarFeedbacks}
          disabled={carregando}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer disabled:opacity-50 ${botaoSecundarioClass}`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {/* Contadores no topo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => {
            setFiltroTipo('erro');
            setFiltroStatus('abertos');
          }}
          className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
            isDark
              ? 'bg-rose-950/40 border-rose-500/50 hover:bg-rose-950/60'
              : 'bg-rose-50 border-rose-300 hover:bg-rose-100/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-black uppercase tracking-wider ${
                isDark ? 'text-rose-200' : 'text-rose-900'
              }`}
            >
              Erros em aberto
            </span>
            <AlertCircle className={`w-4 h-4 ${isDark ? 'text-rose-400' : 'text-rose-700'}`} />
          </div>
          <p className={`text-2xl font-black mt-1 ${isDark ? 'text-white' : 'text-rose-950'}`}>
            {carregando ? '—' : contadores.errosEmAberto}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFiltroTipo('sugestao');
            setFiltroStatus('todos');
          }}
          className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
            isDark
              ? 'bg-slate-900 border-slate-700 hover:bg-slate-800'
              : 'bg-slate-50 border-slate-300 hover:bg-slate-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-black uppercase tracking-wider ${
                isDark ? 'text-amber-200' : 'text-slate-800'
              }`}
            >
              Sugestões
            </span>
            <Lightbulb className={`w-4 h-4 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
          </div>
          <p className={`text-2xl font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
            {carregando ? '—' : contadores.sugestoes}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setFiltroTipo('elogio');
            setFiltroStatus('todos');
          }}
          className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
            isDark
              ? 'bg-slate-900 border-slate-700 hover:bg-slate-800'
              : 'bg-slate-50 border-slate-300 hover:bg-slate-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-xs font-black uppercase tracking-wider ${
                isDark ? 'text-emerald-200' : 'text-slate-800'
              }`}
            >
              Elogios
            </span>
            <Heart className={`w-4 h-4 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
          </div>
          <p className={`text-2xl font-black mt-1 ${isDark ? 'text-white' : 'text-black'}`}>
            {carregando ? '—' : contadores.elogios}
          </p>
        </button>
      </div>

      {/* Filtros por Tipo e Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[11px] font-bold mr-1 ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
            Tipo:
          </span>
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'erro', label: 'Erros' },
              { id: 'sugestao', label: 'Sugestões' },
              { id: 'elogio', label: 'Elogios' },
            ] as Array<{ id: FiltroTipoUI; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFiltroTipo(opt.id)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition cursor-pointer ${estiloBotaoFiltro(
                filtroTipo === opt.id
              )}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[11px] font-bold mr-1 ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
            Status:
          </span>
          {(
            [
              { id: 'abertos', label: 'Abertos' },
              { id: 'em_analise', label: 'Em análise' },
              { id: 'resolvido', label: 'Resolvidos' },
              { id: 'todos', label: 'Todos' },
            ] as Array<{ id: FiltroStatusUI; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFiltroStatus(opt.id)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition cursor-pointer ${estiloBotaoFiltro(
                filtroStatus === opt.id
              )}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Erro */}
      {erro && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-xs font-bold flex items-center gap-2 ${
            isDark
              ? 'bg-rose-950/50 border-rose-500/40 text-rose-200'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{erro}</span>
        </div>
      )}

      {/* Lista de Feedbacks */}
      {carregando ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs font-bold text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Carregando fila de feedbacks...</span>
        </div>
      ) : itensFiltrados.length === 0 ? (
        <div
          className={`rounded-xl border border-dashed py-8 px-4 text-center text-xs font-medium ${
            isDark
              ? 'border-slate-700 text-slate-400'
              : 'border-slate-300 text-slate-600'
          }`}
        >
          Nenhum feedback encontrado para os filtros selecionados.
        </div>
      ) : (
        <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1 custom-scrollbar">
          {itensFiltrados.map((item) => {
            const ocupando = atualizandoId === item.id;
            return (
              <div
                key={item.id}
                className={`p-3.5 rounded-xl border space-y-2.5 ${
                  item.tipo === 'erro' && (item.status === 'novo' || item.status === 'em_analise')
                    ? isDark
                      ? 'bg-rose-950/15 border-rose-500/35'
                      : 'bg-rose-50/40 border-rose-300'
                    : isDark
                      ? 'bg-slate-950/70 border-slate-800'
                      : 'bg-slate-50 border-slate-200'
                }`}
              >
                {/* Badges + Metadados */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                    <span className={`px-2 py-0.5 rounded-md border ${estiloBadgeTipo(item.tipo)}`}>
                      {LABEL_TIPO[item.tipo]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border ${estiloBadgePrioridade(
                        item.prioridade
                      )}`}
                    >
                      {LABEL_PRIORIDADE[item.prioridade]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        isDark
                          ? 'bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-300 text-slate-800'
                      }`}
                    >
                      {LABEL_STATUS[item.status]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      {LABEL_ORIGEM[item.origem]}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                      isDark ? 'text-slate-400' : 'text-slate-600'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    <span>{formatarDataHoraPtBr(item.criado_em)}</span>
                  </span>
                </div>

                {/* Título resumo */}
                <div className="space-y-1">
                  <h3 className={`text-xs sm:text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                    {item.titulo_resumo}
                  </h3>
                  <div
                    className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] ${
                      isDark ? 'text-slate-400' : 'text-slate-700'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Store className="w-3 h-3" />
                      <span>{item.loja_nome || `Loja ${item.loja_id.slice(0, 8)}`}</span>
                    </span>
                    {item.rota_url && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                        <Route className="w-3 h-3" />
                        <span className="truncate max-w-[260px]">{item.rota_url}</span>
                      </span>
                    )}
                    <span className="font-mono text-[10px] opacity-80">
                      #{item.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Mensagem do usuário */}
                <div
                  className={`rounded-lg border px-3 py-2 text-xs leading-relaxed whitespace-pre-line ${
                    isDark
                      ? 'bg-slate-900 border-slate-800 text-slate-100'
                      : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  {item.mensagem_usuario}
                </div>

                {/* Resposta da IA */}
                {item.resposta_ia && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed flex items-start gap-2 ${
                      isDark
                        ? 'bg-indigo-950/30 border-indigo-500/30 text-indigo-100'
                        : 'bg-slate-100 border-slate-300 text-slate-800'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
                    <span>
                      <strong>Resposta IA:</strong> {item.resposta_ia}
                    </span>
                  </div>
                )}

                {/* Ações rápidas */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={ocupando || item.status === 'em_analise'}
                    onClick={() => handleAlterarStatus(item.id, 'em_analise')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${botaoSecundarioClass}`}
                  >
                    {ocupando ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    <span>Em análise</span>
                  </button>

                  <button
                    type="button"
                    disabled={ocupando || item.status === 'resolvido'}
                    onClick={() => handleAlterarStatus(item.id, 'resolvido')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${botaoPrincipalEmeraldClass}`}
                  >
                    {ocupando ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>Resolvido</span>
                  </button>

                  <button
                    type="button"
                    disabled={ocupando || item.status === 'arquivado'}
                    onClick={() => handleAlterarStatus(item.id, 'arquivado')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${botaoSecundarioClass}`}
                  >
                    {ocupando ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Archive className="w-3 h-3" />
                    )}
                    <span>Arquivar</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
