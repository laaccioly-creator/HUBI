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
  Link2,
  Scissors,
  Package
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
  obterNivelCategoria,
  obterCategoriaPaiId,
  salvarVinculoCategoriaPaiLocal,
  obterSubcategoriaIdProduto,
  obterSubSubcategoriaIdProduto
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
  const [categoriaPaiSelecionadaId, setCategoriaPaiSelecionadaId] = useState<string>('');
  const [imagemUrlPai, setImagemUrlPai] = useState<string | null>(null);
  const formRef = React.useRef<HTMLFormElement>(null);
  const inputGruposRef = React.useRef<HTMLInputElement>(null);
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
  const [snapshotInicial, setSnapshotInicial] = useState<string>('');

  const snapshotAtual = useMemo(
    () =>
      JSON.stringify({
        editId: categoriaEditando?.id || null,
        paiId: categoriaPaiSelecionadaId || '',
        nome: novoNome.trim(),
        img: imagemUrlPai || null,
        inputSub: inputSubcategoria.trim(),
        subs: subcategoriasForm.map((s) => ({
          id: s.id || null,
          nome: s.nome.trim(),
          img: s.imagem_url || null,
          vinc: Boolean(s.existenteVinculada),
        })),
        rem: idsSubcategoriasRemovidas,
        vincId: categoriaParaVincularId,
      }),
    [
      categoriaEditando?.id,
      categoriaPaiSelecionadaId,
      novoNome,
      imagemUrlPai,
      inputSubcategoria,
      subcategoriasForm,
      idsSubcategoriasRemovidas,
      categoriaParaVincularId,
    ]
  );

  const isDirty = Boolean(snapshotInicial && snapshotAtual !== snapshotInicial);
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

  const nivelAtualForm = useMemo<1 | 2 | 3>(() => {
    if (!categoriaPaiSelecionadaId) return 1;
    const nivelPai = obterNivelCategoria(categoriaPaiSelecionadaId, categorias, loja?.id);
    return nivelPai >= 2 ? 3 : 2;
  }, [categoriaPaiSelecionadaId, categorias, loja?.id]);

  const renderIconeCategoria = (nome: string, className = 'w-5 h-5 text-emerald-700 dark:text-emerald-400') => {
    const n = (nome || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (
      n.includes('servic') ||
      n.includes('cort') ||
      n.includes('cabel') ||
      n.includes('barb') ||
      n.includes('salao') ||
      n.includes('manic') ||
      n.includes('pedic') ||
      n.includes('depil') ||
      n.includes('sobranc') ||
      n.includes('estetic') ||
      n.includes('reflex')
    ) {
      return <Scissors className={className} />;
    }
    if (
      n.includes('trat') ||
      n.includes('spa') ||
      n.includes('quim') ||
      n.includes('color') ||
      n.includes('hidrat') ||
      n.includes('esmal') ||
      n.includes('belez') ||
      n.includes('maqui')
    ) {
      return <Sparkles className={className} />;
    }
    return <Package className={className} />;
  };

  const categoriasDisponiveisParaVincular = useMemo(() => {
    const idsNoForm = new Set(subcategoriasForm.map((s) => s.id).filter(Boolean));
    return arvoreCategorias.filter(
      (c) =>
        c.id !== categoriaEditando?.id &&
        c.id !== categoriaPaiSelecionadaId &&
        (c.subcategorias || []).length === 0 &&
        !idsNoForm.has(c.id)
    );
  }, [arvoreCategorias, categoriaEditando?.id, categoriaPaiSelecionadaId, subcategoriasForm]);

  useEffect(() => {
    if (!isOpen || !loja?.id) return;

    const mapaPai = new Map<string, string | null>();
    categorias.forEach((c) => {
      mapaPai.set(c.id, obterCategoriaPaiId(c, loja.id));
    });

    const calcularContagem = (listaProds: Array<Partial<Produto> & { id?: string }>) => {
      const conjuntos: Record<string, Set<string>> = {};
      const marcarComAncestrais = (catId: string | null | undefined, prodKey: string) => {
        let atual = catId || null;
        const visitados = new Set<string>();
        let passos = 0;
        while (atual && !visitados.has(atual) && passos < 4) {
          visitados.add(atual);
          if (!conjuntos[atual]) conjuntos[atual] = new Set<string>();
          conjuntos[atual].add(prodKey);
          atual = mapaPai.get(atual) || null;
          passos += 1;
        }
      };

      listaProds.forEach((p, idx) => {
        const key = p.id || `idx-${idx}`;
        marcarComAncestrais(p.categoria_id, key);
        const subId = p.subcategoria_id || (p.id ? obterSubcategoriaIdProduto(p as Produto, loja.id) : null);
        marcarComAncestrais(subId, key);
        const subSubId = p.sub_subcategoria_id || (p.id ? obterSubSubcategoriaIdProduto(p as Produto, loja.id) : null);
        marcarComAncestrais(subSubId, key);
      });

      const mapa: Record<string, number> = {};
      Object.entries(conjuntos).forEach(([id, setIds]) => {
        mapa[id] = setIds.size;
      });
      return mapa;
    };

    if (produtos && produtos.length > 0) {
      setContagemProdutosPorCat(calcularContagem(produtos));
      return;
    }

    let ativo = true;
    const carregarContagens = async () => {
      try {
        const { data, error } = await supabase
          .from('produtos')
          .select('id, categoria_id, subcategoria_id, sub_subcategoria_id')
          .eq('loja_id', loja.id);
        if (error) throw error;
        if (!ativo || !data) return;
        setContagemProdutosPorCat(calcularContagem(data));
      } catch {
        // Fallback caso subcategoria_id ou sub_subcategoria_id ainda não exista no banco remoto
        try {
          const { data, error } = await supabase
            .from('produtos')
            .select('id, categoria_id, subcategoria_id')
            .eq('loja_id', loja.id);
          if (error) throw error;
          if (!ativo || !data) return;
          setContagemProdutosPorCat(calcularContagem(data));
        } catch {
          const { data } = await supabase
            .from('produtos')
            .select('id, categoria_id')
            .eq('loja_id', loja.id);
          if (!ativo || !data) return;
          setContagemProdutosPorCat(calcularContagem(data));
        }
      }
    };
    carregarContagens();
    return () => {
      ativo = false;
    };
  }, [isOpen, loja?.id, produtos, categorias]);

  const cancelarEdicao = () => {
    setCategoriaEditando(null);
    setCategoriaPaiSelecionadaId('');
    setNovoNome('');
    setImagemUrlPai(null);
    setInputSubcategoria('');
    setSubcategoriasForm([]);
    setIdsSubcategoriasRemovidas([]);
    setCategoriaParaVincularId('');
    setModalFotoInternetAlvo(null);
    setErroMsg(null);
    setSnapshotInicial(
      JSON.stringify({
        editId: null,
        paiId: '',
        nome: '',
        img: null,
        inputSub: '',
        subs: [],
        rem: [],
        vincId: '',
      })
    );
  };

  useEffect(() => {
    if (isOpen) {
      setSnapshotInicial(
        JSON.stringify({
          editId: null,
          paiId: '',
          nome: '',
          img: null,
          inputSub: '',
          subs: [],
          rem: [],
          vincId: '',
        })
      );
    }
  }, [isOpen]);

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

  const iniciarEdicaoCategoria = (catAlvo: Categoria, focarGrupos = false) => {
    const paiId = obterCategoriaPaiId(catAlvo, loja?.id) || '';
    const nivelAlvo = obterNivelCategoria(catAlvo.id, categorias, loja?.id);
    setCategoriaEditando(catAlvo);
    setCategoriaPaiSelecionadaId(paiId);
    setNovoNome(catAlvo.nome);
    setImagemUrlPai(catAlvo.imagem_url || null);
    setInputSubcategoria('');
    setIdsSubcategoriasRemovidas([]);
    setCategoriaParaVincularId('');
    const filhasRaw =
      nivelAlvo < 3
        ? (catAlvo.subcategorias && catAlvo.subcategorias.length > 0
            ? catAlvo.subcategorias
            : categorias.filter((c) => obterCategoriaPaiId(c, loja?.id) === catAlvo.id))
        : [];
    const filhas = filhasRaw.map((sub) => ({
      id: sub.id,
      nome: sub.nome,
      imagem_url: sub.imagem_url || null
    }));
    setSubcategoriasForm(filhas);
    setErroMsg(null);
    setSnapshotInicial(
      JSON.stringify({
        editId: catAlvo.id,
        paiId: paiId || '',
        nome: (catAlvo.nome || '').trim(),
        img: catAlvo.imagem_url || null,
        inputSub: '',
        subs: filhas.map((s) => ({
          id: s.id || null,
          nome: s.nome.trim(),
          img: s.imagem_url || null,
          vinc: false,
        })),
        rem: [],
        vincId: '',
      })
    );
    if (focarGrupos) {
      window.setTimeout(() => {
        inputGruposRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        inputGruposRef.current?.focus();
      }, 120);
    } else {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const iniciarNovaSubcategoriaParaPai = (catPai: Categoria) => {
    setCategoriaEditando(null);
    setCategoriaPaiSelecionadaId(catPai.id);
    setNovoNome('');
    setImagemUrlPai(null);
    setInputSubcategoria('');
    setSubcategoriasForm([]);
    setIdsSubcategoriasRemovidas([]);
    setCategoriaParaVincularId('');
    setErroMsg(null);
    setSnapshotInicial(
      JSON.stringify({
        editId: null,
        paiId: catPai.id,
        nome: '',
        img: null,
        inputSub: '',
        subs: [],
        rem: [],
        vincId: '',
      })
    );
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const iniciarNovoGrupoParaSubcategoria = (subcategoria: Categoria) => {
    setCategoriaEditando(null);
    setCategoriaPaiSelecionadaId(subcategoria.id);
    setNovoNome('');
    setImagemUrlPai(null);
    setInputSubcategoria('');
    setSubcategoriasForm([]);
    setIdsSubcategoriasRemovidas([]);
    setCategoriaParaVincularId('');
    setErroMsg(null);
    setSnapshotInicial(
      JSON.stringify({
        editId: null,
        paiId: subcategoria.id,
        nome: '',
        img: null,
        inputSub: '',
        subs: [],
        rem: [],
        vincId: '',
      })
    );
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

    // Bloqueio explícito contra criação de Nível 4
    if (categoriaPaiSelecionadaId) {
      const nivelPai = obterNivelCategoria(categoriaPaiSelecionadaId, categorias, loja.id);
      if (nivelPai >= 3) {
        setErroMsg('Não é possível criar um 4º nível. O limite máximo da hierarquia é de 3 níveis.');
        return;
      }
    }

    // Se estiver no Nível 3, não permite cadastrar filhos (Nível 4 bloqueado)
    let listaSubcategoriasFinal = nivelAtualForm < 3 ? [...subcategoriasForm] : [];
    if (nivelAtualForm < 3 && inputSubcategoria.trim()) {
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

      let idCategoriaSalva = categoriaEditando?.id || '';
      let categoriaPrincipalSalva: Categoria | null = null;
      const imagemPaiLimpa = imagemUrlPai?.trim() || null;
      const paiIdFinal = categoriaPaiSelecionadaId || null;

      // Se estiver criando múltiplos grupos no Nível 3 separados por vírgula
      if (!categoriaEditando && nivelAtualForm === 3 && novoNome.includes(',')) {
        const nomesGrupos = novoNome
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (nomesGrupos.length > 0 && paiIdFinal) {
          let ordemBase = categorias.length + 1;
          for (const nomeGrupo of nomesGrupos) {
            await inserirSubcategoriaComFallback(
              loja.id,
              nomeGrupo,
              paiIdFinal,
              ordemBase++,
              null
            );
          }
          cancelarEdicao();
          onCategoriasAtualizadas();
          return;
        }
      }

      if (categoriaEditando) {
        const { data: catAtualizada, error: errUpdate } = await supabase
          .from('categorias')
          .update({
            nome: novoNome.trim(),
            imagem_url: imagemPaiLimpa,
            categoria_pai_id: paiIdFinal
          })
          .eq('id', categoriaEditando.id)
          .eq('loja_id', loja.id)
          .select()
          .single();

        if (errUpdate) {
          const { data: catFallback, error: errFallback } = await supabase
            .from('categorias')
            .update({
              nome: novoNome.trim(),
              imagem_url: imagemPaiLimpa
            })
            .eq('id', categoriaEditando.id)
            .eq('loja_id', loja.id)
            .select()
            .single();
          if (errFallback) throw errFallback;
          categoriaPrincipalSalva = (catFallback || categoriaEditando) as Categoria;
        } else {
          categoriaPrincipalSalva = (catAtualizada || categoriaEditando) as Categoria;
        }

        idCategoriaSalva = categoriaEditando.id;
        salvarVinculoCategoriaPaiLocal(loja.id, idCategoriaSalva, paiIdFinal);

        // Excluir subcategorias/grupos removidos durante a edição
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
        let { data: novaCat, error: errInsert } = await supabase
          .from('categorias')
          .insert([
            {
              loja_id: loja.id,
              nome: novoNome.trim(),
              imagem_url: imagemPaiLimpa,
              categoria_pai_id: paiIdFinal,
              ordem_exibicao: novaOrdem,
              ativo: true
            }
          ])
          .select()
          .single();

        if (errInsert) {
          const fallbackInsert = await supabase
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
          novaCat = fallbackInsert.data;
          errInsert = fallbackInsert.error;
        }

        if (errInsert || !novaCat) throw errInsert;
        idCategoriaSalva = novaCat.id;
        categoriaPrincipalSalva = novaCat as Categoria;
        salvarVinculoCategoriaPaiLocal(loja.id, idCategoriaSalva, paiIdFinal);
      }

      if (nivelAtualForm < 3) {
        // Atualizar filhas existentes / categorias existentes vinculadas (preserva produtos vinculados ao ID)
        const subcategoriasExistentes = listaSubcategoriasFinal.filter((s) => Boolean(s.id) && s.nome.trim());
        for (const sub of subcategoriasExistentes) {
          await atualizarSubcategoriaComFallback(
            loja.id,
            sub.id!,
            sub.nome.trim(),
            idCategoriaSalva,
            sub.imagem_url || null
          );
        }

        // Persistir filhas novas (Nível 2 se pai for Nível 1, ou Nível 3 se pai for Nível 2)
        const novasSubcategorias = listaSubcategoriasFinal.filter((s) => !s.id && s.nome.trim());
        let ordemBase = categorias.length + 2;
        for (const sub of novasSubcategorias) {
          await inserirSubcategoriaComFallback(
            loja.id,
            sub.nome.trim(),
            idCategoriaSalva,
            ordemBase++,
            sub.imagem_url || null
          );
        }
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

      // Coleta todos os descendentes (Nível 2 e Nível 3) para exclusão segura em cascata
      const idsFilhas: string[] = [];
      const idsNetas: string[] = [];
      for (const item of categorias) {
        if (obterCategoriaPaiId(item, loja.id) === cat.id) {
          idsFilhas.push(item.id);
        }
      }
      for (const item of categorias) {
        const pai = obterCategoriaPaiId(item, loja.id);
        if (pai && idsFilhas.includes(pai)) {
          idsNetas.push(item.id);
        }
      }

      if (idsNetas.length > 0) {
        await supabase
          .from('categorias')
          .delete()
          .in('id', idsNetas)
          .eq('loja_id', loja.id);
        idsNetas.forEach((idNeta) => salvarVinculoCategoriaPaiLocal(loja.id, idNeta, null));
      }

      if (idsFilhas.length > 0) {
        await supabase
          .from('categorias')
          .delete()
          .in('id', idsFilhas)
          .eq('loja_id', loja.id);
        idsFilhas.forEach((idFilha) => salvarVinculoCategoriaPaiLocal(loja.id, idFilha, null));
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

  const paiFormObj = useMemo(
    () => (categoriaPaiSelecionadaId ? categorias.find((c) => c.id === categoriaPaiSelecionadaId) || null : null),
    [categoriaPaiSelecionadaId, categorias]
  );

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in">
      <div className="bg-slate-100 dark:bg-[#08131A] border-2 border-slate-300 dark:border-slate-400 rounded-2xl w-full max-w-4xl p-5 sm:p-6 space-y-4 shadow-2xl text-black dark:text-white max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-300 dark:border-slate-700 pb-3 shrink-0">
          <div className="flex items-center gap-2.5 text-emerald-600 dark:text-emerald-400 min-w-0">
            <FolderPlus className="w-5 h-5 shrink-0" />
            <h3 className="font-extrabold text-base text-black dark:text-white truncate">
              Gerenciar Categorias, Subcategorias e Grupos
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              form="form-gerenciar-categorias"
              disabled={!isDirty || salvando || Boolean(uploadingFotoAlvo) || !novoNome.trim()}
              className={`px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 border transition whitespace-nowrap ${
                isDirty && !salvando && !uploadingFotoAlvo && novoNome.trim()
                  ? 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-black shadow-sm active:scale-95 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
              }`}
            >
              {salvando ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {categoriaEditando
                      ? 'Salvar Alterações'
                      : nivelAtualForm === 3
                      ? 'Salvar Grupo(s)'
                      : nivelAtualForm === 2
                      ? 'Salvar Subcategoria'
                      : 'Salvar Categoria'}
                  </span>
                </>
              )}
            </button>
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
        </div>

        {erroMsg && (
          <div className="p-3 bg-rose-50 dark:bg-rose-500/10 border-2 border-rose-300 dark:border-rose-500/30 rounded-xl flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300 shrink-0">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{erroMsg}</span>
          </div>
        )}

        <div className="overflow-y-auto flex-1 space-y-5 pr-0.5">
          {/* Formulário Contextual (Nível 1, Nível 2 ou Nível 3 — sem dropdown confuso) */}
          <form
            id="form-gerenciar-categorias"
            ref={formRef}
            onSubmit={handleSalvarFormularioCategoria}
            className="space-y-3 bg-white dark:bg-[#050C10] border-2 border-slate-300 dark:border-slate-700 rounded-2xl p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="text-xs font-extrabold text-black dark:text-white uppercase tracking-wider block">
                  {nivelAtualForm === 3
                    ? categoriaEditando
                      ? `Editar Grupo: ${categoriaEditando.nome}`
                      : `Novo Grupo em ${paiFormObj?.nome || 'Subcategoria'}`
                    : nivelAtualForm === 2
                    ? categoriaEditando
                      ? `Editar Subcategoria${paiFormObj ? ` (em ${paiFormObj.nome})` : ''}`
                      : `Nova Subcategoria${paiFormObj ? ` (em ${paiFormObj.nome})` : ''}`
                    : categoriaEditando
                    ? `Editar Categoria: ${categoriaEditando.nome}`
                    : 'Nova Categoria Principal'}
                </label>
                {paiFormObj && (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 block mt-0.5">
                    {nivelAtualForm === 3 ? `Subcategoria pai: ${paiFormObj.nome}` : `Categoria pai: ${paiFormObj.nome}`}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {geminiAtivo && !categoriaEditando && nivelAtualForm === 1 && (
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

                {(categoriaEditando || Boolean(categoriaPaiSelecionadaId)) && (
                  <button
                    type="button"
                    onClick={cancelarEdicao}
                    className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    {categoriaEditando ? 'Cancelar edição' : 'Voltar para Nova Categoria'}
                  </button>
                )}
              </div>
            </div>

            <input
              type="text"
              required
              placeholder={
                nivelAtualForm === 3
                  ? 'Nome do Grupo (separe vários por vírgula, ex: Corte Masculino, Corte Feminino)...'
                  : nivelAtualForm === 2
                  ? 'Nome da Subcategoria (ex: Cortes, Coloração, Pedicure)...'
                  : 'Nome da Categoria Principal (ex: Serviços, Produtos)...'
              }
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#000000] border-2 border-slate-300 dark:border-slate-700 text-black dark:text-white placeholder-slate-400 rounded-xl px-3.5 py-2 text-xs font-semibold focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none"
            />

            {/* Foto opcional (Nível 1 e Nível 2) */}
            {nivelAtualForm < 3 && (
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-white/5 overflow-hidden flex items-center justify-center shrink-0">
                    {/* 🔴 [ALTERAÇÃO] Prévia da capa da categoria pai sem corte (object-contain) */}
                    {uploadingFotoAlvo === 'pai' ? (
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    ) : imagemUrlPai ? (
                      <img src={imagemUrlPai} alt="Capa da categoria" className="w-full h-full object-contain p-1" />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-slate-400" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <span className="text-xs font-bold text-black dark:text-slate-200 block">
                      {nivelAtualForm === 2 ? 'Foto da Subcategoria (Opcional)' : 'Foto da Categoria (Opcional)'}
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
                          title="Remover foto"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remover</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <input
                  type="url"
                  value={imagemUrlPai || ''}
                  onChange={(e) => setImagemUrlPai(e.target.value || null)}
                  placeholder="Ou cole a URL da imagem (opcional)..."
                  className="w-full bg-white dark:bg-[#000000] border border-slate-300 dark:border-slate-700 text-black dark:text-white placeholder-slate-400 rounded-xl px-3 py-1.5 text-xs focus:border-emerald-600 dark:focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            {/* Seção Reativa: Lista Vertical Limpa de Filhos (Nível 1 -> Subcategorias | Nível 2 -> Grupos 3º Nível) */}
            {nivelAtualForm < 3 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-sm font-bold text-black dark:text-slate-200 flex items-center gap-1.5">
                  <Tags className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {nivelAtualForm === 2
                      ? 'Grupos / 3º Nível (Opcional)'
                      : 'Subcategorias vinculadas (Opcional)'}
                  </span>
                </label>
                <span className="text-xs font-medium text-black dark:text-slate-300">
                  {subcategoriasForm.length} {subcategoriasForm.length === 1 ? 'item' : 'itens'}
                </span>
              </div>

              {subcategoriasForm.length > 0 && (
                <div className="space-y-1.5 p-2 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 max-h-60 overflow-y-auto">
                  {subcategoriasForm.map((sub, idx) => {
                    const carregandoSub = uploadingFotoAlvo === `sub-${idx}`;
                    const qtdSubForm = sub.id ? (contagemProdutosPorCat[sub.id] || 0) : 0;
                    const qtdGruposForm = sub.id
                      ? categorias.filter((c) => obterCategoriaPaiId(c, loja?.id) === sub.id).length
                      : 0;

                    return (
                      <div
                        key={`${sub.id || 'novo'}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#050C10] border border-slate-200 dark:border-slate-800"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {nivelAtualForm === 1 && (
                            <div className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-white/5 overflow-hidden flex items-center justify-center shrink-0">
                              {/* 🔴 [ALTERAÇÃO] Prévia da foto da subcategoria sem corte (object-contain) */}
                              {carregandoSub ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                              ) : sub.imagem_url ? (
                                <img src={sub.imagem_url} alt={sub.nome} className="w-full h-full object-contain p-0.5" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            {nivelAtualForm === 2 ? (
                              <input
                                type="text"
                                value={sub.nome}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setSubcategoriasForm((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, nome: val } : item))
                                  );
                                }}
                                className="w-full bg-transparent text-xs font-bold text-black dark:text-slate-100 focus:outline-none"
                              />
                            ) : (
                              <>
                                <span className="text-xs font-bold text-black dark:text-slate-100 block break-words">
                                  {sub.nome}
                                </span>
                                {sub.id && (
                                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block">
                                    {qtdGruposForm} {qtdGruposForm === 1 ? 'grupo' : 'grupos'} • {qtdSubForm}{' '}
                                    {qtdSubForm === 1 ? 'item' : 'itens'}
                                  </span>
                                )}
                              </>
                            )}
                            {sub.existenteVinculada && (
                              <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 block">
                                Existente vinculada (mantém itens)
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {nivelAtualForm === 1 && (
                            <>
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

                              {sub.id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const subObj = categorias.find((c) => c.id === sub.id);
                                    if (subObj) iniciarEdicaoCategoria(subObj);
                                  }}
                                  className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                                  title="Editar subcategoria e seus grupos"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                              )}
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => removerChipSubcategoria(idx)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition cursor-pointer"
                            title={sub.existenteVinculada ? 'Desvincular do formulário' : 'Excluir item'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  ref={nivelAtualForm === 2 ? inputGruposRef : undefined}
                  type="text"
                  placeholder={
                    nivelAtualForm === 2
                      ? 'Ex: Corte Masculino, Corte Feminino, Corte Infantil...'
                      : 'Ex: Cortes, Depilação, Manicure...'
                  }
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
                  <span>{nivelAtualForm === 2 ? 'Adicionar Grupo' : 'Adicionar Subcategoria'}</span>
                </button>
              </div>

              {/* Vincular categoria já existente como subcategoria sem perder itens */}
              {categoriasDisponiveisParaVincular.length > 0 && nivelAtualForm === 1 && (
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
            )}
          </form>

          {/* Lista em Blocos Horizontais por Categoria Raiz + Cards Visuais */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between text-sm text-black dark:text-slate-300 font-bold">
              <span>Categorias por Departamento:</span>
              <span>{arvoreCategorias.length} principais ({categorias.length} total)</span>
            </div>

            <div className="space-y-4 pr-0.5">
              {arvoreCategorias.length === 0 ? (
                <div className="text-center py-6 text-sm text-black dark:text-slate-300 font-semibold">
                  Nenhuma categoria criada ainda.
                </div>
              ) : (
                arvoreCategorias.map((cat) => {
                  const subcategorias = cat.subcategorias || [];
                  const totalPai = contagemProdutosPorCat[cat.id] || 0;
                  const totalGruposPai = subcategorias.reduce(
                    (acc, s) => acc + (s.subcategorias || []).length,
                    0
                  );

                  return (
                    <section
                      key={cat.id}
                      className="bg-white dark:bg-[#000000] border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-xs"
                    >
                      {/* Cabeçalho do Bloco */}
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          {/* 🔴 [ALTERAÇÃO] Miniatura da categoria no modal sem corte (object-contain) */}
                          {cat.imagem_url ? (
                            <img
                              src={cat.imagem_url}
                              alt={cat.nome}
                              className="w-10 h-10 rounded-xl object-contain bg-slate-100/80 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                              {renderIconeCategoria(cat.nome, 'w-5 h-5 text-emerald-700 dark:text-emerald-400')}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight break-words">
                              {cat.nome}
                            </h4>
                            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                              {subcategorias.length} {subcategorias.length === 1 ? 'subcategoria' : 'subcategorias'} • {totalGruposPai}{' '}
                              {totalGruposPai === 1 ? 'grupo' : 'grupos'} • {totalPai} {totalPai === 1 ? 'item' : 'itens'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => iniciarNovaSubcategoriaParaPai(cat)}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Nova Subcategoria</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => iniciarEdicaoCategoria(cat)}
                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                            title="Editar Categoria e Subcategorias"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={excluindoId === cat.id}
                            onClick={() => abrirModalExclusao(cat)}
                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-slate-300 dark:border-slate-700 transition disabled:opacity-50 cursor-pointer"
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

                      {/* Grid de Cards Visuais de Subcategorias ou Faixa Vazia */}
                      <div className="p-3.5">
                        {subcategorias.length === 0 ? (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 text-xs font-semibold text-slate-800 dark:text-slate-300">
                            <span>Nenhuma subcategoria cadastrada em {cat.nome}.</span>
                            <button
                              type="button"
                              onClick={() => iniciarNovaSubcategoriaParaPai(cat)}
                              className="px-2.5 py-1 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer self-start sm:self-auto"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Adicionar primeira subcategoria</span>
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {subcategorias.map((sub) => {
                              const qtdSub = contagemProdutosPorCat[sub.id] || 0;
                              const gruposNivel3 = sub.subcategorias || [];
                              const fotoSub = sub.imagem_url || cat.imagem_url || null;

                              return (
                                <div
                                  key={sub.id}
                                  className="h-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-3 flex flex-col justify-between gap-2.5 transition hover:border-emerald-400"
                                >
                                  <div className="flex items-start gap-2.5">
                                    {/* 🔴 [ALTERAÇÃO] Miniatura da subcategoria/grupo no modal sem corte (object-contain) */}
                                    {fotoSub ? (
                                      <img
                                        src={fotoSub}
                                        alt={sub.nome}
                                        className="w-12 h-12 rounded-xl object-contain bg-slate-100/80 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-700 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 dark:bg-emerald-500/15 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                                        {renderIconeCategoria(sub.nome, 'w-5 h-5 text-emerald-700 dark:text-emerald-400')}
                                      </div>
                                    )}

                                    <div className="flex-1 min-w-0">
                                      <h5 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug line-clamp-3 break-normal">
                                        {sub.nome}
                                      </h5>
                                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                        <button
                                          type="button"
                                          onClick={() => iniciarEdicaoCategoria(sub, true)}
                                          title="Ver e gerenciar grupos desta subcategoria"
                                          className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 hover:border-emerald-400 dark:bg-slate-800 dark:hover:bg-emerald-500/20 dark:text-emerald-300 dark:border-slate-700 dark:hover:border-emerald-500/50 transition cursor-pointer"
                                        >
                                          {gruposNivel3.length} {gruposNivel3.length === 1 ? 'grupo' : 'grupos'}
                                        </button>
                                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700">
                                          {qtdSub} {qtdSub === 1 ? 'item' : 'itens'}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => iniciarNovoGrupoParaSubcategoria(sub)}
                                      className="px-2 py-1 rounded-lg bg-transparent text-slate-700 border border-slate-200 hover:bg-emerald-300 hover:border-emerald-400 hover:text-black dark:bg-slate-800 dark:hover:bg-emerald-600 dark:text-emerald-300 dark:hover:text-white dark:border-slate-700 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                                      title="Adicionar Grupo / Sub-nível (Nível 3)"
                                    >
                                      <Plus className="w-3 h-3" />
                                      <span>Grupo</span>
                                    </button>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => iniciarEdicaoCategoria(sub)}
                                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-slate-200 border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                                        title="Editar subcategoria, foto e grupos"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={excluindoId === sub.id}
                                        onClick={() => abrirModalExclusao(sub)}
                                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-slate-300 dark:border-slate-700 transition cursor-pointer"
                                        title="Excluir Subcategoria"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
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
