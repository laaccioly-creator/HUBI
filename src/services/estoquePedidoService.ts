import { supabase } from '../lib/supabase';
import { ItemPedido, TipoMovimentacaoEstoque } from '../types';
import { logger } from './loggerService';

/**
 * Status operacionais e concluídos que demandam consumo/baixa de estoque físico
 */
export const STATUS_QUE_BAIXAM_ESTOQUE = [
  'confirmado',
  'em_separacao',
  'em_expedicao',
  'aguardando_envio',
  'enviado',
  'pronto_para_retirar',
  'entregue',
  'concluido'
];

export interface ProcessamentoEstoqueResultado {
  estoqueBaixado: boolean;
  movimentou: boolean;
  mensagem?: string;
}

export interface ItemExpandidoEstoque {
  produto_id: string;
  variacao_id: string | null;
  quantidade: number;
  ehComponenteCombo: boolean;
  produtoComboNome?: string;
}

/**
 * Expande itens vendidos para movimentação física real de estoque:
 * - Ignora itens cujo `tipo_item === 'servico'`
 * - Para Kits de Produtos (`eh_combo === true` com filhos em `itens_combo`),
 *   converte cada unidade vendida nos componentes filhos proporcionais (`qtd_kit * qtd_vendida`).
 */
export function expandirItensParaMovimentacaoEstoque(params: {
  itens: Array<{
    produto_id: string;
    variacao_id?: string | null;
    quantidade: number;
    nome_produto?: string;
  }>;
  produtosMeta: Map<string, { tipo_item?: string | null; eh_combo?: boolean | null; nome?: string | null }>;
  itensComboPorPai: Map<
    string,
    Array<{ produto_filho_id: string; variacao_filho_id?: string | null; quantidade: number }>
  >;
}): ItemExpandidoEstoque[] {
  const { itens, produtosMeta, itensComboPorPai } = params;
  const resultado: ItemExpandidoEstoque[] = [];

  for (const item of itens) {
    const qtdVenda = Number(item.quantidade || 0);
    if (qtdVenda <= 0 || !item.produto_id) continue;

    const meta = produtosMeta.get(item.produto_id);
    if (meta?.tipo_item === 'servico') {
      continue;
    }

    const componentes = itensComboPorPai.get(item.produto_id);
    if (meta?.eh_combo && componentes && componentes.length > 0) {
      for (const comp of componentes) {
        const metaFilho = produtosMeta.get(comp.produto_filho_id);
        if (metaFilho?.tipo_item === 'servico') continue;
        const qtdComponente = Number((Math.max(0, Number(comp.quantidade || 1)) * qtdVenda).toFixed(3));
        if (qtdComponente <= 0 || !comp.produto_filho_id) continue;
        resultado.push({
          produto_id: comp.produto_filho_id,
          variacao_id: comp.variacao_filho_id || null,
          quantidade: qtdComponente,
          ehComponenteCombo: true,
          produtoComboNome: item.nome_produto || meta?.nome || 'Kit/Combo'
        });
      }
      continue;
    }

    resultado.push({
      produto_id: item.produto_id,
      variacao_id: item.variacao_id || null,
      quantidade: qtdVenda,
      ehComponenteCombo: false
    });
  }

  return resultado;
}

