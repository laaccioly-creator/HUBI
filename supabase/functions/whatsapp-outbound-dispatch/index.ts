// Supabase Edge Function: whatsapp-outbound-dispatch
// Motor Híbrido de Notificações WhatsApp (Cloud API + Carteira Pré-Paga + Fallback Manual)
// Deploy: npx supabase functions deploy whatsapp-outbound-dispatch

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolverCredenciaisMetaSaida } from "../_shared/whatsappMetaConfig.ts";
import { registrarLogEdge } from "../_shared/sistemaLogs.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

interface DisparoPayload {
  loja_id: string;
  cliente_id?: string | null;
  pedido_id?: string | null;
  usuario_id?: string | null;
  telefone_destino: string;
  mensagem_texto?: string;
  mensagem?: string;
  evento_gatilho: string;
  descricao_auditoria?: string;
  template_nome?: string | null;
  template_idioma?: string | null;
  template_parametros?: string[];
}

interface TemplateResolvido {
  nome: string;
  idioma: string;
  tipoEvento: "pedido_confirmado" | "agendamento" | "notificacao_geral";
}

interface ResultadoEnvioMetaGraph {
  ok: boolean;
  messageId: string | null;
  codigoMeta: number | null;
  detalheErro: string | null;
}

const JANELA_24H_MS = 24 * 60 * 60 * 1000;

