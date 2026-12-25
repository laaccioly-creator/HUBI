// =============================================================================
// COMPONENTE: AgendaServicosLoja.tsx
// Painel Visual de Controle e Gestão da Agenda de Serviços da Loja
// =============================================================================

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  Clock,
  User,
  MapPin,
  Building2,
  Home,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  CheckCheck,
  CalendarDays,
  RefreshCw,
  Plus,
  MessageCircle,
  Phone,
  Search,
  Filter,
  X,
  Ban,
  Receipt,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  CalendarClock,
  CalendarOff,
  Sparkles,
  Scissors,
  Bell,
  Info,
  Users,
  AlertTriangle,
  DollarSign,
  ChevronDown,
  Package
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  agendamentoService,
  compararAgendamentosPorPrioridadeCronologica,
  extrairDataExecucaoDeAlocacao,
  formatarDataPtBr,
  isAgendamentoAtrasado,
  obterDataHojeBrasilYmd,
  obterPesoPrioridadeAgendamento,
  resolverIntervaloPeriodoAgenda,
  timeStringToMinutes,
  type ModoPeriodoAgenda
} from '../../services/agendamentoService';
import { SELECT_PROFISSIONAL_PUBLICO } from '../../lib/publicSelects';
import { whatsappWalletService } from '../../services/whatsappWalletService';
import { supabase } from '../../lib/supabase';
import { ModalLembretesPendentesAgenda } from './ModalLembretesPendentesAgenda';
import { ModalMiniCurriculoProfissional } from './ModalMiniCurriculoProfissional';
import { ModalBloqueioERemanejamentoAgenda } from './ModalBloqueioERemanejamentoAgenda';
import { ModalResolverEquipeGerencia } from './ModalResolverEquipeGerencia';
import { ModalGerenciarAgendaCombo } from './ModalGerenciarAgendaCombo';
import { ModalDetalheAgendamentoMobile } from './ModalDetalheAgendamentoMobile';
import { ReciboPedidoModal } from '../pedidos/ReciboPedidoModal';
import { obterDataLocalYYYYMMDD } from '../../utils/dateTime';
import type {
  AgendamentoServico,
  StatusAgendamento,
  ModalidadeLocalPrestacao,
  SlotHorarioDisponivel
} from '../../types/agendamento';
import type { Produto, UsuarioLoja, Cliente, Pedido } from '../../types';

