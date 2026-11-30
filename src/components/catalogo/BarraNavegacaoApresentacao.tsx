import React, { forwardRef, useEffect, useState } from 'react';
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
      mostrarEquipe,
      mostrarGaleria,
      estaNaVitrine,
      onNavegarSecao,
      onAbrirVitrineCompleta,
      onVoltarApresentacao
    },
    ref
  ) => {
    const [rolou, setRolou] = useState<boolean>(() =>
      typeof window !== 'undefined' ? window.scrollY >= 80 : false
    );

    useEffect(() => {
      const atualizarScroll = () => {
        setRolou(window.scrollY >= 80);
      };
      atualizarScroll();
      window.addEventListener('scroll', atualizarScroll, { passive: true });
      return () => window.removeEventListener('scroll', atualizarScroll);
    }, []);

    const modoCompacto = estaNaVitrine || rolou;
    const linkClass =
      'text-white/95 hover:text-emerald-300 transition cursor-pointer whitespace-nowrap drop-shadow-xs';

    const renderLinks = () => (
      <>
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
      </>
    );

    const renderAcoes = () => (
      <div className="flex items-center gap-2 shrink-0">
        {estaNaVitrine ? (
          <button
            type="button"
            onClick={onVoltarApresentacao}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white border border-white/20 transition cursor-pointer inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Apresentação</span>
            <span className="sm:hidden">Início</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onAbrirVitrineCompleta}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-xs transition cursor-pointer inline-flex items-center gap-1.5"
          >
            <Store className="w-3.5 h-3.5 hidden sm:inline" />
            <span>Ver Vitrine</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavegarSecao('lp-especialidades')}
          className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-transparent border border-white/30 text-white hover:bg-emerald-300 hover:border-emerald-300 hover:text-black transition-all cursor-pointer inline-flex items-center gap-1.5 active:scale-95"
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Agendar Horário</span>
        </button>
      </div>
    );

    const tituloPrincipal = loja.lp_titulo_hero?.trim() || loja.nome_fantasia;

    return (
      <nav
        ref={ref}
        className={`fixed top-0 left-0 right-0 z-50 text-white transition-all duration-300 ${
          modoCompacto
            ? 'bg-neutral-950/95 backdrop-blur-md shadow-lg border-b border-white/10 px-3 sm:px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5 md:py-2.5'
            : 'bg-gradient-to-b from-black/80 via-black/50 to-transparent border-b border-transparent px-3 sm:px-6 pt-[max(14px,env(safe-area-inset-top))] pb-6'
        }`}
      >
        {modoCompacto ? (
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onNavegarSecao('lp-inicio')}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
              title={`Ir para o início — ${tituloPrincipal}`}
            >
              {loja.url_logo ? (
                <>
                  <img
                    src={loja.url_logo}
                    alt={loja.nome_fantasia}
                    className="h-10 w-auto max-w-[140px] object-contain shrink-0 bg-transparent border-0 p-0 drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)] transition-all duration-300"
                  />
                  <span className="hidden sm:inline text-[11px] font-medium tracking-[0.18em] uppercase text-white/85 truncate max-w-[180px] group-hover:text-emerald-300 transition">
                    {tituloPrincipal}
                  </span>
                </>
              ) : (
                <span className="font-black text-sm truncate text-white group-hover:text-emerald-300 transition">
                  {tituloPrincipal}
                </span>
              )}
            </button>

            <div className="hidden lg:flex items-center gap-5 text-xs font-semibold">
              {renderLinks()}
            </div>

            {renderAcoes()}
          </div>
        ) : (
          <div className="max-w-6xl mx-auto flex flex-col items-center gap-3.5">
            <button
              type="button"
              onClick={() => onNavegarSecao('lp-inicio')}
              className="flex flex-col items-center justify-center cursor-pointer group"
              title={`Ir para o início — ${tituloPrincipal}`}
            >
              {loja.url_logo ? (
                <>
                  <img
                    src={loja.url_logo}
                    alt={loja.nome_fantasia}
                    className="h-16 sm:h-20 w-auto max-w-[280px] object-contain bg-transparent border-0 p-0 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] transition-all duration-300"
                  />
                  <span className="text-[11px] sm:text-xs font-medium tracking-[0.22em] uppercase text-white/90 drop-shadow mt-1.5 text-center">
                    {tituloPrincipal}
                  </span>
                </>
              ) : (
                <span className="font-black text-xl sm:text-2xl tracking-tight text-white drop-shadow-md">
                  {tituloPrincipal}
                </span>
              )}
            </button>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 text-xs font-semibold">
              <div className="hidden md:flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                {renderLinks()}
              </div>
              {renderAcoes()}
            </div>
          </div>
        )}
      </nav>
    );
  }
);

BarraNavegacaoApresentacao.displayName = 'BarraNavegacaoApresentacao';
