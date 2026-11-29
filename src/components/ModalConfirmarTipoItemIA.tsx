import React, { useEffect } from 'react';
import { Package, Sparkles, Wrench, X } from 'lucide-react';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';

interface ModalConfirmarTipoItemIAProps {
  isOpen: boolean;
  nomeItem?: string;
  onSelecionarTipo: (tipo: 'produto' | 'servico') => void;
  onClose: () => void;
  overlayId?: string;
}

export const ModalConfirmarTipoItemIA: React.FC<ModalConfirmarTipoItemIAProps> = ({
  isOpen,
  nomeItem,
  onSelecionarTipo,
  onClose,
  overlayId = 'modal-confirmar-tipo-item-ia'
}) => {
  useRegisterOverlay(isOpen, onClose, overlayId, 'modal');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const nomeLimpo = nomeItem?.trim();

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-confirmar-tipo-item-titulo"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h2
                id="modal-confirmar-tipo-item-titulo"
                className="text-base font-extrabold text-black dark:text-white leading-tight"
              >
                O que você está cadastrando agora?
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-black dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            aria-label="Fechar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm leading-relaxed text-black dark:text-slate-300">
            {nomeLimpo
              ? `Para otimizar a busca de "${nomeLimpo}", informe se este cadastro é um produto físico ou um serviço:`
              : 'Para otimizar a busca, informe se este cadastro é um produto físico ou um serviço:'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSelecionarTipo('produto')}
              className="group text-left p-4 rounded-2xl bg-white dark:bg-[#0B0F17] border-2 border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-all cursor-pointer active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 group-hover:bg-emerald-500/15 dark:group-hover:bg-emerald-500/20 flex items-center justify-center transition">
                  <Package className="w-4 h-4 text-black dark:text-slate-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition" />
                </div>
                <span className="text-sm font-bold text-black dark:text-white">
                  Produto Físico
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                Mercadoria para venda ou estoque
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSelecionarTipo('servico')}
              className="group text-left p-4 rounded-2xl bg-white dark:bg-[#0B0F17] border-2 border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-all cursor-pointer active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 group-hover:bg-emerald-500/15 dark:group-hover:bg-emerald-500/20 flex items-center justify-center transition">
                  <Wrench className="w-4 h-4 text-black dark:text-slate-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition" />
                </div>
                <span className="text-sm font-bold text-black dark:text-white">
                  Serviço / Taxa
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                Atendimento, procedimento ou mão de obra
              </p>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
