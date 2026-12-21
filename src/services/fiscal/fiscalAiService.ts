import { supabase } from '../../lib/supabase';
import {
  SugestaoFiscalCliente,
  SugestaoFiscalProduto,
} from './fiscalTypes';

const TIMEOUT_IA_FISCAL_MS = 18000;
const UNIDADES_TRIBUTAVEIS_PADRAO = new Set([
  'UN',
  'KG',
  'G',
  'LT',
  'ML',
  'CX',
  'PC',
  'MT',
  'M2',
  'M3',
  'PAR',
  'FD',
  'DZ',
]);

function extrairTextoGeminiProxy(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as Record<string, unknown>;
  const candidates = (obj.candidates || (obj.data as Record<string, unknown> | undefined)?.candidates) as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined;
  const texto = candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof texto === 'string' ? texto : '';
}

function extrairJsonObjeto(raw: string): Record<string, unknown> | null {
  const limpo = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const match = limpo.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function invocarGeminiProxyFiscal(
  prompt: string,
  lojaId?: string,
  systemText?: string
): Promise<string> {
  const requestBody: Record<string, unknown> = {
    ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 700,
    },
  };

  const requisicao = supabase.functions.invoke('gemini-proxy', {
    body: {
      perfil: 'economico',
      action: 'generateContent',
      ...(lojaId ? { loja_id: lojaId } : {}),
      requestBody,
    },
  });

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error('Tempo limite excedido ao consultar classificação fiscal com IA.')),
      TIMEOUT_IA_FISCAL_MS
    )
  );

  const { data, error } = await Promise.race([requisicao, timeoutPromise]);
  if (error) {
    throw new Error(error.message || 'Falha ao consultar serviço de IA fiscal.');
  }
  if (data && (data.ok === false || data.timeout)) {
    throw new Error(
      String(data.error || 'Serviço de IA indisponível no momento para sugestão fiscal.')
    );
  }

  return extrairTextoGeminiProxy(data);
}

function formatarCpfCnpj(digitosRaw: string): string {
  const d = digitosRaw.replace(/\D/g, '');
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  if (d.length === 14) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  return digitosRaw.trim();
}

