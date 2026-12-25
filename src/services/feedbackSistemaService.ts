// src/services/feedbackSistemaService.ts
// Servico da Central de Feedbacks com IA (Erro, Sugestao de Melhoria e Elogio)
// Triagem inteligente via Jev (typesafe-eval), classificacao via gemini-proxy (Zero-Trust)
// e persistencia relacional pura em public.feedbacks_sistema com RLS.

import { supabase } from '../lib/supabase';
import { PerguntaTypeSafe, typesafeService } from './typesafeService';

export type OrigemFeedback =
  | 'sistema_desktop'
  | 'sistema_mobile'
  | 'chat_rubi'
  | 'chat_ajuda';

export type TipoFeedback = 'erro' | 'sugestao' | 'elogio';
export type IntencaoFeedbackJev = TipoFeedback | 'nenhum';
export type PrioridadeFeedback = 'critica' | 'alta' | 'media' | 'baixa';
export type StatusFeedback = 'novo' | 'em_analise' | 'resolvido' | 'arquivado';

export interface FeedbackSistemaRegistro {
  id: string;
  loja_id: string;
  usuario_id: string | null;
  origem: OrigemFeedback;
  tipo: TipoFeedback;
  prioridade: PrioridadeFeedback;
  status: StatusFeedback;
  titulo_resumo: string;
  mensagem_usuario: string;
  resposta_ia: string | null;
  rota_url: string | null;
  dispositivo_info: string | null;
  observacoes_admin: string | null;
  resolvido_em: string | null;
  criado_em: string;
  atualizado_em: string;
  loja_nome?: string | null;
  usuario_nome?: string | null;
  usuario_perfil?: string | null;
}

export interface ParamsRegistrarFeedback {
  lojaId: string;
  usuarioId?: string | null;
  origem: OrigemFeedback;
  mensagem: string;
  rotaUrl?: string | null;
  dispositivoInfo?: string | null;
  tipoSugerido?: TipoFeedback | null;
}

export interface FiltrosFeedbackAreaHubi {
  tipo?: TipoFeedback | 'todos';
  status?: StatusFeedback | 'todos';
  origem?: OrigemFeedback | 'todos';
  busca?: string;
}

export interface ParamsAtualizarStatusFeedback {
  status: StatusFeedback;
  observacoes_admin?: string | null;
}

interface ResultadoClassificacaoGemini {
  tipo: TipoFeedback;
  prioridade: PrioridadeFeedback;
  titulo_resumo: string;
  resposta_ia: string;
}

interface LinhaFeedbackRaw {
  id: string;
  loja_id: string;
  usuario_id: string | null;
  origem: OrigemFeedback;
  tipo: TipoFeedback;
  prioridade: PrioridadeFeedback;
  status: StatusFeedback;
  titulo_resumo: string;
  mensagem_usuario: string;
  resposta_ia: string | null;
  rota_url: string | null;
  dispositivo_info: string | null;
  observacoes_admin: string | null;
  resolvido_em: string | null;
  criado_em: string;
  atualizado_em: string;
  lojas?: { nome_fantasia?: string | null } | Array<{ nome_fantasia?: string | null }> | null;
  usuarios_loja?:
    | { nome_completo?: string | null; perfil?: string | null }
    | Array<{ nome_completo?: string | null; perfil?: string | null }>
    | null;
}

const TIMEOUT_JEV_MS = 2500;
const CONFIANCA_MINIMA_JEV = 0.55;
const TIMEOUT_GEMINI_MS = 10000;

const ORDEM_TIPO: Record<TipoFeedback, number> = {
  erro: 0,
  sugestao: 1,
  elogio: 2,
};

const ORDEM_PRIORIDADE: Record<PrioridadeFeedback, number> = {
  critica: 0,
  alta: 1,
  media: 2,
  baixa: 3,
};

