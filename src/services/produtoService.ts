import { supabase } from '../lib/supabase';
import { SyncService } from './syncService';

export interface VariacaoDeltaInput {
  id?: string | null;
  valor_variacao_1: string;
  valor_variacao_2?: string | null;
  combinacao_nome?: string | null;
  codigo_barras?: string | null;
  sku?: string | null;
  imagem_url?: string | null;
  imagens_urls?: string[] | null;
  preco_custo?: number | null;
  preco_venda_varejo: number;
  preco_venda_atacado?: number | null;
  preco_venda_autoatacado?: number | null;
  preco_promocional?: number | null;
  quantidade_estoque: number;
  estoque_minimo_alerta?: number;
  ativo?: boolean;
}

const SIGLAS_UNIDADE_MAPA: Array<{ regex: RegExp; sigla: string }> = [
  { regex: /\b(?:ml|mililitros?)\b/i, sigla: 'ML' },
  { regex: /\b(?:kg|kilos?|quilogramas?|quilos?)\b/i, sigla: 'KG' },
  { regex: /\b(?:gramas?|gr)\b/i, sigla: 'G' },
  { regex: /\b(?:litros?|lt|lts)\b/i, sigla: 'L' },
  { regex: /\b(?:cm|centimetros?)\b/i, sigla: 'CM' },
  { regex: /\b(?:metros?|mt|mts)\b/i, sigla: 'M' },
  { regex: /\b(?:caixas?|cx|cxs)\b/i, sigla: 'CX' },
  { regex: /\b(?:pacotes?|pct|pcts)\b/i, sigla: 'PCT' },
  { regex: /\b(?:kit|kits|combo|combos)\b/i, sigla: 'KIT' },
  { regex: /\b(?:par|pares)\b/i, sigla: 'PAR' },
  { regex: /\b(?:un|und|unid|unidades?|frasco|frascos|bisnaga|pote|potes|ampola|ampolas|tubo|lata|latas|garrafa|garrafas|sache|saches|peca|pecas|pc|pcs)\b/i, sigla: 'UN' },
];

/**
 * Normaliza retornos descritivos de unidade (ex.: "Frasco 250ml", "Unidade (250ml)")
 * para siglas comerciais curtas e garante estritamente o limite de 10 caracteres do banco (`varchar(10)`).
 */
export function normalizarSiglaUnidade(
  valor?: string | null,
  formato: 'lower' | 'upper' = 'lower'
): string {
  const formatar = (sigla: string) => {
    const limpa = sigla.trim().slice(0, 10);
    return formato === 'upper' ? limpa.toUpperCase() : limpa.toLowerCase();
  };

  const bruto = (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!bruto) {
    return formatar('UN');
  }

  // Se já for uma sigla curta válida sem espaços nem parênteses (ex.: UN, KG, FD, DZ, SC), preserva
  if (/^[a-zA-Z0-9]{1,5}$/.test(bruto)) {
    const siglaDireta = bruto.toUpperCase();
    const mapeada = SIGLAS_UNIDADE_MAPA.find((item) => item.regex.test(siglaDireta));
    return formatar(mapeada ? mapeada.sigla : siglaDireta);
  }

  // Para textos longos ou descritivos da IA (ex.: "Frasco 250ml", "Unidade (250ml)"), prioriza unidade padrão
  if (/^unid(?:ade)?\b/i.test(bruto) || /\b(?:frasco|pote|bisnaga|ampola|tubo|lata|garrafa|sache)\b/i.test(bruto)) {
    return formatar('UN');
  }

  for (const item of SIGLAS_UNIDADE_MAPA) {
    if (item.regex.test(bruto)) {
      return formatar(item.sigla);
    }
  }

  const apenasAlfanum = bruto.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4);
  return formatar(apenasAlfanum || 'UN');
}

/**
 * Converte erros do Supabase/PostgREST ou validações de formulário em mensagem amigável e detalhada em pt-BR,
 * sem expor SQLSTATE técnico bruto, nomes de tabelas internas ou stack traces.
 */
