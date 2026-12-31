import { StatusPedido, Loja, Pedido, PedidoEntrega } from '../types';
import { obterDataOperacaoYMD } from './dataOperacao';
import { formatarDataLocal } from './dateTime';
import { formatarMoeda } from './formatters';
import { calcularProximoVencimentoPorCiclo, obterConfigCicloCliente } from './cadernetaCiclo';
import { ehPedidoRetiradaLoja } from './shippingDisplay';
import { obterRotuloStatusAguardandoAfericao } from './unidadesAferiveis';

export const ROTULOS_STATUS_PEDIDO: Record<string, string> = {
  todos: 'Todos os status',
  pre_venda: 'Pré-venda (WhatsApp)',
  pendente: 'Pendente',
  confirmado: 'Confirmado',
  em_separacao: 'Em separação',
  em_producao: 'Em produção',
  em_expedicao: 'Em expedição',
  envio_pendente: 'Envio Pendente',
  aguardando_envio: 'Aguardando Envio',
  saiu_para_entrega: 'Saiu para Entrega',
  enviado: 'Enviado',
  pronto_para_retirar: 'Pronto para retirar',
  entregue: 'Entregue',
  concluido: 'Concluído',
  vencido: 'Vencido',
  cancelado: 'Cancelado'
};

/**
 * Configuração padrão de fallback caso a loja ainda não possua o nó salvo
 */
export const STATUS_PEDIDOS_ATIVOS_PADRAO = {
  em_separacao: true,
  em_expedicao: true,
  aguardando_envio: true,
  enviado: true,
  entregue: true,
  pronto_para_retirar: true
};

/**
 * Verifica se um status de pedido está ativo nas configurações da loja.
 * - 'todos', 'pendente', 'confirmado', 'concluido', 'cancelado' e 'vencido' são fixos/obrigatórios e sempre ativos.
 * - 'em_separacao', 'em_expedicao', 'aguardando_envio', 'enviado', 'entregue' e 'pronto_para_retirar'
 *   são operacionais opcionais e dependem das colunas tipadas BOOLEAN na tabela lojas (ou fallback para status_pedidos_ativos).
 */
export function isStatusPedidoAtivo(
  statusId: string,
  loja?: Loja | null
): boolean {
  if (['todos', 'pendente', 'confirmado', 'concluido', 'vencido', 'cancelado'].includes(statusId)) {
    return true;
  }

  const configStatus = loja?.configuracoes_extras?.status_pedidos_ativos;

  switch (statusId) {
    case 'em_separacao':
      if (typeof loja?.status_em_separacao === 'boolean') return loja.status_em_separacao;
      return configStatus?.em_separacao ?? configStatus?.em_producao ?? false;
    case 'em_producao':
      if (typeof loja?.status_em_separacao === 'boolean') return loja.status_em_separacao;
      return configStatus?.em_separacao ?? configStatus?.em_producao ?? false;
    case 'em_expedicao':
      if (typeof loja?.status_em_expedicao === 'boolean') return loja.status_em_expedicao;
      return configStatus?.em_expedicao ?? false;
    case 'aguardando_envio':
    case 'envio_pendente':
      if (typeof loja?.status_aguardando_envio === 'boolean') return loja.status_aguardando_envio;
      return configStatus?.aguardando_envio ?? false;
    case 'enviado':
    case 'saiu_para_entrega':
      if (typeof loja?.status_enviado === 'boolean') return loja.status_enviado;
      return configStatus?.enviado ?? configStatus?.saiu_para_entrega ?? false;
    case 'entregue':
      if (typeof loja?.status_entregue === 'boolean') return loja.status_entregue;
      return configStatus?.entregue ?? false;
    case 'pronto_para_retirar':
      if (typeof loja?.status_pronto_para_retirar === 'boolean') return loja.status_pronto_para_retirar;
      return configStatus?.pronto_para_retirar ?? false;
    default: {
      // Verificar se é um status personalizado ativo
      const custom = configStatus?.status_personalizados?.find((s) => s.id === statusId);
      return custom ? Boolean(custom.ativo) : false;
    }
  }
}

/**
 * Retorna a lista de abas visíveis na tela de pedidos conforme a configuração da loja.
 * - Fixas: 'todos', 'pendente', 'confirmado', 'vencido', 'cancelado'
 * - Opcionais: 'em_separacao', 'em_expedicao', 'aguardando_envio', 'enviado', 'entregue', 'pronto_para_retirar'
 */
export function obterAbasStatusVisiveis(loja?: Loja | null): { id: string; label: string }[] {
  const abas: { id: string; label: string }[] = [
    { id: 'todos', label: 'Todos os status' },
    { id: 'pendente', label: 'Pendente' },
    { id: 'confirmado', label: 'Confirmado' }
  ];

  if (isStatusPedidoAtivo('em_separacao', loja)) {
    abas.push({ id: 'em_separacao', label: 'Em separação' });
  }

  if (isStatusPedidoAtivo('em_expedicao', loja)) {
    abas.push({ id: 'em_expedicao', label: 'Em expedição' });
  }

  if (isStatusPedidoAtivo('aguardando_envio', loja)) {
    abas.push({ id: 'aguardando_envio', label: 'Aguardando envio' });
  }

  if (isStatusPedidoAtivo('enviado', loja)) {
    abas.push({ id: 'enviado', label: 'Enviado' });
  }

  if (isStatusPedidoAtivo('entregue', loja)) {
    abas.push({ id: 'entregue', label: 'Entregue' });
  }

  if (isStatusPedidoAtivo('pronto_para_retirar', loja)) {
    abas.push({ id: 'pronto_para_retirar', label: 'Pronto para retirar' });
  }

  // Status personalizados ativos
  const customizados = loja?.configuracoes_extras?.status_pedidos_ativos?.status_personalizados || [];
  customizados.forEach((st) => {
    if (st.ativo) {
      abas.push({ id: st.id, label: st.nome });
    }
  });

  // Abas fixas finais: monitoramento de fiados vencidos e pedidos cancelados
  abas.push({ id: 'vencido', label: 'Vencido' });
  abas.push({ id: 'cancelado', label: 'Cancelado' });

  return abas;
}

