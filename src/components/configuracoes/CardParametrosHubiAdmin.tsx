// src/components/configuracoes/CardParametrosHubiAdmin.tsx
// Painel restrito de parâmetros comerciais globais da plataforma HUBI (Super Admin)
// Governança: supabase-rls-guard, anti-jsonb-linter, pii-leak-detector

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Save as SaveIcon, Loader2 as Loader2Icon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  Save,
  Loader2,
  Calendar,
  CreditCard,
  Percent,
  DollarSign,
  CheckCircle2,
  Settings2,
  Phone,
  ExternalLink,
  Eye,
  EyeOff,
  Copy,
  Check,
  Shield,
  AlertTriangle,
  Sliders,
  Gauge,
  LogIn,
  RefreshCw,
  Globe,
  Sparkles
} from 'lucide-react';
import { formatarDataIsoParaBr, obterDataLocalIso } from '../../lib/validations';
import { supabase } from '../../lib/supabase';
import { configuracoesPlataformaService } from '../../services/configuracoesPlataformaService';
import { testarConexaoMeta, salvarConfiguracoesWhatsApp } from '../../services/whatsappIaService';
import { ConfiguracoesPlataformaHubi, CredenciaisPrivadasPlataforma } from '../../types';
import { CardConfigFiscalSuperAdmin } from '../fiscal/CardConfigFiscalSuperAdmin';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { usePermissions } from '../../hooks/usePermissions';
import { formatarDataHoraLocal } from '../../utils/dateTime';
import {
  clearPublicAppUrlCache, // 🔴 [INCLUSÃO]
  getFallbackPublicAppUrl, // 🔴 [INCLUSÃO]
  getPublicAppUrl, // 🔴 [INCLUSÃO]
  normalizeOptionalPublicAppUrl, // 🔴 [INCLUSÃO]
  normalizePublicAppUrl,
  setPublicAppUrlCache
} from '../../utils/appUrl';

interface CardParametrosHubiAdminProps {
  emailLogado: string;
  lojaId?: string;
  parametrosGlobais?: ConfiguracoesPlataformaHubi | null;
  carregandoExterno?: boolean;
  origemExterna?: 'banco' | 'sessao_ausente' | 'nao_autorizado' | 'erro';
  erroExterno?: string | null;
  onRecarregarExterno?: () => Promise<void> | void;
  onParametrosGlobaisSalvos?: (atualizado: ConfiguracoesPlataformaHubi) => void;
}

