/**
 * HUBI - Serviço de Integração com Gateways de Pagamentos Digitais
 * Suporte a Mercado Pago, PagSeguro, Google Pay e projeções de Maquininhas.
 */

import { Loja, PagamentosDigitaisConfig, PrazosTaxasMaquininha } from '../types';
import { supabase } from '../lib/supabase';
import { caixaService } from './caixaService';
import { logger } from './loggerService';
import { obterDataLocalYYYYMMDD } from '../utils/dateTime';
import { obterDataOperacaoISO } from '../utils/dataOperacao';

export interface PixDinamicoResponse {
  sucesso: boolean;
  transacaoId?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  valorTotal: number;
  expiraEm?: string;
  mensagem?: string;
}

export interface LinkPagamentoResponse {
  sucesso: boolean;
  linkPagamento?: string;
  preferenceId?: string;
  mensagem?: string;
}

export interface PrevisaoRecebimentoCalculada {
  valorBruto: number;
  taxaPercentual: number;
  valorTaxa: number;
  valorLiquido: number;
  prazoDias: number;
  dataPrevisaoRecebimento: string; // YYYY-MM-DD
}

export interface ConfigRetornoMercadoPago {
  baseUrl: string;
  backUrlBase: string;
  backUrls: {
    success: string;
    failure: string;
    pending: string;
  };
  autoReturn?: 'approved';
}

/**
 * Resolve automaticamente a URL base pública de retorno do Mercado Pago:
 * 1) Usa `originAtual` (ex.: `window.location.origin`) quando for HTTPS (`https://hubi-studio.ai.studio`, `https://rubi.ia.br`, etc.).
 * 2) Caso contrário (ex.: `http://localhost:3000`), usa `VITE_PUBLIC_APP_URL` se configurada, com fallback para `https://hubi-studio.ai.studio`.
 */
export function resolverUrlBaseRetornoMercadoPago(
  originAtual?: string,
  envPublicUrl?: string
): string {
  const originLimpa = String(originAtual || '').trim().replace(/\/+$/, '');
  if (/^https:\/\//i.test(originLimpa)) {
    return originLimpa;
  }

  const envLimpa = String(envPublicUrl || '').trim().replace(/\/+$/, '');
  if (envLimpa) {
    return envLimpa;
  }

  return 'https://hubi-studio.ai.studio';
}

/**
 * Monta `back_urls` (`/order-tracking/<id>`) e ativa `auto_return: 'approved'`
 * exclusivamente quando `back_urls.success` utiliza HTTPS.
 */
export function montarConfigRetornoMercadoPago(params: {
  pedidoId?: string | number | null;
  pedidoNumero: number;
  originAtual?: string;
  envPublicUrl?: string;
}): ConfigRetornoMercadoPago {
  const baseUrl = resolverUrlBaseRetornoMercadoPago(params.originAtual, params.envPublicUrl);
  const identificador = String(params.pedidoId || params.pedidoNumero || '').trim();
  const backUrlBase = `${baseUrl}/order-tracking/${identificador}`;
  const queryBase = `pedido=${params.pedidoNumero}`;

  const backUrls = {
    success: `${backUrlBase}?status=aprovado&${queryBase}`,
    failure: `${backUrlBase}?status=falha&${queryBase}`,
    pending: `${backUrlBase}?status=pendente&${queryBase}`
  };

  return {
    baseUrl,
    backUrlBase,
    backUrls,
    autoReturn: /^https:\/\//i.test(backUrls.success) ? 'approved' : undefined
  };
}

class PaymentGatewayService {
  /**
   * Gera cobrança Pix dinâmica pelo Mercado Pago
   * Prioriza execução Server-Side via Supabase RPC para contornar restrições de CORS do navegador.
   */
  async gerarPixMercadoPago(params: {
    loja: Loja;
    valor: number;
    descricao: string;
    pedidoNumero: number;
    emailCliente?: string;
    nomeCliente?: string;
  }): Promise<PixDinamicoResponse> {
    const { loja, valor, descricao, pedidoNumero, emailCliente, nomeCliente } = params;
    const mpConfig = loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago;

    if (!mpConfig?.access_token) {
      return {
        sucesso: false,
        valorTotal: valor,
        mensagem: 'Access Token do Mercado Pago não configurado na loja.'
      };
    }

    // 1. Tenta via Supabase RPC (execução server-side, 100% livre de bloqueio de CORS)
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc('criar_pix_mercado_pago', {
        p_loja_id: loja.id,
        p_valor: Number(valor.toFixed(2)),
        p_descricao: descricao || `Pedido #${pedidoNumero} - ${loja.nome_fantasia}`,
        p_pedido_numero: pedidoNumero,
        p_email_cliente: emailCliente || 'cliente@hubi.app',
        p_nome_cliente: nomeCliente || 'Cliente'
      });

      if (!rpcError && rpcData) {
        if (rpcData.sucesso) {
          return {
            sucesso: true,
            transacaoId: rpcData.transacaoId,
            qrCode: rpcData.qrCode,
            qrCodeBase64: rpcData.qrCodeBase64,
            ticketUrl: rpcData.ticketUrl,
            valorTotal: valor,
            expiraEm: rpcData.expiraEm,
            mensagem: rpcData.mensagem || 'QR Code Pix gerado com sucesso!'
          };
        } else if (rpcData.mensagem) {
          console.warn('Mercado Pago RPC retornou erro:', rpcData.mensagem);
          return {
            sucesso: false,
            valorTotal: valor,
            mensagem: rpcData.mensagem
          };
        }
      }
    } catch (rpcErr) {
      console.warn('Tentativa via RPC criar_pix_mercado_pago não disponível, tentando fallback:', rpcErr);
    }

