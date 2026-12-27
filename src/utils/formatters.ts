import { formatarDataLocal, formatarDataHoraLocal } from './dateTime';
import { ehItemAferivel, ehUnidadeAferivel, formatarMedidaComUnidade } from './unidadesAferiveis';

export interface FormatarMoedaOpcoes {
  semSimbolo?: boolean;
}

/**
 * Formata qualquer valor numérico/string para moeda brasileira (pt-BR).
 * Ex: 42 -> "R$ 42,00" ou "42,00" (se semSimbolo: true)
 * Ex: 1250.5 -> "R$ 1.250,50" ou "1.250,50"
 * Ponto (.) como separador de milhar e vírgula (,) como separador de centavos, 2 casas fixas.
 */
export const formatarMoeda = (
  valor: number | string | null | undefined,
  opcoes?: FormatarMoedaOpcoes
): string => {
  if (valor === null || valor === undefined || valor === '') {
    return opcoes?.semSimbolo ? '0,00' : 'R$ 0,00';
  }
  let num: number;
  if (typeof valor === 'number') {
    num = isNaN(valor) ? 0 : valor;
  } else {
    const limpo = String(valor).trim().replace('R$', '').trim();
    if (limpo.includes(',') && limpo.includes('.')) {
      num = parseFloat(limpo.replace(/\./g, '').replace(',', '.')) || 0;
    } else if (limpo.includes(',')) {
      num = parseFloat(limpo.replace(',', '.')) || 0;
    } else {
      num = parseFloat(limpo) || 0;
    }
  }

  if (isNaN(num)) {
    return opcoes?.semSimbolo ? '0,00' : 'R$ 0,00';
  }

  const formatado = num.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return opcoes?.semSimbolo ? formatado : `R$ ${formatado}`;
};

/**
 * Converte valor digitado com máscara ou vírgula de volta para float limpo do PostgreSQL.
 * Ex: "1.250,50" -> 1250.50
 * Ex: "42" -> 42.00
 * Ex: "68,6" -> 68.60
 */
export const parseMoedaBanco = (valor: string | number | null | undefined): number => {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') return isNaN(valor) ? 0 : valor;
  const limpo = String(valor).trim().replace('R$', '').trim();
  if (!limpo) return 0;

  // Se tiver tanto ponto quanto vírgula (ex: "1.250,50" ou "1,250.50")
  if (limpo.includes(',') && limpo.includes('.')) {
    const num = parseFloat(limpo.replace(/\./g, '').replace(',', '.'));
    return isNaN(num) ? 0 : num;
  }

  // Se tiver apenas vírgula (ex: "12,50" ou "1250,50")
  if (limpo.includes(',')) {
    const num = parseFloat(limpo.replace(',', '.'));
    return isNaN(num) ? 0 : num;
  }

  // Se tiver múltiplos pontos (ex: "1.000.000"), são separadores de milhar sem centavos
  const partesPonto = limpo.split('.');
  if (partesPonto.length > 2) {
    const num = parseFloat(limpo.replace(/\./g, ''));
    return isNaN(num) ? 0 : num;
  }

  // Decimal padrão JS / PostgreSQL (ex: "12.00", "25.00", "1250.50") ou inteiro puro ("42")
  const numero = parseFloat(limpo);
  return isNaN(numero) ? 0 : numero;
};

export const formatarValorBRL = (valor: number | string | null | undefined): string => {
  return formatarMoeda(valor, { semSimbolo: true });
};

export const formatarData = (dataIso?: string | null): string => {
  if (!dataIso) return '-';
  return formatarDataLocal(dataIso);
};

export const formatarDataHora = (dataIso?: string | null): string => {
  if (!dataIso) return '-';
  return formatarDataHoraLocal(dataIso);
};

export const MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO =
  'Número de telefone inválido. Informe o celular completo com DDI + DDD + 9 dígitos (13 dígitos no total, ex.: 5585999997010).';

export interface ResultadoValidacaoCelularBrasil {
  valido: boolean;
  telefone13: string;
  telefoneNacional11: string;
  telefoneLegado12: string;
  erro?: string;
}

const REGEX_CELULAR_NACIONAL_11 = /^[1-9]{2}9\d{8}$/;
const REGEX_CELULAR_DDI_13 = /^55[1-9]{2}9\d{8}$/;

/**
 * Normaliza e valida estritamente um celular brasileiro no padrão de 13 dígitos (`55` + DDD + 9 + 8 dígitos).
 * - Remove todos os caracteres não numéricos.
 * - Se tiver 11 dígitos nacionais (DDD + 9 + 8 dígitos), prefixa `55` automaticamente para fechar 13 dígitos.
 * - Se tiver 13 dígitos iniciando com `55`, exige o padrão completo (`55` + DDD + 9 + 8 dígitos).
 * - Nunca trunca nem remove o 9º dígito; rejeita 12 dígitos ou qualquer tamanho distinto de 13 após normalizar.
 */
