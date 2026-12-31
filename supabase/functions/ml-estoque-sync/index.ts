// Supabase Edge Function: ml-estoque-sync
// Sincroniza o estoque físico local no Mercado Livre e gerencia vínculo e publicação de anúncios.
// Deploy: npx supabase functions deploy ml-estoque-sync

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { obterAccessTokenValido, MercadoLivreError } from "../_shared/mlClient.ts";
import {
  baixarImagemExterna,
  ehUrlSupabaseStorageProjeto,
  espelharImagemExternaNoStorage,
  normalizarUrlImagemExterna,
} from "../_shared/imagemStorageHelper.ts";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function sanitizarTextoMl(texto: string, maxLen = 60): string {
  const limpo = String(texto || "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, " ")
    .replace(/[/\\|<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!limpo) return "Produto";
  if (limpo.length <= maxLen) return limpo;

  const truncado = limpo.slice(0, maxLen - 3);
  const ultimoEspaco = truncado.lastIndexOf(" ");
  if (ultimoEspaco > Math.floor(maxLen * 0.55)) {
    return truncado.slice(0, ultimoEspaco).trim();
  }
  return truncado.trim();
}

interface MlAtributo {
  id: string;
  value_name?: string;
  value_id?: string;
}

function temTagAtributoMl(tags: any, tagAlvo: string): boolean {
  if (!tags) return false;
  if (Array.isArray(tags)) {
    return tags.includes(tagAlvo);
  }
  if (typeof tags === "object") {
    return tags[tagAlvo] === true;
  }
  return false;
}

function garantirAtributosObrigatorios(
  atributosOriginais: MlAtributo[] = [],
  marcaFallback?: string,
  modeloFallback?: string,
  atributosExtras: MlAtributo[] = []
): MlAtributo[] {
  const mapa = new Map<string, MlAtributo>();

  const registrarAtributo = (attr?: MlAtributo | null) => {
    if (!attr || !attr.id) return;
    const idUpper = String(attr.id).trim().toUpperCase();
    const valorLimpo = typeof attr.value_name === "string" ? attr.value_name.replace(/\s+/g, " ").trim() : undefined;
    const valueIdLimpo = attr.value_id !== undefined && attr.value_id !== null ? String(attr.value_id).trim() : undefined;
    if (valorLimpo || valueIdLimpo) {
      mapa.set(idUpper, {
        id: idUpper,
        ...(valorLimpo ? { value_name: valorLimpo } : {}),
        ...(valueIdLimpo ? { value_id: valueIdLimpo } : {}),
      });
    }
  };

  for (const attr of atributosOriginais) {
    registrarAtributo(attr);
  }

  if (Array.isArray(atributosExtras)) {
    for (const extra of atributosExtras) {
      registrarAtributo(extra);
    }
  }

  if (!mapa.has("ITEM_CONDITION")) {
    mapa.set("ITEM_CONDITION", { id: "ITEM_CONDITION", value_name: "Novo" });
  }

  const marcaLimpa = typeof marcaFallback === "string" ? marcaFallback.replace(/\s+/g, " ").trim() : "";
  if (marcaLimpa && !mapa.has("BRAND")) {
    mapa.set("BRAND", { id: "BRAND", value_name: marcaLimpa });
  }

  const modeloLimpo = typeof modeloFallback === "string" ? modeloFallback.replace(/\s+/g, " ").trim() : "";
  if (modeloLimpo && !mapa.has("MODEL")) {
    mapa.set("MODEL", { id: "MODEL", value_name: modeloLimpo });
  }

  return Array.from(mapa.values());
}

type MlPictureEntrada = { id: string } | { source: string };

async function enviarBufferFotoAoMercadoLivre(
  bytes: Uint8Array,
  mime: string,
  ext: string,
  urlFallback: string,
  token: string,
  indice: number
): Promise<MlPictureEntrada> {
  const controllerUpload = new AbortController();
  const timerUpload = setTimeout(() => controllerUpload.abort(), 15000);

  try {
    const blob = new Blob([bytes.slice()], { type: mime });
    const formData = new FormData();
    formData.append("file", blob, `foto_${indice + 1}.${ext}`);

    const respUpload = await fetch("https://api.mercadolibre.com/pictures/items/upload", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Accept": "application/json",
      },
      body: formData,
      signal: controllerUpload.signal,
    });

    const dadosUpload = await respUpload.json().catch(() => null);
    if (respUpload.ok && typeof dadosUpload?.id === "string" && dadosUpload.id.trim()) {
      return { id: dadosUpload.id.trim() };
    }

    console.warn(`[ml-estoque-sync] Upload binário da foto ${indice + 1} falhou (HTTP ${respUpload.status}); usando fallback { source }.`);
    return { source: urlFallback };
  } catch (errUpload) {
    const msgUpload = errUpload instanceof Error ? errUpload.message : "Erro ao enviar imagem";
    console.warn(`[ml-estoque-sync] Erro no upload binário da foto ${indice + 1} (${msgUpload}); usando fallback { source }.`);
    return { source: urlFallback };
  } finally {
    clearTimeout(timerUpload);
  }
}

interface ContextoEspelhamentoMl {
  supabaseAdmin?: any;
  lojaId?: string;
  produtoId?: string;
  supabaseUrl?: string;
}

