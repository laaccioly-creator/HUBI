import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Maximize2, Sparkles, Loader2 } from 'lucide-react';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';
import { useTheme } from '../contexts/ThemeContext';

interface ModalEditorDescricaoComercialProps {
  isOpen: boolean;
  onClose: () => void;
  valorAtual: string;
  nomeItem?: string;
  tipoItem?: 'produto' | 'servico';
  melhorandoIA?: boolean;
  onAplicar: (novoTexto: string) => void;
  onMelhorarComIA?: (rascunhoAtual: string) => void | Promise<void>;
}

/**
 * Modal amplo para visualização e edição confortável de descrições comerciais extensas,
 * com atalhos estruturais (+ Tópico, + Subitem, + Seção) e integração com Melhorar com IA.
 */
export const ModalEditorDescricaoComercial: React.FC<ModalEditorDescricaoComercialProps> = ({
  isOpen,
  onClose,
  valorAtual,
  nomeItem,
  tipoItem = 'produto',
  melhorandoIA = false,
  onAplicar,
  onMelhorarComIA
}) => {
  useRegisterOverlay(isOpen, onClose, 'modal-editor-descricao-comercial');
  const { isDark } = useTheme();
  const [rascunho, setRascunho] = useState<string>(valorAtual || '');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRascunho(valorAtual || '');
    }
  }, [isOpen, valorAtual]);

  const inserirNoCursor = (trecho: string, selecaoOffsetInicio?: number, selecaoOffsetFim?: number) => {
    const el = textareaRef.current;
    if (!el) {
      setRascunho((prev) => (prev ? `${prev}${trecho}` : trecho.trimStart()));
      return;
    }

    const start = el.selectionStart ?? rascunho.length;
    const end = el.selectionEnd ?? rascunho.length;
    const antes = rascunho.slice(0, start);
    const depois = rascunho.slice(end);

    const precisaQuebraAntes = antes.length > 0 && !antes.endsWith('\n');
    const trechoFinal = precisaQuebraAntes && !trecho.startsWith('\n') ? `\n${trecho}` : trecho;

    const novoTexto = `${antes}${trechoFinal}${depois}`;
    setRascunho(novoTexto);

    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      if (selecaoOffsetInicio !== undefined && selecaoOffsetFim !== undefined) {
        const base = antes.length + (precisaQuebraAntes && !trecho.startsWith('\n') ? 1 : 0);
        target.setSelectionRange(base + selecaoOffsetInicio, base + selecaoOffsetFim);
      } else {
        const pos = antes.length + trechoFinal.length;
        target.setSelectionRange(pos, pos);
      }
    });
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !melhorandoIA) onClose();
      }}
    >
      <div
        className={`w-full max-w-3xl max-h-[92vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-slate-900 border-slate-700 text-white'
            : 'bg-white border-slate-200 text-black'
        }`}
      >
        {/* Cabeçalho */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Maximize2 className={`w-4 h-4 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`} />
              <h3 className="text-base font-extrabold truncate">Editar Descrição Comercial</h3>
            </div>
            <p className={`text-xs mt-0.5 truncate ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              {nomeItem?.trim()
                ? nomeItem.trim()
                : tipoItem === 'servico'
                ? 'Serviço do Catálogo & WhatsApp'
                : 'Produto do Catálogo & WhatsApp'}
            </p>
          </div>
          <button
            type="button"
            disabled={melhorandoIA}
            onClick={onClose}
            className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-black transition cursor-pointer shrink-0 disabled:opacity-50"
            title="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra de Atalhos Rápidos */}
        <div
          className={`px-5 py-2.5 border-b flex items-center justify-between gap-2 flex-wrap shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => inserirNoCursor('•\t')}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Inserir tópico principal (•)"
            >
              + Tópico (•)
            </button>
            <button
              type="button"
              onClick={() => inserirNoCursor('o\t')}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Inserir subitem recuado (◦)"
            >
              + Subitem (◦)
            </button>
            <button
              type="button"
              onClick={() => {
                const prefixo = rascunho.trim().length > 0 ? '\n\n' : '';
                inserirNoCursor(`${prefixo}TÍTULO DA SEÇÃO:\n`, prefixo.length, prefixo.length + 15);
              }}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Inserir cabeçalho de seção em caixa alta"
            >
              + Seção
            </button>
          </div>

          {onMelhorarComIA && (
            <button
              type="button"
              disabled={melhorandoIA}
              onClick={() => void onMelhorarComIA(rascunho)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-900/50 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              title="Aprimorar descrição comercial com inteligência artificial"
            >
              {melhorandoIA ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Melhorando...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Melhorar com IA</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Corpo com Editor Amplo */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <textarea
            ref={textareaRef}
            rows={18}
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            placeholder={
              tipoItem === 'servico'
                ? 'Escopo completo do serviço, etapas do atendimento, benefícios, recomendações e diferenciais...'
                : 'Informações detalhadas do produto, benefícios, diferenciais, especificações e modo de uso...'
            }
            className="w-full min-h-[400px] sm:min-h-[460px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#000000] text-slate-900 dark:text-white placeholder-slate-400 p-4 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-400 resize-y"
          />
        </div>

        {/* Rodapé */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <span className={`text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            {rascunho.length} caracteres
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={melhorandoIA}
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700 text-xs sm:text-sm font-semibold cursor-pointer transition disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={melhorandoIA}
              onClick={() => {
                onAplicar(rascunho);
                onClose();
              }}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer transition disabled:opacity-50 ${
                isDark
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500'
                  : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400'
              }`}
            >
              Aplicar Texto
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
