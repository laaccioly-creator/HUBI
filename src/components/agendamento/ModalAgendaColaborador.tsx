import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  X,
  Calendar,
  Clock,
  ChevronLeft,
  ChevronRight,
  Building2,
  Home,
  AlertTriangle,
  ExternalLink,
  Loader2,
  User,
  CheckCircle2,
  CalendarOff
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../contexts/ThemeContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  agendamentoService,
  extrairDataExecucaoDeAlocacao,
  formatarDataPtBr,
  isAgendamentoAtrasado,
  minutesToTimeString,
  obterDataHojeBrasilYmd,
  somarDiasYmd,
  timeStringToMinutes
} from '../../services/agendamentoService';
import { obterDataLocalYYYYMMDD } from '../../utils/dateTime';
import type { AgendamentoServico, StatusAgendamento } from '../../types/agendamento';

export interface ModalAgendaColaboradorProps {
  aberto: boolean;
  onClose: () => void;
  lojaId: string;
  colaborador: {
    id: string;
    nome_completo: string;
    especialidade_cargo?: string | null;
    url_foto?: string | null;
  };
}

interface ExpedienteDiaResolvido {
  ativo: boolean;
  customizado: boolean;
  horaInicio: string;
  horaFim: string;
  temIntervalo: boolean;
  intervaloInicio?: string | null;
  intervaloFim?: string | null;
}

interface BloqueioDiaResumo {
  id: string;
  motivo: string;
  dia_inteiro: boolean;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  observacoes?: string | null;
}

interface CompromissoDiaItem {
  id: string;
  horaInicio: string;
  horaFim: string;
  servicoNome: string;
  etapaNome?: string | null;
  clienteNome: string;
  modalidadeLocal: string;
  status: StatusAgendamento;
  atrasado: boolean;
}

interface SlotLivreVisual {
  horaInicio: string;
  horaFim: string;
  jaPassou: boolean;
}

const MOTIVO_BLOQUEIO_LABEL: Record<string, string> = {
  ferias: 'Férias',
  atestado_doenca: 'Atestado médico',
  folga_imprevista: 'Folga / Ausência',
  desligamento: 'Desligamento',
  outro: 'Bloqueio de agenda'
};

