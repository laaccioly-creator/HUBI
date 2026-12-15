import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Search, Check, Image as ImageIcon, AlertCircle, Plus, Globe, Loader2, ExternalLink, Key, RefreshCw, Package, Wrench, Tag } from 'lucide-react';
import {
  pesquisarFotosProdutoNaInternet,
  identificarTermoBuscaPorFotoIA,
  obterNomeSegmentoLoja,
  obterEspecialidadeLoja,
  FotoResultadoInternet,
  SerpApiQuotaError,
  SerpApiAuthError
} from '../services/geminiService';
import {
  extrairRamoCurtoLoja,
  montarQueryHierarquicaFotos,
  ranquearEFiltrarFotosParaServico,
  sanitizarQuerySerperFree,
  type ContextoHierarquicoBuscaFotos
} from '../services/serpApiService';
import { obterTermoEspecificoTaxonomia } from '../utils/categoriasHierarquia';
import { SpinnerPesquisandoIA } from './SpinnerPesquisandoIA';
import { ModalQuotaExcedidaSerpApi } from './ModalQuotaExcedidaSerpApi';
import type { PayloadBase64IA } from '../utils/imageCompressor';
import {
  espelharLoteObrigatorioNoStorage,
  type OrigemImagemParaEspelhar
} from '../services/imagemStorageService';

const NOMES_TERMO_GENERICO = new Set([
  '',
  'produto',
  'novo produto',
  'item',
  'sem nome',
  'serviço',
  'servico'
]);

const TIMEOUT_IDENTIFICACAO_FOTO_IA_MS = 10000;

const REGEX_DOMINIO_BLOQUEADO_HOTLINK =
  /(?:^|[./])(instagram\.com|cdninstagram\.com|fbcdn\.net|facebook\.com|tiktok\.com|tiktokcdn\.com)(?:[/:?]|$)/i;

function ehFotoDominioBloqueado(foto: FotoResultadoInternet): boolean {
  const textoAlvo = [foto.urlOriginal, foto.url, foto.fonte].filter(Boolean).join(' ');
  return REGEX_DOMINIO_BLOQUEADO_HOTLINK.test(textoAlvo);
}

function ehTermoBuscaGenerico(termo: string): boolean {
  return NOMES_TERMO_GENERICO.has(termo.trim().toLowerCase());
}

interface ModalPesquisaFotosInternetProps {
  isOpen: boolean;
  onClose: () => void;
  onAdicionarFotos: (fotosUrls: string[]) => void;
  nomeInicial: string;
  codigoBarrasInicial?: string;
  fotosAtuaisCount: number;
  maxFotos?: number;
  fotoReferencia?: string;
  fotoReferenciaBase64?: PayloadBase64IA | null;
  segmentoLoja?: string;
  especialidadeLoja?: string;
  loja?: any;
  lojaId?: string;
  tipoItem?: 'produto' | 'servico';
  categoriaId?: string;
  categoriaNome?: string;
  categoriasDisponiveis?: Array<{ id: string; nome: string }>;
  subcategoriaNome?: string;
  grupoNome?: string;
  trilhaCategoria?: string;
  onAlterarTipoItem?: (novoTipo: 'produto' | 'servico') => void;
  onAlterarCategoria?: (novaCategoriaId: string) => void;
  onAbrirConfiguracaoChave?: () => void;
}