export const validarENormalizarCelularBrasil = (
  valor?: string | null
): ResultadoValidacaoCelularBrasil => {
  if (!valor) {
    return {
      valido: false,
      telefone13: '',
      telefoneNacional11: '',
      telefoneLegado12: '',
      erro: MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO
    };
  }

  let digits = String(valor).replace(/\D/g, '');
  while (digits.startsWith('5555') && digits.length >= 14) {
    digits = digits.slice(2);
  }

  let telefone13 = '';
  if (digits.length === 11 && REGEX_CELULAR_NACIONAL_11.test(digits)) {
    telefone13 = `55${digits}`;
  } else if (digits.length === 13 && REGEX_CELULAR_DDI_13.test(digits)) {
    telefone13 = digits;
  }

  if (!telefone13 || telefone13.length !== 13) {
    return {
      valido: false,
      telefone13: '',
      telefoneNacional11: '',
      telefoneLegado12: '',
      erro: MENSAGEM_ERRO_TELEFONE_CELULAR_INVALIDO
    };
  }

  const telefoneNacional11 = telefone13.slice(2);
  const telefoneLegado12 = `${telefone13.slice(0, 4)}${telefone13.slice(5)}`;

  return {
    valido: true,
    telefone13,
    telefoneNacional11,
    telefoneLegado12
  };
};

/**
 * Extrai os dígitos nacionais do telefone brasileiro sem suprimir o 9º dígito.
 * Remove DDI `55` único quando acompanhado de 10 ou 11 dígitos nacionais (total 12 ou 13).
 */
export const extrairDigitosTelefoneNacional = (valor?: string | null): string => {
  if (!valor) return '';
  let digits = String(valor).replace(/\D/g, '');
  if (!digits) return '';

  while (digits.startsWith('5555') && digits.length >= 14) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits.slice(2);
  }

  return digits;
};

/**
 * Normaliza número de telefone armazenando apenas dígitos com DDI 55 (ex: 5585997374372),
 * preservando integralmente o 9º dígito e sem truncar números inválidos.
 */
export const normalizarTelefoneComDDI = (tel?: string | null): string => {
  if (!tel) return '';
  let digits = String(tel).replace(/\D/g, '');
  if (!digits) return '';

  while (digits.startsWith('5555') && digits.length >= 14) {
    digits = digits.slice(2);
  }

  if (digits.length === 11 && REGEX_CELULAR_NACIONAL_11.test(digits)) {
    return `55${digits}`;
  }

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }

  if (digits.length === 10 || digits.length === 11) {
    return digits.startsWith('55') ? digits : `55${digits}`;
  }

  return digits;
};

export const formatarTelefone = (tel?: string | null): string => {
  if (!tel) return '';
  let digits = String(tel).replace(/\D/g, '');
  while (digits.startsWith('5555') && digits.length >= 14) {
    digits = digits.slice(2);
  }
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return tel;
};

/**
 * Gera e-mail sintético determinístico para autenticação de operadores no Supabase Auth
 */
export const gerarEmailSintetico = (telefone: string): string => {
  const norm = normalizarTelefoneComDDI(telefone);
  return `${norm}@hubi.app`;
};

/**
 * Aplica máscara dinâmica de telefone/celular sem cortar ou remover o 9º dígito:
 * - 1..11 dígitos: `(DD) XXXXX-XXXX` / `(DD) XXXX-XXXX`
 * - 12 dígitos com DDI `55`: `+55 (DD) XXXX-XXXX` (preservado para bloqueio explícito na validação)
 * - 13 dígitos com DDI `55`: `+55 (DD) XXXXX-XXXX`
 * - Demais quantidades: mantém todos os dígitos sem truncamento silencioso
 */
export const formatarTelefoneInput = (valor: string): string => {
  let digits = String(valor || '').replace(/\D/g, '');
  if (!digits) return '';

  while (digits.startsWith('5555') && digits.length >= 14) {
    digits = digits.slice(2);
  }

  if (digits.startsWith('55') && digits.length === 13) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }

  if (digits.startsWith('55') && digits.length === 12) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }

  if (digits.length > 11) {
    return digits;
  }

  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

/**
 * Limpa e extrai a observação real de um pedido, removendo tags técnicas de sistema
 * ([PAG_PREVISTO:...], [DESCONTO_PERC:...], <!--HUBI_HISTORICO:...-->) e cabeçalhos legados
 * automáticos de cliente gerados pelo catálogo público (ex: "Cliente: Nome (Fone). CPF/CNPJ: ... E-mail: ...").
 */
