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

  useEffect(() => {
    carregarDadosRef.current = carregarDadosCarteira;
    aoAtualizarLojaRef.current = aoAtualizarLoja;
  }, [carregarDadosCarteira, aoAtualizarLoja]);

  // Realtime para manter saldo e extrato sincronizados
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
            event: '*',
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
            const novo = payload.new as { fiscal_saldo?: number };
            if (typeof novo.fiscal_saldo === 'number') {
              setSaldo(Number(novo.fiscal_saldo));
              aoAtualizarLojaRef.current?.({ fiscal_saldo: Number(novo.fiscal_saldo) });
            }
          }
        )
        .subscribe();
    } catch {
      // Silencioso
    }

    return () => {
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
        isDark ? 'bg-[#000000] border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900 shadow-xs'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black">Carteira Fiscal Pré-Paga</h3>
              <span
                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                  ambiente === 'producao'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                }`}
              >
                {ambiente === 'producao' ? 'Produção' : 'Homologação (Sem cobrança)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sem mensalidade fixa • Tarifa de {formatCurrency(custoEmissaoNota)} debitada apenas quando a nota é autorizada em produção
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setModalRecargaAberto(true)}
          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm shrink-0"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Recarregar via Pix</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div
          className={`p-3.5 rounded-xl border ${
            isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
            Saldo Disponível
          </span>
          <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 block">
            {formatCurrency(saldo)}
          </span>
        </div>

        <div
          className={`p-3.5 rounded-xl border ${
            isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
            Notas Estimadas (Produção)
          </span>
          <span className="text-xl font-black mt-0.5 block">
            {notasEstimadas} <span className="text-xs font-semibold text-slate-500">notas</span>
          </span>
        </div>

        <div
          className={`p-3.5 rounded-xl border ${
            isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
            Recarga Mínima Pix
          </span>
          <span className="text-xl font-black mt-0.5 block">
            {formatCurrency(valorMinimoRecarga)}
          </span>
        </div>
      </div>

      {saldoBaixo && (
        <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Saldo fiscal baixo ({formatCurrency(saldo)}). Recarregue antes de emitir em produção.
            </span>
          </div>
        </div>
      )}

      {/* Extrato Auditável */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <History className="w-3.5 h-3.5 text-slate-400" />
            <span>Extrato da Carteira Fiscal</span>
          </div>
          <button
            type="button"
            onClick={() => carregarDadosCarteira(pagina)}
            disabled={carregando}
            className="text-[11px] font-bold text-slate-500 hover:text-emerald-500 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${carregando ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>

        {carregando ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
            <span>Carregando movimentações...</span>
          </div>
        ) : transacoes.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
            Nenhuma transação registrada na carteira fiscal até o momento.
          </div>
        ) : (
          <div className="space-y-1.5">
            {transacoes.map((tx) => {
              const info = formatarRotuloTipo(tx);
              const ehCredito = tx.valor >= 0;
              return (
                <div
                  key={tx.id}
                  className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                    isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        ehCredito
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {ehCredito ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="font-bold block truncate">{tx.descricao || info.label}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        {info.label} • {formatarDataHoraLocal(tx.criado_em)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-black block ${
                        tx.status_pagamento === 'pendente'
                          ? 'text-amber-500'
                          : ehCredito
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {ehCredito ? '+' : ''}
                      {formatCurrency(tx.valor)}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      Saldo: {formatCurrency(tx.saldo_posterior)}
                    </span>
                  </div>
                </div>
              );
            })}

            {totalPaginas > 1 && (
              <div className="flex items-center justify-between pt-2 text-[11px] text-slate-500">
                <span>
                  Página {pagina} de {totalPaginas}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pagina <= 1}
                    onClick={() => setPagina((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={pagina >= totalPaginas}
                    onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
                    className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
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
