import React, { useState } from 'react';
import { ChevronDown, ChevronUp, FileCheck2, Loader2, Sparkles } from 'lucide-react';
import { fiscalAiService } from '../../services/fiscal/fiscalAiService';

interface SecaoFiscalClienteProps {
  lojaId?: string;
  nomeCliente: string;
  cpfCnpj: string;
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
  inscricaoEstadual: string;
  indicadorIe: 1 | 2 | 9;
  onChangeFiscal: (patch: { inscricaoEstadual?: string; indicadorIe?: 1 | 2 | 9 }) => void;
  onAplicarSugestao: (
    patch: Partial<{
      cpfCnpj: string;
      inscricaoEstadual: string;
      indicadorIe: 1 | 2 | 9;
      cep: string;
      rua: string;
      numero: string;
      complemento: string;
      bairro: string;
      cidade: string;
      estado: string;
    }>
  ) => void;
  isDark?: boolean;
}

export const SecaoFiscalCliente: React.FC<SecaoFiscalClienteProps> = ({
  lojaId,
  nomeCliente,
  cpfCnpj,
  cep,
  rua,
  numero,
  complemento,
  bairro,
  cidade,
  estado,
  inscricaoEstadual,
  indicadorIe,
  onChangeFiscal,
  onAplicarSugestao,
  isDark = false,
}) => {
  const [aberto, setAberto] = useState(false);
  const [textoLivre, setTextoLivre] = useState('');
  const [validandoIa, setValidandoIa] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const handleValidarComIa = async () => {
    setFeedback(null);
    setValidandoIa(true);
    try {
      const res = await fiscalAiService.sugerirDadosFiscaisCliente({
        lojaId,
        nome: nomeCliente,
        cpfCnpj,
        inscricaoEstadual,
        cep,
        rua,
        numero,
        complemento,
        bairro,
        cidade,
        estado,
        textoLivre: textoLivre.trim() || undefined,
      });

      onAplicarSugestao({
        ...(res.cpfCnpj !== undefined ? { cpfCnpj: res.cpfCnpj } : {}),
        ...(res.inscricaoEstadual !== undefined
          ? { inscricaoEstadual: res.inscricaoEstadual }
          : {}),
        ...(res.indicadorIe !== undefined ? { indicadorIe: res.indicadorIe } : {}),
        ...(res.cep ? { cep: res.cep } : {}),
        ...(res.rua ? { rua: res.rua } : {}),
        ...(res.numero ? { numero: res.numero } : {}),
        ...(res.complemento ? { complemento: res.complemento } : {}),
        ...(res.bairro ? { bairro: res.bairro } : {}),
        ...(res.cidade ? { cidade: res.cidade } : {}),
        ...(res.estado ? { estado: res.estado } : {}),
      });

      setFeedback({
        tipo: 'ok',
        texto: res.observacao || 'Dados fiscais e endereço padronizados para NF-e.',
      });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Não foi possível validar os dados fiscais com IA.',
      });
    } finally {
      setValidandoIa(false);
    }
  };

  const inputClass = `w-full rounded-xl px-3 py-2 text-xs font-medium border outline-none transition ${
    isDark
      ? 'bg-[#000000] border-slate-800 text-slate-100 focus:border-emerald-500'
      : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500'
  }`;

  const labelClass = `block text-[11px] font-bold mb-1 ${
    isDark ? 'text-slate-300' : 'text-slate-700'
  }`;

  return (
    <div
      className={`rounded-2xl border overflow-hidden ${
        isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50/70 border-slate-200'
      }`}
    >
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer transition ${
          isDark ? 'hover:bg-slate-900/70' : 'hover:bg-slate-100/70'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <FileCheck2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <span className={`block text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Dados Fiscais (NF-e)
            </span>
            <span className={`block text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {indicadorIe === 1
                ? `Contribuinte ICMS • IE ${inscricaoEstadual || 'não informada'}`
                : indicadorIe === 2
                ? 'Contribuinte Isento de IE'
                : 'Não contribuinte (padrão PF / consumidor final)'}
            </span>
          </div>
        </div>
        {aberto ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {aberto && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Opcional para emissão de NF-e modelo 55.
            </span>
            <button
              type="button"
              disabled={validandoIa}
              onClick={handleValidarComIa}
              className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              {validandoIa ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{validandoIa ? 'Validando...' : 'Preencher / Validar com IA'}</span>
            </button>
          </div>

          {feedback && (
            <div
              className={`px-3 py-2 rounded-xl text-[11px] font-medium border ${
                feedback.tipo === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.texto}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className={labelClass}>Indicador de IE</label>
              <select
                value={indicadorIe}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onChangeFiscal({
                    indicadorIe: val === 1 || val === 2 || val === 9 ? val : 9,
                  });
                }}
                className={inputClass}
              >
                <option value={9}>9 - Não contribuinte</option>
                <option value={1}>1 - Contribuinte ICMS</option>
                <option value={2}>2 - Contribuinte Isento</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Inscrição Estadual</label>
              <input
                type="text"
                maxLength={30}
                placeholder={indicadorIe === 1 ? 'Digite apenas dígitos' : 'Opcional'}
                value={inscricaoEstadual}
                onChange={(e) =>
                  onChangeFiscal({
                    inscricaoEstadual: e.target.value.replace(/\D/g, '').slice(0, 30),
                  })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>
              Colar endereço livre para padronização com IA (opcional)
            </label>
            <input
              type="text"
              placeholder="Ex: Rua das Flores, 120, Centro, CEP 60000-000, Fortaleza CE"
              value={textoLivre}
              onChange={(e) => setTextoLivre(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      )}
    </div>
  );
};
