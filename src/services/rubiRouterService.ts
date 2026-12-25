import { typesafeService, RespostaChoice } from './typesafeService';
import { Loja, UsuarioLoja } from '../types';
import {
  DadosLojaRubi,
  encontrarTutorialMaisRelevante,
  responderDuvidaSuporteIA,
  processarPerguntaRubiIA,
  primeiroNomeUsuario,
  normalizarTexto,
} from './tutoriaisHubiService';
import {
  classificarIntencaoFeedbackComJev,
  IntencaoFeedbackJev,
  TipoFeedback,
} from './feedbackSistemaService';
import { caixaService } from './caixaService';
import { supabase } from '../lib/supabase';
import { obterDataOperacao } from '../utils/dataOperacao';

// Orçamento rígido de latência conforme refinamento de engenharia: 800ms
const RUBI_JEV_TIMEOUT_MS = 800;

export interface RespostaRoteadorRubi {
  texto: string;
  origem: 'jev_instantaneo' | 'tutorial_local' | 'gemini_generativo' | 'fallback_local';
  categoriaDetectada?: string;
  confianca?: number;
  tempoMs?: number;
  intencaoFeedback?: TipoFeedback | null;
}

const ehPerguntaTutorialExplicita = (texto: string): boolean => {
  const norm = normalizarTexto(texto);
  const termosTutorial = [
    'como fazer',
    'como faco',
    'como cadastrar',
    'como criar',
    'como configurar',
    'como usar',
    'como consultar',
    'como registrar',
    'como abrir',
    'como fechar',
    'como emitir',
    'como imprimir',
    'como vender',
    'como dar desconto',
    'como importar',
    'onde fica',
    'onde clico',
    'o que significa',
    'o que e ',
    'passo a passo',
    'tutorial',
    'guia',
    'falta',
    'faltas',
    'ferias',
    'folga',
    'expediente',
    'bloqueio',
    'ausencia',
    'indicador',
    'indicadores',
    'cockpit',
    'mini dre',
    'dre',
    'drawer analitico',
    'giro de estoque',
    'inadimplencia',
    'caderneta',
    'por peso',
    '2 eixos',
    'dois eixos',
  ];
  return termosTutorial.some((termo) => norm.includes(termo));
};

const formatarTutorialLocal = (
  titulo: string,
  conteudo: string,
  passos: string[],
  nomeUsuario: string
): string => {
  return `Olá, **${nomeUsuario}**! 😊\n\nAqui está o passo a passo sobre **${titulo}** na Rubi:\n\n${conteudo}\n\n**Passo a passo prático:**\n${passos.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n\nSe precisar de mais detalhes ou tiver outra dúvida, conte comigo! 👍`;
};

