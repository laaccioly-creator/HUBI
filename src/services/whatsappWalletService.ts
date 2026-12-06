import { supabase } from '../lib/supabase';
import {
  EventoGatilhoWhatsapp,
  Loja,
  LojaWhatsappTransacao,
  StatusPagamentoWhatsappWallet,
  TipoTransacaoWhatsappWallet,
} from '../types';
import { configuracoesPlataformaService } from './configuracoesPlataformaService';

export type ModoEnvioWhatsappHibrido =
  | 'auto_meta_propria'
  | 'auto_janela_24h'
  | 'auto_tarifado'
  | 'manual_link';

/**
 * Helper canônico: retorna true somente quando a loja possui ambas as credenciais
 * próprias da API Oficial da Meta preenchidas (`meta_phone_number_id` e `meta_access_token`).
 */
export function possuiCredenciaisMetaProprias(
  loja: Partial<Loja> | null | undefined
): boolean {
  return Boolean(
    loja?.meta_phone_number_id?.trim() && loja?.meta_access_token?.trim()
  );
}

export interface DisparoHibridoParams {
  lojaId: string;
  loja?: Partial<Loja> | null;
  telefoneDestino: string;
  mensagem: string;
  eventoGatilho: EventoGatilhoWhatsapp;
  pedidoId?: string | null;
  clienteId?: string | null;
  usuarioId?: string | null;
  templateNome?: string | null;
  templateIdioma?: string | null;
  templateParametros?: string[];
}

export interface ResultadoDisparoHibrido {
  sucesso: boolean;
  modoEnvio: ModoEnvioWhatsappHibrido;
  custoAplicado: number;
  saldoAtual: number;
  transacaoId?: string | null;
  metaMessageId?: string | null;
  manualUrl?: string | null;
  motivoFallback?: string | null;
}

export interface RespostaRecargaPixWhatsapp {
  sucesso: boolean;
  transacaoId: string;
  mpPaymentId?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  checkoutUrl?: string;
  sandboxInitPoint?: string;
  modo?: string;
  preferenceId?: string;
  valor: number;
  erro?: string;
}

interface LinhaLojaWhatsappTransacaoDb {
  id: string;
  loja_id: string;
  usuario_id: string | null;
  pedido_id: string | null;
  cliente_id: string | null;
  tipo: string;
  evento_gatilho: string | null;
  valor: number | string;
  saldo_anterior: number | string;
  saldo_posterior: number | string;
  mp_payment_id: string | null;
  status_pagamento: string;
  descricao: string | null;
  criado_em: string;
}

