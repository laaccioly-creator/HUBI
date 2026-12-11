import React, { useEffect, useMemo, useState } from 'react';
import { Check, Package, Ruler, Sparkles, X } from 'lucide-react';
import { useRegisterOverlay } from '../hooks/useRegisterOverlay';

export const VALOR_UNIDADE_PADRAO = '1 Unidade (padrão)';

const REGEX_UNIDADE_NUMERICA =
  /\b\d+(?:[.,]\d+)?\s*(?:ml|l|lt|lts|litros?|g|gr|gramas?|kg|kilos?|mg|un|und|unid|unidades?|cx|caixas?|pct|pacotes?|pares?|cm|mm|m|metros?|pol|w|watts?|v|volts?|gb|tb|oz)\b/i;

const REGEX_AGRUPAMENTO_EXPLICITO =
  /\b(?:kit|combo|caixa\s+c\/\s*\d+|c\/\s*\d+\s*(?:un|und|unid|unidades?)?)\b/i;

const REGEX_COSMETICOS_OU_LIQUIDOS =
  /shampoo|xampu|condicionador|mascara|creme|oleo|serum|ampola|tonico|perfume|colonia|hidratante|sabonete|gel|spray|mousse|leave.?in|protetor|locao|agua|suco|refrigerante|bebida|vinho|cerveja|leite|cosmetico|cabelo|capilar|estetica|beleza|higiene|limpeza|detergente|amaciante|desinfetante|alcool|tinta|esmalte|liquido/i;

const normalizarSemAcento = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const UNIDADES_DISPENSAM_VOLUMETRIA = new Set(['UN', 'PC', 'PÇ', 'PAR', 'CJ']); // 🔴 [INCLUSÃO] Unidades unitárias/não-fracionadas dispensam modal de volumetria

const REGEX_SEGMENTOS_UNITARIOS = // 🔴 [INCLUSÃO] Segmentos de varejo unitário sem embalagem por peso/volume
  /\b(moda|vestuario|calcado|calcados|lingerie|intima|eletronico|eletronicos|motopeca|motopecas|sex[_\s-]?shop)\b/i;

