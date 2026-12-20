import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AlertTriangle, Unlock, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  caixaService,
  buscarUltimoFechamentoCaixa,
  abrirSessaoCaixa,
  DivergenciaAberturaCaixaError,
  UltimoFechamentoCaixaResumo
} from '../../services/caixaService';
import { SessaoCaixa } from '../../types';
import { formatarDataLocal } from '../../utils/dateTime';
import { formatarMoeda } from '../../utils/formatters';

export interface ModalAberturaCaixaProps {
  isOpen: boolean;
  onClose: () => void;
  terminalId?: string;
  onCaixaAberto?: (novaSessao: SessaoCaixa) => void | Promise<void>;
  onUltimoFechamentoCarregado?: (ultimo: UltimoFechamentoCaixaResumo | null) => void;
}

const parseFundoTrocoInicial = (raw: string): number => {
  const limpo = raw.trim().replace(/\s+/g, '');
  if (!limpo) return 0;

  let normalizado = limpo;
  if (limpo.includes(',')) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else {
    const partes = limpo.split('.');
    if (partes.length > 2) {
      const decimal = partes.pop();
      normalizado = `${partes.join('')}.${decimal}`;
    }
  }

  const parsed = parseFloat(normalizado);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100) / 100;
};

export const ModalAberturaCaixa: React.FC<ModalAberturaCaixaProps> = ({
  isOpen,
  onClose,
  terminalId: terminalIdProp,
  onCaixaAberto,
  onUltimoFechamentoCarregado
}) => {
  const { loja, usuario } = useAuth();
  const { tema } = useTheme();
  const isDark = tema === 'dark';
  const permissions = usePermissions();
  const { mostrarSucesso, mostrarErro, mostrarAviso } = useFeedbackModal();

  const [fundoTroco, setFundoTroco] = useState<string>('');
  const [abrindoCaixa, setAbrindoCaixa] = useState<boolean>(false);
  const [ultimaSessaoFechada, setUltimaSessaoFechada] = useState<UltimoFechamentoCaixaResumo | null>(null);
  const [carregandoUltimoFechamento, setCarregandoUltimoFechamento] = useState<boolean>(false);
  const [justificativaAbertura, setJustificativaAbertura] = useState<string>('');
  const [erroJustificativaAbertura, setErroJustificativaAbertura] = useState<string>('');
  const [tentouConfirmarAbertura, setTentouConfirmarAbertura] = useState<boolean>(false);

  const inputFundoTrocoRef = useRef<HTMLInputElement>(null);
  const inputJustificativaAberturaRef = useRef<HTMLTextAreaElement>(null);

  const terminalId = terminalIdProp?.trim() || caixaService.obterTerminalId();

  useRegisterOverlay(isOpen, onClose, 'modal-abertura-caixa-unificado', 'modal');

  const carregarUltimaSessaoFechada = async (): Promise<UltimoFechamentoCaixaResumo | null> => {
    if (!loja?.id) {
      setUltimaSessaoFechada(null);
      onUltimoFechamentoCarregado?.(null);
      return null;
    }
    setCarregandoUltimoFechamento(true);
    try {
      const ultima = await buscarUltimoFechamentoCaixa(loja.id, terminalId);
      setUltimaSessaoFechada(ultima);
      onUltimoFechamentoCarregado?.(ultima);
      return ultima;
    } finally {
      setCarregandoUltimoFechamento(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setFundoTroco('');
    setJustificativaAbertura('');
    setErroJustificativaAbertura('');
    setTentouConfirmarAbertura(false);
    setUltimaSessaoFechada(null);
    void carregarUltimaSessaoFechada();
  }, [isOpen, loja?.id, terminalId]);

  const divergenciaAberturaAtual = useMemo(() => {
    if (!ultimaSessaoFechada || ultimaSessaoFechada.saldo_declarado_dinheiro === null) {
      return null;
    }
    const saldoAnterior = Number(ultimaSessaoFechada.saldo_declarado_dinheiro);
    const fundoInformado = parseFundoTrocoInicial(fundoTroco);
    const diff = Number((fundoInformado - saldoAnterior).toFixed(2));
    if (Math.abs(diff) <= 0.01) {
      return null;
    }
    return {
      tipo: (diff < 0 ? 'menor' : 'maior') as 'menor' | 'maior',
      saldoAnterior,
      fundoInformado,
      diferenca: Number(Math.abs(diff).toFixed(2))
    };
  }, [ultimaSessaoFechada, fundoTroco]);

  const exibirDivergenciaNoModal = Boolean(
    divergenciaAberturaAtual && (fundoTroco.trim() !== '' || tentouConfirmarAbertura)
  );

  const concluirAberturaSessao = async (opcoes: {
    fundoAbertura: number;
    observacoesAbertura?: string;
    observacaoDivergenciaAbertura?: string;
  }) => {
    if (!loja?.id || !usuario?.id) return;
    try {
      setAbrindoCaixa(true);
      const nova = await abrirSessaoCaixa(
        loja.id,
        usuario.id,
        opcoes.fundoAbertura,
        terminalId,
        opcoes.observacoesAbertura,
        opcoes.observacaoDivergenciaAbertura
      );

      setFundoTroco('');
      setJustificativaAbertura('');
      setErroJustificativaAbertura('');
      setTentouConfirmarAbertura(false);
      onClose();
      mostrarSucesso(
        `Sessão de caixa aberta com sucesso no terminal ${nova.terminal_id}! Fundo de troco: ${formatarMoeda(opcoes.fundoAbertura)}`
      );
      await onCaixaAberto?.(nova);
    } catch (err: unknown) {
      if (err instanceof DivergenciaAberturaCaixaError) {
        setUltimaSessaoFechada(err.ultimoFechamento);
        onUltimoFechamentoCarregado?.(err.ultimoFechamento);
        setTentouConfirmarAbertura(true);
        setErroJustificativaAbertura('');
        setTimeout(() => {
          inputJustificativaAberturaRef.current?.focus();
        }, 50);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Erro ao abrir caixa.';
      const titulo = msg.includes('Bloqueio de Concorrência')
        ? 'Bloqueio de Concorrência'
        : msg.includes('sessoes_caixa') || msg.includes('schema cache')
        ? 'Tabela Não Encontrada no Supabase'
        : 'Erro ao Abrir Caixa';
      mostrarErro(msg, titulo);
    } finally {
      setAbrindoCaixa(false);
    }
  };

  const handleAbrirSessao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !usuario?.id) return;
    if (!permissions.podeAbrirFecharCaixa) {
      mostrarAviso('Permissão restrita. Seu usuário não possui autorização para abrir ou fechar o caixa.', 'Acesso Restrito');
      return;
    }

    const avisoEstavaVisivel = exibirDivergenciaNoModal;
    const saldoAnteriorVisivel = divergenciaAberturaAtual?.saldoAnterior ?? null;
    const valFundo = parseFundoTrocoInicial(fundoTroco);
    // Sempre consulta o último fechamento direto no banco para evitar cache stale após fechar/reabrir
    const refFechamento = await carregarUltimaSessaoFechada();

    if (!refFechamento || refFechamento.saldo_declarado_dinheiro === null) {
      await concluirAberturaSessao({ fundoAbertura: valFundo });
      return;
    }

    const saldoAnterior = Number(refFechamento.saldo_declarado_dinheiro);
    const diff = Number((valFundo - saldoAnterior).toFixed(2));

    if (Math.abs(diff) <= 0.01) {
      await concluirAberturaSessao({ fundoAbertura: valFundo });
      return;
    }

    const mesmoSaldoAnterior =
      avisoEstavaVisivel &&
      saldoAnteriorVisivel !== null &&
      Math.abs(saldoAnteriorVisivel - saldoAnterior) <= 0.01;

    setTentouConfirmarAbertura(true);

    if (!mesmoSaldoAnterior) {
      setErroJustificativaAbertura('');
      setTimeout(() => {
        inputJustificativaAberturaRef.current?.focus();
      }, 50);
      return;
    }

    const texto = justificativaAbertura.trim();
    if (!texto) {
      setErroJustificativaAbertura('Informe uma justificativa para confirmar a abertura com divergência.');
      setTimeout(() => {
        inputJustificativaAberturaRef.current?.focus();
      }, 50);
      return;
    }

    const diferenca = Number(Math.abs(diff).toFixed(2));
    const sinal = diff < 0 ? '-' : '+';
    const observacaoDivergenciaAbertura = `[Abertura com divergência | Último fechamento: ${formatarMoeda(saldoAnterior)} | Informado: ${formatarMoeda(valFundo)} | Diferença: ${sinal}${formatarMoeda(diferenca)}] Justificativa: ${texto}`;

    setErroJustificativaAbertura('');
    await concluirAberturaSessao({
      fundoAbertura: valFundo,
      observacaoDivergenciaAbertura
    });
  };

  if (!isOpen) return null;

  const classeBotaoFecharModal = isDark
    ? 'p-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer transition'
    : 'p-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 shadow-xs cursor-pointer transition';

  const classeBotaoPrimario = 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold';

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-[120] animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Abertura de Caixa"
    >
      <div
        className={`rounded-3xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl ${
          isDark ? 'bg-[#08131A] text-white border-2 border-slate-400' : 'bg-slate-100 text-black border-2 border-slate-300'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b pb-3 ${
            isDark ? 'border-slate-700' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center font-bold">
              <Unlock className="w-5 h-5" />
            </div>
            <div>
              <h3 className={`font-black text-base ${isDark ? 'text-white' : 'text-black'}`}>Abertura de Caixa</h3>
              <p className={`text-[11px] font-medium ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>Início de turno e fundo de troco</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={classeBotaoFecharModal}
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleAbrirSessao} className="space-y-4">
          <div
            className={`p-3.5 rounded-2xl border space-y-1.5 text-xs ${
              isDark ? 'bg-[#000000] border-slate-700' : 'bg-white border-2 border-slate-300'
            }`}
          >
            <div className="flex justify-between">
              <span className={isDark ? 'text-slate-300 font-bold' : 'text-slate-900 font-bold'}>Terminal de Caixa:</span>
              <strong className={`uppercase font-black ${isDark ? 'text-white' : 'text-black'}`}>{terminalId}</strong>
            </div>
            <div className="flex justify-between">
              <span className={isDark ? 'text-slate-300 font-bold' : 'text-slate-900 font-bold'}>Operador:</span>
              <strong className={`font-black ${isDark ? 'text-white' : 'text-black'}`}>{usuario?.nome_completo || 'Operador'}</strong>
            </div>
            <p
              className={`text-[10px] pt-1 border-t font-medium ${
                isDark ? 'text-slate-400 border-slate-800' : 'text-slate-900 border-slate-200'
              }`}
            >
              🔒 O sistema valida a concorrência e impede a abertura simultânea de mais de uma sessão ativa neste terminal.
            </p>
          </div>

          <div>
            <label className={`text-xs font-black block mb-1 ${isDark ? 'text-white' : 'text-black'}`}>
              Fundo de Troco Inicial em Dinheiro (R$):
            </label>
            <input
              ref={inputFundoTrocoRef}
              type="text"
              inputMode="decimal"
              autoFocus
              placeholder="0,00"
              value={fundoTroco}
              onChange={(e) => {
                setFundoTroco(e.target.value.replace(/[^0-9.,]/g, ''));
                setErroJustificativaAbertura('');
              }}
              className={`w-full rounded-xl px-4 py-3 text-2xl font-black text-center focus:outline-none transition border-2 ${
                isDark
                  ? 'bg-[#000000] border-emerald-500 text-emerald-400 placeholder:text-emerald-400/40'
                  : 'bg-emerald-50/50 border-emerald-500 text-emerald-700 placeholder:text-emerald-700/45'
              }`}
            />
            {carregandoUltimoFechamento ? (
              <span className={`text-[11px] block text-center mt-1.5 font-semibold ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                Consultando último fechamento...
              </span>
            ) : ultimaSessaoFechada && ultimaSessaoFechada.saldo_declarado_dinheiro !== null ? (
              <span className={`text-[11px] block text-center mt-1.5 font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                Último fechamento (dinheiro): {formatarMoeda(ultimaSessaoFechada.saldo_declarado_dinheiro)}
                {ultimaSessaoFechada.fechado_em ? ` em ${formatarDataLocal(ultimaSessaoFechada.fechado_em)}` : ''}
              </span>
            ) : null}
            <span className={`text-[10px] block text-center mt-1 font-medium ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>
              Valor físico inicial em cédulas e moedas na gaveta (deixe em branco para abrir com R$ 0,00)
            </span>
          </div>

          {exibirDivergenciaNoModal && divergenciaAberturaAtual && (
            <div className="space-y-3 animate-in fade-in">
              <div
                className={`p-3.5 rounded-2xl border-2 space-y-1.5 text-xs leading-relaxed ${
                  isDark ? 'bg-[#000000] border-amber-500/60 text-slate-100' : 'bg-amber-50 border-amber-400 text-slate-950'
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 font-black text-center">
                  <AlertTriangle className={`w-4 h-4 shrink-0 ${isDark ? 'text-amber-300' : 'text-amber-700'}`} />
                  <span>Divergência no Valor de Abertura</span>
                </div>
                <p className="font-black text-center">
                  Esperado: {formatarMoeda(divergenciaAberturaAtual.saldoAnterior)} | Informado:{' '}
                  {formatarMoeda(divergenciaAberturaAtual.fundoInformado)} | Diferença:{' '}
                  <span className={isDark ? 'text-amber-300' : 'text-amber-900'}>
                    {divergenciaAberturaAtual.tipo === 'menor' ? '-' : '+'}
                    {formatarMoeda(divergenciaAberturaAtual.diferenca)}
                  </span>
                </p>
                <p className={`text-[11px] font-medium text-center ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                  Se houve sangria ou retirada para o cofre, ela deve ser informada. Corrija o valor ou justifique a diferença para confirmar a abertura.
                </p>
              </div>

              <div>
                <label className={`text-xs font-black block mb-1.5 ${isDark ? 'text-white' : 'text-black'}`}>
                  Justificativa da divergência *
                </label>
                <textarea
                  ref={inputJustificativaAberturaRef}
                  rows={3}
                  placeholder="Informe o motivo da diferença ou se houve sangria não lançada..."
                  value={justificativaAbertura}
                  onChange={(e) => {
                    setJustificativaAbertura(e.target.value);
                    setErroJustificativaAbertura('');
                  }}
                  className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:outline-none transition ${
                    erroJustificativaAbertura
                      ? isDark
                        ? 'bg-[#000000] border-2 border-rose-500 text-white placeholder:text-slate-400 focus:border-rose-400'
                        : 'bg-white border-2 border-rose-500 text-black placeholder:text-slate-600 focus:border-rose-600'
                      : isDark
                      ? 'bg-[#000000] border border-slate-600 text-white placeholder:text-slate-400 focus:border-emerald-400'
                      : 'bg-white border-2 border-slate-400 text-black placeholder:text-slate-600 focus:border-emerald-600'
                  }`}
                />
                {erroJustificativaAbertura && (
                  <p className={`text-[11px] font-bold mt-1 ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>
                    {erroJustificativaAbertura}
                  </p>
                )}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={abrindoCaixa || carregandoUltimoFechamento}
            className={`w-full py-3.5 rounded-xl text-xs shadow-xs transition cursor-pointer disabled:opacity-50 ${classeBotaoPrimario}`}
          >
            {abrindoCaixa
              ? 'Abrindo Sessão...'
              : carregandoUltimoFechamento
              ? 'Verificando último fechamento...'
              : exibirDivergenciaNoModal
              ? 'Confirmar Abertura com Justificativa'
              : 'Confirmar Abertura de Caixa'}
          </button>
        </form>
      </div>
    </div>
  );
};
