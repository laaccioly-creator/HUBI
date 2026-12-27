export const UNIDADES_AFERIVEIS = ['KG', 'G', 'L', 'ML', 'M', 'CM'] as const;
export type UnidadeAferivel = (typeof UNIDADES_AFERIVEIS)[number];
export type GrandezaUnidade = 'peso' | 'volume' | 'comprimento' | 'unidade';

export interface MetadadosUnidadeAferivel {
  unidade: UnidadeAferivel;
  grandeza: Exclude<GrandezaUnidade, 'unidade'>;
  siglaLower: string;
  casasDecimais: number;
  step: number;
  subunidade?: UnidadeAferivel;
  fatorParaSubunidade?: number;
  fatorParaPrincipal?: number;
  unidadePrincipalGrupo: UnidadeAferivel;
  unidadeMenorGrupo: UnidadeAferivel;
  labelPrincipal: string;
  labelMenor: string;
  ehUnidadeMaior: boolean;
}

export const METADADOS_UNIDADE_AFERIVEL: Record<UnidadeAferivel, MetadadosUnidadeAferivel> = {
  KG: {
    unidade: 'KG',
    grandeza: 'peso',
    siglaLower: 'kg',
    casasDecimais: 3,
    step: 0.005,
    subunidade: 'G',
    fatorParaSubunidade: 1000,
    unidadePrincipalGrupo: 'KG',
    unidadeMenorGrupo: 'G',
    labelPrincipal: 'Por Kg',
    labelMenor: 'Por Gramas',
    ehUnidadeMaior: true
  },
  G: {
    unidade: 'G',
    grandeza: 'peso',
    siglaLower: 'g',
    casasDecimais: 0,
    step: 10,
    fatorParaPrincipal: 0.001,
    unidadePrincipalGrupo: 'KG',
    unidadeMenorGrupo: 'G',
    labelPrincipal: 'Por Kg',
    labelMenor: 'Por Gramas',
    ehUnidadeMaior: false
  },
  L: {
    unidade: 'L',
    grandeza: 'volume',
    siglaLower: 'L',
    casasDecimais: 3,
    step: 0.05,
    subunidade: 'ML',
    fatorParaSubunidade: 1000,
    unidadePrincipalGrupo: 'L',
    unidadeMenorGrupo: 'ML',
    labelPrincipal: 'Por Litro',
    labelMenor: 'Por ml',
    ehUnidadeMaior: true
  },
  ML: {
    unidade: 'ML',
    grandeza: 'volume',
    siglaLower: 'ml',
    casasDecimais: 0,
    step: 50,
    fatorParaPrincipal: 0.001,
    unidadePrincipalGrupo: 'L',
    unidadeMenorGrupo: 'ML',
    labelPrincipal: 'Por Litro',
    labelMenor: 'Por ml',
    ehUnidadeMaior: false
  },
  M: {
    unidade: 'M',
    grandeza: 'comprimento',
    siglaLower: 'm',
    casasDecimais: 2,
    step: 0.1,
    subunidade: 'CM',
    fatorParaSubunidade: 100,
    unidadePrincipalGrupo: 'M',
    unidadeMenorGrupo: 'CM',
    labelPrincipal: 'Por Metro',
    labelMenor: 'Por cm',
    ehUnidadeMaior: true
  },
  CM: {
    unidade: 'CM',
    grandeza: 'comprimento',
    siglaLower: 'cm',
    casasDecimais: 0,
    step: 5,
    fatorParaPrincipal: 0.01,
    unidadePrincipalGrupo: 'M',
    unidadeMenorGrupo: 'CM',
    labelPrincipal: 'Por Metro',
    labelMenor: 'Por cm',
    ehUnidadeMaior: false
  }
};

