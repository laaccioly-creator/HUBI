import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  KeyRound,
  Loader2,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useTheme } from '../../contexts/ThemeContext';
import { usePermissions } from '../../hooks/usePermissions';
import { configuracoesPlataformaService } from '../../services/configuracoesPlataformaService';

interface FormConfigFiscalAdmin {
  fiscal_provedor: string;
  fiscal_ambiente: 'homologacao' | 'producao';
  custo_emissao_nota_fiscal: string;
  valor_minimo_recarga_fiscal: string;
  franquia_notas_mensal: string;
  fiscal_prod_api_key: string;
  fiscal_sandbox_api_key: string;
}

const ESTADO_PADRAO: FormConfigFiscalAdmin = {
  fiscal_provedor: 'inotafiscal',
  fiscal_ambiente: 'homologacao',
  custo_emissao_nota_fiscal: '0.10',
  valor_minimo_recarga_fiscal: '10.00',
  franquia_notas_mensal: '400',
  fiscal_prod_api_key: '',
  fiscal_sandbox_api_key: '',
};

export const CardConfigFiscalSuperAdmin: React.FC = () => {
  const { isDark } = useTheme();
  const { ehSuperAdmin } = usePermissions();

  const [form, setForm] = useState<FormConfigFiscalAdmin>(ESTADO_PADRAO);
  const [snapshotInicial, setSnapshotInicial] = useState<string>(() =>
    JSON.stringify(ESTADO_PADRAO)
  );
  const [carregando, setCarregando] = useState<boolean>(true);
  const [salvando, setSalvando] = useState<boolean>(false);
  const [mostrarProdKey, setMostrarProdKey] = useState<boolean>(false);
  const [mostrarSandboxKey, setMostrarSandboxKey] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const carregarConfiguracoes = useCallback(async () => {
    if (!ehSuperAdmin) {
      setCarregando(false);
      return;
    }

    setCarregando(true);
    try {
      await configuracoesPlataformaService.garantirSessaoSuperAdmin().catch(() => null);

      const [cfgRes, privRes] = await Promise.all([
        supabase
          .from('configuracoes_plataforma')
          .select(
            'fiscal_provedor, fiscal_ambiente, custo_emissao_nota_fiscal, valor_minimo_recarga_fiscal, franquia_notas_mensal'
          )
          .eq('id', 1)
          .maybeSingle(),
        supabase
          .from('plataforma_credenciais_privadas')
          .select('fiscal_prod_api_key, fiscal_sandbox_api_key')
          .eq('id', 1)
          .maybeSingle(),
      ]);

      const cfg = cfgRes.error ? null : cfgRes.data;
      const priv = privRes.error ? null : privRes.data;

      if (cfg || priv) {
        const carregado: FormConfigFiscalAdmin = {
          fiscal_provedor: String(cfg?.fiscal_provedor || 'inotafiscal'),
          fiscal_ambiente: cfg?.fiscal_ambiente === 'producao' ? 'producao' : 'homologacao',
          custo_emissao_nota_fiscal: Number(cfg?.custo_emissao_nota_fiscal ?? 0.1).toFixed(2),
          valor_minimo_recarga_fiscal: Number(cfg?.valor_minimo_recarga_fiscal ?? 10.0).toFixed(2),
          franquia_notas_mensal: String(Math.round(Number(cfg?.franquia_notas_mensal ?? 400))),
          fiscal_prod_api_key: String(priv?.fiscal_prod_api_key || ''),
          fiscal_sandbox_api_key: String(priv?.fiscal_sandbox_api_key || ''),
        };
        setForm(carregado);
        setSnapshotInicial(JSON.stringify(carregado));
      } else {
        setSnapshotInicial((prev) => prev || JSON.stringify(ESTADO_PADRAO));
      }
    } catch {
      setSnapshotInicial((prev) => prev || JSON.stringify(ESTADO_PADRAO));
    } finally {
      setCarregando(false);
    }
  }, [ehSuperAdmin]);

  useEffect(() => {
    void carregarConfiguracoes();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, novaSessao) => {
      if (
        novaSessao?.user &&
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION')
      ) {
        void carregarConfiguracoes();
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [carregarConfiguracoes]);

  const snapshotAtual = useMemo(() => JSON.stringify(form), [form]);
  const isDirty = Boolean(snapshotInicial && snapshotAtual !== snapshotInicial);

  if (!ehSuperAdmin) {
    return null;
  }

  const handleSalvar = async () => {
    if (!isDirty || salvando) return;
    setFeedback(null);

    const custoNum = Number(String(form.custo_emissao_nota_fiscal).replace(',', '.'));
    const minRecargaNum = Number(String(form.valor_minimo_recarga_fiscal).replace(',', '.'));
    const franquiaNum = Math.round(Number(form.franquia_notas_mensal));

    if (!Number.isFinite(custoNum) || custoNum < 0) {
      setFeedback({
        tipo: 'erro',
        texto: 'Informe um custo por nota válido (igual ou maior que R$ 0,00).',
      });
      return;
    }
    if (!Number.isFinite(minRecargaNum) || minRecargaNum <= 0) {
      setFeedback({
        tipo: 'erro',
        texto: 'Informe um valor mínimo de recarga maior que R$ 0,00.',
      });
      return;
    }
    if (!Number.isFinite(franquiaNum) || franquiaNum <= 0) {
      setFeedback({
        tipo: 'erro',
        texto: 'Informe uma franquia mensal de notas maior que zero.',
      });
      return;
    }

    setSalvando(true);
    try {
      await configuracoesPlataformaService.garantirSessaoSuperAdmin().catch(() => null);

      const agoraIso = new Date().toISOString();
      const provedorLimpo = form.fiscal_provedor.trim() || 'inotafiscal';
      const prodKeyLimpa = form.fiscal_prod_api_key.trim();
      const sandboxKeyLimpa = form.fiscal_sandbox_api_key.trim();

      const [resCfg, resPriv] = await Promise.all([
        supabase
          .from('configuracoes_plataforma')
          .update({
            fiscal_provedor: provedorLimpo,
            fiscal_ambiente: form.fiscal_ambiente,
            custo_emissao_nota_fiscal: Number(custoNum.toFixed(2)),
            valor_minimo_recarga_fiscal: Number(minRecargaNum.toFixed(2)),
            franquia_notas_mensal: franquiaNum,
            atualizado_em: agoraIso,
          })
          .eq('id', 1)
          .select('id')
          .maybeSingle(),
        supabase
          .from('plataforma_credenciais_privadas')
          .update({
            fiscal_prod_api_key: prodKeyLimpa || null,
            fiscal_sandbox_api_key: sandboxKeyLimpa || null,
            atualizado_em: agoraIso,
          })
          .eq('id', 1)
          .select('id')
          .maybeSingle(),
      ]);

      if (resCfg.error || !resCfg.data) {
        throw new Error('Não foi possível salvar os parâmetros globais fiscais.');
      }
      if (resPriv.error || !resPriv.data) {
        throw new Error(
          'Não foi possível gravar as credenciais privadas fiscais. Faça login novamente e tente de novo.'
        );
      }

      const normalizado: FormConfigFiscalAdmin = {
        fiscal_provedor: provedorLimpo,
        fiscal_ambiente: form.fiscal_ambiente,
        custo_emissao_nota_fiscal: custoNum.toFixed(2),
        valor_minimo_recarga_fiscal: minRecargaNum.toFixed(2),
        franquia_notas_mensal: String(franquiaNum),
        fiscal_prod_api_key: prodKeyLimpa,
        fiscal_sandbox_api_key: sandboxKeyLimpa,
      };

      setForm(normalizado);
      setSnapshotInicial(JSON.stringify(normalizado));
      setFeedback({
        tipo: 'ok',
        texto: 'Parâmetros globais e credenciais privadas do Módulo Fiscal salvos com sucesso.',
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Erro ao salvar as configurações fiscais da plataforma.',
      });
    } finally {
      setSalvando(false);
    }
  };

  const inputClass = `w-full rounded-xl px-3.5 py-2.5 text-xs font-medium border outline-none transition ${
    isDark
      ? 'bg-[#000000] border-slate-800 text-white focus:border-emerald-500'
      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
  }`;

  const labelClass = `block text-xs font-bold mb-1 ${
    isDark ? 'text-slate-300' : 'text-slate-700'
  }`;

  return (
    <div
      className={`mt-5 rounded-2xl border p-4 sm:p-5 space-y-4 ${
        isDark
          ? 'bg-[#000000] border-slate-800 text-slate-100'
          : 'bg-white border-slate-300 text-slate-900 shadow-xs'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black truncate">
              Módulo Fiscal (NFC-e / NF-e) — Super Admin
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Parâmetros globais da carteira fiscal e chave Bearer Token do provedor iNotaFiscal
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSalvar}
          disabled={!isDirty || salvando || carregando}
          className={`px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-2 border transition shrink-0 ${
            isDirty && !salvando && !carregando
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
          className={`p-3 rounded-xl border flex items-center gap-2 text-xs font-bold ${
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

      {carregando ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
          <span>Carregando configurações fiscais globais...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Parâmetros Globais */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className={labelClass}>Provedor Fiscal</label>
              <select
                value={form.fiscal_provedor}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, fiscal_provedor: e.target.value }))
                }
                className={inputClass}
              >
                <option value="inotafiscal">iNotaFiscal</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Ambiente Fiscal</label>
              <select
                value={form.fiscal_ambiente}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    fiscal_ambiente:
                      e.target.value === 'producao' ? 'producao' : 'homologacao',
                  }))
                }
                className={inputClass}
              >
                <option value="homologacao">Homologação (SEFAZ teste)</option>
                <option value="producao">Produção (com débito)</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Custo por Nota (R$)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.custo_emissao_nota_fiscal}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    custo_emissao_nota_fiscal: e.target.value,
                  }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Recarga Mínima (R$)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={form.valor_minimo_recarga_fiscal}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    valor_minimo_recarga_fiscal: e.target.value,
                  }))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Franquia Mensal (notas)</label>
              <input
                type="number"
                min="1"
                step="1"
                value={form.franquia_notas_mensal}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    franquia_notas_mensal: e.target.value,
                  }))
                }
                className={inputClass}
              />
            </div>
          </div>

          {/* Credenciais Privadas */}
          <div
            className={`p-4 rounded-2xl border space-y-3 ${
              isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-500" />
              <h4 className="text-xs font-black">
                Credenciais Privadas (plataforma_credenciais_privadas)
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>
                  Chave API Produção — Bearer Token (fiscal_prod_api_key)
                </label>
                <div className="relative">
                  <input
                    type={mostrarProdKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="inf_prod_..."
                    value={form.fiscal_prod_api_key}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        fiscal_prod_api_key: e.target.value,
                      }))
                    }
                    className={`${inputClass} pr-10 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarProdKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                    title={mostrarProdKey ? 'Ocultar chave' : 'Mostrar chave'}
                  >
                    {mostrarProdKey ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Usada pelo iNotaFiscal tanto em homologação da SEFAZ quanto em produção para NFC-e e NF-e. Não exige API Secret.
                </p>
              </div>

              <div>
                <label className={labelClass}>
                  Chave API Sandbox (opcional — fiscal_sandbox_api_key)
                </label>
                <div className="relative">
                  <input
                    type={mostrarSandboxKey ? 'text' : 'password'}
                    autoComplete="off"
                    placeholder="inf_teste_... (opcional)"
                    value={form.fiscal_sandbox_api_key}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        fiscal_sandbox_api_key: e.target.value,
                      }))
                    }
                    className={`${inputClass} pr-10 font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSandboxKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                    title={mostrarSandboxKey ? 'Ocultar chave' : 'Mostrar chave'}
                  >
                    {mostrarSandboxKey ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  No iNotaFiscal, a chave de teste (inf_teste_) é utilizada apenas para emissão simulada de NFS-e.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                As chaves são gravadas diretamente no cofre protegido por RLS do Super Admin e nunca são armazenadas em localStorage ou logs.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
