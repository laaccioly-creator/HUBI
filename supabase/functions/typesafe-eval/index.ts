// Supabase Edge Function: typesafe-eval
// Proxy seguro para a API System One (Jev) da TypeSafe AI
// Deploy: npx supabase functions deploy typesafe-eval --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { criarLoggerEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface QuestionPayload {
  type: "choice" | "score" | "noul";
  instructions: string | Record<string, unknown> | Array<unknown>;
  criteria?: Record<string, unknown> | Array<unknown>;
}

interface RequestBody {
  state: string | Record<string, unknown> | Array<unknown>;
  questions: Record<string, QuestionPayload>;
  model?: string;
}

serve(async (req: Request) => {
  // Tratamento de preflight CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ erro: "Método não permitido. Utilize POST." }),
      {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = supabaseUrl && supabaseServiceKey ? createClient<any>(supabaseUrl, supabaseServiceKey) : null;
  const log = criarLoggerEdge(supabaseAdmin, "typesafe-eval", "/functions/v1/typesafe-eval");

  try {
    const apiKey = Deno.env.get("TYPESAFE_API_KEY");

    if (!apiKey) {
      await log.error({
        contexto: "typesafe_api_key_ausente",
        codigoErro: "TYPESAFE_KEY_MISSING",
        mensagem: "Chave TYPESAFE_API_KEY não configurada nos secrets do Supabase.",
      });
      return new Response(
        JSON.stringify({
          erro: "Chave TYPESAFE_API_KEY não configurada nos secrets do Supabase.",
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const body: RequestBody = await req.json().catch(() => ({}));
    const { state, questions, model = "jev-latest" } = body;

    if (!state) {
      return new Response(
        JSON.stringify({ erro: "O campo 'state' é obrigatório no payload." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!questions || typeof questions !== "object" || Object.keys(questions).length === 0) {
      return new Response(
        JSON.stringify({ erro: "O mapa de perguntas 'questions' é obrigatório e deve conter ao menos uma questão." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Chamada oficial à API do TypeSafe (System One / Jev) com timeout server-side
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    let typesafeResponse: Response;
    try {
      typesafeResponse = await fetch("https://api.typesafe.ai/v1/systemone", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          state,
          questions,
        }),
        signal: controller.signal,
      });
    } catch (fetchErr) {
      if (fetchErr instanceof Error && fetchErr.name === "AbortError") {
        await log.warn({
          contexto: "typesafe_timeout",
          codigoErro: "TYPESAFE_TIMEOUT",
          mensagem: "Tempo limite excedido (8s) ao consultar API TypeSafe Jev.",
        });
        return new Response(
          JSON.stringify({ erro: "Tempo limite excedido ao consultar o motor de decisão Jev." }),
          {
            status: 504,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }
      throw fetchErr;
    } finally {
      clearTimeout(timeoutId);
    }

    if (!typesafeResponse.ok) {
      const status = typesafeResponse.status;
      await log.error({
        contexto: "typesafe_api_erro",
        codigoErro: `TYPESAFE_HTTP_${status}`,
        mensagem: `Falha na API TypeSafe Jev (HTTP ${status}, model=${model}).`,
      });
      let mensagemAmigavel = "Falha na comunicação com a API do TypeSafe.";

      if (status === 401 || status === 403) {
        mensagemAmigavel = "Autenticação falhou com a API da TypeSafe. Verifique se o token é válido.";
      } else if (status === 429) {
        mensagemAmigavel = "Limite de requisições excedido na TypeSafe. Tente novamente em instantes.";
      } else if (status === 400 || status === 422) {
        mensagemAmigavel = "Formato de perguntas ou estado inválido para a avaliação do Jev.";
      }

      return new Response(
        JSON.stringify({ erro: mensagemAmigavel, status }),
        {
          status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const data = await typesafeResponse.json();

    return new Response(
      JSON.stringify({
        sucesso: true,
        model: data.model,
        answers: data.answers,
        usage: data.usage,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    // Sanitização estrita: jamais expor stack trace ao cliente final
    await log.fatal({
      contexto: "excecao_typesafe_eval",
      codigoErro: "TYPESAFE_FATAL",
      mensagem: "Exceção não tratada ao avaliar decisão via TypeSafe Jev.",
      erro: error,
    });
    return new Response(
      JSON.stringify({ erro: "Ocorreu um erro interno ao processar a avaliação no servidor." }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
