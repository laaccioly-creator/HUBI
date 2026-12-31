// Serviço de Frontend para Gestão e Conexão do Atendimento WhatsApp IA (BYOK + Meta Cloud API)
import { supabase } from '../lib/supabase';
import { logger } from './loggerService';
import { ConsumoWhatsApp, WhatsAppConfigForm } from '../types/whatsapp';
import { configuracoesPlataformaService } from './configuracoesPlataformaService';
import { obterAnoMesLocalYYYYMM } from '../utils/dateTime';

import {
  testarChaveGemini,
  MODELOS_FALLBACK_CONTINGENCIA
} from './geminiClient';

// Modelos oficiais suportados pela Google REST API para o WhatsApp IA (contingência e referência)
export const MODELOS_WHATSAPP_GEMINI = MODELOS_FALLBACK_CONTINGENCIA;

/**
 * Testa a chave de API do Google Gemini informada pelo lojista (BYOK).
 * Utiliza o cliente centralizado com rota oficial de listagem de modelos sem gastar cota de geração.
 */
export const testarConexaoGemini = async (apiKey: string): Promise<{ sucesso: boolean; mensagem: string; modelo?: string }> => {
  return await testarChaveGemini(apiKey);
};

/**
 * Testa a conectividade com a Meta Graph API utilizando o Phone Number ID e Access Token
 */
export const testarConexaoMeta = async (
  metaPhoneNumberId: string,
  metaAccessToken: string
): Promise<{ sucesso: boolean; mensagem: string }> => {
  const phoneId = (metaPhoneNumberId || '').trim();
  const token = (metaAccessToken || '').trim();

  if (!phoneId || !token) {
    return { sucesso: false, mensagem: 'Preencha o Phone Number ID e o Token de Acesso da Meta.' };
  }

  try {
    const url = `https://graph.facebook.com/v21.0/${phoneId}?fields=verified_name,code_verification_status,display_phone_number`;
    const resposta = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    const dados = await resposta.json().catch(() => ({}));

    if (resposta.ok && dados.id) {
      const nomeExibicao = dados.verified_name || dados.display_phone_number || phoneId;
      return {
        sucesso: true,
        mensagem: `Conexão com a Meta realizada com sucesso! Número vinculado: ${nomeExibicao}`
      };
    }

    const mensagemErro = dados.error?.message || 'Falha na validação das credenciais da Meta Cloud API.';
    return { sucesso: false, mensagem: mensagemErro };
  } catch (error: any) {
    return { sucesso: false, mensagem: 'Erro de rede ao comunicar com os servidores da Meta.' };
  }
};

/**
 * Testa o Phone Number ID na Graph API da Meta utilizando o token da loja
 * ou, se vazio, o token global configurado em `configuracoes_plataforma`.
 */
export const testarConexaoMetaComFallbackGlobal = async (
  metaPhoneNumberId: string,
  metaAccessTokenLoja?: string
): Promise<{ sucesso: boolean; mensagem: string }> => {
  const phoneId = (metaPhoneNumberId || '').trim();
  if (!phoneId) {
    return { sucesso: false, mensagem: 'Informe o Phone Number ID para validar na Meta Graph API.' };
  }

  let tokenParaTeste = (metaAccessTokenLoja || '').trim();
  if (!tokenParaTeste) {
    try {
      const paramsPlataforma = await configuracoesPlataformaService.obterParametros();
      tokenParaTeste = (paramsPlataforma?.meta_access_token || '').trim();
    } catch (err) {
      console.warn('[testarConexaoMetaComFallbackGlobal] Aviso ao ler token global:', err);
    }
  }

  if (!tokenParaTeste) {
    return {
      sucesso: false,
      mensagem: 'Informe o Token Permanente Meta da loja (nenhum token global encontrado na plataforma).'
    };
  }

  return await testarConexaoMeta(phoneId, tokenParaTeste);
};

/**
 * Carrega os dados de consumo de mensagens da loja no mês corrente (YYYY-MM)
 */
export const carregarConsumoMesAtual = async (lojaId: string): Promise<ConsumoWhatsApp | null> => {
  if (!lojaId) return null;

  try {
    const mesAtual = obterAnoMesLocalYYYYMM(); // '2026-10'
    const { data, error } = await supabase
      .from('consumo_whatsapp')
      .select('*')
      .eq('loja_id', lojaId)
      .eq('mes_referencia', mesAtual)
      .maybeSingle();

    if (error) {
      console.warn('Erro ao carregar consumo de WhatsApp:', error.message);
      return null;
    }

    return data as ConsumoWhatsApp | null;
  } catch (err: any) {
    console.warn('Exceção ao consultar consumo de WhatsApp:', err?.message);
    return null;
  }
};