export const ModalPesquisaFotosInternet: React.FC<ModalPesquisaFotosInternetProps> = ({
  isOpen,
  onClose,
  onAdicionarFotos,
  nomeInicial,
  codigoBarrasInicial = '',
  fotosAtuaisCount,
  maxFotos = 7,
  fotoReferencia,
  fotoReferenciaBase64,
  segmentoLoja,
  especialidadeLoja,
  loja,
  lojaId,
  tipoItem = 'produto',
  categoriaId = '',
  categoriaNome,
  categoriasDisponiveis = [],
  subcategoriaNome,
  grupoNome,
  trilhaCategoria,
  onAlterarTipoItem,
  onAlterarCategoria,
  onAbrirConfiguracaoChave
}) => {
  const fotoReferenciaBase64Ref = useRef<PayloadBase64IA | null>(fotoReferenciaBase64 ?? null);
  fotoReferenciaBase64Ref.current = fotoReferenciaBase64 ?? null;
  const [termoBusca, setTermoBusca] = useState<string>('');
  const [urlManual, setUrlManual] = useState<string>('');
  const [carregando, setCarregando] = useState<boolean>(false);
  const [identificandoFotoIA, setIdentificandoFotoIA] = useState<boolean>(false);
  const termoSimplificadoIARef = useRef<string>('');
  const usuarioEditouBuscaRef = useRef<boolean>(false);
  const analiseIniciadaRef = useRef<string | null>(null);
  const trocaInternaEmAndamentoRef = useRef<boolean>(false);
  const modalAbertoRef = useRef<boolean>(isOpen);
  modalAbertoRef.current = isOpen;
  const [tipoItemLocal, setTipoItemLocal] = useState<'produto' | 'servico'>(tipoItem);
  const [categoriaIdLocal, setCategoriaIdLocal] = useState<string>(categoriaId || '');
  const [fotosEncontradas, setFotosEncontradas] = useState<FotoResultadoInternet[]>([]);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [erroAutenticacao, setErroAutenticacao] = useState<boolean>(false);
  const [modalQuotaAberta, setModalQuotaAberta] = useState<boolean>(false);
  const [imagensCarregadas, setImagensCarregadas] = useState<Set<string>>(new Set());
  const [imagensComErro, setImagensComErro] = useState<Set<string>>(new Set());
  const [mensagemToast, setMensagemToast] = useState<string | null>(null);
  const [arrastandoSobre, setArrastandoSobre] = useState<boolean>(false);
  const [salvandoGaleria, setSalvandoGaleria] = useState<boolean>(false);
  const [erroSalvamentoGaleria, setErroSalvamentoGaleria] = useState<string | null>(null);

  useEffect(() => {
    setTipoItemLocal(tipoItem);
  }, [tipoItem]);

  useEffect(() => {
    setCategoriaIdLocal(categoriaId || '');
  }, [categoriaId]);

  const lojaIdEfetivo = String(lojaId || loja?.id || '').trim();
  const lojaEfetiva = loja
    ? { ...loja, id: lojaIdEfetivo || loja.id }
    : lojaIdEfetivo
      ? { id: lojaIdEfetivo }
      : undefined;
  const vagasDisponiveis = Math.max(0, maxFotos - fotosAtuaisCount);
  const segmentoEfetivo = segmentoLoja || obterNomeSegmentoLoja(lojaEfetiva);
  const ramoCurtoLoja = extrairRamoCurtoLoja(segmentoEfetivo);
  const ehServico = tipoItemLocal === 'servico';
  const codigoBarrasValido =
    !ehServico && /^\d{8,14}$/.test(codigoBarrasInicial.trim())
      ? codigoBarrasInicial.trim()
      : '';
  const especialidadeEfetiva = especialidadeLoja || obterEspecialidadeLoja(lojaEfetiva);
  const categoriaNomeLocal = categoriaIdLocal
    ? categoriasDisponiveis.find((c) => c.id === categoriaIdLocal)?.nome || categoriaNome
    : onAlterarCategoria
      ? undefined
      : categoriaNome;
  const contextoCategoriaBusca = obterTermoEspecificoTaxonomia({
    categoriaNome: categoriaNomeLocal,
    subcategoriaNome: categoriaIdLocal === (categoriaId || '') ? subcategoriaNome : undefined,
    grupoNome: categoriaIdLocal === (categoriaId || '') ? grupoNome : undefined,
    trilhaCategoria: categoriaIdLocal === (categoriaId || '') ? trilhaCategoria : undefined
  });
  const contextoHierarquico: ContextoHierarquicoBuscaFotos = {
    grupoNome: (categoriaIdLocal === (categoriaId || '') ? grupoNome : undefined)?.trim() || undefined,
    subcategoriaNome: (categoriaIdLocal === (categoriaId || '') ? subcategoriaNome : undefined)?.trim() || undefined,
    categoriaNome: categoriaNomeLocal?.trim() || undefined,
    segmentoLoja: segmentoEfetivo || undefined,
    especialidadeLoja: especialidadeEfetiva || undefined,
    contextoCategoria: contextoCategoriaBusca || undefined
  };
  const consultaEnriquecidaPreview =
    sanitizarQuerySerperFree(
      montarQueryHierarquicaFotos(termoBusca, contextoHierarquico, { ancorarEntreAspas: false }) ||
        termoBusca,
      90
    );

  // Captura direta via Ctrl+V (Colar Imagem da área de transferência)
  useEffect(() => {
    if (!isOpen) return;

    const handlePaste = (e: ClipboardEvent) => {
      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      const items = Array.from(clipboardData.items || []);
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = () => {
              const base64Url = reader.result as string;
              if (base64Url) {
                setFotosEncontradas((prev) => [
                  { url: base64Url, titulo: 'Foto copiada da internet (Ctrl+V)', fonte: 'Área de Transferência' },
                  ...prev
                ]);
                setSelecionadas((prev) => {
                  const n = new Set(prev);
                  n.add(base64Url);
                  return n;
                });
                setMensagemToast('Foto colada com sucesso via Ctrl+V!');
                setTimeout(() => setMensagemToast(null), 3500);
              }
            };
            reader.readAsDataURL(file);
            e.preventDefault();
            return;
          }
        }
      }

      // Se colou texto com link direto de imagem
      const text = clipboardData.getData('text')?.trim();
      if (text && (text.startsWith('http://') || text.startsWith('https://'))) {
        const isImage = /\.(jpg|jpeg|png|webp|avif|gif)(\?.*)?$/i.test(text) || text.includes('image') || text.includes('img') || text.includes('photo');
        if (isImage) {
          setUrlManual(text);
          setMensagemToast('Link de foto inserido! Clique em Adicionar Link.');
          setTimeout(() => setMensagemToast(null), 3000);
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen]);

  const realizarBusca = useCallback(
    async (
      termo: string,
      opcoesBusca?:
        | {
            termoSimplificadoOpcional?: string;
            ignorarCache?: boolean;
            tipoItemOverride?: 'produto' | 'servico';
            categoriaNomeOverride?: string;
            limparSubtaxonomia?: boolean;
          }
        | string
    ): Promise<number> => {
      const termoTratado = sanitizarQuerySerperFree(termo, 90);
      const opts = typeof opcoesBusca === 'object' ? opcoesBusca : undefined;
      const ignorarCache = Boolean(opts?.ignorarCache);
      const tipoBusca = opts?.tipoItemOverride ?? tipoItemLocal;
      const ehServicoBusca = tipoBusca === 'servico';
      const codigoBarrasBusca =
        !ehServicoBusca && /^\d{8,14}$/.test(codigoBarrasInicial.trim())
          ? codigoBarrasInicial.trim()
          : '';
      const catNomeBusca =
        opts && 'categoriaNomeOverride' in opts ? opts.categoriaNomeOverride : categoriaNomeLocal;
      const subNomeBusca = opts?.limparSubtaxonomia ? undefined : subcategoriaNome;
      const grpNomeBusca = opts?.limparSubtaxonomia ? undefined : grupoNome;
      const trilhaBusca = opts?.limparSubtaxonomia ? undefined : trilhaCategoria;
      const contextoCatBusca = obterTermoEspecificoTaxonomia({
        categoriaNome: catNomeBusca,
        subcategoriaNome: subNomeBusca,
        grupoNome: grpNomeBusca,
        trilhaCategoria: trilhaBusca
      });

      if (!termoTratado && !fotoReferencia) {
        setErro('Digite o nome do produto ou selecione uma foto para pesquisar.');
        return 0;
      }

      setCarregando(true);
      setErro(null);
      setErroSalvamentoGaleria(null);
      setErroAutenticacao(false);
      setSelecionadas(new Set());
      setImagensCarregadas(new Set());
      setImagensComErro(new Set());

      try {
        let resultados = (
          await pesquisarFotosProdutoNaInternet(
            termoTratado,
            codigoBarrasBusca,
            fotoReferencia,
            segmentoEfetivo,
            lojaEfetiva,
            tipoBusca,
            contextoCatBusca || undefined,
            {
              grupoNome: grpNomeBusca?.trim() || undefined,
              subcategoriaNome: subNomeBusca?.trim() || undefined,
              categoriaNome: catNomeBusca?.trim() || undefined,
              especialidadeLoja: especialidadeEfetiva || undefined,
              ignorarCache
            }
          )
        ).filter((f) => !ehFotoDominioBloqueado(f));

        if (ehServicoBusca) {
          resultados = ranquearEFiltrarFotosParaServico(resultados);
        }

        setFotosEncontradas(resultados);
        if (resultados.length === 0) {
          setErro(
            'Nenhuma foto encontrada para este item na web. Você também pode colar fotos copiadas da internet usando Ctrl+V ou colar o link abaixo.'
          );
        }
        return resultados.length;
      } catch (err: unknown) {
        console.error('Erro na busca de fotos:', err);
        const mensagemErr = err instanceof Error ? err.message : '';
        const errName = err instanceof Error ? err.name : '';
        if (err instanceof SerpApiQuotaError || errName === 'SerpApiQuotaError') {
          setModalQuotaAberta(true);
          setErro(
            'Limite de cota de pesquisas gratuitas do Serper.dev atingido. Suas buscas gratuitas renovam ou adquira novos créditos.'
          );
        } else if (err instanceof SerpApiAuthError || errName === 'SerpApiAuthError') {
          setErroAutenticacao(true);
          setErro(
            mensagemErr ||
              'Chave do Serper.dev não configurada ou inválida. Cadastre sua chave gratuita (2.500 consultas gratuitas em https://serper.dev/api-key) nas Configurações da Loja.'
          );
        } else if (mensagemErr.includes('Tempo limite')) {
          setErro(
            'A busca na web demorou mais de 30 segundos para responder. Tente pesquisar novamente ou cole a imagem diretamente com Ctrl+V.'
          );
        } else {
          const msgLower = mensagemErr.toLowerCase();
          if (msgLower.includes('not allowed for free accounts') || msgLower.includes('query pattern')) {
            setErro(
              'O formato da consulta não é aceito no plano gratuito da busca de fotos. Simplifique o termo para marca e nome do produto e tente novamente.'
            );
          } else if (
            msgLower.includes('bad request') ||
            msgLower.includes('failed to fetch') ||
            msgLower.includes('failed to send a request') ||
            msgLower.includes('non-2xx')
          ) {
            setErro('Não foi possível consultar a busca de fotos no momento. Simplifique o termo e tente novamente.');
          } else {
            setErro(mensagemErr || 'Erro ao buscar fotos na internet. Tente novamente.');
          }
        }
        return 0;
      } finally {
        setCarregando(false);
      }
    },
    [
      categoriaNomeLocal,
      codigoBarrasInicial,
      especialidadeEfetiva,
      fotoReferencia,
      grupoNome,
      lojaEfetiva,
      segmentoEfetivo,
      subcategoriaNome,
      tipoItemLocal,
      trilhaCategoria
    ]
  );

  useEffect(() => {
    if (!isOpen) {
      analiseIniciadaRef.current = null;
      trocaInternaEmAndamentoRef.current = false;
      setIdentificandoFotoIA(false);
      termoSimplificadoIARef.current = '';
      usuarioEditouBuscaRef.current = false;
      return;
    }

    const nomeLimpo = nomeInicial.trim();
    const termoInicial =
      nomeLimpo && !ehTermoBuscaGenerico(nomeLimpo)
        ? nomeLimpo
        : codigoBarrasValido || nomeLimpo;
    const chaveAnalise = `${fotoReferencia || ''}::${tipoItem}::${grupoNome || ''}::${subcategoriaNome || ''}::${categoriaNome || ''}::${especialidadeEfetiva || ''}::${contextoCategoriaBusca}::${termoInicial}`;

    if (trocaInternaEmAndamentoRef.current) {
      trocaInternaEmAndamentoRef.current = false;
      analiseIniciadaRef.current = chaveAnalise;
      return;
    }

    if (analiseIniciadaRef.current === chaveAnalise) {
      return;
    }
    analiseIniciadaRef.current = chaveAnalise;

    setTermoBusca(termoInicial);
    setSelecionadas(new Set());
    setErro(null);
    setErroAutenticacao(false);
    setImagensCarregadas(new Set());
    setImagensComErro(new Set());
    termoSimplificadoIARef.current = '';
    usuarioEditouBuscaRef.current = false;

    const payloadPronto = fotoReferenciaBase64Ref.current;

    if (fotoReferencia && ehTermoBuscaGenerico(termoInicial)) {
      const identificarEBuscarPorFoto = async () => {
        setCarregando(true);
        setIdentificandoFotoIA(true);
        let timerTimeoutId: number | undefined;
        try {
          const ident = await Promise.race([
            identificarTermoBuscaPorFotoIA(
              fotoReferencia,
              segmentoEfetivo,
              lojaEfetiva,
              undefined,
              payloadPronto
            ),
            new Promise<never>((_, reject) => {
              timerTimeoutId = window.setTimeout(() => {
                reject(new Error('TIMEOUT_VISAO_IA'));
              }, TIMEOUT_IDENTIFICACAO_FOTO_IA_MS);
            })
          ]);
          if (!modalAbertoRef.current || analiseIniciadaRef.current !== chaveAnalise) return;
          setIdentificandoFotoIA(false);

          if (ident?.termoCompleto) {
            const termoLimpoIA = sanitizarQuerySerperFree(ident.termoCompleto, 90);
            const termoSimplificadoLimpo = sanitizarQuerySerperFree(ident.termoSimplificado || '', 60);
            setTermoBusca(termoLimpoIA);
            termoSimplificadoIARef.current = termoSimplificadoLimpo;
            await realizarBusca(termoLimpoIA, termoSimplificadoLimpo);
          } else {
            setCarregando(false);
            setFotosEncontradas([]);
            setErro(
              'Não foi possível ler o rótulo pela IA; digite o nome do produto acima para buscar.'
            );
          }
        } catch (err: unknown) {
          if (!modalAbertoRef.current || analiseIniciadaRef.current !== chaveAnalise) return;
          setIdentificandoFotoIA(false);
          setCarregando(false);
          setFotosEncontradas([]);
          if (err instanceof Error && err.message === 'TIMEOUT_VISAO_IA') {
            setErro(
              'A leitura da foto pela IA demorou mais que o esperado. Digite o nome do produto acima para buscar.'
            );
          } else if (err instanceof Error && err.message.trim()) {
            setErro(err.message.trim());
          } else {
            setErro(
              'Não foi possível ler o rótulo pela IA; digite o nome do produto acima para buscar.'
            );
          }
        } finally {
          if (timerTimeoutId !== undefined) {
            window.clearTimeout(timerTimeoutId);
          }
        }
      };

      void identificarEBuscarPorFoto();
    } else if (termoInicial) {
      // Caso o nome já esteja preenchido, busca imediatamente; só recorre ao Gemini Vision se não encontrar nenhuma foto
      void realizarBusca(termoInicial).then(async (qtdInicial) => {
        if (
          qtdInicial === 0 &&
          fotoReferencia &&
          modalAbertoRef.current &&
          analiseIniciadaRef.current === chaveAnalise &&
          !usuarioEditouBuscaRef.current
        ) {
          const ident = await identificarTermoBuscaPorFotoIA(
            fotoReferencia,
            segmentoEfetivo,
            lojaEfetiva,
            termoInicial,
            payloadPronto
          ).catch(() => null);
          if (
            !modalAbertoRef.current ||
            analiseIniciadaRef.current !== chaveAnalise ||
            usuarioEditouBuscaRef.current
          ) {
            return;
          }
          if (ident?.termoCompleto) {
            const termoLimpoIA = sanitizarQuerySerperFree(ident.termoCompleto, 90);
            if (termoLimpoIA && termoLimpoIA.toLowerCase() !== termoInicial.toLowerCase()) {
              const termoSimplificadoLimpo = sanitizarQuerySerperFree(ident.termoSimplificado || '', 60);
              setTermoBusca(termoLimpoIA);
              termoSimplificadoIARef.current = termoSimplificadoLimpo;
              await realizarBusca(termoLimpoIA, termoSimplificadoLimpo);
            }
          }
        }
      });
    } else {
      setFotosEncontradas([]);
    }
  }, [
    isOpen,
    nomeInicial,
    codigoBarrasValido,
    grupoNome,
    subcategoriaNome,
    categoriaNome,
    especialidadeEfetiva,
    contextoCategoriaBusca,
    fotoReferencia,
    segmentoEfetivo,
    lojaEfetiva,
    tipoItem,
    realizarBusca
  ]);

  const handleTrocarTipoItem = (novoTipo: 'produto' | 'servico') => {
    if (novoTipo === tipoItemLocal) return;
    setTipoItemLocal(novoTipo);
    trocaInternaEmAndamentoRef.current = true;
    onAlterarTipoItem?.(novoTipo);
    const termoAtual = termoBusca.trim() || nomeInicial.trim();
    if (termoAtual || fotoReferencia) {
      void realizarBusca(termoAtual, {
        ignorarCache: true,
        tipoItemOverride: novoTipo
      });
    }
  };

  const handleTrocarCategoria = (novaCategoriaId: string) => {
    setCategoriaIdLocal(novaCategoriaId);
    trocaInternaEmAndamentoRef.current = true;
    onAlterarCategoria?.(novaCategoriaId);
    const novaCatNome = novaCategoriaId
      ? categoriasDisponiveis.find((c) => c.id === novaCategoriaId)?.nome
      : undefined;
    const termoAtual = termoBusca.trim() || nomeInicial.trim();
    if (termoAtual || fotoReferencia) {
      void realizarBusca(termoAtual, {
        ignorarCache: true,
        categoriaNomeOverride: novaCatNome,
        limparSubtaxonomia: true
      });
    }
  };

  const toggleSelecao = (foto: FotoResultadoInternet) => {
    if (salvandoGaleria) return;
    setErroSalvamentoGaleria(null);
    const urlAlvo = foto.urlOriginal || foto.url;
    const novoSet = new Set(selecionadas);
    if (novoSet.has(urlAlvo)) {
      novoSet.delete(urlAlvo);
    } else {
      if (novoSet.size >= vagasDisponiveis) {
        alert(`Você só pode selecionar mais ${vagasDisponiveis} foto(s), pois o produto aceita no máximo ${maxFotos} fotos.`);
        return;
      }
      novoSet.add(urlAlvo);
    }
    setSelecionadas(novoSet);
  };

  const espelharEConfirmarItens = async (itens: OrigemImagemParaEspelhar[]): Promise<boolean> => {
    if (itens.length === 0 || salvandoGaleria) return false;

    if (!lojaIdEfetivo) {
      onAdicionarFotos(itens.map((i) => i.imageUrl).filter(Boolean));
      onClose();
      return true;
    }

    try {
      setSalvandoGaleria(true);
      setErroSalvamentoGaleria(null);

      const { urlsSalvas } = await espelharLoteObrigatorioNoStorage(itens, lojaIdEfetivo);

      if (urlsSalvas.length === 0) {
        setErroSalvamentoGaleria(
          'Não foi possível salvar as fotos selecionadas porque o site de origem bloqueou o download. Escolha outras imagens.'
        );
        return false;
      }

      onAdicionarFotos(urlsSalvas);
      onClose();
      return true;
    } catch {
      setErroSalvamentoGaleria('Não foi possível salvar as fotos na galeria. Tente novamente.');
      return false;
    } finally {
      setSalvandoGaleria(false);
    }
  };

  const handleConfirmar = async () => {
    if (selecionadas.size === 0 || salvandoGaleria) return;
    const itens: OrigemImagemParaEspelhar[] = Array.from(selecionadas).map((urlSel) => {
      const fotoCorrespondente = fotosEncontradas.find(
        (f) => (f.urlOriginal || f.url) === urlSel || f.url === urlSel || f.thumbnail === urlSel
      );
      return {
        imageUrl: urlSel,
        thumbnailUrl: fotoCorrespondente?.thumbnail || fotoCorrespondente?.url || null
      };
    });
    await espelharEConfirmarItens(itens);
  };

  const handleAdicionarUnica = async (foto: FotoResultadoInternet) => {
    const urlAlvo = foto.urlOriginal || foto.url;
    await espelharEConfirmarItens([
      {
        imageUrl: urlAlvo,
        thumbnailUrl: foto.thumbnail || foto.url || null
      }
    ]);
  };

  const handleAdicionarManual = async () => {
    const limpo = urlManual.trim();
    if (!limpo.startsWith('http://') && !limpo.startsWith('https://')) return;
    const ok = await espelharEConfirmarItens([{ imageUrl: limpo }]);
    if (ok) {
      setUrlManual('');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-in fade-in">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setArrastandoSobre(true);
        }}
        onDragLeave={() => setArrastandoSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastandoSobre(false);
          const files = Array.from(e.dataTransfer.files || []);
          const imageFile = files.find(f => f.type.startsWith('image/'));
          if (imageFile) {
            const reader = new FileReader();
            reader.onload = () => {
              const b64 = reader.result as string;
              if (b64) {
                setFotosEncontradas(prev => [
                  { url: b64, titulo: 'Foto arrastada e solta', fonte: 'Upload Direto' },
                  ...prev
                ]);
                setSelecionadas(prev => new Set(prev).add(b64));
                setMensagemToast('Foto adicionada por arrastar e soltar!');
                setTimeout(() => setMensagemToast(null), 3000);
              }
            };
            reader.readAsDataURL(imageFile);
          }
        }}
        className={`bg-white dark:bg-slate-900 border rounded-3xl w-full max-w-3xl max-h-[88vh] [@supports(height:100dvh)]:max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150 transition-all ${
          arrastandoSobre ? 'border-teal-400 ring-4 ring-teal-500/30' : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Notificação Toast */}
        {mensagemToast && (
          <div className="bg-gradient-to-r from-teal-500 to-emerald-600 text-white font-bold text-xs py-2 px-4 text-center animate-in fade-in flex items-center justify-center gap-1.5 shadow-md shrink-0">
            <Check className="w-4 h-4" />
            <span>{mensagemToast}</span>
          </div>
        )}

        {/* Header do Modal */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-500 to-indigo-600 flex items-center justify-center text-white shadow-md shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                    Pesquisar Fotos na Internet
                  </h3>
                  <span className="text-[10px] bg-teal-50 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 px-2 py-0.5 rounded-full font-bold">
                    Galeria Online
                  </span>
                  {ramoCurtoLoja && (
                    <span className="text-[10px] bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 px-2 py-0.5 rounded-full font-bold truncate max-w-[130px] sm:max-w-xs" title={`Segmento Ativo: ${segmentoEfetivo}`}>
                      {ramoCurtoLoja}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-md mt-0.5">
                  Vagas na galeria: {vagasDisponiveis} de {maxFotos} fotos disponíveis • <span className="text-slate-800 dark:text-slate-300">Suporta colar foto com Ctrl+V</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={salvandoGaleria}
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Seletor Interativo: Tipo de Item (Produto Físico vs Serviço) + Categoria */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-0.5">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 gap-1 self-start">
              <button
                type="button"
                disabled={carregando}
                onClick={() => handleTrocarTipoItem('produto')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  !ehServico
                    ? 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500 shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border border-transparent dark:bg-transparent dark:hover:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Produto Físico</span>
              </button>
              <button
                type="button"
                disabled={carregando}
                onClick={() => handleTrocarTipoItem('servico')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  ehServico
                    ? 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500 shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border border-transparent dark:bg-transparent dark:hover:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Serviço</span>
              </button>
            </div>

            {categoriasDisponiveis.length > 0 && (
              <div className="flex items-center gap-1.5 flex-1 min-w-0 sm:max-w-xs">
                <Tag className="w-3.5 h-3.5 text-slate-700 dark:text-slate-400 shrink-0" />
                <select
                  aria-label="Filtrar busca de fotos por categoria"
                  disabled={carregando}
                  value={categoriaIdLocal}
                  onChange={(e) => handleTrocarCategoria(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-950 dark:hover:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none transition cursor-pointer disabled:opacity-60 truncate"
                >
                  <option value="">Sem filtro / Geral</option>
                  {categoriasDisponiveis.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Barra de Busca de Fotos */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/50 shrink-0">
          {fotoReferencia && (
            <div className="flex items-center gap-3 mb-3 p-3 rounded-2xl bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/25">
              <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-teal-300 dark:border-teal-500/40 bg-white dark:bg-slate-900 shadow-sm">
                <img src={fotoReferencia} alt="Foto de Referência" className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse" />
                  Pesquisa Híbrida Ativa (Foto + IA + Catálogo)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate mt-0.5">
                  A IA examina a foto do produto para buscar imagens em alta resolução em lojas e e-commerces.
                </span>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void realizarBusca(termoBusca, { ignorarCache: true });
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={termoBusca}
                onChange={(e) => {
                  usuarioEditouBuscaRef.current = true;
                  termoSimplificadoIARef.current = '';
                  setTermoBusca(e.target.value);
                }}
                placeholder={
                  ehServico
                    ? 'Ex: Hidratação Capilar, Corte Feminino, Escova Progressiva...'
                    : 'Ex: Coca Cola Lata 350ml, Camiseta Preta...'
                }
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-teal-500 rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition shadow-2xs"
              />
            </div>
            <button
              type="submit"
              disabled={carregando || !termoBusca.trim()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-400 hover:to-emerald-500 text-white font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition"
            >
              <Search className="w-4 h-4" />
              <span>Buscar</span>
            </button>
          </form>

          {/* Opção rápida de colar link direto de foto */}
          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={urlManual}
              onChange={(e) => setUrlManual(e.target.value)}
              placeholder="Ou cole o link de uma foto da internet (URL)..."
              className="flex-1 bg-white dark:bg-slate-900/80 border border-slate-300 dark:border-slate-800 focus:border-teal-500/60 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition shadow-2xs"
            />
            <button
              type="button"
              disabled={salvandoGaleria || !urlManual.trim().startsWith('http')}
              onClick={() => void handleAdicionarManual()}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-teal-600 disabled:opacity-40 text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 border border-slate-200 dark:border-transparent"
            >
              {salvandoGaleria ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{salvandoGaleria ? 'Salvando...' : 'Adicionar Link'}</span>
            </button>
          </div>
        </div>

        {/* Conteúdo: Spinner / Erro / Grid de Fotos */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0">
          {carregando ? (
            <div className="py-12 flex items-center justify-center">
              <SpinnerPesquisandoIA
                texto={identificandoFotoIA ? 'Analisando foto' : 'Pesquisando'}
                subtexto={
                  identificandoFotoIA
                    ? 'Identificando produto pela foto com Inteligência Artificial...'
                    : `Buscando fotos de boa qualidade para "${consultaEnriquecidaPreview}"...`
                }
              />
            </div>
          ) : erro ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-3 max-w-md mx-auto">
              <AlertCircle className="w-10 h-10 text-amber-400" />
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed">{erro}</p>
              {erroAutenticacao && onAbrirConfiguracaoChave && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAbrirConfiguracaoChave();
                  }}
                  className="mt-2 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs flex items-center gap-2 transition cursor-pointer shadow-lg shadow-teal-500/20"
                >
                  <Key className="w-4 h-4" />
                  <span>Configurar Chave Serper.dev</span>
                </button>
              )}
              {!erroAutenticacao && (
                <p className="text-[11px] text-slate-500">
                  Dica: experimente buscar pelo nome comercial ou pela marca principal do item.
                </p>
              )}
            </div>
          ) : fotosEncontradas.length > 0 ? (
            (() => {
              const fotosValidas = fotosEncontradas
                .filter(f => {
                  const urlAlvo = f.urlOriginal || f.url;
                  return !imagensComErro.has(urlAlvo);
                })
                .slice(0, 16);
            if (fotosValidas.length === 0 && fotosEncontradas.length > 0) {
              return (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3 max-w-md mx-auto">
                  <AlertCircle className="w-10 h-10 text-amber-400" />
                  <p className="text-xs sm:text-sm text-slate-300">Não foi possível carregar as fotos encontradas.</p>
                  <p className="text-[11px] text-slate-500">Tente buscar por um termo mais específico ou pelo nome da marca.</p>
                </div>
              );
            }
            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-slate-400 pb-1">
                  <span>
                    {fotosValidas.length} fotos encontradas. Clique para selecionar ou adicionar:
                  </span>
                  <span className="font-bold text-teal-400">
                    {selecionadas.size} selecionada(s)
                  </span>
                </div>

                {/* Grid Responsivo de fotos */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                  {fotosValidas.map((foto) => {
                    const urlAlvo = foto.urlOriginal || foto.url;
                    const urlExibicao = urlAlvo;
                    const estaSelecionada = selecionadas.has(urlAlvo);
                    const estaCarregada = imagensCarregadas.has(urlExibicao);

                    return (
                      <div
                        key={urlAlvo}
                        onClick={() => toggleSelecao(foto)}
                        className={`group relative rounded-2xl overflow-hidden border-2 cursor-pointer transition flex flex-col bg-white dark:bg-slate-800/80 shadow-xs ${
                          estaSelecionada
                            ? 'border-teal-500 ring-2 ring-teal-500/40'
                            : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-500'
                        }`}
                      >
                        {/* Imagem */}
                        <div className="relative aspect-square w-full bg-slate-50 dark:bg-slate-950 flex items-center justify-center overflow-hidden p-2">
                          {!estaCarregada && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/90 dark:bg-slate-900/90 z-10 gap-1.5">
                              <Loader2 className="w-5 h-5 text-teal-500 animate-spin" />
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Carregando foto...</span>
                            </div>
                          )}

                          <img
                            src={urlExibicao}
                            alt={foto.titulo || 'Foto do produto'}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-contain group-hover:scale-105 transition-all duration-300 ${
                              estaCarregada ? 'opacity-100' : 'opacity-0'
                            }`}
                            loading="lazy"
                            onLoad={() => {
                              setImagensCarregadas(prev => new Set(prev).add(urlExibicao));
                            }}
                            onError={() => {
                              setImagensComErro(prev => new Set(prev).add(urlAlvo));
                              setFotosEncontradas(prev => prev.filter(f => (f.urlOriginal || f.url) !== urlAlvo));
                              setSelecionadas(prev => {
                                if (!prev.has(urlAlvo)) return prev;
                                const next = new Set(prev);
                                next.delete(urlAlvo);
                                return next;
                              });
                            }}
                          />

                          {/* Badge de Resolução HD */}
                          {foto.largura && foto.largura >= 600 && (
                            <span className="absolute top-2 left-2 text-[9px] font-extrabold bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-600/60 z-20 shadow-xs">
                              HD
                            </span>
                          )}

                          {/* Checkbox de Seleção */}
                          <div
                            className={`absolute top-2 right-2 w-6 h-6 rounded-lg flex items-center justify-center transition shadow-xs z-20 ${
                              estaSelecionada
                                ? 'bg-teal-500 text-white'
                                : 'bg-black/30 dark:bg-black/50 text-transparent border border-white/60 group-hover:border-white'
                            }`}
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                          </div>

                          {/* Tag de Fonte */}
                          <span className="absolute bottom-1.5 left-1.5 text-[9px] font-bold bg-white/95 dark:bg-slate-900/85 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700/80 z-20 shadow-2xs">
                            {foto.fonte || 'Web'}
                          </span>
                        </div>

                        {/* Título & Ação rápida */}
                        <div className="p-2 flex flex-col justify-between flex-1 bg-white dark:bg-slate-850 border-t border-slate-100 dark:border-transparent">
                          <p className="text-[11px] font-medium text-slate-800 dark:text-slate-200 line-clamp-2 leading-tight">
                            {foto.titulo || 'Foto do produto'}
                          </p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelecao(foto);
                            }}
                            className={`mt-2 w-full py-1.5 text-[10px] font-bold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer ${
                              estaSelecionada
                                ? 'bg-teal-500 text-white font-black shadow-xs'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 dark:text-slate-200 dark:hover:text-white'
                            }`}
                          >
                            {estaSelecionada ? (
                              <>
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                                <span>Foto Selecionada</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>Selecionar Foto</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()
          ) : (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-2 text-slate-400">
              <ImageIcon className="w-10 h-10 text-slate-400 dark:text-slate-600" />
              <p className="text-xs">Digite o nome do produto e clique em Buscar para localizar fotos.</p>
            </div>
          )}
        </div>

        {erroSalvamentoGaleria && (
          <div className="mx-4 mb-3 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{erroSalvamentoGaleria}</span>
          </div>
        )}

        {/* Footer do Modal */}
        <div className="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {salvandoGaleria ? (
              <span className="text-emerald-600 dark:text-emerald-300 font-bold flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Salvando fotos na galeria...</span>
              </span>
            ) : selecionadas.size > 0 ? (
              <span className="text-teal-600 dark:text-teal-300 font-bold">
                {selecionadas.size} foto(s) pronta(s) para adicionar
              </span>
            ) : (
              <span>Selecione uma ou mais fotos para incluir</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={salvandoGaleria}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer border border-slate-200 dark:border-transparent disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Cancelar
            </button>

            <button
              type="button"
              disabled={selecionadas.size === 0 || salvandoGaleria}
              onClick={() => void handleConfirmar()}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-400 hover:to-emerald-500 text-white text-xs font-black shadow-lg shadow-teal-500/20 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              {salvandoGaleria ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Salvando fotos na galeria...</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>Adicionar à Galeria ({selecionadas.size})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Modal de Alerta de Cota Mensal Excedida (250 buscas) */}
      <ModalQuotaExcedidaSerpApi
        isOpen={modalQuotaAberta}
        onClose={() => setModalQuotaAberta(false)}
      />
    </div>
  );
};
