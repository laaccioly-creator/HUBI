import React, { useMemo } from 'react';
import {
  Sparkles,
  ShieldCheck,
  Zap,
  Info
} from 'lucide-react';

interface DescricaoFormatadaProps {
  descricao?: string | null;
  className?: string;
  justificado?: boolean;
}

// Siglas, termos e unidades conhecidas que devem ser preservadas com capitalização específica
const MAPA_TERMOS_ESPECIAIS: Record<string, string> = {
  anvisa: 'ANVISA',
  usb: 'USB',
  led: 'LED',
  ph: 'pH',
  gspot: 'G-Spot',
  pspot: 'P-Spot',
  kit: 'Kit',
  pvc: 'PVC',
  abs: 'ABS',
  tpe: 'TPE',
  bpa: 'BPA',
  spa: 'SPA',
  vip: 'VIP',
  clitoris: 'clitóris',
  vagina: 'vagina',
  penis: 'pênis',
  anal: 'anal'
};

const PREPOSICOES_MINUSCULAS_PT = new Set([
  'a', 'ao', 'aos', 'as', 'à', 'às',
  'com', 'da', 'das', 'de', 'do', 'dos',
  'e', 'em', 'na', 'nas', 'no', 'nos',
  'o', 'os', 'ou', 'para', 'por', 'sem', 'sob', 'um', 'uma'
]);

const ehPredominantementeMaiuscula = (texto: string): boolean => {
  const letras = texto.match(/[a-zA-ZÀ-ÿ]/g) || [];
  if (letras.length < 4) return false;
  const maiusculas = texto.match(/[A-ZÁÉÍÓÚÂÊÎÔÛÃÕÀÈÌÒÙÄËÏÖÜÇ]/g) || [];
  return maiusculas.length / letras.length > 0.65;
};

const converterParaTitleCasePtBr = (texto: string): string => {
  const limpo = texto.replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!limpo) return '';

  const palavras = limpo.toLowerCase().split(' ');
  const total = palavras.length;

  return palavras
    .map((palavra, idx) => {
      if (!palavra) return '';
      const limpaSemPontuacao = palavra.replace(/^[^\wÀ-ÿ]+|[^\wÀ-ÿ]+$/g, '');
      const especial = MAPA_TERMOS_ESPECIAIS[limpaSemPontuacao.toLowerCase()];
      if (especial) {
        return palavra.replace(limpaSemPontuacao, especial);
      }

      const aposDoisPontos = idx > 0 && /[:\-–—]$/.test(palavras[idx - 1]);
      const ehConectivo =
        idx > 0 && idx < total - 1 && !aposDoisPontos && PREPOSICOES_MINUSCULAS_PT.has(limpaSemPontuacao);
      if (ehConectivo) return palavra;

      return palavra.replace(/([a-zà-ÿ])/i, (m) => m.toUpperCase());
    })
    .join(' ');
};

const limparTextoItem = (texto: string): string => {
  const limpo = texto.replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!limpo) return '';
  return ehPredominantementeMaiuscula(limpo) ? sanitizarCaixaTexto(limpo) : limpo;
};

/**
 * Converte um texto ou parágrafo predominantemente em MAIÚSCULAS para Sentence Case inteligente,
 * respeitando pontuações terminais, quebras de linha e unidades de medida.
 */
export const sanitizarCaixaTexto = (texto: string): string => {
  if (!texto || !texto.trim()) return '';

  const textoLimpo = texto.trim();

  // Contar letras maiúsculas vs minúsculas para checar se é predominantemente ALL CAPS
  const letras = textoLimpo.match(/[a-zA-ZÀ-ÿ]/g) || [];
  if (letras.length === 0) return textoLimpo;

  const maiusculas = textoLimpo.match(/[A-ZÁÉÍÓÚÂÊÎÔÛÃÕÀÈÌÒÙÄËÏÖÜÇ]/g) || [];
  const percentualMaiusculas = maiusculas.length / letras.length;

  // Se mais de 50% das letras forem maiúsculas, aplicamos conversão de Sentence Case
  const deveConverterCaixa = percentualMaiusculas > 0.5;

  let base = deveConverterCaixa ? textoLimpo.toLowerCase() : textoLimpo;

  // 1. Corrigir unidades de medida coladas a números: "15ML" -> "15 ml", "4G" -> "4g", "100MG" -> "100 mg"
  base = base.replace(/(\d+)\s*(ml|g|mg|kg|cm|mm|un|capsulas?)\b/gi, (_match, num, un) => {
    return `${num} ${un.toLowerCase()}`;
  });

  // 2. Corrigir pontuações coladas ou espaços antes de pontuação
  base = base
    .replace(/\s+([,.;:!?])/g, '$1') // remove espaço antes de pontuação
    .replace(/([,;])([^\s\d])/g, '$1 $2') // adiciona espaço após vírgula/ponto-e-vírgula
    .replace(/([.!?])([A-Za-zÀ-ÿ])/g, '$1 $2'); // adiciona espaço após ponto/exclamação/interrogação

  // 3. Aplicar maiúscula na primeira letra de cada frase
  // (no início do texto, após ponto, exclamação, interrogação ou quebra de linha)
  base = base.replace(/(^\s*|[.!?\n]\s+)([a-zà-ÿ])/g, (_match, prefixo, letra) => {
    return prefixo + letra.toUpperCase();
  });

  // 4. Restaurar termos e siglas especiais
  for (const [termoMinusculo, termoFormatado] of Object.entries(MAPA_TERMOS_ESPECIAIS)) {
    const regex = new RegExp(`\\b${termoMinusculo}\\b`, 'gi');
    base = base.replace(regex, termoFormatado);
  }

  return base;
};

