// Serviço de Frontend: src/services/mercadoLivreService.ts
// Gerencia a comunicação da camada React com as Edge Functions e tabelas do Mercado Livre
// Governança: supabase-rls-guard (filtro estrito por loja_id) e pii-leak-detector

import { supabase, supabaseFunctionsBaseUrl } from '../lib/supabase';
import { logger } from './loggerService';
import { validarGtinGs1 } from '../utils/gdmMercadoLivreMapper';

export interface MarketplaceContaLoja {
  id: string;
  loja_id: string;
  provedor: 'mercadolivre';
  ml_user_id: number;
  ml_nickname: string;
  ml_site_id: string;
  token_expira_em: string;
  status_conexao: 'conectado' | 'expirado' | 'erro_autenticacao' | 'desconectado';
  sincronizar_estoque_automatico: boolean;
  importar_pedidos_automatico: boolean;
  taxa_comissao_padrao_percentual: number;
  taxa_fixa_padrao: number;
  ultima_sincronizacao_em?: string | null;
  ultimo_erro_mensagem?: string | null;
  criado_em: string;
  atualizado_em: string;
}

export interface MarketplaceAnuncioItem {
  id: string;
  loja_id: string;
  conta_id: string;
  produto_id: string;
  variacao_id?: string | null;
  ml_item_id: string;
  ml_variation_id?: number | null;
  ml_category_id?: string | null;
  ml_listing_type_id: string;
  titulo_anuncio: string;
  preco_anuncio: number;
  margem_sobrepreco_percentual: number;
  estoque_ultimo_enviado: number;
  status_anuncio: 'active' | 'paused' | 'closed' | 'under_review' | 'erro_sincronia';
  permalink?: string | null;
  sincronizacao_ativa: boolean;
  ultima_sincronizacao_estoque_em?: string | null;
  ultimo_erro_sincronizacao?: string | null;
}

export interface MlAtributoValorOpcao {
  id: string;
  name: string;
}

export interface MlAtributoObrigatorioCategoria {
  id: string;
  name: string;
  value_type: string;
  default_unit?: string | null;
  hint?: string | null;
  values: MlAtributoValorOpcao[];
}

export interface MlSugestaoCategoria {
  category_id: string;
  category_name: string;
  domain_name: string;
}

export interface MlConsultaCategoriaResultado {
  sucesso: boolean;
  categoria: {
    id: string;
    name: string;
    caminho_completo: string;
    path_from_root: Array<{ id: string; name: string }>;
    eh_folha: boolean;
    permite_anuncio: boolean;
  };
  sugestoes: MlSugestaoCategoria[];
  atributos_obrigatorios: MlAtributoObrigatorioCategoria[];
}

/**
 * Helper para obter a sessão JWT válida do usuário autenticado.
 * Tenta refreshSession() caso a sessão inicial esteja nula ou expirada.
 */
async function obterSessaoValida() {
  const { data: { session: sessaoInicial } } = await supabase.auth.getSession();
  if (sessaoInicial?.access_token) {
    return sessaoInicial;
  }

  // Tenta renovar a sessão persistida no storage local
  try {
    const { data: { session: sessaoRenovada } } = await supabase.auth.refreshSession();
    if (sessaoRenovada?.access_token) {
      return sessaoRenovada;
    }
  } catch (err) {
    console.warn('[mercadoLivreService] Tentativa de renovar sessão falhou:', err);
  }

  throw new Error('Sessão não identificada. Por favor, atualize a página (F5) ou faça login novamente para continuar.');
}

/**
 * Extrai a mensagem de erro detalhada retornada pela Edge Function ou pela API do Mercado Livre.
 * Quando o status HTTP é de erro (ex: 400), o Supabase client armazena a Response no campo `error.context`.
 */
