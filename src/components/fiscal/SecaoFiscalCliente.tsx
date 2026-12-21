import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, FileCheck2, Loader2 } from 'lucide-react';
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

const DEBOUNCE_CLIENTE_FISCAL_MS = 600;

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

  const editadoManualmenteRef = useRef(false);
  const emConsultaRef = useRef(false);
  const ultimaChaveConsultadaRef = useRef('');
  const onAplicarRef = useRef(onAplicarSugestao);
  const estadoAtualRef = useRef({
    cpfCnpj,
    inscricaoEstadual,
    indicadorIe,
    cep,
    rua,
    numero,
    complemento,
    bairro,
    cidade,
    estado,
  });

  useEffect(() => {
    onAplicarRef.current = onAplicarSugestao;
  }, [onAplicarSugestao]);

  useEffect(() => {
    estadoAtualRef.current = {
      cpfCnpj,
      inscricaoEstadual,
      indicadorIe,
      cep,
      rua,
      numero,
      complemento,
      bairro,
      cidade,
      estado,
    };
  }, [
    cpfCnpj,
    inscricaoEstadual,
    indicadorIe,
    cep,
    rua,
    numero,
    complemento,
    bairro,
    cidade,
    estado,
  ]);

  const handleAlteracaoManualFiscal = (patch: {
    inscricaoEstadual?: string;
    indicadorIe?: 1 | 2 | 9;
  }) => {
    editadoManualmenteRef.current = true;
    onChangeFiscal(patch);
  };

  // Disparo automático com debounce ao preencher CPF/CNPJ, CEP ou endereço livre
  useEffect(() => {
    if (editadoManualmenteRef.current) return;
    if ((inscricaoEstadual || '').trim()) return;

    const docDigits = (cpfCnpj || '').replace(/\D/g, '');
    const cepDigits = (cep || '').replace(/\D/g, '');
    const textoLimpo = (textoLivre || '').trim();

    const temGatilhoValido =
      docDigits.length === 11 ||
      docDigits.length === 14 ||
      cepDigits.length === 8 ||
      textoLimpo.length >= 10;

    if (!temGatilhoValido) return;

    const chave = `${docDigits}|${cepDigits}|${textoLimpo.toLowerCase()}`;
    if (chave === ultimaChaveConsultadaRef.current || emConsultaRef.current) {
      return;
    }

    let cancelado = false;
    const timer = window.setTimeout(async () => {
      if (cancelado || editadoManualmenteRef.current || emConsultaRef.current) {
        return;
      }

      emConsultaRef.current = true;
      ultimaChaveConsultadaRef.current = chave;
      setValidandoIa(true);
      setFeedback(null);

      try {
        const atual = estadoAtualRef.current;
        const res = await fiscalAiService.sugerirDadosFiscaisCliente({
          lojaId,
          nome: nomeCliente,
          cpfCnpj: atual.cpfCnpj,
          inscricaoEstadual: atual.inscricaoEstadual,
          cep: atual.cep,
          rua: atual.rua,
          numero: atual.numero,
          complemento: atual.complemento,
          bairro: atual.bairro,
          cidade: atual.cidade,
          estado: atual.estado,
          textoLivre: textoLimpo || undefined,
        });

        if (cancelado || editadoManualmenteRef.current) return;

        const patch: Parameters<typeof onAplicarSugestao>[0] = {};
        if (res.cpfCnpj !== undefined && res.cpfCnpj !== atual.cpfCnpj) {
          patch.cpfCnpj = res.cpfCnpj;
        }
        if (
          res.inscricaoEstadual !== undefined &&
          res.inscricaoEstadual !== atual.inscricaoEstadual
        ) {
          patch.inscricaoEstadual = res.inscricaoEstadual;
        }
        if (res.indicadorIe !== undefined && res.indicadorIe !== atual.indicadorIe) {
          patch.indicadorIe = res.indicadorIe;
        }
        if (res.cep && res.cep !== atual.cep) patch.cep = res.cep;
        if (res.rua && res.rua !== atual.rua) patch.rua = res.rua;
        if (res.numero && res.numero !== atual.numero) patch.numero = res.numero;
        if (res.complemento && res.complemento !== atual.complemento) {
          patch.complemento = res.complemento;
        }
        if (res.bairro && res.bairro !== atual.bairro) patch.bairro = res.bairro;
        if (res.cidade && res.cidade !== atual.cidade) patch.cidade = res.cidade;
        if (res.estado && res.estado !== atual.estado) patch.estado = res.estado;

        if (Object.keys(patch).length > 0) {
          onAplicarRef.current(patch);
        }

        setFeedback({
          tipo: 'ok',
          texto: res.observacao || 'Dados fiscais e endereço padronizados para NF-e.',
        });
      } catch (err) {
        if (!cancelado) {
          setFeedback({
            tipo: 'erro',
            texto:
              err instanceof Error
                ? err.message
                : 'Não foi possível validar os dados fiscais automaticamente.',
          });
        }
      } finally {
        emConsultaRef.current = false;
        if (!cancelado) {
          setValidandoIa(false);
        }
      }
    }, DEBOUNCE_CLIENTE_FISCAL_MS);

    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [lojaId, nomeCliente, cpfCnpj, cep, textoLivre, inscricaoEstadual]);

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
          {validandoIa ? (
            <Loader2 className="w-4 h-4 text-emerald-500 animate-spin shrink-0" />
          ) : (
            <FileCheck2 className="w-4 h-4 text-emerald-500 shrink-0" />
          )}
          <div className="min-w-0">
            <span className={`block text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Dados Fiscais (NF-e)
            </span>
            <span className={`block text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {validandoIa
                ? 'Sugerindo dados fiscais...'
                : indicadorIe === 1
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
              Opcional para emissão de NF-e modelo 55 — validação automática ao preencher CPF/CNPJ ou CEP.
            </span>
            {validandoIa && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Sugerindo dados fiscais...</span>
              </span>
            )}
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
                  handleAlteracaoManualFiscal({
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
                  handleAlteracaoManualFiscal({
                    inscricaoEstadual: e.target.value.replace(/\D/g, '').slice(0, 30),
                  })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>
              Colar endereço livre para padronização automática com IA (opcional)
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
