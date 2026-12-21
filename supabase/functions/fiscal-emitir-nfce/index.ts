// Supabase Edge Function: fiscal-emitir-nfce
// Emissão desacoplada de NFC-e (modelo 65) com adaptador iNotaFiscal e débito atômico apenas se autorizada em produção.
// Deploy: npx supabase functions deploy fiscal-emitir-nfce

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  ConfigFiscalPlataformaResolvida,
  obterConfigFiscalPlataforma,
} from "../_shared/fiscalProviderConfig.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface EmitirNfceRequest {
  loja_id: string;
  pedido_id: string;
}

interface ResultadoProvedorFiscal {
  status: "autorizada" | "rejeitada" | "erro";
  codigo_status_sefaz: string;
  motivo_status: string;
  chave_acesso: string | null;
  protocolo_autorizacao: string | null;
  xml_url: string | null;
  danfe_pdf_url: string | null;
  qrcode_url: string | null;
}

interface AdaptadorProvedorFiscal {
  nome: string;
  emitirNfce(params: {
    config: ConfigFiscalPlataformaResolvida;
    loja: Record<string, any>;
    pedido: Record<string, any>;
    itens: Array<Record<string, any>>;
    pagamentos: Array<Record<string, any>>;
    numero: number;
    serie: number;
  }): Promise<ResultadoProvedorFiscal>;
}

function somenteDigitos(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "");
}

function gerarChaveAcessoHomologacao(cnpjLimpo: string, serie: number, numero: number): string {
  const agora = new Date();
  const uf = "35";
  const aamm = `${String(agora.getFullYear()).slice(-2)}${String(agora.getMonth() + 1).padStart(2, "0")}`;
  const doc14 = (cnpjLimpo || "00000000000000").padStart(14, "0").slice(0, 14);
  const mod = "65";
  const ser = String(serie).padStart(3, "0").slice(0, 3);
  const num = String(numero).padStart(9, "0").slice(0, 9);
  const tpEmis = "1";
  const cNf = String(Math.floor(10000000 + Math.random() * 89999999)).slice(0, 8);
  const base43 = `${uf}${aamm}${doc14}${mod}${ser}${num}${tpEmis}${cNf}`.slice(0, 43);
  let soma = 0;
  let peso = 2;
  for (let i = base43.length - 1; i >= 0; i--) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = resto === 0 || resto === 1 ? 0 : 11 - resto;
  return `${base43}${dv}`;
}

function mapearPagamentoSefaz(tipo?: string | null): string {
  switch (String(tipo || "").toLowerCase()) {
    case "dinheiro":
      return "01";
    case "cartao_credito":
      return "03";
    case "cartao_debito":
      return "04";
    case "pix":
      return "17";
    case "fiado":
    case "caderneta":
      return "05";
    default:
      return "99";
  }
}