async function consultarViaCepSeguro(cepRaw: string): Promise<{
  cep?: string;
  rua?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
} | null> {
  const cepLimpo = cepRaw.replace(/\D/g, '');
  if (cepLimpo.length !== 8) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    if (json.erro) return null;
    return {
      cep: `${cepLimpo.slice(0, 5)}-${cepLimpo.slice(5)}`,
      rua: typeof json.logradouro === 'string' ? json.logradouro.trim() : undefined,
      bairro: typeof json.bairro === 'string' ? json.bairro.trim() : undefined,
      cidade: typeof json.localidade === 'string' ? json.localidade.trim() : undefined,
      estado: typeof json.uf === 'string' ? json.uf.trim().toUpperCase().slice(0, 2) : undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const fiscalAiService = {
  /**
   * Sugere NCM, CEST, CFOP, CSOSN, Origem e Unidade Tributável usando gemini-proxy (Zero-Trust).
   */
  async sugerirDadosFiscaisProduto(params: {
    lojaId?: string;
    nome: string;
    descricao?: string;
    categoriaNome?: string;
    codigoBarras?: string;
    unidadeMedida?: string;
    regimeTributario?: string;
  }): Promise<SugestaoFiscalProduto> {
    const nomeLimpo = params.nome.trim();
    if (!nomeLimpo) {
      throw new Error('Informe ao menos o nome do produto antes de preencher os dados fiscais com IA.');
    }

    const systemText =
      'Você é um especialista tributário brasileiro focado em NFC-e e NF-e no Simples Nacional e Regime Normal. Responda APENAS com um objeto JSON válido, sem markdown e sem texto fora do JSON.';

    const prompt = [
      'Sugira a classificação fiscal brasileira mais provável para o produto abaixo:',
      `- Nome: ${nomeLimpo}`,
      params.categoriaNome ? `- Categoria: ${params.categoriaNome.trim()}` : '',
      params.descricao ? `- Descrição: ${params.descricao.trim().slice(0, 250)}` : '',
      params.codigoBarras ? `- EAN/GTIN: ${params.codigoBarras.trim()}` : '',
      params.unidadeMedida ? `- Unidade comercial: ${params.unidadeMedida.trim()}` : '',
      params.regimeTributario ? `- Regime da loja: ${params.regimeTributario}` : '',
      '',
      'Retorne exatamente as chaves:',
      '{',
      '  "ncm": "8 dígitos numéricos sem pontos",',
      '  "cest": "7 dígitos numéricos sem pontos se sujeito a ST, ou string vazia",',
      '  "cfop_padrao": "4 dígitos (ex: 5102 venda mercadoria adquirida, 5405 venda com ST)",',
      '  "csosn_padrao": "3 dígitos Simples Nacional (ex: 102 tributada sem permissão crédito, 500 ICMS cobrado anteriormente por ST)",',
      '  "origem_mercadoria": 0,',
      '  "unidade_tributavel": "sigla curta em maiúsculo (UN, KG, LT, CX, PC, MT, PAR)",',
      '  "justificativa": "explicação objetiva em 1 frase"',
      '}',
    ]
      .filter(Boolean)
      .join('\n');

    const textoResposta = await invocarGeminiProxyFiscal(prompt, params.lojaId, systemText);
    const parsed = extrairJsonObjeto(textoResposta);

    if (!parsed) {
      throw new Error('Não foi possível interpretar a sugestão fiscal da IA. Tente novamente.');
    }

    const ncmDigits = String(parsed.ncm ?? '').replace(/\D/g, '').slice(0, 8);
    const cestDigits = String(parsed.cest ?? '').replace(/\D/g, '').slice(0, 7);
    const cfopDigits = String(parsed.cfop_padrao ?? '').replace(/\D/g, '').slice(0, 4);
    const csosnDigits = String(parsed.csosn_padrao ?? '').replace(/\D/g, '').slice(0, 3);
    const origemNum = Number(parsed.origem_mercadoria ?? 0);
    const unRaw = String(parsed.unidade_tributavel ?? params.unidadeMedida ?? 'UN')
      .trim()
      .toUpperCase()
      .slice(0, 10);

    return {
      ncm: ncmDigits.length === 8 ? ncmDigits : '',
      cest: cestDigits.length === 7 ? cestDigits : '',
      cfop_padrao: cfopDigits.length === 4 ? cfopDigits : '5102',
      csosn_padrao: csosnDigits.length === 3 ? csosnDigits : '102',
      origem_mercadoria:
        Number.isInteger(origemNum) && origemNum >= 0 && origemNum <= 8 ? origemNum : 0,
      unidade_tributavel: UNIDADES_TRIBUTAVEIS_PADRAO.has(unRaw) ? unRaw : unRaw || 'UN',
      justificativa:
        typeof parsed.justificativa === 'string' && parsed.justificativa.trim()
          ? parsed.justificativa.trim()
          : 'Sugestão fiscal aplicada com base no perfil do produto.',
    };
  },

  /**
   * Normaliza documento, padroniza endereço via ViaCEP e sugere Indicador de IE via gemini-proxy.
   */
  async sugerirDadosFiscaisCliente(params: {
    lojaId?: string;
    nome?: string;
    cpfCnpj?: string;
    inscricaoEstadual?: string;
    cep?: string;
    rua?: string;
    numero?: string;
    complemento?: string;
    bairro?: string;
    cidade?: string;
    estado?: string;
    textoLivre?: string;
  }): Promise<SugestaoFiscalCliente> {
    const docDigits = String(params.cpfCnpj || '').replace(/\D/g, '');
    const cepTexto =
      params.cep?.replace(/\D/g, '') ||
      params.textoLivre?.match(/\b(\d{5}-?\d{3})\b/)?.[1]?.replace(/\D/g, '') ||
      '';

    const viaCep = cepTexto.length === 8 ? await consultarViaCepSeguro(cepTexto) : null;

    const ieLimpa = String(params.inscricaoEstadual || '').trim();
    const indicadorInferido: 1 | 2 | 9 =
      docDigits.length === 14
        ? ieLimpa && !/^isento$/i.test(ieLimpa)
          ? 1
          : /^isento$/i.test(ieLimpa)
          ? 2
          : 9
        : 9;

    const temTextoParaEstruturar = Boolean(params.textoLivre?.trim()) || docDigits.length === 14;
    if (!temTextoParaEstruturar) {
      return {
        ...(docDigits ? { cpfCnpj: formatarCpfCnpj(docDigits) } : {}),
        indicadorIe: indicadorInferido,
        ...(ieLimpa ? { inscricaoEstadual: ieLimpa.replace(/\D/g, '') } : {}),
        ...(viaCep || {}),
        observacao:
          viaCep
            ? 'Endereço padronizado via CEP e indicador de IE ajustado para NF-e.'
            : 'Documento e indicador de IE normalizados para NF-e.',
      };
    }

    const systemText =
      'Você é um assistente de padronização cadastral para emissão de NF-e no Brasil. Responda APENAS com um objeto JSON válido, sem markdown.';

    const prompt = [
      'Normalize os dados cadastrais para o padrão NF-e brasileiro:',
      `- Tipo de pessoa detectado: ${docDigits.length === 14 ? 'Pessoa Jurídica (CNPJ)' : docDigits.length === 11 ? 'Pessoa Física (CPF)' : 'Não informado'}`,
      params.inscricaoEstadual ? `- Inscrição Estadual informada: ${params.inscricaoEstadual}` : '',
      params.textoLivre ? `- Texto livre de endereço: ${params.textoLivre.trim().slice(0, 300)}` : '',
      viaCep?.cidade ? `- CEP consultado (${viaCep.cep}): ${viaCep.rua || ''}, ${viaCep.bairro || ''}, ${viaCep.cidade}-${viaCep.estado}` : '',
      '',
      'Retorne JSON com:',
      '{',
      '  "indicador_ie": 9,',
      '  "inscricao_estadual": "apenas dígitos ou vazio",',
      '  "cep": "00000-000 ou vazio",',
      '  "rua": "logradouro sem número",',
      '  "numero": "número ou S/N",',
      '  "complemento": "complemento ou vazio",',
      '  "bairro": "bairro",',
      '  "cidade": "município",',
      '  "estado": "UF com 2 letras maiúsculas",',
      '  "observacao": "resumo curto da validação"',
      '}',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const textoResposta = await invocarGeminiProxyFiscal(prompt, params.lojaId, systemText);
      const parsed = extrairJsonObjeto(textoResposta);
      if (parsed) {
        const indRaw = Number(parsed.indicador_ie ?? indicadorInferido);
        const indicadorIe: 1 | 2 | 9 = indRaw === 1 || indRaw === 2 || indRaw === 9 ? indRaw : indicadorInferido;
        const ufRaw = String(parsed.estado || viaCep?.estado || params.estado || '')
          .trim()
          .toUpperCase()
          .slice(0, 2);

        return {
          ...(docDigits ? { cpfCnpj: formatarCpfCnpj(docDigits) } : {}),
          indicadorIe,
          inscricaoEstadual:
            indicadorIe === 1
              ? String(parsed.inscricao_estadual || ieLimpa).replace(/\D/g, '')
              : '',
          cep: viaCep?.cep || (typeof parsed.cep === 'string' && parsed.cep.trim() ? parsed.cep.trim() : params.cep),
          rua: viaCep?.rua || (typeof parsed.rua === 'string' && parsed.rua.trim() ? parsed.rua.trim() : params.rua),
          numero: typeof parsed.numero === 'string' && parsed.numero.trim() ? parsed.numero.trim() : params.numero,
          complemento:
            typeof parsed.complemento === 'string' && parsed.complemento.trim()
              ? parsed.complemento.trim()
              : params.complemento,
          bairro: viaCep?.bairro || (typeof parsed.bairro === 'string' && parsed.bairro.trim() ? parsed.bairro.trim() : params.bairro),
          cidade: viaCep?.cidade || (typeof parsed.cidade === 'string' && parsed.cidade.trim() ? parsed.cidade.trim() : params.cidade),
          estado: ufRaw || params.estado,
          observacao:
            typeof parsed.observacao === 'string' && parsed.observacao.trim()
              ? parsed.observacao.trim()
              : 'Dados cadastrais validados para padrão NF-e.',
        };
      }
    } catch {
      // Fallback determinístico caso a IA oscile
    }

    return {
      ...(docDigits ? { cpfCnpj: formatarCpfCnpj(docDigits) } : {}),
      indicadorIe: indicadorInferido,
      ...(ieLimpa ? { inscricaoEstadual: ieLimpa.replace(/\D/g, '') } : {}),
      ...(viaCep || {}),
      observacao: 'Normalização fiscal aplicada com base no documento e CEP informados.',
    };
  },
};
