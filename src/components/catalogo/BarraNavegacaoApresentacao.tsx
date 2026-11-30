import React, { forwardRef } from 'react';
import { ArrowLeft, Calendar, Store } from 'lucide-react';
import type { Loja } from '../../types';

export interface BarraNavegacaoApresentacaoProps {
  loja: Loja;
  isDark: boolean;
  mostrarEquipe: boolean;
  mostrarGaleria: boolean;
  estaNaVitrine: boolean;
  onNavegarSecao: (idSecao: string) => void;
  onAbrirVitrineCompleta: () => void;
  onVoltarApresentacao: () => void;
}

export const BarraNavegacaoApresentacao = forwardRef<HTMLElement, BarraNavegacaoApresentacaoProps>(
  (
    {
      loja,
      isDark,
      mostrarEquipe,
      mostrarGaleria,
      estaNaVitrine,
      onNavegarSecao,
      onAbrirVitrineCompleta,
      onVoltarApresentacao
    },
    ref
  ) => {
    const linkClass = `transition cursor-pointer whitespace-nowrap ${
      isDark ? 'text-slate-200 hover:text-emerald-400' : 'text-slate-800 hover:text-emerald-600'
    }`;

    return (
      <nav
        ref={ref}
        className={`sticky top-0 z-50 border-b backdrop-blur-md shadow-xs px-3 sm:px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 md:py-2.5 ${
          isDark
            ? 'bg-[#0B1120]/95 border-slate-800 text-white'
            : 'bg-white/95 border-slate-200 text-slate-900'
        }`}
      >
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          {/* Logo sem recorte quadrado + Nome da Loja */}
          <button
            type="button"
            onClick={() => onNavegarSecao('lp-inicio')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
            title={`Ir para o início — ${loja.nome_fantasia}`}
          >
            {loja.url_logo ? (
              <img
                src={loja.url_logo}
                alt={loja.nome_fantasia}
                className="h-10 w-auto max-w-[180px] object-contain shrink-0"
              />
            ) : (
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center font-black text-sm text-white shrink-0 shadow-xs ${
                  isDark ? 'bg-slate-800 border border-slate-700' : 'bg-emerald-600 border border-emerald-500'
                }`}
              >
                {loja.nome_fantasia ? loja.nome_fantasia.slice(0, 2).toUpperCase() : 'HB'}
              </div>
            )}
            <span className="font-black text-sm truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition">
              {loja.nome_fantasia}
            </span>
          </button>

          {/* Links Institucionais Persistentes */}
          <div className="hidden lg:flex items-center gap-5 text-xs font-bold">
            <button type="button" onClick={() => onNavegarSecao('lp-inicio')} className={linkClass}>
              Início
            </button>
            <button type="button" onClick={() => onNavegarSecao('lp-sobre')} className={linkClass}>
              Sobre
            </button>
            <button type="button" onClick={() => onNavegarSecao('lp-especialidades')} className={linkClass}>
              Especialidades
            </button>
            {mostrarEquipe && (
              <button type="button" onClick={() => onNavegarSecao('lp-profissionais')} className={linkClass}>
                Nossos Profissionais
              </button>
            )}
            {mostrarGaleria && (
              <button type="button" onClick={() => onNavegarSecao('lp-galeria')} className={linkClass}>
                Galeria
              </button>
            )}
            <button type="button" onClick={() => onNavegarSecao('lp-contato')} className={linkClass}>
              Contato
            </button>
          </div>

          {/* Ações Principais */}
          <div className="flex items-center gap-2 shrink-0">
            {estaNaVitrine ? (
              <button
                type="button"
                onClick={onVoltarApresentacao}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Apresentação</span>
                <span className="sm:hidden">Início</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onAbrirVitrineCompleta}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-200 hover:bg-slate-300 text-black border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-white dark:border-slate-700 transition cursor-pointer inline-flex items-center gap-1.5"
              >
                <Store className="w-3.5 h-3.5 hidden sm:inline" />
                <span>Ver Vitrine</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavegarSecao('lp-especialidades')}
              className="px-3.5 py-2 rounded-xl text-xs font-black bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 transition cursor-pointer inline-flex items-center gap-1.5 shadow-sm active:scale-95"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Agendar Horário</span>
            </button>
          </div>
        </div>
      </nav>
    );
  }
);

BarraNavegacaoApresentacao.displayName = 'BarraNavegacaoApresentacao';