const resolverRespostaPorFeedback = async (
  intencao: TipoFeedback,
  textoLimpo: string,
  usuario?: UsuarioLoja | null,
  loja?: Loja | null
): Promise<RespostaRoteadorRubi> => {
  const nomeUsuario = primeiroNomeUsuario(usuario?.nome_completo);
  const tutorialRelacionado = encontrarTutorialMaisRelevante(textoLimpo);

  if (intencao === 'elogio') {
    return {
      texto: `Que alegria ler isso, **${nomeUsuario}**! 💚 Muito obrigado pelo seu carinho e confiança no **Rubi IA**.\n\nSe quiser, toque no botão **Fazer elogio** logo abaixo para registrar oficialmente e compartilhar com toda a nossa equipe!`,
      origem: 'jev_instantaneo',
      categoriaDetectada: 'FEEDBACK_ELOGIO',
      intencaoFeedback: 'elogio',
    };
  }

  if (intencao === 'sugestao') {
    if (tutorialRelacionado) {
      return {
        texto: `Olá, **${nomeUsuario}**! Talvez o que você procura já esteja parcialmente disponível no sistema — confira o passo a passo abaixo:\n\n${formatarTutorialLocal(tutorialRelacionado.titulo, tutorialRelacionado.conteudo, tutorialRelacionado.passos, nomeUsuario)}\n\nSe ainda faltar algum detalhe ou você quiser propor uma melhoria, toque em **Sugerir melhoria** logo abaixo para enviar direto para a equipe HUBI!`,
        origem: 'tutorial_local',
        categoriaDetectada: 'FEEDBACK_SUGESTAO',
        intencaoFeedback: 'sugestao',
      };
    }

    return {
      texto: `Olá, **${nomeUsuario}**! Ainda não temos esse recurso exatamente como você descreveu (ou ele merece uma melhoria para facilitar ainda mais o seu dia a dia).\n\nQue ótima ideia! Toque no botão **Sugerir melhoria** logo abaixo para registrar sua proposta direto com a equipe HUBI.`,
      origem: 'jev_instantaneo',
      categoriaDetectada: 'FEEDBACK_SUGESTAO',
      intencaoFeedback: 'sugestao',
    };
  }

  // intencao === 'erro'
  if (tutorialRelacionado) {
    return {
      texto: `${formatarTutorialLocal(tutorialRelacionado.titulo, tutorialRelacionado.conteudo, tutorialRelacionado.passos, nomeUsuario)}\n\n---\nSe o problema continuar acontecendo mesmo seguindo os passos acima, toque em **Reportar erro** logo abaixo para nossa equipe técnica investigar com prioridade.`,
      origem: 'tutorial_local',
      categoriaDetectada: 'FEEDBACK_ERRO',
      intencaoFeedback: 'erro',
    };
  }

  const respostaSuporte = await responderDuvidaSuporteIA(textoLimpo, usuario, loja);
  return {
    texto: `${respostaSuporte}\n\n---\nSe algo não estiver funcionando como esperado, toque em **Reportar erro** logo abaixo para enviarmos esse relato com prioridade para a equipe técnica.`,
    origem: 'gemini_generativo',
    categoriaDetectada: 'FEEDBACK_ERRO',
    intencaoFeedback: 'erro',
  };
};

