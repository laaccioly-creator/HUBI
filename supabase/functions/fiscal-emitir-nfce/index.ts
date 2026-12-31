// Supabase Edge Function: fiscal-emitir-nfce
// Emissão desacoplada de NFC-e (modelo 65) com adaptador iNotaFiscal e débito atômico apenas se autorizada em produção.
// Deploy: npx supabase functions deploy fiscal-emitir-nfce

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { registrarLogEdge } from "../_shared/sistemaLogs.ts";
import {
  ConfigFiscalPlataformaResolvida,
  obterConfigFiscalPlataforma,
} from "../_shared/fiscalProviderConfig.ts";
import {
  MENSAGEM_ERRO_FISCAL_GENERICA,
  extrairDetalhesErroProvedorFiscal,
  formatarErroFiscalAmigavel,
  sanitizarObjetoFiscalParaLog,
} from "../_shared/fiscalErrorFormatter.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface EmitirNfceRequest {
  loja_id: string;
  pedido_id: string;
}

interface DetalheTecnicoLogFiscal {
  http_status: number;
  campo: string | null;
  codigo: string | null;
  resposta_sanitizada: unknown;
}

interface ResultadoProvedorFiscal {
  status: "processando" | "autorizada" | "rejeitada" | "erro";
  codigo_status_sefaz: string;
  motivo_status: string;
  chave_acesso: string | null;
  protocolo_autorizacao: string | null;
  xml_url: string | null;
  danfe_pdf_url: string | null;
  qrcode_url: string | null;
  numero_retorno?: number | null;
  serie_retorno?: number | null;
  detalhe_tecnico_log?: DetalheTecnicoLogFiscal;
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

function mapearPagamentoINotaFiscal(tipo?: string | null): string {
  switch (String(tipo || "").toLowerCase()) {
    case "dinheiro":
      return "dinheiro";
    case "cartao_credito":
      return "cartao_credito";
    case "cartao_debito":
      return "cartao_debito";
    case "pix":
      return "pix";
    case "fiado":
    case "caderneta":
      return "pagamento_posterior";
    default:
      return "outros";
  }
}

function normalizarGtin(raw: unknown): string | null {
  const digitos = somenteDigitos(raw);
  if (digitos.length === 8 || digitos.length === 12 || digitos.length === 13) {
    return digitos;
  }
  return null;
}

function formatarQuantidadeNfce(raw: unknown): string {
  const num = Number(raw || 1);
  if (!Number.isFinite(num) || num <= 0) return "1";
  const arred = Number(num.toFixed(4));
  return String(arred);
}

function normalizarUnidadeFiscal(raw: unknown): string {
  const limpa = String(raw || "UN")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
  return limpa || "UN";
}

function ehItemServico(it: Record<string, any>): boolean {
  const tipo = String(it?.tipo_item || it?.produto?.tipo_item || "produto")
    .trim()
    .toLowerCase();
  return tipo === "servico";
}

function resolverCodigoProdutoFiscal(it: Record<string, any>, idx: number): string {
  const codigoInterno = String(it?.produto?.codigo_interno || "").trim();
  if (codigoInterno) {
    return codigoInterno.slice(0, 60);
  }
  const idBruto = String(it?.produto?.id || it?.produto_id || it?.id || "")
    .replace(/-/g, "")
    .trim()
    .toUpperCase();
  if (idBruto.length >= 8) {
    return idBruto.slice(0, 8);
  }
  if (idBruto) {
    return idBruto.slice(0, 60);
  }
  return String(idx + 1);
}

function obterValorUnitarioItem(it: Record<string, any>): number {
  const precoVenda = Number(it?.preco_venda_unitario);
  if (Number.isFinite(precoVenda) && precoVenda > 0) return precoVenda;

  const precoUnit = Number(it?.preco_unitario);
  if (Number.isFinite(precoUnit) && precoUnit > 0) return precoUnit;

  const qtd = Number(it?.quantidade);
  const sub = Number(it?.subtotal);
  if (Number.isFinite(qtd) && qtd > 0 && Number.isFinite(sub) && sub > 0) {
    return sub / qtd;
  }

  const precoProd = Number(it?.produto?.preco_venda_varejo);
  if (Number.isFinite(precoProd) && precoProd > 0) return precoProd;

  return 0;
}

function ajustarPagamentosAoTotalNfce(
  pagamentosValidados: Array<{ forma: string; valor_centavos: number }>,
  totalItensCentavos: number
): Array<{ forma: string; valor_centavos: number }> {
  if (pagamentosValidados.length === 0) {
    return [
      {
        forma: "outros",
        valor_centavos: Math.max(1, totalItensCentavos),
      },
    ];
  }

  if (totalItensCentavos <= 0) {
    return pagamentosValidados;
  }

  const copia = pagamentosValidados.map((p) => ({ ...p }));
  let soma = copia.reduce((acc, p) => acc + p.valor_centavos, 0);

  if (soma < totalItensCentavos) {
    copia[0].valor_centavos += totalItensCentavos - soma;
    return copia;
  }

  if (soma > totalItensCentavos) {
    if (copia.length === 1 || totalItensCentavos < copia.length) {
      return [
        {
          forma: copia[0].forma,
          valor_centavos: totalItensCentavos,
        },
      ];
    }
    const fator = totalItensCentavos / soma;
    for (let i = 0; i < copia.length; i++) {
      copia[i].valor_centavos = Math.max(1, Math.floor(copia[i].valor_centavos * fator));
    }
    soma = copia.reduce((acc, p) => acc + p.valor_centavos, 0);
    if (soma !== totalItensCentavos) {
      const diff = totalItensCentavos - soma;
      if (copia[0].valor_centavos + diff >= 1) {
        copia[0].valor_centavos += diff;
      } else {
        return [{ forma: copia[0].forma, valor_centavos: totalItensCentavos }];
      }
    }
  }

  return copia;
}

const CSOSN_VALIDOS_INOTAFISCAL = new Set(["102", "103", "300", "400", "500"]);
const CSOSN_VALIDOS_MEI = new Set(["102", "300", "400"]);
const CST_ISENTOS_REGIME_NORMAL = new Set(["40", "41", "60"]);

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

