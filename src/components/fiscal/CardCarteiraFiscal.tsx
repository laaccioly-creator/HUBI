import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  Loader2,
  PlusCircle,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Loja } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { fiscalWalletService } from '../../services/fiscal/fiscalWalletService';
import { LojaFiscalTransacao } from '../../services/fiscal/fiscalTypes';
import { formatarMoeda as formatCurrency } from '../../utils/formatters';
import { formatarDataHoraLocal } from '../../utils/dateTime';
import { ModalRecargaFiscal } from './ModalRecargaFiscal';

interface CardCarteiraFiscalProps {
  loja: Loja;
  usuarioId?: string | null;
  aoAtualizarLoja?: (parcial?: Partial<Loja>) => void;
}

const ITENS_POR_PAGINA = 6;

export const CardCarteiraFiscal: React.FC<CardCarteiraFiscalProps> = ({
  loja,
  usuarioId,
  aoAtualizarLoja,
}) => {
  const { isDark } = useTheme();
  const [saldo, setSaldo] = useState<number>(Number(loja.fiscal_saldo ?? 0));
  const [alertaSaldoBaixo, setAlertaSaldoBaixo] = useState<number>(
    Number(loja.fiscal_alerta_saldo_baixo ?? 2.0)
  );
  const [custoEmissaoNota, setCustoEmissaoNota] = useState<number>(0.1);
  const [valorMinimoRecarga, setValorMinimoRecarga] = useState<number>(10.0);
  const [ambiente, setAmbiente] = useState<'homologacao' | 'producao'>('homologacao');

  const [transacoes, setTransacoes] = useState<LojaFiscalTransacao[]>([]);
  const [totalTransacoes, setTotalTransacoes] = useState<number>(0);
  const [pagina, setPagina] = useState<number>(1);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [modalRecargaAberto, setModalRecargaAberto] = useState<boolean>(false);

  const carregarDadosCarteira = useCallback(
    async (pagAtual = pagina) => {
      if (!loja?.id) return;
      setCarregando(true);
      try {
        const [resumo, extrato] = await Promise.all([
          fiscalWalletService.obterResumoCarteiraLoja(loja.id),
          fiscalWalletService.listarExtratoCarteira(loja.id, pagAtual, ITENS_POR_PAGINA),
        ]);
        setSaldo(resumo.saldo);
        setAlertaSaldoBaixo(resumo.alertaSaldoBaixo);
        setCustoEmissaoNota(resumo.custoEmissaoNota);
        setValorMinimoRecarga(resumo.valorMinimoRecarga);
        setAmbiente(resumo.ambiente);
        setTransacoes(extrato.transacoes);
        setTotalTransacoes(extrato.total);
      } catch {
        // Falha silenciosa para manter card renderizável
      } finally {
        setCarregando(false);
      }
    },
    [loja?.id, pagina]
  );

  useEffect(() => {
    carregarDadosCarteira(pagina);
  }, [carregarDadosCarteira, pagina]);

  const carregarDadosRef = useRef(carregarDadosCarteira);
  const aoAtualizarLojaRef = useRef(aoAtualizarLoja);
  const ultimoRefetchRetornoRef = useRef<number>(0);

  useEffect(() => {
    carregarDadosRef.current = carregarDadosCarteira;
    aoAtualizarLojaRef.current = aoAtualizarLoja;
  }, [carregarDadosCarteira, aoAtualizarLoja]);

  // Assinatura Realtime (lojas + loja_fiscal_transacoes) e refetch ao retornar para a aba
  useEffect(() => {
    if (!loja?.id) return;

    const sufixo = Math.random().toString(36).substring(2, 9);
    const nomeCanal = `carteira_fiscal_loja_${loja.id}_${sufixo}`;
    let canal: ReturnType<typeof supabase.channel> | null = null;

    try {
      canal = supabase
        .channel(nomeCanal)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'loja_fiscal_transacoes',
            filter: `loja_id=eq.${loja.id}`,
          },
          () => {
            carregarDadosRef.current(1);
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'loja_fiscal_transacoes',
            filter: `loja_id=eq.${loja.id}`,
          },
          () => {
            carregarDadosRef.current(1);
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'lojas',
            filter: `id=eq.${loja.id}`,
          },
          (payload: { new: Record<string, unknown> }) => {
            const novo = payload.new as { fiscal_saldo?: number | string };
            const saldoNum = Number(novo.fiscal_saldo);
            if (novo.fiscal_saldo !== undefined && novo.fiscal_saldo !== null && Number.isFinite(saldoNum)) {
              setSaldo(saldoNum);
              aoAtualizarLojaRef.current?.({ fiscal_saldo: saldoNum });
            }
          }
        )
        .subscribe();
    } catch {
      // Silencioso
    }

    const recarregarAoRetornar = () => {
      const agora = Date.now();
      if (agora - ultimoRefetchRetornoRef.current < 1500) return;
      ultimoRefetchRetornoRef.current = agora;
      carregarDadosRef.current(1);
    };

    const handleFocus = () => {
      recarregarAoRetornar();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        recarregarAoRetornar();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (canal) {
        supabase.removeChannel(canal).catch(() => {});
      }
    };
  }, [loja?.id]);

  const notasEstimadas =
    custoEmissaoNota > 0 ? Math.floor(Math.max(0, saldo) / custoEmissaoNota) : 0;
  const totalPaginas = Math.max(1, Math.ceil(totalTransacoes / ITENS_POR_PAGINA));
  const saldoBaixo = saldo <= alertaSaldoBaixo;

  const formatarRotuloTipo = (tx: LojaFiscalTransacao) => {
    switch (tx.tipo) {
      case 'recarga_pix':
        return {
          label:
            tx.status_pagamento === 'pendente'
              ? 'Pix Pendente'
              : tx.status_pagamento === 'cancelado'
              ? 'Pix Cancelado'
              : 'Recarga Pix',
          positivo: true,
        };
      case 'estorno':
        return { label: 'Estorno', positivo: true };
      case 'consumo_nfe':
        return { label: 'Emissão NF-e', positivo: false };
      case 'consumo_nfce':
      default:
        return { label: 'Emissão NFC-e', positivo: false };
    }
  };

  return (
    <div
      className={`rounded-2xl border p-5 space-y-4 ${
        isDark
          ? 'bg-slate-900 border-slate-600 text-slate-100'
          : 'bg-white border-slate-400 text-black shadow-xs'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`text-base font-semibold ${isDark ? 'text-slate-100' : 'text-black'}`}>
                Carteira Fiscal Pré-Paga
              </h3>
              <span
                className={`text-xs font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                  ambiente === 'producao'
                    ? isDark
                      ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-300'
                      : 'bg-emerald-100 border-emerald-500 text-emerald-950'
                    : isDark
                    ? 'bg-amber-950/60 border-amber-500/60 text-amber-200'
                    : 'bg-amber-100 border-amber-500 text-amber-950'
                }`}
              >
                {ambiente === 'producao' ? 'Produção' : 'Homologação (Sem cobrança)'}
              </span>
            </div>
            <p className={`text-sm mt-1 ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
              Sem mensalidade fixa • Tarifa de {formatCurrency(custoEmissaoNota)} debitada apenas quando a nota é autorizada em produção • Pagamento via Mercado Pago
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalRecargaAberto(true)}
          className="px-4 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Recarregar via Mercado Pago</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          className={`p-3.5 rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-400'
          }`}
        >
          <span className={`text-sm font-semibold block ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
            Saldo Disponível
          </span>
          <span className="text-xl font-black text-emerald-700 dark:text-emerald-400 mt-0.5 block">
            {formatCurrency(saldo)}
          </span>
        </div>

        <div
          className={`p-3.5 rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-400'
          }`}
        >
          <span className={`text-sm font-semibold block ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
            Notas Estimadas (Produção)
          </span>
          <span className={`text-xl font-black mt-0.5 block ${isDark ? 'text-white' : 'text-black'}`}>
            {notasEstimadas}{' '}
            <span className={`text-sm font-semibold ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
              notas
            </span>
          </span>
        </div>

        <div
          className={`p-3.5 rounded-xl border ${
            isDark ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-400'
          }`}
        >
          <span className={`text-sm font-semibold block ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
            Recarga Mínima Pix
          </span>
          <span className={`text-xl font-black mt-0.5 block ${isDark ? 'text-white' : 'text-black'}`}>
            {formatCurrency(valorMinimoRecarga)}
          </span>
        </div>
      </div>

      {saldoBaixo && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-sm font-medium ${
            isDark
              ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
              : 'border-amber-500 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Saldo fiscal baixo ({formatCurrency(saldo)}). Recarregue antes de emitir em produção.
            </span>
          </div>
        </div>
      )}

      {/* Extrato Auditável */}
      <div className={`space-y-2.5 pt-3 border-t ${isDark ? 'border-slate-700' : 'border-slate-300'}`}>
        <div className="flex items-center justify-between">
          <div className={`flex items-center gap-2 text-sm font-semibold ${isDark ? 'text-slate-100' : 'text-black'}`}>
            <History className={`w-4 h-4 ${isDark ? 'text-slate-300' : 'text-slate-800'}`} />
            <span>Extrato da Carteira Fiscal</span>
          </div>
          <button
            type="button"
            onClick={() => carregarDadosCarteira(pagina)}
            disabled={carregando}
            className={`text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 ${
              isDark ? 'text-slate-300' : 'text-slate-800'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>

        {carregando ? (
          <div className={`py-6 flex items-center justify-center gap-2 text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
            <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
            <span>Carregando movimentações...</span>
          </div>
        ) : transacoes.length === 0 ? (
          <div className={`py-5 text-center text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
            Nenhuma transação registrada na carteira fiscal até o momento.
          </div>
        ) : (
          <div className="space-y-2">
            {transacoes.map((tx) => {
              const info = formatarRotuloTipo(tx);
              const ehCredito = tx.valor >= 0;
              return (
                <div
                  key={tx.id}
                  className={`px-3.5 py-3 rounded-xl border flex items-center justify-between gap-3 text-sm ${
                    isDark ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-400'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        ehCredito
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {ehCredito ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className={`font-semibold block truncate ${isDark ? 'text-white' : 'text-black'}`}>
                        {tx.descricao || info.label}
                      </span>
                      <span className={`text-sm block ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                        {info.label} • {formatarDataHoraLocal(tx.criado_em)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-base font-bold block ${
                        tx.status_pagamento === 'pendente'
                          ? 'text-amber-600 dark:text-amber-400'
                          : ehCredito
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {ehCredito ? '+' : ''}
                      {formatCurrency(tx.valor)}
                    </span>
                    <span className={`text-sm block ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                      Saldo: {formatCurrency(tx.saldo_posterior)}
                    </span>
                  </div>
                </div>
              );
            })}

            {totalPaginas > 1 && (
              <div className={`flex items-center justify-between pt-2 text-sm ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                <span>
                  Página {pagina} de {totalPaginas}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pagina <= 1}
                    onClick={() => setPagina((p) => Math.max(1, p - 1))}
                    className={`p-1.5 rounded-lg border disabled:opacity-40 cursor-pointer ${
                      isDark ? 'border-slate-600 text-slate-100' : 'border-slate-400 text-black'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={pagina >= totalPaginas}
                    onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                    className={`p-1.5 rounded-lg border disabled:opacity-40 cursor-pointer ${
                      isDark ? 'border-slate-600 text-slate-100' : 'border-slate-400 text-black'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ModalRecargaFiscal
        aberto={modalRecargaAberto}
        aoFechar={() => setModalRecargaAberto(false)}
        loja={loja}
        usuarioId={usuarioId}
        custoEmissaoNota={custoEmissaoNota}
        valorMinimoRecarga={valorMinimoRecarga}
        aoConcluirRecarga={(novoSaldo) => {
          setSaldo(novoSaldo);
          aoAtualizarLoja?.({ fiscal_saldo: novoSaldo });
          void carregarDadosCarteira(1);
        }}
      />
    </div>
  );
};
