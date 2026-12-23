import { supabase } from '../lib/supabase';
import { Loja } from '../types';
import {
  calcularScoreEstritoModeloJev,
  criarChaveCacheEscopada,
  type EntradaCacheSessao,
  lerCacheHibridoSessao,
  salvarCacheHibridoSessao,
} from './catalogJevService';
import { buscarEspecificacoesProdutoSerper } from './serpApiService';
import { obterTermoEspecificoTaxonomia } from '../utils/categoriasHierarquia';
import { typesafeService, type PerguntaTypeSafe } from './typesafeService';
import { montarBlocoIdentidadeLojaIA } from './identidadeLojaIaService';

export type CanalDescricaoComercial = 'cadastro' | 'mercado_livre' | 'shopee';

export interface AtributoTecnicoDescricao {
  nome: string;
  valor: string;
}

export interface ParametrosDescricaoComercialProfissional {
  nome: string;
  tipo?: 'produto' | 'servico';
  duracaoMinutos?: number | null;
  localPrestacao?: 'loja' | 'externo' | 'ambos' | null;
  marca?: string | null;
  modelo?: string | null;
  categoriaNome?: string | null;
  subcategoriaNome?: string | null;
  grupoNome?: string | null;
  trilhaCategoria?: string | null;
  descricaoAtual?: string | null;
  codigoBarras?: string | null;
  atributosTecnicos?: AtributoTecnicoDescricao[];
  pesoKg?: number | null;
  alturaCm?: number | null;
  larguraCm?: number | null;
  comprimentoCm?: number | null;
  segmentoLoja?: string | null;
  especialidadeLoja?: string | null;
  loja?: (Partial<Loja> & { id?: string; serper_api_key?: string | null; segmento?: string | null; sobre_loja?: string | null }) | null;
  canal?: CanalDescricaoComercial;
  forcarRegeneracao?: boolean;
  snippetsWebExternos?: Array<{ titulo: string; snippet: string; fonte: string }>;
}

const TAMANHO_MINIMO_DESCRICAO_EXISTENTE = 350;
const TAMANHO_ALVO_MIN = 900;
const TAMANHO_ALVO_MAX = 2200;
const TIMEOUT_GEMINI_DESCRICAO_MS = 18000;

const FRASES_GENERICAS_PROIBIDAS: RegExp[] = [
  /equipamento\/produto selecionado/i,
  /produto selecionado com alto padr[aã]o de qualidade/i,
  /alto padr[aã]o de qualidade,\s*desempenho confi[aá]vel/i,
  /qualidade garantida para o seu dia a dia/i,
  /solu[cç][aã]o completa e versátil para diversas necessidades/i,
  /ideal para quem busca praticidade,\s*efici[eê]ncia e durabilidade/i,
];

const cacheDescricaoProfissionalMemoria = new Map<string, EntradaCacheSessao<string>>();

/**
 * Sanitiza uma descrição comercial para texto puro (`plain_text`) compatível com
 * Mercado Livre e Shopee, removendo HTML, marcações Markdown e excesso de quebras.
 */
