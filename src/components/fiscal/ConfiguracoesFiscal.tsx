import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
  Store,
  Upload,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Loja } from '../../types';
import { useTheme } from '../../contexts/ThemeContext';
import { useFeedbackModal } from '../../contexts/FeedbackContext';
import { CardCarteiraFiscal } from './CardCarteiraFiscal';

interface ConfiguracoesFiscalProps {
  loja: Loja;
  usuarioId?: string | null;
  aoAtualizarLoja?: (parcial?: Partial<Loja>) => void;
  onIrParaDadosLoja?: () => void;
}

interface FormFiscalState {
  modulo_fiscal_ativo: boolean;
  inscricao_estadual: string;
  regime_tributario: string;
  aliquota_simples_padrao: string;
  csc_token_id: string;
  csc_codigo: string;
  serie_nfce: string;
  ultimo_numero_nfce: string;
  serie_nfe: string;
  ultimo_numero_nfe: string;
  fiscal_alerta_saldo_baixo: string;
  certificado_digital_storage_path: string;
  certificado_validade: string;
}

function montarEstadoInicial(loja: Loja): FormFiscalState {
  const validadeRaw = loja.certificado_validade
    ? String(loja.certificado_validade).slice(0, 10)
    : '';
  return {
    modulo_fiscal_ativo: Boolean(loja.modulo_fiscal_ativo),
    inscricao_estadual: loja.inscricao_estadual || '',
    regime_tributario: loja.regime_tributario || 'simples_nacional',
    aliquota_simples_padrao:
      loja.aliquota_simples_padrao != null ? String(loja.aliquota_simples_padrao) : '0',
    csc_token_id: loja.csc_token_id || '',
    csc_codigo: loja.csc_codigo || '',
    serie_nfce: String(loja.serie_nfce ?? 1),
    ultimo_numero_nfce: String(loja.ultimo_numero_nfce ?? 0),
    serie_nfe: String(loja.serie_nfe ?? 1),
    ultimo_numero_nfe: String(loja.ultimo_numero_nfe ?? 0),
    fiscal_alerta_saldo_baixo: String(loja.fiscal_alerta_saldo_baixo ?? 2),
    certificado_digital_storage_path: loja.certificado_digital_storage_path || '',
    certificado_validade: validadeRaw,
  };
}