export interface ItemVerificacaoServicoInput {
  tipo_item?: string | null;
  produto?: { tipo_item?: string | null } | null;
}

/**
 * Identifica pedidos exclusivos de prestação de serviço (sem produtos físicos),
 * que não exigem etapas logísticas intermediárias de separação ou envio.
 */
export function ehPedidoExclusivoServico(
  itensPedido?: ItemVerificacaoServicoInput[] | null
): boolean {
  if (!Array.isArray(itensPedido) || itensPedido.length === 0) {
    return false;
  }
  return itensPedido.every(
    (item) => (item.tipo_item ?? item.produto?.tipo_item ?? 'produto') === 'servico'
  );
}

/**
 * Retorna as opções disponíveis para alterar o status de um pedido.
 * Respeita estritamente o ciclo de vida:
 * - 'pendente': Evolui para 'confirmado' ou 'cancelado' (ou 'concluido' se exclusivo de serviço).
 * - 'confirmado' e superiores: Nunca podem retornar para 'pendente'.
 * - Pedidos exclusivos de serviço: permitem conclusão direta sem etapas logísticas.
 * - 'cancelado': Sempre disponível como ação de encerramento.
 */
export function obterOpcoesStatusAlteracao(
  loja?: Loja | null,
  statusAtual?: string,
  ehRetiradaBalcao: boolean = false,
  ehExclusivoServico: boolean = false
): { id: StatusPedido; label: string }[] {
  // Pedidos cancelados e concluídos são estados finais consolidados
  if (!statusAtual || statusAtual === 'cancelado' || statusAtual === 'concluido') {
    return [];
  }

  // Pedidos exclusivos de serviço ignoram etapas logísticas de transporte/expedição
  if (ehExclusivoServico) {
    const opcoesServico: { id: StatusPedido; label: string }[] = [];
    if (statusAtual !== 'confirmado') {
      opcoesServico.push({ id: 'confirmado', label: 'Confirmado' });
    }
    opcoesServico.push({ id: 'concluido', label: 'Concluído' });
    opcoesServico.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoesServico;
  }

  // De pendente: permite Confirmado (e Concluído se exclusivo de serviço ou retirada na loja) ou Cancelado
  if (statusAtual === 'pendente') {
    const opcoesPendente: { id: StatusPedido; label: string }[] = [
      { id: 'confirmado', label: 'Confirmado' }
    ];
    if (ehExclusivoServico || ehRetiradaBalcao) {
      opcoesPendente.push({ id: 'concluido', label: 'Concluído' });
    }
    opcoesPendente.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoesPendente;
  }

  const opcoes: { id: StatusPedido; label: string }[] = [];

  // De confirmado: Permite conclusão direta para serviços exclusivos / retirada ou etapas logísticas normais
  if (statusAtual === 'confirmado') {
    if (ehExclusivoServico) {
      opcoes.push({ id: 'concluido', label: 'Concluído' });
    } else {
      if (isStatusPedidoAtivo('em_separacao', loja)) {
        opcoes.push({ id: 'em_separacao', label: 'Em separação' });
      }
      if (!ehRetiradaBalcao && isStatusPedidoAtivo('aguardando_envio', loja)) {
        opcoes.push({ id: 'aguardando_envio', label: 'Aguardando envio' });
      }
      if (ehRetiradaBalcao && isStatusPedidoAtivo('pronto_para_retirar', loja)) {
        opcoes.push({ id: 'pronto_para_retirar', label: 'Pronto para retirar' });
      }
      if (ehRetiradaBalcao) {
        opcoes.push({ id: 'concluido', label: 'Concluído' });
      }
    }
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // De em_separacao: Permite transitar para Em expedição (se ativo), Aguardando envio (se ativo), Pronto para retirar (se ativo), Concluído (serviço/retirada) ou Cancelado
  if (statusAtual === 'em_separacao' || statusAtual === 'em_producao') {
    if (ehExclusivoServico || ehRetiradaBalcao) {
      opcoes.push({ id: 'concluido', label: 'Concluído' });
    }
    if (isStatusPedidoAtivo('em_expedicao', loja)) {
      opcoes.push({ id: 'em_expedicao', label: 'Em expedição' });
    }
    if (!ehRetiradaBalcao && isStatusPedidoAtivo('aguardando_envio', loja)) {
      opcoes.push({ id: 'aguardando_envio', label: 'Aguardando envio' });
    }
    if (isStatusPedidoAtivo('pronto_para_retirar', loja)) {
      opcoes.push({ id: 'pronto_para_retirar', label: 'Pronto para retirar' });
    }
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // De em_expedicao: Permite transitar para Aguardando envio (se ativo), Pronto para retirar (se ativo), Concluído (serviço/retirada) ou Cancelado
  if (statusAtual === 'em_expedicao') {
    if (ehExclusivoServico || ehRetiradaBalcao) {
      opcoes.push({ id: 'concluido', label: 'Concluído' });
    }
    if (!ehRetiradaBalcao && isStatusPedidoAtivo('aguardando_envio', loja)) {
      opcoes.push({ id: 'aguardando_envio', label: 'Aguardando envio' });
    }
    if (isStatusPedidoAtivo('pronto_para_retirar', loja)) {
      opcoes.push({ id: 'pronto_para_retirar', label: 'Pronto para retirar' });
    }
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // De aguardando_envio: Permite transitar para Enviado, Concluído (serviço/retirada) ou Cancelado
  if (statusAtual === 'aguardando_envio' || statusAtual === 'envio_pendente') {
    if (ehExclusivoServico || ehRetiradaBalcao) {
      opcoes.push({ id: 'concluido', label: 'Concluído' });
    }
    if (!ehRetiradaBalcao && isStatusPedidoAtivo('enviado', loja)) {
      opcoes.push({ id: 'enviado', label: 'Enviado' });
    }
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // De enviado: Permite transitar para Entregue, Concluído ou retornar para Aguardando envio (estorno operacional)
  if (statusAtual === 'enviado' || statusAtual === 'saiu_para_entrega') {
    if (isStatusPedidoAtivo('entregue', loja)) {
      opcoes.push({ id: 'entregue', label: 'Entregue' });
    }
    opcoes.push({ id: 'concluido', label: 'Concluído' });
    if (isStatusPedidoAtivo('aguardando_envio', loja)) {
      opcoes.push({ id: 'aguardando_envio', label: 'Retornar para Aguardando envio' });
    }
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // De pronto_para_retirar: Permite transitar para Entregue / Concluído ou Cancelado
  if (statusAtual === 'pronto_para_retirar') {
    if (isStatusPedidoAtivo('entregue', loja)) {
      opcoes.push({ id: 'entregue', label: 'Entregue' });
    }
    opcoes.push({ id: 'concluido', label: 'Concluído' });
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // De entregue: Permite transitar para Concluído
  if (statusAtual === 'entregue') {
    opcoes.push({ id: 'concluido', label: 'Concluído' });
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  // Status especiais (vencido, etc.)
  if (statusAtual === 'vencido') {
    opcoes.push({ id: 'concluido', label: 'Concluído' });
    opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
    return opcoes;
  }

  opcoes.push({ id: 'cancelado', label: 'Cancelar Pedido' });
  return opcoes;
}

/**
 * Valida se uma transição de status é permitida pela Máquina de Estados do pedido.
 */
export function validarTransicaoStatusPedido(
  statusAtual?: string,
  novoStatus?: string,
  estaQuitado: boolean = false,
  ehRetiradaBalcao: boolean = false,
  loja?: Loja | null,
  statusPagamento?: string,
  ehExclusivoServico: boolean = false,
  permitirConclusaoDireta: boolean = false
): { permitido: boolean; motivo?: string; requerPagamento?: boolean } {
  if (!statusAtual || !novoStatus || statusAtual === novoStatus) {
    return { permitido: true };
  }

  // Pedidos cancelados e concluídos são estritamente imutáveis
  if (statusAtual === 'cancelado' || statusAtual === 'concluido') {
    return {
      permitido: false,
      motivo: `Pedidos com status "${ROTULOS_STATUS_PEDIDO[statusAtual] || statusAtual}" são definitivos e não permitem alteração.`
    };
  }

  // Cancelamento é permitido a partir de qualquer estado não final
  if (novoStatus === 'cancelado') {
    return { permitido: true };
  }

  // Validação do status ativo nas configurações da loja
  if (loja && !isStatusPedidoAtivo(novoStatus, loja)) {
    return {
      permitido: false,
      motivo: `O status "${ROTULOS_STATUS_PEDIDO[novoStatus] || novoStatus}" está desativado nas configurações da loja.`
    };
  }

  // Trava financeira: avanços operacionais exigem quitação do pedido ou concessão prévia de crédito (Caderneta/Fiado)
  const statusAvancoOperacional = [
    'em_separacao',
    'em_expedicao',
    'aguardando_envio',
    'enviado',
    'pronto_para_retirar',
    'entregue',
    'concluido'
  ];

  const ehCreditoConcedido = statusPagamento === 'caderneta' || statusPagamento === 'fiado';
  const quitadoEfetivo = estaQuitado || ehCreditoConcedido;

  if (statusAvancoOperacional.includes(novoStatus) && !quitadoEfetivo) {
    return {
      permitido: false,
      motivo: 'Este pedido ainda não foi pago. Efetue o recebimento antes de avançar para separação ou envio.',
      requerPagamento: true
    };
  }

  const podeConcluirDireto = Boolean(
    ehExclusivoServico || ehRetiradaBalcao || permitirConclusaoDireta
  );

  // 1. Status Pendente só pode evoluir para Confirmado (ou Concluído quando liberado para conclusão direta)
  if (statusAtual === 'pendente') {
    const permitidosPendente = podeConcluirDireto ? ['confirmado', 'concluido'] : ['confirmado'];
    if (ehRetiradaBalcao && isStatusPedidoAtivo('pronto_para_retirar', loja)) {
      permitidosPendente.push('pronto_para_retirar');
    }
    if (!permitidosPendente.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'Pedidos pendentes só podem evoluir para Confirmado. Confirme o pedido antes de avançar.'
      };
    }
    return { permitido: true };
  }

  // 2. Não permitir retornar para Pendente
  if (novoStatus === 'pendente') {
    return {
      permitido: false,
      motivo: 'Pedidos confirmados ou operacionais não podem retornar para Pendente.'
    };
  }

  // 3. Regras de transição do fluxo
  if (statusAtual === 'confirmado') {
    const permitidos = ['em_separacao', 'aguardando_envio', 'cancelado'];
    if (ehRetiradaBalcao) permitidos.push('pronto_para_retirar');
    if (podeConcluirDireto) permitidos.push('concluido');
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Confirmado, o pedido pode avançar para Em separação, Aguardando envio ou Pronto para retirar.'
      };
    }
  }

  if (statusAtual === 'em_separacao' || statusAtual === 'em_producao') {
    const permitidos = ['em_expedicao', 'aguardando_envio', 'pronto_para_retirar', 'cancelado'];
    if (podeConcluirDireto) permitidos.push('concluido');
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Em separação, o pedido pode avançar para Em expedição, Aguardando envio ou Pronto para retirar.'
      };
    }
  }

  if (statusAtual === 'em_expedicao') {
    const permitidos = ['aguardando_envio', 'pronto_para_retirar', 'cancelado'];
    if (podeConcluirDireto) permitidos.push('concluido');
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Em expedição, o pedido pode avançar para Aguardando envio ou Pronto para retirar.'
      };
    }
  }

  if (statusAtual === 'aguardando_envio' || statusAtual === 'envio_pendente') {
    const permitidos = ['enviado', 'cancelado'];
    if (ehRetiradaBalcao) {
      permitidos.push('pronto_para_retirar', 'confirmado');
    }
    if (podeConcluirDireto) permitidos.push('concluido');
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Aguardando envio, o pedido pode avançar para Enviado ou Cancelado.'
      };
    }
  }

  if (statusAtual === 'enviado' || statusAtual === 'saiu_para_entrega') {
    const permitidos = ['entregue', 'concluido', 'aguardando_envio', 'cancelado'];
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Enviado, o pedido pode avançar para Entregue, Concluído ou retornar para Aguardando envio.'
      };
    }
  }

  if (statusAtual === 'pronto_para_retirar') {
    const permitidos = ['entregue', 'concluido', 'cancelado'];
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Pronto para retirar, o pedido pode avançar para Entregue, Concluído ou Cancelado.'
      };
    }
  }

  if (statusAtual === 'entregue') {
    const permitidos = ['concluido', 'cancelado'];
    if (!permitidos.includes(novoStatus)) {
      return {
        permitido: false,
        motivo: 'A partir de Entregue, o pedido pode ser finalizado como Concluído.'
      };
    }
  }

  return { permitido: true };
}