export interface RotulosGrandeza {
  tipo: 'peso' | 'volume' | 'comprimento' | 'misto';
  tituloModal: string;
  subtituloModal: string;
  tituloLista: string;
  rotuloBotaoAcao: string;
  rotuloConfirmar: string;
  tituloSucesso: string;
  labelCampoInput: string;
  verboWhatsapp: string;
  substantivoPluralWhatsapp: string;
  emojiWhatsapp: string;
  rotuloComparativoRecibo: string;
}

const SET_UNIDADES_AFERIVEIS = new Set<string>(UNIDADES_AFERIVEIS);

export function normalizarUnidadeAferivel(valor?: string | null): UnidadeAferivel | null {
  if (!valor) return null;
  const limpa = String(valor).trim().toUpperCase();
  if (SET_UNIDADES_AFERIVEIS.has(limpa)) {
    return limpa as UnidadeAferivel;
  }
  return null;
}

export function ehUnidadeAferivel(unidade?: string | null): boolean {
  return normalizarUnidadeAferivel(unidade) !== null;
}

export function obterGrandezaUnidade(unidade?: string | null): GrandezaUnidade {
  const norm = normalizarUnidadeAferivel(unidade);
  if (!norm) return 'unidade';
  return METADADOS_UNIDADE_AFERIVEL[norm].grandeza;
}

export function ehUnidadeDeMassa(unidade?: string | null): boolean {
  const norm = normalizarUnidadeAferivel(unidade);
  return norm === 'KG' || norm === 'G';
}

export function calcularPesoKgParaPersistencia(
  unidade?: string | null,
  quantidade?: number | null
): number | null {
  const norm = normalizarUnidadeAferivel(unidade);
  if (quantidade === null || quantidade === undefined) return null;
  const qtd = Number(quantidade);
  if (!Number.isFinite(qtd) || qtd < 0) return null;
  if (norm === 'KG') return Number(qtd.toFixed(3));
  if (norm === 'G') return Number((qtd / 1000).toFixed(3));
  return null;
}

type ObjetoUnidadeBasico = {
  unidade_medida?: string | null;
  tipo_unidade?: string | null;
  unidade?: string | null;
  produto?: { unidade_medida?: string | null; tipo_unidade?: string | null } | null;
  produtos?: { unidade_medida?: string | null; tipo_unidade?: string | null } | null;
};

type ObjetoVariacaoUnidade = {
  unidade_medida?: string | null;
  tipo_unidade?: string | null;
};

export function obterUnidadeItem(
  itemOuProduto?: ObjetoUnidadeBasico | null,
  variacao?: ObjetoVariacaoUnidade | null
): string {
  const candidatos = [
    variacao?.tipo_unidade,
    variacao?.unidade_medida,
    itemOuProduto?.tipo_unidade,
    itemOuProduto?.unidade_medida,
    itemOuProduto?.unidade,
    itemOuProduto?.produto?.tipo_unidade,
    itemOuProduto?.produto?.unidade_medida,
    itemOuProduto?.produtos?.tipo_unidade,
    itemOuProduto?.produtos?.unidade_medida
  ];

  for (const c of candidatos) {
    const norm = String(c ?? '').trim().toLowerCase();
    if (norm && norm !== 'un') {
      return norm;
    }
  }
  return 'un';
}

type ProdutoAferivelInput = {
  tipo_unidade?: string | null;
  unidade_medida?: string | null;
  unidade?: string | null;
  permite_fracionado?: boolean | null;
  venda_por_peso?: boolean | null;
  pesavel?: boolean | null;
  tipo_item?: string | null;
  produto?: { unidade_medida?: string | null; tipo_unidade?: string | null; venda_por_peso?: boolean | null; permite_fracionado?: boolean | null; tipo_item?: string | null } | null;
  produtos?: { unidade_medida?: string | null; tipo_unidade?: string | null; venda_por_peso?: boolean | null; permite_fracionado?: boolean | null; tipo_item?: string | null } | null;
};