/**
 * Sanitiza um resumo curto para exibição em cards de produto (ex: line-clamp).
 */
export const formatarResumoDescricao = (texto?: string | null): string => {
  if (!texto) return '';
  const sanitizado = sanitizarCaixaTexto(texto);
  return sanitizado.replace(/\s+/g, ' ').trim();
};

export interface BlocoDescricao {
  tipo: 'headline' | 'titulo_secao' | 'item_principal' | 'subitem' | 'item_hifen' | 'paragrafo';
  conteudo: string;
  rotuloNegrito?: string;
  destaqueGrupo?: boolean;
  icone?: 'modo_uso' | 'beneficio' | 'precaucao' | 'info';
}

const extrairRotuloEConteudo = (textoLimpo: string): { rotuloNegrito?: string; conteudo: string } => {
  const match = textoLimpo.match(/^([^:]{2,55}):\s+(.+)$/);
  if (!match) {
    return { conteudo: textoLimpo };
  }
  return {
    rotuloNegrito: match[1].trim(),
    conteudo: match[2].trim()
  };
};

/**
 * Analisa a descrição do produto e a divide em blocos estruturados:
 * headline inicial, títulos de seções, tópicos principais (•), subitens recuados (o/◦),
 * listas com hífen (-) e parágrafos introdutórios.
 */