export const removerSufixoUnidadePadrao = (texto: string): string => // 🔴 [INCLUSÃO] Remove sufixos literais de 1 Unidade para não poluir nome/busca
  (texto || '')
    .replace(/\(\s*1\s*unidade(?:\s*\(padr[aã]o\))?\s*\)/gi, '')
    .replace(/\b1\s*unidade\s*\(padr[aã]o\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

export const ehValorUnidadePadrao = (medida?: string): boolean => {
  if (!medida) return false;
  const norm = normalizarSemAcento(medida).toLowerCase().replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim(); // 🔴 [ALTERAÇÃO]
  return [
    '1 unidade padrao',
    '1 unidade',
    'unidade',
    '1 un',
    'un',
    'pc',
    '1 pc',
    'par',
    '1 par',
    'cj',
    '1 cj'
  ].includes(norm); // 🔴 [ALTERAÇÃO] Reconhece variações unitárias além de '1 Unidade (padrão)'
};

export const deveDispensarModalVolumetria = (params: { // 🔴 [INCLUSÃO] Regra inteligente e única para dispensar o modal de volumetria
  nome: string;
  unidade?: string | null;
  segmentoLoja?: string | null;
  medidaJaPerguntada?: boolean;
}): boolean => {
  if (params.medidaJaPerguntada) return true;
  if (nomePossuiVolumetriaOuMedida(params.nome)) return true;

  const unidadeNorm = String(params.unidade || '').trim().toUpperCase();
  if (UNIDADES_DISPENSAM_VOLUMETRIA.has(unidadeNorm)) return true;

  const segmentoNorm = normalizarSemAcento(String(params.segmentoLoja || '')).toLowerCase();
  if (segmentoNorm && REGEX_SEGMENTOS_UNITARIOS.test(segmentoNorm)) return true;

  return false;
};

export const extrairVolumetriaDoNome = (nome: string): string | undefined => {
  const textoLimpo = (nome || '').replace(/\s+/g, ' ').trim();
  if (!textoLimpo) return undefined;

  const matchNumerico = textoLimpo.match(REGEX_UNIDADE_NUMERICA);
  if (matchNumerico?.[0]) {
    return matchNumerico[0].trim();
  }

  const matchAgrupamento = textoLimpo.match(REGEX_AGRUPAMENTO_EXPLICITO);
  if (matchAgrupamento?.[0]) {
    return matchAgrupamento[0].trim();
  }

  return undefined;
};

export const nomePossuiVolumetriaOuMedida = (nome: string): boolean =>
  Boolean(extrairVolumetriaDoNome(nome));

export const aplicarVolumetriaNoNome = (nomeAtual: string, medida: string): string => {
  const nomeLimpo = removerSufixoUnidadePadrao(nomeAtual || ''); // 🔴 [ALTERAÇÃO]
  const medidaLimpa = (medida || '').trim();

  if (!medidaLimpa || ehValorUnidadePadrao(medidaLimpa)) {
    return nomeLimpo;
  }

  if (!nomeLimpo) return medidaLimpa;

  if (nomeLimpo.toLowerCase().includes(medidaLimpa.toLowerCase())) {
    return nomeLimpo;
  }

  return `${nomeLimpo} ${medidaLimpa}`;
};

interface ChipVolumetria {
  label: string;
  valor: string;
  ehUnidadePadrao?: boolean;
}

const CHIPS_COSMETICOS_LIQUIDOS: ChipVolumetria[] = [
  { label: '200 ml', valor: '200 ml' },
  { label: '250 ml', valor: '250 ml' },
  { label: '300 ml', valor: '300 ml' },
  { label: '500 ml', valor: '500 ml' },
  { label: '1 L (1000 ml)', valor: '1 L' }
];

const CHIPS_PRODUTOS_GERAIS: ChipVolumetria[] = [
  { label: '1 Unidade (padrão)', valor: VALOR_UNIDADE_PADRAO, ehUnidadePadrao: true },
  { label: '250 g', valor: '250 g' },
  { label: '500 g', valor: '500 g' },
  { label: '1 kg', valor: '1 kg' },
  { label: 'Kit / Combo', valor: 'Kit / Combo' }
];

export interface ResultadoVolumetriaProduto {
  medida: string;
  ehUnidadePadrao: boolean;
  adicionarAoNome: boolean;
}

interface ModalVolumetriaProdutoProps {
  isOpen: boolean;
  nomeProduto: string;
  categoriaNome?: string;
  acaoDestino?: 'radar' | 'ia' | 'preencher_ia' | 'fotos';
  overlayId?: string;
  onConfirmar: (resultado: ResultadoVolumetriaProduto) => void;
  onClose: () => void;
}

export const ModalVolumetriaProduto: React.FC<ModalVolumetriaProdutoProps> = ({
  isOpen,
  nomeProduto,
  categoriaNome,
  acaoDestino = 'radar',
  overlayId = 'modal-volumetria-produto',
  onConfirmar,
  onClose
}) => {
  useRegisterOverlay(isOpen, onClose, overlayId, 'modal');

  const chipsDisponiveis = useMemo(() => {
    const contextoNormalizado = normalizarSemAcento(`${nomeProduto || ''} ${categoriaNome || ''}`);
    return REGEX_COSMETICOS_OU_LIQUIDOS.test(contextoNormalizado)
      ? CHIPS_COSMETICOS_LIQUIDOS
      : CHIPS_PRODUTOS_GERAIS;
  }, [nomeProduto, categoriaNome]);

  const [chipSelecionado, setChipSelecionado] = useState<string>('');
  const [medidaManual, setMedidaManual] = useState<string>('');
  const [adicionarAoNome, setAdicionarAoNome] = useState<boolean>(true);

  useEffect(() => {
    if (!isOpen) return;
    setChipSelecionado('');
    setMedidaManual('');
    setAdicionarAoNome(true);
  }, [isOpen]);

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

  const manualLimpo = medidaManual.trim();
  const medidaEfetiva = manualLimpo || chipSelecionado;
  const ehUnidadePadrao = ehValorUnidadePadrao(medidaEfetiva);
  const podeConfirmar = Boolean(medidaEfetiva);
  const nomeLimpo = nomeProduto.trim();

  const handleConfirmar = () => {
    if (!medidaEfetiva) return;
    onConfirmar({
      medida: medidaEfetiva,
      ehUnidadePadrao,
      adicionarAoNome
    });
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-volumetria-produto-titulo"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-300 dark:bg-emerald-600 border border-emerald-400 dark:border-emerald-500 flex items-center justify-center shrink-0">
              {acaoDestino === 'ia' || acaoDestino === 'preencher_ia' ? (
                <Sparkles className="w-4 h-4 text-black dark:text-white" />
              ) : (
                <Ruler className="w-4 h-4 text-black dark:text-white" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="modal-volumetria-produto-titulo"
                className="text-base font-extrabold text-black dark:text-white leading-tight"
              >
                Informe o tamanho ou volumetria
              </h2>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 truncate">
                {acaoDestino === 'ia' || acaoDestino === 'preencher_ia'
                  ? 'Para a IA sugerir preço e ficha técnica da embalagem exata'
                  : acaoDestino === 'fotos'
                    ? 'Para buscar fotos da embalagem exata na internet'
                    : 'Para o Radar comparar apenas anúncios da mesma embalagem'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-600 hover:text-black dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Fechar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Conteúdo */}
        <div className="p-5 space-y-4">
          {nomeLimpo && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <Package className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
              <span className="text-xs font-bold text-black dark:text-white truncate">
                {nomeLimpo}
              </span>
            </div>
          )}

          {/* Chips rápidos */}
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-slate-200 block">
              Seleção rápida
            </span>
            <div className="flex flex-wrap gap-2">
              {chipsDisponiveis.map((chip) => {
                const ativo = !manualLimpo && chipSelecionado === chip.valor;
                return (
                  <button
                    key={chip.valor}
                    type="button"
                    onClick={() => {
                      setMedidaManual('');
                      setChipSelecionado(chip.valor);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                      ativo
                        ? 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500 shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 dark:border-slate-700'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Campo manual */}
          <div className="space-y-1.5">
            <label
              htmlFor={`${overlayId}-input-medida`}
              className="text-xs font-bold text-black dark:text-slate-200 block"
            >
              Ou digite outra medida / embalagem
            </label>
            <input
              id={`${overlayId}-input-medida`}
              type="text"
              value={medidaManual}
              onChange={(e) => {
                setMedidaManual(e.target.value);
                if (e.target.value.trim()) {
                  setChipSelecionado('');
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && podeConfirmar) {
                  e.preventDefault();
                  handleConfirmar();
                }
              }}
              placeholder="Ex: 150 ml, 750 g, Caixa c/ 12"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-emerald-500 focus:outline-none text-sm text-black dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400"
            />
          </div>

          {/* Checkbox */}
          <label className="flex items-center gap-2.5 cursor-pointer select-none pt-0.5">
            <span
              className={`w-5 h-5 rounded-md flex items-center justify-center border transition shrink-0 ${
                adicionarAoNome
                  ? 'bg-emerald-300 border-emerald-400 text-black dark:bg-emerald-600 dark:border-emerald-500 dark:text-white'
                  : 'bg-white border-slate-300 dark:bg-slate-900 dark:border-slate-700'
              }`}
            >
              <input
                type="checkbox"
                checked={adicionarAoNome}
                onChange={(e) => setAdicionarAoNome(e.target.checked)}
                className="sr-only"
              />
              {adicionarAoNome && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </span>
            <span className="text-xs sm:text-sm font-semibold text-black dark:text-slate-200">
              Adicionar medida ao nome do produto no cadastro
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-900 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-100 border border-slate-300 dark:border-slate-700 text-xs font-bold transition cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!podeConfirmar}
            onClick={handleConfirmar}
            className="px-4 py-2 rounded-xl bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500 text-xs font-extrabold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Confirmar e Continuar</span>
          </button>
        </div>
      </div>
    </div>
  );
};