    // Contrato oficial iNotaFiscal NFC-e (POST /v1/nfce — dinheiro em centavos, additionalProperties: false)
    const docCliente = pedido.cliente ? somenteDigitos(pedido.cliente.numero_documento) : "";
    const nomeClienteLimpo = String(pedido.cliente?.nome || "").trim().slice(0, 60);
    const consumidor =
      docCliente.length === 11
        ? {
            cpf: docCliente,
            ...(nomeClienteLimpo.length >= 2 ? { nome: nomeClienteLimpo } : {}),
          }
        : docCliente.length === 14
        ? {
            cnpj: docCliente,
            ...(nomeClienteLimpo.length >= 2 ? { nome: nomeClienteLimpo } : {}),
          }
        : undefined;

    const regimeLoja = String(loja.regime_tributario || "simples_nacional").toLowerCase();
    const ehMei = regimeLoja === "mei";
    const ehRegimeNormal =
      regimeLoja === "lucro_presumido" ||
      regimeLoja === "lucro_real" ||
      regimeLoja === "regime_normal" ||
      regimeLoja === "3";
    const aliquotaLojaNum = Number(loja.aliquota_simples_padrao ?? 0);
    const aliquotaIcmsPadrao =
      Number.isFinite(aliquotaLojaNum) && aliquotaLojaNum > 0 && aliquotaLojaNum <= 100
        ? String(Number(aliquotaLojaNum.toFixed(4)))
        : "18";
    const anoAtual = new Date().getFullYear();