/**
 * Determina se um pedido pode ser editado no carrinho/PDV.
 *
 * Cenários permitidos:
 * 1. status === 'pendente'
 * 2. status === 'aguardando_envio',
 *    DESDE QUE status_pagamento === 'aguardando_pagamento'.
 *
 * Bloqueios mantidos:
 * - Se status_pagamento === 'pago' (exceto status estrito 'pendente')
 * - Se em trânsito ou finalizado: 'saiu_para_entrega', 'enviado', 'concluido', 'cancelado'
 */
export function podeEditarPedido(
  pedidoOuStatus?: { status?: string; status_pagamento?: string } | string | null,
  statusPagamento?: string
): boolean {
  if (!pedidoOuStatus) return false;

  const status = typeof pedidoOuStatus === 'string' ? pedidoOuStatus : pedidoOuStatus.status;
  const statusPag = typeof pedidoOuStatus === 'object' ? pedidoOuStatus.status_pagamento : statusPagamento;

  if (!status) return false;

  // Bloqueio mantido: pedidos concluídos, cancelados ou em trânsito/expedição externa
  const statusBloqueados = ['enviado', 'entregue', 'concluido', 'cancelado'];
  if (statusBloqueados.includes(status)) {
    return false;
  }

  // 1. Status 'pendente': sempre permitido
  if (status === 'pendente') {
    return true;
  }

  // 2. Status 'aguardando_envio':
  // Permitido DESDE QUE o status_pagamento seja 'aguardando_pagamento' (ou não esteja pago)
  if (status === 'aguardando_envio') {
    const ehPago = statusPag === 'pago';
    const ehAguardando = statusPag === 'aguardando_pagamento' || !statusPag || statusPag === 'pendente';
    return !ehPago && ehAguardando;
  }

  return false;
}

