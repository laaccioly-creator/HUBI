import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  X
} from 'lucide-react';
import { DescricaoFormatadaProduto } from './DescricaoFormatadaProduto';
import { ItemCombo, Produto, VariacaoProduto } from '../types';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { extrairChipsNivel, normalizarChaveVariacao } from '../utils/variacoesMatriz';
import { sortSizes, sortVariacoesPorTamanho } from '../utils/sortSizes';
import { CorInicialSelecao, detectarEixoCor } from '../utils/catalogoExpandirCores';

interface ModalDetalhesProdutoCatalogoProps {
  isOpen: boolean;
  onClose: () => void;
  produto: Produto | null;
  corInicial?: CorInicialSelecao | null;
  itensCombo?: ItemCombo[];
  categoriaNome?: string;
  breadcrumbCaminho?: string;
  corTema?: string;
  modoPaginaCompleta?: boolean;
  onAdicionarAoCarrinho: (produto: Produto, variacao?: VariacaoProduto | null, quantidade?: number) => void;
  onAgendarServico?: (produto: Produto) => void;
  onAbrirModalVariacao?: (produto: Produto) => void;
  onPerguntarRubi: (produto: Produto) => void;
  onVerCarrinho: () => void;
  totalItensCarrinho: number;
  valorTotalCarrinho: number;
  isEsgotado: boolean;
  isFavorito?: boolean;
  onToggleFavorito?: (produtoId: string) => void;
}

