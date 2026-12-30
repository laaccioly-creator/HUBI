/**
 * HUBI Print & Receipt Engine
 * Suporta:
 * 1. Impressão Térmica / Bobina (58mm e 80mm) e Folhas A4 / PDF (Conforme modelo de recibo)
 * 2. Janela Dedicada de Impressão com Botão de Ação Direta (compatível com iframes e sandboxes)
 * 3. Impressão Bluetooth ESC/POS Direta (Web Bluetooth API)
 * 4. Formatação de Recibo em Texto para WhatsApp e E-mail
 */

import { Pedido, Loja, ItemPedido } from '../types';
import { obterInfoVencimentoFiado, extrairInfoPagamentoEntrega } from '../utils/statusPedidoUtils';
import { detectarServicoPorCodigo } from '../utils/correiosValidator';
import { formatarNomeTransportadora } from '../utils/shippingDisplay';
import { extrairInfoVisitaPedido } from '../utils/taxaDomicilioUtils';
import { resolverDadosReciboPedido, formatarTelefoneComDdiLimpo } from '../utils/reciboServicoHelper';
import { filtrarAgendamentosVigentesDoPedido } from './agendamentoService';
import { formatarDataLocal, formatarHoraLocal, formatarDataHoraLocal } from '../utils/dateTime';
import { obterDataPagamentoExplicitaPedidoISO } from '../utils/regimeCaixa';
import { getPublicAppUrl } from '../utils/appUrl';
import {
  ehUnidadeAferivel,
  formatarMedidaComUnidade,
  obterRotulosGrandeza,
  extrairUnidadesAferiveisDeItens
} from '../utils/unidadesAferiveis';

const obterDadosReciboComAgendamentosVigentes = (pedido: Pedido, loja?: Loja | null) => {
  const itensPedido = pedido.itens || pedido.itens_pedido || [];
  const agendamentosVigentes = filtrarAgendamentosVigentesDoPedido(
    pedido.agendamentos,
    itensPedido
  ) as NonNullable<Pedido['agendamentos']>;
  const pedidoNormalizado: Pedido = pedido.agendamentos
    ? { ...pedido, agendamentos: agendamentosVigentes }
    : pedido;
  return resolverDadosReciboPedido(pedidoNormalizado, itensPedido, loja);
};

export const formatarDataRecibo = (dataIso?: string | null): string => {
  if (!dataIso) return '';
  try {
    const d = new Date(dataIso);
    if (isNaN(d.getTime())) return '';
    const dataExtenso = formatarDataLocal(d, { day: 'numeric', month: 'long', year: 'numeric' });
    const horaMin = formatarHoraLocal(d, { hour: '2-digit', minute: '2-digit' });
    return `${dataExtenso} às ${horaMin}`;
  } catch {
    return '';
  }
};

export const formatarDataHoraCurtaRecibo = (dataIso?: string | null): string => {
  if (!dataIso) return '';
  try {
    const d = new Date(dataIso);
    if (isNaN(d.getTime())) return '';
    const dataStr = formatarDataLocal(d, { day: '2-digit', month: '2-digit', year: 'numeric' });
    const horaMin = formatarHoraLocal(d, { hour: '2-digit', minute: '2-digit' });
    return `${dataStr} às ${horaMin}`;
  } catch {
    return '';
  }
};

export const ehPedidoWhatsAppBot = (pedido?: { metadados?: unknown } | null): boolean => {
  const meta = (pedido as { metadados?: { canal_origem?: string } | null } | null)?.metadados;
  return meta?.canal_origem === 'whatsapp_bot';
};

export const obterRotuloCanalPedido = (
  pedido?: { origem?: string | null; vendedor?: { nome_completo?: string | null } | null; metadados?: unknown } | null,
  opcoes?: { completo?: boolean; fallbackVendedor?: string }
): string => {
  if (ehPedidoWhatsAppBot(pedido)) {
    return 'WhatsApp (Rubi IA)';
  }
  if (pedido?.origem === 'mercadolivre') {
    return 'Mercado Livre';
  }
  if (pedido?.origem === 'catalogo_online') {
    return opcoes?.completo ? 'Catálogo Online (Pedido Online)' : 'Catálogo Online';
  }
  return pedido?.vendedor?.nome_completo || opcoes?.fallbackVendedor || 'Caixa / Balcão';
};

export const formatarVendedorRecibo = (pedido: Pedido): { label: string; valor: string; ehCatalogo: boolean; contato?: string } => {
  if (ehPedidoWhatsAppBot(pedido)) {
    return {
      label: 'Canal / Vendedor',
      valor: 'WhatsApp (Rubi IA)',
      ehCatalogo: true
    };
  }
  const ehCatalogo = pedido.origem === 'catalogo_online';
  if (ehCatalogo) {
    return {
      label: 'Canal / Vendedor',
      valor: 'Catálogo Online',
      ehCatalogo: true
    };
  }

  const nome = pedido.vendedor?.nome_completo 
    || (pedido as any).nome_vendedor 
    || (pedido.origem === 'pdv_mobile' ? 'PDV Mobile' : 'Caixa / Balcão');

  const contato = pedido.vendedor?.whatsapp_atendimento ? `Tel/Whats: ${pedido.vendedor.whatsapp_atendimento}` : undefined;

  return {
    label: 'Vendedor',
    valor: nome,
    ehCatalogo: false,
    contato
  };
};

export const ehPedidoCaderneta = (pedido?: Pedido | null): boolean => {
  if (!pedido) return false;
  if ((pedido as any).eh_venda_caderneta || (pedido as any).eh_pagamento_caderneta) return true;
  if (Array.isArray(pedido.pagamentos) && pedido.pagamentos.length > 0) {
    const temPagamentoCaderneta = pedido.pagamentos.some(p => 
      p.eh_pagamento_caderneta === true || 
      p.forma_pagamento?.tipo === 'caderneta' ||
      p.forma_pagamento?.nome?.toLowerCase().includes('caderneta') ||
      (p as any).tipo === 'caderneta' ||
      (p as any).forma_tipo === 'caderneta'
    );
    if (temPagamentoCaderneta) return true;
  }
  const formaStr = String((pedido as any).forma_pagamento || (pedido as any).tipo_pagamento || '').toLowerCase();
  if (formaStr.includes('caderneta')) return true;
  return false;
};

export const ehPedidoFiado = (pedido: Pedido): boolean => {
  if (!pedido) return false;
  if (pedido.status_pagamento === 'fiado' || (pedido as any).eh_venda_fiado) return true;
  if (Array.isArray(pedido.pagamentos) && pedido.pagamentos.length > 0) {
    const temPagamentoFiado = pedido.pagamentos.some(p => 
      p.eh_pagamento_fiado === true || 
      p.forma_pagamento?.tipo === 'fiado' ||
      p.forma_pagamento?.nome?.toLowerCase().includes('fiado') ||
      (p as any).forma_tipo === 'fiado'
    );
    if (temPagamentoFiado) return true;
  }
  const formaStr = String((pedido as any).forma_pagamento || (pedido as any).tipo_pagamento || '').toLowerCase();
  if (formaStr.includes('fiado')) return true;
  return false;
};

export const formatarTituloModalidadePagamento = (forma?: string, tipo?: string, ehFiado?: boolean): string => {
  const fLower = (forma || '').toLowerCase();
  const tLower = (tipo || '').toLowerCase();

  if (tLower === 'caderneta' || fLower.includes('caderneta')) {
    return 'Caderneta';
  }
  if (ehFiado || tLower === 'fiado' || fLower.includes('fiado')) {
    return 'Fiado';
  }
  if (tLower === 'cartao_credito' || fLower.includes('crédito') || fLower.includes('credito')) {
    return 'Cartão de Crédito';
  }
  if (tLower === 'cartao_debito' || fLower.includes('débito') || fLower.includes('debito')) {
    return 'Cartão de Débito';
  }
  if (tLower === 'pix' || fLower.includes('pix')) {
    return 'PIX';
  }
  if (tLower === 'dinheiro' || fLower.includes('dinheiro') || fLower.includes('espécie') || fLower.includes('especie')) {
    return 'Dinheiro';
  }

  if (forma && forma.trim()) {
    const limpa = forma.replace(/^Pagamento\s*\((.*?)\)$/, '$1').trim();
    if (limpa && limpa !== 'Pagamento' && limpa !== 'Pagamento no Caixa' && limpa !== 'Mercado Pago Online') {
      return limpa;
    }
  }

  return 'Pagamento';
};

export interface InfoPagamentoRecibo {
  foiPago: boolean;
  ehFiado: boolean;
  ehCaderneta: boolean;
  ehAguardandoPesagem?: boolean;
  statusTexto: string;
  mensagemCaderneta?: string;
  dataPagamento?: string | null;
  totalPago: number;
  pagamentosDetalhados: Array<{
    forma: string;
    origemGateway?: string;
    valor: number;
    parcelas?: number;
    dataPagamento?: string;
  }>;
}

export const obterDadosPagamentoRecibo = (pedido: Pedido): InfoPagamentoRecibo => {
  const ehCaderneta = ehPedidoCaderneta(pedido);
  const temLinhaFiado = Array.isArray(pedido.pagamentos) && pedido.pagamentos.some(
    p => p.eh_pagamento_fiado === true || 
         p.forma_pagamento?.tipo === 'fiado' ||
         (p.forma_pagamento?.nome || '').toLowerCase().includes('fiado') ||
         (p as any).forma_tipo === 'fiado' ||
         (p as any).nome_forma?.toLowerCase().includes('fiado')
  );
  const ehFiado = !ehCaderneta && (ehPedidoFiado(pedido) || temLinhaFiado);

  // Calcula o valor real pago em numerário (dinheiro, pix, cartões) desconsiderando fiado e caderneta
  const valorRealPagoNumerario = Array.isArray(pedido.pagamentos) && pedido.pagamentos.length > 0
    ? pedido.pagamentos
        .filter(p => 
          !p.eh_pagamento_fiado && 
          !p.eh_pagamento_caderneta && 
          p.forma_pagamento?.tipo !== 'fiado' && 
          p.forma_pagamento?.tipo !== 'caderneta' &&
          !(p.forma_pagamento?.nome || '').toLowerCase().includes('fiado') &&
          !(p.forma_pagamento?.nome || '').toLowerCase().includes('caderneta') &&
          (p as any).forma_tipo !== 'fiado' &&
          (p as any).forma_tipo !== 'caderneta'
        )
        .reduce((sum, p) => sum + Number(p.valor || 0), 0)
    : (ehFiado ? 0 : Number(pedido.valor_pago || 0));

  const saldoDevedorReal = Number(pedido.saldo_devedor ?? (Number(pedido.valor_total || 0) - valorRealPagoNumerario));

  // Um pedido fiado só é considerado quitado se foi explicitamente quitado com numerário real que cobriu o total
  const temFiadoEmAberto = ehFiado && (
    !pedido.fiado_quitado ||
    pedido.status_pagamento === 'fiado' ||
    saldoDevedorReal > 0.01 ||
    valorRealPagoNumerario < Number(pedido.valor_total || 0) - 0.01
  );

  let mensagemCaderneta: string | undefined;
  if (ehCaderneta) {
    const infoVenc = obterInfoVencimentoFiado(pedido);
    let textoDiaMes = '';
    if (infoVenc.formatada && infoVenc.formatada.includes('/')) {
      const partes = infoVenc.formatada.split('/');
      textoDiaMes = `${partes[0]}/${partes[1]}`;
    } else {
      textoDiaMes = infoVenc.formatada;
    }
    mensagemCaderneta = `Anotado na caderneta para pagamento no dia ${textoDiaMes}`;
  }

  const statusPag = (ehCaderneta && !pedido.fiado_quitado) ? 'caderneta'
    : temFiadoEmAberto ? 'fiado'
    : pedido.status_pagamento 
    || (Number(pedido.saldo_devedor) <= 0 && Number(pedido.valor_pago) > 0 ? 'pago' 
    : pedido.status === 'concluido' && (!ehFiado || Number(pedido.saldo_devedor) <= 0) ? 'pago' 
    : 'aguardando_pagamento');

  // foiPago é estritamente falso se houver saldo fiado em aberto ou caderneta
  const foiPago = !temFiadoEmAberto && !ehCaderneta && (
    (pedido.status_pagamento === 'pago' && !temLinhaFiado) ||
    (saldoDevedorReal <= 0.01 && valorRealPagoNumerario > 0.01)
  );

  const totalPago = Number(valorRealPagoNumerario);

  const itensPag: InfoPagamentoRecibo['pagamentosDetalhados'] = [];

  if (Array.isArray(pedido.pagamentos) && pedido.pagamentos.length > 0) {
    let pagamentosFiltrados = [...pedido.pagamentos];

    // Se houver mais de um registro e o último já cobre o valor total ou pago do pedido,
    // desconsidera a forma provisória anterior que foi substituída (ex: cartão substituído por Pix)
    if (pagamentosFiltrados.length > 1) {
      pagamentosFiltrados.sort((a, b) => {
        const dataA = new Date(a.data_pagamento || a.criado_em || 0).getTime();
        const dataB = new Date(b.data_pagamento || b.criado_em || 0).getTime();
        return dataB - dataA;
      });

      const ultimo = pagamentosFiltrados[0];
      const valUltimo = Number(ultimo.valor || 0);
      const valNecessario = Number(pedido.valor_pago || pedido.valor_total || 0);
      if (valUltimo >= valNecessario && valNecessario > 0) {
        pagamentosFiltrados = [ultimo];
      }
    }

    for (const p of pagamentosFiltrados) {
      const nomeFormaBruto = p.forma_pagamento?.nome || (p as any).forma_nome || (p as any).nome_forma || '';
      const tipoForma = p.forma_pagamento?.tipo || (p as any).forma_tipo || (p as any).tipo_forma || '';
      const ehFiadoPag = Boolean(p.eh_pagamento_fiado || tipoForma === 'fiado' || nomeFormaBruto.toLowerCase().includes('fiado'));
      const tituloModalidade = formatarTituloModalidadePagamento(nomeFormaBruto, tipoForma, ehFiadoPag);

      const ehMercadoPago = nomeFormaBruto.toLowerCase().includes('mercado pago') 
        || tipoForma.toLowerCase().includes('mercado_pago')
        || (pedido.origem === 'catalogo_online' && (tipoForma === 'pix' || tipoForma === 'cartao_credito' || tipoForma === 'cartao_debito' || nomeFormaBruto.toLowerCase().includes('pix')));

      let origemGateway: string | undefined = undefined;
      if (ehMercadoPago) {
        origemGateway = 'Mercado Pago';
      } else if (ehPedidoWhatsAppBot(pedido)) {
        origemGateway = 'WhatsApp (Rubi IA)';
      } else if (pedido.origem === 'catalogo_online') {
        origemGateway = 'Catálogo Online';
      } else {
        origemGateway = 'PDV / Balcão';
      }

      itensPag.push({
        forma: tituloModalidade,
        origemGateway,
        valor: Number(p.valor || 0),
        parcelas: p.parcelas && p.parcelas > 1 ? p.parcelas : undefined,
        dataPagamento: p.data_pagamento
      });
    }
  } else if (foiPago || ehFiado) {
    // Fallback caso não haja registro na tabela filha pagamentos_pedido
    const ehCatalogo = pedido.origem === 'catalogo_online';
    const formaPedido = String((pedido as any).forma_pagamento || (pedido as any).tipo_pagamento || '').trim();
    const tituloModalidade = formatarTituloModalidadePagamento(formaPedido, undefined, ehFiado);

    itensPag.push({
      forma: tituloModalidade,
      origemGateway: ehPedidoWhatsAppBot(pedido) ? 'WhatsApp (Rubi IA)' : ehCatalogo ? 'Catálogo Online' : 'PDV / Balcão',
      valor: totalPago,
      dataPagamento: pedido.data_pagamento || pedido.atualizado_em || pedido.data_venda
    });
  }

  const ehAguardandoPesagem = pedido.status_pagamento === 'aguardando_pesagem';
  const dataPagamentoResolvida = foiPago ? (obterDataPagamentoExplicitaPedidoISO(pedido) || null) : null;

  return {
    foiPago,
    ehFiado,
    ehCaderneta,
    ehAguardandoPesagem,
    statusTexto: ehAguardandoPesagem
      ? 'AGUARDANDO PESAGEM / SEPARAÇÃO'
      : ehCaderneta
        ? 'CADERNETA'
        : (ehFiado || pedido.status_pagamento === 'fiado' || temLinhaFiado) && !foiPago
          ? 'AGUARDANDO PAGAMENTO (FIADO)'
          : foiPago
            ? '✓ PAGO'
            : 'AGUARDANDO PAGAMENTO',
    mensagemCaderneta,
    dataPagamento: dataPagamentoResolvida,
    totalPago,
    pagamentosDetalhados: itensPag
  };
};

