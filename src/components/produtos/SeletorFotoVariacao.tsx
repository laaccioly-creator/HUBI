import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Link as LinkIcon,
  Loader2,
  Star,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';
import { comprimirFotoProduto } from '../../utils/imageCompressor';

interface SeletorFotoVariacaoProps {
  valorUrl?: string | null;
  valorUrls?: string[] | null;
  maxFotos?: number;
  fotosGaleria: string[];
  lojaId?: string;
  rotuloContexto?: string;
  onChange?: (novaUrl: string) => void;
  onChangeUrls?: (novasUrls: string[]) => void;
}

const normalizarListaFotos = (
  valorUrls?: string[] | null,
  valorUrl?: string | null,
  maxFotos = 5
): string[] => {
  const brutas = Array.isArray(valorUrls) && valorUrls.length > 0
    ? valorUrls
    : valorUrl
    ? [valorUrl]
    : [];
  return Array.from(new Set(brutas.map((u) => String(u || '').trim()).filter(Boolean))).slice(0, maxFotos);
};

export const SeletorFotoVariacao: React.FC<SeletorFotoVariacaoProps> = ({
  valorUrl,
  valorUrls,
  maxFotos = 5,
  fotosGaleria,
  lojaId,
  rotuloContexto,
  onChange,
  onChangeUrls
}) => {
  const [aberto, setAberto] = useState<boolean>(false);
  const [urlManual, setUrlManual] = useState<string>('');
  const [enviando, setEnviando] = useState<boolean>(false);
  const [erroUpload, setErroUpload] = useState<string | null>(null);
  const inputArquivoRef = useRef<HTMLInputElement | null>(null);
  const overlayIdRef = useRef<string>(`seletor-foto-variacao-${Math.random().toString(36).slice(2, 9)}`);

  useRegisterOverlay(aberto, () => setAberto(false), overlayIdRef.current, 'modal');

  const urlsProps = useMemo(
    () => normalizarListaFotos(valorUrls, valorUrl, maxFotos),
    [valorUrls, valorUrl, maxFotos]
  );

  const [urlsSelecionadas, setUrlsSelecionadas] = useState<string[]>(urlsProps);

  useEffect(() => {
    setUrlsSelecionadas((prev) => {
      if (prev.length === urlsProps.length && prev.every((u, idx) => u === urlsProps[idx])) {
        return prev;
      }
      return urlsProps;
    });
  }, [urlsProps]);

  const fotoCapa = urlsSelecionadas[0] || '';
  const galeriaLimpa = useMemo(
    () => Array.from(new Set((fotosGaleria || []).map((u) => String(u || '').trim()).filter(Boolean))),
    [fotosGaleria]
  );

  const emitirAtualizacao = (proximasUrls: string[]) => {
    const limpas = Array.from(new Set(proximasUrls.map((u) => String(u || '').trim()).filter(Boolean))).slice(
      0,
      maxFotos
    );
    setUrlsSelecionadas(limpas);
    if (onChangeUrls) {
      onChangeUrls(limpas);
    }
    if (onChange) {
      onChange(limpas[0] || '');
    }
  };

  const abrirModal = () => {
    setUrlsSelecionadas(urlsProps);
    setUrlManual('');
    setErroUpload(null);
    setAberto(true);
  };

  const handleConcluir = () => {
    emitirAtualizacao(urlsSelecionadas);
    setAberto(false);
  };

  const handleToggleFotoGaleria = (url: string) => {
    const alvo = String(url || '').trim();
    if (!alvo) return;
    setErroUpload(null);
    if (urlsSelecionadas.includes(alvo)) {
      emitirAtualizacao(urlsSelecionadas.filter((u) => u !== alvo));
      return;
    }
    if (urlsSelecionadas.length >= maxFotos) {
      setErroUpload(`Limite de ${maxFotos} fotos por opção atingido. Remova uma foto antes de adicionar outra.`);
      return;
    }
    emitirAtualizacao([...urlsSelecionadas, alvo]);
  };

  const handleDefinirComoCapa = (url: string) => {
    const semAlvo = urlsSelecionadas.filter((u) => u !== url);
    emitirAtualizacao([url, ...semAlvo]);
  };

  const handleRemoverFoto = (url: string) => {
    setErroUpload(null);
    emitirAtualizacao(urlsSelecionadas.filter((u) => u !== url));
  };

  const handleAplicarUrlManual = () => {
    const limpa = urlManual.trim();
    if (!limpa) {
      setErroUpload('Cole uma URL válida de imagem.');
      return;
    }
    if (urlsSelecionadas.includes(limpa)) {
      setUrlManual('');
      return;
    }
    if (urlsSelecionadas.length >= maxFotos) {
      setErroUpload(`Limite de ${maxFotos} fotos por opção atingido.`);
      return;
    }
    emitirAtualizacao([...urlsSelecionadas, limpa]);
    setUrlManual('');
    setErroUpload(null);
  };

  const handleUploadArquivos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = '';
    if (arquivos.length === 0) return;

    const vagasRestantes = maxFotos - urlsSelecionadas.length;
    if (vagasRestantes <= 0) {
      setErroUpload(`Limite de ${maxFotos} fotos por opção já atingido.`);
      return;
    }

    const selecionados = arquivos.slice(0, vagasRestantes);
    if (arquivos.length > vagasRestantes) {
      setErroUpload(`Apenas ${vagasRestantes} foto(s) adicionada(s) para respeitar o máximo de ${maxFotos} por opção.`);
    } else {
      setErroUpload(null);
    }

    setEnviando(true);
    try {
      const novasUrls: string[] = [];

      for (const arquivo of selecionados) {
        try {
          const { blob, dataUrl } = await comprimirFotoProduto(arquivo, {
            maxDimension: 1024,
            quality: 0.78
          });

          const caminho = `${lojaId || 'geral'}/variacoes/${Date.now()}_${Math.random()
            .toString(36)
            .substring(2, 8)}.jpg`;

          const { error } = await supabase.storage
            .from('produtos')
            .upload(caminho, blob, {
              contentType: 'image/jpeg',
              upsert: true
            });

          if (error) {
            novasUrls.push(dataUrl);
          } else {
            const { data: publicData } = supabase.storage.from('produtos').getPublicUrl(caminho);
            novasUrls.push(publicData?.publicUrl || dataUrl);
          }
        } catch {
          // Fallback simples caso compressão falhe em formato atípico
          const dataUrlFallback = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
            reader.readAsDataURL(arquivo);
          });
          if (dataUrlFallback) novasUrls.push(dataUrlFallback);
        }
      }

      if (novasUrls.length > 0) {
        emitirAtualizacao([...urlsSelecionadas, ...novasUrls]);
      }
    } catch {
      setErroUpload('Não foi possível processar uma ou mais fotos. Tente novamente ou cole a URL.');
    } finally {
      setEnviando(false);
    }
  };

  const modalConteudo = aberto ? (
    <div
      className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in"
      onClick={() => setAberto(false)}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-black dark:text-white flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                Fotos da opção{rotuloContexto ? ` (${rotuloContexto})` : ''} • {urlsSelecionadas.length}/{maxFotos}
              </span>
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Adicione até {maxFotos} fotos exclusivas desta variação/cor. A 1ª foto é a capa.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAberto(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:text-black dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
          {/* Slots ativos da variação (até 5 fotos) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-black dark:text-slate-200">
                Fotos vinculadas ({urlsSelecionadas.length}/{maxFotos})
              </span>
              {urlsSelecionadas.length > 0 && (
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Toque na estrela para definir como capa
                </span>
              )}
            </div>

            {urlsSelecionadas.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {urlsSelecionadas.map((url, idx) => (
                  <div
                    key={`vinc-${idx}`}
                    className={`relative aspect-[3/4] rounded-xl border-2 overflow-hidden bg-slate-100 dark:bg-slate-950 ${
                      idx === 0
                        ? 'border-emerald-500 ring-2 ring-emerald-400/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <img src={url} alt={`Foto ${idx + 1}`} className="w-full h-full object-contain p-1" />
                    {idx === 0 ? (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-emerald-300 text-black border border-emerald-400 text-[9px] font-black uppercase">
                        1ª Capa
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDefinirComoCapa(url)}
                        title="Definir como capa"
                        className="absolute top-1 left-1 w-6 h-6 rounded-full bg-white/90 hover:bg-emerald-300 text-black border border-slate-300 flex items-center justify-center shadow cursor-pointer transition"
                      >
                        <Star className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoverFoto(url)}
                      title="Remover foto"
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-white/90 hover:bg-rose-500 hover:text-white text-rose-600 border border-slate-300 flex items-center justify-center shadow cursor-pointer transition"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-3 text-center">
                Nenhuma foto definida ainda. Envie fotos abaixo ou escolha da galeria principal.
              </div>
            )}
          </div>

          {/* Enviar fotos do dispositivo (seleção múltipla + compressão) */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-black dark:text-slate-200 block">
              1. Enviar fotos do dispositivo (até {maxFotos} por vez)
            </span>
            <input
              ref={inputArquivoRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleUploadArquivos}
              className="hidden"
            />
            <button
              type="button"
              disabled={enviando || urlsSelecionadas.length >= maxFotos}
              onClick={() => inputArquivoRef.current?.click()}
              className="w-full py-2.5 px-3 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>
                {enviando
                  ? 'Comprimindo e enviando...'
                  : urlsSelecionadas.length >= maxFotos
                  ? `Limite de ${maxFotos} fotos atingido`
                  : 'Selecionar fotos do dispositivo'}
              </span>
            </button>
          </div>

          {/* Escolher da galeria principal do produto */}
          {galeriaLimpa.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-bold text-black dark:text-slate-200 block">
                2. Ou marcar/desmarcar da galeria do produto
              </span>
              <div className="grid grid-cols-4 gap-2">
                {galeriaLimpa.map((foto, idx) => {
                  const ordemSelecao = urlsSelecionadas.indexOf(foto);
                  const selecionada = ordemSelecao >= 0;
                  return (
                    <button
                      key={`galeria-${idx}`}
                      type="button"
                      onClick={() => handleToggleFotoGaleria(foto)}
                      className={`relative aspect-[3/4] rounded-xl border-2 overflow-hidden bg-slate-100 dark:bg-slate-950 transition cursor-pointer ${
                        selecionada
                          ? 'border-emerald-500 ring-2 ring-emerald-400/40'
                          : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                      }`}
                    >
                      <img src={foto} alt={`Galeria ${idx + 1}`} className="w-full h-full object-contain p-1" />
                      {selecionada && (
                        <>
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-emerald-300 text-black border border-emerald-400 text-[9px] font-black leading-none shadow-xs">
                            {ordemSelecao === 0 ? '1ª Capa' : `${ordemSelecao + 1}ª`}
                          </span>
                          <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-emerald-400 text-black flex items-center justify-center shadow">
                            <Check className="w-3 h-3" />
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Colar URL */}
          <div className="space-y-2">
            <span className="text-xs font-bold text-black dark:text-slate-200 block">
              3. Ou adicionar por URL
            </span>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={urlManual}
                  onChange={(e) => setUrlManual(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleAplicarUrlManual();
                    }
                  }}
                  placeholder="https://..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-black dark:text-white focus:outline-none focus:border-emerald-600"
                />
              </div>
              <button
                type="button"
                disabled={urlsSelecionadas.length >= maxFotos}
                onClick={handleAplicarUrlManual}
                className="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-black dark:text-white border border-slate-300 dark:border-slate-700 font-bold text-xs transition cursor-pointer shrink-0 disabled:opacity-50"
              >
                Adicionar
              </button>
            </div>
          </div>

          {erroUpload && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{erroUpload}</p>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-between items-center gap-2">
          {urlsSelecionadas.length > 0 ? (
            <button
              type="button"
              onClick={() => emitirAtualizacao([])}
              className="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-1 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar todas</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-600 dark:text-slate-400">Opcional</span>
          )}
          <button
            type="button"
            onClick={handleConcluir}
            className="px-4 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs transition cursor-pointer"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={abrirModal}
        title={
          urlsSelecionadas.length > 0
            ? `${urlsSelecionadas.length}/${maxFotos} foto(s) da variação${rotuloContexto ? ` (${rotuloContexto})` : ''} — clique para gerenciar`
            : `Adicionar até ${maxFotos} fotos${rotuloContexto ? ` para ${rotuloContexto}` : ''}`
        }
        className={`relative w-12 h-14 rounded-xl border overflow-hidden flex items-center justify-center transition cursor-pointer shrink-0 group ${
          fotoCapa
            ? 'border-emerald-500 bg-slate-100 dark:bg-slate-900 shadow-xs'
            : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
        }`}
      >
        {fotoCapa ? (
          <>
            <img
              src={fotoCapa}
              alt={rotuloContexto || 'Capa da variação'}
              className="w-full h-full object-contain p-0.5"
            />
            <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/80 text-white text-[9px] font-black leading-tight">
              {urlsSelecionadas.length}/{maxFotos}
            </span>
            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
              <Camera className="w-4 h-4 text-white" />
            </span>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-0.5">
            <Camera className="w-3.5 h-3.5" />
            <span className="text-[8px] font-bold uppercase leading-none">0/{maxFotos}</span>
          </div>
        )}
      </button>

      {modalConteudo && typeof document !== 'undefined' ? createPortal(modalConteudo, document.body) : modalConteudo}
    </>
  );
};
