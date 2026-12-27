// =============================================================================
// Tipagens do Módulo de Agendamento de Serviços Omnichannel do HUBI
// =============================================================================

import type { Produto, UsuarioLoja, Cliente, ModoAtendimentoServico } from '../types';

/**
 * Define onde o serviço pode ser prestado
 */
export type LocalPrestacaoServico = 'loja' | 'externo' | 'ambos';

/**
 * Modalidade efetiva de execução do agendamento específico
 */
export type ModalidadeLocalPrestacao = 'loja' | 'externo';

/**
 * Ciclo de vida operacional do agendamento
 */
export type StatusAgendamento =
  | 'pre_agendado'
  | 'agendado'
  | 'aguardando_alocacao_gerencia'
  | 'confirmado'
  | 'em_atendimento'
  | 'concluido'
  | 'cancelado'
  | 'nao_compareceu';

export type StatusAlocacaoEquipe = 'alocado' | 'pendente_gerencia' | 'concluido' | 'cancelado';

export interface ServicoEtapaEquipe {
  id: string;
  loja_id: string;
  produto_id: string;
  ordem: number;
  nome_etapa: string;
  offset_minutos: number;
  duracao_minutos: number;
  dias_antecedencia?: number;
  ativo: boolean;
  criado_em?: string;
  profissionais_ids: string[];
  profissionais?: UsuarioLoja[];
}

export interface ServicoEtapaEquipeInput {
  id?: string;
  ordem: number;
  nome_etapa: string;
  offset_minutos: number;
  duracao_minutos: number;
  dias_antecedencia?: number;
  profissionais_ids: string[];
}

export interface AgendamentoAlocacaoEquipe {
  id: string;
  loja_id: string;
  agendamento_id: string;
  etapa_id: string;
  profissional_id: string | null;
  data_execucao?: string | null;
  dias_antecedencia?: number;
  data_hora_inicio: string;
  data_hora_fim: string;
  status_alocacao: StatusAlocacaoEquipe;
  criado_em?: string;
  etapa?: ServicoEtapaEquipe;
  profissional?: UsuarioLoja | null;
}

export interface AlocacaoEtapaSugerida {
  etapa_id: string;
  nome_etapa: string;
  ordem: number;
  offset_minutos: number;
  duracao_minutos: number;
  data_execucao?: string; // 'YYYY-MM-DD'
  dias_antecedencia?: number;
  hora_inicio: string; // 'HH:MM'
  hora_fim: string; // 'HH:MM'
  profissional_id: string | null;
  profissional_nome: string | null;
  status_alocacao: 'alocado' | 'pendente_gerencia';
}

export interface SlotDisponibilidadeEquipe {
  hora_inicio: string; // 'HH:MM'
  hora_fim: string; // 'HH:MM'
  disponivelCompleto: boolean;
  dentroExpediente: boolean;
  comboMultiDias?: boolean;
  excedeLimiteHorasDia?: boolean;
  duracaoMaximaDiaMinutos?: number;
  motivosEscalonamento?: string[];
  alocacoesSugeridas: AlocacaoEtapaSugerida[];
  etapasDescobertas: string[];
}

export interface ConflitoProfissionalEtapa {
  profissional_id: string;
  ocupado: boolean;
  motivo?: string;
}

/**
 * Dia da semana no formato ISO/PostgreSQL (0 = Domingo a 6 = Sábado)
 */
export type DiaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const DIA_SEMANA_NOMES: Record<DiaSemana, string> = {
  0: 'Domingo',
  1: 'Segunda-feira',
  2: 'Terça-feira',
  3: 'Quarta-feira',
  4: 'Quinta-feira',
  5: 'Sexta-feira',
  6: 'Sábado'
};

/**
 * Vínculo Serviço <-> Colaborador habilitado (public.servico_profissionais)
 */
export interface ServicoProfissional {
  id: string;
  loja_id: string;
  produto_id: string;
  usuario_id: string;
  duracao_customizada_minutos?: number | null;
  comissao_percentual?: number | null;
  ativo: boolean;
  criado_em?: string;

  // Relações opcionais após JOIN
  produto?: Produto;
  usuario?: UsuarioLoja;
}

/**
 * Grade de expediente de trabalho do colaborador por dia da semana (public.profissional_horarios)
 */
export interface ProfissionalHorario {
  id: string;
  loja_id: string;
  usuario_id: string;
  dia_semana: DiaSemana;
  ativo: boolean;
  hora_inicio: string; // Ex: '08:00'
  hora_fim: string; // Ex: '18:00'
  tem_intervalo: boolean;
  intervalo_inicio?: string | null; // Ex: '12:00'
  intervalo_fim?: string | null; // Ex: '13:00'
  criado_em?: string;
  atualizado_em?: string;

  // Relação opcional
  usuario?: UsuarioLoja;
}

/**
 * Registro de agendamento de serviço operacional (public.agendamentos_servicos)
 */