/**
 * Carrega as configurações de WhatsApp IA da loja
 */
export const carregarConfiguracoesWhatsApp = async (lojaId: string): Promise<WhatsAppConfigForm | null> => {
  if (!lojaId) return null;

  try {
    const { data, error } = await supabase
      .from('lojas')
      .select(`
        ia_whatsapp_ativa,
        whatsapp_ia_receptiva_ativa,
        pausar_ao_atingir_limite,
        limite_mensal_alerta,
        gemini_api_key,
        configuracoes_extras,
        meta_waba_id,
        meta_phone_number_id,
        meta_access_token,
        meta_verify_token,
        prompt_personalizado,
        mensagem_pausa_humano
      `)
      .eq('id', lojaId)
      .maybeSingle();

    if (error) {
      logger.error('WhatsappIaService', 'carregar_configuracoes_whatsapp', error, { loja_id: lojaId });
      throw error;
    }

    if (!data) return null;

    return {
      ia_whatsapp_ativa: data.ia_whatsapp_ativa !== false,
      whatsapp_ia_receptiva_ativa: Boolean(data.whatsapp_ia_receptiva_ativa),
      pausar_ao_atingir_limite: data.pausar_ao_atingir_limite === true,
      limite_mensal_alerta: data.limite_mensal_alerta || 1000,
      gemini_api_key: (
        data.gemini_api_key ||
        (data.configuracoes_extras as any)?.ia?.gemini_api_key ||
        ''
      ).trim(),
      meta_waba_id: (data.meta_waba_id || '').trim(),
      meta_phone_number_id: (data.meta_phone_number_id || '').trim(),
      meta_access_token: (data.meta_access_token || '').trim(),
      meta_verify_token: (data.meta_verify_token || 'hubi_whatsapp_webhook_token').trim(),
      prompt_personalizado: data.prompt_personalizado || '',
      mensagem_pausa_humano: data.mensagem_pausa_humano || 'Nosso atendimento por inteligência artificial está temporariamente pausado. Um atendente da nossa equipe continuará seu atendimento por aqui em breve!'
    };
  } catch (err: any) {
    console.warn('Erro ao carregar configurações de WhatsApp IA:', err?.message || err);
    return null;
  }
};

/**
 * Salva as configurações de WhatsApp IA da loja no Supabase
 */
export const salvarConfiguracoesWhatsApp = async (
  lojaId: string,
  config: Partial<WhatsAppConfigForm>
): Promise<{ sucesso: boolean; erro?: string }> => {
  if (!lojaId) return { sucesso: false, erro: 'Identificador da loja ausente.' };

  try {
    const payload = {
      ia_whatsapp_ativa: config.ia_whatsapp_ativa ?? true,
      pausar_ao_atingir_limite: Boolean(config.pausar_ao_atingir_limite),
      limite_mensal_alerta: Number(config.limite_mensal_alerta) || 1000,
      gemini_api_key: config.gemini_api_key?.trim() || null,
      meta_waba_id: config.meta_waba_id?.trim() || null,
      meta_phone_number_id: config.meta_phone_number_id?.trim() || null,
      meta_access_token: config.meta_access_token?.trim() || null,
      meta_verify_token: config.meta_verify_token?.trim() || 'hubi_whatsapp_webhook_token',
      prompt_personalizado: config.prompt_personalizado?.trim() || null,
      mensagem_pausa_humano: config.mensagem_pausa_humano?.trim() || null,
      atualizado_em: new Date().toISOString()
    };

    const { error } = await supabase
      .from('lojas')
      .update(payload)
      .eq('id', lojaId);

    if (error) {
      logger.error('WhatsappIaService', 'salvar_configuracoes_whatsapp', error, { loja_id: lojaId });
      throw error;
    }

    return { sucesso: true };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Falha ao salvar configurações.' };
  }
};

/**
 * Salva exclusivamente os campos da Conexão Própria Meta Cloud API da loja.
 */
