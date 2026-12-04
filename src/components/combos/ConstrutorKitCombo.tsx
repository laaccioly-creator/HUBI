// =============================================================================
// COMPONENTE: ConstrutorKitCombo.tsx
// Construtor visual unificado de Kits (Produtos) e Combos/Pacotes (Serviços)
// com herança automática de duração e profissionais habilitados dos filhos.
// =============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PackageCheck,
  Layers,
  Plus,
  Trash2,
  Clock,
  Users,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  Pencil,
  ChevronDown,
  Link2,
  X
} from 'lucide-react';
import {
  calcularDuracaoTotalComboServicos,
  calcularEstoqueVirtualCombo,
  calcularTotaisComboProduto,
  comboService
} from '../../services/comboService';
import {
  obterArvoreCategorias,
  produtoPertenceAoFiltroCategoria
} from '../../utils/categoriasHierarquia';
import type { Categoria, ItemComboInput, Produto, UsuarioLoja, VariacaoProduto } from '../../types';

interface ConstrutorKitComboProps {
  lojaId: string;
  produtoAtualId?: string | null;
  tipoItem: 'produto' | 'servico';
  ehCombo: boolean;
  onChangeEhCombo: (valor: boolean) => void;
  itens: ItemComboInput[];
  onChangeItens: (novosItens: ItemComboInput[]) => void;
  permiteEscalonamentoGerencia?: boolean;
  onChangePermiteEscalonamentoGerencia?: (valor: boolean) => void;
  limiteHorasComboDia?: number;
  onEditarItemFilho?: (produtoFilhoId: string) => void;
  recarregarChave?: number;
  focarItemId?: string | null;
  onFocarItemConcluido?: () => void;
  onAplicarCustoCalculado?: (custo: number) => void;
  onAplicarPrecoSugerido?: (precoAvulso: number) => void;
  onDuracaoTotalCalculada?: (duracaoMin: number) => void;
  onEstoqueVirtualCalculado?: (estoqueVirtual: number) => void;
  onTotaisReferenciaCalculados?: (totais: { precoAvulsoTotal: number; custoTotal: number }) => void;
}

function formatarRelogioOffset(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return `${String(h).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function formatarDuracaoHorasMinutos(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}min`;
  if (rest === 0) return `${h}h`;
  return `${h}h ${rest}min`;
}

/**
 * Recalcula `offset_minutos` exclusivamente relativo ao início de cada grupo de dia (`dias_antecedencia`),
 * evitando acúmulo indevido de minutos entre dias distintos e preservando vínculos "Junto com" no mesmo dia.
 * Ao vincular dois serviços via `vincularPar`, aplica a regra determinística:
 *  - Durações diferentes: o de maior duração é âncora e o de menor é movido para logo abaixo dele.
 *  - Durações iguais: o primeiro da ordem atual é âncora e o posterior é puxado para logo abaixo dele.
 */
function recalcularOffsetsPorDia(
  lista: ItemComboInput[],
  mapaProds: Map<string, Produto>,
  opcoes?: {
    diasAlteradosIndice?: number;
    desvincularIndice?: number;
    vincularPar?: { idx: number; anchorIdx: number };
  }
): ItemComboInput[] {
  const obterDuracaoEfetiva = (item: ItemComboInput): number => {
    const prod = mapaProds.get(item.produto_filho_id);
    return Math.max(
      5,
      item.duracao_override_minutos ??
        (prod?.duracao_estimada_minutos ? Number(prod.duracao_estimada_minutos) : 30)
    );
  };

  const linkAnchorPorItem = new Map<ItemComboInput, ItemComboInput>();

  for (let i = 0; i < lista.length; i++) {
    if (i === opcoes?.diasAlteradosIndice || i === opcoes?.desvincularIndice) continue;
    const diasI = Math.max(0, Math.round(Number(lista[i].dias_antecedencia) || 0));
    const offI = Math.max(0, Number(lista[i].offset_minutos || 0));
    for (let j = 0; j < i; j++) {
      if (j === opcoes?.diasAlteradosIndice) continue;
      const diasJ = Math.max(0, Math.round(Number(lista[j].dias_antecedencia) || 0));
      const offJ = Math.max(0, Number(lista[j].offset_minutos || 0));
      if (diasJ === diasI && offJ === offI) {
        linkAnchorPorItem.set(lista[i], lista[j]);
        break;
      }
    }
  }

  let listaTrabalho = [...lista];

  if (opcoes?.vincularPar) {
    const { idx, anchorIdx } = opcoes.vincularPar;
    if (idx !== anchorIdx && lista[idx] && lista[anchorIdx]) {
      const diasA = Math.max(0, Math.round(Number(lista[idx].dias_antecedencia) || 0));
      const diasB = Math.max(0, Math.round(Number(lista[anchorIdx].dias_antecedencia) || 0));

      if (diasA === diasB) {
        const durA = obterDuracaoEfetiva(lista[idx]);
        const durB = obterDuracaoEfetiva(lista[anchorIdx]);

        const indiceAncora =
          durA !== durB
            ? durA > durB
              ? idx
              : anchorIdx
            : Math.min(idx, anchorIdx);
        const indiceDeslocado = indiceAncora === idx ? anchorIdx : idx;

        const itemAncora = lista[indiceAncora];
        const itemDeslocado = lista[indiceDeslocado];

        for (const [chave, valor] of Array.from(linkAnchorPorItem.entries())) {
          if (valor === itemDeslocado) {
            linkAnchorPorItem.delete(chave);
          }
        }

        const raizAncora = linkAnchorPorItem.get(itemAncora) ?? itemAncora;
        linkAnchorPorItem.set(itemDeslocado, raizAncora);

        const posDeslocadoAtual = listaTrabalho.indexOf(itemDeslocado);
        if (posDeslocadoAtual >= 0) {
          listaTrabalho.splice(posDeslocadoAtual, 1);
          const posAncoraAtual = listaTrabalho.indexOf(itemAncora);
          if (posAncoraAtual >= 0) {
            listaTrabalho.splice(posAncoraAtual + 1, 0, itemDeslocado);
          } else {
            listaTrabalho.push(itemDeslocado);
          }
        }
      }
    }
  }

  const cursorPorDia = new Map<number, number>();
  const qtdNoDia = new Map<number, number>();
  const novoOffsetPorItem = new Map<ItemComboInput, number>();

  return listaTrabalho.map((item, idx) => {
    const diasAnt = Math.max(0, Math.round(Number(item.dias_antecedencia) || 0));
    const dur = obterDuracaoEfetiva(item);
    const countDia = qtdNoDia.get(diasAnt) || 0;
    const cursorAtual = cursorPorDia.get(diasAnt) || 0;

    const anchorItem = linkAnchorPorItem.get(item);
    let novoOffset = 0;
    if (countDia === 0) {
      novoOffset = 0;
    } else if (anchorItem && novoOffsetPorItem.has(anchorItem)) {
      novoOffset = novoOffsetPorItem.get(anchorItem)!;
    } else {
      novoOffset = cursorAtual;
    }

    novoOffsetPorItem.set(item, novoOffset);
    qtdNoDia.set(diasAnt, countDia + 1);
    cursorPorDia.set(diasAnt, Math.max(cursorAtual, novoOffset + dur));

    return {
      ...item,
      ordem: idx + 1,
      dias_antecedencia: diasAnt,
      offset_minutos: novoOffset
    };
  });
}

