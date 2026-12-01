import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  CalendarOff,
  CalendarClock,
  Users,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  MessageCircle,
  Ban,
  RefreshCw,
  Trash2,
  UserCheck,
  Clock,
  Check,
  Send,
  ShieldAlert
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { agendamentoService, formatarDataPtBr, timeStringToMinutes } from '../../services/agendamentoService';
import { obterDataLocalYYYYMMDD } from '../../utils/dateTime';
import type { Loja, UsuarioLoja } from '../../types';
import type {
  AgendamentoAfetadoBloqueio,
  ItemAcaoRemanejamento,
  MotivoBloqueioAgenda,
  ProfissionalBloqueioAgenda,
  ResultadoRemanejamentoEmLote,
  SlotHorarioDisponivel,
  TipoAcaoRemanejamento
} from '../../types/agendamento';

interface ModalBloqueioERemanejamentoAgendaProps {
  isOpen: boolean;
  onClose: () => void;
  loja: Loja;
  operadorUsuarioId?: string | null;
  profissionais: UsuarioLoja[];
  profissionalInicialId?: string | null;
  onConcluido?: () => void;
}

interface EstadoAcaoItem {
  acao: TipoAcaoRemanejamento;
  novoProfissionalId: string;
  novaData: string;
  novaHoraInicio: string;
  novaHoraFim: string;
  motivoCancelamento: string;
  slotsDisponiveis: SlotHorarioDisponivel[];
  carregandoSlots: boolean;
}

const MOTIVOS_OPCOES: Array<{ valor: MotivoBloqueioAgenda; label: string; descricao: string }> = [
  { valor: 'ferias', label: 'Férias Programadas', descricao: 'Bloqueio planejado de descanso' },
  { valor: 'atestado_doenca', label: 'Doença / Atestado Médico', descricao: 'Afastamento médico pontual' },
  { valor: 'folga_imprevista', label: 'Folga Imprevista', descricao: 'Imprevisto ou ausência pessoal' },
  { valor: 'desligamento', label: 'Desligamento', descricao: 'Encerramento do colaborador na equipe' },
  { valor: 'outro', label: 'Outro Motivo', descricao: 'Treinamento, evento ou bloqueio diverso' }
];

function rotuloMotivo(motivo: MotivoBloqueioAgenda | string): string {
  const encontrado = MOTIVOS_OPCOES.find((m) => m.valor === motivo);
  return encontrado ? encontrado.label : motivo;
}

