import { supabase } from '../lib/supabase';

export function limparSegmentoSku(valor: string, maxLen?: number): string {
  const limpo = (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return maxLen && maxLen > 0 ? limpo.slice(0, maxLen) : limpo;
}

export function normalizarSkuPai(skuPai: string): string {
  return (skuPai || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function derivarPrefixoCategoria(categoriaNome?: string | null): string {
  const bruto = (categoriaNome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (!bruto) return 'PRD';

  const palavras = bruto
    .split(/\s+/)
    .map((p) => p.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
    .filter(Boolean);

  if (palavras.length === 0) return 'PRD';
  if (palavras.length === 1) {
    const seg = palavras[0].slice(0, 3);
    return seg.length >= 2 ? seg : 'PRD';
  }

  const sigla = palavras.slice(0, 3).map((p) => p[0]).join('');
  return sigla.length >= 2 ? sigla : 'PRD';
}

export async function gerarProximoSkuLoja(
  lojaId: string,
  categoriaNome?: string | null
): Promise<string> {
  const prefixo = derivarPrefixoCategoria(categoriaNome);
  const { data: produtosLoja, error } = await supabase
    .from('produtos')
    .select('codigo_interno')
    .eq('loja_id', lojaId);

  if (error) {
    throw error;
  }

  const existentes = new Set<string>();
  const regexPrefixo = new RegExp(`^${prefixo}-?(\\d+)$`, 'i');
  let maxNumero = 0;

  for (const item of produtosLoja || []) {
    const skuAtual = (item.codigo_interno || '').trim().toUpperCase();
    if (!skuAtual) continue;
    existentes.add(skuAtual);

    const match = skuAtual.match(regexPrefixo);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxNumero) {
        maxNumero = num;
      }
    }
  }

  let proximo = maxNumero + 1;
  let candidato = `${prefixo}-${String(proximo).padStart(4, '0')}`;
  while (existentes.has(candidato.toUpperCase())) {
    proximo += 1;
    candidato = `${prefixo}-${String(proximo).padStart(4, '0')}`;
  }

  return candidato;
}

function abreviarAtributoVariacao(valor?: string | null): string {
  const limpo = limparSegmentoSku(valor || '');
  if (!limpo) return '';
  if (limpo.length <= 4) return limpo;
  return limpo.slice(0, 3);
}

export function gerarSkusParaVariacoes<
  T extends { id: string; sku?: string | null; valor1: string; valor2?: string | null }
>(
  skuPai: string,
  variacoes: T[],
  idsEditadosManualmente?: Set<string>
): Map<string, string> {
  const base = normalizarSkuPai(skuPai) || 'PRD';
  const resultado = new Map<string, string>();
  const usados = new Set<string>();

  // Reserva primeiro os SKUs personalizados manualmente
  for (const v of variacoes) {
    const manual = idsEditadosManualmente?.has(v.id);
    const skuAtual = (v.sku || '').trim().toUpperCase();
    if (manual && skuAtual) {
      resultado.set(v.id, skuAtual);
      usados.add(skuAtual);
    }
  }

  // Gera os demais garantindo unicidade dentro do produto
  for (const v of variacoes) {
    if (resultado.has(v.id)) continue;

    const suf1 = abreviarAtributoVariacao(v.valor1) || 'VAR';
    const suf2 = abreviarAtributoVariacao(v.valor2);
    const skuBase = suf2 ? `${base}-${suf1}-${suf2}` : `${base}-${suf1}`;

    let candidato = skuBase;
    let contador = 2;
    while (usados.has(candidato)) {
      candidato = `${skuBase}-${contador}`;
      contador += 1;
    }

    usados.add(candidato);
    resultado.set(v.id, candidato);
  }

  return resultado;
}

export function encontrarEansDuplicados(
  itens: Array<{ id: string; barcode?: string | null }>
): Set<string> {
  const contagem = new Map<string, number>();
  for (const item of itens) {
    const ean = (item.barcode || '').trim();
    if (!ean) continue;
    contagem.set(ean, (contagem.get(ean) || 0) + 1);
  }

  const duplicados = new Set<string>();
  for (const [ean, qtd] of contagem.entries()) {
    if (qtd > 1) {
      duplicados.add(ean);
    }
  }
  return duplicados;
}
