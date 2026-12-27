import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  Package,
  Star,
  Eye,
  EyeOff,
  Trash2,
  Edit2,
  FolderPlus,
  PackagePlus,
  ArrowDownLeft,
  ArrowUpDown,
  AlertTriangle,
  Layers,
  Info,
  ArrowLeft,
  Filter,
  Check,
  X,
  ShoppingBag,
  Store,
  ExternalLink,
  RefreshCw,
  Unlink,
  Copy
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { usePermissions } from '../hooks/usePermissions';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { Produto, Categoria } from '../types';
import { ModalGerenciarCategorias } from './ModalGerenciarCategorias';
import { ModalEntradaEstoque } from './ModalEntradaEstoque';
import { ModalDetalhesProduto } from './ModalDetalhesProduto';
import { ModalConfirmacaoExclusao } from './ModalConfirmacaoExclusao';
import { ProdutoService, normalizarSiglaUnidade } from '../services/produtoService';
import { ModalVincularAnuncioMl } from './mercadolivre/ModalVincularAnuncioMl';
import { ModalConectarMercadoLivre } from './mercadolivre/ModalConectarMercadoLivre';
import { ModalVincularAnuncioShopee } from './shopee/ModalVincularAnuncioShopee';
import { ModalConectarShopee } from './shopee/ModalConectarShopee';
import { mercadoLivreService } from '../services/mercadoLivreService';
import { mercadoLivrePublicacaoMassaService } from '../services/mercadoLivrePublicacaoMassaService';
import { obterPermalinkAnuncioShopee, shopeeService } from '../services/shopeeService';
import { shopeePublicacaoMassaService } from '../services/shopeePublicacaoMassaService';
import { obterPermalinkAnuncioMl } from '../utils/gdmMercadoLivreMapper';
import { ProdutosMobile } from './ProdutosMobile';
import { formatarMoeda } from '../utils/formatters';
import {
  obterArvoreCategorias,
  obterCaminhoCompletoCategoria,
  obterTextoBadgeCategoriaProduto,
  obterSubcategoriaIdProduto,
  obterSubSubcategoriaIdProduto,
  obterCategoriasPrincipaisFiltro,
  produtoCorrespondeAoFiltroCategorias,
  produtoPertenceAoFiltroCategoria,
  CategoriaFiltroConsolidada
} from '../utils/categoriasHierarquia';

export interface AnuncioMlResumo {
  id: string;
  produto_id: string;
  variacao_id?: string | null;
  plataforma?: 'mercadolivre' | 'shopee' | string;
  ml_item_id: string;
  status_anuncio: 'active' | 'paused' | 'closed' | 'under_review' | 'erro_sincronia' | string;
  permalink?: string | null;
  sincronizacao_ativa: boolean;
}

function obterLabelStatusMl(status: string): string {
  switch (status) {
    case 'active':
      return 'Ativo';
    case 'paused':
      return 'Pausado';
    case 'under_review':
      return 'Em revisão';
    case 'closed':
      return 'Finalizado';
    case 'erro_sincronia':
      return 'Erro de sincronia';
    default:
      return status || 'Desconhecido';
  }
}