async function extrairMensagemErroEdgeFunction(error: unknown, data?: any): Promise<string> {
  if (data) {
    if (typeof data.error === 'string' && data.error.trim()) return data.error;
    if (typeof data.message === 'string' && data.message.trim()) return data.message;
    if (Array.isArray(data.cause) && data.cause.length > 0) {
      const causas = data.cause
        .map((c: any) => (typeof c === 'string' ? c : c?.message || c?.code || ''))
        .filter(Boolean)
        .join('; ');
      if (causas) return `Erro ML: ${causas}`;
    }
  }

  if (error && typeof error === 'object') {
    const errObj = error as any;
    if (errObj.context && typeof errObj.context.json === 'function') {
      try {
        const body = await errObj.context.json();
        if (body) {
          if (typeof body.error === 'string' && body.error.trim()) return body.error;
          if (typeof body.message === 'string' && body.message.trim()) return body.message;
          if (Array.isArray(body.cause) && body.cause.length > 0) {
            const causas = body.cause
              .map((c: any) => (typeof c === 'string' ? c : c?.message || c?.code || ''))
              .filter(Boolean)
              .join('; ');
            if (causas) return `Erro ML: ${causas}`;
          }
          if (typeof body === 'string' && body.trim()) return body;
        }
      } catch {
        try {
          const texto = await errObj.context.text();
          if (texto && texto.trim()) return texto;
        } catch {
          // Ignora falha de leitura
        }
      }
    }

    if (typeof errObj.message === 'string' && errObj.message.trim() && !errObj.message.includes('non-2xx status code')) {
      return errObj.message;
    }
  }

  return 'Falha na comunicação com o Mercado Livre. Verifique a conexão da sua conta ou tente novamente.';
}