async function prepararPicturesBinariasMl(
  fotosUrlsBanco: unknown,
  picturesPayload: unknown,
  token: string,
  contexto?: ContextoEspelhamentoMl
): Promise<MlPictureEntrada[]> {
  const entradas: MlPictureEntrada[] = [];
  const urlsVistas = new Set<string>();
  const urlsBancoOriginais: string[] = [];

  if (Array.isArray(fotosUrlsBanco)) {
    for (const urlRaw of fotosUrlsBanco) {
      if (typeof urlRaw === "string" && urlRaw.trim()) {
        urlsBancoOriginais.push(urlRaw.trim());
      }
      if (entradas.length >= 10) continue;
      const urlLimpa = typeof urlRaw === "string" ? normalizarUrlImagemExterna(urlRaw) : "";
      if (/^https?:\/\//i.test(urlLimpa) && !urlsVistas.has(urlLimpa)) {
        urlsVistas.add(urlLimpa);
        entradas.push({ source: urlLimpa });
      }
    }
  }

  if (entradas.length === 0 && Array.isArray(picturesPayload)) {
    for (const pic of picturesPayload) {
      if (entradas.length >= 10) break;
      if (!pic || typeof pic !== "object") continue;
      const idPic = typeof (pic as any).id === "string" ? (pic as any).id.trim() : "";
      if (idPic) {
        entradas.push({ id: idPic });
        continue;
      }
      const sourcePic = typeof (pic as any).source === "string" ? normalizarUrlImagemExterna((pic as any).source) : "";
      if (/^https?:\/\//i.test(sourcePic) && !urlsVistas.has(sourcePic)) {
        urlsVistas.add(sourcePic);
        entradas.push({ source: sourcePic });
      }
    }
  }

  if (entradas.length === 0) return [];

  const mapaEspelhadas = new Map<string, string>();
  const supabaseUrl = contexto?.supabaseUrl || Deno.env.get("SUPABASE_URL") || "";

  const resultadoPictures = await Promise.all(
    entradas.map(async (entrada, indice): Promise<MlPictureEntrada> => {
      if ("id" in entrada) return entrada;

      const urlOriginal = entrada.source;

      // Se a foto ainda estiver em CDN externa e tivermos contexto de loja, espelha antes no bucket público `produtos`
      if (
        contexto?.supabaseAdmin &&
        contexto?.lojaId &&
        !ehUrlSupabaseStorageProjeto(urlOriginal, supabaseUrl)
      ) {
        const espelhado = await espelharImagemExternaNoStorage(contexto.supabaseAdmin, {
          url: urlOriginal,
          lojaId: contexto.lojaId,
          supabaseUrl,
        });

        if (espelhado.sucesso) {
          mapaEspelhadas.set(urlOriginal, espelhado.urlPublica);
          if (espelhado.bytes && espelhado.mime && espelhado.ext) {
            return await enviarBufferFotoAoMercadoLivre(
              espelhado.bytes,
              espelhado.mime,
              espelhado.ext,
              espelhado.urlPublica,
              token,
              indice
            );
          }
          return { source: espelhado.urlPublica };
        }
        console.warn(`[ml-estoque-sync] Espelhamento preventivo da foto ${indice + 1} falhou (${espelhado.erro}); tentando download direto.`);
      }

      const baixado = await baixarImagemExterna(urlOriginal, 12000);
      if (!baixado.sucesso) {
        console.warn(`[ml-estoque-sync] Download da foto ${indice + 1} falhou (${baixado.erro}); usando fallback { source }.`);
        return { source: baixado.urlNormalizada || urlOriginal };
      }

      return await enviarBufferFotoAoMercadoLivre(
        baixado.bytes,
        baixado.mime,
        baixado.ext,
        baixado.urlNormalizada,
        token,
        indice
      );
    })
  );

  // Retroalimenta public.produtos.fotos_urls com as URLs estáveis do Supabase Storage sempre que houver migração
  if (
    contexto?.supabaseAdmin &&
    contexto?.lojaId &&
    contexto?.produtoId &&
    mapaEspelhadas.size > 0 &&
    urlsBancoOriginais.length > 0
  ) {
    let alterouAlguma = false;
    const novasFotosBanco = urlsBancoOriginais.map((uOrig) => {
      const normalizada = normalizarUrlImagemExterna(uOrig);
      const urlStorage = mapaEspelhadas.get(normalizada) || mapaEspelhadas.get(uOrig);
      if (urlStorage && urlStorage !== uOrig) {
        alterouAlguma = true;
        return urlStorage;
      }
      return uOrig;
    });

    if (alterouAlguma) {
      try {
        await contexto.supabaseAdmin
          .from("produtos")
          .update({ fotos_urls: novasFotosBanco })
          .eq("id", contexto.produtoId)
          .eq("loja_id", contexto.lojaId);
      } catch (errUpdateFotos) {
        console.warn("[ml-estoque-sync] Aviso ao retroalimentar fotos_urls espelhadas:", errUpdateFotos instanceof Error ? errUpdateFotos.message : "Erro");
      }
    }
  }

  return resultadoPictures;
}

function validarGtinGs1(codigo: string): boolean {
  const digitos = String(codigo || "").replace(/\D/g, "").trim();
  if (![8, 12, 13, 14].includes(digitos.length)) return false;
  if (/^(\d)\1+$/.test(digitos)) return false;

  let soma = 0;
  for (let i = digitos.length - 2; i >= 0; i--) {
    const num = Number(digitos[i]);
    const posDaDireita = digitos.length - 2 - i;
    soma += num * (posDaDireita % 2 === 0 ? 3 : 1);
  }
  const digitoVerificadorEsperado = (10 - (soma % 10)) % 10;
  return digitoVerificadorEsperado === Number(digitos[digitos.length - 1]);
}

function gerarPermalinkFallbackMl(mlItemId: string): string {
  const idLimpo = String(mlItemId || "").trim().toUpperCase();
  if (!idLimpo) return "";
  return `https://produto.mercadolivre.com.br/${idLimpo.replace(/^([A-Z]+)(\d+)$/, "$1-$2")}`;
}

function aplicarAtributoGtinOuIsencao(
  atributos: MlAtributo[],
  opcoes: {
    gtinInformado?: string | null;
    semGtin?: boolean;
    codigoBarrasBanco?: string | null;
  } = {}
): MlAtributo[] {
  const filtrados = atributos.filter((a) => {
    const idUpper = String(a?.id || "").trim().toUpperCase();
    return idUpper !== "GTIN" && idUpper !== "EMPTY_GTIN_REASON";
  });

  if (opcoes.semGtin === true) {
    return [...filtrados, { id: "EMPTY_GTIN_REASON", value_id: "17055160" }];
  }

  const gtinExistente = atributos.find((a) => a.id?.trim().toUpperCase() === "GTIN")?.value_name;
  const candidatos = [
    opcoes.gtinInformado,
    typeof gtinExistente === "string" ? gtinExistente : null,
    opcoes.codigoBarrasBanco,
  ];

  for (const candidato of candidatos) {
    if (typeof candidato !== "string") continue;
    const somenteDigitos = candidato.replace(/\D/g, "").trim();
    if (validarGtinGs1(somenteDigitos)) {
      return [...filtrados, { id: "GTIN", value_name: somenteDigitos }];
    }
  }

  return [...filtrados, { id: "EMPTY_GTIN_REASON", value_id: "17055160" }];
}

interface MlAtributoCategoriaInfo {
  id: string;
  name: string;
  value_type: string;
  default_unit: string | null;
  hint: string | null;
  values: Array<{ id: string; name: string }>;
}

interface MlDetalhesCategoriaResultado {
  categoria: {
    id: string;
    name: string;
    caminho_completo: string;
    path_from_root: Array<{ id: string; name: string }>;
    eh_folha: boolean;
    permite_anuncio: boolean;
  };
  atributos_obrigatorios: MlAtributoCategoriaInfo[];
  mapa_nomes_atributos: Record<string, string>;
}

async function consultarDetalhesEAtributosCategoria(
  categoryId: string,
  token?: string
): Promise<MlDetalhesCategoriaResultado> {
  const headers: Record<string, string> = {
    "Accept": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
  };

  const [respCat, respAttrs] = await Promise.all([
    fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(categoryId)}`, { headers }),
    fetch(`https://api.mercadolibre.com/categories/${encodeURIComponent(categoryId)}/attributes`, { headers }),
  ]);

  if (!respCat.ok) {
    throw new MercadoLivreError(`Categoria ${categoryId} não encontrada no Mercado Livre.`, 404);
  }

  const dadosCat = await respCat.json();
  const pathFromRoot = Array.isArray(dadosCat.path_from_root)
    ? dadosCat.path_from_root.map((p: any) => ({
        id: String(p?.id || ""),
        name: String(p?.name || ""),
      })).filter((p: { id: string; name: string }) => p.name)
    : [];

  const caminhoCompleto = pathFromRoot.length > 0
    ? pathFromRoot.map((p: { name: string }) => p.name).join(" > ")
    : String(dadosCat.name || categoryId);

  const ehFolha = !Array.isArray(dadosCat.children_categories) || dadosCat.children_categories.length === 0;
  const permiteAnuncio = dadosCat.settings?.listing_allowed !== false;

  const listaAttrsRaw = respAttrs.ok ? await respAttrs.json().catch(() => []) : [];
  const attrsArray = Array.isArray(listaAttrsRaw) ? listaAttrsRaw : [];

  const mapaNomesAtributos: Record<string, string> = {};
  const atributosObrigatorios: MlAtributoCategoriaInfo[] = [];

  for (const attr of attrsArray) {
    if (!attr || !attr.id) continue;
    const idUpper = String(attr.id).trim().toUpperCase();
    const nomeAtributo = String(attr.name || idUpper).trim();
    mapaNomesAtributos[idUpper] = nomeAtributo;

    if (idUpper === "ITEM_CONDITION" || idUpper === "GTIN" || idUpper === "EMPTY_GTIN_REASON") continue;

    const ehObrigatorio =
      temTagAtributoMl(attr.tags, "required") ||
      temTagAtributoMl(attr.tags, "catalog_required") ||
      temTagAtributoMl(attr.tags, "new_required");

    const ehOcultoOuLeitura =
      temTagAtributoMl(attr.tags, "hidden") ||
      temTagAtributoMl(attr.tags, "read_only") ||
      temTagAtributoMl(attr.tags, "fixed");

    if (!ehObrigatorio || ehOcultoOuLeitura) continue;

    atributosObrigatorios.push({
      id: idUpper,
      name: nomeAtributo,
      value_type: String(attr.value_type || "string"),
      default_unit: attr.default_unit ? String(attr.default_unit) : null,
      hint: attr.hint ? String(attr.hint) : (attr.tooltip ? String(attr.tooltip) : null),
      values: Array.isArray(attr.values)
        ? attr.values
            .filter((v: any) => v && v.id && v.name)
            .map((v: any) => ({ id: String(v.id), name: String(v.name) }))
        : [],
    });
  }

  return {
    categoria: {
      id: String(dadosCat.id || categoryId),
      name: String(dadosCat.name || categoryId),
      caminho_completo: caminhoCompleto,
      path_from_root: pathFromRoot,
      eh_folha: ehFolha,
      permite_anuncio: permiteAnuncio,
    },
    atributos_obrigatorios: atributosObrigatorios,
    mapa_nomes_atributos: mapaNomesAtributos,
  };
}

