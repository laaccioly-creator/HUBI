import { z } from 'zod';
import { DomainError, Result, err, ok } from '../../types/domain-contracts';

export type ModalidadeAssinatura = 'vista_pix_debito' | 'credito_parcelado' | 'mensal_avulso';

const normalizarDataIso = (val?: string | null): string | null => {
  if (!val) return null;
  const limpo = String(val).trim();
  const match = limpo.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
};

export const obterDataLocalIso = (data: Date = new Date()): string => {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
};

export const formatarDataIsoParaBr = (iso?: string | null): string | null => {
  const normalizada = normalizarDataIso(iso);
  if (!normalizada) return null;
  const [ano, mes, dia] = normalizada.split('-');
  return `${dia}/${mes}/${ano}`;
};

const numeroPositivoOpcionalSchema = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.number().min(0).nullable()
);

/**
 * Schema de fronteira em runtime para os parâmetros comerciais públicos
 * retornados pela tabela singleton `public.configuracoes_plataforma`.
 */
export const systemBillingConfigRowSchema = z.object({
  dias_trial: z.coerce.number().int().min(1).max(90),
  valor_mensal_anual: z.coerce.number().positive(),
  valor_anual_total: z.coerce.number().positive().optional(),
  valor_plano_mensal_avulso: z.coerce.number().min(0),
  desconto_pix_percentual: z.coerce.number().min(0).max(100),
  aceita_cartao_debito: z.boolean(),
  max_parcelas_cartao: z.coerce.number().int().min(1).max(24),
  parcelas_sem_juros: z.coerce.number().int().min(1).max(24),
  promocao_assinatura_ativa: z.boolean().optional().default(false),
  promocao_titulo: z.string().max(100).nullable().optional(),
  promocao_valor_mensal_anual: numeroPositivoOpcionalSchema.optional(),
  promocao_valor_anual_total: numeroPositivoOpcionalSchema.optional(),
  promocao_valor_mensal_avulso: numeroPositivoOpcionalSchema.optional(),
  promocao_validade_fim: z.string().nullable().optional(),
});

export interface SystemBillingValues {
  readonly valorMensalAnual: number;
  readonly valorTotalAnual: number;
  readonly valorMensalAvulso: number;
  readonly maxParcelas: number;
  readonly parcelasSemJuros: number;
  readonly descontoPix: number;
  readonly aceitaCartaoDebito: boolean;
  readonly diasTrial: number;
  readonly promocaoAssinaturaAtiva: boolean;
  readonly promocaoTitulo: string | null;
  readonly promocaoValorMensalAnual: number | null;
  readonly promocaoValorAnualTotal: number | null;
  readonly promocaoValorMensalAvulso: number | null;
  readonly promocaoValidadeFim: string | null;
}

export interface PrecoVigenteAssinatura {
  readonly promocaoVigente: boolean;
  readonly promocaoExpirada: boolean;
  readonly tituloPromocao: string;
  readonly validadeFormatada: string | null;
  readonly valorMensalAnualOficial: number;
  readonly valorTotalAnualOficial: number;
  readonly valorMensalAnualVigente: number;
  readonly valorTotalAnualVigente: number;
  readonly valorMensalAvulsoVigente: number;
  readonly valorVistaPixDebito: number;
}

/**
 * Resolve de forma determinística os preços vigentes (tabela oficial vs campanha promocional dentro da validade)
 * e calcula o valor à vista no PIX / Cartão de Débito.
 */