export function formatarErroSalvamentoProduto(err: unknown): string {
  if (!err) return 'Não foi possível salvar o cadastro. Verifique os dados informados.';

  const errObj = err as { code?: string; message?: string; details?: string; hint?: string };
  const codigo = String(errObj?.code || '').trim();
  const msgBruta = err instanceof Error ? err.message : String(errObj?.message || '');
  const detalhes = String(errObj?.details || '');
  const textoCombinado = `${msgBruta} ${detalhes}`.toLowerCase();

  if (codigo === '22001' || textoCombinado.includes('value too long for type character varying')) {
    return 'Um dos campos curtos (como Unidade de Medida, Código Interno ou Código de Barras) excedeu o tamanho máximo permitido. Verifique a sigla da unidade (ex.: UN, KG, ML) e tente salvar novamente.';
  }

  if (codigo === '23505' || textoCombinado.includes('duplicate key')) {
    if (textoCombinado.includes('codigo_barras')) {
      return 'Já existe outro produto cadastrado com este mesmo Código de Barras.';
    }
    if (textoCombinado.includes('codigo_interno')) {
      return 'Já existe outro produto cadastrado com este mesmo Código Interno / SKU.';
    }
    return 'Já existe um registro com os mesmos dados únicos informados.';
  }

  if (codigo === '23502' || textoCombinado.includes('null value in column')) {
    return 'Preencha todos os campos obrigatórios (Nome e Preço de Venda) antes de salvar.';
  }

  if (codigo === '23503' || textoCombinado.includes('foreign key constraint')) {
    return 'A categoria, subcategoria ou fornecedor selecionado não está mais disponível. Selecione novamente e salve.';
  }

  if (codigo === '22P02' || textoCombinado.includes('invalid input syntax')) {
    return 'Um dos valores numéricos ou datas informados está em formato inválido. Confira os preços, quantidades e dimensões.';
  }

  if (codigo === '42501' || textoCombinado.includes('permission denied') || textoCombinado.includes('row-level security')) {
    return 'Você não possui permissão para gravar alterações nesta loja. Atualize sua sessão e tente novamente.';
  }

  if (msgBruta && !/sqlstate|postgres|pgrst|public\./i.test(msgBruta)) {
    return msgBruta;
  }

  return 'Não foi possível concluir o salvamento. Confira os campos preenchidos e tente novamente.';
}

