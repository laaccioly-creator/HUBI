import React, { useState } from 'react';
import { ChevronDown, ChevronUp, FileText, Loader2, Sparkles } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { fiscalAiService } from '../../services/fiscal/fiscalAiService';
import { DadosFiscaisProdutoForm } from '../../services/fiscal/fiscalTypes';

interface SecaoFiscalProdutoProps {
  lojaId?: string;
  nomeProduto: string;
  descricaoProduto?: string;
  categoriaNome?: string;
  codigoBarras?: string;
  unidadeMedida?: string;
  dados: DadosFiscaisProdutoForm;
  onChange: (novos: DadosFiscaisProdutoForm) => void;
  isDark?: boolean;
}

const OPCOES_ORIGEM = [
  { valor: 0, label: '0 - Nacional (exceto códigos 3, 4, 5 e 8)' },
  { valor: 1, label: '1 - Estrangeira (Importação direta)' },
  { valor: 2, label: '2 - Estrangeira (Adquirida no mercado interno)' },
  { valor: 3, label: '3 - Nacional (Conteúdo importação > 40% e <= 70%)' },
  { valor: 4, label: '4 - Nacional (Processos produtivos básicos)' },
  { valor: 5, label: '5 - Nacional (Conteúdo importação <= 40%)' },
  { valor: 6, label: '6 - Estrangeira (Importação direta sem similar nacional)' },
  { valor: 7, label: '7 - Estrangeira (Mercado interno sem similar nacional)' },
  { valor: 8, label: '8 - Nacional (Conteúdo importação > 70%)' },
];

const OPCOES_CSOSN = [
  { valor: '102', label: '102 - Tributada pelo Simples sem permissão de crédito' },
  { valor: '103', label: '103 - Isenção do ICMS no Simples Nacional' },
  { valor: '300', label: '300 - Imune' },
  { valor: '400', label: '400 - Não tributada pelo Simples Nacional' },
  { valor: '500', label: '500 - ICMS cobrado anteriormente por ST ou antecipação' },
  { valor: '900', label: '900 - Outros' },
];

export const SecaoFiscalProduto: React.FC<SecaoFiscalProdutoProps> = ({
  lojaId,
  nomeProduto,
  descricaoProduto,
  categoriaNome,
  codigoBarras,
  unidadeMedida,
  dados,
  onChange,
  isDark: isDarkProp,
}) => {
  const { isDark: isDarkCtx } = useTheme();
  const isDark = isDarkProp ?? isDarkCtx;
  const [aberto, setAberto] = useState(false);
  const [consultandoIa, setConsultandoIa] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const atualizarCampo = <K extends keyof DadosFiscaisProdutoForm>(
    campo: K,
    valor: DadosFiscaisProdutoForm[K]
  ) => {
    onChange({ ...dados, [campo]: valor });
  };

  const handlePreencherComIa = async () => {
    setFeedback(null);
    setConsultandoIa(true);
    try {
      const sugestao = await fiscalAiService.sugerirDadosFiscaisProduto({
        lojaId,
        nome: nomeProduto,
        descricao: descricaoProduto,
        categoriaNome,
        codigoBarras,
        unidadeMedida,
      });

      onChange({
        ncm: sugestao.ncm || dados.ncm,
        cest: sugestao.cest,
        origem_mercadoria: sugestao.origem_mercadoria,
        cfop_padrao: sugestao.cfop_padrao,
        csosn_padrao: sugestao.csosn_padrao,
        unidade_tributavel: sugestao.unidade_tributavel,
      });

      setFeedback({ tipo: 'ok', texto: sugestao.justificativa });
    } catch (err) {
      setFeedback({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Não foi possível preencher os dados fiscais com IA.',
      });
    } finally {
      setConsultandoIa(false);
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
        className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition ${
          isDark ? 'hover:bg-slate-900/70' : 'hover:bg-slate-100/70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className={`block text-xs font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Dados Fiscais (NFC-e / NF-e)
            </span>
            <span className={`block text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {dados.ncm
                ? `NCM ${dados.ncm} • CFOP ${dados.cfop_padrao || '5102'} • CSOSN ${dados.csosn_padrao || '102'}`
                : 'Opcional — preencha manualmente ou em 1 clique com IA'}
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
        <div className="px-4 pb-4 pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Campos usados na emissão de NFC-e e NF-e quando o Módulo Fiscal estiver ativo.
            </p>
            <button
              type="button"
              disabled={consultandoIa}
              onClick={handlePreencherComIa}
              className="px-3 py-1.5 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              {consultandoIa ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{consultandoIa ? 'Classificando...' : 'Preencher com IA'}</span>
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className={labelClass}>NCM (8 dígitos)</label>
              <input
                type="text"
                maxLength={8}
                placeholder="Ex: 22021000"
                value={dados.ncm}
                onChange={(e) =>
                  atualizarCampo('ncm', e.target.value.replace(/\D/g, '').slice(0, 8))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>CEST (opcional)</label>
              <input
                type="text"
                maxLength={7}
                placeholder="Ex: 0300700"
                value={dados.cest}
                onChange={(e) =>
                  atualizarCampo('cest', e.target.value.replace(/\D/g, '').slice(0, 7))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Unidade Tributável</label>
              <input
                type="text"
                maxLength={10}
                placeholder="UN"
                value={dados.unidade_tributavel}
                onChange={(e) =>
                  atualizarCampo('unidade_tributavel', e.target.value.toUpperCase().slice(0, 10))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>CFOP Padrão</label>
              <input
                type="text"
                maxLength={4}
                placeholder="5102"
                value={dados.cfop_padrao}
                onChange={(e) =>
                  atualizarCampo('cfop_padrao', e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>CSOSN Padrão</label>
              <select
                value={dados.csosn_padrao}
                onChange={(e) => atualizarCampo('csosn_padrao', e.target.value)}
                className={inputClass}
              >
                {OPCOES_CSOSN.map((op) => (
                  <option key={op.valor} value={op.valor}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Origem da Mercadoria</label>
              <select
                value={dados.origem_mercadoria}
                onChange={(e) => atualizarCampo('origem_mercadoria', Number(e.target.value))}
                className={inputClass}
              >
                {OPCOES_ORIGEM.map((op) => (
                  <option key={op.valor} value={op.valor}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
