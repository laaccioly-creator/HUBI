// =============================================================================
// SERVIÇO: agendamentoService.ts
// Motor Central de Agendamento de Serviços Omnichannel do HUBI
// =============================================================================

import { supabase } from '../lib/supabase';
import { getPublicAppUrl } from '../utils/appUrl';
import { SELECT_PROFISSIONAL_PUBLICO } from '../lib/publicSelects';
import { whatsappWalletService } from './whatsappWalletService';
import { configuracoesPlataformaService } from './configuracoesPlataformaService';
import { logger } from './loggerService';
import { EstoquePedidoService } from './estoquePedidoService';
import type {
  AgendamentoServico,
  ProfissionalHorario,
  ServicoProfissional,
  SlotHorarioDisponivel,
  HorarioOcupado,
  StatusAgendamento,
  StatusAlocacaoEquipe,
  DiaSemana,
  ModalidadeLocalPrestacao,
  AgendamentoPublicoDetalhes,
  ParametrosProcessarAcaoAgendamento,
  ResultadoAcaoAgendamento,
  ItemAgendamentoInfo,
  MotivoBloqueioAgenda,
  ProfissionalBloqueioAgenda,
  AgendamentoAfetadoBloqueio,
  TipoAcaoRemanejamento,
  ItemAcaoRemanejamento,
  ResultadoItemRemanejamento,
  ResultadoRemanejamentoEmLote,
  ServicoEtapaEquipe,
  ServicoEtapaEquipeInput,
  AgendamentoAlocacaoEquipe,
  AlocacaoEtapaSugerida,
  AlocacaoPublicaEtapa,
  SlotDisponibilidadeEquipe,
  ConflitoProfissionalEtapa
} from '../types/agendamento';
import type { UsuarioLoja, Loja, Produto } from '../types';

export interface AgendamentoVigenteFiltroInput
  extends Partial<
    Pick<
      AgendamentoServico,
      | 'id'
      | 'produto_id'
      | 'item_pedido_id'
      | 'status_agendamento'
      | 'remarcado_em'
      | 'atualizado_em'
      | 'criado_em'
      | 'data_agendamento'
      | 'hora_inicio'
      | 'data_hora_inicio'
    >
  > {
  produto?: { nome?: string | null } | null;
  produto_nome?: string | null;
}

export interface ItemPedidoFiltroAgendamentoInput {
  produto_id?: string | null;
  quantidade?: number | null;
}

const parseTimestampAgendamentoMs = (iso?: string | null): number => {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * Filtra agendamentos vigentes (excluindo cancelado/nao_compareceu),
 * ordena do mais recente para o mais antigo (remarcado_em -> atualizado_em -> criado_em)
 * e limita por produto_id à quantidade contratada em itens_pedido.
 */
export function filtrarAgendamentosVigentesDoPedido<T extends AgendamentoVigenteFiltroInput>(
  agendamentos?: T[] | null,
  itensPedido?: ItemPedidoFiltroAgendamentoInput[] | null
): T[] {
  if (!Array.isArray(agendamentos) || agendamentos.length === 0) return [];

  // Passo A: apenas agendamentos vigentes
  const ativos = agendamentos.filter((ag) => {
    const status = (ag.status_agendamento || '').toLowerCase();
    return status !== 'cancelado' && status !== 'nao_compareceu';
  });

  if (ativos.length === 0) return [];

  // Passo B: ordenar do mais recente para o mais antigo
  const ordenados = [...ativos].sort((a, b) => {
    const refB =
      parseTimestampAgendamentoMs(b.remarcado_em) ||
      parseTimestampAgendamentoMs(b.atualizado_em) ||
      parseTimestampAgendamentoMs(b.criado_em);
    const refA =
      parseTimestampAgendamentoMs(a.remarcado_em) ||
      parseTimestampAgendamentoMs(a.atualizado_em) ||
      parseTimestampAgendamentoMs(a.criado_em);
    if (refB !== refA) return refB - refA;

    const remDiff = parseTimestampAgendamentoMs(b.remarcado_em) - parseTimestampAgendamentoMs(a.remarcado_em);
    if (remDiff !== 0) return remDiff;

    const atuDiff = parseTimestampAgendamentoMs(b.atualizado_em) - parseTimestampAgendamentoMs(a.atualizado_em);
    if (atuDiff !== 0) return atuDiff;

    const criDiff = parseTimestampAgendamentoMs(b.criado_em) - parseTimestampAgendamentoMs(a.criado_em);
    if (criDiff !== 0) return criDiff;

    const chaveHorarioB = `${b.data_agendamento || ''}T${(b.hora_inicio || '').slice(0, 5)}`;
    const chaveHorarioA = `${a.data_agendamento || ''}T${(a.hora_inicio || '').slice(0, 5)}`;
    return chaveHorarioB.localeCompare(chaveHorarioA);
  });

  // Passo C: trava pela quantidade contratada por produto_id nos itens do pedido
  const limitePorProduto = new Map<string, number>();
  const possuiItensPedido = Array.isArray(itensPedido) && itensPedido.length > 0;
  if (possuiItensPedido) {
    for (const item of itensPedido) {
      const prodId = item.produto_id ? String(item.produto_id) : '';
      if (!prodId) continue;
      const qtdRaw = Number(item.quantidade ?? 1);
      const qtdValida = Number.isFinite(qtdRaw) && qtdRaw > 0 ? Math.floor(qtdRaw) : 1;
      limitePorProduto.set(prodId, (limitePorProduto.get(prodId) || 0) + qtdValida);
    }
  }

  const contagemPorChave = new Map<string, number>();
  const vigentes: T[] = [];

  for (const ag of ordenados) {
    const prodId = ag.produto_id ? String(ag.produto_id) : '';
    const chaveGrupo = prodId
      ? `prod:${prodId}`
      : ag.item_pedido_id
      ? `item:${ag.item_pedido_id}`
      : `id:${ag.id || ''}`;

    const limiteMaximo =
      prodId && possuiItensPedido
        ? Math.max(1, limitePorProduto.get(prodId) ?? 1)
        : 1;

    const jaSelecionados = contagemPorChave.get(chaveGrupo) || 0;
    if (jaSelecionados >= limiteMaximo) {
      continue;
    }

    contagemPorChave.set(chaveGrupo, jaSelecionados + 1);
    vigentes.push(ag);
  }

  return vigentes;
}

/**
 * Converte string 'HH:MM' ou 'HH:MM:SS' para minutos a partir da meia-noite
 */
export function timeStringToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const [h = 0, m = 0] = timeStr.trim().slice(0, 5).split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/**
 * Converte minutos a partir da meia-noite para formato 'HH:MM'
 */
export function minutesToTimeString(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hStr = h < 10 ? `0${h}` : `${h}`;
  const mStr = m < 10 ? `0${m}` : `${m}`;
  return `${hStr}:${mStr}`;
}

/**
 * Formata data 'YYYY-MM-DD' para 'DD/MM/YYYY'
 */
export function formatarDataPtBr(dataStr: string): string {
  if (!dataStr) return '';
  const partes = dataStr.split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  return dataStr;
}

/**
 * Resolve a URL base pública do sistema para links compartilhados em WhatsApp
 * a partir do parâmetro global `configuracoes_plataforma.url_publica_sistema`.
 */
export function obterUrlBasePublica(): string {
  return getPublicAppUrl();
}

const agendamentosComprovanteDisparadoIds = new Set<string>();
const agendamentosComprovanteEmAndamentoIds = new Set<string>();

export function normalizarTelefoneWhatsappBrasilValido(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return '';
}

function telefonesWhatsappBrasilEquivalentes(foneA: string, foneB: string): boolean {
  if (!foneA || !foneB) return false;
  if (foneA === foneB) return true;
  if (foneA.startsWith('55') && foneB.startsWith('55') && foneA.slice(2, 4) === foneB.slice(2, 4)) {
    const restA = foneA.slice(4);
    const restB = foneB.slice(4);
    if (restA.length === 9 && restB.length === 8 && restA.startsWith('9') && restA.slice(1) === restB) {
      return true;
    }
    if (restB.length === 9 && restA.length === 8 && restB.startsWith('9') && restB.slice(1) === restA) {
      return true;
    }
  }
  return false;
}

export interface DetalheConflitoHorarioCliente {
  origem: 'carrinho' | 'banco';
  servicoNome: string;
  profissionalId?: string | null;
  profissionalNome: string;
  dataAgendamento: string;
  horaInicio: string;
  horaFim: string;
  mesmoProduto: boolean;
  mesmoProfissional: boolean;
}

export interface ResultadoValidacaoConflitoCliente {
  conflito: boolean;
  tipo?: 'horario_sobreposto' | 'servico_duplicado_dia';
  permiteConfirmacaoSimultanea?: boolean;
  detalhe?: DetalheConflitoHorarioCliente;
  mensagem?: string;
}

export interface ItemLoteConflitoClienteInput {
  produtoId: string;
  produtoNome?: string | null;
  profissionalId?: string | null;
  profissionalNome?: string | null;
  modoAtendimento?: 'individual' | 'equipe' | null;
  dataAgendamento: string;
  horaInicio: string;
  horaFim: string;
}

export function validarConflitosAgendaLoteLocal(
  itens: ItemLoteConflitoClienteInput[]
): ResultadoValidacaoConflitoCliente {
  let primeiroSimultaneo: ResultadoValidacaoConflitoCliente | null = null;

  for (let i = 0; i < itens.length; i++) {
    const a = itens[i];
    if (!a?.dataAgendamento || !a?.horaInicio || !a?.horaFim) continue;
    const aIni = timeStringToMinutes(a.horaInicio.slice(0, 5));
    const aFim = timeStringToMinutes(a.horaFim.slice(0, 5));

    for (let j = 0; j < i; j++) {
      const b = itens[j];
      if (!b?.dataAgendamento || b.dataAgendamento !== a.dataAgendamento) continue;
      const bIni = timeStringToMinutes(b.horaInicio.slice(0, 5));
      const bFim = timeStringToMinutes(b.horaFim.slice(0, 5));
      const servicoExistente = b.produtoNome || 'um serviço';
      const profExistente = b.profissionalNome || 'um profissional';
      const dataFmt = formatarDataPtBr(b.dataAgendamento);
      const bIniFmt = b.horaInicio.slice(0, 5);
      const bFimFmt = b.horaFim.slice(0, 5);

      if (aIni < bFim && aFim > bIni) {
        const mesmoProduto = Boolean(a.produtoId && b.produtoId && a.produtoId === b.produtoId);
        const mesmoProfissional = Boolean(a.profissionalId && b.profissionalId && a.profissionalId === b.profissionalId);
        const permiteConfirmacaoSimultanea = !mesmoProduto && !mesmoProfissional;
        const resultado: ResultadoValidacaoConflitoCliente = {
          conflito: true,
          tipo: 'horario_sobreposto',
          permiteConfirmacaoSimultanea,
          detalhe: {
            origem: 'carrinho',
            servicoNome: servicoExistente,
            profissionalId: b.profissionalId || null,
            profissionalNome: profExistente,
            dataAgendamento: b.dataAgendamento,
            horaInicio: bIniFmt,
            horaFim: bFimFmt,
            mesmoProduto,
            mesmoProfissional,
          },
          mensagem: mesmoProfissional
            ? `O profissional ${profExistente} já está alocado para ${servicoExistente} no dia ${dataFmt} das ${bIniFmt} às ${bFimFmt}. Escolha outro horário ou outro profissional.`
            : mesmoProduto
              ? `Você já possui ${servicoExistente} agendado com ${profExistente} no dia ${dataFmt} das ${bIniFmt} às ${bFimFmt}. Escolha outro horário.`
              : `Você já possui ${servicoExistente} agendado com ${profExistente} no dia ${dataFmt} das ${bIniFmt} às ${bFimFmt}. Escolha outro horário.`,
        };

        if (!permiteConfirmacaoSimultanea) {
          return resultado;
        }
        if (!primeiroSimultaneo) {
          primeiroSimultaneo = resultado;
        }
        continue;
      }

      if (a.produtoId && b.produtoId && a.produtoId === b.produtoId) {
        return {
          conflito: true,
          tipo: 'servico_duplicado_dia',
          permiteConfirmacaoSimultanea: false,
          mensagem: `Você já tem ${servicoExistente} agendado com ${profExistente} no dia ${dataFmt} às ${bIniFmt}.`
        };
      }
    }
  }
  return primeiroSimultaneo || { conflito: false };
}

export interface ProximaDisponibilidadeServico {
  temProfissionais: boolean;
  disponivelHoje: boolean;
  dataYmd?: string;
  dataFormatada?: string;
  diaSemanaLabel?: string;
  primeiroHorario?: string;
  horariosExemplo: string[];
}

export interface RegraExpedienteDiaEquipe {
  ativo: boolean;
  hora_inicio: string;
  hora_fim: string;
  tem_intervalo: boolean;
  intervalo_inicio?: string | null;
  intervalo_fim?: string | null;
}

export interface FaixaMinutosBloqueio {
  inicio: number;
  fim: number;
}

export const FUSO_HORARIO_AGENDA_PADRAO = 'America/Fortaleza';
export const OFFSET_AGENDA_PADRAO = '-03:00';

export type MotivoIndisponibilidadeSlot =
  | 'ocupado'
  | 'bloqueio_agenda'
  | 'passado'
  | 'antecedencia_minima'
  | 'fora_expediente'
  | 'erro_consulta';

export interface ResultadoValidacaoSlotHorario {
  disponivel: boolean;
  motivo?: MotivoIndisponibilidadeSlot;
  mensagem?: string;
  horariosAlternativos: string[];
}

export function obterAntecedenciaMinimaAgendamentoHoras(loja?: Partial<Loja> | null): number {
  const cfgAgenda = (loja?.configuracoes_extras as Record<string, any> | null | undefined)?.agenda;
  const raw = cfgAgenda?.antecedencia_minima_horas;
  const val = Number(raw);
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export function obterOffsetLocalIso(): string {
  const offsetMin = -new Date().getTimezoneOffset();
  const sinal = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sinal}${hh}:${mm}`;
}

export function converterDataHoraParaMsNoFuso(dataStr: string, horaHhmm: string): number {
  const horaLimpa = (horaHhmm || '00:00').trim().slice(0, 5);
  return new Date(`${dataStr}T${horaLimpa}:00${OFFSET_AGENDA_PADRAO}`).getTime();
}

export function normalizarHoraComSegundos(hora: string): string {
  const limpa = (hora || '00:00').trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(limpa)) return limpa;
  if (/^\d{2}:\d{2}$/.test(limpa)) return `${limpa}:00`;
  return `${limpa.slice(0, 5).padEnd(5, '0')}:00`;
}

export function somarDiasYmd(dataYmd: string, deltaDias: number): string {
  const partes = (dataYmd || '').split('-').map(Number);
  if (partes.length !== 3 || !partes[0] || !partes[1] || !partes[2]) return dataYmd;
  const dt = new Date(partes[0], partes[1] - 1, partes[2] + deltaDias);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function obterDataHojeBrasilYmd(dataRef: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSO_HORARIO_AGENDA_PADRAO,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(dataRef);
  } catch {
    return `${dataRef.getFullYear()}-${String(dataRef.getMonth() + 1).padStart(2, '0')}-${String(dataRef.getDate()).padStart(2, '0')}`;
  }
}

export const STATUS_AGENDAMENTO_EM_ABERTO_ATRASO: readonly string[] = [
  'agendado',
  'confirmado',
  'em_atendimento',
  'pendente',
  'aguardando_alocacao_gerencia'
];

const obterHoraAtualBrasilHm = (agora: Date = new Date()): string => {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(agora);
  } catch {
    return `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  }
};

/**
 * Deriva em runtime se um agendamento em aberto ('agendado', 'confirmado', 'em_atendimento', 'pendente')
 * já ultrapassou a data/horário previsto de atendimento e requer atenção da recepção.
 */
export function isAgendamentoAtrasado(
  agendamento: Pick<AgendamentoServico, 'status_agendamento' | 'data_agendamento'> & {
    data_hora_fim?: string | null;
    hora_inicio?: string | null;
    hora_fim?: string | null;
  },
  agora: Date = new Date()
): boolean {
  const statusStr = String(agendamento.status_agendamento || '');
  if (!STATUS_AGENDAMENTO_EM_ABERTO_ATRASO.includes(statusStr)) {
    return false;
  }

  const hojeDataStr = obterDataHojeBrasilYmd(agora);
  if (agendamento.data_agendamento && agendamento.data_agendamento < hojeDataStr) {
    return true;
  }

  if (agendamento.data_hora_fim) {
    const fimMs = Date.parse(agendamento.data_hora_fim);
    if (!Number.isNaN(fimMs) && fimMs < agora.getTime()) {
      return true;
    }
  } else if (agendamento.data_agendamento === hojeDataStr) {
    const horaRef = String(agendamento.hora_fim || agendamento.hora_inicio || '').slice(0, 5);
    if (horaRef.length === 5 && horaRef < obterHoraAtualBrasilHm(agora)) {
      return true;
    }
  }

  return false;
}

/**
 * Peso determinístico de prioridade operacional para ordenação da Agenda de Serviços (1 a 7):
 * 1: Atrasados / Não realizados
 * 2: Pendente / Aguardando confirmação (inclui combos escalados aguardando equipe)
 * 3: Pré-agendado
 * 4: Confirmado (no prazo)
 * 5: Em atendimento (no prazo)
 * 6: Concluídos
 * 7: Cancelados / Não compareceu
 */
export function obterPesoPrioridadeAgendamento(
  agendamento: Pick<AgendamentoServico, 'status_agendamento' | 'data_agendamento'> & {
    data_hora_fim?: string | null;
    hora_inicio?: string | null;
    hora_fim?: string | null;
    requer_acao_gerencia?: boolean | null;
  },
  agora: Date = new Date()
): number {
  if (isAgendamentoAtrasado(agendamento, agora)) {
    return 1;
  }

  const statusStr = String(agendamento.status_agendamento || '');
  if (
    agendamento.requer_acao_gerencia ||
    statusStr === 'pendente' ||
    statusStr === 'aguardando_alocacao_gerencia' ||
    statusStr === 'agendado'
  ) {
    return 2;
  }

  if (statusStr === 'pre_agendado') {
    return 3;
  }

  if (statusStr === 'confirmado') {
    return 4;
  }

  if (statusStr === 'em_atendimento') {
    return 5;
  }

  if (statusStr === 'concluido') {
    return 6;
  }

  return 7;
}

/**
 * Ordenação operacional da Agenda: aplica primeiro o peso determinístico de prioridade (1 a 7)
 * e desempata cronologicamente de forma crescente (`data_agendamento ASC`, `hora_inicio ASC`).
 */
export function compararAgendamentosPorPrioridadeCronologica(
  a: Pick<AgendamentoServico, 'status_agendamento' | 'data_agendamento' | 'hora_inicio'> & {
    data_hora_fim?: string | null;
    hora_fim?: string | null;
    requer_acao_gerencia?: boolean | null;
  },
  b: Pick<AgendamentoServico, 'status_agendamento' | 'data_agendamento' | 'hora_inicio'> & {
    data_hora_fim?: string | null;
    hora_fim?: string | null;
    requer_acao_gerencia?: boolean | null;
  },
  agora: Date = new Date()
): number {
  const pesoA = obterPesoPrioridadeAgendamento(a, agora);
  const pesoB = obterPesoPrioridadeAgendamento(b, agora);
  if (pesoA !== pesoB) {
    return pesoA - pesoB;
  }

  const cmpData = (a.data_agendamento || '').localeCompare(b.data_agendamento || '');
  if (cmpData !== 0) return cmpData;
  return (a.hora_inicio || '').localeCompare(b.hora_inicio || '');
}

export type ModoPeriodoAgenda =
  | 'hoje_para_frente'
  | 'hoje'
  | 'esta_semana'
  | 'semana_passada'
  | 'este_mes'
  | 'mes_passado'
  | 'personalizado';

export interface IntervaloPeriodoAgendaResolvido {
  modo: ModoPeriodoAgenda;
  dataInicio?: string;
  dataFim?: string;
  rotulo: string;
}

