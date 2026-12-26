import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft,
  MapPin,
  Store, Bike,
  HelpCircle,
  Save,
  Check,
  CheckCircle2,
  Loader2,
  Key,
  ShieldCheck,
  Building2,
  AlertCircle,
  Gift,
  Package,
  X,
  Navigation,
  ChevronRight,
  Layers,
  PackageCheck,
  Plus,
  Trash2,
  Edit2,
  Globe,
  Phone,
  ExternalLink,
  Home
} from 'lucide-react';
import { MoneyInput } from '../ui/MoneyInput';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { ShippingOrchestrator, RAIO_MAXIMO_PADRAO_FRETE_PROPRIO_KM } from '../../services/shippingOrchestrator';
import { LojaShippingConfig, AppEntrega, Transportadora } from '../../types/shipping';
import { ModalTutorialUberDirect } from './ModalTutorialUberDirect';
import { ModalTutorialMelhorEnvio } from './ModalTutorialMelhorEnvio';
import { ModalConfirmacaoExclusao } from '../ModalConfirmacaoExclusao';
import { notificarConfiguracaoSalvaParaOnboarding } from '../../services/onboardingSetupService';
import { coordenadasValidas, obterCoordenadasPorCepOuEndereco } from '../../utils/geoUtils';

export const ShippingSettingsScreen: React.FC = () => {
  const { loja } = useAuth();
  const navigate = useNavigate();
  const { mostrarSucesso, mostrarErro } = useFeedbackModal();

  const [carregando, setCarregando] = useState<boolean>(true);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [sucesso, setSucesso] = useState<boolean>(false);
  const [erroMsg, setErroMsg] = useState<string | null>(null);

  const [modalExclusaoConfig, setModalExclusaoConfig] = useState<{
    aberto: boolean;
    titulo: string;
    mensagem: string;
    nomeItem?: string;
    aoConfirmar: () => void | Promise<void>;
  }>({
    aberto: false,
    titulo: '',
    mensagem: '',
    aoConfirmar: () => {}
  });

  // Modais de tutorial
  const [modalUberAberto, setModalUberAberto] = useState<boolean>(false);
  const [modalMelhorEnvioAberto, setModalMelhorEnvioAberto] = useState<boolean>(false);

  // 6. Gestão de Apps de Corrida (apps_entrega)
  const [appsEntrega, setAppsEntrega] = useState<AppEntrega[]>([]);
  const [novoAppNome, setNovoAppNome] = useState<string>('');
  const [salvandoApp, setSalvandoApp] = useState<boolean>(false);

  // 7. Gestão de Transportadoras (transportadoras)
  const [transportadoras, setTransportadoras] = useState<Transportadora[]>([]);
  const [modalTranspAberto, setModalTranspAberto] = useState<boolean>(false);
  const [transpEditando, setTranspEditando] = useState<Transportadora | null>(null);
  const [transpNome, setTranspNome] = useState<string>('');
  const [transpSite, setTranspSite] = useState<string>('');
  const [transpUrlRastreio, setTranspUrlRastreio] = useState<string>('');
  const [transpContato, setTranspContato] = useState<string>('');
  const [transpTelefone, setTranspTelefone] = useState<string>('');
  const [transpWhatsapp, setTranspWhatsapp] = useState<string>('');
  const [transpObservacoes, setTranspObservacoes] = useState<string>('');
  const [salvandoTransp, setSalvandoTransp] = useState<boolean>(false);


  // Estados dos Campos
  // 1. Origem
  const [origemCep, setOrigemCep] = useState<string>('');
  const [origemLogradouro, setOrigemLogradouro] = useState<string>('');
  const [origemNumero, setOrigemNumero] = useState<string>('');
  const [origemComplemento, setOrigemComplemento] = useState<string>('');
  const [origemBairro, setOrigemBairro] = useState<string>('');
  const [origemCidade, setOrigemCidade] = useState<string>('');
  const [origemUf, setOrigemUf] = useState<string>('');
  const [origemLatitude, setOrigemLatitude] = useState<string>('');
  const [origemLongitude, setOrigemLongitude] = useState<string>('');
  const [buscandoCep, setBuscandoCep] = useState<boolean>(false);
  const origemEnderecoSalvoRef = useRef<string>('');

  // 2. Uber Direct
  const [uberAtivo, setUberAtivo] = useState<boolean>(false);
  const [uberCustomerId, setUberCustomerId] = useState<string>('');
  const [uberClientId, setUberClientId] = useState<string>('');
  const [uberClientSecret, setUberClientSecret] = useState<string>('');

  // Frete Próprio da Loja
  const [freteProprioAtivo, setFreteProprioAtivo] = useState<boolean>(false);
  const [freteProprioNome, setFreteProprioNome] = useState<string>('Entrega Própria da Loja');
  const [freteProprioTipoCobranca, setFreteProprioTipoCobranca] = useState<'fixo' | 'manual' | 'gratis'>('fixo');
  const [freteProprioValorPadrao, setFreteProprioValorPadrao] = useState<string>('0.00');
  const [freteProprioPrazoEstimado, setFreteProprioPrazoEstimado] = useState<string>('Mesmo dia ou até 24h');
  const [freteProprioRaioMaximoKm, setFreteProprioRaioMaximoKm] = useState<string>(RAIO_MAXIMO_PADRAO_FRETE_PROPRIO_KM.toFixed(2));

  // 3. Melhor Envio
  const [melhorEnvioAtivo, setMelhorEnvioAtivo] = useState<boolean>(false);
  const [melhorEnvioToken, setMelhorEnvioToken] = useState<string>('');
  const [embalagemPadraoPesoKg, setEmbalagemPadraoPesoKg] = useState<string>('0.3');
  const [embalagemPadraoAlturaCm, setEmbalagemPadraoAlturaCm] = useState<string>('4');
  const [embalagemPadraoLarguraCm, setEmbalagemPadraoLarguraCm] = useState<string>('12');
  const [embalagemPadraoComprimentoCm, setEmbalagemPadraoComprimentoCm] = useState<string>('17');
  const [limiteDeclaracaoConteudo, setLimiteDeclaracaoConteudo] = useState<string>('1000.00');

  // 4. Retirada
  const [permiteRetiradaLoja, setPermiteRetiradaLoja] = useState<boolean>(true);
  const [retiradaBalcaoAtiva, setRetiradaBalcaoAtiva] = useState<boolean>(true);

  // 5. Frete Grátis com Subsídio em Upgrade
  const [freteGratisAtivo, setFreteGratisAtivo] = useState<boolean>(false);
  const [freteGratisValorMinimo, setFreteGratisValorMinimo] = useState<string>('');

  // Atendimento a Domicílio & Visita Técnica
  const [taxaPadraoDomicilio, setTaxaPadraoDomicilio] = useState<number | string>(0);
  const [abaterTaxaDomicilioAoFechar, setAbaterTaxaDomicilioAoFechar] = useState<boolean>(false);

  const [snapshotInicial, setSnapshotInicial] = useState<string>('');

  const snapshotAtual = useMemo(
    () =>
      JSON.stringify({
        origemCep: origemCep.replace(/\D/g, ''),
        origemLogradouro: origemLogradouro.trim(),
        origemNumero: origemNumero.trim(),
        origemComplemento: origemComplemento.trim(),
        origemBairro: origemBairro.trim(),
        origemCidade: origemCidade.trim(),
        origemUf: origemUf.trim().toUpperCase(),
        uberAtivo: Boolean(uberAtivo),
        uberCustomerId: uberCustomerId.trim(),
        uberClientId: uberClientId.trim(),
        uberClientSecret: uberClientSecret.trim(),
        freteProprioAtivo: Boolean(freteProprioAtivo),
        freteProprioNome: freteProprioNome.trim(),
        freteProprioTipoCobranca,
        freteProprioValorPadrao: freteProprioValorPadrao.trim(),
        freteProprioPrazoEstimado: freteProprioPrazoEstimado.trim(),
        freteProprioRaioMaximoKm: freteProprioRaioMaximoKm.trim(),
        melhorEnvioAtivo: Boolean(melhorEnvioAtivo),
        melhorEnvioToken: melhorEnvioToken.trim(),
        embalagemPadraoPesoKg: embalagemPadraoPesoKg.trim(),
        embalagemPadraoAlturaCm: embalagemPadraoAlturaCm.trim(),
        embalagemPadraoLarguraCm: embalagemPadraoLarguraCm.trim(),
        embalagemPadraoComprimentoCm: embalagemPadraoComprimentoCm.trim(),
        limiteDeclaracaoConteudo: limiteDeclaracaoConteudo.trim(),
        retiradaBalcaoAtiva: Boolean(retiradaBalcaoAtiva),
        freteGratisAtivo: Boolean(freteGratisAtivo),
        freteGratisValorMinimo: freteGratisValorMinimo.trim(),
        taxaPadraoDomicilio: String(taxaPadraoDomicilio ?? '0'),
        abaterTaxaDomicilioAoFechar: Boolean(abaterTaxaDomicilioAoFechar),
      }),
    [
      origemCep,
      origemLogradouro,
      origemNumero,
      origemComplemento,
      origemBairro,
      origemCidade,
      origemUf,
      uberAtivo,
      uberCustomerId,
      uberClientId,
      uberClientSecret,
      freteProprioAtivo,
      freteProprioNome,
      freteProprioTipoCobranca,
      freteProprioValorPadrao,
      freteProprioPrazoEstimado,
      freteProprioRaioMaximoKm,
      melhorEnvioAtivo,
      melhorEnvioToken,
      embalagemPadraoPesoKg,
      embalagemPadraoAlturaCm,
      embalagemPadraoLarguraCm,
      embalagemPadraoComprimentoCm,
      limiteDeclaracaoConteudo,
      retiradaBalcaoAtiva,
      freteGratisAtivo,
      freteGratisValorMinimo,
      taxaPadraoDomicilio,
      abaterTaxaDomicilioAoFechar,
    ]
  );

  const isDirty = Boolean(!carregando && snapshotInicial && snapshotAtual !== snapshotInicial);

  const isDirtyTransp = useMemo(() => {
    if (!modalTranspAberto) return false;
    if (!transpEditando) {
      return Boolean(transpNome.trim());
    }
    return (
      transpNome.trim() !== (transpEditando.nome || '').trim() ||
      transpSite.trim() !== (transpEditando.site || '').trim() ||
      transpUrlRastreio.trim() !== (transpEditando.url_rastreio || '').trim() ||
      transpContato.trim() !== (transpEditando.pessoa_contato || '').trim() ||
      transpTelefone.trim() !== (transpEditando.telefone || '').trim() ||
      transpWhatsapp.trim() !== (transpEditando.whatsapp || '').trim() ||
      transpObservacoes.trim() !== (transpEditando.observacoes || '').trim()
    );
  }, [
    modalTranspAberto,
    transpEditando,
    transpNome,
    transpSite,
    transpUrlRastreio,
    transpContato,
    transpTelefone,
    transpWhatsapp,
    transpObservacoes,
  ]);

  // Carregar configurações
  useEffect(() => {
    let ativo = true;

    async function carregarDados() {
      if (!loja?.id) return;
      setCarregando(true);
      setErroMsg(null);

      try {
        const [config, apps, transps] = await Promise.all([
          ShippingOrchestrator.buscarConfigLoja(loja.id),
          ShippingOrchestrator.listarAppsEntrega(loja.id),
          ShippingOrchestrator.listarTransportadoras(loja.id)
        ]);

        if (ativo) {
          setAppsEntrega(apps);
          setTransportadoras(transps);
        }

        if (ativo && config) {
          setOrigemCep(config.origem_cep || '');
          setOrigemLogradouro(config.origem_logradouro || '');
          setOrigemNumero(config.origem_numero || '');
          setOrigemComplemento(config.origem_complemento || '');
          setOrigemBairro(config.origem_bairro || '');
          setOrigemCidade(config.origem_cidade || '');
          setOrigemUf(config.origem_uf || '');
          setOrigemLatitude(config.origem_latitude != null ? String(config.origem_latitude) : '');
          setOrigemLongitude(config.origem_longitude != null ? String(config.origem_longitude) : '');
          origemEnderecoSalvoRef.current = [
            (config.origem_cep || '').replace(/\D/g, ''),
            (config.origem_logradouro || '').trim(),
            (config.origem_numero || '').trim(),
            (config.origem_bairro || '').trim(),
            (config.origem_cidade || '').trim(),
            (config.origem_uf || '').trim().toUpperCase()
          ].join('|');

          setUberAtivo(Boolean(config.uber_ativo));
          setUberCustomerId(config.uber_customer_id || '');
          setUberClientId(config.uber_client_id || '');
          setUberClientSecret(config.uber_client_secret || '');

          setFreteProprioAtivo(Boolean((config as any).frete_proprio_ativo));
          setFreteProprioNome((config as any).frete_proprio_nome || 'Entrega Própria da Loja');
          setFreteProprioTipoCobranca((config as any).frete_proprio_tipo_cobranca || 'fixo');
          if ((config as any).frete_proprio_valor_padrao != null) setFreteProprioValorPadrao(String((config as any).frete_proprio_valor_padrao));
          setFreteProprioPrazoEstimado((config as any).frete_proprio_prazo_estimado || 'Mesmo dia ou até 24h');
          const raioResolvido = ShippingOrchestrator.resolverRaioMaximoFreteProprioKm(
            config,
            loja?.configuracoes_extras ?? null
          );
          setFreteProprioRaioMaximoKm(raioResolvido.toFixed(2));

          if (config.id !== 'loja-base') {
            ShippingOrchestrator.sincronizarRaioECoordenadasOrigem(loja.id, {
              raioFallback: raioResolvido,
              origemFallback: {
                cep: loja.endereco_cep,
                logradouro: loja.endereco_logradouro,
                numero: loja.endereco_numero,
                bairro: loja.endereco_bairro,
                cidade: loja.endereco_cidade,
                uf: loja.endereco_estado
              }
            }).then((sincronizado) => {
              if (!ativo || !sincronizado) return;
              if (sincronizado.origem_latitude != null && sincronizado.origem_longitude != null) {
                setOrigemLatitude(String(sincronizado.origem_latitude));
                setOrigemLongitude(String(sincronizado.origem_longitude));
              }
            });
          }

          setMelhorEnvioAtivo(Boolean(config.melhor_envio_ativo));
          setMelhorEnvioToken(config.melhor_envio_token || '');
          if (config.embalagem_padrao_peso_kg != null) setEmbalagemPadraoPesoKg(String(config.embalagem_padrao_peso_kg));
          if (config.embalagem_padrao_altura_cm != null) setEmbalagemPadraoAlturaCm(String(config.embalagem_padrao_altura_cm));
          if (config.embalagem_padrao_largura_cm != null) setEmbalagemPadraoLarguraCm(String(config.embalagem_padrao_largura_cm));
          if (config.embalagem_padrao_comprimento_cm != null) setEmbalagemPadraoComprimentoCm(String(config.embalagem_padrao_comprimento_cm));
          setLimiteDeclaracaoConteudo(config.limite_declaracao_conteudo != null ? String(config.limite_declaracao_conteudo) : '1000.00');

          const retiradaAtiva = Boolean(config.retirada_balcao_ativa ?? config.retirada_loja_ativa ?? config.permite_retirada_loja ?? false);
          setPermiteRetiradaLoja(retiradaAtiva);
          setRetiradaBalcaoAtiva(retiradaAtiva);

          setFreteGratisAtivo(Boolean(config.frete_gratis_ativo));
          setFreteGratisValorMinimo(config.frete_gratis_valor_minimo != null ? String(config.frete_gratis_valor_minimo) : '');
        } else if (ativo && loja) {
          // Preenchimento inicial inteligente com os dados cadastrais da loja
          setOrigemCep(loja.endereco_cep || '');
          setOrigemLogradouro(loja.endereco_logradouro || '');
          setOrigemNumero(loja.endereco_numero || '');
          setOrigemComplemento(loja.endereco_complemento || '');
          setOrigemBairro(loja.endereco_bairro || '');
          setOrigemCidade(loja.endereco_cidade || '');
          setOrigemUf(loja.endereco_estado || '');
        }

        if (ativo && loja) {
          setTaxaPadraoDomicilio(Number(loja.taxa_padrao_domicilio ?? 0));
          setAbaterTaxaDomicilioAoFechar(Boolean(loja.abater_taxa_domicilio_ao_fechar));
        }

        if (ativo) {
          const snapCfg = config
            ? {
                origemCep: (config.origem_cep || '').replace(/\D/g, ''),
                origemLogradouro: (config.origem_logradouro || '').trim(),
                origemNumero: (config.origem_numero || '').trim(),
                origemComplemento: (config.origem_complemento || '').trim(),
                origemBairro: (config.origem_bairro || '').trim(),
                origemCidade: (config.origem_cidade || '').trim(),
                origemUf: (config.origem_uf || '').trim().toUpperCase(),
                uberAtivo: Boolean(config.uber_ativo),
                uberCustomerId: (config.uber_customer_id || '').trim(),
                uberClientId: (config.uber_client_id || '').trim(),
                uberClientSecret: (config.uber_client_secret || '').trim(),
                freteProprioAtivo: Boolean((config as any).frete_proprio_ativo),
                freteProprioNome: ((config as any).frete_proprio_nome || 'Entrega Própria da Loja').trim(),
                freteProprioTipoCobranca: (config as any).frete_proprio_tipo_cobranca || 'fixo',
                freteProprioValorPadrao: (
                  (config as any).frete_proprio_valor_padrao != null
                    ? String((config as any).frete_proprio_valor_padrao)
                    : '0.00'
                ).trim(),
                freteProprioPrazoEstimado: ((config as any).frete_proprio_prazo_estimado || 'Mesmo dia ou até 24h').trim(),
                freteProprioRaioMaximoKm: ShippingOrchestrator.resolverRaioMaximoFreteProprioKm(
                  config,
                  loja?.configuracoes_extras ?? null
                ).toFixed(2),
                melhorEnvioAtivo: Boolean(config.melhor_envio_ativo),
                melhorEnvioToken: (config.melhor_envio_token || '').trim(),
                embalagemPadraoPesoKg: (
                  config.embalagem_padrao_peso_kg != null ? String(config.embalagem_padrao_peso_kg) : '0.3'
                ).trim(),
                embalagemPadraoAlturaCm: (
                  config.embalagem_padrao_altura_cm != null ? String(config.embalagem_padrao_altura_cm) : '4'
                ).trim(),
                embalagemPadraoLarguraCm: (
                  config.embalagem_padrao_largura_cm != null ? String(config.embalagem_padrao_largura_cm) : '12'
                ).trim(),
                embalagemPadraoComprimentoCm: (
                  config.embalagem_padrao_comprimento_cm != null ? String(config.embalagem_padrao_comprimento_cm) : '17'
                ).trim(),
                limiteDeclaracaoConteudo: (
                  config.limite_declaracao_conteudo != null ? String(config.limite_declaracao_conteudo) : '1000.00'
                ).trim(),
                retiradaBalcaoAtiva: Boolean(
                  config.retirada_balcao_ativa ?? config.retirada_loja_ativa ?? config.permite_retirada_loja ?? false
                ),
                freteGratisAtivo: Boolean(config.frete_gratis_ativo),
                freteGratisValorMinimo: (
                  config.frete_gratis_valor_minimo != null ? String(config.frete_gratis_valor_minimo) : ''
                ).trim(),
              }
            : {
                origemCep: (loja?.endereco_cep || '').replace(/\D/g, ''),
                origemLogradouro: (loja?.endereco_logradouro || '').trim(),
                origemNumero: (loja?.endereco_numero || '').trim(),
                origemComplemento: (loja?.endereco_complemento || '').trim(),
                origemBairro: (loja?.endereco_bairro || '').trim(),
                origemCidade: (loja?.endereco_cidade || '').trim(),
                origemUf: (loja?.endereco_estado || '').trim().toUpperCase(),
                uberAtivo: false,
                uberCustomerId: '',
                uberClientId: '',
                uberClientSecret: '',
                freteProprioAtivo: false,
                freteProprioNome: 'Entrega Própria da Loja',
                freteProprioTipoCobranca: 'fixo',
                freteProprioValorPadrao: '0.00',
                freteProprioPrazoEstimado: 'Mesmo dia ou até 24h',
                freteProprioRaioMaximoKm: RAIO_MAXIMO_PADRAO_FRETE_PROPRIO_KM.toFixed(2),
                melhorEnvioAtivo: false,
                melhorEnvioToken: '',
                embalagemPadraoPesoKg: '0.3',
                embalagemPadraoAlturaCm: '4',
                embalagemPadraoLarguraCm: '12',
                embalagemPadraoComprimentoCm: '17',
                limiteDeclaracaoConteudo: '1000.00',
                retiradaBalcaoAtiva: true,
                freteGratisAtivo: false,
                freteGratisValorMinimo: '',
              };

          setSnapshotInicial(
            JSON.stringify({
              ...snapCfg,
              taxaPadraoDomicilio: String(Number(loja?.taxa_padrao_domicilio ?? 0)),
              abaterTaxaDomicilioAoFechar: Boolean(loja?.abater_taxa_domicilio_ao_fechar),
            })
          );
        }
      } catch (err: unknown) {
        if (ativo) {
          console.error('Erro ao carregar configurações de frete:', err);
          setErroMsg('Não foi possível carregar as configurações de frete.');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    carregarDados();

    return () => {
      ativo = false;
    };
  }, [loja]);

  // Consulta automática de CEP
  const handleBuscarCep = async (cepParaBuscar: string) => {
    const cepLimpo = cepParaBuscar.replace(/\D/g, '');
    if (cepLimpo.length !== 8) return;

    setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      const data = await res.json();
      if (!data.erro) {
        setOrigemLogradouro(data.logradouro || '');
        setOrigemBairro(data.bairro || '');
        setOrigemCidade(data.localidade || '');
        setOrigemUf(data.uf || '');
      }
    } catch (err) {
      console.warn('Erro ao consultar ViaCEP:', err);
    } finally {
      setBuscandoCep(false);
    }
  };

  // Funções CRUD de Apps de Corrida
  const handleCriarApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !novoAppNome.trim()) return;
    try {
      setSalvandoApp(true);
      await ShippingOrchestrator.criarAppEntrega(loja.id, novoAppNome.trim());
      const lista = await ShippingOrchestrator.listarAppsEntrega(loja.id);
      setAppsEntrega(lista);
      setNovoAppNome('');
      mostrarSucesso('Aplicativo de corrida cadastrado com sucesso!');
      notificarConfiguracaoSalvaParaOnboarding('apps_corrida');
    } catch (err) {
      mostrarErro(err instanceof Error ? err.message : 'Erro ao cadastrar aplicativo.');
    } finally {
      setSalvandoApp(false);
    }
  };

  const handleAlternarApp = async (app: AppEntrega) => {
    if (!loja?.id) return;
    try {
      const novoAtivo = !app.ativo;
      setAppsEntrega(prev => prev.map(a => a.id === app.id ? { ...a, ativo: novoAtivo } : a));
      await ShippingOrchestrator.atualizarAppEntrega(app.id, loja.id, { ativo: novoAtivo });
      mostrarSucesso(`Aplicativo ${novoAtivo ? 'ativado' : 'desativado'}.`);
    } catch (err) {
      mostrarErro(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleExcluirApp = async (app: AppEntrega) => {
    if (!loja?.id) return;
    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Aplicativo de Corrida',
      mensagem: 'Tem certeza que deseja remover este aplicativo de entrega rápida?',
      nomeItem: app.nome,
      aoConfirmar: async () => {
        try {
          await ShippingOrchestrator.excluirAppEntrega(app.id, loja.id);
          setAppsEntrega(prev => prev.filter(a => a.id !== app.id));
          mostrarSucesso('Aplicativo excluído com sucesso!');
        } catch (err) {
          mostrarErro(err instanceof Error ? err.message : 'Erro ao excluir aplicativo.');
        } finally {
          setModalExclusaoConfig(prev => ({ ...prev, aberto: false }));
        }
      }
    });
  };

  // Funções CRUD de Transportadoras
  const handleAbrirNovaTransp = () => {
    setTranspEditando(null);
    setTranspNome('');
    setTranspSite('');
    setTranspUrlRastreio('');
    setTranspContato('');
    setTranspTelefone('');
    setTranspWhatsapp('');
    setTranspObservacoes('');
    setModalTranspAberto(true);
  };

  const handleAbrirEditarTransp = (t: Transportadora) => {
    setTranspEditando(t);
    setTranspNome(t.nome || '');
    setTranspSite(t.site || '');
    setTranspUrlRastreio(t.url_rastreio || '');
    setTranspContato(t.pessoa_contato || '');
    setTranspTelefone(t.telefone || '');
    setTranspWhatsapp(t.whatsapp || '');
    setTranspObservacoes(t.observacoes || '');
    setModalTranspAberto(true);
  };

  const handleSalvarTransp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !transpNome.trim()) return;
    try {
      setSalvandoTransp(true);
      const dados = {
        nome: transpNome.trim(),
        site: transpSite.trim() || null,
        url_rastreio: transpUrlRastreio.trim() || null,
        pessoa_contato: transpContato.trim() || null,
        telefone: transpTelefone.trim() || null,
        whatsapp: transpWhatsapp.trim() || null,
        observacoes: transpObservacoes.trim() || null,
        ativo: transpEditando ? transpEditando.ativo : true
      };

      if (transpEditando) {
        await ShippingOrchestrator.atualizarTransportadora(transpEditando.id, loja.id, dados);
        mostrarSucesso('Transportadora atualizada com sucesso!');
      } else {
        await ShippingOrchestrator.criarTransportadora(loja.id, dados);
        mostrarSucesso('Transportadora cadastrada com sucesso!');
      }

      const lista = await ShippingOrchestrator.listarTransportadoras(loja.id);
      setTransportadoras(lista);
      setModalTranspAberto(false);
      setTranspEditando(null);
      notificarConfiguracaoSalvaParaOnboarding('transportadoras_manuais');
    } catch (err) {
      mostrarErro(err instanceof Error ? err.message : 'Erro ao salvar transportadora.');
    } finally {
      setSalvandoTransp(false);
    }
  };

  const handleAlternarTransp = async (t: Transportadora) => {
    if (!loja?.id) return;
    try {
      const novoAtivo = !t.ativo;
      setTransportadoras(prev => prev.map(item => item.id === t.id ? { ...item, ativo: novoAtivo } : item));
      await ShippingOrchestrator.atualizarTransportadora(t.id, loja.id, { ativo: novoAtivo });
      mostrarSucesso(`Transportadora ${novoAtivo ? 'ativada' : 'desativada'}.`);
    } catch (err) {
      mostrarErro(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleExcluirTransp = async (t: Transportadora) => {
    if (!loja?.id) return;
    setModalExclusaoConfig({
      aberto: true,
      titulo: 'Excluir Transportadora',
      mensagem: 'Tem certeza que deseja remover esta empresa transportadora?',
      nomeItem: t.nome,
      aoConfirmar: async () => {
        try {
          await ShippingOrchestrator.excluirTransportadora(t.id, loja.id);
          setTransportadoras(prev => prev.filter(item => item.id !== t.id));
          mostrarSucesso('Transportadora excluída com sucesso!');
        } catch (err) {
          mostrarErro(err instanceof Error ? err.message : 'Erro ao excluir transportadora.');
        } finally {
          setModalExclusaoConfig(prev => ({ ...prev, aberto: false }));
        }
      }
    });
  };

  const handleSalvar = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!loja?.id) return;

    setSalvando(true);
    setSucesso(false);
    setErroMsg(null);

    // Validações básicas de endereço
    if (!origemCep.trim() || !origemLogradouro.trim() || !origemNumero.trim() || !origemBairro.trim() || !origemCidade.trim() || !origemUf.trim()) {
      setErroMsg('Por favor, preencha todos os campos obrigatórios do Endereço de Origem da Loja.');
      setSalvando(false);
      return;
    }

    try {
      const cepOrigemLimpo = origemCep.replace(/\D/g, '');
      const assinaturaAtual = [
        cepOrigemLimpo,
        origemLogradouro.trim(),
        origemNumero.trim(),
        origemBairro.trim(),
        origemCidade.trim(),
        origemUf.trim().toUpperCase()
      ].join('|');

      let latFinal = coordenadasValidas(origemLatitude, origemLongitude) ? parseFloat(origemLatitude) : null;
      let lngFinal = coordenadasValidas(origemLatitude, origemLongitude) ? parseFloat(origemLongitude) : null;

      if (latFinal === null || lngFinal === null || assinaturaAtual !== origemEnderecoSalvoRef.current) {
        const linhaOrigem = [
          origemLogradouro.trim(),
          origemNumero.trim(),
          origemBairro.trim(),
          origemCidade.trim(),
          origemUf.trim().toUpperCase(),
          cepOrigemLimpo
        ]
          .filter(Boolean)
          .join(', ');
        const coordsResolvidas = await obterCoordenadasPorCepOuEndereco(cepOrigemLimpo, linhaOrigem, {
          logradouro: origemLogradouro.trim(),
          numero: origemNumero.trim(),
          bairro: origemBairro.trim(),
          cidade: origemCidade.trim(),
          uf: origemUf.trim().toUpperCase()
        });
        if (coordsResolvidas) {
          latFinal = coordsResolvidas.latitude;
          lngFinal = coordsResolvidas.longitude;
          setOrigemLatitude(String(coordsResolvidas.latitude));
          setOrigemLongitude(String(coordsResolvidas.longitude));
        }
      }

      const raioParsed = parseFloat(freteProprioRaioMaximoKm.replace(',', '.'));
      const raioFinal = Number.isFinite(raioParsed) && raioParsed > 0 ? raioParsed : RAIO_MAXIMO_PADRAO_FRETE_PROPRIO_KM;

      const payload: Partial<LojaShippingConfig> = {
        origem_cep: cepOrigemLimpo,
        origem_logradouro: origemLogradouro.trim(),
        origem_numero: origemNumero.trim(),
        origem_complemento: origemComplemento.trim() || null,
        origem_bairro: origemBairro.trim(),
        origem_cidade: origemCidade.trim(),
        origem_uf: origemUf.trim().toUpperCase(),
        origem_latitude: latFinal,
        origem_longitude: lngFinal,

        uber_ativo: uberAtivo,
        uber_sandbox_mode: false,
        uber_customer_id: uberCustomerId.trim() || null,
        uber_client_id: uberClientId.trim() || null,
        uber_client_secret: uberClientSecret.trim() || null,

        frete_proprio_ativo: freteProprioAtivo,
        frete_proprio_nome: freteProprioNome.trim() || 'Entrega Própria da Loja',
        frete_proprio_tipo_cobranca: freteProprioTipoCobranca,
        frete_proprio_valor_padrao: freteProprioTipoCobranca === 'gratis' ? 0 : (freteProprioValorPadrao.trim() ? parseFloat(freteProprioValorPadrao.replace(',', '.')) : 0),
        frete_proprio_prazo_estimado: freteProprioPrazoEstimado.trim() || 'A combinar',
        frete_proprio_raio_maximo_km: raioFinal,
        melhor_envio_ativo: melhorEnvioAtivo,
        melhor_envio_sandbox_mode: false,
        melhor_envio_token: melhorEnvioToken.trim() || null,
        embalagem_padrao_peso_kg: embalagemPadraoPesoKg.trim() ? parseFloat(embalagemPadraoPesoKg.replace(',', '.')) : 0.3,
        embalagem_padrao_altura_cm: embalagemPadraoAlturaCm.trim() ? parseFloat(embalagemPadraoAlturaCm.replace(',', '.')) : 4,
        embalagem_padrao_largura_cm: embalagemPadraoLarguraCm.trim() ? parseFloat(embalagemPadraoLarguraCm.replace(',', '.')) : 12,
        embalagem_padrao_comprimento_cm: embalagemPadraoComprimentoCm.trim() ? parseFloat(embalagemPadraoComprimentoCm.replace(',', '.')) : 17,
        limite_declaracao_conteudo: limiteDeclaracaoConteudo.trim() ? parseFloat(limiteDeclaracaoConteudo.replace(',', '.')) : 1000.00,

        permite_retirada_loja: retiradaBalcaoAtiva,
        retirada_balcao_ativa: retiradaBalcaoAtiva,

        frete_gratis_ativo: freteGratisAtivo,
        frete_gratis_valor_minimo: freteGratisValorMinimo.trim() ? parseFloat(freteGratisValorMinimo.replace(',', '.')) : 0
      };

      await ShippingOrchestrator.salvarConfigLoja(loja.id, payload);
      origemEnderecoSalvoRef.current = assinaturaAtual;

      await supabase
        .from('lojas')
        .update({
          taxa_padrao_domicilio: typeof taxaPadraoDomicilio === 'number'
            ? taxaPadraoDomicilio
            : (parseFloat(String(taxaPadraoDomicilio).replace(',', '.')) || 0.00),
          abater_taxa_domicilio_ao_fechar: Boolean(abaterTaxaDomicilioAoFechar)
        })
        .eq('id', loja.id);

      setSucesso(true);
      setSnapshotInicial(snapshotAtual);
      notificarConfiguracaoSalvaParaOnboarding('frete_entrega');
      setTimeout(() => setSucesso(false), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErroMsg(`Falha ao salvar configurações: ${msg}`);
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) {
    return (
      <div className="flex flex-col items-center justify-center p-12 space-y-4">
        <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Carregando configurações de frete e entrega...
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      {/* Modais de Tutorial Guiado */}
      <ModalTutorialUberDirect
        aberto={modalUberAberto}
        onClose={() => setModalUberAberto(false)}
      />
      <ModalTutorialMelhorEnvio
        aberto={modalMelhorEnvioAberto}
        onClose={() => setModalMelhorEnvioAberto(false)}
      />

      {/* Cabeçalho Fixo */}
      <div className="sticky top-0 z-20 -mx-6 px-6 py-4 backdrop-blur-md bg-white/95 dark:bg-slate-950/95 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate('/config')}
            className="p-2 rounded-xl transition cursor-pointer bg-white hover:bg-slate-100 text-black border-2 border-slate-300 dark:bg-[#000000] dark:hover:bg-slate-800 dark:text-white dark:border dark:border-slate-700 shrink-0"
            title="Voltar"
            aria-label="Voltar para Configurações"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Configurações de Frete e Entregas
            </h1>
            <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 mt-1">
              Configure o endereço de despacho, credenciais da Uber Direct e Melhor Envio para cotação automatizada.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSalvar()}
          disabled={!isDirty || salvando}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs border transition-all whitespace-nowrap shrink-0 ${
            isDirty && !salvando
              ? 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400 shadow-sm active:scale-95 cursor-pointer'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
          }`}
        >
          {salvando ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Salvando...</span>
            </>
          ) : sucesso && !isDirty ? (
            <>
              <Check className="w-4 h-4" />
              <span>Salvar Alterações</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Salvar Alterações</span>
            </>
          )}
        </button>
      </div>

      {erroMsg && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{erroMsg}</span>
        </div>
      )}

      <form onSubmit={handleSalvar} className="space-y-8">
        {/* BLOCO 1: Endereço de Origem da Loja */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                1. Endereço de Origem da Loja
              </h2>
              <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                Ponto de partida para cálculo das rotas (Uber e transportadoras) e local exibido para Retirada na Loja.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                CEP de Origem *
              </label>
              <div className="relative">
                <input
                  type="text"
                  maxLength={9}
                  placeholder="00000-000"
                  value={origemCep}
                  onChange={(e) => {
                    setOrigemCep(e.target.value);
                    if (e.target.value.replace(/\D/g, '').length === 8) {
                      handleBuscarCep(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  required
                />
                {buscandoCep && (
                  <div className="absolute right-3 top-2.5">
                    <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" />
                  </div>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Logradouro / Rua *
              </label>
              <input
                type="text"
                placeholder="Ex: Av. Paulista"
                value={origemLogradouro}
                onChange={(e) => setOrigemLogradouro(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Número *
              </label>
              <input
                type="text"
                placeholder="1000"
                value={origemNumero}
                onChange={(e) => setOrigemNumero(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Complemento
              </label>
              <input
                type="text"
                placeholder="Sala 12, Galpão A"
                value={origemComplemento}
                onChange={(e) => setOrigemComplemento(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Bairro *
              </label>
              <input
                type="text"
                placeholder="Centro"
                value={origemBairro}
                onChange={(e) => setOrigemBairro(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Cidade *
              </label>
              <input
                type="text"
                placeholder="São Paulo"
                value={origemCidade}
                onChange={(e) => setOrigemCidade(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                UF (Estado) *
              </label>
              <input
                type="text"
                maxLength={2}
                placeholder="SP"
                value={origemUf}
                onChange={(e) => setOrigemUf(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none uppercase"
                required
              />
            </div>
          </div>
        </div>

        {/* BLOCO 2: Uber Direct */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-900 font-bold text-sm">
                UB
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  2. Integração Uber Direct (Entregas Instantâneas / Flash)
                </h2>
                <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                  Despachos automáticos com motoboys parceiros da Uber para entregas em minutos no mesmo dia.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setModalUberAberto(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-700"
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-500" />
              Como obter credenciais da Uber?
            </button>
          </div>

          <div className="flex flex-wrap gap-6 items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <label className="flex items-center gap-3 cursor-pointer select-none group">
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={uberAtivo}
                  onChange={(e) => setUberAtivo(e.target.checked)}
                  className="sr-only"
                />
                <div
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                    uberAtivo
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 group-hover:border-emerald-400'
                  }`}
                >
                  {uberAtivo && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                </div>
              </div>
              <span className="text-sm font-semibold text-black dark:text-slate-200">
                Ativar Uber Direct no Checkout
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Customer ID (Organização)
              </label>
              <input
                type="text"
                placeholder="Ex: 11111111-2222-3333-4444-555555555555"
                value={uberCustomerId}
                onChange={(e) => setUberCustomerId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Client ID (App)
              </label>
              <input
                type="text"
                placeholder="Ex: abcdef123456"
                value={uberClientId}
                onChange={(e) => setUberClientId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Client Secret
              </label>
              <input
                type="password"
                placeholder="••••••••••••••••"
                value={uberClientSecret}
                onChange={(e) => setUberClientSecret(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl text-sm font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </div>
          </div>
        </div>

        {/* BLOCO 3: Melhor Envio */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-sky-600 text-white font-bold text-sm">
                ME
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  3. Integração Melhor Envio (Jadlog, Correios, Loggi e mais)
                </h2>
                <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                  Cotações simultâneas de transportadoras com desconto de contrato integrado.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setModalMelhorEnvioAberto(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors border border-slate-200 dark:border-slate-700"
            >
              <HelpCircle className="w-3.5 h-3.5 text-sky-500" />
              Como obter o Token do Melhor Envio?
            </button>
          </div>

          <div className="flex flex-wrap gap-6 items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50">
            <label className="flex items-center gap-3 cursor-pointer select-none group">
              <div className="relative flex items-center justify-center">
                <input
                  type="checkbox"
                  checked={melhorEnvioAtivo}
                  onChange={(e) => setMelhorEnvioAtivo(e.target.checked)}
                  className="sr-only"
                />
                <div
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                    melhorEnvioAtivo
                      ? 'bg-sky-600 border-sky-600 text-white shadow-sm shadow-sky-600/30'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 group-hover:border-sky-400'
                  }`}
                >
                  {melhorEnvioAtivo && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                </div>
              </div>
              <span className="text-sm font-semibold text-black dark:text-slate-200">
                Ativar Melhor Envio no Checkout
              </span>
            </label>
          </div>

          <div>
            <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
              Token de Acesso Pessoal (JWT Bearer Token com escopo &apos;shipping-calculate&apos;)
            </label>
            <input
              type="password"
              placeholder="Cole aqui o token JWT gerado no painel do Melhor Envio (começa com eyJ...)"
              value={melhorEnvioToken}
              onChange={(e) => setMelhorEnvioToken(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl text-sm font-mono border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
              Limite para Declaração de Conteúdo sem NF-e (R$)
            </label>
            <div className="relative max-w-xs">
              <span className="absolute left-3 top-2 text-sm font-bold text-slate-400 dark:text-slate-500">
                R$
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="1000.00"
                value={limiteDeclaracaoConteudo}
                onChange={(e) => setLimiteDeclaracaoConteudo(e.target.value)}
                className="w-full pl-9 pr-3.5 py-2 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
              />
            </div>
            <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 mt-1">
              Pedidos com valor de produtos acima deste teto e sem NF-e associada serão direcionados para envio manual, evitando cotações que falhariam na emissão da etiqueta.
            </p>
          </div>

          {/* Sub-bloco: Embalagem Padrão para Cotações */}
          <div className="pt-4 border-t border-slate-150 dark:border-slate-800/80 space-y-3">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-sky-500" />
              <div>
                <h3 className="text-sm font-bold text-black dark:text-slate-200">
                  Embalagem Padrão para Envios (Fallback para Cotações Jadlog / Correios)
                </h3>
                <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                  Valores padrão utilizados quando o produto ou pedido não possuir dimensões/peso individualmente definidos.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Peso Padrão (kg)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  placeholder="0.30"
                  value={embalagemPadraoPesoKg}
                  onChange={(e) => setEmbalagemPadraoPesoKg(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Altura (cm)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="2"
                  placeholder="4"
                  value={embalagemPadraoAlturaCm}
                  onChange={(e) => setEmbalagemPadraoAlturaCm(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Largura (cm)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="10"
                  placeholder="12"
                  value={embalagemPadraoLarguraCm}
                  onChange={(e) => setEmbalagemPadraoLarguraCm(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Comprimento (cm)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="15"
                  placeholder="17"
                  value={embalagemPadraoComprimentoCm}
                  onChange={(e) => setEmbalagemPadraoComprimentoCm(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* BLOCO: Frete Próprio (Entrega da Loja) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Bike className="w-5 h-5 text-emerald-500" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  Frete Próprio (Entrega da Loja)
                  <span className="text-[10px] uppercase font-black bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40">
                    Motoboy Local
                  </span>
                </h2>
                <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                  Ideal para motoboy particular, entregador da equipe ou delivery no mesmo bairro.
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={freteProprioAtivo}
                onChange={(e) => setFreteProprioAtivo(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-500"></div>
            </label>
          </div>

          {freteProprioAtivo && (
            <div className="pt-2 space-y-4 animate-in fade-in duration-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                    Nome da Opção no Catálogo
                  </label>
                  <input
                    type="text"
                    value={freteProprioNome}
                    onChange={(e) => setFreteProprioNome(e.target.value)}
                    placeholder="Ex: Entrega Própria da Loja"
                    className="w-full px-3 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                    Cobrança
                  </label>
                  <select
                    value={freteProprioTipoCobranca}
                    onChange={(e) => setFreteProprioTipoCobranca(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                  >
                    <option value="fixo">Taxa Fixa (R$)</option>
                    <option value="gratis">Frete Grátis (R$ 0,00)</option>
                    <option value="manual">A Combinar com Entregador</option>
                  </select>
                </div>

                {freteProprioTipoCobranca === 'fixo' && (
                  <div>
                    <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                      Valor Padrão (R$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={freteProprioValorPadrao}
                        onChange={(e) => setFreteProprioValorPadrao(e.target.value)}
                        placeholder="10.00"
                        className="w-full pl-8 pr-3 py-2 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Prazo Estimado de Entrega
                </label>
                <input
                  type="text"
                  value={freteProprioPrazoEstimado}
                  onChange={(e) => setFreteProprioPrazoEstimado(e.target.value)}
                  placeholder="Ex: Entrega hoje até 18h ou em até 2 horas"
                  className="w-full px-3 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Raio Máximo de Atendimento (km)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={freteProprioRaioMaximoKm}
                  onChange={(e) => setFreteProprioRaioMaximoKm(e.target.value)}
                  placeholder="5.00"
                  className="w-full px-3 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-black dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                />
                <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 mt-1">
                  Distância máxima da loja atendida por motoboy próprio.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* BLOCO 4: Retirada na Loja */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              <Store className="w-5 h-5 text-emerald-500" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                4. Retirada na Loja
              </h2>
              <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                Permita que os clientes retirem o pedido diretamente no balcão da sua loja física.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-3.5 cursor-pointer select-none p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 group">
            <div className="relative flex items-center justify-center mt-0.5">
              <input
                type="checkbox"
                checked={retiradaBalcaoAtiva}
                onChange={(e) => {
                  setRetiradaBalcaoAtiva(e.target.checked);
                  setPermiteRetiradaLoja(e.target.checked);
                }}
                className="sr-only"
              />
              <div
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                  retiradaBalcaoAtiva
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                    : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 group-hover:border-emerald-400'
                }`}
              >
                {retiradaBalcaoAtiva && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
              </div>
            </div>
            <div>
              <span className="text-sm font-semibold text-black dark:text-slate-200 block">
                Permitir opção de &quot;Retirar na Loja&quot;
              </span>
              <span className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 block mt-0.5">
                Quando ativada, os clientes podem optar por buscar a mercadoria na loja. Se desativada, a opção de retirada não será exibida no Catálogo Online ou PDV.
              </span>
            </div>
          </label>
        </div>

        {/* BLOCO 5: Frete Grátis com Subsídio em Upgrade */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                5. Frete Grátis com Subsídio em Upgrade
              </h2>
              <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                Incentive carrinhos maiores oferecendo entrega gratuita ou descontada com subsídio inteligente.
              </p>
            </div>
          </div>

          <label className="flex items-start gap-3.5 cursor-pointer select-none p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 group">
            <div className="relative flex items-center justify-center mt-0.5">
              <input
                type="checkbox"
                checked={freteGratisAtivo}
                onChange={(e) => setFreteGratisAtivo(e.target.checked)}
                className="sr-only"
              />
              <div
                className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                  freteGratisAtivo
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                    : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 group-hover:border-emerald-400'
                }`}
              >
                {freteGratisAtivo && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
              </div>
            </div>
            <div>
              <span className="text-sm font-semibold text-black dark:text-slate-200 block">
                Ativar Frete Grátis por Valor Mínimo de Pedido
              </span>
              <span className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 block mt-0.5">
                Ao atingir a meta no carrinho, o menor frete válido torna-se 100% gratuito (R$ 0,00) e os métodos expressos/mais caros recebem o mesmo valor como desconto (cobrando apenas a diferença).
              </span>
            </div>
          </label>

          {freteGratisAtivo && (
            <div className="pt-2 pl-2 sm:pl-4 border-l-2 border-emerald-500/30 space-y-3">
              <div className="max-w-xs">
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Valor Mínimo do Pedido (R$) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-sm font-bold text-slate-400 dark:text-slate-500">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0,00"
                    value={freteGratisValorMinimo}
                    onChange={(e) => setFreteGratisValorMinimo(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>
              <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                💡 Exemplo: Se o valor mínimo for R$ 150,00 e o cliente atingir esse valor, uma entrega econômica de R$ 21,00 sai <strong>Grátis</strong>, e um frete expresso de R$ 49,00 receberá R$ 21,00 de desconto, saindo por apenas <strong>R$ 28,00</strong>.
              </p>
            </div>
          )}
        </div>

        {/* BLOCO: Atendimento a Domicílio & Visita Técnica */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <Home className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Atendimento a Domicílio & Visita Técnica
              </h2>
              <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300">
                Configure a taxa de deslocamento padrão da loja para serviços executados no endereço do cliente.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="max-w-md">
              <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                Taxa Padrão de Atendimento a Domicílio (R$)
              </label>
              <MoneyInput
                value={taxaPadraoDomicilio}
                onChange={(val) => setTaxaPadraoDomicilio(val)}
                className="w-full px-3.5 py-2.5 rounded-xl text-sm font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
              />
              <span className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 mt-1 block">
                Valor único cobrado por visita quando o cliente solicitar serviço em seu endereço (aplicado a todos os serviços, salvo exceções).
              </span>
            </div>

            <label className="flex items-start gap-3.5 cursor-pointer select-none p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 group border border-slate-200 dark:border-slate-800">
              <div className="relative flex items-center justify-center mt-0.5">
                <input
                  type="checkbox"
                  checked={abaterTaxaDomicilioAoFechar}
                  onChange={(e) => setAbaterTaxaDomicilioAoFechar(e.target.checked)}
                  className="sr-only"
                />
                <div
                  className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                    abaterTaxaDomicilioAoFechar
                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 group-hover:border-emerald-400'
                  }`}
                >
                  {abaterTaxaDomicilioAoFechar && <Check className="w-3.5 h-3.5 stroke-[3] text-white" />}
                </div>
              </div>
              <div>
                <span className="text-sm font-semibold text-black dark:text-slate-200 block">
                  Isentar / abater esta taxa quando o serviço principal for fechado
                </span>
                <span className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 block mt-0.5">
                  Ideal para visitas de orçamento: cobra apenas se o cliente não aprovar o serviço.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* 6. APLICATIVOS DE CORRIDA & FLASH (CRUD SIMPLES) */}
        <div className="p-6 rounded-3xl bg-linear-to-br from-slate-900 to-slate-950 border border-slate-800 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-black border border-emerald-500/20">
                <Navigation className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  Aplicativos de Corrida & Flash
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-emerald-100 text-slate-900 dark:bg-emerald-600 dark:text-white border border-emerald-300/60 dark:border-emerald-500">
                    Despacho Manual
                  </span>
                </h3>
                <p className="text-sm leading-relaxed text-black dark:text-slate-300 font-medium mt-0.5">
                  Cadastre os apps que sua equipe utiliza para solicitar motoboys (Uber Flash, 99Entrega, Lalamove, etc.)
                </p>
              </div>
            </div>
          </div>

          {/* Adicionar Novo App */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              placeholder="Nome do app (ex: Uber Flash, 99Entrega, Lalamove)"
              value={novoAppNome}
              onChange={(e) => setNovoAppNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCriarApp(e);
                }
              }}
              className="flex-1 px-4 py-2.5 rounded-xl text-sm border border-slate-700 bg-slate-800 text-white placeholder-slate-400 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
            <button
              type="button"
              onClick={handleCriarApp}
              disabled={salvandoApp || !novoAppNome.trim()}
              className="hubi-btn-cta inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold active:scale-95 transition disabled:opacity-50 cursor-pointer shadow-sm"
            >
              {salvandoApp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Adicionar Aplicativo
            </button>
          </div>

          {/* Lista de Apps Cadastrados */}
          {appsEntrega.length === 0 ? (
            <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 italic py-2">
              Nenhum aplicativo cadastrado no momento. Cadastre acima para facilitar a seleção no despacho.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
              {appsEntrega.map((app) => (
                <div
                  key={app.id}
                  className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                    app.ativo
                      ? 'bg-slate-800/80 border-slate-700/80 text-white'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${app.ativo ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                    <span className="text-sm font-bold truncate">{app.nome}</span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAlternarApp(app)}
                      title={app.ativo ? 'Desativar aplicativo' : 'Ativar aplicativo'}
                      className="text-xs font-semibold px-2.5 py-1 rounded-xl border transition cursor-pointer bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                    >
                      {app.ativo ? 'Ativo' : 'Inativo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExcluirApp(app)}
                      title="Excluir aplicativo"
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 7. TRANSPORTADORAS PARCEIRAS & CARGAS (CRUD COMPLETO) */}
        <div className="p-6 rounded-3xl bg-linear-to-br from-slate-900 to-slate-950 border border-slate-800 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-black border border-emerald-500/20">
                <PackageCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  Transportadoras Parceiras & Cargas
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-xl bg-emerald-100 text-slate-900 dark:bg-emerald-600 dark:text-white border border-emerald-300/60 dark:border-emerald-500">
                    Rastreamento
                  </span>
                </h3>
                <p className="text-sm leading-relaxed text-black dark:text-slate-300 font-medium mt-0.5">
                  Cadastre empresas parceiras com link direto de rastreio.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAbrirNovaTransp}
              className="hubi-btn-cta inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition cursor-pointer self-start sm:self-auto shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Transportadora</span>
            </button>
          </div>

          {/* Listagem de Transportadoras */}
          {transportadoras.length === 0 ? (
            <p className="text-sm leading-relaxed font-medium text-black dark:text-slate-300 italic py-2">
              Nenhuma transportadora parceira cadastrada. Adicione para vincular despachos e gerar links automáticos de rastreio.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {transportadoras.map((transp) => (
                <div
                  key={transp.id}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                    transp.ativo
                      ? 'bg-slate-800/60 border-slate-700/80 hover:border-emerald-500/40'
                      : 'bg-slate-900/60 border-slate-800 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${transp.ativo ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                        <h4 className="text-sm font-bold text-black dark:text-white truncate">{transp.nome}</h4>
                      </div>
                      {transp.pessoa_contato && (
                        <p className="text-sm leading-relaxed text-black dark:text-slate-300 mt-1">
                          Contato: <span className="text-black dark:text-white font-medium">{transp.pessoa_contato}</span>
                        </p>
                      )}
                      {(transp.telefone || transp.whatsapp) && (
                        <p className="text-sm leading-relaxed text-black dark:text-slate-300 flex items-center gap-1.5 mt-0.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                          <span>{transp.whatsapp || transp.telefone}</span>
                        </p>
                      )}
                      {transp.url_rastreio && (
                        <p className="text-sm leading-relaxed text-black dark:text-slate-300 hover:underline dark:hover:text-white truncate mt-1 font-mono cursor-pointer">
                          🔗 {transp.url_rastreio}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAlternarTransp(transp)}
                        className="text-[10px] font-bold px-2 py-1 rounded-lg border transition cursor-pointer bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                      >
                        {transp.ativo ? 'Ativa' : 'Inativa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAbrirEditarTransp(transp)}
                        title="Editar transportadora"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExcluirTransp(transp)}
                        title="Excluir transportadora"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>



      </form>

      {/* MODAL DE CADASTRO / EDIÇÃO DE TRANSPORTADORA */}
      {modalTranspAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center font-bold shrink-0">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-white truncate">
                  {transpEditando ? 'Editar Transportadora' : 'Nova Transportadora'}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  form="form-transportadora-shipping"
                  disabled={salvandoTransp || !transpNome.trim() || !isDirtyTransp}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
                    !salvandoTransp && transpNome.trim() && isDirtyTransp
                      ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black active:scale-95 cursor-pointer shadow-sm'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
                  }`}
                >
                  {salvandoTransp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{salvandoTransp ? 'Salvando...' : transpEditando ? 'Salvar Alterações' : 'Cadastrar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModalTranspAberto(false)}
                  className="hubi-btn-close-x p-1.5 rounded-xl border bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form id="form-transportadora-shipping" onSubmit={handleSalvarTransp} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Nome da Transportadora <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Jadlog, Braspress, Total Express, Azul Cargo"
                  value={transpNome}
                  onChange={(e) => setTranspNome(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  URL Direta de Rastreamento
                </label>
                <input
                  type="url"
                  placeholder="https://exemplo.com.br/rastreio?codigo={{codigo}}"
                  value={transpUrlRastreio}
                  onChange={(e) => setTranspUrlRastreio(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none font-mono"
                />
                <p className="text-sm leading-relaxed font-medium text-black dark:text-purple-300 mt-1">
                  💡 Use <code className="bg-purple-100 text-purple-900 dark:bg-purple-950 px-1 py-0.5 rounded dark:text-white">{'{{codigo}}'}</code> no lugar do código. A Rubi criará o link de rastreio com um clique.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                    Website Oficial
                  </label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={transpSite}
                    onChange={(e) => setTranspSite(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                    Pessoa de Contato / SAC
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Carlos (Comercial)"
                    value={transpContato}
                    onChange={(e) => setTranspContato(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                    Telefone
                  </label>
                  <input
                    type="text"
                    placeholder="(00) 0000-0000"
                    value={transpTelefone}
                    onChange={(e) => setTranspTelefone(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                    WhatsApp Comercial
                  </label>
                  <input
                    type="text"
                    placeholder="(00) 00000-0000"
                    value={transpWhatsapp}
                    onChange={(e) => setTranspWhatsapp(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-black dark:text-slate-200 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  placeholder="Horários de coleta, restrições ou dados da conta"
                  value={transpObservacoes}
                  onChange={(e) => setTranspObservacoes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl text-sm border border-slate-700 bg-slate-800 text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:ring-2 focus:ring-purple-500 outline-none resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setModalTranspAberto(false)}
                  className="hubi-btn-neutral px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de confirmação de exclusão */}
      <ModalConfirmacaoExclusao
        isOpen={modalExclusaoConfig.aberto}
        onClose={() => setModalExclusaoConfig(prev => ({ ...prev, aberto: false }))}
        onConfirmar={modalExclusaoConfig.aoConfirmar}
        titulo={modalExclusaoConfig.titulo}
        mensagem={modalExclusaoConfig.mensagem}
        itemNome={modalExclusaoConfig.nomeItem}
      />
    </div>
  );
};
