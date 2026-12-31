// Supabase Edge Function: fiscal-emitir-nfe
// Emissão desacoplada de NF-e (modelo 55) com adaptador iNotaFiscal e débito atômico apenas se autorizada em produção.
// Deploy: npx supabase functions deploy fiscal-emitir-nfe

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

interface DestinatarioFallbackInput {
  nome?: string;
  numero_documento?: string;
  inscricao_estadual?: string | null;
  indicador_ie?: number | null;
  endereco_cep?: string;
  endereco_logradouro?: string;
  endereco_numero?: string;
  endereco_complemento?: string | null;
  endereco_bairro?: string;
  endereco_cidade?: string;
  endereco_estado?: string;
}

interface EmitirNfeRequest {
  loja_id: string;
  pedido_id: string;
  destinatario?: DestinatarioFallbackInput;
}

interface DetalheTecnicoLogFiscal {
  http_status: number;
  campo: string | null;
  codigo: string | null;
  resposta_sanitizada: unknown;
}

interface HabilitacaoNfeLogFiscal {
  sucesso: boolean;
  http_status: number;
  codigo: string | null;
  ambiente: string;
  serie: number;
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
  habilitacao_nfe_log?: HabilitacaoNfeLogFiscal;
}

interface DestinatarioResolvido {
  nome: string;
  documento: string;
  indicador_ie: 1 | 2 | 9;
  inscricao_estadual: string | null;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
}

interface AdaptadorProvedorNfe {
  nome: string;
  emitirNfe(params: {
    config: ConfigFiscalPlataformaResolvida;
    loja: Record<string, any>;
    pedido: Record<string, any>;
    destinatario: DestinatarioResolvido;
    itens: Array<Record<string, any>>;
    pagamentos: Array<Record<string, any>>;
    numero: number;
    serie: number;
  }): Promise<ResultadoProvedorFiscal>;
}

function somenteDigitos(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "");
}

function gerarChaveAcessoHomologacaoNfe(cnpjLimpo: string, serie: number, numero: number): string {
  const agora = new Date();
  const uf = "35";
  const aamm = `${String(agora.getFullYear()).slice(-2)}${String(agora.getMonth() + 1).padStart(2, "0")}`;
  const doc14 = (cnpjLimpo || "00000000000000").padStart(14, "0").slice(0, 14);
  const mod = "55";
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
    case "boleto":
      return "boleto";
    case "fiado":
    case "caderneta":
    case "duplicata_mercantil":
      return "duplicata_mercantil";
    default:
      return "dinheiro";
  }
}