export interface AgendamentoServico {
  id: string;
  loja_id: string;
  pedido_id?: string | null;
  item_pedido_id?: string | null;
  produto_id: string;
  profissional_id: string | null;
  modo_atendimento?: ModoAtendimentoServico;
  requer_acao_gerencia?: boolean;
  combo_multi_dias?: boolean;
  horarios_por_dia?: Record<number, string>;
  motivo_escalonamento?: string | null;
  resolvido_por_usuario_id?: string | null;
  resolvido_em?: string | null;
  cliente_id?: string | null;
  cliente_nome: string;
  cliente_whatsapp: string;
  data_agendamento: string; // Formato 'YYYY-MM-DD'
  data_evento?: string | null; // Formato 'YYYY-MM-DD'
  hora_evento?: string | null; // Formato 'HH:MM' ou 'HH:MM:SS'
  hora_inicio: string; // Formato 'HH:MM' ou 'HH:MM:SS'
  hora_fim: string; // Formato 'HH:MM' ou 'HH:MM:SS'
  duracao_minutos?: number;
  data_hora_inicio: string; // ISO 8601
  data_hora_fim: string; // ISO 8601
  modalidade_local: ModalidadeLocalPrestacao;
  cliente_endereco_id?: string | null;
  endereco_prestacao_snapshot?: string | null;
  status_agendamento: StatusAgendamento;
  token_confirmacao: string;
  lembrete_enviado: boolean;
  lembrete_enviado_em?: string | null;
  confirmado_pelo_cliente_em?: string | null;
  cancelado_em?: string | null;
  motivo_cancelamento?: string | null;
  qtd_remarcacoes: number;
  data_hora_anterior?: string | null;
  remarcado_em?: string | null;
  observacoes?: string | null;
  expira_em?: string | null;
  whatsapp_sessao_id?: string | null;
  catalogo_sessao_id?: string | null;
  criado_por_usuario_id?: string | null;
  criado_em?: string;
  atualizado_em?: string;

  // Relações opcionais populadas em queries compostas
  produto?: Produto;
  profissional?: UsuarioLoja | null;
  alocacoes_equipe?: AgendamentoAlocacaoEquipe[];
  cliente?: Cliente;
  pedido?: {
    id: string;
    numero_pedido: number;
    status?: string;
    status_pagamento?: string | null;
    valor_total?: number;
    valor_pago?: number;
    saldo_devedor?: number;
    valor_servicos?: number;
    valor_produtos?: number;
    cliente_id?: string | null;
    cliente_nome_avulso?: string | null;
    cliente_telefone_avulso?: string | null;
    levar_produto_no_atendimento?: boolean;
  } | null;
  itens_fisicos_levar?: Array<{
    nome_produto: string;
    rotulo_variacao?: string | null;
    quantidade: number;
  }>;
}

/**
 * Representação de faixa de horário ocupada retornada pela RPC pública
 */
export interface HorarioOcupado {
  hora_inicio: string; // 'HH:MM:SS'
  hora_fim: string; // 'HH:MM:SS'
}

/**
 * Slot disponível para seleção pelo cliente ou operador no calendário
 */
export interface SlotHorarioDisponivel {
  hora_inicio: string; // 'HH:MM'
  hora_fim: string; // 'HH:MM'
  disponivel: boolean;
  motivo_indisponibilidade?: string;
}

/**
 * Payload completo retornado pela RPC pública obter_agendamento_por_token_publico
 */
export interface AlocacaoPublicaEtapa {
  alocacao_id: string;
  agendamento_id: string;
  etapa_id: string;
  ordem: number;
  nome_etapa: string;
  data_execucao: string;
  dias_antecedencia: number;
  data_hora_inicio: string;
  data_hora_fim: string;
  profissional_id?: string | null;
  profissional_nome: string;
  especialidade_cargo?: string | null;
  status_alocacao: StatusAlocacaoEquipe;
}

export interface AgendamentoPublicoDetalhes {
  id: string;
  loja_id: string;
  loja_nome: string;
  loja_whatsapp: string;
  loja_slug: string;
  pedido_id?: string | null;
  produto_id: string;
  produto_nome: string;
  duracao_minutos: number;
  preco_venda_varejo: number;
  profissional_id: string;
  profissional_nome: string;
  especialidade_cargo?: string | null;
  cliente_id?: string | null;
  cliente_nome: string;
  cliente_whatsapp: string;
  data_agendamento: string;
  data_evento?: string | null;
  hora_evento?: string | null;
  hora_inicio: string;
  hora_fim: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  modalidade_local: ModalidadeLocalPrestacao;
  endereco_prestacao_snapshot?: string | null;
  status_agendamento: StatusAgendamento;
  modo_atendimento?: ModoAtendimentoServico;
  requer_acao_gerencia?: boolean;
  combo_multi_dias?: boolean;
  eh_combo?: boolean;
  alocacoes_equipe?: AlocacaoPublicaEtapa[];
  token_confirmacao: string;
  lembrete_enviado: boolean;
  confirmado_pelo_cliente_em?: string | null;
  cancelado_em?: string | null;
  motivo_cancelamento?: string | null;
  qtd_remarcacoes: number;
  limite_remarcacoes_cliente: number;
  antecedencia_minima_remarcacao_horas: number;
  data_hora_anterior?: string | null;
  remarcado_em?: string | null;
  observacoes?: string | null;
  criado_em: string;
}