    let totalItensCentavos = 0;
    const itensPayload = itens.map((it, idx) => {
      const cestDigitos = somenteDigitos(it.produto?.cest);
      const csosnRaw = somenteDigitos(it.produto?.csosn_padrao) || "102";
      const csosnSimples = CSOSN_VALIDOS_INOTAFISCAL.has(csosnRaw) ? csosnRaw : "102";
      const csosnFinal = ehMei
        ? CSOSN_VALIDOS_MEI.has(csosnSimples)
          ? csosnSimples
          : "102"
        : csosnSimples;

      const origemNum = Number(it.produto?.origem_mercadoria ?? 0);
      const origem =
        Number.isInteger(origemNum) && origemNum >= 0 && origemNum <= 8
          ? String(origemNum)
          : "0";
      const ncmRaw = somenteDigitos(it.produto?.ncm);
      let cfopRaw = somenteDigitos(it.produto?.cfop_padrao);
      if (cfopRaw.length !== 4) cfopRaw = "5102";
      if (ehMei && csosnFinal === "102") {
        cfopRaw = "5102";
      }

      const qtdStr = formatarQuantidadeNfce(it.quantidade);
      const valorUnitario = obterValorUnitarioItem(it);
      const unitCentavos = Math.max(0, Math.round(valorUnitario * 100));
      totalItensCentavos += Math.round(Number(qtdStr) * unitCentavos);

      const blocoTributacao: Record<string, unknown> = ehRegimeNormal
        ? {
            icms: CST_ISENTOS_REGIME_NORMAL.has(csosnRaw)
              ? { cst: csosnRaw }
              : { cst: "00", aliquota: aliquotaIcmsPadrao },
            ibs_cbs: {
              cst: "000",
              classificacao: "000001",
            },
            ...(anoAtual < 2027
              ? {
                  cst_pis_cofins: "01",
                  pis_cofins:
                    regimeLoja === "lucro_real"
                      ? { aliquota_pis: "1.65", aliquota_cofins: "7.6" }
                      : { aliquota_pis: "0.65", aliquota_cofins: "3" },
                }
              : {}),
          }
        : {
            csosn: csosnFinal,
            cst_pis_cofins: "49",
          };

      return {
        codigo: resolverCodigoProdutoFiscal(it, idx),
        descricao:
          String(it.nome_produto || it.produto?.nome || "Item").trim().slice(0, 120) ||
          "Item",
        gtin: normalizarGtin(it.produto?.codigo_barras),
        ncm: ncmRaw.length === 8 ? ncmRaw : "00000000",
        ...(cestDigitos.length === 7 ? { cest: cestDigitos } : {}),
        cfop: cfopRaw,
        origem,
        ...blocoTributacao,
        unidade: normalizarUnidadeFiscal(it.produto?.unidade_tributavel),
        quantidade: qtdStr,
        valor_unitario_centavos: unitCentavos,
      };
    });

    if (totalItensCentavos <= 0) {
      return {
        status: "rejeitada",
        codigo_status_sefaz: "ERR_VALOR",
        motivo_status:
          "Os valores de pagamento não conferem com o total dos produtos da nota. Revise os valores e tente novamente.",
        chave_acesso: null,
        protocolo_autorizacao: null,
        xml_url: null,
        danfe_pdf_url: null,
        qrcode_url: null,
      };
    }

    const pagamentosValidos = pagamentos
      .map((p) => ({
        forma: mapearPagamentoINotaFiscal(p.forma_pagamento?.tipo),
        valor_centavos: Math.round(Number(p.valor || 0) * 100),
      }))
      .filter((p) => p.valor_centavos >= 1);

    const pagamentosPayload = ajustarPagamentosAoTotalNfce(
      pagamentosValidos,
      totalItensCentavos
    );

    const payloadProvedor: Record<string, unknown> = {
      cnpj_emitente: cnpjEmitente,
      referencia: String(pedido.numero_pedido ? `pedido-${pedido.numero_pedido}` : pedido.id).slice(
        0,
        64
      ),
      itens: itensPayload,
      pagamentos: pagamentosPayload,
      ...(consumidor ? { consumidor } : {}),
    };

