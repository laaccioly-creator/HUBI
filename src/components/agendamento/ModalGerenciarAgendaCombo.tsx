import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  Clock,
  Users,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MessageCircle,
  UserCheck,
  Plus,
  Coffee,
  Link2,
  Save
} from 'lucide-react';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { useTheme } from '../../contexts/ThemeContext';
import {
  agendamentoService,
  extrairDataExecucaoDeAlocacao,
  formatarDataPtBr,
  obterDataHojeBrasilYmd,
  somarDiasYmd
} from '../../services/agendamentoService';
import type { AgendamentoServico, ConflitoProfissionalEtapa } from '../../types/agendamento';
import type { Loja, UsuarioLoja } from '../../types';

interface EtapaAgendaDraft {
  key: string;
  alocacaoId?: string;
  etapaId: string;
  ordem: number;
  nomeEtapa: string;
  duracaoMinutos: number;
  diasAntecedencia: number;
  dataExecucao: string;
  horaInicio: string;
  horaFim: string;
  profissionalId: string;
  ajustadaPorPrazoCurto?: boolean;
  dataOriginalPassada?: string | null;
}

interface IntervaloAgendaCombo {
  id: string;
  data: string;
  inicio: string;
  fim: string;
}

interface ModalGerenciarAgendaComboProps {
  isOpen: boolean;
  onClose: () => void;
  agendamento: AgendamentoServico;
  loja: Loja;
  usuarioResponsavelId?: string | null;
  colaboradoresPrestadores: UsuarioLoja[];
  onAgendaConfirmada: (agendamentoAtualizado: AgendamentoServico) => void;
}

const timeToMin = (hhmm: string): number => {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

const minToTime = (mins: number): string => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
};

const formatHoraDeIso = (iso?: string | null, fallback?: string): string => {
  if (iso) {
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    }
  }
  return (fallback || '09:00').slice(0, 5);
};

/**
 * Calcula a duração líquida real de um dia pela união dos intervalos [inicio, fim] ocupados,
 * evitando dupla contagem de etapas que acontecem em execução simultânea.
 */
const calcularMinutosUniaoIntervalos = (faixas: Array<[number, number]>): number => {
  const validas = faixas
    .filter(([ini, fim]) => Number.isFinite(ini) && Number.isFinite(fim) && fim > ini)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (validas.length === 0) return 0;

  let total = 0;
  let [curIni, curFim] = validas[0];
  for (let i = 1; i < validas.length; i++) {
    const [ini, fim] = validas[i];
    if (ini <= curFim) {
      curFim = Math.max(curFim, fim);
    } else {
      total += curFim - curIni;
      curIni = ini;
      curFim = fim;
    }
  }
  total += curFim - curIni;
  return total;
};

/**
 * Recalcula em cascata o início/término das etapas afetadas por intervalos cadastrados por data,
 * preservando intacto o snapshot base (`etapasBase`) e mantendo alinhamento simultâneo entre
 * etapas que compartilham o mesmo horário inicial.
 */
const recalcularEtapasComIntervalos = (
  etapasBase: EtapaAgendaDraft[],
  intervalos: IntervaloAgendaCombo[]
): EtapaAgendaDraft[] => {
  if (intervalos.length === 0) {
    return etapasBase.map((e) => ({ ...e }));
  }

  const intervalosPorData = new Map<string, Array<{ iniMin: number; fimMin: number }>>();
  for (const iv of intervalos) {
    const iniMin = timeToMin(iv.inicio);
    const fimMin = timeToMin(iv.fim);
    if (!iv.data || fimMin <= iniMin) continue;
    const lista = intervalosPorData.get(iv.data) || [];
    lista.push({ iniMin, fimMin });
    intervalosPorData.set(iv.data, lista);
  }

  if (intervalosPorData.size === 0) {
    return etapasBase.map((e) => ({ ...e }));
  }

  for (const [, lista] of intervalosPorData) {
    lista.sort((a, b) => a.iniMin - b.iniMin || a.fimMin - b.fimMin);
  }

  const resultado = etapasBase.map((e) => ({ ...e }));
  const indicesPorData = new Map<string, number[]>();
  resultado.forEach((et, idx) => {
    const dt = et.dataExecucao || '';
    if (!intervalosPorData.has(dt)) return;
    const arr = indicesPorData.get(dt) || [];
    arr.push(idx);
    indicesPorData.set(dt, arr);
  });

  for (const [dt, indices] of indicesPorData) {
    const ivsDia = intervalosPorData.get(dt) || [];
    if (ivsDia.length === 0) continue;

    indices.sort(
      (ia, ib) =>
        timeToMin(resultado[ia].horaInicio) - timeToMin(resultado[ib].horaInicio) ||
        resultado[ia].ordem - resultado[ib].ordem
    );

    const gruposPorIni = new Map<number, number[]>();
    for (const idx of indices) {
      const iniBase = timeToMin(resultado[idx].horaInicio);
      const grp = gruposPorIni.get(iniBase) || [];
      grp.push(idx);
      gruposPorIni.set(iniBase, grp);
    }

    const chavesIniOrdenadas = Array.from(gruposPorIni.keys()).sort((a, b) => a - b);
    let fimGrupoAnteriorEmpurrado: number | null = null;

    for (const iniBase of chavesIniOrdenadas) {
      const grpIndices = gruposPorIni.get(iniBase) || [];
      let grupoIni = iniBase;
      let grupoDeslocado = false;

      if (fimGrupoAnteriorEmpurrado !== null && grupoIni < fimGrupoAnteriorEmpurrado) {
        grupoIni = fimGrupoAnteriorEmpurrado;
        grupoDeslocado = true;
      }

      let colidiu = true;
      while (colidiu) {
        colidiu = false;
        for (const iv of ivsDia) {
          const algumColide = grpIndices.some((idx) => {
            const et = resultado[idx];
            const dur = Math.max(
              5,
              et.duracaoMinutos || timeToMin(et.horaFim) - timeToMin(et.horaInicio)
            );
            return grupoIni < iv.fimMin && grupoIni + dur > iv.iniMin;
          });
          if (algumColide) {
            grupoIni = iv.fimMin;
            grupoDeslocado = true;
            colidiu = true;
            break;
          }
        }
      }

      let maxFimGrupo = grupoIni;
      for (const idx of grpIndices) {
        const et = resultado[idx];
        const dur = Math.max(
          5,
          et.duracaoMinutos || timeToMin(et.horaFim) - timeToMin(et.horaInicio)
        );
        const fim = grupoIni + dur;
        if (fim > maxFimGrupo) maxFimGrupo = fim;
        if (grupoDeslocado) {
          resultado[idx] = {
            ...et,
            horaInicio: minToTime(grupoIni),
            horaFim: minToTime(fim)
          };
        }
      }

      if (grupoDeslocado) {
        fimGrupoAnteriorEmpurrado = Math.max(fimGrupoAnteriorEmpurrado ?? 0, maxFimGrupo);
      } else if (fimGrupoAnteriorEmpurrado !== null) {
        fimGrupoAnteriorEmpurrado = Math.max(fimGrupoAnteriorEmpurrado, maxFimGrupo);
      }
    }
  }

  return resultado;
};