/**
 * Informa se o status do pedido permite edição estrutural do carrinho (itens e quantidades).
 */
export function podeEditarItensPedido(status?: string, statusPagamento?: string): boolean {
  return podeEditarPedido(status, statusPagamento);
}

/**
 * Informa se o status do pedido permite aplicar ou alterar descontos.
 */
export function podeEditarDescontoPedido(status?: string, statusPagamento?: string): boolean {
  return podeEditarPedido(status, statusPagamento);
}

/**
 * Calcula a data de vencimento da caderneta com base no dia fixo do ciclo.
 * Exemplo: se o dia fixo for 10 e a compra for em 24/10/2026, vence em 10/11/2026.
 * Se a compra for em 05/10/2026, vence em 10/10/2026.
 */
export function calcularVencimentoCaderneta(dataCompra: string | Date, diaFixo: number = 10): string {
  const d = new Date(dataCompra);
  if (isNaN(d.getTime())) return obterDataOperacaoYMD();

  const ano = d.getFullYear();
  const mes = d.getMonth();
  const diaCompra = d.getDate();

  let anoVenc = ano;
  let mesVenc = mes;

  if (diaCompra >= diaFixo) {
    mesVenc += 1;
    if (mesVenc > 11) {
      mesVenc = 0;
      anoVenc += 1;
    }
  }

  const ultimoDiaMesVenc = new Date(anoVenc, mesVenc + 1, 0).getDate();
  const diaEfetivo = Math.min(diaFixo, ultimoDiaMesVenc);

  const mesStr = String(mesVenc + 1).padStart(2, '0');
  const diaStr = String(diaEfetivo).padStart(2, '0');
  return `${anoVenc}-${mesStr}-${diaStr}`;
}