export const ConstrutorKitCombo: React.FC<ConstrutorKitComboProps> = ({
  lojaId,
  produtoAtualId,
  tipoItem,
  ehCombo,
  onChangeEhCombo,
  itens,
  onChangeItens,
  permiteEscalonamentoGerencia = true,
  onChangePermiteEscalonamentoGerencia,
  limiteHorasComboDia = 6,
  onEditarItemFilho,
  recarregarChave = 0,
  focarItemId = null,
  onFocarItemConcluido,
  onAplicarCustoCalculado,
  onAplicarPrecoSugerido,
  onDuracaoTotalCalculada,
  onEstoqueVirtualCalculado,
  onTotaisReferenciaCalculados
}) => {
  const [catalogoFilhos, setCatalogoFilhos] = useState<Produto[]>([]);
  const [categoriasLoja, setCategoriasLoja] = useState<Categoria[]>([]);
  const [profissionaisPorServicoId, setProfissionaisPorServicoId] = useState<Record<string, UsuarioLoja[]>>({});
  const [carregandoCatalogo, setCarregandoCatalogo] = useState<boolean>(false);

  const [categoriaFiltroId, setCategoriaFiltroId] = useState<string>('');
  const [filhoSelecionadoId, setFilhoSelecionadoId] = useState<string>('');
  const [variacaoSelecionadaId, setVariacaoSelecionadaId] = useState<string>('');
  const [quantidadeAdicao, setQuantidadeAdicao] = useState<string>('1');
  const [itemDestacadoId, setItemDestacadoId] = useState<string | null>(null);
  const [dropdownDiaAbertoIdx, setDropdownDiaAbertoIdx] = useState<number | null>(null);
  const [diasCustomInput, setDiasCustomInput] = useState<string>('0');
  const dropdownDiaRef = useRef<HTMLDivElement | null>(null);
  const [dropdownJuntoComIdx, setDropdownJuntoComIdx] = useState<number | null>(null);
  const dropdownJuntoComRef = useRef<HTMLDivElement | null>(null);

  // Scroll automático e destaque temporário ao retornar da edição rápida de item filho
  useEffect(() => {
    if (!focarItemId || carregandoCatalogo || !ehCombo) return;
    const existeNoCombo = itens.some((it) => it.produto_filho_id === focarItemId);
    if (!existeNoCombo) return;

    const timerScroll = window.setTimeout(() => {
      const el = document.getElementById(`combo-item-card-${focarItemId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setItemDestacadoId(focarItemId);
      onFocarItemConcluido?.();
    }, 80);

    return () => {
      window.clearTimeout(timerScroll);
    };
  }, [focarItemId, carregandoCatalogo, ehCombo, itens, onFocarItemConcluido]);

  useEffect(() => {
    if (!itemDestacadoId) return;
    const timerClear = window.setTimeout(() => {
      setItemDestacadoId(null);
    }, 2000);
    return () => {
      window.clearTimeout(timerClear);
    };
  }, [itemDestacadoId]);

  // Fechar dropdown de dia de execução ao clicar fora ou pressionar ESC
  useEffect(() => {
    if (dropdownDiaAbertoIdx === null) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (dropdownDiaRef.current && !dropdownDiaRef.current.contains(e.target as Node)) {
        setDropdownDiaAbertoIdx(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDropdownDiaAbertoIdx(null);
      }
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [dropdownDiaAbertoIdx]);

  // Fechar popover "Junto com" ao clicar fora ou pressionar ESC
  useEffect(() => {
    if (dropdownJuntoComIdx === null) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (dropdownJuntoComRef.current && !dropdownJuntoComRef.current.contains(e.target as Node)) {
        setDropdownJuntoComIdx(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setDropdownJuntoComIdx(null);
      }
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [dropdownJuntoComIdx]);

  const carregarCatalogo = async () => {
    if (!lojaId || !ehCombo) return;
    setCarregandoCatalogo(true);
    try {
      const res = await comboService.listarCatalogoComponentesLoja(
        lojaId,
        tipoItem,
        produtoAtualId || undefined
      );
      setCatalogoFilhos(res.produtos);
      setCategoriasLoja(res.categorias);
      setProfissionaisPorServicoId(res.profissionaisPorServicoId);
    } finally {
      setCarregandoCatalogo(false);
    }
  };

  useEffect(() => {
    if (ehCombo && lojaId) {
      void carregarCatalogo();
    } else {
      setCategoriaFiltroId('');
      setFilhoSelecionadoId('');
      setVariacaoSelecionadaId('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lojaId, tipoItem, ehCombo, produtoAtualId, recarregarChave]);

  const mapaProdutosFilho = useMemo(() => {
    const mapa = new Map<string, Produto>();
    catalogoFilhos.forEach((p) => mapa.set(p.id, p));
    return mapa;
  }, [catalogoFilhos]);

  const mapaVariacoesFilho = useMemo(() => {
    const mapa = new Map<string, VariacaoProduto>();
    catalogoFilhos.forEach((p) => {
      (p.variacoes || []).forEach((v) => mapa.set(v.id, v));
    });
    return mapa;
  }, [catalogoFilhos]);

  const opcoesCategoriaFiltro = useMemo(() => {
    if (catalogoFilhos.length === 0 || categoriasLoja.length === 0) return [];
    const arvore = obterArvoreCategorias(categoriasLoja, lojaId);
    const opcoes: Array<{ id: string; label: string; qtd: number }> = [];
    const idsIncluidos = new Set<string>();

    const adicionarNo = (id: string, nome: string, prefixo = '') => {
      if (idsIncluidos.has(id)) return;
      const qtd = catalogoFilhos.filter((p) =>
        produtoPertenceAoFiltroCategoria(p, id, categoriasLoja, lojaId)
      ).length;
      if (qtd > 0) {
        idsIncluidos.add(id);
        opcoes.push({ id, label: `${prefixo}${nome} (${qtd})`, qtd });
      }
    };

    arvore.forEach((raiz) => {
      adicionarNo(raiz.id, raiz.nome);
      raiz.subcategorias.forEach((sub) => {
        adicionarNo(sub.id, sub.nome, '↳ ');
        sub.subcategorias.forEach((grp) => {
          adicionarNo(grp.id, grp.nome, '   • ');
        });
      });
    });

    categoriasLoja.forEach((cat) => {
      adicionarNo(cat.id, cat.nome);
    });

    return opcoes;
  }, [catalogoFilhos, categoriasLoja, lojaId]);

  const catalogoFiltrado = useMemo(() => {
    if (!categoriaFiltroId) return catalogoFilhos;
    return catalogoFilhos.filter((p) =>
      produtoPertenceAoFiltroCategoria(p, categoriaFiltroId, categoriasLoja, lojaId)
    );
  }, [catalogoFilhos, categoriaFiltroId, categoriasLoja, lojaId]);

  const produtoSelecionado = useMemo(
    () => (filhoSelecionadoId ? mapaProdutosFilho.get(filhoSelecionadoId) || null : null),
    [filhoSelecionadoId, mapaProdutosFilho]
  );

  // Totais calculados para Kit de Produtos
  const resumoProdutos = useMemo(() => {
    if (tipoItem !== 'produto' || !ehCombo || itens.length === 0) {
      return { custoTotal: 0, precoAvulsoTotal: 0, estoqueVirtual: 0 };
    }

    const baseEstoque = itens.map((item) => {
      const prod = mapaProdutosFilho.get(item.produto_filho_id);
      const variacao = item.variacao_filho_id ? mapaVariacoesFilho.get(item.variacao_filho_id) : undefined;
      const estoqueDisponivel = variacao
        ? Number(variacao.quantidade_estoque || 0)
        : Number(prod?.quantidade_estoque || 0);
      return {
        quantidade: Number(item.quantidade || 1),
        estoqueDisponivel
      };
    });

    const baseValores = itens.map((item) => {
      const prod = mapaProdutosFilho.get(item.produto_filho_id);
      const variacao = item.variacao_filho_id ? mapaVariacoesFilho.get(item.variacao_filho_id) : undefined;
      const precoVenda = variacao
        ? Number(variacao.preco_venda_varejo || prod?.preco_venda_varejo || 0)
        : Number(prod?.preco_venda_varejo || 0);
      return {
        quantidade: Number(item.quantidade || 1),
        precoCusto: Number(prod?.preco_custo || 0),
        precoVenda
      };
    });

    return {
      ...calcularTotaisComboProduto(baseValores),
      estoqueVirtual: calcularEstoqueVirtualCombo(baseEstoque)
    };
  }, [tipoItem, ehCombo, itens, mapaProdutosFilho, mapaVariacoesFilho]);

  // Totais e Linha do Tempo Agrupada por Dia para Combo de Serviços
  const resumoServicos = useMemo(() => {
    if (tipoItem !== 'servico' || !ehCombo || itens.length === 0) {
      return {
        duracaoTotal: 0,
        precoAvulsoTotal: 0,
        custoTotal: 0,
        timelineTexto: '',
        diasResumo: [] as Array<{
          diasAntecedencia: number;
          rotuloDia: string;
          duracaoDiaMinutos: number;
          excedeLimite: boolean;
          timelineDia: string;
        }>,
        temDiaAcimaLimite: false,
        temMultiDias: false,
        servicosSemProfissional: [] as Produto[]
      };
    }

    const ordenados = [...itens].sort(
      (a, b) =>
        (Number(b.dias_antecedencia || 0) - Number(a.dias_antecedencia || 0)) ||
        a.ordem - b.ordem ||
        a.offset_minutos - b.offset_minutos
    );

    const precoAvulsoTotal = Number(
      ordenados
        .reduce((acc, item) => {
          const prod = mapaProdutosFilho.get(item.produto_filho_id);
          const qtd = Math.max(1, Number(item.quantidade || 1));
          return acc + Number(prod?.preco_venda_varejo || 0) * qtd;
        }, 0)
        .toFixed(2)
    );
    const custoTotal = Number(
      ordenados
        .reduce((acc, item) => {
          const prod = mapaProdutosFilho.get(item.produto_filho_id);
          const qtd = Math.max(1, Number(item.quantidade || 1));
          return acc + Number(prod?.preco_custo || 0) * qtd;
        }, 0)
        .toFixed(2)
    );

    const limiteDiaMin = Math.max(1, Number(limiteHorasComboDia || 6)) * 60;
    const itensPorDia = new Map<number, ItemComboInput[]>();
    const semProfMap = new Map<string, Produto>();

    ordenados.forEach((item) => {
      const prod = mapaProdutosFilho.get(item.produto_filho_id);
      if (prod?.tipo_item && prod.tipo_item !== 'servico') {
        return;
      }
      const diasAnt = Math.max(0, Math.round(Number(item.dias_antecedencia) || 0));
      const lista = itensPorDia.get(diasAnt) || [];
      lista.push(item);
      itensPorDia.set(diasAnt, lista);

      const profs = profissionaisPorServicoId[item.produto_filho_id] || [];
      if (prod && profs.length === 0) {
        semProfMap.set(prod.id, prod);
      }
    });

    const diasOrdenados = Array.from(itensPorDia.keys()).sort((a, b) => b - a);
    const diasResumo: Array<{
      diasAntecedencia: number;
      rotuloDia: string;
      duracaoDiaMinutos: number;
      excedeLimite: boolean;
      timelineDia: string;
    }> = [];

    let duracaoTotalGeral = 0;

    for (const diasAnt of diasOrdenados) {
      const itensDia = itensPorDia.get(diasAnt) || [];
      const duracaoDia = calcularDuracaoTotalComboServicos(
        itensDia.map((item) => {
          const prod = mapaProdutosFilho.get(item.produto_filho_id);
          const dur =
            item.duracao_override_minutos ??
            (prod?.duracao_estimada_minutos ? Number(prod.duracao_estimada_minutos) : 30);
          return {
            offset_minutos: Number(item.offset_minutos || 0),
            duracao_efetiva_minutos: dur
          };
        })
      );
      duracaoTotalGeral += duracaoDia;

      const gruposPorJanela = new Map<string, { ini: number; fim: number; nomes: string[] }>();
      itensDia.forEach((item) => {
        const prod = mapaProdutosFilho.get(item.produto_filho_id);
        const nome = prod?.nome || 'Serviço';
        const dur =
          item.duracao_override_minutos ??
          (prod?.duracao_estimada_minutos ? Number(prod.duracao_estimada_minutos) : 30);
        const ini = Math.max(0, Number(item.offset_minutos || 0));
        const fim = ini + Math.max(5, dur);
        const chave = `${ini}-${fim}`;
        const grp = gruposPorJanela.get(chave) || { ini, fim, nomes: [] };
        grp.nomes.push(nome);
        gruposPorJanela.set(chave, grp);
      });

      const blocosDia = Array.from(gruposPorJanela.values())
        .sort((a, b) => a.ini - b.ini || a.fim - b.fim)
        .map((g) => {
          const tag = g.nomes.length > 1 ? ' [Simultâneos]' : '';
          return `${formatarRelogioOffset(g.ini)}–${formatarRelogioOffset(g.fim)} ${g.nomes.join(' + ')}${tag}`;
        });

      const rotuloDia =
        diasAnt === 0
          ? 'Dia do Evento (0d)'
          : diasAnt === 1
            ? '1 dia antes (-1d)'
            : `${diasAnt} dias antes (-${diasAnt}d)`;

      diasResumo.push({
        diasAntecedencia: diasAnt,
        rotuloDia,
        duracaoDiaMinutos: duracaoDia,
        excedeLimite: duracaoDia > limiteDiaMin,
        timelineDia: blocosDia.join('  →  ')
      });
    }

    const temDiaAcimaLimite = diasResumo.some((d) => d.excedeLimite);
    const temMultiDias = diasResumo.some((d) => d.diasAntecedencia > 0) || temDiaAcimaLimite;

    return {
      duracaoTotal: duracaoTotalGeral,
      precoAvulsoTotal,
      custoTotal,
      timelineTexto: diasResumo.map((d) => `${d.rotuloDia}: ${d.timelineDia}`).join('  |  '),
      diasResumo,
      temDiaAcimaLimite,
      temMultiDias,
      servicosSemProfissional: Array.from(semProfMap.values())
    };
  }, [tipoItem, ehCombo, itens, mapaProdutosFilho, profissionaisPorServicoId, limiteHorasComboDia]);

  useEffect(() => {
    if (!onTotaisReferenciaCalculados) return;
    if (!ehCombo || itens.length === 0) {
      onTotaisReferenciaCalculados({ precoAvulsoTotal: 0, custoTotal: 0 });
      return;
    }
    if (tipoItem === 'produto') {
      onTotaisReferenciaCalculados({
        precoAvulsoTotal: resumoProdutos.precoAvulsoTotal,
        custoTotal: resumoProdutos.custoTotal
      });
    } else {
      onTotaisReferenciaCalculados({
        precoAvulsoTotal: resumoServicos.precoAvulsoTotal,
        custoTotal: resumoServicos.custoTotal
      });
    }
  }, [
    ehCombo,
    tipoItem,
    itens.length,
    resumoProdutos.precoAvulsoTotal,
    resumoProdutos.custoTotal,
    resumoServicos.precoAvulsoTotal,
    resumoServicos.custoTotal,
    onTotaisReferenciaCalculados
  ]);

  useEffect(() => {
    if (ehCombo && tipoItem === 'produto' && onEstoqueVirtualCalculado && catalogoFilhos.length > 0) {
      onEstoqueVirtualCalculado(resumoProdutos.estoqueVirtual);
    }
  }, [ehCombo, tipoItem, resumoProdutos.estoqueVirtual, catalogoFilhos.length, onEstoqueVirtualCalculado]);

  useEffect(() => {
    if (ehCombo && tipoItem === 'servico' && onDuracaoTotalCalculada && resumoServicos.duracaoTotal > 0) {
      onDuracaoTotalCalculada(resumoServicos.duracaoTotal);
    }
  }, [ehCombo, tipoItem, resumoServicos.duracaoTotal, onDuracaoTotalCalculada]);

  const handleAdicionarItem = () => {
    if (!produtoSelecionado) return;

    if (tipoItem === 'produto') {
      const temVars = Boolean(produtoSelecionado.tem_variacoes && (produtoSelecionado.variacoes?.length || 0) > 0);
      const variacaoIdAlvo = temVars
        ? variacaoSelecionadaId || produtoSelecionado.variacoes![0].id
        : null;
      const qtd = Math.max(0.001, Number(String(quantidadeAdicao).replace(',', '.')) || 1);

      const idxExistente = itens.findIndex(
        (it) =>
          it.produto_filho_id === produtoSelecionado.id &&
          (it.variacao_filho_id || null) === (variacaoIdAlvo || null)
      );

      if (idxExistente >= 0) {
        const copia = [...itens];
        copia[idxExistente] = {
          ...copia[idxExistente],
          quantidade: Number((Number(copia[idxExistente].quantidade) + qtd).toFixed(3))
        };
        onChangeItens(copia);
      } else {
        onChangeItens([
          ...itens,
          {
            produto_filho_id: produtoSelecionado.id,
            variacao_filho_id: variacaoIdAlvo,
            quantidade: qtd,
            ordem: itens.length + 1,
            offset_minutos: 0,
            duracao_override_minutos: null
          }
        ]);
      }

      setQuantidadeAdicao('1');
      return;
    }

  // Serviço: herda dias_antecedencia_padrao do filho e recalcula offset dentro do mesmo dia
    const diasAntecedenciaHerdado = Math.max(
      0,
      Math.round(Number(produtoSelecionado.dias_antecedencia_padrao || 0))
    );
    const novaLista = recalcularOffsetsPorDia(
      [
        ...itens,
        {
          produto_filho_id: produtoSelecionado.id,
          variacao_filho_id: null,
          quantidade: 1,
          ordem: itens.length + 1,
          offset_minutos: 0,
          duracao_override_minutos: null,
          dias_antecedencia: diasAntecedenciaHerdado
        }
      ],
      mapaProdutosFilho,
      { diasAlteradosIndice: itens.length }
    );
    onChangeItens(novaLista);
    setFilhoSelecionadoId('');
  };

  const handleRemoverItem = (index: number) => {
    const filtrados = itens
      .filter((_, i) => i !== index)
      .map((item, idx) => ({ ...item, ordem: idx + 1 }));
    onChangeItens(
      tipoItem === 'servico' ? recalcularOffsetsPorDia(filtrados, mapaProdutosFilho) : filtrados
    );
  };

  const handleMoverItem = (index: number, direcao: -1 | 1) => {
    const destino = index + direcao;
    if (destino < 0 || destino >= itens.length) return;
    const copia = [...itens];
    const [removido] = copia.splice(index, 1);
    copia.splice(destino, 0, removido);
    const reordenados = copia.map((item, idx) => ({ ...item, ordem: idx + 1 }));
    onChangeItens(
      tipoItem === 'servico' ? recalcularOffsetsPorDia(reordenados, mapaProdutosFilho) : reordenados
    );
  };

  const handleAtualizarItem = (index: number, patch: Partial<ItemComboInput>) => {
    const copia = [...itens];
    copia[index] = { ...copia[index], ...patch };
    if (
      tipoItem === 'servico' &&
      (patch.dias_antecedencia !== undefined || patch.duracao_override_minutos !== undefined)
    ) {
      onChangeItens(
        recalcularOffsetsPorDia(copia, mapaProdutosFilho, {
          diasAlteradosIndice: patch.dias_antecedencia !== undefined ? index : undefined
        })
      );
      return;
    }
    onChangeItens(copia);
  };

  const handleVincularJuntoCom = (idx: number, anchorIdx: number) => {
    onChangeItens(
      recalcularOffsetsPorDia(itens, mapaProdutosFilho, {
        vincularPar: { idx, anchorIdx }
      })
    );
    setDropdownJuntoComIdx(null);
  };

  const handleDesvincularJuntoCom = (idx: number) => {
    onChangeItens(
      recalcularOffsetsPorDia(itens, mapaProdutosFilho, {
        desvincularIndice: idx
      })
    );
  };

  // Autocorreção defensiva caso um combo carregue com primeiro item de algum dia com offset > 0
  useEffect(() => {
    if (tipoItem !== 'servico' || !ehCombo || carregandoCatalogo || itens.length === 0 || mapaProdutosFilho.size === 0) {
      return;
    }
    const diasVistos = new Set<number>();
    let precisaNormalizar = false;
    for (const item of itens) {
      const d = Math.max(0, Math.round(Number(item.dias_antecedencia) || 0));
      if (!diasVistos.has(d)) {
        diasVistos.add(d);
        if (Number(item.offset_minutos || 0) > 0) {
          precisaNormalizar = true;
          break;
        }
      }
    }
    if (precisaNormalizar) {
      onChangeItens(recalcularOffsetsPorDia(itens, mapaProdutosFilho));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipoItem, ehCombo, carregandoCatalogo, itens, mapaProdutosFilho]);

  return (
    <div className="rounded-2xl border border-slate-300 bg-white p-4 space-y-4 shadow-xs text-black">
      {/* Cabeçalho com Switch Principal */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
            {tipoItem === 'servico' ? (
              <Layers className="w-4 h-4 text-black" />
            ) : (
              <PackageCheck className="w-4 h-4 text-black" />
            )}
          </div>
          <div>
            <h4 className="text-sm font-bold text-black">
              {tipoItem === 'servico'
                ? 'Este serviço é um Combo / Pacote de Serviços'
                : 'Este item é um Kit / Combo de Produtos'}
            </h4>
            <p className="text-xs text-slate-600 mt-0.5">
              {tipoItem === 'servico'
                ? 'Selecione serviços já cadastrados na loja; a duração e os profissionais habilitados serão herdados automaticamente.'
                : 'Agrupe produtos ativos da loja para vender junto com baixa automática proporcional no estoque dos componentes.'}
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0 bg-slate-100 border border-slate-300 px-3 py-2 rounded-xl">
          <input
            type="checkbox"
            checked={ehCombo}
            onChange={(e) => onChangeEhCombo(e.target.checked)}
            className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-400 cursor-pointer"
          />
          <span className="text-xs font-bold text-black">
            {ehCombo ? 'Ativo como Kit / Combo' : 'Ativar Kit / Combo'}
          </span>
        </label>
      </div>

      {/* Corpo do Construtor quando ativo */}
      {ehCombo && (
        <div className="space-y-4 pt-3 border-t border-slate-200">
          {/* Barra de Busca + Adição de Item/Serviço Filho */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-black uppercase tracking-wider">
                {tipoItem === 'servico'
                  ? 'Adicionar Serviço do Catálogo ao Combo'
                  : 'Adicionar Produto ao Kit'}
              </span>
              <button
                type="button"
                onClick={() => void carregarCatalogo()}
                disabled={carregandoCatalogo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${carregandoCatalogo ? 'animate-spin' : ''}`} />
                <span>Atualizar lista</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
              <div className="md:col-span-4">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Categoria</label>
                <select
                  value={categoriaFiltroId}
                  onChange={(e) => {
                    setCategoriaFiltroId(e.target.value);
                    setFilhoSelecionadoId('');
                    setVariacaoSelecionadaId('');
                  }}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-black focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  <option value="">
                    Todas as categorias ({catalogoFilhos.length})
                  </option>
                  {opcoesCategoriaFiltro.map((op) => (
                    <option key={op.id} value={op.id}>
                      {op.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className={tipoItem === 'produto' ? 'md:col-span-4' : 'md:col-span-6'}>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {tipoItem === 'servico' ? 'Serviço cadastrado' : 'Produto cadastrado'}
                </label>
                <select
                  value={filhoSelecionadoId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFilhoSelecionadoId(id);
                    const p = mapaProdutosFilho.get(id);
                    if (p?.tem_variacoes && p.variacoes && p.variacoes.length > 0) {
                      setVariacaoSelecionadaId(p.variacoes[0].id);
                    } else {
                      setVariacaoSelecionadaId('');
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-black focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  <option value="">
                    {carregandoCatalogo
                      ? 'Carregando catálogo...'
                      : `Selecione um ${tipoItem === 'servico' ? 'serviço' : 'produto'} (${catalogoFiltrado.length})`}
                  </option>
                  {catalogoFiltrado.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}{p.exclusivo_combo ? ' [Exclusivo Combo]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {tipoItem === 'produto' && (
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Qtd no Kit</label>
                  <input
                    type="number"
                    min="0.001"
                    step="1"
                    value={quantidadeAdicao}
                    onChange={(e) => setQuantidadeAdicao(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-black focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              )}

              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={!produtoSelecionado}
                  onClick={handleAdicionarItem}
                  className="w-full h-9 px-3 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar</span>
                </button>
              </div>
            </div>

            {/* Seletor de Variação quando Produto Filho tiver Grade */}
            {tipoItem === 'produto' &&
              produtoSelecionado?.tem_variacoes &&
              (produtoSelecionado.variacoes?.length || 0) > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Variação específica do componente
                  </label>
                  <select
                    value={variacaoSelecionadaId}
                    onChange={(e) => setVariacaoSelecionadaId(e.target.value)}
                    className="w-full sm:w-auto min-w-[240px] h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-black focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  >
                    {produtoSelecionado.variacoes!.map((v) => {
                      const label = v.combinacao_nome || `${v.valor_variacao_1}${v.valor_variacao_2 ? ` / ${v.valor_variacao_2}` : ''}`;
                      return (
                        <option key={v.id} value={v.id}>
                          {label} — Est: {Number(v.quantidade_estoque || 0)} | R$ {Number(v.preco_venda_varejo || produtoSelecionado.preco_venda_varejo || 0).toFixed(2)}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
          </div>

          {/* LISTA DE ITENS ADICIONADOS */}
          {itens.length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-600">
              {tipoItem === 'servico'
                ? 'Nenhum serviço adicionado ainda. Escolha acima os serviços que formam este combo (ex: Cabelo, Maquiagem, Manicure).'
                : 'Nenhum produto adicionado ainda. Escolha acima os produtos que compõem este kit.'}
            </div>
          ) : tipoItem === 'produto' ? (
            /* MODO PRODUTO: Tabela de Componentes, Estoque Virtual e Custo */
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-black font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">Componente</th>
                      <th className="py-2 px-2 text-center">Est. Atual</th>
                      <th className="py-2 px-2 text-right">Custo Un.</th>
                      <th className="py-2 px-2 text-right">Avulso Un.</th>
                      <th className="py-2 px-2 text-center w-24">Qtd no Kit</th>
                      <th className="py-2 px-2 text-center">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {itens.map((item, idx) => {
                      const prod = mapaProdutosFilho.get(item.produto_filho_id);
                      const variacao = item.variacao_filho_id
                        ? mapaVariacoesFilho.get(item.variacao_filho_id)
                        : undefined;
                      const varLabel = variacao
                        ? variacao.combinacao_nome || `${variacao.valor_variacao_1}${variacao.valor_variacao_2 ? ` / ${variacao.valor_variacao_2}` : ''}`
                        : null;
                      const estoqueFilho = variacao
                        ? Number(variacao.quantidade_estoque || 0)
                        : Number(prod?.quantidade_estoque || 0);
                      const custoUn = Number(prod?.preco_custo || 0);
                      const vendaUn = variacao
                        ? Number(variacao.preco_venda_varejo || prod?.preco_venda_varejo || 0)
                        : Number(prod?.preco_venda_varejo || 0);

                      return (
                        <tr
                          key={`${item.produto_filho_id}_${item.variacao_filho_id || 'padrao'}_${idx}`}
                          id={`combo-item-card-${item.produto_filho_id}`}
                          className={
                            itemDestacadoId === item.produto_filho_id
                              ? 'bg-emerald-50 ring-2 ring-inset ring-emerald-400 transition-all'
                              : 'transition-all'
                          }
                        >
                          <td className="py-2 px-3">
                            <span className="font-bold text-black block">{prod?.nome || 'Produto removido'}</span>
                            {varLabel && (
                              <span className="text-[11px] font-semibold text-slate-600">{varLabel}</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-center font-bold text-black">
                            {estoqueFilho}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-700">R$ {custoUn.toFixed(2)}</td>
                          <td className="py-2 px-2 text-right font-semibold text-black">R$ {vendaUn.toFixed(2)}</td>
                          <td className="py-2 px-2 text-center">
                            <input
                              type="number"
                              min="0.001"
                              step="1"
                              value={item.quantidade}
                              onChange={(e) =>
                                handleAtualizarItem(idx, {
                                  quantidade: Math.max(0.001, Number(e.target.value) || 1)
                                })
                              }
                              className="w-20 h-8 px-2 rounded-lg border border-slate-300 bg-white text-center font-bold text-black"
                            />
                          </td>
                          <td className="py-2 px-2 text-center">
                            <div className="inline-flex items-center gap-1">
                              {onEditarItemFilho && (
                                <button
                                  type="button"
                                  onClick={() => onEditarItemFilho(item.produto_filho_id)}
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 cursor-pointer"
                                  title="Editar este serviço/produto"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoverItem(idx)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-black border border-slate-300 cursor-pointer"
                                title="Remover componente"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Resumo Automático do Kit de Produtos */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600 block">Custo Total do Kit</span>
                    <span className="text-sm font-black text-black">R$ {resumoProdutos.custoTotal.toFixed(2)}</span>
                  </div>
                  {onAplicarCustoCalculado && (
                    <button
                      type="button"
                      onClick={() => onAplicarCustoCalculado(resumoProdutos.custoTotal)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 text-black border border-slate-300 cursor-pointer"
                    >
                      Aplicar Custo
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-600 block">Soma Preço Avulso</span>
                    <span className="text-sm font-black text-black">R$ {resumoProdutos.precoAvulsoTotal.toFixed(2)}</span>
                  </div>
                  {(onAplicarPrecoSugerido || onAplicarCustoCalculado) && (
                    <button
                      type="button"
                      onClick={() => {
                        onAplicarPrecoSugerido?.(resumoProdutos.precoAvulsoTotal);
                        onAplicarCustoCalculado?.(resumoProdutos.custoTotal);
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 cursor-pointer whitespace-nowrap"
                    >
                      Usar Ref.
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold text-slate-700 block">Estoque Virtual do Kit</span>
                    <span className="text-sm font-black text-black">{resumoProdutos.estoqueVirtual} kit(s)</span>
                  </div>
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                </div>
              </div>
            </div>
          ) : (
            /* MODO SERVIÇO: Etapas com Sequenciamento e Herança Automática de Profissionais */
            <div className="space-y-3">
              {resumoServicos.servicosSemProfissional.length > 0 && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs text-black space-y-1.5">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      Há serviço(s) no combo sem colaboradores habilitados. O agendamento cairá para a Gerência/Owner até vincular:
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pl-6">
                    {resumoServicos.servicosSemProfissional.map((s) => (
                      <a
                        key={s.id}
                        href={`/products/edit/${s.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-400 font-bold text-[11px] text-black hover:bg-amber-100"
                      >
                        <span>Vincular colaboradores em &ldquo;{s.nome}&rdquo;</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {itens.map((item, idx) => {
                  const prod = mapaProdutosFilho.get(item.produto_filho_id);
                  const duracaoPadraoFilho = prod?.duracao_estimada_minutos
                    ? Number(prod.duracao_estimada_minutos)
                    : 30;
                  const duracaoEfetiva = item.duracao_override_minutos ?? duracaoPadraoFilho;
                  const profsHerdados = profissionaisPorServicoId[item.produto_filho_id] || [];

                  const diasAntEtapa = Math.max(0, Math.round(Number(item.dias_antecedencia) || 0));
                  const anteriorMesmoDia = [...itens.slice(0, idx)]
                    .reverse()
                    .find((ant) => Math.max(0, Math.round(Number(ant.dias_antecedencia) || 0)) === diasAntEtapa);
                  const anteriorOffsetFim = anteriorMesmoDia
                    ? (() => {
                        const prodAnt = mapaProdutosFilho.get(anteriorMesmoDia.produto_filho_id);
                        const durAnt =
                          anteriorMesmoDia.duracao_override_minutos ??
                          (prodAnt?.duracao_estimada_minutos ? Number(prodAnt.duracao_estimada_minutos) : 30);
                        return Math.max(0, Number(anteriorMesmoDia.offset_minutos || 0)) + Math.max(5, durAnt);
                      })()
                    : 0;

                  const servicosMesmoDia = itens
                    .map((outro, outroIdx) => ({ outro, outroIdx }))
                    .filter(
                      ({ outro, outroIdx }) =>
                        outroIdx !== idx &&
                        Math.max(0, Math.round(Number(outro.dias_antecedencia) || 0)) === diasAntEtapa
                    );
                  const ancoraJuntoCom = servicosMesmoDia.find(
                    ({ outro, outroIdx }) =>
                      outroIdx < idx &&
                      Number(outro.offset_minutos || 0) === Number(item.offset_minutos || 0)
                  );
                  const ancoraJuntoComNome = ancoraJuntoCom
                    ? mapaProdutosFilho.get(ancoraJuntoCom.outro.produto_filho_id)?.nome || 'Serviço'
                    : null;

                  return (
                    <div
                      key={`${item.produto_filho_id}_${idx}`}
                      id={`combo-item-card-${item.produto_filho_id}`}
                      className={`p-3.5 sm:p-4 rounded-xl border bg-slate-50/70 dark:bg-slate-900/50 space-y-3 transition-all ${
                        itemDestacadoId === item.produto_filho_id
                          ? 'ring-2 ring-emerald-400 border-emerald-400'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-950 dark:text-white text-xs font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base font-bold text-slate-950 dark:text-white truncate">
                                {prod?.nome || 'Serviço'}
                              </span>
                              <div
                                className="relative"
                                ref={dropdownDiaAbertoIdx === idx ? dropdownDiaRef : null}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (dropdownDiaAbertoIdx === idx) {
                                      setDropdownDiaAbertoIdx(null);
                                    } else {
                                      setDiasCustomInput(String(diasAntEtapa));
                                      setDropdownDiaAbertoIdx(idx);
                                    }
                                  }}
                                  className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-600 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer transition"
                                  title="Alterar dia de execução / antecedência desta etapa"
                                >
                                  <span>
                                    {diasAntEtapa === 0
                                      ? 'Dia do evento (0d)'
                                      : diasAntEtapa === 1
                                        ? '1 dia antes (-1d)'
                                        : `${diasAntEtapa} dias antes (-${diasAntEtapa}d)`}
                                  </span>
                                  <ChevronDown className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300 shrink-0" />
                                </button>

                                {dropdownDiaAbertoIdx === idx && (
                                  <div className="absolute left-0 top-full mt-1.5 w-64 bg-white border border-slate-200 shadow-lg rounded-xl z-30 p-2 space-y-1.5 text-black">
                                    <div className="space-y-1">
                                      {[
                                        { dias: 0, label: 'Dia do evento (0d)' },
                                        { dias: 1, label: '1 dia antes (-1d)' },
                                        { dias: 7, label: '7 dias antes (-7d)' }
                                      ].map((op) => (
                                        <button
                                          key={op.dias}
                                          type="button"
                                          onClick={() => {
                                            handleAtualizarItem(idx, { dias_antecedencia: op.dias });
                                            setDropdownDiaAbertoIdx(null);
                                          }}
                                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center justify-between cursor-pointer transition ${
                                            diasAntEtapa === op.dias
                                              ? 'bg-slate-800 text-white'
                                              : 'hover:bg-slate-100 text-black'
                                          }`}
                                        >
                                          <span>{op.label}</span>
                                          {diasAntEtapa === op.dias && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                        </button>
                                      ))}
                                    </div>

                                    <div className="pt-1.5 border-t border-slate-200 space-y-1.5">
                                      <label className="block text-[11px] font-bold text-slate-700">
                                        Outra antecedência (dias antes)
                                      </label>
                                      <div className="flex items-center gap-1.5">
                                        <input
                                          type="number"
                                          min="0"
                                          max="365"
                                          value={diasCustomInput}
                                          onChange={(e) => setDiasCustomInput(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              const val = Math.max(0, Math.min(365, Math.round(Number(diasCustomInput) || 0)));
                                              handleAtualizarItem(idx, { dias_antecedencia: val });
                                              setDropdownDiaAbertoIdx(null);
                                            }
                                          }}
                                          className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-black"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const val = Math.max(0, Math.min(365, Math.round(Number(diasCustomInput) || 0)));
                                            handleAtualizarItem(idx, { dias_antecedencia: val });
                                            setDropdownDiaAbertoIdx(null);
                                          }}
                                          className="h-8 px-3 rounded-lg bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold cursor-pointer shrink-0 transition"
                                        >
                                          Aplicar
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className="text-sm font-medium text-slate-800 dark:text-slate-200 block mt-0.5">
                              Janela relativa: {formatarRelogioOffset(item.offset_minutos)} –{' '}
                              {formatarRelogioOffset(Number(item.offset_minutos || 0) + duracaoEfetiva)} • Avulso: R${' '}
                              {Number(prod?.preco_venda_varejo || 0).toFixed(2)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoverItem(idx, -1)}
                            className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 cursor-pointer disabled:opacity-40"
                            title="Mover para cima"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === itens.length - 1}
                            onClick={() => handleMoverItem(idx, 1)}
                            className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 cursor-pointer disabled:opacity-40"
                            title="Mover para baixo"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {onEditarItemFilho && (
                            <button
                              type="button"
                              onClick={() => onEditarItemFilho(item.produto_filho_id)}
                              className="p-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 cursor-pointer"
                              title="Editar este serviço/produto"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoverItem(idx)}
                            className="p-1.5 rounded-lg bg-white hover:bg-rose-100 text-slate-900 border border-slate-300 cursor-pointer"
                            title="Remover serviço do combo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Profissionais Habilitados Automaticamente */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          <Users className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                          Profissionais habilitados ({profsHerdados.length}):
                        </span>
                        {profsHerdados.length > 0 ? (
                          profsHerdados.map((p) => (
                            <span
                              key={p.id}
                              className="px-2.5 py-1 rounded-full text-xs sm:text-sm font-semibold bg-white text-slate-900 border border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600"
                            >
                              {p.nome_completo || p.nome}
                            </span>
                          ))
                        ) : (
                          <span className="px-2.5 py-1 rounded-full text-xs sm:text-sm font-medium bg-amber-100 text-amber-900 border border-amber-300">
                            Nenhum profissional habilitado
                          </span>
                        )}
                      </div>

                      {/* Controles de Início (Offset), Duração e Vínculo "Junto com" */}
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                          <div className="sm:col-span-8">
                            <label className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">
                              Início após (min)
                            </label>
                            <div className="flex items-center gap-2 flex-wrap">
                              <input
                                type="number"
                                min="0"
                                step="5"
                                value={item.offset_minutos}
                                onChange={(e) =>
                                  handleAtualizarItem(idx, {
                                    offset_minutos: Math.max(0, Number(e.target.value) || 0)
                                  })
                                }
                                className="w-24 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base font-bold text-slate-950 dark:text-white"
                              />
                              {Boolean(anteriorMesmoDia) && (
                                <button
                                  type="button"
                                  onClick={() => handleAtualizarItem(idx, { offset_minutos: anteriorOffsetFim })}
                                  className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold border cursor-pointer transition ${
                                    item.offset_minutos === anteriorOffsetFim
                                      ? 'bg-slate-800 border-slate-800 text-white dark:bg-slate-200 dark:border-slate-200 dark:text-slate-900'
                                      : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-100'
                                  }`}
                                >
                                  Após anterior ({anteriorOffsetFim}m)
                                </button>
                              )}

                              {servicosMesmoDia.length > 0 && (
                                <>
                                  {ancoraJuntoCom && (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-950 border border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-700 text-xs sm:text-sm font-semibold">
                                      <Link2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                                      <span>
                                        Junto com: #{ancoraJuntoCom.outroIdx + 1} {ancoraJuntoComNome}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleDesvincularJuntoCom(idx)}
                                        className="p-0.5 rounded hover:bg-emerald-200/70 dark:hover:bg-emerald-800/60 text-emerald-900 dark:text-emerald-200 cursor-pointer transition"
                                        title="Desvincular e voltar ao sequenciamento normal"
                                        aria-label="Desvincular execução simultânea"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </span>
                                  )}

                                  <div
                                    className="relative"
                                    ref={dropdownJuntoComIdx === idx ? dropdownJuntoComRef : null}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDropdownJuntoComIdx((prev) => (prev === idx ? null : idx))
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 cursor-pointer transition"
                                      title="Escolher outro serviço do mesmo dia para executar simultaneamente"
                                    >
                                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                                      <span>Junto com</span>
                                    </button>

                                    {dropdownJuntoComIdx === idx && (
                                      <div className="absolute left-0 top-full mt-1.5 w-72 sm:w-80 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-xl rounded-xl z-40 p-2 space-y-1">
                                        <span className="block px-2 py-1 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                                          Executar no mesmo horário de:
                                        </span>
                                        {servicosMesmoDia.map(({ outro, outroIdx }) => {
                                          const prodOutro = mapaProdutosFilho.get(outro.produto_filho_id);
                                          const durOutro =
                                            outro.duracao_override_minutos ??
                                            (prodOutro?.duracao_estimada_minutos
                                              ? Number(prodOutro.duracao_estimada_minutos)
                                              : 30);
                                          const mesmoOffset =
                                            Number(outro.offset_minutos || 0) ===
                                            Number(item.offset_minutos || 0);
                                          return (
                                            <button
                                              key={`${outro.produto_filho_id}_${outroIdx}`}
                                              type="button"
                                              onClick={() => handleVincularJuntoCom(idx, outroIdx)}
                                              className={`w-full text-left px-2.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
                                                mesmoOffset
                                                  ? 'bg-emerald-50 text-emerald-950 border border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-700'
                                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
                                              }`}
                                            >
                                              <span className="truncate">
                                                #{outroIdx + 1} {prodOutro?.nome || 'Serviço'} ({durOutro} min)
                                              </span>
                                              {mesmoOffset && (
                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                              )}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="sm:col-span-4">
                            <label className="block text-sm font-bold text-slate-900 dark:text-slate-100 mb-1">
                              Duração (min)
                            </label>
                            <input
                              type="number"
                              min="5"
                              step="5"
                              value={duracaoEfetiva}
                              onChange={(e) => {
                                const val = Math.max(5, Number(e.target.value) || 5);
                                handleAtualizarItem(idx, {
                                  duracao_override_minutos: val === duracaoPadraoFilho ? null : val
                                });
                              }}
                              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base font-bold text-slate-950 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Linha do Tempo Visual Agrupada por Dia + Duração Total + Soma Avulsa */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-black">
                    <Clock className="w-4 h-4 text-slate-700" />
                    <span>
                      Duração Total Geral: {resumoServicos.duracaoTotal} min (
                      {formatarDuracaoHorasMinutos(resumoServicos.duracaoTotal)})
                    </span>
                    {resumoServicos.diasResumo.length > 1 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 border border-slate-200 text-slate-800">
                        {resumoServicos.diasResumo.length} dias de cronograma
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-black">
                      Soma dos serviços avulsos: R$ {resumoServicos.precoAvulsoTotal.toFixed(2)}
                      {resumoServicos.custoTotal > 0 && (
                        <span className="ml-2 font-medium text-slate-700">
                          • Custo ref.: R$ {resumoServicos.custoTotal.toFixed(2)}
                        </span>
                      )}
                    </span>
                    {(onAplicarPrecoSugerido || onAplicarCustoCalculado) && (
                      <button
                        type="button"
                        onClick={() => {
                          onAplicarPrecoSugerido?.(resumoServicos.precoAvulsoTotal);
                          onAplicarCustoCalculado?.(resumoServicos.custoTotal);
                          if (resumoServicos.duracaoTotal > 0) {
                            onDuracaoTotalCalculada?.(resumoServicos.duracaoTotal);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 cursor-pointer whitespace-nowrap transition"
                      >
                        Usar Referência
                      </button>
                    )}
                  </div>
                </div>

                {resumoServicos.diasResumo.length > 0 && (
                  <div className="space-y-2">
                    {resumoServicos.diasResumo.map((dia) => (
                      <div
                        key={dia.diasAntecedencia}
                        className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-black"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-black">{dia.rotuloDia}: </span>
                          <span className="font-medium text-slate-800">{dia.timelineDia}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {dia.duracaoDiaMinutos} min ({formatarDuracaoHorasMinutos(dia.duracaoDiaMinutos)})
                          </span>
                          {dia.excedeLimite && (
                            <span className="text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap">
                              Acima de {limiteHorasComboDia}h
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {resumoServicos.temDiaAcimaLimite && (
                  <p className="text-xs text-amber-800 flex items-center gap-1.5 pt-0.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>
                      Há dia(s) acima do limite automático de <strong>{limiteHorasComboDia}h/dia</strong> — o agendamento entrará como pré-agenda para confirmação da equipe.
                    </span>
                  </p>
                )}
              </div>

              {/* Política de Escalonamento para Gerência */}
              {onChangePermiteEscalonamentoGerencia && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={permiteEscalonamentoGerencia}
                    onChange={(e) => onChangePermiteEscalonamentoGerencia(e.target.checked)}
                    className="mt-0.5 rounded text-emerald-500 focus:ring-emerald-400 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-black block">
                      Permitir agendamento sob análise da Gerência/Owner quando faltar profissional na equipe
                    </span>
                    <span className="text-[11px] text-slate-600 block">
                      O cliente solicita o horário no Catálogo Online e o pedido entra na fila gerencial para encaixe manual da equipe.
                    </span>
                  </div>
                </label>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
