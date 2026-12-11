import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import { AlertCircle, Camera, Check, RefreshCw, X } from 'lucide-react';
import { audioService } from '../services/audioService';
import { useTheme } from '../contexts/ThemeContext';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';

interface ModalLeitorCodigoBarrasProps {
  isOpen: boolean;
  onClose: () => void;
  onBarcodeDetected: (barcode: string) => void;
  tituloContexto?: string;
}

const FORMATOS_ZXING: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128
];

export const ModalLeitorCodigoBarras: React.FC<ModalLeitorCodigoBarrasProps> = ({
  isOpen,
  onClose,
  onBarcodeDetected,
  tituloContexto
}) => {
  const { isDark } = useTheme();
  useRegisterOverlay(isOpen, onClose, 'modal-leitor-codigo-barras', 'modal');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<IScannerControls | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const detectorRef = useRef<any>(null);
  const isScanningLockedRef = useRef<boolean>(false);
  const ativoRef = useRef<boolean>(false);

  const [erroCamera, setErroCamera] = useState<string | null>(null);
  const [codigoManual, setCodigoManual] = useState<string>('');
  const [iniciando, setIniciando] = useState<boolean>(true);
  const [lidoSucesso, setLidoSucesso] = useState<string | null>(null);

  const liberarTracksCamera = () => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // Ignora erro ao parar controles ZXing
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    detectorRef.current = null;
  };

  const encerrarCamera = () => {
    ativoRef.current = false;
    isScanningLockedRef.current = false;
    liberarTracksCamera();
    setLidoSucesso(null);
    setCodigoManual('');
  };

  useEffect(() => {
    if (!isOpen) {
      encerrarCamera();
      return;
    }

    ativoRef.current = true;
    void iniciarCamera();

    return () => {
      encerrarCamera();
    };
  }, [isOpen]);

  const processarCodigoLido = (codigoBruto: string) => {
    const codigo = codigoBruto.trim();
    if (!codigo || isScanningLockedRef.current) return;

    isScanningLockedRef.current = true;
    audioService.playBeep();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(80);
      } catch {
        // Vibração não suportada ou bloqueada
      }
    }

    // Libera imediatamente a stream da câmera para economizar bateria
    liberarTracksCamera();
    setLidoSucesso(codigo);

    setTimeout(() => {
      if (!ativoRef.current) return;
      onBarcodeDetected(codigo);
      onClose();
    }, 320);
  };

  const iniciarDeteccaoNativa = () => {
    const video = videoRef.current;
    if (!video) return;

    const scanFrame = async () => {
      if (!ativoRef.current || isScanningLockedRef.current) return;

      if (!video || video.readyState < 2) {
        animFrameRef.current = requestAnimationFrame(scanFrame);
        return;
      }

      if (detectorRef.current) {
        try {
          const barcodes = await detectorRef.current.detect(video);
          if (barcodes && barcodes.length > 0 && !isScanningLockedRef.current) {
            const rawValue = String(barcodes[0]?.rawValue || '').trim();
            if (rawValue) {
              processarCodigoLido(rawValue);
              return;
            }
          }
        } catch {
          // Ignora falha pontual de leitura do frame
        }
      }

      if (ativoRef.current && !isScanningLockedRef.current) {
        animFrameRef.current = requestAnimationFrame(scanFrame);
      }
    };

    animFrameRef.current = requestAnimationFrame(scanFrame);
  };

  const iniciarDeteccaoZxing = async (mediaStream: MediaStream) => {
    const video = videoRef.current;
    if (!video || !ativoRef.current) return;

    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATOS_ZXING);
    const reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 120
    });

    const controls = await reader.decodeFromStream(mediaStream, video, (result) => {
      if (!ativoRef.current || isScanningLockedRef.current) return;
      if (result) {
        const texto = result.getText()?.trim();
        if (texto) {
          processarCodigoLido(texto);
        }
      }
    });

    if (!ativoRef.current) {
      controls.stop();
      return;
    }

    zxingControlsRef.current = controls;
  };

  const iniciarCamera = async () => {
    liberarTracksCamera();
    isScanningLockedRef.current = false;
    setLidoSucesso(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setIniciando(false);
      setErroCamera('Seu navegador não suporta acesso à câmera neste ambiente. Digite o código manualmente abaixo.');
      return;
    }

    try {
      setIniciando(true);
      setErroCamera(null);

      // Tenta utilizar BarcodeDetector nativo quando disponível
      let usandoNativo = false;
      if ('BarcodeDetector' in window) {
        try {
          detectorRef.current = new (window as any).BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128']
          });
          usandoNativo = true;
        } catch {
          detectorRef.current = null;
          usandoNativo = false;
        }
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280, max: 1280 },
          height: { ideal: 720, max: 720 },
          facingMode: { ideal: 'environment' }
        },
        audio: false
      });

      if (!ativoRef.current) {
        mediaStream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = mediaStream;

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        await videoRef.current.play();

        if (usandoNativo && detectorRef.current) {
          iniciarDeteccaoNativa();
        } else {
          await iniciarDeteccaoZxing(mediaStream);
        }
      }
    } catch (err: any) {
      console.warn('Erro ao acessar câmera para código de barras:', err);
      const nomeErro = String(err?.name || '');
      if (nomeErro === 'NotAllowedError' || nomeErro === 'PermissionDeniedError') {
        setErroCamera('Permissão de acesso à câmera negada. Habilite a câmera nas configurações do navegador ou digite o código abaixo.');
      } else if (nomeErro === 'NotFoundError' || nomeErro === 'DevicesNotFoundError') {
        setErroCamera('Nenhuma câmera foi encontrada neste dispositivo. Você pode usar leitor USB/Bluetooth ou digitar o código abaixo.');
      } else {
        setErroCamera('Não foi possível iniciar a câmera do dispositivo. Verifique se outro aplicativo está usando a câmera.');
      }
    } finally {
      if (ativoRef.current) {
        setIniciando(false);
      }
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const valor = codigoManual.trim();
    if (!valor) return;
    processarCodigoLido(valor);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 z-[95] animate-in fade-in"
      onClick={onClose}
    >
      <div
        className={`border-2 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl space-y-4 ${
          isDark ? 'bg-[#08131A] border-slate-500 text-slate-100' : 'bg-white border-slate-300 text-black'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`p-4 border-b flex items-center justify-between ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isDark ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className={`font-bold text-sm truncate ${isDark ? 'text-slate-100' : 'text-black'}`}>
                Leitor de Código de Barras{tituloContexto ? ` • ${tituloContexto}` : ''}
              </h3>
              <span className={`text-[11px] block ${isDark ? 'text-slate-400' : 'text-slate-700 font-medium'}`}>
                EAN-13, EAN-8, UPC-A, UPC-E e Code 128
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`hubi-btn-close-x p-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700'
                : 'bg-slate-100 hover:bg-slate-200 text-black border border-slate-300'
            }`}
            title="Fechar leitor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewport da Câmera */}
        <div className="px-4">
          <div className="relative aspect-video sm:aspect-square w-full bg-black rounded-2xl overflow-hidden border border-slate-800 flex items-center justify-center">
            {iniciando && (
              <div className="flex flex-col items-center gap-2 text-slate-300 text-xs">
                <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                <span>Iniciando câmera traseira...</span>
              </div>
            )}

            {erroCamera && !iniciando && (
              <div className="p-4 text-center space-y-3 max-w-xs">
                <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                <p className="text-xs text-slate-200 font-medium leading-relaxed">{erroCamera}</p>
                <button
                  type="button"
                  onClick={() => { void iniciarCamera(); }}
                  className="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-black text-xs font-bold rounded-xl transition cursor-pointer"
                >
                  Tentar Novamente
                </button>
              </div>
            )}

            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${iniciando || erroCamera ? 'hidden' : 'block'}`}
            />

            {/* Mira de Escaneamento */}
            {!iniciando && !erroCamera && !lidoSucesso && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6">
                <div className="w-4/5 h-1/2 border-2 border-emerald-400/80 rounded-2xl relative shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  <div className="absolute top-1/2 left-2 right-2 h-0.5 bg-rose-500/90 animate-pulse" />
                </div>
              </div>
            )}

            {lidoSucesso && (
              <div className="absolute inset-0 bg-emerald-950/85 flex flex-col items-center justify-center gap-2 animate-in zoom-in-95">
                <div className="w-12 h-12 rounded-full bg-emerald-400 text-black flex items-center justify-center shadow-lg">
                  <Check className="w-6 h-6" />
                </div>
                <span className="text-xs font-bold text-white tracking-wider">Código Detectado!</span>
                <span className="text-xs text-emerald-300 font-mono bg-slate-900 px-3 py-1 rounded-full border border-emerald-500/30">
                  {lidoSucesso}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Input Manual de Fallback */}
        <div className="p-4 pt-0">
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="text"
              placeholder="Ou digite/bipe o código aqui..."
              value={codigoManual}
              onChange={(e) => setCodigoManual(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  const v = codigoManual.trim();
                  if (v) processarCodigoLido(v);
                }
              }}
              className={`flex-1 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-emerald-500 font-mono ${
                isDark
                  ? 'bg-slate-800 border border-slate-700 text-slate-100 placeholder:text-slate-500'
                  : 'bg-slate-50 border border-slate-300 text-black placeholder:text-slate-500'
              }`}
            />
            <button
              type="submit"
              disabled={!codigoManual.trim()}
              className="px-4 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 disabled:opacity-40 text-black border border-emerald-400 text-xs font-bold transition cursor-pointer"
            >
              Inserir
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
