import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Loader2,
  LogOut,
  CreditCard,
  QrCode,
  ShieldCheck,
  CalendarClock,
  X
} from 'lucide-react';
import { useAssinaturaStatus } from '../../hooks/useAssinaturaStatus';
import { useSystemBillingConfig } from '../../hooks/useSystemBillingConfig';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  ModalidadeAssinatura,
  resolverPrecoVigenteAssinatura
} from '../../lib/validations';

const formatadorBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

interface TelaBloqueioAssinaturaProps {
  aberturaManual?: boolean;
  onCloseManual?: () => void;
}

export const TelaBloqueioAssinatura: React.FC<TelaBloqueioAssinaturaProps> = ({
  aberturaManual = false,
  onCloseManual
}) => {
  const { isDark } = useTheme();
  const { loja, desconectarPdv } = useAuth();
  const { estaBloqueada, iniciarCheckoutAssinatura, carregandoCheckout, erroCheckout } = useAssinaturaStatus();
  const billingConfig = useSystemBillingConfig();
  const {
    maxParcelas,
    parcelasSemJuros,
    descontoPix,
    aceitaCartaoDebito,
    isLoading: carregandoConfigCobranca,
    error: erroConfigCobranca,
  } = billingConfig;

  const [modalidadeSelecionada, setModalidadeSelecionada] =
    useState<ModalidadeAssinatura>('vista_pix_debito');

  const podeFecharManualmente = Boolean(aberturaManual && !estaBloqueada && onCloseManual);
  const modalAberto = Boolean(estaBloqueada || aberturaManual);

  useRegisterOverlay(
    modalAberto && podeFecharManualmente,
    () => onCloseManual?.(),
    'modal-assinatura-rubi',
    'modal'
  );

  useEffect(() => {
    if (!modalAberto || !podeFecharManualmente) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseManual?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalAberto, podeFecharManualmente, onCloseManual]);

  const precoVigente = useMemo(
    () => resolverPrecoVigenteAssinatura(billingConfig),
    [billingConfig]
  );

  const temPlanoMensalAvulso = precoVigente.valorMensalAvulsoVigente > 0;

  useEffect(() => {
    if (modalidadeSelecionada === 'mensal_avulso' && !temPlanoMensalAvulso) {
      setModalidadeSelecionada('vista_pix_debito');
    }
  }, [modalidadeSelecionada, temPlanoMensalAvulso]);

  if (!modalAberto) return null;

  const valoresDisponiveis =
    !carregandoConfigCobranca && !erroConfigCobranca && precoVigente.valorMensalAnualVigente > 0;

  const parcelasEfetivas = maxParcelas > 0 ? maxParcelas : 12;
  const valorParcelaCredito =
    parcelasEfetivas === 12
      ? precoVigente.valorMensalAnualVigente
      : Number((precoVigente.valorTotalAnualVigente / parcelasEfetivas).toFixed(2));

  const valorMensalDestaqueFormatado = valoresDisponiveis
    ? formatadorBRL.format(precoVigente.valorMensalAnualVigente)
    : '';
  const valorMensalOficialFormatado = valoresDisponiveis
    ? formatadorBRL.format(precoVigente.valorMensalAnualOficial)
    : '';
  const valorTotalAnualVigenteFormatado = valoresDisponiveis
    ? formatadorBRL.format(precoVigente.valorTotalAnualVigente)
    : '';
  const valorVistaFormatado = valoresDisponiveis
    ? formatadorBRL.format(precoVigente.valorVistaPixDebito)
    : '';
  const valorParcelaCreditoFormatado = valoresDisponiveis
    ? formatadorBRL.format(valorParcelaCredito)
    : '';
  const valorMensalAvulsoFormatado =
    valoresDisponiveis && temPlanoMensalAvulso
      ? formatadorBRL.format(precoVigente.valorMensalAvulsoVigente)
      : '';

  const textoMeioVista = aceitaCartaoDebito ? 'PIX ou Cartão de Débito' : 'PIX';
  const textoCurtoVista = aceitaCartaoDebito ? 'PIX/Débito' : 'PIX';

  const rotuloBotaoPrincipal = (() => {
    if (!valoresDisponiveis) return 'Assinar Agora via Mercado Pago';
    if (modalidadeSelecionada === 'vista_pix_debito') {
      return `Assinar Agora via Mercado Pago (${valorVistaFormatado} no ${textoCurtoVista})`;
    }
    if (modalidadeSelecionada === 'mensal_avulso' && temPlanoMensalAvulso) {
      return `Assinar Agora via Mercado Pago (${valorMensalAvulsoFormatado}/mês)`;
    }
    return `Assinar Agora via Mercado Pago (${parcelasEfetivas}x ${valorParcelaCreditoFormatado})`;
  })();

  const handleAssinar = () => {
    void iniciarCheckoutAssinatura(loja?.id, modalidadeSelecionada);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div
        className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden my-auto relative ${
          isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* BOTÃO FECHAR APENAS QUANDO ABERTURA FOR VOLUNTÁRIA E NÃO BLOQUEADA */}
        {podeFecharManualmente && (
          <button
            type="button"
            onClick={onCloseManual}
            className="absolute top-4 right-4 z-20 p-2 rounded-full bg-black/35 hover:bg-black/55 text-white transition cursor-pointer"
            title="Fechar"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        {/* CABEÇALHO VERDE ESMERALDA PADRÃO */}
        <div className="p-6 sm:p-8 text-white text-center relative bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center mb-3 shadow-lg border border-white/30">
            <Sparkles className="w-8 h-8 text-white" />
          </div>
          <span className="inline-block px-3.5 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-black/30 backdrop-blur-xs mb-2">
            {precoVigente.promocaoVigente ? precoVigente.tituloPromocao : 'ASSINATURA OFICIAL RUBI'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            Garanta sua Assinatura no Rubi
          </h2>
          <p className="text-white/95 text-sm mt-1.5 max-w-lg mx-auto">
            Tenha acesso ilimitado para a unidade <strong>{loja?.nome_fantasia || 'sua loja'}</strong>{' '}
            {carregandoConfigCobranca ? (
              <span className="inline-block h-3.5 w-24 rounded bg-white/30 animate-pulse align-middle" />
            ) : valoresDisponiveis ? (
              <>a partir de {valorMensalDestaqueFormatado}/mês.</>
            ) : (
              <>com o plano oficial Rubi.</>
            )}
          </p>
        </div>

        {/* CORPO PRINCIPAL */}
        <div className="p-6 sm:p-8 space-y-5">
          {/* BLOCO DE VALORES DINÂMICOS */}
          <div
            className={`p-5 rounded-2xl border relative overflow-hidden ${
              isDark ? 'bg-slate-800/70 border-emerald-500/35' : 'bg-emerald-50/50 border-emerald-300'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-[11px] font-black bg-emerald-300 text-black border border-emerald-400 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 uppercase tracking-wider">
                    Plano Anual Rubi
                  </span>
                  {precoVigente.promocaoVigente && precoVigente.validadeFormatada && (
                    <span className="text-[11px] font-bold text-slate-900 dark:text-emerald-300 bg-white/80 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 px-2 py-0.5 rounded-md">
                      Válido até {precoVigente.validadeFormatada}
                    </span>
                  )}
                </div>

                {carregandoConfigCobranca ? (
                  <div className="space-y-2 mt-2.5">
                    <div className="h-7 w-44 rounded-lg bg-slate-500/20 animate-pulse" />
                    <div className="h-3.5 w-64 max-w-full rounded bg-slate-500/20 animate-pulse" />
                  </div>
                ) : valoresDisponiveis ? (
                  <div className="mt-2">
                    {precoVigente.promocaoVigente ? (
                      <>
                        <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 line-through">
                          De {parcelasEfetivas}x {valorMensalOficialFormatado}
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-xl sm:text-2xl font-black text-black dark:text-white">
                            Por {parcelasEfetivas}x de {valorParcelaCreditoFormatado}
                          </h3>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            Total {valorTotalAnualVigenteFormatado}/ano
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-xl sm:text-2xl font-black text-black dark:text-white">
                            {parcelasEfetivas}x de {valorParcelaCreditoFormatado}
                          </h3>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            Total {valorTotalAnualVigenteFormatado}/ano
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-2">
                    Valores atualizados no checkout seguro do Mercado Pago.
                  </p>
                )}
              </div>
            </div>

            {/* SELETOR DE MODALIDADES DE PAGAMENTO */}
            {valoresDisponiveis && (
              <div className="mt-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-slate-300 block">
                  Escolha a forma de pagamento
                </span>

                <div className="grid grid-cols-1 gap-2">
                  {/* OPÇÃO 1: À VISTA NO PIX OU DÉBITO */}
                  <button
                    type="button"
                    onClick={() => setModalidadeSelecionada('vista_pix_debito')}
                    className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                      modalidadeSelecionada === 'vista_pix_debito'
                        ? isDark
                          ? 'bg-emerald-600/20 border-emerald-500 ring-1 ring-emerald-500 text-white'
                          : 'bg-emerald-300/40 border-emerald-500 ring-1 ring-emerald-500 text-black'
                        : isDark
                          ? 'bg-slate-900/70 border-slate-700 hover:border-slate-600 text-slate-200'
                          : 'bg-white border-slate-300 hover:border-slate-400 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          modalidadeSelecionada === 'vista_pix_debito'
                            ? 'bg-emerald-300 text-black dark:bg-emerald-600 dark:text-white'
                            : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <QrCode className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold">
                          {valorVistaFormatado} à vista no {textoMeioVista}
                        </div>
                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          Aprovação imediata • Licença anual completa
                        </div>
                      </div>
                    </div>
                    {descontoPix > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-300 text-black border border-emerald-400 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 shrink-0">
                        {descontoPix}% OFF
                      </span>
                    )}
                  </button>

                  {/* OPÇÃO 2: CARTÃO DE CRÉDITO PARCELADO */}
                  <button
                    type="button"
                    onClick={() => setModalidadeSelecionada('credito_parcelado')}
                    className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                      modalidadeSelecionada === 'credito_parcelado'
                        ? isDark
                          ? 'bg-emerald-600/20 border-emerald-500 ring-1 ring-emerald-500 text-white'
                          : 'bg-emerald-300/40 border-emerald-500 ring-1 ring-emerald-500 text-black'
                        : isDark
                          ? 'bg-slate-900/70 border-slate-700 hover:border-slate-600 text-slate-200'
                          : 'bg-white border-slate-300 hover:border-slate-400 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          modalidadeSelecionada === 'credito_parcelado'
                            ? 'bg-emerald-300 text-black dark:bg-emerald-600 dark:text-white'
                            : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold">
                          Cartão de Crédito em até {parcelasEfetivas}x de {valorParcelaCreditoFormatado}
                        </div>
                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          Total anual {valorTotalAnualVigenteFormatado}
                          {parcelasSemJuros > 0 ? ` • ${parcelasSemJuros}x sem juros` : ''}
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* OPÇÃO 3: PLANO MENSAL AVULSO (SOMENTE SE CONFIGURADO > 0) */}
                  {temPlanoMensalAvulso && (
                    <button
                      type="button"
                      onClick={() => setModalidadeSelecionada('mensal_avulso')}
                      className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                        modalidadeSelecionada === 'mensal_avulso'
                          ? isDark
                            ? 'bg-emerald-600/20 border-emerald-500 ring-1 ring-emerald-500 text-white'
                            : 'bg-emerald-300/40 border-emerald-500 ring-1 ring-emerald-500 text-black'
                          : isDark
                            ? 'bg-slate-900/70 border-slate-700 hover:border-slate-600 text-slate-200'
                            : 'bg-white border-slate-300 hover:border-slate-400 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            modalidadeSelecionada === 'mensal_avulso'
                              ? 'bg-emerald-300 text-black dark:bg-emerald-600 dark:text-white'
                              : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <CalendarClock className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-extrabold">
                            Plano Mensal Avulso: {valorMensalAvulsoFormatado}/mês
                          </div>
                          <div className="text-[11px] text-slate-700 dark:text-slate-300">
                            Renovação por 30 dias, sem fidelidade anual
                          </div>
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* BENEFÍCIOS INCLUSOS (GRADE DE 6 BENEFÍCIOS EM 2 COLUNAS) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-300/60 dark:border-slate-700/60 text-xs text-slate-900 dark:text-slate-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Frente de Caixa (PDV) de alta velocidade</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Catálogo Online integrado ao WhatsApp</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Controle de Fiado com Limite de Crédito</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Grade de Variações em 2 Eixos e Estoque</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Cockpit Executivo & Assistente Rubi IA</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Desbloqueio em tempo real via Realtime</span>
              </div>
            </div>
          </div>

          {/* MENSAGEM DE ERRO SE OCORRER NO CHECKOUT */}
          {erroCheckout && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {erroCheckout}
            </div>
          )}

          {/* BOTÃO PRINCIPAL */}
          <button
            type="button"
            onClick={handleAssinar}
            disabled={carregandoCheckout}
            className="w-full flex items-center justify-center gap-3 py-3.5 px-6 rounded-2xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500 font-black text-sm shadow-lg active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
          >
            {carregandoCheckout ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Conectando ao Checkout Mercado Pago...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span>{rotuloBotaoPrincipal}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>

          {/* RODAPÉ LIMPO: APENAS "SAIR DA CONTA" */}
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              onClick={desconectarPdv}
              className="flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair da conta</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
