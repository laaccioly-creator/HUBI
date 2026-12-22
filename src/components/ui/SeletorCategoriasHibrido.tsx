import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Layers, ChevronDown, ChevronRight, X, Check } from 'lucide-react';
import { Categoria, Produto } from '../../types';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import {
  obterArvoreCategorias,
  obterCategoriaPaiId,
  produtoPertenceAoFiltroCategoria,
  CategoriaComFilhas
} from '../../utils/categoriasHierarquia';

export interface OpcaoExtraCategoria {
  id: string;
  rotulo: string;
}

interface SeletorCategoriasHibridoProps {
  categorias: Categoria[];
  produtos?: Produto[];
  valorSelecionado: string;
  aoSelecionar: (idCategoriaOuSub: string) => void;
  valorTodas?: string;
  rotuloTodas?: string;
  opcoesExtrasTopo?: OpcaoExtraCategoria[];
  lojaId?: string | null;
  isDark?: boolean;
  exibirContagem?: boolean;
  apenasGavetaMobile?: boolean;
  classNameBotao?: string;
  idOverlay?: string;
}

export const SeletorCategoriasHibrido: React.FC<SeletorCategoriasHibridoProps> = ({
  categorias,
  produtos = [],
  valorSelecionado,
  aoSelecionar,
  valorTodas = 'todas',
  rotuloTodas = 'Todas as Categorias',
  opcoesExtrasTopo = [],
  lojaId,
  isDark = true,
  exibirContagem = false,
  apenasGavetaMobile = false,
  classNameBotao,
  idOverlay = 'seletor-categorias-hibrido'
}) => {
  const [aberto, setAberto] = useState(false);
  const [categoriaHoverId, setCategoriaHoverId] = useState<string | null>(null);
  const [subcategoriaHoverId, setSubcategoriaHoverId] = useState<string | null>(null);
  const [acordeaoExpandidoIds, setAcordeaoExpandidoIds] = useState<Record<string, boolean>>({});
  const [coordsPortal, setCoordsPortal] = useState<{ top: number; left: number; dropdownWidth: number }>({
    top: 0,
    left: 0,
    dropdownWidth: 256
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const openedAtRef = useRef<number>(0);

  useRegisterOverlay(aberto, () => setAberto(false), idOverlay, 'drawer');

  const atualizarCoordenadasPortal = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const dropdownWidth = 256; // w-64
    setCoordsPortal({
      top: rect.bottom + 6,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - dropdownWidth - 16)),
      dropdownWidth
    });
  }, []);

  useEffect(() => {
    if (!aberto || apenasGavetaMobile) return;
    atualizarCoordenadasPortal();
    window.addEventListener('resize', atualizarCoordenadasPortal);
    window.addEventListener('scroll', atualizarCoordenadasPortal, true);
    return () => {
      window.removeEventListener('resize', atualizarCoordenadasPortal);
      window.removeEventListener('scroll', atualizarCoordenadasPortal, true);
    };
  }, [aberto, apenasGavetaMobile, atualizarCoordenadasPortal]);

  const arvoreCategorias = useMemo(
    () => obterArvoreCategorias(categorias, lojaId),
    [categorias, lojaId]
  );

  // Fecha menu desktop ao clicar fora (considerando containerRef e portalRef)
  useEffect(() => {
    if (!aberto) return;
    const handleClickFora = (e: MouseEvent) => {
      const targetNode = e.target as Node;
      const targetEl = e.target as HTMLElement;
      const clicouNoTrigger = containerRef.current?.contains(targetNode) ?? false;
      const clicouNoPortal = portalRef.current?.contains(targetNode) ?? false;
      if (clicouNoTrigger || clicouNoPortal) return;
      if (
        targetEl.closest('[data-gaveta-categorias-mobile="true"]') ||
        targetEl.closest('[data-portal-seletor-categorias="true"]')
      ) {
        return;
      }
      setAberto(false);
    };
    document.addEventListener('mousedown', handleClickFora);
    return () => {
      document.removeEventListener('mousedown', handleClickFora);
    };
  }, [aberto]);

  useEffect(() => {
    if (!aberto || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    const ehViewportMobile = apenasGavetaMobile || window.innerWidth < 768;
    if (!ehViewportMobile) {
      return;
    }
    const overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflowAnterior;
    };
  }, [aberto, apenasGavetaMobile]);

  // Sempre zera o flyout ao abrir/fechar; na gaveta mobile, expande o acordeão dos ancestrais da categoria selecionada (até 3 níveis)
  useEffect(() => {
    setCategoriaHoverId(null);
    setSubcategoriaHoverId(null);
    if (!aberto) {
      return;
    }
    if (openedAtRef.current === 0) {
      openedAtRef.current = Date.now();
    }
    const catAtual = categorias.find((c) => c.id === valorSelecionado);
    if (catAtual) {
      const paiId = obterCategoriaPaiId(catAtual, lojaId);
      const paiObj = paiId ? categorias.find((c) => c.id === paiId) : null;
      const avoId = paiObj ? obterCategoriaPaiId(paiObj, lojaId) : null;

      if (avoId && paiId) {
        setAcordeaoExpandidoIds((prev) => ({ ...prev, [avoId]: true, [paiId]: true }));
        setCategoriaHoverId(avoId);
        setSubcategoriaHoverId(paiId);
      } else if (paiId) {
        setAcordeaoExpandidoIds((prev) => ({ ...prev, [paiId]: true }));
        setCategoriaHoverId(paiId);
        setSubcategoriaHoverId(catAtual.id);
      } else {
        setCategoriaHoverId(catAtual.id);
      }
    }
  }, [aberto, valorSelecionado, categorias, lojaId]);

  const contarProdutosPorNo = useCallback(
    (noId: string): number => {
      if (!produtos || produtos.length === 0) return 0;
      return produtos.filter((p) => produtoPertenceAoFiltroCategoria(p, noId, categorias, lojaId)).length;
    },
    [produtos, categorias, lojaId]
  );

  const contarProdutosDaCategoria = (cat: CategoriaComFilhas): number => contarProdutosPorNo(cat.id);

  const contarProdutosDaSubcategoria = (subId: string): number => contarProdutosPorNo(subId);

  const rotuloAtivo = useMemo(() => {
    if (valorSelecionado === valorTodas) {
      return exibirContagem && produtos.length > 0
        ? `${rotuloTodas} (${produtos.length})`
        : rotuloTodas;
    }
    const extra = opcoesExtrasTopo.find((op) => op.id === valorSelecionado);
    if (extra) return extra.rotulo;

    const catEncontrada = categorias.find((c) => c.id === valorSelecionado);
    if (!catEncontrada) return rotuloTodas;

    const partes: string[] = [catEncontrada.nome];
    let atual: Categoria | undefined = catEncontrada;
    const visitados = new Set<string>([catEncontrada.id]);
    let saltos = 0;

    while (atual && saltos < 2) {
      const paiId = obterCategoriaPaiId(atual, lojaId);
      if (!paiId || visitados.has(paiId)) break;
      const pai = categorias.find((c) => c.id === paiId);
      if (!pai) break;
      visitados.add(pai.id);
      partes.unshift(pai.nome);
      atual = pai;
      saltos += 1;
    }

    return partes.join(' › ');
  }, [valorSelecionado, valorTodas, rotuloTodas, opcoesExtrasTopo, categorias, lojaId, exibirContagem, produtos.length]);

  const handleSelecionar = (id: string) => {
    aoSelecionar(id);
    setAberto(false);
  };

  const toggleAcordeaoMobile = (catId: string) => {
    setAcordeaoExpandidoIds((prev) => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  const categoriaHoverObj = useMemo(
    () => arvoreCategorias.find((c) => c.id === categoriaHoverId) || null,
    [arvoreCategorias, categoriaHoverId]
  );

  const subcategoriaHoverObj = useMemo(
    () => categoriaHoverObj?.subcategorias.find((s) => s.id === subcategoriaHoverId) || null,
    [categoriaHoverObj, subcategoriaHoverId]
  );

  return (
    <div ref={containerRef} className={`relative w-full ${aberto ? 'z-[999] isolate' : ''}`}>
      {/* Botão Disparador */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setAberto((prev) => {
            const proximo = !prev;
            if (proximo) {
              openedAtRef.current = Date.now();
            }
            setCategoriaHoverId(null);
            return proximo;
          });
        }}
        className={
          classNameBotao ||
          `w-full flex items-center justify-between gap-2 ${
            isDark
              ? 'bg-[#000000] border border-slate-700 text-slate-100 hover:border-slate-600'
              : 'bg-white border-2 border-slate-300 text-slate-900 hover:border-slate-400'
          } focus:border-emerald-500 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold focus:outline-none transition cursor-pointer relative text-left`
        }
        title="Filtrar produtos por categoria ou subcategoria"
      >
        <Layers className="w-4 h-4 text-emerald-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
        <span className="truncate block flex-1">{rotuloAtivo}</span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            aberto ? 'rotate-180 text-emerald-400' : ''
          }`}
        />
      </button>

      {/* =====================================================================
          1. DESKTOP: MENU DROPDOWN + FLYOUT LATERAL VIA PORTAL NO document.body
      ===================================================================== */}
      {aberto && !apenasGavetaMobile && typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={portalRef}
            data-portal-seletor-categorias="true"
            className="hidden md:block"
            style={{
              position: 'fixed',
              top: coordsPortal.top,
              left: coordsPortal.left,
              zIndex: 99999
            }}
          >
            {/* Coluna Principal de Categorias */}
            <div
              style={{
                backgroundColor: isDark ? '#0f172a' : '#ffffff',
                zIndex: 99999
              }}
              className={`w-64 max-h-[380px] overflow-y-auto p-1.5 space-y-0.5 rounded-xl border shadow-2xl opacity-100 ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              {/* Opção Fixa: Todas as Categorias */}
              <button
                type="button"
                onMouseEnter={() => setCategoriaHoverId(null)}
                onClick={() => handleSelecionar(valorTodas)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium opacity-100 transition cursor-pointer ${
                  valorSelecionado === valorTodas
                    ? 'bg-emerald-600 text-white font-bold shadow-xs'
                    : isDark
                    ? 'text-slate-100 hover:bg-slate-800 hover:text-emerald-400'
                    : 'text-slate-900 hover:bg-emerald-50 hover:text-emerald-700'
                }`}
              >
                <span className="truncate">{rotuloTodas}</span>
                {exibirContagem && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      valorSelecionado === valorTodas
                        ? 'bg-white/20 text-white'
                        : isDark
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {produtos.length}
                  </span>
                )}
              </button>

              {/* Opções Extras no Topo (ex: Destaques) */}
              {opcoesExtrasTopo.map((extra) => (
                <button
                  key={extra.id}
                  type="button"
                  onMouseEnter={() => setCategoriaHoverId(null)}
                  onClick={() => handleSelecionar(extra.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium opacity-100 transition cursor-pointer ${
                    valorSelecionado === extra.id
                      ? 'bg-emerald-600 text-white font-bold shadow-xs'
                      : isDark
                      ? 'text-slate-100 hover:bg-slate-800 hover:text-emerald-400'
                      : 'text-slate-900 hover:bg-emerald-50 hover:text-emerald-700'
                  }`}
                >
                  <span className="truncate">{extra.rotulo}</span>
                </button>
              ))}

              <div className={`my-1 border-t ${isDark ? 'border-slate-700' : 'border-slate-200'}`} />

              {/* Lista de Categorias Principais */}
              {arvoreCategorias.map((cat) => {
                const temSub = cat.subcategorias.length > 0;
                const isSelecionada =
                  valorSelecionado === cat.id ||
                  cat.subcategorias.some(
                    (s) => s.id === valorSelecionado || s.subcategorias.some((g) => g.id === valorSelecionado)
                  );
                const isHovered = categoriaHoverId === cat.id;
                const qtd = contarProdutosDaCategoria(cat);

                return (
                  <button
                    key={cat.id}
                    type="button"
                    onMouseEnter={() => {
                      if (Date.now() - openedAtRef.current < 150) return;
                      setCategoriaHoverId(temSub ? cat.id : null);
                      setSubcategoriaHoverId(null);
                    }}
                    onClick={() => handleSelecionar(cat.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium opacity-100 transition cursor-pointer ${
                      isSelecionada
                        ? 'bg-emerald-600 text-white font-bold shadow-xs'
                        : isHovered
                        ? isDark
                          ? 'bg-slate-800 text-emerald-400'
                          : 'bg-emerald-50 text-emerald-700'
                        : isDark
                        ? 'text-slate-100 hover:bg-slate-800 hover:text-emerald-400'
                        : 'text-slate-900 hover:bg-emerald-50 hover:text-emerald-700'
                    }`}
                  >
                    <span className="truncate text-left flex-1">{cat.nome}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {exibirContagem && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                            isSelecionada
                              ? 'bg-white/20 text-white'
                              : isDark
                              ? 'bg-slate-800 text-slate-300'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {qtd}
                        </span>
                      )}
                      {temSub && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Flyout Flutuante Lateral Direito (Nível 2 e Nível 3) */}
            {categoriaHoverObj && categoriaHoverObj.subcategorias.length > 0 && (() => {
              const flyoutWidth = 240; // w-60
              const posDireita = coordsPortal.left + coordsPortal.dropdownWidth + 4;
              const abriuNaEsquerda = posDireita + flyoutWidth > window.innerWidth - 8;
              const flyoutLeft = !abriuNaEsquerda
                ? posDireita
                : Math.max(8, coordsPortal.left - flyoutWidth - 4);

              const flyout3Width = 240;
              const pos3Direita = flyoutLeft + flyoutWidth + 4;
              const flyout3Left =
                !abriuNaEsquerda && pos3Direita + flyout3Width <= window.innerWidth - 8
                  ? pos3Direita
                  : Math.max(8, flyoutLeft - flyout3Width - 4);

              return (
                <>
                  <div
                    style={{
                      position: 'fixed',
                      top: coordsPortal.top,
                      left: flyoutLeft,
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      zIndex: 99999
                    }}
                    className={`w-60 max-h-[380px] overflow-y-auto p-1.5 border space-y-0.5 rounded-xl shadow-2xl opacity-100 animate-in fade-in duration-150 ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-100'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    <button
                      type="button"
                      onMouseEnter={() => setSubcategoriaHoverId(null)}
                      onClick={() => handleSelecionar(categoriaHoverObj.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold opacity-100 transition cursor-pointer ${
                        valorSelecionado === categoriaHoverObj.id
                          ? 'bg-emerald-600 text-white'
                          : isDark
                          ? 'text-emerald-400 hover:bg-slate-800'
                          : 'text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      <span className="truncate">Todas de {categoriaHoverObj.nome}</span>
                      {valorSelecionado === categoriaHoverObj.id && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>

                    <div className={`my-1 border-t ${isDark ? 'border-slate-700' : 'border-slate-200'}`} />

                    {categoriaHoverObj.subcategorias.map((sub) => {
                      const temGrupos = sub.subcategorias.length > 0;
                      const subAtiva =
                        valorSelecionado === sub.id ||
                        sub.subcategorias.some((g) => g.id === valorSelecionado);
                      const subHovered = subcategoriaHoverId === sub.id;
                      const qtdSub = contarProdutosDaSubcategoria(sub.id);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onMouseEnter={() => setSubcategoriaHoverId(temGrupos ? sub.id : null)}
                          onClick={() => handleSelecionar(sub.id)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium opacity-100 transition cursor-pointer ${
                            subAtiva
                              ? 'bg-emerald-600 text-white font-bold'
                              : subHovered
                              ? isDark
                                ? 'bg-slate-800 text-emerald-400'
                                : 'bg-emerald-50 text-emerald-700'
                              : isDark
                              ? 'text-slate-100 hover:bg-slate-800 hover:text-emerald-400'
                              : 'text-slate-900 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                        >
                          <span className="truncate text-left flex-1">{sub.nome}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {exibirContagem && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                  subAtiva
                                    ? 'bg-white/20 text-white'
                                    : isDark
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {qtdSub}
                              </span>
                            )}
                            {temGrupos && <ChevronRight className="w-3.5 h-3.5 opacity-80" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Coluna 3: Grupos / Sub-subcategorias (Nível 3) */}
                  {subcategoriaHoverObj && subcategoriaHoverObj.subcategorias.length > 0 && (
                    <div
                      style={{
                        position: 'fixed',
                        top: coordsPortal.top,
                        left: flyout3Left,
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        zIndex: 99999
                      }}
                      className={`w-60 max-h-[380px] overflow-y-auto p-1.5 border space-y-0.5 rounded-xl shadow-2xl opacity-100 animate-in fade-in duration-150 ${
                        isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-100'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelecionar(subcategoriaHoverObj.id)}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold opacity-100 transition cursor-pointer ${
                          valorSelecionado === subcategoriaHoverObj.id
                            ? 'bg-emerald-600 text-white'
                            : isDark
                            ? 'text-emerald-400 hover:bg-slate-800'
                            : 'text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        <span className="truncate">Todas de {subcategoriaHoverObj.nome}</span>
                        {valorSelecionado === subcategoriaHoverObj.id && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>

                      <div className={`my-1 border-t ${isDark ? 'border-slate-700' : 'border-slate-200'}`} />

                      {subcategoriaHoverObj.subcategorias.map((grupo) => {
                        const grupoAtivo = valorSelecionado === grupo.id;
                        const qtdGrupo = contarProdutosPorNo(grupo.id);
                        return (
                          <button
                            key={grupo.id}
                            type="button"
                            onClick={() => handleSelecionar(grupo.id)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium opacity-100 transition cursor-pointer ${
                              grupoAtivo
                                ? 'bg-emerald-600 text-white font-bold'
                                : isDark
                                ? 'text-slate-100 hover:bg-slate-800 hover:text-emerald-400'
                                : 'text-slate-900 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                          >
                            <span className="truncate text-left flex-1">{grupo.nome}</span>
                            {exibirContagem && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                                  grupoAtivo
                                    ? 'bg-white/20 text-white'
                                    : isDark
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {qtdGrupo}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>,
          document.body
        )}

      {/* =====================================================================
          2. MOBILE: GAVETA LATERAL DESLIZANTE ESQUERDA COM ACORDEÃO VERTICAL
      ===================================================================== */}
      {aberto &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-gaveta-categorias-mobile="true"
            className={`${apenasGavetaMobile ? 'block' : 'block md:hidden'} fixed inset-0 h-[100dvh] z-[999] isolate`}
          >
            {/* Backdrop escuro */}
            <div
              onClick={() => setAberto(false)}
              className="fixed inset-0 h-[100dvh] bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            />

            {/* Gaveta Lateral Esquerda */}
            <div className="fixed inset-y-0 left-0 h-[100dvh] max-h-[100dvh] w-[80%] max-w-xs bg-white dark:bg-slate-900 shadow-2xl z-[1000] flex flex-col overflow-hidden animate-in slide-in-from-left duration-200 border-r border-slate-200 dark:border-slate-700">
              {/* Cabeçalho */}
              <div className="shrink-0 flex items-center justify-between px-4 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-500" />
                  <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
                    Categorias
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAberto(false)}
                  className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                  aria-label="Fechar gaveta de categorias"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Lista Vertical com Acordeão */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 pb-8 space-y-1">
              {/* Opção Fixa no Topo: Todas as Categorias */}
              <button
                type="button"
                onClick={() => handleSelecionar(valorTodas)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  valorSelecionado === valorTodas
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span>{rotuloTodas}</span>
                {valorSelecionado === valorTodas && <Check className="w-4 h-4 shrink-0" />}
              </button>

              {/* Opções Extras (ex: Destaques no PDV Mobile) */}
              {opcoesExtrasTopo.map((extra) => (
                <button
                  key={extra.id}
                  type="button"
                  onClick={() => handleSelecionar(extra.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    valorSelecionado === extra.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span>{extra.rotulo}</span>
                  {valorSelecionado === extra.id && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}

              <div className="my-2 border-t border-slate-200 dark:border-slate-800" />

              {arvoreCategorias.map((cat) => {
                const temSub = cat.subcategorias.length > 0;
                const expandido = Boolean(acordeaoExpandidoIds[cat.id]);
                const isCatAtiva = valorSelecionado === cat.id;
                const temSubAtiva = cat.subcategorias.some(
                  (s) => s.id === valorSelecionado || s.subcategorias.some((g) => g.id === valorSelecionado)
                );

                return (
                  <div key={cat.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (temSub) {
                          toggleAcordeaoMobile(cat.id);
                        } else {
                          handleSelecionar(cat.id);
                        }
                      }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                        isCatAtiva || temSubAtiva
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="truncate text-left flex-1">{cat.nome}</span>
                      {temSub ? (
                        expandido ? (
                          <ChevronDown className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )
                      ) : isCatAtiva ? (
                        <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : null}
                    </button>

                    {/* Subcategorias Recuadas (Acordeão Nível 2 + Nível 3) */}
                    {temSub && expandido && (
                      <div className="ml-3.5 pl-3 border-l-2 border-emerald-500/30 space-y-1 py-0.5 animate-in fade-in duration-150">
                        <button
                          type="button"
                          onClick={() => handleSelecionar(cat.id)}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                            isCatAtiva
                              ? 'bg-emerald-600 text-white'
                              : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                          }`}
                        >
                          <span className="truncate">Todas de {cat.nome}</span>
                          {isCatAtiva && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>

                        {cat.subcategorias.map((sub) => {
                          const temGrupos = sub.subcategorias.length > 0;
                          const subExpandido = Boolean(acordeaoExpandidoIds[sub.id]);
                          const subAtiva = valorSelecionado === sub.id;
                          const temGrupoAtivo = sub.subcategorias.some((g) => g.id === valorSelecionado);

                          return (
                            <div key={sub.id} className="space-y-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (temGrupos) {
                                    toggleAcordeaoMobile(sub.id);
                                  } else {
                                    handleSelecionar(sub.id);
                                  }
                                }}
                                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition cursor-pointer ${
                                  subAtiva
                                    ? 'bg-emerald-600 text-white font-bold'
                                    : temGrupoAtivo
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 font-medium'
                                }`}
                              >
                                <span className="truncate text-left flex-1">{sub.nome}</span>
                                {temGrupos ? (
                                  subExpandido ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )
                                ) : subAtiva ? (
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                ) : null}
                              </button>

                              {/* Nível 3: Grupos / Sub-subcategorias */}
                              {temGrupos && subExpandido && (
                                <div className="ml-3 pl-2.5 border-l-2 border-slate-300 dark:border-slate-700 space-y-1 py-0.5 animate-in fade-in duration-150">
                                  <button
                                    type="button"
                                    onClick={() => handleSelecionar(sub.id)}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                      subAtiva
                                        ? 'bg-emerald-600 text-white'
                                        : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                                    }`}
                                  >
                                    <span className="truncate">Todas de {sub.nome}</span>
                                    {subAtiva && <Check className="w-3.5 h-3.5 shrink-0" />}
                                  </button>

                                  {sub.subcategorias.map((grupo) => {
                                    const grupoAtivo = valorSelecionado === grupo.id;
                                    return (
                                      <button
                                        key={grupo.id}
                                        type="button"
                                        onClick={() => handleSelecionar(grupo.id)}
                                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer ${
                                          grupoAtivo
                                            ? 'bg-emerald-600 text-white font-bold'
                                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 font-medium'
                                        }`}
                                      >
                                        <span className="truncate text-left flex-1">{grupo.nome}</span>
                                        {grupoAtivo && <Check className="w-3.5 h-3.5 shrink-0" />}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
        )}
    </div>
  );
};
