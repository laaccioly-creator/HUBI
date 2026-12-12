import { Produto, VariacaoProduto } from '../types';
import { normalizarChaveVariacao } from './variacoesMatriz';
import { sortVariacoesPorTamanho } from './sortSizes';

export interface CorInicialSelecao {
  valor: string;
  eixo: 1 | 2;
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
}

const REGEX_ROTULO_COR = /\b(cor|cores|color|coloracao|estampa|estampas|tonalidade|tom|tons)\b/i;

function normalizarTexto(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function rotuloEhCor(rotulo?: string | null): boolean {
  if (!rotulo) return false;
  return REGEX_ROTULO_COR.test(normalizarTexto(rotulo));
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
 * Identifica qual eixo de variação (1 ou 2) representa a COR do produto.
 * Produtos apenas de tamanho (ex: P, M, G) retornam null para não expandir indevidamente.
 */
export function detectarEixoCor(
  produto: Produto,
  variacoesAtivas: VariacaoProduto[]
): { eixo: 1 | 2; rotulo: string } | null {
  if (!produto.tem_variacoes || variacoesAtivas.length === 0) return null;

  const temDoisNiveis = Boolean(
    (produto.rotulo_variacao_2 && produto.rotulo_variacao_2.trim()) ||
    variacoesAtivas.some((v) => (v.valor_variacao_2 || '').trim().length > 0)
  );

  if (temDoisNiveis) {
    if (rotuloEhCor(produto.rotulo_variacao_2)) {
      return { eixo: 2, rotulo: (produto.rotulo_variacao_2 || 'Cor').trim() };
    }
    if (rotuloEhCor(produto.rotulo_variacao_1)) {
      return { eixo: 1, rotulo: (produto.rotulo_variacao_1 || 'Cor').trim() };
    }
    // Fallback para grade de 2 níveis onde fotos estão associadas às opções de variação
    const possuiFotoEmVariacao = variacoesAtivas.some((v) => Boolean(obterFotoCapaVariacao(v)));
    if (possuiFotoEmVariacao && variacoesAtivas.some((v) => (v.valor_variacao_2 || '').trim().length > 0)) {
      return { eixo: 2, rotulo: (produto.rotulo_variacao_2 || 'Cor').trim() };
    }
    return null;
  }

  if (rotuloEhCor(produto.rotulo_variacao_1)) {
    return { eixo: 1, rotulo: (produto.rotulo_variacao_1 || 'Cor').trim() };
  }

  return null;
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
        variacaoUnicaDisponivel: null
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
        variacaoUnicaDisponivel: null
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
        variacaoUnicaDisponivel
      });
    }
  }

  return cards;
}
