import type { PedidoEntrega, FormaEntrega, TipoOperacaoEnvio } from './types/shipping';
import type { LocalPrestacaoServico, AgendamentoServico } from './types/agendamento';

export type TipoDocumento = 'CPF' | 'CNPJ';
export type PerfilUsuario = 'owner' | 'admin' | 'gerente' | 'vendedor' | 'profissional' | 'comum';
export type TipoUnidade = 'un' | 'kg' | 'l' | 'm';
export type TabelaPreco = 'varejo' | 'atacado' | 'autoatacado' | 'promocional';
export type TipoPagamento = 'dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito' | 'fiado' | 'caderneta' | 'mercado_pago' | 'mercado_livre' | 'outro';
export type TipoEntrega = 
  | 'retirada' 
  | 'frota_propria' 
  | 'motoboy' 
  | 'app_entrega' 
  | 'correios' 
  | 'transportadora' 
  | 'taxa_fixa' 
  | 'bairro' 
  | 'distancia_km' 
  | 'proprio' 
  | 'manual';
export type OrigemVenda = 'pdv_mobile' | 'pdv_desktop' | 'catalogo_online' | 'mercadolivre' | 'shopee';
export type StatusPedido =
  | 'pre_venda'
  | 'pendente'
  | 'confirmado'
  | 'em_separacao'
  | 'em_producao'
  | 'em_expedicao'
  | 'envio_pendente'
  | 'aguardando_envio'
  | 'saiu_para_entrega'
  | 'enviado'
  | 'pronto_para_retirar'
  | 'entregue'
  | 'concluido'
  | 'vencido'
  | 'cancelado';
export type StatusPagamento = 'aguardando_pesagem' | 'aguardando_pagamento' | 'pago' | 'parcialmente_pago' | 'fiado' | 'caderneta';
export type TipoTransacao = 'ENTRADA' | 'SAIDA';
export type StatusTransacao = 'pendente' | 'pago' | 'atrasado' | 'cancelado';
export type FrequenciaRecorrencia = 'semanal' | 'mensal' | 'trimestral' | 'anual';
export type StatusCaixa = 'ABERTO' | 'FECHADO';

export type ModoExibicaoCatalogo = 'lista' | 'grade' | 'instaview';
export type ModoPaginaInicialCatalogo = 'vitrine' | 'apresentacao';
export type ComportamentoSemEstoque = 'ocultar' | 'indisponivel' | 'exibir';

export interface StatusPedidoPersonalizado {
  id: string;
  nome: string;
  cor: string;
  ativo: boolean;
}

export interface ConfiguracaoGeralLoja {
  tela_inicial_padrao?: 'inicio' | 'pdv' | 'pedidos' | 'produtos' | 'clientes' | 'historico' | 'estatisticas';
  moeda?: string;
  casas_decimais?: boolean;
  controlar_estoque?: boolean;
  transacoes_canceladas?: 'riscadas' | 'ocultar';
  ordenar_produtos_pdv?: 'cadastro' | 'alfabetica';
  permitir_venda_estoque_negativo?: boolean;
}

export interface PagamentosDigitaisConfig {
  provedor_ativo?: 'mercado_pago' | 'pagseguro' | 'google_pay' | 'asaas' | 'stripe' | 'picpay' | 'todos' | 'nenhum';
  mercado_pago?: {
    ativo?: boolean;
    ambiente?: 'producao' | 'sandbox';
    public_key?: string;
    access_token?: string;
    taxa_credito_percentual?: number;
    taxa_pix_percentual?: number;
    prazo_dias?: number;
    max_parcelas?: number;
    repasse_juros?: boolean;
    client_id?: string;
    client_secret?: string;
  };
  pagseguro?: {
    ativo?: boolean;
    email?: string;
    token?: string;
    public_key?: string;
    taxa_credito_percentual?: number;
    taxa_pix_percentual?: number;
    prazo_dias?: number;
  };
  google_pay?: {
    ativo?: boolean;
    merchant_id?: string;
    merchant_name?: string;
  };
  asaas?: {
    ativo?: boolean;
    api_key?: string;
    ambiente?: 'producao' | 'sandbox';
  };
  stripe?: {
    ativo?: boolean;
    publishable_key?: string;
    secret_key?: string;
  };
  picpay?: {
    ativo?: boolean;
    token?: string;
    seller_token?: string;
  };
}

export interface PrazosTaxasMaquininha {
  credito_ativo?: boolean;
  credito_dias?: number;
  credito_taxa_percentual?: number;
  debito_ativo?: boolean;
  debito_dias?: number;
  debito_taxa_percentual?: number;
}

export type CicloCaderneta = 'semanal' | 'quinzenal' | 'mensal';

export interface OpcoesPagamentoDetalhes {
  permitir_fiado?: boolean;
  dias_vencimento_fiado?: number;
  caderneta_ativa?: boolean;
  ciclo_padrao_caderneta?: CicloCaderneta;
  dia_vencimento_padrao_caderneta?: number;
  dia_semana_padrao_caderneta?: number | null;
  dia_vencimento_2_padrao_caderneta?: number | null;
  pix_ativo?: boolean;
  pix_chave?: string;
  pix_orientacoes?: string;
  dinheiro_ativo?: boolean;
  dinheiro_orientacoes?: string;
  debito_ativo?: boolean;
  debito_orientacoes?: string;
  credito_ativo?: boolean;
  credito_orientacoes?: string;
  outros_ativo?: boolean;
  outros_orientacoes?: string;
}

export interface IntegracoesParceiros {
  facebook_pixel_id?: string;
  facebook_catalog_feed_ativo?: boolean;
  google_merchant_feed_ativo?: boolean;
  tiktok_pixel_id?: string;
  tiktok_catalog_feed_ativo?: boolean;
}

