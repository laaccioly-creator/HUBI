// Supabase Edge Function: fiscal-baixar-documento
// Proxy autenticado para download seguro de DANFE (PDF) e XML da iNotaFiscal sem expor a chave da API no navegador.
// Deploy: npx supabase functions deploy fiscal-baixar-documento

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { registrarLogEdge } from "../_shared/sistemaLogs.ts";
import { obterConfigFiscalPlataforma } from "../_shared/fiscalProviderConfig.ts";
import { sanitizarObjetoFiscalParaLog } from "../_shared/fiscalErrorFormatter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "Content-Disposition, Content-Type",
};

interface BaixarDocumentoRequest {
  documento_id?: string;
  tipo?: "danfe" | "xml" | string;
}

function urlEhPermitidaProvedor(targetUrlStr: string, apiBaseUrl: string): boolean {
  try {
    const target = new URL(targetUrlStr);
    if (target.protocol !== "https:") return false;
    const base = new URL(apiBaseUrl);
    return (
      target.origin === base.origin ||
      target.hostname === "api.inotafiscal.com.br"
    );
  } catch {
    return false;
  }
}

async function registrarLogErroDownload(
  supabaseAdmin: SupabaseClient<any>,
  params: {
    lojaId?: string | null;
    usuarioId?: string | null;
    nivel?: "ERROR" | "WARN" | "FATAL" | "INFO";
    codigoErro?: string | null;
    mensagem: string;
    detalhe?: Record<string, unknown>;
    erro?: unknown;
  }
): Promise<void> {
  const stackJs = params.erro instanceof Error && params.erro.stack ? params.erro.stack : "";
  const detalheJson = params.detalhe
    ? JSON.stringify(sanitizarObjetoFiscalParaLog(params.detalhe))
    : "";
  const stackCombinado = [stackJs, detalheJson].filter(Boolean).join("\n---\n") || null;

  await registrarLogEdge(supabaseAdmin, {
    lojaId: params.lojaId,
    usuarioId: params.usuarioId,
    nivel: params.nivel || "ERROR",
    origem: "fiscal-baixar-documento",
    contexto: "proxy_download_documento_fiscal",
    codigoErro: params.codigoErro,
    rotaUrl: "/functions/v1/fiscal-baixar-documento",
    mensagem: params.mensagem,
    erro: params.erro,
    stackTrace: stackCombinado,
  });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Método não permitido." }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  let supabaseAdminRef: SupabaseClient<any> | null = null;
  let lojaIdLog: string | null = null;
  let usuarioIdLog: string | null = null;

  try {
    const body = (await req.json().catch(() => ({}))) as BaixarDocumentoRequest;
    const documentoId = String(body.documento_id || "").trim();
    const tipo = String(body.tipo || "").trim().toLowerCase();

    if (!documentoId || (tipo !== "danfe" && tipo !== "xml")) {
      return new Response(
        JSON.stringify({
          error: "Informe o identificador do documento fiscal e o tipo (danfe ou xml).",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const authHeader = req.headers.get("Authorization") || "";

    const supabaseUser = createClient<any>(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
    supabaseAdminRef = supabaseAdmin;

    const { data: userData, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(
        JSON.stringify({ error: "Sessão expirada. Faça login novamente." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: doc, error: docErr } = await supabaseAdmin
      .from("documentos_fiscais")
      .select("id, loja_id, tipo_documento, ambiente, numero, serie, chave_acesso, danfe_pdf_url, xml_url")
      .eq("id", documentoId)
      .maybeSingle();

    if (docErr || !doc) {
      return new Response(
        JSON.stringify({ error: "Documento fiscal não encontrado." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    lojaIdLog = doc.loja_id;

    // Isolamento multi-tenant: garante via RLS do usuário que ele pertence à loja do documento
    const { data: usuarioVinculo } = await supabaseUser
      .from("usuarios_loja")
      .select("id")
      .eq("loja_id", doc.loja_id)
      .limit(1)
      .maybeSingle();

    if (!usuarioVinculo?.id) {
      return new Response(
        JSON.stringify({ error: "Usuário sem permissão para acessar documentos desta loja." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    usuarioIdLog = usuarioVinculo.id;

    const targetUrl =
      tipo === "danfe"
        ? String(doc.danfe_pdf_url || "").trim()
        : String(doc.xml_url || "").trim();

    if (!targetUrl) {
      return new Response(
        JSON.stringify({
          error:
            tipo === "danfe"
              ? "O PDF oficial da DANFE ainda não está disponível para esta nota."
              : "O arquivo XML ainda não está disponível para esta nota.",
        }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const configFiscal = await obterConfigFiscalPlataforma(supabaseAdmin);

    if (!configFiscal.apiKey) {
      return new Response(
        JSON.stringify({
          error: "Não foi possível baixar o documento fiscal no momento. Tente novamente em instantes.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!urlEhPermitidaProvedor(targetUrl, configFiscal.apiBaseUrl)) {
      await registrarLogErroDownload(supabaseAdmin, {
        lojaId: doc.loja_id,
        usuarioId: usuarioVinculo.id,
        codigoErro: "URL_NAO_PERMITIDA",
        mensagem: `URL de documento fiscal fora do domínio permitido (doc=${doc.id}, tipo=${tipo}).`,
        detalhe: { documento_id: doc.id, tipo },
      });
      return new Response(
        JSON.stringify({
          error: "Não foi possível baixar o documento fiscal no momento. Tente novamente em instantes.",
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const upstreamResp = await fetch(targetUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${configFiscal.apiKey}`,
        Accept: tipo === "danfe" ? "application/pdf" : "application/xml, text/xml",
      },
      signal: AbortSignal.timeout(25000),
    });

    if (!upstreamResp.ok) {
      const rawErrText = await upstreamResp.text().catch(() => "");
      let parsedErr: unknown = rawErrText ? { raw_body: rawErrText.slice(0, 1000) } : {};
      if (rawErrText) {
        try {
          parsedErr = JSON.parse(rawErrText);
        } catch {
          // Mantém raw_body
        }
      }
      const respostaSanitizada = sanitizarObjetoFiscalParaLog(parsedErr);

      console.error(
        "[fiscal-baixar-documento] Falha ao baixar no provedor:",
        JSON.stringify({
          origem: "fiscal-baixar-documento",
          http_status: upstreamResp.status,
          documento_id: doc.id,
          loja_id: doc.loja_id,
          tipo,
          resposta_sanitizada: respostaSanitizada,
        })
      );

      await registrarLogErroDownload(supabaseAdmin, {
        lojaId: doc.loja_id,
        usuarioId: usuarioVinculo.id,
        codigoErro: `HTTP_${upstreamResp.status}`,
        mensagem: `Falha ao baixar ${tipo.toUpperCase()} do documento ${doc.id} (HTTP ${upstreamResp.status}).`,
        detalhe: {
          http_status: upstreamResp.status,
          documento_id: doc.id,
          tipo,
          resposta: respostaSanitizada,
        },
      });

      return new Response(
        JSON.stringify({
          error: "Não foi possível baixar o documento fiscal no momento. Tente novamente em instantes.",
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const bytes = await upstreamResp.arrayBuffer();
    const prefixo = String(doc.tipo_documento || "nfe").toLowerCase();
    const identificadorArquivo = String(doc.chave_acesso || doc.numero || doc.id).replace(
      /[^a-zA-Z0-9_-]/g,
      ""
    );
    const extensao = tipo === "danfe" ? "pdf" : "xml";
    const nomeArquivo = `${prefixo}-${identificadorArquivo}.${extensao}`;

    return new Response(bytes, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type":
          tipo === "danfe" ? "application/pdf" : "application/xml; charset=utf-8",
        "Content-Disposition": `inline; filename="${nomeArquivo}"`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    console.error(
      "[fiscal-baixar-documento] Erro interno:",
      err instanceof Error ? err.message : "Erro"
    );
    if (supabaseAdminRef) {
      await registrarLogErroDownload(supabaseAdminRef, {
        lojaId: lojaIdLog,
        usuarioId: usuarioIdLog,
        nivel: "FATAL",
        codigoErro: "INTERNAL_ERR",
        mensagem: `Erro interno ao baixar documento fiscal: ${
          err instanceof Error ? err.message : "Erro desconhecido"
        }`,
        erro: err,
      });
    }
    return new Response(
      JSON.stringify({
        error: "Não foi possível baixar o documento fiscal no momento. Tente novamente em instantes.",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
