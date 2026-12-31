// Supabase Edge Function: buscar-fotos-serpapi
// Utiliza a API oficial do Serper.dev (https://google.serper.dev/images) com suporte a BYOK e 2.500 buscas gratuitas
// Deploy: supabase functions deploy buscar-fotos-serpapi --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const TTL_CACHE_LOJA_SERPER_MS = 300_000;
const cacheConfigLojaSerper = new Map<
  string,
  {
    apiKey: string;
    ramoAtividade: string;
    especialidadeLoja: string;
    sobreLoja: string;
    expiraEm: number;
  }
>();

const MAPA_SEGMENTOS_LOJA: Record<string, string> = {
  sexshop: "Sex Shop",
  moda: "Moda",
  lingerie: "Lingerie",
  cosmeticos: "Cosméticos",
  salao_beleza: "Salão de Beleza",
  "salao de beleza": "Salão de Beleza",
  motepecas: "Motopeças",
  restaurante: "Restaurante",
  mercado: "Mercado",
  petshop: "Pet Shop",
  papelaria: "Papelaria",
  otica: "Ótica",
  informatica: "Informática",
  eletronicos: "Eletrônicos",
  construcao: "Material de Construção",
  artesanato: "Artesanato",
};

const REGEX_CATEGORIA_GENERICA_BUSCA =
  /^(geral|servi[cç]os?|produtos?|outros?|diversos?|sem\s+categoria|varejo(\s+comercial)?(\s+geral)?)$/i;

const STOPWORDS_CONTEXTO_BUSCA = new Set([
  "de", "da", "do", "das", "dos", "e", "ou", "em", "para", "com",
  "no", "na", "nos", "nas", "a", "o", "os", "as", "por", "um", "uma",
]);