const adaptadorINotaFiscal: AdaptadorProvedorFiscal = {
  nome: "inotafiscal",
  async emitirNfce({ config, loja, pedido, itens, pagamentos, numero, serie }) {
    const cnpjEmitente = somenteDigitos(loja.numero_documento);

    // Em produção, exige credenciais configuradas e certificado A1
    if (config.ambiente === "producao") {
      if (!config.apiKey) {
        return {
          status: "erro",
          codigo_status_sefaz: "ERR_CFG",
          motivo_status:
            "Credenciais do provedor fiscal em produção não configuradas no cofre da plataforma.",
          chave_acesso: null,
          protocolo_autorizacao: null,
          xml_url: null,
          danfe_pdf_url: null,
          qrcode_url: null,
        };
      }
      if (!loja.certificado_digital_storage_path) {
        return {
          status: "erro",
          codigo_status_sefaz: "ERR_CERT",
          motivo_status:
            "Envie o Certificado Digital A1 (.pfx) nas configurações do Módulo Fiscal antes de emitir em produção.",
          chave_acesso: null,
          protocolo_autorizacao: null,
          xml_url: null,
          danfe_pdf_url: null,
          qrcode_url: null,
        };
      }
    }

    // Em homologação sem chave do provedor ainda cadastrada, executa simulação homologatória sem débito
    if (!config.apiKey && config.ambiente === "homologacao") {
      const chaveSimulada = gerarChaveAcessoHomologacao(cnpjEmitente, serie, numero);
      const protocoloSimulado = `135${String(Date.now()).slice(-12)}`;
      return {
        status: "autorizada",
        codigo_status_sefaz: "100",
        motivo_status:
          "Autorizado o uso da NFC-e (Homologação - simulador controlado sem débito)",
        chave_acesso: chaveSimulada,
        protocolo_autorizacao: protocoloSimulado,
        xml_url: null,
        danfe_pdf_url: null,
        qrcode_url: `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${chaveSimulada}|2|2|1|0`,
      };
    }

    const payloadProvedor = {
      referencia: pedido.id,
      modelo: "65",
      ambiente: config.ambiente,
      serie,
      numero,
      emitente: {
        cnpj_cpf: cnpjEmitente,
        razao_social: loja.razao_social || loja.nome_fantasia,
        nome_fantasia: loja.nome_fantasia,
        inscricao_estadual: somenteDigitos(loja.inscricao_estadual) || "ISENTO",
        regime_tributario: loja.regime_tributario || "simples_nacional",
        csc_token_id: loja.csc_token_id || null,
        csc_codigo: loja.csc_codigo || null,
        endereco: {
          logradouro: loja.endereco_logradouro || "",
          numero: loja.endereco_numero || "S/N",
          bairro: loja.endereco_bairro || "",
          cidade: loja.endereco_cidade || "",
          uf: String(loja.endereco_estado || "").toUpperCase().slice(0, 2),
          cep: somenteDigitos(loja.endereco_cep),
        },
      },
      destinatario: pedido.cliente
        ? {
            nome: pedido.cliente.nome,
            cpf_cnpj: somenteDigitos(pedido.cliente.numero_documento),
          }
        : null,
      itens: itens.map((it, idx) => ({
        numero_item: idx + 1,
        codigo: it.produto_id || String(idx + 1),
        descricao: it.nome_produto || it.produto?.nome || "Item",
        ncm: somenteDigitos(it.produto?.ncm) || "00000000",
        cest: somenteDigitos(it.produto?.cest) || undefined,
        cfop: somenteDigitos(it.produto?.cfop_padrao) || "5102",
        csosn: somenteDigitos(it.produto?.csosn_padrao) || "102",
        origem: Number(it.produto?.origem_mercadoria ?? 0),
        unidade: it.produto?.unidade_tributavel || "UN",
        quantidade: Number(it.quantidade || 1),
        valor_unitario: Number(it.preco_unitario || 0),
        valor_total: Number(it.subtotal || 0),
      })),
      pagamentos:
        pagamentos.length > 0
          ? pagamentos.map((p) => ({
              meio: mapearPagamentoSefaz(p.forma_pagamento?.tipo),
              valor: Number(p.valor || 0),
            }))
          : [{ meio: "99", valor: Number(pedido.valor_total || 0) }],
      valor_total: Number(pedido.valor_total || 0),
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    };
    if (config.apiSecret) {
      headers["X-Api-Secret"] = config.apiSecret;
    }

    const resp = await fetch(`${config.apiBaseUrl}/nfce`, {
      method: "POST",
      headers,
      body: JSON.stringify(payloadProvedor),
    });

    const data = await resp.json().catch(() => ({}));
    const statusRaw = String(data?.status || "").toLowerCase();
    const autorizada =
      resp.ok && (statusRaw === "autorizada" || statusRaw === "authorized" || data?.codigo_sefaz === "100");

    if (!autorizada) {
      return {
        status: resp.status >= 400 && resp.status < 500 ? "rejeitada" : "erro",
        codigo_status_sefaz: String(data?.codigo_sefaz || resp.status || "ERR"),
        motivo_status: String(
          data?.mensagem || data?.motivo || data?.error || "Nota rejeitada pelo provedor fiscal."
        ),
        chave_acesso: data?.chave_acesso ? String(data.chave_acesso).slice(0, 44) : null,
        protocolo_autorizacao: data?.protocolo ? String(data.protocolo) : null,
        xml_url: data?.xml_url || null,
        danfe_pdf_url: data?.danfe_pdf_url || data?.pdf_url || null,
        qrcode_url: data?.qrcode_url || null,
      };
    }

    return {
      status: "autorizada",
      codigo_status_sefaz: String(data?.codigo_sefaz || "100"),
      motivo_status: String(data?.mensagem || "Autorizado o uso da NFC-e"),
      chave_acesso: data?.chave_acesso ? String(data.chave_acesso).slice(0, 44) : null,
      protocolo_autorizacao: data?.protocolo ? String(data.protocolo) : null,
      xml_url: data?.xml_url || null,
      danfe_pdf_url: data?.danfe_pdf_url || data?.pdf_url || null,
      qrcode_url: data?.qrcode_url || null,
    };
  },
};