    const idempotencyKey = `hubi-nfce-${pedido.id}`.slice(0, 255);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
      "Idempotency-Key": idempotencyKey,
      Prefer: "wait=20",
    };

    const resp = await fetch(`${config.apiBaseUrl}/nfce`, {
      method: "POST",
      headers,
      body: JSON.stringify(payloadProvedor),
    });

    const rawText = await resp.text().catch(() => "");
    let data: Record<string, any> = {};
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        data = parsed && typeof parsed === "object" ? parsed : { raw_body: rawText.slice(0, 1500) };
      } catch {
        data = { raw_body: rawText.slice(0, 1500) };
      }
    }
    const situacao = String(data?.situacao || data?.status || "").toLowerCase();
    const docIdRemoto = typeof data?.id === "string" && data.id.trim() ? data.id.trim() : null;
    const xmlUrl =
      data?.xml_url || (docIdRemoto ? `${config.apiBaseUrl}/nfce/${docIdRemoto}/xml` : null);
    const danfePdfUrl =
      data?.danfe_pdf_url ||
      data?.pdf_url ||
      (docIdRemoto ? `${config.apiBaseUrl}/nfce/${docIdRemoto}/pdf` : null);
    const qrcodeUrl = data?.qrcode || data?.qrcode_url || data?.url_consulta || null;
    const chaveAcesso = data?.chave_acesso ? String(data.chave_acesso).slice(0, 44) : null;
    const protocolo = data?.protocolo ? String(data.protocolo) : null;
    const numeroRetorno =
      data?.numero != null && Number.isFinite(Number(data.numero)) ? Number(data.numero) : null;
    const serieRetorno =
      data?.serie != null && Number.isFinite(Number(data.serie)) ? Number(data.serie) : null;

    // 202 Accepted ou situação em processamento assíncrono
    if (
      resp.status === 202 ||
      situacao === "em_emissao" ||
      situacao === "em_conferencia" ||
      situacao === "processando"
    ) {
      return {
        status: "processando",
        codigo_status_sefaz: String(resp.status || 202),
        motivo_status:
          "NFC-e recebida pela iNotaFiscal e aguardando processamento da SEFAZ.",
        chave_acesso: chaveAcesso,
        protocolo_autorizacao: protocolo,
        xml_url: xmlUrl,
        danfe_pdf_url: danfePdfUrl,
        qrcode_url: qrcodeUrl,
        numero_retorno: numeroRetorno,
        serie_retorno: serieRetorno,
      };
    }

    // 200 (replay idempotente) / 201 (síncrono concluído) com autorização
    const autorizada =
      (resp.status === 200 || resp.status === 201) &&
      (situacao === "autorizada" ||
        situacao === "emitida_em_contingencia" ||
        data?.codigo_sefaz === "100");

    if (autorizada) {
      return {
        status: "autorizada",
        codigo_status_sefaz: String(data?.codigo_sefaz || "100"),
        motivo_status:
          situacao === "emitida_em_contingencia"
            ? "NFC-e emitida em contingência off-line."
            : "Autorizado o uso da NFC-e",
        chave_acesso: chaveAcesso,
        protocolo_autorizacao: protocolo,
        xml_url: xmlUrl,
        danfe_pdf_url: danfePdfUrl,
        qrcode_url: qrcodeUrl,
        numero_retorno: numeroRetorno,
        serie_retorno: serieRetorno,
      };
    }

    // 201 recusada pela SEFAZ ou erros 4xx/5xx (formato { erro: { codigo, mensagem, o_que_fazer } })
    const detalhesErro = extrairDetalhesErroProvedorFiscal(data, resp.status);
    const motivoAmigavel = formatarErroFiscalAmigavel({
      campo: detalhesErro.campo,
      mensagem: detalhesErro.mensagem,
      oQueFazer: detalhesErro.oQueFazer,
      codigo: detalhesErro.codigo,
      httpStatus: resp.status,
      tipoDocumento: "NFCE",
      origem: "provedor",
    });
    const codigoErro = String(detalhesErro.codigo || resp.status || "ERR").slice(0, 10);

    return {
      status:
        situacao === "recusada" || (resp.status >= 400 && resp.status < 500)
          ? "rejeitada"
          : "erro",
      codigo_status_sefaz: codigoErro,
      motivo_status: motivoAmigavel,
      chave_acesso: chaveAcesso,
      protocolo_autorizacao: protocolo,
      xml_url: xmlUrl,
      danfe_pdf_url: danfePdfUrl,
      qrcode_url: qrcodeUrl,
      numero_retorno: numeroRetorno,
      serie_retorno: serieRetorno,
      detalhe_tecnico_log: {
        http_status: resp.status,
        campo: detalhesErro.campo,
        codigo: detalhesErro.codigo,
        resposta_sanitizada: sanitizarObjetoFiscalParaLog(data),
      },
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

async function registrarLogErroFiscalNfce(
  supabaseAdmin: SupabaseClient<any>,
  params: {
    lojaId?: string | null;
    usuarioId?: string | null;
    pedidoId?: string | null;
    ambiente?: string | null;
    nivel?: "INFO" | "WARN" | "ERROR" | "FATAL";
    contexto: string;
    codigoErro?: string | null;
    mensagemResumo: string;
    detalheTecnico?: Record<string, unknown>;
    erro?: unknown;
  }
): Promise<void> {
  const stackJs = params.erro instanceof Error && params.erro.stack ? params.erro.stack : "";
  const detalheJson = params.detalheTecnico
    ? JSON.stringify(sanitizarObjetoFiscalParaLog(params.detalheTecnico))
    : "";
  const stackCombinado = [stackJs, detalheJson].filter(Boolean).join("\n---\n") || null;

  await registrarLogEdge(supabaseAdmin, {
    lojaId: params.lojaId,
    usuarioId: params.usuarioId,
    nivel: params.nivel || "ERROR",
    origem: "fiscal-emitir-nfce",
    contexto: params.contexto,
    codigoErro: params.codigoErro,
    rotaUrl: "/functions/v1/fiscal-emitir-nfce",
    mensagem: params.mensagemResumo,
    erro: params.erro,
    stackTrace: stackCombinado,
  });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  let lojaIdLog: string | null = null;
  let pedidoIdLog: string | null = null;
  let usuarioIdLog: string | null = null;
  let supabaseAdminLog: SupabaseClient<any> | null = null;

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<EmitirNfceRequest>;
    const lojaId = String(body.loja_id || "").trim();
    const pedidoId = String(body.pedido_id || "").trim();
    lojaIdLog = lojaId || null;
    pedidoIdLog = pedidoId || null;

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

    const supabaseUser = createClient<any>(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceRoleKey);
    supabaseAdminLog = supabaseAdmin;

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
    usuarioIdLog = usuarioVinculo.id;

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
          "id, loja_id, numero_pedido, valor_total, cliente:clientes(id, nome, numero_documento, inscricao_estadual, indicador_ie), itens:itens_pedido(*, produto:produtos(id, nome, tipo_item, codigo_interno, preco_venda_varejo, codigo_barras, ncm, cest, origem_mercadoria, cfop_padrao, csosn_padrao, unidade_tributavel)), pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(tipo, nome))"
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

    const itensPedido = Array.isArray(pedido.itens) ? pedido.itens : [];
    if (itensPedido.length === 0) {
      const msgSemItens =
        "Este pedido não possui produtos/mercadorias para emissão de NFC-e.";
      return new Response(
        JSON.stringify({
          sucesso: false,
          codigo_erro: "PEDIDO_SEM_PRODUTOS",
          error: msgSemItens,
          mensagem: msgSemItens,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const itensMercadoria = itensPedido.filter((it: Record<string, any>) => !ehItemServico(it));
    if (itensMercadoria.length === 0) {
      const msgApenasServicos =
        "Este pedido contém apenas serviços. A NFC-e é exclusiva para venda de produtos/mercadorias; para serviços utilize NFS-e.";
      return new Response(
        JSON.stringify({
          sucesso: false,
          codigo_erro: "PEDIDO_APENAS_SERVICOS",
          error: msgApenasServicos,
          mensagem: msgApenasServicos,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (configFiscal.ambiente === "producao") {
      const itensSemNcm = itensMercadoria.filter((it: Record<string, any>) => {
        const ncmDigitos = somenteDigitos(it.produto?.ncm);
        return ncmDigitos.length !== 8 || ncmDigitos === "00000000";
      });
      if (itensSemNcm.length > 0) {
        const nomesNcm = itensSemNcm
          .slice(0, 3)
          .map((it: Record<string, any>) =>
            String(it.nome_produto || it.produto?.nome || "Produto").trim()
          )
          .join(", ");
        const sufixoMais =
          itensSemNcm.length > 3 ? ` e mais ${itensSemNcm.length - 3}` : "";
        const msgNcm = `Código NCM inválido ou ausente no cadastro do produto (${nomesNcm}${sufixoMais}). Revise o NCM (8 dígitos) no cadastro de produtos e tente novamente.`;
        return new Response(
          JSON.stringify({
            sucesso: false,
            codigo_erro: "PRODUTO_NCM_INVALIDO",
            error: msgNcm,
            mensagem: msgNcm,
          }),
          { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const totalMercadoriasCentavos = itensMercadoria.reduce(
      (acc: number, it: Record<string, any>) => {
        const qtd = Number(formatarQuantidadeNfce(it.quantidade));
        const unitCentavos = Math.max(0, Math.round(obterValorUnitarioItem(it) * 100));
        return acc + Math.round(qtd * unitCentavos);
      },
      0
    );

    if (totalMercadoriasCentavos <= 0) {
      const msgValorInvalido =
        "Os valores de pagamento não conferem com o total dos produtos da nota. Revise os valores e tente novamente.";
      return new Response(
        JSON.stringify({
          sucesso: false,
          codigo_erro: "VALOR_PRODUTOS_INVALIDO",
          error: msgValorInvalido,
          mensagem: msgValorInvalido,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const valorTotalMercadorias = Number((totalMercadoriasCentavos / 100).toFixed(2));

    const pendenciasFiscais: string[] = [];
    const exigeConfigCompleta =
      configFiscal.ambiente === "producao" || Boolean(configFiscal.apiKey);

    if (exigeConfigCompleta) {
      const cnpjEmitenteLimpo = somenteDigitos(loja.numero_documento);
      if (cnpjEmitenteLimpo.length !== 14) {
        pendenciasFiscais.push("CNPJ válido do emitente (em Dados da Loja)");
      }
      if (!loja.certificado_digital_storage_path) {
        pendenciasFiscais.push("Certificado Digital A1 (.pfx/.p12)");
      }
      if (!String(loja.inscricao_estadual || "").trim()) {
        pendenciasFiscais.push("Inscrição Estadual (IE)");
      }
      if (!String(loja.csc_token_id || "").trim() || !String(loja.csc_codigo || "").trim()) {
        pendenciasFiscais.push("ID e Código CSC (token SEFAZ para NFC-e)");
      }
    }

    if (pendenciasFiscais.length > 0) {
      const msgPendencias = `Complete as configurações do Módulo Fiscal antes de emitir a NFC-e: ${pendenciasFiscais.join(", ")}.`;
      return new Response(
        JSON.stringify({
          sucesso: false,
          codigo_erro: "CONFIG_FISCAL_PENDENTE",
          pendencias: pendenciasFiscais,
          error: msgPendencias,
          mensagem: msgPendencias,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const serie = Math.max(1, Number(loja.serie_nfce ?? 1));
    const proximoNumero = Math.max(1, Number(loja.ultimo_numero_nfce ?? 0) + 1);

    const adaptador = obterAdaptadorProvedor(configFiscal.provedor);
    const retornoProvedor = await adaptador.emitirNfce({
      config: configFiscal,
      loja,
      pedido,
      itens: itensMercadoria,
      pagamentos: Array.isArray(pedido.pagamentos) ? pedido.pagamentos : [],
      numero: proximoNumero,
      serie,
    });

    const numeroGravado = retornoProvedor.numero_retorno ?? proximoNumero;
    const serieGravada = retornoProvedor.serie_retorno ?? serie;
    const agoraIso = new Date().toISOString();
    const { data: documentoSalvo, error: erroDoc } = await supabaseAdmin
      .from("documentos_fiscais")
      .insert({
        loja_id: lojaId,
        pedido_id: pedidoId,
        tipo_documento: "NFCE",
        ambiente: configFiscal.ambiente,
        numero: numeroGravado,
        serie: serieGravada,
        chave_acesso: retornoProvedor.chave_acesso,
        protocolo_autorizacao: retornoProvedor.protocolo_autorizacao,
        codigo_status_sefaz: retornoProvedor.codigo_status_sefaz,
        status: retornoProvedor.status,
        motivo_status: retornoProvedor.motivo_status,
        valor_total: valorTotalMercadorias,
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

    // Atualiza numeração sequencial quando autorizado, processando ou rejeitado pela SEFAZ
    if (
      retornoProvedor.status === "autorizada" ||
      retornoProvedor.status === "processando" ||
      retornoProvedor.status === "rejeitada"
    ) {
      await supabaseAdmin
        .from("lojas")
        .update({ ultimo_numero_nfce: numeroGravado })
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
        p_descricao: `Emissão NFC-e #${numeroGravado} (Pedido #${pedido.numero_pedido})`,
        p_documento_fiscal_id: documentoSalvo.id,
        p_usuario_id: usuarioVinculo.id,
      });
      const linhaDebito = Array.isArray(rpcDebito) ? rpcDebito[0] : rpcDebito;
      if (linhaDebito?.saldo_posterior != null) {
        saldoRestante = Number(linhaDebito.saldo_posterior);
      }
    }

    if (retornoProvedor.status === "processando") {
      return new Response(
        JSON.stringify({
          sucesso: true,
          processando: true,
          documento: documentoSalvo,
          saldo_restante: saldoRestante,
          mensagem: retornoProvedor.motivo_status,
        }),
        { status: 202, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (retornoProvedor.status !== "autorizada") {
      const det = retornoProvedor.detalhe_tecnico_log;
      if (det) {
        console.error(
          "[fiscal-emitir-nfce] Erro provedor fiscal:",
          JSON.stringify({
            origem: "fiscal-emitir-nfce",
            http_status: det.http_status,
            codigo: det.codigo,
            campo_invalido: det.campo,
            pedido_id: pedidoId,
            loja_id: lojaId,
            ambiente: configFiscal.ambiente,
            resposta_sanitizada: det.resposta_sanitizada,
          })
        );
        await registrarLogErroFiscalNfce(supabaseAdmin, {
          lojaId,
          usuarioId: usuarioVinculo.id,
          pedidoId,
          ambiente: configFiscal.ambiente,
          contexto: "inotafiscal_erro_emissao_nfce",
          codigoErro: det.codigo || `HTTP_${det.http_status}`,
          mensagemResumo: `NFC-e rejeitada (HTTP ${det.http_status}, campo=${det.campo || "n/a"}, pedido=${pedidoId}, ambiente=${configFiscal.ambiente}): ${retornoProvedor.motivo_status}`,
          detalheTecnico: {
            http_status: det.http_status,
            campo_invalido: det.campo,
            codigo: det.codigo,
            ambiente: configFiscal.ambiente,
            pedido_id: pedidoId,
            resposta: det.resposta_sanitizada,
          },
        });
      }

      return new Response(
        JSON.stringify({
          sucesso: false,
          documento: documentoSalvo,
          saldo_restante: saldoRestante,
          codigo_status_sefaz: retornoProvedor.codigo_status_sefaz,
          mensagem: retornoProvedor.motivo_status,
          error: retornoProvedor.motivo_status,
          campo_invalido: det?.campo ?? null,
          debug_campo: det?.campo ?? null,
          detalhe_tecnico: det
            ? {
                http_status: det.http_status,
                campo_invalido: det.campo,
                codigo: det.codigo,
                resposta: det.resposta_sanitizada,
              }
            : null,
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
    if (supabaseAdminLog) {
      await registrarLogErroFiscalNfce(supabaseAdminLog, {
        lojaId: lojaIdLog,
        usuarioId: usuarioIdLog,
        pedidoId: pedidoIdLog,
        nivel: "FATAL",
        contexto: "excecao_interna_nfce",
        codigoErro: "INTERNAL_ERR",
        mensagemResumo: `Exceção interna ao emitir NFC-e (pedido=${pedidoIdLog || "n/a"}): ${
          err instanceof Error ? err.message : "Erro desconhecido"
        }`,
        erro: err,
        detalheTecnico: {
          pedido_id: pedidoIdLog,
          erro: err instanceof Error ? err.message : String(err),
        },
      });
    }
    return new Response(
      JSON.stringify({
        sucesso: false,
        error: MENSAGEM_ERRO_FISCAL_GENERICA,
        mensagem: MENSAGEM_ERRO_FISCAL_GENERICA,
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
