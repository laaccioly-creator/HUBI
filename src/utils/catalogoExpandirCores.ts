import { Produto, VariacaoProduto } from '../types';
import { normalizarChaveVariacao } from './variacoesMatriz';
import { obterOrdemTamanho, sortVariacoesPorTamanho } from './sortSizes';

export interface CorInicialSelecao {
  valor: string;
  eixo: 1 | 2;
}

export interface OpcaoResumoVariacao {
  nome: string;
  hex?: string;
}

export interface ResumoVariacoesCard {
  tipo: 'cores' | 'texto';
  rotuloPlural: string;
  opcoes: OpcaoResumoVariacao[];
}

export interface CardProdutoVitrine {
  cardKey: string;
  produto: Produto;
  corNome: string | null;
  eixoCor: 1 | 2 | null;
  rotuloCor: string | null;
  variacoesDaCor: VariacaoProduto[];
  fotoUrl: string | null;
  precoMinimo: number;
  precoMaximo: number;
  precoOriginalRiscado: number | null;
  estoqueCard: number;
  esgotado: boolean;
  variacaoUnicaDisponivel: VariacaoProduto | null;
  resumoVariacoes: ResumoVariacoesCard | null;
}

const REGEX_ROTULO_COR = /\b(cor|cores|color|coloracao|estampa|estampas|tonalidade|tom|tons)\b/i;
const REGEX_ROTULO_TAMANHO = /\b(tam|tamanho|tamanhos|num|numero|numeros|numeracao|medida|medidas|size|sizes)\b/i;

const MAPA_CORES_EXATO: Array<[string, string]> = [
  ['azul marinho', '#1E3A8A'],
  ['marinho', '#1E3A8A'],
  ['azul claro', '#7DD3FC'],
  ['azul bebe', '#BAE6FD'],
  ['azul celeste', '#38BDF8'],
  ['azul turquesa', '#06B6D4'],
  ['azul royal', '#1D4ED8'],
  ['azul petroleo', '#0F4C5C'],
  ['verde militar', '#4D5D33'],
  ['verde musgo', '#3F6212'],
  ['verde oliva', '#65A30D'],
  ['verde agua', '#5EEAD4'],
  ['verde menta', '#6EE7B7'],
  ['verde limao', '#84CC16'],
  ['verde neon', '#4ADE80'],
  ['verde bandeira', '#15803D'],
  ['rosa bebe', '#FBCFE8'],
  ['rosa claro', '#F9A8D4'],
  ['rosa choque', '#EC4899'],
  ['pink', '#EC4899'],
  ['fucsia', '#D946EF'],
  ['magenta', '#DB2777'],
  ['off white', '#F8FAFC'],
  ['offwhite', '#F8FAFC'],
  ['preto', '#111827'],
  ['preta', '#111827'],
  ['branco', '#FFFFFF'],
  ['branca', '#FFFFFF'],
  ['vermelho', '#DC2626'],
  ['vermelha', '#DC2626'],
  ['rosa', '#F472B6'],
  ['azul', '#2563EB'],
  ['verde', '#16A34A'],
  ['roxo', '#7C3AED'],
  ['roxa', '#7C3AED'],
  ['lilas', '#C084FC'],
  ['lavanda', '#C4B5FD'],
  ['violeta', '#8B5CF6'],
  ['amarelo', '#FACC15'],
  ['amarela', '#FACC15'],
  ['mostarda', '#CA8A04'],
  ['laranja', '#F97316'],
  ['coral', '#FB7185'],
  ['salmao', '#FCA5A5'],
  ['pessego', '#FDBA74'],
  ['cinza', '#9CA3AF'],
  ['chumbo', '#4B5563'],
  ['grafite', '#374151'],
  ['prata', '#CBD5E1'],
  ['prateado', '#CBD5E1'],
  ['prateada', '#CBD5E1'],
  ['bege', '#E7D3B3'],
  ['areia', '#E5D3B3'],
  ['nude', '#E6B89C'],
  ['creme', '#FEF3C7'],
  ['marfim', '#FFFBEB'],
  ['marrom', '#78350F'],
  ['cafe', '#5C2D16'],
  ['chocolate', '#6B3E26'],
  ['caramelo', '#B45309'],
  ['terracota', '#C2410C'],
  ['vinho', '#7F1D1D'],
  ['bordo', '#881337'],
  ['marsala', '#881337'],
  ['dourado', '#D97706'],
  ['dourada', '#D97706'],
  ['ouro', '#EAB308'],
  ['bronze', '#92400E'],
  ['cobre', '#B45309'],
  ['turquesa', '#06B6D4'],
  ['ciano', '#0891B2'],
  ['jeans', '#3B82F6'],
  ['nude rosado', '#EAB8B8'],
  ['transparente', '#E2E8F0']
];

