// Supabase Edge Function: manifest-loja
// Endpoint público para servir Manifesto PWA dinâmico white-label por loja
// Deploy: npx supabase functions deploy manifest-loja --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function normalizarBaseUrl(valor?: string | null): string | null {
  const limpo = String(valor || "").trim().replace(/\/+$/, "");
  if (!limpo) return null;
  if (/^https?:\/\/[^/\s]+/i.test(limpo)) {
    return limpo;
  }
  return null;
}

function gerarShortName(nome: string): string {
  const limpo = nome.trim();
  if (!limpo) return "Catálogo";
  if (limpo.length <= 15) return limpo;
  const trecho = limpo.slice(0, 15);
  const ultimoEspaco = trecho.lastIndexOf(" ");
  if (ultimoEspaco >= 4) {
    return trecho.slice(0, ultimoEspaco).trim();
  }
  return limpo.slice(0, 12).trim();
}

function inferirMimeIcone(url: string): string {
  const semQuery = url.split("?")[0].split("#")[0].toLowerCase();
  if (semQuery.endsWith(".webp")) return "image/webp";
  if (semQuery.endsWith(".jpg") || semQuery.endsWith(".jpeg")) return "image/jpeg";
  if (semQuery.endsWith(".svg")) return "image/svg+xml";
  return "image/png";
}

function resolverUrlLogo(urlLogo: string, baseUrl: string): string {
  const limpo = urlLogo.trim();
  if (/^https?:\/\//i.test(limpo)) return limpo;
  if (limpo.startsWith("//")) return `https:${limpo}`;
  if (limpo.startsWith("/")) return `${baseUrl}${limpo}`;
  return `${baseUrl}/${limpo}`;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "manifest-loja", "/functions/v1/manifest-loja");

  try {
    const url = new URL(req.url);
    const slug = (url.searchParams.get("slug") || "").trim();

    if (!slug) {
      return new Response(
        JSON.stringify({ erro: "Parâmetro slug da loja não informado." }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
        }
      );
    }

    const [{ data: loja, error: erroLoja }, { data: configPlat }] = await Promise.all([
      supabaseAdmin
        .from("lojas")
        .select("nome_fantasia, cor_primaria, url_logo, slug_catalogo")
        .eq("slug_catalogo", slug)
        .eq("aceita_pedidos_online", true)
        .maybeSingle(),
      supabaseAdmin
        .from("configuracoes_plataforma")
        .select("url_publica_sistema")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    if (erroLoja || !loja) {
      return new Response(
        JSON.stringify({ erro: "Catálogo da loja não encontrado ou indisponível." }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
        }
      );
    }

    const baseUrl =
      normalizarBaseUrl(configPlat?.url_publica_sistema) ||
      normalizarBaseUrl(req.headers.get("origin")) ||
      normalizarBaseUrl(Deno.env.get("APP_URL") || Deno.env.get("VITE_APP_URL")) ||
      "";

    const slugCatalogo = String(loja.slug_catalogo || slug).trim();
    const nomeFantasia = String(loja.nome_fantasia || "Catálogo Online").trim();
    const shortName = gerarShortName(nomeFantasia);
    const corPrimaria = String(loja.cor_primaria || "").trim() || "#10B981";
    const catalogUrl = `${baseUrl}/catalog/${encodeURIComponent(slugCatalogo)}`;

    const urlLogoBruta = String(loja.url_logo || "").trim();
    const icons = urlLogoBruta
      ? (() => {
          const srcLogo = resolverUrlLogo(urlLogoBruta, baseUrl);
          const mimeLogo = inferirMimeIcone(srcLogo);
          return [
            { src: srcLogo, sizes: "192x192", type: mimeLogo, purpose: "any maskable" },
            { src: srcLogo, sizes: "512x512", type: mimeLogo, purpose: "any maskable" },
          ];
        })()
      : [
          {
            src: `${baseUrl}/pwa-192x192.png`,
            sizes: "192x192",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: `${baseUrl}/pwa-512x512.png`,
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ];

    const manifest = {
      id: `/catalog/${encodeURIComponent(slugCatalogo)}`,
      name: nomeFantasia,
      short_name: shortName,
      start_url: catalogUrl,
      scope: catalogUrl,
      display: "standalone",
      background_color: "#ffffff",
      theme_color: corPrimaria,
      icons,
    };

    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (err) {
    console.error("[manifest-loja] Erro ao gerar manifesto:", err);
    await log.fatal({
      contexto: "excecao_manifest_loja",
      codigoErro: "MANIFEST_FATAL",
      mensagem: "Exceção não tratada ao gerar manifesto PWA da loja.",
      erro: err,
    });
    return new Response(
      JSON.stringify({ erro: "Não foi possível gerar o manifesto da loja." }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
      }
    );
  }
});
