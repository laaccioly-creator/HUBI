import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileCheck2,
  Loader2,
  Printer,
  ReceiptText,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Loja, Pedido } from '../../types';
import { DocumentoFiscal } from '../../services/fiscal/fiscalTypes';
import { danfeImpressaoService } from '../../services/fiscal/danfeImpressaoService';
import {
  extrairErroEdgeFunctionFiscal,
  formatarErroFiscalAmigavel,
  MENSAGEM_ERRO_FISCAL_GENERICA,
} from '../../services/fiscal/fiscalErrorParser';
import { useTheme } from '../../contexts/ThemeContext';
import { ModalConfiguracaoFiscalPendente } from './ModalConfiguracaoFiscalPendente';

interface BotaoEmitirNfceProps {
  pedido: Pedido;
  loja: Loja;
  compacto?: boolean;
  onFecharRecibo?: () => void;
  onErroFiscal?: (mensagem: string | null) => void;
  onConfigPendente?: (mensagem: string, pendencias?: string[]) => void;
}

const TOOLTIP_NFCE =
  'NFC-e (Cupom Fiscal Eletrônico) — ideal para consumidor final e vendas no balcão/entrega local.';

export const BotaoEmitirNfce: React.FC<BotaoEmitirNfceProps> = ({
  pedido,
  loja,
  compacto = false,
  onFecharRecibo,
  onErroFiscal,
  onConfigPendente,
}) => {
  const { isDark } = useTheme();
  const [documento, setDocumento] = useState<DocumentoFiscal | null>(null);
  const [verificando, setVerificando] = useState<boolean>(true);
  const [emitindo, setEmitindo] = useState<boolean>(false);
  const [baixandoTipo, setBaixandoTipo] = useState<'danfe' | 'xml' | null>(null);
  const [modalConfigPendente, setModalConfigPendente] = useState<{
    aberto: boolean;
    mensagem: string;
    pendencias?: string[];
    ehConfigPendente: boolean;
  }>({ aberto: false, mensagem: '', ehConfigPendente: true });

  useEffect(() => {
    setModalConfigPendente({
      aberto: false,
      mensagem: '',
      pendencias: undefined,
      ehConfigPendente: true,
    });
    if (!loja?.modulo_fiscal_ativo || !loja?.id || !pedido?.id) {
      setVerificando(false);
      return;
    }

    let ativo = true;
    const consultarExistente = async () => {
      try {
        const { data } = await supabase
          .from('documentos_fiscais')
          .select('*')
          .eq('loja_id', loja.id)
          .eq('pedido_id', pedido.id)
          .eq('tipo_documento', 'NFCE')
          .eq('status', 'autorizada')
          .order('criado_em', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (ativo && data) {
          setDocumento(data as DocumentoFiscal);
        }
      } catch {
        // Silencioso para não bloquear o recibo
      } finally {
        if (ativo) setVerificando(false);
      }
    };

    void consultarExistente();
    return () => {
      ativo = false;
    };
  }, [loja?.id, loja?.modulo_fiscal_ativo, pedido?.id]);

  if (!loja?.modulo_fiscal_ativo) {
    return null;
  }

  const reportarErro = (msg: string | null) => {
    if (onErroFiscal) {
      onErroFiscal(msg);
      return;
    }
    if (!msg) {
      setModalConfigPendente({
        aberto: false,
        mensagem: '',
        pendencias: undefined,
        ehConfigPendente: true,
      });
      return;
    }
    setModalConfigPendente({
      aberto: true,
      mensagem: msg,
      pendencias: undefined,
      ehConfigPendente: false,
    });
  };

  const handleEmitir = async () => {
    reportarErro(null);
    setEmitindo(true);
    try {
      const { data, error } = await supabase.functions.invoke('fiscal-emitir-nfce', {
        body: {
          loja_id: loja.id,
          pedido_id: pedido.id,
        },
      });

      if (error || !data || data.error || data.sucesso === false) {
        const parsed = await extrairErroEdgeFunctionFiscal(
          error,
          data,
          MENSAGEM_ERRO_FISCAL_GENERICA
        );
        if (parsed.ehConfigFiscalPendente) {
          if (onConfigPendente) {
            onConfigPendente(parsed.mensagem, parsed.pendencias);
          } else {
            setModalConfigPendente({
              aberto: true,
              mensagem: parsed.mensagem,
              pendencias: parsed.pendencias,
              ehConfigPendente: true,
            });
          }
          return;
        }
        throw new Error(parsed.mensagem);
      }

      if (data.documento) {
        setDocumento(data.documento as DocumentoFiscal);
      }
    } catch (err) {
      reportarErro(
        formatarErroFiscalAmigavel({
          mensagem: err instanceof Error ? err.message : MENSAGEM_ERRO_FISCAL_GENERICA,
          tipoDocumento: 'NFCE',
          origem: 'interno',
        })
      );
    } finally {
      setEmitindo(false);
    }
  };

  const handleAbrirDanfe = async () => {
    if (!documento || baixandoTipo !== null) return;
    reportarErro(null);
    setBaixandoTipo('danfe');
    try {
      await danfeImpressaoService.imprimirDanfeNfce({
        documento,
        pedido,
        loja,
        largura: '80mm',
      });
    } catch (err) {
      reportarErro(
        formatarErroFiscalAmigavel({
          mensagem:
            err instanceof Error
              ? err.message
              : 'Não foi possível abrir o PDF da DANFE no momento.',
          tipoDocumento: 'NFCE',
          origem: 'interno',
        })
      );
    } finally {
      setBaixandoTipo(null);
    }
  };

  const handleBaixarXml = async () => {
    if (!documento?.xml_url || baixandoTipo !== null) return;
    reportarErro(null);
    setBaixandoTipo('xml');
    try {
      await danfeImpressaoService.baixarXmlFiscal(documento);
    } catch (err) {
      reportarErro(
        formatarErroFiscalAmigavel({
          mensagem:
            err instanceof Error
              ? err.message
              : 'Não foi possível baixar o XML da NFC-e no momento.',
          tipoDocumento: 'NFCE',
          origem: 'interno',
        })
      );
    } finally {
      setBaixandoTipo(null);
    }
  };

  const modalConfigPendenteJsx = !onConfigPendente ? (
    <ModalConfiguracaoFiscalPendente
      aberto={modalConfigPendente.aberto}
      mensagem={modalConfigPendente.mensagem}
      pendencias={modalConfigPendente.pendencias}
      ehConfigPendente={modalConfigPendente.ehConfigPendente}
      aoFechar={() =>
        setModalConfigPendente({
          aberto: false,
          mensagem: '',
          pendencias: undefined,
          ehConfigPendente: true,
        })
      }
      onFecharRecibo={onFecharRecibo}
    />
  ) : null;

  if (compacto) {
    return (
      <>
        {verificando ? (
          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
            <span>NFC-e...</span>
          </div>
        ) : documento ? (
          <div className="inline-flex items-center gap-1">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>NFC-e #{documento.numero}</span>
            </span>
            <button
              type="button"
              disabled={baixandoTipo !== null}
              onClick={() => void handleAbrirDanfe()}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
              title="Imprimir DANFE da NFC-e"
            >
              {baixandoTipo === 'danfe' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>{baixandoTipo === 'danfe' ? 'Abrindo...' : 'DANFE'}</span>
            </button>
            {documento.xml_url && (
              <button
                type="button"
                disabled={baixandoTipo !== null}
                onClick={() => void handleBaixarXml()}
                className={`px-2 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'border-slate-600 bg-slate-900 text-slate-100 hover:bg-slate-800'
                    : 'border-slate-400 bg-white text-black hover:bg-slate-100'
                }`}
              >
                {baixandoTipo === 'xml' && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{baixandoTipo === 'xml' ? '...' : 'XML'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="relative group inline-flex">
            <button
              type="button"
              disabled={emitindo}
              onClick={() => void handleEmitir()}
              title={TOOLTIP_NFCE}
              className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {emitindo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileCheck2 className="w-3.5 h-3.5" />
              )}
              <span>{emitindo ? 'Emitindo...' : 'NFC-e'}</span>
            </button>
            <div
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute bottom-full right-0 mb-2 w-64 p-2.5 rounded-xl border border-slate-700 bg-slate-900 text-white shadow-xl text-[11px] leading-snug font-medium z-50"
            >
              {TOOLTIP_NFCE}
            </div>
          </div>
        )}
        {modalConfigPendenteJsx}
      </>
    );
  }

  return (
    <div
      className={`px-3 py-2 border-t flex flex-col gap-1.5 shrink-0 ${
        isDark ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-slate-50'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        {verificando ? (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
            <span>Verificando status fiscal...</span>
          </div>
        ) : documento ? (
          <>
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="truncate">
                NFC-e #{documento.numero}{' '}
                {documento.ambiente === 'homologacao' ? '(Homologação)' : '(Autorizada)'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={baixandoTipo !== null}
                onClick={() => void handleAbrirDanfe()}
                className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                {baixandoTipo === 'danfe' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Printer className="w-3.5 h-3.5" />
                )}
                <span>{baixandoTipo === 'danfe' ? 'Abrindo...' : 'DANFE NFC-e'}</span>
              </button>
              {documento.xml_url && (
                <button
                  type="button"
                  disabled={baixandoTipo !== null}
                  onClick={() => void handleBaixarXml()}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {baixandoTipo === 'xml' && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{baixandoTipo === 'xml' ? '...' : 'XML'}</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 min-w-0">
              <ReceiptText className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate">Documento Fiscal (NFC-e)</span>
            </div>
            <button
              type="button"
              disabled={emitindo}
              onClick={handleEmitir}
              title={TOOLTIP_NFCE}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
            >
              {emitindo ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Emitindo NFC-e...</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>NFC-e</span>
                </>
              )}
            </button>
          </>
        )}
      </div>

      {modalConfigPendenteJsx}
    </div>
  );
};