export const extrairObservacaoLimpa = (obs?: string | null): string => {
  if (!obs || typeof obs !== 'string') return '';

  let limpa = obs
    .replace(/\[PAG_PREVISTO:.*?\]/g, '')
    .replace(/\[DESCONTO_PERC:[0-9.]+\]/g, '')
    .replace(/<!--HUBI_HISTORICO:.*?-->/g, '')
    .trim();

  // Padrão 1: Gerado pelo Catálogo com Telefone entre parênteses: "Cliente: Nome (11999999999)..."
  const matchCatalogo = limpa.match(/^Cliente:\s*.*?(?:\(\+?\d+.*?\))(?:[\s\S]*?)(?:\.\s*Obs:\s*([\s\S]*)|$)/i);
  if (matchCatalogo) {
    return matchCatalogo[1] ? matchCatalogo[1].trim() : '';
  }

  // Padrão 2: Gerado pelo Catálogo com CPF/CNPJ ou E-mail ou Cupom no cabeçalho
  const matchCatalogo2 = limpa.match(/^Cliente:\s*.*?(?:CPF\/CNPJ:|E-mail:|\[Cupom:)(?:[\s\S]*?)(?:\.\s*Obs:\s*([\s\S]*)|$)/i);
  if (matchCatalogo2) {
    return matchCatalogo2[1] ? matchCatalogo2[1].trim() : '';
  }

  return limpa;
};

/**
 * Identifica se um produto opera explicitamente sob regime de peso ou venda fracionada.
 * Produtos comuns embalados (ex.: 50g, 200ml, 1L) permanecem com venda_fracionada desligada por padrão.
 */
export const ehProdutoFracionado = (produto?: {
  tipo_unidade?: string | null;
  unidade_medida?: string | null;
  permite_fracionado?: boolean | null;
  venda_por_peso?: boolean | null;
  tipo_item?: string | null;
} | null): boolean => {
  return ehItemAferivel(produto);
};

/**
 * Normaliza e obtém a sigla da unidade de medida do produto para exibição
 */
export const obterSiglaUnidade = (produto?: {
  tipo_unidade?: string | null;
  unidade_medida?: string | null;
  permite_fracionado?: boolean | null;
  venda_por_peso?: boolean | null;
} | null): string => {
  if (!produto) return 'un';
  const tipoUn = (produto.tipo_unidade || '').trim().toLowerCase();
  const unMedida = (produto.unidade_medida || '').trim().toLowerCase();
  if (tipoUn && tipoUn !== 'un') return tipoUn;
  if (unMedida && unMedida !== 'un') return unMedida;
  if (produto.venda_por_peso === true || produto.permite_fracionado === true) return 'kg';
  return tipoUn || unMedida || 'un';
};

/**
 * Formata a quantidade para apresentação na UI ou cupom.
 * Itens pesáveis/fracionados recebem 3 casas decimais (ex: 1,250 kg).
 * Itens unitários recebem formatação inteira ou até 3 casas caso haja fração.
 */
export const formatarQuantidadeUnidade = (
  quantidade: number | string | null | undefined,
  unidade?: string | null
): string => {
  const num = Number(quantidade) || 0;
  const un = (unidade || 'un').trim().toLowerCase();

  if (ehUnidadeAferivel(un)) {
    return formatarMedidaComUnidade(num, un);
  }

  const ehPeso = num % 1 !== 0;

  if (ehPeso) {
    const formatado = num.toLocaleString('pt-BR', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3
    });
    return `${formatado} ${un}`;
  }

  return `${num} ${un}`;
};

/**
 * Formata a linha de cálculo comercial:
 * Ex fracionado: "1,250 kg x R$ 6,40/kg = R$ 8,00"
 * Ex unitário:   "2 un x R$ 10,00/un = R$ 20,00"
 */
export const formatarLinhaCalculoItem = (
  quantidade: number,
  precoUnitario: number,
  unidade?: string | null
): string => {
  const un = (unidade || 'un').trim().toLowerCase();
  const subtotal = Number((quantidade * precoUnitario).toFixed(2));
  const ehFrac = ['kg', 'g', 'l', 'ml', 'm', 'cm'].includes(un) || quantidade % 1 !== 0;

  const qtdTexto = ehFrac
    ? `${quantidade.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} ${un}`
    : `${quantidade} ${un}`;

  return `${qtdTexto} x ${formatarMoeda(precoUnitario)}/${un} = ${formatarMoeda(subtotal)}`;
};

