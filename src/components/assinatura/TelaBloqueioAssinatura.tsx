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
    !erroConfigCobranca && precoVigente.valorMensalAnualVigente > 0;

  // Evita layout shift/flicker na primeira abertura absoluta sem cache hidratado
  if (carregandoConfigCobranca && !valoresDisponiveis) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
        <div className="flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 text-slate-100 shadow-2xl">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
          <span className="text-xs font-bold tracking-wide">Carregando planos...</span>
        </div>
      </div>
    );
  }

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

  const textoMeioVista = aceitaCartaoDebito ? 'PIX ou Débito' : 'PIX';

  const handleAssinar = () => {
    void iniciarCheckoutAssinatura(loja?.id, modalidadeSelecionada);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-in fade-in duration-150">
      <div
        className={`w-full max-w-3xl max-h-[94vh] overflow-y-auto rounded-3xl border shadow-2xl my-auto relative ${
          isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* BOTÃO FECHAR APENAS QUANDO ABERTURA FOR VOLUNTÁRIA E NÃO BLOQUEADA */}
        {podeFecharManualmente && (
          <button
            type="button"
            onClick={onCloseManual}
            className="absolute top-3 right-3 z-20 p-1.5 rounded-full bg-black/35 hover:bg-black/55 text-white transition cursor-pointer"
            title="Fechar"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* CABEÇALHO VERDE ESMERALDA COMPACTO */}
        <div className="py-3.5 px-5 sm:py-4 sm:px-6 text-white text-center relative bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700">
          <span className="inline-block px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-black/30 backdrop-blur-xs mb-1.5">
            {precoVigente.promocaoVigente ? precoVigente.tituloPromocao : 'ASSINATURA OFICIAL RUBI'}
          </span>
          <div className="flex items-center justify-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-sm border border-white/30 shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight leading-tight">
              Garanta sua Assinatura no Rubi
            </h2>
          </div>
          <p className="text-white/95 text-xs sm:text-sm mt-1 truncate max-w-2xl mx-auto">
            Tenha acesso ilimitado para a unidade <strong>{loja?.nome_fantasia || 'sua loja'}</strong>{' '}
            {valoresDisponiveis ? `a partir de ${valorMensalDestaqueFormatado}/mês.` : 'com o plano oficial Rubi.'}
          </p>
        </div>

        {/* CORPO PRINCIPAL COMPACTO */}
        <div className="p-4 sm:p-5 space-y-3.5">
          {/* BLOCO DE VALORES + MODALIDADES */}
          <div
            className={`p-3.5 sm:p-4 rounded-2xl border relative overflow-hidden ${
              isDark ? 'bg-slate-800/70 border-emerald-500/35' : 'bg-emerald-50/50 border-emerald-300'
            }`}
          >
            {/* Resumo em linha: Plano Anual + Preço Vigente */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-300/60 dark:border-slate-700/60">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md text-[10px] font-black bg-emerald-300 text-black border border-emerald-400 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 uppercase tracking-wider">
                  Plano Anual Rubi
                </span>
                {precoVigente.promocaoVigente && precoVigente.validadeFormatada && (
                  <span className="text-[10px] font-bold text-slate-900 dark:text-emerald-300 bg-white/85 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 px-2 py-0.5 rounded-md">
                    Válido até {precoVigente.validadeFormatada}
                  </span>
                )}
              </div>

              {valoresDisponiveis ? (
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  {precoVigente.promocaoVigente && (
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 line-through">
                      De {parcelasEfetivas}x {valorMensalOficialFormatado}
                    </span>
                  )}
                  <span className="text-base sm:text-lg font-black text-black dark:text-white">
                    {precoVigente.promocaoVigente ? 'Por ' : ''}
                    {parcelasEfetivas}x de {valorParcelaCreditoFormatado}
                  </span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    ({valorTotalAnualVigenteFormatado}/ano)
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Valores atualizados no checkout seguro do Mercado Pago.
                </span>
              )}
            </div>

            {/* SELETOR HORIZONTAL DE MODALIDADES DE PAGAMENTO */}
            {valoresDisponiveis && (
              <div className="mt-2.5 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-800 dark:text-slate-300 block">
                  Escolha a forma de pagamento
                </span>

                <div
                  className={`grid grid-cols-1 gap-2.5 ${
                    temPlanoMensalAvulso ? 'md:grid-cols-3' : 'md:grid-cols-2'
                  }`}
                >
                  {/* OPÇÃO 1: À VISTA NO PIX OU DÉBITO */}
                  <button
                    type="button"
                    onClick={() => setModalidadeSelecionada('vista_pix_debito')}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                      modalidadeSelecionada === 'vista_pix_debito'
                        ? isDark
                          ? 'bg-emerald-600/20 border-emerald-500 ring-1 ring-emerald-500 text-white'
                          : 'bg-emerald-300/40 border-emerald-500 ring-1 ring-emerald-500 text-black'
                        : isDark
                          ? 'bg-slate-900/70 border-slate-700 hover:border-slate-600 text-slate-200'
                          : 'bg-white border-slate-300 hover:border-slate-400 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          modalidadeSelecionada === 'vista_pix_debito'
                            ? 'bg-emerald-300 text-black dark:bg-emerald-600 dark:text-white'
                            : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </div>
                      {descontoPix > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-300 text-black border border-emerald-400 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 shrink-0">
                          {descontoPix}% OFF
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold leading-snug">
                        {valorVistaFormatado} à vista
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                        {textoMeioVista} • Licença anual
                      </div>
                    </div>
                  </button>

                  {/* OPÇÃO 2: CARTÃO DE CRÉDITO PARCELADO */}
                  <button
                    type="button"
                    onClick={() => setModalidadeSelecionada('credito_parcelado')}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                      modalidadeSelecionada === 'credito_parcelado'
                        ? isDark
                          ? 'bg-emerald-600/20 border-emerald-500 ring-1 ring-emerald-500 text-white'
                          : 'bg-emerald-300/40 border-emerald-500 ring-1 ring-emerald-500 text-black'
                        : isDark
                          ? 'bg-slate-900/70 border-slate-700 hover:border-slate-600 text-slate-200'
                          : 'bg-white border-slate-300 hover:border-slate-400 text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          modalidadeSelecionada === 'credito_parcelado'
                            ? 'bg-emerald-300 text-black dark:bg-emerald-600 dark:text-white'
                            : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                      </div>
                      {parcelasSemJuros > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-200 shrink-0">
                          {parcelasSemJuros}x s/ juros
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold leading-snug">
                        Crédito até {parcelasEfetivas}x de {valorParcelaCreditoFormatado}
                      </div>
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                        Total {valorTotalAnualVigenteFormatado}/ano
                      </div>
                    </div>
                  </button>

                  {/* OPÇÃO 3: PLANO MENSAL AVULSO (SOMENTE SE CONFIGURADO > 0) */}
                  {temPlanoMensalAvulso && (
                    <button
                      type="button"
                      onClick={() => setModalidadeSelecionada('mensal_avulso')}
                      className={`w-full text-left p-3 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                        modalidadeSelecionada === 'mensal_avulso'
                          ? isDark
                            ? 'bg-emerald-600/20 border-emerald-500 ring-1 ring-emerald-500 text-white'
                            : 'bg-emerald-300/40 border-emerald-500 ring-1 ring-emerald-500 text-black'
                          : isDark
                            ? 'bg-slate-900/70 border-slate-700 hover:border-slate-600 text-slate-200'
                            : 'bg-white border-slate-300 hover:border-slate-400 text-slate-900'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            modalidadeSelecionada === 'mensal_avulso'
                              ? 'bg-emerald-300 text-black dark:bg-emerald-600 dark:text-white'
                              : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-200 shrink-0">
                          Mensal
                        </span>
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-extrabold leading-snug">
                          {valorMensalAvulsoFormatado}/mês
                        </div>
                        <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                          Sem fidelidade anual
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* BENEFÍCIOS INCLUSOS (GRADE COMPACTA DE 6 BENEFÍCIOS EM 2 COLUNAS) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 mt-3 py-2.5 border-t border-slate-300/60 dark:border-slate-700/60 text-xs text-slate-900 dark:text-slate-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Frente de Caixa (PDV) de alta velocidade</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Catálogo Online integrado ao WhatsApp</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Controle de Fiado com Limite de Crédito</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Grade de Variações em 2 Eixos e Estoque</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Cockpit Executivo & Assistente Rubi IA</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Desbloqueio em tempo real via Realtime</span>
              </div>
            </div>
          </div>

          {/* MENSAGEM DE ERRO SE OCORRER NO CHECKOUT */}
          {erroCheckout && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {erroCheckout}
            </div>
          )}

          {/* BOTÃO PRINCIPAL COM TEXTO LIMPO */}
          <button
            type="button"
            onClick={handleAssinar}
            disabled={carregandoCheckout}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-6 rounded-2xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500 font-black text-sm shadow-lg active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
          >
            {carregandoCheckout ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Conectando ao Checkout Mercado Pago...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Assinar Agora via Mercado Pago</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>

          {/* RODAPÉ LIMPO: APENAS "SAIR DA CONTA" */}
          <div className="pt-0.5 flex justify-center">
            <button
              type="button"
              onClick={desconectarPdv}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition cursor-pointer"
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
