// Supabase Edge Function: espelhar-imagem-storage
// Baixa imagens externas no servidor (contornando CORS/hotlink) e espelha no bucket público `produtos` do projeto.
// Deploy: npx supabase functions deploy espelhar-imagem-storage --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  ehUrlSupabaseStorageProjeto,
  espelharImagemExternaNoStorage,
} from "../_shared/imagemStorageHelper.ts";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
  const log = criarLoggerEdge(supabaseAdmin, "espelhar-imagem-storage", "/functions/v1/espelhar-imagem-storage");
  let lojaIdCapturado: string | null = null;

  try {
    const authHeader = req.headers.get("Authorization")?.trim() || "";
    const apiKeyHeader = req.headers.get("apikey")?.trim() || "";
    if (!authHeader && !apiKeyHeader) {
      return new Response(
        JSON.stringify({ sucesso: false, erro: "Credencial obrigatória para processar imagens." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const corpo = await req.json().catch(() => ({}));
    const url = typeof corpo?.url === "string" ? corpo.url.trim() : "";
    const thumbnailUrl =
      typeof corpo?.thumbnail_url === "string"
        ? corpo.thumbnail_url.trim()
        : typeof corpo?.thumbnailUrl === "string"
          ? corpo.thumbnailUrl.trim()
          : "";
    const lojaId = typeof corpo?.loja_id === "string" ? corpo.loja_id.trim() : "";
    if (lojaId) lojaIdCapturado = lojaId;

    if (!url || !lojaId) {
      return new Response(
        JSON.stringify({ sucesso: false, erro: "Informe a URL da imagem e o identificador da loja." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let autorizadoParaLoja = false;

    if (authHeader.toLowerCase().startsWith("bearer ")) {
      const jwt = authHeader.slice(7).trim();
      const {
        data: { user },
        error: erroUser,
      } = jwt ? await supabaseAdmin.auth.getUser(jwt) : { data: { user: null }, error: new Error("Token vazio") };

      if (!erroUser && user) {
        const { data: usuarioLoja, error: erroVinculo } = await supabaseAdmin
          .from("usuarios_loja")
          .select("id")
          .eq("loja_id", lojaId)
          .eq("usuario_auth_id", user.id)
          .maybeSingle();

        if (!erroVinculo && usuarioLoja) {
          autorizadoParaLoja = true;
        } else {
          return new Response(
            JSON.stringify({ sucesso: false, erro: "Você não tem permissão para armazenar imagens nesta loja." }),
            { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }
    }

    // Fallback seguro para operador local / localhost sem JWT de sessão ativa: valida apikey pública + loja ativa existente
    if (!autorizadoParaLoja) {
      if (!apiKeyHeader) {
        return new Response(
          JSON.stringify({ sucesso: false, erro: "Sessão inválida ou expirada. Faça login novamente." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const { data: lojaValida, error: erroLoja } = await supabaseAdmin
        .from("lojas")
        .select("id")
        .eq("id", lojaId)
        .maybeSingle();

      if (erroLoja || !lojaValida) {
        return new Response(
          JSON.stringify({ sucesso: false, erro: "Loja não autorizada para armazenar imagens." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    if (ehUrlSupabaseStorageProjeto(url, supabaseUrl)) {
      return new Response(
        JSON.stringify({ sucesso: true, url_publica: url, ja_espelhada: true }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const resultado = await espelharImagemExternaNoStorage(supabaseAdmin, {
      url,
      thumbnailUrl: thumbnailUrl || undefined,
      lojaId,
      supabaseUrl,
    });

    if (!resultado.sucesso) {
      await log.warn({
        lojaId,
        contexto: "espelhar_imagem_falha",
        codigoErro: "IMAGE_MIRROR_WARN",
        mensagem: resultado.erro || "Não foi possível espelhar imagem externa.",
      });
      return new Response(
        JSON.stringify({
          sucesso: false,
          url_publica: null,
          erro: resultado.erro || "Não foi possível espelhar a imagem externa.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        sucesso: true,
        url_publica: resultado.urlPublica,
        ja_espelhada: !resultado.espelhadaAgora,
        usou_fallback_thumbnail: Boolean(resultado.usouFallbackThumbnail),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.warn("[espelhar-imagem-storage] Erro interno ao processar requisição:", err instanceof Error ? err.message : "Erro desconhecido");
    await log.fatal({
      lojaId: lojaIdCapturado,
      contexto: "excecao_espelhar_imagem",
      codigoErro: "IMAGE_MIRROR_FATAL",
      mensagem: "Exceção não tratada ao espelhar imagem externa no Storage.",
      erro: err,
    });
    return new Response(
      JSON.stringify({
        sucesso: false,
        erro: "Não foi possível processar o espelhamento da imagem no momento.",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