export const estruturarDescricaoProduto = (descricaoBruta: string): BlocoDescricao[] => {
  if (!descricaoBruta || !descricaoBruta.trim()) return [];

  const linhasBrutas = descricaoBruta.split(/\r?\n/);
  const blocos: BlocoDescricao[] = [];
  let bufferParagrafo: string[] = [];
  let ultimoTipoLista: 'item_principal' | 'subitem' | 'item_hifen' | null = null;

  const descarregarBuffer = () => {
    if (bufferParagrafo.length > 0) {
      const textoCompleto = bufferParagrafo.join(' ').replace(/\s{2,}/g, ' ').trim();
      if (textoCompleto) {
        blocos.push({
          tipo: 'paragrafo',
          conteudo: limparTextoItem(textoCompleto)
        });
      }
      bufferParagrafo = [];
    }
  };

  const regexCabecalhoSecao =
    /^(modo de usar|como usar|como funciona\s*\/\s*etapas do atendimento|como funciona|etapas do atendimento|principais benef[ií]cios|benef[ií]cios|principais diferenciais|diferenciais|caracter[ií]sticas|composi[cç][aã]o|precau[cç][oõ]es|recomenda[cç][oõ]es e cuidados|recomenda[cç][oõ]es|cuidados|indica[cç][aã]o|para que serve|especifica[cç][oõ]es t[eé]cnicas|especifica[cç][oõ]es|dimens[oõ]es|medidas|material|informa[cç][oõ]es gerais|seguran[cç]a|recomenda[cç][aã]o|conte[uú]do da embalagem|garantia e envio|garantia|importante)[\s:–-]*$/i;

  const regexSubitemTabOuSimbolo = /^(?:\s*[◦○]\s+|\s*o\t+|[\t ]+o\s+)(.+)$/;
  const regexSubitemLetraO = /^o\s+(.+)$/;
  const regexItemPrincipal = /^\s*•(?:\t+|\s+)(.+)$/;
  const regexItemHifenOuNumero = /^\s*(?:[\-\*–—]|(?:\d+[\.\)]))\s+(.+)$/;

  const ehProximaLinhaSubitem = (indiceAtual: number): boolean => {
    for (let j = indiceAtual + 1; j < linhasBrutas.length; j++) {
      const proxBruta = linhasBrutas[j];
      const proxTrim = proxBruta.trim();
      if (!proxTrim) continue;
      return (
        regexSubitemTabOuSimbolo.test(proxBruta) ||
        regexSubitemLetraO.test(proxTrim)
      );
    }
    return false;
  };

  const inferirIconeSecao = (titulo: string): BlocoDescricao['icone'] => {
    const tNorm = titulo.toLowerCase();
    if (tNorm.includes('modo') || tNorm.includes('como usar') || tNorm.includes('como funciona') || tNorm.includes('etapas')) {
      return 'modo_uso';
    }
    if (tNorm.includes('benef') || tNorm.includes('vantag') || tNorm.includes('diferencia')) {
      return 'beneficio';
    }
    if (
      tNorm.includes('precauc') ||
      tNorm.includes('cuidado') ||
      tNorm.includes('recomenda') ||
      tNorm.includes('advert') ||
      tNorm.includes('garantia')
    ) {
      return 'precaucao';
    }
    return 'info';
  };

  for (let i = 0; i < linhasBrutas.length; i++) {
    const linhaBruta = linhasBrutas[i];
    const linha = linhaBruta.trim();

    if (!linha) {
      descarregarBuffer();
      ultimoTipoLista = null;
      continue;
    }

    // 1. Subitens de Nível 2 ("o\t...", "◦ ...", "  o ...")
    const matchSubTab = linhaBruta.match(regexSubitemTabOuSimbolo);
    const matchSubO = ultimoTipoLista !== null ? linha.match(regexSubitemLetraO) : null;
    const matchSubitem = matchSubTab || matchSubO;
    if (matchSubitem) {
      descarregarBuffer();
      const textoItem = limparTextoItem(matchSubitem[1]);
      const { rotuloNegrito, conteudo } = extrairRotuloEConteudo(textoItem);
      blocos.push({
        tipo: 'subitem',
        rotuloNegrito,
        conteudo
      });
      ultimoTipoLista = 'subitem';
      continue;
    }

    // 2. Itens Principais ("•\t..." ou "• ...")
    const matchPrincipal = linhaBruta.match(regexItemPrincipal);
    if (matchPrincipal) {
      descarregarBuffer();
      const textoItem = limparTextoItem(matchPrincipal[1]);
      const terminaComDoisPontos = textoItem.endsWith(':');
      const { rotuloNegrito, conteudo } = extrairRotuloEConteudo(textoItem);
      const destaqueGrupo =
        terminaComDoisPontos || (!rotuloNegrito && ehProximaLinhaSubitem(i));
      blocos.push({
        tipo: 'item_principal',
        rotuloNegrito,
        conteudo,
        destaqueGrupo
      });
      ultimoTipoLista = 'item_principal';
      continue;
    }

    // 3. Listas com Hífen / Asterisco / Numeradas
    const matchHifen = linhaBruta.match(regexItemHifenOuNumero);
    if (matchHifen) {
      descarregarBuffer();
      const textoItem = limparTextoItem(matchHifen[1]);
      const { rotuloNegrito, conteudo } = extrairRotuloEConteudo(textoItem);
      blocos.push({
        tipo: 'item_hifen',
        rotuloNegrito,
        conteudo
      });
      ultimoTipoLista = 'item_hifen';
      continue;
    }

    // 4. Cabeçalho de Seção (ex.: "COMO FUNCIONA:", "ETAPAS DO ATENDIMENTO:", "PRINCIPAIS BENEFÍCIOS:")
    const limpaParaChecagem = linha.replace(/[:\-–—]+$/, '').trim();
    const ehSecaoConhecida = regexCabecalhoSecao.test(limpaParaChecagem);
    const ehSecaoMaiusculaCurta =
      linha.endsWith(':') && ehPredominantementeMaiuscula(linha) && linha.length <= 70;

    if (ehSecaoConhecida || ehSecaoMaiusculaCurta) {
      descarregarBuffer();
      ultimoTipoLista = null;
      const tituloSanitizado = ehPredominantementeMaiuscula(limpaParaChecagem)
        ? sanitizarCaixaTexto(limpaParaChecagem)
        : limpaParaChecagem;
      const tituloCapitalizado = tituloSanitizado.charAt(0).toUpperCase() + tituloSanitizado.slice(1);

      blocos.push({
        tipo: 'titulo_secao',
        conteudo: tituloCapitalizado,
        icone: inferirIconeSecao(tituloCapitalizado)
      });
      continue;
    }

    // 5. Headline / Título inicial em caixa alta (primeira linha não vazia)
    if (blocos.length === 0 && bufferParagrafo.length === 0 && ehPredominantementeMaiuscula(linha)) {
      ultimoTipoLista = null;
      blocos.push({
        tipo: 'headline',
        conteudo: converterParaTitleCasePtBr(linha)
      });
      continue;
    }

    // 6. Quebra de linha solta no meio de uma frase dentro de um item de lista ("...couro\ncabeludo...")
    if (ultimoTipoLista !== null && blocos.length > 0 && !ehPredominantementeMaiuscula(linha)) {
      const ultimoBloco = blocos[blocos.length - 1];
      if (
        ultimoBloco &&
        (ultimoBloco.tipo === 'subitem' ||
          ultimoBloco.tipo === 'item_principal' ||
          ultimoBloco.tipo === 'item_hifen')
      ) {
        ultimoBloco.conteudo = `${ultimoBloco.conteudo} ${limparTextoItem(linha)}`.replace(/\s{2,}/g, ' ').trim();
        continue;
      }
    }

    // 7. Parágrafo introdutório / texto corrido
    ultimoTipoLista = null;
    bufferParagrafo.push(linha);
  }

  descarregarBuffer();
  return blocos;
};

