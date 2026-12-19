/**
 * Utilitários de exibição e formatação de nomes de logística e entrega
 */

/**
 * Formata o nome de exibição de uma transportadora para manter o padrão "Transportadora [Nome]"
 * Exemplo: "Jadlog" -> "Transportadora Jadlog"
 * Exemplo: "Transportadora Jadlog" -> "Transportadora Jadlog"
 * Exemplo: "Jadlog Express" -> "Transportadora Jadlog Express"
 */
export function formatarNomeTransportadora(nome: string | null | undefined): string {
  if (!nome || !nome.trim()) return 'Transportadora';
  const limpo = nome.trim();
  if (/^transportadora\b/i.test(limpo)) {
    return limpo.charAt(0).toUpperCase() + limpo.slice(1);
  }
  return `Transportadora ${limpo}`;
}

export interface EntregaRetiradaInput {
  tipo_atendimento?: string | null;
  provedor?: string | null;
  tipo_operacao?: string | null;
}

export interface PedidoRetiradaInput {
  endereco_entrega?: string | null;
  tipo_atendimento?: string | null;
  tipo_entrega?: string | null;
  tipo_operacao?: string | null;
  entrega_provedor?: string | null;
  forma_entrega?: { tipo?: string | null } | null;
  pedido_entrega?: EntregaRetiradaInput | null;
  pedido_entregas?: EntregaRetiradaInput | EntregaRetiradaInput[] | null;
  metadados?: {
    tipo_atendimento?: string | null;
    tipo_entrega?: string | null;
    provedor_frete?: string | null;
  } | null;
}

/**
 * Helper único para identificar pedidos de Retirada na Loja / Balcão.
 * Garante prioridade sobre fallbacks de "Frete Próprio / Entrega Local" e bloqueia fluxos de envio.
 */
export function ehPedidoRetiradaLoja(
  pedido?: PedidoRetiradaInput | null,
  entrega?: EntregaRetiradaInput | null
): boolean {
  const rawPe = entrega ?? pedido?.pedido_entregas ?? pedido?.pedido_entrega;
  const pe = Array.isArray(rawPe) ? (rawPe[0] || null) : (rawPe || null);

  const peTipoAtendimento = String(pe?.tipo_atendimento || '').toLowerCase().trim();
  const peProvedor = String(pe?.provedor || '').toLowerCase().trim();
  const peTipoOperacao = String(pe?.tipo_operacao || '').toLowerCase().trim();

  if (
    peTipoAtendimento === 'retirada' ||
    peProvedor === 'retirada_loja' ||
    peTipoOperacao === 'retirada'
  ) {
    return true;
  }

  const endLower = String(pedido?.endereco_entrega || '').toLowerCase();
  if (
    endLower.includes('retirada na loja') ||
    endLower.includes('retirada no balcão') ||
    endLower.includes('retirada no balcao')
  ) {
    return true;
  }

  if (!pedido) return false;

  const metaTipo = String(pedido.metadados?.tipo_atendimento || '').toLowerCase().trim();
  const metaTipoEntrega = String(pedido.metadados?.tipo_entrega || '').toLowerCase().trim();
  const metaProvedor = String(pedido.metadados?.provedor_frete || '').toLowerCase().trim();

  return (
    pedido.forma_entrega?.tipo === 'retirada' ||
    String(pedido.tipo_atendimento || '').toLowerCase().trim() === 'retirada' ||
    String(pedido.tipo_entrega || '').toLowerCase().trim() === 'retirada' ||
    String(pedido.tipo_operacao || '').toLowerCase().trim() === 'retirada' ||
    String(pedido.entrega_provedor || '').toLowerCase().trim() === 'retirada_loja' ||
    metaTipo === 'retirada' ||
    metaTipoEntrega === 'retirada' ||
    metaProvedor === 'retirada_loja'
  );
}
