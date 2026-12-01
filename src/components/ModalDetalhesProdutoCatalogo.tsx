import React, { useState, useEffect } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  ShoppingBag,
  Sparkles,
  Layers,
  Check,
  Tag,
  FileText,
  Star,
  Calendar
} from 'lucide-react';
import { DescricaoFormatadaProduto } from './DescricaoFormatadaProduto';
import { ItemCombo, Produto, VariacaoProduto } from '../types';

interface ModalDetalhesProdutoCatalogoProps {
  isOpen: boolean;
  onClose: () => void;
  produto: Produto | null;
  itensCombo?: ItemCombo[];
  categoriaNome?: string;
  corTema?: string;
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
  itensCombo = [],
  categoriaNome,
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
  const [variacaoSelecionada, setVariacaoSelecionada] = useState<VariacaoProduto | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFotoIdx(0);
      setQuantidade(1);
      setAdicionadoSucesso(false);
      if (produto?.tem_variacoes && produto.variacoes && produto.variacoes.length > 0) {
        setVariacaoSelecionada(produto.variacoes[0]);
      } else {
        setVariacaoSelecionada(null);
      }
    }
  }, [isOpen, produto]);

  if (!isOpen || !produto) return null;

  const fotos = produto.fotos_urls && produto.fotos_urls.length > 0 && produto.fotos_urls[0]
    ? produto.fotos_urls
    : [];

  const temMaisDeUmaFoto = fotos.length > 1;

  const handleFotoAnterior = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFotoIdx(prev => (prev === 0 ? fotos.length - 1 : prev - 1));
  };

  const handleProximaFoto = (e: React.MouseEvent) => {
    e.stopPropagation();
    setFotoIdx(prev => (prev === fotos.length - 1 ? 0 : prev + 1));
  };

  const precoNormal = Number(variacaoSelecionada?.preco_venda_varejo || produto.preco_venda_varejo || 0);
  const precoPromoCandidato = Number(
    (variacaoSelecionada?.preco_promocional && Number(variacaoSelecionada.preco_promocional) > 0)
      ? variacaoSelecionada.preco_promocional
      : (produto.promocao_ativa && produto.preco_promocional ? produto.preco_promocional : 0)
  );
  const temPromocao = Boolean(
    (variacaoSelecionada?.preco_promocional && Number(variacaoSelecionada.preco_promocional) > 0) ||
    (produto.promocao_ativa && produto.preco_promocional && Number(produto.preco_promocional) > 0)
  ) && precoPromoCandidato > 0 && precoPromoCandidato < precoNormal;
  const precoFinal = temPromocao ? precoPromoCandidato : precoNormal;

  const handleAdicionar = () => {
    if (isEsgotado) return;

    if (produto.tipo_item === 'servico' && produto.requer_agendamento && onAgendarServico) {
      onClose();
      onAgendarServico(produto);
      return;
    }

    if (produto.tem_variacoes && (!variacaoSelecionada || !produto.variacoes?.length)) {
      if (onAbrirModalVariacao) {
        onClose();
        onAbrirModalVariacao(produto);
      }
      return;
    }

    onAdicionarAoCarrinho(produto, variacaoSelecionada, quantidade);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-150">
        
        {/* CABEÇALHO DO MODAL: CATEGORIA E BOTÃO FECHAR */}
        <div className="p-4 sm:px-6 border-b border-slate-150 dark:border-slate-800/80 flex items-center justify-between bg-white/95 dark:bg-slate-900/95 sticky top-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            {categoriaNome ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase bg-emerald-50 dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-slate-700/80 truncate">
                <Tag className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{categoriaNome}</span>
              </span>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Detalhes do Produto</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onToggleFavorito && (
              <button
                type="button"
                onClick={() => onToggleFavorito(produto.id)}
                className="p-1.5 rounded-full text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                title={isFavorito ? 'Remover dos favoritos' : 'Favoritar produto'}
              >
                <Star className={`w-5 h-5 ${isFavorito ? 'text-amber-400 fill-amber-400' : 'text-slate-400'}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Fechar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* CORPO DO MODAL ROLÁVEL */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1 custom-scrollbar">

          {/* CONTAINER DA IMAGEM COM FUNDO AMBIENTE DESFOCADO (AMBIENT BLUR) */}
          <div className="relative h-72 sm:h-80 w-full rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 select-none shadow-xs group flex items-center justify-center">
            {fotos.length > 0 && fotos[fotoIdx] ? (
              <>
                <img
                  src={fotos[fotoIdx]}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-35 pointer-events-none"
                />
                <img
                  src={fotos[fotoIdx]}
                  alt={`${produto.nome} - Foto ${fotoIdx + 1}`}
                  className="relative z-10 h-full w-auto max-w-full object-contain mx-auto transition duration-300"
                />
              </>
            ) : (
              <div className="w-full h-full flex items-center justify-center p-2 text-center select-none bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500">
                <span className="text-[10px] sm:text-xs font-medium text-center leading-tight select-none">Sem foto</span>
              </div>
            )}

            {/* TAG DE ESGOTADO OU PROMOÇÃO */}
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

            {/* NAVEGAÇÃO DO CARROSSEL: SETAS */}
            {temMaisDeUmaFoto && (
              <>
                <button
                  type="button"
                  onClick={handleFotoAnterior}
                  aria-label="Foto anterior"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/70 hover:bg-black/85 border border-white/25 text-white flex items-center justify-center transition shadow-lg cursor-pointer opacity-90 hover:opacity-100 hover:scale-105 backdrop-blur-xs"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleProximaFoto}
                  aria-label="Próxima foto"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/70 hover:bg-black/85 border border-white/25 text-white flex items-center justify-center transition shadow-lg cursor-pointer opacity-90 hover:opacity-100 hover:scale-105 backdrop-blur-xs"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                {/* INDICADOR DE FOTOS (1 / N) */}
                <div className="absolute bottom-2.5 right-2.5 z-20 bg-black/75 backdrop-blur-sm border border-white/20 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow">
                  {fotoIdx + 1} / {fotos.length}
                </div>

                {/* MINIATURAS OU PONTOS ABAIXO DA IMAGEM */}
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-black/65 backdrop-blur-sm px-2.5 py-1 rounded-full border border-white/15">
                  {fotos.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setFotoIdx(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        fotoIdx === idx
                          ? 'w-4 bg-emerald-400'
                          : 'w-1.5 bg-white/55 hover:bg-white/90'
                      }`}
                      title={`Ir para foto ${idx + 1}`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          {/* NOME DO PRODUTO (TIPOGRAFIA EQUILIBRADA) */}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {produto.nome}
              </h2>
              {produto.eh_combo && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-300 text-black border border-emerald-400">
                  <Layers className="w-3 h-3" />
                  Kit / Combo
                </span>
              )}
            </div>
            {produto.codigo_interno && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                Ref: {produto.codigo_interno}
              </span>
            )}
          </div>

          {/* VALOR DO PRODUTO: PROMOÇÃO RISCADO VS NORMAL EM DESTAQUE VERDE */}
          <div className="p-3 bg-slate-50 dark:bg-slate-950/80 rounded-2xl border border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium block">Preço</span>
              {temPromocao && (
                <span className="text-xs text-slate-400 dark:text-slate-500 line-through font-semibold leading-none">
                  R$ {precoNormal.toFixed(2)}
                </span>
              )}
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400">
                  R$ {precoFinal.toFixed(2)}
                </span>
                {temPromocao && (
                  <span className="text-[10px] font-bold text-rose-500 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                    Desconto Especial
                  </span>
                )}
              </div>
            </div>

            {/* SELETOR DE QUANTIDADE */}
            {!isEsgotado && (
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-xl p-1 shrink-0 shadow-xs">
                <button
                  type="button"
                  onClick={() => setQuantidade(prev => Math.max(1, prev - 1))}
                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center font-bold text-xs transition cursor-pointer"
                  title="Diminuir quantidade"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-7 text-center text-xs font-black text-slate-900 dark:text-white">
                  {quantidade}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantidade(prev => prev + 1)}
                  className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center font-bold text-xs transition cursor-pointer"
                  title="Aumentar quantidade"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* SE POSSUIR VARIAÇÕES (GRADE) */}
          {produto.tem_variacoes && produto.variacoes && produto.variacoes.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Escolha a Variação:</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {produto.variacoes.map((v) => {
                  const esgotada = Number(v.quantidade_estoque || 0) <= 0;
                  const isSelected = variacaoSelecionada?.id === v.id;
                  const label = `${v.valor_variacao_1}${v.valor_variacao_2 ? ` / ${v.valor_variacao_2}` : ''}`;

                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={esgotada}
                      onClick={() => setVariacaoSelecionada(v)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 ring-2 ring-emerald-500/30'
                          : esgotada
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/50 text-slate-400 dark:text-slate-600 line-through cursor-not-allowed'
                          : 'border-slate-200 dark:border-slate-700 bg-white hover:bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 shadow-xs'
                      }`}
                    >
                      <span>{label}</span>
                      {esgotada && <span className="text-[10px] text-rose-500 dark:text-rose-400 ml-1">(Esgotado)</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* BOTÃO ADICIONAR NO CARRINHO (PADRONIZADO VERDE COM TEXTO BRANCO) */}
          <button
            type="button"
            disabled={isEsgotado}
            onClick={handleAdicionar}
            className={`w-full py-3.5 rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition cursor-pointer active:scale-98 ${
              isEsgotado
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 border border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-60'
                : adicionadoSucesso
                ? 'bg-emerald-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20'
            }`}
          >
            {isEsgotado ? (
              <span>Produto Esgotado</span>
            ) : produto.tipo_item === 'servico' && produto.requer_agendamento ? (
              <>
                <Calendar className="w-4 h-4" />
                <span>Agendar Horário • R$ {(precoFinal * quantidade).toFixed(2)}</span>
              </>
            ) : adicionadoSucesso ? (
              <>
                <Check className="w-4 h-4" />
                <span>Adicionado ao Carrinho! ✓</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4" />
                <span>Adicionar ao Carrinho • R$ {(precoFinal * quantidade).toFixed(2)}</span>
              </>
            )}
          </button>

          {/* ITENS / SERVIÇOS INCLUSOS NO KIT OU COMBO */}
          {produto.eh_combo && itensCombo.length > 0 && (
            <div className="p-3.5 rounded-2xl border border-emerald-300 bg-emerald-50 space-y-2 text-black">
              <div className="flex items-center gap-1.5 text-xs font-bold text-black">
                <Layers className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {produto.tipo_item === 'servico'
                    ? 'Serviços Inclusos no Combo'
                    : 'Itens Inclusos no Kit'}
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
                        <span className="text-[11px] font-bold text-slate-700 shrink-0">
                          {durMin} min
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* DESCRIÇÃO COMPLETA DO PRODUTO */}
          <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800/80">
            <div className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Descrição do Produto
              </h4>
            </div>
            <DescricaoFormatadaProduto descricao={produto.descricao} />
          </div>

          {/* FRASE / BOTÃO INTERATIVO DA RUBI IA */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                onPerguntarRubi(produto);
              }}
              className="w-full p-3.5 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/20 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/40 text-left flex items-center justify-between gap-3 group transition cursor-pointer shadow-xs"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 block group-hover:text-indigo-950 dark:group-hover:text-indigo-100">
                    Dúvida sobre o produto? Pergunte para a Rubi
                  </span>
                  <span className="text-[11px] text-indigo-600 dark:text-indigo-400/80 block">
                    Nossa IA responde dúvidas sobre tamanhos, fotos e detalhes
                  </span>
                </div>
              </div>
              <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition shrink-0">
                Perguntar &rarr;
              </span>
            </button>
          </div>

        </div>

        {/* RODAPÉ DO MODAL: BOTÃO PARA VER O CARRINHO */}
        <div className="p-3.5 sm:px-6 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 sticky bottom-0 z-10">
          <button
            type="button"
            onClick={() => {
              onClose();
              onVerCarrinho();
            }}
            className="w-full py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 text-slate-800 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white font-bold text-xs sm:text-sm flex items-center justify-between px-4 transition cursor-pointer shadow-xs"
          >
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Ver Carrinho</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-[11px] font-semibold border border-slate-200 dark:border-transparent">
                {totalItensCarrinho} {totalItensCarrinho === 1 ? 'item' : 'itens'}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-black text-xs sm:text-sm">
                R$ {valorTotalCarrinho.toFixed(2)}
              </span>
            </div>
          </button>
        </div>

      </div>
    </div>
  );
};
