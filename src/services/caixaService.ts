import { supabase } from '../lib/supabase';
import { logger } from './loggerService';
import {
  SessaoCaixa,
  MovimentacaoCaixa,
  TipoMovimentacaoCaixa,
  MetodoPagamentoCaixa,
  ResumoSessaoCaixa,
  DeclaradoPorMetodo,
  Pedido
} from '../types';
import {
  obterDataOperacao,
  obterDataOperacaoISO,
  formatarDataLocalYMD,
  formatarDataHoraSemDesvioUTC,
  isModoSimulacaoAtivo
} from '../utils/dataOperacao';
import {
  formatarDataHoraLocal,
  obterInicioDiaISO,
  obterFimDiaISO
} from '../utils/dateTime';
import { obterDataRecebimentoPedidoISO } from '../utils/regimeCaixa';

export const EVENTO_CAIXA_STATUS_ALTERADO = 'hubi:caixa-status-alterado';

export interface UltimoFechamentoCaixaResumo {
  id: string;
  fechado_em: string | null;
  saldo_declarado_dinheiro: number | null;
  saldo_esperado_dinheiro: number | null;
  diferenca_dinheiro: number | null;
}

export type UltimaSessaoFechadaResumo = UltimoFechamentoCaixaResumo;

export class DivergenciaAberturaCaixaError extends Error {
  readonly saldoAnterior: number;
  readonly fundoInformado: number;
  readonly diferenca: number;
  readonly tipo: 'menor' | 'maior';
  readonly ultimoFechamento: UltimoFechamentoCaixaResumo;

  constructor(params: {
    saldoAnterior: number;
    fundoInformado: number;
    diferenca: number;
    tipo: 'menor' | 'maior';
    ultimoFechamento: UltimoFechamentoCaixaResumo;
    message: string;
  }) {
    super(params.message);
    this.name = 'DivergenciaAberturaCaixaError';
    this.saldoAnterior = params.saldoAnterior;
    this.fundoInformado = params.fundoInformado;
    this.diferenca = params.diferenca;
    this.tipo = params.tipo;
    this.ultimoFechamento = params.ultimoFechamento;
  }
}

/**
 * Consulta o último fechamento de caixa (status = 'FECHADO') da loja/terminal.
 */
export async function buscarUltimoFechamentoCaixa(
  lojaId: string,
  terminalId = 'PDV-01'
): Promise<UltimoFechamentoCaixaResumo | null> {
  if (!lojaId) return null;
  const term = (terminalId?.trim() || 'PDV-01').toUpperCase();

  const mapearLinha = (row: {
    id: string;
    fechado_em: string | null;
    saldo_declarado_dinheiro: number | string | null;
    saldo_esperado_dinheiro: number | string | null;
    diferenca_dinheiro?: number | string | null;
  }): UltimoFechamentoCaixaResumo => ({
    id: row.id,
    fechado_em: row.fechado_em ?? null,
    saldo_declarado_dinheiro:
      row.saldo_declarado_dinheiro !== null && row.saldo_declarado_dinheiro !== undefined
        ? Number(row.saldo_declarado_dinheiro)
        : null,
    saldo_esperado_dinheiro:
      row.saldo_esperado_dinheiro !== null && row.saldo_esperado_dinheiro !== undefined
        ? Number(row.saldo_esperado_dinheiro)
        : null,
    diferenca_dinheiro:
      row.diferenca_dinheiro !== null && row.diferenca_dinheiro !== undefined
        ? Number(row.diferenca_dinheiro)
        : null
  });

  try {
    const { data, error } = await supabase
      .from('sessoes_caixa')
      .select('id, fechado_em, saldo_declarado_dinheiro, saldo_esperado_dinheiro, diferenca_dinheiro')
      .eq('loja_id', lojaId)
      .eq('terminal_id', term)
      .eq('status', 'FECHADO')
      .order('fechado_em', { ascending: false, nullsFirst: false })
      .limit(1);

    if (!error && data && data.length > 0) {
      return mapearLinha(data[0] as any);
    }

    if (error) {
      // Fallback caso alguma coluna opcional não esteja no cache do PostgREST
      const { data: fbData, error: fbError } = await supabase
        .from('sessoes_caixa')
        .select('id, fechado_em, saldo_declarado_dinheiro, saldo_esperado_dinheiro')
        .eq('loja_id', lojaId)
        .eq('terminal_id', term)
        .eq('status', 'FECHADO')
        .order('fechado_em', { ascending: false })
        .limit(1);

      if (!fbError && fbData && fbData.length > 0) {
        return mapearLinha(fbData[0] as any);
      }

      console.warn('Falha ao consultar último fechamento de caixa:', error.message);
      return null;
    }

    // Fallback case-insensitive caso o terminal tenha sido gravado em minúsculas/espaços
    const { data: ciData, error: ciError } = await supabase
      .from('sessoes_caixa')
      .select('id, fechado_em, saldo_declarado_dinheiro, saldo_esperado_dinheiro, diferenca_dinheiro')
      .eq('loja_id', lojaId)
      .ilike('terminal_id', term)
      .eq('status', 'FECHADO')
      .order('fechado_em', { ascending: false, nullsFirst: false })
      .limit(1);

    if (!ciError && ciData && ciData.length > 0) {
      return mapearLinha(ciData[0] as any);
    }

    return null;
  } catch (err) {
    logger.error('CaixaService', 'buscar_ultimo_fechamento', err, { loja_id: lojaId });
    return null;
  }
}

export function notificarAlteracaoStatusCaixa(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_CAIXA_STATUS_ALTERADO));
  }
}

