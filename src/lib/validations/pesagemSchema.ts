import { z } from 'zod';

/**
 * Validação de quantidade para produto pesável/fracionado
 * Permite até 3 casas decimais (ex: 1.250 kg)
 */
export const quantidadeFracionadaSchema = z
  .number({ message: 'A quantidade deve ser um valor numérico.' })
  .positive({ message: 'A quantidade deve ser maior que zero.' })
  .refine(
    (val) => {
      // Checa se tem no máximo 3 casas decimais
      const str = val.toString();
      if (!str.includes('.')) return true;
      const dec = str.split('.')[1];
      return dec.length <= 3;
    },
    { message: 'A quantidade por peso/fracionada aceita no máximo 3 casas decimais (gramas).' }
  );

/**
 * Schema para decodificação de código de balança comercial (Padrão EAN-13 iniciando com 2)
 * Formato padrão: 2 CCCCC W/V WWWW D
 * Onde:
 * 2 = Prefixo balança
 * CCCCC = Código do produto na balança (4 a 5 dígitos)
 * WWWWW = Peso em gramas ou Valor em centavos
 * D = Dígito verificador
 */
export interface CodigoBalancaEan13Decodificado {
  codigoProduto: string;
  digitosPlu: 4 | 5 | 6;
  tipoDado: 'peso' | 'valor';
  pesoKg?: number;
  valorTotal?: number;
  valido: boolean;
}

export interface CandidatoPluBalancaEan13 {
  digitosPlu: 4 | 5 | 6;
  codigoProduto: string;
  payloadNumerico: number;
}

export function extrairCandidatosPluBalancaEan13(codigoBarras: string): CandidatoPluBalancaEan13[] {
  const limpo = codigoBarras.replace(/\D/g, '');
  if (!/^2\d{12}$/.test(limpo)) {
    return [];
  }

  const layouts: Array<{ digitosPlu: 4 | 5 | 6; fimPlu: number }> = [
    { digitosPlu: 5, fimPlu: 6 },
    { digitosPlu: 6, fimPlu: 7 },
    { digitosPlu: 4, fimPlu: 5 }
  ];

  const candidatos: CandidatoPluBalancaEan13[] = [];
  for (const layout of layouts) {
    const pluSemZeros = limpo.slice(1, layout.fimPlu).replace(/^0+/, '');
    const payloadNumerico = parseInt(limpo.slice(layout.fimPlu, 12), 10);
    if (!pluSemZeros || isNaN(payloadNumerico) || payloadNumerico <= 0) continue;
    candidatos.push({
      digitosPlu: layout.digitosPlu,
      codigoProduto: pluSemZeros,
      payloadNumerico
    });
  }
  return candidatos;
}

export function decodificarEtiquetaBalancaEan13(
  codigoBarras: string,
  precoVendaKg?: number,
  opcoes?: {
    digitosPlu?: 4 | 5 | 6;
    modoEtiqueta?: 'peso' | 'valor' | 'auto';
  }
): CodigoBalancaEan13Decodificado | null {
  const limpo = codigoBarras.replace(/\D/g, '');
  if (!/^2\d{12}$/.test(limpo)) {
    return null;
  }

  const candidatos = extrairCandidatosPluBalancaEan13(limpo);
  if (candidatos.length === 0) return null;

  const candidato =
    candidatos.find((c) => c.digitosPlu === (opcoes?.digitosPlu ?? 5)) || candidatos[0];
  const { digitosPlu, codigoProduto, payloadNumerico } = candidato;
  const modo = opcoes?.modoEtiqueta || 'auto';
  const precoKg = Number(precoVendaKg) || 0;

  // Detecta etiqueta em centavos (prefixos comerciais 28/29 ou payload >= 10000 com preço/kg cadastrado) vs peso em gramas
  const ehValorCentavos =
    modo === 'valor' ||
    (modo === 'auto' &&
      ((precoKg > 0 && (limpo.startsWith('28') || limpo.startsWith('29'))) ||
        (precoKg >= 10 && payloadNumerico >= 10000)));

  if (ehValorCentavos) {
    const valorTotal = Number((payloadNumerico / 100).toFixed(2));
    const pesoKg =
      precoKg > 0
        ? Number((valorTotal / precoKg).toFixed(3))
        : Number((payloadNumerico / 1000).toFixed(3));
    return {
      codigoProduto,
      digitosPlu,
      tipoDado: 'valor',
      pesoKg,
      valorTotal,
      valido: pesoKg > 0
    };
  }

  const pesoKg = Number((payloadNumerico / 1000).toFixed(3));
  const valorTotal = precoKg > 0 ? Number((pesoKg * precoKg).toFixed(2)) : undefined;

  return {
    codigoProduto,
    digitosPlu,
    tipoDado: 'peso',
    pesoKg,
    valorTotal,
    valido: pesoKg > 0
  };
}