export const ModalDetalhesProdutoCatalogo: React.FC<ModalDetalhesProdutoCatalogoProps> = ({
  isOpen,
  onClose,
  produto,
  corInicial = null,
  itensCombo = [],
  categoriaNome,
  breadcrumbCaminho,
  modoPaginaCompleta = true,
  onAdicionarAoCarrinho,
  onAgendarServico,
  onAbrirModalVariacao,
  onPerguntarRubi,
  onVerCarrinho,
  totalItensCarrinho,
  valorTotalCarrinho,
  isEsgotado,
  isFavorito = false,
  onToggleFavorito
}) => {
  const [fotoIdx, setFotoIdx] = useState<number>(0);
  const [quantidade, setQuantidade] = useState<number>(1);
  const [adicionadoSucesso, setAdicionadoSucesso] = useState<boolean>(false);
  const [eixo1Selecionado, setEixo1Selecionado] = useState<string>('');
  const [eixo2Selecionado, setEixo2Selecionado] = useState<string>('');
  const [variacaoSelecionada, setVariacaoSelecionada] = useState<VariacaoProduto | null>(null);
  const [modalDescricaoAberto, setModalDescricaoAberto] = useState<boolean>(false);
  const [descricaoExcedeLimite, setDescricaoExcedeLimite] = useState<boolean>(false);
  const descricaoContainerRef = useRef<HTMLDivElement | null>(null);

  useRegisterOverlay(Boolean(isOpen && produto), onClose, 'catalogo-detalhes-produto', 'modal');
  useRegisterOverlay(
    Boolean(isOpen && produto && modalDescricaoAberto),
    () => setModalDescricaoAberto(false),
    'catalogo-detalhes-descricao-modal',
    'modal'
  );

  const variacoesAtivas = useMemo(() => {
    if (!produto?.tem_variacoes || !Array.isArray(produto.variacoes)) return [];
    return sortVariacoesPorTamanho(produto.variacoes.filter((v) => v.ativo !== false));
  }, [produto]);

  const temDoisNiveis = useMemo(() => {
    if (!produto || variacoesAtivas.length === 0) return false;
    return Boolean(
      (produto.rotulo_variacao_2 && produto.rotulo_variacao_2.trim()) ||
      variacoesAtivas.some((v) => (v.valor_variacao_2 || '').trim().length > 0)
    );
  }, [produto, variacoesAtivas]);

  const opcoesEixo1 = useMemo(
    () => sortSizes(extrairChipsNivel(variacoesAtivas.map((v) => v.valor_variacao_1))),
    [variacoesAtivas]
  );

  const opcoesEixo2 = useMemo(
    () => sortSizes(extrairChipsNivel(variacoesAtivas.map((v) => v.valor_variacao_2))),
    [variacoesAtivas]
  );

  const obterFotosDaVariacao = (v?: VariacaoProduto | null): string[] => {
    if (!v) return [];
    const brutas = Array.isArray(v.imagens_urls) && v.imagens_urls.length > 0
      ? v.imagens_urls
      : v.imagem_url
      ? [v.imagem_url]
      : [];
    return Array.from(new Set(brutas.map((u) => String(u || '').trim()).filter(Boolean))).slice(0, 5);
  };

  const obterFotosPorValorEixo = (valor: string, eixo: 1 | 2): string[] => {
    const chave = normalizarChaveVariacao(valor);
    if (!chave) return [];
    for (const v of variacoesAtivas) {
      const valVar = eixo === 2 ? v.valor_variacao_2 : v.valor_variacao_1;
      if (normalizarChaveVariacao(valVar || '') === chave) {
        const imgs = obterFotosDaVariacao(v);
        if (imgs.length > 0) return imgs;
      }
    }
    return [];
  };

  const obterFotosPorCor = (cor: string): string[] => obterFotosPorValorEixo(cor, 2);

  const eixoCorDetectado = useMemo(
    () => (produto ? detectarEixoCor(produto, variacoesAtivas) : null),
    [produto, variacoesAtivas]
  );

  const fotosProdutoGeral = useMemo(
    () => Array.from(new Set((produto?.fotos_urls || []).map((u) => String(u || '').trim()).filter(Boolean))),
    [produto]
  );

  // Galeria isolada por cor/variação selecionada (nunca mistura fotos de cores diferentes)
  const fotos = useMemo(() => {
    if (temDoisNiveis) {
      if (eixoCorDetectado?.eixo === 1 && eixo1Selecionado) {
        const fotosDaCorEixo1 = obterFotosPorValorEixo(eixo1Selecionado, 1);
        return fotosDaCorEixo1.length > 0 ? fotosDaCorEixo1 : fotosProdutoGeral;
      }
      if (eixo2Selecionado) {
        const fotosDaCorAtiva = obterFotosPorCor(eixo2Selecionado);
        return fotosDaCorAtiva.length > 0 ? fotosDaCorAtiva : fotosProdutoGeral;
      }
    }
    if (!temDoisNiveis && variacaoSelecionada) {
      const fotosDaVarAtiva = obterFotosDaVariacao(variacaoSelecionada);
      return fotosDaVarAtiva.length > 0 ? fotosDaVarAtiva : fotosProdutoGeral;
    }
    return fotosProdutoGeral;
  }, [temDoisNiveis, eixoCorDetectado?.eixo, eixo1Selecionado, eixo2Selecionado, variacaoSelecionada, variacoesAtivas, fotosProdutoGeral]);

  useEffect(() => {
    if (!isOpen || !produto) return;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setQuantidade(1);
    setAdicionadoSucesso(false);
    setModalDescricaoAberto(false);
    setFotoIdx(0);
    if (modoPaginaCompleta && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollLeft = 0;
      document.body.scrollLeft = 0;
    }

    if (variacoesAtivas.length > 0) {
      let candidatos = variacoesAtivas;
      if (corInicial?.valor) {
        const chaveCor = normalizarChaveVariacao(corInicial.valor);
        const daCor = variacoesAtivas.filter((v) => {
          const val = corInicial.eixo === 2 ? v.valor_variacao_2 : v.valor_variacao_1;
          return normalizarChaveVariacao(val || '') === chaveCor;
        });
        if (daCor.length > 0) {
          candidatos = daCor;
        }
      }
      const primeiraDisponivel =
        candidatos.find((v) => Number(v.quantidade_estoque || 0) > 0) ||
        candidatos[0] ||
        variacoesAtivas.find((v) => Number(v.quantidade_estoque || 0) > 0) ||
        variacoesAtivas[0];
      setVariacaoSelecionada(primeiraDisponivel);
      setEixo1Selecionado((primeiraDisponivel.valor_variacao_1 || '').trim());
      setEixo2Selecionado((primeiraDisponivel.valor_variacao_2 || '').trim());
    } else {
      setVariacaoSelecionada(null);
      setEixo1Selecionado('');
      setEixo2Selecionado('');
    }
  }, [isOpen, produto?.id, corInicial?.valor, corInicial?.eixo]);

  useEffect(() => {
    if (!isOpen || !produto) {
      setDescricaoExcedeLimite(false);
      return;
    }

    const verificarAlturaDescricao = () => {
      const el = descricaoContainerRef.current;
      if (!el) {
        setDescricaoExcedeLimite(false);
        return;
      }
      setDescricaoExcedeLimite(el.scrollHeight > el.clientHeight + 4);
    };

    const rafId = window.requestAnimationFrame(verificarAlturaDescricao);
    window.addEventListener('resize', verificarAlturaDescricao);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', verificarAlturaDescricao);
    };
  }, [isOpen, produto?.id, produto?.descricao]);

  if (!isOpen || !produto) return null;

  const fotoIdxSeguro = fotoIdx < fotos.length ? fotoIdx : 0;
  const fotoAtiva = fotos[fotoIdxSeguro] || fotos[0] || '';
  const temMaisDeUmaFoto = fotos.length > 1;

  const buscarVariacaoPorEixos = (v1: string, v2: string): VariacaoProduto | null => {
    const c1 = normalizarChaveVariacao(v1);
    const c2 = normalizarChaveVariacao(v2);
    return (
      variacoesAtivas.find(
        (v) =>
          normalizarChaveVariacao(v.valor_variacao_1 || '') === c1 &&
          normalizarChaveVariacao(v.valor_variacao_2 || '') === c2
      ) || null
    );
  };

  const obterFotoCapaPorCor = (cor: string): string => {
    const fotosCor = obterFotosPorCor(cor);
    return fotosCor[0] || fotosProdutoGeral[0] || '';
  };

  const handleSelecionarEixo1 = (novoTam: string) => {
    setEixo1Selecionado(novoTam);
    if (temDoisNiveis) {
      const exata = buscarVariacaoPorEixos(novoTam, eixo2Selecionado);
      if (exata) {
        setVariacaoSelecionada(exata);
      } else {
        const alternativa =
          variacoesAtivas.find(
            (v) => normalizarChaveVariacao(v.valor_variacao_1 || '') === normalizarChaveVariacao(novoTam)
          ) || null;
        setVariacaoSelecionada(alternativa);
        if (alternativa?.valor_variacao_2) {
          setEixo2Selecionado(alternativa.valor_variacao_2);
          setFotoIdx(0);
        }
      }
    } else {
      const encontrada =
        variacoesAtivas.find(
          (v) => normalizarChaveVariacao(v.valor_variacao_1 || '') === normalizarChaveVariacao(novoTam)
        ) || null;
      setVariacaoSelecionada(encontrada);
      setFotoIdx(0);
    }
  };

  const handleSelecionarEixo2 = (novaCor: string) => {
    setEixo2Selecionado(novaCor);
    setFotoIdx(0);
    const c2 = normalizarChaveVariacao(novaCor);

    const exata = buscarVariacaoPorEixos(eixo1Selecionado, novaCor);
    if (exata && Number(exata.quantidade_estoque || 0) > 0) {
      setVariacaoSelecionada(exata);
      return;
    }

    const disponivelNaCor = variacoesAtivas.find(
      (v) => normalizarChaveVariacao(v.valor_variacao_2 || '') === c2 && Number(v.quantidade_estoque || 0) > 0
    );
    const primeiraNaCor =
      disponivelNaCor ||
      exata ||
      variacoesAtivas.find((v) => normalizarChaveVariacao(v.valor_variacao_2 || '') === c2) ||
      null;

    setVariacaoSelecionada(primeiraNaCor);
    if (primeiraNaCor?.valor_variacao_1) {
      setEixo1Selecionado(primeiraNaCor.valor_variacao_1);
    }
  };

  const handleFotoAnterior = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFotoIdx((prev) => (prev === 0 ? fotos.length - 1 : prev - 1));
  };

  const handleProximaFoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFotoIdx((prev) => (prev >= fotos.length - 1 ? 0 : prev + 1));
  };

  const precoNormal = Number(variacaoSelecionada?.preco_venda_varejo || produto.preco_venda_varejo || 0);
  const precoPromoCandidato = Number(
    variacaoSelecionada?.preco_promocional && Number(variacaoSelecionada.preco_promocional) > 0
      ? variacaoSelecionada.preco_promocional
      : produto.promocao_ativa && produto.preco_promocional
      ? produto.preco_promocional
      : 0
  );
  const temPromocao =
    Boolean(
      (variacaoSelecionada?.preco_promocional && Number(variacaoSelecionada.preco_promocional) > 0) ||
        (produto.promocao_ativa && produto.preco_promocional && Number(produto.preco_promocional) > 0)
    ) &&
    precoPromoCandidato > 0 &&
    precoPromoCandidato < precoNormal;
  const precoFinal = temPromocao ? precoPromoCandidato : precoNormal;

  const variacaoAtualEsgotada =
    variacoesAtivas.length > 0 && variacaoSelecionada
      ? Number(variacaoSelecionada.quantidade_estoque || 0) <= 0
      : false;
  const bloqueadoCompra = isEsgotado || variacaoAtualEsgotada;

  const codigoExibicao = (variacaoSelecionada?.sku || produto.codigo_interno || '').trim();
  const breadcrumbTexto = (breadcrumbCaminho || categoriaNome || 'Catálogo').trim();

  const handleAdicionar = () => {
    if (bloqueadoCompra) return;

    if (produto.tipo_item === 'servico' && produto.requer_agendamento && onAgendarServico) {
      onClose();
      onAgendarServico(produto);
      return;
    }

    if (produto.tem_variacoes && (!variacaoSelecionada || variacoesAtivas.length === 0)) {
      if (onAbrirModalVariacao) {
        onClose();
        onAbrirModalVariacao(produto);
      }
      return;
    }

    onAdicionarAoCarrinho(produto, variacaoSelecionada, quantidade);
    setAdicionadoSucesso(true);
    setTimeout(() => setAdicionadoSucesso(false), 1800);
    if (!modoPaginaCompleta) {
      onClose();
    }
  };

  const conteudoPrincipal = (
    <div className="space-y-6 w-full max-w-full min-w-0">
      {/* Barra superior da visão focada: Voltar + Breadcrumb + Favorito + Carrinho */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0 max-w-full">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 transition cursor-pointer shadow-xs shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Voltar para a vitrine</span>
          </button>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 truncate">
            <Tag className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{breadcrumbTexto}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onToggleFavorito && (
            <button
              type="button"
              onClick={() => onToggleFavorito(produto.id)}
              className="p-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition cursor-pointer"
              title={isFavorito ? 'Remover dos favoritos' : 'Favoritar produto'}
            >
              <Star className={`w-4 h-4 ${isFavorito ? 'text-amber-500 fill-amber-500' : 'text-slate-400'}`} />
            </button>
          )}
          <button
            type="button"
            onClick={onVerCarrinho}
            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2 transition cursor-pointer shadow-xs"
          >
            <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>
              {totalItensCarrinho} {totalItensCarrinho === 1 ? 'item' : 'itens'}
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-black">
              R$ {valorTotalCarrinho.toFixed(2)}
            </span>
          </button>
          {!modoPaginaCompleta && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Layout Salvatore: 2 colunas largas no Desktop, empilhado no Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start w-full max-w-full">
        {/* COLUNA ESQUERDA: Galeria (Miniaturas verticais + Foto principal adaptativa sem cortes) */}
        <div className="lg:col-span-7 flex flex-col md:flex-row gap-3.5 items-start min-w-0 w-full max-w-full">
          {/* Miniaturas Verticais Desktop */}
          {temMaisDeUmaFoto && (
            <div className="hidden md:flex flex-col gap-2.5 w-20 shrink-0 max-h-[540px] self-start overflow-y-auto pr-1 custom-scrollbar">
              {fotos.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setFotoIdx(idx)}
                  className={`aspect-[3/4] w-full rounded-xl overflow-hidden border-2 bg-slate-100 dark:bg-slate-900/60 transition cursor-pointer shrink-0 ${
                    fotoIdxSeguro === idx
                      ? 'border-emerald-500 ring-2 ring-emerald-400/30'
                      : 'border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100'
                  }`}
                  title={`Foto ${idx + 1}`}
                >
                  <img src={url} alt={`${produto.nome} miniatura ${idx + 1}`} className="w-full h-full object-contain p-1" />
                </button>
              ))}
            </div>
          )}

          {/* Foto Principal Adaptativa (preserva altura em verticais e evita espaço vazio em quadradas/horizontais) */}
          <div className="relative flex-1 w-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 select-none shadow-xs flex items-start justify-center self-start">
            {fotoAtiva ? (
              <img
                src={fotoAtiva}
                alt={`${produto.nome} - Foto ${fotoIdxSeguro + 1}`}
                className="w-full h-auto max-h-[540px] object-contain p-2 transition duration-300"
              />
            ) : (
              <div className="w-full aspect-[4/3] max-h-[420px] flex items-center justify-center p-4 text-slate-400 dark:text-slate-500">
                <span className="text-xs font-medium">Sem foto cadastrada</span>
              </div>
            )}

            {isEsgotado ? (
              <div className="absolute inset-0 z-20 bg-black/75 flex items-center justify-center pointer-events-none">
                <span className="bg-rose-600 text-white font-black text-xs px-4 py-1.5 rounded-full shadow-lg">
                  PRODUTO ESGOTADO
                </span>
              </div>
            ) : temPromocao ? (
              <span className="absolute top-3 left-3 z-20 bg-rose-500 text-white font-black text-[10px] px-2.5 py-1 rounded-full shadow-md tracking-wider">
                OFERTA ESPECIAL
              </span>
            ) : null}

            {temMaisDeUmaFoto && (
              <>
                <button
                  type="button"
                  onClick={handleFotoAnterior}
                  aria-label="Foto anterior"
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/70 hover:bg-black/85 border border-white/25 text-white flex items-center justify-center transition shadow-lg cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={handleProximaFoto}
                  aria-label="Próxima foto"
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/70 hover:bg-black/85 border border-white/25 text-white flex items-center justify-center transition shadow-lg cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="absolute bottom-3 right-3 z-20 bg-black/75 backdrop-blur-sm border border-white/20 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow">
                  {fotoIdxSeguro + 1} / {fotos.length}
                </div>
              </>
            )}
          </div>

          {/* Miniaturas Horizontais Mobile */}
          {temMaisDeUmaFoto && (
            <div className="flex md:hidden gap-2 overflow-x-auto pb-1 no-scrollbar w-full max-w-full">
              {fotos.map((url, idx) => (
                <button
                  key={`mob-${url}-${idx}`}
                  type="button"
                  onClick={() => setFotoIdx(idx)}
                  className={`w-16 aspect-[3/4] rounded-xl overflow-hidden border-2 bg-slate-100 dark:bg-slate-900/60 shrink-0 cursor-pointer ${
                    fotoIdxSeguro === idx
                      ? 'border-emerald-500 ring-2 ring-emerald-400/30'
                      : 'border-slate-200 dark:border-slate-800 opacity-75'
                  }`}
                >
                  <img src={url} alt={`Miniatura ${idx + 1}`} className="w-full h-full object-contain p-0.5" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* COLUNA DIREITA: Informações, Variações Separadas por Eixo e Compra */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24 min-w-0 w-full max-w-full">
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <h1 className="text-lg sm:text-xl font-black text-slate-950 dark:text-white leading-snug min-w-0 break-words">
                {produto.nome}
              </h1>
              {produto.eh_combo && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-300 text-black border border-emerald-400 shrink-0">
                  <Layers className="w-3 h-3" />
                  Kit / Combo
                </span>
              )}
            </div>
            {codigoExibicao && (
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Código / SKU: <span className="font-bold text-slate-700 dark:text-slate-300">{codigoExibicao}</span>
              </p>
            )}
          </div>

          {/* Preço Destacado */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-1">
            {temPromocao && (
              <span className="text-xs text-slate-400 dark:text-slate-500 line-through font-semibold block">
                R$ {precoNormal.toFixed(2)}
              </span>
            )}
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                R$ {precoFinal.toFixed(2)}
              </span>
              {temPromocao && (
                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                  Oferta Especial
                </span>
              )}
            </div>
          </div>

          {/* VARIAÇÕES SEPARADAS POR EIXO (ESTILO SALVATORE) */}
          {produto.tem_variacoes && variacoesAtivas.length > 0 && (
            <div className="space-y-4">
              {temDoisNiveis ? (
                <>
                  {/* EIXO 1 (ex: TAMANHO) - Botões quadrados limpos */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                        {produto.rotulo_variacao_1 || 'Tamanho'}:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-400">{eixo1Selecionado}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {opcoesEixo1.map((valor1) => {
                        const par = buscarVariacaoPorEixos(valor1, eixo2Selecionado);
                        const esgotadaNaCor = !par || Number(par.quantidade_estoque || 0) <= 0;
                        const selecionado =
                          normalizarChaveVariacao(eixo1Selecionado) === normalizarChaveVariacao(valor1);

                        return (
                          <button
                            key={valor1}
                            type="button"
                            disabled={esgotadaNaCor}
                            onClick={() => handleSelecionarEixo1(valor1)}
                            className={`min-w-[44px] h-11 px-3 rounded-xl text-xs font-extrabold transition border ${
                              selecionado
                                ? 'bg-emerald-300 text-black border-emerald-500 ring-2 ring-emerald-400/40 cursor-pointer'
                                : esgotadaNaCor
                                ? 'bg-slate-100 dark:bg-slate-900 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 line-through opacity-60 cursor-not-allowed'
                                : 'bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700 cursor-pointer'
                            }`}
                            title={esgotadaNaCor ? `${valor1} esgotado nesta cor` : `Selecionar ${valor1}`}
                          >
                            {valor1}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* EIXO 2 (ex: CORES / OUTRAS CORES) - Miniaturas visuais com foto de cada cor */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                        {produto.rotulo_variacao_2 || 'Cores'}:{' '}
                        <strong className="text-emerald-700 dark:text-emerald-400">{eixo2Selecionado}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      {opcoesEixo2.map((cor) => {
                        const fotoCor = obterFotoCapaPorCor(cor);
                        const selecionada =
                          normalizarChaveVariacao(eixo2Selecionado) === normalizarChaveVariacao(cor);
                        const temEstoqueNaCor = variacoesAtivas.some(
                          (v) =>
                            normalizarChaveVariacao(v.valor_variacao_2 || '') === normalizarChaveVariacao(cor) &&
                            Number(v.quantidade_estoque || 0) > 0
                        );

                        return (
                          <button
                            key={cor}
                            type="button"
                            onClick={() => handleSelecionarEixo2(cor)}
                            className={`flex flex-col items-center gap-1 p-1 rounded-xl border-2 transition cursor-pointer ${
                              selecionada
                                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-2 ring-emerald-400/30'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400'
                            } ${!temEstoqueNaCor ? 'opacity-60' : ''}`}
                            title={cor}
                          >
                            <div className="w-16 h-20 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                              {fotoCor ? (
                                <img src={fotoCor} alt={cor} className="w-full h-full object-contain p-0.5" />
                              ) : (
                                <span className="text-[10px] font-bold text-slate-500 px-1 text-center">{cor}</span>
                              )}
                            </div>
                            <span className="text-[11px] font-bold text-slate-900 dark:text-slate-100 max-w-[68px] truncate">
                              {cor}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                /* 1 EIXO: se houver fotos nas variações, mostra miniaturas visuais; caso contrário, botões limpos */
                <div className="space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200 block">
                    {produto.rotulo_variacao_1 || 'Opção'}:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {variacaoSelecionada?.valor_variacao_1 || ''}
                    </strong>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {variacoesAtivas.map((v) => {
                      const esgotada = Number(v.quantidade_estoque || 0) <= 0;
                      const isSelected = variacaoSelecionada?.id === v.id;
                      const fotosVar = obterFotosDaVariacao(v);
                      const fotoVar = fotosVar[0] || '';
                      const usaMiniatura = variacoesAtivas.some((item) => obterFotosDaVariacao(item).length > 0);

                      if (usaMiniatura) {
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={esgotada}
                            onClick={() => {
                              setVariacaoSelecionada(v);
                              setEixo1Selecionado(v.valor_variacao_1);
                              setFotoIdx(0);
                            }}
                            className={`flex flex-col items-center gap-1 p-1 rounded-xl border-2 transition ${
                              isSelected
                                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-2 ring-emerald-400/30 cursor-pointer'
                                : esgotada
                                ? 'border-slate-200 dark:border-slate-800 opacity-50 cursor-not-allowed'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-400 cursor-pointer'
                            }`}
                          >
                            <div className="w-16 h-20 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                              {fotoVar || produto.fotos_urls?.[0] ? (
                                <img
                                  src={fotoVar || produto.fotos_urls?.[0]}
                                  alt={v.valor_variacao_1}
                                  className="w-full h-full object-contain p-0.5"
                                />
                              ) : (
                                <span className="text-[10px] font-bold text-slate-500 px-1">{v.valor_variacao_1}</span>
                              )}
                            </div>
                            <span className={`text-[11px] font-bold max-w-[68px] truncate ${esgotada ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                              {v.valor_variacao_1}
                            </span>
                          </button>
                        );
                      }

                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={esgotada}
                          onClick={() => {
                            setVariacaoSelecionada(v);
                            setEixo1Selecionado(v.valor_variacao_1);
                          }}
                          className={`min-w-[44px] h-11 px-3.5 rounded-xl text-xs font-extrabold transition border ${
                            isSelected
                              ? 'bg-emerald-300 text-black border-emerald-500 ring-2 ring-emerald-400/40 cursor-pointer'
                              : esgotada
                              ? 'bg-slate-100 dark:bg-slate-900 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-slate-800 line-through opacity-60 cursor-not-allowed'
                              : 'bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700 cursor-pointer'
                          }`}
                        >
                          {v.valor_variacao_1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quantidade + Botão Principal de Compra */}
          <div className="flex flex-col sm:flex-row items-stretch gap-3 pt-1">
            {!bloqueadoCompra && (
              <div className="flex items-center justify-between sm:justify-center gap-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl px-2 py-1.5 shrink-0 shadow-xs">
                <button
                  type="button"
                  onClick={() => setQuantidade((prev) => Math.max(1, prev - 1))}
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center font-bold transition cursor-pointer"
                  title="Diminuir quantidade"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center text-sm font-black text-slate-950 dark:text-white">
                  {quantidade}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantidade((prev) => prev + 1)}
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center font-bold transition cursor-pointer"
                  title="Aumentar quantidade"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={bloqueadoCompra}
              onClick={handleAdicionar}
              className={`flex-1 py-3.5 px-5 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition active:scale-98 ${
                bloqueadoCompra
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-65'
                  : adicionadoSucesso
                  ? 'bg-emerald-700 text-white cursor-pointer'
                  : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 cursor-pointer'
              }`}
            >
              {bloqueadoCompra ? (
                <span>{isEsgotado ? 'Produto Esgotado' : 'Opção Esgotada'}</span>
              ) : produto.tipo_item === 'servico' && produto.requer_agendamento ? (
                <>
                  <Calendar className="w-4 h-4" />
                  <span>Agendar Horário • R$ {(precoFinal * quantidade).toFixed(2)}</span>
                </>
              ) : adicionadoSucesso ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Adicionado ao Carrinho!</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4" />
                  <span>Adicionar ao Carrinho • R$ {(precoFinal * quantidade).toFixed(2)}</span>
                </>
              )}
            </button>
          </div>

          {/* ITENS / SERVIÇOS INCLUSOS NO KIT OU COMBO */}
          {produto.eh_combo && itensCombo.length > 0 && (
            <div className="p-3.5 rounded-2xl border border-emerald-300 bg-emerald-50 space-y-2 text-black">
              <div className="flex items-center gap-1.5 text-xs font-bold text-black">
                <Layers className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {produto.tipo_item === 'servico' ? 'Serviços Inclusos no Combo' : 'Itens Inclusos no Kit'}
                </span>
              </div>
              <ul className="space-y-1.5 text-xs">
                {itensCombo.map((ic) => {
                  const nomeFilho = ic.produto_filho?.nome || 'Item do combo';
                  const varNome = ic.variacao_filho
                    ? ic.variacao_filho.combinacao_nome ||
                      `${ic.variacao_filho.valor_variacao_1}${ic.variacao_filho.valor_variacao_2 ? ` / ${ic.variacao_filho.valor_variacao_2}` : ''}`
                    : null;
                  const durMin =
                    ic.duracao_override_minutos ??
                    (ic.produto_filho?.duracao_estimada_minutos
                      ? Number(ic.produto_filho.duracao_estimada_minutos)
                      : null);

                  return (
                    <li
                      key={ic.id}
                      className="flex items-center justify-between gap-2 bg-white/85 px-2.5 py-1.5 rounded-xl border border-emerald-200"
                    >
                      <span className="font-semibold text-black">
                        {produto.tipo_item === 'servico'
                          ? nomeFilho
                          : `${Number(ic.quantidade || 1)}x ${nomeFilho}${varNome ? ` (${varNome})` : ''}`}
                      </span>
                      {produto.tipo_item === 'servico' && durMin && (
                        <span className="text-[11px] font-bold text-slate-700 shrink-0">{durMin} min</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* DESCRIÇÃO FORMATADA DO PRODUTO (PREVIEW COMPACTO DE ATÉ 6 LINHAS) */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Descrição do Produto
              </h4>
            </div>
            <div
              ref={descricaoContainerRef}
              className="relative max-h-[144px] overflow-hidden max-w-full break-words"
            >
              <DescricaoFormatadaProduto descricao={produto.descricao} />
              {descricaoExcedeLimite && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white via-white/85 dark:from-slate-950 dark:via-slate-950/85 to-transparent" />
              )}
            </div>
            {descricaoExcedeLimite && (
              <button
                type="button"
                onClick={() => setModalDescricaoAberto(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs transition cursor-pointer shadow-xs"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Ver mais detalhes</span>
              </button>
            )}
          </div>

          {/* BOTÃO INTERATIVO DA RUBI IA */}
          <button
            type="button"
            onClick={() => onPerguntarRubi(produto)}
            className="w-full p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/20 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/40 text-left flex items-center justify-between gap-3 group transition cursor-pointer shadow-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 block">
                  {produto.tipo_item === 'servico'
                    ? 'Dúvida sobre o serviço? Pergunte para a Rubi'
                    : 'Dúvida sobre o produto? Pergunte para a Rubi'}
                </span>
                <span className="text-[11px] text-indigo-600 dark:text-indigo-400/80 block">
                  {produto.tipo_item === 'servico'
                    ? 'Nossa IA responde dúvidas sobre duração, horários e detalhes'
                    : 'Nossa IA responde dúvidas sobre tamanhos, fotos e detalhes'}
                </span>
              </div>
            </div>
            <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition shrink-0">
              Perguntar &rarr;
            </span>
          </button>
        </div>
      </div>
    </div>
  );

  const modalDescricaoCompleta = modalDescricaoAberto ? (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
      onClick={() => setModalDescricaoAberto(false)}
    >
      <div
        className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-white dark:bg-slate-950 shrink-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
              Descrição completa do produto
            </span>
            <h3 className="text-sm sm:text-base font-black text-slate-950 dark:text-white leading-snug mt-0.5">
              {produto.nome}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setModalDescricaoAberto(false)}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
            title="Fechar descrição"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1 custom-scrollbar">
          <DescricaoFormatadaProduto descricao={produto.descricao} />
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex justify-end shrink-0">
          <button
            type="button"
            onClick={() => setModalDescricaoAberto(false)}
            className="px-5 py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (modoPaginaCompleta) {
    return (
      <>
        <main className="w-full max-w-6xl mx-auto px-4 py-5 sm:py-8 overflow-x-clip animate-in fade-in duration-150">
          {conteudoPrincipal}
        </main>
        {modalDescricaoCompleta}
      </>
    );
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 z-[70] animate-in fade-in">
        <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 shadow-2xl custom-scrollbar">
          {conteudoPrincipal}
        </div>
      </div>
      {modalDescricaoCompleta}
    </>
  );
};