const REGEX_ERRO_CRITICO =
  /\b(travou|travando|tela branca|nao abre|nao carrega|perdi|sumiu|duplicou|valor errado|calculo errado|cobranca errada|nao fecha caixa|nao finaliza venda|erro ao pagar|pagamento nao|sistema caiu|fora do ar|bloqueado|impede vender|parou de funcionar|crash|500|403|401)\b/;

const REGEX_ERRO =
  /\b(erro|erros|bug|bugs|falha|falhou|falhando|problema|problemas|quebrou|quebrado|quebrada|nao funciona|nao esta funcionando|nao salva|nao consigo|deu pau|deu ruim|nao aparece|desapareceu|calculando errado|valor errado|duplicando|lento demais|congelou|travou|travando|tela branca|nao abre|nao carrega|nao imprime|nao envia|nao puxa|nao calcula)\b/;

const REGEX_SUGESTAO =
  /\b(sugestao|sugestoes|melhoria|melhorias|melhorar|poderia ter|seria bom|seria legal|seria otimo|falta uma?|faltando|gostaria que|gostaria de|nova funcao|novo recurso|recurso novo|ideia|implementar|adicionar opcao|podiam colocar|podiam criar|sinto falta|tinha que ter|queria que tivesse|ainda nao tem|nao contempla)\b/;

const REGEX_ELOGIO =
  /\b(parabens|excelente|otimo|otima|maravilhoso|maravilhosa|adorei|amei|muito bom|muito boa|perfeito|perfeita|incrivel|nota 10|nota dez|sensacional|espetacular|top demais|show de bola|facilitou muito|ajudou muito|sistema maravilhoso|sistema excelente|sistema otimo|melhor sistema|gostei muito|estou adorando)\b/;

const REGEX_NEGACAO_ELOGIO =
  /\b(nao gostei|nao esta bom|nao esta otimo|nao funciona|nao resolve|nao ajudou|pessimo|horrivel|terrivel|ruim|lixo)\b/;