export const caixaService = {
  /**
   * Obtém o identificador do terminal físico/navegador ativo
   */
  obterTerminalId(): string {
    const salvo = localStorage.getItem('hubi_terminal_id');
    if (salvo && salvo.trim()) return salvo.trim();
    const padrao = 'PDV-01';
    localStorage.setItem('hubi_terminal_id', padrao);
    return padrao;
  },

  /**
   * Define o identificador do terminal para este dispositivo
   */
  definirTerminalId(terminalId: string): void {
    if (!terminalId || !terminalId.trim()) return;
    localStorage.setItem('hubi_terminal_id', terminalId.trim().toUpperCase());
  },

  /**
   * Mapeia qualquer forma de pagamento textual do sistema para o enum MetodoPagamentoCaixa
   */
  mapearMetodoPagamento(forma?: string | null): MetodoPagamentoCaixa {
    if (!forma) return 'OUTROS';
    const norm = forma.toLowerCase().trim();

    if (norm.includes('dinheiro') || norm === 'cash') return 'DINHEIRO';
    if (norm.includes('pix')) return 'PIX';
    if (norm.includes('crédito') || norm.includes('credito') || norm.includes('credit')) return 'CARTAO_CREDITO';
    if (norm.includes('débito') || norm.includes('debito') || norm.includes('debit')) return 'CARTAO_DEBITO';
    return 'OUTROS';
  },

  /**
   * Consulta a sessão ativa (ABERTO) para o terminal, operador e loja.
   * Identifica turnos abertos pelo mesmo operador no Desktop ou em outro dispositivo.
   */
  async obterSessaoAtiva(lojaId: string, terminalId?: string, usuarioId?: string): Promise<SessaoCaixa | null> {
    if (!lojaId) return null;
    const term = terminalId || this.obterTerminalId();

    try {
      // 1. Se usuarioId for informado, buscar prioritariamente a sessão aberta por este mesmo operador
      if (usuarioId) {
        const { data: dataUser, error: errorUser } = await supabase
          .from('sessoes_caixa')
          .select(`
            *,
            aberto_por:usuarios_loja!sessoes_caixa_aberto_por_usuario_id_fkey(*),
            fechado_por:usuarios_loja!sessoes_caixa_fechado_por_usuario_id_fkey(*)
          `)
          .eq('loja_id', lojaId)
          .eq('aberto_por_usuario_id', usuarioId)
          .eq('status', 'ABERTO')
          .order('aberto_em', { ascending: false })
          .limit(1);

        if (!errorUser && dataUser && dataUser.length > 0) {
          const sessao = dataUser[0] as SessaoCaixa;
          if (sessao.terminal_id && sessao.terminal_id !== term) {
            this.definirTerminalId(sessao.terminal_id);
          }
          return sessao;
        }

        // Fallback simples sem junção explícita
        const { data: fbUser } = await supabase
          .from('sessoes_caixa')
          .select('*')
          .eq('loja_id', lojaId)
          .eq('aberto_por_usuario_id', usuarioId)
          .eq('status', 'ABERTO')
          .order('aberto_em', { ascending: false })
          .limit(1);

        if (fbUser && fbUser.length > 0) {
          const sessao = fbUser[0] as SessaoCaixa;
          if (sessao.terminal_id && sessao.terminal_id !== term) {
            this.definirTerminalId(sessao.terminal_id);
          }
          return sessao;
        }
      }

      // 2. Consulta pelo terminal ativo
      const { data, error } = await supabase
        .from('sessoes_caixa')
        .select(`
          *,
          aberto_por:usuarios_loja!sessoes_caixa_aberto_por_usuario_id_fkey(*),
          fechado_por:usuarios_loja!sessoes_caixa_fechado_por_usuario_id_fkey(*)
        `)
        .eq('loja_id', lojaId)
        .eq('terminal_id', term)
        .eq('status', 'ABERTO')
        .order('aberto_em', { ascending: false })
        .limit(1);

      if (error) {
        // Fallback sem junção explícita de foreign key caso o cache de relacionamentos do PostgREST ainda esteja indexando
        const { data: fallbackData } = await supabase
          .from('sessoes_caixa')
          .select('*')
          .eq('loja_id', lojaId)
          .eq('terminal_id', term)
          .eq('status', 'ABERTO')
          .order('aberto_em', { ascending: false })
          .limit(1);

        return fallbackData && fallbackData.length > 0 ? (fallbackData[0] as SessaoCaixa) : null;
      }

      return data && data.length > 0 ? (data[0] as SessaoCaixa) : null;
    } catch (err) {
      logger.error('CaixaService', 'consultar_sessao_ativa', err, { loja_id: lojaId });
      return null;
    }
  },

  /**
   * Localiza qualquer sessão de caixa aberta na loja (para atribuir vendas do catálogo online / Mercado Pago)
   */
  async obterQualquerSessaoAtiva(lojaId: string): Promise<SessaoCaixa | null> {
    if (!lojaId) return null;
    try {
      const { data, error } = await supabase
        .from('sessoes_caixa')
        .select(`
          *,
          aberto_por:usuarios_loja!sessoes_caixa_aberto_por_usuario_id_fkey(*),
          fechado_por:usuarios_loja!sessoes_caixa_fechado_por_usuario_id_fkey(*)
        `)
        .eq('loja_id', lojaId)
        .eq('status', 'ABERTO')
        .order('aberto_em', { ascending: false })
        .limit(1);

      if (!error && data && data.length > 0) {
        return data[0] as SessaoCaixa;
      }

      // Fallback simples
      const { data: fallback } = await supabase
        .from('sessoes_caixa')
        .select('*')
        .eq('loja_id', lojaId)
        .eq('status', 'ABERTO')
        .order('aberto_em', { ascending: false })
        .limit(1);

      return fallback && fallback.length > 0 ? (fallback[0] as SessaoCaixa) : null;
    } catch (err) {
      logger.error('CaixaService', 'obter_qualquer_sessao_ativa', err, { loja_id: lojaId });
      return null;
    }
  },

  /**
   * Valida defensivamente se existe ao menos uma sessão ABERTO para a loja ativa.
   * Lança erro amigável em pt-BR caso contrário.
   */
  async exigirSessaoAbertaLoja(lojaId: string, contextoOperacao = 'esta operação'): Promise<SessaoCaixa> {
    if (!lojaId) {
      throw new Error('Estabelecimento não identificado para validar o status do caixa.');
    }
    const sessao = await this.obterQualquerSessaoAtiva(lojaId);
    if (!sessao || sessao.status !== 'ABERTO') {
      throw new Error(
        `Caixa Fechado: Não é possível concluir ${contextoOperacao} sem um caixa aberto. Abra o caixa antes de continuar.`
      );
    }
    return sessao;
  },

  /**
   * Busca o fechamento mais recente (status = 'FECHADO') da loja/terminal para validar continuidade de saldo.
   */
  async buscarUltimoFechamentoCaixa(
    lojaId: string,
    terminalId = 'PDV-01'
  ): Promise<UltimoFechamentoCaixaResumo | null> {
    return buscarUltimoFechamentoCaixa(lojaId, terminalId);
  },

  /**
   * Alias de compatibilidade para buscar o fechamento mais recente da loja/terminal.
   */
  async buscarUltimaSessaoFechada(lojaId: string, terminalId?: string): Promise<UltimaSessaoFechadaResumo | null> {
    if (!lojaId) return null;
    const term = terminalId?.trim() || this.obterTerminalId();
    return buscarUltimoFechamentoCaixa(lojaId, term);
  },

  /**
   * Bloqueio de Concorrência e Abertura formal de Sessão de Caixa
   */
  async abrirSessao(
    lojaId: string,
    usuarioId: string,
    fundoInicial: number,
    terminalId?: string,
    observacoesAbertura?: string,
    observacaoDivergenciaAbertura?: string
  ): Promise<SessaoCaixa> {
    const term = terminalId || this.obterTerminalId();

    // 1. Bloqueio de Concorrência: verifica se já existe sessão aberta no terminal ou pelo operador
    const sessaoExistente = await this.obterSessaoAtiva(lojaId, term, usuarioId);
    if (sessaoExistente) {
      const abertoEmStr = formatarDataHoraLocal(sessaoExistente.aberto_em);
      throw new Error(
        `Bloqueio de Concorrência: Já existe uma sessão aberta no terminal "${sessaoExistente.terminal_id || term}" iniciada em ${abertoEmStr}. É obrigatório realizar o fechamento formal antes de abrir uma nova sessão.`
      );
    }

    const valorFundo = Math.max(0, Number(fundoInicial) || 0);
    const obsBase = observacoesAbertura?.trim() || '';
    const obsDivergencia = observacaoDivergenciaAbertura?.trim() || '';

    // 2. Blindagem definitiva no serviço: impede abertura divergente sem justificativa registrada
    if (!obsDivergencia) {
      const ultimoFechamento = await buscarUltimoFechamentoCaixa(lojaId, term);
      if (ultimoFechamento && ultimoFechamento.saldo_declarado_dinheiro !== null) {
        const saldoAnterior = Number(ultimoFechamento.saldo_declarado_dinheiro);
        const diff = Number((valorFundo - saldoAnterior).toFixed(2));
        if (Math.abs(diff) > 0.01) {
          const fmtBRL = (v: number) =>
            v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
          const sinal = diff < 0 ? '-' : '+';
          throw new DivergenciaAberturaCaixaError({
            saldoAnterior,
            fundoInformado: valorFundo,
            diferenca: Number(Math.abs(diff).toFixed(2)),
            tipo: diff < 0 ? 'menor' : 'maior',
            ultimoFechamento,
            message: `Divergência no Valor de Abertura: Esperado: ${fmtBRL(saldoAnterior)} | Informado: ${fmtBRL(valorFundo)} | Diferença: ${sinal}${fmtBRL(Math.abs(diff))}. Informe uma justificativa para confirmar a abertura.`
          });
        }
      }
    }
    const obsConsolidada =
      obsBase && obsDivergencia && obsBase !== obsDivergencia
        ? `${obsBase} | ${obsDivergencia}`
        : obsDivergencia || obsBase;

    const payload: Record<string, unknown> = {
      loja_id: lojaId,
      terminal_id: term,
      aberto_por_usuario_id: usuarioId,
      aberto_em: obterDataOperacaoISO(),
      fundo_inicial: valorFundo,
      status: 'ABERTO',
      saldo_esperado_dinheiro: valorFundo,
      total_entradas_sistema: 0,
      total_saidas_sistema: 0
    };

    if (obsConsolidada) {
      payload.observacoes_fechamento = obsConsolidada;
    }

    const { data, error } = await supabase
      .from('sessoes_caixa')
      .insert([payload])
      .select('*')
      .single();

    if (error) {
      if (error.message?.includes('sessoes_caixa') || error.message?.includes('schema cache')) {
        throw new Error(
          'A tabela "sessoes_caixa" ainda não foi criada no banco de dados Supabase. Execute o script "scripts/sql_criar_modulo_sessoes_caixa.sql" no SQL Editor do Supabase para ativar o controle de caixa.'
        );
      }
      throw error;
    }

    const sessaoCriada = data as SessaoCaixa;

    // Preserva o histórico de auditoria da divergência de abertura em movimentacoes_caixa (valor 0 não altera saldo)
    if (obsDivergencia && sessaoCriada?.id) {
      try {
        const ehDiferencaNegativa = /-\s*R\$|diferen[çc]a a menor|falta/i.test(obsDivergencia);
        await supabase.from('movimentacoes_caixa').insert([
          {
            loja_id: lojaId,
            sessao_caixa_id: sessaoCriada.id,
            pedido_id: null,
            tipo: ehDiferencaNegativa ? 'SANGRIA' : 'SUPRIMENTO',
            metodo_pagamento: 'DINHEIRO',
            valor: 0,
            descricao: `[AUDITORIA ABERTURA] ${obsDivergencia}`,
            criado_por_usuario_id: usuarioId,
            criado_em: obterDataOperacaoISO()
          }
        ]);
      } catch (errAudit) {
        console.warn('Não foi possível registrar auditoria complementar de divergência na abertura:', errAudit);
      }
    }

    notificarAlteracaoStatusCaixa();
    return sessaoCriada;
  },

  /**
   * Registra uma movimentação avulsa durante o turno (Suprimento, Sangria, Despesa)
   */
  async registrarMovimentacao(params: {
    lojaId: string;
    sessaoId: string;
    tipo: TipoMovimentacaoCaixa;
    metodoPagamento: MetodoPagamentoCaixa;
    valor: number;
    descricao: string;
    usuarioId: string;
    pedidoId?: string | null;
    criadoEm?: string;
  }): Promise<MovimentacaoCaixa> {
    const { lojaId, sessaoId, tipo, metodoPagamento, valor, descricao, usuarioId, pedidoId, criadoEm } = params;

    if (!sessaoId) {
      throw new Error('Caixa Fechado: Não é possível registrar movimentação sem uma sessão de caixa aberta.');
    }

    const { data: sessaoValidada, error: errSessao } = await supabase
      .from('sessoes_caixa')
      .select('id, status')
      .eq('loja_id', lojaId)
      .eq('id', sessaoId)
      .eq('status', 'ABERTO')
      .maybeSingle();

    if (errSessao) {
      throw new Error('Não foi possível validar o status do caixa para esta movimentação.');
    }
    if (!sessaoValidada) {
      throw new Error('Caixa Fechado: A sessão informada não está aberta para registrar movimentações.');
    }

    const valNum = Number(valor);
    if (isNaN(valNum) || valNum <= 0) {
      throw new Error('O valor da movimentação deve ser maior que zero.');
    }

    if (['SUPRIMENTO', 'SANGRIA', 'DESPESA'].includes(tipo) && (!descricao || !descricao.trim())) {
      throw new Error(`A justificativa/descrição é obrigatória para lançamentos de ${tipo.toLowerCase()}.`);
    }

    const payload = {
      loja_id: lojaId,
      sessao_caixa_id: sessaoId,
      pedido_id: pedidoId || null,
      tipo,
      metodo_pagamento: metodoPagamento,
      valor: valNum,
      descricao: descricao.trim(),
      criado_por_usuario_id: usuarioId,
      criado_em: criadoEm || obterDataOperacaoISO()
    };

    const { data, error } = await supabase
      .from('movimentacoes_caixa')
      .insert([payload])
      .select('*')
      .single();

    if (error) {
      if (error.message?.includes('movimentacoes_caixa') || error.message?.includes('schema cache')) {
        throw new Error(
          'A tabela "movimentacoes_caixa" ainda não foi criada no banco de dados Supabase. Execute o script "scripts/sql_criar_modulo_sessoes_caixa.sql" no SQL Editor do Supabase.'
        );
      }
      throw error;
    }
    return data as MovimentacaoCaixa;
  },

  /**
   * Registra automaticamente a entrada de uma venda finalizada no PDV ou Recebimento
   * Divide pagamentos múltiplos (ex: split Dinheiro + Pix) criando uma linha para cada modalidade
   */
  async registrarVendaPedido(params: {
    lojaId: string;
    pedido: Pedido;
    pagamentos?: Array<{ forma_nome?: string; forma_tipo?: string; valor: number }>;
    usuarioId?: string;
    terminalId?: string;
    dataPagamentoIso?: string;
    sessaoAtiva?: SessaoCaixa | null;
  }): Promise<MovimentacaoCaixa[]> {
    const { lojaId, pedido, pagamentos, usuarioId, terminalId, dataPagamentoIso } = params;

    // Localiza a sessão aberta (reaproveita sessão fornecida se válida ou consulta no banco)
    let sessaoAtiva: SessaoCaixa | null =
      params.sessaoAtiva && params.sessaoAtiva.status === 'ABERTO' && params.sessaoAtiva.loja_id === lojaId
        ? params.sessaoAtiva
        : null;
    if (!sessaoAtiva && terminalId) {
      sessaoAtiva = await this.obterSessaoAtiva(lojaId, terminalId);
    }
    if (!sessaoAtiva) {
      sessaoAtiva = await this.obterQualquerSessaoAtiva(lojaId);
    }

    if (!sessaoAtiva) {
      // Se não houver sessão de caixa aberta, não gera movimentações automáticas de gaveta
      return [];
    }

    // 1. Validar sessão aberta e evitar duplicação em paralelo
    const [sessaoCheckRes, movsExistentesRes] = await Promise.all([
      supabase
        .from('sessoes_caixa')
        .select('id, status')
        .eq('loja_id', lojaId)
        .eq('id', sessaoAtiva.id)
        .eq('status', 'ABERTO')
        .maybeSingle(),
      pedido.id
        ? supabase
            .from('movimentacoes_caixa')
            .select('id')
            .eq('sessao_caixa_id', sessaoAtiva.id)
            .eq('pedido_id', pedido.id)
            .limit(1)
        : Promise.resolve({ data: null, error: null })
    ]);

    if (sessaoCheckRes.error) {
      throw new Error('Não foi possível validar o status do caixa para esta movimentação.');
    }
    if (!sessaoCheckRes.data) {
      throw new Error('Caixa Fechado: A sessão informada não está aberta para registrar movimentações.');
    }
    if (movsExistentesRes.data && movsExistentesRes.data.length > 0) {
      return [];
    }

    const usuarioEfetivoId = usuarioId || sessaoAtiva.aberto_por_usuario_id || '00000000-0000-0000-0000-000000000000';
    const numPedidoStr = pedido.numero_pedido ? `#${pedido.numero_pedido}` : pedido.id.slice(0, 8);
    const dataCriacaoIso = dataPagamentoIso || pedido.data_pagamento || obterDataOperacaoISO();
    const descOrigem = pedido.origem === 'catalogo_online' ? 'Catálogo' : 'Venda';

    const payloads: Array<{
      loja_id: string;
      sessao_caixa_id: string;
      pedido_id: string | null;
      tipo: 'VENDA';
      metodo_pagamento: MetodoPagamentoCaixa;
      valor: number;
      descricao: string;
      criado_por_usuario_id: string;
      criado_em: string;
    }> = [];

    // Se temos pagamentos divididos especificados
    if (pagamentos && pagamentos.length > 0) {
      for (const pag of pagamentos) {
        const val = Number(pag.valor);
        if (isNaN(val) || val <= 0) continue;
        const metodo = this.mapearMetodoPagamento(pag.forma_nome || pag.forma_tipo);
        payloads.push({
          loja_id: lojaId,
          sessao_caixa_id: sessaoAtiva.id,
          pedido_id: pedido.id || null,
          tipo: 'VENDA',
          metodo_pagamento: metodo,
          valor: val,
          descricao: `${descOrigem} ${numPedidoStr} (${pag.forma_nome || metodo})`,
          criado_por_usuario_id: usuarioEfetivoId,
          criado_em: dataCriacaoIso
        });
      }
    } else {
      // Pagamento único usando o valor total pago do pedido
      const valTotal = Number(pedido.valor_pago || pedido.valor_total || 0);
      if (!isNaN(valTotal) && valTotal > 0) {
        const metodo = this.mapearMetodoPagamento((pedido as any).forma_pagamento_padrao || (pedido as any).forma_pagamento || (pedido.origem === 'catalogo_online' ? 'CARTAO_CREDITO' : 'DINHEIRO'));
        payloads.push({
          loja_id: lojaId,
          sessao_caixa_id: sessaoAtiva.id,
          pedido_id: pedido.id || null,
          tipo: 'VENDA',
          metodo_pagamento: metodo,
          valor: valTotal,
          descricao: `${descOrigem} ${numPedidoStr}`,
          criado_por_usuario_id: usuarioEfetivoId,
          criado_em: dataCriacaoIso
        });
      }
    }

    if (payloads.length === 0) return [];

    const { data, error } = await supabase
      .from('movimentacoes_caixa')
      .insert(payloads)
      .select('*');

    if (error) {
      if (error.message?.includes('movimentacoes_caixa') || error.message?.includes('schema cache')) {
        throw new Error(
          'A tabela "movimentacoes_caixa" ainda não foi criada no banco de dados Supabase. Execute o script "scripts/sql_criar_modulo_sessoes_caixa.sql" no SQL Editor do Supabase.'
        );
      }
      throw error;
    }

    return (data || []) as MovimentacaoCaixa[];
  },

  /**
   * Estorna financeiramente um pedido cancelado:
   * 1. Atualiza as transações financeiras vinculadas para 'cancelado';
   * 2. Remove as movimentações de caixa vinculadas a este pedido para abater do saldo da gaveta física.
   */
  async estornarVendaPedido(lojaId: string, pedidoId: string, _usuarioId?: string): Promise<void> {
    if (!pedidoId || !lojaId) return;

    try {
      // 1. Atualiza transações financeiras para status 'cancelado'
      await supabase
        .from('transacoes_financeiras')
        .update({
          status: 'cancelado',
          atualizado_em: new Date().toISOString()
        })
        .eq('loja_id', lojaId)
        .eq('pedido_id', pedidoId);

      // 2. Remove registros em movimentacoes_caixa gerados pelo pedido para abater o dinheiro da gaveta
      await supabase
        .from('movimentacoes_caixa')
        .delete()
        .eq('loja_id', lojaId)
        .eq('pedido_id', pedidoId);
    } catch (errEstorno) {
      logger.error('CaixaService', 'estornar_movimentacoes_pedido_cancelado', errEstorno, { loja_id: lojaId });
    }
  },

  /**
   * Consolida o resumo analítico e em tempo real da sessão (sem filtros por data-calendário)
   */
  async obterResumoSessao(sessaoId: string): Promise<ResumoSessaoCaixa> {
    // 1. Busca os dados da sessão
    const { data: sessaoData, error: errSessao } = await supabase
      .from('sessoes_caixa')
      .select('*')
      .eq('id', sessaoId)
      .single();

    if (errSessao || !sessaoData) {
      throw new Error(`Sessão de caixa com ID ${sessaoId} não encontrada.`);
    }

    const sessao = sessaoData as SessaoCaixa;

    // 2. Busca TODAS as movimentações vinculadas estritamente a esta sessão
    const { data: movsData, error: errMovs } = await supabase
      .from('movimentacoes_caixa')
      .select('*')
      .eq('sessao_caixa_id', sessaoId)
      .order('criado_em', { ascending: true });

    if (errMovs) throw errMovs;
    let movimentacoes = (movsData || []) as MovimentacaoCaixa[];

    // 2.1 Sincronização automática: verificar se há vendas pagas (ex: Catálogo Online / Mercado Pago)
    // ocorridas durante o período desta sessão que ainda não possuem movimentação registrada no caixa
    try {
      const tsAbertura = new Date(sessao.aberto_em).getTime();
      const tsFechamento = sessao.fechado_em ? new Date(sessao.fechado_em).getTime() : Infinity;

      const limiteIso = new Date(tsAbertura - 5 * 60 * 1000).toISOString();
      const { data: pedsLoja } = await supabase
        .from('pedidos')
        .select('id, numero_pedido, origem, data_venda, data_pagamento, criado_em, valor_total, valor_pago, pagamentos:pagamentos_pedido(valor, data_pagamento, eh_pagamento_fiado, eh_pagamento_caderneta, forma_pagamento:formas_pagamento(tipo, nome))')
        .eq('loja_id', sessao.loja_id)
        .eq('status_pagamento', 'pago')
        .neq('status', 'cancelado')
        .or(`data_pagamento.gte.${limiteIso},and(data_pagamento.is.null,criado_em.gte.${limiteIso})`);

      if (pedsLoja && pedsLoja.length > 0) {
        const pedidosComMov = new Set(
          movimentacoes.filter(m => m.pedido_id).map(m => m.pedido_id!.toLowerCase())
        );

        const pedsPendentes = pedsLoja.filter(p => {
          if (!p.id || pedidosComMov.has(p.id.toLowerCase())) return false;
          const dataIso = obterDataRecebimentoPedidoISO(p as unknown as Pedido);
          if (!dataIso) return false;
          const tsP = new Date(dataIso).getTime();
          // Permite pedidos pagos desde a abertura da sessão (com tolerância de 5 minutos antes para checkout iniciado antes da abertura formal)
          return tsP >= (tsAbertura - 5 * 60 * 1000) && tsP <= tsFechamento;
        });

        for (const p of pedsPendentes) {
          const usuarioId = sessao.aberto_por_usuario_id;
          const dataCriacaoIso = obterDataRecebimentoPedidoISO(p as unknown as Pedido) || obterDataOperacaoISO();
          const numPedidoStr = p.numero_pedido ? `#${p.numero_pedido}` : p.id.slice(0, 6);
          const descOrigem = p.origem === 'catalogo_online' ? 'Catálogo' : 'Venda';

          if (p.pagamentos && p.pagamentos.length > 0) {
            for (const pag of p.pagamentos) {
              const val = Number(pag.valor || 0);
              if (val <= 0) continue;
              const fpRaw: any = Array.isArray(pag.forma_pagamento) ? pag.forma_pagamento[0] : pag.forma_pagamento;
              const metodo = this.mapearMetodoPagamento(fpRaw?.tipo || fpRaw?.nome);
              const descFp = fpRaw?.nome || metodo;

              const novaMov = await this.registrarMovimentacao({
                lojaId: sessao.loja_id,
                sessaoId: sessao.id,
                tipo: 'VENDA',
                metodoPagamento: metodo,
                valor: val,
                descricao: `${descOrigem} ${numPedidoStr} (${descFp})`,
                usuarioId: usuarioId || '00000000-0000-0000-0000-000000000000',
                pedidoId: p.id,
                criadoEm: dataCriacaoIso
              });
              movimentacoes.push(novaMov);
            }
          } else {
            const valTotal = Number(p.valor_pago || p.valor_total || 0);
            if (valTotal > 0) {
              const metodo = p.origem === 'catalogo_online' ? 'CARTAO_CREDITO' : 'DINHEIRO';
              const novaMov = await this.registrarMovimentacao({
                lojaId: sessao.loja_id,
                sessaoId: sessao.id,
                tipo: 'VENDA',
                metodoPagamento: metodo,
                valor: valTotal,
                descricao: `${descOrigem} ${numPedidoStr} (Online)`,
                usuarioId: usuarioId || '00000000-0000-0000-0000-000000000000',
                pedidoId: p.id,
                criadoEm: dataCriacaoIso
              });
              movimentacoes.push(novaMov);
            }
          }
          pedidosComMov.add(p.id.toLowerCase());
        }
      }
    } catch (errSync) {
      logger.warn('CaixaService', 'sincronizar_vendas_online_sessao', String(errSync));
    }

    let totalVendasDinheiro = 0;
    let totalVendasPix = 0;
    let totalVendasCredito = 0;
    let totalVendasDebito = 0;
    let totalVendasOutros = 0;
    let qtdVendasDinheiro = 0;
    let qtdVendasPix = 0;
    let qtdVendasCredito = 0;
    let qtdVendasDebito = 0;
    let qtdVendasOutros = 0;
    let totalSuprimentos = 0;
    let totalSangrias = 0;
    let totalDespesas = 0;

    // 2.2 Blindagem Anti-Furo de Caixa: desconsiderar pedidos cancelados do cálculo
    const idsPedidosNasMovs = Array.from(
      new Set(movimentacoes.map(m => m.pedido_id).filter(Boolean) as string[])
    );
    let pedidosCanceladosIds = new Set<string>();
    if (idsPedidosNasMovs.length > 0) {
      try {
        const { data: pedsCancelados } = await supabase
          .from('pedidos')
          .select('id')
          .in('id', idsPedidosNasMovs)
          .eq('status', 'cancelado');
        if (pedsCancelados && pedsCancelados.length > 0) {
          pedidosCanceladosIds = new Set(pedsCancelados.map(p => p.id.toLowerCase()));
        }
      } catch (errCanc) {
        logger.warn('CaixaService', 'consultar_pedidos_cancelados_sessao', String(errCanc));
      }
    }

    for (const m of movimentacoes) {
      // Pedidos cancelados NÃO devem compor as Vendas nem o Saldo Esperado na Gaveta Física
      if (m.pedido_id && pedidosCanceladosIds.has(m.pedido_id.toLowerCase())) {
        continue;
      }
      const v = Number(m.valor || 0);
      if (m.tipo === 'VENDA') {
        switch (m.metodo_pagamento) {
          case 'DINHEIRO':
            totalVendasDinheiro += v;
            qtdVendasDinheiro += 1;
            break;
          case 'PIX':
            totalVendasPix += v;
            qtdVendasPix += 1;
            break;
          case 'CARTAO_CREDITO':
            totalVendasCredito += v;
            qtdVendasCredito += 1;
            break;
          case 'CARTAO_DEBITO':
            totalVendasDebito += v;
            qtdVendasDebito += 1;
            break;
          default:
            totalVendasOutros += v;
            qtdVendasOutros += 1;
            break;
        }
      } else if (m.tipo === 'SUPRIMENTO') {
        totalSuprimentos += v;
      } else if (m.tipo === 'SANGRIA') {
        totalSangrias += v;
      } else if (m.tipo === 'DESPESA') {
        totalDespesas += v;
      }
    }

    const fundoInicial = Number(sessao.fundo_inicial || 0);
    const totalVendasGeral =
      totalVendasDinheiro + totalVendasPix + totalVendasCredito + totalVendasDebito + totalVendasOutros;

    // Fórmula canônica: Fundo Inicial + Entradas Dinheiro (Vendas) + Suprimentos - Sangrias - Despesas
    const saldoEsperadoDinheiro =
      fundoInicial + totalVendasDinheiro + totalSuprimentos - totalSangrias - totalDespesas;

    // Cálculo de Duração
    const dataAbertura = new Date(sessao.aberto_em).getTime();
    const dataFim = sessao.fechado_em ? new Date(sessao.fechado_em).getTime() : Date.now();
    const diffMs = Math.max(0, dataFim - dataAbertura);
    const duracaoHoras = diffMs / (1000 * 60 * 60);

    const horasInt = Math.floor(duracaoHoras);
    const minsInt = Math.floor((duracaoHoras - horasInt) * 60);
    const duracaoFormatada = `${horasInt}h ${minsInt.toString().padStart(2, '0')}min`;
    const duracaoTexto = duracaoFormatada;

    // Alerta de turno aberto há mais de 24 horas ininterruptas
    const abertoHaMaisDe24h = sessao.status === 'ABERTO' && duracaoHoras >= 24;

    sessao.movimentacoes = movimentacoes.map(m => ({
      ...m,
      usuario: m.criado_por || m.usuario
    }));
    sessao.usuario_abertura = sessao.aberto_por || sessao.usuario_abertura;
    sessao.usuario_fechamento = sessao.fechado_por || sessao.usuario_fechamento;
    sessao.fundo_troco_inicial = fundoInicial;
    sessao.faturamento_total = totalVendasGeral;
    sessao.saldo_dinheiro_calculado = saldoEsperadoDinheiro;
    sessao.saldo_dinheiro_declarado = sessao.saldo_declarado_dinheiro;
    sessao.total_vendas_dinheiro = totalVendasDinheiro;
    sessao.total_vendas_pix = totalVendasPix;
    sessao.total_vendas_debito = totalVendasDebito;
    sessao.total_vendas_credito = totalVendasCredito;
    sessao.total_vendas_outros = totalVendasOutros;
    sessao.total_suprimentos = totalSuprimentos;
    sessao.total_sangrias = totalSangrias;
    sessao.total_despesas = totalDespesas;

    return {
      sessao,
      fundoInicial,
      totalVendasDinheiro,
      totalVendasPix,
      totalVendasCredito,
      totalVendasDebito,
      totalVendasOutros,
      totalVendasGeral,
      faturamentoTotalVendas: totalVendasGeral,
      totalSuprimentos,
      totalSangrias,
      totalDespesas,
      saldoEsperadoDinheiro,
      duracaoHoras,
      duracaoFormatada,
      duracaoTexto,
      abertoHaMaisDe24h,
      contagemMovimentacoes: movimentacoes.length,
      totaisPorMetodo: {
        dinheiro: totalVendasDinheiro,
        pix: totalVendasPix,
        cartao_credito: totalVendasCredito,
        cartao_debito: totalVendasDebito,
        outros: totalVendasOutros
      },
      qtdVendasPorMetodo: {
        dinheiro: qtdVendasDinheiro,
        pix: qtdVendasPix,
        cartao_credito: qtdVendasCredito,
        cartao_debito: qtdVendasDebito,
        outros: qtdVendasOutros
      }
    };
  },

  /**
   * Realiza o Fechamento Formal com Conferência Cega e Apuração de Sobra/Falta
   */
  async fecharSessao(params: {
    sessaoId: string;
    usuarioId: string;
    contagemDeclarada: DeclaradoPorMetodo;
    observacoes?: string;
  }): Promise<{ sessao: SessaoCaixa; resumo: ResumoSessaoCaixa; statusDiferenca: 'sobra' | 'falta' | 'exato' }> {
    const { sessaoId, usuarioId, contagemDeclarada, observacoes } = params;

    // 1. Apura o resumo teórico da sessão
    const resumo = await this.obterResumoSessao(sessaoId);
    if (resumo.sessao.status === 'FECHADO') {
      throw new Error('Esta sessão de caixa já se encontra formalmente fechada.');
    }

    const valorDeclaradoDinheiro = Number(contagemDeclarada.dinheiro || 0);
    const diferencaDinheiro = Number((valorDeclaradoDinheiro - resumo.saldoEsperadoDinheiro).toFixed(2));

    let statusDiferenca: 'sobra' | 'falta' | 'exato' = 'exato';
    if (diferencaDinheiro > 0.009) {
      statusDiferenca = 'sobra';
    } else if (diferencaDinheiro < -0.009) {
      statusDiferenca = 'falta';
    }

    const totalEntradas = resumo.totalVendasGeral + resumo.totalSuprimentos;
    const totalSaidas = resumo.totalSangrias + resumo.totalDespesas;

    const dataAbertura = new Date(resumo.sessao.aberto_em);
    let dataFechamento = obterDataOperacao();

    // Se o fechamento resultar em horário menor ou igual à abertura (ex: horário simulado estático),
    // ajusta para pelo menos 1 minuto após a abertura
    if (dataFechamento.getTime() <= dataAbertura.getTime()) {
      dataFechamento = new Date(dataAbertura.getTime() + 60 * 1000);
    }

    const payload = {
      fechado_por_usuario_id: usuarioId,
      fechado_em: isModoSimulacaoAtivo()
        ? formatarDataHoraSemDesvioUTC(dataFechamento)
        : dataFechamento.toISOString(),
      status: 'FECHADO',
      total_entradas_sistema: totalEntradas,
      total_saidas_sistema: totalSaidas,
      saldo_esperado_dinheiro: resumo.saldoEsperadoDinheiro,
      saldo_declarado_dinheiro: valorDeclaradoDinheiro,
      diferenca_dinheiro: diferencaDinheiro,
      declarado_por_metodo: contagemDeclarada,
      observacoes_fechamento: observacoes?.trim() || null
    };

    const { data, error } = await supabase
      .from('sessoes_caixa')
      .update(payload)
      .eq('id', sessaoId)
      .select('*')
      .single();

    if (error) throw error;

    const sessaoAtualizada: SessaoCaixa = {
      ...(data as SessaoCaixa),
      saldo_declarado_dinheiro: data.saldo_declarado_dinheiro != null ? Number(data.saldo_declarado_dinheiro) : valorDeclaradoDinheiro,
      saldo_dinheiro_declarado: data.saldo_declarado_dinheiro != null ? Number(data.saldo_declarado_dinheiro) : valorDeclaradoDinheiro
    };

    notificarAlteracaoStatusCaixa();

    return {
      sessao: sessaoAtualizada,
      resumo,
      statusDiferenca
    };
  },

  /**
   * Lista o histórico de sessões com filtros de auditoria (drill-down e pesquisa)
   */
  async listarHistoricoSessoes(
    lojaId: string,
    filtros?: {
      dataInicio?: string;
      dataFim?: string;
      usuarioId?: string;
      statusDiferenca?: 'todos' | 'com_diferenca' | 'exato';
      terminalId?: string;
      limite?: number;
    }
  ): Promise<SessaoCaixa[]> {
    if (!lojaId) return [];

    try {
      let query = supabase
        .from('sessoes_caixa')
        .select(`
          *,
          aberto_por:usuarios_loja!sessoes_caixa_aberto_por_usuario_id_fkey(*),
          fechado_por:usuarios_loja!sessoes_caixa_fechado_por_usuario_id_fkey(*)
        `)
        .eq('loja_id', lojaId)
        .order('aberto_em', { ascending: false });

      if (filtros?.terminalId && filtros.terminalId !== 'todos') {
        query = query.eq('terminal_id', filtros.terminalId);
      }

      if (filtros?.usuarioId && filtros.usuarioId !== 'todos') {
        query = query.or(`aberto_por_usuario_id.eq.${filtros.usuarioId},fechado_por_usuario_id.eq.${filtros.usuarioId}`);
      }

      if (filtros?.dataInicio) {
        query = query.gte('aberto_em', obterInicioDiaISO(filtros.dataInicio));
      }

      if (filtros?.dataFim) {
        query = query.lte('aberto_em', obterFimDiaISO(filtros.dataFim));
      }

      if (filtros?.limite) {
        query = query.limit(filtros.limite);
      } else {
        query = query.limit(50);
      }

      const { data, error } = await query;
      let rawList = (data || []) as SessaoCaixa[];
      if (error) {
        // Fallback simplificado se as chaves estrangeiras forem nomeadas diferentemente
        const fallback = await supabase
          .from('sessoes_caixa')
          .select('*')
          .eq('loja_id', lojaId)
          .order('aberto_em', { ascending: false })
          .limit(50);
        rawList = (fallback.data || []) as SessaoCaixa[];
      }

      // Buscar movimentações de todas as sessões retornadas para garantir dados analíticos detalhados
      const idsSessoes = rawList.map(s => s.id).filter(Boolean);
      const mapMovs: Record<string, MovimentacaoCaixa[]> = {};
      let canceladosHistIds = new Set<string>();
      if (idsSessoes.length > 0) {
        try {
          const { data: movsData } = await supabase
            .from('movimentacoes_caixa')
            .select('*')
            .in('sessao_caixa_id', idsSessoes);
          if (movsData) {
            movsData.forEach((m: any) => {
              if (!mapMovs[m.sessao_caixa_id]) mapMovs[m.sessao_caixa_id] = [];
              mapMovs[m.sessao_caixa_id].push(m);
            });

            const pedsIds = Array.from(new Set(movsData.map((m: any) => m.pedido_id).filter(Boolean))) as string[];
            if (pedsIds.length > 0) {
              const { data: pedsCanc } = await supabase
                .from('pedidos')
                .select('id')
                .in('id', pedsIds)
                .eq('status', 'cancelado');
              if (pedsCanc) {
                canceladosHistIds = new Set(pedsCanc.map(p => p.id.toLowerCase()));
              }
            }
          }
        } catch (e) {
          console.warn('Aviso ao carregar movimentações do histórico:', e);
        }
      }

      let lista = rawList.map(s => {
        const movs = mapMovs[s.id] || (s as any).movimentacoes || [];
        let vDinheiro = 0;
        let vPix = 0;
        let vDebito = 0;
        let vCredito = 0;
        let vOutros = 0;
        let suprimentos = 0;
        let sangrias = 0;
        let despesas = 0;

        movs.forEach((m: any) => {
          if (m.pedido_id && canceladosHistIds.has(m.pedido_id.toLowerCase())) {
            return;
          }
          const val = Number(m.valor || 0);
          if (m.tipo === 'VENDA') {
            switch (m.metodo_pagamento) {
              case 'DINHEIRO': vDinheiro += val; break;
              case 'PIX': vPix += val; break;
              case 'CARTAO_DEBITO': vDebito += val; break;
              case 'CARTAO_CREDITO': vCredito += val; break;
              default: vOutros += val; break;
            }
          } else if (m.tipo === 'SUPRIMENTO') {
            suprimentos += val;
          } else if (m.tipo === 'SANGRIA') {
            sangrias += val;
          } else if (m.tipo === 'DESPESA') {
            despesas += val;
          }
        });

        const fundoInicial = Number(s.fundo_inicial || 0);
        const faturamento = Number(s.total_entradas_sistema || (vDinheiro + vPix + vDebito + vCredito + vOutros) || 0);

        // Saldo esperado em dinheiro na gaveta: Fundo Inicial + Vendas em Dinheiro + Suprimentos - Sangrias - Despesas
        const saldoCalculadoGaveta = fundoInicial + vDinheiro + suprimentos - sangrias - despesas;
        const saldoDinheiroEsperado = s.status === 'ABERTO'
          ? saldoCalculadoGaveta
          : (s.saldo_esperado_dinheiro != null && Number(s.saldo_esperado_dinheiro) !== fundoInicial
              ? Number(s.saldo_esperado_dinheiro)
              : saldoCalculadoGaveta);

        return {
          ...s,
          usuario_abertura: s.aberto_por || (s as any).usuario_abertura,
          usuario_fechamento: s.fechado_por || (s as any).usuario_fechamento,
          fundo_troco_inicial: fundoInicial,
          faturamento_total: faturamento,
          saldo_dinheiro_calculado: saldoDinheiroEsperado,
          saldo_dinheiro_declarado: s.saldo_declarado_dinheiro != null ? Number(s.saldo_declarado_dinheiro) : null,
          total_vendas_dinheiro: vDinheiro,
          total_vendas_pix: vPix,
          total_vendas_debito: vDebito,
          total_vendas_credito: vCredito,
          total_vendas_outros: vOutros,
          total_suprimentos: suprimentos,
          total_sangrias: sangrias,
          total_despesas: despesas,
          movimentacoes: movs
        };
      });

      if (filtros?.statusDiferenca === 'com_diferenca') {
        lista = lista.filter(s => s.diferenca_dinheiro != null && Math.abs(Number(s.diferenca_dinheiro)) >= 0.01);
      } else if (filtros?.statusDiferenca === 'exato') {
        lista = lista.filter(s => s.diferenca_dinheiro != null && Math.abs(Number(s.diferenca_dinheiro)) < 0.01);
      }

      return lista;
    } catch (err) {
      logger.error('CaixaService', 'listar_historico_sessoes', err, { loja_id: lojaId });
      return [];
    }
  },

  /**
   * Drill-down: Obtém detalhes completos e todas as movimentações de uma sessão passada
   */
  async obterDetalhesSessao(sessaoId: string): Promise<{ sessao: SessaoCaixa; resumo: ResumoSessaoCaixa }> {
    const resumo = await this.obterResumoSessao(sessaoId);
    return { sessao: resumo.sessao, resumo };
  },

  /**
   * Formata texto em formato de comprovante térmico para compartilhamento WhatsApp e cópia
   */
  gerarTextoComprovanteFechamento(resumo: ResumoSessaoCaixa, nomeLoja?: string): string {
    const { sessao } = resumo;
    const abertoEm = formatarDataHoraLocal(sessao.aberto_em);
    const fechadoEm = sessao.fechado_em ? formatarDataHoraLocal(sessao.fechado_em) : 'Em Aberto';
    const dif = Number(sessao.diferenca_dinheiro || 0);

    let statusDifText = '✅ *CAIXA CONCILIADO COM EXATIDÃO (R$ 0,00)*';
    if (dif > 0.009) {
      statusDifText = `🔵 *SOBRA DE CAIXA: +R$ ${dif.toFixed(2)}*`;
    } else if (dif < -0.009) {
      statusDifText = `⚠️ *FALTA DE CAIXA: -R$ ${Math.abs(dif).toFixed(2)}*`;
    }

    const fmt = (v: number) => `R$ ${Number(v || 0).toFixed(2).padStart(8, ' ')}`;

    return [
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🏢 *${(nomeLoja || 'RUBI GESTÃO & PDV').toUpperCase()}*`,
      `📑 *COMPROVANTE DE FECHAMENTO DE CAIXA*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      `🖥️ *Terminal:* ${sessao.terminal_id} | *Status:* ${(sessao.status || 'FECHADO').toUpperCase()}`,
      `🔑 *Sessão ID:* #${sessao.id.slice(0, 8)}`,
      `👤 *Operador:* ${sessao.fechado_por?.nome_completo || sessao.aberto_por?.nome_completo || 'Operador PDV'}`,
      `⏰ *Abertura:* ${abertoEm}`,
      `🏁 *Fechamento:* ${fechadoEm}`,
      `⏳ *Duração do Turno:* ${resumo.duracaoTexto || resumo.duracaoFormatada}`,
      `────────────────────────────────────`,
      `💵 *1. BALANÇO DA GAVETA (DINHEIRO):*`,
      `   (+) Fundo de Troco Inicial:   ${fmt(resumo.fundoInicial)}`,
      `   (+) Vendas em Dinheiro:       ${fmt(resumo.totalVendasDinheiro)}`,
      `   (+) Suprimentos (Aportes):    ${fmt(resumo.totalSuprimentos)}`,
      `   (-) Sangrias (Retiradas):     ${fmt(resumo.totalSangrias)}`,
      `   (-) Despesas Pagas Gaveta:    ${fmt(resumo.totalDespesas)}`,
      `   ─────────────────────────────────`,
      `   (=) Saldo Teórico Esperado:   ${fmt(resumo.saldoEsperadoDinheiro)}`,
      `   (=) Valor Físico Declarado:   ${fmt(Number(sessao.saldo_declarado_dinheiro || 0))}`,
      `   ─────────────────────────────────`,
      `   ${statusDifText}`,
      `────────────────────────────────────`,
      `💳 *2. VENDAS POR MEIO DE PAGAMENTO:*`,
      `   • Dinheiro (${resumo.qtdVendasPorMetodo?.dinheiro ?? 0}x):          ${fmt(resumo.totalVendasDinheiro)}`,
      `   • Pix (${resumo.qtdVendasPorMetodo?.pix ?? 0}x):               ${fmt(resumo.totalVendasPix)}`,
      `   • Cartão Crédito (${resumo.qtdVendasPorMetodo?.cartao_credito ?? 0}x):     ${fmt(resumo.totalVendasCredito)}`,
      `   • Cartão Débito (${resumo.qtdVendasPorMetodo?.cartao_debito ?? 0}x):      ${fmt(resumo.totalVendasDebito)}`,
      resumo.totalVendasOutros > 0 ? `   • Outros Meios:               ${fmt(resumo.totalVendasOutros)}` : '',
      `   ─────────────────────────────────`,
      `💰 *FATURAMENTO BRUTO TOTAL:*    ${fmt(resumo.faturamentoTotalVendas ?? resumo.totalVendasGeral)}`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
      sessao.observacoes_fechamento ? `📝 *Obs:* ${sessao.observacoes_fechamento}\n────────────────────────────────────` : '',
      `📅 *Emitido em:* ${formatarDataHoraLocal(new Date())}`,
      `Rubi • Sistema de Gestão & PDV • rubi.ia.br`,
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
    ].filter(Boolean).join('\n');
  }
};

export async function abrirSessaoCaixa(
  lojaId: string,
  usuarioId: string,
  fundoInicial: number,
  terminalId?: string,
  observacoesAbertura?: string,
  observacaoDivergenciaAbertura?: string
): Promise<SessaoCaixa> {
  return caixaService.abrirSessao(
    lojaId,
    usuarioId,
    fundoInicial,
    terminalId,
    observacoesAbertura,
    observacaoDivergenciaAbertura
  );
}