/**
 * Componente Principal para exibição elegante e hierárquica da descrição do produto
 */
export const DescricaoFormatadaProduto: React.FC<DescricaoFormatadaProps> = ({
  descricao,
  className = '',
  justificado = false
}) => {
  const blocos = useMemo(() => {
    if (!descricao || !descricao.trim()) return [];
    return estruturarDescricaoProduto(descricao);
  }, [descricao]);

  if (!descricao || !descricao.trim() || blocos.length === 0) {
    return (
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800/60 text-slate-500 dark:text-slate-400 text-xs sm:text-sm italic">
        Nenhuma descrição detalhada informada para este produto.
      </div>
    );
  }

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/70 text-slate-800 dark:text-slate-200 text-sm leading-relaxed space-y-2 shadow-inner ${className}`}
    >
      {blocos.map((bloco, idx) => {
        if (bloco.tipo === 'headline') {
          return (
            <h4
              key={idx}
              className="text-base font-bold text-slate-900 dark:text-white leading-snug mb-3"
            >
              {bloco.conteudo}
            </h4>
          );
        }

        if (bloco.tipo === 'titulo_secao') {
          return (
            <div
              key={idx}
              className="mt-4 first:mt-0 mb-2 flex items-center gap-2 border-b border-slate-200 dark:border-slate-700/70 pb-1"
            >
              {bloco.icone === 'modo_uso' ? (
                <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : bloco.icone === 'beneficio' ? (
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : bloco.icone === 'precaucao' ? (
                <ShieldCheck className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              )}
              <h5 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                {bloco.conteudo}
              </h5>
            </div>
          );
        }

        if (bloco.tipo === 'item_principal') {
          return (
            <div key={idx} className="flex items-start gap-2.5 pt-1">
              <span className="text-emerald-600 dark:text-emerald-400 font-black leading-6 shrink-0 select-none">
                •
              </span>
              <p
                className={`flex-1 text-sm leading-relaxed ${
                  bloco.destaqueGrupo
                    ? 'font-semibold text-slate-900 dark:text-white'
                    : 'text-slate-800 dark:text-slate-200'
                } ${justificado ? 'text-justify [text-justify:inter-word]' : 'text-left'}`}
              >
                {bloco.rotuloNegrito ? (
                  <>
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      {bloco.rotuloNegrito}:
                    </strong>{' '}
                    {bloco.conteudo}
                  </>
                ) : (
                  bloco.conteudo
                )}
              </p>
            </div>
          );
        }

        if (bloco.tipo === 'subitem') {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-5 sm:pl-6 mt-1">
              <span className="w-1.5 h-1.5 rounded-full border border-emerald-500 mt-2 shrink-0" />
              <p
                className={`flex-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed ${
                  justificado ? 'text-justify [text-justify:inter-word]' : 'text-left'
                }`}
              >
                {bloco.rotuloNegrito ? (
                  <>
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {bloco.rotuloNegrito}:
                    </strong>{' '}
                    {bloco.conteudo}
                  </>
                ) : (
                  bloco.conteudo
                )}
              </p>
            </div>
          );
        }

        if (bloco.tipo === 'item_hifen') {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1 mt-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-2 shrink-0" />
              <p
                className={`flex-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed ${
                  justificado ? 'text-justify [text-justify:inter-word]' : 'text-left'
                }`}
              >
                {bloco.rotuloNegrito ? (
                  <>
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {bloco.rotuloNegrito}:
                    </strong>{' '}
                    {bloco.conteudo}
                  </>
                ) : (
                  bloco.conteudo
                )}
              </p>
            </div>
          );
        }

        // Parágrafo introdutório / texto corrido
        return (
          <p
            key={idx}
            className={`text-sm leading-relaxed text-slate-700 dark:text-slate-300 mb-3 ${
              justificado ? 'text-justify [text-justify:inter-word]' : 'text-left'
            }`}
          >
            {bloco.conteudo}
          </p>
        );
      })}
    </div>
  );
};