async function buscarSugestoesCategoriaMl(
  titulo: string,
  token?: string,
  limit: number = 5
): Promise<Array<{ category_id: string; category_name: string; domain_name: string }>> {
  const termoLimpo = sanitizarTextoMl(titulo, 80);
  if (!termoLimpo) return [];

  const headers: Record<string, string> = {
    "Accept": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
  };

  try {
    const resp = await fetch(
      `https://api.mercadolibre.com/sites/MLB/domain_discovery/search?limit=${limit}&q=${encodeURIComponent(termoLimpo)}`,
      { headers }
    );
    if (!resp.ok) return [];
    const lista = await resp.json();
    if (!Array.isArray(lista)) return [];

    const vistos = new Set<string>();
    const sugestoes: Array<{ category_id: string; category_name: string; domain_name: string }> = [];

    for (const item of lista) {
      const catId = String(item?.category_id || "").trim();
      if (!catId || vistos.has(catId)) continue;
      vistos.add(catId);
      sugestoes.push({
        category_id: catId,
        category_name: String(item?.category_name || catId),
        domain_name: String(item?.domain_name || ""),
      });
    }

    return sugestoes;
  } catch (errPred) {
    console.warn("[ml-estoque-sync] Falha ao consultar domain_discovery:", errPred);
    return [];
  }
}

async function resolverCategoriaAlvoUnica(
  categoriaExplicita: string | undefined,
  termoBusca: string,
  token: string
): Promise<string | null> {
  const limpa = typeof categoriaExplicita === "string" ? categoriaExplicita.trim() : "";
  if (limpa && limpa !== "MLB3530") {
    return limpa;
  }

  const sugestoes = await buscarSugestoesCategoriaMl(termoBusca, token, 1);
  return sugestoes[0]?.category_id || null;
}

function extrairTextoErroMl(dadosErro: any): string {
  const causas = Array.isArray(dadosErro?.cause)
    ? dadosErro.cause.map((c: any) => `${c?.code || ""} ${c?.message || ""}`.trim()).filter(Boolean)
    : [];
  const partes = [dadosErro?.error, dadosErro?.message, ...causas].filter(Boolean);
  return partes.join(" | ");
}

const NOMES_AMIGAVEIS_ATRIBUTOS_ML: Record<string, string> = {
  GTIN: "Código universal de produto (EAN/GTIN)",
  PRODUCT_IDENTIFIER: "Código universal de produto (EAN/GTIN)",
  EMPTY_GTIN_REASON: "Motivo de ausência do código de barras (GTIN)",
  BRAND: "Marca",
  MODEL: "Modelo",
  LINE: "Linha",
  COLOR: "Cor",
  SIZE: "Tamanho",
  GENDER: "Gênero",
  VOLTAGE: "Voltagem",
  SCREEN_SIZE: "Tamanho da tela",
  DISPLAY_TYPE: "Tipo de tela",
  ITEM_CONDITION: "Condição do item",
};

const TOKENS_ESTRUTURAIS_ML = new Set([
  "MLB",
  "BODY",
  "ATTRIBUTES",
  "ITEM",
  "VARIATIONS",
  "PICTURES",
  "TITLE",
  "FAMILY_NAME",
]);

function ehCodigoCategoriaOuInternoMl(token: string, categoriaAlvo?: string): boolean {
  const upper = token.trim().toUpperCase();
  if (!upper) return true;
  if (categoriaAlvo && upper === categoriaAlvo.trim().toUpperCase()) return true;
  if (/^ML[A-Z]\d+$/i.test(upper)) return true;
  if (/^ML[A-Z]$/i.test(upper)) return true;
  if (TOKENS_ESTRUTURAIS_ML.has(upper)) return true;
  return false;
}

function resolverNomeAmigavelAtributoMl(
  token: string,
  mapaNomesAtributos: Record<string, string>
): string {
  const upper = token.trim().toUpperCase();
  return NOMES_AMIGAVEIS_ATRIBUTOS_ML[upper] || mapaNomesAtributos[upper] || upper;
}

function extrairCamposFaltantesMl(
  dadosErro: any,
  mapaNomesAtributos: Record<string, string>,
  categoriaAlvo?: string
): string[] {
  const encontrados = new Set<string>();
  const textos: string[] = [];

  if (typeof dadosErro?.message === "string") textos.push(dadosErro.message);
  if (Array.isArray(dadosErro?.cause)) {
    for (const c of dadosErro.cause) {
      if (String(c?.type || "").toLowerCase() === "warning") continue;
      if (typeof c?.message === "string") textos.push(c.message);
      if (Array.isArray(c?.references)) {
        for (const ref of c.references) {
          if (typeof ref === "string") textos.push(ref);
        }
      }
    }
  }

  const textoCompleto = textos.join(" ");

  // Captura IDs entre colchetes: [GENDER, WATCH_BAND_MATERIAL]
  const matchesColchetes = textoCompleto.matchAll(/\[([^\]]+)\]/g);
  for (const m of matchesColchetes) {
    const tokens = m[1].split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);
    for (const token of tokens) {
      if (ehCodigoCategoriaOuInternoMl(token, categoriaAlvo)) continue;
      if (NOMES_AMIGAVEIS_ATRIBUTOS_ML[token] || mapaNomesAtributos[token]) {
        encontrados.add(resolverNomeAmigavelAtributoMl(token, mapaNomesAtributos));
      } else if (/^[A-Z][A-Z0-9_]{1,40}$/.test(token)) {
        encontrados.add(token);
      }
    }
  }

  // Captura referências diretas como attributes.GENDER ou item.attributes.MODEL
  const matchesRefs = textoCompleto.matchAll(/attributes\.([A-Z0-9_]+)/gi);
  for (const m of matchesRefs) {
    const token = m[1].trim().toUpperCase();
    if (ehCodigoCategoriaOuInternoMl(token, categoriaAlvo)) continue;
    encontrados.add(resolverNomeAmigavelAtributoMl(token, mapaNomesAtributos));
  }

  // Varredura por IDs conhecidos da categoria ou do dicionário mencionados no texto do erro
  const todosIdsConhecidos = new Set<string>([
    ...Object.keys(mapaNomesAtributos),
    ...Object.keys(NOMES_AMIGAVEIS_ATRIBUTOS_ML),
  ]);
  for (const idAttr of todosIdsConhecidos) {
    if (ehCodigoCategoriaOuInternoMl(idAttr, categoriaAlvo)) continue;
    const regexId = new RegExp(`\\b${idAttr}\\b`);
    if (regexId.test(textoCompleto)) {
      encontrados.add(resolverNomeAmigavelAtributoMl(idAttr, mapaNomesAtributos));
    }
  }

  return Array.from(encontrados);
}