async function prepararItensExpandidosLoja(
  lojaId: string,
  itens: ItemPedido[]
): Promise<ItemExpandidoEstoque[]> {
  const produtoIds = Array.from(new Set(itens.map((i) => i.produto_id).filter(Boolean)));
  if (produtoIds.length === 0) return [];

  const { data: prodsData } = await supabase
    .from('produtos')
    .select('id, tipo_item, eh_combo, nome')
    .eq('loja_id', lojaId)
    .in('id', produtoIds);

  const produtosMeta = new Map<string, { tipo_item?: string | null; eh_combo?: boolean | null; nome?: string | null }>();
  const comboIds: string[] = [];
  for (const p of (prodsData || []) as Array<{ id: string; tipo_item?: string | null; eh_combo?: boolean | null; nome?: string | null }>) {
    produtosMeta.set(p.id, p);
    if (p.eh_combo && p.tipo_item !== 'servico') {
      comboIds.push(p.id);
    }
  }

  const itensComboPorPai = new Map<
    string,
    Array<{ produto_filho_id: string; variacao_filho_id?: string | null; quantidade: number }>
  >();

  if (comboIds.length > 0) {
    const { data: combosData } = await supabase
      .from('itens_combo')
      .select('produto_combo_id, produto_filho_id, variacao_filho_id, quantidade')
      .eq('loja_id', lojaId)
      .in('produto_combo_id', comboIds);

    const filhosIdsExtra: string[] = [];
    for (const c of (combosData || []) as Array<{
      produto_combo_id: string;
      produto_filho_id: string;
      variacao_filho_id?: string | null;
      quantidade: number;
    }>) {
      const arr = itensComboPorPai.get(c.produto_combo_id) || [];
      arr.push({
        produto_filho_id: c.produto_filho_id,
        variacao_filho_id: c.variacao_filho_id || null,
        quantidade: Number(c.quantidade || 1)
      });
      itensComboPorPai.set(c.produto_combo_id, arr);
      if (!produtosMeta.has(c.produto_filho_id)) {
        filhosIdsExtra.push(c.produto_filho_id);
      }
    }

    if (filhosIdsExtra.length > 0) {
      const { data: filhosMeta } = await supabase
        .from('produtos')
        .select('id, tipo_item, eh_combo, nome')
        .eq('loja_id', lojaId)
        .in('id', Array.from(new Set(filhosIdsExtra)));
      for (const fm of (filhosMeta || []) as Array<{ id: string; tipo_item?: string | null; eh_combo?: boolean | null; nome?: string | null }>) {
        produtosMeta.set(fm.id, fm);
      }
    }
  }

  return expandirItensParaMovimentacaoEstoque({
    itens: itens.map((it) => ({
      produto_id: it.produto_id,
      variacao_id: it.variacao_id || null,
      quantidade: Number(it.quantidade || 0),
      nome_produto: it.nome_produto
    })),
    produtosMeta,
    itensComboPorPai
  });
}

interface RegistroMovimentacaoEstoqueInsert {
  loja_id: string;
  produto_id: string;
  variacao_id: string | null;
  pedido_id: string;
  usuario_id: string | null;
  tipo_movimentacao: TipoMovimentacaoEstoque;
  quantidade: number;
  saldo_anterior: number;
  saldo_posterior: number;
  motivo: string;
  criado_em: string;
}

const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizarUuid(valor?: string | null): string | null {
  if (!valor) return null;
  const limpo = String(valor).trim();
  return REGEX_UUID.test(limpo) ? limpo : null;
}

function chaveItemMovimentacao(produtoId: string, variacaoId?: string | null): string {
  return `${produtoId}|${variacaoId || ''}`;
}

/**
 * Filtra registros que já possuem movimentação equivalente ativa no banco para o mesmo pedido,
 * evitando duplicidade caso a baixa ou estorno seja chamado mais de uma vez.
 * - `saida_venda`: ignora apenas se o banco já tiver `saidas > estornos` para `(produto_id, variacao_id)`.
 * - `entrada_estorno_cancelamento`: ignora apenas se `saidas > 0 && estornos >= saidas` no banco
 *   (preserva estornos de pedidos legados sem registro prévio de saída).
 */
