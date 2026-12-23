import type { Loja } from '../types';

export type TipoOfertaLojaIA = 'produtos' | 'servicos' | 'misto';

export interface OpcoesIdentidadeLojaIA {
  tipoOferta?: TipoOfertaLojaIA;
  segmentoFallback?: string;
  especialidadeFallback?: string;
}

export const MAPEAMENTO_SEGMENTOS_IDENTIDADE: Record<string, string> = {
  sexshop: 'Sex Shop / Produtos Eróticos / Bem-Estar Íntimo',
  moda: 'Moda / Vestuário / Calçados',
  lingerie: 'Lingerie / Moda Íntima / Praia',
  cosmeticos: 'Beleza / Cosméticos / Perfumes',
  beleza: 'Beleza / Cosméticos / Estética',
  salao_beleza: 'Salão de Beleza / Barbearia / Estética',
  motepecas: 'Motopeças / Autopeças / Oficina Mecânica',
  restaurante: 'Restaurante / Bar / Gastronomia / Delivery',
  mercado: 'Mercado / Mercearia / Empório',
  mercadinho: 'Mercado / Mercearia / Empório',
  petshop: 'Pet Shop / Produtos Veterinários',
  papelaria: 'Papelaria / Armarinho / Presentes',
  otica: 'Ótica / Joalheria / Relojoaria',
  informatica: 'Informática / Celulares / Eletrônicos',
  eletronicos: 'Eletrônicos / Informática / Tecnologia',
  construcao: 'Material de Construção / Tintas / Elétrica',
  artesanato: 'Artesanato / Decoração / Variedades',
  geral: 'Varejo Comercial Geral',
};

export const MAPEAMENTO_TOM_VOZ_IDENTIDADE: Record<string, string> = {
  consultivo: 'Consultivo, atencioso e focado em orientar a melhor escolha',
  tecnico: 'Técnico, objetivo e preciso nos detalhes',
  amigavel: 'Amigável, próximo, leve e natural',
  formal: 'Formal, respeitoso e direto',
};

export const MAPEAMENTO_OFERTA_IDENTIDADE: Record<TipoOfertaLojaIA, string> = {
  servicos: 'Serviços / Agendamentos',
  produtos: 'Produtos físicos',
  misto: 'Produtos físicos e Serviços / Agendamentos',
};

/**
 * Monta um bloco compacto de identidade da loja a partir de Configurações > Dados da Loja
 * para injetar como system instruction / cabeçalho em todas as chamadas de IA da Rubi.
 */
export function montarBlocoIdentidadeLojaIA(
  loja?: Partial<Loja> | Record<string, any> | null,
  opcoes?: OpcoesIdentidadeLojaIA
): string {
  const extras = (loja?.configuracoes_extras || {}) as Record<string, any>;
  const perfil = (extras.perfil_negocio || {}) as Record<string, any>;
  const iaCfg = (extras.ia || {}) as Record<string, any>;

  const nomeLoja = String(loja?.nome_fantasia || '').trim() || 'nossa loja';
  const segmentoId = String(
    perfil.segmento || iaCfg.segmento || (loja as any)?.segmento || opcoes?.segmentoFallback || 'geral'
  )
    .trim()
    .toLowerCase();
  const ramoNome = MAPEAMENTO_SEGMENTOS_IDENTIDADE[segmentoId] || segmentoId;
  const subsegmento = String(perfil.subsegmento || '').trim();
  const ramoCompleto = subsegmento ? `${ramoNome} (${subsegmento})` : ramoNome;

  const especialidadeBruta = String(
    perfil.descricao_especialidade || opcoes?.especialidadeFallback || ''
  ).trim();
  const especialidade = especialidadeBruta ? especialidadeBruta.replace(/\s+/g, ' ').slice(0, 180) : '';

  const tomChave = String(perfil.tom_voz || 'consultivo').trim().toLowerCase();
  const tomDescricao = MAPEAMENTO_TOM_VOZ_IDENTIDADE[tomChave] || MAPEAMENTO_TOM_VOZ_IDENTIDADE.consultivo;
  const personaExtra = String(perfil.persona_ia_personalizada || '').trim().slice(0, 140);

  const ofertaResolvida: TipoOfertaLojaIA =
    opcoes?.tipoOferta || (loja?.trabalha_com_agenda ? 'misto' : 'produtos');

  const partes = [
    `Ramo: ${ramoCompleto}`,
    especialidade ? `Especialidade: ${especialidade}` : '',
    `Tom/Estilo: ${tomDescricao}`,
    `Oferta: ${MAPEAMENTO_OFERTA_IDENTIDADE[ofertaResolvida]}`,
    personaExtra ? `Diretriz: ${personaExtra}` : '',
  ].filter(Boolean);

  return `IDENTIDADE DA LOJA ("${nomeLoja}"): ${partes.join(' | ')}. Siga estritamente esta identidade; nunca invente itens ou especialidades fora dela.`;
}

/**
 * Injeta o bloco compacto de identidade da loja em `requestBody.systemInstruction` sem duplicar.
 */
export function anexarIdentidadeLojaNoRequestBody<T extends Record<string, unknown>>(
  requestBody: T,
  loja?: Partial<Loja> | Record<string, any> | null,
  opcoes?: OpcoesIdentidadeLojaIA
): T {
  if (!loja) return requestBody;

  const bloco = montarBlocoIdentidadeLojaIA(loja, opcoes);
  const sysExistente = requestBody.systemInstruction as { parts?: Array<{ text?: string }> } | undefined;
  const textoExistente = Array.isArray(sysExistente?.parts)
    ? sysExistente.parts
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .filter(Boolean)
        .join('\n')
        .trim()
    : '';

  if (textoExistente.includes('IDENTIDADE DA LOJA (')) {
    return requestBody;
  }

  return {
    ...requestBody,
    systemInstruction: {
      parts: [{ text: textoExistente ? `${bloco}\n${textoExistente}` : bloco }],
    },
  };
}