type VariacaoAferivelInput = {
  id?: string | null;
  tipo_unidade?: string | null;
  unidade_medida?: string | null;
  venda_por_peso?: boolean | null;
  permite_fracionado?: boolean | null;
};

export function ehItemAferivel(
  produto?: ProdutoAferivelInput | null,
  variacao?: VariacaoAferivelInput | null
): boolean {
  if (!produto) return false;
  const tipoItem = String(produto.tipo_item || produto.produto?.tipo_item || produto.produtos?.tipo_item || '').trim().toLowerCase();
  if (tipoItem === 'servico') return false;

  const sigla = obterUnidadeItem(produto, variacao);
  if (ehUnidadeAferivel(sigla)) {
    return true;
  }

  return Boolean(
    produto.venda_por_peso === true ||
      produto.permite_fracionado === true ||
      produto.pesavel === true ||
      produto.produto?.venda_por_peso === true ||
      produto.produto?.permite_fracionado === true ||
      produto.produtos?.venda_por_peso === true ||
      produto.produtos?.permite_fracionado === true ||
      variacao?.venda_por_peso === true ||
      variacao?.permite_fracionado === true
  );
}

export function extrairUnidadesAferiveisDeItens(
  itens?: ReadonlyArray<object | null | undefined> | null
): UnidadeAferivel[] {
  if (!Array.isArray(itens) || itens.length === 0) return [];
  const encontradas = new Set<UnidadeAferivel>();

  for (const raw of itens) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as ProdutoAferivelInput & {
      peso_solicitado_kg?: number | null;
      variacao?: VariacaoAferivelInput | null;
    };
    const sigla = obterUnidadeItem(item, item.variacao ?? null);
    const norm = normalizarUnidadeAferivel(sigla);
    if (norm) {
      encontradas.add(norm);
    } else if (
      item.peso_solicitado_kg !== null &&
      item.peso_solicitado_kg !== undefined
    ) {
      encontradas.add('KG');
    } else if (ehItemAferivel(item, item.variacao ?? null)) {
      encontradas.add('KG');
    }
  }

  return Array.from(encontradas);
}

export function obterRotuloStatusAguardandoAfericao(
  itensOuUnidades?: ReadonlyArray<object | string | null | undefined> | null
): 'Aguardando Pesagem' | 'Aguardando Aferição' {
  if (!Array.isArray(itensOuUnidades) || itensOuUnidades.length === 0) {
    return 'Aguardando Pesagem';
  }

  let unidades: UnidadeAferivel[];
  if (typeof itensOuUnidades[0] === 'string' || itensOuUnidades[0] === null || itensOuUnidades[0] === undefined) {
    unidades = (itensOuUnidades as ReadonlyArray<string | null | undefined>)
      .map((u) => normalizarUnidadeAferivel(u))
      .filter((u): u is UnidadeAferivel => u !== null);
  } else {
    unidades = extrairUnidadesAferiveisDeItens(itensOuUnidades as ReadonlyArray<object | null | undefined>);
  }

  if (unidades.length === 0) return 'Aguardando Pesagem';
  const todasSaoMassa = unidades.every((u) => ehUnidadeDeMassa(u));
  return todasSaoMassa ? 'Aguardando Pesagem' : 'Aguardando Aferição';
}

