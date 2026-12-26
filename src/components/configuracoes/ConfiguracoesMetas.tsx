import React, { useState, useEffect, useMemo } from 'react';
import {
  Target,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Receipt,
  AlertTriangle,
  RotateCcw,
  Save,
  CheckCircle2,
  Lock,
  X,
  ArrowLeft,
  Loader2,
  Percent,
  HelpCircle,
  ShieldAlert
} from 'lucide-react';
import { LojaMetas } from '../../types';
import { dashboardService, METAS_PADRAO_LOJA } from '../../services/dashboardService';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { useTheme } from '../../contexts/ThemeContext';
import {
  notificarConfiguracaoSalvaParaOnboarding,
  salvarRespostasOnboarding,
} from '../../services/onboardingSetupService';

export interface ConfiguracoesMetasProps {
  lojaId?: string;
  onVoltar?: () => void;
  isModal?: boolean;
  onClose?: () => void;
  onSucessoSalvar?: (novasMetas: LojaMetas) => void;
  saveRef?: React.MutableRefObject<{ salvar: () => Promise<void> } | null>;
  onDirtyChange?: (dirty: boolean) => void;
  onSalvandoChange?: (salvando: boolean) => void;
  onPodeEditarChange?: (podeEditar: boolean) => void;
  ocultarCabecalhoMobile?: boolean;
}