export function resolverEtiquetaBalancaNoCatalogo<
  T extends {
    exclusivo_combo?: boolean | null;
    codigo_balanca?: number | string | null;
    codigo_interno?: string | null;
    codigo_barras?: string | null;
    preco_venda_varejo?: number | null;
  }
>(
  codigoBarras: string,
  produtos: T[],
  modoEtiqueta?: 'peso' | 'valor' | 'auto'
): { produto: T; decodificado: CodigoBalancaEan13Decodificado } | null {
  const candidatos = extrairCandidatosPluBalancaEan13(codigoBarras);
  if (candidatos.length === 0 || !Array.isArray(produtos) || produtos.length === 0) {
    return null;
  }

  const normSemZeros = (v: unknown): string => String(v ?? '').trim().replace(/^0+/, '');

  // 1ª passagem: match prioritário pelo campo dedicado codigo_balanca (4, 5 ou 6 dígitos)
  for (const cand of candidatos) {
    const prod = produtos.find(
      (p) =>
        p.exclusivo_combo !== true &&
        p.codigo_balanca !== null &&
        p.codigo_balanca !== undefined &&
        normSemZeros(p.codigo_balanca) === cand.codigoProduto
    );
    if (prod) {
      const precoKg = Number(prod.preco_venda_varejo || 0);
      const decodificado = decodificarEtiquetaBalancaEan13(
        codigoBarras,
        precoKg > 0 ? precoKg : undefined,
        { digitosPlu: cand.digitosPlu, modoEtiqueta }
      );
      if (decodificado?.valido) {
        return { produto: prod, decodificado };
      }
    }
  }

  // 2ª passagem: fallback pelo codigo_interno ou codigo_barras igual ao PLU extraído
  for (const cand of candidatos) {
    const prod = produtos.find(
      (p) =>
        p.exclusivo_combo !== true &&
        ((p.codigo_interno && normSemZeros(p.codigo_interno) === cand.codigoProduto) ||
          (p.codigo_barras && normSemZeros(p.codigo_barras) === cand.codigoProduto))
    );
    if (prod) {
      const precoKg = Number(prod.preco_venda_varejo || 0);
      const decodificado = decodificarEtiquetaBalancaEan13(
        codigoBarras,
        precoKg > 0 ? precoKg : undefined,
        { digitosPlu: cand.digitosPlu, modoEtiqueta }
      );
      if (decodificado?.valido) {
        return { produto: prod, decodificado };
      }
    }
  }

  return null;
}

/**
 * Schema de ajuste de pesagem na separação do pedido (Catálogo Online)
 */
export const ajustePesagemSeparacaoSchema = z.object({
  pedido_id: z.string().uuid(),
  item_pedido_id: z.string().min(1),
  loja_id: z.string().uuid(),
  peso_solicitado_kg: z.number().positive(),
  peso_real_kg: z.number().positive(),
  preco_unitario_kg: z.number().positive(),
  eh_caderneta: z.boolean().default(false)
});

export type AjustePesagemSeparacaoInput = z.infer<typeof ajustePesagemSeparacaoSchema>;
