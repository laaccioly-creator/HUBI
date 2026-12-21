import { supabase } from '../../lib/supabase';
import { Loja } from '../../types';
import {
  LojaFiscalTransacao,
  RespostaRecargaPixFiscal,
  ResumoCarteiraFiscal,
  StatusPagamentoFiscalWallet,
  TipoTransacaoFiscalWallet,
} from './fiscalTypes';

interface LinhaLojaFiscalTransacaoDb {
  id: string;
  loja_id: string;
  usuario_id: string | null;
  documento_fiscal_id: string | null;
  tipo: string;
  valor: number | string;
  saldo_anterior: number | string;
  saldo_posterior: number | string;
  mp_payment_id: string | null;
  status_pagamento: string;
  descricao: string;
  criado_em: string;
}

function mapearTransacaoFiscalDb(row: LinhaLojaFiscalTransacaoDb): LojaFiscalTransacao {
  const tiposValidos: TipoTransacaoFiscalWallet[] = [
    'recarga_pix',
    'consumo_nfce',
    'consumo_nfe',
    'estorno',
  ];
  const statusValidos: StatusPagamentoFiscalWallet[] = [
    'pendente',
    'concluido',
    'cancelado',
  ];

  const tipo: TipoTransacaoFiscalWallet = tiposValidos.includes(
    row.tipo as TipoTransacaoFiscalWallet
  )
    ? (row.tipo as TipoTransacaoFiscalWallet)
    : 'consumo_nfce';

  const status_pagamento: StatusPagamentoFiscalWallet = statusValidos.includes(
    row.status_pagamento as StatusPagamentoFiscalWallet
  )
    ? (row.status_pagamento as StatusPagamentoFiscalWallet)
    : 'concluido';

  return {
    id: row.id,
    loja_id: row.loja_id,
    usuario_id: row.usuario_id,
    documento_fiscal_id: row.documento_fiscal_id,
    tipo,
    valor: Number(row.valor ?? 0),
    saldo_anterior: Number(row.saldo_anterior ?? 0),
    saldo_posterior: Number(row.saldo_posterior ?? 0),
    mp_payment_id: row.mp_payment_id,
    status_pagamento,
    descricao: row.descricao || '',
    criado_em: row.criado_em,
  };
}

