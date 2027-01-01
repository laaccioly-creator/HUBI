import React, { useEffect, useMemo, useState } from 'react';
import {
  Package,
  X,
  Tag,
  Barcode,
  Layers,
  AlertTriangle,
  FileText,
  Star,
  Eye,
  EyeOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { Produto, VariacaoProduto } from '../types';
import { useTheme } from '../contexts/ThemeContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { DescricaoFormatadaProduto } from './DescricaoFormatadaProduto';
import { extrairChipsNivel, normalizarChaveVariacao } from '../utils/variacoesMatriz';
import { detectarEixoCor } from '../utils/catalogoExpandirCores';

interface ModalDetalhesProdutoProps {
  isOpen: boolean;
  onClose: () => void;
  produto: Produto | null;
  apenasGrade?: boolean;
  breadcrumbCaminho?: string;
}

const ORDEM_TAMANHOS_INTERNA: Record<string, number> = {
  RN: 0,
  PP: 1,
  XS: 1,
  P: 2,
  S: 2,
  M: 3,
  G: 4,
  L: 4,
  GG: 5,
  XL: 5,
  XG: 6,
  XGG: 7,
  EG: 8,
  EGG: 9,
  XXL: 9,
  XXG: 10,
  XXGG: 11,
  G1: 12,
  G2: 13,
  G3: 14,
  G4: 15,
  U: 16,
  UNICO: 16
};

const obterPesoOrdenacaoEixo = (valor: string): { tipo: 'tamanho' | 'numero' | 'outro'; peso: number } => {
  const norm = (valor || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, '');

  if (Object.prototype.hasOwnProperty.call(ORDEM_TAMANHOS_INTERNA, norm)) {
    return { tipo: 'tamanho', peso: ORDEM_TAMANHOS_INTERNA[norm] };
  }

  if (/^\d+(?:[.,]\d+)?$/.test(norm)) {
    const num = Number(norm.replace(',', '.'));
    if (!Number.isNaN(num)) {
      return { tipo: 'numero', peso: num };
    }
  }

  return { tipo: 'outro', peso: Number.POSITIVE_INFINITY };
};

const ordenarOpcoesEixo = (valores: string[]): string[] => {
  const possuiTamanho = valores.some((v) => obterPesoOrdenacaoEixo(v).tipo !== 'outro');
  if (!possuiTamanho) return [...valores];

  return [...valores].sort((a, b) => {
    const pA = obterPesoOrdenacaoEixo(a);
    const pB = obterPesoOrdenacaoEixo(b);
    if (pA.tipo === pB.tipo) {
      return pA.peso === pB.peso ? 0 : pA.peso - pB.peso;
    }
    if (pA.tipo === 'tamanho' && pB.tipo === 'numero') return -1;
    if (pA.tipo === 'numero' && pB.tipo === 'tamanho') return 1;
    if (pA.tipo !== 'outro' && pB.tipo === 'outro') return -1;
    if (pA.tipo === 'outro' && pB.tipo !== 'outro') return 1;
    return 0;
  });
};

const obterFotosDaVariacao = (v?: VariacaoProduto | null): string[] => {
  if (!v) return [];
  const brutas =
    Array.isArray(v.imagens_urls) && v.imagens_urls.length > 0
      ? v.imagens_urls
      : v.imagem_url
      ? [v.imagem_url]
      : [];
  return Array.from(new Set(brutas.map((u) => String(u || '').trim()).filter(Boolean)));
};

export const ModalDetalhesProduto: React.FC<ModalDetalhesProdutoProps> = ({
  isOpen,
  onClose,
  produto,
  apenasGrade = false,
  breadcrumbCaminho
}) => {
  const { tema } = useTheme();
  const isDark = tema === 'dark';

  const [fotoIdx, setFotoIdx] = useState<number>(0);
  const [eixo1Selecionado, setEixo1Selecionado] = useState<string>('');
  const [eixo2Selecionado, setEixo2Selecionado] = useState<string>('');
  const [variacaoSelecionada, setVariacaoSelecionada] = useState<VariacaoProduto | null>(null);
  const [modalDescricaoAberto, setModalDescricaoAberto] = useState<boolean>(false);

  useRegisterOverlay(
    isOpen && Boolean(produto),
    onClose,
    apenasGrade ? 'modal-detalhes-grade-produto' : 'modal-detalhes-produto',
    'modal'
  );
  useRegisterOverlay(
    Boolean(isOpen && produto && !apenasGrade && modalDescricaoAberto),
    () => setModalDescricaoAberto(false),
    'modal-detalhes-produto-descricao',
    'modal'
  );

  const variacoesLista = useMemo(() => {
    if (!produto?.tem_variacoes || !Array.isArray(produto.variacoes) || produto.variacoes.length === 0) {
      return [];
    }
    const ativas = produto.variacoes.filter((v) => v.ativo !== false);
    const base = ativas.length > 0 ? ativas : produto.variacoes;
    return [...base].sort((a, b) => {
      const p1A = obterPesoOrdenacaoEixo(a.valor_variacao_1 || '');
      const p1B = obterPesoOrdenacaoEixo(b.valor_variacao_1 || '');
      if (p1A.peso !== p1B.peso) return p1A.peso - p1B.peso;
      const p2A = obterPesoOrdenacaoEixo(a.valor_variacao_2 || '');
      const p2B = obterPesoOrdenacaoEixo(b.valor_variacao_2 || '');
      if (p2A.peso !== p2B.peso) return p2A.peso - p2B.peso;
      return 0;
    });
  }, [produto]);

  const temVariacoes = variacoesLista.length > 0;

  const temDoisNiveis = useMemo(() => {
    if (!produto || variacoesLista.length === 0) return false;
    return Boolean(
      (produto.rotulo_variacao_2 && produto.rotulo_variacao_2.trim()) ||
        variacoesLista.some((v) => (v.valor_variacao_2 || '').trim().length > 0)
    );
  }, [produto, variacoesLista]);

  const opcoesEixo1 = useMemo(
    () => ordenarOpcoesEixo(extrairChipsNivel(variacoesLista.map((v) => v.valor_variacao_1))),
    [variacoesLista]
  );

  const opcoesEixo2 = useMemo(
    () => ordenarOpcoesEixo(extrairChipsNivel(variacoesLista.map((v) => v.valor_variacao_2))),
    [variacoesLista]
  );

  const eixoCorDetectado = useMemo(
    () => (produto ? detectarEixoCor(produto, variacoesLista) : null),
    [produto, variacoesLista]
  );

  const fotosProdutoGeral = useMemo(
    () => Array.from(new Set((produto?.fotos_urls || []).map((u) => String(u || '').trim()).filter(Boolean))),
    [produto]
  );

  const obterFotosPorValorEixo = (valor: string, eixo: 1 | 2): string[] => {
    const chave = normalizarChaveVariacao(valor);
    if (!chave) return [];
    for (const v of variacoesLista) {
      const valVar = eixo === 2 ? v.valor_variacao_2 : v.valor_variacao_1;
      if (normalizarChaveVariacao(valVar || '') === chave) {
        const imgs = obterFotosDaVariacao(v);
        if (imgs.length > 0) return imgs;
      }
    }
    return [];
  };

  const fotos = useMemo(() => {
    if (temVariacoes && variacaoSelecionada) {
      const fotosVar = obterFotosDaVariacao(variacaoSelecionada);
      if (fotosVar.length > 0) return fotosVar;
    }
    if (temDoisNiveis) {
      if (eixoCorDetectado?.eixo === 1 && eixo1Selecionado) {
        const fotosEixo1 = obterFotosPorValorEixo(eixo1Selecionado, 1);
        if (fotosEixo1.length > 0) return fotosEixo1;
      }
      if (eixo2Selecionado) {
        const fotosEixo2 = obterFotosPorValorEixo(eixo2Selecionado, 2);
        if (fotosEixo2.length > 0) return fotosEixo2;
      }
    }
    return fotosProdutoGeral;
  }, [
    temVariacoes,
    variacaoSelecionada,
    temDoisNiveis,
    eixoCorDetectado?.eixo,
    eixo1Selecionado,
    eixo2Selecionado,
    variacoesLista,
    fotosProdutoGeral
  ]);

  useEffect(() => {
    if (!isOpen || !produto) return;
    setFotoIdx(0);
    setModalDescricaoAberto(false);

    if (variacoesLista.length > 0) {
      const primeiraDisponivel =
        variacoesLista.find((v) => Number(v.quantidade_estoque || 0) > 0) || variacoesLista[0];
      setVariacaoSelecionada(primeiraDisponivel);
      setEixo1Selecionado((primeiraDisponivel.valor_variacao_1 || '').trim());
      setEixo2Selecionado((primeiraDisponivel.valor_variacao_2 || '').trim());
    } else {
      setVariacaoSelecionada(null);
      setEixo1Selecionado('');
      setEixo2Selecionado('');
    }
  }, [isOpen, produto?.id, variacoesLista]);

  if (!isOpen || !produto) return null;

  const estoqueReal = temVariacoes
    ? variacoesLista.reduce((acc, v) => acc + Number(v.quantidade_estoque || 0), 0)
    : Number(produto.quantidade_estoque || 0);

  // MODO EXCLUSIVO DE DETALHAMENTO DE GRADE (ITEM 4)
  if (apenasGrade) {
    return (
      <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
        <div className={`rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-150 ${
          isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
        }`}>
          {/* Header */}
          <div className={`p-4 sm:px-6 border-b flex items-center justify-between ${
            isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'
          }`}>
            <div className="flex items-center gap-2.5">
              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center font-bold ${
                isDark ? 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30' : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}>
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className={`font-black text-sm sm:text-base line-clamp-1 ${isDark ? 'text-white' : 'text-black'}`}>{produto.nome}</h3>
                <span className={`text-[11px] font-bold ${isDark ? 'text-white' : 'text-black'}`}>Estoque por Variação / Grade</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
                isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700' : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Conteúdo com Tabela de Variações */}
          <div className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 ${isDark ? 'bg-[#08131A]' : 'bg-slate-100'}`}>
            {temVariacoes && produto.variacoes && produto.variacoes.length > 0 ? (
              <div className="space-y-2">
                {produto.variacoes.map((v) => {
                  const vEstoque = Number(v.quantidade_estoque || 0);
                  const rotulo1 = produto.rotulo_variacao_1 || 'Variação';
                  const rotulo2 = produto.rotulo_variacao_2;
                  const isBaixo = vEstoque <= Number(v.estoque_minimo_alerta || produto.estoque_minimo_alerta || 0);

                  return (
                    <div
                      key={v.id}
                      className={`p-3 rounded-xl border transition flex items-center justify-between gap-3 shadow-xs ${
                        isDark ? 'bg-[#000000] border-slate-700 text-white' : 'bg-white border-2 border-slate-300 text-black'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className={`font-bold text-xs block truncate ${isDark ? 'text-white' : 'text-black'}`}>
                          {rotulo1 ? <span className={`font-medium text-[11px] ${isDark ? 'text-white' : 'text-black'}`}>{rotulo1}: </span> : null}
                          {v.valor_variacao_1}
                          {v.valor_variacao_2 && (
                            <span>
                              {' '}• {rotulo2 ? <span className={`font-medium text-[11px] ${isDark ? 'text-white' : 'text-black'}`}>{rotulo2}: </span> : null}{v.valor_variacao_2}
                            </span>
                          )}
                        </span>
                        <div className={`flex items-center gap-2 mt-0.5 text-[11px] font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                          {v.sku && <span className="font-mono">SKU: {v.sku}</span>}
                          {v.codigo_barras && <span>• Cód: {v.codigo_barras}</span>}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`text-xs font-mono font-black ${isDark ? 'text-white' : 'text-black'}`}>
                          R$ {Number(v.preco_venda_varejo || produto.preco_venda_varejo).toFixed(2)}
                        </span>
                        <span className={`px-2.5 py-1 rounded-xl font-mono font-bold text-xs border ${
                          vEstoque <= 0
                            ? isDark ? 'bg-rose-500/20 text-rose-300 border-rose-500/40' : 'bg-rose-100 text-rose-900 border-rose-300'
                            : isBaixo
                            ? isDark ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-amber-100 text-amber-900 border-amber-300'
                            : isDark ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                        }`}>
                          {vEstoque} {produto.tipo_unidade || 'un'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={`text-center py-8 text-xs font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                Este produto não possui variações/grade cadastradas.
              </div>
            )}
          </div>

          {/* Rodapé com Resumo Total */}
          <div className={`p-4 border-t flex items-center justify-between ${
            isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'
          }`}>
            <div className={`text-xs font-bold ${isDark ? 'text-white' : 'text-black'}`}>
              Total em Grade:{' '}
              <strong className={`font-black text-sm ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>{estoqueReal} {produto.tipo_unidade || 'un'}</strong>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`hubi-btn-neutral px-5 py-2.5 rounded-xl text-xs transition cursor-pointer active:scale-95 ${
                isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 font-bold' : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold shadow-sm'
              }`}
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // MODO COMPLETO (CONSULTA INTERNA AMPLA)
  const fotoIdxSeguro = fotoIdx < fotos.length ? fotoIdx : 0;
  const fotoAtiva = fotos[fotoIdxSeguro] || fotos[0] || '';
  const temMaisDeUmaFoto = fotos.length > 1;
  const unidade = (produto.unidade_medida || produto.tipo_unidade || 'un').trim() || 'un';

  const buscarVariacaoPorEixos = (v1: string, v2: string): VariacaoProduto | null => {
    const c1 = normalizarChaveVariacao(v1);
    const c2 = normalizarChaveVariacao(v2);
    return (
      variacoesLista.find(
        (v) =>
          normalizarChaveVariacao(v.valor_variacao_1 || '') === c1 &&
          normalizarChaveVariacao(v.valor_variacao_2 || '') === c2
      ) || null
    );
  };

  const obterFotoCapaPorEixo = (valor: string, eixo: 1 | 2): string => {
    const fotosEixo = obterFotosPorValorEixo(valor, eixo);
    return fotosEixo[0] || fotosProdutoGeral[0] || '';
  };

  const handleSelecionarEixo1 = (novoValor1: string) => {
    setEixo1Selecionado(novoValor1);
    if (temDoisNiveis) {
      const exata = buscarVariacaoPorEixos(novoValor1, eixo2Selecionado);
      if (exata) {
        setVariacaoSelecionada(exata);
        if (obterFotosDaVariacao(exata).length > 0) setFotoIdx(0);
      } else {
        const alternativa =
          variacoesLista.find(
            (v) => normalizarChaveVariacao(v.valor_variacao_1 || '') === normalizarChaveVariacao(novoValor1)
          ) || null;
        setVariacaoSelecionada(alternativa);
        if (alternativa?.valor_variacao_2) {
          setEixo2Selecionado(alternativa.valor_variacao_2);
        }
        setFotoIdx(0);
      }
    } else {
      const encontrada =
        variacoesLista.find(
          (v) => normalizarChaveVariacao(v.valor_variacao_1 || '') === normalizarChaveVariacao(novoValor1)
        ) || null;
      setVariacaoSelecionada(encontrada);
      setFotoIdx(0);
    }
  };

  const handleSelecionarEixo2 = (novoValor2: string) => {
    setEixo2Selecionado(novoValor2);
    setFotoIdx(0);
    const c2 = normalizarChaveVariacao(novoValor2);
    const exata = buscarVariacaoPorEixos(eixo1Selecionado, novoValor2);
    if (exata) {
      setVariacaoSelecionada(exata);
      return;
    }
    const primeiraNoEixo2 =
      variacoesLista.find((v) => normalizarChaveVariacao(v.valor_variacao_2 || '') === c2) || null;
    setVariacaoSelecionada(primeiraNoEixo2);
    if (primeiraNoEixo2?.valor_variacao_1) {
      setEixo1Selecionado(primeiraNoEixo2.valor_variacao_1);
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

  const breadcrumbTexto =
    (breadcrumbCaminho || '').trim() ||
    [
      produto.categoria?.nome || produto.categoria_nome,
      produto.subcategoria?.nome || produto.subcategoria_nome,
      produto.sub_subcategoria?.nome || produto.sub_subcategoria_nome
    ]
      .filter((s): s is string => Boolean(s && s.trim()))
      .join(' › ') ||
    'Geral';

  const skuExibicao = (variacaoSelecionada?.sku || produto.codigo_interno || '').trim();
  const eanExibicao = (variacaoSelecionada?.codigo_barras || produto.codigo_barras || '').trim();

  const precoVarejo = Number(
    variacaoSelecionada && Number(variacaoSelecionada.preco_venda_varejo) > 0
      ? variacaoSelecionada.preco_venda_varejo
      : produto.preco_venda_varejo || 0
  );
  const precoPromocional = Number(
    variacaoSelecionada?.preco_promocional && Number(variacaoSelecionada.preco_promocional) > 0
      ? variacaoSelecionada.preco_promocional
      : produto.promocao_ativa && produto.preco_promocional && Number(produto.preco_promocional) > 0
      ? produto.preco_promocional
      : 0
  );
  const temPromocao = precoPromocional > 0 && precoPromocional < precoVarejo;

  const precoAtacado = Number(
    variacaoSelecionada?.preco_venda_atacado && Number(variacaoSelecionada.preco_venda_atacado) > 0
      ? variacaoSelecionada.preco_venda_atacado
      : produto.preco_venda_atacado || 0
  );
  const precoAutoatacado = Number(
    variacaoSelecionada?.preco_venda_autoatacado && Number(variacaoSelecionada.preco_venda_autoatacado) > 0
      ? variacaoSelecionada.preco_venda_autoatacado
      : produto.preco_venda_autoatacado || 0
  );

  const estoqueVariacaoAtual = variacaoSelecionada
    ? Number(variacaoSelecionada.quantidade_estoque || 0)
    : Number(produto.quantidade_estoque || 0);
  const estoqueMinimoAtual = variacaoSelecionada
    ? Number(variacaoSelecionada.estoque_minimo_alerta ?? produto.estoque_minimo_alerta ?? 0)
    : Number(produto.estoque_minimo_alerta || 0);
  const estoqueZeradoAtual = estoqueVariacaoAtual <= 0;
  const estoqueBaixoAtual = !estoqueZeradoAtual && estoqueVariacaoAtual <= estoqueMinimoAtual;

  const rotuloEixo1 = (produto.rotulo_variacao_1 || 'Tamanho').trim();
  const rotuloEixo2 = (produto.rotulo_variacao_2 || 'Cor').trim();
  const combinacaoLabel = variacaoSelecionada
    ? [
        variacaoSelecionada.valor_variacao_1 ? `${rotuloEixo1}: ${variacaoSelecionada.valor_variacao_1}` : '',
        variacaoSelecionada.valor_variacao_2 ? `${rotuloEixo2}: ${variacaoSelecionada.valor_variacao_2}` : ''
      ]
        .filter(Boolean)
        .join(' • ')
    : '';

  const usaMiniatura1Eixo = !temDoisNiveis && variacoesLista.some((v) => obterFotosDaVariacao(v).length > 0);
  const descricaoLimpa = (produto.descricao || '').trim();
  const exibirBotaoVerMais = descricaoLimpa.length > 110 || descricaoLimpa.includes('\n');

  return (
    <>
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 z-50 animate-in fade-in"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`rounded-3xl max-w-6xl w-[95vw] max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-in zoom-in-95 duration-150 ${
            isDark
              ? 'bg-[#08131A] border border-slate-800 text-white'
              : 'bg-white border border-slate-200 text-black'
          }`}
        >
          {/* TOPO DO MODAL: Breadcrumb, Status, SKU/EAN dinâmicos e Fechar X neutro */}
          <div
            className={`px-4 sm:px-6 py-2.5 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-200 bg-white'
            }`}
          >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase border truncate max-w-full ${
                isDark
                  ? 'bg-slate-900 text-slate-200 border-slate-700'
                  : 'bg-slate-100 text-slate-900 border-slate-300'
              }`}
              title={breadcrumbTexto}
            >
              <Tag className={`w-3 h-3 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`} />
              <span className="truncate">{breadcrumbTexto}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black border shrink-0 ${
                produto.ativo !== false
                  ? isDark
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : isDark
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : 'bg-rose-50 text-rose-800 border-rose-300'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${produto.ativo !== false ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              {produto.ativo !== false ? 'Ativo' : 'Inativo'}
            </span>

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                produto.exibir_catalogo
                  ? isDark
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : isDark
                  ? 'bg-slate-900 text-slate-400 border-slate-700'
                  : 'bg-slate-100 text-slate-700 border-slate-300'
              }`}
            >
              {produto.exibir_catalogo ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              {produto.exibir_catalogo ? 'No Catálogo' : 'Oculto do Catálogo'}
            </span>

            {skuExibicao && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border shrink-0 ${
                  isDark
                    ? 'bg-black border-slate-700 text-slate-200'
                    : 'bg-slate-50 border-slate-300 text-black'
                }`}
              >
                SKU: {skuExibicao}
              </span>
            )}

            {eanExibicao && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border shrink-0 ${
                  isDark
                    ? 'bg-black border-slate-700 text-slate-200'
                    : 'bg-slate-50 border-slate-300 text-black'
                }`}
              >
                <Barcode className="w-3.5 h-3.5 shrink-0" />
                EAN: {eanExibicao}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            title="Fechar"
            className={`p-2 rounded-xl bg-transparent border-0 transition cursor-pointer shrink-0 ${
              isDark
                ? 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                : 'text-slate-700 hover:text-black hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* CORPO PRINCIPAL EM 2 COLUNAS */}
        <div className="flex-1 overflow-y-auto lg:overflow-hidden p-3.5 sm:p-5 custom-scrollbar">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
            {/* COLUNA ESQUERDA: Galeria (Miniaturas verticais + Foto Principal 3:4) */}
            <div className="lg:col-span-6 flex flex-col md:flex-row gap-3">
              {/* Miniaturas Verticais Desktop */}
              {temMaisDeUmaFoto && (
                <div className="hidden md:flex flex-col gap-2 w-16 shrink-0 max-h-[430px] lg:max-h-[440px] overflow-y-auto pr-1 custom-scrollbar">
                  {fotos.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      onClick={() => setFotoIdx(idx)}
                      className={`aspect-[3/4] w-full rounded-xl overflow-hidden border-2 transition cursor-pointer shrink-0 ${
                        isDark ? 'bg-slate-900' : 'bg-slate-100'
                      } ${
                        fotoIdxSeguro === idx
                          ? 'border-emerald-500 ring-2 ring-emerald-400/30'
                          : isDark
                          ? 'border-slate-800 opacity-70 hover:opacity-100'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                      title={`Foto ${idx + 1}`}
                    >
                      <img
                        src={url}
                        alt={`${produto.nome} miniatura ${idx + 1}`}
                        className="w-full h-full object-contain p-1"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Foto Principal 3:4 */}
              <div
                className={`relative flex-1 aspect-[3/4] max-h-[380px] sm:max-h-[420px] lg:max-h-[440px] w-full rounded-2xl overflow-hidden border select-none shadow-xs flex items-center justify-center ${
                  isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                {fotoAtiva ? (
                  <img
                    src={fotoAtiva}
                    alt={`${produto.nome} - Foto ${fotoIdxSeguro + 1}`}
                    className="w-full h-full object-contain transition duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-slate-400 dark:text-slate-500">
                    <Package className="w-10 h-10 opacity-40" />
                    <span className="text-xs font-medium">Sem foto cadastrada</span>
                  </div>
                )}

                {produto.destaque && (
                  <span className="absolute top-3 left-3 z-20 bg-amber-400 text-black font-black text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1 shadow">
                    <Star className="w-3 h-3 fill-current" /> Destaque
                  </span>
                )}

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
                <div className="flex md:hidden gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {fotos.map((url, idx) => (
                    <button
                      key={`mob-${url}-${idx}`}
                      type="button"
                      onClick={() => setFotoIdx(idx)}
                      className={`w-16 aspect-[3/4] rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer ${
                        isDark ? 'bg-slate-900' : 'bg-slate-100'
                      } ${
                        fotoIdxSeguro === idx
                          ? 'border-emerald-500 ring-2 ring-emerald-400/30'
                          : isDark
                          ? 'border-slate-800 opacity-70'
                          : 'border-slate-200 opacity-75'
                      }`}
                    >
                      <img src={url} alt={`Miniatura ${idx + 1}`} className="w-full h-full object-contain p-0.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* COLUNA DIREITA: Informações, Preços, Variações por Eixo, Estoque e Descrição */}
            <div className="lg:col-span-6 space-y-3">
              {/* Título + SKU/EAN dinâmicos */}
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className={`text-base sm:text-lg font-black leading-snug ${isDark ? 'text-white' : 'text-black'}`}>
                    {produto.nome}
                  </h2>
                  {produto.eh_combo && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-300 text-black border border-emerald-400 shrink-0">
                      <Layers className="w-3 h-3" />
                      Kit / Combo
                    </span>
                  )}
                </div>
                {(skuExibicao || eanExibicao) && (
                  <div className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {skuExibicao && (
                      <span>
                        SKU: <strong className={`font-mono font-bold ${isDark ? 'text-white' : 'text-black'}`}>{skuExibicao}</strong>
                      </span>
                    )}
                    {eanExibicao && (
                      <span>
                        EAN: <strong className={`font-mono font-bold ${isDark ? 'text-white' : 'text-black'}`}>{eanExibicao}</strong>
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Bloco de Preços (Varejo, Promocional, Atacado e Autoatacado) */}
              <div
                className={`p-3 rounded-2xl border space-y-1.5 ${
                  isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  {temPromocao && (
                    <span className={`text-xs line-through font-semibold block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      R$ {precoVarejo.toFixed(2)}
                    </span>
                  )}
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className={`text-xl sm:text-2xl font-black ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                      R$ {(temPromocao ? precoPromocional : precoVarejo).toFixed(2)}
                    </span>
                    <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {temPromocao ? 'Promocional' : 'Varejo'}
                    </span>
                    {temPromocao && (
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                        isDark ? 'text-rose-300 bg-rose-500/15 border-rose-500/30' : 'text-rose-700 bg-rose-50 border-rose-300'
                      }`}>
                        Promoção Ativa
                      </span>
                    )}
                  </div>
                </div>

                {(precoAtacado > 0 || precoAutoatacado > 0) && (
                  <div className={`pt-2 border-t space-y-1 text-xs ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                    {precoAtacado > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                          Atacado ({produto.qtd_minima_atacado || 1}+ {unidade}):
                        </span>
                        <span className={`font-black font-mono ${isDark ? 'text-indigo-300' : 'text-indigo-700'}`}>
                          R$ {precoAtacado.toFixed(2)}
                        </span>
                      </div>
                    )}
                    {precoAutoatacado > 0 && (
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                          Autoatacado ({produto.qtd_minima_autoatacado || 1}+ {unidade}):
                        </span>
                        <span className={`font-black font-mono ${isDark ? 'text-purple-300' : 'text-purple-700'}`}>
                          R$ {precoAutoatacado.toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Seleção Interativa por Eixos (quando tem_variacoes = true) */}
              {temVariacoes && (
                <div className="space-y-2.5">
                  {temDoisNiveis ? (
                    <>
                      {/* EIXO 1 (ex: TAMANHO) - Botões limpos */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className={`font-bold uppercase tracking-wide ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                            {rotuloEixo1}:{' '}
                            <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                              {eixo1Selecionado}
                            </strong>
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {opcoesEixo1.map((valor1) => {
                            const par = buscarVariacaoPorEixos(valor1, eixo2Selecionado);
                            const existePar = Boolean(par);
                            const zeradaNaCombinacao = !par || Number(par.quantidade_estoque || 0) <= 0;
                            const selecionado =
                              normalizarChaveVariacao(eixo1Selecionado) === normalizarChaveVariacao(valor1);

                            return (
                              <button
                                key={valor1}
                                type="button"
                                onClick={() => handleSelecionarEixo1(valor1)}
                                className={`min-w-[40px] h-9 px-2.5 rounded-xl text-xs font-extrabold transition border cursor-pointer ${
                                  selecionado
                                    ? 'bg-emerald-300 text-black border-emerald-500 ring-2 ring-emerald-400/40'
                                    : zeradaNaCombinacao
                                    ? isDark
                                      ? 'bg-slate-900 text-slate-400 border-slate-800 opacity-75 hover:opacity-100'
                                      : 'bg-slate-100 text-slate-600 border-slate-300 opacity-80 hover:opacity-100'
                                    : isDark
                                    ? 'bg-slate-900 hover:bg-slate-800 text-white border-slate-700'
                                    : 'bg-white hover:bg-slate-100 text-black border-slate-300'
                                }`}
                                title={
                                  !existePar
                                    ? `Selecionar ${valor1}`
                                    : zeradaNaCombinacao
                                    ? `${valor1} sem estoque nesta combinação (clique para conferir)`
                                    : `Selecionar ${valor1}`
                                }
                              >
                                {valor1}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* EIXO 2 (ex: COR) - Miniaturas visuais com foto da variação */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className={`font-bold uppercase tracking-wide ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                            {rotuloEixo2}:{' '}
                            <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                              {eixo2Selecionado}
                            </strong>
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {opcoesEixo2.map((valor2) => {
                            const fotoOpcao = obterFotoCapaPorEixo(valor2, 2);
                            const selecionada =
                              normalizarChaveVariacao(eixo2Selecionado) === normalizarChaveVariacao(valor2);
                            const temEstoqueNaOpcao = variacoesLista.some(
                              (v) =>
                                normalizarChaveVariacao(v.valor_variacao_2 || '') === normalizarChaveVariacao(valor2) &&
                                Number(v.quantidade_estoque || 0) > 0
                            );

                            return (
                              <button
                                key={valor2}
                                type="button"
                                onClick={() => handleSelecionarEixo2(valor2)}
                                className={`flex flex-col items-center gap-0.5 p-1 rounded-xl border-2 transition cursor-pointer ${
                                  selecionada
                                    ? isDark
                                      ? 'border-emerald-500 bg-emerald-950/30 ring-2 ring-emerald-400/30'
                                      : 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-400/30'
                                    : isDark
                                    ? 'border-slate-800 bg-slate-900 hover:border-slate-600'
                                    : 'border-slate-200 bg-white hover:border-slate-400'
                                } ${!temEstoqueNaOpcao ? 'opacity-65' : ''}`}
                                title={valor2}
                              >
                                <div className={`w-12 h-14 rounded-lg overflow-hidden flex items-center justify-center ${
                                  isDark ? 'bg-slate-950' : 'bg-slate-100'
                                }`}>
                                  {fotoOpcao ? (
                                    <img src={fotoOpcao} alt={valor2} className="w-full h-full object-contain p-0.5" />
                                  ) : (
                                    <span className="text-[10px] font-bold text-slate-500 px-1 text-center">{valor2}</span>
                                  )}
                                </div>
                                <span className={`text-[10px] font-bold max-w-[56px] truncate ${isDark ? 'text-slate-100' : 'text-black'}`}>
                                  {valor2}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  ) : (
                    /* 1 EIXO: cards com foto se houver fotos vinculadas, caso contrário botões limpos */
                    <div className="space-y-1.5">
                      <span className={`text-xs font-bold uppercase tracking-wide block ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                        {rotuloEixo1}:{' '}
                        <strong className={isDark ? 'text-emerald-400' : 'text-emerald-700'}>
                          {variacaoSelecionada?.valor_variacao_1 || ''}
                        </strong>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {variacoesLista.map((v) => {
                          const zerada = Number(v.quantidade_estoque || 0) <= 0;
                          const isSelected = variacaoSelecionada?.id === v.id;
                          const fotoVar = obterFotosDaVariacao(v)[0] || '';

                          if (usaMiniatura1Eixo) {
                            return (
                              <button
                                key={v.id}
                                type="button"
                                onClick={() => {
                                  setVariacaoSelecionada(v);
                                  setEixo1Selecionado(v.valor_variacao_1);
                                  setFotoIdx(0);
                                }}
                                className={`flex flex-col items-center gap-0.5 p-1 rounded-xl border-2 transition cursor-pointer ${
                                  isSelected
                                    ? isDark
                                      ? 'border-emerald-500 bg-emerald-950/30 ring-2 ring-emerald-400/30'
                                      : 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-400/30'
                                    : isDark
                                    ? 'border-slate-800 bg-slate-900 hover:border-slate-600'
                                    : 'border-slate-200 bg-white hover:border-slate-400'
                                } ${zerada ? 'opacity-65' : ''}`}
                              >
                                <div className={`w-12 h-14 rounded-lg overflow-hidden flex items-center justify-center ${
                                  isDark ? 'bg-slate-950' : 'bg-slate-100'
                                }`}>
                                  {fotoVar || fotosProdutoGeral[0] ? (
                                    <img
                                      src={fotoVar || fotosProdutoGeral[0]}
                                      alt={v.valor_variacao_1}
                                      className="w-full h-full object-contain p-0.5"
                                    />
                                  ) : (
                                    <span className="text-[10px] font-bold text-slate-500 px-1">{v.valor_variacao_1}</span>
                                  )}
                                </div>
                                <span className={`text-[10px] font-bold max-w-[56px] truncate ${isDark ? 'text-slate-100' : 'text-black'}`}>
                                  {v.valor_variacao_1}
                                </span>
                              </button>
                            );
                          }

                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setVariacaoSelecionada(v);
                                setEixo1Selecionado(v.valor_variacao_1);
                                setFotoIdx(0);
                              }}
                              className={`min-w-[40px] h-9 px-3 rounded-xl text-xs font-extrabold transition border cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-300 text-black border-emerald-500 ring-2 ring-emerald-400/40'
                                  : zerada
                                  ? isDark
                                    ? 'bg-slate-900 text-slate-400 border-slate-800 opacity-75 hover:opacity-100'
                                    : 'bg-slate-100 text-slate-600 border-slate-300 opacity-80 hover:opacity-100'
                                  : isDark
                                  ? 'bg-slate-900 hover:bg-slate-800 text-white border-slate-700'
                                  : 'bg-white hover:bg-slate-100 text-black border-slate-300'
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

              {/* CARD DE DISPONIBILIDADE EM ESTOQUE (oculto para serviços) */}
              {String(produto.tipo_item || '').toLowerCase() !== 'servico' && (
              <div
                className={`p-3 rounded-2xl border-2 space-y-1.5 ${
                  estoqueZeradoAtual
                    ? isDark
                      ? 'bg-rose-950/30 border-rose-500/40 text-white'
                      : 'bg-rose-50 border-rose-300 text-black'
                    : estoqueBaixoAtual
                    ? isDark
                      ? 'bg-amber-950/30 border-amber-500/40 text-white'
                      : 'bg-amber-50 border-amber-300 text-black'
                    : isDark
                    ? 'bg-emerald-950/25 border-emerald-500/40 text-white'
                    : 'bg-emerald-50 border-emerald-300 text-black'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] font-black uppercase tracking-wider ${
                    isDark ? 'text-slate-300' : 'text-slate-800'
                  }`}>
                    Disponibilidade em Estoque
                  </span>
                  {estoqueZeradoAtual ? (
                    <span className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full ${
                      isDark ? 'bg-rose-500/20 text-rose-300' : 'bg-rose-100 text-rose-800'
                    }`}>
                      <AlertTriangle className="w-3.5 h-3.5" /> Sem estoque
                    </span>
                  ) : estoqueBaixoAtual ? (
                    <span className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full ${
                      isDark ? 'bg-amber-500/20 text-amber-300' : 'bg-amber-100 text-amber-900'
                    }`}>
                      <AlertTriangle className="w-3.5 h-3.5" /> Estoque baixo
                    </span>
                  ) : (
                    <span className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full ${
                      isDark ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Disponível
                    </span>
                  )}
                </div>

                {temVariacoes ? (
                  <>
                    <div className="flex items-baseline justify-between gap-3 flex-wrap">
                      <span className={`text-sm font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                        Estoque ({combinacaoLabel || 'Variação selecionada'}):
                      </span>
                      <span
                        className={`text-lg font-black font-mono ${
                          estoqueZeradoAtual
                            ? isDark
                              ? 'text-rose-400'
                              : 'text-rose-700'
                            : estoqueBaixoAtual
                            ? isDark
                              ? 'text-amber-400'
                              : 'text-amber-700'
                            : isDark
                            ? 'text-emerald-400'
                            : 'text-emerald-800'
                        }`}
                      >
                        {estoqueVariacaoAtual} {unidade}
                      </span>
                    </div>
                    <div className={`text-xs font-semibold flex items-center justify-between pt-1.5 border-t ${
                      isDark ? 'border-white/10 text-slate-300' : 'border-black/10 text-slate-700'
                    }`}>
                      <span>Estoque total da grade:</span>
                      <strong className={`font-mono font-black ${isDark ? 'text-white' : 'text-black'}`}>
                        {estoqueReal} {unidade}
                      </strong>
                    </div>
                  </>
                ) : (
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    <span className={`text-sm font-bold ${isDark ? 'text-white' : 'text-black'}`}>
                      Saldo físico atual:
                    </span>
                    <span
                      className={`text-lg font-black font-mono ${
                        estoqueZeradoAtual
                          ? isDark
                            ? 'text-rose-400'
                            : 'text-rose-700'
                          : estoqueBaixoAtual
                          ? isDark
                            ? 'text-amber-400'
                            : 'text-amber-700'
                          : isDark
                          ? 'text-emerald-400'
                          : 'text-emerald-800'
                      }`}
                    >
                      {estoqueReal} {unidade}
                    </span>
                  </div>
                )}
              </div>
              )}

              {/* DESCRIÇÃO DO PRODUTO (Resumo compacto + submodal dedicado) */}
              <div className={`space-y-1.5 pt-2.5 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FileText className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`} />
                    <h4 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-200' : 'text-black'}`}>
                      DESCRIÇÃO DO PRODUTO
                    </h4>
                  </div>
                  {exibirBotaoVerMais && (
                    <button
                      type="button"
                      onClick={() => setModalDescricaoAberto(true)}
                      className={`text-xs font-bold cursor-pointer transition hover:underline ${
                        isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'
                      }`}
                    >
                      Ver mais
                    </button>
                  )}
                </div>

                {descricaoLimpa ? (
                  <div
                    onClick={() => setModalDescricaoAberto(true)}
                    className="cursor-pointer group"
                    title="Clique para ler a descrição completa"
                  >
                    <p
                      className={`text-xs leading-relaxed line-clamp-3 ${
                        isDark ? 'text-slate-300 group-hover:text-white' : 'text-slate-800 group-hover:text-black'
                      }`}
                    >
                      {descricaoLimpa}
                    </p>
                  </div>
                ) : (
                  <p className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Sem descrição cadastrada para este item.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    {/* SUBMODAL DEDICADO DE LEITURA DA DESCRIÇÃO COMPLETA */}
    {modalDescricaoAberto && (
      <div
        className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-in fade-in"
        onClick={() => setModalDescricaoAberto(false)}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`max-w-2xl w-full max-h-[85vh] rounded-3xl overflow-hidden flex flex-col shadow-2xl animate-in zoom-in-95 duration-150 ${
            isDark
              ? 'bg-[#08131A] border border-slate-800 text-white'
              : 'bg-white border border-slate-200 text-black'
          }`}
        >
          <div
            className={`px-5 py-4 border-b flex items-start justify-between gap-3 shrink-0 ${
              isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="min-w-0">
              <span
                className={`text-[11px] font-black uppercase tracking-wider block ${
                  isDark ? 'text-emerald-400' : 'text-emerald-700'
                }`}
              >
                Descrição do Produto
              </span>
              <h3 className={`text-sm sm:text-base font-black leading-snug mt-0.5 ${isDark ? 'text-white' : 'text-black'}`}>
                {produto.nome}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setModalDescricaoAberto(false)}
              aria-label="Fechar descrição"
              title="Fechar"
              className={`p-2 rounded-xl bg-transparent border-0 transition cursor-pointer shrink-0 ${
                isDark
                  ? 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  : 'text-slate-700 hover:text-black hover:bg-slate-100'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
            <DescricaoFormatadaProduto descricao={produto.descricao} />
          </div>
        </div>
      </div>
    )}
    </>
  );
};
