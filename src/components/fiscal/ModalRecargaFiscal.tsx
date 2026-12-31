import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { logger } from '../../services/loggerService';
import { Loja } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { fiscalWalletService } from '../../services/fiscal/fiscalWalletService';
import { RespostaRecargaPixFiscal } from '../../services/fiscal/fiscalTypes';
import { formatarMoeda as formatCurrency } from '../../utils/formatters';

interface ModalRecargaFiscalProps {
  aberto: boolean;
  aoFechar: () => void;
  loja: Loja;
  usuarioId?: string | null;
  custoEmissaoNota?: number;
  valorMinimoRecarga?: number;
  aoConcluirRecarga?: (novoSaldo: number) => void;
}

const OPCOES_RAPIDAS = [10, 25, 50, 100];

export const ModalRecargaFiscal: React.FC<ModalRecargaFiscalProps> = ({
  aberto,
  aoFechar,
  loja,
  usuarioId,
  custoEmissaoNota = 0.1,
  valorMinimoRecarga = 10.0,
  aoConcluirRecarga,
}) => {
  const { isDark } = useTheme();
  const [valorSelecionado, setValorSelecionado] = useState<number>(25);
  const [valorPersonalizado, setValorPersonalizado] = useState<string>('');
  const [modoPersonalizado, setModoPersonalizado] = useState<boolean>(false);
  const [gerandoPix, setGerandoPix] = useState<boolean>(false);
  const [verificandoPagamento, setVerificandoPagamento] = useState<boolean>(false);
  const [dadosCheckout, setDadosCheckout] = useState<RespostaRecargaPixFiscal | null>(null);
  const [popupBloqueado, setPopupBloqueado] = useState<boolean>(false);
  const [pagamentoConfirmado, setPagamentoConfirmado] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) {
      setDadosCheckout(null);
      setPopupBloqueado(false);
      setPagamentoConfirmado(false);
      setErro(null);
    }
  }, [aberto]);

  const aoConcluirRecargaRef = useRef(aoConcluirRecarga);
  useEffect(() => {
    aoConcluirRecargaRef.current = aoConcluirRecarga;
  }, [aoConcluirRecarga]);

  // Escuta via Supabase Realtime a confirmação da recarga na tabela loja_fiscal_transacoes
  useEffect(() => {
    if (!aberto || !dadosCheckout?.transacaoId || pagamentoConfirmado) return;

    const sufixo = Math.random().toString(36).substring(2, 9);
    const nomeCanal = `recarga_fiscal_${dadosCheckout.transacaoId}_${sufixo}`;
    let canal: ReturnType<typeof supabase.channel> | null = null;

    try {
      canal = supabase
        .channel(nomeCanal)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'loja_fiscal_transacoes',
            filter: `id=eq.${dadosCheckout.transacaoId}`,
          },
          (payload: { new: Record<string, unknown> }) => {
            const novo = payload.new as {
              status_pagamento?: string;
              saldo_posterior?: number;
            };
            if (novo.status_pagamento === 'concluido') {
              setPagamentoConfirmado(true);
              const novoSaldo = Number(
                novo.saldo_posterior ??
                  Number(loja.fiscal_saldo ?? 0) + dadosCheckout.valor
              );
              aoConcluirRecargaRef.current?.(novoSaldo);
            }
          }
        )
        .subscribe();
    } catch {
      // Silencioso caso canal já esteja inscrito
    }

    return () => {
      if (canal) {
        supabase.removeChannel(canal).catch(() => {});
      }
    };
  }, [aberto, dadosCheckout?.transacaoId, dadosCheckout?.valor, pagamentoConfirmado, loja.fiscal_saldo]);

  if (!aberto) return null;

  const valorEfetivo = modoPersonalizado
    ? Number(valorPersonalizado.replace(',', '.')) || 0
    : valorSelecionado;

  const notasEstimadas =
    custoEmissaoNota > 0 ? Math.floor(valorEfetivo / custoEmissaoNota) : 0;

  const resolverUrlCheckout = (res: RespostaRecargaPixFiscal | null): string | undefined => {
    if (!res) return undefined;
    return res.modo === 'sandbox' && res.sandboxInitPoint
      ? res.sandboxInitPoint
      : res.checkoutUrl || res.ticketUrl;
  };

  const handleIniciarCheckoutMp = async () => {
    setErro(null);
    setPopupBloqueado(false);
    if (!Number.isFinite(valorEfetivo) || valorEfetivo < valorMinimoRecarga) {
      setErro(
        `O valor mínimo para recarga da carteira fiscal é de ${formatCurrency(valorMinimoRecarga)}.`
      );
      return;
    }

    setGerandoPix(true);
    try {
      const resposta = await fiscalWalletService.criarRecargaPix(
        loja,
        valorEfetivo,
        usuarioId
      );
      const urlCheckout = resolverUrlCheckout(resposta);
      if (!urlCheckout) {
        throw new Error('Link de pagamento do Mercado Pago não foi retornado.');
      }

      setDadosCheckout(resposta);
      const aba = window.open(urlCheckout, '_blank');
      if (aba) {
        try {
          aba.opener = null;
        } catch {
          // Ignora restrição cross-origin ao limpar opener
        }
      } else {
        setPopupBloqueado(true);
      }
    } catch (e) {
      logger.error('ModalRecargaFiscal', 'gerar_recarga_fiscal', e, { loja_id: loja?.id });
      setErro(
        e instanceof Error
          ? e.message
          : 'Não foi possível iniciar o Checkout Pro do Mercado Pago. Tente novamente.'
      );
    } finally {
      setGerandoPix(false);
    }
  };

  const handleVerificarPagamento = async () => {
    if (!dadosCheckout) return;
    setVerificandoPagamento(true);
    setErro(null);
    try {
      const statusRes = await fiscalWalletService.verificarStatusTransacao(
        loja.id,
        dadosCheckout.transacaoId
      );
      if (statusRes.concluido) {
        setPagamentoConfirmado(true);
        aoConcluirRecarga?.(statusRes.saldoPosterior);
      } else {
        setErro('Pagamento ainda aguardando confirmação do Mercado Pago.');
      }
    } catch (e) {
      logger.error('ModalRecargaFiscal', 'gerar_recarga_fiscal', e, { loja_id: loja?.id });
      setErro(
        e instanceof Error
          ? e.message
          : 'Não foi possível verificar o status do pagamento agora.'
      );
    } finally {
      setVerificandoPagamento(false);
    }
  };

  const urlCheckoutMercadoPago = resolverUrlCheckout(dadosCheckout);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
      <div
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <div
          className={`flex items-center justify-between px-5 py-4 border-b ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`text-base font-bold ${isDark ? 'text-slate-100' : 'text-black'}`}>
                Recarregar Carteira Fiscal
              </h3>
              <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                Pagamento exclusivo via Mercado Pago Checkout Pro • {formatCurrency(custoEmissaoNota)} por nota em produção
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {pagamentoConfirmado ? (
            <div className="py-6 text-center space-y-3">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-500 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="text-base font-black">Recarga Confirmada!</h4>
              <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                O valor de {formatCurrency(dadosCheckout?.valor ?? valorEfetivo)} já foi creditado na carteira fiscal da loja.
              </p>
              <button
                type="button"
                onClick={aoFechar}
                className="w-full py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold transition cursor-pointer"
              >
                Concluir
              </button>
            </div>
          ) : dadosCheckout && urlCheckoutMercadoPago ? (
            <div className="space-y-4">
              <div className="text-center space-y-2 py-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${
                    isDark
                      ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-500 text-emerald-950'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Checkout Pro aberto — {formatCurrency(dadosCheckout.valor)}
                </span>
                <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                  {popupBloqueado
                    ? 'Seu navegador bloqueou a abertura automática. Clique no botão abaixo para concluir o pagamento no Mercado Pago.'
                    : "Checkout Pro do Mercado Pago iniciado. Conclua o pagamento e clique em 'Já paguei, verificar' caso o saldo não atualize automaticamente."}
                </p>
              </div>

              <a
                href={urlCheckoutMercadoPago}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Abrir Checkout Mercado Pago</span>
              </a>

              {erro && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-sm font-medium">
                  {erro}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={verificandoPagamento}
                  onClick={handleVerificarPagamento}
                  className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                      : 'border-slate-400 bg-white text-black hover:bg-slate-100'
                  }`}
                >
                  {verificandoPagamento ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Já paguei, verificar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDadosCheckout(null);
                    setPopupBloqueado(false);
                    setErro(null);
                  }}
                  className={`px-3.5 py-2.5 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                      : 'border-slate-400 bg-slate-100 text-black hover:bg-slate-200'
                  }`}
                >
                  Alterar valor
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-2">
                  Escolha o valor da recarga (mínimo {formatCurrency(valorMinimoRecarga)})
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {OPCOES_RAPIDAS.map((v) => {
                    const ativo = !modoPersonalizado && valorSelecionado === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          setModoPersonalizado(false);
                          setValorSelecionado(v);
                        }}
                        className={`py-2.5 rounded-xl text-xs font-black border transition cursor-pointer ${
                          ativo
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : isDark
                            ? 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-700'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        {formatCurrency(v)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Ou informe outro valor (R$)
                </label>
                <input
                  type="number"
                  min={valorMinimoRecarga}
                  step="1"
                  placeholder={`Ex: ${valorMinimoRecarga.toFixed(2)}`}
                  value={modoPersonalizado ? valorPersonalizado : ''}
                  onFocus={() => setModoPersonalizado(true)}
                  onChange={(e) => {
                    setModoPersonalizado(true);
                    setValorPersonalizado(e.target.value);
                  }}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold border outline-none transition ${
                    isDark
                      ? 'bg-slate-950 border-slate-800 text-white focus:border-emerald-500'
                      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
                  }`}
                />
              </div>

              <div
                className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                  isDark
                    ? 'bg-emerald-950/25 border-emerald-800/50 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <span>Estimativa em produção:</span>
                <span className="font-black">~{notasEstimadas} notas autorizadas</span>
              </div>

              {erro && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium">
                  {erro}
                </div>
              )}

              <button
                type="button"
                disabled={gerandoPix}
                onClick={handleIniciarCheckoutMp}
                className="w-full py-3 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                {gerandoPix ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Iniciando Mercado Pago...</span>
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    <span>Pagar {formatCurrency(valorEfetivo)} com Mercado Pago</span>
                  </>
                )}
              </button>

              <div className={`flex items-center justify-center gap-1.5 text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Processado exclusivamente via Mercado Pago • Sem mensalidade fixa</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
