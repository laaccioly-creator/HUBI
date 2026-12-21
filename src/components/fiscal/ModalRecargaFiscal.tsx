import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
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
  const [dadosPix, setDadosPix] = useState<RespostaRecargaPixFiscal | null>(null);
  const [copiado, setCopiado] = useState<boolean>(false);
  const [pagamentoConfirmado, setPagamentoConfirmado] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) {
      setDadosPix(null);
      setPagamentoConfirmado(false);
      setErro(null);
      setCopiado(false);
    }
  }, [aberto]);

  const aoConcluirRecargaRef = useRef(aoConcluirRecarga);
  useEffect(() => {
    aoConcluirRecargaRef.current = aoConcluirRecarga;
  }, [aoConcluirRecarga]);

  // Escuta via Supabase Realtime a confirmação da recarga na tabela loja_fiscal_transacoes
  useEffect(() => {
    if (!aberto || !dadosPix?.transacaoId || pagamentoConfirmado) return;

    const sufixo = Math.random().toString(36).substring(2, 9);
    const nomeCanal = `recarga_fiscal_${dadosPix.transacaoId}_${sufixo}`;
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
            filter: `id=eq.${dadosPix.transacaoId}`,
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
                  Number(loja.fiscal_saldo ?? 0) + dadosPix.valor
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
  }, [aberto, dadosPix?.transacaoId, dadosPix?.valor, pagamentoConfirmado, loja.fiscal_saldo]);

  if (!aberto) return null;

  const valorEfetivo = modoPersonalizado
    ? Number(valorPersonalizado.replace(',', '.')) || 0
    : valorSelecionado;

  const notasEstimadas =
    custoEmissaoNota > 0 ? Math.floor(valorEfetivo / custoEmissaoNota) : 0;

  const handleGerarPix = async () => {
    setErro(null);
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
      setDadosPix(resposta);
    } catch (e) {
      setErro(
        e instanceof Error
          ? e.message
          : 'Não foi possível gerar a cobrança Pix. Tente novamente.'
      );
    } finally {
      setGerandoPix(false);
    }
  };

  const handleCopiarPix = async () => {
    if (!dadosPix?.qrCode) return;
    try {
      await navigator.clipboard.writeText(dadosPix.qrCode);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    } catch {
      // Ignora erro de clipboard
    }
  };

  const handleVerificarPagamento = async () => {
    if (!dadosPix) return;
    setVerificandoPagamento(true);
    setErro(null);
    try {
      const statusRes = await fiscalWalletService.verificarStatusTransacao(
        loja.id,
        dadosPix.transacaoId
      );
      if (statusRes.concluido) {
        setPagamentoConfirmado(true);
        aoConcluirRecarga?.(statusRes.saldoPosterior);
      } else {
        setErro('Pagamento ainda aguardando compensação do Pix pelo Mercado Pago.');
      }
    } catch (e) {
      setErro(
        e instanceof Error
          ? e.message
          : 'Não foi possível verificar o status do pagamento agora.'
      );
    } finally {
      setVerificandoPagamento(false);
    }
  };

  const urlCheckoutAlternativa =
    dadosPix?.modo === 'sandbox' && dadosPix?.sandboxInitPoint
      ? dadosPix.sandboxInitPoint
      : dadosPix?.checkoutUrl || dadosPix?.ticketUrl;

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
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`text-base font-bold ${isDark ? 'text-slate-100' : 'text-black'}`}>
                Recarregar Carteira Fiscal
              </h3>
              <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                Pagamento exclusivo via Mercado Pago (Pix) • {formatCurrency(custoEmissaoNota)} por nota em produção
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
              <p className="text-xs text-slate-500 dark:text-slate-400">
                O valor de {formatCurrency(dadosPix?.valor ?? valorEfetivo)} já foi creditado na carteira fiscal da loja.
              </p>
              <button
                type="button"
                onClick={aoFechar}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold transition cursor-pointer"
              >
                Concluir
              </button>
            </div>
          ) : dadosPix ? (
            <div className="space-y-4">
              <div className="text-center space-y-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${
                    isDark
                      ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                      : 'bg-emerald-50 border-emerald-500 text-emerald-950'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Aguardando pagamento Mercado Pago — Pix ({formatCurrency(dadosPix.valor)})
                </span>
                <p className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                  Escaneie o QR Code ou copie o código Pix abaixo. O saldo é liberado automaticamente via Mercado Pago.
                </p>
              </div>

              {dadosPix.qrCodeBase64 ? (
                <div className="flex flex-col items-center gap-2 p-4 rounded-2xl bg-white border border-slate-400">
                  <img
                    src={`data:image/png;base64,${dadosPix.qrCodeBase64}`}
                    alt="QR Code Pix Mercado Pago Recarga Fiscal"
                    className="w-44 h-44 object-contain"
                  />
                  <span className="text-sm font-black text-black">
                    {formatCurrency(dadosPix.valor)}
                  </span>
                </div>
              ) : null}

              {dadosPix.qrCode ? (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                    Pix Copia e Cola
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={dadosPix.qrCode}
                      className={`flex-1 rounded-xl px-3 py-2 text-[11px] font-mono border ${
                        isDark
                          ? 'bg-slate-950 border-slate-800 text-slate-300'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleCopiarPix}
                      className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                    >
                      {copiado ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiado ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              ) : null}

              {urlCheckoutAlternativa ? (
                <a
                  href={urlCheckoutAlternativa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir Checkout Pix Mercado Pago</span>
                </a>
              ) : null}

              {erro && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium">
                  {erro}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={verificandoPagamento}
                  onClick={handleVerificarPagamento}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  {verificandoPagamento ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Já paguei, verificar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDadosPix(null);
                    setErro(null);
                  }}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    isDark
                      ? 'border-slate-700 bg-slate-800 text-slate-200'
                      : 'border-slate-300 bg-slate-100 text-slate-800'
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
                onClick={handleGerarPix}
                className="w-full py-3 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                {gerandoPix ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Iniciando Mercado Pago...</span>
                  </>
                ) : (
                  <>
                    <QrCode className="w-4 h-4" />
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
