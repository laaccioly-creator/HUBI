import type { Cliente, ItemPedido, Loja, Pedido } from '../types';
import type { AgendamentoServico } from '../types/agendamento';
import type { PedidoEntrega } from '../types/shipping';
import {
  filtrarAgendamentosVigentesDoPedido,
  type ItemPedidoFiltroAgendamentoInput
} from '../services/agendamentoService';
import { formatarDataLocal } from './dateTime';

export const formatarTelefoneComDdiLimpo = (raw?: string | null): string => {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  while (digits.startsWith('55') && digits.length > 11) {
    digits = digits.slice(2);
  }
  if (digits.length === 11) {
    return `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `+55 ${digits}`;
};

export const isEmailSinteticoHubi = (email?: string | null): boolean =>
  /@hubi\.app$/i.test(String(email || '').trim());

export interface ItemPedidoReciboInput extends Partial<ItemPedido> {
  tipo_item?: string | null;
  item_pedido_id?: string | null;
}

export interface AgendamentoReciboInput
  extends Partial<
    Pick<
      AgendamentoServico,
      | 'id'
      | 'produto_id'
      | 'item_pedido_id'
      | 'modalidade_local'
      | 'endereco_prestacao_snapshot'
      | 'data_agendamento'
      | 'hora_inicio'
      | 'hora_fim'
      | 'status_agendamento'
      | 'remarcado_em'
      | 'atualizado_em'
      | 'criado_em'
    >
  > {
  produto?: { nome?: string | null } | null;
  profissional?: { nome_completo?: string | null; nome?: string | null } | null;
  produto_nome?: string | null;
  profissional_nome?: string | null;
}

/**
 * Remove agendamentos cancelados/faltosos e mantém apenas os registros vigentes
 * mais recentes respeitando a quantidade contratada por serviço nos itens do pedido.
 */
export const filtrarEDeduplicarAgendamentosRecibo = <T extends AgendamentoReciboInput>(
  agendamentos?: T[] | null,
  itensPedido?: ItemPedidoFiltroAgendamentoInput[] | null
): T[] => filtrarAgendamentosVigentesDoPedido(agendamentos, itensPedido);

export interface AgendamentoFormatadoRecibo {
  id: string;
  servicoNome: string;
  profissionalNome: string;
  dataFormatada: string;
  horarioFormatado: string;
  modalidadeLocal: string;
}

export interface PedidoReciboInput
  extends Omit<Pedido, 'itens' | 'itens_pedido' | 'pedido_entrega' | 'pedido_entregas'> {
  pedido_entrega?: PedidoEntrega | PedidoEntrega[] | null;
  pedido_entregas?: PedidoEntrega | PedidoEntrega[] | null;
  itens?: ItemPedidoReciboInput[];
  itens_pedido?: ItemPedidoReciboInput[];
  clientes?: Cliente | null;
}

export interface DadosReciboPedidoResolvido {
  isSomenteProduto: boolean;
  isSomenteServico: boolean;
  isPedidoHibrido: boolean;
  isAtendimentoDomicilio: boolean;
  levarProdutoNoAtendimento: boolean;
  rotuloLocalCabecalho: 'LOCAL DO ATENDIMENTO' | 'FORMA DE ENTREGA';
  badgeLocalValor: string;
  rotuloEndereco: 'Local do Atendimento' | 'Endereço de Entrega' | 'Local de Retirada';
  enderecoFormatado: string;
  entregaProdutosDescricao: string | null;
  entregaProdutosEndereco: string | null;
  rotuloSubtotal: 'Subtotal dos Serviços' | 'Subtotal dos Produtos';
  subtotalItens: number;
  subtotalProdutos: number;
  subtotalServicos: number;
  taxaVisitaDomicilio: number;
  valorFreteProdutos: number;
  rotuloTaxaAdicional: string | null;
  subtituloRecibo:
    | 'Comprovante de atendimento e serviço'
    | 'Comprovante de pedido e entrega'
    | 'Comprovante de pedido e atendimento';
  agendamentosFormatados: AgendamentoFormatadoRecibo[];
}

const formatarEnderecoLoja = (loja?: Loja | null): string => {
  if (!loja) return 'Balcão da Loja Física';
  const partes = [
    loja.endereco_logradouro,
    loja.endereco_numero,
    loja.endereco_complemento,
    loja.endereco_bairro,
    loja.endereco_cidade && loja.endereco_estado
      ? `${loja.endereco_cidade}/${loja.endereco_estado}`
      : loja.endereco_cidade || loja.endereco_estado,
    loja.endereco_cep ? `CEP ${loja.endereco_cep}` : null
  ].filter((p): p is string => Boolean(p && p.trim()));

  return partes.length > 0 ? partes.join(', ') : 'Balcão da Loja Física';
};

const formatarEnderecoPedidoEntrega = (pe?: PedidoEntrega | null): string | null => {
  if (!pe?.destino_logradouro?.trim()) return null;
  const linhaPrincipal = `${pe.destino_logradouro.trim()}, ${pe.destino_numero?.trim() || 'S/N'}`;
  const complemento = pe.destino_complemento?.trim() ? ` - ${pe.destino_complemento.trim()}` : '';
  const bairro = pe.destino_bairro?.trim() ? `, ${pe.destino_bairro.trim()}` : '';
  const cidadeUf =
    pe.destino_cidade?.trim() && pe.destino_uf?.trim()
      ? `, ${pe.destino_cidade.trim()}/${pe.destino_uf.trim()}`
      : pe.destino_cidade?.trim()
      ? `, ${pe.destino_cidade.trim()}`
      : '';
  const cep = pe.destino_cep?.trim() ? ` (CEP: ${pe.destino_cep.trim()})` : '';
  return `${linhaPrincipal}${complemento}${bairro}${cidadeUf}${cep}`;
};

const normalizarTextoEndereco = (texto?: string | null): string =>
  (texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

export const formatarEnderecoCliente = (cliente?: Cliente | null): string | null => {
  if (!cliente) return null;
  const logradouro = cliente.endereco_logradouro?.trim() || cliente.rua?.trim() || cliente.endereco?.trim();
  const numero = cliente.endereco_numero?.trim() || cliente.numero?.trim();
  const complemento = cliente.endereco_complemento?.trim() || cliente.complemento?.trim();
  const bairro = cliente.endereco_bairro?.trim() || cliente.bairro?.trim();
  const cidade = cliente.endereco_cidade?.trim() || cliente.cidade?.trim();
  const uf = cliente.endereco_estado?.trim() || cliente.estado?.trim();
  const cep = cliente.endereco_cep?.trim() || cliente.cep?.trim();

  if (logradouro) {
    const linhaPrincipal = `${logradouro}${numero ? `, ${numero}` : ''}`;
    const compFmt = complemento ? ` - ${complemento}` : '';
    const bairroFmt = bairro ? `, ${bairro}` : '';
    const cidadeUf = cidade && uf ? `, ${cidade}/${uf}` : cidade ? `, ${cidade}` : '';
    const cepFmt = cep ? ` - CEP: ${cep}` : '';
    return `${linhaPrincipal}${compFmt}${bairroFmt}${cidadeUf}${cepFmt}`;
  }

  if (cliente.endereco_principal?.trim()) {
    return cliente.endereco_principal.trim();
  }

  return null;
};

const isSnapshotGenerico = (texto?: string | null): boolean => {
  const norm = normalizarTextoEndereco(texto);
  return (
    !norm ||
    norm === 'enderecodocliente' ||
    norm === 'noenderecodocliente' ||
    norm === 'retirada' ||
    norm === 'balcao' ||
    norm === 'entrega' ||
    norm.includes('retiradanobalcao') ||
    norm.includes('retiradanaloja')
  );
};

const formatarDataAgendamentoRecibo = (dataStr?: string | null): string => {
  if (!dataStr) return '';
  const match = dataStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const dt = new Date(dataStr);
  if (!Number.isNaN(dt.getTime())) {
    return formatarDataLocal(dt);
  }
  return dataStr;
};

const formatarHoraCurtaRecibo = (horaStr?: string | null): string => {
  if (!horaStr) return '';
  const match = horaStr.match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : horaStr.slice(0, 5);
};

/**
 * Resolve de forma centralizada e estritamente tipada os rótulos, locais, endereços
 * e taxas de visita de um recibo no HUBI (Modal, PDF, Térmica, A4 e Recibo Público).
 */
export const resolverDadosReciboPedido = (
  pedido: PedidoReciboInput,
  itens?: ItemPedidoReciboInput[] | null,
  loja?: Loja | null,
  agendamento?: AgendamentoReciboInput | AgendamentoReciboInput[] | null,
  clienteExtra?: Cliente | null
): DadosReciboPedidoResolvido => {
  const listaItens: ItemPedidoReciboInput[] =
    itens && itens.length > 0
      ? itens
      : pedido.itens || pedido.itens_pedido || [];

  const listaBrutaAgendamentos: AgendamentoReciboInput[] = Array.isArray(agendamento)
    ? agendamento
    : agendamento
    ? [agendamento]
    : pedido.agendamentos || [];
  const listaAgendamentos = filtrarAgendamentosVigentesDoPedido(listaBrutaAgendamentos, listaItens);

  const isItemServico = (item: ItemPedidoReciboInput): boolean => {
    if (item.tipo_item === 'servico' || item.produto?.tipo_item === 'servico') {
      return true;
    }
    return listaAgendamentos.some(
      (ag) =>
        (Boolean(ag.item_pedido_id) && ag.item_pedido_id === item.id) ||
        (Boolean(ag.produto_id) && ag.produto_id === item.produto_id)
    );
  };

  const temServico =
    listaItens.length > 0
      ? listaItens.some(isItemServico)
      : listaAgendamentos.length > 0;
  const temProduto =
    listaItens.length > 0
      ? listaItens.some((it) => !isItemServico(it))
      : false;

  const isSomenteServico = temServico && !temProduto;
  const isPedidoHibrido = temServico && temProduto;
  const isSomenteProduto = !temServico;
  const levarProdutoNoAtendimento = Boolean(pedido.levar_produto_no_atendimento);

  const calcSubItem = (item: ItemPedidoReciboInput): number => {
    const qtd = Number(item.quantidade ?? 1);
    const unitario = Number(item.preco_venda_unitario ?? item.preco_unitario ?? 0);
    return typeof item.subtotal === 'number' ? Number(item.subtotal) : unitario * qtd;
  };

  const subtotalProdutosRaw = listaItens
    .filter((it) => !isItemServico(it))
    .reduce((acc, it) => acc + calcSubItem(it), 0);
  const subtotalServicosRaw = listaItens
    .filter((it) => isItemServico(it))
    .reduce((acc, it) => acc + calcSubItem(it), 0);

  const subtotalProdutos = Number(subtotalProdutosRaw.toFixed(2));
  const subtotalServicos = Number(subtotalServicosRaw.toFixed(2));
  const subtotalCalculadoItens = subtotalProdutosRaw + subtotalServicosRaw;

  const subtotalItens =
    subtotalCalculadoItens > 0
      ? Number(subtotalCalculadoItens.toFixed(2))
      : Number((pedido.subtotal ?? 0).toFixed(2));

  const freteInformado = Number(pedido.valor_frete || 0);
  const taxaDomicilioColuna = Number(pedido.valor_taxa_domicilio || 0);
  const diferencaTotal = Math.max(
    0,
    Number(pedido.valor_total || 0) + Number(pedido.valor_desconto || 0) - subtotalItens
  );

  const taxaVisitaDomicilio =
    taxaDomicilioColuna > 0
      ? Number(taxaDomicilioColuna.toFixed(2))
      : isSomenteServico
      ? freteInformado > 0
        ? Number(freteInformado.toFixed(2))
        : diferencaTotal > 0.009
        ? Number(diferencaTotal.toFixed(2))
        : 0
      : 0;

  const valorFreteProdutos = isSomenteServico ? 0 : Number(freteInformado.toFixed(2));

  const rawPe = pedido.pedido_entrega ?? pedido.pedido_entregas;
  const pe: PedidoEntrega | null = Array.isArray(rawPe) ? rawPe[0] ?? null : rawPe ?? null;

  const enderecoLoja = formatarEnderecoLoja(loja);
  const enderecoPe = formatarEnderecoPedidoEntrega(pe);
  const enderecoPedidoDireto = !isSnapshotGenerico(pedido.endereco_entrega)
    ? pedido.endereco_entrega?.trim() || null
    : null;
  const enderecoCadastroCliente = formatarEnderecoCliente(
    clienteExtra || pedido.cliente || pedido.clientes || null
  );
  const enderecoDestinoCandidato = enderecoPe || enderecoPedidoDireto || enderecoCadastroCliente;

  const temDestinoDiferenteDaLoja = Boolean(
    (enderecoPe || enderecoPedidoDireto) &&
      normalizarTextoEndereco(enderecoPe || enderecoPedidoDireto) !== normalizarTextoEndereco(enderecoLoja)
  );

  const temAgendamentoExterno = listaAgendamentos.some((ag) => ag.modalidade_local === 'externo');

  const isAtendimentoDomicilio = isSomenteServico
    ? temAgendamentoExterno || taxaVisitaDomicilio > 0
    : temAgendamentoExterno ||
      taxaVisitaDomicilio > 0 ||
      (!isPedidoHibrido && temDestinoDiferenteDaLoja);

  const snapshotBruto =
    listaAgendamentos.find(
      (ag) =>
        ag.modalidade_local === 'externo' &&
        ag.endereco_prestacao_snapshot?.trim() &&
        !isSnapshotGenerico(ag.endereco_prestacao_snapshot)
    )?.endereco_prestacao_snapshot?.trim() ||
    listaAgendamentos.find(
      (ag) =>
        ag.endereco_prestacao_snapshot?.trim() &&
        !isSnapshotGenerico(ag.endereco_prestacao_snapshot)
    )?.endereco_prestacao_snapshot?.trim() ||
    null;

  const itensServico = listaItens.filter(isItemServico);
  const agendamentosFormatados: AgendamentoFormatadoRecibo[] = listaAgendamentos
    .filter((ag) =>
      Boolean(ag.data_agendamento || ag.hora_inicio || ag.profissional || ag.produto || ag.produto_id)
    )
    .map((ag, idx) => {
      const itemCorrespondente =
        listaItens.find(
          (it) =>
            (Boolean(ag.item_pedido_id) && it.id === ag.item_pedido_id) ||
            (Boolean(ag.produto_id) && it.produto_id === ag.produto_id)
        ) || (itensServico.length === 1 ? itensServico[0] : undefined);

      const servicoNome =
        ag.produto?.nome?.trim() ||
        ag.produto_nome?.trim() ||
        itemCorrespondente?.nome_produto?.trim() ||
        itemCorrespondente?.produto?.nome?.trim() ||
        'Serviço Agendado';

      const profissionalNome =
        ag.profissional?.nome_completo?.trim() ||
        ag.profissional?.nome?.trim() ||
        ag.profissional_nome?.trim() ||
        'Profissional da Loja';

      const dataFormatada = formatarDataAgendamentoRecibo(ag.data_agendamento) || 'A confirmar';
      const horaIni = formatarHoraCurtaRecibo(ag.hora_inicio);
      const horaFim = formatarHoraCurtaRecibo(ag.hora_fim);
      const horarioFormatado =
        horaIni && horaFim
          ? `das ${horaIni} às ${horaFim}`
          : horaIni
          ? `às ${horaIni}`
          : 'A confirmar';

      const modalidadeLocal =
        ag.modalidade_local === 'externo'
          ? 'Atendimento em Domicílio'
          : ag.modalidade_local === 'loja'
          ? 'Atendimento na Loja'
          : isAtendimentoDomicilio
          ? 'Atendimento em Domicílio'
          : 'Atendimento na Loja';

      return {
        id: ag.id || `ag-${idx}`,
        servicoNome,
        profissionalNome,
        dataFormatada,
        horarioFormatado,
        modalidadeLocal
      };
    });

  if (isPedidoHibrido) {
    const enderecoServico = isAtendimentoDomicilio
      ? snapshotBruto || enderecoPe || enderecoPedidoDireto || enderecoCadastroCliente || 'A confirmar com o cliente'
      : enderecoLoja;

    const envioProdutosSeparado =
      !levarProdutoNoAtendimento &&
      (pe?.tipo_atendimento === 'entrega' || valorFreteProdutos > 0 || temDestinoDiferenteDaLoja);

    const nomeTranspBruto = String(pe?.transportadora_nome || pedido.nome_transportadora || '').trim();
    const entregaProdutosDescricao = levarProdutoNoAtendimento
      ? isAtendimentoDomicilio
        ? 'Levar junto no atendimento técnico'
        : 'Entregar no atendimento (na loja)'
      : envioProdutosSeparado
      ? (/retirada|balc[aã]o/i.test(nomeTranspBruto) ? 'Retirada na Loja' : (nomeTranspBruto || 'Entrega / Frete'))
      : 'Retirada na Loja';

    const entregaProdutosEndereco =
      envioProdutosSeparado &&
      enderecoDestinoCandidato &&
      normalizarTextoEndereco(enderecoDestinoCandidato) !== normalizarTextoEndereco(enderecoServico)
        ? enderecoDestinoCandidato
        : !levarProdutoNoAtendimento && !envioProdutosSeparado
        ? enderecoLoja
        : null;

    return {
      isSomenteProduto: false,
      isSomenteServico: false,
      isPedidoHibrido: true,
      isAtendimentoDomicilio,
      levarProdutoNoAtendimento,
      rotuloLocalCabecalho: 'LOCAL DO ATENDIMENTO',
      badgeLocalValor: isAtendimentoDomicilio ? 'Em Domicílio' : 'Na Loja',
      rotuloEndereco: 'Local do Atendimento',
      enderecoFormatado: enderecoServico,
      entregaProdutosDescricao,
      entregaProdutosEndereco,
      rotuloSubtotal: 'Subtotal dos Produtos',
      subtotalItens,
      subtotalProdutos,
      subtotalServicos,
      taxaVisitaDomicilio,
      valorFreteProdutos,
      rotuloTaxaAdicional: taxaVisitaDomicilio > 0 ? 'Taxa de Visita (Domicílio)' : null,
      subtituloRecibo: 'Comprovante de pedido e atendimento',
      agendamentosFormatados
    };
  }

  if (isSomenteServico) {
    const enderecoFormatado = isAtendimentoDomicilio
      ? snapshotBruto || enderecoPe || enderecoPedidoDireto || enderecoCadastroCliente || 'A confirmar com o cliente'
      : enderecoLoja === 'Balcão da Loja Física'
      ? 'Na Loja'
      : enderecoLoja;

    return {
      isSomenteProduto: false,
      isSomenteServico: true,
      isPedidoHibrido: false,
      isAtendimentoDomicilio,
      levarProdutoNoAtendimento: false,
      rotuloLocalCabecalho: 'LOCAL DO ATENDIMENTO',
      badgeLocalValor: isAtendimentoDomicilio ? 'Em Domicílio' : 'Na Loja',
      rotuloEndereco: 'Local do Atendimento',
      enderecoFormatado,
      entregaProdutosDescricao: null,
      entregaProdutosEndereco: null,
      rotuloSubtotal: 'Subtotal dos Serviços',
      subtotalItens,
      subtotalProdutos: 0,
      subtotalServicos: subtotalServicos > 0 ? subtotalServicos : subtotalItens,
      taxaVisitaDomicilio,
      valorFreteProdutos: 0,
      rotuloTaxaAdicional: taxaVisitaDomicilio > 0 ? 'Taxa de Visita (Domicílio)' : null,
      subtituloRecibo: 'Comprovante de atendimento e serviço',
      agendamentosFormatados
    };
  }

  return {
    isSomenteProduto,
    isSomenteServico: false,
    isPedidoHibrido: false,
    isAtendimentoDomicilio,
    levarProdutoNoAtendimento: false,
    rotuloLocalCabecalho: 'FORMA DE ENTREGA',
    badgeLocalValor: isAtendimentoDomicilio ? 'ENTREGA' : 'RETIRADA NA LOJA',
    rotuloEndereco: isAtendimentoDomicilio ? 'Endereço de Entrega' : 'Local de Retirada',
    enderecoFormatado: isAtendimentoDomicilio
      ? enderecoDestinoCandidato || 'Endereço a ser confirmado com o cliente'
      : enderecoLoja,
    entregaProdutosDescricao: null,
    entregaProdutosEndereco: null,
    rotuloSubtotal: 'Subtotal dos Produtos',
    subtotalItens,
    subtotalProdutos: subtotalProdutos > 0 ? subtotalProdutos : subtotalItens,
    subtotalServicos: 0,
    taxaVisitaDomicilio: 0,
    valorFreteProdutos,
    rotuloTaxaAdicional: valorFreteProdutos > 0 ? 'Frete / Entrega' : null,
    subtituloRecibo: 'Comprovante de pedido e entrega',
    agendamentosFormatados
  };
};

export interface ResumoFinanceiroPedido {
  subtotalProdutos: number;
  subtotalServicos: number;
  taxaVisitaDomicilio: number;
  valorFreteEntrega: number;
  valorDesconto: number;
  valorTotal: number;
  exibirFreteEntrega: boolean;
}

/**
 * Calcula a composição financeira padronizada de um pedido (alinhada ao ReciboPedidoModal).
 */
export const calcularResumoFinanceiroPedido = (
  pedido: PedidoReciboInput,
  agendamentos?: AgendamentoReciboInput[] | null
): ResumoFinanceiroPedido => {
  const agendamentosAtivos =
    agendamentos && agendamentos.length > 0 ? agendamentos : undefined;
  const dados = resolverDadosReciboPedido(pedido, null, null, agendamentosAtivos);

  return {
    subtotalProdutos: dados.subtotalProdutos,
    subtotalServicos: dados.subtotalServicos,
    taxaVisitaDomicilio: dados.taxaVisitaDomicilio,
    valorFreteEntrega: dados.valorFreteProdutos,
    valorDesconto: Number(pedido.valor_desconto || 0),
    valorTotal: Number(pedido.valor_total || 0),
    exibirFreteEntrega: dados.subtotalProdutos > 0
  };
};

export interface DetalheAgendamentoPedidoCard {
  id: string;
  servicoNome: string;
  profissionalNome: string;
  dataHorarioTexto: string;
  modalidadeLocal: 'loja' | 'externo';
  badgeModalidadeLabel: 'Na Loja' | 'Em Domicílio';
  localAtendimentoTexto: string;
  statusAgendamento: string;
  statusLabel: string;
}

const mapearStatusAgendamentoLabel = (status?: string | null): string => {
  switch (status) {
    case 'confirmado':
      return 'Confirmado';
    case 'em_andamento':
      return 'Em Atendimento';
    case 'concluido':
      return 'Concluído';
    case 'faltou':
      return 'Faltou';
    case 'cancelado':
      return 'Cancelado';
    default:
      return 'Agendado';
  }
};

/**
 * Formata os agendamentos vigentes de um pedido para exibição no card "AGENDAMENTO DO SERVIÇO"
 * das telas de detalhes do pedido (desktop e mobile).
 */
export const extrairDetalhesAgendamentosPedido = (
  pedido: PedidoReciboInput,
  agendamentos?: AgendamentoReciboInput[] | null,
  loja?: Loja | null
): DetalheAgendamentoPedidoCard[] => {
  const listaItens = pedido.itens || pedido.itens_pedido || [];
  const fonteBruta: AgendamentoReciboInput[] =
    agendamentos && agendamentos.length > 0
      ? agendamentos
      : ((pedido.agendamentos || []) as AgendamentoReciboInput[]);
  const vigentes = filtrarEDeduplicarAgendamentosRecibo<AgendamentoReciboInput>(fonteBruta, listaItens);

  if (vigentes.length === 0) {
    return [];
  }

  const dados = resolverDadosReciboPedido(pedido, listaItens, loja, vigentes);

  const enderecoFallbackDomicilio =
    formatarEnderecoCliente(pedido.cliente || pedido.clientes || null) ||
    (!isSnapshotGenerico(pedido.endereco_entrega) ? pedido.endereco_entrega?.trim() || null : null) ||
    (dados.isAtendimentoDomicilio ? dados.enderecoFormatado : null);

  return vigentes
    .filter((ag) => Boolean(ag.data_agendamento || ag.hora_inicio || ag.profissional || ag.produto || ag.produto_id))
    .map((ag, idx) => {
      const formatado = dados.agendamentosFormatados[idx];
      const itemCorrespondente = listaItens.find(
        (it) =>
          (Boolean(ag.item_pedido_id) && it.id === ag.item_pedido_id) ||
          (Boolean(ag.produto_id) && it.produto_id === ag.produto_id)
      );

      const servicoNome =
        formatado?.servicoNome ||
        ag.produto?.nome?.trim() ||
        ag.produto_nome?.trim() ||
        itemCorrespondente?.nome_produto?.trim() ||
        'Serviço Agendado';

      const profissionalNome =
        formatado?.profissionalNome ||
        ag.profissional?.nome_completo?.trim() ||
        ag.profissional?.nome?.trim() ||
        ag.profissional_nome?.trim() ||
        'Profissional da Loja';

      const dataFmt = formatado?.dataFormatada || formatarDataAgendamentoRecibo(ag.data_agendamento) || 'A confirmar';
      const horaIni = formatarHoraCurtaRecibo(ag.hora_inicio);
      const horaFim = formatarHoraCurtaRecibo(ag.hora_fim);
      const horarioFmt =
        formatado?.horarioFormatado ||
        (horaIni && horaFim ? `das ${horaIni} às ${horaFim}` : horaIni ? `às ${horaIni}` : '');

      const dataHorarioTexto = horarioFmt ? `${dataFmt} ${horarioFmt}`.trim() : dataFmt;

      const modalidadeLocal: 'loja' | 'externo' =
        ag.modalidade_local === 'externo'
          ? 'externo'
          : ag.modalidade_local === 'loja'
          ? 'loja'
          : dados.isAtendimentoDomicilio
          ? 'externo'
          : 'loja';

      const snapshotValido =
        ag.endereco_prestacao_snapshot?.trim() && !isSnapshotGenerico(ag.endereco_prestacao_snapshot)
          ? ag.endereco_prestacao_snapshot.trim()
          : null;

      const localAtendimentoTexto =
        modalidadeLocal === 'externo'
          ? snapshotValido || enderecoFallbackDomicilio || 'Atendimento em Domicílio'
          : 'Atendimento na Loja';

      const statusAgendamento = ag.status_agendamento || 'agendado';

      return {
        id: ag.id || `ag-detalhe-${idx}`,
        servicoNome,
        profissionalNome,
        dataHorarioTexto,
        modalidadeLocal,
        badgeModalidadeLabel: modalidadeLocal === 'externo' ? 'Em Domicílio' : 'Na Loja',
        localAtendimentoTexto,
        statusAgendamento,
        statusLabel: mapearStatusAgendamentoLabel(statusAgendamento)
      };
    });
};