export const ModalGerenciarAgendaCombo: React.FC<ModalGerenciarAgendaComboProps> = ({
  isOpen,
  onClose,
  agendamento,
  loja,
  usuarioResponsavelId,
  colaboradoresPrestadores,
  onAgendaConfirmada
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-gerenciar-agenda-combo');
  const { isDark } = useTheme();

  const [etapasBase, setEtapasBase] = useState<EtapaAgendaDraft[]>([]);
  const [intervalos, setIntervalos] = useState<IntervaloAgendaCombo[]>([]);
  const [formIntervaloAberto, setFormIntervaloAberto] = useState(false);
  const [novoIntervaloData, setNovoIntervaloData] = useState('');
  const [novoIntervaloInicio, setNovoIntervaloInicio] = useState('12:00');
  const [novoIntervaloFim, setNovoIntervaloFim] = useState('13:00');
  const [erroIntervalo, setErroIntervalo] = useState<string | null>(null);
  const [dropdownJuntoComKey, setDropdownJuntoComKey] = useState<string | null>(null);
  const dropdownJuntoComBtnRef = useRef<HTMLButtonElement | null>(null);
  const dropdownJuntoComMenuRef = useRef<HTMLDivElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
  } | null>(null);

  const calcularPosicaoPopoverPorRect = useCallback((rect: DOMRect) => {
    const margem = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const right = Math.max(margem, vw - rect.right);
    const espacoAbaixo = vh - rect.bottom - margem;
    const espacoAcima = rect.top - margem;

    if (espacoAbaixo < 260 && espacoAcima > espacoAbaixo) {
      return {
        bottom: vh - rect.top + 6,
        right,
        maxHeight: Math.max(160, Math.min(340, espacoAcima - 6)),
      };
    }

    return {
      top: rect.bottom + 6,
      right,
      maxHeight: Math.max(160, Math.min(340, espacoAbaixo - 6)),
    };
  }, []);

  const atualizarPosicaoPopover = useCallback(() => {
    if (!dropdownJuntoComBtnRef.current) return;
    const rect = dropdownJuntoComBtnRef.current.getBoundingClientRect();
    if (
      (rect.width === 0 && rect.height === 0) ||
      !Number.isFinite(rect.top) ||
      !Number.isFinite(rect.bottom) ||
      !Number.isFinite(rect.right)
    ) {
      return;
    }
    setPopoverPos(calcularPosicaoPopoverPorRect(rect));
  }, [calcularPosicaoPopoverPorRect]);
  const [conflitos, setConflitos] = useState<Record<string, Record<string, ConflitoProfissionalEtapa>>>({});
  const [verificandoConflitos, setVerificandoConflitos] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [snapshotInicial, setSnapshotInicial] = useState<string>('');
  const [resultadoEnvio, setResultadoEnvio] = useState<{
    agendamentoAtualizado: AgendamentoServico;
    manualUrl: string | null;
    envioAutomatico: boolean;
  } | null>(null);

  const etapasDraft = useMemo(
    () => recalcularEtapasComIntervalos(etapasBase, intervalos),
    [etapasBase, intervalos]
  );

  const montarSnapshotCombo = useCallback(
    (lista: EtapaAgendaDraft[]) =>
      JSON.stringify(
        lista.map((e) => ({
          key: e.key,
          dataExecucao: e.dataExecucao,
          horaInicio: e.horaInicio,
          horaFim: e.horaFim,
          profissionalId: e.profissionalId,
        }))
      ),
    []
  );

  const snapshotAtual = useMemo(
    () => montarSnapshotCombo(etapasDraft),
    [etapasDraft, montarSnapshotCombo]
  );

  const isDirty = Boolean(snapshotInicial && snapshotAtual !== snapshotInicial);
  const precisaConfirmacaoInicial = Boolean(
    agendamento &&
      (Boolean(agendamento.requer_acao_gerencia) ||
        agendamento.status_agendamento === 'aguardando_alocacao_gerencia' ||
        agendamento.status_agendamento === 'pre_agendado' ||
        (agendamento.alocacoes_equipe || []).some((a) => a.status_alocacao === 'pendente_gerencia'))
  );

  const dataHojeStr = useMemo(() => obterDataHojeBrasilYmd(), [isOpen]);
  const limiteHorasDia = Math.max(1, Number(loja?.limite_horas_combo_dia || 6));

  // Hidrata rascunho inicial a partir das alocações atuais
  useEffect(() => {
    if (!isOpen || !agendamento) return;
    setErro(null);
    setResultadoEnvio(null);

    const alocs = [...(agendamento.alocacoes_equipe || [])].sort(
      (a, b) =>
        (a.data_execucao || extrairDataExecucaoDeAlocacao(a.data_hora_inicio, agendamento.data_agendamento)).localeCompare(
          b.data_execucao || extrairDataExecucaoDeAlocacao(b.data_hora_inicio, agendamento.data_agendamento)
        ) ||
        (a.etapa?.ordem ?? 999) - (b.etapa?.ordem ?? 999) ||
        a.data_hora_inicio.localeCompare(b.data_hora_inicio)
    );

    const drafts: EtapaAgendaDraft[] = alocs.map((al, idx) => {
      const hIni = formatHoraDeIso(al.data_hora_inicio, agendamento.hora_inicio);
      const hFim = formatHoraDeIso(al.data_hora_fim, agendamento.hora_fim);
      const dur = Math.max(5, Number(al.etapa?.duracao_minutos || timeToMin(hFim) - timeToMin(hIni) || 30));
      const dtSalva =
        al.data_execucao ||
        extrairDataExecucaoDeAlocacao(al.data_hora_inicio, agendamento.data_agendamento) ||
        agendamento.data_agendamento;
      const diasAnt = Number(al.dias_antecedencia || 0);
      const veioPassada = Boolean(dtSalva && dtSalva < dataHojeStr);
      const referenciaIdealDia0 = agendamento.data_evento || agendamento.data_agendamento;
      const dtIdeal = diasAnt > 0 ? somarDiasYmd(referenciaIdealDia0, -diasAnt) : referenciaIdealDia0;
      const pisoInicio = agendamento.data_agendamento && agendamento.data_agendamento > dataHojeStr
        ? agendamento.data_agendamento
        : dataHojeStr;
      const ajustadaPrazo = veioPassada || (diasAnt > 0 && dtIdeal < pisoInicio);
      const dtExec = veioPassada ? dataHojeStr : dtSalva;

      return {
        key: al.id || `${al.etapa_id}_${idx}`,
        alocacaoId: al.id,
        etapaId: al.etapa_id,
        ordem: Number(al.etapa?.ordem || idx + 1),
        nomeEtapa: al.etapa?.nome_etapa || `Etapa ${idx + 1}`,
        duracaoMinutos: dur,
        diasAntecedencia: diasAnt,
        dataExecucao: dtExec,
        horaInicio: hIni,
        horaFim: hFim,
        profissionalId: al.profissional_id || '',
        ajustadaPorPrazoCurto: ajustadaPrazo,
        dataOriginalPassada: veioPassada ? dtSalva : null
      };
    });

    setEtapasBase(drafts);
    setSnapshotInicial(montarSnapshotCombo(drafts));
    setIntervalos([]);
    setFormIntervaloAberto(false);
    setErroIntervalo(null);
    setDropdownJuntoComKey(null);
  }, [isOpen, agendamento, dataHojeStr, montarSnapshotCombo]);

  // Fechar popover "Junto com" ao clicar fora, rolar container ou pressionar ESC e reposicionar em resize
  useEffect(() => {
    if (!dropdownJuntoComKey) {
      setPopoverPos(null);
      return;
    }

    if (dropdownJuntoComBtnRef.current) {
      atualizarPosicaoPopover();
    }

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const clicouNoBotao = dropdownJuntoComBtnRef.current?.contains(target);
      const clicouNoMenu = dropdownJuntoComMenuRef.current?.contains(target);
      if (!clicouNoBotao && !clicouNoMenu) {
        setDropdownJuntoComKey(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDropdownJuntoComKey(null);
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && dropdownJuntoComMenuRef.current?.contains(target)) return;
      setDropdownJuntoComKey(null);
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', atualizarPosicaoPopover);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', atualizarPosicaoPopover);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [dropdownJuntoComKey, atualizarPosicaoPopover]);

  // Verifica conflitos em tempo real sempre que datas/horários mudam
  useEffect(() => {
    if (!isOpen || !loja?.id || !agendamento?.id || etapasDraft.length === 0) return;

    let ativo = true;
    const timer = window.setTimeout(() => {
      setVerificandoConflitos(true);
      agendamentoService
        .buscarConflitosMultiDatasGerencia(
          loja.id,
          agendamento.id,
          etapasDraft.map((e) => ({
            key: e.key,
            etapaId: e.etapaId,
            dataExecucao: e.dataExecucao,
            horaInicio: e.horaInicio,
            horaFim: e.horaFim
          }))
        )
        .then((res) => {
          if (ativo) setConflitos(res);
        })
        .catch(() => undefined)
        .finally(() => {
          if (ativo) setVerificandoConflitos(false);
        });
    }, 220);

    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, loja?.id, agendamento?.id, etapasDraft]);

  const atualizarEtapa = (
    key: string,
    campo: 'dataExecucao' | 'horaInicio' | 'horaFim' | 'profissionalId',
    valor: string
  ) => {
    setEtapasBase((prev) =>
      prev.map((et) => {
        if (et.key !== key) return et;
        if (campo === 'horaInicio') {
          const novoFim = minToTime(timeToMin(valor) + et.duracaoMinutos);
          return { ...et, horaInicio: valor, horaFim: novoFim };
        }
        if (campo === 'horaFim') {
          const durCalc = Math.max(5, timeToMin(valor) - timeToMin(et.horaInicio));
          return { ...et, horaFim: valor, duracaoMinutos: durCalc };
        }
        return { ...et, [campo]: valor };
      })
    );
  };

  // Resumo por dia (união de intervalos para duração real de permanência) + soft limit diário
  const resumoPorDia = useMemo(() => {
    const mapa = new Map<
      string,
      { data: string; faixas: Array<[number, number]>; etapas: EtapaAgendaDraft[] }
    >();
    const ordenadas = [...etapasDraft].sort(
      (a, b) => a.dataExecucao.localeCompare(b.dataExecucao) || a.horaInicio.localeCompare(b.horaInicio)
    );
    for (const et of ordenadas) {
      const dt = et.dataExecucao || agendamento.data_agendamento;
      const atual = mapa.get(dt) || { data: dt, faixas: [], etapas: [] };
      const iniMin = timeToMin(et.horaInicio);
      const fimMin = timeToMin(et.horaFim);
      if (fimMin > iniMin) {
        atual.faixas.push([iniMin, fimMin]);
      }
      atual.etapas.push(et);
      mapa.set(dt, atual);
    }
    const limiteMin = limiteHorasDia * 60;
    return Array.from(mapa.values()).map((d) => {
      const totalMinutos = calcularMinutosUniaoIntervalos(d.faixas);
      return {
        data: d.data,
        totalMinutos,
        etapas: d.etapas,
        excedeTeto: totalMinutos > limiteMin
      };
    });
  }, [etapasDraft, agendamento.data_agendamento, limiteHorasDia]);

  // Análise de sobreposição interna entre etapas do combo (simultaneidade vs conflito do mesmo profissional)
  const analiseSimultaneidade = useMemo(() => {
    const profissionaisEmUsoNoHorarioPorKey: Record<string, Set<string>> = {};
    const conflitoMesmoProfissionalPorKey: Record<string, string[]> = {};
    const simultaneoDistintoPorKey: Record<string, boolean> = {};

    for (const et of etapasDraft) {
      const iniA = timeToMin(et.horaInicio);
      const fimA = timeToMin(et.horaFim);
      const emUso = new Set<string>();
      const conflitosProf: string[] = [];
      let temSimultaneoDistinto = false;

      if (et.dataExecucao && fimA > iniA) {
        for (const outra of etapasDraft) {
          if (outra.key === et.key || outra.dataExecucao !== et.dataExecucao) continue;
          const iniB = timeToMin(outra.horaInicio);
          const fimB = timeToMin(outra.horaFim);
          if (fimB <= iniB) continue;

          if (iniA < fimB && fimA > iniB) {
            if (outra.profissionalId) {
              emUso.add(outra.profissionalId);
            }
            if (et.profissionalId && outra.profissionalId) {
              if (et.profissionalId === outra.profissionalId) {
                conflitosProf.push(outra.nomeEtapa);
              } else {
                temSimultaneoDistinto = true;
              }
            }
          }
        }
      }

      profissionaisEmUsoNoHorarioPorKey[et.key] = emUso;
      if (conflitosProf.length > 0) {
        conflitoMesmoProfissionalPorKey[et.key] = conflitosProf;
      }
      simultaneoDistintoPorKey[et.key] = temSimultaneoDistinto && conflitosProf.length === 0;
    }

    const temConflitoProfissionalInterno = Object.keys(conflitoMesmoProfissionalPorKey).length > 0;

    return {
      profissionaisEmUsoNoHorarioPorKey,
      conflitoMesmoProfissionalPorKey,
      simultaneoDistintoPorKey,
      temConflitoProfissionalInterno
    };
  }, [etapasDraft]);

  const reorganizarEtapasMesmoDia = (
    base: EtapaAgendaDraft[],
    dataAlvo: string,
    acao:
      | { tipo: 'vincular'; keyA: string; keyB: string }
      | { tipo: 'desvincular'; key: string }
  ): EtapaAgendaDraft[] => {
    const durEfetiva = (e: EtapaAgendaDraft) =>
      Math.max(5, e.duracaoMinutos || timeToMin(e.horaFim) - timeToMin(e.horaInicio));

    const etapasDiaOrig = base.filter((e) => e.dataExecucao === dataAlvo);
    if (etapasDiaOrig.length < 2) return base;

    const inicioDiaMin = Math.min(...etapasDiaOrig.map((e) => timeToMin(e.horaInicio)));

    // Mapear vínculos simultâneos já existentes na data alvo antes da reorganização
    const linkAnchorPorEtapa = new Map<EtapaAgendaDraft, EtapaAgendaDraft>();
    for (let i = 0; i < base.length; i++) {
      if (base[i].dataExecucao !== dataAlvo) continue;
      for (let j = 0; j < i; j++) {
        if (base[j].dataExecucao !== dataAlvo) continue;
        if (base[j].horaInicio === base[i].horaInicio) {
          linkAnchorPorEtapa.set(base[i], base[j]);
          break;
        }
      }
    }

    const listaTrabalho = [...base];
    let chaveDeslocadaParaProf: string | null = null;
    let chaveAncoraRef: string | null = null;

    if (acao.tipo === 'vincular') {
      const idxA = base.findIndex((e) => e.key === acao.keyA);
      const idxB = base.findIndex((e) => e.key === acao.keyB);
      if (
        idxA < 0 ||
        idxB < 0 ||
        idxA === idxB ||
        base[idxA].dataExecucao !== dataAlvo ||
        base[idxB].dataExecucao !== dataAlvo
      ) {
        return base;
      }

      const durA = durEfetiva(base[idxA]);
      const durB = durEfetiva(base[idxB]);

      // Durações diferentes -> maior duração é âncora; Durações iguais -> primeira na ordem atual é âncora
      const idxAncora =
        durA !== durB ? (durA > durB ? idxA : idxB) : Math.min(idxA, idxB);
      const idxDeslocado = idxAncora === idxA ? idxB : idxA;

      const etAncora = base[idxAncora];
      const etDeslocado = base[idxDeslocado];

      for (const [k, v] of Array.from(linkAnchorPorEtapa.entries())) {
        if (v === etDeslocado) {
          linkAnchorPorEtapa.delete(k);
        }
      }

      const raizAncora = linkAnchorPorEtapa.get(etAncora) ?? etAncora;
      linkAnchorPorEtapa.set(etDeslocado, raizAncora);

      const posDeslocado = listaTrabalho.indexOf(etDeslocado);
      if (posDeslocado >= 0) {
        listaTrabalho.splice(posDeslocado, 1);
        const posAncora = listaTrabalho.indexOf(etAncora);
        if (posAncora >= 0) {
          listaTrabalho.splice(posAncora + 1, 0, etDeslocado);
        } else {
          listaTrabalho.push(etDeslocado);
        }
      }

      chaveDeslocadaParaProf = etDeslocado.key;
      chaveAncoraRef = etAncora.key;
    } else {
      const etAlvo = base.find((e) => e.key === acao.key);
      if (etAlvo) {
        linkAnchorPorEtapa.delete(etAlvo);
      }
    }

    // Recalcular horários do dia alvo sequencialmente sem deixar buracos
    let cursorMin = inicioDiaMin;
    let primeiroNoDia = true;
    const novoIniPorEtapa = new Map<EtapaAgendaDraft, number>();

    const recalculados = listaTrabalho.map((et) => {
      if (et.dataExecucao !== dataAlvo) return et;

      const dur = durEfetiva(et);
      const anchorEt = linkAnchorPorEtapa.get(et);
      let iniMin: number;

      if (primeiroNoDia) {
        iniMin = inicioDiaMin;
        primeiroNoDia = false;
      } else if (anchorEt && novoIniPorEtapa.has(anchorEt)) {
        iniMin = novoIniPorEtapa.get(anchorEt)!;
      } else {
        iniMin = cursorMin;
      }

      const fimMin = iniMin + dur;
      novoIniPorEtapa.set(et, iniMin);
      cursorMin = Math.max(cursorMin, fimMin);

      return {
        ...et,
        horaInicio: minToTime(iniMin),
        horaFim: minToTime(fimMin)
      };
    });

    if (chaveDeslocadaParaProf) {
      const draftPosIntervalos = recalcularEtapasComIntervalos(recalculados, intervalos);
      const draftAlvo = draftPosIntervalos.find((e) => e.key === chaveDeslocadaParaProf);
      const draftAncora = chaveAncoraRef
        ? draftPosIntervalos.find((e) => e.key === chaveAncoraRef)
        : undefined;

      if (draftAlvo) {
        const iniAlvo = timeToMin(draftAlvo.horaInicio);
        const fimAlvo = timeToMin(draftAlvo.horaFim);
        const profsOcupados = new Set<string>();
        if (draftAncora?.profissionalId) profsOcupados.add(draftAncora.profissionalId);

        for (const outra of draftPosIntervalos) {
          if (outra.key === draftAlvo.key || outra.dataExecucao !== dataAlvo || !outra.profissionalId) {
            continue;
          }
          const oIni = timeToMin(outra.horaInicio);
          const oFim = timeToMin(outra.horaFim);
          if (iniAlvo < oFim && fimAlvo > oIni) {
            profsOcupados.add(outra.profissionalId);
          }
        }

        const precisaTrocarProf =
          !draftAlvo.profissionalId || profsOcupados.has(draftAlvo.profissionalId);
        if (precisaTrocarProf) {
          const conflitosEtapa = conflitos[draftAlvo.key] || conflitos[draftAlvo.etapaId] || {};
          const profLivre =
            colaboradoresPrestadores.find(
              (p) => !profsOcupados.has(p.id) && !conflitosEtapa[p.id]?.ocupado
            )?.id ||
            colaboradoresPrestadores.find((p) => !profsOcupados.has(p.id))?.id ||
            draftAlvo.profissionalId;

          return recalculados.map((et) =>
            et.key === chaveDeslocadaParaProf ? { ...et, profissionalId: profLivre } : et
          );
        }
      }
    }

    return recalculados;
  };

  const handleVincularJuntoCom = (keyA: string, keyB: string, dataAlvo: string) => {
    setEtapasBase((prev) =>
      reorganizarEtapasMesmoDia(prev, dataAlvo, { tipo: 'vincular', keyA, keyB })
    );
    setDropdownJuntoComKey(null);
  };

  const handleDesvincularJuntoCom = (key: string, dataAlvo: string) => {
    setEtapasBase((prev) =>
      reorganizarEtapasMesmoDia(prev, dataAlvo, { tipo: 'desvincular', key })
    );
  };

  const algumDiaExcedeTeto = resumoPorDia.some((d) => d.excedeTeto);

  const abrirFormularioIntervalo = () => {
    const diaMaiorCarga = [...resumoPorDia].sort((a, b) => b.totalMinutos - a.totalMinutos)[0];
    setNovoIntervaloData(diaMaiorCarga?.data || resumoPorDia[0]?.data || agendamento.data_agendamento);
    setNovoIntervaloInicio('12:00');
    setNovoIntervaloFim('13:00');
    setErroIntervalo(null);
    setFormIntervaloAberto(true);
  };

  const handleAplicarIntervalo = () => {
    setErroIntervalo(null);
    if (!novoIntervaloData || !novoIntervaloInicio || !novoIntervaloFim) {
      setErroIntervalo('Selecione a data, o início e o fim do intervalo.');
      return;
    }
    if (timeToMin(novoIntervaloFim) <= timeToMin(novoIntervaloInicio)) {
      setErroIntervalo('O horário de término do intervalo deve ser maior que o início.');
      return;
    }

    const novo: IntervaloAgendaCombo = {
      id: `iv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      data: novoIntervaloData,
      inicio: novoIntervaloInicio,
      fim: novoIntervaloFim
    };

    setIntervalos((prev) =>
      [...prev, novo].sort(
        (a, b) => a.data.localeCompare(b.data) || a.inicio.localeCompare(b.inicio)
      )
    );
    setFormIntervaloAberto(false);
  };

  const handleRemoverIntervalo = (id: string) => {
    setIntervalos((prev) => prev.filter((iv) => iv.id !== id));
  };
  const todasAlocadas =
    etapasDraft.length > 0 &&
    etapasDraft.every(
      (e) =>
        Boolean(e.profissionalId) &&
        Boolean(e.dataExecucao) &&
        Boolean(e.horaInicio) &&
        Boolean(e.horaFim) &&
        timeToMin(e.horaFim) > timeToMin(e.horaInicio)
    );

  const algumaAjustadaPorPrazo = etapasDraft.some((e) => e.ajustadaPorPrazoCurto);
  const podeSalvar =
    !resultadoEnvio &&
    !salvando &&
    todasAlocadas &&
    !analiseSimultaneidade.temConflitoProfissionalInterno &&
    (isDirty || precisaConfirmacaoInicial);

  const handleSalvarEConfirmar = async () => {
    setErro(null);
    if (!todasAlocadas) {
      setErro('Preencha data, horário válido e profissional para todas as etapas do combo.');
      return;
    }
    if (etapasDraft.some((e) => !e.dataExecucao || e.dataExecucao < dataHojeStr)) {
      setErro('Ajuste todas as datas anteriores a hoje antes de confirmar a agenda.');
      return;
    }
    if (analiseSimultaneidade.temConflitoProfissionalInterno) {
      setErro('Conflito interno: há profissional alocado em mais de uma etapa do combo no mesmo horário.');
      return;
    }

    setSalvando(true);
    try {
      const res = await agendamentoService.confirmarESalvarAgendaCombo({
        lojaId: loja.id,
        loja,
        agendamento,
        usuarioResponsavelId,
        enviarWhatsapp: true,
        etapasEditadas: etapasDraft.map((e) => ({
          alocacaoId: e.alocacaoId,
          etapaId: e.etapaId,
          profissionalId: e.profissionalId,
          dataExecucao: e.dataExecucao,
          horaInicio: e.horaInicio,
          horaFim: e.horaFim,
          diasAntecedencia: e.diasAntecedencia
        }))
      });

      if (!res.envioAutomatico && res.manualUrl && typeof window !== 'undefined') {
        window.open(res.manualUrl, '_blank', 'noopener,noreferrer');
      }

      setSnapshotInicial(snapshotAtual);
      onAgendaConfirmada(res.agendamentoAtualizado);
      onClose();
    } catch (err: any) {
      setErro(err?.message || 'Não foi possível salvar e confirmar a agenda do combo.');
    } finally {
      setSalvando(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !salvando) onClose();
      }}
    >
      <div
        className={`w-full max-w-3xl max-h-[90vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-white'
            : 'bg-white border-slate-200 text-black'
        }`}
      >
        {/* Cabeçalho limpo de alto contraste */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-emerald-700 shrink-0" />
              <h3 className="text-base font-extrabold truncate">
                Editar & Confirmar Agenda do Combo
              </h3>
            </div>
            <p className={`text-xs mt-0.5 truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              {agendamento.produto?.nome || 'Combo de Serviços'} • Cliente: <strong>{agendamento.cliente_nome}</strong>
            </p>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px]">
              {agendamento.data_evento && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-black border border-emerald-300 font-bold">
                  Evento: {formatarDataPtBr(agendamento.data_evento)}
                  {agendamento.hora_evento ? ` às ${String(agendamento.hora_evento).slice(0, 5)}` : ''}
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md bg-white text-black border border-slate-300 font-semibold">
                Início solicitado pelo cliente: <strong>{formatarDataPtBr(agendamento.data_agendamento)}</strong>
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!resultadoEnvio && (
              <button
                type="button"
                disabled={!podeSalvar}
                onClick={handleSalvarEConfirmar}
                className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 transition ${
                  !podeSalvar
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                    : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400 cursor-pointer shadow-sm'
                }`}
              >
                {salvando ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar Alterações</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={salvando}
              onClick={onClose}
              className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-black transition cursor-pointer shrink-0"
              title="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {resultadoEnvio ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl border border-emerald-300 bg-emerald-50 text-black space-y-2">
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>Cronograma do combo salvo e confirmado!</span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed">
                  {resultadoEnvio.envioAutomatico
                    ? 'A notificação completa com o cronograma foi enviada automaticamente ao WhatsApp do cliente.'
                    : 'O cronograma foi confirmado na agenda da loja. Clique abaixo para enviar a confirmação pronta ao WhatsApp do cliente.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                {resultadoEnvio.manualUrl && (
                  <button
                    type="button"
                    onClick={() => window.open(resultadoEnvio.manualUrl!, '_blank', 'noopener,noreferrer')}
                    className="bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold rounded-xl px-4 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      {resultadoEnvio.envioAutomatico
                        ? 'Abrir / Reenviar no WhatsApp'
                        : 'Enviar Cronograma no WhatsApp'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 font-semibold rounded-xl px-4 py-2.5 text-xs cursor-pointer transition"
                >
                  Concluir e Fechar
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Aviso de etapas ajustadas por prazo ideal de antecedência curto */}
              {algumaAjustadaPorPrazo && (
                <div className="p-3 rounded-xl bg-white border border-slate-200 border-l-4 border-l-amber-500 text-black text-xs flex items-start gap-2.5 shadow-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">
                      Etapa(s) antecipada(s) ajustada(s) para a partir de hoje
                    </span>
                    <span className="text-[11px] text-slate-700">
                      O prazo ideal de antecedência de alguma etapa já havia passado para a data do evento; ajustamos automaticamente para encaixe a partir de {formatarDataPtBr(dataHojeStr)}.
                    </span>
                  </div>
                </div>
              )}

              {/* Alerta informativo de Soft Limit diário */}
              {algumDiaExcedeTeto && (
                <div className="p-3 rounded-xl border border-slate-200 border-l-4 border-l-amber-500 bg-white text-black text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold block">
                      Carga diária acima do limite automático ({limiteHorasDia}h/dia)
                    </span>
                    <span className="text-[11px] text-slate-700">
                      Você pode ajustar datas ou manter o encaixe manual normalmente; o sistema não bloqueia a gravação pela equipe autorizada.
                    </span>
                  </div>
                </div>
              )}

              {/* Intervalos / Pausas no Cronograma por Data */}
              <div
                className={`p-3.5 rounded-xl border space-y-3 ${
                  isDark ? 'bg-slate-800/60 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Coffee className={`w-4 h-4 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`} />
                    <span className={`text-xs font-extrabold uppercase tracking-wide ${isDark ? 'text-white' : 'text-black'}`}>
                      Intervalos / Pausas no Cronograma
                    </span>
                  </div>
                  {!formIntervaloAberto && (
                    <button
                      type="button"
                      onClick={abrirFormularioIntervalo}
                      className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 font-semibold rounded-xl px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Incluir Intervalo</span>
                    </button>
                  )}
                </div>

                {formIntervaloAberto && (
                  <div
                    className={`p-3 rounded-xl border space-y-3 ${
                      isDark ? 'bg-slate-900/80 border-slate-700' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Data do Intervalo
                        </label>
                        <select
                          value={novoIntervaloData}
                          onChange={(e) => setNovoIntervaloData(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        >
                          {resumoPorDia.map((dia) => {
                            const horas = Math.floor(dia.totalMinutos / 60);
                            const mins = dia.totalMinutos % 60;
                            const cargaFmt = mins > 0 ? `${horas}h ${mins}min` : `${horas}h`;
                            return (
                              <option key={dia.data} value={dia.data}>
                                {formatarDataPtBr(dia.data)} ({cargaFmt})
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Início do Intervalo
                        </label>
                        <input
                          type="time"
                          value={novoIntervaloInicio}
                          onChange={(e) => setNovoIntervaloInicio(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        />
                      </div>

                      <div>
                        <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                          Fim do Intervalo
                        </label>
                        <input
                          type="time"
                          value={novoIntervaloFim}
                          onChange={(e) => setNovoIntervaloFim(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                        />
                      </div>
                    </div>

                    {erroIntervalo && (
                      <p className="text-[11px] font-semibold text-rose-600">{erroIntervalo}</p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormIntervaloAberto(false);
                          setErroIntervalo(null);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold cursor-pointer transition"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleAplicarIntervalo}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold cursor-pointer transition"
                      >
                        Aplicar Intervalo
                      </button>
                    </div>
                  </div>
                )}

                {intervalos.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {intervalos.map((iv) => {
                      const durMin = Math.max(0, timeToMin(iv.fim) - timeToMin(iv.inicio));
                      return (
                        <div
                          key={iv.id}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                            isDark
                              ? 'bg-slate-900 border-slate-700 text-slate-100'
                              : 'bg-white border-slate-300 text-black'
                          }`}
                        >
                          <span>
                            {formatarDataPtBr(iv.data)} • Intervalo: {iv.inicio} às {iv.fim} ({durMin} min)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoverIntervalo(iv.id)}
                            className={`p-0.5 rounded-md transition cursor-pointer ${
                              isDark
                                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                : 'text-slate-500 hover:text-rose-700 hover:bg-rose-50'
                            }`}
                            title="Remover intervalo e restaurar horários desta data"
                            aria-label="Remover intervalo"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  !formIntervaloAberto && (
                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Adicione pausas de almoço ou lanche por data para deslocar automaticamente as etapas afetadas.
                    </p>
                  )
                )}
              </div>

              {/* Lista editável de etapas */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-emerald-700" />
                    <span>Etapas & Execução ({etapasDraft.length})</span>
                  </h4>
                  {verificandoConflitos && (
                    <span className="text-[11px] text-slate-600 inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Verificando conflitos...
                    </span>
                  )}
                </div>

                {etapasDraft.map((et, idx) => {
                  const conflitosEtapa = conflitos[et.key] || conflitos[et.etapaId] || {};
                  const conflitoAtual = et.profissionalId ? conflitosEtapa[et.profissionalId] : undefined;
                  const profsEmUsoHorario =
                    analiseSimultaneidade.profissionaisEmUsoNoHorarioPorKey[et.key] || new Set<string>();
                  const conflitosMesmoProf =
                    analiseSimultaneidade.conflitoMesmoProfissionalPorKey[et.key] || [];
                  const ehSimultaneoDistinto = Boolean(
                    analiseSimultaneidade.simultaneoDistintoPorKey[et.key]
                  );

                  const etapasMesmoDia = etapasDraft
                    .map((outra, outraIdx) => ({ outra, outraIdx }))
                    .filter(
                      ({ outra }) =>
                        outra.key !== et.key && outra.dataExecucao === et.dataExecucao
                    );
                  const ancoraJuntoCom = etapasMesmoDia.find(
                    ({ outra, outraIdx }) =>
                      outraIdx < idx && outra.horaInicio === et.horaInicio
                  );

                  return (
                    <div
                      key={et.key}
                      className={`p-3.5 rounded-xl border space-y-3 ${
                        conflitosMesmoProf.length > 0
                          ? isDark
                            ? 'bg-rose-950/30 border-rose-500/60'
                            : 'bg-rose-50/40 border-rose-300'
                          : isDark
                          ? 'bg-slate-800/70 border-slate-700'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded-lg bg-white text-black border border-slate-300 text-[11px] font-black">
                            #{idx + 1}
                          </span>
                          <span className="text-sm font-bold truncate">{et.nomeEtapa}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
                          {ehSimultaneoDistinto && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-900 border border-emerald-300 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              Simultâneo • Profissionais distintos
                            </span>
                          )}
                          {ancoraJuntoCom && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-950 border border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-700 font-semibold">
                              <Link2 className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" />
                              <span>
                                Junto com: #{ancoraJuntoCom.outraIdx + 1} {ancoraJuntoCom.outra.nomeEtapa}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDesvincularJuntoCom(et.key, et.dataExecucao)}
                                className="p-0.5 rounded hover:bg-emerald-200/70 dark:hover:bg-emerald-800/60 cursor-pointer transition"
                                title="Desvincular e restaurar sequenciamento normal do dia"
                                aria-label="Desvincular etapa"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          )}
                          {etapasMesmoDia.length > 0 && (
                            <div className="relative">
                              <button
                                ref={dropdownJuntoComKey === et.key ? dropdownJuntoComBtnRef : null}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (dropdownJuntoComKey === et.key) {
                                    setDropdownJuntoComKey(null);
                                    setPopoverPos(null);
                                  } else {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    dropdownJuntoComBtnRef.current = e.currentTarget;
                                    setPopoverPos(calcularPosicaoPopoverPorRect(rect));
                                    setDropdownJuntoComKey(et.key);
                                  }
                                }}
                                className="bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 font-semibold rounded-lg px-2.5 py-1 text-xs sm:text-sm inline-flex items-center gap-1.5 transition cursor-pointer"
                                title="Agrupar esta etapa no mesmo horário de outro serviço da mesma data"
                              >
                                <Link2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Junto com</span>
                              </button>

                              {dropdownJuntoComKey === et.key &&
                                popoverPos &&
                                typeof document !== 'undefined' &&
                                createPortal(
                                  <div
                                    ref={dropdownJuntoComMenuRef}
                                    onClick={(e) => e.stopPropagation()}
                                    onMouseDown={(e) => e.stopPropagation()}
                                    style={{
                                      top: popoverPos.top,
                                      bottom: popoverPos.bottom,
                                      right: popoverPos.right,
                                      maxHeight: popoverPos.maxHeight,
                                      zIndex: 10000,
                                    }}
                                    className={`fixed z-[10000] w-72 sm:w-80 max-w-[calc(100vw-2rem)] overflow-y-auto border shadow-2xl rounded-xl p-2 space-y-1 ${
                                      isDark
                                        ? 'bg-[#0f172a] border-slate-700 text-slate-100'
                                        : 'bg-white border-slate-300 text-black'
                                    }`}
                                  >
                                    <span
                                      className={`block px-2 py-1 text-[11px] font-bold uppercase tracking-wide border-b ${
                                        isDark
                                          ? 'text-slate-200 border-slate-800'
                                          : 'text-black border-slate-200'
                                      }`}
                                    >
                                      Executar junto com ({formatarDataPtBr(et.dataExecucao)}):
                                    </span>
                                    {etapasMesmoDia.map(({ outra, outraIdx }) => {
                                      const durOutra = Math.max(
                                        5,
                                        timeToMin(outra.horaFim) - timeToMin(outra.horaInicio)
                                      );
                                      const mesmoHorario = outra.horaInicio === et.horaInicio;
                                      return (
                                        <button
                                          key={outra.key}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleVincularJuntoCom(et.key, outra.key, et.dataExecucao);
                                          }}
                                          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-start justify-between gap-2 cursor-pointer transition ${
                                            mesmoHorario
                                              ? isDark
                                                ? 'bg-emerald-950/50 text-emerald-200 border border-emerald-700'
                                                : 'bg-emerald-50 text-emerald-950 border border-emerald-300'
                                              : isDark
                                                ? 'hover:bg-slate-800 text-slate-100'
                                                : 'hover:bg-slate-100 text-black'
                                          }`}
                                        >
                                          <span className="whitespace-normal break-words leading-snug text-left">
                                            #{outraIdx + 1} {outra.nomeEtapa} ({outra.horaInicio}–
                                            {outra.horaFim} • {durOutra} min)
                                          </span>
                                          {mesmoHorario && (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>,
                                  document.body
                                )}
                            </div>
                          )}
                          {et.ajustadaPorPrazoCurto && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 font-semibold">
                              Prazo curto — ajustada
                            </span>
                          )}
                          {et.diasAntecedencia > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-900 border border-slate-200 font-semibold">
                              Ideal sugerido: {et.diasAntecedencia}d antes
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-white text-black border border-slate-300 font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-700" />
                            {Math.max(5, timeToMin(et.horaFim) - timeToMin(et.horaInicio))} min
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold mb-1">Data de Execução</label>
                          <input
                            type="date"
                            min={dataHojeStr}
                            value={et.dataExecucao}
                            onChange={(e) => atualizarEtapa(et.key, 'dataExecucao', e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold mb-1">Início</label>
                          <input
                            type="time"
                            value={et.horaInicio}
                            onChange={(e) => atualizarEtapa(et.key, 'horaInicio', e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold mb-1">Término</label>
                          <input
                            type="time"
                            value={et.horaFim}
                            onChange={(e) => atualizarEtapa(et.key, 'horaFim', e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold mb-1">Profissional</label>
                          <select
                            value={et.profissionalId}
                            onChange={(e) => atualizarEtapa(et.key, 'profissionalId', e.target.value)}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-black text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-400"
                          >
                            <option value="">Selecionar profissional...</option>
                            {colaboradoresPrestadores.map((prof) => {
                              const conf = conflitosEtapa[prof.id];
                              const emOutraEtapa = profsEmUsoHorario.has(prof.id);
                              const sufixoStatus = emOutraEtapa
                                ? ' (Em outra etapa neste horário)'
                                : conf?.ocupado
                                ? ` (${conf.motivo || 'Ocupado'})`
                                : ' (Livre)';
                              return (
                                <option key={prof.id} value={prof.id}>
                                  {prof.nome_completo}
                                  {sufixoStatus}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>

                      {conflitosMesmoProf.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-rose-100 border border-rose-300 text-rose-950 text-[11px] font-bold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                          <span>
                            Conflito: este profissional já está alocado em outra etapa do combo neste horário (
                            {conflitosMesmoProf.join(', ')}). Escolha outro profissional ou ajuste o horário.
                          </span>
                        </div>
                      )}

                      {conflitoAtual?.ocupado && (
                        <div className="p-2 rounded-lg bg-amber-100 border border-amber-300 text-black text-[11px] font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                          <span>Atenção: {conflitoAtual.motivo}. Encaixe manual permitido mediante sua validação.</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Resumo Agrupado por Dia */}
              {resumoPorDia.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <h4 className="text-xs font-extrabold uppercase tracking-wide">
                    Resumo da Carga por Dia
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {resumoPorDia.map((dia) => {
                      const horas = Math.floor(dia.totalMinutos / 60);
                      const mins = dia.totalMinutos % 60;
                      const cargaFmt = mins > 0 ? `${horas}h ${mins}min` : `${horas}h`;
                      return (
                        <div
                          key={dia.data}
                          className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                            dia.excedeTeto
                              ? 'bg-amber-50 border-amber-300 text-black'
                              : 'bg-white border-slate-200 text-black'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-bold block">{formatarDataPtBr(dia.data)}</span>
                            <span className="text-[11px] text-slate-600">
                              {dia.etapas.length} etapa(s)
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold border ${
                              dia.excedeTeto
                                ? 'bg-amber-200 text-black border-amber-400'
                                : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                            }`}
                          >
                            {cargaFmt}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {erro && (
                <div className="p-3 rounded-xl border border-rose-300 bg-rose-50 text-rose-900 text-xs font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{erro}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Rodapé */}
        {!resultadoEnvio && (
          <div
            className={`px-5 py-3.5 border-t flex items-center justify-end gap-2 shrink-0 ${
              isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <button
              type="button"
              disabled={salvando}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-black border border-slate-300 text-xs font-semibold cursor-pointer transition"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