export const rubiRouterService = {
  /**
   * Processa a pergunta retornando texto e intenção de feedback detectada (para botões contextuais).
   */
  async processarPerguntaDetalhada(
    pergunta: string,
    usuario?: UsuarioLoja | null,
    loja?: Loja | null,
    dadosLojaPrecarregados?: DadosLojaRubi
  ): Promise<RespostaRoteadorRubi> {
    const inicioMs = Date.now();
    const textoLimpo = (pergunta || '').trim();

    if (!textoLimpo) {
      return {
        texto: 'Olá! Como posso ajudar você e sua loja hoje?',
        origem: 'fallback_local',
        intencaoFeedback: null,
        tempoMs: Date.now() - inicioMs,
      };
    }

    const ehTutorialExplicito = ehPerguntaTutorialExplicita(textoLimpo);

    // 1. ESTÁGIO 1: Triagem de feedback (Jev) em paralelo com o roteamento operacional (Jev)
    let intencaoFeedback: IntencaoFeedbackJev = 'nenhum';
    try {
      const perguntasJev = {
        intencao: typesafeService.criarChoice(
          'Classifique estritamente a intenção desta mensagem de um operador ou lojista na plataforma Rubi IA:',
          {
            CONSULTA_CAIXA: 'Saldo de caixa atual, abertura, fechamento, quebra, sangria, suprimento ou valores em dinheiro do turno',
            GIRO_ESTOQUE: 'Estoque baixo, produtos em falta, itens acabando, reposição ou produtos com estoque zerado',
            VENDAS_PERIODO: 'Faturamento de hoje, total vendido, volume de pedidos, ticket médio ou métricas de vendas',
            CREDITO_FIADO: 'Total em fiado a receber, limite de crédito de clientes, devedores ou cobrança de crediário',
            TUTORIAL_SISTEMA: 'Dúvidas de como fazer, passo a passo, tutoriais de uso, onde clicar, o que significa um indicador, expediente, faltas, férias ou como cadastrar produto/vender',
            CONVERSA_GERAL: 'Saudações, conversas abertas, sugestões de marketing, conselhos estratégicos ou assuntos gerais',
          }
        ),
      };

      const [resultadoFeedback, resultadoRota] = await Promise.all([
        classificarIntencaoFeedbackComJev(textoLimpo).catch((): IntencaoFeedbackJev => 'nenhum'),
        typesafeService
          .avaliar(textoLimpo, perguntasJev, 'jev-latest', RUBI_JEV_TIMEOUT_MS)
          .catch(() => null),
      ]);

      intencaoFeedback = resultadoFeedback;

      // Perguntas explícitas de ajuda/tutorial/agenda/indicadores vão sempre para tutoriaisHubiService
      if (ehTutorialExplicito && intencaoFeedback !== 'elogio') {
        const tutorial = encontrarTutorialMaisRelevante(textoLimpo);
        if (tutorial) {
          const nomeUsuario = primeiroNomeUsuario(usuario?.nome_completo);
          return {
            texto: formatarTutorialLocal(tutorial.titulo, tutorial.conteudo, tutorial.passos, nomeUsuario),
            origem: 'tutorial_local',
            categoriaDetectada: 'TUTORIAL_SISTEMA',
            intencaoFeedback: null,
            tempoMs: Date.now() - inicioMs,
          };
        }
        const respostaTutorial = await responderDuvidaSuporteIA(textoLimpo, usuario, loja);
        return {
          texto: respostaTutorial,
          origem: 'gemini_generativo',
          categoriaDetectada: 'TUTORIAL_SISTEMA',
          intencaoFeedback: null,
          tempoMs: Date.now() - inicioMs,
        };
      }

      // Fluxo contextual de Feedback (erro | sugestao | elogio)
      if (intencaoFeedback === 'erro' || intencaoFeedback === 'sugestao' || intencaoFeedback === 'elogio') {
        const respFeedback = await resolverRespostaPorFeedback(intencaoFeedback, textoLimpo, usuario, loja);
        return {
          ...respFeedback,
          tempoMs: Date.now() - inicioMs,
        };
      }

      // 'nenhum': segue normalmente para o roteamento operacional/tutorial SEM forçar feedback
      if (resultadoRota) {
        const intencaoChoice = resultadoRota.answers.intencao as RespostaChoice;
        const categoria = intencaoChoice.choice;
        const confianca = intencaoChoice.confidence ?? 0;
        const probabilidade = intencaoChoice.probabilities?.[categoria] ?? confianca;

        if (probabilidade >= 0.70 || confianca >= 0.70) {
          // ROTA A: Vendas & Faturamento
          if (categoria === 'VENDAS_PERIODO' && loja?.id) {
            const { data: pedidos } = await supabase
              .from('pedidos')
              .select('id, valor_total, data_venda, criado_em, status')
              .eq('loja_id', loja.id)
              .in('status', ['concluido', 'confirmado', 'entregue']);

            const dataOp = obterDataOperacao();
            const anoOp = dataOp.getFullYear();
            const mesOp = dataOp.getMonth();
            const diaOp = dataOp.getDate();

            const inicioHoje = new Date(anoOp, mesOp, diaOp, 0, 0, 0);
            const fimHoje = new Date(anoOp, mesOp, diaOp, 23, 59, 59, 999);
            const inicioMes = new Date(anoOp, mesOp, 1, 0, 0, 0);

            const pedidosValidos = pedidos || [];
            const pedidosHoje = pedidosValidos.filter((p) => {
              const d = new Date(p.data_venda || p.criado_em || '');
              return d >= inicioHoje && d <= fimHoje;
            });

            const pedidosMes = pedidosValidos.filter((p) => {
              const d = new Date(p.data_venda || p.criado_em || '');
              return d >= inicioMes;
            });

            const fatHoje = pedidosHoje.reduce((acc, p) => acc + Number(p.valor_total || 0), 0);
            const qtdHoje = pedidosHoje.length;
            const ticketMedioHoje = qtdHoje > 0 ? fatHoje / qtdHoje : 0;

            const fatMes = pedidosMes.reduce((acc, p) => acc + Number(p.valor_total || 0), 0);
            const qtdMes = pedidosMes.length;

            const diaStr = String(diaOp).padStart(2, '0');
            const mesStr = String(mesOp + 1).padStart(2, '0');
            const dataLabel = ` (${diaStr}/${mesStr}/${anoOp})`;

            let corpoVendas = '';
            if (qtdHoje > 0) {
              corpoVendas = `• **Faturamento:** R$ ${fatHoje.toFixed(2)}\n• **Vendas Concluídas:** ${qtdHoje} pedido(s)\n• **Ticket Médio:** R$ ${ticketMedioHoje.toFixed(2)}`;
            } else {
              corpoVendas = `• **Vendas Concluídas:** Nenhuma venda registrada até o momento nesta data (R$ 0,00).`;
            }

            if (fatMes > 0 && (qtdHoje === 0 || fatMes !== fatHoje)) {
              corpoVendas += `\n• **Acumulado do Mês:** R$ ${fatMes.toFixed(2)} (${qtdMes} vendas)`;
            }

            return {
              texto: `📊 **Resumo de Vendas${dataLabel}:**\n\n${corpoVendas}\n\n✨ *Dados apurados em tempo real na sua plataforma Rubi.*`,
              origem: 'jev_instantaneo',
              categoriaDetectada: categoria,
              confianca,
              tempoMs: Date.now() - inicioMs,
              intencaoFeedback: null,
            };
          }

          // ROTA B: Estoque & Reposição
          if (categoria === 'GIRO_ESTOQUE' && loja?.id) {
            const { data: produtos } = await supabase
              .from('produtos')
              .select('id, nome, quantidade_estoque, estoque_minimo_alerta, tem_variacoes, variacoes:variacoes_produto(quantidade_estoque)')
              .eq('loja_id', loja.id)
              .eq('ativo', true);

            const getEstoqueReal = (p: {
              tem_variacoes?: boolean;
              quantidade_estoque?: number | null;
              variacoes?: Array<{ quantidade_estoque?: number | null }> | null;
            }) => {
              if (p.tem_variacoes && Array.isArray(p.variacoes) && p.variacoes.length > 0) {
                return p.variacoes.reduce((acc, v) => acc + Number(v.quantidade_estoque || 0), 0);
              }
              return Number(p.quantidade_estoque || 0);
            };

            const produtosLista = produtos || [];
            const produtosAlerta = produtosLista.filter(
              (p) => getEstoqueReal(p) <= Number(p.estoque_minimo_alerta)
            );

            if (produtosAlerta.length > 0) {
              const listaAlerta = produtosAlerta
                .slice(0, 5)
                .map((p) => `• **${p.nome}**: restam ${getEstoqueReal(p)} un`)
                .join('\n');

              return {
                texto: `⚠️ **Atenção ao Estoque:**\n\nVocê possui **${produtosAlerta.length} produto(s)** com estoque no limite ou abaixo do mínimo:\n\n${listaAlerta}\n\nRecomendo repor esses itens com seus fornecedores para não perder vendas!`,
                origem: 'jev_instantaneo',
                categoriaDetectada: categoria,
                confianca,
                tempoMs: Date.now() - inicioMs,
                intencaoFeedback: null,
              };
            }

            return {
              texto: `✅ **Estoque Regularizado!**\n\nTodos os seus ${produtosLista.length} produtos cadastrados estão com quantidades acima do nível mínimo de alerta.`,
              origem: 'jev_instantaneo',
              categoriaDetectada: categoria,
              confianca,
              tempoMs: Date.now() - inicioMs,
              intencaoFeedback: null,
            };
          }

          // ROTA C: Fiado & Crediário
          if (categoria === 'CREDITO_FIADO' && loja?.id) {
            const { data: clientes } = await supabase
              .from('clientes')
              .select('id, nome, saldo_devedor_fiado')
              .eq('loja_id', loja.id)
              .gt('saldo_devedor_fiado', 0);

            const clientesDevedores = clientes || [];
            const totalFiado = clientesDevedores.reduce(
              (acc, c) => acc + Number(c.saldo_devedor_fiado || 0),
              0
            );

            return {
              texto: `💰 **Controle de Fiado:**\n\nAtualmente há um total de **R$ ${totalFiado.toFixed(2)}** em aberto distribuído entre ${clientesDevedores.length} cliente(s).\n\nVocê pode ir na aba **Clientes** para consultar os nomes e enviar lembretes amigáveis de pagamento direto pelo WhatsApp em 1 clique!`,
              origem: 'jev_instantaneo',
              categoriaDetectada: categoria,
              confianca,
              tempoMs: Date.now() - inicioMs,
              intencaoFeedback: null,
            };
          }

          // ROTA D: Consulta de Caixa
          if (categoria === 'CONSULTA_CAIXA' && loja?.id) {
            try {
              const sessaoAtiva = await caixaService.obterSessaoAtiva(loja.id, undefined, usuario?.id);
              if (sessaoAtiva) {
                const fundo = Number(sessaoAtiva.fundo_inicial || 0);
                const saldoEsperado = Number(sessaoAtiva.saldo_esperado_dinheiro || 0);
                const entradas = Number(sessaoAtiva.total_entradas_sistema || 0);
                const saidas = Number(sessaoAtiva.total_saidas_sistema || 0);

                return {
                  texto: `💵 **Status da Sessão de Caixa Atual:**\n\n• **Terminal:** ${sessaoAtiva.terminal_id || 'PDV-01'}\n• **Status:** Aberto\n• **Fundo Inicial:** R$ ${fundo.toFixed(2)}\n• **Saldo Atual em Dinheiro:** R$ ${saldoEsperado.toFixed(2)}\n• **Entradas:** R$ ${entradas.toFixed(2)} | **Saídas:** R$ ${saidas.toFixed(2)}\n\nPara fechamento ou conferência detalhada, acesse o menu **Caixa** no PDV.`,
                  origem: 'jev_instantaneo',
                  categoriaDetectada: categoria,
                  confianca,
                  tempoMs: Date.now() - inicioMs,
                  intencaoFeedback: null,
                };
              }

              return {
                texto: `ℹ️ **Caixa do Turno Fechado:**\n\nNão há nenhuma sessão de caixa aberta neste terminal para o seu operador no momento.\n\nPara iniciar as vendas do dia e registrar entradas em dinheiro, acesse o **PDV** e realize a **Abertura de Caixa**.`,
                origem: 'jev_instantaneo',
                categoriaDetectada: categoria,
                confianca,
                tempoMs: Date.now() - inicioMs,
                intencaoFeedback: null,
              };
            } catch {
              // Em caso de falha na consulta de caixa, segue para o suporte normal
            }
          }

          // ROTA E: Tutoriais e Passo a Passo do Sistema
          if (categoria === 'TUTORIAL_SISTEMA') {
            const tutorial = encontrarTutorialMaisRelevante(textoLimpo);
            if (tutorial) {
              const nomeUsuario = primeiroNomeUsuario(usuario?.nome_completo);
              return {
                texto: formatarTutorialLocal(tutorial.titulo, tutorial.conteudo, tutorial.passos, nomeUsuario),
                origem: 'tutorial_local',
                categoriaDetectada: categoria,
                confianca,
                tempoMs: Date.now() - inicioMs,
                intencaoFeedback: null,
              };
            }
          }

          // ROTA F: Conversa Aberta ou Dúvida que exige síntese
          if (categoria === 'CONVERSA_GERAL') {
            const respostaGeral = await responderDuvidaSuporteIA(textoLimpo, usuario, loja);
            return {
              texto: respostaGeral,
              origem: 'gemini_generativo',
              categoriaDetectada: categoria,
              confianca,
              tempoMs: Date.now() - inicioMs,
              intencaoFeedback: null,
            };
          }
        }
      }
    } catch {
      // Degradação graciosa (Latency budget de 800ms atingido ou erro no Jev)
    }

    // 2. FALLBACK DEFENSIVO LOCAL
    const textoFallback = await processarPerguntaRubiIA(
      textoLimpo,
      usuario,
      loja,
      dadosLojaPrecarregados
    );
    return {
      texto: textoFallback,
      origem: 'fallback_local',
      intencaoFeedback: null,
      tempoMs: Date.now() - inicioMs,
    };
  },

  /**
   * Wrapper compatível que retorna apenas o texto da resposta.
   */
  async processarPergunta(
    pergunta: string,
    usuario?: UsuarioLoja | null,
    loja?: Loja | null,
    dadosLojaPrecarregados?: DadosLojaRubi
  ): Promise<string> {
    const res = await this.processarPerguntaDetalhada(
      pergunta,
      usuario,
      loja,
      dadosLojaPrecarregados
    );
    return res.texto;
  },
};