async function filtrarMovimentacoesNaoDuplicadas(
  lojaId: string,
  pedidoId: string,
  logs: RegistroMovimentacaoEstoqueInsert[]
): Promise<RegistroMovimentacaoEstoqueInsert[]> {
  if (!logs || logs.length === 0) return [];

  try {
    const { data: existentes, error } = await supabase
      .from('movimentacoes_estoque')
      .select('produto_id, variacao_id, tipo_movimentacao')
      .eq('loja_id', lojaId)
      .eq('pedido_id', pedidoId)
      .in('tipo_movimentacao', ['saida_venda', 'entrada_estorno_cancelamento']);

    if (error || !Array.isArray(existentes) || existentes.length === 0) {
      if (error) {
        logger.warn(
          'EstoquePedidoService',
          'deduplicar_movimentacoes_select',
          `Aviso ao consultar movimentacoes_estoque existentes do pedido ${pedidoId}: ${error.message || error.code}`,
          { loja_id: lojaId, codigo_erro: error.code ?? null }
        );
      }
      return logs;
    }

    const balanco = new Map<string, { saidas: number; estornos: number }>();
    for (const row of existentes as Array<{
      produto_id: string;
      variacao_id?: string | null;
      tipo_movimentacao: string;
    }>) {
      const chave = chaveItemMovimentacao(row.produto_id, row.variacao_id);
      const atual = balanco.get(chave) || { saidas: 0, estornos: 0 };
      if (row.tipo_movimentacao === 'saida_venda') atual.saidas += 1;
      if (row.tipo_movimentacao === 'entrada_estorno_cancelamento') atual.estornos += 1;
      balanco.set(chave, atual);
    }

    return logs.filter((log) => {
      const chave = chaveItemMovimentacao(log.produto_id, log.variacao_id);
      const reg = balanco.get(chave);
      if (!reg) return true;
      if (log.tipo_movimentacao === 'saida_venda') {
        return reg.saidas <= reg.estornos;
      }
      if (log.tipo_movimentacao === 'entrada_estorno_cancelamento') {
        if (reg.saidas === 0) return true;
        return reg.estornos < reg.saidas;
      }
      return true;
    });
  } catch (errDedup) {
    logger.warn(
      'EstoquePedidoService',
      'deduplicar_movimentacoes_excecao',
      `Exceção ao deduplicar movimentações do pedido ${pedidoId}.`,
      { loja_id: lojaId }
    );
    return logs;
  }
}

/**
 * Persiste registros de auditoria na tabela `public.movimentacoes_estoque`,
 * com deduplicação idempotente, fallback granular para FK (`23503`) e log real em `sistema_logs`.
 */
async function inserirMovimentacoesAuditoria(
  lojaId: string,
  pedidoId: string,
  logs: RegistroMovimentacaoEstoqueInsert[]
): Promise<boolean> {
  if (!logs || logs.length === 0) return true;
  try {
    const logsFiltrados = await filtrarMovimentacoesNaoDuplicadas(lojaId, pedidoId, logs);
    if (logsFiltrados.length === 0) return true;

    const { error } = await supabase.from('movimentacoes_estoque').insert(logsFiltrados);
    if (!error) return true;

    // Fallback 1: retry em lote sem usuario_id (caso usuario_id não exista em usuarios_loja)
    if (error.code === '23503') {
      const logsSemUsuario = logsFiltrados.map((l) => ({ ...l, usuario_id: null }));
      const { error: errRetry } = await supabase
        .from('movimentacoes_estoque')
        .insert(logsSemUsuario);
      if (!errRetry) return true;

      // Fallback 2: inserção unitária para não perder itens íntegros por causa de 1 variação/FK inválida
      let houveFalhaIndividual = false;
      for (const itemLog of logsSemUsuario) {
        const { error: errItem } = await supabase
          .from('movimentacoes_estoque')
          .insert(itemLog);
        if (!errItem) continue;

        if (errItem.code === '23503' && itemLog.variacao_id) {
          const { error: errSemVar } = await supabase
            .from('movimentacoes_estoque')
            .insert({ ...itemLog, variacao_id: null });
          if (!errSemVar) continue;
          houveFalhaIndividual = true;
          logger.error('EstoquePedidoService', 'inserir_movimentacoes_estoque_item', errSemVar, {
            loja_id: lojaId,
            codigo_erro: errSemVar.code ?? '23503',
          });
        } else {
          houveFalhaIndividual = true;
          logger.error('EstoquePedidoService', 'inserir_movimentacoes_estoque_item', errItem, {
            loja_id: lojaId,
            codigo_erro: errItem.code ?? null,
          });
        }
      }
      return !houveFalhaIndividual;
    }

    console.warn(
      '[EstoquePedidoService] Aviso ao registrar movimentacoes_estoque:',
      error.message || error.code
    );
    logger.error('EstoquePedidoService', 'inserir_movimentacoes_estoque', error, {
      loja_id: lojaId,
      codigo_erro: error.code ?? null,
    });
    return false;
  } catch (errLog) {
    console.warn('[EstoquePedidoService] Exceção ao registrar movimentacoes_estoque:', errLog);
    logger.error('EstoquePedidoService', 'inserir_movimentacoes_estoque_excecao', errLog, {
      loja_id: lojaId,
    });
    return false;
  }
}