export function resolverPrecoVigenteAssinatura(
  config: Pick<
    SystemBillingValues,
    | 'valorMensalAnual'
    | 'valorTotalAnual'
    | 'valorMensalAvulso'
    | 'descontoPix'
    | 'promocaoAssinaturaAtiva'
    | 'promocaoTitulo'
    | 'promocaoValorMensalAnual'
    | 'promocaoValorAnualTotal'
    | 'promocaoValorMensalAvulso'
    | 'promocaoValidadeFim'
  >,
  dataReferencia: Date = new Date()
): PrecoVigenteAssinatura {
  const hojeIso = obterDataLocalIso(dataReferencia);
  const validadeIso = normalizarDataIso(config.promocaoValidadeFim);
  const dentroDaValidade = !validadeIso || hojeIso <= validadeIso;

  const promoMensalAnual =
    config.promocaoValorMensalAnual && config.promocaoValorMensalAnual > 0
      ? Number(config.promocaoValorMensalAnual.toFixed(2))
      : null;

  const promocaoExpirada = Boolean(
    config.promocaoAssinaturaAtiva && validadeIso && hojeIso > validadeIso
  );

  const promocaoVigente = Boolean(
    config.promocaoAssinaturaAtiva && promoMensalAnual !== null && dentroDaValidade
  );

  const valorMensalAnualOficial = Number((config.valorMensalAnual || 0).toFixed(2));
  const valorTotalAnualOficial =
    valorMensalAnualOficial > 0
      ? Number((valorMensalAnualOficial * 12).toFixed(2))
      : Number((config.valorTotalAnual || 0).toFixed(2));

  const valorMensalAnualVigente =
    promocaoVigente && promoMensalAnual !== null ? promoMensalAnual : valorMensalAnualOficial;

  const valorTotalAnualVigente =
    promocaoVigente && promoMensalAnual !== null
      ? Number((promoMensalAnual * 12).toFixed(2))
      : valorTotalAnualOficial;

  const promoAvulso =
    config.promocaoValorMensalAvulso && config.promocaoValorMensalAvulso > 0
      ? Number(config.promocaoValorMensalAvulso.toFixed(2))
      : null;

  const valorMensalAvulsoBase = Number((config.valorMensalAvulso || 0).toFixed(2));
  const valorMensalAvulsoVigente =
    promocaoVigente && promoAvulso !== null && valorMensalAvulsoBase > 0
      ? promoAvulso
      : promocaoVigente && promoAvulso !== null && valorMensalAvulsoBase === 0
        ? promoAvulso
        : valorMensalAvulsoBase;

  const desconto = Math.max(0, Math.min(100, Number(config.descontoPix || 0)));
  const valorVistaPixDebito = Number(
    (valorTotalAnualVigente * (1 - desconto / 100)).toFixed(2)
  );

  return {
    promocaoVigente,
    promocaoExpirada,
    tituloPromocao: config.promocaoTitulo?.trim() || 'Oferta Especial de Lançamento',
    validadeFormatada: formatarDataIsoParaBr(validadeIso),
    valorMensalAnualOficial,
    valorTotalAnualOficial,
    valorMensalAnualVigente,
    valorTotalAnualVigente,
    valorMensalAvulsoVigente,
    valorVistaPixDebito,
  };
}

/**
 * Valida e normaliza a linha recebida do Supabase PostgREST, garantindo cálculo
 * determinístico de `valorTotalAnual = valorMensalAnual * 12` e normalização da promoção.
 */
export function validarConfiguracaoCobrancaPlataforma(
  raw: unknown
): Result<SystemBillingValues, DomainError> {
  const parsed = systemBillingConfigRowSchema.safeParse(raw);
  if (!parsed.success) {
    return err({
      codigo: 'VALIDACAO_FRONTEIRA',
      mensagem: 'Não foi possível validar os parâmetros comerciais dos planos.',
    });
  }

  const dados = parsed.data;
  const valorMensalAnual = Number(dados.valor_mensal_anual.toFixed(2));
  const valorTotalAnual = Number((valorMensalAnual * 12).toFixed(2));
  const promoMensal =
    dados.promocao_valor_mensal_anual && dados.promocao_valor_mensal_anual > 0
      ? Number(dados.promocao_valor_mensal_anual.toFixed(2))
      : null;
  const promoAnualTotal = promoMensal !== null ? Number((promoMensal * 12).toFixed(2)) : null;
  const promoAvulso =
    dados.promocao_valor_mensal_avulso && dados.promocao_valor_mensal_avulso > 0
      ? Number(dados.promocao_valor_mensal_avulso.toFixed(2))
      : null;

  return ok({
    valorMensalAnual,
    valorTotalAnual,
    valorMensalAvulso: Number(dados.valor_plano_mensal_avulso.toFixed(2)),
    maxParcelas: dados.max_parcelas_cartao,
    parcelasSemJuros: dados.parcelas_sem_juros,
    descontoPix: Number(dados.desconto_pix_percentual.toFixed(2)),
    aceitaCartaoDebito: dados.aceita_cartao_debito,
    diasTrial: dados.dias_trial,
    promocaoAssinaturaAtiva: Boolean(dados.promocao_assinatura_ativa),
    promocaoTitulo: dados.promocao_titulo?.trim() || null,
    promocaoValorMensalAnual: promoMensal,
    promocaoValorAnualTotal: promoAnualTotal,
    promocaoValorMensalAvulso: promoAvulso,
    promocaoValidadeFim: normalizarDataIso(dados.promocao_validade_fim),
  });
}
