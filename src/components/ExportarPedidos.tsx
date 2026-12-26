import React, { useState, useEffect, useMemo } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  ShoppingBag,
  ArrowLeft,
  Filter,
  Calendar,
  RefreshCw
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { Pedido } from '../types';
import { orderImportExportService } from '../services/orderImportExportService';
import { obterDataLocalYYYYMMDD, obterInicioDiaISO, obterFimDiaISO } from '../utils/dateTime';

interface ExportarPedidosProps {
  onVoltar: () => void;
}

export const ExportarPedidos: React.FC<ExportarPedidosProps> = ({ onVoltar }) => {
  const { loja } = useAuth();
  const { isDark } = useTheme();

  const [pedidos, setPedidos] = useState<any[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);

  // Filtros de Data
  const dataPadraoInicio = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return obterDataLocalYYYYMMDD(d);
  }, []);

  const dataPadraoFim = useMemo(() => {
    return obterDataLocalYYYYMMDD();
  }, []);

  const [dataInicio, setDataInicio] = useState<string>(dataPadraoInicio);
  const [dataFim, setDataFim] = useState<string>(dataPadraoFim);
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');

  const carregarPedidos = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);
      const { data, error } = await supabase
        .from('pedidos')
        .select('*, cliente:clientes(*), forma_pagamento:formas_pagamento(*), itens:itens_pedido(*, produto:produtos(*))')
        .eq('loja_id', loja.id)
        .gte('data_venda', obterInicioDiaISO(dataInicio))
        .lte('data_venda', obterFimDiaISO(dataFim))
        .order('data_venda', { ascending: false });

      if (error) throw error;
      if (data) setPedidos(data);
    } catch (err) {
      console.error('Erro ao carregar pedidos para exportação:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarPedidos();
  }, [loja?.id, dataInicio, dataFim]);

  const pedidosFiltrados = useMemo(() => {
    if (filtroStatus === 'todos') return pedidos;
    if (filtroStatus === 'concluido') return pedidos.filter(p => p.status === 'concluido' || p.status === 'pago');
    if (filtroStatus === 'pendente') return pedidos.filter(p => p.status === 'pendente');
    if (filtroStatus === 'cancelado') return pedidos.filter(p => p.status === 'cancelado');
    return pedidos;
  }, [pedidos, filtroStatus]);

  const metricas = useMemo(() => {
    const totalPedidos = pedidosFiltrados.length;
    const totalFaturado = pedidosFiltrados.reduce((acc, p) => acc + Number(p.valor_total || 0), 0);
    const totalItens = pedidosFiltrados.reduce((acc, p) => {
      const itens = Array.isArray(p.itens) ? p.itens : [];
      return acc + itens.reduce((accI: number, i: any) => accI + Number(i.quantidade || 0), 0);
    }, 0);

    return { totalPedidos, totalFaturado, totalItens };
  }, [pedidosFiltrados]);

  const handleExportarXLSX = () => {
    try {
      setExportando(true);
      orderImportExportService.exportarPedidosXLSX(pedidosFiltrados, loja?.nome_fantasia);
    } catch (err: any) {
      alert(`Erro ao exportar pedidos: ${err.message}`);
    } finally {
      setExportando(false);
    }
  };

  const handleExportarCSV = () => {
    try {
      setExportando(true);
      orderImportExportService.exportarPedidosCSV(pedidosFiltrados, loja?.nome_fantasia);
    } catch (err: any) {
      alert(`Erro ao exportar pedidos: ${err.message}`);
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className={`rounded-3xl p-4 sm:p-6 shadow-sm space-y-6 animate-in fade-in border ${
      isDark ? 'bg-slate-900 border-slate-800 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
    }`}>
      {/* Topo com Título e Voltar */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 ${
        isDark ? 'border-slate-800' : 'border-slate-200'
      }`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onVoltar}
            className={`p-2 rounded-xl transition cursor-pointer shrink-0 ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                : 'bg-slate-100 hover:bg-emerald-50 text-slate-900 border border-slate-200 hover:border-emerald-300'
            }`}
            title="Voltar ao menu de importação e exportação"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}>
                Histórico & Fechamento de Caixa
              </span>
            </div>
            <h2 className={`font-extrabold text-base sm:text-lg flex items-center gap-2 mt-1 ${
              isDark ? 'text-slate-100' : 'text-black'
            }`}>
              <Download className={`w-5 h-5 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
              <span>Exportar Pedidos e Vendas</span>
            </h2>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Exporte seus relatórios de vendas com discriminação de itens, clientes, meios de pagamento e valores.
            </p>
          </div>
        </div>
      </div>

      {/* Card Resumo e Métricas */}
      <div className={`border rounded-3xl p-4 sm:p-6 space-y-5 ${
        isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'
      }`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={`p-4 rounded-2xl border text-center space-y-1 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <span className={`text-[10px] uppercase font-bold block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Total de Pedidos</span>
            <span className={`text-2xl font-black ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>{metricas.totalPedidos}</span>
          </div>

          <div className={`p-4 rounded-2xl border text-center space-y-1 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <span className={`text-[10px] uppercase font-bold block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Itens Vendidos</span>
            <span className={`text-2xl font-black ${isDark ? 'text-slate-100' : 'text-black'}`}>{metricas.totalItens}</span>
          </div>

          <div className={`p-4 rounded-2xl border text-center space-y-1 ${
            isDark ? 'bg-slate-900 border-emerald-500/30' : 'bg-white border-emerald-200'
          }`}>
            <span className={`text-[10px] uppercase font-bold block ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>Valor Total Faturado</span>
            <span className={`text-2xl font-black ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>R$ {metricas.totalFaturado.toFixed(2)}</span>
          </div>
        </div>

        {/* Filtros de Período e Status */}
        <div className={`pt-3 border-t space-y-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={`text-xs font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>Data Inicial:</label>
              <input
                type="date"
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className={`text-xs font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>Data Final:</label>
              <input
                type="date"
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
                className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className={`text-xs font-bold block mb-1 ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>Status do Pedido:</label>
              <select
                value={filtroStatus}
                onChange={(e) => setFiltroStatus(e.target.value)}
                className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                }`}
              >
                <option value="todos">Todos os status</option>
                <option value="concluido">Pagos / Concluídos</option>
                <option value="pendente">Pendentes</option>
                <option value="cancelado">Cancelados</option>
              </select>
            </div>
          </div>

          <div className={`text-right text-xs pt-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            {carregando ? (
              <span className={`inline-flex items-center gap-1.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Carregando pedidos...
              </span>
            ) : (
              <span>Total selecionado para exportação: <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>{pedidosFiltrados.length}</strong> pedidos</span>
            )}
          </div>
        </div>

        {/* Botões de Exportação */}
        <div className={`flex flex-col sm:flex-row items-center gap-3 pt-4 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <button
            type="button"
            onClick={handleExportarXLSX}
            disabled={exportando || pedidosFiltrados.length === 0}
            className="w-full sm:flex-1 py-3.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-black text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50 active:scale-95"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportando ? 'Gerando arquivo...' : 'Exportar Pedidos em Excel (.XLSX)'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportarCSV}
            disabled={exportando || pedidosFiltrados.length === 0}
            className={`w-full sm:flex-1 py-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition cursor-pointer disabled:opacity-50 ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                : 'bg-white hover:bg-emerald-50 text-black border-slate-300 hover:border-emerald-300'
            }`}
          >
            <FileText className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
            <span>{exportando ? 'Gerando arquivo...' : 'Exportar Pedidos em CSV (.CSV)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
