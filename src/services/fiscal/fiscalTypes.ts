export type TipoDocumentoFiscal = 'NFCE' | 'NFE';
export type AmbienteFiscal = 'homologacao' | 'producao';
export type StatusDocumentoFiscal = 'processando' | 'autorizada' | 'rejeitada' | 'cancelada' | 'erro';
export type RegimeTributarioFiscal = 'simples_nacional' | 'mei' | 'lucro_presumido' | 'lucro_real';
export type TipoTransacaoFiscalWallet = 'recarga_pix' | 'consumo_nfce' | 'consumo_nfe' | 'estorno';
export type StatusPagamentoFiscalWallet = 'pendente' | 'concluido' | 'cancelado';

export interface DocumentoFiscal {
  id: string;
  loja_id: string;
  pedido_id: string;
  tipo_documento: TipoDocumentoFiscal;
  ambiente: AmbienteFiscal;
  numero: number;
  serie: number;
  chave_acesso?: string | null;
  protocolo_autorizacao?: string | null;
  codigo_status_sefaz?: string | null;
  status: StatusDocumentoFiscal;
  motivo_status?: string | null;
  valor_total: number;
  xml_url?: string | null;
  danfe_pdf_url?: string | null;
  qrcode_url?: string | null;
  emitido_em?: string | null;
  cancelado_em?: string | null;
  criado_em: string;
}

export interface LojaFiscalTransacao {
  id: string;
  loja_id: string;
  usuario_id?: string | null;
  documento_fiscal_id?: string | null;
  tipo: TipoTransacaoFiscalWallet;
  valor: number;
  saldo_anterior: number;
  saldo_posterior: number;
  mp_payment_id?: string | null;
  status_pagamento: StatusPagamentoFiscalWallet;
  descricao: string;
  criado_em: string;
}

export interface ResumoCarteiraFiscal {
  moduloFiscalAtivo: boolean;
  saldo: number;
  alertaSaldoBaixo: number;
  custoEmissaoNota: number;
  valorMinimoRecarga: number;
  provedor: string;
  ambiente: AmbienteFiscal;
  notasEstimadas: number;
}

export interface RespostaRecargaPixFiscal {
  sucesso: boolean;
  transacaoId: string;
  mpPaymentId?: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  checkoutUrl?: string;
  sandboxInitPoint?: string;
  modo?: string;
  valor: number;
}

export interface DadosFiscaisProdutoForm {
  ncm: string;
  cest: string;
  origem_mercadoria: number;
  cfop_padrao: string;
  csosn_padrao: string;
  unidade_tributavel: string;
}

export interface SugestaoFiscalProduto extends DadosFiscaisProdutoForm {
  justificativa: string;
}

export interface DadosFiscaisClienteForm {
  inscricao_estadual: string;
  indicador_ie: 1 | 2 | 9;
}

export interface SugestaoFiscalCliente {
  cpfCnpj?: string;
  inscricaoEstadual?: string;
  indicadorIe?: 1 | 2 | 9;
  cep?: string;
  rua?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
  observacao?: string;
}

export interface ResultadoEmissaoNfce {
  sucesso: boolean;
  jaEmitida?: boolean;
  documento?: DocumentoFiscal;
  saldoRestante?: number | null;
  mensagem: string;
}