export interface InfoEntregaRecibo {
  ehRetirada: boolean;
  formaEntregaTexto: string;
  labelEndereco: string;
  enderecoExibicao: string;
  codigoRastreio?: string | null;
  codigoCorrida?: string | null;
  nomeApp?: string | null;
}

export const obterInfoEntregaRecibo = (
  pedido: Pedido,
  loja?: Loja | null,
  pedidoEntregaRef?: any
): InfoEntregaRecibo => {
  const rawPe = (pedido as any).pedido_entrega || (pedido as any).pedido_entregas || pedidoEntregaRef;
  const pe = Array.isArray(rawPe) ? rawPe[0] : rawPe;
  const metaTransp = (pedido as any).metadados?.transportadora_nome;
  const metaTipo = (pedido as any).metadados?.tipo_atendimento;
  const metaProvedor = (pedido as any).metadados?.provedor_frete;

  const provedor = (pe?.provedor || metaProvedor || '').toLowerCase();
  const transp = (pe?.transportadora_nome || pe?.forma_entrega_nome || metaTransp || (pedido as any).nome_transportadora || pedido.forma_entrega?.nome || '').trim();
  const servico = (pe?.servico_codigo || (pedido as any).metadados?.servico_frete_codigo || pe?.nome_app || '').toLowerCase();

  const nomeApp = (pedido as any)?.nome_app || pe?.nome_app || (pedido as any)?.metadados?.nome_app;
  const rawCodigoCorrida = (pedido as any)?.codigo_corrida || pe?.codigo_corrida || (pedido as any)?.metadados?.codigo_corrida;
  const codigoCorrida = (rawCodigoCorrida && !String(rawCodigoCorrida).startsWith('dqt_') && (String(rawCodigoCorrida).startsWith('del_') || !String(rawCodigoCorrida).includes('_'))) ? rawCodigoCorrida : null;

  const temFreteCobrado = Number(pedido.valor_frete || 0) > 0 || Number(pe?.valor_frete || 0) > 0;
  const transpEhRetirada = /retirada|balc[aã]o|retirar\s+na\s+loja/i.test(transp);
  const temProvedorEntrega = Boolean(
    (provedor && provedor !== 'retirada_loja') ||
    (transp && !transpEhRetirada) ||
    (servico && servico !== 'retirada') ||
    Boolean(nomeApp) ||
    Boolean(codigoCorrida)
  );
  const temEnderecoEntrega = Boolean(pe?.destino_logradouro || pedido.endereco_entrega);

  const dadosRecibo = obterDadosReciboComAgendamentosVigentes(pedido, loja);
  if (dadosRecibo.isSomenteServico) {
    return {
      ehRetirada: !dadosRecibo.isAtendimentoDomicilio,
      formaEntregaTexto: dadosRecibo.badgeLocalValor,
      labelEndereco: `${dadosRecibo.rotuloEndereco}:`,
      enderecoExibicao: dadosRecibo.enderecoFormatado,
      codigoRastreio: null,
      codigoCorrida: null,
      nomeApp: null
    };
  }

  const infoVisita = extrairInfoVisitaPedido(pedido, loja);
  if (infoVisita.temServicoExterno) {
    const enderecoDestino = infoVisita.enderecoVisita || pedido.endereco_entrega || pe?.destino_logradouro || 'No Endereço do Cliente';
    return {
      ehRetirada: false,
      formaEntregaTexto: 'Atendimento a Domicílio',
      labelEndereco: 'Local de Prestação do Serviço: No Endereço do Cliente -',
      enderecoExibicao: enderecoDestino,
      codigoRastreio: null,
      codigoCorrida: null,
      nomeApp: null
    };
  }

  // É retirada APENAS se não houver frete cobrado, não houver provedor de entrega e o tipo for retirada ou sem dados de entrega
  const ehRetirada = !temFreteCobrado && (transpEhRetirada || (!temProvedorEntrega && (
    pe?.tipo_atendimento === 'retirada' ||
    metaTipo === 'retirada' ||
    (!pe && !metaTransp && !temEnderecoEntrega)
  )));

  if (ehRetirada) {
    const enderecoLoja = [
      loja?.endereco_logradouro,
      loja?.endereco_numero,
      loja?.endereco_bairro,
      loja?.endereco_cidade,
      loja?.endereco_estado
    ].filter(Boolean).join(', ') || 'Balcão da Loja Física';

    return {
      ehRetirada: true,
      formaEntregaTexto: 'Retirada na Loja',
      labelEndereco: 'Local de Retirada (Loja):',
      enderecoExibicao: enderecoLoja,
      codigoRastreio: null,
      codigoCorrida: null,
      nomeApp: null
    };
  }

  const ehMelhorEnvio =
    provedor === 'melhor_envio' ||
    (pedido as any).metadados?.provedor_frete === 'melhor_envio' ||
    Boolean((pedido as any).metadados?.melhor_envio_order_id) ||
    (pe?.provedor as any) === 'melhor_envio' ||
    transp.toLowerCase().includes('melhor envio') ||
    transp.toLowerCase().includes('melhorenvio');

  const ehTransportadoraPrivada =
    !ehMelhorEnvio &&
    (pe?.tipo_operacao === 'transportadora' ||
    (pedido as any)?.tipo_operacao === 'transportadora' ||
    Boolean(pe?.transportadora_id) ||
    transp.toLowerCase().includes('jadlog') ||
    (transp.toLowerCase().includes('transportadora') && !transp.toLowerCase().includes('correios')));

  const servicoCorreios =
    (pedido as any).servico_correios ||
    pe?.servico_correios ||
    (servico === '1' || servico.includes('sedex') || (transp.toLowerCase().includes('sedex') && !ehTransportadoraPrivada) ? 'SEDEX' : '') ||
    (servico === '2' || servico.includes('pac') || (transp.toLowerCase().includes('pac') && !ehTransportadoraPrivada) ? 'PAC' : '') ||
    (!ehTransportadoraPrivada ? detectarServicoPorCodigo(pe?.codigo_rastreio || pedido.codigo_rastreio) : null);

  const ehCorreios =
    !ehTransportadoraPrivada &&
    (provedor === 'correios' ||
    pe?.tipo_operacao === 'correios' ||
    transp.toLowerCase().includes('correios') ||
    servico.includes('correios') ||
    servico === '1' ||
    servico === '2' ||
    Boolean(servicoCorreios));

  const ehAppEntrega =
    pe?.tipo_operacao === 'app_entrega' ||
    (pedido as any)?.tipo_operacao === 'app_entrega' ||
    Boolean(pe?.app_entrega_id) ||
    Boolean(nomeApp) ||
    Boolean(codigoCorrida) ||
    (!ehMelhorEnvio && !ehTransportadoraPrivada && !ehCorreios && (
      transp.toLowerCase().includes('uber') ||
      transp.toLowerCase().includes('99') ||
      transp.toLowerCase().includes('lalamove')
    ));

  let formaEntregaTexto = 'Frete Próprio';

  if (ehMelhorEnvio) {
    if (transp.toLowerCase().includes('jadlog') || servico.includes('jadlog') || servico === '3' || servico === '4') {
      if (servico === '3' || transp.toLowerCase().includes('.package') || transp.toLowerCase().includes('package')) {
        formaEntregaTexto = 'Jadlog (.Package)';
      } else if (servico === '4' || transp.toLowerCase().includes('.com') || transp.toLowerCase().includes('jadlog.com')) {
        formaEntregaTexto = 'Jadlog (.Com)';
      } else {
        formaEntregaTexto = 'Jadlog (.Package)';
      }
    } else if (transp.toLowerCase().includes('correios') || servico.includes('correios') || servico === '1' || servico === '2') {
      const servicoReal = servicoCorreios || (servico === '1' ? 'SEDEX' : servico === '2' ? 'PAC' : '');
      formaEntregaTexto = servicoReal ? `Correios (${servicoReal})` : 'Correios';
    } else {
      formaEntregaTexto = transp || 'Melhor Envio';
    }
  } else if (ehTransportadoraPrivada) {
    if (transp.toLowerCase().includes('jadlog') || servico.includes('jadlog')) {
      formaEntregaTexto = 'Jadlog (.Package)';
    } else {
      formaEntregaTexto = formatarNomeTransportadora(transp || 'Transportadora');
    }
  } else if (ehCorreios) {
    formaEntregaTexto = servicoCorreios ? `Correios (${servicoCorreios})` : 'Correios';
  } else if (ehAppEntrega) {
    if (provedor === 'uber' || transp.toLowerCase().includes('uber direct') || (nomeApp && nomeApp.toLowerCase().includes('uber direct'))) {
      formaEntregaTexto = 'Uber Direct';
    } else if (nomeApp && !nomeApp.toLowerCase().includes('direct')) {
      formaEntregaTexto = nomeApp;
    } else if (transp.toLowerCase().includes('uber flash')) {
      formaEntregaTexto = 'Uber Flash';
    } else if (transp.toLowerCase().includes('99')) {
      formaEntregaTexto = '99 Entrega';
    } else if (transp.toLowerCase().includes('lalamove')) {
      formaEntregaTexto = 'Lalamove';
    } else if (transp && transp.toLowerCase() !== 'entrega' && !transp.toLowerCase().includes('corrida')) {
      formaEntregaTexto = transp;
    } else {
      formaEntregaTexto = (nomeApp && nomeApp.toLowerCase().includes('uber')) ? 'Uber Direct' : (nomeApp || 'App de Corrida');
    }
  } else if (transp.toLowerCase().includes('uber flash')) {
    formaEntregaTexto = 'Uber Flash';
  } else if (provedor === 'uber' || transp.toLowerCase().includes('uber direct')) {
    formaEntregaTexto = 'Uber Direct';
  } else if (provedor === 'frete_proprio' || provedor === 'proprio' || pe?.tipo_atendimento === 'proprio') {
    if (transp && transp.toLowerCase() !== 'entrega' && transp.toLowerCase() !== 'entrega padrão') {
      formaEntregaTexto = transp;
    } else {
      formaEntregaTexto = 'Frete Próprio';
    }
  } else if (transp && transp.toLowerCase() !== 'entrega' && transp.toLowerCase() !== 'entrega padrão') {
    formaEntregaTexto = formatarNomeTransportadora(transp);
  } else {
    formaEntregaTexto = 'Frete Próprio';
  }

  let enderecoDestino = '';
  if (pe?.destino_logradouro) {
    const comp = pe.destino_complemento ? ` - ${pe.destino_complemento}` : '';
    const cep = pe.destino_cep ? ` (CEP: ${pe.destino_cep})` : '';
    enderecoDestino = `${pe.destino_logradouro}, ${pe.destino_numero || 'S/N'}${comp}, ${pe.destino_bairro}, ${pe.destino_cidade}-${pe.destino_uf}${cep}`;
  } else if (pedido.endereco_entrega) {
    enderecoDestino = pedido.endereco_entrega;
  } else if (pedido.cliente?.endereco_principal) {
    enderecoDestino = pedido.cliente.endereco_principal;
  } else {
    enderecoDestino = 'Endereço de entrega não informado';
  }

  return {
    ehRetirada: false,
    formaEntregaTexto,
    labelEndereco: 'Endereço de Entrega:',
    enderecoExibicao: enderecoDestino,
    codigoRastreio: pe?.codigo_rastreio || pedido.codigo_rastreio || null,
    codigoCorrida: codigoCorrida || null,
    nomeApp: nomeApp || null
  };
};

