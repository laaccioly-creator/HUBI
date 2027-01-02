import { supabase } from '../lib/supabase';
import { typesafeService, PerguntaTypeSafe } from './typesafeService';
import { Loja, Produto, Pedido, Cliente, RegrasPrecificacaoLoja } from '../types';
import type { ContextoLojaCatalogo, RespostaRubiCatalogo } from './rubiCatalogoService';

export type IntencaoClienteCatalogo =
  | 'rastreio_pedido'
  | 'comprovante_pix'
  | 'orcamento_atacado'
  | 'reclamacao_urgente'
  | 'duvida_produto'
  | 'duvida_frete'
  | 'duvida_pagamento'
  | 'horario_funcionamento'
  | 'listagem_catalogo'
  | 'dados_contato'
  | 'conversa_geral';

export type OrigemTriagemJev = 'local' | 'jev_remoto' | 'fallback_timeout';

export interface ResultadoTriagemCatalogo {
  intencao: IntencaoClienteCatalogo;
  confianca: number;
  origem?: OrigemTriagemJev;
  duracaoMs?: number;
}

/**
 * Extrai o número do pedido na mensagem atual ou recorre ao histórico recente
 */
export const extrairNumeroPedido = (
  mensagem: string,
  historico: Array<{ autor: string; texto: string }> = []
): number | null => {
  if (!mensagem) return null;

  // Se o cliente quer rastrear OUTRO pedido, nunca usar o histórico anterior
  const querOutro = /\b(outro|outra|novo|nova|diferente|trocar|mais um|outra compra)\b/i.test(mensagem);

  // 1. Tentar na mensagem atual
  // Casos: "#1", "#1042", "pedido 1", "pedido #1", "pedido nº 1", "pedido numero 1", "código 1"
  const matchAtual =
    mensagem.match(/#(\d+)/) ||
    mensagem.match(/\bpedido\s*(?:n[uú]?m?e?r?o?|n[oº])?\s*#?\s*(\d+)\b/i) ||
    mensagem.match(/\b(?:c[oó]d(?:igo)?|n[uú]mero|n[oº])\s*#?\s*(\d+)\b/i);

  if (matchAtual && matchAtual[1]) {
    return parseInt(matchAtual[1], 10);
  }

  // Se a mensagem for simplesmente um número puro digitado isoladamente (ex: "1" ou "#1" ou "2")
  const numeroIsolado = mensagem.trim().match(/^#?(\d{1,8})$/);
  if (numeroIsolado && numeroIsolado[1]) {
    const val = parseInt(numeroIsolado[1], 10);
    // Evitar falsos positivos com anos ou DDDs soltos se tiver mais de 8 dígitos
    if (val > 0) return val;
  }

  // Se o usuário pediu OUTRO pedido e não digitou o número na mensagem atual, JAMAIS pegar do histórico
  if (querOutro) {
    return null;
  }

  // Se a mensagem for um comando novo de consulta de rastreio genérico (ex: "rastrear pedido", "onde está o pedido"),
  // não reaproveitar pedido antigo do histórico
  const ehNovoComandoRastreio = /\b(rastrear|rastreio|onde est[aá]|onde t[aá]|cad[eê]|consultar)\b/i.test(mensagem);
  if (ehNovoComandoRastreio) {
    return null;
  }

  // 2. Tentar no histórico de mensagens recentes (apenas se for pergunta complementar, ex: "quem é o entregador?", "tem código?")
  if (historico && historico.length > 0) {
    for (let i = historico.length - 1; i >= 0; i--) {
      const h = historico[i];
      if (h.texto) {
        const matchHist =
          h.texto.match(/#(\d+)/) ||
          h.texto.match(/\bpedido\s*(?:n[uú]?m?e?r?o?|n[oº])?\s*#?\s*(\d+)\b/i) ||
          h.texto.match(/\b(?:c[oó]d(?:igo)?|n[uú]mero|n[oº])\s*#?\s*(\d+)\b/i);
        if (matchHist && matchHist[1]) {
          return parseInt(matchHist[1], 10);
        }
      }
    }
  }

  return null;
};

/**
 * Detecta se a mensagem é puramente um número de telefone / WhatsApp
 */
export const ehApenasTelefone = (texto: string): string | null => {
  if (!texto) return null;
  const digitos = texto.replace(/\D/g, '');
  if (digitos.length >= 8 && digitos.length <= 13) {
    // Se a mensagem contiver praticamente apenas os números e pontuações de telefone
    const semNumeros = texto.replace(/[\d\s()+-]/g, '').trim();
    if (semNumeros.length <= 10) {
      return digitos;
    }
  }
  const matchTel = texto.match(/(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[-\s]?\d{4}/);
  if (matchTel) {
    return matchTel[0].replace(/\D/g, '');
  }
  return null;
};

/**
 * Valida de forma estrita se a mensagem é um comprovante bancário legítimo
 */
export const ehComprovantePixLegitimo = (texto: string): boolean => {
  const t = (texto || '').toLowerCase();
  // DEVE conter termos explícitos de comprovante bancário
  const termosBancarios = [
    'comprovante', 'autenticacao', 'autenticação', 'transacao pix', 'transação pix',
    'transferencia pix', 'transferência pix', 'pix realizado', 'pagamento realizado com sucesso',
    'chave pix', 'id da transacao', 'id da transação', 'comprovante de envio', 'comprovante de pagamento',
    'comprovante de transferência', 'comprovante de transferencia'
  ];

  const temTermoBancario = termosBancarios.some(tb => t.includes(tb));
  if (!temTermoBancario) return false;

  // E deve ter indicativo financeiro ou de instituição
  const temIndicativoFinanceiro = /\b(r\$|\d+[,.]\d{2}|banco|institui[cç][aã]o|inter|nubank|bradesco|itau|itaú|caixa|santander|sicredi|sicoob|mercado\s*pago)\b/i.test(t);
  return temIndicativoFinanceiro;
};

const SAUDACOES_CURTAS_EXATAS = new Set([
  'bom dia',
  'boa tarde',
  'boa noite',
  'ola',
  'oi',
  'oie',
  'opa',
  'ei',
  'e ai',
  'eai',
  'fala',
  'salve',
  'tudo bem',
  'tudo bom',
  'como vai',
  'ola tudo bem',
  'oi tudo bem',
  'oie tudo bem',
  'opa tudo bem',
  'bom dia tudo bem',
  'boa tarde tudo bem',
  'boa noite tudo bem',
  'e ai tudo bem',
  'ola rubi',
  'oi rubi',
  'oie rubi',
  'opa rubi',
  'bom dia rubi',
  'boa tarde rubi',
  'boa noite rubi',
  'e ai rubi',
  'fala rubi',
  'salve rubi',
  'oi rubi tudo bem',
  'ola rubi tudo bem',
  'opa rubi tudo bem',
  'bom dia rubi tudo bem',
  'boa tarde rubi tudo bem',
  'boa noite rubi tudo bem'
]);

/**
 * Detecta se a mensagem é apenas uma saudação curta, sem dúvida ou pedido adicional.
 */
export const ehSaudacaoCurtaCatalogo = (texto: string): boolean => {
  if (!texto) return false;
  const norm = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return false;
  return norm.split(' ').length <= 5 && SAUDACOES_CURTAS_EXATAS.has(norm);
};

/**
 * Retorna a saudação adequada ao horário local do dispositivo.
 */
export const obterSaudacaoPorHorario = (data: Date = new Date()): 'Bom dia' | 'Boa tarde' | 'Boa noite' => {
  const hora = data.getHours();
  if (hora >= 5 && hora < 12) return 'Bom dia';
  if (hora >= 12 && hora < 18) return 'Boa tarde';
  return 'Boa noite';
};

// [PEIXINHO 1] Guardas puras compartilhadas para impedir que "pode confirmar o pedido"
// caia em rastreamento/consulta de pedido antigo finalizado (ex.: #144).
export const ehPedidoExplicitoRastreio = (
  mensagem: string,
  historico: Array<{ autor: 'rubi' | 'cliente'; texto: string }> = []
): boolean => {
  const textoLimpo = (mensagem || '').trim();
  if (!textoLimpo) return false;
  const tLower = textoLimpo.toLowerCase();
  const tSemAcento = tLower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const termosExplicitosRastreio = [
    /\bonde\s+est[aá]\s+(?:o\s+)?(?:meu\s+)?pedido\b/i,
    /\bonde\s+t[aá]\s+(?:o\s+)?(?:meu\s+)?pedido\b/i,
    /\bcad[eê]\s+(?:o\s+)?(?:meu\s+)?pedido\b/i,
    /\brastre(?:ar|io)\b/i,
    /\bstatus\s+(?:do\s+pedido|da\s+entrega|do\s+envio)\b/i,
    /\bacompanhar\s+(?:o\s+)?(?:meu\s+)?pedido\b/i,
    /\bandamento\s+(?:do\s+)?(?:meu\s+)?pedido\b/i,
    /\b(?:enviaram|despacharam)\s+(?:o\s+)?(?:meu\s+)?pedido\b/i,
    /\bj[aá]\s+(?:enviou|foi\s+despachado|saiu\s+para\s+entrega)\b/i,
    /\bc[oó]digo\s+de\s+rastreio\b/i,
    /\blink\s+de\s+rastreio\b/i,
    /\bpedido\s*#?\s*\d{1,8}\b/i,
    /^#\s*\d{1,8}\b/
  ];
  if (termosExplicitosRastreio.some((rx) => rx.test(tLower))) {
    return true;
  }

  // Número isolado somente quando a conversa recente já estava em contexto de rastreio
  if (/^\d{1,8}$/.test(textoLimpo)) {
    const ultimas = historico.slice(-6);
    const estavaEmRastreio = ultimas.some((m) => {
      const n = (m.texto || '').toLowerCase();
      return (
        n.includes('número do pedido') ||
        n.includes('numero do pedido') ||
        n.includes('rastre') ||
        n.includes('código') ||
        n.includes('localizei o seu pedido')
      );
    });
    return estavaEmRastreio;
  }

  if (/\b(status|acompanhamento)\b/i.test(tSemAcento) && /\bpedido\b/i.test(tSemAcento)) {
    return true;
  }
  return false;
};

export const ehMensagemConfirmacaoFechamentoSacola = (
  mensagem: string,
  contexto: ContextoLojaCatalogo
): boolean => {
  const textoLimpo = (mensagem || '').trim();
  if (!textoLimpo) return false;
  const historico = contexto.historicoMensagens || [];
  if (ehPedidoExplicitoRastreio(textoLimpo, historico)) return false;

  const tSemAcento = textoLimpo
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,!?]+$/g, '')
    .trim();

  const temItensSacola = Boolean(
    contexto.resumoCarrinho?.itens && contexto.resumoCarrinho.itens.length > 0
  );
  const ultimaMsgRubi = [...historico]
    .reverse()
    .find((m) => m.autor === 'rubi')?.texto || '';
  const ultimaNorm = ultimaMsgRubi
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const turnoAnteriorPerguntouConfirmacao =
    /\b(?:posso\s+confirmar|posso\s+fechar|posso\s+finalizar|deseja\s+(?:incluir|acrescentar)\s+mais|mais\s+alguma\s+coisa\s+ou\s+(?:ja\s+)?posso\s+confirmar)\b/i.test(
      ultimaNorm
    );

  if (!temItensSacola && !turnoAnteriorPerguntouConfirmacao) {
    return false;
  }

  const rxConfirmacaoExplicita =
    /\b(?:pode\s+confirmar|confirmar\s+(?:o\s+)?pedido|confirma\s+(?:o\s+)?pedido|fechar\s+(?:o\s+)?pedido|finalizar\s+(?:o\s+)?pedido|concluir\s+(?:o\s+)?pedido|pode\s+fechar|pode\s+finalizar|fechar\s+(?:a\s+)?sacola|fechar\s+(?:a\s+)?compra|finalizar\s+(?:a\s+)?compra)\b/i;
  const rxConfirmacaoCurta =
    /^(?:sim|sim\s+pode|sim\s+por\s+favor|claro|pode|pode\s+sim|confirma|confirmo|confirmado|fechado|so\s+isso|e\s+so\s+isso|apenas\s+isso|nada\s+mais|nao\s+obrigad[oa]|nao\s+so\s+isso|nao\s+pode\s+confirmar|nao\s+pode\s+fechar)$/i;

  return (
    rxConfirmacaoExplicita.test(tSemAcento) ||
    (turnoAnteriorPerguntouConfirmacao && rxConfirmacaoCurta.test(tSemAcento))
  );
};

export const rubiCatalogoJevService = {
  /**
   * Classifica a intenção operacional do cliente no catálogo via Jev (System One) com consciência de contexto.
   * Orçamento estrito de 650ms com degradação graciosa para heurística local.
   */
  async classificarIntencao(
    mensagem: string,
    contexto: ContextoLojaCatalogo,
    permitirRemoto: boolean = true
  ): Promise<ResultadoTriagemCatalogo> {
    const t0 = Date.now();
    const finalizar = (
      intencao: IntencaoClienteCatalogo,
      confianca: number,
      origem: OrigemTriagemJev
    ): ResultadoTriagemCatalogo => {
      const duracaoMs = Date.now() - t0;
      console.info('[HUBI JEV ⏱️]', {
        intencao,
        origem,
        duracaoMs,
        confianca: Number(confianca.toFixed(2))
      });
      return { intencao, confianca, origem, duracaoMs };
    };

    const textoLimpo = (mensagem || '').trim();
    if (!textoLimpo) {
      return finalizar('conversa_geral', 1.0, 'local');
    }

    // 0. Fluxo ativo de identificação/confirmação de terceiro para agendamento
    //    Evita que respostas curtas ("1", "2", "sim", "não sei", nome completo) sejam
    //    desviadas para rastreio_pedido ou dados_contato.
    const etapaTerceiro = contexto.estadoAgendamentoTerceiro?.etapa;
    if (etapaTerceiro && etapaTerceiro !== 'nenhum' && etapaTerceiro !== 'resolvido') {
      return finalizar('conversa_geral', 0.99, 'local');
    }

    // 0.1. Resposta curta a lista numerada de serviços exibida no turno anterior ("1", "a primeira", "a laser", "cera")
    const ultimaMsgRubiHist = [...(contexto.historicoMensagens || [])]
      .reverse()
      .find((m) => m.autor === 'rubi')?.texto || '';
    const ultimaMsgEhListaOpcoes =
      /^\s*1[.)]\s+\*\*/m.test(ultimaMsgRubiHist) &&
      /^\s*2[.)]\s+\*\*/m.test(ultimaMsgRubiHist) &&
      /qual\s+delas|prefere\s+agendar/i.test(ultimaMsgRubiHist);
    if (
      ultimaMsgEhListaOpcoes &&
      /^(?:quero\s+|pode\s+ser\s+|escolho\s+|prefiro\s+)?(?:a\s+|o\s+|opcao\s+|numero\s+|n\s*)?(?:\d{1,2}|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa]|[a-zà-ÿ\s]{2,30})[.!?]*$/i.test(
        textoLimpo
      )
    ) {
      return finalizar('conversa_geral', 0.99, 'local');
    }

    const tLower = textoLimpo.toLowerCase();
    const tSemAcento = tLower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const historico = contexto.historicoMensagens || [];

    // Checar se a conversa recente estava em contexto de rastreio de pedido
    const ultimasMsgs = historico.slice(-3);
    const estavaEmContextoRastreio = ultimasMsgs.some(m => {
      const t = (m.texto || '').toLowerCase();
      return (
        t.includes('pedido') ||
        t.includes('rastre') ||
        t.includes('entrega') ||
        t.includes('whatsapp cadastrado') ||
        t.includes('número do seu pedido') ||
        t.includes('numero do seu pedido')
      );
    });

    const ehHorarioCurto =
      /^(?:as|para\s+as|pode\s+ser\s+as|quero\s+as|prefiro\s+as|marcar\s+as|agendar\s+as|por\s+volta\s+das?)?\s*\d{1,2}(?::\d{2}|h(?:\d{2})?)\s*[.!?]*$/i.test(
        tSemAcento.trim()
      );

    const estavaEmContextoAgendamento = historico.slice(-6).some(m => {
      const t = (m.texto || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return (
        /\b(marcar|agendar|agendamento|vaga|vagas|horarios?|profissiona|preferencia|para\s+qual\s+dia|qual\s+deles|qual\s+horario|posso\s+confirmar|incluir\s+algum\s+produto|corte|escova|unha|sobrancelha|barba|coloracao|hidratacao|luzes|mechas|manicure|pedicure)\b/.test(
          t
        ) || /\b\d{1,2}(?::\d{2}|h)\b/.test(t)
      );
    });

    const pediuHorarioFuncionamentoExplicito =
      /\b(horario\s+de\s+funcionamento|horarios?\s+de\s+atendimento|que\s+horas\s+(?:abre|abrem|fecha|fecham|funciona|funcionam)|abre\s+(?:hoje|sabado|domingo|segunda|terca|quarta|quinta|sexta|amanha)|esta\s+aberto|estao\s+abertos|dias\s+de\s+funcionamento|expediente)\b/i.test(
        tSemAcento
      );

    // 1. CHECAGEM CRÍTICA DE TELEFONE PURO
    // Se o cliente digitou apenas o telefone (ex: "85997374372" ou "(85) 99737-4372"):
    const telefoneDetectado = ehApenasTelefone(textoLimpo);
    if (telefoneDetectado) {
      // Se estava em contexto de rastreio, é 100% continuação de rastreio de pedido!
      if (estavaEmContextoRastreio) {
        return finalizar('rastreio_pedido', 1.0, 'local');
      }
      // Se não estava em rastreio, é fornecimento de dados de contato/cadastro (NUNCA comprovante pix!)
      return finalizar('dados_contato', 1.0, 'local');
    }

    // 2. RECLAMAÇÃO URGENTE EVIDENTE (MÁXIMA PRIORIDADE)
    // Casos: embalagem rasgada, produto quebrado, danificado, estragado, pedido errado, etc.
    const ehReclamacaoUrgente = /\b(quebrad[oa]s?|rasgad[oa]s?|danificad[oa]s?|avariad[oa]s?|furad[oa]s?|violad[oa]s?|abert[oa]s?|amassad[oa]s?|vazand[oa]s?|estragad[oa]s?|vencid[oa]s?|defeit[oa]s?|faltand[oa]s?|faltou|veio errado|trocad[oa]s?|cancelar pedido|golpe|reclamar|reclama[cç][aã]o|estorno|devolu[cç][aã]o|devolver|reembolso|n[aã]o chegou|atraso absurdo)\b/i.test(tLower);
    if (ehReclamacaoUrgente) {
      return finalizar('reclamacao_urgente', 0.99, 'local');
    }

    // 3. COMPROVANTE PIX (Rigorosamente validado)
    if (ehComprovantePixLegitimo(textoLimpo)) {
      return finalizar('comprovante_pix', 0.98, 'local');
    }

    // 4. ATACADO EVIDENTE
    if (
      /\b(atacado|autoatacado|revenda|distribuidor|comprar em quantidade|pre[cç]o de atacado|tabela de atacado|lote)\b/i.test(tLower)
    ) {
      return finalizar('orcamento_atacado', 0.95, 'local');
    }

    // [PEIXINHO 1] Confirmação/fechamento da sacola atual nunca deve ser classificada como rastreio de pedido antigo
    if (ehMensagemConfirmacaoFechamentoSacola(textoLimpo, contexto)) {
      return finalizar('conversa_geral', 0.99, 'local');
    }

    // [PEIXINHO 1] Resposta rápida sobre retirada vs. entrega (pedido híbrido ou somente produtos) não deve cair em duvida_frete
    if (
      /como\s+voc[eê]\s+prefere\s+receber\s+(?:os\s+)?\*{0,2}(?:produtos|itens|seu\s+pedido)\*{0,2}|retirar\s+na\s+loja(?:\s+junto\s+com\s+o\s+servi[cç]o)?/i.test(
        ultimasMsgs.slice(-2).map((m) => m.texto || '').join(' ')
      ) &&
      /\b(retirar|retirada|junto\s+com\s+o\s+servi[cç]o|quero\s+entrega|por\s+entrega|entrega|na\s+loja)\b/i.test(
        tSemAcento
      )
    ) {
      return finalizar('conversa_geral', 0.99, 'local');
    }

    // [PEIXINHO 2] Resposta rápida sobre forma de pagamento em pedido híbrido não deve cair em duvida_pagamento
    if (
      /como\s+voc[eê]\s+prefere\s+realizar\s+o\s+pagamento|diferencie\s+entre\s+\*{0,2}cart[aã]o\s+de\s+d[eé]bito\*{0,2}/i.test(
        ultimasMsgs.slice(-2).map((m) => m.texto || '').join(' ')
      ) &&
      /\b(mercado\s+pago|pagar\s+online|online|pagar\s+na\s+loja|pagar\s+na\s+entrega|cartao|debito|credito|dinheiro|fiado|caderneta)\b/i.test(
        tSemAcento
      )
    ) {
      return finalizar('conversa_geral', 0.99, 'local');
    }

    // 5. RASTREIO EVIDENTE
    // ATENÇÃO: Expressões com real intenção de rastreio (NUNCA 'meu pedido' isolado)
    if (ehPedidoExplicitoRastreio(textoLimpo, historico)) {
      return finalizar('rastreio_pedido', 0.98, 'local');
    }

    // 5.0. HORÁRIO CURTO / CONTINUAÇÃO DE AGENDAMENTO EM ANDAMENTO
    // Nunca classificar "Às 9:00.", "10h", "14:00" etc. como "horário de funcionamento da loja"
    if (ehHorarioCurto || (estavaEmContextoAgendamento && !pediuHorarioFuncionamentoExplicito && /\b(\d{1,2}(?::\d{2}|h)|manha|tarde|noite|hoje|amanha|qualquer\s+um|tanto\s+faz|nao\s+tenho\s+preferencia|sem\s+preferencia)\b/i.test(tSemAcento))) {
      return finalizar('conversa_geral', 0.96, 'local');
    }

    // 5.1. HORÁRIO DE FUNCIONAMENTO DA LOJA (RESPOSTA DIRETA SEM CHAMAR GEMINI)
    const parecePedidoAgendamento =
      estavaEmContextoAgendamento ||
      ehHorarioCurto ||
      /\b(marcar|agendar|agendamento|vaga|vagas|corte|unha|escova|sobrancelha|barba)\b/i.test(tSemAcento);
    if (
      !ehHorarioCurto &&
      pediuHorarioFuncionamentoExplicito &&
      !/\b(marcar|agendar|agendamento|vaga|vagas|corte|unha|escova|sobrancelha|barba)\b/i.test(tSemAcento)
    ) {
      return finalizar('horario_funcionamento', 0.97, 'local');
    }

    // 5.2. FORMAS DE PAGAMENTO EVIDENTES (RESPOSTA DIRETA SEM CHAMAR GEMINI)
    if (
      !parecePedidoAgendamento &&
      /\b(formas?\s+de\s+pagamento|como\s+(?:posso\s+)?pagar|aceita\s+(?:pix|cartao|credito|debito|dinheiro|mercado\s*pago)|parcela|parcelamento|divide\s+no\s+cartao)\b/i.test(
        tSemAcento
      )
    ) {
      return finalizar('duvida_pagamento', 0.96, 'local');
    }

    // 5.3. LISTAGEM GERAL DO CATÁLOGO (RESPOSTA DIRETA SEM CHAMAR GEMINI)
    if (
      !parecePedidoAgendamento &&
      /\b(quais\s+(?:os\s+)?(?:servicos|produtos)|o\s+que\s+voces\s+(?:fazem|oferecem|vendem|tem)|mostra\s+(?:o\s+)?catalogo|ver\s+(?:o\s+)?catalogo|lista\s+de\s+(?:servicos|produtos)|manda\s+os\s+(?:servicos|produtos))\b/i.test(
        tSemAcento
      )
    ) {
      return finalizar('listagem_catalogo', 0.95, 'local');
    }

    // 5.4. DÚVIDA TÉCNICA OU INFORMATIVA SOBRE PRODUTO EM CONSULTA
    if (
      contexto.produtoConsultado &&
      /\b(mais\s+informa|especificac|detalhe|caracteristica|ficha\s+tecnica|como\s+funciona|para\s+que\s+serve|compatib|duvida\s+sobre\s+o\s+(?:produto|servico))\b/i.test(
        tLower
      )
    ) {
      return finalizar('duvida_produto', 0.96, 'local');
    }

    // 5.5. SAUDAÇÃO CURTA PURA (CLASSIFICAÇÃO LOCAL INSTANTÂNEA, SEM CHAMADA REMOTA)
    if (ehSaudacaoCurtaCatalogo(textoLimpo)) {
      return finalizar('conversa_geral', 0.99, 'local');
    }

    // 6. CONSULTA AO JEV PARA CASOS SUTIS COM ORÇAMENTO ESTRITO DE 650MS (SOMENTE QUANDO NECESSÁRIO)
    let fallbackOrigem: OrigemTriagemJev = 'local';
    if (permitirRemoto) {
      let timeoutJevId: ReturnType<typeof setTimeout> | null = null;
      try {
        const criteria: Record<string, string> = {
          rastreio_pedido: 'O cliente pergunta sobre o andamento, entrega, envio, prazo ou código de rastreio de um pedido já feito.',
          orcamento_atacado: 'O cliente quer saber sobre compras no atacado, revenda, preços diferenciados ou grandes quantidades.',
          reclamacao_urgente: 'O cliente relata um problema grave com um pedido recebido (defeito, item errado, pacote danificado ou cancelamento).',
          duvida_produto: 'O cliente tem dúvida técnica ou comercial sobre algum item (como usar, tamanho, composição, para que serve).',
          duvida_frete: 'O cliente pergunta sobre valor do frete, entrega na região dele ou retirada na loja.',
          duvida_pagamento: 'O cliente pergunta quais formas de pagamento são aceitas (cartão, pix, dinheiro, parcelas, divide).',
          horario_funcionamento: 'O cliente pergunta o horário ou dias de funcionamento/abertura/fechamento da loja.',
          listagem_catalogo: 'O cliente pede uma listagem geral dos serviços ou produtos oferecidos pela loja.',
          conversa_geral: 'Saudação, agradecimento ou mensagem conversacional aberta.'
        };

        const perguntas: Record<string, PerguntaTypeSafe> = {
          intencao_cliente: typesafeService.criarChoice(
            'Analise a mensagem enviada pelo cliente no chat de atendimento da loja e classifique a intenção predominante.',
            criteria
          )
        };

        const resultado = await Promise.race([
          typesafeService.avaliar(
            {
              mensagem: textoLimpo,
              segmento_loja: contexto.loja.configuracoes_extras?.perfil_negocio?.segmento || 'geral'
            },
            perguntas,
            'jev-latest',
            600
          ),
          new Promise<null>((resolve) => {
            timeoutJevId = setTimeout(() => resolve(null), 650);
          })
        ]);

        if (!resultado) {
          fallbackOrigem = 'fallback_timeout';
        } else {
          const ans = resultado.answers.intencao_cliente;
          if (ans?.type === 'choice' && ans.choice && ans.choice in criteria) {
            if (ans.choice === 'horario_funcionamento' && (parecePedidoAgendamento || ehHorarioCurto)) {
              return finalizar('conversa_geral', 0.92, 'local');
            }
            return finalizar(ans.choice as IntencaoClienteCatalogo, ans.confidence, 'jev_remoto');
          }
        }
      } catch (err) {
        fallbackOrigem = 'fallback_timeout';
        console.warn('[rubiCatalogoJevService] Fallback gracioso na triagem de intenção:', (err as Error).message);
      } finally {
        if (timeoutJevId !== null) {
          clearTimeout(timeoutJevId);
        }
      }
    }

    // 7. Fallback inteligente local
    if (/\b(frete|entrega|retirar|buscar|motoboy|taxa)\b/i.test(tSemAcento)) {
      return finalizar('duvida_frete', 0.8, fallbackOrigem);
    }
    if (/\b(pagar|pagamento|cartao|pix|parcela|divide)\b/i.test(tSemAcento)) {
      return finalizar('duvida_pagamento', 0.8, fallbackOrigem);
    }
    if (/\b(horario|aberto|abre|fecha|funciona)\b/i.test(tSemAcento) && !parecePedidoAgendamento) {
      return finalizar('horario_funcionamento', 0.78, fallbackOrigem);
    }

    return finalizar('conversa_geral', 0.7, fallbackOrigem);
  },

  /**
   * Rastreia instantaneamente pedidos do cliente no banco Supabase com isolamento de tenant.
   * Conecta por número do pedido (ex: #1) ou por telefone/WhatsApp em < 300ms.
   */
  async rastrearPedidoCliente(
    mensagem: string,
    contexto: ContextoLojaCatalogo
  ): Promise<RespostaRubiCatalogo> {
    const lojaId = contexto.loja.id;
    const nomeLoja = contexto.loja.nome_fantasia || 'nossa loja';
    const historico = contexto.historicoMensagens || [];

    // 1. Extrair número de pedido (na mensagem atual ou no histórico recente)
    const querOutro = /\b(outro|outra|novo|nova|diferente|trocar|mais um|outra compra)\b/i.test(mensagem);
    const numeroPedidoExtraido = extrairNumeroPedido(mensagem, querOutro ? [] : historico);

    // Se o cliente quer explicitamente rastrear outro pedido e ainda não informou o número
    if (querOutro && !numeroPedidoExtraido) {
      return {
        texto: `Com certeza! Me informe por favor o **número do outro pedido** (ex: #2) ou o seu **WhatsApp cadastrado** para eu consultar agora mesmo! 📦✨`
      };
    }

    // 2. Extrair telefone ou WhatsApp (na mensagem atual, no contexto ou no histórico)
    let telefoneBusca: string | null = ehApenasTelefone(mensagem);
    if (!telefoneBusca) {
      const matchTel = mensagem.match(/(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[-\s]?\d{4}/);
      if (matchTel) {
        telefoneBusca = matchTel[0].replace(/\D/g, '');
      } else if (contexto.clienteAtual?.telefone) {
        telefoneBusca = contexto.clienteAtual.telefone.replace(/\D/g, '');
      }
    }

    // 3. Consultar no Supabase com blindagem RLS (.eq('loja_id', lojaId))
    try {
      let query = supabase
        .from('pedidos')
        .select(`
          id,
          numero_pedido,
          status,
          status_pagamento,
          valor_total,
          criado_em,
          codigo_rastreio,
          link_rastreio,
          entregador_nome,
          nome_transportadora
        `)
        .eq('loja_id', lojaId)
        .order('criado_em', { ascending: false })
        .limit(1);

      // Prioridade 1: Buscar diretamente pelo número do pedido (ex: #1, #2)
      if (numeroPedidoExtraido) {
        query = query.eq('numero_pedido', numeroPedidoExtraido);
      } else if (telefoneBusca && telefoneBusca.length >= 8) {
        // Prioridade 2: Buscar pelos últimos 8 dígitos do telefone
        const ultimos8 = telefoneBusca.slice(-8);
        query = query.ilike('cliente_telefone_avulso', `%${ultimos8}%`);
      } else if (contexto.clienteAtual?.id && !querOutro) {
        query = query.eq('cliente_id', contexto.clienteAtual.id);
      } else {
        // Não há nem número de pedido nem telefone identificado ainda
        return {
          texto: `Consigo consultar o status da sua entrega agora mesmo! 📦✨\n\nPor favor, **digite o número do seu pedido** (ex: #1, #2) ou o seu **WhatsApp cadastrado** na compra para eu localizar o seu pacote imediatamente!`
        };
      }

      const { data: pedidosEncontrados, error } = await query;

      if (error) {
        console.warn('[rubiCatalogoJevService] Erro ao consultar rastreio no banco:', error);
        throw error;
      }

      // Se buscou pelo telefone e não achou, mas tínhamos um número de pedido histórico, tenta por ele
      if ((!pedidosEncontrados || pedidosEncontrados.length === 0) && numeroPedidoExtraido) {
        const { data: retryPorNumero } = await supabase
          .from('pedidos')
          .select(`
            id,
            numero_pedido,
            status,
            status_pagamento,
            valor_total,
            criado_em,
            codigo_rastreio,
            link_rastreio,
            entregador_nome,
            nome_transportadora
          `)
          .eq('loja_id', lojaId)
          .eq('numero_pedido', numeroPedidoExtraido)
          .limit(1);

        if (retryPorNumero && retryPorNumero.length > 0) {
          return this.formatarRespostaPedido(retryPorNumero[0], nomeLoja);
        }
      }

      if (!pedidosEncontrados || pedidosEncontrados.length === 0) {
        const termoBuscado = numeroPedidoExtraido ? `número #${numeroPedidoExtraido}` : (telefoneBusca ? `WhatsApp informado` : `seus dados`);
        return {
          texto: `Não localizei nenhum pedido com o ${termoBuscado} na **${nomeLoja}**.\n\nPoderia conferir o número do pedido? Se preferir, você também pode falar com a nossa equipe no botão do WhatsApp! 😊`
        };
      }

      return this.formatarRespostaPedido(pedidosEncontrados[0], nomeLoja);
    } catch (err) {
      console.warn('[rubiCatalogoJevService] Falha ao processar rastreio determinístico:', err);
      return {
        texto: `Estou consultando seu pedido na **${nomeLoja}**! Para agilizar com segurança, você pode me informar o número do pedido ou entrar em contato direto pelo nosso WhatsApp. 😊`
      };
    }
  },

  /**
   * Formata a resposta com status em tempo real e link de rastreio interativo
   */
  formatarRespostaPedido(pedido: any, nomeLoja: string): RespostaRubiCatalogo {
    const formaEntregaNome = pedido.nome_transportadora || (pedido.forma_entrega as any)?.nome || 'Entrega Local';

    // Mapeamento amigável de status cobrindo todos os status do HUBI (incluindo 'concluido')
    const statusMap: Record<string, { rotulo: string; emoji: string; explicacao: string }> = {
      pendente: {
        rotulo: 'Aguardando Confirmação',
        emoji: '⏳',
        explicacao: 'Seu pedido foi recebido e está aguardando confirmação de pagamento ou separação.'
      },
      aprovado: {
        rotulo: 'Confirmado',
        emoji: '✅',
        explicacao: 'Pagamento e pedido confirmados com sucesso! Já está em nossa fila de expedição.'
      },
      em_preparo: {
        rotulo: 'Em Separação & Embalagem',
        emoji: '📦',
        explicacao: 'Nossa equipe está preparando e embalando seus produtos com todo cuidado e discrição.'
      },
      pronto_para_entrega: {
        rotulo: 'Pronto para Despacho',
        emoji: '🏷️',
        explicacao: 'Pacote finalizado e pronto para ser retirado pelo entregador ou transportadora.'
      },
      em_rota: {
        rotulo: 'Em Rota de Entrega',
        emoji: '🛵',
        explicacao: 'Seu pacote já saiu para entrega e está a caminho do seu endereço!'
      },
      entregue: {
        rotulo: 'Entregue com Sucesso',
        emoji: '🎉',
        explicacao: 'O seu pedido foi concluído e entregue no endereço cadastrado!'
      },
      concluido: {
        rotulo: 'Entregue com Sucesso',
        emoji: '🎉',
        explicacao: 'O seu pedido foi finalizado e entregue com sucesso!'
      },
      cancelado: {
        rotulo: 'Cancelado',
        emoji: '❌',
        explicacao: 'Este pedido foi cancelado.'
      }
    };

    const infoStatus = statusMap[pedido.status] || {
      rotulo: pedido.status || 'Processando',
      emoji: '🚚',
      explicacao: 'Seu pedido está em andamento.'
    };

    const linkRastreioPublico = `/order-tracking/${pedido.id}`;
    let detalhesEnvio = '';

    if (pedido.codigo_rastreio) {
      detalhesEnvio += `\n📮 **Código de Rastreio:** \`${pedido.codigo_rastreio}\``;
    }
    if (pedido.link_rastreio) {
      detalhesEnvio += `\n📍 [Clique aqui para rastrear a rota da entrega no mapa](${pedido.link_rastreio})`;
    }
    if (pedido.entregador_nome) {
      detalhesEnvio += `\n🛵 **Entregador:** ${pedido.entregador_nome}`;
    }

    const respostaTexto = `Localizei o seu pedido **#${pedido.numero_pedido}**! ${infoStatus.emoji}\n\n` +
      `• **Status:** **${infoStatus.rotulo}**\n` +
      `• **Total:** R$ ${Number(pedido.valor_total || 0).toFixed(2)}\n` +
      `• **Forma de Envio:** ${formaEntregaNome}\n\n` +
      `${infoStatus.explicacao}${detalhesEnvio}\n\n` +
      `📲 Você pode acompanhar todos os detalhes e atualizações em tempo real pelo link:\n` +
      `👉 [Acompanhar Pedido #${pedido.numero_pedido}](${linkRastreioPublico})`;

    return {
      texto: respostaTexto
    };
  },

  /**
   * Avalia e confirma recebimento de Comprovante de Pagamento PIX com Noul em tempo recorde.
   */
  async processarComprovantePix(
    mensagem: string,
    contexto: ContextoLojaCatalogo
  ): Promise<RespostaRubiCatalogo> {
    const nomeLoja = contexto.loja.nome_fantasia || 'nossa loja';
    const nomeCliente = contexto.nomeClienteAtual || contexto.clienteAtual?.nome || '';

    // Extrair valor se presente no texto (ex: R$ 120,00 ou 120.00)
    const matchValor = mensagem.match(/r\$\s*(\d+[.,]\d{2})/i) || mensagem.match(/\b(\d+[,.]\d{2})\b/);
    const valorStr = matchValor ? ` no valor de **R$ ${matchValor[1].replace('.', ',')}**` : '';

    return {
      texto: `Recebi o seu **comprovante de pagamento Pix**${valorStr}! 💳✅\n\n` +
        `Muito obrigado${nomeCliente ? `, ${nomeCliente}` : ''}! Já notifiquei a equipe da **${nomeLoja}** para validação imediata e despacho do seu pedido.\n\n` +
        `Assim que o envio for iniciado, você receberá a notificação com o acompanhamento da entrega em tempo real! 🎉`
    };
  },

  /**
   * Responde sobre Atacado e Revenda imediatamente a partir das regras ativas da loja.
   */
  processarDuvidaAtacado(
    contexto: ContextoLojaCatalogo
  ): RespostaRubiCatalogo {
    const nomeLoja = contexto.loja.nome_fantasia || 'nossa loja';
    const regras = contexto.regrasAtivas;
    const isAtacadoAtivo = Boolean(regras.descontoAtacado > 0 || regras.valorMinimoAtacado > 0 || regras.qtdTotalMinimaAtacado > 0);
    const isAutoAtivo = Boolean(regras.descontoAutoatacado > 0 || regras.valorMinimoAutoatacado > 0 || regras.qtdTotalMinimaAutoatacado > 0);

    if (!isAtacadoAtivo && !isAutoAtivo) {
      return {
        texto: `Na **${nomeLoja}**, nossos preços já são muito competitivos e justos para todos os clientes! Se você precisar de um pedido especial ou em grande volume, fale diretamente com a gente pelo WhatsApp: **${contexto.loja.whatsapp || 'no botão do catálogo'}**.`
      };
    }

    let resposta = `🛍️ **Condições Especiais de Atacado na ${nomeLoja}:**\n\n`;
    if (isAtacadoAtivo) {
      if (contexto.loja.tipo_minimo_padrao_atacado === 'quantidade') {
        resposta += `• **Preço de Atacado:** A partir de **${regras.qtdTotalMinimaAtacado} unidades** na sacola;\n`;
      } else {
        resposta += `• **Preço de Atacado:** A partir de **R$ ${regras.valorMinimoAtacado.toFixed(2)}** no total do pedido;\n`;
      }
      if (regras.descontoAtacado > 0) {
        resposta += `  *(Desconto médio de até ${regras.descontoAtacado}% nos produtos participantes)*\n`;
      }
    }

    if (isAutoAtivo) {
      if (contexto.loja.tipo_minimo_padrao_autoatacado === 'quantidade') {
        resposta += `• **Distribuidor / Autoatacado:** A partir de **${regras.qtdTotalMinimaAutoatacado} unidades**;\n`;
      } else {
        resposta += `• **Distribuidor / Autoatacado:** A partir de **R$ ${regras.valorMinimoAutoatacado.toFixed(2)}**;\n`;
      }
      if (regras.descontoAutoatacado > 0) {
        resposta += `  *(Desconto exclusivo para fardos e revenda de até ${regras.descontoAutoatacado}%)*\n`;
      }
    }

    resposta += `\n💡 Os descontos são calculados automaticamente ao adicionar os itens na sacola! Quer que eu te indique os produtos mais vendidos para revenda? 😊`;
    return { texto: resposta };
  },

  /**
   * Responde a reclamações críticas com máxima empatia e direcionamento humano imediato.
   */
  processarReclamacaoUrgente(
    mensagem: string,
    contexto: ContextoLojaCatalogo
  ): RespostaRubiCatalogo {
    const nomeLoja = contexto.loja.nome_fantasia || 'nossa loja';
    const whatsapp = contexto.loja.whatsapp ? contexto.loja.whatsapp.replace(/\D/g, '') : '';
    const linkWhatsApp = whatsapp
      ? `https://wa.me/55${whatsapp}?text=${encodeURIComponent(`Olá, preciso de suporte urgente sobre meu pedido na loja ${nomeLoja}: ${mensagem}`)}`
      : null;

    let texto = `Lamento muito por essa situação! Na **${nomeLoja}**, prezamos pela satisfação total dos nossos clientes e vamos resolver isso para você com prioridade máxima. 🙏\n\n`;

    if (linkWhatsApp) {
      texto += `Para que um responsável analise seu caso agora mesmo e faça a troca, reembolso ou correção, por favor acesse nosso canal direto de atendimento:\n\n` +
        `👉 [Falar com Suporte Humano no WhatsApp](${linkWhatsApp})\n\n` +
        `Nossa equipe já está de prontidão para te atender e garantir a melhor solução! ✨`;
    } else {
      texto += `Por favor, entre em contato direto pelo nosso WhatsApp oficial no botão no topo do catálogo para que um gerente atenda você imediatamente! ✨`;
    }

    return { texto };
  },

  /**
   * Responde diretamente sobre horário de funcionamento usando apenas dados reais da loja.
   */
  processarHorarioFuncionamento(contexto: ContextoLojaCatalogo): RespostaRubiCatalogo {
    const loja = contexto.loja;
    const nomeLoja = loja.nome_fantasia || 'nossa loja';
    const cfgHorarios = ((loja.configuracoes_extras as Record<string, any> | null | undefined)
      ?.horarios_funcionamento || {}) as {
      descricao?: string;
      aberturaMin?: number;
      fechamentoMin?: number;
      diasFechados?: string[];
    };
    const descricao = typeof cfgHorarios.descricao === 'string' ? cfgHorarios.descricao.trim() : '';

    let textoHorario = descricao;
    if (!textoHorario && typeof cfgHorarios.aberturaMin === 'number' && typeof cfgHorarios.fechamentoMin === 'number') {
      const fmtHora = (mins: number) =>
        `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
      textoHorario = `Atendemos das ${fmtHora(cfgHorarios.aberturaMin)} às ${fmtHora(cfgHorarios.fechamentoMin)}`;
      if (Array.isArray(cfgHorarios.diasFechados) && cfgHorarios.diasFechados.length > 0) {
        textoHorario += ` (fechado em: ${cfgHorarios.diasFechados.join(', ')})`;
      }
      textoHorario += '.';
    }

    if (textoHorario) {
      return {
        texto: `Na **${nomeLoja}**, o horário de atendimento configurado é: ${textoHorario}`
      };
    }

    const aceitaPedidos = loja.aceita_pedidos_online !== false;
    const whatsappLoja = (loja.whatsapp || loja.telefone || '').trim();
    const partes: string[] = [
      `No catálogo online da **${nomeLoja}**, você pode enviar pedidos e consultar horários de agendamento a qualquer momento (${aceitaPedidos ? 'pedidos online ativos' : 'modo consulta'}).`
    ];
    if (loja.sobre_loja && loja.sobre_loja.trim()) {
      partes.push(loja.sobre_loja.trim().slice(0, 180));
    }
    if (whatsappLoja) {
      partes.push(`Para confirmar o horário de atendimento presencial de hoje, fale pelo WhatsApp **${whatsappLoja}**.`);
    }

    return {
      texto: partes.join(' ')
    };
  },

  /**
   * Responde diretamente sobre formas de pagamento aceitas sem acionar o Gemini.
   */
  processarDuvidaPagamento(contexto: ContextoLojaCatalogo): RespostaRubiCatalogo {
    const loja = contexto.loja;
    const nomeLoja = loja.nome_fantasia || 'nossa loja';
    const mpAtivo = Boolean(loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo);
    const formas: string[] = [];
    if (mpAtivo) formas.push('Pix com confirmação imediata');
    formas.push('Cartão de crédito e débito');
    formas.push('Dinheiro');
    formas.push('Chave Pix da loja');

    const temItensCarrinho = (contexto.resumoCarrinho?.itens?.length || 0) > 0;
    return {
      texto: `Na **${nomeLoja}** aceitamos ${formas.slice(0, -1).join(', ')} e ${formas[formas.length - 1]}. Você escolhe a forma de pagamento ao finalizar seu pedido!`,
      acaoCta: temItensCarrinho
        ? { tipo: 'ver_carrinho', label: 'Ir para o carrinho' }
        : undefined
    };
  }
};