function normalizarTelefoneBr(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/**
 * Consulta leve com isolamento multi-tenant para verificar se o cliente possui janela gratuita de 24h ativa.
 */
async function verificarJanela24hClienteAtiva(params: {
  lojaId: string;
  clienteId?: string | null;
  pedidoId?: string | null;
  telefoneNormalizado: string;
}): Promise<boolean> {
  const limiteJanelaMs = 24 * 60 * 60 * 1000;
  let clienteIdConsultar = params.clienteId;

  if (!clienteIdConsultar && params.telefoneNormalizado) {
    const digitosTelefone = params.telefoneNormalizado.replace(/^55/, '');
    if (digitosTelefone) {
      const { data: cliBusca } = await supabase
        .from('clientes')
        .select('id, whatsapp_ultima_interacao_cliente_em')
        .eq('loja_id', params.lojaId)
        .or(`whatsapp.ilike.%${digitosTelefone}%,telefone.ilike.%${digitosTelefone}%`)
        .limit(1)
        .maybeSingle();

      if (cliBusca?.whatsapp_ultima_interacao_cliente_em) {
        return (
          Date.now() - new Date(String(cliBusca.whatsapp_ultima_interacao_cliente_em)).getTime() <
          limiteJanelaMs
        );
      }
    }
  }

  if (!clienteIdConsultar && params.pedidoId) {
    const { data: pedDb } = await supabase
      .from('pedidos')
      .select('cliente_id')
      .eq('id', params.pedidoId)
      .eq('loja_id', params.lojaId)
      .maybeSingle();
    if (pedDb?.cliente_id) clienteIdConsultar = pedDb.cliente_id;
  }

  if (clienteIdConsultar) {
    const { data: cli } = await supabase
      .from('clientes')
      .select('whatsapp_ultima_interacao_cliente_em')
      .eq('id', clienteIdConsultar)
      .eq('loja_id', params.lojaId)
      .maybeSingle();

    if (cli?.whatsapp_ultima_interacao_cliente_em) {
      return (
        Date.now() - new Date(String(cli.whatsapp_ultima_interacao_cliente_em)).getTime() <
        limiteJanelaMs
      );
    }
  }

  return false;
}

/**
 * Valida se um gatilho de disparo de WhatsApp está autorizado para a loja.
 * Verifica primeiro o disjuntor mestre (`loja.whatsapp_auto_ativo`) e,
 * em seguida, a respectiva flag granular booleana de cada evento.
 */
export function verificarPermissaoGatilhoWhatsapp(
  loja: Partial<Loja> | null | undefined,
  eventoGatilho: string
): boolean {
  if (!loja || !loja.whatsapp_auto_ativo) {
    return false;
  }

  switch (eventoGatilho) {
    case 'pedido_confirmado':
      return loja.wpp_auto_pedido_confirmado ?? true;
    case 'liberacao_pagamento_pesagem':
      return loja.wpp_auto_pesagem_concluida ?? true;
    case 'status_andamento_pedido':
    case 'status_pedido':
      return loja.wpp_auto_status_separacao ?? false;
    case 'pedido_pronto_retirada':
      return loja.wpp_auto_pronto_retirada ?? true;
    case 'despacho_e_rastreio':
    case 'rastreio_despacho':
      return loja.wpp_auto_despacho_rastreio ?? true;
    case 'pedido_entregue_concluido':
      return loja.wpp_auto_pedido_entregue ?? false;
    case 'comprovante_recibo_venda':
    case 'recibo_venda':
      return loja.wpp_auto_recibo_venda ?? false;
    case 'comprovante_fiado_caderneta':
    case 'comprovante_caderneta':
    case 'cobranca_fiado':
    case 'cobranca_caderneta':
      return loja.wpp_auto_comprovante_fiado ?? true;
    case 'lembrete_vencimento_caderneta':
      return loja.wpp_auto_vencimento_caderneta ?? true;
    case 'lembrete_vencimento_fiado':
      return loja.wpp_auto_vencimento_fiado ?? true;
    case 'agendamento_criado':
      return loja.wpp_auto_agendamento_criado ?? true;
    case 'lembrete_agendamento':
      return loja.wpp_auto_lembrete_agendamento ?? true;
    case 'remanejamento_agenda':
      return loja.wpp_auto_remanejamento_agenda ?? true;
    case 'agenda_combo_confirmada':
      return loja.wpp_auto_agenda_combo_confirmada ?? true;
    default:
      return true;
  }
}

/**
 * Informa ao operador se o evento selecionado está apto para disparo automático em segundo plano
 * (Meta Cloud API própria ou saldo pré-pago) ou se cairá em envio manual via WhatsApp Web.
 */
export function obterModoEnvioPrevistoWhatsapp(
  loja: Partial<Loja> | null | undefined,
  eventoGatilho: EventoGatilhoWhatsapp | string
): { automatico: boolean; rotulo: string; detalhe: string } {
  const mestreAtivo = Boolean(loja?.whatsapp_auto_ativo);
  const gatilhoAtivo = verificarPermissaoGatilhoWhatsapp(loja, eventoGatilho);
  const metaPropria = possuiCredenciaisMetaProprias(loja);
  const temSaldo = Number(loja?.whatsapp_saldo || 0) > 0;

  if (!mestreAtivo) {
    return {
      automatico: false,
      rotulo: 'Manual via WhatsApp Web',
      detalhe: 'O Envio Automático Geral está desativado nas configurações.'
    };
  }
  if (!gatilhoAtivo) {
    return {
      automatico: false,
      rotulo: 'Manual via WhatsApp Web',
      detalhe: 'O gatilho "Agenda de Combo Fechada / Confirmada" está desligado.'
    };
  }
  if (!metaPropria && !temSaldo) {
    return {
      automatico: false,
      rotulo: 'Manual via WhatsApp Web',
      detalhe: 'Sem Meta API própria ou saldo na Carteira WhatsApp.'
    };
  }
  return {
    automatico: true,
    rotulo: metaPropria ? 'Automático (Meta Cloud API própria)' : 'Automático (Meta API • Carteira WhatsApp)',
    detalhe: metaPropria
      ? 'Será enviado em segundo plano pela sua conta oficial da Meta.'
      : 'Será enviado automaticamente em segundo plano ao confirmar.'
  };
}

export interface RegistroLembreteVencimentoHoje {
  clienteId: string;
  tipoCredito: 'caderneta' | 'fiado';
  dataVencimento: string;
  valorCobrado: number;
  modoEnvio: string;
  enviadoEm: string;
}

export function montarMensagemLembreteCaderneta(params: {
  nomeCliente?: string | null;
  dataHojeBR: string;
  nomeLoja?: string | null;
  valor: number;
}): string {
  const primeiroNome = String(params.nomeCliente || 'Cliente').trim().split(' ')[0] || 'Cliente';
  const lojaNome = String(params.nomeLoja || 'Nossa Loja').trim();
  const valorFormatado = Number(params.valor || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
  return `Olá, ${primeiroNome}! Tudo bem? Passando para lembrar que hoje (${params.dataHojeBR}) é o dia do acerto da sua Caderneta na *${lojaNome}*. Saldo atual: *${valorFormatado}*. Qualquer dúvida ou para solicitar a chave Pix, estamos à disposição!`;
}

export function montarMensagemLembreteFiado(params: {
  nomeCliente?: string | null;
  dataHojeBR: string;
  numerosPedidos?: number[];
  nomeLoja?: string | null;
  valor: number;
}): string {
  const primeiroNome = String(params.nomeCliente || 'Cliente').trim().split(' ')[0] || 'Cliente';
  const lojaNome = String(params.nomeLoja || 'Nossa Loja').trim();
  const valorFormatado = Number(params.valor || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
  const nums = (params.numerosPedidos || []).filter((n) => Number.isFinite(n) && n > 0);
  const rotuloPedidos =
    nums.length > 1
      ? `Pedidos ${nums.map((n) => `#${n}`).join(', ')}`
      : nums.length === 1
      ? `Pedido #${nums[0]}`
      : 'Compra a prazo';
  return `Olá, ${primeiroNome}! Tudo bem? Lembramos que hoje (${params.dataHojeBR}) vence sua compra a prazo (${rotuloPedidos}) na *${lojaNome}* no valor de *${valorFormatado}*. Caso precise da chave Pix ou comprovante, responda por aqui!`;
}

function mapearTransacaoDb(row: LinhaLojaWhatsappTransacaoDb): LojaWhatsappTransacao {
  const tiposValidos: TipoTransacaoWhatsappWallet[] = [
    'bonus_inicial',
    'recarga_pix',
    'consumo_disparo',
    'expiracao_bonus',
    'estorno',
  ];
  const statusValidos: StatusPagamentoWhatsappWallet[] = ['pendente', 'concluido', 'cancelado'];

  const tipoNormalizado: TipoTransacaoWhatsappWallet = tiposValidos.includes(
    row.tipo as TipoTransacaoWhatsappWallet
  )
    ? (row.tipo as TipoTransacaoWhatsappWallet)
    : 'consumo_disparo';

  const statusNormalizado: StatusPagamentoWhatsappWallet = statusValidos.includes(
    row.status_pagamento as StatusPagamentoWhatsappWallet
  )
    ? (row.status_pagamento as StatusPagamentoWhatsappWallet)
    : 'concluido';

  return {
    id: row.id,
    loja_id: row.loja_id,
    usuario_id: row.usuario_id,
    pedido_id: row.pedido_id,
    cliente_id: row.cliente_id,
    tipo: tipoNormalizado,
    evento_gatilho: (row.evento_gatilho as EventoGatilhoWhatsapp | null) ?? null,
    valor: Number(row.valor ?? 0),
    saldo_anterior: Number(row.saldo_anterior ?? 0),
    saldo_posterior: Number(row.saldo_posterior ?? 0),
    mp_payment_id: row.mp_payment_id,
    status_pagamento: statusNormalizado,
    descricao: row.descricao ?? '',
    criado_em: row.criado_em,
  };
}

export const whatsappWalletService = {
  /**
   * Formata o link manual do WhatsApp Web / App (Rota 3 — Fallback Manual Gratuito).
   */
  construirLinkManualWhatsApp(telefone: string, mensagem: string): string {
    const fone = normalizarTelefoneBr(telefone);
    const textoCodificado = encodeURIComponent(mensagem);
    if (!fone) {
      return `https://api.whatsapp.com/send?text=${textoCodificado}`;
    }
    return `https://api.whatsapp.com/send?phone=${fone}&text=${textoCodificado}`;
  },

  /**
   * Valida permissão de disparo com base no disjuntor mestre e na flag granular do gatilho.
   */
  verificarPermissaoGatilho(loja: Partial<Loja> | null | undefined, eventoGatilho: string): boolean {
    return verificarPermissaoGatilhoWhatsapp(loja, eventoGatilho);
  },

  /**
   * Aciona a Edge Function `whatsapp-outbound-dispatch` com fallback resiliente local
   * seguindo rigorosamente a árvore de decisão de 4 etapas:
   * 1. Expiração do Bônus de 7 Dias
   * 2. Rota 1 — Janela de 24h Aberta (Custo Zero)
   * 3. Rota 2 — Fora da Janela de 24h com Automação Ativa e Saldo Disponível (Disparo Tarifado)
   * 4. Rota 3 — Fallback Manual Gratuito
   */
  async dispararNotificacaoHibrida(params: DisparoHibridoParams): Promise<ResultadoDisparoHibrido> {
    const fone = normalizarTelefoneBr(params.telefoneDestino);
    const manualUrlPadrao = this.construirLinkManualWhatsApp(fone, params.mensagem);

    if (!params.lojaId || !fone) {
      return {
        sucesso: true,
        modoEnvio: 'manual_link',
        custoAplicado: 0,
        saldoAtual: 0,
        manualUrl: manualUrlPadrao,
        motivoFallback: 'Telefone do cliente não informado para envio automático.',
      };
    }

    // Passo 1 (Chave Mestra + Gatilho Granular — obrigatório em TODOS os cenários, inclusive com Meta própria)
    if (params.loja) {
      if (!params.loja.whatsapp_auto_ativo) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual: Number(params.loja.whatsapp_saldo ?? 0),
          manualUrl: manualUrlPadrao,
          motivoFallback: 'Envio automático via WhatsApp desativado nas configurações da loja.',
        };
      }

      const gatilhoAutorizado = verificarPermissaoGatilhoWhatsapp(params.loja, params.eventoGatilho);
      if (!gatilhoAutorizado) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual: Number(params.loja.whatsapp_saldo ?? 0),
          manualUrl: manualUrlPadrao,
          motivoFallback: `Disparo automático para o gatilho '${params.eventoGatilho}' desativado pelo lojista.`,
        };
      }

      // Passo 2 (Meta Própria): sem validação de bônus de 7 dias nem exigência de saldo na carteira
      if (!possuiCredenciaisMetaProprias(params.loja)) {
        // Passo 3 (Canal Compartilhado Rubi): pré-checagem leve em memória quando saldo zerado fora da janela de 24h
        const temSaldoEmMemoria = params.loja.whatsapp_saldo !== undefined && params.loja.whatsapp_saldo !== null;
        const saldoEmMemoria = Number(params.loja.whatsapp_saldo ?? 0);

        if (temSaldoEmMemoria && saldoEmMemoria <= 0) {
          try {
            const janela24hAtiva = await verificarJanela24hClienteAtiva({
              lojaId: params.lojaId,
              clienteId: params.clienteId,
              pedidoId: params.pedidoId,
              telefoneNormalizado: fone,
            });

            if (!janela24hAtiva) {
              return {
                sucesso: true,
                modoEnvio: 'manual_link',
                custoAplicado: 0,
                saldoAtual: saldoEmMemoria,
                manualUrl: manualUrlPadrao,
                motivoFallback: 'Saldo insuficiente na carteira pré-paga de WhatsApp.',
              };
            }
          } catch {
            // Em caso de falha na pré-checagem leve, segue para avaliação segura
          }
        }
      }
    }

    try {
      const { data, error } = await supabase.functions.invoke<ResultadoDisparoHibrido & {
        urlManual?: string | null;
        custoDebitado?: number;
        saldoRestante?: number;
        messageIdMeta?: string | null;
        motivo?: string | null;
        detalheErro?: string | null;
      }>(
        'whatsapp-outbound-dispatch',
        {
          body: {
            loja_id: params.lojaId,
            telefone_destino: fone,
            mensagem: params.mensagem,
            evento_gatilho: params.eventoGatilho,
            pedido_id: params.pedidoId || null,
            cliente_id: params.clienteId || null,
            usuario_id: params.usuarioId || null,
            template_nome: params.templateNome || null,
            template_idioma: params.templateIdioma || 'pt_BR',
            template_parametros: params.templateParametros || [],
          },
        }
      );

      if (!error && data && data.modoEnvio) {
        const motivoResolvido =
          data.motivo === 'erro_meta_api' && data.detalheErro
            ? `erro_meta_api: ${data.detalheErro}`
            : data.motivoFallback ?? data.motivo ?? null;
        return {
          ...data,
          custoAplicado: data.custoAplicado ?? data.custoDebitado ?? 0,
          saldoAtual: data.saldoAtual ?? data.saldoRestante ?? 0,
          metaMessageId: data.metaMessageId ?? data.messageIdMeta ?? null,
          manualUrl: data.manualUrl || data.urlManual || manualUrlPadrao,
          motivoFallback: motivoResolvido,
        };
      }
    } catch {
      // Continua para avaliação local segura caso a Edge Function esteja indisponível
    }

    // Fallback de avaliação local (mesma árvore de decisão)
    try {
      const [resLojaInicial, configPlataforma] = await Promise.all([
        supabase
          .from('lojas')
          .select(
            'id, whatsapp_auto_ativo, whatsapp_saldo, whatsapp_bonus_expira_em, meta_phone_number_id, meta_access_token, wpp_auto_pedido_confirmado, wpp_auto_pesagem_concluida, wpp_auto_status_separacao, wpp_auto_pronto_retirada, wpp_auto_despacho_rastreio, wpp_auto_pedido_entregue, wpp_auto_recibo_venda, wpp_auto_comprovante_fiado, wpp_auto_vencimento_caderneta, wpp_auto_vencimento_fiado, wpp_auto_agendamento_criado, wpp_auto_lembrete_agendamento'
          )
          .eq('id', params.lojaId)
          .maybeSingle(),
        configuracoesPlataformaService.obterParametros(),
      ]);

      let lojaRow = resLojaInicial.data;
      if (
        resLojaInicial.error &&
        (resLojaInicial.error.code === '42703' ||
          resLojaInicial.error.code === 'PGRST204' ||
          String(resLojaInicial.error.message || '').includes('wpp_auto_'))
      ) {
        const resLojaLegada = await supabase
          .from('lojas')
          .select(
            'id, whatsapp_auto_ativo, whatsapp_saldo, whatsapp_bonus_expira_em, meta_phone_number_id, meta_access_token, wpp_auto_pedido_confirmado, wpp_auto_pesagem_concluida, wpp_auto_status_separacao, wpp_auto_pronto_retirada, wpp_auto_despacho_rastreio, wpp_auto_pedido_entregue, wpp_auto_recibo_venda, wpp_auto_comprovante_fiado'
          )
          .eq('id', params.lojaId)
          .maybeSingle();
        lojaRow = resLojaLegada.data as typeof lojaRow;
      }
      if (!lojaRow) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual: 0,
          manualUrl: manualUrlPadrao,
          motivoFallback: 'Loja não localizada.',
        };
      }

      let saldoAtual = Number(lojaRow.whatsapp_saldo ?? 0);
      const autoAtivo = Boolean(lojaRow.whatsapp_auto_ativo);

      // PASSO 1: Chave Mestra + Gatilho Granular
      if (!autoAtivo) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual,
          manualUrl: manualUrlPadrao,
          motivoFallback: 'Envio automático via WhatsApp desativado nas configurações da loja.',
        };
      }

      const flagAutorizada = verificarPermissaoGatilhoWhatsapp(lojaRow as unknown as Loja, params.eventoGatilho);
      if (!flagAutorizada) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual,
          manualUrl: manualUrlPadrao,
          motivoFallback: `Disparo automático para o gatilho '${params.eventoGatilho}' desativado pelo lojista.`,
        };
      }

      // PASSO 2: Meta Própria (sem expiração de bônus de 7 dias e sem exigir saldo)
      if (possuiCredenciaisMetaProprias(lojaRow as unknown as Partial<Loja>)) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual,
          manualUrl: manualUrlPadrao,
          motivoFallback: 'API própria da Meta configurada; link manual gerado como contingência de rede.',
        };
      }

      const bonusExpiraEm = lojaRow.whatsapp_bonus_expira_em
        ? new Date(String(lojaRow.whatsapp_bonus_expira_em))
        : null;
      const tarifaDisparo = Number(configPlataforma.custo_disparo_whatsapp ?? 0.15);

      // Expiração do Bônus de 7 Dias (apenas para canal compartilhado Rubi)
      if (saldoAtual > 0 && bonusExpiraEm && new Date() > bonusExpiraEm) {
        const { data: recargasPagas } = await supabase
          .from('loja_whatsapp_transacoes')
          .select('id')
          .eq('loja_id', params.lojaId)
          .eq('tipo', 'recarga_pix')
          .eq('status_pagamento', 'concluido')
          .limit(1);

        if (!recargasPagas || recargasPagas.length === 0) {
          await supabase.rpc('debitar_saldo_whatsapp_atomico', {
            p_loja_id: params.lojaId,
            p_valor_debito: saldoAtual,
            p_tipo: 'expiracao_bonus',
            p_evento_gatilho: 'expiracao_trial_7_dias',
            p_descricao: 'Expiração automática do bônus inicial de degustação (7 dias)',
            p_usuario_id: params.usuarioId || null,
            p_pedido_id: null,
            p_cliente_id: null,
          });
          saldoAtual = 0;
        }
      }

      // PASSO 3: Validação da Janela Gratuita de 24 Horas
      const dentroDaJanela24h = await verificarJanela24hClienteAtiva({
        lojaId: params.lojaId,
        clienteId: params.clienteId,
        pedidoId: params.pedidoId,
        telefoneNormalizado: fone,
      });

      if (!dentroDaJanela24h && saldoAtual < tarifaDisparo) {
        return {
          sucesso: true,
          modoEnvio: 'manual_link',
          custoAplicado: 0,
          saldoAtual,
          manualUrl: manualUrlPadrao,
          motivoFallback: 'Saldo insuficiente na carteira pré-paga de WhatsApp.',
        };
      }

      // Se a Edge Function da Meta Cloud API não respondeu, retornamos manual_link como contingência
      return {
        sucesso: true,
        modoEnvio: 'manual_link',
        custoAplicado: 0,
        saldoAtual,
        manualUrl: manualUrlPadrao,
        motivoFallback: dentroDaJanela24h
          ? 'Janela de 24h aberta (custo R$ 0,00); envio manual gerado como contingência da rede.'
          : 'Credenciais da Meta Cloud API pendentes no servidor; link manual gerado gratuitamente.',
      };
    } catch {
      return {
        sucesso: true,
        modoEnvio: 'manual_link',
        custoAplicado: 0,
        saldoAtual: 0,
        manualUrl: manualUrlPadrao,
        motivoFallback: 'Modo manual acionado como contingência.',
      };
    }
  },

  /**
   * Ativa ou desativa os envios automáticos de WhatsApp da loja (`lojas.whatsapp_auto_ativo`).
   */
  async alternarAutomacaoWhatsapp(lojaId: string, ativo: boolean): Promise<boolean> {
    const { error } = await supabase
      .from('lojas')
      .update({ whatsapp_auto_ativo: ativo })
      .eq('id', lojaId);

    if (error) {
      throw new Error('Não foi possível atualizar a configuração de envios automáticos do WhatsApp.');
    }
    return true;
  },

  /**
   * Obtém o resumo atualizado da carteira WhatsApp da loja e parâmetros de tarifa da plataforma.
   */
  async obterResumoCarteiraLoja(lojaId: string): Promise<{
    saldo: number;
    autoAtivo: boolean;
    bonusExpiraEm: string | null;
    alertaSaldoBaixo: number;
    custoDisparo: number;
    valorMinimoRecarga: number;
    temRecargaPaga: boolean;
  }> {
    const [resLoja, configPlataforma, resRecargaPaga] = await Promise.all([
      supabase
        .from('lojas')
        .select('whatsapp_auto_ativo, whatsapp_saldo, whatsapp_bonus_expira_em, whatsapp_alerta_saldo_baixo, meta_phone_number_id, meta_access_token')
        .eq('id', lojaId)
        .maybeSingle(),
      configuracoesPlataformaService.obterParametros(),
      supabase
        .from('loja_whatsapp_transacoes')
        .select('id')
        .eq('loja_id', lojaId)
        .eq('tipo', 'recarga_pix')
        .eq('status_pagamento', 'concluido')
        .limit(1),
    ]);

    const lojaData = resLoja.data;
    const temRecargaPaga = Boolean(resRecargaPaga.data && resRecargaPaga.data.length > 0);

    return {
      saldo: Number(lojaData?.whatsapp_saldo ?? 2.0),
      autoAtivo: Boolean(lojaData?.whatsapp_auto_ativo ?? false),
      bonusExpiraEm: lojaData?.whatsapp_bonus_expira_em
        ? String(lojaData.whatsapp_bonus_expira_em)
        : null,
      alertaSaldoBaixo: Number(lojaData?.whatsapp_alerta_saldo_baixo ?? 5.0),
      custoDisparo: Number(configPlataforma.custo_disparo_whatsapp ?? 0.15),
      valorMinimoRecarga: Number(configPlataforma.valor_minimo_recarga_whatsapp ?? 10.0),
      temRecargaPaga,
    };
  },

  /**
   * Lista o histórico paginado de transações (`loja_whatsapp_transacoes`) estritamente isolado por `loja_id`.
   */
  async listarExtratoCarteira(
    lojaId: string,
    pagina = 1,
    porPagina = 8
  ): Promise<{ transacoes: LojaWhatsappTransacao[]; total: number }> {
    const inicio = Math.max(0, (pagina - 1) * porPagina);
    const fim = inicio + porPagina - 1;

    const { data, error, count } = await supabase
      .from('loja_whatsapp_transacoes')
      .select(
        'id, loja_id, usuario_id, pedido_id, cliente_id, tipo, evento_gatilho, valor, saldo_anterior, saldo_posterior, mp_payment_id, status_pagamento, descricao, criado_em',
        { count: 'exact' }
      )
      .eq('loja_id', lojaId)
      .order('criado_em', { ascending: false })
      .range(inicio, fim);

    if (error || !data) {
      return { transacoes: [], total: 0 };
    }

    const linhasTipadas = data as unknown as LinhaLojaWhatsappTransacaoDb[];
    return {
      transacoes: linhasTipadas.map(mapearTransacaoDb),
      total: count ?? linhasTipadas.length,
    };
  },

  /**
   * Inicia a sessão de recarga via Mercado Pago Checkout Pro invocando a Edge Function oficial
   */
  async criarRecargaMercadoPago(
    loja: Loja,
    valorRecarga: number,
    usuarioId?: string | null
  ): Promise<RespostaRecargaPixWhatsapp> {
    const configPlataforma = await configuracoesPlataformaService.obterParametros();
    const valorMinimo = Number(configPlataforma.valor_minimo_recarga_whatsapp ?? 10.0);

    if (!Number.isFinite(valorRecarga) || valorRecarga < valorMinimo) {
      throw new Error(
        `O valor mínimo para recarga é de R$ ${valorMinimo.toFixed(2).replace('.', ',')}.`
      );
    }

    const baseAppUrl = (import.meta.env?.VITE_APP_URL || 'https://rubi.ia.br').replace(/\/+$/, '');
    const backUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/dashboard`
        : `${baseAppUrl}/dashboard`;

    const payloadInvoke = {
      loja_id: loja.id,
      valor_recarga: Number(valorRecarga.toFixed(2)),
      usuario_id: usuarioId || null,
      back_url: backUrl,
    };

    const { data, error } = await supabase.functions.invoke<{
      sucesso?: boolean;
      transacao_id?: string;
      preference_id?: string;
      init_point?: string;
      checkout_url?: string;
      sandbox_init_point?: string;
      modo?: string;
      is_sandbox?: boolean;
      token_prefix?: string;
      diagnostico_mp?: Record<string, unknown>;
      valor?: number;
      error?: string;
    }>('hubi-criar-recarga-whatsapp-mp', {
      body: payloadInvoke,
    });

    if (error) {
      let detalheErro: any = null;
      try {
        if ((error as any)?.context && typeof (error as any).context.json === 'function') {
          detalheErro = await (error as any).context.json();
        }
      } catch {}

      console.group('[HUBI MP RECARGA WHATSAPP DEBUG - ERRO]');
      console.error('Erro na recarga Mercado Pago:', {
        payload_enviado: payloadInvoke,
        erro: detalheErro || error,
      });
      console.groupEnd();

      throw new Error(detalheErro?.error || error.message || 'Falha ao gerar link do Mercado Pago.');
    }

    if (!data || !data.sucesso) {
      throw new Error(data?.error || 'Falha ao gerar link do Mercado Pago.');
    }

    const checkoutUrl =
      data.modo === 'sandbox' && data.sandbox_init_point
        ? data.sandbox_init_point
        : (data.checkout_url || data.init_point || '');

    const registroDebug = {
      timestamp: new Date().toISOString(),
      fluxo: 'whatsapp_wallet_recarga',
      loja_id: loja.id,
      modo: data.modo,
      is_sandbox: Boolean(data.is_sandbox),
      token_prefix: data.token_prefix || 'N/A',
      preference_id: data.preference_id,
      url_redirecionamento: checkoutUrl,
      init_point: data.init_point,
      sandbox_init_point: data.sandbox_init_point,
      payload_enviado_edge: payloadInvoke,
      diagnostico_mp: data.diagnostico_mp || null,
      resposta_completa: data,
    };

    console.group('[HUBI MP RECARGA WHATSAPP DEBUG]');
    console.log('Dados da preferência:', registroDebug);
    console.groupEnd();

    try {
      sessionStorage.setItem('hubi_last_mp_debug', JSON.stringify(registroDebug));
    } catch {}

    return {
      sucesso: true,
      transacaoId: data.transacao_id || '',
      preferenceId: data.preference_id || '',
      checkoutUrl,
      sandboxInitPoint: data.sandbox_init_point,
      modo: data.modo,
      valor: Number(data.valor ?? valorRecarga),
    };
  },

  /**
   * Cria uma recarga de créditos via Pix invocando a Edge Function `hubi-criar-recarga-whatsapp-mp`
   * (com fallback para registro local + RPC `criar_pix_mercado_pago` caso a Edge Function ainda não esteja publicada).
   */
  async criarRecargaPix(
    loja: Loja,
    valorRecarga: number,
    usuarioId?: string | null
  ): Promise<RespostaRecargaPixWhatsapp> {
    const configPlataforma = await configuracoesPlataformaService.obterParametros();
    const valorMinimo = Number(configPlataforma.valor_minimo_recarga_whatsapp ?? 10.0);

    if (!Number.isFinite(valorRecarga) || valorRecarga < valorMinimo) {
      throw new Error(
        `O valor mínimo para recarga é de R$ ${valorMinimo.toFixed(2).replace('.', ',')}.`
      );
    }

    // 1. Tenta invocar a Edge Function oficial hubi-criar-recarga-whatsapp-mp
    try {
      const { data, error } = await supabase.functions.invoke<{
        sucesso?: boolean;
        transacao_id?: string;
        mp_payment_id?: string;
        qr_code?: string;
        qr_code_base64?: string;
        ticket_url?: string;
        valor?: number;
        error?: string;
      }>('hubi-criar-recarga-whatsapp-mp', {
        body: {
          loja_id: loja.id,
          valor_recarga: Number(valorRecarga.toFixed(2)),
          usuario_id: usuarioId || null,
        },
      });

      if (!error && data && data.sucesso && data.transacao_id && data.qr_code) {
        return {
          sucesso: true,
          transacaoId: data.transacao_id,
          mpPaymentId: data.mp_payment_id || '',
          qrCode: data.qr_code,
          qrCodeBase64: data.qr_code_base64 || '',
          ticketUrl: data.ticket_url,
          valor: Number(data.valor ?? valorRecarga),
        };
      }
    } catch {
      // Fallback para criação da transação pendente + geração de QR Code Pix
    }

    // 2. Fallback: Insere a transação pendente em `loja_whatsapp_transacoes`
    const saldoAnterior = Number(loja.whatsapp_saldo ?? 0);
    const { data: novaTransacao, error: erroInsert } = await supabase
      .from('loja_whatsapp_transacoes')
      .insert({
        loja_id: loja.id,
        usuario_id: usuarioId || null,
        tipo: 'recarga_pix',
        evento_gatilho: 'recarga_carteira_pix',
        valor: Number(valorRecarga.toFixed(2)),
        saldo_anterior: saldoAnterior,
        saldo_posterior: saldoAnterior,
        status_pagamento: 'pendente',
        descricao: `Recarga de Créditos WhatsApp via Pix (R$ ${valorRecarga.toFixed(2).replace('.', ',')})`,
      })
      .select('id')
      .single();

    if (erroInsert || !novaTransacao) {
      throw new Error('Não foi possível registrar a recarga na carteira da loja.');
    }

    const transacaoId = String(novaTransacao.id);

    // Tenta gerar o Pix via RPC criar_pix_mercado_pago se houver token disponível
    const accessToken = loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.access_token?.trim();
    if (accessToken) {
      const { data: mpRpcData, error: mpRpcError } = await supabase.rpc('criar_pix_mercado_pago', {
        p_access_token: accessToken,
        p_valor: Number(valorRecarga.toFixed(2)),
        p_descricao: `Rubi - Recarga Carteira WhatsApp (${loja.nome_fantasia})`,
        p_email: loja.email || `financeiro+${loja.id.slice(0, 8)}@hubi.app`,
        p_nome_pagador: loja.nome_fantasia || 'Lojista Rubi',
      });

      if (!mpRpcError && mpRpcData) {
        const mpObj = mpRpcData as {
          id?: string | number;
          point_of_interaction?: {
            transaction_data?: {
              qr_code?: string;
              qr_code_base64?: string;
              ticket_url?: string;
            };
          };
        };
        const mpPaymentId = String(mpObj.id || '');
        const qrCode = String(mpObj.point_of_interaction?.transaction_data?.qr_code || '');
        const qrCodeBase64 = String(
          mpObj.point_of_interaction?.transaction_data?.qr_code_base64 || ''
        );

        if (qrCode) {
          if (mpPaymentId) {
            await supabase
              .from('loja_whatsapp_transacoes')
              .update({ mp_payment_id: mpPaymentId })
              .eq('id', transacaoId)
              .eq('loja_id', loja.id);
          }

          return {
            sucesso: true,
            transacaoId,
            mpPaymentId,
            qrCode,
            qrCodeBase64,
            valor: Number(valorRecarga.toFixed(2)),
          };
        }
      }
    }

    // Payload Pix EMV de contingência para homologação quando MERCADO_PAGO_ACCESS_TOKEN ainda não está configurado na Edge Function
    const valorFormatado = valorRecarga.toFixed(2);
    const pixCopiaEColaContingencia = `00020126580014BR.GOV.BCB.PIX0136hubi-wallet-${transacaoId.slice(0, 12)}520400005303986540${valorFormatado.length}${valorFormatado}5802BR5913RUBI SISTEMAS6009SAO PAULO62070503***6304ABCD`;

    return {
      sucesso: true,
      transacaoId,
      mpPaymentId: `mp_pending_${transacaoId.slice(0, 8)}`,
      qrCode: pixCopiaEColaContingencia,
      qrCodeBase64: '',
      valor: Number(valorRecarga.toFixed(2)),
    };
  },

  /**
   * Confirma uma recarga via RPC atômica `creditar_recarga_whatsapp_atomico` (idempotente por `mp_payment_id`).
   */
  async confirmarRecargaPixAtomica(
    lojaId: string,
    transacaoId: string,
    valorRecarga: number,
    mpPaymentId?: string
  ): Promise<{ sucesso: boolean; saldoPosterior: number }> {
    const paymentIdFinal = mpPaymentId || `mp_pix_${transacaoId}`;

    const { data, error } = await supabase.rpc('creditar_recarga_whatsapp_atomico', {
      p_loja_id: lojaId,
      p_valor_recarga: Number(valorRecarga.toFixed(2)),
      p_mp_payment_id: paymentIdFinal,
      p_transacao_id: transacaoId,
    });

    if (error) {
      throw new Error('Não foi possível confirmar o crédito da recarga na carteira.');
    }

    const row = (Array.isArray(data) ? data[0] : data) as
      | { sucesso?: boolean; saldo_posterior?: number }
      | undefined;

    return {
      sucesso: Boolean(row?.sucesso ?? true),
      saldoPosterior: Number(row?.saldo_posterior ?? 0),
    };
  },

  /**
   * Dispara a notificação de expedição/despacho ao cliente de forma estritamente assíncrona (Fire-and-Forget).
   * Não bloqueia a thread de execução do despacho nem a interface do operador.
   */
  notificarExpedicao(params: {
    lojaId: string;
    loja?: Partial<Loja> | null;
    pedidoId: string;
    telefoneDestino: string;
    numeroPedido: number | string;
    nomeCliente?: string;
    nomeLoja?: string;
    meioEnvio: string;
    codigoRastreio?: string | null;
    linkRastreio?: string | null;
    usuarioId?: string | null;
    clienteId?: string | null;
  }): void {
    const {
      lojaId,
      loja,
      pedidoId,
      telefoneDestino,
      numeroPedido,
      nomeCliente,
      nomeLoja,
      meioEnvio,
      codigoRastreio,
      linkRastreio,
      usuarioId,
      clienteId,
    } = params;

    if (!lojaId || !telefoneDestino) return;

    const mensagem = `Olá${nomeCliente ? `, *${nomeCliente}*` : ''}! 📦\nSeu pedido *#${numeroPedido}* na loja *${nomeLoja || 'Rubi'}* acabou de ser despachado via *${meioEnvio}*!${codigoRastreio ? `\n🔎 Código de Rastreio/Corrida: *${codigoRastreio}*` : ''}${linkRastreio ? `\n🔗 Acompanhe: ${linkRastreio}` : ''}`;

    this.dispararNotificacaoHibrida({
      lojaId,
      loja,
      telefoneDestino,
      mensagem,
      eventoGatilho: 'despacho_e_rastreio',
      pedidoId,
      clienteId: clienteId || null,
      usuarioId: usuarioId || null,
    }).catch((err) => {
      console.warn('[WhatsAppWalletService] Falha assíncrona ao notificar expedição:', err);
    });
  },

  /**
   * Gatilho de contingência matinal no painel administrativo:
   * A partir das 08:00 (horário de Brasília), executa no máximo 1x por dia por loja (via sessionStorage)
   * garantindo o envio mesmo se o pg_cron estiver desabilitado.
   */
  async verificarEDispararLembretesVencimentoMatinais(lojaId: string): Promise<void> {
    if (!lojaId || typeof window === 'undefined') return;

    try {
      const agora = new Date();
      const fmtData = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hour12: false,
      });
      const parts = fmtData.formatToParts(agora);
      const getP = (t: string) => parts.find((p) => p.type === t)?.value || '';
      const hojeYmd = `${getP('year')}-${getP('month')}-${getP('day')}`;
      const horaBrt = Number(getP('hour'));

      if (!Number.isFinite(horaBrt) || horaBrt < 8) {
        return;
      }

      const chaveSession = `hubi_wpp_lembretes_venc_${lojaId}_${hojeYmd}`;
      if (sessionStorage.getItem(chaveSession) === '1') {
        return;
      }

      sessionStorage.setItem(chaveSession, '1');
      await supabase.functions.invoke('whatsapp-lembretes-vencimento', {
        body: { loja_id: lojaId },
      });
    } catch {
      // Silencioso para não impactar a navegação do painel
    }
  },

  /**
   * Consulta na tabela relacional `crediario_lembretes_enviados` os clientes já notificados na data informada.
   */
  async obterLembretesVencimentoEnviadosHoje(
    lojaId: string,
    dataYmd: string
  ): Promise<Record<string, RegistroLembreteVencimentoHoje>> {
    if (!lojaId || !dataYmd) return {};

    try {
      const { data, error } = await supabase
        .from('crediario_lembretes_enviados')
        .select('cliente_id, tipo_credito, data_vencimento, valor_cobrado, modo_envio, enviado_em')
        .eq('loja_id', lojaId)
        .eq('data_vencimento', dataYmd);

      if (error || !data) return {};

      const mapa: Record<string, RegistroLembreteVencimentoHoje> = {};
      for (const row of data as Array<{
        cliente_id: string;
        tipo_credito: 'caderneta' | 'fiado';
        data_vencimento: string;
        valor_cobrado: number | string;
        modo_envio: string;
        enviado_em: string;
      }>) {
        if (!row?.cliente_id) continue;
        mapa[row.cliente_id] = {
          clienteId: row.cliente_id,
          tipoCredito: row.tipo_credito,
          dataVencimento: row.data_vencimento,
          valorCobrado: Number(row.valor_cobrado || 0),
          modoEnvio: row.modo_envio,
          enviadoEm: row.enviado_em,
        };
      }
      return mapa;
    } catch {
      return {};
    }
  },

  /**
   * Registra envio manual gratuito na tabela relacional `crediario_lembretes_enviados`.
   */
  async registrarLembreteManualEnviado(params: {
    lojaId: string;
    clienteId: string;
    pedidoId?: string | null;
    tipoCredito: 'caderneta' | 'fiado';
    dataVencimentoYmd: string;
    valorCobrado: number;
  }): Promise<boolean> {
    if (!params.lojaId || !params.clienteId || !params.dataVencimentoYmd) return false;

    try {
      const { error } = await supabase.from('crediario_lembretes_enviados').insert({
        loja_id: params.lojaId,
        cliente_id: params.clienteId,
        pedido_id: params.pedidoId || null,
        tipo_credito: params.tipoCredito,
        data_vencimento: params.dataVencimentoYmd,
        valor_cobrado: Number(params.valorCobrado || 0),
        modo_envio: 'manual_link',
      });

      if (error && error.code !== '23505') {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  },
};