function normalizarTexto(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function truncar(valor: string | null | undefined, limite: number): string | null {
  if (!valor) return null;
  const limpo = valor.trim();
  if (!limpo) return null;
  return limpo.length > limite ? limpo.slice(0, limite) : limpo;
}

function ehTipoFeedback(valor: unknown): valor is TipoFeedback {
  return valor === 'erro' || valor === 'sugestao' || valor === 'elogio';
}

function ehPrioridadeFeedback(valor: unknown): valor is PrioridadeFeedback {
  return valor === 'critica' || valor === 'alta' || valor === 'media' || valor === 'baixa';
}

function garantirPrioridadePorTipo(
  tipo: TipoFeedback,
  prioridadeSugerida: PrioridadeFeedback | null | undefined,
  mensagemNormalizada: string
): PrioridadeFeedback {
  if (tipo === 'erro') {
    if (prioridadeSugerida === 'critica' || REGEX_ERRO_CRITICO.test(mensagemNormalizada)) {
      return 'critica';
    }
    return 'alta';
  }
  if (tipo === 'sugestao') {
    return 'media';
  }
  return 'baixa';
}

function gerarTituloResumoFallback(tipo: TipoFeedback, mensagem: string): string {
  const prefixo =
    tipo === 'erro'
      ? 'Erro relatado: '
      : tipo === 'sugestao'
        ? 'Sugestão: '
        : 'Elogio: ';
  const corpoLimpo = mensagem.replace(/\s+/g, ' ').trim();
  const maxCorpo = 160 - prefixo.length;
  const resumo =
    corpoLimpo.length > maxCorpo ? `${corpoLimpo.slice(0, maxCorpo - 3).trim()}...` : corpoLimpo;
  return `${prefixo}${resumo}`.slice(0, 160);
}

function gerarRespostaIaFallback(tipo: TipoFeedback, prioridade: PrioridadeFeedback): string {
  if (tipo === 'erro') {
    return prioridade === 'critica'
      ? 'Sinto muito por esse transtorno! Registrei seu relato como prioridade crítica e nossa equipe técnica já foi sinalizada para analisar com urgência. Obrigado por avisar.'
      : 'Obrigado por avisar! Registrei esse erro com prioridade alta para nossa equipe técnica investigar e corrigir o quanto antes.';
  }
  if (tipo === 'sugestao') {
    return 'Adorei sua ideia! Sua sugestão de melhoria foi registrada para avaliação da equipe HUBI. É assim que evoluímos o sistema junto com você.';
  }
  return 'Que alegria ler isso! Muito obrigado pelo carinho e pela confiança no HUBI. Seu elogio foi registrado e compartilhado com toda a equipe.';
}

function extrairTextoRespostaGeminiProxy(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const candidatos = (
    data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  ).candidates;
  if (!Array.isArray(candidatos) || candidatos.length === 0) return '';
  const parts = candidatos[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

function extrairJsonObjeto(texto: string): Record<string, unknown> | null {
  const limpo = texto
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    const parsed: unknown = JSON.parse(limpo);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const inicio = limpo.indexOf('{');
    const fim = limpo.lastIndexOf('}');
    if (inicio >= 0 && fim > inicio) {
      try {
        const parsed: unknown = JSON.parse(limpo.slice(inicio, fim + 1));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function mapearLinhaFeedback(raw: LinhaFeedbackRaw): FeedbackSistemaRegistro {
  const lojaRel = Array.isArray(raw.lojas) ? raw.lojas[0] : raw.lojas;
  const usuarioRel = Array.isArray(raw.usuarios_loja) ? raw.usuarios_loja[0] : raw.usuarios_loja;
  return {
    id: raw.id,
    loja_id: raw.loja_id,
    usuario_id: raw.usuario_id,
    origem: raw.origem,
    tipo: raw.tipo,
    prioridade: raw.prioridade,
    status: raw.status,
    titulo_resumo: raw.titulo_resumo,
    mensagem_usuario: raw.mensagem_usuario,
    resposta_ia: raw.resposta_ia,
    rota_url: raw.rota_url,
    dispositivo_info: raw.dispositivo_info,
    observacoes_admin: raw.observacoes_admin,
    resolvido_em: raw.resolvido_em,
    criado_em: raw.criado_em,
    atualizado_em: raw.atualizado_em,
    loja_nome: lojaRel?.nome_fantasia ?? null,
    usuario_nome: usuarioRel?.nome_completo ?? null,
    usuario_perfil: usuarioRel?.perfil ?? null,
  };
}

/**
 * Fallback rápido determinístico para identificar intenção de erro, sugestão ou elogio.
 */
export function detectarIntencaoFeedback(texto: string): TipoFeedback | null {
  const normalizado = normalizarTexto(texto);
  if (!normalizado || normalizado.length < 4) return null;

  if (REGEX_ERRO_CRITICO.test(normalizado) || REGEX_ERRO.test(normalizado)) {
    return 'erro';
  }
  if (REGEX_SUGESTAO.test(normalizado)) {
    return 'sugestao';
  }
  if (REGEX_ELOGIO.test(normalizado) && !REGEX_NEGACAO_ELOGIO.test(normalizado)) {
    return 'elogio';
  }
  return null;
}

/**
 * Classificação inteligente de intenção via Jev (TypeSafe) através da Edge Function `typesafe-eval`.
 * Em caso de baixa confiança ou erro/timeout, cai para `detectarIntencaoFeedback(mensagem) ?? 'nenhum'`.
 */
export async function classificarIntencaoFeedbackComJev(
  mensagem: string
): Promise<IntencaoFeedbackJev> {
  const textoLimpo = (mensagem || '').trim();
  if (textoLimpo.length < 4) return 'nenhum';

  const criterios: Record<IntencaoFeedbackJev, string> = {
    erro: 'bug, tela quebrada, falha ao salvar, valor errado ou dificuldade por algo que não funciona como esperado.',
    sugestao: 'recurso que o sistema ainda não contempla ou pedido de melhoria/nova função.',
    elogio: 'elogio ao sistema, atendimento ou resultado.',
    nenhum: 'dúvida operacional comum ou consulta de dados (ex.: "como cadastro produto?", "quanto vendi hoje?").',
  };

  const perguntas: Record<string, PerguntaTypeSafe> = {
    intencao_feedback: typesafeService.criarChoice(
      'Classifique a mensagem enviada por um usuário autenticado (lojista ou equipe) do sistema HUBI.',
      criterios
    ),
  };

  try {
    const resultado = await typesafeService.avaliar(
      { mensagem: textoLimpo },
      perguntas,
      'jev-latest',
      TIMEOUT_JEV_MS
    );
    const resposta = resultado?.answers?.intencao_feedback;
    if (
      resposta &&
      resposta.type === 'choice' &&
      resposta.choice in criterios &&
      resposta.confidence >= CONFIANCA_MINIMA_JEV
    ) {
      return resposta.choice as IntencaoFeedbackJev;
    }
  } catch {
    // Fallback determinístico silencioso (nunca bloqueia o atendimento)
  }

  return detectarIntencaoFeedback(textoLimpo) ?? 'nenhum';
}

async function classificarFeedbackComGemini(
  lojaId: string,
  mensagem: string,
  origem: OrigemFeedback,
  tipoSugerido?: TipoFeedback | null
): Promise<ResultadoClassificacaoGemini> {
  const mensagemNorm = normalizarTexto(mensagem);
  const tipoBase: TipoFeedback =
    tipoSugerido ?? detectarIntencaoFeedback(mensagem) ?? 'sugestao';
  const prioridadeBase = garantirPrioridadePorTipo(tipoBase, null, mensagemNorm);

  const fallback: ResultadoClassificacaoGemini = {
    tipo: tipoBase,
    prioridade: prioridadeBase,
    titulo_resumo: gerarTituloResumoFallback(tipoBase, mensagem),
    resposta_ia: gerarRespostaIaFallback(tipoBase, prioridadeBase),
  };

  try {
    const instrucaoSistema = [
      'Você é a assistente de triagem da Central de Feedbacks do sistema HUBI.',
      'Classifique o relato do usuário autenticado (lojista ou equipe) e responda APENAS em JSON válido.',
      'Campos obrigatórios do JSON:',
      '- "tipo": "erro" | "sugestao" | "elogio"',
      '- "prioridade": "critica" | "alta" | "media" | "baixa"',
      '  Regras rígidas de prioridade: erro crítico (impede venda/caixa/pagamento ou perda de dados) = "critica"; demais erros = "alta"; sugestão = "media"; elogio = "baixa".',
      '- "titulo_resumo": título curto e objetivo em pt-BR (máx. 120 caracteres), sem dados pessoais.',
      '- "resposta_ia": resposta acolhedora, empática e objetiva em pt-BR (1 a 3 frases curtas).',
    ].join('\n');

    const promptUsuario = [
      `Origem: ${origem}`,
      tipoSugerido ? `Tipo pré-selecionado pelo usuário: ${tipoSugerido}` : 'Tipo pré-selecionado: nenhum',
      `Mensagem do usuário: """${mensagem.slice(0, 2000)}"""`,
    ].join('\n');

    const requisicao = supabase.functions.invoke('gemini-proxy', {
      body: {
        perfil: 'economico',
        action: 'generateContent',
        loja_id: lojaId,
        requestBody: {
          systemInstruction: { parts: [{ text: instrucaoSistema }] },
          contents: [{ role: 'user', parts: [{ text: promptUsuario }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 350,
            responseMimeType: 'application/json',
          },
        },
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Tempo limite na classificação IA.')), TIMEOUT_GEMINI_MS)
    );

    const { data, error } = await Promise.race([requisicao, timeoutPromise]);
    if (error || !data || (typeof data === 'object' && 'ok' in data && data.ok === false)) {
      return fallback;
    }

    const textoResposta = extrairTextoRespostaGeminiProxy(data);
    const json = extrairJsonObjeto(textoResposta);
    if (!json) return fallback;

    const tipoFinal: TipoFeedback = tipoSugerido
      ? tipoSugerido
      : ehTipoFeedback(json.tipo)
        ? json.tipo
        : tipoBase;

    const prioridadeLlm = ehPrioridadeFeedback(json.prioridade) ? json.prioridade : null;
    const prioridadeFinal = garantirPrioridadePorTipo(tipoFinal, prioridadeLlm, mensagemNorm);

    const tituloFinal =
      typeof json.titulo_resumo === 'string' && json.titulo_resumo.trim().length > 0
        ? json.titulo_resumo.trim().slice(0, 160)
        : gerarTituloResumoFallback(tipoFinal, mensagem);

    const respostaFinal =
      typeof json.resposta_ia === 'string' && json.resposta_ia.trim().length > 0
        ? json.resposta_ia.trim()
        : gerarRespostaIaFallback(tipoFinal, prioridadeFinal);

    return {
      tipo: tipoFinal,
      prioridade: prioridadeFinal,
      titulo_resumo: tituloFinal,
      resposta_ia: respostaFinal,
    };
  } catch {
    return fallback;
  }
}

/**
 * Classifica o feedback via gemini-proxy (com fallback determinístico garantido)
 * e grava diretamente em public.feedbacks_sistema.
 */
export async function classificarERegistrarFeedback(
  params: ParamsRegistrarFeedback
): Promise<FeedbackSistemaRegistro> {
  const lojaId = (params.lojaId || '').trim();
  const mensagem = (params.mensagem || '').trim();

  if (!lojaId) {
    throw new Error('Não foi possível identificar a loja ativa para registrar o feedback.');
  }
  if (!mensagem) {
    throw new Error('Escreva sua mensagem antes de enviar o feedback.');
  }

  const classificacao = await classificarFeedbackComGemini(
    lojaId,
    mensagem,
    params.origem,
    params.tipoSugerido
  );

  const payload = {
    loja_id: lojaId,
    usuario_id: params.usuarioId ?? null,
    origem: params.origem,
    tipo: classificacao.tipo,
    prioridade: classificacao.prioridade,
    status: 'novo' as StatusFeedback,
    titulo_resumo: classificacao.titulo_resumo,
    mensagem_usuario: mensagem,
    resposta_ia: classificacao.resposta_ia,
    rota_url: truncar(params.rotaUrl, 255),
    dispositivo_info: truncar(params.dispositivoInfo, 255),
  };

  const { data, error } = await supabase
    .from('feedbacks_sistema')
    .insert(payload)
    .select(
      'id, loja_id, usuario_id, origem, tipo, prioridade, status, titulo_resumo, mensagem_usuario, resposta_ia, rota_url, dispositivo_info, observacoes_admin, resolvido_em, criado_em, atualizado_em'
    )
    .single();

  if (error || !data) {
    throw new Error('Não foi possível salvar seu feedback agora. Tente novamente em instantes.');
  }

  return mapearLinhaFeedback(data as LinhaFeedbackRaw);
}

/**
 * Lista feedbacks para o painel priorizado na Área HUBI (Super Admin).
 * Ordenação obrigatória: Erros primeiro -> critica -> alta -> media -> baixa -> criado_em DESC.
 */
export async function listarFeedbacksAreaHubi(
  filtros: FiltrosFeedbackAreaHubi = {}
): Promise<FeedbackSistemaRegistro[]> {
  let query = supabase
    .from('feedbacks_sistema')
    .select(
      'id, loja_id, usuario_id, origem, tipo, prioridade, status, titulo_resumo, mensagem_usuario, resposta_ia, rota_url, dispositivo_info, observacoes_admin, resolvido_em, criado_em, atualizado_em, lojas(nome_fantasia), usuarios_loja(nome_completo, perfil)'
    )
    .order('criado_em', { ascending: false });

  if (filtros.tipo && filtros.tipo !== 'todos') {
    query = query.eq('tipo', filtros.tipo);
  }
  if (filtros.status && filtros.status !== 'todos') {
    query = query.eq('status', filtros.status);
  }
  if (filtros.origem && filtros.origem !== 'todos') {
    query = query.eq('origem', filtros.origem);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error('Não foi possível carregar os feedbacks no momento.');
  }

  let itens = ((data ?? []) as LinhaFeedbackRaw[]).map(mapearLinhaFeedback);

  const termoBusca = normalizarTexto(filtros.busca || '');
  if (termoBusca) {
    itens = itens.filter((item) => {
      const alvo = normalizarTexto(
        [
          item.titulo_resumo,
          item.mensagem_usuario,
          item.observacoes_admin ?? '',
          item.loja_nome ?? '',
          item.usuario_nome ?? '',
          item.rota_url ?? '',
        ].join(' ')
      );
      return alvo.includes(termoBusca);
    });
  }

  itens.sort((a, b) => {
    const diffTipo = (ORDEM_TIPO[a.tipo] ?? 9) - (ORDEM_TIPO[b.tipo] ?? 9);
    if (diffTipo !== 0) return diffTipo;

    const diffPrioridade =
      (ORDEM_PRIORIDADE[a.prioridade] ?? 9) - (ORDEM_PRIORIDADE[b.prioridade] ?? 9);
    if (diffPrioridade !== 0) return diffPrioridade;

    return new Date(b.criado_em).getTime() - new Date(a.criado_em).getTime();
  });

  return itens;
}

/**
 * Atualiza o status e observações administrativas de um feedback (exclusivo Super Admin via RLS).
 * Preenche `resolvido_em` quando `status === 'resolvido'`.
 */
export async function atualizarStatusFeedback(
  id: string,
  params: ParamsAtualizarStatusFeedback
): Promise<FeedbackSistemaRegistro> {
  const idLimpo = (id || '').trim();
  if (!idLimpo) {
    throw new Error('Identificador do feedback inválido.');
  }

  const updatePayload: {
    status: StatusFeedback;
    observacoes_admin?: string | null;
    resolvido_em?: string | null;
  } = {
    status: params.status,
  };

  if (params.observacoes_admin !== undefined) {
    updatePayload.observacoes_admin = params.observacoes_admin?.trim() || null;
  }

  if (params.status === 'resolvido') {
    updatePayload.resolvido_em = new Date().toISOString();
  } else if (params.status === 'novo' || params.status === 'em_analise') {
    updatePayload.resolvido_em = null;
  }

  const { data, error } = await supabase
    .from('feedbacks_sistema')
    .update(updatePayload)
    .eq('id', idLimpo)
    .select(
      'id, loja_id, usuario_id, origem, tipo, prioridade, status, titulo_resumo, mensagem_usuario, resposta_ia, rota_url, dispositivo_info, observacoes_admin, resolvido_em, criado_em, atualizado_em, lojas(nome_fantasia), usuarios_loja(nome_completo, perfil)'
    )
    .single();

  if (error || !data) {
    throw new Error('Não foi possível atualizar o status do feedback.');
  }

  return mapearLinhaFeedback(data as LinhaFeedbackRaw);
}

/**
 * Coleta informações básicas e não sensíveis do navegador/viewport para diagnóstico técnico.
 */
export function obterInfoDispositivoFeedback(): string {
  if (typeof window === 'undefined') return 'indisponivel';
  const largura = window.innerWidth;
  const altura = window.innerHeight;
  const plataforma = typeof navigator !== 'undefined' ? navigator.platform || 'web' : 'web';
  const modo = largura < 768 ? 'mobile' : largura < 1024 ? 'tablet' : 'desktop';
  return `${modo} | ${plataforma} | ${largura}x${altura}`.slice(0, 255);
}