export interface StatusPedidosAtivosConfig {
  em_separacao?: boolean;
  em_expedicao?: boolean;
  aguardando_envio?: boolean;
  enviado?: boolean;
  entregue?: boolean;
  pronto_para_retirar?: boolean;
  // Campos legados para retrocompatibilidade
  em_producao?: boolean;
  saiu_para_entrega?: boolean;
  status_personalizados?: StatusPedidoPersonalizado[];
}

export interface ConfiguracoesExtrasLoja {
  geral?: ConfiguracaoGeralLoja;
  tipos_venda_ativos?: {
    varejo?: boolean;
    atacado?: boolean;
    distribuidor?: boolean;
  };
  preferencias_gerais?: {
    casas_decimais?: boolean;
    transacoes_canceladas?: 'riscadas' | 'ocultar';
  };
  catalogo?: {
    publicar_catalogo?: boolean;
    modo_exibicao?: ModoExibicaoCatalogo;
    produtos_sem_estoque?: ComportamentoSemEstoque;
    exibir_produtos_sem_foto?: boolean;
    exibir_banner?: boolean;
    titulo_banner?: string;
  };
  taxas_venda?: {
    usar_taxa_pdv?: boolean;
    nome_taxa_pdv?: string;
    valor_taxa_pdv?: number;
    tipo_taxa_pdv?: 'percentual' | 'fixo';
    aplicar_taxa_pdv?: 'adicionar' | 'incluida';
    taxa_pdv_opcional?: boolean;
    usar_taxa_catalogo?: boolean;
    nome_taxa_catalogo?: string;
    valor_taxa_catalogo?: number;
    tipo_taxa_catalogo?: 'percentual' | 'fixo';
    aplicar_taxa_catalogo?: 'adicionar' | 'incluida';
    taxa_catalogo_somente_entrega?: boolean;
  };
  status_pedidos_ativos?: StatusPedidosAtivosConfig;
  recibo?: {
    adicionar_cliente?: boolean;
    exibir_codigo_produto?: boolean;
    cabecalho?: string;
    rodape?: string;
    tipo_impressao_padrao?: 'termica_80mm' | 'termica_58mm' | 'a4';
  };
  entrega_retirada?: {
    trabalho_com_entregas?: boolean;
    descricao_entregas?: string;
    trabalho_com_retirada?: boolean;
    descricao_retirada?: string;
  };
  controlar_estoque?: boolean;
  permitir_venda_estoque_negativo?: boolean;
  simulacao_data_operacao?: {
    ativa: boolean;
    dataYMD: string;
    horaHM?: string | null;
  };
  pagamentos?: OpcoesPagamentoDetalhes;
  pagamentos_digitais?: PagamentosDigitaisConfig;
  prazos_taxas_maquininhas?: PrazosTaxasMaquininha;
  integracoes_parceiros?: IntegracoesParceiros;
  cores_produtos?: { [produto_id: string]: string };
  cor_padrao_etiqueta_produtos?: string;
  perfil_negocio?: {
    segmento?: string;
    subsegmento?: string;
    descricao_especialidade?: string;
    persona_ia_personalizada?: string;
    tom_voz?: 'consultivo' | 'tecnico' | 'amigavel' | 'formal';
  };
  ia?: {
    gemini_api_key?: string;
    google_search_api_key?: string;
    google_search_cx?: string;
    serper_api_key?: string;
    segmento?: string;
  };
}

export type StatusAssinaturaLoja = 'trial' | 'ativo' | 'atrasado' | 'bloqueado';

export interface ConfiguracoesPlataformaHubi {
  id: number;
  dias_trial: number;
  valor_mensal_anual: number;
  valor_anual_total: number;
  valor_plano_mensal_avulso: number;
  desconto_pix_percentual: number;
  aceita_cartao_debito: boolean;
  max_parcelas_cartao: number;
  parcelas_sem_juros: number;
  promocao_assinatura_ativa?: boolean;
  promocao_titulo?: string | null;
  promocao_valor_mensal_anual?: number | null;
  promocao_valor_anual_total?: number | null;
  promocao_valor_mensal_avulso?: number | null;
  promocao_validade_fim?: string | null;
  email_super_admin: string;
  custo_disparo_whatsapp: number;
  valor_minimo_recarga_whatsapp: number;
  credito_bonus_trial_whatsapp: number;
  meta_phone_number_id?: string | null;
  meta_waba_id?: string | null;
  meta_access_token?: string | null;
  meta_verify_token?: string | null;
  url_publica_sistema?: string | null;
  ambiente_global?: 'production' | 'sandbox';
  mp_ambiente?: 'sandbox' | 'producao';
  mp_public_key?: string | null;
  mp_access_token?: string | null;
  mp_webhook_secret?: string | null;
  meta_hubi_faturamento?: number;
  meta_hubi_vendas?: number;
  meta_hubi_conversao_percentual?: number;
  meta_hubi_max_nao_renovados?: number;
  meta_hubi_lojas_ativas?: number;
  meta_hubi_receita_whatsapp?: number;
  atualizado_em?: string;
  atualizado_por?: string | null;
}

export interface CredenciaisPrivadasPlataforma {
  id: number;
  // Produção
  mp_prod_public_key?: string | null;
  mp_prod_access_token?: string | null;
  mp_prod_webhook_secret?: string | null;
  ml_prod_client_id?: string | null;
  ml_prod_client_secret?: string | null;
  shopee_prod_partner_id?: string | null;
  shopee_prod_partner_key?: string | null;
  // Sandbox / Homologação
  mp_sandbox_public_key?: string | null;
  mp_sandbox_access_token?: string | null;
  mp_sandbox_webhook_secret?: string | null;
  ml_sandbox_client_id?: string | null;
  ml_sandbox_client_secret?: string | null;
  shopee_sandbox_partner_id?: string | null;
  shopee_sandbox_partner_key?: string | null;
  uber_sandbox_client_id?: string | null;
  uber_sandbox_client_secret?: string | null;
  uber_sandbox_customer_id?: string | null;
  melhor_envio_sandbox_token?: string | null;
  atualizado_em?: string;
  atualizado_por?: string | null;
}

