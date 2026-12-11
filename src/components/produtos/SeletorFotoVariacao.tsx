import React, { useRef, useState } from 'react';
import { Camera, Check, Image as ImageIcon, Link as LinkIcon, Loader2, Trash2, Upload, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useRegisterOverlay } from '../../hooks/useRegisterOverlay';

interface SeletorFotoVariacaoProps {
  valorUrl?: string | null;
  fotosGaleria: string[];
  lojaId?: string;
  rotuloContexto?: string;
  onChange: (novaUrl: string) => void;
}

export const SeletorFotoVariacao: React.FC<SeletorFotoVariacaoProps> = ({
  valorUrl,
  fotosGaleria,
  lojaId,
  rotuloContexto,
  onChange
}) => {
  const [aberto, setAberto] = useState<boolean>(false);
  const [urlManual, setUrlManual] = useState<string>('');
  const [enviando, setEnviando] = useState<boolean>(false);
  const [erroUpload, setErroUpload] = useState<string | null>(null);
  const inputArquivoRef = useRef<HTMLInputElement | null>(null);
  const overlayIdRef = useRef<string>(`seletor-foto-variacao-${Math.random().toString(36).slice(2, 9)}`);

  useRegisterOverlay(aberto, () => setAberto(false), overlayIdRef.current, 'modal');

  const urlAtual = (valorUrl || '').trim();
  const galeriaLimpa = Array.from(new Set((fotosGaleria || []).map((u) => String(u || '').trim()).filter(Boolean)));

  const abrirModal = () => {
    setUrlManual(urlAtual);
    setErroUpload(null);
    setAberto(true);
  };

  const handleSelecionarGaleria = (url: string) => {
    onChange(url);
    setAberto(false);
  };

  const handleAplicarUrlManual = () => {
    const limpa = urlManual.trim();
    if (!limpa) {
      setErroUpload('Cole uma URL válida de imagem ou selecione abaixo.');
      return;
    }
    onChange(limpa);
    setAberto(false);
  };

  const handleUploadArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;

    setEnviando(true);
    setErroUpload(null);

    try {
      const dataUrlLocal = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
        reader.readAsDataURL(arquivo);
      });

      const extBruta = arquivo.name.split('.').pop()?.toLowerCase() || 'jpg';
      const ext = /^[a-z0-9]{2,5}$/.test(extBruta) ? extBruta : 'jpg';
      const caminho = `${lojaId || 'geral'}/variacoes/${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${ext}`;

      const { error } = await supabase.storage
        .from('produtos')
        .upload(caminho, arquivo, {
          contentType: arquivo.type || 'image/jpeg',
          upsert: true
        });

      if (error) {
        onChange(dataUrlLocal);
        setAberto(false);
        return;
      }

      const { data: publicData } = supabase.storage.from('produtos').getPublicUrl(caminho);
      const urlFinal = publicData?.publicUrl || dataUrlLocal;
      onChange(urlFinal);
      setAberto(false);
    } catch {
      setErroUpload('Não foi possível carregar a foto. Tente outra imagem ou cole a URL.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={abrirModal}
        title={urlAtual ? `Foto da variação${rotuloContexto ? ` (${rotuloContexto})` : ''} — clique para alterar` : 'Definir foto da variação / cor'}
        className={`relative w-10 h-12 rounded-lg border overflow-hidden flex items-center justify-center transition cursor-pointer shrink-0 group ${
          urlAtual
            ? 'border-emerald-500 bg-slate-100 dark:bg-slate-900 shadow-xs'
            : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
        }`}
      >
        {urlAtual ? (
          <>
            <img
              src={urlAtual}
              alt={rotuloContexto || 'Foto da variação'}
              className="w-full h-full object-contain p-0.5"
            />
            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
              <Camera className="w-3.5 h-3.5 text-white" />
            </span>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-0.5">
            <Camera className="w-3.5 h-3.5" />
            <span className="text-[8px] font-bold uppercase leading-none">Foto</span>
          </div>
        )}
      </button>

      {aberto && (
        <div
          className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setAberto(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-black dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Foto da variação{rotuloContexto ? ` (${rotuloContexto})` : ''}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Escolha da galeria do produto, envie uma foto ou cole uma URL.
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

            <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Fotos já cadastradas na galeria principal do produto */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-black dark:text-slate-200 block">
                  1. Escolher da galeria do produto (1 clique)
                </span>
                {galeriaLimpa.length > 0 ? (
                  <div className="grid grid-cols-4 gap-2">
                    {galeriaLimpa.map((foto, idx) => {
                      const selecionada = urlAtual === foto;
                      return (
                        <button
                          key={`${foto}-${idx}`}
                          type="button"
                          onClick={() => handleSelecionarGaleria(foto)}
                          className={`relative aspect-[3/4] rounded-xl border-2 overflow-hidden bg-slate-100 dark:bg-slate-950 transition cursor-pointer ${
                            selecionada
                              ? 'border-emerald-500 ring-2 ring-emerald-400/40'
                              : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                          }`}
                        >
                          <img src={foto} alt={`Galeria ${idx + 1}`} className="w-full h-full object-contain p-1" />
                          {selecionada && (
                            <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-emerald-400 text-black flex items-center justify-center shadow">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border border-dashed border-slate-300 dark:border-slate-800 rounded-xl p-3 text-center">
                    Nenhuma foto na galeria principal ainda. Envie ou cole uma URL abaixo.
                  </p>
                )}
              </div>

              {/* Enviar foto exclusiva do dispositivo */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-black dark:text-slate-200 block">
                  2. Enviar foto exclusiva desta variação
                </span>
                <input
                  ref={inputArquivoRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadArquivo}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => inputArquivoRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span>{enviando ? 'Enviando foto...' : 'Selecionar foto do dispositivo'}</span>
                </button>
              </div>

              {/* Colar URL */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-black dark:text-slate-200 block">
                  3. Ou colar URL da imagem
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
                          handleAplicarUrlManual();
                        }
                      }}
                      placeholder="https://..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-black dark:text-white focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAplicarUrlManual}
                    className="px-3.5 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold text-xs transition cursor-pointer shrink-0"
                  >
                    Aplicar
                  </button>
                </div>
              </div>

              {erroUpload && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{erroUpload}</p>
              )}
            </div>

            {urlAtual && (
              <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex justify-between items-center">
                <span className="text-[11px] text-slate-600 dark:text-slate-400">Foto vinculada</span>
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setAberto(false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-1 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remover foto</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
