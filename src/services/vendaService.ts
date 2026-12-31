import { supabase } from '../lib/supabase';
import { SyncService } from './syncService';
import { ShippingOrchestrator } from './shippingOrchestrator';
import { caixaService } from './caixaService';
import { EstoquePedidoService, STATUS_QUE_BAIXAM_ESTOQUE } from './estoquePedidoService';
import { logger } from './loggerService';
import { mercadoLivreService } from './mercadoLivreService';
import { shopeeService } from './shopeeService';
import { Cliente, Pedido, StatusPedido, StatusPagamento, FormaPagamento } from '../types';
import { PedidoEntrega } from '../types/shipping';
import { ItemAgendamentoInfo } from '../types/agendamento';
import { obterDataOperacaoISO } from '../utils/dataOperacao';
import { ResultadoTaxaVisita } from '../utils/taxaDomicilioUtils';
import { formatarEnderecoCliente } from '../utils/reciboServicoHelper';
import { ehPedidoRetiradaLoja } from '../utils/shippingDisplay';
import { resolverStatusPosPagamentoRetirada } from '../utils/statusPedidoUtils';
import { agendamentoService } from './agendamentoService';
import { dashboardJevService } from './dashboardJevService';
import { normalizarUnidadeAferivel, calcularPesoKgParaPersistencia } from '../utils/unidadesAferiveis';

export interface ItemVendaInput {
  produto: {
    id: string;
    nome: string;
    preco_custo?: number | null;
    tipo_unidade?: string | null;
    unidade_medida?: string | null;
    tipo_item?: string | null;
    requer_agendamento?: boolean | null;
    duracao_estimada_minutos?: number | null;
  };
  variacao?: {
    id: string;
    valor_variacao_1: string;
    valor_variacao_2?: string | null;
    preco_custo?: number | null;
  } | null;
  variacao_id?: string | null;
  tabelaPrecoUtilizada: string;
  precoUnitario: number;
  quantidade: number;
  subtotal: number;
  unidade_medida?: string | null;
  tipo_unidade?: string | null;
  quantidade_solicitada?: number | null;
  peso_solicitado_kg?: number | null;
  observacoes?: string | null;
  agendamento?: ItemAgendamentoInfo | null;
}

export interface LinhaPagamentoInput {
  id: string;
  forma_pagamento_id: string;
  forma_tipo: any;
  forma_nome: string;
  valor: number;
  valor_entregue?: number | null;
  parcelas?: number;
}

export interface GravarVendaParams {
  lojaId: string;
  usuarioId?: string | null;
  usuario?: any;
  clienteSelecionado?: Cliente | null;
  pedidoEmEdicao?: Pedido | null;
  pedidoEntrega?: PedidoEntrega | null;
  clientRequestId?: string | null;
  itens: ItemVendaInput[];
  linhasPagamento: LinhaPagamentoInput[];
  formasPagamentoDisponiveis?: FormaPagamento[];
  taxaEntrega: number;
  valorTaxaDomicilio?: number;
  levarProdutoNoAtendimento?: boolean;
  subtotal: number;
  desconto: number;
  descontoPercentual: number;
  tipoDesconto: 'valor' | 'percentual';
  total: number;
  cupomId?: string | null;
  cupomCodigo?: string | null;
  valorDescontoCupom?: number | null;
  observacoes?: string | null;
  tabelaPrecoCalculada: string;
  dataIso: string;
  dataVencimentoFiado?: string | null;
  infoTaxaVisita?: ResultadoTaxaVisita | null;
}