/**
 * Obtém a data de vencimento formatada e indicador de vencimento de um pedido com fiado ou caderneta.
 */
export function obterInfoVencimentoFiado(pedido: any, loja?: any): {
  dataIso: string | null;
  formatada: string;
  estaVencido: boolean;
  temVencimento: boolean;
} {
  const ehCaderneta = Boolean(
    pedido?.eh_venda_caderneta ||
    pedido?.eh_pagamento_caderneta ||
    (pedido?.pagamentos || []).some((p: any) => p.eh_pagamento_caderneta || p.forma_pagamento?.tipo === 'caderneta' || p.tipo === 'caderneta')
  );

  let dataVenc: string | null = pedido?.data_vencimento_fiado || null;

  if (ehCaderneta) {
    const dataRef = pedido?.data_venda || pedido?.criado_em || new Date().toISOString();
    const configCiclo = obterConfigCicloCliente(pedido?.cliente, loja);
    dataVenc = calcularProximoVencimentoPorCiclo(configCiclo, new Date(dataRef), false);
  } else {
    if (!dataVenc && pedido?.metadados) {
      try {
        const meta = typeof pedido.metadados === 'string' ? JSON.parse(pedido.metadados) : pedido.metadados;
        dataVenc = meta?.data_vencimento_fiado || null;
      } catch (e) {}
    }

    // Se não houver data explícita, calcular com base no prazo da forma fiado ou 30 dias a partir da venda
    if (!dataVenc && (pedido?.data_venda || pedido?.criado_em)) {
      let diasPrazo = 30;
      const pagFiado = (pedido?.pagamentos || []).find((p: any) => p.eh_pagamento_fiado || p.forma_pagamento?.tipo === 'fiado');
      if (pagFiado?.forma_pagamento?.prazo_dias) {
        diasPrazo = Number(pagFiado.forma_pagamento.prazo_dias) || 30;
      }
      const dataRef = new Date(pedido.data_venda || pedido.criado_em);
      dataRef.setDate(dataRef.getDate() + diasPrazo);
      const ano = dataRef.getFullYear();
      const mes = String(dataRef.getMonth() + 1).padStart(2, '0');
      const dia = String(dataRef.getDate()).padStart(2, '0');
      dataVenc = `${ano}-${mes}-${dia}`;
    }
  }

  const hoje = obterDataOperacaoYMD();
  if (!dataVenc) {
    dataVenc = hoje;
  }

  // Regra: Vencido apenas a partir do dia seguinte ao vencimento.
  // Exemplo: Se vence dia 10, no dia 10 ainda está a vencer. Só considera vencido no dia 11 (dataVenc < hoje).
  const estaVencido = dataVenc < hoje;

  let formatada = '-';
  try {
    const [ano, mes, dia] = dataVenc.split('-');
    if (ano && mes && dia) {
      formatada = `${dia}/${mes}/${ano}`;
    } else {
      formatada = formatarDataLocal(dataVenc);
    }
  } catch {
    formatada = dataVenc;
  }

  return {
    dataIso: dataVenc,
    formatada,
    estaVencido,
    temVencimento: !!dataVenc && formatada !== '-'
  };
}

/**
 * Retorna true se o pedido ou status informado for 'cancelado'.
 */
export function isPedidoCancelado(pedidoOuStatus?: { status?: string } | string | null): boolean {
  if (!pedidoOuStatus) return false;
  const status = typeof pedidoOuStatus === 'string' ? pedidoOuStatus : pedidoOuStatus.status;
  return status === 'cancelado';
}

/**
 * Mapeamento e rótulos oficiais de Status de Pagamento no HUBI
 */
export const ROTULOS_STATUS_PAGAMENTO: Record<string, string> = {
  aguardando_pesagem: 'Aguardando Pesagem',
  aguardando_pagamento: 'Aguardando Pagamento',
  pago: 'Pago',
  parcialmente_pago: 'Parcial',
  fiado: 'Fiado',
  caderneta: 'Caderneta',
  cancelado: 'Cancelado'
};

export function obterRotuloStatusPagamento(
  status?: string | null,
  itens?: Array<Record<string, unknown>> | null
): string {
  if (!status) return 'Aguardando Pagamento';
  if (status === 'aguardando_pesagem' && Array.isArray(itens) && itens.length > 0) {
    return obterRotuloStatusAguardandoAfericao(itens);
  }
  return ROTULOS_STATUS_PAGAMENTO[status] || status;
}

export function obterEstiloBadgeStatusPagamento(status?: string | null): {
  bg: string;
  text: string;
  border: string;
  dot: string;
} {
  switch (status) {
    case 'aguardando_pesagem':
      return {
        bg: 'bg-amber-500/20',
        text: 'text-amber-500 dark:text-amber-300',
        border: 'border-amber-500/40',
        dot: 'bg-amber-500'
      };
    case 'pago':
      return {
        bg: 'bg-emerald-500/15',
        text: 'text-emerald-500 dark:text-emerald-400',
        border: 'border-emerald-500/30',
        dot: 'bg-emerald-500'
      };
    case 'fiado':
    case 'caderneta':
      return {
        bg: 'bg-purple-500/15',
        text: 'text-purple-400 dark:text-purple-300',
        border: 'border-purple-500/30',
        dot: 'bg-purple-500'
      };
    case 'parcialmente_pago':
      return {
        bg: 'bg-amber-500/15',
        text: 'text-amber-500 dark:text-amber-400',
        border: 'border-amber-500/30',
        dot: 'bg-amber-500'
      };
    case 'aguardando_pagamento':
    default:
      return {
        bg: 'bg-amber-500/15',
        text: 'text-amber-400 dark:text-amber-300',
        border: 'border-amber-500/30',
        dot: 'bg-amber-500'
      };
  }
}