/**
 * Serviço responsável pela gestão estritamente idempotente de estoque de pedidos.
 * Garante que:
 * 1. A baixa de estoque ocorra apenas 1 vez por pedido (flag `estoque_baixado`).
 * 2. O estorno ocorra apenas se o estoque tiver sido previamente baixado.
 * 3. Movimentações analíticas fiquem registradas em `movimentacoes_estoque`.
 */
export class EstoquePedidoService {
  /**
   * Indica se o status informado demanda baixa física de estoque.
   */
  static statusConsomeEstoque(status?: string | null): boolean {
    return Boolean(status && STATUS_QUE_BAIXAM_ESTOQUE.includes(status));
  }

  /**
   * Executa a baixa idempotente de estoque para um pedido.
   * Só efetua a saída se `pedido.estoque_baixado !== true`.
   */
  static async baixarEstoquePedido(params: {
    pedidoId: string;
    lojaId: string;
    usuarioId?: string | null;
    itens?: ItemPedido[];
  }): Promise<ProcessamentoEstoqueResultado> {
    const { pedidoId, lojaId } = params;
    const usuarioIdValido = sanitizarUuid(params.usuarioId);

    // 1. Consultar estado mais recente do pedido no banco de dados
    const { data: pedidoDb, error: errPed } = await supabase
      .from('pedidos')
      .select('id, loja_id, numero_pedido, origem, estoque_baixado, status')
      .eq('id', pedidoId)
      .eq('loja_id', lojaId)
      .single();

    if (errPed || !pedidoDb) {
      console.warn('[EstoquePedidoService] Pedido não encontrado para baixa de estoque:', errPed);
      return { estoqueBaixado: false, movimentou: false, mensagem: 'Pedido não encontrado' };
    }

    // Se já foi baixado, operação é idempotente (ignora sem erro)
    if (pedidoDb.estoque_baixado === true) {
      return { estoqueBaixado: true, movimentou: false, mensagem: 'Estoque já baixado anteriormente' };
    }

    // 2. Carregar itens do pedido caso não fornecidos (antes da trava atômica para não travar em caso de erro de leitura)
    let itensParaBaixar = params.itens;
    if (!itensParaBaixar || itensParaBaixar.length === 0) {
      const { data: itensDb, error: errItens } = await supabase
        .from('itens_pedido')
        .select('*')
        .eq('pedido_id', pedidoId)
        .eq('loja_id', lojaId);

      if (errItens) {
        console.warn('[EstoquePedidoService] Erro ao carregar itens_pedido para baixa:', errItens.message);
        return {
          estoqueBaixado: false,
          movimentou: false,
          mensagem: 'Não foi possível carregar os itens do pedido para baixa de estoque'
        };
      }

      itensParaBaixar = (itensDb || []) as ItemPedido[];
    }

    const dataIso = new Date().toISOString();

    // 3. Trava atômica (claim) contra corrida / dupla baixa simultânea
    const { data: claimRows, error: errClaim } = await supabase
      .from('pedidos')
      .update({ estoque_baixado: true, atualizado_em: dataIso })
      .eq('id', pedidoId)
      .eq('loja_id', lojaId)
      .not('estoque_baixado', 'is', true)
      .select('id');

    if (errClaim) {
      console.warn('[EstoquePedidoService] Erro ao travar baixa de estoque do pedido:', errClaim.message);
      return { estoqueBaixado: false, movimentou: false, mensagem: 'Falha ao travar baixa de estoque do pedido' };
    }

    if (!claimRows || claimRows.length === 0) {
      return { estoqueBaixado: true, movimentou: false, mensagem: 'Estoque já baixado anteriormente' };
    }

    if (!itensParaBaixar || itensParaBaixar.length === 0) {
      return { estoqueBaixado: true, movimentou: false, mensagem: 'Pedido sem itens para baixar' };
    }

    const numeroPedidoRef =
      pedidoDb.numero_pedido != null ? `#${pedidoDb.numero_pedido}` : `#${pedidoId.slice(0, 6)}`;

    // 4. Expandir Kits/Combos para componentes filhos e processar decremento sequencialmente (evita race condition em componentes repetidos)
    const itensExpandidos = await prepararItensExpandidosLoja(lojaId, itensParaBaixar);
    const logsMovimentacao: RegistroMovimentacaoEstoqueInsert[] = [];

    for (const item of itensExpandidos) {
      const qtdVenda = Number(item.quantidade) || 0;
      if (qtdVenda <= 0 || !item.produto_id) continue;
      const motivoSaida = item.ehComponenteCombo
        ? `Saída por venda de Kit/Combo (${item.produtoComboNome || 'Combo'}) - Pedido ${numeroPedidoRef}`
        : `Saída por venda - Pedido ${numeroPedidoRef}`;

      try {
        if (item.variacao_id) {
          const { data: varDb } = await supabase
            .from('variacoes_produto')
            .select('id, produto_id, quantidade_estoque')
            .eq('id', item.variacao_id)
            .eq('loja_id', lojaId)
            .single();

          if (varDb) {
            const saldoAnteriorVar = Number(varDb.quantidade_estoque || 0);
            const saldoPosteriorVar = saldoAnteriorVar - qtdVenda;

            const { error: errUpdVar } = await supabase
              .from('variacoes_produto')
              .update({ quantidade_estoque: saldoPosteriorVar })
              .eq('id', item.variacao_id)
              .eq('loja_id', lojaId);

            if (errUpdVar) {
              console.warn(`[EstoquePedidoService] Erro ao atualizar variação ${item.variacao_id}:`, errUpdVar.message);
              continue;
            }

            const { data: todasVars } = await supabase
              .from('variacoes_produto')
              .select('quantidade_estoque')
              .eq('produto_id', item.produto_id)
              .eq('loja_id', lojaId);

            const saldoConsolidadoPai = (todasVars || []).reduce(
              (acc, v) => acc + Number(v.quantidade_estoque || 0),
              0
            );

            await supabase
              .from('produtos')
              .update({
                quantidade_estoque: saldoConsolidadoPai,
                atualizado_em: dataIso
              })
              .eq('id', item.produto_id)
              .eq('loja_id', lojaId);

            logsMovimentacao.push({
              loja_id: lojaId,
              produto_id: item.produto_id,
              variacao_id: item.variacao_id,
              pedido_id: pedidoId,
              usuario_id: usuarioIdValido,
              tipo_movimentacao: 'saida_venda',
              quantidade: qtdVenda,
              saldo_anterior: saldoAnteriorVar,
              saldo_posterior: saldoPosteriorVar,
              motivo: motivoSaida,
              criado_em: dataIso
            });
          }
        } else {
          const { data: prodDb } = await supabase
            .from('produtos')
            .select('id, quantidade_estoque')
            .eq('id', item.produto_id)
            .eq('loja_id', lojaId)
            .single();

          if (prodDb) {
            const saldoAnterior = Number(prodDb.quantidade_estoque || 0);
            const saldoPosterior = saldoAnterior - qtdVenda;

            const { error: errUpdProd } = await supabase
              .from('produtos')
              .update({
                quantidade_estoque: saldoPosterior,
                atualizado_em: dataIso
              })
              .eq('id', item.produto_id)
              .eq('loja_id', lojaId);

            if (errUpdProd) {
              console.warn(`[EstoquePedidoService] Erro ao atualizar produto ${item.produto_id}:`, errUpdProd.message);
              continue;
            }

            logsMovimentacao.push({
              loja_id: lojaId,
              produto_id: item.produto_id,
              variacao_id: null,
              pedido_id: pedidoId,
              usuario_id: usuarioIdValido,
              tipo_movimentacao: 'saida_venda',
              quantidade: qtdVenda,
              saldo_anterior: saldoAnterior,
              saldo_posterior: saldoPosterior,
              motivo: motivoSaida,
              criado_em: dataIso
            });
          }
        }
      } catch (errItem) {
        console.warn(`[EstoquePedidoService] Erro ao abater estoque do produto ${item.produto_id}:`, errItem);
      }
    }

    // 5. Inserir logs obrigatórios de auditoria em public.movimentacoes_estoque
    if (logsMovimentacao.length > 0) {
      await inserirMovimentacoesAuditoria(lojaId, pedidoId, logsMovimentacao);
    }

    return {
      estoqueBaixado: true,
      movimentou: logsMovimentacao.length > 0,
      mensagem: 'Baixa de estoque realizada com sucesso'
    };
  }