export const fiscalWalletService = {
  /**
   * Obtém saldo fiscal, parâmetros tarifários globais e estimativa de notas disponíveis.
   */
  async obterResumoCarteiraLoja(lojaId: string): Promise<ResumoCarteiraFiscal> {
    const [lojaRes, cfgRes] = await Promise.all([
      supabase
        .from('lojas')
        .select('modulo_fiscal_ativo, fiscal_saldo, fiscal_alerta_saldo_baixo')
        .eq('id', lojaId)
        .maybeSingle(),
      supabase
        .from('configuracoes_plataforma')
        .select(
          'custo_emissao_nota_fiscal, valor_minimo_recarga_fiscal, fiscal_provedor, fiscal_ambiente'
        )
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const saldo = Number(lojaRes.data?.fiscal_saldo ?? 0);
    const custoEmissaoNota = Number(cfgRes.data?.custo_emissao_nota_fiscal ?? 0.1);
    const valorMinimoRecarga = Number(cfgRes.data?.valor_minimo_recarga_fiscal ?? 10.0);
    const provedor = String(cfgRes.data?.fiscal_provedor || 'inotafiscal');
    const ambiente =
      cfgRes.data?.fiscal_ambiente === 'producao' ? 'producao' : 'homologacao';

    return {
      moduloFiscalAtivo: Boolean(lojaRes.data?.modulo_fiscal_ativo ?? false),
      saldo: Number.isFinite(saldo) ? saldo : 0,
      alertaSaldoBaixo: Number(lojaRes.data?.fiscal_alerta_saldo_baixo ?? 2.0),
      custoEmissaoNota: custoEmissaoNota >= 0 ? custoEmissaoNota : 0.1,
      valorMinimoRecarga: valorMinimoRecarga > 0 ? valorMinimoRecarga : 10.0,
      provedor,
      ambiente,
      notasEstimadas: custoEmissaoNota > 0 ? Math.floor(Math.max(0, saldo) / custoEmissaoNota) : 0,
    };
  },

  /**
   * Lista o extrato auditável de transações fiscais paginado e isolado por loja.
   */
  async listarExtratoCarteira(
    lojaId: string,
    pagina = 1,
    itensPorPagina = 6
  ): Promise<{ transacoes: LojaFiscalTransacao[]; total: number }> {
    const inicio = Math.max(0, (pagina - 1) * itensPorPagina);
    const fim = inicio + itensPorPagina - 1;

    const { data, error, count } = await supabase
      .from('loja_fiscal_transacoes')
      .select('*', { count: 'exact' })
      .eq('loja_id', lojaId)
      .order('criado_em', { ascending: false })
      .range(inicio, fim);

    if (error) {
      throw new Error('Não foi possível consultar o extrato da carteira fiscal.');
    }

    return {
      transacoes: ((data || []) as LinhaLojaFiscalTransacaoDb[]).map(
        mapearTransacaoFiscalDb
      ),
      total: count ?? 0,
    };
  },

  /**
   * Gera cobrança Pix dinâmica no Mercado Pago via Edge Function isolada.
   */
  async criarRecargaPix(
    loja: Partial<Loja>,
    valorRecarga: number,
    usuarioId?: string | null
  ): Promise<RespostaRecargaPixFiscal> {
    if (!loja?.id) {
      throw new Error('Loja não identificada para recarga fiscal.');
    }

    const backUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}/config?tab=fiscal`
        : undefined;

    const { data, error } = await supabase.functions.invoke(
      'fiscal-criar-recarga-mp',
      {
        body: {
          loja_id: loja.id,
          valor_recarga: Number(valorRecarga.toFixed(2)),
          usuario_id: usuarioId || null,
          back_url: backUrl,
        },
      }
    );

    if (error) {
      throw new Error(
        error.message || 'Não foi possível gerar a cobrança Pix de recarga fiscal.'
      );
    }

    if (!data || data.error || data.sucesso === false) {
      throw new Error(
        String(
          data?.error || 'Não foi possível iniciar a recarga da carteira fiscal.'
        )
      );
    }

    return {
      sucesso: true,
      transacaoId: String(data.transacao_id),
      mpPaymentId: data.mp_payment_id ? String(data.mp_payment_id) : undefined,
      qrCode: data.qr_code ? String(data.qr_code) : undefined,
      qrCodeBase64: data.qr_code_base64 ? String(data.qr_code_base64) : undefined,
      ticketUrl: data.ticket_url ? String(data.ticket_url) : undefined,
      checkoutUrl: data.checkout_url || data.init_point || undefined,
      sandboxInitPoint: data.sandbox_init_point || undefined,
      modo: data.modo ? String(data.modo) : undefined,
      valor: Number(data.valor ?? valorRecarga),
    };
  },

  /**
   * Consulta o status real de uma transação pendente no banco (sem creditar no cliente).
   */
  async verificarStatusTransacao(
    lojaId: string,
    transacaoId: string
  ): Promise<{ concluido: boolean; status: StatusPagamentoFiscalWallet; saldoPosterior: number }> {
    const { data, error } = await supabase
      .from('loja_fiscal_transacoes')
      .select('status_pagamento, saldo_posterior')
      .eq('id', transacaoId)
      .eq('loja_id', lojaId)
      .maybeSingle();

    if (error || !data) {
      throw new Error('Não foi possível consultar o status da recarga fiscal.');
    }

    const status = String(data.status_pagamento || 'pendente') as StatusPagamentoFiscalWallet;
    return {
      concluido: status === 'concluido',
      status,
      saldoPosterior: Number(data.saldo_posterior ?? 0),
    };
  },
};
