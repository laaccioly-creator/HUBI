// Supabase Edge Function: fiscal-salvar-senha-certificado
// Endpoint autenticado (verify_jwt: true) para salvar/migrar lojas.certificado_senha_criptografada
// usando AES-256-GCM com a secret FISCAL_CERT_CRYPTO_KEY.
// Deploy: npx supabase functions deploy fiscal-salvar-senha-certificado --project-ref eylpiwynsbnmcacmwiqg

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  criptografarSenhaCertificado,
  senhaCertificadoEstaCriptografada,
} from "../_shared/fiscalCertCrypto.ts";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface PayloadSalvarSenha {
  loja_id?: string;
  senha_certificado?: string;
  acao?: "salvar" | "migrar_existente";
}

function jsonResposta(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResposta(405, { error: "Método não permitido." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceKey);
  const log = criarLoggerEdge(
    supabaseAdmin,
    "fiscal-salvar-senha-certificado",
    "/functions/v1/fiscal-salvar-senha-certificado"
  );

  let lojaIdLog: string | null = null;

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return jsonResposta(401, { error: "Autenticação obrigatória." });
    }

    const authClient = createClient<any>(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await authClient.auth.getUser();
    if (userErr || !userData?.user) {
      return jsonResposta(401, { error: "Sessão inválida ou expirada." });
    }

    const body = (await req.json().catch(() => ({}))) as PayloadSalvarSenha;
    const lojaId = String(body.loja_id || "").trim();
    const acao = body.acao === "migrar_existente" ? "migrar_existente" : "salvar";

    if (!lojaId) {
      return jsonResposta(400, { error: "Identificador da loja obrigatório." });
    }
    lojaIdLog = lojaId;

    // Validação multi-tenant RLS usando o token do usuário autenticado
    const { data: pertenceLoja, error: errPerm } = await authClient.rpc(
      "usuario_pertence_loja",
      { p_loja_id: lojaId }
    );
    if (errPerm || pertenceLoja !== true) {
      return jsonResposta(403, { error: "Sem permissão para alterar configurações fiscais desta loja." });
    }

    if (acao === "migrar_existente") {
      const { data: lojaDb, error: errBusca } = await supabaseAdmin
        .from("lojas")
        .select("certificado_senha_criptografada")
        .eq("id", lojaId)
        .maybeSingle();

      if (errBusca || !lojaDb) {
        return jsonResposta(404, { error: "Loja não encontrada." });
      }

      const valorAtual = String(lojaDb.certificado_senha_criptografada || "").trim();
      if (!valorAtual) {
        return jsonResposta(200, {
          sucesso: true,
          criptografada: false,
          migrada: false,
          motivo: "sem_senha_cadastrada",
        });
      }

      if (senhaCertificadoEstaCriptografada(valorAtual)) {
        return jsonResposta(200, {
          sucesso: true,
          criptografada: true,
          migrada: false,
          motivo: "ja_criptografada",
        });
      }

      const valorCifrado = await criptografarSenhaCertificado(valorAtual);
      const { error: errUpd } = await supabaseAdmin
        .from("lojas")
        .update({
          certificado_senha_criptografada: valorCifrado,
          atualizado_em: new Date().toISOString(),
        })
        .eq("id", lojaId);

      if (errUpd) {
        await log.error({
          lojaId,
          contexto: "migrar_senha_certificado",
          codigoErro: errUpd.code || "UPDATE_ERROR",
          erro: errUpd,
        });
        return jsonResposta(500, { error: "Não foi possível atualizar a senha criptografada." });
      }

      await log.info({
        lojaId,
        contexto: "migrar_senha_certificado",
        mensagem: "Senha legada do certificado A1 migrada para AES-256-GCM com sucesso.",
      });

      return jsonResposta(200, {
        sucesso: true,
        criptografada: true,
        migrada: true,
      });
    }

    // Fluxo padrão: salvar nova senha enviada pelo lojista
    const senhaNova = String(body.senha_certificado || "").trim();
    if (!senhaNova) {
      return jsonResposta(400, { error: "Informe a senha do certificado A1." });
    }

    const valorCifrado = await criptografarSenhaCertificado(senhaNova);
    const { error: errUpd } = await supabaseAdmin
      .from("lojas")
      .update({
        certificado_senha_criptografada: valorCifrado,
        atualizado_em: new Date().toISOString(),
      })
      .eq("id", lojaId);

    if (errUpd) {
      await log.error({
        lojaId,
        contexto: "salvar_senha_certificado",
        codigoErro: errUpd.code || "UPDATE_ERROR",
        erro: errUpd,
      });
      return jsonResposta(500, { error: "Não foi possível salvar a senha do certificado com segurança." });
    }

    return jsonResposta(200, {
      sucesso: true,
      criptografada: true,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erro ao processar senha do certificado.";
    await log.error({
      lojaId: lojaIdLog,
      contexto: "excecao_salvar_senha_certificado",
      codigoErro: "CERT_CRYPTO_ERROR",
      mensagem: "Falha ao criptografar/salvar senha do certificado A1.",
      erro: err,
    });
    const ehFaltaSecret = msg.includes("FISCAL_CERT_CRYPTO_KEY");
    return jsonResposta(500, {
      error: ehFaltaSecret
        ? "Chave de criptografia fiscal (FISCAL_CERT_CRYPTO_KEY) ainda não configurada no servidor."
        : "Erro interno ao proteger a senha do certificado A1.",
    });
  }
});
