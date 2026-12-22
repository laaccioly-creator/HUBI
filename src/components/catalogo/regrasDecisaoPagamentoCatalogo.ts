import type { PedidoEntrega } from '../../types/shipping';

export interface ContextoDecisaoPagamentoCatalogo {
  temProdutoFisico: boolean;
  temServico: boolean;
  isEntregaIntegradaNaVisita?: boolean;
  pedidoEntrega?: Partial<PedidoEntrega> | null;
  formaEntregaEscolhida?: { tipo?: string | null; nome?: string | null } | null;
}

export interface ResultadoDecisaoPagamentoCatalogo {
  ehEntregaExclusivaTransportadoraOuCorreios: boolean;
  permitirAcertarNaLoja: boolean;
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
 * Avalia se o pedido do catálogo online permite "Acertar na loja" ou exige pagamento online imediato.
 * Regra:
 * - Produto físico com entrega exclusivamente via Transportadora ou Correios (sem retirada/serviço): somente "Pagar agora".
 * - Retirada na loja, entrega própria local ou serviço (incluindo pedidos híbridos com serviço): "Pagar agora" e "Acertar na loja".
 */
export function avaliarOpcoesDecisaoPagamentoCatalogo(
  ctx: ContextoDecisaoPagamentoCatalogo
): ResultadoDecisaoPagamentoCatalogo {
  const {
    temProdutoFisico,
    temServico,
    isEntregaIntegradaNaVisita = false,
    pedidoEntrega,
    formaEntregaEscolhida
  } = ctx;

  if (temServico || !temProdutoFisico || isEntregaIntegradaNaVisita) {
    const ehAtendimentoExterno =
      pedidoEntrega?.tipo_atendimento === 'entrega' ||
      isEntregaIntegradaNaVisita ||
      String(pedidoEntrega?.transportadora_nome || '').toLowerCase().includes('domic');

    return {
      ehEntregaExclusivaTransportadoraOuCorreios: false,
      permitirAcertarNaLoja: true,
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
      ehEntregaExclusivaTransportadoraOuCorreios: false,
      permitirAcertarNaLoja: true,
      resumoModalidade: 'Retirada na Loja'
    };
  }

  const ehEntregaPropriaExplicita =
    provedor === 'frete_proprio' ||
    tipoOperacao === 'frota_propria' ||
    tipoOperacao === 'motoboy';

  if (ehEntregaPropriaExplicita) {
    return {
      ehEntregaExclusivaTransportadoraOuCorreios: false,
      permitirAcertarNaLoja: true,
      resumoModalidade: 'Entrega Local'
    };
  }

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
    provedorExternoTransportadora ||
    tipoEntrega === 'transportadora' ||
    operacaoTransportadora ||
    formaTransportadora ||
    Boolean(String(pedidoEntrega?.servico_correios || '').trim()) ||
    Boolean(String(pedidoEntrega?.transportadora_id || '').trim()) ||
    nomeIndicaTransportadora;

  if (ehTransportadoraOuCorreios) {
    return {
      ehEntregaExclusivaTransportadoraOuCorreios: true,
      permitirAcertarNaLoja: false,
      resumoModalidade: 'Envio via Transportadora / Correios'
    };
  }

  return {
    ehEntregaExclusivaTransportadoraOuCorreios: false,
    permitirAcertarNaLoja: true,
    resumoModalidade: tipoAtendimento === 'entrega' ? 'Entrega Local' : 'Retirada na Loja'
  };
}