export const ConfiguracoesFiscal: React.FC<ConfiguracoesFiscalProps> = ({
  loja,
  usuarioId,
  aoAtualizarLoja,
  onIrParaDadosLoja,
}) => {
  const { isDark } = useTheme();
  const { setTemAlteracoesNaoSalvas } = useFeedbackModal();

  const [form, setForm] = useState<FormFiscalState>(() => montarEstadoInicial(loja));
  const [senhaCertificadoNova, setSenhaCertificadoNova] = useState<string>('');
  const [snapshotInicial, setSnapshotInicial] = useState<string>(() =>
    JSON.stringify({ ...montarEstadoInicial(loja), senhaCertificadoNova: '' })
  );
  const [salvando, setSalvando] = useState<boolean>(false);
  const [enviandoCertificado, setEnviandoCertificado] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useEffect(() => {
    const inicial = montarEstadoInicial(loja);
    setForm(inicial);
    setSenhaCertificadoNova('');
    setSnapshotInicial(JSON.stringify({ ...inicial, senhaCertificadoNova: '' }));
  }, [loja.id]);

  const snapshotAtual = useMemo(
    () => JSON.stringify({ ...form, senhaCertificadoNova }),
    [form, senhaCertificadoNova]
  );

  const isDirty = snapshotAtual !== snapshotInicial;

  useEffect(() => {
    setTemAlteracoesNaoSalvas(isDirty);
    return () => {
      setTemAlteracoesNaoSalvas(false);
    };
  }, [isDirty, setTemAlteracoesNaoSalvas]);

  const handleUploadCertificado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo || !loja?.id) return;

    const nomeLower = arquivo.name.toLowerCase();
    if (!nomeLower.endsWith('.pfx') && !nomeLower.endsWith('.p12')) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione um Certificado Digital A1 válido no formato .pfx ou .p12.',
      });
      return;
    }

    if (arquivo.size > 5 * 1024 * 1024) {
      setFeedback({
        tipo: 'erro',
        texto: 'O arquivo do certificado excede o limite de 5 MB.',
      });
      return;
    }

    setFeedback(null);
    setEnviandoCertificado(true);
    try {
      const ext = nomeLower.endsWith('.p12') ? 'p12' : 'pfx';
      const caminho = `${loja.id}/certificado_a1_${Date.now()}.${ext}`;
      const { error: erroUpload } = await supabase.storage
        .from('certificados-fiscais')
        .upload(caminho, arquivo, {
          upsert: false,
          contentType: 'application/x-pkcs12',
        });

      if (erroUpload) {
        throw new Error('Não foi possível enviar o certificado para o cofre privado.');
      }

      setForm((prev) => ({
        ...prev,
        certificado_digital_storage_path: caminho,
      }));
      setFeedback({
        tipo: 'ok',
        texto: 'Certificado A1 carregado no cofre privado. Informe a senha e clique em Salvar Alterações.',
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Erro ao enviar o certificado digital.',
      });
    } finally {
      setEnviandoCertificado(false);
    }
  };

  const handleSalvar = async () => {
    if (!loja?.id || !isDirty) return;
    setFeedback(null);
    setSalvando(true);
    try {
      const payload: Record<string, unknown> = {
        modulo_fiscal_ativo: form.modulo_fiscal_ativo,
        inscricao_estadual: form.inscricao_estadual.trim() || null,
        regime_tributario: form.regime_tributario || 'simples_nacional',
        aliquota_simples_padrao: Number(
          (form.aliquota_simples_padrao || '0').replace(',', '.')
        ) || 0,
        csc_token_id: form.csc_token_id.trim() || null,
        csc_codigo: form.csc_codigo.trim() || null,
        serie_nfce: Math.max(1, Math.round(Number(form.serie_nfce) || 1)),
        ultimo_numero_nfce: Math.max(0, Math.round(Number(form.ultimo_numero_nfce) || 0)),
        serie_nfe: Math.max(1, Math.round(Number(form.serie_nfe) || 1)),
        ultimo_numero_nfe: Math.max(0, Math.round(Number(form.ultimo_numero_nfe) || 0)),
        fiscal_alerta_saldo_baixo:
          Number((form.fiscal_alerta_saldo_baixo || '2').replace(',', '.')) || 2,
        certificado_digital_storage_path:
          form.certificado_digital_storage_path.trim() || null,
        certificado_validade: form.certificado_validade
          ? `${form.certificado_validade}T23:59:59Z`
          : null,
        atualizado_em: new Date().toISOString(),
      };

      if (senhaCertificadoNova.trim()) {
        payload.certificado_senha_criptografada = senhaCertificadoNova.trim();
      }

      const { error } = await supabase
        .from('lojas')
        .update(payload)
        .eq('id', loja.id);

      if (error) {
        throw new Error('Não foi possível salvar as configurações fiscais da loja.');
      }

      aoAtualizarLoja?.(payload as Partial<Loja>);
      const novoSnap = JSON.stringify({ ...form, senhaCertificadoNova: '' });
      setSenhaCertificadoNova('');
      setSnapshotInicial(novoSnap);
      setFeedback({
        tipo: 'ok',
        texto: 'Configurações fiscais salvas com sucesso.',
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Erro ao salvar as configurações do módulo fiscal.',
      });
    } finally {
      setSalvando(false);
    }
  };

  const documentoEmitenteOk = Boolean(
    loja.numero_documento?.trim() &&
      (loja.razao_social?.trim() || loja.nome_fantasia?.trim()) &&
      loja.endereco_cep?.trim() &&
      loja.endereco_cidade?.trim() &&
      loja.endereco_estado?.trim()
  );

  const cardClass = `rounded-2xl border p-5 space-y-4 ${
    isDark
      ? 'bg-[#000000] border-slate-800 text-slate-100'
      : 'bg-white border-slate-200 text-slate-900 shadow-xs'
  }`;

  const inputClass = `w-full rounded-xl px-3.5 py-2.5 text-xs font-medium border outline-none transition ${
    isDark
      ? 'bg-slate-950 border-slate-800 text-white focus:border-emerald-500'
      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
  }`;

  const labelClass = `block text-xs font-bold mb-1 ${
    isDark ? 'text-slate-300' : 'text-slate-700'
  }`;

  return (
    <div className="space-y-5">
      {/* Header Sticky Top-0 com Salvar Alterações à direita e controle isDirty */}
      <div
        className={`sticky top-0 z-10 rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 backdrop-blur-md ${
          isDark
            ? 'bg-[#000000]/95 border-slate-800 text-white'
            : 'bg-white/95 border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black truncate">
              Módulo Fiscal Inteligente (NFC-e & NF-e)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Incluso na licença base • Carteira pré-paga sem mensalidade fixa
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSalvar}
          disabled={!isDirty || salvando}
          className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 border transition shrink-0 ${
            isDirty && !salvando
              ? 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 shadow-sm active:scale-95 cursor-pointer'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed opacity-70'
          }`}
        >
          {salvando ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Salvando...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Salvar Alterações</span>
            </>
          )}
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-xs font-bold ${
            feedback.tipo === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.tipo === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.texto}</span>
        </div>
      )}

      {/* Switch Principal: Ativar Módulo Fiscal */}
      <div className={cardClass}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-black">Ativar Módulo Fiscal na Loja</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Quando ativo, o botão "Emitir NFC-e" aparece automaticamente no recibo e pós-venda do PDV.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.modulo_fiscal_ativo}
            onClick={() =>
              setForm((prev) => ({
                ...prev,
                modulo_fiscal_ativo: !prev.modulo_fiscal_ativo,
              }))
            }
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              form.modulo_fiscal_ativo ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                form.modulo_fiscal_ativo ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Carteira Fiscal Pré-Paga */}
      <CardCarteiraFiscal
        loja={loja}
        usuarioId={usuarioId}
        aoAtualizarLoja={aoAtualizarLoja}
      />

      {/* Dados do Emitente (Reaproveitados de lojas sem duplicação) */}
      <div className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Store className="w-4 h-4 text-emerald-500" />
            <h3 className="text-sm font-black">Dados do Emitente (Cadastro da Loja)</h3>
          </div>
          {onIrParaDadosLoja && (
            <button
              type="button"
              onClick={onIrParaDadosLoja}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Editar em Dados da Loja
            </button>
          )}
        </div>

        {!documentoEmitenteOk && (
          <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-medium">
            Complete CNPJ/CPF, Razão Social e Endereço com CEP na aba "Dados da Loja" antes de emitir notas em produção.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <span className="text-[11px] text-slate-500 block">Razão Social / Nome Fantasia</span>
            <span className="font-bold block mt-0.5">
              {loja.razao_social || loja.nome_fantasia || 'Não informado'}
            </span>
          </div>
          <div className={`p-3 rounded-xl border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <span className="text-[11px] text-slate-500 block">CNPJ / CPF</span>
            <span className="font-bold block mt-0.5">
              {loja.numero_documento || 'Não informado'}
            </span>
          </div>
          <div className={`sm:col-span-2 p-3 rounded-xl border ${isDark ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
            <span className="text-[11px] text-slate-500 block">Endereço Fiscal</span>
            <span className="font-bold block mt-0.5">
              {[
                loja.endereco_logradouro,
                loja.endereco_numero,
                loja.endereco_bairro,
                loja.endereco_cidade && loja.endereco_estado
                  ? `${loja.endereco_cidade}/${loja.endereco_estado}`
                  : loja.endereco_cidade || loja.endereco_estado,
                loja.endereco_cep ? `CEP ${loja.endereco_cep}` : '',
              ]
                .filter(Boolean)
                .join(', ') || 'Endereço não cadastrado'}
            </span>
          </div>
        </div>
      </div>

      {/* Configuração Tributária, CSC e Numeração */}
      <div className={cardClass}>
        <h3 className="text-sm font-black">Configuração Tributária, CSC e Numeração</h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Inscrição Estadual (IE)</label>
            <input
              type="text"
              placeholder="Somente dígitos ou ISENTO"
              value={form.inscricao_estadual}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  inscricao_estadual: e.target.value.slice(0, 30),
                }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Regime Tributário</label>
            <select
              value={form.regime_tributario}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, regime_tributario: e.target.value }))
              }
              className={inputClass}
            >
              <option value="simples_nacional">Simples Nacional</option>
              <option value="mei">MEI (Microempreendedor)</option>
              <option value="lucro_presumido">Lucro Presumido</option>
              <option value="lucro_real">Lucro Real</option>
            </select>
          </div>

          <div>
            <label className={labelClass}>Alíquota Simples Padrão (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={form.aliquota_simples_padrao}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, aliquota_simples_padrao: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>ID Token CSC (NFC-e)</label>
            <input
              type="text"
              maxLength={20}
              placeholder="Ex: 000001"
              value={form.csc_token_id}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, csc_token_id: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={labelClass}>Código CSC / Token SEFAZ (NFC-e)</label>
            <input
              type="text"
              placeholder="Token alfanumérico fornecido pela SEFAZ do estado"
              value={form.csc_codigo}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, csc_codigo: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Série NFC-e</label>
            <input
              type="number"
              min="1"
              value={form.serie_nfce}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, serie_nfce: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Último Nº NFC-e</label>
            <input
              type="number"
              min="0"
              value={form.ultimo_numero_nfce}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, ultimo_numero_nfce: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Alerta Saldo Baixo (R$)</label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={form.fiscal_alerta_saldo_baixo}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  fiscal_alerta_saldo_baixo: e.target.value,
                }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Série NF-e</label>
            <input
              type="number"
              min="1"
              value={form.serie_nfe}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, serie_nfe: e.target.value }))
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Último Nº NF-e</label>
            <input
              type="number"
              min="0"
              value={form.ultimo_numero_nfe}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, ultimo_numero_nfe: e.target.value }))
              }
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* Certificado Digital A1 (.pfx / .p12) */}
      <div className={cardClass}>
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-emerald-500" />
          <h3 className="text-sm font-black">Certificado Digital A1 (.pfx / .p12)</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className={labelClass}>Arquivo do Certificado A1</label>
            <label
              className={`w-full rounded-xl px-3.5 py-2.5 text-xs font-bold border inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                isDark
                  ? 'bg-slate-950 border-slate-700 hover:border-emerald-500 text-slate-200'
                  : 'bg-slate-50 border-slate-300 hover:border-emerald-500 text-slate-800'
              }`}
            >
              {enviandoCertificado ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
              ) : (
                <Upload className="w-4 h-4 text-emerald-500" />
              )}
              <span>
                {enviandoCertificado
                  ? 'Enviando...'
                  : form.certificado_digital_storage_path
                  ? 'Substituir .pfx / .p12'
                  : 'Enviar .pfx / .p12'}
              </span>
              <input
                type="file"
                accept=".pfx,.p12"
                onChange={handleUploadCertificado}
                disabled={enviandoCertificado}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className={labelClass}>
              {loja.certificado_senha_criptografada
                ? 'Nova Senha do Certificado (deixe vazio para manter)'
                : 'Senha do Certificado A1'}
            </label>
            <input
              type="password"
              autoComplete="new-password"
              placeholder={
                loja.certificado_senha_criptografada
                  ? '•••••••• (já cadastrada)'
                  : 'Digite a senha do .pfx'
              }
              value={senhaCertificadoNova}
              onChange={(e) => setSenhaCertificadoNova(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Validade do Certificado</label>
            <input
              type="date"
              value={form.certificado_validade}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, certificado_validade: e.target.value }))
              }
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>
            {form.certificado_digital_storage_path
              ? 'Certificado A1 armazenado em bucket privado restrito ao servidor.'
              : 'Nenhum certificado A1 enviado ainda. Em ambiente de homologação você já pode testar a emissão.'}
          </span>
        </div>
      </div>
    </div>
  );
};
