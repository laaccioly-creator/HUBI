import React, { useState, useEffect, useMemo } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Users,
  ArrowLeft,
  Filter,
  CheckCircle2,
  RefreshCw
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { Cliente } from '../types';
import { clientImportExportService } from '../services/clientImportExportService';

interface ExportarClientesProps {
  onVoltar: () => void;
}

export const ExportarClientes: React.FC<ExportarClientesProps> = ({ onVoltar }) => {
  const { loja } = useAuth();
  const { isDark } = useTheme();

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [exportando, setExportando] = useState<boolean>(false);

  // Filtros
  const [apenasAtivos, setApenasAtivos] = useState<boolean>(false);
  const [apenasComTelefone, setApenasComTelefone] = useState<boolean>(false);
  const [apenasComFiado, setApenasComFiado] = useState<boolean>(false);

  const carregarClientes = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);
      const { data } = await supabase
        .from('clientes')
        .select('*')
        .eq('loja_id', loja.id)
        .order('nome', { ascending: true });

      if (data) setClientes(data as Cliente[]);
    } catch (err) {
      console.error('Erro ao carregar clientes para exportação:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarClientes();
  }, [loja?.id]);

  const clientesFiltrados = useMemo(() => {
    return clientes.filter(c => {
      if (apenasAtivos && (c as any).ativo === false) return false;
      if (apenasComTelefone && !c.telefone && !c.whatsapp) return false;
      if (apenasComFiado && Number(c.saldo_devedor_fiado || 0) <= 0) return false;
      return true;
    });
  }, [clientes, apenasAtivos, apenasComTelefone, apenasComFiado]);

  const handleExportarXLSX = () => {
    try {
      setExportando(true);
      clientImportExportService.exportarClientesXLSX(clientesFiltrados, loja?.nome_fantasia);
    } catch (err: any) {
      alert(`Erro ao exportar clientes: ${err.message}`);
    } finally {
      setExportando(false);
    }
  };

  const handleExportarCSV = () => {
    try {
      setExportando(true);
      clientImportExportService.exportarClientesCSV(clientesFiltrados, loja?.nome_fantasia);
    } catch (err: any) {
      alert(`Erro ao exportar clientes: ${err.message}`);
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
                Base de Contatos & Fiado
              </span>
            </div>
            <h2 className={`font-extrabold text-base sm:text-lg flex items-center gap-2 mt-1 ${
              isDark ? 'text-slate-100' : 'text-black'
            }`}>
              <Download className={`w-5 h-5 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
              <span>Exportar Clientes</span>
            </h2>
            <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Exporte seus contatos cadastrados, telefones, endereços e históricos de fiado para planilhas.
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
            <span className={`text-[10px] uppercase font-bold block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Total de Clientes</span>
            <span className={`text-2xl font-black ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>{clientes.length}</span>
          </div>

          <div className={`p-4 rounded-2xl border text-center space-y-1 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <span className={`text-[10px] uppercase font-bold block ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Com WhatsApp / Telefone</span>
            <span className={`text-2xl font-black ${isDark ? 'text-slate-100' : 'text-black'}`}>
              {clientes.filter(c => c.whatsapp || c.telefone).length}
            </span>
          </div>

          <div className={`p-4 rounded-2xl border text-center space-y-1 ${
            isDark ? 'bg-slate-900 border-rose-500/20' : 'bg-white border-rose-200'
          }`}>
            <span className={`text-[10px] uppercase font-bold block ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>Com Débito Fiado</span>
            <span className={`text-2xl font-black ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>
              {clientes.filter(c => Number(c.saldo_devedor_fiado || 0) > 0).length}
            </span>
          </div>
        </div>

        {/* Opções de Filtro */}
        <div className={`pt-3 border-t space-y-3 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <span className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>
            <Filter className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
            <span>Filtros de Exportação:</span>
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className={`flex items-center gap-2.5 p-3 border rounded-xl cursor-pointer transition ${
              isDark ? 'bg-slate-900 border-slate-800 hover:border-slate-700' : 'bg-white border-slate-200 hover:border-emerald-300'
            }`}>
              <input
                type="checkbox"
                checked={apenasComTelefone}
                onChange={(e) => setApenasComTelefone(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500"
              />
              <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>
                Apenas com WhatsApp / Telefone
              </span>
            </label>

            <label className={`flex items-center gap-2.5 p-3 border rounded-xl cursor-pointer transition ${
              isDark ? 'bg-slate-900 border-slate-800 hover:border-slate-700' : 'bg-white border-slate-200 hover:border-emerald-300'
            }`}>
              <input
                type="checkbox"
                checked={apenasComFiado}
                onChange={(e) => setApenasComFiado(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500"
              />
              <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>
                Apenas com Saldo Devedor (Fiado)
              </span>
            </label>

            <label className={`flex items-center gap-2.5 p-3 border rounded-xl cursor-pointer transition ${
              isDark ? 'bg-slate-900 border-slate-800 hover:border-slate-700' : 'bg-white border-slate-200 hover:border-emerald-300'
            }`}>
              <input
                type="checkbox"
                checked={apenasAtivos}
                onChange={(e) => setApenasAtivos(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500"
              />
              <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-900'}`}>
                Apenas Clientes Ativos
              </span>
            </label>
          </div>

          <div className={`text-right text-xs pt-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            Total selecionado para exportação: <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>{clientesFiltrados.length}</strong> clientes
          </div>
        </div>

        {/* Botões de Exportação */}
        <div className={`flex flex-col sm:flex-row items-center gap-3 pt-4 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <button
            type="button"
            onClick={handleExportarXLSX}
            disabled={exportando || clientesFiltrados.length === 0}
            className="w-full sm:flex-1 py-3.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-black text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50 active:scale-95"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportando ? 'Gerando arquivo...' : 'Exportar Clientes em Excel (.XLSX)'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportarCSV}
            disabled={exportando || clientesFiltrados.length === 0}
            className={`w-full sm:flex-1 py-3.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border transition cursor-pointer disabled:opacity-50 ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                : 'bg-white hover:bg-emerald-50 text-black border-slate-300 hover:border-emerald-300'
            }`}
          >
            <FileText className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
            <span>{exportando ? 'Gerando arquivo...' : 'Exportar Clientes em CSV (.CSV)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