export type TipoTransacaoWhatsappWallet =
  | 'bonus_inicial'
  | 'recarga_pix'
  | 'consumo_disparo'
  | 'expiracao_bonus'
  | 'estorno';

export type EventoGatilhoWhatsapp =
  | 'pedido_confirmado'
  | 'liberacao_pagamento_pesagem'
  | 'status_andamento_pedido'
  | 'pedido_pronto_retirada'
  | 'despacho_e_rastreio'
  | 'pedido_entregue_concluido'
  | 'comprovante_recibo_venda'
  | 'comprovante_fiado_caderneta'
  | 'recibo_venda'
  | 'status_pedido'
  | 'rastreio_despacho'
  | 'cobranca_caderneta'
  | 'comprovante_caderneta'
  | 'cobranca_fiado'
  | 'recarga_carteira_pix'
  | 'expiracao_trial_7d'
  | 'agendamento_criado'
  | 'lembrete_agendamento'
  | 'remanejamento_agenda'
  | 'escalonamento_equipe_gerencia'
  | 'agenda_combo_confirmada'
  | 'lembrete_vencimento_caderneta'
  | 'lembrete_vencimento_fiado';

export type StatusPagamentoWhatsappWallet = 'pendente' | 'concluido' | 'cancelado';

export interface LojaWhatsappTransacao {
  id: string;
  loja_id: string;
  usuario_id?: string | null;
  pedido_id?: string | null;
  cliente_id?: string | null;
  tipo: TipoTransacaoWhatsappWallet;
  evento_gatilho?: EventoGatilhoWhatsapp | string | null;
  valor: number;
  saldo_anterior: number;
  saldo_posterior: number;
  mp_payment_id?: string | null;
  status_pagamento: StatusPagamentoWhatsappWallet;
  descricao: string;
  criado_em: string;
}