function obterAdaptadorProvedor(provedor: string): AdaptadorProvedorFiscal {
  switch (provedor.toLowerCase()) {
    case "inotafiscal":
    default:
      return adaptadorINotaFiscal;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<EmitirNfceRequest>;
    const lojaId = String(body.loja_id || "").trim();
    const pedidoId = String(body.pedido_id || "").trim();

    if (!lojaId || !pedidoId) {
      return new Response(
        JSON.stringify({ error: "Identificadores da loja e do pedido são obrigatórios." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const authHeader = req.headers.get("Authorization") || "";

    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey);

    const { data: userData, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(
        JSON.stringify({ error: "Sessão expirada. Faça login novamente." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Valida vínculo multi-tenant do usuário autenticado à loja via RLS do próprio token
    const { data: usuarioVinculo } = await supabaseUser
      .from("usuarios_loja")
      .select("id")
      .eq("loja_id", lojaId)
      .limit(1)
      .maybeSingle();

    if (!usuarioVinculo?.id) {
      return new Response(
        JSON.stringify({ error: "Usuário sem permissão para emitir documentos nesta loja." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verifica idempotência: se já existe NFC-e autorizada para o pedido, retorna sem reemitir/cobrar
    const { data: docExistente } = await supabaseAdmin
      .from("documentos_fiscais")
      .select("*")
      .eq("loja_id", lojaId)
      .eq("pedido_id", pedidoId)
      .eq("tipo_documento", "NFCE")
      .eq("status", "autorizada")
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (docExistente) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          ja_emitida: true,
          documento: docExistente,
          mensagem: `NFC-e #${docExistente.numero} já emitida para este pedido.`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const [configFiscal, lojaRes, pedidoRes] = await Promise.all([
      obterConfigFiscalPlataforma(supabaseAdmin),
      supabaseAdmin
        .from("lojas")
        .select(
          "id, nome_fantasia, razao_social, tipo_documento, numero_documento, endereco_logradouro, endereco_numero, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, modulo_fiscal_ativo, fiscal_saldo, inscricao_estadual, regime_tributario, certificado_digital_storage_path, csc_token_id, csc_codigo, serie_nfce, ultimo_numero_nfce, aliquota_simples_padrao"
        )
        .eq("id", lojaId)
        .maybeSingle(),
      supabaseAdmin
        .from("pedidos")
        .select(
          "id, loja_id, numero_pedido, valor_total, cliente:clientes(id, nome, numero_documento, inscricao_estadual, indicador_ie), itens:itens_pedido(*, produto:produtos(id, nome, ncm, cest, origem_mercadoria, cfop_padrao, csosn_padrao, unidade_tributavel)), pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(tipo, nome))"
        )
        .eq("id", pedidoId)
        .eq("loja_id", lojaId)
        .maybeSingle(),
    ]);

    const loja = lojaRes.data;
    const pedido = pedidoRes.data;

    if (!loja) {
      return new Response(
        JSON.stringify({ error: "Loja não encontrada." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (!loja.modulo_fiscal_ativo) {
      return new Response(
        JSON.stringify({ error: "O Módulo Fiscal está desativado nas configurações da loja." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    if (!pedido) {
      return new Response(
        JSON.stringify({ error: "Pedido não encontrado para emissão da NFC-e." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const saldoAtual = Number(loja.fiscal_saldo ?? 0);
    if (
      configFiscal.ambiente === "producao" &&
      saldoAtual < configFiscal.custoEmissaoNota
    ) {
      return new Response(
        JSON.stringify({
          error: `Saldo insuficiente na Carteira Fiscal (atual: R$ ${saldoAtual.toFixed(2).replace(".", ",")}). Recarregue via Pix para emitir em produção.`,
        }),
        { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const serie = Math.max(1, Number(loja.serie_nfce ?? 1));
    const proximoNumero = Math.max(1, Number(loja.ultimo_numero_nfce ?? 0) + 1);

    const adaptador = obterAdaptadorProvedor(configFiscal.provedor);
    const retornoProvedor = await adaptador.emitirNfce({
      config: configFiscal,
      loja,
      pedido,
      itens: Array.isArray(pedido.itens) ? pedido.itens : [],
      pagamentos: Array.isArray(pedido.pagamentos) ? pedido.pagamentos : [],
      numero: proximoNumero,
      serie,
    });

    const agoraIso = new Date().toISOString();
    const { data: documentoSalvo, error: erroDoc } = await supabaseAdmin
      .from("documentos_fiscais")
      .insert({
        loja_id: lojaId,
        pedido_id: pedidoId,
        tipo_documento: "NFCE",
        ambiente: configFiscal.ambiente,
        numero: proximoNumero,
        serie,
        chave_acesso: retornoProvedor.chave_acesso,
        protocolo_autorizacao: retornoProvedor.protocolo_autorizacao,
        codigo_status_sefaz: retornoProvedor.codigo_status_sefaz,
        status: retornoProvedor.status,
        motivo_status: retornoProvedor.motivo_status,
        valor_total: Number(pedido.valor_total || 0),
        xml_url: retornoProvedor.xml_url,
        danfe_pdf_url: retornoProvedor.danfe_pdf_url,
        qrcode_url: retornoProvedor.qrcode_url,
        emitido_em: retornoProvedor.status === "autorizada" ? agoraIso : null,
      })
      .select("*")
      .single();

    if (erroDoc || !documentoSalvo) {
      return new Response(
        JSON.stringify({ error: "Falha ao gravar o documento fiscal no banco de dados." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Atualiza numeração sequencial quando autorizado ou rejeitado pela SEFAZ
    if (retornoProvedor.status === "autorizada" || retornoProvedor.status === "rejeitada") {
      await supabaseAdmin
        .from("lojas")
        .update({ ultimo_numero_nfce: proximoNumero })
        .eq("id", lojaId);
    }

    // Regra de negócio: debita saldo ATÔMICO SOMENTE quando autorizada em ambiente producao
    let saldoRestante: number | null = saldoAtual;
    if (
      retornoProvedor.status === "autorizada" &&
      configFiscal.ambiente === "producao" &&
      configFiscal.custoEmissaoNota > 0
    ) {
      const { data: rpcDebito } = await supabaseAdmin.rpc("debitar_saldo_fiscal_atomico", {
        p_loja_id: lojaId,
        p_valor_tarifa: configFiscal.custoEmissaoNota,
        p_tipo: "consumo_nfce",
        p_descricao: `Emissão NFC-e #${proximoNumero} (Pedido #${pedido.numero_pedido})`,
        p_documento_fiscal_id: documentoSalvo.id,
        p_usuario_id: usuarioVinculo.id,
      });
      const linhaDebito = Array.isArray(rpcDebito) ? rpcDebito[0] : rpcDebito;
      if (linhaDebito?.saldo_posterior != null) {
        saldoRestante = Number(linhaDebito.saldo_posterior);
      }
    }

    if (retornoProvedor.status !== "autorizada") {
      return new Response(
        JSON.stringify({
          sucesso: false,
          documento: documentoSalvo,
          saldo_restante: saldoRestante,
          mensagem: retornoProvedor.motivo_status,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        sucesso: true,
        ja_emitida: false,
        documento: documentoSalvo,
        saldo_restante: saldoRestante,
        mensagem: retornoProvedor.motivo_status,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error(
      "[fiscal-emitir-nfce] Erro interno:",
      err instanceof Error ? err.message : "Erro"
    );
    return new Response(
      JSON.stringify({ error: "Não foi possível emitir a NFC-e no momento. Tente novamente." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