function sanitizarParametroTemplate(valor: string, fallback: string, maxLen = 200): string {
  const limpo = String(valor || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_`~]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const efetivo = limpo || fallback;
  return efetivo.slice(0, maxLen);
}

function resolverTemplateParaEvento(
  eventoGatilho: string,
  templateNomeExplicito?: string | null,
  templateIdiomaExplicito?: string | null
): TemplateResolvido {
  const idioma = (templateIdiomaExplicito || "pt_BR").trim() || "pt_BR";
  const nomeExplicito = (templateNomeExplicito || "").trim();

  if (eventoGatilho === "pedido_confirmado") {
    return {
      nome: nomeExplicito || (Deno.env.get("META_TEMPLATE_PEDIDO_CONFIRMADO") || "hubi_pedido_confirmado").trim(),
      idioma,
      tipoEvento: "pedido_confirmado",
    };
  }

  if (
    eventoGatilho === "agendamento_criado" ||
    eventoGatilho === "agenda_combo_confirmada" ||
    eventoGatilho === "lembrete_agendamento" ||
    eventoGatilho === "remanejamento_agenda"
  ) {
    return {
      nome: nomeExplicito || (Deno.env.get("META_TEMPLATE_AGENDAMENTO_CONFIRMADO") || "hubi_agendamento_confirmado").trim(),
      idioma,
      tipoEvento: "agendamento",
    };
  }

  return {
    nome: nomeExplicito || (Deno.env.get("META_TEMPLATE_NOTIFICACAO_PEDIDO") || "hubi_notificacao_pedido").trim(),
    idioma,
    tipoEvento: "notificacao_geral",
  };
}

function construirPayloadTexto(foneMeta: string, texto: string): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: foneMeta,
    type: "text",
    text: { preview_url: false, body: texto },
  };
}

function construirPayloadTemplate(
  foneMeta: string,
  templateNome: string,
  templateIdioma: string,
  parametros: string[]
): Record<string, unknown> {
  return {
    messaging_product: "whatsapp",
    to: foneMeta,
    type: "template",
    template: {
      name: templateNome,
      language: { code: templateIdioma || "pt_BR" },
      components:
        parametros.length > 0
          ? [
              {
                type: "body",
                parameters: parametros.map((p) => ({
                  type: "text",
                  text: p,
                })),
              },
            ]
          : [],
    },
  };
}

function sanitizarMensagemLog(texto: string, foneMeta?: string): string {
  let msg = String(texto || "");
  if (foneMeta) {
    msg = msg.split(foneMeta).join("[telefone]");
  }
  msg = msg.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]");
  return msg.slice(0, 900);
}

async function registrarLogSistema(
  supabaseAdmin: SupabaseClient<any>,
  params: {
    lojaId?: string | null;
    usuarioId?: string | null;
    nivel: "ERROR" | "WARN" | "FATAL" | "INFO";
    contexto: string;
    codigoErro?: string | null;
    mensagem: string;
    erro?: unknown;
    stackTrace?: string | null;
    foneMeta?: string;
  }
): Promise<void> {
  await registrarLogEdge(supabaseAdmin, {
    lojaId: params.lojaId,
    usuarioId: params.usuarioId,
    nivel: params.nivel,
    origem: "whatsapp-outbound-dispatch",
    contexto: params.contexto,
    codigoErro: params.codigoErro,
    mensagem: params.mensagem,
    erro: params.erro,
    stackTrace: params.stackTrace,
    rotaUrl: "/functions/v1/whatsapp-outbound-dispatch",
    redigirValores: params.foneMeta ? [params.foneMeta] : undefined,
  });
}

async function enviarRequisicaoMetaGraph(
  supabaseAdmin: SupabaseClient<any>,
  params: {
    lojaId: string;
    usuarioId?: string | null;
    phoneNumberId: string;
    accessToken: string;
    payload: Record<string, unknown>;
    contextoLog: string;
    modoEnvioTipo: "text" | "template";
    templateNome?: string | null;
    foneMeta: string;
  }
): Promise<ResultadoEnvioMetaGraph> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${params.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(params.payload),
      }
    );

    if (res.ok) {
      const metaJson = await res.json().catch(() => null);
      return {
        ok: true,
        messageId: metaJson?.messages?.[0]?.id || null,
        codigoMeta: null,
        detalheErro: null,
      };
    }

    const errJson = await res.json().catch(() => null);
    const errCodeNum = typeof errJson?.error?.code === "number" ? errJson.error.code : null;
    const errSubcodeNum =
      typeof errJson?.error?.error_subcode === "number" ? errJson.error.error_subcode : null;
    const errMsgRaw =
      errJson?.error?.error_user_msg ||
      errJson?.error?.message ||
      res.statusText ||
      "Falha na Graph API da Meta";

    const codigoErro = errCodeNum !== null ? String(errCodeNum) : `HTTP_${res.status}`;
    const detalheCurto = `HTTP ${res.status}${errCodeNum !== null ? ` (code=${errCodeNum}${errSubcodeNum !== null ? `, subcode=${errSubcodeNum}` : ""})` : ""}: ${String(errMsgRaw).slice(0, 220)}`;
    const infoModo =
      params.modoEnvioTipo === "template" && params.templateNome
        ? `template="${params.templateNome}"`
        : "type=\"text\"";

    await registrarLogSistema(supabaseAdmin, {
      lojaId: params.lojaId,
      usuarioId: params.usuarioId,
      nivel: errCodeNum === 131047 ? "WARN" : "ERROR",
      contexto: params.contextoLog,
      codigoErro,
      mensagem: `Falha Meta Graph API (${infoModo}) - ${detalheCurto}`,
      foneMeta: params.foneMeta,
    });

    return {
      ok: false,
      messageId: null,
      codigoMeta: errCodeNum,
      detalheErro: detalheCurto,
    };
  } catch (err: unknown) {
    const msgRede = err instanceof Error ? err.message : "Erro de rede ao contatar Meta Graph API";
    await registrarLogSistema(supabaseAdmin, {
      lojaId: params.lojaId,
      usuarioId: params.usuarioId,
      nivel: "ERROR",
      contexto: params.contextoLog,
      codigoErro: "NETWORK_ERROR",
      mensagem: `Exceção de rede Meta Graph API (${params.modoEnvioTipo}) - ${msgRede}`,
      erro: err,
      foneMeta: params.foneMeta,
    });
    return {
      ok: false,
      messageId: null,
      codigoMeta: null,
      detalheErro: msgRede.slice(0, 180),
    };
  }
}

function normalizarTelefoneBrasil(telefone: string): string {
  const digitos = (telefone || "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.startsWith("55") && digitos.length >= 12) return digitos;
  return `55${digitos}`;
}

function construirUrlManualWhatsApp(telefone: string, mensagem: string): string {
  const foneNormalizado = normalizarTelefoneBrasil(telefone);
  return `https://api.whatsapp.com/send?phone=${foneNormalizado}&text=${encodeURIComponent(mensagem)}`;
}

interface LojaPermissaoGatilhos {
  whatsapp_auto_ativo?: boolean | null;
  wpp_auto_pedido_confirmado?: boolean | null;
  wpp_auto_pesagem_concluida?: boolean | null;
  wpp_auto_status_separacao?: boolean | null;
  wpp_auto_pronto_retirada?: boolean | null;
  wpp_auto_despacho_rastreio?: boolean | null;
  wpp_auto_pedido_entregue?: boolean | null;
  wpp_auto_recibo_venda?: boolean | null;
  wpp_auto_comprovante_fiado?: boolean | null;
  wpp_auto_vencimento_caderneta?: boolean | null;
  wpp_auto_vencimento_fiado?: boolean | null;
  wpp_auto_agendamento_criado?: boolean | null;
  wpp_auto_lembrete_agendamento?: boolean | null;
  wpp_auto_remanejamento_agenda?: boolean | null;
}

function verificarPermissaoGatilhoWhatsapp(
  loja: LojaPermissaoGatilhos | null | undefined,
  eventoGatilho: string
): boolean {
  if (!loja || !loja.whatsapp_auto_ativo) {
    return false;
  }

  switch (eventoGatilho) {
    case 'pedido_confirmado':
      return loja.wpp_auto_pedido_confirmado ?? true;
    case 'liberacao_pagamento_pesagem':
      return loja.wpp_auto_pesagem_concluida ?? true;
    case 'status_andamento_pedido':
    case 'status_pedido':
      return loja.wpp_auto_status_separacao ?? false;
    case 'pedido_pronto_retirada':
      return loja.wpp_auto_pronto_retirada ?? true;
    case 'despacho_e_rastreio':
    case 'rastreio_despacho':
      return loja.wpp_auto_despacho_rastreio ?? true;
    case 'pedido_entregue_concluido':
      return loja.wpp_auto_pedido_entregue ?? false;
    case 'comprovante_recibo_venda':
    case 'recibo_venda':
      return loja.wpp_auto_recibo_venda ?? false;
    case 'comprovante_fiado_caderneta':
    case 'comprovante_caderneta':
    case 'cobranca_fiado':
    case 'cobranca_caderneta':
      return loja.wpp_auto_comprovante_fiado ?? true;
    case 'lembrete_vencimento_caderneta':
      return loja.wpp_auto_vencimento_caderneta ?? true;
    case 'lembrete_vencimento_fiado':
      return loja.wpp_auto_vencimento_fiado ?? true;
    case 'agendamento_criado':
      return loja.wpp_auto_agendamento_criado ?? true;
    case 'lembrete_agendamento':
      return loja.wpp_auto_lembrete_agendamento ?? true;
    case 'remanejamento_agenda':
      return loja.wpp_auto_remanejamento_agenda ?? true;
    default:
      return true;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  let lojaIdCapturado: string | null = null;
  let usuarioIdCapturado: string | null = null;
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const supabaseAdmin = createClient<any>(supabaseUrl, supabaseServiceKey);

  try {
    const body = (await req.json()) as DisparoPayload;
    const {
      loja_id,
      cliente_id,
      pedido_id,
      usuario_id,
      telefone_destino,
      mensagem_texto,
      mensagem,
      evento_gatilho,
      descricao_auditoria,
      template_nome,
      template_idioma = "pt_BR",
      template_parametros = [],
    } = body;

    lojaIdCapturado = loja_id || null;
    usuarioIdCapturado = usuario_id || null;

    let mensagemTextoEfetiva = (mensagem_texto || mensagem || "").trim();

    if (!loja_id || !telefone_destino || !mensagemTextoEfetiva) {
      return new Response(
        JSON.stringify({
          sucesso: false,
          modoEnvio: "manual_link",
          motivo: "parametros_incompletos",
          urlManual: construirUrlManualWhatsApp(telefone_destino || "", mensagemTextoEfetiva || ""),
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let urlManual = construirUrlManualWhatsApp(telefone_destino, mensagemTextoEfetiva);
    const foneMeta = normalizarTelefoneBrasil(telefone_destino);

    // 1. Carregar dados da loja e parâmetros globais da plataforma
    const [{ data: loja }, { data: configPlat }] = await Promise.all([
      supabaseAdmin
        .from("lojas")
        .select(
          "id, nome_fantasia, whatsapp_auto_ativo, whatsapp_saldo, whatsapp_bonus_expira_em, meta_phone_number_id, meta_access_token, wpp_auto_pedido_confirmado, wpp_auto_pesagem_concluida, wpp_auto_status_separacao, wpp_auto_pronto_retirada, wpp_auto_despacho_rastreio, wpp_auto_pedido_entregue, wpp_auto_recibo_venda, wpp_auto_comprovante_fiado, wpp_auto_vencimento_caderneta, wpp_auto_vencimento_fiado, wpp_auto_agendamento_criado, wpp_auto_lembrete_agendamento, wpp_auto_remanejamento_agenda"
        )
        .eq("id", loja_id)
        .maybeSingle(),
      supabaseAdmin
        .from("configuracoes_plataforma")
        .select("custo_disparo_whatsapp, meta_phone_number_id, meta_access_token")
        .eq("id", 1)
        .maybeSingle(),
    ]);

    if (!loja) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "loja_nao_encontrada",
          custoDebitado: 0,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const tarifaDisparo = Number(configPlat?.custo_disparo_whatsapp ?? 0.15);
    let saldoAtual = Number(loja.whatsapp_saldo ?? 0);

    // PASSO 1: Chave Mestra (whatsapp_auto_ativo) + Gatilho Granular (wpp_auto_*)
    // Obrigatório em TODOS os cenários (inclusive com Meta própria).
    if (!loja.whatsapp_auto_ativo) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "automacao_desligada",
          custoDebitado: 0,
          saldoRestante: saldoAtual,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const flagGatilhoAutorizada = verificarPermissaoGatilhoWhatsapp(loja, evento_gatilho);
    if (!flagGatilhoAutorizada) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "gatilho_desativado",
          custoDebitado: 0,
          saldoRestante: saldoAtual,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // PASSO 2: Resolver Janela de 24h e Dados para Template ANTES de escolher texto vs template
    // (Necessário tanto para Meta Própria quanto para Canal Compartilhado Rubi, pois a Meta
    // bloqueia type: "text" fora da janela de 24h com erro #131047 e exige type: "template")
    let janela24hAberta = false;
    let clienteIdConsultar = cliente_id || null;
    let clienteNomeResolvido = "";
    let pedidoNumeroResolvido: string | number | null = null;
    let pedidoValorTotalResolvido: number | null = null;

    if (pedido_id) {
      const { data: pedDb } = await supabaseAdmin
        .from("pedidos")
        .select("cliente_id, numero_pedido, valor_total, cliente_nome_avulso, forma_pagamento_catalogo, metadados")
        .eq("id", pedido_id)
        .eq("loja_id", loja_id)
        .maybeSingle();
      if (pedDb) {
        if (!clienteIdConsultar && pedDb.cliente_id) {
          clienteIdConsultar = pedDb.cliente_id;
        }
        if (pedDb.numero_pedido != null) {
          pedidoNumeroResolvido = pedDb.numero_pedido;
        }
        if (pedDb.valor_total != null) {
          pedidoValorTotalResolvido = Number(pedDb.valor_total);
        }
        if (pedDb.cliente_nome_avulso) {
          clienteNomeResolvido = String(pedDb.cliente_nome_avulso).trim();
        }

        const formaPgtoDb = String(pedDb.forma_pagamento_catalogo || "").trim().toLowerCase();
        const metaPedDb = (pedDb.metadados || {}) as Record<string, any>;
        const decisaoPgtoDb = String(metaPedDb.decisao_pagamento || "").trim().toLowerCase();
        const tipoEntregaDb = String(metaPedDb.tipo_entrega || "").trim().toLowerCase();
        const ehOnlineDb =
          formaPgtoDb === "mercado_pago" ||
          formaPgtoDb === "pix" ||
          decisaoPgtoDb === "pagar_agora";
        const ehRetiradaDb =
          !ehOnlineDb &&
          (decisaoPgtoDb === "acertar_na_loja" ||
            (tipoEntregaDb === "retirada" && formaPgtoDb !== "caderneta" && formaPgtoDb !== "fiado"));
        const ehEntregaDb =
          !ehOnlineDb &&
          !ehRetiradaDb &&
          (decisaoPgtoDb === "pagar_na_entrega" ||
            ["cartao_credito", "cartao_debito", "dinheiro"].includes(formaPgtoDb));

        if (ehEntregaDb || ehRetiradaDb) {
          const rotuloAto = ehRetiradaDb ? "retirada" : "entrega";
          const mensagemCorrigida = mensagemTextoEfetiva
            .replace(
              /📝\s*(\*?)Pr[ée]-pedido recebido\s*\/\s*Aguardando pagamento/gi,
              `✅ $1Pedido confirmado • Pagamento na ${rotuloAto}`
            )
            .replace(
              /Pr[ée]-pedido recebido\s*\/\s*Aguardando pagamento/gi,
              `Pedido confirmado • Pagamento na ${rotuloAto}`
            )
            .replace(
              /O envio\/separa[çc][ãa]o final ocorrer[aá] conforme a confirma[çc][ãa]o do pagamento\.?/gi,
              `O pagamento será realizado no ato da ${rotuloAto}.`
            );
          if (mensagemCorrigida !== mensagemTextoEfetiva) {
            mensagemTextoEfetiva = mensagemCorrigida;
            urlManual = construirUrlManualWhatsApp(telefone_destino, mensagemTextoEfetiva);
          }
        }
      }
    }

    const digitosTelefone = foneMeta.replace(/^55/, "");
    if (!clienteIdConsultar && digitosTelefone) {
      const { data: cliBusca } = await supabaseAdmin
        .from("clientes")
        .select("id, nome, whatsapp_ultima_interacao_cliente_em")
        .eq("loja_id", loja_id)
        .or(`whatsapp.ilike.%${digitosTelefone}%,telefone.ilike.%${digitosTelefone}%`)
        .limit(1)
        .maybeSingle();
      if (cliBusca) {
        if (cliBusca.id) clienteIdConsultar = cliBusca.id;
        if (!clienteNomeResolvido && cliBusca.nome) {
          clienteNomeResolvido = String(cliBusca.nome).trim();
        }
        if (cliBusca.whatsapp_ultima_interacao_cliente_em) {
          const diffMs = Date.now() - new Date(cliBusca.whatsapp_ultima_interacao_cliente_em).getTime();
          janela24hAberta = diffMs >= 0 && diffMs < JANELA_24H_MS;
        }
      }
    } else if (clienteIdConsultar) {
      const { data: cli } = await supabaseAdmin
        .from("clientes")
        .select("nome, whatsapp_ultima_interacao_cliente_em")
        .eq("loja_id", loja_id)
        .eq("id", clienteIdConsultar)
        .maybeSingle();

      if (cli) {
        if (!clienteNomeResolvido && cli.nome) {
          clienteNomeResolvido = String(cli.nome).trim();
        }
        if (cli.whatsapp_ultima_interacao_cliente_em) {
          const diffMs = Date.now() - new Date(cli.whatsapp_ultima_interacao_cliente_em).getTime();
          janela24hAberta = diffMs >= 0 && diffMs < JANELA_24H_MS;
        }
      }
    }

    if (!janela24hAberta && digitosTelefone) {
      const { data: convBusca } = await supabaseAdmin
        .from("conversas_whatsapp")
        .select("id, nome_cliente")
        .eq("loja_id", loja_id)
        .or(`telefone_cliente.ilike.%${digitosTelefone}%,telefone_cliente.eq.${foneMeta}`)
        .order("ultima_mensagem_em", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (convBusca?.id) {
        if (!clienteNomeResolvido && convBusca.nome_cliente) {
          clienteNomeResolvido = String(convBusca.nome_cliente).trim();
        }
        const { data: ultimaMsgCliente } = await supabaseAdmin
          .from("mensagens_whatsapp")
          .select("created_at")
          .eq("loja_id", loja_id)
          .eq("conversa_id", convBusca.id)
          .eq("remetente", "cliente")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (ultimaMsgCliente?.created_at) {
          const diffMs = Date.now() - new Date(ultimaMsgCliente.created_at).getTime();
          janela24hAberta = diffMs >= 0 && diffMs < JANELA_24H_MS;
        }
      }
    }

    const templateResolvido = resolverTemplateParaEvento(
      evento_gatilho,
      template_nome,
      template_idioma
    );

    const primeiroNomeCliente = sanitizarParametroTemplate(
      clienteNomeResolvido ? clienteNomeResolvido.split(" ")[0] : "",
      "Cliente",
      60
    );
    const nomeLojaFmt = sanitizarParametroTemplate(loja.nome_fantasia || "", "Nossa Loja", 80);
    const resumoLinhaUnica = sanitizarParametroTemplate(mensagemTextoEfetiva, "Atualização do seu atendimento", 240);
    const numPedidoFmt = sanitizarParametroTemplate(
      pedidoNumeroResolvido != null ? `#${pedidoNumeroResolvido}` : "Confirmado",
      "Confirmado",
      40
    );
    const valorTotalFmt = sanitizarParametroTemplate(
      pedidoValorTotalResolvido != null
        ? `R$ ${pedidoValorTotalResolvido.toFixed(2).replace(".", ",")}`
        : "Consulte os detalhes",
      "Consulte os detalhes",
      40
    );

    const parametrosTemplateEfetivos: string[] =
      Array.isArray(template_parametros) && template_parametros.length > 0
        ? template_parametros.map((p) => sanitizarParametroTemplate(String(p || ""), "-", 240))
        : templateResolvido.tipoEvento === "pedido_confirmado"
          ? [primeiroNomeCliente, numPedidoFmt, nomeLojaFmt, valorTotalFmt]
          : [primeiroNomeCliente, nomeLojaFmt, resumoLinhaUnica];

    const payloadTexto = construirPayloadTexto(foneMeta, mensagemTextoEfetiva);
    const payloadTemplate = construirPayloadTemplate(
      foneMeta,
      templateResolvido.nome,
      templateResolvido.idioma,
      parametrosTemplateEfetivos
    );
    const temTemplateExplicito = Boolean((template_nome || "").trim());

    // PASSO 3: Credenciais Próprias da Meta (sem cobrança de saldo nem expiração de bônus no Rubi)
    const lojaPhoneId = (loja.meta_phone_number_id || "").trim();
    const lojaToken = (loja.meta_access_token || "").trim();
    const usaMetaPropria = Boolean(lojaPhoneId && lojaToken);

    if (usaMetaPropria) {
      let resultadoPropria: ResultadoEnvioMetaGraph;
      let motivoPropria = "disparo_meta_propria";

      if (janela24hAberta && !temTemplateExplicito) {
        resultadoPropria = await enviarRequisicaoMetaGraph(supabaseAdmin, {
          lojaId: loja_id,
          usuarioId: usuario_id,
          phoneNumberId: lojaPhoneId,
          accessToken: lojaToken,
          payload: payloadTexto,
          contextoLog: "envio_meta_propria_texto",
          modoEnvioTipo: "text",
          foneMeta,
        });

        // Se a Meta rejeitar texto por janela expirada (#131047), faz fallback imediato para template aprovado
        if (!resultadoPropria.ok && resultadoPropria.codigoMeta === 131047) {
          resultadoPropria = await enviarRequisicaoMetaGraph(supabaseAdmin, {
            lojaId: loja_id,
            usuarioId: usuario_id,
            phoneNumberId: lojaPhoneId,
            accessToken: lojaToken,
            payload: payloadTemplate,
            contextoLog: "envio_meta_propria_template_retry",
            modoEnvioTipo: "template",
            templateNome: templateResolvido.nome,
            foneMeta,
          });
          motivoPropria = "disparo_meta_propria_template";
        }
      } else {
        resultadoPropria = await enviarRequisicaoMetaGraph(supabaseAdmin, {
          lojaId: loja_id,
          usuarioId: usuario_id,
          phoneNumberId: lojaPhoneId,
          accessToken: lojaToken,
          payload: payloadTemplate,
          contextoLog: "envio_meta_propria_template",
          modoEnvioTipo: "template",
          templateNome: templateResolvido.nome,
          foneMeta,
        });
        motivoPropria = "disparo_meta_propria_template";
      }

      if (resultadoPropria.ok) {
        return new Response(
          JSON.stringify({
            sucesso: true,
            modoEnvio: "auto_meta_propria",
            motivo: motivoPropria,
            custoDebitado: 0,
            custoAplicado: 0,
            saldoRestante: saldoAtual,
            saldoAtual,
            messageIdMeta: resultadoPropria.messageId,
            urlManual,
            manualUrl: urlManual,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: "erro_meta_propria",
          detalheErro: resultadoPropria.detalheErro,
          custoDebitado: 0,
          custoAplicado: 0,
          saldoRestante: saldoAtual,
          saldoAtual,
          urlManual,
          manualUrl: urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // PASSO 4 (Canal Compartilhado Rubi): Expiração do Bônus de 7 Dias
    if (loja.whatsapp_bonus_expira_em && saldoAtual > 0) {
      const expiraTimestamp = new Date(loja.whatsapp_bonus_expira_em).getTime();
      if (Date.now() > expiraTimestamp) {
        const { data: recargaExistente } = await supabaseAdmin
          .from("loja_whatsapp_transacoes")
          .select("id")
          .eq("loja_id", loja_id)
          .eq("tipo", "recarga_pix")
          .eq("status_pagamento", "concluido")
          .limit(1)
          .maybeSingle();

        if (!recargaExistente) {
          await supabaseAdmin.from("loja_whatsapp_transacoes").insert({
            loja_id,
            tipo: "expiracao_bonus",
            evento_gatilho: "expiracao_trial_7d",
            valor: -saldoAtual,
            saldo_anterior: saldoAtual,
            saldo_posterior: 0,
            status_pagamento: "concluido",
            descricao: "Expiração automática do crédito bônus de degustação (7 dias)",
          });

          await supabaseAdmin
            .from("lojas")
            .update({ whatsapp_saldo: 0 })
            .eq("id", loja_id);

          saldoAtual = 0;
        }
      }
    }

    const { phoneNumberId, accessToken: metaAccessToken } = resolverCredenciaisMetaSaida(loja, configPlat);
    const possuiCredenciaisCloudApi = Boolean(phoneNumberId && metaAccessToken);

    let erroMetaApiDetalhes: string | null = null;

    // ROTA 1: Janela de 24 Horas Aberta (Custo Zero via Service Conversation)
    if (janela24hAberta && possuiCredenciaisCloudApi && !temTemplateExplicito) {
      const resJanela = await enviarRequisicaoMetaGraph(supabaseAdmin, {
        lojaId: loja_id,
        usuarioId: usuario_id,
        phoneNumberId,
        accessToken: metaAccessToken,
        payload: payloadTexto,
        contextoLog: "envio_meta_janela_24h",
        modoEnvioTipo: "text",
        foneMeta,
      });

      if (resJanela.ok) {
        return new Response(
          JSON.stringify({
            sucesso: true,
            modoEnvio: "auto_janela_24h",
            motivo: "janela_24h_gratuita",
            custoDebitado: 0,
            saldoRestante: saldoAtual,
            messageIdMeta: resJanela.messageId,
            urlManual,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      erroMetaApiDetalhes = resJanela.detalheErro;
    }

    // Fora da Janela de 24h (Disparo Tarifado na Carteira Pré-Paga)
    if (saldoAtual < tarifaDisparo) {
      return new Response(
        JSON.stringify({
          sucesso: true,
          modoEnvio: "manual_link",
          motivo: erroMetaApiDetalhes ? "erro_meta_api" : "saldo_insuficiente",
          detalheErro: erroMetaApiDetalhes,
          custoDebitado: 0,
          saldoRestante: saldoAtual,
          urlManual,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ROTA 2: Disparo Tarifado via Meta Cloud API (Infraestrutura Compartilhada Rubi - sempre via template fora da janela)
    if (possuiCredenciaisCloudApi) {
      const resTarifado = await enviarRequisicaoMetaGraph(supabaseAdmin, {
        lojaId: loja_id,
        usuarioId: usuario_id,
        phoneNumberId,
        accessToken: metaAccessToken,
        payload: payloadTemplate,
        contextoLog: "envio_meta_tarifado",
        modoEnvioTipo: "template",
        templateNome: templateResolvido.nome,
        foneMeta,
      });

      if (resTarifado.ok) {
        const { data: rpcDebito } = await supabaseAdmin.rpc(
          "debitar_saldo_whatsapp_atomico",
          {
            p_loja_id: loja_id,
            p_valor_tarifa: tarifaDisparo,
            p_evento_gatilho: evento_gatilho,
            p_descricao:
              descricao_auditoria ||
              `Disparo automático WhatsApp (${evento_gatilho})`,
            p_pedido_id: pedido_id || null,
            p_cliente_id: cliente_id || null,
            p_usuario_id: usuario_id || null,
          }
        );

        const linhaDebito = Array.isArray(rpcDebito) ? rpcDebito[0] : rpcDebito;
        const novoSaldo = Number(linhaDebito?.saldo_posterior ?? Math.max(0, saldoAtual - tarifaDisparo));

        return new Response(
          JSON.stringify({
            sucesso: true,
            modoEnvio: "auto_tarifado",
            motivo: "disparo_cloud_api_tarifado",
            custoDebitado: tarifaDisparo,
            saldoRestante: novoSaldo,
            messageIdMeta: resTarifado.messageId,
            urlManual,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      erroMetaApiDetalhes = resTarifado.detalheErro;
    }

    // ROTA 3: Fallback Manual Gratuito (Sem Saldo, Automação Desligada ou Sem Cloud API)
    const motivoFallback = erroMetaApiDetalhes
      ? "erro_meta_api"
      : !loja.whatsapp_auto_ativo
        ? "automacao_desligada"
        : saldoAtual < tarifaDisparo
          ? "saldo_insuficiente"
          : "credenciais_cloud_api_ausentes";

    return new Response(
      JSON.stringify({
        sucesso: true,
        modoEnvio: "manual_link",
        motivo: motivoFallback,
        detalheErro: erroMetaApiDetalhes,
        custoDebitado: 0,
        saldoRestante: saldoAtual,
        urlManual,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const mensagemErro = err instanceof Error ? err.message : "Erro interno no motor de disparo.";
    console.error("[whatsapp-outbound-dispatch] Exceção:", mensagemErro);
    await registrarLogSistema(supabaseAdmin, {
      lojaId: lojaIdCapturado,
      usuarioId: usuarioIdCapturado,
      nivel: "FATAL",
      contexto: "excecao_motor",
      codigoErro: "INTERNAL_ERROR",
      mensagem: mensagemErro,
      erro: err,
    });
    return new Response(
      JSON.stringify({
        sucesso: false,
        modoEnvio: "manual_link",
        motivo: "erro_interno",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