export const salvarConexaoMetaLoja = async (
  lojaId: string,
  params: {
    whatsapp_ia_receptiva_ativa: boolean;
    meta_phone_number_id?: string | null;
    meta_waba_id?: string | null;
    meta_access_token?: string | null;
  }
): Promise<{ sucesso: boolean; erro?: string }> => {
  if (!lojaId) return { sucesso: false, erro: 'Identificador da loja ausente.' };

  try {
    const payload = {
      whatsapp_ia_receptiva_ativa: Boolean(params.whatsapp_ia_receptiva_ativa),
      meta_phone_number_id: params.meta_phone_number_id?.trim() || null,
      meta_waba_id: params.meta_waba_id?.trim() || null,
      meta_access_token: params.meta_access_token?.trim() || null,
      atualizado_em: new Date().toISOString()
    };

    const { error } = await supabase
      .from('lojas')
      .update(payload)
      .eq('id', lojaId);

    if (error) {
      logger.error('WhatsappIaService', 'salvar_conexao_meta_loja', error, { loja_id: lojaId });
      throw error;
    }

    return { sucesso: true };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Falha ao salvar conexão Meta da loja.' };
  }
};

export interface ClienteReconhecidoWhatsApp {
  id: string;
  nomeCompleto: string;
  primeiroNome: string;
  enderecoPrincipal: string | null;
  possuiFiadoAtivo: boolean;
  possuiCadernetaAtiva: boolean;
  saldoDevedorFiado: number;
  saldoDevedorCaderneta: number;
  limiteCredito: number;
  limiteCaderneta: number;
}

/**
 * Espelha `public.normalizar_telefone_com_ddi` no frontend para normalização canônica brasileira.
 */
export const normalizarTelefoneComDdi = (numero: string): string => {
  const digitos = (numero || '').replace(/\D/g, '');
  if (!digitos) return '';
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
    return digitos;
  }
  if (digitos.length === 10 || digitos.length === 11) {
    return `55${digitos}`;
  }
  return digitos;
};

/**
 * Gera variações de busca no padrão brasileiro (com/sem DDI 55 e com/sem 9º dígito após o DDD).
 */
export const gerarVariacoesTelefoneBr = (numero: string): string[] => {
  const canonico = normalizarTelefoneComDdi(numero);
  if (!canonico) return [];

  const local = canonico.startsWith('55') && canonico.length >= 12 ? canonico.slice(2) : canonico;
  const ddd = local.length >= 10 ? local.slice(0, 2) : '';
  const corpo = ddd ? local.slice(2) : local;
  const ultimos8 = corpo.slice(-8);

  const candidatos = new Set<string>([canonico, local]);
  if (ddd && ultimos8.length === 8) {
    const sem9 = `${ddd}${ultimos8}`;
    const com9 = `${ddd}9${ultimos8}`;
    candidatos.add(sem9);
    candidatos.add(com9);
    candidatos.add(`55${sem9}`);
    candidatos.add(`55${com9}`);
  }
  return Array.from(candidatos);
};

const telefonesEquivalentesBr = (foneA?: string | null, foneB?: string | null): boolean => {
  const a = normalizarTelefoneComDdi(foneA || '');
  const b = normalizarTelefoneComDdi(foneB || '');
  if (!a || !b) return false;
  const localA = a.startsWith('55') && a.length >= 12 ? a.slice(2) : a;
  const localB = b.startsWith('55') && b.length >= 12 ? b.slice(2) : b;
  const ult8A = localA.slice(-8);
  const ult8B = localB.slice(-8);
  if (ult8A.length < 8 || ult8B.length < 8 || ult8A !== ult8B) return false;
  const dddA = localA.length >= 10 ? localA.slice(0, 2) : '';
  const dddB = localB.length >= 10 ? localB.slice(0, 2) : '';
  if (dddA && dddB && dddA !== dddB) return false;
  return true;
};

/**
 * Extrai e capitaliza o primeiro nome de um cliente (ex: "luiz carlos" -> "Luiz").
 */
export const extrairPrimeiroNomeCapitalizado = (nomeCompleto?: string | null): string => {
  const limpo = (nomeCompleto || '').trim().replace(/\s+/g, ' ');
  if (!limpo) return '';
  const primeiro = limpo.split(' ')[0];
  if (!primeiro) return '';
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
};

/**
 * Monta a saudação inicial acolhedora e neutra da Rubi IA (sem presumir produto ou serviço).
 */
export const montarSaudacaoInicialRubi = (
  nomeFantasia: string,
  primeiroNome?: string | null
): string => {
  const nomeLoja = (nomeFantasia || '').trim() || 'nossa loja';
  const nomeCli = extrairPrimeiroNomeCapitalizado(primeiroNome);
  if (nomeCli) {
    return `Olá, ${nomeCli}! Que bom falar com você. Eu sou a Rubi, assistente virtual da ${nomeLoja}. Como posso te ajudar hoje?`;
  }
  return `Olá! Eu sou a Rubi, assistente virtual da ${nomeLoja}. Como posso te ajudar hoje?`;
};