export function obterRotulosGrandeza(
  unidades: Array<string | null | undefined>
): RotulosGrandeza {
  const grandezas = new Set<Exclude<GrandezaUnidade, 'unidade'>>();
  for (const u of unidades) {
    const g = obterGrandezaUnidade(u);
    if (g !== 'unidade') {
      grandezas.add(g);
    }
  }

  if (grandezas.size === 0 || (grandezas.size === 1 && grandezas.has('peso'))) {
    return {
      tipo: 'peso',
      tituloModal: 'Informar Peso',
      subtituloModal: 'Informe os pesos reais aferidos na balança para liberar o pagamento definitivo',
      tituloLista: 'Itens por Peso',
      rotuloBotaoAcao: 'Informar Peso',
      rotuloConfirmar: 'Confirmar Pesagem & Liberar Pagamento',
      tituloSucesso: 'Pesagem Confirmada com Sucesso!',
      labelCampoInput: 'Peso Aferido',
      verboWhatsapp: 'pesado',
      substantivoPluralWhatsapp: 'pesos aferidos',
      emojiWhatsapp: '⚖️',
      rotuloComparativoRecibo: 'Pesado'
    };
  }

  if (grandezas.size === 1 && grandezas.has('volume')) {
    return {
      tipo: 'volume',
      tituloModal: 'Informar Volume',
      subtituloModal: 'Informe os volumes reais aferidos para liberar o pagamento definitivo',
      tituloLista: 'Itens por Volume',
      rotuloBotaoAcao: 'Informar Volume',
      rotuloConfirmar: 'Confirmar Aferição & Liberar Pagamento',
      tituloSucesso: 'Aferição Confirmada com Sucesso!',
      labelCampoInput: 'Volume Aferido',
      verboWhatsapp: 'medido',
      substantivoPluralWhatsapp: 'volumes aferidos',
      emojiWhatsapp: '✅',
      rotuloComparativoRecibo: 'Aferido'
    };
  }

  if (grandezas.size === 1 && grandezas.has('comprimento')) {
    return {
      tipo: 'comprimento',
      tituloModal: 'Informar Medida',
      subtituloModal: 'Informe as medidas reais aferidas para liberar o pagamento definitivo',
      tituloLista: 'Itens por Medida',
      rotuloBotaoAcao: 'Informar Medida',
      rotuloConfirmar: 'Confirmar Aferição & Liberar Pagamento',
      tituloSucesso: 'Aferição Confirmada com Sucesso!',
      labelCampoInput: 'Medida Aferida',
      verboWhatsapp: 'medido',
      substantivoPluralWhatsapp: 'medidas aferidas',
      emojiWhatsapp: '📏',
      rotuloComparativoRecibo: 'Aferido'
    };
  }

  return {
    tipo: 'misto',
    tituloModal: 'Conferir Peso e Medidas',
    subtituloModal: 'Informe as quantidades reais aferidas para liberar o pagamento definitivo',
    tituloLista: 'Itens para Aferição',
    rotuloBotaoAcao: 'Aferir Itens',
    rotuloConfirmar: 'Confirmar Aferição & Liberar Pagamento',
    tituloSucesso: 'Aferição Confirmada com Sucesso!',
    labelCampoInput: 'Medida Aferida',
    verboWhatsapp: 'conferido',
    substantivoPluralWhatsapp: 'quantidades aferidas',
    emojiWhatsapp: '✅',
    rotuloComparativoRecibo: 'Aferido'
  };
}

export function formatarMedidaComUnidade(
  valor: number | string | null | undefined,
  unidade?: string | null
): string {
  const num = Number(valor) || 0;
  const norm = normalizarUnidadeAferivel(unidade);

  if (!norm) {
    const un = String(unidade || 'un').trim().toLowerCase();
    if (Math.abs(num % 1) > 0.0001) {
      return `${num.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} ${un}`;
    }
    return `${num.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} ${un}`;
  }

  const meta = METADADOS_UNIDADE_AFERIVEL[norm];
  let minFrac = meta.casasDecimais;
  let maxFrac = meta.casasDecimais;

  if (norm === 'M') {
    const arredondado2 = Math.round(num * 100) / 100;
    const precisa3 = Math.abs(num - arredondado2) > 0.0001;
    minFrac = 2;
    maxFrac = precisa3 ? 3 : 2;
  } else if (norm === 'G' || norm === 'ML' || norm === 'CM') {
    const ehInteiro = Math.abs(num % 1) < 0.0001;
    minFrac = 0;
    maxFrac = ehInteiro ? 0 : 2;
  }

  const formatado = num.toLocaleString('pt-BR', {
    minimumFractionDigits: minFrac,
    maximumFractionDigits: maxFrac
  });

  return `${formatado} ${meta.siglaLower}`;
}