export interface InfoPagamentoEntrega {
  tipo: 'credito' | 'debito' | 'dinheiro';
  badgeTexto: string;
  valorTotal: number;
  pagaCom?: number;
  troco?: number;
  temTroco: boolean;
  parcelas?: number;
  valorParcela?: number;
  mensagemPopover: string;
}

export function extrairInfoPagamentoEntrega(pedido: Pedido | null | undefined): InfoPagamentoEntrega | null {
  if (!pedido) return null;
  const valorTotal = Number(pedido.valor_total || 0);

  // 1. Verificar em pagamentos_previstos
  const previstos = (pedido as any).pagamentos_previstos || [];
  const prevDinheiro = Array.isArray(previstos)
    ? previstos.find((p: any) => p.forma_tipo === 'dinheiro' || (p.forma_nome || '').toLowerCase().includes('dinheiro'))
    : undefined;
  const prevCredito = Array.isArray(previstos)
    ? previstos.find((p: any) =>
        p.forma_tipo === 'cartao_credito' ||
        p.forma_tipo === 'credito' ||
        (p.forma_nome || '').toLowerCase().includes('crédito') ||
        (p.forma_nome || '').toLowerCase().includes('credito')
      )
    : undefined;
  const prevDebito = Array.isArray(previstos)
    ? previstos.find((p: any) =>
        p.forma_tipo === 'cartao_debito' ||
        p.forma_tipo === 'debito' ||
        (p.forma_nome || '').toLowerCase().includes('débito') ||
        (p.forma_nome || '').toLowerCase().includes('debito')
      )
    : undefined;

  // 2. Extrair dados de valor entregue / troco
  let pagaCom: number | undefined = undefined;
  if (prevDinheiro?.valor_entregue && Number(prevDinheiro.valor_entregue) > 0) {
    pagaCom = Number(prevDinheiro.valor_entregue);
  }
  if (!pagaCom && (pedido as any).troco_para && Number((pedido as any).troco_para) > 0) {
    pagaCom = Number((pedido as any).troco_para);
  }
  if (!pagaCom && (pedido.metadados as any)?.troco_para) {
    pagaCom = Number((pedido.metadados as any).troco_para);
  }
  if (!pagaCom && (pedido.metadados as any)?.valor_entregue) {
    pagaCom = Number((pedido.metadados as any).valor_entregue);
  }
  if (!pagaCom && pedido.observacoes) {
    const match = pedido.observacoes.match(/troco\s*(?:para)?\s*R?\$?\s*([\d.,]+)/i);
    if (match && match[1]) {
      const clean = match[1].replace(/\./g, '').replace(',', '.');
      const num = parseFloat(clean);
      if (!isNaN(num) && num > 0) {
        pagaCom = num;
      }
    }
  }

  // 3. Identificar tipo de pagamento presencial
  let tipo: 'credito' | 'debito' | 'dinheiro' | null = null;

  if (prevDinheiro) {
    tipo = 'dinheiro';
  } else if (prevCredito) {
    tipo = 'credito';
  } else if (prevDebito) {
    tipo = 'debito';
  } else {
    // Fallback para forma_pagamento_catalogo e forma_pagamento nativa
    const fpc = String((pedido as any).forma_pagamento_catalogo || (pedido as any).forma_pagamento || (pedido.metadados as any)?.forma_pagamento || '').toLowerCase();
    if (fpc === 'dinheiro' || fpc.includes('dinheiro') || fpc === 'dinheiro_entrega') {
      tipo = 'dinheiro';
    } else if (
      fpc === 'cartao_credito' ||
      fpc === 'credito' ||
      fpc === 'credito_entrega' ||
      fpc.includes('crédito') ||
      fpc.includes('credito')
    ) {
      tipo = 'credito';
    } else if (
      fpc === 'cartao_debito' ||
      fpc === 'debito' ||
      fpc === 'debito_entrega' ||
      fpc.includes('débito') ||
      fpc.includes('debito')
    ) {
      tipo = 'debito';
    } else if (pedido.pagamentos && pedido.pagamentos.length > 0) {
      const pagD = pedido.pagamentos.find(
        (p: any) =>
          p.forma_tipo === 'dinheiro' ||
          p.forma_pagamento?.tipo === 'dinheiro' ||
          p.forma_pagamento?.nome?.toLowerCase().includes('dinheiro')
      );
      const pagC = pedido.pagamentos.find(
        (p: any) =>
          p.forma_tipo === 'cartao_credito' ||
          p.forma_pagamento?.tipo === 'cartao_credito' ||
          p.forma_pagamento?.nome?.toLowerCase().includes('crédito') ||
          p.forma_pagamento?.nome?.toLowerCase().includes('credito')
      );
      const pagB = pedido.pagamentos.find(
        (p: any) =>
          p.forma_tipo === 'cartao_debito' ||
          p.forma_pagamento?.tipo === 'cartao_debito' ||
          p.forma_pagamento?.nome?.toLowerCase().includes('débito') ||
          p.forma_pagamento?.nome?.toLowerCase().includes('debito')
      );
      if (pagD) tipo = 'dinheiro';
      else if (pagC) tipo = 'credito';
      else if (pagB) tipo = 'debito';
    } else if (pedido.observacoes) {
      const obs = pedido.observacoes.toLowerCase();
      if (obs.includes('troco') || obs.includes('dinheiro na entrega') || obs.includes('pagamento em dinheiro')) {
        tipo = 'dinheiro';
      } else if (obs.includes('crédito na entrega') || obs.includes('credito na entrega')) {
        tipo = 'credito';
      } else if (obs.includes('débito na entrega') || obs.includes('debito na entrega')) {
        tipo = 'debito';
      }
    }
  }

  if (!tipo) return null;

  if (tipo === 'credito') {
    let parcelas = 1;
    if (prevCredito?.parcelas && Number(prevCredito.parcelas) > 0) {
      parcelas = Number(prevCredito.parcelas);
    } else if (pedido.pagamentos && pedido.pagamentos.length > 0) {
      const pagC = pedido.pagamentos.find(
        (p: any) =>
          p.forma_tipo === 'cartao_credito' ||
          p.forma_pagamento?.tipo === 'cartao_credito' ||
          p.forma_pagamento?.nome?.toLowerCase().includes('crédito') ||
          p.forma_pagamento?.nome?.toLowerCase().includes('credito')
      );
      if (pagC && (pagC as any).parcelas && Number((pagC as any).parcelas) > 0) {
        parcelas = Number((pagC as any).parcelas);
      }
    } else if ((pedido.metadados as any)?.parcelas && Number((pedido.metadados as any).parcelas) > 0) {
      parcelas = Number((pedido.metadados as any).parcelas);
    }
    const valorParcela = Number((valorTotal / Math.max(1, parcelas)).toFixed(2));

    return {
      tipo: 'credito',
      badgeTexto: '💳 Crédito na entrega',
      valorTotal,
      parcelas,
      valorParcela,
      temTroco: false,
      mensagemPopover: 'Cobrança presencial na entrega: Levar máquina de cartão habilitada para Crédito.'
    };
  }

  if (tipo === 'debito') {
    return {
      tipo: 'debito',
      badgeTexto: '💳 Débito na entrega',
      valorTotal,
      temTroco: false,
      mensagemPopover: 'Cobrança presencial na entrega: Levar máquina de cartão habilitada para Débito.'
    };
  }

  // tipo === 'dinheiro'
  const temTroco = Boolean(pagaCom && pagaCom > valorTotal);
  const troco = temTroco && pagaCom ? Number((pagaCom - valorTotal).toFixed(2)) : 0;

  if (temTroco && pagaCom) {
    return {
      tipo: 'dinheiro',
      badgeTexto: '💵 Dinheiro (Troco)',
      valorTotal,
      pagaCom,
      troco,
      temTroco: true,
      mensagemPopover: `Cobrança presencial em dinheiro. Paga com: ${formatarMoeda(pagaCom)}. Troco a levar: ${formatarMoeda(troco)}.`
    };
  }

  return {
    tipo: 'dinheiro',
    badgeTexto: '💵 Dinheiro na entrega',
    valorTotal,
    pagaCom: pagaCom || valorTotal,
    troco: 0,
    temTroco: false,
    mensagemPopover: 'Cobrança presencial em dinheiro: Valor exato, sem necessidade de troco.'
  };
}

