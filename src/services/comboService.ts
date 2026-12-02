// =============================================================================
// SERVIÇO: comboService.ts
// Gestão Unificada de Kits/Combos (Produtos e Serviços) com Herança Automática
// de Profissionais e Sincronização com o Motor de Equipe (servico_etapas_equipe)
// =============================================================================

import { supabase } from '../lib/supabase';
import {
  SELECT_ITEM_COMBO_PUBLICO,
  SELECT_PRODUTO_PUBLICO,
  SELECT_PROFISSIONAL_PUBLICO,
  SELECT_VARIACAO_PUBLICA
} from '../lib/publicSelects';
import { agendamentoService } from './agendamentoService';
import { logger } from './loggerService';
import type {
  Categoria,
  ItemCombo,
  ItemComboInput,
  Produto,
  UsuarioLoja,
  VariacaoProduto
} from '../types';
import type { ServicoEtapaEquipeInput } from '../types/agendamento';

const SELECT_PRODUTO_INTERNO_COMBO =
  'id, loja_id, nome, categoria_id, subcategoria_id, sub_subcategoria_id, tipo_item, eh_combo, exclusivo_combo, preco_custo, preco_venda_varejo, preco_promocional, promocao_ativa, quantidade_estoque, estoque_minimo_alerta, tem_variacoes, rotulo_variacao_1, rotulo_variacao_2, duracao_estimada_minutos, dias_antecedencia_padrao, requer_agendamento, fotos_urls, ativo';

// =============================================================================
// FUNÇÕES PURAS DE CÁLCULO (TESTÁVEIS SEM SUPABASE)
// =============================================================================

/**
 * Calcula o estoque virtual disponível de um Kit de Produtos:
 * MIN(FLOOR(estoque_filho / quantidade_no_kit)) entre todos os componentes.
 */
export function calcularEstoqueVirtualCombo(
  itens: Array<{ quantidade: number; estoqueDisponivel: number }>
): number {
  if (!itens || itens.length === 0) return 0;

  let minimoDisponivel = Infinity;
  for (const item of itens) {
    const qtdNoKit = Number(item.quantidade || 0);
    const estoqueFilho = Number(item.estoqueDisponivel || 0);
    if (qtdNoKit <= 0 || estoqueFilho <= 0) {
      return 0;
    }
    const possiveis = Math.floor(estoqueFilho / qtdNoKit);
    if (possiveis < minimoDisponivel) {
      minimoDisponivel = possiveis;
    }
  }

  return Number.isFinite(minimoDisponivel) ? Math.max(0, minimoDisponivel) : 0;
}

/**
 * Soma custo unitário total e preço avulso de venda dos itens que compõem um Kit/Combo.
 */
export function calcularTotaisComboProduto(
  itens: Array<{ quantidade: number; precoCusto: number; precoVenda: number }>
): { custoTotal: number; precoAvulsoTotal: number } {
  let custoTotal = 0;
  let precoAvulsoTotal = 0;

  for (const item of itens) {
    const qtd = Math.max(0, Number(item.quantidade || 0));
    custoTotal += Math.max(0, Number(item.precoCusto || 0)) * qtd;
    precoAvulsoTotal += Math.max(0, Number(item.precoVenda || 0)) * qtd;
  }

  return {
    custoTotal: Number(custoTotal.toFixed(2)),
    precoAvulsoTotal: Number(precoAvulsoTotal.toFixed(2))
  };
}

/**
 * Duração total de um Combo de Serviços considerando etapas simultâneas e sequenciais:
 * MAX(offset_minutos + duracao_efetiva_minutos).
 */
export function calcularDuracaoTotalComboServicos(
  itens: Array<{ offset_minutos: number; duracao_efetiva_minutos: number }>
): number {
  if (!itens || itens.length === 0) return 0;
  return Math.max(
    ...itens.map(
      (item) =>
        Math.max(0, Number(item.offset_minutos) || 0) +
        Math.max(5, Number(item.duracao_efetiva_minutos) || 30)
    )
  );
}