function normalizarGtin(raw: unknown): string | null {
  const digitos = somenteDigitos(raw);
  if (digitos.length === 8 || digitos.length === 12 || digitos.length === 13) {
    return digitos;
  }
  return null;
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

function ajustarPagamentosAoTotal(
  pagamentosValidados: Array<{ forma: string; valor_centavos: number }>,
  totalItensCentavos: number
): Array<{ forma: string; valor_centavos: number }> {
  if (pagamentosValidados.length === 0) {
    return [
      {
        forma: "dinheiro",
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

function formatarQuantidadeNfe(raw: unknown): string {
  const num = Number(raw || 1);
  if (!Number.isFinite(num) || num <= 0) return "1";
  const arred = Number(num.toFixed(4));
  return String(arred);
}

function mapearIndicadorIeNfe(indicador: 1 | 2 | 9): "contribuinte" | "isento" | "nao_contribuinte" {
  if (indicador === 1) return "contribuinte";
  if (indicador === 2) return "isento";
  return "nao_contribuinte";
}

async function resolverCodigoMunicipioIbge(
  cep: string
): Promise<{ codigoMunicipio: string | null; municipioFallback: string | null }> {
  const cepLimpo = somenteDigitos(cep);
  if (cepLimpo.length !== 8) {
    return { codigoMunicipio: null, municipioFallback: null };
  }
  try {
    const resp = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) {
      return { codigoMunicipio: null, municipioFallback: null };
    }
    const json = await resp.json().catch(() => null);
    if (!json || json.erro) {
      return { codigoMunicipio: null, municipioFallback: null };
    }
    const ibge = somenteDigitos(json.ibge);
    const municipioFallback =
      typeof json.localidade === "string" && json.localidade.trim().length >= 2
        ? json.localidade.trim()
        : null;
    return {
      codigoMunicipio: /^\d{7}$/.test(ibge) ? ibge : null,
      municipioFallback,
    };
  } catch {
    return { codigoMunicipio: null, municipioFallback: null };
  }
}

const CSOSN_VALIDOS_INOTAFISCAL = new Set(["102", "103", "300", "400", "500"]);
const CSOSN_VALIDOS_MEI = new Set(["102", "300", "400"]);
const CST_ISENTOS_REGIME_NORMAL = new Set(["40", "41", "60"]);

const adaptadorINotaFiscalNfe: AdaptadorProvedorNfe = {
  nome: "inotafiscal",
  async emitirNfe({ config, loja, pedido, destinatario, itens, pagamentos, numero, serie }) {
    const cnpjEmitente = somenteDigitos(loja.numero_documento);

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
      const chaveSimulada = gerarChaveAcessoHomologacaoNfe(cnpjEmitente, serie, numero);
      const protocoloSimulado = `135${String(Date.now()).slice(-12)}`;
      return {
        status: "autorizada",
        codigo_status_sefaz: "100",
        motivo_status:
          "Autorizado o uso da NF-e (Homologação - simulador controlado sem débito)",
        chave_acesso: chaveSimulada,
        protocolo_autorizacao: protocoloSimulado,
        xml_url: null,
        danfe_pdf_url: null,
        qrcode_url: null,
      };
    }

    const { codigoMunicipio, municipioFallback } = await resolverCodigoMunicipioIbge(
      destinatario.cep
    );
    if (!codigoMunicipio) {
      return {
        status: "rejeitada",
        codigo_status_sefaz: "ERR_IBGE",
        motivo_status:
          "CEP ou código de município (IBGE) do cliente não localizado. Revise o CEP e o endereço do cliente e tente novamente.",
        chave_acesso: null,
        protocolo_autorizacao: null,
        xml_url: null,
        danfe_pdf_url: null,
        qrcode_url: null,
        detalhe_tecnico_log: {
          http_status: 422,
          campo: "destinatario.endereco.codigo_municipio",
          codigo: "ERR_IBGE",
          resposta_sanitizada: {
            erro: "Falha ao resolver codigo_municipio IBGE (7 dígitos) via CEP informado.",
            cep_tamanho: destinatario.cep.length,
            uf: destinatario.uf,
          },
        },
      };
    }

    const municipioLimpo = (destinatario.cidade || municipioFallback || "").trim().slice(0, 60);
    const logradouroLimpo = destinatario.logradouro.trim().slice(0, 60);
    const bairroLimpo = destinatario.bairro.trim().slice(0, 60);
    const numeroLimpo = destinatario.numero.trim().slice(0, 60) || "S/N";
    const indicadorIeEnum = mapearIndicadorIeNfe(destinatario.indicador_ie);
    const ieDestLimpa = somenteDigitos(destinatario.inscricao_estadual);

    const destinatarioPayload: Record<string, unknown> = {
      ...(destinatario.documento.length === 14
        ? { cnpj: destinatario.documento }
        : { cpf: destinatario.documento }),
      nome: destinatario.nome.trim().slice(0, 60),
      indicador_ie: indicadorIeEnum,
      ...(indicadorIeEnum === "contribuinte" && /^\d{2,14}$/.test(ieDestLimpa)
        ? { inscricao_estadual: ieDestLimpa }
        : {}),
      endereco: {
        cep: destinatario.cep,
        logradouro: logradouroLimpo.length >= 2 ? logradouroLimpo : `${logradouroLimpo} `.slice(0, 60),
        numero: numeroLimpo,
        ...(destinatario.complemento && destinatario.complemento.trim()
          ? { complemento: destinatario.complemento.trim().slice(0, 60) }
          : {}),
        bairro: bairroLimpo.length >= 2 ? bairroLimpo : `${bairroLimpo} `.slice(0, 60),
        codigo_municipio: codigoMunicipio,
        municipio: municipioLimpo,
        uf: destinatario.uf.slice(0, 2).toUpperCase(),
      },
    };

    const ufEmitente = String(loja.endereco_estado || "").trim().toUpperCase();
    const ufDest = destinatario.uf.slice(0, 2).toUpperCase();
    const operacaoInterestadual =
      ufEmitente.length === 2 && ufDest.length === 2 && ufEmitente !== ufDest;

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
      if (operacaoInterestadual && cfopRaw.startsWith("5")) {
        cfopRaw = `6${cfopRaw.slice(1)}`;
      }
      if (ehMei && csosnFinal === "102") {
        cfopRaw = operacaoInterestadual ? "6102" : "5102";
      }

      const qtdStr = formatarQuantidadeNfe(it.quantidade);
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

    const pagamentosPayload = ajustarPagamentosAoTotal(
      pagamentosValidos,
      totalItensCentavos
    );

    const payloadProvedor: Record<string, unknown> = {
      cnpj_emitente: cnpjEmitente,
      referencia: String(
        pedido.numero_pedido ? `nfe-pedido-${pedido.numero_pedido}` : `nfe-${pedido.id}`
      ).slice(0, 64),
      operacao: "venda",
      natureza_operacao: "VENDA DE MERCADORIA",
      destinatario: destinatarioPayload,
      consumidor_final: indicadorIeEnum !== "contribuinte",
      presenca: "presencial",
      frete: { modalidade: "sem_frete" },
      itens: itensPayload,
      pagamentos: pagamentosPayload,
    };

    const enviarPostNfe = async (idempotencyKeySuffix?: string) => {
      const sufixo = idempotencyKeySuffix ? `-${idempotencyKeySuffix}` : "";
      const idempotencyKey = `hubi-nfe-${pedido.id}${sufixo}`.slice(0, 255);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
        "Idempotency-Key": idempotencyKey,
        Prefer: "wait=20",
      };

      const respPost = await fetch(`${config.apiBaseUrl}/nfe`, {
        method: "POST",
        headers,
        body: JSON.stringify(payloadProvedor),
      });

      const rawTextPost = await respPost.text().catch(() => "");
      let dataPost: Record<string, any> = {};
      if (rawTextPost) {
        try {
          const parsed = JSON.parse(rawTextPost);
          dataPost =
            parsed && typeof parsed === "object"
              ? parsed
              : { raw_body: rawTextPost.slice(0, 1500) };
        } catch {
          dataPost = { raw_body: rawTextPost.slice(0, 1500) };
        }
      }
      return { resp: respPost, data: dataPost };
    };

    let { resp, data } = await enviarPostNfe();
    let habilitacaoLog: HabilitacaoNfeLogFiscal | undefined;

    const detalhesPrimeiroErro =
      resp.status >= 400 ? extrairDetalhesErroProvedorFiscal(data, resp.status) : null;

    if (
      detalhesPrimeiroErro &&
      detalhesPrimeiroErro.codigo.toLowerCase() === "nfe_nao_habilitada"
    ) {
      const ieEmitenteLimpa = somenteDigitos(loja.inscricao_estadual);
      if (cnpjEmitente.length === 14 && /^\d{2,14}$/.test(ieEmitenteLimpa)) {
        const ambientePut = config.ambiente === "producao" ? "producao" : "homologacao";
        const seriePut = Math.min(999, Math.max(0, Math.trunc(Number(serie) || 1)));
        const putResp = await fetch(
          `${config.apiBaseUrl}/empresas/${cnpjEmitente}/nfe`,
          {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${config.apiKey}`,
            },
            body: JSON.stringify({
              inscricao_estadual: ieEmitenteLimpa,
              ambiente: ambientePut,
              serie: seriePut,
            }),
          }
        );

        const putRawText = await putResp.text().catch(() => "");
        let putData: Record<string, any> = {};
        if (putRawText) {
          try {
            const parsedPut = JSON.parse(putRawText);
            putData =
              parsedPut && typeof parsedPut === "object"
                ? parsedPut
                : { raw_body: putRawText.slice(0, 1500) };
          } catch {
            putData = { raw_body: putRawText.slice(0, 1500) };
          }
        }

        const detalhesPut = !putResp.ok
          ? extrairDetalhesErroProvedorFiscal(putData, putResp.status)
          : null;

        habilitacaoLog = {
          sucesso: putResp.ok,
          http_status: putResp.status,
          codigo: detalhesPut?.codigo || (putResp.ok ? "OK" : `HTTP_${putResp.status}`),
          ambiente: ambientePut,
          serie: seriePut,
          resposta_sanitizada: sanitizarObjetoFiscalParaLog(putData),
        };

        if (putResp.ok) {
          console.info(
            "[fiscal-emitir-nfe] Auto-habilitação NF-e concluída:",
            JSON.stringify({
              origem: "fiscal-emitir-nfe",
              http_status: putResp.status,
              ambiente: ambientePut,
              serie: seriePut,
              pedido_id: pedido.id,
              resposta_sanitizada: habilitacaoLog.resposta_sanitizada,
            })
          );
          const reenvio = await enviarPostNfe("hab");
          resp = reenvio.resp;
          data = reenvio.data;
        } else {
          console.error(
            "[fiscal-emitir-nfe] Falha na auto-habilitação NF-e:",
            JSON.stringify({
              origem: "fiscal-emitir-nfe",
              http_status: putResp.status,
              codigo: detalhesPut?.codigo ?? null,
              campo_invalido: detalhesPut?.campo ?? null,
              ambiente: ambientePut,
              serie: seriePut,
              pedido_id: pedido.id,
              resposta_sanitizada: habilitacaoLog.resposta_sanitizada,
            })
          );
          const motivoPutAmigavel = formatarErroFiscalAmigavel({
            campo: detalhesPut?.campo ?? null,
            mensagem: detalhesPut?.mensagem ?? "",
            oQueFazer: detalhesPut?.oQueFazer ?? "",
            codigo: detalhesPut?.codigo || "nfe_nao_habilitada",
            httpStatus: putResp.status,
            tipoDocumento: "NFE",
            origem: "provedor",
          });
          return {
            status: putResp.status >= 400 && putResp.status < 500 ? "rejeitada" : "erro",
            codigo_status_sefaz: String(detalhesPut?.codigo || putResp.status || "ERR").slice(0, 10),
            motivo_status: motivoPutAmigavel,
            chave_acesso: null,
            protocolo_autorizacao: null,
            xml_url: null,
            danfe_pdf_url: null,
            qrcode_url: null,
            habilitacao_nfe_log: habilitacaoLog,
            detalhe_tecnico_log: {
              http_status: putResp.status,
              campo: detalhesPut?.campo ?? null,
              codigo: detalhesPut?.codigo ?? "nfe_nao_habilitada",
              resposta_sanitizada: habilitacaoLog.resposta_sanitizada,
            },
          };
        }
      }
    }

    const situacao = String(data?.situacao || data?.status || "").toLowerCase();
    const docIdRemoto = typeof data?.id === "string" && data.id.trim() ? data.id.trim() : null;
    const xmlUrl =
      data?.xml_url || (docIdRemoto ? `${config.apiBaseUrl}/nfe/${docIdRemoto}/xml` : null);
    const danfePdfUrl =
      data?.danfe_pdf_url ||
      data?.pdf_url ||
      (docIdRemoto ? `${config.apiBaseUrl}/nfe/${docIdRemoto}/pdf` : null);
    const chaveAcesso = data?.chave_acesso ? String(data.chave_acesso).slice(0, 44) : null;
    const protocolo = data?.protocolo ? String(data.protocolo) : null;
    const numeroRetorno =
      data?.numero != null && Number.isFinite(Number(data.numero)) ? Number(data.numero) : null;
    const serieRetorno =
      data?.serie != null && Number.isFinite(Number(data.serie)) ? Number(data.serie) : null;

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
          "NF-e recebida pela iNotaFiscal e aguardando processamento da SEFAZ.",
        chave_acesso: chaveAcesso,
        protocolo_autorizacao: protocolo,
        xml_url: xmlUrl,
        danfe_pdf_url: danfePdfUrl,
        qrcode_url: null,
        numero_retorno: numeroRetorno,
        serie_retorno: serieRetorno,
        ...(habilitacaoLog ? { habilitacao_nfe_log: habilitacaoLog } : {}),
      };
    }

    const autorizada =
      (resp.status === 200 || resp.status === 201) &&
      (situacao === "autorizada" ||
        situacao === "emitida_em_contingencia" ||
        data?.codigo_sefaz === "100");

    if (autorizada) {
      return {
        status: "autorizada",
        codigo_status_sefaz: String(data?.codigo_sefaz || "100"),
        motivo_status: "Autorizado o uso da NF-e",
        chave_acesso: chaveAcesso,
        protocolo_autorizacao: protocolo,
        xml_url: xmlUrl,
        danfe_pdf_url: danfePdfUrl,
        qrcode_url: null,
        numero_retorno: numeroRetorno,
        serie_retorno: serieRetorno,
        ...(habilitacaoLog ? { habilitacao_nfe_log: habilitacaoLog } : {}),
      };
    }

    const detalhesErro = extrairDetalhesErroProvedorFiscal(data, resp.status);
    const motivoAmigavel = formatarErroFiscalAmigavel({
      campo: detalhesErro.campo,
      mensagem: detalhesErro.mensagem,
      oQueFazer: detalhesErro.oQueFazer,
      codigo: detalhesErro.codigo,
      httpStatus: resp.status,
      tipoDocumento: "NFE",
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
      qrcode_url: null,
      numero_retorno: numeroRetorno,
      serie_retorno: serieRetorno,
      ...(habilitacaoLog ? { habilitacao_nfe_log: habilitacaoLog } : {}),
      detalhe_tecnico_log: {
        http_status: resp.status,
        campo: detalhesErro.campo,
        codigo: detalhesErro.codigo,
        resposta_sanitizada: sanitizarObjetoFiscalParaLog(data),
      },
    };
  },
};

function obterAdaptadorProvedorNfe(provedor: string): AdaptadorProvedorNfe {
  switch (provedor.toLowerCase()) {
    case "inotafiscal":
    default:
      return adaptadorINotaFiscalNfe;
  }
}

async function registrarLogErroFiscalNfe(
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
    origem: "fiscal-emitir-nfe",
    contexto: params.contexto,
    codigoErro: params.codigoErro,
    rotaUrl: "/functions/v1/fiscal-emitir-nfe",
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
    const body = (await req.json().catch(() => ({}))) as Partial<EmitirNfeRequest>;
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

    // Idempotência: retorna NF-e já autorizada para o pedido sem reemitir/cobrar
    const { data: docExistente } = await supabaseAdmin
      .from("documentos_fiscais")
      .select("*")
      .eq("loja_id", lojaId)
      .eq("pedido_id", pedidoId)
      .eq("tipo_documento", "NFE")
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
          mensagem: `NF-e #${docExistente.numero} já emitida para este pedido.`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const [configFiscal, lojaRes, pedidoRes] = await Promise.all([
      obterConfigFiscalPlataforma(supabaseAdmin),
      supabaseAdmin
        .from("lojas")
        .select(
          "id, nome_fantasia, razao_social, tipo_documento, numero_documento, endereco_logradouro, endereco_numero, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, modulo_fiscal_ativo, fiscal_saldo, inscricao_estadual, regime_tributario, certificado_digital_storage_path, serie_nfe, ultimo_numero_nfe, aliquota_simples_padrao"
        )
        .eq("id", lojaId)
        .maybeSingle(),
      supabaseAdmin
        .from("pedidos")
        .select(
          "id, loja_id, numero_pedido, valor_total, cliente_id, cliente_nome_avulso, cliente:clientes(id, nome, numero_documento, inscricao_estadual, indicador_ie, endereco_cep, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado), itens:itens_pedido(*, produto:produtos(id, nome, tipo_item, codigo_interno, preco_venda_varejo, codigo_barras, ncm, cest, origem_mercadoria, cfop_padrao, csosn_padrao, unidade_tributavel)), pagamentos:pagamentos_pedido(*, forma_pagamento:formas_pagamento(tipo, nome))"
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
        JSON.stringify({ error: "Pedido não encontrado para emissão da NF-e." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const itensPedido = Array.isArray(pedido.itens) ? pedido.itens : [];
    if (itensPedido.length === 0) {
      const msgSemItens =
        "Este pedido não possui produtos/mercadorias para emissão de NF-e.";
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
        "Este pedido contém apenas serviços. A NF-e (Modelo 55) é exclusiva para venda de produtos/mercadorias; para serviços utilize NFS-e.";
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
        const qtd = Number(formatarQuantidadeNfe(it.quantidade));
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

    // Validação de pendências fiscais da loja (para NF-e exige CNPJ, Certificado A1 e IE; CSC não é obrigatório na NF-e)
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
    }

    if (pendenciasFiscais.length > 0) {
      const msgPendencias = `Complete as configurações do Módulo Fiscal antes de emitir a NF-e: ${pendenciasFiscais.join(", ")}.`;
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

    // Validação obrigatória do destinatário para NF-e (modelo 55)
    const cli = (pedido.cliente && typeof pedido.cliente === "object"
      ? pedido.cliente
      : {}) as Record<string, any>;
    const fallbackDest = body.destinatario || {};

    const destNome = String(cli.nome || fallbackDest.nome || pedido.cliente_nome_avulso || "").trim();
    const destDocumento = somenteDigitos(cli.numero_documento || fallbackDest.numero_documento);
    const destCep = somenteDigitos(cli.endereco_cep || fallbackDest.endereco_cep);
    const destLogradouro = String(cli.endereco_logradouro || fallbackDest.endereco_logradouro || "").trim();
    const destNumero = String(cli.endereco_numero || fallbackDest.endereco_numero || "").trim();
    const destComplemento = String(cli.endereco_complemento || fallbackDest.endereco_complemento || "").trim() || null;
    const destBairro = String(cli.endereco_bairro || fallbackDest.endereco_bairro || "").trim();
    const destCidade = String(cli.endereco_cidade || fallbackDest.endereco_cidade || "").trim();
    const destUf = String(cli.endereco_estado || fallbackDest.endereco_estado || "").trim().toUpperCase();
    const indRaw = Number(cli.indicador_ie ?? fallbackDest.indicador_ie ?? 9);
    const destIndicadorIe: 1 | 2 | 9 = indRaw === 1 || indRaw === 2 ? indRaw : 9;
    const destIe = somenteDigitos(cli.inscricao_estadual ?? fallbackDest.inscricao_estadual) || null;

    const pendenciasDest: string[] = [];
    if (destNome.length < 2) pendenciasDest.push("Nome / Razão Social");
    if (destDocumento.length !== 11 && destDocumento.length !== 14) pendenciasDest.push("CPF ou CNPJ válido");
    if (destCep.length !== 8) pendenciasDest.push("CEP");
    if (!destLogradouro) pendenciasDest.push("Logradouro");
    if (!destNumero) pendenciasDest.push("Número");
    if (!destBairro) pendenciasDest.push("Bairro");
    if (!destCidade) pendenciasDest.push("Cidade");
    if (destUf.length !== 2) pendenciasDest.push("UF");
    if (destDocumento.length === 14 && destIndicadorIe === 1 && !destIe) {
      pendenciasDest.push("Inscrição Estadual do destinatário");
    }

    if (pendenciasDest.length > 0) {
      const msgDest = `Dados obrigatórios do destinatário incompletos para NF-e: ${pendenciasDest.join(", ")}.`;
      return new Response(
        JSON.stringify({
          sucesso: false,
          codigo_erro: "DESTINATARIO_INCOMPLETO",
          pendencias: pendenciasDest,
          error: msgDest,
          mensagem: msgDest,
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const saldoAtual = Number(loja.fiscal_saldo ?? 0);
    if (
      configFiscal.ambiente === "producao" &&
      saldoAtual < configFiscal.custoEmissaoNota
    ) {
      return new Response(
        JSON.stringify({
          error: `Saldo insuficiente na Carteira Fiscal (atual: R$ ${saldoAtual.toFixed(2).replace(".", ",")}). Recarregue via Mercado Pago para emitir em produção.`,
        }),
        { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const serie = Math.max(1, Number(loja.serie_nfe ?? 1));
    const proximoNumero = Math.max(1, Number(loja.ultimo_numero_nfe ?? 0) + 1);

    const adaptador = obterAdaptadorProvedorNfe(configFiscal.provedor);
    const retornoProvedor = await adaptador.emitirNfe({
      config: configFiscal,
      loja,
      pedido,
      destinatario: {
        nome: destNome,
        documento: destDocumento,
        indicador_ie: destIndicadorIe,
        inscricao_estadual: destIe,
        cep: destCep,
        logradouro: destLogradouro,
        numero: destNumero,
        complemento: destComplemento,
        bairro: destBairro,
        cidade: destCidade,
        uf: destUf,
      },
      itens: itensMercadoria,
      pagamentos: Array.isArray(pedido.pagamentos) ? pedido.pagamentos : [],
      numero: proximoNumero,
      serie,
    });

    if (retornoProvedor.habilitacao_nfe_log) {
      const hab = retornoProvedor.habilitacao_nfe_log;
      await registrarLogErroFiscalNfe(supabaseAdmin, {
        lojaId,
        usuarioId: usuarioVinculo.id,
        pedidoId,
        ambiente: hab.ambiente,
        nivel: hab.sucesso ? "INFO" : "ERROR",
        contexto: "inotafiscal_habilitar_nfe_auto",
        codigoErro: hab.sucesso ? "HTTP_200" : hab.codigo || `HTTP_${hab.http_status}`,
        mensagemResumo: hab.sucesso
          ? `Auto-habilitação NF-e concluída (HTTP ${hab.http_status}, ambiente=${hab.ambiente}, serie=${hab.serie}, pedido=${pedidoId}).`
          : `Auto-habilitação NF-e recusada (HTTP ${hab.http_status}, codigo=${hab.codigo || "n/a"}, ambiente=${hab.ambiente}, serie=${hab.serie}, pedido=${pedidoId}).`,
        detalheTecnico: {
          http_status: hab.http_status,
          sucesso: hab.sucesso,
          codigo: hab.codigo,
          ambiente: hab.ambiente,
          serie: hab.serie,
          pedido_id: pedidoId,
          resposta: hab.resposta_sanitizada,
        },
      });
    }

    const numeroGravado = retornoProvedor.numero_retorno ?? proximoNumero;
    const serieGravada = retornoProvedor.serie_retorno ?? serie;
    const agoraIso = new Date().toISOString();
    const { data: documentoSalvo, error: erroDoc } = await supabaseAdmin
      .from("documentos_fiscais")
      .insert({
        loja_id: lojaId,
        pedido_id: pedidoId,
        tipo_documento: "NFE",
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
        JSON.stringify({ error: "Falha ao gravar o documento fiscal NF-e no banco de dados." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (
      retornoProvedor.status === "autorizada" ||
      retornoProvedor.status === "processando" ||
      retornoProvedor.status === "rejeitada"
    ) {
      await supabaseAdmin
        .from("lojas")
        .update({ ultimo_numero_nfe: numeroGravado })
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
        p_tipo: "consumo_nfe",
        p_descricao: `Emissão NF-e #${numeroGravado} (Pedido #${pedido.numero_pedido})`,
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
          "[fiscal-emitir-nfe] Erro provedor fiscal:",
          JSON.stringify({
            origem: "fiscal-emitir-nfe",
            http_status: det.http_status,
            codigo: det.codigo,
            campo_invalido: det.campo,
            pedido_id: pedidoId,
            loja_id: lojaId,
            ambiente: configFiscal.ambiente,
            resposta_sanitizada: det.resposta_sanitizada,
          })
        );
        await registrarLogErroFiscalNfe(supabaseAdmin, {
          lojaId,
          usuarioId: usuarioVinculo.id,
          pedidoId,
          ambiente: configFiscal.ambiente,
          contexto: "inotafiscal_erro_emissao_nfe",
          codigoErro: det.codigo || `HTTP_${det.http_status}`,
          mensagemResumo: `NF-e rejeitada (HTTP ${det.http_status}, campo=${det.campo || "n/a"}, pedido=${pedidoId}, ambiente=${configFiscal.ambiente}): ${retornoProvedor.motivo_status}`,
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
      "[fiscal-emitir-nfe] Erro interno:",
      err instanceof Error ? err.message : "Erro"
    );
    if (supabaseAdminLog) {
      await registrarLogErroFiscalNfe(supabaseAdminLog, {
        lojaId: lojaIdLog,
        usuarioId: usuarioIdLog,
        pedidoId: pedidoIdLog,
        nivel: "FATAL",
        contexto: "excecao_interna_nfe",
        codigoErro: "INTERNAL_ERR",
        mensagemResumo: `Exceção interna ao emitir NF-e (pedido=${pedidoIdLog || "n/a"}): ${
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