const REGEX_EMBALAGEM_FECHADA_IA =
  /\b(?:frasco|garrafa|lata|long\s*neck|pet|pote|bisnaga|tubo|spray|aerosol|aerossol|sach[eê]|envelope|caixa|caixinha|cx|pacote|pct|blister|ampola|roll[\s-]?on|bast[aã]o|shampoo|condicionador|m[aá]scara\s+capilar|hidratante|lo[cç][aã]o|creme|s[eé]rum|protetor\s+solar|filtro\s+solar|desodorante|perfume|col[oô]nia|sabonete|gel\s+dental|creme\s+dental|esmalte|base|batom|refrigerante|cerveja|vinho|suco|iogurte|achocolatado|biscoito|bolacha|salgadinho|chocolate|macarr[aã]o|enlatado|conserva)\b/i;

const REGEX_VENDA_EXPLICITA_AFERIVEL_IA =
  /\b(?:a\s+granel|granel|por\s+quilo|por\s+kg|p\/\s*kg|\/\s*kg|\(\s*kg\s*\)|\(\s*quilo\s*\)|por\s+grama|por\s+g\b|p\/\s*g\b|\/\s*g\b|\(\s*g\s*\)|por\s+litro|por\s+l\b|p\/\s*l\b|\/\s*l\b|\(\s*l\s*\)|por\s+ml|\/\s*ml|\(\s*ml\s*\)|por\s+metro|p\/\s*m\b|\/\s*m\b|\(\s*m\s*\)|metro\s+linear|por\s+cm|\/\s*cm|\(\s*cm\s*\)|fracionad[oa]|balan[cç]a|pesad[oa]|no\s+peso|em\s+corte|a\s+corte|ao\s+corte|fatiad[oa]\s+a\s+granel|pe[cç]a\s+pesada|tecido\s+(?:por\s+)?metro)\b/i;

const REGEX_INDICACAO_MASSA_SEM_NUMERO_IA =
  /\b(?:kg|quilo|kilo|kilos|quilos)\b/i;

const REGEX_NUMERO_UNIDADE_EMBALAGEM_IA =
  /\b\d+(?:[.,]\d+)?\s*(?:ml|l|lt|lts|litros?|g|gr|gramas?|kg|kilos?|mg|cm|mm|m|metros?)\b/i;

/**
 * Trava defensiva para unidades retornadas pela IA no cadastro automático.
 * Evita gravar G, ML, L, KG, M ou CM quando o valor veio apenas do conteúdo
 * da embalagem (ex.: "Shampoo 300ml", "Protetor Solar 40g", "Refrigerante 2L").
 * Na ausência de indicação explícita de venda a granel/peso/medida, retorna 'un'.
 */
export function resolverUnidadeVendaSeguraIA(
  unidadeSugerida?: string | null,
  textoProduto?: string | null,
  ehServico = false
): string {
  if (ehServico) return 'un';
  const norm = String(unidadeSugerida || '').trim().toUpperCase();
  if (!norm) return 'un';

  if (!ehUnidadeAferivel(norm)) {
    return norm.toLowerCase();
  }

  const texto = String(textoProduto || '').trim();
  if (!texto) return 'un';

  if (REGEX_VENDA_EXPLICITA_AFERIVEL_IA.test(texto)) {
    return norm.toLowerCase();
  }

  if (REGEX_EMBALAGEM_FECHADA_IA.test(texto)) {
    return 'un';
  }

  if (
    (norm === 'KG' || norm === 'G') &&
    REGEX_INDICACAO_MASSA_SEM_NUMERO_IA.test(texto) &&
    !REGEX_NUMERO_UNIDADE_EMBALAGEM_IA.test(texto)
  ) {
    return norm.toLowerCase();
  }

  return 'un';
}