function somarDiasYYYYMMDD(dataStr: string, dias: number): string {
  const [a, m, d] = dataStr.split('-').map(Number);
  if (!a || !m || !d) return dataStr;
  const dt = new Date(a, m - 1, d + dias);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export const ModalBloqueioERemanejamentoAgenda: React.FC<ModalBloqueioERemanejamentoAgendaProps> = ({
  isOpen,
  onClose,
  loja,
  operadorUsuarioId,
  profissionais,
  profissionalInicialId,
  onConcluido
}) => {
  const { isDark } = useTheme();
  const { mostrarSucesso, mostrarAviso, mostrarErro, confirmar } = useFeedbackModal();

  useRegisterOverlay(isOpen, onClose, 'modal-bloqueio-remanejamento-agenda');

  const [abaAtiva, setAbaAtiva] = useState<'bloqueio' | 'remanejamento'>('bloqueio');

  // Estados da Aba 1 — Formulário de Bloqueio / Férias / Desligamento
  const [profissionalId, setProfissionalId] = useState<string>('');
  const [motivo, setMotivo] = useState<MotivoBloqueioAgenda>('ferias');
  const [dataInicio, setDataInicio] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [dataFim, setDataFim] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [diaInteiro, setDiaInteiro] = useState<boolean>(true);
  const [horaInicio, setHoraInicio] = useState<string>('08:00');
  const [horaFim, setHoraFim] = useState<string>('18:00');
  const [observacoes, setObservacoes] = useState<string>('');
  const [desativarPrestacaoDesligamento, setDesativarPrestacaoDesligamento] = useState<boolean>(true);
  const [desativarContaDesligamento, setDesativarContaDesligamento] = useState<boolean>(false);

  const [salvandoBloqueio, setSalvandoBloqueio] = useState<boolean>(false);
  const [carregandoBloqueios, setCarregandoBloqueios] = useState<boolean>(false);
  const [bloqueiosAtivos, setBloqueiosAtivos] = useState<ProfissionalBloqueioAgenda[]>([]);
  const [encerrandoBloqueioId, setEncerrandoBloqueioId] = useState<string | null>(null);

  // Estados da Aba 2 — Remanejamento dos Clientes Afetados
  const [carregandoAfetados, setCarregandoAfetados] = useState<boolean>(false);
  const [afetados, setAfetados] = useState<AgendamentoAfetadoBloqueio[]>([]);
  const [acoesPorId, setAcoesPorId] = useState<Record<string, EstadoAcaoItem>>({});
  const [processandoLote, setProcessandoLote] = useState<boolean>(false);
  const [resultadoLote, setResultadoLote] = useState<ResultadoRemanejamentoEmLote | null>(null);
  const [avisadosManuais, setAvisadosManuais] = useState<Record<string, boolean>>({});
  const [motivoAusenciaResumo, setMotivoAusenciaResumo] = useState<string>('');

  const envioAutoRemanejamentoAtivo = Boolean(
    loja?.whatsapp_auto_ativo && (loja?.wpp_auto_remanejamento_agenda ?? true)
  );

  // Inicialização ao abrir o modal
  useEffect(() => {
    if (!isOpen) return;
    const hoje = obterDataLocalYYYYMMDD();
    const inicialProf =
      profissionalInicialId && profissionais.some((p) => p.id === profissionalInicialId)
        ? profissionalInicialId
        : profissionais[0]?.id || '';

    setAbaAtiva('bloqueio');
    setProfissionalId(inicialProf);
    setMotivo('ferias');
    setDataInicio(hoje);
    setDataFim(hoje);
    setDiaInteiro(true);
    setHoraInicio('08:00');
    setHoraFim('18:00');
    setObservacoes('');
    setDesativarPrestacaoDesligamento(true);
    setDesativarContaDesligamento(false);
    setAfetados([]);
    setAcoesPorId({});
    setResultadoLote(null);
    setAvisadosManuais({});
    setMotivoAusenciaResumo('');
  }, [isOpen, profissionalInicialId, profissionais]);

  const carregarBloqueios = useCallback(async () => {
    if (!loja?.id || !isOpen) return;
    setCarregandoBloqueios(true);
    try {
      const lista = await agendamentoService.listarBloqueiosAgendaProfissional(loja.id, undefined, true);
      setBloqueiosAtivos(lista);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar bloqueios ativos.';
      mostrarErro(msg);
    } finally {
      setCarregandoBloqueios(false);
    }
  }, [loja?.id, isOpen, mostrarErro]);

  useEffect(() => {
    carregarBloqueios();
  }, [carregarBloqueios]);

  // Ajusta dataFim automaticamente para desligamento se ainda estiver igual a dataInicio
  const handleAlterarMotivo = (novoMotivo: MotivoBloqueioAgenda) => {
    setMotivo(novoMotivo);
    if (novoMotivo === 'desligamento') {
      setDiaInteiro(true);
      if (dataFim === dataInicio) {
        setDataFim(somarDiasYYYYMMDD(dataInicio, 90));
      }
    }
  };

  const bloqueiosDoProfissional = useMemo(() => {
    if (!profissionalId) return bloqueiosAtivos;
    return bloqueiosAtivos.filter((b) => b.usuario_id === profissionalId);
  }, [bloqueiosAtivos, profissionalId]);

  const profissionalSelecionado = useMemo(
    () => profissionais.find((p) => p.id === profissionalId) || null,
    [profissionais, profissionalId]
  );

  const inicializarAcoesAfetados = useCallback(
    (lista: AgendamentoAfetadoBloqueio[], motivoTexto: string) => {
      const mapa: Record<string, EstadoAcaoItem> = {};
      for (const item of lista) {
        const ag = item.agendamento;
        const primeiroLivre = item.substitutosLivres[0];
        const outroProf = profissionais.find((p) => p.id !== ag.profissional_id);

        if (primeiroLivre) {
          mapa[ag.id] = {
            acao: 'transferir_profissional',
            novoProfissionalId: primeiroLivre.id,
            novaData: ag.data_agendamento,
            novaHoraInicio: (ag.hora_inicio || '').slice(0, 5),
            novaHoraFim: (ag.hora_fim || '').slice(0, 5),
            motivoCancelamento: motivoTexto,
            slotsDisponiveis: [],
            carregandoSlots: false
          };
        } else {
          mapa[ag.id] = {
            acao: 'remarcar_horario',
            novoProfissionalId: outroProf?.id || '',
            novaData: somarDiasYYYYMMDD(dataFim || ag.data_agendamento, 1),
            novaHoraInicio: '',
            novaHoraFim: '',
            motivoCancelamento: motivoTexto,
            slotsDisponiveis: [],
            carregandoSlots: false
          };
        }
      }
      setAcoesPorId(mapa);
    },
    [profissionais, dataFim]
  );

  // Carrega slots livres quando o operador opta por remarcar um item específico
  const carregarSlotsParaRemarcacaoItem = useCallback(
    async (agendamentoId: string, novaData: string, profAlvoId: string) => {
      const itemAlvo = afetados.find((a) => a.agendamento.id === agendamentoId);
      if (!itemAlvo || !loja?.id || !novaData || !profAlvoId) return;

      setAcoesPorId((prev) => ({
        ...prev,
        [agendamentoId]: {
          ...prev[agendamentoId],
          carregandoSlots: true,
          slotsDisponiveis: [],
          novaHoraInicio: '',
          novaHoraFim: ''
        }
      }));

      try {
        const ag = itemAlvo.agendamento;
        const duracao = Math.max(
          ag.duracao_minutos ||
            timeStringToMinutes(ag.hora_fim) - timeStringToMinutes(ag.hora_inicio) ||
            30,
          10
        );
        const slots = await agendamentoService.calcularSlotsDisponiveis(
          loja.id,
          ag.produto_id,
          profAlvoId,
          novaData,
          duracao,
          ag.id,
          0
        );
        const livres = slots.filter((s) => s.disponivel);
        setAcoesPorId((prev) => ({
          ...prev,
          [agendamentoId]: {
            ...prev[agendamentoId],
            carregandoSlots: false,
            slotsDisponiveis: livres,
            novaHoraInicio: livres[0]?.hora_inicio || '',
            novaHoraFim: livres[0]?.hora_fim || ''
          }
        }));
      } catch {
        setAcoesPorId((prev) => ({
          ...prev,
          [agendamentoId]: {
            ...prev[agendamentoId],
            carregandoSlots: false,
            slotsDisponiveis: []
          }
        }));
      }
    },
    [afetados, loja?.id]
  );

  const handleSalvarBloqueioEVerificar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !profissionalId) {
      mostrarAviso('Selecione um profissional para registrar o bloqueio.');
      return;
    }

    setSalvandoBloqueio(true);
    setResultadoLote(null);
    setAvisadosManuais({});
    try {
      await agendamentoService.criarBloqueioAgendaProfissional({
        lojaId: loja.id,
        usuarioId: profissionalId,
        motivo,
        dataInicio,
        dataFim,
        diaInteiro,
        horaInicio: diaInteiro ? null : horaInicio,
        horaFim: diaInteiro ? null : horaFim,
        observacoes,
        criadoPorUsuarioId: operadorUsuarioId || null
      });

      await carregarBloqueios();

      const motivoFmt = rotuloMotivo(motivo);
      setMotivoAusenciaResumo(motivoFmt);

      // Buscar agendamentos impactados + profissionais substitutos livres
      setCarregandoAfetados(true);
      const encontrados = await agendamentoService.buscarAgendamentosAfetadosEAlternativas({
        lojaId: loja.id,
        profissionalId,
        dataInicio,
        dataFim,
        diaInteiro,
        horaInicio: diaInteiro ? null : horaInicio,
        horaFim: diaInteiro ? null : horaFim
      });
      setCarregandoAfetados(false);

      if (encontrados.length > 0) {
        setAfetados(encontrados);
        inicializarAcoesAfetados(encontrados, motivoFmt);
        setAbaAtiva('remanejamento');
        mostrarAviso(
          `Bloqueio registrado! Encontrados ${encontrados.length} agendamento(s) afetado(s) para remanejamento.`
        );
      } else {
        if (motivo === 'desligamento' && desativarPrestacaoDesligamento) {
          await agendamentoService.desativarPrestadorAposDesligamento(
            loja.id,
            profissionalId,
            desativarContaDesligamento
          );
        }
        mostrarSucesso(
          'Bloqueio registrado com sucesso! Nenhum cliente estava agendado neste período.'
        );
        onConcluido?.();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao registrar bloqueio de agenda.';
      mostrarErro(msg);
    } finally {
      setSalvandoBloqueio(false);
      setCarregandoAfetados(false);
    }
  };

  const handleApenasVerificarAfetados = async () => {
    if (!loja?.id || !profissionalId) {
      mostrarAviso('Selecione um profissional primeiro.');
      return;
    }
    setCarregandoAfetados(true);
    setResultadoLote(null);
    setAvisadosManuais({});
    try {
      const motivoFmt = rotuloMotivo(motivo);
      setMotivoAusenciaResumo(motivoFmt);
      const encontrados = await agendamentoService.buscarAgendamentosAfetadosEAlternativas({
        lojaId: loja.id,
        profissionalId,
        dataInicio,
        dataFim,
        diaInteiro,
        horaInicio: diaInteiro ? null : horaInicio,
        horaFim: diaInteiro ? null : horaFim
      });
      setAfetados(encontrados);
      if (encontrados.length === 0) {
        mostrarSucesso('Não há agendamentos ativos para este profissional no período informado.');
      } else {
        inicializarAcoesAfetados(encontrados, motivoFmt);
        setAbaAtiva('remanejamento');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao verificar agendamentos do período.';
      mostrarErro(msg);
    } finally {
      setCarregandoAfetados(false);
    }
  };

  const handleEncerrarBloqueio = (bloqueio: ProfissionalBloqueioAgenda) => {
    confirmar({
      titulo: 'Encerrar Bloqueio de Agenda?',
      mensagem: `Deseja liberar novamente a agenda de ${bloqueio.usuario?.nome_completo || 'colaborador'} para o período ${formatarDataPtBr(bloqueio.data_inicio)} a ${formatarDataPtBr(bloqueio.data_fim)}?`,
      textoConfirmar: 'Encerrar Bloqueio',
      textoCancelar: 'Manter',
      onConfirmar: async () => {
        if (!loja?.id) return;
        setEncerrandoBloqueioId(bloqueio.id);
        try {
          await agendamentoService.encerrarBloqueioAgendaProfissional(loja.id, bloqueio.id);
          await carregarBloqueios();
          mostrarSucesso('Bloqueio encerrado! Os horários voltaram a ficar disponíveis.');
          onConcluido?.();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Não foi possível encerrar o bloqueio.';
          mostrarErro(msg);
        } finally {
          setEncerrandoBloqueioId(null);
        }
      }
    });
  };

  const handleAlterarAcaoItem = (agendamentoId: string, novaAcao: TipoAcaoRemanejamento) => {
    const itemAlvo = afetados.find((a) => a.agendamento.id === agendamentoId);
    const atual = acoesPorId[agendamentoId];
    if (!itemAlvo || !atual) return;

    const primeiroLivre = itemAlvo.substitutosLivres[0];
    const outroProf = profissionais.find((p) => p.id !== itemAlvo.agendamento.profissional_id);
    const profAlvo: string =
      novaAcao === 'transferir_profissional'
        ? primeiroLivre?.id || atual.novoProfissionalId || ''
        : atual.novoProfissionalId || outroProf?.id || itemAlvo.agendamento.profissional_id || '';
    const dataAlvo = atual.novaData || somarDiasYYYYMMDD(dataFim || itemAlvo.agendamento.data_agendamento, 1);

    setAcoesPorId((prev) => ({
      ...prev,
      [agendamentoId]: {
        ...prev[agendamentoId],
        acao: novaAcao,
        novoProfissionalId: profAlvo,
        novaData: dataAlvo
      }
    }));

    if (novaAcao === 'remarcar_horario' && profAlvo && dataAlvo) {
      void carregarSlotsParaRemarcacaoItem(agendamentoId, dataAlvo, profAlvo);
    }
  };

  const handleAplicarRemanejamentoEmLote = async () => {
    if (!loja?.id || afetados.length === 0) return;

    const itensParaProcessar: ItemAcaoRemanejamento[] = [];
    for (const item of afetados) {
      const cfg = acoesPorId[item.agendamento.id];
      if (!cfg) continue;

      if (cfg.acao === 'transferir_profissional' && !cfg.novoProfissionalId) {
        mostrarAviso(
          `Selecione um profissional substituto para ${item.agendamento.cliente_nome} ou altere a ação para Remarcar / Cancelar.`
        );
        return;
      }
      if (cfg.acao === 'remarcar_horario' && (!cfg.novaData || !cfg.novaHoraInicio)) {
        mostrarAviso(
          `Escolha a nova data e um horário livre para remarcar ${item.agendamento.cliente_nome}.`
        );
        return;
      }

      const profObj = profissionais.find((p) => p.id === cfg.novoProfissionalId);
      itensParaProcessar.push({
        agendamento: item.agendamento,
        acao: cfg.acao,
        novoProfissionalId: cfg.novoProfissionalId || undefined,
        novoProfissionalNome: profObj?.nome_completo || undefined,
        novaData: cfg.novaData || undefined,
        novaHoraInicio: cfg.novaHoraInicio || undefined,
        novaHoraFim: cfg.novaHoraFim || undefined,
        motivoCancelamento: cfg.motivoCancelamento || undefined
      });
    }

    setProcessandoLote(true);
    try {
      const res = await agendamentoService.executarRemanejamentoEmLote({
        lojaId: loja.id,
        loja,
        operadorUsuarioId: operadorUsuarioId || null,
        motivoAusenciaTexto: motivoAusenciaResumo || rotuloMotivo(motivo),
        itens: itensParaProcessar
      });

      if (motivo === 'desligamento' && desativarPrestacaoDesligamento && profissionalId) {
        await agendamentoService.desativarPrestadorAposDesligamento(
          loja.id,
          profissionalId,
          desativarContaDesligamento
        );
      }

      setResultadoLote(res);
      onConcluido?.();

      if (res.totalSucesso === res.totalProcessados) {
        mostrarSucesso(
          `${res.totalSucesso} agendamento(s) remanejado(s) com sucesso!${res.totalDisparadosAuto > 0 ? ` ${res.totalDisparadosAuto} notificado(s) via WhatsApp.` : ''}`
        );
      } else {
        mostrarAviso(
          `${res.totalSucesso} de ${res.totalProcessados} agendamentos processados. Confira os itens pendentes.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar remanejamento em lote.';
      mostrarErro(msg);
    } finally {
      setProcessandoLote(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div
        className={`w-full max-w-4xl rounded-3xl border shadow-2xl flex flex-col max-h-[92vh] overflow-hidden ${
          isDark ? 'bg-[#0B111B] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* CABEÇALHO DO MODAL */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-[#070B12]' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-2xl border shrink-0 ${
                isDark
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-emerald-100 border-emerald-300 text-emerald-900'
              }`}
            >
              <CalendarOff className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className={`text-base sm:text-lg font-black truncate ${isDark ? 'text-white' : 'text-black'}`}>
                Férias, Ausências e Remanejamento de Agenda
              </h2>
              <p className={`text-xs truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Bloqueie períodos do colaborador e transfira ou remarque os clientes afetados em lote
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
            }`}
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ABAS DE NAVEGAÇÃO */}
        <div
          className={`px-5 pt-3 border-b flex items-center gap-2 shrink-0 overflow-x-auto ${
            isDark ? 'border-slate-800 bg-[#080E17]' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <button
            type="button"
            onClick={() => setAbaAtiva('bloqueio')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-black border-b-2 transition cursor-pointer flex items-center gap-2 shrink-0 ${
              abaAtiva === 'bloqueio'
                ? isDark
                  ? 'border-emerald-400 text-emerald-300 bg-[#0B111B]'
                  : 'border-emerald-500 text-black bg-white'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-white'
                : 'border-transparent text-slate-600 hover:text-black'
            }`}
          >
            <CalendarOff className="w-4 h-4" />
            <span>1. Registrar Férias / Ausência</span>
          </button>

          <button
            type="button"
            onClick={() => setAbaAtiva('remanejamento')}
            className={`px-4 py-2.5 rounded-t-xl text-xs font-black border-b-2 transition cursor-pointer flex items-center gap-2 shrink-0 ${
              abaAtiva === 'remanejamento'
                ? isDark
                  ? 'border-emerald-400 text-emerald-300 bg-[#0B111B]'
                  : 'border-emerald-500 text-black bg-white'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-white'
                : 'border-transparent text-slate-600 hover:text-black'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>2. Remanejamento de Clientes</span>
            {afetados.length > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                  isDark
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {afetados.length}
              </span>
            )}
          </button>
        </div>

        {/* CORPO ROLÁVEL */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {abaAtiva === 'bloqueio' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* COLUNA ESQUERDA: FORMULÁRIO */}
              <form onSubmit={handleSalvarBloqueioEVerificar} className="lg:col-span-7 space-y-4">
                <div>
                  <label className={`block text-xs font-black mb-1.5 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    Profissional / Colaborador
                  </label>
                  <select
                    value={profissionalId}
                    onChange={(e) => setProfissionalId(e.target.value)}
                    required
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold focus:outline-none ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-white focus:border-emerald-400'
                        : 'bg-white border-slate-300 text-black focus:border-emerald-500'
                    }`}
                  >
                    {profissionais.length === 0 && <option value="">Nenhum prestador cadastrado</option>}
                    {profissionais.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome_completo} {p.especialidade_cargo ? `— ${p.especialidade_cargo}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={`block text-xs font-black mb-1.5 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    Motivo da Ausência / Bloqueio
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {MOTIVOS_OPCOES.map((op) => {
                      const ativo = motivo === op.valor;
                      return (
                        <button
                          key={op.valor}
                          type="button"
                          onClick={() => handleAlterarMotivo(op.valor)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            ativo
                              ? isDark
                                ? 'bg-emerald-500/20 border-emerald-400 text-white'
                                : 'bg-emerald-100 border-emerald-500 text-black'
                              : isDark
                              ? 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-600'
                              : 'bg-white border-slate-200 text-slate-900 hover:border-emerald-400 hover:bg-emerald-50/40'
                          }`}
                        >
                          <div className="text-xs font-black">{op.label}</div>
                          <div className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            {op.descricao}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-xs font-black mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                      Data de Início
                    </label>
                    <input
                      type="date"
                      value={dataInicio}
                      onChange={(e) => {
                        setDataInicio(e.target.value);
                        if (dataFim < e.target.value) setDataFim(e.target.value);
                      }}
                      required
                      className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-white'
                          : 'bg-white border-slate-300 text-black'
                      }`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-black mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                      Data de Término
                    </label>
                    <input
                      type="date"
                      value={dataFim}
                      min={dataInicio}
                      onChange={(e) => setDataFim(e.target.value)}
                      required
                      className={`w-full px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-white'
                          : 'bg-white border-slate-300 text-black'
                      }`}
                    />
                  </div>
                </div>

                {/* Dia Inteiro vs Faixa Horária */}
                <div
                  className={`p-3.5 rounded-2xl border space-y-3 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <span className={`text-xs font-black block ${isDark ? 'text-white' : 'text-black'}`}>
                        Bloqueio de Dia Inteiro
                      </span>
                      <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        Desmarque para bloquear apenas uma faixa de horário (ex: consulta médica)
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={diaInteiro}
                      disabled={motivo === 'desligamento'}
                      onChange={(e) => setDiaInteiro(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 cursor-pointer"
                    />
                  </label>

                  {!diaInteiro && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Hora Início
                        </label>
                        <input
                          type="time"
                          value={horaInicio}
                          onChange={(e) => setHoraInicio(e.target.value)}
                          required={!diaInteiro}
                          className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white'
                              : 'bg-white border-slate-300 text-black'
                          }`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                          Hora Fim
                        </label>
                        <input
                          type="time"
                          value={horaFim}
                          onChange={(e) => setHoraFim(e.target.value)}
                          required={!diaInteiro}
                          className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white'
                              : 'bg-white border-slate-300 text-black'
                          }`}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Opções extras para desligamento */}
                {motivo === 'desligamento' && (
                  <div
                    className={`p-3.5 rounded-2xl border space-y-2 ${
                      isDark ? 'bg-rose-500/10 border-rose-500/30' : 'bg-rose-50 border-rose-200'
                    }`}
                  >
                    <div className={`flex items-center gap-2 text-xs font-black ${isDark ? 'text-rose-300' : 'text-rose-900'}`}>
                      <ShieldAlert className="w-4 h-4" />
                      <span>Ações Pós-Remanejamento para Desligamento</span>
                    </div>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={desativarPrestacaoDesligamento}
                        onChange={(e) => setDesativarPrestacaoDesligamento(e.target.checked)}
                        className="w-4 h-4 accent-rose-600"
                      />
                      <span className={isDark ? 'text-slate-200' : 'text-black'}>
                        Desativar colaborador na vitrine de agendamentos (`presta_servicos = false`)
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={desativarContaDesligamento}
                        onChange={(e) => setDesativarContaDesligamento(e.target.checked)}
                        className="w-4 h-4 accent-rose-600"
                      />
                      <span className={isDark ? 'text-slate-200' : 'text-black'}>
                        Também revogar acesso/login ao sistema (`ativo = false`)
                      </span>
                    </label>
                  </div>
                )}

                <div>
                  <label className={`block text-xs font-black mb-1 ${isDark ? 'text-slate-200' : 'text-black'}`}>
                    Observações Internas (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Ex: Atestado entregue no RH / Viagem programada"
                    className={`w-full px-3.5 py-2 rounded-xl border text-xs resize-none ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                        : 'bg-white border-slate-300 text-black placeholder:text-slate-400'
                    }`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={salvandoBloqueio || !profissionalId}
                    className="px-5 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-black text-xs inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                  >
                    {salvandoBloqueio ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CalendarOff className="w-4 h-4" />
                    )}
                    <span>Registrar Bloqueio e Verificar Agenda</span>
                  </button>

                  <button
                    type="button"
                    disabled={carregandoAfetados || !profissionalId}
                    onClick={handleApenasVerificarAfetados}
                    className={`px-4 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      isDark
                        ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
                    }`}
                  >
                    {carregandoAfetados ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Users className="w-3.5 h-3.5" />
                    )}
                    <span>Consultar Clientes no Período</span>
                  </button>
                </div>
              </form>

              {/* COLUNA DIREITA: BLOQUEIOS ATIVOS DO PROFISSIONAL */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Bloqueios / Férias Ativos {profissionalSelecionado ? `— ${profissionalSelecionado.nome_completo.split(' ')[0]}` : ''}
                  </h3>
                  <button
                    type="button"
                    onClick={carregarBloqueios}
                    className={`p-1.5 rounded-lg border text-xs transition cursor-pointer ${
                      isDark
                        ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                    title="Atualizar lista"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${carregandoBloqueios ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {carregandoBloqueios ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
                    <span>Carregando bloqueios...</span>
                  </div>
                ) : bloqueiosDoProfissional.length === 0 ? (
                  <div
                    className={`p-6 rounded-2xl border text-center space-y-1.5 ${
                      isDark ? 'bg-slate-900/40 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <CalendarClock className="w-6 h-6 mx-auto opacity-60" />
                    <p className="text-xs font-bold">Nenhum bloqueio ou férias ativo</p>
                    <p className="text-[11px]">
                      Os horários seguem normalmente a grade semanal do colaborador.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                    {bloqueiosDoProfissional.map((b) => (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-2xl border space-y-2 ${
                          isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                b.motivo === 'desligamento'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {rotuloMotivo(b.motivo)}
                            </span>
                            <div className={`text-xs font-black pt-1 ${isDark ? 'text-white' : 'text-black'}`}>
                              {formatarDataPtBr(b.data_inicio)}
                              {b.data_fim !== b.data_inicio ? ` até ${formatarDataPtBr(b.data_fim)}` : ''}
                            </div>
                            <div className={`text-[11px] flex items-center gap-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              <Clock className="w-3 h-3" />
                              {b.dia_inteiro
                                ? 'Dia inteiro bloqueado'
                                : `${String(b.hora_inicio || '').slice(0, 5)} às ${String(b.hora_fim || '').slice(0, 5)}`}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={encerrandoBloqueioId === b.id}
                            onClick={() => handleEncerrarBloqueio(b)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                              isDark
                                ? 'bg-transparent text-slate-300 border border-slate-700 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/40 transition-colors'
                                : 'bg-transparent text-slate-700 border border-slate-200 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                            }`}
                            title="Encerrar este bloqueio"
                          >
                            {encerrandoBloqueioId === b.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            <span>Encerrar</span>
                          </button>
                        </div>

                        {b.observacoes && (
                          <p className={`text-[11px] italic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            {b.observacoes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ABA 2: REMANEJAMENTO DOS CLIENTES AFETADOS */
            <div className="space-y-4">
              {carregandoAfetados ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
                  <span>Buscando agendamentos afetados e verificando profissionais substitutos livres...</span>
                </div>
              ) : resultadoLote ? (
                /* VISÃO PÓS-PROCESSAMENTO */
                <div className="space-y-4">
                  <div
                    className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isDark
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-300 text-black'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      <div>
                        <div className="text-sm font-black">
                          Remanejamento Concluído ({resultadoLote.totalSucesso}/{resultadoLote.totalProcessados})
                        </div>
                        <p className="text-xs">
                          {resultadoLote.totalDisparadosAuto > 0
                            ? `${resultadoLote.totalDisparadosAuto} cliente(s) foram notificados automaticamente pelo WhatsApp.`
                            : 'Envie as notificações pendentes abaixo clicando em Avisar no WhatsApp (envio manual gratuito).'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-black cursor-pointer transition shrink-0"
                    >
                      Concluir e Fechar
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {resultadoLote.itens.map((resItem) => {
                      const ag = resItem.agendamento;
                      const jaAvisadoManual = Boolean(avisadosManuais[ag.id]);
                      return (
                        <div
                          key={ag.id}
                          className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                            isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                                {ag.cliente_nome}
                              </span>
                              <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                {ag.produto?.nome || 'Serviço'}
                              </span>
                            </div>
                            <div className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              Original: {formatarDataPtBr(ag.data_agendamento)} às {(ag.hora_inicio || '').slice(0, 5)} ·{' '}
                              <strong className={isDark ? 'text-slate-200' : 'text-black'}>
                                {resItem.acao === 'transferir_profissional'
                                  ? 'Transferido de profissional'
                                  : resItem.acao === 'remarcar_horario'
                                  ? 'Horário remarcado'
                                  : 'Cancelado'}
                              </strong>
                            </div>
                            {!resItem.sucesso && resItem.mensagemErro && (
                              <div className="text-xs font-bold text-rose-600">{resItem.mensagemErro}</div>
                            )}
                          </div>

                          <div className="shrink-0 flex items-center gap-2">
                            {resItem.envioAutomatico ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40">
                                <Send className="w-3.5 h-3.5" />
                                <span>Notificado via WhatsApp Auto</span>
                              </span>
                            ) : resItem.manualUrl ? (
                              <a
                                href={resItem.manualUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() =>
                                  setAvisadosManuais((prev) => ({
                                    ...prev,
                                    [ag.id]: true
                                  }))
                                }
                                className={`px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 transition cursor-pointer ${
                                  jaAvisadoManual
                                    ? isDark
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                    : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
                                }`}
                              >
                                {jaAvisadoManual ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Avisado</span>
                                  </>
                                ) : (
                                  <>
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>Avisar no WhatsApp</span>
                                  </>
                                )}
                              </a>
                            ) : (
                              <span className="text-xs text-slate-500">Sem WhatsApp cadastrado</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : afetados.length === 0 ? (
                <div
                  className={`p-8 rounded-2xl border text-center space-y-2 ${
                    isDark ? 'bg-slate-900/40 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <UserCheck className="w-8 h-8 mx-auto text-emerald-500" />
                  <p className="text-sm font-black">Nenhum cliente afetado neste período</p>
                  <p className="text-xs">
                    Cadastre um bloqueio na aba 1 ou use "Consultar Clientes no Período" para listar agendamentos impactados.
                  </p>
                </div>
              ) : (
                /* LISTA EDITÁVEL DOS CLIENTES AFETADOS */
                <>
                  <div
                    className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      isDark
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-300 text-black'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                      <span className="text-xs sm:text-sm font-black">
                        Existem {afetados.length} cliente(s) agendado(s) neste período.
                      </span>
                    </div>
                    <span className={`text-[11px] font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {envioAutoRemanejamentoAtivo
                        ? 'Notificação automática via WhatsApp ativada'
                        : 'Modo manual: link wa.me será gerado após aplicar'}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {afetados.map((item) => {
                      const ag = item.agendamento;
                      const cfg = acoesPorId[ag.id];
                      if (!cfg) return null;

                      const idsLivresSet = new Set(item.substitutosLivres.map((s) => s.id));
                      const outrosProfs = profissionais.filter((p) => p.id !== ag.profissional_id);

                      return (
                        <div
                          key={ag.id}
                          className={`p-4 rounded-2xl border space-y-3 ${
                            isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                          }`}
                        >
                          {/* Cabeçalho do cliente afetado */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`text-sm font-black ${isDark ? 'text-white' : 'text-black'}`}>
                                  {ag.cliente_nome}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    isDark
                                      ? 'bg-slate-800 text-slate-300 border border-slate-700'
                                      : 'bg-slate-100 text-slate-800 border border-slate-200'
                                  }`}
                                >
                                  {ag.produto?.nome || 'Serviço'}
                                </span>
                                {item.substitutosLivres.length > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40">
                                    {item.substitutosLivres.length} substituto(s) livre(s) no horário
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40">
                                    Sem substituto no mesmo horário
                                  </span>
                                )}
                              </div>
                              <div className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                Horário original: <strong>{formatarDataPtBr(ag.data_agendamento)}</strong> das{' '}
                                <strong>{(ag.hora_inicio || '').slice(0, 5)}</strong> às{' '}
                                <strong>{(ag.hora_fim || '').slice(0, 5)}</strong> · WhatsApp: {ag.cliente_whatsapp || 'N/A'}
                              </div>
                            </div>

                            {/* Seletor de Ação */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handleAlterarAcaoItem(ag.id, 'transferir_profissional')}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  cfg.acao === 'transferir_profissional'
                                    ? 'bg-emerald-300 text-black border border-emerald-400'
                                    : isDark
                                    ? 'bg-transparent text-slate-300 border border-slate-700 hover:bg-emerald-500/20 hover:text-emerald-300 transition-colors'
                                    : 'bg-transparent text-slate-700 border border-slate-200 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                                }`}
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Transferir</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleAlterarAcaoItem(ag.id, 'remarcar_horario')}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  cfg.acao === 'remarcar_horario'
                                    ? 'bg-emerald-300 text-black border border-emerald-400'
                                    : isDark
                                    ? 'bg-transparent text-slate-300 border border-slate-700 hover:bg-emerald-500/20 hover:text-emerald-300 transition-colors'
                                    : 'bg-transparent text-slate-700 border border-slate-200 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black transition-colors'
                                }`}
                              >
                                <CalendarClock className="w-3.5 h-3.5" />
                                <span>Remarcar</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleAlterarAcaoItem(ag.id, 'cancelar')}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  cfg.acao === 'cancelar'
                                    ? 'bg-rose-500 text-white border border-rose-500'
                                    : isDark
                                    ? 'bg-transparent text-slate-300 border border-slate-700 hover:bg-rose-500/20 hover:text-rose-300 transition-colors'
                                    : 'bg-transparent text-slate-700 border border-slate-200 hover:bg-rose-100 hover:border-rose-300 hover:text-rose-900 transition-colors'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>

                          {/* Controles da Ação Selecionada */}
                          {cfg.acao === 'transferir_profissional' && (
                            <div className="grid grid-cols-1 gap-2 pt-1">
                              <select
                                value={cfg.novoProfissionalId}
                                onChange={(e) =>
                                  setAcoesPorId((prev) => ({
                                    ...prev,
                                    [ag.id]: { ...prev[ag.id], novoProfissionalId: e.target.value }
                                  }))
                                }
                                className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                  idsLivresSet.has(cfg.novoProfissionalId)
                                    ? isDark
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                      : 'bg-emerald-50 border-emerald-400 text-black'
                                    : isDark
                                    ? 'bg-slate-950 border-slate-700 text-white'
                                    : 'bg-white border-slate-300 text-black'
                                }`}
                              >
                                <option value="">-- Selecione o profissional substituto --</option>
                                {item.substitutosLivres.length > 0 && (
                                  <optgroup label="Livres e habilitados neste mesmo horário">
                                    {item.substitutosLivres.map((sub) => (
                                      <option key={sub.id} value={sub.id}>
                                        ✓ {sub.nome_completo} (Livre às {(ag.hora_inicio || '').slice(0, 5)})
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                {outrosProfs.some((o) => !idsLivresSet.has(o.id)) && (
                                  <optgroup label="Outros colaboradores (verifique disponibilidade)">
                                    {outrosProfs
                                      .filter((o) => !idsLivresSet.has(o.id))
                                      .map((outro) => (
                                        <option key={outro.id} value={outro.id}>
                                          {outro.nome_completo} (Ocupado/Sem expediente no horário)
                                        </option>
                                      ))}
                                  </optgroup>
                                )}
                              </select>
                            </div>
                          )}

                          {cfg.acao === 'remarcar_horario' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                              <div>
                                <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  Profissional
                                </label>
                                <select
                                  value={cfg.novoProfissionalId}
                                  onChange={(e) => {
                                    const novoProf = e.target.value;
                                    setAcoesPorId((prev) => ({
                                      ...prev,
                                      [ag.id]: { ...prev[ag.id], novoProfissionalId: novoProf }
                                    }));
                                    if (novoProf && cfg.novaData) {
                                      void carregarSlotsParaRemarcacaoItem(ag.id, cfg.novaData, novoProf);
                                    }
                                  }}
                                  className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                    isDark
                                      ? 'bg-slate-950 border-slate-700 text-white'
                                      : 'bg-white border-slate-300 text-black'
                                  }`}
                                >
                                  <option value="">Selecione...</option>
                                  {profissionais.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.nome_completo}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  Nova Data
                                </label>
                                <input
                                  type="date"
                                  value={cfg.novaData}
                                  onChange={(e) => {
                                    const nd = e.target.value;
                                    setAcoesPorId((prev) => ({
                                      ...prev,
                                      [ag.id]: { ...prev[ag.id], novaData: nd }
                                    }));
                                    if (cfg.novoProfissionalId && nd) {
                                      void carregarSlotsParaRemarcacaoItem(ag.id, nd, cfg.novoProfissionalId);
                                    }
                                  }}
                                  className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                    isDark
                                      ? 'bg-slate-950 border-slate-700 text-white'
                                      : 'bg-white border-slate-300 text-black'
                                  }`}
                                />
                              </div>

                              <div>
                                <label className={`block text-[11px] font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                                  Novo Horário Livre
                                </label>
                                {cfg.carregandoSlots ? (
                                  <div className="h-9 flex items-center gap-1.5 text-xs text-slate-500">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                                    <span>Buscando...</span>
                                  </div>
                                ) : cfg.slotsDisponiveis.length > 0 ? (
                                  <select
                                    value={cfg.novaHoraInicio}
                                    onChange={(e) => {
                                      const slotEscolhido = cfg.slotsDisponiveis.find(
                                        (s) => s.hora_inicio === e.target.value
                                      );
                                      setAcoesPorId((prev) => ({
                                        ...prev,
                                        [ag.id]: {
                                          ...prev[ag.id],
                                          novaHoraInicio: e.target.value,
                                          novaHoraFim: slotEscolhido?.hora_fim || ''
                                        }
                                      }));
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                      isDark
                                        ? 'bg-slate-950 border-slate-700 text-white'
                                        : 'bg-white border-slate-300 text-black'
                                    }`}
                                  >
                                    {cfg.slotsDisponiveis.map((s) => (
                                      <option key={s.hora_inicio} value={s.hora_inicio}>
                                        {s.hora_inicio} às {s.hora_fim}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="time"
                                    value={cfg.novaHoraInicio}
                                    onChange={(e) =>
                                      setAcoesPorId((prev) => ({
                                        ...prev,
                                        [ag.id]: { ...prev[ag.id], novaHoraInicio: e.target.value, novaHoraFim: '' }
                                      }))
                                    }
                                    placeholder="HH:MM"
                                    className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                                      isDark
                                        ? 'bg-slate-950 border-slate-700 text-white'
                                        : 'bg-white border-slate-300 text-black'
                                    }`}
                                  />
                                )}
                              </div>
                            </div>
                          )}

                          {cfg.acao === 'cancelar' && (
                            <div className="pt-1">
                              <input
                                type="text"
                                value={cfg.motivoCancelamento}
                                onChange={(e) =>
                                  setAcoesPorId((prev) => ({
                                    ...prev,
                                    [ag.id]: { ...prev[ag.id], motivoCancelamento: e.target.value }
                                  }))
                                }
                                placeholder="Motivo informado ao cliente..."
                                className={`w-full px-3 py-2 rounded-xl border text-xs ${
                                  isDark
                                    ? 'bg-slate-950 border-slate-700 text-white'
                                    : 'bg-white border-slate-300 text-black'
                                }`}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* RODAPÉ FIXO */}
        <div
          className={`px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-[#070B12]' : 'border-slate-200 bg-white'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
            }`}
          >
            Fechar
          </button>

          {abaAtiva === 'remanejamento' && afetados.length > 0 && !resultadoLote && (
            <button
              type="button"
              disabled={processandoLote}
              onClick={handleAplicarRemanejamentoEmLote}
              className="px-5 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs sm:text-sm font-black inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {processandoLote ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Aplicando Remanejamento...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Aplicar Remanejamento e Notificar Clientes</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