/**
 * Converte a composição de Serviços Filhos + Profissionais Herdados em etapas
 * compatíveis com `servico_etapas_equipe` / `alocarEquipeParaHorarioCandidato`.
 */
export function montarEtapasEquipeDeComboServicos(
  itens: Array<{
    ordem: number;
    nome_servico: string;
    offset_minutos: number;
    duracao_efetiva_minutos: number;
    dias_antecedencia?: number;
    profissionais_ids: string[];
  }>
): ServicoEtapaEquipeInput[] {
  return [...itens]
    .sort(
      (a, b) =>
        (Number(b.dias_antecedencia || 0) - Number(a.dias_antecedencia || 0)) ||
        a.ordem - b.ordem ||
        a.offset_minutos - b.offset_minutos
    )
    .map((item, idx) => ({
      ordem: idx + 1,
      nome_etapa: (item.nome_servico || '').trim() || `Etapa ${idx + 1}`,
      offset_minutos: Math.max(0, Math.round(Number(item.offset_minutos) || 0)),
      duracao_minutos: Math.max(5, Math.round(Number(item.duracao_efetiva_minutos) || 30)),
      dias_antecedencia: Math.max(0, Math.round(Number(item.dias_antecedencia) || 0)),
      profissionais_ids: Array.from(new Set(item.profissionais_ids.filter(Boolean)))
    }));
}

// =============================================================================
// HELPERS INTERNOS DE CONSULTA
// =============================================================================

async function buscarLinhasItensCombo(
  lojaId: string,
  comboIds: string[]
): Promise<ItemCombo[]> {
  if (!lojaId || comboIds.length === 0) return [];

  const { data, error } = await supabase
    .from('itens_combo')
    .select(SELECT_ITEM_COMBO_PUBLICO)
    .eq('loja_id', lojaId)
    .in('produto_combo_id', comboIds)
    .order('ordem', { ascending: true })
    .order('offset_minutos', { ascending: true });

  if (!error) {
    return (data || []) as ItemCombo[];
  }

  // Fallback seguro caso a migration com ordem/offset ainda não tenha sido aplicada
  const { data: fallbackData, error: fallbackError } = await supabase
    .from('itens_combo')
    .select('id, loja_id, produto_combo_id, produto_filho_id, variacao_filho_id, quantidade, criado_em')
    .eq('loja_id', lojaId)
    .in('produto_combo_id', comboIds)
    .order('criado_em', { ascending: true });

  if (fallbackError) {
    logger.warn('ComboService', 'buscarLinhasItensCombo', `Erro ao consultar itens_combo: ${fallbackError.message}`, {
      loja_id: lojaId
    });
    return [];
  }

  return ((fallbackData || []) as ItemCombo[]).map((row, idx) => ({
    ...row,
    ordem: idx + 1,
    offset_minutos: 0,
    duracao_override_minutos: null
  }));
}