export interface Organizacao {
  id: string;
  nome: string;
  dono_usuario_id?: string | null;
  email_principal?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface HubiAssinaturaPagamento {
  id: string;
  loja_id: string;
  organizacao_id: string;
  mp_preference_id: string;
  mp_payment_id?: string | null;
  mp_collection_id?: string | null;
  status_pagamento: 'pendente' | 'approved' | 'in_process' | 'rejected' | 'cancelled' | 'refunded';
  meio_pagamento?: string | null;
  bandeira_metodo?: string | null;
  valor_total: number;
  valor_mensal_referencia: number;
  parcelas: number;
  ciclo_meses: number;
  periodo_inicio_em?: string | null;
  periodo_fim_em?: string | null;
  link_checkout?: string | null;
  aprovado_em?: string | null;
  observacoes_admin?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface Loja {
  id: string;
  organizacao_id?: string | null;
  status_assinatura?: StatusAssinaturaLoja;
  trial_fim_em?: string;
  assinatura_fim_em?: string | null;
  mp_preference_id?: string | null;
  nome_fantasia: string;
  razao_social?: string | null;
  tipo_documento?: TipoDocumento | null;
  numero_documento?: string | null;
  telefone?: string | null;
  whatsapp: string;
  email: string;
  instagram?: string | null;
  endereco_logradouro?: string | null;
  endereco_numero?: string | null;
  endereco_complemento?: string | null;
  endereco_bairro?: string | null;
  endereco_cidade?: string | null;
  endereco_estado?: string | null;
  endereco_cep?: string | null;
  sobre_loja?: string | null;
  url_logo?: string | null;
  url_banner?: string | null;
  cor_primaria: string;
  moeda: string;
  slug_catalogo: string;
  aceita_pedidos_online: boolean;
  resumo_whatsapp: boolean;
  instrucoes_pos_pedido?: string | null;
  valor_minimo_pedido: number;
  tipo_plano: string;
  desconto_padrao_atacado_percentual?: number | null;
  tipo_minimo_padrao_atacado?: 'quantidade' | 'valor' | 'hibrido' | 'minimo_sku' | string | null;
  qtd_minima_padrao_atacado?: number | null;
  qtd_minima_sku_padrao_atacado?: number | null;
  valor_minimo_padrao_atacado?: number | null;
  desconto_padrao_autoatacado_percentual?: number | null;
  tipo_minimo_padrao_autoatacado?: 'quantidade' | 'valor' | 'hibrido' | 'minimo_sku' | string | null;
  qtd_minima_padrao_autoatacado?: number | null;
  qtd_minima_sku_padrao_autoatacado?: number | null;
  valor_minimo_padrao_autoatacado?: number | null;
  serper_api_key?: string | null;
  retirada_loja_ativa?: boolean;
  aceita_pagamento_na_entrega?: boolean;
  caderneta_ativa?: boolean;
  ciclo_padrao_caderneta?: CicloCaderneta | null;
  dia_vencimento_padrao_caderneta?: number;
  dia_semana_padrao_caderneta?: number | null;
  dia_vencimento_2_padrao_caderneta?: number | null;
  frete_gratis_ativo?: boolean;
  frete_gratis_valor_minimo?: number;
  status_em_separacao?: boolean;
  status_em_expedicao?: boolean;
  status_aguardando_envio?: boolean;
  status_enviado?: boolean;
  status_entregue?: boolean;
  status_pronto_para_retirar?: boolean;
  ia_whatsapp_ativa?: boolean;
  whatsapp_ia_receptiva_ativa?: boolean;
  pausar_ao_atingir_limite?: boolean;
  limite_mensal_alerta?: number;
  gemini_api_key?: string | null;
  meta_waba_id?: string | null;
  meta_phone_number_id?: string | null;
  meta_access_token?: string | null;
  meta_verify_token?: string | null;
  prompt_personalizado?: string | null;
  mensagem_pausa_humano?: string | null;
  whatsapp_auto_ativo?: boolean;
  wpp_auto_pedido_confirmado?: boolean;
  wpp_auto_pesagem_concluida?: boolean;
  wpp_auto_status_separacao?: boolean;
  wpp_auto_pronto_retirada?: boolean;
  wpp_auto_despacho_rastreio?: boolean;
  wpp_auto_pedido_entregue?: boolean;
  wpp_auto_recibo_venda?: boolean;
  wpp_auto_comprovante_fiado?: boolean;
  wpp_auto_agendamento_criado?: boolean;
  wpp_auto_lembrete_agendamento?: boolean;
  wpp_auto_remanejamento_agenda?: boolean;
  wpp_auto_agenda_combo_confirmada?: boolean;
  wpp_auto_vencimento_caderneta?: boolean;
  wpp_auto_vencimento_fiado?: boolean;
  antecedencia_lembrete_horas?: number;
  limite_remarcacoes_cliente?: number;
  antecedencia_minima_remarcacao_horas?: number;
  limite_horas_combo_dia?: number;
  whatsapp_saldo?: number;
  whatsapp_bonus_expira_em?: string | null;
  whatsapp_alerta_saldo_baixo?: number;
  modulo_fiscal_ativo?: boolean;
  fiscal_saldo?: number;
  fiscal_alerta_saldo_baixo?: number;
  inscricao_estadual?: string | null;
  regime_tributario?: string | null;
  certificado_digital_storage_path?: string | null;
  certificado_senha_criptografada?: string | null;
  certificado_validade?: string | null;
  csc_token_id?: string | null;
  csc_codigo?: string | null;
  serie_nfce?: number;
  ultimo_numero_nfce?: number;
  serie_nfe?: number;
  ultimo_numero_nfe?: number;
  aliquota_simples_padrao?: number;
  exigir_pesagem_previa_pagamento?: boolean;
  trabalha_com_agenda?: boolean;
  atendimento_domicilio_ativo?: boolean;
  taxa_padrao_domicilio?: number;
  abater_taxa_domicilio_ao_fechar?: boolean;
  modo_exibicao_catalogo?: ModoPaginaInicialCatalogo | null;
  catalogo_expandir_cores?: boolean | null;
  lp_titulo_hero?: string | null;
  lp_subtitulo_hero?: string | null;
  lp_sobre_titulo?: string | null;
  lp_sobre_texto?: string | null;
  lp_galeria_urls?: string[] | null;
  lp_mostrar_equipe?: boolean | null;
  tipos_venda?: {
    varejo?: boolean;
    atacado?: boolean;
    distribuidor?: boolean;
  } | null;
  configuracoes_extras?: ConfiguracoesExtrasLoja | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface RegrasPrecificacaoLoja {
  descontoAtacado: number;
  valorMinimoAtacado: number;
  qtdTotalMinimaAtacado: number;
  qtdMinimaSkuAtacado: number;
  tipoMinimoAtacado?: 'valor' | 'quantidade_total' | 'minimo_sku' | string;

  descontoAutoatacado: number;
  valorMinimoAutoatacado: number;
  qtdTotalMinimaAutoatacado: number;
  qtdMinimaSkuAutoatacado: number;
  tipoMinimoDistribuidor?: 'valor' | 'quantidade_total' | 'minimo_sku' | string;

  tiposVendaAtivos?: {
    varejo?: boolean;
    atacado?: boolean;
    distribuidor?: boolean;
  };
}


export interface UnidadeMedida {
  id: string;
  loja_id: string;
  sigla: string;
  nome: string;
  permite_fracionado: boolean;
  padrao?: boolean;
  criado_em?: string;
}

export interface MetricasUsuario {
  hoje_vendas: number;
  hoje_faturamento: number;
  ontem_vendas: number;
  ontem_faturamento: number;
  semana_vendas: number;
  semana_faturamento: number;
  mes_vendas: number;
  mes_faturamento: number;
  dias30_vendas: number;
  dias30_faturamento: number;
  percentual_participacao_30d: number;
}

export interface UsuarioLoja {
  id: string;
  loja_id: string;
  usuario_auth_id?: string | null;
  nome_completo: string;
  nome?: string;
  email: string;
  whatsapp_atendimento?: string | null;
  perfil: PerfilUsuario;
  pode_trocar_loja?: boolean;
  pode_uso_celular_pessoal?: boolean;
  pode_ver_transacoes_outros?: boolean;
  pode_dar_desconto?: boolean;
  pode_cadastrar_alterar_produtos?: boolean;
  pode_gerenciar_estoque?: boolean;
  pode_ativar_fiado?: boolean;
  pode_ver_preco_custo?: boolean;
  pode_exportar_relatorios?: boolean;
  pode_editar_vendas_passadas?: boolean;
  pode_abrir_fechar_caixa?: boolean;
  pode_gerenciar_agenda_equipe?: boolean;
  senha_hash?: string | null;
  ultimo_login?: string | null;
  ativo: boolean;
  presta_servicos?: boolean;
  especialidade_cargo?: string | null;
  url_foto?: string | null;
  mini_curriculo?: string | null;
  curriculo_aprovado?: boolean;
  tela_inicial?: 'dashboard' | 'pos' | 'pedidos' | 'vendas' | string;
  criado_em?: string;

  // Campos calculados para estatísticas
  faturamento_30d?: number;
  vendas_count_30d?: number;
  percentual_participacao_30d?: number;
  metricas?: MetricasUsuario;
}

export interface Categoria {
  id: string;
  loja_id: string;
  nome: string;
  descricao?: string | null;
  imagem_url?: string | null;
  icone?: string | null;
  ordem_exibicao: number;
  ativo: boolean;
  categoria_pai_id?: string | null;
  subcategorias?: Categoria[];
  criado_em?: string;
}

export interface Fornecedor {
  id: string;
  loja_id: string;
  nome: string;
  pessoa_contato?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  numero_documento?: string | null;
  observacoes?: string | null;
  endereco?: string | null;
  ativo?: boolean;
  criado_em?: string;
}

export type TipoItem = 'produto' | 'servico';
export type ModoAtendimentoServico = 'individual' | 'equipe';
export type ModoTaxaDomicilio = 'padrao' | 'especifico' | 'gratis';

export interface Produto {
  id: string;
  loja_id: string;
  categoria_id?: string | null;
  subcategoria_id?: string | null;
  sub_subcategoria_id?: string | null;
  categoria_nome?: string | null;
  subcategoria_nome?: string | null;
  sub_subcategoria_nome?: string | null;
  fornecedor_id?: string | null;
  nome: string;
  tipo_item?: TipoItem;
  requer_agendamento?: boolean;
  modo_atendimento?: ModoAtendimentoServico;
  permite_escalonamento_gerencia?: boolean;
  duracao_estimada_minutos?: number;
  dias_antecedencia_padrao?: number;
  requer_data_evento?: boolean;
  local_prestacao_servico?: LocalPrestacaoServico;
  taxa_deslocamento_domicilio?: number | null;
  abater_taxa_domicilio_ao_fechar?: boolean | null;
  codigo_interno?: string | null;
  codigo_barras?: string | null;
  descricao?: string | null;
  fotos_urls: string[];
  tipo_unidade: TipoUnidade;
  unidade_medida?: string | null;
  permite_fracionado?: boolean;
  venda_por_peso?: boolean;
  codigo_balanca?: number | null;
  preco_custo: number;
  preco_venda_varejo: number;
  preco_venda_atacado?: number | null;
  tipo_minimo_atacado?: 'quantidade' | 'valor' | 'minimo_sku' | string | null;
  qtd_minima_atacado: number;
  valor_minimo_atacado?: number | null;
  preco_venda_autoatacado?: number | null;
  tipo_minimo_autoatacado?: 'quantidade' | 'valor' | 'minimo_sku' | string | null;
  qtd_minima_autoatacado: number;
  valor_minimo_autoatacado?: number | null;
  preco_promocional?: number | null;
  promocao_ativa: boolean;
  quantidade_estoque: number;
  estoque_minimo_alerta: number;
  tem_variacoes: boolean;
  rotulo_variacao_1?: string | null;
  rotulo_variacao_2?: string | null;
  eh_combo: boolean;
  exclusivo_combo?: boolean;
  data_validade?: string | null;
  exibir_catalogo: boolean;
  destaque: boolean;
  cor_etiqueta?: string | null;
  ativo: boolean;
  permite_estoque_negativo?: boolean;
  peso_kg?: number | null;
  altura_cm?: number | null;
  largura_cm?: number | null;
  comprimento_cm?: number | null;
  ncm?: string | null;
  cest?: string | null;
  origem_mercadoria?: number;
  cfop_padrao?: string | null;
  csosn_padrao?: string | null;
  unidade_tributavel?: string | null;
  criado_em?: string;
  atualizado_em?: string;
  variacoes?: VariacaoProduto[];
  categoria?: Categoria | null;
  subcategoria?: Categoria | null;
  sub_subcategoria?: Categoria | null;
}

export interface VariacaoProduto {
  id: string;
  loja_id: string;
  produto_id: string;
  valor_variacao_1: string;
  valor_variacao_2?: string | null;
  combinacao_nome?: string | null;
  sku?: string | null;
  codigo_barras?: string | null;
  imagem_url?: string | null;
  imagens_urls?: string[] | null;
  preco_custo?: number | null;
  preco_venda_varejo: number;
  preco_venda_atacado?: number | null;
  preco_venda_autoatacado?: number | null;
  preco_promocional?: number | null;
  quantidade_estoque: number;
  estoque_minimo_alerta: number;
  permite_estoque_negativo?: boolean;
  ativo: boolean;
  criado_em?: string;
}

export interface ItemCombo {
  id: string;
  loja_id: string;
  produto_combo_id: string;
  produto_filho_id: string;
  variacao_filho_id?: string | null;
  quantidade: number;
  ordem?: number;
  offset_minutos?: number;
  duracao_override_minutos?: number | null;
  dias_antecedencia?: number;
  criado_em?: string;
  produto_filho?: Produto;
  variacao_filho?: VariacaoProduto | null;
  profissionais_herdados?: UsuarioLoja[];
}

export interface ItemComboInput {
  produto_filho_id: string;
  variacao_filho_id?: string | null;
  quantidade: number;
  ordem: number;
  offset_minutos: number;
  duracao_override_minutos?: number | null;
  dias_antecedencia?: number;
}

export interface Cliente {
  id: string;
  loja_id: string;
  nome: string;
  telefone?: string | null;
  telefone_is_whatsapp?: boolean;
  telefone2?: string | null;
  telefone2_is_whatsapp?: boolean;
  whatsapp?: string | null;
  email?: string | null;
  numero_documento?: string | null;
  tipo_documento?: TipoDocumento | string | null;
  inscricao_estadual?: string | null;
  indicador_ie?: number;
  tabela_preco_padrao: TabelaPreco;
  endereco_cep?: string | null;
  endereco_logradouro?: string | null;
  endereco_numero?: string | null;
  endereco_complemento?: string | null;
  endereco_bairro?: string | null;
  endereco_cidade?: string | null;
  endereco_estado?: string | null;
  endereco_principal?: string | null;
  endereco_secundario?: string | null;
  cep?: string | null;
  rua?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  saldo_devedor_fiado: number;
  limite_credito: number;
  saldo_credito?: number;
  permite_fiado: boolean;
  permite_caderneta?: boolean;
  limite_caderneta?: number;
  saldo_devedor_caderneta?: number;
  ciclo_caderneta?: CicloCaderneta | null;
  dia_vencimento_caderneta?: number | null;
  dia_semana_caderneta?: number | null;
  dia_vencimento_2_caderneta?: number | null;
  data_aniversario?: string | null;
  observacoes?: string | null;
  senha_hash?: string | null;
  auth_uid?: string | null;
  whatsapp_ultima_interacao_cliente_em?: string | null;
  criado_em?: string;
}

export interface ClienteFavorito {
  id: string;
  cliente_id: string;
  produto_id: string;
  loja_id: string;
  criado_em?: string;
  produto?: Produto;
}

export interface ClienteNotificacao {
  id: string;
  cliente_id: string;
  loja_id: string;
  titulo: string;
  mensagem: string;
  lida: boolean;
  link_acao?: string | null;
  criado_em?: string;
}

export interface ClienteCarrinhoItem {
  id: string;
  cliente_id: string;
  loja_id: string;
  produto_id: string;
  variacao_id?: string | null;
  quantidade: number;
  criado_em?: string;
  atualizado_em?: string;
}

export interface MovimentacaoSaldoCliente {
  id: string;
  loja_id: string;
  cliente_id: string;
  tipo: 'adicionar' | 'subtrair' | 'ajuste' | 'credito' | 'debito' | 'recarga' | string;
  valor: number;
  saldo_anterior: number;
  saldo_posterior: number;
  observacao?: string | null;
  descricao?: string | null;
  usuario_id?: string | null;
  criado_em?: string;
}

export interface FormaPagamento {
  id: string;
  loja_id: string;
  nome: string;
  tipo: TipoPagamento;
  taxa_percentual: number;
  taxa_fixa: number;
  maximo_parcelas: number;
  prazo_dias?: number | null;
  ativo: boolean;
  exibir_catalogo: boolean;
  descricao?: string | null;
  criado_em?: string;
}

export * from './types/shipping';

export interface Pedido {
  id: string;
  loja_id: string;
  numero_pedido: number;
  cliente_id?: string | null;
  vendedor_id?: string | null;
  origem: OrigemVenda;
  tabela_preco_aplicada: TabelaPreco;
  status: StatusPedido;
  status_pagamento?: StatusPagamento;
  estoque_baixado?: boolean;
  subtotal: number;
  subtotal_produtos?: number;
  valor_desconto: number;
  desconto_percentual?: number | null;
  valor_frete: number;
  valor_taxa_domicilio?: number;
  levar_produto_no_atendimento?: boolean;
  valor_total: number;
  valor_pago: number;
  saldo_devedor: number;
  fiado_quitado: boolean;
  eh_venda_caderneta?: boolean;
  ciclo_referencia_caderneta?: string | null;
  endereco_entrega?: string | null;
  observacoes?: string | null;
  metadados?: Record<string, any> | string | null;
  data_venda: string;
  data_pagamento?: string | null;
  data_vencimento_fiado?: string | null;
  forma_entrega_id?: string | null;
  forma_entrega?: FormaEntrega | null;
  atualizado_por?: string | null;
  atualizado_por_usuario?: UsuarioLoja | null;
  cliente_nome_avulso?: string | null;
  cliente_telefone_avulso?: string | null;
  cliente_documento_avulso?: string | null;
  cliente_email_avulso?: string | null;
  data_entrega_agendada?: string | null;
  motivo_cancelamento?: string | null;
  expira_em?: string | null;
  whatsapp_sessao_id?: string | null;
  criado_em?: string;
  atualizado_em?: string;
  ml_order_id?: number | null;
  ml_pack_id?: number | null;
  ml_shipment_id?: number | null;
  ml_logistic_type?: string | null;
  ml_etiqueta_impressa?: boolean;
  ml_etiqueta_impressa_em?: string | null;
  cupom_id?: string | null;
  cupom_codigo?: string | null;
  desconto_cupom?: number | null;
  valor_desconto_cupom?: number | null;
  troco_para?: number | null;
  forma_pagamento_catalogo?: string | null;
  comprovante_pagamento_url?: string | null;
  comprovante_enviado_em?: string | null;
  cliente?: Cliente | null;
  vendedor?: UsuarioLoja | null;
  itens?: ItemPedido[];
  itens_pedido?: ItemPedido[];
  agendamentos?: AgendamentoServico[];
  pagamentos?: PagamentoPedido[];
  pagamentos_previstos?: PedidoPagamentoPrevisto[];
  historico?: HistoricoPedido[];
  pedido_entrega?: PedidoEntrega | null;
  codigo_rastreio?: string | null;
  link_rastreio?: string | null;
  entregador_nome?: string | null;
  contato_entregador?: string | null;
  pin_entrega?: string | null;
  nome_app?: string | null;
  servico_correios?: string | null;
  nome_transportadora?: string | null;
  tipo_operacao?: TipoOperacaoEnvio | string | null;
  despachado_em?: string | null;
  despachado_por?: string | null;
}

export interface PedidoPagamentoPrevisto {
  id?: string;
  loja_id: string;
  pedido_id: string;
  forma_pagamento_id?: string | null;
  forma_tipo: string;
  forma_nome: string;
  valor: number;
  valor_entregue?: number | null;
  parcelas: number;
  criado_em?: string;
}

export interface HistoricoPedido {
  id: string;
  loja_id: string;
  pedido_id: string;
  usuario_id?: string | null;
  tipo_evento: 'status_alterado' | 'pedido_editado' | 'edicao_pdv' | 'criacao' | 'pagamento_recebido' | 'cancelado';
  status_anterior?: string | null;
  status_novo?: string | null;
  descricao?: string | null;
  detalhes?: Record<string, any> | null;
  criado_em: string;
  usuario?: UsuarioLoja | null;
}

export interface ItemPedido {
  id: string;
  loja_id: string;
  pedido_id: string;
  produto_id: string;
  variacao_id?: string | null;
  tipo_item?: 'produto' | 'servico' | string | null;
  tabela_preco_utilizada: TabelaPreco;
  nome_produto: string;
  rotulo_variacao?: string | null;
  preco_custo_unitario: number;
  preco_venda_unitario: number;
  preco_unitario?: number;
  unidade_medida?: string | null;
  tipo_unidade?: string | null;
  peso_solicitado_kg?: number | null;
  peso_real_kg?: number | null;
  quantidade_solicitada?: number | null;
  quantidade: number;
  subtotal: number;
  codigo_barras?: string | null;
  observacoes?: string | null;
  criado_em?: string;
  produto?: Produto | null;
}

export interface PagamentoPedido {
  id: string;
  loja_id: string;
  pedido_id: string;
  forma_pagamento_id: string;
  valor: number;
  parcelas: number;
  valor_taxa: number;
  valor_liquido: number;
  data_pagamento: string;
  eh_pagamento_fiado: boolean;
  eh_pagamento_caderneta?: boolean;
  criado_em?: string;
  forma_pagamento?: FormaPagamento | null;
}

export interface TransacaoFinanceira {
  id: string;
  loja_id: string;
  tipo: TipoTransacao;
  categoria: string;
  descricao: string;
  valor: number;
  data_vencimento: string;
  data_pagamento?: string | null;
  status: StatusTransacao;
  eh_recorrente: boolean;
  frequencia_recorrencia?: FrequenciaRecorrencia | null;
  dia_vencimento_recorrencia?: number | null;
  pedido_id?: string | null;
  fornecedor_id?: string | null;
  forma_pagamento?: string | null;
  origem_receita?: string | null;
  observacoes?: string | null;
  tipo_recorrencia?: 'gasto_fixo' | 'parcelas' | string | null;
  parcelas_total?: number | null;
  parcela_numero?: number | null;
  caixa_id?: string | null;
  criado_em?: string;
  atualizado_em?: string;
  fornecedor?: Fornecedor | null;
}

export interface Caixa {
  id: string;
  loja_id: string;
  usuario_id: string;
  data_abertura: string;
  data_fechamento?: string | null;
  saldo_inicial: number;
  saldo_final_declarado?: number | null;
  saldo_final_calculado?: number | null;
  diferenca_quebra?: number | null;
  status: StatusCaixa;
  observacoes?: string | null;
  turno?: string | null;
  numero_caixa?: string | number | null;
  total_vendas_dinheiro?: number | null;
  total_vendas_pix?: number | null;
  total_vendas_debito?: number | null;
  total_vendas_credito?: number | null;
  total_suprimentos?: number | null;
  total_sangrias?: number | null;
  total_despesas_caixa?: number | null;
  usuario?: UsuarioLoja | null;
}

export interface CaixaMovimentacao {
  id: string;
  caixa_id: string;
  loja_id: string;
  usuario_id?: string | null;
  tipo: 'abertura' | 'venda' | 'sangria' | 'suprimento' | 'despesa' | 'fechamento';
  forma_pagamento?: string | null;
  valor: number;
  descricao?: string | null;
  observacao?: string | null;
  criado_em?: string;
  usuario?: UsuarioLoja | null;
}

export type TipoCupom = 'desconto_fixo' | 'desconto_percentual' | 'frete_gratis';

export type TipoLancamentoCaderneta = 'compra' | 'pagamento' | 'estorno' | 'ajuste';
export type StatusConferenciaCaderneta = 'pendente_conferencia' | 'confirmado' | 'recusado';

export interface CadernetaLancamento {
  id: string;
  loja_id: string;
  cliente_id: string;
  pedido_id?: string | null;
  pagamento_pedido_id?: string | null;
  forma_pagamento_id?: string | null;
  usuario_id?: string | null;
  tipo_lancamento: TipoLancamentoCaderneta;
  valor: number;
  saldo_anterior: number;
  saldo_posterior: number;
  ciclo_referencia: string;
  data_vencimento_ciclo: string;
  descricao: string;
  observacoes?: string | null;
  status_conferencia?: StatusConferenciaCaderneta | null;
  comprovante_url?: string | null;
  metodo_pagamento_solicitado?: string | null;
  confirmado_em?: string | null;
  confirmado_por?: string | null;
  criado_em?: string;
  pedido?: Pedido | null;
  forma_pagamento?: FormaPagamento | null;
}

export interface Cupom {
  id: string;
  loja_id: string;
  codigo: string;
  tipo: TipoCupom;
  valor: number;
  valor_minimo_carrinho: number;
  tem_valor_minimo: boolean;
  ativo: boolean;
  usos_count: number;
  limite_usos?: number | null;
  data_inicio?: string | null;
  data_fim?: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

// ==============================================================================
// MÓDULO DE CONTROLE DE CAIXA (SESSÕES TRANSACIONAIS)
// ==============================================================================
export type StatusSessaoCaixa = 'ABERTO' | 'FECHADO';
export type TipoMovimentacaoCaixa = 'VENDA' | 'SUPRIMENTO' | 'SANGRIA' | 'DESPESA';
export type MetodoPagamentoCaixa = 'DINHEIRO' | 'PIX' | 'CARTAO_CREDITO' | 'CARTAO_DEBITO' | 'OUTROS';

export interface DeclaradoPorMetodo {
  dinheiro?: number;
  pix?: number;
  cartao_credito?: number;
  cartao_debito?: number;
  outros?: number;
  [key: string]: number | undefined;
}

export interface SessaoCaixa {
  id: string;
  loja_id: string;
  terminal_id: string;
  aberto_por_usuario_id: string;
  fechado_por_usuario_id?: string | null;
  aberto_em: string;
  fechado_em?: string | null;
  fundo_inicial: number;
  status: StatusSessaoCaixa;
  total_entradas_sistema: number;
  total_saidas_sistema: number;
  saldo_esperado_dinheiro: number;
  saldo_declarado_dinheiro?: number | null;
  diferenca_dinheiro?: number | null;
  declarado_por_metodo?: DeclaradoPorMetodo | null;
  observacoes_fechamento?: string | null;
  created_at?: string;

  // Aliases e estatísticas consolidadas para relatórios e listagem rápida
  faturamento_total?: number;
  fundo_troco_inicial?: number;
  saldo_dinheiro_calculado?: number;
  saldo_dinheiro_declarado?: number | null;
  total_vendas_dinheiro?: number;
  total_vendas_pix?: number;
  total_vendas_debito?: number;
  total_vendas_credito?: number;
  total_vendas_outros?: number;
  total_suprimentos?: number;
  total_sangrias?: number;
  total_despesas?: number;

  // Relacionamentos expandidos
  aberto_por?: UsuarioLoja | null;
  fechado_por?: UsuarioLoja | null;
  usuario_abertura?: UsuarioLoja | null;
  usuario_fechamento?: UsuarioLoja | null;
  movimentacoes?: MovimentacaoCaixa[];
}

export interface MovimentacaoCaixa {
  id: string;
  loja_id: string;
  sessao_caixa_id: string;
  pedido_id?: string | null;
  tipo: TipoMovimentacaoCaixa;
  metodo_pagamento: MetodoPagamentoCaixa;
  valor: number;
  descricao?: string | null;
  criado_por_usuario_id: string;
  criado_em: string;

  // Relacionamentos expandidos
  criado_por?: UsuarioLoja | null;
  usuario?: UsuarioLoja | null;
  pedido?: Pedido | null;
}

export interface TotaisPorMetodoResumo {
  dinheiro: number;
  pix: number;
  cartao_credito: number;
  cartao_debito: number;
  outros: number;
}

export interface QtdVendasPorMetodoResumo {
  dinheiro: number;
  pix: number;
  cartao_credito: number;
  cartao_debito: number;
  outros: number;
}

export type TipoMovimentacaoEstoque = 'saida_venda' | 'entrada_estorno_cancelamento' | 'entrada_compra' | 'baixa_perda' | 'ajuste_inventario';

export interface MovimentacaoEstoque {
  id: string;
  loja_id: string;
  produto_id: string;
  variacao_id?: string | null;
  pedido_id?: string | null;
  usuario_id?: string | null;
  tipo_movimentacao: TipoMovimentacaoEstoque;
  quantidade: number;
  saldo_anterior?: number | null;
  saldo_posterior?: number | null;
  motivo?: string | null;
  criado_em?: string;
}

export interface ResumoSessaoCaixa {
  sessao: SessaoCaixa;
  fundoInicial: number;
  totalVendasDinheiro: number;
  totalVendasPix: number;
  totalVendasCredito: number;
  totalVendasDebito: number;
  totalVendasOutros: number;
  totalVendasGeral: number;
  faturamentoTotalVendas: number;
  totalSuprimentos: number;
  totalSangrias: number;
  totalDespesas: number;
  saldoEsperadoDinheiro: number;
  duracaoHoras: number;
  duracaoFormatada: string;
  duracaoTexto: string;
  abertoHaMaisDe24h: boolean;
  contagemMovimentacoes: number;
  totaisPorMetodo: TotaisPorMetodoResumo;
  qtdVendasPorMetodo: QtdVendasPorMetodoResumo;
}

export interface LojaMetas {
  id: string;
  loja_id: string;
  meta_faturamento: number;
  meta_pedidos: number;
  meta_lucro_liquido: number;
  meta_ticket_medio: number;
  meta_despesas_maximas?: number;
  meta_despesas?: number;
  meta_inadimplencia_maxima: number;
  meta_giro_estoque: number;
  meta_saude_estoque_max_ruptura?: number;
  criado_em?: string;
  atualizado_em?: string;
}

export interface MetricasCockpit {
  faturamento: number;
  pedidos: number;
  ticket_medio: number;
  lucro_liquido: number;
  inadimplencia: number;
  giro_estoque: number;
  saude_estoque?: number;
  saude_estoque_fase?: 'fase1' | 'fase2';
  saude_estoque_itens_risco?: number;
  saude_estoque_itens_total?: number;
  saude_estoque_tag?: string;
  cmv?: number;
  despesas?: number;
  taxas_gateways?: number;
}

export interface SistemaLog {
  id: string;
  loja_id?: string | null;
  organizacao_id?: string | null;
  usuario_id?: string | null;
  nivel: 'ERROR' | 'WARN' | 'FATAL' | 'INFO';
  origem: string;
  contexto: string;
  mensagem: string;
  codigo_erro?: string | null;
  stack_trace?: string | null;
  rota_url?: string | null;
  dispositivo_info?: string | null;
  criado_em?: string;
}

export * from './types/gdm';
export * from './types/agendamento';



