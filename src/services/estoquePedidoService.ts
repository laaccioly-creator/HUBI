import { supabase } from '../lib/supabase';
import { ItemPedido, Pedido } from '../types';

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

/**
 * Serviço responsável pela gestão estritamente idempotente de estoque de pedidos.
 * Garante que:
 * 1. A baixa de estoque ocorra apenas 1 vez por pedido (flag `estoque_baixado`).
 * 2. O estorno ocorra apenas se o estoque tiver sido previamente baixado.
 * 3. Movimentações analíticas fiquem registradas em `movimentacoes_estoque`.
 */
export class EstoquePedidoService {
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
    const { pedidoId, lojaId, usuarioId } = params;

    // 1. Consultar estado atômico mais recente do pedido no banco de dados
    const { data: pedidoDb, error: errPed } = await supabase
      .from('pedidos')
      .select('id, loja_id, estoque_baixado, status')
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

    // 2. Carregar itens do pedido caso não fornecidos
    let itensParaBaixar = params.itens;
    if (!itensParaBaixar || itensParaBaixar.length === 0) {
      const { data: itensDb } = await supabase
        .from('itens_pedido')
        .select('*')
        .eq('pedido_id', pedidoId)
        .eq('loja_id', lojaId);

      itensParaBaixar = (itensDb || []) as ItemPedido[];
    }

    if (!itensParaBaixar || itensParaBaixar.length === 0) {
      // Sem itens, apenas marca como baixado para evitar retrabalho
      await supabase
        .from('pedidos')
        .update({ estoque_baixado: true, atualizado_em: new Date().toISOString() })
        .eq('id', pedidoId)
        .eq('loja_id', lojaId);
      return { estoqueBaixado: true, movimentou: false, mensagem: 'Pedido sem itens para baixar' };
    }

    // 3. Expandir Kits/Combos para componentes filhos e processar decremento sequencialmente (evita race condition em componentes repetidos)
    const itensExpandidos = await prepararItensExpandidosLoja(lojaId, itensParaBaixar);
    const dataIso = new Date().toISOString();
    const logsMovimentacao: any[] = [];

    for (const item of itensExpandidos) {
      const qtdVenda = Number(item.quantidade) || 0;
      if (qtdVenda <= 0 || !item.produto_id) continue;
      const motivoSaida = item.ehComponenteCombo
        ? `Saída por venda de Kit/Combo (${item.produtoComboNome || 'Combo'})`
        : 'Saída por venda - Pedido';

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

            await supabase
              .from('variacoes_produto')
              .update({ quantidade_estoque: saldoPosteriorVar })
              .eq('id', item.variacao_id)
              .eq('loja_id', lojaId);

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
              usuario_id: usuarioId || null,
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

            await supabase
              .from('produtos')
              .update({
                quantidade_estoque: saldoPosterior,
                atualizado_em: dataIso
              })
              .eq('id', item.produto_id)
              .eq('loja_id', lojaId);

            logsMovimentacao.push({
              loja_id: lojaId,
              produto_id: item.produto_id,
              variacao_id: null,
              pedido_id: pedidoId,
              usuario_id: usuarioId || null,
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

    // 4. Inserir logs na tabela movimentacoes_estoque (com tratamento seguro se tabela não existir)
    if (logsMovimentacao.length > 0) {
      try {
        await supabase.from('movimentacoes_estoque').insert(logsMovimentacao);
      } catch (errLog) {
        console.warn('[EstoquePedidoService] Aviso ao registrar movimentacoes_estoque:', errLog);
      }
    }

    // 5. Marcar estoque_baixado = true no pedido
    await supabase
      .from('pedidos')
      .update({
        estoque_baixado: true,
        atualizado_em: dataIso
      })
      .eq('id', pedidoId)
      .eq('loja_id', lojaId);

    return { estoqueBaixado: true, movimentou: true, mensagem: 'Baixa de estoque realizada com sucesso' };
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
    const { pedidoId, lojaId, usuarioId } = params;

    // 1. Consultar estado no banco de dados
    const { data: pedidoDb, error: errPed } = await supabase
      .from('pedidos')
      .select('id, loja_id, estoque_baixado, status')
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

    // 2. Carregar itens do pedido
    let itensParaEstornar = params.itens;
    if (!itensParaEstornar || itensParaEstornar.length === 0) {
      const { data: itensDb } = await supabase
        .from('itens_pedido')
        .select('*')
        .eq('pedido_id', pedidoId)
        .eq('loja_id', lojaId);

      itensParaEstornar = (itensDb || []) as ItemPedido[];
    }

    const itensExpandidosEstorno = await prepararItensExpandidosLoja(lojaId, itensParaEstornar || []);
    const dataIso = new Date().toISOString();
    const logsMovimentacao: any[] = [];

    // 3. Devolver quantidades aos produtos, variações e componentes de Kits/Combos
    for (const item of itensExpandidosEstorno) {
      const qtdEstorno = Number(item.quantidade) || 0;
      if (qtdEstorno <= 0 || !item.produto_id) continue;
      const motivoEstorno = item.ehComponenteCombo
        ? `Estorno por cancelamento de Kit/Combo (${item.produtoComboNome || 'Combo'})`
        : 'Estorno por cancelamento do pedido';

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

            await supabase
              .from('variacoes_produto')
              .update({ quantidade_estoque: saldoPosteriorVar })
              .eq('id', item.variacao_id)
              .eq('loja_id', lojaId);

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
              usuario_id: usuarioId || null,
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

            await supabase
              .from('produtos')
              .update({
                quantidade_estoque: saldoPosterior,
                atualizado_em: dataIso
              })
              .eq('id', item.produto_id)
              .eq('loja_id', lojaId);

            logsMovimentacao.push({
              loja_id: lojaId,
              produto_id: item.produto_id,
              variacao_id: null,
              pedido_id: pedidoId,
              usuario_id: usuarioId || null,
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

    // 4. Inserir logs analíticos
    if (logsMovimentacao.length > 0) {
      try {
        await supabase.from('movimentacoes_estoque').insert(logsMovimentacao);
      } catch (errLog) {
        console.warn('[EstoquePedidoService] Aviso ao registrar movimentacoes_estoque no estorno:', errLog);
      }
    }

    // 5. Marcar estoque_baixado = false no pedido
    await supabase
      .from('pedidos')
      .update({
        estoque_baixado: false,
        atualizado_em: dataIso
      })
      .eq('id', pedidoId)
      .eq('loja_id', lojaId);

    return { estoqueBaixado: false, movimentou: true, mensagem: 'Estorno de estoque realizado com sucesso' };
  }
}