export class ProdutoService {
  static normalizarSiglaUnidade = normalizarSiglaUnidade;
  static formatarErroSalvamentoProduto = formatarErroSalvamentoProduto;
  /**
   * Realiza upload de Data URL base64 para o bucket `produtos` no Supabase Storage.
   * Mantém fallback seguro para a URL original caso o bucket não esteja acessível.
   */
  static async uploadFotoDataUrl(dataUrl: string, lojaId?: string | null): Promise<string> {
    if (!dataUrl || !dataUrl.startsWith('data:')) return dataUrl;
    try {
      const resp = await fetch(dataUrl);
      const blob = await resp.blob();
      const nomeArquivo = `${lojaId || 'geral'}/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.jpg`;

      const { error } = await supabase.storage
        .from('produtos')
        .upload(nomeArquivo, blob, {
          contentType: 'image/jpeg',
          upsert: true
        });

      if (error) {
        console.warn('[ProdutoService] Aviso ao subir imagem no bucket produtos:', error);
        return dataUrl;
      }

      const { data: publicData } = supabase.storage
        .from('produtos')
        .getPublicUrl(nomeArquivo);

      return publicData?.publicUrl || dataUrl;
    } catch (err) {
      console.warn('[ProdutoService] Falha ao enviar imagem para Storage:', err);
      return dataUrl;
    }
  }
  /**
   * Sincronização Delta Inteligente de Variações de Produtos (Sem Recriação Destrutiva)
   * 
   * 1. UPDATE: Variações com ID existente no banco são atualizadas mantendo estritamente a PK original.
   * 2. INSERT: Apenas novas variações adicionadas pelo usuário são inseridas com novo UUID.
   * 3. DELETE: Apenas variações explicitamente removidas pelo usuário são deletadas (com fallback
   *    para soft-delete 'ativo = false' caso possuam vínculo com vendas ou movimentações históricas).
   */
  static async sincronizarVariacoesDelta(
    lojaId?: string | null,
    produtoId?: string | null,
    variacoesNovas: VariacaoDeltaInput[] = [],
    temVariacoes: boolean = true
  ): Promise<void> {
    if (!lojaId || !produtoId) return;

    // 1. Buscar variações existentes no banco para este produto
    const { data: variacoesExistentes, error: erroBusca } = await supabase
      .from('variacoes_produto')
      .select('id, valor_variacao_1, valor_variacao_2, ativo')
      .eq('produto_id', produtoId)
      .eq('loja_id', lojaId);

    if (erroBusca) {
      console.error('[ProdutoService] Erro ao buscar variações existentes:', erroBusca);
      throw new Error(`Falha ao verificar grade existente do produto: ${erroBusca.message}`);
    }

    const existentes = variacoesExistentes || [];
    const mapaExistentes = new Map(existentes.map(v => [v.id, v]));

    // Se o usuário desativou a grade do produto ou a lista está vazia
    if (!temVariacoes || variacoesNovas.length === 0) {
      if (existentes.length === 0) return;
      const idsParaRemover = existentes.map((v) => v.id);
      const { error: erroDelLote } = await supabase
        .from('variacoes_produto')
        .delete()
        .eq('loja_id', lojaId)
        .in('id', idsParaRemover);

      if (erroDelLote) {
        // Fallback paralelo para preservar registros com FK em vendas (soft-delete)
        await Promise.all(
          idsParaRemover.map(async (varId) => {
            const { error: erroDel } = await supabase
              .from('variacoes_produto')
              .delete()
              .eq('id', varId)
              .eq('loja_id', lojaId);
            if (erroDel) {
              await supabase
                .from('variacoes_produto')
                .update({ ativo: false })
                .eq('id', varId)
                .eq('loja_id', lojaId);
            }
          })
        );
      }
      return;
    }

    // 2. Identificar operações: UPDATE, INSERT e DELETE
    const idsMantidos = new Set<string>();
    const paraAtualizar: VariacaoDeltaInput[] = [];
    const paraInserir: any[] = [];

    for (const v of variacoesNovas) {
      const rot1 = (v.valor_variacao_1 || '').trim() || 'Padrão';
      const rot2 = (v.valor_variacao_2 || '').trim() || null;
      const comb = v.combinacao_nome || (rot2 ? `${rot1} / ${rot2}` : rot1);
      const precoCusto = v.preco_custo !== undefined && v.preco_custo !== null && Number(v.preco_custo) > 0
        ? Number(v.preco_custo)
        : null;
      const precoVarejo = Number(v.preco_venda_varejo) || 0;
      const precoAtacado = v.preco_venda_atacado !== undefined && v.preco_venda_atacado !== null && Number(v.preco_venda_atacado) > 0
        ? Number(v.preco_venda_atacado)
        : null;
      const precoAutoatacado = v.preco_venda_autoatacado !== undefined && v.preco_venda_autoatacado !== null && Number(v.preco_venda_autoatacado) > 0
        ? Number(v.preco_venda_autoatacado)
        : null;
      const precoPromocional = v.preco_promocional !== undefined && v.preco_promocional !== null && Number(v.preco_promocional) > 0
        ? Number(v.preco_promocional)
        : null;
      const qtdEstoque = Number(v.quantidade_estoque) || 0;
      const estMinimo = Number(v.estoque_minimo_alerta) || 0;
      const ean = (v.codigo_barras || '').trim() || null;
      const sku = (v.sku || '').trim() || null;
      const imagensBrutas = Array.isArray(v.imagens_urls)
        ? v.imagens_urls.map((u) => String(u || '').trim()).filter(Boolean)
        : [];
      const imagemFallback = (v.imagem_url || '').trim();
      const imagensUrls = Array.from(
        new Set(imagensBrutas.length > 0 ? imagensBrutas : imagemFallback ? [imagemFallback] : [])
      ).slice(0, 5);
      const imagemUrl = imagensUrls[0] || null;
      const ativo = v.ativo !== false;

      const idValido = v.id && SyncService.isUuidValido(v.id) ? v.id : null;

      if (idValido && mapaExistentes.has(idValido)) {
        // Já existe no banco: UPDATE
        idsMantidos.add(idValido);
        paraAtualizar.push({
          id: idValido,
          valor_variacao_1: rot1,
          valor_variacao_2: rot2,
          combinacao_nome: comb,
          codigo_barras: ean,
          sku: sku,
          imagem_url: imagemUrl,
          imagens_urls: imagensUrls,
          preco_custo: precoCusto,
          preco_venda_varejo: precoVarejo,
          preco_venda_atacado: precoAtacado,
          preco_venda_autoatacado: precoAutoatacado,
          preco_promocional: precoPromocional,
          quantidade_estoque: qtdEstoque,
          estoque_minimo_alerta: estMinimo,
          ativo: ativo
        });
      } else {
        // Nova opção criada pelo usuário: INSERT
        paraInserir.push({
          loja_id: lojaId,
          produto_id: produtoId,
          valor_variacao_1: rot1,
          valor_variacao_2: rot2,
          combinacao_nome: comb,
          codigo_barras: ean,
          sku: sku,
          imagem_url: imagemUrl,
          imagens_urls: imagensUrls,
          preco_custo: precoCusto,
          preco_venda_varejo: precoVarejo,
          preco_venda_atacado: precoAtacado,
          preco_venda_autoatacado: precoAutoatacado,
          preco_promocional: precoPromocional,
          quantidade_estoque: qtdEstoque,
          estoque_minimo_alerta: estMinimo,
          ativo: ativo
        });
      }
    }

    // 3, 4 e 5. Executar UPDATES, INSERTS e DELETES em paralelo
    const paraExcluir = existentes.filter(ex => !idsMantidos.has(ex.id));
    const tarefasVariacoes: Array<Promise<void>> = [];

    if (paraAtualizar.length > 0) {
      tarefasVariacoes.push(
        Promise.all(
          paraAtualizar.map(async (vUp) => {
            if (!vUp.id) return;
            const payloadUpdate = {
              valor_variacao_1: vUp.valor_variacao_1,
              valor_variacao_2: vUp.valor_variacao_2,
              combinacao_nome: vUp.combinacao_nome,
              codigo_barras: vUp.codigo_barras,
              sku: vUp.sku,
              imagem_url: vUp.imagem_url ?? null,
              imagens_urls: Array.isArray(vUp.imagens_urls) ? vUp.imagens_urls : [],
              preco_custo: vUp.preco_custo,
              preco_venda_varejo: vUp.preco_venda_varejo,
              preco_venda_atacado: vUp.preco_venda_atacado,
              preco_venda_autoatacado: vUp.preco_venda_autoatacado,
              preco_promocional: vUp.preco_promocional,
              quantidade_estoque: vUp.quantidade_estoque,
              estoque_minimo_alerta: vUp.estoque_minimo_alerta,
              ativo: vUp.ativo
            };
            let { error: erroUpdate } = await supabase
              .from('variacoes_produto')
              .update(payloadUpdate)
              .eq('id', vUp.id)
              .eq('loja_id', lojaId);

            if (erroUpdate && (erroUpdate.message?.includes('imagens_urls') || erroUpdate.message?.includes('imagem_url'))) {
              const semImagensUrls = { ...payloadUpdate } as Record<string, unknown>;
              if (erroUpdate.message?.includes('imagens_urls')) {
                delete semImagensUrls.imagens_urls;
              }
              if (erroUpdate.message?.includes('imagem_url')) {
                delete semImagensUrls.imagem_url;
              }
              const retry = await supabase
                .from('variacoes_produto')
                .update(semImagensUrls)
                .eq('id', vUp.id)
                .eq('loja_id', lojaId);
              erroUpdate = retry.error;
            }

            if (erroUpdate) {
              console.warn(`[ProdutoService] Aviso ao atualizar variação ${vUp.id}:`, erroUpdate);
            }
          })
        ).then(() => undefined)
      );
    }

    if (paraInserir.length > 0) {
      tarefasVariacoes.push(
        (async () => {
          let { error: erroInsert } = await supabase
            .from('variacoes_produto')
            .insert(paraInserir);

          if (erroInsert && (erroInsert.message?.includes('imagens_urls') || erroInsert.message?.includes('imagem_url'))) {
            const semNovasCols = paraInserir.map((row) => {
              const copia = { ...row } as Record<string, unknown>;
              if (erroInsert?.message?.includes('imagens_urls')) delete copia.imagens_urls;
              if (erroInsert?.message?.includes('imagem_url')) delete copia.imagem_url;
              return copia;
            });
            const retry = await supabase
              .from('variacoes_produto')
              .insert(semNovasCols);
            erroInsert = retry.error;
          }

          if (erroInsert) {
            console.error('[ProdutoService] Erro ao inserir novas variações:', erroInsert);
            throw new Error(`Falha ao cadastrar novas variações: ${erroInsert.message}`);
          }
        })()
      );
    }

    if (paraExcluir.length > 0) {
      tarefasVariacoes.push(
        (async () => {
          const idsEx = paraExcluir.map((v) => v.id);
          const { error: erroDelLote } = await supabase
            .from('variacoes_produto')
            .delete()
            .eq('loja_id', lojaId)
            .in('id', idsEx);

          if (erroDelLote) {
            await Promise.all(
              idsEx.map(async (varId) => {
                const { error: erroDel } = await supabase
                  .from('variacoes_produto')
                  .delete()
                  .eq('id', varId)
                  .eq('loja_id', lojaId);
                if (erroDel) {
                  await supabase
                    .from('variacoes_produto')
                    .update({ ativo: false })
                    .eq('id', varId)
                    .eq('loja_id', lojaId);
                }
              })
            );
          }
        })()
      );
    }

    if (tarefasVariacoes.length > 0) {
      await Promise.all(tarefasVariacoes);
    }
  }

