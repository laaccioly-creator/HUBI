import type { PedidoEntrega } from '../../types/shipping';

export interface ContextoDecisaoPagamentoCatalogo {
  temProdutoFisico: boolean;
  temServico: boolean;
  isEntregaIntegradaNaVisita?: boolean;
  aceitaPagamentoNaEntrega?: boolean;
  pedidoEntrega?: Partial<PedidoEntrega> | null;
  formaEntregaEscolhida?: { tipo?: string | null; nome?: string | null } | null;
}

export interface ResultadoDecisaoPagamentoCatalogo {
  ehEntrega: boolean;
  ehEntregaExclusivaTransportadoraOuCorreios: boolean;
  ehEntregaAppTerceiro?: boolean;
  permitirAcertarNaLoja: boolean;
  permitirPagarNaEntrega: boolean;
  resumoModalidade: string;
}

const PALAVRAS_CHAVE_TRANSPORTADORA_CORREIOS = [
  'correios',
  'sedex',
  'pac',
  'jadlog',
  'melhor envio',
  'azul cargo',
  'loggi',
  'latam',
  'transportadora',
  'mini envios',
  'j&t',
  'total express',
  'braspress'
];

/**
 * Avalia as opções de pagamento do modal "Como deseja pagar?" no Catálogo Online:
 * - Retirada na loja, serviço puro ou entrega integrada na visita: permite "Acertar na loja".
 * - Entrega / frete via Transportadora ou Correios: somente "Pagar agora".
 * - Entrega / frete local / própria:
 *   - `aceitaPagamentoNaEntrega === true`: permite "Pagar na entrega" (exigindo método + troco se dinheiro).
 *   - `aceitaPagamentoNaEntrega !== true`: oculta totalmente pagamento na entrega / acertar na loja.
 */
