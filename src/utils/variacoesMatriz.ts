/**
 * Utilitários puros para manipulação de grade de variações (1 e 2 níveis)
 * e geração automática da matriz cartesiana preservando itens existentes.
 */
import { sortSizes } from './sortSizes';

export function normalizarChaveVariacao(valor: string): string {
  return valor.trim().toLowerCase();
}

export function gerarCombinacaoNome(valor1: string, valor2?: string | null): string {
  const v1 = valor1.trim();
  const v2 = (valor2 || '').trim();
  if (v2) {
    return `${v1} - ${v2}`;
  }
  return v1;
}

export function gerarChaveCombinacao(valor1: string, valor2?: string | null): string {
  return `${normalizarChaveVariacao(valor1)}||${normalizarChaveVariacao(valor2 || '')}`;
}

export function extrairChipsNivel(valores: Array<string | null | undefined>): string[] {
  const vistos = new Set<string>();
  const resultado: string[] = [];

  for (const val of valores) {
    const limpo = (val || '').trim();
    if (!limpo) continue;
    const chave = normalizarChaveVariacao(limpo);
    if (!vistos.has(chave)) {
      vistos.add(chave);
      resultado.push(limpo);
    }
  }

  return resultado;
}

export function parsearEntradaChips(texto: string): string[] {
  return extrairChipsNivel(texto.split(','));
}

export function gerarMatrizCartesiana<T>(
  opcoesNivel1: string[],
  opcoesNivel2: string[],
  existentes: T[],
  getChave: (item: T) => string,
  atualizarExistente: (item: T, v1: string, v2: string, combinacaoNome: string) => T,
  criarNovo: (v1: string, v2: string, combinacaoNome: string, idx: number) => T
): T[] {
  const mapaExistentes = new Map<string, T>();
  for (const item of existentes) {
    const chave = getChave(item);
    if (!mapaExistentes.has(chave)) {
      mapaExistentes.set(chave, item);
    }
  }

  const nivel1Limpo = sortSizes(extrairChipsNivel(opcoesNivel1));
  const nivel2Limpo = sortSizes(extrairChipsNivel(opcoesNivel2));
  const matriz: T[] = [];
  let idx = 0;

  for (const v1 of nivel1Limpo) {
    for (const v2 of nivel2Limpo) {
      const combNome = gerarCombinacaoNome(v1, v2);
      const chave = gerarChaveCombinacao(v1, v2);
      const existente = mapaExistentes.get(chave);

      if (existente !== undefined) {
        matriz.push(atualizarExistente(existente, v1, v2, combNome));
      } else {
        matriz.push(criarNovo(v1, v2, combNome, idx));
      }
      idx += 1;
    }
  }

  return matriz;
}