async function hidratarMapaCombos(
  lojaId: string,
  linhas: ItemCombo[],
  publico: boolean
): Promise<Map<string, ItemCombo[]>> {
  const resultado = new Map<string, ItemCombo[]>();
  if (linhas.length === 0) return resultado;

  const filhoIds = Array.from(new Set(linhas.map((l) => l.produto_filho_id).filter(Boolean)));
  const variacaoIds = Array.from(
    new Set(linhas.map((l) => l.variacao_filho_id).filter((v): v is string => Boolean(v)))
  );

  // 1. Buscar produtos filhos (Zero-Trust no catálogo público vs campos completos na retaguarda)
  let prodsData: unknown[] = [];
  if (filhoIds.length > 0) {
    if (publico) {
      const { data } = await supabase
        .from('produtos')
        .select(SELECT_PRODUTO_PUBLICO)
        .eq('loja_id', lojaId)
        .in('id', filhoIds);
      prodsData = data || [];
    } else {
      const { data } = await supabase
        .from('produtos')
        .select(SELECT_PRODUTO_INTERNO_COMBO)
        .eq('loja_id', lojaId)
        .in('id', filhoIds);
      prodsData = data || [];
    }
  }

  const mapaProdutos = new Map<string, Produto>();
  for (const p of (prodsData || []) as unknown as Produto[]) {
    mapaProdutos.set(p.id, p);
  }

  // 2. Buscar variações filhas quando existirem
  const mapaVariacoes = new Map<string, VariacaoProduto>();
  if (variacaoIds.length > 0) {
    const { data: varsData } = await supabase
      .from('variacoes_produto')
      .select(SELECT_VARIACAO_PUBLICA)
      .eq('loja_id', lojaId)
      .in('id', variacaoIds);

    for (const v of (varsData || []) as unknown as VariacaoProduto[]) {
      mapaVariacoes.set(v.id, v);
    }
  }

  // 3. Para filhos do tipo serviço, herdar profissionais habilitados de servico_profissionais
  const servicosFilhoIds = filhoIds.filter((id) => mapaProdutos.get(id)?.tipo_item === 'servico');
  const mapaProfPorServico = new Map<string, UsuarioLoja[]>();

  if (servicosFilhoIds.length > 0) {
    const { data: vinculosData } = await supabase
      .from('servico_profissionais')
      .select('produto_id, usuario_id')
      .eq('loja_id', lojaId)
      .eq('ativo', true)
      .in('produto_id', servicosFilhoIds);

    const vinculos = (vinculosData || []) as Array<{ produto_id: string; usuario_id: string }>;
    const profIds = Array.from(new Set(vinculos.map((v) => v.usuario_id).filter(Boolean)));

    if (profIds.length > 0) {
      const { data: profsData } = await supabase
        .from('usuarios_loja')
        .select(SELECT_PROFISSIONAL_PUBLICO)
        .eq('loja_id', lojaId)
        .eq('ativo', true)
        .eq('presta_servicos', true)
        .in('id', profIds);

      const mapaProfs = new Map<string, UsuarioLoja>();
      for (const u of (profsData || []) as unknown as UsuarioLoja[]) {
        mapaProfs.set(u.id, u);
      }

      for (const vinc of vinculos) {
        const prof = mapaProfs.get(vinc.usuario_id);
        if (!prof) continue;
        const lista = mapaProfPorServico.get(vinc.produto_id) || [];
        if (!lista.some((x) => x.id === prof.id)) {
          lista.push(prof);
          mapaProfPorServico.set(vinc.produto_id, lista);
        }
      }
    }
  }

  for (const linha of linhas) {
    const prodFilho = mapaProdutos.get(linha.produto_filho_id);
    const varFilho = linha.variacao_filho_id ? mapaVariacoes.get(linha.variacao_filho_id) || null : null;
    const itemHidratado: ItemCombo = {
      ...linha,
      quantidade: Number(linha.quantidade || 1),
      ordem: Number(linha.ordem || 1),
      offset_minutos: Number(linha.offset_minutos || 0),
      duracao_override_minutos:
        linha.duracao_override_minutos != null ? Number(linha.duracao_override_minutos) : null,
      dias_antecedencia: Math.max(0, Math.round(Number(linha.dias_antecedencia || 0))),
      produto_filho: prodFilho,
      variacao_filho: varFilho,
      profissionais_herdados: prodFilho?.tipo_item === 'servico'
        ? mapaProfPorServico.get(linha.produto_filho_id) || []
        : undefined
    };

    const lista = resultado.get(linha.produto_combo_id) || [];
    lista.push(itemHidratado);
    resultado.set(linha.produto_combo_id, lista);
  }

  for (const [, lista] of resultado) {
    lista.sort((a, b) => (a.ordem || 1) - (b.ordem || 1) || (a.offset_minutos || 0) - (b.offset_minutos || 0));
  }

  return resultado;
}

// =============================================================================
// SERVIÇO EXPORTADO
// =============================================================================