const formatarDataCurtaDiaMes = (dataYmd: string): string => {
  const partes = (dataYmd || '').split('-');
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}`;
  }
  return dataYmd;
};

const formatarYmdLocal = (ano: number, mes1a12: number, dia: number): string =>
  `${ano}-${String(mes1a12).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;

/**
 * Resolve o intervalo de datas (YYYY-MM-DD) e o rótulo legível para os presets de período da Agenda.
 */
export function resolverIntervaloPeriodoAgenda(
  modo: ModoPeriodoAgenda,
  opcoes?: {
    dataInicioPersonalizada?: string;
    dataFimPersonalizada?: string;
    referencia?: Date;
  }
): IntervaloPeriodoAgendaResolvido {
  const hoje = obterDataHojeBrasilYmd(opcoes?.referencia);
  const [anoStr, mesStr, diaStr] = hoje.split('-');
  const ano = Number(anoStr) || new Date().getFullYear();
  const mes = Number(mesStr) || new Date().getMonth() + 1;
  const dia = Number(diaStr) || new Date().getDate();

  switch (modo) {
    case 'hoje_para_frente':
      return {
        modo,
        dataInicio: hoje,
        dataFim: undefined,
        rotulo: 'Hoje para frente'
      };
    case 'hoje':
      return {
        modo,
        dataInicio: hoje,
        dataFim: hoje,
        rotulo: 'Hoje'
      };
    case 'esta_semana': {
      const diaSemana = new Date(ano, mes - 1, dia).getDay();
      const dataInicio = somarDiasYmd(hoje, -diaSemana);
      const dataFim = somarDiasYmd(dataInicio, 6);
      return {
        modo,
        dataInicio,
        dataFim,
        rotulo: `Esta semana (${formatarDataCurtaDiaMes(dataInicio)} - ${formatarDataCurtaDiaMes(dataFim)})`
      };
    }
    case 'semana_passada': {
      const diaSemana = new Date(ano, mes - 1, dia).getDay();
      const inicioSemanaAtual = somarDiasYmd(hoje, -diaSemana);
      const dataInicio = somarDiasYmd(inicioSemanaAtual, -7);
      const dataFim = somarDiasYmd(inicioSemanaAtual, -1);
      return {
        modo,
        dataInicio,
        dataFim,
        rotulo: `Semana passada (${formatarDataCurtaDiaMes(dataInicio)} - ${formatarDataCurtaDiaMes(dataFim)})`
      };
    }
    case 'este_mes': {
      const ultimoDia = new Date(ano, mes, 0).getDate();
      const dataInicio = formatarYmdLocal(ano, mes, 1);
      const dataFim = formatarYmdLocal(ano, mes, ultimoDia);
      return {
        modo,
        dataInicio,
        dataFim,
        rotulo: `Este mês (${formatarDataCurtaDiaMes(dataInicio)} - ${formatarDataCurtaDiaMes(dataFim)})`
      };
    }
    case 'mes_passado': {
      const dtMesPassado = new Date(ano, mes - 2, 1);
      const anoAnt = dtMesPassado.getFullYear();
      const mesAnt = dtMesPassado.getMonth() + 1;
      const ultimoDiaAnt = new Date(anoAnt, mesAnt, 0).getDate();
      const dataInicio = formatarYmdLocal(anoAnt, mesAnt, 1);
      const dataFim = formatarYmdLocal(anoAnt, mesAnt, ultimoDiaAnt);
      return {
        modo,
        dataInicio,
        dataFim,
        rotulo: `Mês passado (${formatarDataCurtaDiaMes(dataInicio)} - ${formatarDataCurtaDiaMes(dataFim)})`
      };
    }
    case 'personalizado': {
      const iniBruto = (opcoes?.dataInicioPersonalizada || hoje).trim();
      const fimBruto = (opcoes?.dataFimPersonalizada || iniBruto).trim();
      const dataInicio = iniBruto <= fimBruto ? iniBruto : fimBruto;
      const dataFim = iniBruto <= fimBruto ? fimBruto : iniBruto;
      return {
        modo,
        dataInicio,
        dataFim,
        rotulo:
          dataInicio === dataFim
            ? formatarDataPtBr(dataInicio)
            : `${formatarDataPtBr(dataInicio)} - ${formatarDataPtBr(dataFim)}`
      };
    }
  }
}

export function extrairDataExecucaoDeAlocacao(
  dataHoraInicio?: string | null,
  dataFallback?: string | null
): string {
  if (dataHoraInicio) {
    const dt = new Date(dataHoraInicio);
    if (!Number.isNaN(dt.getTime())) {
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(dataHoraInicio)) {
      return dataHoraInicio.slice(0, 10);
    }
  }
  return dataFallback || '';
}

/**
 * Motor puro de alocação automática de equipe para um horário candidato T (em minutos desde 00:00).
 * Evita alocar o mesmo profissional em duas etapas sobrepostas, respeita expediente/intervalo/bloqueios/ocupados
 * e equilibra a carga diária da equipe.
 */
export function alocarEquipeParaHorarioCandidato(params: {
  inicioBaseMinutos: number;
  dataStr?: string;
  etapas: Array<{
    id: string;
    ordem: number;
    nome_etapa: string;
    offset_minutos: number;
    duracao_minutos: number;
    dias_antecedencia?: number;
    data_execucao?: string;
    candidatos: UsuarioLoja[];
  }>;
  expedientePorProfissional: Map<string, RegraExpedienteDiaEquipe | null>;
  diaInteiroBloqueadoPorProfissional: Set<string>;
  bloqueiosParciaisPorProfissional: Map<string, FaixaMinutosBloqueio[]>;
  ocupadosPorProfissional: Map<string, FaixaMinutosBloqueio[]>;
  contagemAtendimentosDia?: Map<string, number>;
  duracaoFallbackMinutos?: number;
}): SlotDisponibilidadeEquipe {
  const {
    inicioBaseMinutos,
    dataStr,
    etapas,
    expedientePorProfissional,
    diaInteiroBloqueadoPorProfissional,
    bloqueiosParciaisPorProfissional,
    ocupadosPorProfissional,
    contagemAtendimentosDia,
    duracaoFallbackMinutos = 60
  } = params;

  const duracaoTotal =
    etapas.length > 0
      ? Math.max(
          ...etapas.map(
            (e) => Math.max(0, Number(e.offset_minutos) || 0) + Math.max(5, Number(e.duracao_minutos) || 30)
          )
        )
      : duracaoFallbackMinutos;

  const clampClockMin = (m: number): number => Math.max(0, Math.min(23 * 60 + 59, Math.round(m)));
  const fimBaseMinutos = clampClockMin(inicioBaseMinutos + duracaoTotal);

  const profissionalTrabalhaNaJanela = (profId: string, janIni: number, janFim: number): boolean => {
    const exp = expedientePorProfissional.get(profId);
    if (!exp || !exp.ativo) return false;
    const expIni = timeStringToMinutes(exp.hora_inicio);
    const expFim = timeStringToMinutes(exp.hora_fim);
    if (janIni < expIni || janFim > expFim) return false;
    if (exp.tem_intervalo && exp.intervalo_inicio && exp.intervalo_fim) {
      const intIni = timeStringToMinutes(exp.intervalo_inicio);
      const intFim = timeStringToMinutes(exp.intervalo_fim);
      if (janIni < intFim && janFim > intIni) return false;
    }
    return true;
  };

  const profissionalLivreNaJanela = (
    profId: string,
    janIni: number,
    janFim: number,
    reservasNoSlot: Map<string, FaixaMinutosBloqueio[]>
  ): boolean => {
    if (!profissionalTrabalhaNaJanela(profId, janIni, janFim)) return false;
    if (diaInteiroBloqueadoPorProfissional.has(profId)) return false;

    const parciais = bloqueiosParciaisPorProfissional.get(profId) || [];
    if (parciais.some((b) => janIni < b.fim && janFim > b.inicio)) return false;

    const ocupados = ocupadosPorProfissional.get(profId) || [];
    if (ocupados.some((o) => janIni < o.fim && janFim > o.inicio)) return false;

    const jaAlocadoNesteSlot = reservasNoSlot.get(profId) || [];
    if (jaAlocadoNesteSlot.some((r) => janIni < r.fim && janFim > r.inicio)) return false;

    return true;
  };

  // Ordena etapas mais restritas primeiro (menor número de candidatos) para maximizar chance de encaixe completo
  const etapasOrdenadasParaAlocacao = [...etapas].sort((a, b) => {
    const diffCand = a.candidatos.length - b.candidatos.length;
    if (diffCand !== 0) return diffCand;
    const diffOff = a.offset_minutos - b.offset_minutos;
    if (diffOff !== 0) return diffOff;
    return a.ordem - b.ordem;
  });

  const reservasNoSlot = new Map<string, FaixaMinutosBloqueio[]>();
  const alocacoesMap = new Map<string, AlocacaoEtapaSugerida>();
  const etapasDescobertas: string[] = [];
  let todasDentroExpediente = true;

  for (const etapa of etapasOrdenadasParaAlocacao) {
    const etIni = inicioBaseMinutos + Math.max(0, Number(etapa.offset_minutos) || 0);
    const etDur = Math.max(5, Number(etapa.duracao_minutos) || 30);
    const etFim = etIni + etDur;

    const algumCandidatoNoExpediente = etapa.candidatos.some((c) =>
      profissionalTrabalhaNaJanela(c.id, etIni, etFim)
    );
    if (!algumCandidatoNoExpediente) {
      todasDentroExpediente = false;
    }

    const livres = etapa.candidatos
      .filter((c) => profissionalLivreNaJanela(c.id, etIni, etFim, reservasNoSlot))
      .sort((a, b) => {
        const cargaA = (contagemAtendimentosDia?.get(a.id) || 0) + (reservasNoSlot.get(a.id)?.length || 0);
        const cargaB = (contagemAtendimentosDia?.get(b.id) || 0) + (reservasNoSlot.get(b.id)?.length || 0);
        if (cargaA !== cargaB) return cargaA - cargaB;
        return (a.nome_completo || a.nome || '').localeCompare(b.nome_completo || b.nome || '', 'pt-BR');
      });

    const escolhido = livres[0] || null;

    if (escolhido) {
      const lista = reservasNoSlot.get(escolhido.id) || [];
      lista.push({ inicio: etIni, fim: etFim });
      reservasNoSlot.set(escolhido.id, lista);

      alocacoesMap.set(etapa.id, {
        etapa_id: etapa.id,
        nome_etapa: etapa.nome_etapa,
        ordem: etapa.ordem,
        offset_minutos: etapa.offset_minutos,
        duracao_minutos: etDur,
        hora_inicio: minutesToTimeString(clampClockMin(etIni)),
        hora_fim: minutesToTimeString(clampClockMin(etFim)),
        data_execucao: etapa.data_execucao || dataStr,
        dias_antecedencia: Number(etapa.dias_antecedencia || 0),
        profissional_id: escolhido.id,
        profissional_nome: escolhido.nome_completo || escolhido.nome || 'Profissional',
        status_alocacao: 'alocado'
      });
    } else {
      etapasDescobertas.push(etapa.nome_etapa);
      alocacoesMap.set(etapa.id, {
        etapa_id: etapa.id,
        nome_etapa: etapa.nome_etapa,
        ordem: etapa.ordem,
        offset_minutos: etapa.offset_minutos,
        duracao_minutos: etDur,
        hora_inicio: minutesToTimeString(clampClockMin(etIni)),
        hora_fim: minutesToTimeString(clampClockMin(etFim)),
        data_execucao: etapa.data_execucao || dataStr,
        dias_antecedencia: Number(etapa.dias_antecedencia || 0),
        profissional_id: null,
        profissional_nome: null,
        status_alocacao: 'pendente_gerencia'
      });
    }
  }

  const alocacoesSugeridas = [...etapas]
    .sort(
      (a, b) =>
        (a.data_execucao || '').localeCompare(b.data_execucao || '') ||
        a.ordem - b.ordem ||
        a.offset_minutos - b.offset_minutos
    )
    .map((e) => alocacoesMap.get(e.id)!)
    .filter(Boolean);

  return {
    hora_inicio: minutesToTimeString(inicioBaseMinutos),
    hora_fim: minutesToTimeString(fimBaseMinutos),
    disponivelCompleto: etapasDescobertas.length === 0 && alocacoesSugeridas.length > 0,
    dentroExpediente: todasDentroExpediente,
    alocacoesSugeridas,
    etapasDescobertas
  };
}

export const agendamentoService = {
  /**
   * 1. Lista os colaboradores habilitados para prestar um serviço específico.
   * Se não houver vínculos cadastrados em servico_profissionais, faz fallback para
   * todos os colaboradores da loja com presta_servicos = true.
   */
  async listarProfissionaisHabilitadosPorServico(
    lojaId: string,
    produtoId: string
  ): Promise<UsuarioLoja[]> {
    // 1. Busca vínculos ativos específicos
    const { data: vinculos, error: vinculosErr } = await supabase
      .from('servico_profissionais')
      .select(`usuario_id, usuarios_loja(${SELECT_PROFISSIONAL_PUBLICO})`)
      .eq('loja_id', lojaId)
      .eq('produto_id', produtoId)
      .eq('ativo', true);

    if (!vinculosErr && vinculos && vinculos.length > 0) {
      const usuarios = vinculos
        .map((v: any) => v.usuarios_loja)
        .filter((u: any) => u && u.ativo !== false) as UsuarioLoja[];

      if (usuarios.length > 0) {
        return usuarios;
      }
    }

    // 2. Fallback: Todos os colaboradores da loja que prestam serviços
    const { data: todosPrestadores, error: prestadoresErr } = await supabase
      .from('usuarios_loja')
      .select(SELECT_PROFISSIONAL_PUBLICO)
      .eq('loja_id', lojaId)
      .eq('ativo', true)
      .eq('presta_servicos', true)
      .order('nome_completo', { ascending: true });

    if (prestadoresErr) {
      console.error('Erro ao listar prestadores de serviços fallback:', prestadoresErr);
      return [];
    }

    return (todosPrestadores as UsuarioLoja[]) || [];
  },

  /**
   * 1.1. Lista os IDs dos colaboradores explicitamente vinculados a um serviço
   */
  async listarIdsProfissionaisDoServico(
    lojaId: string,
    produtoId: string
  ): Promise<string[]> {
    if (!lojaId || !produtoId) return [];

    const { data, error } = await supabase
      .from('servico_profissionais')
      .select('usuario_id')
      .eq('loja_id', lojaId)
      .eq('produto_id', produtoId)
      .eq('ativo', true);

    if (error) {
      logger.error('agendamentoService', 'listarIdsProfissionaisDoServico', error, {
        loja_id: lojaId
      });
      throw new Error(`Não foi possível carregar os profissionais habilitados do serviço: ${error.message}`);
    }

    return Array.from(
      new Set(
        (data || [])
          .map((item: { usuario_id: string }) => item.usuario_id)
          .filter((uid): uid is string => typeof uid === 'string' && uid.trim().length > 0)
      )
    );
  },

  /**
   * 2. Sincroniza os profissionais habilitados para determinado serviço
   */
  async salvarProfissionaisDoServico(
    lojaId: string,
    produtoId: string,
    usuariosIds: string[]
  ): Promise<void> {
    if (!lojaId || !produtoId) {
      throw new Error('Identificação da loja ou do serviço ausente para vincular profissionais.');
    }

    const idsUnicos = Array.from(
      new Set(usuariosIds.filter((uid): uid is string => typeof uid === 'string' && uid.trim().length > 0))
    );

    // 1. Remover vínculos anteriores deste serviço nesta loja
    const { error: deleteErr } = await supabase
      .from('servico_profissionais')
      .delete()
      .eq('loja_id', lojaId)
      .eq('produto_id', produtoId);

    if (deleteErr) {
      logger.error('agendamentoService', 'salvarProfissionaisDoServico:delete', deleteErr, {
        loja_id: lojaId
      });
      throw new Error(`Não foi possível limpar os vínculos anteriores dos profissionais: ${deleteErr.message}`);
    }

    // 2. Inserir todos os profissionais selecionados em lote
    if (idsUnicos.length > 0) {
      const registros = idsUnicos.map((usuarioId) => ({
        loja_id: lojaId,
        produto_id: produtoId,
        usuario_id: usuarioId,
        ativo: true
      }));

      const { error: insertErr } = await supabase
        .from('servico_profissionais')
        .insert(registros);

      if (insertErr) {
        logger.error('agendamentoService', 'salvarProfissionaisDoServico:insert', insertErr, {
          loja_id: lojaId
        });
        throw new Error(`Não foi possível salvar os profissionais habilitados para o serviço: ${insertErr.message}`);
      }
    }
  },

  /**
   * 2.1 Conta quantos serviços ativos estão vinculados a cada colaborador da loja
   */
  async contarServicosPorProfissional(lojaId: string): Promise<Record<string, number>> {
    if (!lojaId) return {};
    const { data, error } = await supabase
      .from('servico_profissionais')
      .select('usuario_id, produto_id')
      .eq('loja_id', lojaId)
      .eq('ativo', true);

    if (error || !data) return {};

    const mapaPorUsuario = new Map<string, Set<string>>();
    data.forEach((row: { usuario_id: string; produto_id: string }) => {
      if (!row.usuario_id || !row.produto_id) return;
      const setAtual = mapaPorUsuario.get(row.usuario_id) || new Set<string>();
      setAtual.add(row.produto_id);
      mapaPorUsuario.set(row.usuario_id, setAtual);
    });

    const resultado: Record<string, number> = {};
    mapaPorUsuario.forEach((setProd, userId) => {
      resultado[userId] = setProd.size;
    });
    return resultado;
  },

  /**
   * 2.2 Lista todos os serviços ativos da loja e os IDs já vinculados ao profissional
   */
  async listarServicosComVinculoProfissional(
    lojaId: string,
    usuarioId: string
  ): Promise<{
    servicos: Array<{
      id: string;
      nome: string;
      preco_venda_varejo: number;
      duracao_estimada_minutos: number;
      categoria_nome: string;
    }>;
    vinculadosIds: string[];
  }> {
    const [produtosRes, categoriasRes, vinculosRes] = await Promise.all([
      supabase
        .from('produtos')
        .select('id, nome, preco_venda_varejo, duracao_estimada_minutos, categoria_id')
        .eq('loja_id', lojaId)
        .eq('tipo_item', 'servico')
        .eq('ativo', true)
        .order('nome', { ascending: true }),
      supabase
        .from('categorias')
        .select('id, nome, categoria_pai_id')
        .eq('loja_id', lojaId),
      supabase
        .from('servico_profissionais')
        .select('produto_id')
        .eq('loja_id', lojaId)
        .eq('usuario_id', usuarioId)
        .eq('ativo', true)
    ]);

    if (produtosRes.error) {
      throw produtosRes.error;
    }

    const catMap = new Map<string, { id: string; nome: string; categoria_pai_id?: string | null }>();
    (categoriasRes.data || []).forEach((c: { id: string; nome: string; categoria_pai_id?: string | null }) => {
      catMap.set(c.id, c);
    });

    const resolverNomeCategoria = (catId?: string | null): string => {
      if (!catId) return 'Sem categoria';
      const cat = catMap.get(catId);
      if (!cat) return 'Sem categoria';
      if (cat.categoria_pai_id) {
        const pai = catMap.get(cat.categoria_pai_id);
        if (pai) return `${pai.nome} › ${cat.nome}`;
      }
      return cat.nome;
    };

    const servicos = (produtosRes.data || []).map((p: {
      id: string;
      nome: string;
      preco_venda_varejo?: number | null;
      duracao_estimada_minutos?: number | null;
      categoria_id?: string | null;
    }) => ({
      id: p.id,
      nome: p.nome,
      preco_venda_varejo: Number(p.preco_venda_varejo || 0),
      duracao_estimada_minutos: Number(p.duracao_estimada_minutos || 30),
      categoria_nome: resolverNomeCategoria(p.categoria_id)
    }));

    const vinculadosIds = Array.from(
      new Set((vinculosRes.data || []).map((v: { produto_id: string }) => v.produto_id).filter(Boolean))
    );

    return { servicos, vinculadosIds };
  },

  /**
   * 2.3 Salva em lote apenas os serviços alterados para o profissional
   */
  async salvarServicosDoProfissional(
    lojaId: string,
    usuarioId: string,
    alteracoes: Array<{ produtoId: string; habilitar: boolean }>
  ): Promise<void> {
    if (alteracoes.length === 0) return;

    const produtoIds = alteracoes.map((a) => a.produtoId);
    const { data: existentes, error: buscaErr } = await supabase
      .from('servico_profissionais')
      .select('id, produto_id, ativo')
      .eq('loja_id', lojaId)
      .eq('usuario_id', usuarioId)
      .in('produto_id', produtoIds);

    if (buscaErr) {
      throw buscaErr;
    }

    const mapaExistentes = new Map<string, { id: string; ativo: boolean }>();
    (existentes || []).forEach((row: { id: string; produto_id: string; ativo: boolean }) => {
      mapaExistentes.set(row.produto_id, { id: row.id, ativo: row.ativo });
    });

    const paraInserir: Array<{
      loja_id: string;
      produto_id: string;
      usuario_id: string;
      ativo: boolean;
    }> = [];

    for (const alt of alteracoes) {
      const existente = mapaExistentes.get(alt.produtoId);
      if (existente) {
        if (existente.ativo !== alt.habilitar) {
          const { error: updErr } = await supabase
            .from('servico_profissionais')
            .update({ ativo: alt.habilitar })
            .eq('id', existente.id)
            .eq('loja_id', lojaId);
          if (updErr) throw updErr;
        }
      } else if (alt.habilitar) {
        paraInserir.push({
          loja_id: lojaId,
          produto_id: alt.produtoId,
          usuario_id: usuarioId,
          ativo: true
        });
      }
    }

    if (paraInserir.length > 0) {
      const { error: insErr } = await supabase
        .from('servico_profissionais')
        .insert(paraInserir);
      if (insErr) throw insErr;
    }
  },

  /**
   * 3.1. Obtém o expediente semanal do profissional (7 dias, Dom=0 a Sáb=6).
   * Se não houver registro no banco, inicializa com expediente padrão:
   * Seg-Sex 08:00 às 18:00 (intervalo 12:00-13:00) e Sáb/Dom inativos.
   */
  async obterExpedienteProfissional(
    lojaId: string,
    usuarioId: string
  ): Promise<ProfissionalHorario[]> {
    const { data, error } = await supabase
      .from('profissional_horarios')
      .select('id, loja_id, usuario_id, dia_semana, hora_inicio, hora_fim, tem_intervalo, intervalo_inicio, intervalo_fim, ativo')
      .eq('loja_id', lojaId)
      .eq('usuario_id', usuarioId)
      .order('dia_semana', { ascending: true });

    if (error) {
      console.error('Erro ao obter expediente do profissional:', error);
      throw error;
    }

    const mapaDias = new Map<number, ProfissionalHorario>();
    (data || []).forEach((row) => {
      const registro = row as Partial<ProfissionalHorario> & { trabalha?: boolean | null };
      const diaAtivo = registro.ativo ?? registro.trabalha ?? true;
      const horarioNormalizado: ProfissionalHorario = {
        id: String(registro.id || ''),
        loja_id: String(registro.loja_id || lojaId),
        usuario_id: String(registro.usuario_id || usuarioId),
        dia_semana: Number(registro.dia_semana) as DiaSemana,
        ativo: Boolean(diaAtivo),
        hora_inicio: typeof registro.hora_inicio === 'string' ? registro.hora_inicio.slice(0, 5) : '08:00',
        hora_fim: typeof registro.hora_fim === 'string' ? registro.hora_fim.slice(0, 5) : '18:00',
        tem_intervalo: Boolean(registro.tem_intervalo ?? true),
        intervalo_inicio: typeof registro.intervalo_inicio === 'string' ? registro.intervalo_inicio.slice(0, 5) : null,
        intervalo_fim: typeof registro.intervalo_fim === 'string' ? registro.intervalo_fim.slice(0, 5) : null
      };
      mapaDias.set(horarioNormalizado.dia_semana, horarioNormalizado);
    });

    const resultado: ProfissionalHorario[] = [];

    for (let d = 0; d <= 6; d++) {
      if (mapaDias.has(d)) {
        resultado.push(mapaDias.get(d)!);
      } else {
        // Padrão defensivo se ainda não configurado
        const ehDiaUtil = d >= 1 && d <= 5;
        resultado.push({
          id: `temp_${d}`,
          loja_id: lojaId,
          usuario_id: usuarioId,
          dia_semana: d as DiaSemana,
          ativo: ehDiaUtil,
          hora_inicio: '08:00',
          hora_fim: '18:00',
          tem_intervalo: ehDiaUtil,
          intervalo_inicio: '12:00',
          intervalo_fim: '13:00'
        });
      }
    }

    return resultado;
  },

  /**
   * 3.2. Salva o expediente semanal completo do colaborador
   * Renova sessão preventivamente, normaliza payload para `public.profissional_horarios`
   * e persiste via RPC atômica SECURITY DEFINER com fallback exclusivo para `42883` / `PGRST202`.
   */
  async salvarExpedienteProfissional(
    lojaId: string,
    usuarioId: string,
    horariosSemana: Partial<ProfissionalHorario>[]
  ): Promise<void> {
    if (!lojaId || !usuarioId) {
      throw new Error('Identificação da loja e do profissional são obrigatórias.');
    }

    try {
      await supabase.auth.refreshSession();
    } catch {
      // Silencioso: garante que sessões híbridas/customizadas não falhem sem refresh token
    }

    const agoraIso = new Date().toISOString();
    const payloadNormalizado = horariosSemana.map((h) => {
      const item = h as Partial<ProfissionalHorario> & { trabalha?: boolean };
      const temIntervalo = Boolean(item.tem_intervalo);
      return {
        loja_id: lojaId,
        usuario_id: usuarioId,
        dia_semana: Number(item.dia_semana) as DiaSemana,
        ativo: Boolean(item.ativo ?? item.trabalha ?? true),
        hora_inicio: (item.hora_inicio || '08:00').slice(0, 5),
        hora_fim: (item.hora_fim || '18:00').slice(0, 5),
        tem_intervalo: temIntervalo,
        intervalo_inicio: temIntervalo ? (item.intervalo_inicio || '12:00').slice(0, 5) : null,
        intervalo_fim: temIntervalo ? (item.intervalo_fim || '13:00').slice(0, 5) : null,
        atualizado_em: agoraIso
      };
    });

    // 1. Chamada prioritária à RPC atômica SECURITY DEFINER
    const { error: rpcError } = await supabase.rpc('salvar_expediente_profissional_seguro', {
      p_loja_id: lojaId,
      p_usuario_id: usuarioId,
      p_horarios: payloadNormalizado
    });

    if (!rpcError) {
      return;
    }

    const ehFuncaoInexistente =
      rpcError.code === '42883' ||
      rpcError.code === 'PGRST202' ||
      rpcError.message?.includes('Could not find the function');

    if (!ehFuncaoInexistente) {
      logger.error('agendamentoService', 'salvarExpedienteProfissional:falha_rpc', rpcError, {
        loja_id: lojaId,
        usuario_id: usuarioId,
        codigo_erro: rpcError.code || null
      });
      throw new Error('Não foi possível salvar a grade de horários do profissional. Tente novamente.');
    }

    logger.warn(
      'agendamentoService',
      'salvarExpedienteProfissional:rpc_inexistente_fallback',
      'RPC salvar_expediente_profissional_seguro indisponível; executando upsert direto.',
      {
        loja_id: lojaId,
        usuario_id: usuarioId,
        codigo_erro: rpcError.code || '42883'
      }
    );

    // 2. Fallback automático exclusivo para RPC inexistente (42883 / PGRST202)
    const { error: upsertError } = await supabase
      .from('profissional_horarios')
      .upsert(payloadNormalizado, {
        onConflict: 'loja_id,usuario_id,dia_semana'
      })
      .eq('loja_id', lojaId);

    if (upsertError) {
      logger.error('agendamentoService', 'salvarExpedienteProfissional:falha_upsert', upsertError, {
        loja_id: lojaId,
        usuario_id: usuarioId
      });
      throw new Error('Não foi possível salvar a grade de horários do profissional. Tente novamente.');
    }
  },

  /**
   * 4. Motor de cálculo de slots de agendamento disponíveis.
   * Evita sobreposições de horários, respeita intervalo e oculta horários passados ou abaixo da antecedência mínima.
   */
  async calcularSlotsDisponiveis(
    lojaId: string,
    produtoId: string,
    profissionalId: string,
    dataStr: string, // 'YYYY-MM-DD'
    duracaoMinutos: number,
    ignorarAgendamentoId?: string,
    antecedenciaMinimaHoras = 0
  ): Promise<SlotHorarioDisponivel[]> {
    if (!lojaId || !profissionalId || !dataStr) {
      return [];
    }

    // 1. Extrair dia da semana localmente sem deslocamento UTC ('YYYY-MM-DD')
    const partesData = dataStr.split('-').map(Number);
    const [ano, mes, dia] = partesData;
    if (!ano || !mes || !dia || partesData.length !== 3) {
      return [];
    }
    const diaSemana = new Date(ano, mes - 1, dia, 12, 0, 0).getDay() as DiaSemana;

    // 2. Consulta de horários configurados do profissional (lendo coluna real 'ativo')
    const { data: horarios, error: expErr } = await supabase
      .from('profissional_horarios')
      .select('dia_semana, hora_inicio, hora_fim, tem_intervalo, intervalo_inicio, intervalo_fim, ativo')
      .eq('loja_id', lojaId)
      .eq('usuario_id', profissionalId);

    if (expErr) {
      console.error('Erro ao consultar expediente do profissional:', expErr);
      return [];
    }

    type RegraHorarioSlot = {
      dia_semana?: number | string | null;
      hora_inicio?: string | null;
      hora_fim?: string | null;
      tem_intervalo?: boolean | null;
      intervalo_inicio?: string | null;
      intervalo_fim?: string | null;
      ativo?: boolean | null;
      trabalha?: boolean | null;
    };

    const listaHorarios = (horarios || []) as RegraHorarioSlot[];
    let expediente: RegraHorarioSlot | undefined;

    if (listaHorarios.length > 0) {
      const regraDia = listaHorarios.find((h) => Number(h.dia_semana) === Number(diaSemana));
      if (!regraDia) {
        return [];
      }
      const diaAtivo = regraDia.ativo ?? regraDia.trabalha ?? true;
      if (!diaAtivo || !regraDia.hora_inicio || !regraDia.hora_fim) {
        return []; // Profissional não atende neste dia
      }
      expediente = regraDia;
    } else {
      // Fallback defensivo alinhado a obterExpedienteProfissional quando o colaborador ainda não salvou expediente
      const ehDiaUtilPadrao = Number(diaSemana) >= 1 && Number(diaSemana) <= 5;
      if (!ehDiaUtilPadrao) {
        return [];
      }
      expediente = {
        dia_semana: diaSemana,
        ativo: true,
        hora_inicio: '08:00',
        hora_fim: '18:00',
        tem_intervalo: true,
        intervalo_inicio: '12:00',
        intervalo_fim: '13:00'
      };
    }

    // 2.5. Verificar bloqueios ativos de férias, atestado, folga ou desligamento do profissional na data
    let faixasBloqueioManual: Array<{ inicio: number; fim: number; motivo: string }> = [];
    try {
      const { data: bloqueiosData, error: bloqErr } = await supabase
        .from('profissional_bloqueios_agenda')
        .select('id, dia_inteiro, hora_inicio, hora_fim, motivo')
        .eq('loja_id', lojaId)
        .eq('usuario_id', profissionalId)
        .eq('ativo', true)
        .lte('data_inicio', dataStr)
        .gte('data_fim', dataStr);

      if (!bloqErr && Array.isArray(bloqueiosData) && bloqueiosData.length > 0) {
        if (bloqueiosData.some((b: any) => b.dia_inteiro === true)) {
          return [];
        }
        faixasBloqueioManual = bloqueiosData
          .filter((b: any) => b.dia_inteiro === false && b.hora_inicio && b.hora_fim)
          .map((b: any) => ({
            inicio: timeStringToMinutes(String(b.hora_inicio)),
            fim: timeStringToMinutes(String(b.hora_fim)),
            motivo: 'Profissional ausente/bloqueado'
          }));
      }
    } catch (err) {
      console.warn('Aviso ao consultar bloqueios de agenda do profissional:', err);
    }

    // 3. Obter agendamentos existentes na data para evitar conflitos
    let ocupados: HorarioOcupado[] = [];
    try {
      const { data: ocupadosData, error: rpcErr } = await supabase.rpc(
        'obter_horarios_ocupados_profissional',
        {
          p_loja_id: lojaId,
          p_profissional_id: profissionalId,
          p_data: dataStr
        }
      );

      if (!rpcErr && ocupadosData) {
        ocupados = ocupadosData as HorarioOcupado[];
      } else {
        // Fallback defensivo alinhado à RPC (inclui aguardando_alocacao_gerencia e pré-reservas não expiradas)
        const { data: directData } = await supabase
          .from('agendamentos_servicos')
          .select('hora_inicio, hora_fim, status_agendamento, expira_em, id')
          .eq('loja_id', lojaId)
          .eq('profissional_id', profissionalId)
          .eq('data_agendamento', dataStr)
          .in('status_agendamento', [
            'agendado',
            'aguardando_alocacao_gerencia',
            'confirmado',
            'em_atendimento',
            'pre_agendado'
          ]);

        if (directData) {
          const agoraCheckMs = Date.now();
          ocupados = directData
            .filter((item: any) => {
              if (ignorarAgendamentoId && item.id === ignorarAgendamentoId) return false;
              if (item.status_agendamento === 'pre_agendado') {
                const expMs = item.expira_em ? new Date(item.expira_em).getTime() : 0;
                return Number.isFinite(expMs) && expMs > agoraCheckMs;
              }
              return true;
            })
            .map((item: any) => ({
              hora_inicio: item.hora_inicio,
              hora_fim: item.hora_fim,
              status: item.status_agendamento
            }));
        }
      }
    } catch (err) {
      console.warn('Aviso: consulta de agendamentos ocupados em fallback:', err);
    }

    const faixasBloqueadas = ocupados.map((item) => ({
      inicio: timeStringToMinutes(item.hora_inicio),
      fim: timeStringToMinutes(item.hora_fim),
      motivo: 'Horário já reservado'
    }));

    // 4. Dividir expediente em períodos úteis de trabalho (respeitando intervalo de almoço)
    const inicioExpediente = timeStringToMinutes(String(expediente.hora_inicio).slice(0, 5));
    const fimExpediente = timeStringToMinutes(String(expediente.hora_fim).slice(0, 5));
    const duracaoEfetiva = Math.max(duracaoMinutos || 30, 10);

    const periodosDeTrabalho: Array<{ inicio: number; fim: number }> = [];

    if (expediente.tem_intervalo && expediente.intervalo_inicio && expediente.intervalo_fim) {
      const inicioIntervalo = timeStringToMinutes(String(expediente.intervalo_inicio).slice(0, 5));
      const fimIntervalo = timeStringToMinutes(String(expediente.intervalo_fim).slice(0, 5));

      if (inicioIntervalo > inicioExpediente) {
        periodosDeTrabalho.push({ inicio: inicioExpediente, fim: inicioIntervalo });
      }
      if (fimExpediente > fimIntervalo) {
        periodosDeTrabalho.push({ inicio: fimIntervalo, fim: fimExpediente });
      }
    } else {
      periodosDeTrabalho.push({ inicio: inicioExpediente, fim: fimExpediente });
    }

    // 5. Verificação de horários passados e antecedência mínima no fuso horário brasileiro (-03:00)
    const agoraMs = Date.now();
    const horasAntecedencia = Math.max(0, Number(antecedenciaMinimaHoras || 0));
    const limiteAntecedenciaMs = agoraMs + horasAntecedencia * 60 * 60 * 1000;

    const slots: SlotHorarioDisponivel[] = [];

    for (const periodo of periodosDeTrabalho) {
      for (let slotInicio = periodo.inicio; slotInicio + duracaoEfetiva <= periodo.fim; slotInicio += duracaoEfetiva) {
        const slotFim = slotInicio + duracaoEfetiva;
        const horaInicioStr = minutesToTimeString(slotInicio);
        const horaFimStr = minutesToTimeString(slotFim);
        const slotInicioMs = converterDataHoraParaMsNoFuso(dataStr, horaInicioStr);

        // Descarta horários no passado ou que não atendam à antecedência mínima em relação a agora
        if (
          slotInicioMs <= agoraMs ||
          (horasAntecedencia > 0 && slotInicioMs < limiteAntecedenciaMs)
        ) {
          continue;
        }

        // Descarta slots que colidam com bloqueio parcial de ausência/saída antecipada
        const bloqueioParcial = faixasBloqueioManual.find(
          (bloq) => slotInicio < bloq.fim && slotFim > bloq.inicio
        );
        if (bloqueioParcial) {
          continue;
        }

        // Checar sobreposição com agendamentos ocupados existentes
        const conflito = faixasBloqueadas.find((bloqueio) => {
          return slotInicio < bloqueio.fim && slotFim > bloqueio.inicio;
        });

        if (conflito) {
          slots.push({
            hora_inicio: horaInicioStr,
            hora_fim: horaFimStr,
            disponivel: false,
            motivo_indisponibilidade: conflito.motivo
          });
        } else {
          slots.push({
            hora_inicio: horaInicioStr,
            hora_fim: horaFimStr,
            disponivel: true
          });
        }
      }
    }

    return slots;
  },

  /**
   * Hidrata produto e profissional em memória de forma resiliente caso o join PostgREST falhe
   */
  async hidratarAgendamentosEmMemoria(
    agendamentos: Array<Record<string, unknown>>,
    lojaId: string
  ): Promise<AgendamentoServico[]> {
    if (!agendamentos || agendamentos.length === 0) return [];

    const produtoIds = [...new Set(agendamentos.map(a => String(a.produto_id || '')).filter(Boolean))];
    const profissionalIds = [...new Set(agendamentos.map(a => String(a.profissional_id || '')).filter(Boolean))];

    let prodsList: Produto[] = [];
    let profsList: UsuarioLoja[] = [];

    try {
      const [prodsRes, profsRes] = await Promise.all([
        produtoIds.length > 0
          ? supabase
              .from('produtos')
              .select('id, nome, preco_venda_varejo, fotos_urls')
              .eq('loja_id', lojaId)
              .in('id', produtoIds)
          : Promise.resolve({ data: [], error: null }),
        profissionalIds.length > 0
          ? supabase
              .from('usuarios_loja')
              .select('id, nome_completo, especialidade_cargo, whatsapp_atendimento')
              .eq('loja_id', lojaId)
              .in('id', profissionalIds)
          : Promise.resolve({ data: [], error: null })
      ]);

      if (prodsRes.error) {
        console.warn('[agendamentoService] Aviso ao hidratar produtos dos agendamentos:', prodsRes.error.message);
      } else if (Array.isArray(prodsRes.data)) {
        prodsList = prodsRes.data as Produto[];
      }

      if (profsRes.error) {
        console.warn('[agendamentoService] Aviso ao hidratar profissionais dos agendamentos:', profsRes.error.message);
      } else if (Array.isArray(profsRes.data)) {
        profsList = profsRes.data as UsuarioLoja[];
      }
    } catch (err) {
      console.warn('[agendamentoService] Falha secundária ao hidratar serviço/profissional em memória:', err);
    }

    const prodMap = new Map(prodsList.map(p => [p.id, p]));
    const profMap = new Map(profsList.map(p => [p.id, p]));

    // Hidratar alocações de equipe quando houver agendamentos em equipe
    const agendamentoIdsEquipe = agendamentos
      .filter((a) => String(a.modo_atendimento || 'individual') === 'equipe' || a.profissional_id == null)
      .map((a) => String(a.id || ''))
      .filter(Boolean);

    const alocacoesPorAgendamento = new Map<string, AgendamentoAlocacaoEquipe[]>();

    if (agendamentoIdsEquipe.length > 0) {
      try {
        const { data: alocsData, error: alocsErr } = await supabase
          .from('agendamento_alocacoes_equipe')
          .select('*')
          .eq('loja_id', lojaId)
          .in('agendamento_id', agendamentoIdsEquipe);

        if (!alocsErr && Array.isArray(alocsData) && alocsData.length > 0) {
          const etapaIds = Array.from(new Set(alocsData.map((r: any) => String(r.etapa_id || '')).filter(Boolean)));
          const profAlocIds = Array.from(
            new Set(alocsData.map((r: any) => String(r.profissional_id || '')).filter(Boolean))
          );

          const [etapasRes, profsAlocRes] = await Promise.all([
            etapaIds.length > 0
              ? supabase
                  .from('servico_etapas_equipe')
                  .select('*')
                  .eq('loja_id', lojaId)
                  .in('id', etapaIds)
              : Promise.resolve({ data: [], error: null }),
            profAlocIds.length > 0
              ? supabase
                  .from('usuarios_loja')
                  .select(SELECT_PROFISSIONAL_PUBLICO)
                  .eq('loja_id', lojaId)
                  .in('id', profAlocIds)
              : Promise.resolve({ data: [], error: null })
          ]);

          const etapaMap = new Map<string, ServicoEtapaEquipe>();
          ((etapasRes.data || []) as any[]).forEach((e) => {
            etapaMap.set(e.id, { ...e, profissionais_ids: [] });
          });

          const profAlocMap = new Map<string, UsuarioLoja>();
          ((profsAlocRes.data || []) as UsuarioLoja[]).forEach((p) => profAlocMap.set(p.id, p));

          for (const row of alocsData as any[]) {
            const agId = String(row.agendamento_id || '');
            const lista = alocacoesPorAgendamento.get(agId) || [];
            const dataExecDerivada =
              row.data_execucao || extrairDataExecucaoDeAlocacao(row.data_hora_inicio, null) || undefined;
            lista.push({
              ...(row as AgendamentoAlocacaoEquipe),
              data_execucao: dataExecDerivada,
              dias_antecedencia: Number(row.dias_antecedencia || 0),
              etapa: etapaMap.get(row.etapa_id),
              profissional: row.profissional_id ? (profAlocMap.get(row.profissional_id) || null) : null
            });
            alocacoesPorAgendamento.set(agId, lista);
          }

          alocacoesPorAgendamento.forEach((lista, agId) => {
            lista.sort(
              (a, b) =>
                (a.data_execucao || '').localeCompare(b.data_execucao || '') ||
                (a.etapa?.ordem ?? 999) - (b.etapa?.ordem ?? 999) ||
                a.data_hora_inicio.localeCompare(b.data_hora_inicio)
            );
            alocacoesPorAgendamento.set(agId, lista);
          });
        }
      } catch (errAloc) {
        console.warn('[agendamentoService] Aviso ao hidratar alocações de equipe:', errAloc);
      }
    }

    return agendamentos.map(a => {
      const agId = String(a.id || '');
      const alocs = alocacoesPorAgendamento.get(agId);
      const datasDistintas = alocs
        ? new Set(alocs.map((al) => al.data_execucao || extrairDataExecucaoDeAlocacao(al.data_hora_inicio, String(a.data_agendamento || ''))).filter(Boolean)).size
        : 0;
      return {
        ...(a as unknown as AgendamentoServico),
        combo_multi_dias: Boolean(a.combo_multi_dias) || datasDistintas > 1,
        produto: (a.produto as Produto) || prodMap.get(String(a.produto_id)) || undefined,
        profissional: (a.profissional as UsuarioLoja) || (a.profissional_id ? profMap.get(String(a.profissional_id)) : undefined) || null,
        alocacoes_equipe: alocs || undefined
      };
    });
  },

  /**
   * 5. Criação de um novo agendamento no banco
   */
  async criarAgendamento(params: {
    lojaId: string;
    produtoId: string;
    profissionalId: string | null;
    clienteNome: string;
    clienteWhatsapp: string;
    dataAgendamento: string; // 'YYYY-MM-DD'
    horaInicio: string; // 'HH:MM'
    horaFim: string; // 'HH:MM'
    modalidadeLocal?: ModalidadeLocalPrestacao;
    clienteId?: string | null;
    pedidoId?: string | null;
    itemPedidoId?: string | null;
    clienteEnderecoId?: string | null;
    enderecoPrestacaoSnapshot?: string | null;
    observacoes?: string | null;
    criadoPorUsuarioId?: string | null;
    horariosPorDia?: Record<number, string>;
    alocacoesEquipe?: AlocacaoEtapaSugerida[];
  }): Promise<AgendamentoServico> {
    const dataHoraInicio = new Date(`${params.dataAgendamento}T${params.horaInicio}:00`).toISOString();
    const dataHoraFim = new Date(`${params.dataAgendamento}T${params.horaFim}:00`).toISOString();
    const temEquipe = Array.isArray(params.alocacoesEquipe) && params.alocacoesEquipe.length > 0;
    const datasAloc = new Set(
      (params.alocacoesEquipe || [])
        .map((al) => al.data_execucao || params.dataAgendamento)
        .filter(Boolean)
    );
    const ehMultiDias =
      datasAloc.size > 1 ||
      Boolean(params.horariosPorDia && Object.keys(params.horariosPorDia).length > 1);

    const payload = {
      loja_id: params.lojaId,
      produto_id: params.produtoId,
      profissional_id: params.profissionalId,
      ...(temEquipe ? { modo_atendimento: 'equipe', combo_multi_dias: ehMultiDias } : {}),
      cliente_nome: params.clienteNome.trim(),
      cliente_whatsapp: params.clienteWhatsapp.trim(),
      data_agendamento: params.dataAgendamento,
      hora_inicio: params.horaInicio,
      hora_fim: params.horaFim,
      data_hora_inicio: dataHoraInicio,
      data_hora_fim: dataHoraFim,
      modalidade_local: params.modalidadeLocal || 'loja',
      cliente_id: params.clienteId || null,
      pedido_id: params.pedidoId || null,
      item_pedido_id: params.itemPedidoId || null,
      cliente_endereco_id: params.clienteEnderecoId || null,
      endereco_prestacao_snapshot: params.enderecoPrestacaoSnapshot || null,
      status_agendamento: 'agendado' as StatusAgendamento,
      observacoes: params.observacoes || null,
      criado_por_usuario_id: params.criadoPorUsuarioId || null
    };

    const persistirAlocacoesSeNecessario = async (agendamentoId: string) => {
      if (!temEquipe || !params.alocacoesEquipe) return;
      const offsetLocal = obterOffsetLocalIso();
      const rows = params.alocacoesEquipe.map((aloc) => {
        const hi = normalizarHoraComSegundos(aloc.hora_inicio);
        const hf = normalizarHoraComSegundos(aloc.hora_fim);
        const dataExec = aloc.data_execucao || params.dataAgendamento;
        return {
          loja_id: params.lojaId,
          agendamento_id: agendamentoId,
          etapa_id: aloc.etapa_id,
          profissional_id: aloc.profissional_id || null,
          data_execucao: dataExec,
          dias_antecedencia: Math.max(0, Math.round(Number(aloc.dias_antecedencia || 0))),
          data_hora_inicio: `${dataExec}T${hi}${offsetLocal}`,
          data_hora_fim: `${dataExec}T${hf}${offsetLocal}`,
          status_alocacao: aloc.profissional_id ? 'alocado' : 'pendente_gerencia'
        };
      });

      let { error: alocErr } = await supabase
        .from('agendamento_alocacoes_equipe')
        .insert(rows);
      if (
        alocErr &&
        ((alocErr.message || '').toLowerCase().includes('data_execucao') ||
          (alocErr.message || '').toLowerCase().includes('dias_antecedencia'))
      ) {
        const rowsFallback = rows.map(({ data_execucao: _d, dias_antecedencia: _da, ...rest }) => rest);
        const retryAloc = await supabase.from('agendamento_alocacoes_equipe').insert(rowsFallback);
        alocErr = retryAloc.error;
      }
      if (alocErr) {
        logger.error('AgendamentoService', 'criar_agendamento_alocacoes', alocErr, {
          loja_id: params.lojaId
        });
      }
    };

    // Tenta inserção com join de relações
    try {
      const { data, error } = await supabase
        .from('agendamentos_servicos')
        .insert([payload])
        .select(`
          id,
          loja_id,
          pedido_id,
          item_pedido_id,
          produto_id,
          profissional_id,
          cliente_id,
          cliente_nome,
          cliente_whatsapp,
          data_agendamento,
          hora_inicio,
          hora_fim,
          data_hora_inicio,
          data_hora_fim,
          modalidade_local,
          cliente_endereco_id,
          endereco_prestacao_snapshot,
          status_agendamento,
          token_confirmacao,
          lembrete_enviado,
          lembrete_enviado_em,
          confirmado_pelo_cliente_em,
          cancelado_em,
          motivo_cancelamento,
          qtd_remarcacoes,
          data_hora_anterior,
          remarcado_em,
          observacoes,
          criado_por_usuario_id,
          criado_em,
          atualizado_em,
          produto:produtos(id, nome, preco_venda_varejo, fotos_urls),
          profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(id, nome_completo, especialidade_cargo, whatsapp_atendimento, url_foto, mini_curriculo, curriculo_aprovado)
        `)
        .single();

      if (!error && data) {
        const criado = data as unknown as AgendamentoServico;
        await persistirAlocacoesSeNecessario(criado.id);
        void this.dispararComprovanteAgendamentoAutomatico(params.lojaId, criado.id, {
          agendamentoPreCarregado: criado,
          usuarioId: params.criadoPorUsuarioId || null
        });
        return criado;
      }
    } catch {
      // Prossegue para inserção limpa com hidratação defensiva
    }

    const { data: rawData, error: insertError } = await supabase
      .from('agendamentos_servicos')
      .insert([payload])
      .select('*')
      .single();

    if (insertError) {
      console.error('Erro ao criar agendamento:', insertError);
      throw insertError;
    }

    await persistirAlocacoesSeNecessario((rawData as { id: string }).id);
    const hidratados = await this.hidratarAgendamentosEmMemoria([rawData as Record<string, unknown>], params.lojaId);
    const agendamentoCriado = hidratados[0] || (rawData as unknown as AgendamentoServico);
    if (agendamentoCriado?.id) {
      void this.dispararComprovanteAgendamentoAutomatico(params.lojaId, agendamentoCriado.id, {
        agendamentoPreCarregado: agendamentoCriado,
        usuarioId: params.criadoPorUsuarioId || null
      });
    }
    return agendamentoCriado;
  },

  /**
   * 5.1 Sincroniza os agendamentos vinculados aos itens de um pedido salvo/finalizado no PDV
   */
  async sincronizarAgendamentosPedidoPdv(params: {
    lojaId: string;
    pedidoId: string;
    clienteId?: string | null;
    clienteNome?: string | null;
    clienteWhatsapp?: string | null;
    criadoPorUsuarioId?: string | null;
    loja?: Partial<Loja> | null;
    itens: Array<{
      itemPedidoId?: string | null;
      produtoId: string;
      produtoNome?: string | null;
      agendamento?: ItemAgendamentoInfo | null;
    }>;
  }): Promise<{ inseridos: number; escalonadosGerencia: number; erroMensagem?: string }> {
    const itensAgendados = params.itens.filter(
      (it): it is { itemPedidoId?: string | null; produtoId: string; produtoNome?: string | null; agendamento: ItemAgendamentoInfo } =>
        Boolean(
          it.agendamento &&
            it.agendamento.data_agendamento &&
            (it.agendamento.profissional_id || it.agendamento.modo_atendimento === 'equipe')
        )
    );

    if (itensAgendados.length === 0) {
      return { inseridos: 0, escalonadosGerencia: 0 };
    }

    const offsetLocal = obterOffsetLocalIso();
    const nomeCliente = (params.clienteNome || '').trim() || 'Cliente Balcão';
    const whatsappCliente = (params.clienteWhatsapp || '').trim();

    const payloads = itensAgendados.map((it) => {
      const ag = it.agendamento;
      const ehEquipe = ag.modo_atendimento === 'equipe' || (ag.alocacoes_equipe?.length || 0) > 0;
      const datasAloc = new Set(
        (ag.alocacoes_equipe || []).map((al) => al.data_execucao || ag.data_agendamento).filter(Boolean)
      );
      const comboMultiDias = Boolean(ag.combo_multi_dias) || datasAloc.size > 1;
      const requerGerencia = Boolean(ag.requer_acao_gerencia) || comboMultiDias;
      const horaInicio = normalizarHoraComSegundos(ag.hora_inicio);
      const horaFim = normalizarHoraComSegundos(ag.hora_fim);
      const primeiraAlocada = ag.alocacoes_equipe?.find((a) => a.profissional_id);

      return {
        loja_id: params.lojaId,
        pedido_id: params.pedidoId,
        item_pedido_id: it.itemPedidoId || null,
        produto_id: it.produtoId,
        profissional_id: ag.profissional_id || primeiraAlocada?.profissional_id || null,
        modo_atendimento: ehEquipe ? 'equipe' : 'individual',
        combo_multi_dias: comboMultiDias,
        requer_acao_gerencia: requerGerencia,
        motivo_escalonamento: requerGerencia
          ? (ag.motivo_escalonamento || (comboMultiDias ? 'Combo multi-dias pré-montado — aguarda revisão/confirmação da equipe' : 'Equipe incompleta no horário selecionado'))
          : null,
        cliente_id: ag.cliente_id || params.clienteId || null,
        cliente_nome: nomeCliente,
        cliente_whatsapp: whatsappCliente,
        data_agendamento: ag.data_agendamento,
        data_evento: ag.data_evento || null,
        hora_evento: ag.hora_evento ? normalizarHoraComSegundos(ag.hora_evento) : null,
        hora_inicio: horaInicio,
        hora_fim: horaFim,
        data_hora_inicio: `${ag.data_agendamento}T${horaInicio}${offsetLocal}`,
        data_hora_fim: `${ag.data_agendamento}T${horaFim}${offsetLocal}`,
        modalidade_local: ag.modalidade_local || 'loja',
        cliente_endereco_id: ag.cliente_endereco_id || null,
        endereco_prestacao_snapshot: ag.endereco_prestacao_snapshot || null,
        status_agendamento: (requerGerencia ? 'agendado' : 'confirmado') as StatusAgendamento,
        observacoes: ag.observacoes || null,
        criado_por_usuario_id: params.criadoPorUsuarioId || null
      };
    });

    try {
      // Remove vínculos anteriores do mesmo pedido (caso seja edição/reabertura de pedido pendente)
      const { error: deleteError } = await supabase
        .from('agendamentos_servicos')
        .delete()
        .eq('loja_id', params.lojaId)
        .eq('pedido_id', params.pedidoId);

      if (deleteError) {
        logger.error('AgendamentoService', 'limpar_agendamentos_pdv', deleteError, {
          loja_id: params.lojaId
        });
      }

      let { data: inseridosRows, error } = await supabase
        .from('agendamentos_servicos')
        .insert(payloads)
        .select('*');

      if (
        error &&
        ((error.message || '').toLowerCase().includes('data_evento') ||
          (error.message || '').toLowerCase().includes('hora_evento') ||
          (error.message || '').toLowerCase().includes('combo_multi_dias'))
      ) {
        const msgLow = (error.message || '').toLowerCase();
        const payloadsCompat = payloads.map(({ data_evento: _de, hora_evento: _he, combo_multi_dias: _cm, ...rest }) => ({
          ...rest,
          ...(msgLow.includes('combo_multi_dias') ? {} : { combo_multi_dias: _cm })
        }));
        const retryRes = await supabase
          .from('agendamentos_servicos')
          .insert(payloadsCompat)
          .select('*');
        inseridosRows = retryRes.data;
        error = retryRes.error;
      }

      if (error) {
        const detalheBanco = [error.message, error.details, error.hint].filter(Boolean).join(' — ');
        console.error('[AgendamentoService] Erro ao inserir em agendamentos_servicos:', error);
        logger.error('AgendamentoService', 'sincronizar_agendamentos_pdv', error, {
          loja_id: params.lojaId
        });
        return {
          inseridos: 0,
          escalonadosGerencia: 0,
          erroMensagem: `O pedido foi salvo, mas houve falha ao gravar o agendamento na Agenda: ${detalheBanco}`
        };
      }

      let escalonadosGerencia = 0;
      const alocacoesInserir: Array<Record<string, unknown>> = [];

      (inseridosRows || []).forEach((agDb: any, idx: number) => {
        const itemOrig = itensAgendados[idx];
        const agInfo = itemOrig?.agendamento;
        if (agDb.requer_acao_gerencia || agDb.status_agendamento === 'aguardando_alocacao_gerencia') {
          escalonadosGerencia++;
        }
        if (agInfo?.alocacoes_equipe && agInfo.alocacoes_equipe.length > 0) {
          for (const aloc of agInfo.alocacoes_equipe) {
            const hi = normalizarHoraComSegundos(aloc.hora_inicio);
            const hf = normalizarHoraComSegundos(aloc.hora_fim);
            const dataExec = aloc.data_execucao || agInfo.data_agendamento;
            alocacoesInserir.push({
              loja_id: params.lojaId,
              agendamento_id: agDb.id,
              etapa_id: aloc.etapa_id,
              profissional_id: aloc.profissional_id || null,
              data_execucao: dataExec,
              dias_antecedencia: Math.max(0, Math.round(Number(aloc.dias_antecedencia || 0))),
              data_hora_inicio: `${dataExec}T${hi}${offsetLocal}`,
              data_hora_fim: `${dataExec}T${hf}${offsetLocal}`,
              status_alocacao: aloc.profissional_id ? 'alocado' : 'pendente_gerencia'
            });
          }
        }
      });

      if (alocacoesInserir.length > 0) {
        let { error: alocErr } = await supabase
          .from('agendamento_alocacoes_equipe')
          .insert(alocacoesInserir);
        if (
          alocErr &&
          ((alocErr.message || '').toLowerCase().includes('data_execucao') ||
            (alocErr.message || '').toLowerCase().includes('dias_antecedencia'))
        ) {
          const alocsFallback = alocacoesInserir.map(
            ({ data_execucao: _d, dias_antecedencia: _da, ...rest }) => rest
          );
          const retryAloc = await supabase
            .from('agendamento_alocacoes_equipe')
            .insert(alocsFallback);
          alocErr = retryAloc.error;
        }
        if (alocErr) {
          logger.error('AgendamentoService', 'sincronizar_alocacoes_equipe_pdv', alocErr, {
            loja_id: params.lojaId
          });
        }
      }

      if (escalonadosGerencia > 0) {
        for (let i = 0; i < (inseridosRows || []).length; i++) {
          const agDb = (inseridosRows || [])[i] as AgendamentoServico;
          if (agDb.requer_acao_gerencia || agDb.status_agendamento === 'aguardando_alocacao_gerencia') {
            void this.notificarGerenciaEscalonamentoEquipe({
              lojaId: params.lojaId,
              loja: params.loja || undefined,
              agendamento: {
                ...agDb,
                produto: itensAgendados[i]?.produtoNome ? ({ nome: itensAgendados[i].produtoNome } as Produto) : undefined
              },
              operadorUsuarioId: params.criadoPorUsuarioId || null
            });
          }
        }
      }

      for (const agRow of inseridosRows || []) {
        const agDb = agRow as AgendamentoServico;
        if (agDb?.id && !(agDb.requer_acao_gerencia || agDb.status_agendamento === 'aguardando_alocacao_gerencia')) {
          void this.dispararComprovanteAgendamentoAutomatico(params.lojaId, agDb.id, {
            loja: params.loja || undefined,
            usuarioId: params.criadoPorUsuarioId || null
          });
        }
      }

      return { inseridos: payloads.length, escalonadosGerencia };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido ao gravar agendamento.';
      console.error('[AgendamentoService] Exceção ao sincronizar agendamentos_servicos:', err);
      logger.error('AgendamentoService', 'sincronizar_agendamentos_pdv_excecao', err, {
        loja_id: params.lojaId
      });
      return {
        inseridos: 0,
        escalonadosGerencia: 0,
        erroMensagem: `O pedido foi salvo, mas houve falha ao gravar o agendamento na Agenda: ${msg}`
      };
    }
  },

  /**
   * 6. Listagem de agendamentos da loja com filtros
   */
  async listarAgendamentosLoja(params: {
    lojaId: string;
    modoPeriodo?: ModoPeriodoAgenda;
    dataInicio?: string;
    dataFim?: string;
    profissionalId?: string;
    status?: StatusAgendamento;
    incluirConcluidos?: boolean;
    incluirAtrasadosEmAberto?: boolean;
    limite?: number;
  }): Promise<AgendamentoServico[]> {
    if (!params.lojaId) return [];

    const modoEfetivo: ModoPeriodoAgenda =
      params.modoPeriodo || (params.dataFim ? 'personalizado' : 'hoje_para_frente');
    const statusHistoricoFechado =
      params.status === 'concluido' ||
      params.status === 'cancelado' ||
      params.status === 'nao_compareceu';
    const ignorarTravaDataFutura =
      modoEfetivo === 'hoje_para_frente' && statusHistoricoFechado;
    const dataInicioEfetiva =
      ignorarTravaDataFutura
        ? undefined
        : params.dataInicio || (modoEfetivo === 'hoje_para_frente' ? obterDataHojeBrasilYmd() : undefined);
    const dataFimEfetiva = ignorarTravaDataFutura ? undefined : params.dataFim;

    let idsEquipeDoProfissional: string[] = [];
    if (params.profissionalId) {
      try {
        const { data: alocsProf } = await supabase
          .from('agendamento_alocacoes_equipe')
          .select('agendamento_id')
          .eq('loja_id', params.lojaId)
          .eq('profissional_id', params.profissionalId)
          .eq('status_alocacao', 'alocado');
        idsEquipeDoProfissional = Array.from(
          new Set((alocsProf || []).map((r: any) => String(r.agendamento_id || '')).filter(Boolean))
        );
      } catch {
        idsEquipeDoProfissional = [];
      }
    }

    let idsPorDataExecucao: string[] = [];
    if (dataInicioEfetiva) {
      try {
        let qAlocData = supabase
          .from('agendamento_alocacoes_equipe')
          .select('agendamento_id')
          .eq('loja_id', params.lojaId)
          .neq('status_alocacao', 'cancelado');

        if (dataFimEfetiva && dataInicioEfetiva === dataFimEfetiva) {
          qAlocData = qAlocData.eq('data_execucao', dataInicioEfetiva);
        } else {
          qAlocData = qAlocData.gte('data_execucao', dataInicioEfetiva);
          if (dataFimEfetiva) {
            qAlocData = qAlocData.lte('data_execucao', dataFimEfetiva);
          }
        }

        const { data: alocsData } = await qAlocData;
        idsPorDataExecucao = Array.from(
          new Set((alocsData || []).map((r: any) => String(r.agendamento_id || '')).filter(Boolean))
        );
      } catch {
        idsPorDataExecucao = [];
      }
    }

    const aplicarFiltrosComuns = <T extends any>(q: T): T => {
      let queryBuilder: any = q;
      if (params.profissionalId) {
        if (idsEquipeDoProfissional.length > 0) {
          queryBuilder = queryBuilder.or(
            `profissional_id.eq.${params.profissionalId},id.in.(${idsEquipeDoProfissional.join(',')})`
          );
        } else {
          queryBuilder = queryBuilder.eq('profissional_id', params.profissionalId);
        }
      }

      if (params.status) {
        if (params.status === 'aguardando_alocacao_gerencia') {
          queryBuilder = queryBuilder
            .or('status_agendamento.eq.aguardando_alocacao_gerencia,requer_acao_gerencia.eq.true')
            .not('status_agendamento', 'in', '(cancelado,concluido,nao_compareceu)');
        } else {
          queryBuilder = queryBuilder.eq('status_agendamento', params.status);
        }
      } else if (modoEfetivo === 'hoje_para_frente') {
        if (params.incluirConcluidos === false) {
          queryBuilder = queryBuilder.not('status_agendamento', 'in', '(cancelado,concluido,nao_compareceu)');
        } else {
          queryBuilder = queryBuilder.not('status_agendamento', 'in', '(cancelado,nao_compareceu)');
        }
      }

      return queryBuilder as T;
    };

    let query = supabase
      .from('agendamentos_servicos')
      .select('*')
      .eq('loja_id', params.lojaId);

    if (dataInicioEfetiva && dataFimEfetiva && dataInicioEfetiva === dataFimEfetiva) {
      query = query.eq('data_agendamento', dataInicioEfetiva);
    } else {
      if (dataInicioEfetiva) query = query.gte('data_agendamento', dataInicioEfetiva);
      if (dataFimEfetiva) query = query.lte('data_agendamento', dataFimEfetiva);
    }

    query = aplicarFiltrosComuns(query);
    if (params.limite) query = query.limit(params.limite);

    const { data: rawData, error: rawError } = await query
      .order('data_agendamento', { ascending: !ignorarTravaDataFutura })
      .order('hora_inicio', { ascending: !ignorarTravaDataFutura });

    if (rawError) {
      const detalhe = [rawError.message, rawError.details, rawError.hint].filter(Boolean).join(' — ');
      console.error('[AgendamentoService] Erro ao consultar agendamentos_servicos:', rawError);
      throw new Error(`Falha ao consultar agendamentos no banco: ${detalhe}`);
    }

    const rawRows: Array<Record<string, unknown>> = [...((rawData || []) as Array<Record<string, unknown>>)];
    const idsJaCarregados = new Set(rawRows.map((r) => String(r.id || '')).filter(Boolean));

    // Visão "Hoje para frente": inclui agendamentos anteriores em aberto para ação da recepção
    const deveIncluirAtrasados =
      modoEfetivo === 'hoje_para_frente' &&
      !ignorarTravaDataFutura &&
      !dataFimEfetiva &&
      params.incluirAtrasadosEmAberto !== false &&
      Boolean(dataInicioEfetiva) &&
      (!params.status || STATUS_AGENDAMENTO_EM_ABERTO_ATRASO.includes(params.status));

    if (deveIncluirAtrasados && dataInicioEfetiva) {
      let queryAtrasados = supabase
        .from('agendamentos_servicos')
        .select('*')
        .eq('loja_id', params.lojaId)
        .lt('data_agendamento', dataInicioEfetiva)
        .in('status_agendamento', [...STATUS_AGENDAMENTO_EM_ABERTO_ATRASO]);

      queryAtrasados = aplicarFiltrosComuns(queryAtrasados);
      if (params.limite) queryAtrasados = queryAtrasados.limit(params.limite);

      const { data: atrasadosData, error: atrasadosErr } = await queryAtrasados
        .order('data_agendamento', { ascending: true })
        .order('hora_inicio', { ascending: true });

      if (atrasadosErr) {
        const detalhe = [atrasadosErr.message, atrasadosErr.details, atrasadosErr.hint]
          .filter(Boolean)
          .join(' — ');
        console.error('[AgendamentoService] Erro ao consultar agendamentos atrasados em aberto:', atrasadosErr);
        throw new Error(`Falha ao consultar agendamentos atrasados no banco: ${detalhe}`);
      }

      for (const row of (atrasadosData || []) as Array<Record<string, unknown>>) {
        const idRow = String(row.id || '');
        if (!idRow || idsJaCarregados.has(idRow)) continue;
        idsJaCarregados.add(idRow);
        rawRows.push(row);
      }
    }

    if (idsPorDataExecucao.length > 0) {
      const idsExtras = idsPorDataExecucao.filter((id) => !idsJaCarregados.has(id));
      if (idsExtras.length > 0) {
        let qExtras = supabase
          .from('agendamentos_servicos')
          .select('*')
          .eq('loja_id', params.lojaId)
          .in('id', idsExtras);
        qExtras = aplicarFiltrosComuns(qExtras);

        const { data: extrasData, error: extrasErr } = await qExtras;
        if (!extrasErr && extrasData && extrasData.length > 0) {
          for (const row of extrasData as Array<Record<string, unknown>>) {
            const idRow = String(row.id || '');
            if (!idRow || idsJaCarregados.has(idRow)) continue;
            idsJaCarregados.add(idRow);
            rawRows.push(row);
          }
        }
      }
    }

    if (rawRows.length === 0) {
      return [];
    }

    rawRows.sort((a, b) => {
      const dtCmp = String(a.data_agendamento || '').localeCompare(String(b.data_agendamento || ''));
      if (dtCmp !== 0) return ignorarTravaDataFutura ? -dtCmp : dtCmp;
      const hrCmp = String(a.hora_inicio || '').localeCompare(String(b.hora_inicio || ''));
      return ignorarTravaDataFutura ? -hrCmp : hrCmp;
    });

    const hidratadosBrutos = await this.hidratarAgendamentosEmMemoria(
      rawRows,
      params.lojaId
    );
    const agoraMs = Date.now();
    const hidratados = hidratadosBrutos.filter((ag) => {
      if (ag.status_agendamento !== 'pre_agendado') return true;
      if (!ag.expira_em) return true;
      const expMs = new Date(ag.expira_em).getTime();
      return Number.isFinite(expMs) && expMs > agoraMs;
    });
    const filtrarPedidosCancelados =
      params.status !== 'cancelado' && params.status !== 'nao_compareceu';
    const comPedidos = await this.anexarPedidosHibridosEmAgendamentos(hidratados, params.lojaId, {
      filtrarPedidosCancelados
    });

    if (modoEfetivo === 'hoje_para_frente' && !ignorarTravaDataFutura) {
      const agora = new Date();
      return [...comPedidos].sort((a, b) => compararAgendamentosPorPrioridadeCronologica(a, b, agora));
    }

    return comPedidos;
  },

  async anexarPedidosHibridosEmAgendamentos(
    lista: AgendamentoServico[],
    lojaId: string,
    opcoes?: { filtrarPedidosCancelados?: boolean }
  ): Promise<AgendamentoServico[]> {
    const filtrarPedidosCancelados = opcoes?.filtrarPedidosCancelados !== false;
    const pedidoIds = Array.from(
      new Set(lista.map((ag) => ag.pedido_id).filter((id): id is string => Boolean(id)))
    );
    if (pedidoIds.length === 0) return lista;

    try {
      const { data: pedidosData } = await supabase
        .from('pedidos')
        .select(
          'id, numero_pedido, levar_produto_no_atendimento, status, status_pagamento, valor_total, valor_pago, saldo_devedor, cliente_id, cliente_nome_avulso, cliente_telefone_avulso'
        )
        .eq('loja_id', lojaId)
        .in('id', pedidoIds);

      const pedidosMap = new Map<
        string,
        {
          id: string;
          numero_pedido: number;
          status?: string;
          status_pagamento?: string | null;
          valor_total?: number;
          valor_pago?: number;
          saldo_devedor?: number;
          cliente_id?: string | null;
          cliente_nome_avulso?: string | null;
          cliente_telefone_avulso?: string | null;
          levar_produto_no_atendimento?: boolean;
        }
      >();
      (pedidosData || []).forEach((p) => {
        pedidosMap.set(p.id, {
          id: p.id,
          numero_pedido: Number(p.numero_pedido || 0),
          status: p.status ? String(p.status) : undefined,
          status_pagamento: p.status_pagamento ? String(p.status_pagamento) : null,
          valor_total: p.valor_total !== undefined && p.valor_total !== null ? Number(p.valor_total) : undefined,
          valor_pago: p.valor_pago !== undefined && p.valor_pago !== null ? Number(p.valor_pago) : undefined,
          saldo_devedor: p.saldo_devedor !== undefined && p.saldo_devedor !== null ? Number(p.saldo_devedor) : undefined,
          cliente_id: p.cliente_id ? String(p.cliente_id) : null,
          cliente_nome_avulso: p.cliente_nome_avulso ? String(p.cliente_nome_avulso) : null,
          cliente_telefone_avulso: p.cliente_telefone_avulso ? String(p.cliente_telefone_avulso) : null,
          levar_produto_no_atendimento: Boolean(p.levar_produto_no_atendimento)
        });
      });

      const pedidoIdsElegiveis = Array.from(pedidosMap.values())
        .filter((p) => !filtrarPedidosCancelados || p.status !== 'cancelado')
        .map((p) => p.id);

      const itensPorPedido = new Map<
        string,
        Array<{ nome_produto: string; rotulo_variacao?: string | null; quantidade: number }>
      >();
      const servicosTotalPorPedido = new Map<string, number>();
      const produtosTotalPorPedido = new Map<string, number>();

      if (pedidoIdsElegiveis.length > 0) {
        const { data: itensData } = await supabase
          .from('itens_pedido')
          .select('pedido_id, nome_produto, rotulo_variacao, quantidade, tipo_item, subtotal, preco_venda_unitario')
          .eq('loja_id', lojaId)
          .in('pedido_id', pedidoIdsElegiveis);

        (itensData || []).forEach((it) => {
          const tipoItem = String(it.tipo_item || '').trim().toLowerCase();
          const qtd = Number(it.quantidade || 1);
          const valorItem =
            it.subtotal !== undefined && it.subtotal !== null
              ? Number(it.subtotal)
              : Number(it.preco_venda_unitario || 0) * qtd;

          if (tipoItem === 'servico') {
            servicosTotalPorPedido.set(
              it.pedido_id,
              (servicosTotalPorPedido.get(it.pedido_id) || 0) + valorItem
            );
          } else if (tipoItem === 'produto') {
            produtosTotalPorPedido.set(
              it.pedido_id,
              (produtosTotalPorPedido.get(it.pedido_id) || 0) + valorItem
            );
            const arr = itensPorPedido.get(it.pedido_id) || [];
            arr.push({
              nome_produto: it.nome_produto || 'Produto',
              rotulo_variacao: it.rotulo_variacao || null,
              quantidade: qtd
            });
            itensPorPedido.set(it.pedido_id, arr);
          }
        });
      }

      const listaFiltrada = filtrarPedidosCancelados
        ? lista.filter((ag) => {
            if (!ag.pedido_id) return true;
            const ped = pedidosMap.get(ag.pedido_id);
            return ped?.status !== 'cancelado';
          })
        : lista;

      return listaFiltrada.map((ag) => {
        if (!ag.pedido_id) return ag;
        const ped = pedidosMap.get(ag.pedido_id) || null;
        const itensFisicos = itensPorPedido.get(ag.pedido_id) || [];
        return {
          ...ag,
          pedido: ped
            ? {
                ...ped,
                valor_servicos: servicosTotalPorPedido.has(ag.pedido_id)
                  ? Number((servicosTotalPorPedido.get(ag.pedido_id) || 0).toFixed(2))
                  : undefined,
                valor_produtos: produtosTotalPorPedido.has(ag.pedido_id)
                  ? Number((produtosTotalPorPedido.get(ag.pedido_id) || 0).toFixed(2))
                  : undefined
              }
            : null,
          itens_fisicos_levar: itensFisicos
        };
      });
    } catch {
      return lista;
    }
  },

  async filtrarAgendamentosSemPedidoCancelado(
    lista: AgendamentoServico[],
    lojaId: string
  ): Promise<AgendamentoServico[]> {
    const ativos = (lista || []).filter(
      (ag) =>
        ag.status_agendamento !== 'cancelado' &&
        ag.status_agendamento !== 'nao_compareceu'
    );
    if (ativos.length === 0) return [];

    const pedidoIds = Array.from(
      new Set(ativos.map((ag) => ag.pedido_id).filter((id): id is string => Boolean(id)))
    );
    if (pedidoIds.length === 0) return ativos;

    try {
      const { data: pedidosCancelados, error } = await supabase
        .from('pedidos')
        .select('id, status')
        .eq('loja_id', lojaId)
        .in('id', pedidoIds)
        .eq('status', 'cancelado');

      if (error || !pedidosCancelados || pedidosCancelados.length === 0) {
        return ativos;
      }

      const idsCancelados = new Set(pedidosCancelados.map((p) => String(p.id)));
      return ativos.filter((ag) => !ag.pedido_id || !idsCancelados.has(ag.pedido_id));
    } catch {
      return ativos;
    }
  },

  /**
   * 7. Altera o status operacional de um agendamento
   */
  async alterarStatusAgendamento(
    lojaId: string,
    agendamentoId: string,
    novoStatus: StatusAgendamento,
    motivo?: string,
    opcoes?: {
      pedidoId?: string | null;
      modoAtendimento?: string | null;
      comboMultiDias?: boolean;
    }
  ): Promise<void> {
    const agoraIso = new Date().toISOString();
    const updates: Record<string, any> = {
      status_agendamento: novoStatus,
      atualizado_em: agoraIso
    };

    if (novoStatus === 'confirmado') {
      updates.confirmado_pelo_cliente_em = agoraIso;
    } else if (novoStatus === 'cancelado') {
      updates.cancelado_em = agoraIso;
      updates.motivo_cancelamento = motivo || 'Cancelado pelo operador no painel';
    }

    const { error } = await supabase
      .from('agendamentos_servicos')
      .update(updates)
      .eq('id', agendamentoId)
      .eq('loja_id', lojaId);

    if (error) {
      throw error;
    }

    // Tarefas secundárias executadas em segundo plano (não bloqueiam resposta visual do botão)
    const executarTarefasSecundarias = async () => {
      const deveAtualizarAlocacoes =
        (novoStatus === 'cancelado' || novoStatus === 'concluido') &&
        !(opcoes?.modoAtendimento === 'individual' && !opcoes?.comboMultiDias);

      const atualizarAlocacoes = async () => {
        if (!deveAtualizarAlocacoes) return;
        try {
          const { error: errAloc } = await supabase
            .from('agendamento_alocacoes_equipe')
            .update({ status_alocacao: novoStatus })
            .eq('loja_id', lojaId)
            .eq('agendamento_id', agendamentoId);
          if (errAloc) {
            logger.warn(
              'agendamentoService',
              'alterarStatusAgendamento:atualizar_alocacoes',
              'Aviso ao sincronizar status das alocações de equipe em segundo plano.',
              {
                loja_id: lojaId,
                codigo_erro: errAloc.code || 'aloc_sync_error'
              }
            );
          }
        } catch (errAloc) {
          logger.warn(
            'agendamentoService',
            'alterarStatusAgendamento:atualizar_alocacoes',
            'Aviso ao sincronizar status das alocações de equipe em segundo plano.',
            {
              loja_id: lojaId,
              codigo_erro: errAloc instanceof Error ? errAloc.name : 'aloc_sync_error'
            }
          );
        }
      };

      const sincronizarPedidoInicio = async () => {
        if (novoStatus !== 'em_atendimento') return;
        try {
          let pedidoId: string | null =
            opcoes?.pedidoId !== undefined ? opcoes.pedidoId : null;

          if (opcoes?.pedidoId === undefined) {
            const { data: agRef, error: errAgRef } = await supabase
              .from('agendamentos_servicos')
              .select('pedido_id')
              .eq('id', agendamentoId)
              .eq('loja_id', lojaId)
              .maybeSingle();

            if (errAgRef) throw errAgRef;
            pedidoId = agRef?.pedido_id ? String(agRef.pedido_id) : null;
          }

          if (!pedidoId) return;

          const { data: pedidoVinculado, error: errPed } = await supabase
            .from('pedidos')
            .select('id, status')
            .eq('id', pedidoId)
            .eq('loja_id', lojaId)
            .maybeSingle();

          if (errPed) throw errPed;

          if (pedidoVinculado?.status === 'pendente') {
            const { error: errUpdPed } = await supabase
              .from('pedidos')
              .update({
                status: 'confirmado',
                atualizado_em: new Date().toISOString()
              })
              .eq('id', pedidoId)
              .eq('loja_id', lojaId)
              .eq('status', 'pendente');

            if (errUpdPed) throw errUpdPed;
          }
        } catch (errSync) {
          logger.warn(
            'agendamentoService',
            'alterarStatusAgendamento:sincronizar_pedido_inicio',
            'Aviso ao promover pedido vinculado de pendente para confirmado ao iniciar atendimento.',
            {
              loja_id: lojaId,
              codigo_erro: errSync instanceof Error ? errSync.name : 'sync_error'
            }
          );
        }
      };

      const sincronizarPedidoConclusao = async () => {
        if (novoStatus !== 'concluido') return;
        try {
          let pedidoId: string | null =
            opcoes?.pedidoId !== undefined ? opcoes.pedidoId : null;

          if (opcoes?.pedidoId === undefined) {
            const { data: agRef, error: errAgRef } = await supabase
              .from('agendamentos_servicos')
              .select('pedido_id')
              .eq('id', agendamentoId)
              .eq('loja_id', lojaId)
              .maybeSingle();

            if (errAgRef) throw errAgRef;
            pedidoId = agRef?.pedido_id ? String(agRef.pedido_id) : null;
          }

          if (!pedidoId) return;

          const [pedidoRes, agsRes] = await Promise.all([
            supabase
              .from('pedidos')
              .select('id, status, status_pagamento')
              .eq('id', pedidoId)
              .eq('loja_id', lojaId)
              .maybeSingle(),
            supabase
              .from('agendamentos_servicos')
              .select('id, status_agendamento, expira_em')
              .eq('pedido_id', pedidoId)
              .eq('loja_id', lojaId)
          ]);

          const pedidoVinculado = pedidoRes.data;
          const agsDoPedido = agsRes.data;

          if (!pedidoVinculado || pedidoVinculado.status === 'cancelado') return;

          const agoraMs = Date.now();
          const relevantes = (agsDoPedido || []).filter((ag: any) => {
            if (ag.status_agendamento === 'cancelado') return false;
            if (ag.status_agendamento === 'pre_agendado' && ag.expira_em) {
              const expMs = new Date(ag.expira_em).getTime();
              if (Number.isFinite(expMs) && expMs <= agoraMs) return false;
            }
            return true;
          });

          const todosConcluidos =
            relevantes.length > 0 &&
            relevantes.every((ag: any) => ag.status_agendamento === 'concluido');

          if (!todosConcluidos) return;

          const statusPag = String(pedidoVinculado.status_pagamento || '').toLowerCase();
          const statusPedidoDestino = statusPag === 'pago' ? 'concluido' : 'confirmado';
          if (pedidoVinculado.status !== statusPedidoDestino) {
            await supabase
              .from('pedidos')
              .update({
                status: statusPedidoDestino,
                atualizado_em: new Date().toISOString()
              })
              .eq('id', pedidoId)
              .eq('loja_id', lojaId);

            await EstoquePedidoService.baixarEstoquePedido({
              pedidoId,
              lojaId,
              usuarioId: null
            });
          }
        } catch (errSync) {
          logger.warn(
            'agendamentoService',
            'alterarStatusAgendamento:sincronizar_pedido',
            'Aviso ao sincronizar status do pedido após conclusão na agenda.',
            {
              loja_id: lojaId,
              codigo_erro: errSync instanceof Error ? errSync.name : 'sync_error'
            }
          );
        }
      };

      await Promise.allSettled([
        atualizarAlocacoes(),
        sincronizarPedidoInicio(),
        sincronizarPedidoConclusao()
      ]);
    };

    void executarTarefasSecundarias();
  },

  /**
   * 8. Remarcação de agendamento pela retaguarda da loja
   */
  async remarcarAgendamento(
    lojaId: string,
    agendamentoId: string,
    novaData: string,
    novaHoraInicio: string,
    novoProfissionalId?: string,
    motivo?: string
  ): Promise<void> {
    // 1. Obter agendamento atual
    const { data: atual, error: buscaErr } = await supabase
      .from('agendamentos_servicos')
      .select('*, produto:produtos(duracao_estimada_minutos)')
      .eq('id', agendamentoId)
      .eq('loja_id', lojaId)
      .single();

    if (buscaErr || !atual) {
      throw new Error('Agendamento não encontrado para remarcação.');
    }

    const duracao = atual.duracao_minutos || atual.produto?.duracao_estimada_minutos || 30;
    const horaInicioCurta = (novaHoraInicio || '').slice(0, 5);
    const inicioMin = timeStringToMinutes(horaInicioCurta);
    const fimMin = inicioMin + duracao;
    const novaHoraFim = minutesToTimeString(fimMin);

    const novaDataHoraInicio = new Date(`${novaData}T${horaInicioCurta}:00-03:00`).toISOString();
    const novaDataHoraFim = new Date(`${novaData}T${novaHoraFim}:00-03:00`).toISOString();
    const profissionalEfetivo = novoProfissionalId || atual.profissional_id;
    const agoraIso = new Date().toISOString();

    const validacaoConflitoCliente = await this.validarConflitosAgendaCliente({
      lojaId,
      produtoId: atual.produto_id,
      dataAgendamento: novaData,
      horaInicio: horaInicioCurta,
      horaFim: novaHoraFim,
      clienteId: atual.cliente_id || null,
      clienteWhatsapp: atual.cliente_whatsapp || null,
      ignorarAgendamentoId: agendamentoId
    });
    if (validacaoConflitoCliente.conflito) {
      throw new Error(validacaoConflitoCliente.mensagem || 'Conflito de horário na agenda do cliente.');
    }

    const { error } = await supabase
      .from('agendamentos_servicos')
      .update({
        data_hora_anterior: atual.data_hora_inicio,
        data_agendamento: novaData,
        hora_inicio: horaInicioCurta,
        hora_fim: novaHoraFim,
        data_hora_inicio: novaDataHoraInicio,
        data_hora_fim: novaDataHoraFim,
        profissional_id: profissionalEfetivo,
        qtd_remarcacoes: (atual.qtd_remarcacoes || 0) + 1,
        remarcado_em: agoraIso,
        status_agendamento: 'agendado',
        confirmado_pelo_cliente_em: null,
        lembrete_enviado: false,
        lembrete_enviado_em: null,
        observacoes: motivo
          ? `${atual.observacoes || ''}\n[Remarcado pelo painel]: ${motivo}`.trim()
          : atual.observacoes,
        atualizado_em: agoraIso
      })
      .eq('id', agendamentoId)
      .eq('loja_id', lojaId);

    if (error) {
      throw error;
    }

    // Garante ausência de duplicidade ativa para o mesmo item de pedido
    if (atual.pedido_id && atual.item_pedido_id) {
      await supabase
        .from('agendamentos_servicos')
        .update({
          status_agendamento: 'cancelado',
          cancelado_em: agoraIso,
          motivo_cancelamento: 'Remarcado para novo horário',
          atualizado_em: agoraIso
        })
        .eq('loja_id', lojaId)
        .eq('pedido_id', atual.pedido_id)
        .eq('item_pedido_id', atual.item_pedido_id)
        .neq('id', agendamentoId)
        .neq('status_agendamento', 'cancelado');
    }
  },

  /**
   * 9. Gera mensagem estruturada em pt-BR para envio no WhatsApp com link público do cliente
   */
  gerarMensagemWhatsappAgendamento(
    agendamento: AgendamentoServico,
    loja: Loja,
    tipo: 'confirmacao_criacao' | 'lembrete',
    urlBaseOverride?: string
  ): string {
    const temEtapasCombo =
      Boolean(agendamento.combo_multi_dias) ||
      (agendamento.alocacoes_equipe?.length || 0) > 0;

    if (temEtapasCombo) {
      return this.gerarMensagemWhatsappAgendaComboConfirmada(
        agendamento,
        loja,
        tipo === 'lembrete' ? 'lembrete' : 'confirmacao',
        urlBaseOverride
      );
    }

    const nomeLoja = loja.nome_fantasia || 'Nossa Loja';
    const dataFormatada = formatarDataPtBr(agendamento.data_agendamento);
    const nomeServico = agendamento.produto?.nome || 'Serviço Agendado';
    const nomeProfissional =
      agendamento.profissional?.nome_completo ||
      (agendamento.modo_atendimento === 'equipe' ? 'Equipe Especializada' : 'Profissional Designado');
    const horaInicioFmt = (agendamento.hora_inicio || '').slice(0, 5);
    const horaFimFmt = (agendamento.hora_fim || '').slice(0, 5);
    const blocoDataEvento = agendamento.data_evento
      ? `\n🎉 *Data do Evento:* ${formatarDataPtBr(agendamento.data_evento)}${
          agendamento.hora_evento ? ` às ${String(agendamento.hora_evento).slice(0, 5)}` : ''
        }`
      : '';
    const urlBase = (urlBaseOverride || obterUrlBasePublica()).replace(/\/+$/, '');
    const linkPublico = `${urlBase}/confirmar-agendamento/${agendamento.token_confirmacao}`;
    const localTexto = agendamento.modalidade_local === 'externo'
      ? (agendamento.endereco_prestacao_snapshot ? `No seu endereço: ${agendamento.endereco_prestacao_snapshot}` : 'No seu endereço')
      : `Na nossa loja: ${loja.endereco_logradouro || ''} ${loja.endereco_numero || ''}`.trim();

    if (tipo === 'confirmacao_criacao') {
      return `✨ *Agendamento Confirmado - ${nomeLoja}*

Olá, *${agendamento.cliente_nome}*! Seu horário foi reservado com sucesso:${blocoDataEvento}

📅 *Data:* ${dataFormatada}
⏰ *Horário:* ${horaInicioFmt} às ${horaFimFmt}
✂️ *Serviço:* ${nomeServico}
👤 *Profissional:* ${nomeProfissional}
📍 *Local:* ${localTexto}

📲 *Gerencie seu agendamento (Confirmar / Remarcar / Cancelar):*
${linkPublico}

Agradecemos a sua preferência! Caso precise de qualquer ajuste, estamos à disposição.`.trim();
    }

    const agora = new Date();
    const hojeStr = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
    const ehHoje = agendamento.data_agendamento === hojeStr;
    const saudacaoLembrete = ehHoje
      ? `Olá, *${agendamento.cliente_nome}*! Lembrando que você tem um atendimento agendado:`
      : `Olá, *${agendamento.cliente_nome}*! Lembrando que você tem um atendimento agendado para amanhã:`;

    return `⏰ *Lembrete de Agendamento - ${nomeLoja}*

${saudacaoLembrete}${blocoDataEvento}

📅 *Data:* ${dataFormatada}
⏰ *Horário:* ${horaInicioFmt} às ${horaFimFmt}
✂️ *Serviço:* ${nomeServico}
👤 *Profissional:* ${nomeProfissional}
📍 *Local:* ${localTexto}

Por favor, confirme ou remarque seu atendimento pelo link abaixo:
${linkPublico}

Esperamos por você!`.trim();
  },

  /**
   * 10. Carrega detalhes do agendamento para a página pública do cliente via token opaco
   * Utiliza a RPC pública `obter_agendamento_por_token_publico` com fallback resiliente
   * de leitura direta nas tabelas caso a RPC falhe.
   */
  async obterAgendamentoPorTokenPublico(token: string): Promise<AgendamentoPublicoDetalhes | null> {
    const tokenLimpo = token?.trim();
    if (!tokenLimpo) return null;

    const carregarEtapasPublicas = async (agId?: string, lojaIdFallback?: string): Promise<AlocacaoPublicaEtapa[]> => {
      try {
        const { data: etRpc, error: etErr } = await supabase.rpc('obter_alocacoes_agendamento_publico', {
          p_token: tokenLimpo
        });
        if (!etErr && Array.isArray(etRpc)) {
          return etRpc as AlocacaoPublicaEtapa[];
        }
      } catch {
        // Fallback direto abaixo
      }

      if (!agId || !lojaIdFallback) return [];
      try {
        const { data: alocsDir } = await supabase
          .from('agendamento_alocacoes_equipe')
          .select('id, etapa_id, profissional_id, data_execucao, dias_antecedencia, data_hora_inicio, data_hora_fim, status_alocacao')
          .eq('loja_id', lojaIdFallback)
          .eq('agendamento_id', agId)
          .order('data_hora_inicio', { ascending: true });

        if (!Array.isArray(alocsDir) || alocsDir.length === 0) return [];
        const etIds = Array.from(new Set(alocsDir.map((r: any) => String(r.etapa_id || '')).filter(Boolean)));
        const profIds = Array.from(new Set(alocsDir.map((r: any) => String(r.profissional_id || '')).filter(Boolean)));

        const [etsRes, profsRes] = await Promise.all([
          etIds.length > 0
            ? supabase.from('servico_etapas_equipe').select('id, nome_etapa, ordem, duracao_minutos').eq('loja_id', lojaIdFallback).in('id', etIds)
            : Promise.resolve({ data: [] }),
          profIds.length > 0
            ? supabase.from('usuarios_loja').select('id, nome_completo').eq('loja_id', lojaIdFallback).in('id', profIds)
            : Promise.resolve({ data: [] })
        ]);

        const etMap = new Map<string, any>((etsRes.data || []).map((e: any) => [e.id, e]));
        const pfMap = new Map<string, any>((profsRes.data || []).map((p: any) => [p.id, p]));

        return alocsDir.map((r: any) => {
          const et = etMap.get(r.etapa_id);
          const pf = r.profissional_id ? pfMap.get(r.profissional_id) : null;
          return {
            alocacao_id: r.id,
            agendamento_id: agId,
            etapa_id: r.etapa_id,
            nome_etapa: et?.nome_etapa || 'Etapa',
            ordem: Number(et?.ordem || 1),
            duracao_minutos: Number(et?.duracao_minutos || 30),
            dias_antecedencia: Number(r.dias_antecedencia || 0),
            data_execucao: r.data_execucao || extrairDataExecucaoDeAlocacao(r.data_hora_inicio, null),
            data_hora_inicio: r.data_hora_inicio,
            data_hora_fim: r.data_hora_fim,
            status_alocacao: r.status_alocacao,
            profissional_id: r.profissional_id || null,
            profissional_nome: pf?.nome_completo || null
          };
        });
      } catch {
        return [];
      }
    };

    const { data, error } = await supabase.rpc('obter_agendamento_por_token_publico', {
      p_token: tokenLimpo
    });

    if (!error && data && (!Array.isArray(data) || data.length > 0)) {
      const registro = (Array.isArray(data) ? data[0] : data) as AgendamentoPublicoDetalhes & {
        servico_nome?: string;
        duracao_estimada_minutos?: number;
      };
      const alocacoesPublicas = await carregarEtapasPublicas(registro.id, registro.loja_id);
      return {
        ...registro,
        produto_nome: registro.produto_nome || registro.servico_nome || 'Serviço Agendado',
        duracao_minutos: Number(registro.duracao_minutos || registro.duracao_estimada_minutos || 30),
        alocacoes_equipe: alocacoesPublicas
      };
    }

    if (error) {
      logger.warn(
        'agendamentoService',
        'obterAgendamentoPorTokenPublico:rpc_fallback',
        'RPC obter_agendamento_por_token_publico falhou; ativando fallback direto por token.',
        { codigo_erro: error.code || null }
      );
    }

    // Fallback seguro de leitura direta por token_confirmacao
    try {
      const { data: agRaw, error: agErr } = await supabase
        .from('agendamentos_servicos')
        .select('*')
        .eq('token_confirmacao', tokenLimpo)
        .maybeSingle();

      if (agErr || !agRaw) {
        return null;
      }

      const [lojaRes, prodRes, profRes, vinculoRes, alocacoesPublicas] = await Promise.all([
        supabase
          .from('lojas')
          .select('id, nome_fantasia, whatsapp, slug_catalogo, url_logo, cor_primaria, endereco_logradouro, endereco_numero, endereco_bairro, endereco_cidade, endereco_estado, limite_remarcacoes_cliente, antecedencia_minima_remarcacao_horas')
          .eq('id', agRaw.loja_id)
          .maybeSingle(),
        supabase
          .from('produtos')
          .select('id, nome, duracao_estimada_minutos, preco_venda_varejo')
          .eq('id', agRaw.produto_id)
          .eq('loja_id', agRaw.loja_id)
          .maybeSingle(),
        supabase
          .from('usuarios_loja')
          .select('id, nome_completo, especialidade_cargo')
          .eq('id', agRaw.profissional_id)
          .eq('loja_id', agRaw.loja_id)
          .maybeSingle(),
        supabase
          .from('servico_profissionais')
          .select('duracao_customizada_minutos')
          .eq('loja_id', agRaw.loja_id)
          .eq('produto_id', agRaw.produto_id)
          .eq('usuario_id', agRaw.profissional_id)
          .eq('ativo', true)
          .maybeSingle(),
        carregarEtapasPublicas(agRaw.id, agRaw.loja_id)
      ]);

      const lojaRow = lojaRes.data;
      const prodRow = prodRes.data;
      const profRow = profRes.data;
      const duracao = Number(
        vinculoRes.data?.duracao_customizada_minutos ||
          prodRow?.duracao_estimada_minutos ||
          30
      );
      const enderecoCompleto = [
        lojaRow?.endereco_logradouro,
        lojaRow?.endereco_numero,
        lojaRow?.endereco_bairro,
        lojaRow?.endereco_cidade,
        lojaRow?.endereco_estado
      ]
        .filter((parte): parte is string => typeof parte === 'string' && parte.trim().length > 0)
        .join(', ');

      const resultadoFallback: AgendamentoPublicoDetalhes & {
        loja_logo?: string | null;
        cor_primaria?: string | null;
        endereco_completo?: string | null;
        servico_nome?: string;
        duracao_estimada_minutos?: number;
      } = {
        id: agRaw.id,
        loja_id: agRaw.loja_id,
        loja_nome: lojaRow?.nome_fantasia || 'Loja',
        loja_whatsapp: lojaRow?.whatsapp || '',
        loja_slug: lojaRow?.slug_catalogo || '',
        loja_logo: lojaRow?.url_logo || null,
        cor_primaria: lojaRow?.cor_primaria || null,
        endereco_completo: enderecoCompleto || null,
        pedido_id: agRaw.pedido_id || null,
        produto_id: agRaw.produto_id,
        produto_nome: prodRow?.nome || 'Serviço Agendado',
        servico_nome: prodRow?.nome || 'Serviço Agendado',
        duracao_minutos: duracao,
        duracao_estimada_minutos: duracao,
        preco_venda_varejo: Number(prodRow?.preco_venda_varejo || 0),
        profissional_id: agRaw.profissional_id,
        profissional_nome: profRow?.nome_completo || 'Profissional',
        especialidade_cargo: profRow?.especialidade_cargo || null,
        modo_atendimento: agRaw.modo_atendimento || 'individual',
        combo_multi_dias: Boolean(agRaw.combo_multi_dias) || alocacoesPublicas.length > 1,
        requer_acao_gerencia: Boolean(agRaw.requer_acao_gerencia),
        cliente_id: agRaw.cliente_id || null,
        cliente_nome: agRaw.cliente_nome,
        cliente_whatsapp: agRaw.cliente_whatsapp,
        data_agendamento: agRaw.data_agendamento,
        data_evento: agRaw.data_evento || null,
        hora_evento: agRaw.hora_evento || null,
        hora_inicio: agRaw.hora_inicio,
        hora_fim: agRaw.hora_fim,
        data_hora_inicio: agRaw.data_hora_inicio,
        data_hora_fim: agRaw.data_hora_fim,
        modalidade_local: agRaw.modalidade_local,
        endereco_prestacao_snapshot: agRaw.endereco_prestacao_snapshot || null,
        status_agendamento: agRaw.status_agendamento,
        token_confirmacao: agRaw.token_confirmacao,
        lembrete_enviado: Boolean(agRaw.lembrete_enviado),
        confirmado_pelo_cliente_em: agRaw.confirmado_pelo_cliente_em || null,
        cancelado_em: agRaw.cancelado_em || null,
        motivo_cancelamento: agRaw.motivo_cancelamento || null,
        qtd_remarcacoes: Number(agRaw.qtd_remarcacoes || 0),
        limite_remarcacoes_cliente: Number(lojaRow?.limite_remarcacoes_cliente ?? 2),
        antecedencia_minima_remarcacao_horas: Number(lojaRow?.antecedencia_minima_remarcacao_horas ?? 2),
        data_hora_anterior: agRaw.data_hora_anterior || null,
        remarcado_em: agRaw.remarcado_em || null,
        observacoes: agRaw.observacoes || null,
        criado_em: agRaw.criado_em,
        alocacoes_equipe: alocacoesPublicas
      };

      return resultadoFallback;
    } catch {
      return null;
    }
  },

  /**
   * 10B. Lista todos os serviços agendados vinculados ao mesmo pedido ao abrir qualquer token público
   */
  async obterAgendamentosDoPedidoPorTokenPublico(token: string): Promise<AgendamentoPublicoDetalhes[]> {
    const tokenLimpo = token?.trim();
    if (!tokenLimpo) return [];

    const carregarEtapasPorAgendamento = async (
      agToken: string,
      agId?: string,
      lojaIdFallback?: string
    ): Promise<AlocacaoPublicaEtapa[]> => {
      try {
        const { data: etRpc, error: etErr } = await supabase.rpc('obter_alocacoes_agendamento_publico', {
          p_token: agToken
        });
        if (!etErr && Array.isArray(etRpc)) {
          return etRpc as AlocacaoPublicaEtapa[];
        }
      } catch {
        // Fallback direto abaixo
      }

      if (!agId || !lojaIdFallback) return [];
      try {
        const { data: alocsDir } = await supabase
          .from('agendamento_alocacoes_equipe')
          .select('id, etapa_id, profissional_id, data_execucao, dias_antecedencia, data_hora_inicio, data_hora_fim, status_alocacao')
          .eq('loja_id', lojaIdFallback)
          .eq('agendamento_id', agId)
          .order('data_hora_inicio', { ascending: true });

        if (!Array.isArray(alocsDir) || alocsDir.length === 0) return [];
        const etIds = Array.from(new Set(alocsDir.map((r: any) => String(r.etapa_id || '')).filter(Boolean)));
        const profIds = Array.from(new Set(alocsDir.map((r: any) => String(r.profissional_id || '')).filter(Boolean)));

        const [etsRes, profsRes] = await Promise.all([
          etIds.length > 0
            ? supabase.from('servico_etapas_equipe').select('id, nome_etapa, ordem, duracao_minutos').eq('loja_id', lojaIdFallback).in('id', etIds)
            : Promise.resolve({ data: [] }),
          profIds.length > 0
            ? supabase.from('usuarios_loja').select('id, nome_completo').eq('loja_id', lojaIdFallback).in('id', profIds)
            : Promise.resolve({ data: [] })
        ]);

        const etMap = new Map<string, any>((etsRes.data || []).map((e: any) => [e.id, e]));
        const pfMap = new Map<string, any>((profsRes.data || []).map((p: any) => [p.id, p]));

        return alocsDir.map((r: any) => {
          const et = etMap.get(r.etapa_id);
          const pf = r.profissional_id ? pfMap.get(r.profissional_id) : null;
          return {
            alocacao_id: r.id,
            agendamento_id: agId,
            etapa_id: r.etapa_id,
            nome_etapa: et?.nome_etapa || 'Etapa',
            ordem: Number(et?.ordem || 1),
            duracao_minutos: Number(et?.duracao_minutos || 30),
            dias_antecedencia: Number(r.dias_antecedencia || 0),
            data_execucao: r.data_execucao || extrairDataExecucaoDeAlocacao(r.data_hora_inicio, null),
            data_hora_inicio: r.data_hora_inicio,
            data_hora_fim: r.data_hora_fim,
            status_alocacao: r.status_alocacao,
            profissional_id: r.profissional_id || null,
            profissional_nome: pf?.nome_completo || null
          };
        });
      } catch {
        return [];
      }
    };

    const { data, error } = await supabase.rpc('obter_agendamento_por_token_publico', {
      p_token: tokenLimpo
    });

    if (!error && Array.isArray(data) && data.length > 0) {
      const lista = await Promise.all(
        (data as Array<AgendamentoPublicoDetalhes & { servico_nome?: string; duracao_estimada_minutos?: number }>).map(
          async (registro) => {
            const alocacoesPublicas = await carregarEtapasPorAgendamento(
              registro.token_confirmacao || tokenLimpo,
              registro.id,
              registro.loja_id
            );
            return {
              ...registro,
              produto_nome: registro.produto_nome || registro.servico_nome || 'Serviço Agendado',
              duracao_minutos: Number(registro.duracao_minutos || registro.duracao_estimada_minutos || 30),
              alocacoes_equipe: alocacoesPublicas
            };
          }
        )
      );
      return lista;
    }

    const unico = await this.obterAgendamentoPorTokenPublico(tokenLimpo);
    if (!unico) return [];
    if (!unico.pedido_id) return [unico];

    try {
      const { data: irmaosRaw } = await supabase
        .from('agendamentos_servicos')
        .select('token_confirmacao')
        .eq('loja_id', unico.loja_id)
        .eq('pedido_id', unico.pedido_id)
        .order('data_agendamento', { ascending: true })
        .order('hora_inicio', { ascending: true });

      const tokens = Array.from(
        new Set((irmaosRaw || []).map((r: any) => String(r.token_confirmacao || '')).filter(Boolean))
      );
      if (tokens.length <= 1) return [unico];

      const detalhes = await Promise.all(
        tokens.map((t) => (t === tokenLimpo ? Promise.resolve(unico) : this.obterAgendamentoPorTokenPublico(t)))
      );
      const validos = detalhes.filter((d): d is AgendamentoPublicoDetalhes => Boolean(d));
      return validos.length > 0 ? validos : [unico];
    } catch {
      return [unico];
    }
  },

  /**
   * 11. Processa ação pública do cliente (confirmar presença, solicitar cancelamento ou remarcar)
   */
  async processarAcaoCliente(params: ParametrosProcessarAcaoAgendamento): Promise<ResultadoAcaoAgendamento> {
    const { data, error } = await supabase.rpc('processar_acao_cliente_agendamento', {
      p_token: params.p_token,
      p_acao: params.p_acao,
      p_nova_data: params.p_nova_data || null,
      p_nova_hora_inicio: params.p_nova_hora_inicio || null,
      p_novo_profissional_id: params.p_novo_profissional_id || null,
      p_motivo: params.p_motivo || null
    });

    if (error) {
      throw error;
    }

    return data as ResultadoAcaoAgendamento;
  },

  /**
   * 12. Obtém a lista de agendamentos pendentes de envio de lembrete dentro da janela configurada da loja
   */
  async obterLembretesPendentesLoja(lojaId: string): Promise<AgendamentoServico[]> {
    if (!lojaId) return [];

    let horasAntecedencia = 24;
    try {
      const { data: loja } = await supabase
        .from('lojas')
        .select('antecedencia_lembrete_horas')
        .eq('id', lojaId)
        .maybeSingle();

      if (loja?.antecedencia_lembrete_horas) {
        horasAntecedencia = loja.antecedencia_lembrete_horas;
      }
    } catch {
      horasAntecedencia = 24;
    }

    const agora = new Date();
    const limiteHoras = new Date(agora.getTime() + horasAntecedencia * 60 * 60 * 1000);

    const aplicarFiltros = (query: any) => {
      return query
        .eq('loja_id', lojaId)
        .in('status_agendamento', ['agendado', 'confirmado'])
        .not('status_agendamento', 'in', '(cancelado,nao_compareceu)')
        .eq('lembrete_enviado', false)
        .gte('data_hora_inicio', agora.toISOString())
        .lte('data_hora_inicio', limiteHoras.toISOString())
        .order('data_hora_inicio', { ascending: true });
    };

    // 1. Tenta consulta nomeada com foreign key explícita
    try {
      const { data, error } = await aplicarFiltros(
        supabase
          .from('agendamentos_servicos')
          .select(`
            *,
            produto:produtos(id, nome, preco_venda_varejo),
            profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(id, nome_completo, especialidade_cargo, whatsapp_atendimento, url_foto, mini_curriculo, curriculo_aprovado)
          `)
      );

      if (!error && Array.isArray(data)) {
        return await this.filtrarAgendamentosSemPedidoCancelado(
          data as unknown as AgendamentoServico[],
          lojaId
        );
      }
    } catch {
      // Falha no join explícito por nome de constraint, tenta fallback
    }

    // 2. Tenta com foreign key direta de coluna (!profissional_id)
    try {
      const { data, error } = await aplicarFiltros(
        supabase
          .from('agendamentos_servicos')
          .select(`
            *,
            produto:produtos(id, nome, preco_venda_varejo),
            profissional:usuarios_loja!profissional_id(id, nome_completo, especialidade_cargo, whatsapp_atendimento, url_foto, mini_curriculo, curriculo_aprovado)
          `)
      );

      if (!error && Array.isArray(data)) {
        return await this.filtrarAgendamentosSemPedidoCancelado(
          data as unknown as AgendamentoServico[],
          lojaId
        );
      }
    } catch {
      // Prossegue para fallback resiliente em memória
    }

    // 3. Fallback limpo sem join + hidratação em memória garantida
    try {
      const { data: rawData, error: rawError } = await aplicarFiltros(
        supabase
          .from('agendamentos_servicos')
          .select('*')
      );

      if (rawError || !rawData || rawData.length === 0) {
        return [];
      }

      const hidratados = await this.hidratarAgendamentosEmMemoria(
        rawData as Array<Record<string, unknown>>,
        lojaId
      );
      return await this.filtrarAgendamentosSemPedidoCancelado(hidratados, lojaId);
    } catch {
      return [];
    }
  },

  /**
   * 13. Marca manualmente um lembrete como enviado
   */
  async marcarLembreteComoEnviado(lojaId: string, agendamentoId: string): Promise<void> {
    const { error } = await supabase
      .from('agendamentos_servicos')
      .update({
        lembrete_enviado: true,
        lembrete_enviado_em: new Date().toISOString(),
        atualizado_em: new Date().toISOString()
      })
      .eq('id', agendamentoId)
      .eq('loja_id', lojaId);

    if (error) throw error;
  },

  /**
   * 14. Processa em lote ou sob demanda a régua de lembretes via WhatsApp
   */
  async processarLembretesPendentesLoja(lojaId: string): Promise<{
    totalEncontrados: number;
    totalDisparados: number;
    itensManuais: Array<{ agendamento: AgendamentoServico; manualUrl: string }>;
    erros: string[];
  }> {
    if (!lojaId) {
      return { totalEncontrados: 0, totalDisparados: 0, itensManuais: [], erros: ['Loja não informada'] };
    }

    // 1. Carrega dados completos da loja
    const { data: loja, error: erroLoja } = await supabase
      .from('lojas')
      .select('*')
      .eq('id', lojaId)
      .single();

    if (erroLoja || !loja) {
      return { totalEncontrados: 0, totalDisparados: 0, itensManuais: [], erros: ['Loja não encontrada'] };
    }

    // 2. Busca os agendamentos pendentes
    const pendentes = await this.obterLembretesPendentesLoja(lojaId);
    if (pendentes.length === 0) {
      return { totalEncontrados: 0, totalDisparados: 0, itensManuais: [], erros: [] };
    }

    let totalDisparados = 0;
    const itensManuais: Array<{ agendamento: AgendamentoServico; manualUrl: string }> = [];
    const erros: string[] = [];

    for (const ag of pendentes) {
      try {
        const mensagem = this.gerarMensagemWhatsappAgendamento(ag, loja, 'lembrete');
        const res = await whatsappWalletService.dispararNotificacaoHibrida({
          lojaId,
          loja,
          telefoneDestino: ag.cliente_whatsapp,
          mensagem,
          eventoGatilho: 'lembrete_agendamento',
          pedidoId: ag.pedido_id,
          clienteId: ag.cliente_id
        });

        if (res.modoEnvio === 'auto_meta_propria' || res.modoEnvio === 'auto_janela_24h' || res.modoEnvio === 'auto_tarifado') {
          await this.marcarLembreteComoEnviado(lojaId, ag.id);
          totalDisparados++;
        } else {
          // Fallback manual link
          itensManuais.push({
            agendamento: ag,
            manualUrl: res.manualUrl || whatsappWalletService.construirLinkManualWhatsApp(ag.cliente_whatsapp, mensagem)
          });
        }
      } catch (err: any) {
        console.error(`Erro ao disparar lembrete para agendamento ${ag.id}:`, err);
        erros.push(`Falha no agendamento ${ag.id}: ${err.message || err}`);
      }
    }

    return {
      totalEncontrados: pendentes.length,
      totalDisparados,
      itensManuais,
      erros
    };
  },

  /**
   * Busca os agendamentos vigentes (não cancelados/faltosos e deduplicados por quantidade contratada)
   * vinculados a um pedido específico da loja.
   */
  async buscarAgendamentosVigentesDoPedido(
    lojaId: string,
    pedidoId: string,
    itensPedido?: ItemPedidoFiltroAgendamentoInput[] | null
  ): Promise<AgendamentoServico[]> {
    if (!lojaId || !pedidoId) return [];

    const { data, error } = await supabase
      .from('agendamentos_servicos')
      .select(
        '*, produto:produtos(nome), profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(id, nome_completo, especialidade_cargo, url_foto, mini_curriculo, curriculo_aprovado)'
      )
      .eq('loja_id', lojaId)
      .eq('pedido_id', pedidoId)
      .neq('status_agendamento', 'cancelado')
      .order('atualizado_em', { ascending: false })
      .order('criado_em', { ascending: false });

    if (error || !data) {
      return [];
    }

    return filtrarAgendamentosVigentesDoPedido(
      data as Array<AgendamentoServico & AgendamentoVigenteFiltroInput>,
      itensPedido
    );
  },

  // ===========================================================================
  // MÓDULO DE FÉRIAS, BLOQUEIOS DE AGENDA E REMANEJAMENTO INTELIGENTE
  // ===========================================================================

  /**
   * Lista bloqueios e férias da loja (opcionalmente filtrados por colaborador)
   */
  async listarBloqueiosAgendaProfissional(
    lojaId: string,
    usuarioId?: string,
    apenasAtivos = true
  ): Promise<ProfissionalBloqueioAgenda[]> {
    if (!lojaId) return [];

    let query = supabase
      .from('profissional_bloqueios_agenda')
      .select('*')
      .eq('loja_id', lojaId)
      .order('data_inicio', { ascending: true });

    if (usuarioId) {
      query = query.eq('usuario_id', usuarioId);
    }
    if (apenasAtivos) {
      query = query.eq('ativo', true);
    }

    const { data, error } = await query;
    if (error) {
      logger.error('agendamentoService', 'listarBloqueiosAgendaProfissional', error, { loja_id: lojaId });
      throw new Error('Não foi possível carregar os bloqueios de agenda da equipe.');
    }

    const lista = (data || []) as ProfissionalBloqueioAgenda[];
    if (lista.length === 0) return [];

    const userIds = Array.from(new Set(lista.map((b) => b.usuario_id).filter(Boolean)));
    const { data: profs } = await supabase
      .from('usuarios_loja')
      .select(SELECT_PROFISSIONAL_PUBLICO)
      .eq('loja_id', lojaId)
      .in('id', userIds);

    const mapProfs = new Map(((profs || []) as UsuarioLoja[]).map((p) => [p.id, p]));
    return lista.map((b) => ({
      ...b,
      usuario: mapProfs.get(b.usuario_id)
    }));
  },

  /**
   * Cria um bloqueio de agenda (férias, atestado, folga imprevista, desligamento ou outro)
   */
  async criarBloqueioAgendaProfissional(params: {
    lojaId: string;
    usuarioId: string;
    motivo: MotivoBloqueioAgenda;
    dataInicio: string;
    dataFim: string;
    diaInteiro: boolean;
    horaInicio?: string | null;
    horaFim?: string | null;
    observacoes?: string | null;
    criadoPorUsuarioId?: string | null;
  }): Promise<ProfissionalBloqueioAgenda> {
    if (!params.lojaId || !params.usuarioId) {
      throw new Error('Loja e colaborador são obrigatórios para registrar o bloqueio.');
    }
    if (!params.dataInicio || !params.dataFim) {
      throw new Error('Informe as datas de início e término do período.');
    }
    if (params.dataFim < params.dataInicio) {
      throw new Error('A data final não pode ser anterior à data inicial.');
    }
    if (!params.diaInteiro) {
      const hi = (params.horaInicio || '').trim();
      const hf = (params.horaFim || '').trim();
      if (!hi || !hf || timeStringToMinutes(hf) <= timeStringToMinutes(hi)) {
        throw new Error('Para bloqueio parcial, informe hora de início e fim válidas.');
      }
    }

    const payload = {
      loja_id: params.lojaId,
      usuario_id: params.usuarioId,
      motivo: params.motivo,
      data_inicio: params.dataInicio,
      data_fim: params.dataFim,
      dia_inteiro: params.diaInteiro,
      hora_inicio: params.diaInteiro ? null : (params.horaInicio || '').slice(0, 5),
      hora_fim: params.diaInteiro ? null : (params.horaFim || '').slice(0, 5),
      observacoes: params.observacoes?.trim() || null,
      ativo: true,
      criado_por_usuario_id: params.criadoPorUsuarioId || null
    };

    const { data, error } = await supabase
      .from('profissional_bloqueios_agenda')
      .insert([payload])
      .select()
      .single();

    if (error || !data) {
      logger.error('agendamentoService', 'criarBloqueioAgendaProfissional', error, { loja_id: params.lojaId });
      throw new Error('Não foi possível registrar o bloqueio de agenda. Verifique os dados e tente novamente.');
    }

    return data as ProfissionalBloqueioAgenda;
  },

  /**
   * Encerra/cancela um bloqueio de agenda ativo
   */
  async encerrarBloqueioAgendaProfissional(lojaId: string, bloqueioId: string): Promise<void> {
    if (!lojaId || !bloqueioId) return;
    const { error } = await supabase
      .from('profissional_bloqueios_agenda')
      .update({
        ativo: false,
        atualizado_em: new Date().toISOString()
      })
      .eq('id', bloqueioId)
      .eq('loja_id', lojaId);

    if (error) {
      logger.error('agendamentoService', 'encerrarBloqueioAgendaProfissional', error, { loja_id: lojaId });
      throw new Error('Não foi possível encerrar este bloqueio de agenda.');
    }
  },

  /**
   * Desativa prestação de serviços (e opcionalmente o acesso) após desligamento do colaborador
   */
  async desativarPrestadorAposDesligamento(
    lojaId: string,
    usuarioId: string,
    desativarConta = false
  ): Promise<void> {
    if (!lojaId || !usuarioId) return;
    const patch: Record<string, unknown> = {
      presta_servicos: false
    };
    if (desativarConta) {
      patch.ativo = false;
    }

    const { error } = await supabase
      .from('usuarios_loja')
      .update(patch)
      .eq('id', usuarioId)
      .eq('loja_id', lojaId);

    if (error) {
      logger.error('agendamentoService', 'desativarPrestadorAposDesligamento', error, { loja_id: lojaId });
      throw new Error('Não foi possível atualizar o status do colaborador desligado.');
    }
  },

  /**
   * Busca agendamentos ativos afetados no período e sugere automaticamente outros profissionais
   * habilitados para o serviço que estejam livres na mesma data e horário.
   */
  async buscarAgendamentosAfetadosEAlternativas(params: {
    lojaId: string;
    profissionalId: string;
    dataInicio: string;
    dataFim: string;
    diaInteiro?: boolean;
    horaInicio?: string | null;
    horaFim?: string | null;
  }): Promise<AgendamentoAfetadoBloqueio[]> {
    const { lojaId, profissionalId, dataInicio, dataFim, diaInteiro = true, horaInicio, horaFim } = params;
    if (!lojaId || !profissionalId || !dataInicio || !dataFim) return [];

    const { data: agsRaw, error } = await supabase
      .from('agendamentos_servicos')
      .select('*')
      .eq('loja_id', lojaId)
      .eq('profissional_id', profissionalId)
      .in('status_agendamento', ['agendado', 'confirmado'])
      .gte('data_agendamento', dataInicio)
      .lte('data_agendamento', dataFim)
      .order('data_agendamento', { ascending: true })
      .order('hora_inicio', { ascending: true });

    if (error) {
      logger.error('agendamentoService', 'buscarAgendamentosAfetadosEAlternativas', error, { loja_id: lojaId });
      throw new Error('Não foi possível consultar os agendamentos afetados pelo bloqueio.');
    }

    let agsHidratados = await this.hidratarAgendamentosEmMemoria(
      (agsRaw || []) as Array<Record<string, unknown>>,
      lojaId
    );

    // Quando bloqueio parcial, filtra apenas agendamentos que colidem com a faixa de horário
    if (!diaInteiro && horaInicio && horaFim) {
      const bloqIni = timeStringToMinutes(horaInicio);
      const bloqFim = timeStringToMinutes(horaFim);
      agsHidratados = agsHidratados.filter((ag) => {
        const agIni = timeStringToMinutes(ag.hora_inicio);
        const agFim = timeStringToMinutes(ag.hora_fim);
        return agIni < bloqFim && agFim > bloqIni;
      });
    }

    if (agsHidratados.length === 0) return [];

    // Cache de profissionais habilitados por serviço para evitar múltiplas queries repetidas
    const cacheProfissionaisPorServico = new Map<string, UsuarioLoja[]>();
    const cacheDuracaoServico = new Map<string, number>();

    const servicoIdsUnicos = Array.from(new Set(agsHidratados.map((a) => a.produto_id).filter(Boolean)));
    if (servicoIdsUnicos.length > 0) {
      const { data: servsData } = await supabase
        .from('produtos')
        .select('id, duracao_estimada_minutos')
        .eq('loja_id', lojaId)
        .in('id', servicoIdsUnicos);

      (servsData || []).forEach((s: { id: string; duracao_estimada_minutos?: number | null }) => {
        cacheDuracaoServico.set(s.id, Number(s.duracao_estimada_minutos || 30));
      });
    }

    const resultados: AgendamentoAfetadoBloqueio[] = [];

    for (const ag of agsHidratados) {
      let candidatos = cacheProfissionaisPorServico.get(ag.produto_id);
      if (!candidatos) {
        candidatos = await this.listarProfissionaisHabilitadosPorServico(lojaId, ag.produto_id);
        cacheProfissionaisPorServico.set(ag.produto_id, candidatos);
      }

      const outrosCandidatos = candidatos.filter((u) => u.id !== profissionalId && u.ativo !== false);
      const duracaoMin =
        ag.duracao_minutos ||
        Math.max(timeStringToMinutes(ag.hora_fim) - timeStringToMinutes(ag.hora_inicio), cacheDuracaoServico.get(ag.produto_id) || 30);
      const horaAlvo = (ag.hora_inicio || '').slice(0, 5);

      const substitutosLivres: UsuarioLoja[] = [];
      for (const cand of outrosCandidatos) {
        try {
          const slotsCand = await this.calcularSlotsDisponiveis(
            lojaId,
            ag.produto_id,
            cand.id,
            ag.data_agendamento,
            duracaoMin,
            undefined,
            0
          );
          const livreNoHorario = slotsCand.some(
            (slot) => slot.hora_inicio === horaAlvo && slot.disponivel
          );
          if (livreNoHorario) {
            substitutosLivres.push(cand);
          }
        } catch {
          // Ignora falha individual de candidato
        }
      }

      resultados.push({
        agendamento: ag,
        substitutosLivres
      });
    }

    return resultados;
  },

  /**
   * Gera a mensagem personalizada em pt-BR para notificação de remanejamento/cancelamento
   */
  gerarMensagemWhatsappRemanejamento(params: {
    agendamento: AgendamentoServico;
    loja: Partial<Loja>;
    acao: TipoAcaoRemanejamento;
    motivoAusenciaTexto?: string;
    novoProfissionalNome?: string;
    novaData?: string;
    novaHoraInicio?: string;
    motivoCancelamento?: string;
  }): string {
    const { agendamento, loja, acao } = params;
    const nomeLoja = loja.nome_fantasia || 'Nossa Loja';
    const nomeServico = agendamento.produto?.nome || 'Serviço Agendado';
    const dataFmt = formatarDataPtBr(params.novaData || agendamento.data_agendamento);
    const horaFmt = (params.novaHoraInicio || agendamento.hora_inicio || '').slice(0, 5);
    const profNome =
      params.novoProfissionalNome ||
      agendamento.profissional?.nome_completo ||
      'Profissional Designado';
    const linkPublico = `${obterUrlBasePublica()}/confirmar-agendamento/${agendamento.token_confirmacao}`;

    if (acao === 'transferir_profissional') {
      return `🔄 *Atualização do seu Agendamento - ${nomeLoja}*

Olá, *${agendamento.cliente_nome}*! Informamos que precisamos ajustar o profissional do seu atendimento${params.motivoAusenciaTexto ? ` (${params.motivoAusenciaTexto})` : ''}, mantendo a mesma data e horário:

📅 *Data:* ${dataFmt}
⏰ *Horário:* ${horaFmt}
✂️ *Serviço:* ${nomeServico}
👤 *Novo Profissional:* ${profNome}

📲 *Confirme ou ajuste pelo link abaixo:*
${linkPublico}

Agradecemos pela compreensão!`.trim();
    }

    if (acao === 'remarcar_horario') {
      return `📆 *Remarcação do seu Agendamento - ${nomeLoja}*

Olá, *${agendamento.cliente_nome}*! Precisamos reagendar o seu horário${params.motivoAusenciaTexto ? ` (${params.motivoAusenciaTexto})` : ''}. Veja os novos detalhes:

📅 *Nova Data:* ${dataFmt}
⏰ *Novo Horário:* ${horaFmt}
✂️ *Serviço:* ${nomeServico}
👤 *Profissional:* ${profNome}

📲 *Confirme ou escolha outro horário pelo link abaixo:*
${linkPublico}

Qualquer dúvida, estamos à disposição!`.trim();
    }

    return `⚠️ *Aviso de Cancelamento de Horário - ${nomeLoja}*

Olá, *${agendamento.cliente_nome}*. Infelizmente precisamos cancelar seu agendamento de *${nomeServico}* em *${formatarDataPtBr(agendamento.data_agendamento)}* às *${(agendamento.hora_inicio || '').slice(0, 5)}*${params.motivoCancelamento ? ` (${params.motivoCancelamento})` : ''}.

Caso queira reagendar em um novo horário disponível, responda esta mensagem ou acesse nosso catálogo online. Pedimos desculpas pelo transtorno!`.trim();
  },

  /**
   * Executa o remanejamento em lote (transferência, remarcação ou cancelamento),
   * registra auditoria em public.historico_pedidos e aciona notificação híbrida no WhatsApp.
   */
  async executarRemanejamentoEmLote(params: {
    lojaId: string;
    loja: Partial<Loja>;
    operadorUsuarioId?: string | null;
    motivoAusenciaTexto?: string;
    itens: ItemAcaoRemanejamento[];
  }): Promise<ResultadoRemanejamentoEmLote> {
    const resultados: ResultadoItemRemanejamento[] = [];
    let totalSucesso = 0;
    let totalDisparadosAuto = 0;
    const agoraIso = new Date().toISOString();

    for (const item of params.itens) {
      const ag = item.agendamento;
      try {
        let novoStatus: StatusAgendamento = ag.status_agendamento;
        let descricaoHist = '';
        let mensagemTexto = '';

        if (item.acao === 'transferir_profissional') {
          if (!item.novoProfissionalId) {
            throw new Error('Selecione um profissional substituto para transferir.');
          }
          const { error: updErr } = await supabase
            .from('agendamentos_servicos')
            .update({
              profissional_id: item.novoProfissionalId,
              atualizado_em: agoraIso
            })
            .eq('id', ag.id)
            .eq('loja_id', params.lojaId);

          if (updErr) throw updErr;

          descricaoHist = `Agenda remanejada: profissional alterado para ${item.novoProfissionalNome || 'substituto'} (${formatarDataPtBr(ag.data_agendamento)} às ${(ag.hora_inicio || '').slice(0, 5)}).`;
          mensagemTexto = this.gerarMensagemWhatsappRemanejamento({
            agendamento: ag,
            loja: params.loja,
            acao: 'transferir_profissional',
            motivoAusenciaTexto: params.motivoAusenciaTexto,
            novoProfissionalNome: item.novoProfissionalNome
          });
        } else if (item.acao === 'remarcar_horario') {
          if (!item.novaData || !item.novaHoraInicio) {
            throw new Error('Informe nova data e horário para remarcação.');
          }
          const horaIniFmt = item.novaHoraInicio.slice(0, 5);
          const duracaoMin = Math.max(
            ag.duracao_minutos ||
              timeStringToMinutes(ag.hora_fim) - timeStringToMinutes(ag.hora_inicio) ||
              30,
            10
          );
          const horaFimFmt = item.novaHoraFim
            ? item.novaHoraFim.slice(0, 5)
            : minutesToTimeString(timeStringToMinutes(horaIniFmt) + duracaoMin);

          const dataHoraIniIso = new Date(`${item.novaData}T${horaIniFmt}:00-03:00`).toISOString();
          const dataHoraFimIso = new Date(`${item.novaData}T${horaFimFmt}:00-03:00`).toISOString();

          const { error: updErr } = await supabase
            .from('agendamentos_servicos')
            .update({
              ...(item.novoProfissionalId ? { profissional_id: item.novoProfissionalId } : {}),
              data_agendamento: item.novaData,
              hora_inicio: horaIniFmt,
              hora_fim: horaFimFmt,
              data_hora_inicio: dataHoraIniIso,
              data_hora_fim: dataHoraFimIso,
              qtd_remarcacoes: (ag.qtd_remarcacoes || 0) + 1,
              data_hora_anterior: ag.data_hora_inicio,
              remarcado_em: agoraIso,
              atualizado_em: agoraIso
            })
            .eq('id', ag.id)
            .eq('loja_id', params.lojaId);

          if (updErr) throw updErr;

          descricaoHist = `Agenda remarcada pela equipe para ${formatarDataPtBr(item.novaData)} às ${horaIniFmt}${item.novoProfissionalNome ? ` com ${item.novoProfissionalNome}` : ''}.`;
          mensagemTexto = this.gerarMensagemWhatsappRemanejamento({
            agendamento: ag,
            loja: params.loja,
            acao: 'remarcar_horario',
            motivoAusenciaTexto: params.motivoAusenciaTexto,
            novoProfissionalNome: item.novoProfissionalNome,
            novaData: item.novaData,
            novaHoraInicio: horaIniFmt
          });
        } else {
          novoStatus = 'cancelado';
          const motivoCancel =
            item.motivoCancelamento?.trim() ||
            params.motivoAusenciaTexto ||
            'Cancelamento por indisponibilidade do profissional';

          const { error: updErr } = await supabase
            .from('agendamentos_servicos')
            .update({
              status_agendamento: 'cancelado',
              cancelado_em: agoraIso,
              motivo_cancelamento: motivoCancel,
              atualizado_em: agoraIso
            })
            .eq('id', ag.id)
            .eq('loja_id', params.lojaId);

          if (updErr) throw updErr;

          descricaoHist = `Agendamento cancelado pela equipe (${motivoCancel}).`;
          mensagemTexto = this.gerarMensagemWhatsappRemanejamento({
            agendamento: ag,
            loja: params.loja,
            acao: 'cancelar',
            motivoAusenciaTexto: params.motivoAusenciaTexto,
            motivoCancelamento: motivoCancel
          });
        }

        // Trilha auditável em public.historico_pedidos quando houver pedido vinculado
        if (ag.pedido_id) {
          try {
            await supabase.from('historico_pedidos').insert({
              loja_id: params.lojaId,
              pedido_id: ag.pedido_id,
              usuario_id: params.operadorUsuarioId || null,
              tipo_evento: 'remanejamento_agenda',
              status_anterior: ag.status_agendamento,
              status_novo: novoStatus,
              descricao: descricaoHist,
              motivo: params.motivoAusenciaTexto || 'Remanejamento de agenda da equipe'
            });
          } catch (errHist) {
            console.warn('[agendamentoService] Falha secundária ao gravar historico_pedidos:', errHist);
          }
        }

        totalSucesso++;

        // Disparo híbrido respeitando chave mestra + wpp_auto_remanejamento_agenda
        let envioAutomatico = false;
        let modoEnvio = 'manual_link';
        let manualUrl: string | null = whatsappWalletService.construirLinkManualWhatsApp(
          ag.cliente_whatsapp,
          mensagemTexto
        );

        if (ag.cliente_whatsapp) {
          try {
            const resWpp = await whatsappWalletService.dispararNotificacaoHibrida({
              lojaId: params.lojaId,
              loja: params.loja,
              telefoneDestino: ag.cliente_whatsapp,
              mensagem: mensagemTexto,
              eventoGatilho: 'remanejamento_agenda',
              pedidoId: ag.pedido_id,
              clienteId: ag.cliente_id,
              usuarioId: params.operadorUsuarioId || null
            });
            modoEnvio = resWpp.modoEnvio;
            envioAutomatico = resWpp.sucesso && resWpp.modoEnvio !== 'manual_link';
            if (envioAutomatico) {
              totalDisparadosAuto++;
            } else if (resWpp.manualUrl) {
              manualUrl = resWpp.manualUrl;
            }
          } catch (errWpp) {
            console.warn('[agendamentoService] Falha no disparo híbrido de remanejamento:', errWpp);
          }
        }

        resultados.push({
          agendamento: ag,
          acao: item.acao,
          sucesso: true,
          modoEnvio,
          envioAutomatico,
          manualUrl,
          mensagemTexto
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Erro ao processar remanejamento.';
        resultados.push({
          agendamento: ag,
          acao: item.acao,
          sucesso: false,
          mensagemErro: msg,
          envioAutomatico: false,
          manualUrl: ag.cliente_whatsapp
            ? whatsappWalletService.construirLinkManualWhatsApp(
                ag.cliente_whatsapp,
                this.gerarMensagemWhatsappRemanejamento({
                  agendamento: ag,
                  loja: params.loja,
                  acao: item.acao,
                  motivoAusenciaTexto: params.motivoAusenciaTexto,
                  novoProfissionalNome: item.novoProfissionalNome,
                  novaData: item.novaData,
                  novaHoraInicio: item.novaHoraInicio,
                  motivoCancelamento: item.motivoCancelamento
                })
              )
            : null,
          mensagemTexto: ''
        });
      }
    }

    return {
      totalProcessados: params.itens.length,
      totalSucesso,
      totalDisparadosAuto,
      itens: resultados
    };
  },

  // ===========================================================================
  // MÓDULO DE SERVIÇOS EM EQUIPE (ETAPAS SIMULTÂNEAS/SEQUENCIAIS & ESCALONAMENTO)
  // ===========================================================================

  /**
   * Lista as etapas ativas do roteiro de equipe de um serviço/combo e seus profissionais habilitados.
   * Quando houver composição em `itens_combo`, sincroniza/enriquece de forma viva com `servico_profissionais`
   * de cada serviço filho para garantir alocação automática atualizada.
   */
  async listarEtapasEquipeServico(
    lojaId: string,
    produtoId: string
  ): Promise<ServicoEtapaEquipe[]> {
    if (!lojaId || !produtoId) return [];

    let comboItensRes = await supabase
      .from('itens_combo')
      .select('id, produto_filho_id, ordem, offset_minutos, duracao_override_minutos, dias_antecedencia')
      .eq('loja_id', lojaId)
      .eq('produto_combo_id', produtoId)
      .order('ordem', { ascending: true })
      .order('offset_minutos', { ascending: true });

    if (
      comboItensRes.error &&
      (comboItensRes.error.message || '').toLowerCase().includes('dias_antecedencia')
    ) {
      comboItensRes = (await supabase
        .from('itens_combo')
        .select('id, produto_filho_id, ordem, offset_minutos, duracao_override_minutos')
        .eq('loja_id', lojaId)
        .eq('produto_combo_id', produtoId)
        .order('ordem', { ascending: true })
        .order('offset_minutos', { ascending: true })) as any;
    }

    const etapasRes = await supabase
      .from('servico_etapas_equipe')
      .select('*')
      .eq('loja_id', lojaId)
      .eq('produto_id', produtoId)
      .eq('ativo', true)
      .order('ordem', { ascending: true })
      .order('offset_minutos', { ascending: true });

    let etapasRaw = (!etapasRes.error && Array.isArray(etapasRes.data) ? etapasRes.data : []) as any[];
    const comboItens = (!comboItensRes.error && Array.isArray(comboItensRes.data) ? comboItensRes.data : []) as Array<{
      id: string;
      produto_filho_id: string;
      ordem?: number;
      offset_minutos?: number;
      duracao_override_minutos?: number | null;
      dias_antecedencia?: number | null;
    }>;

    // Resolver profissionais vivos e antecedência a partir de `itens_combo` -> `servico_profissionais` + `produtos`
    const profsVivosPorOrdem = new Map<number, string[]>();
    const diasAntecedenciaPorOrdem = new Map<number, number>();
    if (comboItens.length > 0) {
      const filhosIds = Array.from(new Set(comboItens.map((c) => c.produto_filho_id).filter(Boolean)));
      let filhosProdsRes =
        filhosIds.length > 0
          ? await supabase
              .from('produtos')
              .select('id, nome, tipo_item, duracao_estimada_minutos, dias_antecedencia_padrao')
              .eq('loja_id', lojaId)
              .in('id', filhosIds)
          : ({ data: [], error: null } as any);

      if (
        filhosProdsRes.error &&
        (filhosProdsRes.error.message || '').toLowerCase().includes('dias_antecedencia_padrao')
      ) {
        filhosProdsRes = await supabase
          .from('produtos')
          .select('id, nome, tipo_item, duracao_estimada_minutos')
          .eq('loja_id', lojaId)
          .in('id', filhosIds);
      }

      const filhosVincsRes =
        filhosIds.length > 0
          ? await supabase
              .from('servico_profissionais')
              .select('produto_id, usuario_id')
              .eq('loja_id', lojaId)
              .eq('ativo', true)
              .in('produto_id', filhosIds)
          : { data: [] };

      const mapaFilhos = new Map<
        string,
        { nome: string; tipo_item?: string; duracao_estimada_minutos?: number | null; dias_antecedencia_padrao?: number | null }
      >();
      for (const fp of (filhosProdsRes.data || []) as Array<{
        id: string;
        nome: string;
        tipo_item?: string;
        duracao_estimada_minutos?: number | null;
        dias_antecedencia_padrao?: number | null;
      }>) {
        mapaFilhos.set(fp.id, fp);
      }

      const mapaProfsPorFilho = new Map<string, string[]>();
      for (const v of (filhosVincsRes.data || []) as Array<{ produto_id: string; usuario_id: string }>) {
        const arr = mapaProfsPorFilho.get(v.produto_id) || [];
        if (!arr.includes(v.usuario_id)) arr.push(v.usuario_id);
        mapaProfsPorFilho.set(v.produto_id, arr);
      }

      const etapasMontadasDoCombo: ServicoEtapaEquipeInput[] = comboItens
        .filter((c) => {
          const fp = mapaFilhos.get(c.produto_filho_id);
          return !fp?.tipo_item || fp.tipo_item === 'servico';
        })
        .map((c, idx) => {
          const fp = mapaFilhos.get(c.produto_filho_id);
          const ordemEtapa = Number(c.ordem || idx + 1);
          const profsIds = mapaProfsPorFilho.get(c.produto_filho_id) || [];
          const diasAnt = Math.max(
            0,
            Math.round(Number(c.dias_antecedencia ?? fp?.dias_antecedencia_padrao ?? 0))
          );
          profsVivosPorOrdem.set(idx + 1, profsIds);
          profsVivosPorOrdem.set(ordemEtapa, profsIds);
          diasAntecedenciaPorOrdem.set(idx + 1, diasAnt);
          diasAntecedenciaPorOrdem.set(ordemEtapa, diasAnt);
          const duracaoEfetiva =
            c.duracao_override_minutos && Number(c.duracao_override_minutos) > 0
              ? Math.round(Number(c.duracao_override_minutos))
              : Math.max(5, Number(fp?.duracao_estimada_minutos || 30));
          return {
            ordem: idx + 1,
            nome_etapa: (fp?.nome || '').trim() || `Etapa ${idx + 1}`,
            offset_minutos: Math.max(0, Math.round(Number(c.offset_minutos) || 0)),
            duracao_minutos: duracaoEfetiva,
            dias_antecedencia: diasAnt,
            profissionais_ids: profsIds
          };
        });

      // Backfill automático caso seja um combo legado sem linhas em `servico_etapas_equipe`
      if (etapasRaw.length === 0 && etapasMontadasDoCombo.length > 0) {
        try {
          const salvas = await this.salvarEtapasEquipeServico(lojaId, produtoId, etapasMontadasDoCombo);
          return salvas.map((s, idx) => ({
            ...s,
            dias_antecedencia:
              diasAntecedenciaPorOrdem.get(Number(s.ordem || idx + 1)) ?? Number(s.dias_antecedencia || 0)
          }));
        } catch (errSync) {
          console.warn('[agendamentoService] Falha secundária ao sincronizar etapas do combo:', errSync);
        }
      }
    }

    if (etapasRaw.length === 0) {
      return [];
    }

    const etapaIds = etapasRaw.map((e: any) => String(e.id));
    const { data: vinculosRaw } = await supabase
      .from('servico_etapa_profissionais')
      .select('etapa_id, usuario_id')
      .eq('loja_id', lojaId)
      .in('etapa_id', etapaIds)
      .eq('ativo', true);

    const vinculosPorEtapa = new Map<string, string[]>();
    (vinculosRaw || []).forEach((v: any) => {
      const eId = String(v.etapa_id || '');
      const uId = String(v.usuario_id || '');
      if (!eId || !uId) return;
      const arr = vinculosPorEtapa.get(eId) || [];
      if (!arr.includes(uId)) arr.push(uId);
      vinculosPorEtapa.set(eId, arr);
    });

    const profsIdsUnicos = Array.from(
      new Set([
        ...Array.from(vinculosPorEtapa.values()).flat(),
        ...Array.from(profsVivosPorOrdem.values()).flat()
      ].filter(Boolean))
    );

    const profsMap = new Map<string, UsuarioLoja>();
    if (profsIdsUnicos.length > 0) {
      const { data: profsData } = await supabase
        .from('usuarios_loja')
        .select(SELECT_PROFISSIONAL_PUBLICO)
        .eq('loja_id', lojaId)
        .eq('ativo', true)
        .in('id', profsIdsUnicos);

      ((profsData || []) as UsuarioLoja[]).forEach((p) => profsMap.set(p.id, p));
    }

    return etapasRaw.map((e: any, idx: number) => {
      const idsVivos = profsVivosPorOrdem.get(Number(e.ordem || idx + 1));
      const idsFallback = vinculosPorEtapa.get(e.id) || [];
      const ids = idsVivos && idsVivos.length > 0 ? idsVivos : idsFallback;
      const diasAnt =
        diasAntecedenciaPorOrdem.get(Number(e.ordem || idx + 1)) ?? Number(e.dias_antecedencia ?? 0);
      return {
        ...(e as ServicoEtapaEquipe),
        dias_antecedencia: Math.max(0, Math.round(diasAnt)),
        profissionais_ids: ids,
        profissionais: ids.map((id) => profsMap.get(id)).filter((p): p is UsuarioLoja => Boolean(p))
      };
    });
  },

  /**
   * Salva (cria/atualiza/inativa) o roteiro de etapas de equipe e profissionais habilitados por etapa
   */
  async salvarEtapasEquipeServico(
    lojaId: string,
    produtoId: string,
    etapas: ServicoEtapaEquipeInput[],
    opcoes?: { retornarListaCompleta?: boolean }
  ): Promise<ServicoEtapaEquipe[]> {
    if (!lojaId || !produtoId) {
      throw new Error('Identificação da loja ou do serviço ausente para salvar o roteiro de equipe.');
    }

    const { data: existentesRaw, error: fetchErr } = await supabase
      .from('servico_etapas_equipe')
      .select('id')
      .eq('loja_id', lojaId)
      .eq('produto_id', produtoId);

    if (fetchErr) {
      logger.error('agendamentoService', 'salvarEtapasEquipeServico:fetch', fetchErr, { loja_id: lojaId });
      throw new Error(`Não foi possível consultar etapas existentes: ${fetchErr.message}`);
    }

    const idsExistentes = new Set((existentesRaw || []).map((r: any) => String(r.id)));
    const idsMantidos = new Set<string>();
    const idsAtualizados: string[] = [];
    const paraAtualizar: Array<{
      id: string;
      ordem: number;
      nome_etapa: string;
      offset_minutos: number;
      duracao_minutos: number;
      profsIds: string[];
    }> = [];
    const paraInserir: Array<{
      loja_id: string;
      produto_id: string;
      ordem: number;
      nome_etapa: string;
      offset_minutos: number;
      duracao_minutos: number;
      ativo: boolean;
    }> = [];
    const profsPorOrdemInserida = new Map<number, string[]>();

    for (let idx = 0; idx < etapas.length; idx++) {
      const item = etapas[idx];
      const nomeLimpo = (item.nome_etapa || '').trim() || `Etapa ${idx + 1}`;
      const ordem = idx + 1;
      const offsetMin = Math.max(0, Math.round(Number(item.offset_minutos) || 0));
      const duracaoMin = Math.max(5, Math.round(Number(item.duracao_minutos) || 60));
      const profsIds = Array.from(
        new Set((item.profissionais_ids || []).filter((uid): uid is string => typeof uid === 'string' && uid.trim().length > 0))
      );

      const etapaIdExistente = item.id && idsExistentes.has(item.id) ? item.id : null;
      if (etapaIdExistente) {
        idsMantidos.add(etapaIdExistente);
        idsAtualizados.push(etapaIdExistente);
        paraAtualizar.push({
          id: etapaIdExistente,
          ordem,
          nome_etapa: nomeLimpo,
          offset_minutos: offsetMin,
          duracao_minutos: duracaoMin,
          profsIds
        });
      } else {
        profsPorOrdemInserida.set(ordem, profsIds);
        paraInserir.push({
          loja_id: lojaId,
          produto_id: produtoId,
          ordem,
          nome_etapa: nomeLimpo,
          offset_minutos: offsetMin,
          duracao_minutos: duracaoMin,
          ativo: true
        });
      }
    }

    const etapasSalvasIds: Array<{ etapaId: string; profissionaisIds: string[] }> = [];

    const tarefasEtapas: Array<Promise<void>> = [];

    if (paraAtualizar.length > 0) {
      tarefasEtapas.push(
        Promise.all(
          paraAtualizar.map(async (upd) => {
            const { error: updErr } = await supabase
              .from('servico_etapas_equipe')
              .update({
                ordem: upd.ordem,
                nome_etapa: upd.nome_etapa,
                offset_minutos: upd.offset_minutos,
                duracao_minutos: upd.duracao_minutos,
                ativo: true
              })
              .eq('id', upd.id)
              .eq('loja_id', lojaId);
            if (updErr) {
              throw new Error(`Falha ao atualizar etapa "${upd.nome_etapa}": ${updErr.message}`);
            }
            etapasSalvasIds.push({ etapaId: upd.id, profissionaisIds: upd.profsIds });
          })
        ).then(() => undefined)
      );
    }

    if (paraInserir.length > 0) {
      tarefasEtapas.push(
        (async () => {
          const { data: insData, error: insErr } = await supabase
            .from('servico_etapas_equipe')
            .insert(paraInserir)
            .select('id, ordem');
          if (insErr || !Array.isArray(insData) || insData.length === 0) {
            throw new Error(`Falha ao inserir etapas da equipe: ${insErr?.message || 'sem retorno'}`);
          }
          for (const row of insData as Array<{ id: string; ordem: number }>) {
            const eid = String(row.id);
            idsMantidos.add(eid);
            etapasSalvasIds.push({
              etapaId: eid,
              profissionaisIds: profsPorOrdemInserida.get(Number(row.ordem)) || []
            });
          }
        })()
      );
    }

    if (tarefasEtapas.length > 0) {
      await Promise.all(tarefasEtapas);
    }

    // Desativa etapas removidas e limpa vínculos antigos das etapas atualizadas em paralelo
    const idsParaInativar = Array.from(idsExistentes).filter((eid) => !idsMantidos.has(eid));
    const tarefasLimpeza: Array<PromiseLike<any>> = [];

    if (idsParaInativar.length > 0) {
      tarefasLimpeza.push(
        supabase
          .from('servico_etapas_equipe')
          .update({ ativo: false })
          .eq('loja_id', lojaId)
          .in('id', idsParaInativar)
      );
    }

    if (idsAtualizados.length > 0) {
      tarefasLimpeza.push(
        supabase
          .from('servico_etapa_profissionais')
          .delete()
          .eq('loja_id', lojaId)
          .in('etapa_id', idsAtualizados)
      );
    }

    if (tarefasLimpeza.length > 0) {
      await Promise.all(tarefasLimpeza);
    }

    // Insere profissionais por etapa em lote único
    if (etapasSalvasIds.length > 0) {
      const registrosProfs: Array<{ loja_id: string; etapa_id: string; usuario_id: string; ativo: boolean }> = [];
      for (const et of etapasSalvasIds) {
        for (const uid of et.profissionaisIds) {
          registrosProfs.push({
            loja_id: lojaId,
            etapa_id: et.etapaId,
            usuario_id: uid,
            ativo: true
          });
        }
      }

      if (registrosProfs.length > 0) {
        const { error: profErr } = await supabase
          .from('servico_etapa_profissionais')
          .insert(registrosProfs);
        if (profErr) {
          throw new Error(`Erro ao salvar profissionais das etapas: ${profErr.message}`);
        }
      }
    }

    if (opcoes?.retornarListaCompleta === false) {
      return [];
    }
    return await this.listarEtapasEquipeServico(lojaId, produtoId);
  },

  /**
   * Motor de cálculo de slots e alocação automática de equipe para uma data específica
   */
  async calcularDisponibilidadeEquipe(
    lojaId: string,
    produtoId: string,
    dataStr: string,
    duracaoFallbackMinutos = 60,
    antecedenciaMinimaHoras = 0,
    limiteHorasComboDia = 6,
    dataEvento?: string | null
  ): Promise<SlotDisponibilidadeEquipe[]> {
    if (!lojaId || !produtoId || !dataStr) return [];

    const partesData = dataStr.split('-').map(Number);
    const [ano, mes, dia] = partesData;
    if (!ano || !mes || !dia || partesData.length !== 3) return [];

    const etapas = await this.listarEtapasEquipeServico(lojaId, produtoId);
    if (etapas.length === 0) return [];

    // Fallback para todos os prestadores ativos caso alguma etapa não tenha vínculos explícitos
    let todosPrestadoresCache: UsuarioLoja[] | null = null;
    const obterPrestadoresFallback = async (): Promise<UsuarioLoja[]> => {
      if (todosPrestadoresCache !== null) return todosPrestadoresCache;
      const { data } = await supabase
        .from('usuarios_loja')
        .select(SELECT_PROFISSIONAL_PUBLICO)
        .eq('loja_id', lojaId)
        .eq('ativo', true)
        .eq('presta_servicos', true)
        .order('nome_completo', { ascending: true });
      todosPrestadoresCache = (data as UsuarioLoja[]) || [];
      return todosPrestadoresCache;
    };

    const hojeBrasil = obterDataHojeBrasilYmd();
    const dataPiso = dataStr < hojeBrasil ? hojeBrasil : dataStr;
    const dataEventoLimpa = dataEvento && /^\d{4}-\d{2}-\d{2}$/.test(dataEvento) ? dataEvento : null;
    const dataEventoEfetiva = dataEventoLimpa
      ? dataEventoLimpa < dataPiso
        ? dataPiso
        : dataEventoLimpa
      : null;
    const referenciaDia0 = dataEventoEfetiva || dataStr;
    const diasAntAjustados = new Set<number>();

    const etapasComCandidatos = await Promise.all(
      etapas.map(async (et) => {
        const candidatos =
          et.profissionais && et.profissionais.length > 0
            ? et.profissionais
            : await obterPrestadoresFallback();
        const diasAnt = Math.max(0, Math.round(Number(et.dias_antecedencia || 0)));
        const dataIdeal = diasAnt > 0 ? somarDiasYmd(referenciaDia0, -diasAnt) : referenciaDia0;
        const ajustadoPorPrazoCurto = dataIdeal < dataPiso;
        const dataExec = ajustadoPorPrazoCurto ? dataPiso : dataIdeal;
        if (ajustadoPorPrazoCurto && diasAnt > 0) {
          diasAntAjustados.add(diasAnt);
        }
        return {
          id: et.id,
          ordem: et.ordem,
          nome_etapa: et.nome_etapa,
          offset_minutos: Math.max(0, Number(et.offset_minutos) || 0),
          duracao_minutos: Math.max(5, Number(et.duracao_minutos) || 30),
          dias_antecedencia: diasAnt,
          data_execucao: dataExec,
          candidatos
        };
      })
    );

    const etapasPorData = new Map<string, typeof etapasComCandidatos>();
    etapasComCandidatos.forEach((e) => {
      const lista = etapasPorData.get(e.data_execucao) || [];
      lista.push(e);
      etapasPorData.set(e.data_execucao, lista);
    });
    const duracaoPorDia = new Map<string, number>();
    etapasPorData.forEach((listaDia, dt) => {
      const minOff = Math.min(...listaDia.map((e) => e.offset_minutos));
      const spanDia = Math.max(
        ...listaDia.map((e) => Math.max(0, e.offset_minutos - minOff) + e.duracao_minutos),
        0
      );
      duracaoPorDia.set(dt, spanDia);
    });
    const duracaoMaximaDiaMinutos = Math.max(...Array.from(duracaoPorDia.values()), 0);
    const limiteMinutosDia = Math.max(60, Math.round(Number(limiteHorasComboDia || 6) * 60));
    const excedeLimiteHorasDia = duracaoMaximaDiaMinutos > limiteMinutosDia;

    // Etapas na data escolhida de início (dataStr) vão no eixo principal; etapas em qualquer outra data (< dataStr ou até dataEvento) ficam distribuídas em suas respectivas datas (>= dataPiso)
    const etapasDiaPrincipalBruto = etapasComCandidatos.filter(
      (e) => e.data_execucao === dataStr
    );
    const minOffsetDiaPrincipal =
      etapasDiaPrincipalBruto.length > 0
        ? Math.min(...etapasDiaPrincipalBruto.map((e) => e.offset_minutos))
        : 0;
    const etapasDiaPrincipal = etapasDiaPrincipalBruto.map((e) => ({
      ...e,
      offset_minutos: Math.max(0, e.offset_minutos - minOffsetDiaPrincipal)
    }));
    const etapasDiasAnteriores = etapasComCandidatos.filter((e) => e.data_execucao !== dataStr);
    const comboMultiDias =
      etapasComCandidatos.some((e) => e.dias_antecedencia > 0) ||
      etapasDiasAnteriores.length > 0 ||
      Boolean(dataEventoEfetiva) ||
      excedeLimiteHorasDia;

    const motivosEscalonamento: string[] = [];
    if (diasAntAjustados.size > 0) {
      const prazosFmt = Array.from(diasAntAjustados)
        .sort((a, b) => b - a)
        .map((d) => `${d}d`)
        .join(', ');
      motivosEscalonamento.push(
        dataEventoEfetiva
          ? `Antecedência recomendada (${prazosFmt}) ajustada para iniciar em ${formatarDataPtBr(dataPiso)} até o evento em ${formatarDataPtBr(dataEventoEfetiva)}.`
          : `Prazo ideal de antecedência (${prazosFmt}) já passou; etapa antecipada ajustada para a partir de hoje para encaixe pela equipe.`
      );
    }
    if (etapasDiasAnteriores.length > 0) {
      motivosEscalonamento.push(
        `Combo multi-dias (${etapasDiasAnteriores.length} etapa(s) distribuída(s) entre as datas do cronograma).`
      );
    }
    if (excedeLimiteHorasDia) {
      const maxH = (duracaoMaximaDiaMinutos / 60).toFixed(1).replace('.', ',');
      motivosEscalonamento.push(
        `Carga diária estimada (${maxH}h) excede o teto automático de ${limiteHorasComboDia}h/dia — requer revisão/confirmação da equipe.`
      );
    }

    const todosCandidatosIds = Array.from(
      new Set(etapasComCandidatos.flatMap((e) => e.candidatos.map((c) => c.id)))
    );
    const datasNecessarias = Array.from(
      new Set([dataStr, ...etapasDiasAnteriores.map((e) => e.data_execucao)])
    ).sort();

    const horariosPorUsuario = new Map<string, any[]>();
    const contextoPorData = new Map<
      string,
      {
        expedientePorProfissional: Map<string, RegraExpedienteDiaEquipe | null>;
        diaInteiroBloqueadoPorProfissional: Set<string>;
        bloqueiosParciaisPorProfissional: Map<string, FaixaMinutosBloqueio[]>;
        ocupadosPorProfissional: Map<string, FaixaMinutosBloqueio[]>;
        contagemAtendimentosDia: Map<string, number>;
      }
    >();

    const horariosRes =
      todosCandidatosIds.length > 0
        ? await supabase
            .from('profissional_horarios')
            .select('usuario_id, dia_semana, hora_inicio, hora_fim, tem_intervalo, intervalo_inicio, intervalo_fim, ativo')
            .eq('loja_id', lojaId)
            .in('usuario_id', todosCandidatosIds)
        : { data: [] };

    (horariosRes.data || []).forEach((h: any) => {
      const arr = horariosPorUsuario.get(h.usuario_id) || [];
      arr.push(h);
      horariosPorUsuario.set(h.usuario_id, arr);
    });

    await Promise.all(
      datasNecessarias.map(async (dataAlvo) => {
        const [a, m, d] = dataAlvo.split('-').map(Number);
        const diaSemanaAlvo = new Date(a, m - 1, d, 12, 0, 0).getDay() as DiaSemana;
        const expedientePorProfissional = new Map<string, RegraExpedienteDiaEquipe | null>();
        const diaInteiroBloqueadoPorProfissional = new Set<string>();
        const bloqueiosParciaisPorProfissional = new Map<string, FaixaMinutosBloqueio[]>();
        const ocupadosPorProfissional = new Map<string, FaixaMinutosBloqueio[]>();
        const contagemAtendimentosDia = new Map<string, number>();

        if (todosCandidatosIds.length > 0) {
          const [bloqueiosRes, ocupadosLista] = await Promise.all([
            supabase
              .from('profissional_bloqueios_agenda')
              .select('usuario_id, dia_inteiro, hora_inicio, hora_fim')
              .eq('loja_id', lojaId)
              .in('usuario_id', todosCandidatosIds)
              .eq('ativo', true)
              .lte('data_inicio', dataAlvo)
              .gte('data_fim', dataAlvo),
            Promise.all(
              todosCandidatosIds.map(async (uid) => {
                const { data: occData, error: rpcErr } = await supabase.rpc(
                  'obter_horarios_ocupados_profissional',
                  {
                    p_loja_id: lojaId,
                    p_profissional_id: uid,
                    p_data: dataAlvo
                  }
                );
                if (!rpcErr && Array.isArray(occData)) {
                  return { uid, faixas: occData as HorarioOcupado[] };
                }
                const { data: dirData } = await supabase
                  .from('agendamentos_servicos')
                  .select('hora_inicio, hora_fim')
                  .eq('loja_id', lojaId)
                  .eq('profissional_id', uid)
                  .eq('data_agendamento', dataAlvo)
                  .not('status_agendamento', 'in', '(cancelado,nao_compareceu)');
                return { uid, faixas: (dirData || []) as HorarioOcupado[] };
              })
            )
          ]);

          const ehDiaUtilPadrao = Number(diaSemanaAlvo) >= 1 && Number(diaSemanaAlvo) <= 5;
          for (const uid of todosCandidatosIds) {
            const listaH = horariosPorUsuario.get(uid) || [];
            if (listaH.length > 0) {
              const regraDia = listaH.find((h) => Number(h.dia_semana) === Number(diaSemanaAlvo));
              if (!regraDia || regraDia.ativo === false || !regraDia.hora_inicio || !regraDia.hora_fim) {
                expedientePorProfissional.set(uid, null);
              } else {
                expedientePorProfissional.set(uid, {
                  ativo: true,
                  hora_inicio: String(regraDia.hora_inicio).slice(0, 5),
                  hora_fim: String(regraDia.hora_fim).slice(0, 5),
                  tem_intervalo: Boolean(regraDia.tem_intervalo),
                  intervalo_inicio: regraDia.intervalo_inicio ? String(regraDia.intervalo_inicio).slice(0, 5) : null,
                  intervalo_fim: regraDia.intervalo_fim ? String(regraDia.intervalo_fim).slice(0, 5) : null
                });
              }
            } else if (ehDiaUtilPadrao) {
              expedientePorProfissional.set(uid, {
                ativo: true,
                hora_inicio: '08:00',
                hora_fim: '18:00',
                tem_intervalo: true,
                intervalo_inicio: '12:00',
                intervalo_fim: '13:00'
              });
            } else {
              expedientePorProfissional.set(uid, null);
            }
          }

          (bloqueiosRes.data || []).forEach((b: any) => {
            if (b.dia_inteiro === true) {
              diaInteiroBloqueadoPorProfissional.add(b.usuario_id);
            } else if (b.hora_inicio && b.hora_fim) {
              const arr = bloqueiosParciaisPorProfissional.get(b.usuario_id) || [];
              arr.push({
                inicio: timeStringToMinutes(String(b.hora_inicio)),
                fim: timeStringToMinutes(String(b.hora_fim))
              });
              bloqueiosParciaisPorProfissional.set(b.usuario_id, arr);
            }
          });

          for (const item of ocupadosLista) {
            const faixas = item.faixas.map((f) => ({
              inicio: timeStringToMinutes(f.hora_inicio),
              fim: timeStringToMinutes(f.hora_fim)
            }));
            ocupadosPorProfissional.set(item.uid, faixas);
            contagemAtendimentosDia.set(item.uid, faixas.length);
          }
        }

        contextoPorData.set(dataAlvo, {
          expedientePorProfissional,
          diaInteiroBloqueadoPorProfissional,
          bloqueiosParciaisPorProfissional,
          ocupadosPorProfissional,
          contagemAtendimentosDia
        });
      })
    );

    // Pré-montagem das etapas com antecedência em dias prévios (D - N)
    const alocacoesDiasAnteriores: AlocacaoEtapaSugerida[] = [];
    const etapasDescobertasAntecedencia: string[] = [];

    if (etapasDiasAnteriores.length > 0) {
      const porDataPrev = new Map<string, typeof etapasDiasAnteriores>();
      for (const et of etapasDiasAnteriores) {
        const arr = porDataPrev.get(et.data_execucao) || [];
        arr.push(et);
        porDataPrev.set(et.data_execucao, arr);
      }

      Array.from(porDataPrev.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([dataPrev, etapasDia]) => {
          const ctxPrev = contextoPorData.get(dataPrev);
          let cursorMin = 8 * 60;
          let maxFimPrev = 18 * 60;
          if (ctxPrev) {
            let minIni = Infinity;
            let maxF = 0;
            ctxPrev.expedientePorProfissional.forEach((exp) => {
              if (exp && exp.ativo) {
                minIni = Math.min(minIni, timeStringToMinutes(exp.hora_inicio));
                maxF = Math.max(maxF, timeStringToMinutes(exp.hora_fim));
              }
            });
            if (Number.isFinite(minIni) && maxF > minIni) {
              cursorMin = minIni;
              maxFimPrev = maxF;
            }
          }

          const minOffDiaPrev =
            etapasDia.length > 0
              ? Math.min(...etapasDia.map((e) => Math.max(0, Number(e.offset_minutos) || 0)))
              : 0;
          const etapasDiaNorm = [...etapasDia]
            .sort(
              (a, b) =>
                a.offset_minutos - b.offset_minutos || a.ordem - b.ordem
            )
            .map((e) => ({
              ...e,
              offset_minutos: Math.max(0, Number(e.offset_minutos) || 0) - minOffDiaPrev
            }));

          const duracaoTotalDiaPrev =
            etapasDiaNorm.length > 0
              ? Math.max(...etapasDiaNorm.map((e) => e.offset_minutos + e.duracao_minutos))
              : 30;

          let alocadoDiaCompleto = false;
          if (ctxPrev && etapasDiaNorm.length > 0) {
            for (
              let candIni = cursorMin;
              candIni + duracaoTotalDiaPrev <= maxFimPrev;
              candIni += 30
            ) {
              const sim = alocarEquipeParaHorarioCandidato({
                inicioBaseMinutos: candIni,
                dataStr: dataPrev,
                etapas: etapasDiaNorm,
                expedientePorProfissional: ctxPrev.expedientePorProfissional,
                diaInteiroBloqueadoPorProfissional: ctxPrev.diaInteiroBloqueadoPorProfissional,
                bloqueiosParciaisPorProfissional: ctxPrev.bloqueiosParciaisPorProfissional,
                ocupadosPorProfissional: ctxPrev.ocupadosPorProfissional,
                contagemAtendimentosDia: ctxPrev.contagemAtendimentosDia,
                duracaoFallbackMinutos: duracaoTotalDiaPrev
              });
              if (sim.disponivelCompleto && sim.alocacoesSugeridas.length > 0) {
                alocacoesDiasAnteriores.push(...sim.alocacoesSugeridas);
                alocadoDiaCompleto = true;
                break;
              }
            }
          }

          if (!alocadoDiaCompleto && etapasDiaNorm.length > 0) {
            if (ctxPrev) {
              const simFallback = alocarEquipeParaHorarioCandidato({
                inicioBaseMinutos: cursorMin,
                dataStr: dataPrev,
                etapas: etapasDiaNorm,
                expedientePorProfissional: ctxPrev.expedientePorProfissional,
                diaInteiroBloqueadoPorProfissional: ctxPrev.diaInteiroBloqueadoPorProfissional,
                bloqueiosParciaisPorProfissional: ctxPrev.bloqueiosParciaisPorProfissional,
                ocupadosPorProfissional: ctxPrev.ocupadosPorProfissional,
                contagemAtendimentosDia: ctxPrev.contagemAtendimentosDia,
                duracaoFallbackMinutos: duracaoTotalDiaPrev
              });
              alocacoesDiasAnteriores.push(...simFallback.alocacoesSugeridas);
              etapasDescobertasAntecedencia.push(...simFallback.etapasDescobertas);
            } else {
              for (const et of etapasDiaNorm) {
                const fallbackIni = cursorMin + et.offset_minutos;
                const fallbackFim = fallbackIni + et.duracao_minutos;
                etapasDescobertasAntecedencia.push(et.nome_etapa);
                alocacoesDiasAnteriores.push({
                  etapa_id: et.id,
                  nome_etapa: et.nome_etapa,
                  ordem: et.ordem,
                  offset_minutos: et.offset_minutos,
                  duracao_minutos: et.duracao_minutos,
                  hora_inicio: minutesToTimeString(fallbackIni),
                  hora_fim: minutesToTimeString(fallbackFim),
                  data_execucao: dataPrev,
                  dias_antecedencia: et.dias_antecedencia,
                  profissional_id: null,
                  profissional_nome: null,
                  status_alocacao: 'pendente_gerencia'
                });
              }
            }
          }
        });
    }

    const ctxPrincipal = contextoPorData.get(dataStr)!;

    // Determinar janela de funcionamento geral da equipe no dia principal
    let minInicio = Infinity;
    let maxFim = 0;
    ctxPrincipal.expedientePorProfissional.forEach((exp, uid) => {
      if (exp && exp.ativo && !ctxPrincipal.diaInteiroBloqueadoPorProfissional.has(uid)) {
        minInicio = Math.min(minInicio, timeStringToMinutes(exp.hora_inicio));
        maxFim = Math.max(maxFim, timeStringToMinutes(exp.hora_fim));
      }
    });

    if (!Number.isFinite(minInicio) || maxFim <= minInicio) {
      return [];
    }

    const duracaoTotalPrincipal =
      etapasDiaPrincipal.length > 0
        ? Math.max(...etapasDiaPrincipal.map((e) => e.offset_minutos + e.duracao_minutos))
        : Math.max(30, duracaoFallbackMinutos || 60);

    const agoraMs = Date.now();
    const horasAntecedencia = Math.max(0, Number(antecedenciaMinimaHoras || 0));
    const limiteAntecedenciaMs = agoraMs + horasAntecedencia * 60 * 60 * 1000;
    const stepMin = 30;
    const slots: SlotDisponibilidadeEquipe[] = [];

    const criarSlotCandidato = (inicio: number): SlotDisponibilidadeEquipe => {
      if (etapasDiaPrincipal.length > 0) {
        const resultadoSlot = alocarEquipeParaHorarioCandidato({
          inicioBaseMinutos: inicio,
          dataStr,
          etapas: etapasDiaPrincipal,
          expedientePorProfissional: ctxPrincipal.expedientePorProfissional,
          diaInteiroBloqueadoPorProfissional: ctxPrincipal.diaInteiroBloqueadoPorProfissional,
          bloqueiosParciaisPorProfissional: ctxPrincipal.bloqueiosParciaisPorProfissional,
          ocupadosPorProfissional: ctxPrincipal.ocupadosPorProfissional,
          contagemAtendimentosDia: ctxPrincipal.contagemAtendimentosDia,
          duracaoFallbackMinutos: duracaoTotalPrincipal
        });

        const todasAlocs = [...alocacoesDiasAnteriores, ...resultadoSlot.alocacoesSugeridas].sort(
          (a, b) =>
            (a.data_execucao || dataStr).localeCompare(b.data_execucao || dataStr) ||
            a.ordem - b.ordem ||
            a.offset_minutos - b.offset_minutos
        );
        const todasDescobertas = [...etapasDescobertasAntecedencia, ...resultadoSlot.etapasDescobertas];

        return {
          ...resultadoSlot,
          disponivelCompleto: todasDescobertas.length === 0 && todasAlocs.length > 0,
          alocacoesSugeridas: todasAlocs,
          etapasDescobertas: todasDescobertas,
          comboMultiDias,
          excedeLimiteHorasDia,
          duracaoMaximaDiaMinutos,
          motivosEscalonamento
        };
      }

      const fimMin = Math.min(23 * 60 + 59, inicio + Math.min(60, duracaoTotalPrincipal));
      return {
        hora_inicio: minutesToTimeString(inicio),
        hora_fim: minutesToTimeString(fimMin),
        disponivelCompleto: etapasDescobertasAntecedencia.length === 0 && alocacoesDiasAnteriores.length > 0,
        dentroExpediente: true,
        alocacoesSugeridas: alocacoesDiasAnteriores,
        etapasDescobertas: etapasDescobertasAntecedencia,
        comboMultiDias: true,
        excedeLimiteHorasDia,
        duracaoMaximaDiaMinutos,
        motivosEscalonamento
      };
    };

    const duracaoJanelaPrincipal =
      etapasDiaPrincipal.length > 0
        ? duracaoTotalPrincipal
        : Math.min(60, duracaoTotalPrincipal);
    const ultimoInicioPermitido = maxFim - duracaoJanelaPrincipal;

    if (ultimoInicioPermitido < minInicio) {
      return [];
    }

    for (let inicio = minInicio; inicio <= ultimoInicioPermitido; inicio += stepMin) {
      const horaIniStr = minutesToTimeString(inicio);
      const slotInicioMs = new Date(`${dataStr}T${horaIniStr}:00-03:00`).getTime();
      if (slotInicioMs <= agoraMs || (horasAntecedencia > 0 && slotInicioMs < limiteAntecedenciaMs)) {
        continue;
      }
      const slotCandidato = criarSlotCandidato(inicio);
      const iniSlotMin = timeStringToMinutes(slotCandidato.hora_inicio);
      const fimSlotMin = timeStringToMinutes(slotCandidato.hora_fim);
      if (iniSlotMin >= minInicio && fimSlotMin <= maxFim) {
        slots.push(slotCandidato);
      }
    }

    return slots;
  },

  /**
   * Valida um horário específico de um profissional usando EXATAMENTE as mesmas regras
   * de calcularSlotsDisponiveis (fuso America/Fortaleza, antecedência mínima, expediente,
   * bloqueios em profissional_bloqueios_agenda e agendamentos ativos/pré-reservas vigentes),
   * retornando o motivo real em caso de indisponibilidade.
   */
  async validarDisponibilidadeHorarioProfissional(params: {
    lojaId: string;
    produtoId: string;
    profissionalId: string;
    dataStr: string;
    horaInicio: string;
    duracaoMinutos: number;
    ignorarAgendamentoId?: string;
    antecedenciaMinimaHoras?: number;
  }): Promise<ResultadoValidacaoSlotHorario> {
    const {
      lojaId,
      produtoId,
      profissionalId,
      dataStr,
      horaInicio,
      duracaoMinutos,
      ignorarAgendamentoId,
      antecedenciaMinimaHoras = 0
    } = params;

    if (!lojaId || !profissionalId || !dataStr || !horaInicio) {
      return {
        disponivel: false,
        motivo: 'erro_consulta',
        mensagem: 'Dados incompletos para validar a disponibilidade do horário.',
        horariosAlternativos: []
      };
    }

    const partesData = dataStr.split('-').map(Number);
    const [ano, mes, dia] = partesData;
    if (!ano || !mes || !dia || partesData.length !== 3) {
      return {
        disponivel: false,
        motivo: 'erro_consulta',
        mensagem: 'Data inválida para validação do agendamento.',
        horariosAlternativos: []
      };
    }

    const horaNorm = horaInicio.trim().slice(0, 5);
    const duracaoEfetiva = Math.max(duracaoMinutos || 30, 10);
    const slotInicioMin = timeStringToMinutes(horaNorm);
    const slotFimMin = slotInicioMin + duracaoEfetiva;

    const buscarAlternativos = async (): Promise<string[]> => {
      try {
        const slots = await this.calcularSlotsDisponiveis(
          lojaId,
          produtoId,
          profissionalId,
          dataStr,
          duracaoEfetiva,
          ignorarAgendamentoId,
          antecedenciaMinimaHoras
        );
        return slots.filter((s) => s.disponivel).map((s) => s.hora_inicio);
      } catch {
        return [];
      }
    };

    // 1. Comparação temporal unificada no fuso America/Fortaleza (-03:00)
    const agoraMs = Date.now();
    const slotInicioMs = converterDataHoraParaMsNoFuso(dataStr, horaNorm);
    if (slotInicioMs <= agoraMs) {
      return {
        disponivel: false,
        motivo: 'passado',
        mensagem: `O horário das **${horaNorm}** já passou.`,
        horariosAlternativos: await buscarAlternativos()
      };
    }

    const horasAntecedencia = Math.max(0, Number(antecedenciaMinimaHoras || 0));
    if (horasAntecedencia > 0 && slotInicioMs < agoraMs + horasAntecedencia * 60 * 60 * 1000) {
      return {
        disponivel: false,
        motivo: 'antecedencia_minima',
        mensagem: `Esse horário não atende à antecedência mínima de ${horasAntecedencia} hora(s) exigida para agendamento.`,
        horariosAlternativos: await buscarAlternativos()
      };
    }

    // 2. Expediente do profissional
    const diaSemana = new Date(ano, mes - 1, dia, 12, 0, 0).getDay() as DiaSemana;
    const { data: horarios, error: expErr } = await supabase
      .from('profissional_horarios')
      .select('dia_semana, hora_inicio, hora_fim, tem_intervalo, intervalo_inicio, intervalo_fim, ativo')
      .eq('loja_id', lojaId)
      .eq('usuario_id', profissionalId);

    if (expErr) {
      console.error('Erro ao validar expediente do profissional:', expErr);
      return {
        disponivel: false,
        motivo: 'erro_consulta',
        mensagem: 'Não foi possível consultar o expediente do profissional agora.',
        horariosAlternativos: []
      };
    }

    const listaHorarios = (horarios || []) as Array<{
      dia_semana?: number | string | null;
      hora_inicio?: string | null;
      hora_fim?: string | null;
      tem_intervalo?: boolean | null;
      intervalo_inicio?: string | null;
      intervalo_fim?: string | null;
      ativo?: boolean | null;
      trabalha?: boolean | null;
    }>;

    let expediente: (typeof listaHorarios)[number] | undefined;
    if (listaHorarios.length > 0) {
      const regraDia = listaHorarios.find((h) => Number(h.dia_semana) === Number(diaSemana));
      const diaAtivo = regraDia ? (regraDia.ativo ?? regraDia.trabalha ?? true) : false;
      if (!regraDia || !diaAtivo || !regraDia.hora_inicio || !regraDia.hora_fim) {
        return {
          disponivel: false,
          motivo: 'fora_expediente',
          mensagem: 'O profissional não atende neste dia da semana.',
          horariosAlternativos: []
        };
      }
      expediente = regraDia;
    } else {
      if (Number(diaSemana) < 1 || Number(diaSemana) > 5) {
        return {
          disponivel: false,
          motivo: 'fora_expediente',
          mensagem: 'O profissional não atende neste dia da semana.',
          horariosAlternativos: []
        };
      }
      expediente = {
        dia_semana: diaSemana,
        ativo: true,
        hora_inicio: '08:00',
        hora_fim: '18:00',
        tem_intervalo: true,
        intervalo_inicio: '12:00',
        intervalo_fim: '13:00'
      };
    }

    const inicioExpMin = timeStringToMinutes(String(expediente.hora_inicio).slice(0, 5));
    const fimExpMin = timeStringToMinutes(String(expediente.hora_fim).slice(0, 5));
    if (slotInicioMin < inicioExpMin || slotFimMin > fimExpMin) {
      return {
        disponivel: false,
        motivo: 'fora_expediente',
        mensagem: `O horário das **${horaNorm}** está fora do expediente de atendimento (${String(expediente.hora_inicio).slice(0, 5)} às ${String(expediente.hora_fim).slice(0, 5)}).`,
        horariosAlternativos: await buscarAlternativos()
      };
    }

    if (expediente.tem_intervalo && expediente.intervalo_inicio && expediente.intervalo_fim) {
      const intIni = timeStringToMinutes(String(expediente.intervalo_inicio).slice(0, 5));
      const intFim = timeStringToMinutes(String(expediente.intervalo_fim).slice(0, 5));
      if (slotInicioMin < intFim && slotFimMin > intIni) {
        return {
          disponivel: false,
          motivo: 'fora_expediente',
          mensagem: `O horário das **${horaNorm}** coincide com o intervalo de descanso (${String(expediente.intervalo_inicio).slice(0, 5)} às ${String(expediente.intervalo_fim).slice(0, 5)}).`,
          horariosAlternativos: await buscarAlternativos()
        };
      }
    }

    // 3. Bloqueios em profissional_bloqueios_agenda
    const { data: bloqueiosData, error: bloqErr } = await supabase
      .from('profissional_bloqueios_agenda')
      .select('id, dia_inteiro, hora_inicio, hora_fim')
      .eq('loja_id', lojaId)
      .eq('usuario_id', profissionalId)
      .eq('ativo', true)
      .lte('data_inicio', dataStr)
      .gte('data_fim', dataStr);

    if (bloqErr) {
      console.error('Erro ao validar bloqueios de agenda:', bloqErr);
      return {
        disponivel: false,
        motivo: 'erro_consulta',
        mensagem: 'Não foi possível verificar os bloqueios de agenda do profissional agora.',
        horariosAlternativos: []
      };
    }

    if (Array.isArray(bloqueiosData) && bloqueiosData.length > 0) {
      const diaInteiroBloqueado = bloqueiosData.some((b: any) => b.dia_inteiro === true);
      const faixaBloqueada = bloqueiosData.some((b: any) => {
        if (b.dia_inteiro !== false || !b.hora_inicio || !b.hora_fim) return false;
        const bIni = timeStringToMinutes(String(b.hora_inicio));
        const bFim = timeStringToMinutes(String(b.hora_fim));
        return slotInicioMin < bFim && slotFimMin > bIni;
      });
      if (diaInteiroBloqueado || faixaBloqueada) {
        return {
          disponivel: false,
          motivo: 'bloqueio_agenda',
          mensagem: 'O profissional possui um bloqueio ou ausência registrada na agenda para esse horário.',
          horariosAlternativos: diaInteiroBloqueado ? [] : await buscarAlternativos()
        };
      }
    }

    // 4. Agendamentos ativos e pré-reservas não expiradas (via RPC + fallback consistente)
    let ocupados: HorarioOcupado[] = [];
    const { data: ocupadosData, error: rpcErr } = await supabase.rpc(
      'obter_horarios_ocupados_profissional',
      {
        p_loja_id: lojaId,
        p_profissional_id: profissionalId,
        p_data: dataStr
      }
    );

    if (!rpcErr && ocupadosData) {
      ocupados = ocupadosData as HorarioOcupado[];
    } else {
      const { data: directData, error: directErr } = await supabase
        .from('agendamentos_servicos')
        .select('hora_inicio, hora_fim, status_agendamento, expira_em, id')
        .eq('loja_id', lojaId)
        .eq('profissional_id', profissionalId)
        .eq('data_agendamento', dataStr)
        .in('status_agendamento', [
          'agendado',
          'aguardando_alocacao_gerencia',
          'confirmado',
          'em_atendimento',
          'pre_agendado'
        ]);

      if (directErr) {
        console.error('Erro ao consultar agendamentos ocupados na confirmação:', rpcErr, directErr);
        return {
          disponivel: false,
          motivo: 'erro_consulta',
          mensagem: 'Não foi possível verificar os horários ocupados agora devido a uma falha técnica.',
          horariosAlternativos: []
        };
      }

      if (directData) {
        const agoraCheckMs = Date.now();
        ocupados = directData
          .filter((item: any) => {
            if (ignorarAgendamentoId && item.id === ignorarAgendamentoId) return false;
            if (item.status_agendamento === 'pre_agendado') {
              const expMs = item.expira_em ? new Date(item.expira_em).getTime() : 0;
              return Number.isFinite(expMs) && expMs > agoraCheckMs;
            }
            return true;
          })
          .map((item: any) => ({
            hora_inicio: item.hora_inicio,
            hora_fim: item.hora_fim,
            status: item.status_agendamento
          }));
      }
    }

    const conflito = ocupados.some((item) => {
      const oIni = timeStringToMinutes(String(item.hora_inicio));
      const oFim = timeStringToMinutes(String(item.hora_fim));
      return slotInicioMin < oFim && slotFimMin > oIni;
    });

    if (conflito) {
      return {
        disponivel: false,
        motivo: 'ocupado',
        mensagem: `O horário das **${horaNorm}** acabou de ser ocupado por outro cliente.`,
        horariosAlternativos: await buscarAlternativos()
      };
    }

    return {
      disponivel: true,
      horariosAlternativos: []
    };
  },

  /**
   * Persiste os agendamentos de um pedido criado no Catálogo Online (individual ou equipe)
   * e dispara as notificações WhatsApp para cliente ou gerência conforme o caso.
   */
  async criarAgendamentosPedidoCatalogo(params: {
    loja: Loja;
    pedidoId: string;
    clienteId?: string | null;
    clienteNome: string;
    clienteWhatsapp: string;
    enderecoEntregaSnapshot?: string | null;
    itens: Array<{
      itemPedidoId?: string | null;
      produto: Produto;
      agendamento: ItemAgendamentoInfo;
    }>;
  }): Promise<{ inseridos: AgendamentoServico[]; escalonadosGerencia: number }> {
    const { loja, pedidoId, clienteId, clienteNome, clienteWhatsapp, enderecoEntregaSnapshot, itens } = params;
    if (!loja?.id || itens.length === 0) return { inseridos: [], escalonadosGerencia: 0 };

    const offsetLocal = OFFSET_AGENDA_PADRAO;
    const payloads = itens.map(({ itemPedidoId, produto, agendamento }) => {
      const tokenUnico =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `tok_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const ehEquipe =
        agendamento.modo_atendimento === 'equipe' ||
        produto.modo_atendimento === 'equipe' ||
        (agendamento.alocacoes_equipe?.length || 0) > 0;
      const datasAloc = new Set(
        (agendamento.alocacoes_equipe || []).map((al) => al.data_execucao || agendamento.data_agendamento).filter(Boolean)
      );
      const comboMultiDias = Boolean(agendamento.combo_multi_dias) || datasAloc.size > 1;
      const requerGerencia = Boolean(agendamento.requer_acao_gerencia) || comboMultiDias;
      const horaIni = normalizarHoraComSegundos(agendamento.hora_inicio);
      const horaFim = normalizarHoraComSegundos(agendamento.hora_fim);
      const primeiraAlocada = agendamento.alocacoes_equipe?.find((a) => a.profissional_id);

      return {
        loja_id: loja.id,
        pedido_id: pedidoId,
        item_pedido_id: itemPedidoId || null,
        cliente_id: clienteId || null,
        produto_id: produto.id,
        profissional_id: agendamento.profissional_id || primeiraAlocada?.profissional_id || null,
        modo_atendimento: ehEquipe ? 'equipe' : 'individual',
        combo_multi_dias: comboMultiDias,
        requer_acao_gerencia: requerGerencia,
        motivo_escalonamento: requerGerencia
          ? (agendamento.motivo_escalonamento ||
              (comboMultiDias
                ? 'Combo multi-dias pré-montado — aguarda revisão/confirmação da equipe'
                : 'Equipe incompleta no horário solicitado pelo cliente'))
          : null,
        cliente_nome: clienteNome.trim() || 'Cliente',
        cliente_whatsapp: clienteWhatsapp.trim(),
        data_agendamento: agendamento.data_agendamento,
        data_evento: agendamento.data_evento || null,
        hora_evento: agendamento.hora_evento ? normalizarHoraComSegundos(agendamento.hora_evento) : null,
        hora_inicio: horaIni,
        hora_fim: horaFim,
        data_hora_inicio: `${agendamento.data_agendamento}T${horaIni}${offsetLocal}`,
        data_hora_fim: `${agendamento.data_agendamento}T${horaFim}${offsetLocal}`,
        modalidade_local: agendamento.modalidade_local || 'loja',
        cliente_endereco_id:
          agendamento.modalidade_local === 'externo' ? (agendamento.cliente_endereco_id || null) : null,
        endereco_prestacao_snapshot:
          agendamento.modalidade_local === 'externo'
            ? (agendamento.endereco_prestacao_snapshot || enderecoEntregaSnapshot || null)
            : null,
        status_agendamento: 'agendado' as StatusAgendamento,
        observacoes: agendamento.observacoes || null,
        token_confirmacao: tokenUnico
      };
    });

    let { data: gravadosRaw, error: erroAgs } = await supabase
      .from('agendamentos_servicos')
      .insert(payloads)
      .select('*');

    if (
      erroAgs &&
      ((erroAgs.message || '').toLowerCase().includes('data_evento') ||
        (erroAgs.message || '').toLowerCase().includes('hora_evento') ||
        (erroAgs.message || '').toLowerCase().includes('combo_multi_dias'))
    ) {
      const msgLow = (erroAgs.message || '').toLowerCase();
      const payloadsCompat = payloads.map(({ data_evento: _de, hora_evento: _he, combo_multi_dias: _cm, ...rest }) => ({
        ...rest,
        ...(msgLow.includes('combo_multi_dias') ? {} : { combo_multi_dias: _cm })
      }));
      const retryCat = await supabase
        .from('agendamentos_servicos')
        .insert(payloadsCompat)
        .select('*');
      gravadosRaw = retryCat.data;
      erroAgs = retryCat.error;
    }

    if (erroAgs || !gravadosRaw) {
      console.error('Erro ao gravar agendamentos no catálogo:', erroAgs);
      return { inseridos: [], escalonadosGerencia: 0 };
    }

    const alocacoesInserir: Array<Record<string, unknown>> = [];
    let escalonadosGerencia = 0;

    (gravadosRaw as any[]).forEach((agDb, idx) => {
      const orig = itens[idx];
      if (agDb.requer_acao_gerencia || agDb.status_agendamento === 'aguardando_alocacao_gerencia') {
        escalonadosGerencia++;
      }
      if (orig?.agendamento?.alocacoes_equipe && orig.agendamento.alocacoes_equipe.length > 0) {
        for (const aloc of orig.agendamento.alocacoes_equipe) {
          const hi = normalizarHoraComSegundos(aloc.hora_inicio);
          const hf = normalizarHoraComSegundos(aloc.hora_fim);
          const dataExec = aloc.data_execucao || orig.agendamento.data_agendamento;
          alocacoesInserir.push({
            loja_id: loja.id,
            agendamento_id: agDb.id,
            etapa_id: aloc.etapa_id,
            profissional_id: aloc.profissional_id || null,
            data_execucao: dataExec,
            dias_antecedencia: Math.max(0, Math.round(Number(aloc.dias_antecedencia || 0))),
            data_hora_inicio: `${dataExec}T${hi}${offsetLocal}`,
            data_hora_fim: `${dataExec}T${hf}${offsetLocal}`,
            status_alocacao: aloc.profissional_id ? 'alocado' : 'pendente_gerencia'
          });
        }
      }
    });

    if (alocacoesInserir.length > 0) {
      let { error: alocErr } = await supabase
        .from('agendamento_alocacoes_equipe')
        .insert(alocacoesInserir);
      if (
        alocErr &&
        ((alocErr.message || '').toLowerCase().includes('data_execucao') ||
          (alocErr.message || '').toLowerCase().includes('dias_antecedencia'))
      ) {
        const alocsFallback = alocacoesInserir.map(
          ({ data_execucao: _d, dias_antecedencia: _da, ...rest }) => rest
        );
        const retryAloc = await supabase
          .from('agendamento_alocacoes_equipe')
          .insert(alocsFallback);
        alocErr = retryAloc.error;
      }
      if (alocErr) {
        console.warn('[agendamentoService] Erro ao gravar alocações de equipe no catálogo:', alocErr.message);
      }
    }

    const hidratados = await this.hidratarAgendamentosEmMemoria(
      gravadosRaw as Array<Record<string, unknown>>,
      loja.id
    );

    for (const ag of hidratados) {
      if (ag.requer_acao_gerencia || ag.status_agendamento === 'aguardando_alocacao_gerencia') {
        void this.notificarGerenciaEscalonamentoEquipe({
          lojaId: loja.id,
          loja,
          agendamento: ag
        });
      } else if (ag.id) {
        void this.dispararComprovanteAgendamentoAutomatico(loja.id, ag.id, {
          loja,
          agendamentoPreCarregado: ag
        });
      }
    }

    return { inseridos: hidratados, escalonadosGerencia };
  },

  /**
   * 9.1 Motor centralizado e idempotente de disparo automático do Comprovante de Serviço Agendado.
   * Valida flag `lojas.wpp_auto_agendamento_criado`, normaliza WhatsApp, impede duplicidade via
   * trava em memória + `historico_pedidos` e audita falhas em `sistema_logs`.
   */
  async dispararComprovanteAgendamentoAutomatico(
    lojaId: string,
    agendamentoId: string,
    opcoes?: {
      loja?: Partial<Loja> | null;
      agendamentoPreCarregado?: AgendamentoServico | null;
      usuarioId?: string | null;
    }
  ): Promise<{ enviado: boolean; modoEnvio?: string; motivo?: string }> {
    if (!lojaId || !agendamentoId) {
      return { enviado: false, motivo: 'parametros_invalidos' };
    }

    if (
      agendamentosComprovanteDisparadoIds.has(agendamentoId) ||
      agendamentosComprovanteEmAndamentoIds.has(agendamentoId)
    ) {
      return { enviado: false, motivo: 'ja_enviado_ou_em_andamento' };
    }

    agendamentosComprovanteEmAndamentoIds.add(agendamentoId);
    try {
      let ag = opcoes?.agendamentoPreCarregado || null;
      if (!ag || !ag.token_confirmacao || !ag.produto?.nome || (!ag.profissional?.nome_completo && ag.profissional_id)) {
        const { data: rawAg, error: errAg } = await supabase
          .from('agendamentos_servicos')
          .select('*')
          .eq('loja_id', lojaId)
          .eq('id', agendamentoId)
          .maybeSingle();

        if (errAg || !rawAg) {
          return { enviado: false, motivo: 'agendamento_nao_encontrado' };
        }
        const hidratados = await this.hidratarAgendamentosEmMemoria(
          [rawAg as Record<string, unknown>],
          lojaId
        );
        ag = hidratados[0] || (rawAg as unknown as AgendamentoServico);
      }

      if (!ag || ag.status_agendamento === 'cancelado' || ag.requer_acao_gerencia) {
        return { enviado: false, motivo: 'status_nao_elegivel' };
      }

      const foneNormalizado = normalizarTelefoneWhatsappBrasilValido(ag.cliente_whatsapp);
      if (!foneNormalizado) {
        return { enviado: false, motivo: 'sem_whatsapp_valido' };
      }

      let lojaCompleta: Partial<Loja> | null = opcoes?.loja || null;
      if (
        !lojaCompleta ||
        lojaCompleta.wpp_auto_agendamento_criado === undefined ||
        lojaCompleta.whatsapp_auto_ativo === undefined ||
        !lojaCompleta.nome_fantasia
      ) {
        const { data: lojaDb } = await supabase
          .from('lojas')
          .select(
            'id, nome_fantasia, endereco_logradouro, endereco_numero, whatsapp_auto_ativo, whatsapp_saldo, whatsapp_bonus_expira_em, meta_phone_number_id, meta_access_token, wpp_auto_agendamento_criado'
          )
          .eq('id', lojaId)
          .maybeSingle();
        if (lojaDb) {
          lojaCompleta = { ...(lojaCompleta || {}), ...(lojaDb as Partial<Loja>) };
        }
      }

      if (!lojaCompleta?.whatsapp_auto_ativo || lojaCompleta?.wpp_auto_agendamento_criado !== true) {
        return { enviado: false, motivo: 'flag_desativada' };
      }

      const assinatura = `${ag.produto_id}|${ag.data_agendamento}|${(ag.hora_inicio || '').slice(0, 5)}`;

      if (ag.pedido_id) {
        try {
          const { data: histRows } = await supabase
            .from('historico_pedidos')
            .select('id, motivo')
            .eq('loja_id', lojaId)
            .eq('pedido_id', ag.pedido_id)
            .eq('tipo_evento', 'comprovante_agendamento_enviado')
            .limit(20);

          const jaRegistrado = (histRows || []).some(
            (h: { motivo?: string | null }) =>
              Boolean(h?.motivo) && (h.motivo!.includes(ag!.id) || h.motivo!.includes(assinatura))
          );
          if (jaRegistrado) {
            agendamentosComprovanteDisparadoIds.add(agendamentoId);
            return { enviado: false, motivo: 'ja_enviado_historico' };
          }
        } catch {
          // Não bloqueia em fluxos públicos anon
        }
      }

      const configPlat = await configuracoesPlataformaService.obterParametros();
      const urlPublica = configPlat?.url_publica_sistema || obterUrlBasePublica();
      const mensagem = this.gerarMensagemWhatsappAgendamento(
        ag,
        lojaCompleta as Loja,
        'confirmacao_criacao',
        urlPublica
      );

      const resWpp = await whatsappWalletService.dispararNotificacaoHibrida({
        lojaId,
        loja: lojaCompleta,
        telefoneDestino: foneNormalizado,
        mensagem,
        eventoGatilho: 'agendamento_criado',
        pedidoId: ag.pedido_id || null,
        clienteId: ag.cliente_id || null,
        usuarioId: opcoes?.usuarioId || null
      });

      if (resWpp.sucesso && resWpp.modoEnvio !== 'manual_link') {
        agendamentosComprovanteDisparadoIds.add(agendamentoId);
        if (ag.pedido_id) {
          try {
            await supabase.from('historico_pedidos').insert({
              loja_id: lojaId,
              pedido_id: ag.pedido_id,
              usuario_id: opcoes?.usuarioId || null,
              tipo_evento: 'comprovante_agendamento_enviado',
              status_anterior: null,
              status_novo: ag.status_agendamento,
              descricao: `Comprovante de agendamento enviado automaticamente via WhatsApp (${resWpp.modoEnvio}).`,
              motivo: `${ag.id}|${assinatura}`
            });
          } catch {
            // Auditoria não-bloqueante (ex.: RLS anon no catálogo)
          }
        }
        return { enviado: true, modoEnvio: resWpp.modoEnvio };
      }

      logger.warn(
        'agendamentoService',
        'disparo_comprovante_agendamento',
        `Disparo automático não concluído (${resWpp.motivoFallback || resWpp.modoEnvio})`,
        {
          loja_id: lojaId,
          usuario_id: opcoes?.usuarioId || null
        }
      );
      return {
        enviado: false,
        modoEnvio: resWpp.modoEnvio,
        motivo: resWpp.motivoFallback || 'fallback_manual'
      };
    } catch (err: unknown) {
      logger.error('agendamentoService', 'disparo_comprovante_agendamento', err, {
        loja_id: lojaId,
        usuario_id: opcoes?.usuarioId || null
      });
      return { enviado: false, motivo: 'excecao_disparo' };
    } finally {
      agendamentosComprovanteEmAndamentoIds.delete(agendamentoId);
    }
  },

  /**
   * 9.2 Propaga vínculo tardio de cliente (tela de Pedidos) para `agendamentos_servicos`
   * e dispara o comprovante pendente caso o agendamento ainda não tivesse WhatsApp válido.
   */
  async sincronizarClienteAgendamentosDoPedido(params: {
    lojaId: string;
    pedidoId: string;
    clienteId?: string | null;
    clienteNome?: string | null;
    clienteWhatsapp?: string | null;
    loja?: Partial<Loja> | null;
    usuarioId?: string | null;
  }): Promise<{ atualizados: number; disparosAcionados: number }> {
    const { lojaId, pedidoId, clienteId, clienteNome, clienteWhatsapp, loja, usuarioId } = params;
    if (!lojaId || !pedidoId) return { atualizados: 0, disparosAcionados: 0 };

    const { data: ags, error } = await supabase
      .from('agendamentos_servicos')
      .select('id, cliente_whatsapp, status_agendamento')
      .eq('loja_id', lojaId)
      .eq('pedido_id', pedidoId)
      .not('status_agendamento', 'in', '(cancelado,concluido,nao_compareceu)');

    if (error || !ags || ags.length === 0) {
      return { atualizados: 0, disparosAcionados: 0 };
    }

    const nomeFinal = (clienteNome || '').trim() || 'Cliente';
    const foneNovoNormalizado = normalizarTelefoneWhatsappBrasilValido(clienteWhatsapp);
    const foneFinal = (clienteWhatsapp || '').trim();
    let atualizados = 0;
    let disparosAcionados = 0;

    for (const row of ags as Array<{ id: string; cliente_whatsapp?: string | null }>) {
      const estavaSemWhatsapp = !normalizarTelefoneWhatsappBrasilValido(row.cliente_whatsapp);
      const { error: errUpd } = await supabase
        .from('agendamentos_servicos')
        .update({
          cliente_id: clienteId || null,
          cliente_nome: nomeFinal,
          cliente_whatsapp: foneFinal
        })
        .eq('id', row.id)
        .eq('loja_id', lojaId);

      if (!errUpd) {
        atualizados++;
        if (estavaSemWhatsapp && foneNovoNormalizado) {
          disparosAcionados++;
          void this.dispararComprovanteAgendamentoAutomatico(lojaId, row.id, {
            loja,
            usuarioId
          });
        }
      }
    }

    return { atualizados, disparosAcionados };
  },

  /**
   * 9.3 Dupla crítica de conflitos na agenda do cliente (Regra A: sobreposição de horário;
   * Regra B: mesmo serviço duplicado no mesmo dia). Considera `cliente_id` ou WhatsApp normalizado.
   */
  async validarConflitosAgendaCliente(params: {
    lojaId: string;
    produtoId: string;
    profissionalId?: string | null;
    permitirSimultaneoCliente?: boolean;
    dataAgendamento: string;
    horaInicio: string;
    horaFim: string;
    clienteId?: string | null;
    clienteWhatsapp?: string | null;
    ignorarAgendamentoId?: string | null;
    ignorarPedidoId?: string | null;
  }): Promise<ResultadoValidacaoConflitoCliente> {
    const {
      lojaId,
      produtoId,
      profissionalId,
      permitirSimultaneoCliente = false,
      dataAgendamento,
      horaInicio,
      horaFim,
      clienteId,
      clienteWhatsapp,
      ignorarAgendamentoId,
      ignorarPedidoId
    } = params;

    if (!lojaId || !dataAgendamento || !horaInicio || !horaFim) {
      return { conflito: false };
    }

    const foneNorm = normalizarTelefoneWhatsappBrasilValido(clienteWhatsapp);
    if (!clienteId && !foneNorm) {
      return { conflito: false };
    }

    try {
      const { data: rows, error } = await supabase
        .from('agendamentos_servicos')
        .select('*')
        .eq('loja_id', lojaId)
        .eq('data_agendamento', dataAgendamento)
        .not('status_agendamento', 'in', '(cancelado,concluido,nao_compareceu)');

      if (error || !rows || rows.length === 0) {
        return { conflito: false };
      }

      const agoraMs = Date.now();
      const candidatos = (rows as Array<Record<string, unknown>>).filter((r) => {
        if (r.status_agendamento === 'pre_agendado') {
          const expStr = typeof r.expira_em === 'string' ? r.expira_em : '';
          if (!expStr || new Date(expStr).getTime() <= agoraMs) return false;
        }
        if (ignorarAgendamentoId && r.id === ignorarAgendamentoId) return false;
        if (ignorarPedidoId && r.pedido_id === ignorarPedidoId) return false;
        const mesmoClienteId = Boolean(clienteId && r.cliente_id && r.cliente_id === clienteId);
        const foneRow = normalizarTelefoneWhatsappBrasilValido(
          typeof r.cliente_whatsapp === 'string' ? r.cliente_whatsapp : ''
        );
        const mesmoWhatsapp = Boolean(foneNorm && foneRow && telefonesWhatsappBrasilEquivalentes(foneNorm, foneRow));
        return mesmoClienteId || mesmoWhatsapp;
      });

      if (candidatos.length === 0) {
        return { conflito: false };
      }

      const hidratados = await this.hidratarAgendamentosEmMemoria(candidatos, lojaId);
      const novoIniMin = timeStringToMinutes(horaInicio.slice(0, 5));
      const novoFimMin = timeStringToMinutes(horaFim.slice(0, 5));
      const dataFmt = formatarDataPtBr(dataAgendamento);
      let primeiroSimultaneo: ResultadoValidacaoConflitoCliente | null = null;

      for (const ag of hidratados) {
        const exIniStr = (ag.hora_inicio || '').slice(0, 5);
        const exFimStr = (ag.hora_fim || '').slice(0, 5);
        const exIniMin = timeStringToMinutes(exIniStr);
        const exFimMin = timeStringToMinutes(exFimStr);
        const servicoExistente = ag.produto?.nome || 'um serviço';
        const profExistente =
          ag.profissional?.nome_completo ||
          (ag.modo_atendimento === 'equipe' ? 'Equipe Especializada' : 'um profissional');

        // Regra A: Sobreposição de horário (qualquer serviço)
        if (novoIniMin < exFimMin && novoFimMin > exIniMin) {
          const mesmoProduto = Boolean(produtoId && ag.produto_id && ag.produto_id === produtoId);
          const mesmoProfissional = Boolean(profissionalId && ag.profissional_id && ag.profissional_id === profissionalId);
          const permiteConfirmacaoSimultanea = !mesmoProduto && !mesmoProfissional;
          const resultado: ResultadoValidacaoConflitoCliente = {
            conflito: true,
            tipo: 'horario_sobreposto',
            permiteConfirmacaoSimultanea,
            detalhe: {
              origem: 'banco',
              servicoNome: servicoExistente,
              profissionalId: ag.profissional_id || null,
              profissionalNome: profExistente,
              dataAgendamento,
              horaInicio: exIniStr,
              horaFim: exFimStr,
              mesmoProduto,
              mesmoProfissional,
            },
            mensagem: mesmoProfissional
              ? `O profissional ${profExistente} já possui atendimento de ${servicoExistente} no dia ${dataFmt} das ${exIniStr} às ${exFimStr}. Escolha outro horário ou outro profissional.`
              : `Você já possui ${servicoExistente} agendado com ${profExistente} no dia ${dataFmt} das ${exIniStr} às ${exFimStr}. Escolha outro horário.`
          };

          if (!permiteConfirmacaoSimultanea) {
            return resultado;
          }
          if (!permitirSimultaneoCliente && !primeiroSimultaneo) {
            primeiroSimultaneo = resultado;
          }
          continue;
        }

        // Regra B: Mesmo serviço duplicado no mesmo dia (mesmo com outro profissional/horário)
        if (produtoId && ag.produto_id === produtoId) {
          return {
            conflito: true,
            tipo: 'servico_duplicado_dia',
            permiteConfirmacaoSimultanea: false,
            detalhe: {
              origem: 'banco',
              servicoNome: servicoExistente,
              profissionalId: ag.profissional_id || null,
              profissionalNome: profExistente,
              dataAgendamento,
              horaInicio: exIniStr,
              horaFim: exFimStr,
              mesmoProduto: true,
              mesmoProfissional: Boolean(profissionalId && ag.profissional_id && ag.profissional_id === profissionalId),
            },
            mensagem: `Você já tem ${servicoExistente} agendado com ${profExistente} no dia ${dataFmt} às ${exIniStr}.`
          };
        }
      }

      return primeiroSimultaneo || { conflito: false };
    } catch {
      return { conflito: false };
    }
  },

  /**
   * Verifica colisões de horário do cliente combinando itens do carrinho atual e agendamentos ativos no banco.
   * Permite confirmação explícita de atendimento simultâneo quando forem serviços distintos e profissionais distintos.
   */
  async verificarConflitoHorarioCliente(params: {
    lojaId: string;
    produtoId: string;
    produtoNome?: string | null;
    profissionalId?: string | null;
    profissionalNome?: string | null;
    modoAtendimento?: 'individual' | 'equipe' | null;
    dataAgendamento: string;
    horaInicio: string;
    horaFim: string;
    clienteId?: string | null;
    clienteWhatsapp?: string | null;
    itensCarrinho?: ItemLoteConflitoClienteInput[];
    ignorarAgendamentoId?: string | null;
    ignorarPedidoId?: string | null;
  }): Promise<ResultadoValidacaoConflitoCliente> {
    let primeiroSimultaneo: ResultadoValidacaoConflitoCliente | null = null;

    if (params.itensCarrinho && params.itensCarrinho.length > 0) {
      const novoItem: ItemLoteConflitoClienteInput = {
        produtoId: params.produtoId,
        produtoNome: params.produtoNome,
        profissionalId: params.profissionalId,
        profissionalNome: params.profissionalNome,
        modoAtendimento: params.modoAtendimento,
        dataAgendamento: params.dataAgendamento,
        horaInicio: params.horaInicio,
        horaFim: params.horaFim,
      };
      const resCarrinho = validarConflitosAgendaLoteLocal([...params.itensCarrinho, novoItem]);
      if (resCarrinho.conflito) {
        if (!resCarrinho.permiteConfirmacaoSimultanea) {
          return resCarrinho;
        }
        primeiroSimultaneo = resCarrinho;
      }
    }

    if (params.lojaId && (params.clienteId || params.clienteWhatsapp)) {
      const resBanco = await this.validarConflitosAgendaCliente({
        lojaId: params.lojaId,
        produtoId: params.produtoId,
        profissionalId: params.profissionalId,
        dataAgendamento: params.dataAgendamento,
        horaInicio: params.horaInicio,
        horaFim: params.horaFim,
        clienteId: params.clienteId,
        clienteWhatsapp: params.clienteWhatsapp,
        ignorarAgendamentoId: params.ignorarAgendamentoId,
        ignorarPedidoId: params.ignorarPedidoId,
      });
      if (resBanco.conflito) {
        if (!resBanco.permiteConfirmacaoSimultanea) {
          return resBanco;
        }
        if (!primeiroSimultaneo) {
          primeiroSimultaneo = resBanco;
        }
      }
    }

    return primeiroSimultaneo || { conflito: false };
  },

  /**
   * Consulta a próxima data e horário disponíveis na agenda para um serviço nos próximos N dias.
   */
  async buscarProximaDisponibilidadeServico(
    lojaId: string,
    produtoId: string,
    duracaoMinutos = 30,
    diasBusca = 14,
    profissionaisPreCarregados?: UsuarioLoja[],
    antecedenciaMinimaHoras = 0
  ): Promise<ProximaDisponibilidadeServico> {
    if (!lojaId || !produtoId) {
      return { temProfissionais: false, disponivelHoje: false, horariosExemplo: [] };
    }

    const profissionais =
      Array.isArray(profissionaisPreCarregados) && profissionaisPreCarregados.length > 0
        ? profissionaisPreCarregados
        : await this.listarProfissionaisHabilitadosPorServico(lojaId, produtoId);
    if (!profissionais || profissionais.length === 0) {
      return { temProfissionais: false, disponivelHoje: false, horariosExemplo: [] };
    }

    const nomesDiasSemana = [
      'domingo',
      'segunda-feira',
      'terça-feira',
      'quarta-feira',
      'quinta-feira',
      'sexta-feira',
      'sábado',
    ];
    const hojeYmd = obterDataHojeBrasilYmd();
    const totalDias = Math.max(1, diasBusca);

    const montarResultadoDia = (offset: number, dataYmd: string, horariosLivres: Set<string>): ProximaDisponibilidadeServico | null => {
      if (horariosLivres.size === 0) return null;
      const horariosOrdenados = Array.from(horariosLivres).sort();
      const [ano, mes, dia] = dataYmd.split('-').map(Number);
      const diaSemana = ano && mes && dia ? new Date(ano, mes - 1, dia, 12, 0, 0).getDay() : 0;
      return {
        temProfissionais: true,
        disponivelHoje: offset === 0,
        dataYmd,
        dataFormatada: formatarDataPtBr(dataYmd),
        diaSemanaLabel: nomesDiasSemana[diaSemana] || '',
        primeiroHorario: horariosOrdenados[0],
        horariosExemplo: horariosOrdenados,
      };
    };

    if (totalDias <= 3) {
      const resultadosDias = await Promise.all(
        Array.from({ length: totalDias }, async (_, offset) => {
          const dataYmd = offset === 0 ? hojeYmd : somarDiasYmd(hojeYmd, offset);
          const resultados = await Promise.all(
            profissionais.map((prof) =>
              this.calcularSlotsDisponiveis(
                lojaId,
                produtoId,
                prof.id,
                dataYmd,
                duracaoMinutos,
                undefined,
                antecedenciaMinimaHoras
              ).catch(() => [])
            )
          );
          const horariosLivres = new Set<string>();
          for (const slots of resultados) {
            for (const s of slots) {
              if (s.disponivel && s.hora_inicio) {
                horariosLivres.add(s.hora_inicio);
              }
            }
          }
          return montarResultadoDia(offset, dataYmd, horariosLivres);
        })
      );
      const primeiroEncontrado = resultadosDias.find(Boolean);
      if (primeiroEncontrado) return primeiroEncontrado;
      return { temProfissionais: true, disponivelHoje: false, horariosExemplo: [] };
    }

    for (let offset = 0; offset < totalDias; offset++) {
      const dataYmd = offset === 0 ? hojeYmd : somarDiasYmd(hojeYmd, offset);
      const resultados = await Promise.all(
        profissionais.map((prof) =>
          this.calcularSlotsDisponiveis(
            lojaId,
            produtoId,
            prof.id,
            dataYmd,
            duracaoMinutos,
            undefined,
            antecedenciaMinimaHoras
          ).catch(() => [])
        )
      );

      const horariosLivres = new Set<string>();
      for (const slots of resultados) {
        for (const s of slots) {
          if (s.disponivel && s.hora_inicio) {
            horariosLivres.add(s.hora_inicio);
          }
        }
      }

      const encontrado = montarResultadoDia(offset, dataYmd, horariosLivres);
      if (encontrado) return encontrado;
    }

    return { temProfissionais: true, disponivelHoje: false, horariosExemplo: [] };
  },

  /**
   * Busca a primeira data (a partir do offset informado) com disponibilidade real de atendimento.
   */
  async buscarPrimeiraDataDisponivel(params: {
    lojaId: string;
    produtoId: string;
    ehModoEquipe: boolean;
    profissionalId?: string | null;
    duracaoMinutos?: number;
    limiteHorasComboDia?: number;
    diasBusca?: number;
    iniciarEmOffsetDias?: number;
  }): Promise<string | null> {
    const {
      lojaId,
      produtoId,
      ehModoEquipe,
      profissionalId,
      duracaoMinutos = 30,
      limiteHorasComboDia = 6,
      diasBusca = 14,
      iniciarEmOffsetDias = 0,
    } = params;

    if (!lojaId || !produtoId) return null;

    const hojeYmd = obterDataHojeBrasilYmd();
    const totalDias = Math.max(1, diasBusca);
    const inicioOffset = Math.max(0, iniciarEmOffsetDias);

    if (!ehModoEquipe && !profissionalId) {
      const disp = await this.buscarProximaDisponibilidadeServico(lojaId, produtoId, duracaoMinutos, totalDias);
      return disp.dataYmd || null;
    }

    for (let offset = inicioOffset; offset < totalDias; offset++) {
      const dataYmd = offset === 0 ? hojeYmd : somarDiasYmd(hojeYmd, offset);
      if (ehModoEquipe) {
        const slotsEq = await this.calcularDisponibilidadeEquipe(
          lojaId,
          produtoId,
          dataYmd,
          duracaoMinutos,
          0,
          limiteHorasComboDia
        ).catch(() => []);
        if (slotsEq.length > 0) return dataYmd;
      } else if (profissionalId) {
        const slotsInd = await this.calcularSlotsDisponiveis(
          lojaId,
          produtoId,
          profissionalId,
          dataYmd,
          duracaoMinutos
        ).catch(() => []);
        if (slotsInd.some((s) => s.disponivel)) return dataYmd;
      }
    }

    return null;
  },

  /**
   * Registra auditoria e alerta automaticamente Gerentes / Admins / Owner sobre serviço de equipe aguardando escala
   */
  async notificarGerenciaEscalonamentoEquipe(params: {
    lojaId: string;
    loja?: Partial<Loja>;
    agendamento: AgendamentoServico;
    operadorUsuarioId?: string | null;
  }): Promise<void> {
    const { lojaId, agendamento } = params;
    if (!lojaId || !agendamento?.id) return;

    const dataFmt = formatarDataPtBr(agendamento.data_agendamento);
    const horaFmt = (agendamento.hora_inicio || '').slice(0, 5);
    const nomeServico = agendamento.produto?.nome || 'Serviço em Equipe';
    const motivoTexto =
      agendamento.motivo_escalonamento || 'Equipe incompleta no horário solicitado — aguardando alocação gerencial';

    if (agendamento.pedido_id) {
      try {
        await supabase.from('historico_pedidos').insert({
          loja_id: lojaId,
          pedido_id: agendamento.pedido_id,
          usuario_id: params.operadorUsuarioId || null,
          tipo_evento: 'escalonamento_equipe_gerencia',
          status_anterior: null,
          status_novo: 'aguardando_alocacao_gerencia',
          descricao: `Serviço em equipe "${nomeServico}" (${dataFmt} às ${horaFmt}) escalado para montagem de equipe pela Gerência/Owner.`,
          motivo: motivoTexto
        });
      } catch (errHist) {
        console.warn('[agendamentoService] Falha secundária ao auditar escalonamento em historico_pedidos:', errHist);
      }
    }

    try {
      let lojaDados = params.loja;
      if (!lojaDados) {
        const { data } = await supabase
          .from('lojas')
          .select('id, nome_fantasia, whatsapp_auto_ativo, meta_phone_number_id, meta_access_token')
          .eq('id', lojaId)
          .maybeSingle();
        lojaDados = data || undefined;
      }

      if (!lojaDados?.whatsapp_auto_ativo) return;

      const { data: gestores } = await supabase
        .from('usuarios_loja')
        .select('id, nome_completo, perfil, whatsapp_atendimento')
        .eq('loja_id', lojaId)
        .eq('ativo', true)
        .in('perfil', ['owner', 'admin', 'gerente']);

      const telefonesUnicos = new Set<string>();
      const mensagemGerencia = `⚠️ *Escalonamento de Equipe - ${lojaDados.nome_fantasia || 'HUBI'}*

Um agendamento em equipe precisa da confirmação da Gerência/Owner para fechamento da escala:

✂️ *Serviço:* ${nomeServico}
👤 *Cliente:* ${agendamento.cliente_nome}
📅 *Data/Horário:* ${dataFmt} às ${horaFmt}
📌 *Motivo:* ${motivoTexto}

Acesse a *Agenda de Serviços* no sistema e clique em *"Montar / Resolver Equipe"* para definir os profissionais e confirmar ao cliente.`.trim();

      for (const gestor of (gestores || []) as Array<{
        id: string;
        whatsapp_atendimento?: string | null;
      }>) {
        const tel = (gestor.whatsapp_atendimento || '').replace(/\D/g, '');
        if (!tel || telefonesUnicos.has(tel)) continue;
        telefonesUnicos.add(tel);

        await whatsappWalletService.dispararNotificacaoHibrida({
          lojaId,
          loja: lojaDados,
          telefoneDestino: tel,
          mensagem: mensagemGerencia,
          eventoGatilho: 'escalonamento_equipe_gerencia',
          pedidoId: agendamento.pedido_id,
          clienteId: agendamento.cliente_id,
          usuarioId: gestor.id
        });
      }
    } catch (errNotif) {
      console.warn('[agendamentoService] Falha secundária ao notificar gerência sobre escalonamento:', errNotif);
    }
  },

  /**
   * Lista todos os agendamentos de equipe pendentes de definição pela Gerência/Owner (independentemente da data)
   */
  async listarEscalonamentosPendentesLoja(lojaId: string): Promise<AgendamentoServico[]> {
    if (!lojaId) return [];

    const { data, error } = await supabase
      .from('agendamentos_servicos')
      .select('*')
      .eq('loja_id', lojaId)
      .or('status_agendamento.eq.aguardando_alocacao_gerencia,requer_acao_gerencia.eq.true')
      .not('status_agendamento', 'in', '(cancelado,concluido,nao_compareceu)')
      .order('data_agendamento', { ascending: true })
      .order('hora_inicio', { ascending: true });

    if (error || !data || data.length === 0) {
      return [];
    }

    const hidratados = await this.hidratarAgendamentosEmMemoria(
      data as Array<Record<string, unknown>>,
      lojaId
    );
    const comPedidos = await this.anexarPedidosHibridosEmAgendamentos(hidratados, lojaId, {
      filtrarPedidosCancelados: true
    });
    return comPedidos.filter(
      (ag) =>
        ag.status_agendamento !== 'cancelado' &&
        ag.status_agendamento !== 'concluido' &&
        ag.status_agendamento !== 'nao_compareceu'
    );
  },

  /**
   * Verifica conflitos de todos os prestadores da loja nas janelas de cada etapa de um agendamento de equipe
   * para auxiliar Gerente / Owner na montagem ou remanejamento da escala.
   */
  async buscarConflitosEtapasGerencia(
    lojaId: string,
    agendamento: AgendamentoServico
  ): Promise<Record<string, Record<string, ConflitoProfissionalEtapa>>> {
    if (!lojaId || !agendamento?.id) return {};

    const alocacoes = agendamento.alocacoes_equipe || [];
    if (alocacoes.length === 0) return {};

    const { data: prestadoresData } = await supabase
      .from('usuarios_loja')
      .select(SELECT_PROFISSIONAL_PUBLICO)
      .eq('loja_id', lojaId)
      .eq('ativo', true)
      .eq('presta_servicos', true);

    const prestadoresIds = ((prestadoresData || []) as UsuarioLoja[]).map((p) => p.id);
    if (prestadoresIds.length === 0) return {};

    const [agsDiaRes, alocsDiaRes, bloqsRes] = await Promise.all([
      supabase
        .from('agendamentos_servicos')
        .select('id, profissional_id, cliente_nome, hora_inicio, hora_fim, modo_atendimento')
        .eq('loja_id', lojaId)
        .eq('data_agendamento', agendamento.data_agendamento)
        .neq('id', agendamento.id)
        .not('status_agendamento', 'in', '(cancelado,nao_compareceu)'),
      supabase
        .from('agendamento_alocacoes_equipe')
        .select('agendamento_id, profissional_id, data_hora_inicio, data_hora_fim, status_alocacao')
        .eq('loja_id', lojaId)
        .neq('agendamento_id', agendamento.id)
        .eq('status_alocacao', 'alocado')
        .gte('data_hora_inicio', `${agendamento.data_agendamento}T00:00:00`)
        .lte('data_hora_inicio', `${agendamento.data_agendamento}T23:59:59`),
      supabase
        .from('profissional_bloqueios_agenda')
        .select('usuario_id, motivo, dia_inteiro, hora_inicio, hora_fim')
        .eq('loja_id', lojaId)
        .in('usuario_id', prestadoresIds)
        .eq('ativo', true)
        .lte('data_inicio', agendamento.data_agendamento)
        .gte('data_fim', agendamento.data_agendamento)
    ]);

    const agsMap = new Map<string, { cliente_nome?: string }>();
    (agsDiaRes.data || []).forEach((a: any) => agsMap.set(a.id, a));

    const resultado: Record<string, Record<string, ConflitoProfissionalEtapa>> = {};

    const extrairMinutosLocalDeIso = (iso: string): number => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return 0;
      return dt.getHours() * 60 + dt.getMinutes();
    };
    const extrairHoraLocalDeIso = (iso: string): string => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    };

    for (const aloc of alocacoes) {
      const etIni = extrairMinutosLocalDeIso(aloc.data_hora_inicio);
      const etFim = extrairMinutosLocalDeIso(aloc.data_hora_fim);
      const mapaEtapa: Record<string, ConflitoProfissionalEtapa> = {};

      for (const uid of prestadoresIds) {
        let motivoConflito: string | undefined;

        const bloq = (bloqsRes.data || []).find((b: any) => {
          if (b.usuario_id !== uid) return false;
          if (b.dia_inteiro) return true;
          const bi = timeStringToMinutes(String(b.hora_inicio || '00:00'));
          const bf = timeStringToMinutes(String(b.hora_fim || '23:59'));
          return etIni < bf && etFim > bi;
        });
        if (bloq) {
          motivoConflito = `Bloqueio (${bloq.motivo})`;
        }

        if (!motivoConflito) {
          const alocConflito = (alocsDiaRes.data || []).find((row: any) => {
            if (row.profissional_id !== uid) return false;
            const ri = extrairMinutosLocalDeIso(row.data_hora_inicio);
            const rf = extrairMinutosLocalDeIso(row.data_hora_fim);
            return etIni < rf && etFim > ri;
          });
          if (alocConflito) {
            const agInfo = agsMap.get(alocConflito.agendamento_id);
            motivoConflito = `Ocupado ${extrairHoraLocalDeIso(alocConflito.data_hora_inicio)}–${extrairHoraLocalDeIso(alocConflito.data_hora_fim)}${agInfo?.cliente_nome ? ` (${agInfo.cliente_nome})` : ''}`;
          }
        }

        if (!motivoConflito) {
          const agConflito = (agsDiaRes.data || []).find((row: any) => {
            if (row.profissional_id !== uid || row.modo_atendimento === 'equipe') return false;
            const ri = timeStringToMinutes(row.hora_inicio);
            const rf = timeStringToMinutes(row.hora_fim);
            return etIni < rf && etFim > ri;
          });
          if (agConflito) {
            motivoConflito = `Com ${agConflito.cliente_nome || 'cliente'} (${String(agConflito.hora_inicio).slice(0, 5)}–${String(agConflito.hora_fim).slice(0, 5)})`;
          }
        }

        mapaEtapa[uid] = {
          profissional_id: uid,
          ocupado: Boolean(motivoConflito),
          motivo: motivoConflito
        };
      }

      resultado[aloc.etapa_id] = mapaEtapa;
    }

    return resultado;
  },

  /**
   * Resolve definitivamente a alocação de equipe pela Gerência/Owner, confirma o agendamento,
   * registra auditoria e envia confirmação WhatsApp ao cliente.
   */
  async resolverAlocacaoEquipeGerencia(params: {
    lojaId: string;
    loja: Partial<Loja>;
    agendamento: AgendamentoServico;
    gerenteUsuarioId?: string | null;
    alocacoesDefinidas: Array<{
      alocacaoId?: string;
      etapaId: string;
      profissionalId: string;
      dataHoraInicio: string;
      dataHoraFim: string;
    }>;
  }): Promise<{ agendamentoAtualizado: AgendamentoServico; manualUrl?: string | null; envioAutomatico: boolean }> {
    const { lojaId, loja, agendamento, gerenteUsuarioId, alocacoesDefinidas } = params;
    if (!lojaId || !agendamento?.id) {
      throw new Error('Dados inválidos para resolver a equipe do agendamento.');
    }
    if (alocacoesDefinidas.length === 0 || alocacoesDefinidas.some((a) => !a.profissionalId)) {
      throw new Error('Defina um profissional responsável para todas as etapas antes de confirmar.');
    }

    const agoraIso = new Date().toISOString();

    for (const item of alocacoesDefinidas) {
      if (item.alocacaoId) {
        const { error: updAlocErr } = await supabase
          .from('agendamento_alocacoes_equipe')
          .update({
            profissional_id: item.profissionalId,
            status_alocacao: 'alocado' as StatusAlocacaoEquipe
          })
          .eq('id', item.alocacaoId)
          .eq('loja_id', lojaId);
        if (updAlocErr) throw updAlocErr;
      } else {
        const { error: insAlocErr } = await supabase
          .from('agendamento_alocacoes_equipe')
          .insert({
            loja_id: lojaId,
            agendamento_id: agendamento.id,
            etapa_id: item.etapaId,
            profissional_id: item.profissionalId,
            data_hora_inicio: item.dataHoraInicio,
            data_hora_fim: item.dataHoraFim,
            status_alocacao: 'alocado' as StatusAlocacaoEquipe
          });
        if (insAlocErr) throw insAlocErr;
      }
    }

    const liderProfissionalId = alocacoesDefinidas[0]?.profissionalId || null;

    const { data: agAtualizadoRaw, error: updAgErr } = await supabase
      .from('agendamentos_servicos')
      .update({
        profissional_id: liderProfissionalId,
        status_agendamento: 'confirmado' as StatusAgendamento,
        requer_acao_gerencia: false,
        motivo_escalonamento: null,
        resolvido_por_usuario_id: gerenteUsuarioId || null,
        resolvido_em: agoraIso,
        confirmado_pelo_cliente_em: agendamento.confirmado_pelo_cliente_em || agoraIso,
        atualizado_em: agoraIso
      })
      .eq('id', agendamento.id)
      .eq('loja_id', lojaId)
      .select('*')
      .single();

    if (updAgErr || !agAtualizadoRaw) {
      throw updAgErr || new Error('Falha ao atualizar status do agendamento após definir a equipe.');
    }

    const hidratados = await this.hidratarAgendamentosEmMemoria(
      [agAtualizadoRaw as Record<string, unknown>],
      lojaId
    );
    const agendamentoAtualizado = hidratados[0] || (agAtualizadoRaw as unknown as AgendamentoServico);

    if (agendamento.pedido_id) {
      try {
        await supabase.from('historico_pedidos').insert({
          loja_id: lojaId,
          pedido_id: agendamento.pedido_id,
          usuario_id: gerenteUsuarioId || null,
          tipo_evento: 'equipe_alocada_gerencia',
          status_anterior: agendamento.status_agendamento,
          status_novo: 'confirmado',
          descricao: `Equipe completa definida pela Gerência/Owner para "${agendamentoAtualizado.produto?.nome || 'Serviço em Equipe'}" em ${formatarDataPtBr(agendamento.data_agendamento)} às ${(agendamento.hora_inicio || '').slice(0, 5)}.`,
          motivo: 'Resolução de escalonamento gerencial de equipe'
        });
      } catch (errHist) {
        console.warn('[agendamentoService] Falha secundária ao gravar histórico da resolução gerencial:', errHist);
      }
    }

    let manualUrl: string | null = null;
    let envioAutomatico = false;

    if (agendamentoAtualizado.cliente_whatsapp) {
      const mensagem = this.gerarMensagemWhatsappAgendamento(
        agendamentoAtualizado,
        loja as Loja,
        'confirmacao_criacao'
      );
      manualUrl = whatsappWalletService.construirLinkManualWhatsApp(
        agendamentoAtualizado.cliente_whatsapp,
        mensagem
      );
      try {
        const resWpp = await whatsappWalletService.dispararNotificacaoHibrida({
          lojaId,
          loja,
          telefoneDestino: agendamentoAtualizado.cliente_whatsapp,
          mensagem,
          eventoGatilho: 'agendamento_criado',
          pedidoId: agendamentoAtualizado.pedido_id,
          clienteId: agendamentoAtualizado.cliente_id,
          usuarioId: gerenteUsuarioId || null
        });
        envioAutomatico = resWpp.sucesso && resWpp.modoEnvio !== 'manual_link';
        if (resWpp.manualUrl) manualUrl = resWpp.manualUrl;
      } catch (errWpp) {
        console.warn('[agendamentoService] Falha ao enviar confirmação WhatsApp pós-resolução gerencial:', errWpp);
      }
    }

    return {
      agendamentoAtualizado,
      manualUrl,
      envioAutomatico
    };
  },

  /**
   * Verifica conflitos de agenda e bloqueios por colaborador em múltiplas datas
   * para o editor manual de cronograma de combos (ModalGerenciarAgendaCombo).
   */
  async buscarConflitosMultiDatasGerencia(
    lojaId: string,
    agendamentoId: string,
    etapasDraft: Array<{
      key: string;
      etapaId: string;
      dataExecucao: string;
      horaInicio: string;
      horaFim: string;
    }>
  ): Promise<Record<string, Record<string, ConflitoProfissionalEtapa>>> {
    if (!lojaId || !agendamentoId || etapasDraft.length === 0) return {};

    const { data: prestadoresData } = await supabase
      .from('usuarios_loja')
      .select(SELECT_PROFISSIONAL_PUBLICO)
      .eq('loja_id', lojaId)
      .eq('ativo', true)
      .eq('presta_servicos', true);

    const prestadoresIds = ((prestadoresData || []) as UsuarioLoja[]).map((p) => p.id);
    if (prestadoresIds.length === 0) return {};

    const datasUnicas = Array.from(
      new Set(etapasDraft.map((e) => e.dataExecucao).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
    );
    if (datasUnicas.length === 0) return {};

    const mapaPorData = new Map<
      string,
      { ags: any[]; alocs: any[]; bloqs: any[] }
    >();

    await Promise.all(
      datasUnicas.map(async (dataAlvo) => {
        const [agsRes, alocsRes, bloqsRes] = await Promise.all([
          supabase
            .from('agendamentos_servicos')
            .select('id, profissional_id, cliente_nome, hora_inicio, hora_fim, modo_atendimento')
            .eq('loja_id', lojaId)
            .eq('data_agendamento', dataAlvo)
            .neq('id', agendamentoId)
            .not('status_agendamento', 'in', '(cancelado,nao_compareceu)'),
          supabase
            .from('agendamento_alocacoes_equipe')
            .select('agendamento_id, profissional_id, data_hora_inicio, data_hora_fim, status_alocacao')
            .eq('loja_id', lojaId)
            .neq('agendamento_id', agendamentoId)
            .eq('status_alocacao', 'alocado')
            .gte('data_hora_inicio', `${dataAlvo}T00:00:00`)
            .lte('data_hora_inicio', `${dataAlvo}T23:59:59`),
          supabase
            .from('profissional_bloqueios_agenda')
            .select('usuario_id, motivo, dia_inteiro, hora_inicio, hora_fim')
            .eq('loja_id', lojaId)
            .in('usuario_id', prestadoresIds)
            .eq('ativo', true)
            .lte('data_inicio', dataAlvo)
            .gte('data_fim', dataAlvo)
        ]);
        mapaPorData.set(dataAlvo, {
          ags: agsRes.data || [],
          alocs: alocsRes.data || [],
          bloqs: bloqsRes.data || []
        });
      })
    );

    const extrairMinutosLocalDeIso = (iso: string): number => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return 0;
      return dt.getHours() * 60 + dt.getMinutes();
    };
    const extrairHoraLocalDeIso = (iso: string): string => {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
    };

    const resultado: Record<string, Record<string, ConflitoProfissionalEtapa>> = {};

    for (const draft of etapasDraft) {
      const ctxData = mapaPorData.get(draft.dataExecucao);
      if (!ctxData) continue;
      const etIni = timeStringToMinutes(draft.horaInicio || '08:00');
      const etFim = timeStringToMinutes(draft.horaFim || '09:00');
      const agsMap = new Map<string, any>(ctxData.ags.map((a) => [a.id, a]));
      const mapaEtapa: Record<string, ConflitoProfissionalEtapa> = {};

      for (const uid of prestadoresIds) {
        let motivoConflito: string | undefined;

        const bloq = ctxData.bloqs.find((b: any) => {
          if (b.usuario_id !== uid) return false;
          if (b.dia_inteiro) return true;
          const bi = timeStringToMinutes(String(b.hora_inicio || '00:00'));
          const bf = timeStringToMinutes(String(b.hora_fim || '23:59'));
          return etIni < bf && etFim > bi;
        });
        if (bloq) {
          motivoConflito = `Bloqueio (${bloq.motivo})`;
        }

        if (!motivoConflito) {
          const alocConflito = ctxData.alocs.find((row: any) => {
            if (row.profissional_id !== uid) return false;
            const ri = extrairMinutosLocalDeIso(row.data_hora_inicio);
            const rf = extrairMinutosLocalDeIso(row.data_hora_fim);
            return etIni < rf && etFim > ri;
          });
          if (alocConflito) {
            const agInfo = agsMap.get(alocConflito.agendamento_id);
            motivoConflito = `Ocupado ${extrairHoraLocalDeIso(alocConflito.data_hora_inicio)}–${extrairHoraLocalDeIso(alocConflito.data_hora_fim)}${agInfo?.cliente_nome ? ` (${agInfo.cliente_nome})` : ''}`;
          }
        }

        if (!motivoConflito) {
          const agConflito = ctxData.ags.find((row: any) => {
            if (row.profissional_id !== uid || row.modo_atendimento === 'equipe') return false;
            const ri = timeStringToMinutes(row.hora_inicio);
            const rf = timeStringToMinutes(row.hora_fim);
            return etIni < rf && etFim > ri;
          });
          if (agConflito) {
            motivoConflito = `Com ${agConflito.cliente_nome || 'cliente'} (${String(agConflito.hora_inicio).slice(0, 5)}–${String(agConflito.hora_fim).slice(0, 5)})`;
          }
        }

        mapaEtapa[uid] = {
          profissional_id: uid,
          ocupado: Boolean(motivoConflito),
          motivo: motivoConflito
        };
      }

      resultado[draft.key] = mapaEtapa;
      if (!resultado[draft.etapaId]) {
        resultado[draft.etapaId] = mapaEtapa;
      }
    }

    return resultado;
  },

  /**
   * Gera a mensagem estruturada em pt-BR de confirmação do cronograma completo de um Combo
   * com link público interativo.
   */
  gerarMensagemWhatsappAgendaComboConfirmada(
    agendamento: AgendamentoServico,
    loja: Partial<Loja>,
    modo: 'confirmacao' | 'lembrete' = 'confirmacao',
    urlBaseOverride?: string
  ): string {
    const nomeLoja = loja.nome_fantasia || 'Nossa Loja';
    const nomeCliente = agendamento.cliente_nome || 'Cliente';
    const nomeServico = agendamento.produto?.nome || 'Combo de Serviços';
    const urlBase = (urlBaseOverride || obterUrlBasePublica()).replace(/\/+$/, '');
    const linkPublico = `${urlBase}/confirmar-agendamento/${agendamento.token_confirmacao}`;

    const alocsOrdenadas = [...(agendamento.alocacoes_equipe || [])].sort(
      (a, b) =>
        (a.data_execucao || agendamento.data_agendamento).localeCompare(
          b.data_execucao || agendamento.data_agendamento
        ) ||
        a.data_hora_inicio.localeCompare(b.data_hora_inicio)
    );

    const porDia = new Map<string, AgendamentoAlocacaoEquipe[]>();
    for (const al of alocsOrdenadas) {
      const dt =
        al.data_execucao ||
        extrairDataExecucaoDeAlocacao(al.data_hora_inicio, agendamento.data_agendamento);
      const lst = porDia.get(dt) || [];
      lst.push(al);
      porDia.set(dt, lst);
    }

    const blocosDias = Array.from(porDia.entries())
      .map(([dt, etapasDia]) => {
        const linhas = etapasDia
          .map((al) => {
            const hi = new Date(al.data_hora_inicio);
            const hf = new Date(al.data_hora_fim);
            const hIni = Number.isNaN(hi.getTime())
              ? '--:--'
              : `${String(hi.getHours()).padStart(2, '0')}:${String(hi.getMinutes()).padStart(2, '0')}`;
            const hFim = Number.isNaN(hf.getTime())
              ? '--:--'
              : `${String(hf.getHours()).padStart(2, '0')}:${String(hf.getMinutes()).padStart(2, '0')}`;
            const etNome = al.etapa?.nome_etapa || 'Etapa';
            const profNome = al.profissional?.nome_completo || 'Equipe Especializada';
            return `  • ${hIni} às ${hFim} — *${etNome}* (${profNome})`;
          })
          .join('\n');
        return `📅 *${formatarDataPtBr(dt)}*\n${linhas}`;
      })
      .join('\n\n');

    const localTexto =
      agendamento.modalidade_local === 'externo'
        ? agendamento.endereco_prestacao_snapshot
          ? `No seu endereço: ${agendamento.endereco_prestacao_snapshot}`
          : 'No seu endereço'
        : `Na nossa loja: ${loja.endereco_logradouro || ''} ${loja.endereco_numero || ''}`.trim();

    const blocoDataEvento = agendamento.data_evento
      ? `\n🎉 *Data do Evento:* ${formatarDataPtBr(agendamento.data_evento)}${
          agendamento.hora_evento ? ` às ${String(agendamento.hora_evento).slice(0, 5)}` : ''
        }\n`
      : '\n';

    const tituloMensagem =
      modo === 'lembrete'
        ? `⏰ *Lembrete de Cronograma - ${nomeLoja}*`
        : `✨ *Cronograma do Combo Confirmado - ${nomeLoja}*`;
    const saudacaoMensagem =
      modo === 'lembrete'
        ? `Olá, *${nomeCliente}*! Lembrando os horários do seu pacote *${nomeServico}*:`
        : `Olá, *${nomeCliente}*! Organizamos e confirmamos todos os horários do seu pacote *${nomeServico}*:`;

    return `${tituloMensagem}

${saudacaoMensagem}
${blocoDataEvento}
${blocosDias || `📅 *${formatarDataPtBr(agendamento.data_agendamento)}* às ${(agendamento.hora_inicio || '').slice(0, 5)}`}

📍 *Local:* ${localTexto}

📲 *Acompanhe e confirme sua presença no link:*
${linkPublico}

Qualquer dúvida, estamos à disposição!`.trim();
  },

  /**
   * Salva as edições manuais de datas/horários/profissionais do cronograma de um Combo,
   * confirma o agendamento, registra histórico e dispara WhatsApp híbrido.
   */
  async confirmarESalvarAgendaCombo(params: {
    lojaId: string;
    loja: Partial<Loja>;
    agendamento: AgendamentoServico;
    usuarioResponsavelId?: string | null;
    enviarWhatsapp?: boolean;
    etapasEditadas: Array<{
      alocacaoId?: string;
      etapaId: string;
      profissionalId: string;
      dataExecucao: string;
      horaInicio: string;
      horaFim: string;
      diasAntecedencia?: number;
    }>;
  }): Promise<{
    agendamentoAtualizado: AgendamentoServico;
    manualUrl: string | null;
    envioAutomatico: boolean;
    mensagemWhatsapp: string;
  }> {
    const { lojaId, loja, agendamento, usuarioResponsavelId, etapasEditadas, enviarWhatsapp = true } = params;
    const offsetLocal = obterOffsetLocalIso();
    const agoraIso = new Date().toISOString();
    const hojeBrasil = obterDataHojeBrasilYmd();

    for (const et of etapasEditadas) {
      if (!et.profissionalId) {
        throw new Error('Selecione o profissional responsável por todas as etapas antes de confirmar.');
      }
      if (!et.dataExecucao || !et.horaInicio || !et.horaFim) {
        throw new Error('Preencha data e horários válidos para todas as etapas do combo.');
      }
      if (et.dataExecucao < hojeBrasil) {
        throw new Error('Não é possível agendar etapas em datas anteriores a hoje.');
      }
      if (timeStringToMinutes(et.horaFim) <= timeStringToMinutes(et.horaInicio)) {
        throw new Error('O horário de término deve ser posterior ao horário de início em todas as etapas.');
      }

      const hi = normalizarHoraComSegundos(et.horaInicio);
      const hf = normalizarHoraComSegundos(et.horaFim);
      const updatePayload: Record<string, unknown> = {
        profissional_id: et.profissionalId,
        data_execucao: et.dataExecucao,
        dias_antecedencia: Math.max(0, Math.round(Number(et.diasAntecedencia || 0))),
        data_hora_inicio: `${et.dataExecucao}T${hi}${offsetLocal}`,
        data_hora_fim: `${et.dataExecucao}T${hf}${offsetLocal}`,
        status_alocacao: 'alocado'
      };

      const aplicarUpdate = async (payload: Record<string, unknown>) => {
        const query = et.alocacaoId
          ? supabase
              .from('agendamento_alocacoes_equipe')
              .update(payload)
              .eq('id', et.alocacaoId)
              .eq('agendamento_id', agendamento.id)
              .eq('loja_id', lojaId)
          : supabase
              .from('agendamento_alocacoes_equipe')
              .update(payload)
              .eq('etapa_id', et.etapaId)
              .eq('agendamento_id', agendamento.id)
              .eq('loja_id', lojaId);
        return await query;
      };

      let { error: upErr } = await aplicarUpdate(updatePayload);
      if (
        upErr &&
        ((upErr.message || '').toLowerCase().includes('data_execucao') ||
          (upErr.message || '').toLowerCase().includes('dias_antecedencia'))
      ) {
        const { data_execucao: _d, dias_antecedencia: _da, ...fallbackPayload } = updatePayload;
        const retryRes = await aplicarUpdate(fallbackPayload);
        upErr = retryRes.error;
      }

      if (upErr) {
        throw new Error(`Falha ao salvar etapa da agenda do combo: ${upErr.message}`);
      }
    }

    const etapasOrdenadas = [...etapasEditadas].sort(
      (a, b) => a.dataExecucao.localeCompare(b.dataExecucao) || a.horaInicio.localeCompare(b.horaInicio)
    );
    const datasDistintas = new Set(etapasOrdenadas.map((e) => e.dataExecucao));
    const ehMultiDias = datasDistintas.size > 1;
    const etapaPrincipal = etapasOrdenadas[0];
    const ultimaEtapaDiaPrincipal =
      etapasOrdenadas.filter((e) => e.dataExecucao === etapaPrincipal?.dataExecucao).pop() || etapaPrincipal;

    const hiAg = normalizarHoraComSegundos(etapaPrincipal?.horaInicio || agendamento.hora_inicio);
    const hfAg = normalizarHoraComSegundos(ultimaEtapaDiaPrincipal?.horaFim || agendamento.hora_fim);
    const dataPrincipalAg = etapaPrincipal?.dataExecucao || agendamento.data_agendamento;

    const agUpdatePayload: Record<string, unknown> = {
      profissional_id: etapaPrincipal?.profissionalId || agendamento.profissional_id,
      data_agendamento: dataPrincipalAg,
      hora_inicio: hiAg,
      hora_fim: hfAg,
      data_hora_inicio: `${dataPrincipalAg}T${hiAg}${offsetLocal}`,
      data_hora_fim: `${dataPrincipalAg}T${hfAg}${offsetLocal}`,
      combo_multi_dias: ehMultiDias,
      requer_acao_gerencia: false,
      motivo_escalonamento: null,
      status_agendamento: 'confirmado',
      resolvido_por_usuario_id: usuarioResponsavelId || null,
      resolvido_em: agoraIso,
      atualizado_em: agoraIso
    };

    let { data: agAtualizadoRaw, error: updAgErr } = await supabase
      .from('agendamentos_servicos')
      .update(agUpdatePayload)
      .eq('id', agendamento.id)
      .eq('loja_id', lojaId)
      .select('*')
      .single();

    if (updAgErr && (updAgErr.message || '').toLowerCase().includes('combo_multi_dias')) {
      const { combo_multi_dias: _omit, ...fallbackAgPayload } = agUpdatePayload;
      const retryAg = await supabase
        .from('agendamentos_servicos')
        .update(fallbackAgPayload)
        .eq('id', agendamento.id)
        .eq('loja_id', lojaId)
        .select('*')
        .single();
      agAtualizadoRaw = retryAg.data;
      updAgErr = retryAg.error;
    }

    if (updAgErr || !agAtualizadoRaw) {
      throw updAgErr || new Error('Não foi possível confirmar a agenda do combo.');
    }

    const hidratados = await this.hidratarAgendamentosEmMemoria(
      [agAtualizadoRaw as Record<string, unknown>],
      lojaId
    );
    const agendamentoAtualizado = hidratados[0] || (agAtualizadoRaw as unknown as AgendamentoServico);

    if (agendamento.pedido_id) {
      try {
        await supabase.from('historico_pedidos').insert({
          loja_id: lojaId,
          pedido_id: agendamento.pedido_id,
          usuario_id: usuarioResponsavelId || null,
          tipo_evento: 'agenda_combo_confirmada',
          status_anterior: agendamento.status_agendamento,
          status_novo: 'confirmado',
          descricao: `Agenda completa do combo "${agendamentoAtualizado.produto?.nome || 'Combo'}" confirmada (${etapasEditadas.length} etapa(s) em ${datasDistintas.size} dia(s)).`,
          motivo: 'Definição/confirmação de cronograma de combo pela equipe autorizada'
        });
      } catch (errHist) {
        console.warn('[agendamentoService] Aviso ao gravar histórico de agenda de combo:', errHist);
      }
    }

    const mensagemWhatsapp = this.gerarMensagemWhatsappAgendaComboConfirmada(
      agendamentoAtualizado,
      loja
    );
    let manualUrl: string | null = agendamentoAtualizado.cliente_whatsapp
      ? whatsappWalletService.construirLinkManualWhatsApp(
          agendamentoAtualizado.cliente_whatsapp,
          mensagemWhatsapp
        )
      : null;
    let envioAutomatico = false;

    if (enviarWhatsapp && agendamentoAtualizado.cliente_whatsapp) {
      try {
        const resWpp = await whatsappWalletService.dispararNotificacaoHibrida({
          lojaId,
          loja,
          telefoneDestino: agendamentoAtualizado.cliente_whatsapp,
          mensagem: mensagemWhatsapp,
          eventoGatilho: 'agenda_combo_confirmada',
          pedidoId: agendamentoAtualizado.pedido_id,
          clienteId: agendamentoAtualizado.cliente_id,
          usuarioId: usuarioResponsavelId || null
        });
        envioAutomatico = resWpp.sucesso && resWpp.modoEnvio !== 'manual_link';
        if (resWpp.manualUrl) manualUrl = resWpp.manualUrl;
      } catch (errWpp) {
        console.warn('[agendamentoService] Aviso ao disparar WhatsApp de confirmação do combo:', errWpp);
      }
    }

    return {
      agendamentoAtualizado,
      manualUrl,
      envioAutomatico,
      mensagemWhatsapp
    };
  },

  /**
   * Lista a agenda completa do cliente autenticado no Catálogo Online (incluindo etapas de combos multi-dias).
   */
  async listarAgendamentosClienteCatalogo(
    lojaId: string,
    clienteId?: string | null,
    clienteWhatsapp?: string | null
  ): Promise<AgendamentoServico[]> {
    if (!lojaId || (!clienteId && !clienteWhatsapp)) return [];

    try {
      const { data: rpcAgs, error: rpcErr } = await supabase.rpc('obter_agendamentos_cliente_catalogo', {
        p_loja_id: lojaId,
        p_cliente_id: clienteId || null,
        p_cliente_whatsapp: clienteWhatsapp || null
      });

      if (!rpcErr && Array.isArray(rpcAgs)) {
        const agIds = rpcAgs.map((a: any) => String(a.id)).filter(Boolean);
        let etapasMap = new Map<string, AgendamentoAlocacaoEquipe[]>();

        if (agIds.length > 0) {
          const { data: rpcEts, error: etErr } = await supabase.rpc(
            'obter_etapas_agendamentos_cliente_catalogo',
            {
              p_loja_id: lojaId,
              p_agendamento_ids: agIds
            }
          );

          if (!etErr && Array.isArray(rpcEts)) {
            for (const row of rpcEts as any[]) {
              const agId = String(row.agendamento_id || '');
              const lista = etapasMap.get(agId) || [];
              lista.push({
                id: row.alocacao_id,
                loja_id: lojaId,
                agendamento_id: agId,
                etapa_id: row.etapa_id,
                profissional_id: row.profissional_id || null,
                data_execucao:
                  row.data_execucao || extrairDataExecucaoDeAlocacao(row.data_hora_inicio, null),
                dias_antecedencia: Number(row.dias_antecedencia || 0),
                data_hora_inicio: row.data_hora_inicio,
                data_hora_fim: row.data_hora_fim,
                status_alocacao: row.status_alocacao,
                etapa: {
                  id: row.etapa_id,
                  loja_id: lojaId,
                  produto_id: '',
                  ordem: Number(row.ordem || 1),
                  nome_etapa: row.nome_etapa || 'Etapa',
                  offset_minutos: 0,
                  duracao_minutos: Number(row.duracao_minutos || 30),
                  profissionais_ids: row.profissional_id ? [String(row.profissional_id)] : [],
                  ativo: true
                },
                profissional: row.profissional_nome
                  ? ({ id: row.profissional_id || '', nome_completo: row.profissional_nome } as UsuarioLoja)
                  : null
              });
              etapasMap.set(agId, lista);
            }
          }
        }

        return rpcAgs.map((r: any) => ({
          ...(r as AgendamentoServico),
          produto: {
            id: r.produto_id,
            nome: r.produto_nome || 'Serviço Agendado',
            preco_venda_varejo: Number(r.preco_venda_varejo || 0),
            fotos_urls: r.produto_foto_url ? [r.produto_foto_url] : []
          } as Produto,
          profissional: r.profissional_nome
            ? ({ id: r.profissional_id || '', nome_completo: r.profissional_nome } as UsuarioLoja)
            : null,
          alocacoes_equipe: etapasMap.get(String(r.id)) || undefined
        }));
      }
    } catch {
      // Fallback direto abaixo
    }

    // Fallback seguro de leitura direta isolada por loja_id
    let query = supabase
      .from('agendamentos_servicos')
      .select('*')
      .eq('loja_id', lojaId)
      .order('data_agendamento', { ascending: true })
      .order('hora_inicio', { ascending: true })
      .limit(100);

    const foneLimpo = (clienteWhatsapp || '').replace(/\D/g, '');
    if (clienteId && foneLimpo) {
      query = query.or(`cliente_id.eq.${clienteId},cliente_whatsapp.ilike.%${foneLimpo.slice(-8)}%`);
    } else if (clienteId) {
      query = query.eq('cliente_id', clienteId);
    } else if (foneLimpo) {
      query = query.ilike('cliente_whatsapp', `%${foneLimpo.slice(-8)}%`);
    }

    const { data: rawAgs, error: rawErr } = await query;
    if (rawErr || !rawAgs) return [];
    return await this.hidratarAgendamentosEmMemoria(rawAgs as Array<Record<string, unknown>>, lojaId);
  },

  /**
   * Cancela defensivamente todos os agendamentos e alocações ativos vinculados a um pedido cancelado
   */
  async cancelarAgendamentosDoPedido(
    lojaId: string,
    pedidoId: string,
    motivo?: string
  ): Promise<void> {
    if (!lojaId || !pedidoId) return;

    const { data: agendamentosAtivos, error: errBusca } = await supabase
      .from('agendamentos_servicos')
      .select('id')
      .eq('loja_id', lojaId)
      .eq('pedido_id', pedidoId)
      .not('status_agendamento', 'in', '(cancelado,concluido)');

    if (errBusca || !agendamentosAtivos || agendamentosAtivos.length === 0) {
      return;
    }

    const ids = agendamentosAtivos
      .map((a: { id?: string }) => String(a.id || ''))
      .filter(Boolean);
    if (ids.length === 0) return;

    const agoraIso = new Date().toISOString();
    const motivoLimpo = motivo?.trim() || 'Pedido cancelado no painel';

    const { error: errUpdateAg } = await supabase
      .from('agendamentos_servicos')
      .update({
        status_agendamento: 'cancelado',
        requer_acao_gerencia: false,
        cancelado_em: agoraIso,
        motivo_cancelamento: motivoLimpo,
        atualizado_em: agoraIso
      })
      .eq('loja_id', lojaId)
      .in('id', ids);

    if (errUpdateAg) {
      throw errUpdateAg;
    }

    const { error: errUpdateAloc } = await supabase
      .from('agendamento_alocacoes_equipe')
      .update({ status_alocacao: 'cancelado' })
      .eq('loja_id', lojaId)
      .in('agendamento_id', ids)
      .neq('status_alocacao', 'cancelado');

    if (errUpdateAloc) {
      console.warn('[agendamentoService] Aviso ao cancelar alocações do pedido:', errUpdateAloc);
    }
  },

  /**
   * Obtém o teto de encerramento comercial do salão por dia da semana (0..6) em minutos
   * com base na grade ativa de `profissional_horarios` (fallback 18:00 = 1080 min).
   */
  async obterTetoExpedienteSalaoPorDiaSemana(
    lojaId: string,
    profissionaisIds?: string[]
  ): Promise<Record<number, number>> {
    const padrao: Record<number, number> = {
      0: 18 * 60,
      1: 18 * 60,
      2: 18 * 60,
      3: 18 * 60,
      4: 18 * 60,
      5: 18 * 60,
      6: 18 * 60
    };
    if (!lojaId) return padrao;

    try {
      const { data, error } = await supabase
        .from('profissional_horarios')
        .select('dia_semana, hora_fim, usuario_id')
        .eq('loja_id', lojaId)
        .eq('ativo', true);

      if (error || !data || data.length === 0) {
        return padrao;
      }

      const filtroSet =
        profissionaisIds && profissionaisIds.length > 0 ? new Set(profissionaisIds) : null;
      const maxPorDiaFiltrado: Record<number, number> = {};
      const maxPorDiaGeral: Record<number, number> = {};

      for (const row of data as Array<{
        dia_semana?: number | null;
        hora_fim?: string | null;
        usuario_id?: string | null;
      }>) {
        const dia = Number(row.dia_semana);
        if (!Number.isInteger(dia) || dia < 0 || dia > 6 || !row.hora_fim) continue;
        const fimMin = timeStringToMinutes(String(row.hora_fim));
        if (fimMin <= 0) continue;

        maxPorDiaGeral[dia] = Math.max(maxPorDiaGeral[dia] ?? 0, fimMin);
        if (filtroSet && row.usuario_id && filtroSet.has(String(row.usuario_id))) {
          maxPorDiaFiltrado[dia] = Math.max(maxPorDiaFiltrado[dia] ?? 0, fimMin);
        }
      }

      const resultado: Record<number, number> = { ...padrao };
      for (let dia = 0; dia <= 6; dia++) {
        if (maxPorDiaFiltrado[dia]) {
          resultado[dia] = maxPorDiaFiltrado[dia];
        } else if (maxPorDiaGeral[dia]) {
          resultado[dia] = maxPorDiaGeral[dia];
        }
      }
      return resultado;
    } catch {
      return padrao;
    }
  },

  /**
   * Pré-reserva temporária de horário por 5 minutos (status 'pre_agendado') no Catálogo Online.
   * Impede que outro chat reserve o mesmo horário antes da confirmação.
   */
  async preReservarHorarioCatalogo(params: {
    lojaId: string;
    catalogoSessaoId: string;
    produtoId: string;
    profissionalId: string;
    dataAgendamento: string;
    horaInicio: string;
    horaFim: string;
    clienteId?: string | null;
    clienteNome?: string;
    clienteWhatsapp?: string;
    modalidadeLocal?: 'loja' | 'externo';
  }): Promise<{
    sucesso: boolean;
    agendamentoId?: string;
    expiraEm?: string;
    motivo?: string;
    rpcIndisponivel?: boolean;
  }> {
    try {
      const { data, error } = await supabase.rpc('rpc_pre_reservar_horario_catalogo', {
        p_loja_id: params.lojaId,
        p_catalogo_sessao_id: params.catalogoSessaoId,
        p_produto_id: params.produtoId,
        p_profissional_id: params.profissionalId,
        p_data_agendamento: params.dataAgendamento,
        p_hora_inicio: params.horaInicio,
        p_hora_fim: params.horaFim,
        p_cliente_id: params.clienteId || null,
        p_cliente_nome: params.clienteNome || 'Cliente',
        p_cliente_whatsapp: params.clienteWhatsapp || '',
        p_modalidade_local: params.modalidadeLocal || 'loja'
      });

      if (error) {
        if (error.code === 'PGRST202' || error.code === '42883') {
          console.warn('[agendamentoService] rpc_pre_reservar_horario_catalogo ainda não implantada:', error.code, error.message);
          return { sucesso: false, rpcIndisponivel: true, motivo: 'rpc_indisponivel' };
        }
        console.error('[agendamentoService] Erro real em rpc_pre_reservar_horario_catalogo:', {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          lojaId: params.lojaId,
          produtoId: params.produtoId,
          profissionalId: params.profissionalId,
          dataAgendamento: params.dataAgendamento,
          horaInicio: params.horaInicio,
          horaFim: params.horaFim
        });
        return { sucesso: false, motivo: 'erro_rpc' };
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.sucesso) {
        const motivoRetornado = row?.motivo ? String(row.motivo) : 'erro_rpc';
        if (motivoRetornado !== 'ocupado' && motivoRetornado !== 'bloqueio_agenda') {
          console.error('[agendamentoService] rpc_pre_reservar_horario_catalogo retornou sucesso=false:', {
            motivo: motivoRetornado,
            row,
            lojaId: params.lojaId,
            produtoId: params.produtoId,
            profissionalId: params.profissionalId,
            dataAgendamento: params.dataAgendamento,
            horaInicio: params.horaInicio,
            horaFim: params.horaFim
          });
        }
        return { sucesso: false, motivo: motivoRetornado };
      }
      return {
        sucesso: true,
        agendamentoId: row.agendamento_id ? String(row.agendamento_id) : undefined,
        expiraEm: row.expira_em ? String(row.expira_em) : undefined
      };
    } catch (err: any) {
      console.error('[agendamentoService] Exceção ao pré-reservar horário:', {
        message: err?.message || String(err),
        code: err?.code,
        stack: err?.stack
      });
      return { sucesso: false, motivo: 'erro_rpc' };
    }
  },

  /**
   * Renova por +5 minutos o TTL das pré-reservas vigentes ('pre_agendado' e 'pre_venda') da sessão.
   */
  async renovarPreReservaCatalogo(
    lojaId: string,
    catalogoSessaoId: string
  ): Promise<{ renovado: boolean; novoExpiraEm?: string }> {
    if (!lojaId || !catalogoSessaoId) return { renovado: false };
    try {
      const { data, error } = await supabase.rpc('rpc_renovar_pre_reserva_catalogo', {
        p_loja_id: lojaId,
        p_catalogo_sessao_id: catalogoSessaoId
      });
      if (error) {
        if (error.code !== 'PGRST202' && error.code !== '42883') {
          console.warn('[agendamentoService] Aviso ao renovar pré-reserva:', error.message);
        }
        return { renovado: false };
      }
      const row = Array.isArray(data) ? data[0] : data;
      const total = Number(row?.agendamentos_renovados || 0) + Number(row?.pedidos_renovados || 0);
      return {
        renovado: total > 0,
        novoExpiraEm: row?.novo_expira_em ? String(row.novo_expira_em) : undefined
      };
    } catch {
      return { renovado: false };
    }
  },

  /**
   * Cria/atualiza pré-venda de produto (TTL 5 min, status 'pre_venda') e renova pré-agendamentos da sessão.
   */
  async preReservarProdutoCatalogo(params: {
    lojaId: string;
    catalogoSessaoId: string;
    produtoId: string;
    quantidade?: number;
    clienteId?: string | null;
    clienteNome?: string;
    clienteWhatsapp?: string;
  }): Promise<{
    sucesso: boolean;
    pedidoId?: string;
    expiraEm?: string;
    motivo?: string;
  }> {
    try {
      const { data, error } = await supabase.rpc('rpc_pre_reservar_produto_catalogo', {
        p_loja_id: params.lojaId,
        p_catalogo_sessao_id: params.catalogoSessaoId,
        p_produto_id: params.produtoId,
        p_quantidade: params.quantidade ?? 1,
        p_cliente_id: params.clienteId || null,
        p_cliente_nome: params.clienteNome || 'Cliente',
        p_cliente_whatsapp: params.clienteWhatsapp || ''
      });
      if (error) {
        if (error.code !== 'PGRST202' && error.code !== '42883') {
          console.error('[agendamentoService] Erro real em rpc_pre_reservar_produto_catalogo:', {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint
          });
        }
        return { sucesso: false, motivo: 'erro_rpc' };
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.sucesso) {
        return { sucesso: false, motivo: row?.motivo || 'indisponivel' };
      }
      return {
        sucesso: true,
        pedidoId: row.pedido_id ? String(row.pedido_id) : undefined,
        expiraEm: row.expira_em ? String(row.expira_em) : undefined
      };
    } catch {
      return { sucesso: false, motivo: 'erro_rpc' };
    }
  },

  /**
   * Promove atomicamente uma pré-reserva ('pre_agendado' -> 'agendado') ao confirmar no chat.
   */
  async confirmarPreReservaAgendamentoCatalogo(params: {
    lojaId: string;
    catalogoSessaoId: string;
    agendamentoId: string;
    pedidoId: string;
    itemPedidoId?: string | null;
    clienteId?: string | null;
    clienteNome?: string;
    clienteWhatsapp?: string;
  }): Promise<{
    sucesso: boolean;
    agendamentoId?: string;
    motivo?: string;
    rpcIndisponivel?: boolean;
  }> {
    try {
      const { data, error } = await supabase.rpc('rpc_confirmar_pre_reserva_agendamento_catalogo', {
        p_loja_id: params.lojaId,
        p_catalogo_sessao_id: params.catalogoSessaoId,
        p_agendamento_id: params.agendamentoId,
        p_pedido_id: params.pedidoId,
        p_item_pedido_id: params.itemPedidoId || null,
        p_cliente_id: params.clienteId || null,
        p_cliente_nome: params.clienteNome || null,
        p_cliente_whatsapp: params.clienteWhatsapp || null
      });
      if (error) {
        if (error.code === 'PGRST202' || error.code === '42883') {
          return { sucesso: false, rpcIndisponivel: true, motivo: 'rpc_indisponivel' };
        }
        console.warn('[agendamentoService] Erro ao confirmar pré-reserva:', error.message);
        return { sucesso: false, motivo: 'erro_rpc' };
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.sucesso) {
        return { sucesso: false, motivo: row?.motivo || 'nao_encontrado' };
      }
      return {
        sucesso: true,
        agendamentoId: row.agendamento_id ? String(row.agendamento_id) : params.agendamentoId
      };
    } catch {
      return { sucesso: false, motivo: 'erro_rpc' };
    }
  },

  /**
   * Recupera a pré-reserva de agendamento ativa ('pre_agendado' com expira_em > NOW()) da sessão atual.
   * Retorna null caso não exista ou tenha expirado (sem expor PII).
   */
  async buscarPreReservaAtivaCatalogo(
    lojaId: string,
    catalogoSessaoId: string
  ): Promise<{
    agendamentoId: string;
    produtoId: string;
    profissionalId: string;
    dataAgendamento: string;
    horaInicio: string;
    horaFim: string;
    expiraEm: string;
  } | null> {
    if (!lojaId || !catalogoSessaoId) return null;
    try {
      const { data, error } = await supabase.rpc('rpc_obter_pre_reserva_ativa_catalogo', {
        p_loja_id: lojaId,
        p_catalogo_sessao_id: catalogoSessaoId
      });

      if (error) {
        if (error.code !== 'PGRST202' && error.code !== '42883') {
          console.error('[agendamentoService] Erro ao buscar pré-reserva ativa:', {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint
          });
        }
        return null;
      }

      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.agendamento_id || !row?.produto_id || !row?.profissional_id) return null;

      return {
        agendamentoId: String(row.agendamento_id),
        produtoId: String(row.produto_id),
        profissionalId: String(row.profissional_id),
        dataAgendamento: String(row.data_agendamento || '').slice(0, 10),
        horaInicio: String(row.hora_inicio || '').slice(0, 5),
        horaFim: String(row.hora_fim || '').slice(0, 5),
        expiraEm: String(row.expira_em || '')
      };
    } catch {
      return null;
    }
  }
};