const PLURAIS_CONHECIDOS: Record<string, string> = {
  cor: 'Cores',
  cores: 'Cores',
  sabor: 'Sabores',
  sabores: 'Sabores',
  aroma: 'Aromas',
  aromas: 'Aromas',
  fragrancia: 'Fragrâncias',
  fragrancias: 'Fragrâncias',
  voltagem: 'Voltagens',
  voltagens: 'Voltagens',
  tamanho: 'Tamanhos',
  tamanhos: 'Tamanhos',
  numero: 'Números',
  numeros: 'Números',
  numeracao: 'Numerações',
  estampa: 'Estampas',
  estampas: 'Estampas',
  modelo: 'Modelos',
  modelos: 'Modelos',
  opcao: 'Opções',
  opcoes: 'Opções',
  material: 'Materiais',
  materiais: 'Materiais',
  tecido: 'Tecidos',
  tecidos: 'Tecidos',
  estilo: 'Estilos',
  estilos: 'Estilos',
  tipo: 'Tipos',
  tipos: 'Tipos',
  peso: 'Pesos',
  pesos: 'Pesos',
  volume: 'Volumes',
  volumes: 'Volumes'
};

function normalizarTexto(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function mapearCorParaHex(nomeCor: string): string {
  const norm = normalizarTexto(nomeCor).replace(/[-_/]+/g, ' ');
  if (!norm) return '#94A3B8';

  for (const [chave, hex] of MAPA_CORES_EXATO) {
    if (norm === chave) return hex;
  }

  for (const [chave, hex] of MAPA_CORES_EXATO) {
    if (norm.includes(chave)) return hex;
  }

  return '#94A3B8';
}

export function pluralizarRotuloVariacao(rotulo?: string | null): string {
  const limpo = (rotulo || '').trim();
  if (!limpo) return 'Opções';

  const norm = normalizarTexto(limpo);
  if (PLURAIS_CONHECIDOS[norm]) {
    return PLURAIS_CONHECIDOS[norm];
  }

  const capitalizado = limpo.charAt(0).toUpperCase() + limpo.slice(1).toLowerCase();
  if (norm.endsWith('s')) return capitalizado;
  if (norm.endsWith('m')) return `${capitalizado.slice(0, -1)}ns`;
  if (norm.endsWith('r') || norm.endsWith('z')) return `${capitalizado}es`;
  if (norm.endsWith('ao')) return `${capitalizado.slice(0, -2)}ões`;
  if (norm.endsWith('al')) return `${capitalizado.slice(0, -1)}is`;
  return `${capitalizado}s`;
}

function rotuloEhCor(rotulo?: string | null): boolean {
  if (!rotulo) return false;
  return REGEX_ROTULO_COR.test(normalizarTexto(rotulo));
}

function eixoEhTamanho(rotulo: string | null | undefined, valores: string[]): boolean {
  if (rotulo && REGEX_ROTULO_TAMANHO.test(normalizarTexto(rotulo))) {
    return true;
  }
  const limpos = valores.map((v) => v.trim()).filter(Boolean);
  if (limpos.length === 0) return false;
  return limpos.every((v) => obterOrdemTamanho(v).tipo !== 'outro');
}

function obterFotoCapaVariacao(v?: VariacaoProduto | null): string | null {
  if (!v) return null;
  if (Array.isArray(v.imagens_urls) && v.imagens_urls.length > 0) {
    const primeira = String(v.imagens_urls[0] || '').trim();
    if (primeira) return primeira;
  }
  const unica = String(v.imagem_url || '').trim();
  return unica || null;
}

function extrairValoresUnicosEixo(variacoes: VariacaoProduto[], eixo: 1 | 2): string[] {
  const vistos = new Set<string>();
  const lista: string[] = [];

  for (const v of variacoes) {
    const val = ((eixo === 2 ? v.valor_variacao_2 : v.valor_variacao_1) || '').trim();
    if (!val) continue;
    const chave = normalizarChaveVariacao(val);
    if (!vistos.has(chave)) {
      vistos.add(chave);
      lista.push(val);
    }
  }

  return lista;
}

function resolverPrecoVariacao(produto: Produto, v?: VariacaoProduto | null): { atual: number; original: number | null } {
  const precoBaseProduto = Number(
    produto.promocao_ativa && produto.preco_promocional
      ? produto.preco_promocional
      : produto.preco_venda_varejo || 0
  );

  if (!v) {
    return {
      atual: precoBaseProduto,
      original:
        produto.promocao_ativa && produto.preco_promocional
          ? Number(produto.preco_venda_varejo || 0)
          : null
    };
  }

  const varejoVar = Number(v.preco_venda_varejo || 0);
  const promoVar = Number(v.preco_promocional || 0);
  const varejoEfetivo = varejoVar > 0 ? varejoVar : Number(produto.preco_venda_varejo || 0);

  if (produto.promocao_ativa && promoVar > 0) {
    return {
      atual: promoVar,
      original: varejoEfetivo > promoVar ? varejoEfetivo : null
    };
  }

  if (produto.promocao_ativa && produto.preco_promocional && varejoVar <= 0) {
    const promoProd = Number(produto.preco_promocional);
    return {
      atual: promoProd,
      original: varejoEfetivo > promoProd ? varejoEfetivo : null
    };
  }

  return {
    atual: varejoEfetivo,
    original: null
  };
}

/**
 * Identifica o eixo visual/principal de variação a expandir na vitrine:
 * - Prioriza eixo de Cor ou eixo que possua fotos próprias.
 * - Generaliza para outros atributos descritivos (Sabor, Estampa, Modelo, Voltagem).
 * - Mantém eixos exclusivamente de Tamanho/Numeração agrupados (retorna null quando só há tamanho).
 */
export function detectarEixoCor(
  produto: Produto,
  variacoesAtivas: VariacaoProduto[]
): { eixo: 1 | 2; rotulo: string } | null {
  if (!produto.tem_variacoes || variacoesAtivas.length === 0) return null;

  const valoresEixo1 = extrairValoresUnicosEixo(variacoesAtivas, 1);
  const valoresEixo2 = extrairValoresUnicosEixo(variacoesAtivas, 2);

  const temDoisNiveis = Boolean(
    (produto.rotulo_variacao_2 && produto.rotulo_variacao_2.trim()) ||
    valoresEixo2.length > 0
  );

  if (temDoisNiveis && valoresEixo2.length > 0) {
    if (rotuloEhCor(produto.rotulo_variacao_2)) {
      return { eixo: 2, rotulo: (produto.rotulo_variacao_2 || 'Cor').trim() };
    }
    if (rotuloEhCor(produto.rotulo_variacao_1)) {
      return { eixo: 1, rotulo: (produto.rotulo_variacao_1 || 'Cor').trim() };
    }

    const possuiFotoEmVariacao = variacoesAtivas.some((v) => Boolean(obterFotoCapaVariacao(v)));
    const eixo1Tamanho = eixoEhTamanho(produto.rotulo_variacao_1, valoresEixo1);
    const eixo2Tamanho = eixoEhTamanho(produto.rotulo_variacao_2, valoresEixo2);

    if (possuiFotoEmVariacao && !eixo2Tamanho) {
      return { eixo: 2, rotulo: (produto.rotulo_variacao_2 || 'Opção').trim() };
    }
    if (eixo1Tamanho && !eixo2Tamanho) {
      return { eixo: 2, rotulo: (produto.rotulo_variacao_2 || 'Opção').trim() };
    }
    if (eixo2Tamanho && !eixo1Tamanho) {
      return { eixo: 1, rotulo: (produto.rotulo_variacao_1 || 'Opção').trim() };
    }
    if (!eixo2Tamanho) {
      return { eixo: 2, rotulo: (produto.rotulo_variacao_2 || 'Opção').trim() };
    }
    return null;
  }

  const eixo1Tamanho = eixoEhTamanho(produto.rotulo_variacao_1, valoresEixo1);
  if (rotuloEhCor(produto.rotulo_variacao_1) || !eixo1Tamanho || variacoesAtivas.some((v) => Boolean(obterFotoCapaVariacao(v)))) {
    return { eixo: 1, rotulo: (produto.rotulo_variacao_1 || 'Opção').trim() };
  }

  return null;
}

export function construirResumoVariacoesAgrupado(
  produto: Produto,
  variacoesAtivas: VariacaoProduto[],
  controlaEstoque: boolean
): ResumoVariacoesCard | null {
  if (!produto.tem_variacoes || variacoesAtivas.length === 0) return null;

  const disponiveis =
    controlaEstoque && produto.tipo_item !== 'servico'
      ? variacoesAtivas.filter((v) => Number(v.quantidade_estoque || 0) > 0)
      : variacoesAtivas;
  const base = disponiveis.length > 0 ? disponiveis : variacoesAtivas;

  const temDoisNiveis = Boolean(
    (produto.rotulo_variacao_2 && produto.rotulo_variacao_2.trim()) ||
    base.some((v) => (v.valor_variacao_2 || '').trim().length > 0)
  );

  if (temDoisNiveis) {
    if (rotuloEhCor(produto.rotulo_variacao_2)) {
      const cores = extrairValoresUnicosEixo(base, 2);
      if (cores.length > 0) {
        return {
          tipo: 'cores',
          rotuloPlural: 'Cores',
          opcoes: cores.map((nome) => ({ nome, hex: mapearCorParaHex(nome) }))
        };
      }
    }
    if (rotuloEhCor(produto.rotulo_variacao_1)) {
      const cores = extrairValoresUnicosEixo(base, 1);
      if (cores.length > 0) {
        return {
          tipo: 'cores',
          rotuloPlural: 'Cores',
          opcoes: cores.map((nome) => ({ nome, hex: mapearCorParaHex(nome) }))
        };
      }
    }

    const v1 = extrairValoresUnicosEixo(base, 1);
    const v2 = extrairValoresUnicosEixo(base, 2);
    const eixo1Tam = eixoEhTamanho(produto.rotulo_variacao_1, v1);
    const eixo2Tam = eixoEhTamanho(produto.rotulo_variacao_2, v2);

    if (eixo1Tam && !eixo2Tam && v2.length > 0) {
      return {
        tipo: 'texto',
        rotuloPlural: pluralizarRotuloVariacao(produto.rotulo_variacao_2),
        opcoes: v2.map((nome) => ({ nome }))
      };
    }

    if (v1.length > 0) {
      return {
        tipo: 'texto',
        rotuloPlural: pluralizarRotuloVariacao(produto.rotulo_variacao_1),
        opcoes: v1.map((nome) => ({ nome }))
      };
    }
    return null;
  }

  const valores = extrairValoresUnicosEixo(base, 1);
  if (valores.length === 0) return null;

  if (rotuloEhCor(produto.rotulo_variacao_1)) {
    return {
      tipo: 'cores',
      rotuloPlural: 'Cores',
      opcoes: valores.map((nome) => ({ nome, hex: mapearCorParaHex(nome) }))
    };
  }

  return {
    tipo: 'texto',
    rotuloPlural: pluralizarRotuloVariacao(produto.rotulo_variacao_1),
    opcoes: valores.map((nome) => ({ nome }))
  };
}

export function expandirProdutosParaVitrine(
  produtos: Produto[],
  opcoes: {
    expandirCores: boolean;
    controlaEstoque: boolean;
    getEstoqueTotal: (p: Produto) => number;
    isProdutoEsgotado: (p: Produto) => boolean;
  }
): CardProdutoVitrine[] {
  const cards: CardProdutoVitrine[] = [];

  for (const produto of produtos) {
    const variacoesAtivas =
      produto.tem_variacoes && Array.isArray(produto.variacoes)
        ? sortVariacoesPorTamanho(produto.variacoes.filter((v) => v.ativo !== false))
        : [];

    const eixoCorInfo = opcoes.expandirCores ? detectarEixoCor(produto, variacoesAtivas) : null;

    if (!eixoCorInfo) {
      const { atual, original } = resolverPrecoVariacao(produto, null);
      cards.push({
        cardKey: produto.id,
        produto,
        corNome: null,
        eixoCor: null,
        rotuloCor: null,
        variacoesDaCor: variacoesAtivas,
        fotoUrl: produto.fotos_urls?.[0] || null,
        precoMinimo: atual,
        precoMaximo: atual,
        precoOriginalRiscado: original,
        estoqueCard: opcoes.getEstoqueTotal(produto),
        esgotado: opcoes.isProdutoEsgotado(produto),
        variacaoUnicaDisponivel: null,
        resumoVariacoes: construirResumoVariacoesAgrupado(produto, variacoesAtivas, opcoes.controlaEstoque)
      });
      continue;
    }

    const gruposPorCor = new Map<string, { corNome: string; variacoes: VariacaoProduto[] }>();

    for (const variacao of variacoesAtivas) {
      const valorBruto = (
        eixoCorInfo.eixo === 2 ? variacao.valor_variacao_2 : variacao.valor_variacao_1
      ) || '';
      const corLimpa = valorBruto.trim();
      if (!corLimpa) continue;
      const chave = normalizarChaveVariacao(corLimpa);
      const grupoExistente = gruposPorCor.get(chave);
      if (grupoExistente) {
        grupoExistente.variacoes.push(variacao);
      } else {
        gruposPorCor.set(chave, { corNome: corLimpa, variacoes: [variacao] });
      }
    }

    if (gruposPorCor.size === 0) {
      const { atual, original } = resolverPrecoVariacao(produto, null);
      cards.push({
        cardKey: produto.id,
        produto,
        corNome: null,
        eixoCor: null,
        rotuloCor: null,
        variacoesDaCor: variacoesAtivas,
        fotoUrl: produto.fotos_urls?.[0] || null,
        precoMinimo: atual,
        precoMaximo: atual,
        precoOriginalRiscado: original,
        estoqueCard: opcoes.getEstoqueTotal(produto),
        esgotado: opcoes.isProdutoEsgotado(produto),
        variacaoUnicaDisponivel: null,
        resumoVariacoes: construirResumoVariacoesAgrupado(produto, variacoesAtivas, opcoes.controlaEstoque)
      });
      continue;
    }

    for (const [chaveCor, grupo] of gruposPorCor.entries()) {
      const estoqueCard = grupo.variacoes.reduce((acc, v) => acc + Math.max(0, Number(v.quantidade_estoque || 0)), 0);
      if (produto.tipo_item !== 'servico' && opcoes.controlaEstoque && estoqueCard <= 0) {
        continue;
      }

      const esgotado = produto.tipo_item !== 'servico' && opcoes.controlaEstoque && estoqueCard <= 0;

      let fotoDaCor: string | null = null;
      for (const v of grupo.variacoes) {
        const capa = obterFotoCapaVariacao(v);
        if (capa) {
          fotoDaCor = capa;
          break;
        }
      }

      const precos = grupo.variacoes.map((v) => resolverPrecoVariacao(produto, v));
      const precoMinimo = Math.min(...precos.map((p) => p.atual));
      const precoMaximo = Math.max(...precos.map((p) => p.atual));
      const menorItem = precos.find((p) => p.atual === precoMinimo);
      const precoOriginalRiscado = menorItem?.original ?? null;

      const variacoesComEstoque = grupo.variacoes.filter(
        (v) => produto.tipo_item === 'servico' || !opcoes.controlaEstoque || Number(v.quantidade_estoque || 0) > 0
      );

      const variacaoUnicaDisponivel =
        variacoesComEstoque.length === 1 && !esgotado ? variacoesComEstoque[0] : null;

      cards.push({
        cardKey: `${produto.id}__cor__${chaveCor}`,
        produto,
        corNome: grupo.corNome,
        eixoCor: eixoCorInfo.eixo,
        rotuloCor: eixoCorInfo.rotulo,
        variacoesDaCor: grupo.variacoes,
        fotoUrl: fotoDaCor || produto.fotos_urls?.[0] || null,
        precoMinimo,
        precoMaximo,
        precoOriginalRiscado,
        estoqueCard,
        esgotado,
        variacaoUnicaDisponivel,
        resumoVariacoes: null
      });
    }
  }

  return cards;
}