export function avaliarOpcoesDecisaoPagamentoCatalogo(
  ctx: ContextoDecisaoPagamentoCatalogo
): ResultadoDecisaoPagamentoCatalogo {
  const {
    temProdutoFisico,
    temServico,
    isEntregaIntegradaNaVisita = false,
    aceitaPagamentoNaEntrega = false,
    pedidoEntrega,
    formaEntregaEscolhida
  } = ctx;

  if ((temServico && !temProdutoFisico) || !temProdutoFisico || isEntregaIntegradaNaVisita) {
    const ehAtendimentoExterno =
      pedidoEntrega?.tipo_atendimento === 'entrega' ||
      isEntregaIntegradaNaVisita ||
      String(pedidoEntrega?.transportadora_nome || '').toLowerCase().includes('domic');

    return {
      ehEntrega: false,
      ehEntregaExclusivaTransportadoraOuCorreios: false,
      permitirAcertarNaLoja: true,
      permitirPagarNaEntrega: false,
      resumoModalidade: temServico
        ? ehAtendimentoExterno
          ? 'Atendimento em Domicílio'
          : 'Atendimento de Serviço'
        : 'Retirada / Atendimento na Loja'
    };
  }

  const provedor = String(pedidoEntrega?.provedor || '').trim().toLowerCase();
  const tipoAtendimento = String(pedidoEntrega?.tipo_atendimento || '').trim().toLowerCase();
  const tipoEntrega = String(pedidoEntrega?.tipo_entrega || '').trim().toLowerCase();
  const tipoOperacao = String(pedidoEntrega?.tipo_operacao || '').trim().toLowerCase();
  const tipoForma = String(formaEntregaEscolhida?.tipo || '').trim().toLowerCase();

  const ehRetirada =
    tipoAtendimento === 'retirada' ||
    provedor === 'retirada_loja' ||
    tipoEntrega === 'retirada' ||
    tipoOperacao === 'retirada' ||
    tipoForma === 'retirada';

  if (ehRetirada) {
    return {
      ehEntrega: false,
      ehEntregaExclusivaTransportadoraOuCorreios: false,
      permitirAcertarNaLoja: true,
      permitirPagarNaEntrega: false,
      resumoModalidade: 'Retirada na Loja'
    };
  }

  const ehEntregaPropriaExplicita =
    provedor === 'frete_proprio' ||
    tipoOperacao === 'frota_propria' ||
    tipoOperacao === 'motoboy';

  const nomeTransportadoraOuForma = [
    pedidoEntrega?.transportadora_nome,
    pedidoEntrega?.nome_transportadora,
    pedidoEntrega?.forma_entrega_nome,
    formaEntregaEscolhida?.nome
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const provedorExternoTransportadora = ['melhor_envio', 'correios', 'jadlog', 'transportadora'].includes(
    provedor
  );
  const operacaoTransportadora = ['correios', 'transportadora'].includes(tipoOperacao);
  const formaTransportadora = ['correios', 'transportadora'].includes(tipoForma);
  const nomeIndicaTransportadora = PALAVRAS_CHAVE_TRANSPORTADORA_CORREIOS.some((termo) =>
    nomeTransportadoraOuForma.includes(termo)
  );

  const ehTransportadoraOuCorreios =
    !ehEntregaPropriaExplicita &&
    (provedorExternoTransportadora ||
      tipoEntrega === 'transportadora' ||
      operacaoTransportadora ||
      formaTransportadora ||
      Boolean(String(pedidoEntrega?.servico_correios || '').trim()) ||
      Boolean(String(pedidoEntrega?.transportadora_id || '').trim()) ||
      nomeIndicaTransportadora);

  if (ehTransportadoraOuCorreios) {
    return {
      ehEntrega: true,
      ehEntregaExclusivaTransportadoraOuCorreios: true,
      permitirAcertarNaLoja: false,
      permitirPagarNaEntrega: false,
      resumoModalidade: 'Envio via Transportadora / Correios'
    };
  }

  const ehFreteOuEntrega =
    ehEntregaPropriaExplicita ||
    tipoAtendimento === 'entrega' ||
    tipoOperacao === 'entrega' ||
    tipoOperacao === 'app_entrega' ||
    provedor === 'uber' ||
    (Boolean(tipoForma) && tipoForma !== 'retirada') ||
    Number(pedidoEntrega?.valor_frete || 0) > 0;

  if (ehFreteOuEntrega) {
    const ehAppTerceiro = provedor === 'uber' || tipoOperacao === 'app_entrega';
    return {
      ehEntrega: true,
      ehEntregaExclusivaTransportadoraOuCorreios: false,
      ehEntregaAppTerceiro: ehAppTerceiro,
      permitirAcertarNaLoja: false,
      permitirPagarNaEntrega: !ehAppTerceiro && aceitaPagamentoNaEntrega === true,
      resumoModalidade: ehAppTerceiro ? 'Entrega via Aplicativo' : 'Entrega Local'
    };
  }

  return {
    ehEntrega: false,
    ehEntregaExclusivaTransportadoraOuCorreios: false,
    permitirAcertarNaLoja: true,
    permitirPagarNaEntrega: false,
    resumoModalidade: 'Retirada na Loja'
  };
}

export interface ItemPedidoCheckoutInput {
  nome_produto?: string | null;
  rotulo_variacao?: string | null;
  quantidade?: number | null;
  preco_venda_unitario?: number | null;
}

export interface ParamsItensCheckoutOnlinePedido {
  numeroPedido?: number | string | null;
  nomeLoja?: string | null;
  valorTotal: number;
  saldoDevedor?: number | null;
  valorDesconto?: number | null;
  valorFrete?: number | null;
  valorTaxaDomicilio?: number | null;
  itens?: ItemPedidoCheckoutInput[];
}

export interface ItemCheckoutOnlineMercadoPago {
  titulo: string;
  quantidade: number;
  precoUnitario: number;
}

/**
 * Monta os itens para criação de preferência de pagamento online (Mercado Pago)
 * garantindo que o valor total cobrado corresponda exatamente ao valor pendente/total do pedido.
 */
export function montarItensCheckoutOnlinePedido(
  params: ParamsItensCheckoutOnlinePedido
): ItemCheckoutOnlineMercadoPago[] {
  const valorTotalNum = Number(params.valorTotal || 0);
  const saldoDevedorNum = Number(params.saldoDevedor || 0);
  const valorACobrar = Number(
    Math.max(
      0,
      saldoDevedorNum > 0 && saldoDevedorNum < valorTotalNum ? saldoDevedorNum : valorTotalNum
    ).toFixed(2)
  );

  const valorDesconto = Number(params.valorDesconto || 0);
  const valorFrete = Number(Math.max(0, Number(params.valorFrete || 0)).toFixed(2));
  const valorTaxaDomicilio = Number(Math.max(0, Number(params.valorTaxaDomicilio || 0)).toFixed(2));
  const itensBrutos = Array.isArray(params.itens) ? params.itens : [];

  const todosItensInteirosEPositivos =
    itensBrutos.length > 0 &&
    itensBrutos.every((it) => {
      const qtd = Number(it.quantidade || 0);
      const preco = Number(it.preco_venda_unitario || 0);
      return Number.isInteger(qtd) && qtd >= 1 && preco > 0;
    });

  if (todosItensInteirosEPositivos && valorDesconto <= 0 && valorACobrar > 0) {
    const listaDetalhada: ItemCheckoutOnlineMercadoPago[] = itensBrutos.map((it) => {
      const baseNome = String(it.nome_produto || 'Item').trim();
      const rotulo = String(it.rotulo_variacao || '').trim();
      return {
        titulo: rotulo ? `${baseNome} (${rotulo})` : baseNome,
        quantidade: Number(it.quantidade),
        precoUnitario: Number(Number(it.preco_venda_unitario).toFixed(2))
      };
    });

    const somaItens = listaDetalhada.reduce(
      (acc, it) => acc + it.quantidade * it.precoUnitario,
      0
    );

    if (valorFrete > 0) {
      listaDetalhada.push({
        titulo: 'Frete / Entrega',
        quantidade: 1,
        precoUnitario: valorFrete
      });
    }

    if (valorTaxaDomicilio > 0) {
      listaDetalhada.push({
        titulo: 'Taxa de Atendimento em Domicílio',
        quantidade: 1,
        precoUnitario: valorTaxaDomicilio
      });
    }

    const totalDetalhado = Number((somaItens + valorFrete + valorTaxaDomicilio).toFixed(2));
    if (Math.abs(totalDetalhado - valorACobrar) <= 0.02) {
      return listaDetalhada;
    }
  }

  const numeroRef = params.numeroPedido ? `#${params.numeroPedido}` : '';
  const lojaRef = String(params.nomeLoja || '').trim();
  const tituloConsolidado = ['Pedido', numeroRef, lojaRef ? `- ${lojaRef}` : '']
    .filter(Boolean)
    .join(' ');

  return [
    {
      titulo: tituloConsolidado || 'Pedido Online',
      quantidade: 1,
      precoUnitario: valorACobrar
    }
  ];
}