export const mercadoLivreService = {
  /**
   * Obtém a conta conectada do Mercado Livre para a loja ativa
   */
  async obterConta(lojaId: string): Promise<MarketplaceContaLoja | null> {
    if (!lojaId) return null;

    const { data, error } = await supabase
      .from('marketplace_contas')
      .select('id, loja_id, provedor, ml_user_id, ml_nickname, ml_site_id, token_expira_em, status_conexao, sincronizar_estoque_automatico, importar_pedidos_automatico, taxa_comissao_padrao_percentual, taxa_fixa_padrao, ultima_sincronizacao_em, ultimo_erro_mensagem, criado_em, atualizado_em')
      .eq('loja_id', lojaId)
      .eq('provedor', 'mercadolivre')
      .maybeSingle();

    if (error) {
      logger.error('MercadoLivreService', 'buscar_conta_ml', error, { loja_id: lojaId });
      return null;
    }

    return (data as MarketplaceContaLoja) || null;
  },

  /**
   * Retorna a conta do Mercado Livre somente se estiver ativamente conectada (`status_conexao === 'conectado'`).
   */
  async buscarContaConectada(lojaId: string): Promise<MarketplaceContaLoja | null> {
    const conta = await this.obterConta(lojaId);
    if (!conta || conta.status_conexao !== 'conectado') {
      return null;
    }
    return conta;
  },

  /**
   * Solicita a URL oficial de consentimento OAuth 2.0 à Edge Function ml-oauth
   */
  async obterUrlAutorizacao(lojaId: string): Promise<string> {
    const session = await obterSessaoValida();

    const resposta = await fetch(`${supabaseFunctionsBaseUrl}/ml-oauth?action=authorize_url&loja_id=${lojaId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    });

    if (!resposta.ok) {
      const erroJson = await resposta.json().catch(() => ({}));
      throw new Error(erroJson.error || 'Falha ao gerar link de conexão do Mercado Livre.');
    }

    const resJson = await resposta.json();
    if (!resJson?.url) {
      throw new Error('URL de autorização não retornada pelo servidor.');
    }

    return resJson.url;
  },

  /**
   * Finaliza o fluxo OAuth trocando o authorization code recebido na URL de retorno
   */
  async processarCallbackCodigo(code: string, state: string): Promise<MarketplaceContaLoja> {
    const session = await obterSessaoValida().catch(() => null);
    const { data, error } = await supabase.functions.invoke('ml-oauth', {
      body: { code, state },
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : undefined,
    });

    if (error || !data?.sucesso) {
      throw new Error(data?.error || error?.message || 'Falha ao autorizar conexão com o Mercado Livre.');
    }

    return data.conta as MarketplaceContaLoja;
  },

  /**
   * Desconecta a conta do Mercado Livre da loja ativa
   */
  async desconectarConta(lojaId: string): Promise<void> {
    const session = await obterSessaoValida().catch(() => null);
    const { data, error } = await supabase.functions.invoke('ml-oauth', {
      body: { action: 'disconnect', loja_id: lojaId },
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : undefined,
    });

    if (error || !data?.sucesso) {
      // Fallback direto via Supabase Client caso a Edge Function não esteja disponível
      const { error: erroUpdate } = await supabase
        .from('marketplace_contas')
        .update({
          status_conexao: 'desconectado',
          ultimo_erro_mensagem: 'Desconectado manualmente pelo usuário.',
        })
        .eq('loja_id', lojaId)
        .eq('provedor', 'mercadolivre');

      if (erroUpdate) {
        throw new Error('Não foi possível desconectar a conta. Tente novamente.');
      }
    }
  },

  /**
   * Atualiza as configurações de sincronização da conta
   */
  async salvarConfiguracoes(
    lojaId: string,
    params: {
      sincronizar_estoque_automatico?: boolean;
      importar_pedidos_automatico?: boolean;
      taxa_comissao_padrao_percentual?: number;
      taxa_fixa_padrao?: number;
    }
  ): Promise<void> {
    const { error } = await supabase
      .from('marketplace_contas')
      .update(params)
      .eq('loja_id', lojaId)
      .eq('provedor', 'mercadolivre');

    if (error) {
      throw new Error('Erro ao salvar preferências do Mercado Livre.');
    }
  },

  /**
   * Lista os anúncios vinculados aos produtos desta loja
   */
  async listarAnuncios(lojaId: string): Promise<MarketplaceAnuncioItem[]> {
    const { data, error } = await supabase
      .from('marketplace_anuncios')
      .select('*')
      .eq('loja_id', lojaId)
      .eq('plataforma', 'mercadolivre')
      .order('criado_em', { ascending: false });

    if (error) {
      logger.error('MercadoLivreService', 'listar_anuncios_ml', error, { loja_id: lojaId });
      return [];
    }

    return (data as MarketplaceAnuncioItem[]) || [];
  },

  /**
   * Vincula um anúncio existente do Mercado Livre via código MLB... ao produto do HUBI
   */
  async vincularAnuncioExistente(params: {
    lojaId: string;
    produtoId: string;
    variacaoId?: string | null;
    mlItemId: string;
  }): Promise<{
    sucesso: boolean;
    mensagem: string;
    permalink?: string;
    gtin_sincronizado?: string | null;
    anuncio?: any;
  }> {
    try {
      await supabase.auth.refreshSession();
    } catch (errSession) {
      console.warn('[mercadoLivreService] Aviso ao renovar sessão antes de vincular:', errSession);
    }

    const { data, error } = await supabase.functions.invoke('ml-estoque-sync', {
      body: {
        action: 'link_existing',
        loja_id: params.lojaId,
        produto_id: params.produtoId,
        variacao_id: params.variacaoId,
        ml_item_id: params.mlItemId,
      },
    });

    if (error || !data?.sucesso) {
      const msgErro = await extrairMensagemErroEdgeFunction(error, data);
      throw new Error(msgErro);
    }

    return data;
  },

  /**
   * Consulta a categoria predita no Mercado Livre e retorna seus atributos obrigatórios reais
   */
  async consultarCategoria(params: {
    lojaId: string;
    titulo?: string;
    categoryId?: string;
  }): Promise<MlConsultaCategoriaResultado> {
    await obterSessaoValida().catch((errSession) => {
      console.warn('[mercadoLivreService] Aviso ao validar sessão antes de consultar categoria:', errSession);
      return null;
    });

    const { data, error } = await supabase.functions.invoke('ml-estoque-sync', {
      body: {
        action: 'consultar_categoria',
        loja_id: params.lojaId,
        titulo: params.titulo,
        category_id: params.categoryId,
      },
    });

    if (error || !data?.sucesso) {
      const msgErro = await extrairMensagemErroEdgeFunction(error, data);
      throw new Error(msgErro);
    }

    return data as MlConsultaCategoriaResultado;
  },

  /**
   * Publica um novo anúncio no Mercado Livre a partir do payload GDM gerado
   */
  async criarAnuncio(params: {
    lojaId: string;
    produtoId: string;
    variacaoId?: string | null;
    payloadMl: any;
    margemSobrepreco?: number;
    marca?: string;
    modelo?: string;
    gtin?: string | null;
    semGtin?: boolean;
    categoryId?: string;
    atributosExtras?: Array<{ id: string; value_id?: string; value_name: string }>;
  }): Promise<{
    sucesso: boolean;
    mensagem: string;
    permalink?: string;
    gtin_sincronizado?: string | null;
    item: any;
  }> {
    try {
      await supabase.auth.refreshSession();
    } catch (errSession) {
      console.warn('[mercadoLivreService] Aviso ao renovar sessão antes de publicar:', errSession);
    }

    const gtinSomenteDigitos =
      !params.semGtin && typeof params.gtin === 'string'
        ? params.gtin.replace(/\D/g, '').trim()
        : '';
    const gtinValido = gtinSomenteDigitos && validarGtinGs1(gtinSomenteDigitos) ? gtinSomenteDigitos : '';

    const bodyEnvio = {
      action: 'create_listing',
      loja_id: params.lojaId,
      produto_id: params.produtoId,
      variacao_id: params.variacaoId,
      payload_ml: params.payloadMl,
      margem_sobrepreco: params.margemSobrepreco,
      marca: params.marca,
      modelo: params.modelo,
      gtin: gtinValido || null,
      sem_gtin: Boolean(params.semGtin || !gtinValido),
      category_id: params.categoryId,
      atributos_extras: params.atributosExtras,
    };

    console.log('[ML-DEBUG] Body enviado para ml-estoque-sync:', bodyEnvio);

    const { data, error } = await supabase.functions.invoke('ml-estoque-sync', {
      body: bodyEnvio,
    });

    let erroBodyJson: any = null;
    if (!data && error && typeof error === 'object') {
      const ctx = (error as any).context;
      if (ctx && typeof ctx.clone === 'function') {
        try {
          erroBodyJson = await ctx.clone().json();
        } catch {
          erroBodyJson = null;
        }
      }
    }

    const dadosResposta = data ?? erroBodyJson ?? null;
    console.log('[ML-DEBUG] Resposta ml-estoque-sync:', {
      data: dadosResposta,
      error: error ?? null,
      debug_ml: dadosResposta?.debug_ml ?? null,
    });

    if (error || !data?.sucesso) {
      const msgErro = await extrairMensagemErroEdgeFunction(error, dadosResposta);
      throw new Error(msgErro);
    }

    return data;
  },

  /**
   * Atualiza o código de barras (EAN/GTIN) no cadastro interno após validação GS1 e publicação bem-sucedida.
   */
  async sincronizarCodigoBarrasPosPublicacao(params: {
    lojaId: string;
    produtoId: string;
    variacaoId?: string | null;
    gtin: string;
    codigoBarrasAtualProduto?: string | null;
  }): Promise<void> {
    const gtinLimpo = String(params.gtin || '').replace(/\D/g, '').trim();
    if (!params.lojaId || !params.produtoId || !validarGtinGs1(gtinLimpo)) {
      return;
    }

    if (params.variacaoId) {
      await supabase
        .from('variacoes_produto')
        .update({ codigo_barras: gtinLimpo })
        .eq('id', params.variacaoId)
        .eq('loja_id', params.lojaId);
    }

    if (!params.variacaoId || (params.codigoBarrasAtualProduto || '').trim() !== gtinLimpo) {
      await supabase
        .from('produtos')
        .update({ codigo_barras: gtinLimpo })
        .eq('id', params.produtoId)
        .eq('loja_id', params.lojaId);
    }
  },

  /**
   * Reconcilia status, preço, permalink e exclusões dos anúncios vinculados diretamente com a API do Mercado Livre.
   */
  async sincronizarStatusAnuncios(lojaId: string): Promise<{
    sucesso: boolean;
    total_verificados: number;
    removidos: number;
    atualizados: number;
    ids_removidos: string[];
  }> {
    await obterSessaoValida().catch(() => null);

    const { data, error } = await supabase.functions.invoke('ml-estoque-sync', {
      body: {
        action: 'sync_listings_status',
        loja_id: lojaId,
      },
    });

    if (error || !data?.sucesso) {
      const msgErro = await extrairMensagemErroEdgeFunction(error, data);
      throw new Error(msgErro);
    }

    return {
      sucesso: true,
      total_verificados: Number(data.total_verificados || 0),
      removidos: Number(data.removidos || 0),
      atualizados: Number(data.atualizados || 0),
      ids_removidos: Array.isArray(data.ids_removidos) ? data.ids_removidos : [],
    };
  },

  /**
   * Remove manualmente o vínculo de um anúncio do Mercado Livre na loja ativa.
   */
  async desvincularAnuncio(params: {
    lojaId: string;
    anuncioId?: string;
    produtoId?: string;
    mlItemId?: string;
  }): Promise<void> {
    if (!params.lojaId) return;

    let query = supabase
      .from('marketplace_anuncios')
      .delete()
      .eq('loja_id', params.lojaId)
      .eq('plataforma', 'mercadolivre');

    if (params.anuncioId) {
      query = query.eq('id', params.anuncioId);
    } else if (params.produtoId && params.mlItemId) {
      query = query.eq('produto_id', params.produtoId).eq('ml_item_id', params.mlItemId);
    } else if (params.produtoId) {
      query = query.eq('produto_id', params.produtoId);
    } else if (params.mlItemId) {
      query = query.eq('ml_item_id', params.mlItemId);
    } else {
      return;
    }

    const { error } = await query;
    if (error) {
      throw new Error('Não foi possível desvincular o anúncio do Mercado Livre.');
    }
  },

  /**
   * Dispara a sincronização de estoque no Mercado Livre para um produto específico (assíncrono)
   */
  async sincronizarEstoqueProduto(lojaId: string, produtoId: string): Promise<void> {
    try {
      await supabase.functions.invoke('ml-estoque-sync', {
        body: {
          action: 'sync_inventory',
          loja_id: lojaId,
          produto_id: produtoId,
        },
      });
    } catch (err: any) {
      console.warn('[mercadoLivreService] Aviso ao disparar sincronização pós-venda:', err?.message);
    }
  },

  /**
   * Baixa a etiqueta oficial do Mercado Envios em PDF e abre em nova aba para impressão
   */
  async imprimirEtiquetaPedido(pedidoId: string): Promise<void> {
    const session = await obterSessaoValida();

    const resposta = await fetch(`${supabaseFunctionsBaseUrl}/ml-etiquetas?pedido_id=${pedidoId}&formato=pdf`, {
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    });

    if (!resposta.ok) {
      const erroJson = await resposta.json().catch(() => ({}));
      throw new Error(erroJson.error || 'Falha ao obter etiqueta do Mercado Envios.');
    }

    const blob = await resposta.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    window.open(blobUrl, '_blank');
  },
};