export const CardParametrosHubiAdmin: React.FC<CardParametrosHubiAdminProps> = ({
  emailLogado,
  lojaId,
  parametrosGlobais,
  carregandoExterno,
  origemExterna,
  erroExterno,
  onRecarregarExterno,
  onParametrosGlobaisSalvos,
}) => {
  const navigate = useNavigate();
  const { desconectarPdv } = useAuth();
  const { isDark } = useTheme();
  const { mostrarSucesso, mostrarErro } = useFeedbackModal();
  const { ehSuperAdmin } = usePermissions();

  const modoExterno = Boolean(onRecarregarExterno);
  const [carregandoLocal, setCarregandoLocal] = useState<boolean>(!modoExterno);
  const [origemLocal, setOrigemLocal] = useState<
    'banco' | 'sessao_ausente' | 'nao_autorizado' | 'erro'
  >('banco');
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [renovandoSessao, setRenovandoSessao] = useState<boolean>(false);

  // Estados dos campos comerciais
  const [diasTrial, setDiasTrial] = useState<number>(7);
  const [valorMensalAnual, setValorMensalAnual] = useState<number>(0);
  const [valorPlanoMensalAvulso, setValorPlanoMensalAvulso] = useState<number>(0);
  const [descontoPixPercentual, setDescontoPixPercentual] = useState<number>(5.0);
  const [aceitaDebito, setAceitaDebito] = useState<boolean>(true);
  const [maxParcelas, setMaxParcelas] = useState<number>(12);
  const [parcelasSemJuros, setParcelasSemJuros] = useState<number>(12);
  const [promocaoAssinaturaAtiva, setPromocaoAssinaturaAtiva] = useState<boolean>(false);
  const [promocaoTitulo, setPromocaoTitulo] = useState<string>('Oferta Especial de Lançamento');
  const [promocaoValorMensalAnual, setPromocaoValorMensalAnual] = useState<string>('');
  const [promocaoValorMensalAvulso, setPromocaoValorMensalAvulso] = useState<string>('');
  const [promocaoValidadeFim, setPromocaoValidadeFim] = useState<string>('');
  const [emailSuperAdmin, setEmailSuperAdmin] = useState<string>('5585997374372@hubi.app');
  const [custoDisparoWhatsapp, setCustoDisparoWhatsapp] = useState<number>(0.15);
  const [valorMinimoRecargaWhatsapp, setValorMinimoRecargaWhatsapp] = useState<number>(10.0);
  const [creditoBonusTrialWhatsapp, setCreditoBonusTrialWhatsapp] = useState<number>(2.0);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string | null>(null);

  // Estados da Meta Cloud API
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState<string>('');
  const [metaWabaId, setMetaWabaId] = useState<string>('');
  const [metaAccessToken, setMetaAccessToken] = useState<string>('');
  const [metaVerifyToken, setMetaVerifyToken] = useState<string>('hubi_whatsapp_webhook_token');
  const [mostrarMetaToken, setMostrarMetaToken] = useState<boolean>(false);
  const [testandoMeta, setTestandoMeta] = useState<boolean>(false);
  const [statusMeta, setStatusMeta] = useState<{ sucesso: boolean; mensagem: string } | null>(null);
  const [copiadoUrl, setCopiadoUrl] = useState<boolean>(false);
  const [copiadoToken, setCopiadoToken] = useState<boolean>(false);
  const [urlPublicaSistema, setUrlPublicaSistema] = useState<string>(() => getFallbackPublicAppUrl()); // 🔴 [ALTERAÇÃO]
  const [copiadoUrlPublica, setCopiadoUrlPublica] = useState<boolean>(false);

  // Chave Mestra Única Global (production | sandbox)
  const [ambienteGlobal, setAmbienteGlobal] = useState<'production' | 'sandbox'>('production');
  const [abaCredenciais, setAbaCredenciais] = useState<'producao' | 'sandbox'>('producao');

  // Credenciais Privadas — Produção (plataforma_credenciais_privadas)
  const [mpProdPublicKey, setMpProdPublicKey] = useState<string>('');
  const [mpProdAccessToken, setMpProdAccessToken] = useState<string>('');
  const [mpProdWebhookSecret, setMpProdWebhookSecret] = useState<string>('');
  const [mostrarMpProdToken, setMostrarMpProdToken] = useState<boolean>(false);
  const [testandoMpProd, setTestandoMpProd] = useState<boolean>(false);
  const [statusMpProd, setStatusMpProd] = useState<{ sucesso: boolean; mensagem: string } | null>(null);
  const [mlProdClientId, setMlProdClientId] = useState<string>('');
  const [mlProdClientSecret, setMlProdClientSecret] = useState<string>('');
  const [mostrarMlProdSecret, setMostrarMlProdSecret] = useState<boolean>(false);
  const [shopeeProdPartnerId, setShopeeProdPartnerId] = useState<string>('');
  const [shopeeProdPartnerKey, setShopeeProdPartnerKey] = useState<string>('');
  const [mostrarShopeeProdKey, setMostrarShopeeProdKey] = useState<boolean>(false);

  // Credenciais Privadas — Sandbox / Homologação (plataforma_credenciais_privadas)
  const [mpSandboxPublicKey, setMpSandboxPublicKey] = useState<string>('');
  const [mpSandboxAccessToken, setMpSandboxAccessToken] = useState<string>('');
  const [mpSandboxWebhookSecret, setMpSandboxWebhookSecret] = useState<string>('');
  const [mostrarMpSandboxToken, setMostrarMpSandboxToken] = useState<boolean>(false);
  const [testandoMpSandbox, setTestandoMpSandbox] = useState<boolean>(false);
  const [statusMpSandbox, setStatusMpSandbox] = useState<{ sucesso: boolean; mensagem: string } | null>(null);
  const [mlSandboxClientId, setMlSandboxClientId] = useState<string>('');
  const [mlSandboxClientSecret, setMlSandboxClientSecret] = useState<string>('');
  const [mostrarMlSandboxSecret, setMostrarMlSandboxSecret] = useState<boolean>(false);
  const [shopeeSandboxPartnerId, setShopeeSandboxPartnerId] = useState<string>('');
  const [shopeeSandboxPartnerKey, setShopeeSandboxPartnerKey] = useState<string>('');
  const [mostrarShopeeSandboxKey, setMostrarShopeeSandboxKey] = useState<boolean>(false);
  const [uberSandboxCustomerId, setUberSandboxCustomerId] = useState<string>('');
  const [uberSandboxClientId, setUberSandboxClientId] = useState<string>('');
  const [uberSandboxClientSecret, setUberSandboxClientSecret] = useState<string>('');
  const [mostrarUberSandboxSecret, setMostrarUberSandboxSecret] = useState<boolean>(false);
  const [melhorEnvioSandboxToken, setMelhorEnvioSandboxToken] = useState<string>('');
  const [mostrarMeSandboxToken, setMostrarMeSandboxToken] = useState<boolean>(false);

  const [copiadoMpWebhook, setCopiadoMpWebhook] = useState<boolean>(false);
  const [snapshotPubInicial, setSnapshotPubInicial] = useState<string>('');
  const [snapshotPrivInicial, setSnapshotPrivInicial] = useState<string>('');
  const [precisaCapturarSnapshotPub, setPrecisaCapturarSnapshotPub] = useState<boolean>(false);
  const [precisaCapturarSnapshotPriv, setPrecisaCapturarSnapshotPriv] = useState<boolean>(false);

  const snapshotPubAtual = useMemo(
    () =>
      JSON.stringify({
        diasTrial: Number(diasTrial || 0),
        valorMensalAnual: Number(valorMensalAnual || 0),
        valorPlanoMensalAvulso: Number(valorPlanoMensalAvulso || 0),
        descontoPixPercentual: Number(descontoPixPercentual || 0),
        aceitaDebito: Boolean(aceitaDebito),
        maxParcelas: Number(maxParcelas || 1),
        parcelasSemJuros: Number(parcelasSemJuros || 1),
        promocaoAssinaturaAtiva: Boolean(promocaoAssinaturaAtiva),
        promocaoTitulo,
        promocaoValorMensalAnual,
        promocaoValorMensalAvulso,
        promocaoValidadeFim,
        emailSuperAdmin,
        custoDisparoWhatsapp: Number(custoDisparoWhatsapp || 0),
        valorMinimoRecargaWhatsapp: Number(valorMinimoRecargaWhatsapp || 0),
        creditoBonusTrialWhatsapp: Number(creditoBonusTrialWhatsapp || 0),
        metaPhoneNumberId,
        metaWabaId,
        metaAccessToken,
        metaVerifyToken,
        urlPublicaSistema,
        ambienteGlobal,
      }),
    [
      diasTrial,
      valorMensalAnual,
      valorPlanoMensalAvulso,
      descontoPixPercentual,
      aceitaDebito,
      maxParcelas,
      parcelasSemJuros,
      promocaoAssinaturaAtiva,
      promocaoTitulo,
      promocaoValorMensalAnual,
      promocaoValorMensalAvulso,
      promocaoValidadeFim,
      emailSuperAdmin,
      custoDisparoWhatsapp,
      valorMinimoRecargaWhatsapp,
      creditoBonusTrialWhatsapp,
      metaPhoneNumberId,
      metaWabaId,
      metaAccessToken,
      metaVerifyToken,
      urlPublicaSistema,
      ambienteGlobal,
    ]
  );

  const snapshotPrivAtual = useMemo(
    () =>
      JSON.stringify({
        mpProdPublicKey,
        mpProdAccessToken,
        mpProdWebhookSecret,
        mlProdClientId,
        mlProdClientSecret,
        shopeeProdPartnerId,
        shopeeProdPartnerKey,
        mpSandboxPublicKey,
        mpSandboxAccessToken,
        mpSandboxWebhookSecret,
        mlSandboxClientId,
        mlSandboxClientSecret,
        shopeeSandboxPartnerId,
        shopeeSandboxPartnerKey,
        uberSandboxCustomerId,
        uberSandboxClientId,
        uberSandboxClientSecret,
        melhorEnvioSandboxToken,
      }),
    [
      mpProdPublicKey,
      mpProdAccessToken,
      mpProdWebhookSecret,
      mlProdClientId,
      mlProdClientSecret,
      shopeeProdPartnerId,
      shopeeProdPartnerKey,
      mpSandboxPublicKey,
      mpSandboxAccessToken,
      mpSandboxWebhookSecret,
      mlSandboxClientId,
      mlSandboxClientSecret,
      shopeeSandboxPartnerId,
      shopeeSandboxPartnerKey,
      uberSandboxCustomerId,
      uberSandboxClientId,
      uberSandboxClientSecret,
      melhorEnvioSandboxToken,
    ]
  );

  useEffect(() => {
    if (precisaCapturarSnapshotPub) {
      setSnapshotPubInicial(snapshotPubAtual);
      setPrecisaCapturarSnapshotPub(false);
    }
  }, [precisaCapturarSnapshotPub, snapshotPubAtual]);

  useEffect(() => {
    if (precisaCapturarSnapshotPriv) {
      setSnapshotPrivInicial(snapshotPrivAtual);
      setPrecisaCapturarSnapshotPriv(false);
    }
  }, [precisaCapturarSnapshotPriv, snapshotPrivAtual]);

  useEffect(() => {
    if (!snapshotPubInicial) {
      setSnapshotPubInicial(snapshotPubAtual);
    }
  }, [snapshotPubInicial, snapshotPubAtual]);

  useEffect(() => {
    if (ehSuperAdmin && !snapshotPrivInicial) {
      setSnapshotPrivInicial(snapshotPrivAtual);
    }
  }, [ehSuperAdmin, snapshotPrivInicial, snapshotPrivAtual]);

  const isDirty = Boolean(
    (snapshotPubInicial && snapshotPubAtual !== snapshotPubInicial) ||
      (ehSuperAdmin && snapshotPrivInicial && snapshotPrivAtual !== snapshotPrivInicial)
  );

  // URLs dos Webhooks dinamicamente montadas com o host do Supabase
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://eylpiwynsbnmcacmwiqg.supabase.co';
  const webhookCallbackUrl = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/whatsapp-webhook`;
  const mpWebhookCallbackUrl = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/hubi-webhook-mp`;

  // Calcula valor total anual dinâmico (12x mensal anual)
  const valorAnualCalculado = Number((valorMensalAnual * 12).toFixed(2));
  const promoMensalAnualNum = parseFloat(promocaoValorMensalAnual.replace(',', '.')) || 0;
  const promoAnualCalculado = promoMensalAnualNum > 0 ? Number((promoMensalAnualNum * 12).toFixed(2)) : 0;
  const promoMensalAvulsoNum = parseFloat(promocaoValorMensalAvulso.replace(',', '.')) || 0;
  const descontoVistaFator = Math.max(0, Math.min(100, descontoPixPercentual)) / 100;
  const promoVistaPixDebitoCalculado =
    promoAnualCalculado > 0 ? Number((promoAnualCalculado * (1 - descontoVistaFator)).toFixed(2)) : 0;
  const hojeLocalIso = obterDataLocalIso();
  const promocaoExpiradaNoPainel = Boolean(
    promocaoAssinaturaAtiva && promocaoValidadeFim && hojeLocalIso > promocaoValidadeFim
  );
  const promocaoValidadeFormatada = formatarDataIsoParaBr(promocaoValidadeFim);

  const aplicarCredenciaisPrivadasNoFormulario = useCallback((priv: CredenciaisPrivadasPlataforma | null) => {
    if (!priv) return;
    setMpProdPublicKey(priv.mp_prod_public_key || '');
    setMpProdAccessToken(priv.mp_prod_access_token || '');
    setMpProdWebhookSecret(priv.mp_prod_webhook_secret || '');
    setMlProdClientId(priv.ml_prod_client_id || '');
    setMlProdClientSecret(priv.ml_prod_client_secret || '');
    setShopeeProdPartnerId(priv.shopee_prod_partner_id || '');
    setShopeeProdPartnerKey(priv.shopee_prod_partner_key || '');

    setMpSandboxPublicKey(priv.mp_sandbox_public_key || '');
    setMpSandboxAccessToken(priv.mp_sandbox_access_token || '');
    setMpSandboxWebhookSecret(priv.mp_sandbox_webhook_secret || '');
    setMlSandboxClientId(priv.ml_sandbox_client_id || '');
    setMlSandboxClientSecret(priv.ml_sandbox_client_secret || '');
    setShopeeSandboxPartnerId(priv.shopee_sandbox_partner_id || '');
    setShopeeSandboxPartnerKey(priv.shopee_sandbox_partner_key || '');
    setUberSandboxCustomerId(priv.uber_sandbox_customer_id || '');
    setUberSandboxClientId(priv.uber_sandbox_client_id || '');
    setUberSandboxClientSecret(priv.uber_sandbox_client_secret || '');
    setMelhorEnvioSandboxToken(priv.melhor_envio_sandbox_token || '');
    setPrecisaCapturarSnapshotPriv(true);
  }, []);

  const aplicarParametrosNoFormulario = useCallback((params: ConfiguracoesPlataformaHubi) => {
    setDiasTrial(params.dias_trial);
    setValorMensalAnual(params.valor_mensal_anual);
    setValorPlanoMensalAvulso(params.valor_plano_mensal_avulso);
    setDescontoPixPercentual(params.desconto_pix_percentual);
    setAceitaDebito(params.aceita_cartao_debito);
    setMaxParcelas(params.max_parcelas_cartao);
    setParcelasSemJuros(params.parcelas_sem_juros);
    setPromocaoAssinaturaAtiva(Boolean(params.promocao_assinatura_ativa));
    setPromocaoTitulo(params.promocao_titulo || 'Oferta Especial de Lançamento');
    setPromocaoValorMensalAnual(
      params.promocao_valor_mensal_anual && params.promocao_valor_mensal_anual > 0
        ? String(params.promocao_valor_mensal_anual)
        : ''
    );
    setPromocaoValorMensalAvulso(
      params.promocao_valor_mensal_avulso && params.promocao_valor_mensal_avulso > 0
        ? String(params.promocao_valor_mensal_avulso)
        : ''
    );
    setPromocaoValidadeFim(params.promocao_validade_fim ? String(params.promocao_validade_fim).slice(0, 10) : '');
    setEmailSuperAdmin(params.email_super_admin);
    setCustoDisparoWhatsapp(Number(params.custo_disparo_whatsapp ?? 0.15));
    setValorMinimoRecargaWhatsapp(Number(params.valor_minimo_recarga_whatsapp ?? 10.0));
    setCreditoBonusTrialWhatsapp(Number(params.credito_bonus_trial_whatsapp ?? 2.0));
    setMetaPhoneNumberId(params.meta_phone_number_id || '');
    setMetaWabaId(params.meta_waba_id || '');
    setMetaAccessToken(params.meta_access_token || '');
    setMetaVerifyToken(params.meta_verify_token || 'hubi_whatsapp_webhook_token');
    setUrlPublicaSistema(normalizeOptionalPublicAppUrl(params.url_publica_sistema) || ''); // 🔴 [ALTERAÇÃO] Preserva vazio quando não definido para usar fallback local
    const amb: 'production' | 'sandbox' =
      params.ambiente_global === 'sandbox' ||
      (!params.ambiente_global && params.mp_ambiente === 'sandbox')
        ? 'sandbox'
        : 'production';
    setAmbienteGlobal(amb);
    setAbaCredenciais(amb === 'sandbox' ? 'sandbox' : 'producao');
    setUltimaAtualizacao(params.atualizado_em || null);
    setPrecisaCapturarSnapshotPub(true);
  }, []);

  // Carrega credenciais privadas quando Super Admin autenticado
  const carregarCredenciaisPrivadas = useCallback(async () => {
    if (!ehSuperAdmin) return;
    const priv = await configuracoesPlataformaService.obterCredenciaisPrivadasSuperAdmin();
    aplicarCredenciaisPrivadasNoFormulario(priv);
  }, [ehSuperAdmin, aplicarCredenciaisPrivadasNoFormulario]);

  // Carrega parâmetros iniciais do banco (modo autônomo com validação explícita de sessão)
  const carregarParametros = useCallback(async () => {
    try {
      setCarregandoLocal(true);
      const [res, priv] = await Promise.all([
        configuracoesPlataformaService.obterParametrosSuperAdminDetalhado(),
        ehSuperAdmin ? configuracoesPlataformaService.obterCredenciaisPrivadasSuperAdmin() : Promise.resolve(null),
      ]);
      setOrigemLocal(res.origem);
      setErroLocal(res.mensagemErro || null);
      if (res.dados) {
        aplicarParametrosNoFormulario(res.dados);
      }
      aplicarCredenciaisPrivadasNoFormulario(priv);
    } catch (err: unknown) {
      console.error('[CardParametrosHubiAdmin] Falha ao carregar parâmetros:', err);
      setOrigemLocal('erro');
      setErroLocal('Falha ao carregar os parâmetros globais da plataforma.');
    } finally {
      setCarregandoLocal(false);
    }
  }, [ehSuperAdmin, aplicarParametrosNoFormulario, aplicarCredenciaisPrivadasNoFormulario]);

  useEffect(() => {
    if (modoExterno) {
      if (parametrosGlobais) {
        aplicarParametrosNoFormulario(parametrosGlobais);
      }
      void carregarCredenciaisPrivadas();
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, novaSessao) => {
        if (
          novaSessao?.user &&
          (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')
        ) {
          void carregarCredenciaisPrivadas();
        }
      });
      return () => {
        subscription.unsubscribe();
      };
    }

    void carregarParametros();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, novaSessao) => {
      if (
        novaSessao?.user &&
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')
      ) {
        void carregarParametros();
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [modoExterno, parametrosGlobais, aplicarParametrosNoFormulario, carregarParametros, carregarCredenciaisPrivadas]);

  const carregandoAtual = modoExterno
    ? Boolean(carregandoExterno && !parametrosGlobais)
    : carregandoLocal;
  const origemAtual = modoExterno ? (origemExterna || 'banco') : origemLocal;
  const erroAtual = modoExterno ? erroExterno : erroLocal;

  const handleTentarRecarregar = async () => {
    if (onRecarregarExterno) {
      await onRecarregarExterno();
      return;
    }
    await carregarParametros();
  };

  const handleRenovarSessao = async () => {
    try {
      setRenovandoSessao(true);
      await desconectarPdv();
      navigate('/login', { replace: true });
    } finally {
      setRenovandoSessao(false);
    }
  };

  const copiarParaClipboard = async (
    texto: string,
    setFeedback: (val: boolean) => void
  ) => {
    try {
      await navigator.clipboard.writeText(texto);
      setFeedback(true);
      setTimeout(() => setFeedback(false), 2500);
    } catch {
      // Silencioso
    }
  };

  const handleTestarMeta = async () => {
    try {
      setTestandoMeta(true);
      setStatusMeta(null);
      const resultado = await testarConexaoMeta(metaPhoneNumberId, metaAccessToken);
      setStatusMeta(resultado);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao validar credenciais da Meta.';
      setStatusMeta({ sucesso: false, mensagem: msg });
    } finally {
      setTestandoMeta(false);
    }
  };

  const handleTestarMp = async (alvo: 'production' | 'sandbox') => {
    const token = alvo === 'sandbox' ? mpSandboxAccessToken : mpProdAccessToken;
    const setTestando = alvo === 'sandbox' ? setTestandoMpSandbox : setTestandoMpProd;
    const setStatus = alvo === 'sandbox' ? setStatusMpSandbox : setStatusMpProd;

    try {
      setTestando(true);
      setStatus(null);
      const resultado = await configuracoesPlataformaService.testarCredencialMercadoPago(
        token,
        alvo
      );
      setStatus({ sucesso: resultado.sucesso, mensagem: resultado.mensagem });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao validar credencial do Mercado Pago.';
      setStatus({ sucesso: false, mensagem: msg });
    } finally {
      setTestando(false);
    }
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (origemAtual !== 'banco') {
      mostrarErro(
        erroAtual || 'Renove sua sessão antes de salvar os parâmetros globais.',
        'Sessão Necessária'
      );
      return;
    }
    try {
      setSalvando(true);
      const urlPublicaNormalizada = normalizeOptionalPublicAppUrl(urlPublicaSistema); // 🔴 [ALTERAÇÃO] Permite limpar para usar fallback local ou forçar URL explícita
      const publicKeyAtiva =
        (ambienteGlobal === 'sandbox' ? mpSandboxPublicKey : mpProdPublicKey).trim() || null;

      const atualizado = await configuracoesPlataformaService.salvarParametros({
        dias_trial: diasTrial,
        valor_mensal_anual: valorMensalAnual,
        valor_anual_total: valorAnualCalculado,
        valor_plano_mensal_avulso: valorPlanoMensalAvulso,
        desconto_pix_percentual: descontoPixPercentual,
        aceita_cartao_debito: aceitaDebito,
        max_parcelas_cartao: maxParcelas,
        parcelas_sem_juros: parcelasSemJuros,
        promocao_assinatura_ativa: promocaoAssinaturaAtiva,
        promocao_titulo: promocaoTitulo.trim() || 'Oferta Especial de Lançamento',
        promocao_valor_mensal_anual: promoMensalAnualNum > 0 ? Number(promoMensalAnualNum.toFixed(2)) : null,
        promocao_valor_anual_total: promoAnualCalculado > 0 ? promoAnualCalculado : null,
        promocao_valor_mensal_avulso: promoMensalAvulsoNum > 0 ? Number(promoMensalAvulsoNum.toFixed(2)) : null,
        promocao_validade_fim: promocaoValidadeFim.trim() || null,
        email_super_admin: emailSuperAdmin,
        custo_disparo_whatsapp: custoDisparoWhatsapp,
        valor_minimo_recarga_whatsapp: valorMinimoRecargaWhatsapp,
        credito_bonus_trial_whatsapp: creditoBonusTrialWhatsapp,
        meta_phone_number_id: metaPhoneNumberId.trim() || null,
        meta_waba_id: metaWabaId.trim() || null,
        meta_access_token: metaAccessToken.trim() || null,
        meta_verify_token: metaVerifyToken.trim() || 'hubi_whatsapp_webhook_token',
        url_publica_sistema: urlPublicaNormalizada,
        ambiente_global: ambienteGlobal,
        mp_ambiente: ambienteGlobal === 'sandbox' ? 'sandbox' : 'producao',
        mp_public_key: publicKeyAtiva,
      });

      if (ehSuperAdmin) {
        const privAtualizada = await configuracoesPlataformaService.salvarCredenciaisPrivadasSuperAdmin({
          mp_prod_public_key: mpProdPublicKey.trim() || null,
          mp_prod_access_token: mpProdAccessToken.trim() || null,
          mp_prod_webhook_secret: mpProdWebhookSecret.trim() || null,
          ml_prod_client_id: mlProdClientId.trim() || null,
          ml_prod_client_secret: mlProdClientSecret.trim() || null,
          shopee_prod_partner_id: shopeeProdPartnerId.trim() || null,
          shopee_prod_partner_key: shopeeProdPartnerKey.trim() || null,
          mp_sandbox_public_key: mpSandboxPublicKey.trim() || null,
          mp_sandbox_access_token: mpSandboxAccessToken.trim() || null,
          mp_sandbox_webhook_secret: mpSandboxWebhookSecret.trim() || null,
          ml_sandbox_client_id: mlSandboxClientId.trim() || null,
          ml_sandbox_client_secret: mlSandboxClientSecret.trim() || null,
          shopee_sandbox_partner_id: shopeeSandboxPartnerId.trim() || null,
          shopee_sandbox_partner_key: shopeeSandboxPartnerKey.trim() || null,
          uber_sandbox_customer_id: uberSandboxCustomerId.trim() || null,
          uber_sandbox_client_id: uberSandboxClientId.trim() || null,
          uber_sandbox_client_secret: uberSandboxClientSecret.trim() || null,
          melhor_envio_sandbox_token: melhorEnvioSandboxToken.trim() || null,
        });
        aplicarCredenciaisPrivadasNoFormulario(privAtualizada);
      }

      clearPublicAppUrlCache(); // 🔴 [INCLUSÃO] Invalida cache anterior imediatamente ao salvar
      setUrlPublicaSistema(urlPublicaNormalizada || ''); // 🔴 [ALTERAÇÃO]
      setPublicAppUrlCache(atualizado.url_publica_sistema ?? urlPublicaNormalizada); // 🔴 [ALTERAÇÃO]

      if (lojaId) {
        await salvarConfiguracoesWhatsApp(lojaId, {
          meta_phone_number_id: metaPhoneNumberId.trim() || undefined,
          meta_waba_id: metaWabaId.trim() || undefined,
          meta_access_token: metaAccessToken.trim() || undefined,
          meta_verify_token: metaVerifyToken.trim() || 'hubi_whatsapp_webhook_token',
        });
      }

      setUltimaAtualizacao(atualizado.atualizado_em || null);
      setSnapshotPubInicial(snapshotPubAtual);
      if (ehSuperAdmin && snapshotPrivInicial) {
        setSnapshotPrivInicial(snapshotPrivAtual);
      }
      onParametrosGlobaisSalvos?.(atualizado);
      mostrarSucesso(
        'Parâmetros globais, chave mestra de ambiente e cofre privado atualizados com sucesso.',
        'Parâmetros Globais Salvos'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao salvar parâmetros da plataforma.';
      mostrarErro(msg, 'Erro de Gravação');
    } finally {
      setSalvando(false);
    }
  };

  if (carregandoAtual) {
    return (
      <div
        className={`p-6 rounded-2xl border flex items-center justify-center gap-2 text-xs ${
          isDark
            ? 'bg-slate-900 border-slate-700/80 text-slate-400'
            : 'bg-white border-slate-200 text-slate-500'
        }`}
      >
        <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
        <span>Carregando parâmetros globais da plataforma...</span>
      </div>
    );
  }

  return (
    <div
      className={`p-4 sm:p-6 rounded-2xl border transition-all duration-200 shadow-sm overflow-x-hidden ${
        isDark ? 'bg-slate-900/90 border border-slate-800' : 'bg-white border-slate-200'
      }`}
    >
      {/* Cabeçalho do Card (Sticky com Botão Salvar) */}
      <div
        className={`sticky top-0 z-20 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 border-b ${
          isDark ? 'bg-slate-900/95 border-slate-800' : 'bg-white/95 border-slate-200'
        }`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
            <ShieldAlert className="w-5 h-5 text-emerald-500" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`font-black text-sm sm:text-base ${isDark ? 'text-white' : 'text-slate-900'}`}>
                ⚙️ Parâmetros Globais Rubi
              </h3>
              <span className="text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-black px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                Super Admin
              </span>
            </div>
            <p className={`text-sm leading-relaxed mt-0.5 ${isDark ? 'text-slate-300' : 'text-black'}`}>
              Gerencie prazos de degustação gratuita (trial), valores dos planos, regras comerciais e infraestrutura Meta.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {ultimaAtualizacao && (
            <span className="text-xs font-medium text-black dark:text-slate-300 font-mono">
              Última alteração: {formatarDataHoraLocal(ultimaAtualizacao)}
            </span>
          )}
          <button
            type="submit"
            form="form-parametros-globais-hubi"
            disabled={!isDirty || salvando}
            className={`px-4 py-2 rounded-lg flex items-center justify-center gap-2 transition text-xs font-bold border ${
              !isDirty || salvando
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400 cursor-pointer shadow-sm'
            }`}
          >
            {salvando ? (
              <>
                <Loader2Icon className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <SaveIcon className="w-3.5 h-3.5" />
                <span>Salvar Alterações</span>
              </>
            )}
          </button>
        </div>
      </div>

      {origemAtual !== 'banco' && (
        <div
          className={`mt-4 p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            isDark
              ? 'bg-amber-950/30 border-amber-700/70 text-amber-200'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-semibold leading-relaxed">
              {erroAtual ||
                'Não foi possível validar a sessão autenticada para carregar os parâmetros reais da plataforma.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleTentarRecarregar()}
              className={`px-3 py-1.5 rounded-lg border font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isDark
                  ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100'
                  : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-900'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tentar Novamente</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRenovarSessao()}
              disabled={renovandoSessao}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {renovandoSessao ? 'Redirecionando...' : 'Renovar Sessão / Fazer Login Novamente'}
              </span>
            </button>
          </div>
        </div>
      )}

      <form id="form-parametros-globais-hubi" onSubmit={handleSalvar} className="mt-5 space-y-5">
        {/* Bloco 0 (Exclusivo Super Admin): Chave Mestra Única de Ambiente Global */}
        {ehSuperAdmin && (
          <div
            className={`p-4 rounded-2xl border space-y-3 ${
              ambienteGlobal === 'sandbox'
                ? isDark
                  ? 'bg-amber-950/25 border-amber-500/60'
                  : 'bg-amber-50 border-amber-400'
                : isDark
                  ? 'bg-emerald-950/20 border-emerald-500/40'
                  : 'bg-emerald-50/70 border-emerald-300'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 ${
                    ambienteGlobal === 'sandbox' ? 'text-amber-500' : 'text-emerald-500'
                  }`}
                />
                <h4
                  className={`text-xs font-black uppercase tracking-wider ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Chave Mestra Global do Sistema (ambiente_global)
                </h4>
              </div>
              <span
                className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border uppercase tracking-wider shrink-0 ${
                  ambienteGlobal === 'production'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/50'
                }`}
              >
                {ambienteGlobal === 'production' ? 'Produção Ativa' : 'Sandbox Global (Homologação)'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setAmbienteGlobal('production');
                  setAbaCredenciais('producao');
                }}
                className={`px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
                  ambienteGlobal === 'production'
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                    : isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-600'
                      : 'bg-white border-slate-300 text-black hover:border-slate-400'
                }`}
              >
                <div>
                  <span className="text-sm font-black block">Modo Produção (production)</span>
                  <span className="text-xs leading-relaxed opacity-90 block">
                    Lojas operam 100% em produção e plataforma usa credenciais reais
                  </span>
                </div>
                {ambienteGlobal === 'production' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAmbienteGlobal('sandbox');
                  setAbaCredenciais('sandbox');
                }}
                className={`px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
                  ambienteGlobal === 'sandbox'
                    ? 'bg-amber-500/20 border-amber-500 text-amber-900 dark:text-amber-300'
                    : isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-600'
                      : 'bg-white border-slate-300 text-black hover:border-slate-400'
                }`}
              >
                <div>
                  <span className="text-sm font-black block">Modo Sandbox / Testes (sandbox)</span>
                  <span className="text-xs leading-relaxed opacity-90 block">
                    Redireciona MP Plataforma, ML, Shopee, Uber Direct e Melhor Envio para homologação
                  </span>
                </div>
                {ambienteGlobal === 'sandbox' && (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
              </button>
            </div>

            {ambienteGlobal === 'sandbox' && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Atenção: O Modo Sandbox Global está selecionado. Ao salvar, as Edge Functions passarão a usar as credenciais de Sandbox do cofre privado para assinaturas MP, recargas WhatsApp, Mercado Livre, Shopee, Uber Direct e Melhor Envio (sem alterar os dados reais das lojas).
                </span>
              </div>
            )}
          </div>
        )}

        {/* Bloco 1: Degustação Gratuita (Trial) */}
        <div>
          <h4
            className={`text-xs font-black uppercase tracking-wider mb-2 flex items-center gap-1.5 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-emerald-500" />
            <span>Período de Degustação Gratuita (Trial)</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Prazo Padrão de Trial (Dias)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="90"
                  required
                  value={diasTrial}
                  onChange={(e) => setDiasTrial(parseInt(e.target.value) || 7)}
                  className={`w-full rounded-xl px-3 py-2 text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
                <span className="absolute right-3 top-2 text-xs text-black dark:text-slate-300 font-bold">dias</span>
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                A tarja superior e os bloqueios de novas lojas consumirão este prazo a partir de <code>criado_em</code>.
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                E-mail Mestre Super Admin
              </label>
              <input
                type="email"
                required
                value={emailSuperAdmin}
                onChange={(e) => setEmailSuperAdmin(e.target.value)}
                className={`w-full rounded-xl px-3 py-2 text-xs font-bold outline-hidden border ${
                  isDark
                    ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                    : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                }`}
              />
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Apenas esta conta autenticada ({emailLogado}) tem autorização de gravação via RLS no banco de dados.
              </p>
            </div>
          </div>
        </div>

        {/* Bloco 2: Valores dos Planos */}
        <div>
          <h4
            className={`text-xs font-black uppercase tracking-wider mb-2 flex items-center gap-1.5 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
            <span>Valores de Planos & Assinatura</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Plano Anual (Mensal Ref.)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                <input
                  type="number"
                  step="0.10"
                  min="1"
                  required
                  value={valorMensalAnual}
                  onChange={(e) => setValorMensalAnual(parseFloat(e.target.value) || 0)}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Valor exibido no banner de trial e no modal de assinatura.
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Total Anual Faturado
              </label>
              <div
                className={`px-3 py-2 rounded-xl border text-xs font-black ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-emerald-400'
                    : 'bg-slate-100 border-slate-200 text-emerald-600'
                }`}
              >
                R$ {valorAnualCalculado.toFixed(2)} / ano
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Calculado automaticamente: 12 parcelas de R$ {valorMensalAnual.toFixed(2)}.
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Plano Mensal Avulso
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                <input
                  type="number"
                  step="0.10"
                  min="1"
                  required
                  value={valorPlanoMensalAvulso}
                  onChange={(e) => setValorPlanoMensalAvulso(parseFloat(e.target.value) || 0)}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Cobrança mensal avulsa sem fidelidade anual.
              </p>
            </div>
          </div>

          {/* Sub-bloco: Campanha Promocional por Tempo Limitado */}
          <div
            className={`mt-4 p-4 rounded-2xl border space-y-4 ${
              isDark
                ? 'bg-slate-900/90 border-emerald-500/30'
                : 'bg-emerald-50/40 border-emerald-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-300 dark:bg-emerald-600 border border-emerald-400 dark:border-emerald-500 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-black dark:text-white" />
                </div>
                <div>
                  <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                    Campanha Promocional por Tempo Limitado
                  </h5>
                  <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Quando ativa e dentro da validade, substitui os valores exibidos e cobrados sem perder a tabela oficial.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-start sm:self-auto shrink-0">
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    !promocaoAssinaturaAtiva
                      ? 'bg-slate-200 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      : promocaoExpiradaNoPainel
                        ? 'bg-amber-200 text-black border-amber-400 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40'
                        : 'bg-emerald-300 text-black border-emerald-400 dark:bg-emerald-600 dark:text-white dark:border-emerald-500'
                  }`}
                >
                  {!promocaoAssinaturaAtiva
                    ? 'Inativa'
                    : promocaoExpiradaNoPainel
                      ? 'Expirada — cobrando tabela oficial'
                      : promocaoValidadeFormatada
                        ? `Ativa até ${promocaoValidadeFormatada}`
                        : 'Ativa (sem data limite)'}
                </span>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={promocaoAssinaturaAtiva}
                    onChange={(e) => setPromocaoAssinaturaAtiva(e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors border ${
                      promocaoAssinaturaAtiva
                        ? 'bg-emerald-500 border-emerald-600'
                        : 'bg-slate-300 dark:bg-slate-700 border-slate-400 dark:border-slate-600'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        promocaoAssinaturaAtiva ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                  <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                    Ativar Preço Promocional
                  </span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div
                className={`p-3 rounded-xl border space-y-1 ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <label className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                  Selo / Título da Promoção
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={promocaoTitulo}
                  onChange={(e) => setPromocaoTitulo(e.target.value)}
                  placeholder="Oferta Especial de Lançamento"
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>

              <div
                className={`p-3 rounded-xl border space-y-1 ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <label className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                  Plano Anual Promocional (Mensal Ref. R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                  <input
                    type="number"
                    step="0.10"
                    min="0"
                    value={promocaoValorMensalAnual}
                    onChange={(e) => setPromocaoValorMensalAnual(e.target.value)}
                    placeholder="Ex: 99.90"
                    className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                    }`}
                  />
                </div>
                <p className={`text-[11px] font-semibold mt-1 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                  {promoAnualCalculado > 0
                    ? `Total Anual: R$ ${promoAnualCalculado.toFixed(2)}/ano • À vista PIX${aceitaDebito ? '/Débito' : ''}: R$ ${promoVistaPixDebitoCalculado.toFixed(2)}`
                    : 'Total Anual Promocional Faturado calculado automaticamente (x 12)'}
                </p>
              </div>

              <div
                className={`p-3 rounded-xl border space-y-1 ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <label className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                  Plano Mensal Avulso Promocional (R$)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                  <input
                    type="number"
                    step="0.10"
                    min="0"
                    value={promocaoValorMensalAvulso}
                    onChange={(e) => setPromocaoValorMensalAvulso(e.target.value)}
                    placeholder="Opcional"
                    className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                    }`}
                  />
                </div>
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Opcional para o plano mensal sem fidelidade.
                </p>
              </div>

              <div
                className={`p-3 rounded-xl border space-y-1 ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <label className={`text-xs font-bold block ${isDark ? 'text-slate-200' : 'text-black'}`}>
                  Válido até
                </label>
                <input
                  type="date"
                  value={promocaoValidadeFim}
                  onChange={(e) => setPromocaoValidadeFim(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Após esta data o sistema retorna automaticamente à tabela oficial.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bloco 3: Regras de Checkout & Cartão */}
        <div>
          <h4
            className={`text-xs font-black uppercase tracking-wider mb-2 flex items-center gap-1.5 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 text-emerald-500" />
            <span>Condições de Pagamento & Gateway</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Desconto à Vista — PIX e Cartão de Débito (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="50"
                  value={descontoPixPercentual}
                  onChange={(e) => setDescontoPixPercentual(parseFloat(e.target.value) || 0)}
                  className={`w-full pr-7 pl-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
                <Percent className="w-3.5 h-3.5 text-black dark:text-slate-300 absolute right-3 top-2.5" />
              </div>
              <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-300 mt-1">
                Aplicado ao PIX e{aceitaDebito ? ' também ao Cartão de Débito' : ' (ative "Aceitar Débito" para incluir Cartão de Débito)'}.
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Máximo de Parcelas
              </label>
              <select
                value={maxParcelas}
                onChange={(e) => setMaxParcelas(parseInt(e.target.value) || 12)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold outline-hidden border ${
                  isDark
                    ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                    : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                }`}
              >
                {[1, 2, 3, 4, 5, 6, 10, 12, 18, 24].map((n) => (
                  <option key={n} value={n}>
                    Até {n}x
                  </option>
                ))}
              </select>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Parcelas Sem Juros
              </label>
              <select
                value={parcelasSemJuros}
                onChange={(e) => setParcelasSemJuros(parseInt(e.target.value) || 12)}
                className={`w-full py-2 px-3 rounded-xl text-xs font-bold outline-hidden border ${
                  isDark
                    ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                    : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                }`}
              >
                {[1, 2, 3, 4, 5, 6, 10, 12].map((n) => (
                  <option key={n} value={n}>
                    {n}x sem juros
                  </option>
                ))}
              </select>
            </div>

            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div>
                <span
                  className={`text-sm font-bold block ${
                    isDark ? 'text-slate-300' : 'text-black'
                  }`}
                >
                  Aceitar Débito
                </span>
                <span className="text-sm leading-relaxed text-black dark:text-slate-300 block">
                  Cartão de débito à vista no MP (mesmo desconto do PIX)
                </span>
              </div>
              <input
                type="checkbox"
                checked={aceitaDebito}
                onChange={(e) => setAceitaDebito(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* Bloco 3.5 (Exclusivo Super Admin): Cofre Privado de Credenciais da Plataforma */}
        {ehSuperAdmin && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h4
                className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                <Shield className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Cofre Privado de Credenciais da Plataforma (RLS Restrito)</span>
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAbaCredenciais('producao')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    abaCredenciais === 'producao'
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                      : isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-300'
                        : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  Produção
                </button>
                <button
                  type="button"
                  onClick={() => setAbaCredenciais('sandbox')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    abaCredenciais === 'sandbox'
                      ? 'bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-300'
                      : isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-300'
                        : 'bg-slate-100 border-slate-300 text-slate-700'
                  }`}
                >
                  Sandbox (Homologação)
                </button>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-black dark:text-slate-300 mb-3">
              Armazenado na tabela isolada <code>plataforma_credenciais_privadas</code>, acessível apenas pelo Super Admin e pelas Edge Functions.
            </p>

            {abaCredenciais === 'producao' ? (
              <div
                className={`p-4 rounded-xl border space-y-5 ${
                  isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
                }`}
              >
                {/* Produção: Mercado Pago Plataforma */}
                <div className="space-y-3">
                  <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-emerald-400' : 'text-emerald-800'}`}>
                    Mercado Pago Plataforma — Produção (Assinaturas &amp; Recargas WhatsApp)
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Public Key (Produção)
                      </label>
                      <input
                        type="text"
                        placeholder="APP_USR-..."
                        value={mpProdPublicKey}
                        onChange={(e) => setMpProdPublicKey(e.target.value)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Webhook Secret (Produção)
                      </label>
                      <input
                        type="password"
                        placeholder="Chave secreta MP Produção"
                        value={mpProdWebhookSecret}
                        onChange={(e) => setMpProdWebhookSecret(e.target.value)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Access Token (Produção)
                    </label>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={mostrarMpProdToken ? 'text' : 'password'}
                          placeholder="APP_USR-..."
                          value={mpProdAccessToken}
                          onChange={(e) => {
                            setMpProdAccessToken(e.target.value);
                            setStatusMpProd(null);
                          }}
                          className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarMpProdToken(!mostrarMpProdToken)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300 cursor-pointer"
                          title={mostrarMpProdToken ? 'Ocultar token' : 'Exibir token'}
                        >
                          {mostrarMpProdToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleTestarMp('production')}
                        disabled={testandoMpProd || !mpProdAccessToken.trim()}
                        className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isDark
                            ? 'bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700'
                            : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                        } disabled:opacity-50`}
                      >
                        {testandoMpProd ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                            <span>Validando...</span>
                          </>
                        ) : (
                          <>
                            <Shield className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Testar Credencial MP</span>
                          </>
                        )}
                      </button>
                    </div>
                    {statusMpProd && (
                      <div
                        className={`p-2.5 mt-2 rounded-xl flex items-center gap-2 text-xs ${
                          statusMpProd.sucesso
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {statusMpProd.sucesso ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                        <span>{statusMpProd.mensagem}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Produção: Mercado Livre App */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-3">
                  <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                    Mercado Livre App — Produção (OAuth2 Global)
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        ML Client ID (App ID)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: 1234567890123456"
                        value={mlProdClientId}
                        onChange={(e) => setMlProdClientId(e.target.value)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        ML Client Secret
                      </label>
                      <div className="relative">
                        <input
                          type={mostrarMlProdSecret ? 'text' : 'password'}
                          placeholder="Client Secret de Produção"
                          value={mlProdClientSecret}
                          onChange={(e) => setMlProdClientSecret(e.target.value)}
                          className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarMlProdSecret(!mostrarMlProdSecret)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                        >
                          {mostrarMlProdSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Produção: Shopee Partner */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-3">
                  <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-orange-400' : 'text-orange-700'}`}>
                    Shopee Open Platform — Produção (partner.shopeemobile.com)
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Shopee Partner ID (Live)
                      </label>
                      <input
                        type="text"
                        placeholder="Ex: 2001234"
                        value={shopeeProdPartnerId}
                        onChange={(e) => setShopeeProdPartnerId(e.target.value)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Shopee Partner Key (Live)
                      </label>
                      <div className="relative">
                        <input
                          type={mostrarShopeeProdKey ? 'text' : 'password'}
                          placeholder="Partner Key de Produção"
                          value={shopeeProdPartnerKey}
                          onChange={(e) => setShopeeProdPartnerKey(e.target.value)}
                          className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarShopeeProdKey(!mostrarShopeeProdKey)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                        >
                          {mostrarShopeeProdKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* URL do Webhook Mercado Pago da Plataforma */}
                <div
                  className={`p-3 rounded-xl border space-y-1.5 ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <label className="block text-sm font-bold text-black dark:text-slate-300 mb-1">
                    URL de Notificação Webhook Mercado Pago (IPN / Webhooks v2)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={mpWebhookCallbackUrl}
                      className={`min-w-0 flex-1 px-3 py-2 sm:py-1.5 text-xs rounded-lg border font-mono select-all ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-emerald-400'
                          : 'bg-slate-50 border-slate-300 text-emerald-800'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => copiarParaClipboard(mpWebhookCallbackUrl, setCopiadoMpWebhook)}
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiadoMpWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiadoMpWebhook ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`p-4 rounded-xl border space-y-5 ${
                  isDark ? 'bg-slate-800 border-amber-700/50' : 'bg-amber-50/40 border-amber-300'
                }`}
              >
                {/* Sandbox: Mercado Pago */}
                <div className="space-y-3">
                  <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                    Mercado Pago Sandbox (Testes Super Admin)
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Public Key (Sandbox)
                      </label>
                      <input
                        type="text"
                        placeholder="TEST-..."
                        value={mpSandboxPublicKey}
                        onChange={(e) => setMpSandboxPublicKey(e.target.value)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                        Webhook Secret (Sandbox)
                      </label>
                      <input
                        type="password"
                        placeholder="Chave secreta MP Sandbox"
                        value={mpSandboxWebhookSecret}
                        onChange={(e) => setMpSandboxWebhookSecret(e.target.value)}
                        className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                        }`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Access Token (Sandbox)
                    </label>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={mostrarMpSandboxToken ? 'text' : 'password'}
                          placeholder="TEST-..."
                          value={mpSandboxAccessToken}
                          onChange={(e) => {
                            setMpSandboxAccessToken(e.target.value);
                            setStatusMpSandbox(null);
                          }}
                          className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                            isDark
                              ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                              : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarMpSandboxToken(!mostrarMpSandboxToken)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                        >
                          {mostrarMpSandboxToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleTestarMp('sandbox')}
                        disabled={testandoMpSandbox || !mpSandboxAccessToken.trim()}
                        className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isDark
                            ? 'bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700'
                            : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                        } disabled:opacity-50`}
                      >
                        {testandoMpSandbox ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
                            <span>Validando...</span>
                          </>
                        ) : (
                          <>
                            <Shield className="w-3.5 h-3.5 text-amber-500" />
                            <span>Testar Sandbox MP</span>
                          </>
                        )}
                      </button>
                    </div>
                    {statusMpSandbox && (
                      <div
                        className={`p-2.5 mt-2 rounded-xl flex items-center gap-2 text-xs ${
                          statusMpSandbox.sucesso
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {statusMpSandbox.sucesso ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                        <span>{statusMpSandbox.mensagem}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sandbox: Mercado Livre & Shopee */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2.5">
                    <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                      Mercado Livre Sandbox
                    </h5>
                    <input
                      type="text"
                      placeholder="ML Sandbox Client ID"
                      value={mlSandboxClientId}
                      onChange={(e) => setMlSandboxClientId(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                          : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                      }`}
                    />
                    <div className="relative">
                      <input
                        type={mostrarMlSandboxSecret ? 'text' : 'password'}
                        placeholder="ML Sandbox Client Secret"
                        value={mlSandboxClientSecret}
                        onChange={(e) => setMlSandboxClientSecret(e.target.value)}
                        className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarMlSandboxSecret(!mostrarMlSandboxSecret)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                      >
                        {mostrarMlSandboxSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                      Shopee Sandbox (test-stable)
                    </h5>
                    <input
                      type="text"
                      placeholder="Shopee Sandbox Partner ID"
                      value={shopeeSandboxPartnerId}
                      onChange={(e) => setShopeeSandboxPartnerId(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                          : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                      }`}
                    />
                    <div className="relative">
                      <input
                        type={mostrarShopeeSandboxKey ? 'text' : 'password'}
                        placeholder="Shopee Sandbox Partner Key"
                        value={shopeeSandboxPartnerKey}
                        onChange={(e) => setShopeeSandboxPartnerKey(e.target.value)}
                        className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarShopeeSandboxKey(!mostrarShopeeSandboxKey)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                      >
                        {mostrarShopeeSandboxKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Sandbox: Uber Direct & Melhor Envio */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-3">
                  <h5 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-amber-300' : 'text-amber-800'}`}>
                    Logística Sandbox — Uber Direct &amp; Melhor Envio
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      placeholder="Uber Sandbox Customer ID"
                      value={uberSandboxCustomerId}
                      onChange={(e) => setUberSandboxCustomerId(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                          : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                      }`}
                    />
                    <input
                      type="text"
                      placeholder="Uber Sandbox Client ID"
                      value={uberSandboxClientId}
                      onChange={(e) => setUberSandboxClientId(e.target.value)}
                      className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                        isDark
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                          : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                      }`}
                    />
                    <div className="relative">
                      <input
                        type={mostrarUberSandboxSecret ? 'text' : 'password'}
                        placeholder="Uber Sandbox Client Secret"
                        value={uberSandboxClientSecret}
                        onChange={(e) => setUberSandboxClientSecret(e.target.value)}
                        className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarUberSandboxSecret(!mostrarUberSandboxSecret)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                      >
                        {mostrarUberSandboxSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className={`block text-sm font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Melhor Envio Sandbox Token (sandbox.melhorenvio.com.br)
                    </label>
                    <div className="relative">
                      <input
                        type={mostrarMeSandboxToken ? 'text' : 'password'}
                        placeholder="Token JWT Sandbox do Melhor Envio (eyJ...)"
                        value={melhorEnvioSandboxToken}
                        onChange={(e) => setMelhorEnvioSandboxToken(e.target.value)}
                        className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                          isDark
                            ? 'bg-slate-950 border-slate-700 text-white focus:border-amber-500'
                            : 'bg-white border-slate-300 text-slate-900 focus:border-amber-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarMeSandboxToken(!mostrarMeSandboxToken)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                      >
                        {mostrarMeSandboxToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bloco 4: Carteira Pré-Paga & Motor Híbrido WhatsApp */}
        <div>
          <h4
            className={`text-xs font-black uppercase tracking-wider mb-2 flex items-center gap-1.5 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 text-emerald-500" />
            <span>Carteira Pré-Paga & Tarifação WhatsApp Cloud API</span>
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Tarifa por Disparo Ativo (R$)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={custoDisparoWhatsapp}
                  onChange={(e) => setCustoDisparoWhatsapp(parseFloat(e.target.value) || 0)}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Valor debitado da carteira por template enviado fora da janela de 24h.
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Recarga Mínima via Pix (R$)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                <input
                  type="number"
                  step="1.00"
                  min="1"
                  required
                  value={valorMinimoRecargaWhatsapp}
                  onChange={(e) => setValorMinimoRecargaWhatsapp(parseFloat(e.target.value) || 10)}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Depósito mínimo exigido para recarregar créditos na carteira.
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border space-y-1 shadow-2xs ${
                isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label
                className={`text-sm font-bold block ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Bônus Inicial Trial (R$)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-xs text-black dark:text-slate-300 font-bold">R$</span>
                <input
                  type="number"
                  step="0.50"
                  min="0"
                  required
                  value={creditoBonusTrialWhatsapp}
                  onChange={(e) => setCreditoBonusTrialWhatsapp(parseFloat(e.target.value) || 0)}
                  className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-bold outline-hidden border ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>
              <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                Cortesia inicial (válida nos 7 primeiros dias de degustação).
              </p>
            </div>
          </div>
        </div>

        {/* Bloco 5: Infraestrutura Meta Cloud API (WhatsApp Oficial) */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h4
              className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${
                isDark ? 'text-slate-300' : 'text-black'
              }`}
            >
              <Phone className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Infraestrutura Meta Cloud API (WhatsApp Oficial)</span>
            </h4>
            <a
              href="https://developers.facebook.com/apps/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
            >
              <span>Portal Meta Developers</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div
            className={`p-4 rounded-xl border space-y-4 ${
              isDark ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  className={`block text-sm font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-black'
                  }`}
                >
                  Phone Number ID
                </label>
                <input
                  type="text"
                  placeholder="Ex: 104523991283..."
                  value={metaPhoneNumberId}
                  onChange={(e) => setMetaPhoneNumberId(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>

              <div>
                <label
                  className={`block text-sm font-bold mb-1 ${
                    isDark ? 'text-slate-300' : 'text-black'
                  }`}
                >
                  WhatsApp Business Account ID (WABA)
                </label>
                <input
                  type="text"
                  placeholder="Ex: 109283746501..."
                  value={metaWabaId}
                  onChange={(e) => setMetaWabaId(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>
            </div>

            {/* Token de Acesso Meta */}
            <div>
              <label
                className={`block text-sm font-bold mb-1 ${
                  isDark ? 'text-slate-300' : 'text-black'
                }`}
              >
                Token Permanente de Usuário do Sistema (System User Token)
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={mostrarMetaToken ? 'text' : 'password'}
                    placeholder="EAA..."
                    value={metaAccessToken}
                    onChange={(e) => setMetaAccessToken(e.target.value)}
                    className={`w-full pl-3 pr-10 py-2 text-xs rounded-xl border outline-hidden font-mono ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-white focus:border-emerald-500'
                        : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarMetaToken(!mostrarMetaToken)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300 cursor-pointer"
                    title={mostrarMetaToken ? 'Ocultar token' : 'Exibir token'}
                  >
                    {mostrarMetaToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleTestarMeta}
                  disabled={testandoMeta || !metaPhoneNumberId || !metaAccessToken}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isDark
                      ? 'bg-slate-900 hover:bg-slate-700 text-slate-200 border border-slate-700'
                      : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                  } disabled:opacity-50`}
                >
                  {testandoMeta ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                      <span>Validando...</span>
                    </>
                  ) : (
                    <>
                      <Shield className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Testar Meta API</span>
                    </>
                  )}
                </button>
              </div>

              {/* Feedback Teste Meta */}
              {statusMeta && (
                <div
                  className={`p-2.5 mt-2 rounded-xl flex items-center gap-2 text-xs ${
                    statusMeta.sucesso
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20'
                  }`}
                >
                  {statusMeta.sucesso ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{statusMeta.mensagem}</span>
                </div>
              )}
            </div>

            {/* Configuração de Webhook */}
            <div
              className={`p-3.5 rounded-xl border space-y-3 ${
                isDark
                  ? 'bg-slate-950 border-slate-700 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-bold text-emerald-500 uppercase tracking-wider">
                  Configuração de Webhook no Painel da Meta
                </span>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-sm font-bold text-black dark:text-slate-300 mb-1">
                    Callback URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={webhookCallbackUrl}
                      className={`min-w-0 flex-1 px-3 py-2 sm:py-1.5 text-xs rounded-lg border font-mono select-all ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-emerald-400'
                          : 'bg-slate-50 border-slate-300 text-emerald-800'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => copiarParaClipboard(webhookCallbackUrl, setCopiadoUrl)}
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiadoUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiadoUrl ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-black dark:text-slate-300 mb-1">
                    Verify Token
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={metaVerifyToken}
                      onChange={(e) => setMetaVerifyToken(e.target.value)}
                      className={`min-w-0 flex-1 px-3 py-2 sm:py-1.5 text-xs rounded-lg border font-mono ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-white'
                          : 'bg-slate-50 border-slate-300 text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => copiarParaClipboard(metaVerifyToken, setCopiadoToken)}
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiadoToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiadoToken ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <p className="text-sm text-black dark:text-slate-300 leading-relaxed">
                💡 No portal <strong>Meta for Developers &gt; WhatsApp &gt; Configuração &gt; Webhook</strong>, insira a URL e Token acima. Depois, em <strong>Campos do Webhook</strong>, assine o campo <code>messages</code>.
              </p>
            </div>

            {/* Domínio / URL Pública dos Links (WhatsApp & Catálogo) */}
            <div
              className={`p-3.5 rounded-xl border space-y-3 ${
                isDark
                  ? 'bg-slate-950 border-slate-700 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-bold text-emerald-500 uppercase tracking-wider">
                  DOMÍNIO / URL PÚBLICA DOS LINKS (WHATSAPP &amp; CATÁLOGO)
                </span>
              </div>

              <div className="space-y-2">
                <div>
                  <label
                    htmlFor="input-url-publica-sistema"
                    className="block text-sm font-bold text-black dark:text-slate-300 mb-1"
                  >
                    URL Base Pública do Sistema
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="input-url-publica-sistema"
                      type="url"
                      value={urlPublicaSistema}
                      onChange={(e) => setUrlPublicaSistema(e.target.value)}
                      placeholder={getFallbackPublicAppUrl() || 'https://seu-dominio.com'} // 🔴 [ALTERAÇÃO] Remove placeholder fixo rubi.ia.br
                      className={`min-w-0 flex-1 px-3 py-2 sm:py-1.5 text-xs rounded-lg border font-mono focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-white placeholder:text-slate-500'
                          : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => copiarParaClipboard(normalizePublicAppUrl(urlPublicaSistema), setCopiadoUrlPublica)}
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiadoUrlPublica ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiadoUrlPublica ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Atalhos rápidos:
                  </span>
                  {Array.from(new Set([getFallbackPublicAppUrl(), 'http://localhost:3000'].filter(Boolean))).map((urlAtalho) => ( // 🔴 [ALTERAÇÃO] Atalhos dinâmicos sem domínio hardcoded rubi.ia.br
                    <button
                      key={urlAtalho}
                      type="button"
                      onClick={() => setUrlPublicaSistema(urlAtalho)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition cursor-pointer ${
                        normalizePublicAppUrl(urlPublicaSistema) === urlAtalho
                          ? 'bg-emerald-300 text-black border-emerald-400 font-bold'
                          : isDark
                          ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900'
                      }`}
                    >
                      {urlAtalho}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-xs sm:text-sm text-black dark:text-slate-300 leading-relaxed">
                {/* 🔴 [ALTERAÇÃO] Exibe URL resolvida dinamicamente (banco ou fallback local) */}
                Todos os links enviados via WhatsApp (confirmação de agendamento, cronograma de combos, recibos e catálogo) usarão este endereço base oficial (<code>{getPublicAppUrl()}</code>).
              </p>
            </div>
          </div>
        </div>

        {/* Rodapé com Botão Salvar Padrão HUBI (Verde Esmeralda) */}
        <div
          className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-3 border-t ${
            isDark ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="text-sm font-medium text-black dark:text-slate-300 flex items-start sm:items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5 sm:mt-0" />
            <span>As mudanças refletirão imediatamente em toda a infraestrutura e checkouts da Rubi.</span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {ehSuperAdmin && (
              <button
                type="button"
                onClick={() => navigate('/area-hubi')}
                className={`w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg flex items-center justify-center gap-2 transition cursor-pointer text-xs shadow-sm border ${
                  isDark
                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-100 font-semibold'
                    : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-black font-semibold'
                }`}
              >
                <Gauge className="w-3.5 h-3.5" />
                <span>Área Rubi</span>
              </button>
            )}
          </div>
        </div>
      </form>

      {ehSuperAdmin && <CardConfigFiscalSuperAdmin />}
    </div>
  );
};
