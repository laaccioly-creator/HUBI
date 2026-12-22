import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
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
import { useTheme } from '../../contexts/ThemeContext';

interface BotaoEmitirNfceProps {
  pedido: Pedido;
  loja: Loja;
}

export const BotaoEmitirNfce: React.FC<BotaoEmitirNfceProps> = ({ pedido, loja }) => {
  const { isDark } = useTheme();
  const [documento, setDocumento] = useState<DocumentoFiscal | null>(null);
  const [verificando, setVerificando] = useState<boolean>(true);
  const [emitindo, setEmitindo] = useState<boolean>(false);
  const [erroMsg, setErroMsg] = useState<string | null>(null);

  useEffect(() => {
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

  const handleEmitir = async () => {
    setErroMsg(null);
    setEmitindo(true);
    try {
      const { data, error } = await supabase.functions.invoke('fiscal-emitir-nfce', {
        body: {
          loja_id: loja.id,
          pedido_id: pedido.id,
        },
      });

      if (error) {
        let mensagemReal = '';
        const contexto = (error as { context?: Response }).context;
        if (contexto && typeof contexto.json === 'function') {
          try {
            const respParaLer =
              typeof contexto.clone === 'function' ? contexto.clone() : contexto;
            const jsonErro = await respParaLer.json();
            if (jsonErro && typeof jsonErro === 'object') {
              const erroCampo = (jsonErro as Record<string, unknown>).erro;
              const erroTexto =
                typeof erroCampo === 'string'
                  ? erroCampo
                  : erroCampo &&
                    typeof erroCampo === 'object' &&
                    typeof (erroCampo as Record<string, unknown>).mensagem === 'string'
                  ? String((erroCampo as Record<string, unknown>).mensagem)
                  : '';
              mensagemReal = String(
                (jsonErro as Record<string, unknown>).mensagem ||
                  (jsonErro as Record<string, unknown>).error ||
                  erroTexto ||
                  (jsonErro as Record<string, unknown>).message ||
                  ''
              ).trim();
            }
          } catch {
            try {
              const textoErro = await contexto.text();
              if (textoErro && textoErro.trim().length < 500) {
                mensagemReal = textoErro.trim();
              }
            } catch {
              // Ignora erro de leitura do body
            }
          }
        }

        if (!mensagemReal && data && typeof data === 'object') {
          const dataObj = data as Record<string, unknown>;
          mensagemReal = String(
            dataObj.mensagem || dataObj.error || dataObj.erro || dataObj.message || ''
          ).trim();
        }

        throw new Error(
          mensagemReal || error.message || 'Falha ao comunicar com o serviço fiscal.'
        );
      }

      if (!data || data.error || data.sucesso === false) {
        throw new Error(
          String(
            data?.mensagem ||
              data?.error ||
              data?.erro ||
              'Não foi possível autorizar a NFC-e para este pedido.'
          )
        );
      }

      if (data.documento) {
        setDocumento(data.documento as DocumentoFiscal);
      }
    } catch (err) {
      setErroMsg(
        err instanceof Error ? err.message : 'Erro ao emitir NFC-e. Tente novamente.'
      );
    } finally {
      setEmitindo(false);
    }
  };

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
                onClick={() =>
                  danfeImpressaoService.imprimirDanfeNfce({
                    documento,
                    pedido,
                    loja,
                    largura: '80mm',
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>DANFE NFC-e</span>
              </button>
              {documento.xml_url && (
                <button
                  type="button"
                  onClick={() => danfeImpressaoService.baixarXmlFiscal(documento)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    isDark
                      ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  XML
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
                  <span>Emitir NFC-e</span>
                </>
              )}
            </button>
          </>
        )}
      </div>

      {erroMsg && (
        <div className="flex items-start gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 break-words">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{erroMsg}</span>
        </div>
      )}
    </div>
  );
};