export class PrintService {
  /**
   * Dispara a impressão do recibo formatado abrindo a janela de impressão nativa e/ou popup dedicado
   * (compatível com navegadores desktop, celulares e ambientes embutidos/iframes).
   */
  static printReceipt(pedido: Pedido, loja?: Loja | null, format: '58mm' | '80mm' | 'a4' = '80mm'): void {
    console.log('🖨️ [HUBI PrintService] Início da impressão de recibo:', { format, pedido, loja });

    if (!pedido) {
      console.warn('⚠️ [HUBI PrintService] Pedido inválido ou não fornecido para impressão!');
      return;
    }

    try {
      const isA4 = format === 'a4';
      const is58 = format === '58mm';
      const pageWidth = isA4 ? '210mm' : is58 ? '58mm' : '80mm';
      const maxCssWidth = isA4 ? '680px' : is58 ? '320px' : '380px';
      const nomeLoja = loja?.nome_fantasia || 'Rubi PDV';
      
      // Endereço e telefone da loja formatados
      const enderecoLinha = [
        loja?.endereco_logradouro,
        loja?.endereco_numero,
        loja?.endereco_bairro,
        loja?.endereco_cidade
      ].filter(Boolean).join(', ');

      const telefoneLoja = loja?.whatsapp || loja?.telefone;
      const lojaContatoFormatado = [enderecoLinha, telefoneLoja ? formatarTelefoneComDdiLimpo(telefoneLoja) : ''].filter(Boolean).join(' - ');

      // Dados do vendedor / canal de venda (antes do cliente)
      const vendedorInfo = formatarVendedorRecibo(pedido);

      // Dados de pagamento (após o valor total)
      const pagamentoInfo = obterDadosPagamentoRecibo(pedido);
      const infoEntregaPresencial = extrairInfoPagamentoEntrega(pedido);

      // Dados fiéis de frete, forma de entrega e endereçamento
      const dadosRecibo = obterDadosReciboComAgendamentosVigentes(pedido, loja);
      const {
        ehRetirada,
        formaEntregaTexto,
        labelEndereco,
        enderecoExibicao,
        codigoRastreio,
        codigoCorrida
      } = obterInfoEntregaRecibo(pedido, loja);
      const ehRetiradaOuLoja = Boolean(ehRetirada || (dadosRecibo.isSomenteServico && !dadosRecibo.isAtendimentoDomicilio));

      // Dados do cliente
      const clienteNome = pedido.cliente?.nome || (pedido as any).nome_cliente || 'Cliente';
      const clienteTelefone = pedido.cliente?.whatsapp || pedido.cliente?.telefone;
      const clienteContatoFormatado = clienteTelefone ? formatarTelefoneComDdiLimpo(clienteTelefone) : '';

      const itens = (pedido.itens || (pedido as any).itens_pedido || []) as ItemPedido[];
      const totalQuantidade = itens.reduce((acc, item) => acc + Number(item.quantidade || 1), 0);
      const dataFormatada = formatarDataRecibo(pedido.data_venda || pedido.criado_em);
      const dataPedidoCurta = formatarDataHoraCurtaRecibo(pedido.data_venda || pedido.criado_em);
      const dataPagamentoCurta = pagamentoInfo.foiPago && pagamentoInfo.dataPagamento
        ? formatarDataHoraCurtaRecibo(pagamentoInfo.dataPagamento)
        : '';

      console.log(`🖨️ [HUBI PrintService] Formatando ${itens.length} itens do pedido #${pedido.numero_pedido}...`);

      const formatNumeroMoeda = (val: number | string | null | undefined): string => {
        const n = Number(val || 0);
        return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      };

      const itensHtml = itens.length > 0 ? itens.map(item => {
        const qtdSol = Number((item as any).quantidade_solicitada ?? (item as any).peso_solicitado_kg ?? 0);
        const qtdReal = Number(item.quantidade || 1);
        const unidade = ((item as any).unidade_medida || (item as any).tipo_unidade || (item as any).produto?.unidade_medida || 'un').toLowerCase();
        const ehAferivel = ehUnidadeAferivel(unidade);
        const teveVariacaoPeso = ehAferivel && qtdSol > 0 && Math.abs(qtdSol - qtdReal) > 0.001;
        const rotuloComp = obterRotulosGrandeza([unidade]).rotuloComparativoRecibo;
        const vlUnitario = Number(item.preco_venda_unitario ?? (item as any).preco_unitario ?? 0);
        const vlTotal = Number(item.subtotal ?? (vlUnitario * qtdReal));
        const nomeCompleto = `${item.nome_produto || 'Item'}${item.rotulo_variacao ? ` / ${item.rotulo_variacao}` : ''}`;

        if (isA4) {
          return `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 6px 4px 6px 0; font-size: 13px; font-weight: 700; color: #0f172a; text-align: left; vertical-align: top;">
              ${ehAferivel ? formatarMedidaComUnidade(qtdReal, unidade) : `${qtdReal}`}
            </td>
            <td style="padding: 6px 8px; font-size: 13px; color: #1e293b; text-align: left; vertical-align: top;">
              <div>${nomeCompleto}</div>
              ${teveVariacaoPeso ? `
                <div style="font-size: 11px; color: #b45309; font-weight: 600; margin-top: 1px;">
                  (Pedido: ${formatarMedidaComUnidade(qtdSol, unidade)} | ${rotuloComp}: ${formatarMedidaComUnidade(qtdReal, unidade)})
                </div>
              ` : ''}
            </td>
            <td style="padding: 6px 8px; font-size: 13px; font-weight: 600; color: #334155; text-align: right; white-space: nowrap; vertical-align: top;">
              ${formatNumeroMoeda(vlUnitario)}
            </td>
            <td style="padding: 6px 0 6px 8px; font-size: 13px; font-weight: 700; color: #0f172a; text-align: right; white-space: nowrap; vertical-align: top;">
              ${formatNumeroMoeda(vlTotal)}
            </td>
          </tr>
        `;
        }

        const qtdTexto = ehAferivel ? formatarMedidaComUnidade(qtdReal, unidade) : `${qtdReal}x`;
        return `
        <tr style="border-bottom: 1px dashed #f1f5f9; font-size: 11px; line-height: 1.4;">
          <td style="padding: 4px 2px 4px 0; text-align: left; font-weight: 800; color: #0f172a; white-space: nowrap; vertical-align: top;">
            ${qtdTexto}
          </td>
          <td style="padding: 4px 4px; text-align: left; color: #1e293b; white-space: normal; word-break: break-word; overflow: visible; line-height: 1.4; vertical-align: top;" title="${nomeCompleto}">
            ${nomeCompleto}
          </td>
          <td style="padding: 4px 2px; text-align: right; font-weight: 600; color: #475569; white-space: nowrap; vertical-align: top;">
            ${formatNumeroMoeda(vlUnitario)}
          </td>
          <td style="padding: 4px 0 4px 2px; text-align: right; font-weight: 800; color: #0f172a; white-space: nowrap; vertical-align: top;">
            ${formatNumeroMoeda(vlTotal)}
          </td>
        </tr>
        ${teveVariacaoPeso ? `
          <tr>
            <td colspan="4" style="padding: 0 0 3px 0; font-size: 9px; color: #b45309; font-weight: 600;">
              (Pedido: ${formatarMedidaComUnidade(qtdSol, unidade)} | ${rotuloComp}: ${formatarMedidaComUnidade(qtdReal, unidade)})
            </td>
          </tr>
        ` : ''}
      `;
      }).join('') : `
        <tr>
          <td colspan="4" style="padding: 8px 0; text-align: center; font-size: 11px; color: #64748b;">
            (Itens não detalhados)
          </td>
        </tr>
      `;

      const logoHtml = loja?.url_logo ? `
        <div style="text-align: center; margin-bottom: 12px;">
          <img src="${loja.url_logo}" alt="${nomeLoja}" style="max-height: ${isA4 ? '60px' : '45px'}; max-width: 200px; object-fit: contain;" />
        </div>
      ` : '';

      const receiptInnerHtml = `
        <div class="receipt-container" style="
          font-family: 'ui-monospace', 'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace;
          color: #1e293b !important;
          background: #ffffff !important;
          font-size: ${isA4 ? '13px' : '11px'};
          line-height: 1.4;
          width: 100%;
          max-width: ${maxCssWidth};
          margin: 0 auto;
          padding: ${isA4 ? '35px 25px' : '12px 8px'};
          box-sizing: border-box;
        ">
          <!-- Logo e Cabeçalho da Loja -->
          <div style="text-align: center; border-bottom: 1px dashed #cbd5e1; padding-bottom: 10px; margin-bottom: 10px;">
            ${logoHtml}
            <div style="font-weight: 800; font-size: ${isA4 ? '16px' : '13px'}; text-transform: uppercase; margin-bottom: 2px; color: #0f172a;">
              ${nomeLoja}
            </div>
            ${enderecoLinha ? `<div style="font-size: ${isA4 ? '12px' : '10px'}; color: #475569;">${enderecoLinha}</div>` : ''}
            ${telefoneLoja ? `<div style="font-size: ${isA4 ? '12px' : '10px'}; color: #475569;">${telefoneLoja}</div>` : ''}
          </div>

          <!-- Título RECIBO # e Data/Hora no Topo -->
          <div style="display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 8px; border-bottom: 1px dashed #cbd5e1; padding-bottom: 8px; margin-bottom: 10px; font-size: ${isA4 ? '12px' : '10px'};">
            <span style="font-weight: 800; color: #0f172a; font-size: ${isA4 ? '14px' : '11px'};">
              RECIBO #${pedido.numero_pedido}
            </span>
            <span style="color: #334155; font-weight: 600;">
              Data do Pedido: <strong style="color: #0f172a;">${dataPedidoCurta || dataFormatada}</strong>
            </span>
          </div>

          ${pedido.status === 'cancelado' ? `
          <div style="display: block; margin-bottom: 10px; padding: 6px 14px; border: 2px dashed #e11d48; background: #fff1f2; border-radius: 8px; text-align: center;">
            <span style="color: #e11d48; font-weight: 900; font-size: ${isA4 ? '15px' : '12px'}; letter-spacing: 1.5px; text-transform: uppercase; display: block;">
              PEDIDO CANCELADO
            </span>
            <span style="color: #be123c; font-size: ${isA4 ? '11px' : '9px'}; font-weight: 700; text-transform: uppercase; display: block; margin-top: 2px;">
              Venda anulada no sistema
            </span>
          </div>
          ` : ''}

          <!-- Informações do Vendedor / Origem (Antes do Cliente) -->
          <div style="margin-bottom: 10px; font-size: ${isA4 ? '12px' : '10px'}; color: #334155; border-bottom: 1px dashed #e2e8f0; padding-bottom: 6px;">
            <div style="font-size: ${isA4 ? '11px' : '9px'}; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 1px;">
              ${vendedorInfo.label}:
            </div>
            <div style="font-weight: 700; color: #0f172a; font-size: ${isA4 ? '13px' : '11px'};">
              ${vendedorInfo.valor}
              ${vendedorInfo.ehCatalogo ? `<span style="font-size: ${isA4 ? '11px' : '9px'}; font-weight: 600; color: #059669; margin-left: 4px;">(Pedido Online)</span>` : ''}
            </div>
            ${vendedorInfo.contato ? `<div style="font-size: ${isA4 ? '11px' : '9px'}; color: #64748b; margin-top: 1px;">${vendedorInfo.contato}</div>` : ''}
          </div>

          <!-- Informações do Cliente -->
          <div style="margin-bottom: 10px; font-size: ${isA4 ? '12px' : '10px'}; color: #334155; border-bottom: 1px dashed #e2e8f0; padding-bottom: 6px;">
            <div style="font-size: ${isA4 ? '11px' : '9px'}; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 1px;">
              Cliente:
            </div>
            <div style="font-weight: 700; color: #0f172a; font-size: ${isA4 ? '13px' : '11px'};">
              ${clienteNome}
            </div>
            ${clienteTelefone ? `
              <div style="font-size: ${isA4 ? '11px' : '10px'}; color: #475569; margin-top: 1px;">
                ${clienteTelefone}
              </div>
            ` : ''}
          </div>

          <!-- Bloco de Forma de Entrega / Local do Serviço e Endereço -->
          <div style="margin-bottom: 14px; padding: 8px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px;">
              <span style="font-size: ${isA4 ? '11px' : '9px'}; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.5px;">
                ${dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? 'LOCAL DO ATENDIMENTO:' : (ehRetirada ? 'FORMA DE RETIRADA:' : 'Forma de Entrega:')}
              </span>
              <span style="font-size: ${isA4 ? '11px' : '9px'}; font-weight: 800; color: ${dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? '#047857' : (ehRetirada ? '#7e22ce' : '#047857')}; background: ${dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? '#d1fae5' : (ehRetirada ? '#f3e8ff' : '#d1fae5')}; padding: 1px 6px; border-radius: 4px;">
                ${dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? dadosRecibo.badgeLocalValor : formaEntregaTexto}
              </span>
            </div>
            ${(dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? dadosRecibo.enderecoFormatado : enderecoExibicao) ? `
              <div style="font-size: ${isA4 ? '12px' : '10px'}; color: #334155; margin-top: 4px; border-top: 1px dashed #cbd5e1; padding-top: 4px; line-height: 1.3;">
                <strong>${dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? `${dadosRecibo.rotuloEndereco}:` : labelEndereco}</strong> ${dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido ? dadosRecibo.enderecoFormatado : enderecoExibicao}
              </div>
            ` : ''}
            ${dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao ? `
              <div style="font-size: ${isA4 ? '11px' : '9px'}; color: #334155; margin-top: 4px; border-top: 1px dashed #cbd5e1; padding-top: 4px; line-height: 1.3;">
                <strong>ENTREGA / RETIRADA DOS PRODUTOS:</strong> ${dadosRecibo.entregaProdutosDescricao}
                ${dadosRecibo.entregaProdutosEndereco ? `<br/><span style="color:#475569;">Destino: ${dadosRecibo.entregaProdutosEndereco}</span>` : ''}
              </div>
            ` : ''}
            ${codigoRastreio ? `
              <div style="font-size: ${isA4 ? '11px' : '9px'}; color: #059669; margin-top: 3px; font-weight: 700;">
                Código de Rastreio: ${codigoRastreio}
              </div>
            ` : ''}
            ${codigoCorrida ? `
              <div style="font-size: ${isA4 ? '11px' : '9px'}; color: #059669; margin-top: 3px; font-weight: 700;">
                Código da Corrida: ${codigoCorrida}
              </div>
            ` : ''}
          </div>

          <!-- Resumo de Itens -->
          <div style="font-size: ${isA4 ? '14px' : '12px'}; font-weight: 600; color: #334155; margin-bottom: 4px;">
            ${itens.length} itens (Qtd.: ${totalQuantidade})
          </div>

          <!-- Linha Divisória Superior -->
          <div style="border-top: 1.5px solid #334155; margin: 4px 0 8px 0;"></div>

          <!-- Tabela de Itens Formatada -->
          <table style="width: 100%; border-collapse: collapse; margin: 4px 0; table-layout: fixed;">
            <thead>
              ${isA4 ? `
                <tr style="border-bottom: 1.5px solid #0f172a; text-transform: uppercase; font-size: 11px; font-weight: 800; color: #475569;">
                  <th style="padding: 6px 4px 6px 0; text-align: left; width: 45px;">Qtd</th>
                  <th style="padding: 6px 8px; text-align: left;">Descrição do Produto</th>
                  <th style="padding: 6px 8px; text-align: right; width: 85px; white-space: nowrap;">Unitário</th>
                  <th style="padding: 6px 0 6px 8px; text-align: right; width: 95px; white-space: nowrap;">Total</th>
                </tr>
              ` : `
                <tr style="border-bottom: 1px dashed #cbd5e1; text-transform: uppercase; font-size: 9.5px; font-weight: 800; color: #64748b;">
                  <th style="padding: 4px 2px 4px 0; text-align: left; width: ${is58 ? '36px' : '44px'};">Qtd</th>
                  <th style="padding: 4px 4px; text-align: left;">Descrição</th>
                  <th style="padding: 4px 2px; text-align: right; width: ${is58 ? '44px' : '52px'};">Unit</th>
                  <th style="padding: 4px 0 4px 2px; text-align: right; width: ${is58 ? '54px' : '64px'};">Total</th>
                </tr>
              `}
            </thead>
            <tbody>
              ${itensHtml}
            </tbody>
          </table>

          <!-- Fechamento Financeiro: Subtotal, Desconto e Frete -->
          <div style="margin-top: 8px; padding-top: 6px; font-size: ${isA4 ? '12px' : '11px'}; color: #475569; border-top: 1px dashed #e2e8f0;">
            ${(() => {
              const infoVisita = extrairInfoVisitaPedido(pedido, loja);
              if (dadosRecibo.isPedidoHibrido) {
                return `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Subtotal dos Produtos:</span>
                    <span>R$ ${formatNumeroMoeda(dadosRecibo.subtotalProdutos)}</span>
                  </div>
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Subtotal dos Serviços:</span>
                    <span>R$ ${formatNumeroMoeda(dadosRecibo.subtotalServicos)}</span>
                  </div>`;
              }
              if (dadosRecibo.isSomenteServico) {
                return `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>${dadosRecibo.rotuloSubtotal}:</span>
                    <span>R$ ${formatNumeroMoeda(dadosRecibo.subtotalItens)}</span>
                  </div>`;
              }
              let htmlFechamento = '';
              if (infoVisita.subtotalProdutos > 0) {
                htmlFechamento += `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Subtotal dos Produtos:</span>
                    <span>R$ ${formatNumeroMoeda(infoVisita.subtotalProdutos)}</span>
                  </div>`;
              }
              if (infoVisita.subtotalServicos > 0) {
                htmlFechamento += `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Subtotal dos Serviços:</span>
                    <span>R$ ${formatNumeroMoeda(infoVisita.subtotalServicos)}</span>
                  </div>`;
              }
              if (!infoVisita.temServicoExterno && infoVisita.totalServicos === 0 && infoVisita.subtotalProdutos === 0) {
                htmlFechamento += `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Subtotal dos Produtos:</span>
                    <span>R$ ${formatNumeroMoeda(pedido.subtotal_produtos || pedido.subtotal || 0)}</span>
                  </div>`;
              }
              return htmlFechamento;
            })()}
            ${Number(pedido.valor_desconto || 0) > 0 ? `
              <div style="display: flex; justify-content: space-between; margin: 2px 0; color: #dc2626;">
                <span>Desconto Aplicado:</span>
                <span>- R$ ${formatNumeroMoeda(pedido.valor_desconto)}</span>
              </div>
            ` : ''}
            ${(() => {
              const infoVisita = extrairInfoVisitaPedido(pedido, loja);
              if (dadosRecibo.isPedidoHibrido) {
                let htmlHibrido = '';
                if (dadosRecibo.taxaVisitaDomicilio > 0) {
                  htmlHibrido += `
                    <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                      <span>Taxa de Visita (Domicílio):</span>
                      <span style="font-weight: 600; color: #0f172a;">
                        + R$ ${formatNumeroMoeda(dadosRecibo.taxaVisitaDomicilio)}
                      </span>
                    </div>`;
                } else if (dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta) {
                  htmlHibrido += `
                    <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                      <span>Taxa de Visita (Domicílio):</span>
                      <span style="font-weight: 600; color: #059669;">Isenta (serviço aprovado)</span>
                    </div>`;
                }
                const textoFreteHibrido =
                  dadosRecibo.valorFreteProdutos > 0
                    ? `+ R$ ${formatNumeroMoeda(dadosRecibo.valorFreteProdutos)}`
                    : dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio
                    ? 'R$ 0,00 — Incluso na visita'
                    : 'Grátis';
                const labelFreteHibrido =
                  dadosRecibo.valorFreteProdutos === 0 && !dadosRecibo.isAtendimentoDomicilio
                    ? 'Retirada na Loja:'
                    : 'Frete de Entrega:';
                htmlHibrido += `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>${labelFreteHibrido}</span>
                    <span style="font-weight: 600; color: #0f172a;">${textoFreteHibrido}</span>
                  </div>`;
                return htmlHibrido;
              }
              if (dadosRecibo.isSomenteServico) {
                if (dadosRecibo.taxaVisitaDomicilio > 0) {
                  return `
                    <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                      <span>${dadosRecibo.rotuloTaxaAdicional || 'Taxa de Visita (Domicílio)'}:</span>
                      <span style="font-weight: 600; color: #0f172a;">
                        + R$ ${formatNumeroMoeda(dadosRecibo.taxaVisitaDomicilio)}
                      </span>
                    </div>`;
                }
                if (dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta) {
                  return `
                    <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                      <span>Taxa de Visita (Domicílio):</span>
                      <span style="font-weight: 600; color: #059669;">Isenta (serviço aprovado)</span>
                    </div>`;
                }
                return '';
              }
              if (infoVisita.temServicoExterno) {
                const valorTaxa = infoVisita.taxaVisitaCobrada > 0 ? infoVisita.taxaVisitaCobrada : Number(pedido.valor_frete || 0);
                return `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Taxa de Visita (Domicílio):</span>
                    <span style="font-weight: 600; color: ${infoVisita.taxaVisitaIsenta && valorTaxa === 0 ? '#059669' : '#0f172a'};">
                      ${infoVisita.taxaVisitaIsenta && valorTaxa === 0 ? 'Isenta (serviço aprovado)' : `+ R$ ${formatNumeroMoeda(valorTaxa)}`}
                    </span>
                  </div>`;
              }
              if (!ehRetirada) {
                return `
                  <div style="display: flex; justify-content: space-between; margin: 2px 0;">
                    <span>Frete${formaEntregaTexto ? ` (${formaEntregaTexto})` : ''}:</span>
                    <span style="font-weight: 600;">
                      ${Number(pedido.valor_frete || 0) > 0 
                        ? `+ R$ ${formatNumeroMoeda(pedido.valor_frete)}` 
                        : (formaEntregaTexto && !formaEntregaTexto.toLowerCase().includes('definir') && !formaEntregaTexto.toLowerCase().includes('combinar'))
                          ? 'Grátis (R$ 0,00)'
                          : 'A Definir'}
                    </span>
                  </div>`;
              }
              return '';
            })()}
          </div>

          <!-- Linha Divisória Tracejada -->
          <div style="border-top: 1px dashed #cbd5e1; margin: 8px 0 6px 0;"></div>

          <!-- Total da Venda em Destaque -->
          <div style="display: flex; justify-content: space-between; align-items: center; margin: 8px 0 6px 0; font-size: ${isA4 ? '15px' : '13px'}; font-weight: 800; color: #0f172a;">
            <span>VALOR TOTAL:</span>
            <span style="font-size: ${isA4 ? '18px' : '15px'}; font-weight: 900; color: #0f172a;">R$ ${formatNumeroMoeda(pedido.valor_total || 0)}</span>
          </div>

          ${((pagamentoInfo.ehCaderneta || pagamentoInfo.ehFiado) && Number(pedido.saldo_devedor || 0) > 0) ? `
            <div style="text-align: right; margin-bottom: 2px; font-size: ${isA4 ? '13px' : '11px'}; font-weight: 600; color: #b45309;">
              ${pagamentoInfo.ehCaderneta ? 'Saldo Caderneta' : 'Saldo a Pagar (Fiado)'}: R$ ${Number(pedido.saldo_devedor).toFixed(2)}
            </div>
            ${obterInfoVencimentoFiado(pedido).temVencimento ? `
              <div style="text-align: right; margin-bottom: 6px; font-size: ${isA4 ? '12px' : '10px'}; font-weight: 700; color: #dc2626;">
                Data de Vencimento: ${obterInfoVencimentoFiado(pedido).formatada}
              </div>
            ` : ''}
          ` : ''}

          <!-- Dados do Pagamento (Após o Valor Total) -->
          <div style="
            margin-top: 10px;
            padding: 8px 10px;
            background-color: ${pagamentoInfo.ehCaderneta ? '#f8fafc' : pagamentoInfo.ehAguardandoPesagem ? '#fffbeb' : pagamentoInfo.foiPago ? '#f0fdf4' : '#fffbeb'};
            border: 1px solid ${pagamentoInfo.ehCaderneta ? '#e2e8f0' : pagamentoInfo.ehAguardandoPesagem ? '#fde68a' : pagamentoInfo.foiPago ? '#bbf7d0' : '#fef3c7'};
            border-radius: 6px;
            font-size: ${isA4 ? '12px' : '10px'};
          ">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; border-bottom: 1px dashed ${pagamentoInfo.ehCaderneta ? '#e2e8f0' : pagamentoInfo.ehAguardandoPesagem ? '#fde68a' : pagamentoInfo.foiPago ? '#86efac' : '#fde68a'}; padding-bottom: 4px;">
              <span style="font-weight: 700; color: ${pagamentoInfo.ehCaderneta ? '#0f172a' : pagamentoInfo.ehAguardandoPesagem ? '#92400e' : pagamentoInfo.foiPago ? '#166534' : '#92400e'}; text-transform: uppercase; letter-spacing: 0.5px;">
                Status Pagamento:
              </span>
              <span style="display: inline-flex; align-items: center; justify-content: center; line-height: 1.25; font-weight: 800; color: ${pagamentoInfo.ehCaderneta ? '#065f46' : pagamentoInfo.ehAguardandoPesagem ? '#b45309' : pagamentoInfo.foiPago ? '#15803d' : '#b45309'}; background: ${pagamentoInfo.ehCaderneta ? '#ecfdf5' : pagamentoInfo.ehAguardandoPesagem ? '#fef3c7' : pagamentoInfo.foiPago ? '#dcfce7' : '#fef3c7'}; border: 1px solid ${pagamentoInfo.ehCaderneta ? '#a7f3d0' : 'transparent'}; padding: 3px 8px; border-radius: 4px; font-size: ${isA4 ? '11px' : '9px'};">
                ${pagamentoInfo.ehCaderneta ? 'CADERNETA' : pagamentoInfo.ehAguardandoPesagem ? '⚖️ AGUARDANDO PESAGEM' : pagamentoInfo.foiPago ? '✓ PAGO' : infoEntregaPresencial ? (ehRetiradaOuLoja ? (infoEntregaPresencial.tipo === 'dinheiro' ? 'DINHEIRO NA LOJA' : infoEntregaPresencial.tipo === 'debito' ? 'DÉBITO NA LOJA' : 'CRÉDITO NA LOJA') : infoEntregaPresencial.badgeTexto.toUpperCase()) : '⏳ AGUARDANDO PAGAMENTO'}
              </span>
            </div>

            ${dataPagamentoCurta ? `
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 2px 0 4px 0; border-bottom: 1px dashed #bbf7d0; font-size: ${isA4 ? '11px' : '9.5px'}; color: #1e293b;">
                <span style="font-weight: 600; color: #334155;">Data do Pagamento:</span>
                <span style="font-weight: 700; color: #0f172a;">${dataPagamentoCurta}</span>
              </div>
            ` : ''}

            ${pagamentoInfo.ehAguardandoPesagem ? `
              <div style="margin-top: 4px; padding: 4px 6px; background-color: #fef3c7; border: 1px solid #fde68a; border-radius: 4px; font-weight: 700; color: #92400e; font-size: ${isA4 ? '11px' : '9px'}; text-align: center;">
                ⚠️ AVISO: Valor estimado sujeito a pequena variação após conferência e pesagem na balança.
              </div>
            ` : ''}

            ${pagamentoInfo.ehCaderneta && pagamentoInfo.mensagemCaderneta ? `
              <div style="margin-top: 4px; padding: 4px 6px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; font-weight: 500; color: #1e293b; font-size: ${isA4 ? '11px' : '9px'}; text-align: center;">
                ${pagamentoInfo.mensagemCaderneta}
              </div>
            ` : ''}

            ${pagamentoInfo.foiPago ? `
              <div style="margin-top: 4px;">
                ${pagamentoInfo.pagamentosDetalhados.map(pag => `
                  <div style="display: flex; justify-content: space-between; align-items: flex-start; margin: 3px 0; color: #1e293b;">
                    <div>
                      <div style="font-weight: 700; color: #0f172a;">${pag.forma}${pag.parcelas ? ` (${pag.parcelas}x)` : ''}:</div>
                      ${pag.origemGateway ? `<div style="font-size: ${isA4 ? '11px' : '9px'}; color: #64748b; font-weight: 500;">Origem: ${pag.origemGateway}</div>` : ''}
                    </div>
                    <div style="text-align: right;">
                      <span style="font-weight: 700; color: #0f172a;">R$ ${pag.valor.toFixed(2)}</span>
                    </div>
                  </div>
                `).join('')}

                <div style="display: flex; justify-content: space-between; margin-top: 6px; padding-top: 4px; border-top: 1px solid #bbf7d0; font-weight: 800; color: #166534;">
                  <span>Valor Pago:</span>
                  <span>R$ ${pagamentoInfo.totalPago.toFixed(2)}</span>
                </div>
              </div>
            ` : infoEntregaPresencial ? `
              <div style="margin-top: 4px; padding: 4px 6px; background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 4px; color: #92400e; font-size: ${isA4 ? '11px' : '9px'}; line-height: 1.35;">
                <strong>Forma de Cobrança:</strong> ${ehRetiradaOuLoja
                  ? `Pagamento presencial na loja via ${infoEntregaPresencial.tipo === 'dinheiro' ? 'Dinheiro' : infoEntregaPresencial.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Efetue o pagamento diretamente na recepção/caixa da loja.`
                  : `Pagamento presencial na entrega via ${infoEntregaPresencial.tipo === 'dinheiro' ? 'Dinheiro' : infoEntregaPresencial.tipo === 'debito' ? 'Cartão de Débito' : 'Cartão de Crédito'}. Aguarde a chegada do entregador para efetuar o pagamento.`}
                ${infoEntregaPresencial.tipo === 'dinheiro' && infoEntregaPresencial.temTroco && infoEntregaPresencial.troco ? `<br/><strong>Troco:</strong> Preparado para R$ ${infoEntregaPresencial.pagaCom?.toFixed(2)} (Troco: R$ ${infoEntregaPresencial.troco.toFixed(2)})` : ''}
                ${infoEntregaPresencial.tipo === 'credito' && infoEntregaPresencial.parcelas && infoEntregaPresencial.parcelas > 1 ? `<br/><strong>Parcelamento:</strong> ${infoEntregaPresencial.parcelas}x de R$ ${infoEntregaPresencial.valorParcela?.toFixed(2)}` : ''}
              </div>
            ` : !pagamentoInfo.ehAguardandoPesagem ? `
              <div style="color: #92400e; font-size: ${isA4 ? '11px' : '9px'}; margin-top: 2px;">
                Aguardando quitação pelo cliente ou confirmação de pagamento.
              </div>
            ` : ''}
          </div>
          ${dadosRecibo.agendamentosFormatados.length > 0 ? `
            <div style="margin-top: ${isA4 ? '14px' : '10px'}; padding: ${isA4 ? '12px 14px' : '8px 10px'}; border: 1.5px solid #a7f3d0; background-color: #ecfdf5; border-radius: 8px; page-break-inside: avoid;">
              <div style="font-size: ${isA4 ? '11px' : '9px'}; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; color: #065f46; margin-bottom: ${isA4 ? '8px' : '5px'};">
                ${dadosRecibo.agendamentosFormatados.length > 1 ? 'AGENDAMENTOS DO PEDIDO' : 'AGENDAMENTO DO SERVIÇO'}
              </div>
              ${dadosRecibo.agendamentosFormatados.map((ag) => `
                <div style="padding: ${isA4 ? '8px 10px' : '5px 7px'}; margin-top: 4px; border: 1px solid #d1fae5; background-color: #ffffff; border-radius: 6px; font-size: ${isA4 ? '11px' : '9.5px'}; line-height: 1.45; color: #1e293b;">
                  <div><strong>Serviço:</strong> ${ag.servicoNome}</div>
                  <div><strong>Profissional:</strong> ${ag.profissionalNome}</div>
                  <div><strong>Data e Horário:</strong> <strong style="color: #047857;">${ag.dataFormatada} ${ag.horarioFormatado}</strong></div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;

      // 1. Atualizar container local do DOM para window.print() direto
      let printContainer = document.getElementById('hubi-print-container');
      if (!printContainer) {
        printContainer = document.createElement('div');
        printContainer.id = 'hubi-print-container';
        document.body.appendChild(printContainer);
      }
      printContainer.innerHTML = receiptInnerHtml;

      // 2. Montar documento HTML completo para nova janela / popup
      const fullDocHtml = `
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title></title>
          <style>
            @page {
              size: ${isA4 ? 'A4 portrait' : `${pageWidth} auto`};
              margin: ${isA4 ? '12mm' : '2mm'};
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            body {
              margin: 0;
              padding: 0;
              background: #f1f5f9;
              color: #1e293b;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            }
            .action-bar {
              position: sticky;
              top: 0;
              left: 0;
              right: 0;
              background: #0f172a;
              color: #fff;
              padding: 12px 16px;
              display: flex;
              align-items: center;
              justify-content: space-between;
              box-shadow: 0 4px 12px rgba(0,0,0,0.15);
              z-index: 1000;
              font-family: sans-serif;
            }
            .btn {
              padding: 8px 16px;
              border-radius: 8px;
              font-weight: bold;
              font-size: 13px;
              border: none;
              cursor: pointer;
              display: inline-flex;
              align-items: center;
              gap: 6px;
            }
            .btn-primary {
              background: #10b981;
              color: #fff;
            }
            .btn-primary:hover {
              background: #059669;
            }
            .btn-secondary {
              background: #334155;
              color: #f8fafc;
            }
            .btn-secondary:hover {
              background: #475569;
            }
            .paper-wrapper {
              background: #fff;
              max-width: ${maxCssWidth};
              margin: 20px auto;
              box-shadow: 0 4px 20px rgba(0,0,0,0.08);
              border-radius: 8px;
              overflow: hidden;
            }
            @media print {
              @page {
                size: ${isA4 ? 'A4 portrait' : `${pageWidth} auto`};
                margin: ${isA4 ? '12mm' : '2mm'};
              }
              .action-bar {
                display: none !important;
              }
              body {
                background: #fff !important;
                margin: 0 !important;
                padding: 0 !important;
              }
              .paper-wrapper {
                box-shadow: none !important;
                margin: 0 !important;
                max-width: 100% !important;
                border-radius: 0 !important;
                padding: 0 !important;
              }
            }
          </style>
        </head>
        <body>
          <div class="action-bar">
            <span style="font-size: 13px; font-weight: 600;">Recibo Pedido #${pedido.numero_pedido}</span>
            <div style="display: flex; gap: 8px;">
              <button class="btn btn-primary" onclick="executarImpressao()">
                🖨️ Imprimir / Salvar PDF
              </button>
              <button class="btn btn-secondary" onclick="window.close()">
                ✕ Fechar
              </button>
            </div>
          </div>

          <div class="paper-wrapper">
            ${receiptInnerHtml}
          </div>

          <script>
            window.addEventListener('beforeprint', function() {
              document.title = '';
            });
            window.addEventListener('afterprint', function() {
              document.title = '';
            });
            function executarImpressao() {
              document.title = '';
              window.print();
            }
            // Disparar impressão automaticamente ao carregar com título limpo
            window.addEventListener('load', function() {
              document.title = '';
              setTimeout(function() {
                window.focus();
                executarImpressao();
              }, 300);
            });
          </script>
        </body>
        </html>
      `;

      // 3. Tentar abrir Popup dedicado (garante compatibilidade 100% mesmo dentro de iframes)
      let popupWin: Window | null = null;
      try {
        const popupWidth = isA4 ? 800 : 420;
        const popupHeight = 700;
        const left = Math.max(0, (window.screen.width - popupWidth) / 2);
        const top = Math.max(0, (window.screen.height - popupHeight) / 2);
        popupWin = window.open('', '_blank', `width=${popupWidth},height=${popupHeight},left=${left},top=${top},resizable=yes,scrollbars=yes`);
        
        if (popupWin && popupWin.document) {
          popupWin.document.open();
          popupWin.document.write(fullDocHtml);
          popupWin.document.close();
          console.log('✅ [HUBI PrintService] Janela popup de recibo aberta com sucesso.');
          return;
        }
      } catch (popErr) {
        console.warn('⚠️ [HUBI PrintService] Bloqueio ao abrir popup, disparando fallback no container da página:', popErr);
      }

      // 4. Fallback caso popup seja restrito: dispara window.print() na página atual limpando título
      console.log('🖨️ [HUBI PrintService] Disparando window.print() na janela principal...');
      const titleOriginal = document.title;
      document.title = '';
      window.print();
      setTimeout(() => {
        document.title = titleOriginal;
      }, 1000);
    } catch (err) {
      console.error('❌ [HUBI PrintService] Erro ao executar impressão:', err);
      alert(`Não foi possível abrir a impressão: ${err}`);
    }
  }

  /**
   * Conecta a uma impressora térmica Bluetooth via Web Bluetooth API e envia comandos ESC/POS
   */
  static async printBluetoothThermal(pedido: Pedido, loja: Loja, paperWidth: '58mm' | '80mm' = '58mm'): Promise<boolean> {
    try {
      if (!('bluetooth' in navigator)) {
        this.printReceipt(pedido, loja, paperWidth);
        return true;
      }

      const nav = navigator as unknown as {
        bluetooth: {
          requestDevice: (options: { acceptAllDevices?: boolean; optionalServices?: string[] }) => Promise<{
            gatt?: {
              connect: () => Promise<{
                getPrimaryServices: () => Promise<Array<{
                  getCharacteristics: () => Promise<Array<{
                    properties: { write: boolean; writeWithoutResponse: boolean };
                    writeValue: (data: Uint8Array) => Promise<void>;
                    writeValueWithoutResponse?: (data: Uint8Array) => Promise<void>;
                  }>>;
                }>>;
              }>;
            };
          }>;
        };
      };

      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          '000018f0-0000-1000-8000-00805f9b34fb',
          'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
          '49535343-fe7d-4ae5-8fa9-9fafd205e455'
        ]
      });

      if (!device.gatt) return false;
      const server = await device.gatt.connect();
      const services = await server.getPrimaryServices();
      
      let writeChar: { writeValue: (data: Uint8Array) => Promise<void>; writeValueWithoutResponse?: (data: Uint8Array) => Promise<void> } | null = null;
      for (const service of services) {
        const characteristics = await service.getCharacteristics();
        for (const char of characteristics) {
          if (char.properties.write || char.properties.writeWithoutResponse) {
            writeChar = char;
            break;
          }
        }
        if (writeChar) break;
      }

      if (!writeChar) {
        this.printReceipt(pedido, loja, paperWidth);
        return false;
      }

      const escPosCommands = this.generateEscPosBuffer(pedido, loja, paperWidth);
      
      const chunkSize = 100;
      for (let i = 0; i < escPosCommands.length; i += chunkSize) {
        const chunk = escPosCommands.slice(i, i + chunkSize);
        if (writeChar.writeValueWithoutResponse) {
          await writeChar.writeValueWithoutResponse(chunk);
        } else {
          await writeChar.writeValue(chunk);
        }
      }

      return true;
    } catch (err) {
      console.warn('Bluetooth indisponível ou cancelado, acionando impressão nativa do navegador:', err);
      this.printReceipt(pedido, loja, paperWidth);
      return false;
    }
  }

  /**
   * Gera o buffer de bytes ESC/POS com cabeçalho, itens, totais e corte de papel
   */
  private static generateEscPosBuffer(pedido: Pedido, loja: Loja, paperWidth: '58mm' | '80mm'): Uint8Array {
    const encoder = new TextEncoder();
    const cols = paperWidth === '58mm' ? 32 : 48;
    const divider = '-'.repeat(cols) + '\n';
    
    let text = '';
    text += '\x1B\x61\x01'; // Align Center
    text += '\x1B\x45\x01'; // Bold ON
    text += `${(loja.nome_fantasia || 'Rubi').toUpperCase()}\n`;
    text += '\x1B\x45\x00'; // Bold OFF
    if (loja.telefone || loja.whatsapp) text += `Tel/Whats: ${loja.whatsapp || loja.telefone}\n`;
    if (loja.endereco_cidade) text += `${loja.endereco_cidade} - ${loja.endereco_estado || ''}\n`;
    text += divider;
    text += `RECIBO #${pedido.numero_pedido}\n`;
    text += `Data do Pedido: ${formatarDataHoraCurtaRecibo(pedido.data_venda || pedido.criado_em)}\n`;
    if (pedido.status === 'cancelado') {
      text += '\x1B\x45\x01'; // Bold ON
      text += `*** PEDIDO CANCELADO ***\n`;
      text += `(VENDA ANULADA NO SISTEMA)\n`;
      text += '\x1B\x45\x00'; // Bold OFF
    }
    text += divider;

    const dadosRecibo = obterDadosReciboComAgendamentosVigentes(pedido, loja);
    const {
      ehRetirada,
      formaEntregaTexto,
      labelEndereco,
      enderecoExibicao
    } = obterInfoEntregaRecibo(pedido, loja);

    const vendedorInfo = formatarVendedorRecibo(pedido);
    text += `Vendedor: ${vendedorInfo.valor}\n`;
    if (pedido.cliente?.nome) {
      text += `Cliente: ${pedido.cliente.nome}\n`;
      const telCli = pedido.cliente?.whatsapp || pedido.cliente?.telefone || (pedido as any).cliente_telefone_avulso;
      if (telCli) text += `Contato: ${telCli}\n`;
    }
    if (dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido) {
      text += `LOCAL DO ATENDIMENTO: ${dadosRecibo.isAtendimentoDomicilio ? 'Em Domicilio' : 'Na Loja'}\n`;
      if (dadosRecibo.enderecoFormatado) {
        text += `Local do Atendimento: ${dadosRecibo.enderecoFormatado.slice(0, cols - 22)}\n`;
      }
      if (dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao) {
        text += `ENTREGA/RETIRADA PRODUTOS: ${dadosRecibo.entregaProdutosDescricao}\n`;
        if (dadosRecibo.entregaProdutosEndereco) {
          text += `Destino Produtos: ${dadosRecibo.entregaProdutosEndereco.slice(0, cols - 18)}\n`;
        }
      }
    } else {
      text += `Forma de Entrega: ${formaEntregaTexto.toUpperCase()}\n`;
      if (enderecoExibicao) {
        text += `${labelEndereco} ${enderecoExibicao.slice(0, cols - 10)}\n`;
      }
    }
    text += divider;

    text += '\x1B\x61\x00'; // Align Left
    text += 'ITEM               QTD   VALOR\n';
    text += divider;

    if (pedido.itens) {
      for (const item of pedido.itens) {
        const itemLine = `${item.nome_produto} ${item.rotulo_variacao ? `(${item.rotulo_variacao})` : ''}`.slice(0, cols - 16);
        const qtyAndVal = `${item.quantidade}x R$${Number(item.preco_venda_unitario).toFixed(2)}`;
        text += `${itemLine}\n  ${qtyAndVal} = R$${Number(item.subtotal).toFixed(2)}\n`;
      }
    }
    text += divider;

    const infoVisita = extrairInfoVisitaPedido(pedido, loja);

    if (dadosRecibo.isPedidoHibrido) {
      text += `Subtotal Produtos:     R$ ${Number(dadosRecibo.subtotalProdutos).toFixed(2)}\n`;
      text += `Subtotal Servicos:     R$ ${Number(dadosRecibo.subtotalServicos).toFixed(2)}\n`;
    } else if (dadosRecibo.isSomenteServico) {
      text += `Subtotal dos Servicos: R$ ${Number(dadosRecibo.subtotalItens).toFixed(2)}\n`;
    } else if (infoVisita.subtotalServicos > 0 && infoVisita.subtotalProdutos > 0) {
      text += `Subtotal Servicos:     R$ ${Number(infoVisita.subtotalServicos).toFixed(2)}\n`;
      text += `Subtotal Produtos:     R$ ${Number(infoVisita.subtotalProdutos).toFixed(2)}\n`;
    } else if (infoVisita.subtotalServicos > 0 && infoVisita.subtotalProdutos === 0) {
      text += `Subtotal dos Servicos: R$ ${Number(infoVisita.subtotalServicos).toFixed(2)}\n`;
    } else {
      text += `Subtotal:              R$ ${Number(pedido.subtotal).toFixed(2)}\n`;
    }

    if (Number(pedido.valor_desconto) > 0) text += `Desconto:            - R$ ${Number(pedido.valor_desconto).toFixed(2)}\n`;

    if (dadosRecibo.isPedidoHibrido) {
      if (dadosRecibo.taxaVisitaDomicilio > 0) {
        text += `Taxa de Visita (Domicilio): + R$ ${Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2)}\n`;
      } else if (dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta) {
        text += `Taxa de Visita (Domicilio): Isenta (Aprovado)\n`;
      }
      if (dadosRecibo.valorFreteProdutos > 0) {
        text += `Frete de Entrega:    + R$ ${Number(dadosRecibo.valorFreteProdutos).toFixed(2)}\n`;
      } else {
        text += `Frete de Entrega:    ${dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio ? 'R$ 0,00 - Incluso na visita' : 'R$ 0,00 - Gratis'}\n`;
      }
    } else if (dadosRecibo.isSomenteServico) {
      if (dadosRecibo.taxaVisitaDomicilio > 0) {
        text += `Taxa de Visita (Domicilio): + R$ ${Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2)}\n`;
      } else if (dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta) {
        text += `Taxa de Visita (Domicilio): Isenta (Aprovado)\n`;
      }
    } else if (infoVisita.temServicoExterno) {
      const valorTaxa = infoVisita.taxaVisitaCobrada > 0 ? infoVisita.taxaVisitaCobrada : Number(pedido.valor_frete || 0);
      if (infoVisita.taxaVisitaIsenta && valorTaxa === 0) {
        text += `Taxa Visita Domicilio: Isenta (Aprovado)\n`;
      } else if (valorTaxa > 0) {
        text += `Taxa Visita Domicilio:+ R$ ${Number(valorTaxa).toFixed(2)}\n`;
      }
    } else if (Number(pedido.valor_frete) > 0) {
      text += `Taxa de Entrega:     + R$ ${Number(pedido.valor_frete).toFixed(2)}\n`;
    } else if (!ehRetirada && formaEntregaTexto && !formaEntregaTexto.toLowerCase().includes('definir')) {
      text += `Taxa de Entrega:     Grátis (R$ 0,00)\n`;
    }
    text += '\x1B\x45\x01'; // Bold ON
    text += `TOTAL:                 R$ ${Number(pedido.valor_total).toFixed(2)}\n`;
    text += '\x1B\x45\x00'; // Bold OFF

    const pagamentoInfo = obterDadosPagamentoRecibo(pedido);

    if (pagamentoInfo.ehCaderneta) {
      if (Number(pedido.saldo_devedor) > 0) {
        text += `SALDO CADERNETA: R$ ${Number(pedido.saldo_devedor).toFixed(2)}\n`;
      }
      text += divider;
      text += '\x1B\x45\x01'; // Bold ON
      text += 'STATUS PAGAMENTO: [CADERNETA]\n';
      text += '\x1B\x45\x00'; // Bold OFF
      if (pagamentoInfo.mensagemCaderneta) {
        text += `${pagamentoInfo.mensagemCaderneta}\n`;
      }
    } else if (pagamentoInfo.ehFiado && Number(pedido.saldo_devedor) > 0) {
      text += `SALDO A PAGAR (FIADO): R$ ${Number(pedido.saldo_devedor).toFixed(2)}\n`;
      text += divider;
      if (pagamentoInfo.foiPago) {
        text += '\x1B\x45\x01'; // Bold ON
        text += 'PAGAMENTO: [PAGO]\n';
        text += '\x1B\x45\x00'; // Bold OFF
        if (pagamentoInfo.dataPagamento) {
          text += `Data do Pagamento: ${formatarDataHoraCurtaRecibo(pagamentoInfo.dataPagamento)}\n`;
        }
        for (const pag of pagamentoInfo.pagamentosDetalhados) {
          const gw = pag.origemGateway ? ` (${pag.origemGateway})` : '';
          const parc = pag.parcelas ? ` [${pag.parcelas}x]` : '';
          text += `> ${pag.forma}${parc}${gw}: R$ ${pag.valor.toFixed(2)}\n`;
        }
        text += `Total Pago: R$ ${pagamentoInfo.totalPago.toFixed(2)}\n`;
      } else {
        const infoEntregaPresencial = extrairInfoPagamentoEntrega(pedido);
        if (infoEntregaPresencial) {
          const ehRetiradaOuLojaTerm = Boolean(ehRetirada || (dadosRecibo.isSomenteServico && !dadosRecibo.isAtendimentoDomicilio));
          const meioTerm = infoEntregaPresencial.tipo === 'dinheiro' ? 'Dinheiro' : infoEntregaPresencial.tipo === 'debito' ? 'Debito' : 'Credito';
          const badgeTerm = ehRetiradaOuLojaTerm ? `${meioTerm.toUpperCase()} NA LOJA` : infoEntregaPresencial.badgeTexto.toUpperCase();
          text += '\x1B\x45\x01'; // Bold ON
          text += `STATUS: [${badgeTerm}]\n`;
          text += '\x1B\x45\x00'; // Bold OFF
          text += `Forma de Cobranca: Pagamento ${ehRetiradaOuLojaTerm ? 'na loja' : 'na entrega'} (${meioTerm})\n`;
          if (infoEntregaPresencial.temTroco && infoEntregaPresencial.troco) {
            text += `Troco para R$ ${infoEntregaPresencial.pagaCom?.toFixed(2)} (Troco: R$ ${infoEntregaPresencial.troco.toFixed(2)})\n`;
          }
        } else {
          text += 'PAGAMENTO: [AGUARDANDO PAGAMENTO]\n';
        }
      }
    } else {
      text += divider;
      if (pagamentoInfo.ehAguardandoPesagem) {
        text += '\x1B\x45\x01'; // Bold ON
        text += 'STATUS: [AGUARDANDO PESAGEM]\n';
        text += '\x1B\x45\x00'; // Bold OFF
        text += '(Valor estimado sujeito a afericao)\n';
      } else if (pagamentoInfo.foiPago) {
        text += '\x1B\x45\x01'; // Bold ON
        text += 'PAGAMENTO: [PAGO]\n';
        text += '\x1B\x45\x00'; // Bold OFF
        if (pagamentoInfo.dataPagamento) {
          text += `Data do Pagamento: ${formatarDataHoraCurtaRecibo(pagamentoInfo.dataPagamento)}\n`;
        }
        for (const pag of pagamentoInfo.pagamentosDetalhados) {
          const gw = pag.origemGateway ? ` (${pag.origemGateway})` : '';
          const parc = pag.parcelas ? ` [${pag.parcelas}x]` : '';
          text += `> ${pag.forma}${parc}${gw}: R$ ${pag.valor.toFixed(2)}\n`;
        }
        text += `Total Pago: R$ ${pagamentoInfo.totalPago.toFixed(2)}\n`;
      } else {
        const infoEntregaPresencial = extrairInfoPagamentoEntrega(pedido);
        if (infoEntregaPresencial) {
          const ehRetiradaOuLojaTerm = Boolean(ehRetirada || (dadosRecibo.isSomenteServico && !dadosRecibo.isAtendimentoDomicilio));
          const meioTerm = infoEntregaPresencial.tipo === 'dinheiro' ? 'Dinheiro' : infoEntregaPresencial.tipo === 'debito' ? 'Debito' : 'Credito';
          const badgeTerm = ehRetiradaOuLojaTerm ? `${meioTerm.toUpperCase()} NA LOJA` : infoEntregaPresencial.badgeTexto.toUpperCase();
          text += '\x1B\x45\x01'; // Bold ON
          text += `STATUS: [${badgeTerm}]\n`;
          text += '\x1B\x45\x00'; // Bold OFF
          text += `Forma de Cobranca: Pagamento ${ehRetiradaOuLojaTerm ? 'na loja' : 'na entrega'} (${meioTerm})\n`;
          if (infoEntregaPresencial.temTroco && infoEntregaPresencial.troco) {
            text += `Troco para R$ ${infoEntregaPresencial.pagaCom?.toFixed(2)} (Troco: R$ ${infoEntregaPresencial.troco.toFixed(2)})\n`;
          }
        } else {
          text += 'PAGAMENTO: [AGUARDANDO PAGAMENTO]\n';
        }
      }
    }

    if (dadosRecibo.agendamentosFormatados.length > 0) {
      text += divider;
      text += '\x1B\x45\x01'; // Bold ON
      text += `${dadosRecibo.agendamentosFormatados.length > 1 ? 'AGENDAMENTOS DO PEDIDO' : 'AGENDAMENTO DO SERVICO'}\n`;
      text += '\x1B\x45\x00'; // Bold OFF
      for (const ag of dadosRecibo.agendamentosFormatados) {
        text += `Servico: ${ag.servicoNome}\n`;
        text += `Profissional: ${ag.profissionalNome}\n`;
        text += `Data/Hora: ${ag.dataFormatada} ${ag.horarioFormatado}\n`;
      }
    }

    text += divider;
    text += '\x1B\x61\x01'; // Center
    text += `${formatarDataRecibo(pedido.data_venda || pedido.criado_em)}\n\n\n`;
    text += '\x1D\x56\x41\x10'; // Cut paper command

    return encoder.encode(text);
  }

  /**
   * Formata o corpo do e-mail com base no modelo de recibo
   */
  static generateEmailBody(pedido: Pedido, loja?: Loja | null): string {
    const nomeLoja = loja?.nome_fantasia || 'Rubi';
    const itens = (pedido.itens || (pedido as any).itens_pedido || []) as ItemPedido[];
    const totalQtd = itens.reduce((acc, i) => acc + Number(i.quantidade || 1), 0);
    const dataFormatada = formatarDataRecibo(pedido.data_venda || pedido.criado_em);
    const clienteNome = pedido.cliente?.nome || (pedido as any).nome_cliente || 'Cliente';
    const vendedorInfo = formatarVendedorRecibo(pedido);
    const pagamentoInfo = obterDadosPagamentoRecibo(pedido);

    const linhasItens = itens.map(i =>
      `${Number(i.quantidade || 1)}x ${i.nome_produto}${i.rotulo_variacao ? ` / ${i.rotulo_variacao}` : ''}  -  R$ ${Number(i.subtotal || 0).toFixed(2)}`
    ).join('\n');

    let pagStr = '';
    if (pagamentoInfo.ehAguardandoPesagem) {
      pagStr = `\nSTATUS DO PAGAMENTO: AGUARDANDO PESAGEM / SEPARAÇÃO\n` +
        `⚠️ Aviso: O pedido contém itens por quilo e seu valor é estimado, sujeito a pequena variação após pesagem.\n`;
    } else if (pagamentoInfo.ehCaderneta) {
      pagStr = `\nSTATUS DO PAGAMENTO: CADERNETA\n` +
        (pagamentoInfo.mensagemCaderneta ? `${pagamentoInfo.mensagemCaderneta}\n` : '');
    } else if (pagamentoInfo.foiPago) {
      pagStr = `\nSTATUS DO PAGAMENTO: PAGO\n` +
        (pagamentoInfo.dataPagamento ? `Data do Pagamento: ${formatarDataHoraCurtaRecibo(pagamentoInfo.dataPagamento)}\n` : '') +
        pagamentoInfo.pagamentosDetalhados.map(p =>
          `Forma: ${p.forma}${p.parcelas ? ` (${p.parcelas}x)` : ''}${p.origemGateway ? ` (Origem: ${p.origemGateway})` : ''} - Valor Pago: R$ ${p.valor.toFixed(2)}`
        ).join('\n') +
        `\nValor Total Pago: R$ ${pagamentoInfo.totalPago.toFixed(2)}\n`;
    } else {
      pagStr = `\nSTATUS DO PAGAMENTO: AGUARDANDO PAGAMENTO\n`;
    }

    const dadosRecibo = obterDadosReciboComAgendamentosVigentes(pedido, loja);
    const infoVisita = extrairInfoVisitaPedido(pedido, loja);

    return `RECIBO #${pedido.numero_pedido}\n` +
      `Data do Pedido: ${formatarDataHoraCurtaRecibo(pedido.data_venda || pedido.criado_em) || dataFormatada}\n\n` +
      `${nomeLoja.toUpperCase()}\n` +
      (loja?.whatsapp ? `WhatsApp: ${formatarTelefoneComDdiLimpo(loja.whatsapp)}\n` : '') +
      (loja?.endereco_cidade ? `Local: ${loja.endereco_cidade}\n` : '') +
      `\nVendedor: ${vendedorInfo.valor}\n` +
      `Cliente: ${clienteNome}\n` +
      (pedido.cliente?.whatsapp ? `Contato: ${formatarTelefoneComDdiLimpo(pedido.cliente.whatsapp)}\n` : '') +
      (dadosRecibo.isSomenteServico || dadosRecibo.isPedidoHibrido
        ? `\n${dadosRecibo.rotuloLocalCabecalho}: ${dadosRecibo.badgeLocalValor}\n${dadosRecibo.rotuloEndereco}: ${dadosRecibo.enderecoFormatado}\n` +
          (dadosRecibo.isPedidoHibrido && dadosRecibo.entregaProdutosDescricao
            ? `ENTREGA / RETIRADA DOS PRODUTOS: ${dadosRecibo.entregaProdutosDescricao}\n` +
              (dadosRecibo.entregaProdutosEndereco ? `Destino: ${dadosRecibo.entregaProdutosEndereco}\n` : '')
            : '')
        : infoVisita.temServicoExterno
        ? `\nLOCAL DO ATENDIMENTO: Em Domicílio\nLocal do Atendimento: ${infoVisita.enderecoVisita || pedido.endereco_entrega || 'A combinar'}\n`
        : '') +
      `\n${itens.length} itens (Qtd.: ${totalQtd})\n` +
      `--------------------------------------------------\n` +
      linhasItens + `\n` +
      `--------------------------------------------------\n` +
      (dadosRecibo.isPedidoHibrido
        ? `Subtotal dos Produtos: R$ ${Number(dadosRecibo.subtotalProdutos).toFixed(2)}\nSubtotal dos Serviços: R$ ${Number(dadosRecibo.subtotalServicos).toFixed(2)}\n`
        : dadosRecibo.isSomenteServico
        ? `${dadosRecibo.rotuloSubtotal}: R$ ${Number(dadosRecibo.subtotalItens).toFixed(2)}\n`
        : infoVisita.subtotalServicos > 0 && infoVisita.subtotalProdutos > 0
        ? `Subtotal dos Serviços: R$ ${Number(infoVisita.subtotalServicos).toFixed(2)}\nSubtotal dos Produtos: R$ ${Number(infoVisita.subtotalProdutos).toFixed(2)}\n`
        : infoVisita.subtotalServicos > 0
        ? `Subtotal dos Serviços: R$ ${Number(infoVisita.subtotalServicos).toFixed(2)}\n`
        : `Subtotal dos Produtos: R$ ${Number(pedido.subtotal || 0).toFixed(2)}\n`) +
      (Number(pedido.valor_desconto) > 0 ? `Desconto: - R$ ${Number(pedido.valor_desconto).toFixed(2)}\n` : '') +
      (dadosRecibo.isPedidoHibrido
        ? (dadosRecibo.taxaVisitaDomicilio > 0
            ? `Taxa de Visita (Domicílio): + R$ ${Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2)}\n`
            : dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta
            ? `Taxa de Visita (Domicílio): Isenta (serviço aprovado)\n`
            : '') +
          (dadosRecibo.valorFreteProdutos > 0
            ? `Frete de Entrega: + R$ ${Number(dadosRecibo.valorFreteProdutos).toFixed(2)}\n`
            : `Frete de Entrega: ${dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio ? 'R$ 0,00 — Incluso na visita' : 'R$ 0,00 — Grátis'}\n`)
        : dadosRecibo.isSomenteServico
        ? (dadosRecibo.taxaVisitaDomicilio > 0
            ? `${dadosRecibo.rotuloTaxaAdicional || 'Taxa de Visita (Domicílio)'}: + R$ ${Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2)}\n`
            : dadosRecibo.isAtendimentoDomicilio && infoVisita.taxaVisitaIsenta
            ? `Taxa de Visita (Domicílio): Isenta (serviço aprovado)\n`
            : '')
        : infoVisita.temServicoExterno
        ? (infoVisita.taxaVisitaIsenta && infoVisita.taxaVisitaCobrada === 0
            ? `Taxa de Visita (Domicílio): Isenta (serviço aprovado)\n`
            : (infoVisita.taxaVisitaCobrada > 0 || Number(pedido.valor_frete || 0) > 0)
            ? `Taxa de Visita (Domicílio): + R$ ${Number(infoVisita.taxaVisitaCobrada || pedido.valor_frete || 0).toFixed(2)}\n`
            : '')
        : (Number(pedido.valor_frete) > 0 ? `Taxa Entrega: + R$ ${Number(pedido.valor_frete).toFixed(2)}\n` : '')) +
      `Total: R$ ${Number(pedido.valor_total).toFixed(2)}\n` +
      (pagamentoInfo.ehCaderneta && Number(pedido.saldo_devedor) > 0 ? `Saldo Caderneta: R$ ${Number(pedido.saldo_devedor).toFixed(2)}\n${obterInfoVencimentoFiado(pedido).temVencimento ? `Data de Vencimento: ${obterInfoVencimentoFiado(pedido).formatada}\n` : ''}` : (pagamentoInfo.ehFiado && Number(pedido.saldo_devedor) > 0 ? `Saldo a Pagar (Fiado): R$ ${Number(pedido.saldo_devedor).toFixed(2)}\n${obterInfoVencimentoFiado(pedido).temVencimento ? `Data de Vencimento: ${obterInfoVencimentoFiado(pedido).formatada}\n` : ''}` : '')) +
      pagStr +
      (dadosRecibo.agendamentosFormatados.length > 0
        ? `--------------------------------------------------\n` +
          `${dadosRecibo.agendamentosFormatados.length > 1 ? 'AGENDAMENTOS DO PEDIDO' : 'AGENDAMENTO DO SERVIÇO'}\n` +
          dadosRecibo.agendamentosFormatados
            .map(
              (ag) =>
                `Serviço: ${ag.servicoNome}\nProfissional: ${ag.profissionalNome}\nData e Horário: ${ag.dataFormatada} ${ag.horarioFormatado}`
            )
            .join('\n\n') +
          `\n`
        : '') +
      `--------------------------------------------------\n` +
      `${dataFormatada}\n\n` +
      `Obrigado pela preferência!`;
  }

  /**
   * Abre o cliente de e-mail do usuário para enviar o recibo
   */
  static openEmail(pedido: Pedido, loja?: Loja | null): void {
    const emailDestino = pedido.cliente?.email || '';
    const assunto = `Recibo Pedido #${pedido.numero_pedido} - ${loja?.nome_fantasia || 'Rubi'}`;
    const corpo = this.generateEmailBody(pedido, loja);
    const mailtoUrl = `mailto:${emailDestino}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
    window.open(mailtoUrl, '_blank');
  }

  /**
   * Formata uma mensagem completa para envio direto ao WhatsApp do cliente
   */
  static generateWhatsAppMessage(pedido: Pedido, loja: Loja): string {
    const baseUrl = getPublicAppUrl();
    const idRecibo = pedido.id || pedido.numero_pedido;
    const urlReciboOficial = idRecibo ? `${baseUrl}/recibo/${idRecibo}` : '';
    const nomeLoja = loja.nome_fantasia || 'Rubi';
    const avisoPesagem = pedido.status_pagamento === 'aguardando_pesagem'
      ? (() => {
          const rotulosMsg = obterRotulosGrandeza(extrairUnidadesAferiveisDeItens(pedido.itens || pedido.itens_pedido || []));
          return rotulosMsg.tipo === 'peso'
            ? '\n⚖️ Seu pedido contém itens por peso e está em pesagem/separação. Avisaremos assim que os valores exatos forem confirmados!\n'
            : `\n${rotulosMsg.emojiWhatsapp} Seu pedido contém itens sujeitos a aferição (${rotulosMsg.substantivoPluralWhatsapp}) e está em separação/conferência. Avisaremos assim que os valores exatos forem confirmados!\n`;
        })()
      : '';

    const dadosRecibo = obterDadosReciboComAgendamentosVigentes(pedido, loja);
    const pagamentoInfo = obterDadosPagamentoRecibo(pedido);
    const dataPedidoFormatada = formatarDataHoraCurtaRecibo(pedido.data_venda || pedido.criado_em);
    const dataPagamentoFormatada = pagamentoInfo.foiPago && pagamentoInfo.dataPagamento
      ? formatarDataHoraCurtaRecibo(pagamentoInfo.dataPagamento)
      : '';
    const blocoDatasWhatsApp =
      (dataPedidoFormatada ? `\n📅 Data do Pedido: ${dataPedidoFormatada}` : '') +
      (dataPagamentoFormatada ? `\n✅ Data do Pagamento: ${dataPagamentoFormatada}` : '');
    const blocoServicoWhatsApp = dadosRecibo.isPedidoHibrido
      ? `\n📍 ${dadosRecibo.rotuloLocalCabecalho}: ${dadosRecibo.badgeLocalValor}` +
        `\n${dadosRecibo.rotuloEndereco}: ${dadosRecibo.enderecoFormatado}` +
        (dadosRecibo.entregaProdutosDescricao
          ? `\n📦 ENTREGA / RETIRADA DOS PRODUTOS: ${dadosRecibo.entregaProdutosDescricao}` +
            (dadosRecibo.entregaProdutosEndereco ? `\nDestino: ${dadosRecibo.entregaProdutosEndereco}` : '')
          : '') +
        `\nSubtotal dos Produtos: R$ ${Number(dadosRecibo.subtotalProdutos).toFixed(2).replace('.', ',')}` +
        `\nSubtotal dos Serviços: R$ ${Number(dadosRecibo.subtotalServicos).toFixed(2).replace('.', ',')}` +
        (dadosRecibo.taxaVisitaDomicilio > 0
          ? `\nTaxa de Visita (Domicílio): + R$ ${Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2).replace('.', ',')}`
          : '') +
        `\nFrete de Entrega: ${
          dadosRecibo.valorFreteProdutos > 0
            ? `+ R$ ${Number(dadosRecibo.valorFreteProdutos).toFixed(2).replace('.', ',')}`
            : dadosRecibo.levarProdutoNoAtendimento && dadosRecibo.isAtendimentoDomicilio
            ? 'R$ 0,00 — Incluso na visita'
            : 'R$ 0,00 — Grátis'
        }` +
        `\nVALOR TOTAL: R$ ${Number(pedido.valor_total || 0).toFixed(2).replace('.', ',')}\n`
      : dadosRecibo.isSomenteServico
      ? `\n📍 ${dadosRecibo.rotuloLocalCabecalho}: ${dadosRecibo.badgeLocalValor}` +
        `\n${dadosRecibo.rotuloEndereco}: ${dadosRecibo.enderecoFormatado}` +
        `\n${dadosRecibo.rotuloSubtotal}: R$ ${Number(dadosRecibo.subtotalItens).toFixed(2).replace('.', ',')}` +
        (dadosRecibo.taxaVisitaDomicilio > 0
          ? `\n${dadosRecibo.rotuloTaxaAdicional || 'Taxa de Visita (Domicílio)'}: + R$ ${Number(dadosRecibo.taxaVisitaDomicilio).toFixed(2).replace('.', ',')}`
          : '') +
        `\nVALOR TOTAL: R$ ${Number(pedido.valor_total || 0).toFixed(2).replace('.', ',')}\n`
      : '';

    const blocoAgendamentoWhatsApp =
      dadosRecibo.agendamentosFormatados.length > 0
        ? `\n📅 *${dadosRecibo.agendamentosFormatados.length > 1 ? 'AGENDAMENTOS DO PEDIDO' : 'AGENDAMENTO DO SERVIÇO'}*` +
          dadosRecibo.agendamentosFormatados
            .map(
              (ag) =>
                `\n• Serviço: *${ag.servicoNome}*` +
                `\n• Profissional: *${ag.profissionalNome}*` +
                `\n• Data e Horário: *${ag.dataFormatada} ${ag.horarioFormatado}*`
            )
            .join('\n') +
          `\n`
        : '';

    return `🧾 RECIBO #${pedido.numero_pedido} - ${nomeLoja}${blocoDatasWhatsApp}${avisoPesagem}${blocoServicoWhatsApp}${blocoAgendamentoWhatsApp}

Acesse seu Recibo Oficial:
${urlReciboOficial}

Agradecemos a sua preferência! ✨`;
  }

  /**
  /**
   * Dispara a impressão do Relatório Oficial de Fechamento de Caixa com layout executivo de alta fidelidade
   */
  static printFechamentoCaixa(dados: any, loja?: Loja | null, format: '58mm' | '80mm' | 'a4' = '80mm'): void {
    if (!dados) return;

    try {
      const sessao = dados.sessao || dados;
      const isA4 = format === 'a4';
      const is58 = format === '58mm';
      const pageWidth = isA4 ? '210mm' : is58 ? '58mm' : '80mm';
      const maxCssWidth = isA4 ? '680px' : is58 ? '320px' : '400px';

      const nomeLoja = loja?.nome_fantasia || 'Rubi Gestão & PDV';
      const razaoSocial = loja?.razao_social && loja.razao_social !== nomeLoja ? loja.razao_social : '';
      const docLoja = loja?.numero_documento || (loja as any)?.cnpj || (loja as any)?.cpf;
      const telLoja = loja?.whatsapp || loja?.telefone;
      const enderecoLoja = [
        loja?.endereco_logradouro,
        loja?.endereco_numero,
        loja?.endereco_bairro,
        loja?.endereco_cidade,
        loja?.endereco_estado
      ].filter(Boolean).join(', ');

      const formatMoeda = (n: number) =>
        Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      // Dados de turno e operadores
      const terminalId = sessao.terminal_id || dados.terminal_id || dados.caixaNumero || 'PDV-01';
      const sessaoId = sessao.id ? String(sessao.id).slice(0, 8) : (dados.sessaoId || '00000000');
      const statusSessao = String(sessao.status || dados.status || 'FECHADO').toUpperCase();
      const dtAberturaRaw = sessao.aberto_em || dados.aberto_em || dados.dataAbertura;
      const dtFechamentoRaw = sessao.fechado_em || dados.fechado_em || dados.dataFechamento;
      const dtAbertura = dtAberturaRaw ? formatarDataHoraLocal(dtAberturaRaw) : '-';
      const dtFechamento = dtFechamentoRaw ? formatarDataHoraLocal(dtFechamentoRaw) : formatarDataHoraLocal(new Date());
      const duracaoTexto = dados.duracaoTexto || dados.duracaoFormatada || dados.turno || 'Turno Normal';
      const operadorAbertura = sessao.aberto_por?.nome_completo || sessao.usuario_abertura?.nome_completo || dados.operadorAbertura || 'Operador PDV';
      const operadorFechamento = sessao.fechado_por?.nome_completo || sessao.usuario_fechamento?.nome_completo || dados.operadorNome || operadorAbertura;

      // Balanço de gaveta (Dinheiro)
      const fundoInicial = Number(dados.fundoInicial ?? sessao.fundo_inicial ?? sessao.fundo_troco_inicial ?? dados.fundo_inicial ?? 0);
      const vendasDinheiro = Number(dados.totalVendasDinheiro ?? sessao.total_vendas_dinheiro ?? dados.vendasDinheiro ?? 0);
      const suprimentos = Number(dados.totalSuprimentos ?? sessao.total_suprimentos ?? dados.suprimentos ?? 0);
      const sangrias = Number(dados.totalSangrias ?? sessao.total_sangrias ?? dados.sangrias ?? 0);
      const despesasCaixa = Number(dados.totalDespesas ?? sessao.total_despesas ?? dados.despesasCaixa ?? 0);

      const saldoEsperado = Number(dados.saldoEsperadoDinheiro ?? sessao.saldo_esperado_dinheiro ?? sessao.saldo_dinheiro_calculado ?? dados.saldoEsperadoGaveta ?? 0);
      const valorDeclarado = Number(sessao.saldo_declarado_dinheiro ?? sessao.saldo_dinheiro_declarado ?? dados.saldo_declarado_dinheiro ?? dados.valorContado ?? 0);
      const dif = Number(sessao.diferenca_dinheiro ?? (valorDeclarado - saldoEsperado));

      const isExato = Math.abs(dif) < 0.01;
      const isSobra = dif >= 0.01;
      const isFalta = dif <= -0.01;

      // Apuração por forma de pagamento
      const vendasPix = Number(dados.totalVendasPix ?? sessao.total_vendas_pix ?? dados.vendasPix ?? 0);
      const vendasCredito = Number(dados.totalVendasCredito ?? sessao.total_vendas_credito ?? dados.vendasCredito ?? 0);
      const vendasDebito = Number(dados.totalVendasDebito ?? sessao.total_vendas_debito ?? dados.vendasDebito ?? 0);
      const vendasOutros = Number(dados.totalVendasOutros ?? sessao.total_vendas_outros ?? dados.vendasOutros ?? 0);
      const totalFaturado = Number(dados.faturamentoTotalVendas ?? dados.totalVendasGeral ?? sessao.faturamento_total ?? dados.totalBruto ?? (vendasDinheiro + vendasPix + vendasCredito + vendasDebito + vendasOutros));

      const qtdDinheiro = dados.qtdVendasPorMetodo?.dinheiro ?? dados.qtdDinheiro ?? 0;
      const qtdPix = dados.qtdVendasPorMetodo?.pix ?? dados.qtdPix ?? 0;
      const qtdCredito = dados.qtdVendasPorMetodo?.cartao_credito ?? dados.qtdCredito ?? 0;
      const qtdDebito = dados.qtdVendasPorMetodo?.cartao_debito ?? dados.qtdDebito ?? 0;
      const qtdOutros = dados.qtdVendasPorMetodo?.outros ?? dados.qtdOutros ?? 0;
      const totalQtdVendas = qtdDinheiro + qtdPix + qtdCredito + qtdDebito + qtdOutros || dados.totalQtdVendas || 0;

      // Movimentações operacionais registradas no turno
      const movimentacoes: any[] = Array.isArray(sessao.movimentacoes) ? sessao.movimentacoes : [];
      const observacoes = sessao.observacoes_fechamento || dados.observacoes || '';

      const logoHtml = loja?.url_logo ? `
        <div style="text-align: center; margin-bottom: 12px;">
          <img src="${loja.url_logo}" alt="${nomeLoja}" style="max-height: ${isA4 ? '56px' : '42px'}; max-width: 180px; object-fit: contain;" />
        </div>
      ` : '';

      const htmlContent = `
        <div class="comprovante-caixa" style="
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
          font-size: ${isA4 ? '12.5px' : '11px'};
          line-height: 1.45;
          padding: ${isA4 ? '32px 28px' : '14px 10px'};
          max-width: ${maxCssWidth};
          margin: 0 auto;
          box-sizing: border-box;
        ">
          <!-- CABEÇALHO DA LOJA -->
          ${logoHtml}
          <div style="text-align: center; margin-bottom: 10px;">
            <h1 style="margin: 0; font-size: ${isA4 ? '19px' : '15px'}; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a;">
              ${nomeLoja}
            </h1>
            ${razaoSocial ? `<div style="font-size: ${isA4 ? '11px' : '9.5px'}; color: #64748b; margin-top: 1px;">${razaoSocial}</div>` : ''}
            ${docLoja ? `<div style="font-size: ${isA4 ? '11px' : '9.5px'}; color: #475569; margin-top: 1px;"><strong>CNPJ/CPF:</strong> ${docLoja}</div>` : ''}
            ${telLoja ? `<div style="font-size: ${isA4 ? '11px' : '9.5px'}; color: #475569; margin-top: 1px;"><strong>Contato:</strong> ${telLoja}</div>` : ''}
            ${enderecoLoja ? `<div style="font-size: ${isA4 ? '10.5px' : '9px'}; color: #64748b; margin-top: 2px;">${enderecoLoja}</div>` : ''}
          </div>

          <!-- FAIXA DE IDENTIFICAÇÃO DO COMPROVANTE -->
          <div style="
            background: #0f172a;
            color: #ffffff;
            border-radius: 6px;
            padding: 7px 10px;
            text-align: center;
            margin-bottom: 12px;
          ">
            <div style="font-size: ${isA4 ? '13px' : '11.5px'}; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
              COMPROVANTE DE FECHAMENTO DE CAIXA
            </div>
            <div style="font-size: ${isA4 ? '10px' : '8.5px'}; opacity: 0.85; text-transform: uppercase; letter-spacing: 0.3px; margin-top: 1px;">
              Prestação de Contas & Conferência de Turno
            </div>
          </div>

          <!-- METADADOS DO TURNO -->
          <div style="
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 8px 10px;
            margin-bottom: 12px;
            font-size: ${isA4 ? '11.5px' : '10px'};
          ">
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 2px 0; color: #64748b; width: 50%;">
                  Terminal: <strong style="color: #0f172a;">${terminalId}</strong>
                </td>
                <td style="padding: 2px 0; text-align: right;">
                  <span style="
                    background: #0f172a;
                    color: #ffffff;
                    padding: 1px 6px;
                    border-radius: 4px;
                    font-weight: 800;
                    font-size: ${isA4 ? '10px' : '8.5px'};
                    letter-spacing: 0.5px;
                  ">
                    ${statusSessao}
                  </span>
                </td>
              </tr>
              <tr>
                <td style="padding: 2px 0; color: #64748b;" colspan="2">
                  Sessão ID: <code style="font-family: monospace; font-size: 10px; color: #0f172a; font-weight: 700;">#${sessaoId}</code>
                </td>
              </tr>
              <tr>
                <td style="padding: 2px 0; color: #64748b;" colspan="2">
                  Operador: <strong style="color: #0f172a;">${operadorFechamento}</strong>
                </td>
              </tr>
              <tr>
                <td style="padding: 2px 0; color: #64748b;" colspan="2">
                  Abertura: <strong style="color: #0f172a;">${dtAbertura}</strong>
                </td>
              </tr>
              <tr>
                <td style="padding: 2px 0; color: #64748b;" colspan="2">
                  Fechamento: <strong style="color: #0f172a;">${dtFechamento}</strong>
                </td>
              </tr>
              <tr>
                <td style="padding: 2px 0; color: #64748b;" colspan="2">
                  Duração do Turno: <strong style="color: #0f172a;">${duracaoTexto}</strong>
                </td>
              </tr>
            </table>
          </div>

          <!-- SEÇÃO 1: BALANÇO DA GAVETA (DINHEIRO FÍSICO) -->
          <div style="margin-bottom: 12px;">
            <div style="
              display: flex;
              align-items: center;
              justify-content: space-between;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 3px;
              margin-bottom: 6px;
            ">
              <span style="font-weight: 800; font-size: ${isA4 ? '12px' : '10.5px'}; text-transform: uppercase; color: #0f172a; letter-spacing: 0.3px;">
                1. BALANÇO DA GAVETA (DINHEIRO)
              </span>
              <span style="font-size: 9.5px; color: #64748b; font-weight: 600;">Espécie</span>
            </div>

            <table style="width: 100%; border-collapse: collapse; font-size: ${isA4 ? '11.5px' : '10px'};">
              <tbody>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155;">(+) Fundo de Troco Inicial</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0f172a;">R$ ${formatMoeda(fundoInicial)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155;">(+) Vendas em Dinheiro</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #047857;">+ R$ ${formatMoeda(vendasDinheiro)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155;">(+) Suprimentos (Aportes)</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0284c7;">+ R$ ${formatMoeda(suprimentos)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155;">(-) Sangrias (Retiradas)</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #b91c1c;">- R$ ${formatMoeda(sangrias)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155;">(-) Despesas Pagas na Gaveta</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #b91c1c;">- R$ ${formatMoeda(despesasCaixa)}</td>
                </tr>
              </tbody>
            </table>

            <!-- CARD DE CONCILIAÇÃO & RESULTADO -->
            <div style="
              margin-top: 8px;
              border: 1px solid #cbd5e1;
              border-radius: 8px;
              background: #f8fafc;
              padding: 8px 10px;
              font-size: ${isA4 ? '11.5px' : '10px'};
            ">
              <div style="display: flex; justify-content: space-between; margin-bottom: 3px;">
                <span style="color: #475569; font-weight: 600;">(=) Saldo Teórico Esperado:</span>
                <strong style="color: #0f172a; font-size: ${isA4 ? '12px' : '10.5px'};">R$ ${formatMoeda(saldoEsperado)}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                <span style="color: #475569; font-weight: 600;">(=) Valor Declarado (Contagem):</span>
                <strong style="color: #0f172a; font-size: ${isA4 ? '12px' : '10.5px'};">R$ ${formatMoeda(valorDeclarado)}</strong>
              </div>

              <!-- STATUS DIFERENÇA -->
              <div style="
                border-top: 1px solid #e2e8f0;
                padding-top: 6px;
                text-align: center;
              ">
                <div style="
                  padding: 6px 8px;
                  border-radius: 6px;
                  font-weight: 800;
                  font-size: ${isA4 ? '11.5px' : '10px'};
                  letter-spacing: 0.3px;
                  text-transform: uppercase;
                  ${isExato ? 'background: #dcfce7; border: 1.5px solid #86efac; color: #166534;' : ''}
                  ${isSobra ? 'background: #e0f2fe; border: 1.5px solid #7dd3fc; color: #0369a1;' : ''}
                  ${isFalta ? 'background: #fee2e2; border: 1.5px solid #fca5a5; color: #991b1b;' : ''}
                ">
                  ${isExato ? '✓ CAIXA CONCILIADO COM EXATIDÃO (R$ 0,00)' : ''}
                  ${isSobra ? `SOBRA DE CAIXA: +R$ ${formatMoeda(Math.abs(dif))}` : ''}
                  ${isFalta ? `FALTA DE CAIXA: -R$ ${formatMoeda(Math.abs(dif))}` : ''}
                </div>
              </div>
            </div>
          </div>

          <!-- SEÇÃO 2: VENDAS POR FORMA DE PAGAMENTO -->
          <div style="margin-bottom: 12px;">
            <div style="
              display: flex;
              align-items: center;
              justify-content: space-between;
              border-bottom: 2px solid #0f172a;
              padding-bottom: 3px;
              margin-bottom: 6px;
            ">
              <span style="font-weight: 800; font-size: ${isA4 ? '12px' : '10.5px'}; text-transform: uppercase; color: #0f172a; letter-spacing: 0.3px;">
                2. VENDAS POR MEIO DE PAGAMENTO
              </span>
              <span style="font-size: 9.5px; color: #64748b; font-weight: 600;">Faturamento</span>
            </div>

            <table style="width: 100%; border-collapse: collapse; font-size: ${isA4 ? '11.5px' : '10px'};">
              <thead>
                <tr style="border-bottom: 1.5px solid #cbd5e1; color: #64748b; text-transform: uppercase; font-size: 9px;">
                  <th style="padding: 3px 0; text-align: left; font-weight: 700;">Meio / Forma</th>
                  <th style="padding: 3px 0; text-align: center; font-weight: 700; width: 40px;">Qtd</th>
                  <th style="padding: 3px 0; text-align: right; font-weight: 700;">Total (R$)</th>
                </tr>
              </thead>
              <tbody>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155; font-weight: 600;">Dinheiro</td>
                  <td style="padding: 3px 0; text-align: center; color: #64748b;">${qtdDinheiro}</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0f172a;">R$ ${formatMoeda(vendasDinheiro)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155; font-weight: 600;">Pix / Transferência</td>
                  <td style="padding: 3px 0; text-align: center; color: #64748b;">${qtdPix}</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0f172a;">R$ ${formatMoeda(vendasPix)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155; font-weight: 600;">Cartão de Crédito</td>
                  <td style="padding: 3px 0; text-align: center; color: #64748b;">${qtdCredito}</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0f172a;">R$ ${formatMoeda(vendasCredito)}</td>
                </tr>
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155; font-weight: 600;">Cartão de Débito</td>
                  <td style="padding: 3px 0; text-align: center; color: #64748b;">${qtdDebito}</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0f172a;">R$ ${formatMoeda(vendasDebito)}</td>
                </tr>
                ${vendasOutros > 0 || qtdOutros > 0 ? `
                <tr style="border-bottom: 1px dashed #e2e8f0;">
                  <td style="padding: 3px 0; color: #334155; font-weight: 600;">Outros Meios</td>
                  <td style="padding: 3px 0; text-align: center; color: #64748b;">${qtdOutros}</td>
                  <td style="padding: 3px 0; text-align: right; font-weight: 600; color: #0f172a;">R$ ${formatMoeda(vendasOutros)}</td>
                </tr>
                ` : ''}
                <!-- TOTAL GERAL -->
                <tr style="border-top: 2px solid #0f172a; background: #f8fafc;">
                  <td style="padding: 6px 4px; font-weight: 800; color: #0f172a; text-transform: uppercase; font-size: ${isA4 ? '12px' : '10.5px'};">
                    TOTAL FATURADO
                  </td>
                  <td style="padding: 6px 0; text-align: center; font-weight: 800; color: #0f172a;">
                    ${totalQtdVendas}
                  </td>
                  <td style="padding: 6px 4px; text-align: right; font-weight: 900; color: #0f172a; font-size: ${isA4 ? '13px' : '11.5px'};">
                    R$ ${formatMoeda(totalFaturado)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- SEÇÃO 3: MOVIMENTAÇÕES DE GAVETA REGISTRADAS (SE HOUVER) -->
          ${movimentacoes.length > 0 ? `
          <div style="margin-bottom: 12px;">
            <div style="
              border-bottom: 1.5px solid #0f172a;
              padding-bottom: 3px;
              margin-bottom: 6px;
              font-weight: 800;
              font-size: ${isA4 ? '11.5px' : '10px'};
              text-transform: uppercase;
              color: #0f172a;
            ">
              3. EXTRATO DE MOVIMENTAÇÕES DO TURNO (${movimentacoes.length})
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: ${isA4 ? '11px' : '9.5px'};">
              <thead>
                <tr style="border-bottom: 1px solid #e2e8f0; color: #64748b; font-size: 8.5px; text-transform: uppercase;">
                  <th style="padding: 2px 0; text-align: left;">Hora</th>
                  <th style="padding: 2px 0; text-align: left;">Tipo</th>
                  <th style="padding: 2px 0; text-align: left;">Motivo / Descrição</th>
                  <th style="padding: 2px 0; text-align: right;">Valor</th>
                </tr>
              </thead>
              <tbody>
                ${movimentacoes.map(m => {
                  const hora = m.criado_em ? formatarHoraLocal(m.criado_em, { hour: '2-digit', minute: '2-digit' }) : '-';
                  const ehSaida = m.tipo === 'sangria' || m.tipo === 'despesa';
                  return `
                    <tr style="border-bottom: 1px dotted #f1f5f9;">
                      <td style="padding: 2.5px 0; color: #64748b;">${hora}</td>
                      <td style="padding: 2.5px 0; font-weight: 700; text-transform: uppercase; color: ${ehSaida ? '#b91c1c' : '#0284c7'};">
                        ${m.tipo}
                      </td>
                      <td style="padding: 2.5px 4px; color: #334155; word-break: break-word;">
                        ${m.descricao || '-'}
                      </td>
                      <td style="padding: 2.5px 0; text-align: right; font-weight: 600; color: ${ehSaida ? '#b91c1c' : '#0f172a'}; white-space: nowrap;">
                        ${ehSaida ? '-' : '+'} R$ ${formatMoeda(m.valor)}
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
          ` : ''}

          <!-- SEÇÃO 4: OBSERVAÇÕES DO FECHAMENTO (SE HOUVER) -->
          ${observacoes ? `
          <div style="margin-bottom: 12px;">
            <div style="
              border-bottom: 1.5px solid #0f172a;
              padding-bottom: 3px;
              margin-bottom: 6px;
              font-weight: 800;
              font-size: ${isA4 ? '11.5px' : '10px'};
              text-transform: uppercase;
              color: #0f172a;
            ">
              Observações do Operador
            </div>
            <div style="
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 6px;
              padding: 6px 8px;
              font-size: ${isA4 ? '11px' : '9.5px'};
              color: #334155;
              white-space: pre-wrap;
            ">
              ${observacoes}
            </div>
          </div>
          ` : ''}

          <!-- SEÇÃO 5: ASSINATURAS E PROTOCOLO DE AUDITORIA -->
          <div style="margin-top: 18px; border-top: 1.5px dashed #94a3b8; padding-top: 14px;">
            <div style="text-align: center; margin-bottom: 22px;">
              <div style="font-size: 10px; color: #64748b; margin-bottom: 14px;">
                Declaro para os devidos fins que os valores físicos e documentos acima foram conferidos e encerram este turno.
              </div>

              <!-- ASSINATURAS LADO A LADO OU EMPILHADAS -->
              <div style="display: flex; flex-direction: ${isA4 ? 'row' : 'column'}; justify-content: space-around; gap: ${isA4 ? '30px' : '16px'};">
                <div style="flex: 1; text-align: center;">
                  <div style="border-bottom: 1px solid #0f172a; margin-bottom: 4px; height: 26px;"></div>
                  <div style="font-size: ${isA4 ? '11px' : '9.5px'}; font-weight: 700; color: #0f172a;">${operadorFechamento}</div>
                  <div style="font-size: ${isA4 ? '10px' : '8.5px'}; color: #64748b;">Operador do Caixa</div>
                </div>

                <div style="flex: 1; text-align: center;">
                  <div style="border-bottom: 1px solid #0f172a; margin-bottom: 4px; height: 26px;"></div>
                  <div style="font-size: ${isA4 ? '11px' : '9.5px'}; font-weight: 700; color: #0f172a;">Supervisor / Gerente</div>
                  <div style="font-size: ${isA4 ? '10px' : '8.5px'}; color: #64748b;">Conferência & Auditoria</div>
                </div>
              </div>
            </div>

            <!-- RODAPÉ DE AUDITORIA -->
            <div style="
              text-align: center;
              font-size: ${isA4 ? '10px' : '8.5px'};
              color: #64748b;
              border-top: 1px solid #f1f5f9;
              padding-top: 6px;
            ">
              <div>Emitido em: ${formatarDataHoraLocal(new Date())}</div>
              <div style="font-weight: 600; color: #0f172a; margin-top: 1px;">
                Rubi • Sistema de Gestão & PDV • rubi.ia.br
              </div>
            </div>
          </div>
        </div>
      `;

      const fullDocHtml = `
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title></title>
          <style>
            @page {
              size: ${pageWidth} auto;
              margin: ${isA4 ? '12mm' : '2mm'};
            }
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            body {
              margin: 0;
              padding: 0;
              background: #0f172a;
              color: #0f172a;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, Helvetica, Arial, sans-serif;
            }
            .action-bar {
              position: sticky;
              top: 0;
              left: 0;
              right: 0;
              background: #0f172a;
              color: #ffffff;
              padding: 10px 16px;
              display: flex;
              align-items: center;
              justify-content: space-between;
              box-shadow: 0 4px 12px rgba(0,0,0,0.3);
              z-index: 1000;
              border-bottom: 1px solid #1e293b;
            }
            .btn {
              padding: 7px 14px;
              border-radius: 8px;
              font-weight: 700;
              font-size: 12px;
              border: none;
              cursor: pointer;
              display: inline-flex;
              align-items: center;
              gap: 6px;
              transition: 0.15s ease;
            }
            .btn-primary {
              background: #10b981;
              color: #ffffff;
            }
            .btn-primary:hover {
              background: #059669;
            }
            .btn-secondary {
              background: #1e293b;
              color: #cbd5e1;
              border: 1px solid #334155;
            }
            .btn-secondary:hover {
              background: #334155;
              color: #ffffff;
            }
            .btn-format {
              background: #1e293b;
              color: #94a3b8;
              border: 1px solid #334155;
              padding: 5px 10px;
              font-size: 11px;
            }
            .btn-format.active {
              background: #3b82f6;
              color: #ffffff;
              border-color: #3b82f6;
            }
            .paper-wrapper {
              background: #ffffff;
              max-width: ${maxCssWidth};
              margin: 20px auto;
              box-shadow: 0 8px 30px rgba(0,0,0,0.4);
              border-radius: 10px;
              overflow: hidden;
              transition: max-width 0.2s ease;
            }
            @media print {
              .action-bar {
                display: none !important;
              }
              body {
                background: #ffffff !important;
              }
              .paper-wrapper {
                box-shadow: none !important;
                margin: 0 !important;
                max-width: 100% !important;
                border-radius: 0 !important;
              }
            }
          </style>
          <script>
            function trocarFormato(formato) {
              const wrapper = document.querySelector('.paper-wrapper');
              const btns = document.querySelectorAll('.btn-format');
              btns.forEach(b => b.classList.remove('active'));
              if (formato === 'a4') {
                wrapper.style.maxWidth = '680px';
                document.getElementById('btn-a4').classList.add('active');
              } else {
                wrapper.style.maxWidth = '400px';
                document.getElementById('btn-termica').classList.add('active');
              }
            }
          </script>
        </head>
        <body>
          <div class="action-bar">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 13px; font-weight: 700; letter-spacing: 0.3px;">
                Fechamento #${sessaoId} • Terminal ${terminalId}
              </span>
            </div>

            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="display: flex; gap: 4px; background: #1e293b; padding: 2px; border-radius: 6px;">
                <button id="btn-termica" class="btn btn-format ${!isA4 ? 'active' : ''}" onclick="trocarFormato('80mm')">
                  Térmica 80mm
                </button>
                <button id="btn-a4" class="btn btn-format ${isA4 ? 'active' : ''}" onclick="trocarFormato('a4')">
                  Folha A4 / PDF
                </button>
              </div>

              <button class="btn btn-primary" onclick="executarImpressaoFechamento()">
                🖨️ Imprimir / Salvar PDF
              </button>
              <button class="btn btn-secondary" onclick="window.close()">
                ✕ Fechar
              </button>
            </div>
          </div>

          <div class="paper-wrapper">
            ${htmlContent}
          </div>

          <script>
            window.addEventListener('beforeprint', function() {
              document.title = '';
            });
            window.addEventListener('afterprint', function() {
              document.title = '';
            });
            function executarImpressaoFechamento() {
              document.title = '';
              window.print();
            }
            window.addEventListener('load', function() {
              document.title = '';
              setTimeout(function() {
                window.focus();
                executarImpressaoFechamento();
              }, 350);
            });
          </script>
        </body>
        </html>
      `;

      const printWindow = window.open('', '_blank', 'width=680,height=850');
      if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(fullDocHtml);
        printWindow.document.close();
      } else {
        // Fallback caso popup seja bloqueado pelo navegador
        let iframe = document.getElementById('hubi-print-iframe') as HTMLIFrameElement;
        if (!iframe) {
          iframe = document.createElement('iframe');
          iframe.id = 'hubi-print-iframe';
          iframe.style.position = 'fixed';
          iframe.style.right = '0';
          iframe.style.bottom = '0';
          iframe.style.width = '0';
          iframe.style.height = '0';
          iframe.style.border = '0';
          document.body.appendChild(iframe);
        }
        const doc = iframe.contentWindow?.document || iframe.contentDocument;
        if (doc) {
          doc.open();
          doc.write(fullDocHtml);
          doc.close();
          setTimeout(() => {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          }, 400);
        }
      }
    } catch (err) {
      console.error('Erro ao imprimir fechamento de caixa:', err);
    }
  }

  /**
   * Formata uma mensagem completa para envio direto ao WhatsApp do cliente
   */
  static openWhatsApp(phone: string, message: string): void {
    const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
    const formattedPhone = cleanPhone
      ? (cleanPhone.length <= 11 ? `55${cleanPhone}` : (cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`))
      : '';
    const encodedMsg = encodeURIComponent(message);

    if (formattedPhone) {
      // 1. Aciona o protocolo nativo de deep link do WhatsApp (pula telas intermediárias)
      const deepLinkUrl = `whatsapp://send?phone=${formattedPhone}&text=${encodedMsg}`;
      try {
        window.location.href = deepLinkUrl;
      } catch {
        window.open(`https://wa.me/${formattedPhone}?text=${encodedMsg}`, '_blank');
        return;
      }

      // 2. Salvaguarda caso o aplicativo não esteja instalado ou não seja interceptado pelo SO em 1.5s
      setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          window.open(`https://wa.me/${formattedPhone}?text=${encodedMsg}`, '_blank');
        }
      }, 1500);
    } else {
      const deepLinkUrl = `whatsapp://send?text=${encodedMsg}`;
      try {
        window.location.href = deepLinkUrl;
      } catch {
        window.open(`https://api.whatsapp.com/send?text=${encodedMsg}`, '_blank');
        return;
      }

      setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
          window.open(`https://api.whatsapp.com/send?text=${encodedMsg}`, '_blank');
        }
      }, 1500);
    }
  }

  /**
   * Dispara a impressão nativa do navegador
   */
  static printWindow(): void {
    window.print();
  }
}