function extrairCausasLegiveisMl(
  dadosErro: any,
  mapaNomesAtributos: Record<string, string>,
  categoriaAlvo?: string
): string[] {
  const causasLegiveis = new Set<string>();
  const causas = Array.isArray(dadosErro?.cause) ? dadosErro.cause : [];

  for (const c of causas) {
    if (String(c?.type || "").toLowerCase() === "warning") continue;
    let msg = typeof c?.message === "string" ? c.message.trim() : "";
    if (!msg) continue;

    if (categoriaAlvo) {
      msg = msg.replace(new RegExp(`\\b${categoriaAlvo.trim()}\\b`, "gi"), "categoria selecionada");
    }

    const todosIds = new Set<string>([
      ...Object.keys(mapaNomesAtributos),
      ...Object.keys(NOMES_AMIGAVEIS_ATRIBUTOS_ML),
    ]);
    for (const idAttr of todosIds) {
      if (ehCodigoCategoriaOuInternoMl(idAttr, categoriaAlvo)) continue;
      const nomeAmigavel = resolverNomeAmigavelAtributoMl(idAttr, mapaNomesAtributos);
      msg = msg.replace(new RegExp(`\\b${idAttr}\\b`, "g"), nomeAmigavel);
    }

    msg = msg.replace(/\s+/g, " ").trim();
    if (msg) causasLegiveis.add(msg);
  }

  return Array.from(causasLegiveis);
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "ml-estoque-sync", "/functions/v1/ml-estoque-sync");
  let lojaIdCapturado: string | null = null;

  try {
    const corpo = await req.json().catch(() => ({}));
    const { action, loja_id } = corpo;
    lojaIdCapturado = loja_id ? String(loja_id) : null;

    if (!loja_id) {
      return new Response(
        JSON.stringify({ error: "Identificador da loja (loja_id) é obrigatório." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // AÇÃO 0: CONSULTAR CATEGORIA E ATRIBUTOS OBRIGATÓRIOS (consultar_categoria)
    // =========================================================================
    if (action === "consultar_categoria") {
      const { titulo, category_id } = corpo;
      const tituloLimpo = typeof titulo === "string" ? titulo.trim() : "";
      const categoryIdSolicitado = typeof category_id === "string" ? category_id.trim() : "";

      if (!tituloLimpo && !categoryIdSolicitado) {
        return new Response(
          JSON.stringify({ error: "Informe o título do produto ou o código da categoria para consulta." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const authResult = await obterAccessTokenValido(supabaseAdmin, loja_id).catch(() => ({ token: "" }));
      const token = authResult.token || "";

      const sugestoes = tituloLimpo
        ? await buscarSugestoesCategoriaMl(tituloLimpo, token, 5)
        : [];

      const categoryIdAlvo = categoryIdSolicitado || sugestoes[0]?.category_id || "";

      if (!categoryIdAlvo) {
        return new Response(
          JSON.stringify({
            error: "Não foi possível identificar uma categoria no Mercado Livre para este produto. Tente buscar por outro termo.",
            sugestoes: [],
            atributos_obrigatorios: [],
          }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const detalhes = await consultarDetalhesEAtributosCategoria(categoryIdAlvo, token);

      // Se a categoria selecionada manualmente não estiver na lista de sugestões, inclui no topo
      const sugestoesCompletas = sugestoes.some((s) => s.category_id === detalhes.categoria.id)
        ? sugestoes
        : [
            {
              category_id: detalhes.categoria.id,
              category_name: detalhes.categoria.name,
              domain_name: "",
            },
            ...sugestoes,
          ];

      return new Response(
        JSON.stringify({
          sucesso: true,
          categoria: detalhes.categoria,
          sugestoes: sugestoesCompletas,
          atributos_obrigatorios: detalhes.atributos_obrigatorios,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // AÇÃO 1: SINCRONIZAR ESTOQUE LOCAL -> MERCADO LIVRE (sync_inventory)
    // =========================================================================
    if (action === "sync_inventory") {
      const { produto_id } = corpo;
      if (!produto_id) {
        return new Response(
          JSON.stringify({ error: "Parâmetro produto_id é obrigatório para sincronização de estoque." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // 1. Busca anúncios ativos vinculados a este produto
      const { data: anuncios, error: erroAnuncios } = await supabaseAdmin
        .from("marketplace_anuncios")
        .select("id, loja_id, conta_id, produto_id, variacao_id, ml_item_id, ml_variation_id, sincronizacao_ativa")
        .eq("loja_id", loja_id)
        .eq("produto_id", produto_id)
        .eq("sincronizacao_ativa", true);

      if (erroAnuncios || !anuncios || anuncios.length === 0) {
        return new Response(
          JSON.stringify({ sucesso: true, sincronizados: 0, mensagem: "Nenhum anúncio ativo vinculado para este produto." }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // 2. Obtém o token de acesso válido
      const { token } = await obterAccessTokenValido(supabaseAdmin, loja_id);

      let totalAtualizados = 0;
      const erros: string[] = [];

      for (const anuncio of anuncios) {
        try {
          // Busca o saldo físico atual no HUBI
          let saldoFisico = 0;
          if (anuncio.variacao_id) {
            const { data: varProd } = await supabaseAdmin
              .from("variacoes_produto")
              .select("quantidade_estoque")
              .eq("id", anuncio.variacao_id)
              .eq("loja_id", loja_id)
              .maybeSingle();
            saldoFisico = Math.max(0, varProd?.quantidade_estoque || 0);
          } else {
            const { data: prod } = await supabaseAdmin
              .from("produtos")
              .select("quantidade_estoque")
              .eq("id", anuncio.produto_id)
              .eq("loja_id", loja_id)
              .maybeSingle();
            saldoFisico = Math.max(0, prod?.quantidade_estoque || 0);
          }

          // Monta o payload de atualização de quantidade no Mercado Livre
          const mlItemId = anuncio.ml_item_id.trim();
          let payloadMl: any = {};

          if (anuncio.ml_variation_id) {
            payloadMl = {
              variations: [
                {
                  id: anuncio.ml_variation_id,
                  available_quantity: saldoFisico,
                },
              ],
            };
          } else {
            payloadMl = {
              available_quantity: saldoFisico,
            };
          }

          const respMl = await fetch(`https://api.mercadolibre.com/items/${mlItemId}`, {
            method: "PUT",
            headers: {
              "Authorization": `Bearer ${token}`,
              "Content-Type": "application/json",
              "Accept": "application/json",
            },
            body: JSON.stringify(payloadMl),
          });

          if (!respMl.ok) {
            const erroJson = await respMl.json().catch(() => ({}));
            const msgErro = erroJson.message || `Erro HTTP ${respMl.status} ao atualizar anúncio ${mlItemId}`;
            erros.push(msgErro);

            await supabaseAdmin
              .from("marketplace_anuncios")
              .update({
                status_anuncio: "erro_sincronia",
                ultimo_erro_sincronizacao: msgErro.slice(0, 500),
              })
              .eq("id", anuncio.id);
            continue;
          }

          // Sucesso na sincronização
          await supabaseAdmin
            .from("marketplace_anuncios")
            .update({
              estoque_ultimo_enviado: saldoFisico,
              status_anuncio: "active",
              ultima_sincronizacao_estoque_em: new Date().toISOString(),
              ultimo_erro_sincronizacao: null,
            })
            .eq("id", anuncio.id);

          totalAtualizados++;
        } catch (errAnuncio: any) {
          erros.push(errAnuncio?.message || "Erro desconhecido");
        }
      }

      return new Response(
        JSON.stringify({
          sucesso: erros.length === 0,
          total_anuncios: anuncios.length,
          sincronizados: totalAtualizados,
          erros: erros.length > 0 ? erros : undefined,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // AÇÃO 2: VINCULAR ANÚNCIO EXISTENTE VIA MLB (link_existing)
    // =========================================================================
    if (action === "link_existing") {
      const { produto_id, variacao_id, ml_item_id } = corpo;

      if (!produto_id || !ml_item_id) {
        return new Response(
          JSON.stringify({ error: "Parâmetros produto_id e ml_item_id são obrigatórios." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const itemLimpo = ml_item_id.trim().toUpperCase();
      const { token, conta } = await obterAccessTokenValido(supabaseAdmin, loja_id);

      // Consulta os dados do anúncio diretamente na API do Mercado Livre
      const respItem = await fetch(`https://api.mercadolibre.com/items/${itemLimpo}`, {
        headers: {
          "Authorization": `Bearer ${token}`,
          "Accept": "application/json",
        },
      });

      if (!respItem.ok) {
        return new Response(
          JSON.stringify({ error: `Anúncio ${itemLimpo} não encontrado no Mercado Livre ou acesso não autorizado.` }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const dadosItem = await respItem.json();

      // Validação de titularidade: o anúncio pertence à conta conectada no HUBI?
      if (dadosItem.seller_id !== conta.ml_user_id) {
        return new Response(
          JSON.stringify({ error: "Este anúncio pertence a outro vendedor e não pode ser vinculado a esta conta." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Busca o estoque físico local do produto/variação no HUBI
      let estoqueAtual = 0;
      if (variacao_id) {
        const { data: v } = await supabaseAdmin
          .from("variacoes_produto")
          .select("quantidade_estoque")
          .eq("id", variacao_id)
          .eq("loja_id", loja_id)
          .maybeSingle();
        estoqueAtual = Math.max(0, v?.quantidade_estoque || 0);
      } else {
        const { data: p } = await supabaseAdmin
          .from("produtos")
          .select("quantidade_estoque")
          .eq("id", produto_id)
          .eq("loja_id", loja_id)
          .maybeSingle();
        estoqueAtual = Math.max(0, p?.quantidade_estoque || 0);
      }

      const permalinkFinal =
        typeof dadosItem.permalink === "string" && dadosItem.permalink.trim()
          ? dadosItem.permalink.trim()
          : gerarPermalinkFallbackMl(itemLimpo);

      // Grava o vínculo no banco
      const { data: novoVinculo, error: erroVinculo } = await supabaseAdmin
        .from("marketplace_anuncios")
        .upsert(
          {
            loja_id: loja_id,
            conta_id: conta.id,
            produto_id: produto_id,
            variacao_id: variacao_id || null,
            ml_item_id: itemLimpo,
            ml_category_id: dadosItem.category_id || null,
            ml_listing_type_id: dadosItem.listing_type_id || "gold_special",
            titulo_anuncio: dadosItem.title,
            preco_anuncio: dadosItem.price,
            estoque_ultimo_enviado: estoqueAtual,
            status_anuncio: dadosItem.status || "active",
            permalink: permalinkFinal,
            sincronizacao_ativa: true,
            ultima_sincronizacao_estoque_em: new Date().toISOString(),
          },
          { onConflict: "loja_id,ml_item_id,COALESCE(ml_variation_id, 0)" }
        )
        .select()
        .single();

      if (erroVinculo) {
        // Se falhar o upsert pelo formato de expressão, busca ou insere direto
        console.error("[ml-estoque-sync] Erro ao gravar vínculo:", erroVinculo.message);
        await log.error({
          lojaId: loja_id,
          contexto: "gravar_vinculo_anuncio_ml",
          codigoErro: erroVinculo.code || "ML_VINCULO_ERROR",
          erro: erroVinculo,
        });
      }

      // Retroalimenta EAN/GTIN do anúncio do Mercado Livre para o cadastro interno, quando válido
      let gtinSincronizado: string | null = null;
      const atributosItemMl = Array.isArray(dadosItem.attributes) ? dadosItem.attributes : [];
      const attrGtinMl = atributosItemMl.find(
        (a: any) => String(a?.id || "").trim().toUpperCase() === "GTIN"
      );
      const gtinAnuncio = String(attrGtinMl?.value_name || "").replace(/\D/g, "").trim();
      if (validarGtinGs1(gtinAnuncio)) {
        gtinSincronizado = gtinAnuncio;
        if (variacao_id) {
          await supabaseAdmin
            .from("variacoes_produto")
            .update({ codigo_barras: gtinAnuncio })
            .eq("id", variacao_id)
            .eq("loja_id", loja_id);
        }
        const { data: prodDbGtin } = await supabaseAdmin
          .from("produtos")
          .select("codigo_barras")
          .eq("id", produto_id)
          .eq("loja_id", loja_id)
          .maybeSingle();

        if (!variacao_id || (prodDbGtin?.codigo_barras || "").trim() !== gtinAnuncio) {
          await supabaseAdmin
            .from("produtos")
            .update({ codigo_barras: gtinAnuncio })
            .eq("id", produto_id)
            .eq("loja_id", loja_id);
        }
      }

      // Atualiza o estoque do anúncio no Mercado Livre imediatamente com o saldo local
      await fetch(`https://api.mercadolibre.com/items/${itemLimpo}`, {
        method: "PUT",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ available_quantity: estoqueAtual }),
      }).catch(async (e) => {
        console.error("[ml-estoque-sync] Falha ao atualizar estoque pós-vínculo:", e);
        await log.warn({
          lojaId: loja_id,
          contexto: "atualizar_estoque_pos_vinculo",
          codigoErro: "ML_ESTOQUE_SYNC_WARN",
          erro: e,
        });
      });

      return new Response(
        JSON.stringify({
          sucesso: true,
          mensagem: `Anúncio ${itemLimpo} vinculado com sucesso e estoque atualizado para ${estoqueAtual} unidades!`,
          permalink: permalinkFinal,
          gtin_sincronizado: gtinSincronizado,
          anuncio: novoVinculo || { ...dadosItem, permalink: permalinkFinal },
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // AÇÃO 3: CRIAR NOVO ANÚNCIO NO MERCADO LIVRE VIA GDM (create_listing)
    // =========================================================================
    if (action === "create_listing") {
      console.log("[ML-SYNC] Body recebido do frontend:", JSON.stringify(corpo, null, 2));

      const {
        payload_ml,
        produto_id,
        variacao_id,
        margem_sobrepreco,
        marca,
        modelo,
        gtin,
        sem_gtin,
        category_id,
        atributos_extras,
      } = corpo;

      if (!payload_ml || !produto_id) {
        return new Response(
          JSON.stringify({ error: "Parâmetros payload_ml e produto_id são obrigatórios." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { token, conta } = await obterAccessTokenValido(supabaseAdmin, loja_id);

      const [resProdDb, resVarDb] = await Promise.all([
        supabaseAdmin
          .from("produtos")
          .select("fotos_urls, codigo_barras")
          .eq("id", produto_id)
          .eq("loja_id", loja_id)
          .maybeSingle(),
        variacao_id
          ? supabaseAdmin
              .from("variacoes_produto")
              .select("codigo_barras")
              .eq("id", variacao_id)
              .eq("loja_id", loja_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);

      const { description: descricaoObj, title: tituloOriginal, family_name: familiaOriginal, ...restantePayload } = payload_ml;
      const descricaoPlainText = typeof descricaoObj?.plain_text === "string" ? descricaoObj.plain_text.trim() : "";

      const nomeFamiliaLimpo = sanitizarTextoMl(familiaOriginal || tituloOriginal || "Produto", 60);
      const tituloLimpo = sanitizarTextoMl(tituloOriginal || nomeFamiliaLimpo, 60);

      const gtinInformadoLimpo = typeof gtin === "string" ? gtin.replace(/\D/g, "").trim() : "";
      const semGtinFlag = sem_gtin === true;

      if (!semGtinFlag && gtinInformadoLimpo.length > 0 && !validarGtinGs1(gtinInformadoLimpo)) {
        return new Response(
          JSON.stringify({
            error: "O código de barras (EAN/GTIN) informado possui formato ou dígito verificador inválido. Confira os números na etiqueta do produto.",
            campos_faltantes: [],
            category_id: category_id || payload_ml?.category_id || null,
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      let atributosBase = aplicarAtributoGtinOuIsencao(
        garantirAtributosObrigatorios(
          Array.isArray(restantePayload.attributes) ? restantePayload.attributes : [],
          marca,
          modelo,
          Array.isArray(atributos_extras) ? atributos_extras : []
        ),
        {
          gtinInformado: gtinInformadoLimpo || null,
          semGtin: semGtinFlag,
          codigoBarrasBanco: resVarDb?.data?.codigo_barras || resProdDb?.data?.codigo_barras || null,
        }
      );

      // Remove qualquer entrada duplicada de GTIN/EMPTY_GTIN_REASON nas variações do payload, se existirem
      const gtinResolvido = atributosBase.find((a) => a.id === "GTIN")?.value_name || null;
      if (Array.isArray(restantePayload.variations)) {
        restantePayload.variations = restantePayload.variations.map((variacao: any) => {
          if (!variacao || !Array.isArray(variacao.attributes)) return variacao;
          return {
            ...variacao,
            attributes: aplicarAtributoGtinOuIsencao(variacao.attributes, {
              gtinInformado: gtinResolvido,
              semGtin: semGtinFlag || !gtinResolvido,
              codigoBarrasBanco: null,
            }),
          };
        });
      }

      // Bloqueio estrito do fallback para "Outros" (MLB3530 / MLB1953)
      const categoriaAlvo = await resolverCategoriaAlvoUnica(
        category_id || restantePayload.category_id,
        nomeFamiliaLimpo,
        token
      );

      if (!categoriaAlvo) {
        return new Response(
          JSON.stringify({
            error: "Não foi possível identificar a categoria oficial no Mercado Livre para este produto. Selecione uma categoria válida no modal antes de publicar.",
            campos_faltantes: [],
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Upload binário direto das fotos do produto (até 10) com espelhamento preventivo no Storage antes de criar o item no ML
      const picturesProcessadas = await prepararPicturesBinariasMl(
        resProdDb?.data?.fotos_urls,
        restantePayload.pictures,
        token,
        {
          supabaseAdmin,
          lojaId: loja_id,
          produtoId: produto_id,
          supabaseUrl,
        }
      );

      type ModoTituloMl = "only_family_name" | "only_title" | "both";
      const modosParaTentar: ModoTituloMl[] = ["only_family_name", "only_title", "both"];
      let respPostOk = false;
      let dadosCriado: any = null;
      let ultimoErroMl: any = null;
      let ultimoPayloadEnviado: Record<string, any> | null = null;
      let ultimoStatusHttpMl: number | null = null;

      for (let idxModo = 0; idxModo < modosParaTentar.length; idxModo++) {
        const modo = modosParaTentar[idxModo];
        let tentarNovamenteMesmoModoComGtin = false;
        let tentouRemoverEmptyGtin = false;

        do {
          tentarNovamenteMesmoModoComGtin = false;
          const payloadTentativa: Record<string, any> = {
            ...restantePayload,
            ...(picturesProcessadas.length > 0 ? { pictures: picturesProcessadas } : {}),
            category_id: categoriaAlvo,
            attributes: atributosBase,
          };

          if (modo === "only_family_name") {
            delete payloadTentativa.title;
            payloadTentativa.family_name = nomeFamiliaLimpo;
          } else if (modo === "only_title") {
            delete payloadTentativa.family_name;
            payloadTentativa.title = tituloLimpo;
          } else {
            payloadTentativa.title = tituloLimpo;
            payloadTentativa.family_name = nomeFamiliaLimpo;
          }

          ultimoPayloadEnviado = payloadTentativa;
          console.log(
            "[ML-SYNC] Payload final enviado para POST /items:",
            JSON.stringify(
              {
                modo,
                category_id: payloadTentativa.category_id,
                listing_type_id: payloadTentativa.listing_type_id,
                price: payloadTentativa.price,
                available_quantity: payloadTentativa.available_quantity,
                title: payloadTentativa.title,
                family_name: payloadTentativa.family_name,
                attributes: payloadTentativa.attributes,
              },
              null,
              2
            )
          );

          const respPost = await fetch("https://api.mercadolibre.com/items", {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${token}`,
              "Content-Type": "application/json",
              "Accept": "application/json",
            },
            body: JSON.stringify(payloadTentativa),
          });

          const jsonResp = await respPost.json().catch(() => ({}));
          ultimoStatusHttpMl = respPost.status;

          (respPost.ok ? console.log : console.error)(
            "[ML-SYNC] Resposta HTTP do Mercado Livre:",
            JSON.stringify(
              {
                status: respPost.status,
                ok: respPost.ok,
                modo,
                category_id: categoriaAlvo,
                message: jsonResp?.message ?? null,
                error: jsonResp?.error ?? null,
                cause: jsonResp?.cause ?? null,
                resposta_completa: jsonResp,
              },
              null,
              2
            )
          );

          if (respPost.ok) {
            respPostOk = true;
            dadosCriado = jsonResp;
            break;
          }

          ultimoErroMl = jsonResp;
          const textoErro = extrairTextoErroMl(jsonResp);
          console.warn(`[ml-estoque-sync] Tentativa (${categoriaAlvo} / ${modo}) falhou:`, textoErro);

          // Se a categoria exigir GTIN e ainda não enviamos GTIN nem EMPTY_GTIN_REASON, adiciona e repete
          const jaTemGtinOuMotivo = atributosBase.some((a) => a.id === "GTIN" || a.id === "EMPTY_GTIN_REASON");
          if (!jaTemGtinOuMotivo && /\bgtin\b|empty_gtin_reason|product_identifier/i.test(textoErro)) {
            atributosBase = [
              ...atributosBase,
              { id: "EMPTY_GTIN_REASON", value_id: "17055160" },
            ];
            tentarNovamenteMesmoModoComGtin = true;
            continue;
          }

          const temEmptyGtin = atributosBase.some((a) => a.id === "EMPTY_GTIN_REASON");
          if (
            !tentouRemoverEmptyGtin &&
            temEmptyGtin &&
            /empty_gtin_reason.*(not.*allowed|invalid|ignored)|invalid.*empty_gtin_reason/i.test(textoErro)
          ) {
            atributosBase = atributosBase.filter((a) => a.id !== "EMPTY_GTIN_REASON");
            tentouRemoverEmptyGtin = true;
            tentarNovamenteMesmoModoComGtin = true;
            continue;
          }

          const erroDeAtributoObrigatorio = /missing_required|attributes.*required|are required for category/i.test(textoErro);
          const erroRelacionadoTituloOuFamilia =
            /family_name|\btitle\b/i.test(textoErro) ||
            (/invalid_fields/i.test(textoErro) && !erroDeAtributoObrigatorio);

          if (!erroRelacionadoTituloOuFamilia) {
            // Não tenta outros modos de título nem faz fallback de categoria
            break;
          }

          if (modo === "only_family_name") {
            const rejeitouFamilyName = /family_name.*not.*allowed|not_allowed.*family_name|invalid.*family_name|cannot.*family_name/i.test(textoErro);
            if (rejeitouFamilyName && !/\btitle\b/i.test(textoErro)) {
              // Avança para only_title (idxModo = 0 -> próximo iteração será idxModo = 1)
            } else if (/family_name.*\btitle\b|\btitle\b.*family_name/i.test(textoErro)) {
              // Pula direto para both quando a categoria exige ambos
              idxModo = 1;
            }
          }
        } while (tentarNovamenteMesmoModoComGtin);

        if (respPostOk) {
          break;
        }

        const textoUltimoErro = extrairTextoErroMl(ultimoErroMl);
        const erroDeAtributoObrigatorio = /missing_required|attributes.*required|are required for category/i.test(textoUltimoErro);
        const erroRelacionadoTituloOuFamilia =
          /family_name|\btitle\b/i.test(textoUltimoErro) ||
          (/invalid_fields/i.test(textoUltimoErro) && !erroDeAtributoObrigatorio);

        if (!erroRelacionadoTituloOuFamilia) {
          break;
        }
      }

      if (!respPostOk || !dadosCriado) {
        console.error(
          `[ml-estoque-sync] Erro definitivo ao criar item no ML (${categoriaAlvo}):`,
          JSON.stringify(ultimoErroMl?.cause ?? ultimoErroMl, null, 2)
        );
        await log.error({
          lojaId: loja_id,
          contexto: "publicar_anuncio_ml",
          codigoErro: "ML_PUBLISH_ERROR",
          mensagem: `Erro ao publicar anúncio no ML (${categoriaAlvo}): ${ultimoErroMl?.cause?.[0]?.message || ultimoErroMl?.message || "Erro desconhecido"}`,
          erro: ultimoErroMl,
        });
        const detalhe = ultimoErroMl?.cause?.[0]?.message || ultimoErroMl?.message || "Erro desconhecido na API do Mercado Livre.";

        let camposFaltantes: string[] = [];
        let causasLegiveis: string[] = [];
        try {
          const infoCat = await consultarDetalhesEAtributosCategoria(categoriaAlvo, token);
          camposFaltantes = extrairCamposFaltantesMl(ultimoErroMl, infoCat.mapa_nomes_atributos, categoriaAlvo);
          causasLegiveis = extrairCausasLegiveisMl(ultimoErroMl, infoCat.mapa_nomes_atributos, categoriaAlvo);
        } catch {
          camposFaltantes = extrairCamposFaltantesMl(ultimoErroMl, {}, categoriaAlvo);
          causasLegiveis = extrairCausasLegiveisMl(ultimoErroMl, {}, categoriaAlvo);
        }

        const causasErroNaoWarning = Array.isArray(ultimoErroMl?.cause)
          ? ultimoErroMl.cause.filter((c: any) => String(c?.type || "").toLowerCase() !== "warning")
          : [];
        const erroGtinFormatoInvalido = causasErroNaoWarning.some((c: any) => {
          const msg = `${c?.code || ""} ${c?.message || ""} ${Array.isArray(c?.references) ? c.references.join(" ") : ""}`;
          return (
            /\b(gtin|product_identifier)\b/i.test(msg) &&
            /invalid\s*format|invalid_format|invalid\s*value|invalid_gtin|check\s*digit|formato/i.test(msg)
          );
        });

        const semGtinEnviado = !atributosBase.some((a) => a.id === "GTIN");
        const apenasFaltaGtin =
          camposFaltantes.length === 1 &&
          camposFaltantes[0] === "Código universal de produto (EAN/GTIN)";

        const erroAmigavel = erroGtinFormatoInvalido
          ? "O código de barras (EAN/GTIN) informado possui formato ou dígito verificador inválido. Confira os números na etiqueta do produto."
          : apenasFaltaGtin && semGtinEnviado
          ? `A categoria selecionada (${categoriaAlvo}) exige um Código universal de produto (EAN/GTIN) válido de 8 a 14 dígitos. Desmarque a opção 'Não possui código de barras (GTIN)' no modal e informe o código EAN do produto.`
          : camposFaltantes.length > 0
          ? `Não foi possível publicar na categoria selecionada (${categoriaAlvo}) porque faltam campos obrigatórios: ${camposFaltantes.join(", ")}.`
          : `Não foi possível publicar no Mercado Livre (${categoriaAlvo}): ${causasLegiveis.join(" • ") || detalhe}`;

        return new Response(
          JSON.stringify({
            error: erroAmigavel,
            campos_faltantes: erroGtinFormatoInvalido ? [] : camposFaltantes,
            causas_legiveis: causasLegiveis,
            category_id: categoriaAlvo,
            detail_raw: detalhe,
            ml_cause: ultimoErroMl?.cause || null,
            debug_ml: {
              status_http_ml: ultimoStatusHttpMl,
              category_id: categoriaAlvo,
              atributos_enviados: ultimoPayloadEnviado?.attributes ?? atributosBase,
              resposta_bruta_ml: ultimoErroMl ?? null,
            },
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Enriquece produtos.codigo_barras e variacoes_produto.codigo_barras quando GTIN válido foi enviado e !sem_gtin
      const gtinFinalEnviado = String(
        atributosBase.find((a) => a.id === "GTIN")?.value_name || ""
      )
        .replace(/\D/g, "")
        .trim();
      const gtinValidoParaSync = !semGtinFlag && validarGtinGs1(gtinFinalEnviado);

      if (gtinValidoParaSync) {
        if (variacao_id) {
          await supabaseAdmin
            .from("variacoes_produto")
            .update({ codigo_barras: gtinFinalEnviado })
            .eq("id", variacao_id)
            .eq("loja_id", loja_id);
        }
        const codigoBarrasAtualProduto = (resProdDb?.data?.codigo_barras || "").trim();
        if (!variacao_id || codigoBarrasAtualProduto !== gtinFinalEnviado) {
          await supabaseAdmin
            .from("produtos")
            .update({ codigo_barras: gtinFinalEnviado })
            .eq("id", produto_id)
            .eq("loja_id", loja_id);
        }
      }

      // Envia descrição separadamente (recomendado no modelo User Products)
      if (descricaoPlainText && dadosCriado.id) {
        await fetch(`https://api.mercadolibre.com/items/${dadosCriado.id}/description`, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json",
            "Accept": "application/json",
          },
          body: JSON.stringify({ plain_text: descricaoPlainText }),
        }).catch((errDesc) => {
          console.warn("[ml-estoque-sync] Aviso ao publicar descrição do anúncio:", errDesc);
        });
      }

      const permalinkFinal =
        typeof dadosCriado.permalink === "string" && dadosCriado.permalink.trim()
          ? dadosCriado.permalink.trim()
          : gerarPermalinkFallbackMl(dadosCriado.id);

      // Grava o novo anúncio na tabela public.marketplace_anuncios
      await supabaseAdmin
        .from("marketplace_anuncios")
        .insert({
          loja_id: loja_id,
          conta_id: conta.id,
          produto_id: produto_id,
          variacao_id: variacao_id || null,
          ml_item_id: dadosCriado.id,
          ml_category_id: dadosCriado.category_id,
          ml_listing_type_id: dadosCriado.listing_type_id,
          titulo_anuncio: dadosCriado.title || dadosCriado.family_name || nomeFamiliaLimpo,
          preco_anuncio: dadosCriado.price,
          margem_sobrepreco_percentual: Number(margem_sobrepreco || 0),
          estoque_ultimo_enviado: dadosCriado.available_quantity || 0,
          status_anuncio: dadosCriado.status || "active",
          permalink: permalinkFinal,
          sincronizacao_ativa: true,
          ultima_sincronizacao_estoque_em: new Date().toISOString(),
        });

      return new Response(
        JSON.stringify({
          sucesso: true,
          mensagem: `Anúncio ${dadosCriado.id} publicado com sucesso no Mercado Livre!`,
          permalink: permalinkFinal,
          gtin_sincronizado: gtinValidoParaSync ? gtinFinalEnviado : null,
          item: { ...dadosCriado, permalink: permalinkFinal },
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // AÇÃO 4: RECONCILIAR STATUS E EXCLUSÕES DOS ANÚNCIOS VINCULADOS
    // =========================================================================
    if (action === "sync_listings_status") {
      const { data: vinculos, error: erroVinculos } = await supabaseAdmin
        .from("marketplace_anuncios")
        .select("id, ml_item_id, status_anuncio, permalink, preco_anuncio")
        .eq("loja_id", loja_id);

      if (erroVinculos) {
        throw new Error(`Erro ao consultar vínculos do Mercado Livre: ${erroVinculos.message}`);
      }

      const listaVinculos = Array.isArray(vinculos) ? vinculos : [];
      if (listaVinculos.length === 0) {
        return new Response(
          JSON.stringify({
            sucesso: true,
            total_verificados: 0,
            removidos: 0,
            atualizados: 0,
            ids_removidos: [],
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { token } = await obterAccessTokenValido(supabaseAdmin, loja_id);

      const idsUnicos = Array.from(
        new Set(
          listaVinculos
            .map((v: any) => String(v.ml_item_id || "").trim().toUpperCase())
            .filter((id: string) => /^[A-Z]{3}\d+$/.test(id))
        )
      );

      let removidos = 0;
      let atualizados = 0;
      const idsRemovidos: string[] = [];

      const processarStatusItem = async (
        itemId: string,
        code: number,
        body: Record<string, any> | null | undefined
      ) => {
        const subStatuses = Array.isArray(body?.sub_status)
          ? body.sub_status.map((s: any) => String(s || "").toLowerCase())
          : [];
        const statusItem = String(body?.status || "").trim().toLowerCase();
        const foiExcluidoOuEncerrado =
          code === 404 ||
          (code === 200 && (statusItem === "closed" || subStatuses.includes("deleted")));

        if (foiExcluidoOuEncerrado) {
          const { error: erroDelete } = await supabaseAdmin
            .from("marketplace_anuncios")
            .delete()
            .eq("loja_id", loja_id)
            .eq("ml_item_id", itemId);

          if (!erroDelete) {
            removidos++;
            idsRemovidos.push(itemId);
          }
          return;
        }

        if (code === 200 && ["active", "paused", "under_review"].includes(statusItem)) {
          const registrosLocais = listaVinculos.filter(
            (v: any) => String(v.ml_item_id || "").trim().toUpperCase() === itemId
          );
          const permalinkNovo =
            typeof body?.permalink === "string" && body.permalink.trim()
              ? body.permalink.trim()
              : null;
          const precoNovo =
            typeof body?.price === "number" && Number.isFinite(body.price) && body.price > 0
              ? body.price
              : null;

          const houveMudanca = registrosLocais.some((r: any) => {
            const mudouStatus = String(r.status_anuncio || "").toLowerCase() !== statusItem;
            const mudouPermalink = Boolean(permalinkNovo && r.permalink !== permalinkNovo);
            const mudouPreco = Boolean(
              precoNovo !== null && Number(r.preco_anuncio || 0) !== precoNovo
            );
            return mudouStatus || mudouPermalink || mudouPreco;
          });

          if (houveMudanca) {
            const payloadUpdate: Record<string, any> = {
              status_anuncio: statusItem,
              ultima_sincronizacao_estoque_em: new Date().toISOString(),
            };
            if (permalinkNovo) payloadUpdate.permalink = permalinkNovo;
            if (precoNovo !== null) payloadUpdate.preco_anuncio = precoNovo;

            const { error: erroUpd } = await supabaseAdmin
              .from("marketplace_anuncios")
              .update(payloadUpdate)
              .eq("loja_id", loja_id)
              .eq("ml_item_id", itemId);

            if (!erroUpd) {
              atualizados++;
            }
          }
        }
      };

      const consultarItemIndividualMl = async (itemId: string) => {
        const respInd = await fetch(
          `https://api.mercadolibre.com/items/${itemId}?attributes=id,status,sub_status,permalink,price`,
          {
            headers: {
              "Authorization": `Bearer ${token}`,
              "Accept": "application/json",
            },
          }
        );

        const bodyInd = await respInd.json().catch(() => ({}));
        await processarStatusItem(itemId, respInd.status, bodyInd);
      };

      // Endpoint multiget oficial do Mercado Livre suporta até 20 IDs por chamada
      for (let i = 0; i < idsUnicos.length; i += 20) {
        const lote = idsUnicos.slice(i, i + 20);
        const urlMultiget = `https://api.mercadolibre.com/items?ids=${encodeURIComponent(lote.join(","))}&attributes=id,status,sub_status,permalink,price`;

        const respBatch = await fetch(urlMultiget, {
          headers: {
            "Authorization": `Bearer ${token}`,
            "Accept": "application/json",
          },
        });

        if (respBatch.status === 403 || !respBatch.ok) {
          console.warn(`[ml-estoque-sync] Multiget de status retornou HTTP ${respBatch.status}; ativando fallback individual para ${lote.length} item(ns).`);
          for (const itemIdLote of lote) {
            await consultarItemIndividualMl(itemIdLote).catch((eInd) =>
              console.warn(`[ml-estoque-sync] Falha na consulta individual de ${itemIdLote}:`, eInd)
            );
          }
          continue;
        }

        const resultados = await respBatch.json().catch(() => []);
        if (!Array.isArray(resultados)) {
          for (const itemIdLote of lote) {
            await consultarItemIndividualMl(itemIdLote).catch((eInd) =>
              console.warn(`[ml-estoque-sync] Falha na consulta individual de ${itemIdLote}:`, eInd)
            );
          }
          continue;
        }

        for (let idx = 0; idx < resultados.length; idx++) {
          const entrada = resultados[idx];
          const code = Number(entrada?.code || 0);
          const body = entrada?.body || {};
          const itemId = String(body?.id || lote[idx] || "").trim().toUpperCase();
          if (!itemId) continue;

          if (code === 403) {
            await consultarItemIndividualMl(itemId).catch((eInd) =>
              console.warn(`[ml-estoque-sync] Fallback individual 403 falhou para ${itemId}:`, eInd)
            );
            continue;
          }

          await processarStatusItem(itemId, code, body);
        }
      }

      return new Response(
        JSON.stringify({
          sucesso: true,
          total_verificados: idsUnicos.length,
          removidos,
          atualizados,
          ids_removidos: idsRemovidos,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: `Ação '${action}' não reconhecida.` }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Erro interno ao sincronizar com o Mercado Livre.";
    console.error("[ml-estoque-sync] Exceção:", msg);
    const statusCode = error instanceof MercadoLivreError ? error.statusCode : 500;
    await log.fatal({
      lojaId: lojaIdCapturado,
      contexto: "excecao_ml_estoque_sync",
      codigoErro: error instanceof MercadoLivreError ? `ML_HTTP_${error.statusCode}` : "ML_SYNC_FATAL",
      mensagem: "Exceção não tratada na sincronização de estoque/anúncios Mercado Livre.",
      erro: error,
    });
    return new Response(
      JSON.stringify({ error: msg }),
      { status: statusCode, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