export const ProdutosEstoque: React.FC = () => {
  const { loja, usuario } = useAuth();
  const { isDark } = useTheme();
  const permissions = usePermissions();
  const { confirmar, mostrarErro, mostrarSucesso, mostrarAviso } = useFeedbackModal();
  const navigate = useNavigate();

  // Modalidade comercial Atacado habilitada em Configurações -> Tipos de Venda
  const atacadoLojaAtivo = useMemo(() => {
    const tiposVendaLoja = (loja as any)?.tipos_venda || (loja as any)?.configuracoes_extras?.tipos_venda_ativos || {};
    return tiposVendaLoja.atacado !== undefined
      ? Boolean(tiposVendaLoja.atacado)
      : (loja as any)?.permite_atacado !== undefined
        ? Boolean((loja as any).permite_atacado)
        : true;
  }, [loja]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [produtosComHistoricoIds, setProdutosComHistoricoIds] = useState<Set<string>>(new Set());
  const [produtoParaExcluir, setProdutoParaExcluir] = useState<Produto | null>(null);
  const [excluindoProduto, setExcluindoProduto] = useState<boolean>(false);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [busca, setBusca] = useState<string>('');
  const [categoriasFiltro, setCategoriasFiltro] = useState<string[]>(() => {
    try {
      if (!usuario?.id) return [];
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        return Array.isArray(dados.categorias) ? dados.categorias : [];
      }
      return [];
    } catch {
      return [];
    }
  });
  const [subcategoriaFiltro, setSubcategoriaFiltro] = useState<string | null>(() => {
    try {
      if (!usuario?.id) return null;
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        return typeof dados.subcategoria === 'string' ? dados.subcategoria : null;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [grupoFiltro, setGrupoFiltro] = useState<string | null>(() => {
    try {
      if (!usuario?.id) return null;
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        return typeof dados.grupo === 'string' ? dados.grupo : null;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [filtroEstoque, setFiltroEstoque] = useState<string>(() => {
    try {
      if (!usuario?.id) return 'todos';
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        return typeof dados.estoque === 'string' ? dados.estoque : 'todos';
      }
      return 'todos';
    } catch {
      return 'todos';
    }
  });
  const [filtroAtivo, setFiltroAtivo] = useState<'todos' | 'ativos' | 'inativos'>(() => {
    try {
      if (!usuario?.id) return 'todos';
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        if (dados.ativo === 'ativos' || dados.ativo === 'inativos') return dados.ativo;
      }
      return 'todos';
    } catch {
      return 'todos';
    }
  });
  const [filtroMl, setFiltroMl] = useState<'todos' | 'publicados' | 'nao_publicados'>(() => {
    try {
      if (!usuario?.id) return 'todos';
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        if (dados.ml === 'publicados' || dados.ml === 'nao_publicados') return dados.ml;
      }
      return 'todos';
    } catch {
      return 'todos';
    }
  });
  const [mapaAnunciosMl, setMapaAnunciosMl] = useState<Record<string, AnuncioMlResumo[]>>({});
  const [mapaAnunciosShopee, setMapaAnunciosShopee] = useState<Record<string, AnuncioMlResumo[]>>({});
  const [shopIdShopee, setShopIdShopee] = useState<number | null>(null);
  const [modalFiltroAberto, setModalFiltroAberto] = useState<boolean>(false);

  // Modais
  const [modalCategorias, setModalCategorias] = useState<boolean>(false);
  const [produtoEstoqueAlvo, setProdutoEstoqueAlvo] = useState<Produto | null>(null);
  const [produtoDetalhes, setProdutoDetalhes] = useState<Produto | null>(null);
  const [produtoGradeModal, setProdutoGradeModal] = useState<Produto | null>(null);
  const [produtoMlModal, setProdutoMlModal] = useState<Produto | null>(null);
  const [modalConectarMlAberto, setModalConectarMlAberto] = useState<boolean>(false);
  const [verificandoConexaoMl, setVerificandoConexaoMl] = useState<boolean>(false);
  const [sincronizandoMl, setSincronizandoMl] = useState<boolean>(false);
  const [mlConectado, setMlConectado] = useState<boolean>(false);
  const [desvinculandoMlId, setDesvinculandoMlId] = useState<string | null>(null);
  const syncInicialMlLojaRef = useRef<string | null>(null);

  // Estados Shopee
  const [produtoShopeeModal, setProdutoShopeeModal] = useState<Produto | null>(null);
  const [modalConectarShopeeAberto, setModalConectarShopeeAberto] = useState<boolean>(false);
  const [verificandoConexaoShopee, setVerificandoConexaoShopee] = useState<boolean>(false);
  const [sincronizandoShopee, setSincronizandoShopee] = useState<boolean>(false);
  const [shopeeConectada, setShopeeConectada] = useState<boolean>(false);
  const [desvinculandoShopeeId, setDesvinculandoShopeeId] = useState<string | null>(null);
  const syncInicialShopeeLojaRef = useRef<string | null>(null);

  const recarregarMapaAnunciosMl = async (lojaAlvoId: string) => {
    try {
      const { data: anunciosData, error: erroAnuncios } = await supabase
        .from('marketplace_anuncios')
        .select('id, produto_id, variacao_id, plataforma, ml_item_id, status_anuncio, permalink, sincronizacao_ativa')
        .eq('loja_id', lojaAlvoId);

      if (!erroAnuncios && Array.isArray(anunciosData)) {
        const mapaMl: Record<string, AnuncioMlResumo[]> = {};
        const mapaShopee: Record<string, AnuncioMlResumo[]> = {};
        for (const item of anunciosData as AnuncioMlResumo[]) {
          if (!item.produto_id) continue;
          if (item.plataforma === 'shopee') {
            if (!mapaShopee[item.produto_id]) mapaShopee[item.produto_id] = [];
            mapaShopee[item.produto_id].push(item);
          } else {
            if (!mapaMl[item.produto_id]) mapaMl[item.produto_id] = [];
            mapaMl[item.produto_id].push(item);
          }
        }
        setMapaAnunciosMl(mapaMl);
        setMapaAnunciosShopee(mapaShopee);
      }
    } catch (eMl) {
      console.warn('[ProdutosEstoque] Falha ao atualizar vínculos de marketplaces:', eMl);
    }
  };

  const sincronizarStatusMl = async (silencioso: boolean) => {
    if (!loja?.id || sincronizandoMl) return;
    try {
      setSincronizandoMl(true);
      const contaConectada = await mercadoLivreService.buscarContaConectada(loja.id);
      if (!contaConectada) {
        if (!silencioso) {
          setModalConectarMlAberto(true);
        }
        return;
      }

      const resSync = await mercadoLivreService.sincronizarStatusAnuncios(loja.id);
      if (resSync.removidos > 0 || resSync.atualizados > 0) {
        await recarregarMapaAnunciosMl(loja.id);
      }

      if (!silencioso) {
        if (resSync.total_verificados === 0) {
          mostrarAviso('Nenhum anúncio vinculado ao Mercado Livre para sincronizar nesta loja.', 'Mercado Livre');
        } else {
          mostrarSucesso(
            `Sincronização concluída (${resSync.total_verificados} verificado(s), ${resSync.atualizados} atualizado(s) e ${resSync.removidos} removido(s)).`,
            'Mercado Livre Sincronizado'
          );
        }
      }
    } catch (err: any) {
      if (!silencioso) {
        mostrarErro(err?.message || 'Não foi possível sincronizar o status dos anúncios no Mercado Livre.', 'Erro');
      } else {
        console.warn('[ProdutosEstoque] Falha na reconciliação silenciosa do ML:', err?.message);
      }
    } finally {
      setSincronizandoMl(false);
    }
  };

  const sincronizarStatusShopee = async (silencioso: boolean) => {
    if (!loja?.id || sincronizandoShopee) return;
    try {
      setSincronizandoShopee(true);
      const contaConectada = await shopeeService.buscarContaConectada(loja.id);
      if (!contaConectada) {
        if (!silencioso) {
          setModalConectarShopeeAberto(true);
        }
        return;
      }

      setShopIdShopee(Number(contaConectada.seller_id || contaConectada.ml_user_id) || null);
      const resSync = await shopeeService.sincronizarStatusAnuncios(loja.id);
      if (resSync.removidos > 0 || resSync.atualizados > 0) {
        await recarregarMapaAnunciosMl(loja.id);
      }

      if (!silencioso) {
        if (resSync.total_verificados === 0) {
          mostrarAviso('Nenhum anúncio vinculado à Shopee para sincronizar nesta loja.', 'Shopee');
        } else {
          mostrarSucesso(
            `Sincronização concluída (${resSync.total_verificados} verificado(s), ${resSync.atualizados} atualizado(s) e ${resSync.removidos} removido(s)).`,
            'Shopee Sincronizada'
          );
        }
      }
    } catch (err: any) {
      if (!silencioso) {
        mostrarErro(err?.message || 'Não foi possível sincronizar o status dos anúncios na Shopee.', 'Erro');
      } else {
        console.warn('[ProdutosEstoque] Falha na reconciliação silenciosa da Shopee:', err?.message);
      }
    } finally {
      setSincronizandoShopee(false);
    }
  };

  const handleDesvincularAnuncioLinha = (anuncio: AnuncioMlResumo, nomeProduto: string) => {
    if (!loja?.id) return;
    confirmar({
      titulo: 'Desvincular do Mercado Livre',
      mensagem: `Remover o vínculo do anúncio #${anuncio.ml_item_id} de "${nomeProduto}" no Rubi?`,
      textoConfirmar: 'Desvincular',
      textoCancelar: 'Cancelar',
      onConfirmar: async () => {
        try {
          setDesvinculandoMlId(anuncio.id);
          await mercadoLivreService.desvincularAnuncio({
            lojaId: loja.id,
            anuncioId: anuncio.id,
          });
          await recarregarMapaAnunciosMl(loja.id);
          mostrarSucesso(`Vínculo #${anuncio.ml_item_id} removido.`, 'Desvinculado');
        } catch (err: any) {
          mostrarErro(err?.message || 'Não foi possível desvincular o anúncio.', 'Erro');
        } finally {
          setDesvinculandoMlId(null);
        }
      },
    });
  };

  const handleDesvincularAnuncioShopeeLinha = (anuncio: AnuncioMlResumo, nomeProduto: string) => {
    if (!loja?.id) return;
    confirmar({
      titulo: 'Desvincular da Shopee',
      mensagem: `Remover o vínculo do anúncio Shopee #${anuncio.ml_item_id} de "${nomeProduto}" no Rubi?`,
      textoConfirmar: 'Desvincular',
      textoCancelar: 'Cancelar',
      onConfirmar: async () => {
        try {
          setDesvinculandoShopeeId(anuncio.id);
          await shopeeService.desvincularAnuncio({
            lojaId: loja.id,
            anuncioId: anuncio.id,
          });
          await recarregarMapaAnunciosMl(loja.id);
          mostrarSucesso(`Vínculo Shopee #${anuncio.ml_item_id} removido.`, 'Desvinculado');
        } catch (err: any) {
          mostrarErro(err?.message || 'Não foi possível desvincular o anúncio da Shopee.', 'Erro');
        } finally {
          setDesvinculandoShopeeId(null);
        }
      },
    });
  };

  const handleAbrirModalMercadoLivre = async (produtoAlvo: Produto) => {
    if (!loja?.id || verificandoConexaoMl) return;
    try {
      setVerificandoConexaoMl(true);
      const contaConectada = await mercadoLivreService.buscarContaConectada(loja.id);
      if (!contaConectada) {
        setModalConectarMlAberto(true);
        return;
      }
      setProdutoMlModal(produtoAlvo);
    } catch {
      setModalConectarMlAberto(true);
    } finally {
      setVerificandoConexaoMl(false);
    }
  };

  const handleAbrirModalShopee = async (produtoAlvo: Produto) => {
    if (!loja?.id || verificandoConexaoShopee) return;
    try {
      setVerificandoConexaoShopee(true);
      const contaConectada = await shopeeService.buscarContaConectada(loja.id);
      if (!contaConectada) {
        setModalConectarShopeeAberto(true);
        return;
      }
      setShopIdShopee(Number(contaConectada.seller_id || contaConectada.ml_user_id) || null);
      setProdutoShopeeModal(produtoAlvo);
    } catch {
      setModalConectarShopeeAberto(true);
    } finally {
      setVerificandoConexaoShopee(false);
    }
  };

  const handleAbrirPublicarMassaShopee = async (categoriaOverrideId?: string | null) => {
    if (!loja?.id || verificandoConexaoShopee) return;
    try {
      setVerificandoConexaoShopee(true);
      const contaConectada = await shopeeService.buscarContaConectada(loja.id);
      if (!contaConectada) {
        setModalConectarShopeeAberto(true);
        return;
      }
      const categoriaInicial =
        categoriaOverrideId !== undefined
          ? categoriaOverrideId
          : categoriasPrincipaisFiltro.find((c) =>
              c.todosIds.some((id) => categoriasFiltro.includes(id))
            )?.id || null;
      shopeePublicacaoMassaService.abrirModal(categoriaInicial);
    } catch {
      setModalConectarShopeeAberto(true);
    } finally {
      setVerificandoConexaoShopee(false);
    }
  };

  const carregarProdutos = async () => {
    if (!loja?.id) return;
    try {
      setCarregando(true);

      // 1. Carregar categorias da loja primeiro para cruzar em memória de forma resiliente
      let cats: Categoria[] = [];
      try {
        const { data: catData } = await supabase
          .from('categorias')
          .select('*')
          .eq('loja_id', loja.id)
          .order('nome');

        if (catData) {
          cats = catData;
          setCategorias(catData);
        }
      } catch (eCat) {
        console.warn('[ProdutosEstoque] Falha ao carregar categorias:', eCat);
      }

      const mapaCats = new Map(cats.map(c => [c.id, c]));

      // 2. Consulta de produtos: desambiguação explícita de FK (!categoria_id) ou fallback direto
      let prodData: any[] | null = null;
      let erroBusca: any = null;

      try {
        const res = await supabase
          .from('produtos')
          .select('*, variacoes:variacoes_produto(*), categoria:categorias!categoria_id(*)')
          .eq('loja_id', loja.id)
          .order('nome');

        prodData = res.data;
        erroBusca = res.error;
      } catch (e) {
        erroBusca = e;
      }

      // Fallback de alta resiliência caso o PostgREST rejeite o join ou schema cache esteja atualizando
      if (erroBusca || !prodData) {
        console.warn('[ProdutosEstoque] Ativando fallback seguro sem join embutido:', erroBusca?.message || erroBusca);
        const resFallback = await supabase
          .from('produtos')
          .select('*, variacoes:variacoes_produto(*)')
          .eq('loja_id', loja.id)
          .order('nome');

        if (resFallback.error) throw resFallback.error;
        prodData = resFallback.data;
      }

      if (prodData) {
        // Enriquecer em memória para garantir integridade de produto.categoria e subcategoria
        const produtosEnriquecidos = prodData.map((p: any) => {
          const cat = p.categoria || (p.categoria_id ? mapaCats.get(p.categoria_id) : null) || null;
          const subId = p.subcategoria_id || null;
          const sub = subId ? mapaCats.get(subId) : null;
          const subSubId = p.sub_subcategoria_id || null;
          const subSub = subSubId ? mapaCats.get(subSubId) : null;
          return {
            ...p,
            categoria: cat,
            categoria_nome: cat?.nome || p.categoria_nome || null,
            subcategoria: sub || null,
            subcategoria_nome: sub?.nome || p.subcategoria_nome || null,
            sub_subcategoria: subSub || null,
            sub_subcategoria_nome: subSub?.nome || p.sub_subcategoria_nome || null
          };
        });
        setProdutos(produtosEnriquecidos as unknown as Produto[]);
      }

      // 2.1 Carregar vínculos históricos (vendas e agendamentos) em lote por loja_id (sem N+1)
      try {
        const [resItensVendidos, resAgendamentos] = await Promise.all([
          supabase
            .from('itens_pedido')
            .select('produto_id')
            .eq('loja_id', loja.id)
            .not('produto_id', 'is', null),
          supabase
            .from('agendamentos_servicos')
            .select('produto_id')
            .eq('loja_id', loja.id)
            .not('produto_id', 'is', null)
        ]);

        const idsHistorico = new Set<string>();
        for (const row of (resItensVendidos.data || []) as Array<{ produto_id?: string | null }>) {
          if (row.produto_id) idsHistorico.add(String(row.produto_id));
        }
        for (const row of (resAgendamentos.data || []) as Array<{ produto_id?: string | null }>) {
          if (row.produto_id) idsHistorico.add(String(row.produto_id));
        }
        setProdutosComHistoricoIds(idsHistorico);
      } catch (errHist) {
        console.warn('[ProdutosEstoque] Falha ao mapear histórico de vendas/agendamentos:', errHist);
      }

      // 3. Carregar contas ativas (marketplace_contas) e vínculos de anúncios por produto
      try {
        const [{ data: anunciosData, error: erroAnuncios }, resContas] = await Promise.all([
          supabase
            .from('marketplace_anuncios')
            .select('id, produto_id, variacao_id, plataforma, ml_item_id, status_anuncio, permalink, sincronizacao_ativa')
            .eq('loja_id', loja.id),
          supabase
            .from('marketplace_contas')
            .select('id, provedor, plataforma, status_conexao, seller_id, ml_user_id')
            .eq('loja_id', loja.id)
            .eq('status_conexao', 'conectado')
            .not('access_token', 'is', null),
        ]);

        let contasAtivas: Array<Record<string, any>> = Array.isArray(resContas.data) ? resContas.data : [];
        if (resContas.error) {
          // Fallback caso a coluna `plataforma` não exista na tabela remota
          const resContasFallback = await supabase
            .from('marketplace_contas')
            .select('id, provedor, status_conexao, ml_user_id')
            .eq('loja_id', loja.id)
            .eq('status_conexao', 'conectado')
            .not('access_token', 'is', null);
          contasAtivas = Array.isArray(resContasFallback.data) ? resContasFallback.data : [];
        }

        const temMlAtivo = contasAtivas.some(
          (c) => c.plataforma === 'mercadolivre' || c.provedor === 'mercadolivre'
        );
        const contaShopeeEncontrada = contasAtivas.find(
          (c) => c.plataforma === 'shopee' || c.provedor === 'shopee'
        );
        setMlConectado(temMlAtivo);
        setShopeeConectada(Boolean(contaShopeeEncontrada));

        if (contaShopeeEncontrada) {
          setShopIdShopee(
            Number(contaShopeeEncontrada.seller_id || contaShopeeEncontrada.ml_user_id) || null
          );
        } else {
          setShopIdShopee(null);
        }

        if (!erroAnuncios && Array.isArray(anunciosData)) {
          const mapaMl: Record<string, AnuncioMlResumo[]> = {};
          const mapaShopee: Record<string, AnuncioMlResumo[]> = {};
          for (const item of anunciosData as AnuncioMlResumo[]) {
            if (!item.produto_id) continue;
            if (item.plataforma === 'shopee') {
              if (!mapaShopee[item.produto_id]) mapaShopee[item.produto_id] = [];
              mapaShopee[item.produto_id].push(item);
            } else {
              if (!mapaMl[item.produto_id]) mapaMl[item.produto_id] = [];
              mapaMl[item.produto_id].push(item);
            }
          }
          setMapaAnunciosMl(mapaMl);
          setMapaAnunciosShopee(mapaShopee);

          if (temMlAtivo && Object.keys(mapaMl).length > 0 && syncInicialMlLojaRef.current !== loja.id) {
            syncInicialMlLojaRef.current = loja.id;
            void sincronizarStatusMl(true);
          }
          if (contaShopeeEncontrada && Object.keys(mapaShopee).length > 0 && syncInicialShopeeLojaRef.current !== loja.id) {
            syncInicialShopeeLojaRef.current = loja.id;
            void sincronizarStatusShopee(true);
          }
        }
      } catch (eMl) {
        console.warn('[ProdutosEstoque] Falha ao carregar vínculos dos marketplaces:', eMl);
      }
    } catch (err) {
      console.error('Erro ao carregar produtos:', err);
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    carregarProdutos();
  }, [loja?.id]);

  const ultimaVersaoMassaRef = useRef<number>(
    mercadoLivrePublicacaoMassaService.getEstado().versaoAtualizacao
  );
  const ultimaVersaoMassaShopeeRef = useRef<number>(
    shopeePublicacaoMassaService.getEstado().versaoAtualizacao
  );
  const ultimaReconciliacaoAbaRef = useRef<number>(0);
  const possuiAnunciosMlRef = useRef<boolean>(false);
  const possuiAnunciosShopeeRef = useRef<boolean>(false);

  possuiAnunciosMlRef.current = Object.keys(mapaAnunciosMl).length > 0;
  possuiAnunciosShopeeRef.current = Object.keys(mapaAnunciosShopee).length > 0;

  useEffect(() => {
    return mercadoLivrePublicacaoMassaService.inscrever(() => {
      const versao = mercadoLivrePublicacaoMassaService.getEstado().versaoAtualizacao;
      if (versao !== ultimaVersaoMassaRef.current) {
        ultimaVersaoMassaRef.current = versao;
        if (loja?.id) {
          void carregarProdutos();
        }
      }
    });
  }, [loja?.id]);

  useEffect(() => {
    return shopeePublicacaoMassaService.inscrever(() => {
      const versao = shopeePublicacaoMassaService.getEstado().versaoAtualizacao;
      if (versao !== ultimaVersaoMassaShopeeRef.current) {
        ultimaVersaoMassaShopeeRef.current = versao;
        if (loja?.id) {
          void carregarProdutos();
        }
      }
    });
  }, [loja?.id]);

  // Assinatura Supabase Realtime em marketplace_anuncios (atualiza UI imediatamente quando webhook altera/remove vínculo)
  useEffect(() => {
    if (!loja?.id) return;
    const lojaAtivaId = loja.id;

    const canalMl = supabase
      .channel(`marketplace-anuncios-rt-${lojaAtivaId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'marketplace_anuncios',
          filter: `loja_id=eq.${lojaAtivaId}`,
        },
        () => {
          void recarregarMapaAnunciosMl(lojaAtivaId);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(canalMl);
    };
  }, [loja?.id]);

  // Reconciliação discreta ao retornar para a aba do navegador (visibilitychange / focus)
  useEffect(() => {
    if (!loja?.id) return;
    const lojaAtivaId = loja.id;

    const handleRetornoAba = () => {
      if (document.visibilityState !== 'visible') return;
      void recarregarMapaAnunciosMl(lojaAtivaId);
      const agora = Date.now();
      if (agora - ultimaReconciliacaoAbaRef.current >= 15000) {
        ultimaReconciliacaoAbaRef.current = agora;
        if (possuiAnunciosMlRef.current) {
          void sincronizarStatusMl(true);
        }
        if (possuiAnunciosShopeeRef.current) {
          void sincronizarStatusShopee(true);
        }
      }
    };

    document.addEventListener('visibilitychange', handleRetornoAba);
    window.addEventListener('focus', handleRetornoAba);

    return () => {
      document.removeEventListener('visibilitychange', handleRetornoAba);
      window.removeEventListener('focus', handleRetornoAba);
    };
  }, [loja?.id]);

  // Limpeza de filtros antigos legados em localStorage permanente
  useEffect(() => {
    try {
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('hubi_filtro_produtos_') || key.startsWith('hubi_mob_filtro_')) {
          localStorage.removeItem(key);
        }
      });
    } catch {}
  }, []);

  // Quando trocar de usuário ou sair do sistema, os filtros são redefinidos/restaurados conforme o novo usuário ativo
  useEffect(() => {
    if (!usuario?.id) {
      setCategoriasFiltro([]);
      setSubcategoriaFiltro(null);
      setGrupoFiltro(null);
      setFiltroEstoque('todos');
      setFiltroAtivo('todos');
      setFiltroMl('todos');
      return;
    }
    try {
      const salvo = sessionStorage.getItem(`hubi_filtro_produtos_sessao_${usuario.id}`);
      if (salvo) {
        const dados = JSON.parse(salvo);
        setCategoriasFiltro(Array.isArray(dados.categorias) ? dados.categorias : []);
        setSubcategoriaFiltro(typeof dados.subcategoria === 'string' ? dados.subcategoria : null);
        setGrupoFiltro(typeof dados.grupo === 'string' ? dados.grupo : null);
        setFiltroEstoque(typeof dados.estoque === 'string' ? dados.estoque : 'todos');
        setFiltroAtivo(dados.ativo === 'ativos' || dados.ativo === 'inativos' ? dados.ativo : 'todos');
        setFiltroMl(dados.ml === 'publicados' || dados.ml === 'nao_publicados' ? dados.ml : 'todos');
      } else {
        setCategoriasFiltro([]);
        setSubcategoriaFiltro(null);
        setGrupoFiltro(null);
        setFiltroEstoque('todos');
        setFiltroAtivo('todos');
        setFiltroMl('todos');
      }
    } catch {
      setCategoriasFiltro([]);
      setSubcategoriaFiltro(null);
      setGrupoFiltro(null);
      setFiltroEstoque('todos');
      setFiltroAtivo('todos');
      setFiltroMl('todos');
    }
  }, [usuario?.id]);

  // Persistir filtros apenas na sessão atual do usuário ativo
  useEffect(() => {
    if (!usuario?.id) return;
    try {
      const dados = {
        categorias: categoriasFiltro,
        subcategoria: subcategoriaFiltro,
        grupo: grupoFiltro,
        estoque: filtroEstoque,
        ativo: filtroAtivo,
        ml: filtroMl
      };
      sessionStorage.setItem(`hubi_filtro_produtos_sessao_${usuario.id}`, JSON.stringify(dados));
    } catch (e) {
      console.error('Erro ao persistir filtros de sessão:', e);
    }
  }, [categoriasFiltro, subcategoriaFiltro, grupoFiltro, filtroEstoque, filtroAtivo, filtroMl, usuario?.id]);

  // Tecla ESC para fechar modal de filtro
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalFiltroAberto) {
        setModalFiltroAberto(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalFiltroAberto]);

  const toggleAtivo = async (produtoId: string, valorAtual: boolean) => {
    if (!loja?.id) return;
    try {
      const novoValor = valorAtual === false ? true : false;
      const { error } = await supabase
        .from('produtos')
        .update({ ativo: novoValor })
        .eq('id', produtoId)
        .eq('loja_id', loja.id);

      if (error) throw error;
      setProdutos(prev =>
        prev.map(p => (p.id === produtoId ? { ...p, ativo: novoValor } : p))
      );
    } catch (err) {
      console.error('Erro ao alterar status ativo:', err);
    }
  };

  const toggleExibirCatalogo = async (produtoId: string, valorAtual: boolean) => {
    if (!loja?.id) return;
    try {
      const { error } = await supabase
        .from('produtos')
        .update({ exibir_catalogo: !valorAtual })
        .eq('id', produtoId)
        .eq('loja_id', loja.id);

      if (error) throw error;
      setProdutos(prev =>
        prev.map(p => (p.id === produtoId ? { ...p, exibir_catalogo: !valorAtual } : p))
      );
    } catch (err) {
      console.error('Erro ao alterar visibilidade:', err);
    }
  };

  const toggleDestaque = async (produtoId: string, valorAtual: boolean) => {
    if (!loja?.id) return;
    try {
      const { error } = await supabase
        .from('produtos')
        .update({ destaque: !valorAtual })
        .eq('id', produtoId)
        .eq('loja_id', loja.id);

      if (error) throw error;
      setProdutos(prev =>
        prev.map(p => (p.id === produtoId ? { ...p, destaque: !valorAtual } : p))
      );
    } catch (err) {
      console.error('Erro ao alterar destaque:', err);
      mostrarErro('Não foi possível alterar o destaque do produto.');
    }
  };

  const excluirProduto = async (produtoId: string) => {
    if (!loja?.id) return;
    confirmar({
      titulo: 'Excluir Produto?',
      mensagem: 'Deseja realmente remover este produto do catálogo?',
      textoConfirmar: 'Sim, Excluir',
      textoCancelar: 'Cancelar',
      onConfirmar: async () => {
        try {
          const { error } = await supabase
            .from('produtos')
            .delete()
            .eq('id', produtoId)
            .eq('loja_id', loja.id);
          if (error) throw error;
          setProdutos(prev => prev.filter(p => p.id !== produtoId));
        } catch (err) {
          console.error('Erro ao excluir produto:', err);
          mostrarErro('Não foi possível excluir o produto.');
        }
      }
    });
  };

  // Funções utilitárias de cálculo de estoque por variação
  const getEstoqueReal = (p: Produto): number => {
    if (p.tipo_item === 'servico') return 0;
    if (p.tem_variacoes && Array.isArray(p.variacoes) && p.variacoes.length > 0) {
      return p.variacoes.reduce((acc, v) => acc + Number(v.quantidade_estoque || 0), 0);
    }
    return Number(p.quantidade_estoque || 0);
  };

  const getValorVendaEstoque = (p: Produto): number => {
    if (p.tipo_item === 'servico') return 0;
    if (p.tem_variacoes && Array.isArray(p.variacoes) && p.variacoes.length > 0) {
      return p.variacoes.reduce((acc, v) => {
        const precoVar = Number(v.preco_venda_varejo) || Number(p.preco_venda_varejo) || 0;
        return acc + (Number(v.quantidade_estoque || 0) * precoVar);
      }, 0);
    }
    return Number(p.quantidade_estoque || 0) * Number(p.preco_venda_varejo || 0);
  };

  const getValorCustoEstoque = (p: Produto): number => {
    if (p.tipo_item === 'servico') return 0;
    if (p.tem_variacoes && Array.isArray(p.variacoes) && p.variacoes.length > 0) {
      return p.variacoes.reduce((acc, v) => {
        const custoVar = Number(v.preco_custo) || Number(p.preco_custo) || 0;
        return acc + (Number(v.quantidade_estoque || 0) * custoVar);
      }, 0);
    }
    return Number(p.quantidade_estoque || 0) * Number(p.preco_custo || 0);
  };

  const totalItensEstoque = produtos.filter(p => p.tipo_item !== 'servico').reduce((acc, p) => acc + getEstoqueReal(p), 0);
  const valorTotalEstoque = produtos.filter(p => p.tipo_item !== 'servico').reduce((acc, p) => acc + getValorVendaEstoque(p), 0);
  const valorCustoEstoque = produtos.filter(p => p.tipo_item !== 'servico').reduce((acc, p) => acc + getValorCustoEstoque(p), 0);
  const produtosAlertaEstoque = produtos.filter(p => p.tipo_item !== 'servico' && getEstoqueReal(p) <= Number(p.estoque_minimo_alerta));

  // Fonte única: carrega exclusivamente as categorias principais da tabela oficial com contagem consolidada e deduplicação
  const categoriasPrincipaisFiltro = useMemo<CategoriaFiltroConsolidada[]>(() => {
    return obterCategoriasPrincipaisFiltro(categorias, produtos, loja?.id);
  }, [categorias, produtos, loja?.id]);

  const handleAbrirPublicarMassaMl = async (categoriaOverrideId?: string | null) => {
    if (!loja?.id || verificandoConexaoMl) return;
    if (mercadoLivrePublicacaoMassaService.getEstado().status !== 'ocioso') {
      mercadoLivrePublicacaoMassaService.restaurar();
      return;
    }

    try {
      setVerificandoConexaoMl(true);
      const contaConectada = await mercadoLivreService.buscarContaConectada(loja.id);
      if (!contaConectada) {
        setModalConectarMlAberto(true);
        return;
      }

      const categoriaInicial =
        categoriaOverrideId !== undefined
          ? categoriaOverrideId
          : categoriasPrincipaisFiltro.find((c) =>
              c.todosIds.some((id) => categoriasFiltro.includes(id))
            )?.id || null;

      mercadoLivrePublicacaoMassaService.abrirModal(categoriaInicial);
    } catch {
      setModalConectarMlAberto(true);
    } finally {
      setVerificandoConexaoMl(false);
    }
  };

  const produtosFiltrados = produtos.filter(p => {
    const matchBusca =
      p.nome.toLowerCase().includes(busca.toLowerCase()) ||
      (p.codigo_interno && p.codigo_interno.toLowerCase().includes(busca.toLowerCase())) ||
      (p.codigo_barras && p.codigo_barras.includes(busca));

    const matchCategoria =
      categoriasFiltro.length === 0 ||
      produtoCorrespondeAoFiltroCategorias(
        p,
        categoriasFiltro,
        categoriasPrincipaisFiltro,
        loja?.id
      ) ||
      categoriasFiltro.some(catId => produtoPertenceAoFiltroCategoria(p, catId, categorias, loja?.id));

    const matchSubcategoria =
      !subcategoriaFiltro ||
      produtoPertenceAoFiltroCategoria(p, subcategoriaFiltro, categorias, loja?.id);

    const matchGrupo =
      !grupoFiltro ||
      produtoPertenceAoFiltroCategoria(p, grupoFiltro, categorias, loja?.id);

    const estoqueProduto = getEstoqueReal(p);
    const matchEstoque =
      filtroEstoque === 'todos' ||
      (filtroEstoque === 'baixo' && p.tipo_item !== 'servico' && estoqueProduto <= Number(p.estoque_minimo_alerta)) ||
      (filtroEstoque === 'zerado' && p.tipo_item !== 'servico' && estoqueProduto <= 0);

    const matchAtivo =
      filtroAtivo === 'todos' ||
      (filtroAtivo === 'ativos' && p.ativo !== false) ||
      (filtroAtivo === 'inativos' && p.ativo === false);

    const possuiVinculoMl = Boolean(mapaAnunciosMl[p.id] && mapaAnunciosMl[p.id].length > 0);
    const matchMl =
      filtroMl === 'todos' ||
      (filtroMl === 'publicados' && possuiVinculoMl) ||
      (filtroMl === 'nao_publicados' && !possuiVinculoMl);

    return matchBusca && matchCategoria && matchSubcategoria && matchGrupo && matchEstoque && matchAtivo && matchMl;
  });

  const qtdSubcategoriasFiltroAtivas =
    (subcategoriaFiltro ? 1 : 0) +
    (grupoFiltro ? 1 : 0);
  const qtdCategoriasFiltroAtivas =
    categoriasPrincipaisFiltro.filter(c =>
      c.todosIds.some(id => categoriasFiltro.includes(id))
    ).length + qtdSubcategoriasFiltroAtivas;
  const temFiltroAtivo =
    qtdCategoriasFiltroAtivas > 0 ||
    filtroEstoque !== 'todos' ||
    filtroAtivo !== 'todos' ||
    filtroMl !== 'todos';
  const qtdFiltrosAtivos =
    qtdCategoriasFiltroAtivas +
    (filtroEstoque !== 'todos' ? 1 : 0) +
    (filtroAtivo !== 'todos' ? 1 : 0) +
    (filtroMl !== 'todos' ? 1 : 0);

  const handleConfirmarExclusaoProduto = async () => {
    if (!produtoParaExcluir?.id || !loja?.id) return;
    if (!permissions.podeCadastrarAlterarProdutos) {
      mostrarErro('Você não tem permissão para excluir itens do catálogo.');
      return;
    }

    try {
      setExcluindoProduto(true);
      await ProdutoService.excluirProdutoSemVendas(produtoParaExcluir.id, loja.id);
      const idRemovido = produtoParaExcluir.id;
      const nomeRemovido = produtoParaExcluir.nome;
      setProdutos((prev) => prev.filter((p) => p.id !== idRemovido));
      setProdutoParaExcluir(null);
      mostrarSucesso(`"${nomeRemovido}" foi excluído permanentemente com sucesso.`, 'Item Excluído');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível excluir este item.';
      mostrarErro(msg, 'Exclusão Bloqueada');
    } finally {
      setExcluindoProduto(false);
    }
  };

  return (
    <div className={`h-full md:h-auto md:min-h-full w-full overflow-hidden md:overflow-visible select-none ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
      {/* 1. VISUALIZAÇÃO MOBILE EXCLUSIVA (TELAS 001 A 020) */}
      <div className="block md:hidden h-full overflow-hidden">
        <ProdutosMobile
          produtos={produtos}
          produtosComHistoricoIds={produtosComHistoricoIds}
          onProdutoExcluido={(produtoId) => setProdutos((prev) => prev.filter((p) => p.id !== produtoId))}
          categorias={categorias}
          carregando={carregando}
          onRecarregar={carregarProdutos}
          mapaAnunciosMl={mapaAnunciosMl}
          mapaAnunciosShopee={mapaAnunciosShopee}
          shopIdShopee={shopIdShopee}
          mlConectado={mlConectado}
          shopeeConectada={shopeeConectada}
          onRecarregarAnunciosMl={carregarProdutos}
          onAbrirPublicarMassaMl={mlConectado ? handleAbrirPublicarMassaMl : undefined}
          onAbrirPublicarMassaShopee={shopeeConectada ? handleAbrirPublicarMassaShopee : undefined}
          onToggleDestaque={toggleDestaque}
        />
      </div>

      {/* 2. VISUALIZAÇÃO DESKTOP (UNIFICADA COM DESIGN SYSTEM) */}
      <div className={`hidden md:flex flex-col min-h-full w-full font-sans ${isDark ? 'bg-[#08131A] text-white' : 'bg-slate-100 text-black'}`}>
        {/* Header Superior */}
        <div className={`p-4 md:p-6 border-b space-y-4 backdrop-blur ${isDark ? 'border-slate-800 bg-[#08131A]' : 'border-slate-300 bg-slate-100'}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className={`p-2.5 rounded-xl border transition cursor-pointer ${isDark ? 'bg-[#000000] border-slate-700 hover:bg-slate-900 text-white' : 'bg-white border-2 border-slate-300 hover:bg-slate-50 text-black'}`}
              title="Voltar"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className={`text-2xl font-black flex items-center gap-2 ${isDark ? 'text-white' : 'text-black'}`}>
                <Package className="w-6 h-6 text-emerald-500" />
                <span>Produtos & Serviços</span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${isDark ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-emerald-100 text-emerald-900 border-2 border-emerald-400'}`}>
                  {produtos.length}
                </span>
              </h1>
              <p className={`text-sm leading-relaxed mt-0.5 ${isDark ? 'text-slate-300' : 'text-black font-semibold'}`}>
                Gerencie seus produtos e serviços, dê entrada em compras, controle custos e agendamentos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Botões Publicar em Massa condicionais (somente se a conta estiver conectada) */}
            {permissions.podeCadastrarAlterarProdutos && mlConectado && (
              <button
                type="button"
                disabled={verificandoConexaoMl}
                onClick={() => handleAbrirPublicarMassaMl()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#FFE600] hover:bg-[#F5DC00] border border-amber-400/70 text-black text-xs font-semibold transition cursor-pointer shadow-sm disabled:opacity-50 whitespace-nowrap"
                title="Publicar vários produtos em lote no Mercado Livre"
              >
                <ShoppingBag className="w-4 h-4 text-black" />
                <span>Publicar em Massa no ML</span>
              </button>
            )}

            {permissions.podeCadastrarAlterarProdutos && shopeeConectada && (
              <button
                type="button"
                disabled={verificandoConexaoShopee}
                onClick={() => void handleAbrirPublicarMassaShopee()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#EE4D2D] hover:bg-[#D73211] text-white text-xs font-semibold transition cursor-pointer shadow-sm disabled:opacity-50 whitespace-nowrap"
                title="Publicar vários produtos em lote na Shopee"
              >
                <Store className="w-4 h-4 text-white" />
                <span>Publicar em Massa na Shopee</span>
              </button>
            )}

            {/* Botão Gerenciar Categorias */}
            {permissions.podeCadastrarAlterarProdutos && (
              <button
                type="button"
                onClick={() => setModalCategorias(true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer shadow-sm whitespace-nowrap ${isDark ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white' : 'bg-slate-200 hover:bg-slate-300 border-slate-300 text-black'}`}
                title="Gerenciar Categorias de Produtos"
              >
                <FolderPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Categorias</span>
              </button>
            )}

            {/* Botão Novo Produto / Serviço */}
            {permissions.podeCadastrarAlterarProdutos && (
              <Link
                to="/products/create"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-300 hover:bg-emerald-400 active:bg-emerald-500 text-black border border-emerald-400 shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-black" />
                <span>+ Novo Produto / Serviço</span>
              </Link>
            )}
          </div>
        </div>

        {/* Cards de Métricas de Estoque - Centralizados e Tipografia Padronizada */}
        {(() => {
          const controlaEstoque = loja?.configuracoes_extras?.controlar_estoque !== false && loja?.configuracoes_extras?.geral?.controlar_estoque !== false;
          return (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
                isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
              }`}>
                <span className={`text-xs font-bold uppercase tracking-wider block text-center ${isDark ? 'text-slate-300' : 'text-black font-extrabold'}`}>
                  Total de Itens
                </span>
                <span className={`text-lg sm:text-xl font-black tracking-tight block text-center font-mono ${isDark ? 'text-white' : 'text-black'}`}>
                  {produtos.length} itens
                </span>
              </div>

              <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
                isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
              }`}>
                <span className={`text-xs font-bold uppercase tracking-wider block text-center ${isDark ? 'text-slate-300' : 'text-black font-extrabold'}`}>
                  Estoque Físico Total
                </span>
                {controlaEstoque ? (
                  <span className={`text-lg sm:text-xl font-black tracking-tight block text-center font-mono ${isDark ? 'text-white' : 'text-black'}`}>
                    {totalItensEstoque} un
                  </span>
                ) : (
                  <span className={`text-sm leading-relaxed font-semibold block pt-1 text-center ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Sem controle de estoque
                  </span>
                )}
              </div>

              <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
                isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
              }`}>
                <span className={`text-xs font-bold uppercase tracking-wider block text-center ${isDark ? 'text-slate-300' : 'text-black font-extrabold'}`}>
                  Valor em Venda (Varejo)
                </span>
                {controlaEstoque ? (
                  <span className={`text-lg sm:text-xl font-black tracking-tight block text-center font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                    {formatarMoeda(valorTotalEstoque)}
                  </span>
                ) : (
                  <span className={`text-sm leading-relaxed font-semibold block pt-1 text-center ${isDark ? 'text-slate-300' : 'text-black'}`}>
                    Sem controle de estoque
                  </span>
                )}
              </div>

              {permissions.podeVerPrecoCusto && (
                <div className={`rounded-2xl p-3.5 shadow-sm text-center flex flex-col items-center justify-center space-y-1 ${
                  isDark ? 'bg-[#000000] border border-slate-700' : 'bg-white border-2 border-slate-300'
                }`}>
                  <span className={`text-xs font-bold uppercase tracking-wider block text-center ${isDark ? 'text-slate-300' : 'text-black font-extrabold'}`}>
                    Valor em Custo
                  </span>
                  {controlaEstoque ? (
                    <span className={`text-lg sm:text-xl font-black tracking-tight block text-center font-mono ${isDark ? 'text-white' : 'text-black'}`}>
                      {formatarMoeda(valorCustoEstoque)}
                    </span>
                  ) : (
                    <span className={`text-sm leading-relaxed font-semibold block pt-1 text-center ${isDark ? 'text-slate-300' : 'text-black'}`}>
                      Sem controle de estoque
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Área dividida em duas partes iguais: Busca (esquerda) e Filtros (direita) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          {/* Parte 1: Área de Busca (50%) */}
          <div className="relative w-full">
            <Search className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
            <input
              type="text"
              placeholder="Buscar por nome, código SKU ou código de barras..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className={`w-full rounded-xl pl-10 pr-9 py-2 text-xs transition shadow-sm focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium ${
                isDark
                  ? 'bg-[#000000] border border-slate-700 text-white placeholder-slate-400 focus:border-emerald-500'
                  : 'bg-white border-2 border-slate-300 text-black placeholder-slate-400 focus:border-emerald-600 font-semibold'
              }`}
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-black'}`}
                title="Limpar busca"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Parte 2: Área reservada para Filtros (50%) - Botão e Chips na MESMA LINHA */}
          <div className="flex items-center gap-2 flex-wrap min-h-[38px]">
            <button
              type="button"
              onClick={() => setModalFiltroAberto(true)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shadow-sm shrink-0 ${
                temFiltroAtivo
                  ? isDark
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 shadow-md'
                    : 'bg-slate-200 hover:bg-slate-300 border-2 border-slate-400 text-black font-semibold'
                  : isDark
                  ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                  : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
              }`}
              title="Filtrar por Categoria, Estoque e Ativo"
            >
              <Filter className={`w-4 h-4 ${temFiltroAtivo ? (isDark ? 'text-white' : 'text-black') : isDark ? 'text-slate-400' : 'text-black'}`} />
              <span>Filtros</span>
              {qtdFiltrosAtivos > 0 && (
                <span className={`w-5 h-5 rounded-full font-black text-[10px] flex items-center justify-center shadow-xs ${isDark ? 'bg-white text-emerald-800' : 'bg-slate-800 text-white'}`}>
                  {qtdFiltrosAtivos}
                </span>
              )}
            </button>

            {/* Chips dos Filtros Selecionados na MESMA linha logo à direita de Filtros */}
            {categoriasPrincipaisFiltro
              .filter(cat => cat.todosIds.some(id => categoriasFiltro.includes(id)))
              .map((catPrincipal) => (
                <div
                  key={catPrincipal.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs shrink-0 animate-in fade-in ${
                    isDark
                      ? 'bg-[#000000] text-emerald-400 border border-emerald-500/50'
                      : 'bg-white text-emerald-800 border-2 border-emerald-300'
                  }`}
                >
                  <span>{catPrincipal.icone ? `${catPrincipal.icone} ` : ''}{catPrincipal.nome}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoriasFiltro(prev => prev.filter(id => !catPrincipal.todosIds.includes(id)));
                      setSubcategoriaFiltro(null);
                      setGrupoFiltro(null);
                    }}
                    className="p-0.5 rounded-md hover:opacity-80 transition cursor-pointer"
                    title={`Remover filtro ${catPrincipal.nome}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

            {subcategoriaFiltro && (() => {
              const subNome = categorias.find(c => c.id === subcategoriaFiltro)?.nome;
              if (!subNome) return null;
              return (
                <div
                  key={`chip-sub-${subcategoriaFiltro}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs shrink-0 animate-in fade-in ${
                    isDark
                      ? 'bg-[#000000] text-emerald-400 border border-emerald-500/50'
                      : 'bg-white text-emerald-800 border-2 border-emerald-300'
                  }`}
                >
                  <span>{subNome}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSubcategoriaFiltro(null);
                      setGrupoFiltro(null);
                    }}
                    className="p-0.5 rounded-md hover:opacity-80 transition cursor-pointer"
                    title={`Remover filtro ${subNome}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })()}

            {grupoFiltro && (() => {
              const grpNome = categorias.find(c => c.id === grupoFiltro)?.nome;
              if (!grpNome) return null;
              return (
                <div
                  key={`chip-grp-${grupoFiltro}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs shrink-0 animate-in fade-in ${
                    isDark
                      ? 'bg-[#000000] text-emerald-400 border border-emerald-500/50'
                      : 'bg-white text-emerald-800 border-2 border-emerald-300'
                  }`}
                >
                  <span>{grpNome}</span>
                  <button
                    type="button"
                    onClick={() => setGrupoFiltro(null)}
                    className="p-0.5 rounded-md hover:opacity-80 transition cursor-pointer"
                    title={`Remover filtro ${grpNome}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })()}

            {filtroEstoque !== 'todos' && (
              <div className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs shrink-0 animate-in fade-in ${
                isDark
                  ? 'bg-[#000000] text-indigo-400 border border-indigo-500/50'
                  : 'bg-white text-indigo-900 border-2 border-indigo-300'
              }`}>
                <span>{filtroEstoque === 'baixo' ? 'Estoque Baixo' : 'Sem Estoque'}</span>
                <button
                  type="button"
                  onClick={() => setFiltroEstoque('todos')}
                  className="p-0.5 rounded-md hover:opacity-80 transition cursor-pointer"
                  title="Remover filtro de estoque"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {filtroAtivo !== 'todos' && (
              <div className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs shrink-0 animate-in fade-in ${
                isDark
                  ? 'bg-[#000000] text-teal-400 border border-teal-500/50'
                  : 'bg-white text-teal-900 border-2 border-teal-300'
              }`}>
                <span>{filtroAtivo === 'ativos' ? 'Ativos' : 'Inativos'}</span>
                <button
                  type="button"
                  onClick={() => setFiltroAtivo('todos')}
                  className="p-0.5 rounded-md hover:opacity-80 transition cursor-pointer"
                  title="Remover filtro de status"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {filtroMl !== 'todos' && (
              <div className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold shadow-xs shrink-0 animate-in fade-in ${
                isDark
                  ? 'bg-[#000000] text-amber-300 border border-amber-400/60'
                  : 'bg-amber-50 text-amber-950 border-2 border-amber-400'
              }`}>
                <span>{filtroMl === 'publicados' ? 'Publicados no ML' : 'Não publicados no ML'}</span>
                <button
                  type="button"
                  onClick={() => setFiltroMl('todos')}
                  className="p-0.5 rounded-md hover:opacity-80 transition cursor-pointer"
                  title="Remover filtro do Mercado Livre"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Grid / Tabela de Produtos no fluxo principal da página */}
      <div className="flex-1 p-4 md:p-6 flex flex-col">
        {carregando ? (
          <div className={`text-center py-16 text-sm leading-relaxed ${isDark ? 'text-slate-300' : 'text-black'}`}>Carregando estoque...</div>
        ) : produtosFiltrados.length === 0 ? (
          <div className={`text-center py-16 text-sm leading-relaxed space-y-3 ${isDark ? 'text-slate-300' : 'text-black'}`}>
            <Package className="w-12 h-12 opacity-30 mx-auto" />
            <p>Nenhum produto cadastrado com esses filtros.</p>
            <Link
              to="/products/create"
              className={`inline-flex items-center gap-1.5 text-sm font-bold underline ${isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'}`}
            >
              <Plus className="w-4 h-4" />
              <span>+ Cadastrar Primeiro Produto ou Serviço</span>
            </Link>
          </div>
        ) : (
          <div className={`rounded-2xl shadow-sm overflow-x-auto lg:overflow-clip ${isDark ? 'bg-[#08131A] border-2 border-slate-400' : 'bg-slate-100 border-2 border-slate-300'}`}>
            <table className={`w-full table-fixed text-left text-xs border-collapse ${isDark ? 'text-white' : 'text-black'}`}>
              <thead className={`sticky top-0 z-20 shadow-xs border-b uppercase text-[10px] tracking-wider font-extrabold ${isDark ? 'bg-[#000000] text-white border-slate-700' : 'bg-white text-black border-slate-300'}`}>
                <tr>
                  <th className="pl-4 pr-2.5 py-3">Produto</th>
                  <th className="px-2.5 py-3 w-[136px] xl:w-[160px]">Categoria</th>
                  <th className="px-2.5 py-3 w-[92px] xl:w-[104px] whitespace-nowrap">Varejo</th>
                  {atacadoLojaAtivo && <th className="px-2.5 py-3 w-[112px] xl:w-[128px] whitespace-nowrap">Atacado</th>}
                  <th className="px-2.5 py-3 w-[192px] xl:w-[214px]">Estoque Atual</th>
                  <th className="px-2 py-3 w-[68px] xl:w-[76px] text-center">Ativo</th>
                  <th className="px-2 py-3 w-[78px] xl:w-[86px] text-center whitespace-nowrap">Catálogo</th>
                  <th className={`pl-2.5 pr-4 py-3 text-right whitespace-nowrap ${mlConectado || shopeeConectada ? 'w-[180px] xl:w-[198px]' : 'w-[144px] xl:w-[160px]'}`}>Ações</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDark ? 'divide-slate-800 bg-[#000000]' : 'divide-slate-200 bg-white'}`}>
                  {produtosFiltrados.map((produto) => {
                    const fotoUrl = produto.fotos_urls?.[0];
                    const estoqueQtd = getEstoqueReal(produto);
                    const estoqueBaixo = estoqueQtd <= Number(produto.estoque_minimo_alerta || 0);
                    const temVariacoesGrade = Boolean(produto.tem_variacoes && Array.isArray(produto.variacoes) && produto.variacoes.length > 0);
                    const anunciosMl = mapaAnunciosMl[produto.id] || [];
                    const anuncioPrincipalMl = anunciosMl.find((a) => a.status_anuncio === 'active') || anunciosMl[0] || null;
                    const anunciosShopee = mapaAnunciosShopee[produto.id] || [];
                    const anuncioPrincipalShopee = anunciosShopee.find((a) => a.status_anuncio === 'active') || anunciosShopee[0] || null;
                    const possuiMarketplaceVinculado = Boolean(anuncioPrincipalMl || anuncioPrincipalShopee);
                    const codigoMlLimpo = anuncioPrincipalMl ? anuncioPrincipalMl.ml_item_id.replace(/^MLB-?/i, '') : '';
                    const urlAnuncioMl = anuncioPrincipalMl
                      ? obterPermalinkAnuncioMl(anuncioPrincipalMl.permalink, anuncioPrincipalMl.ml_item_id)
                      : '';
                    const urlAnuncioShopee = anuncioPrincipalShopee
                      ? obterPermalinkAnuncioShopee(anuncioPrincipalShopee.permalink, anuncioPrincipalShopee.ml_item_id, shopIdShopee)
                      : '';
                    const statusMl = anuncioPrincipalMl?.status_anuncio || '';
                    const classeBadgeMl =
                      statusMl === 'active'
                        ? isDark
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 hover:bg-emerald-500/30'
                          : 'bg-emerald-100 text-emerald-900 border-2 border-emerald-400 hover:bg-emerald-200'
                        : statusMl === 'paused' || statusMl === 'under_review'
                        ? isDark
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 hover:bg-amber-500/30'
                          : 'bg-amber-100 text-amber-900 border-2 border-amber-400 hover:bg-amber-200'
                        : isDark
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/50 hover:bg-rose-500/30'
                        : 'bg-rose-100 text-rose-900 border-2 border-rose-400 hover:bg-rose-200';
                    const categoriaCaminhoCompleto =
                      obterCaminhoCompletoCategoria(
                        categorias,
                        produto.categoria_id,
                        obterSubcategoriaIdProduto(produto, loja?.id),
                        obterSubSubcategoriaIdProduto(produto, loja?.id),
                        loja?.id
                      ) ||
                      produto.categoria?.nome ||
                      'Geral';
                    const categoriaUltimoNivel =
                      obterTextoBadgeCategoriaProduto(produto, categorias, loja?.id) ||
                      produto.categoria?.nome ||
                      'Geral';

                    return (
                      <tr key={produto.id} className={`transition group ${isDark ? 'hover:bg-slate-900/60' : 'hover:bg-slate-50'}`}>
                        <td className="pl-4 pr-2.5 py-3 align-middle">
                          <div
                            onClick={() => setProdutoDetalhes(produto)}
                            className="flex items-center gap-3 cursor-pointer group/prod select-none"
                            title="Clique para ver ficha completa e detalhes do produto"
                          >
                            {/* 🔴 [ALTERAÇÃO] Exibe miniatura do produto inteira sem corte (object-contain) */}
                            {fotoUrl ? (
                              <img
                                src={fotoUrl}
                                alt={produto.nome}
                                className={`w-11 h-11 rounded-xl object-contain p-1 shrink-0 group-hover/prod:scale-105 transition duration-150 ${isDark ? 'bg-white/5 border border-slate-700 group-hover/prod:border-emerald-500' : 'bg-slate-100/80 border border-slate-300 group-hover/prod:border-emerald-600'}`}
                              />
                            ) : (
                              <div
                                className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center p-1 group-hover/prod:scale-105 transition duration-150 select-none ${
                                  isDark
                                    ? 'bg-slate-800 border border-slate-700 text-slate-500 group-hover/prod:border-emerald-500'
                                    : 'bg-slate-100 border border-slate-200 text-slate-400 group-hover/prod:border-emerald-600'
                                }`}
                              >
                                <span className="text-[10px] sm:text-xs font-medium text-center leading-tight select-none">Sem foto</span>
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`font-semibold text-sm leading-snug line-clamp-2 break-words group-hover/prod:underline transition ${isDark ? 'text-white group-hover/prod:text-emerald-400' : 'text-black group-hover/prod:text-emerald-700'}`}>
                                  {produto.nome}
                                </span>
                                {produto.exclusivo_combo && (
                                  <span
                                    title="Item visível apenas para compor Kits / Combos"
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                      isDark
                                        ? 'bg-slate-800 text-slate-200 border border-slate-700'
                                        : 'bg-slate-100 text-black border border-slate-300'
                                    }`}
                                  >
                                    Exclusivo Combo
                                  </span>
                                )}
                              </div>
                              {possuiMarketplaceVinculado && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {anuncioPrincipalMl && (
                                    <>
                                      <a
                                        href={urlAnuncioMl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        title={`Abrir anúncio ${anuncioPrincipalMl.ml_item_id} (${obterLabelStatusMl(statusMl)}) no Mercado Livre`}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black font-mono transition ${classeBadgeMl}`}
                                      >
                                        <span>
                                          ML • #{codigoMlLimpo}
                                          {anunciosMl.length > 1 ? ` (+${anunciosMl.length - 1})` : ''}
                                        </span>
                                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                      </a>
                                      {urlAnuncioMl && (
                                        <a
                                          href={urlAnuncioMl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          title="Ver anúncio publicado no Mercado Livre"
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition ${
                                            isDark
                                              ? 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200'
                                              : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'
                                          }`}
                                        >
                                          <span>Ver no Mercado Livre</span>
                                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                        </a>
                                      )}
                                      {permissions.podeCadastrarAlterarProdutos && (
                                        <button
                                          type="button"
                                          disabled={desvinculandoMlId === anuncioPrincipalMl.id}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDesvincularAnuncioLinha(anuncioPrincipalMl, produto.nome);
                                          }}
                                          title={`Desvincular anúncio #${anuncioPrincipalMl.ml_item_id} do Mercado Livre`}
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium transition cursor-pointer disabled:opacity-50 ${
                                            isDark
                                              ? 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300'
                                              : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'
                                          }`}
                                        >
                                          <Unlink className="w-2.5 h-2.5 shrink-0" />
                                          <span>Desvincular do ML</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                  {anuncioPrincipalShopee && (
                                    <>
                                      <a
                                        href={urlAnuncioShopee || '#'}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (!urlAnuncioShopee) e.preventDefault();
                                        }}
                                        title={`Shopee #${anuncioPrincipalShopee.ml_item_id} (${obterLabelStatusMl(anuncioPrincipalShopee.status_anuncio)})`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black font-mono bg-[#EE4D2D]/15 text-[#EE4D2D] border border-[#EE4D2D]/40 hover:bg-[#EE4D2D]/25 transition"
                                      >
                                        <span>
                                          Shopee • #{anuncioPrincipalShopee.ml_item_id}
                                          {anunciosShopee.length > 1 ? ` (+${anunciosShopee.length - 1})` : ''}
                                        </span>
                                        {urlAnuncioShopee && <ExternalLink className="w-2.5 h-2.5 shrink-0" />}
                                      </a>
                                      {permissions.podeCadastrarAlterarProdutos && (
                                        <button
                                          type="button"
                                          disabled={desvinculandoShopeeId === anuncioPrincipalShopee.id}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleDesvincularAnuncioShopeeLinha(anuncioPrincipalShopee, produto.nome);
                                          }}
                                          title={`Desvincular anúncio #${anuncioPrincipalShopee.ml_item_id} da Shopee`}
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-medium transition cursor-pointer disabled:opacity-50 ${
                                            isDark
                                              ? 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300'
                                              : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black'
                                          }`}
                                        >
                                          <Unlink className="w-2.5 h-2.5 shrink-0" />
                                          <span>Desvincular Shopee</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td
                          className={`px-2.5 py-3 font-bold align-middle ${isDark ? 'text-slate-200' : 'text-black'}`}
                          title={categoriaCaminhoCompleto}
                        >
                          <span className="line-clamp-2 break-words text-xs leading-snug">{categoriaUltimoNivel}</span>
                        </td>

                        <td className={`px-2.5 py-3 font-extrabold font-mono whitespace-nowrap align-middle ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                          {formatarMoeda(produto.preco_venda_varejo)}
                        </td>

                        {atacadoLojaAtivo && (
                          <td className={`px-2.5 py-3 font-bold font-mono align-middle ${isDark ? 'text-white' : 'text-black'}`}>
                            {produto.tipo_item === 'servico' ? (
                              <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>-</span>
                            ) : produto.preco_venda_atacado ? (
                              <div className="leading-tight">
                                <span className="font-bold font-mono whitespace-nowrap">
                                  {formatarMoeda(produto.preco_venda_atacado)}
                                </span>
                                <span className={`block text-[11px] font-sans font-medium leading-tight ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                  ({produto.qtd_minima_atacado}+ un)
                                </span>
                              </div>
                            ) : (
                              <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>-</span>
                            )}
                          </td>
                        )}

                        {/* Estoque Atual e Botões de Ação Padronizados */}
                        <td className="px-2.5 py-3 align-middle">
                          {produto.tipo_item === 'servico' ? (
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`px-2 py-0.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                                  isDark
                                    ? 'bg-slate-800/60 text-slate-400 border border-slate-700/80'
                                    : 'bg-slate-100 text-slate-500 border border-slate-200'
                                }`}
                              >
                                Serviço
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`px-2 py-0.5 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 ${
                                  estoqueQtd <= 0
                                    ? isDark ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40' : 'bg-rose-50 text-rose-700 border-2 border-rose-300'
                                    : estoqueBaixo
                                    ? isDark ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' : 'bg-amber-50 text-amber-800 border-2 border-amber-300'
                                    : isDark
                                    ? 'bg-[#000000] text-white border border-slate-700'
                                    : 'bg-white text-black border-2 border-slate-300'
                                }`}
                              >
                                {estoqueBaixo && <AlertTriangle className="w-3 h-3 text-amber-400" />}
                                <span>{estoqueQtd} {normalizarSiglaUnidade(produto.tipo_unidade, 'lower')}</span>
                              </span>

                              {/* 1. Botão de Entrada Rápida de Estoque (Sempre primeiro) */}
                              {permissions.podeGerenciarEstoque && (
                                <button
                                  type="button"
                                  onClick={() => setProdutoEstoqueAlvo(produto)}
                                  className={`px-1.5 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer shadow-xs shrink-0 ${
                                    isDark
                                      ? 'bg-[#000000] hover:bg-slate-900 border border-emerald-500/50 text-emerald-400'
                                      : 'bg-white hover:bg-slate-50 border-2 border-emerald-300 text-emerald-800'
                                  }`}
                                  title="Dar entrada por compra ou ajustar estoque"
                                >
                                  <PackagePlus className="w-3 h-3 text-emerald-500" />
                                  <span>Entrada</span>
                                </button>
                              )}

                              {/* 2. Botão Grade (Segundo, quando houver variações) */}
                              {temVariacoesGrade && (
                                <button
                                  type="button"
                                  onClick={() => setProdutoGradeModal(produto)}
                                  className={`px-1.5 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer shadow-xs shrink-0 ${
                                    isDark
                                      ? 'bg-[#000000] hover:bg-slate-900 border border-indigo-500/50 text-indigo-300'
                                      : 'bg-white hover:bg-slate-50 border-2 border-indigo-300 text-indigo-900'
                                  }`}
                                  title="Ver estoque detalhado por cor, tamanho ou variação"
                                >
                                  <Layers className="w-3 h-3 text-indigo-500" />
                                  <span>Grade</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Status Ativo: Sim / Não */}
                        <td className="px-2 py-3 text-center align-middle">
                          {permissions.podeCadastrarAlterarProdutos ? (
                            <button
                              type="button"
                              onClick={() => toggleAtivo(produto.id, produto.ativo)}
                              className="cursor-pointer"
                              title={produto.ativo !== false ? 'Clique para desativar produto' : 'Clique para ativar produto'}
                            >
                              {produto.ativo !== false ? (
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold transition ${
                                  isDark
                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                                    : 'bg-emerald-50 text-emerald-800 border-2 border-emerald-300 hover:bg-emerald-100'
                                }`}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                  Sim
                                </span>
                              ) : (
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold transition ${
                                  isDark
                                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30'
                                    : 'bg-rose-50 text-rose-800 border-2 border-rose-300 hover:bg-rose-100'
                                }`}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                                  Não
                                </span>
                              )}
                            </button>
                          ) : (
                            produto.ativo !== false ? (
                              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                isDark
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                                  : 'bg-emerald-50 text-emerald-800 border-2 border-emerald-300'
                              }`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                Sim
                              </span>
                            ) : (
                              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                isDark
                                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                                  : 'bg-rose-50 text-rose-800 border-2 border-rose-300'
                              }`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                                Não
                              </span>
                            )
                          )}
                        </td>

                        <td className="px-2 py-3 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => setProdutoDetalhes(produto)}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              produto.exibir_catalogo
                                ? isDark ? 'text-emerald-400 hover:bg-emerald-500/20' : 'text-emerald-700 hover:bg-emerald-100'
                                : isDark ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-200'
                            }`}
                            title={`Visualizar detalhes do produto • ${produto.exibir_catalogo ? 'Visível no Catálogo' : 'Oculto do Catálogo'}`}
                          >
                            {produto.exibir_catalogo ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          </button>
                        </td>

                        <td className="pl-2.5 pr-4 py-3 text-right align-middle">
                          <div className="flex items-center justify-end gap-0.5 flex-nowrap">
                            {/* Botão Detalhar / Ver Ficha Técnica Completa */}
                            <button
                              type="button"
                              onClick={() => setProdutoDetalhes(produto)}
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                isDark
                                  ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                  : 'text-black hover:text-indigo-700 hover:bg-slate-200'
                              }`}
                              title="Ver Ficha Completa do Produto"
                            >
                              <Info className="w-4 h-4" />
                            </button>

                            {permissions.podeCadastrarAlterarProdutos && (
                              <>
                                {/* Botão Alterar / Editar Produto */}
                                <Link
                                  to={`/products/edit/${produto.id}`}
                                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    isDark
                                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                      : 'text-black hover:text-indigo-700 hover:bg-slate-200'
                                  }`}
                                  title="Alterar Produto"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </Link>

                                {/* Botão Clonar Produto / Serviço */}
                                <button
                                  type="button"
                                  onClick={() => navigate(`/products/new?clonar=${produto.id}`)}
                                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    isDark
                                      ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                                      : 'text-black hover:text-emerald-800 hover:bg-slate-200'
                                  }`}
                                  title="Clonar produto / serviço"
                                >
                                  <Copy className="w-4 h-4" />
                                </button>

                                {mlConectado && (
                                  <button
                                    type="button"
                                    disabled={verificandoConexaoMl}
                                    onClick={() => handleAbrirModalMercadoLivre(produto)}
                                    className={
                                      anuncioPrincipalMl
                                        ? 'p-1.5 rounded-lg transition cursor-pointer bg-[#FFE600] hover:bg-[#F5DC00] text-slate-950 border border-amber-500 shadow-xs'
                                        : `p-1.5 rounded-lg transition cursor-pointer ${
                                            isDark
                                              ? 'text-amber-400 hover:text-amber-300 hover:bg-amber-400/10'
                                              : 'text-amber-600 hover:text-amber-700 hover:bg-amber-50'
                                          }`
                                    }
                                    title={
                                      anuncioPrincipalMl
                                        ? `Mercado Livre: ${anuncioPrincipalMl.ml_item_id} (${obterLabelStatusMl(statusMl)})`
                                        : 'Publicar ou vincular no Mercado Livre'
                                    }
                                  >
                                    <ShoppingBag
                                      className={`w-4 h-4 ${
                                        anuncioPrincipalMl ? 'text-[#2D3277] fill-[#2D3277]/15' : 'text-[#FFE600]'
                                      }`}
                                    />
                                  </button>
                                )}

                                {shopeeConectada && (
                                  <button
                                    type="button"
                                    disabled={verificandoConexaoShopee}
                                    onClick={() => handleAbrirModalShopee(produto)}
                                    className={
                                      anuncioPrincipalShopee
                                        ? 'p-1.5 rounded-lg transition cursor-pointer bg-[#EE4D2D] hover:bg-[#D73211] text-white shadow-xs'
                                        : `p-1.5 rounded-lg transition cursor-pointer ${
                                            isDark
                                              ? 'text-[#EE4D2D] hover:bg-[#EE4D2D]/15'
                                              : 'text-[#EE4D2D] hover:bg-orange-50'
                                          }`
                                    }
                                    title={
                                      anuncioPrincipalShopee
                                        ? `Shopee: #${anuncioPrincipalShopee.ml_item_id} (${obterLabelStatusMl(anuncioPrincipalShopee.status_anuncio)})`
                                        : 'Publicar ou vincular na Shopee'
                                    }
                                  >
                                    <Store className={`w-4 h-4 ${anuncioPrincipalShopee ? 'text-white' : 'text-[#EE4D2D]'}`} />
                                  </button>
                                )}

                                <button
                                  onClick={() => toggleDestaque(produto.id, produto.destaque)}
                                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                                    produto.destaque ? 'text-amber-400' : isDark ? 'text-slate-500 hover:text-white' : 'text-slate-400 hover:text-black'
                                  }`}
                                  title={produto.destaque ? 'Produto em Destaque' : 'Destacar Produto'}
                                >
                                  <Star className="w-4 h-4 fill-current" />
                                </button>

                                {!produto.ativo && !produtosComHistoricoIds.has(produto.id) && (
                                  <button
                                    type="button"
                                    onClick={() => setProdutoParaExcluir(produto)}
                                    className="p-1.5 rounded-lg transition cursor-pointer text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                                    title="Excluir permanentemente item inativo sem vendas ou agendamentos"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
        )}
      </div>
      {/* Fim da visualização desktop */}
      </div>

      {/* Modal Gerenciar Categorias */}
      <ModalGerenciarCategorias
        isOpen={modalCategorias}
        onClose={() => setModalCategorias(false)}
        categorias={categorias}
        onCategoriasAtualizadas={carregarProdutos}
      />

      {/* Modal Entrada de Estoque */}
      <ModalEntradaEstoque
        isOpen={!!produtoEstoqueAlvo}
        onClose={() => setProdutoEstoqueAlvo(null)}
        produto={produtoEstoqueAlvo}
        onEstoqueAtualizado={carregarProdutos}
      />

      {/* Modal Detalhes do Produto (Ficha Técnica Completa) */}
      <ModalDetalhesProduto
        isOpen={!!produtoDetalhes}
        onClose={() => setProdutoDetalhes(null)}
        produto={produtoDetalhes}
        apenasGrade={false}
        breadcrumbCaminho={
          produtoDetalhes
            ? obterCaminhoCompletoCategoria(
                categorias,
                produtoDetalhes.categoria_id,
                obterSubcategoriaIdProduto(produtoDetalhes, loja?.id),
                obterSubSubcategoriaIdProduto(produtoDetalhes, loja?.id),
                loja?.id
              ) || produtoDetalhes.categoria?.nome || 'Geral'
            : undefined
        }
      />

      {/* Modal Exclusivo de Detalhar Grade (Item 4) */}
      <ModalDetalhesProduto
        isOpen={!!produtoGradeModal}
        onClose={() => setProdutoGradeModal(null)}
        produto={produtoGradeModal}
        apenasGrade={true}
      />

      {/* Modal de Confirmação de Exclusão Segura (apenas itens inativos sem histórico) */}
      <ModalConfirmacaoExclusao
        isOpen={!!produtoParaExcluir}
        onClose={() => {
          if (!excluindoProduto) setProdutoParaExcluir(null);
        }}
        onConfirmar={handleConfirmarExclusaoProduto}
        titulo="Excluir Item Permanentemente?"
        itemNome={produtoParaExcluir?.nome}
        mensagem={`Deseja excluir permanentemente "${produtoParaExcluir?.nome || ''}"?`}
        descricao="Esta ação é irreversível e removerá o cadastro e suas dependências estruturais (como variações e vínculos de combo) do sistema."
        textoConfirmar="Excluir Permanentemente"
        textoCancelar="Cancelar"
        carregando={excluindoProduto}
      />

      {/* Modal Integração Mercado Livre */}
      <ModalVincularAnuncioMl
        aberto={!!produtoMlModal}
        onFechar={() => setProdutoMlModal(null)}
        produto={produtoMlModal}
        lojaId={loja?.id || ''}
        isDark={isDark}
        onSucesso={carregarProdutos}
      />

      <ModalConectarMercadoLivre
        aberto={modalConectarMlAberto}
        onFechar={() => setModalConectarMlAberto(false)}
        lojaId={loja?.id || ''}
        nomeLoja={loja?.nome_fantasia}
      />

      {/* Modal Integração Shopee */}
      <ModalVincularAnuncioShopee
        aberto={!!produtoShopeeModal}
        onFechar={() => setProdutoShopeeModal(null)}
        produto={produtoShopeeModal}
        lojaId={loja?.id || ''}
        onSucesso={carregarProdutos}
      />

      <ModalConectarShopee
        aberto={modalConectarShopeeAberto}
        onFechar={() => setModalConectarShopeeAberto(false)}
        lojaId={loja?.id || ''}
        nomeLoja={loja?.nome_fantasia}
      />

      {/* Modal de Filtros de Produtos & Estoque */}
      {modalFiltroAberto && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalFiltroAberto(false);
          }}
        >
          <div className={`rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150 ${
            isDark ? 'bg-[#08131A] border-2 border-slate-400 text-white' : 'bg-slate-100 border-2 border-slate-300 text-black'
          }`}>
            {/* Cabeçalho do Modal */}
            <div className={`flex items-center justify-between border-b pb-3.5 ${
              isDark ? 'border-slate-700' : 'border-slate-300'
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shadow-xs shrink-0 ${
                  isDark ? 'bg-[#000000] border border-emerald-500/50 text-emerald-400' : 'bg-emerald-600 text-white'
                }`}>
                  <Filter className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-black text-base leading-tight ${isDark ? 'text-white' : 'text-black'}`}>Filtrar Produtos & Estoque</h3>
                  <p className={`text-sm leading-relaxed font-semibold ${isDark ? 'text-slate-200' : 'text-black'}`}>Escolha as categorias e a situação de estoque desejadas</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalFiltroAberto(false)}
                className={`p-1.5 rounded-xl transition cursor-pointer shadow-xs ${
                  isDark ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                }`}
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Opções de Filtro */}
            <div className="space-y-5">
              {/* Categoria */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                    Categoria
                  </label>
                  {(categoriasFiltro.length > 0 || subcategoriaFiltro || grupoFiltro) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCategoriasFiltro([]);
                        setSubcategoriaFiltro(null);
                        setGrupoFiltro(null);
                      }}
                      className={`text-[11px] hover:underline cursor-pointer font-black ${
                        isDark ? 'text-emerald-400 hover:text-emerald-300' : 'text-emerald-700 hover:text-emerald-800'
                      }`}
                    >
                      Limpar categorias
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCategoriasFiltro([]);
                      setSubcategoriaFiltro(null);
                      setGrupoFiltro(null);
                    }}
                    className={`p-2.5 rounded-xl text-xs font-black text-left transition cursor-pointer flex items-center justify-between shadow-xs ${
                      categoriasFiltro.length === 0
                        ? 'bg-emerald-300 border border-emerald-400 text-black'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-black'
                    }`}
                  >
                    <span>Todas as Categorias</span>
                    {categoriasFiltro.length === 0 && <Check className="w-4 h-4 text-black shrink-0 ml-1" />}
                  </button>

                  {categoriasPrincipaisFiltro.map((c) => {
                    const isSelected = c.todosIds.some(id => categoriasFiltro.includes(id));
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSubcategoriaFiltro(null);
                          setGrupoFiltro(null);
                          setCategoriasFiltro(prev => {
                            if (isSelected) {
                              return prev.filter(id => !c.todosIds.includes(id));
                            } else {
                              return [...prev.filter(id => !c.todosIds.includes(id)), c.id];
                            }
                          });
                        }}
                        className={`p-2.5 rounded-xl text-xs font-black text-left transition cursor-pointer flex items-center justify-between truncate shadow-xs ${
                          isSelected
                            ? 'bg-emerald-300 border border-emerald-400 text-black'
                            : isDark
                            ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                            : 'bg-white hover:bg-slate-50 border border-slate-200 text-black'
                        }`}
                      >
                        <span className="truncate">{c.icone ? `${c.icone} ` : ''}{c.nome} ({c.qtdProdutos})</span>
                        {isSelected && <Check className="w-4 h-4 text-black shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>

                {/* Refinamento por Subcategoria e Grupo (Cascata Limpa em Grade de Cards) */}
                {(() => {
                  const arvore = obterArvoreCategorias(categorias, loja?.id);
                  const nosRaizElegiveis =
                    categoriasFiltro.length > 0
                      ? arvore.filter((catPai) =>
                          categoriasPrincipaisFiltro.some(
                            (cp) =>
                              cp.todosIds.includes(catPai.id) &&
                              cp.todosIds.some((id) => categoriasFiltro.includes(id))
                          )
                        )
                      : arvore;

                  const subcategoriasDisponiveis = nosRaizElegiveis.flatMap((n) => n.subcategorias);
                  if (subcategoriasDisponiveis.length === 0) return null;

                  const subSelecionada = subcategoriaFiltro
                    ? subcategoriasDisponiveis.find((s) => s.id === subcategoriaFiltro) || null
                    : null;
                  const gruposDisponiveis = subSelecionada?.subcategorias || [];

                  return (
                    <div className="pt-3 space-y-4">
                      {/* REFINAR POR SUBCATEGORIA */}
                      <div className="space-y-2">
                        <label className={`text-xs font-black uppercase tracking-wider block ${isDark ? 'text-white' : 'text-black'}`}>
                          Refinar por Subcategoria
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSubcategoriaFiltro(null);
                              setGrupoFiltro(null);
                            }}
                            className={`p-3 rounded-xl text-xs text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 shadow-xs ${
                              subcategoriaFiltro === null
                                ? 'bg-emerald-300 border border-emerald-400 text-black font-semibold'
                                : isDark
                                ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white font-semibold'
                                : 'bg-white hover:bg-slate-50 border border-slate-200 text-black font-semibold'
                            }`}
                          >
                            <span className="leading-tight">Todas</span>
                            <span className={`text-[10px] ${subcategoriaFiltro === null ? 'text-black font-medium' : isDark ? 'text-slate-400 font-medium' : 'text-slate-600 font-medium'}`}>
                              Sem filtro
                            </span>
                          </button>

                          {subcategoriasDisponiveis.map((sub) => {
                            const subSel = subcategoriaFiltro === sub.id;
                            const qtdSub = produtos.filter((p) =>
                              produtoPertenceAoFiltroCategoria(p, sub.id, categorias, loja?.id)
                            ).length;
                            return (
                              <button
                                key={`est-sub-${sub.id}`}
                                type="button"
                                onClick={() => {
                                  setSubcategoriaFiltro(sub.id);
                                  setGrupoFiltro(null);
                                }}
                                className={`p-3 rounded-xl text-xs text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 shadow-xs ${
                                  subSel
                                    ? 'bg-emerald-300 border border-emerald-400 text-black font-semibold'
                                    : isDark
                                    ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white font-semibold'
                                    : 'bg-white hover:bg-slate-50 border border-slate-200 text-black font-semibold'
                                }`}
                              >
                                <span className="leading-tight line-clamp-2">{sub.nome}</span>
                                <span className={`text-[10px] ${subSel ? 'text-black font-medium' : isDark ? 'text-slate-400 font-medium' : 'text-slate-600 font-medium'}`}>
                                  {qtdSub === 1 ? '1 item' : `${qtdSub} itens`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* REFINAR POR GRUPO (Condicional à Subcategoria com Grupos) */}
                      {subSelecionada && gruposDisponiveis.length > 0 && (
                        <div className="space-y-2 pt-1 animate-in fade-in duration-150">
                          <label className={`text-xs font-black uppercase tracking-wider block ${isDark ? 'text-white' : 'text-black'}`}>
                            Refinar por Grupo
                          </label>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setGrupoFiltro(null)}
                              className={`p-3 rounded-xl text-xs text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 shadow-xs ${
                                grupoFiltro === null
                                  ? 'bg-emerald-300 border border-emerald-400 text-black font-semibold'
                                  : isDark
                                  ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white font-semibold'
                                  : 'bg-white hover:bg-slate-50 border border-slate-200 text-black font-semibold'
                              }`}
                            >
                              <span className="leading-tight">Todos os grupos</span>
                              <span className={`text-[10px] ${grupoFiltro === null ? 'text-black font-medium' : isDark ? 'text-slate-400 font-medium' : 'text-slate-600 font-medium'}`}>
                                Sem filtro
                              </span>
                            </button>

                            {gruposDisponiveis.map((grupo) => {
                              const gSel = grupoFiltro === grupo.id;
                              const qtdGrp = produtos.filter((p) =>
                                produtoPertenceAoFiltroCategoria(p, grupo.id, categorias, loja?.id)
                              ).length;
                              return (
                                <button
                                  key={`est-grp-${grupo.id}`}
                                  type="button"
                                  onClick={() => setGrupoFiltro(grupo.id)}
                                  className={`p-3 rounded-xl text-xs text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 shadow-xs ${
                                    gSel
                                      ? 'bg-emerald-300 border border-emerald-400 text-black font-semibold'
                                      : isDark
                                      ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white font-semibold'
                                      : 'bg-white hover:bg-slate-50 border border-slate-200 text-black font-semibold'
                                  }`}
                                >
                                  <span className="leading-tight line-clamp-2">{grupo.nome}</span>
                                  <span className={`text-[10px] ${gSel ? 'text-black font-medium' : isDark ? 'text-slate-400 font-medium' : 'text-slate-600 font-medium'}`}>
                                    {qtdGrp === 1 ? '1 item' : `${qtdGrp} itens`}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Situação do Estoque */}
              <div className="space-y-2">
                <label className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Situação do Estoque
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFiltroEstoque('todos')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroEstoque === 'todos'
                        ? 'bg-emerald-600 border border-emerald-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                    }`}
                  >
                    <span>Todos</span>
                    <span className={`text-[10px] ${filtroEstoque === 'todos' ? 'text-white font-bold' : isDark ? 'text-white font-semibold' : 'text-black font-medium'}`}>
                      Sem restrição
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroEstoque('baixo')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroEstoque === 'baixo'
                        ? 'bg-amber-600 border border-amber-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-amber-400'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-amber-900'
                    }`}
                  >
                    <span>⚠️ Estoque Baixo</span>
                    <span className={`text-[10px] ${filtroEstoque === 'baixo' ? 'text-white font-bold' : isDark ? 'text-amber-400 font-bold' : 'text-amber-800 font-bold'}`}>
                      {produtosAlertaEstoque.length} itens
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroEstoque('zerado')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroEstoque === 'zerado'
                        ? 'bg-rose-600 border border-rose-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-rose-400'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-rose-900'
                    }`}
                  >
                    <span>🚫 Sem Estoque</span>
                    <span className={`text-[10px] ${filtroEstoque === 'zerado' ? 'text-white font-bold' : isDark ? 'text-rose-400 font-bold' : 'text-rose-800 font-bold'}`}>
                      Zerados
                    </span>
                  </button>
                </div>
              </div>

              {/* Status do Produto (Ativo / Inativo) */}
              <div className="space-y-2">
                <label className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Status do Produto
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFiltroAtivo('todos')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroAtivo === 'todos'
                        ? 'bg-emerald-600 border border-emerald-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                    }`}
                  >
                    <span>Todos</span>
                    <span className={`text-[10px] ${filtroAtivo === 'todos' ? 'text-white font-bold' : isDark ? 'text-white font-semibold' : 'text-black font-medium'}`}>
                      Ativos e Inativos
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroAtivo('ativos')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroAtivo === 'ativos'
                        ? 'bg-emerald-600 border border-emerald-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-emerald-400'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-emerald-900'
                    }`}
                  >
                    <span>✅ Ativos</span>
                    <span className={`text-[10px] ${filtroAtivo === 'ativos' ? 'text-white font-bold' : isDark ? 'text-emerald-400 font-bold' : 'text-emerald-800 font-bold'}`}>
                      Habilitados
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroAtivo('inativos')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroAtivo === 'inativos'
                        ? 'bg-rose-600 border border-rose-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-rose-400'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-rose-900'
                    }`}
                  >
                    <span>🚫 Inativos</span>
                    <span className={`text-[10px] ${filtroAtivo === 'inativos' ? 'text-white font-bold' : isDark ? 'text-rose-400 font-bold' : 'text-rose-800 font-bold'}`}>
                      Desabilitados
                    </span>
                  </button>
                </div>
              </div>

              {/* Status no Mercado Livre */}
              <div className="space-y-2">
                <label className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-black'}`}>
                  Mercado Livre
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFiltroMl('todos')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroMl === 'todos'
                        ? 'bg-emerald-600 border border-emerald-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                    }`}
                  >
                    <span>Todos</span>
                    <span className={`text-[10px] ${filtroMl === 'todos' ? 'text-white font-bold' : isDark ? 'text-white font-semibold' : 'text-black font-medium'}`}>
                      Sem filtro ML
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroMl('publicados')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroMl === 'publicados'
                        ? 'bg-emerald-600 border border-emerald-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-emerald-400'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-emerald-900'
                    }`}
                  >
                    <span>Publicados no ML</span>
                    <span className={`text-[10px] ${filtroMl === 'publicados' ? 'text-white font-bold' : isDark ? 'text-emerald-400 font-bold' : 'text-emerald-800 font-bold'}`}>
                      Com anúncio ativo
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroMl('nao_publicados')}
                    className={`p-3 rounded-xl text-xs font-black text-center transition cursor-pointer flex flex-col items-center gap-1 shadow-xs ${
                      filtroMl === 'nao_publicados'
                        ? 'bg-amber-600 border border-amber-500 text-white'
                        : isDark
                        ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-amber-400'
                        : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-amber-900'
                    }`}
                  >
                    <span>Não publicados no ML</span>
                    <span className={`text-[10px] ${filtroMl === 'nao_publicados' ? 'text-white font-bold' : isDark ? 'text-amber-400 font-bold' : 'text-amber-800 font-bold'}`}>
                      Sem vínculo
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Rodapé do Modal */}
            <div className={`flex items-center justify-between pt-3.5 border-t ${
              isDark ? 'border-slate-700' : 'border-slate-300'
            }`}>
              <button
                type="button"
                onClick={() => {
                  setCategoriasFiltro([]);
                  setSubcategoriaFiltro(null);
                  setGrupoFiltro(null);
                  setFiltroEstoque('todos');
                  setFiltroAtivo('todos');
                  setFiltroMl('todos');
                }}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  isDark
                    ? 'bg-[#000000] hover:bg-slate-900 border border-slate-700 text-white'
                    : 'bg-white hover:bg-slate-50 border-2 border-slate-300 text-black'
                }`}
              >
                Limpar Filtros
              </button>

              <button
                type="button"
                onClick={() => setModalFiltroAberto(false)}
                className={`px-5 py-2.5 rounded-xl text-xs shadow-sm transition cursor-pointer ${
                  isDark
                    ? 'bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-black border border-emerald-500'
                    : 'bg-slate-100 hover:bg-slate-200 border border-slate-300 text-black font-semibold'
                }`}
              >
                Aplicar e Ver ({produtosFiltrados.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