export function sanitizarDescricaoPlainText(texto: string): string {
  if (!texto || !texto.trim()) return '';

  let limpo = texto
    .replace(/\r\n/g, '\n')
    // Remove blocos markdown de código mantendo o conteúdo
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/```/g, '')
    // Remove tags HTML caso algum retorno inclua
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    // Remove negrito/itálico/títulos markdown
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();

  if (
    (limpo.startsWith('"') && limpo.endsWith('"')) ||
    (limpo.startsWith("'") && limpo.endsWith("'"))
  ) {
    limpo = limpo.slice(1, -1).trim();
  }

  // Padroniza marcadores de lista e cabeçalhos oficiais
  limpo = limpo
    .replace(/^[ \t]*[\*]\s+/gm, '• ')
    .replace(/^[ \t]*principais diferenciais\s*:?\s*$/gim, 'PRINCIPAIS DIFERENCIAIS:')
    .replace(/^[ \t]*especifica[cç][oõ]es t[eé]cnicas\s*:?\s*$/gim, 'ESPECIFICAÇÕES TÉCNICAS:')
    .replace(/^[ \t]*conte[uú]do da embalagem\s*:?\s*$/gim, 'CONTEÚDO DA EMBALAGEM:')
    .replace(/^[ \t]*garantia e envio\s*:?\s*$/gim, 'GARANTIA E ENVIO:')
    .replace(/^[ \t]*como funciona\s*\/\s*etapas do atendimento\s*:?\s*$/gim, 'COMO FUNCIONA / ETAPAS DO ATENDIMENTO:')
    .replace(/^[ \t]*principais benef[ií]cios\s*:?\s*$/gim, 'PRINCIPAIS BENEFÍCIOS:')
    .replace(/^[ \t]*recomenda[cç][oõ]es e cuidados\s*:?\s*$/gim, 'RECOMENDAÇÕES E CUIDADOS:')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return limpo;
}

/**
 * Avalia se a descrição atual precisa ser regenerada com IA:
 * menor que 350 caracteres ou contendo chavões genéricos sem ficha técnica real.
 */
export function descricaoEhGenericaOuCurta(descricao?: string | null): boolean {
  const limpa = sanitizarDescricaoPlainText(descricao || '');
  if (!limpa || limpa.length < TAMANHO_MINIMO_DESCRICAO_EXISTENTE) {
    return true;
  }

  const contemFraseGenerica = FRASES_GENERICAS_PROIBIDAS.some((regex) => regex.test(limpa));
  if (contemFraseGenerica) {
    return true;
  }

  return false;
}

function extrairTextoRespostaGeminiProxy(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const candidatos = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates;
  if (!Array.isArray(candidatos) || candidatos.length === 0) return '';
  const parts = candidatos[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

function ajustarLimiteMaximoPlainText(
  texto: string,
  limiteMax = TAMANHO_ALVO_MAX,
  ehServico = false
): string {
  if (texto.length <= limiteMax) return texto;

  if (ehServico) {
    const corte = texto.slice(0, limiteMax);
    const ultimaQuebra = corte.lastIndexOf('\n');
    return (ultimaQuebra > Math.floor(limiteMax * 0.6) ? corte.slice(0, ultimaQuebra) : corte).trim();
  }

  const blocoGarantia = [
    'GARANTIA E ENVIO:',
    '• Produto novo, original e com nota fiscal.',
    '• Envio rápido e seguro com embalagem reforçada.',
    '• Suporte pós-venda dedicado para tirar qualquer dúvida.',
  ].join('\n');

  const idxGarantia = texto.search(/\n\nGARANTIA E ENVIO:/i);
  const rodape = idxGarantia >= 0 ? texto.slice(idxGarantia).trim() : blocoGarantia;
  const corpo = idxGarantia >= 0 ? texto.slice(0, idxGarantia).trim() : texto;

  const espacoCorpo = limiteMax - rodape.length - 2;
  if (espacoCorpo <= 400) {
    const corte = texto.slice(0, limiteMax);
    const ultimaQuebra = corte.lastIndexOf('\n');
    return (ultimaQuebra > 600 ? corte.slice(0, ultimaQuebra) : corte).trim();
  }

  let corpoCortado = corpo.slice(0, espacoCorpo);
  const ultimaQuebra = corpoCortado.lastIndexOf('\n');
  if (ultimaQuebra > Math.floor(espacoCorpo * 0.7)) {
    corpoCortado = corpoCortado.slice(0, ultimaQuebra);
  }
  return `${corpoCortado.trim()}\n\n${rodape}`.trim();
}

async function invocarGeminiDescricao(
  prompt: string,
  lojaId?: string,
  systemText?: string
): Promise<string> {
  const requestBody: Record<string, unknown> = {
    ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 1600,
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
    setTimeout(() => reject(new Error('Tempo limite excedido ao gerar descrição via IA.')), TIMEOUT_GEMINI_DESCRICAO_MS)
  );

  const { data, error } = await Promise.race([requisicao, timeoutPromise]);
  if (error) {
    throw new Error(error.message || 'Falha ao consultar serviço de IA.');
  }
  if (data && (data.ok === false || data.timeout)) {
    throw new Error(String(data.error || 'Tempo limite excedido ao gerar descrição via IA.'));
  }

  return sanitizarDescricaoPlainText(extrairTextoRespostaGeminiProxy(data));
}

function montarListaAtributosParaPrompt(params: ParametrosDescricaoComercialProfissional): string[] {
  const linhas: string[] = [];
  const marcaLimpa = (params.marca || '').trim();
  const modeloLimpo = (params.modelo || '').trim();

  if (marcaLimpa && !/^gen[eé]rico$/i.test(marcaLimpa)) {
    linhas.push(`- Marca: ${marcaLimpa}`);
  }
  if (modeloLimpo && !/^padr[aã]o$/i.test(modeloLimpo)) {
    linhas.push(`- Modelo: ${modeloLimpo}`);
  }
  if (params.codigoBarras && params.codigoBarras.trim()) {
    linhas.push(`- Código EAN/GTIN: ${params.codigoBarras.trim()}`);
  }

  if (Array.isArray(params.atributosTecnicos)) {
    for (const attr of params.atributosTecnicos) {
      const nomeAttr = (attr.nome || '').trim();
      const valorAttr = (attr.valor || '').trim();
      if (!nomeAttr || !valorAttr) continue;
      if (/^(marca|brand|modelo|model|gtin|ean|condi[cç][aã]o|item_condition)$/i.test(nomeAttr)) {
        continue;
      }
      linhas.push(`- ${nomeAttr}: ${valorAttr}`);
    }
  }

  const dims: string[] = [];
  if (params.alturaCm && params.alturaCm > 0) dims.push(`${params.alturaCm} cm (A)`);
  if (params.larguraCm && params.larguraCm > 0) dims.push(`${params.larguraCm} cm (L)`);
  if (params.comprimentoCm && params.comprimentoCm > 0) dims.push(`${params.comprimentoCm} cm (C)`);
  if (dims.length > 0) {
    linhas.push(`- Dimensões aproximadas da embalagem: ${dims.join(' x ')}`);
  }
  if (params.pesoKg && params.pesoKg > 0) {
    linhas.push(`- Peso aproximado: ${params.pesoKg} kg`);
  }

  return linhas.slice(0, 14);
}

const MAPA_LOCAL_PRESTACAO_SERVICO: Record<'loja' | 'externo' | 'ambos', string> = {
  loja: 'Atendimento no estabelecimento',
  externo: 'Atendimento em domicílio / externo',
  ambos: 'Atendimento no estabelecimento ou em domicílio',
};

const REGEX_DESCRICAO_SERVICO_CONTAMINADA =
  /conte[uú]do da embalagem|garantia e envio|embalagem refor[cç]ada|produto novo,\s*original|nota fiscal/i;

/**
 * Gerador unificado de descrição comercial profissional (`plain_text` escaneável)
 * distinguindo rigorosamente Serviços (apresentação consultiva focada em atendimento)
 * de Produtos Físicos (ficha interna + pesquisa web Serper + JEV + Gemini).
 */
export async function gerarDescricaoComercialProfissional(
  params: ParametrosDescricaoComercialProfissional
): Promise<string> {
  const tipoItem: 'produto' | 'servico' = params.tipo === 'servico' ? 'servico' : 'produto';
  const ehServico = tipoItem === 'servico';
  const nomeLimpo = (params.nome || '').trim();
  if (!nomeLimpo) {
    throw new Error(
      ehServico
        ? 'Informe o nome do serviço para gerar a descrição profissional.'
        : 'Informe o nome do produto para gerar a descrição comercial profissional.'
    );
  }

  const marcaLimpa = (params.marca || '').trim();
  const modeloLimpo = (params.modelo || '').trim();
  const canal = params.canal || 'cadastro';
  const segmentoLojaObj = (
    params.loja as
      | {
          configuracoes_extras?: { perfil_negocio?: { segmento?: string; descricao_especialidade?: string } };
          segmento?: string | null;
          sobre_loja?: string | null;
        }
      | null
      | undefined
  );
  const segmento = (
    params.segmentoLoja ||
    segmentoLojaObj?.configuracoes_extras?.perfil_negocio?.segmento ||
    segmentoLojaObj?.segmento ||
    ''
  ).trim();
  const especialidade = (
    params.especialidadeLoja ||
    segmentoLojaObj?.configuracoes_extras?.perfil_negocio?.descricao_especialidade ||
    params.loja?.sobre_loja ||
    ''
  ).trim();

  const categoriaLimpa = (params.categoriaNome || '').trim();
  const subcategoriaLimpa = (params.subcategoriaNome || '').trim();
  const grupoLimpo = (params.grupoNome || '').trim();
  const trilhaCategoria = (
    params.trilhaCategoria ||
    [categoriaLimpa, subcategoriaLimpa, grupoLimpo].filter(Boolean).join(' > ')
  ).trim();
  const termoTaxonomia = obterTermoEspecificoTaxonomia({
    categoriaNome: categoriaLimpa,
    subcategoriaNome: subcategoriaLimpa,
    grupoNome: grupoLimpo,
    trilhaCategoria,
  });

  const chaveCache = criarChaveCacheEscopada(
    'hubi_descricao_profissional_v3',
    `${tipoItem}::${nomeLimpo}::${marcaLimpa}::${modeloLimpo}::${trilhaCategoria}::${canal}`,
    params.loja?.id
  );

  if (!params.forcarRegeneracao) {
    const emCache = lerCacheHibridoSessao(cacheDescricaoProfissionalMemoria, chaveCache);
    if (emCache && !descricaoEhGenericaOuCurta(emCache)) {
      return emCache;
    }
  }

  const descricaoAtualLimpa = sanitizarDescricaoPlainText(params.descricaoAtual || '').slice(0, 900);

  if (ehServico) {
    const modalidadeTexto = params.localPrestacao
      ? MAPA_LOCAL_PRESTACAO_SERVICO[params.localPrestacao]
      : '';

    const blocoIdentidadeServico = montarBlocoIdentidadeLojaIA(params.loja, {
      tipoOferta: 'servicos',
      segmentoFallback: segmento,
      especialidadeFallback: especialidade,
    });
    const contextoSistemaServico = [
      blocoIdentidadeServico,
      'Você é um especialista em atendimento, experiência do cliente e apresentação consultiva de serviços no Brasil.',
      'Redija descrições acolhedoras, claras, profissionais e persuasivas focadas na experiência e no cuidado com o cliente. Nunca trate serviços como mercadorias físicas de e-commerce.',
    ]
      .filter(Boolean)
      .join(' ');

    const podePreservarAtual =
      Boolean(descricaoAtualLimpa) &&
      !FRASES_GENERICAS_PROIBIDAS.some((r) => r.test(descricaoAtualLimpa)) &&
      !REGEX_DESCRICAO_SERVICO_CONTAMINADA.test(descricaoAtualLimpa);

    const blocoContextoServico = [
      `SERVIÇO: "${nomeLimpo}"`,
      categoriaLimpa ? `CATEGORIA: "${categoriaLimpa}"` : '',
      subcategoriaLimpa ? `SUBCATEGORIA: "${subcategoriaLimpa}"` : '',
      grupoLimpo ? `GRUPO / SUB-SUBCATEGORIA: "${grupoLimpo}"` : '',
      trilhaCategoria && trilhaCategoria !== categoriaLimpa ? `HIERARQUIA COMPLETA: "${trilhaCategoria}"` : '',
      params.duracaoMinutos && params.duracaoMinutos > 0
        ? `DURAÇÃO ESTIMADA: ${params.duracaoMinutos} minutos`
        : '',
      modalidadeTexto ? `MODALIDADE DE ATENDIMENTO: ${modalidadeTexto}` : '',
      segmento ? `SEGMENTO DA LOJA: "${segmento}"` : '',
      especialidade ? `ESPECIALIDADE DA LOJA: "${especialidade.slice(0, 240)}"` : '',
      podePreservarAtual
        ? `INFORMAÇÕES EXISTENTES NO CADASTRO DO LOJISTA (preserve fatos válidos):\n"${descricaoAtualLimpa}"`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const instrucoesLayoutServico = `Gere uma apresentação profissional, acolhedora e persuasiva de SERVIÇO em TEXTO PURO (plain_text) em português do Brasil (pt-BR), entre 700 e 1.800 caracteres, focada em atendimento e experiência do cliente, seguindo EXATAMENTE esta estrutura e títulos de seção:

[TÍTULO CLARO DO SERVIÇO + PROPOSTA DE VALOR em letra maiúscula]

[Abertura / Proposta de Valor: parágrafo acolhedor com 2 a 4 linhas explicando o que é o procedimento/atendimento e para quem é indicado.]

COMO FUNCIONA / ETAPAS DO ATENDIMENTO:
• [Etapa 1: ex. avaliação inicial ou alinhamento das preferências do cliente]
• [Etapa 2: ex. preparo ou higienização cuidadosa antes do procedimento]
• [Etapa 3: execução técnica realizada com atenção e cuidado]
• [Etapa 4: finalização e orientações finais de atendimento]

PRINCIPAIS BENEFÍCIOS:
• [Benefício prático 1: resultado estético, técnico, durabilidade ou conforto]
• [Benefício prático 2: bem-estar, praticidade ou atendimento personalizado]
• [Benefício prático 3: segurança, higiene ou acabamento profissional]

RECOMENDAÇÕES E CUIDADOS:
• [Dica prática de preparo pré-atendimento ou manutenção pós-serviço, aplicável à categoria]
• [Orientação de agendamento ou conservação do resultado após a sessão]

REGRAS ESTRITAS (PROIBIÇÃO ABSOLUTA — NÃO VIOLE):
1. Este item é exclusivamente um SERVIÇO. É TERMINANTEMENTE PROIBIDO usar termos de produto físico ou marketplace: "Conteúdo da embalagem", "Envio", "Frete", "Embalagem reforçada", "Produto novo", "Nota fiscal de envio", "Marca", "Modelo", "Garantia de fábrica", "Item original" ou "Estoque".
2. Retorne SOMENTE texto puro (plain_text). PROIBIDO usar tags HTML (<p>, <br>, <b>), PROIBIDO usar Markdown (**, ##, __, crases) e PROIBIDO colocar links, telefones, WhatsApp ou endereços.
3. PROIBIDO usar chavões vazios de produto físico ou frases genéricas sem substância.
4. QUALIDADE LINGUÍSTICA OBRIGATÓRIA: faça revisão ortográfica e gramatical rigorosa em português do Brasil (pt-BR). É proibido gerar palavras inventadas, neologismos ou erros de digitação (como "alcinhe" ou equivalentes).
5. Garanta que o texto final tenha entre 700 e 1.800 caracteres, sem preâmbulos ("Aqui está a descrição:") nem explicações externas.`;

    let textoServico = await invocarGeminiDescricao(
      `${blocoContextoServico}\n\n${instrucoesLayoutServico}`,
      params.loja?.id,
      contextoSistemaServico
    );

    if (!textoServico) {
      throw new Error('Não foi possível gerar a descrição do serviço com IA no momento.');
    }

    const limiteMinimoExpansaoServico = params.canal === 'cadastro' ? 420 : 650;
    if (textoServico.length < limiteMinimoExpansaoServico) {
      try {
        const promptExpansaoServico = `Expanda e enriqueça a apresentação do SERVIÇO abaixo para que ela fique entre 850 e 1.600 caracteres em TEXTO PURO (plain_text) e português do Brasil impecável (sem neologismos ou erros de digitação), mantendo EXATAMENTE as 4 seções (Abertura / Proposta de Valor, COMO FUNCIONA / ETAPAS DO ATENDIMENTO:, PRINCIPAIS BENEFÍCIOS: e RECOMENDAÇÕES E CUIDADOS:), SEM HTML, SEM Markdown (** ou ##) e PROIBINDO termos de produto físico ("Conteúdo da embalagem", "Envio", "Frete", "Embalagem reforçada", "Produto novo", "Nota fiscal de envio", "Marca", "Modelo", "Garantia de fábrica"):\n\n${blocoContextoServico}\n\nRASCUNHO ATUAL (${textoServico.length} caracteres):\n${textoServico}`;
        const textoExpandido = await invocarGeminiDescricao(
          promptExpansaoServico,
          params.loja?.id,
          contextoSistemaServico
        );
        if (textoExpandido.length > textoServico.length) {
          textoServico = textoExpandido;
        }
      } catch {
        // Mantém a versão obtida na primeira chamada
      }
    }

    textoServico = ajustarLimiteMaximoPlainText(textoServico, TAMANHO_ALVO_MAX, true);

    if (!descricaoEhGenericaOuCurta(textoServico)) {
      salvarCacheHibridoSessao(cacheDescricaoProfissionalMemoria, chaveCache, textoServico);
    }

    return textoServico;
  }

  // Pesquisa especificações reais na web via Serper.dev + filtro JEV para evitar alucinações de outros modelos
  const nomeNormSemAcento = nomeLimpo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const taxNormSemAcento = termoTaxonomia.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const taxonomiaParaBusca =
    termoTaxonomia && !nomeNormSemAcento.includes(taxNormSemAcento) ? termoTaxonomia : '';
  const termoBusca = [nomeLimpo, marcaLimpa, modeloLimpo, taxonomiaParaBusca]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(' ')
    .trim();

  let snippetsValidados: string[] = [];
  try {
    const resultadosWeb = Array.isArray(params.snippetsWebExternos)
      ? params.snippetsWebExternos
      : await buscarEspecificacoesProdutoSerper(termoBusca, params.loja);
    const candidatosPreFiltrados = resultadosWeb
      .map((item) => {
        const avaliacao = calcularScoreEstritoModeloJev(nomeLimpo, `${item.titulo} ${item.snippet}`);
        return { item, score: avaliacao.penalizado ? 0 : avaliacao.score };
      })
      .filter((entry) => entry.score >= 0.30 || entry.item.fonte === 'Google Knowledge Graph')
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    let filtrados = candidatosPreFiltrados;
    if (candidatosPreFiltrados.length > 0) {
      const perguntasJev: Record<string, PerguntaTypeSafe> = {};
      candidatosPreFiltrados.forEach((entry, idx) => {
        if (entry.item.fonte !== 'Google Knowledge Graph') {
          perguntasJev[`s_${idx}`] = typesafeService.criarNoul(
            `Snippet: "${entry.item.titulo} — ${entry.item.snippet.slice(0, 160)}". Este resultado técnico refere-se ao produto exato "${nomeLimpo}" e NÃO a um acessório, peça avulsa ou versão divergente?`
          );
        }
      });

      if (Object.keys(perguntasJev).length > 0) {
        try {
          const respJev = await typesafeService.avaliar(
            { produto: nomeLimpo, nicho: segmento || 'Varejo Geral' },
            perguntasJev,
            'jev-latest',
            1100
          );
          if (respJev?.answers) {
            filtrados = candidatosPreFiltrados
              .map((entry, idx) => {
                const ans = respJev.answers[`s_${idx}`];
                if (ans?.type === 'noul' && typeof ans.noul === 'number') {
                  if (ans.noul < 0.45) return null;
                  return {
                    item: entry.item,
                    score: Number((entry.score * 0.5 + ans.noul * 0.5).toFixed(2)),
                  };
                }
                return entry;
              })
              .filter((e): e is { item: (typeof candidatosPreFiltrados)[number]['item']; score: number } => Boolean(e))
              .sort((a, b) => b.score - a.score);
          }
        } catch {
          // Degrada graciosamente para o pré-filtro determinístico
        }
      }
    }

    snippetsValidados = filtrados
      .slice(0, 4)
      .map(({ item }) => `[${item.fonte}] ${item.titulo}: ${item.snippet}`.slice(0, 320));
  } catch {
    snippetsValidados = [];
  }

  const atributosEstruturados = montarListaAtributosParaPrompt(params);

  const blocoIdentidadeProduto = montarBlocoIdentidadeLojaIA(params.loja, {
    tipoOferta: 'produtos',
    segmentoFallback: segmento,
    especialidadeFallback: especialidade,
  });
  const contextoSistema = `${blocoIdentidadeProduto} Você é um redator especialista em e-commerce brasileiro (Mercado Livre e Shopee) focado em descrições técnicas de alta conversão alinhadas ao perfil desta loja.`;

  const blocoContexto = [
    `PRODUTO: "${nomeLimpo}"`,
    marcaLimpa ? `MARCA INFORMADA: "${marcaLimpa}"` : '',
    modeloLimpo ? `MODELO INFORMADO: "${modeloLimpo}"` : '',
    categoriaLimpa ? `CATEGORIA: "${categoriaLimpa}"` : '',
    subcategoriaLimpa ? `SUBCATEGORIA: "${subcategoriaLimpa}"` : '',
    grupoLimpo ? `GRUPO / SUB-SUBCATEGORIA: "${grupoLimpo}"` : '',
    trilhaCategoria && trilhaCategoria !== categoriaLimpa ? `HIERARQUIA COMPLETA: "${trilhaCategoria}"` : '',
    segmento ? `SEGMENTO DA LOJA: "${segmento}"` : '',
    especialidade ? `ESPECIALIDADE DA LOJA: "${especialidade.slice(0, 220)}"` : '',
    atributosEstruturados.length > 0
      ? `DADOS TÉCNICOS CONFIRMADOS NO SISTEMA:\n${atributosEstruturados.join('\n')}`
      : '',
    snippetsValidados.length > 0
      ? `ESPECIFICAÇÕES COLETADAS NA WEB (use apenas fatos compatíveis com o modelo exato "${nomeLimpo}"):\n${snippetsValidados.join('\n')}`
      : '',
    descricaoAtualLimpa && !FRASES_GENERICAS_PROIBIDAS.some((r) => r.test(descricaoAtualLimpa))
      ? `INFORMAÇÕES EXISTENTES NO CADASTRO DO LOJISTA (preserve fatos válidos):\n"${descricaoAtualLimpa}"`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const instrucoesLayout = `Gere uma descrição comercial profissional em TEXTO PURO (plain_text) em português do Brasil (pt-BR), entre ${TAMANHO_ALVO_MIN} e ${TAMANHO_ALVO_MAX} caracteres (alvo ideal: 1.250 a 1.850 caracteres), seguindo EXATAMENTE esta estrutura e títulos de seção:

[TÍTULO DE IMPACTO DO PRODUTO + PRINCIPAL BENEFÍCIO em letra maiúscula]

[Parágrafo introdutório claro e objetivo com 3 a 4 linhas explicando para quem o produto é ideal e qual problema ele resolve no dia a dia.]

PRINCIPAIS DIFERENCIAIS:
• [Benefício técnico 1 explicado na prática com 1 a 2 frases]
• [Benefício técnico 2 explicado na prática com 1 a 2 frases]
• [Benefício técnico 3 explicado na prática com 1 a 2 frases]
• [Benefício técnico 4 explicado na prática com 1 a 2 frases]

ESPECIFICAÇÕES TÉCNICAS:
- Marca: ${marcaLimpa || '[Marca real identificada ou Informe conforme fabricante]'}
- Modelo: ${modeloLimpo || '[Modelo exato do produto]'}
- [Especificação real 1 confirmada nas fontes/atributos]
- [Especificação real 2 confirmada nas fontes/atributos]
- [Especificação real 3 confirmada nas fontes/atributos]
- [Outras especificações técnicas reais confirmadas, como voltagem, resolução, material, conexões ou dimensões]

CONTEÚDO DA EMBALAGEM:
• 01 ${nomeLimpo}
• [Acessórios originais confirmados, ou omita itens não confirmados mantendo precisão]

GARANTIA E ENVIO:
• Produto novo, original e com nota fiscal.
• Envio rápido e seguro com embalagem reforçada.
• Suporte pós-venda dedicado para tirar qualquer dúvida.

REGRAS ESTRITAS (NÃO VIOLE):
1. Retorne SOMENTE texto puro (plain_text). PROIBIDO usar tags HTML (<p>, <br>, <b>), PROIBIDO usar Markdown (**, ##, __, crases) e PROIBIDO colocar links, telefones, WhatsApp ou endereços.
2. PROIBIDO usar frases genéricas vazias como "equipamento/produto selecionado com alto padrão de qualidade, desempenho confiável e excelente custo-benefício" ou chavões sem substância.
3. NÃO invente especificações numéricas falsas (voltagem, watts, polegadas, mAh) se não estiverem confirmadas no nome do produto, nos dados do sistema ou nos trechos web acima. Se alguma especificação secundária não estiver confirmada, foque em atributos verificáveis da categoria/modelo sem mentir números.
4. Faça revisão ortográfica e gramatical rigorosa em português do Brasil (pt-BR), sem palavras inventadas ou erros de digitação.
5. Garanta que o resultado final tenha no mínimo ${TAMANHO_ALVO_MIN} caracteres e no máximo ${TAMANHO_ALVO_MAX} caracteres.
6. Não escreva preâmbulos ("Aqui está a descrição:") nem explicações fora do texto da descrição.`;

  let textoGerado = await invocarGeminiDescricao(
    `${blocoContexto}\n\n${instrucoesLayout}`,
    params.loja?.id,
    contextoSistema
  );

  if (!textoGerado) {
    throw new Error('Não foi possível gerar a descrição comercial com IA no momento.');
  }

  // Se veio abaixo do limite mínimo para o canal, solicita uma segunda passagem de expansão mantendo o layout plain_text
  const limiteMinimoExpansaoProduto = params.canal === 'cadastro' ? 450 : 850;
  if (textoGerado.length < limiteMinimoExpansaoProduto) {
    try {
      const promptExpansao = `Expanda e enriqueça a descrição abaixo para que ela fique entre 1.150 e 1.850 caracteres em TEXTO PURO (plain_text), mantendo EXATAMENTE as mesmas seções (título de impacto, parágrafo introdutório, PRINCIPAIS DIFERENCIAIS:, ESPECIFICAÇÕES TÉCNICAS:, CONTEÚDO DA EMBALAGEM: e GARANTIA E ENVIO:), sem HTML, sem Markdown (** ou ##), sem links e sem inventar dados técnicos falsos:\n\n${blocoContexto}\n\nRASCUNHO ATUAL (${textoGerado.length} caracteres):\n${textoGerado}`;
      const textoExpandido = await invocarGeminiDescricao(
        promptExpansao,
        params.loja?.id,
        contextoSistema
      );
      if (textoExpandido.length > textoGerado.length) {
        textoGerado = textoExpandido;
      }
    } catch {
      // Mantém a versão obtida na primeira chamada
    }
  }

  textoGerado = ajustarLimiteMaximoPlainText(textoGerado, TAMANHO_ALVO_MAX, false);

  if (!descricaoEhGenericaOuCurta(textoGerado)) {
    salvarCacheHibridoSessao(cacheDescricaoProfissionalMemoria, chaveCache, textoGerado);
  }

  return textoGerado;
}

/**
 * Verifica se a descrição existente atende ao padrão profissional (>= 350 chars e não genérica).
 * Caso negativo, gera e retorna a descrição profissional unificada pronta para Mercado Livre / Shopee.
 */
export async function garantirDescricaoProfissionalMarketplace(
  params: ParametrosDescricaoComercialProfissional
): Promise<{ descricao: string; foiEnriquecida: boolean }> {
  const atualSanitizada = sanitizarDescricaoPlainText(params.descricaoAtual || '');

  if (!params.forcarRegeneracao && !descricaoEhGenericaOuCurta(atualSanitizada)) {
    return {
      descricao: atualSanitizada,
      foiEnriquecida: false,
    };
  }

  try {
    const gerada = await gerarDescricaoComercialProfissional(params);
    if (gerada && gerada.trim().length >= 350) {
      return {
        descricao: gerada,
        foiEnriquecida: true,
      };
    }
  } catch (err) {
    console.warn(
      '[descricaoComercialService] Aviso ao enriquecer descrição para marketplace:',
      err instanceof Error ? err.message : err
    );
  }

  return {
    descricao: atualSanitizada,
    foiEnriquecida: false,
  };
}
