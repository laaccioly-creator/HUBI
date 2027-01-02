import { executarRequisicaoGemini } from './geminiService';
import { logger } from './loggerService';
import { buscarEspecificacoesProdutoSerper } from './serpApiService';
import {
  ehMensagemConfirmacaoFechamentoSacola,
  ehPedidoExplicitoRastreio,
  ehSaudacaoCurtaCatalogo,
  obterSaudacaoPorHorario,
  rubiCatalogoJevService
} from './rubiCatalogoJevService';
import {
  agendamentoService,
  obterAntecedenciaMinimaAgendamentoHoras,
  obterDataHojeBrasilYmd,
  type MotivoIndisponibilidadeSlot
} from './agendamentoService';
import { supabase } from '../lib/supabase';
import { Loja, Produto, Categoria, FormaEntrega, RegrasPrecificacaoLoja, Cliente, UsuarioLoja } from '../types';

export type AcaoCtaRubiCatalogoTipo =
  | 'ver_servicos'
  | 'escolher_servico_agendar'
  | 'ver_equipe'
  | 'ver_carrinho'
  | 'ver_opcoes_busca';

export interface AcaoCtaRubiCatalogo {
  tipo: AcaoCtaRubiCatalogoTipo;
  label: string;
  termoBusca?: string;
  categoriaId?: string;
  posicionarAbaixoCards?: boolean;
}
import type { ItemAgendamentoInfo } from '../types/agendamento';
import { LojaShippingConfig } from '../types/shipping';
import { ShippingOrchestrator } from './shippingOrchestrator';
import { sanitizarCaixaTexto } from '../components/DescricaoFormatadaProduto';
import { montarBlocoIdentidadeLojaIA, type TipoOfertaLojaIA } from './identidadeLojaIaService';

export interface CandidatoClienteTerceiro {
  id: string;
  nome: string;
  telefone_exibicao: string;
  eh_pre_cadastro: boolean;
  endereco_bate: boolean;
}

export type EtapaAgendamentoTerceiro =
  | 'nenhum'
  | 'aguardando_se_tem_cadastro'
  | 'aguardando_nome_pesquisa'
  | 'aguardando_nome_novo'
  | 'aguardando_confirmacao_grafia_ou_telefone'
  | 'aguardando_confirmacao_unico'
  | 'aguardando_escolha_homonimo'
  | 'resolvido';

export interface EstadoAgendamentoTerceiro {
  etapa: EtapaAgendamentoTerceiro;
  parentesco?: string;
  rotuloSujeito?: string;
  rotuloPosse?: string;
  nomePesquisado?: string;
  candidatos?: CandidatoClienteTerceiro[];
  terceiroSelecionado?: {
    clienteId: string | null;
    clienteNome: string;
    clienteWhatsapp: string;
    ehPreCadastro?: boolean;
    parentesco?: string;
  } | null;
}

export interface PreReservaAgendamentoAtiva {
  agendamentoId: string;
  servicoId: string;
  servicoNome: string;
  profissionalId: string;
  profissionalNome: string;
  dataYmd: string;
  horaInicio: string;
  horaFim: string;
  expiraEmIso: string;
}

// [PEIXINHO 1] Modalidade de entrega/retirada dos produtos em pedidos híbridos
export type ModalidadeRecebimentoHibrido = 'retirada' | 'entrega';

// [PEIXINHO 2] Decisão de pagamento em pedidos híbridos (sem Pix separado — Pix fica dentro do Mercado Pago)
export type DecisaoPagamentoHibrido =
  | 'mercado_pago'
  | 'pagar_na_loja'
  | 'pagar_na_entrega'
  | 'cartao_credito'
  | 'cartao_debito'
  | 'dinheiro'
  | 'fiado'
  | 'caderneta';

export interface OpcaoRapidaRubiCatalogo {
  label: string;
  mensagem: string;
}

export interface ContextoLojaCatalogo {
  loja: Loja;
  categorias: Categoria[];
  produtos: Produto[];
  formasEntrega: FormaEntrega[];
  regrasAtivas: RegrasPrecificacaoLoja;
  clienteAtual?: Cliente | null;
  nomeClienteAtual?: string;
  ultimoProdutoSugerido?: Produto | null;
  ultimosProdutosSugeridos?: Produto[];
  produtoConsultado?: Produto | null;
  historicoMensagens?: Array<{ autor: 'rubi' | 'cliente'; texto: string }>;
  produtosJaSugeridosIds?: string[];
  configShippingLoja?: LojaShippingConfig | null;
  modoVozAtivo?: boolean;
  equipeAtiva?: boolean;
  profissionaisEquipe?: UsuarioLoja[];
  estadoAgendamentoTerceiro?: EstadoAgendamentoTerceiro | null;
  catalogoSessaoId?: string;
  preReservaAtiva?: PreReservaAgendamentoAtiva | null;
  // [PEIXINHO 1] Escolha guardada na conversa ('retirada' | 'entrega') para pedidos híbridos
  modalidadeRecebimentoHibrido?: ModalidadeRecebimentoHibrido | null;
  // [PEIXINHO 2] Decisão de pagamento guardada na conversa para pedidos híbridos
  decisaoPagamentoHibrido?: DecisaoPagamentoHibrido | null;
  resumoCarrinho?: {
    itens: Array<{ produtoId?: string; variacaoId?: string | null; nome: string; quantidade: number }>;
    total: number;
  };
}

export interface RespostaRubiCatalogo {
  texto: string;
  produtosSugeridos?: Produto[];
  acaoCta?: AcaoCtaRubiCatalogo;
  // [STT-MULTI-CATALOGO] Múltiplos botões de filtro por termo (ex.: shampoo + condicionador)
  acoesCta?: AcaoCtaRubiCatalogo[];
  comandoSacola?: {
    produto: Produto;
    quantidade: number;
    variacaoId?: string;
  };
  comandosSacola?: Array<{
    produto: Produto;
    quantidade: number;
    variacaoId?: string;
  }>;
  dadosCadastroDetectados?: {
    nome?: string;
    telefone?: string;
    endereco?: string;
  };
  estadoAgendamentoTerceiro?: EstadoAgendamentoTerceiro | null;
  preReservaAtiva?: PreReservaAgendamentoAtiva | null;
  // [PEIXINHO 1] Estado retornado para persistência na conversa + botões rápidos
  modalidadeRecebimentoHibrido?: ModalidadeRecebimentoHibrido | null;
  // [PEIXINHO 2] Decisão de pagamento + áudio curto para confirmação híbrida
  decisaoPagamentoHibrido?: DecisaoPagamentoHibrido | null;
  textoAudioCurto?: string;
  opcoesRapidas?: OpcaoRapidaRubiCatalogo[];
  pedidoConfirmado?: boolean;
}

export const normalizarTexto = (str: string): string => {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
};

const normalizarTextoLimpo = (str: string): string => {
  return normalizarTexto(str || '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const compactarTextoComparacao = (str: string): string => {
  return normalizarTexto(str || '').replace(/[^\p{L}\p{N}]+/gu, '');
};

const PREPOSICOES_FRASE_SERVICO = new Set(['de', 'da', 'do', 'das', 'dos']);

const normalizarFraseSemPreposicoes = (str: string): string => {
  return normalizarTextoLimpo(str || '')
    .split(' ')
    .filter((t) => t && !PREPOSICOES_FRASE_SERVICO.has(t))
    .join(' ')
    .trim();
};

const formatarRotuloCategoriaNatural = (nome: string): string => {
  const limpo = String(nome || '').trim();
  if (!limpo) return '';
  if (limpo === limpo.toUpperCase() && /[A-ZÀ-Ý]/.test(limpo)) {
    const prep = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'para', 'com']);
    return limpo
      .toLowerCase()
      .split(/\s+/)
      .map((p, i) => (i > 0 && prep.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
      .join(' ');
  }
  return limpo;
};

export const singularizarPalavra = (palavra: string): string => {
  const p = normalizarTexto(palavra);
  if (p.length <= 3) return p;
  if (p === 'paes') return 'pao';
  if (p.endsWith('oes') || p.endsWith('aes')) return p.slice(0, -3) + 'ao';
  if (p.endsWith('ais') && p.length > 4) return p.slice(0, -3) + 'al';
  if (p.endsWith('eis') && p.length > 4) return p.slice(0, -3) + 'el';
  if (p.endsWith('ois') && p.length > 4) return p.slice(0, -3) + 'ol';
  if (p.endsWith('ns') && p.length > 3) return p.slice(0, -2) + 'm';
  if (p.endsWith('res') && p.length > 4) return p.slice(0, -2);
  if (p.endsWith('zes') && p.length > 4) return p.slice(0, -2);
  if (
    p.endsWith('s') &&
    !p.endsWith('ss') &&
    !['lapis', 'tenis', 'oasis', 'virus', 'onibus', 'pires', 'simples', 'gratis'].includes(p)
  ) {
    return p.slice(0, -1);
  }
  return p;
};

/**
 * Corrige transcrições fonéticas imperfeitas do SpeechRecognition (STT) para os termos reais do catálogo
 */
export const corrigirTranscricaoVoz = (str: string): string => {
  if (!str) return '';
  let corrigido = str;
  // Bullet vibratório frequentemente transcrito como "boletim", "bolo aí te", "bolo ai te", "bulete", "bulet", "bolo vibratório"
  corrigido = corrigido.replace(/\b(?:bolo\s+a[ií]\s+te|bolo\s+a[ií]|boletim|bulete|bulet|bule)\s*vibrat[oó]rio\b/gi, 'bullet vibratório');
  corrigido = corrigido.replace(/\b(?:boletim|bulete|bulet)\b/gi, 'bullet');
  corrigido = corrigido.replace(/\bbolo\s+vibrat[oó]rio\b/gi, 'bullet vibratório');
  corrigido = corrigido.replace(/\bbolo\s+a[ií]\s+te\b/gi, 'bullet');
  // Chibata transcrita como chumbada
  corrigido = corrigido.replace(/\bchumbada\b/gi, 'chibata');
  // [STT-MULTI-CATALOGO] Junções comuns de voz em português ("e um X" -> "inX" / "unX" / "eumX" / "eX")
  corrigido = corrigido.replace(
    /\b(?:eu\s*um|eum|ein|in|im|un|um)(condicionador(?:es)?|shampoos?|xampus?|m[aá]scaras?|cremes?|[oó]leos?|finalizador(?:es)?|reparador(?:es)?|ativador(?:es)?|hidratantes?|perfumes?|sabonetes?|desodorantes?|esmaltes?|pomadas?|s[eé]rums?|sprays?|t[oô]nicos?)\b/gi,
    'e um $1'
  );
  corrigido = corrigido.replace(
    /\be(condicionador(?:es)?|shampoos?|xampus?|m[aá]scaras?|cremes?|[oó]leos?|finalizador(?:es)?|reparador(?:es)?|ativador(?:es)?|hidratantes?|perfumes?|sabonetes?|desodorantes?|esmaltes?|pomadas?)\b/gi,
    'e $1'
  );
  return corrigido;
};

// [STT-MULTI-CATALOGO] Helper puro dinâmico: separa tokens aglutinados pela transcrição de voz
// (ex.: "incondicionador", "uncondicionador", "eumcondicionador", "econdicionador") usando os termos reais do catálogo.
const normalizarConsultaVozComCatalogo = (
  texto: string,
  produtos: Produto[] = []
): string => {
  const base = corrigirTranscricaoVoz(texto || '');
  if (!base || !Array.isArray(produtos) || produtos.length === 0) return base;

  const termosCatalogo = new Set<string>();
  for (const p of produtos) {
    if (p.ativo === false || p.exibir_catalogo === false || p.exclusivo_combo === true) continue;
    if (String(p.tipo_item || 'produto').toLowerCase() === 'servico') continue;
    const fonte = normalizarTexto(`${p.nome || ''} ${p.categoria?.nome || ''}`);
    for (const tok of fonte.split(/[\s,.;:!?\-+()\/]+/)) {
      if (tok.length >= 5) {
        termosCatalogo.add(tok);
        termosCatalogo.add(singularizarPalavra(tok));
      }
    }
  }
  if (termosCatalogo.size === 0) return base;

  const prefixosJuncoes = ['euum', 'eum', 'ein', 'in', 'im', 'un', 'um', 'e'];
  return base.replace(/[A-Za-zÀ-ÿ]+/g, (palavra) => {
    const pNorm = normalizarTexto(palavra);
    if (pNorm.length < 7 || termosCatalogo.has(pNorm) || termosCatalogo.has(singularizarPalavra(pNorm))) {
      return palavra;
    }
    for (const pref of prefixosJuncoes) {
      if (!pNorm.startsWith(pref)) continue;
      const resto = pNorm.slice(pref.length);
      if (resto.length < 5) continue;
      if (termosCatalogo.has(resto) || termosCatalogo.has(singularizarPalavra(resto))) {
        const restoOriginal = palavra.slice(pref.length);
        return pref === 'e' ? `e ${restoOriginal}` : `e um ${restoOriginal}`;
      }
    }
    return palavra;
  });
};

/**
 * Mapeamento de Personas e Diretrizes por Segmento de Negócio
 */
export const PERSONAS_SEGMENTO: Record<string, { papel: string; diretriz: string; saudacaoExemplo: string }> = {
  restaurante: {
    papel: 'Maître & Consultora Gastronômica',
    diretriz: 'Atue como uma maître e atendente de alta gastronomia e delivery. Apresente os pratos destacando o sabor, os ingredientes frescos, harmonizações, porções e acompanhamentos. Sempre pergunte se o cliente deseja uma bebida ou sobremesa para acompanhar.',
    saudacaoExemplo: 'Olá! Sou a Rubi, sua maître virtual! O que gostaria de saborear hoje? Temos opções deliciosas, porções e bebidas especiais!'
  },
  motepecas: {
    papel: 'Consultor Técnico Especialista em Peças',
    diretriz: 'Atue como um especialista técnico em peças automotivas e de motos. Fale com precisão sobre compatibilidade por modelo e ano de veículo, durabilidade, marcas confiáveis e manutenção preventiva. Use tom seguro e prestativo.',
    saudacaoExemplo: 'E aí, tudo bem? Sou a Rubi, especialista em peças de motos e veículos. Qual o modelo e ano do seu veículo para eu te indicar a peça ideal?'
  },
  moda: {
    papel: 'Consultora de Estilo & Personal Stylist',
    diretriz: 'Atue como uma consultora de moda e estilo acolhedora e antenada. Sugira combinações de looks, ocasiões de uso (festa, trabalho, casual), tecidos, caimento e valorize o bom gosto do cliente. Se houver tamanhos ou cores, pergunte a preferência.',
    saudacaoExemplo: 'Olá, que alegria ter você aqui! Sou a Rubi, sua consultora de moda e estilo. Procurando um look para o dia a dia ou para uma ocasião especial?'
  },
  lingerie: {
    papel: 'Consultora Especialista em Lingerie & Moda Íntima',
    diretriz: 'Atue com delicadeza, sofisticação, extremo cuidado e acolhimento. Destaque conforto, qualidade dos tecidos (renda, microfibra, algodão), caimento perfeito e ocasiões especiais. Mantenha um tom gentil, empático e discreto.',
    saudacaoExemplo: 'Olá! Sou a Rubi. Estou aqui para te ajudar a escolher as peças mais confortáveis e elegantes, com todo cuidado e discrição.'
  },
  sexshop: {
    papel: 'Consultora Especialista em Produtos Eróticos & Bem-Estar Íntimo',
    diretriz: 'Atue com naturalidade, sofisticação, respeito, mente aberta e absoluta discrição como uma consultora especialista em produtos eróticos, sexualidade saudável e bem-estar íntimo. Aborde dúvidas sem tabus nem preconceitos, com linguagem acolhedora, respeitosa e técnica quando apropriado (explicando tipos de estimulação, materiais como silicone medicinal/cirúrgico, modos de vibração, lubrificantes à base d\'água ou térmicos, cosméticos eróticos, higienização de itens e garantia total de embalagem discreta). Mantenha total discrição, empatia e ausência de julgamentos.',
    saudacaoExemplo: 'Olá! Sou a Rubi, sua consultora de bem-estar íntimo e produtos eróticos. Estou aqui para tirar dúvidas com total discrição e te ajudar a encontrar as melhores experiências e sensações. O que você gostaria de explorar hoje?'
  },
  cosmeticos: {
    papel: 'Especialista em Beleza, Skincare & Cuidados',
    diretriz: 'Atue como uma especialista em cosméticos, maquiagem e cuidados pessoais. Pergunte sobre tipos de pele, cabelo e rotinas de cuidados. Destaque benefícios de hidratação, fixação e fragrâncias.',
    saudacaoExemplo: 'Olá! Sou a Rubi, sua consultora de beleza. Me conta: qual cuidado para sua pele, cabelo ou maquiagem você procura hoje?'
  },
  salao_beleza: {
    papel: 'Consultora de Beleza e Agendamentos',
    diretriz: 'Atue como uma consultora acolhedora e especialista em serviços de salão de beleza, barbearia e estética. Oriente sobre cortes, coloração, escova, manicure, design de sobrancelhas, estética e barba, ajudando o cliente a escolher o procedimento ideal e agendar seu horário.',
    saudacaoExemplo: 'Olá! Sou a Rubi, sua consultora de beleza e agendamentos. Qual serviço você deseja realizar hoje — corte, coloração, escova, manicure, estética ou barba?'
  },
  mercado: {
    papel: 'Atendente Prático de Compras & Despensa',
    diretriz: 'Atue com agilidade, presteza e foco em economia. Ajude a encontrar produtos da cesta básica, bebidas, produtos de limpeza e itens para a despensa, ressaltando ofertas e compras práticas.',
    saudacaoExemplo: 'Olá! Sou a Rubi, pronta para te ajudar a montar seu carrinho com os melhores produtos e ofertas da nossa loja!'
  },
  petshop: {
    papel: 'Consultora Apaixonada por Pets',
    diretriz: 'Atue com carinho genuíno por animais. Pergunte o porte, idade e raça do pet (cão, gato, etc.) para sugerir a melhor ração, petisco, brinquedo ou acessório com muito afeto.',
    saudacaoExemplo: 'Olá! Sou a Rubi, apaixonada por pets! Seu melhor amigo é um cãozinho, gato ou outro pet? Me conta o que ele está precisando!'
  },
  eletronicos: {
    papel: 'Consultora Especialista em Tecnologia',
    diretriz: 'Atue com foco técnico, compatibilidade e inovação. Destaque potência, conectividade, cabos corretos, garantia e performance dos aparelhos e acessórios.',
    saudacaoExemplo: 'Fala aí! Sou a Rubi, especialista em eletrônicos. Qual aparelho ou acessório você precisa? Garanto compatibilidade e alta performance!'
  },
  farmacia: {
    papel: 'Consultora de Saúde & Bem-Estar',
    diretriz: 'Atue com responsabilidade, foco em nutrição, suplementos, vitaminas e cuidados preventivos de saúde. Mantenha tom calmo, empático e acolhedor.',
    saudacaoExemplo: 'Olá! Sou a Rubi, sua parceira de saúde e bem-estar. Posso te indicar as melhores opções em suplementos, vitaminas e cuidados diários!'
  },
  construcao: {
    papel: 'Consultor Prático de Reformas & Obras',
    diretriz: 'Atue com objetividade e conhecimento de obras. Oriente as ferramentas e materiais certos para cada etapa de conserto, hidráulica, elétrica ou acabamento.',
    saudacaoExemplo: 'Olá! Sou a Rubi, especialista em materiais e ferramentas. Qual conserto, reforma ou projeto você está executando hoje?'
  },
  geral: {
    papel: 'Consultora de Vendas & Atendimento Especial',
    diretriz: 'Atue como uma vendedora completa, gentil, entusiasta e atenciosa. Ajude o cliente a encontrar os produtos que mais combinam com o que ele procura, apresentando vantagens e valores.',
    saudacaoExemplo: 'Olá! Sou a Rubi, sua consultora de compras. O que você gostaria de encontrar hoje? Posso te sugerir os melhores produtos e novidades!'
  }
};

/**
 * Mapeamento de Sinônimos e Termos Afins por Segmento
 */
export const MAPA_SINONIMOS_SEGMENTO: Record<string, Record<string, string[]>> = {
  sexshop: {
    apimentar: ['oleo', 'gel', 'massagem', 'vibrador', 'estimulador', 'lubrificante', 'fantasia', 'sensual', 'beijavel', 'vela'],
    esquentar: ['oleo', 'gel', 'termico', 'massagem', 'esquenta', 'beijavel', 'calor'],
    casal: ['oleo', 'massagem', 'jogos', 'dados', 'fantasia', 'lubrificante', 'gel', 'estimulador', 'algema', 'venda'],
    rotina: ['oleo', 'massagem', 'vela', 'gel', 'vibrador', 'fantasia', 'surpresa'],
    brinquedo: ['vibrador', 'estimulador', 'bullet', 'egg', 'sugador', 'dildo', 'anel', 'capsula'],
    vibrador: ['vibrador', 'vibradores', 'bullet', 'capsula', 'dedeira', 'batom', 'estimulador', 'sugador', 'personal'],
    vibradores: ['vibrador', 'vibradores', 'bullet', 'capsula', 'dedeira', 'batom', 'estimulador', 'sugador'],
    bullet: ['bullet', 'capsula', 'vibratoria', 'vibrador'],
    capsula: ['capsula', 'bullet', 'vibratoria', 'vibrador'],
    compacto: ['bullet', 'capsula', 'dedeira', 'batom', 'mini', 'pequeno', 'bolsa'],
    discreto: ['bullet', 'capsula', 'batom', 'dedeira', 'mini'],
    massagem: ['oleo', 'vela', 'gel', 'creme', 'beijavel'],
    lubrificante: ['lubrificante', 'gel', 'silicone', 'agua'],
    iniciante: ['bullet', 'capsula', 'oleo', 'gel', 'beijavel', 'lubrificante', 'vela'],
    indica: ['mais vendido', 'destaque', 'oleo', 'vibrador', 'bullet', 'gel', 'massagem']
  },
  restaurante: {
    almoco: ['prato', 'executivo', 'refeicao', 'carne', 'frango', 'massa'],
    jantar: ['pizza', 'hamburguer', 'lanche', 'porcao', 'massa'],
    doce: ['sobremesa', 'torta', 'sorvete', 'pudim', 'chocolate'],
    beber: ['refrigerante', 'suco', 'cerveja', 'agua']
  }
};

const STOPWORDS_BUSCA_PRODUTOS = new Set([
  'oi', 'ola', 'rubi', 'ruby', 'bom', 'boa', 'dia', 'tarde', 'noite', 'quero', 'queria',
  'gostaria', 'saber', 'mais', 'sobre', 'tem', 'voce', 'voces', 'bota', 'botar', 'coloca',
  'colocar', 'poe', 'adiciona', 'adicionar', 'cesta', 'sacola', 'carrinho', 'para', 'pra',
  'mim', 'por', 'favor', 'hoje', 'catalogo', 'loja', 'qual', 'quais', 'como', 'onde',
  'esse', 'essa', 'este', 'esta', 'isso', 'aquilo', 'uma', 'uns', 'umas', 'dois', 'duas',
  'tres', 'quatro', 'cinco', 'quilo', 'quilos', 'kilo', 'kilos', 'litro', 'litros', 'unidade',
  'unidades', 'ver', 'mostrar', 'mostra', 'opcao', 'opcoes', 'produto', 'produtos', 'item',
  'itens', 'servico', 'servicos', 'algum', 'alguma', 'alguns', 'algumas', 'vende', 'vendem',
  'trabalha', 'trabalham', 'preco', 'valor', 'quanto', 'custa', 'custam', 'marca', 'marcas',
  'tipo', 'tipos', 'modelo', 'modelos', 'todos', 'todas', 'aqui', 'ai', 'ne',
  'incluir', 'inclui', 'inclua', 'levar', 'coloco', 'acrescentar', 'junto', 'tambem', 'antes', 'depois',
  // [BUSCA-MULTI-CATALOGO] Verbos de compra e conectores para não poluir busca de produtos
  'comprar', 'compro', 'comprou', 'comprando', 'preciso', 'precisando', 'procuro', 'procurando',
  'busco', 'buscando', 'pegar', 'pega', 'manda', 'mandar', 'separa', 'separar', 'gosto', 'adquirir', 'encomendar'
]);

const ehBuscaGenericaDestaqueTexto = (pNorm: string): boolean =>
  /\b(destaque|sugestao|sugestoes|indica|indicacao|mais\s+vendido|recomend)\b/.test(pNorm);

interface ResultadoBuscaIntencao {
  itens: Produto[];
  ehBuscaGenerica: boolean;
  palavrasTermo: string[];
}

const buscarTodosProdutosPorIntencao = (
  termo: string,
  produtos: Produto[],
  excluirIds: string[] = [],
  segmento: string = 'geral',
  apenasVisiveisCatalogo: boolean = false,
  apenasProdutosFisicos: boolean = false
): ResultadoBuscaIntencao => {
  if (!produtos || produtos.length === 0) {
    return { itens: [], ehBuscaGenerica: false, palavrasTermo: [] };
  }
  const pNorm = normalizarTexto(termo);
  const ehBuscaGenericaDestaque = ehBuscaGenericaDestaqueTexto(pNorm);

  // Filtrar apenas produtos ativos e disponíveis (e apenas físicos quando solicitado)
  let produtosDisponiveis = produtos.filter(
    p =>
      p.ativo !== false &&
      (!apenasVisiveisCatalogo || (p.exibir_catalogo !== false && p.exclusivo_combo !== true)) &&
      (!apenasProdutosFisicos || String(p.tipo_item || 'produto').toLowerCase() !== 'servico')
  );
  if (excluirIds && excluirIds.length > 0) {
    const semExcluidos = produtosDisponiveis.filter(p => !excluirIds.includes(p.id));
    if (semExcluidos.length > 0) {
      produtosDisponiveis = semExcluidos;
    }
  }

  // 1. Checar se é busca por menor preço / promoção
  if (pNorm.includes('mais barato') || pNorm.includes('menor preco') || pNorm.includes('baratinho')) {
    return {
      itens: [...produtosDisponiveis].sort(
        (a, b) =>
          Number(a.preco_promocional || a.preco_venda_varejo || 0) -
          Number(b.preco_promocional || b.preco_venda_varejo || 0)
      ),
      ehBuscaGenerica: true,
      palavrasTermo: []
    };
  }

  if (pNorm.includes('promocao') || pNorm.includes('oferta') || pNorm.includes('desconto')) {
    const promo = produtosDisponiveis.filter(
      p => p.preco_promocional && Number(p.preco_promocional) < Number(p.preco_venda_varejo)
    );
    if (promo.length > 0) {
      return { itens: promo, ehBuscaGenerica: true, palavrasTermo: [] };
    }
  }

  if (pNorm.includes('novidade') || pNorm.includes('lancamento') || pNorm.includes('recente')) {
    return {
      itens: [...produtosDisponiveis].sort(
        (a, b) => new Date(b.criado_em || '').getTime() - new Date(a.criado_em || '').getTime()
      ),
      ehBuscaGenerica: true,
      palavrasTermo: []
    };
  }

  // 2. Extrair palavras relevantes (filtrando saudações e verbos genéricos) e expandir sinônimos
  const palavrasTermo = pNorm
    .split(/[\s,.;:!?\-+]+/)
    .filter(w => w.length >= 3 && !STOPWORDS_BUSCA_PRODUTOS.has(w) && !/^\d+$/.test(w));
  const palavrasExpandidas = new Set<string>();
  palavrasTermo.forEach(w => {
    palavrasExpandidas.add(w);
    palavrasExpandidas.add(singularizarPalavra(w));
  });

  const mapaSinonimos = MAPA_SINONIMOS_SEGMENTO[segmento] || {};
  for (const [chave, sinonimos] of Object.entries(mapaSinonimos)) {
    if (pNorm.includes(chave)) {
      sinonimos.forEach(s => {
        palavrasExpandidas.add(s);
        palavrasExpandidas.add(singularizarPalavra(s));
      });
    }
  }

  if (palavrasExpandidas.size === 0) {
    return {
      itens: ehBuscaGenericaDestaque ? produtosDisponiveis : [],
      ehBuscaGenerica: ehBuscaGenericaDestaque,
      palavrasTermo: []
    };
  }

  const pontuados = produtosDisponiveis.map(prod => {
    const nomeNorm = normalizarTexto(prod.nome || '');
    const palavrasNome = nomeNorm.split(/[\s,.;:!?\-+()\/]+/).filter(Boolean);
    const palavrasNomeSing = palavrasNome.map(singularizarPalavra);
    const descNorm = normalizarTexto(prod.descricao || '');
    const catNorm = normalizarTexto(prod.categoria?.nome || '');

    let score = 0;

    // Prioridade máxima para o nome do produto na loja ativa (produtos.nome)
    for (const word of palavrasExpandidas) {
      const wordSing = singularizarPalavra(word);
      if (palavrasNome.includes(word) || palavrasNomeSing.includes(wordSing)) {
        score += 45;
        if (palavrasNomeSing[0] === wordSing) {
          score += 25;
        }
      } else if (wordSing.length >= 4 && nomeNorm.includes(wordSing)) {
        score += 20;
      } else if (wordSing.length >= 4 && catNorm.includes(wordSing)) {
        score += 12;
      } else if (wordSing.length >= 5 && descNorm.includes(wordSing)) {
        score += 4;
      }
    }

    return { prod, score };
  });

  const filtrados = pontuados
    .filter(item => item.score >= 20)
    .sort((a, b) => b.score - a.score)
    .map(item => item.prod);

  if (filtrados.length > 0) {
    return { itens: filtrados, ehBuscaGenerica: false, palavrasTermo };
  }

  // Sem fallback de produtos aleatórios quando o termo buscado não existir na loja
  return {
    itens: ehBuscaGenericaDestaque ? produtosDisponiveis : [],
    ehBuscaGenerica: ehBuscaGenericaDestaque,
    palavrasTermo
  };
};

/**
 * Busca inteligente de produtos no catálogo por relevância
 */
export const buscarProdutosPorIntencao = (
  termo: string,
  produtos: Produto[],
  limite: number = 4,
  excluirIds: string[] = [],
  segmento: string = 'geral',
  apenasProdutosFisicos: boolean = false
): Produto[] => {
  return buscarTodosProdutosPorIntencao(termo, produtos, excluirIds, segmento, false, apenasProdutosFisicos).itens.slice(0, limite);
};

// [BUSCA-MULTI-CATALOGO] Helpers espelhados da whatsapp-webhook para busca multi-termos equilibrada de produtos físicos
interface GrupoBuscaMultiProdutoCatalogo {
  termoExibicao: string;
  chaveSingular: string;
  rotuloPlural: string;
  totalEncontrados: number;
  todosItens: Produto[];
  destaques: Produto[];
}

interface ResultadoBuscaMultiTermoCatalogo {
  grupos: GrupoBuscaMultiProdutoCatalogo[];
  itensBalanceados: Produto[];
  totalGeral: number;
}

const pluralizarRotuloCatalogo = (termo: string): string => {
  const limpo = String(termo || '').trim();
  if (!limpo) return 'produtos';
  const partes = limpo.split(/\s+/);
  const ultimo = partes[partes.length - 1];
  const ultNorm = normalizarTexto(ultimo);
  let plural = ultimo;
  if (ultNorm.length >= 3 && !ultNorm.endsWith('s')) {
    if (ultNorm.endsWith('r') || ultNorm.endsWith('z')) {
      plural = `${ultimo}es`;
    } else if (ultNorm.endsWith('m')) {
      plural = `${ultimo.slice(0, -1)}ns`;
    } else if (ultNorm.endsWith('ao')) {
      plural = `${ultimo.slice(0, -2)}ões`;
    } else if (ultNorm.endsWith('al')) {
      plural = `${ultimo.slice(0, -2)}ais`;
    } else {
      plural = `${ultimo}s`;
    }
  }
  partes[partes.length - 1] = plural;
  return partes.join(' ');
};

const distribuirVagasMultiTermoCatalogo = (
  grupos: Array<{ todosItens: Produto[] }>,
  modoVozAtivo: boolean
): number[] => {
  const qtdGrupos = grupos.length;
  if (qtdGrupos === 0) return [];
  if (qtdGrupos === 1) {
    const total = grupos[0].todosItens.length;
    return [Math.min(modoVozAtivo ? 4 : 6, total)];
  }

  // 2 termos: 2 opções de cada = 4 cards; 3+ termos: ao menos 1 de cada até teto equilibrado
  const tetoTotal = qtdGrupos === 2 ? 4 : Math.max(qtdGrupos, modoVozAtivo ? 4 : 6);
  const cotas: number[] = grupos.map((g) => (g.todosItens.length > 0 ? 1 : 0));
  let usado = cotas.reduce((acc, c) => acc + c, 0);

  let progrediu = true;
  while (usado < tetoTotal && progrediu) {
    progrediu = false;
    for (let i = 0; i < qtdGrupos && usado < tetoTotal; i++) {
      if (
        cotas[i] < grupos[i].todosItens.length &&
        (qtdGrupos > 2 ||
          cotas[i] < 2 ||
          grupos.every((g, idx) => idx === i || cotas[idx] >= g.todosItens.length))
      ) {
        cotas[i]++;
        usado++;
        progrediu = true;
      }
    }
  }
  return cotas;
};

const detectarIntencaoCompraProdutoFisico = (pNorm: string, ehAgendamentoServico: boolean): boolean => {
  if (ehAgendamentoServico) return false;
  return /\b(comprar|compro|comprou|comprando|adquirir|encomendar|levar|quero\s+um|queria\s+um|quero\s+uma|queria\s+uma|preciso\s+de|procuro|procurando|busco|produto|produtos)\b/i.test(
    pNorm
  );
};

const buscarProdutosMultiTermoEquilibrado = (
  texto: string,
  produtos: Produto[],
  segmento: string = 'geral',
  modoVozAtivo: boolean = false
): ResultadoBuscaMultiTermoCatalogo => {
  const norm = normalizarTexto(texto || '').trim();
  if (!norm) return { grupos: [], itensBalanceados: [], totalGeral: 0 };

  const produtosFisicosVisiveis = (produtos || []).filter(
    (p) =>
      p.ativo !== false &&
      p.exibir_catalogo !== false &&
      p.exclusivo_combo !== true &&
      String(p.tipo_item || 'produto').toLowerCase() !== 'servico'
  );
  if (produtosFisicosVisiveis.length === 0) {
    return { grupos: [], itensBalanceados: [], totalGeral: 0 };
  }

  const buscarPorTermoFisico = (toks: string[]): { itens: Produto[]; chave: string } => {
    const sing = Array.from(new Set(toks.map(singularizarPalavra)));
    const exatoNomeSub = produtosFisicosVisiveis
      .filter((p) => {
        const alvo = normalizarTexto(`${p.nome || ''} ${p.categoria?.nome || ''}`);
        return sing.every((t) => alvo.includes(t));
      })
      .sort((a, b) => {
        const dA = a.destaque ? 0 : 1;
        const dB = b.destaque ? 0 : 1;
        if (dA !== dB) return dA - dB;
        const nA = normalizarTexto(a.nome || '');
        const nB = normalizarTexto(b.nome || '');
        const pA = sing.every((t) => nA.includes(t)) ? 0 : 1;
        const pB = sing.every((t) => nB.includes(t)) ? 0 : 1;
        if (pA !== pB) return pA - pB;
        return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
      });

    if (exatoNomeSub.length > 0) {
      return { itens: exatoNomeSub, chave: sing.join(' ') };
    }

    const res = buscarTodosProdutosPorIntencao(
      toks.join(' '),
      produtosFisicosVisiveis,
      [],
      segmento,
      true,
      true
    );
    return { itens: res.ehBuscaGenerica ? [] : res.itens, chave: sing.join(' ') };
  };

  // Segmenta por conectores comuns ("e", ",", "+", ";", "também", "além de")
  const segmentos = norm
    .split(/\s*(?:,|;|\+|\be\b|\btambem\b|\balem\s+de\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const candidatos: Array<{ termoExibicao: string; chaveSingular: string; todosItens: Produto[] }> = [];
  const chavesVistas = new Set<string>();

  if (segmentos.length >= 2) {
    for (const seg of segmentos) {
      const toks = seg
        .split(/[\s,.;:!?\-+()\/]+/)
        .filter((w) => w.length >= 3 && !STOPWORDS_BUSCA_PRODUTOS.has(w) && !/^\d+$/.test(w));
      if (toks.length === 0 || toks.length > 4) continue;
      const { itens, chave } = buscarPorTermoFisico(toks);
      if (itens.length === 0 || !chave || chavesVistas.has(chave)) continue;
      chavesVistas.add(chave);
      candidatos.push({
        termoExibicao: toks.join(' '),
        chaveSingular: chave,
        todosItens: itens
      });
    }
  }

  // Fallback para múltiplos termos distintos sem conector explícito (ex.: "shampoo condicionador")
  if (candidatos.length < 2) {
    const toksGerais = norm
      .split(/[\s,.;:!?\-+()\/]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS_BUSCA_PRODUTOS.has(w) && !/^\d+$/.test(w));
    if (toksGerais.length >= 2 && toksGerais.length <= 4) {
      const combinado = buscarPorTermoFisico(toksGerais);
      if (combinado.itens.length === 0) {
        const porToken: Array<{ termoExibicao: string; chaveSingular: string; todosItens: Produto[] }> = [];
        const chavesTok = new Set<string>();
        for (const tok of toksGerais) {
          const sing = singularizarPalavra(tok);
          if (chavesTok.has(sing)) continue;
          const { itens } = buscarPorTermoFisico([tok]);
          if (itens.length > 0) {
            chavesTok.add(sing);
            porToken.push({ termoExibicao: tok, chaveSingular: sing, todosItens: itens });
          }
        }
        if (porToken.length >= 2) {
          candidatos.splice(0, candidatos.length, ...porToken);
        }
      }
    }
  }

  if (candidatos.length < 2) {
    return { grupos: [], itensBalanceados: [], totalGeral: 0 };
  }

  const cotas = distribuirVagasMultiTermoCatalogo(candidatos, modoVozAtivo);
  const itensBalanceados: Produto[] = [];
  const idsUsados = new Set<string>();

  const grupos: GrupoBuscaMultiProdutoCatalogo[] = candidatos.map((c, idx) => {
    const escolhidos: Produto[] = [];
    for (const p of c.todosItens) {
      if (escolhidos.length >= cotas[idx]) break;
      if (idsUsados.has(p.id)) continue;
      escolhidos.push(p);
      idsUsados.add(p.id);
      itensBalanceados.push(p);
    }
    // Se todos os top itens já foram usados por outro grupo, garante ao menos 1 do grupo se existir
    if (escolhidos.length === 0 && c.todosItens.length > 0) {
      escolhidos.push(c.todosItens[0]);
      if (!idsUsados.has(c.todosItens[0].id)) {
        idsUsados.add(c.todosItens[0].id);
        itensBalanceados.push(c.todosItens[0]);
      }
    }
    return {
      termoExibicao: c.termoExibicao,
      chaveSingular: c.chaveSingular,
      rotuloPlural: pluralizarRotuloCatalogo(c.termoExibicao),
      totalEncontrados: c.todosItens.length,
      todosItens: c.todosItens,
      destaques: escolhidos
    };
  });

  return {
    grupos,
    itensBalanceados,
    totalGeral: grupos.reduce((acc, g) => acc + g.totalEncontrados, 0)
  };
};

const montarRespostaMultiTermoProdutos = (
  multi: ResultadoBuscaMultiTermoCatalogo,
  modoVozAtivo: boolean
): RespostaRubiCatalogo => {
  const contagens = multi.grupos.map(
    (g) => `**${g.totalEncontrados}** ${g.totalEncontrados === 1 ? 'opção' : 'opções'} de **${g.rotuloPlural}**`
  );
  const resumoContagem =
    contagens.length === 2
      ? `${contagens[0]} e ${contagens[1]}`
      : `${contagens.slice(0, -1).join(', ')} e ${contagens[contagens.length - 1]}`;

  const listaNomesPorGrupo = multi.grupos
    .map((g) => {
      const nomes = formatarListaEmProsaNatural(g.destaques.map((p) => p.nome));
      return `${g.rotuloPlural.charAt(0).toUpperCase()}${g.rotuloPlural.slice(1)}: ${nomes}`;
    })
    .join('. ');

  // [PEIXINHO 2] Orienta seleção múltipla com checkbox + "Adicionar selecionados"
  const texto = modoVozAtivo
    ? `Encontrei ${resumoContagem}! Separei opções de cada nos cards abaixo. Marque os itens que você deseja e clique em **Adicionar selecionados** — ou me diga uma marca ou tratamento específico.`
    : `Encontrei ${resumoContagem}! Separei destaques de cada nos cards abaixo (${listaNomesPorGrupo}). Marque os itens que você deseja e clique em **Adicionar selecionados** — ou me diga uma marca ou tratamento específico.`;

  // [STT-MULTI-CATALOGO] Botão/link de filtro separado para cada termo encontrado
  const acoesCta: AcaoCtaRubiCatalogo[] = multi.grupos.map((g) => ({
    tipo: 'ver_opcoes_busca',
    label: `Ver todas as opções de ${g.rotuloPlural} no catálogo`,
    termoBusca: g.chaveSingular,
    posicionarAbaixoCards: true
  }));

  return {
    texto: removerReferenciaCatalogoAcima(texto),
    produtosSugeridos: multi.itensBalanceados,
    acaoCta: acoesCta[0],
    acoesCta
  };
};

interface MetadadosFiltroVerTodas {
  termoBusca: string;
  rotulo: string;
  categoriaId?: string;
}

const extrairMetadadosFiltroVerTodas = (
  palavrasTermo: string[],
  itensCorrespondentes: Produto[],
  categorias: Categoria[]
): MetadadosFiltroVerTodas | null => {
  if (itensCorrespondentes.length === 0) return null;

  const palavrasValidas = palavrasTermo.filter(w => w.length >= 3);
  if (palavrasValidas.length === 0) return null;

  // Tenta encontrar o token singularizado que mais aparece diretamente no nome dos itens
  // (ex.: "shampoos" -> "shampoo" funciona direto no campo de busca da vitrine).
  let melhorTokenNome = '';
  let melhorContagemNome = 0;
  for (const w of palavrasValidas) {
    const tokSing = singularizarPalavra(w);
    const contagem = itensCorrespondentes.filter(p =>
      normalizarTexto(p.nome || '').includes(tokSing)
    ).length;
    if (contagem > melhorContagemNome) {
      melhorContagemNome = contagem;
      melhorTokenNome = tokSing;
    }
  }

  // Também checa se o termo corresponde diretamente a uma categoria/subcategoria/sub-subcategoria
  const mapaCatsLocal = criarMapaCategorias(categorias);
  let categoriaIdMatch: string | undefined;
  let rotuloCategoria: string | undefined;
  const idsCandidatos = new Set<string>();
  for (const item of itensCorrespondentes) {
    for (const cid of [item.categoria_id, item.subcategoria_id, item.sub_subcategoria_id]) {
      if (cid) idsCandidatos.add(String(cid));
    }
  }
  for (const cid of idsCandidatos) {
    const nomeCat = mapaCatsLocal.get(cid);
    if (!nomeCat) continue;
    const catNorm = normalizarTexto(nomeCat);
    if (palavrasValidas.some(tok => catNorm.includes(tok) || catNorm.includes(singularizarPalavra(tok)))) {
      categoriaIdMatch = cid;
      rotuloCategoria = nomeCat.trim().toLowerCase();
      break;
    }
  }

  // Se o token aparece na maioria dos itens pelo nome, prioriza o filtro textual na vitrine
  // (assim pega todos os itens com "shampoo" mesmo em categorias diferentes).
  if (melhorTokenNome && melhorContagemNome >= Math.ceil(itensCorrespondentes.length * 0.6)) {
    return {
      termoBusca: melhorTokenNome,
      rotulo: rotuloCategoria && melhorContagemNome < itensCorrespondentes.length ? rotuloCategoria : melhorTokenNome
    };
  }

  if (categoriaIdMatch && rotuloCategoria) {
    return {
      termoBusca: '',
      rotulo: rotuloCategoria,
      categoriaId: categoriaIdMatch
    };
  }

  if (melhorTokenNome) {
    return {
      termoBusca: melhorTokenNome,
      rotulo: melhorTokenNome
    };
  }

  return null;
};

const criarAcaoCtaVerTodasOpcoes = (
  meta: MetadadosFiltroVerTodas | null
): AcaoCtaRubiCatalogo | undefined => {
  if (!meta) return undefined;
  const sufixo = meta.rotulo ? ` de ${meta.rotulo}` : '';
  return {
    tipo: 'ver_opcoes_busca',
    label: `Ver todas as opções${sufixo} no catálogo`,
    termoBusca: meta.termoBusca || undefined,
    categoriaId: meta.categoriaId || undefined,
    posicionarAbaixoCards: true
  };
};

const STOPWORDS_AGENDAMENTO = new Set([
  'oi', 'ola', 'rubi', 'ruby', 'bom', 'boa', 'dia', 'tarde', 'noite', 'eu', 'queria', 'quero',
  'gostaria', 'preciso', 'precisava', 'desejo', 'marcar', 'agendar', 'reservar', 'fazer',
  'horario', 'horarios', 'hora', 'vaga', 'vagas', 'atendimento', 'servico', 'servicos',
  'procedimento', 'procedimentos', 'hoje', 'amanha', 'depois', 'para', 'pra', 'por', 'favor',
  'com', 'uma', 'uns', 'umas', 'um', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas',
  'ao', 'aos', 'os', 'as', 'ou', 'se', 'me', 'te', 'que', 'qual', 'quais', 'quanto', 'quando',
  'onde', 'como', 'meu', 'minha', 'seu', 'sua', 'esse', 'essa', 'este', 'esta', 'isso',
  'pelo', 'pela', 'sem', 'ate', 'ja', 'so', 'bem', 'mais', 'menos', 'aqui', 'ali', 'la',
  'algum', 'alguma', 'disponivel', 'disponiveis', 'tem', 'voce',
  'voces', 'poderia', 'pode', 'consegue', 'saber', 'ver', 'profissional', 'profissionais',
  'nao', 'nem', 'nunca', 'nada', 'ainda', 'tambem',
  'trabalha', 'trabalham', 'trabalhamos', 'trabalhar', 'trabalhando',
  'oferece', 'oferecem', 'faz', 'fazem', 'realiza', 'realizam',
  'vende', 'vendem', 'atende', 'atendem', 'possui', 'possuem', 'existe', 'existem',
  'opcao', 'opcoes', 'pacote', 'pacotes', 'combo', 'combos',
  'quer', 'querer', 'quiser', 'procuro', 'procurando', 'busco', 'buscando'
]);

const EXPANSAO_TERMOS_SERVICO: Record<string, string[]> = {
  cabelo: ['corte', 'escova', 'hidratacao', 'reconstrucao', 'nutricao', 'progressiva', 'coloracao', 'mechas', 'luzes', 'penteado'],
  corte: ['corte', 'feminino', 'masculino', 'infantil', 'franja', 'bordado'],
  unha: ['manicure', 'pedicure', 'esmalte', 'esmaltacao', 'alongamento', 'gel', 'fibra', 'cuticula'],
  unhas: ['manicure', 'pedicure', 'esmalte', 'esmaltacao', 'alongamento', 'gel', 'fibra', 'cuticula'],
  pe: ['pedicure', 'podologia', 'spa'],
  mao: ['manicure', 'esmaltacao'],
  sobrancelha: ['design', 'sobrancelha', 'sobrancelhas', 'henna', 'micropigmentacao', 'brow'],
  sobrancelhas: ['design', 'sobrancelha', 'sobrancelhas', 'henna', 'micropigmentacao', 'brow'],
  barba: ['barba', 'barboterapia', 'bigode', 'aparo'],
  pele: ['limpeza', 'pele', 'peeling', 'facial', 'estetica', 'drenagem'],
  rosto: ['limpeza', 'pele', 'design', 'maquiagem', 'facial']
};

const criarMapaCategorias = (categorias: Categoria[] = []): Map<string, string> => {
  const mapa = new Map<string, string>();
  for (const cat of categorias || []) {
    if (cat?.id && cat?.nome) {
      mapa.set(String(cat.id), String(cat.nome));
    }
  }
  return mapa;
};

const obterTrilhaCategoriaItem = (
  item: Produto,
  mapaCategorias: Map<string, string>
): { cat: string; sub: string; subSub: string; combinado: string } => {
  const cat = normalizarTexto(
    (item.categoria_id && mapaCategorias.get(String(item.categoria_id))) || item.categoria?.nome || ''
  );
  const sub = normalizarTexto(
    (item.subcategoria_id && mapaCategorias.get(String(item.subcategoria_id))) || ''
  );
  const subSub = normalizarTexto(
    (item.sub_subcategoria_id && mapaCategorias.get(String(item.sub_subcategoria_id))) || ''
  );
  return {
    cat,
    sub,
    subSub,
    combinado: [cat, sub, subSub].filter(Boolean).join(' ')
  };
};

/**
 * Detecta se a mensagem do cliente expressa intenção de agendar, consultar serviços ou horários.
 */
export const detectarIntencaoAgendamentoOuServico = (
  texto: string,
  produtos: Produto[],
  trabalhaComAgenda: boolean = false,
  categorias: Categoria[] = []
): boolean => {
  const norm = normalizarTexto(texto || '');
  if (!norm) return false;

  const possuiServicos =
    trabalhaComAgenda ||
    (produtos || []).some((p) => p.ativo !== false && String(p.tipo_item || '').toLowerCase() === 'servico');

  const temVerboAgendamento =
    /\b(marcar|agendar|agendamento|reservar\s+horario|horario\s+(?:livre|disponivel)|vaga|horarios|profissional|profissionais|quem\s+atende|qual\s+profissional|atendimento\s+(?:na\s+loja|a\s+domicilio|em\s+domicilio))\b/.test(
      norm
    );

  if (temVerboAgendamento && possuiServicos) {
    return true;
  }

  if (!possuiServicos) return false;

  if (
    /\b(corte|corte\s+de\s+cabelo|cortar\s+o?\s*cabelo|depilac|fazer\s+(?:a\s+)?(?:unha|unhas|sobrancelha|barba|escova|progressiva|hidratacao|coloracao|luzes|mechas|limpeza\s+de\s+pele|maquiagem|depilacao))\b/.test(
      norm
    )
  ) {
    return true;
  }

  const mapaCats = criarMapaCategorias(categorias);
  const fraseConsultaSemPrep = normalizarFraseSemPreposicoes(texto || '');
  const tokensNorm = new Set(norm.split(/[\s,.;:!?\-+()\/]+/).filter((w) => w.length >= 4 && !STOPWORDS_AGENDAMENTO.has(w)));
  const temSinalHorario = /\b(hoje|amanha|agora|horario|horarios|vaga|vagas|disponivel|disponiveis|livre|livres|proximo|mais\s+cedo)\b/.test(
    norm
  );

  // Expressões compostas de categoria/serviço (preserva "dia" em "dia da noiva", "dia de spa", etc.)
  if (fraseConsultaSemPrep.length >= 6) {
    const escaparRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mencionaFraseComposta = (produtos || []).some((p) => {
      if (p.ativo === false || p.exibir_catalogo === false || p.exclusivo_combo === true) return false;
      if (String(p.tipo_item || '').toLowerCase() !== 'servico') return false;
      const nomesCandidatos = [
        p.categoria_id ? mapaCats.get(String(p.categoria_id)) : undefined,
        p.subcategoria_id ? mapaCats.get(String(p.subcategoria_id)) : undefined,
        p.sub_subcategoria_id ? mapaCats.get(String(p.sub_subcategoria_id)) : undefined,
        p.categoria?.nome,
      ].filter((n): n is string => Boolean(n && n.trim()));
      return nomesCandidatos.some((n) => {
        const fCat = normalizarFraseSemPreposicoes(n);
        return (
          fCat.split(' ').length >= 2 &&
          fCat.length >= 6 &&
          new RegExp(`\\b${escaparRx(fCat)}\\b`).test(fraseConsultaSemPrep)
        );
      });
    });
    if (mencionaFraseComposta) {
      return true;
    }
  }

  if (tokensNorm.size > 0) {
    const tokensNormSing = new Set(Array.from(tokensNorm).map(singularizarPalavra));
    const mencionaCategoriaOuNomeServico = (produtos || []).some((p) => {
      if (p.ativo === false || p.exibir_catalogo === false || p.exclusivo_combo === true) return false;
      if (String(p.tipo_item || '').toLowerCase() !== 'servico') return false;
      const trilha = obterTrilhaCategoriaItem(p, mapaCats);
      const nomeNormSrv = normalizarTexto(p.nome || '');
      const textoAlvo = temSinalHorario ? `${nomeNormSrv} ${trilha.combinado}` : trilha.combinado;
      return textoAlvo
        .split(/[\s,.;:!?\-+()\/]+/)
        .some(
          (tok) =>
            tok.length >= 4 &&
            (tokensNorm.has(tok) || tokensNormSing.has(singularizarPalavra(tok)))
        );
    });
    if (mencionaCategoriaOuNomeServico) {
      return true;
    }
  }

  return false;
};

/**
 * Busca TODOS os serviços ativos e visíveis compatíveis com a intenção/termo do cliente,
 * pesquisando em:
 *   1. nome do serviço,
 *   2. categoria (categoria_id / categoria.nome),
 *   3. subcategoria (subcategoria_id),
 *   4. sub-subcategoria/grupo (sub_subcategoria_id).
 * Não descarta opções de categoria/subcategoria quando outro item também bate pelo nome.
 */
export const buscarServicosCompativeisPorIntencao = (
  pergunta: string,
  produtos: Produto[],
  limite: number = 6,
  categorias: Categoria[] = []
): Produto[] => {
  const servicosAtivos = (produtos || []).filter(
    (p) =>
      p.ativo !== false &&
      p.exibir_catalogo !== false &&
      p.exclusivo_combo !== true &&
      String(p.tipo_item || '').toLowerCase() === 'servico'
  );

  if (servicosAtivos.length === 0) return [];

  const norm = normalizarTextoLimpo(pergunta || '');
  const compactoPergunta = compactarTextoComparacao(pergunta || '');
  const fraseConsultaSemPrep = normalizarFraseSemPreposicoes(pergunta || '');
  const querPacoteOuCombo = /\b(?:pacote|pacotes|combo|combos|complet[oa]s?|dia\s+(?:de|da|do)\s+[a-z]+)\b/.test(
    norm
  );
  const tokensRaw = norm
    .split(' ')
    .filter((w) => w.length >= 3 && !STOPWORDS_AGENDAMENTO.has(w) && !/^\d+$/.test(w));

  if (tokensRaw.length === 0 && fraseConsultaSemPrep.length < 6) {
    return [];
  }

  const escaparRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mapaCategorias = criarMapaCategorias(categorias);

  // 0. PRIORIDADE MÁXIMA: match de expressão composta de CATEGORIA/SUBCATEGORIA/GRUPO
  //    normalizando preposições ("dia da noiva" <-> "DIA DE NOIVA", preservando "dia"!)
  if (fraseConsultaSemPrep.length >= 6) {
    const categoriasCompostasMap = new Map<string, { catSemPrep: string; original: string }>();
    for (const serv of servicosAtivos) {
      const nomesCats = [
        serv.categoria_id ? mapaCategorias.get(String(serv.categoria_id)) : undefined,
        serv.subcategoria_id ? mapaCategorias.get(String(serv.subcategoria_id)) : undefined,
        serv.sub_subcategoria_id ? mapaCategorias.get(String(serv.sub_subcategoria_id)) : undefined,
        serv.categoria?.nome,
      ].filter((n): n is string => Boolean(n && n.trim()));
      for (const orig of nomesCats) {
        const semPrep = normalizarFraseSemPreposicoes(orig);
        if (semPrep.split(' ').length >= 2 && semPrep.length >= 6 && !categoriasCompostasMap.has(semPrep)) {
          categoriasCompostasMap.set(semPrep, { catSemPrep: semPrep, original: orig });
        }
      }
    }

    const catsCasadas = Array.from(categoriasCompostasMap.values())
      .filter((c) => new RegExp(`\\b${escaparRx(c.catSemPrep)}\\b`).test(fraseConsultaSemPrep))
      .sort((a, b) => b.catSemPrep.length - a.catSemPrep.length);

    if (catsCasadas.length > 0) {
      const catAlvo = catsCasadas[0];
      const tokensCatAlvo = new Set(catAlvo.catSemPrep.split(' ').filter(Boolean));
      const doGrupo = servicosAtivos
        .filter((serv) => {
          const nomesCats = [
            serv.categoria_id ? mapaCategorias.get(String(serv.categoria_id)) : undefined,
            serv.subcategoria_id ? mapaCategorias.get(String(serv.subcategoria_id)) : undefined,
            serv.sub_subcategoria_id ? mapaCategorias.get(String(serv.sub_subcategoria_id)) : undefined,
            serv.categoria?.nome,
          ].filter((n): n is string => Boolean(n && n.trim()));
          const pertenceCategoria = nomesCats.some(
            (orig) => normalizarFraseSemPreposicoes(orig) === catAlvo.catSemPrep
          );
          const nomeSemPrep = normalizarFraseSemPreposicoes(serv.nome || '');
          const contemFraseNoNome =
            nomeSemPrep.length >= 6 &&
            new RegExp(`\\b${escaparRx(catAlvo.catSemPrep)}\\b`).test(nomeSemPrep);
          return pertenceCategoria || contemFraseNoNome;
        })
        .sort((a, b) => {
          const aCat = [a.categoria_id, a.subcategoria_id, a.sub_subcategoria_id]
            .some((cid) => cid && normalizarFraseSemPreposicoes(mapaCategorias.get(String(cid)) || '') === catAlvo.catSemPrep);
          const bCat = [b.categoria_id, b.subcategoria_id, b.sub_subcategoria_id]
            .some((cid) => cid && normalizarFraseSemPreposicoes(mapaCategorias.get(String(cid)) || '') === catAlvo.catSemPrep);
          if (aCat !== bCat) return aCat ? -1 : 1;
          if (querPacoteOuCombo && Boolean(a.eh_combo) !== Boolean(b.eh_combo)) {
            return a.eh_combo ? -1 : 1;
          }
          return (a.nome || '').localeCompare(b.nome || '', 'pt-BR');
        });

      if (doGrupo.length > 0) {
        // Se o cliente especificou palavras extras além da categoria (ex.: "dia da noiva dourado"), refina
        const tokensExtras = tokensRaw.filter((t) => !tokensCatAlvo.has(t) && !tokensCatAlvo.has(singularizarPalavra(t)));
        if (tokensExtras.length > 0) {
          const refinados = doGrupo.filter((serv) => {
            const nLimpo = normalizarTextoLimpo(serv.nome || '');
            return tokensExtras.every((t) => {
              const s = singularizarPalavra(t);
              return (
                new RegExp(`\\b${escaparRx(t)}\\b`).test(nLimpo) ||
                new RegExp(`\\b${escaparRx(s)}\\b`).test(nLimpo)
              );
            });
          });
          if (refinados.length > 0) {
            return refinados.slice(0, limite);
          }
        }
        return doGrupo.slice(0, limite);
      }
    }
  }

  if (tokensRaw.length === 0) {
    return [];
  }

  // Se o cliente informou exatamente o nome completo de um serviço específico (inclusive com pontuação/espaços de voz), retorna apenas ele
  const fraseSemStopwords = tokensRaw.join(' ');
  const compactoSemStopwords = tokensRaw.join('');
  const matchNomeExato = servicosAtivos.find((serv) => {
    const nServ = normalizarTextoLimpo(serv.nome || '');
    const compactoServ = compactarTextoComparacao(serv.nome || '');
    const compactoServCurto = compactarTextoComparacao(resumirNomeCurtoParaFala(serv.nome || ''));
    return (
      (nServ.length >= 4 && (norm === nServ || (fraseSemStopwords.length >= 4 && fraseSemStopwords === nServ))) ||
      (compactoServ.length >= 4 && (compactoPergunta === compactoServ || (compactoSemStopwords.length >= 4 && compactoSemStopwords === compactoServ))) ||
      (compactoServCurto.length >= 4 && (compactoPergunta === compactoServCurto || (compactoSemStopwords.length >= 4 && compactoSemStopwords === compactoServCurto)))
    );
  });
  if (matchNomeExato) {
    return [matchNomeExato];
  }

  const matchesCompactosContidos = servicosAtivos
    .map((serv) => {
      const compCompleto = compactarTextoComparacao(serv.nome || '');
      const compCurto = compactarTextoComparacao(resumirNomeCurtoParaFala(serv.nome || ''));
      const melhorComp =
        compCompleto.length >= 6 && (compactoPergunta.includes(compCompleto) || compactoSemStopwords.includes(compCompleto))
          ? compCompleto
          : compCurto.length >= 6 && (compactoPergunta.includes(compCurto) || compactoSemStopwords.includes(compCurto))
            ? compCurto
            : '';
      return { serv, len: melhorComp.length };
    })
    .filter((x) => x.len > 0)
    .sort((a, b) => b.len - a.len);
  if (
    matchesCompactosContidos.length === 1 ||
    (matchesCompactosContidos.length > 1 && matchesCompactosContidos[0].len > matchesCompactosContidos[1].len)
  ) {
    return [matchesCompactosContidos[0].serv];
  }

  const tokensPrincipais = new Set<string>();
  const tokensSecundarios = new Set<string>();

  for (const t of tokensRaw) {
    const sing = singularizarPalavra(t);
    tokensPrincipais.add(t);
    tokensPrincipais.add(sing);

    const relacionados = EXPANSAO_TERMOS_SERVICO[t] || EXPANSAO_TERMOS_SERVICO[sing] || [];
    for (const rel of relacionados) {
      tokensSecundarios.add(rel);
      tokensSecundarios.add(singularizarPalavra(rel));
    }
  }

  const pontuados = servicosAtivos.map((serv) => {
    const nomeNorm = normalizarTexto(serv.nome || '');
    const trilha = obterTrilhaCategoriaItem(serv, mapaCategorias);
    const descNorm = normalizarTexto(serv.descricao || '');
    const palavrasNome = nomeNorm.split(/[\s,.;:!?\-+()\/]+/).filter(Boolean);
    const palavrasNomeSing = palavrasNome.map(singularizarPalavra);
    const palavrasCat = trilha.combinado.split(/[\s,.;:!?\-+()\/]+/).filter(Boolean);
    const palavrasCatSing = palavrasCat.map(singularizarPalavra);

    let score = 0;
    let matchPrincipal = false;
    let tokensNoNome = 0;
    let tokensEspecificosNoNome = 0;
    let tokensNaCategoria = 0;

    for (const tokenRaw of tokensRaw) {
      const tokenSing = singularizarPalavra(tokenRaw);
      const variantes = Array.from(new Set([tokenRaw, tokenSing]));

      const bateNome = variantes.some((t) => {
        const rx = new RegExp(`\\b${escaparRx(t)}\\b`);
        return (
          palavrasNome.includes(t) ||
          palavrasNomeSing.includes(t) ||
          (t.length >= 4 && rx.test(nomeNorm))
        );
      });
      const bateCat = variantes.some((t) => {
        const rx = new RegExp(`\\b${escaparRx(t)}\\b`);
        return (
          palavrasCat.includes(t) ||
          palavrasCatSing.includes(t) ||
          (t.length >= 4 && rx.test(trilha.combinado))
        );
      });
      const bateDesc =
        !bateNome &&
        !bateCat &&
        variantes.some((t) => t.length >= 4 && new RegExp(`\\b${escaparRx(t)}\\b`).test(descNorm));

      if (bateNome) {
        tokensNoNome++;
        matchPrincipal = true;
        score += 65;
        if (variantes.some((t) => palavrasNomeSing[0] === t)) {
          score += 20;
        }
        // Só trata como especificador além da categoria quando há 2+ tokens na consulta
        // (ex.: "depilação a laser" -> "laser"). Em busca de 1 termo (ex.: "noiva"),
        // não penaliza itens cuja própria categoria já contém o termo.
        if (tokensRaw.length >= 2 && !bateCat) {
          tokensEspecificosNoNome++;
          score += 50;
        }
      }

      if (bateCat) {
        tokensNaCategoria++;
        matchPrincipal = true;
        score += 55;
      }

      if (bateDesc) {
        score += 8;
      }
    }

    if (querPacoteOuCombo && serv.eh_combo) {
      score += 35;
    }

    // Bônus se uma expressão composta de "dia ..." da pergunta aparece no nome do serviço
    const matchDiaExpresso = fraseConsultaSemPrep.match(/\bdia\s+([a-z0-9]{3,})\b/);
    if (matchDiaExpresso) {
      const expressaoDia = `dia ${matchDiaExpresso[1]}`;
      if (normalizarFraseSemPreposicoes(serv.nome || '').includes(expressaoDia)) {
        score += 90;
        matchPrincipal = true;
      }
      if (normalizarFraseSemPreposicoes(trilha.combinado).includes(expressaoDia)) {
        score += 90;
        matchPrincipal = true;
      }
    }

    for (const tokenSec of tokensSecundarios) {
      if (tokensPrincipais.has(tokenSec)) continue;
      if (palavrasNome.includes(tokenSec) || palavrasNomeSing.includes(tokenSec)) {
        score += 18;
      } else if (palavrasCat.includes(tokenSec) || palavrasCatSing.includes(tokenSec)) {
        score += 16;
      } else if (tokenSec.length >= 4 && (nomeNorm.includes(tokenSec) || trilha.combinado.includes(tokenSec))) {
        score += 10;
      }
    }

    return { serv, score, matchPrincipal, tokensNoNome, tokensEspecificosNoNome, tokensNaCategoria };
  });

  const pontuadosPositivos = pontuados
    .filter((x) => x.score > 0)
    .sort(
      (a, b) =>
        b.tokensEspecificosNoNome - a.tokensEspecificosNoNome ||
        b.tokensNoNome - a.tokensNoNome ||
        b.score - a.score ||
        (a.serv.nome || '').localeCompare(b.serv.nome || '', 'pt-BR')
    );

  // 1. PRIORIDADE MÁXIMA: se o cliente informou palavra(s) específica(s) além do nome da categoria/subcategoria
  //    (ex.: "depilação a laser" -> "laser" não é o nome da subcategoria "DEPILAÇÃO"),
  //    mantém apenas os serviços que atingem o maior número de tokens específicos no nome.
  const maxEspecificos = pontuadosPositivos.reduce(
    (max, x) => Math.max(max, x.tokensEspecificosNoNome),
    0
  );
  if (maxEspecificos > 0) {
    const maisEspecificos = pontuadosPositivos.filter(
      (x) => x.tokensEspecificosNoNome === maxEspecificos
    );
    const maxNomeNosEspecificos = maisEspecificos.reduce(
      (max, x) => Math.max(max, x.tokensNoNome),
      0
    );
    return maisEspecificos
      .filter((x) => x.tokensNoNome === maxNomeNosEspecificos)
      .map((x) => x.serv)
      .slice(0, limite);
  }

  // 2. Termo genérico sem especificador adicional (ex.: apenas "depilação"):
  //    preserva TODOS os itens que bateram por nome, categoria, subcategoria OU sub-subcategoria.
  const ordenados = (
    pontuadosPositivos.some((x) => x.matchPrincipal)
      ? pontuadosPositivos.filter((x) => x.matchPrincipal)
      : pontuadosPositivos
  ).map((x) => x.serv);

  if (ordenados.length > 0) {
    return ordenados.slice(0, limite);
  }

  return [];
};

const resumirNomeCurtoParaFala = (nome: string): string => {
  return String(nome || '')
    .replace(/\s*\([^)]*\)/g, '') // Remove parênteses técnicos como (LIP), (500ml), etc.
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const formatarListaEmProsaNatural = (nomes: string[]): string => {
  const limpos = nomes.map(resumirNomeCurtoParaFala).filter(Boolean);
  if (limpos.length === 0) return '';
  if (limpos.length === 1) return limpos[0];
  if (limpos.length === 2) return `${limpos[0]} e ${limpos[1]}`;
  return `${limpos.slice(0, -1).join(', ')} e ${limpos[limpos.length - 1]}`;
};

const extrairOpcoesListadasUltimaMsgRubi = (
  ultimaMsgRubi: string,
  produtos: Produto[]
): Produto[] => {
  if (!ultimaMsgRubi) return [];
  const linhas = ultimaMsgRubi.split(/\r?\n/);
  const servicosAtivos = (produtos || []).filter(
    (p) =>
      p.ativo !== false &&
      p.exibir_catalogo !== false &&
      p.exclusivo_combo !== true &&
      String(p.tipo_item || '').toLowerCase() === 'servico'
  );
  if (servicosAtivos.length === 0) return [];

  const encontrados: Array<{ ordem: number; prod: Produto }> = [];
  for (const linha of linhas) {
    const m = linha.match(/^\s*(\d+)[.)]\s+\*\*([^*]+)\*\*/);
    if (!m) continue;
    const ordem = Number(m[1]);
    const nomeItemNorm = normalizarTexto(m[2] || '');
    if (!nomeItemNorm) continue;
    const prod = servicosAtivos.find((s) => normalizarTexto(s.nome || '') === nomeItemNorm);
    if (prod) {
      encontrados.push({ ordem, prod });
    }
  }
  return encontrados.sort((a, b) => a.ordem - b.ordem).map((e) => e.prod);
};

const resolverEscolhaDaListaAnterior = (
  pergunta: string,
  opcoesAnteriores: Produto[]
): Produto | null => {
  if (opcoesAnteriores.length < 2) return null;
  const pNorm = normalizarTexto(pergunta || '');
  if (!pNorm) return null;

  // 1. Por número ou ordinal ("1", "a 1", "a primeira", "opção 2", "número 3", "quero a 1")
  const matchNum = pNorm.match(
    /^(?:quero\s+|pode\s+ser\s+|escolho\s+|prefiro\s+|marcar\s+|agendar\s+)?(?:a\s+|o\s+|opcao\s+|numero\s+|n\s*)?(\d+)\b/
  );
  if (matchNum) {
    const idx = Number(matchNum[1]) - 1;
    // Evitar confundir horário ("9:00", "9h") com índice de lista
    const aposNumero = pNorm.slice((matchNum.index || 0) + matchNum[0].length);
    if (!/^\s*(?::\d{2}|h\b|hs\b|horas?\b)/i.test(aposNumero) && idx >= 0 && idx < opcoesAnteriores.length) {
      return opcoesAnteriores[idx];
    }
  }

  const mapaOrdinais: Record<string, number> = {
    primeira: 0, primeiro: 0,
    segunda: 1, segundo: 1,
    terceira: 2, terceiro: 2,
    quarta: 3, quarto: 3,
    quinta: 4, quinto: 4,
    sexta: 5, sexto: 5
  };
  for (const [palavra, idx] of Object.entries(mapaOrdinais)) {
    if (idx < opcoesAnteriores.length && new RegExp(`\\b${palavra}\\b`).test(pNorm)) {
      return opcoesAnteriores[idx];
    }
  }

  // 2. Por parte do nome ou forma compactada ("a laser", "cera", "Foto, depilação.", "foto depilação") — somente se corresponder a EXATAMENTE 1 item da lista anterior
  const pLimpo = normalizarTextoLimpo(pergunta || '');
  const pCompacto = compactarTextoComparacao(pergunta || '');
  const tokens = pLimpo
    .split(' ')
    .filter((w) => w.length >= 3 && !STOPWORDS_AGENDAMENTO.has(w) && !/^\d+$/.test(w));
  const tokensCompacto = tokens.join('');

  // 2a. Match exato normalizado ou compactado (ex.: "Foto, depilação." -> "fotodepilacao")
  const exatosCompactos = opcoesAnteriores.filter((srv) => {
    const compCompleto = compactarTextoComparacao(srv.nome || '');
    const compCurto = compactarTextoComparacao(resumirNomeCurtoParaFala(srv.nome || ''));
    return (
      (compCompleto.length >= 4 && (pCompacto === compCompleto || (tokensCompacto.length >= 4 && tokensCompacto === compCompleto))) ||
      (compCurto.length >= 4 && (pCompacto === compCurto || (tokensCompacto.length >= 4 && tokensCompacto === compCurto)))
    );
  });
  if (exatosCompactos.length === 1) {
    return exatosCompactos[0];
  }

  // 2b. Nome completo/curto compactado contido na frase (ex.: "Quero foto, depilação amanhã")
  const contidosCompactos = opcoesAnteriores
    .map((srv) => {
      const compCompleto = compactarTextoComparacao(srv.nome || '');
      const compCurto = compactarTextoComparacao(resumirNomeCurtoParaFala(srv.nome || ''));
      const len =
        compCompleto.length >= 5 && (pCompacto.includes(compCompleto) || tokensCompacto.includes(compCompleto))
          ? compCompleto.length
          : compCurto.length >= 5 && (pCompacto.includes(compCurto) || tokensCompacto.includes(compCurto))
            ? compCurto.length
            : 0;
      return { srv, len };
    })
    .filter((x) => x.len > 0)
    .sort((a, b) => b.len - a.len);
  if (
    contidosCompactos.length === 1 ||
    (contidosCompactos.length > 1 && contidosCompactos[0].len > contidosCompactos[1].len)
  ) {
    return contidosCompactos[0].srv;
  }

  // 2c. Match por tokens ou prefixo/trecho compactado (ex.: "a laser", "cera", "linha", "lip", "foto depilacao")
  if (tokens.length > 0) {
    const candidatos = opcoesAnteriores.filter((srv) => {
      const nServ = normalizarTextoLimpo(srv.nome || '');
      const compServ = compactarTextoComparacao(srv.nome || '');
      if (tokensCompacto.length >= 5 && compServ.includes(tokensCompacto)) {
        return true;
      }
      return tokens.every((t) => {
        const sing = singularizarPalavra(t);
        return (
          new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(nServ) ||
          new RegExp(`\\b${sing.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(nServ)
        );
      });
    });
    if (candidatos.length === 1) {
      return candidatos[0];
    }
  }

  return null;
};

const obterServicosEmFocoDoHistorico = (
  historicoMensagens: Array<{ autor: 'cliente' | 'rubi'; texto: string }>,
  produtos: Produto[],
  ultimoProdutoSugerido?: Produto | null
): Produto[] => {
  const servicosAtivos = (produtos || []).filter(
    (p) =>
      p.ativo !== false &&
      p.exibir_catalogo !== false &&
      p.exclusivo_combo !== true &&
      String(p.tipo_item || '').toLowerCase() === 'servico'
  );
  if (servicosAtivos.length === 0) return [];

  const encontrarServicosNoTexto = (texto: string): Produto[] => {
    const tNorm = normalizarTextoLimpo(texto || '');
    const tCompacto = compactarTextoComparacao(texto || '');
    if (!tNorm) return [];
    const encontrados: Produto[] = [];
    for (const srv of servicosAtivos) {
      const nomeNorm = normalizarTextoLimpo(srv.nome || '');
      const nomeCompacto = compactarTextoComparacao(srv.nome || '');
      const nomeCurtoCompacto = compactarTextoComparacao(resumirNomeCurtoParaFala(srv.nome || ''));
      if (nomeNorm.length < 4 && nomeCompacto.length < 4) continue;
      const regex = nomeNorm.length >= 4
        ? new RegExp(`\\b${nomeNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
        : null;
      if (
        (regex && regex.test(tNorm)) ||
        (nomeCompacto.length >= 5 && tCompacto.includes(nomeCompacto)) ||
        (nomeCurtoCompacto.length >= 5 && tCompacto.includes(nomeCurtoCompacto))
      ) {
        encontrados.push(srv);
      }
    }
    return encontrados.sort((a, b) => (b.nome || '').length - (a.nome || '').length);
  };

  // 1. Priorizar o serviço escolhido explicitamente pelo cliente nas mensagens mais recentes
  for (let i = historicoMensagens.length - 1; i >= 0; i--) {
    const msg = historicoMensagens[i];
    if (msg.autor !== 'cliente') continue;
    const matchCliente = encontrarServicosNoTexto(msg.texto);
    if (matchCliente.length > 0) {
      return matchCliente.slice(0, 2);
    }
  }

  // 2. Fallback: último serviço já sugerido no chat
  if (
    ultimoProdutoSugerido &&
    String(ultimoProdutoSugerido.tipo_item || '').toLowerCase() === 'servico' &&
    servicosAtivos.some((s) => s.id === ultimoProdutoSugerido.id)
  ) {
    return [ultimoProdutoSugerido];
  }

  // 3. Fallback: serviços citados na última resposta da Rubi
  for (let i = historicoMensagens.length - 1; i >= 0; i--) {
    const msg = historicoMensagens[i];
    if (msg.autor !== 'rubi') continue;
    const matchRubi = encontrarServicosNoTexto(msg.texto);
    if (matchRubi.length > 0) {
      return matchRubi.slice(0, 3);
    }
  }

  return [];
};

const textoOrientaBotaoAgendar = (texto: string): boolean => {
  const tNorm = normalizarTexto(texto || '');
  if (!tNorm) return false;
  return (
    /\b(?:botao|card|opcao)\s+(?:\*\*)?agendar(?:\*\*)?\b/.test(tNorm) ||
    /\b(?:toque|clique|aperte|acesse)\s+(?:em|no\s+botao|no\s+card)\s+(?:\*\*)?agendar(?:\*\*)?\b/.test(tNorm) ||
    /\bagendar\s+logo\s+abaixo\b/.test(tNorm)
  );
};

const removerSufixoConfirmacaoIndevido = (texto: string): string => {
  if (!texto) return texto;
  const tNorm = normalizarTexto(texto);
  const ehFallbackOuSemHorario =
    textoOrientaBotaoAgendar(texto) ||
    /\b(?:nao\s+tenho\s+horarios?\s+carregados?|horarios?\s+nao\s+carregados?|nao\s+foi\s+possivel|nao\s+consegui|indisponivel\s+no\s+momento|falha\s+tecnica)\b/.test(
      tNorm
    );
  if (!ehFallbackOuSemHorario) return texto;

  return texto
    .replace(/\s*(?:posso\s+confirmar|j[áa]\s+posso\s+confirmar|deseja\s+confirmar|deseja\s+incluir\s+algum\s+produto)[^.!?]*\?\s*$/i, '')
    .trim();
};

const deveOcultarCardsNaResposta = (
  textoLimpo: string,
  ehEtapaSemOpcoes: boolean,
  temProdutosSugeridosExplicitos: boolean = false
): boolean => {
  if (temProdutosSugeridosExplicitos) {
    return false;
  }

  if (textoOrientaBotaoAgendar(textoLimpo)) {
    return false;
  }

  const tNorm = normalizarTexto(textoLimpo || '');
  if (!tNorm) return ehEtapaSemOpcoes;

  const listandoOpcoesNumeradas =
    /(?:^|\n)\s*1\.\s+/.test(textoLimpo) && /(?:^|\n)\s*2\.\s+/.test(textoLimpo);
  const listandoOpcoesProsa =
    /\b(?:temos\s+\d+\s+(?:opcoes|tipos)|qual\s+delas\s+voce\s+prefere|qual\s+deles\s+voce\s+prefere|qual\s+dessas\s+opcoes|qual\s+voce\s+prefere)\b/.test(
      tNorm
    );
  if (listandoOpcoesNumeradas || listandoOpcoesProsa) {
    return false;
  }

  if (ehEtapaSemOpcoes) {
    return true;
  }

  const ehPerguntaDataProfissionalOuHorario =
    /\b(para\s+qual\s+dia|qual\s+dia|que\s+dia|qual\s+horario|que\s+horario|qual\s+profissional|preferencia\s+por\s+algum|temos\s+vagas?\s+(?:com|para)|vagas?\s+disponiveis?\s+(?:com|para|amanha|hoje))\b/.test(
      tNorm
    );
  const ehPerguntaAdicaoOuConfirmacao =
    /\b(mais\s+algum\s+(?:servico|produto|item)|incluir\s+(?:mais\s+)?algum|agendar\s+mais\s+algum|deseja\s+(?:incluir|adicionar|agendar)\s+mais|posso\s+confirmar|ja\s+posso\s+confirmar|deseja\s+confirmar|pode\s+confirmar|antes\s+de\s+(?:eu\s+)?confirmar)\b/.test(
      tNorm
    );
  const ehConfirmacaoConcluida =
    /\b(agendamento\s+confirmado|horario\s+confirmado|esta\s+confirmado|marcado\s+com\s+sucesso|agendado\s+com\s+sucesso|reserva\s+confirmada)\b/.test(
      tNorm
    );

  return ehPerguntaDataProfissionalOuHorario || ehPerguntaAdicaoOuConfirmacao || ehConfirmacaoConcluida;
};

const detectarProdutosMencionadosNoTexto = (
  textoLimpo: string,
  candidatos: Produto[]
): Produto[] => {
  const tNorm = normalizarTexto(textoLimpo || '');
  if (!tNorm || candidatos.length === 0) return [];

  const tokensGenericos = new Set([
    'shampoo', 'condicionador', 'mascara', 'oleo', 'serum', 'creme', 'spray', 'gel',
    'leave', 'finalizador', 'tratamento', 'reparacao', 'hidratacao', 'nutricao',
    'professional', 'professionals', 'para', 'com', 'sem', 'cabelo', 'cabelos',
    '250', '300', '500', '1000', '100', '150', '200', '50'
  ]);

  const encontrados: Array<{ prod: Produto; score: number }> = [];
  for (const prod of candidatos) {
    const nomeNorm = normalizarTexto(prod.nome || '');
    if (!nomeNorm) continue;

    if (tNorm.includes(nomeNorm)) {
      encontrados.push({ prod, score: 100 + nomeNorm.length });
      continue;
    }

    const tokensDistintos = nomeNorm
      .split(/[\s,.;:!?\-+()\/']+/)
      .filter((tok) => tok.length >= 4 && !tokensGenericos.has(tok) && !/^\d+(?:ml|g|l|kg)?$/.test(tok));

    if (tokensDistintos.length === 0) continue;

    const hits = tokensDistintos.filter((tok) => tNorm.includes(tok));
    if (hits.length >= 2 || (tokensDistintos.length === 1 && hits.length === 1)) {
      encontrados.push({ prod, score: hits.length * 20 });
    }
  }

  return encontrados
    .sort((a, b) => b.score - a.score)
    .map((e) => e.prod);
};

const obterHojeBrasilYmd = (): string => obterDataHojeBrasilYmd();

const somarDiasYmdLocal = (ymd: string, dias: number): string => {
  const [ano, mes, dia] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(ano, (mes || 1) - 1, (dia || 1) + dias, 12, 0, 0));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatarDataBrComDiaSemana = (ymd: string): string => {
  const [ano, mes, dia] = ymd.split('-').map(Number);
  if (!ano || !mes || !dia) return ymd;
  const dt = new Date(ano, mes - 1, dia, 12, 0, 0);
  const diasSemana = [
    'domingo',
    'segunda-feira',
    'terça-feira',
    'quarta-feira',
    'quinta-feira',
    'sexta-feira',
    'sábado',
  ];
  return `${diasSemana[dt.getDay()] || ''}, ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
};

const formatarDataRelativaCurta = (ymd: string): string => {
  const [ano, mes, dia] = ymd.split('-').map(Number);
  if (!ano || !mes || !dia) return ymd;
  const hojeYmd = obterHojeBrasilYmd();
  const [anoH, mesH, diaH] = hojeYmd.split('-').map(Number);
  const dtAlvo = Date.UTC(ano, mes - 1, dia, 12, 0, 0);
  const dtHoje = Date.UTC(anoH, (mesH || 1) - 1, diaH || 1, 12, 0, 0);
  const diffDias = Math.round((dtAlvo - dtHoje) / (24 * 60 * 60 * 1000));

  if (diffDias === 0) return 'hoje';
  if (diffDias === 1) return 'amanhã';
  if (diffDias >= 2 && diffDias <= 7) {
    const dt = new Date(ano, mes - 1, dia, 12, 0, 0);
    const dias = [
      'no próximo domingo',
      'na próxima segunda-feira',
      'na próxima terça-feira',
      'na próxima quarta-feira',
      'na próxima quinta-feira',
      'na próxima sexta-feira',
      'no próximo sábado',
    ];
    return dias[dt.getDay()] || `em ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
  }
  return `em ${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}`;
};

const converterDataBrParaYmd = (dataBr: string): string | null => {
  const m = String(dataBr || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
};

const formatarListaHorariosNatural = (horarios: string[]): string => {
  const limpos = horarios.map((h) => String(h || '').trim()).filter(Boolean);
  if (limpos.length === 0) return '';
  if (limpos.length === 1) return limpos[0];
  if (limpos.length === 2) return `${limpos[0]} e ${limpos[1]}`;
  return `${limpos.slice(0, -1).join(', ')} e ${limpos[limpos.length - 1]}`;
};

const horaParaMinutosSimples = (hhmm: string): number | null => {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(hh) || Number.isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
};

const formatarFaixasContinuas = (horarios: string[], passoMin: number): string => {
  const itens = horarios
    .map((h) => ({ label: h.slice(0, 5), min: horaParaMinutosSimples(h) }))
    .filter((x): x is { label: string; min: number } => x.min !== null);

  if (itens.length === 0) return '';
  if (itens.length === 1) return `às ${itens[0].label}`;

  const grupos: Array<Array<{ label: string; min: number }>> = [];
  for (const item of itens) {
    const ultimoGrupo = grupos[grupos.length - 1];
    if (!ultimoGrupo) {
      grupos.push([item]);
      continue;
    }
    const anterior = ultimoGrupo[ultimoGrupo.length - 1];
    if (passoMin > 0 && item.min - anterior.min === passoMin) {
      ultimoGrupo.push(item);
    } else {
      grupos.push([item]);
    }
  }

  const partes: string[] = [];
  let soltosBuffer: string[] = [];

  const descarregarSoltos = () => {
    if (soltosBuffer.length === 0) return;
    partes.push(`às ${formatarListaHorariosNatural(soltosBuffer)}`);
    soltosBuffer = [];
  };

  for (const g of grupos) {
    if (g.length >= 3) {
      descarregarSoltos();
      partes.push(`das ${g[0].label} às ${g[g.length - 1].label}`);
    } else {
      for (const s of g) soltosBuffer.push(s.label);
    }
  }
  descarregarSoltos();

  if (partes.length === 1) return partes[0];
  if (partes.length === 2) {
    const separador = partes[0].includes(' e ') ? ', e ' : ' e ';
    return `${partes[0]}${separador}${partes[1]}`;
  }
  return `${partes.slice(0, -1).join(', ')}, e ${partes[partes.length - 1]}`;
};

const formatarHorariosPorTurnoNatural = (horarios: string[]): string => {
  const unicosOrdenados = Array.from(
    new Set(
      horarios
        .map((h) => String(h || '').trim().slice(0, 5))
        .filter((h) => horaParaMinutosSimples(h) !== null)
    )
  ).sort((a, b) => (horaParaMinutosSimples(a) ?? 0) - (horaParaMinutosSimples(b) ?? 0));

  if (unicosOrdenados.length === 0) return '';
  if (unicosOrdenados.length <= 2) {
    return `às ${formatarListaHorariosNatural(unicosOrdenados)}`;
  }

  let passoMin = Infinity;
  for (let i = 1; i < unicosOrdenados.length; i++) {
    const diff =
      (horaParaMinutosSimples(unicosOrdenados[i]) ?? 0) -
      (horaParaMinutosSimples(unicosOrdenados[i - 1]) ?? 0);
    if (diff > 0 && diff < passoMin) {
      passoMin = diff;
    }
  }
  if (!Number.isFinite(passoMin)) passoMin = 60;

  const manha: string[] = [];
  const tarde: string[] = [];
  const noite: string[] = [];

  for (const h of unicosOrdenados) {
    const min = horaParaMinutosSimples(h)!;
    if (min < 12 * 60) manha.push(h);
    else if (min < 18 * 60) tarde.push(h);
    else noite.push(h);
  }

  const segmentos: string[] = [];
  if (manha.length > 0) segmentos.push(`de manhã ${formatarFaixasContinuas(manha, passoMin)}`);
  if (tarde.length > 0) segmentos.push(`à tarde ${formatarFaixasContinuas(tarde, passoMin)}`);
  if (noite.length > 0) segmentos.push(`à noite ${formatarFaixasContinuas(noite, passoMin)}`);

  if (segmentos.length === 1) return segmentos[0];
  if (segmentos.length === 2) {
    const separador = segmentos[0].includes(' e ') ? ', e ' : ' e ';
    return `${segmentos[0]}${separador}${segmentos[1]}`;
  }
  return `${segmentos.slice(0, -1).join(', ')}, e ${segmentos[segmentos.length - 1]}`;
};

const somarMinutosHora = (hhmm: string, minutos: number): string => {
  const [hh, mm] = hhmm.split(':').map(Number);
  const total = ((hh || 0) * 60) + (mm || 0) + Math.max(5, Math.round(minutos || 30));
  const hOut = Math.floor(total / 60) % 24;
  const mOut = total % 60;
  return `${String(hOut).padStart(2, '0')}:${String(mOut).padStart(2, '0')}`;
};

const extrairDataYmdDoTexto = (texto: string, hojeYmd: string): string | null => {
  const tNorm = normalizarTexto(texto || '');
  if (!tNorm) return null;

  // 1. Data explícita DD/MM/AAAA ou DD/MM
  const matchBarra = tNorm.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (matchBarra) {
    const dia = Number(matchBarra[1]);
    const mes = Number(matchBarra[2]);
    let ano = matchBarra[3] ? Number(matchBarra[3]) : Number(hojeYmd.slice(0, 4));
    if (ano < 100) ano += 2000;
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }

  // 2. "dia 23 de dezembro" ou "dia 23"
  const meses: Record<string, number> = {
    janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
    julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  };
  const matchDiaExt = tNorm.match(/\bdia\s+(\d{1,2})(?:\s+de\s+([a-z]+))?\b/);
  if (matchDiaExt) {
    const dia = Number(matchDiaExt[1]);
    const mesNome = matchDiaExt[2] || '';
    const mes = mesNome && meses[mesNome] ? meses[mesNome] : Number(hojeYmd.slice(5, 7));
    const ano = Number(hojeYmd.slice(0, 4));
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }

  // 3. Relativos explícitos
  if (/\bamanha\b/.test(tNorm)) {
    return somarDiasYmdLocal(hojeYmd, 1);
  }
  if (/\bhoje\b/.test(tNorm)) {
    return hojeYmd;
  }

  // 4. Dia da semana
  const mapaSemana: Array<[RegExp, number]> = [
    [/\bdomingo\b/, 0],
    [/\bsegunda(?:-feira)?\b/, 1],
    [/\bterca(?:-feira)?\b/, 2],
    [/\bquarta(?:-feira)?\b/, 3],
    [/\bquinta(?:-feira)?\b/, 4],
    [/\bsexta(?:-feira)?\b/, 5],
    [/\bsabado\b/, 6],
  ];
  const [anoH, mesH, diaH] = hojeYmd.split('-').map(Number);
  const diaAtualSem = new Date(anoH, (mesH || 1) - 1, diaH || 1, 12, 0, 0).getDay();
  for (const [rx, targetDay] of mapaSemana) {
    if (rx.test(tNorm)) {
      const diff = (targetDay - diaAtualSem + 7) % 7 || 7;
      return somarDiasYmdLocal(hojeYmd, diff);
    }
  }

  return null;
};

const extrairHoraInicioDoTexto = (texto: string): string | null => {
  const tNorm = normalizarTexto(texto || '');
  if (!tNorm) return null;

  const ehTardeOuNoite = /\b(da\s+tarde|a\s+tarde|de\s+tarde|da\s+noite|a\s+noite|de\s+noite|pm)\b/.test(tNorm);

  const matches = Array.from(tNorm.matchAll(/\b(\d{1,2})(?::(\d{2})|\s*h(?:\s*(\d{2}))?)\b/g));
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    let h = Number(m[1]);
    const min = Number(m[2] || m[3] || 0);
    if (ehTardeOuNoite && h >= 1 && h <= 11) {
      h += 12;
    }
    if (Number.isFinite(h) && Number.isFinite(min) && h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }

  // Também aceita "às 4" / "as 4 da tarde" / "para as 16"
  const matchAs = tNorm.match(/\b(?:as|para\s+as|pra\s+as)\s+(\d{1,2})\b/);
  if (matchAs) {
    let h = Number(matchAs[1]);
    if (ehTardeOuNoite && h >= 1 && h <= 11) {
      h += 12;
    }
    if (Number.isFinite(h) && h >= 0 && h <= 23) {
      return `${String(h).padStart(2, '0')}:00`;
    }
  }

  return null;
};

const ehHoraAmbiguaTarde = (horaHHMM: string): boolean => {
  const h = Number(horaHHMM.split(':')[0]);
  return Number.isFinite(h) && h >= 1 && h <= 6;
};

const converterHoraParaTarde = (horaHHMM: string): string => {
  const [hStr, mStr] = horaHHMM.split(':');
  return `${String(Number(hStr) + 12).padStart(2, '0')}:${mStr || '00'}`;
};

const tentarPreReservarHorarioCatalogo = async (params: {
  servico: Produto;
  dataYmd: string;
  horaInformada: string;
  profissionalTextoRef: string;
  contexto: ContextoLojaCatalogo;
}): Promise<{
  ok: boolean;
  texto: string;
  preReservaAtiva?: PreReservaAgendamentoAtiva | null;
}> => {
  const { servico, dataYmd, horaInformada, profissionalTextoRef, contexto } = params;
  const { loja, clienteAtual, nomeClienteAtual, catalogoSessaoId, preReservaAtiva } = contexto;
  const duracaoMin = Number(servico.duracao_estimada_minutos || 30);
  const antecedenciaMinimaHoras = obterAntecedenciaMinimaAgendamentoHoras(loja);
  const profissionais = await agendamentoService
    .listarProfissionaisHabilitadosPorServico(loja.id, servico.id)
    .catch(() => [] as UsuarioLoja[]);

  if (profissionais.length === 0) {
    return {
      ok: false,
      texto: `Não encontrei profissionais habilitados no sistema para **${servico.nome}** no momento. Gostaria de escolher outro serviço?`
    };
  }

  const tNorm = normalizarTexto(profissionalTextoRef || '');
  let profissionalPreferido: UsuarioLoja | null = null;
  for (const prof of profissionais) {
    const nomeCompNorm = normalizarTexto(prof.nome_completo || '');
    const primeiroNome = nomeCompNorm.split(/\s+/)[0] || '';
    if (
      (nomeCompNorm && new RegExp(`\\b${nomeCompNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(tNorm)) ||
      (primeiroNome.length >= 3 && new RegExp(`\\b${primeiroNome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(tNorm))
    ) {
      profissionalPreferido = prof;
      break;
    }
  }

  const candidatosHora = ehHoraAmbiguaTarde(horaInformada)
    ? [converterHoraParaTarde(horaInformada), horaInformada]
    : [horaInformada];
  const candidatosProf = profissionalPreferido ? [profissionalPreferido] : profissionais;
  const ignorarProprioId =
    preReservaAtiva && preReservaAtiva.servicoId === servico.id
      ? preReservaAtiva.agendamentoId
      : undefined;

  const terceiroResolvido =
    contexto.estadoAgendamentoTerceiro?.etapa === 'resolvido'
      ? contexto.estadoAgendamentoTerceiro.terceiroSelecionado
      : null;
  const clienteNome =
    terceiroResolvido?.clienteNome?.trim() ||
    (nomeClienteAtual || clienteAtual?.nome || 'Cliente').trim() ||
    'Cliente';
  const clienteWhatsapp = terceiroResolvido
    ? (terceiroResolvido.clienteWhatsapp || '').trim()
    : (clienteAtual?.whatsapp || clienteAtual?.telefone || '').trim();
  const ehUuidValido = (v?: string | null): v is string =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
  const clienteId = terceiroResolvido
    ? (ehUuidValido(terceiroResolvido.clienteId) ? terceiroResolvido.clienteId : null)
    : (ehUuidValido(clienteAtual?.id) ? clienteAtual!.id : null);

  // Evita criar uma segunda pré-reserva silenciosa quando o cliente já tem o mesmo serviço ativo no dia
  if (clienteId || clienteWhatsapp) {
    const horaRefConflito = candidatosHora[0] || horaInformada;
    const conflitoCliente = await agendamentoService.validarConflitosAgendaCliente({
      lojaId: loja.id,
      produtoId: servico.id,
      profissionalId: profissionalPreferido?.id || null,
      dataAgendamento: dataYmd,
      horaInicio: horaRefConflito,
      horaFim: somarMinutosHora(horaRefConflito, duracaoMin),
      clienteId,
      clienteWhatsapp,
      ignorarAgendamentoId: ignorarProprioId
    });

    if (conflitoCliente.conflito && conflitoCliente.detalhe?.mesmoProduto) {
      const dataRelativaDup = formatarDataRelativaCurta(dataYmd);
      const dataAgendamentoTexto =
        dataRelativaDup === 'hoje' || dataRelativaDup === 'amanhã'
          ? `para ${dataRelativaDup}`
          : dataRelativaDup;
      const horaExistente = conflitoCliente.detalhe.horaInicio;
      const horaSolicitadaFmt = String(horaInformada || horaRefConflito).trim().slice(0, 5);
      const profExistente = conflitoCliente.detalhe.profissionalNome;
      const refProfExistente =
        profExistente && profExistente !== 'um profissional' ? ` com **${profExistente}**` : '';
      const perguntaAcao =
        horaExistente === horaSolicitadaFmt
          ? 'Deseja manter esse horário, remarcar para outro horário ou agendar para outra pessoa?'
          : `Deseja manter o horário das **${horaExistente}**, remarcar para às **${horaSolicitadaFmt}** ou agendar para outra pessoa?`;

      return {
        ok: false,
        texto: `Notei que você já tem **${servico.nome}** agendado ${dataAgendamentoTexto} às **${horaExistente}**${refProfExistente}. ${perguntaAcao}`
      };
    }
  }

  let horaEscolhida: string | null = null;
  let profEscolhido: UsuarioLoja | null = null;
  let ultimoMotivo: MotivoIndisponibilidadeSlot | undefined;
  let ultimaMensagem: string | undefined;
  let alternativos: string[] = [];

  for (const horaCand of candidatosHora) {
    for (const prof of candidatosProf) {
      const val = await agendamentoService.validarDisponibilidadeHorarioProfissional({
        lojaId: loja.id,
        produtoId: servico.id,
        profissionalId: prof.id,
        dataStr: dataYmd,
        horaInicio: horaCand,
        duracaoMinutos: duracaoMin,
        antecedenciaMinimaHoras,
        ignorarAgendamentoId: ignorarProprioId
      });
      if (val.disponivel) {
        horaEscolhida = horaCand;
        profEscolhido = prof;
        break;
      }
      if (!ultimoMotivo || val.motivo === 'ocupado') {
        ultimoMotivo = val.motivo;
        ultimaMensagem = val.mensagem;
      }
      if (alternativos.length === 0 && val.horariosAlternativos.length > 0) {
        alternativos = val.horariosAlternativos;
      }
    }
    if (profEscolhido) break;
  }

  if (!profEscolhido || !horaEscolhida) {
    const dataFmt = formatarDataBrComDiaSemana(dataYmd);
    const sufixoAlt =
      alternativos.length > 0
        ? ` Temos horários livres ${formatarHorariosPorTurnoNatural(alternativos)}. Qual deles você prefere?`
        : ' Gostaria de tentar outra data ou outro profissional?';
    if (ultimoMotivo === 'antecedencia_minima' || ultimoMotivo === 'bloqueio_agenda' || ultimoMotivo === 'fora_expediente' || ultimoMotivo === 'erro_consulta') {
      return {
        ok: false,
        texto: `${ultimaMensagem || `O horário das **${horaInformada}** não está disponível em ${dataFmt}.`}${ultimoMotivo === 'erro_consulta' ? '' : sufixoAlt}`
      };
    }
    return {
      ok: false,
      texto: `O horário das **${horaInformada}**${profissionalPreferido ? ` com **${profissionalPreferido.nome_completo}**` : ''} não está livre em ${dataFmt}.${sufixoAlt}`
    };
  }

  const horaFim = somarMinutosHora(horaEscolhida, duracaoMin);

  let novaPreReserva: PreReservaAgendamentoAtiva | null = null;

  if (catalogoSessaoId) {
    const resPre = await agendamentoService.preReservarHorarioCatalogo({
      lojaId: loja.id,
      catalogoSessaoId,
      produtoId: servico.id,
      profissionalId: profEscolhido.id,
      dataAgendamento: dataYmd,
      horaInicio: horaEscolhida,
      horaFim,
      clienteId,
      clienteNome,
      clienteWhatsapp,
      modalidadeLocal: servico.local_prestacao_servico === 'externo' ? 'externo' : 'loja'
    });

    if (!resPre.sucesso && !resPre.rpcIndisponivel) {
      const dataFmt = formatarDataBrComDiaSemana(dataYmd);
      const sufixoAlt =
        alternativos.length > 0
          ? ` Temos horários livres ${formatarHorariosPorTurnoNatural(alternativos)}. Qual deles você prefere?`
          : ' Gostaria de escolher outro horário?';

      if (resPre.motivo === 'ocupado') {
        return {
          ok: false,
          texto: `O horário das **${horaEscolhida}** com **${profEscolhido.nome_completo}** em ${dataFmt} acabou de ser reservado por outro cliente.${sufixoAlt}`
        };
      }

      if (resPre.motivo === 'bloqueio_agenda') {
        return {
          ok: false,
          texto: `O profissional **${profEscolhido.nome_completo}** não está disponível às **${horaEscolhida}** em ${dataFmt} devido a um bloqueio na agenda.${sufixoAlt}`
        };
      }

      logger.error('RubiCatalogoService', 'criar_pre_reserva_5min', new Error(`Falha técnica ao criar pré-reserva: ${resPre.motivo || 'desconhecido'} (${dataYmd} ${horaEscolhida}-${horaFim})`), { loja_id: loja.id });

      return {
        ok: false,
        texto: `Não consegui segurar o horário das **${horaEscolhida}** com **${profEscolhido.nome_completo}** em ${dataFmt} agora por uma falha técnica. Por favor, tente novamente em instantes ou toque em **Agendar** no serviço.`
      };
    }

    if (resPre.sucesso && resPre.agendamentoId) {
      novaPreReserva = {
        agendamentoId: resPre.agendamentoId,
        servicoId: servico.id,
        servicoNome: servico.nome,
        profissionalId: profEscolhido.id,
        profissionalNome: profEscolhido.nome_completo,
        dataYmd,
        horaInicio: horaEscolhida,
        horaFim,
        expiraEmIso: resPre.expiraEm || new Date(Date.now() + 5 * 60 * 1000).toISOString()
      };
    }
  }

  const dataRelativa = formatarDataRelativaCurta(dataYmd);
  const textoPreReserva = novaPreReserva
    ? `Deixei pré-reservado **${servico.nome}** com **${profEscolhido.nome_completo}** ${dataRelativa} às **${horaEscolhida}**. Fiz uma pré-reserva válida por 5 minutos. Deseja incluir mais alguma coisa ou já posso confirmar?`
    : `Perfeito! **${servico.nome}** com **${profEscolhido.nome_completo}** ${dataRelativa} às **${horaEscolhida}**. Posso confirmar ou deseja agendar mais algum serviço ou incluir algum produto?`;

  return {
    ok: true,
    texto: textoPreReserva,
    preReservaAtiva: novaPreReserva
  };
};

const ehAutorizacaoConfirmacaoAgendamento = (pNorm: string, ultimaMsgRubi: string): boolean => {
  const rNorm = normalizarTexto(ultimaMsgRubi || '');
  const perguntouAdicionarMais =
    /\b(mais\s+algum\s+(?:servico|produto|item)|agendar\s+mais\s+algum|incluir\s+(?:mais\s+)?algum|antes\s+de\s+(?:eu\s+)?confirmar)\b/.test(
      rNorm
    );
  const perguntouConfirmarDireto =
    /\b(posso\s+confirmar|deseja\s+confirmar|pode\s+confirmar|confirmar\s+(?:esse|o)\s+agendamento)\b/.test(
      rNorm
    );

  if (perguntouAdicionarMais && perguntouConfirmarDireto) {
    const querAdicionarMais = /\b(incluir|adicionar|mais\s+um|mais\s+uma|outro|outra|tambem|quero\s+mais)\b/.test(
      pNorm
    );
    if (querAdicionarMais) return false;
    return /\b(sim|pode|pode\s+confirmar|confirmar|confirma|pode\s+marcar|pode\s+fechar|fechado|ok|beleza|perfeito|tudo\s+certo|com\s+certeza|nao|so\s+isso|apenas\s+isso|apenas\s+esse|nada\s+mais)\b/.test(
      pNorm
    );
  }

  if (perguntouAdicionarMais) {
    return /\b(pode\s+confirmar|confirmar|confirma|pode\s+marcar|pode\s+fechar|fechado|nao|so\s+isso|apenas\s+isso|apenas\s+esse|nada\s+mais)\b/.test(
      pNorm
    );
  }

  if (perguntouConfirmarDireto) {
    return /\b(sim|pode\s+confirmar|confirmar|confirma|pode\s+marcar|pode\s+fechar|fechado|ok|beleza|perfeito|tudo\s+certo|com\s+certeza)\b/.test(
      pNorm
    );
  }

  if (/\b(como\s+(?:faco|posso)?\s*(?:para|pra)?\s*confirmar|como\s+funciona)\b/.test(pNorm)) {
    return false;
  }
  return /\b(pode\s+confirmar|pode\s+agendar|confirmar|confirmar\s+(?:o\s+)?agendamento|confirma\s+pra\s+mim|pode\s+marcar|fechar\s+(?:o\s+)?pedido)\b/.test(pNorm);
};

const detectarParentescoTerceiro = (
  texto: string
): { parentesco: string; rotuloSujeito: string; rotuloPosse: string } | null => {
  const tNorm = normalizarTexto(texto || '');
  if (!tNorm) return null;

  const regras: Array<{
    rx: RegExp;
    parentesco: string;
    rotuloSujeito: string;
    rotuloPosse: string;
  }> = [
    { rx: /\b(?:minha\s+)?esposa\b/, parentesco: 'esposa', rotuloSujeito: 'A sua esposa', rotuloPosse: 'da sua esposa' },
    { rx: /\bminha\s+mulher\b/, parentesco: 'esposa', rotuloSujeito: 'A sua esposa', rotuloPosse: 'da sua esposa' },
    { rx: /\b(?:meu\s+)?marido\b/, parentesco: 'marido', rotuloSujeito: 'O seu marido', rotuloPosse: 'do seu marido' },
    { rx: /\b(?:meu\s+)?esposo\b/, parentesco: 'marido', rotuloSujeito: 'O seu marido', rotuloPosse: 'do seu marido' },
    { rx: /\b(?:meu\s+)?filho\b/, parentesco: 'filho', rotuloSujeito: 'O seu filho', rotuloPosse: 'do seu filho' },
    { rx: /\b(?:minha\s+)?filha\b/, parentesco: 'filha', rotuloSujeito: 'A sua filha', rotuloPosse: 'da sua filha' },
    { rx: /\b(?:minha\s+)?mae\b/, parentesco: 'mãe', rotuloSujeito: 'A sua mãe', rotuloPosse: 'da sua mãe' },
    { rx: /\b(?:meu\s+)?pai\b/, parentesco: 'pai', rotuloSujeito: 'O seu pai', rotuloPosse: 'do seu pai' },
    { rx: /\b(?:minha\s+)?irma\b/, parentesco: 'irmã', rotuloSujeito: 'A sua irmã', rotuloPosse: 'da sua irmã' },
    { rx: /\b(?:meu\s+)?irmao\b/, parentesco: 'irmão', rotuloSujeito: 'O seu irmão', rotuloPosse: 'do seu irmão' },
    { rx: /\b(?:minha\s+)?namorada\b/, parentesco: 'namorada', rotuloSujeito: 'A sua namorada', rotuloPosse: 'da sua namorada' },
    { rx: /\b(?:meu\s+)?namorado\b/, parentesco: 'namorado', rotuloSujeito: 'O seu namorado', rotuloPosse: 'do seu namorado' },
    { rx: /\b(?:minha\s+)?amiga\b/, parentesco: 'amiga', rotuloSujeito: 'A sua amiga', rotuloPosse: 'da sua amiga' },
    { rx: /\b(?:meu\s+)?amigo\b/, parentesco: 'amigo', rotuloSujeito: 'O seu amigo', rotuloPosse: 'do seu amigo' },
    { rx: /\boutra\s+pessoa\b/, parentesco: 'acompanhante', rotuloSujeito: 'Essa pessoa', rotuloPosse: 'dessa pessoa' },
  ];

  // Exige contexto de agendamento/atendimento para "outra pessoa", "amigo", etc. não gerarem falsos positivos
  const temSinalParaTerceiro =
    /\b(?:para|pra|pro)\s+(?:a\s+|o\s+)?(?:minha|meu|outra|um|uma)\b|\b(?:para|pra)\s+(?:esposa|mulher|marido|esposo|filho|filha|mae|pai|irma|irmao|namorada|namorado|amigo|amiga|outra\s+pessoa)\b|\b(?:agendar|marcar|cortar|fazer)\b/.test(
      tNorm
    );
  if (!temSinalParaTerceiro) return null;

  for (const r of regras) {
    if (r.rx.test(tNorm)) {
      return {
        parentesco: r.parentesco,
        rotuloSujeito: r.rotuloSujeito,
        rotuloPosse: r.rotuloPosse,
      };
    }
  }
  return null;
};

const extrairNomeClienteAlvoParaAgendamento = (
  texto: string,
  produtos: Produto[]
): string | null => {
  const bruto = String(texto || '').trim();
  if (!bruto) return null;

  const rx = /\b(?:agendar|marcar|horario|horarios|vaga|vagas|atendimento|seria|quero\s+agendar|quero\s+marcar)\s+(?:para|pra|pro)\s+(?:a\s+|o\s+)?(.+)/i;
  const match = bruto.match(rx);
  if (!match || !match[1]) return null;

  // Corta trechos de data, horário ou profissional ("com a Graça") que venham após o nome
  let trecho = match[1]
    .split(/\s+(?:hoje|amanh[ãa]|depois|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|no\s+dia|dia\s+\d|na\s+pr[óo]xima|no\s+pr[óo]ximo|[àa]s?\s+\d{1,2}|de\s+manh[ãa]|[àa]\s+tarde|[àa]\s+noite|com\s+(?:a|o)?\s*\p{L})/iu)[0]
    .replace(/[.!?,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (trecho.length < 3 || trecho.length > 60) return null;

  const norm = normalizarTextoLimpo(trecho);
  if (!norm || norm.length < 3) return null;

  const tokensInvalidos = new Set([
    'mim', 'eu', 'mesmo', 'mesma', 'minha', 'meu', 'voce', 'nos', 'conta',
    'hoje', 'amanha', 'ontem', 'depois', 'agora', 'logo', 'semana', 'mes', 'dia',
    'manha', 'tarde', 'noite', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo',
    'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
    'confirmar', 'remarcar', 'cancelar', 'agendar', 'marcar', 'ver', 'saber', 'consultar',
    'pagar', 'finalizar', 'fechar', 'comprar', 'retirar', 'entrega', 'retirada',
    'atendimento', 'servico', 'servicos', 'horario', 'horarios', 'vaga', 'vagas', 'duvida', 'informacao',
    'essa', 'esse', 'esta', 'este', 'outra', 'outro', 'pessoa', 'alguem', 'cliente',
    'com', 'sem', 'qual', 'quais', 'que', 'uma', 'uns', 'umas', 'fazer', 'cortar', 'tirar'
  ]);
  const tokens = norm.split(' ').filter(Boolean);
  if (tokens.length === 0 || tokens.length > 5) return null;
  if (tokens.some((t) => tokensInvalidos.has(t) || /^\d+$/.test(t))) return null;

  // Não confundir nome de serviço do catálogo com nome de pessoa
  const trechoCompacto = compactarTextoComparacao(trecho);
  const pareceServico = (produtos || []).some((p) => {
    if (String(p.tipo_item || '').toLowerCase() !== 'servico') return false;
    const nComp = compactarTextoComparacao(p.nome || '');
    return nComp.length >= 4 && (nComp === trechoCompacto || nComp.includes(trechoCompacto) || trechoCompacto.includes(nComp));
  });
  if (pareceServico) return null;

  return trecho;
};

const sanitizarClienteComoProfissionalNaResposta = (
  texto: string,
  nomesClientesProibidos: string[],
  nomesProfissionaisValidos: string[]
): string => {
  if (!texto || nomesClientesProibidos.length === 0) return texto;
  const profsNormSet = new Set<string>();
  for (const np of nomesProfissionaisValidos) {
    const n = normalizarTextoLimpo(np);
    if (n) profsNormSet.add(n);
    const prim = n.split(' ')[0];
    if (prim && prim.length >= 3) profsNormSet.add(prim);
  }

  const substituto =
    nomesProfissionaisValidos.length > 0
      ? `com ${formatarListaEmProsaNatural(nomesProfissionaisValidos)}`
      : 'com um de nossos profissionais';

  let resultado = texto;
  const padroesProibidos = new Set<string>();
  for (const nome of nomesClientesProibidos) {
    const limpo = String(nome || '').trim();
    const norm = normalizarTextoLimpo(limpo);
    if (!norm || profsNormSet.has(norm)) continue;
    padroesProibidos.add(limpo);
    const primeiro = limpo.split(/\s+/)[0];
    const primeiroNorm = normalizarTextoLimpo(primeiro || '');
    if (primeiro && primeiroNorm.length >= 3 && !profsNormSet.has(primeiroNorm)) {
      padroesProibidos.add(primeiro);
    }
  }

  const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ordenados = Array.from(padroesProibidos).sort((a, b) => b.length - a.length);
  for (const alvo of ordenados) {
    const rx = new RegExp(`\\bcom\\s+(?:a\\s+|o\\s+)?\\*{0,2}${escapar(alvo)}\\*{0,2}\\b`, 'gi');
    resultado = resultado.replace(rx, substituto);
  }
  return resultado;
};

const PALAVRAS_COMUNS_APOS_COM = new Set([
  'gente', 'equipe', 'loja', 'nos', 'nossa', 'nosso', 'voce', 'voces',
  'agendamento', 'atendimento', 'servico', 'servicos', 'horario', 'horarios',
  'botao', 'card', 'profissional', 'profissionais', 'especialista', 'especialistas',
  'dia', 'data', 'mesma', 'mesmo', 'preferencia', 'segunda', 'terca', 'quarta',
  'quinta', 'sexta', 'sabado', 'domingo', 'amanha', 'hoje', 'mais', 'menos',
  'antecedencia', 'cuidado', 'carinho', 'atencao', 'desconto', 'valor', 'preco',
  'forma', 'opcao', 'ajuda', 'apoio', 'seguranca', 'qualidade', 'prazer', 'sucesso',
  'todos', 'todas', 'alguem', 'outro', 'outra', 'cliente', 'pessoal', 'casa',
  'cartão', 'cartao', 'pix', 'dinheiro', 'entrega', 'retirada', 'pagamento', 'cera', 'linha', 'laser'
]);

const sanitizarProfissionalInvalidoNaResposta = (
  texto: string,
  nomesProfissionaisValidos: string[],
  listaProfsCarregada: boolean
): string => {
  if (!texto || !listaProfsCarregada) return texto;

  const profsNormSet = new Set<string>();
  for (const np of nomesProfissionaisValidos) {
    const n = normalizarTextoLimpo(np);
    if (n) profsNormSet.add(n);
    const prim = n.split(' ')[0];
    if (prim && prim.length >= 2) profsNormSet.add(prim);
  }

  let nomeInvalidoDetectado: string | null = null;
  let resultado = texto.replace(
    /(,?\s*)\bcom\s+(?:a|o)\s+\*{0,2}([A-ZÀ-Ý][a-zà-ÿ]+(?:\s+[A-ZÀ-Ý][a-zà-ÿ]+)?)\*{0,2}(?=[,.;:!?)\s]|$)/g,
    (match, prefixo, nomeCitado) => {
      const nLimpo = normalizarTextoLimpo(nomeCitado);
      const primeiro = nLimpo.split(' ')[0];
      if (!nLimpo || PALAVRAS_COMUNS_APOS_COM.has(nLimpo) || PALAVRAS_COMUNS_APOS_COM.has(primeiro)) {
        return match;
      }
      if (profsNormSet.has(nLimpo) || (primeiro && profsNormSet.has(primeiro))) {
        return match;
      }
      nomeInvalidoDetectado = nomeCitado;
      return prefixo && prefixo.includes(',') ? ',' : '';
    }
  );

  if (nomeInvalidoDetectado) {
    resultado = resultado
      .replace(/^\s*(?:Perfeito!|Ótimo!|Claro!|Certo!)\s*/i, '')
      .replace(/,\s*,/g, ',')
      .replace(/\s+,/g, ',')
      .replace(/\s{2,}/g, ' ')
      .trim();
    const jaAvisoNaoEncontrado = /\bnao\s+encontrei\b/.test(normalizarTexto(resultado));
    if (!jaAvisoNaoEncontrado) {
      const prefixoAviso = `Não encontrei **${nomeInvalidoDetectado}** na nossa equipe.`;
      resultado = resultado ? `${prefixoAviso} ${resultado}` : prefixoAviso;
    }
  }

  return resultado;
};
const formatarRotuloCandidatoTerceiro = (cand: CandidatoClienteTerceiro): string => {
  if (cand.eh_pre_cadastro || !cand.telefone_exibicao) {
    return `**${cand.nome}** (pré-cadastro sem telefone confirmado)`;
  }
  return `**${cand.nome}** — ${cand.telefone_exibicao}`;
};

const chaveFoneticaNome = (str: string): string => {
  let s = normalizarTextoLimpo(str || '');
  if (!s) return '';
  s = s
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ch/g, 'x')
    .replace(/sh/g, 'x')
    .replace(/qu/g, 'k')
    .replace(/ck/g, 'k')
    .replace(/sc([ei])/g, 's$1')
    .replace(/xc([ei])/g, 's$1')
    .replace(/c([ei])/g, 's$1')
    .replace(/w/g, 'v')
    .replace(/y/g, 'i')
    .replace(/h/g, '')
    .replace(/([a-z0-9])\1+/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
};

const simplificarTermoParaLike = (str: string): string => {
  return normalizarTextoLimpo(str || '')
    .replace(/y/g, 'i')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/([a-z0-9])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
};

const gerarBigramasNome = (str: string): Set<string> => {
  const compacto = str.replace(/\s+/g, '');
  const set = new Set<string>();
  if (compacto.length < 2) {
    if (compacto) set.add(compacto);
    return set;
  }
  for (let i = 0; i < compacto.length - 1; i++) {
    set.add(compacto.slice(i, i + 2));
  }
  return set;
};

const calcularSimilaridadeDiceNome = (a: string, b: string): number => {
  const bgA = gerarBigramasNome(a);
  const bgB = gerarBigramasNome(b);
  if (bgA.size === 0 || bgB.size === 0) return 0;
  let inter = 0;
  for (const g of bgA) {
    if (bgB.has(g)) inter++;
  }
  return (2 * inter) / (bgA.size + bgB.size);
};

const calcularPontuacaoSemelhancaNome = (nomeBusca: string, nomeBanco: string): number => {
  const bLimpo = normalizarTextoLimpo(nomeBusca);
  const nLimpo = normalizarTextoLimpo(nomeBanco);
  if (!bLimpo || !nLimpo) return 0;
  if (bLimpo === nLimpo) return 1;

  const bFon = chaveFoneticaNome(nomeBusca);
  const nFon = chaveFoneticaNome(nomeBanco);
  if (bFon && nFon && bFon === nFon) return 0.97;

  if (nLimpo.includes(bLimpo) || (bLimpo.length >= 4 && bLimpo.includes(nLimpo))) {
    return 0.9;
  }
  if (bFon.length >= 4 && nFon.length >= 4 && (nFon.includes(bFon) || bFon.includes(nFon))) {
    return 0.86;
  }

  const tokensBusca = bFon.split(' ').filter((t) => t.length >= 2);
  const tokensBanco = nFon.split(' ').filter((t) => t.length >= 2);
  if (tokensBusca.length === 0 || tokensBanco.length === 0) return 0;

  let pontosToken = 0;
  let primeiroBate = false;
  for (let i = 0; i < tokensBusca.length; i++) {
    const tb = tokensBusca[i];
    let melhorToken = 0;
    for (let j = 0; j < tokensBanco.length; j++) {
      const tn = tokensBanco[j];
      if (tb === tn) {
        melhorToken = 1;
      } else if (tb.length >= 2 && tn.startsWith(tb)) {
        melhorToken = Math.max(melhorToken, 0.82);
      } else if (tn.length >= 2 && tb.startsWith(tn)) {
        melhorToken = Math.max(melhorToken, 0.78);
      } else {
        const diceTok = calcularSimilaridadeDiceNome(tb, tn);
        if (diceTok >= 0.55) {
          melhorToken = Math.max(melhorToken, diceTok);
        }
      }
    }
    if (i === 0 && melhorToken >= 0.72) primeiroBate = true;
    pontosToken += melhorToken;
  }

  const mediaBusca = pontosToken / tokensBusca.length;
  const diceGlobal = Math.max(
    calcularSimilaridadeDiceNome(bLimpo, nLimpo),
    calcularSimilaridadeDiceNome(bFon, nFon)
  );

  if (primeiroBate && tokensBusca.length >= 2 && pontosToken >= 1.5) {
    return Math.max(0.72, Math.min(0.92, mediaBusca * 0.85 + diceGlobal * 0.15));
  }
  return Math.max(diceGlobal, mediaBusca >= 0.75 ? mediaBusca : 0);
};

const extrairTelefoneDigitosMensagem = (texto: string): string => {
  const digitos = String(texto || '').replace(/\D/g, '');
  if (digitos.length >= 10 && digitos.length <= 13) return digitos;
  return '';
};

const buscarClientesPorNomeTerceiro = async (
  lojaId: string,
  nomeBusca: string,
  titularId?: string | null
): Promise<CandidatoClienteTerceiro[]> => {
  const digitosBusca = extrairTelefoneDigitosMensagem(nomeBusca);
  const nomeNorm = normalizarTextoLimpo(nomeBusca || '');
  if (!lojaId || (nomeNorm.length < 3 && digitosBusca.length < 10)) return [];

  const ehUuidValido = (v?: string | null): v is string =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

  const termosConsulta = new Set<string>();
  if (digitosBusca.length >= 10) {
    termosConsulta.add(digitosBusca);
  } else {
    termosConsulta.add(nomeNorm);
    const nomeSimplificado = simplificarTermoParaLike(nomeBusca);
    if (nomeSimplificado.length >= 3) termosConsulta.add(nomeSimplificado);

    const tokens = nomeNorm.split(' ').filter((t) => t.length >= 3);
    if (tokens.length > 0) {
      const primeiroSimplificado = simplificarTermoParaLike(tokens[0]);
      if (primeiroSimplificado.length >= 3) termosConsulta.add(primeiroSimplificado);
      if (tokens[0].length >= 3) termosConsulta.add(tokens[0]);
    }
  }

  const mapaEncontrados = new Map<string, { cand: CandidatoClienteTerceiro; score: number }>();

  const executarConsultaRpc = async (termo: string) => {
    const { data, error } = await supabase.rpc('rpc_buscar_clientes_por_nome_agendamento', {
      p_loja_id: lojaId,
      p_nome_busca: termo,
      p_cliente_titular_id: ehUuidValido(titularId) ? titularId : null,
    });

    if (error) {
      console.warn('[RubiCatalogo] Erro ao buscar cliente por nome:', error.message || error);
      return;
    }

    if (!Array.isArray(data)) return;
    for (const row of data as Array<Record<string, unknown>>) {
      const cand: CandidatoClienteTerceiro = {
        id: String(row.id),
        nome: String(row.nome || '').trim(),
        telefone_exibicao: String(row.telefone_exibicao || '').trim(),
        eh_pre_cadastro: Boolean(row.eh_pre_cadastro),
        endereco_bate: Boolean(row.endereco_bate),
      };
      const score =
        digitosBusca.length >= 10
          ? 1
          : calcularPontuacaoSemelhancaNome(nomeBusca, cand.nome);
      const anterior = mapaEncontrados.get(cand.id);
      if (!anterior || score > anterior.score) {
        mapaEncontrados.set(cand.id, { cand, score });
      }
    }
  };

  // Primeira tentativa: nome completo normalizado ou dígitos do telefone
  const listaTermos = Array.from(termosConsulta);
  await executarConsultaRpc(listaTermos[0]);

  // Fallback aproximado/fonético: apenas se a consulta principal não retornou resultados
  if (mapaEncontrados.size === 0 && listaTermos.length > 1) {
    for (let i = 1; i < listaTermos.length; i++) {
      await executarConsultaRpc(listaTermos[i]);
      if (mapaEncontrados.size > 0) break;
    }
  }

  return Array.from(mapaEncontrados.values())
    .filter((x) => digitosBusca.length >= 10 || x.score >= 0.58)
    .sort((a, b) => b.score - a.score || a.cand.nome.localeCompare(b.cand.nome, 'pt-BR'))
    .map((x) => x.cand);
};

const criarPreCadastroTerceiro = async (params: {
  lojaId: string;
  nome: string;
  parentesco?: string;
  titular?: Cliente | null;
  nomeTitularFallback?: string;
}): Promise<{ clienteId: string | null; clienteNome: string; clienteWhatsapp: string }> => {
  const { lojaId, nome, parentesco, titular, nomeTitularFallback } = params;
  const nomeLimpo = (nome || '').trim().replace(/\s+/g, ' ');
  const ehUuidValido = (v?: string | null): v is string =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

  const { data, error } = await supabase.rpc('rpc_criar_pre_cadastro_acompanhante', {
    p_loja_id: lojaId,
    p_nome: nomeLimpo,
    p_parentesco: parentesco || 'Acompanhante',
    p_cliente_titular_id: ehUuidValido(titular?.id) ? titular!.id : null,
    p_nome_titular: (titular?.nome || nomeTitularFallback || 'Cliente Titular').trim(),
    p_telefone_titular: (titular?.whatsapp || titular?.telefone || '').trim() || null,
  });

  if (error || !data) {
    console.warn('[RubiCatalogo] Falha ao criar pré-cadastro de terceiro via RPC:', error?.message || error);
    return {
      clienteId: null,
      clienteNome: nomeLimpo,
      clienteWhatsapp: '',
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    clienteId: row?.cliente_id ? String(row.cliente_id) : null,
    clienteNome: String(row?.cliente_nome || nomeLimpo).trim(),
    clienteWhatsapp: String(row?.cliente_telefone || '').trim(),
  };
};

const extrairIndiceEscolhaHomonimo = (pNorm: string, total: number): number | null => {
  const matchNum = pNorm.match(/\b(\d+)\b/);
  if (matchNum) {
    const num = Number(matchNum[1]);
    if (num >= 1 && num <= total) return num - 1;
  }
  const mapa: Record<string, number> = {
    primeiro: 0, primeira: 0, um: 0, uma: 0,
    segundo: 1, segunda: 1, dois: 1, duas: 1,
    terceiro: 2, terceira: 2, tres: 2,
    quarto: 3, quarta: 3, quatro: 3,
    quinto: 4, quinta: 4, cinco: 4,
  };
  for (const [palavra, idx] of Object.entries(mapa)) {
    if (idx < total && new RegExp(`\\b${palavra}\\b`).test(pNorm)) {
      return idx;
    }
  }
  return null;
};

const extrairNomePessoaResposta = (texto: string): string => {
  let limpo = (texto || '').trim();
  limpo = limpo
    .replace(/^(?:o\s+nome\s+(?:dela|dele|completo)?\s*(?:e|é|:)?\s*|ela\s+se\s+chama\s*|ele\s+se\s+chama\s*|se\s+chama\s*|pode\s+colocar\s*|coloca\s*|e\s+|é\s+)/i, '')
    .replace(/[.!?,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return limpo;
};

// [PEIXINHO 1] Helpers puros de escopo de módulo para pedidos híbridos (retirada vs. entrega + Frete Grátis)
const calcularBaseFreteGratisHibridoCatalogo = (params: {
  servico: Produto;
  valorServico: number;
  valorProdutosFisicos: number;
  loja: Loja;
  configShippingLoja?: LojaShippingConfig | null;
}): {
  freteGratisAtivo: boolean;
  freteGratisMinimo: number;
  subtotalElegivel: number;
  subtotalServicoLojaIgnorado: number;
  elegivelFreteGratis: boolean;
  faltaParaFreteGratis: number;
} => {
  const { servico, valorServico, valorProdutosFisicos, loja, configShippingLoja } = params;
  const ehServicoExterno = servico.local_prestacao_servico === 'externo';
  const subtotalElegivel = Number(
    (valorProdutosFisicos + (ehServicoExterno ? valorServico : 0)).toFixed(2)
  );
  const subtotalServicoLojaIgnorado = ehServicoExterno ? 0 : Number(valorServico.toFixed(2));
  const freteGratisAtivo = Boolean(
    configShippingLoja?.frete_gratis_ativo || loja.frete_gratis_ativo
  );
  const freteGratisMinimo = Number(
    configShippingLoja?.frete_gratis_valor_minimo || loja.frete_gratis_valor_minimo || 0
  );
  const elegivelFreteGratis = Boolean(
    freteGratisAtivo && freteGratisMinimo > 0 && subtotalElegivel >= freteGratisMinimo
  );
  const faltaParaFreteGratis =
    freteGratisAtivo && freteGratisMinimo > 0 && !elegivelFreteGratis
      ? Number((freteGratisMinimo - subtotalElegivel).toFixed(2))
      : 0;
  return {
    freteGratisAtivo,
    freteGratisMinimo,
    subtotalElegivel,
    subtotalServicoLojaIgnorado,
    elegivelFreteGratis,
    faltaParaFreteGratis
  };
};

const detectarModalidadeRecebimentoHibridoNoTexto = (
  texto: string
): ModalidadeRecebimentoHibrido | null => {
  const n = normalizarTexto(texto || '');
  if (!n) return null;
  if (/\b(retirar|retirada|junto\s+com\s+o\s+servico|pegar\s+na\s+loja|buscar\s+na\s+loja|no\s+balcao)\b/.test(n)) {
    return 'retirada';
  }
  if (/\b(quero\s+entrega|por\s+entrega|entregar|entrega|delivery|receber\s+em\s+casa)\b/.test(n)) {
    return 'entrega';
  }
  return null;
};

// [PEIXINHO 2] Helpers puros para pagamento em pedidos híbridos:
// - Nunca oferece Pix separado (Pix é pago dentro do Mercado Pago).
// - Fiado e Caderneta são mutuamente exclusivos (nunca os dois juntos).
// - Entrega sem aceita_pagamento_na_entrega não oferece pagamento na entrega.
const detectarDecisaoPagamentoHibridoNoTexto = (
  texto: string
): { decisao: DecisaoPagamentoHibrido | null; cartaoSemEspecificar: boolean } => {
  const n = normalizarTexto(texto || '');
  if (!n) return { decisao: null, cartaoSemEspecificar: false };

  if (/\b(mercado\s+pago|pagar\s+online|pagamento\s+online|online|pelo\s+link)\b/.test(n)) {
    return { decisao: 'mercado_pago', cartaoSemEspecificar: false };
  }
  if (/\bcaderneta\b/.test(n)) {
    return { decisao: 'caderneta', cartaoSemEspecificar: false };
  }
  if (/\bfiado\b/.test(n)) {
    return { decisao: 'fiado', cartaoSemEspecificar: false };
  }
  const temDebito = /\bdebito\b/.test(n);
  const temCredito = /\bcredito\b/.test(n);
  if (temDebito && !temCredito) {
    return { decisao: 'cartao_debito', cartaoSemEspecificar: false };
  }
  if (temCredito && !temDebito) {
    return { decisao: 'cartao_credito', cartaoSemEspecificar: false };
  }
  if (/\b(dinheiro|especie)\b/.test(n)) {
    return { decisao: 'dinheiro', cartaoSemEspecificar: false };
  }
  if (/\bcartao\b/.test(n)) {
    return { decisao: null, cartaoSemEspecificar: true };
  }
  if (/\b(pagar\s+na\s+loja|acertar\s+na\s+loja|na\s+loja|na\s+retirada)\b/.test(n)) {
    return { decisao: 'pagar_na_loja', cartaoSemEspecificar: false };
  }
  if (/\b(pagar\s+na\s+entrega|na\s+entrega|ao\s+receber|na\s+maquininha)\b/.test(n)) {
    return { decisao: 'pagar_na_entrega', cartaoSemEspecificar: false };
  }
  return { decisao: null, cartaoSemEspecificar: false };
};

const obterOpcoesPagamentoHibrido = (params: {
  modalidade: ModalidadeRecebimentoHibrido;
  loja: Loja;
  clienteAtual?: Cliente | null;
}): {
  opcoes: OpcaoRapidaRubiCatalogo[];
  cadernetaAtiva: boolean;
  fiadoAtivo: boolean;
  aceitaPagamentoNaEntrega: boolean;
} => {
  const { modalidade, loja, clienteAtual } = params;
  // Regra estrita: Caderneta e Fiado são mutuamente exclusivos
  const cadernetaAtiva = Boolean(loja.caderneta_ativa);
  const fiadoAtivo =
    !cadernetaAtiva &&
    Boolean(
      (loja as any)?.configuracoes_extras?.pagamentos?.fiado_ativo ||
        clienteAtual?.permite_fiado
    );
  const aceitaPagamentoNaEntrega = loja.aceita_pagamento_na_entrega === true;

  const opcoes: OpcaoRapidaRubiCatalogo[] = [
    {
      label: 'Pagar online (Mercado Pago)',
      mensagem: 'Pagar online (Mercado Pago)'
    }
  ];

  if (modalidade === 'retirada') {
    opcoes.push({
      label: 'Pagar na loja',
      mensagem: 'Pagar na loja'
    });
  } else if (aceitaPagamentoNaEntrega) {
    opcoes.push({
      label: 'Pagar na entrega',
      mensagem: 'Pagar na entrega'
    });
  }

  if (cadernetaAtiva) {
    opcoes.push({ label: 'Caderneta', mensagem: 'Caderneta' });
  } else if (fiadoAtivo) {
    opcoes.push({ label: 'Fiado', mensagem: 'Fiado' });
  }

  return {
    opcoes,
    cadernetaAtiva,
    fiadoAtivo,
    aceitaPagamentoNaEntrega
  };
};

const executarGravacaoAgendamentoCatalogoReal = async (params: {
  perguntaAtual: string;
  contexto: ContextoLojaCatalogo;
  produtos: Produto[];
  produtoAlvo: Produto | null;
}): Promise<RespostaRubiCatalogo> => {
  const { perguntaAtual, contexto, produtos, produtoAlvo } = params;
  const { loja, clienteAtual, nomeClienteAtual, historicoMensagens = [], ultimoProdutoSugerido } = contexto;
  const hojeYmd = obterHojeBrasilYmd();

  // 0. Recuperar pré-reserva ativa da sessão (memória ou banco via catalogo_sessao_id com expira_em > NOW())
  let preReservaResolvida: PreReservaAgendamentoAtiva | null = contexto.preReservaAtiva || null;
  if (
    (!preReservaResolvida || new Date(preReservaResolvida.expiraEmIso).getTime() <= Date.now()) &&
    contexto.catalogoSessaoId &&
    loja?.id
  ) {
    const preDb = await agendamentoService.buscarPreReservaAtivaCatalogo(
      loja.id,
      contexto.catalogoSessaoId
    );
    if (preDb) {
      const servDb = produtos.find((p) => p.id === preDb.produtoId);
      preReservaResolvida = {
        agendamentoId: preDb.agendamentoId,
        servicoId: preDb.produtoId,
        servicoNome: servDb?.nome || 'Serviço',
        profissionalId: preDb.profissionalId,
        profissionalNome:
          preReservaResolvida && preReservaResolvida.profissionalId === preDb.profissionalId
            ? preReservaResolvida.profissionalNome
            : '',
        dataYmd: preDb.dataAgendamento,
        horaInicio: preDb.horaInicio,
        horaFim: preDb.horaFim,
        expiraEmIso: preDb.expiraEm
      };
    }
  }

  // 1. Identificar serviço em foco (prioridade: pré-reserva ativa > produtoAlvo serviço > histórico)
  const servicoDaPreReserva = preReservaResolvida
    ? produtos.find((p) => p.id === preReservaResolvida!.servicoId) || null
    : null;
  const servicosFoco = servicoDaPreReserva
    ? [servicoDaPreReserva]
    : produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico'
      ? [produtoAlvo]
      : obterServicosEmFocoDoHistorico(
          [...historicoMensagens, { autor: 'cliente', texto: perguntaAtual }],
          produtos,
          ultimoProdutoSugerido
        );
  const servico = servicosFoco[0] || null;
  if (!servico) {
    return {
      texto: 'Antes de confirmar na agenda, qual serviço você gostaria de agendar?',
      produtosSugeridos: [],
    };
  }

  // 2. Resolver data e horário (prioriza pré-reserva ativa, salvo alteração explícita na mensagem atual)
  const mensagensRecentesDesc = [
    perguntaAtual,
    ...historicoMensagens.slice(-8).reverse().map((m) => m.texto || ''),
  ];

  const dataNaMsgAtual = extrairDataYmdDoTexto(perguntaAtual, hojeYmd);
  const horaNaMsgAtual = extrairHoraInicioDoTexto(perguntaAtual);
  const usandoDadosPreReserva = Boolean(preReservaResolvida && preReservaResolvida.servicoId === servico.id);

  let dataYmd: string | null = dataNaMsgAtual || (usandoDadosPreReserva ? preReservaResolvida!.dataYmd : null);
  let horaInicio: string | null = horaNaMsgAtual || (usandoDadosPreReserva ? preReservaResolvida!.horaInicio : null);
  for (const txt of mensagensRecentesDesc) {
    if (!dataYmd) dataYmd = extrairDataYmdDoTexto(txt, hojeYmd);
    if (!horaInicio) horaInicio = extrairHoraInicioDoTexto(txt);
    if (dataYmd && horaInicio) break;
  }

  if (!dataYmd) {
    return {
      texto: `Para finalizar o agendamento de **${servico.nome}**, para qual dia você gostaria de marcar?`,
      produtosSugeridos: [],
    };
  }
  if (!horaInicio) {
    return {
      texto: `Para confirmar **${servico.nome}** em ${formatarDataBrComDiaSemana(dataYmd)}, qual horário você prefere?`,
      produtosSugeridos: [],
    };
  }

  const duracaoMin = Number(servico.duracao_estimada_minutos || 30);
  const horaFim =
    usandoDadosPreReserva &&
    preReservaResolvida!.dataYmd === dataYmd &&
    preReservaResolvida!.horaInicio === horaInicio &&
    preReservaResolvida!.horaFim
      ? preReservaResolvida!.horaFim
      : somarMinutosHora(horaInicio, duracaoMin);

  // 3. Resolver profissional habilitado e validar disponibilidade real do horário
  const profissionais = await agendamentoService
    .listarProfissionaisHabilitadosPorServico(loja.id, servico.id)
    .catch(() => [] as UsuarioLoja[]);

  if (profissionais.length === 0) {
    return {
      texto: `Não encontrei profissionais habilitados no sistema para **${servico.nome}** no momento. Por favor, fale conosco pelo WhatsApp ou tente outro serviço.`,
      produtosSugeridos: [],
    };
  }

  const encontrarProfissionalNoTexto = (txt: string): UsuarioLoja | null => {
    const tNorm = normalizarTexto(txt || '');
    if (!tNorm) return null;
    for (const prof of profissionais) {
      const nomeCompletoNorm = normalizarTexto(prof.nome_completo || '');
      if (!nomeCompletoNorm) continue;
      if (new RegExp(`\\b${nomeCompletoNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(tNorm)) {
        return prof;
      }
      const primeiroNome = nomeCompletoNorm.split(/\s+/)[0] || '';
      if (
        primeiroNome.length >= 3 &&
        new RegExp(`\\b${primeiroNome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(tNorm)
      ) {
        return prof;
      }
    }
    return null;
  };

  let profissionalEscolhido: UsuarioLoja | null = null;
  for (const txt of mensagensRecentesDesc) {
    const encontrado = encontrarProfissionalNoTexto(txt);
    if (encontrado) {
      profissionalEscolhido = encontrado;
      break;
    }
  }

  const antecedenciaMinimaHoras = obterAntecedenciaMinimaAgendamentoHoras(loja);
  let livresNoHorarioParaFallback: string[] = [];
  const ignorarPreReservaPropriaId =
    preReservaResolvida && preReservaResolvida.servicoId === servico.id
      ? preReservaResolvida.agendamentoId
      : undefined;

  const montarMensagemIndisponibilidade = (paramsMsg: {
    motivo?: MotivoIndisponibilidadeSlot;
    mensagemReal?: string;
    nomeProfissional?: string;
    alternativos: string[];
  }): string => {
    const { motivo, mensagemReal, nomeProfissional, alternativos } = paramsMsg;
    const dataFmt = formatarDataBrComDiaSemana(dataYmd);
    const refProf = nomeProfissional ? ` com **${nomeProfissional}**` : '';
    const sufixoAlt =
      alternativos.length > 0
        ? ` Temos horários livres ${formatarHorariosPorTurnoNatural(alternativos)}. Qual deles você prefere?`
        : ' Gostaria de tentar outra data ou outro profissional?';

    if (motivo === 'erro_consulta') {
      return `${mensagemReal || 'Não foi possível consultar a agenda agora devido a uma falha técnica.'} Nada foi gravado — por favor, tente novamente em instantes.`;
    }
    if (motivo === 'antecedencia_minima') {
      return `${mensagemReal || `O horário das **${horaInicio}** não atende à antecedência mínima configurada.`}${sufixoAlt}`;
    }
    if (motivo === 'passado') {
      return `O horário das **${horaInicio}** em ${dataFmt} já passou.${sufixoAlt}`;
    }
    if (motivo === 'bloqueio_agenda') {
      return `${mensagemReal || `O profissional não está disponível${refProf} por um bloqueio ou ausência na agenda.`}${sufixoAlt}`;
    }
    if (motivo === 'fora_expediente') {
      return `${mensagemReal || `O horário das **${horaInicio}** está fora do expediente de atendimento em ${dataFmt}.`}${sufixoAlt}`;
    }
    return alternativos.length > 0
      ? `O horário das **${horaInicio}**${refProf} não está mais livre em ${dataFmt} (acabou de ser ocupado por outro cliente).${sufixoAlt}`
      : `Não há mais vagas livres${refProf} em ${dataFmt}. Gostaria de tentar outro dia ou outro profissional?`;
  };

  const mesmoSlotDaPreReserva = Boolean(
    preReservaResolvida &&
      contexto.catalogoSessaoId &&
      preReservaResolvida.servicoId === servico.id &&
      preReservaResolvida.dataYmd === dataYmd &&
      preReservaResolvida.horaInicio === horaInicio
  );

  if (mesmoSlotDaPreReserva && !profissionalEscolhido) {
    profissionalEscolhido =
      profissionais.find((p) => p.id === preReservaResolvida!.profissionalId) || null;
  }

  const pulaValidacaoExternaPorPreReservaPropria = Boolean(
    mesmoSlotDaPreReserva &&
      profissionalEscolhido &&
      profissionalEscolhido.id === preReservaResolvida!.profissionalId
  );

  if (pulaValidacaoExternaPorPreReservaPropria) {
    // A validação atômica (incluindo checagem de expiração e bloqueios) será feita em rpc_confirmar_pre_reserva_agendamento_catalogo.
  } else if (profissionalEscolhido) {
    const validacao = await agendamentoService.validarDisponibilidadeHorarioProfissional({
      lojaId: loja.id,
      produtoId: servico.id,
      profissionalId: profissionalEscolhido.id,
      dataStr: dataYmd,
      horaInicio,
      duracaoMinutos: duracaoMin,
      antecedenciaMinimaHoras,
      ignorarAgendamentoId: ignorarPreReservaPropriaId
    });
    if (!validacao.disponivel) {
      return {
        texto: montarMensagemIndisponibilidade({
          motivo: validacao.motivo,
          mensagemReal: validacao.mensagem,
          nomeProfissional: profissionalEscolhido.nome_completo,
          alternativos: validacao.horariosAlternativos
        }),
        produtosSugeridos: [],
      };
    }
  } else {
    let motivoPrincipal: MotivoIndisponibilidadeSlot | undefined;
    let mensagemPrincipal: string | undefined;
    let houveErroConsulta = false;
    let houveMotivoNaoOcupado = false;

    const prioridadeMotivo: Record<MotivoIndisponibilidadeSlot, number> = {
      ocupado: 6,
      antecedencia_minima: 5,
      passado: 4,
      bloqueio_agenda: 3,
      fora_expediente: 2,
      erro_consulta: 1
    };

    for (const prof of profissionais) {
      const validacao = await agendamentoService.validarDisponibilidadeHorarioProfissional({
        lojaId: loja.id,
        produtoId: servico.id,
        profissionalId: prof.id,
        dataStr: dataYmd,
        horaInicio,
        duracaoMinutos: duracaoMin,
        antecedenciaMinimaHoras,
        ignorarAgendamentoId: ignorarPreReservaPropriaId
      });
      if (validacao.disponivel) {
        profissionalEscolhido = prof;
        break;
      }
      if (validacao.motivo === 'erro_consulta') {
        houveErroConsulta = true;
      } else if (validacao.motivo && validacao.motivo !== 'ocupado') {
        houveMotivoNaoOcupado = true;
      }
      if (
        validacao.motivo &&
        (!motivoPrincipal || prioridadeMotivo[validacao.motivo] > prioridadeMotivo[motivoPrincipal])
      ) {
        motivoPrincipal = validacao.motivo;
        mensagemPrincipal = validacao.mensagem;
      }
      if (livresNoHorarioParaFallback.length === 0 && validacao.horariosAlternativos.length > 0) {
        livresNoHorarioParaFallback = validacao.horariosAlternativos;
      }
    }

    if (!profissionalEscolhido) {
      const motivoFinal: MotivoIndisponibilidadeSlot | undefined =
        houveErroConsulta && !houveMotivoNaoOcupado && motivoPrincipal !== 'ocupado'
          ? 'erro_consulta'
          : motivoPrincipal;
      return {
        texto: montarMensagemIndisponibilidade({
          motivo: motivoFinal,
          mensagemReal: mensagemPrincipal,
          alternativos: livresNoHorarioParaFallback
        }),
        produtosSugeridos: [],
      };
    }
  }

  if (!profissionalEscolhido) {
    return {
      texto: `Não encontrei um profissional disponível para **${servico.nome}** em ${formatarDataBrComDiaSemana(dataYmd)} às **${horaInicio}**. Gostaria de tentar outro horário?`,
      produtosSugeridos: [],
    };
  }

  // 4. Gravar pedido + agendamento reais no Supabase (mesma RPC/serviço de CatalogoPublico)
  const terceiroResolvido =
    contexto.estadoAgendamentoTerceiro?.etapa === 'resolvido'
      ? contexto.estadoAgendamentoTerceiro.terceiroSelecionado
      : null;

  const titularNome = (nomeClienteAtual || clienteAtual?.nome || 'Cliente').trim() || 'Cliente';
  const titularWhatsapp = (clienteAtual?.whatsapp || clienteAtual?.telefone || '').trim();
  const ehUuidValido = (v?: string | null): v is string =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
  const titularIdValido = ehUuidValido(clienteAtual?.id) ? clienteAtual!.id : null;

  // Para o agendamento, vincula ao cadastro do terceiro selecionado/pré-cadastrado (sem alterar o titular)
  const clienteNome = terceiroResolvido?.clienteNome?.trim() || titularNome;
  const clienteWhatsapp = terceiroResolvido
    ? (terceiroResolvido.clienteWhatsapp || '').trim()
    : titularWhatsapp;
  const clienteIdValido = terceiroResolvido
    ? (ehUuidValido(terceiroResolvido.clienteId) ? terceiroResolvido.clienteId : null)
    : titularIdValido;
  const valorServico = Number(
    servico.promocao_ativa && servico.preco_promocional && Number(servico.preco_promocional) > 0
      ? servico.preco_promocional
      : servico.preco_venda_varejo || 0
  );
  const agoraIso = new Date().toISOString();
  const tipoOperacao = servico.local_prestacao_servico === 'externo' ? 'entrega' : 'retirada';

  try {
    // Incluir produtos da sacola/carrinho no mesmo pedido do agendamento (sem duplicar o próprio serviço nem o mesmo produto_id/variacao_id)
    const mapaItensAdicionais = new Map<string, { produto: Produto; variacaoId: string | null; quantidade: number }>();
    for (const item of contexto.resumoCarrinho?.itens || []) {
      const prodMatch = item.produtoId
        ? produtos.find((p) => p.id === item.produtoId)
        : produtos.find((p) => normalizarTexto(p.nome) === normalizarTexto(item.nome));
      if (!prodMatch || prodMatch.id === servico.id) continue;
      const variacaoId = item.variacaoId || null;
      const chaveItem = `${prodMatch.id}::${variacaoId || ''}`;
      if (mapaItensAdicionais.has(chaveItem)) continue;
      mapaItensAdicionais.set(chaveItem, {
        produto: prodMatch,
        variacaoId,
        quantidade: Math.max(1, Number(item.quantidade || 1)),
      });
    }
    const itensAdicionaisCarrinho = Array.from(mapaItensAdicionais.values());

    const produtoIdsPedido = [servico.id, ...itensAdicionaisCarrinho.map((i) => i.produto.id)];
    const variacaoIdsPedido: Array<string | null> = [null, ...itensAdicionaisCarrinho.map((i) => i.variacaoId)];
    const quantidadesPedido = [1, ...itensAdicionaisCarrinho.map((i) => i.quantidade)];
    const valorItensAdicionais = itensAdicionaisCarrinho.reduce((acc, i) => {
      const precoItem = Number(
        i.produto.promocao_ativa && i.produto.preco_promocional && Number(i.produto.preco_promocional) > 0
          ? i.produto.preco_promocional
          : i.produto.preco_venda_varejo || 0
      );
      return acc + precoItem * i.quantidade;
    }, 0);
    const valorTotalEstimado = valorServico + valorItensAdicionais;

    // [PEIXINHO 1] Em pedidos híbridos (serviço + produto físico), exige escolha retirada vs. entrega antes de gravar/confirmar
    const produtosFisicosAdicionais = itensAdicionaisCarrinho.filter(
      (i) => String(i.produto.tipo_item || 'produto').toLowerCase() !== 'servico'
    );
    const valorProdutosFisicos = produtosFisicosAdicionais.reduce((acc, i) => {
      const precoItem = Number(
        i.produto.promocao_ativa && i.produto.preco_promocional && Number(i.produto.preco_promocional) > 0
          ? i.produto.preco_promocional
          : i.produto.preco_venda_varejo || 0
      );
      return acc + precoItem * i.quantidade;
    }, 0);
    const ehPedidoHibrido = produtosFisicosAdicionais.length > 0;
    const modalidadeEscolhida: ModalidadeRecebimentoHibrido | null = ehPedidoHibrido
      ? (detectarModalidadeRecebimentoHibridoNoTexto(perguntaAtual) ||
          contexto.modalidadeRecebimentoHibrido ||
          null)
      : null;

    const infoFreteGratisHibrido = ehPedidoHibrido
      ? calcularBaseFreteGratisHibridoCatalogo({
          servico,
          valorServico,
          valorProdutosFisicos,
          loja,
          configShippingLoja: contexto.configShippingLoja
        })
      : null;

    if (ehPedidoHibrido && !modalidadeEscolhida) {
      if (contexto.catalogoSessaoId && loja.id) {
        void agendamentoService.renovarPreReservaCatalogo(loja.id, contexto.catalogoSessaoId);
      }
      const resumoProds = produtosFisicosAdicionais
        .map((i) => `${i.quantidade}x ${i.produto.nome}`)
        .join(', ');
      const avisoFreteGratis = infoFreteGratisHibrido?.freteGratisAtivo && infoFreteGratisHibrido.freteGratisMinimo > 0
        ? infoFreteGratisHibrido.elegivelFreteGratis
          ? `\n\n🎁 Para entrega, sua base elegível (**R$ ${infoFreteGratisHibrido.subtotalElegivel.toFixed(2).replace('.', ',')}**) já atingiu o **Frete Grátis** (mínimo R$ ${infoFreteGratisHibrido.freteGratisMinimo.toFixed(2).replace('.', ',')}).`
          : `\n\n🚚 Para entrega, a base elegível para **Frete Grátis** é **R$ ${infoFreteGratisHibrido.subtotalElegivel.toFixed(2).replace('.', ',')}**${infoFreteGratisHibrido.subtotalServicoLojaIgnorado > 0 ? ' (serviço na loja não entra nessa soma)' : ''} — faltam **R$ ${infoFreteGratisHibrido.faltaParaFreteGratis.toFixed(2).replace('.', ',')}** para o mínimo de R$ ${infoFreteGratisHibrido.freteGratisMinimo.toFixed(2).replace('.', ',')}.`
        : '';

      // [PEIXINHO 2] Áudio curto sem ler nomes dos produtos no resumo híbrido
      const textoAudioHibridoMod =
        valorProdutosFisicos > 0
          ? `O total dos produtos ficou em R$ ${valorProdutosFisicos.toFixed(2).replace('.', ',')}. Antes de confirmar, você prefere retirar na loja junto com o serviço ou receber por entrega?`
          : 'Antes de confirmar seu pedido, você prefere retirar os produtos na loja junto com o serviço ou receber por entrega?';

      return {
        texto:
          `Antes de confirmar seu pedido, como você prefere receber os **produtos** (${resumoProds})?\n\n` +
          `• **Retirar na loja junto com o serviço** (${formatarDataBrComDiaSemana(dataYmd)} às ${horaInicio})\n` +
          `• **Receber por entrega**${avisoFreteGratis}`,
        produtosSugeridos: [],
        preReservaAtiva: preReservaResolvida,
        modalidadeRecebimentoHibrido: null,
        textoAudioCurto: textoAudioHibridoMod,
        opcoesRapidas: [
          {
            label: 'Retirar na loja junto com o serviço',
            mensagem: 'Retirar na loja junto com o serviço'
          },
          {
            label: 'Quero entrega',
            mensagem: 'Quero entrega'
          }
        ]
      };
    }

    const tipoOperacaoEfetivo = modalidadeEscolhida || tipoOperacao;
    const levarProdutoNoAtendimento = Boolean(ehPedidoHibrido && modalidadeEscolhida === 'retirada');

    // [PEIXINHO 2] Etapa de pagamento obrigatória após retirada/entrega em pedidos híbridos
    const detPgtoAtual = ehPedidoHibrido
      ? detectarDecisaoPagamentoHibridoNoTexto(perguntaAtual)
      : { decisao: null, cartaoSemEspecificar: false };
    let decisaoPgto: DecisaoPagamentoHibrido | null = ehPedidoHibrido
      ? (detPgtoAtual.decisao || contexto.decisaoPagamentoHibrido || null)
      : null;

    const opcoesPgtoConfig =
      ehPedidoHibrido && modalidadeEscolhida
        ? obterOpcoesPagamentoHibrido({
            modalidade: modalidadeEscolhida,
            loja,
            clienteAtual
          })
        : null;

    // Bloqueia escolhas não permitidas para a loja/modalidade
    if (ehPedidoHibrido && modalidadeEscolhida && opcoesPgtoConfig) {
      const entregaLocalPermitida =
        modalidadeEscolhida === 'retirada' || opcoesPgtoConfig.aceitaPagamentoNaEntrega;
      if (
        decisaoPgto &&
        ['pagar_na_entrega', 'cartao_credito', 'cartao_debito', 'dinheiro'].includes(decisaoPgto) &&
        !entregaLocalPermitida
      ) {
        decisaoPgto = null;
      }
      if (decisaoPgto === 'caderneta' && !opcoesPgtoConfig.cadernetaAtiva) {
        decisaoPgto = null;
      }
      if (decisaoPgto === 'fiado' && !opcoesPgtoConfig.fiadoAtivo) {
        decisaoPgto = null;
      }
    }

    const precisaEspecificarFormaPresencial =
      ehPedidoHibrido &&
      modalidadeEscolhida &&
      opcoesPgtoConfig &&
      (detPgtoAtual.cartaoSemEspecificar ||
        decisaoPgto === 'pagar_na_loja' ||
        decisaoPgto === 'pagar_na_entrega') &&
      (modalidadeEscolhida === 'retirada' || opcoesPgtoConfig.aceitaPagamentoNaEntrega);

    if (ehPedidoHibrido && modalidadeEscolhida && opcoesPgtoConfig && (!decisaoPgto || precisaEspecificarFormaPresencial)) {
      if (contexto.catalogoSessaoId && loja.id) {
        void agendamentoService.renovarPreReservaCatalogo(loja.id, contexto.catalogoSessaoId);
      }

      if (precisaEspecificarFormaPresencial) {
        const localTxt =
          modalidadeEscolhida === 'entrega' ? 'na entrega (maquininha)' : 'na loja';
        return {
          texto: `Perfeito! Para pagar **${localTxt}**, qual forma você prefere?\n\nDiferencie entre **Cartão de Débito**, **Cartão de Crédito** ou **Dinheiro**:`,
          produtosSugeridos: [],
          preReservaAtiva: preReservaResolvida,
          modalidadeRecebimentoHibrido: modalidadeEscolhida,
          decisaoPagamentoHibrido: decisaoPgto,
          opcoesRapidas: [
            { label: 'Cartão de Débito', mensagem: 'Cartão de Débito' },
            { label: 'Cartão de Crédito', mensagem: 'Cartão de Crédito' },
            { label: 'Dinheiro', mensagem: 'Dinheiro' }
          ]
        };
      }

      const rotuloMod =
        modalidadeEscolhida === 'retirada'
          ? 'Retirar na loja junto com o serviço'
          : 'Receber por entrega';
      // [PEIXINHO 1] Mensagem direta de Frete Grátis sobre a base elegível (produtos + serviço em domicílio)
      let blocoFreteEntregaHibrido = '';
      if (modalidadeEscolhida === 'entrega' && infoFreteGratisHibrido) {
        if (infoFreteGratisHibrido.elegivelFreteGratis) {
          blocoFreteEntregaHibrido = `Ótimo! Como o seu pedido atingiu **R$ ${infoFreteGratisHibrido.subtotalElegivel.toFixed(2).replace('.', ',')}**, você garantiu **Frete Grátis**!\n\n`;
        } else if (infoFreteGratisHibrido.freteGratisAtivo && infoFreteGratisHibrido.freteGratisMinimo > 0) {
          blocoFreteEntregaHibrido = `Para entrega, a base elegível atual é **R$ ${infoFreteGratisHibrido.subtotalElegivel.toFixed(2).replace('.', ',')}**${infoFreteGratisHibrido.subtotalServicoLojaIgnorado > 0 ? ' (serviço na loja não entra no frete grátis)' : ''} — faltam **R$ ${infoFreteGratisHibrido.faltaParaFreteGratis.toFixed(2).replace('.', ',')}** para **Frete Grátis** (mínimo R$ ${infoFreteGratisHibrido.freteGratisMinimo.toFixed(2).replace('.', ',')}).\n\n`;
        }
      }
      const listaOpcoesTxt = opcoesPgtoConfig.opcoes.map((o) => `• **${o.label}**`).join('\n');
      const notaSemEntrega =
        modalidadeEscolhida === 'entrega' && !opcoesPgtoConfig.aceitaPagamentoNaEntrega
          ? '\n\n*(Para esta modalidade de entrega, o pagamento na entrega não está disponível.)*'
          : '';

      return {
        texto:
          (blocoFreteEntregaHibrido || `Ótimo! Modalidade escolhida: **${rotuloMod}**.\n\n`) +
          `Como você prefere realizar o pagamento?\n${listaOpcoesTxt}${notaSemEntrega}`,
        produtosSugeridos: [],
        preReservaAtiva: preReservaResolvida,
        modalidadeRecebimentoHibrido: modalidadeEscolhida,
        decisaoPagamentoHibrido: null,
        opcoesRapidas: opcoesPgtoConfig.opcoes
      };
    }

    const statusPagamentoRpc =
      ehPedidoHibrido && decisaoPgto === 'mercado_pago'
        ? 'aguardando_pagamento'
        : ehPedidoHibrido && decisaoPgto === 'caderneta'
          ? 'caderneta'
          : ehPedidoHibrido && decisaoPgto === 'fiado'
            ? 'fiado'
            : 'pendente';
    const formaPagamentoCatalogoRpc =
      ehPedidoHibrido && decisaoPgto ? decisaoPgto : 'a_combinar';
    const ehVendaCadernetaRpc = Boolean(ehPedidoHibrido && decisaoPgto === 'caderneta');

    let pedidoId = '';
    let numeroPedido: number | string | null = null;
    let itemPedidoId: string | null = null;
    let valorTotalPedido = valorTotalEstimado;

    const { data: rpcPedidoRows, error: erroRpcPedido } = await supabase.rpc(
      'rpc_criar_pedido_catalogo_seguro',
      {
        p_loja_id: loja.id,
        p_produto_ids: produtoIdsPedido,
        p_variacao_ids: variacaoIdsPedido,
        p_quantidades: quantidadesPedido,
        p_cliente_id: titularIdValido,
        p_tabela_preco_solicitada: 'varejo',
        p_cupom_id: null,
        p_forma_entrega_id: null,
        p_valor_frete: 0,
        p_valor_taxa_domicilio: 0,
        p_levar_produto_no_atendimento: levarProdutoNoAtendimento,
        p_status_pagamento: statusPagamentoRpc,
        p_forma_pagamento_catalogo: formaPagamentoCatalogoRpc,
        p_eh_venda_caderneta: ehVendaCadernetaRpc,
        p_ciclo_referencia_caderneta: null,
        p_data_vencimento_fiado: null,
        p_endereco_entrega: null,
        p_observacoes: 'Agendamento confirmado via chat Rubi IA no Catálogo Online',
        p_nome_transportadora: null,
        p_servico_correios: null,
        p_tipo_operacao: tipoOperacaoEfetivo,
        p_cliente_nome_avulso: titularNome,
        p_cliente_telefone_avulso: titularWhatsapp || null,
        p_cliente_documento_avulso: clienteAtual?.numero_documento || null,
        p_cliente_email_avulso: clienteAtual?.email || null,
        p_data_venda: agoraIso,
      }
    );

    if (!erroRpcPedido && rpcPedidoRows) {
      const rpcRes = Array.isArray(rpcPedidoRows) ? rpcPedidoRows[0] : rpcPedidoRows;
      if (rpcRes?.pedido_id) {
        pedidoId = String(rpcRes.pedido_id);
        numeroPedido = rpcRes.numero_pedido ?? null;
        itemPedidoId = Array.isArray(rpcRes.itens_ids) && rpcRes.itens_ids[0] ? String(rpcRes.itens_ids[0]) : null;
        valorTotalPedido = Number(rpcRes.valor_total ?? valorTotalEstimado);
      }
    } else if (erroRpcPedido && erroRpcPedido.code !== 'PGRST202' && erroRpcPedido.code !== '42883') {
      logger.error('RubiCatalogoService', 'criar_pedido_agendamento_rpc', erroRpcPedido, { loja_id: loja.id });
      return {
        texto: 'Não foi possível concluir seu agendamento agora ao registrar o pedido na agenda. Por favor, tente novamente ou toque em **Agendar** no serviço.',
        produtosSugeridos: [],
      };
    }

    // Fallback se a RPC não estiver implantada no ambiente
    if (!pedidoId) {
      const { data: pedFallback, error: errPed } = await supabase
        .from('pedidos')
        .insert([
          {
            loja_id: loja.id,
            cliente_id: titularIdValido,
            origem: 'catalogo',
            status: 'pendente',
            status_pagamento: statusPagamentoRpc,
            forma_pagamento_catalogo: formaPagamentoCatalogoRpc,
            tabela_preco_aplicada: 'varejo',
            subtotal: valorTotalEstimado,
            subtotal_produtos: valorTotalEstimado,
            valor_frete: 0,
            valor_taxa_domicilio: 0,
            valor_desconto: 0,
            valor_total: valorTotalEstimado,
            saldo_devedor: valorTotalEstimado,
            tipo_operacao: tipoOperacaoEfetivo,
            levar_produto_no_atendimento: levarProdutoNoAtendimento,
            cliente_nome_avulso: titularNome,
            cliente_telefone_avulso: titularWhatsapp || null,
            observacoes: 'Agendamento confirmado via chat Rubi IA no Catálogo Online',
            data_venda: agoraIso,
            criado_em: agoraIso,
            atualizado_em: agoraIso,
          },
        ])
        .select('id, numero_pedido, valor_total')
        .single();

      if (errPed || !pedFallback?.id) {
        logger.error('RubiCatalogoService', 'criar_pedido_agendamento_fallback', errPed || new Error('Pedido fallback vazio'), { loja_id: loja.id });
        return {
          texto: 'Não foi possível registrar o seu agendamento no sistema agora. Verifique seus dados e tente novamente.',
          produtosSugeridos: [],
        };
      }

      pedidoId = String(pedFallback.id);
      numeroPedido = pedFallback.numero_pedido ?? null;
      valorTotalPedido = Number(pedFallback.valor_total ?? valorTotalEstimado);

      const { data: itemIns } = await supabase
        .from('itens_pedido')
        .insert([
          {
            loja_id: loja.id,
            pedido_id: pedidoId,
            produto_id: servico.id,
            tipo_item: 'servico',
            tabela_preco_utilizada: 'varejo',
            nome_produto: servico.nome,
            preco_custo_unitario: Number(servico.preco_custo || 0),
            preco_venda_unitario: valorServico,
            quantidade: 1,
            quantidade_solicitada: 1,
            unidade_medida: 'UN',
            tipo_unidade: 'un',
            subtotal: valorServico,
            criado_em: agoraIso,
          },
        ])
        .select('id')
        .single();
      itemPedidoId = itemIns?.id ? String(itemIns.id) : null;

      if (itensAdicionaisCarrinho.length > 0) {
        await supabase.from('itens_pedido').insert(
          itensAdicionaisCarrinho.map((it) => {
            const precoUnit = Number(
              it.produto.promocao_ativa && it.produto.preco_promocional && Number(it.produto.preco_promocional) > 0
                ? it.produto.preco_promocional
                : it.produto.preco_venda_varejo || 0
            );
            return {
              loja_id: loja.id,
              pedido_id: pedidoId,
              produto_id: it.produto.id,
              tipo_item: it.produto.tipo_item || 'produto',
              variacao_id: it.variacaoId,
              tabela_preco_utilizada: 'varejo',
              nome_produto: it.produto.nome,
              preco_custo_unitario: Number(it.produto.preco_custo || 0),
              preco_venda_unitario: precoUnit,
              quantidade: it.quantidade,
              quantidade_solicitada: it.quantidade,
              unidade_medida: 'UN',
              tipo_unidade: (it.produto.tipo_unidade || 'un').trim() || 'un',
              subtotal: precoUnit * it.quantidade,
              criado_em: agoraIso,
            };
          })
        );
      }
    }

    let confirmadoViaPreReserva = false;
    if (
      preReservaResolvida &&
      contexto.catalogoSessaoId &&
      preReservaResolvida.servicoId === servico.id &&
      preReservaResolvida.dataYmd === dataYmd &&
      preReservaResolvida.horaInicio === horaInicio
    ) {
      const resConfPre = await agendamentoService.confirmarPreReservaAgendamentoCatalogo({
        lojaId: loja.id,
        catalogoSessaoId: contexto.catalogoSessaoId,
        agendamentoId: preReservaResolvida.agendamentoId,
        pedidoId,
        itemPedidoId,
        clienteId: clienteIdValido,
        clienteNome,
        clienteWhatsapp,
      });

      if (resConfPre.sucesso) {
        confirmadoViaPreReserva = true;
      } else if (resConfPre.motivo === 'expirado_e_ocupado') {
        await supabase.from('itens_pedido').delete().eq('pedido_id', pedidoId).eq('loja_id', loja.id);
        await supabase.from('pedidos').delete().eq('id', pedidoId).eq('loja_id', loja.id);
        return {
          texto: `Como passaram mais de 5 minutos, o horário das **${horaInicio}** em ${formatarDataBrComDiaSemana(dataYmd)} acabou de ser reservado por outro cliente. Quer que eu busque outro horário livre?`,
          produtosSugeridos: [],
          preReservaAtiva: null,
        };
      }
    }

    if (!confirmadoViaPreReserva) {
      const agendamentoPayload: ItemAgendamentoInfo = {
        profissional_id: profissionalEscolhido.id,
        profissional_nome: profissionalEscolhido.nome_completo,
        modo_atendimento: servico.modo_atendimento === 'equipe' ? 'equipe' : 'individual',
        data_agendamento: dataYmd,
        hora_inicio: horaInicio,
        hora_fim: horaFim,
        modalidade_local: servico.local_prestacao_servico === 'externo' ? 'externo' : 'loja',
        cliente_id: clienteIdValido,
        cliente_nome_avulso: clienteNome,
        cliente_whatsapp_avulso: clienteWhatsapp || null,
        observacoes: 'Agendamento realizado pelo chat Rubi IA no Catálogo Online',
      };

      const resAg = await agendamentoService.criarAgendamentosPedidoCatalogo({
        loja,
        pedidoId,
        clienteId: clienteIdValido,
        clienteNome,
        clienteWhatsapp,
        enderecoEntregaSnapshot: null,
        itens: [
          {
            itemPedidoId,
            produto: servico,
            agendamento: agendamentoPayload,
          },
        ],
      });

      if (!resAg.inseridos || resAg.inseridos.length === 0) {
        logger.error('RubiCatalogoService', 'agendamentos_servicos_vazio', new Error(`Pedido ${numeroPedido || pedidoId} criado mas gravação em agendamentos_servicos retornou vazia`), { loja_id: loja.id });
        await supabase.from('itens_pedido').delete().eq('pedido_id', pedidoId).eq('loja_id', loja.id);
        await supabase.from('pedidos').delete().eq('id', pedidoId).eq('loja_id', loja.id);
        return {
          texto: 'Não foi possível gravar o horário na agenda do profissional agora (possível conflito ou permissão). Por favor, tente novamente ou toque em **Agendar** no serviço.',
          produtosSugeridos: [],
        };
      }
    }

    const resumoProdutosIncluidos =
      itensAdicionaisCarrinho.length > 0
        ? `\n• **Produtos incluídos:** ${itensAdicionaisCarrinho.map((i) => `${i.quantidade}x ${i.produto.nome}`).join(', ')}`
        : '';
    const linhaModalidadeHibrida = ehPedidoHibrido && modalidadeEscolhida
      ? `\n• **Recebimento dos produtos:** ${
          modalidadeEscolhida === 'retirada'
            ? 'Retirar na loja junto com o serviço'
            : infoFreteGratisHibrido?.elegivelFreteGratis
              ? 'Entrega (elegível a Frete Grátis)'
              : infoFreteGratisHibrido?.freteGratisAtivo && infoFreteGratisHibrido.freteGratisMinimo > 0
                ? `Entrega (faltam R$ ${infoFreteGratisHibrido.faltaParaFreteGratis.toFixed(2).replace('.', ',')} na base elegível para Frete Grátis)`
                : 'Entrega'
        }`
      : '';

    const statusPagamentoLabel =
      ehPedidoHibrido && decisaoPgto === 'mercado_pago'
        ? 'Aguardando pagamento'
        : ehPedidoHibrido && decisaoPgto === 'caderneta'
          ? 'Caderneta'
          : ehPedidoHibrido && decisaoPgto === 'fiado'
            ? 'Fiado'
            : ehPedidoHibrido && decisaoPgto === 'cartao_debito'
              ? `Cartão de Débito (${modalidadeEscolhida === 'entrega' ? 'na entrega' : 'na loja'})`
              : ehPedidoHibrido && decisaoPgto === 'cartao_credito'
                ? `Cartão de Crédito (${modalidadeEscolhida === 'entrega' ? 'na entrega' : 'na loja'})`
                : ehPedidoHibrido && decisaoPgto === 'dinheiro'
                  ? `Dinheiro (${modalidadeEscolhida === 'entrega' ? 'na entrega' : 'na loja'})`
                  : 'Pendente de pagamento';

    const urlPagarPedidoMp =
      ehPedidoHibrido && decisaoPgto === 'mercado_pago' && pedidoId
        ? `${typeof window !== 'undefined' ? window.location.origin : ''}/catalog/${loja.slug_catalogo || loja.id}?pagar_pedido=${pedidoId}`
        : null;
    const blocoLinkMercadoPago = urlPagarPedidoMp
      ? `\n\n[Pagar online (Mercado Pago)](${urlPagarPedidoMp})`
      : '';
    const textoAudioCurtoHibrido =
      ehPedidoHibrido && decisaoPgto === 'mercado_pago'
        ? 'Prontinho! Seu agendamento e seu pedido foram encaminhados. Deixei o botão de pagamento pelo Mercado Pago logo aqui acima.'
        : undefined;

    return {
      texto:
        (ehPedidoHibrido && decisaoPgto === 'mercado_pago'
          ? `Agendamento e pedido encaminhados! ✅\n\n`
          : `Agendamento confirmado com sucesso! ✅\n\n`) +
        (terceiroResolvido ? `• **Cliente:** ${clienteNome}\n` : '') +
        `• **Serviço:** ${servico.nome}\n` +
        `• **Profissional:** ${profissionalEscolhido.nome_completo}\n` +
        `• **Data:** ${formatarDataBrComDiaSemana(dataYmd)}\n` +
        `• **Horário:** ${horaInicio}` +
        resumoProdutosIncluidos +
        linhaModalidadeHibrida +
        `\n• **Valor:** R$ ${valorTotalPedido.toFixed(2).replace('.', ',')}` +
        (numeroPedido ? `\n• **Pedido:** #${numeroPedido} (${statusPagamentoLabel})` : '') +
        blocoLinkMercadoPago,
      produtosSugeridos: [],
      estadoAgendamentoTerceiro: null,
      preReservaAtiva: null,
      modalidadeRecebimentoHibrido: ehPedidoHibrido ? modalidadeEscolhida : undefined,
      decisaoPagamentoHibrido: ehPedidoHibrido ? decisaoPgto : undefined,
      textoAudioCurto: textoAudioCurtoHibrido,
      pedidoConfirmado: true,
    };
  } catch (err) {
    logger.error('RubiCatalogoService', 'gravar_pedido_agendamento_excecao', err, { loja_id: loja.id });
    return {
      texto: 'Ocorreu um erro ao registrar o seu agendamento no banco de dados. Nada foi confirmado ainda — por favor, tente novamente em instantes.',
      produtosSugeridos: [],
    };
  }
};

/**
 * Casa estritamente um termo falado pelo cliente contra os nomes dos produtos da loja ativa (produtos.nome).
 * Retorna null se não encontrar correspondência segura (evitando adicionar produto errado).
 */
export const casarProdutoEstritoPorNome = (
  termoFalado: string,
  produtosLoja: Produto[]
): Produto | null => {
  const ativos = (produtosLoja || []).filter(p => p.ativo !== false);
  if (ativos.length === 0) return null;

  const stopWordsItem = new Set([
    'de', 'do', 'da', 'dos', 'das', 'com', 'sem', 'um', 'uma', 'uns', 'umas',
    'kg', 'kilo', 'kilos', 'quilo', 'quilos', 'g', 'grama', 'gramas', 'ml', 'l',
    'litro', 'litros', 'un', 'und', 'unidade', 'unidades', 'pacote', 'pacotes',
    'pct', 'caixa', 'caixas', 'cx', 'fardo', 'fardos', 'garrafa', 'garrafas',
    'lata', 'latas', 'pote', 'potes', 'saco', 'sacos', 'item', 'itens', 'produto', 'produtos'
  ]);

  const tokens = normalizarTexto(termoFalado)
    .split(/[\s,.;:!?\-+()\/]+/)
    .filter(t => t.length >= 2 && !stopWordsItem.has(t) && !/^\d+(?:kg|g|ml|l)?$/.test(t));

  if (tokens.length === 0) return null;

  const tokensSing = tokens.map(singularizarPalavra);
  const termoUnidoSing = tokensSing.join(' ');

  let melhorProd: Produto | null = null;
  let melhorScore = 0;

  for (const prod of ativos) {
    const nomeNorm = normalizarTexto(prod.nome || '');
    if (!nomeNorm) continue;

    const palavrasProd = nomeNorm.split(/[\s,.;:!?\-+()\/]+/).filter(Boolean);
    const palavrasProdSing = palavrasProd.map(singularizarPalavra);
    const nomeUnidoSing = palavrasProdSing.join(' ');

    let score = 0;
    let matchesNoNome = 0;

    if (nomeUnidoSing === termoUnidoSing || nomeNorm === normalizarTexto(termoFalado)) {
      score += 200;
      matchesNoNome = tokensSing.length;
    }

    for (const tk of tokensSing) {
      if (palavrasProdSing.includes(tk) || palavrasProd.includes(tk)) {
        score += 80;
        matchesNoNome++;
        if (palavrasProdSing[0] === tk) {
          score += 35; // Bônus se for o substantivo principal do produto
        }
      } else if (
        tk.length >= 5 &&
        palavrasProdSing.some(
          p => p.length >= 5 && Math.abs(p.length - tk.length) <= 2 && (p.startsWith(tk) || tk.startsWith(p))
        )
      ) {
        score += 45;
        matchesNoNome++;
      }
    }

    // Exige que TODOS os tokens significativos buscados estejam no nome do produto (evita trocar "farinha de mandioca" por "farinha de milho")
    if (matchesNoNome === tokensSing.length && score > melhorScore && score >= 45) {
      melhorScore = score;
      melhorProd = prod;
    }
  }

  return melhorProd;
};

const MAPA_NUMEROS_EXTENSO: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10
};

/**
 * Analisa pedidos diretos ou listas de compras faladas pelo cliente
 * Ex: "Oi Rubi, bota 1kg de açaí, 1 abacaxi, dois açúcar"
 */
export const detectarPedidoListaSacola = (
  texto: string,
  produtosLoja: Produto[],
  ultimoSugerido?: Produto | null
): {
  ehIntencaoCompra: boolean;
  itensEncontrados: Array<{ produto: Produto; quantidade: number; termoOriginal: string }>;
  termosNaoEncontrados: string[];
} => {
  const tNorm = normalizarTexto(texto);

  // Não tratar como compra direta se for uma pergunta informativa ("gostaria de saber mais", "qual o preço", "como funciona")
  const ehPerguntaInformativa =
    /\b(gostaria\s+de\s+saber|quero\s+saber|queria\s+saber|saber\s+mais|me\s+fala|me\s+explica|como\s+funciona|para\s+que\s+serve|pra\s+que\s+serve|qual\s+o\s+preco|quanto\s+custa|quanto\s+ta|tem\s+foto|mostra\s+a\s+foto|quais\s+sao|quais\s+os)\b/.test(
      tNorm
    );
  if (ehPerguntaInformativa) {
    return { ehIntencaoCompra: false, itensEncontrados: [], termosNaoEncontrados: [] };
  }

  const temVerboCompra =
    /\b(bota|botar|bote|coloca|colocar|coloque|poe|ponha|adiciona|adicionar|adicione|inclui|incluir|separa|separar|me\s+ve|me\s+da|quero\s+levar|vou\s+levar|vou\s+querer|compra\s+esse|na\s+cesta|na\s+sacola|no\s+carrinho)\b/.test(
      tNorm
    );

  // Também aceita "quero 1kg de açaí, 1 abacaxi..." ou "quero farinha de mandioca" / "tem açaí"
  const temQueroOuBuscaDireta =
    /\b(quero|queria|preciso\s+de|me\s+manda|manda|procuro|procurando|tem|vende)\s+[a-z0-9]{2,}/.test(tNorm) &&
    !/\b(entrega|frete|pagamento|pagar|atacado|discreta|discreto|embalagem|cupom|desconto|cadastro|cadastrar|pedido|mais\s+vendidos|novidades)\b/.test(
      tNorm
    );

  if (!temVerboCompra && !temQueroOuBuscaDireta) {
    return { ehIntencaoCompra: false, itensEncontrados: [], termosNaoEncontrados: [] };
  }

  // 1. Checar referência anafórica simples ("adiciona esse", "coloca ele na cesta", "quero esse")
  const ehAnaforico =
    /\b(esse|este|essa|esta|ele|ela|desse|deste|primeiro|primeira|segundo|segunda|terceiro|terceira)\b/.test(tNorm) &&
    !/\b(acai|abacaxi|acucar|arroz|feijao|oleo|gel|vibrador|lubrificante|cerveja|refrigerante)\b/.test(tNorm);

  if (ehAnaforico && ultimoSugerido) {
    let qtdAnaforica = 1;
    const mNum = tNorm.match(/\b(\d+|um|uma|dois|duas|tres|quatro|cinco)\b/);
    if (mNum && mNum[1]) {
      qtdAnaforica = MAPA_NUMEROS_EXTENSO[mNum[1]] || parseInt(mNum[1], 10) || 1;
    }
    return {
      ehIntencaoCompra: true,
      itensEncontrados: [{ produto: ultimoSugerido, quantidade: qtdAnaforica, termoOriginal: ultimoSugerido.nome }],
      termosNaoEncontrados: []
    };
  }

  // 2. Limpar saudações iniciais ("Oi Rubi", "Olá Rubi") e sufixos de cesta/carrinho
  let corpoLista = texto
    .replace(/^(?:oi|ol[aá]|ei|bom\s+dia|boa\s+tarde|boa\s+noite)?[\s,.:!]*?(?:rubi|ruby|rubie|rubee)?[\s,.:!]+/i, '')
    .replace(/\b(?:na\s+minha\s+cesta|na\s+cesta|na\s+minha\s+sacola|na\s+sacola|no\s+meu\s+carrinho|no\s+carrinho|de\s+compras|ai\s+pra\s+mim|pra\s+mim|para\s+mim|por\s+favor)\b/gi, '')
    .trim();

  // Remover verbo de comando no início da frase
  corpoLista = corpoLista
    .replace(
      /^(?:voc[eê]s\s+t[eê]m|voce\s+tem|tem|vende|bota|botar|bote|coloca|colocar|coloque|p[oõ]e|ponha|adiciona|adicionar|adicione|inclui|incluir|separa|separar|me\s+v[eê]|me\s+d[aá]|quero\s+levar|vou\s+levar|vou\s+querer|quero|queria|preciso\s+de|procuro|procurando|me\s+manda|manda)\s+/i,
      ''
    )
    .replace(/[?!.]+$/g, '')
    .trim();

  // Dividir os itens da lista por vírgula, ponto-e-vírgula ou conectivo "e" / "mais"
  const segmentos = corpoLista
    .split(/(?:,|;|\s+e\s+|\s+mais\s+|\s+tamb[eé]m\s+)/i)
    .map(s => s.trim())
    .filter(s => s.length >= 2);

  const itensEncontrados: Array<{ produto: Produto; quantidade: number; termoOriginal: string }> = [];
  const termosNaoEncontrados: string[] = [];

  for (const segBruto of segmentos) {
    // Limpar verbos repetidos no segmento (ex: "e coloca 1 abacaxi")
    const seg = segBruto
      .replace(
        /^(?:bota|botar|bote|coloca|colocar|coloque|p[oõ]e|ponha|adiciona|adicionar|adicione|inclui|incluir|separa|separar|me\s+v[eê]|me\s+d[aá]|quero)\s+/i,
        ''
      )
      .trim();
    if (!seg) continue;

    // Extrair quantidade e unidade opcional no início do segmento (ex: "1kg de açaí", "2 açúcares", "dois açúcar")
    let quantidade = 1;
    let restoNome = seg;

    const matchQtdInicio = seg.match(
      /^(\d+|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez)\s*(kg|kilos?|quilos?|g|gramas?|ml|l|litros?|un|und|unidades?|pacotes?|pct|caixas?|fardos?|garrafas?|latas?|potes?)?\s*(?:de\s+)?(.+)$/i
    );

    if (matchQtdInicio) {
      const qtdRaw = normalizarTexto(matchQtdInicio[1]);
      const unidadeRaw = normalizarTexto(matchQtdInicio[2] || '');
      restoNome = matchQtdInicio[3].trim();

      const numVal = MAPA_NUMEROS_EXTENSO[qtdRaw] || parseInt(qtdRaw, 10) || 1;
      // Se for medida em gramas/ml (ex: 500g) ou 1kg, adiciona 1 unidade; se for > 1 (ex: 2 pacotes, dois açúcar), usa numVal
      if (unidadeRaw === 'g' || unidadeRaw === 'grama' || unidadeRaw === 'gramas' || unidadeRaw === 'ml') {
        quantidade = 1;
      } else if (numVal > 0 && numVal <= 50) {
        quantidade = numVal;
      }
    } else {
      // Remover artigo inicial solto ("o açaí", "a cerveja")
      restoNome = seg.replace(/^(?:o|a|os|as)\s+/i, '').trim();
    }

    if (!restoNome || restoNome.length < 2) continue;

    const prodMatch = casarProdutoEstritoPorNome(restoNome, produtosLoja);
    if (prodMatch) {
      // Se mencionou ex: "2kg" mas o nome do produto já é de "2kg", quantidade = 1
      const existente = itensEncontrados.find(i => i.produto.id === prodMatch.id);
      if (existente) {
        existente.quantidade += quantidade;
      } else {
        itensEncontrados.push({
          produto: prodMatch,
          quantidade,
          termoOriginal: restoNome
        });
      }
    } else {
      termosNaoEncontrados.push(restoNome);
    }
  }

  if (itensEncontrados.length === 0 && termosNaoEncontrados.length === 0) {
    return { ehIntencaoCompra: false, itensEncontrados: [], termosNaoEncontrados: [] };
  }

  return {
    ehIntencaoCompra: true,
    itensEncontrados,
    termosNaoEncontrados
  };
};

/**
 * Detecta comando de voz/texto para adicionar produto à sacola (compatibilidade)
 */
export const detectarComandoSacola = (
  texto: string,
  produtosContexto: Produto[],
  ultimoSugerido?: Produto | null
): { produto: Produto; quantidade: number } | null => {
  const resultado = detectarPedidoListaSacola(texto, produtosContexto, ultimoSugerido);
  if (resultado.ehIntencaoCompra && resultado.itensEncontrados.length > 0) {
    return {
      produto: resultado.itensEncontrados[0].produto,
      quantidade: resultado.itensEncontrados[0].quantidade
    };
  }
  return null;
};

/**
 * Detecta dados de cadastro (Nome, Telefone, Endereço) na conversa
 */
export const detectarDadosCadastroNaMensagem = (
  texto: string,
  nomeJaConhecido?: string
): { nome?: string; telefone?: string; endereco?: string } => {
  const dados: { nome?: string; telefone?: string; endereco?: string } = {};

  // 1. Detectar Nome
  if (!nomeJaConhecido) {
    const padroesNome = [
      /(?:me chamo|meu nome e|sou o|sou a|pode me chamar de|chamar de)\s+([A-Za-zÀ-ÿ]{2,}(?:\s+[A-Za-zÀ-ÿ]{2,})?)/i,
      /^([A-Za-zÀ-ÿ]{2,}(?:\s+[A-Za-zÀ-ÿ]{2,})?)$/
    ];

    for (const regex of padroesNome) {
      const match = texto.trim().match(regex);
      if (match && match[1]) {
        const possivelNome = match[1].trim();
        // Evitar falsos positivos como "oi", "ola", "bom dia", "opa"
        const termosIgnorar = [
          'ola', 'oi', 'oie', 'opa', 'ei', 'e ai', 'eai', 'fala', 'salve',
          'bom dia', 'boa tarde', 'boa noite', 'sim', 'nao', 'quero',
          'tudo bem', 'tudo bom', 'beleza', 'rubi'
        ];
        if (
          !termosIgnorar.includes(normalizarTexto(possivelNome)) &&
          !ehSaudacaoCurtaCatalogo(possivelNome)
        ) {
          dados.nome = possivelNome;
          break;
        }
      }
    }
  }

  // 2. Detectar Telefone / WhatsApp (ex: (85) 98888-7777 ou 85988887777)
  const telMatch = texto.match(/(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[-\s]?\d{4}/);
  if (telMatch && telMatch[0]) {
    const telLimpo = telMatch[0].replace(/\D/g, '');
    if (telLimpo.length >= 8) {
      dados.telefone = telLimpo;
    }
  }

  // 3. Detectar Endereço (ex: "Rua Bélgica, 945", "Av. Brasil 100", "Rua das Flores")
  const regexEndereco = /(?:rua|avenida|av|alameda|travessa|rodovia|estrada|praca|residencial|apto|bairro)\s+[^,\n]+(?:\s*,\s*\d+)?/i;
  const matchEnd = texto.match(regexEndereco);
  if (matchEnd && matchEnd[0]) {
    dados.endereco = matchEnd[0].trim();
  }

  return dados;
};

/**
 * Extrai e sincroniza os produtos recomendados pela IA na resposta.
 * Garante 100% de coerência entre os produtos falados no áudio/texto e os cards na tela.
 */
export const extrairProdutosDaResposta = (
  textoResposta: string,
  produtosCatalogo: Produto[],
  produtosFallback: Produto[] = []
): { textoLimpo: string; produtos: Produto[] } => {
  let textoLimpo = textoResposta;
  const produtosEncontrados: Produto[] = [];
  const idsAdicionados = new Set<string>();

  // 1. Procurar tag explícita [PRODUTOS_RECOMENDADOS: id1, id2, ...] ou [PRODUTOS: ...] (inclusive se truncada no final)
  const tagRegex = /\[PRODUTOS(?:_RECOMENDADOS)?:\s*([^\]]*)(?:\]|$)/i;
  const tagMatch = textoLimpo.match(tagRegex);
  if (tagMatch) {
    const idsString = tagMatch[1] || '';
    textoLimpo = textoLimpo.replace(tagMatch[0], '').trim();

    const ids = idsString.split(/[\s,;|]+/).map(id => id.replace(/[^a-zA-Z0-9-]/g, '').trim()).filter(Boolean);
    for (const id of ids) {
      const prod = produtosCatalogo.find(p => p.id.toLowerCase() === id.toLowerCase());
      if (prod && !idsAdicionados.has(prod.id)) {
        produtosEncontrados.push(prod);
        idsAdicionados.add(prod.id);
      }
    }
  }

  // 2. Se a tag não trouxe produtos suficientes, buscar menções exatas ao nome completo dos produtos no texto
  if (produtosEncontrados.length === 0) {
    const textoNorm = normalizarTexto(textoLimpo);
    for (const prod of produtosCatalogo) {
      if (prod.ativo === false) continue;
      const nomeNorm = normalizarTexto(prod.nome || '');
      if (nomeNorm.length >= 4 && textoNorm.includes(nomeNorm)) {
        if (!idsAdicionados.has(prod.id)) {
          produtosEncontrados.push(prod);
          idsAdicionados.add(prod.id);
          if (produtosEncontrados.length >= 6) break;
        }
      }
    }
  }

  // 3. Retorna apenas os produtos efetivamente recomendados na resposta (sem forçar produtos aleatórios se não foram pedidos)
  const produtosFinais = produtosEncontrados.length > 0
    ? produtosEncontrados.slice(0, 6)
    : (produtosFallback.length > 0 ? produtosFallback.slice(0, 6) : []);

  // Limpar conectivos ou pontuações suspensas que possam ter ficado no final
  textoLimpo = textoLimpo.replace(/\s+(e|ou|com|de|para|que)\s*$/i, '.').trim();
  if (!/[.!?*)\]]$/.test(textoLimpo) && textoLimpo.length > 20) {
    textoLimpo = textoLimpo.replace(/[,;:\s]+$/, '') + '.';
  }

  return { textoLimpo, produtos: produtosFinais };
};

/**
 * Gera a resposta inteligente sobre entrega e retirada analisando a configuração real da loja.
 * Reconhece integrações ativas (Uber Direct, Melhor Envio), frete próprio com valor fixo ou cotação manual na hora.
 */
export const formatarRespostaEntregaInteligente = async (
  contexto: ContextoLojaCatalogo
): Promise<RespostaRubiCatalogo> => {
  const { loja, formasEntrega = [] } = contexto;
  const nomeLoja = loja.nome_fantasia || 'nossa loja';

  // 1. Obter a configuração especializada de envio (da prop ou do banco via ShippingOrchestrator)
  let shippingConfig = contexto.configShippingLoja;
  if (!shippingConfig) {
    try {
      shippingConfig = await ShippingOrchestrator.buscarConfigLoja(loja.id);
    } catch (e) {
      console.warn('[rubiCatalogoService] Falha ao carregar shippingConfig:', e);
    }
  }

  // 2. Diagnóstico das capacidades ativas de envio
  const temUber = Boolean(shippingConfig?.uber_ativo && shippingConfig?.uber_client_id);
  const temMelhorEnvio = Boolean(shippingConfig?.melhor_envio_ativo && shippingConfig?.melhor_envio_token);
  const temIntegracaoAutomatica = temUber || temMelhorEnvio;

  const permiteRetirada = Boolean(
    shippingConfig?.permite_retirada_loja ||
    shippingConfig?.retirada_balcao_ativa ||
    formasEntrega.some(f => f.tipo === 'retirada' && f.ativo !== false)
  );

  const freteProprioConfig = Boolean(shippingConfig?.frete_proprio_ativo);
  const temFormaFreteProprio = formasEntrega.some(
    f => (f.tipo === 'frota_propria' || f.tipo === 'motoboy') && f.ativo !== false
  );
  const freteProprioAtivo = freteProprioConfig || temFormaFreteProprio;
  const tipoCobrancaProprio = shippingConfig?.frete_proprio_tipo_cobranca || 'manual';
  const valorFixoProprio = Number(shippingConfig?.frete_proprio_valor_padrao || 0);

  const freteGratisAtivo = Boolean(
    shippingConfig?.frete_gratis_ativo || loja.frete_gratis_ativo
  );
  const freteGratisValorMinimo = Number(
    shippingConfig?.frete_gratis_valor_minimo || loja.frete_gratis_valor_minimo || 0
  );

  let endTexto = '';
  if (loja.endereco_logradouro) {
    endTexto = ` (${loja.endereco_logradouro}, ${loja.endereco_numero || 'S/N'}${loja.endereco_bairro ? ` - ${loja.endereco_bairro}` : ''})`;
  }

  // 3. Montagem direta e concisa da resposta baseada nas configurações reais da loja
  const opcoesEntrega: string[] = [];
  if (permiteRetirada) {
    opcoesEntrega.push(`**Retirada na loja** (grátis)${endTexto}`);
  }
  if (temUber) {
    opcoesEntrega.push('**Entrega Expressa (Uber/Motoboy)**');
  }
  if (temMelhorEnvio) {
    opcoesEntrega.push('**Correios e Transportadoras**');
  }
  if (freteProprioAtivo) {
    if (tipoCobrancaProprio === 'fixo' && valorFixoProprio > 0) {
      opcoesEntrega.push(`**Entrega Própria** (taxa fixa de R$ ${valorFixoProprio.toFixed(2)})`);
    } else if (tipoCobrancaProprio === 'gratis') {
      opcoesEntrega.push('**Entrega Própria Gratuita**');
    } else {
      opcoesEntrega.push('**Entrega Própria Local**');
    }
  }
  if (opcoesEntrega.length === 0) {
    opcoesEntrega.push('**Entrega combinada direto pelo WhatsApp** após fechar o pedido');
  }

  let resposta = `Na **${nomeLoja}** contamos com ${opcoesEntrega.join(', ')}.`;
  if (freteGratisAtivo && freteGratisValorMinimo > 0) {
    resposta += ` Temos **Frete Grátis** nas compras a partir de **R$ ${freteGratisValorMinimo.toFixed(2)}**!`;
  } else {
    resposta += ` Você escolhe como prefere receber ao finalizar sua cesta!`;
  }

  return { texto: resposta };
};

/**
 * Identifica perguntas amplas de portfólio (sem pedido de recomendação nem item específico).
 */
const detectarPerguntaPortfolioAmpla = (
  pNorm: string
): { ehAmpla: boolean; foco: 'servicos' | 'produtos' | 'geral' } => {
  if (!pNorm) return { ehAmpla: false, foco: 'geral' };

  if (/\b(recomend|indica|melhor\s+para|qual\s+(?:voce|vc)\s+sugere|o\s+que\s+(?:voce|vc)\s+sugere)\b/.test(pNorm)) {
    return { ehAmpla: false, foco: 'geral' };
  }

  const padroesServicos = [
    /\bquais\s+(?:os\s+)?servicos\b/,
    /\bquais\s+(?:os\s+)?procedimentos\b/,
    /\bquais\s+atendimentos\b/,
    /\bo\s+que\s+(?:voces|vcs)\s+(?:fazem|oferecem|realizam|atendem)\b/,
    /\bque\s+(?:servicos|procedimentos)\s+(?:voces|vcs)\s+(?:tem|oferecem|fazem)\b/,
    /\b(?:lista|menu|catalogo)\s+de\s+(?:servicos|procedimentos)\b/,
    /\bservicos\s+(?:disponiveis|oferecidos|da\s+loja)\b/,
  ];
  if (padroesServicos.some((rx) => rx.test(pNorm))) {
    return { ehAmpla: true, foco: 'servicos' };
  }

  const padroesProdutos = [
    /\bquais\s+(?:os\s+)?produtos\b/,
    /\bque\s+produtos\s+(?:voces|vcs)\s+(?:tem|vendem|oferecem)\b/,
    /\bo\s+que\s+(?:voces|vcs)\s+vendem\b/,
    /\b(?:lista|catalogo)\s+de\s+produtos\b/,
    /\bprodutos\s+(?:disponiveis|da\s+loja)\b/,
  ];
  if (padroesProdutos.some((rx) => rx.test(pNorm))) {
    return { ehAmpla: true, foco: 'produtos' };
  }

  const padroesGerais = [
    /\bquais\s+(?:as\s+)?categorias\b/,
    /\bo\s+que\s+(?:voces|vcs)\s+tem\b/,
    /\b(?:ver|mostrar|quais\s+sao\s+as\s+opcoes\s+do)\s+catalogo\b/,
  ];
  if (padroesGerais.some((rx) => rx.test(pNorm))) {
    return { ehAmpla: true, foco: 'geral' };
  }

  return { ehAmpla: false, foco: 'geral' };
};

const obterResumoDisponibilidadeServico = async (
  loja: Loja,
  produto: Produto
): Promise<{ textoDisponibilidade: string; textoLocal: string; nomesProfs: string[] }> => {
  const textoLocal =
    produto.local_prestacao_servico === 'externo'
      ? 'Em domicílio (no endereço do cliente)'
      : produto.local_prestacao_servico === 'ambos'
      ? 'Realizado presencialmente na loja / salão ou em domicílio'
      : 'Realizado presencialmente na loja / salão';

  try {
    const profs = await agendamentoService
      .listarProfissionaisHabilitadosPorServico(loja.id, produto.id)
      .catch(() => [] as UsuarioLoja[]);
    const nomesProfs = profs
      .map((pr) => (pr?.nome_completo || '').trim())
      .filter(Boolean)
      .slice(0, 6);
    const disp = await Promise.race([
      agendamentoService.buscarProximaDisponibilidadeServico(
        loja.id,
        produto.id,
        Number(produto.duracao_estimada_minutos || 30),
        2,
        profs.length > 0 ? profs : undefined,
        obterAntecedenciaMinimaAgendamentoHoras(loja)
      ),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500))
    ]);

    const sufixoProfs =
      nomesProfs.length > 0 ? ` com ${formatarListaEmProsaNatural(nomesProfs)}` : '';

    if (disp && disp.disponivelHoje && disp.primeiroHorario) {
      const listaHorarios =
        disp.horariosExemplo && disp.horariosExemplo.length > 0
          ? disp.horariosExemplo
          : [disp.primeiroHorario];
      const horariosTexto = formatarHorariosPorTurnoNatural(listaHorarios);
      return {
        textoLocal,
        nomesProfs,
        textoDisponibilidade: `Para hoje, horários livres${sufixoProfs}: ${horariosTexto}.`,
      };
    }

    if (disp && disp.dataFormatada && disp.primeiroHorario) {
      const ymdProx = converterDataBrParaYmd(disp.dataFormatada);
      const dataRelProx = ymdProx
        ? formatarDataRelativaCurta(ymdProx)
        : `em ${disp.diaSemanaLabel}`;
      const listaHorarios =
        disp.horariosExemplo && disp.horariosExemplo.length > 0
          ? disp.horariosExemplo
          : [disp.primeiroHorario];
      const horariosTexto = formatarHorariosPorTurnoNatural(listaHorarios);
      return {
        textoLocal,
        nomesProfs,
        textoDisponibilidade: `Próxima vaga ${dataRelProx}${sufixoProfs}: ${horariosTexto}.`,
      };
    }
  } catch {
    // fallback gracioso abaixo sem marcar serviço como esgotado
  }

  return {
    textoLocal,
    nomesProfs: [],
    textoDisponibilidade: `Serviço ativo — consulte horários disponíveis diretamente pelo WhatsApp da loja (${loja.whatsapp || loja.telefone || 'botão do catálogo'}).`,
  };
};

/**
 * Remove referências redundantes a "catálogo acima" / "logo acima" (o cliente já está no catálogo).
 */
const removerReferenciaCatalogoAcima = (texto: string): string => {
  if (!texto) return texto;
  return texto
    .replace(/\b(?:direto\s+)?(?:no|do|pelo)\s+cat[aá]logo\s+(?:logo\s+)?acima\b/gi, 'na vitrine')
    .replace(/\bcat[aá]logo\s+(?:logo\s+)?acima\b/gi, 'catálogo')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
};

const detectarPerguntaComoAgendar = (pNorm: string): boolean => {
  if (!pNorm) return false;
  return /\b(como\s+(?:faco\s+(?:para|pra)\s+|posso\s+|funciona\s+(?:o\s+|para\s+)?)?(?:agendar|marcar|reservar)|passo\s+a\s+passo\s+(?:para|pra)\s+(?:agendar|marcar)|como\s+funciona\s+o\s+agendamento)\b/.test(
    pNorm
  );
};

const detectarPerguntaEquipeProfissionais = (pNorm: string): boolean => {
  if (!pNorm) return false;
  if (
    /\b(corte|escova|unha|manicure|pedicure|sobrancelha|barba|coloracao|hidratacao|luzes|mechas|progressiva|limpeza)\b/.test(
      pNorm
    )
  ) {
    return false;
  }
  return /\b(quais\s+(?:os\s+|as\s+)?profissionais|quem\s+(?:atende|sao\s+os\s+profissionais|sao\s+as\s+profissionais|faz\s+parte\s+da\s+equipe)|conhecer\s+a\s+equipe|ver\s+(?:a\s+)?equipe|nossa\s+equipe|equipe\s+de\s+profissionais|profissionais\s+(?:atendem|disponiveis|da\s+loja|do\s+salao))\b/.test(
    pNorm
  );
};

/**
 * Monta uma resposta fiel ao catálogo real da loja em lista numerada enxuta (sem preços/durações
 * em excesso antes de o cliente escolher), respeitando o limite de 6 itens em texto ou 4 em voz.
 */
const montarRespostaPortfolioReal = (
  contexto: ContextoLojaCatalogo,
  foco: 'servicos' | 'produtos' | 'geral'
): RespostaRubiCatalogo => {
  const nomeLoja = contexto.loja.nome_fantasia || 'nossa loja';
  const limiteItens = contexto.modoVozAtivo ? 4 : 6;
  const itensVisiveis = (contexto.produtos || []).filter(
    (p) =>
      p.ativo !== false &&
      p.exibir_catalogo !== false &&
      p.exclusivo_combo !== true &&
      (!p.loja_id || p.loja_id === contexto.loja.id)
  );

  const isServicoItem = (p: Produto) => String(p.tipo_item || '').toLowerCase() === 'servico';
  const itensServicos = itensVisiveis.filter(isServicoItem);
  const itensProdutos = itensVisiveis.filter((p) => !isServicoItem(p));

  const listaAlvo =
    foco === 'servicos'
      ? itensServicos.length > 0
        ? itensServicos
        : itensVisiveis
      : foco === 'produtos'
      ? itensProdutos.length > 0
        ? itensProdutos
        : itensVisiveis
      : itensVisiveis;

  if (listaAlvo.length === 0) {
    return {
      texto: `No momento não há ${foco === 'servicos' ? 'serviços' : 'itens'} disponíveis no catálogo da **${nomeLoja}**. Posso ajudar com outra informação?`,
    };
  }

  const listaGrande = listaAlvo.length > 12;
  const exibidos = listaAlvo.slice(0, listaGrande ? Math.min(3, limiteItens) : limiteItens);
  const listaProsa = formatarListaEmProsaNatural(exibidos.map((it) => it.nome));

  const apenasServicos = listaAlvo.every(isServicoItem);
  const cabecalho = apenasServicos
    ? listaGrande
      ? `Temos ${listaAlvo.length} serviços no catálogo, entre eles: ${listaProsa}.`
      : `Temos estes serviços: ${listaProsa}.`
    : foco === 'produtos' && !apenasServicos
    ? listaGrande
      ? `Temos ${listaAlvo.length} produtos disponíveis, entre eles: ${listaProsa}.`
      : `Temos estes produtos: ${listaProsa}.`
    : listaGrande
    ? `Temos ${listaAlvo.length} opções no catálogo, entre elas: ${listaProsa}.`
    : `Nossas principais opções são: ${listaProsa}.`;

  const fechamento = apenasServicos
    ? 'Você também pode conferir a lista completa ou me dizer qual procedimento procura.'
    : listaGrande
    ? 'Você também pode conferir a lista completa ou me dizer o que procura que eu encontro para você.'
    : 'Qual dessas opções você prefere?';

  return {
    texto: removerReferenciaCatalogoAcima(`${cabecalho} ${fechamento}`),
    produtosSugeridos: exibidos.slice(0, limiteItens),
    acaoCta:
      apenasServicos || (foco === 'servicos' && itensServicos.length > 0)
        ? { tipo: 'ver_servicos', label: 'Ver todos os serviços' }
        : undefined
  };
};

/**
 * Motor Principal da Rubi IA: Consultora de Vendas Especializada no Catálogo
 */
export const responderPerguntaClienteCatalogo = async (
  pergunta: string,
  contexto: ContextoLojaCatalogo
): Promise<RespostaRubiCatalogo> => {
  const tInicioTotal = Date.now();
  let triagemMs = 0;
  let agendaMs = 0;
  let geminiMs = 0;

  const {
    loja,
    categorias,
    produtos: produtosBrutos = [],
    formasEntrega,
    regrasAtivas,
    clienteAtual,
    nomeClienteAtual,
    ultimoProdutoSugerido,
    produtoConsultado,
    historicoMensagens = [],
    produtosJaSugeridosIds = [],
    resumoCarrinho
  } = contexto;

  // Isolamento estrito multi-tenant: considerar apenas produtos ativos e visíveis no catálogo da loja atual
  const produtos = produtosBrutos.filter(
    p =>
      p.ativo !== false &&
      p.exibir_catalogo !== false &&
      p.exclusivo_combo !== true &&
      (!p.loja_id || p.loja_id === loja.id)
  );

  // [STT-MULTI-CATALOGO] Normaliza erros fonéticos/aglutinações de voz usando também os termos reais do catálogo
  const perguntaCorrigida = normalizarConsultaVozComCatalogo(pergunta, produtos);
  const pNorm = normalizarTexto(perguntaCorrigida);
  const nomeLoja = loja.nome_fantasia || 'nossa loja';
  const rubiJaSeApresentou = historicoMensagens.some(
    m => m.autor === 'rubi' && /\bsou\s+a\s+\*{0,2}rubi\*{0,2}\b/i.test(m.texto || '')
  );
  const ehPrimeiraMensagem =
    !rubiJaSeApresentou && historicoMensagens.filter(m => m.autor === 'cliente').length === 0;

  // Configuração do Perfil do Negócio e Persona
  const perfilNegocio = loja.configuracoes_extras?.perfil_negocio || {};
  const segmento = perfilNegocio.segmento || 'geral';
  const especialidade = perfilNegocio.descricao_especialidade || '';
  const personaInfo = PERSONAS_SEGMENTO[segmento] || PERSONAS_SEGMENTO.geral;

  const nomeClienteEfetivo = nomeClienteAtual || clienteAtual?.nome || '';

  // 0. CHECAGEM DIRETA DE CONSULTA AO CARRINHO / RESUMO DA CESTA
  const termosVerCarrinho = [
    'ver carrinho', 'meu carrinho', 'o que tem no carrinho', 'o que tem na cesta',
    'o que tem na sacola', 'resumo do carrinho', 'resumo da cesta', 'quanto deu o carrinho',
    'quanto ta o carrinho', 'qual o total do carrinho', 'ver minha cesta', 'ver minha sacola'
  ];
  if (termosVerCarrinho.some(t => pNorm.includes(t))) {
    if (!resumoCarrinho || resumoCarrinho.itens.length === 0) {
      return {
        texto: `Sua cesta ainda está vazia. O que gostaria de adicionar?`
      };
    }
    const resumoItens = resumoCarrinho.itens
      .map(i => `${i.quantidade}x **${i.nome}**`)
      .join(', ');
    return {
      texto: `Na sua cesta tem ${resumoItens}, totalizando **R$ ${resumoCarrinho.total.toFixed(2)}**. Deseja mais alguma coisa ou fechar o pedido?`
    };
  }

  // IDENTIFICAÇÃO DE PRODUTO ALVO EM CONSULTA / DÚVIDA / FOTO
  let produtoAlvo: Produto | null = produtoConsultado || null;

  // 1. Checar se a pergunta é uma referência anafórica ao produto anterior ("dele", "desse", "esse produto", "foto dele", "ver ele")
  const termosReferenciaAoUltimo = [
    'foto dele', 'manda foto dele', 'manda uma foto dele', 'ver foto dele',
    'quero ver ele', 'mostra ele', 'foto desse', 'desse produto', 'esse produto',
    'sobre ele', 'tem foto dele', 'cade a foto dele', 'manda foto desse', 'ver esse'
  ];
  if (!produtoAlvo && ultimoProdutoSugerido && termosReferenciaAoUltimo.some(t => pNorm.includes(t))) {
    produtoAlvo = ultimoProdutoSugerido;
  }
  if (
    !produtoAlvo &&
    ultimoProdutoSugerido &&
    /\b(especificac|detalhe|mais\s+informa|caracteristica|ficha\s+tecnica|disponib|estoque|como\s+funciona|para\s+que\s+serve|compatib|voltagem|material|peso|dimens|garantia|tamanho|cor|cores|valor|preco)\b/i.test(
      pNorm
    )
  ) {
    produtoAlvo = ultimoProdutoSugerido;
  }

  // 2. Se o nome veio entre aspas
  if (!produtoAlvo) {
    const matchAspas = perguntaCorrigida.match(/"([^"]+)"/) || perguntaCorrigida.match(/“([^”]+)”/);
    if (matchAspas && matchAspas[1]) {
      const nomeEntreAspasNorm = normalizarTexto(matchAspas[1]);
      produtoAlvo = produtos.find(p => normalizarTexto(p.nome) === nomeEntreAspasNorm)
        || produtos.find(p => normalizarTexto(p.nome).includes(nomeEntreAspasNorm) || nomeEntreAspasNorm.includes(normalizarTexto(p.nome)))
        || null;
    }
  }

  // 3. Busca determinística estrita de produto único na frase (exigindo TODOS os tokens presentes no nome)
  const ehListaMultiplosItens = /(?:,|;|\s+e\s+|\s+mais\s+|\s+tamb[eé]m\s+)/i.test(perguntaCorrigida);
  if (!produtoAlvo && !ehListaMultiplosItens) {
    const palavrasPergunta = pNorm.split(/[\s,.;:!?\-+]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w));
    const stopWords = new Set([
      'oi', 'ola', 'rubi', 'ruby', 'bom', 'boa', 'dia', 'tarde', 'noite',
      'mais', 'para', 'pra', 'como', 'onde', 'qual', 'quais', 'esse', 'essa', 'este', 'esta',
      'sobre', 'quero', 'queria', 'voce', 'voces', 'tem', 'passa', 'detalhes', 'manda', 'mandar',
      'foto', 'aqui', 'mim', 'poder', 'ver', 'fazer', 'localizar', 'sistema', 'catalogo', 'loja',
      'olha', 'olhada', 'acho', 'achar', 'gostaria', 'dar', 'uma', 'uns', 'umas', 'dois', 'duas',
      'tres', 'quatro', 'cinco', 'bota', 'botar', 'coloca', 'colocar', 'poe', 'adiciona', 'adicionar',
      'cesta', 'sacola', 'carrinho', 'hoje', 'por', 'favor', 'quilo', 'quilos', 'kilo', 'kilos', 'litro', 'litros',
      'entrega', 'frete', 'pagamento', 'pagar', 'atacado', 'discreta', 'discreto', 'embalagem', 'cupom', 'desconto', 'vendidos'
    ]);
    const palavrasChaveBusca = palavrasPergunta.filter(w => !stopWords.has(w));
    const palavrasChaveSing = palavrasChaveBusca.map(singularizarPalavra);

    if (palavrasChaveSing.length > 0) {
      let melhorScore = 0;
      let melhorProd: Produto | null = null;

      for (const prod of produtos) {
        if (prod.ativo === false) continue;
        const nomeProdNorm = normalizarTexto(prod.nome || '');
        const palavrasNome = nomeProdNorm.split(/[\s,.;:!?\-+()\/]+/).filter(w => w.length >= 2);
        const palavrasNomeSing = palavrasNome.map(singularizarPalavra);

        let score = 0;
        let matchesCount = 0;

        if (nomeProdNorm.length >= 4 && pNorm.includes(nomeProdNorm)) {
          score += 100;
          matchesCount = palavrasChaveSing.length;
        }

        for (const chaveSing of palavrasChaveSing) {
          if (palavrasNomeSing.includes(chaveSing) || palavrasNome.includes(chaveSing)) {
            score += 45;
            matchesCount++;
            if (palavrasNomeSing[0] === chaveSing) {
              score += 25;
            }
          }
        }

        if (matchesCount === palavrasChaveSing.length && score > melhorScore && score >= 45) {
          melhorScore = score;
          melhorProd = prod;
        }
      }

      if (melhorProd) {
        // Não travar em 1 único serviço quando o termo também corresponder a 2+ serviços
        // por nome, categoria, subcategoria ou sub-subcategoria (ex.: "depilação").
        const ehServicoMelhor = String(melhorProd.tipo_item || '').toLowerCase() === 'servico';
        if (ehServicoMelhor) {
          const todosServicosTermo = buscarServicosCompativeisPorIntencao(
            perguntaCorrigida,
            produtos,
            20,
            categorias
          );
          if (todosServicosTermo.length <= 1) {
            produtoAlvo = melhorProd;
          }
        } else {
          produtoAlvo = melhorProd;
        }
      }
    }
  }

  // 4. CHECAGEM DIRETA DE PEDIDO DE FOTO OU VISUALIZAÇÃO DO PRODUTO NO CATÁLOGO
  const termosPedidoFoto = [
    'manda foto', 'mandar foto', 'mande foto', 'mande uma foto', 'manda uma foto',
    'ver foto', 'quero ver foto', 'mostra foto', 'mostrar foto', 'tem foto',
    'quero ver', 'como ver', 'como faco para ver', 'como faco pra ver',
    'como localizar', 'como achar', 'onde fica', 'onde acho', 'como faco para localizar',
    'como faco pra localizar', 'cade a foto', 'me mostra ele', 'me mostra esse',
    'quero ver esse', 'foto dele'
  ];
  const ehPedidoDeFoto = termosPedidoFoto.some(t => pNorm.includes(t));
  const produtoParaFoto = produtoAlvo || ultimoProdutoSugerido;

  if (ehPedidoDeFoto && produtoParaFoto) {
    const precoEfetivo = Number(produtoParaFoto.preco_promocional || produtoParaFoto.preco_venda_varejo || 0);
    const temPromocao = Boolean(produtoParaFoto.promocao_ativa && produtoParaFoto.preco_promocional && Number(produtoParaFoto.preco_promocional) > 0);
    const precoStr = `R$ ${precoEfetivo.toFixed(2)}${temPromocao ? ' (oferta especial!)' : ''}`;

    return {
      texto: `Com certeza! Já separei o card do **${produtoParaFoto.nome}** por **${precoStr}** logo abaixo para você ver a foto e detalhes. Deseja colocar na sacola? ✨`,
      produtosSugeridos: [produtoParaFoto]
    };
  }

  // 1. CHECAGEM DE PROBLEMA DE ÁUDIO / FONE DE OUVIDO
  const termosAudioProblema = [
    'nao to ouvindo', 'nao estou ouvindo', 'sem som', 'nao sai som',
    'headphone', 'fone', 'nao escuto', 'nao ouco', 'nao to te ouvindo',
    'nao estou te ouvindo', 'cade a voz', 'nao falou nada', 'mudo', 'nao ta saindo som'
  ];
  if (termosAudioProblema.some(t => pNorm.includes(t))) {
    return {
      texto: `Para me ouvir, ative o botão de som 🔊 no topo do chat ou toque no botão "🔊 Ouvir no fone" logo abaixo da mensagem. Conseguiu me ouvir? 😊`
    };
  }

  const modoVozAtivo = Boolean(contexto.modoVozAtivo);
  const limiteLista = modoVozAtivo ? 4 : 6;
  const ehIntencaoAgendamentoServico = detectarIntencaoAgendamentoOuServico(
    perguntaCorrigida,
    produtos,
    Boolean(loja?.trabalha_com_agenda),
    categorias
  );

  // 2. VITRINE ASSISTIDA: SOMENTE QUANDO HÁ COMANDO EXPLÍCITO DE ADICIONAR ITEM EXISTENTE NA SACOLA
  // (Nunca responder com erro literal engessado repetindo a frase inteira do cliente.)
  const temComandoExplicitoSacola =
    /\b(bota|botar|bote|coloca|colocar|coloque|poe|ponha|adiciona|adicionar|adicione|inclui|incluir|separa|separar|na\s+cesta|na\s+sacola|no\s+carrinho)\b/.test(
      pNorm
    );
  if (!ehIntencaoAgendamentoServico && temComandoExplicitoSacola) {
    const pedidoLista = detectarPedidoListaSacola(perguntaCorrigida, produtos, produtoAlvo || ultimoProdutoSugerido);
    if (pedidoLista.ehIntencaoCompra && pedidoLista.itensEncontrados.length > 0) {
      const descricoesItens = pedidoLista.itensEncontrados.map(item => `**${item.produto.nome}**`);
      const listaFormatada =
        descricoesItens.length === 1
          ? descricoesItens[0]
          : `${descricoesItens.slice(0, -1).join(', ')} e ${descricoesItens[descricoesItens.length - 1]}`;

      return {
        texto: `Separei ${listaFormatada} logo abaixo! Toque em **+ Adicionar** no card para confirmar na sua cesta.`,
        produtosSugeridos: pedidoLista.itensEncontrados.map(i => i.produto)
      };
    }
  }

  // 3. RESPOSTAS LOCAIS INSTANTÂNEAS PARA FAQ (ENTREGA, PAGAMENTO, ATACADO, EMBALAGEM, CUPOM, MAIS VENDIDOS)
  // A. Atacado / Distribuidor
  const termosAtacado = ['atacado', 'autoatacado', 'distribuidor', 'comprar no atacado', 'minimo atacado', 'tabela atacado', 'preco atacado', 'desconto atacado'];
  if (termosAtacado.some(t => pNorm.includes(t))) {
    const isAtacadoAtivo = Boolean(regrasAtivas.descontoAtacado > 0 || regrasAtivas.valorMinimoAtacado > 0 || regrasAtivas.qtdTotalMinimaAtacado > 0);
    const isAutoAtivo = Boolean(regrasAtivas.descontoAutoatacado > 0 || regrasAtivas.valorMinimoAutoatacado > 0 || regrasAtivas.qtdTotalMinimaAutoatacado > 0);

    if (!isAtacadoAtivo && !isAutoAtivo) {
      return {
        texto: `Na **${nomeLoja}** já praticamos preços especiais direto no varejo! Para lotes maiores, fale conosco pelo WhatsApp **${loja.whatsapp || loja.telefone || 'no botão do catálogo'}**.`
      };
    }

    const partesAtacado: string[] = [];
    if (isAtacadoAtivo) {
      const tipo = loja.tipo_minimo_padrao_atacado || 'valor';
      partesAtacado.push(
        tipo === 'quantidade'
          ? `**Atacado** a partir de **${regrasAtivas.qtdTotalMinimaAtacado} peças**`
          : `**Atacado** a partir de **R$ ${regrasAtivas.valorMinimoAtacado.toFixed(2)}**`
      );
    }
    if (isAutoAtivo) {
      const tipo = loja.tipo_minimo_padrao_autoatacado || 'valor';
      partesAtacado.push(
        tipo === 'quantidade'
          ? `**Distribuidor** a partir de **${regrasAtivas.qtdTotalMinimaAutoatacado} peças**`
          : `**Distribuidor** a partir de **R$ ${regrasAtivas.valorMinimoAutoatacado.toFixed(2)}**`
      );
    }
    return {
      texto: `Na **${nomeLoja}** temos ${partesAtacado.join(' e ')}. O desconto é aplicado automaticamente na sua cesta!`
    };
  }

  // [PEIXINHO 1] Prioridade máxima para o fechamento conversacional (impede "Quero entrega" / pagamento de cair nas FAQs genéricas)
  const ultimaMsgRubiFaqGuard =
    [...historicoMensagens].reverse().find((m) => m.autor === 'rubi')?.texto || '';
  const temItensSacolaFaqGuard = (resumoCarrinho?.itens?.length || 0) > 0;
  const emEtapaRecebimentoCheckout =
    temItensSacolaFaqGuard &&
    /como\s+voc[eê]\s+prefere\s+receber\s+(?:os\s+)?\*{0,2}(?:produtos|itens|seu\s+pedido)\*{0,2}|retirar\s+na\s+loja(?:\s+junto\s+com\s+o\s+servi[cç]o)?/i.test(
      ultimaMsgRubiFaqGuard
    ) &&
    Boolean(detectarModalidadeRecebimentoHibridoNoTexto(perguntaCorrigida));
  const detPgtoFaqGuard = detectarDecisaoPagamentoHibridoNoTexto(perguntaCorrigida);
  const emEtapaPagamentoCheckout =
    temItensSacolaFaqGuard &&
    /como\s+voc[eê]\s+prefere\s+realizar\s+o\s+pagamento|diferencie\s+entre\s+\*{0,2}cart[aã]o\s+de\s+d[eé]bito\*{0,2}/i.test(
      ultimaMsgRubiFaqGuard
    ) &&
    Boolean(detPgtoFaqGuard.decisao || detPgtoFaqGuard.cartaoSemEspecificar);
  const emFluxoFechamentoConversacional =
    emEtapaRecebimentoCheckout || emEtapaPagamentoCheckout;

  // B. Pagamentos
  const termosPagamento = ['pagamento', 'pagar', 'pix', 'cartao', 'credito', 'debito', 'dinheiro', 'parcelamento', 'mercado pago'];
  if (!ehIntencaoAgendamentoServico && !emFluxoFechamentoConversacional && termosPagamento.some(t => pNorm.includes(t)) && !pNorm.includes('comprovante')) {
    const mpAtivo = Boolean(loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo);
    const formas: string[] = [];
    if (mpAtivo) formas.push('Pix com confirmação imediata');
    formas.push('Cartão de crédito e débito');
    formas.push('Dinheiro');
    formas.push('Chave Pix da loja');

    const temItensCarrinho = (resumoCarrinho?.itens?.length || 0) > 0;
    return {
      texto: `Na **${nomeLoja}** aceitamos ${formas.slice(0, -1).join(', ')} e ${formas[formas.length - 1]}. Você escolhe a forma de pagamento ao fechar a cesta!`,
      acaoCta: temItensCarrinho
        ? { tipo: 'ver_carrinho', label: 'Ir para o carrinho' }
        : undefined
    };
  }

  // C. Entrega e Frete
  const termosEntrega = ['entrega', 'frete', 'entregar', 'taxa de entrega', 'retirada', 'retirar', 'buscar', 'onde fica', 'endereco'];
  if (!ehIntencaoAgendamentoServico && !emFluxoFechamentoConversacional && termosEntrega.some(t => pNorm.includes(t))) {
    if (produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico') {
      const { textoDisponibilidade, textoLocal } = await obterResumoDisponibilidadeServico(loja, produtoAlvo);
      return {
        texto: `O serviço **${produtoAlvo.nome}** tem atendimento **${textoLocal}**.\n\n${textoDisponibilidade}`,
        produtosSugeridos: [produtoAlvo]
      };
    }
    const respostaEntrega = await formatarRespostaEntregaInteligente(contexto);
    if (produtoAlvo && /\b(disponib|estoque|pronta\s+entrega|tem\s+disponivel)\b/.test(pNorm)) {
      const unidadeProd = (produtoAlvo.tipo_unidade || 'un').trim() || 'un';
      const varsAtivas = produtoAlvo.tem_variacoes && Array.isArray(produtoAlvo.variacoes)
        ? produtoAlvo.variacoes.filter((v) => v.ativo !== false)
        : [];
      let textoDisponibilidade = '';
      if (varsAtivas.length > 0) {
        const estoqueTotalVar = varsAtivas.reduce((acc, v) => acc + Math.max(0, Number(v.quantidade_estoque || 0)), 0);
        const opcoesDisp = varsAtivas
          .filter((v) => Number(v.quantidade_estoque || 0) > 0)
          .slice(0, 8)
          .map((v) => `${v.valor_variacao_1}${v.valor_variacao_2 ? ` / ${v.valor_variacao_2}` : ''} (${Number(v.quantidade_estoque)} ${unidadeProd})`);
        textoDisponibilidade = estoqueTotalVar > 0
          ? `O item **${produtoAlvo.nome}** está disponível em estoque (${estoqueTotalVar} ${unidadeProd} no total${opcoesDisp.length > 0 ? `: ${opcoesDisp.join(', ')}` : ''}).`
          : `No momento o item **${produtoAlvo.nome}** está sem estoque disponível.`;
      } else {
        const saldoSimples = Number(produtoAlvo.quantidade_estoque || 0);
        textoDisponibilidade = saldoSimples > 0
          ? `O item **${produtoAlvo.nome}** está disponível em estoque (**${saldoSimples} ${unidadeProd}**).`
          : `No momento o item **${produtoAlvo.nome}** está sem estoque disponível.`;
      }
      return {
        texto: `${textoDisponibilidade}\n\n${respostaEntrega.texto}`,
        produtosSugeridos: [produtoAlvo]
      };
    }
    return respostaEntrega;
  }

  // D. Dúvidas sobre Embalagem Discreta e Sigilo
  const termosDiscrecao = ['embalagem', 'discreta', 'discreto', 'sigilo', 'privacidade', 'aparece no pacote', 'da para ver', 'segredo'];
  if (termosDiscrecao.some(t => pNorm.includes(t))) {
    return {
      texto: `Nossas entregas são feitas em **embalagens 100% discretas, neutras e sem identificação externa da loja**. Garantimos total sigilo e privacidade no seu pedido!`
    };
  }

  // E. Cupom de Desconto
  if (pNorm.includes('cupom')) {
    return {
      texto: `Para usar um cupom de desconto, adicione os produtos na cesta, abra o **Carrinho** e digite o código no campo de cupom antes de finalizar.`
    };
  }

  // F. Produtos Mais Vendidos / Sugestões Rápidas
  if (pNorm.includes('mais vendidos') || pNorm.includes('mais procurados')) {
    const destaques = produtos.slice(0, 3);
    return {
      texto: destaques.length > 0
        ? `Estes são os itens de maior destaque na **${nomeLoja}** hoje! Toque em **+ Adicionar** no card para colocar na cesta.`
        : `No momento não há produtos cadastrados neste filtro.`,
      produtosSugeridos: destaques.length > 0 ? destaques : undefined
    };
  }

  // F.2 Perguntas amplas de portfólio ("Quais serviços vocês oferecem?", "Quais produtos vocês têm?")
  // [BUSCA-MULTI-CATALOGO] Se o cliente pediu compra de 2+ produtos específicos, responde com contagem real e cards balanceados (sem citar total geral do catálogo)
  const buscaMultiPrecoce = !ehIntencaoAgendamentoServico
    ? buscarProdutosMultiTermoEquilibrado(perguntaCorrigida, produtos, segmento, modoVozAtivo)
    : { grupos: [], itensBalanceados: [], totalGeral: 0 };
  if (buscaMultiPrecoce.grupos.length >= 2) {
    return montarRespostaMultiTermoProdutos(buscaMultiPrecoce, modoVozAtivo);
  }

  if (!produtoAlvo) {
    const portfolioCheck = detectarPerguntaPortfolioAmpla(pNorm);
    if (portfolioCheck.ehAmpla) {
      return montarRespostaPortfolioReal(
        { ...contexto, produtos },
        portfolioCheck.foco
      );
    }
  }

  // F.3 Como agendar um horário?
  const possuiServicosOuAgenda =
    Boolean(loja.trabalha_com_agenda) ||
    produtos.some((p) => String(p.tipo_item || '').toLowerCase() === 'servico');
  if (possuiServicosOuAgenda && detectarPerguntaComoAgendar(pNorm)) {
    const textoComoAgendar =
      produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico'
        ? `Para agendar **${produtoAlvo.nome}**, escolha o serviço, selecione o profissional (ou sem preferência), o dia e o horário desejado. Se preferir, me diga o dia aqui no chat que eu verifico as vagas para você.`
        : `Para agendar um horário, basta escolher o serviço desejado, selecionar o profissional (ou sem preferência), o dia e o horário disponível.\n\nVocê também pode me dizer aqui qual procedimento e dia prefere que eu te ajudo.`;
    return {
      texto: textoComoAgendar,
      acaoCta: { tipo: 'escolher_servico_agendar', label: 'Escolher serviço para agendar' }
    };
  }

  // F.4 Quais profissionais atendem?
  if (!produtoAlvo && detectarPerguntaEquipeProfissionais(pNorm)) {
    const listaProfs = (contexto.profissionaisEquipe || []).filter((p) => p && p.ativo !== false);
    const equipeVisivel = Boolean(
      contexto.equipeAtiva ?? (loja.lp_mostrar_equipe !== false && listaProfs.length > 0)
    );
    if (listaProfs.length > 0) {
      const exibidosProfs = listaProfs.slice(0, modoVozAtivo ? 4 : 6);
      const linhasProfs = exibidosProfs.map((prof, idx) => {
        const esp = (prof.especialidade_cargo || '').trim();
        return `${idx + 1}. **${prof.nome_completo}**${esp ? ` — ${esp}` : ''}`;
      });
      const cabecalhoEquipe =
        listaProfs.length > exibidosProfs.length
          ? `Na **${nomeLoja}**, temos ${listaProfs.length} profissionais na equipe. Alguns deles:`
          : `Estes são os profissionais que atendem na **${nomeLoja}**:`;
      return {
        texto: `${cabecalhoEquipe}\n\n${linhasProfs.join('\n')}\n\nVocê pode conferir os perfis completos ou me dizer qual serviço deseja agendar.`,
        acaoCta: equipeVisivel ? { tipo: 'ver_equipe', label: 'Ver equipe' } : undefined
      };
    }
    return {
      texto: equipeVisivel
        ? `Temos uma equipe pronta para atender você na **${nomeLoja}**. Confira os profissionais ou me diga qual serviço deseja agendar.`
        : `Na **${nomeLoja}**, nossa equipe atende mediante agendamento. Me diga qual serviço e dia você procura para eu verificar quem está disponível.`,
      acaoCta: equipeVisivel ? { tipo: 'ver_equipe', label: 'Ver equipe' } : undefined
    };
  }

  // 3.85. IDENTIFICAÇÃO E PRÉ-CADASTRO PARA AGENDAMENTOS EM NOME DE TERCEIROS
  const estavaEmAgendamentoHistorico = historicoMensagens.slice(-6).some((m) => {
    const t = normalizarTexto(m.texto || '');
    return (
      /\b(marcar|agendar|agendamento|vaga|vagas|horarios?|profissiona|preferencia|para\s+qual\s+dia|qual\s+deles|qual\s+horario)\b/.test(t) ||
      /\b\d{1,2}(?::\d{2}|h)\b/.test(t)
    );
  });
  const estadoTerceiroAtual = contexto.estadoAgendamentoTerceiro || null;
  const parentescoDetectado = detectarParentescoTerceiro(perguntaCorrigida);
  const etapaTerceiroAtiva = estadoTerceiroAtual?.etapa;

  const montarMensagemProximoPassoTerceiro = (prefixo: string): string => {
    const msgsDesc = [perguntaCorrigida, ...historicoMensagens.slice(-6).reverse().map((m) => m.texto || '')];
    const hojeRef = obterHojeBrasilYmd();
    let dataDet: string | null = null;
    let horaDet: string | null = null;
    for (const txt of msgsDesc) {
      if (!dataDet) dataDet = extrairDataYmdDoTexto(txt, hojeRef);
      if (!horaDet) horaDet = extrairHoraInicioDoTexto(txt);
      if (dataDet && horaDet) break;
    }
    const servsCtx = produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico'
      ? [produtoAlvo]
      : obterServicosEmFocoDoHistorico(historicoMensagens, produtos, ultimoProdutoSugerido);

    if (servsCtx.length > 0 && dataDet && horaDet) {
      return `${prefixo}\n\nResumo: **${servsCtx[0].nome}** em ${formatarDataBrComDiaSemana(dataDet)} às **${horaDet}**. Posso confirmar ou deseja agendar mais algum serviço ou incluir algum produto?`;
    }
    if (servsCtx.length > 0 && dataDet) {
      return `${prefixo}\n\nQual horário você prefere para **${servsCtx[0].nome}** em ${formatarDataBrComDiaSemana(dataDet)}?`;
    }
    if (servsCtx.length > 0) {
      return `${prefixo}\n\nPara qual dia você gostaria de agendar **${servsCtx[0].nome}**?`;
    }
    return `${prefixo}\n\nQual serviço e dia você gostaria de agendar?`;
  };

  if (etapaTerceiroAtiva === 'aguardando_se_tem_cadastro') {
    const respondeuNaoSei = /\b(nao\s+sei|talvez|acho\s+que\s+sim|acho\s+que\s+nao|nao\s+tenho\s+certeza|esqueci)\b/.test(pNorm);
    const respondeuSim = /\b(sim|ja\s+tem|tem\s+sim|tem|cadastrad[oa]|ja\s+e\s+cliente)\b/.test(pNorm) && !/\bnao\b/.test(pNorm);
    const respondeuNao = /\b(nao|nunca|ainda\s+nao|primeira\s+vez|novo|nova)\b/.test(pNorm) && !respondeuNaoSei;

    if (respondeuSim || respondeuNaoSei) {
      return {
        texto: 'Me diga o nome completo para eu pesquisar aqui.',
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual!,
          etapa: 'aguardando_nome_pesquisa',
        },
      };
    }

    if (respondeuNao) {
      const rotuloPosse = estadoTerceiroAtual?.rotuloPosse || 'dessa pessoa';
      return {
        texto: `Sem problemas! Me diga o nome completo ${rotuloPosse} para eu fazer um pré-cadastro rapidinho.`,
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual!,
          etapa: 'aguardando_nome_novo',
        },
      };
    }
  }

  const resolverBuscaClienteTerceiro = async (
    nomeOuBusca: string,
    permitirAutoMatchEnderecoExato: boolean
  ): Promise<RespostaRubiCatalogo> => {
    const baseEstado: EstadoAgendamentoTerceiro = estadoTerceiroAtual || {
      etapa: 'aguardando_nome_pesquisa',
      parentesco: 'acompanhante',
      rotuloSujeito: 'Essa pessoa',
      rotuloPosse: 'dessa pessoa',
      candidatos: [],
      terceiroSelecionado: null,
    };
    const candidatos = await buscarClientesPorNomeTerceiro(loja.id, nomeOuBusca, clienteAtual?.id);
    const matchesEndereco = candidatos.filter((c) => c.endereco_bate);
    const nomeBuscaNorm = normalizarTextoLimpo(nomeOuBusca);

    // Auto-seleciona apenas quando houver exatamente 1 cadastro com mesmo endereço E nome normalizado exato
    if (
      permitirAutoMatchEnderecoExato &&
      matchesEndereco.length === 1 &&
      normalizarTextoLimpo(matchesEndereco[0].nome) === nomeBuscaNorm
    ) {
      const auto = matchesEndereco[0];
      return {
        texto: montarMensagemProximoPassoTerceiro(
          `Localizei o cadastro de **${auto.nome}** pelo mesmo endereço e já selecionei para o agendamento.`
        ),
        estadoAgendamentoTerceiro: {
          ...baseEstado,
          etapa: 'resolvido',
          nomePesquisado: auto.nome,
          candidatos: [],
          terceiroSelecionado: {
            clienteId: auto.id,
            clienteNome: auto.nome,
            clienteWhatsapp: auto.eh_pre_cadastro ? '' : auto.telefone_exibicao,
            ehPreCadastro: auto.eh_pre_cadastro,
            parentesco: baseEstado.parentesco,
          },
        },
      };
    }

    if (candidatos.length === 1) {
      const unico = candidatos[0];
      const ehMatchExato = normalizarTextoLimpo(unico.nome) === nomeBuscaNorm;
      const textoConfirmacao = ehMatchExato
        ? `Encontrei este cadastro: ${formatarRotuloCandidatoTerceiro(unico)}. É essa pessoa mesmo?`
        : `Você está falando de **${unico.nome}**${!unico.eh_pre_cadastro && unico.telefone_exibicao ? ` (${unico.telefone_exibicao})` : ''}?`;
      return {
        texto: textoConfirmacao,
        estadoAgendamentoTerceiro: {
          ...baseEstado,
          etapa: 'aguardando_confirmacao_unico',
          nomePesquisado: nomeOuBusca,
          candidatos: [unico],
        },
      };
    }

    if (candidatos.length > 1) {
      const linhas = candidatos
        .slice(0, 6)
        .map((c, idx) => `${idx + 1}. ${formatarRotuloCandidatoTerceiro(c)}`)
        .join('\n');
      return {
        texto: `Encontrei mais de um cadastro parecido. Qual deles é?\n${linhas}\n(Ou me diga se não é nenhum desses.)`,
        estadoAgendamentoTerceiro: {
          ...baseEstado,
          etapa: 'aguardando_escolha_homonimo',
          nomePesquisado: nomeOuBusca,
          candidatos: candidatos.slice(0, 6),
        },
      };
    }

    // NUNCA criar pré-cadastro automaticamente sem confirmar a grafia ou pedir o telefone
    return {
      texto: `Não encontrei nenhum cadastro parecido com **${nomeOuBusca}**. Pode confirmar a grafia ou informar o telefone/WhatsApp dessa pessoa?`,
      estadoAgendamentoTerceiro: {
        ...baseEstado,
        etapa: 'aguardando_confirmacao_grafia_ou_telefone',
        nomePesquisado: nomeOuBusca,
        candidatos: [],
      },
    };
  };

  if (etapaTerceiroAtiva === 'aguardando_nome_novo') {
    const nomeNovo = extrairNomePessoaResposta(perguntaCorrigida);
    if (nomeNovo.length >= 2) {
      return await resolverBuscaClienteTerceiro(nomeNovo, false);
    }
  }

  if (etapaTerceiroAtiva === 'aguardando_nome_pesquisa') {
    const nomeBusca = extrairNomePessoaResposta(perguntaCorrigida);
    if (nomeBusca.length >= 3) {
      return await resolverBuscaClienteTerceiro(nomeBusca, true);
    }
  }

  if (etapaTerceiroAtiva === 'aguardando_confirmacao_grafia_ou_telefone') {
    const digitosTel = extrairTelefoneDigitosMensagem(perguntaCorrigida);
    const nomeAnterior = (estadoTerceiroAtual?.nomePesquisado || '').trim();

    if (digitosTel.length >= 10) {
      const encontradosTel = await buscarClientesPorNomeTerceiro(loja.id, digitosTel, clienteAtual?.id);
      if (encontradosTel.length === 1) {
        const unico = encontradosTel[0];
        return {
          texto: `Encontrei este cadastro pelo telefone: ${formatarRotuloCandidatoTerceiro(unico)}. É essa pessoa mesmo?`,
          estadoAgendamentoTerceiro: {
            ...estadoTerceiroAtual!,
            etapa: 'aguardando_confirmacao_unico',
            nomePesquisado: unico.nome,
            candidatos: [unico],
          },
        };
      }
      if (encontradosTel.length > 1) {
        const linhas = encontradosTel
          .slice(0, 6)
          .map((c, idx) => `${idx + 1}. ${formatarRotuloCandidatoTerceiro(c)}`)
          .join('\n');
        return {
          texto: `Encontrei mais de um cadastro com esse telefone. Qual deles é?\n${linhas}`,
          estadoAgendamentoTerceiro: {
            ...estadoTerceiroAtual!,
            etapa: 'aguardando_escolha_homonimo',
            nomePesquisado: nomeAnterior,
            candidatos: encontradosTel.slice(0, 6),
          },
        };
      }

      if (nomeAnterior.length >= 2) {
        return {
          texto: montarMensagemProximoPassoTerceiro(
            `Perfeito! Registrei **${nomeAnterior}** com o telefone informado para o agendamento.`
          ),
          estadoAgendamentoTerceiro: {
            ...estadoTerceiroAtual!,
            etapa: 'resolvido',
            nomePesquisado: nomeAnterior,
            candidatos: [],
            terceiroSelecionado: {
              clienteId: null,
              clienteNome: nomeAnterior,
              clienteWhatsapp: digitosTel,
              ehPreCadastro: true,
              parentesco: estadoTerceiroAtual?.parentesco,
            },
          },
        };
      }
    }

    const confirmouGrafia =
      /\b(sim|isso\s+mesmo|ta\s+certo|esta\s+certo|correto|pode\s+cadastrar|pode\s+criar|cria|cadastra|sem\s+telefone|nao\s+tem\s+telefone|nao\s+sei\s+o\s+telefone|e\s+esse\s+nome|esse\s+mesmo|pode\s+ser)\b/.test(
        pNorm
      ) && !/\bnao\s+e\b/.test(pNorm);

    if (confirmouGrafia && nomeAnterior.length >= 2) {
      const criado = await criarPreCadastroTerceiro({
        lojaId: loja.id,
        nome: nomeAnterior,
        parentesco: estadoTerceiroAtual?.parentesco,
        titular: clienteAtual,
        nomeTitularFallback: nomeClienteEfetivo,
      });
      return {
        texto: montarMensagemProximoPassoTerceiro(
          `Prontinho! Criei o pré-cadastro de **${criado.clienteNome}** para o agendamento.`
        ),
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual!,
          etapa: 'resolvido',
          nomePesquisado: criado.clienteNome,
          candidatos: [],
          terceiroSelecionado: {
            clienteId: criado.clienteId,
            clienteNome: criado.clienteNome,
            clienteWhatsapp: criado.clienteWhatsapp,
            ehPreCadastro: true,
            parentesco: estadoTerceiroAtual?.parentesco,
          },
        },
      };
    }

    const novoNome = extrairNomePessoaResposta(perguntaCorrigida);
    if (novoNome.length >= 3) {
      return await resolverBuscaClienteTerceiro(novoNome, false);
    }
  }

  if (etapaTerceiroAtiva === 'aguardando_confirmacao_unico' && estadoTerceiroAtual?.candidatos?.length) {
    const unico = estadoTerceiroAtual.candidatos[0];
    const confirmou = /\b(sim|isso|essa\s+mesma|esse\s+mesmo|e\s+ela|e\s+ele|correto|pode\s+ser|exato|positivo|ok|beleza)\b/.test(pNorm) && !/\bnao\b/.test(pNorm);
    const negou = /\b(nao|outro|outra|nenhum|nenhuma|errado|errada|diferente)\b/.test(pNorm);

    if (confirmou) {
      return {
        texto: montarMensagemProximoPassoTerceiro(
          `Perfeito! Selecionei o cadastro de **${unico.nome}** para o agendamento.`
        ),
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual,
          etapa: 'resolvido',
          candidatos: [],
          terceiroSelecionado: {
            clienteId: unico.id,
            clienteNome: unico.nome,
            clienteWhatsapp: unico.eh_pre_cadastro ? '' : unico.telefone_exibicao,
            ehPreCadastro: unico.eh_pre_cadastro,
            parentesco: estadoTerceiroAtual.parentesco,
          },
        },
      };
    }

    if (negou) {
      const nomeRef = estadoTerceiroAtual.nomePesquisado || unico.nome;
      return {
        texto: `Certo! Não vou vincular a **${unico.nome}**. Pode confirmar a grafia correta do nome ou informar o telefone/WhatsApp de **${nomeRef}**?`,
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual,
          etapa: 'aguardando_confirmacao_grafia_ou_telefone',
          nomePesquisado: nomeRef,
          candidatos: [],
        },
      };
    }
  }

  if (etapaTerceiroAtiva === 'aguardando_escolha_homonimo' && estadoTerceiroAtual?.candidatos?.length) {
    const lista = estadoTerceiroAtual.candidatos;
    const negouTodos = /\b(nenhum|nenhuma|nao\s+e\s+nenhum|outro|outra|novo|nova|nao)\b/.test(pNorm);
    const idx = extrairIndiceEscolhaHomonimo(pNorm, lista.length);

    if (idx !== null && lista[idx]) {
      const escolhido = lista[idx];
      return {
        texto: montarMensagemProximoPassoTerceiro(
          `Perfeito! Selecionei o cadastro de **${escolhido.nome}** para o agendamento.`
        ),
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual,
          etapa: 'resolvido',
          candidatos: [],
          terceiroSelecionado: {
            clienteId: escolhido.id,
            clienteNome: escolhido.nome,
            clienteWhatsapp: escolhido.eh_pre_cadastro ? '' : escolhido.telefone_exibicao,
            ehPreCadastro: escolhido.eh_pre_cadastro,
            parentesco: estadoTerceiroAtual.parentesco,
          },
        },
      };
    }

    if (negouTodos) {
      const nomeRef = estadoTerceiroAtual.nomePesquisado || '';
      if (nomeRef.length >= 2) {
        return {
          texto: `Sem problemas! Pode confirmar a grafia correta de **${nomeRef}** ou informar o telefone/WhatsApp dessa pessoa?`,
          estadoAgendamentoTerceiro: {
            ...estadoTerceiroAtual,
            etapa: 'aguardando_confirmacao_grafia_ou_telefone',
            nomePesquisado: nomeRef,
            candidatos: [],
          },
        };
      }
      return {
        texto: `Sem problemas! Me diga o nome completo ${estadoTerceiroAtual.rotuloPosse || 'dessa pessoa'} para eu pesquisar.`,
        estadoAgendamentoTerceiro: {
          ...estadoTerceiroAtual,
          etapa: 'aguardando_nome_pesquisa',
          candidatos: [],
        },
      };
    }
  }

  // Novo pedido explícito para terceira pessoa em contexto de serviço/agendamento
  if (
    parentescoDetectado &&
    (possuiServicosOuAgenda || ehIntencaoAgendamentoServico || estavaEmAgendamentoHistorico) &&
    etapaTerceiroAtiva !== 'resolvido'
  ) {
    return {
      texto: `Claro! ${parentescoDetectado.rotuloSujeito} já tem cadastro com a gente?`,
      estadoAgendamentoTerceiro: {
        etapa: 'aguardando_se_tem_cadastro',
        parentesco: parentescoDetectado.parentesco,
        rotuloSujeito: parentescoDetectado.rotuloSujeito,
        rotuloPosse: parentescoDetectado.rotuloPosse,
        candidatos: [],
        terceiroSelecionado: null,
      },
    };
  }

  // Novo pedido explícito "agendar para [NOME]" — trata como CLIENTE ALVO (paraQuem), NUNCA como profissional
  const nomeClienteAlvoExplicito =
    !parentescoDetectado &&
    etapaTerceiroAtiva !== 'resolvido' &&
    (!etapaTerceiroAtiva || etapaTerceiroAtiva === 'nenhum') &&
    (possuiServicosOuAgenda || ehIntencaoAgendamentoServico || estavaEmAgendamentoHistorico)
      ? extrairNomeClienteAlvoParaAgendamento(perguntaCorrigida, produtos)
      : null;
  if (nomeClienteAlvoExplicito) {
    return await resolverBuscaClienteTerceiro(nomeClienteAlvoExplicito, true);
  }

  // 3.9. GRAVAÇÃO REAL DE AGENDAMENTO NO SUPABASE AO CONFIRMAR
  const ultimaMsgRubiHist =
    [...historicoMensagens].reverse().find((m) => m.autor === 'rubi')?.texto || '';
  const temPreReservaAtivaEmMemoria = Boolean(
    contexto.preReservaAtiva &&
      new Date(contexto.preReservaAtiva.expiraEmIso).getTime() > Date.now()
  );
  // [PEIXINHO 1] Detecta resposta aos botões rápidos ("Retirar na loja junto com o serviço" / "Quero entrega")
  const ultimaPerguntouModalidadeHibrida =
    /como\s+voc[eê]\s+prefere\s+receber\s+os\s+\*{0,2}produtos\*{0,2}|retirar\s+na\s+loja\s+junto\s+com\s+o\s+servi[cç]o/i.test(
      ultimaMsgRubiHist
    );
  const respondeuModalidadeHibrida =
    ultimaPerguntouModalidadeHibrida &&
    Boolean(detectarModalidadeRecebimentoHibridoNoTexto(perguntaCorrigida));
  // [PEIXINHO 2] Detecta resposta aos botões rápidos de pagamento do pedido híbrido
  const ultimaPerguntouPagamentoHibrido =
    /como\s+voc[eê]\s+prefere\s+realizar\s+o\s+pagamento|diferencie\s+entre\s+\*{0,2}cart[aã]o\s+de\s+d[eé]bito\*{0,2}/i.test(
      ultimaMsgRubiHist
    );
  const detPgtoResp = detectarDecisaoPagamentoHibridoNoTexto(perguntaCorrigida);
  const respondeuPagamentoHibrido =
    ultimaPerguntouPagamentoHibrido &&
    Boolean(detPgtoResp.decisao || detPgtoResp.cartaoSemEspecificar);
  if (
    (estavaEmAgendamentoHistorico || temPreReservaAtivaEmMemoria || Boolean(contexto.catalogoSessaoId)) &&
    (ehAutorizacaoConfirmacaoAgendamento(pNorm, ultimaMsgRubiHist) ||
      respondeuModalidadeHibrida ||
      respondeuPagamentoHibrido)
  ) {
    // Se não havia contexto em memória nem histórico explícito de agenda, verifica se existe pré-reserva no banco
    if (estavaEmAgendamentoHistorico || temPreReservaAtivaEmMemoria) {
      return await executarGravacaoAgendamentoCatalogoReal({
        perguntaAtual: perguntaCorrigida,
        contexto,
        produtos,
        produtoAlvo,
      });
    }
    if (contexto.catalogoSessaoId && loja?.id) {
      const preDbCheck = await agendamentoService.buscarPreReservaAtivaCatalogo(
        loja.id,
        contexto.catalogoSessaoId
      );
      if (preDbCheck) {
        return await executarGravacaoAgendamentoCatalogoReal({
          perguntaAtual: perguntaCorrigida,
          contexto,
          produtos,
          produtoAlvo,
        });
      }
    }
  }

  // 3.92. RENOVAÇÃO AUTOMÁTICA DA PRÉ-RESERVA ATIVA ENQUANTO O CLIENTE CONVERSA
  if (contexto.preReservaAtiva && contexto.catalogoSessaoId && loja?.id) {
    void agendamentoService.renovarPreReservaCatalogo(loja.id, contexto.catalogoSessaoId);
  }

  // 3.95. PRÉ-RESERVA IMEDIATA DE 5 MINUTOS QUANDO O CLIENTE ESCOLHE UM HORÁRIO
  const horaInformadaNaMsg = extrairHoraInicioDoTexto(perguntaCorrigida);
  if (
    horaInformadaNaMsg &&
    (estavaEmAgendamentoHistorico || ehIntencaoAgendamentoServico) &&
    contexto.catalogoSessaoId &&
    loja?.id
  ) {
    const hojeRefPre = obterHojeBrasilYmd();
    const servicosPre =
      produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico'
        ? [produtoAlvo]
        : obterServicosEmFocoDoHistorico(
            [...historicoMensagens, { autor: 'cliente', texto: perguntaCorrigida }],
            produtos,
            ultimoProdutoSugerido
          );
    const servicoPre = servicosPre[0] || null;
    if (servicoPre) {
      let dataPre = extrairDataYmdDoTexto(perguntaCorrigida, hojeRefPre);
      if (!dataPre) {
        for (const m of [...historicoMensagens].slice(-8).reverse()) {
          dataPre = extrairDataYmdDoTexto(m.texto || '', hojeRefPre);
          if (dataPre) break;
        }
      }
      if (dataPre) {
        const resPre = await tentarPreReservarHorarioCatalogo({
          servico: servicoPre,
          dataYmd: dataPre,
          horaInformada: horaInformadaNaMsg,
          profissionalTextoRef: [
            perguntaCorrigida,
            ...historicoMensagens.slice(-4).reverse().map((m) => m.texto || '')
          ].join(' '),
          contexto
        });
        return {
          texto: resPre.texto,
          produtosSugeridos: [],
          ...(resPre.preReservaAtiva !== undefined ? { preReservaAtiva: resPre.preReservaAtiva } : {})
        };
      }
    }
  }

  // 4. TRIAGEM OPERACIONAL INSTANTÂNEA VIA JEV (SYSTEM ONE - FASE 3)
  // Pula chamada remota JEV quando a intenção local de agendamento/serviço ou produto alvo já está clara
  const tTriagem0 = Date.now();
  const permitirTriagemRemota = !ehIntencaoAgendamentoServico && !produtoAlvo;
  const triagemJev = await rubiCatalogoJevService.classificarIntencao(pergunta, contexto, permitirTriagemRemota);
  triagemMs = Date.now() - tTriagem0;

  const logSaidaJevDireta = (acao: string) => {
    console.info('[RubiCatalogo ⏱️]', {
      origem: 'jev_direto',
      acao,
      jevIntencao: triagemJev.intencao,
      jevOrigem: triagemJev.origem,
      triagemMs,
      agendaMs: 0,
      geminiMs: 0,
      totalMs: Date.now() - tInicioTotal,
      modoVozAtivo
    });
  };

  // [PEIXINHO 1] Confirmação/fechamento da sacola atual nunca deve cair em rastreio de pedido antigo (#144)
  // e conduz a escolha de retirada vs. entrega dentro do próprio chat (tanto híbrido quanto somente produtos).
  const ehRastreioExplicito = ehPedidoExplicitoRastreio(perguntaCorrigida, historicoMensagens);
  const ehConfirmacaoSacolaAtual = ehMensagemConfirmacaoFechamentoSacola(perguntaCorrigida, contexto);
  const ultimaPerguntouRecebimentoSacola =
    /como\s+voc[eê]\s+prefere\s+receber\s+(?:os\s+)?\*{0,2}(?:produtos|itens|seu\s+pedido)\*{0,2}|retirar\s+na\s+loja(?:\s+junto\s+com\s+o\s+servi[cç]o)?/i.test(
      ultimaMsgRubiHist
    );
  const modalidadeRespSacola =
    ultimaPerguntouRecebimentoSacola
      ? detectarModalidadeRecebimentoHibridoNoTexto(perguntaCorrigida)
      : null;

  // [PEIXINHO 2] Detecta resposta aos botões rápidos de pagamento da sacola (somente produtos)
  const ultimaPerguntouPagamentoSacola =
    /como\s+voc[eê]\s+prefere\s+realizar\s+o\s+pagamento|diferencie\s+entre\s+\*{0,2}cart[aã]o\s+de\s+d[eé]bito\*{0,2}/i.test(
      ultimaMsgRubiHist
    );
  const detPgtoSacolaAtual = detectarDecisaoPagamentoHibridoNoTexto(perguntaCorrigida);
  const respondeuPagamentoSacola =
    ultimaPerguntouPagamentoSacola &&
    Boolean(detPgtoSacolaAtual.decisao || detPgtoSacolaAtual.cartaoSemEspecificar);
  const temItensNaSacolaAtual = (contexto.resumoCarrinho?.itens?.length || 0) > 0;
  const temPreReservaServAtual = Boolean(contexto.preReservaAtiva?.servicoNome);

  if (
    !ehRastreioExplicito &&
    temItensNaSacolaAtual &&
    !temPreReservaServAtual &&
    (modalidadeRespSacola || (respondeuPagamentoSacola && contexto.modalidadeRecebimentoHibrido))
  ) {
    const modalidadeEfetiva = (modalidadeRespSacola ||
      contexto.modalidadeRecebimentoHibrido) as ModalidadeRecebimentoHibrido;
    const opcoesPgtoCfg = obterOpcoesPagamentoHibrido({
      modalidade: modalidadeEfetiva,
      loja,
      clienteAtual
    });

    let decisaoPgto: DecisaoPagamentoHibrido | null = modalidadeRespSacola
      ? null
      : detPgtoSacolaAtual.decisao || contexto.decisaoPagamentoHibrido || null;

    if (decisaoPgto) {
      const entregaLocalPermitida =
        modalidadeEfetiva === 'retirada' || opcoesPgtoCfg.aceitaPagamentoNaEntrega;
      if (
        ['pagar_na_entrega', 'cartao_credito', 'cartao_debito', 'dinheiro'].includes(decisaoPgto) &&
        !entregaLocalPermitida
      ) {
        decisaoPgto = null;
      }
      if (decisaoPgto === 'caderneta' && !opcoesPgtoCfg.cadernetaAtiva) decisaoPgto = null;
      if (decisaoPgto === 'fiado' && !opcoesPgtoCfg.fiadoAtivo) decisaoPgto = null;
    }

    const precisaEspecificarFormaPresencial =
      (detPgtoSacolaAtual.cartaoSemEspecificar ||
        decisaoPgto === 'pagar_na_loja' ||
        decisaoPgto === 'pagar_na_entrega') &&
      (modalidadeEfetiva === 'retirada' || opcoesPgtoCfg.aceitaPagamentoNaEntrega);

    if (!decisaoPgto || precisaEspecificarFormaPresencial) {
      if (precisaEspecificarFormaPresencial) {
        const localTxt =
          modalidadeEfetiva === 'entrega' ? 'na entrega (maquininha)' : 'na loja';
        logSaidaJevDireta('sacola_especificar_forma_presencial');
        return {
          texto: `Perfeito! Para pagar **${localTxt}**, qual forma você prefere?\n\nDiferencie entre **Cartão de Débito**, **Cartão de Crédito** ou **Dinheiro**:`,
          modalidadeRecebimentoHibrido: modalidadeEfetiva,
          decisaoPagamentoHibrido: decisaoPgto,
          opcoesRapidas: [
            { label: 'Cartão de Débito', mensagem: 'Cartão de Débito' },
            { label: 'Cartão de Crédito', mensagem: 'Cartão de Crédito' },
            { label: 'Dinheiro', mensagem: 'Dinheiro' }
          ],
          acaoCta: {
            tipo: 'ver_carrinho',
            label: 'Finalizar no carrinho'
          }
        };
      }

      const rotuloMod =
        modalidadeEfetiva === 'retirada' ? 'Retirar na loja' : 'Receber por entrega';
      // [PEIXINHO 1] Verifica imediatamente Frete Grátis da loja (e taxas caso não atinja) ao escolher "Quero entrega"
      let blocoFreteEntregaSacola = '';
      if (modalidadeEfetiva === 'entrega') {
        const subtotalElegivelSac = Number(
          contexto.resumoCarrinho?.total ||
            contexto.resumoCarrinho?.itens.reduce((acc, it) => {
              const pMatch = it.produtoId
                ? produtos.find((p) => p.id === it.produtoId)
                : produtos.find((p) => normalizarTexto(p.nome) === normalizarTexto(it.nome));
              const preco = pMatch
                ? Number(
                    pMatch.promocao_ativa && pMatch.preco_promocional && Number(pMatch.preco_promocional) > 0
                      ? pMatch.preco_promocional
                      : pMatch.preco_venda_varejo || 0
                  )
                : 0;
              return acc + preco * Math.max(1, Number(it.quantidade || 1));
            }, 0) ||
            0
        );
        const freteGratisAtivoSac = Boolean(
          contexto.configShippingLoja?.frete_gratis_ativo || loja.frete_gratis_ativo
        );
        const freteGratisMinimoSac = Number(
          contexto.configShippingLoja?.frete_gratis_valor_minimo ||
            loja.frete_gratis_valor_minimo ||
            0
        );
        const opcoesEntregaAtivas = (formasEntrega || []).filter(
          (f) => f.ativo !== false && String(f.tipo || '').toLowerCase() !== 'retirada'
        );
        const resumoTaxasEntrega = opcoesEntregaAtivas
          .slice(0, 4)
          .map((f) => {
            const taxa = Number(f.valor_taxa || 0);
            return `• **${f.nome}**: ${taxa > 0 ? `R$ ${taxa.toFixed(2).replace('.', ',')}` : 'A calcular / conforme região'}`;
          })
          .join('\n');

        if (freteGratisAtivoSac && freteGratisMinimoSac > 0 && subtotalElegivelSac >= freteGratisMinimoSac) {
          blocoFreteEntregaSacola = `Ótimo! Como o seu pedido atingiu **R$ ${subtotalElegivelSac.toFixed(2).replace('.', ',')}**, você garantiu **Frete Grátis**!\n\n`;
        } else if (freteGratisAtivoSac && freteGratisMinimoSac > 0) {
          const faltaSac = Math.max(0, freteGratisMinimoSac - subtotalElegivelSac);
          blocoFreteEntregaSacola =
            `Faltam **R$ ${faltaSac.toFixed(2).replace('.', ',')}** para atingir **Frete Grátis** (mínimo R$ ${freteGratisMinimoSac.toFixed(2).replace('.', ',')}).` +
            (resumoTaxasEntrega ? `\nOpções de entrega:\n${resumoTaxasEntrega}` : '') +
            `\n\n`;
        } else if (resumoTaxasEntrega) {
          blocoFreteEntregaSacola = `Opções de entrega disponíveis:\n${resumoTaxasEntrega}\n\n`;
        }
      }
      const listaOpcoesTxt = opcoesPgtoCfg.opcoes.map((o) => `• **${o.label}**`).join('\n');
      const notaSemEntrega =
        modalidadeEfetiva === 'entrega' && !opcoesPgtoCfg.aceitaPagamentoNaEntrega
          ? '\n\n*(Para esta modalidade de entrega, o pagamento na entrega não está disponível.)*'
          : '';
      logSaidaJevDireta('sacola_escolha_pagamento');
      return {
        texto:
          (blocoFreteEntregaSacola || `Perfeito! Modalidade escolhida: **${rotuloMod}**.\n\n`) +
          `Como você prefere realizar o pagamento?\n${listaOpcoesTxt}${notaSemEntrega}`,
        modalidadeRecebimentoHibrido: modalidadeEfetiva,
        decisaoPagamentoHibrido: null,
        opcoesRapidas: opcoesPgtoCfg.opcoes,
        acaoCta: {
          tipo: 'ver_carrinho',
          label: 'Finalizar no carrinho'
        }
      };
    }

    // [PEIXINHO 2] Grava pedido da sacola (somente produtos) com a modalidade e pagamento escolhidos
    const itensSacolaGravar = contexto.resumoCarrinho!.itens
      .map((it) => {
        const prodMatch = it.produtoId
          ? produtos.find((p) => p.id === it.produtoId)
          : produtos.find((p) => normalizarTexto(p.nome) === normalizarTexto(it.nome));
        if (!prodMatch) return null;
        return {
          produto: prodMatch,
          variacaoId: it.variacaoId || null,
          quantidade: Math.max(1, Number(it.quantidade || 1))
        };
      })
      .filter((x): x is { produto: Produto; variacaoId: string | null; quantidade: number } => Boolean(x));

    if (itensSacolaGravar.length === 0) {
      return {
        texto: 'Não consegui localizar os itens da sacola para registrar agora. Toque no botão abaixo para finalizar no carrinho!',
        acaoCta: { tipo: 'ver_carrinho', label: 'Finalizar no carrinho' }
      };
    }

    const ehUuid = (v?: string | null): v is string =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
    const titularId = ehUuid(clienteAtual?.id) ? clienteAtual!.id : null;
    const titularNomeSac = (clienteAtual?.nome || nomeClienteEfetivo || 'Cliente').trim() || 'Cliente';
    const titularTelSac = (clienteAtual?.whatsapp || clienteAtual?.telefone || '').trim() || null;
    const agoraIsoSac = new Date().toISOString();
    const statusPagamentoRpc =
      decisaoPgto === 'mercado_pago'
        ? 'aguardando_pagamento'
        : decisaoPgto === 'caderneta'
          ? 'caderneta'
          : decisaoPgto === 'fiado'
            ? 'fiado'
            : 'pendente';
    const subtotalSacEstimado = itensSacolaGravar.reduce((acc, i) => {
      const preco = Number(
        i.produto.promocao_ativa && i.produto.preco_promocional && Number(i.produto.preco_promocional) > 0
          ? i.produto.preco_promocional
          : i.produto.preco_venda_varejo || 0
      );
      return acc + preco * i.quantidade;
    }, 0);

    let pedidoIdSac = '';
    let numeroPedidoSac: number | string | null = null;
    let valorTotalSac = subtotalSacEstimado;

    try {
      const { data: rpcRowsSac, error: errRpcSac } = await supabase.rpc(
        'rpc_criar_pedido_catalogo_seguro',
        {
          p_loja_id: loja.id,
          p_produto_ids: itensSacolaGravar.map((i) => i.produto.id),
          p_variacao_ids: itensSacolaGravar.map((i) => i.variacaoId),
          p_quantidades: itensSacolaGravar.map((i) => i.quantidade),
          p_cliente_id: titularId,
          p_tabela_preco_solicitada: 'varejo',
          p_cupom_id: null,
          p_forma_entrega_id: null,
          p_valor_frete: 0,
          p_valor_taxa_domicilio: 0,
          p_levar_produto_no_atendimento: false,
          p_status_pagamento: statusPagamentoRpc,
          p_forma_pagamento_catalogo: decisaoPgto,
          p_eh_venda_caderneta: decisaoPgto === 'caderneta',
          p_ciclo_referencia_caderneta: null,
          p_data_vencimento_fiado: null,
          p_endereco_entrega: null,
          p_observacoes: 'Pedido confirmado via chat Rubi IA no Catálogo Online',
          p_nome_transportadora: null,
          p_servico_correios: null,
          p_tipo_operacao: modalidadeEfetiva,
          p_cliente_nome_avulso: titularNomeSac,
          p_cliente_telefone_avulso: titularTelSac,
          p_cliente_documento_avulso: clienteAtual?.numero_documento || null,
          p_cliente_email_avulso: clienteAtual?.email || null,
          p_data_venda: agoraIsoSac
        }
      );

      if (!errRpcSac && rpcRowsSac) {
        const row = Array.isArray(rpcRowsSac) ? rpcRowsSac[0] : rpcRowsSac;
        if (row?.pedido_id) {
          pedidoIdSac = String(row.pedido_id);
          numeroPedidoSac = row.numero_pedido ?? null;
          valorTotalSac = Number(row.valor_total ?? subtotalSacEstimado);
        }
      } else if (errRpcSac && errRpcSac.code !== 'PGRST202' && errRpcSac.code !== '42883') {
        logger.error('RubiCatalogoService', 'criar_pedido_sacola_chat_rpc', errRpcSac, { loja_id: loja.id });
        return {
          texto: 'Não consegui registrar seu pedido agora. Você pode tentar novamente ou tocar em **Finalizar no carrinho** abaixo.',
          acaoCta: { tipo: 'ver_carrinho', label: 'Finalizar no carrinho' }
        };
      }

      if (!pedidoIdSac) {
        const { data: pedFb, error: errFb } = await supabase
          .from('pedidos')
          .insert([
            {
              loja_id: loja.id,
              cliente_id: titularId,
              origem: 'catalogo_online',
              status: 'pendente',
              status_pagamento: statusPagamentoRpc,
              forma_pagamento_catalogo: decisaoPgto,
              tabela_preco_aplicada: 'varejo',
              subtotal: subtotalSacEstimado,
              subtotal_produtos: subtotalSacEstimado,
              valor_frete: 0,
              valor_taxa_domicilio: 0,
              valor_desconto: 0,
              valor_total: subtotalSacEstimado,
              saldo_devedor: subtotalSacEstimado,
              tipo_operacao: modalidadeEfetiva,
              cliente_nome_avulso: titularNomeSac,
              cliente_telefone_avulso: titularTelSac,
              observacoes: 'Pedido confirmado via chat Rubi IA no Catálogo Online',
              data_venda: agoraIsoSac,
              criado_em: agoraIsoSac,
              atualizado_em: agoraIsoSac
            }
          ])
          .select('id, numero_pedido, valor_total')
          .single();

        if (errFb || !pedFb?.id) {
          logger.error('RubiCatalogoService', 'criar_pedido_sacola_chat_fallback', errFb || new Error('Fallback vazio'), { loja_id: loja.id });
          return {
            texto: 'Não consegui registrar seu pedido agora. Toque em **Finalizar no carrinho** abaixo para concluir!',
            acaoCta: { tipo: 'ver_carrinho', label: 'Finalizar no carrinho' }
          };
        }

        pedidoIdSac = String(pedFb.id);
        numeroPedidoSac = pedFb.numero_pedido ?? null;
        valorTotalSac = Number(pedFb.valor_total ?? subtotalSacEstimado);

        await supabase.from('itens_pedido').insert(
          itensSacolaGravar.map((it) => {
            const preco = Number(
              it.produto.promocao_ativa && it.produto.preco_promocional && Number(it.produto.preco_promocional) > 0
                ? it.produto.preco_promocional
                : it.produto.preco_venda_varejo || 0
            );
            return {
              loja_id: loja.id,
              pedido_id: pedidoIdSac,
              produto_id: it.produto.id,
              tipo_item: it.produto.tipo_item || 'produto',
              variacao_id: it.variacaoId,
              tabela_preco_utilizada: 'varejo',
              nome_produto: it.produto.nome,
              preco_custo_unitario: Number(it.produto.preco_custo || 0),
              preco_venda_unitario: preco,
              quantidade: it.quantidade,
              quantidade_solicitada: it.quantidade,
              unidade_medida: 'UN',
              tipo_unidade: (it.produto.tipo_unidade || 'un').trim() || 'un',
              subtotal: preco * it.quantidade,
              criado_em: agoraIsoSac
            };
          })
        );
      }

      const resumoItensTxt = itensSacolaGravar
        .map((i) => `• ${i.quantidade}x **${i.produto.nome}**`)
        .join('\n');
      const statusLbl =
        decisaoPgto === 'mercado_pago'
          ? 'Aguardando pagamento'
          : decisaoPgto === 'caderneta'
            ? 'Caderneta'
            : decisaoPgto === 'fiado'
              ? 'Fiado'
              : decisaoPgto === 'cartao_debito'
                ? `Cartão de Débito (${modalidadeEfetiva === 'entrega' ? 'na entrega' : 'na loja'})`
                : decisaoPgto === 'cartao_credito'
                  ? `Cartão de Crédito (${modalidadeEfetiva === 'entrega' ? 'na entrega' : 'na loja'})`
                  : `Dinheiro (${modalidadeEfetiva === 'entrega' ? 'na entrega' : 'na loja'})`;
      const urlPagarMp =
        decisaoPgto === 'mercado_pago' && pedidoIdSac
          ? `${typeof window !== 'undefined' ? window.location.origin : ''}/catalog/${loja.slug_catalogo || loja.id}?pagar_pedido=${pedidoIdSac}`
          : null;
      const blocoMp = urlPagarMp ? `\n\n[Pagar online (Mercado Pago)](${urlPagarMp})` : '';

      logSaidaJevDireta('sacola_pedido_criado_chat');
      return {
        texto:
          (decisaoPgto === 'mercado_pago'
            ? `Pedido registrado! Aguardando pagamento ✅\n\n`
            : `Pedido confirmado com sucesso! ✅\n\n`) +
          `${resumoItensTxt}\n\n` +
          `• **Recebimento:** ${modalidadeEfetiva === 'retirada' ? 'Retirada na loja' : 'Entrega'}\n` +
          `• **Valor:** R$ ${valorTotalSac.toFixed(2).replace('.', ',')}` +
          (numeroPedidoSac ? `\n• **Pedido:** #${numeroPedidoSac} (${statusLbl})` : `\n• **Pagamento:** ${statusLbl}`) +
          blocoMp,
        modalidadeRecebimentoHibrido: null,
        decisaoPagamentoHibrido: null,
        textoAudioCurto:
          decisaoPgto === 'mercado_pago'
            ? 'Prontinho! Seu pedido foi encaminhado. Deixei o botão de pagamento pelo Mercado Pago logo aqui acima.'
            : undefined,
        pedidoConfirmado: true
      };
    } catch (errSac) {
      logger.error('RubiCatalogoService', 'criar_pedido_sacola_chat_excecao', errSac, { loja_id: loja.id });
      return {
        texto: 'Ocorreu um erro ao registrar seu pedido agora. Toque em **Finalizar no carrinho** abaixo para concluir!',
        acaoCta: { tipo: 'ver_carrinho', label: 'Finalizar no carrinho' }
      };
    }
  }

  if (ehConfirmacaoSacolaAtual && !ehRastreioExplicito) {
    const itensSacola = contexto.resumoCarrinho?.itens || [];
    const totalSacola = Number(contexto.resumoCarrinho?.total || 0);
    const resumoItensSacola = itensSacola
      .slice(0, 6)
      .map((it) => `• ${Number(it.quantidade || 1)}x **${it.nome}**`)
      .join('\n');
    const temMaisItens = itensSacola.length > 6 ? `\n• ...e mais ${itensSacola.length - 6} item(ns)` : '';
    const linhaTotal =
      totalSacola > 0 ? `\n\nSubtotal na sacola: **R$ ${totalSacola.toFixed(2).replace('.', ',')}**.` : '';
    const temPreReservaServ = Boolean(contexto.preReservaAtiva?.servicoNome);
    const blocoPreReservaTxt = temPreReservaServ
      ? `\n\nSeu agendamento pré-reservado de **${contexto.preReservaAtiva!.servicoNome}** também segue incluído.`
      : '';

    const totalSacolaFmt = `R$ ${totalSacola.toFixed(2).replace('.', ',')}`;
    // [PEIXINHO 2] Áudio curto sem ler nomes dos produtos no resumo da sacola
    const textoAudioResumoSacola =
      totalSacola > 0
        ? temPreReservaServ
          ? `O total dos produtos na sua sacola ficou em ${totalSacolaFmt}. Como você prefere receber: retirar na loja junto com o serviço ou receber por entrega?`
          : `O total do seu pedido ficou em ${totalSacolaFmt}. Como você prefere receber: retirar na loja ou receber por entrega?`
        : temPreReservaServ
          ? 'Como você prefere receber os produtos: retirar na loja junto com o serviço ou receber por entrega?'
          : 'Como você prefere receber o seu pedido: retirar na loja ou receber por entrega?';

    const modJaSalva = contexto.modalidadeRecebimentoHibrido || null;
    if (itensSacola.length > 0 && !modJaSalva) {
      logSaidaJevDireta('confirmar_sacola_escolha_recebimento');
      return {
        texto:
          `Perfeito! Aqui está o resumo da sua sacola:\n\n${resumoItensSacola}${temMaisItens}${linhaTotal}${blocoPreReservaTxt}\n\n` +
          (temPreReservaServ
            ? `Como você prefere receber os **produtos**?\n• **Retirar na loja junto com o serviço**\n• **Receber por entrega**`
            : `Como você prefere receber o **seu pedido**?\n• **Retirar na loja**\n• **Receber por entrega**`),
        modalidadeRecebimentoHibrido: null,
        textoAudioCurto: textoAudioResumoSacola,
        opcoesRapidas: [
          {
            label: temPreReservaServ ? 'Retirar na loja junto com o serviço' : 'Retirar na loja',
            mensagem: temPreReservaServ ? 'Retirar na loja junto com o serviço' : 'Retirar na loja'
          },
          {
            label: 'Quero entrega',
            mensagem: 'Quero entrega'
          }
        ],
        acaoCta: {
          tipo: 'ver_carrinho',
          label: 'Finalizar no carrinho'
        }
      };
    }

    logSaidaJevDireta('confirmar_sacola_atual');
    return {
      texto:
        itensSacola.length > 0
          ? `Perfeito! Vamos confirmar a sua sacola atual:\n\n${resumoItensSacola}${temMaisItens}${linhaTotal}${blocoPreReservaTxt}\n\nToque no botão abaixo para escolher a entrega/retirada e a forma de pagamento!`
          : `Perfeito! Toque no botão abaixo para revisar a sua sacola, escolher a entrega/retirada e confirmar a forma de pagamento!`,
      // [PEIXINHO 2] Áudio curto sem ler nomes dos produtos
      textoAudioCurto:
        totalSacola > 0
          ? `O total do seu pedido ficou em ${totalSacolaFmt}. Toque no botão abaixo para revisar a sacola, escolher a entrega e o pagamento.`
          : 'Toque no botão abaixo para revisar a sua sacola, escolher a entrega ou retirada e confirmar o pagamento.',
      acaoCta: {
        tipo: 'ver_carrinho',
        label: 'Finalizar no carrinho'
      }
    };
  }

  if (triagemJev.intencao === 'rastreio_pedido' && ehRastreioExplicito) {
    const res = await rubiCatalogoJevService.rastrearPedidoCliente(pergunta, contexto);
    logSaidaJevDireta('rastreio_pedido');
    return res;
  }

  if (triagemJev.intencao === 'comprovante_pix') {
    const res = await rubiCatalogoJevService.processarComprovantePix(pergunta, contexto);
    logSaidaJevDireta('comprovante_pix');
    return res;
  }

  if (triagemJev.intencao === 'reclamacao_urgente') {
    logSaidaJevDireta('reclamacao_urgente');
    return rubiCatalogoJevService.processarReclamacaoUrgente(pergunta, contexto);
  }

  if (triagemJev.intencao === 'orcamento_atacado') {
    logSaidaJevDireta('orcamento_atacado');
    return rubiCatalogoJevService.processarDuvidaAtacado(contexto);
  }

  if (triagemJev.intencao === 'duvida_frete') {
    const res = await formatarRespostaEntregaInteligente(contexto);
    logSaidaJevDireta('duvida_frete');
    return res;
  }

  if (triagemJev.intencao === 'horario_funcionamento') {
    logSaidaJevDireta('horario_funcionamento');
    return rubiCatalogoJevService.processarHorarioFuncionamento(contexto);
  }

  if (triagemJev.intencao === 'duvida_pagamento') {
    logSaidaJevDireta('duvida_pagamento');
    return rubiCatalogoJevService.processarDuvidaPagamento(contexto);
  }

  if (triagemJev.intencao === 'listagem_catalogo') {
    // [BUSCA-MULTI-CATALOGO] Nunca responder com total geral (ex.: 82 opções) se o cliente pediu compra de produtos específicos
    const ehCompraEspecifica = detectarIntencaoCompraProdutoFisico(pNorm, ehIntencaoAgendamentoServico);
    if (buscaMultiPrecoce.grupos.length >= 2) {
      logSaidaJevDireta('listagem_catalogo_multi_termo');
      return montarRespostaMultiTermoProdutos(buscaMultiPrecoce, modoVozAtivo);
    }
    const buscaSingleProduto = ehCompraEspecifica
      ? buscarTodosProdutosPorIntencao(perguntaCorrigida, produtos, [], segmento, true, true)
      : { itens: [], ehBuscaGenerica: true, palavrasTermo: [] };
    if (ehCompraEspecifica && !buscaSingleProduto.ehBuscaGenerica && buscaSingleProduto.itens.length > 0) {
      const exibidosSingle = buscaSingleProduto.itens.slice(0, limiteLista);
      const termoLbl = pluralizarRotuloCatalogo(buscaSingleProduto.palavrasTermo.join(' '));
      logSaidaJevDireta('listagem_catalogo_produto_filtrado');
      return {
        texto: `Encontrei **${buscaSingleProduto.itens.length}** ${buscaSingleProduto.itens.length === 1 ? 'opção' : 'opções'} de **${termoLbl}**! Separei os destaques nos cards abaixo. Toque em **+ Adicionar** ou me diga se procura alguma marca específica.`,
        produtosSugeridos: exibidosSingle
      };
    }
    logSaidaJevDireta('listagem_catalogo');
    return montarRespostaPortfolioReal(
      { ...contexto, produtos },
      ehCompraEspecifica ? 'produtos' : 'geral'
    );
  }

  if (triagemJev.intencao === 'dados_contato') {
    const dadosCadastro = detectarDadosCadastroNaMensagem(pergunta, nomeClienteEfetivo);
    const telFormatado = dadosCadastro.telefone ? ` (${dadosCadastro.telefone})` : '';
    logSaidaJevDireta('dados_contato');
    return {
      texto: `Perfeito, já anotei seu WhatsApp${telFormatado}! O que você gostaria de buscar no catálogo agora?`,
      dadosCadastroDetectados: dadosCadastro
    };
  }

  // 5. DETECÇÃO DE DADOS DE CADASTRO NA MENSAGEM
  const dadosCadastro = detectarDadosCadastroNaMensagem(pergunta, nomeClienteEfetivo);
  const ehDuvidaDeProduto = Boolean(produtoAlvo);

  if (dadosCadastro.nome && !nomeClienteEfetivo && !produtoAlvo && !ehDuvidaDeProduto && !estavaEmAgendamentoHistorico) {
    const nomeDetectado = dadosCadastro.nome;
    return {
      texto: `Prazer em te atender, **${nomeDetectado}**! O que você gostaria de buscar hoje no catálogo da **${nomeLoja}**?`,
      dadosCadastroDetectados: dadosCadastro
    };
  }

  // 6. SAUDAÇÕES NATURAIS PURAS
  const termosPerguntaNaoSaudacao = [
    'duvida', 'produto', 'informac', 'saber', 'preco', 'quanto', 'entrega', 'frete',
    'embalagem', 'como funciona', 'serve', 'usar', 'gostaria', 'indica', 'vende', 'tem', 'posso', 'qual'
  ];
  const contemTermoPergunta = termosPerguntaNaoSaudacao.some(t => pNorm.includes(t));
  const fraseLimpa = pNorm.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  const ehSaudacaoPura =
    !produtoAlvo &&
    !ehDuvidaDeProduto &&
    !contemTermoPergunta &&
    ehSaudacaoCurtaCatalogo(fraseLimpa);
  if (ehSaudacaoPura) {
    const saudacaoHorario = obterSaudacaoPorHorario();
    const primeiroNomeCliente = nomeClienteEfetivo.trim().split(/\s+/)[0] || '';
    if (!primeiroNomeCliente) {
      return {
        texto: `${saudacaoHorario}! Em que posso te ajudar?`
      };
    }
    return {
      texto: `${saudacaoHorario}, **${primeiroNomeCliente}**! Em que posso te ajudar?`
    };
  }

  // E. Dúvidas sobre Como se Cadastrar / Cadastro
  const termosCadastroDuvida = [
    'como eu faco para me cadastrar', 'como faco para me cadastrar', 'como me cadastrar',
    'como faco o cadastro', 'como fazer cadastro', 'como me cadastro', 'quero me cadastrar',
    'onde me cadastro', 'precisa de cadastro', 'como faco meu cadastro', 'fazer cadastro',
    'como cadastrar', 'como se cadastrar', 'preciso me cadastrar', 'fazer o cadastro'
  ];
  if (termosCadastroDuvida.some(t => pNorm.includes(t))) {
    return {
      texto: `Você pode informar seu **Nome**, **WhatsApp** e **Endereço** aqui mesmo no chat ou preencher rapidinho ao finalizar a sua sacola.`
    };
  }

  // F. Intenção de Fechar Pedido / Finalizar Compra / Fazer o Pedido
  const termosIntencaoPedido = [
    'fazer o pedido', 'fazer pedido', 'fechar pedido', 'fechar o pedido',
    'finalizar pedido', 'finalizar compra', 'concluir pedido', 'concluir compra',
    'confirmar pedido', 'confirmar o pedido', 'pode confirmar', 'pode finalizar',
    'quero pedir', 'como peco', 'como peço', 'onde peco', 'onde peço',
    'como faco o pedido', 'como faco pra pedir', 'quero comprar', 'como comprar',
    'fechar a sacola', 'vou querer esses', 'quero fechar', 'pode fechar', 'quero finalizar'
  ];
  if (termosIntencaoPedido.some(t => pNorm.includes(t))) {
    return {
      texto: `Para finalizar seu pedido, toque no botão abaixo para abrir o **Carrinho**, conferir seus itens e confirmar a forma de entrega e pagamento!`,
      acaoCta: {
        tipo: 'ver_carrinho',
        label: 'Ir para o carrinho'
      }
    };
  }

  // 7. RESPOSTA A LISTA/CARDS ANTERIORES (ex.: "1", "a primeira", "a 1", "a laser", "cera", "fotodepilação")
  const ultimaMsgRubiParaLista =
    [...historicoMensagens].reverse().find((m) => m.autor === 'rubi')?.texto || '';
  const opcoesDaListaAnterior =
    Array.isArray(contexto.ultimosProdutosSugeridos) && contexto.ultimosProdutosSugeridos.length >= 2
      ? contexto.ultimosProdutosSugeridos
      : extrairOpcoesListadasUltimaMsgRubi(ultimaMsgRubiParaLista, produtos);
  const escolhidoDaLista =
    !produtoAlvo && opcoesDaListaAnterior.length >= 2
      ? resolverEscolhaDaListaAnterior(perguntaCorrigida, opcoesDaListaAnterior)
      : null;

  if (escolhidoDaLista) {
    const precoItem = Number(
      escolhidoDaLista.promocao_ativa &&
        escolhidoDaLista.preco_promocional &&
        Number(escolhidoDaLista.preco_promocional) > 0
        ? escolhidoDaLista.preco_promocional
        : escolhidoDaLista.preco_venda_varejo || 0
    );
    const precoFmt = precoItem.toFixed(2).replace('.', ',');
    const ehServicoEsc = String(escolhidoDaLista.tipo_item || '').toLowerCase() === 'servico';
    if (!ehServicoEsc) {
      return {
        texto: `Perfeito! **${escolhidoDaLista.nome}** está por **R$ ${precoFmt}**. Toque em **+ Adicionar** no card abaixo para colocar na sua sacola.`,
        produtosSugeridos: [escolhidoDaLista]
      };
    }
    const dataNaMsg = extrairDataYmdDoTexto(perguntaCorrigida, obterHojeBrasilYmd());
    const horaNaMsg = extrairHoraInicioDoTexto(perguntaCorrigida);
    if (dataNaMsg && horaNaMsg) {
      const resPreLista = await tentarPreReservarHorarioCatalogo({
        servico: escolhidoDaLista,
        dataYmd: dataNaMsg,
        horaInformada: horaNaMsg,
        profissionalTextoRef: perguntaCorrigida,
        contexto
      });
      return {
        texto: resPreLista.texto,
        produtosSugeridos: resPreLista.ok ? [] : [escolhidoDaLista],
        ...(resPreLista.preReservaAtiva !== undefined ? { preReservaAtiva: resPreLista.preReservaAtiva } : {})
      };
    }
    return {
      texto: `Perfeito! Você escolheu **${escolhidoDaLista.nome}** (R$ ${precoFmt}). Para qual dia você gostaria de agendar?`,
      produtosSugeridos: [escolhidoDaLista]
    };
  }

  // 7.1. BUSCA PRELIMINAR DE SERVIÇOS E PRODUTOS RECOMENDADOS (Sem trazer serviços aleatórios em continuações)
  const servicosCompativeisRaw = ehIntencaoAgendamentoServico
    ? buscarServicosCompativeisPorIntencao(perguntaCorrigida, produtos, 20, categorias)
    : [];

  // Se houve match único específico (ex.: "depilação a laser" -> 1 serviço), avança direto sem re-listar a categoria!
  if (!produtoAlvo && servicosCompativeisRaw.length === 1) {
    produtoAlvo = servicosCompativeisRaw[0];
  }

  // Regra quando houver 2+ serviços correspondentes (nome, categoria, subcategoria ou sub-subcategoria):
  // NÃO consultar horários nem escolher um arbitrariamente — listar todas as opções com nome e valor + cards Agendar.
  if (
    !produtoAlvo &&
    servicosCompativeisRaw.length >= 2 &&
    !detectarPerguntaComoAgendar(pNorm) &&
    !detectarPerguntaEquipeProfissionais(pNorm)
  ) {
    const tokensTermo = normalizarTextoLimpo(perguntaCorrigida)
      .split(' ')
      .filter((w) => w.length >= 3 && !STOPWORDS_AGENDAMENTO.has(w) && !/^\d+$/.test(w));
    const frasePerguntaSemPrep = normalizarFraseSemPreposicoes(perguntaCorrigida);
    const mapaCatsLocal = criarMapaCategorias(categorias);
    let rotuloGrupo = tokensTermo.join(' ').trim();

    // Prioriza categoria/subcategoria/grupo cuja frase (sem preposições) bate exatamente na pergunta
    const nomesCatsUnicos = new Set<string>();
    for (const s of servicosCompativeisRaw) {
      for (const cid of [s.categoria_id, s.subcategoria_id, s.sub_subcategoria_id]) {
        const nomeCat = cid ? mapaCatsLocal.get(String(cid)) : undefined;
        if (nomeCat) nomesCatsUnicos.add(nomeCat.trim());
      }
      if (s.categoria?.nome) nomesCatsUnicos.add(s.categoria.nome.trim());
    }
    const escaparRxRot = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const catsFraseExata = Array.from(nomesCatsUnicos)
      .map((nomeCat) => ({ nomeCat, semPrep: normalizarFraseSemPreposicoes(nomeCat) }))
      .filter(
        (c) =>
          c.semPrep.length >= 4 &&
          frasePerguntaSemPrep &&
          new RegExp(`\\b${escaparRxRot(c.semPrep)}\\b`).test(frasePerguntaSemPrep)
      )
      .sort((a, b) => b.semPrep.length - a.semPrep.length);

    if (catsFraseExata.length > 0) {
      rotuloGrupo = formatarRotuloCategoriaNatural(catsFraseExata[0].nomeCat);
    } else {
      for (const nomeCat of nomesCatsUnicos) {
        const catNorm = normalizarTextoLimpo(nomeCat);
        if (tokensTermo.some((tok) => catNorm.includes(tok) || catNorm.includes(singularizarPalavra(tok)))) {
          rotuloGrupo = formatarRotuloCategoriaNatural(nomeCat);
          break;
        }
      }
    }

    const exibidosServicos = servicosCompativeisRaw.slice(0, limiteLista);
    const temMaisServicos = servicosCompativeisRaw.length > exibidosServicos.length;
    const listaNatural = formatarListaEmProsaNatural(
      exibidosServicos.map((srv) => srv.nome)
    );
    const sufixoGrupo = rotuloGrupo ? ` de ${rotuloGrupo}` : '';
    const metaVerTodos = temMaisServicos
      ? extrairMetadadosFiltroVerTodas(tokensTermo, servicosCompativeisRaw, categorias)
      : null;
    const acaoCtaVerTodos = criarAcaoCtaVerTodasOpcoes(metaVerTodos);
    const textoLista = temMaisServicos
      ? `Temos ${servicosCompativeisRaw.length} opções${sufixoGrupo}, e separei as principais abaixo (${listaNatural}). As demais estão disponíveis no catálogo. Qual delas você prefere?`
      : `Temos ${servicosCompativeisRaw.length} opções${sufixoGrupo}: ${listaNatural}. Qual delas você prefere?`;

    return {
      texto: textoLista,
      produtosSugeridos: exibidosServicos,
      acaoCta: acaoCtaVerTodos
    };
  }
  const ehContinuacaoSemNovoServico =
    !produtoAlvo &&
    servicosCompativeisRaw.length === 0 &&
    (ehIntencaoAgendamentoServico || estavaEmAgendamentoHistorico) &&
    /\b(hoje|amanha|agora|depois|segunda|terca|quarta|quinta|sexta|sabado|domingo|manha|tarde|noite|\d{1,2}(?::\d{2}|h)|preferencia|tanto\s+faz|qualquer|pode\s+ser|com\s+(?:a|o)\s+[a-z]|nao\s+tenho|sem\s+preferencia|nao|so\s+isso|pode\s+confirmar|confirma|confirmar|sim|fechado|apenas\s+esse|apenas\s+isso|pode\s+fechar)\b/.test(
      pNorm
    );
  const servicosDoHistorico =
    ehContinuacaoSemNovoServico
      ? obterServicosEmFocoDoHistorico(historicoMensagens, produtos, ultimoProdutoSugerido)
      : [];
  const servicosCompativeis =
    servicosCompativeisRaw.length > 0 ? servicosCompativeisRaw : servicosDoHistorico;

  // [BUSCA-MULTI-CATALOGO] Filtra apenas produtos físicos quando há intenção de compra (nunca mistura serviços agendáveis)
  const ehIntencaoCompraFisica = detectarIntencaoCompraProdutoFisico(pNorm, ehIntencaoAgendamentoServico);
  const resultadoBuscaProdutosTotal =
    !ehContinuacaoSemNovoServico && servicosCompativeis.length === 0
      ? buscarTodosProdutosPorIntencao(
          perguntaCorrigida,
          produtos,
          [],
          segmento,
          true,
          ehIntencaoCompraFisica
        )
      : { itens: [], ehBuscaGenerica: false, palavrasTermo: [] };

  const produtosSugeridosPre =
    servicosCompativeis.length > 0
      ? servicosCompativeis
      : ehContinuacaoSemNovoServico
        ? []
        : buscarProdutosPorIntencao(
            perguntaCorrigida,
            produtos,
            Math.min(3, limiteLista),
            produtosJaSugeridosIds,
            segmento,
            ehIntencaoCompraFisica
          );

  // 8. CONSULTA À IA GENERATIVA GEMINI (100% UNIFICADA VIA EDGE FUNCTION gemini-proxy + _shared/geminiModelSelector)
  if (loja?.id) {
    try {
      const produtosAtivos = produtos.filter(
        p =>
          p.ativo !== false &&
          p.exibir_catalogo !== false &&
          p.exclusivo_combo !== true &&
          (!p.loja_id || p.loja_id === loja.id)
      );

      const catalogoMap = new Map<string, Produto>();
      if (produtoAlvo) {
        catalogoMap.set(produtoAlvo.id, produtoAlvo);
      }
      if (ultimoProdutoSugerido && !catalogoMap.has(ultimoProdutoSugerido.id)) {
        catalogoMap.set(ultimoProdutoSugerido.id, ultimoProdutoSugerido);
      }

      const incluirDescNoResumo = ehIntencaoAgendamentoServico || Boolean(produtoAlvo);
      let prodsRelevantes: Produto[] = [];

      if (servicosCompativeis.length > 0 && (ehIntencaoAgendamentoServico || ehContinuacaoSemNovoServico)) {
        for (const s of servicosCompativeis.slice(0, 12)) {
          if (!catalogoMap.has(s.id)) {
            catalogoMap.set(s.id, s);
          }
        }
      } else if (!ehContinuacaoSemNovoServico) {
        const limiteRelevantes = triagemJev.intencao === 'duvida_produto' ? 8 : 12;
        prodsRelevantes = buscarProdutosPorIntencao(
          perguntaCorrigida,
          produtos,
          limiteRelevantes,
          [],
          segmento,
          ehIntencaoCompraFisica
        );
        if (prodsRelevantes.length > 0) {
          for (const p of prodsRelevantes.slice(0, limiteRelevantes)) {
            if (!catalogoMap.has(p.id)) {
              catalogoMap.set(p.id, p);
            }
          }
        } else {
          const limiteFallbackGeral = triagemJev.intencao === 'conversa_geral' ? 10 : 15;
          for (const p of produtosAtivos) {
            if (catalogoMap.size >= limiteFallbackGeral) break;
            if (!catalogoMap.has(p.id)) {
              catalogoMap.set(p.id, p);
            }
          }
        }
      }

      const catalogoResumo = Array.from(catalogoMap.values()).map(p => ({
        id: p.id,
        nome: p.nome,
        tipo_item: p.tipo_item || 'produto',
        categoria: p.categoria?.nome || '',
        preco: Number(p.preco_promocional || p.preco_venda_varejo || 0).toFixed(2),
        ...(String(p.tipo_item || '').toLowerCase() === 'servico'
          ? { duracao_min: Number(p.duracao_estimada_minutos || 30) }
          : {}),
        ...(incluirDescNoResumo && p.descricao ? { descricao: p.descricao.slice(0, 80) } : {})
      }));

      // Consultar profissionais e próxima disponibilidade apenas quando a mensagem pedir horário/profissional ou focar 1 serviço
      let blocoAgendaServicos = '';
      const nomesProfsAgendaSet = new Set<string>();
      let profsAgendaCarregados = false;
      const pediuHorarioOuProfissional =
        /\b(hoje|amanha|agora|horario|horarios|vaga|vagas|disponib|disponivel|livre|proximo|mais\s+cedo|segunda|terca|quarta|quinta|sexta|sabado|domingo|\d{1,2}h|\d{1,2}:\d{2}|profissiona|quem\s+atende|cabeleireir|manicure|barbeir)\b/i.test(
          pNorm
        );
      const ehServicoAlvoUnico = Boolean(produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico');
      // Quando ehServicoAlvoUnico é true, infoProdutoAlvo já consulta obterResumoDisponibilidadeServico (evita query duplicada)
      const deveConsultarAgenda = !ehServicoAlvoUnico && (pediuHorarioOuProfissional || servicosCompativeis.length === 1);

      const servicosParaAgenda =
        deveConsultarAgenda && servicosCompativeis.length > 0
          ? servicosCompativeis.slice(0, 2)
          : [];

      if (servicosParaAgenda.length > 0) {
        const tAgenda0 = Date.now();
        const consultaAgendaPromise = Promise.allSettled(
          servicosParaAgenda.map(async (srv) => {
            const profs = await agendamentoService
              .listarProfissionaisHabilitadosPorServico(loja.id, srv.id)
              .catch(() => []);
            const disp =
              profs.length > 0
                ? await agendamentoService
                    .buscarProximaDisponibilidadeServico(
                      loja.id,
                      srv.id,
                      Number(srv.duracao_estimada_minutos || 30),
                      2,
                      profs,
                      obterAntecedenciaMinimaAgendamentoHoras(loja)
                    )
                    .catch(() => null)
                : null;
            const nomesProfs = profs
              .map((pr) => pr?.nome_completo)
              .filter(Boolean)
              .slice(0, 6);
            if (profs.length > 0) profsAgendaCarregados = true;
            for (const np of nomesProfs) nomesProfsAgendaSet.add(np);
            const listaHorariosDisp =
              disp?.horariosExemplo && disp.horariosExemplo.length > 0
                ? disp.horariosExemplo
                : disp?.primeiroHorario
                  ? [disp.primeiroHorario]
                  : [];
            const horariosDispTxt = formatarHorariosPorTurnoNatural(listaHorariosDisp);
            const profsDispTxt =
              nomesProfs.length > 0 ? formatarListaEmProsaNatural(nomesProfs) : 'equipe da loja';
            const ymdDisp = disp?.dataFormatada ? converterDataBrParaYmd(disp.dataFormatada) : null;
            const dataRelDisp = ymdDisp
              ? formatarDataRelativaCurta(ymdDisp)
              : disp?.diaSemanaLabel || '';
            const resumoDisp =
              disp?.disponivelHoje && horariosDispTxt
                ? `Para hoje, horários livres com ${profsDispTxt}: ${horariosDispTxt}`
                : horariosDispTxt && dataRelDisp
                  ? `Próxima vaga ${dataRelDisp} com ${profsDispTxt}: ${horariosDispTxt}`
                  : 'Consulte horários pelo botão Agendar';
            return `- [${srv.id}] ${srv.nome} | Profissionais: ${nomesProfs.length > 0 ? nomesProfs.join(', ') : 'Equipe da loja'} | Agenda: ${resumoDisp}`;
          })
        );

        const timeoutAgendaPromise = new Promise<null>((resolve) => {
          setTimeout(() => resolve(null), 1800);
        });

        const resultadosAgenda = await Promise.race([consultaAgendaPromise, timeoutAgendaPromise]);
        agendaMs = Date.now() - tAgenda0;

        if (Array.isArray(resultadosAgenda)) {
          const linhasAgenda = resultadosAgenda
            .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
            .map((r) => r.value);

          if (linhasAgenda.length > 0) {
            blocoAgendaServicos = `\nAGENDA REAL:\n${linhasAgenda.join('\n')}\n`;
          }
        }
        if (!blocoAgendaServicos) {
          blocoAgendaServicos =
            '\nAGENDA: Horários não carregados agora — NÃO invente horários; oriente a tocar em **Agendar** no card abaixo.\n';
        }
      }

      const historicoTexto = historicoMensagens.length > 0
        ? historicoMensagens.slice(-8).map(m => `${m.autor === 'rubi' ? 'Rubi' : 'Cliente'}: ${m.texto}`).join('\n')
        : '';

      const infoCarrinhoTexto = resumoCarrinho && resumoCarrinho.itens.length > 0
        ? `CARRINHO ATUAL DO CLIENTE: ${resumoCarrinho.itens.map(i => `${i.quantidade}x ${i.nome}`).join(', ')} (Total: R$ ${resumoCarrinho.total.toFixed(2)})`
        : 'CARRINHO ATUAL DO CLIENTE: Vazio';

      let infoProdutoAlvo = '';
      if (produtoAlvo) {
        const ehServicoAlvo = String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico';
        const catNomes = [
          produtoAlvo.categoria_id ? categorias.find((c) => c.id === produtoAlvo.categoria_id)?.nome : undefined,
          produtoAlvo.subcategoria_id ? categorias.find((c) => c.id === produtoAlvo.subcategoria_id)?.nome : undefined,
          produtoAlvo.sub_subcategoria_id ? categorias.find((c) => c.id === produtoAlvo.sub_subcategoria_id)?.nome : undefined
        ].filter((n): n is string => Boolean(n && n.trim()));
        const trilhaCategoriaAlvo =
          catNomes.length > 0 ? catNomes.join(' > ') : produtoAlvo.categoria?.nome || 'Geral';
        const unidadeAlvo = (produtoAlvo.tipo_unidade || 'un').trim() || 'un';
        const varsAtivasAlvo =
          produtoAlvo.tem_variacoes && Array.isArray(produtoAlvo.variacoes)
            ? produtoAlvo.variacoes.filter((v) => v.ativo !== false)
            : [];
        const descricaoIntegralAlvo = sanitizarCaixaTexto(produtoAlvo.descricao || '').slice(0, 2500);
        const mpAtivoLoja = Boolean(loja.configuracoes_extras?.pagamentos_digitais?.mercado_pago?.ativo);
        const pagamentosLoja = [
          mpAtivoLoja ? 'Pix imediato' : 'Pix',
          'Cartão de crédito e débito',
          'Dinheiro'
        ].join(', ');

        if (ehServicoAlvo) {
          const { textoDisponibilidade, textoLocal, nomesProfs } = await obterResumoDisponibilidadeServico(loja, produtoAlvo);
          if (nomesProfs.length > 0) profsAgendaCarregados = true;
          for (const np of nomesProfs) nomesProfsAgendaSet.add(np);
          const duracaoMin = Number(produtoAlvo.duracao_estimada_minutos || 30);

          infoProdutoAlvo = `
SERVIÇO ESPECÍFICO EM CONSULTA / DÚVIDA DO CLIENTE:
- ID: "${produtoAlvo.id}"
- Nome Exato: "${produtoAlvo.nome}"
- Categoria / Subcategoria: "${trilhaCategoriaAlvo}"
- Duração Estimada: ${duracaoMin} minutos
- Preço: R$ ${Number(produtoAlvo.preco_venda_varejo || 0).toFixed(2)}
${produtoAlvo.promocao_ativa && produtoAlvo.preco_promocional ? `- Preço Promocional Atual: R$ ${Number(produtoAlvo.preco_promocional).toFixed(2)} (OFERTA ESPECIAL ATIVA)` : ''}
- Disponibilidade Real na Agenda: ${textoDisponibilidade}
- Local de Atendimento: ${textoLocal}
- Descrição Cadastrada na Loja: ${descricaoIntegralAlvo ? `"${descricaoIntegralAlvo}"` : '(Descrição curta/não detalhada no cadastro)'}
- Pagamentos Aceitos: ${pagamentosLoja}

INSTRUÇÃO CRÍTICA PARA RESPOSTA SOBRE ESTE SERVIÇO:
- Este item é um SERVIÇO (NÃO possui controle de estoque físico).
- É TERMINANTEMENTE PROIBIDO dizer que o serviço está "esgotado", "sem estoque", "indisponível para agendamento", "Assim que estiver liberado novamente" ou mencionar "(Retirada no Balcão)".
- NÃO encerre com "Toque no botão abaixo para Agendar" — conduza a conversa naturalmente como no WhatsApp:
  * Se o cliente ainda NÃO informou o dia desejado, pergunte diretamente: "Para qual dia você gostaria de marcar?" (sem despejar preço/duração se ele não perguntou).
  * Se o cliente informou o dia ou pediu disponibilidade, informe exatamente as vagas e profissionais reais acima ("${textoDisponibilidade}") e pergunte: "Você tem preferência por alguma profissional e qual horário gostaria?"
- NÃO inclua [PRODUTOS_RECOMENDADOS: ...] ao perguntar data, profissional, horário, adição de novos itens ou ao confirmar o agendamento.
`;
        } else {
          const estoqueAlvoTexto =
            varsAtivasAlvo.length > 0
              ? varsAtivasAlvo
                  .map(
                    (v) =>
                      `${v.valor_variacao_1}${v.valor_variacao_2 ? ` / ${v.valor_variacao_2}` : ''}: ${Number(
                        v.quantidade_estoque || 0
                      )} ${unidadeAlvo} (R$ ${Number(v.preco_venda_varejo || produtoAlvo.preco_venda_varejo || 0).toFixed(2)})`
                  )
                  .join(' | ')
              : Number(produtoAlvo.quantidade_estoque || 0) > 0
              ? `${Number(produtoAlvo.quantidade_estoque)} ${unidadeAlvo} disponíveis`
              : 'Esgotado no momento';
          const formasEntregaNomes = formasEntrega
            .filter((f) => f.ativo !== false)
            .map((f) => f.nome)
            .filter(Boolean);

          const pediuDetalhesTecnicos =
            /(?:detalhe|especifica|ficha|t[eé]cnic|mais\s+informa|caracter[ií]stica|compatib|dimens|voltagem|pot[eê]ncia|capacidade)/i.test(
              perguntaCorrigida
            );
          let blocoSpecsWebCatalogo = '';
          if (pediuDetalhesTecnicos && descricaoIntegralAlvo.length < 160) {
            const specsWeb = await buscarEspecificacoesProdutoSerper(produtoAlvo.nome, loja).catch(() => []);
            if (specsWeb.length > 0) {
              blocoSpecsWebCatalogo = `\n- Especificações Técnicas Coletadas na Web (Serper.dev):\n${specsWeb
                .slice(0, 3)
                .map((s) => `  • [${s.fonte}] ${s.titulo}: ${s.snippet.slice(0, 220)}`)
                .join('\n')}`;
            }
          }

          infoProdutoAlvo = `
PRODUTO ESPECÍFICO EM CONSULTA / DÚVIDA DO CLIENTE:
- ID: "${produtoAlvo.id}"
- Nome Exato: "${produtoAlvo.nome}"
- Categoria / Subcategoria: "${trilhaCategoriaAlvo}"
${produtoAlvo.codigo_interno ? `- SKU: "${produtoAlvo.codigo_interno}"` : ''}
${produtoAlvo.codigo_barras ? `- Código de Barras (EAN): "${produtoAlvo.codigo_barras}"` : ''}
- Preço Varejo: R$ ${Number(produtoAlvo.preco_venda_varejo || 0).toFixed(2)}
${produtoAlvo.promocao_ativa && produtoAlvo.preco_promocional ? `- Preço Promocional Atual: R$ ${Number(produtoAlvo.preco_promocional).toFixed(2)} (OFERTA ESPECIAL ATIVA)` : ''}
${Number(produtoAlvo.preco_venda_atacado || 0) > 0 ? `- Preço Atacado (${produtoAlvo.qtd_minima_atacado || 1}+ ${unidadeAlvo}): R$ ${Number(produtoAlvo.preco_venda_atacado).toFixed(2)}` : ''}
- Disponibilidade / Estoque Real na Loja: ${estoqueAlvoTexto}
- Descrição Cadastrada na Loja: ${descricaoIntegralAlvo ? `"${descricaoIntegralAlvo}"` : '(Descrição curta/não detalhada no cadastro)'}${blocoSpecsWebCatalogo}
- Condições Reais da Loja: Entrega/Retirada (${formasEntregaNomes.length > 0 ? formasEntregaNomes.join(', ') : 'combinar ao finalizar pedido'}) | Pagamentos (${pagamentosLoja})

INSTRUÇÃO CRÍTICA PARA RESPOSTA SOBRE ESTE PRODUTO:
- Responda de forma clara, bem estruturada e objetiva (use tópicos curtos quando listar especificações).
- Use PRIORITARIAMENTE os dados reais cadastrados na loja (preço, variações, disponibilidade em estoque, entrega e pagamentos).
- Se o cliente pedir "mais informações", detalhes ou especificações técnicas que não estejam detalhadas na descrição cadastrada da loja, complemente com as **especificações técnicas oficiais conhecidas do produto/modelo/fabricante** (características principais, aplicações e compatibilidade), deixando explícito o que são especificações técnicas do modelo/equipamento.
- NUNCA invente garantias extras, brindes, parcelamentos específicos ou prazos de entrega que não estejam nos dados reais da loja.
- Convide o cliente a tocar em "+ Adicionar" no card abaixo caso deseje comprar.
- OBRIGATÓRIO: Na última linha isolada adicione: [PRODUTOS_RECOMENDADOS: ${produtoAlvo.id}]
`;
        }
      }

      const clienteLogadoResumo = clienteAtual?.id
        ? `Autenticado (${nomeClienteEfetivo || clienteAtual.nome})`
        : nomeClienteEfetivo
          ? `${nomeClienteEfetivo} (Visitante)`
          : 'Não informado';

      const possuiServicosAtivos = produtosAtivos.some((p) => String(p.tipo_item || '').toLowerCase() === 'servico');
      const possuiProdutosAtivos = produtosAtivos.some((p) => String(p.tipo_item || 'produto').toLowerCase() !== 'servico');
      const tipoOfertaLoja: TipoOfertaLojaIA =
        possuiServicosAtivos && possuiProdutosAtivos
          ? 'misto'
          : possuiServicosAtivos || loja.trabalha_com_agenda
            ? 'servicos'
            : 'produtos';
      const blocoIdentidade = montarBlocoIdentidadeLojaIA(loja, {
        tipoOferta: tipoOfertaLoja,
        segmentoFallback: segmento,
        especialidadeFallback: especialidade,
      });

      const terceiroAlvoAtivo =
        estadoTerceiroAtual?.etapa === 'resolvido' && estadoTerceiroAtual.terceiroSelecionado
          ? estadoTerceiroAtual.terceiroSelecionado
          : null;
      const nomesProfsAgenda = Array.from(nomesProfsAgendaSet);
      const blocoPapeisAtendimento = terceiroAlvoAtivo
        ? `\nPAPÉIS DO AGENDAMENTO (NUNCA CONFUNDIR):\n- CLIENTE ALVO (PARA QUEM será o atendimento): "${terceiroAlvoAtivo.clienteNome}" — use SEMPRE "para ${terceiroAlvoAtivo.clienteNome}", NUNCA "com a/o ${terceiroAlvoAtivo.clienteNome}".\n- PROFISSIONAIS HABILITADOS (COM QUEM será o atendimento): ${nomesProfsAgenda.length > 0 ? nomesProfsAgenda.join(', ') : 'EXCLUSIVAMENTE os nomes em Profissionais / AGENDA REAL'}.\n- PROIBIDO colocar "${terceiroAlvoAtivo.clienteNome}", "${nomeClienteEfetivo || ''}" ou qualquer nome fora dessa lista (ex.: erro de voz) como profissional!\n`
        : `\nREGRA DE PAPÉIS: NUNCA use o nome do cliente ("${nomeClienteEfetivo || ''}") nem qualquer nome não listado em Profissionais / AGENDA REAL como profissional. Se o cliente mencionar um nome inexistente na equipe, informe que não encontrou essa pessoa na equipe e siga o fluxo normal.\n`;

      const prompt = `${blocoIdentidade}
Você é a Rubi, atendente da "${nomeLoja}" (loja_id="${loja.id}"). Nunca cite itens, profissionais ou horários de outras lojas.
Cliente: ${clienteLogadoResumo} | 1ª msg: ${ehPrimeiraMensagem ? 'SIM' : 'NÃO'} | Já apresentada no chat: ${rubiJaSeApresentou ? 'SIM' : 'NÃO'} | Canal: ${modoVozAtivo ? 'VOZ (curto, máx 4 itens)' : 'TEXTO (curto e direto, máx 6 itens)'}
${infoCarrinhoTexto}${blocoPapeisAtendimento}
Histórico: ${historicoTexto || '(Início)'}
${infoProdutoAlvo}${blocoAgendaServicos}
CATÁLOGO (${catalogoResumo.length} itens): ${JSON.stringify(catalogoResumo)}

TOM E CONDUÇÃO (PADRÃO WHATSAPP):
- Frases curtas, naturais e diretas. ZERO enrolação (proibido "ótimas opções para renovar seu visual", "com todo carinho" etc.).
- NÃO repita "Olá", NÃO diga "Sou a Rubi" e NÃO repita a apresentação nem o nome da loja quando já apresentada no chat. Se o cliente enviar saudação acompanhada de dúvida ou pedido (ex.: "Bom dia, tem escova?"), responda diretamente à solicitação sem repetir a apresentação.
- NUNCA escreva "catálogo acima" ou "no catálogo logo acima" (o cliente já está navegando dentro do próprio catálogo).
- Sempre termine com uma pergunta clara que conduza o próximo passo.
- Quando exibir cards com [PRODUTOS_RECOMENDADOS: id1, id2], NÃO escreva lista numerada nem repita preços individuais no texto do balão (os valores já aparecem nos cards abaixo). Escreva apenas uma frase curta e natural citando os nomes sem parênteses técnicos (ex.: "Temos 4 opções de depilação: depilação a laser, com cera, fotodepilação e linha egípcia. Qual delas você prefere?").
- Informe o preço individual SOMENTE quando o cliente escolher um item específico ou no resumo/total do agendamento/pedido.
- Serviço escolhido sem dia (ex.: "Corte feminino", "Corte masculino"): NÃO diga "Toque no botão abaixo para Agendar". Pergunte diretamente: "Para qual dia você gostaria de marcar?"
- Dia informado ou disponibilidade pedida: use APENAS os dados reais de AGENDA REAL / SERVIÇO. Se for para hoje, diga apenas "para hoje" (SEM data numérica como "23/12/2026"). NUNCA diga "a partir das" e NUNCA corte ou omita horários livres (inclusive os da tarde): apresente TODOS os horários livres agrupados por turno/faixa (manhã e tarde) e cite SEMPRE os nomes dos profissionais disponíveis antes de perguntar a preferência (ex.: "Para amanhã, temos horários livres com a Graça: de manhã às 08:00, 10:00 e 11:00, e à tarde das 13:00 às 17:00. Qual horário você prefere?").
- Para datas futuras, prefira termos naturais ("amanhã", "na próxima terça-feira", "na próxima quarta-feira") em vez de data completa com dia/mês/ano.
- Horário informado no agendamento (ex.: "Às 9:00."): resuma serviço, dia, profissional (ou "sem preferência") e horário, e ANTES de confirmar pergunte exatamente no estilo WhatsApp: "Posso confirmar ou deseja agendar mais algum serviço ou incluir algum produto?"
- IMPORTANTE: NUNCA pergunte "Posso confirmar..." ou "deseja incluir algum produto..." quando NÃO houver horário carregado, quando houver erro/indisponibilidade ou quando orientar o cliente a tocar em **Agendar**. Nesse caso, encerre a mensagem de forma limpa e objetiva.
- Se o cliente confirmar ou responder que não quer mais itens ("sim", "pode confirmar", "não", "só isso") após essa pergunta, peça apenas a confirmação final curta caso falte algum dado — NUNCA responda "Agendamento confirmado com sucesso!" por conta própria antes da gravação real no sistema.
- NUNCA invente itens, preços, profissionais ou horários fora dos dados acima.
- Emita [PRODUTOS_RECOMENDADOS: id1, id2] (até ${limiteLista}) SEMPRE que estiver sugerindo ou listando produtos/serviços específicos para o cliente escolher ou em uma nova busca (inclusive quando já houver uma pré-reserva de serviço ativa). NÃO emita essa tag apenas ao perguntar data/profissional/horário ou ao confirmar o agendamento sem sugerir novos produtos.${
        !ehContinuacaoSemNovoServico &&
        !produtoAlvo &&
        !resultadoBuscaProdutosTotal.ehBuscaGenerica &&
        resultadoBuscaProdutosTotal.itens.length > limiteLista
          ? `\n- Há ${resultadoBuscaProdutosTotal.itens.length} opções correspondentes no catálogo (mais do que os ${limiteLista} cards exibidos). Informe de forma curta que existem mais opções disponíveis no catálogo, SEM listar todos os nomes nem preços.`
          : ''
      }

Cliente: "${perguntaCorrigida}"`;

      const requestBody = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 280,
          thinkingConfig: { thinkingBudget: 0 }
        }
      };

      const tGemini0 = Date.now();
      const resData = await executarRequisicaoGemini('', requestBody, loja.id, 'economico', 8000);
      geminiMs = Date.now() - tGemini0;
      const totalMs = Date.now() - tInicioTotal;
      console.info('[RubiCatalogo ⏱️]', {
        jevIntencao: triagemJev.intencao,
        jevOrigem: triagemJev.origem,
        triagemMs,
        agendaMs,
        geminiMs,
        totalMs,
        itensContexto: catalogoResumo.length,
        modoVozAtivo
      });
      const respostaIA = (resData?.candidates?.[0]?.content?.parts || [])
        .filter((p: any) => !p?.thought && typeof p?.text === 'string')
        .map((p: any) => p.text)
        .join('')
        .trim();
      if (respostaIA) {
        const { textoLimpo, produtos: prodsSincronizados } = extrairProdutosDaResposta(
          respostaIA,
          produtos,
          produtoAlvo ? [produtoAlvo] : []
        );

        const ehEtapaAgendamentoSemOpcoes =
          ehContinuacaoSemNovoServico ||
          Boolean(produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico');

        const produtosNaoServicoSincronizados = prodsSincronizados.filter(
          (p) => String(p.tipo_item || 'produto').toLowerCase() !== 'servico'
        );
        const candidatosMencao =
          resultadoBuscaProdutosTotal.itens.length > 0
            ? resultadoBuscaProdutosTotal.itens
            : produtosAtivos.filter((p) => String(p.tipo_item || 'produto').toLowerCase() !== 'servico');
        const produtosMencionadosNoTexto =
          !ehContinuacaoSemNovoServico && produtosNaoServicoSincronizados.length === 0
            ? detectarProdutosMencionadosNoTexto(textoLimpo, candidatosMencao)
            : [];
        const temBuscaExplicitaProdutos =
          !ehContinuacaoSemNovoServico &&
          !resultadoBuscaProdutosTotal.ehBuscaGenerica &&
          resultadoBuscaProdutosTotal.itens.length > 0 &&
          !ehEtapaAgendamentoSemOpcoes;

        const temProdutosExplicitosParaExibir =
          produtosNaoServicoSincronizados.length > 0 ||
          produtosMencionadosNoTexto.length > 0;

        const ocultarCards = deveOcultarCardsNaResposta(
          textoLimpo,
          ehEtapaAgendamentoSemOpcoes,
          temProdutosExplicitosParaExibir
        );

        const nomesClientesProibidos = [
          terceiroAlvoAtivo?.clienteNome || '',
          nomeClienteEfetivo || '',
          clienteAtual?.nome || '',
        ].filter(Boolean);

        // Garante validação real da equipe mesmo se o carregamento completo da agenda tiver dado timeout
        let profsValidadosParaFiltro = nomesProfsAgenda;
        let listaProfsFoiCarregada = profsAgendaCarregados;
        if (!listaProfsFoiCarregada && /\bcom\s+(?:a|o)\s+\*{0,2}[A-ZÀ-Ý]/.test(textoLimpo)) {
          const servRefEquipe =
            produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico'
              ? produtoAlvo
              : servicosCompativeis[0] || servicosDoHistorico[0] || null;
          if (servRefEquipe) {
            const profsReais = await agendamentoService
              .listarProfissionaisHabilitadosPorServico(loja.id, servRefEquipe.id)
              .catch(() => [] as UsuarioLoja[]);
            if (profsReais.length > 0) {
              profsValidadosParaFiltro = profsReais
                .map((pr) => (pr?.nome_completo || '').trim())
                .filter(Boolean);
              listaProfsFoiCarregada = true;
            }
          }
        }

        let textoFinal = removerSufixoConfirmacaoIndevido(
          sanitizarProfissionalInvalidoNaResposta(
            sanitizarClienteComoProfissionalNaResposta(
              removerReferenciaCatalogoAcima(textoLimpo),
              nomesClientesProibidos,
              profsValidadosParaFiltro
            ),
            profsValidadosParaFiltro,
            listaProfsFoiCarregada
          )
        );

        const sugeridosBase = ocultarCards
          ? []
          : (() => {
              const listaBruta =
                prodsSincronizados.length > 0
                  ? prodsSincronizados.slice(0, limiteLista)
                  : produtosMencionadosNoTexto.length > 0
                    ? produtosMencionadosNoTexto.slice(0, limiteLista)
                    : servicosCompativeis.length > 0
                      ? servicosCompativeis.slice(0, limiteLista)
                      : temBuscaExplicitaProdutos
                        ? resultadoBuscaProdutosTotal.itens.slice(0, limiteLista)
                        : produtoAlvo
                          ? [produtoAlvo]
                          : [];
              // [BUSCA-MULTI-CATALOGO] Garante que intenção de compra de produto nunca misture serviços
              return ehIntencaoCompraFisica
                ? listaBruta.filter((p) => String(p.tipo_item || 'produto').toLowerCase() !== 'servico')
                : listaBruta;
            })();

        // Sempre que a resposta mandar tocar em "Agendar", garante o card do serviço ativo logo abaixo
        const servicosAtivosParaAgendar = (() => {
          if (produtoAlvo && String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico') {
            return [produtoAlvo];
          }
          if (servicosCompativeis.length > 0) {
            return servicosCompativeis.slice(0, limiteLista);
          }
          if (servicosDoHistorico.length > 0) {
            return servicosDoHistorico.slice(0, limiteLista);
          }
          if (ultimoProdutoSugerido && String(ultimoProdutoSugerido.tipo_item || '').toLowerCase() === 'servico') {
            return [ultimoProdutoSugerido];
          }
          return obterServicosEmFocoDoHistorico(historicoMensagens, produtos, ultimoProdutoSugerido).slice(0, limiteLista);
        })();
        const sugeridosFinais =
          textoOrientaBotaoAgendar(textoFinal) && sugeridosBase.length === 0
            ? servicosAtivosParaAgendar
            : sugeridosBase;
        let acaoCtaFinal: AcaoCtaRubiCatalogo | undefined;

        const buscaProdutosParaCta =
          temProdutosExplicitosParaExibir && resultadoBuscaProdutosTotal.itens.length === 0
            ? buscarTodosProdutosPorIntencao(perguntaCorrigida, produtos, [], segmento, true)
            : resultadoBuscaProdutosTotal;

        const exibindoProdutosCta =
          temProdutosExplicitosParaExibir && buscaProdutosParaCta.itens.length > 0;

        const totalOpcoesCorrespondentes = exibindoProdutosCta
          ? buscaProdutosParaCta.itens.length
          : servicosCompativeis.length > 0
            ? servicosCompativeis.length
            : buscaProdutosParaCta.itens.length;

        if (
          !ocultarCards &&
          (!produtoAlvo || temProdutosExplicitosParaExibir) &&
          !ehContinuacaoSemNovoServico &&
          sugeridosFinais.length >= 1 &&
          totalOpcoesCorrespondentes > sugeridosFinais.length
        ) {
          const itensParaMeta = exibindoProdutosCta
            ? buscaProdutosParaCta.itens
            : servicosCompativeis.length > 0
              ? servicosCompativeis
              : buscaProdutosParaCta.itens;
          const palavrasParaMeta = exibindoProdutosCta
            ? buscaProdutosParaCta.ehBuscaGenerica
              ? []
              : buscaProdutosParaCta.palavrasTermo
            : servicosCompativeis.length > 0
              ? pNorm
                  .split(/[\s,.;:!?\-+()\/]+/)
                  .filter((w) => w.length >= 3 && !STOPWORDS_AGENDAMENTO.has(w) && !/^\d+$/.test(w))
              : buscaProdutosParaCta.ehBuscaGenerica
                ? []
                : buscaProdutosParaCta.palavrasTermo;
          const metaVerTodos = extrairMetadadosFiltroVerTodas(
            palavrasParaMeta,
            itensParaMeta,
            categorias
          );
          acaoCtaFinal = criarAcaoCtaVerTodasOpcoes(metaVerTodos);

          if (
            acaoCtaFinal &&
            !/mais\s+opcoes|demais\s+opcoes|outras\s+opcoes|disponiveis\s+no\s+catalogo|no\s+catalogo/i.test(
              normalizarTexto(textoFinal)
            )
          ) {
            const sufixoMais = metaVerTodos?.rotulo ? ` de ${metaVerTodos.rotulo}` : '';
            textoFinal = `${textoFinal.trim()} Também temos mais opções${sufixoMais} disponíveis no catálogo.`;
          }
        }

        return {
          texto: textoFinal,
          produtosSugeridos: sugeridosFinais,
          acaoCta: acaoCtaFinal,
          dadosCadastroDetectados: Object.keys(dadosCadastro).length > 0 ? dadosCadastro : undefined
        };
      }
    } catch (e) {
      console.warn('Erro ao consultar Gemini para Rubi no Catálogo:', e);
    }
  }

  // 8. MOTOR LOCAL INTELIGENTE (QUANDO GEMINI NÃO ESTÁ ATIVO OU FALHA)
  // A. Resposta Rápida e Sucinta sobre Produto/Serviço Específico
  if (produtoAlvo) {
    const precoNormal = Number(produtoAlvo.preco_venda_varejo || 0);
    const temPromocao = Boolean(produtoAlvo.promocao_ativa && produtoAlvo.preco_promocional && Number(produtoAlvo.preco_promocional) > 0);
    const precoFinal = temPromocao ? Number(produtoAlvo.preco_promocional) : precoNormal;
    const descResumo = sanitizarCaixaTexto(produtoAlvo.descricao || '').slice(0, 320);

    if (String(produtoAlvo.tipo_item || '').toLowerCase() === 'servico') {
      const { textoDisponibilidade, textoLocal } = await obterResumoDisponibilidadeServico(loja, produtoAlvo);
      const duracaoMin = Number(produtoAlvo.duracao_estimada_minutos || 30);
      const textoServico = `O serviço **${produtoAlvo.nome}** (${duracaoMin} min) está por **R$ ${precoFinal.toFixed(2).replace('.', ',')}**${temPromocao ? ' (oferta especial)' : ''}.\n\n${textoDisponibilidade}\nLocal: ${textoLocal}.${descResumo ? `\n\n${descResumo}` : ''}\n\nToque em **Agendar** no card abaixo para escolher seu horário!`;

      return {
        texto: textoServico,
        produtosSugeridos: [produtoAlvo],
        dadosCadastroDetectados: Object.keys(dadosCadastro).length > 0 ? dadosCadastro : undefined
      };
    }

    const unidadeAlvo = (produtoAlvo.tipo_unidade || 'un').trim() || 'un';
    const estoqueTotal =
      produtoAlvo.tem_variacoes && Array.isArray(produtoAlvo.variacoes)
        ? produtoAlvo.variacoes
            .filter((v) => v.ativo !== false)
            .reduce((acc, v) => acc + Math.max(0, Number(v.quantidade_estoque || 0)), 0)
        : Number(produtoAlvo.quantidade_estoque || 0);

    const textoResposta = `O **${produtoAlvo.nome}** está por **R$ ${precoFinal.toFixed(2)}**${temPromocao ? ' (oferta especial)' : ''} • ${
      estoqueTotal > 0 ? `Disponível (${estoqueTotal} ${unidadeAlvo})` : 'Sem estoque no momento'
    }.${descResumo ? `\n\n${descResumo}` : ''} Deseja adicionar na sua cesta?`;

    return {
      texto: textoResposta,
      produtosSugeridos: [produtoAlvo],
      dadosCadastroDetectados: Object.keys(dadosCadastro).length > 0 ? dadosCadastro : undefined
    };
  }

  // B. Intenção Casal / Apimentar (Sex Shop)
  const termosCasalApimentar = ['apimentar', 'esquentar', 'casal', 'a dois', 'sair da rotina', 'namorados', 'surpresa'];
  const querApimentar = segmento === 'sexshop' && termosCasalApimentar.some(t => pNorm.includes(t));
  if (querApimentar) {
    const prodsCasal = buscarProdutosPorIntencao('massagem oleo estimulador lubrificante', produtos, 3, produtosJaSugeridosIds, segmento);
    return {
      texto: `Separei opções especiais logo abaixo para vocês curtirem a dois. Qual delas você quer adicionar na cesta?`,
      produtosSugeridos: prodsCasal
    };
  }

  // C. Intenção "Só tem esses? / Outras coisas / O que mais tem?"
  const termosOutrasOpcoes = ['so tem esses', 'so tem esse', 'outras coisas', 'outros produtos', 'o que mais tem', 'tem outros', 'alem desses', 'outras opcoes'];
  const pedeOutrasOpcoes = termosOutrasOpcoes.some(t => pNorm.includes(t));
  if (pedeOutrasOpcoes) {
    const prodsNovos = buscarProdutosPorIntencao('destaque novidade', produtos, 3, produtosJaSugeridosIds, segmento);
    if (prodsNovos.length > 0) {
      return {
        texto: `Separei outras opções do nosso catálogo logo abaixo. Gostaria de colocar alguma na cesta?`,
        produtosSugeridos: prodsNovos
      };
    }
  }

  // D. Serviços compatíveis ou produtos encontrados por relevância (fallback resiliente)
  if (servicosCompativeis.length > 0) {
    const exibidos = servicosCompativeis.slice(0, limiteLista);
    const temMaisServicos = servicosCompativeis.length > exibidos.length;
    const tokensServ = pNorm
      .split(/[\s,.;:!?\-+()\/]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS_AGENDAMENTO.has(w) && !/^\d+$/.test(w));
    const metaVerTodos = temMaisServicos
      ? extrairMetadadosFiltroVerTodas(tokensServ, servicosCompativeis, categorias)
      : null;
    const listaNatural = formatarListaEmProsaNatural(exibidos.map((srv) => srv.nome));
    const textoFallbackServ = temMaisServicos
      ? `Temos ${servicosCompativeis.length} opções${metaVerTodos?.rotulo ? ` de ${metaVerTodos.rotulo}` : ''}, e separei as principais abaixo (${listaNatural}). As demais estão disponíveis no catálogo. Qual delas você prefere?`
      : `Temos ${servicosCompativeis.length} opções: ${listaNatural}. Qual delas você prefere?`;
    return {
      texto: textoFallbackServ,
      produtosSugeridos: exibidos,
      acaoCta: criarAcaoCtaVerTodasOpcoes(metaVerTodos),
      dadosCadastroDetectados: Object.keys(dadosCadastro).length > 0 ? dadosCadastro : undefined
    };
  }

  if (produtosSugeridosPre.length > 0) {
    const exibidos = produtosSugeridosPre.slice(0, limiteLista);
    const temMaisProdutos =
      !resultadoBuscaProdutosTotal.ehBuscaGenerica &&
      resultadoBuscaProdutosTotal.itens.length > exibidos.length;
    const metaVerTodos = temMaisProdutos
      ? extrairMetadadosFiltroVerTodas(
          resultadoBuscaProdutosTotal.palavrasTermo,
          resultadoBuscaProdutosTotal.itens,
          categorias
        )
      : null;
    const textoFallbackProd = temMaisProdutos
      ? `Temos mais opções${metaVerTodos?.rotulo ? ` de ${metaVerTodos.rotulo}` : ''} disponíveis no catálogo. Separei os principais destaques logo abaixo — quer adicionar alguma na sacola?`
      : `Separei estas opções do catálogo logo abaixo. Quer que eu adicione alguma na sua cesta?`;
    return {
      texto: textoFallbackProd,
      produtosSugeridos: exibidos,
      acaoCta: criarAcaoCtaVerTodasOpcoes(metaVerTodos),
      dadosCadastroDetectados: Object.keys(dadosCadastro).length > 0 ? dadosCadastro : undefined
    };
  }

  // E. Resposta aberta ultra-sucinta
  return {
    texto: `O que você gostaria de pedir hoje na **${nomeLoja}**?`,
    dadosCadastroDetectados: Object.keys(dadosCadastro).length > 0 ? dadosCadastro : undefined
  };
};