const extrairHhMmDeIso = (iso?: string | null, fallback?: string): string => {
  if (!iso) return (fallback || '').slice(0, 5);
  const dt = new Date(iso);
  if (!Number.isNaN(dt.getTime())) {
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return (fallback || '').slice(0, 5);
};

export const ModalAgendaColaborador: React.FC<ModalAgendaColaboradorProps> = ({
  aberto,
  onClose,
  lojaId,
  colaborador
}) => {
  const { isDark } = useTheme();
  const navigate = useNavigate();

  useRegisterOverlay(aberto, onClose, 'modal-agenda-colaborador', 'modal');

  const hojeYmd = useMemo(() => obterDataLocalYYYYMMDD(), []);
  const amanhaYmd = useMemo(() => somarDiasYmd(hojeYmd, 1), [hojeYmd]);

  const [dataSelecionada, setDataSelecionada] = useState<string>(hojeYmd);
  const [carregando, setCarregando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);
  const [expedienteDia, setExpedienteDia] = useState<ExpedienteDiaResolvido | null>(null);
  const [bloqueiosDia, setBloqueiosDia] = useState<BloqueioDiaResumo[]>([]);
  const [agendamentosDia, setAgendamentosDia] = useState<AgendamentoServico[]>([]);

  useEffect(() => {
    if (aberto) {
      setDataSelecionada(obterDataLocalYYYYMMDD());
    }
  }, [aberto, colaborador.id]);

  const carregarAgendaDia = useCallback(async () => {
    if (!aberto || !lojaId || !colaborador?.id || !dataSelecionada) return;
    setCarregando(true);
    setErro(null);

    try {
      const [anoStr, mesStr, diaStr] = dataSelecionada.split('-');
      const ano = Number(anoStr);
      const mes = Number(mesStr);
      const dia = Number(diaStr);
      const diaSemana = new Date(ano, mes - 1, dia, 12, 0, 0).getDay();

      const [horariosRes, bloqueiosRes, agsLista] = await Promise.all([
        supabase
          .from('profissional_horarios')
          .select('dia_semana, ativo, hora_inicio, hora_fim, tem_intervalo, intervalo_inicio, intervalo_fim')
          .eq('loja_id', lojaId)
          .eq('usuario_id', colaborador.id),
        supabase
          .from('profissional_bloqueios_agenda')
          .select('id, motivo, dia_inteiro, hora_inicio, hora_fim, observacoes')
          .eq('loja_id', lojaId)
          .eq('usuario_id', colaborador.id)
          .eq('ativo', true)
          .lte('data_inicio', dataSelecionada)
          .gte('data_fim', dataSelecionada),
        agendamentoService.listarAgendamentosLoja({
          lojaId,
          modoPeriodo: 'personalizado',
          dataInicio: dataSelecionada,
          dataFim: dataSelecionada,
          profissionalId: colaborador.id,
          incluirConcluidos: true
        })
      ]);

      const listaHorarios = (horariosRes.data || []) as Array<{
        dia_semana: number;
        ativo?: boolean | null;
        hora_inicio?: string | null;
        hora_fim?: string | null;
        tem_intervalo?: boolean | null;
        intervalo_inicio?: string | null;
        intervalo_fim?: string | null;
      }>;

      if (listaHorarios.length > 0) {
        const regra = listaHorarios.find((h) => Number(h.dia_semana) === diaSemana);
        if (!regra || regra.ativo === false || !regra.hora_inicio || !regra.hora_fim) {
          setExpedienteDia({
            ativo: false,
            customizado: true,
            horaInicio: '',
            horaFim: '',
            temIntervalo: false
          });
        } else {
          setExpedienteDia({
            ativo: true,
            customizado: true,
            horaInicio: String(regra.hora_inicio).slice(0, 5),
            horaFim: String(regra.hora_fim).slice(0, 5),
            temIntervalo: Boolean(regra.tem_intervalo),
            intervaloInicio: regra.intervalo_inicio ? String(regra.intervalo_inicio).slice(0, 5) : null,
            intervaloFim: regra.intervalo_fim ? String(regra.intervalo_fim).slice(0, 5) : null
          });
        }
      } else {
        const diaUtilPadrao = diaSemana >= 1 && diaSemana <= 5;
        setExpedienteDia(
          diaUtilPadrao
            ? {
                ativo: true,
                customizado: false,
                horaInicio: '08:00',
                horaFim: '18:00',
                temIntervalo: true,
                intervaloInicio: '12:00',
                intervaloFim: '13:00'
              }
            : {
                ativo: false,
                customizado: false,
                horaInicio: '',
                horaFim: '',
                temIntervalo: false
              }
        );
      }

      setBloqueiosDia((bloqueiosRes.data || []) as BloqueioDiaResumo[]);
      setAgendamentosDia(
        (agsLista || []).filter(
          (ag) => ag.status_agendamento !== 'cancelado' && ag.status_agendamento !== 'nao_compareceu'
        )
      );
    } catch (err: unknown) {
      console.error('[ModalAgendaColaborador] Erro ao carregar agenda do colaborador:', err);
      setErro('Não foi possível carregar a agenda deste colaborador para a data selecionada.');
      setAgendamentosDia([]);
    } finally {
      setCarregando(false);
    }
  }, [aberto, lojaId, colaborador.id, dataSelecionada]);

  useEffect(() => {
    void carregarAgendaDia();
  }, [carregarAgendaDia]);

  const compromissosDoDia = useMemo<CompromissoDiaItem[]>(() => {
    const itens: CompromissoDiaItem[] = [];
    const agora = new Date();

    for (const ag of agendamentosDia) {
      const atrasado = isAgendamentoAtrasado(ag, agora);
      const alocsProf = (ag.alocacoes_equipe || []).filter(
        (al) =>
          al.profissional_id === colaborador.id &&
          al.status_alocacao !== 'cancelado' &&
          (al.data_execucao || extrairDataExecucaoDeAlocacao(al.data_hora_inicio, ag.data_agendamento)) ===
            dataSelecionada
      );

      if (alocsProf.length > 0) {
        for (const al of alocsProf) {
          itens.push({
            id: `${ag.id}:${al.id}`,
            horaInicio: extrairHhMmDeIso(al.data_hora_inicio, ag.hora_inicio),
            horaFim: extrairHhMmDeIso(al.data_hora_fim, ag.hora_fim),
            servicoNome: ag.produto?.nome || 'Combo de Serviço',
            etapaNome: al.etapa?.nome_etapa || null,
            clienteNome: ag.cliente_nome,
            modalidadeLocal: String(ag.modalidade_local || 'loja'),
            status: ag.status_agendamento,
            atrasado
          });
        }
      } else if (ag.data_agendamento === dataSelecionada) {
        itens.push({
          id: ag.id,
          horaInicio: (ag.hora_inicio || '').slice(0, 5),
          horaFim: (ag.hora_fim || '').slice(0, 5),
          servicoNome: ag.produto?.nome || 'Serviço Agendado',
          etapaNome: null,
          clienteNome: ag.cliente_nome,
          modalidadeLocal: String(ag.modalidade_local || 'loja'),
          status: ag.status_agendamento,
          atrasado
        });
      }
    }

    return itens.sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
  }, [agendamentosDia, colaborador.id, dataSelecionada]);

  const diaInteiroBloqueado = useMemo(
    () => bloqueiosDia.some((b) => b.dia_inteiro === true),
    [bloqueiosDia]
  );

  const slotsLivresDoDia = useMemo<SlotLivreVisual[]>(() => {
    if (!expedienteDia || !expedienteDia.ativo || diaInteiroBloqueado) return [];

    const expIni = timeStringToMinutes(expedienteDia.horaInicio);
    const expFim = timeStringToMinutes(expedienteDia.horaFim);
    if (expFim - expIni < 30) return [];

    const intIni =
      expedienteDia.temIntervalo && expedienteDia.intervaloInicio
        ? timeStringToMinutes(expedienteDia.intervaloInicio)
        : null;
    const intFim =
      expedienteDia.temIntervalo && expedienteDia.intervaloFim
        ? timeStringToMinutes(expedienteDia.intervaloFim)
        : null;

    const faixasBloqueioParcial = bloqueiosDia
      .filter((b) => !b.dia_inteiro && b.hora_inicio && b.hora_fim)
      .map((b) => ({
        inicio: timeStringToMinutes(String(b.hora_inicio)),
        fim: timeStringToMinutes(String(b.hora_fim))
      }));

    const faixasOcupadas = compromissosDoDia.map((c) => ({
      inicio: timeStringToMinutes(c.horaInicio),
      fim: timeStringToMinutes(c.horaFim)
    }));

    const hojeBrasil = obterDataHojeBrasilYmd();
    const agoraMs = Date.now();
    const livres: SlotLivreVisual[] = [];

    for (let min = expIni; min + 30 <= expFim; min += 30) {
      const slotFim = min + 30;
      if (intIni !== null && intFim !== null && min < intFim && slotFim > intIni) {
        continue;
      }
      if (faixasBloqueioParcial.some((b) => min < b.fim && slotFim > b.inicio)) {
        continue;
      }
      if (faixasOcupadas.some((o) => min < o.fim && slotFim > o.inicio)) {
        continue;
      }

      const horaIniStr = minutesToTimeString(min);
      const horaFimStr = minutesToTimeString(slotFim);
      const slotMs = new Date(`${dataSelecionada}T${horaIniStr}:00-03:00`).getTime();
      const jaPassou =
        dataSelecionada < hojeBrasil ||
        (dataSelecionada === hojeBrasil && !Number.isNaN(slotMs) && slotMs <= agoraMs);

      livres.push({
        horaInicio: horaIniStr,
        horaFim: horaFimStr,
        jaPassou
      });
    }

    return livres;
  }, [expedienteDia, diaInteiroBloqueado, bloqueiosDia, compromissosDoDia, dataSelecionada]);

  const badgeStatusCompromisso = (comp: CompromissoDiaItem) => {
    if (comp.atrasado) {
      return (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
            isDark
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              : 'bg-amber-100 text-amber-950 border-amber-300'
          }`}
        >
          <AlertTriangle className="w-2.5 h-2.5" />
          Atrasado
        </span>
      );
    }

    switch (comp.status) {
      case 'confirmado':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              isDark
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-emerald-50 text-emerald-800 border-emerald-300'
            }`}
          >
            Confirmado
          </span>
        );
      case 'em_atendimento':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              isDark
                ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                : 'bg-purple-50 text-purple-800 border-purple-200'
            }`}
          >
            Em atendimento
          </span>
        );
      case 'concluido':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              isDark
                ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                : 'bg-blue-50 text-blue-800 border-blue-200'
            }`}
          >
            Concluído
          </span>
        );
      default:
        return (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              isDark
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            Aguardando
          </span>
        );
    }
  };

  if (!aberto) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark ? 'bg-[#0F172A] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-[#0B111A]' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {colaborador.url_foto ? (
              <img
                src={colaborador.url_foto}
                alt={colaborador.nome_completo}
                className="w-11 h-11 rounded-2xl object-cover border border-emerald-500/40 shrink-0"
              />
            ) : (
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                  isDark
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-emerald-100 text-black border-emerald-300'
                }`}
              >
                <User className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h3 className={`font-black text-base truncate ${isDark ? 'text-white' : 'text-black'}`}>
                Agenda — {colaborador.nome_completo}
              </h3>
              <p className={`text-xs truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {colaborador.especialidade_cargo || 'Profissional de Serviços'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`hubi-btn-close-x p-2 rounded-xl border transition cursor-pointer shrink-0 ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de Seleção Rápida de Data */}
        <div
          className={`px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            isDark ? 'border-slate-800 bg-[#0B111A]/60' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setDataSelecionada(hojeYmd)}
              className={`h-8 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                dataSelecionada === hojeYmd
                  ? isDark
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-emerald-300 text-black border-emerald-400'
                  : isDark
                  ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
              }`}
            >
              Hoje
            </button>

            <button
              type="button"
              onClick={() => setDataSelecionada(amanhaYmd)}
              className={`h-8 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                dataSelecionada === amanhaYmd
                  ? isDark
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-emerald-300 text-black border-emerald-400'
                  : isDark
                  ? 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200'
              }`}
            >
              Amanhã
            </button>

            <div className="inline-flex items-center gap-1 ml-1">
              <button
                type="button"
                onClick={() => setDataSelecionada((prev) => somarDiasYmd(prev, -1))}
                className={`h-8 w-8 rounded-xl border inline-flex items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                }`}
                title="Dia anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDataSelecionada((prev) => somarDiasYmd(prev, 1))}
                className={`h-8 w-8 rounded-xl border inline-flex items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    : 'bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200'
                }`}
                title="Próximo dia"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-500 shrink-0" />
            <input
              type="date"
              value={dataSelecionada}
              onChange={(e) => {
                if (e.target.value) setDataSelecionada(e.target.value);
              }}
              className={`h-8 px-2.5 rounded-xl border text-xs font-bold outline-none focus:ring-1 focus:ring-emerald-500 ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-white'
                  : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>
        </div>

        {/* Corpo */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {carregando ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-500" />
              <span className="text-xs font-bold">Consultando horários do profissional...</span>
            </div>
          ) : erro ? (
            <div
              className={`p-4 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                isDark
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{erro}</span>
            </div>
          ) : (
            <>
              {/* Faixa de Expediente e Bloqueios */}
              <div className="space-y-2">
                {bloqueiosDia.length > 0 && (
                  <div
                    className={`p-3 rounded-2xl border text-xs font-semibold flex items-start gap-2 ${
                      isDark
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-amber-950'
                    }`}
                  >
                    <CalendarOff className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div className="space-y-0.5">
                      {bloqueiosDia.map((b) => (
                        <p key={b.id}>
                          <strong>Ausência / Bloqueio registrado:</strong>{' '}
                          {MOTIVO_BLOQUEIO_LABEL[b.motivo] || 'Ausência'}{' '}
                          {b.dia_inteiro
                            ? '(Dia inteiro)'
                            : `(${String(b.hora_inicio || '').slice(0, 5)} às ${String(b.hora_fim || '').slice(0, 5)})`}
                          {b.observacoes ? ` — ${b.observacoes}` : ''}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  className={`p-3 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 flex-wrap ${
                    !expedienteDia?.ativo || diaInteiroBloqueado
                      ? isDark
                        ? 'bg-slate-800/70 border-slate-700 text-slate-300'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                      : isDark
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
                    {expedienteDia?.ativo && !diaInteiroBloqueado ? (
                      <span>
                        <strong>Expediente ({formatarDataPtBr(dataSelecionada)}):</strong>{' '}
                        {expedienteDia.horaInicio} às {expedienteDia.horaFim}
                        {expedienteDia.temIntervalo &&
                        expedienteDia.intervaloInicio &&
                        expedienteDia.intervaloFim
                          ? ` • Intervalo: ${expedienteDia.intervaloInicio} às ${expedienteDia.intervaloFim}`
                          : ''}
                      </span>
                    ) : (
                      <span>
                        Folga / Sem expediente neste dia ({formatarDataPtBr(dataSelecionada)})
                      </span>
                    )}
                  </div>
                  {expedienteDia && !expedienteDia.customizado && expedienteDia.ativo && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isDark ? 'bg-slate-800 text-slate-300' : 'bg-white text-slate-600 border border-slate-200'
                      }`}
                    >
                      Padrão Seg–Sex
                    </span>
                  )}
                </div>
              </div>

              {/* Compromissos do Dia */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Compromissos Preenchidos ({compromissosDoDia.length})
                  </h4>
                </div>

                {compromissosDoDia.length === 0 ? (
                  <div
                    className={`p-4 rounded-2xl border text-center text-xs font-medium ${
                      isDark
                        ? 'bg-slate-900/60 border-slate-800 text-slate-400'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    Nenhum atendimento marcado para {formatarDataPtBr(dataSelecionada)}.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {compromissosDoDia.map((comp) => {
                      const isExterno =
                        comp.modalidadeLocal === 'externo' || comp.modalidadeLocal === 'domicilio';
                      return (
                        <div
                          key={comp.id}
                          className={`p-3 rounded-2xl border flex items-center justify-between gap-3 flex-wrap ${
                            comp.atrasado
                              ? isDark
                                ? 'bg-amber-950/20 border-amber-500/40'
                                : 'bg-amber-50/70 border-amber-300'
                              : isDark
                              ? 'bg-slate-900/70 border-slate-800'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`px-2.5 py-1.5 rounded-xl text-center border shrink-0 ${
                                isDark
                                  ? 'bg-slate-800 border-slate-700 text-emerald-300'
                                  : 'bg-slate-100 border-slate-200 text-black'
                              }`}
                            >
                              <span className="text-xs font-black block leading-tight">
                                {comp.horaInicio}
                              </span>
                              <span className="text-[10px] opacity-75 block">
                                até {comp.horaFim}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <p className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-black'}`}>
                                {comp.servicoNome}
                                {comp.etapaNome ? ` • ${comp.etapaNome}` : ''}
                              </p>
                              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                Cliente: <strong className={isDark ? 'text-slate-200' : 'text-slate-900'}>{comp.clienteNome}</strong>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isExterno
                                  ? isDark
                                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                  : isDark
                                  ? 'bg-slate-800 text-slate-300 border-slate-700'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {isExterno ? <Home className="w-2.5 h-2.5" /> : <Building2 className="w-2.5 h-2.5" />}
                              {isExterno ? 'Domicílio' : 'Na Loja'}
                            </span>
                            {badgeStatusCompromisso(comp)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Horários Livres do Expediente */}
              {expedienteDia?.ativo && !diaInteiroBloqueado && (
                <div className="space-y-2.5">
                  <h4 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Horários Livres no Expediente ({slotsLivresDoDia.filter((s) => !s.jaPassou).length} disponíveis agora)
                  </h4>

                  {slotsLivresDoDia.length === 0 ? (
                    <div
                      className={`p-4 rounded-2xl border text-center text-xs font-medium ${
                        isDark
                          ? 'bg-slate-900/60 border-slate-800 text-slate-400'
                          : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      Agenda lotada neste dia. Não há janelas livres disponíveis.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {slotsLivresDoDia.map((slot) => (
                        <div
                          key={slot.horaInicio}
                          className={`px-2 py-1.5 rounded-xl border text-center text-xs font-bold ${
                            slot.jaPassou
                              ? isDark
                                ? 'bg-slate-900/40 border-slate-800 text-slate-500 opacity-60'
                                : 'bg-slate-100 border-slate-200 text-slate-400 opacity-75'
                              : isDark
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                              : 'bg-emerald-50 border-emerald-300 text-slate-900'
                          }`}
                          title={
                            slot.jaPassou
                              ? `${slot.horaInicio} (horário já passou)`
                              : `Livre: ${slot.horaInicio} às ${slot.horaFim}`
                          }
                        >
                          <span className="inline-flex items-center gap-1">
                            {!slot.jaPassou && <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />}
                            {slot.horaInicio}
                          </span>
                          {slot.jaPassou && (
                            <span className="block text-[9px] font-semibold uppercase">Passou</span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Rodapé */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-2 flex-wrap shrink-0 ${
            isDark ? 'border-slate-800 bg-[#0B111A]' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate(`/agenda?profissional=${encodeURIComponent(colaborador.id)}`);
            }}
            className={`h-10 px-4 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition cursor-pointer ${
              isDark
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir na Agenda Geral</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className={`h-10 px-4 rounded-xl text-xs font-bold border transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                : 'bg-slate-200 hover:bg-slate-300 text-black border-slate-300'
            }`}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
