/**
 * Utilitário compartilhado de ordenação crescente de tamanhos
 * (Vestuário, Numérico e fallback preservando ordem natural).
 */

const ORDEM_VESTUARIO: Record<string, number> = {
  RN: 0,
  PP: 1,
  XS: 1,
  P: 2,
  S: 2,
  M: 3,
  G: 4,
  L: 4,
  GG: 5,
  XL: 5,
  XG: 6,
  XGG: 6,
  XXL: 6,
  XXG: 7,
  XXGG: 7,
  XXXL: 7,
  G1: 8,
  G2: 9,
  G3: 10,
  G4: 11,
  U: 12,
  UNICO: 12
};

export interface OrdemTamanhoInfo {
  tipo: 'vestuario' | 'numerico' | 'outro';
  peso: number;
  texto: string;
}

export function obterOrdemTamanho(valor: string): OrdemTamanhoInfo {
  const textoLimpo = (valor || '').trim();
  const norm = textoLimpo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, '');

  if (Object.prototype.hasOwnProperty.call(ORDEM_VESTUARIO, norm)) {
    return {
      tipo: 'vestuario',
      peso: ORDEM_VESTUARIO[norm],
      texto: textoLimpo
    };
  }

  if (/^\d+(?:[.,]\d+)?$/.test(norm)) {
    const num = Number(norm.replace(',', '.'));
    if (!Number.isNaN(num)) {
      return {
        tipo: 'numerico',
        peso: num,
        texto: textoLimpo
      };
    }
  }

  return {
    tipo: 'outro',
    peso: Number.POSITIVE_INFINITY,
    texto: textoLimpo
  };
}

export function compararTamanhos(a: string, b: string): number {
  const infoA = obterOrdemTamanho(a);
  const infoB = obterOrdemTamanho(b);

  if (infoA.tipo === 'vestuario' && infoB.tipo === 'vestuario') {
    if (infoA.peso !== infoB.peso) return infoA.peso - infoB.peso;
    return 0;
  }

  if (infoA.tipo === 'numerico' && infoB.tipo === 'numerico') {
    if (infoA.peso !== infoB.peso) return infoA.peso - infoB.peso;
    return 0;
  }

  if (infoA.tipo !== 'outro' && infoB.tipo === 'outro') return -1;
  if (infoA.tipo === 'outro' && infoB.tipo !== 'outro') return 1;

  if (infoA.tipo === 'vestuario' && infoB.tipo === 'numerico') return -1;
  if (infoA.tipo === 'numerico' && infoB.tipo === 'vestuario') return 1;

  // Para atributos que não são tamanhos conhecidos nem números (cores, sabores), preserva ordem cadastrada
  return 0;
}

export function sortSizes(valores: string[]): string[] {
  const copia = [...valores];
  const possuiTamanhoConhecido = copia.some((v) => obterOrdemTamanho(v).tipo !== 'outro');
  if (!possuiTamanhoConhecido) {
    return copia;
  }
  return copia.sort((a, b) => compararTamanhos(a, b));
}

export function sortVariacoesPorTamanho<
  T extends { valor_variacao_1?: string | null; valor_variacao_2?: string | null }
>(variacoes: T[]): T[] {
  const copia = [...variacoes];
  return copia.sort((a, b) => {
    const cmp1 = compararTamanhos(a.valor_variacao_1 || '', b.valor_variacao_1 || '');
    if (cmp1 !== 0) return cmp1;
    return compararTamanhos(a.valor_variacao_2 || '', b.valor_variacao_2 || '');
  });
}