export const ConfiguracoesMetas: React.FC<ConfiguracoesMetasProps> = ({
  lojaId: propLojaId,
  onVoltar,
  isModal = false,
  onClose,
  onSucessoSalvar,
  saveRef,
  onDirtyChange,
  onSalvandoChange,
  onPodeEditarChange,
  ocultarCabecalhoMobile = false
}) => {
  const { isDark } = useTheme();
  const { loja, usuario } = useAuth();
  const permissions = usePermissions();
  const { mostrarSucesso, mostrarErro } = useFeedbackModal();

  const idLojaAlvo = propLojaId || loja?.id;

  // Permissão de edição restrita a gestores
  const podeEditar =
    permissions.ehOwner ||
    permissions.ehAdmin ||
    permissions.ehGerente ||
    permissions.podeAcessarConfig;

  // Estados dos campos de metas (permitindo string vazia durante a digitação para edição fluida)
  const [metaFaturamento, setMetaFaturamento] = useState<string | number>(METAS_PADRAO_LOJA.meta_faturamento);
  const [metaPedidos, setMetaPedidos] = useState<string | number>(METAS_PADRAO_LOJA.meta_pedidos);
  const [metaLucroLiquido, setMetaLucroLiquido] = useState<string | number>(METAS_PADRAO_LOJA.meta_lucro_liquido);
  const [metaTicketMedio, setMetaTicketMedio] = useState<string | number>(METAS_PADRAO_LOJA.meta_ticket_medio);
  const [metaDespesasMaximas, setMetaDespesasMaximas] = useState<string | number>(METAS_PADRAO_LOJA.meta_despesas_maximas ?? 0);
  const [metaInadimplenciaMaxima, setMetaInadimplenciaMaxima] = useState<string | number>(METAS_PADRAO_LOJA.meta_inadimplencia_maxima);
  const [metaSaudeEstoqueRuptura, setMetaSaudeEstoqueRuptura] = useState<string | number>(METAS_PADRAO_LOJA.meta_saude_estoque_max_ruptura ?? 0);

  const [carregando, setCarregando] = useState<boolean>(true);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [snapshotInicial, setSnapshotInicial] = useState<string>('');

  const normalizarSnapshotMetas = (
    fat: string | number,
    ped: string | number,
    lucro: string | number,
    ticket: string | number,
    desp: string | number,
    inad: string | number,
    rup: string | number
  ) =>
    JSON.stringify({
      fat: Math.max(0, parseFloat(String(fat)) || 0),
      ped: Math.max(0, Math.round(parseFloat(String(ped)) || 0)),
      lucro: Math.max(0, parseFloat(String(lucro)) || 0),
      ticket: Math.max(0, parseFloat(String(ticket)) || 0),
      desp: Math.max(0, parseFloat(String(desp)) || 0),
      inad: Math.min(100, Math.max(0, parseFloat(String(inad)) || 0)),
      rup: Math.min(1000, Math.max(0, Math.round(parseFloat(String(rup)) || 0))),
    });

  const snapshotAtual = useMemo(
    () =>
      normalizarSnapshotMetas(
        metaFaturamento,
        metaPedidos,
        metaLucroLiquido,
        metaTicketMedio,
        metaDespesasMaximas,
        metaInadimplenciaMaxima,
        metaSaudeEstoqueRuptura
      ),
    [
      metaFaturamento,
      metaPedidos,
      metaLucroLiquido,
      metaTicketMedio,
      metaDespesasMaximas,
      metaInadimplenciaMaxima,
      metaSaudeEstoqueRuptura,
    ]
  );

  const isDirty = Boolean(
    !carregando && snapshotInicial && snapshotAtual !== snapshotInicial
  );

  // Carrega as metas atuais da loja
  useEffect(() => {
    let ativo = true;

    async function carregar() {
      if (!idLojaAlvo) {
        setCarregando(false);
        return;
      }

      try {
        setCarregando(true);
        const dados = await dashboardService.obterMetasLoja(idLojaAlvo);
        if (ativo && dados) {
          const vFat = Number(dados.meta_faturamento ?? METAS_PADRAO_LOJA.meta_faturamento);
          const vPed = Number(dados.meta_pedidos ?? METAS_PADRAO_LOJA.meta_pedidos);
          const vLucro = Number(dados.meta_lucro_liquido ?? METAS_PADRAO_LOJA.meta_lucro_liquido);
          const vTicket = Number(dados.meta_ticket_medio ?? METAS_PADRAO_LOJA.meta_ticket_medio);
          const vDesp = Number(dados.meta_despesas_maximas ?? dados.meta_despesas ?? METAS_PADRAO_LOJA.meta_despesas_maximas ?? 0);
          const vInad = Number(dados.meta_inadimplencia_maxima ?? METAS_PADRAO_LOJA.meta_inadimplencia_maxima);
          const rupturaCarregada = Number(
            dados.meta_saude_estoque_max_ruptura !== undefined && dados.meta_saude_estoque_max_ruptura !== null
              ? dados.meta_saude_estoque_max_ruptura
              : (dados.meta_giro_estoque !== undefined ? dados.meta_giro_estoque : 0)
          );
          setMetaFaturamento(vFat);
          setMetaPedidos(vPed);
          setMetaLucroLiquido(vLucro);
          setMetaTicketMedio(vTicket);
          setMetaDespesasMaximas(vDesp);
          setMetaInadimplenciaMaxima(vInad);
          setMetaSaudeEstoqueRuptura(rupturaCarregada);
          setSnapshotInicial(normalizarSnapshotMetas(vFat, vPed, vLucro, vTicket, vDesp, vInad, rupturaCarregada));
        } else if (ativo) {
          setSnapshotInicial(
            normalizarSnapshotMetas(
              METAS_PADRAO_LOJA.meta_faturamento,
              METAS_PADRAO_LOJA.meta_pedidos,
              METAS_PADRAO_LOJA.meta_lucro_liquido,
              METAS_PADRAO_LOJA.meta_ticket_medio,
              METAS_PADRAO_LOJA.meta_despesas_maximas ?? 0,
              METAS_PADRAO_LOJA.meta_inadimplencia_maxima,
              METAS_PADRAO_LOJA.meta_saude_estoque_max_ruptura ?? 0
            )
          );
        }
      } catch (err) {
        console.error('[ConfiguracoesMetas] Erro ao carregar metas:', err);
      } finally {
        if (ativo) setCarregando(false);
      }
    }

    carregar();

    return () => {
      ativo = false;
    };
  }, [idLojaAlvo]);

  // Preenche os campos com os valores padrão de mercado
  const handleRestaurarPadroes = () => {
    setMetaFaturamento(METAS_PADRAO_LOJA.meta_faturamento);
    setMetaPedidos(METAS_PADRAO_LOJA.meta_pedidos);
    setMetaLucroLiquido(METAS_PADRAO_LOJA.meta_lucro_liquido);
    setMetaTicketMedio(METAS_PADRAO_LOJA.meta_ticket_medio);
    setMetaDespesasMaximas(METAS_PADRAO_LOJA.meta_despesas_maximas ?? 0);
    setMetaInadimplenciaMaxima(METAS_PADRAO_LOJA.meta_inadimplencia_maxima);
    setMetaSaudeEstoqueRuptura(METAS_PADRAO_LOJA.meta_saude_estoque_max_ruptura ?? 0);
  };

  // Salva as alterações na tabela loja_metas
  const handleSalvar = async () => {
    if (!idLojaAlvo) {
      mostrarErro('Identificador da loja não encontrado.');
      return;
    }

    if (!podeEditar) {
      mostrarErro('Você não possui permissão para alterar as metas da loja.');
      return;
    }

    try {
      setSalvando(true);

      const numFaturamento = Math.max(0, parseFloat(String(metaFaturamento)) || 0);
      const numPedidos = Math.max(0, Math.round(parseFloat(String(metaPedidos)) || 0));
      const numLucro = Math.max(0, parseFloat(String(metaLucroLiquido)) || 0);
      const numTicket = numPedidos > 0
        ? Math.round((numFaturamento / numPedidos) * 100) / 100
        : (parseFloat(String(metaTicketMedio)) || 0);
      const numDespesas = Math.max(0, parseFloat(String(metaDespesasMaximas)) || 0);
      const numInadimplencia = Math.min(100, Math.max(0, parseFloat(String(metaInadimplenciaMaxima)) || 0));
      const numRuptura = Math.min(1000, Math.max(0, Math.round(parseFloat(String(metaSaudeEstoqueRuptura)) || 0)));

      const payload: Partial<LojaMetas> = {
        meta_faturamento: numFaturamento,
        meta_pedidos: numPedidos,
        meta_lucro_liquido: numLucro,
        meta_ticket_medio: numTicket,
        meta_despesas_maximas: numDespesas,
        meta_despesas: numDespesas,
        meta_inadimplencia_maxima: numInadimplencia,
        meta_giro_estoque: numRuptura,
        meta_saude_estoque_max_ruptura: numRuptura
      };

      const resultado = await dashboardService.salvarMetasLoja(idLojaAlvo, payload, usuario?.id);
      mostrarSucesso('Metas da loja atualizadas com sucesso!');
      if (numFaturamento > 0) {
        await salvarRespostasOnboarding(idLojaAlvo, { metas_conferidas: true }).catch(() => {});
      }
      notificarConfiguracaoSalvaParaOnboarding('metas_loja');
      setMensagemSucesso('Metas mensais salvas com sucesso!');
      setTimeout(() => setMensagemSucesso(null), 3500);

      // Normaliza estados locais para os valores numéricos salvos
      const vDespSalvo = resultado.meta_despesas_maximas ?? numDespesas;
      const vRupSalvo = resultado.meta_saude_estoque_max_ruptura ?? numRuptura;
      setMetaFaturamento(resultado.meta_faturamento);
      setMetaPedidos(resultado.meta_pedidos);
      setMetaLucroLiquido(resultado.meta_lucro_liquido);
      setMetaTicketMedio(resultado.meta_ticket_medio);
      setMetaDespesasMaximas(vDespSalvo);
      setMetaInadimplenciaMaxima(resultado.meta_inadimplencia_maxima);
      setMetaSaudeEstoqueRuptura(vRupSalvo);
      setSnapshotInicial(
        normalizarSnapshotMetas(
          resultado.meta_faturamento,
          resultado.meta_pedidos,
          resultado.meta_lucro_liquido,
          resultado.meta_ticket_medio,
          vDespSalvo,
          resultado.meta_inadimplencia_maxima,
          vRupSalvo
        )
      );

      if (onSucessoSalvar) {
        onSucessoSalvar(resultado);
      }
    } catch (err: any) {
      console.error('[ConfiguracoesMetas] Falha ao salvar metas:', err);
      mostrarErro(err.message || 'Erro ao salvar metas da loja.');
    } finally {
      setSalvando(false);
    }
  };

  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = { salvar: handleSalvar };
    return () => {
      saveRef.current = null;
    };
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    onSalvandoChange?.(salvando || carregando);
  }, [salvando, carregando, onSalvandoChange]);

  useEffect(() => {
    onPodeEditarChange?.(podeEditar);
  }, [podeEditar, onPodeEditarChange]);

  const conteudoFormulario = (
    <div className="space-y-6">
      {/* Alerta Informativo de Permissão / Contexto */}
      {!podeEditar ? (
        <div className={`p-3.5 rounded-2xl flex items-center gap-3 text-xs font-bold ${
          isDark 
            ? 'bg-amber-500/10 border border-amber-500/30 text-amber-300' 
            : 'bg-amber-50 border-2 border-amber-300 text-amber-900'
        }`}>
          <Lock className="w-4 h-4 shrink-0 text-amber-400" />
          <span>Apenas administradores e gerentes da loja possuem permissão para alterar as metas.</span>
        </div>
      ) : (
        <div className={`p-4 rounded-2xl flex items-center justify-between gap-3 text-sm font-medium ${
          isDark
            ? 'bg-[#000000] border border-slate-800 text-slate-200'
            : 'bg-white border-2 border-slate-300 text-black'
        }`}>
          <div className="flex items-center gap-2.5">
            <Target className="w-5 h-5 text-emerald-500 shrink-0" />
            <p className="leading-relaxed">
              As metas cadastradas abaixo representam a projeção <strong className={isDark ? 'text-white' : 'text-black'}>mensal</strong> da loja. O Dashboard Cockpit converte-as automaticamente para os filtros Diário, Semanal e Anual.
            </p>
          </div>
        </div>
      )}

      {mensagemSucesso && (
        <div className={`p-3 rounded-2xl text-xs font-bold flex items-center gap-2 animate-in fade-in ${
          isDark
            ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
            : 'bg-emerald-50 border-2 border-emerald-300 text-emerald-900'
        }`}>
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{mensagemSucesso}</span>
        </div>
      )}

      {/* Grid com os 6 Cards de Metas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Meta de Faturamento Mensal */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 relative focus-within:border-emerald-500/60 shadow-xs transition ${
          isDark
            ? 'bg-[#000000] border border-slate-700'
            : 'bg-white border-2 border-slate-300'
        }`}>
          <div className="flex items-center justify-between">
            <label className={`text-sm sm:text-base font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <DollarSign className="w-4 h-4 text-emerald-500" />
              <span>1. Faturamento Mensal</span>
            </label>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
              isDark
                ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/30'
                : 'text-emerald-800 bg-emerald-50 border border-emerald-300'
            }`}>
              Em Reais
            </span>
          </div>

          <p className={`text-sm leading-relaxed font-medium ${
            isDark ? 'text-slate-300' : 'text-black'
          }`}>
            Faturamento bruto mensal total projetado para a loja.
          </p>

          <div className="relative pt-1">
            <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold pt-1 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}>
              R$
            </span>
            <input
              type="number"
              step="100"
              min="0"
              disabled={!podeEditar || carregando}
              value={metaFaturamento}
              onChange={(e) => setMetaFaturamento(e.target.value === '' ? '' : e.target.value)}
              onFocus={(e) => {
                if (metaFaturamento === 0 || metaFaturamento === '0') e.target.select();
              }}
              onBlur={() => {
                if (metaFaturamento === '' || isNaN(Number(metaFaturamento))) {
                  setMetaFaturamento(0);
                } else {
                  setMetaFaturamento(Math.max(0, parseFloat(String(metaFaturamento))));
                }
              }}
              className={`w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-bold font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition disabled:opacity-50 ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400'
              }`}
            />
          </div>
        </div>

        {/* 2. Meta de Pedidos / Vendas */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 relative focus-within:border-emerald-500/60 shadow-xs transition ${
          isDark
            ? 'bg-[#000000] border border-slate-700'
            : 'bg-white border-2 border-slate-300'
        }`}>
          <div className="flex items-center justify-between">
            <label className={`text-sm sm:text-base font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <ShoppingBag className="w-4 h-4 text-sky-500" />
              <span>2. Volume de Pedidos</span>
            </label>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
              isDark
                ? 'text-sky-400 bg-sky-500/10 border border-sky-500/30'
                : 'text-sky-800 bg-sky-50 border border-sky-300'
            }`}>
              Unidades
            </span>
          </div>

          <p className={`text-sm leading-relaxed font-medium ${
            isDark ? 'text-slate-300' : 'text-black'
          }`}>
            Quantidade de pedidos/vendas concluídas no mês.
          </p>

          <div className="relative pt-1">
            <input
              type="number"
              step="10"
              min="0"
              disabled={!podeEditar || carregando}
              value={metaPedidos}
              onChange={(e) => setMetaPedidos(e.target.value === '' ? '' : e.target.value)}
              onFocus={(e) => {
                if (metaPedidos === 0 || metaPedidos === '0') e.target.select();
              }}
              onBlur={() => {
                if (metaPedidos === '' || isNaN(Number(metaPedidos))) {
                  setMetaPedidos(0);
                } else {
                  setMetaPedidos(Math.max(0, Math.round(parseFloat(String(metaPedidos)))));
                }
              }}
              className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-black font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition disabled:opacity-50 ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400'
              }`}
            />
          </div>
        </div>

        {/* 3. Meta de Lucro Líquido Real */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 relative focus-within:border-emerald-500/60 shadow-xs transition ${
          isDark
            ? 'bg-[#000000] border border-slate-700'
            : 'bg-white border-2 border-slate-300'
        }`}>
          <div className="flex items-center justify-between">
            <label className={`text-sm sm:text-base font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <span>3. Lucro Líquido Real</span>
            </label>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
              isDark
                ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/30'
                : 'text-emerald-800 bg-emerald-50 border border-emerald-300'
            }`}>
              Em Reais
            </span>
          </div>

          <p className={`text-sm leading-relaxed font-medium ${
            isDark ? 'text-slate-300' : 'text-black'
          }`}>
            Lucro após dedução de CMV, taxas financeiras e despesas operacionais pagas.
          </p>

          <div className="relative pt-1">
            <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold pt-1 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}>
              R$
            </span>
            <input
              type="number"
              step="100"
              min="0"
              disabled={!podeEditar || carregando}
              value={metaLucroLiquido}
              onChange={(e) => setMetaLucroLiquido(e.target.value === '' ? '' : e.target.value)}
              onFocus={(e) => {
                if (metaLucroLiquido === 0 || metaLucroLiquido === '0') e.target.select();
              }}
              onBlur={() => {
                if (metaLucroLiquido === '' || isNaN(Number(metaLucroLiquido))) {
                  setMetaLucroLiquido(0);
                } else {
                  setMetaLucroLiquido(Math.max(0, parseFloat(String(metaLucroLiquido))));
                }
              }}
              className={`w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-bold font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition disabled:opacity-50 ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400'
              }`}
            />
          </div>
        </div>

        {/* 4. Meta de Despesas Operacionais (Teto Orçamentário) */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 relative focus-within:border-emerald-500/60 shadow-xs transition ${
          isDark
            ? 'bg-[#000000] border border-slate-700'
            : 'bg-white border-2 border-slate-300'
        }`}>
          <div className="flex items-center justify-between">
            <label className={`text-sm sm:text-base font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <DollarSign className="w-4 h-4 text-rose-500" />
              <span>4. Teto de Despesas Operacionais</span>
            </label>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
              isDark
                ? 'text-rose-400 bg-rose-500/10 border border-rose-500/30'
                : 'text-rose-800 bg-rose-50 border border-rose-300'
            }`}>
              Em Reais
            </span>
          </div>

          <p className={`text-sm leading-relaxed font-medium ${
            isDark ? 'text-slate-300' : 'text-black'
          }`}>
            Teto orçamentário mensal para saídas operacionais e despesas/sangrias de caixa.
          </p>

          <div className="relative pt-1">
            <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold pt-1 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}>
              R$
            </span>
            <input
              type="number"
              step="100"
              min="0"
              disabled={!podeEditar || carregando}
              value={metaDespesasMaximas}
              onChange={(e) => setMetaDespesasMaximas(e.target.value === '' ? '' : e.target.value)}
              onFocus={(e) => {
                if (metaDespesasMaximas === 0 || metaDespesasMaximas === '0') e.target.select();
              }}
              onBlur={() => {
                if (metaDespesasMaximas === '' || isNaN(Number(metaDespesasMaximas))) {
                  setMetaDespesasMaximas(0);
                } else {
                  setMetaDespesasMaximas(Math.max(0, parseFloat(String(metaDespesasMaximas))));
                }
              }}
              className={`w-full rounded-xl pl-10 pr-3.5 py-2.5 text-sm font-bold font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition disabled:opacity-50 ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400'
              }`}
            />
          </div>
        </div>

        {/* 5. Meta de Inadimplência Máxima (Escala Invertida) */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 relative focus-within:border-emerald-500/60 shadow-xs transition ${
          isDark
            ? 'bg-[#000000] border border-slate-700'
            : 'bg-white border-2 border-slate-300'
        }`}>
          <div className="flex items-center justify-between">
            <label className={`text-sm sm:text-base font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>5. Inadimplência Máxima</span>
            </label>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
              isDark
                ? 'text-amber-400 bg-amber-500/10 border border-amber-500/30'
                : 'text-amber-800 bg-amber-50 border border-amber-300'
            }`}>
              Escala Invertida (%)
            </span>
          </div>

          <p className={`text-sm leading-relaxed font-medium ${
            isDark ? 'text-slate-300' : 'text-black'
          }`}>
            Teto limite de tolerância para contas/fiados com atraso superior a 30 dias.
          </p>

          <div className="relative pt-1">
            <input
              type="number"
              step="0.5"
              min="0"
              max="100"
              disabled={!podeEditar || carregando}
              value={metaInadimplenciaMaxima}
              onChange={(e) => setMetaInadimplenciaMaxima(e.target.value === '' ? '' : e.target.value)}
              onFocus={(e) => {
                if (metaInadimplenciaMaxima === 0 || metaInadimplenciaMaxima === '0') e.target.select();
              }}
              onBlur={() => {
                if (metaInadimplenciaMaxima === '' || isNaN(Number(metaInadimplenciaMaxima))) {
                  setMetaInadimplenciaMaxima(0);
                } else {
                  setMetaInadimplenciaMaxima(Math.min(100, Math.max(0, parseFloat(String(metaInadimplenciaMaxima)))));
                }
              }}
              className={`w-full rounded-xl pl-3.5 pr-8 py-2.5 text-sm font-bold font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition disabled:opacity-50 ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400'
              }`}
            />
            <span className={`absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold pt-1 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}>
              %
            </span>
          </div>
        </div>

        {/* 6. Meta de Saúde do Estoque (Ruptura Máxima Tolerada) */}
        <div className={`rounded-2xl p-4 sm:p-5 space-y-2.5 relative focus-within:border-emerald-500/60 shadow-xs transition ${
          isDark
            ? 'bg-[#000000] border border-slate-700'
            : 'bg-white border-2 border-slate-300'
        }`}>
          <div className="flex items-center justify-between">
            <label className={`text-sm sm:text-base font-black uppercase tracking-wider flex items-center gap-1.5 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <ShieldAlert className="w-4 h-4 text-emerald-500" />
              <span>6. Saúde do Estoque</span>
            </label>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-xl ${
              isDark
                ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/30'
                : 'text-emerald-800 bg-emerald-50 border border-emerald-300'
            }`}>
              Ruptura Máxima
            </span>
          </div>

          <p className={`text-sm leading-relaxed font-medium ${
            isDark ? 'text-slate-300' : 'text-black'
          }`}>
            Teto máximo tolerável de produtos ativos com estoque zerado ou abaixo do mínimo configurado (ex: meta de 0 rupturas).
          </p>

          <div className="relative pt-1">
            <input
              type="number"
              step="1"
              min="0"
              max="500"
              disabled={!podeEditar || carregando}
              value={metaSaudeEstoqueRuptura}
              onChange={(e) => setMetaSaudeEstoqueRuptura(e.target.value === '' ? '' : e.target.value)}
              onFocus={(e) => {
                if (metaSaudeEstoqueRuptura === 0 || metaSaudeEstoqueRuptura === '0') e.target.select();
              }}
              onBlur={() => {
                if (metaSaudeEstoqueRuptura === '' || isNaN(Number(metaSaudeEstoqueRuptura))) {
                  setMetaSaudeEstoqueRuptura(0);
                } else {
                  setMetaSaudeEstoqueRuptura(Math.min(1000, Math.max(0, Math.round(parseFloat(String(metaSaudeEstoqueRuptura))))));
                }
              }}
              className={`w-full rounded-xl pl-3.5 pr-14 py-2.5 text-sm font-bold font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition disabled:opacity-50 ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400'
              }`}
            />
            <span className={`absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs font-bold pt-1 ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}>
              itens
            </span>
          </div>
        </div>
      </div>

      {/* Barra de Ações Inferior */}
      <div className={`flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t ${
        isDark ? 'border-slate-800' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
          {onVoltar && (
            <button
              type="button"
              onClick={onVoltar}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer ${
                isDark
                  ? 'bg-[#000000] hover:bg-slate-800 text-white border border-slate-700'
                  : 'bg-white hover:bg-slate-100 text-black border-2 border-slate-300'
              }`}
            >
              Voltar
            </button>
          )}

          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2.5 rounded-xl text-xs transition cursor-pointer ${
                isDark
                  ? 'bg-[#000000] hover:bg-slate-800 text-white font-bold border border-slate-700'
                  : 'bg-slate-100 hover:bg-slate-200 text-black font-semibold border border-slate-300'
              }`}
            >
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const botaoSalvarTopo = podeEditar ? (
    <button
      type="button"
      disabled={!isDirty || salvando || carregando}
      onClick={handleSalvar}
      className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 border transition whitespace-nowrap shrink-0 ${
        isDirty && !salvando && !carregando
          ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
      }`}
    >
      {salvando ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Salvando...</span>
        </>
      ) : (
        <>
          <Save className="w-4 h-4" />
          <span>Salvar Alterações</span>
        </>
      )}
    </button>
  ) : null;

  // Se renderizado como Modal Flutuante
  if (isModal) {
    return (
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
        <div className={`w-full max-w-3xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh] ${
          isDark
            ? 'bg-[#000000] border border-slate-700 text-white'
            : 'bg-white border-2 border-slate-300 text-black'
        }`}>
          {/* Header do Modal */}
          <div className={`p-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'bg-[#000000] border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isDark ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
              }`}>
                <Target className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className={`font-black text-sm ${isDark ? 'text-white' : 'text-black'}`}>Configurar Metas da Loja</h3>
                <p className={`text-sm leading-relaxed font-medium truncate ${isDark ? 'text-slate-300' : 'text-black'}`}>Parâmetros executivos mensais para os velocímetros F1</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {botaoSalvarTopo}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className={`p-1.5 rounded-xl transition cursor-pointer ${
                    isDark
                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                  }`}
                  title="Fechar (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className={`flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 custom-scrollbar ${
            isDark ? 'bg-[#08131A]' : 'bg-slate-100'
          }`}>
            {conteudoFormulario}
          </div>
        </div>
      </div>
    );
  }

  // Se renderizado na página de Configurações
  return (
    <div className={`rounded-3xl p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-6 animate-in fade-in ${
      isDark
        ? 'bg-[#000000] border border-slate-700 text-white'
        : 'bg-white border-2 border-slate-300 text-black'
    }`}>
      <div className={`${ocultarCabecalhoMobile ? 'hidden md:flex' : 'flex'} sticky top-0 z-10 backdrop-blur-md items-center justify-between gap-3 border-b py-3 -mx-4 px-4 sm:-mx-6 sm:px-6 rounded-t-3xl ${
        isDark ? 'bg-[#000000]/95 border-slate-800' : 'bg-white/95 border-slate-200'
      }`}>
        <div className="flex items-center gap-3 min-w-0">
          {onVoltar && (
            <button
              type="button"
              onClick={onVoltar}
              className={`p-2 rounded-xl transition cursor-pointer shrink-0 ${
                isDark
                  ? 'bg-[#000000] hover:bg-slate-800 text-white border border-slate-700'
                  : 'bg-white hover:bg-slate-100 text-black border-2 border-slate-300'
              }`}
              title="Voltar ao Menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className={`font-black text-base sm:text-lg flex items-center gap-2 ${
              isDark ? 'text-white' : 'text-black'
            }`}>
              <Target className="w-5 h-5 text-emerald-500 shrink-0" />
              <span>Metas da Loja (Cockpit Executivo)</span>
            </h2>
            <p className={`text-sm leading-relaxed mt-0.5 font-medium ${
              isDark ? 'text-slate-300' : 'text-black'
            }`}>
              Configure as metas operacionais mensais que guiam os velocímetros de alta performance
            </p>
          </div>
        </div>

        {botaoSalvarTopo}
      </div>

      {conteudoFormulario}
    </div>
  );
};