/**
 * Ações permitidas para o cliente final via link público
 */
export type AcaoClienteAgendamento = 'confirmar' | 'cancelar' | 'remarcar';

/**
 * Parâmetros enviados para a RPC processar_acao_cliente_agendamento
 */
export interface ParametrosProcessarAcaoAgendamento {
  p_token: string;
  p_acao: AcaoClienteAgendamento;
  p_nova_data?: string | null; // 'YYYY-MM-DD'
  p_nova_hora_inicio?: string | null; // 'HH:MM'
  p_novo_profissional_id?: string | null;
  p_motivo?: string | null;
}

/**
 * Retorno da RPC processar_acao_cliente_agendamento
 */
export interface ResultadoAcaoAgendamento {
  sucesso: boolean;
  mensagem: string;
  codigo?: string;
  status?: StatusAgendamento;
  nova_data?: string;
  nova_hora_inicio?: string;
  nova_hora_fim?: string;
  qtd_remarcacoes?: number;
}

/**
 * Parâmetros de agenda configurados no nível da loja (tabela public.lojas)
 */
export interface ConfiguracaoAgendaLoja {
  wpp_auto_agendamento_criado: boolean;
  wpp_auto_lembrete_agendamento: boolean;
  wpp_auto_remanejamento_agenda?: boolean;
  wpp_auto_agenda_combo_confirmada?: boolean;
  antecedencia_lembrete_horas: number;
  limite_remarcacoes_cliente: number;
  antecedencia_minima_remarcacao_horas: number;
  limite_horas_combo_dia?: number;
}

/**
 * Motivos padronizados para férias, ausências ou desligamento na agenda
 */
export type MotivoBloqueioAgenda =
  | 'ferias'
  | 'atestado_doenca'
  | 'folga_imprevista'
  | 'desligamento'
  | 'outro';

/**
 * Registro de bloqueio de agenda do profissional (public.profissional_bloqueios_agenda)
 */
export interface ProfissionalBloqueioAgenda {
  id: string;
  loja_id: string;
  usuario_id: string;
  motivo: MotivoBloqueioAgenda;
  data_inicio: string; // 'YYYY-MM-DD'
  data_fim: string; // 'YYYY-MM-DD'
  dia_inteiro: boolean;
  hora_inicio?: string | null; // 'HH:MM' ou 'HH:MM:SS'
  hora_fim?: string | null;
  observacoes?: string | null;
  ativo: boolean;
  criado_por_usuario_id?: string | null;
  criado_em?: string;
  atualizado_em?: string;

  // Relação opcional
  usuario?: UsuarioLoja;
}

/**
 * Agendamento impactado por um período de bloqueio + profissionais substitutos livres no mesmo horário
 */
export interface AgendamentoAfetadoBloqueio {
  agendamento: AgendamentoServico;
  substitutosLivres: UsuarioLoja[];
}

export type TipoAcaoRemanejamento = 'transferir_profissional' | 'remarcar_horario' | 'cancelar';

export interface ItemAcaoRemanejamento {
  agendamento: AgendamentoServico;
  acao: TipoAcaoRemanejamento;
  novoProfissionalId?: string;
  novoProfissionalNome?: string;
  novaData?: string; // 'YYYY-MM-DD'
  novaHoraInicio?: string; // 'HH:MM'
  novaHoraFim?: string; // 'HH:MM'
  motivoCancelamento?: string;
}

export interface ResultadoItemRemanejamento {
  agendamento: AgendamentoServico;
  acao: TipoAcaoRemanejamento;
  sucesso: boolean;
  mensagemErro?: string;
  modoEnvio?: string;
  envioAutomatico: boolean;
  manualUrl?: string | null;
  mensagemTexto: string;
}

export interface ResultadoRemanejamentoEmLote {
  totalProcessados: number;
  totalSucesso: number;
  totalDisparadosAuto: number;
  itens: ResultadoItemRemanejamento[];
}

/**
 * Metadados de agendamento acoplados a um item do carrinho no PDV
 */
export interface ItemAgendamentoInfo {
  profissional_id: string | null;
  profissional_nome: string;
  modo_atendimento?: ModoAtendimentoServico;
  requer_acao_gerencia?: boolean;
  combo_multi_dias?: boolean;
  horarios_por_dia?: Record<number, string>;
  motivo_escalonamento?: string | null;
  alocacoes_equipe?: AlocacaoEtapaSugerida[];
  data_agendamento: string; // 'YYYY-MM-DD'
  data_evento?: string | null; // 'YYYY-MM-DD'
  hora_evento?: string | null; // 'HH:MM'
  hora_inicio: string; // 'HH:MM'
  hora_fim: string; // 'HH:MM'
  modalidade_local: ModalidadeLocalPrestacao; // 'loja' | 'externo'
  cliente_id?: string | null;
  cliente_nome_avulso?: string | null;
  cliente_whatsapp_avulso?: string | null;
  cliente_endereco_id?: string | null;
  endereco_prestacao_snapshot?: string | null;
  observacoes?: string | null;
  atendimentoSimultaneoConfirmado?: boolean;
}