export class VendaService {
  /**
   * Grava diretamente no Supabase a venda completa respeitando integridade referencial:
   * 1. public.pedidos (sem numero_pedido manual, acionando a sequence nativa do banco)
   * 2. public.itens_pedido
   * 3. public.pagamentos_pedido
   * 4. public.pedido_entregas
   */
  public static async gravarVendaSupabase(params: GravarVendaParams): Promise<Pedido> {
    const {
      lojaId,
      usuarioId,
      usuario,
      clienteSelecionado,
      pedidoEmEdicao,
      pedidoEntrega,
      clientRequestId,
      itens,
      linhasPagamento,
      formasPagamentoDisponiveis = [],
      taxaEntrega,
      valorTaxaDomicilio = 0,
      levarProdutoNoAtendimento = false,
      subtotal,
      desconto,
      descontoPercentual,
      tipoDesconto,
      total,
      observacoes,
      tabelaPrecoCalculada,
      dataIso,
      dataVencimentoFiado
    } = params;

    const dataIsoFinal = (dataIso && typeof dataIso === 'string' && dataIso.trim()) ? dataIso.trim() : obterDataOperacaoISO();

    if (!lojaId) {
      throw new Error('Estabelecimento não informado para a gravação da venda.');
    }
    if (!itens || itens.length === 0) {
      throw new Error('O carrinho não possui itens para fechamento de venda.');
    }

    // Validação defensiva: vendas presenciais do PDV exigem caixa ABERTO na loja
    const origemEfetiva = (pedidoEmEdicao?.origem || 'pdv_desktop').toLowerCase();
    if (origemEfetiva.startsWith('pdv')) {
      await caixaService.exigirSessaoAbertaLoja(lojaId, 'vendas presenciais no balcão');
    }

    // Idempotência preventiva
    if (clientRequestId && !pedidoEmEdicao?.id) {
      // clientRequestId tratado em memória no ciclo de checkout
    }

    // Sanitização de UUIDs e referências relacionais
    const vendedorIdSanitizado = usuarioId && SyncService.isUuidValido(usuarioId) ? usuarioId : null;
    const clienteIdSanitizado = clienteSelecionado?.id && SyncService.isUuidValido(clienteSelecionado.id)
      ? clienteSelecionado.id
      : null;

    const formaEntregaIdSanitizada = pedidoEntrega?.forma_entrega_id && SyncService.isUuidValido(pedidoEntrega.forma_entrega_id)
      ? pedidoEntrega.forma_entrega_id
      : null;

    // Cálculo dos totais de fiado, caderneta e status de pagamento
    const linhasAtivas = linhasPagamento
      .filter(l => Number(l.valor) > 0)
      .map(l => (l.forma_tipo === 'caderneta' || l.forma_nome?.toLowerCase().includes('caderneta'))
        ? { ...l, forma_tipo: 'caderneta' }
        : l
      );
    const valorFiadoTotal = linhasAtivas
      .filter(l => l.forma_tipo === 'fiado')
      .reduce((sum, l) => sum + Number(l.valor), 0);
    const valorCadernetaTotal = linhasAtivas
      .filter(l => l.forma_tipo === 'caderneta')
      .reduce((sum, l) => sum + Number(l.valor), 0);
    const valorAPrazoTotal = Number((valorFiadoTotal + valorCadernetaTotal).toFixed(2));

    const valorPago = Number((total - valorAPrazoTotal).toFixed(2));
    const saldoDevedor = Number(valorAPrazoTotal.toFixed(2));
    const fiadoQuitado = valorAPrazoTotal <= 0;
    const statusPagamento: StatusPagamento = valorAPrazoTotal === 0
      ? 'pago'
      : (valorPago > 0 ? 'parcialmente_pago' : 'fiado');

    const ehExclusivoServicoVenda =
      itens.length > 0 && itens.every((it) => (it.produto?.tipo_item || 'produto') === 'servico');
    const ehRetiradaVenda = ehPedidoRetiradaLoja(pedidoEmEdicao as any, pedidoEntrega as any);
    const ehEntrega =
      !ehExclusivoServicoVenda &&
      !ehRetiradaVenda &&
      (pedidoEntrega?.tipo_atendimento === 'entrega' || taxaEntrega > 0);
    let statusFinal: StatusPedido = 'concluido';
    if (pedidoEmEdicao?.status && pedidoEmEdicao.status !== 'pendente') {
      statusFinal =
        ehRetiradaVenda && pedidoEmEdicao.status === 'aguardando_envio'
          ? resolverStatusPosPagamentoRetirada(undefined)
          : pedidoEmEdicao.status;
    } else {
      statusFinal = ehEntrega ? 'aguardando_envio' : 'concluido';
    }

    // Endereço de destino (inclui serviço externo a domicílio)
    const enderecoEntregaFinal = (() => {
      if (pedidoEntrega?.tipo_atendimento === 'retirada') return null;
      if (pedidoEntrega?.destino_logradouro) {
        const comp = pedidoEntrega.destino_complemento ? ` - ${pedidoEntrega.destino_complemento}` : '';
        const cep = pedidoEntrega.destino_cep ? ` (CEP: ${pedidoEntrega.destino_cep})` : '';
        return `${pedidoEntrega.destino_logradouro}, ${pedidoEntrega.destino_numero || 'S/N'}${comp}, ${pedidoEntrega.destino_bairro}, ${pedidoEntrega.destino_cidade}-${pedidoEntrega.destino_uf}${cep}`;
      }
      const snapshotAg = itens.find(
        (it) => it.agendamento?.modalidade_local === 'externo' && it.agendamento?.endereco_prestacao_snapshot?.trim()
      )?.agendamento?.endereco_prestacao_snapshot?.trim();
      if (snapshotAg) return snapshotAg;
      if (params.infoTaxaVisita?.temServicoExterno) {
        if (params.infoTaxaVisita.enderecoVisita?.trim()) return params.infoTaxaVisita.enderecoVisita.trim();
        const endCliente = formatarEnderecoCliente(clienteSelecionado);
        if (endCliente) return endCliente;
      }
      if (taxaEntrega > 0) {
        return formatarEnderecoCliente(clienteSelecionado) || null;
      }
      return null;
    })();

    // Metadados sanitizados (apenas flags transitórias não-relacionais; frete segue colunas tipadas e pedido_entregas)
    const metaExistente = (pedidoEmEdicao?.metadados && typeof pedidoEmEdicao.metadados === 'object')
      ? { ...pedidoEmEdicao.metadados }
      : {};

    if (tipoDesconto === 'percentual' && descontoPercentual > 0) {
      metaExistente.desconto_percentual = descontoPercentual;
    } else {
      delete metaExistente.desconto_percentual;
    }
    delete metaExistente.pagamento_previsto;
    delete metaExistente.transportadora_nome;
    delete metaExistente.provedor_frete;
    delete metaExistente.servico_frete_codigo;
    delete metaExistente.tipo_atendimento;

    if (params.infoTaxaVisita?.temServicoExterno) {
      metaExistente.servico_a_domicilio = true;
      metaExistente.taxa_visita_cobrada = params.infoTaxaVisita.taxaVisitaCobrada;
      metaExistente.taxa_visita_isenta = params.infoTaxaVisita.taxaVisitaIsenta;
      metaExistente.taxa_visita_original = params.infoTaxaVisita.taxaVisitaOriginal;
      metaExistente.pode_abater_visita = params.infoTaxaVisita.podeAbater;
      metaExistente.abater_visita_aprovada = params.infoTaxaVisita.taxaVisitaIsenta;
      if (params.infoTaxaVisita.enderecoVisita) {
        metaExistente.endereco_prestacao_snapshot = params.infoTaxaVisita.enderecoVisita;
      }
    }
    if (clientRequestId) {
      metaExistente.client_request_id = clientRequestId;
    }

    const itemComContatoAvulso = itens.find(
      (it) => it.agendamento?.cliente_nome_avulso?.trim() || it.agendamento?.cliente_whatsapp_avulso?.trim()
    );
    const nomeAvulsoAg = itemComContatoAvulso?.agendamento?.cliente_nome_avulso?.trim() || pedidoEmEdicao?.cliente_nome_avulso || null;
    const whatsappAvulsoAg = itemComContatoAvulso?.agendamento?.cliente_whatsapp_avulso?.trim() || pedidoEmEdicao?.cliente_telefone_avulso || null;

    const subtotalProdutos = Number(
      itens
        .filter((it) => (it.produto?.tipo_item || 'produto') !== 'servico')
        .reduce((acc, it) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );

    // Montagem do Payload para public.pedidos SEM passar numero_pedido no insert
    const dadosBasePedido: any = {
      loja_id: lojaId,
      vendedor_id: vendedorIdSanitizado,
      cliente_id: clienteIdSanitizado,
      ...(!clienteIdSanitizado && nomeAvulsoAg ? { cliente_nome_avulso: nomeAvulsoAg } : {}),
      ...(!clienteIdSanitizado && whatsappAvulsoAg ? { cliente_telefone_avulso: whatsappAvulsoAg } : {}),
      origem: pedidoEmEdicao?.origem || 'pdv_desktop',
      tabela_preco_aplicada: tabelaPrecoCalculada,
      status: statusFinal,
      status_pagamento: statusPagamento,
      subtotal,
      subtotal_produtos: subtotalProdutos,
      desconto_percentual: tipoDesconto === 'percentual' ? descontoPercentual : 0,
      valor_desconto: desconto,
      forma_entrega_id: formaEntregaIdSanitizada,
      codigo_rastreio: pedidoEntrega?.codigo_rastreio || null,
      link_rastreio: pedidoEntrega?.link_rastreio || null,
      entregador_nome: pedidoEntrega?.entregador_nome || null,
      pin_entrega: pedidoEntrega?.pin_entrega || null,
      nome_app: pedidoEntrega?.nome_app || null,
      servico_correios: pedidoEntrega?.servico_correios || null,
      nome_transportadora: pedidoEntrega?.nome_transportadora || pedidoEntrega?.transportadora_nome || null,
      tipo_operacao: pedidoEntrega?.tipo_operacao || null,
      valor_frete: taxaEntrega,
      valor_taxa_domicilio: Number(valorTaxaDomicilio || 0),
      levar_produto_no_atendimento: Boolean(levarProdutoNoAtendimento),
      endereco_entrega: enderecoEntregaFinal,
      valor_total: total,
      cupom_id: params.cupomId || null,
      cupom_codigo: params.cupomCodigo || null,
      valor_desconto_cupom: Number(params.valorDescontoCupom || 0),
      valor_pago: valorPago,
      saldo_devedor: saldoDevedor,
      fiado_quitado: fiadoQuitado,
      eh_venda_caderneta: valorCadernetaTotal > 0,
      ciclo_referencia_caderneta: valorCadernetaTotal > 0 ? `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}` : null,
      data_vencimento_fiado: dataVencimentoFiado || (valorFiadoTotal > 0 ? (() => {
        const d = new Date(pedidoEmEdicao?.data_venda || Date.now());
        d.setDate(d.getDate() + 30);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      })() : null),
      observacoes: observacoes || null,
      metadados: Object.keys(metaExistente).length > 0 ? metaExistente : null,
      data_venda: pedidoEmEdicao?.data_venda || dataIsoFinal,
      data_pagamento: statusPagamento === 'pago' ? dataIsoFinal : null,
      atualizado_por: vendedorIdSanitizado
    };

    let pedidoGravado: any;

    // Verificar se realmente se trata de uma edição legítima de pedido existente e pendente
    let ehEdicaoReal = false;
    if (pedidoEmEdicao?.id && SyncService.isUuidValido(pedidoEmEdicao.id)) {
      if (pedidoEmEdicao.status === 'cancelado') {
        throw new Error('Pedidos cancelados são estritamente somente leitura e não podem ser editados.');
      }

      // Verificação no banco de dados para checar existência real na loja e status editável
      const { data: checkPed } = await supabase
        .from('pedidos')
        .select('id, status, loja_id')
        .eq('id', pedidoEmEdicao.id)
        .eq('loja_id', lojaId)
        .maybeSingle();

      if (checkPed) {
        if (checkPed.status === 'cancelado') {
          throw new Error('Este pedido foi cancelado e não permite modificações.');
        }
        // Apenas pedidos pendentes/orçamento em aberto são atualizados; vendas concluídas geram novo pedido
        if (checkPed.status === 'pendente' || checkPed.status === 'em_separacao' || checkPed.status === 'orcamento') {
          ehEdicaoReal = true;
        }
      }
    }

    if (ehEdicaoReal && pedidoEmEdicao) {
      // Edição: Atualiza registro existente
      const { data: pedAtualizado, error: erroUpd } = await supabase
        .from('pedidos')
        .update({
          ...dadosBasePedido,
          atualizado_em: dataIsoFinal
        })
        .eq('id', pedidoEmEdicao.id)
        .eq('loja_id', lojaId)
        .select();

      if (erroUpd) {
        logger.error('VendaService', 'atualizar_pedido', erroUpd, { loja_id: lojaId });
        throw new Error(erroUpd?.message || 'Falha ao atualizar registro de venda no banco de dados.');
      }

      const registroAtualizado = pedAtualizado && pedAtualizado.length > 0 ? pedAtualizado[0] : null;
      if (!registroAtualizado) {
        throw new Error('Não foi possível atualizar o pedido no banco de dados. Verifique as permissões do operador ou reconecte o PDV.');
      }
      pedidoGravado = registroAtualizado;

      // Limpa itens antigos para reinserção consistente
      await supabase
        .from('itens_pedido')
        .delete()
        .eq('pedido_id', pedidoEmEdicao.id)
        .eq('loja_id', lojaId);
    } else {
      // Nova Venda de Balcão: Insere registro limpo com nova sequence de pedido
      const { data: novoPed, error: erroPedido } = await supabase
        .from('pedidos')
        .insert([dadosBasePedido])
        .select();

      if (erroPedido) {
        logger.error('VendaService', 'inserir_pedido', erroPedido, { loja_id: lojaId });
        throw new Error(erroPedido?.message || 'Falha ao gravar pedido no banco de dados.');
      }

      const registroNovo = novoPed && novoPed.length > 0 ? novoPed[0] : null;
      if (!registroNovo) {
        throw new Error('Não foi possível confirmar o registro do pedido no banco de dados.');
      }
      pedidoGravado = registroNovo;

      if (params.cupomId) {
        try {
          const { data: cupomAtual } = await supabase
            .from('cupons')
            .select('usos_count')
            .eq('id', params.cupomId)
            .eq('loja_id', lojaId)
            .maybeSingle();

          if (cupomAtual) {
            await supabase
              .from('cupons')
              .update({ usos_count: (cupomAtual.usos_count || 0) + 1 })
              .eq('id', params.cupomId)
              .eq('loja_id', lojaId);
          }
        } catch (err) {
          logger.warn('VendaService', 'incrementar_usos_cupom', String(err), { loja_id: lojaId });
        }
      }
    }

    const pedidoId = pedidoGravado.id;

    // 2. Gravar itens na tabela public.itens_pedido
    const itensFormatados = itens.map(item => {
      const tipoUnidade = String(item.tipo_unidade || item.produto?.tipo_unidade || item.produto?.unidade_medida || item.unidade_medida || 'un').toLowerCase();
      const unidadeAferivel = normalizarUnidadeAferivel(tipoUnidade);
      const produtoIdSanitizado = SyncService.isUuidValido(item.produto?.id) ? item.produto.id : null;
      return {
        loja_id: lojaId,
        pedido_id: pedidoId,
        produto_id: produtoIdSanitizado,
        tipo_item: item.produto?.tipo_item || (item as { tipo_item?: string }).tipo_item || 'produto',
        variacao_id: (item.variacao_id && SyncService.isUuidValido(item.variacao_id))
          ? item.variacao_id
          : (item.variacao?.id && SyncService.isUuidValido(item.variacao.id))
            ? item.variacao.id
            : null,
        tabela_preco_utilizada: item.tabelaPrecoUtilizada,
        nome_produto: item.produto.nome,
        rotulo_variacao: item.variacao
          ? `${item.variacao.valor_variacao_1} ${item.variacao.valor_variacao_2 || ''}`.trim()
          : null,
        preco_custo_unitario: item.variacao?.preco_custo || item.produto.preco_custo || 0,
        preco_venda_unitario: item.precoUnitario,
        quantidade: item.quantidade,
        quantidade_solicitada: item.quantidade_solicitada ?? item.quantidade,
        unidade_medida: unidadeAferivel ?? (item.unidade_medida ? item.unidade_medida.toUpperCase() : (item.produto?.unidade_medida ? item.produto.unidade_medida.toUpperCase() : 'UN')),
        tipo_unidade: unidadeAferivel ? unidadeAferivel.toLowerCase() : tipoUnidade,
        peso_solicitado_kg: calcularPesoKgParaPersistencia(unidadeAferivel ?? tipoUnidade, item.peso_solicitado_kg ?? item.quantidade),
        subtotal: item.subtotal,
        observacoes: item.observacoes || null
      };
    });

    const { data: itensInseridos, error: erroItens } = await supabase
      .from('itens_pedido')
      .insert(itensFormatados)
      .select();

    if (erroItens) {
      logger.error('VendaService', 'inserir_itens', erroItens, { loja_id: lojaId });
      // Previne pedido órfão cancelando o cabeçalho criado
      if (!pedidoEmEdicao?.id) {
        await supabase
          .from('pedidos')
          .update({
            status: 'cancelado',
            motivo_cancelamento: `Falha técnica no salvamento de itens: ${erroItens.message}`
          })
          .eq('id', pedidoId)
          .eq('loja_id', lojaId);
      }
      throw new Error(`Falha ao registrar itens do pedido: ${erroItens.message}`);
    }

    // 2.1 Gravar agendamentos de serviços caso existam itens com agendamento
    let avisoAgendamento: string | undefined;
    const listaItensInseridos = (itensInseridos || []) as Array<{ id?: string; produto_id?: string }>;
    const itensParaSincronizarAgenda = itens
      .map((it, idx) => {
        if (!it.agendamento) return null;
        const itemInserido =
          listaItensInseridos[idx]?.produto_id === it.produto.id
            ? listaItensInseridos[idx]
            : listaItensInseridos[idx] || listaItensInseridos.find((row) => row.produto_id === it.produto.id);
        return {
          itemPedidoId: itemInserido?.id || null,
          produtoId: it.produto.id,
          agendamento: it.agendamento
        };
      })
      .filter((x): x is { itemPedidoId: string | null; produtoId: string; agendamento: ItemAgendamentoInfo } => x !== null);

    if (itensParaSincronizarAgenda.length > 0) {
      const resAgenda = await agendamentoService.sincronizarAgendamentosPedidoPdv({
        lojaId,
        pedidoId,
        clienteId: clienteIdSanitizado,
        clienteNome: clienteSelecionado?.nome || nomeAvulsoAg || pedidoGravado?.cliente_nome_avulso || 'Cliente Balcão',
        clienteWhatsapp: clienteSelecionado?.whatsapp || clienteSelecionado?.telefone || whatsappAvulsoAg || pedidoGravado?.cliente_telefone_avulso || '',
        criadoPorUsuarioId: vendedorIdSanitizado,
        itens: itensParaSincronizarAgenda
      });
      if (resAgenda.erroMensagem) {
        avisoAgendamento = resAgenda.erroMensagem;
      }
    }

    // 3. Gravar pagamentos na tabela public.pagamentos_pedido
    await supabase
      .from('pagamentos_pedido')
      .delete()
      .eq('pedido_id', pedidoId)
      .eq('loja_id', lojaId);
    try {
      await supabase
        .from('pedidos_pagamentos_previstos')
        .delete()
        .eq('pedido_id', pedidoId)
        .eq('loja_id', lojaId);
    } catch {}

    const pagamentosFormatados = (await Promise.all(linhasAtivas.map(async (l) => {
      const valorNum = Number(l.valor) || 0;
      if (valorNum <= 0) return null; // Elimina estritamente registros de pagamento com valor zero

      let fpIdReal = l.forma_pagamento_id;
      if (!fpIdReal || !SyncService.isUuidValido(fpIdReal) || String(fpIdReal).startsWith('fp_')) {
        fpIdReal = await SyncService.resolverFormaPagamentoId(lojaId, l.forma_pagamento_id, l.forma_tipo);
      }
      if (!fpIdReal || !SyncService.isUuidValido(fpIdReal)) return null;

      const fpRef = formasPagamentoDisponiveis.find(f => f.id === l.forma_pagamento_id || f.id === fpIdReal || f.tipo === l.forma_tipo);
      const taxaValor = (valorNum * Number(fpRef?.taxa_percentual || 0)) / 100;
      const valorLiquido = valorNum - taxaValor;

      const nomeForma = fpRef?.nome || l.forma_nome || (l.forma_tipo === 'dinheiro' ? 'Dinheiro' : l.forma_tipo === 'pix' ? 'PIX' : l.forma_tipo === 'cartao_credito' ? 'Cartão de Crédito' : l.forma_tipo === 'cartao_debito' ? 'Cartão de Débito' : l.forma_tipo === 'fiado' ? 'Fiado' : l.forma_tipo === 'caderneta' ? 'Caderneta' : 'Outro');
      const tipoForma = fpRef?.tipo || l.forma_tipo || 'dinheiro';

      return {
        loja_id: lojaId,
        pedido_id: pedidoId,
        forma_pagamento_id: fpIdReal,
        valor: valorNum,
        parcelas: l.parcelas || 1,
        valor_taxa: taxaValor,
        valor_liquido: valorLiquido,
        data_pagamento: (l.forma_tipo === 'fiado' || l.forma_tipo === 'caderneta') ? null : dataIsoFinal,
        eh_pagamento_fiado: l.forma_tipo === 'fiado',
        eh_pagamento_caderneta: l.forma_tipo === 'caderneta',
        forma_pagamento: {
          id: fpIdReal,
          nome: nomeForma,
          tipo: tipoForma
        }
      };
    }))).filter(Boolean) as any[];

    if (pagamentosFormatados.length > 0) {
      const pagamentosParaDb = pagamentosFormatados.map(({ forma_pagamento, ...p }) => p);
      const { error: erroPagamentos } = await supabase.from('pagamentos_pedido').insert(pagamentosParaDb);
      if (erroPagamentos) {
        logger.error('VendaService', 'inserir_pagamentos', erroPagamentos, { loja_id: lojaId });
        if (!pedidoEmEdicao?.id) {
          await supabase
            .from('pedidos')
            .update({
              status: 'cancelado',
              motivo_cancelamento: `Falha técnica no salvamento de pagamentos: ${erroPagamentos.message}`
            })
            .eq('id', pedidoId)
            .eq('loja_id', lojaId);
        }
        throw new Error(`Falha ao registrar pagamentos do pedido: ${erroPagamentos.message}`);
      }
    }

    // 4. Executar operações complementares pós-pedido em paralelo (Entrega, Fiado, Caixa, Histórico, Estoque)
    let entregaGravada: PedidoEntrega | null = null;
    let estoqueBaixadoFlag = Boolean(pedidoGravado.estoque_baixado);
    const promessasPosVenda: Promise<unknown>[] = [];

    // 4a. Gravar registro logístico em public.pedido_entregas
    const statusEnvioFinal =
      ehRetiradaVenda && statusFinal === 'concluido' && statusPagamento === 'pago'
        ? 'entregue'
        : (pedidoEntrega?.status_envio || 'pendente');

    const entregaPayload: any = pedidoEntrega ? {
      ...pedidoEntrega,
      tipo_atendimento: ehRetiradaVenda ? 'retirada' : pedidoEntrega.tipo_atendimento,
      provedor: ehRetiradaVenda ? 'retirada_loja' : pedidoEntrega.provedor,
      forma_entrega_id: formaEntregaIdSanitizada,
      pedido_id: pedidoId,
      status_envio: statusEnvioFinal,
      valor_frete: ehRetiradaVenda ? 0 : taxaEntrega,
      contato_entregador: pedidoEntrega.contato_entregador?.trim() || null,
      entregador_nome: pedidoEntrega.entregador_nome?.trim() || null,
      codigo_rastreio: pedidoEntrega.codigo_rastreio?.trim() || null,
      link_rastreio: pedidoEntrega.link_rastreio?.trim() || null,
      pin_entrega: pedidoEntrega.pin_entrega?.trim() || null,
      nome_app: pedidoEntrega.nome_app?.trim() || null,
      servico_correios: pedidoEntrega.servico_correios?.trim() || null,
      nome_transportadora: (pedidoEntrega.nome_transportadora || pedidoEntrega.transportadora_nome)?.trim() || null,
      tipo_operacao: pedidoEntrega.tipo_operacao || null
    } : {
      pedido_id: pedidoId,
      tipo_atendimento: (ehRetiradaVenda || taxaEntrega <= 0 ? 'retirada' : 'entrega') as any,
      valor_frete: ehRetiradaVenda ? 0 : taxaEntrega,
      forma_entrega_id: formaEntregaIdSanitizada,
      provedor: (ehRetiradaVenda || taxaEntrega <= 0 ? 'retirada_loja' : 'frete_proprio') as any,
      transportadora_nome: (ehRetiradaVenda || taxaEntrega <= 0) ? 'Retirada na Loja' : 'Entrega Padrão',
      status_envio: statusEnvioFinal
    };

    const temProdutoFisicoPedido = itens.some((it) => it.produto?.tipo_item !== 'servico');
    const temServicoPedido = itens.some((it) => it.produto?.tipo_item === 'servico');
    const isPedidoHibrido = temProdutoFisicoPedido && temServicoPedido;
    if (temProdutoFisicoPedido && (!isPedidoHibrido || !levarProdutoNoAtendimento)) {
      const taskEntrega = (async () => {
        try {
          entregaGravada = await ShippingOrchestrator.salvarPedidoEntrega(pedidoId, entregaPayload);
        } catch (eEntrega: any) {
          logger.warn('VendaService', 'pedido_entregas', `Aviso não-bloqueante ao registrar entrega: ${eEntrega?.message || eEntrega}`, { loja_id: lojaId });
        }
      })();
      promessasPosVenda.push(taskEntrega);
    }

    // 4b. Atualização de saldo devedor e limite de crédito se compra no Fiado
    if (clienteSelecionado) {
      const valorFiadoAnterior = pedidoEmEdicao
        ? (pedidoEmEdicao.pagamentos || [])
            .filter((p: any) => (p.eh_pagamento_fiado || p.forma_pagamento?.tipo === 'fiado') && !p.fiado_quitado)
            .reduce((sum: number, p: any) => sum + Number(p.valor || 0), 0)
        : 0;

      const diferencaFiado = valorFiadoTotal - valorFiadoAnterior;
      if (diferencaFiado !== 0) {
        const taskFiado = (async () => {
          try {
            const { data: cliDb } = await supabase
              .from('clientes')
              .select('saldo_devedor_fiado, limite_credito')
              .eq('id', clienteSelecionado.id)
              .eq('loja_id', lojaId)
              .single();

            const saldoAtual = Number(cliDb?.saldo_devedor_fiado || clienteSelecionado.saldo_devedor_fiado || 0);
            const limiteAtual = Number(cliDb?.limite_credito || clienteSelecionado.limite_credito || 0);
            const novoSaldo = Math.max(0, Number((saldoAtual + diferencaFiado).toFixed(2)));
            const novoLimite = Math.max(0, Number((limiteAtual - diferencaFiado).toFixed(2)));

            await supabase.from('clientes').update({
              limite_credito: novoLimite,
              saldo_devedor_fiado: novoSaldo
            })
            .eq('id', clienteSelecionado.id)
            .eq('loja_id', lojaId);

            await supabase.from('movimentacoes_saldo_cliente').insert([{
              loja_id: lojaId,
              cliente_id: clienteSelecionado.id,
              tipo: diferencaFiado > 0 ? 'debito_venda' : 'credito_pagamento',
              valor: Math.abs(diferencaFiado),
              saldo_anterior: saldoAtual,
              saldo_posterior: novoSaldo,
              observacao: diferencaFiado > 0
                ? `Faturamento Fiado via PDV - Pedido #${pedidoGravado.numero_pedido}`
                : `Ajuste Fiado - Pedido #${pedidoGravado.numero_pedido}`,
              usuario_id: vendedorIdSanitizado || null
            }]);
          } catch (errCli: any) {
            logger.warn('VendaService', 'saldo_devedor', `Aviso ao atualizar saldo do cliente: ${errCli?.message || errCli}`, { loja_id: lojaId });
          }
        })();
        promessasPosVenda.push(taskFiado);
      }

      // Lançamento e débito na Caderneta de Mercadinho
      if (valorCadernetaTotal > 0) {
        const taskCaderneta = (async () => {
          try {
            const { CadernetaService } = await import('./cadernetaService');
            await CadernetaService.registrarCompraCaderneta({
              lojaId,
              clienteId: clienteSelecionado.id,
              pedidoId,
              valor: valorCadernetaTotal,
              usuarioId: vendedorIdSanitizado || undefined,
              numeroPedido: pedidoGravado.numero_pedido
            });
          } catch (errCad: any) {
            logger.error('VendaService', 'caderneta_registro', errCad, { loja_id: lojaId });
          }
        })();
        promessasPosVenda.push(taskCaderneta);
      }
    }

    // 4c. Registro na sessão de caixa ativa se houver pagamentos em dinheiro/pix/cartão
    const pagamentosCaixa = linhasAtivas.filter(l => l.forma_tipo !== 'fiado' && l.forma_tipo !== 'caderneta' && Number(l.valor) > 0);
    if (pagamentosCaixa.length > 0) {
      const taskCaixa = (async () => {
        try {
          await caixaService.registrarVendaPedido({
            lojaId,
            pedido: pedidoGravado,
            pagamentos: pagamentosCaixa.map(l => ({
              forma_nome: l.forma_nome,
              forma_tipo: l.forma_tipo,
              valor: Number(l.valor)
            })),
            usuarioId: usuarioId || '',
            dataPagamentoIso: dataIsoFinal
          });
        } catch (errCaixa: any) {
          logger.warn('VendaService', 'sessao_caixa', `Aviso ao registrar movimentação na sessão de caixa: ${errCaixa?.message || errCaixa}`, { loja_id: lojaId });
        }
      })();
      promessasPosVenda.push(taskCaixa);
    }

    // 4d. Auditoria no historico_pedidos (Executado assincronamente em background sem travar retorno da tela)
    const taskAuditoria = (async () => {
      try {
        await supabase.from('historico_pedidos').insert({
          loja_id: lojaId,
          pedido_id: pedidoId,
          usuario_id: vendedorIdSanitizado || null,
          tipo_evento: pedidoEmEdicao ? 'edicao_pdv' : 'criacao',
          status_anterior: pedidoEmEdicao?.status || null,
          status_novo: statusFinal,
          descricao: pedidoEmEdicao
            ? (valorFiadoTotal > 0 ? 'Venda com parcela Fiado concluída no PDV' : 'Conclusão de pagamento no PDV')
            : (valorFiadoTotal > 0 ? 'Venda realizada no PDV com parcela a prazo (Fiado)' : 'Venda finalizada no PDV')
        });
      } catch (errAudit: any) {
        logger.warn('VendaService', 'historico_pedidos', `Falha não-bloqueante ao registrar histórico: ${errAudit?.message || errAudit}`, { loja_id: lojaId });
      }
    })();
    // Background task: não bloqueia resposta central
    taskAuditoria.catch(() => {});

    // 4e. Baixa idempotente de estoque (aguardada em promessasPosVenda para evitar perda ao recarregar/fechar aba)
    if (STATUS_QUE_BAIXAM_ESTOQUE.includes(statusFinal)) {
      const taskEstoque = (async () => {
        try {
          const resEstoque = await EstoquePedidoService.baixarEstoquePedido({
            pedidoId,
            lojaId,
            usuarioId,
            itens: itensFormatados as any
          });
          if (resEstoque.estoqueBaixado) {
            estoqueBaixadoFlag = true;
          }

          // 4f. Sincronização assíncrona de estoque com Mercado Livre/Shopee para produtos vendidos
          if (resEstoque.estoqueBaixado && itens && itens.length > 0) {
            const produtosIdsUnicos = Array.from(new Set(itens.map((i) => i.produto?.id).filter(Boolean)));
            for (const pId of produtosIdsUnicos) {
              mercadoLivreService.sincronizarEstoqueProduto(lojaId, pId).catch(() => {});
              shopeeService.sincronizarEstoqueProduto(lojaId, pId).catch(() => {});
            }
          }
        } catch (errEst: any) {
          logger.warn('VendaService', 'baixa_estoque', `Falha não-bloqueante ao processar baixa de estoque: ${errEst?.message || errEst}`, { loja_id: lojaId });
        }
      })();
      promessasPosVenda.push(taskEstoque);
    }

    // Aguardar conclusão concorrente apenas das tarefas centrais (Entrega, Fiado/Caderneta, Caixa)
    await Promise.allSettled(promessasPosVenda);

    try {
      dashboardJevService.invalidarCache(lojaId);
    } catch {}

    const pedidoCompleto: Pedido & { _avisoAgendamento?: string } = {
      ...pedidoGravado,
      estoque_baixado: estoqueBaixadoFlag,
      cliente: clienteSelecionado,
      vendedor: usuario,
      itens: itensFormatados as any,
      pagamentos: pagamentosFormatados as any,
      pedido_entrega: entregaGravada || (pedidoEntrega ? {
        ...pedidoEntrega,
        pedido_id: pedidoId,
        valor_frete: taxaEntrega
      } as any : null),
      ...(avisoAgendamento ? { _avisoAgendamento: avisoAgendamento } : {})
    };

    return pedidoCompleto;
  }
}