    // 2. Fallback: Chamada HTTP Direta (funciona em ambientes com proxy ou mobile webview)
    try {
      const response = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${mpConfig.access_token.trim()}`,
          'X-Idempotency-Key': `hubi_${loja.id}_${pedidoNumero}_${Date.now()}`
        },
        body: JSON.stringify({
          transaction_amount: Number(valor.toFixed(2)),
          description: descricao || `Pedido #${pedidoNumero} - ${loja.nome_fantasia}`,
          payment_method_id: 'pix',
          payer: {
            email: emailCliente || 'cliente@hubi.app',
            first_name: nomeCliente || 'Cliente',
          },
          external_reference: `PEDIDO_${pedidoNumero}`,
          notification_url: typeof window !== 'undefined' ? `${window.location.origin}/api/webhook/mercadopago` : undefined
        })
      });

      const data = await response.json();

      if (!response.ok || !data.id) {
        throw new Error(data.message || 'Falha ao comunicar com o Mercado Pago.');
      }

      const pointOfInteraction = data.point_of_interaction?.transaction_data;

      return {
        sucesso: true,
        transacaoId: String(data.id),
        qrCode: pointOfInteraction?.qr_code,
        qrCodeBase64: pointOfInteraction?.qr_code_base64,
        ticketUrl: pointOfInteraction?.ticket_url,
        valorTotal: valor,
        expiraEm: data.date_of_expiration,
        mensagem: 'QR Code Pix gerado com sucesso!'
      };
    } catch (err: any) {
      logger.error('PaymentGatewayService', 'gerar_pix_mercado_pago', err, { loja_id: loja.id });
      const isCors = err?.message?.includes('Failed to fetch') || err?.name === 'TypeError';
      return {
        sucesso: false,
        valorTotal: valor,
        mensagem: isCors
          ? 'Bloqueio de CORS do navegador. Execute a função SQL criar_pix_mercado_pago no Supabase para habilitar o Pix.'
          : (err.message || 'Erro ao gerar Pix no Mercado Pago.')
      };
    }
  }

  /**
   * Gera Link de Pagamento / Checkout do Mercado Pago
   */
  async gerarLinkMercadoPago(params: {
    loja: Loja;
    itens: Array<{ titulo: string; quantidade: number; precoUnitario: number }>;
    pedidoNumero: number;
    pedidoId?: string;
    clienteEmail?: string;
  }): Promise<LinkPagamentoResponse> {
    const { loja, itens, pedidoNumero, pedidoId, clienteEmail } = params;
    const mpConfig = loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago;

    if (!mpConfig?.access_token) {
      return {
        sucesso: false,
        mensagem: 'Mercado Pago não está conectado com Access Token.'
      };
    }

    const retornoConfig = montarConfigRetornoMercadoPago({
      pedidoId,
      pedidoNumero,
      originAtual: typeof window !== 'undefined' ? window.location.origin : undefined,
      envPublicUrl: (import.meta as any)?.env?.VITE_PUBLIC_APP_URL
    });

    // Checkout Mercado Pago das lojas opera sempre em Produção com as credenciais reais da loja

    // 1. Tenta via Supabase RPC (execução server-side, livre de CORS)
    try {
      console.log('⚡ [Mercado Pago] Chamando RPC criar_link_mercado_pago no Supabase...');
      const { data: rpcData, error: rpcError } = await supabase.rpc('criar_link_mercado_pago', {
        p_loja_id: loja.id,
        p_itens: itens.map(i => ({
          title: i.titulo,
          quantity: i.quantidade,
          currency_id: 'BRL',
          unit_price: Number(i.precoUnitario.toFixed(2))
        })),
        p_pedido_numero: pedidoNumero,
        p_cliente_email: clienteEmail || 'cliente@hubi.app',
        p_back_url: retornoConfig.backUrlBase
      });

      if (rpcError) {
        console.warn('⚠️ [Mercado Pago] RPC retornou erro ou não existe:', rpcError);
      } else {
        console.log('✅ [Mercado Pago] Resposta do RPC Supabase:', rpcData);
      }

      if (!rpcError && rpcData?.sucesso && rpcData?.linkPagamento) {
        console.info('🌐 [Mercado Pago] Link Final Aberto pelo Cliente (padrão TSB):', rpcData.linkPagamento);
        return {
          sucesso: true,
          preferenceId: rpcData.preferenceId,
          linkPagamento: rpcData.linkPagamento,
          mensagem: rpcData.mensagem || 'Link de pagamento gerado com sucesso!'
        };
      }
    } catch (rpcErr) {
      console.warn('Tentativa via RPC criar_link_mercado_pago falhou, tentando fallback direto:', rpcErr);
    }

    // 2. Fallback: Chamada Direta (Exatamente como no TSB)
    try {
      console.log('🌐 [Mercado Pago Direct] Executando fetch direto para https://api.mercadopago.com/checkout/preferences...');
      const payloadPreferencia: Record<string, any> = {
        items: itens.map(i => ({
          title: i.titulo,
          quantity: i.quantidade,
          currency_id: 'BRL',
          unit_price: Number(i.precoUnitario.toFixed(2))
        })),
        external_reference: `PEDIDO_${pedidoNumero}`,
        back_urls: retornoConfig.backUrls
      };

      if (retornoConfig.autoReturn) {
        payloadPreferencia.auto_return = retornoConfig.autoReturn;
      }

      const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${mpConfig.access_token.trim()}`
        },
        body: JSON.stringify(payloadPreferencia)
      });

      const data = await response.json();
      console.log('📦 [Mercado Pago Direct] Resposta da API:', data);

      if (!response.ok || !data.init_point) {
        throw new Error(data.message || 'Erro ao gerar link de pagamento.');
      }

      console.info('🚀 [Mercado Pago Direct] Link Final Selecionado (padrão TSB):', data.init_point);

      return {
        sucesso: true,
        preferenceId: data.id,
        linkPagamento: data.init_point,
        mensagem: 'Link de pagamento criado com sucesso!'
      };
    } catch (err: any) {
      logger.error('PaymentGatewayService', 'criar_preference_mercado_pago', err, { loja_id: loja.id });
      return {
        sucesso: false,
        mensagem: err.message || 'Falha ao criar link no Mercado Pago.'
      };
    }
  }

  /**
   * Consulta status de pagamento no Mercado Pago
   */
  async consultarStatusMercadoPago(transacaoId: string, accessToken: string): Promise<string> {
    const detalhes = await this.consultarDetalhesMercadoPago(transacaoId, accessToken);
    return detalhes.status || 'pendente';
  }

  /**
   * Consulta detalhes completos do pagamento no Mercado Pago (status, tipo, meio, parcelas)
   */
  async consultarDetalhesMercadoPago(transacaoId: string, accessToken: string): Promise<{
    status: string;
    payment_type_id?: string;
    payment_method_id?: string;
    installments?: number;
    transaction_amount?: number;
  }> {
    try {
      const res = await fetch(`https://api.mercadopago.com/v1/payments/${transacaoId.trim()}`, {
        headers: {
          'Authorization': `Bearer ${accessToken.trim()}`
        }
      });
      const data = await res.json();
      return {
        status: data.status || 'pendente',
        payment_type_id: data.payment_type_id,
        payment_method_id: data.payment_method_id,
        installments: Number(data.installments) || 1,
        transaction_amount: data.transaction_amount ? Number(data.transaction_amount) : undefined
      };
    } catch (err) {
      logger.error('PaymentGatewayService', 'consultar_detalhes_mercado_pago', err);
      return { status: 'pendente' };
    }
  }

  /**
   * Confirma e liquida o pagamento de um pedido do Mercado Pago no sistema HUBI.
   * Invoca a RPC segura confirmar_pagamento_mercado_pago no Supabase.
   */
  async confirmarPagamentoMercadoPago(params: {
    lojaId: string;
    pedidoNumero: number;
    paymentId?: string;
    status?: string;
    accessToken?: string;
    paymentType?: string;
    paymentMethod?: string;
    installments?: number;
  }): Promise<{ sucesso: boolean; status?: string; mensagem?: string; jaPago?: boolean }> {
    const { lojaId, pedidoNumero, paymentId, status, accessToken } = params;

    let statusEfetivo = status;
    let paymentTypeEfetivo = params.paymentType;
    let paymentMethodEfetivo = params.paymentMethod;
    let parcelasEfetivas = params.installments || 1;

    // Se temos paymentId e accessToken, consulta os detalhes completos diretamente no Mercado Pago
    if (paymentId && accessToken) {
      try {
        const mpDetalhes = await this.consultarDetalhesMercadoPago(paymentId, accessToken);
        if (mpDetalhes) {
          if (mpDetalhes.status) statusEfetivo = mpDetalhes.status;
          if (mpDetalhes.payment_type_id) paymentTypeEfetivo = mpDetalhes.payment_type_id;
          if (mpDetalhes.payment_method_id) paymentMethodEfetivo = mpDetalhes.payment_method_id;
          if (mpDetalhes.installments) parcelasEfetivas = mpDetalhes.installments;
        }
      } catch (err) {
        console.warn('Aviso ao checar detalhes direto no Mercado Pago:', err);
      }
    }

    try {
      const { data, error } = await supabase.rpc('confirmar_pagamento_mercado_pago', {
        p_loja_id: lojaId,
        p_pedido_numero: pedidoNumero,
        p_payment_id: paymentId || null,
        p_status: statusEfetivo || 'approved',
        p_payment_type: paymentTypeEfetivo || null,
        p_payment_method: paymentMethodEfetivo || null,
        p_parcelas: parcelasEfetivas
      });

      if (error) {
        logger.error('PaymentGatewayService', 'rpc_confirmar_pagamento_mercado_pago', error, { loja_id: lojaId });
        return {
          sucesso: false,
          mensagem: error.message || 'Erro ao confirmar pagamento no banco.'
        };
      }

      if (data?.sucesso) {
        // Vincula a venda paga do catálogo online à sessão de caixa aberta da loja (se houver)
        try {
          const { data: pedData } = await supabase
            .from('pedidos')
            .select('*, pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(*))')
            .eq('loja_id', lojaId)
            .eq('numero_pedido', pedidoNumero)
            .maybeSingle();

          if (pedData) {
            await caixaService.registrarVendaPedido({
              lojaId,
              pedido: pedData as any,
              pagamentos: pedData.pagamentos?.map((pg: any) => ({
                forma_nome: pg.forma_pagamento?.nome,
                forma_tipo: pg.forma_pagamento?.tipo,
                valor: Number(pg.valor || 0)
              })),
              dataPagamentoIso: (pedData as any).data_pagamento || obterDataOperacaoISO()
            });
          }
        } catch (errCaixa) {
          logger.warn('PaymentGatewayService', 'registrar_venda_online_caixa', String(errCaixa), { loja_id: lojaId });
        }
      }

      return {
        sucesso: Boolean(data?.sucesso),
        status: data?.status_pagamento || data?.status_mp || statusEfetivo,
        jaPago: Boolean(data?.ja_pago),
        mensagem: data?.mensagem
      };
    } catch (err: any) {
      logger.error('PaymentGatewayService', 'confirmar_pagamento_mercado_pago', err, { loja_id: params.lojaId });
      return {
        sucesso: false,
        mensagem: err?.message || 'Falha ao processar confirmação de pagamento.'
      };
    }
  }


  /**
   * Projeção Financeira e Cálculo de Prazos & Taxas de Maquininhas
   * Utilizado para calcular recebimento líquido e datas previstas de compensação bancária
   */
  calcularPrevisaoRecebimento(
    valor: number,
    tipo: 'credito' | 'debito' | 'pix',
    configLoja?: Loja
  ): PrevisaoRecebimentoCalculada {
    const prazosMaquininha: PrazosTaxasMaquininha = configLoja?.configuracoes_extras?.prazos_taxas_maquininhas || {};

    let taxaPercentual = 0;
    let prazoDias = 0;

    if (tipo === 'credito') {
      taxaPercentual = Number(prazosMaquininha.credito_taxa_percentual ?? 2.99);
      prazoDias = Number(prazosMaquininha.credito_dias ?? 30);
    } else if (tipo === 'debito') {
      taxaPercentual = Number(prazosMaquininha.debito_taxa_percentual ?? 1.49);
      prazoDias = Number(prazosMaquininha.debito_dias ?? 1);
    } else if (tipo === 'pix') {
      taxaPercentual = Number(configLoja?.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.taxa_pix_percentual ?? 0.99);
      prazoDias = 0;
    }

    const valorTaxa = (valor * taxaPercentual) / 100;
    const valorLiquido = Math.max(0, valor - valorTaxa);

    const dataPrev = new Date();
    dataPrev.setDate(dataPrev.getDate() + prazoDias);
    const dataPrevisaoRecebimento = obterDataLocalYYYYMMDD(dataPrev);

    return {
      valorBruto: valor,
      taxaPercentual,
      valorTaxa,
      valorLiquido,
      prazoDias,
      dataPrevisaoRecebimento
    };
  }
}

export const paymentGatewayService = new PaymentGatewayService();