  /**
   * Exclui permanentemente um produto ou serviço que esteja INATIVO e sem qualquer histórico
   * de vendas (`itens_pedido`) ou agendamentos (`agendamentos_servicos`).
   * Remove dependências estruturais sem histórico financeiro respeitando as FKs e isolamento por `loja_id`.
   */
  static async excluirProdutoSemVendas(produtoId: string, lojaId: string): Promise<void> {
    if (!produtoId || !lojaId) {
      throw new Error('Identificação do item ou da loja ausente para realizar a exclusão.');
    }

    // a) Revalidação obrigatória no banco
    const { data: prodAtual, error: erroBusca } = await supabase
      .from('produtos')
      .select('id, nome, ativo')
      .eq('id', produtoId)
      .eq('loja_id', lojaId)
      .maybeSingle();

    if (erroBusca) {
      throw new Error('Não foi possível validar o status atual do item antes da exclusão.');
    }

    if (!prodAtual) {
      throw new Error('Este item não foi encontrado ou já foi removido.');
    }

    if (prodAtual.ativo !== false) {
      throw new Error('Apenas produtos ou serviços inativos podem ser excluídos permanentemente. Desative o item primeiro.');
    }

    const [resVendas, resAgendamentos] = await Promise.all([
      supabase
        .from('itens_pedido')
        .select('id', { count: 'exact', head: true })
        .eq('loja_id', lojaId)
        .eq('produto_id', produtoId),
      supabase
        .from('agendamentos_servicos')
        .select('id', { count: 'exact', head: true })
        .eq('loja_id', lojaId)
        .eq('produto_id', produtoId)
    ]);

    if (resVendas.error) {
      throw new Error('Não foi possível verificar o histórico de vendas deste item.');
    }
    if ((resVendas.count ?? 0) > 0) {
      throw new Error('Este item possui vendas registradas e não pode ser excluído permanentemente.');
    }

    if (resAgendamentos.error) {
      throw new Error('Não foi possível verificar o histórico de agendamentos deste item.');
    }
    if ((resAgendamentos.count ?? 0) > 0) {
      throw new Error('Este item possui agendamentos vinculados e não pode ser excluído permanentemente.');
    }

    // b) Limpeza de dependências estruturais sem histórico financeiro
    const limparDependencia = async (
      tabela:
        | 'itens_combo'
        | 'servico_profissionais'
        | 'servico_etapas_equipe'
        | 'variacoes_produto'
        | 'cliente_favoritos'
        | 'cliente_carrinho_itens'
        | 'movimentacoes_estoque',
      coluna: 'produto_id' | 'produto_combo_id' | 'produto_filho_id'
    ) => {
      const { error } = await supabase
        .from(tabela)
        .delete()
        .eq('loja_id', lojaId)
        .eq(coluna, produtoId);

      if (error) {
        const msg = (error.message || '').toLowerCase();
        // Ignora apenas se uma tabela opcional ainda não existir no ambiente remoto
        if (msg.includes('does not exist') || msg.includes('schema cache')) {
          return;
        }
        throw new Error('Não foi possível remover os vínculos estruturais deste item antes da exclusão.');
      }
    };

    await limparDependencia('itens_combo', 'produto_combo_id');
    await limparDependencia('itens_combo', 'produto_filho_id');
    await limparDependencia('servico_profissionais', 'produto_id');
    await limparDependencia('servico_etapas_equipe', 'produto_id');
    await limparDependencia('variacoes_produto', 'produto_id');
    await limparDependencia('cliente_favoritos', 'produto_id');
    await limparDependencia('cliente_carrinho_itens', 'produto_id');
    await limparDependencia('movimentacoes_estoque', 'produto_id');

    // c) Exclusão definitiva do produto pai
    const { error: erroExclusao } = await supabase
      .from('produtos')
      .delete()
      .eq('id', produtoId)
      .eq('loja_id', lojaId);

    if (erroExclusao) {
      throw new Error('Não foi possível excluir este item porque ainda existem registros vinculados a ele no sistema.');
    }
  }
}

export const excluirProdutoSemVendas = ProdutoService.excluirProdutoSemVendas;
