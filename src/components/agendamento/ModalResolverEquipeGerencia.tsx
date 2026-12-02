import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Users,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  UserCheck,
  Calendar
} from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { agendamentoService, formatarDataPtBr } from '../../services/agendamentoService';
import type {
  AgendamentoServico,
  ConflitoProfissionalEtapa,
  ServicoEtapaEquipe
} from '../../types/agendamento';
import type { Loja, UsuarioLoja } from '../../types';

interface ModalResolverEquipeGerenciaProps {
  isOpen: boolean;
  onClose: () => void;
  agendamento: AgendamentoServico | null;
  loja: Loja | null | undefined;
  gerenteUsuarioId?: string | null;
  colaboradoresPrestadores: UsuarioLoja[];
  onEquipeResolvida: () => void;
}

function formatarHoraIsoLocal(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

export const ModalResolverEquipeGerencia: React.FC<ModalResolverEquipeGerenciaProps> = ({
  isOpen,
  onClose,
  agendamento,
  loja,
  gerenteUsuarioId,
  colaboradoresPrestadores,
  onEquipeResolvida
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-resolver-equipe-gerencia');
  const { mostrarSucesso, mostrarErro, mostrarToast } = useFeedbackModal();

  const [carregando, setCarregando] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [etapasServico, setEtapasServico] = useState<ServicoEtapaEquipe[]>([]);
  const [conflitosPorEtapa, setConflitosPorEtapa] = useState<
    Record<string, Record<string, ConflitoProfissionalEtapa>>
  >({});
  const [profissionaisSelecionados, setProfissionaisSelecionados] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen || !agendamento || !loja?.id) return;
    let ativo = true;
    setCarregando(true);

    const iniciais: Record<string, string> = {};
    (agendamento.alocacoes_equipe || []).forEach((aloc) => {
      if (aloc.etapa_id && aloc.profissional_id) {
        iniciais[aloc.etapa_id] = aloc.profissional_id;
      }
    });
    setProfissionaisSelecionados(iniciais);

    Promise.all([
      agendamentoService.listarEtapasEquipeServico(loja.id, agendamento.produto_id),
      agendamentoService.buscarConflitosEtapasGerencia(loja.id, agendamento)
    ])
      .then(([etapas, conflitos]) => {
        if (!ativo) return;
        setEtapasServico(etapas);
        setConflitosPorEtapa(conflitos);
      })
      .catch((err) => {
        console.error('[ModalResolverEquipeGerencia] Erro ao carregar etapas/conflitos:', err);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, [isOpen, agendamento, loja?.id]);

  // Monta roteiro unificado ordenando por horário de início e ordem da etapa
  const linhasEtapas = useMemo(() => {
    if (!agendamento) return [];
    const alocacoes = agendamento.alocacoes_equipe || [];

    if (alocacoes.length > 0) {
      return [...alocacoes]
        .sort(
          (a, b) =>
            (a.etapa?.ordem ?? 999) - (b.etapa?.ordem ?? 999) ||
            a.data_hora_inicio.localeCompare(b.data_hora_inicio)
        )
        .map((aloc, idx) => {
          const etapaInfo = etapasServico.find((e) => e.id === aloc.etapa_id) || aloc.etapa;
          const iniMs = Date.parse(aloc.data_hora_inicio);
          const fimMs = Date.parse(aloc.data_hora_fim);
          const ehSimultanea = alocacoes.some(
            (outra) =>
              outra.id !== aloc.id &&
              Date.parse(outra.data_hora_inicio) < fimMs &&
              iniMs < Date.parse(outra.data_hora_fim)
          );
          return {
            alocacaoId: aloc.id,
            etapaId: aloc.etapa_id,
            ordem: etapaInfo?.ordem ?? idx + 1,
            nomeEtapa: etapaInfo?.nome_etapa || `Etapa ${idx + 1}`,
            dataHoraInicio: aloc.data_hora_inicio,
            dataHoraFim: aloc.data_hora_fim,
            horaInicioFmt: formatarHoraIsoLocal(aloc.data_hora_inicio),
            horaFimFmt: formatarHoraIsoLocal(aloc.data_hora_fim),
            statusAlocacao: aloc.status_alocacao,
            profissionaisHabilitados: etapaInfo?.profissionais || [],
            ehSimultanea
          };
        });
    }

    // Fallback caso não haja linhas pré-gravadas em agendamento_alocacoes_equipe
    const baseMs = Date.parse(`${agendamento.data_agendamento}T${(agendamento.hora_inicio || '09:00').slice(0, 5)}:00`);
    return etapasServico.map((et, idx) => {
      const iniIso = new Date(baseMs + et.offset_minutos * 60000).toISOString();
      const fimIso = new Date(baseMs + (et.offset_minutos + et.duracao_minutos) * 60000).toISOString();
      const iniMs = Date.parse(iniIso);
      const fimMs = Date.parse(fimIso);
      const ehSimultanea = etapasServico.some((outra) => {
        if (outra.id === et.id) return false;
        const oIni = baseMs + outra.offset_minutos * 60000;
        const oFim = oIni + outra.duracao_minutos * 60000;
        return oIni < fimMs && iniMs < oFim;
      });
      return {
        alocacaoId: undefined,
        etapaId: et.id,
        ordem: et.ordem || idx + 1,
        nomeEtapa: et.nome_etapa,
        dataHoraInicio: iniIso,
        dataHoraFim: fimIso,
        horaInicioFmt: formatarHoraIsoLocal(iniIso),
        horaFimFmt: formatarHoraIsoLocal(fimIso),
        statusAlocacao: 'pendente_gerencia' as const,
        profissionaisHabilitados: et.profissionais || [],
        ehSimultanea
      };
    });
  }, [agendamento, etapasServico]);

  const todasDefinidas =
    linhasEtapas.length > 0 &&
    linhasEtapas.every((linha) => Boolean(profissionaisSelecionados[linha.etapaId]));

  // Detecta se o mesmo profissional foi selecionado em duas etapas sobrepostas dentro deste próprio agendamento
  const conflitoInternoPorEtapa = useMemo(() => {
    const mapa: Record<string, string> = {};
    for (const linhaA of linhasEtapas) {
      const profA = profissionaisSelecionados[linhaA.etapaId];
      if (!profA) continue;
      const iniA = Date.parse(linhaA.dataHoraInicio);
      const fimA = Date.parse(linhaA.dataHoraFim);
      const colisao = linhasEtapas.find((linhaB) => {
        if (linhaB.etapaId === linhaA.etapaId) return false;
        if (profissionaisSelecionados[linhaB.etapaId] !== profA) return false;
        const iniB = Date.parse(linhaB.dataHoraInicio);
        const fimB = Date.parse(linhaB.dataHoraFim);
        return iniA < fimB && fimA > iniB;
      });
      if (colisao) {
        mapa[linhaA.etapaId] = `Este colaborador também foi selecionado na etapa simultânea "${colisao.nomeEtapa}".`;
      }
    }
    return mapa;
  }, [linhasEtapas, profissionaisSelecionados]);

  const handleConfirmarEquipe = async () => {
    if (!agendamento || !loja?.id) return;
    if (!todasDefinidas) {
      mostrarErro('Selecione um profissional para todas as etapas antes de confirmar.');
      return;
    }

    setSalvando(true);
    try {
      const res = await agendamentoService.resolverAlocacaoEquipeGerencia({
        lojaId: loja.id,
        loja,
        agendamento,
        gerenteUsuarioId,
        alocacoesDefinidas: linhasEtapas.map((linha) => ({
          alocacaoId: linha.alocacaoId,
          etapaId: linha.etapaId,
          profissionalId: profissionaisSelecionados[linha.etapaId],
          dataHoraInicio: linha.dataHoraInicio,
          dataHoraFim: linha.dataHoraFim
        }))
      });

      if (res.envioAutomatico) {
        mostrarSucesso('Equipe definida, agendamento confirmado e cliente notificado via WhatsApp!');
      } else {
        mostrarSucesso('Equipe definida e agendamento confirmado com sucesso!');
        if (res.manualUrl) {
          mostrarToast('WhatsApp automático indisponível: abrindo link manual para enviar confirmação ao cliente.', 'info');
          window.open(res.manualUrl, '_blank');
        }
      }

      onEquipeResolvida();
      onClose();
    } catch (err: unknown) {
      console.error('[ModalResolverEquipeGerencia] Erro ao confirmar equipe:', err);
      mostrarErro(
        err instanceof Error ? err.message : 'Não foi possível salvar a equipe do agendamento.'
      );
    } finally {
      setSalvando(false);
    }
  };

  if (!isOpen || !agendamento) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
      <div className="bg-white dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-black dark:text-white">
        {/* Cabeçalho */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50 dark:bg-slate-900/60 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-300 text-black border border-emerald-400 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-black dark:text-white">
                  Montar / Resolver Equipe do Atendimento
                </h3>
                {(agendamento.requer_acao_gerencia || agendamento.status_agendamento === 'aguardando_alocacao_gerencia') && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-200 text-black border border-amber-400">
                    Escalonado para Gerência
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mt-0.5">
                {agendamento.produto?.nome || 'Serviço em Equipe'} • Cliente: <strong>{agendamento.cliente_nome}</strong>
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2 mt-1">
                <span className="inline-flex items-center gap-1 font-bold">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {formatarDataPtBr(agendamento.data_agendamento)}
                </span>
                <span className="inline-flex items-center gap-1 font-bold">
                  <Clock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  {(agendamento.hora_inicio || '').slice(0, 5)} às {(agendamento.hora_fim || '').slice(0, 5)}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {agendamento.motivo_escalonamento && (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-black text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold block">Motivo do Escalonamento:</span>
                <span>{agendamento.motivo_escalonamento}</span>
              </div>
            </div>
          )}

          {carregando ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span>Carregando roteiro de etapas e disponibilidade da equipe...</span>
            </div>
          ) : linhasEtapas.length === 0 ? (
            <div className="p-4 rounded-xl border border-slate-300 bg-slate-50 text-black text-xs text-center">
              Nenhuma etapa cadastrada encontrada para este serviço.
            </div>
          ) : (
            <div className="space-y-3">
              {linhasEtapas.map((linha) => {
                const profSelecionadoId = profissionaisSelecionados[linha.etapaId] || '';
                const conflitosEtapa = conflitosPorEtapa[linha.etapaId] || {};
                const conflitoSelecionado = profSelecionadoId ? conflitosEtapa[profSelecionadoId] : undefined;
                const conflitoMesmoPacote = conflitoInternoPorEtapa[linha.etapaId];

                const habilitadosIds = new Set(linha.profissionaisHabilitados.map((p) => p.id));
                const opcoesOrdenadas = [
                  ...linha.profissionaisHabilitados,
                  ...colaboradoresPrestadores.filter((c) => !habilitadosIds.has(c.id))
                ];

                const ocupadosNestaJanela = opcoesOrdenadas
                  .map((p) => ({ prof: p, info: conflitosEtapa[p.id] }))
                  .filter((x) => x.info?.ocupado);

                return (
                  <div
                    key={linha.etapaId}
                    className={`p-4 rounded-xl border space-y-3 ${
                      !profSelecionadoId
                        ? 'bg-amber-50/70 border-amber-300 dark:bg-amber-500/10 dark:border-amber-500/40'
                        : 'bg-white border-slate-300 dark:bg-slate-900/50 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-black dark:text-white text-xs font-extrabold">
                          Etapa {linha.ordem}
                        </span>
                        <h4 className="text-sm font-black text-black dark:text-white">
                          {linha.nomeEtapa}
                        </h4>
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
                          {linha.horaInicioFmt} – {linha.horaFimFmt}
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-black border border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
                          {linha.ehSimultanea ? 'Simultânea' : 'Sequencial'}
                        </span>
                      </div>

                      {!profSelecionadoId ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-200 text-black border border-amber-400">
                          Pendente de Alocação
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 inline-flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5" />
                          Definido
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-black dark:text-slate-200">
                        Profissional Responsável por esta Etapa *
                      </label>
                      <select
                        value={profSelecionadoId}
                        onChange={(e) =>
                          setProfissionaisSelecionados((prev) => ({
                            ...prev,
                            [linha.etapaId]: e.target.value
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-black dark:text-white text-xs font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="">-- Selecionar profissional --</option>
                        {opcoesOrdenadas.map((prof) => {
                          const conf = conflitosEtapa[prof.id];
                          const ehHab = habilitadosIds.has(prof.id) || habilitadosIds.size === 0;
                          const rotuloHab = ehHab ? '' : ' [Outro prestador da loja]';
                          const rotuloConf = conf?.ocupado ? ` ⚠️ ${conf.motivo || 'Ocupado'}` : ' ✓ Livre';
                          return (
                            <option key={prof.id} value={prof.id}>
                              {prof.nome_completo || prof.nome}
                              {prof.especialidade_cargo ? ` (${prof.especialidade_cargo})` : ''}
                              {rotuloHab}
                              {rotuloConf}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {conflitoSelecionado?.ocupado && (
                      <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 text-black text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          <strong>Aviso de sobreposição:</strong> este profissional já possui compromisso nesta janela ({conflitoSelecionado.motivo}). Ao confirmar, você autoriza o encaixe/remanejamento gerencial.
                        </span>
                      </div>
                    )}

                    {conflitoMesmoPacote && (
                      <div className="p-2.5 rounded-xl border border-rose-300 bg-rose-50 text-black text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                        <span>{conflitoMesmoPacote}</span>
                      </div>
                    )}

                    {ocupadosNestaJanela.length > 0 && (
                      <p className="text-[11px] text-slate-700 dark:text-slate-400">
                        <strong>Ocupados nesta janela:</strong>{' '}
                        {ocupadosNestaJanela
                          .map((x) => `${x.prof.nome_completo} (${x.info?.motivo || 'Ocupado'})`)
                          .join(' • ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={salvando}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 text-xs font-bold transition cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={salvando || carregando || !todasDefinidas}
            onClick={() => void handleConfirmarEquipe()}
            className="px-5 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs sm:text-sm font-black inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-xs"
          >
            {salvando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>Confirmar Equipe e Aprovar Agendamento</span>
          </button>
        </div>
      </div>
    </div>
  );
};
