import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  FolderPlus,
  Edit2,
  Check,
  Loader2,
  AlertCircle,
  CornerDownRight,
  Tags,
  Sparkles,
  Upload,
  Globe,
  Image as ImageIcon,
  Link2
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { Categoria, Produto } from '../types';
import { ModalConfirmacaoExclusao } from './ModalConfirmacaoExclusao';
import { ModalPesquisaFotosInternet } from './ModalPesquisaFotosInternet';
import { uploadImagemComprimidaStorage } from '../utils/storageUpload';
import { espelharImagemParaStorage } from '../services/imagemStorageService';
import { obterNomeSegmentoLoja } from '../services/geminiService';
import {
  obterArvoreCategorias,
  salvarVinculoCategoriaPaiLocal,
  obterSubcategoriaIdProduto
} from '../utils/categoriasHierarquia';

interface ModalGerenciarCategoriasProps {
  isOpen: boolean;
  onClose: () => void;
  categorias: Categoria[];
  onCategoriasAtualizadas: () => void;
  onCategoriaCriada?: (novaCat: Categoria) => void;
  produtos?: Produto[];
}

interface SubcategoriaChip {
  id?: string;
  nome: string;
  imagem_url?: string | null;
  existenteVinculada?: boolean;
}

interface NichoSugestao {
  nome: string;
  categoriaPrincipal: string;
  subcategorias: string[];
}

const NICHOS_SUGESTOES: NichoSugestao[] = [
  {
    nome: 'Informática / TI',
    categoriaPrincipal: 'Serviços e Manutenção',
    subcategorias: ['Formatação', 'Limpeza Física', 'Troca de Peças', 'Suporte Remoto', 'Periféricos']
  },
  {
    nome: 'Barbearia / Salão',
    categoriaPrincipal: 'Cortes & Barba',
    subcategorias: ['Corte Masculino', 'Barba Terapia', 'Pezinho / Acabamento', 'Química / Pigmentação', 'Pomadas & Óleos']
  },
  {
    nome: 'Mercadinho / Alimentos',
    categoriaPrincipal: 'Mercearia & Alimentos',
    subcategorias: ['Bebidas', 'Laticínios', 'Padaria & Frios', 'Higiene & Limpeza', 'Hortifrúti']
  },
  {
    nome: 'Moda / Vestuário',
    categoriaPrincipal: 'Roupas & Acessórios',
    subcategorias: ['Camisetas', 'Bermudas & Calças', 'Vestidos', 'Calçados', 'Acessórios']
  },
  {
    nome: 'Oficina / Mecânica',
    categoriaPrincipal: 'Peças & Manutenção Automotiva',
    subcategorias: ['Troca de Óleo', 'Freios & Suspensão', 'Alinhamento & Balanceamento', 'Revisão Geral', 'Baterias']
  }
];