/**
 * Determina se um pedido é de Retirada na Loja ou não possui entrega externa formalizada.
 * Prioriza o registro relacional `pedido_entregas` e aplica fallback seguro nos metadados e campos do pedido.
 */
export function ehPedidoRetiradaOuSemEntregaExterna(
  pedido: Partial<Pedido> | null | undefined,
  entrega?: Partial<PedidoEntrega> | null
): boolean {
  if (!pedido && !entrega) return false;

  const rawPe =
    entrega ||
    (pedido as { pedido_entregas?: Partial<PedidoEntrega>[] | Partial<PedidoEntrega> | null } | null | undefined)?.pedido_entregas ||
    (pedido as { pedido_entrega?: Partial<PedidoEntrega> | null } | null | undefined)?.pedido_entrega;
  const pe = Array.isArray(rawPe) ? (rawPe[0] || null) : (rawPe || null);

  if (ehPedidoRetiradaLoja(pedido as any, pe as any)) {
    return true;
  }

  if (pe) {
    const peTipo = String(pe.tipo_atendimento || '').toLowerCase().trim();
    const peProvedor = String(pe.provedor || '').toLowerCase().trim();
    if (peTipo === 'retirada' || peProvedor === 'retirada_loja') {
      return true;
    }
    if (peTipo === 'entrega' || (peProvedor && peProvedor !== 'retirada_loja')) {
      return false;
    }
  }

  if (!pedido) return false;

  const meta = (pedido.metadados || {}) as {
    tipo_atendimento?: string;
    tipo_entrega?: string;
    provedor_frete?: string;
  };
  const metaTipo = String(meta.tipo_atendimento || '').toLowerCase().trim();
  const metaTipoEntrega = String(meta.tipo_entrega || '').toLowerCase().trim();
  const metaProvedor = String(meta.provedor_frete || '').toLowerCase().trim();

  const pedExtra = pedido as {
    tipo_atendimento?: string;
    tipo_entrega?: string;
    tipo_operacao?: string;
    entrega_provedor?: string;
    transportadora_nome?: string;
    levar_produto_no_atendimento?: boolean;
  };

  const tipoAtendimentoPed = String(pedExtra.tipo_atendimento || '').toLowerCase().trim();
  const tipoEntregaPed = String(pedExtra.tipo_entrega || '').toLowerCase().trim();
  const tipoOperacaoPed = String(pedExtra.tipo_operacao || '').toLowerCase().trim();
  const entregaProvedorPed = String(pedExtra.entrega_provedor || '').toLowerCase().trim();
  const enderecoLower = String(pedido.endereco_entrega || '').toLowerCase();
  const nomeTranspStr = String(pedido.nome_transportadora || pedExtra.transportadora_nome || '').trim();
  const nomeTranspLower = nomeTranspStr.toLowerCase();

  if (
    metaTipo === 'retirada' ||
    metaTipoEntrega === 'retirada' ||
    metaProvedor === 'retirada_loja' ||
    tipoAtendimentoPed === 'retirada' ||
    tipoEntregaPed === 'retirada' ||
    tipoOperacaoPed === 'retirada' ||
    entregaProvedorPed === 'retirada_loja' ||
    pedido.forma_entrega?.tipo === 'retirada' ||
    Boolean(pedExtra.levar_produto_no_atendimento) ||
    enderecoLower.includes('retirada') ||
    nomeTranspLower.includes('retirada')
  ) {
    return true;
  }

  const semEntregaExterna =
    Number(pedido.valor_frete || 0) <= 0 &&
    !pedido.forma_entrega_id &&
    !nomeTranspStr &&
    !String(pedido.entregador_nome || '').trim() &&
    !String(pedido.endereco_entrega || '').trim();

  return semEntregaExterna;
}