export const comboService = {
  /**
   * Lista componentes completos de um Kit/Combo específico.
   */
  async listarItensCombo(
    lojaId: string,
    produtoComboId: string,
    opcoes?: { publico?: boolean }
  ): Promise<ItemCombo[]> {
    if (!lojaId || !produtoComboId) return [];
    const linhas = await buscarLinhasItensCombo(lojaId, [produtoComboId]);
    const mapa = await hidratarMapaCombos(lojaId, linhas, Boolean(opcoes?.publico));
    return mapa.get(produtoComboId) || [];
  },

  /**
   * Busca em lote os componentes de múltiplos Kits/Combos (PDV e Catálogo Online).
   */
  async listarItensCombosLoja(
    lojaId: string,
    comboIds?: string[],
    opcoes?: { publico?: boolean }
  ): Promise<Map<string, ItemCombo[]>> {
    if (!lojaId) return new Map();

    let linhas: ItemCombo[] = [];
    if (comboIds && comboIds.length > 0) {
      linhas = await buscarLinhasItensCombo(lojaId, comboIds);
    } else {
      const { data, error } = await supabase
        .from('itens_combo')
        .select(SELECT_ITEM_COMBO_PUBLICO)
        .eq('loja_id', lojaId)
        .order('ordem', { ascending: true })
        .order('offset_minutos', { ascending: true });

      if (!error) {
        linhas = (data || []) as ItemCombo[];
      } else {
        const { data: fallback } = await supabase
          .from('itens_combo')
          .select('id, loja_id, produto_combo_id, produto_filho_id, variacao_filho_id, quantidade, criado_em')
          .eq('loja_id', lojaId);
        linhas = (fallback || []) as ItemCombo[];
      }
    }

    return hidratarMapaCombos(lojaId, linhas, Boolean(opcoes?.publico));
  },

  /**
   * Lista produtos ou serviços ativos não-combo disponíveis para compor um Kit/Combo,
   * já incluindo variações (para produtos) ou mapa de profissionais habilitados (para serviços).
   */
  async listarCatalogoComponentesLoja(
    lojaId: string,
    tipoItem: 'produto' | 'servico',
    excluirProdutoId?: string
  ): Promise<{
    produtos: Produto[];
    profissionaisPorServicoId: Record<string, UsuarioLoja[]>;
    categorias: Categoria[];
  }> {
    if (!lojaId) return { produtos: [], profissionaisPorServicoId: {}, categorias: [] };

    let query = supabase
      .from('produtos')
      .select(
        tipoItem === 'produto'
          ? `${SELECT_PRODUTO_INTERNO_COMBO}, variacoes:variacoes_produto(${SELECT_VARIACAO_PUBLICA})`
          : SELECT_PRODUTO_INTERNO_COMBO
      )
      .eq('loja_id', lojaId)
      .eq('ativo', true)
      .eq('tipo_item', tipoItem)
      .or('eh_combo.is.null,eh_combo.eq.false')
      .order('nome', { ascending: true });

    if (excluirProdutoId) {
      query = query.neq('id', excluirProdutoId);
    }

    const [{ data, error }, { data: catsData }] = await Promise.all([
      query,
      supabase
        .from('categorias')
        .select('id, loja_id, nome, categoria_pai_id, ativo')
        .eq('loja_id', lojaId)
        .eq('ativo', true)
        .order('nome', { ascending: true })
    ]);
    if (error) {
      logger.error('ComboService', 'listarCatalogoComponentesLoja', error, { loja_id: lojaId });
      return { produtos: [], profissionaisPorServicoId: {}, categorias: [] };
    }

    const lista = (data || []) as unknown as Produto[];
    const categorias = (catsData || []) as unknown as Categoria[];
    const profissionaisPorServicoId: Record<string, UsuarioLoja[]> = {};

    if (tipoItem === 'servico' && lista.length > 0) {
      const idsServicos = lista.map((s) => s.id);
      const { data: vinculosData } = await supabase
        .from('servico_profissionais')
        .select('produto_id, usuario_id')
        .eq('loja_id', lojaId)
        .eq('ativo', true)
        .in('produto_id', idsServicos);

      const vinculos = (vinculosData || []) as Array<{ produto_id: string; usuario_id: string }>;
      const profIds = Array.from(new Set(vinculos.map((v) => v.usuario_id).filter(Boolean)));

      if (profIds.length > 0) {
        const { data: profsData } = await supabase
          .from('usuarios_loja')
          .select(SELECT_PROFISSIONAL_PUBLICO)
          .eq('loja_id', lojaId)
          .eq('ativo', true)
          .eq('presta_servicos', true)
          .in('id', profIds)
          .order('nome_completo', { ascending: true });

        const mapaProfs = new Map<string, UsuarioLoja>();
        for (const u of (profsData || []) as unknown as UsuarioLoja[]) {
          mapaProfs.set(u.id, u);
        }

        for (const v of vinculos) {
          const prof = mapaProfs.get(v.usuario_id);
          if (!prof) continue;
          const arr = profissionaisPorServicoId[v.produto_id] || [];
          if (!arr.some((p) => p.id === prof.id)) {
            arr.push(prof);
            profissionaisPorServicoId[v.produto_id] = arr;
          }
        }
      }
    }

    return { produtos: lista, profissionaisPorServicoId, categorias };
  },

  /**
   * Salva a composição completa em `public.itens_combo` e, quando `tipoItem === 'servico'`
   * e `ativoCombo === true`, sincroniza automaticamente `servico_etapas_equipe` +
   * `servico_etapa_profissionais` herdando os colaboradores de cada serviço filho.
   */
  async salvarComposicaoCombo(params: {
    lojaId: string;
    produtoComboId: string;
    tipoItem: 'produto' | 'servico';
    itens: ItemComboInput[];
    ativoCombo?: boolean;
    ehNovoRegistro?: boolean;
  }): Promise<void> {
    const { lojaId, produtoComboId, tipoItem, itens, ativoCombo = true, ehNovoRegistro = false } = params;
    if (!lojaId || !produtoComboId) return;

    if (ehNovoRegistro && (!ativoCombo || itens.length === 0)) {
      return;
    }

    if (!ehNovoRegistro) {
      const { error: errDel } = await supabase
        .from('itens_combo')
        .delete()
        .eq('loja_id', lojaId)
        .eq('produto_combo_id', produtoComboId);

      if (errDel) {
        throw new Error(`Falha ao limpar composição anterior do Kit/Combo: ${errDel.message}`);
      }
    }

    if (!ativoCombo || itens.length === 0) {
      return;
    }

    const ordenados = [...itens]
      .sort(
        (a, b) =>
          (Number(b.dias_antecedencia || 0) - Number(a.dias_antecedencia || 0)) ||
          a.ordem - b.ordem ||
          a.offset_minutos - b.offset_minutos
      )
      .map((item, idx) => ({
        loja_id: lojaId,
        produto_combo_id: produtoComboId,
        produto_filho_id: item.produto_filho_id,
        variacao_filho_id: tipoItem === 'produto' ? item.variacao_filho_id || null : null,
        quantidade: tipoItem === 'produto' ? Math.max(0.001, Number(item.quantidade) || 1) : 1,
        ordem: idx + 1,
        offset_minutos: tipoItem === 'servico' ? Math.max(0, Math.round(Number(item.offset_minutos) || 0)) : 0,
        duracao_override_minutos:
          tipoItem === 'servico' && item.duracao_override_minutos && Number(item.duracao_override_minutos) > 0
            ? Math.round(Number(item.duracao_override_minutos))
            : null,
        dias_antecedencia:
          tipoItem === 'servico' ? Math.max(0, Math.round(Number(item.dias_antecedencia) || 0)) : 0
      }));

    const inserirItensCombo = async () => {
      const { error: errIns } = await supabase.from('itens_combo').insert(ordenados);
      if (errIns) {
        const msg = (errIns.message || '').toLowerCase();
        if (msg.includes('dias_antecedencia')) {
          const semDias = ordenados.map(({ dias_antecedencia: _d, ...rest }) => rest);
          const { error: errSemDias } = await supabase.from('itens_combo').insert(semDias);
          if (!errSemDias) return;
        }
        if (msg.includes('ordem') || msg.includes('offset_minutos') || msg.includes('duracao_override_minutos') || msg.includes('dias_antecedencia')) {
          const baseRows = ordenados.map((r) => ({
            loja_id: r.loja_id,
            produto_combo_id: r.produto_combo_id,
            produto_filho_id: r.produto_filho_id,
            variacao_filho_id: r.variacao_filho_id,
            quantidade: r.quantidade
          }));
          const { error: errFallback } = await supabase.from('itens_combo').insert(baseRows);
          if (errFallback) {
            throw new Error(`Falha ao salvar composição do Kit/Combo: ${errFallback.message}`);
          }
        } else {
          throw new Error(`Falha ao salvar composição do Kit/Combo: ${errIns.message}`);
        }
      }
    };

    // Sincronização automática com o motor de etapas de equipe quando for Combo de Serviços
    if (tipoItem === 'servico') {
      const filhosIds = Array.from(new Set(ordenados.map((o) => o.produto_filho_id)));
      const [, { data: servicosData }, { data: vinculosData }] = await Promise.all([
        inserirItensCombo(),
        supabase
          .from('produtos')
          .select('id, nome, duracao_estimada_minutos')
          .eq('loja_id', lojaId)
          .in('id', filhosIds),
        supabase
          .from('servico_profissionais')
          .select('produto_id, usuario_id')
          .eq('loja_id', lojaId)
          .eq('ativo', true)
          .in('produto_id', filhosIds)
      ]);

      const mapaServicos = new Map<string, { nome: string; duracao_estimada_minutos?: number | null }>();
      for (const s of (servicosData || []) as Array<{ id: string; nome: string; duracao_estimada_minutos?: number | null }>) {
        mapaServicos.set(s.id, s);
      }

      const mapaProfsIds = new Map<string, string[]>();
      for (const v of (vinculosData || []) as Array<{ produto_id: string; usuario_id: string }>) {
        const arr = mapaProfsIds.get(v.produto_id) || [];
        if (!arr.includes(v.usuario_id)) arr.push(v.usuario_id);
        mapaProfsIds.set(v.produto_id, arr);
      }

      const etapasParaMotor = montarEtapasEquipeDeComboServicos(
        ordenados.map((row) => {
          const infoFilho = mapaServicos.get(row.produto_filho_id);
          const duracaoEfetiva =
            row.duracao_override_minutos ??
            (infoFilho?.duracao_estimada_minutos ? Number(infoFilho.duracao_estimada_minutos) : 30);
          return {
            ordem: row.ordem,
            nome_servico: infoFilho?.nome || 'Serviço do Combo',
            offset_minutos: row.offset_minutos,
            duracao_efetiva_minutos: duracaoEfetiva,
            dias_antecedencia: row.dias_antecedencia,
            profissionais_ids: mapaProfsIds.get(row.produto_filho_id) || []
          };
        })
      );

      await agendamentoService.salvarEtapasEquipeServico(lojaId, produtoComboId, etapasParaMotor, {
        retornarListaCompleta: false
      });
    } else {
      await inserirItensCombo();
    }
  },

  /**
   * Atualiza diretamente `itens_combo.dias_antecedencia` quando o serviço filho de um combo salvo
   * é editado via atalho rápido (`retorno_combo`), garantindo persistência imediata mesmo após F5.
   */
  async atualizarDiasAntecedenciaItemCombo(
    lojaId: string,
    produtoComboId: string,
    produtoFilhoId: string,
    diasAntecedencia: number
  ): Promise<void> {
    if (!lojaId || !produtoComboId || !produtoFilhoId) return;
    const valor = Math.max(0, Math.round(Number(diasAntecedencia) || 0));
    const { error } = await supabase
      .from('itens_combo')
      .update({ dias_antecedencia: valor })
      .eq('loja_id', lojaId)
      .eq('produto_combo_id', produtoComboId)
      .eq('produto_filho_id', produtoFilhoId);

    if (error && !(error.message || '').toLowerCase().includes('dias_antecedencia')) {
      console.warn('[comboService] Aviso ao sincronizar dias_antecedencia do item no combo:', error.message);
    }
  }
};