export const ModalGerenciarCategorias: React.FC<ModalGerenciarCategoriasProps> = ({
  isOpen,
  onClose,
  categorias,
  onCategoriasAtualizadas,
  onCategoriaCriada,
  produtos
}) => {
  const { loja } = useAuth();
  const { isDark } = useTheme();
  const [novoNome, setNovoNome] = useState('');
  const [imagemUrlPai, setImagemUrlPai] = useState<string | null>(null);
  const [inputSubcategoria, setInputSubcategoria] = useState('');
  const [subcategoriasForm, setSubcategoriasForm] = useState<SubcategoriaChip[]>([]);
  const [idsSubcategoriasRemovidas, setIdsSubcategoriasRemovidas] = useState<string[]>([]);
  const [categoriaParaVincularId, setCategoriaParaVincularId] = useState('');
  const [uploadingFotoAlvo, setUploadingFotoAlvo] = useState<string | null>(null);
  const [modalFotoInternetAlvo, setModalFotoInternetAlvo] = useState<
    | { tipo: 'pai' }
    | { tipo: 'subcategoria'; index: number; termo: string }
    | null
  >(null);
  const [salvando, setSalvando] = useState(false);
  const [categoriaEditando, setCategoriaEditando] = useState<Categoria | null>(null);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [erroMsg, setErroMsg] = useState<string | null>(null);
  const [contagemProdutosPorCat, setContagemProdutosPorCat] = useState<Record<string, number>>({});
  const [modalExclusao, setModalExclusao] = useState<{
    aberto: boolean;
    categoria: Categoria | null;
  }>({
    aberto: false,
    categoria: null
  });

  const segmentoLoja = useMemo(() => obterNomeSegmentoLoja(loja), [loja]);

  // Auxílio da Rubi IA para sugerir categorias do ramo
  const geminiAtivo = Boolean(
    loja?.gemini_api_key?.trim() ||
    loja?.configuracoes_extras?.ia?.gemini_api_key?.trim()
  );
  const [mostrarSugestoesNichos, setMostrarSugestoesNichos] = useState(false);

  const aplicarSugestaoNicho = (nicho: NichoSugestao) => {
    setNovoNome(nicho.categoriaPrincipal);
    setSubcategoriasForm(nicho.subcategorias.map((nome) => ({ nome })));
    setMostrarSugestoesNichos(false);
    setErroMsg(null);
  };

  const arvoreCategorias = useMemo(
    () => obterArvoreCategorias(categorias, loja?.id),
    [categorias, loja?.id]
  );

  const categoriasDisponiveisParaVincular = useMemo(() => {
    const idsNoForm = new Set(subcategoriasForm.map((s) => s.id).filter(Boolean));
    return arvoreCategorias.filter(
      (c) =>
        c.id !== categoriaEditando?.id &&
        (c.subcategorias || []).length === 0 &&
        !idsNoForm.has(c.id)
    );
  }, [arvoreCategorias, categoriaEditando?.id, subcategoriasForm]);

  useEffect(() => {
    if (!isOpen || !loja?.id) return;

    if (produtos && produtos.length > 0) {
      const mapa: Record<string, number> = {};
      produtos.forEach((p) => {
        if (p.categoria_id) {
          mapa[p.categoria_id] = (mapa[p.categoria_id] || 0) + 1;
        }
        const subId = obterSubcategoriaIdProduto(p, loja.id);
        if (subId && subId !== p.categoria_id) {
          mapa[subId] = (mapa[subId] || 0) + 1;
        }
      });
      setContagemProdutosPorCat(mapa);
      return;
    }

    let ativo = true;
    const carregarContagens = async () => {
      try {
        const { data } = await supabase
          .from('produtos')
          .select('id, categoria_id, subcategoria_id')
          .eq('loja_id', loja.id);
        if (!ativo || !data) return;
        const mapa: Record<string, number> = {};
        data.forEach((p: any) => {
          if (p.categoria_id) {
            mapa[p.categoria_id] = (mapa[p.categoria_id] || 0) + 1;
          }
          const subId = p.subcategoria_id || obterSubcategoriaIdProduto(p as Produto, loja.id);
          if (subId && subId !== p.categoria_id) {
            mapa[subId] = (mapa[subId] || 0) + 1;
          }
        });
        setContagemProdutosPorCat(mapa);
      } catch {
        // Fallback caso subcategoria_id ainda não exista no banco remoto
        const { data } = await supabase
          .from('produtos')
          .select('id, categoria_id')
          .eq('loja_id', loja.id);
        if (!ativo || !data) return;
        const mapa: Record<string, number> = {};
        data.forEach((p: any) => {
          if (p.categoria_id) {
            mapa[p.categoria_id] = (mapa[p.categoria_id] || 0) + 1;
          }
          const subId = obterSubcategoriaIdProduto(p as Produto, loja.id);
          if (subId && subId !== p.categoria_id) {
            mapa[subId] = (mapa[subId] || 0) + 1;
          }
        });
        setContagemProdutosPorCat(mapa);
      }
    };
    carregarContagens();
    return () => {
      ativo = false;
    };
  }, [isOpen, loja?.id, produtos, categorias]);

  const cancelarEdicao = () => {
    setCategoriaEditando(null);
    setNovoNome('');
    setImagemUrlPai(null);
    setInputSubcategoria('');
    setSubcategoriasForm([]);
    setIdsSubcategoriasRemovidas([]);
    setCategoriaParaVincularId('');
    setModalFotoInternetAlvo(null);
    setErroMsg(null);
  };

  const handleFecharModal = () => {
    cancelarEdicao();
    onCategoriasAtualizadas();
    onClose();
  };

  useRegisterOverlay(isOpen, handleFecharModal, 'modal-gerenciar-categorias', 'modal');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleFecharModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const adicionarChipsSubcategoria = () => {
    const bruto = inputSubcategoria.trim();
    if (!bruto) return;

    const partes = bruto
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (partes.length === 0) return;

    setSubcategoriasForm((prev) => {
      const existentes = new Set(prev.map((item) => item.nome.toLowerCase()));
      const novos: SubcategoriaChip[] = [];
      for (const nome of partes) {
        if (!existentes.has(nome.toLowerCase())) {
          existentes.add(nome.toLowerCase());
          novos.push({ nome });
        }
      }
      return [...prev, ...novos];
    });
    setInputSubcategoria('');
  };

  const removerChipSubcategoria = (index: number) => {
    setSubcategoriasForm((prev) => {
      const alvo = prev[index];
      if (alvo?.id && !alvo.existenteVinculada) {
        setIdsSubcategoriasRemovidas((ids) => [...ids, alvo.id!]);
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  const iniciarEdicaoCategoria = (catPai: Categoria) => {
    setCategoriaEditando(catPai);
    setNovoNome(catPai.nome);
    setImagemUrlPai(catPai.imagem_url || null);
    setInputSubcategoria('');
    setIdsSubcategoriasRemovidas([]);
    setCategoriaParaVincularId('');
    const filhas = (catPai.subcategorias || []).map((sub) => ({
      id: sub.id,
      nome: sub.nome,
      imagem_url: sub.imagem_url || null
    }));
    setSubcategoriasForm(filhas);
    setErroMsg(null);
  };

  const handleUploadFotoLocal = async (alvo: 'pai' | number, file?: File) => {
    if (!file || !loja?.id) return;
    const chaveAlvo = alvo === 'pai' ? 'pai' : `sub-${alvo}`;
    try {
      setUploadingFotoAlvo(chaveAlvo);
      setErroMsg(null);
      const url = await uploadImagemComprimidaStorage(loja.id, 'categorias', file, {
        maxDimension: 1024,
        quality: 0.8
      });
      if (alvo === 'pai') {
        setImagemUrlPai(url);
      } else {
        setSubcategoriasForm((prev) =>
          prev.map((item, idx) => (idx === alvo ? { ...item, imagem_url: url } : item))
        );
      }
    } catch {
      setErroMsg('Não foi possível enviar a imagem selecionada. Tente novamente.');
    } finally {
      setUploadingFotoAlvo(null);
    }
  };

  const handleSelecionarFotoInternet = async (urls: string[]) => {
    const urlSelecionada = urls?.[0];
    const alvo = modalFotoInternetAlvo;
    setModalFotoInternetAlvo(null);
    if (!urlSelecionada || !alvo || !loja?.id) return;

    const chaveAlvo = alvo.tipo === 'pai' ? 'pai' : `sub-${alvo.index}`;
    try {
      setUploadingFotoAlvo(chaveAlvo);
      setErroMsg(null);
      const urlFinal = await espelharImagemParaStorage(urlSelecionada, loja.id);
      if (alvo.tipo === 'pai') {
        setImagemUrlPai(urlFinal);
      } else {
        setSubcategoriasForm((prev) =>
          prev.map((item, idx) => (idx === alvo.index ? { ...item, imagem_url: urlFinal } : item))
        );
      }
    } catch {
      setErroMsg('Não foi possível aplicar a foto selecionada.');
    } finally {
      setUploadingFotoAlvo(null);
    }
  };

  const handleVincularCategoriaExistente = () => {
    if (!categoriaParaVincularId) return;
    const catAlvo = categoriasDisponiveisParaVincular.find((c) => c.id === categoriaParaVincularId);
    if (!catAlvo) return;

    setSubcategoriasForm((prev) => [
      ...prev,
      {
        id: catAlvo.id,
        nome: catAlvo.nome,
        imagem_url: catAlvo.imagem_url || null,
        existenteVinculada: true
      }
    ]);
    setCategoriaParaVincularId('');
  };

  const inserirSubcategoriaComFallback = async (
    lojaId: string,
    nomeSub: string,
    categoriaPaiId: string,
    ordem: number,
    imagemUrl?: string | null
  ) => {
    const imagemLimpa = imagemUrl?.trim() || null;
    const payloadComPai: Record<string, any> = {
      loja_id: lojaId,
      nome: nomeSub,
      imagem_url: imagemLimpa,
      categoria_pai_id: categoriaPaiId,
      ordem_exibicao: ordem,
      ativo: true
    };

    const { data, error } = await supabase
      .from('categorias')
      .insert([payloadComPai])
      .select()
      .single();

    if (!error && data) {
      salvarVinculoCategoriaPaiLocal(lojaId, data.id, categoriaPaiId);
      return data as Categoria;
    }

    // Fallback se a coluna categoria_pai_id ainda não foi aplicada na instância remota
    const { data: dataFallback, error: errFallback } = await supabase
      .from('categorias')
      .insert([
        {
          loja_id: lojaId,
          nome: nomeSub,
          imagem_url: imagemLimpa,
          ordem_exibicao: ordem,
          ativo: true
        }
      ])
      .select()
      .single();

    if (errFallback) throw errFallback;
    if (dataFallback) {
      salvarVinculoCategoriaPaiLocal(lojaId, dataFallback.id, categoriaPaiId);
    }
    return dataFallback as Categoria;
  };

  const atualizarSubcategoriaComFallback = async (
    lojaId: string,
    subId: string,
    nomeSub: string,
    categoriaPaiId: string,
    imagemUrl?: string | null
  ) => {
    const imagemLimpa = imagemUrl?.trim() || null;
    const { error } = await supabase
      .from('categorias')
      .update({
        nome: nomeSub,
        imagem_url: imagemLimpa,
        categoria_pai_id: categoriaPaiId
      })
      .eq('id', subId)
      .eq('loja_id', lojaId);

    if (error) {
      const { error: errFallback } = await supabase
        .from('categorias')
        .update({
          nome: nomeSub,
          imagem_url: imagemLimpa
        })
        .eq('id', subId)
        .eq('loja_id', lojaId);
      if (errFallback) throw errFallback;
    }

    salvarVinculoCategoriaPaiLocal(lojaId, subId, categoriaPaiId);
  };

  const handleSalvarFormularioCategoria = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loja?.id || !novoNome.trim()) return;

    // Se o usuário digitou algo no campo de subcategoria mas não clicou em "+ Adicionar", inclui automaticamente
    let listaSubcategoriasFinal = [...subcategoriasForm];
    if (inputSubcategoria.trim()) {
      const partes = inputSubcategoria
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const existentes = new Set(listaSubcategoriasFinal.map((s) => s.nome.toLowerCase()));
      for (const p of partes) {
        if (!existentes.has(p.toLowerCase())) {
          existentes.add(p.toLowerCase());
          listaSubcategoriasFinal.push({ nome: p });
        }
      }
    }

    try {
      setSalvando(true);
      setErroMsg(null);

      let idCategoriaPai = categoriaEditando?.id || '';
      let categoriaPrincipalSalva: Categoria | null = null;
      const imagemPaiLimpa = imagemUrlPai?.trim() || null;

      if (categoriaEditando) {
        const { data: catAtualizada, error: errUpdate } = await supabase
          .from('categorias')
          .update({
            nome: novoNome.trim(),
            imagem_url: imagemPaiLimpa
          })
          .eq('id', categoriaEditando.id)
          .eq('loja_id', loja.id)
          .select()
          .single();

        if (errUpdate) throw errUpdate;
        idCategoriaPai = categoriaEditando.id;
        categoriaPrincipalSalva = (catAtualizada || categoriaEditando) as Categoria;

        // Excluir subcategorias removidas durante a edição
        if (idsSubcategoriasRemovidas.length > 0) {
          await supabase
            .from('categorias')
            .delete()
            .in('id', idsSubcategoriasRemovidas)
            .eq('loja_id', loja.id);
          idsSubcategoriasRemovidas.forEach((subId) =>
            salvarVinculoCategoriaPaiLocal(loja.id, subId, null)
          );
        }
      } else {
        const novaOrdem = categorias.length + 1;
        const { data: novaCat, error: errInsert } = await supabase
          .from('categorias')
          .insert([
            {
              loja_id: loja.id,
              nome: novoNome.trim(),
              imagem_url: imagemPaiLimpa,
              ordem_exibicao: novaOrdem,
              ativo: true
            }
          ])
          .select()
          .single();

        if (errInsert) throw errInsert;
        idCategoriaPai = novaCat.id;
        categoriaPrincipalSalva = novaCat as Categoria;
      }

      // Atualizar subcategorias existentes / categorias existentes vinculadas (preserva produtos vinculados ao ID)
      const subcategoriasExistentes = listaSubcategoriasFinal.filter((s) => Boolean(s.id) && s.nome.trim());
      for (const sub of subcategoriasExistentes) {
        await atualizarSubcategoriaComFallback(
          loja.id,
          sub.id!,
          sub.nome.trim(),
          idCategoriaPai,
          sub.imagem_url || null
        );
      }

      // Persistir subcategorias novas (que ainda não possuem ID)
      const novasSubcategorias = listaSubcategoriasFinal.filter((s) => !s.id && s.nome.trim());
      let ordemBase = categorias.length + 2;
      for (const sub of novasSubcategorias) {
        await inserirSubcategoriaComFallback(
          loja.id,
          sub.nome.trim(),
          idCategoriaPai,
          ordemBase++,
          sub.imagem_url || null
        );
      }

      const eraCriacao = !categoriaEditando;
      cancelarEdicao();
      onCategoriasAtualizadas();
      if (eraCriacao && categoriaPrincipalSalva && onCategoriaCriada) {
        onCategoriaCriada(categoriaPrincipalSalva);
        onClose();
        return;
      }
    } catch (err: any) {
      setErroMsg('Não foi possível salvar a categoria. Verifique os dados e tente novamente.');
    } finally {
      setSalvando(false);
    }
  };

  const abrirModalExclusao = (cat: Categoria) => {
    setModalExclusao({
      aberto: true,
      categoria: cat
    });
  };

  const confirmarExclusaoCategoria = async () => {
    if (!loja?.id || !modalExclusao.categoria) return;
    const cat = modalExclusao.categoria;

    try {
      setExcluindoId(cat.id);
      setErroMsg(null);

      // Se for categoria pai com subcategorias, remove as subcategorias filhas também
      const filhas = (cat.subcategorias || []).map((s) => s.id);
      if (filhas.length > 0) {
        await supabase
          .from('categorias')
          .delete()
          .in('id', filhas)
          .eq('loja_id', loja.id);
        filhas.forEach((idFilha) => salvarVinculoCategoriaPaiLocal(loja.id, idFilha, null));
      }

      const { error } = await supabase
        .from('categorias')
        .delete()
        .eq('id', cat.id)
        .eq('loja_id', loja.id);

      if (error) throw error;
      salvarVinculoCategoriaPaiLocal(loja.id, cat.id, null);

      if (categoriaEditando?.id === cat.id) {
        cancelarEdicao();
      }

      setModalExclusao({ aberto: false, categoria: null });
      onCategoriasAtualizadas();
    } catch (err: any) {
      setErroMsg('Não foi possível excluir a categoria.');
    } finally {
      setExcluindoId(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
      <div className="bg-slate-100 dark:bg-[#08131A] border-2 border-slate-300 dark:border-slate-400 rounded-2xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl text-black dark:text-white max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-700 pb-3 shrink-0">
          <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400">
            <FolderPlus className="w-5 h-5" />
            <h3 className="font-extrabold text-base text-black dark:text-white">
              Gerenciar Categorias e Subcategorias
            </h3>
          </div>
          <button
            type="button"
            onClick={handleFecharModal}
            className={`hubi-btn-close-x p-1.5 rounded-xl border transition cursor-pointer ${
              isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700' : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {erroMsg && (
          <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border-2 border-rose-300 dark:border-rose-500/30 rounded-xl flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300 shrink-0">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{erroMsg}</span>
          </div>
        )}

        <div className="overflow-y-auto flex-1 space-y-4 pr-0.5">
          {/* Formulário Integrado de Categoria e Subcategorias */}
          <form
            onSubmit={handleSalvarFormularioCategoria}
            className="space-y-3 bg-white dark:bg-[#050C10] border-2 border-slate-300 dark:border-slate-700 rounded-xl p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-black dark:text-white uppercase tracking-wider">
                {categoriaEditando ? `Editando Categoria: ${categoriaEditando.nome}` : 'Nome da Categoria Principal'}
              </label>

              <div className="flex items-center gap-2">
                {geminiAtivo && !categoriaEditando && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setMostrarSugestoesNichos(!mostrarSugestoesNichos)}
                      className="hubi-btn-neutral px-2.5 py-1 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer active:scale-95 shadow-2xs"
                      title="A Rubi IA sugere categorias e subcategorias recomendadas para o seu ramo"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Sugerir Categorias do meu Ramo</span>
                    </button>

                    {mostrarSugestoesNichos && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setMostrarSugestoesNichos(false)}
                        />
                        <div className="absolute right-0 top-full mt-1.5 z-30 w-72 p-2 rounded-2xl bg-white dark:bg-slate-900 border-2 border-emerald-500/30 shadow-2xl space-y-1 animate-in fade-in zoom-in-95">
                          <div className="px-2 py-1 text-xs font-black text-black dark:text-slate-300 uppercase tracking-wider flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-1.5">
                            <span>Escolha seu Ramo:</span>
                            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">Rubi IA</span>
                          </div>
                          {NICHOS_SUGESTOES.map((nicho) => (
                            <button
                              key={nicho.nome}
                              type="button"
                              onClick={() => aplicarSugestaoNicho(nicho)}
                              className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-sm font-semibold flex flex-col gap-0.5 transition cursor-pointer group"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-black dark:text-slate-100 group-hover:text-emerald-500">
                                  {nicho.nome}
                                </span>
                                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                                  Preencher
                                </span>
                              </div>
                              <span className="text-xs font-medium text-black dark:text-slate-300 truncate">
                                {nicho.categoriaPrincipal} ({nicho.subcategorias.slice(0, 3).join(', ')}...)
                              </span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {categoriaEditando && (
                  <button
                    type="button"
                    onClick={cancelarEdicao}
                    className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Cancelar edição
                  </button>
                )}
              </div>
            </div>

            <input
              type="text"
              required
              placeholder="Ex: Bebidas, Hortifrúti, Serviços..."
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#000000] border-2 border-slate-300 dark:border-slate-700 text-black dark:text-white placeholder-slate-400 rounded-xl px-3.5 py-2 text-xs font-semibold focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none"
            />

            {/* Foto opcional da Categoria Pai */}
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#000000] overflow-hidden flex items-center justify-center shrink-0">
                  {uploadingFotoAlvo === 'pai' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  ) : imagemUrlPai ? (
                    <img src={imagemUrlPai} alt="Capa da categoria" className="w-full h-full object-cover" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-slate-400" />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <span className="text-xs font-bold text-black dark:text-slate-200 block">
                    Foto da Categoria Pai (Opcional)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{imagemUrlPai ? 'Trocar' : 'Enviar Foto'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingFotoAlvo === 'pai'}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleUploadFotoLocal('pai', file);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      disabled={uploadingFotoAlvo === 'pai'}
                      onClick={() => setModalFotoInternetAlvo({ tipo: 'pai' })}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                      title="Buscar imagem via Serper.dev"
                    >
                      <Globe className="w-3 h-3" />
                      <span>Buscar Foto</span>
                    </button>

                    {imagemUrlPai && (
                      <button
                        type="button"
                        onClick={() => setImagemUrlPai(null)}
                        className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/50 text-black hover:text-rose-700 dark:text-slate-200 dark:hover:text-rose-300 border border-slate-300 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                        title="Remover foto da categoria"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remover</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                Opcional — se você usa subcategorias com fotos próprias, não precisa preencher aqui.
              </p>
            </div>

            {/* Seção Reativa: Subcategorias vinculadas (Opcional) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                  <Tags className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Subcategorias vinculadas (Opcional)</span>
                </label>
                <span className="text-xs font-medium text-black dark:text-slate-300">
                  Separe por vírgula ou Enter
                </span>
              </div>

              {subcategoriasForm.length > 0 && (
                <div className="space-y-1.5 p-2 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 max-h-44 overflow-y-auto">
                  {subcategoriasForm.map((sub, idx) => {
                    const carregandoSub = uploadingFotoAlvo === `sub-${idx}`;
                    return (
                      <div
                        key={`${sub.id || 'novo'}-${sub.nome}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#050C10] border border-slate-200 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <div className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0">
                            {carregandoSub ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                            ) : sub.imagem_url ? (
                              <img src={sub.imagem_url} alt={sub.nome} className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-bold text-black dark:text-slate-100 truncate block">
                              {sub.nome}
                            </span>
                            {sub.existenteVinculada && (
                              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block">
                                Existente vinculada (mantém itens)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <label
                            className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                            title="Enviar foto da subcategoria"
                          >
                            <Upload className="w-3 h-3" />
                            <input
                              type="file"
                              accept="image/*"
                              disabled={carregandoSub}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) void handleUploadFotoLocal(idx, file);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>

                          <button
                            type="button"
                            disabled={carregandoSub}
                            onClick={() =>
                              setModalFotoInternetAlvo({
                                tipo: 'subcategoria',
                                index: idx,
                                termo: sub.nome
                              })
                            }
                            className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 transition cursor-pointer disabled:opacity-50"
                            title="Buscar foto na internet (Serper.dev)"
                          >
                            <Globe className="w-3 h-3" />
                          </button>

                          {sub.imagem_url && (
                            <button
                              type="button"
                              onClick={() =>
                                setSubcategoriasForm((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, imagem_url: null } : item))
                                )
                              }
                              className="p-1.5 rounded-lg bg-slate-200 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-950/50 text-black hover:text-rose-700 dark:text-slate-200 dark:hover:text-rose-300 border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                              title="Remover foto desta subcategoria"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => removerChipSubcategoria(idx)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition cursor-pointer"
                            title={sub.existenteVinculada ? 'Desvincular do formulário' : 'Remover subcategoria'}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ex: Cortes, Depilação, Manicure..."
                  value={inputSubcategoria}
                  onChange={(e) => setInputSubcategoria(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      adicionarChipsSubcategoria();
                    }
                  }}
                  className="flex-1 bg-slate-50 dark:bg-[#000000] border-2 border-slate-300 dark:border-slate-700 text-black dark:text-white placeholder-slate-400 rounded-xl px-3 py-1.5 text-xs font-semibold focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={adicionarChipsSubcategoria}
                  className="hubi-btn-neutral px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 font-bold text-xs flex items-center gap-1 transition cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Adicionar</span>
                </button>
              </div>

              {/* Vincular categoria já existente como subcategoria sem perder itens */}
              {categoriasDisponiveisParaVincular.length > 0 && (
                <div className="pt-1 space-y-1">
                  <div className="flex gap-2">
                    <select
                      value={categoriaParaVincularId}
                      onChange={(e) => setCategoriaParaVincularId(e.target.value)}
                      className="flex-1 bg-slate-50 dark:bg-[#000000] border-2 border-slate-300 dark:border-slate-700 text-black dark:text-white rounded-xl px-3 py-1.5 text-xs font-semibold focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="">Mover categoria existente para esta como subcategoria...</option>
                      {categoriasDisponiveisParaVincular.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!categoriaParaVincularId}
                      onClick={handleVincularCategoriaExistente}
                      className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 font-bold text-xs flex items-center gap-1 transition cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Vincular</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Os produtos/serviços já cadastrados nela permanecem vinculados automaticamente.
                  </p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={salvando || Boolean(uploadingFotoAlvo) || !novoNome.trim()}
              className="hubi-btn-cta w-full py-2.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 active:bg-emerald-500 text-black font-extrabold text-xs shadow-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50 cursor-pointer border border-emerald-400"
            >
              {salvando ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>{categoriaEditando ? 'Salvar Alterações da Categoria' : 'Salvar Categoria'}</span>
            </button>
          </form>

          {/* Lista Geral de Categorias e Subcategorias */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-sm text-black dark:text-slate-300 font-bold">
              <span>Categorias Cadastradas:</span>
              <span>{arvoreCategorias.length} principais ({categorias.length} total)</span>
            </div>

            <div className="space-y-2 pr-0.5">
              {arvoreCategorias.length === 0 ? (
                <div className="text-center py-6 text-sm text-black dark:text-slate-300 font-semibold">
                  Nenhuma categoria criada ainda.
                </div>
              ) : (
                arvoreCategorias.map((cat) => {
                  const subcategorias = cat.subcategorias || [];
                  const qtdDiretaPai = contagemProdutosPorCat[cat.id] || 0;
                  const qtdFilhas = subcategorias.reduce(
                    (acc, sub) => acc + (contagemProdutosPorCat[sub.id] || 0),
                    0
                  );
                  const totalPai = Math.max(qtdDiretaPai, qtdFilhas);

                  return (
                    <div
                      key={cat.id}
                      className="bg-white dark:bg-[#000000] border-2 border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs space-y-2 transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-1 min-w-0 text-left">
                          {cat.imagem_url && (
                            <img
                              src={cat.imagem_url}
                              alt={cat.nome}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          )}
                          <div className="flex items-baseline gap-2 flex-wrap min-w-0">
                            <span className="font-extrabold text-sm text-black dark:text-white line-clamp-2 break-words" title={cat.nome}>
                              {cat.nome}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-black dark:text-slate-200 border border-slate-300 dark:border-slate-700 shrink-0">
                              {totalPai} {totalPai === 1 ? 'item' : 'itens'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={() => iniciarEdicaoCategoria(cat)}
                            className="p-1.5 text-slate-600 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-900 transition cursor-pointer"
                            title="Editar Categoria e Subcategorias"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={excluindoId === cat.id}
                            onClick={() => abrirModalExclusao(cat)}
                            className="p-1.5 text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-900 transition disabled:opacity-50 cursor-pointer"
                            title="Excluir Categoria"
                          >
                            {excluindoId === cat.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Subcategorias Indentadas Abaixo da Categoria Mãe */}
                      {subcategorias.length > 0 && (
                        <div className="pl-3 border-l-2 border-emerald-500/40 space-y-1 pt-1">
                          {subcategorias.map((sub) => {
                            const qtdSub = contagemProdutosPorCat[sub.id] || 0;
                            return (
                              <div
                                key={sub.id}
                                className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 text-sm"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <CornerDownRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  {sub.imagem_url && (
                                    <img
                                      src={sub.imagem_url}
                                      alt={sub.nome}
                                      className="w-6 h-6 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                    />
                                  )}
                                  <span className="font-semibold text-black dark:text-slate-200 truncate">
                                    {sub.nome}
                                  </span>
                                  <span className="text-xs font-bold text-black dark:text-slate-300 shrink-0">
                                    ({qtdSub})
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => iniciarEdicaoCategoria(cat)}
                                    className="p-1 text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 rounded transition cursor-pointer"
                                    title="Editar foto ou nome da subcategoria"
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={excluindoId === sub.id}
                                    onClick={() => abrirModalExclusao(sub)}
                                    className="p-1 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded transition cursor-pointer"
                                    title="Excluir Subcategoria"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      <ModalConfirmacaoExclusao
        isOpen={modalExclusao.aberto}
        onClose={() => setModalExclusao({ aberto: false, categoria: null })}
        onConfirmar={confirmarExclusaoCategoria}
        titulo="Excluir Categoria"
        mensagem="Tem certeza que deseja remover esta categoria? Os produtos vinculados a ela não serão excluídos."
        itemNome={modalExclusao.categoria?.nome}
        carregando={Boolean(excluindoId)}
      />

      {modalFotoInternetAlvo && (
        <ModalPesquisaFotosInternet
          isOpen={Boolean(modalFotoInternetAlvo)}
          onClose={() => setModalFotoInternetAlvo(null)}
          onAdicionarFotos={(urls) => void handleSelecionarFotoInternet(urls)}
          nomeInicial={
            modalFotoInternetAlvo.tipo === 'pai'
              ? novoNome.trim()
              : modalFotoInternetAlvo.termo
          }
          fotosAtuaisCount={0}
          maxFotos={1}
          segmentoLoja={segmentoLoja}
          loja={loja}
        />
      )}
    </div>
  );
};