/**
 * Resolve o status pós-pagamento adequado para pedidos de Retirada na Loja ou sem entrega externa.
 */
export function resolverStatusPosPagamentoRetirada(loja?: Loja | null): StatusPedido {
  return isStatusPedidoAtivo('pronto_para_retirar', loja) ? 'pronto_para_retirar' : 'confirmado';
}

/**
 * Retorna o rótulo amigável de exibição do status do pedido.
 * Para pedidos de Retirada na Loja que eventualmente estejam como 'aguardando_envio', exibe 'Pronto para retirar'.
 */
export function obterRotuloStatusPedidoExibicao(
  status: string,
  pedido?: Partial<Pedido> | null,
  entrega?: Partial<PedidoEntrega> | null
): string {
  if (
    (status === 'aguardando_envio' || status === 'envio_pendente') &&
    ehPedidoRetiradaLoja(pedido as any, entrega as any)
  ) {
    return 'Pronto para retirar';
  }
  return ROTULOS_STATUS_PEDIDO[status] || status.replace(/_/g, ' ');
}

/**
 * Indica se a entrega vinculada ao pedido é local/imediata e pode ter
 * `pedido_entregas.status_envio` promovido automaticamente de `despachado`
 * para `entregue` ao concluir o pedido.
 *
 * Permitido apenas para:
 * - `frota_propria` / `frete_proprio` / `proprio` / `motoboy` / `taxa_fixa`
 * - Apps locais de entrega imediata (`uber`, `uber_flash`, `app_entrega`, `lalamove`, `99entrega`)
 *
 * Bloqueado para:
 * - Melhor Envio, transportadoras e Correios (integrados via API ou manuais).
 */
export function ehEntregaLocalBaixaAutomatica(
  pe?: Partial<PedidoEntrega> | null,
  pedido?: Partial<Pedido> | null
): boolean {
  if (!pe) return false;
  if (pe.tipo_atendimento === 'retirada') return false;

  const provedor = String(pe.provedor || '').trim().toLowerCase();
  const tipoOp = String(
    pe.tipo_operacao || (pedido as { tipo_operacao?: string | null } | null)?.tipo_operacao || ''
  ).trim().toLowerCase();
  const tipoEntrega = String(
    (pe as { tipo_entrega?: string | null }).tipo_entrega || ''
  ).trim().toLowerCase();
  const servicoCod = String(pe.servico_codigo || '').trim().toLowerCase();
  const servicoCorreios = String(pe.servico_correios || pedido?.servico_correios || '').trim();
  const transpNome = String(
    pe.transportadora_nome || pe.nome_transportadora || pedido?.nome_transportadora || ''
  ).trim().toLowerCase();
  const rastreio = String(pe.codigo_rastreio || pedido?.codigo_rastreio || '').trim();

  // Bloqueio explícito: Melhor Envio, Correios ou Transportadora (API ou manual)
  if (
    provedor === 'melhor_envio' ||
    tipoOp === 'correios' ||
    tipoOp === 'transportadora' ||
    tipoEntrega === 'transportadora' ||
    Boolean(servicoCorreios) ||
    /^[A-Za-z]{2}\d{9}[A-Za-z]{2}$/.test(rastreio) ||
    /\b(correios|sedex|pac|mini\s*envios?|melhor\s*envio|jadlog|azul|loggi|latam|buslog|jet|total\s*express|braspress|tnt)\b/i.test(
      `${transpNome} ${servicoCod}`
    ) ||
    transpNome.includes('.package') ||
    transpNome.includes('.com')
  ) {
    return false;
  }

  // Permitido apenas para entregas locais (frota própria / frete próprio / apps imediatos)
  return (
    provedor === 'uber' ||
    provedor === 'frete_proprio' ||
    tipoOp === 'frota_propria' ||
    tipoOp === 'frete_proprio' ||
    tipoOp === 'proprio' ||
    tipoOp === 'motoboy' ||
    tipoOp === 'taxa_fixa' ||
    tipoOp === 'app_entrega' ||
    tipoOp === 'uber_flash' ||
    tipoEntrega === 'proprio' ||
    servicoCod === 'uber_flash' ||
    servicoCod === 'frete_proprio' ||
    servicoCod === 'frota_propria' ||
    /\b(uber|uber\s*flash|lalamove|99\s*entrega|motoboy|frota\s*pr[oó]pria|frete\s*pr[oó]prio|entrega\s*pr[oó]pria)\b/i.test(
      `${transpNome} ${servicoCod}`
    )
  );
}
