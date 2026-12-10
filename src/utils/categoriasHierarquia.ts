import { Categoria, Produto } from '../types';

const CHAVE_VINCULOS_SUBCATS = (lojaId: string) => `hubi_subcategorias_pai_map_${lojaId}`;
const CHAVE_PRODUTO_SUBCATS = (lojaId: string) => `hubi_produtos_subcategoria_map_${lojaId}`;
const CHAVE_PRODUTO_SUB_SUBCATS = (lojaId: string) => `hubi_produtos_sub_subcategoria_map_${lojaId}`;

export function lerMapaCategoriaPaiLocal(lojaId?: string | null): Record<string, string> {
  if (!lojaId) return {};
  try {
    const raw = localStorage.getItem(CHAVE_VINCULOS_SUBCATS(lojaId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function salvarVinculoCategoriaPaiLocal(lojaId: string, subcategoriaId: string, categoriaPaiId: string | null) {
  if (!lojaId || !subcategoriaId) return;
  try {
    const atual = lerMapaCategoriaPaiLocal(lojaId);
    if (categoriaPaiId) {
      atual[subcategoriaId] = categoriaPaiId;
    } else {
      delete atual[subcategoriaId];
    }
    localStorage.setItem(CHAVE_VINCULOS_SUBCATS(lojaId), JSON.stringify(atual));
  } catch {
    // ignore storage quota errors
  }
}

export function lerMapaSubcategoriaProdutoLocal(lojaId?: string | null): Record<string, string> {
  if (!lojaId) return {};
  try {
    const raw = localStorage.getItem(CHAVE_PRODUTO_SUBCATS(lojaId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function salvarVinculoSubcategoriaProdutoLocal(lojaId: string, produtoId: string, subcategoriaId: string | null) {
  if (!lojaId || !produtoId) return;
  try {
    const atual = lerMapaSubcategoriaProdutoLocal(lojaId);
    if (subcategoriaId) {
      atual[produtoId] = subcategoriaId;
    } else {
      delete atual[produtoId];
    }
    localStorage.setItem(CHAVE_PRODUTO_SUBCATS(lojaId), JSON.stringify(atual));
  } catch {
    // ignore
  }
}

export function lerMapaSubSubcategoriaProdutoLocal(lojaId?: string | null): Record<string, string> {
  if (!lojaId) return {};
  try {
    const raw = localStorage.getItem(CHAVE_PRODUTO_SUB_SUBCATS(lojaId));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function salvarVinculoSubSubcategoriaProdutoLocal(lojaId: string, produtoId: string, subSubcategoriaId: string | null) {
  if (!lojaId || !produtoId) return;
  try {
    const atual = lerMapaSubSubcategoriaProdutoLocal(lojaId);
    if (subSubcategoriaId) {
      atual[produtoId] = subSubcategoriaId;
    } else {
      delete atual[produtoId];
    }
    localStorage.setItem(CHAVE_PRODUTO_SUB_SUBCATS(lojaId), JSON.stringify(atual));
  } catch {
    // ignore
  }
}

export interface SubcategoriaComFilhas extends Categoria {
  subcategorias: Categoria[];
}

export interface CategoriaComFilhas extends Categoria {
  subcategorias: SubcategoriaComFilhas[];
}

export function obterCategoriaPaiId(cat: Categoria, lojaId?: string | null): string | null {
  if (cat.categoria_pai_id !== undefined && cat.categoria_pai_id !== null) {
    return cat.categoria_pai_id;
  }
  const mapaLocal = lerMapaCategoriaPaiLocal(lojaId || cat.loja_id);
  return mapaLocal[cat.id] || null;
}

/**
 * Normaliza a lista de categorias injetando `categoria_pai_id` (do banco ou fallback local)
 * e retorna todas as categorias enriquecidas.
 */
export function normalizarCategoriasComHierarquia(categorias: Categoria[], lojaId?: string | null): Categoria[] {
  const mapaLocal = lerMapaCategoriaPaiLocal(lojaId || categorias[0]?.loja_id);
  return categorias.map((cat) => {
    const paiId = cat.categoria_pai_id !== undefined && cat.categoria_pai_id !== null
      ? cat.categoria_pai_id
      : (mapaLocal[cat.id] || null);
    return {
      ...cat,
      categoria_pai_id: paiId,
    };
  });
}

function ordenarCategorias(lista: Categoria[]): Categoria[] {
  return [...lista].sort(
    (a, b) =>
      ((a.ordem_exibicao || 0) - (b.ordem_exibicao || 0)) ||
      (a.nome || '').localeCompare(b.nome || '', 'pt-BR')
  );
}

/**
 * Retorna apenas as categorias principais (sem pai), cada uma com seu array `subcategorias` (Nível 2)
 * e cada subcategoria com seu array `subcategorias` (Nível 3).
 */
export function obterArvoreCategorias(categorias: Categoria[], lojaId?: string | null): CategoriaComFilhas[] {
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  const idsExistentes = new Set(normalizadas.map((c) => c.id));

  const principais = ordenarCategorias(
    normalizadas.filter((c) => !c.categoria_pai_id || !idsExistentes.has(c.categoria_pai_id))
  );

  return principais.map((pai) => {
    const nivel2 = ordenarCategorias(normalizadas.filter((filha) => filha.categoria_pai_id === pai.id));
    return {
      ...pai,
      subcategorias: nivel2.map((sub) => ({
        ...sub,
        subcategorias: ordenarCategorias(normalizadas.filter((neta) => neta.categoria_pai_id === sub.id)),
      })),
    };
  });
}

/**
 * Retorna as subcategorias filhas diretas de uma categoria pai, ordenadas por ordem_exibicao e nome.
 */
export function obterSubcategoriasDe(categorias: Categoria[], categoriaPaiId?: string | null, lojaId?: string | null): Categoria[] {
  if (!categoriaPaiId) return [];
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  return ordenarCategorias(normalizadas.filter((c) => c.categoria_pai_id === categoriaPaiId));
}

/**
 * Retorna os grupos / sub-subcategorias (Nível 3) filhos diretos de uma subcategoria (Nível 2).
 */
export function obterSubSubcategorias(categorias: Categoria[], subcategoriaId?: string | null, lojaId?: string | null): Categoria[] {
  return obterSubcategoriasDe(categorias, subcategoriaId, lojaId);
}

/**
 * Determina o nível hierárquico (1, 2 ou 3) de uma categoria com proteção contra ciclos.
 */
export function obterNivelCategoria(categoriaId: string, categorias: Categoria[], lojaId?: string | null): 1 | 2 | 3 {
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  const mapa = new Map<string, Categoria>();
  normalizadas.forEach((c) => mapa.set(c.id, c));

  let atual = mapa.get(categoriaId);
  let profundidade = 1;
  const visitados = new Set<string>([categoriaId]);

  while (atual?.categoria_pai_id && mapa.has(atual.categoria_pai_id) && !visitados.has(atual.categoria_pai_id)) {
    visitados.add(atual.categoria_pai_id);
    atual = mapa.get(atual.categoria_pai_id);
    profundidade += 1;
    if (profundidade >= 3) return 3;
  }

  return profundidade === 2 ? 2 : 1;
}

/**
 * Resolve o ID da subcategoria de um produto (do banco ou fallback local).
 */
export function obterSubcategoriaIdProduto(produto: Produto, lojaId?: string | null): string | null {
  if (produto.subcategoria_id) return produto.subcategoria_id;
  const mapa = lerMapaSubcategoriaProdutoLocal(lojaId || produto.loja_id);
  return mapa[produto.id] || null;
}

/**
 * Resolve o ID da sub-subcategoria (Nível 3) de um produto (do banco ou fallback local).
 */
export function obterSubSubcategoriaIdProduto(produto: Produto, lojaId?: string | null): string | null {
  if (produto.sub_subcategoria_id) return produto.sub_subcategoria_id;
  const mapa = lerMapaSubSubcategoriaProdutoLocal(lojaId || produto.loja_id);
  return mapa[produto.id] || null;
}

/**
 * Retorna a trilha hierárquica completa (ex: "Serviços > Pedicure > Spa dos Pés").
 */
export function obterCaminhoCompletoCategoria(
  categorias: Categoria[],
  categoriaId?: string | null,
  subcategoriaId?: string | null,
  subSubcategoriaId?: string | null,
  lojaId?: string | null
): string | null {
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  const mapa = new Map<string, Categoria>();
  normalizadas.forEach((c) => mapa.set(c.id, c));

  const partes: string[] = [];
  const idsUsados = new Set<string>();

  const catObj = categoriaId ? mapa.get(categoriaId) : undefined;
  const subObj = subcategoriaId ? mapa.get(subcategoriaId) : undefined;
  const subSubObj = subSubcategoriaId ? mapa.get(subSubcategoriaId) : undefined;

  // Se apenas subSubObj ou subObj estiver presente, reconstrói ancestrais ausentes
  let nivel1 = catObj;
  let nivel2 = subObj;
  const nivel3 = subSubObj;

  if (!nivel2 && nivel3?.categoria_pai_id) {
    nivel2 = mapa.get(nivel3.categoria_pai_id);
  }
  if (!nivel1 && nivel2?.categoria_pai_id) {
    nivel1 = mapa.get(nivel2.categoria_pai_id);
  }

  for (const item of [nivel1, nivel2, nivel3]) {
    if (item && !idsUsados.has(item.id) && item.nome?.trim()) {
      idsUsados.add(item.id);
      partes.push(item.nome.trim());
    }
  }

  return partes.length > 0 ? partes.join(' > ') : null;
}

export interface ContextoTaxonomiaCategoria {
  categoriaNome?: string;
  subcategoriaNome?: string;
  grupoNome?: string;
  trilhaCategoria?: string;
}

/**
 * Resolve de forma centralizada os nomes legíveis de Categoria (nível 1), Subcategoria (nível 2),
 * Grupo / Sub-subcategoria (nível 3) e a trilha completa a partir dos IDs selecionados.
 */
export function resolverContextoTaxonomiaCategoria(
  categorias: Categoria[],
  categoriaId?: string | null,
  subcategoriaId?: string | null,
  subSubcategoriaId?: string | null,
  lojaId?: string | null
): ContextoTaxonomiaCategoria {
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  const mapa = new Map<string, Categoria>();
  normalizadas.forEach((c) => mapa.set(c.id, c));

  const catObj = categoriaId ? mapa.get(categoriaId) : undefined;
  const subObj = subcategoriaId ? mapa.get(subcategoriaId) : undefined;
  const subSubObj = subSubcategoriaId ? mapa.get(subSubcategoriaId) : undefined;

  let nivel1 = catObj;
  let nivel2 = subObj;
  const nivel3 = subSubObj;

  if (!nivel2 && nivel3?.categoria_pai_id) {
    nivel2 = mapa.get(nivel3.categoria_pai_id);
  }
  if (!nivel1 && nivel2?.categoria_pai_id) {
    nivel1 = mapa.get(nivel2.categoria_pai_id);
  }

  const nomesVistos = new Set<string>();
  const registrarNome = (nomeBruto?: string | null): string | undefined => {
    const limpo = (nomeBruto || '').trim();
    if (!limpo) return undefined;
    const chave = limpo.toLowerCase();
    if (nomesVistos.has(chave)) return undefined;
    nomesVistos.add(chave);
    return limpo;
  };

  const categoriaNome = registrarNome(nivel1?.nome);
  const subcategoriaNome = registrarNome(nivel2?.nome);
  const grupoNome = registrarNome(nivel3?.nome);
  const partesTrilha = [categoriaNome, subcategoriaNome, grupoNome].filter(Boolean) as string[];
  const trilhaCategoria = partesTrilha.length > 0 ? partesTrilha.join(' > ') : undefined;

  return {
    categoriaNome,
    subcategoriaNome,
    grupoNome,
    trilhaCategoria,
  };
}

/**
 * Retorna o termo taxonômico mais específico para refinar buscas externas (Serper / Fotos / Radar).
 * Prioriza Subcategoria e Grupo; só usa Categoria raiz se não for um rótulo genérico.
 */
export function obterTermoEspecificoTaxonomia(
  ctx?: {
    categoriaNome?: string | null;
    subcategoriaNome?: string | null;
    grupoNome?: string | null;
    trilhaCategoria?: string | null;
  } | null
): string {
  if (!ctx) return '';

  const especificos: string[] = [];
  const vistos = new Set<string>();
  for (const candidato of [ctx.subcategoriaNome, ctx.grupoNome]) {
    const limpo = (candidato || '').trim();
    if (!limpo) continue;
    const chave = limpo.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    especificos.push(limpo);
  }

  if (especificos.length > 0) {
    return especificos.join(' ');
  }

  const raiz = (ctx.categoriaNome || '').trim();
  if (!raiz || /^(geral|servi[cç]os?|produtos?|outros?)$/i.test(raiz)) {
    return '';
  }
  return raiz;
}

/**
 * Retorna o texto do badge superior esquerdo do card de produto:
 * Prioriza Nível 3 (Sub-subcategoria), depois Subcategoria (Nível 2), ou Categoria principal (Nível 1).
 */
export function obterTextoBadgeCategoriaProduto(
  produto: Produto,
  categorias: Categoria[],
  lojaId?: string | null
): string | null {
  const subSubId = obterSubSubcategoriaIdProduto(produto, lojaId);
  if (subSubId) {
    const subSub = categorias.find((c) => c.id === subSubId);
    if (subSub?.nome) return subSub.nome;
  }
  if (produto.sub_subcategoria_nome) return produto.sub_subcategoria_nome;
  if (produto.sub_subcategoria?.nome) return produto.sub_subcategoria.nome;

  const subId = obterSubcategoriaIdProduto(produto, lojaId);
  if (subId) {
    const sub = categorias.find((c) => c.id === subId);
    if (sub?.nome) return sub.nome;
  }
  if (produto.subcategoria_nome) return produto.subcategoria_nome;
  if (produto.subcategoria?.nome) return produto.subcategoria.nome;

  if (produto.categoria_id) {
    const cat = categorias.find((c) => c.id === produto.categoria_id);
    if (cat?.nome) return cat.nome;
  }
  if (produto.categoria_nome) return produto.categoria_nome;
  if (produto.categoria?.nome) return produto.categoria.nome;

  return null;
}

/**
 * Verifica se um produto pertence à categoria, subcategoria ou grupo (3º nível) selecionado no filtro.
 */
export function produtoPertenceAoFiltroCategoria(
  produto: Produto,
  filtroCategoriaId: string,
  categorias: Categoria[],
  lojaId?: string | null
): boolean {
  if (!filtroCategoriaId || filtroCategoriaId === 'todas' || filtroCategoriaId === 'favoritos') {
    return true;
  }

  const subId = obterSubcategoriaIdProduto(produto, lojaId);
  const subSubId = obterSubSubcategoriaIdProduto(produto, lojaId);

  // Match direto em qualquer um dos 3 níveis do produto
  if (
    produto.categoria_id === filtroCategoriaId ||
    subId === filtroCategoriaId ||
    subSubId === filtroCategoriaId
  ) {
    return true;
  }

  // Coleta descendentes diretos (Nível 2) e netos (Nível 3) do filtro selecionado
  const filhas = obterSubcategoriasDe(categorias, filtroCategoriaId, lojaId);
  if (filhas.length > 0) {
    const idsDescendentes = new Set<string>();
    for (const f of filhas) {
      idsDescendentes.add(f.id);
      const netas = obterSubcategoriasDe(categorias, f.id, lojaId);
      for (const n of netas) {
        idsDescendentes.add(n.id);
      }
    }

    if (
      (produto.categoria_id && idsDescendentes.has(produto.categoria_id)) ||
      (subId && idsDescendentes.has(subId)) ||
      (subSubId && idsDescendentes.has(subSubId))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Retorna um emoji representativo para o cabeçalho do bloco de categoria.
 */
export function obterEmojiCategoria(nomeCategoria: string): string {
  const n = (nomeCategoria || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (n.includes('hortifrut') || n.includes('verdura') || n.includes('legume') || n.includes('fruta') || n.includes('salada')) return '🥬';
  if (n.includes('carne') || n.includes('acougue') || n.includes('churrasc') || n.includes('bovin') || n.includes('suin')) return '🥩';
  if (n.includes('ave') || n.includes('frango') || n.includes(' galinha')) return '🍗';
  if (n.includes('peixe') || n.includes('pescad') || n.includes('marisco') || n.includes('frutos do mar')) return '🐟';
  if (n.includes('bebida') || n.includes('refrigerante') || n.includes('suco') || n.includes('agua')) return '🥤';
  if (n.includes('cerveja') || n.includes('chopp') || n.includes('alcool') || n.includes('destilad') || n.includes('vinho') || n.includes('adega')) return '🍺';
  if (n.includes('padaria') || n.includes('pao') || n.includes('paes') || n.includes('confeitaria') || n.includes('bolo')) return '🥖';
  if (n.includes('laticin') || n.includes('frios') || n.includes('queijo') || n.includes('leite') || n.includes('iogurte')) return '🧀';
  if (n.includes('mercearia') || n.includes('graos') || n.includes('cereal') || n.includes('arroz') || n.includes('feijao') || n.includes('massa')) return '🛒';
  if (n.includes('limpeza') || n.includes('lavanderia') || n.includes('detergente')) return '🧼';
  if (n.includes('higiene') || n.includes('perfumaria') || n.includes('cosmetic') || n.includes('beleza')) return '🧴';
  if (n.includes('doce') || n.includes('biscoito') || n.includes('chocolate') || n.includes('sobremesa') || n.includes('bomboniere')) return '🍫';
  if (n.includes('congelad') || n.includes('sorvete') || n.includes('gelo')) return '🧊';
  if (n.includes('pet') || n.includes('racao') || n.includes('animai')) return '🐾';
  if (n.includes('utilidade') || n.includes('azar') || n.includes('casa') || n.includes('cozinha')) return '🏠';
  if (n.includes('eletronic') || n.includes('informatica') || n.includes('celular') || n.includes('acessorio')) return '📱';
  if (n.includes('roupa') || n.includes('vestuario') || n.includes('moda') || n.includes('calcado')) return '👕';
  if (n.includes('farmacia') || n.includes('medicamento') || n.includes('saude')) return '💊';
  if (n.includes('papelaria') || n.includes('escolar') || n.includes('escritorio')) return '✏️';
  if (n.includes('ferramenta') || n.includes('construcao') || n.includes('eletrica') || n.includes('hidraulica')) return '🛠️';
  if (n.includes('auto') || n.includes('moto') || n.includes('veicul') || n.includes('lubrificante')) return '🚗';
  if (n.includes('descartave') || n.includes('embalage')) return '📦';
  if (n.includes('tempero') || n.includes('condimento') || n.includes('molho')) return '🧂';
  if (n.includes('fitness') || n.includes('suplemento') || n.includes('natural')) return '💪';
  return '🏷️';
}

/**
 * Agrupa uma lista de produtos por categoria principal, respeitando a sequência de cadastro (`categorias`).
 */
export interface BlocoCategoriaProdutos {
  categoriaId: string;
  categoriaNome: string;
  emoji: string;
  produtos: Produto[];
}

export function agruparProdutosPorBlocosDeCategoria(
  produtos: Produto[],
  categorias: Categoria[],
  lojaId?: string | null
): BlocoCategoriaProdutos[] {
  if (produtos.length === 0) return [];

  const arvore = obterArvoreCategorias(categorias, lojaId);
  const mapaCategoriaPorId = new Map<string, Categoria>();
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  normalizadas.forEach((c) => mapaCategoriaPorId.set(c.id, c));

  // Mapa de ID de categoria principal -> lista de produtos
  const grupos = new Map<string, Produto[]>();
  const semCategoria: Produto[] = [];

  for (const prod of produtos) {
    let catPaiId: string | null = null;

    const resolverRaiz = (idInicial: string | null | undefined): string | null => {
      if (!idInicial || !mapaCategoriaPorId.has(idInicial)) return null;
      let atual = mapaCategoriaPorId.get(idInicial)!;
      const visitados = new Set<string>([atual.id]);
      let saltos = 0;
      while (atual.categoria_pai_id && mapaCategoriaPorId.has(atual.categoria_pai_id) && !visitados.has(atual.categoria_pai_id) && saltos < 3) {
        visitados.add(atual.categoria_pai_id);
        atual = mapaCategoriaPorId.get(atual.categoria_pai_id)!;
        saltos += 1;
      }
      return atual.id;
    };

    const subId = obterSubcategoriaIdProduto(prod, lojaId);
    const subSubId = obterSubSubcategoriaIdProduto(prod, lojaId);
    catPaiId = resolverRaiz(prod.categoria_id) || resolverRaiz(subId) || resolverRaiz(subSubId);

    if (catPaiId) {
      const lista = grupos.get(catPaiId) || [];
      lista.push(prod);
      grupos.set(catPaiId, lista);
    } else {
      semCategoria.push(prod);
    }
  }

  const blocos: BlocoCategoriaProdutos[] = [];

  // 1. Segue a ordem exata da árvore de categorias cadastradas
  for (const catPai of arvore) {
    const prods = grupos.get(catPai.id);
    if (prods && prods.length > 0) {
      blocos.push({
        categoriaId: catPai.id,
        categoriaNome: catPai.nome,
        emoji: obterEmojiCategoria(catPai.nome),
        produtos: prods,
      });
      grupos.delete(catPai.id);
    }
  }

  // 2. Qualquer categoria remanescente não listada na raiz
  for (const [catId, prods] of grupos.entries()) {
    if (prods.length > 0) {
      const cat = mapaCategoriaPorId.get(catId);
      const nome = cat?.nome || 'Outros';
      blocos.push({
        categoriaId: catId,
        categoriaNome: nome,
        emoji: obterEmojiCategoria(nome),
        produtos: prods,
      });
    }
  }

  // 3. Produtos sem categoria vinculada ao final
  if (semCategoria.length > 0) {
    blocos.push({
      categoriaId: 'sem-categoria',
      categoriaNome: 'Geral / Outros',
      emoji: '📦',
      produtos: semCategoria,
    });
  }

  return blocos;
}

export interface CategoriaFiltroConsolidada {
  id: string;
  todosIds: string[];
  nome: string;
  icone?: string | null;
  ordem_exibicao: number;
  todosIdsComFilhas: Set<string>;
  qtdProdutos: number;
}

/**
 * Carrega a lista exclusiva de categorias raiz/principais para o modal de filtros,
 * com deduplicação normalizada por nome e contagem consolidada (categoria principal + subcategorias filhas).
 */
export function obterCategoriasPrincipaisFiltro(
  categorias: Categoria[],
  produtos: Produto[],
  lojaId?: string | null
): CategoriaFiltroConsolidada[] {
  if (!categorias || categorias.length === 0) return [];

  const mapaTodasCats = new Map<string, Categoria>();
  categorias.forEach(c => mapaTodasCats.set(c.id, c));

  const ehSubcategoria = (c: Categoria): boolean => {
    const paiId = c.categoria_pai_id || (lojaId ? obterCategoriaPaiId(c, lojaId) : null);
    return Boolean(paiId && mapaTodasCats.has(paiId));
  };

  const categoriasRaiz = categorias.filter(c => !ehSubcategoria(c));

  const filhasPorPai = new Map<string, string[]>();
  categorias.forEach(c => {
    const paiId = c.categoria_pai_id || (lojaId ? obterCategoriaPaiId(c, lojaId) : null);
    if (paiId) {
      const lista = filhasPorPai.get(paiId) || [];
      lista.push(c.id);
      filhasPorPai.set(paiId, lista);
    }
  });

  const gruposPorNome = new Map<string, Categoria[]>();
  categoriasRaiz.forEach(c => {
    const chave = (c.nome || '').trim().toLowerCase();
    if (!chave) return;
    const grupo = gruposPorNome.get(chave) || [];
    grupo.push(c);
    gruposPorNome.set(chave, grupo);
  });

  const consolidadas: CategoriaFiltroConsolidada[] = [];

  gruposPorNome.forEach((grupoCats, chaveNome) => {
    const catCanonica = [...grupoCats].sort((a, b) => {
      const temIconeA = Boolean(a.icone && a.icone.trim().length > 0);
      const temIconeB = Boolean(b.icone && b.icone.trim().length > 0);
      if (temIconeA && !temIconeB) return -1;
      if (!temIconeA && temIconeB) return 1;
      return (a.ordem_exibicao || 0) - (b.ordem_exibicao || 0);
    })[0];

    const todosIds = grupoCats.map(c => c.id);

    const subcategoriasIds: string[] = [];
    todosIds.forEach(id => {
      const filhas = filhasPorPai.get(id) || [];
      subcategoriasIds.push(...filhas);
      filhas.forEach(filhaId => {
        const netas = filhasPorPai.get(filhaId) || [];
        subcategoriasIds.push(...netas);
      });
    });

    const todosIdsComFilhas = new Set<string>([...todosIds, ...subcategoriasIds]);

    const qtdProdutos = produtos.filter(p => {
      if (p.categoria_id && todosIdsComFilhas.has(p.categoria_id)) return true;
      if (p.subcategoria_id && todosIdsComFilhas.has(p.subcategoria_id)) return true;
      if (p.sub_subcategoria_id && todosIdsComFilhas.has(p.sub_subcategoria_id)) return true;
      const subIdLocal = obterSubcategoriaIdProduto(p, lojaId);
      if (subIdLocal && todosIdsComFilhas.has(subIdLocal)) return true;
      const subSubIdLocal = obterSubSubcategoriaIdProduto(p, lojaId);
      if (subSubIdLocal && todosIdsComFilhas.has(subSubIdLocal)) return true;
      if (p.categoria_nome && p.categoria_nome.trim().toLowerCase() === chaveNome) return true;
      return false;
    }).length;

    consolidadas.push({
      id: catCanonica.id,
      todosIds,
      nome: catCanonica.nome,
      icone: catCanonica.icone,
      ordem_exibicao: catCanonica.ordem_exibicao || 0,
      todosIdsComFilhas,
      qtdProdutos
    });
  });

  return consolidadas.sort((a, b) => (a.ordem_exibicao - b.ordem_exibicao) || a.nome.localeCompare(b.nome));
}

/**
 * Avalia se um produto corresponde à seleção ativa de categorias no filtro.
 * Considera o vínculo direto à categoria principal ou a qualquer uma de suas subcategorias filhas.
 */
export function produtoCorrespondeAoFiltroCategorias(
  produto: Produto,
  categoriasFiltro: string[],
  categoriasConsolidadas: CategoriaFiltroConsolidada[],
  lojaId?: string | null
): boolean {
  if (!categoriasFiltro || categoriasFiltro.length === 0) return true;

  const idsPermitidos = new Set<string>();
  const nomesPermitidos = new Set<string>();

  for (const cat of categoriasConsolidadas) {
    const estaSelecionada = cat.todosIds.some(id => categoriasFiltro.includes(id));
    if (estaSelecionada) {
      cat.todosIdsComFilhas.forEach(id => idsPermitidos.add(id));
      nomesPermitidos.add(cat.nome.trim().toLowerCase());
    }
  }

  categoriasFiltro.forEach(id => idsPermitidos.add(id));

  if (produto.categoria_id && idsPermitidos.has(produto.categoria_id)) return true;
  if (produto.subcategoria_id && idsPermitidos.has(produto.subcategoria_id)) return true;
  if (produto.sub_subcategoria_id && idsPermitidos.has(produto.sub_subcategoria_id)) return true;

  const subIdLocal = obterSubcategoriaIdProduto(produto, lojaId);
  if (subIdLocal && idsPermitidos.has(subIdLocal)) return true;

  const subSubIdLocal = obterSubSubcategoriaIdProduto(produto, lojaId);
  if (subSubIdLocal && idsPermitidos.has(subSubIdLocal)) return true;

  if (produto.categoria_nome && nomesPermitidos.has(produto.categoria_nome.trim().toLowerCase())) return true;

  return false;
}

export interface GrupoItensCategoriaFolha<T> {
  categoriaId: string | null;
  categoriaNome: string;
  itens: T[];
}

/**
 * Define se a vitrine deve exibir cabeçalhos divisores por categoria folha/subcategoria:
 * verdadeiro em "Todas as Categorias" ou quando a categoria selecionada possui filhas.
 */
export function deveAgruparPorSubcategoria(
  categoriaSelecionadaId: string | null | undefined,
  categorias: Categoria[],
  lojaId?: string | null
): boolean {
  if (
    !categoriaSelecionadaId ||
    categoriaSelecionadaId === 'todas' ||
    categoriaSelecionadaId === 'tudo'
  ) {
    return true;
  }

  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaId);
  return normalizadas.some(
    (c) => c.ativo !== false && c.categoria_pai_id === categoriaSelecionadaId
  );
}

/**
 * Agrupa uma lista de itens pela sua categoria folha mais específica
 * (priorizando sub_subcategoria_id -> subcategoria_id -> categoria_id),
 * ordenando os grupos por `ordem_exibicao` e nome, e os itens alfabeticamente por nome.
 */
export function agruparItensPorCategoriaFolha<
  T extends Pick<
    Produto,
    'id' | 'nome' | 'categoria_id' | 'subcategoria_id' | 'sub_subcategoria_id' | 'loja_id'
  >
>(
  itens: T[],
  categorias: Categoria[],
  lojaId?: string | null
): GrupoItensCategoriaFolha<T>[] {
  if (!itens || itens.length === 0) return [];

  const lojaRef = lojaId || itens[0]?.loja_id || categorias[0]?.loja_id;
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaRef);
  const mapaCat = new Map<string, Categoria>();
  normalizadas.forEach((c) => mapaCat.set(c.id, c));

  const mapaSubLocal = lerMapaSubcategoriaProdutoLocal(lojaRef);
  const mapaSubSubLocal = lerMapaSubSubcategoriaProdutoLocal(lojaRef);

  const gruposMap = new Map<string, T[]>();
  const semCategoria: T[] = [];

  for (const item of itens) {
    const subSubId = item.sub_subcategoria_id || mapaSubSubLocal[item.id] || null;
    const subId = item.subcategoria_id || mapaSubLocal[item.id] || null;
    const catId = item.categoria_id || null;

    const folhaId =
      [subSubId, subId, catId].find((id): id is string => Boolean(id && mapaCat.has(id))) || null;

    if (folhaId) {
      const lista = gruposMap.get(folhaId) || [];
      lista.push(item);
      gruposMap.set(folhaId, lista);
    } else {
      semCategoria.push(item);
    }
  }

  const ordenarPorNome = (a: T, b: T) =>
    (a.nome || '').localeCompare(b.nome || '', 'pt-BR');

  const gruposCategorizados = Array.from(gruposMap.entries())
    .map(([catId, lista]) => {
      const cat = mapaCat.get(catId)!;
      return {
        cat,
        grupo: {
          categoriaId: catId as string | null,
          categoriaNome: cat.nome || 'Outros',
          itens: [...lista].sort(ordenarPorNome)
        }
      };
    })
    .sort((a, b) => {
      const ordA = Number(a.cat.ordem_exibicao || 0);
      const ordB = Number(b.cat.ordem_exibicao || 0);
      if (ordA !== ordB) return ordA - ordB;
      return (a.cat.nome || '').localeCompare(b.cat.nome || '', 'pt-BR');
    })
    .map((entry) => entry.grupo);

  if (semCategoria.length > 0) {
    gruposCategorizados.push({
      categoriaId: null,
      categoriaNome: 'Outros',
      itens: [...semCategoria].sort(ordenarPorNome)
    });
  }

  return gruposCategorizados;
}

// 🔴 [INCLUSÃO] Monta o título exibido no cabeçalho de seção/agrupamento do Catálogo Online (Subcategoria + Grupo)
export function obterTituloSecaoCatalogo<
  T extends Pick<
    Produto,
    | 'id'
    | 'categoria_id'
    | 'subcategoria_id'
    | 'sub_subcategoria_id'
    | 'categoria_nome'
    | 'subcategoria_nome'
    | 'categoria'
    | 'subcategoria'
    | 'loja_id'
  >
>(
  subgrupo: { categoriaId: string | null; categoriaNome: string; itens?: T[] },
  categorias: Categoria[],
  lojaId?: string | null
): string {
  if (!subgrupo.categoriaId) {
    return subgrupo.categoriaNome || 'Outros';
  }

  const lojaRef = lojaId || subgrupo.itens?.[0]?.loja_id || categorias[0]?.loja_id;
  const normalizadas = normalizarCategoriasComHierarquia(categorias, lojaRef);
  const mapaCat = new Map<string, Categoria>();
  normalizadas.forEach((c) => mapaCat.set(c.id, c));

  const catFolha = mapaCat.get(subgrupo.categoriaId);
  const nivel = obterNivelCategoria(subgrupo.categoriaId, categorias, lojaRef);
  const itemRef = subgrupo.itens?.[0];
  const subSubIdItem = itemRef
    ? itemRef.sub_subcategoria_id || lerMapaSubSubcategoriaProdutoLocal(lojaRef)[itemRef.id] || null
    : null;
  const ehGrupo = nivel === 3 || Boolean(subSubIdItem && subSubIdItem === subgrupo.categoriaId);

  if (!ehGrupo) {
    return subgrupo.categoriaNome;
  }

  const nomeGrupo = (catFolha?.nome || subgrupo.categoriaNome || '').trim();
  if (!nomeGrupo) {
    return subgrupo.categoriaNome;
  }

  const subIdItem = itemRef
    ? itemRef.subcategoria_id || lerMapaSubcategoriaProdutoLocal(lojaRef)[itemRef.id] || null
    : null;
  const subPaiIdHierarquia = nivel === 3 ? catFolha?.categoria_pai_id : null;
  const nomeSubcategoria = (
    (subPaiIdHierarquia ? mapaCat.get(subPaiIdHierarquia)?.nome : undefined) ||
    (subIdItem ? mapaCat.get(subIdItem)?.nome : undefined) ||
    itemRef?.subcategoria_nome ||
    itemRef?.subcategoria?.nome ||
    ''
  ).trim();

  if (nomeSubcategoria && nomeSubcategoria.toLowerCase() !== nomeGrupo.toLowerCase()) {
    return `${nomeSubcategoria} — ${nomeGrupo}`;
  }

  const catPaiIdFallback = nivel !== 3 ? catFolha?.categoria_pai_id : undefined;
  const nomeCategoriaPai = (
    (catPaiIdFallback ? mapaCat.get(catPaiIdFallback)?.nome : undefined) ||
    (itemRef?.categoria_id ? mapaCat.get(itemRef.categoria_id)?.nome : undefined) ||
    itemRef?.categoria_nome ||
    itemRef?.categoria?.nome ||
    ''
  ).trim();

  if (nomeCategoriaPai && nomeCategoriaPai.toLowerCase() !== nomeGrupo.toLowerCase()) {
    return `${nomeCategoriaPai} — ${nomeGrupo}`;
  }

  return nomeGrupo;
}