/**
 * Diferencia estritamente itens de serviço (agendáveis, sem controle de estoque) de produtos físicos.
 */
export const ehItemServicoWhatsApp = (item: {
  tipo_item?: string | null;
  requer_agendamento?: boolean | null;
}): boolean => {
  return item?.tipo_item === 'servico' || item?.requer_agendamento === true;
};

const montarEnderecoPrincipalCliente = (cli: any): string | null => {
  if (typeof cli?.endereco_principal === 'string' && cli.endereco_principal.trim()) {
    return cli.endereco_principal.trim();
  }
  const logradouro = (cli?.endereco_logradouro || cli?.endereco || '').trim();
  const numero = (cli?.endereco_numero || cli?.numero || '').trim();
  const complemento = (cli?.endereco_complemento || cli?.complemento || '').trim();
  const bairro = (cli?.endereco_bairro || cli?.bairro || '').trim();
  const cidade = (cli?.endereco_cidade || cli?.cidade || '').trim();
  const estado = (cli?.endereco_estado || cli?.estado || '').trim();
  const cep = (cli?.endereco_cep || cli?.cep || '').trim();

  const partes = [
    logradouro && numero ? `${logradouro}, ${numero}` : logradouro,
    complemento,
    bairro,
    cidade && estado ? `${cidade}/${estado}` : cidade || estado,
    cep ? `CEP ${cep}` : ''
  ].filter(Boolean);

  return partes.length > 0 ? partes.join(' - ') : null;
};

/**
 * Identifica um cliente ativo cadastrado na loja pelo número do WhatsApp (com variações BR).
 */
export const buscarClienteCadastradoPorWhatsapp = async (
  lojaId: string,
  telefoneRemetente: string
): Promise<ClienteReconhecidoWhatsApp | null> => {
  if (!lojaId || !telefoneRemetente) return null;

  const canonico = normalizarTelefoneComDdi(telefoneRemetente);
  const ultimos8 = canonico.slice(-8);
  if (ultimos8.length < 8) return null;

  try {
    const { data, error } = await supabase
      .from('clientes')
      .select(
        'id, nome, whatsapp, telefone, telefone2, endereco_principal, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, permite_fiado, saldo_devedor_fiado, limite_credito, permite_caderneta, saldo_devedor_caderneta, limite_caderneta, ativo'
      )
      .eq('loja_id', lojaId)
      .eq('ativo', true)
      .or(`whatsapp.ilike.%${ultimos8}%,telefone.ilike.%${ultimos8}%,telefone2.ilike.%${ultimos8}%`)
      .limit(10);

    let lista: any[] = Array.isArray(data) ? data : [];

    if (error) {
      const fallback = await supabase
        .from('clientes')
        .select(
          'id, nome, whatsapp, telefone, endereco_principal, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, permite_fiado, saldo_devedor_fiado, limite_credito, permite_caderneta, saldo_devedor_caderneta, limite_caderneta'
        )
        .eq('loja_id', lojaId)
        .or(`whatsapp.ilike.%${ultimos8}%,telefone.ilike.%${ultimos8}%`)
        .limit(10);
      if (fallback.error) {
        return null;
      }
      lista = Array.isArray(fallback.data) ? fallback.data : [];
    }

    const encontrado = lista.find((cli: any) =>
      cli?.ativo !== false && (
        telefonesEquivalentesBr(telefoneRemetente, cli?.whatsapp) ||
        telefonesEquivalentesBr(telefoneRemetente, cli?.telefone) ||
        telefonesEquivalentesBr(telefoneRemetente, cli?.telefone2)
      )
    );

    if (!encontrado) return null;

    const nomeCompleto = (encontrado.nome || '').trim();
    return {
      id: encontrado.id,
      nomeCompleto,
      primeiroNome: extrairPrimeiroNomeCapitalizado(nomeCompleto),
      enderecoPrincipal: montarEnderecoPrincipalCliente(encontrado),
      possuiFiadoAtivo: Boolean(encontrado.permite_fiado),
      possuiCadernetaAtiva: Boolean(encontrado.permite_caderneta),
      saldoDevedorFiado: Number(encontrado.saldo_devedor_fiado || 0),
      saldoDevedorCaderneta: Number(encontrado.saldo_devedor_caderneta || 0),
      limiteCredito: Number(encontrado.limite_credito || 0),
      limiteCaderneta: Number(encontrado.limite_caderneta || 0)
    };
  } catch {
    return null;
  }
};