  /**
   * Executa o estorno idempotente de estoque quando um pedido é cancelado.
   * Só efetua a devolução se `pedido.estoque_baixado === true`.
   */
  static async estornarEstoquePedido(params: {
    pedidoId: string;
    lojaId: string;
    usuarioId?: string | null;
    itens?: ItemPedido[];
  }): Promise<ProcessamentoEstoqueResultado> {
    const { pedidoId, lojaId } = params;
    const usuarioIdValido = sanitizarUuid(params.usuarioId);

    // 1. Consultar estado no banco de dados
    const { data: pedidoDb, error: errPed } = await supabase
      .from('pedidos')
      .select('id, loja_id, numero_pedido, origem, estoque_baixado, status')
      .eq('id', pedidoId)
      .eq('loja_id', lojaId)
      .single();

    if (errPed || !pedidoDb) {
      console.warn('[EstoquePedidoService] Pedido não encontrado para estorno:', errPed);
      return { estoqueBaixado: false, movimentou: false, mensagem: 'Pedido não encontrado' };
    }

    // Se NÃO teve estoque baixado, nada a estornar (idempotente)
    if (pedidoDb.estoque_baixado !== true) {
      return { estoqueBaixado: false, movimentou: false, mensagem: 'Pedido não possuía baixa de estoque a estornar' };
    }

    // 2. Carregar itens do pedido antes da trava atômica
    let itensParaEstornar = params.itens;
    if (!itensParaEstornar || itensParaEstornar.length === 0) {
      const { data: itensDb, error: errItens } = await supabase
        .from('itens_pedido')
        .select('*')
        .eq('pedido_id', pedidoId)
        .eq('loja_id', lojaId);

      if (errItens) {
        console.warn('[EstoquePedidoService] Erro ao carregar itens_pedido para estorno:', errItens.message);
        return {
          estoqueBaixado: true,
          movimentou: false,
          mensagem: 'Não foi possível carregar os itens do pedido para estorno de estoque'
        };
      }

      itensParaEstornar = (itensDb || []) as ItemPedido[];
    }

    const dataIso = new Date().toISOString();

    // 3. Trava atômica (claim) contra corrida / duplo estorno simultâneo
    const { data: claimEstornoRows, error: errClaimEstorno } = await supabase
      .from('pedidos')
      .update({ estoque_baixado: false, atualizado_em: dataIso })
      .eq('id', pedidoId)
      .eq('loja_id', lojaId)
      .eq('estoque_baixado', true)
      .select('id');

    if (errClaimEstorno) {
      console.warn('[EstoquePedidoService] Erro ao travar estorno de estoque do pedido:', errClaimEstorno.message);
      return { estoqueBaixado: true, movimentou: false, mensagem: 'Falha ao travar estorno de estoque do pedido' };
    }

    if (!claimEstornoRows || claimEstornoRows.length === 0) {
      return { estoqueBaixado: false, movimentou: false, mensagem: 'Pedido não possuía baixa de estoque a estornar' };
    }

    const numeroPedidoRef =
      pedidoDb.numero_pedido != null ? `#${pedidoDb.numero_pedido}` : `#${pedidoId.slice(0, 6)}`;
    const itensExpandidosEstorno = await prepararItensExpandidosLoja(lojaId, itensParaEstornar || []);
    const logsMovimentacao: RegistroMovimentacaoEstoqueInsert[] = [];

    // 4. Devolver quantidades aos produtos, variações e componentes de Kits/Combos
    for (const item of itensExpandidosEstorno) {
      const qtdEstorno = Number(item.quantidade) || 0;
      if (qtdEstorno <= 0 || !item.produto_id) continue;
      const motivoEstorno = item.ehComponenteCombo
        ? `Estorno por cancelamento de Kit/Combo (${item.produtoComboNome || 'Combo'}) - Pedido ${numeroPedidoRef}`
        : `Estorno por cancelamento - Pedido ${numeroPedidoRef}`;

      try {
        if (item.variacao_id) {
          const { data: varDb } = await supabase
            .from('variacoes_produto')
            .select('id, produto_id, quantidade_estoque')
            .eq('id', item.variacao_id)
            .eq('loja_id', lojaId)
            .single();

          if (varDb) {
            const saldoAnteriorVar = Number(varDb.quantidade_estoque || 0);
            const saldoPosteriorVar = saldoAnteriorVar + qtdEstorno;

            const { error: errUpdVar } = await supabase
              .from('variacoes_produto')
              .update({ quantidade_estoque: saldoPosteriorVar })
              .eq('id', item.variacao_id)
              .eq('loja_id', lojaId);

            if (errUpdVar) {
              console.warn(`[EstoquePedidoService] Erro ao estornar variação ${item.variacao_id}:`, errUpdVar.message);
              continue;
            }

            // Recalcular saldo total do produto pai
            const { data: todasVars } = await supabase
              .from('variacoes_produto')
              .select('quantidade_estoque')
              .eq('produto_id', item.produto_id)
              .eq('loja_id', lojaId);

            const saldoConsolidadoPai = (todasVars || []).reduce(
              (acc, v) => acc + Number(v.quantidade_estoque || 0),
              0
            );

            await supabase
              .from('produtos')
              .update({
                quantidade_estoque: saldoConsolidadoPai,
                atualizado_em: dataIso
              })
              .eq('id', item.produto_id)
              .eq('loja_id', lojaId);

            logsMovimentacao.push({
              loja_id: lojaId,
              produto_id: item.produto_id,
              variacao_id: item.variacao_id,
              pedido_id: pedidoId,
              usuario_id: usuarioIdValido,
              tipo_movimentacao: 'entrada_estorno_cancelamento',
              quantidade: qtdEstorno,
              saldo_anterior: saldoAnteriorVar,
              saldo_posterior: saldoPosteriorVar,
              motivo: motivoEstorno,
              criado_em: dataIso
            });
          }
        } else {
          // Produto simples
          const { data: prodDb } = await supabase
            .from('produtos')
            .select('id, quantidade_estoque')
            .eq('id', item.produto_id)
            .eq('loja_id', lojaId)
            .single();

          if (prodDb) {
            const saldoAnterior = Number(prodDb.quantidade_estoque || 0);
            const saldoPosterior = saldoAnterior + qtdEstorno;

            const { error: errUpdProd } = await supabase
              .from('produtos')
              .update({
                quantidade_estoque: saldoPosterior,
                atualizado_em: dataIso
              })
              .eq('id', item.produto_id)
              .eq('loja_id', lojaId);

            if (errUpdProd) {
              console.warn(`[EstoquePedidoService] Erro ao estornar produto ${item.produto_id}:`, errUpdProd.message);
              continue;
            }

            logsMovimentacao.push({
              loja_id: lojaId,
              produto_id: item.produto_id,
              variacao_id: null,
              pedido_id: pedidoId,
              usuario_id: usuarioIdValido,
              tipo_movimentacao: 'entrada_estorno_cancelamento',
              quantidade: qtdEstorno,
              saldo_anterior: saldoAnterior,
              saldo_posterior: saldoPosterior,
              motivo: motivoEstorno,
              criado_em: dataIso
            });
          }
        }
      } catch (errItem) {
        console.warn(`[EstoquePedidoService] Erro ao estornar produto ${item.produto_id}:`, errItem);
      }
    }

    // 5. Inserir logs analíticos obrigatórios
    if (logsMovimentacao.length > 0) {
      await inserirMovimentacoesAuditoria(lojaId, pedidoId, logsMovimentacao);
    }

    return {
      estoqueBaixado: false,
      movimentou: logsMovimentacao.length > 0,
      mensagem: 'Estorno de estoque realizado com sucesso'
    };
  }
}
