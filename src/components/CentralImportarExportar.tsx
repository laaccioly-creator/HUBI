import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  Users,
  Package,
  ShoppingBag,
  ArrowLeft,
  AlertTriangle,
  Info,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { ImportarClientes } from './ImportarClientes';
import { ExportarClientes } from './ExportarClientes';
import { ImportarExportarProdutos } from './ImportarExportarProdutos';
import { ImportarPedidos } from './ImportarPedidos';
import { ExportarPedidos } from './ExportarPedidos';

export type SubViewImportExport =
  | 'menu'
  | 'importar-clientes'
  | 'exportar-clientes'
  | 'importar-produtos'
  | 'exportar-produtos'
  | 'importar-pedidos'
  | 'exportar-pedidos';

interface CentralImportarExportarProps {
  onVoltar: () => void;
}

export const CentralImportarExportar: React.FC<CentralImportarExportarProps> = ({ onVoltar }) => {
  const { isDark } = useTheme();
  const [subView, setSubView] = useState<SubViewImportExport>('menu');

  if (subView === 'importar-clientes') {
    return <ImportarClientes onVoltar={() => setSubView('menu')} />;
  }

  if (subView === 'exportar-clientes') {
    return <ExportarClientes onVoltar={() => setSubView('menu')} />;
  }

  if (subView === 'importar-produtos') {
    return <ImportarExportarProdutos onVoltar={() => setSubView('menu')} abaInicial="importar" />;
  }

  if (subView === 'exportar-produtos') {
    return <ImportarExportarProdutos onVoltar={() => setSubView('menu')} abaInicial="exportar" />;
  }

  if (subView === 'importar-pedidos') {
    return <ImportarPedidos onVoltar={() => setSubView('menu')} />;
  }

  if (subView === 'exportar-pedidos') {
    return <ExportarPedidos onVoltar={() => setSubView('menu')} />;
  }

  const botoesAcao = [
    {
      id: 'importar-clientes',
      label: 'Importar Clientes',
      sublabel: 'Cadastrar contatos em lote via planilha modelo',
      icon: Users,
      actionType: 'import',
      badge: '1º Passo',
      badgeCor: 'bg-emerald-200 text-slate-900 dark:bg-emerald-600 dark:text-white border border-emerald-300/60 dark:border-emerald-500 font-bold',
      iconBg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
    },
    {
      id: 'exportar-clientes',
      label: 'Exportar Clientes',
      sublabel: 'Baixar base de contatos, dados e fiados',
      icon: Users,
      actionType: 'export',
      badge: 'Excel / CSV',
      badgeCor: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-semibold',
      iconBg: 'bg-slate-800 text-slate-300 border-slate-700'
    },
    {
      id: 'importar-produtos',
      label: 'Importar Produtos',
      sublabel: 'Cadastrar e atualizar catálogo e estoque',
      icon: Package,
      actionType: 'import',
      badge: '2º Passo',
      badgeCor: 'bg-emerald-200 text-slate-900 dark:bg-emerald-600 dark:text-white border border-emerald-300/60 dark:border-emerald-500 font-bold',
      iconBg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
    },
    {
      id: 'exportar-produtos',
      label: 'Exportar Produtos',
      sublabel: 'Baixar todos os produtos e preços cadastrados',
      icon: Package,
      actionType: 'export',
      badge: 'Excel / CSV',
      badgeCor: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-semibold',
      iconBg: 'bg-slate-800 text-slate-300 border-slate-700'
    },
    {
      id: 'importar-pedidos',
      label: 'Importar Pedidos',
      sublabel: 'Importar histórico de vendas e itens vendidos',
      icon: ShoppingBag,
      actionType: 'import',
      badge: '3º Passo',
      badgeCor: 'bg-emerald-200 text-slate-900 dark:bg-emerald-600 dark:text-white border border-emerald-300/60 dark:border-emerald-500 font-bold',
      iconBg: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
    },
    {
      id: 'exportar-pedidos',
      label: 'Exportar Pedidos',
      sublabel: 'Relatório detalhado de vendas e faturamento',
      icon: ShoppingBag,
      actionType: 'export',
      badge: 'Excel / CSV',
      badgeCor: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700 font-semibold',
      iconBg: 'bg-slate-800 text-slate-300 border-slate-700'
    }
  ];

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Topo do Módulo */}
      <div className={`flex items-center justify-between gap-4 border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onVoltar}
            className={`p-2 rounded-xl transition cursor-pointer ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                : 'bg-slate-100 hover:bg-emerald-50 text-slate-900 border border-slate-200 hover:border-emerald-300'
            }`}
            title="Voltar ao menu de configurações"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className={`font-extrabold text-base sm:text-xl flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
              <FileSpreadsheet className={`w-5 h-5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
              <span>Importar / Exportar</span>
            </h2>
            <p className={`text-sm leading-relaxed mt-0.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Gerencie a importação e exportação em massa de Clientes, Produtos e Pedidos via planilhas Excel (.xlsx) e CSV.
            </p>
          </div>
        </div>
      </div>

      {/* Banner de Alerta Didático da Ordem Recomendada */}
      <div className={`p-4 sm:p-5 rounded-3xl border shadow-sm space-y-4 ${
        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
      }`}>
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
            isDark
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div>
            <h3 className={`font-extrabold text-sm ${isDark ? 'text-white' : 'text-black'}`}>
              Atenção à Ordem Obrigatória de Importação
            </h3>
            <p className={`text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Para evitar erros de relacionamento entre as tabelas do sistema, siga rigorosamente esta sequência:
            </p>
          </div>
        </div>

        {/* Linha do Tempo da Sequência */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className={`p-3.5 rounded-2xl border space-y-1 relative ${
            isDark ? 'bg-slate-950 border-emerald-500/30' : 'bg-slate-50 border-emerald-200'
          }`}>
            <span className={`inline-block px-2.5 py-1 rounded-xl font-bold text-xs uppercase tracking-wider border ${
              isDark
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                : 'bg-emerald-100 text-emerald-900 border-emerald-300'
            }`}>
              1º Passo: Clientes
            </span>
            <p className={`text-sm font-bold pt-1 ${isDark ? 'text-white' : 'text-black'}`}>Pessoas & Compradores</p>
            <p className={`text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Os clientes devem ser cadastrados primeiro para que os pedidos possam ser vinculados a eles.
            </p>
          </div>

          <div className={`p-3.5 rounded-2xl border space-y-1 relative ${
            isDark ? 'bg-slate-950 border-emerald-500/30' : 'bg-slate-50 border-emerald-200'
          }`}>
            <span className={`inline-block px-2.5 py-1 rounded-xl font-bold text-xs uppercase tracking-wider border ${
              isDark
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                : 'bg-emerald-100 text-emerald-900 border-emerald-300'
            }`}>
              2º Passo: Produtos
            </span>
            <p className={`text-sm font-bold pt-1 ${isDark ? 'text-white' : 'text-black'}`}>Catálogo & Estoque</p>
            <p className={`text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Os produtos, códigos e preços precisam existir antes para compor os itens dos pedidos.
            </p>
          </div>

          <div className={`p-3.5 rounded-2xl border space-y-1 relative ${
            isDark ? 'bg-slate-950 border-emerald-500/30' : 'bg-slate-50 border-emerald-200'
          }`}>
            <span className={`inline-block px-2.5 py-1 rounded-xl font-bold text-xs uppercase tracking-wider border ${
              isDark
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                : 'bg-emerald-100 text-emerald-900 border-emerald-300'
            }`}>
              3º Passo: Pedidos
            </span>
            <p className={`text-sm font-bold pt-1 ${isDark ? 'text-white' : 'text-black'}`}>Vendas & Histórico</p>
            <p className={`text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Importados por último, vinculando com precisão os clientes e produtos já cadastrados.
            </p>
          </div>
        </div>
      </div>

      {/* GRADE DE BOTÕES (SEGUINDO O MESMO MODELO DE CONFIGURAÇÕES) */}
      <div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {botoesAcao.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setSubView(btn.id as SubViewImportExport)}
              className={`p-4 sm:p-5 rounded-2xl border flex flex-col items-center justify-center text-center gap-3 transition-all duration-200 cursor-pointer group relative ${
                isDark
                  ? 'bg-slate-900 border-slate-800 hover:border-emerald-500/50 hover:bg-slate-850 hover:shadow-lg hover:shadow-emerald-500/5'
                  : 'bg-white border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 shadow-xs hover:shadow-md'
              }`}
            >
              {btn.badge && (
                <span className={`absolute top-3 right-3 text-xs font-bold px-2.5 py-1 rounded-xl shadow-xs ${btn.badgeCor}`}>
                  {btn.badge}
                </span>
              )}

              <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center transition-all group-hover:scale-110 relative ${
                isDark
                  ? 'bg-slate-950 border-slate-800 group-hover:bg-emerald-500/10 group-hover:border-emerald-500/30 text-emerald-400'
                  : 'bg-slate-50 border-slate-200 group-hover:bg-emerald-100 group-hover:border-emerald-300 text-emerald-700'
              }`}>
                <btn.icon className="w-6 h-6" />
                <span className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border flex items-center justify-center text-[10px] ${
                  isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-300'
                }`}>
                  {btn.actionType === 'import' ? (
                    <Upload className={`w-2.5 h-2.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
                  ) : (
                    <Download className={`w-2.5 h-2.5 ${isDark ? 'text-cyan-400' : 'text-cyan-600'}`} />
                  )}
                </span>
              </div>

              <div>
                <span className={`font-bold text-sm transition leading-tight block ${
                  isDark
                    ? 'text-white group-hover:text-emerald-400'
                    : 'text-black group-hover:text-emerald-700'
                }`}>
                  {btn.label}
                </span>
                <span className={`text-sm leading-relaxed mt-1 block ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}>
                  {btn.sublabel}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