const formatarDuracaoHumana = (minutos: number): string => {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}min`;
  if (rest === 0) return `${h}h`;
  return `${h}h ${rest}min`;
};

export const AgendaServicosLoja: React.FC = () => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const { ehAdmin, ehGerente, podeGerenciarAgenda, podeGerenciarAgendaEquipe } = usePermissions();
  const podeResolverEquipeGerencia =
    ehAdmin || ehGerente || podeGerenciarAgenda || podeGerenciarAgendaEquipe;
  const perfilNorm = String(usuario?.perfil || '').trim().toLowerCase();
  const cargoNorm = String(usuario?.especialidade_cargo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  const ehRecepcionista = perfilNorm === 'recepcionista' || cargoNorm.includes('recepcionista');
  const podeVerAgendaGlobal = podeResolverEquipeGerencia || ehRecepcionista;
  const restritoAoProprioProfissional = Boolean(usuario?.id && !podeVerAgendaGlobal);
  const { mostrarSucesso, mostrarAviso, mostrarErro, mostrarToast } = useFeedbackModal();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  // 1. Estados de Filtros e Seleção
  const [modoPeriodo, setModoPeriodo] = useState<ModoPeriodoAgenda>('hoje_para_frente');
  const [dataInicioPersonalizada, setDataInicioPersonalizada] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [dataFimPersonalizada, setDataFimPersonalizada] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [rascunhoDataInicio, setRascunhoDataInicio] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [rascunhoDataFim, setRascunhoDataFim] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [popoverPeriodoAberto, setPopoverPeriodoAberto] = useState<boolean>(false);
  const [expandirPersonalizado, setExpandirPersonalizado] = useState<boolean>(false);
  const [profissionalFiltro, setProfissionalFiltro] = useState<string>(
    () => searchParams.get('profissional') || 'todos'
  );
  const profissionalFiltroEfetivo =
    restritoAoProprioProfissional && usuario?.id ? usuario.id : profissionalFiltro;
  const [statusFiltro, setStatusFiltro] = useState<string>('todos');
  const [buscaTexto, setBuscaTexto] = useState<string>('');
  const [somenteEscalonamentos, setSomenteEscalonamentos] = useState<boolean>(false);
  const popoverPeriodoRef = useRef<HTMLDivElement | null>(null);

  const intervaloPeriodo = useMemo(
    () =>
      resolverIntervaloPeriodoAgenda(modoPeriodo, {
        dataInicioPersonalizada,
        dataFimPersonalizada
      }),
    [modoPeriodo, dataInicioPersonalizada, dataFimPersonalizada]
  );

  useRegisterOverlay(
    popoverPeriodoAberto,
    () => setPopoverPeriodoAberto(false),
    'popover-periodo-agenda',
    'popover'
  );

  useEffect(() => {
    if (!popoverPeriodoAberto) return;
    const handleClickFora = (event: MouseEvent) => {
      if (popoverPeriodoRef.current && !popoverPeriodoRef.current.contains(event.target as Node)) {
        setPopoverPeriodoAberto(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPopoverPeriodoAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickFora);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickFora);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverPeriodoAberto]);

  // 2. Estados de Dados
  const [agendamentos, setAgendamentos] = useState<AgendamentoServico[]>([]);
  const [escalonamentosPendentes, setEscalonamentosPendentes] = useState<AgendamentoServico[]>([]);
  const [profissionais, setProfissionais] = useState<UsuarioLoja[]>([]);
  const [servicos, setServicos] = useState<Produto[]>([]);
  const [duracoesCustomizadas, setDuracoesCustomizadas] = useState<Record<string, number>>({});
  const [carregando, setCarregando] = useState<boolean>(true);
  const [enviandoWppId, setEnviandoWppId] = useState<string | null>(null);

  // 3. Estados de Modais
  const [modalNovoAberto, setModalNovoAberto] = useState<boolean>(false);
  const [modalLembretesAberto, setModalLembretesAberto] = useState<boolean>(false);
  const [modalBloqueiosAberto, setModalBloqueiosAberto] = useState<boolean>(false);
  const [totalLembretesPendentes, setTotalLembretesPendentes] = useState<number>(0);
  const [agendamentoParaRemarcar, setAgendamentoParaRemarcar] = useState<AgendamentoServico | null>(null);
  const [agendamentoParaResolverEquipe, setAgendamentoParaResolverEquipe] = useState<AgendamentoServico | null>(null);
  const [agendamentoParaGerenciarCombo, setAgendamentoParaGerenciarCombo] = useState<AgendamentoServico | null>(null);
  const [agendamentoParaCancelar, setAgendamentoParaCancelar] = useState<AgendamentoServico | null>(null);
  const [agendamentoEnderecoModal, setAgendamentoEnderecoModal] = useState<AgendamentoServico | null>(null);
  const [agendamentoProdutosModal, setAgendamentoProdutosModal] = useState<AgendamentoServico | null>(null);
  const [pedidoParaRecibo, setPedidoParaRecibo] = useState<Pedido | null>(null);
  const [modalFiltrosMobileAberto, setModalFiltrosMobileAberto] = useState<boolean>(false);
  const [agendamentoDetalheMobile, setAgendamentoDetalheMobile] = useState<AgendamentoServico | null>(null);

  useRegisterOverlay(
    modalFiltrosMobileAberto,
    () => setModalFiltrosMobileAberto(false),
    'modal-filtros-mobile-agenda',
    'modal'
  );

  useRegisterOverlay(
    Boolean(agendamentoProdutosModal),
    () => setAgendamentoProdutosModal(null),
    'modal-produtos-pedido-hibrido-agenda',
    'modal'
  );
  const [carregandoReciboId, setCarregandoReciboId] = useState<string | null>(null);
  const [motivoCancelamento, setMotivoCancelamento] = useState<string>('');
  const [processandoAcaoId, setProcessandoAcaoId] = useState<string | null>(null);
  const seqRequisicaoAgendaRef = useRef<number>(0);

  // Carrega contagem de lembretes pendentes dentro da janela da loja
  const carregarContadorLembretes = useCallback(async () => {
    if (!loja?.id) return;
    try {
      const pendentes = await agendamentoService.obterLembretesPendentesLoja(loja.id);
      setTotalLembretesPendentes(pendentes.length);
    } catch (err) {
      console.warn('Erro ao carregar contagem de lembretes pendentes:', err);
    }
  }, [loja?.id]);

  // Carrega fila global de agendamentos de equipe pendentes de resolução gerencial
  const carregarEscalonamentosPendentes = useCallback(async () => {
    if (!loja?.id) return;
    try {
      const lista = await agendamentoService.listarEscalonamentosPendentesLoja(loja.id);
      setEscalonamentosPendentes(lista);
      if (lista.length === 0) {
        setSomenteEscalonamentos(false);
      }
    } catch (err) {
      console.warn('Erro ao carregar fila de escalonamentos de equipe:', err);
    }
  }, [loja?.id]);

  // Carrega lista de profissionais habilitados da loja
  const carregarProfissionais = useCallback(async () => {
    if (!loja?.id) return;
    try {
      const { data, error } = await supabase
        .from('usuarios_loja')
        .select(SELECT_PROFISSIONAL_PUBLICO)
        .eq('loja_id', loja.id)
        .eq('ativo', true)
        .eq('presta_servicos', true)
        .order('nome_completo', { ascending: true });

      if (!error && data) {
        setProfissionais(data as UsuarioLoja[]);
      }
    } catch (err) {
      console.warn('Erro ao carregar colaboradores de serviço:', err);
    }
  }, [loja?.id]);

  // Carrega produtos que são serviços
  const carregarServicos = useCallback(async () => {
    if (!loja?.id) return;
    try {
      const { data, error } = await supabase
        .from('produtos')
        .select('*')
        .eq('loja_id', loja.id)
        .eq('tipo_item', 'servico')
        .eq('ativo', true)
        .order('nome', { ascending: true });

      if (!error && data) {
        setServicos(data as Produto[]);
      }
    } catch (err) {
      console.warn('Erro ao carregar serviços cadastrados:', err);
    }
  }, [loja?.id]);

  // Carrega durações customizadas configuradas em servico_profissionais
  const carregarDuracoesCustomizadas = useCallback(async () => {
    if (!loja?.id) return;
    try {
      const { data, error } = await supabase
        .from('servico_profissionais')
        .select('produto_id, usuario_id, duracao_customizada_minutos')
        .eq('loja_id', loja.id)
        .eq('ativo', true);

      if (!error && data) {
        const mapa: Record<string, number> = {};
        data.forEach((row: { produto_id: string; usuario_id: string; duracao_customizada_minutos: number | null }) => {
          if (typeof row.duracao_customizada_minutos === 'number' && row.duracao_customizada_minutos > 0) {
            mapa[`${row.produto_id}:${row.usuario_id}`] = row.duracao_customizada_minutos;
          }
        });
        setDuracoesCustomizadas(mapa);
      }
    } catch (err) {
      console.warn('Erro ao carregar durações customizadas de profissionais:', err);
    }
  }, [loja?.id]);

  const ehFiltroHistoricoNoPadrao =
    modoPeriodo === 'hoje_para_frente' &&
    (statusFiltro === 'concluido' || statusFiltro === 'cancelado' || statusFiltro === 'nao_compareceu');

  // Carrega agendamentos conforme o período selecionado (padrão: hoje para frente + atrasados em aberto)
  const carregarAgendamentos = useCallback(async (opcoes?: { silencioso?: boolean }) => {
    if (!loja?.id) return;
    const silencioso = Boolean(opcoes?.silencioso);
    const reqId = ++seqRequisicaoAgendaRef.current;
    if (!silencioso) {
      setCarregando(true);
    }
    try {
      const dados = await agendamentoService.listarAgendamentosLoja({
        lojaId: loja.id,
        modoPeriodo,
        dataInicio: intervaloPeriodo.dataInicio,
        dataFim: intervaloPeriodo.dataFim,
        profissionalId: profissionalFiltroEfetivo !== 'todos' ? profissionalFiltroEfetivo : undefined,
        status: ehFiltroHistoricoNoPadrao ? (statusFiltro as StatusAgendamento) : undefined,
        incluirConcluidos: true,
        incluirAtrasadosEmAberto: modoPeriodo === 'hoje_para_frente'
      });
      if (reqId === seqRequisicaoAgendaRef.current) {
        setAgendamentos(dados || []);
      }
    } catch (err: unknown) {
      if (silencioso) {
        console.warn('[AgendaServicosLoja] Falha no refresh silencioso da agenda:', err);
      } else if (reqId === seqRequisicaoAgendaRef.current) {
        console.error('[AgendaServicosLoja] Erro ao carregar agendamentos:', err);
        setAgendamentos([]);
        const errMsg = err instanceof Error ? err.message : String(err || 'Erro ao consultar agendamentos.');
        mostrarErro(errMsg, 'Erro ao Carregar Agenda');
      }
    } finally {
      if (!silencioso && reqId === seqRequisicaoAgendaRef.current) {
        setCarregando(false);
      }
    }
  }, [
    loja?.id,
    modoPeriodo,
    intervaloPeriodo.dataInicio,
    intervaloPeriodo.dataFim,
    profissionalFiltroEfetivo,
    ehFiltroHistoricoNoPadrao,
    ehFiltroHistoricoNoPadrao ? statusFiltro : '',
    mostrarErro
  ]);

  useEffect(() => {
    carregarProfissionais();
    carregarServicos();
    carregarDuracoesCustomizadas();
  }, [carregarProfissionais, carregarServicos, carregarDuracoesCustomizadas]);

  useEffect(() => {
    carregarAgendamentos();
    carregarContadorLembretes();
    carregarEscalonamentosPendentes();
  }, [carregarAgendamentos, carregarContadorLembretes, carregarEscalonamentosPendentes]);

  useEffect(() => {
    const aoAtualizarAgenda = (event: Event) => {
      const detail = (event as CustomEvent<{ origem?: string }>).detail;
      if (detail?.origem === 'agenda_local') {
        return;
      }
      void carregarAgendamentos({ silencioso: true });
      void carregarContadorLembretes();
      void carregarEscalonamentosPendentes();
    };

    window.addEventListener('hubi:agenda-atualizada', aoAtualizarAgenda);
    return () => {
      window.removeEventListener('hubi:agenda-atualizada', aoAtualizarAgenda);
    };
  }, [carregarAgendamentos, carregarContadorLembretes, carregarEscalonamentosPendentes]);

  const servicosPorId = useMemo(() => {
    const mapa = new Map<string, Produto>();
    servicos.forEach((s) => mapa.set(s.id, s));
    return mapa;
  }, [servicos]);

  // Calcula duração real do agendamento em minutos (customizada -> produto -> registro -> diferença início/fim)
  const calcularDuracaoMinutos = useCallback((item: AgendamentoServico): number => {
    const duracaoCustomizada = duracoesCustomizadas[`${item.produto_id}:${item.profissional_id}`];
    if (typeof duracaoCustomizada === 'number' && duracaoCustomizada > 0) {
      return duracaoCustomizada;
    }

    const duracaoProduto =
      item.produto?.duracao_estimada_minutos ??
      servicosPorId.get(item.produto_id)?.duracao_estimada_minutos;
    if (typeof duracaoProduto === 'number' && duracaoProduto > 0) {
      return duracaoProduto;
    }

    if (typeof item.duracao_minutos === 'number' && item.duracao_minutos > 0) {
      return item.duracao_minutos;
    }

    const inicioMin = timeStringToMinutes(item.hora_inicio);
    const fimMin = timeStringToMinutes(item.hora_fim);
    const diffMin = fimMin - inicioMin;
    if (diffMin > 0) {
      return diffMin;
    }

    return 30;
  }, [duracoesCustomizadas, servicosPorId]);

  const correspondeAoIntervalo = useCallback(
    (item: AgendamentoServico, dataInicio?: string, dataFim?: string): boolean => {
      if (!dataInicio && !dataFim) return true;
      const dentro = (d?: string | null): boolean => {
        if (!d) return false;
        if (dataInicio && d < dataInicio) return false;
        if (dataFim && d > dataFim) return false;
        return true;
      };
      if (dentro(item.data_agendamento)) return true;
      return Boolean(
        item.alocacoes_equipe?.some((al) =>
          dentro(al.data_execucao || extrairDataExecucaoDeAlocacao(al.data_hora_inicio, item.data_agendamento))
        )
      );
    },
    []
  );

  const escalonamentosVisaoAtual = useMemo(() => {
    return escalonamentosPendentes.filter((a) => {
      const passaProf =
        profissionalFiltroEfetivo === 'todos' ||
        a.profissional_id === profissionalFiltroEfetivo ||
        Boolean(a.alocacoes_equipe?.some((al) => al.profissional_id === profissionalFiltroEfetivo));
      if (!passaProf) return false;
      if (modoPeriodo !== 'hoje_para_frente') {
        return correspondeAoIntervalo(a, intervaloPeriodo.dataInicio, intervaloPeriodo.dataFim);
      }
      return true;
    });
  }, [
    escalonamentosPendentes,
    profissionalFiltroEfetivo,
    modoPeriodo,
    intervaloPeriodo.dataInicio,
    intervaloPeriodo.dataFim,
    correspondeAoIntervalo
  ]);

  // Base unificada do intervalo selecionado + profissional + termo de busca (alimenta KPIs e listagem)
  const agendamentosBasePeriodoEBusca = useMemo(() => {
    const vistos = new Set<string>();
    const combinados: AgendamentoServico[] = [];
    const pertenceAoProfissionalRestrito = (a: AgendamentoServico): boolean => {
      if (!restritoAoProprioProfissional || !usuario?.id) return true;
      return (
        a.profissional_id === usuario.id ||
        Boolean(a.alocacoes_equipe?.some((al) => al.profissional_id === usuario.id))
      );
    };

    if (!ehFiltroHistoricoNoPadrao) {
      for (const esc of escalonamentosVisaoAtual) {
        if (!pertenceAoProfissionalRestrito(esc)) continue;
        if (!vistos.has(esc.id)) {
          vistos.add(esc.id);
          combinados.push(esc);
        }
      }
    }

    for (const ag of agendamentos) {
      if (!pertenceAoProfissionalRestrito(ag)) continue;
      if (ag.status_agendamento === 'pre_agendado' && ag.expira_em) {
        const expMs = new Date(ag.expira_em).getTime();
        if (!Number.isFinite(expMs) || expMs <= Date.now()) continue;
      }
      if (!vistos.has(ag.id)) {
        vistos.add(ag.id);
        combinados.push(ag);
      }
    }

    if (!buscaTexto.trim()) return combinados;
    const t = buscaTexto.toLowerCase().trim();
    return combinados.filter(
      (a) =>
        a.cliente_nome.toLowerCase().includes(t) ||
        a.cliente_whatsapp.includes(t) ||
        (a.produto?.nome && a.produto.nome.toLowerCase().includes(t)) ||
        (a.profissional?.nome_completo && a.profissional.nome_completo.toLowerCase().includes(t)) ||
        (a.alocacoes_equipe?.some(
          (al) =>
            (al.etapa?.nome_etapa && al.etapa.nome_etapa.toLowerCase().includes(t)) ||
            (al.profissional?.nome_completo && al.profissional.nome_completo.toLowerCase().includes(t))
        ) ??
          false)
    );
  }, [
    agendamentos,
    escalonamentosVisaoAtual,
    ehFiltroHistoricoNoPadrao,
    buscaTexto,
    restritoAoProprioProfissional,
    usuario?.id
  ]);

  // Métricas da Visão Atual sincronizadas com o intervalo, profissional e termo de busca
  const metricas = useMemo(() => {
    const agora = new Date();
    const ehPendenteGerencia = (a: AgendamentoServico): boolean =>
      Boolean(a.requer_acao_gerencia || a.status_agendamento === 'aguardando_alocacao_gerencia');

    const base = agendamentosBasePeriodoEBusca;
    const total = base.length;
    const pendentesGerencia = base.filter(ehPendenteGerencia).length;
    const atrasados = base.filter((a) => isAgendamentoAtrasado(a, agora)).length;
    const atrasadosNaoIniciados = base.filter(
      (a) =>
        !ehPendenteGerencia(a) &&
        isAgendamentoAtrasado(a, agora) &&
        (a.status_agendamento === 'agendado' || a.status_agendamento === 'confirmado')
    ).length;
    const pendentes = pendentesGerencia + atrasadosNaoIniciados;
    const confirmados = base.filter(
      (a) => !ehPendenteGerencia(a) && a.status_agendamento === 'confirmado'
    ).length;
    const agendados = base.filter(
      (a) =>
        !ehPendenteGerencia(a) &&
        (a.status_agendamento === 'agendado' || a.status_agendamento === 'pre_agendado')
    ).length;
    const concluidos = base.filter((a) => a.status_agendamento === 'concluido').length;
    const emAtendimento = base.filter((a) => a.status_agendamento === 'em_atendimento').length;
    const cancelados = base.filter((a) => a.status_agendamento === 'cancelado').length;

    return {
      total,
      pendentes,
      pendentesGerencia,
      atrasados,
      confirmados,
      agendados,
      concluidos,
      emAtendimento,
      cancelados
    };
  }, [agendamentosBasePeriodoEBusca]);

  // Agendamentos Filtrados por Status sobre a base do intervalo e ordenados cronologicamente
  const agendamentosFiltrados = useMemo(() => {
    const agora = new Date();
    const ehPendenteGerencia = (a: AgendamentoServico): boolean =>
      Boolean(a.requer_acao_gerencia || a.status_agendamento === 'aguardando_alocacao_gerencia');

    let filtrados: AgendamentoServico[];
    if (somenteEscalonamentos || statusFiltro === 'aguardando_alocacao_gerencia') {
      filtrados = agendamentosBasePeriodoEBusca.filter(ehPendenteGerencia);
    } else if (statusFiltro === 'atrasado') {
      filtrados = agendamentosBasePeriodoEBusca.filter((a) => isAgendamentoAtrasado(a, agora));
    } else if (statusFiltro === 'todos') {
      filtrados = agendamentosBasePeriodoEBusca;
    } else {
      filtrados = agendamentosBasePeriodoEBusca.filter((a) => {
        if (statusFiltro === 'agendado') {
          return (
            !ehPendenteGerencia(a) &&
            (a.status_agendamento === 'agendado' || a.status_agendamento === 'pre_agendado')
          );
        }
        if (statusFiltro === 'confirmado') {
          return !ehPendenteGerencia(a) && a.status_agendamento === statusFiltro;
        }
        return a.status_agendamento === statusFiltro;
      });
    }

    return [...filtrados].sort((a, b) => {
      if (ehFiltroHistoricoNoPadrao) {
        const pesoA = obterPesoPrioridadeAgendamento(a, agora);
        const pesoB = obterPesoPrioridadeAgendamento(b, agora);
        if (pesoA !== pesoB) return pesoA - pesoB;
        const cmpData = (b.data_agendamento || '').localeCompare(a.data_agendamento || '');
        if (cmpData !== 0) return cmpData;
        return (b.hora_inicio || '').localeCompare(a.hora_inicio || '');
      }
      return compararAgendamentosPorPrioridadeCronologica(a, b, agora);
    });
  }, [
    agendamentosBasePeriodoEBusca,
    somenteEscalonamentos,
    statusFiltro,
    ehFiltroHistoricoNoPadrao
  ]);

  // Transição de Status com atualização otimista local e sincronização silenciosa
  const handleAlterarStatus = async (agendamentoId: string, novoStatus: StatusAgendamento, motivo?: string) => {
    if (!loja?.id || processandoAcaoId === agendamentoId) return;

    const itemAnteriorLista = agendamentos.find((a) => a.id === agendamentoId) ?? null;
    const itemAnteriorEscal = escalonamentosPendentes.find((a) => a.id === agendamentoId) ?? null;
    const itemAlvo = itemAnteriorLista ?? itemAnteriorEscal;
    const agoraIso = new Date().toISOString();

    const aplicarAtualizacaoOtimista = (item: AgendamentoServico): AgendamentoServico => {
      if (item.id !== agendamentoId) return item;
      const atualizado: AgendamentoServico = {
        ...item,
        status_agendamento: novoStatus,
        atualizado_em: agoraIso
      };
      if (novoStatus === 'confirmado') {
        atualizado.confirmado_pelo_cliente_em = agoraIso;
      } else if (novoStatus === 'cancelado') {
        atualizado.cancelado_em = agoraIso;
        atualizado.motivo_cancelamento = motivo || 'Cancelado pelo operador no painel';
      }
      if ((novoStatus === 'cancelado' || novoStatus === 'concluido') && item.alocacoes_equipe?.length) {
        atualizado.alocacoes_equipe = item.alocacoes_equipe.map((al) => ({
          ...al,
          status_alocacao: novoStatus
        }));
      }
      return atualizado;
    };

    // Invalida qualquer refresh anterior em voo para evitar sobrescrever o estado otimista
    seqRequisicaoAgendaRef.current += 1;
    setProcessandoAcaoId(agendamentoId);
    if (itemAnteriorLista) {
      setAgendamentos((prev) => prev.map(aplicarAtualizacaoOtimista));
    }
    if (itemAnteriorEscal) {
      setEscalonamentosPendentes((prev) => prev.map(aplicarAtualizacaoOtimista));
    }

    try {
      await agendamentoService.alterarStatusAgendamento(
        loja.id,
        agendamentoId,
        novoStatus,
        motivo,
        itemAlvo
          ? {
              pedidoId: itemAlvo.pedido_id,
              modoAtendimento: itemAlvo.modo_atendimento,
              comboMultiDias: itemAlvo.combo_multi_dias
            }
          : undefined
      );
      mostrarToast(`Status atualizado para "${novoStatus}".`, 'sucesso');
      void carregarAgendamentos({ silencioso: true });
      void carregarEscalonamentosPendentes();
      window.dispatchEvent(
        new CustomEvent('hubi:agenda-atualizada', {
          detail: { origem: 'agenda_local', agendamentoId, status: novoStatus }
        })
      );
    } catch (err: unknown) {
      // Reverte imediatamente apenas o card que falhou
      seqRequisicaoAgendaRef.current += 1;
      if (itemAnteriorLista) {
        setAgendamentos((prev) =>
          prev.map((item) => (item.id === agendamentoId ? itemAnteriorLista : item))
        );
      }
      if (itemAnteriorEscal) {
        setEscalonamentosPendentes((prev) =>
          prev.map((item) => (item.id === agendamentoId ? itemAnteriorEscal : item))
        );
      }
      console.error('[AgendaServicosLoja] Erro ao alterar status:', err instanceof Error ? err.name : 'status_update_error');
      const errMsg =
        err instanceof Error && err.message && !/sqlstate|postgres|relation|column|constraint/i.test(err.message)
          ? err.message
          : 'Não foi possível atualizar o status do agendamento. Tente novamente.';
      mostrarErro(errMsg);
    } finally {
      setProcessandoAcaoId((prev) => (prev === agendamentoId ? null : prev));
      setAgendamentoParaCancelar(null);
      setMotivoCancelamento('');
    }
  };

  // Disparo de Lembrete / Confirmação via WhatsApp
  const handleDispararWhatsApp = async (agendamento: AgendamentoServico, tipo: 'confirmacao_criacao' | 'lembrete') => {
    if (!loja?.id || !agendamento.cliente_whatsapp) {
      mostrarAviso('Agendamento não possui número de WhatsApp do cliente cadastrado.');
      return;
    }

    setEnviandoWppId(agendamento.id);
    let agendamentoParaMensagem = agendamento;
    if (
      (agendamento.combo_multi_dias || agendamento.modo_atendimento === 'equipe') &&
      (!agendamento.alocacoes_equipe || agendamento.alocacoes_equipe.length === 0)
    ) {
      try {
        const [hidratado] = await agendamentoService.hidratarAgendamentosEmMemoria(
          [agendamento as unknown as Record<string, unknown>],
          loja.id
        );
        if (hidratado) agendamentoParaMensagem = hidratado;
      } catch {
        // Segue com o objeto em memória
      }
    }
    const mensagem = agendamentoService.gerarMensagemWhatsappAgendamento(agendamentoParaMensagem, loja, tipo);

    try {
      const resp = await whatsappWalletService.dispararNotificacaoHibrida({
        lojaId: loja.id,
        loja,
        telefoneDestino: agendamento.cliente_whatsapp,
        mensagem,
        eventoGatilho: tipo === 'confirmacao_criacao' ? 'agendamento_criado' : 'lembrete_agendamento',
        pedidoId: agendamento.pedido_id,
        clienteId: agendamento.cliente_id,
        usuarioId: usuario?.id
      });

      if (resp.modoEnvio === 'manual_link' && resp.manualUrl) {
        window.open(resp.manualUrl, '_blank');
        mostrarToast('Link do WhatsApp aberto para envio manual.', 'info');
      } else if (resp.sucesso) {
        mostrarSucesso('Mensagem de agendamento enviada automaticamente com sucesso!');
        // Registra que lembrete foi enviado
        if (tipo === 'lembrete') {
          await supabase
            .from('agendamentos_servicos')
            .update({ lembrete_enviado: true, lembrete_enviado_em: new Date().toISOString() })
            .eq('id', agendamento.id)
            .eq('loja_id', loja.id);
          carregarAgendamentos();
        }
      } else {
        const telLimpo = agendamento.cliente_whatsapp.replace(/\D/g, '');
        const urlFallback = `https://wa.me/55${telLimpo}?text=${encodeURIComponent(mensagem)}`;
        window.open(urlFallback, '_blank');
        mostrarToast('Link manual do WhatsApp aberto.', 'info');
      }
    } catch (err: unknown) {
      console.warn('Falha no disparo automático, abrindo fallback:', err);
      const telLimpo = agendamento.cliente_whatsapp.replace(/\D/g, '');
      const urlFallback = `https://wa.me/55${telLimpo}?text=${encodeURIComponent(mensagem)}`;
      window.open(urlFallback, '_blank');
    } finally {
      setEnviandoWppId(null);
    }
  };

  // Carrega o pedido completo vinculado (reutilizado por Recibo e Recebimento na Agenda)
  const carregarPedidoCompletoPorId = useCallback(
    async (pedidoId: string): Promise<Pedido | null> => {
      if (!loja?.id || !pedidoId) return null;
      const { data, error } = await supabase
        .from('pedidos')
        .select(`
          *,
          cliente:clientes(*),
          vendedor:usuarios_loja!pedidos_vendedor_id_fkey(*),
          atualizado_por_usuario:usuarios_loja!pedidos_atualizado_por_fkey(*),
          itens:itens_pedido(*),
          pagamentos:pagamentos_pedido(
            *,
            forma_pagamento:formas_pagamento(*)
          )
        `)
        .eq('loja_id', String(loja.id))
        .eq('id', pedidoId)
        .maybeSingle();

      if (error || !data) return null;
      return data as unknown as Pedido;
    },
    [loja?.id]
  );

  // Carrega o pedido completo vinculado e abre o ReciboPedidoModal
  const handleAbrirReciboPedido = useCallback(async (agendamento: AgendamentoServico) => {
    if (!loja?.id || !agendamento.pedido_id) {
      mostrarAviso('Este agendamento não possui pedido vinculado.');
      return;
    }

    setCarregandoReciboId(agendamento.id);
    try {
      const pedidoCompleto = await carregarPedidoCompletoPorId(agendamento.pedido_id);
      if (!pedidoCompleto) {
        mostrarErro('Não foi possível carregar os dados do recibo deste pedido.');
        return;
      }

      setPedidoParaRecibo(pedidoCompleto);
    } catch {
      mostrarErro('Não foi possível carregar o recibo do pedido. Tente novamente.');
    } finally {
      setCarregandoReciboId(null);
    }
  }, [loja?.id, carregarPedidoCompletoPorId, mostrarAviso, mostrarErro]);

  const pagamentoPendenteNoPedido = (item: AgendamentoServico): boolean => {
    if (!item.pedido_id || !item.pedido) return false;
    const statusPag = String(item.pedido.status_pagamento || '').toLowerCase();
    if (!statusPag) return false;
    return statusPag !== 'pago' && statusPag !== 'fiado' && statusPag !== 'caderneta';
  };

  const precisaAcaoGerencia = (item: AgendamentoServico): boolean =>
    Boolean(item.requer_acao_gerencia || item.status_agendamento === 'aguardando_alocacao_gerencia');

  // Badge de Status
  const renderBadgeStatus = (
    status: StatusAgendamento,
    requerAcaoGerencia?: boolean,
    aguardandoPagamento?: boolean,
    atrasado?: boolean,
    expiraEm?: string | null,
    catalogoSessaoId?: string | null,
    whatsappSessaoId?: string | null
  ) => {
    if (status === 'pre_agendado') {
      let ateHora = '';
      if (expiraEm) {
        try {
          ateHora = ` • até ${new Date(expiraEm).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit'
          })}`;
        } catch {
          ateHora = '';
        }
      }
      const rotuloOrigem = catalogoSessaoId
        ? ' (Catálogo Online)'
        : whatsappSessaoId
          ? ' (WhatsApp)'
          : '';
      const tituloOrigem = catalogoSessaoId
        ? 'Pré-agendamento temporário aguardando confirmação do cliente no Catálogo Online (validade 5 min)'
        : whatsappSessaoId
          ? 'Pré-agendamento temporário aguardando confirmação do cliente no WhatsApp (validade 5 min)'
          : 'Pré-agendamento temporário aguardando confirmação do cliente (validade 5 min)';
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
            isDark
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              : 'bg-amber-50 text-amber-900 border-amber-200'
          }`}
          title={tituloOrigem}
        >
          <Clock className="w-3 h-3 shrink-0" />
          Pré-agendado{rotuloOrigem}{ateHora}
        </span>
      );
    }

    if (requerAcaoGerencia || status === 'aguardando_alocacao_gerencia') {
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
            isDark
              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              : 'bg-amber-50 text-amber-900 border-amber-200'
          }`}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Pendente
        </span>
      );
    }

    if (atrasado) {
      if (status === 'em_atendimento') {
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              isDark
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-amber-100 text-amber-950 border-amber-300'
            }`}
            title="Atendimento iniciado em data/horário anterior e ainda não concluído"
          >
            <AlertTriangle className="w-3 h-3 shrink-0" />
            Atrasado • Em andamento
          </span>
        );
      }

      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
            isDark
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              : 'bg-amber-100 text-rose-900 border-amber-400'
          }`}
          title="Agendamento de data/horário anterior ainda não iniciado"
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          Atrasado • Não iniciado
        </span>
      );
    }

    switch (status) {
      case 'confirmado':
        return aguardandoPagamento ? (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              isDark
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-amber-50 text-amber-900 border-amber-200'
            }`}
            title="Agenda confirmada • Pagamento pendente (recebimento centralizado na tela Pedidos)"
          >
            <Clock className="w-3 h-3 shrink-0" />
            Confirmado • Aguardando pgto
          </span>
        ) : (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Confirmado
          </span>
        );
      case 'agendado':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Aguardando Confirmação
          </span>
        );
      case 'em_atendimento':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-purple-500/15 text-purple-400 border-purple-500/30'
                : 'bg-purple-50 text-purple-700 border-purple-200'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5 animate-pulse" />
            Em Atendimento
          </span>
        );
      case 'concluido':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                : 'bg-blue-50 text-blue-700 border-blue-200'
            }`}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Concluído
          </span>
        );
      case 'cancelado':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            <X className="w-3.5 h-3.5" />
            Cancelado
          </span>
        );
      case 'nao_compareceu':
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
              isDark
                ? 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            Não Compareceu
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className={`flex flex-col h-full w-full overflow-hidden font-sans ${isDark ? 'bg-[#0B0F17] text-white' : 'bg-slate-50 text-slate-900'}`}>
      {/* BLOCO SUPERIOR MOBILE COMPACTO (UMA LINHA DE AÇÕES + FAIXA HORIZONTAL DE TOTAIS) */}
      <div
        className={`md:hidden shrink-0 border-b px-3 py-2.5 space-y-2 ${
          isDark ? 'border-slate-800/80 bg-[#05080f]' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className={`p-2 rounded-xl border transition cursor-pointer shrink-0 ${
                isDark
                  ? 'bg-[#0B0F17] border-slate-800 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
              aria-label="Voltar"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-base font-black truncate">Agenda</h1>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                  isDark
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                }`}
              >
                {metricas.total}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Filtro (abre bottom sheet) */}
            <button
              type="button"
              onClick={() => setModalFiltrosMobileAberto(true)}
              className={`relative h-9 w-9 rounded-xl border inline-flex items-center justify-center transition cursor-pointer ${
                modoPeriodo !== 'hoje_para_frente' || statusFiltro !== 'todos' || profissionalFiltro !== 'todos' || Boolean(buscaTexto.trim()) || somenteEscalonamentos
                  ? isDark
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-emerald-100 border-emerald-400 text-black'
                  : isDark
                  ? 'bg-[#0B0F17] border-slate-800 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
              aria-label="Filtros da agenda"
              title="Filtros"
            >
              <Filter className="w-4 h-4" />
              {(modoPeriodo !== 'hoje_para_frente' ||
                statusFiltro !== 'todos' ||
                profissionalFiltro !== 'todos' ||
                Boolean(buscaTexto.trim()) ||
                somenteEscalonamentos) && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#05080f]"
                  aria-hidden="true"
                />
              )}
            </button>

            {/* Lembretes */}
            <button
              type="button"
              onClick={() => setModalLembretesAberto(true)}
              className={`relative h-9 w-9 rounded-xl border inline-flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-[#0B0F17] border-slate-800 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
              aria-label="Lembretes pendentes"
              title="Lembretes"
            >
              <Bell className="w-4 h-4" />
              {totalLembretesPendentes > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-[9px] font-black text-black flex items-center justify-center">
                  {totalLembretesPendentes}
                </span>
              )}
            </button>

            {/* Férias / Ausência */}
            {podeGerenciarAgendaEquipe && (
              <button
                type="button"
                onClick={() => setModalBloqueiosAberto(true)}
                className={`h-9 w-9 rounded-xl border inline-flex items-center justify-center transition cursor-pointer ${
                  isDark
                    ? 'bg-[#0B0F17] border-slate-800 text-amber-300'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
                aria-label="Férias e ausência"
                title="Férias / Ausência"
              >
                <CalendarOff className="w-4 h-4" />
              </button>
            )}

            {/* + Novo */}
            <button
              type="button"
              onClick={() => setModalNovoAberto(true)}
              className={`h-9 px-3 rounded-xl font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer border ${
                isDark
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
                  : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo</span>
            </button>
          </div>
        </div>
      </div>

      {/* BLOCO SUPERIOR DESKTOP (INTACTO): CABEÇALHO + KPIs + BARRA UNIFICADA DE BUSCA/FILTROS */}
      <div className={`hidden md:block p-4 md:p-6 border-b space-y-4 shrink-0 ${
        isDark ? 'border-slate-800/80 bg-[#0B0F17]' : 'border-slate-200/80 bg-slate-50'
      }`}>
        {/* 1. CABEÇALHO SUPERIOR & AÇÕES */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
                isDark
                  ? 'bg-[#05080f] border-slate-800/80 hover:bg-slate-900 text-white'
                  : 'bg-white border-slate-200/80 hover:bg-slate-50 text-slate-900 shadow-xs'
              }`}
              title="Voltar"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className={`text-2xl font-black flex items-center gap-2.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                <CalendarIcon className="w-7 h-7 text-emerald-500 shrink-0" />
                <span>Agenda de Serviços</span>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                    isDark
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                      : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  }`}
                >
                  {metricas.total}
                </span>
              </h1>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Controle de horários, expediente de profissionais e lembretes via WhatsApp
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-end sm:self-auto">
            <button
              type="button"
              onClick={() => {
                carregarAgendamentos();
                carregarContadorLembretes();
                carregarEscalonamentosPendentes();
              }}
              disabled={carregando}
              className={`h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                isDark
                  ? 'border-slate-800/80 bg-[#05080f] hover:bg-slate-900 text-slate-200'
                  : 'border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700'
              }`}
              title="Atualizar Agenda"
            >
              <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin text-emerald-500' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>

            {/* Botão de Lembretes Pendentes */}
            <button
              type="button"
              onClick={() => setModalLembretesAberto(true)}
              className={`h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer shadow-xs ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                  : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
              }`}
              title="Lembretes de atendimento via WhatsApp"
            >
              <Bell className="w-4 h-4" />
              <span className="hidden sm:inline">Lembretes</span>
              {totalLembretesPendentes > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                    isDark ? 'bg-slate-700 text-slate-100' : 'bg-slate-200 text-slate-800'
                  }`}
                >
                  {totalLembretesPendentes}
                </span>
              ) : null}
            </button>

            {podeGerenciarAgendaEquipe && (
              <button
                type="button"
                onClick={() => setModalBloqueiosAberto(true)}
                className={`h-10 px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer shadow-xs ${
                  isDark
                    ? 'border-slate-800/80 bg-[#05080f] hover:bg-slate-900 text-amber-300'
                    : 'border-slate-200 bg-white hover:bg-emerald-300 hover:border-emerald-400 text-slate-900 hover:text-black'
                }`}
                title="Registrar férias, atestados, ausências ou desligamento e remanejar clientes"
              >
                <CalendarOff className="w-4 h-4" />
                <span>Férias / Ausência e Remanejar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setModalNovoAberto(true)}
              className={`hubi-btn-cta h-10 px-4 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-sm border ${
                isDark
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-500'
                  : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>+ Novo Agendamento</span>
            </button>
          </div>
        </div>

        {/* 2. CARDS DE MÉTRICAS (5 KPI CARDS CENTRALIZADOS) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <div className={`rounded-2xl shadow-sm p-5 text-center border ${
            isDark ? 'bg-[#05080f] border-slate-800/80' : 'bg-white border-slate-200/80'
          }`}>
            <span className={`text-xs font-bold uppercase tracking-wider block ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              TOTAL
            </span>
            <span className={`text-2xl font-extrabold mt-1 block ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              {metricas.total}
            </span>
          </div>

          <div className={`rounded-2xl shadow-sm p-5 text-center border ${
            isDark ? 'bg-[#05080f] border-slate-800/80' : 'bg-white border-slate-200/80'
          }`}>
            <span className={`text-xs font-bold uppercase tracking-wider block ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              CONFIRMADOS
            </span>
            <span className={`text-2xl font-extrabold mt-1 block ${
              isDark ? 'text-emerald-400' : 'text-emerald-600'
            }`}>
              {metricas.confirmados}
            </span>
          </div>

          <div className={`rounded-2xl shadow-sm p-5 text-center border ${
            isDark ? 'bg-[#05080f] border-slate-800/80' : 'bg-white border-slate-200/80'
          }`}>
            <span className={`text-xs font-bold uppercase tracking-wider block ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              AGUARDANDO CONFIRMAÇÃO
            </span>
            <span className={`text-2xl font-extrabold mt-1 block ${
              isDark ? 'text-amber-400' : 'text-amber-600'
            }`}>
              {metricas.agendados}
            </span>
          </div>

          <button
            type="button"
            disabled={metricas.pendentes === 0}
            onClick={() => {
              if (metricas.pendentes > 0) {
                if (metricas.atrasados > 0) {
                  setSomenteEscalonamentos(false);
                  setStatusFiltro((prev) => (prev === 'atrasado' ? 'todos' : 'atrasado'));
                  return;
                }
                setSomenteEscalonamentos((prev) => {
                  const proximo = !prev;
                  if (proximo && statusFiltro !== 'todos') {
                    setStatusFiltro('todos');
                  }
                  return proximo;
                });
              }
            }}
            className={`rounded-2xl shadow-sm p-5 text-center border transition ${
              metricas.pendentes > 0 ? 'cursor-pointer' : 'cursor-default'
            } ${
              somenteEscalonamentos || statusFiltro === 'atrasado'
                ? isDark
                  ? 'bg-[#05080f] border-amber-400 ring-2 ring-amber-400/30'
                  : 'bg-white border-amber-500 ring-2 ring-amber-500/20'
                : isDark
                ? 'bg-[#05080f] border-slate-800/80 hover:border-slate-700'
                : 'bg-white border-slate-200/80 hover:border-slate-300'
            }`}
            title={
              metricas.atrasados > 0
                ? 'Filtrar agendamentos atrasados / não realizados'
                : metricas.pendentes > 0
                ? 'Filtrar combos aguardando organização de agenda'
                : 'Nenhuma pendência ou atraso em aberto'
            }
          >
            <span className={`text-xs font-bold uppercase tracking-wider block ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              PENDENTES
            </span>
            <span className={`text-2xl font-extrabold mt-1 block ${
              metricas.pendentes > 0
                ? isDark
                  ? 'text-amber-400'
                  : 'text-amber-600'
                : isDark
                ? 'text-slate-400'
                : 'text-slate-500'
            }`}>
              {metricas.pendentes}
            </span>
            {metricas.atrasados > 0 && (
              <span
                className={`text-[11px] font-bold mt-1 block ${
                  isDark ? 'text-amber-300' : 'text-amber-800'
                }`}
              >
                {metricas.atrasados} {metricas.atrasados === 1 ? 'atrasado' : 'atrasados'}
              </span>
            )}
          </button>

          <div className={`rounded-2xl shadow-sm p-5 text-center border ${
            isDark ? 'bg-[#05080f] border-slate-800/80' : 'bg-white border-slate-200/80'
          }`}>
            <span className={`text-xs font-bold uppercase tracking-wider block ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              CONCLUÍDOS
            </span>
            <span className={`text-2xl font-extrabold mt-1 block ${
              isDark ? 'text-blue-400' : 'text-blue-600'
            }`}>
              {metricas.concluidos}
            </span>
          </div>
        </div>

        {/* 3. BARRA DE FILTROS E BUSCA UNIFICADA */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Input de Busca Principal à Esquerda */}
          <div className="relative flex-1 min-w-[260px]">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`} />
            <input
              type="text"
              placeholder="Buscar cliente, serviço ou telefone..."
              value={buscaTexto}
              onChange={(e) => setBuscaTexto(e.target.value)}
              className={`w-full h-10 rounded-xl pl-10 pr-9 text-xs font-medium transition shadow-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 ${
                isDark
                  ? 'bg-[#0f172a] border border-slate-800 text-white placeholder-slate-400 focus:border-emerald-500'
                  : 'bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:border-emerald-500'
              }`}
            />
            {buscaTexto && (
              <button
                type="button"
                onClick={() => setBuscaTexto('')}
                className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
                }`}
                title="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Seletor de Período Inteligente */}
          <div ref={popoverPeriodoRef} className="relative z-30">
            <div
              className={`h-10 inline-flex items-center gap-1 rounded-xl border px-2.5 shadow-xs ${
                modoPeriodo !== 'hoje_para_frente'
                  ? isDark
                    ? 'bg-[#0f172a] border-emerald-500/50'
                    : 'bg-emerald-50/70 border-emerald-400'
                  : isDark
                  ? 'bg-[#0f172a] border-slate-800'
                  : 'bg-white border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandirPersonalizado(modoPeriodo === 'personalizado');
                  setRascunhoDataInicio(dataInicioPersonalizada);
                  setRascunhoDataFim(dataFimPersonalizada);
                  setPopoverPeriodoAberto((prev) => !prev);
                }}
                className="flex items-center gap-2 py-1 px-0.5 cursor-pointer"
                title="Selecionar período da agenda"
              >
                <CalendarIcon className="w-4 h-4 text-emerald-500 shrink-0" />
                <span
                  className={`text-xs font-bold whitespace-nowrap select-none ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {intervaloPeriodo.rotulo}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                    popoverPeriodoAberto ? 'rotate-180' : ''
                  } ${isDark ? 'text-slate-400' : 'text-slate-600'}`}
                />
              </button>

              {modoPeriodo !== 'hoje_para_frente' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setModoPeriodo('hoje_para_frente');
                    setExpandirPersonalizado(false);
                    setPopoverPeriodoAberto(false);
                  }}
                  className={`p-1 rounded-md transition cursor-pointer ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'text-slate-600 hover:text-black hover:bg-emerald-100'
                  }`}
                  title="Voltar para Hoje para frente"
                  aria-label="Voltar para Hoje para frente"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {popoverPeriodoAberto && (
              <>
                {/* Backdrop mobile */}
                <div
                  className="fixed inset-0 bg-black/40 z-[60] md:hidden"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPopoverPeriodoAberto(false);
                  }}
                />

                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`fixed inset-x-0 bottom-0 z-[70] rounded-t-3xl p-4 border-t shadow-2xl md:absolute md:inset-auto md:top-full md:mt-2 md:right-0 md:w-80 md:rounded-2xl md:border md:p-3 md:shadow-xl ${
                    isDark
                      ? 'bg-[#0f172a] border-slate-700 text-white'
                      : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2 md:hidden">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Selecionar Período
                    </span>
                    <button
                      type="button"
                      onClick={() => setPopoverPeriodoAberto(false)}
                      className={`p-1.5 rounded-lg ${
                        isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1">
                    {(
                      [
                        { id: 'hoje_para_frente', label: 'Hoje para frente', badge: 'Padrão' },
                        { id: 'hoje', label: 'Hoje' },
                        { id: 'esta_semana', label: 'Esta semana' },
                        { id: 'semana_passada', label: 'Semana passada' },
                        { id: 'este_mes', label: 'Este mês' },
                        { id: 'mes_passado', label: 'Mês passado' }
                      ] as Array<{ id: ModoPeriodoAgenda; label: string; badge?: string }>
                    ).map((op) => {
                      const ativo = modoPeriodo === op.id && !expandirPersonalizado;
                      return (
                        <button
                          key={op.id}
                          type="button"
                          onClick={() => {
                            setModoPeriodo(op.id);
                            setExpandirPersonalizado(false);
                            setPopoverPeriodoAberto(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            ativo
                              ? isDark
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-emerald-100 text-black border-emerald-400'
                              : isDark
                              ? 'border-transparent text-slate-200 hover:bg-slate-800/80'
                              : 'border-transparent text-slate-800 hover:bg-slate-100'
                          }`}
                        >
                          <span>{op.label}</span>
                          {op.badge && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold ${
                                isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {op.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setExpandirPersonalizado((prev) => !prev)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        modoPeriodo === 'personalizado' || expandirPersonalizado
                          ? isDark
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-emerald-100 text-black border-emerald-400'
                          : isDark
                          ? 'border-transparent text-slate-200 hover:bg-slate-800/80'
                          : 'border-transparent text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span>Período personalizado</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          expandirPersonalizado ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  {(expandirPersonalizado || modoPeriodo === 'personalizado') && (
                    <div
                      className={`mt-2.5 pt-2.5 border-t space-y-2.5 ${
                        isDark ? 'border-slate-800' : 'border-slate-200'
                      }`}
                    >
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            className={`text-[11px] font-bold block mb-1 ${
                              isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            Data Início
                          </label>
                          <input
                            type="date"
                            value={rascunhoDataInicio}
                            onChange={(e) => setRascunhoDataInicio(e.target.value)}
                            className={`w-full h-9 px-2.5 rounded-xl border text-xs font-medium ${
                              isDark
                                ? 'bg-slate-900 border-slate-700 text-white'
                                : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>
                        <div>
                          <label
                            className={`text-[11px] font-bold block mb-1 ${
                              isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            Data Fim
                          </label>
                          <input
                            type="date"
                            value={rascunhoDataFim}
                            onChange={(e) => setRascunhoDataFim(e.target.value)}
                            className={`w-full h-9 px-2.5 rounded-xl border text-xs font-medium ${
                              isDark
                                ? 'bg-slate-900 border-slate-700 text-white'
                                : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const ini = rascunhoDataInicio || obterDataLocalYYYYMMDD();
                          const fim = rascunhoDataFim || ini;
                          setDataInicioPersonalizada(ini <= fim ? ini : fim);
                          setDataFimPersonalizada(ini <= fim ? fim : ini);
                          setModoPeriodo('personalizado');
                          setPopoverPeriodoAberto(false);
                        }}
                        className={`w-full h-9 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          isDark
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                            : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                        }`}
                      >
                        Aplicar
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Selects Profissional e Status */}
          {restritoAoProprioProfissional ? (
            <select
              disabled
              value={usuario?.id || ''}
              title="Visualização restrita à sua própria agenda"
              className={`h-10 px-3 rounded-xl border text-xs font-medium shadow-xs cursor-not-allowed opacity-85 ${
                isDark
                  ? 'bg-[#0f172a] border-slate-800 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-900'
              }`}
            >
              <option value={usuario?.id || ''}>
                {usuario?.nome_completo || 'Minha Agenda'}{' '}
                {usuario?.especialidade_cargo ? `(${usuario.especialidade_cargo})` : ''}
              </option>
            </select>
          ) : (
            <select
              value={profissionalFiltro}
              onChange={(e) => setProfissionalFiltro(e.target.value)}
              className={`h-10 px-3 rounded-xl border text-xs font-medium shadow-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 cursor-pointer ${
                isDark
                  ? 'bg-[#0f172a] border-slate-800 text-white'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <option value="todos">Todos os Profissionais</option>
              {profissionais.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome_completo} {p.especialidade_cargo ? `(${p.especialidade_cargo})` : ''}
                </option>
              ))}
            </select>
          )}

          <select
            value={statusFiltro}
            onChange={(e) => {
              setSomenteEscalonamentos(false);
              setStatusFiltro(e.target.value);
            }}
            className={`h-10 px-3 rounded-xl border text-xs font-medium shadow-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 cursor-pointer ${
              isDark
                ? 'bg-[#0f172a] border-slate-800 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <option value="todos">Todos os Status</option>
            <option value="atrasado">Atrasados / Não realizados</option>
            <option value="aguardando_alocacao_gerencia">Pendentes</option>
            <option value="agendado">Aguardando Confirmação</option>
            <option value="pre_agendado">Pré-agendado</option>
            <option value="confirmado">Confirmados</option>
            <option value="em_atendimento">Em Atendimento</option>
            <option value="concluido">Concluídos</option>
            <option value="nao_compareceu">Não Compareceu</option>
            <option value="cancelado">Cancelados</option>
          </select>
        </div>
      </div>

      {/* 4. LISTAGEM EM TABELA/LISTA UNIFICADA */}
      <div className="flex-1 min-h-0 overflow-hidden p-4 md:p-6 flex flex-col">
        {carregando ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
            <span className="text-xs font-bold">Carregando horários agendados...</span>
          </div>
        ) : agendamentosFiltrados.length === 0 ? (
          <div className={`flex flex-col items-center justify-center py-16 px-4 rounded-2xl border text-center shadow-sm ${
            isDark ? 'bg-[#05080f] border-slate-800/90' : 'bg-white border-slate-200'
          }`}>
            <CalendarDays className="w-12 h-12 text-slate-500 mb-3 opacity-40" />
            <h3 className={`font-bold text-sm sm:text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {statusFiltro === 'atrasado'
                ? 'Nenhum agendamento atrasado'
                : modoPeriodo !== 'hoje_para_frente'
                ? 'Nenhum agendamento neste período'
                : 'Nenhum agendamento encontrado'}
            </h3>
            <p className={`text-xs mt-1 max-w-sm ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {statusFiltro === 'atrasado'
                ? 'Não há atendimentos atrasados em aberto com os filtros atuais.'
                : modoPeriodo !== 'hoje_para_frente'
                ? `Não há clientes agendados em "${intervaloPeriodo.rotulo}" com os filtros atuais.`
                : 'Não há atendimentos futuros, de hoje ou pendentes com os filtros atuais.'}
            </p>
            <button
              type="button"
              onClick={() => setModalNovoAberto(true)}
              className="hubi-btn-cta mt-4 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Agendar Novo Horário</span>
            </button>
          </div>
        ) : (
          <div className={`flex-1 min-h-0 flex flex-col rounded-2xl border overflow-hidden shadow-sm ${
            isDark ? 'bg-[#05080f] border-slate-800/90' : 'bg-white border-slate-200'
          }`}>
            {/* Cabeçalho da Tabela/Lista */}
            <div className={`hidden md:grid md:grid-cols-[105px_minmax(200px,1.5fr)_minmax(140px,1fr)_minmax(115px,0.8fr)_minmax(125px,0.85fr)_minmax(265px,1.35fr)] gap-4 items-center text-[11px] font-bold uppercase tracking-wider px-5 py-3.5 border-b shrink-0 ${
              isDark
                ? 'text-slate-400 bg-[#0b111a] border-slate-800'
                : 'text-slate-500 bg-slate-50/80 border-slate-200'
            }`}>
              <span>HORÁRIO</span>
              <span>SERVIÇO &amp; PROFISSIONAL</span>
              <span>CLIENTE</span>
              <span>LOCAL</span>
              <span>STATUS</span>
              <span className="text-right">AÇÕES</span>
            </div>

            {/* Linhas com scroll (scrollbar oculta no mobile) */}
            <div className={`flex-1 min-h-0 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:[scrollbar-width:auto] md:[&::-webkit-scrollbar]:block divide-y ${
              isDark ? 'divide-slate-800/70' : 'divide-slate-100'
            }`}>
              {agendamentosFiltrados.map((item) => {
                const modalidade = item.modalidade_local as string;
                const isExterno = modalidade === 'externo' || modalidade === 'domicilio';
                const duracaoMinutos = calcularDuracaoMinutos(item);
                const escalonado = precisaAcaoGerencia(item);
                const atrasado = isAgendamentoAtrasado(item);
                const statusPagamentoPedido = String(item.pedido?.status_pagamento || '').toLowerCase();
                const pedidoPago = Boolean(item.pedido_id && statusPagamentoPedido === 'pago');
                const pedidoAguardandoPgto = Boolean(atrasado && !pedidoPago && pagamentoPendenteNoPedido(item));
                const dataHojeStr = obterDataHojeBrasilYmd();
                const alocsComboCompleto = item.alocacoes_equipe || [];
                const alocsCombo =
                  restritoAoProprioProfissional && usuario?.id
                    ? alocsComboCompleto.filter((al) => al.profissional_id === usuario.id)
                    : alocsComboCompleto;
                const ehEquipeCombo = item.modo_atendimento === 'equipe' && alocsComboCompleto.length > 0;

                const resumoDiasCombo = ehEquipeCombo
                  ? Array.from(
                      alocsCombo.reduce(
                        (acc, al) => {
                          const dt =
                            al.data_execucao ||
                            extrairDataExecucaoDeAlocacao(al.data_hora_inicio, item.data_agendamento) ||
                            item.data_agendamento;
                          const atual = acc.get(dt) || {
                            data: dt,
                            qtdEtapas: 0,
                            nomesProfs: [] as string[],
                            semProf: 0,
                            duracaoMin: 0
                          };
                          atual.qtdEtapas += 1;
                          const nomeProf = al.profissional?.nome_completo?.trim();
                          if (al.profissional_id && nomeProf) {
                            const primeiroNome = nomeProf.split(' ')[0];
                            if (!atual.nomesProfs.includes(primeiroNome)) {
                              atual.nomesProfs.push(primeiroNome);
                            }
                          } else {
                            atual.semProf += 1;
                          }
                          const durEt = Number(al.etapa?.duracao_minutos || 0);
                          if (durEt > 0) {
                            atual.duracaoMin += durEt;
                          } else {
                            const d1 = new Date(al.data_hora_inicio);
                            const d2 = new Date(al.data_hora_fim);
                            const diff = !Number.isNaN(d1.getTime()) && !Number.isNaN(d2.getTime())
                              ? Math.max(5, Math.round((d2.getTime() - d1.getTime()) / 60000))
                              : 30;
                            atual.duracaoMin += diff;
                          }
                          acc.set(dt, atual);
                          return acc;
                        },
                        new Map<
                          string,
                          { data: string; qtdEtapas: number; nomesProfs: string[]; semProf: number; duracaoMin: number }
                        >()
                      )
                    )
                      .map(([, val]) => val)
                      .sort((a, b) => a.data.localeCompare(b.data))
                  : [];

                const duracaoTotalExibida =
                  ehEquipeCombo && resumoDiasCombo.length > 0
                    ? resumoDiasCombo.reduce((acc, d) => acc + d.duracaoMin, 0)
                    : duracaoMinutos;

                return (
                  <div
                    key={item.id}
                    className={`md:grid md:grid-cols-[105px_minmax(200px,1.5fr)_minmax(140px,1fr)_minmax(115px,0.8fr)_minmax(125px,0.85fr)_minmax(265px,1.35fr)] gap-3 md:gap-4 items-start px-3 py-3 md:px-5 md:py-4 transition-colors ${
                      atrasado
                        ? isDark
                          ? 'bg-amber-950/15 hover:bg-amber-950/25 border-l-4 border-l-amber-500'
                          : 'bg-amber-50/40 hover:bg-amber-50/70 border-l-4 border-l-amber-500'
                        : escalonado
                        ? isDark
                          ? 'bg-[#05080f] hover:bg-slate-900/40 border-l-4 border-l-amber-400'
                          : 'bg-white hover:bg-slate-50/70 border-l-4 border-l-amber-400'
                        : isDark
                        ? 'hover:bg-slate-900/40'
                        : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    {/* CARD COMPACTO MOBILE (tocar no corpo abre tela de detalhe com abas) */}
                    <div className="md:hidden space-y-2.5">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setAgendamentoDetalheMobile(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setAgendamentoDetalheMobile(item);
                          }
                        }}
                        className="space-y-1 cursor-pointer active:opacity-80"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-extrabold whitespace-nowrap ${
                            atrasado
                              ? isDark ? 'text-amber-300' : 'text-amber-900'
                              : isDark ? 'text-emerald-400' : 'text-emerald-700'
                          }`}>
                            {formatarDataPtBr(item.data_agendamento).slice(0, 5)} • {(item.hora_inicio || '').slice(0, 5)}–{(item.hora_fim || '').slice(0, 5)}
                          </span>
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            {isExterno && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                <Home className="w-2.5 h-2.5" />
                                Domicílio
                              </span>
                            )}
                            {atrasado && pedidoPago && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
                                Pago
                              </span>
                            )}
                            {atrasado && pedidoAguardandoPgto && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-50 text-amber-900 border border-amber-300">
                                Aguard. pgto
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-sm font-black leading-snug truncate">
                          {item.produto?.nome || 'Serviço Agendado'}
                        </div>

                        <div className={`flex items-center justify-between gap-2 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          <span className="inline-flex items-center gap-1 truncate min-w-0">
                            <User className="w-3 h-3 shrink-0" />
                            <span className="truncate font-semibold">
                              {ehEquipeCombo
                                ? `Combo (${alocsCombo.length} etapas)`
                                : item.profissional?.nome_completo || 'Não informado'}
                            </span>
                          </span>
                          <span className={`font-bold truncate shrink-0 max-w-[45%] ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                            {item.cliente_nome}
                          </span>
                        </div>

                        <div className="pt-0.5">
                          {renderBadgeStatus(
                            item.status_agendamento,
                            item.requer_acao_gerencia,
                            pagamentoPendenteNoPedido(item),
                            atrasado,
                            item.expira_em,
                            item.catalogo_sessao_id,
                            item.whatsapp_sessao_id
                          )}
                        </div>
                      </div>

                      {/* Ações rápidas compactas e táteis */}
                      {(() => {
                        const finalizadoOuCancelado =
                          item.status_agendamento === 'cancelado' ||
                          item.status_agendamento === 'concluido' ||
                          item.status_agendamento === 'nao_compareceu';
                        const isComboOuEquipe = Boolean(
                          ehEquipeCombo ||
                            item.combo_multi_dias ||
                            item.modo_atendimento === 'equipe' ||
                            item.produto?.eh_combo
                        );
                        const podeRemarcarOuRefazerCombo =
                          !finalizadoOuCancelado &&
                          (isComboOuEquipe
                            ? !precisaAcaoGerencia(item) && podeResolverEquipeGerencia
                            : true);

                        return (
                          <div className={`flex items-center justify-between gap-1.5 pt-2 border-t ${isDark ? 'border-slate-800/80' : 'border-slate-100'}`}>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {(item.status_agendamento === 'agendado' || item.status_agendamento === 'confirmado') &&
                                !precisaAcaoGerencia(item) && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={processandoAcaoId === item.id}
                                      onClick={() => handleAlterarStatus(item.id, 'em_atendimento')}
                                      className={`h-8 px-2.5 rounded-xl font-bold text-[11px] inline-flex items-center gap-1 border cursor-pointer disabled:opacity-50 ${
                                        isDark
                                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                          : 'bg-emerald-300 text-black border-emerald-400'
                                      }`}
                                    >
                                      <PlayCircle className="w-3.5 h-3.5" />
                                      <span>Iniciar</span>
                                    </button>
                                    {atrasado && (
                                      <button
                                        type="button"
                                        disabled={processandoAcaoId === item.id}
                                        onClick={() => handleAlterarStatus(item.id, 'concluido')}
                                        className={`h-8 px-2.5 rounded-xl font-bold text-[11px] inline-flex items-center gap-1 border cursor-pointer disabled:opacity-50 ${
                                          isDark
                                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                            : 'bg-emerald-300 text-black border-emerald-400'
                                        }`}
                                      >
                                        <CheckCheck className="w-3.5 h-3.5" />
                                        <span>Concluir</span>
                                      </button>
                                    )}
                                  </>
                                )}
                              {item.status_agendamento === 'em_atendimento' && (
                                <button
                                  type="button"
                                  disabled={processandoAcaoId === item.id}
                                  onClick={() => handleAlterarStatus(item.id, 'concluido')}
                                  className={`h-8 px-2.5 rounded-xl font-bold text-[11px] inline-flex items-center gap-1 border cursor-pointer disabled:opacity-50 ${
                                    isDark
                                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                      : 'bg-emerald-300 text-black border-emerald-400'
                                  }`}
                                >
                                  <CheckCheck className="w-3.5 h-3.5" />
                                  <span>Concluir</span>
                                </button>
                              )}
                              {precisaAcaoGerencia(item) && !finalizadoOuCancelado && podeResolverEquipeGerencia && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    ehEquipeCombo
                                      ? setAgendamentoParaGerenciarCombo(item)
                                      : setAgendamentoParaResolverEquipe(item)
                                  }
                                  className="h-8 px-2.5 rounded-xl font-bold text-[11px] inline-flex items-center gap-1 bg-emerald-300 text-black border border-emerald-400 cursor-pointer"
                                >
                                  <Users className="w-3.5 h-3.5" />
                                  <span>{ehEquipeCombo ? 'Organizar' : 'Definir'}</span>
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {item.pedido_id && (
                                <button
                                  type="button"
                                  disabled={carregandoReciboId === item.id}
                                  onClick={() => void handleAbrirReciboPedido(item)}
                                  className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                                    isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
                                  }`}
                                  aria-label="Cobrar ou ver recibo"
                                >
                                  <DollarSign className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={enviandoWppId === item.id || item.status_agendamento === 'cancelado'}
                                onClick={() =>
                                  handleDispararWhatsApp(
                                    item,
                                    item.status_agendamento === 'agendado' ? 'confirmacao_criacao' : 'lembrete'
                                  )
                                }
                                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-emerald-600 dark:text-emerald-400 cursor-pointer disabled:opacity-40"
                                aria-label="WhatsApp"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </button>
                              {podeRemarcarOuRefazerCombo && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isComboOuEquipe
                                      ? setAgendamentoParaGerenciarCombo(item)
                                      : setAgendamentoParaRemarcar(item)
                                  }
                                  className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                                    isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
                                  }`}
                                  aria-label="Remarcar"
                                >
                                  <CalendarClock className="w-4 h-4" />
                                </button>
                              )}
                              {!finalizadoOuCancelado && (
                                <button
                                  type="button"
                                  onClick={() => setAgendamentoParaCancelar(item)}
                                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-rose-500 cursor-pointer"
                                  aria-label="Cancelar ou não compareceu"
                                >
                                  <Ban className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* CONTEÚDO DESKTOP (INTACTO) */}
                    <div className="hidden md:contents">
                    {/* 1. HORÁRIO */}
                    <div>
                      <div
                        className={`w-24 rounded-xl p-2 text-center border ${
                          atrasado
                            ? isDark
                              ? 'bg-amber-500/10 border-amber-500/40'
                              : 'bg-amber-50 border-amber-300'
                            : isDark
                            ? 'bg-slate-800/80 border-slate-700/60'
                            : 'bg-slate-100 border-slate-200/80'
                        }`}
                      >
                        <span
                          className={`text-[10px] font-bold mb-0.5 inline-block ${
                            atrasado
                              ? isDark
                                ? 'bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded-md'
                                : 'bg-amber-200/80 text-black px-1.5 py-0.5 rounded-md'
                              : isDark
                              ? 'text-slate-200 block'
                              : 'text-slate-900 block'
                          }`}
                        >
                          {formatarDataPtBr(item.data_agendamento)}
                        </span>
                        <span className={`text-sm font-extrabold block leading-tight ${
                          atrasado
                            ? isDark
                              ? 'text-amber-300'
                              : 'text-amber-900'
                            : isDark
                            ? 'text-emerald-400'
                            : 'text-emerald-700'
                        }`}>
                          {(item.hora_inicio || '').slice(0, 5)}
                        </span>
                        <span className={`text-[11px] font-medium block mt-0.5 ${
                          isDark ? 'text-slate-400' : 'text-slate-600'
                        }`}>
                          até {(item.hora_fim || '').slice(0, 5)}
                        </span>
                      </div>
                    </div>

                    {/* 2. SERVIÇO & PROFISSIONAL */}
                    <div className="min-w-0 space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className={`font-bold text-base truncate ${isDark ? 'text-white' : 'text-black'}`}>
                          {item.produto?.nome || 'Serviço Agendado'}
                        </h4>
                        {ehEquipeCombo && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-900 border border-slate-200">
                            <Users className="w-3 h-3 text-slate-600" />
                            Combo • Equipe{item.combo_multi_dias ? ' / Multi-dias' : ''} ({alocsCombo.length} etapas)
                          </span>
                        )}
                        {item.data_evento && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-black border border-emerald-300">
                            <CalendarIcon className="w-3 h-3 text-emerald-700" />
                            Evento: {formatarDataPtBr(item.data_evento)}
                            {item.hora_evento ? ` às ${String(item.hora_evento).slice(0, 5)}` : ''}
                          </span>
                        )}
                      </div>

                      {ehEquipeCombo ? (
                        <div className="space-y-1">
                          {resumoDiasCombo.map((dia) => {
                            const dataPassada = Boolean(dia.data && dia.data < dataHojeStr);
                            const profsTexto =
                              dia.nomesProfs.length > 0
                                ? `(${dia.nomesProfs.slice(0, 3).join(', ')}${dia.nomesProfs.length > 3 ? '...' : ''})`
                                : '';
                            return (
                              <div
                                key={dia.data}
                                className="text-xs leading-snug text-slate-800 dark:text-slate-200 flex items-center gap-1.5 flex-wrap"
                              >
                                <span className="font-bold text-black dark:text-white">
                                  {formatarDataPtBr(dia.data).slice(0, 5)}
                                </span>
                                <span className="text-slate-500">—</span>
                                <span>
                                  {dia.qtdEtapas} {dia.qtdEtapas === 1 ? 'etapa' : 'etapas'}
                                  {profsTexto ? ` ${profsTexto}` : ''}
                                </span>
                                {dia.semProf > 0 && (
                                  <span className="text-amber-800 dark:text-amber-300 font-medium">
                                    • {dia.semProf} {dia.semProf === 1 ? 'etapa sem profissional definido' : 'etapas sem profissional definido'}
                                  </span>
                                )}
                                {dataPassada && (
                                  <span className="text-amber-800 dark:text-amber-300 font-semibold">
                                    • data anterior a hoje
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className={`flex items-center gap-3 text-xs flex-wrap ${
                          isDark ? 'text-slate-400' : 'text-slate-600'
                        }`}>
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            {item.profissional?.url_foto ? (
                              <img
                                src={item.profissional.url_foto}
                                alt={item.profissional.nome_completo || 'Profissional'}
                                className="w-5 h-5 rounded-md object-cover shrink-0 border border-slate-200"
                              />
                            ) : (
                              <User className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            )}
                            <span className={`font-medium truncate ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                              {item.profissional?.nome_completo || 'Não informado'}
                            </span>
                            {item.profissional?.especialidade_cargo && (
                              <span className="text-[11px] opacity-75">
                                ({item.profissional.especialidade_cargo})
                              </span>
                            )}
                          </span>
                        </div>
                      )}

                      <div className={`text-xs flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-700'}`}>
                        <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>
                          Duração total: <strong className={isDark ? 'text-slate-200' : 'text-black'}>{formatarDuracaoHumana(duracaoTotalExibida)}</strong> ({duracaoTotalExibida} min)
                        </span>
                      </div>

                      {/* Observações */}
                      {item.observacoes && (
                        <p className={`text-[11px] italic pt-0.5 truncate ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`} title={item.observacoes}>
                          Obs: {item.observacoes}
                        </p>
                      )}
                    </div>

                    {/* 3. CLIENTE */}
                    <div className="min-w-0">
                      <span className={`text-xs font-bold block truncate ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}>
                        {item.cliente_nome}
                      </span>
                      <span className={`text-xs block truncate ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}>
                        {item.cliente_whatsapp}
                      </span>
                      {['agendado', 'confirmado', 'em_atendimento'].includes(item.status_agendamento) &&
                        (item.pedido?.levar_produto_no_atendimento === true ||
                          (item.itens_fisicos_levar?.length || 0) > 0) &&
                        (item.itens_fisicos_levar?.length || 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => setAgendamentoProdutosModal(item)}
                            className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border transition cursor-pointer ${
                              isDark
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
                                : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
                            }`}
                            title="Clique para ver os produtos vinculados a este atendimento"
                          >
                            <Package className="w-3 h-3 shrink-0" />
                            <span>
                              {item.modalidade_local === 'externo'
                                ? 'Material para levar na visita'
                                : 'Possui produtos para entregar'}
                            </span>
                          </button>
                        )}
                    </div>

                    {/* 4. LOCAL */}
                    <div className="min-w-0">
                      {isExterno ? (
                        <button
                          type="button"
                          onClick={() => setAgendamentoEnderecoModal(item)}
                          title="Clique para ver o endereço e o mapa"
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                            isDark
                              ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/30'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'
                          }`}
                        >
                          <Home className="w-3 h-3 shrink-0" />
                          Em Domicílio
                        </button>
                      ) : (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          isDark
                            ? 'bg-slate-800/80 text-slate-300 border-slate-700/70'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}>
                          <Building2 className="w-3 h-3 shrink-0" />
                          Na Loja
                        </span>
                      )}
                    </div>

                    {/* 5. STATUS */}
                    <div className="flex flex-col items-start gap-1">
                      {renderBadgeStatus(
                        item.status_agendamento,
                        item.requer_acao_gerencia,
                        pagamentoPendenteNoPedido(item),
                        atrasado,
                        item.expira_em,
                        item.catalogo_sessao_id,
                        item.whatsapp_sessao_id
                      )}
                      {atrasado && pedidoPago && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isDark
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          }`}
                          title="Pedido vinculado já está pago — remarcar ou concluir retroativamente"
                        >
                          <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                          Pago
                        </span>
                      )}
                      {atrasado && pedidoAguardandoPgto && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isDark
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-amber-50 text-amber-900 border-amber-300'
                          }`}
                          title="Pedido vinculado ainda aguarda pagamento"
                        >
                          <DollarSign className="w-2.5 h-2.5 shrink-0" />
                          Aguardando pgto
                        </span>
                      )}
                    </div>

                    {/* 6. AÇÕES */}
                    <div className="flex items-center justify-start md:justify-end gap-2 flex-nowrap">
                      {(() => {
                        const finalizadoOuCancelado =
                          item.status_agendamento === 'cancelado' ||
                          item.status_agendamento === 'concluido' ||
                          item.status_agendamento === 'nao_compareceu';
                        const isComboOuEquipe = Boolean(
                          ehEquipeCombo ||
                            item.combo_multi_dias ||
                            item.modo_atendimento === 'equipe' ||
                            item.produto?.eh_combo
                        );
                        const podeRemarcarOuRefazerCombo =
                          !finalizadoOuCancelado &&
                          (isComboOuEquipe
                            ? !precisaAcaoGerencia(item) && podeResolverEquipeGerencia
                            : true);

                        return (
                          <>
                            <div className="min-w-[112px] flex items-center justify-end gap-1.5 shrink-0">
                              {ehEquipeCombo && precisaAcaoGerencia(item) && !finalizadoOuCancelado && (
                                podeResolverEquipeGerencia ? (
                                  <button
                                    type="button"
                                    onClick={() => setAgendamentoParaGerenciarCombo(item)}
                                    className="bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-semibold shadow-xs rounded-xl px-3 py-1.5 text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                                    title="Organizar datas, horários e profissionais deste combo"
                                  >
                                    <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
                                    <span>Organizar Agenda</span>
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-200 whitespace-nowrap">
                                    <Clock className="w-3 h-3" />
                                    Aguardando organização da equipe
                                  </span>
                                )
                              )}

                              {!ehEquipeCombo && precisaAcaoGerencia(item) && !finalizadoOuCancelado && (
                                podeResolverEquipeGerencia ? (
                                  <button
                                    type="button"
                                    onClick={() => setAgendamentoParaResolverEquipe(item)}
                                    className="bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-semibold shadow-xs rounded-xl px-3 py-1.5 text-xs sm:text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                                    title="Definir equipe completa e confirmar agendamento"
                                  >
                                    <Users className="w-3.5 h-3.5 shrink-0" />
                                    <span>Definir Profissionais</span>
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium bg-amber-50 text-amber-900 border border-amber-200">
                                    <Clock className="w-3 h-3" />
                                    Aguardando organização da equipe
                                  </span>
                                )
                              )}

                              {(item.status_agendamento === 'agendado' || item.status_agendamento === 'confirmado') &&
                                !precisaAcaoGerencia(item) && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={processandoAcaoId === item.id}
                                      onClick={() => handleAlterarStatus(item.id, 'em_atendimento')}
                                      className={`font-semibold rounded-xl px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 shadow-sm transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1 border ${
                                        isDark
                                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
                                          : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                                      }`}
                                      title="Iniciar atendimento"
                                    >
                                      {processandoAcaoId === item.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <PlayCircle className="w-3.5 h-3.5" />
                                      )}
                                      <span>Iniciar</span>
                                    </button>

                                    {atrasado && (
                                      <button
                                        type="button"
                                        disabled={processandoAcaoId === item.id}
                                        onClick={() => handleAlterarStatus(item.id, 'concluido')}
                                        className={`font-semibold rounded-xl px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0 shadow-xs transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1 border ${
                                          isDark
                                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
                                            : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                                        }`}
                                        title="Concluir atendimento retroativamente"
                                      >
                                        {processandoAcaoId === item.id ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <CheckCheck className="w-3.5 h-3.5" />
                                        )}
                                        <span>Concluir</span>
                                      </button>
                                    )}
                                  </>
                                )}

                              {item.status_agendamento === 'em_atendimento' && (
                                <button
                                  type="button"
                                  disabled={processandoAcaoId === item.id}
                                  onClick={() => handleAlterarStatus(item.id, 'concluido')}
                                  className={`font-semibold rounded-xl px-3.5 py-1.5 text-xs shadow-sm transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1 border ${
                                    isDark
                                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400'
                                      : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                                  }`}
                                  title="Concluir atendimento"
                                >
                                  {processandoAcaoId === item.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>Concluir</span>
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-4 gap-1.5 w-[144px] shrink-0 items-center justify-items-center">
                              {/* Coluna 1: Ver Recibo / Cobrança */}
                              {item.pedido_id ? (
                                <button
                                  type="button"
                                  disabled={carregandoReciboId === item.id}
                                  onClick={() => void handleAbrirReciboPedido(item)}
                                  className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
                                    isDark
                                      ? 'text-slate-300 hover:text-white hover:bg-slate-800'
                                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                  }`}
                                  title="Ver Recibo do Pedido"
                                >
                                  {carregandoReciboId === item.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Receipt className="w-4 h-4" />
                                  )}
                                </button>
                              ) : (
                                <span className="w-8 h-8" aria-hidden="true" />
                              )}

                              {/* Coluna 2: Lembrete / Cobrar Confirmação via WhatsApp */}
                              <button
                                type="button"
                                disabled={enviandoWppId === item.id || item.status_agendamento === 'cancelado'}
                                onClick={() =>
                                  handleDispararWhatsApp(
                                    item,
                                    item.status_agendamento === 'agendado' ? 'confirmacao_criacao' : 'lembrete'
                                  )
                                }
                                className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                  isDark
                                    ? 'text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15'
                                    : 'text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50'
                                }`}
                                title={
                                  item.status_agendamento === 'agendado'
                                    ? 'Cobrar confirmação via WhatsApp'
                                    : 'Lembrete WhatsApp'
                                }
                              >
                                {enviandoWppId === item.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <MessageCircle className="w-4 h-4" />
                                )}
                              </button>

                              {/* Coluna 3: Remarcar / Refazer Agenda do Combo */}
                              {podeRemarcarOuRefazerCombo ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isComboOuEquipe
                                      ? setAgendamentoParaGerenciarCombo(item)
                                      : setAgendamentoParaRemarcar(item)
                                  }
                                  className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition cursor-pointer ${
                                    isDark
                                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                                  }`}
                                  title={isComboOuEquipe ? 'Refazer Agenda do Combo' : 'Remarcar horário'}
                                >
                                  <CalendarClock className="w-4 h-4" />
                                </button>
                              ) : (
                                <span className="w-8 h-8" aria-hidden="true" />
                              )}

                              {/* Coluna 4: Cancelar / Não compareceu */}
                              {!finalizadoOuCancelado ? (
                                <button
                                  type="button"
                                  onClick={() => setAgendamentoParaCancelar(item)}
                                  className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                    isDark
                                      ? 'text-rose-400 hover:text-rose-300 hover:bg-rose-500/10'
                                      : 'text-rose-500 hover:text-rose-600 hover:bg-rose-50'
                                  }`}
                                  title="Cancelar ou marcar não comparecimento"
                                >
                                  <Ban className="w-4 h-4" />
                                </button>
                              ) : (
                                <span className="w-8 h-8" aria-hidden="true" />
                              )}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 5. MODAL: NOVO AGENDAMENTO AVULSO NA RETAGUARDA */}
      {modalNovoAberto && (
        <ModalNovoAgendamentoAvulso
          isOpen={modalNovoAberto}
          onClose={() => setModalNovoAberto(false)}
          lojaId={loja?.id || ''}
          servicosDisponiveis={servicos}
          profissionaisDisponiveis={profissionais}
          onAgendamentoCriado={() => {
            setModalNovoAberto(false);
            carregarAgendamentos();
          }}
        />
      )}

      {/* 6. MODAL: REMARCAÇÃO RÁPIDA PELA RETAGUARDA */}
      {agendamentoParaRemarcar && (
        <ModalRemarcarAgendamentoRetaguarda
          isOpen={Boolean(agendamentoParaRemarcar)}
          onClose={() => setAgendamentoParaRemarcar(null)}
          agendamento={agendamentoParaRemarcar}
          duracaoMinutos={calcularDuracaoMinutos(agendamentoParaRemarcar)}
          profissionais={profissionais}
          onRemarcado={() => {
            setAgendamentoParaRemarcar(null);
            mostrarSucesso('Agendamento remarcado com sucesso!');
            carregarAgendamentos();
          }}
        />
      )}

      {/* 7. MODAL: CANCELAMENTO */}
      {agendamentoParaCancelar && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className={`w-full max-w-md rounded-3xl p-5 border shadow-2xl space-y-4 ${
            isDark ? 'bg-[#0F172A] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-700/60 pb-3">
              <h3 className="font-bold text-sm flex items-center gap-2 text-rose-500">
                <AlertCircle className="w-5 h-5" />
                Confirmar Cancelamento
              </h3>
              <button
                type="button"
                onClick={() => setAgendamentoParaCancelar(null)}
                className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Tem certeza que deseja cancelar o agendamento de{' '}
              <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                {agendamentoParaCancelar.cliente_nome}
              </strong>{' '}
              para o serviço{' '}
              <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                {agendamentoParaCancelar.produto?.nome || 'Serviço'}
              </strong>{' '}
              às {agendamentoParaCancelar.hora_inicio}?
            </p>

            <div>
              <label className="text-xs font-bold block mb-1">Motivo do cancelamento (opcional):</label>
              <input
                type="text"
                placeholder="Ex: Cliente solicitou cancelamento por telefone"
                value={motivoCancelamento}
                onChange={(e) => setMotivoCancelamento(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-rose-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 flex-wrap">
              <button
                type="button"
                onClick={() => setAgendamentoParaCancelar(null)}
                className="hubi-btn-neutral px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white cursor-pointer transition"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={processandoAcaoId === agendamentoParaCancelar.id}
                onClick={() => handleAlterarStatus(agendamentoParaCancelar.id, 'nao_compareceu', motivoCancelamento)}
                className={`px-4 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-900 border-slate-300'
                }`}
              >
                {processandoAcaoId === agendamentoParaCancelar.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5" />
                )}
                <span>Não compareceu</span>
              </button>
              <button
                type="button"
                disabled={processandoAcaoId === agendamentoParaCancelar.id}
                onClick={() => handleAlterarStatus(agendamentoParaCancelar.id, 'cancelado', motivoCancelamento)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                {processandoAcaoId === agendamentoParaCancelar.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <X className="w-3.5 h-3.5" />
                )}
                <span>Cancelar e Liberar Vaga</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. MODAL: FILA DE LEMBRETES PENDENTES WHATSAPP */}
      {modalLembretesAberto && loja && (
        <ModalLembretesPendentesAgenda
          isOpen={modalLembretesAberto}
          onClose={() => setModalLembretesAberto(false)}
          loja={loja}
          onLembretesAtualizados={() => {
            carregarAgendamentos();
            carregarContadorLembretes();
          }}
        />
      )}

      {/* 9. MODAL COMPACTO: LOCAL DE ATENDIMENTO EM DOMICÍLIO */}
      {agendamentoEnderecoModal && loja && (
        <ModalEnderecoDomicilioAgenda
          isOpen={Boolean(agendamentoEnderecoModal)}
          agendamento={agendamentoEnderecoModal}
          lojaId={String(loja.id)}
          onClose={() => setAgendamentoEnderecoModal(null)}
        />
      )}

      {/* 10. MODAL DE RECIBO DO PEDIDO VINCULADO */}
      <ReciboPedidoModal
        isOpen={Boolean(pedidoParaRecibo)}
        pedido={pedidoParaRecibo}
        loja={loja}
        onClose={() => setPedidoParaRecibo(null)}
      />

      {/* 11. MODAL COMPACTO: PRODUTOS VINCULADOS AO ATENDIMENTO */}
      {agendamentoProdutosModal && (
        <div
          className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setAgendamentoProdutosModal(null)}
        >
          <div
            className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 ${
              isDark
                ? 'bg-[#0f172a] border-slate-700 text-white'
                : 'bg-white border-slate-200 text-black'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 pb-3 flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className={`text-sm font-extrabold leading-snug ${isDark ? 'text-white' : 'text-black'}`}>
                    {agendamentoProdutosModal.modalidade_local === 'externo'
                      ? 'Material para levar na visita'
                      : 'Produtos para entregar no atendimento'}
                  </h3>
                  <p className={`text-xs font-medium mt-0.5 truncate ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Pedido #{agendamentoProdutosModal.pedido?.numero_pedido || '—'} • {agendamentoProdutosModal.cliente_nome}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAgendamentoProdutosModal(null)}
                aria-label="Fechar"
                className="p-1.5 rounded-xl bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-black dark:text-slate-200 transition cursor-pointer shrink-0"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-2.5 max-h-72 overflow-y-auto">
              <div className={`text-xs font-semibold px-3 py-2 rounded-xl border ${
                isDark
                  ? 'bg-slate-900 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-black'
              }`}>
                Local:{' '}
                <strong className={isDark ? 'text-white' : 'text-black'}>
                  {agendamentoProdutosModal.modalidade_local === 'externo'
                    ? 'Levar na visita'
                    : 'Entregar no atendimento'}
                </strong>
              </div>

              <ul className="space-y-1.5">
                {(agendamentoProdutosModal.itens_fisicos_levar || []).map((prod, idx) => (
                  <li
                    key={`${prod.nome_produto}-${idx}`}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                      isDark
                        ? 'bg-slate-900/70 border-slate-800 text-slate-100'
                        : 'bg-white border-slate-200 text-black'
                    }`}
                  >
                    <span className="whitespace-normal break-words">
                      <strong className="text-emerald-700 dark:text-emerald-400">{prod.quantidade}x</strong>{' '}
                      {prod.nome_produto}
                      {prod.rotulo_variacao ? ` (${prod.rotulo_variacao})` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={`px-5 py-3 border-t flex justify-end ${
              isDark ? 'border-slate-800 bg-slate-900/50' : 'border-slate-200 bg-slate-50'
            }`}>
              <button
                type="button"
                onClick={() => setAgendamentoProdutosModal(null)}
                className={`px-4 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black'
                }`}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 11. MODAL DE FÉRIAS, AUSÊNCIAS E REMANEJAMENTO DE AGENDA */}
      {modalBloqueiosAberto && loja && (
        <ModalBloqueioERemanejamentoAgenda
          isOpen={modalBloqueiosAberto}
          onClose={() => setModalBloqueiosAberto(false)}
          loja={loja}
          operadorUsuarioId={usuario?.id || null}
          profissionais={profissionais}
          profissionalInicialId={profissionalFiltroEfetivo !== 'todos' ? profissionalFiltroEfetivo : undefined}
          onConcluido={() => {
            carregarAgendamentos();
            carregarProfissionais();
            carregarEscalonamentosPendentes();
          }}
        />
      )}

      {/* 12. MODAL GERENCIAL: MONTAR / RESOLVER EQUIPE ESCALONADA */}
      {agendamentoParaResolverEquipe && loja && (
        <ModalResolverEquipeGerencia
          isOpen={Boolean(agendamentoParaResolverEquipe)}
          onClose={() => setAgendamentoParaResolverEquipe(null)}
          agendamento={agendamentoParaResolverEquipe}
          loja={loja}
          gerenteUsuarioId={usuario?.id}
          colaboradoresPrestadores={profissionais}
          onEquipeResolvida={() => {
            carregarAgendamentos();
            carregarEscalonamentosPendentes();
          }}
        />
      )}

      {/* 13. MODAL EDITOR COMPLETO DE AGENDA DO COMBO (MULTI-DIAS / HORÁRIOS / EQUIPE) */}
      {agendamentoParaGerenciarCombo && loja && (
        <ModalGerenciarAgendaCombo
          isOpen={Boolean(agendamentoParaGerenciarCombo)}
          onClose={() => setAgendamentoParaGerenciarCombo(null)}
          agendamento={agendamentoParaGerenciarCombo}
          loja={loja}
          usuarioResponsavelId={usuario?.id}
          colaboradoresPrestadores={profissionais}
          onAgendaConfirmada={() => {
            setAgendamentoParaGerenciarCombo(null);
            carregarAgendamentos();
            carregarEscalonamentosPendentes();
            carregarContadorLembretes();
          }}
        />
      )}

      {/* 14. BOTTOM SHEET DE FILTROS MOBILE */}
      {modalFiltrosMobileAberto && (
        <div
          className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-xs flex items-end md:hidden"
          onClick={() => setModalFiltrosMobileAberto(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full rounded-t-3xl border-t p-4 space-y-3.5 max-h-[85vh] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden shadow-2xl ${
              isDark ? 'bg-[#05080f] border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-wider">Filtros da Agenda</h3>
              <button
                type="button"
                onClick={() => setModalFiltrosMobileAberto(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white cursor-pointer"
                aria-label="Fechar filtros"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Busca */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Buscar cliente, serviço ou telefone..."
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                className={`w-full h-10 rounded-xl pl-9 pr-9 text-xs font-medium border ${
                  isDark ? 'bg-[#0B0F17] border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              />
              {buscaTexto && (
                <button
                  type="button"
                  onClick={() => setBuscaTexto('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Período */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Período
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'hoje_para_frente', label: 'Hoje para frente' },
                    { id: 'hoje', label: 'Hoje' },
                    { id: 'esta_semana', label: 'Esta semana' },
                    { id: 'semana_passada', label: 'Semana passada' },
                    { id: 'este_mes', label: 'Este mês' },
                    { id: 'mes_passado', label: 'Mês passado' },
                    { id: 'personalizado', label: 'Personalizado' }
                  ] as Array<{ id: ModoPeriodoAgenda; label: string }>
                ).map((op) => {
                  const ativo = modoPeriodo === op.id;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        setModoPeriodo(op.id);
                        if (op.id === 'personalizado') {
                          setRascunhoDataInicio(dataInicioPersonalizada);
                          setRascunhoDataFim(dataFimPersonalizada);
                        }
                      }}
                      className={`h-9 px-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        ativo
                          ? isDark
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                            : 'bg-emerald-300 text-black border-emerald-400'
                          : isDark
                          ? 'bg-[#0B0F17] text-slate-300 border-slate-800'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {op.label}
                    </button>
                  );
                })}
              </div>

              {modoPeriodo === 'personalizado' && (
                <div className="grid grid-cols-2 gap-2 pt-1.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Início</label>
                    <input
                      type="date"
                      value={rascunhoDataInicio}
                      onChange={(e) => setRascunhoDataInicio(e.target.value)}
                      className={`w-full h-9 px-2 rounded-xl border text-xs ${
                        isDark ? 'bg-[#0B0F17] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Fim</label>
                    <input
                      type="date"
                      value={rascunhoDataFim}
                      onChange={(e) => setRascunhoDataFim(e.target.value)}
                      className={`w-full h-9 px-2 rounded-xl border text-xs ${
                        isDark ? 'bg-[#0B0F17] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Profissional */}
            {!restritoAoProprioProfissional && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Profissional
                </label>
                <select
                  value={profissionalFiltro}
                  onChange={(e) => setProfissionalFiltro(e.target.value)}
                  className={`w-full h-10 px-3 rounded-xl border text-xs font-medium ${
                    isDark ? 'bg-[#0B0F17] border-slate-700 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                >
                  <option value="todos">Todos os Profissionais</option>
                  {profissionais.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome_completo}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Status com contagens sincronizadas */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Status
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      id: 'todos',
                      label: 'Todos',
                      count: metricas.total,
                      ativo: statusFiltro === 'todos' && !somenteEscalonamentos,
                      onSelect: () => {
                        setSomenteEscalonamentos(false);
                        setStatusFiltro('todos');
                      }
                    },
                    {
                      id: 'confirmado',
                      label: 'Confirmados',
                      count: metricas.confirmados,
                      ativo: statusFiltro === 'confirmado',
                      onSelect: () => {
                        setSomenteEscalonamentos(false);
                        setStatusFiltro('confirmado');
                      }
                    },
                    {
                      id: 'agendado',
                      label: 'Aguardando Confirmação',
                      count: metricas.agendados,
                      ativo: statusFiltro === 'agendado',
                      onSelect: () => {
                        setSomenteEscalonamentos(false);
                        setStatusFiltro('agendado');
                      }
                    },
                    {
                      id: 'pendentes',
                      label: 'Pendentes',
                      count: metricas.pendentes,
                      sub: metricas.atrasados > 0 ? `${metricas.atrasados} atr.` : undefined,
                      ativo: somenteEscalonamentos || statusFiltro === 'atrasado' || statusFiltro === 'aguardando_alocacao_gerencia',
                      onSelect: () => {
                        if (metricas.atrasados > 0) {
                          setSomenteEscalonamentos(false);
                          setStatusFiltro('atrasado');
                        } else {
                          setStatusFiltro('todos');
                          setSomenteEscalonamentos(true);
                        }
                      }
                    },
                    {
                      id: 'concluido',
                      label: 'Concluídos',
                      count: metricas.concluidos,
                      ativo: statusFiltro === 'concluido',
                      onSelect: () => {
                        setSomenteEscalonamentos(false);
                        setStatusFiltro('concluido');
                      }
                    }
                  ] as Array<{
                    id: string;
                    label: string;
                    count: number;
                    sub?: string;
                    ativo: boolean;
                    onSelect: () => void;
                  }>
                ).map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={op.onSelect}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                      op.ativo
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                          : 'bg-emerald-300 text-black border-emerald-400'
                        : isDark
                        ? 'bg-[#0B0F17] text-slate-200 border-slate-800'
                        : 'bg-slate-50 text-slate-800 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold leading-tight block truncate">{op.label}</span>
                      {op.sub && (
                        <span
                          className={`text-[10px] font-semibold block leading-none mt-0.5 ${
                            op.ativo
                              ? isDark
                                ? 'text-amber-300'
                                : 'text-amber-900'
                              : isDark
                              ? 'text-amber-400'
                              : 'text-amber-700'
                          }`}
                        >
                          {op.sub}
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xs font-black px-2 py-0.5 rounded-full shrink-0 ${
                        op.ativo
                          ? isDark
                            ? 'bg-emerald-500/30 text-white'
                            : 'bg-black/10 text-black'
                          : isDark
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-white text-slate-700 border border-slate-200'
                      }`}
                    >
                      {op.count}
                    </span>
                  </button>
                ))}
              </div>

              <select
                value={statusFiltro}
                onChange={(e) => {
                  setSomenteEscalonamentos(false);
                  setStatusFiltro(e.target.value);
                }}
                aria-label="Outros status"
                className={`w-full h-9 px-3 rounded-xl border text-xs font-medium ${
                  isDark ? 'bg-[#0B0F17] border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <option value="todos">Outros status: Todos</option>
                <option value="atrasado">Atrasados / Não realizados</option>
                <option value="aguardando_alocacao_gerencia">Pendentes de organização</option>
                <option value="pre_agendado">Pré-agendado</option>
                <option value="em_atendimento">Em Atendimento</option>
                <option value="nao_compareceu">Não Compareceu</option>
                <option value="cancelado">Cancelados</option>
              </select>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setBuscaTexto('');
                  setModoPeriodo('hoje_para_frente');
                  setProfissionalFiltro('todos');
                  setStatusFiltro('todos');
                  setSomenteEscalonamentos(false);
                  setModalFiltrosMobileAberto(false);
                }}
                className={`h-10 px-4 rounded-xl border text-xs font-bold cursor-pointer ${
                  isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-slate-700'
                }`}
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (modoPeriodo === 'personalizado') {
                    const ini = rascunhoDataInicio || obterDataLocalYYYYMMDD();
                    const fim = rascunhoDataFim || ini;
                    setDataInicioPersonalizada(ini <= fim ? ini : fim);
                    setDataFimPersonalizada(ini <= fim ? fim : ini);
                  }
                  setModalFiltrosMobileAberto(false);
                }}
                className="flex-1 h-10 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs cursor-pointer"
              >
                Aplicar Filtros
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 15. TELA DE DETALHE DO AGENDAMENTO MOBILE (COM ABAS) */}
      {(() => {
        const detalheAtual = agendamentoDetalheMobile
          ? agendamentos.find((a) => a.id === agendamentoDetalheMobile.id) || agendamentoDetalheMobile
          : null;
        if (!detalheAtual) return null;
        return (
          <ModalDetalheAgendamentoMobile
            agendamento={detalheAtual}
            onClose={() => setAgendamentoDetalheMobile(null)}
            isDark={isDark}
            duracaoTotalMinutos={calcularDuracaoMinutos(detalheAtual)}
            precisaAcaoGerencia={precisaAcaoGerencia(detalheAtual)}
            podeResolverEquipeGerencia={podeResolverEquipeGerencia}
            pagamentoPendente={pagamentoPendenteNoPedido(detalheAtual)}
            processandoAcao={processandoAcaoId === detalheAtual.id}
            enviandoWpp={enviandoWppId === detalheAtual.id}
            carregandoRecibo={carregandoReciboId === detalheAtual.id}
            badgeStatusNode={renderBadgeStatus(
              detalheAtual.status_agendamento,
              detalheAtual.requer_acao_gerencia,
              pagamentoPendenteNoPedido(detalheAtual),
              isAgendamentoAtrasado(detalheAtual),
              detalheAtual.expira_em,
              detalheAtual.catalogo_sessao_id,
              detalheAtual.whatsapp_sessao_id
            )}
            onAlterarStatus={(id, status) => void handleAlterarStatus(id, status)}
            onDispararWhatsApp={(ag, tipo) => void handleDispararWhatsApp(ag, tipo)}
            onRemarcar={(ag) => setAgendamentoParaRemarcar(ag)}
            onGerenciarCombo={(ag) => setAgendamentoParaGerenciarCombo(ag)}
            onResolverEquipe={(ag) => setAgendamentoParaResolverEquipe(ag)}
            onAbrirRecibo={(ag) => void handleAbrirReciboPedido(ag)}
            onAbrirEndereco={(ag) => setAgendamentoEnderecoModal(ag)}
            onCancelar={(ag) => setAgendamentoParaCancelar(ag)}
            onAbrirCliente={() => {
              setAgendamentoDetalheMobile(null);
              navigate('/clientes');
            }}
          />
        );
      })()}
    </div>
  );
};

// =============================================================================
// SUBCOMPONENTE MODAL: NOVO AGENDAMENTO AVULSO NA RETAGUARDA
// =============================================================================

interface ModalNovoAgendamentoAvulsoProps {
  isOpen: boolean;
  onClose: () => void;
  lojaId: string;
  servicosDisponiveis: Produto[];
  profissionaisDisponiveis: UsuarioLoja[];
  onAgendamentoCriado: () => void;
}

const ModalNovoAgendamentoAvulso: React.FC<ModalNovoAgendamentoAvulsoProps> = ({
  isOpen,
  onClose,
  lojaId,
  servicosDisponiveis,
  profissionaisDisponiveis,
  onAgendamentoCriado
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-novo-agendamento-avulso');
  const { isDark } = useTheme();
  const { mostrarAviso, mostrarErro, mostrarSucesso } = useFeedbackModal();

  const [clienteNome, setClienteNome] = useState<string>('');
  const [clienteWhatsapp, setClienteWhatsapp] = useState<string>('');
  const [servicoId, setServicoId] = useState<string>('');
  const [profissionalId, setProfissionalId] = useState<string>('');
  const [dataAgendamento, setDataAgendamento] = useState<string>(() => obterDataLocalYYYYMMDD());
  const [modalidadeLocal, setModalidadeLocal] = useState<ModalidadeLocalPrestacao>('loja');
  const [enderecoSnapshot, setEnderecoSnapshot] = useState<string>('');
  const [observacoes, setObservacoes] = useState<string>('');

  const [slotsDisponiveis, setSlotsDisponiveis] = useState<SlotHorarioDisponivel[]>([]);
  const [slotSelecionado, setSlotSelecionado] = useState<SlotHorarioDisponivel | null>(null);
  const [carregandoSlots, setCarregandoSlots] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [profissionalCurriculo, setProfissionalCurriculo] = useState<UsuarioLoja | null>(null);

  // Inicializa com primeiro serviço
  useEffect(() => {
    if (servicosDisponiveis.length > 0 && !servicoId) {
      setServicoId(servicosDisponiveis[0].id);
    }
  }, [servicosDisponiveis, servicoId]);

  // Inicializa com primeiro profissional
  useEffect(() => {
    if (profissionaisDisponiveis.length > 0 && !profissionalId) {
      setProfissionalId(profissionaisDisponiveis[0].id);
    }
  }, [profissionaisDisponiveis, profissionalId]);

  const servicoAtual = useMemo(() => {
    return servicosDisponiveis.find((s) => s.id === servicoId);
  }, [servicosDisponiveis, servicoId]);

  // Recalcular slots quando mudar profissional, data ou serviço
  useEffect(() => {
    if (!lojaId || !servicoId || !profissionalId || !dataAgendamento) {
      setSlotsDisponiveis([]);
      setSlotSelecionado(null);
      return;
    }

    let ativo = true;
    setCarregandoSlots(true);
    setSlotSelecionado(null);

    const duracao = servicoAtual?.duracao_estimada_minutos || 30;

    agendamentoService
      .calcularSlotsDisponiveis(lojaId, servicoId, profissionalId, dataAgendamento, duracao)
      .then((slots) => {
        if (ativo) {
          setSlotsDisponiveis(slots);
        }
      })
      .catch((err) => {
        console.error('Erro ao calcular horários livres:', err);
      })
      .finally(() => {
        if (ativo) setCarregandoSlots(false);
      });

    return () => {
      ativo = false;
    };
  }, [lojaId, servicoId, profissionalId, dataAgendamento, servicoAtual]);

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteNome.trim()) {
      mostrarAviso('Informe o nome do cliente.');
      return;
    }
    if (!clienteWhatsapp.trim()) {
      mostrarAviso('Informe o WhatsApp do cliente para envio de confirmação.');
      return;
    }
    if (!servicoId) {
      mostrarAviso('Selecione um serviço.');
      return;
    }
    if (!profissionalId) {
      mostrarAviso('Selecione um profissional habilitado.');
      return;
    }
    if (!slotSelecionado) {
      mostrarAviso('Selecione um horário disponível no quadro abaixo.');
      return;
    }
    if (modalidadeLocal === 'externo' && !enderecoSnapshot.trim()) {
      mostrarAviso('Para atendimento externo, informe o endereço de prestação do serviço.');
      return;
    }

    setSalvando(true);
    try {
      await agendamentoService.criarAgendamento({
        lojaId,
        produtoId: servicoId,
        profissionalId,
        clienteNome,
        clienteWhatsapp,
        dataAgendamento,
        horaInicio: slotSelecionado.hora_inicio,
        horaFim: slotSelecionado.hora_fim,
        modalidadeLocal,
        enderecoPrestacaoSnapshot: modalidadeLocal === 'externo' ? enderecoSnapshot.trim() : null,
        observacoes: observacoes.trim() || null
      });

      mostrarSucesso('Agendamento criado com sucesso!');
      onAgendamentoCriado();
    } catch (err: unknown) {
      console.error('Erro ao criar agendamento:', err);
      const errMsg = err instanceof Error ? err.message : 'Falha ao registrar agendamento.';
      mostrarErro(errMsg);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
      <div className={`w-full max-w-xl max-h-[90vh] rounded-3xl border flex flex-col shadow-2xl overflow-hidden ${
        isDark ? 'bg-[#0F172A] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
      }`}>
        <div className="p-4 border-b border-slate-700/60 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-emerald-500" />
            <h3 className="font-bold text-sm sm:text-base">Novo Agendamento Avulso</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSalvar} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Dados do Cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold block mb-1">Nome do Cliente *</label>
              <input
                type="text"
                required
                placeholder="Ex: João da Silva"
                value={clienteNome}
                onChange={(e) => setClienteNome(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">WhatsApp do Cliente *</label>
              <input
                type="text"
                required
                placeholder="(DDD) 99999-9999"
                value={clienteWhatsapp}
                onChange={(e) => setClienteWhatsapp(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>
          </div>

          {/* Seleção de Serviço e Profissional */}
          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold block mb-1">Serviço *</label>
              <select
                value={servicoId}
                onChange={(e) => setServicoId(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 cursor-pointer ${
                  isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              >
                {servicosDisponiveis.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome} ({s.duracao_estimada_minutos || 30} min)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold block mb-1.5">2. Com qual profissional? *</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-0.5">
                {profissionaisDisponiveis.map((p) => {
                  const isSel = p.id === profissionalId;
                  const iniciais = (p.nome_completo || 'PR')
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  const temCurriculoAprovado = Boolean(p.mini_curriculo?.trim()) && p.curriculo_aprovado === true;

                  return (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setProfissionalId(p.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setProfissionalId(p.id);
                        }
                      }}
                      className={`p-2.5 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                        isSel
                          ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                          : isDark
                          ? 'border-slate-800 bg-slate-900/70 hover:bg-slate-800'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <div className={`w-14 h-14 rounded-xl font-black text-sm flex items-center justify-center shrink-0 border overflow-hidden ${
                        isSel
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : isDark
                          ? 'bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}>
                        {p.url_foto ? (
                          <img src={p.url_foto} alt={p.nome_completo} className="w-full h-full object-cover" />
                        ) : (
                          iniciais
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold truncate">{p.nome_completo}</span>
                          {temCurriculoAprovado && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProfissionalCurriculo(p);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer"
                            >
                              <Info className="w-3 h-3" />
                              <span>Ver currículo</span>
                            </button>
                          )}
                        </div>
                        {p.especialidade_cargo && (
                          <span className="text-[11px] text-slate-400 truncate block">{p.especialidade_cargo}</span>
                        )}
                      </div>
                      {isSel && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Data do Agendamento */}
          <div>
            <label className="text-xs font-bold block mb-1">Data do Agendamento *</label>
            <input
              type="date"
              required
              value={dataAgendamento}
              onChange={(e) => setDataAgendamento(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 cursor-pointer ${
                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>

          {/* Modalidade de Local */}
          <div>
            <label className="text-xs font-bold block mb-1">Local da Prestação</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setModalidadeLocal('loja')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  modalidadeLocal === 'loja'
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-400'
                    : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Na Loja Física
              </button>
              <button
                type="button"
                onClick={() => setModalidadeLocal('externo')}
                className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  modalidadeLocal === 'externo'
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-400'
                    : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              >
                <Home className="w-3.5 h-3.5" />
                Externo (Domicílio)
              </button>
            </div>
          </div>

          {modalidadeLocal === 'externo' && (
            <div>
              <label className="text-xs font-bold block mb-1">Endereço de Atendimento *</label>
              <input
                type="text"
                required
                placeholder="Rua, número, complemento, bairro e cidade"
                value={enderecoSnapshot}
                onChange={(e) => setEnderecoSnapshot(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>
          )}

          {/* Horários Disponíveis */}
          <div>
            <label className="text-xs font-bold block mb-1.5 flex items-center justify-between">
              <span>Horários Disponíveis (em tempo real) *</span>
              {carregandoSlots && (
                <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Calculando slots...
                </span>
              )}
            </label>

            {carregandoSlots ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Verificando expediente e conflitos de horários...
              </div>
            ) : slotsDisponiveis.length === 0 ? (
              <div className="py-6 px-4 rounded-xl border border-dashed border-amber-500/40 text-center text-xs text-amber-500">
                Nenhum horário disponível para este profissional nesta data. Tente outro dia ou colaborador.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1">
                {slotsDisponiveis.map((slot) => {
                  const isSel = slotSelecionado?.hora_inicio === slot.hora_inicio;
                  return (
                    <button
                      key={slot.hora_inicio}
                      type="button"
                      disabled={!slot.disponivel}
                      onClick={() => setSlotSelecionado(slot)}
                      className={`p-2 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center cursor-pointer ${
                        !slot.disponivel
                          ? 'opacity-30 cursor-not-allowed bg-slate-900/40 border-slate-800 text-slate-500 line-through'
                          : isSel
                          ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                          : isDark
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
                      }`}
                      title={slot.motivo_indisponibilidade}
                    >
                      <span>{slot.hora_inicio}</span>
                      <span className="text-[9px] opacity-75">{slot.hora_fim}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-bold block mb-1">Observações Internas</label>
            <textarea
              rows={2}
              placeholder="Instruções para o profissional..."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 resize-none ${
                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-700/60">
            <button
              type="button"
              onClick={onClose}
              className="hubi-btn-neutral px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando || !slotSelecionado}
              className="hubi-btn-cta px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40"
            >
              {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Criar Agendamento</span>
            </button>
          </div>
        </form>
      </div>

      <ModalMiniCurriculoProfissional
        isOpen={Boolean(profissionalCurriculo)}
        onClose={() => setProfissionalCurriculo(null)}
        profissional={profissionalCurriculo}
        onSelecionar={(prof) => setProfissionalId(prof.id)}
      />
    </div>
  );
};

// =============================================================================
// SUBCOMPONENTE MODAL: REMARCAÇÃO RÁPIDA PELA RETAGUARDA
// =============================================================================

interface ModalRemarcarAgendamentoRetaguardaProps {
  isOpen: boolean;
  onClose: () => void;
  agendamento: AgendamentoServico;
  duracaoMinutos?: number;
  profissionais: UsuarioLoja[];
  onRemarcado: () => void;
}

const ModalRemarcarAgendamentoRetaguarda: React.FC<ModalRemarcarAgendamentoRetaguardaProps> = ({
  isOpen,
  onClose,
  agendamento,
  duracaoMinutos,
  profissionais,
  onRemarcado
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-remarcar-agendamento-retaguarda');
  const { isDark } = useTheme();
  const { mostrarAviso, mostrarErro } = useFeedbackModal();

  const [novaData, setNovaData] = useState<string>(agendamento.data_agendamento);
  const [profissionalId, setProfissionalId] = useState<string>(agendamento.profissional_id || '');
  const [motivo, setMotivo] = useState<string>('');

  const [slotsDisponiveis, setSlotsDisponiveis] = useState<SlotHorarioDisponivel[]>([]);
  const [slotSelecionado, setSlotSelecionado] = useState<SlotHorarioDisponivel | null>(null);
  const [carregandoSlots, setCarregandoSlots] = useState<boolean>(false);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [profissionalCurriculo, setProfissionalCurriculo] = useState<UsuarioLoja | null>(null);
  const [buscaProfissionalRemarcar, setBuscaProfissionalRemarcar] = useState<string>('');

  useEffect(() => {
    setBuscaProfissionalRemarcar('');
  }, [isOpen, agendamento.id]);

  const profissionaisFiltrados = useMemo(() => {
    const normalizar = (texto: string) =>
      texto
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();

    const termo = normalizar(buscaProfissionalRemarcar);
    if (!termo) return profissionais;

    return profissionais.filter((p) => {
      const nome = normalizar(p.nome_completo || '');
      const especialidade = normalizar(p.especialidade_cargo || '');
      return nome.includes(termo) || especialidade.includes(termo);
    });
  }, [profissionais, buscaProfissionalRemarcar]);

  useEffect(() => {
    if (!agendamento.loja_id || !agendamento.produto_id || !profissionalId || !novaData) return;

    let ativo = true;
    setCarregandoSlots(true);
    setSlotSelecionado(null);

    agendamentoService
      .calcularSlotsDisponiveis(
        agendamento.loja_id,
        agendamento.produto_id,
        profissionalId,
        novaData,
        duracaoMinutos || agendamento.duracao_minutos || 30,
        agendamento.id
      )
      .then((slots) => {
        if (ativo) setSlotsDisponiveis(slots);
      })
      .catch((err) => {
        console.error('Erro ao calcular slots para remarcação:', err);
      })
      .finally(() => {
        if (ativo) setCarregandoSlots(false);
      });

    return () => {
      ativo = false;
    };
  }, [agendamento, duracaoMinutos, profissionalId, novaData]);

  const handleConfirmarRemarcacao = async () => {
    if (!slotSelecionado) {
      mostrarAviso('Selecione o novo horário disponível.');
      return;
    }

    setSalvando(true);
    try {
      await agendamentoService.remarcarAgendamento(
        agendamento.loja_id,
        agendamento.id,
        novaData,
        slotSelecionado.hora_inicio,
        profissionalId,
        motivo.trim() || undefined
      );
      onRemarcado();
    } catch (err: unknown) {
      console.error('Erro ao remarcar agendamento:', err);
      const errMsg = err instanceof Error ? err.message : 'Falha ao remarcar horário.';
      mostrarErro(errMsg);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
      <div className={`w-full max-w-md rounded-3xl border flex flex-col shadow-2xl overflow-hidden ${
        isDark ? 'bg-[#0F172A] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
      }`}>
        <div className="p-4 border-b border-slate-700/60 flex items-center justify-between shrink-0">
          <h3 className="font-bold text-sm sm:text-base flex items-center gap-2 text-emerald-400">
            <Clock className="w-5 h-5" />
            Remarcar Horário do Atendimento
          </h3>
          <button
            type="button"
            onClick={onClose}
            className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700'
                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="text-xs text-slate-400">
            Cliente: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{agendamento.cliente_nome}</strong>
            <br />
            Serviço: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{agendamento.produto?.nome || 'Serviço'}</strong>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor="busca-profissional-remarcar" className="text-xs font-bold whitespace-nowrap">
                2. Com qual profissional?
              </label>
              <div className="relative w-44 sm:w-56">
                <Search
                  className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                />
                <input
                  id="busca-profissional-remarcar"
                  type="text"
                  value={buscaProfissionalRemarcar}
                  onChange={(e) => setBuscaProfissionalRemarcar(e.target.value)}
                  placeholder="Buscar nome..."
                  className={`w-full pl-7 pr-7 py-1 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 transition ${
                    isDark
                      ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                      : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                  }`}
                />
                {buscaProfissionalRemarcar && (
                  <button
                    type="button"
                    onClick={() => setBuscaProfissionalRemarcar('')}
                    aria-label="Limpar busca de profissional"
                    className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded transition cursor-pointer ${
                      isDark
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 max-h-40 overflow-y-auto pr-0.5">
              {profissionaisFiltrados.length === 0 && buscaProfissionalRemarcar.trim() ? (
                <div
                  className={`py-4 px-3 text-center text-xs rounded-2xl border ${
                    isDark
                      ? 'border-slate-800 bg-slate-900/50 text-slate-400'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  Nenhum profissional encontrado para &ldquo;{buscaProfissionalRemarcar.trim()}&rdquo;
                </div>
              ) : (
                profissionaisFiltrados.map((p) => {
                const isSel = p.id === profissionalId;
                const iniciais = (p.nome_completo || 'PR')
                  .split(' ')
                  .filter(Boolean)
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();
                const temCurriculoAprovado = Boolean(p.mini_curriculo?.trim()) && p.curriculo_aprovado === true;

                return (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setProfissionalId(p.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setProfissionalId(p.id);
                      }
                    }}
                    className={`p-2.5 rounded-2xl border text-left transition cursor-pointer flex items-center gap-3 ${
                      isSel
                        ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                        : isDark
                        ? 'border-slate-800 bg-slate-900/70 hover:bg-slate-800'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <div className={`w-14 h-14 rounded-xl font-black text-sm flex items-center justify-center shrink-0 border overflow-hidden ${
                      isSel
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : isDark
                        ? 'bg-slate-800 border-slate-700 text-slate-200'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}>
                      {p.url_foto ? (
                        <img src={p.url_foto} alt={p.nome_completo} className="w-full h-full object-cover" />
                      ) : (
                        iniciais
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold truncate">{p.nome_completo}</span>
                        {temCurriculoAprovado && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setProfissionalCurriculo(p);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer"
                          >
                            <Info className="w-3 h-3" />
                            <span>Ver currículo</span>
                          </button>
                        )}
                      </div>
                      {p.especialidade_cargo && (
                        <span className="text-[11px] text-slate-400 truncate block">{p.especialidade_cargo}</span>
                      )}
                    </div>
                    {isSel && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                  </div>
                );
              })
              )}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold block mb-1">Nova Data:</label>
            <input
              type="date"
              value={novaData}
              onChange={(e) => setNovaData(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 cursor-pointer ${
                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div>
            <label className="text-xs font-bold block mb-1.5">Novo Horário Disponível:</label>
            {carregandoSlots ? (
              <div className="py-6 text-center text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1 text-emerald-500" />
                Buscando horários disponíveis...
              </div>
            ) : slotsDisponiveis.length === 0 ? (
              <div className="py-4 text-center text-xs text-amber-500">
                Nenhum horário livre para esta data.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto p-1">
                {slotsDisponiveis.map((slot) => {
                  const isSel = slotSelecionado?.hora_inicio === slot.hora_inicio;
                  return (
                    <button
                      key={slot.hora_inicio}
                      type="button"
                      disabled={!slot.disponivel}
                      onClick={() => setSlotSelecionado(slot)}
                      className={`p-2 rounded-xl border text-xs font-bold transition flex flex-col items-center justify-center cursor-pointer ${
                        !slot.disponivel
                          ? 'opacity-30 cursor-not-allowed bg-slate-900/40 border-slate-800 text-slate-500 line-through'
                          : isSel
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : isDark
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
                      }`}
                    >
                      <span>{slot.hora_inicio}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-bold block mb-1">Motivo da Remarcação (opcional):</label>
            <input
              type="text"
              placeholder="Ex: Pedido pelo cliente por WhatsApp"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-emerald-500 ${
                isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
              }`}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-700/60">
            <button
              type="button"
              onClick={onClose}
              className="hubi-btn-neutral px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={salvando || !slotSelecionado}
              onClick={handleConfirmarRemarcacao}
              className="hubi-btn-cta px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40"
            >
              {salvando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>Salvar Novo Horário</span>
            </button>
          </div>
        </div>
      </div>

      <ModalMiniCurriculoProfissional
        isOpen={Boolean(profissionalCurriculo)}
        onClose={() => setProfissionalCurriculo(null)}
        profissional={profissionalCurriculo}
        onSelecionar={(prof) => setProfissionalId(prof.id)}
      />
    </div>
  );
};

// =============================================================================
// SUBCOMPONENTE MODAL: ENDEREÇO & MAPA (ATENDIMENTO EM DOMICÍLIO)
// =============================================================================

interface ModalEnderecoDomicilioAgendaProps {
  isOpen: boolean;
  agendamento: AgendamentoServico;
  lojaId: string;
  onClose: () => void;
}

const formatarEnderecoClienteAgendamento = (dados: Partial<Cliente> | null | undefined): string => {
  if (!dados) return '';
  if (dados.endereco_principal?.trim()) return dados.endereco_principal.trim();
  const partes: string[] = [];
  const logradouroNumero = [dados.endereco_logradouro, dados.endereco_numero]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(', ');
  if (logradouroNumero) partes.push(logradouroNumero);
  if (dados.endereco_complemento?.trim()) partes.push(dados.endereco_complemento.trim());
  if (dados.endereco_bairro?.trim()) partes.push(dados.endereco_bairro.trim());
  const cidadeUf = [dados.endereco_cidade, dados.endereco_estado]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join('/');
  if (cidadeUf) partes.push(cidadeUf);
  if (dados.endereco_cep?.trim()) partes.push(`CEP ${dados.endereco_cep.trim()}`);
  return partes.join(' - ');
};

const ModalEnderecoDomicilioAgenda: React.FC<ModalEnderecoDomicilioAgendaProps> = ({
  isOpen,
  agendamento,
  lojaId,
  onClose
}) => {
  const { isDark } = useTheme();
  const [enderecoCarregado, setEnderecoCarregado] = useState<string>('');
  const [carregandoEndereco, setCarregandoEndereco] = useState<boolean>(false);
  const [copiado, setCopiado] = useState<boolean>(false);

  useRegisterOverlay(isOpen, onClose, 'modal-endereco-domicilio-agenda');

  useEffect(() => {
    if (!isOpen) return;
    setCopiado(false);
    const snapshot = (agendamento.endereco_prestacao_snapshot || '').trim();
    const doCliente = formatarEnderecoClienteAgendamento(agendamento.cliente);
    const inicial = snapshot || doCliente;
    setEnderecoCarregado(inicial);

    if (inicial || !agendamento.cliente_id) {
      setCarregandoEndereco(false);
      return;
    }

    let ativo = true;
    setCarregandoEndereco(true);
    void (async () => {
      try {
        const [{ data: cliData }, { data: endData }] = await Promise.all([
          supabase
            .from('clientes')
            .select('endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, endereco_principal')
            .eq('loja_id', lojaId)
            .eq('id', agendamento.cliente_id as string)
            .maybeSingle(),
          supabase
            .from('cliente_enderecos')
            .select('logradouro, numero, complemento, bairro, cidade, uf, cep, is_principal')
            .eq('cliente_id', agendamento.cliente_id as string)
            .order('is_principal', { ascending: false })
            .limit(1)
            .maybeSingle()
        ]);

        if (!ativo) return;
        const formattedCli = formatarEnderecoClienteAgendamento(cliData as Partial<Cliente> | null);
        if (formattedCli) {
          setEnderecoCarregado(formattedCli);
        } else if (endData?.logradouro) {
          const formattedEnd = formatarEnderecoClienteAgendamento({
            endereco_logradouro: endData.logradouro,
            endereco_numero: endData.numero,
            endereco_complemento: endData.complemento,
            endereco_bairro: endData.bairro,
            endereco_cidade: endData.cidade,
            endereco_estado: endData.uf,
            endereco_cep: endData.cep
          });
          setEnderecoCarregado(formattedEnd);
        }
      } finally {
        if (ativo) setCarregandoEndereco(false);
      }
    })();

    return () => {
      ativo = false;
    };
  }, [isOpen, agendamento, lojaId]);

  const enderecoCompleto = enderecoCarregado.trim();
  const urlMaps = enderecoCompleto
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(enderecoCompleto)}`
    : null;

  const handleCopiarEndereco = async () => {
    if (!enderecoCompleto) return;
    try {
      await navigator.clipboard.writeText(enderecoCompleto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl p-5 border shadow-2xl space-y-4 ${
          isDark
            ? 'bg-[#0F172A] border-slate-700 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div
          className={`flex items-center justify-between pb-3 border-b ${
            isDark ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                isDark ? 'bg-amber-500/15 text-amber-400' : 'bg-amber-50 text-amber-600'
              }`}
            >
              <Home className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-sm truncate">Local do Atendimento — Em Domicílio</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div
            className={`rounded-xl p-3 border space-y-1 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold text-sm">
              <User className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">{agendamento.cliente_nome || 'Cliente'}</span>
            </div>
            <div className={`flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              <Scissors className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{agendamento.produto?.nome || 'Serviço'}</span>
            </div>
          </div>

          <div
            className={`rounded-xl p-3.5 border space-y-1.5 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Endereço Completo</span>
            </div>
            {carregandoEndereco ? (
              <div className="flex items-center gap-2 py-1 text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Carregando endereço...</span>
              </div>
            ) : (
              <p className={`text-xs leading-relaxed font-medium break-words ${
                enderecoCompleto
                  ? isDark ? 'text-slate-200' : 'text-slate-800'
                  : 'text-slate-400 italic'
              }`}>
                {enderecoCompleto || 'Endereço não informado neste agendamento.'}
              </p>
            )}
          </div>
        </div>

        <div
          className={`flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t ${
            isDark ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <button
            type="button"
            disabled={!enderecoCompleto}
            onClick={() => void handleCopiarEndereco()}
            className={`px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isDark
                ? 'border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-200'
                : 'border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            {copiado ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span>Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar Endereço</span>
              </>
            )}
          </button>

          {urlMaps ? (
            <a
              href={urlMaps}
              target="_blank"
              rel="noreferrer"
              className="hubi-btn-cta px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Abrir no Google Maps</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="px-4 py-2 rounded-xl bg-emerald-600/40 text-white/70 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>Abrir no Google Maps</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