function normalizarSemAcentos(texto: string): string {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function sanitizarQuerySerperFree(query: string, maxChars = 90): string {
  let limpa = String(query || "")
    .replace(/\b(?:site|inurl|allinurl|intitle|allintitle|filetype|ext|related|cache|define|intext|allintext)\s*:\s*\S+/gi, " ")
    .replace(/(?:^|\s)-\S+/g, " ")
    .replace(/["'“”‘’()[\]{}|:*~^?!/\\<>+,;]+/g, " ")
    .replace(/(\d)\.(\d)/g, "$1__DEC__$2")
    .replace(/\./g, " ")
    .replace(/__DEC__/g, ".")
    .replace(/\b(?:AND|OR|NOT)\b/gi, " ")
    .replace(/(?:^|\s)[-–—]+(?:\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (limpa.length > maxChars) {
    const cortada = limpa.slice(0, maxChars);
    const ultimoEspaco = cortada.lastIndexOf(" ");
    limpa = (ultimoEspaco > 20 ? cortada.slice(0, ultimoEspaco) : cortada).trim();
  }

  return limpa;
}

function extrairPrimeirasPalavrasAlfanumericas(texto: string, maxPalavras = 4): string {
  const base = sanitizarQuerySerperFree(texto, 120)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!base) return "";
  return base.split(/\s+/).filter(Boolean).slice(0, maxPalavras).join(" ");
}

function ehErroPadraoQuerySerperFree(msg?: string): boolean {
  const lower = String(msg || "").toLowerCase();
  return lower.includes("not allowed for free accounts") || lower.includes("query pattern");
}

const REGEX_PRODUTO_BEBIDA_ALIMENTO =
  /\b(cerveja|chopp|refrigerante|refri|suco|agua\s+mineral|energetico|isotonico|vinho|whisky|vodka|cachaca|gin|tequila|espumante|lata|latao|long\s*neck|garrafa\s*pet|arroz|feijao|macarrao|acucar|cafe|leite|biscoito|bolacha|chocolate|salgadinho|pilsen|ipa|lager|puro\s+malte)\b/i;

const REGEX_SEGMENTO_ALIMENTOS_BEBIDAS =
  /\b(mercado|mercadinho|supermercado|mercearia|emporio|adega|distribuidora|bebida|restaurante|bar|lanchonete|padaria|conveniencia|hortifruti|acougue|delivery|gastronomia)\b/i;

function produtoCombinaComSegmentoLoja(termoProduto: string, segmento: string): boolean {
  const segNorm = normalizarSemAcentos(segmento);
  if (!segNorm) return false;
  const prodNorm = normalizarSemAcentos(termoProduto);
  if (!prodNorm) return true;
  if (REGEX_PRODUTO_BEBIDA_ALIMENTO.test(prodNorm) && !REGEX_SEGMENTO_ALIMENTOS_BEBIDAS.test(segNorm)) {
    return false;
  }
  return true;
}

function extrairRamoCurto(ramoBruto: string): string {
  const primeiro = String(ramoBruto || "").split("/")[0].trim();
  if (!primeiro) return "";
  const norm = normalizarSemAcentos(primeiro);
  if (norm === "geral" || norm === "varejo comercial geral" || norm === "varejo geral") {
    return "";
  }
  return MAPA_SEGMENTOS_LOJA[norm] || primeiro;
}

function montarQueryHierarquicaFotos(
  termoPrincipal: string,
  contexto: {
    grupo?: string;
    subcategoria?: string;
    categoria?: string;
    segmento?: string;
    especialidade?: string;
  },
  _ancorarEntreAspas = false
): string {
  const termoLimpo = sanitizarQuerySerperFree(termoPrincipal, 70);
  if (!termoLimpo) return "";

  const principalNorm = normalizarSemAcentos(termoLimpo);
  const palavrasUsadas = new Set<string>();
  const registrar = (tokNorm: string) => {
    if (!tokNorm) return;
    palavrasUsadas.add(tokNorm);
    if (tokNorm.length > 3 && tokNorm.endsWith("s")) {
      palavrasUsadas.add(tokNorm.slice(0, -1));
    }
  };
  const jaPresente = (tokNorm: string): boolean => {
    if (!tokNorm) return true;
    if (palavrasUsadas.has(tokNorm)) return true;
    if (tokNorm.length > 3 && tokNorm.endsWith("s") && palavrasUsadas.has(tokNorm.slice(0, -1))) {
      return true;
    }
    return false;
  };

  principalNorm
    .replace(/[/\\>|,;()\-–—]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .forEach(registrar);

  const complemento: string[] = [];
  const adicionar = (
    texto: string | undefined,
    opts?: { ignorarGenericas?: boolean; maxCampo?: number }
  ) => {
    const bruto = String(texto || "").trim();
    if (!bruto) return;
    const brutoNorm = normalizarSemAcentos(bruto);
    if (!brutoNorm || brutoNorm === principalNorm) return;
    if (opts?.ignorarGenericas && REGEX_CATEGORIA_GENERICA_BUSCA.test(brutoNorm)) return;

    const tokens = bruto.replace(/[/\\>|,;()\-–—]+/g, " ").split(/\s+/).filter(Boolean);
    let countCampo = 0;
    const maxCampo = opts?.maxCampo ?? Infinity;
    for (const tok of tokens) {
      if (complemento.length >= 4 || countCampo >= maxCampo) break;
      const norm = normalizarSemAcentos(tok);
      if (!norm || STOPWORDS_CONTEXTO_BUSCA.has(norm)) continue;
      if (opts?.ignorarGenericas && REGEX_CATEGORIA_GENERICA_BUSCA.test(norm)) continue;
      if (jaPresente(norm)) continue;
      registrar(norm);
      complemento.push(tok);
      countCampo += 1;
    }
  };

  const segmentoEhCompativel = produtoCombinaComSegmentoLoja(
    termoLimpo,
    `${contexto.segmento || ""} ${contexto.especialidade || ""}`
  );
  adicionar(contexto.grupo);
  adicionar(contexto.subcategoria);
  adicionar(contexto.categoria, { ignorarGenericas: true });
  if (segmentoEhCompativel) {
    adicionar(extrairRamoCurto(contexto.segmento || ""), { ignorarGenericas: true });
    adicionar(contexto.especialidade, { ignorarGenericas: true, maxCampo: 3 });
  }

  const bruta = complemento.length > 0 ? `${termoLimpo} ${complemento.join(" ")}` : termoLimpo;
  return sanitizarQuerySerperFree(bruta, 90);
}

function extrairChaveSerperDaLoja(
  registro: { serper_api_key?: unknown; configuracoes_extras?: unknown } | null | undefined
): string {
  if (!registro) return "";
  if (typeof registro.serper_api_key === "string" && registro.serper_api_key.trim()) {
    return registro.serper_api_key.trim();
  }
  let extras = registro.configuracoes_extras;
  if (typeof extras === "string") {
    try {
      extras = JSON.parse(extras);
    } catch {
      extras = null;
    }
  }
  if (extras && typeof extras === "object") {
    const iaObj = (extras as { ia?: { serper_api_key?: unknown; serpapi_key?: unknown } }).ia;
    const candidata = iaObj?.serper_api_key || iaObj?.serpapi_key;
    if (typeof candidata === "string" && candidata.trim()) {
      return candidata.trim();
    }
  }
  return "";
}

function ehNichoAdulto(texto: string): boolean {
  const norm = normalizarSemAcentos(texto);
  if (!norm) return false;
  return /\b(sex\s*shop|sexshop|erotic[oa]s?|intim[oa]s?|adult[oa]s?|sensua(?:l|is)|bem[\s-]*estar\s+intimo|vibrador(?:es)?|dildo|masturbador|plug\s+anal)\b/i.test(
    norm
  );
}

function ehResultadoIrrelevanteImagem(url: string, titulo: string, fonte: string): boolean {
  const urlLower = url.toLowerCase();
  const tituloLower = titulo.toLowerCase();
  const fonteLower = fonte.toLowerCase();

  const dominiosBloqueados = [
    "scribd.com",
    "slideshare.net",
    "issuu.com",
    "calameo.com",
    "academia.edu",
    "researchgate.net",
    "docplayer",
    "dreamstime.com",
    "depositphotos.com",
    "123rf.com",
    "alamy.com",
    "shutterstock.com",
    "istockphoto.com",
  ];

  if (dominiosBloqueados.some((d) => urlLower.includes(d) || fonteLower.includes(d))) {
    return true;
  }

  if (
    urlLower.endsWith(".pdf") ||
    urlLower.includes(".pdf?") ||
    urlLower.endsWith(".svg") ||
    urlLower.includes(".svg?") ||
    urlLower.includes("favicon") ||
    urlLower.includes("placeholder") ||
    urlLower.includes("watermark")
  ) {
    return true;
  }

  if (/[/._-](logo|icon|brand)[/._-]/i.test(urlLower) || tituloLower.startsWith("logo ")) {
    return true;
  }

  return false;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrlLog = Deno.env.get("SUPABASE_URL") || "";
  const supabaseKeyLog = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdminLog = supabaseUrlLog && supabaseKeyLog ? createClient<any>(supabaseUrlLog, supabaseKeyLog) : null;
  const log = criarLoggerEdge(supabaseAdminLog, "buscar-fotos-serpapi", "/functions/v1/buscar-fotos-serpapi");
  let lojaId = "";

  try {
    let q = "";
    let termoPrincipal = "";
    let grupoNome = "";
    let subcategoriaNome = "";
    let categoriaNome = "";
    let especialidadeLoja = "";
    let ancorarAspas = false;
    let apiKey = "";
    let num = 10;
    let engine = "google_images";
    let ramoAtividade = "";
    let safeParam = "";
    let tipoItem = "";

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      q = body.q || body.termo || "";
      termoPrincipal = String(body.termo_principal || body.termoPrincipal || "").trim();
      grupoNome = String(body.grupo || body.grupoNome || "").trim();
      subcategoriaNome = String(body.subcategoria || body.subcategoriaNome || "").trim();
      categoriaNome = String(body.categoria || body.categoriaNome || "").trim();
      especialidadeLoja = String(body.especialidade || body.especialidadeLoja || "").trim();
      if (body.ancorar_aspas === false || body.ancorar_aspas === "false") {
        ancorarAspas = false;
      }
      apiKey = body.serpApiKey || body.api_key || body.apiKey || "";
      lojaId = body.loja_id || body.lojaId || "";
      num = Math.min(body.num || 10, 20);
      engine = body.engine || "google_images";
      ramoAtividade = String(body.ramo_atividade || body.ramoAtividade || body.segmento || "").trim();
      safeParam = String(body.safe || "").trim().toLowerCase();
      tipoItem = String(body.tipo_item || body.tipoItem || "").trim().toLowerCase();
    } else {
      const url = new URL(req.url);
      q = url.searchParams.get("q") || url.searchParams.get("termo") || "";
      termoPrincipal = String(url.searchParams.get("termo_principal") || url.searchParams.get("termoPrincipal") || "").trim();
      grupoNome = String(url.searchParams.get("grupo") || url.searchParams.get("grupoNome") || "").trim();
      subcategoriaNome = String(url.searchParams.get("subcategoria") || url.searchParams.get("subcategoriaNome") || "").trim();
      categoriaNome = String(url.searchParams.get("categoria") || url.searchParams.get("categoriaNome") || "").trim();
      especialidadeLoja = String(url.searchParams.get("especialidade") || url.searchParams.get("especialidadeLoja") || "").trim();
      if (url.searchParams.get("ancorar_aspas") === "false") {
        ancorarAspas = false;
      }
      apiKey = url.searchParams.get("serpApiKey") || url.searchParams.get("api_key") || url.searchParams.get("apiKey") || "";
      lojaId = url.searchParams.get("loja_id") || url.searchParams.get("lojaId") || "";
      num = Math.min(parseInt(url.searchParams.get("num") || "10", 10), 20);
      engine = url.searchParams.get("engine") || "google_images";
      ramoAtividade = String(
        url.searchParams.get("ramo_atividade") ||
          url.searchParams.get("ramoAtividade") ||
          url.searchParams.get("segmento") ||
          ""
      ).trim();
      safeParam = String(url.searchParams.get("safe") || "").trim().toLowerCase();
      tipoItem = String(url.searchParams.get("tipo_item") || url.searchParams.get("tipoItem") || "").trim().toLowerCase();
    }

    // 1. Resolução da Chave de API (própria -> herdada da organização -> plataforma/env) e contexto do segmento:
    let sobreLoja = "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseAdmin =
      supabaseUrl && serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null;

    if (lojaId) {
      const configEmCache = cacheConfigLojaSerper.get(lojaId);
      if (configEmCache && configEmCache.expiraEm > Date.now()) {
        if (!apiKey && configEmCache.apiKey) apiKey = configEmCache.apiKey;
        if (!ramoAtividade && configEmCache.ramoAtividade) ramoAtividade = configEmCache.ramoAtividade;
        if (!especialidadeLoja && configEmCache.especialidadeLoja) especialidadeLoja = configEmCache.especialidadeLoja;
        if (!sobreLoja && configEmCache.sobreLoja) sobreLoja = configEmCache.sobreLoja;
      }
    }

    if (lojaId && supabaseAdmin && (!apiKey || (!ramoAtividade && !safeParam))) {
      const { data: loja } = await supabaseAdmin
        .from("lojas")
        .select("id, organizacao_id, serper_api_key, configuracoes_extras, sobre_loja")
        .eq("id", lojaId)
        .maybeSingle();

      if (!apiKey && loja) {
        apiKey = extrairChaveSerperDaLoja(loja);

        // Herança multi-loja: se filial não possui chave própria, busca irmã/matriz da mesma organização
        if (!apiKey && loja.organizacao_id) {
          const { data: lojasIrmas } = await supabaseAdmin
            .from("lojas")
            .select("ativo, serper_api_key, configuracoes_extras")
            .eq("organizacao_id", loja.organizacao_id)
            .neq("id", loja.id)
            .limit(20);

          if (Array.isArray(lojasIrmas)) {
            const irmasOrdenadas = [
              ...lojasIrmas.filter((item) => item.ativo !== false),
              ...lojasIrmas.filter((item) => item.ativo === false),
            ];
            for (const irma of irmasOrdenadas) {
              const chaveIrma = extrairChaveSerperDaLoja(irma);
              if (chaveIrma) {
                apiKey = chaveIrma;
                break;
              }
            }
          }
        }
      }

      sobreLoja = typeof loja?.sobre_loja === "string" ? loja.sobre_loja.trim() : "";
      const extrasLoja =
        typeof loja?.configuracoes_extras === "string"
          ? (() => {
              try {
                return JSON.parse(loja.configuracoes_extras);
              } catch {
                return {};
              }
            })()
          : loja?.configuracoes_extras;
      const segDb = String(extrasLoja?.perfil_negocio?.segmento || "").trim();
      if (!ramoAtividade && segDb) {
        ramoAtividade = MAPA_SEGMENTOS_LOJA[normalizarSemAcentos(segDb)] || segDb;
      }
      const espDb = String(extrasLoja?.perfil_negocio?.descricao_especialidade || "").trim();
      if (!especialidadeLoja && espDb) {
        especialidadeLoja = espDb;
      }

      if (loja) {
        cacheConfigLojaSerper.set(lojaId, {
          apiKey,
          ramoAtividade,
          especialidadeLoja,
          sobreLoja,
          expiraEm: Date.now() + TTL_CACHE_LOJA_SERPER_MS,
        });
      }
    }

    // Fallback global opcional em configuracoes_plataforma e depois variável de ambiente SERPER_API_KEY
    if (!apiKey && supabaseAdmin) {
      try {
        const { data: cfgs } = await supabaseAdmin
          .from("configuracoes_plataforma")
          .select("*")
          .limit(10);
        if (Array.isArray(cfgs)) {
          for (const row of cfgs as Array<Record<string, unknown>>) {
            if (typeof row.serper_api_key === "string" && row.serper_api_key.trim()) {
              apiKey = row.serper_api_key.trim();
              break;
            }
            if (row.chave === "serper_api_key" && typeof row.valor === "string" && row.valor.trim()) {
              apiKey = row.valor.trim();
              break;
            }
          }
        }
      } catch {
        // Tabela ou coluna opcional ausente; segue para fallback de Secret
      }
    }

    if (!apiKey) {
      apiKey = String(Deno.env.get("SERPER_API_KEY") || "").trim();
    }

    if (!apiKey) {
      return new Response(
        JSON.stringify({
          error:
            "Chave do Serper.dev não configurada para esta loja. Cadastre sua chave gratuita (2.500 consultas grátis em https://serper.dev/api-key) nas Configurações da Loja.",
          error_type: "auth",
        }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!q.trim()) {
      return new Response(
        JSON.stringify({ results: [], images: [] }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const ehShopping = engine === "google_shopping" || engine === "shopping";
    const ramoCurto = extrairRamoCurto(ramoAtividade);
    let queryFinal = sanitizarQuerySerperFree(q, 90);

    if (ehShopping) {
      // Shopping exige exclusivamente o nome limpo do produto, sem categoria/subcategoria nem localização municipal
      queryFinal = sanitizarQuerySerperFree(termoPrincipal || q, 90) || queryFinal;
      num = 20;
    } else if (engine === "google_images" && termoPrincipal) {
      const ctxEdge = {
        grupo: grupoNome,
        subcategoria: subcategoriaNome,
        categoria: categoriaNome,
        segmento: ramoAtividade,
        especialidade: especialidadeLoja,
      };
      const hierarquicaLimpa = montarQueryHierarquicaFotos(termoPrincipal, ctxEdge, false);
      if (hierarquicaLimpa) {
        queryFinal = hierarquicaLimpa;
      }
    } else if (engine === "google_images") {
      if (
        tipoItem !== "servico" &&
        ramoCurto &&
        produtoCombinaComSegmentoLoja(queryFinal, ramoCurto) &&
        !normalizarSemAcentos(queryFinal).includes(normalizarSemAcentos(ramoCurto))
      ) {
        queryFinal = sanitizarQuerySerperFree(`${queryFinal} ${ramoCurto}`, 90);
      }
    }

    if (!queryFinal) {
      queryFinal = extrairPrimeirasPalavrasAlfanumericas(termoPrincipal || q, 4);
    }

    if (!queryFinal) {
      return new Response(
        JSON.stringify({ results: [], images: [] }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const safeOff =
      safeParam === "off" ||
      ehNichoAdulto(ramoAtividade) ||
      ehNichoAdulto(sobreLoja) ||
      ehNichoAdulto(queryFinal);

    // 2. Chamada à API oficial do Serper.dev (suporta images, shopping e search):
    const serperEndpoint = ehShopping
      ? "https://google.serper.dev/shopping"
      : engine === "google" || engine === "search"
      ? "https://google.serper.dev/search"
      : "https://google.serper.dev/images";

    const consultarSerper = async (
      textoConsulta: string
    ): Promise<{ erroResponse?: Response; serperData?: any; erroStatus?: number; erroMensagem?: string }> => {
      const qEnviada =
        engine === "google_images"
          ? sanitizarQuerySerperFree(textoConsulta, 90)
          : sanitizarQuerySerperFree(textoConsulta, 100);
      const serperPayload: Record<string, unknown> = ehShopping
        ? {
            q: qEnviada,
            gl: "br",
            hl: "pt-br",
            num: 20,
          }
        : {
            q: qEnviada,
            gl: "br",
            hl: "pt-br",
            num: engine === "google_images" ? 30 : num,
            ...(safeOff ? { safe: "off" } : {}),
          };

      const serperResponse = await fetch(serperEndpoint, {
        method: "POST",
        headers: {
          "X-API-KEY": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(serperPayload),
      });

      const serperData = await serperResponse.json().catch(() => ({}));

      if (
        serperResponse.status === 401 ||
        serperResponse.status === 403 ||
        serperData.message?.toLowerCase?.().includes("unauthorized") ||
        serperData.message?.toLowerCase?.().includes("invalid api key") ||
        serperData.message?.toLowerCase?.().includes("not registered")
      ) {
        await log.warn({
          lojaId: lojaId || null,
          contexto: "serper_auth_invalida",
          codigoErro: `SERPER_HTTP_${serperResponse.status}`,
          mensagem: `Chave Serper inválida/expirada (HTTP ${serperResponse.status}).`,
        });
        return {
          erroStatus: 401,
          erroMensagem: String(serperData.message || ""),
          erroResponse: new Response(
            JSON.stringify({
              error: "Chave do Serper.dev inválida ou expirada.",
              error_type: "auth",
              details: serperData.message || null,
            }),
            {
              status: 401,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          ),
        };
      }

      if (
        serperResponse.status === 429 ||
        serperData.message?.toLowerCase?.().includes("credit") ||
        serperData.message?.toLowerCase?.().includes("quota") ||
        serperData.message?.toLowerCase?.().includes("rate limit")
      ) {
        await log.warn({
          lojaId: lojaId || null,
          contexto: "serper_cota_excedida",
          codigoErro: `SERPER_HTTP_${serperResponse.status}`,
          mensagem: `Cota/rate limit do Serper atingido (HTTP ${serperResponse.status}).`,
        });
        return {
          erroStatus: 429,
          erroMensagem: String(serperData.message || ""),
          erroResponse: new Response(
            JSON.stringify({
              error: "Limite de cota de pesquisas gratuitas do Serper atingido.",
              error_type: "quota",
              details: serperData.message || null,
            }),
            {
              status: 429,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          ),
        };
      }

      if (!serperResponse.ok) {
        const msgBruta = String(serperData.message || "");
        const msgTraduzida = ehErroPadraoQuerySerperFree(msgBruta)
          ? "O formato do termo pesquisado não é permitido na conta gratuita do Serper.dev. Simplifique o nome do produto (ex: Marca e Produto) e tente novamente."
          : msgBruta || "Erro ao consultar a API do Serper.dev.";
        return {
          erroStatus: serperResponse.status,
          erroMensagem: msgBruta,
          erroResponse: new Response(
            JSON.stringify({
              error: msgTraduzida,
              error_type: "general",
            }),
            {
              status: serperResponse.status,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          ),
        };
      }

      return { serperData };
    };

    const primeiraConsulta = await consultarSerper(queryFinal);
    let serperData = primeiraConsulta.serperData;

    if (primeiraConsulta.erroResponse) {
      if (ehErroPadraoQuerySerperFree(primeiraConsulta.erroMensagem)) {
        const queryFallback4 = extrairPrimeirasPalavrasAlfanumericas(termoPrincipal || q, 4);
        if (queryFallback4 && queryFallback4.toLowerCase() !== queryFinal.toLowerCase()) {
          const segundaConsulta = await consultarSerper(queryFallback4);
          if (!segundaConsulta.erroResponse && segundaConsulta.serperData) {
            serperData = segundaConsulta.serperData;
            queryFinal = queryFallback4;
          } else {
            return segundaConsulta.erroResponse || primeiraConsulta.erroResponse;
          }
        } else {
          return primeiraConsulta.erroResponse;
        }
      } else {
        return primeiraConsulta.erroResponse;
      }
    }

    // 3. Mapeamento da Resposta:
    if (engine === "google_shopping" || engine === "shopping" || engine === "google" || engine === "search") {
      const shoppingList = Array.isArray(serperData.shopping)
        ? serperData.shopping
        : Array.isArray(serperData.shopping_results)
        ? serperData.shopping_results
        : [];
      const organicList = Array.isArray(serperData.organic)
        ? serperData.organic
        : Array.isArray(serperData.organic_results)
        ? serperData.organic_results
        : [];
      const adsList = Array.isArray(serperData.ads) ? serperData.ads : [];
      const inlineProductsList = Array.isArray(serperData.inline_products)
        ? serperData.inline_products
        : Array.isArray(serperData.inlineProducts)
        ? serperData.inlineProducts
        : [];

      console.info(
        `[buscar-fotos-serpapi] engine=${engine} gl=br hl=pt-br q="${queryFinal}" shopping=${shoppingList.length} organic=${organicList.length} ads=${adsList.length} inline=${inlineProductsList.length}`
      );

      return new Response(
        JSON.stringify({
          shopping: shoppingList,
          shopping_results: shoppingList,
          organic: organicList,
          ads: adsList,
          inline_products: inlineProductsList,
          answerBox: serperData.answerBox || null,
          knowledgeGraph: serperData.knowledgeGraph || null,
          results: shoppingList.length > 0 ? shoppingList : organicList,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const filtrarERanquearImagens = (dadosSerper: any, tituloPadrao: string) => {
      const imagesList = Array.isArray(dadosSerper?.images)
        ? dadosSerper.images
        : Array.isArray(dadosSerper?.images_results)
        ? dadosSerper.images_results
        : [];

      const imagensValidas = imagesList
        .map((item: any, index: number) => {
          const imageUrl = item?.imageUrl || item?.original || item?.link || item?.thumbnail || "";
          if (!imageUrl || typeof imageUrl !== "string" || !imageUrl.startsWith("http")) {
            return null;
          }
          const largura =
            typeof item.width === "number"
              ? item.width
              : typeof item.imageWidth === "number"
              ? item.imageWidth
              : typeof item.original_width === "number"
              ? item.original_width
              : undefined;
          const altura =
            typeof item.height === "number"
              ? item.height
              : typeof item.imageHeight === "number"
              ? item.imageHeight
              : typeof item.original_height === "number"
              ? item.original_height
              : undefined;

          if (largura && largura < 250 && altura && altura < 250) {
            return null;
          }

          const titulo = String(item.title || tituloPadrao);
          const fonte = String(item.source || item.domain || "Google Imagens");
          if (ehResultadoIrrelevanteImagem(imageUrl, titulo, fonte)) {
            return null;
          }

          let scoreQualidade = 0;
          if (largura && altura) {
            if (largura >= 500 && altura >= 500) scoreQualidade += 3;
            else if (largura >= 350 && altura >= 350) scoreQualidade += 2;
            const proporcao = Math.max(largura / Math.max(altura, 1), altura / Math.max(largura, 1));
            if (proporcao <= 1.8) scoreQualidade += 2;
            else if (proporcao > 2.8) scoreQualidade -= 2;
          }
          const tituloNorm = normalizarSemAcentos(titulo);
          const urlNorm = imageUrl.toLowerCase();
          if (
            urlNorm.includes("fundo-branco") ||
            urlNorm.includes("produto") ||
            urlNorm.includes("catalog") ||
            urlNorm.includes("loja") ||
            tituloNorm.includes("comprar") ||
            tituloNorm.includes("r$")
          ) {
            scoreQualidade += 1;
          }

          return {
            scoreQualidade,
            posicaoOriginal: item.position || index + 1,
            dado: {
              url: imageUrl,
              titulo,
              largura,
              altura,
              imageUrl,
              thumbnailUrl: item.thumbnailUrl || item.thumbnail || imageUrl,
              title: titulo,
              link: item.link || undefined,
              urlOriginal: imageUrl,
              urlThumbnail: item.thumbnailUrl || item.thumbnail || imageUrl,
              thumbnail: item.thumbnailUrl || item.thumbnail || imageUrl,
              original: imageUrl,
              fonte,
              source: fonte,
              posicao: item.position || index + 1,
            },
          };
        })
        .filter((entry: any): entry is NonNullable<typeof entry> => Boolean(entry));

      imagensValidas.sort((a: any, b: any) => {
        if (b.scoreQualidade !== a.scoreQualidade) {
          return b.scoreQualidade - a.scoreQualidade;
        }
        return a.posicaoOriginal - b.posicaoOriginal;
      });

      return imagensValidas.slice(0, num).map((entry: any) => entry.dado);
    };

    let results = filtrarERanquearImagens(serperData, queryFinal);

    // Fallback inteligente no servidor: se a consulta hierárquica retornou menos de 6 imagens,
    // complementa automaticamente usando as 4 primeiras palavras alfanuméricas limpas sem duplicatas.
    const queryCurta = extrairPrimeirasPalavrasAlfanumericas(termoPrincipal || q, 4);
    if (
      results.length < 6 &&
      queryCurta &&
      queryCurta.toLowerCase() !== queryFinal.toLowerCase()
    ) {
      const consultaFallback = await consultarSerper(queryCurta);
      if (!consultaFallback.erroResponse && consultaFallback.serperData) {
        const extras = filtrarERanquearImagens(consultaFallback.serperData, queryCurta);
        const urlsExistentes = new Set(results.map((r: any) => String(r?.url || r?.imageUrl || "")));
        for (const item of extras) {
          const urlItem = String(item?.url || item?.imageUrl || "");
          if (!urlItem || urlsExistentes.has(urlItem)) continue;
          urlsExistentes.add(urlItem);
          results.push(item);
          if (results.length >= num) break;
        }
      }
    }

    return new Response(
      JSON.stringify({
        results,
        images: results,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error: unknown) {
    const msgErr = error instanceof Error ? error.message : String(error);
    await log.fatal({
      lojaId: lojaId || null,
      contexto: "excecao_buscar_fotos_serpapi",
      codigoErro: "SERPER_FATAL",
      mensagem: "Exceção não tratada ao buscar fotos via Serper.",
      erro: error,
    });
    return new Response(
      JSON.stringify({ error: msgErr, error_type: "general" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
