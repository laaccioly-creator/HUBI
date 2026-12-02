import React, { useEffect, useMemo, useRef } from 'react';
import {
  Users,
  User,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sparkles
} from 'lucide-react';
import type { ModoAtendimentoServico, UsuarioLoja } from '../../types';
import type { ServicoEtapaEquipeInput } from '../../types/agendamento';

interface ConstrutorEtapasEquipeServicoProps {
  modoAtendimento: ModoAtendimentoServico;
  onChangeModoAtendimento: (modo: ModoAtendimentoServico) => void;
  permiteEscalonamentoGerencia: boolean;
  onChangePermiteEscalonamentoGerencia: (valor: boolean) => void;
  etapas: ServicoEtapaEquipeInput[];
  onChangeEtapas: (novasEtapas: ServicoEtapaEquipeInput[]) => void;
  colaboradoresPrestadores: UsuarioLoja[];
  onDuracaoTotalCalculada?: (duracaoTotalMinutos: number) => void;
  childrenIndividual?: React.ReactNode;
}

function formatarMinutosRelativos(min: number): string {
  const safe = Math.max(0, Math.round(min));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ConstrutorEtapasEquipeServico: React.FC<ConstrutorEtapasEquipeServicoProps> = ({
  modoAtendimento,
  onChangeModoAtendimento,
  permiteEscalonamentoGerencia,
  onChangePermiteEscalonamentoGerencia,
  etapas,
  onChangeEtapas,
  colaboradoresPrestadores,
  onDuracaoTotalCalculada,
  childrenIndividual
}) => {
  const etapaCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const indiceNovaEtapaScrollRef = useRef<number | null>(null);

  useEffect(() => {
    const indiceAlvo = indiceNovaEtapaScrollRef.current;
    if (indiceAlvo === null) return;
    const cardEl = etapaCardRefs.current[indiceAlvo];
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      indiceNovaEtapaScrollRef.current = null;
    }
  }, [etapas.length]);

  const duracaoTotalCalculada = useMemo(() => {
    if (modoAtendimento !== 'equipe' || etapas.length === 0) return 0;
    return etapas.reduce((max, et) => {
      const fim = Math.max(0, Number(et.offset_minutos) || 0) + Math.max(5, Number(et.duracao_minutos) || 30);
      return Math.max(max, fim);
    }, 0);
  }, [modoAtendimento, etapas]);

  useEffect(() => {
    if (modoAtendimento === 'equipe' && duracaoTotalCalculada > 0 && onDuracaoTotalCalculada) {
      onDuracaoTotalCalculada(duracaoTotalCalculada);
    }
  }, [modoAtendimento, duracaoTotalCalculada, onDuracaoTotalCalculada]);

  // Agrupa etapas na linha do tempo resumida (janelas simultâneas vs sequenciais)
  const resumoLinhaDoTempo = useMemo(() => {
    if (etapas.length === 0) return '';
    const ordenadas = [...etapas]
      .map((et, idx) => ({
        nome: et.nome_etapa.trim() || `Etapa ${idx + 1}`,
        inicio: Math.max(0, Number(et.offset_minutos) || 0),
        fim: Math.max(0, Number(et.offset_minutos) || 0) + Math.max(5, Number(et.duracao_minutos) || 30)
      }))
      .sort((a, b) => a.inicio - b.inicio || a.fim - b.fim);

    const grupos: Array<{ inicio: number; fim: number; nomes: string[] }> = [];
    for (const item of ordenadas) {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && item.inicio < ultimo.fim) {
        ultimo.fim = Math.max(ultimo.fim, item.fim);
        ultimo.nomes.push(item.nome);
      } else {
        grupos.push({ inicio: item.inicio, fim: item.fim, nomes: [item.nome] });
      }
    }

    return grupos
      .map((g) => {
        const faixa = `${formatarMinutosRelativos(g.inicio)}–${formatarMinutosRelativos(g.fim)}`;
        const sufixo = g.nomes.length > 1 ? ' (simultâneos)' : '';
        return `${faixa} ${g.nomes.join(' + ')}${sufixo}`;
      })
      .join(' → ');
  }, [etapas]);

  const handleSelecionarModo = (novoModo: ModoAtendimentoServico) => {
    onChangeModoAtendimento(novoModo);
    if (novoModo === 'equipe' && etapas.length === 0) {
      onChangeEtapas([
        {
          ordem: 1,
          nome_etapa: 'Etapa 1',
          offset_minutos: 0,
          duracao_minutos: 60,
          profissionais_ids: []
        }
      ]);
    }
  };

  const adicionarEtapa = () => {
    const proximoOffset =
      etapas.length > 0
        ? Math.max(...etapas.map((e) => (Number(e.offset_minutos) || 0) + (Number(e.duracao_minutos) || 30)))
        : 0;
    const novoIndice = etapas.length;
    indiceNovaEtapaScrollRef.current = novoIndice;
    onChangeEtapas([
      ...etapas,
      {
        ordem: novoIndice + 1,
        nome_etapa: `Etapa ${novoIndice + 1}`,
        offset_minutos: proximoOffset,
        duracao_minutos: 60,
        profissionais_ids: []
      }
    ]);
  };

  const removerEtapa = (index: number) => {
    if (etapas.length <= 1) return;
    const filtradas = etapas
      .filter((_, idx) => idx !== index)
      .map((et, idx) => ({ ...et, ordem: idx + 1 }));
    onChangeEtapas(filtradas);
  };

  const moverEtapa = (index: number, direcao: -1 | 1) => {
    const novoIndex = index + direcao;
    if (novoIndex < 0 || novoIndex >= etapas.length) return;
    const copia = [...etapas];
    const [item] = copia.splice(index, 1);
    copia.splice(novoIndex, 0, item);
    onChangeEtapas(copia.map((et, idx) => ({ ...et, ordem: idx + 1 })));
  };

  const atualizarEtapa = (index: number, parcial: Partial<ServicoEtapaEquipeInput>) => {
    onChangeEtapas(
      etapas.map((et, idx) => (idx === index ? { ...et, ...parcial } : et))
    );
  };

  const toggleProfissionalEtapa = (index: number, usuarioId: string) => {
    const etapaAtual = etapas[index];
    if (!etapaAtual) return;
    const atuais = etapaAtual.profissionais_ids || [];
    const novos = atuais.includes(usuarioId)
      ? atuais.filter((id) => id !== usuarioId)
      : [...atuais, usuarioId];
    atualizarEtapa(index, { profissionais_ids: novos });
  };

  return (
    <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
      {/* Seletor de Tipo de Execução */}
      <div className="space-y-2">
        <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
          <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Tipo de Execução do Serviço</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleSelecionarModo('individual')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex items-start gap-3 ${
              modoAtendimento === 'individual'
                ? 'bg-emerald-50 border-emerald-400 text-black ring-2 ring-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-white'
                : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100 dark:bg-slate-900/50 dark:border-slate-700 dark:text-slate-200'
            }`}
          >
            <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center shrink-0">
              <User className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-sm font-bold block">Profissional Individual</span>
                {modoAtendimento === 'individual' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <span className="text-xs text-slate-700 dark:text-slate-300 block mt-0.5">
                1 profissional executa o serviço inteiro (cliente escolhe na agenda).
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelecionarModo('equipe')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex items-start gap-3 ${
              modoAtendimento === 'equipe'
                ? 'bg-emerald-50 border-emerald-400 text-black ring-2 ring-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-white'
                : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100 dark:bg-slate-900/50 dark:border-slate-700 dark:text-slate-200'
            }`}
          >
            <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-sm font-bold block">Equipe / Etapas (Simultâneas ou Sequenciais)</span>
                {modoAtendimento === 'equipe' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <span className="text-xs text-slate-700 dark:text-slate-300 block mt-0.5">
                Pacote multi-profissional com alocação automática (ex: Dia de Noiva, Spa Day).
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Fluxo Individual preservado */}
      {modoAtendimento === 'individual' ? (
        childrenIndividual
      ) : (
        <div className="space-y-4 p-3.5 sm:p-4 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-black dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Roteiro de Etapas da Equipe</span>
              </h4>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                Use <strong>Início após (min)</strong> igual para etapas <strong>simultâneas</strong> (ex: 0 e 0) ou somado para etapas <strong>sequenciais</strong> (ex: 90).
              </p>
            </div>
            <button
              type="button"
              onClick={adicionarEtapa}
              className="px-3 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar Etapa</span>
            </button>
          </div>

          {/* Lista de Etapas */}
          <div className="space-y-3">
            {etapas.map((etapa, index) => {
              const inicioMin = Math.max(0, Number(etapa.offset_minutos) || 0);
              const duracaoMin = Math.max(5, Number(etapa.duracao_minutos) || 30);
              const fimMin = inicioMin + duracaoMin;
              const ehSimultaneaComOutra = etapas.some(
                (outra, oIdx) =>
                  oIdx !== index &&
                  Math.max(0, Number(outra.offset_minutos) || 0) < fimMin &&
                  inicioMin < Math.max(0, Number(outra.offset_minutos) || 0) + Math.max(5, Number(outra.duracao_minutos) || 30)
              );

              return (
                <div
                  key={etapa.id || `etapa-idx-${index}`}
                  ref={(el) => {
                    etapaCardRefs.current[index] = el;
                  }}
                  className="p-3.5 rounded-xl bg-white dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-black dark:text-white text-xs font-extrabold">
                        Etapa {index + 1}
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-lg">
                        {formatarMinutosRelativos(inicioMin)} – {formatarMinutosRelativos(fimMin)}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-black dark:text-slate-200 border border-slate-300 dark:border-slate-700">
                        {ehSimultaneaComOutra ? 'Simultânea' : 'Sequencial'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => moverEtapa(index, -1)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer transition"
                        title="Mover para cima"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === etapas.length - 1}
                        onClick={() => moverEtapa(index, 1)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer transition"
                        title="Mover para baixo"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={etapas.length <= 1}
                        onClick={() => removerEtapa(index)}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30 disabled:opacity-40 cursor-pointer transition"
                        title="Remover etapa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-bold text-black dark:text-slate-200 mb-1">
                        Nome da Etapa *
                      </label>
                      <input
                        type="text"
                        value={etapa.nome_etapa}
                        onChange={(e) => atualizarEtapa(index, { nome_etapa: e.target.value })}
                        placeholder="Ex: Cabelo / Penteado, Maquiagem, Manicure..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-black dark:text-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-black dark:text-slate-200 mb-1">
                        Início após (min)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={5}
                        value={etapa.offset_minutos}
                        onChange={(e) =>
                          atualizarEtapa(index, {
                            offset_minutos: Math.max(0, Number(e.target.value) || 0)
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-black dark:text-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-black dark:text-slate-200 mb-1">
                        Duração (min)
                      </label>
                      <input
                        type="number"
                        min={5}
                        step={5}
                        value={etapa.duracao_minutos}
                        onChange={(e) =>
                          atualizarEtapa(index, {
                            duracao_minutos: Math.max(5, Number(e.target.value) || 30)
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-black dark:text-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Profissionais habilitados nesta etapa */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-black dark:text-slate-200">
                        Profissionais habilitados para "{etapa.nome_etapa || `Etapa ${index + 1}`}"
                      </span>
                      {colaboradoresPrestadores.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const todosIds = colaboradoresPrestadores.map((c) => c.id);
                            const todosMarcados = todosIds.every((id) =>
                              (etapa.profissionais_ids || []).includes(id)
                            );
                            atualizarEtapa(index, {
                              profissionais_ids: todosMarcados ? [] : Array.from(new Set(todosIds))
                            });
                          }}
                          className="text-xs font-bold text-emerald-800 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {colaboradoresPrestadores.every((c) =>
                            (etapa.profissionais_ids || []).includes(c.id)
                          )
                            ? 'Desmarcar todos'
                            : 'Selecionar todos'}
                        </button>
                      )}
                    </div>

                    {colaboradoresPrestadores.length === 0 ? (
                      <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 text-black text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Nenhum colaborador com serviços agendáveis ativo na loja.</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {colaboradoresPrestadores.map((colab) => {
                          const marcado = (etapa.profissionais_ids || []).includes(colab.id);
                          return (
                            <label
                              key={colab.id}
                              className={`flex items-center gap-2 p-2 rounded-xl border text-xs cursor-pointer transition select-none ${
                                marcado
                                  ? 'bg-emerald-50 border-emerald-400 text-black dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-white'
                                  : 'bg-slate-50 border-slate-300 text-black hover:bg-slate-100 dark:bg-slate-900/50 dark:border-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={marcado}
                                onChange={() => toggleProfissionalEtapa(index, colab.id)}
                                className="rounded border-slate-400 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span className="font-bold truncate">
                                {colab.nome_completo || colab.nome}
                              </span>
                              {colab.especialidade_cargo && (
                                <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                  ({colab.especialidade_cargo})
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Rodapé do Card: botão rápido para adicionar próxima etapa */}
                  <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                    <button
                      type="button"
                      onClick={adicionarEtapa}
                      className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-semibold text-xs inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adicionar Etapa</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Linha do Tempo Visual Resumida + Duração Calculada */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-[#0B0F17] border border-emerald-300 dark:border-emerald-500/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-black dark:text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Linha do Tempo do Pacote</span>
              </span>
              <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-black dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40">
                Duração total calculada: {duracaoTotalCalculada} min
              </span>
            </div>
            <p className="text-xs font-semibold text-black dark:text-slate-200 leading-relaxed">
              {resumoLinhaDoTempo || 'Adicione ao menos uma etapa para visualizar o roteiro.'}
            </p>
          </div>

          {/* Escalonamento Gerencial */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={permiteEscalonamentoGerencia}
              onChange={(e) => onChangePermiteEscalonamentoGerencia(e.target.checked)}
              className="mt-0.5 rounded border-slate-400 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
            />
            <div>
              <span className="text-xs font-bold text-black dark:text-white block">
                Permitir escalonamento para Gerência / Owner quando a equipe estiver incompleta
              </span>
              <span className="text-xs text-slate-700 dark:text-slate-300 block mt-0.5">
                Se algum profissional estiver ocupado no horário desejado, o pedido não é bloqueado: entra como <strong>Aguardando Alocação da Gerência</strong> para encaixe manual na Agenda.
              </span>
            </div>
          </label>
        </div>
      )}
    </div>
  );
};
