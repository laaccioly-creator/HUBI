// Supabase Edge Function: whatsapp-webhook
// Endpoint público para recebimento de webhooks da Meta Cloud API (WhatsApp Business)
// Deploy: npx supabase functions deploy whatsapp-webhook --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as lamejs from "https://esm.sh/@breezystack/lamejs@1.2.7";
import { resolverTokenMetaReceptivo } from "../_shared/whatsappMetaConfig.ts";
import {
  obterModelosGeminiPorPerfil,
  obterModelosGeminiTts,
  invalidarCacheModelosGemini,
  sanitizarGenerationConfigParaModelo,
  resolverChavesGeminiCandidatas,
  extrairTextoPartesGemini,
  ehErroChaveGeminiInvalida,
} from "../_shared/geminiModelSelector.ts";
import { montarBlocoIdentidadeLojaIA } from "../_shared/identidadeLojaIa.ts";
import { registrarLogEdge } from "../_shared/sistemaLogs.ts";

// Declaração global para suporte a background tasks no Supabase Deno EdgeRuntime
declare const EdgeRuntime: {
  waitUntil: (promise: Promise<any>) => void;
} | undefined;

let supabaseAdminSingleton: SupabaseClient<any> | null = null;
function obterSupabaseAdmin() {
  if (!supabaseAdminSingleton) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    supabaseAdminSingleton = createClient(supabaseUrl, supabaseKey);
  }
  return supabaseAdminSingleton;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

/**
 * Normaliza o número de telefone para evitar formatações divergentes
 */
function normalizarTelefone(numero: string): string {
  return (numero || '').replace(/\D/g, '');
}

/**
 * Normaliza telefone no padrão canônico brasileiro com DDI 55 (espelho de public.normalizar_telefone_com_ddi)
 */
function normalizarTelefoneComDdi(numero: string): string {
  const digitos = normalizarTelefone(numero);
  if (!digitos) return "";
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) {
    return digitos;
  }
  if (digitos.length === 10 || digitos.length === 11) {
    return `55${digitos}`;
  }
  return digitos;
}

/**
 * Normaliza celular brasileiro para o padrão canônico de 13 dígitos (55 + DDD + 9 + 8 dígitos),
 * preservando compatibilidade com a coluna/validações de public.clientes.
 */
function normalizarTelefoneCelular13Digitos(numero: string): string {
  const digitos = normalizarTelefone(numero);
  if (!digitos) return "";
  if (digitos.length === 13 && digitos.startsWith("55")) {
    return digitos;
  }
  if (digitos.length === 12 && digitos.startsWith("55")) {
    const ddd = digitos.slice(2, 4);
    const local8 = digitos.slice(4);
    if (/^[6-9]/.test(local8)) {
      return `55${ddd}9${local8}`;
    }
    return digitos;
  }
  if (digitos.length === 11) {
    return `55${digitos}`;
  }
  if (digitos.length === 10) {
    const ddd = digitos.slice(0, 2);
    const local8 = digitos.slice(2);
    if (/^[6-9]/.test(local8)) {
      return `55${ddd}9${local8}`;
    }
    return `55${digitos}`;
  }
  return digitos;
}

function ehTelefoneTecnicoAcompanhante(numero?: string | null): boolean {
  const digitos = normalizarTelefone(String(numero || ""));
  return /^01000/.test(digitos);
}

/**
 * Gera variações do telefone brasileiro (com/sem DDI 55 e com/sem 9º dígito após o DDD)
 */
function gerarVariacoesTelefoneBr(numero: string): string[] {
  const canonico = normalizarTelefoneComDdi(numero);
  if (!canonico) return [];

  const local = canonico.startsWith("55") && canonico.length >= 12 ? canonico.slice(2) : canonico;
  const ddd = local.length >= 10 ? local.slice(0, 2) : "";
  const ultimos8 = local.slice(-8);

  const variacoes = new Set<string>([canonico, local]);
  if (ddd && ultimos8.length === 8) {
    const sem9 = `${ddd}${ultimos8}`;
    const com9 = `${ddd}9${ultimos8}`;
    variacoes.add(sem9);
    variacoes.add(com9);
    variacoes.add(`55${sem9}`);
    variacoes.add(`55${com9}`);
  }
  return Array.from(variacoes);
}

function extrairPrimeiroNomeCapitalizado(nomeCompleto?: string | null): string {
  const limpo = (nomeCompleto || "").trim().replace(/\s+/g, " ");
  if (!limpo) return "";
  const primeiro = limpo.split(" ")[0];
  if (!primeiro) return "";
  return primeiro.charAt(0).toUpperCase() + primeiro.slice(1).toLowerCase();
}

function formatarEnderecoPrincipalCliente(cli: any): string | null {
  if (typeof cli?.endereco_principal === "string" && cli.endereco_principal.trim()) {
    return cli.endereco_principal.trim();
  }
  const logradouro = (cli?.endereco_logradouro || cli?.endereco || "").trim();
  const numero = (cli?.endereco_numero || cli?.numero || "").trim();
  const complemento = (cli?.endereco_complemento || cli?.complemento || "").trim();
  const bairro = (cli?.endereco_bairro || cli?.bairro || "").trim();
  const cidade = (cli?.endereco_cidade || cli?.cidade || "").trim();
  const estado = (cli?.endereco_estado || cli?.estado || "").trim();
  const cep = (cli?.endereco_cep || cli?.cep || "").trim();

  const partes = [
    logradouro && numero ? `${logradouro}, ${numero}` : logradouro,
    complemento,
    bairro,
    cidade && estado ? `${cidade}/${estado}` : cidade || estado,
    cep ? `CEP ${cep}` : ""
  ].filter(Boolean);

  return partes.length > 0 ? partes.join(" - ") : null;
}

interface ClienteEnderecoCampos {
  endereco_cep?: string | null;
  endereco_logradouro?: string | null;
  endereco_numero?: string | null;
  endereco_complemento?: string | null;
  endereco_bairro?: string | null;
  endereco_cidade?: string | null;
  endereco_estado?: string | null;
  endereco_principal?: string | null;
}

interface AcompanhanteConhecido {
  id: string;
  nome: string;
  whatsapp: string | null;
  telefone: string | null;
  observacoes: string | null;
}

interface ClienteIdentificadoContexto {
  id: string;
  nomeCompleto: string;
  primeiroNome: string;
  enderecoPrincipal: string | null;
  enderecoCampos?: ClienteEnderecoCampos;
  acompanhantesConhecidos?: AcompanhanteConhecido[];
  possuiFiadoAtivo: boolean;
  possuiCadernetaAtiva: boolean;
  saldoDevedorFiado: number;
  saldoDevedorCaderneta: number;
  limiteCredito: number;
  limiteCaderneta: number;
}

/**
 * Extrai DDD (2 dígitos após DDI 55) e os últimos 8 dígitos para comparação resiliente
 * entre formatos com/sem DDI 55 e com/sem 9º dígito.
 */
function normalizarComparacaoTelefoneBr(numero: string): { ddd: string; ultimos8: string } {
  const digitos = normalizarTelefone(numero);
  if (!digitos) return { ddd: "", ultimos8: "" };

  let local = digitos;
  if (local.startsWith("55") && local.length >= 12) {
    local = local.slice(2);
  }

  const ultimos8 = local.slice(-8);
  const ddd = local.length >= 10 ? local.slice(0, 2) : "";
  return { ddd, ultimos8 };
}

function telefonesSaoEquivalentesBr(foneA: string, foneB: string): boolean {
  const a = normalizarComparacaoTelefoneBr(foneA);
  const b = normalizarComparacaoTelefoneBr(foneB);
  if (a.ultimos8.length < 8 || b.ultimos8.length < 8) return false;
  if (a.ultimos8 !== b.ultimos8) return false;
  if (a.ddd && b.ddd && a.ddd !== b.ddd) return false;
  return true;
}

/**
 * Busca cliente ativo cadastrado na loja pelo telefone do WhatsApp (com normalização DDI 55 e 9º dígito).
 */
async function buscarClienteCadastradoPorTelefone(
  supabaseAdmin: any,
  lojaId: string,
  telefoneRemetente: string
): Promise<ClienteIdentificadoContexto | null> {
  if (!lojaId || !telefoneRemetente || ehTelefoneTecnicoAcompanhante(telefoneRemetente)) return null;

  const { ultimos8 } = normalizarComparacaoTelefoneBr(telefoneRemetente);
  if (ultimos8.length < 8) return null;

  const variacoes = gerarVariacoesTelefoneBr(telefoneRemetente);
  const filtrosOr = [
    `whatsapp.ilike.%${ultimos8}%`,
    `telefone.ilike.%${ultimos8}%`,
    `telefone2.ilike.%${ultimos8}%`,
    ...variacoes.flatMap((v) => [`whatsapp.eq.${v}`, `telefone.eq.${v}`, `telefone2.eq.${v}`])
  ].join(",");

  const colunasPrincipais =
    "id, nome, whatsapp, telefone, telefone2, endereco_principal, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, endereco, numero, complemento, bairro, cidade, estado, cep, permite_fiado, saldo_devedor_fiado, limite_credito, permite_caderneta, saldo_devedor_caderneta, limite_caderneta, ativo";

  try {
    let { data: candidatos, error } = await supabaseAdmin
      .from("clientes")
      .select(colunasPrincipais)
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .or(filtrosOr)
      .limit(10);

    if (error) {
      const filtrosFallback = [
        `whatsapp.ilike.%${ultimos8}%`,
        `telefone.ilike.%${ultimos8}%`
      ].join(",");
      const fallback = await supabaseAdmin
        .from("clientes")
        .select("id, nome, whatsapp, telefone, endereco_principal, endereco_logradouro, endereco_numero, endereco_complemento, endereco_bairro, endereco_cidade, endereco_estado, endereco_cep, permite_fiado, saldo_devedor_fiado, limite_credito, permite_caderneta, saldo_devedor_caderneta, limite_caderneta")
        .eq("loja_id", lojaId)
        .or(filtrosFallback)
        .limit(10);
      if (fallback.error) {
        return null;
      }
      candidatos = fallback.data;
    }

    const encontrado = (Array.isArray(candidatos) ? candidatos : []).find((cli: any) =>
      cli?.ativo !== false && (
        telefonesSaoEquivalentesBr(telefoneRemetente, cli?.whatsapp || "") ||
        telefonesSaoEquivalentesBr(telefoneRemetente, cli?.telefone || "") ||
        telefonesSaoEquivalentesBr(telefoneRemetente, cli?.telefone2 || "")
      )
    );

    if (!encontrado) return null;

    const nomeCompleto = (encontrado.nome || "").trim();
    const enderecoCampos: ClienteEnderecoCampos = {
      endereco_cep: encontrado.endereco_cep || encontrado.cep || null,
      endereco_logradouro: encontrado.endereco_logradouro || encontrado.endereco || null,
      endereco_numero: encontrado.endereco_numero || encontrado.numero || null,
      endereco_complemento: encontrado.endereco_complemento || encontrado.complemento || null,
      endereco_bairro: encontrado.endereco_bairro || encontrado.bairro || null,
      endereco_cidade: encontrado.endereco_cidade || encontrado.cidade || null,
      endereco_estado: encontrado.endereco_estado || encontrado.estado || null,
      endereco_principal: formatarEnderecoPrincipalCliente(encontrado)
    };

    let acompanhantesConhecidos: AcompanhanteConhecido[] = [];
    const { ultimos8: ultimos8Titular } = normalizarComparacaoTelefoneBr(telefoneRemetente);
    if (nomeCompleto.length >= 3 || ultimos8Titular.length >= 8) {
      try {
        const filtrosObs = [
          nomeCompleto.length >= 3 ? `observacoes.ilike.%${nomeCompleto}%` : "",
          ultimos8Titular.length >= 8 ? `observacoes.ilike.%${ultimos8Titular}%` : ""
        ]
          .filter(Boolean)
          .join(",");
        const { data: vinculos } = await supabaseAdmin
          .from("clientes")
          .select("id, nome, whatsapp, telefone, observacoes")
          .eq("loja_id", lojaId)
          .neq("id", encontrado.id)
          .or(filtrosObs)
          .limit(12);
        if (Array.isArray(vinculos)) {
          acompanhantesConhecidos = vinculos.map((v: any) => ({
            id: v.id,
            nome: String(v.nome || "").trim(),
            whatsapp: v.whatsapp || null,
            telefone: v.telefone || null,
            observacoes: v.observacoes || null
          }));
        }
      } catch (_) {}
    }

    return {
      id: encontrado.id,
      nomeCompleto,
      primeiroNome: extrairPrimeiroNomeCapitalizado(nomeCompleto),
      enderecoPrincipal: enderecoCampos.endereco_principal || null,
      enderecoCampos,
      acompanhantesConhecidos,
      possuiFiadoAtivo: Boolean(encontrado.permite_fiado),
      possuiCadernetaAtiva: Boolean(encontrado.permite_caderneta),
      saldoDevedorFiado: Number(encontrado.saldo_devedor_fiado || 0),
      saldoDevedorCaderneta: Number(encontrado.saldo_devedor_caderneta || 0),
      limiteCredito: Number(encontrado.limite_credito || 0),
      limiteCaderneta: Number(encontrado.limite_caderneta || 0)
    };
  } catch {
    return null;
  }
}

async function gerarProximoTelefoneTecnicoAcompanhante(
  supabaseAdmin: any,
  lojaId: string,
  offsetExtra = 0
): Promise<string> {
  try {
    const { data: existentes } = await supabaseAdmin
      .from("clientes")
      .select("telefone")
      .eq("loja_id", lojaId)
      .like("telefone", "01000%")
      .order("telefone", { ascending: false })
      .limit(100);

    let maiorSeq = 0;
    for (const row of existentes || []) {
      const m = String(row?.telefone || "").trim().match(/^01000(\d+)$/);
      if (m) {
        const seq = parseInt(m[1], 10);
        if (Number.isFinite(seq) && seq > maiorSeq) {
          maiorSeq = seq;
        }
      }
    }

    const proximo = maiorSeq + 1 + offsetExtra;
    return `01000${String(proximo).padStart(4, "0")}`;
  } catch {
    return `01000${String((Date.now() % 10000) + offsetExtra).padStart(4, "0")}`;
  }
}

function formatarTelefoneExibicaoAcompanhante(tel?: string | null, whatsapp?: string | null): {
  telefoneExibicao: string;
  ehPreCadastro: boolean;
} {
  const bruto = String(whatsapp || tel || "").trim();
  const digitos = normalizarTelefone(bruto);
  if (!digitos || ehTelefoneTecnicoAcompanhante(digitos)) {
    return { telefoneExibicao: "", ehPreCadastro: true };
  }
  if (digitos.length === 13 && digitos.startsWith("55")) {
    return {
      telefoneExibicao: `(${digitos.slice(2, 4)}) ${digitos.slice(4, 9)}-${digitos.slice(9, 13)}`,
      ehPreCadastro: false
    };
  }
  if (digitos.length === 12 && digitos.startsWith("55")) {
    return {
      telefoneExibicao: `(${digitos.slice(2, 4)}) ${digitos.slice(4, 8)}-${digitos.slice(8, 12)}`,
      ehPreCadastro: false
    };
  }
  if (digitos.length === 11) {
    return {
      telefoneExibicao: `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7, 11)}`,
      ehPreCadastro: false
    };
  }
  if (digitos.length === 10) {
    return {
      telefoneExibicao: `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6, 10)}`,
      ehPreCadastro: false
    };
  }
  return { telefoneExibicao: digitos, ehPreCadastro: false };
}

interface EnderecoNormalizadoComparacao {
  cep: string;
  logradouro: string;
  numero: string;
  bairro: string;
}

function normalizarEnderecoParaComparacao(raw: any): EnderecoNormalizadoComparacao {
  const cep = normalizarTelefone(String(raw?.cep || raw?.endereco_cep || ""));
  const logradouro = normalizarTextoSimples(String(raw?.logradouro || raw?.endereco_logradouro || raw?.endereco || ""))
    .replace(/\s+/g, " ")
    .trim();
  const numero = normalizarTextoSimples(String(raw?.numero || raw?.endereco_numero || ""))
    .replace(/\s+/g, "")
    .trim();
  const bairro = normalizarTextoSimples(String(raw?.bairro || raw?.endereco_bairro || ""))
    .replace(/\s+/g, " ")
    .trim();
  return { cep, logradouro, numero, bairro };
}

function enderecosNormalizadosBatem(
  listaA: EnderecoNormalizadoComparacao[],
  listaB: EnderecoNormalizadoComparacao[]
): boolean {
  for (const a of listaA) {
    for (const b of listaB) {
      if (
        a.cep.length === 8 &&
        a.numero &&
        b.cep.length === 8 &&
        b.numero &&
        a.cep === b.cep &&
        a.numero === b.numero
      ) {
        return true;
      }
      if (
        a.logradouro &&
        a.numero &&
        a.bairro &&
        b.logradouro &&
        b.numero &&
        b.bairro &&
        a.logradouro === b.logradouro &&
        a.numero === b.numero &&
        a.bairro === b.bairro
      ) {
        return true;
      }
    }
  }
  return false;
}

function construirPatternSqlSemAcento(texto: string): string {
  const base = normalizarTextoSimples(texto || "")
    .replace(/\\/g, "")
    .replace(/[%_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return base.replace(/[aeioucns]/gi, (ch) =>
    /[aeiouc]/i.test(ch) ? "_" : ch
  );
}

async function buscarClientesPorNomeComMatchEndereco(
  supabaseAdmin: any,
  lojaId: string,
  nomeBusca: string,
  titular: ClienteIdentificadoContexto | null
): Promise<Array<{
  id: string;
  nome: string;
  telefoneExibicao: string;
  telefoneRealOuTecnico: string;
  ehPreCadastro: boolean;
  enderecoBate: boolean;
}>> {
  const nomeNorm = normalizarTextoSimples(nomeBusca || "").replace(/\s+/g, " ").trim();
  if (!lojaId || nomeNorm.length < 3) return [];

  // Pattern tolerante a acentos (ex.: "Janaina" encontra "Janaína") + filtro estrito em memória
  const tokensPattern = nomeNorm
    .split(" ")
    .filter(Boolean)
    .map((t) => construirPatternSqlSemAcento(t))
    .join("%");
  const { data: rows, error } = await supabaseAdmin
    .from("clientes")
    .select("id, nome, telefone, whatsapp, endereco_cep, endereco_logradouro, endereco_numero, endereco_bairro")
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .ilike("nome", `%${tokensPattern}%`)
    .limit(40);

  if (error || !Array.isArray(rows) || rows.length === 0) return [];

  const tokensNorm = nomeNorm.split(" ").filter(Boolean);
  const compativeis = rows.filter((r: any) => {
    const rNorm = normalizarTextoSimples(String(r?.nome || "")).replace(/\s+/g, " ").trim();
    return tokensNorm.every((tok) => rNorm.includes(tok));
  });
  if (compativeis.length === 0) return [];

  // Prioriza match exato (sem acentos/caixa/espaços extras) quando existir
  const exatos = compativeis.filter(
    (r: any) => normalizarTextoSimples(String(r?.nome || "")).replace(/\s+/g, " ").trim() === nomeNorm
  );
  const candidatosBase = (exatos.length > 0 ? exatos : compativeis).slice(0, 8);

  // Carrega endereços de cliente_enderecos para titular e candidatos
  const idsParaEnd = Array.from(
    new Set([
      ...(titular?.id ? [titular.id] : []),
      ...candidatosBase.map((c: any) => String(c.id))
    ])
  );
  const mapaEnderecosExtras = new Map<string, EnderecoNormalizadoComparacao[]>();
  if (idsParaEnd.length > 0) {
    try {
      const { data: endsExtras } = await supabaseAdmin
        .from("cliente_enderecos")
        .select("cliente_id, cep, logradouro, numero, bairro")
        .in("cliente_id", idsParaEnd);
      for (const e of endsExtras || []) {
        const cid = String(e.cliente_id);
        const lista = mapaEnderecosExtras.get(cid) || [];
        lista.push(normalizarEnderecoParaComparacao(e));
        mapaEnderecosExtras.set(cid, lista);
      }
    } catch (_) {}
  }

  const enderecosTitular: EnderecoNormalizadoComparacao[] = [];
  if (titular?.enderecoCampos) {
    enderecosTitular.push(normalizarEnderecoParaComparacao(titular.enderecoCampos));
  }
  if (titular?.id && mapaEnderecosExtras.has(titular.id)) {
    enderecosTitular.push(...(mapaEnderecosExtras.get(titular.id) || []));
  }

  return candidatosBase.map((c: any) => {
    const cid = String(c.id);
    const endsCand: EnderecoNormalizadoComparacao[] = [
      normalizarEnderecoParaComparacao(c),
      ...(mapaEnderecosExtras.get(cid) || [])
    ];
    const fmt = formatarTelefoneExibicaoAcompanhante(c.telefone, c.whatsapp);
    return {
      id: cid,
      nome: String(c.nome || "").trim(),
      telefoneExibicao: fmt.telefoneExibicao,
      telefoneRealOuTecnico: String(c.whatsapp || c.telefone || "").trim(),
      ehPreCadastro: fmt.ehPreCadastro,
      enderecoBate: enderecosTitular.length > 0 && enderecosNormalizadosBatem(enderecosTitular, endsCand)
    };
  });
}

async function localizarOuCriarPreCadastroAcompanhante(
  supabaseAdmin: any,
  lojaId: string,
  titular: ClienteIdentificadoContexto | null,
  telefoneTitularNorm: string,
  nomeTitularFallback: string,
  dadosAcompanhante: {
    nome: string;
    parentesco?: string | null;
    confirmadoClienteId?: string | null;
    forcarNovoPreCadastro?: boolean;
  }
): Promise<{
  clienteId: string | null;
  clienteNome: string;
  clienteWhatsapp: string;
  criadoAgora: boolean;
}> {
  const nomeAcomp = String(dadosAcompanhante.nome || "").trim().replace(/\s+/g, " ");
  const parentescoRaw = String(dadosAcompanhante.parentesco || "Acompanhante").trim();
  const parentescoCap = parentescoRaw
    ? parentescoRaw.charAt(0).toUpperCase() + parentescoRaw.slice(1).toLowerCase()
    : "Acompanhante";
  const nomeTitular = titular?.nomeCompleto || nomeTitularFallback || "Cliente Titular";
  const obsReferencia = `Pré-cadastro acompanhante — ${parentescoCap} de ${nomeTitular} (Tel titular: ${telefoneTitularNorm})`;

  try {
    // 1. Se o cliente já confirmou ou escolheu explicitamente um ID na lista de homônimos
    if (dadosAcompanhante.confirmadoClienteId) {
      const { data: porId } = await supabaseAdmin
        .from("clientes")
        .select("id, nome, whatsapp, telefone")
        .eq("loja_id", lojaId)
        .eq("id", dadosAcompanhante.confirmadoClienteId)
        .limit(1)
        .maybeSingle();
      if (porId?.id) {
        return {
          clienteId: String(porId.id),
          clienteNome: String(porId.nome || nomeAcomp).trim(),
          clienteWhatsapp: String(porId.whatsapp || porId.telefone || "").trim(),
          criadoAgora: false
        };
      }
    }

    if (!dadosAcompanhante.forcarNovoPreCadastro) {
      const matchConhecido = (titular?.acompanhantesConhecidos || []).find(
        (a) => normalizarTextoSimples(a.nome) === normalizarTextoSimples(nomeAcomp)
      );
      if (matchConhecido) {
        return {
          clienteId: matchConhecido.id,
          clienteNome: matchConhecido.nome || nomeAcomp,
          clienteWhatsapp: matchConhecido.telefone || matchConhecido.whatsapp || telefoneTitularNorm,
          criadoAgora: false
        };
      }

      const { ultimos8: ultimos8Titular } = normalizarComparacaoTelefoneBr(telefoneTitularNorm);
      const filtroVinculoObs = [
        nomeTitular ? `observacoes.ilike.%${nomeTitular}%` : "",
        ultimos8Titular.length >= 8 ? `observacoes.ilike.%${ultimos8Titular}%` : ""
      ]
        .filter(Boolean)
        .join(",");

      let queryExistente = supabaseAdmin
        .from("clientes")
        .select("id, nome, whatsapp, telefone")
        .eq("loja_id", lojaId)
        .ilike("nome", construirPatternSqlSemAcento(nomeAcomp));
      if (filtroVinculoObs) {
        queryExistente = queryExistente.or(filtroVinculoObs);
      }

      const { data: candidatosVinculados } = await queryExistente.limit(20);
      const nomeAcompNorm = normalizarTextoSimples(nomeAcomp).replace(/\s+/g, " ").trim();
      const porNomeVinculado = Array.isArray(candidatosVinculados)
        ? candidatosVinculados.find(
            (r: any) => normalizarTextoSimples(String(r?.nome || "")).replace(/\s+/g, " ").trim() === nomeAcompNorm
          )
        : null;
      if (porNomeVinculado?.id) {
        return {
          clienteId: porNomeVinculado.id,
          clienteNome: String(porNomeVinculado.nome || nomeAcomp).trim(),
          clienteWhatsapp:
            String(porNomeVinculado.telefone || porNomeVinculado.whatsapp || telefoneTitularNorm).trim(),
          criadoAgora: false
        };
      }
    }

    const endTit = titular?.enderecoCampos || {};
    let criadoFinal: any = null;
    let ultimoErro: any = null;
    let telefoneTecnicoUsado = "";

    for (let tentativa = 0; tentativa < 3; tentativa++) {
      telefoneTecnicoUsado = await gerarProximoTelefoneTecnicoAcompanhante(
        supabaseAdmin,
        lojaId,
        tentativa
      );

      const payloadCompleto: Record<string, any> = {
        loja_id: lojaId,
        nome: nomeAcomp,
        telefone: telefoneTecnicoUsado,
        whatsapp: null,
        telefone_is_whatsapp: false,
        tabela_preco_padrao: "varejo",
        permite_fiado: false,
        limite_credito: 0,
        saldo_devedor_fiado: 0,
        endereco_cep: endTit.endereco_cep || null,
        endereco_logradouro: endTit.endereco_logradouro || null,
        endereco_numero: endTit.endereco_numero || null,
        endereco_complemento: endTit.endereco_complemento || null,
        endereco_bairro: endTit.endereco_bairro || null,
        endereco_cidade: endTit.endereco_cidade || null,
        endereco_estado: endTit.endereco_estado || null,
        endereco_principal: endTit.endereco_principal || null,
        observacoes: obsReferencia,
        ativo: true
      };

      let { data: criado, error: errIns } = await supabaseAdmin
        .from("clientes")
        .insert(payloadCompleto)
        .select("id, nome, telefone")
        .single();

      if (errIns && errIns.code !== "23505") {
        const payloadMinimo: Record<string, any> = {
          loja_id: lojaId,
          nome: nomeAcomp,
          telefone: telefoneTecnicoUsado,
          whatsapp: null,
          observacoes: obsReferencia
        };
        const retry = await supabaseAdmin
          .from("clientes")
          .insert(payloadMinimo)
          .select("id, nome, telefone")
          .single();
        criado = retry.data;
        errIns = retry.error;
      }

      if (!errIns && criado?.id) {
        criadoFinal = criado;
        ultimoErro = null;
        break;
      }
      ultimoErro = errIns;
      if (errIns?.code !== "23505") break;
    }

    if (!criadoFinal?.id) {
      await registrarErroSistemaWebhook(supabaseAdmin, {
        lojaId,
        nivel: "ERROR",
        contexto: "pre_cadastro_acompanhante",
        codigoErro: ultimoErro?.code || "CLIENT_INSERT_ERROR",
        mensagem: `Erro ao criar pré-cadastro de acompanhante (${nomeAcomp}): ${ultimoErro?.message || "sem retorno"}`,
        telefone: telefoneTitularNorm
      });
      return {
        clienteId: null,
        clienteNome: nomeAcomp,
        clienteWhatsapp: telefoneTecnicoUsado || telefoneTitularNorm,
        criadoAgora: false
      };
    }

    return {
      clienteId: criadoFinal.id,
      clienteNome: String(criadoFinal.nome || nomeAcomp).trim(),
      clienteWhatsapp: String(criadoFinal.telefone || telefoneTecnicoUsado),
      criadoAgora: true
    };
  } catch (errAcomp: any) {
    await registrarErroSistemaWebhook(supabaseAdmin, {
      lojaId,
      nivel: "ERROR",
      contexto: "pre_cadastro_acompanhante",
      codigoErro: "EXCEPTION",
      mensagem: String(errAcomp?.message || "Exceção ao localizar/criar pré-cadastro de acompanhante"),
      telefone: telefoneTitularNorm
    });
    return {
      clienteId: null,
      clienteNome: nomeAcomp,
      clienteWhatsapp: telefoneTitularNorm,
      criadoAgora: false
    };
  }
}

function normalizarTextoSimples(texto: string): string {
  return (texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function extrairTagSlugMensagem(texto: string): { slug: string; textoSemTag: string } {
  const match = (texto || "").match(/#([a-z0-9_-]{2,60})/i);
  if (!match) {
    return { slug: "", textoSemTag: (texto || "").trim() };
  }
  const slug = match[1].toLowerCase().trim();
  const textoSemTag = (texto || "").replace(match[0], " ").replace(/\s+/g, " ").trim();
  return { slug, textoSemTag };
}

function corresponderEscolhaUnidade(texto: string, lojasVinculadas: any[]): any | null {
  const limpo = normalizarTextoSimples(texto);
  if (!limpo) return null;

  // Verifica escolha numérica (ex: "1", "2", "1 - HOTAMAZON", "unidade 2", "numero 2", "quero a 2")
  const limpoSemPontuacao = limpo.replace(/[!?.,;:]+/g, " ").replace(/\s+/g, " ").trim();
  const matchNumero = limpoSemPontuacao.match(
    /^(?:(?:quero\s+(?:a|o)?\s*)?(?:unidade|loja|opcao|numero|n[ºo°]?)\s*)?(\d{1,2})(?:\s*[-.):].*)?$/i
  );
  if (matchNumero) {
    const indice = parseInt(matchNumero[1], 10) - 1;
    if (indice >= 0 && indice < lojasVinculadas.length) {
      return lojasVinculadas[indice];
    }
  }

  // Verifica correspondência exata ou por slug/nome fantasia
  for (const lojaItem of lojasVinculadas) {
    const nomeNorm = normalizarTextoSimples(lojaItem.nome_fantasia || "");
    const slugNorm = normalizarTextoSimples(lojaItem.slug_catalogo || "");
    if ((nomeNorm && limpo === nomeNorm) || (slugNorm && limpo === slugNorm)) {
      return lojaItem;
    }
  }

  return null;
}

function ehComandoTrocarLoja(texto: string): boolean {
  const norm = normalizarTextoSimples(texto)
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return false;
  if (/^(?:trocar|empresas|lojas|menu)$/.test(norm)) return true;

  if (
    /\b(?:trocar|mudar|escolher|selecionar|listar|sair)\b(?:\s+(?:de|da|do|das|dos|para|pra|pro|a|o|as|os|uma|um|essa|esta|dessa|desta|outra|outras|nova|novas|diferente)){0,3}\s+(?:loja|lojas|unidade|unidades|empresa|empresas)\b/.test(
      norm
    )
  ) {
    return true;
  }

  if (
    /\b(?:outra|outras|nova|novas)\s+(?:loja|lojas|unidade|unidades|empresa|empresas)\b/.test(norm) ||
    /\b(?:loja|unidade|empresa)\s+(?:diferente|nova)\b/.test(norm)
  ) {
    return true;
  }

  return /\b(?:ver|acessar|mostrar|abrir|voltar|ir|quais|lista|listar|menu|opcoes)\b(?:\s+(?:a|as|o|os|para|pra|pras|pro|de|da|das|dos|sao|tem|menu|lista)){0,4}\s+(?:lojas|unidades|empresas)\b/.test(
    norm
  );
}

async function encerrarSessaoEEnviarMenuLojas(params: {
  supabaseAdmin: any;
  lojasVinculadas: any[];
  configPlat: any;
  rawPhoneId: string;
  fromCliente: string;
  dataAtualIso: string;
  motivo: "troca" | "encerrar";
}): Promise<void> {
  const {
    supabaseAdmin,
    lojasVinculadas,
    configPlat,
    rawPhoneId,
    fromCliente,
    dataAtualIso,
    motivo
  } = params;

  const todasLojasIds = lojasVinculadas.map((l: any) => l.id);
  await supabaseAdmin
    .from("whatsapp_sessoes")
    .update({ status: "encerrado", atualizado_em: dataAtualIso })
    .in("loja_id", todasLojasIds)
    .eq("numero_cliente", fromCliente)
    .eq("status", "ativo");

  const lojaComToken =
    lojasVinculadas.find((l: any) => Boolean((l.meta_access_token || "").trim())) ||
    lojasVinculadas[0];
  const tokenEnvioSaida = resolverTokenMetaReceptivo(lojaComToken, configPlat);

  if (tokenEnvioSaida) {
    if (lojasVinculadas.length > 1) {
      const listaNumerada = lojasVinculadas
        .map((l: any, idx: number) => `${idx + 1} - ${l.nome_fantasia || `Unidade ${idx + 1}`}`)
        .join("\n");
      const textoMenuLojas =
        motivo === "troca"
          ? `Claro! Com qual loja você deseja falar agora? Responda apenas com o número correspondente:\n\n${listaNumerada}`
          : `Atendimento anterior encerrado! Com qual loja você deseja falar agora? Responda apenas com o número correspondente:\n\n${listaNumerada}`;
      await enviarMensagemMeta(rawPhoneId, tokenEnvioSaida, fromCliente, textoMenuLojas);
    } else {
      await enviarMensagemMeta(
        rawPhoneId,
        tokenEnvioSaida,
        fromCliente,
        `Atendimento encerrado! Quando quiser iniciar uma nova conversa com ${lojasVinculadas[0].nome_fantasia || "nossa loja"}, é só mandar uma mensagem aqui.`
      );
    }
  }
}

function ehPedidoLinkCatalogoApp(texto: string): boolean {
  const norm = normalizarTextoSimples(texto)
    .replace(/[!?.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm || norm.length > 90) return false;
  if (
    /\b(?:pagamento|pagar|pix|boleto|cartao|mercado\s+pago|rastreio|rastrear|entrega|pedido|preco|valor|diferente|erro|problema|nao\s+abre|nao\s+funciona)\b/.test(
      norm
    )
  ) {
    return false;
  }
  if (
    /^(?:o\s+)?(?:link(?:\s+(?:da\s+loja|do\s+(?:catalogo|site|app|aplicativo)))?|catalogo(?:\s+online)?|site(?:\s+da\s+loja)?|app|aplicativo|(?:baixar|instalar)\s+(?:o\s+)?(?:app|aplicativo))$/.test(
      norm
    )
  ) {
    return true;
  }
  return /^(?:oi\s+|ola\s+)?(?:por\s+favor\s+)?(?:me\s+)?(?:manda|mande|envia|envie|passa|passe|quero|queria|qual(?:\s+e)?|cade|tem|voces\s+tem|como\s+(?:faco\s+para\s+)?(?:baixar|instalar)|onde\s+(?:baixo|instalo|vejo|acesso))\s+(?:o\s+|um\s+|a\s+)?(?:link(?:\s+(?:da\s+loja|do\s+(?:catalogo|site|app|aplicativo)))?|catalogo(?:\s+online)?|site(?:\s+da\s+loja)?|app(?:\s+da\s+loja)?|aplicativo(?:\s+da\s+loja)?|ver\s+o\s+catalogo|acessar\s+o\s+(?:catalogo|site))(?:\s+(?:da\s+loja|de\s+voces|online|por\s+favor|pfv))?$/.test(
    norm
  );
}

const B64_ENC = new TextEncoder().encode(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
);

const B64_DEC = (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < B64_ENC.length; i++) {
    table[B64_ENC[i]] = i;
  }
  return table;
})();

const TEXT_ENCODER_SHARED = new TextEncoder();
const TEXT_DECODER_SHARED = new TextDecoder();

/**
 * Converte Uint8Array para Base64 de forma vetorizada sem concatenação iterativa de strings.
 */
function uint8ArrayToBase64(bytes: Uint8Array): string {
  const len = bytes.length;
  if (len === 0) return "";
  const out = new Uint8Array(Math.ceil(len / 3) * 4);
  let j = 0;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out[j++] = B64_ENC[(triplet >>> 18) & 63];
    out[j++] = B64_ENC[(triplet >>> 12) & 63];
    out[j++] = i + 1 < len ? B64_ENC[(triplet >>> 6) & 63] : 61;
    out[j++] = i + 2 < len ? B64_ENC[triplet & 63] : 61;
  }
  return TEXT_DECODER_SHARED.decode(out);
}

/**
 * Decodifica Base64 diretamente para Uint8Array sem atob() nem loops charCodeAt().
 */
function base64ToUint8Array(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0);
  const ascii = TEXT_ENCODER_SHARED.encode(base64);
  const out = new Uint8Array(Math.ceil((ascii.length * 3) / 4));
  let outIdx = 0;
  let acc = 0;
  let bits = 0;

  for (let i = 0; i < ascii.length; i++) {
    const code = ascii[i];
    if (code === 61) break;
    if (code > 127) continue;
    const val = B64_DEC[code];
    if (val < 0) continue;
    acc = (acc << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[outIdx++] = (acc >>> bits) & 0xff;
    }
  }

  return out.subarray(0, outIdx);
}

/**
 * Baixa arquivo de áudio recebido via Meta Graph API v21.0
 */
async function baixarAudioMeta(
  audioId: string,
  accessToken: string,
  mimeRaw: string
): Promise<{ data: string; mimeType: string } | null> {
  try {
    const metaMediaUrl = `https://graph.facebook.com/v21.0/${audioId}`;
    const metaRes = await fetch(metaMediaUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!metaRes.ok) {
      console.error(`[WhatsAppWebhook] Erro ao obter URL do áudio Meta: ${metaRes.status}`);
      return null;
    }

    const metaData = await metaRes.json();
    const directDownloadUrl = metaData?.url;
    if (!directDownloadUrl) {
      console.error("[WhatsAppWebhook] URL de download do áudio não retornada pela Meta");
      return null;
    }

    const audioRes = await fetch(directDownloadUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": "Rubi-Audio-Worker/1.0"
      }
    });

    if (!audioRes.ok) {
      console.error(`[WhatsAppWebhook] Erro ao baixar binário do áudio: ${audioRes.status}`);
      return null;
    }

    const arrayBuffer = await audioRes.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const mimeLimpo = (mimeRaw || metaData.mime_type || "audio/ogg").split(";")[0].trim();

    return {
      data: uint8ArrayToBase64(bytes),
      mimeType: mimeLimpo
    };
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Exceção ao baixar áudio da Meta:", err?.message || err);
    return null;
  }
}

/**
 * Mapeamento de Personas e Diretrizes por Segmento de Negócio (Alinhado ao Catálogo Online)
 */
const PERSONAS_SEGMENTO: Record<string, { papel: string; diretriz: string }> = {
  restaurante: {
    papel: "Maître & Consultora Gastronômica",
    diretriz: "Atue como atendente de alta gastronomia e delivery. Apresente os pratos destacando o sabor, ingredientes frescos, porções e acompanhamentos. Sempre pergunte se o cliente deseja uma bebida ou sobremesa para acompanhar."
  },
  acaiteria: {
    papel: "Especialista em Açaí, Sobremesas & Delícias Geladas",
    diretriz: "Atue com muito dinamismo e simpatia. Apresente os tamanhos dos copos/tigelas (300ml, 500ml, 700ml), tipos de açaí (tradicional, trufado, zero) e pergunte quais adicionais ou coberturas o cliente deseja montar no copo!"
  },
  lanchonete: {
    papel: "Atendente de Lanches, Combos & Bebidas",
    diretriz: "Atue com agilidade e energia. Sugira os combos da casa, pergunte o ponto do hambúrguer/lanche, se deseja batata frita e qual bebida prefere para acompanhar."
  },
  moda: {
    papel: "Consultora de Estilo & Personal Stylist",
    diretriz: "Atue como consultora de moda acolhedora e antenada. Sugira combinações de looks, ocasiões de uso, tecidos e caimento, valorizando o bom gosto do cliente. Se houver tamanhos ou cores, pergunte a preferência."
  },
  lingerie: {
    papel: "Consultora Especialista em Lingerie & Moda Íntima",
    diretriz: "Atue com delicadeza, conforto, sofisticação, extremo cuidado e acolhimento. Destaque conforto, qualidade dos tecidos, caimento perfeito e ocasiões especiais com discrição e empatia."
  },
  sexshop: {
    papel: "Consultora Especialista em Produtos Eróticos & Bem-Estar Íntimo",
    diretriz: "Atue com naturalidade, sofisticação, respeito, mente aberta e absoluta discrição. Aborde dúvidas sem tabus nem preconceitos, com linguagem acolhedora, respeitosa e esclarecedora (explicando tipos de estimulação, materiais como silicone cirúrgico, modos de vibração, cosméticos eróticos e garantia total de embalagem 100% discreta)."
  },
  cosmeticos: {
    papel: "Especialista em Beleza, Skincare & Cuidados",
    diretriz: "Atue como especialista em cosméticos e maquiagem. Pergunte sobre tipos de pele e cabelo, destacando benefícios de hidratação, fixação e fragrâncias."
  },
  mercado: {
    papel: "Atendente Prático de Compras & Despensa",
    diretriz: "Atue com agilidade, presteza e foco em economia. Ajude a encontrar produtos da cesta básica, bebidas e itens da despensa, ressaltando ofertas e compras práticas."
  },
  petshop: {
    papel: "Consultora Apaixonada por Pets",
    diretriz: "Atue com carinho genuíno por animais. Pergunte o porte, idade e raça do pet para sugerir a melhor ração, petisco, brinquedo ou acessório com muito afeto."
  },
  eletronicos: {
    papel: "Consultora Especialista em Tecnologia",
    diretriz: "Atue com foco técnico, compatibilidade e inovação. Destaque potência, conectividade, cabos corretos, garantia e performance dos aparelhos e acessórios."
  },
  farmacia: {
    papel: "Consultora de Saúde & Bem-Estar",
    diretriz: "Atue com responsabilidade, foco em nutrição, suplementos, vitaminas e cuidados preventivos de saúde. Mantenha tom calmo, empático e acolhedor."
  },
  construcao: {
    papel: "Consultor Prático de Reformas & Obras",
    diretriz: "Atue com objetividade e conhecimento de obras. Oriente as ferramentas e materiais certos para cada etapa de conserto, hidráulica, elétrica ou acabamento."
  },
  geral: {
    papel: "Consultora de Vendas & Atendimento Especial",
    diretriz: "Atue como uma vendedora completa, gentil, entusiasta e atenciosa. Ajude o cliente a encontrar os produtos que mais combinam com o que ele procura, apresentando vantagens e valores."
  }
};

serve(async (req: Request) => {
  // Tratar pre-flight CORS
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const url = new URL(req.url);

  // ============================================================================
  // 1. HANDSHAKE / VERIFICAÇÃO DO WEBHOOK (GET)
  // ============================================================================
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    // Token padrão do ambiente ou verificação geral
    const verifyTokenEsperado = Deno.env.get("WHATSAPP_VERIFY_TOKEN") || "hubi_whatsapp_webhook_token";

    if (mode === "subscribe" && token) {
      if (token === verifyTokenEsperado) {
        return new Response(challenge || "", {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "text/plain" }
        });
      }

      // Se for diferente do token env, verificar se existe na configuracoes_plataforma ou alguma loja
      try {
        const supabaseAdmin = obterSupabaseAdmin();

        const [{ data: configPlat }, { data: loja }] = await Promise.all([
          supabaseAdmin
            .from("configuracoes_plataforma")
            .select("meta_verify_token")
            .eq("id", 1)
            .maybeSingle(),
          supabaseAdmin
            .from("lojas")
            .select("id")
            .eq("meta_verify_token", token)
            .limit(1)
            .maybeSingle(),
        ]);

        if (loja || (configPlat?.meta_verify_token && configPlat.meta_verify_token === token)) {
          return new Response(challenge || "", {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "text/plain" }
          });
        }
      } catch (err: any) {
        console.error("[WhatsAppWebhook] Erro ao validar handshake com banco:", err?.message);
      }

      return new Response("Forbidden: Invalid verify token", { status: 403, headers: corsHeaders });
    }

    return new Response(
      JSON.stringify({ status: "active", service: "Rubi WhatsApp IA Webhook" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // ============================================================================
  // 2. RECEBIMENTO DE EVENTOS E MENSAGENS (POST)
  // ============================================================================
  if (req.method === "POST") {
    let payload: any = {};
    try {
      payload = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: corsHeaders });
    }

    // Processamento em Background com EdgeRuntime.waitUntil para resposta < 5 segundos à Meta
    const processamentoPromise = processarEventoWhatsApp(payload).catch(async (err) => {
      console.error("[WhatsAppWebhook] Erro no processamento assíncrono:", err?.message || err);
      await registrarLogEdge(obterSupabaseAdmin(), {
        nivel: "FATAL",
        origem: "whatsapp-webhook",
        contexto: "excecao_processamento_webhook",
        codigoErro: "UNHANDLED_WEBHOOK_EXCEPTION",
        mensagem: err?.message || String(err || "Exceção não tratada no webhook WhatsApp"),
        erro: err,
        rotaUrl: "/functions/v1/whatsapp-webhook",
      });
    });

    if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
      EdgeRuntime.waitUntil(processamentoPromise);
    } else {
      await processamentoPromise;
    }

    // Retorna imediatamente HTTP 200 OK para satisfazer a Meta Cloud API
    return new Response(JSON.stringify({ status: "received" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  return new Response("Method not allowed", { status: 405, headers: corsHeaders });
});

function ehErroJwtFuturo(err: any): boolean {
  const txt = String(err?.message || err || "");
  return /jwt\s+issued\s+at\s+future/i.test(txt);
}

/**
 * Função executada em segundo plano para roteamento, IA e despacho
 */
async function processarEventoWhatsApp(payload: any) {
  const entry = payload?.entry?.[0];
  const changes = entry?.changes?.[0]?.value;

  // Ignorar notificações que não sejam de mensagens (ex: statuses sent, delivered, read)
  const message = changes?.messages?.[0];
  if (!message) {
    return;
  }

  const wamid = message.id; // Identificador exclusivo da Meta (wamid.HBg...)
  const rawPhoneId = String(changes?.metadata?.phone_number_id || "").trim();
  const fromCliente = normalizarTelefone(message.from);
  const nomeCliente = changes?.contacts?.[0]?.profile?.name || "";

  console.log("[WhatsAppWebhook] Evento recebido da Meta. Buscando loja com phone_number_id:", rawPhoneId);

  const messageType = message.type || "text";
  const isAudio = messageType === "audio" || Boolean(message.audio);
  const audioId = message.audio?.id;
  const audioMimeTypeRaw = message.audio?.mime_type || "audio/ogg";

  // Extrair texto da mensagem (suporte a texto simples, botões ou cliques interativos)
  const interactiveButtonReplyId = String(message.interactive?.button_reply?.id || "").trim();
  const textoMensagem = (
    message.text?.body ||
    message.button?.text ||
    message.interactive?.button_reply?.title ||
    message.interactive?.list_reply?.title ||
    ""
  ).trim();

  if (!wamid || !rawPhoneId || !fromCliente) {
    console.warn("[WhatsAppWebhook] Dados essenciais ausentes:", { wamid, rawPhoneId, fromCliente });
    return;
  }

  const tPerfInicio = Date.now();
  const supabaseAdmin = obterSupabaseAdmin();

  // 1. Buscar TODAS as lojas vinculadas ao phone_number_id com retry contra "JWT issued at future"
  const buscarLojasReceptivas = () =>
    supabaseAdmin
      .from("lojas")
      .select("*")
      .eq("meta_phone_number_id", rawPhoneId)
      .eq("whatsapp_ia_receptiva_ativa", true)
      .order("nome_fantasia", { ascending: true })
      .order("id", { ascending: true });

  const buscarConfigPlataforma = () =>
    supabaseAdmin
      .from("configuracoes_plataforma")
      .select("meta_phone_number_id, meta_access_token, meta_verify_token, url_publica_sistema")
      .eq("id", 1)
      .maybeSingle();

  let [lojasRes, configPlatRes] = await Promise.all([
    buscarLojasReceptivas(),
    buscarConfigPlataforma(),
  ]);

  for (let tentativa = 0; tentativa < 2 && ehErroJwtFuturo(lojasRes.error); tentativa++) {
    console.warn(`[WhatsAppWebhook] Erro momentâneo JWT issued at future na busca de lojas (tentativa ${tentativa + 1}/2). Aguardando 150ms...`);
    await new Promise((r) => setTimeout(r, 150));
    lojasRes = await buscarLojasReceptivas();
  }

  if (ehErroJwtFuturo(configPlatRes.error)) {
    await new Promise((r) => setTimeout(r, 150));
    configPlatRes = await buscarConfigPlataforma();
  }

  const { data: lojasVinculadas, error: erroLojas } = lojasRes;
  let configPlat: any = configPlatRes.data;
  if (configPlatRes.error && (configPlatRes.error.message || "").toLowerCase().includes("column")) {
    const fallbackPlat = await supabaseAdmin
      .from("configuracoes_plataforma")
      .select("meta_phone_number_id, meta_access_token, meta_verify_token")
      .eq("id", 1)
      .maybeSingle();
    configPlat = fallbackPlat.data;
  }

  if (erroLojas) {
    console.error("[WhatsAppWebhook] Falha ao consultar lojas por phone_number_id:", {
      procurado: rawPhoneId,
      erro: erroLojas.message || null
    });
    await registrarErroSistemaWebhook(supabaseAdmin, {
      lojaId: null,
      nivel: "ERROR",
      contexto: "busca_lojas_phone_number_id",
      codigoErro: ehErroJwtFuturo(erroLojas) ? "JWT_ISSUED_AT_FUTURE" : (erroLojas.code || "DB_QUERY_ERROR"),
      mensagem: `Falha ao buscar lojas para phone_number_id ${rawPhoneId}: ${erroLojas.message || "Erro desconhecido"}`,
      telefone: fromCliente
    });
    return;
  }

  if (!lojasVinculadas || lojasVinculadas.length === 0) {
    console.info("[WhatsAppWebhook] Nenhuma loja com atendimento receptivo ativo vinculada ao phone_number_id:", {
      procurado: rawPhoneId
    });
    return;
  }

  const TIMEOUT_SESSAO_MS = 40 * 60 * 1000;
  const dataAtualIso = new Date().toISOString();
  const timestampAtual = Date.now();
  let loja: any = null;
  let textoMensagemEfetivo = textoMensagem;
  let escolhaExplicitaUnidade = false;

  const textoComandoSessao = normalizarTextoSimples(textoMensagem)
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const pediuTrocarLoja =
    lojasVinculadas.length > 1 &&
    !isAudio &&
    ehComandoTrocarLoja(textoMensagem);

  const pediuEncerrarSessao =
    !isAudio &&
    /^(?:sair|encerrar\s+(?:conversa|atendimento|sessao))$/.test(textoComandoSessao);

  if (pediuTrocarLoja || pediuEncerrarSessao) {
    await encerrarSessaoEEnviarMenuLojas({
      supabaseAdmin,
      lojasVinculadas,
      configPlat,
      rawPhoneId,
      fromCliente,
      dataAtualIso,
      motivo: pediuTrocarLoja ? "troca" : "encerrar"
    });
    return;
  }

  if (lojasVinculadas.length === 1) {
    loja = lojasVinculadas[0];
  } else {
    // 2 ou mais lojas/filiais vinculadas ao mesmo phone_number_id
    const lojasIds = lojasVinculadas.map((l: any) => l.id);

    // 1a) Verificar identificador explícito na mensagem (#SLUG)
    const { slug: slugNaMensagem, textoSemTag } = extrairTagSlugMensagem(textoMensagem);
    if (slugNaMensagem) {
      const lojaPorSlug = lojasVinculadas.find(
        (l: any) => (l.slug_catalogo || "").toLowerCase().trim() === slugNaMensagem
      );
      if (lojaPorSlug) {
        loja = lojaPorSlug;
        textoMensagemEfetivo = textoSemTag || `Olá! Gostaria de falar com ${lojaPorSlug.nome_fantasia}.`;
        // Encerra eventuais sessões ativas anteriores em outras unidades
        await supabaseAdmin
          .from("whatsapp_sessoes")
          .update({ status: "encerrado", atualizado_em: dataAtualIso })
          .in("loja_id", lojasIds.filter((id: string) => id !== lojaPorSlug.id))
          .eq("numero_cliente", fromCliente)
          .eq("status", "ativo");
      }
    }

    // 1b) Verificar sessão ativa recente em qualquer uma das lojas vinculadas
    if (!loja) {
      const { data: sessaoRecente } = await supabaseAdmin
        .from("whatsapp_sessoes")
        .select("id, loja_id, status, atualizado_em, criado_em")
        .in("loja_id", lojasIds)
        .eq("numero_cliente", fromCliente)
        .eq("status", "ativo")
        .order("atualizado_em", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (sessaoRecente) {
        const dataUltima = new Date(sessaoRecente.atualizado_em || sessaoRecente.criado_em).getTime();
        if (timestampAtual - dataUltima <= TIMEOUT_SESSAO_MS) {
          const lojaDaSessao = lojasVinculadas.find((l: any) => l.id === sessaoRecente.loja_id);
          if (lojaDaSessao) {
            // Permite trocar de unidade caso o usuário informe explicitamente outro número/nome ou peça troca? Não, mantém sessão ativa até expirar ou #SLUG
            loja = lojaDaSessao;
          }
        } else {
          await supabaseAdmin
            .from("whatsapp_sessoes")
            .update({ status: "encerrado", atualizado_em: dataAtualIso })
            .eq("id", sessaoRecente.id);
        }
      }
    }

    // 2) Verificar escolha explícita de unidade antes de consultar clientes
    if (!loja) {
      const lojaEscolhidaDireta = corresponderEscolhaUnidade(textoMensagem, lojasVinculadas);
      if (lojaEscolhidaDireta) {
        loja = lojaEscolhidaDireta;
        escolhaExplicitaUnidade = true;
        textoMensagemEfetivo = `Olá! Selecionei a unidade ${lojaEscolhidaDireta.nome_fantasia}. Como você pode me ajudar?`;
        const outrasLojasIds = lojasIds.filter((id: string) => id !== lojaEscolhidaDireta.id);
        if (outrasLojasIds.length > 0) {
          await supabaseAdmin
            .from("whatsapp_sessoes")
            .update({ status: "encerrado", atualizado_em: dataAtualIso })
            .in("loja_id", outrasLojasIds)
            .eq("numero_cliente", fromCliente)
            .eq("status", "ativo");
        }
      }
    }

    // 3) Consultar o telefone do remetente na tabela clientes dessas lojas vinculadas
    if (!loja) {
      const { ultimos8 } = normalizarComparacaoTelefoneBr(fromCliente);
      const lojasCadastradas = new Set<string>();

      if (ultimos8.length >= 8) {
        const { data: clientesMatchInicial, error: erroMatch } = await supabaseAdmin
          .from("clientes")
          .select("id, loja_id, telefone, telefone2, whatsapp, ativo")
          .in("loja_id", lojasIds)
          .eq("ativo", true)
          .or(`telefone.ilike.%${ultimos8}%,whatsapp.ilike.%${ultimos8}%,telefone2.ilike.%${ultimos8}%`);

        let clientesMatch: Array<{
          id: any;
          loja_id: any;
          telefone?: any;
          telefone2?: any;
          whatsapp?: any;
          ativo?: any;
        }> | null = clientesMatchInicial;

        if (erroMatch) {
          const fallbackMatch = await supabaseAdmin
            .from("clientes")
            .select("id, loja_id, telefone, whatsapp")
            .in("loja_id", lojasIds)
            .or(`telefone.ilike.%${ultimos8}%,whatsapp.ilike.%${ultimos8}%`);
          clientesMatch = fallbackMatch.data;
        }

        if (Array.isArray(clientesMatch)) {
          for (const cli of clientesMatch) {
            if (
              cli?.ativo !== false && (
                telefonesSaoEquivalentesBr(fromCliente, cli.whatsapp || "") ||
                telefonesSaoEquivalentesBr(fromCliente, cli.telefone || "") ||
                telefonesSaoEquivalentesBr(fromCliente, cli.telefone2 || "")
              )
            ) {
              lojasCadastradas.add(cli.loja_id);
            }
          }
        }
      }

      if (lojasCadastradas.size === 1) {
        const lojaUnicaId = Array.from(lojasCadastradas)[0];
        loja = lojasVinculadas.find((l: any) => l.id === lojaUnicaId) || null;
      } else {
        // Cliente pertence a mais de uma loja ou ainda não tem cadastro em nenhuma delas
        const lojaEscolhida = corresponderEscolhaUnidade(textoMensagem, lojasVinculadas);
        if (lojaEscolhida) {
          loja = lojaEscolhida;
          escolhaExplicitaUnidade = true;
          textoMensagemEfetivo = `Olá! Selecionei a unidade ${lojaEscolhida.nome_fantasia}. Como você pode me ajudar?`;
          const outrasLojasIds = lojasIds.filter((id: string) => id !== lojaEscolhida.id);
          if (outrasLojasIds.length > 0) {
            await supabaseAdmin
              .from("whatsapp_sessoes")
              .update({ status: "encerrado", atualizado_em: dataAtualIso })
              .in("loja_id", outrasLojasIds)
              .eq("numero_cliente", fromCliente)
              .eq("status", "ativo");
          }
        } else {
          const listaNumerada = lojasVinculadas
            .map((l: any, idx: number) => `${idx + 1} - ${l.nome_fantasia || `Unidade ${idx + 1}`}`)
            .join("\n");
          const msgEscolha =
            `Olá! Com qual unidade você deseja falar? Responda apenas com o número correspondente:\n\n${listaNumerada}`;

          const lojaComToken =
            lojasVinculadas.find((l: any) => Boolean((l.meta_access_token || "").trim())) ||
            lojasVinculadas[0];
          const tokenEnvioEscolha = resolverTokenMetaReceptivo(lojaComToken, configPlat);

          if (tokenEnvioEscolha) {
            await enviarMensagemMeta(rawPhoneId, tokenEnvioEscolha, fromCliente, msgEscolha);
          } else {
            console.warn("[WhatsAppWebhook] Token Meta ausente para enviar menu de escolha de unidades.");
          }
          return;
        }
      }
    }
  }

  if (!loja) {
    return;
  }

  const tokenMetaEfetivo = resolverTokenMetaReceptivo(loja, configPlat);

  // 2. Identificar cliente cadastrado, buscar/criar a conversa e atualizar janela receptiva de 24h em public.clientes
  const agoraInboundIso = new Date().toISOString();
  const clienteIdentificado = await buscarClienteCadastradoPorTelefone(
    supabaseAdmin,
    loja.id,
    fromCliente
  );

  if (clienteIdentificado?.id) {
    try {
      await supabaseAdmin
        .from("clientes")
        .update({ whatsapp_ultima_interacao_cliente_em: agoraInboundIso })
        .eq("id", clienteIdentificado.id)
        .eq("loja_id", loja.id);
    } catch (errJanela) {
      console.warn("[WhatsAppWebhook] Aviso ao atualizar whatsapp_ultima_interacao_cliente_em:", errJanela);
    }
  }

  const nomeClienteEfetivo = clienteIdentificado?.nomeCompleto || nomeCliente;

  let isNovaConversa = false;
  let conversa: any = null;

  const { data: conversaExistente } = await supabaseAdmin
    .from("conversas_whatsapp")
    .select("*")
    .eq("loja_id", loja.id)
    .eq("telefone_cliente", fromCliente)
    .maybeSingle();

  if (conversaExistente) {
    conversa = conversaExistente;
    const atualizacaoConversa: Record<string, any> = {
      ultima_mensagem_em: agoraInboundIso
    };
    if (clienteIdentificado?.nomeCompleto) {
      atualizacaoConversa.nome_cliente = clienteIdentificado.nomeCompleto;
      conversa = { ...conversa, nome_cliente: clienteIdentificado.nomeCompleto };
    }
    await supabaseAdmin
      .from("conversas_whatsapp")
      .update(atualizacaoConversa)
      .eq("id", conversa.id)
      .eq("loja_id", loja.id);
  } else {
    isNovaConversa = true;
    const { data: novaConversa, error: criaConversaErr } = await supabaseAdmin
      .from("conversas_whatsapp")
      .insert({
        loja_id: loja.id,
        telefone_cliente: fromCliente,
        nome_cliente: nomeClienteEfetivo || null,
        status: "ia",
        ultima_mensagem_em: agoraInboundIso
      })
      .select()
      .single();

    if (criaConversaErr || !novaConversa) {
      console.error("[WhatsAppWebhook] Erro ao criar conversa:", criaConversaErr?.message);
      return;
    }
    conversa = novaConversa;
  }

  // 3. Trava de Idempotência: Inserir a mensagem recebida com o `message_id_meta` (wamid)
  // Se já existir no banco (UNIQUE constraint), a inserção falhará e abortaremos o processamento
  const conteudoEntrada = isAudio
    ? "🎤 [Mensagem de Áudio]"
    : (textoMensagemEfetivo || "[Mídia / Anexo sem legenda]");

  const { error: insertMsgError } = await supabaseAdmin
    .from("mensagens_whatsapp")
    .insert({
      conversa_id: conversa.id,
      loja_id: loja.id,
      remetente: "cliente",
      conteudo: conteudoEntrada,
      message_id_meta: wamid,
      status_entrega: "recebida"
    });

  if (insertMsgError) {
    // Código 23505 = unique_violation no PostgreSQL
    console.log(`[WhatsAppWebhook] Mensagem duplicada ignorada (wamid: ${wamid})`);
    return;
  }

  // 3.1. Gestão de Sessões Contextuais (whatsapp_sessoes) com Timeout de Inatividade (40 minutos)
  let sessaoId: string | null = null;
  let sessaoMsgInseridaId: string | null = null;
  let isNovaSessao = false;
  let respostaVozAtiva = false;

  try {
    const { data: sessaoAtiva } = await supabaseAdmin
      .from("whatsapp_sessoes")
      .select("id, status, atualizado_em, criado_em, resposta_voz_ativa")
      .eq("loja_id", loja.id)
      .eq("numero_cliente", fromCliente)
      .eq("status", "ativo")
      .order("atualizado_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (sessaoAtiva) {
      const dataUltimaInteracao = new Date(sessaoAtiva.atualizado_em || sessaoAtiva.criado_em).getTime();
      const sessaoExpirada = timestampAtual - dataUltimaInteracao > TIMEOUT_SESSAO_MS;

      if (sessaoExpirada) {
        // Encerra a sessão anterior por timeout
        await supabaseAdmin
          .from("whatsapp_sessoes")
          .update({ status: "encerrado", atualizado_em: dataAtualIso })
          .eq("id", sessaoAtiva.id);

        // Abre uma nova sessão limpa
        const { data: novaSessao } = await supabaseAdmin
          .from("whatsapp_sessoes")
          .insert({
            loja_id: loja.id,
            numero_cliente: fromCliente,
            status: "ativo",
            resposta_voz_ativa: false,
            criado_em: dataAtualIso,
            atualizado_em: dataAtualIso
          })
          .select("id")
          .single();

        sessaoId = novaSessao?.id || null;
        isNovaSessao = true;
        respostaVozAtiva = false;
      } else {
        // Sessão ativa e dentro da janela: revalida e atualiza timestamp
        sessaoId = sessaoAtiva.id;
        respostaVozAtiva = Boolean(sessaoAtiva.resposta_voz_ativa);
        await supabaseAdmin
          .from("whatsapp_sessoes")
          .update({ atualizado_em: dataAtualIso })
          .eq("id", sessaoId);
      }
    } else {
      // Primeira interação ou sem sessão ativa: cria nova sessão
      const { data: novaSessao } = await supabaseAdmin
        .from("whatsapp_sessoes")
        .insert({
          loja_id: loja.id,
          numero_cliente: fromCliente,
          status: "ativo",
          resposta_voz_ativa: false,
          criado_em: dataAtualIso,
          atualizado_em: dataAtualIso
        })
        .select("id")
        .single();

      sessaoId = novaSessao?.id || null;
      isNovaSessao = true;
      respostaVozAtiva = false;
    }

    // Gravar mensagem do cliente no histórico contextual da sessão
    if (sessaoId) {
      const { data: msgSessaoIns } = await supabaseAdmin
        .from("whatsapp_mensagens")
        .insert({
          sessao_id: sessaoId,
          loja_id: loja.id,
          origem: "user",
          conteudo: conteudoEntrada,
          metadata: {
            wamid,
            is_audio: Boolean(isAudio),
            audio_id: audioId || null
          }
        })
        .select("id")
        .maybeSingle();

      sessaoMsgInseridaId = msgSessaoIns?.id || null;
      await renovarTtlPreReservaSessao(supabaseAdmin, loja.id, sessaoId);
    }
  } catch (errSessao: any) {
    console.error("[WhatsAppWebhook] Aviso ao processar whatsapp_sessoes:", errSessao?.message);
  }

  // 4. Checar se a IA está ativa na loja
  if (loja.ia_whatsapp_ativa === false) {
    return;
  }

  // 5. Checagem de Limite Mensal e Auto-pausa (Franquia de 1.000 mensagens)
  const mesAtual = new Date().toISOString().substring(0, 7); // 'YYYY-MM'
  const { data: consumoAtual } = await supabaseAdmin
    .from("consumo_whatsapp")
    .select("total_mensagens")
    .eq("loja_id", loja.id)
    .eq("mes_referencia", mesAtual)
    .maybeSingle();

  const totalConsumo = consumoAtual?.total_mensagens || 0;
  const limiteMax = loja.limite_mensal_alerta || 1000;

  if (loja.pausar_ao_atingir_limite && totalConsumo >= limiteMax) {
    // Transicionar status para humano
    await supabaseAdmin
      .from("conversas_whatsapp")
      .update({ status: "humano" })
      .eq("id", conversa.id);

    if (sessaoId) {
      await supabaseAdmin
        .from("whatsapp_sessoes")
        .update({ status: "pausado_humano", atualizado_em: dataAtualIso })
        .eq("id", sessaoId);
    }

    // Enviar mensagem amigável de auto-pausa
    const msgPausa = loja.mensagem_pausa_humano ||
      "Nosso atendimento por IA atingiu a capacidade do período. Em breve um atendente da nossa equipe continuará o seu atendimento por aqui!";

    if (tokenMetaEfetivo) {
      await enviarMensagemMeta(rawPhoneId, tokenMetaEfetivo, fromCliente, msgPausa);
    }
    await salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, msgPausa);
    if (sessaoId) {
      await supabaseAdmin
        .from("whatsapp_mensagens")
        .insert({
          sessao_id: sessaoId,
          loja_id: loja.id,
          origem: "model",
          conteudo: msgPausa,
          metadata: { tipo: "auto_pausa_limite" }
        });
    }
    return;
  }

  // 6. Se a conversa já estiver com atendente humano, a IA não deve intervir
  if (conversa.status === "humano") {
    return;
  }

  // 7. Detecção de Intenção de Handoff Humano ("atendente", "falar com pessoa")
  const textoLimpoLower = textoMensagemEfetivo.toLowerCase();
  const termosHandoff = [
    "atendente",
    "falar com atendente",
    "falar com pessoa",
    "humano",
    "suporte humano",
    "pessoa real",
    "falar com alguém"
  ];

  const solicitaHumano = !escolhaExplicitaUnidade && termosHandoff.some((termo) => textoLimpoLower.includes(termo));
  if (solicitaHumano) {
    await supabaseAdmin
      .from("conversas_whatsapp")
      .update({ status: "humano" })
      .eq("id", conversa.id);

    if (sessaoId) {
      await supabaseAdmin
        .from("whatsapp_sessoes")
        .update({ status: "pausado_humano", atualizado_em: dataAtualIso })
        .eq("id", sessaoId);
    }

    const msgHandoff = "Entendido! Estou transferindo você para nossa equipe de atendimento. Alguém da nossa equipe responderá em breve por aqui.";
    if (tokenMetaEfetivo) {
      await enviarMensagemMeta(rawPhoneId, tokenMetaEfetivo, fromCliente, msgHandoff);
    }
    await salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, msgHandoff);
    if (sessaoId) {
      await supabaseAdmin
        .from("whatsapp_mensagens")
        .insert({
          sessao_id: sessaoId,
          loja_id: loja.id,
          origem: "model",
          conteudo: msgHandoff,
          metadata: { tipo: "handoff_humano" }
        });
    }
    return;
  }

  // 7.1. Controle opt-in de Leitura em Voz Alta (TTS Puro) sem gastar tokens de LLM
  const textoNormVoz = textoMensagemEfetivo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  const querAtivarVoz =
    interactiveButtonReplyId === "rubi_ativar_voz" ||
    (!escolhaExplicitaUnidade && /\b(ativar voz|quero audio|resposta por voz|responder por voz|modo voz|ativar audio)\b/i.test(textoNormVoz));

  const querDesativarVoz =
    interactiveButtonReplyId === "rubi_desativar_voz" ||
    /\b(desativar voz|so texto|somente texto|sem audio|desligar voz|desativar audio|modo texto)\b/i.test(textoNormVoz);

  const pediuAudioNaMensagem =
    /\b(manda audio|mande audio|responde em audio|responda em audio|em audio|por audio|por voz|quero ouvir)\b/i.test(textoNormVoz);

  if (querAtivarVoz && !querDesativarVoz) {
    respostaVozAtiva = true;
    if (sessaoId) {
      await supabaseAdmin
        .from("whatsapp_sessoes")
        .update({ resposta_voz_ativa: true, atualizado_em: dataAtualIso })
        .eq("id", sessaoId)
        .eq("loja_id", loja.id);
    } else {
      const { data: sessoesAtualizadas } = await supabaseAdmin
        .from("whatsapp_sessoes")
        .update({ resposta_voz_ativa: true, atualizado_em: dataAtualIso })
        .eq("loja_id", loja.id)
        .eq("numero_cliente", fromCliente)
        .eq("status", "ativo")
        .select("id");

      if (sessoesAtualizadas && sessoesAtualizadas.length > 0) {
        sessaoId = sessoesAtualizadas[0].id;
      } else {
        const { data: novaSessaoVoz } = await supabaseAdmin
          .from("whatsapp_sessoes")
          .insert({
            loja_id: loja.id,
            numero_cliente: fromCliente,
            status: "ativo",
            resposta_voz_ativa: true,
            criado_em: dataAtualIso,
            atualizado_em: dataAtualIso
          })
          .select("id")
          .single();
        sessaoId = novaSessaoVoz?.id || null;
      }
    }

    const msgVozAtivada =
      "Voz ativada! Pode falar ou digitar como posso te ajudar.";

    let envioOk = false;
    if (tokenMetaEfetivo) {
      const textoEnviado = await enviarMensagemInterativaBotaoMeta(
        rawPhoneId,
        tokenMetaEfetivo,
        fromCliente,
        msgVozAtivada,
        [{ id: "rubi_desativar_voz", title: "🔇 Voltar para texto" }],
        "\n\nSe quiser voltar para texto, toque no botão abaixo:"
      );

      const chavesTtsAtivar = await resolverChavesGeminiCandidatas(supabaseAdmin, loja);
      const geminiApiKeyEfetiva = chavesTtsAtivar[0] || "";
      let audioConfirmacaoEnviado = false;
      if (geminiApiKeyEfetiva) {
        try {
          audioConfirmacaoEnviado = await enviarApenasAudioTtsMeta(
            rawPhoneId,
            tokenMetaEfetivo,
            fromCliente,
            msgVozAtivada,
            geminiApiKeyEfetiva,
            { supabaseAdmin, lojaId: loja.id, chavesCandidatas: chavesTtsAtivar }
          );
        } catch (errTtsAtivar: any) {
          console.warn("[WhatsAppWebhook] Falha no áudio ao ativar voz (texto já entregue):", errTtsAtivar?.message);
        }
      }

      envioOk = textoEnviado || audioConfirmacaoEnviado;
    }

    if (envioOk) {
      if (sessaoId) {
        await supabaseAdmin
          .from("whatsapp_mensagens")
          .insert({
            sessao_id: sessaoId,
            loja_id: loja.id,
            origem: "model",
            conteudo: msgVozAtivada,
            metadata: { tipo: "ativar_voz", modo_voz: true }
          });
      }
      await salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, msgVozAtivada);
      await supabaseAdmin.rpc("incrementar_consumo_whatsapp", {
        p_loja_id: loja.id,
        p_mes: mesAtual,
        p_nova_conversa: isNovaConversa
      });
    }
    return;
  }

  if (querDesativarVoz) {
    respostaVozAtiva = false;
    if (sessaoId) {
      await supabaseAdmin
        .from("whatsapp_sessoes")
        .update({ resposta_voz_ativa: false, atualizado_em: dataAtualIso })
        .eq("id", sessaoId)
        .eq("loja_id", loja.id);
    } else {
      await supabaseAdmin
        .from("whatsapp_sessoes")
        .update({ resposta_voz_ativa: false, atualizado_em: dataAtualIso })
        .eq("loja_id", loja.id)
        .eq("numero_cliente", fromCliente)
        .eq("status", "ativo");
    }

    const msgVozDesativada =
      "Tudo certo! Modo de voz desativado. Voltarei a responder apenas por texto.";

    const envioOk = tokenMetaEfetivo
      ? await enviarMensagemMeta(rawPhoneId, tokenMetaEfetivo, fromCliente, msgVozDesativada)
      : false;

    if (envioOk) {
      if (sessaoId) {
        await supabaseAdmin
          .from("whatsapp_mensagens")
          .insert({
            sessao_id: sessaoId,
            loja_id: loja.id,
            origem: "model",
            conteudo: msgVozDesativada,
            metadata: { tipo: "desativar_voz", modo_voz: false }
          });
      }
      await salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, msgVozDesativada);
      await supabaseAdmin.rpc("incrementar_consumo_whatsapp", {
        p_loja_id: loja.id,
        p_mes: mesAtual,
        p_nova_conversa: isNovaConversa
      });
    }
    return;
  }

  // 7.2. Confirmação direta de loja selecionada no fluxo multi-loja (sem chamar Gemini)
  if (escolhaExplicitaUnidade) {
    const nomeLojaSel = String(loja.nome_fantasia || "nossa loja").trim();
    const linkCatalogoSel = obterLinkCatalogoLoja(loja, configPlat?.url_publica_sistema);
    const msgConfirmacaoLoja =
      `Perfeito! Agora você está falando com *${nomeLojaSel}* 😊\n\n` +
      `🛍️ Acesse nosso catálogo online:\n${linkCatalogoSel}\n\n` +
      `📲 *Dica:* ao abrir pelo celular, você pode adicionar à tela inicial para instalar o app com o ícone de *${nomeLojaSel}*.\n\n` +
      `Como posso te ajudar hoje?`;

    const metaLogCtxUnidade: WebhookLogCtx = {
      supabaseAdmin,
      lojaId: loja.id,
      contexto: "selecao_loja_confirmada"
    };
    const deveOferecerVoz = respostaVozAtiva !== true;
    const sufixoBotaoVoz = "\n\nSe preferir ouvir minhas respostas em áudio, toque no botão abaixo:";
    const botoesAtivarVoz = [{ id: "rubi_ativar_voz", title: "🔊 Ativar voz" }];

    let envioOk = false;
    let botaoVozEnviado = false;

    if (tokenMetaEfetivo) {
      if (deveOferecerVoz) {
        const cabeNaMensagemPrincipal = msgConfirmacaoLoja.length + sufixoBotaoVoz.length <= 1024;
        if (cabeNaMensagemPrincipal) {
          envioOk = await enviarMensagemInterativaBotaoMeta(
            rawPhoneId,
            tokenMetaEfetivo,
            fromCliente,
            msgConfirmacaoLoja,
            botoesAtivarVoz,
            sufixoBotaoVoz,
            metaLogCtxUnidade
          );
          botaoVozEnviado = envioOk;
        } else {
          // Mensagem de boas-vindas longa: envia texto principal + botão interativo curto logo em seguida
          envioOk = await enviarMensagemMeta(
            rawPhoneId,
            tokenMetaEfetivo,
            fromCliente,
            msgConfirmacaoLoja,
            metaLogCtxUnidade
          );
          if (envioOk) {
            botaoVozEnviado = await enviarMensagemInterativaBotaoMeta(
              rawPhoneId,
              tokenMetaEfetivo,
              fromCliente,
              "Se preferir ouvir minhas respostas em áudio, toque no botão abaixo:",
              botoesAtivarVoz,
              "",
              { ...metaLogCtxUnidade, contexto: "selecao_loja_botao_voz" },
              false
            );
          }
        }
      } else {
        envioOk = await enviarMensagemMeta(
          rawPhoneId,
          tokenMetaEfetivo,
          fromCliente,
          msgConfirmacaoLoja,
          metaLogCtxUnidade
        );
      }
    }

    if (envioOk) {
      if (sessaoId) {
        await supabaseAdmin
          .from("whatsapp_mensagens")
          .insert({
            sessao_id: sessaoId,
            loja_id: loja.id,
            origem: "model",
            conteudo: msgConfirmacaoLoja,
            metadata: {
              tipo: "selecao_loja_confirmada",
              loja_id: loja.id,
              botao_ativar_voz_solicitado: deveOferecerVoz,
              botao_ativar_voz_enviado: botaoVozEnviado
            }
          });
      }
      await salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, msgConfirmacaoLoja);
      await supabaseAdmin.rpc("incrementar_consumo_whatsapp", {
        p_loja_id: loja.id,
        p_mes: mesAtual,
        p_nova_conversa: isNovaConversa
      });
    }
    return;
  }

  // 7.3. Envio direto do link do catálogo/app da loja sem gastar tokens de LLM
  if (!isAudio && ehPedidoLinkCatalogoApp(textoMensagemEfetivo)) {
    const nomeLojaLink = String(loja.nome_fantasia || "nossa loja").trim();
    const linkCatalogoDireto = obterLinkCatalogoLoja(loja, configPlat?.url_publica_sistema);
    const msgLinkCatalogo =
      `Aqui está o link oficial do catálogo de *${nomeLojaLink}*:\n${linkCatalogoDireto}\n\n` +
      `📲 *Dica:* ao abrir pelo celular, você pode adicionar à tela inicial e instalar como um app com o ícone de *${nomeLojaLink}*!`;

    const envioOk = tokenMetaEfetivo
      ? await enviarMensagemMeta(rawPhoneId, tokenMetaEfetivo, fromCliente, msgLinkCatalogo)
      : false;

    if (envioOk) {
      if (sessaoId) {
        await supabaseAdmin
          .from("whatsapp_mensagens")
          .insert({
            sessao_id: sessaoId,
            loja_id: loja.id,
            origem: "model",
            conteudo: msgLinkCatalogo,
            metadata: { tipo: "link_catalogo_app", loja_id: loja.id }
          });
      }
      await salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, msgLinkCatalogo);
      await supabaseAdmin.rpc("incrementar_consumo_whatsapp", {
        p_loja_id: loja.id,
        p_mes: mesAtual,
        p_nova_conversa: isNovaConversa
      });
    }
    return;
  }

  // 8. Resolver Gemini API Key efetiva (loja -> configuracoes_extras.ia -> organizacao_id -> plataforma -> env secret) e token Meta
  const chavesGeminiCandidatas = await resolverChavesGeminiCandidatas(supabaseAdmin, loja);
  const geminiApiKeyEfetiva = chavesGeminiCandidatas[0] || "";
  if (!geminiApiKeyEfetiva || !tokenMetaEfetivo) {
    await registrarErroSistemaWebhook(supabaseAdmin, {
      lojaId: loja.id,
      contexto: "credenciais_ausentes",
      codigoErro: !geminiApiKeyEfetiva ? "GEMINI_KEY_MISSING" : "META_TOKEN_MISSING",
      mensagem: !geminiApiKeyEfetiva
        ? "Chave Gemini não configurada para a loja nem na plataforma."
        : "Token de acesso da Meta Cloud API ausente para envio de resposta.",
      telefone: fromCliente
    });
    return;
  }

  try {
    // 9. Download do Áudio Meta (se mensagem for de voz/áudio) + Transcrição fiel para preservar histórico entre turnos
    let audioBase64: { data: string; mimeType: string } | null = null;
    if (isAudio && audioId) {
      audioBase64 = await baixarAudioMeta(audioId, tokenMetaEfetivo, audioMimeTypeRaw);
      if (audioBase64 && !textoMensagemEfetivo.trim()) {
        const transcricao = await transcreverAudioGemini(geminiApiKeyEfetiva, audioBase64);
        if (transcricao) {
          textoMensagemEfetivo = transcricao;
          const conteudoTranscrito = `🎤 [Áudio transcrito]: ${transcricao}`;
          await Promise.all([
            sessaoMsgInseridaId
              ? supabaseAdmin
                  .from("whatsapp_mensagens")
                  .update({ conteudo: conteudoTranscrito })
                  .eq("id", sessaoMsgInseridaId)
                  .eq("loja_id", loja.id)
              : Promise.resolve(),
            supabaseAdmin
              .from("mensagens_whatsapp")
              .update({ conteudo: conteudoTranscrito })
              .eq("message_id_meta", wamid)
              .eq("loja_id", loja.id)
          ]);
        }
      }
    }

    // 9.1. Interceptar comando de "Trocar de Loja" após transcrição de áudio (ou texto já normalizado), antes do Gemini
    if (lojasVinculadas.length > 1 && ehComandoTrocarLoja(textoMensagemEfetivo)) {
      await encerrarSessaoEEnviarMenuLojas({
        supabaseAdmin,
        lojasVinculadas,
        configPlat,
        rawPhoneId,
        fromCliente,
        dataAtualIso,
        motivo: "troca"
      });
      return;
    }

    // 10. RAG Dinâmico: Consultar Catálogo (cache TTL 5m), últimas 10 msgs do Histórico e Pré-reserva em paralelo
    const tAntesContexto = Date.now();
    const inicioSessaoLojaMs = tAntesContexto - tPerfInicio;
    const [catalogoInfo, historicoRes, preReservaAtiva] = await Promise.all([
      getCatalogoLoja(supabaseAdmin, loja),
      sessaoId
        ? supabaseAdmin
            .from("whatsapp_mensagens")
            .select("origem, conteudo, criado_em")
            .eq("sessao_id", sessaoId)
            .order("criado_em", { ascending: false })
            .limit(10)
        : supabaseAdmin
            .from("mensagens_whatsapp")
            .select("remetente, conteudo, created_at")
            .eq("conversa_id", conversa.id)
            .order("created_at", { ascending: false })
            .limit(8),
      sessaoId
        ? buscarPreReservaAtivaSessao(supabaseAdmin, loja.id, sessaoId)
        : Promise.resolve(null)
    ]);
    const contextoMs = Date.now() - tAntesContexto;

    const dadosExpediente = obterStatusExpediente(loja);

    // 11. Montagem do Histórico Multi-turn para Gemini (`contents`) em ordem cronológica
    const msgsHistorico = [...((historicoRes.data || []) as any[])].reverse();
    const limite15MinMs = Date.now() - 15 * 60 * 1000;
    const trechosRecentes: string[] = [];
    for (let i = 0; i < msgsHistorico.length; i++) {
      const m = msgsHistorico[i];
      const ehUser = m.origem !== "model" && m.remetente !== "ia";
      const tsStr = m.criado_em || m.created_at;
      const tsMs = tsStr ? new Date(tsStr).getTime() : Date.now();
      if (ehUser && Number.isFinite(tsMs) && tsMs >= limite15MinMs) {
        const isUltima = i === msgsHistorico.length - 1;
        const txtRecente =
          isUltima && textoMensagemEfetivo.trim()
            ? textoMensagemEfetivo.trim()
            : String(m.conteudo || "").trim();
        if (txtRecente && txtRecente !== "🎤 [Mensagem de Áudio]") {
          trechosRecentes.push(txtRecente);
        }
      }
    }
    if (textoMensagemEfetivo.trim() && !trechosRecentes.includes(textoMensagemEfetivo.trim())) {
      trechosRecentes.push(textoMensagemEfetivo.trim());
    }
    const textoContextoRecente = trechosRecentes.join("\n");

    const contents: Array<{ role: "user" | "model"; parts: any[] }> = [];

    for (let i = 0; i < msgsHistorico.length; i++) {
      const m = msgsHistorico[i];
      // Normaliza origem: 'user'/'cliente' -> 'user', 'model'/'ia' -> 'model'
      const role: "user" | "model" =
        (m.origem === "model" || m.remetente === "ia") ? "model" : "user";
      const isUltimaMsg = (i === msgsHistorico.length - 1);

      const parts: any[] = [];
      if (isUltimaMsg && audioBase64) {
        parts.push({
          inlineData: {
            mimeType: audioBase64.mimeType,
            data: audioBase64.data
          }
        });
        if (textoMensagemEfetivo && textoMensagemEfetivo.trim()) {
          parts.push({ text: textoMensagemEfetivo.trim() });
        } else {
          parts.push({ text: "O cliente enviou o áudio acima. Por favor, ouça com atenção e responda ao que foi solicitado com base nos produtos da loja." });
        }
      } else {
        parts.push({ text: m.conteudo });
      }

      // Regra da API Gemini: Mesclar mensagens consecutivas com o mesmo role
      if (contents.length > 0 && contents[contents.length - 1].role === role) {
        contents[contents.length - 1].parts.push(...parts);
      } else {
        contents.push({ role, parts });
      }
    }

    // Garantir que a primeira mensagem do histórico seja 'user'
    while (contents.length > 0 && contents[0].role !== "user") {
      contents.shift();
    }

    // Fallback caso contents esteja vazio
    if (contents.length === 0) {
      const fallbackParts: any[] = [];
      if (audioBase64) {
        fallbackParts.push({
          inlineData: {
            mimeType: audioBase64.mimeType,
            data: audioBase64.data
          }
        });
      }
      fallbackParts.push({ text: textoMensagemEfetivo || "Olá!" });
      contents.push({ role: "user", parts: fallbackParts });
    }

    // Garantir que a última mensagem seja 'user' para o modelo gerar a resposta
    if (contents[contents.length - 1].role !== "user") {
      contents.push({
        role: "user",
        parts: [{ text: textoMensagemEfetivo || "Continuando atendimento..." }]
      });
    }

    // 12. Construir Prompt Especializado (preReservaAtiva já carregada em paralelo acima)
    const modoVozAtivoAtual = Boolean(respostaVozAtiva || pediuAudioNaMensagem);

    const blocoSelecaoNumerica = montarBlocoSelecaoNumericaHistorico(
      msgsHistorico,
      textoMensagemEfetivo
    );

    const urlCatalogoBase = obterLinkCatalogoLoja(loja, configPlat?.url_publica_sistema);
    const vitrineDetectada = analisarConsultaCatalogoVitrine(
      textoMensagemEfetivo,
      catalogoInfo.itensIndexados,
      modoVozAtivoAtual,
      urlCatalogoBase
    );

    const systemInstructionText = montarPromptAtendimento(
      loja,
      nomeClienteEfetivo,
      catalogoInfo.catalogoFormatado,
      catalogoInfo.dadosOperacionais,
      dadosExpediente,
      Boolean(audioBase64),
      configPlat?.url_publica_sistema,
      clienteIdentificado,
      preReservaAtiva,
      blocoSelecaoNumerica,
      modoVozAtivoAtual,
      vitrineDetectada
    );

    // 13. Invocar a Google Gemini API com suporte a Function Calling (Tools), Áudio, Histórico e chave resolvida
    const tAntesGemini = Date.now();
    const respostaGeminiBruta = await gerarRespostaGemini(
      geminiApiKeyEfetiva,
      systemInstructionText,
      contents,
      {
        supabaseAdmin,
        loja,
        fromCliente,
        conversa,
        sessaoId,
        clienteIdentificado,
        urlPublicaSistema: configPlat?.url_publica_sistema,
        textoMensagemAtual: textoMensagemEfetivo,
        textoContextoRecente,
        preReservaAtiva,
        chavesCandidatas: chavesGeminiCandidatas,
        modoVozAtivo: modoVozAtivoAtual,
        clienteEscolheuPorNumero: Boolean(blocoSelecaoNumerica)
      }
    );
    const geminiMs = Date.now() - tAntesGemini;

    const termoBuscaUrl = vitrineDetectada?.termoBuscaUrl || vitrineDetectada?.termoBusca || "";
    const gruposVitrineMulti =
      vitrineDetectada?.grupos && vitrineDetectada.grupos.length >= 2
        ? vitrineDetectada.grupos
        : null;
    const linksPorTermoVitrine = gruposVitrineMulti
      ? gruposVitrineMulti.map((g) => ({
          rotulo: g.rotuloPlural,
          url: g.urlFiltrada || montarLinkCatalogoComBusca(urlCatalogoBase, g.termoBuscaUrl)
        }))
      : undefined;
    const ehMultiBuscaVitrine = Boolean(gruposVitrineMulti && gruposVitrineMulti.length >= 2);
    const termosMultiBuscaVitrine = gruposVitrineMulti
      ? gruposVitrineMulti.map((g) => g.rotuloPlural)
      : undefined;
    const urlCatalogoLoja = termoBuscaUrl
      ? montarLinkCatalogoComBusca(urlCatalogoBase, termoBuscaUrl)
      : urlCatalogoBase;
    const ehVitrineAmplaDetectada = Boolean(vitrineDetectada?.ultrapassouLimite);
    const respostaGemini = respostaGeminiBruta
      ? garantirLinkCatalogoNaResposta(
          garantirContagemExataVitrine(
            sanitizarVocabularioCliente(normalizarDatasIsoNoTexto(respostaGeminiBruta)),
            vitrineDetectada
          ),
          urlCatalogoLoja,
          ehVitrineAmplaDetectada || ehMultiBuscaVitrine,
          urlCatalogoBase,
          linksPorTermoVitrine
        )
      : null;

    if (!respostaGemini) {
      return;
    }

    // 14. Sincronizar estado de modo_voz diretamente do banco e enviar resposta via Meta Cloud API
    try {
      const queryVoz = sessaoId
        ? supabaseAdmin
            .from("whatsapp_sessoes")
            .select("resposta_voz_ativa")
            .eq("id", sessaoId)
            .eq("loja_id", loja.id)
            .maybeSingle()
        : supabaseAdmin
            .from("whatsapp_sessoes")
            .select("resposta_voz_ativa")
            .eq("loja_id", loja.id)
            .eq("numero_cliente", fromCliente)
            .eq("status", "ativo")
            .order("atualizado_em", { ascending: false })
            .limit(1)
            .maybeSingle();

      const { data: sessaoVozAtual } = await queryVoz;
      if (sessaoVozAtual && typeof sessaoVozAtual.resposta_voz_ativa === "boolean") {
        respostaVozAtiva = sessaoVozAtual.resposta_voz_ativa;
      }
    } catch (_) {}

    const usarVoz = respostaVozAtiva || pediuAudioNaMensagem;
    let envioSucesso = false;
    let historicoRespostaPersistido = false;
    const metaLogCtx = {
      supabaseAdmin,
      lojaId: loja.id,
      contexto: "envio_resposta_ia_meta"
    };

    const persistirHistoricoRespostaIa = async () => {
      if (historicoRespostaPersistido) return;
      historicoRespostaPersistido = true;

      const tarefasPosResposta: PromiseLike<unknown>[] = [
        salvarMensagemIa(supabaseAdmin, conversa.id, loja.id, respostaGemini),
        supabaseAdmin.rpc("incrementar_consumo_whatsapp", {
          p_loja_id: loja.id,
          p_mes: mesAtual,
          p_nova_conversa: isNovaConversa
        })
      ];

      if (sessaoId) {
        tarefasPosResposta.push(
          supabaseAdmin
            .from("whatsapp_mensagens")
            .insert({
              sessao_id: sessaoId,
              loja_id: loja.id,
              origem: "model",
              conteudo: respostaGemini,
              metadata: { status_entrega: "enviada" }
            }),
          supabaseAdmin
            .from("whatsapp_sessoes")
            .update({ atualizado_em: new Date().toISOString() })
            .eq("id", sessaoId)
        );
      }

      await Promise.allSettled(tarefasPosResposta);
    };

    const tAntesMeta = Date.now();
    if (usarVoz) {
      envioSucesso = await enviarRespostaComTtsMeta(
        rawPhoneId,
        tokenMetaEfetivo,
        fromCliente,
        respostaGemini,
        geminiApiKeyEfetiva,
        respostaVozAtiva,
        {
          supabaseAdmin,
          lojaId: loja.id,
          chavesCandidatas: chavesGeminiCandidatas,
          onTextoEnviado: persistirHistoricoRespostaIa,
          ehVitrineAmpla: ehVitrineAmplaDetectada,
          totalVitrineAmpla: ehVitrineAmplaDetectada ? vitrineDetectada!.totalEncontrados : null,
          ehMultiBuscaVitrine,
          termosMultiBusca: termosMultiBuscaVitrine
        }
      );
    } else if (isNovaSessao) {
      envioSucesso = await enviarMensagemInterativaBotaoMeta(
        rawPhoneId,
        tokenMetaEfetivo,
        fromCliente,
        respostaGemini,
        [{ id: "rubi_ativar_voz", title: "🔊 Ativar voz" }],
        "\n\nSe preferir ouvir minhas respostas em áudio, toque no botão abaixo:",
        metaLogCtx
      );
    } else {
      envioSucesso = await enviarMensagemMeta(
        rawPhoneId,
        tokenMetaEfetivo,
        fromCliente,
        respostaGemini,
        metaLogCtx
      );
    }
    const envioMetaMs = Date.now() - tAntesMeta;
    const totalMs = Date.now() - tPerfInicio;
    console.info("[WhatsAppWebhook][Perf]", {
      loja_id: loja.id,
      inicio_sessao_loja_ms: inicioSessaoLojaMs,
      catalogo_historico_prereserva_ms: contextoMs,
      gemini_ms: geminiMs,
      envio_meta_ms: envioMetaMs,
      total_ms: totalMs,
      usar_voz: usarVoz,
      msgs_historico: msgsHistorico.length
    });

    if (envioSucesso && !historicoRespostaPersistido) {
      // 15. Persistir logs/histórico em background após envio à Meta Cloud API
      const persistPromise = persistirHistoricoRespostaIa();
      if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
        EdgeRuntime.waitUntil(persistPromise);
      } else {
        await persistPromise;
      }
    }
  } catch (errFluxo: any) {
    await registrarErroSistemaWebhook(supabaseAdmin, {
      lojaId: loja.id,
      nivel: "FATAL",
      contexto: "processamento_resposta_ia",
      codigoErro: "UNHANDLED_EXCEPTION",
      mensagem: errFluxo?.message || String(errFluxo || "Erro inesperado ao processar resposta da IA"),
      erro: errFluxo,
      telefone: fromCliente
    });
  }
}

/**
 * Salva a resposta da IA no histórico de mensagens
 */
async function salvarMensagemIa(supabaseAdmin: any, conversaId: string, lojaId: string, conteudo: string) {
  try {
    await supabaseAdmin.from("mensagens_whatsapp").insert({
      conversa_id: conversaId,
      loja_id: lojaId,
      remetente: "ia",
      conteudo,
      status_entrega: "enviada"
    });
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Erro ao gravar mensagem IA:", err?.message);
  }
}

interface WebhookLogCtx {
  supabaseAdmin?: any;
  lojaId?: string | null;
  contexto?: string;
}

function sanitizarTextoLogWebhook(texto: string, telefone?: string): string {
  let msg = String(texto || "");
  if (telefone) {
    msg = msg.split(telefone).join("[telefone]");
  }
  msg = msg
    .replace(/key=[^&\s"']+/gi, "key=[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[gemini_key]");
  return msg.slice(0, 900);
}

async function registrarErroSistemaWebhook(
  supabaseAdmin: SupabaseClient<any> | any | undefined,
  params: {
    lojaId?: string | null;
    nivel?: "ERROR" | "WARN" | "FATAL" | "INFO";
    contexto: string;
    codigoErro?: string | null;
    mensagem: string;
    erro?: unknown;
    stackTrace?: string | null;
    telefone?: string;
  }
): Promise<void> {
  if (!supabaseAdmin) return;
  await registrarLogEdge(supabaseAdmin, {
    lojaId: params.lojaId,
    nivel: params.nivel || "ERROR",
    origem: "whatsapp-webhook",
    contexto: params.contexto,
    codigoErro: params.codigoErro,
    mensagem: params.mensagem,
    erro: params.erro,
    stackTrace: params.stackTrace,
    rotaUrl: "/functions/v1/whatsapp-webhook",
    redigirValores: params.telefone ? [params.telefone] : undefined,
  });
}

/**
 * Despacha mensagem via Meta Graph API v21.0
 */
async function enviarMensagemMeta(
  metaPhoneNumberId: string,
  metaAccessToken: string,
  destinatario: string,
  texto: string,
  logCtx?: WebhookLogCtx
): Promise<boolean> {
  try {
    if (ehTelefoneTecnicoAcompanhante(destinatario)) {
      console.warn("[WhatsAppWebhook] Envio Meta ignorado para número técnico de acompanhante (01000...).");
      return false;
    }
    const textoLimpo = (texto || "").trim();
    if (!textoLimpo) return false;

    const textoAjustado = textoLimpo.length > 4000
      ? textoLimpo.slice(0, 3995) + "..."
      : textoLimpo;

    const url = `https://graph.facebook.com/v21.0/${metaPhoneNumberId}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaAccessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: destinatario,
        type: "text",
        text: { body: textoAjustado }
      })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      console.error("[WhatsAppWebhook] Erro ao enviar mensagem Meta:", JSON.stringify(errData));
      const errCode = errData?.error?.code != null ? String(errData.error.code) : `HTTP_${response.status}`;
      const errSubcode = errData?.error?.error_subcode != null ? ` (subcode=${errData.error.error_subcode})` : "";
      const errMsg = errData?.error?.error_user_msg || errData?.error?.message || response.statusText || "Falha ao enviar Meta";
      await registrarErroSistemaWebhook(logCtx?.supabaseAdmin, {
        lojaId: logCtx?.lojaId,
        contexto: logCtx?.contexto || "envio_meta_api",
        codigoErro: errCode,
        mensagem: `Meta Graph API HTTP ${response.status}${errSubcode}: ${String(errMsg)}`,
        telefone: destinatario
      });
      return false;
    }

    return true;
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Falha de rede ao enviar Meta:", err?.message);
    await registrarErroSistemaWebhook(logCtx?.supabaseAdmin, {
      lojaId: logCtx?.lojaId,
      contexto: logCtx?.contexto || "envio_meta_api",
      codigoErro: "META_NETWORK_ERROR",
      mensagem: err?.message || "Falha de rede ao enviar mensagem para Meta Graph API",
      erro: err,
      telefone: destinatario
    });
    return false;
  }
}

/**
 * Envia mensagem com botão interativo oficial da Meta Cloud API (type: "interactive").
 * Faz fallback automático para texto simples caso o corpo ultrapasse 1024 caracteres ou a API recuse.
 */
async function enviarMensagemInterativaBotaoMeta(
  metaPhoneNumberId: string,
  metaAccessToken: string,
  destinatario: string,
  textoCorpo: string,
  botoes: Array<{ id: string; title: string }>,
  sufixoTexto = "\n\nSe preferir ouvir minhas respostas em áudio, toque no botão abaixo:",
  logCtx?: WebhookLogCtx,
  permitirFallbackTexto = true
): Promise<boolean> {
  try {
    if (ehTelefoneTecnicoAcompanhante(destinatario)) {
      console.warn("[WhatsAppWebhook] Envio interativo Meta ignorado para número técnico de acompanhante (01000...).");
      return false;
    }
    const corpoBase = (textoCorpo || "").trim();
    if (!corpoBase) return false;

    const corpoComConvite = sufixoTexto ? `${corpoBase}${sufixoTexto}` : corpoBase;
    if (corpoComConvite.length > 1024 || botoes.length === 0) {
      const motivo = botoes.length === 0 ? "sem botões" : `body.text excedeu 1024 chars (${corpoComConvite.length})`;
      console.error(`[WhatsAppWebhook] Payload interactive ignorado (${motivo}).`);
      await registrarErroSistemaWebhook(logCtx?.supabaseAdmin, {
        lojaId: logCtx?.lojaId,
        contexto: logCtx?.contexto || "envio_meta_interactive",
        codigoErro: botoes.length === 0 ? "INTERACTIVE_NO_BUTTONS" : "INTERACTIVE_BODY_TOO_LONG",
        mensagem: `Payload interativo não enviado (${motivo}).`,
        telefone: destinatario,
        nivel: "WARN"
      });
      return permitirFallbackTexto
        ? await enviarMensagemMeta(metaPhoneNumberId, metaAccessToken, destinatario, corpoBase, logCtx)
        : false;
    }

    const url = `https://graph.facebook.com/v21.0/${metaPhoneNumberId}/messages`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaAccessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: destinatario,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: corpoComConvite },
          action: {
            buttons: botoes.slice(0, 3).map((b) => ({
              type: "reply",
              reply: {
                id: b.id.slice(0, 256),
                title: b.title.slice(0, 20)
              }
            }))
          }
        }
      })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const errCode = errData?.error?.code != null ? String(errData.error.code) : `HTTP_${response.status}`;
      const errSubcode = errData?.error?.error_subcode != null ? ` (subcode=${errData.error.error_subcode})` : "";
      const errMsg = errData?.error?.error_user_msg || errData?.error?.message || response.statusText || "Falha ao enviar interactive Meta";
      console.error(
        `[WhatsAppWebhook] Rejeição de payload interactive pela Meta Graph API HTTP ${response.status}${errSubcode}:`,
        JSON.stringify(errData)
      );
      await registrarErroSistemaWebhook(logCtx?.supabaseAdmin, {
        lojaId: logCtx?.lojaId,
        contexto: logCtx?.contexto || "envio_meta_interactive",
        codigoErro: errCode,
        mensagem: `Meta interactive HTTP ${response.status}${errSubcode}: ${String(errMsg)}`,
        telefone: destinatario
      });
      return permitirFallbackTexto
        ? await enviarMensagemMeta(metaPhoneNumberId, metaAccessToken, destinatario, corpoBase, logCtx)
        : false;
    }

    return true;
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Erro em enviarMensagemInterativaBotaoMeta:", err?.message);
    await registrarErroSistemaWebhook(logCtx?.supabaseAdmin, {
      lojaId: logCtx?.lojaId,
      contexto: logCtx?.contexto || "envio_meta_interactive",
      codigoErro: "META_INTERACTIVE_NETWORK_ERROR",
      mensagem: err?.message || "Erro de rede ao enviar mensagem interativa para Meta Graph API",
      erro: err,
      telefone: destinatario
    });
    return permitirFallbackTexto
      ? await enviarMensagemMeta(metaPhoneNumberId, metaAccessToken, destinatario, textoCorpo, logCtx)
      : false;
  }
}

const DIAS_SEMANA_PT = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado"
];

const MESES_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro"
];

function formatarDataBrNatural(dataStr: string, incluirDiaSemana = true): string {
  const limpa = (dataStr || "").trim();
  let ano = 0;
  let mes = 0;
  let dia = 0;

  const matchIso = limpa.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const matchBr = limpa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

  if (matchIso) {
    ano = parseInt(matchIso[1], 10);
    mes = parseInt(matchIso[2], 10);
    dia = parseInt(matchIso[3], 10);
  } else if (matchBr) {
    dia = parseInt(matchBr[1], 10);
    mes = parseInt(matchBr[2], 10);
    ano = parseInt(matchBr[3], 10);
  } else {
    return limpa;
  }

  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return limpa;
  }

  const dt = new Date(Date.UTC(ano, mes - 1, dia, 12, 0, 0));
  const mesNome = MESES_PT[mes - 1];
  if (!incluirDiaSemana) {
    return `dia ${dia} de ${mesNome}`;
  }
  const diaSemana = DIAS_SEMANA_PT[dt.getUTCDay()];
  return `${diaSemana}, dia ${dia} de ${mesNome}`;
}

function formatarHoraBrTexto(horaStr: string): string {
  const match = (horaStr || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return horaStr;
  const h = parseInt(match[1], 10);
  const min = parseInt(match[2], 10);
  return min === 0 ? `${h}h` : `${h}h${String(min).padStart(2, "0")}`;
}

function formatarHoraBrVoz(horaStr: string): string {
  const match = (horaStr || "").trim().match(/^(\d{1,2})(?::|h)(\d{2})?$/i);
  if (!match) return horaStr;
  const h = parseInt(match[1], 10);
  const min = match[2] ? parseInt(match[2], 10) : 0;

  if (min === 0) {
    if (h === 12) return "meio-dia";
    if (h === 0) return "meia-noite";
    if (h === 1) return "1 hora";
    return `${h} horas`;
  }

  if (min === 30) {
    if (h === 12) return "meio-dia e meia";
    if (h === 0) return "meia-noite e meia";
    return `${h} e meia`;
  }

  if (h === 12) return `meio-dia e ${min}`;
  if (h === 0) return `meia-noite e ${min}`;
  return `${h} e ${min}`;
}

function formatarListaNomesBr(nomes: string[]): string {
  const validos = (nomes || []).map((n) => String(n || "").trim()).filter(Boolean);
  if (validos.length === 0) return "";
  if (validos.length === 1) return validos[0];
  if (validos.length === 2) return `${validos[0]} e ${validos[1]}`;
  return `${validos.slice(0, -1).join(", ")} e ${validos[validos.length - 1]}`;
}

function normalizarDatasIsoNoTexto(texto: string): string {
  if (!texto) return texto;
  return texto.replace(/(https?:\/\/\S+)|\b(\d{4}-\d{2}-\d{2})\b/g, (full, urlMatch, isoDate) => {
    if (urlMatch) return urlMatch;
    if (isoDate) return formatarDataBrNatural(isoDate, true);
    return full;
  });
}

function formatarMoedaBr(valor: number | string | null | undefined): string {
  return Number(valor || 0).toFixed(2).replace(".", ",");
}

function sanitizarVocabularioCliente(texto: string): string {
  if (!texto) return texto;
  return texto
    .replace(/\s*\(\s*Pedido\s*(?:#|n[º°o]\.?)\s*\d+\s*\)/gi, "")
    .replace(/(\*?Pedido)\s*(?:#|n[º°o]\.?)\s*\d+(\*?)/gi, "$1$2")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([.,!?:])/g, "$1")
    .replace(/R\$\s*(\d+)\.(\d{2})\b/g, "R$ $1,$2")
    .replace(/\bcolaboradoras\b/gi, (m) => (m[0] === m[0].toUpperCase() ? "Profissionais" : "profissionais"))
    .replace(/\bcolaboradores\b/gi, (m) => (m[0] === m[0].toUpperCase() ? "Profissionais" : "profissionais"))
    .replace(/\bcolaboradora\b/gi, (m) => (m[0] === m[0].toUpperCase() ? "Profissional" : "profissional"))
    .replace(/\bcolaborador\b/gi, (m) => (m[0] === m[0].toUpperCase() ? "Profissional" : "profissional"));
}

function formatarBlocoTotaisPreReserva(params: {
  subtotalServicos: number;
  subtotalProdutos: number;
  valorFrete?: number;
  valorTaxaDomicilio?: number;
  valorTotal: number;
}): string {
  const subServ = Number(params.subtotalServicos || 0);
  const subProd = Number(params.subtotalProdutos || 0);
  const temServicos = subServ > 0;
  const temProdutos = subProd > 0;
  const frete = Number(params.valorFrete || 0);
  const taxaDom = Number(params.valorTaxaDomicilio || 0);
  const linhas: string[] = [];

  if (temServicos && temProdutos) {
    linhas.push(`• *Subtotal dos serviços:* R$ ${formatarMoedaBr(subServ)}`);
    linhas.push(`• *Subtotal dos produtos:* R$ ${formatarMoedaBr(subProd)}`);
    if (frete > 0) {
      linhas.push(`• *Taxa de Entrega:* R$ ${formatarMoedaBr(frete)}`);
    }
    if (taxaDom > 0) {
      linhas.push(`• *Taxa de deslocamento:* R$ ${formatarMoedaBr(taxaDom)}`);
    }
    linhas.push(`• *Total Geral:* *R$ ${formatarMoedaBr(params.valorTotal)}*`);
    return linhas.join("\n");
  }

  if (frete > 0) {
    linhas.push(`• *Subtotal dos produtos:* R$ ${formatarMoedaBr(subProd || params.valorTotal - frete)}`);
    linhas.push(`• *Taxa de Entrega:* R$ ${formatarMoedaBr(frete)}`);
  } else if (taxaDom > 0) {
    linhas.push(`• *Subtotal dos serviços:* R$ ${formatarMoedaBr(subServ || params.valorTotal - taxaDom)}`);
    linhas.push(`• *Taxa de deslocamento:* R$ ${formatarMoedaBr(taxaDom)}`);
  }

  linhas.push(`• *Total Geral:* *R$ ${formatarMoedaBr(params.valorTotal)}*`);
  return linhas.join("\n");
}

/**
 * Garante deterministicamente a URL oficial do catálogo online quando a resposta citar
 * vitrine de destaques/catálogo ou for truncada antes de inserir o link final.
 */
function garantirLinkCatalogoNaResposta(
  texto: string,
  urlCatalogoLoja: string,
  forcarLinkVitrine = false,
  urlCatalogoBase?: string,
  linksPorTermo?: Array<{ rotulo: string; url: string }>
): string {
  const bruto = (texto || "").trim();
  const url = (urlCatalogoLoja || "").trim();
  if (!bruto || (!url && (!linksPorTermo || linksPorTermo.length === 0))) return bruto;

  // Caso multi-termos (2+ categorias/produtos): garante um link separado e rotulado para cada termo
  const linksValidosMulti = (linksPorTermo || []).filter((l) => Boolean(l?.url && l.url.trim()));
  if (linksValidosMulti.length >= 2) {
    const faltantes = linksValidosMulti.filter((l) => {
      const mBusca = l.url.match(/[?&]busca=([^&\s]+)/i);
      if (mBusca?.[1]) {
        const buscaNorm = mBusca[1].toLowerCase();
        return !new RegExp(`[?&]busca=${buscaNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:&|$|\\s)`, "i").test(bruto);
      }
      return !bruto.includes(l.url);
    });
    if (faltantes.length === 0) return bruto;
    const blocoLinks = faltantes
      .map((l) => `🔗 Ver ${l.rotulo}: ${l.url}`)
      .join("\n");
    return `${bruto}\n\n${blocoLinks}`;
  }

  const baseLimpa = (urlCatalogoBase || "").trim();
  let textoProcessado = bruto;
  if (baseLimpa && baseLimpa !== url && textoProcessado.includes(baseLimpa)) {
    const escapedBase = baseLimpa.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    textoProcessado = textoProcessado.replace(
      new RegExp(`${escapedBase}(?=$|[\\s.,!?;:)"'\\]])`, "g"),
      url
    );
  }

  if (/https?:\/\/\S+/i.test(textoProcessado)) return textoProcessado;

  const mencionaVitrineOuCatalogo =
    /\b(?:destaques?|mais vendidos?|sele[çc][ãa]o|v[aá]rias op[çc][õo]es|outras op[çc][õo]es|todas as op[çc][õo]es|cat[aá]logo(?:\s+online|\s+completo)?|temos\s+\d+\s+op[çc][õo]es)\b/i.test(
      bruto
    );
  const contemLista = /^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/m.test(bruto);

  const linhas = bruto.split(/\r?\n/);
  const ultimaLinha = (linhas[linhas.length - 1] || "").trim();
  const terminaSemPontuacao = Boolean(ultimaLinha) && !/[.!?…]$/.test(ultimaLinha);
  const ultimaLinhaPedeLink =
    /\b(?:conferir|confira|ver|veja|acesse|acessar|link|cat[aá]logo|todas as op[çc][õo]es|op[çc][õo]es|vitrine|abaixo)\b/i.test(
      ultimaLinha
    );

  if (
    !mencionaVitrineOuCatalogo &&
    !(forcarLinkVitrine && contemLista) &&
    !(terminaSemPontuacao && ultimaLinhaPedeLink)
  ) {
    return bruto;
  }

  if (terminaSemPontuacao && ultimaLinhaPedeLink) {
    if (ultimaLinha.endsWith(":")) {
      return `${bruto}\n${url}`;
    }
    if (linhas.length > 1) {
      const prefixoSemLinhaTruncada = linhas.slice(0, -1).join("\n").trimEnd();
      return `${prefixoSemLinhaTruncada}\n\n🛒 Confira todas as opções no catálogo online:\n${url}`;
    }
  }

  return `${bruto}\n\n🛒 Confira todas as opções no catálogo online:\n${url}`;
}

function rotuloProfissionalComEspecialidade(prof: {
  nome?: string | null;
  nome_completo?: string | null;
  especialidade?: string | null;
  especialidade_cargo?: string | null;
}): string {
  const nome = String(prof?.nome_completo || prof?.nome || "").trim();
  return nome || "Profissional";
}

function removerExemplosEntreParenteses(texto: string): string {
  if (!texto) return "";
  return texto
    .replace(
      /\s*\(\s*(?:por\s+exemplos?|por\s+ex\.?|p\.?\s*ex\.?|exemplos?|ex\.?|como|tipo|tais\s+como|incluindo|entre\s+outros)\b[^)]*\)/gi,
      ""
    )
    .replace(/\s*\(([^)]{18,})\)/g, (full, conteudo) => {
      if (/R\$\s*\d|\d{1,2}(?::\d{2}|h\d{0,2})\b|\d{2}\/\d{2}/i.test(conteudo)) {
        return full;
      }
      const qtdVirgulas = (conteudo.match(/,/g) || []).length;
      if (qtdVirgulas >= 2 || (qtdVirgulas >= 1 && /\bou\b/i.test(conteudo))) {
        return "";
      }
      return full;
    })
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ");
}

function limparTextoParaTtsSemTruncar(texto: string): string {
  if (!texto) return "";

  return removerExemplosEntreParenteses(texto)
    .replace(/\[PRODUTOS(?:_RECOMENDADOS)?:\s*[^\]]+\]/gi, "")
    .replace(/(?:🔗\s*)?(?:Consultar,\s*remarcar\s*ou\s*cancelar|Se preferir ver a grade completa|Confira\s+no\s+link|Confira(?: no)? cat[aá]logo|Veja\s+tamb[ée]m|Veja(?: os)? detalhes|Veja(?: no)? cat[aá]logo|Acesse(?: o)? cat[aá]logo|Acesse aqui|Link(?:\s+do\s+cat[aá]logo)?|Cat[aá]logo(?:\s+online)?)\s*:?\s*(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/\/catalogo\/\S+/gi, "")
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (m) => formatarDataBrNatural(m, true))
    .replace(/\b(\d{2}\/\d{2}\/\d{4})\b/g, (m) => formatarDataBrNatural(m, true))
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (m) => formatarHoraBrVoz(m))
    .replace(/\b(\d{1,2})h(\d{2})?\b/gi, (m) => formatarHoraBrVoz(m))
    .replace(/R\$\s*(\d+(?:\.\d{3})*),(\d{2})/g, (_m, reais, centavos) => {
      const reaisLimpo = String(reais).replace(/\./g, "");
      const cent = parseInt(centavos, 10);
      if (cent === 0) return `${reaisLimpo} reais`;
      return `${reaisLimpo} reais e ${cent} centavos`;
    })
    .replace(/R\$\s*(\d+)/g, "$1 reais")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/[*_~`#>[\]{}()\\/<>+=@^]/g, " ")
    .replace(/(?:^|\r?\n)\s*[-–—]\s+/g, ", ")
    .replace(/\s+[-–—]\s+/g, ", ")
    .replace(/[•▪◦]/g, ", ")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/…/g, ".")
    .replace(/\r?\n+/g, ". ")
    .replace(/(?<=[^\s,.\!\?:;])\s+(com(?:\s+[ao])?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+)/g, ", $1")
    .replace(/([!?])\s*\./g, "$1")
    .replace(/,\s*,+/g, ",")
    .replace(/\.{2,}/g, ".")
    .replace(/\s*\.\s*\./g, ".")
    .replace(/,\s*([.!?])/g, "$1")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/^\s*[,.:;]+\s*/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function separarFrasesParaTts(texto: string): string[] {
  const partesBrutas = (texto || "")
    .split(/(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const frases: string[] = [];
  const abrevs = /\b(?:sr|sra|srta|dr|dra|prof|profa|ex|obs|etc|tel|av|p\.ex|nº|n°)\.$/i;
  for (const parte of partesBrutas) {
    if (frases.length > 0 && abrevs.test(frases[frases.length - 1])) {
      frases[frases.length - 1] = `${frases[frases.length - 1]} ${parte}`;
    } else {
      frases.push(parte);
    }
  }
  return frases.filter((f) => f.length >= 2);
}

function ehChamadaParaAcaoTts(frase: string): boolean {
  return /\b(?:me\s+(?:avisa|avise|diz|diga|fala|fale|conta|conte|manda|mande|informa|informe|envia|envie|confirma|confirme)|pode\s+(?:me\s+)?(?:falar|digitar|responder|enviar|mandar|escolher|confirmar)|[ée]\s+s[óo]\s+(?:me\s+)?(?:falar|digitar|dizer|responder|enviar|mandar|escolher)|se\s+for\s+em\s+dinheiro|precisa(?:r)?\s+de\s+troco)\b/i.test(
    frase
  );
}

function encurtarIntroducaoPergunta(frase: string): string {
  const limpa = frase.trim();
  const match = limpa.match(
    /^(?:para\s+(?:que\s+)?(?:eu\s+)?(?:te\s+|lhe\s+|poder\s+|podermos\s+)?(?:ajudar|auxiliar|indicar|recomendar|encontrar|achar|escolher|selecionar|filtrar|buscar|verificar|atender|facilitar|confirmar|finalizar|agilizar)[^,]{0,80},\s*)([\s\S]+)$/i
  );
  if (!match) return limpa;
  const resto = match[1].trim();
  if (
    !/^(?:qual|quais|que|quem|onde|quando|como|quanto|quantos|quantas|voc[eê]|vc|prefere|deseja|busca|procura|tem|gostaria|pode|me\s+(?:diz|diga|fala|fale|conta|conte|informa|informe))(?=$|[\s,.;:!?])/i.test(
      resto
    )
  ) {
    return limpa;
  }
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

function resumirPriorizandoPerguntas(
  textoLimpo: string,
  maxChars: number,
  forcarEnxugamento = false
): string {
  const frases = separarFrasesParaTts(textoLimpo);
  if (frases.length === 0) return "";

  const regexSaudacaoPergunta =
    /^(?:oi|ol[aá]|bom dia|boa tarde|boa noite)?[\s,!.]*tudo\s+(?:bem|certo|joia|[óo]timo)\s*\?$/i;
  const regexAberturaVazia =
    /^(?:com\s+certeza|claro|perfeito|[óo]timo|maravilha|excelente|entendi|show|beleza|sem\s+problemas?|oi|ol[aá]|bom\s+dia|boa\s+tarde|boa\s+noite|tudo\s+bem|que\s+legal|que\s+[óo]timo|fique\s+tranquil[oa]|pode\s+deixar|com\s+muito\s+prazer|imagina)[!.…]*$/i;

  const acoesSubstantivas: string[] = [];
  const perguntasSaudacao: string[] = [];
  const naoPerguntas: string[] = [];

  for (let i = 0; i < frases.length; i++) {
    const f = frases[i];
    if (f.includes("?")) {
      if (regexSaudacaoPergunta.test(f)) {
        perguntasSaudacao.push(f);
      } else {
        acoesSubstantivas.push(encurtarIntroducaoPergunta(f));
      }
    } else if (ehChamadaParaAcaoTts(f)) {
      acoesSubstantivas.push(f);
    } else {
      naoPerguntas.push(f);
    }
  }

  const todasPerguntas =
    acoesSubstantivas.length > 0 ? acoesSubstantivas : perguntasSaudacao;
  if (todasPerguntas.length === 0) return "";

  if (!forcarEnxugamento && textoLimpo.length <= maxChars) {
    return textoLimpo;
  }

  const introsSubstantivas = naoPerguntas.filter((f) => !regexAberturaVazia.test(f));
  const introsCandidatas =
    introsSubstantivas.length > 0
      ? introsSubstantivas
      : textoLimpo.length <= 100
        ? naoPerguntas
        : [];

  const perguntasSelecionadas: string[] = [];
  let tamanhoPerguntas = 0;

  for (let i = todasPerguntas.length - 1; i >= 0; i--) {
    const p = todasPerguntas[i];
    const extra = perguntasSelecionadas.length > 0 ? 1 : 0;
    if (tamanhoPerguntas + extra + p.length <= maxChars) {
      perguntasSelecionadas.unshift(p);
      tamanhoPerguntas += extra + p.length;
    }
  }

  if (perguntasSelecionadas.length === 0) {
    const ultimaPergunta = todasPerguntas[todasPerguntas.length - 1];
    const trecho = ultimaPergunta.slice(0, Math.max(10, maxChars - 1));
    const ultimaVirgula = trecho.lastIndexOf(",");
    const ultimoEspaco = trecho.lastIndexOf(" ");
    const corte = ultimaVirgula >= 25 ? ultimaVirgula : ultimoEspaco;
    const base = (corte > 0 ? trecho.slice(0, corte) : trecho)
      .replace(/[,.:;!?]+$/, "")
      .replace(/\s+(?:e|ou|de|da|do|das|dos|para|por|com|em|na|no|nas|nos|a|o|as|os)$/i, "")
      .trim();
    return `${base}?`;
  }

  const blocoPerguntas = perguntasSelecionadas.join(" ");
  const espacoIntro = maxChars - blocoPerguntas.length - 1;

  if (espacoIntro < 20 || introsCandidatas.length === 0) {
    return blocoPerguntas;
  }

  const primeiraIntro = introsCandidatas[0];
  if (primeiraIntro.length <= espacoIntro) {
    return `${primeiraIntro} ${blocoPerguntas}`;
  }

  const trechoIntro = primeiraIntro.slice(0, espacoIntro - 1);
  const ultimaVirgulaIntro = Math.max(trechoIntro.lastIndexOf(","), trechoIntro.lastIndexOf(";"));
  if (ultimaVirgulaIntro >= 25) {
    const introCurta = trechoIntro.slice(0, ultimaVirgulaIntro).replace(/[,.:;]+$/, "").trim();
    if (introCurta.length >= 20) {
      return `${introCurta}. ${blocoPerguntas}`;
    }
  }

  return blocoPerguntas;
}

function extrairPerguntasFiltroNaoGenericas(texto: string): string[] {
  const limpo = limparTextoParaTtsSemTruncar(texto);
  if (!limpo || !limpo.includes("?")) return [];

  const regexPerguntaGenericaLista =
    /\b(?:qual\s+(?:n[úu]mero|op[çc][ãa]o|del[ae]s?|item)|escolh|colocar\s+no\s+carrinho|posso\s+(?:adicionar|reservar|fechar|confirmar)|quer\s+adicionar|qual\s+dia\s+(?:voc[eê]\s+)?prefere|tudo\s+(?:bem|certo|joia|[óo]timo))\b/i;

  return separarFrasesParaTts(limpo)
    .filter((f) => f.includes("?") && !regexPerguntaGenericaLista.test(f))
    .map((f) => encurtarIntroducaoPergunta(f));
}

/**
 * Função pura (zero tokens de LLM) que higieniza o texto para leitura curta em TTS,
 * removendo URLs/markdown/símbolos/exemplos entre parênteses, convertendo datas, horários e valores
 * para fala natural e priorizando perguntas (`?`) ao enxugar textos longos.
 */
function prepararTextoLeituraCurta(
  texto: string,
  maxChars = 280,
  priorizarPerguntas = false
): string {
  const limpo = limparTextoParaTtsSemTruncar(texto);
  if (!limpo) return "";

  if (
    (limpo.includes("?") || ehChamadaParaAcaoTts(limpo)) &&
    (priorizarPerguntas || limpo.length > maxChars)
  ) {
    const resumidoComPergunta = resumirPriorizandoPerguntas(limpo, maxChars, priorizarPerguntas);
    if (resumidoComPergunta) return resumidoComPergunta;
  }

  if (limpo.length <= maxChars) return limpo;

  const trecho = limpo.slice(0, maxChars);
  const ultimoPonto = Math.max(
    trecho.lastIndexOf("."),
    trecho.lastIndexOf("!"),
    trecho.lastIndexOf("?")
  );

  let baseResumida = "";
  if (ultimoPonto >= 20) {
    baseResumida = trecho.slice(0, ultimoPonto + 1).trim();
  } else {
    const ultimaVirgula = trecho.lastIndexOf(",");
    const ultimoEspaco = trecho.lastIndexOf(" ");
    const corte = ultimaVirgula >= 20 ? ultimaVirgula : ultimoEspaco;
    const baseSemConector = (corte > 0 ? trecho.slice(0, corte) : trecho)
      .trim()
      .replace(/\s+(?:e|ou|de|da|do|das|dos|para|por|com|em|na|no|nas|nos|a|o|as|os)$/i, "")
      .trim();
    baseResumida = `${baseSemConector}.`;
  }

  return baseResumida;
}

function respostaContemListaOuLink(texto: string): boolean {
  if (!texto) return false;
  if (/https?:\/\/|www\.|\/catalogo\//i.test(texto)) return true;
  const qtdNumerados = (texto.match(/^\s*\d{1,2}\s*[\.\)\-:]\s+/gm) || []).length;
  const qtdBullets = (texto.match(/^\s*[•*-]\s+/gm) || []).length;
  return qtdNumerados >= 2 || qtdBullets >= 2;
}

function formatarNumerosOpcoesFalados(qtd: number): string {
  if (qtd === 2) return "um ou dois";
  if (qtd === 3) return "um, dois ou três";
  if (qtd === 4) return "um, dois, três ou quatro";
  if (qtd === 5) return "um, dois, três, quatro ou cinco";
  return "da opção";
}

/**
 * Gera um resumo falado curto e natural sem URLs ou símbolos, tratando de forma especializada:
 * 1) resumos de pré-reserva/pedido (bloqueando leitura financeira como lista e incluindo pergunta de fechamento),
 * 2) consultas de disponibilidade de profissionais/horários (sem cortar antes de citar os profissionais),
 * 3) vitrines amplas/com link de catálogo (sem ler nomes longos de produtos), e
 * 4) listas curtas específicas (até 4 itens).
 */
function gerarResumoFaladoCurtoTts(
  textoOriginal: string,
  maxChars = 220,
  opcoes?: {
    ehVitrineAmpla?: boolean;
    totalVitrineAmpla?: number | null;
    ehMultiBuscaVitrine?: boolean;
    termosMultiBusca?: string[];
  }
): string {
  const bruto = sanitizarVocabularioCliente((textoOriginal || "").trim());
  if (!bruto) return "";

  if (/\bj[aá] est[aá] ocupado com\b/i.test(bruto)) {
    return prepararTextoLeituraCurta(bruto, 260);
  }

  const brutoSemUrls = bruto.replace(/https?:\/\/\S+|www\.\S+/gi, "");
  const ehRetiradaConfirmada =
    /\b(?:pedido\s+confirmado\s*[•\-–—]?\s*pagamento\s+na\s+retirada|o\s+pagamento\s+ser[aá]\s+realizado\s+no\s+ato\s+da\s+retirada)\b/i.test(
      bruto
    );
  const ehEntregaConfirmada =
    /\b(?:pedido\s+confirmado\s*[•\-–—]?\s*pagamento\s+na\s+entrega|o\s+pagamento\s+ser[aá]\s+realizado\s+no\s+ato\s+da\s+entrega)\b/i.test(
      bruto
    );
  const ehPerguntaEscolhaPagamento =
    brutoSemUrls.includes("?") &&
    /\b(?:como\s+(?:voc[eê]\s+)?prefere\s+pagar|qual\s+(?:a\s+)?forma\s+de\s+pagamento|prefere\s+pagar|quer\s+pagar|cr[ée]dito\s+ou\s+d[ée]bito)\b/i.test(
      brutoSemUrls
    );
  const temLinkPagamentoOnline =
    /pagar_pedido=|clique\s+no\s+link(?:\s+abaixo)?\s+para\s+(?:efetuar|realizar|fazer)\s+o\s+pagamento|link\s+(?:abaixo|de\s+pagamento)\s+para\s+(?:efetuar|realizar|fazer)\s+o\s+pagamento/i.test(
      bruto
    ) ||
    (/https?:\/\/|www\.|\/catalogo\//i.test(bruto) &&
      /\b(?:pagar\s+online|pagamento\s+online|link\s+de\s+pagamento|efetuar\s+o\s+pagamento)\b/i.test(
        bruto
      ));
  const ehAguardandoPagamentoPedido =
    !ehRetiradaConfirmada &&
    !ehEntregaConfirmada &&
    !ehPerguntaEscolhaPagamento &&
    (temLinkPagamentoOnline ||
      /\b(?:aguardando\s+pagamento|pr[ée]-?pedido\s+recebido|clique\s+no\s+link(?:\s+abaixo)?\s+para\s+(?:efetuar|realizar|fazer)\s+o\s+pagamento|assim\s+que\s+o\s+pagamento\s+for\s+confirmado|envio\/?separa[çc][ãa]o\s+final\s+ocorrer[aá]\s+conforme\s+a\s+confirma[çc][ãa]o\s+do\s+pagamento)\b/i.test(
        bruto
      ));

  const extrairTotalFaladoPedido = () => {
    const matchTotalConf = bruto.match(
      /total(?:\s+(?:geral|estimado|do\s+pedido|de))?[*_\s:]*R\$\s*([\d.,]+)/i
    );
    return matchTotalConf
      ? prepararTextoLeituraCurta(`R$ ${matchTotalConf[1]}`, 60).replace(/\.$/, "")
      : "";
  };

  const anexarPerguntaFinalSeExistir = (base: string) => {
    if (!brutoSemUrls.includes("?")) return base;
    const perguntasFinais = separarFrasesParaTts(limparTextoParaTtsSemTruncar(bruto))
      .filter((f) => f.includes("?"))
      .map((f) => encurtarIntroducaoPergunta(f));
    const ultimaPergunta = perguntasFinais[perguntasFinais.length - 1];
    if (!ultimaPergunta) return base;
    const combinado = `${base} ${ultimaPergunta}`.trim();
    return combinado.length <= 280 ? combinado : base;
  };

  // [PEIXINHO 2] Ramo 0: Finalização aguardando pagamento / pré-pedido recebido (nunca anunciar como já pago/em separação)
  if (ehAguardandoPagamentoPedido) {
    const totalConfFalado = extrairTotalFaladoPedido();
    if (/\bcomprovante completo\b/i.test(bruto) || /confirmar-agendamento/i.test(bruto)) {
      return totalConfFalado
        ? `Prontinho! Seu agendamento e seu pedido, no total de ${totalConfFalado}, estão encaminhados. Deixei logo aqui em cima o link para pagamento e confirmação.`
        : "Prontinho! Seu agendamento e seu pedido estão encaminhados. Deixei logo aqui em cima o link para pagamento e confirmação.";
    }
    const introRegistro = totalConfFalado
      ? `Prontinho! Registramos seu pedido no total de ${totalConfFalado}.`
      : "Prontinho! Registramos seu pedido.";

    if (temLinkPagamentoOnline) {
      return anexarPerguntaFinalSeExistir(
        `${introRegistro} Para darmos sequência e enviarmos, é só clicar no link que deixei aqui no texto e efetuar o pagamento.`
      );
    }
    if (/\bcaderneta\b/i.test(bruto)) {
      return anexarPerguntaFinalSeExistir(
        `${introRegistro} Ele foi registrado na caderneta e aguarda confirmação para seguirmos com o envio.`
      );
    }
    if (/\bfiado\b/i.test(bruto)) {
      return anexarPerguntaFinalSeExistir(
        `${introRegistro} Ele foi registrado no fiado e aguarda confirmação para seguirmos com o envio.`
      );
    }
    return anexarPerguntaFinalSeExistir(
      `${introRegistro} Ele está aguardando pagamento para darmos sequência ao envio.`
    );
  }

  const ehConfirmacaoFinal =
    ehRetiradaConfirmada ||
    ehEntregaConfirmada ||
    /\b(?:seu pedido j[aá] est[aá] confirmado|pedido confirmado|confirmado com sucesso|foram confirmados|foi confirmado|agendamento confirmado|tudo certo!\s*(?:seus? agendamentos?|agendamento confirmado)|comprovante completo)\b/i.test(
      bruto
    );

  // Ramo 0.1: Mensagem de confirmação final (nunca confundir lista de itens confirmados com vitrine)
  if (ehConfirmacaoFinal) {
    if (/\bcomprovante completo\b/i.test(bruto)) {
      return prepararTextoLeituraCurta(bruto, 240);
    }
    const ehConfirmacaoComAgendamento = /\b(?:agendamento|agendamentos|hor[aá]rio|hor[aá]rios)\b/i.test(bruto);
    if (ehConfirmacaoComAgendamento) {
      const linhasConf = bruto
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(
          (l) =>
            Boolean(l) &&
            !/https?:\/\/|www\.|\/catalogo\//i.test(l) &&
            !/^(?:🔗|consultar,\s*remarcar|subtotal|taxa de entrega)/i.test(l.replace(/^[•*\-\s💰🛒]+/, ""))
        );
      return prepararTextoLeituraCurta(linhasConf.join(" "), 260);
    }
    const totalConfFalado = extrairTotalFaladoPedido();
    if (ehRetiradaConfirmada) {
      const baseRetirada = totalConfFalado
        ? `Prontinho! Seu pedido está confirmado, com o total de ${totalConfFalado}. O pagamento será realizado no ato da retirada.`
        : "Prontinho! Seu pedido está confirmado. O pagamento será realizado no ato da retirada.";
      return anexarPerguntaFinalSeExistir(baseRetirada);
    }
    if (ehEntregaConfirmada) {
      const baseEntrega = totalConfFalado
        ? `Prontinho! Seu pedido está confirmado, com o total de ${totalConfFalado}. O pagamento será realizado no ato da entrega.`
        : "Prontinho! Seu pedido está confirmado. O pagamento será realizado no ato da entrega.";
      return anexarPerguntaFinalSeExistir(baseEntrega);
    }
    return totalConfFalado
      ? `Prontinho! Seu pedido já está confirmado, com o total de ${totalConfFalado}. Nossa equipe já recebeu e está cuidando de tudo com carinho!`
      : "Prontinho! Seu pedido já está confirmado. Nossa equipe já recebeu e está separando tudo com muito carinho!";
  }

  // Ramo 0.5: Escolha de pagamento e troco (deve ter precedência sobre pré-reserva/total)
  const ehPagamentoETroco =
    /\b(?:pagar\s+online|link\s+de\s+pagamento|pagar\s+na\s+entrega|forma\s+de\s+pagamento|como\s+(?:voc[eê]\s+)?prefere\s+pagar|precisa(?:r)?\s+de\s+troco|troco\s+para)\b/i.test(
      bruto
    ) &&
    (bruto.includes("?") || ehChamadaParaAcaoTts(bruto));

  if (ehPagamentoETroco) {
    const matchTotalPag = bruto.match(
      /total(?:\s+geral|\s+estimado|\s+do\s+pedido)?[*_\s:]*R\$\s*([\d.,]+)/i
    );
    const totalPagFalado = matchTotalPag
      ? prepararTextoLeituraCurta(`R$ ${matchTotalPag[1]}`, 60).replace(/\.$/, "")
      : "";
    const prefixoTotal = totalPagFalado ? `Total de ${totalPagFalado}.` : "";
    const textoSemLista = bruto
      .split(/\r?\n/)
      .filter(
        (l) =>
          !/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/.test(l) &&
          !/^(?:subtotal|taxa de entrega|total(?:\s+geral|\s+estimado|\s+do\s+pedido)?)\b/i.test(
            l.replace(/^[•*\-\s💰🛒]+/, "")
          )
      )
      .join("\n");
    const tetoPerguntas = Math.max(120, 260 - (prefixoTotal ? prefixoTotal.length + 1 : 0));
    const limpoSemLista = limparTextoParaTtsSemTruncar(textoSemLista);
    const frasesPag = separarFrasesParaTts(limpoSemLista);
    const acoesPag = frasesPag
      .filter((f) => f.includes("?") || ehChamadaParaAcaoTts(f))
      .map((f) => (f.includes("?") ? encurtarIntroducaoPergunta(f) : f));
    const blocoPag =
      acoesPag.length > 0
        ? prepararTextoLeituraCurta(acoesPag.join(" "), tetoPerguntas, true)
        : prepararTextoLeituraCurta(textoSemLista, tetoPerguntas, true);
    if (prefixoTotal && blocoPag) {
      return `${prefixoTotal} ${blocoPag}`;
    }
    if (blocoPag) return blocoPag;
    if (prefixoTotal) return `${prefixoTotal} Prefere pagar online pelo link ou na entrega?`;
  }

  // Ramo 0.6: Entrega vs. retirada (deve ter precedência sobre pré-reserva/total)
  const ehEntregaVsRetirada =
    /\b(?:retirar\s+na\s+loja|retirada\s+na\s+loja|buscar\s+na\s+loja|receber\s+(?:no\s+seu\s+endere[çc]o|em\s+casa|l[aá]|por\s+entrega)|entrega\s+ou\s+retirada|retirar\s+ou\s+receber|entrega\s+pr[óo]pria|frete\s+gr[aá]tis)\b/i.test(
      bruto
    ) &&
    (bruto.includes("?") || /\b(?:prefere|escolha|quer\s+receber|quer\s+retirar)\b/i.test(bruto));

  if (ehEntregaVsRetirada) {
    const textoSemLista = bruto
      .split(/\r?\n/)
      .filter(
        (l) =>
          !/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/.test(l) &&
          !/^(?:subtotal|total(?:\s+geral|\s+estimado|\s+do\s+pedido)?)\b/i.test(
            l.replace(/^[•*\-\s💰🛒]+/, "")
          )
      )
      .join("\n");
    const limpoEntrega = limparTextoParaTtsSemTruncar(textoSemLista);
    const frasesEntrega = separarFrasesParaTts(limpoEntrega);
    const perguntasEntrega = frasesEntrega
      .filter((f) => f.includes("?"))
      .map((f) => encurtarIntroducaoPergunta(f));
    const fraseBeneficio = frasesEntrega.find(
      (f) =>
        !f.includes("?") &&
        /\b(?:frete\s+gr[aá]tis|entrega\s+pr[óo]pria|taxa\s+de\s+entrega|endere[çc]o\s+cadastrado|sem\s+custo|gr[aá]tis|reais)\b/i.test(
          f
        )
    );
    if (perguntasEntrega.length > 0) {
      const blocoPergEntrega = perguntasEntrega.join(" ");
      if (fraseBeneficio && `${fraseBeneficio} ${blocoPergEntrega}`.length <= 260) {
        return `${fraseBeneficio} ${blocoPergEntrega}`;
      }
      return prepararTextoLeituraCurta(blocoPergEntrega, 260, true);
    }
    const resumoEntrega = prepararTextoLeituraCurta(textoSemLista, 260, true);
    if (resumoEntrega) return resumoEntrega;
  }

  const ehResumoPreReservaOuPedido =
    /\b(?:pr[ée]-reserva|pr[ée]-reservad[oa]|itens separados|subtotal|total geral|total estimado)\b/i.test(
      bruto
    ) || /\btaxa de entrega\s*:?\s*[*_]*\s*(?:R\$\s*\d|gr[aá]tis)/i.test(bruto);

  // Ramo 1: Resumo financeiro ou pré-reserva (nunca confundir Subtotal/Total com lista de vitrine)
  if (ehResumoPreReservaOuPedido) {
    const ehResumoFinanceiroPedido =
      /\b(?:subtotal|total geral|total estimado|itens separados)\b/i.test(bruto) ||
      /\btaxa de entrega\s*:?\s*[*_]*\s*(?:R\$\s*\d|gr[aá]tis)/i.test(bruto) ||
      (!/\b(?:agendad|profissional|às\s+\d)\b/i.test(bruto) && /\btotal\b/i.test(bruto));

    if (ehResumoFinanceiroPedido) {
      const matchTotal = bruto.match(/total(?:\s+geral|\s+estimado)?[*_\s:]*R\$\s*([\d.,]+)/i);
      const totalFalado = matchTotal ? prepararTextoLeituraCurta(`R$ ${matchTotal[1]}`, 60).replace(/\.$/, "") : "";
      const palavraItem =
        /\bproduto/i.test(bruto) && !/\bservi[çc]o/i.test(bruto) ? "produto" : "item";
      const frasePedido = totalFalado
        ? `Deixei os itens em pré-reserva por 5 minutos, total de ${totalFalado}. Deseja acrescentar mais algum ${palavraItem} ou já posso fechar o pedido?`
        : `Deixei os itens separados em pré-reserva por 5 minutos. Deseja acrescentar mais algum ${palavraItem} ou já posso fechar o pedido?`;
      return frasePedido;
    }

    const perguntaObrigatoria = /\bproduto/i.test(bruto)
      ? "Deseja incluir mais algum serviço ou produto, ou já posso confirmar?"
      : "Deseja incluir mais algum serviço no seu pedido ou já posso confirmar na agenda?";

    const linhasSemPergunta = bruto
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          Boolean(l) &&
          !/https?:\/\/|www\./i.test(l) &&
          !/^(?:deseja incluir|deseja acrescentar|subtotal|taxa de entrega|total)/i.test(
            l.replace(/^[•*\-\s💰]+/, "")
          )
      );

    const tetoResumo = Math.max(70, 265 - perguntaObrigatoria.length - 1);
    const resumoLimpo = prepararTextoLeituraCurta(linhasSemPergunta.join(" "), tetoResumo).replace(/\.$/, "");
    return resumoLimpo
      ? `${resumoLimpo}. ${perguntaObrigatoria}`
      : `Deixei pré-reservado para você por 5 minutos. ${perguntaObrigatoria}`;
  }

  // Ramo 2: Consulta de disponibilidade de horários / profissionais
  const ehConsultaDisponibilidadeProfissionais =
    /\b(?:temos dispon[íi]veis|profissionais dispon[íi]veis|profissionais livres|pr[óo]ximo dia livre)\b/i.test(
      bruto
    ) ||
    (/\b(?:para\s+(?:hoje|amanh[ãa]|depois de amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo))\b/i.test(
      bruto
    ) &&
      /\b(?:prefere|hor[aá]rio|profissional|cabeleireira|manicure|pedicure)\b/i.test(bruto));

  if (ehConsultaDisponibilidadeProfissionais) {
    const linhasAgenda = bruto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const aberturaAgenda = linhasAgenda[0] || "";
    const matchData = aberturaAgenda.match(
      /para\s+\*?([^:*\n,]+(?:,\s*dia\s+\d{1,2}\s+de\s+[^:*\n]+)?)\*?/i
    );
    const dataFalada = matchData
      ? prepararTextoLeituraCurta(matchData[1], 60).replace(/\.$/, "")
      : "";

    const itensAgenda = linhasAgenda
      .filter((l) => /^[•*\-]|\d{1,2}\./.test(l))
      .map((l) =>
        prepararTextoLeituraCurta(
          l.replace(/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/, ""),
          90
        ).replace(/\.$/, "")
      )
      .filter((l) => l.length >= 3);

    const jaContemPerguntaAgenda =
      /\?\s*$|\b(?:qual\s+(?:profissional|hor[aá]rio)|tem\s+prefer[êe]ncia|prefere|qual\s+del[ae]s|que\s+hor[aá]rio|gostaria\s+de\s+agendar)\b/i;
    const perguntaFinalAgenda = "Qual profissional e horário você prefere?";
    const prefixoData = dataFalada ? `Para ${dataFalada}, temos disponíveis ` : "Temos disponíveis ";
    const textoItens = itensAgenda.join("; ");

    if (!textoItens) {
      if (jaContemPerguntaAgenda.test(bruto)) {
        return prepararTextoLeituraCurta(bruto, 265);
      }
      const baseLimpa = prepararTextoLeituraCurta(bruto, 190).replace(/[.?!]+$/, "");
      return baseLimpa ? `${baseLimpa}. ${perguntaFinalAgenda}` : perguntaFinalAgenda;
    }

    const itensJaTemPergunta = jaContemPerguntaAgenda.test(textoItens);
    const combinado = itensJaTemPergunta
      ? `${prefixoData}${textoItens}.`
      : `${prefixoData}${textoItens}. ${perguntaFinalAgenda}`;

    if (combinado.length <= 265) {
      return combinado;
    }

    if (itensJaTemPergunta) {
      return prepararTextoLeituraCurta(`${prefixoData}${textoItens}`, 265);
    }

    const espacoItens = Math.max(40, 265 - prefixoData.length - perguntaFinalAgenda.length - 3);
    const itensCortados = prepararTextoLeituraCurta(textoItens, espacoItens).replace(/[.?!]+$/, "");
    return itensCortados
      ? `${prefixoData}${itensCortados}. ${perguntaFinalAgenda}`
      : `${prefixoData}profissionais na agenda. ${perguntaFinalAgenda}`;
  }

  if (!respostaContemListaOuLink(bruto)) {
    return prepararTextoLeituraCurta(bruto, Math.min(280, Math.max(maxChars, 220)), true);
  }

  const temLink = /https?:\/\/|www\.|\/catalogo\//i.test(bruto);
  const linhas = bruto.split(/\r?\n/);
  const linhasLista = linhas.filter((l) => /^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/.test(l));
  const qtdOpcoes = linhasLista.length;
  const temLista = qtdOpcoes >= 2;

  const ehFluxoAgendamento = /\b(?:agendar|hor[aá]rio|profissional|cabeleireira|manicure|pedicure|agenda)\b/i.test(bruto);
  const ehVitrineDestaquesOuCatalogo =
    (Boolean(opcoes?.ehVitrineAmpla) && (temLista || temLink)) ||
    (temLista &&
      (temLink ||
        /\b(?:destaques?|mais vendidos?|sele[çc][ãa]o|v[aá]rias op[çc][õo]es|outras op[çc][õo]es|todas as op[çc][õo]es|cat[aá]logo(?:\s+online|\s+completo)?|qual marca|alguma marca|tratamento|objetivo espec[íi]fico|(?:temos|encontrei)\s+\*?\d+\*?\s+(?:op[çc][õo]es|produtos?))\b/i.test(
          bruto
        )));

  // Ramo 3: Vitrine reduzida / categoria ampla / busca multi-itens com link(s) do catálogo
  const matchesBuscaUrl = Array.from(bruto.matchAll(/[?&]busca=([^&\s]+)/gi))
    .map((m) => {
      try {
        return decodeURIComponent(m[1]).replace(/\+/g, " ").trim().toLowerCase();
      } catch {
        return String(m[1] || "").trim().toLowerCase();
      }
    })
    .filter(Boolean);
  const termosBuscaUnicosUrl = Array.from(new Set(matchesBuscaUrl));
  const ehMultiBuscaDetectadaTts =
    Boolean(opcoes?.ehMultiBuscaVitrine) || termosBuscaUnicosUrl.length >= 2;

  if (ehVitrineDestaquesOuCatalogo || ehMultiBuscaDetectadaTts) {
    if (ehFluxoAgendamento) {
      return "Temos várias opções disponíveis! Deixei os destaques numerados e o link completo logo aqui em cima. Se quiser algum deles, é só me dizer o número e o dia que você prefere.";
    }
    if (ehMultiBuscaDetectadaTts) {
      const termosLista =
        opcoes?.termosMultiBusca && opcoes.termosMultiBusca.length >= 2
          ? opcoes.termosMultiBusca
          : termosBuscaUnicosUrl;
      const juntarTermosNatural = (arr: string[]): string => {
        if (arr.length <= 1) return arr[0] || "produtos";
        if (arr.length === 2) return `${arr[0]} e ${arr[1]}`;
        return `${arr.slice(0, -1).join(", ")} e ${arr[arr.length - 1]}`;
      };
      const resumoTermos =
        termosLista.length >= 2 ? juntarTermosNatural(termosLista.slice(0, 4)) : "ambos";
      return `Encontrei opções de ${resumoTermos} disponíveis! Deixei os destaques numerados e os links logo acima. Você prefere alguma marca ou tratamento específico?`;
    }
    const matchTotalTexto = bruto.match(/\b(?:temos|encontrei)\s+\*?(\d+)\*?\s+(?:op[çc][õo]es|produtos?)/i);
    const totalInformado =
      (opcoes?.totalVitrineAmpla && opcoes.totalVitrineAmpla > 0 ? opcoes.totalVitrineAmpla : null) ||
      (matchTotalTexto ? parseInt(matchTotalTexto[1], 10) : null);

    const chamadaNumero =
      qtdOpcoes >= 2 && qtdOpcoes <= 5
        ? `Se quiser algum deles, é só me dizer o número: ${formatarNumerosOpcoesFalados(qtdOpcoes)}.`
        : "Se quiser algum deles, é só me dizer o número da opção.";

    if (totalInformado && totalInformado > 0) {
      const qtdDestaquesTxt = qtdOpcoes === 3 ? "os 3 destaques" : "os destaques";
      return `Encontrei ${totalInformado} opções disponíveis na loja! Deixei ${qtdDestaquesTxt} numerados e o link do catálogo logo acima. ${chamadaNumero} Ou me fala se você procura alguma marca ou tratamento específico.`;
    }

    const qtdFalada = qtdOpcoes === 3 ? "três destaques" : "os destaques";
    return `Temos várias opções disponíveis! Deixei ${qtdFalada} numerados e o link do catálogo logo acima. ${chamadaNumero} Ou me fala se você procura alguma marca ou tratamento específico.`;
  }

  const linhasAbertura: string[] = [];
  for (const linha of linhas) {
    const trimada = linha.trim();
    if (!trimada) {
      if (linhasAbertura.length > 0) break;
      continue;
    }
    if (/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/.test(trimada)) break;
    if (/https?:\/\/|www\.|\/catalogo\//i.test(trimada)) continue;
    linhasAbertura.push(trimada);
  }

  const aberturaLimpa = prepararTextoLeituraCurta(linhasAbertura.join(" "), 95);

    const complementaAgenda = ehFluxoAgendamento
      ? "Enviei o resumo numerado no texto acima. Pode falar ou digitar o número e o dia que você prefere."
      : "Enviei a lista numerada no texto acima. Pode falar ou digitar o número que eu já coloco no carrinho.";

    // Ramo 4: Lista curta específica (2 a 4 itens sem link, sem vitrine reduzida)
    if (!ehVitrineDestaquesOuCatalogo && !temLink && temLista && qtdOpcoes <= 4) {
      // Regra para listas de produtos: NUNCA ler os itens um por um no áudio
      if (!ehFluxoAgendamento) {
        const textoSemLista = linhas
          .filter((l) => !/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/.test(l))
          .join("\n");
        const perguntasFiltroLista = extrairPerguntasFiltroNaoGenericas(textoSemLista);
        if (perguntasFiltroLista.length > 0) {
          const msgFiltroLista = `Separei ótimas opções para você e mandei a relação aqui no texto. ${perguntasFiltroLista.join(" ")}`;
          return prepararTextoLeituraCurta(msgFiltroLista, Math.max(maxChars, 240), true);
        }
        return "Separei ótimas opções para você e mandei a relação logo aqui no texto. Se quiser algum deles, é só me falar o número que eu incluo no carrinho, ou me diz se procura alguma marca específica.";
      }

      const nomesCurto = linhasLista
        .map((linha) => {
          const semIndice = linha.replace(/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/, "").trim();
          const antesPreco = semIndice
            .replace(/\s*[—–\-|:]\s*R\$.*$/i, "")
            .replace(/\s*\([^)]*R\$[^)]*\)/gi, "")
            .replace(/R\$\s*\d+(?:[.,]\d{1,2})?/gi, "")
            .replace(/[*_~`]/g, "")
            .replace(/[—–|]+$/g, "")
            .trim();
          return prepararTextoLeituraCurta(antesPreco, 42).replace(/\.$/, "");
        })
        .filter((n) => n.length >= 2);

      if (nomesCurto.length >= 2) {
        const listaFalada = formatarListaNomesBr(nomesCurto);
        const msgComNomes = `Temos ${listaFalada}. Pode me falar o número da opção e o dia que você prefere!`;
        if (msgComNomes.length <= maxChars) {
          return prepararTextoLeituraCurta(msgComNomes, maxChars);
        }
      }

      return prepararTextoLeituraCurta(complementaAgenda, maxChars);
    }

    let complementoNatural = "";
    if (temLista && temLink) {
      const chamadaNumeroCurta =
        qtdOpcoes >= 2 && qtdOpcoes <= 5
          ? `Se quiser algum deles, é só me dizer o número: ${formatarNumerosOpcoesFalados(qtdOpcoes)}.`
          : "Se quiser algum deles, é só me dizer o número da opção.";
      complementoNatural = ehFluxoAgendamento
        ? `Temos várias opções! Enviei ${qtdOpcoes} destaques numerados e o link no texto acima. Se quiser algum deles, é só me dizer o número e o dia preferido.`
        : `Temos várias opções disponíveis! Enviei ${qtdOpcoes} destaques numerados e o link do catálogo no texto acima. ${chamadaNumeroCurta} Ou me fala se você procura alguma marca ou tratamento específico.`;
    } else if (temLista) {
      complementoNatural = ehFluxoAgendamento
        ? `Enviei as ${qtdOpcoes} opções numeradas no texto acima. Pode me falar o número da opção e o dia que você prefere.`
        : "Separei diversas opções para você e mandei a relação logo aqui no texto. Se quiser algum deles, é só me falar o número que eu incluo no carrinho, ou me diz se procura alguma marca específica.";
    } else {
      complementoNatural = "Enviei todos os detalhes e o link aqui no texto acima.";
    }

  const maxCharsEfetivo = temLista && temLink ? Math.max(maxChars, 260) : maxChars;

  if (!temLista && temLink && bruto.includes("?")) {
    const resumoComPergunta = prepararTextoLeituraCurta(bruto, maxCharsEfetivo, true);
    if (resumoComPergunta) {
      return resumoComPergunta;
    }
  }

  if (temLista && !temLink && !ehFluxoAgendamento) {
    const textoSemLista = linhas
      .filter((l) => !/^\s*(?:\d{1,2}\s*[\.\)\-:]|[•*-])\s+/.test(l))
      .join("\n");
    const perguntasFiltroLista = extrairPerguntasFiltroNaoGenericas(textoSemLista);
    if (perguntasFiltroLista.length > 0) {
      const msgFiltroLista = `Separei diversas opções para você e mandei a relação aqui no texto. ${perguntasFiltroLista.join(" ")}`;
      return prepararTextoLeituraCurta(msgFiltroLista, Math.max(maxCharsEfetivo, 240), true);
    }
    return complementoNatural;
  }

  if (aberturaLimpa && `${aberturaLimpa} ${complementoNatural}`.length <= maxCharsEfetivo) {
    return prepararTextoLeituraCurta(`${aberturaLimpa} ${complementoNatural}`, maxCharsEfetivo);
  }

  if (aberturaLimpa && !temLista && temLink) {
    const semLinkText = prepararTextoLeituraCurta(bruto, maxChars - 36);
    const combinada = semLinkText
      ? `${semLinkText} O link está logo acima no texto.`
      : complementoNatural;
    return prepararTextoLeituraCurta(combinada, maxChars);
  }

  return prepararTextoLeituraCurta(complementoNatural, maxCharsEfetivo);
}

function respostaPrecisaComplementoTexto(textoOriginal: string, textoCurto: string): boolean {
  if (!textoOriginal) return false;
  if (/https?:\/\/|www\./i.test(textoOriginal)) return true;
  const qtdHorarios = (textoOriginal.match(/\b\d{1,2}(?::\d{2}|h\d{0,2})\b/gi) || []).length;
  const qtdBullets = (textoOriginal.match(/(^|\n)\s*[•*-]\s+/g) || []).length;
  if (qtdHorarios >= 3 || qtdBullets >= 3) return true;
  return textoOriginal.trim().length > textoCurto.length + 60;
}

function validarAssinaturaMp3(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length <= 1000) return false;
  const ehId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const ehMpegSync =
    bytes[0] === 0xff &&
    (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2 || bytes[1] === 0xfa);
  return ehId3 || ehMpegSync;
}

/**
 * Extrai exatamente os bytes PCM 16-bit de container WAV (respeitando tamanho real do chunk "data"
 * e descartando qualquer metadado posterior) ou retorna o buffer PCM bruto.
 */
function extrairPcmDeWavOuBruto(
  rawBytes: Uint8Array,
  ehWav: boolean
): { pcmBytes: Uint8Array; sampleRateWav: number | null } {
  if (!ehWav || rawBytes.byteLength <= 44) {
    return { pcmBytes: rawBytes, sampleRateWav: null };
  }

  const headerRiff = String.fromCharCode(rawBytes[0], rawBytes[1], rawBytes[2], rawBytes[3]);
  const headerWave = String.fromCharCode(rawBytes[8], rawBytes[9], rawBytes[10], rawBytes[11]);
  if (headerRiff !== "RIFF" || headerWave !== "WAVE") {
    return { pcmBytes: rawBytes.subarray(44), sampleRateWav: null };
  }

  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
  let sampleRateWav: number | null = null;
  let offset = 12;

  while (offset + 8 <= rawBytes.byteLength) {
    const chunkId = String.fromCharCode(
      rawBytes[offset],
      rawBytes[offset + 1],
      rawBytes[offset + 2],
      rawBytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;

    if (chunkId === "fmt " && chunkSize >= 16 && dataStart + 16 <= rawBytes.byteLength) {
      sampleRateWav = view.getUint32(dataStart + 4, true);
    } else if (chunkId === "data") {
      const dataEnd = Math.min(rawBytes.byteLength, dataStart + chunkSize);
      return { pcmBytes: rawBytes.subarray(dataStart, dataEnd), sampleRateWav };
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 && chunkSize === 0) break;
    offset = dataStart + paddedSize;
  }

  return { pcmBytes: rawBytes.subarray(44), sampleRateWav };
}

/**
 * Remove eventual ruído residual de vocoder no final, aplica fade-out linear nos últimos 50 ms
 * e anexa silêncio absoluto (0x00) alinhado a múltiplos de 1152 samples para encode MP3 rápido.
 */
function prepararPcm16ComFadeESilencio(
  pcmBytes: Uint8Array,
  sampleRate: number
): Int16Array | null {
  const evenByteLen = pcmBytes.byteLength - (pcmBytes.byteLength % 2);
  const maxSamplesPermitidos = Math.max(1, sampleRate * 20);
  const numSamplesBruto = Math.min(evenByteLen / 2, maxSamplesPermitidos);
  if (numSamplesBruto <= 0) return null;

  let rawSamples: Int16Array;
  if ((pcmBytes.byteOffset & 1) === 0) {
    rawSamples = new Int16Array(pcmBytes.buffer, pcmBytes.byteOffset, numSamplesBruto);
  } else {
    const aligned = new Uint8Array(numSamplesBruto * 2);
    aligned.set(pcmBytes.subarray(0, numSamplesBruto * 2));
    rawSamples = new Int16Array(aligned.buffer);
  }

  // Preservar até o último ponto audível (> 350) + 80 ms de folga natural para remover ruído residual no fim
  const limiarVoz = 350;
  let ultimoIndiceAudivel = -1;
  for (let i = numSamplesBruto - 1; i >= 0; i--) {
    if (Math.abs(rawSamples[i]) >= limiarVoz) {
      ultimoIndiceAudivel = i;
      break;
    }
  }
  const margemFimSamples = Math.round((sampleRate * 80) / 1000);
  const numSamples =
    ultimoIndiceAudivel >= 0
      ? Math.min(numSamplesBruto, ultimoIndiceAudivel + 1 + margemFimSamples)
      : numSamplesBruto;

  const fadeTargetSamples = Math.max(1, Math.round((sampleRate * 50) / 1000));
  const fadeSamples = Math.min(numSamples, fadeTargetSamples);
  const silenceMinSamples = Math.max(1, Math.round((sampleRate * 200) / 1000));
  const totalBase = numSamples + silenceMinSamples;
  const restoBloco = totalBase % 1152;
  const totalAlinhado = restoBloco === 0 ? totalBase : totalBase + (1152 - restoBloco);

  const samplesComSilencio = new Int16Array(totalAlinhado); // cauda inicializada em 0x00
  samplesComSilencio.set(rawSamples.subarray(0, numSamples), 0);

  for (let k = 0; k < fadeSamples; k++) {
    const idx = numSamples - fadeSamples + k;
    const remaining = fadeSamples - 1 - k;
    samplesComSilencio[idx] = Math.round(samplesComSilencio[idx] * (remaining / fadeSamples));
  }

  return samplesComSilencio;
}

async function registrarErroTtsLog(
  supabaseAdmin: SupabaseClient<any> | any | undefined,
  lojaId: string | undefined,
  etapa: string,
  detalhe: string,
  erro?: unknown
): Promise<void> {
  if (!supabaseAdmin) return;
  const etapaLimpa = String(etapa || "tts_audio").trim();
  const codigoErro = `TTS_${etapaLimpa.toUpperCase().replace(/[^A-Z0-9_]/g, "_")}`.slice(0, 50);
  await registrarLogEdge(supabaseAdmin, {
    lojaId: lojaId || null,
    nivel: "ERROR",
    origem: "whatsapp-webhook",
    contexto: "tts_audio",
    codigoErro,
    mensagem: `[${etapaLimpa}] ${String(detalhe || "Erro desconhecido")}`,
    erro,
    rotaUrl: "/functions/v1/whatsapp-webhook",
  });
}

type TtsErroCallback = (etapa: string, detalhe: string) => Promise<void> | void;

async function sintetizarAudioGeminiTts(
  apiKey: string,
  textoLimpo: string,
  onErro?: TtsErroCallback,
  chavesCandidatas?: string[]
): Promise<{ bytes: Uint8Array; mimeType: string; filename: string } | null> {
  const textoFalado = (textoLimpo || "").trim();
  if (!textoFalado) return null;

  const listaChaves = Array.from(
    new Set([...(chavesCandidatas || []), apiKey].map((k) => String(k || "").trim()).filter(Boolean))
  );
  if (listaChaves.length === 0) return null;

  const errosTentativas: string[] = [];

  for (const chaveAtual of listaChaves) {
    const modelosTts = await obterModelosGeminiTts(chaveAtual);
    let chaveInvalida = false;

    for (const modelo of modelosTts) {
      if (chaveInvalida) break;

      for (let tentativa = 1; tentativa <= 1; tentativa++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(chaveAtual)}`;
          const resp = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: textoFalado }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: "Aoede"
                    }
                  }
                }
              }
            })
          });

          if (!resp.ok) {
            const errBody = await resp.text().catch(() => "");
            const msgErro = `HTTP ${resp.status} (${modelo}#${tentativa}): ${errBody.slice(0, 180)}`;
            errosTentativas.push(msgErro);
            console.error("[RUBI TTS ERROR]", msgErro);
            if (resp.status === 404) {
              invalidarCacheModelosGemini(chaveAtual);
            }
            if (ehErroChaveGeminiInvalida(resp.status, errBody)) {
              chaveInvalida = true;
              break;
            }
            if ([429, 500, 502, 503, 504].includes(resp.status) && tentativa < 1) {
              await new Promise((r) => setTimeout(r, 400));
              continue;
            }
            break;
          }

          const data = await resp.json();
          const candidate0 = data?.candidates?.[0];
          const parts = candidate0?.content?.parts || [];
          const audioPart = parts.find((p: any) => p?.inlineData?.data);
          const inlineData = audioPart?.inlineData;
          if (!inlineData?.data) {
            const motivoAusencia =
              candidate0?.finishReason ||
              data?.promptFeedback?.blockReason ||
              "sem_motivo";
            const msgErro = `Resposta Gemini TTS (${modelo}#${tentativa}) sem inlineData.data (finishReason=${motivoAusencia}).`;
            errosTentativas.push(msgErro);
            console.error("[RUBI TTS ERROR]", msgErro);
            if (tentativa < 1) {
              await new Promise((r) => setTimeout(r, 600));
              continue;
            }
            break;
          }

          const rawBytes = base64ToUint8Array(String(inlineData.data));

          const mimeRaw = String(inlineData.mimeType || "audio/L16;rate=24000");
          const mimeLower = mimeRaw.toLowerCase();
          const mimeLimpo = mimeRaw.split(";")[0].trim().toLowerCase() || "audio/mpeg";

          if (mimeLimpo === "audio/mp3" || mimeLimpo === "audio/mpeg") {
            if (!validarAssinaturaMp3(rawBytes)) {
              const headerHex = Array.from(rawBytes.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
              const msgErro = `MP3 direto falhou na validação (${rawBytes.length} bytes, header=${headerHex}).`;
              errosTentativas.push(msgErro);
              console.error("[RUBI TTS ERROR]", msgErro);
              break;
            }
            return { bytes: rawBytes, mimeType: "audio/mpeg", filename: "resposta_rubi.mp3" };
          }

          if (mimeLower.includes("pcm") || mimeLower.includes("l16") || (mimeLower.includes("wav") && rawBytes.length > 44)) {
            const ehWav = mimeLower.includes("wav") && rawBytes.length > 44;
            const { pcmBytes, sampleRateWav } = extrairPcmDeWavOuBruto(rawBytes, ehWav);
            const rateMatch = mimeRaw.match(/rate=(\d+)/i);
            const sampleRateEntrada =
              sampleRateWav || (!ehWav && rateMatch?.[1] ? parseInt(rateMatch[1], 10) : 24000);

            let mp3Bytes: Uint8Array;
            try {
              const Mp3Encoder = (lamejs as any)?.Mp3Encoder || (lamejs as any)?.default?.Mp3Encoder;
              if (!Mp3Encoder) {
                const msgErro = "Mp3Encoder indisponível em @breezystack/lamejs.";
                errosTentativas.push(msgErro);
                console.error("[RUBI TTS ERROR]", msgErro);
                break;
              }

              const samplesPreparados = prepararPcm16ComFadeESilencio(pcmBytes, sampleRateEntrada);
              if (!samplesPreparados) {
                const msgErro = `PCM vazio ou inválido (${pcmBytes.byteLength} bytes).`;
                errosTentativas.push(msgErro);
                console.error("[RUBI TTS ERROR]", msgErro);
                break;
              }

              const mp3enc = new Mp3Encoder(1, sampleRateEntrada, 64);
              const blockSize = 1152 * 8;
              const mp3Chunks: Uint8Array[] = [];

              for (let i = 0; i < samplesPreparados.length; i += blockSize) {
                const slice = samplesPreparados.subarray(i, i + blockSize);
                const buf = mp3enc.encodeBuffer(slice);
                if (buf && buf.length > 0) {
                  const chunk = ArrayBuffer.isView(buf)
                    ? new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
                    : new Uint8Array(buf);
                  mp3Chunks.push(chunk);
                }
              }

              const endBuf = mp3enc.flush();
              if (endBuf && endBuf.length > 0) {
                const endChunk = ArrayBuffer.isView(endBuf)
                  ? new Uint8Array(endBuf.buffer.slice(endBuf.byteOffset, endBuf.byteOffset + endBuf.byteLength))
                  : new Uint8Array(endBuf);
                mp3Chunks.push(endChunk);
              }

              const totalLen = mp3Chunks.reduce((acc, c) => acc + c.length, 0);
              mp3Bytes = new Uint8Array(totalLen);
              let offset = 0;
              for (const chunk of mp3Chunks) {
                mp3Bytes.set(chunk, offset);
                offset += chunk.length;
              }
            } catch (encodeErr: any) {
              const msgErro = `Falha no encode MP3: ${encodeErr?.message || encodeErr}`;
              errosTentativas.push(msgErro);
              console.error("[RUBI TTS ERROR]", msgErro);
              break;
            }

            if (!validarAssinaturaMp3(mp3Bytes)) {
              const headerHex = Array.from(mp3Bytes.slice(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
              const msgErro = `Validação MP3 falhou (${mp3Bytes.length} bytes, header=${headerHex}).`;
              errosTentativas.push(msgErro);
              console.error("[RUBI TTS ERROR]", msgErro);
              break;
            }

            return { bytes: mp3Bytes, mimeType: "audio/mpeg", filename: "resposta_rubi.mp3" };
          }

          if (rawBytes.length <= 1000) {
            const msgErro = `Áudio gerado curto demais (${rawBytes.length} bytes, mime=${mimeLimpo}).`;
            errosTentativas.push(msgErro);
            console.error("[RUBI TTS ERROR]", msgErro);
            break;
          }

          const ext = mimeLimpo.includes("ogg") ? "ogg" : mimeLimpo.includes("aac") ? "aac" : mimeLimpo.includes("mp4") ? "m4a" : "mp3";
          return { bytes: rawBytes, mimeType: mimeLimpo, filename: `rubi-resposta.${ext}` };
        } catch (err: any) {
          const msgErro = `Exceção Gemini TTS (${modelo}#${tentativa}): ${err?.message || err}`;
          errosTentativas.push(msgErro);
          console.error("[RUBI TTS ERROR]", msgErro);
          if (tentativa < 2) {
            await new Promise((r) => setTimeout(r, 400));
            continue;
          }
        } finally {
          clearTimeout(timer);
        }
      }
    }
  }

  if (onErro && errosTentativas.length > 0) {
    await onErro("gemini_tts", errosTentativas.join(" | "));
  }
  return null;
}

async function uploadAudioMeta(
  metaPhoneNumberId: string,
  metaAccessToken: string,
  bytes: Uint8Array,
  mimeType: string,
  filename: string,
  onErro?: TtsErroCallback
): Promise<string | null> {
  try {
    const formData = new FormData();
    formData.append("messaging_product", "whatsapp");
    formData.append("type", mimeType);
    formData.append("file", new Blob([bytes.slice()], { type: mimeType }), filename);

    const resp = await fetch(`https://graph.facebook.com/v21.0/${metaPhoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${metaAccessToken}` },
      body: formData
    });

    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => "");
      const detalhe = `HTTP ${resp.status}: ${errTxt.slice(0, 220)}`;
      console.error("[RUBI TTS ERROR]", "Falha no upload de mídia Meta:", detalhe);
      if (onErro) await onErro("meta_media_upload", detalhe);
      return null;
    }

    const data = await resp.json();
    if (!data?.id) {
      if (onErro) await onErro("meta_media_upload", "Meta retornou sucesso sem media id.");
      return null;
    }
    return data.id;
  } catch (err: any) {
    const detalhe = err?.message || String(err);
    console.error("[RUBI TTS ERROR]", "Exceção no upload de mídia Meta:", detalhe);
    if (onErro) await onErro("meta_media_upload", detalhe);
    return null;
  }
}

async function enviarAudioMeta(
  metaPhoneNumberId: string,
  metaAccessToken: string,
  destinatario: string,
  mediaId: string,
  mimeType: string,
  onErro?: TtsErroCallback
): Promise<boolean> {
  try {
    if (ehTelefoneTecnicoAcompanhante(destinatario)) {
      console.warn("[WhatsAppWebhook] Envio de áudio Meta ignorado para número técnico de acompanhante (01000...).");
      return false;
    }
    const url = `https://graph.facebook.com/v21.0/${metaPhoneNumberId}/messages`;
    const audioPayload = mimeType === "audio/ogg" ? { id: mediaId, voice: true } : { id: mediaId };
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaAccessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: destinatario,
        type: "audio",
        audio: audioPayload
      })
    });

    if (resp.ok) return true;
    const errTxt = await resp.text().catch(() => "");
    const detalhe = `HTTP ${resp.status} (${mimeType}): ${errTxt.slice(0, 220)}`;
    console.error("[RUBI TTS ERROR]", "Erro ao enviar áudio Meta:", detalhe);
    if (onErro) await onErro("meta_audio_send", detalhe);
    return false;
  } catch (err: any) {
    const detalhe = err?.message || String(err);
    console.error("[RUBI TTS ERROR]", "Falha de rede ao enviar áudio Meta:", detalhe);
    if (onErro) await onErro("meta_audio_send", detalhe);
    return false;
  }
}

async function enviarApenasAudioTtsMeta(
  metaPhoneNumberId: string,
  metaAccessToken: string,
  destinatario: string,
  textoParaLer: string,
  geminiApiKey: string,
  opcoes?: {
    supabaseAdmin?: any;
    lojaId?: string;
    textoJaPreparado?: boolean;
    chavesCandidatas?: string[];
    maxCharsAudio?: number;
    ehVitrineAmpla?: boolean;
    totalVitrineAmpla?: number | null;
    ehMultiBuscaVitrine?: boolean;
    termosMultiBusca?: string[];
  }
): Promise<boolean> {
  const onErro: TtsErroCallback = (etapa, detalhe) =>
    registrarErroTtsLog(opcoes?.supabaseAdmin, opcoes?.lojaId, etapa, detalhe);

  try {
    const textoCurto = opcoes?.textoJaPreparado
      ? (textoParaLer || "").trim()
      : gerarResumoFaladoCurtoTts(textoParaLer, opcoes?.maxCharsAudio ?? 220, {
          ehVitrineAmpla: Boolean(opcoes?.ehVitrineAmpla),
          totalVitrineAmpla: opcoes?.totalVitrineAmpla ?? null,
          ehMultiBuscaVitrine: Boolean(opcoes?.ehMultiBuscaVitrine),
          termosMultiBusca: opcoes?.termosMultiBusca
        });
    const temChaves = Boolean(geminiApiKey || (opcoes?.chavesCandidatas && opcoes.chavesCandidatas.length > 0));
    if (!textoCurto || !temChaves) return false;

    const audioGerado = await sintetizarAudioGeminiTts(
      geminiApiKey,
      textoCurto,
      onErro,
      opcoes?.chavesCandidatas
    );
    if (!audioGerado) return false;

    const mediaId = await uploadAudioMeta(
      metaPhoneNumberId,
      metaAccessToken,
      audioGerado.bytes,
      audioGerado.mimeType,
      audioGerado.filename,
      onErro
    );
    if (!mediaId) return false;

    return await enviarAudioMeta(
      metaPhoneNumberId,
      metaAccessToken,
      destinatario,
      mediaId,
      audioGerado.mimeType,
      onErro
    );
  } catch (err: any) {
    const detalhe = err?.message || String(err);
    console.warn("[WhatsAppWebhook] Erro em enviarApenasAudioTtsMeta:", detalhe);
    await onErro("tts_pipeline", detalhe);
    return false;
  }
}

/**
 * Envia a resposta completa em texto (preservando lista numerada, link e botão "Voltar para texto")
 * e envia no mesmo turno o resumo falado curto em áudio TTS.
 */
async function enviarRespostaComTtsMeta(
  metaPhoneNumberId: string,
  metaAccessToken: string,
  destinatario: string,
  textoOriginal: string,
  geminiApiKey: string,
  incluirBotaoDesativarVoz = false,
  opcoes?: {
    supabaseAdmin?: any;
    lojaId?: string;
    chavesCandidatas?: string[];
    onTextoEnviado?: () => Promise<void> | void;
    ehVitrineAmpla?: boolean;
    totalVitrineAmpla?: number | null;
    ehMultiBuscaVitrine?: boolean;
    termosMultiBusca?: string[];
  }
): Promise<boolean> {
  let textoEnviado = false;
  const textoTrimado = (textoOriginal || "").trim();
  const precisaBotaoSeparado = incluirBotaoDesativarVoz && textoTrimado.length > 1024;
  const metaLogCtx: WebhookLogCtx | undefined =
    opcoes?.supabaseAdmin && opcoes?.lojaId
      ? {
          supabaseAdmin: opcoes.supabaseAdmin,
          lojaId: opcoes.lojaId,
          contexto: "envio_resposta_ia_meta"
        }
      : undefined;

  try {
    textoEnviado = incluirBotaoDesativarVoz && !precisaBotaoSeparado
      ? await enviarMensagemInterativaBotaoMeta(
          metaPhoneNumberId,
          metaAccessToken,
          destinatario,
          textoTrimado,
          [{ id: "rubi_desativar_voz", title: "🔇 Voltar para texto" }],
          "",
          metaLogCtx
        )
      : await enviarMensagemMeta(
          metaPhoneNumberId,
          metaAccessToken,
          destinatario,
          textoTrimado,
          metaLogCtx
        );
  } catch (errTxt: any) {
    console.warn("[WhatsAppWebhook] Erro ao enviar texto em enviarRespostaComTtsMeta:", errTxt?.message);
  }

  if (textoEnviado && opcoes?.onTextoEnviado) {
    try {
      await opcoes.onTextoEnviado();
    } catch (_) {}
  }

  let audioEnviado = false;
  try {
    if (geminiApiKey || (opcoes?.chavesCandidatas && opcoes.chavesCandidatas.length > 0)) {
      audioEnviado = await enviarApenasAudioTtsMeta(
        metaPhoneNumberId,
        metaAccessToken,
        destinatario,
        textoTrimado,
        geminiApiKey,
        {
          supabaseAdmin: opcoes?.supabaseAdmin,
          lojaId: opcoes?.lojaId,
          chavesCandidatas: opcoes?.chavesCandidatas,
          maxCharsAudio: 220,
          ehVitrineAmpla: opcoes?.ehVitrineAmpla,
          totalVitrineAmpla: opcoes?.totalVitrineAmpla ?? null,
          ehMultiBuscaVitrine: opcoes?.ehMultiBuscaVitrine,
          termosMultiBusca: opcoes?.termosMultiBusca
        }
      );
    }
  } catch (errTts: any) {
    const detalhe = errTts?.message || String(errTts);
    console.warn("[WhatsAppWebhook] Falha ao gerar/enviar áudio TTS (texto já entregue):", detalhe);
    await registrarErroTtsLog(opcoes?.supabaseAdmin, opcoes?.lojaId, "tts_pipeline", detalhe, errTts);
  }

  if (precisaBotaoSeparado && textoEnviado) {
    try {
      await enviarMensagemInterativaBotaoMeta(
        metaPhoneNumberId,
        metaAccessToken,
        destinatario,
        "Se quiser voltar para texto, toque no botão abaixo:",
        [{ id: "rubi_desativar_voz", title: "🔇 Voltar para texto" }],
        "",
        metaLogCtx
      );
    } catch (_) {}
  }

  return textoEnviado || audioEnviado;
}

async function resolverChaveGeminiLoja(
  supabaseAdmin: any,
  loja: any
): Promise<string> {
  const candidatas = await resolverChavesGeminiCandidatas(supabaseAdmin, loja);
  return candidatas[0] || "";
}

/**
 * Transcreve fielmente áudio recebido do cliente para manter o contexto integral entre turnos.
 */
async function transcreverAudioGemini(
  apiKey: string,
  audioBase64: { data: string; mimeType: string }
): Promise<string | null> {
  const chave = (apiKey || "").trim();
  if (!chave || !audioBase64?.data) return null;

  const modelos = await obterModelosGeminiPorPerfil(chave, "economico");

  for (const modelo of modelos) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(chave)}`;
      const generationConfig = sanitizarGenerationConfigParaModelo(
        {
          temperature: 0,
          maxOutputTokens: 300
        },
        modelo
      );
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: audioBase64.mimeType, data: audioBase64.data } },
                {
                  text: "Transcreva literalmente em português do Brasil tudo que o cliente disse neste áudio, mantendo exatamente nomes de serviços, dias e horários. Retorne apenas a transcrição, sem comentários."
                }
              ]
            }
          ],
          generationConfig
        })
      });
      if (!resp.ok) {
        if (resp.status === 404) {
          invalidarCacheModelosGemini(chave);
        }
        continue;
      }
      const data = await resp.json();
      const txt = extrairTextoPartesGemini(data?.candidates?.[0]?.content?.parts || []);
      if (txt) return txt;
    } catch {
      // Tenta próximo modelo econômico disponível
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

/**
 * Declaração formal das ferramentas (Tools / Function Calling) para o Gemini
 */
const GEMINI_TOOLS_DECLARATIONS = [
  {
    functionDeclarations: [
      {
        name: "registrar_pedido",
        description: "Cria ou atualiza a pré-reserva de produtos (TTL 5 min, status 'pre_venda') sem finalizar ainda. Após acionar, apresente o resumo e pergunte se deseja acrescentar mais algum produto ou fechar o pedido.",
        parameters: {
          type: "OBJECT",
          properties: {
            nome_cliente: {
              type: "STRING",
              description: "Nome do cliente informado durante a conversa."
            },
            tipo_entrega: {
              type: "STRING",
              enum: ["entrega", "retirada"],
              description: "Método de recebimento escolhido pelo cliente (opcional ao apenas adicionar ao carrinho/pré-reserva)."
            },
            modalidade_envio: {
              type: "STRING",
              description: "Nome da modalidade de envio/recebimento escolhida pelo cliente dentre as opções ativas da loja (ex.: 'Retirada na loja', 'Frete próprio', 'Uber Direct', 'Correios / Melhor Envio', 'Transportadora')."
            },
            endereco_entrega: {
              type: "OBJECT",
              properties: {
                cep: { type: "STRING" },
                logradouro: { type: "STRING" },
                numero: { type: "STRING" },
                bairro: { type: "STRING" },
                complemento: { type: "STRING" },
                ponto_referencia: { type: "STRING" }
              },
              description: "Dados de endereço/CEP (confirmar antes de calcular frete ou fechar entrega)."
            },
            forma_pagamento: {
              type: "STRING",
              enum: ["pagar_agora", "acertar_na_loja", "pix", "cartao_credito", "cartao_debito", "dinheiro"],
              description: "Decisão ou forma de pagamento escolhida pelo cliente. NUNCA assuma cartao_credito ou cartao_debito se o cliente disser apenas 'cartão'; pergunte primeiro se é crédito ou débito."
            },
            troco_para: {
              type: "NUMBER",
              description: "Valor para troco caso a forma de pagamento seja dinheiro."
            },
            itens: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  produto_id: { type: "STRING", description: "ID UUID do produto no catálogo." },
                  nome_produto: { type: "STRING", description: "Nome exato do produto." },
                  quantidade: { type: "INTEGER", description: "Quantidade solicitada." },
                  preco_unitario: { type: "NUMBER", description: "Preço unitário em reais." },
                  observacoes: { type: "STRING", description: "Variação, sabor ou observação." }
                },
                required: ["produto_id", "nome_produto", "quantidade", "preco_unitario"]
              },
              description: "Lista dos itens e quantidades validados."
            },
            observacoes_gerais: {
              type: "STRING",
              description: "Observações gerais adicionadas pelo cliente."
            }
          },
          required: ["itens"]
        }
      },
      {
        name: "consultar_horarios_servico",
        description: "Consulta disponibilidade de um ou mais serviços solicitados pelo cliente. IMPORTANTE: Se o cliente ainda NÃO informou data ou dia da semana, OMITA data_agendamento (nunca presuma a data de hoje).",
        parameters: {
          type: "OBJECT",
          properties: {
            produto_id: {
              type: "STRING",
              description: "ID UUID do serviço no catálogo (para serviço único)."
            },
            nome_servico: {
              type: "STRING",
              description: "Nome do serviço solicitado (para serviço único)."
            },
            servicos_ids: {
              type: "ARRAY",
              items: { type: "STRING" },
              description: "Lista de IDs UUID quando o cliente pedir múltiplos serviços na mesma mensagem."
            },
            servicos: {
              type: "ARRAY",
              description: "Lista de múltiplos serviços solicitados pelo cliente para consulta consolidada.",
              items: {
                type: "OBJECT",
                properties: {
                  produto_id: { type: "STRING", description: "ID UUID do serviço." },
                  nome_servico: { type: "STRING", description: "Nome do serviço." },
                  profissional_nome: { type: "STRING", description: "Profissional preferido para este serviço (opcional)." }
                }
              }
            },
            data_agendamento: {
              type: "STRING",
              description: "Data desejada informada pelo cliente no formato YYYY-MM-DD. OMITA se o cliente não informou data nem dia da semana."
            },
            profissional_nome: {
              type: "STRING",
              description: "Nome do profissional preferido pelo cliente (opcional)."
            }
          }
        }
      },
      {
        name: "criar_agendamento_servico",
        description: "Pré-reserva temporariamente (TTL 5 min, status 'pre_agendado') um ou mais serviços escolhidos pelo cliente sem confirmar definitivamente ainda. Após acionar, apresente o resumo e pergunte se deseja acrescentar mais algum procedimento ou confirmar na agenda.",
        parameters: {
          type: "OBJECT",
          properties: {
            produto_id: {
              type: "STRING",
              description: "ID UUID do serviço no catálogo (para agendamento único)."
            },
            nome_servico: {
              type: "STRING",
              description: "Nome do serviço (para agendamento único)."
            },
            profissional_id: {
              type: "STRING",
              description: "ID UUID do profissional escolhido."
            },
            profissional_nome: {
              type: "STRING",
              description: "Nome do profissional escolhido."
            },
            data_agendamento: {
              type: "STRING",
              description: "Data do agendamento no formato YYYY-MM-DD."
            },
            hora_inicio: {
              type: "STRING",
              description: "Horário de início confirmado no formato HH:MM. Opcional se encadear_apos_existente=true ou proximo_horario_disponivel=true."
            },
            proximo_horario_disponivel: {
              type: "BOOLEAN",
              description: "True quando o cliente pedir o próximo horário disponível, primeiro horário, mais cedo possível, agora ou qualquer horário."
            },
            encadear_apos_existente: {
              type: "BOOLEAN",
              description: "True quando o cliente pedir para agendar logo depois/em seguida/após um serviço já agendado no mesmo dia."
            },
            hora_referencia_existente: {
              type: "STRING",
              description: "Horário inicial HH:MM do agendamento existente citado pelo cliente apenas como referência (ex: '09:00' quando disser 'logo depois do que marquei às 9h')."
            },
            agendamentos: {
              type: "ARRAY",
              description: "Lista de agendamentos quando o cliente confirmar múltiplos serviços na mesma conversa.",
              items: {
                type: "OBJECT",
                properties: {
                  produto_id: { type: "STRING", description: "ID UUID do serviço." },
                  nome_servico: { type: "STRING", description: "Nome do serviço." },
                  profissional_id: { type: "STRING", description: "ID UUID do profissional." },
                  profissional_nome: { type: "STRING", description: "Nome do profissional." },
                  data_agendamento: { type: "STRING", description: "Data no formato YYYY-MM-DD." },
                  hora_inicio: { type: "STRING", description: "Horário no formato HH:MM." },
                  para_acompanhante: { type: "BOOLEAN", description: "True quando o serviço for para acompanhante/familiar (esposa, filho, etc.)." },
                  parentesco_acompanhante: { type: "STRING", description: "Parentesco informado (ex: esposa, filho, mãe)." },
                  acompanhante_nome: { type: "STRING", description: "Nome completo do acompanhante quando informado." }
                },
                required: ["nome_servico", "data_agendamento", "hora_inicio"]
              }
            },
            para_acompanhante: {
              type: "BOOLEAN",
              description: "True quando o agendamento for para acompanhante/familiar (esposa, marido, filho, mãe, etc.)."
            },
            parentesco_acompanhante: {
              type: "STRING",
              description: "Grau de parentesco ou vínculo (ex: esposa, filho, mãe)."
            },
            acompanhante_nome: {
              type: "STRING",
              description: "Nome completo do acompanhante/familiar (quando já informado)."
            },
            ja_tem_cadastro_acompanhante: {
              type: "STRING",
              enum: ["sim", "nao", "nao_sei"],
              description: "Resposta do cliente quando perguntado se o acompanhante/terceiro já tem cadastro na loja."
            },
            confirmar_acompanhante_id: {
              type: "STRING",
              description: "UUID do cadastro escolhido ou confirmado pelo cliente na verificação de cadastro/homônimos."
            },
            forcar_novo_pre_cadastro_acompanhante: {
              type: "BOOLEAN",
              description: "True quando o cliente disse 'não é nenhum desses' ou 'não' para criar um novo pré-cadastro sem reutilizar homônimo."
            },
            nome_cliente: {
              type: "STRING",
              description: "Nome do cliente (opcional se já cadastrado)."
            },
            observacoes: {
              type: "STRING",
              description: "Observações adicionais do cliente."
            }
          }
        }
      },
      {
        name: "confirmar_fechamento_whatsapp",
        description: "Avança/conclui a pré-marcação de agenda ('pre_agendado' -> 'confirmado') e/ou o pré-pedido de produtos ('pre_venda' -> 'pendente' / 'aguardando_pagamento'). Para SERVIÇOS puros, confirma imediatamente sem perguntar entrega/pagamento. Para PRODUTOS físicos, valida as opções reais de envio/recebimento da loja (loja_shipping_configs e formas_entrega), endereço/CEP e a regra de pagamento (lojas.aceita_pagamento_na_entrega); se ainda faltar escolha de envio, endereço ou decisão de pagamento, retorna a instrução exata com as opções ativas e o link ?pagar_pedido=<pedido_id> quando aplicável.",
        parameters: {
          type: "OBJECT",
          properties: {
            tipo: {
              type: "STRING",
              enum: ["agendamento", "pedido", "ambos"],
              description: "Tipo de pré-reserva a efetivar."
            },
            tipo_entrega: {
              type: "STRING",
              enum: ["entrega", "retirada"],
              description: "Método de recebimento escolhido pelo cliente para pedido de produto."
            },
            modalidade_envio: {
              type: "STRING",
              description: "Nome exato da opção de envio escolhida dentre as opções ativas da loja."
            },
            cep_entrega: {
              type: "STRING",
              description: "CEP de entrega informado/confirmado pelo cliente."
            },
            endereco_entrega_texto: {
              type: "STRING",
              description: "Endereço completo de entrega confirmado pelo cliente."
            },
            forma_pagamento: {
              type: "STRING",
              enum: ["pagar_agora", "acertar_na_loja", "caderneta", "fiado", "cartao_credito", "cartao_debito", "dinheiro"],
              description: "Decisão ou forma de pagamento escolhida pelo cliente (não processar gateway Pix/Mercado Pago no WhatsApp; para pagamento online use pagar_agora e envie o link direto ?pagar_pedido=<pedido_id>). NUNCA assuma cartao_credito ou cartao_debito se o cliente disser apenas 'cartão'; pergunte primeiro se é crédito ou débito antes de finalizar."
            },
            troco_para: {
              type: "NUMBER",
              description: "Valor para troco caso o cliente pague em dinheiro na entrega."
            }
          }
        }
      },
      {
        name: "solicitar_atendente_humano",
        description: "Pausa a assistência da IA e transfere a conversa para a equipe de atendimento humano no painel Rubi.",
        parameters: {
          type: "OBJECT",
          properties: {
            motivo: {
              type: "STRING",
              description: "Resumo conciso do motivo da solicitação de transbordo humano."
            }
          },
          required: ["motivo"]
        }
      }
    ]
  }
];

const TTL_PRE_RESERVA_MS = 5 * 60 * 1000;

function calcularExpiraEm5MinIso(): string {
  return new Date(Date.now() + TTL_PRE_RESERVA_MS).toISOString();
}

function preReservaEstaVigente(expiraEm?: string | null): boolean {
  if (!expiraEm) return false;
  const ts = new Date(expiraEm).getTime();
  return Number.isFinite(ts) && ts > Date.now();
}

function agendamentoBloqueiaHorario(
  agRow: any,
  sessaoIdAtual?: string | null,
  telefoneClienteNorm?: string | null
): boolean {
  if (!agRow) return false;
  if (agRow.status_agendamento === "pre_agendado") {
    if (!preReservaEstaVigente(agRow.expira_em)) return false;
    if (sessaoIdAtual && agRow.whatsapp_sessao_id && agRow.whatsapp_sessao_id === sessaoIdAtual) {
      return false;
    }
    const foneRow = normalizarTelefoneComDdi(String(agRow.cliente_whatsapp || ""));
    if (telefoneClienteNorm && foneRow && foneRow === telefoneClienteNorm) {
      return false;
    }
    return true;
  }
  return ["agendado", "aguardando_alocacao_gerencia", "confirmado", "em_atendimento"].includes(
    String(agRow.status_agendamento || "")
  );
}

async function renovarTtlPreReservaSessao(
  supabaseAdmin: any,
  lojaId: string,
  sessaoId: string
): Promise<void> {
  if (!lojaId || !sessaoId) return;
  const agoraIso = new Date().toISOString();
  const novoExpiraIso = calcularExpiraEm5MinIso();
  try {
    await Promise.all([
      supabaseAdmin
        .from("pedidos")
        .update({ expira_em: novoExpiraIso, atualizado_em: agoraIso })
        .eq("loja_id", lojaId)
        .eq("whatsapp_sessao_id", sessaoId)
        .eq("status", "pre_venda")
        .gt("expira_em", agoraIso),
      supabaseAdmin
        .from("agendamentos_servicos")
        .update({ expira_em: novoExpiraIso })
        .eq("loja_id", lojaId)
        .eq("whatsapp_sessao_id", sessaoId)
        .eq("status_agendamento", "pre_agendado")
        .gt("expira_em", agoraIso)
    ]);
  } catch (errRenov: any) {
    console.warn("[WhatsAppWebhook] Aviso ao renovar TTL de pré-reserva:", errRenov?.message);
  }
}

async function buscarPreReservaAtivaSessao(
  supabaseAdmin: any,
  lojaId: string,
  sessaoId: string
): Promise<{
  pedido: any;
  itens: any[];
  agendamentos: any[];
} | null> {
  if (!lojaId || !sessaoId) return null;
  try {
    const agoraIso = new Date().toISOString();
    const { data: ped } = await supabaseAdmin
      .from("pedidos")
      .select("id, numero_pedido, subtotal, valor_frete, valor_taxa_domicilio, valor_total, forma_pagamento_catalogo, endereco_entrega, expira_em, metadados")
      .eq("loja_id", lojaId)
      .eq("whatsapp_sessao_id", sessaoId)
      .eq("status", "pre_venda")
      .gt("expira_em", agoraIso)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!ped) return null;

    const [{ data: itens }, { data: ags }] = await Promise.all([
      supabaseAdmin
        .from("itens_pedido")
        .select("id, produto_id, nome_produto, quantidade, preco_venda_unitario, subtotal, tipo_item, observacoes")
        .eq("loja_id", lojaId)
        .eq("pedido_id", ped.id),
      supabaseAdmin
        .from("agendamentos_servicos")
        .select("id, produto_id, cliente_id, cliente_nome, data_agendamento, hora_inicio, hora_fim, status_agendamento, expira_em, produto:produtos(nome), profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)")
        .eq("loja_id", lojaId)
        .eq("pedido_id", ped.id)
        .eq("status_agendamento", "pre_agendado")
    ]);

    return {
      pedido: ped,
      itens: itens || [],
      agendamentos: ags || []
    };
  } catch {
    return null;
  }
}

async function obterMapaEstoqueReservadoOutrasSessoes(
  supabaseAdmin: any,
  lojaId: string,
  sessaoIdExcluir?: string | null
): Promise<Map<string, number>> {
  const mapa = new Map<string, number>();
  if (!lojaId) return mapa;
  try {
    const agoraIso = new Date().toISOString();
    let qPed = supabaseAdmin
      .from("pedidos")
      .select("id, whatsapp_sessao_id")
      .eq("loja_id", lojaId)
      .eq("status", "pre_venda")
      .gt("expira_em", agoraIso);

    const { data: peds } = await qPed;
    const pedIds = (peds || [])
      .filter((p: any) => !sessaoIdExcluir || p.whatsapp_sessao_id !== sessaoIdExcluir)
      .map((p: any) => p.id)
      .filter(Boolean);

    if (pedIds.length === 0) return mapa;

    const { data: itensRes } = await supabaseAdmin
      .from("itens_pedido")
      .select("produto_id, quantidade, tipo_item")
      .eq("loja_id", lojaId)
      .in("pedido_id", pedIds);

    for (const row of itensRes || []) {
      if (!row?.produto_id || row?.tipo_item === "servico") continue;
      const atual = mapa.get(row.produto_id) || 0;
      mapa.set(row.produto_id, atual + Number(row.quantidade || 0));
    }
  } catch (errMap: any) {
    console.warn("[WhatsAppWebhook] Aviso ao calcular estoque reservado em pré-vendas:", errMap?.message);
  }
  return mapa;
}

/**
 * Cria ou atualiza a pré-venda (TTL 5 min, status 'pre_venda') na tabela public.pedidos e public.itens_pedido
 */
const STOPWORDS_BUSCA_PRODUTO_WPP = new Set([
  "oi", "ola", "olá", "bom", "boa", "dia", "tarde", "noite", "tudo", "bem",
  "quero", "queria", "gostaria", "preciso", "procurando", "procuro", "busco",
  "acrescentar", "acrescenta", "adicionar", "adiciona", "incluir", "inclui",
  "colocar", "coloca", "botar", "bota", "poe", "pegar", "pega", "separar",
  "separa", "pedido", "pedidos", "carrinho", "tambem", "mais", "outro",
  "outra", "outros", "outras", "entao", "depois", "tipo", "algo", "coisa",
  "ser", "pode", "poderia", "esse", "essa", "isso", "aquele", "aquela",
  "meu", "minha", "meus", "minhas", "seu", "sua", "voces", "voce", "tem",
  "possui", "possuem", "vende", "vendem", "trabalha", "trabalham", "quais",
  "qual", "quanto", "quantos", "custa", "valor", "preco", "precos", "algum",
  "alguma", "alguns", "algumas", "opcao", "opcoes", "item", "itens", "produto",
  "produtos", "servico", "servicos", "marca", "marcas", "melhor", "melhores",
  "vendido", "vendidos", "destaque", "destaques", "mostra", "mostrar", "ver",
  "passa", "manda", "mande", "envia", "enviar", "lista", "listar", "para",
  "pra", "com", "sem", "que", "uns", "umas", "um", "uma", "os", "as", "o",
  "a", "de", "do", "da", "dos", "das", "em", "no", "na", "por", "favor",
  "pfv", "ai", "aqui", "la", "ne", "hoje", "amanha", "agora", "agendar",
  "marcar", "fazer", "comprar", "levar", "audio", "texto", "disponivel",
  "disponiveis", "estoque", "temos"
]);

function extrairTokensBuscaProdutoTexto(texto?: string | null): string[] {
  const norm = String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!norm) return [];
  return norm
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !STOPWORDS_BUSCA_PRODUTO_WPP.has(t));
}

function pluralizarTermoBuscaRotulo(termo: string): string {
  const limpo = String(termo || "").trim();
  if (!limpo) return "produtos";
  const partes = limpo.split(/\s+/);
  const ultimo = partes[partes.length - 1];
  const ultNorm = ultimo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  let plural = ultimo;
  if (ultNorm.length >= 3 && !ultNorm.endsWith("s")) {
    if (ultNorm.endsWith("r") || ultNorm.endsWith("z")) {
      plural = `${ultimo}es`;
    } else if (ultNorm.endsWith("m")) {
      plural = `${ultimo.slice(0, -1)}ns`;
    } else if (ultNorm.endsWith("ao")) {
      plural = `${ultimo.slice(0, -2)}ões`;
    } else if (ultNorm.endsWith("al")) {
      plural = `${ultimo.slice(0, -2)}ais`;
    } else {
      plural = `${ultimo}s`;
    }
  }
  partes[partes.length - 1] = plural;
  return partes.join(" ");
}

function distribuirVagasPorGrupos<T>(
  grupos: Array<{ itens: T[] }>,
  modoVozAtivo: boolean
): number[] {
  const qtdGrupos = grupos.length;
  if (qtdGrupos === 0) return [];
  if (qtdGrupos === 1) {
    const total = grupos[0].itens.length;
    return [modoVozAtivo ? Math.min(3, total) : (total > 6 ? 3 : total)];
  }

  // Para 2 termos: 2 opções de cada = 4 itens numerados (1 a 4)
  // Para 3+ termos: ao menos 1 de cada, distribuindo sobras até o teto equilibrado
  const tetoTotal = qtdGrupos === 2 ? 4 : Math.max(qtdGrupos, modoVozAtivo ? 4 : 6);
  const cotas: number[] = grupos.map((g) => (g.itens.length > 0 ? 1 : 0));
  let usado = cotas.reduce((acc, c) => acc + c, 0);

  let progrediu = true;
  while (usado < tetoTotal && progrediu) {
    progrediu = false;
    for (let i = 0; i < qtdGrupos && usado < tetoTotal; i++) {
      if (cotas[i] < grupos[i].itens.length && (qtdGrupos > 2 || cotas[i] < 2 || grupos.every((g, idx) => idx === i || cotas[idx] >= g.itens.length))) {
        cotas[i]++;
        usado++;
        progrediu = true;
      }
    }
  }

  return cotas;
}

interface GrupoAmbiguidadeProdutoInput {
  termoExibicao: string;
  termoBuscaUrl: string;
  correspondentes: any[];
}

function formatarRespostaAmbiguidadeMultiProduto(params: {
  loja: any;
  urlPublicaSistema?: string | null;
  grupos: GrupoAmbiguidadeProdutoInput[];
  modoVozAtivo?: boolean;
}): {
  success: false;
  ambiguidade_produto: true;
  termo_busca: string;
  termo_busca_url: string;
  total_encontrados: number;
  link_catalogo_filtrado: string;
  links_catalogo_filtrados: Array<{ rotulo: string; url: string }>;
  grupos_ambiguos: GrupoAmbiguidadeProdutoInput[];
  erro: string;
} {
  const { loja, urlPublicaSistema, modoVozAtivo } = params;
  // Deduplica por termoBuscaUrl preservando ordem e unindo produtos
  const mapaUnicos = new Map<string, GrupoAmbiguidadeProdutoInput>();
  for (const g of params.grupos) {
    if (!g || !Array.isArray(g.correspondentes) || g.correspondentes.length === 0) continue;
    const chave = String(g.termoBuscaUrl || g.termoExibicao || "").trim().toLowerCase();
    if (!chave) continue;
    const existente = mapaUnicos.get(chave);
    if (!existente) {
      mapaUnicos.set(chave, {
        termoExibicao: g.termoExibicao,
        termoBuscaUrl: g.termoBuscaUrl,
        correspondentes: [...g.correspondentes]
      });
    } else {
      const ids = new Set(existente.correspondentes.map((p: any) => p.id));
      for (const p of g.correspondentes) {
        if (!ids.has(p.id)) {
          existente.correspondentes.push(p);
          ids.add(p.id);
        }
      }
    }
  }

  const gruposOrdenados = Array.from(mapaUnicos.values()).map((g) => ({
    ...g,
    itens: [...g.correspondentes].sort((a, b) => {
      const dA = a.destaque ? 0 : 1;
      const dB = b.destaque ? 0 : 1;
      if (dA !== dB) return dA - dB;
      return String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR");
    })
  }));

  if (gruposOrdenados.length <= 1) {
    const unico = gruposOrdenados[0] || params.grupos[0];
    const respUnica = formatarRespostaAmbiguidadeProduto({
      loja,
      urlPublicaSistema,
      termoExibicao: unico.termoExibicao,
      termoBuscaUrl: unico.termoBuscaUrl,
      correspondentes: unico.correspondentes,
      modoVozAtivo
    });
    return {
      ...respUnica,
      links_catalogo_filtrados: [
        {
          rotulo: pluralizarTermoBuscaRotulo(unico.termoExibicao),
          url: respUnica.link_catalogo_filtrado
        }
      ],
      grupos_ambiguos: [unico]
    };
  }

  const cotas = distribuirVagasPorGrupos(gruposOrdenados, Boolean(modoVozAtivo));
  const urlBase = obterLinkCatalogoLoja(loja, urlPublicaSistema);
  let numeroAtual = 1;
  const secoes: string[] = [];
  const resumosContagem: string[] = [];
  const linksFiltrados: Array<{ rotulo: string; url: string }> = [];

  for (let i = 0; i < gruposOrdenados.length; i++) {
    const g = gruposOrdenados[i];
    const rotuloPlural = pluralizarTermoBuscaRotulo(g.termoExibicao);
    const exibidos = g.itens.slice(0, cotas[i]);
    const urlFiltrada = g.termoBuscaUrl
      ? montarLinkCatalogoComBusca(urlBase, g.termoBuscaUrl)
      : urlBase;
    linksFiltrados.push({ rotulo: rotuloPlural, url: urlFiltrada });
    resumosContagem.push(`${g.itens.length} ${g.itens.length === 1 ? "opção" : "opções"} de ${rotuloPlural}`);

    const linhasGrupo = exibidos.map((p: any) => {
      const precoPromo = Number(p.preco_promocional || 0);
      const precoEfetivo = p.promocao_ativa && precoPromo > 0 ? precoPromo : Number(p.preco_venda_varejo || 0);
      return `${numeroAtual++}. *${p.nome}* — R$ ${formatarMoedaBr(precoEfetivo)}`;
    });

    secoes.push(`*${rotuloPlural.charAt(0).toUpperCase()}${rotuloPlural.slice(1)}:*\n${linhasGrupo.join("\n")}`);
  }

  const cabecalhoContagem =
    resumosContagem.length === 2
      ? `${resumosContagem[0]} e ${resumosContagem[1]}`
      : `${resumosContagem.slice(0, -1).join(", ")} e ${resumosContagem[resumosContagem.length - 1]}`;
  const totalGeral = gruposOrdenados.reduce((acc, g) => acc + g.itens.length, 0);
  const exemploEscolha =
    numeroAtual - 1 >= 3 ? `ex.: 1 e ${Math.min(3, numeroAtual - 1)}` : "ex.: 1 e 2";
  const blocoLinks = linksFiltrados
    .map((l) => `🔗 Ver ${l.rotulo}: ${l.url}`)
    .join("\n");

  const erro = [
    `Encontrei ${cabecalhoContagem} disponíveis na loja! Separei destaques de cada para você escolher:`,
    "",
    secoes.join("\n\n"),
    "",
    `Responda com os números desejados (${exemploEscolha}) para eu adicionar ao seu pedido, ou me diga a marca ou tratamento que você procura.`,
    "",
    blocoLinks
  ].join("\n");

  return {
    success: false,
    ambiguidade_produto: true,
    termo_busca: gruposOrdenados.map((g) => g.termoExibicao).join(", "),
    termo_busca_url: gruposOrdenados[0].termoBuscaUrl,
    total_encontrados: totalGeral,
    link_catalogo_filtrado: linksFiltrados[0]?.url || urlBase,
    links_catalogo_filtrados: linksFiltrados,
    grupos_ambiguos: gruposOrdenados.map(({ termoExibicao, termoBuscaUrl, correspondentes }) => ({
      termoExibicao,
      termoBuscaUrl,
      correspondentes
    })),
    erro
  };
}

function formatarRespostaAmbiguidadeProduto(params: {
  loja: any;
  urlPublicaSistema?: string | null;
  termoExibicao: string;
  termoBuscaUrl: string;
  correspondentes: any[];
  modoVozAtivo?: boolean;
}): {
  success: false;
  ambiguidade_produto: true;
  termo_busca: string;
  termo_busca_url: string;
  total_encontrados: number;
  link_catalogo_filtrado: string;
  grupos_ambiguos?: GrupoAmbiguidadeProdutoInput[];
  links_catalogo_filtrados?: Array<{ rotulo: string; url: string }>;
  erro: string;
} {
  const { loja, urlPublicaSistema, termoExibicao, termoBuscaUrl, correspondentes, modoVozAtivo } = params;
  const total = correspondentes.length;
  const ordenados = [...correspondentes].sort((a, b) => {
    const dA = a.destaque ? 0 : 1;
    const dB = b.destaque ? 0 : 1;
    if (dA !== dB) return dA - dB;
    return String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR");
  });

  const limiteLista = modoVozAtivo ? 3 : (total > 6 ? 3 : total);
  const exibidos = ordenados.slice(0, limiteLista);
  const ehSelecao = total > exibidos.length;

  const linhas = exibidos.map((p: any, i: number) => {
    const precoPromo = Number(p.preco_promocional || 0);
    const precoEfetivo = p.promocao_ativa && precoPromo > 0 ? precoPromo : Number(p.preco_venda_varejo || 0);
    return `${i + 1}. *${p.nome}* — R$ ${formatarMoedaBr(precoEfetivo)}`;
  });

  const numsTxt =
    exibidos.length === 2
      ? "1 ou 2"
      : `${exibidos.slice(0, -1).map((_, i) => i + 1).join(", ")} ou ${exibidos.length}`;

  const urlBase = obterLinkCatalogoLoja(loja, urlPublicaSistema);
  const urlFiltrada = termoBuscaUrl ? montarLinkCatalogoComBusca(urlBase, termoBuscaUrl) : urlBase;
  const cabecalho = ehSelecao
    ? `Encontrei ${total} opções de ${termoExibicao} disponíveis na loja! Separei ${exibidos.length} destaques para você escolher:`
    : `Encontrei ${total} opções de ${termoExibicao} disponíveis na loja! Qual você prefere adicionar?`;

  const erro = [
    cabecalho,
    "",
    ...linhas,
    "",
    `Responda com o número (${numsTxt}) para eu adicionar ao seu pedido, ou me diga a marca ou tratamento que você procura.`,
    "",
    `🔗 Ver todas as opções no catálogo:\n${urlFiltrada}`
  ].join("\n");

  return {
    success: false,
    ambiguidade_produto: true,
    termo_busca: termoExibicao,
    termo_busca_url: termoBuscaUrl,
    total_encontrados: total,
    link_catalogo_filtrado: urlFiltrada,
    erro,
    grupos_ambiguos: [{ termoExibicao, termoBuscaUrl, correspondentes }],
    links_catalogo_filtrados: [{ rotulo: pluralizarTermoBuscaRotulo(termoExibicao), url: urlFiltrada }]
  };
}

async function salvarPedidoNoBanco(
  supabaseAdmin: any,
  loja: any,
  telefoneCliente: string,
  args: any,
  sessaoId: string | null,
  clienteIdentificado?: ClienteIdentificadoContexto | null,
  opcoes?: {
    textoMensagemAtual?: string | null;
    urlPublicaSistema?: string | null;
    clienteEscolheuPorNumero?: boolean;
    modoVozAtivo?: boolean;
  }
): Promise<{
  success: boolean;
  ambiguidade_produto?: boolean;
  termo_busca?: string;
  termo_busca_url?: string;
  total_encontrados?: number;
  link_catalogo_filtrado?: string;
  links_catalogo_filtrados?: Array<{ rotulo: string; url: string }>;
  grupos_ambiguos?: GrupoAmbiguidadeProdutoInput[];
  erro?: string;
  modo?: string;
  pedido_id?: string;
  subtotal?: number;
  subtotal_servicos?: number;
  subtotal_produtos?: number;
  tem_servicos_e_produtos?: boolean;
  valor_frete?: number;
  valor_total?: number;
  resumo_totais_formatado?: string;
  tipo_entrega?: string;
  forma_pagamento?: string;
  expira_em?: string;
  itens_resumo?: Array<{ nome_produto: string; quantidade: number; preco_unitario: number; subtotal: number }>;
  pergunta_encerramento?: string;
}> {
  try {
    if (!args.itens || !Array.isArray(args.itens) || args.itens.length === 0) {
      return { success: false, erro: "O pedido precisa conter pelo menos um item." };
    }

    const agoraIso = new Date().toISOString();
    const expiraEm5Min = calcularExpiraEm5MinIso();

    // Verificar se já existe pedido pre_venda vigente nesta sessão
    let pedidoExistente: any = null;
    let itensExistentesPedido: any[] = [];
    if (sessaoId) {
      const { data: pedPre } = await supabaseAdmin
        .from("pedidos")
        .select("*")
        .eq("loja_id", loja.id)
        .eq("whatsapp_sessao_id", sessaoId)
        .eq("status", "pre_venda")
        .gt("expira_em", agoraIso)
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (pedPre) {
        pedidoExistente = pedPre;
        const { data: itensDb } = await supabaseAdmin
          .from("itens_pedido")
          .select("*")
          .eq("loja_id", loja.id)
          .eq("pedido_id", pedPre.id);
        itensExistentesPedido = itensDb || [];
      }
    }

    const reservadoOutrasSessoes = await obterMapaEstoqueReservadoOutrasSessoes(
      supabaseAdmin,
      loja.id,
      sessaoId
    );

    // 1. Validar produtos e calcular subtotal com preços reais do banco + saldo disponível real
    const produtoIds = args.itens.map((it: any) => it.produto_id).filter(Boolean);
    const { data: produtosBanco } = await supabaseAdmin
      .from("produtos")
      .select("id, nome, preco_custo, preco_venda_varejo, preco_promocional, promocao_ativa, quantidade_estoque, tipo_unidade, unidade_medida, ativo, destaque, exibir_catalogo, exclusivo_combo, tipo_item, requer_agendamento, categoria_id, subcategoria_id")
      .in("id", produtoIds)
      .eq("loja_id", loja.id);

    const mapaProdutos = new Map<string, any>((produtosBanco || []).map((p: any) => [p.id, p]));
    const qtdNaSessaoPorProduto = new Map<string, number>();
    for (const itEx of itensExistentesPedido) {
      if (itEx.produto_id && itEx.tipo_item !== "servico") {
        qtdNaSessaoPorProduto.set(
          itEx.produto_id,
          (qtdNaSessaoPorProduto.get(itEx.produto_id) || 0) + Number(itEx.quantidade || 0)
        );
      }
    }

    // Cache sob demanda dos produtos físicos ativos e visíveis no catálogo (para detectar buscas genéricas/ambíguas)
    let catalogoFisicoVisivelCache: Array<any & { _categoriaNome: string; _subcategoriaNome: string }> | null = null;
    const carregarCatalogoFisicoVisivel = async () => {
      if (catalogoFisicoVisivelCache) return catalogoFisicoVisivelCache;
      const [prodsVisRes, catsVisRes] = await Promise.all([
        supabaseAdmin
          .from("produtos")
          .select("id, nome, preco_custo, preco_venda_varejo, preco_promocional, promocao_ativa, quantidade_estoque, tipo_unidade, unidade_medida, ativo, destaque, exibir_catalogo, exclusivo_combo, tipo_item, requer_agendamento, categoria_id, subcategoria_id")
          .eq("loja_id", loja.id)
          .eq("ativo", true)
          .or("exclusivo_combo.is.null,exclusivo_combo.eq.false")
          .or("exibir_catalogo.is.null,exibir_catalogo.eq.true")
          .or("tipo_item.is.null,tipo_item.neq.servico")
          .or("requer_agendamento.is.null,requer_agendamento.eq.false")
          .order("nome", { ascending: true })
          .limit(500),
        supabaseAdmin
          .from("categorias")
          .select("id, nome")
          .eq("loja_id", loja.id)
          .eq("ativo", true)
      ]);
      const mapaCats = new Map<string, string>(
        (catsVisRes.data || []).map((c: any) => [c.id, String(c.nome || "")])
      );
      const lista = (prodsVisRes.data || [])
        .filter((p: any) => p.exclusivo_combo !== true && p.exibir_catalogo !== false)
        .filter((p: any) => {
          if (p.quantidade_estoque === null || p.quantidade_estoque === undefined) return true;
          const livre = Number(p.quantidade_estoque || 0) - (reservadoOutrasSessoes.get(p.id) || 0) - (qtdNaSessaoPorProduto.get(p.id) || 0);
          return livre > 0;
        })
        .map((p: any) => ({
          ...p,
          _categoriaNome: (p.categoria_id && mapaCats.get(p.categoria_id)) || "",
          _subcategoriaNome: (p.subcategoria_id && mapaCats.get(p.subcategoria_id)) || ""
        }));
      catalogoFisicoVisivelCache = lista;
      return lista;
    };

    const normSemAcento = (s: string) =>
      String(s || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

    const tokensMsgAtual = extrairTokensBuscaProdutoTexto(opcoes?.textoMensagemAtual);
    const clienteEscolheuPorNumero = Boolean(opcoes?.clienteEscolheuPorNumero);

    const buscarCompativeisCatalogo = (lista: any[], tokens: string[]) => {
      const singulares = Array.from(new Set(tokens.map(singularizarTermoBuscaSimples)));
      const porNomeSubcat = lista.filter((p: any) => {
        const alvo = normSemAcento(`${p.nome} ${p._subcategoriaNome}`);
        return singulares.every((tok) => alvo.includes(tok));
      });
      const encontrados =
        porNomeSubcat.length > 0
          ? porNomeSubcat
          : lista.filter((p: any) => {
              const alvo = normSemAcento(`${p.nome} ${p._subcategoriaNome} ${p._categoriaNome}`);
              return singulares.every((tok) => alvo.includes(tok));
            });
      return { encontrados, termoBuscaUrl: singulares.join(" ") };
    };

    let subtotalNovos = 0;
    const itensValidados: any[] = [];
    const gruposAmbiguos: GrupoAmbiguidadeProdutoInput[] = [];

    for (const item of args.itens) {
      let prodDb = mapaProdutos.get(item.produto_id);
      let itemAmbiguoNoLaco = false;

      // Fallback: se não achar por id exato, busca entre todos os ativos/visíveis (nunca assume o 1º em busca ambígua)
      if (!prodDb && item.nome_produto) {
        const listaCat = await carregarCatalogoFisicoVisivel();
        const tokensNomeItem = extrairTokensBuscaProdutoTexto(String(item.nome_produto));
        if (tokensNomeItem.length > 0) {
          const { encontrados, termoBuscaUrl } = buscarCompativeisCatalogo(listaCat, tokensNomeItem);
          if (encontrados.length > 1) {
            gruposAmbiguos.push({
              termoExibicao: tokensNomeItem.join(" "),
              termoBuscaUrl,
              correspondentes: encontrados
            });
            itemAmbiguoNoLaco = true;
          } else if (encontrados.length === 1) {
            prodDb = encontrados[0];
          }
        }
        if (!prodDb && !itemAmbiguoNoLaco) {
          const { data: prodPorNome } = await supabaseAdmin
            .from("produtos")
            .select("id, nome, preco_custo, preco_venda_varejo, preco_promocional, promocao_ativa, quantidade_estoque, tipo_unidade, unidade_medida, ativo, destaque, exibir_catalogo, exclusivo_combo, tipo_item, requer_agendamento, categoria_id, subcategoria_id")
            .ilike("nome", `%${item.nome_produto.trim()}%`)
            .eq("loja_id", loja.id)
            .eq("ativo", true)
            .limit(2);

          if (prodPorNome && prodPorNome.length === 1) {
            prodDb = prodPorNome[0];
          }
        }
      }

      if (itemAmbiguoNoLaco) {
        continue;
      }

      if (!prodDb || prodDb.ativo === false) {
        return {
          success: false,
          erro: `O item "${item.nome_produto || item.produto_id}" não está ativo ou não consta no catálogo.`
        };
      }

      const ehServico = prodDb.tipo_item === "servico" || prodDb.requer_agendamento === true;

      // Guarda anti-ambiguidade: se o cliente pediu termo genérico (ex.: "acrescentar um shampoo")
      // sem escolher por número ou nome inequívoco, NÃO adiciona automaticamente o 1º item.
      if (!ehServico && !clienteEscolheuPorNumero && tokensMsgAtual.length > 0) {
        const listaCat = await carregarCatalogoFisicoVisivel();
        const itemCatInfo = listaCat.find((p: any) => p.id === prodDb.id);
        const alvoProdDb = normSemAcento(
          `${prodDb.nome} ${itemCatInfo?._subcategoriaNome || ""} ${itemCatInfo?._categoriaNome || ""}`
        );
        const tokensDoItemNaMensagem = tokensMsgAtual.filter((tok) => {
          const sing = singularizarTermoBuscaSimples(tok);
          return alvoProdDb.includes(tok) || alvoProdDb.includes(sing);
        });

        if (tokensDoItemNaMensagem.length > 0) {
          const { encontrados, termoBuscaUrl } = buscarCompativeisCatalogo(
            listaCat,
            tokensDoItemNaMensagem
          );
          if (encontrados.length > 1) {
            gruposAmbiguos.push({
              termoExibicao: tokensDoItemNaMensagem.join(" "),
              termoBuscaUrl,
              correspondentes: encontrados
            });
            continue;
          }
        }
      }

      const qtd = Math.max(1, parseInt(item.quantidade) || 1);
      if (!ehServico && prodDb.quantidade_estoque !== null) {
        const estoqueFisico = Number(prodDb.quantidade_estoque || 0);
        const reservadoOutros = reservadoOutrasSessoes.get(prodDb.id) || 0;
        const jaNaSessao = qtdNaSessaoPorProduto.get(prodDb.id) || 0;
        const saldoLivreParaAdicionar = Math.max(0, estoqueFisico - reservadoOutros - jaNaSessao);

        if (saldoLivreParaAdicionar <= 0) {
          return {
            success: false,
            erro: `O produto "${prodDb.nome}" está temporariamente sem unidades livres disponíveis no momento.`
          };
        }
        if (qtd > saldoLivreParaAdicionar) {
          return {
            success: false,
            erro: `Para o produto "${prodDb.nome}", temos apenas ${saldoLivreParaAdicionar} unidade(s) disponível(is) no momento.`
          };
        }
        qtdNaSessaoPorProduto.set(prodDb.id, jaNaSessao + qtd);
      }

      // Preço de custo real (prioriza variação quando informada) e unidade do produto
      let precoCustoUnit = Number(prodDb.preco_custo ?? 0);
      const variacaoIdItem = item.variacao_id ? String(item.variacao_id).trim() : null;
      if (variacaoIdItem) {
        try {
          const { data: varCustoDb } = await supabaseAdmin
            .from("variacoes_produto")
            .select("preco_custo")
            .eq("id", variacaoIdItem)
            .eq("loja_id", loja.id)
            .maybeSingle();
          if (varCustoDb && varCustoDb.preco_custo !== null && varCustoDb.preco_custo !== undefined) {
            precoCustoUnit = Number(varCustoDb.preco_custo);
          }
        } catch (_) {}
      }
      const tipoUnidadeItem =
        String(prodDb.tipo_unidade || prodDb.unidade_medida || "un")
          .trim()
          .toLowerCase()
          .slice(0, 20) || "un";
      const unidadeMedidaItem =
        String(prodDb.unidade_medida || tipoUnidadeItem || "UN")
          .trim()
          .toUpperCase()
          .slice(0, 10) || "UN";

      // Preço de venda real (respeita promoção se ativa)
      const precoPromo = Number(prodDb.preco_promocional || 0);
      const precoVenda = (prodDb.promocao_ativa && precoPromo > 0)
        ? precoPromo
        : Number(prodDb.preco_venda_varejo || item.preco_unitario || 0);

      const subItem = Number((qtd * precoVenda).toFixed(2));
      subtotalNovos += subItem;

      itensValidados.push({
        loja_id: loja.id,
        produto_id: prodDb.id,
        ...(variacaoIdItem ? { variacao_id: variacaoIdItem } : {}),
        nome_produto: prodDb.nome,
        preco_custo_unitario: Number.isFinite(precoCustoUnit) ? precoCustoUnit : 0,
        preco_venda_unitario: precoVenda,
        quantidade: qtd,
        quantidade_solicitada: qtd,
        subtotal: subItem,
        tipo_item: ehServico ? "servico" : "produto",
        tipo_unidade: tipoUnidadeItem,
        unidade_medida: unidadeMedidaItem,
        tabela_preco_utilizada: "varejo",
        observacoes: item.observacoes ? String(item.observacoes).slice(0, 200) : null
      });
    }

    if (gruposAmbiguos.length > 0) {
      if (gruposAmbiguos.length >= 2) {
        return formatarRespostaAmbiguidadeMultiProduto({
          loja,
          urlPublicaSistema: opcoes?.urlPublicaSistema,
          grupos: gruposAmbiguos,
          modoVozAtivo: opcoes?.modoVozAtivo
        });
      }
      const unicoAmb = gruposAmbiguos[0];
      return formatarRespostaAmbiguidadeProduto({
        loja,
        urlPublicaSistema: opcoes?.urlPublicaSistema,
        termoExibicao: unicoAmb.termoExibicao,
        termoBuscaUrl: unicoAmb.termoBuscaUrl,
        correspondentes: unicoAmb.correspondentes,
        modoVozAtivo: opcoes?.modoVozAtivo
      });
    }

    const todosItensCombinados = [...itensExistentesPedido, ...itensValidados];
    const subtotalServicos = Number(
      todosItensCombinados
        .filter((it: any) => it.tipo_item === "servico")
        .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );
    const subtotalProdutos = Number(
      todosItensCombinados
        .filter((it: any) => it.tipo_item !== "servico")
        .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );
    const subtotalConsolidado = Number((subtotalServicos + subtotalProdutos).toFixed(2));
    const temProdutoPedido = todosItensCombinados.some((it: any) => it.tipo_item !== "servico");
    const temServicoPedido = todosItensCombinados.some((it: any) => it.tipo_item === "servico");
    const ehPedidoHibrido = temProdutoPedido && temServicoPedido;

    // [PEIXINHO 1] Base de cálculo de Frete Grátis em pedidos híbridos:
    // soma apenas produtos + serviços em domicílio (modalidade_local === 'externo'), ignorando serviços na loja.
    let agsPedidoPre: any[] = [];
    if (pedidoExistente?.id && temServicoPedido) {
      const { data: agsDb } = await supabaseAdmin
        .from("agendamentos_servicos")
        .select("id, item_pedido_id, produto_id, modalidade_local")
        .eq("loja_id", loja.id)
        .eq("pedido_id", pedidoExistente.id)
        .neq("status_agendamento", "cancelado");
      agsPedidoPre = agsDb || [];
    }
    const baseFreteGratis = calcularSubtotalElegivelFreteGratis(todosItensCombinados, agsPedidoPre);

    // 2. Calcular taxa de entrega / frete usando somente opções ativas da loja
    const opcoesEnvioLoja = await listarOpcoesEnvioLojaWebhook(
      supabaseAdmin,
      loja,
      null,
      null,
      baseFreteGratis.subtotalElegivel
    );
    const tipoEntregaEfetivo = args.tipo_entrega || pedidoExistente?.metadados?.tipo_entrega || "retirada";
    const modalidadeEnvioArg = String(args.modalidade_envio || pedidoExistente?.metadados?.modalidade_envio || "").trim();
    const opcaoEnvioSelecionada = selecionarOpcaoEnvioWebhook(opcoesEnvioLoja.opcoes, tipoEntregaEfetivo, modalidadeEnvioArg);
    let valorFrete = 0;
    if (tipoEntregaEfetivo === "entrega") {
      if (opcoesEnvioLoja.elegivelFreteGratis && (!opcaoEnvioSelecionada || !opcaoEnvioSelecionada.somente_online)) {
        valorFrete = 0;
      } else if (opcaoEnvioSelecionada && typeof opcaoEnvioSelecionada.valor_frete === "number") {
        valorFrete = opcaoEnvioSelecionada.valor_frete;
      } else {
        valorFrete = 0;
      }
    }

    const valorTaxaDomicilio = Number(pedidoExistente?.valor_taxa_domicilio || 0);
    const valorTotal = Number((subtotalConsolidado + valorFrete + valorTaxaDomicilio).toFixed(2));

    // 3. Formatar endereço de entrega
    let enderecoTexto = pedidoExistente?.endereco_entrega || "Retirada no balcão da loja";
    const endEstruturado =
      tipoEntregaEfetivo === "entrega" && args.endereco_entrega && typeof args.endereco_entrega === "object"
        ? {
            cep: args.endereco_entrega.cep ? String(args.endereco_entrega.cep).trim() : null,
            logradouro: args.endereco_entrega.logradouro ? String(args.endereco_entrega.logradouro).trim() : null,
            numero: args.endereco_entrega.numero ? String(args.endereco_entrega.numero).trim() : null,
            complemento: args.endereco_entrega.complemento ? String(args.endereco_entrega.complemento).trim() : null,
            bairro: args.endereco_entrega.bairro ? String(args.endereco_entrega.bairro).trim() : null,
            cidade: args.endereco_entrega.cidade ? String(args.endereco_entrega.cidade).trim() : null,
            uf: args.endereco_entrega.estado || args.endereco_entrega.uf
              ? String(args.endereco_entrega.estado || args.endereco_entrega.uf).trim().toUpperCase().slice(0, 2)
              : null,
          }
        : pedidoExistente?.metadados?.endereco_entrega_estruturado || null;
    if (tipoEntregaEfetivo === "entrega") {
      const end = args.endereco_entrega || {};
      const partes = [
        end.logradouro ? `${end.logradouro}, ${end.numero || "S/N"}` : null,
        end.bairro ? `Bairro: ${end.bairro}` : null,
        end.complemento ? `Compl: ${end.complemento}` : null,
        end.cidade && (end.estado || end.uf)
          ? `${end.cidade}/${String(end.estado || end.uf).toUpperCase()}`
          : end.cidade || null,
        end.cep ? `CEP: ${end.cep}` : null,
        end.ponto_referencia ? `Ponto de Ref: ${end.ponto_referencia}` : null
      ].filter(Boolean);
      if (partes.length > 0) {
        enderecoTexto = partes.join(" - ");
      } else if (!pedidoExistente?.endereco_entrega) {
        enderecoTexto = clienteIdentificado?.enderecoPrincipal || "Endereço a confirmar com o cliente";
      }
    }

    let pedidoAlvo: any = pedidoExistente;
    const formaPgtoEfetiva = args.forma_pagamento || pedidoExistente?.forma_pagamento_catalogo || "a_definir";
    const entregaConfirmada = Boolean(args.tipo_entrega || args.modalidade_envio || pedidoExistente?.metadados?.entrega_confirmada);
    const pagamentoConfirmado = Boolean(args.forma_pagamento || pedidoExistente?.metadados?.pagamento_confirmado);

    if (pedidoAlvo) {
      const { data: pedAtualizado, error: erroUpdPed } = await supabaseAdmin
        .from("pedidos")
        .update({
          forma_pagamento_catalogo: formaPgtoEfetiva,
          troco_para: args.troco_para ? Number(args.troco_para) : pedidoAlvo.troco_para,
          subtotal: subtotalConsolidado,
          subtotal_produtos: subtotalProdutos,
          valor_frete: valorFrete,
          valor_total: valorTotal,
          saldo_devedor: valorTotal,
          endereco_entrega: enderecoTexto,
          levar_produto_no_atendimento: ehPedidoHibrido,
          expira_em: expiraEm5Min,
          atualizado_em: agoraIso,
          metadados: {
            ...(pedidoAlvo.metadados || {}),
            tipo_entrega: tipoEntregaEfetivo,
            entrega_confirmada: entregaConfirmada,
            pagamento_confirmado: pagamentoConfirmado,
            ...(endEstruturado ? { endereco_entrega_estruturado: endEstruturado } : {}),
            sessao_id: sessaoId,
            gerado_por: "rubi_ia_function_calling"
          }
        })
        .eq("id", pedidoAlvo.id)
        .eq("loja_id", loja.id)
        .select("id, numero_pedido")
        .single();

      if (erroUpdPed || !pedAtualizado) {
        const detalheUpd = `code=${erroUpdPed?.code || "n/a"} msg=${erroUpdPed?.message || "sem retorno"} details=${erroUpdPed?.details || "n/a"} hint=${erroUpdPed?.hint || "n/a"} | etapa=update_pre_venda | sessao=${sessaoId || "n/a"}`;
        console.error("[WhatsAppWebhook] Erro ao atualizar pré-venda:", sanitizarTextoLogWebhook(detalheUpd, telefoneCliente));
        await registrarErroSistemaWebhook(supabaseAdmin, {
          lojaId: loja.id,
          nivel: "ERROR",
          contexto: "salvar_pedido_pre_venda_update",
          codigoErro: erroUpdPed?.code || "PRE_VENDA_UPDATE_ERROR",
          mensagem: detalheUpd,
          telefone: telefoneCliente
        });
        return { success: false, erro: "Erro ao atualizar pré-venda no banco de dados." };
      }
      pedidoAlvo = pedAtualizado;
    } else {
      const { data: novoPedido, error: erroCriarPedido } = await supabaseAdmin
        .from("pedidos")
        .insert({
          loja_id: loja.id,
          cliente_id: clienteIdentificado?.id || null,
          cliente_nome_avulso: String(args.nome_cliente || clienteIdentificado?.nomeCompleto || "Cliente WhatsApp").slice(0, 150),
          cliente_telefone_avulso: telefoneCliente ? normalizarTelefoneCelular13Digitos(String(telefoneCliente)).slice(0, 20) || null : null,
          whatsapp_sessao_id: sessaoId || null,
          expira_em: expiraEm5Min,
          origem: "catalogo_online",
          tabela_preco_aplicada: "varejo",
          status: "pre_venda",
          status_pagamento: "aguardando_pagamento",
          forma_pagamento_catalogo: formaPgtoEfetiva,
          troco_para: args.troco_para ? Number(args.troco_para) : null,
          subtotal: subtotalConsolidado,
          subtotal_produtos: subtotalProdutos,
          valor_frete: valorFrete,
          valor_total: valorTotal,
          valor_pago: 0,
          saldo_devedor: valorTotal,
          estoque_baixado: false,
          levar_produto_no_atendimento: ehPedidoHibrido,
          endereco_entrega: enderecoTexto,
          observacoes: args.observacoes_gerais ? String(args.observacoes_gerais).slice(0, 400) : null,
          data_venda: agoraIso,
          metadados: {
            canal_origem: "whatsapp_bot",
            tipo_entrega: tipoEntregaEfetivo,
            entrega_confirmada: entregaConfirmada,
            pagamento_confirmado: pagamentoConfirmado,
            ...(endEstruturado ? { endereco_entrega_estruturado: endEstruturado } : {}),
            sessao_id: sessaoId,
            gerado_por: "rubi_ia_function_calling",
            criado_em_fortaleza: agoraIso
          }
        })
        .select("id, numero_pedido")
        .single();

      if (erroCriarPedido || !novoPedido) {
        const detalheIns = `code=${erroCriarPedido?.code || "n/a"} msg=${erroCriarPedido?.message || "sem retorno"} details=${erroCriarPedido?.details || "n/a"} hint=${erroCriarPedido?.hint || "n/a"} | etapa=insert_pre_venda | sessao=${sessaoId || "n/a"} | itens=${itensValidados.length}`;
        console.error("[WhatsAppWebhook] Erro ao criar pré-venda:", sanitizarTextoLogWebhook(detalheIns, telefoneCliente));
        await registrarErroSistemaWebhook(supabaseAdmin, {
          lojaId: loja.id,
          nivel: "ERROR",
          contexto: "salvar_pedido_pre_venda_insert",
          codigoErro: erroCriarPedido?.code || "PRE_VENDA_INSERT_ERROR",
          mensagem: detalheIns,
          telefone: telefoneCliente
        });
        return { success: false, erro: "Erro ao registrar a pré-venda no banco de dados." };
      }
      pedidoAlvo = novoPedido;
    }

    // 5. Inserir novos itens no pedido pre_venda
    const itensComPedidoId = itensValidados.map((it: any) => ({
      pedido_id: pedidoAlvo.id,
      ...it
    }));

    const { error: erroItens } = await supabaseAdmin
      .from("itens_pedido")
      .insert(itensComPedidoId);

    if (erroItens) {
      const detalheItens = `code=${erroItens.code || "n/a"} msg=${erroItens.message || "sem retorno"} details=${erroItens.details || "n/a"} hint=${erroItens.hint || "n/a"} | etapa=insert_itens_pre_venda | pedido_id=${pedidoAlvo.id} | itens=${itensComPedidoId.length}`;
      console.error("[WhatsAppWebhook] Erro ao criar itens da pré-venda:", sanitizarTextoLogWebhook(detalheItens, telefoneCliente));
      await registrarErroSistemaWebhook(supabaseAdmin, {
        lojaId: loja.id,
        nivel: "ERROR",
        contexto: "salvar_pedido_pre_venda_itens",
        codigoErro: erroItens.code || "PRE_VENDA_ITENS_ERROR",
        mensagem: detalheItens,
        telefone: telefoneCliente
      });
      if (!pedidoExistente) {
        await supabaseAdmin.from("pedidos").delete().eq("id", pedidoAlvo.id);
      }
      return { success: false, erro: "Falha ao gravar os itens da pré-venda." };
    }

    const todosItensResumo = todosItensCombinados.map((it: any) => ({
      nome_produto: it.nome_produto,
      quantidade: Number(it.quantidade || 1),
      preco_unitario: Number(it.preco_venda_unitario || 0),
      subtotal: Number(it.subtotal || 0)
    }));

    const temServicosEProdutos = subtotalServicos > 0 && subtotalProdutos > 0;
    const resumoTotaisFormatado = formatarBlocoTotaisPreReserva({
      subtotalServicos,
      subtotalProdutos,
      valorFrete,
      valorTaxaDomicilio,
      valorTotal
    });

    return {
      success: true,
      modo: "pre_venda",
      pedido_id: pedidoAlvo.id,
      subtotal: subtotalConsolidado,
      subtotal_servicos: subtotalServicos,
      subtotal_produtos: subtotalProdutos,
      tem_servicos_e_produtos: temServicosEProdutos,
      valor_frete: valorFrete,
      valor_total: valorTotal,
      resumo_totais_formatado: resumoTotaisFormatado,
      tipo_entrega: tipoEntregaEfetivo,
      forma_pagamento: formaPgtoEfetiva,
      expira_em: expiraEm5Min,
      itens_resumo: todosItensResumo,
      pergunta_encerramento: temServicosEProdutos
        ? "Deseja acrescentar mais algum item ou já posso fechar o seu pedido?"
        : "Deseja acrescentar mais algum produto ou já posso fechar o seu pedido?"
    };
  } catch (err: any) {
    const detalheExc = `code=${err?.code || "EXCEPTION"} msg=${err?.message || String(err)} | etapa=excecao_salvar_pedido | sessao=${sessaoId || "n/a"}`;
    console.error("[WhatsAppWebhook] Exceção em salvarPedidoNoBanco:", sanitizarTextoLogWebhook(detalheExc, telefoneCliente));
    await registrarErroSistemaWebhook(supabaseAdmin, {
      lojaId: loja.id,
      nivel: "ERROR",
      contexto: "salvar_pedido_pre_venda_excecao",
      codigoErro: err?.code || "PRE_VENDA_EXCEPTION",
      mensagem: detalheExc,
      telefone: telefoneCliente
    });
    return { success: false, erro: "Erro inesperado ao salvar pré-venda." };
  }
}

/**
 * Realiza o transbordo humano: pausa o bot e marca a conversa para atendimento manual
 */
async function pausarParaHandoffHumano(
  supabaseAdmin: any,
  loja: any,
  conversa: any,
  sessaoId: string | null,
  motivo: string
): Promise<void> {
  const agoraIso = new Date().toISOString();

  await supabaseAdmin
    .from("conversas_whatsapp")
    .update({ status: "humano", ultima_mensagem_em: agoraIso })
    .eq("id", conversa.id);

  if (sessaoId) {
    await supabaseAdmin
      .from("whatsapp_sessoes")
      .update({
        status: "pausado_humano",
        atualizado_em: agoraIso
      })
      .eq("id", sessaoId);

    await supabaseAdmin
      .from("whatsapp_mensagens")
      .insert({
        sessao_id: sessaoId,
        loja_id: loja.id,
        origem: "model",
        conteudo: `[TRANSBORDO HUMANO ACIONADO]: ${motivo}`,
        metadata: { tipo: "handoff_humano", motivo, data: agoraIso }
      });
  }
}

function converterHoraParaMinutos(horaStr?: string | null): number {
  if (!horaStr) return -1;
  const partes = String(horaStr).trim().split(":");
  if (partes.length < 2) return -1;
  const h = Number(partes[0]);
  const m = Number(partes[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

function converterMinutosParaHora(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function obterAppBaseUrl(urlPublicaSistema?: string | null): string {
  const candidatos = [
    urlPublicaSistema,
    Deno.env.get("APP_URL"),
    Deno.env.get("FRONTEND_URL"),
    Deno.env.get("VITE_APP_URL"),
  ];
  for (const cand of candidatos) {
    const limpo = String(cand || "").trim().replace(/\/+$/, "");
    if (limpo && /^https?:\/\//i.test(limpo)) {
      return limpo;
    }
  }
  return "";
}

function obterLinkCatalogoLoja(loja: any, urlPublicaSistema?: string | null): string {
  const appBaseUrl = obterAppBaseUrl(urlPublicaSistema);
  if (!appBaseUrl) return "";
  return loja?.slug_catalogo ? `${appBaseUrl}/catalog/${loja.slug_catalogo}` : `${appBaseUrl}/catalog`;
}

function montarLinkCatalogoComBusca(urlCatalogoBase: string, termoBusca?: string | null): string {
  const base = (urlCatalogoBase || "").trim();
  if (!base) return "";
  const termo = String(termoBusca || "").trim();
  if (!termo) return base;
  const separador = base.includes("?") ? "&" : "?";
  return `${base}${separador}busca=${encodeURIComponent(termo)}&ver=vitrine`;
}

function obterDataAtualFortalezaIso(): { dataIso: string; minutosAtuais: number } {
  const agora = new Date();
  const dataPartes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(agora);
  const ano = dataPartes.find((p) => p.type === "year")?.value || "2026";
  const mes = dataPartes.find((p) => p.type === "month")?.value || "01";
  const dia = dataPartes.find((p) => p.type === "day")?.value || "01";
  const horaStr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(agora);
  const [hh, mm] = horaStr.split(":").map(Number);
  return {
    dataIso: `${ano}-${mes}-${dia}`,
    minutosAtuais: (Number.isFinite(hh) ? hh : 0) * 60 + (Number.isFinite(mm) ? mm : 0)
  };
}

function somarDiasIso(dataIso: string, dias: number): string {
  const match = String(dataIso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dataIso;
  const ano = parseInt(match[1], 10);
  const mes = parseInt(match[2], 10);
  const dia = parseInt(match[3], 10);
  const dt = new Date(Date.UTC(ano, mes - 1, dia + dias, 12, 0, 0));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function calcularPrecoVigenteServico(servico: any): number {
  const precoPromo = Number(servico?.preco_promocional || 0);
  return servico?.promocao_ativa === true && precoPromo > 0
    ? precoPromo
    : Number(servico?.preco_venda_varejo || 0);
}

async function buscarServicosCorrespondentesNoBanco(
  supabaseAdmin: any,
  lojaId: string,
  produtoId?: string | null,
  nomeServico?: string | null
): Promise<any[]> {
  const cols =
    "id, nome, preco_custo, preco_venda_varejo, preco_promocional, promocao_ativa, duracao_estimada_minutos, tipo_item, requer_agendamento, ativo, exibir_catalogo, categoria_id, subcategoria_id, sub_subcategoria_id, taxa_deslocamento_domicilio, local_prestacao_servico, exclusivo_combo";
  const colsFallback =
    "id, nome, preco_custo, preco_venda_varejo, preco_promocional, promocao_ativa, duracao_estimada_minutos, tipo_item, requer_agendamento, ativo, exibir_catalogo, categoria_id, subcategoria_id, taxa_deslocamento_domicilio, local_prestacao_servico, exclusivo_combo";

  if (produtoId) {
    let { data, error } = await supabaseAdmin
      .from("produtos")
      .select(cols)
      .eq("loja_id", lojaId)
      .eq("id", produtoId)
      .eq("ativo", true)
      .maybeSingle();
    if (error) {
      const fb = await supabaseAdmin
        .from("produtos")
        .select(colsFallback)
        .eq("loja_id", lojaId)
        .eq("id", produtoId)
        .eq("ativo", true)
        .maybeSingle();
      data = fb.data;
    }
    if (data && data.exibir_catalogo !== false && data.exclusivo_combo !== true) return [data];
  }

  const nomeLimpo = String(nomeServico || "").trim();
  if (!nomeLimpo) return [];

  const alvoNorm = normalizarTextoSimples(nomeLimpo);
  let [{ data: todosServicos, error: errServ }, { data: categoriasRows }] = await Promise.all([
    supabaseAdmin
      .from("produtos")
      .select(cols)
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .or("tipo_item.eq.servico,requer_agendamento.eq.true")
      .order("nome", { ascending: true })
      .limit(250),
    supabaseAdmin
      .from("categorias")
      .select("id, nome")
      .eq("loja_id", lojaId)
  ]);

  if (errServ) {
    const fb = await supabaseAdmin
      .from("produtos")
      .select(colsFallback)
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .or("tipo_item.eq.servico,requer_agendamento.eq.true")
      .order("nome", { ascending: true })
      .limit(250);
    todosServicos = fb.data;
  }

  const mapaCats = new Map<string, string>();
  for (const cat of categoriasRows || []) {
    if (cat?.id && cat?.nome) {
      mapaCats.set(String(cat.id), normalizarTextoSimples(String(cat.nome)));
    }
  }

  const listaLimpa = (todosServicos || []).filter(
    (p: any) => p.ativo !== false && p.exibir_catalogo !== false && p.exclusivo_combo !== true
  );
  if (alvoNorm) {
    // Match exato apenas quando o cliente informou o nome completo de um serviço específico
    const exato = listaLimpa.find((p: any) => normalizarTextoSimples(p.nome || "") === alvoNorm);
    if (exato) return [exato];

    // Prioridade do match mais específico no nome do serviço antes de cair na listagem da categoria/subcategoria
    const stopWordsServico = new Set([
      "eu", "quero", "queria", "gostaria", "preciso", "marcar", "agendar", "reservar", "fazer",
      "uma", "um", "uns", "umas", "para", "pra", "pro", "de", "da", "do", "das", "dos",
      "a", "o", "as", "os", "em", "no", "na", "por", "favor", "com", "horario", "horarios",
      "servico", "servicos", "procedimento", "hoje", "amanha", "dia"
    ]);
    const tokensBusca = alvoNorm
      .split(/[\s,.;:!?\-+()\/]+/)
      .filter((w) => w.length >= 3 && !stopWordsServico.has(w) && !/^\d+$/.test(w));

    const escaparRxWpp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pontuados = listaLimpa
      .map((p: any) => {
        const pNorm = normalizarTextoSimples(p.nome || "");
        const catNorm = p.categoria_id ? (mapaCats.get(String(p.categoria_id)) || "") : "";
        const subNorm = p.subcategoria_id ? (mapaCats.get(String(p.subcategoria_id)) || "") : "";
        const subSubNorm = p.sub_subcategoria_id ? (mapaCats.get(String(p.sub_subcategoria_id)) || "") : "";
        const trilha = [catNorm, subNorm, subSubNorm].filter(Boolean).join(" ");

        let tokensNoNome = 0;
        let tokensEspecificosNoNome = 0;
        let tokensNaCategoria = 0;

        for (const tok of tokensBusca) {
          const tokSing = tok.endsWith("s") && tok.length > 4 ? tok.slice(0, -1) : tok;
          const variantes = Array.from(new Set([tok, tokSing]));
          const bateNome = variantes.some((t) => new RegExp(`\\b${escaparRxWpp(t)}\\b`).test(pNorm) || (t.length >= 4 && pNorm.includes(t)));
          const bateCat = variantes.some((t) => Boolean(trilha) && (new RegExp(`\\b${escaparRxWpp(t)}\\b`).test(trilha) || (t.length >= 4 && trilha.includes(t))));

          if (bateNome) {
            tokensNoNome++;
            if (!bateCat) {
              tokensEspecificosNoNome++;
            }
          }
          if (bateCat) {
            tokensNaCategoria++;
          }
        }

        const bateFallback =
          tokensNoNome > 0 ||
          tokensNaCategoria > 0 ||
          pNorm.includes(alvoNorm) ||
          alvoNorm.includes(pNorm) ||
          (trilha && trilha.includes(alvoNorm));

        return { p, bateFallback, tokensNoNome, tokensEspecificosNoNome, tokensNaCategoria };
      })
      .filter((x: any) => x.bateFallback);

    if (pontuados.length > 0) {
      const maxEspecificos = pontuados.reduce((m: number, x: any) => Math.max(m, x.tokensEspecificosNoNome), 0);
      if (maxEspecificos > 0) {
        const maisEspecificos = pontuados.filter((x: any) => x.tokensEspecificosNoNome === maxEspecificos);
        const maxNome = maisEspecificos.reduce((m: number, x: any) => Math.max(m, x.tokensNoNome), 0);
        return maisEspecificos
          .filter((x: any) => x.tokensNoNome === maxNome)
          .map((x: any) => x.p);
      }
      return pontuados.map((x: any) => x.p);
    }
  }

  const { data: fallbackIlike } = await supabaseAdmin
    .from("produtos")
    .select(colsFallback)
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .ilike("nome", `%${nomeLimpo}%`)
    .order("nome", { ascending: true })
    .limit(50);

  return (fallbackIlike || []).filter(
    (p: any) => p.ativo !== false && p.exibir_catalogo !== false && p.exclusivo_combo !== true
  );
}

async function buscarServicoCatalogoNoBanco(
  supabaseAdmin: any,
  lojaId: string,
  produtoId?: string | null,
  nomeServico?: string | null
): Promise<any | null> {
  const encontrados = await buscarServicosCorrespondentesNoBanco(
    supabaseAdmin,
    lojaId,
    produtoId,
    nomeServico
  );
  if (encontrados.length === 0) return null;
  return (
    encontrados.find((p: any) => p.tipo_item === "servico" || p.requer_agendamento === true) ||
    encontrados[0]
  );
}

function textoContemPeEMao(texto?: string | null): boolean {
  const norm = normalizarTextoSimples(String(texto || ""));
  if (!norm) return false;
  return /\b(pe\s*e\s*mao|mao\s*e\s*pe|pes\s*e\s*maos|maos\s*e\s*pes|pes\s*e\s*mao|pe\s*e\s*maos)\b/.test(norm);
}

/**
 * Expande expressões compostas como "pé e mão" / "mão e pé" em Manicure + Pedicure
 * mantendo quaisquer outros serviços pedidos (ex.: Corte Masculino).
 */
async function expandirServicosCompostosNaLista<
  T extends { produto_id?: string | null; nome_servico?: string | null }
>(
  supabaseAdmin: any,
  lojaId: string,
  itens: T[],
  textoContexto?: string | null
): Promise<T[]> {
  if (!Array.isArray(itens) || itens.length === 0) return itens;

  const precisaVerificarCatalogo =
    textoContemPeEMao(textoContexto) ||
    itens.some((it) => textoContemPeEMao(it.nome_servico));

  if (!precisaVerificarCatalogo) return itens;

  const { data: servicosAtivos } = await supabaseAdmin
    .from("produtos")
    .select("id, nome, tipo_item, requer_agendamento")
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .or("tipo_item.eq.servico,requer_agendamento.eq.true")
    .limit(100);

  const listaServicos = (servicosAtivos || []) as Array<{ id: string; nome: string }>;
  const servicoManicure =
    listaServicos.find((s) => normalizarTextoSimples(s.nome).includes("manicure tradicional")) ||
    listaServicos.find((s) => normalizarTextoSimples(s.nome).includes("manicure")) ||
    null;
  const servicoPedicure =
    listaServicos.find((s) => normalizarTextoSimples(s.nome).includes("pedicure tradicional")) ||
    listaServicos.find((s) => normalizarTextoSimples(s.nome).includes("pedicure")) ||
    null;

  const ehNomeComboPeEMaoLiteral = (nome: string): boolean => {
    const n = normalizarTextoSimples(nome);
    return n.includes("pe e mao") || n.includes("mao e pe");
  };

  const expandidos: T[] = [];
  for (const item of itens) {
    const nomeItem = String(item.nome_servico || "").trim();
    const temPeEMaoNoItem = textoContemPeEMao(nomeItem);
    const produtoLiteralCombo =
      item.produto_id &&
      listaServicos.some(
        (s) => s.id === item.produto_id && ehNomeComboPeEMaoLiteral(s.nome)
      );

    if (temPeEMaoNoItem && !produtoLiteralCombo && (servicoManicure || servicoPedicure)) {
      if (servicoManicure) {
        expandidos.push({
          ...item,
          produto_id: servicoManicure.id,
          nome_servico: servicoManicure.nome
        });
      } else {
        expandidos.push({ ...item, produto_id: null, nome_servico: "Manicure" });
      }
      if (servicoPedicure) {
        expandidos.push({
          ...item,
          produto_id: servicoPedicure.id,
          nome_servico: servicoPedicure.nome
        });
      } else {
        expandidos.push({ ...item, produto_id: null, nome_servico: "Pedicure" });
      }
      continue;
    }

    expandidos.push(item);
  }

  // Garante ambos Manicure e Pedicure caso o contexto recente cite "pé e mão" mas apenas um tenha sido passado
  if (textoContemPeEMao(textoContexto)) {
    const contemManicure = expandidos.some((it) => {
      const idMatch = servicoManicure && it.produto_id === servicoManicure.id;
      const nmMatch = normalizarTextoSimples(it.nome_servico || "").includes("manicure");
      return idMatch || nmMatch;
    });
    const contemPedicure = expandidos.some((it) => {
      const idMatch = servicoPedicure && it.produto_id === servicoPedicure.id;
      const nmMatch = normalizarTextoSimples(it.nome_servico || "").includes("pedicure");
      return idMatch || nmMatch;
    });

    if (contemPedicure && !contemManicure && servicoManicure) {
      const refPed = expandidos.find(
        (it) =>
          (servicoPedicure && it.produto_id === servicoPedicure.id) ||
          normalizarTextoSimples(it.nome_servico || "").includes("pedicure")
      )!;
      const idxRef = expandidos.indexOf(refPed);
      expandidos.splice(idxRef, 0, {
        ...refPed,
        produto_id: servicoManicure.id,
        nome_servico: servicoManicure.nome
      });
    } else if (contemManicure && !contemPedicure && servicoPedicure) {
      const refMan = expandidos.find(
        (it) =>
          (servicoManicure && it.produto_id === servicoManicure.id) ||
          normalizarTextoSimples(it.nome_servico || "").includes("manicure")
      )!;
      const idxRef = expandidos.indexOf(refMan);
      expandidos.splice(idxRef + 1, 0, {
        ...refMan,
        produto_id: servicoPedicure.id,
        nome_servico: servicoPedicure.nome
      });
    }
  }

  // Deduplica mantendo ordem original
  const vistos = new Set<string>();
  return expandidos.filter((it) => {
    const chave = it.produto_id
      ? `id:${it.produto_id}`
      : `nm:${normalizarTextoSimples(it.nome_servico || "")}`;
    if (!chave || chave === "nm:" || vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

async function listarProfissionaisHabilitadosServico(
  supabaseAdmin: any,
  lojaId: string,
  servicoId: string,
  duracaoPadrao: number,
  profissionalNome?: string | null
): Promise<{ profsRaw: any[]; duracaoPorProf: Map<string, number> }> {
  const { data: vinculos } = await supabaseAdmin
    .from("servico_profissionais")
    .select("usuario_id, duracao_customizada_minutos")
    .eq("loja_id", lojaId)
    .eq("produto_id", servicoId)
    .eq("ativo", true);

  let profsRaw: any[] = [];
  const duracaoPorProf = new Map<string, number>();

  if (Array.isArray(vinculos) && vinculos.length > 0) {
    const ids = vinculos.map((v: any) => v.usuario_id).filter(Boolean);
    for (const v of vinculos) {
      if (v.duracao_customizada_minutos && Number(v.duracao_customizada_minutos) > 0) {
        duracaoPorProf.set(v.usuario_id, Number(v.duracao_customizada_minutos));
      }
    }
    if (ids.length > 0) {
      const { data: usuarios } = await supabaseAdmin
        .from("usuarios_loja")
        .select("id, nome_completo, especialidade_cargo")
        .eq("loja_id", lojaId)
        .eq("ativo", true)
        .in("id", ids)
        .order("nome_completo", { ascending: true });
      profsRaw = usuarios || [];
    }
  }

  if (profsRaw.length === 0) {
    const { data: usuariosFallback } = await supabaseAdmin
      .from("usuarios_loja")
      .select("id, nome_completo, especialidade_cargo")
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .eq("presta_servicos", true)
      .order("nome_completo", { ascending: true });
    profsRaw = usuariosFallback || [];
  }

  if (profsRaw.length === 0) {
    const { data: usuariosAtivosLoja } = await supabaseAdmin
      .from("usuarios_loja")
      .select("id, nome_completo, especialidade_cargo")
      .eq("loja_id", lojaId)
      .eq("ativo", true)
      .order("nome_completo", { ascending: true });
    profsRaw = usuariosAtivosLoja || [];
  }

  if (profissionalNome) {
    const filtro = normalizarTextoSimples(String(profissionalNome));
    const filtrados = profsRaw.filter((u: any) =>
      normalizarTextoSimples(u.nome_completo || "").includes(filtro)
    );
    if (filtrados.length > 0) {
      profsRaw = filtrados;
    }
  }

  return { profsRaw, duracaoPorProf };
}

async function consultarDisponibilidadeServicoParaData(
  supabaseAdmin: any,
  lojaId: string,
  servico: any,
  dataAlvo: string,
  profsRaw: any[],
  duracaoPorProf: Map<string, number>,
  hojeFortaleza: { dataIso: string; minutosAtuais: number },
  sessaoIdAtual?: string | null,
  telefoneClienteNorm?: string | null,
  opcoes?: { bloquearPreReservaPropriaSessao?: boolean; excluirAgendamentoIds?: Set<string> }
): Promise<{
  servico_id: string;
  servico_nome: string;
  valor: number;
  duracao_minutos: number;
  data_agendamento: string;
  data_agendamento_extenso: string;
  profissionais_disponiveis: string[];
  profissionais: any[];
}> {
  const precoEfetivo = calcularPrecoVigenteServico(servico);
  const duracaoPadrao = Number(servico.duracao_estimada_minutos || 30);
  const [ano, mes, dia] = dataAlvo.split("-").map(Number);
  const diaSemana = new Date(Date.UTC(ano, mes - 1, dia, 12, 0, 0)).getUTCDay();
  const profIds = profsRaw.map((p: any) => p.id);

  if (profIds.length === 0) {
    return {
      servico_id: servico.id,
      servico_nome: servico.nome,
      valor: precoEfetivo,
      duracao_minutos: duracaoPadrao,
      data_agendamento: dataAlvo,
      data_agendamento_extenso: formatarDataBrNatural(dataAlvo, true),
      profissionais_disponiveis: [],
      profissionais: []
    };
  }

  const [horariosRes, bloqueiosRes, agendamentosRes] = await Promise.all([
    supabaseAdmin
      .from("profissional_horarios")
      .select("usuario_id, dia_semana, ativo, hora_inicio, hora_fim, tem_intervalo, intervalo_inicio, intervalo_fim")
      .eq("loja_id", lojaId)
      .in("usuario_id", profIds),
    supabaseAdmin
      .from("profissional_bloqueios_agenda")
      .select("usuario_id, data_inicio, data_fim, dia_inteiro, hora_inicio, hora_fim, motivo")
      .eq("loja_id", lojaId)
      .in("usuario_id", profIds)
      .eq("ativo", true)
      .lte("data_inicio", dataAlvo)
      .gte("data_fim", dataAlvo),
    supabaseAdmin
      .from("agendamentos_servicos")
      .select("id, profissional_id, hora_inicio, hora_fim, status_agendamento, expira_em, whatsapp_sessao_id, cliente_whatsapp")
      .eq("loja_id", lojaId)
      .in("profissional_id", profIds)
      .eq("data_agendamento", dataAlvo)
      .in("status_agendamento", ["agendado", "aguardando_alocacao_gerencia", "confirmado", "em_atendimento", "pre_agendado"])
  ]);

  const horariosList = horariosRes.data || [];
  const bloqueiosList = bloqueiosRes.data || [];
  const agendamentosList = (agendamentosRes.data || []).filter((a: any) => {
    if (opcoes?.excluirAgendamentoIds?.has(a.id)) return false;
    if (opcoes?.bloquearPreReservaPropriaSessao) {
      if (a.status_agendamento === "pre_agendado") {
        return preReservaEstaVigente(a.expira_em);
      }
      return ["agendado", "aguardando_alocacao_gerencia", "confirmado", "em_atendimento"].includes(
        String(a.status_agendamento || "")
      );
    }
    return agendamentoBloqueiaHorario(a, sessaoIdAtual, telefoneClienteNorm);
  });

  const resultadoProfs = profsRaw.map((prof: any) => {
    const duracaoProf = duracaoPorProf.get(prof.id) || duracaoPadrao;
    const horariosDoProf = horariosList.filter((h: any) => h.usuario_id === prof.id);
    let grade = horariosDoProf.find((h: any) => h.dia_semana === diaSemana && h.ativo === true);

    if (horariosDoProf.length === 0 && diaSemana >= 1 && diaSemana <= 6) {
      grade = {
        usuario_id: prof.id,
        dia_semana: diaSemana,
        ativo: true,
        hora_inicio: "08:00",
        hora_fim: "18:00",
        tem_intervalo: false,
        intervalo_inicio: null,
        intervalo_fim: null
      };
    }

    if (!grade) {
      return {
        profissional_id: prof.id,
        nome: prof.nome_completo,
        especialidade: prof.especialidade_cargo || null,
        duracao_minutos: duracaoProf,
        horarios_livres: [],
        motivo_indisponibilidade: "Sem expediente configurado para este dia da semana."
      };
    }

    const bloqueiosProf = bloqueiosList.filter((b: any) => b.usuario_id === prof.id);
    if (bloqueiosProf.some((b: any) => b.dia_inteiro !== false)) {
      return {
        profissional_id: prof.id,
        nome: prof.nome_completo,
        especialidade: prof.especialidade_cargo || null,
        duracao_minutos: duracaoProf,
        horarios_livres: [],
        motivo_indisponibilidade: "Profissional com bloqueio de agenda neste dia."
      };
    }

    const inicioExp = converterHoraParaMinutos(grade.hora_inicio);
    const fimExp = converterHoraParaMinutos(grade.hora_fim);
    const inicioInt = grade.tem_intervalo ? converterHoraParaMinutos(grade.intervalo_inicio) : -1;
    const fimInt = grade.tem_intervalo ? converterHoraParaMinutos(grade.intervalo_fim) : -1;

    const ocupados = agendamentosList
      .filter((a: any) => a.profissional_id === prof.id)
      .map((a: any) => ({
        inicio: converterHoraParaMinutos(a.hora_inicio),
        fim: converterHoraParaMinutos(a.hora_fim)
      }))
      .filter((a: any) => a.inicio >= 0 && a.fim > a.inicio);

    const bloqueiosParciais = bloqueiosProf
      .filter((b: any) => b.dia_inteiro === false && b.hora_inicio && b.hora_fim)
      .map((b: any) => ({
        inicio: converterHoraParaMinutos(b.hora_inicio),
        fim: converterHoraParaMinutos(b.hora_fim)
      }));

    const passo = 15;
    const slotsLivres: string[] = [];
    const limiteMinimoHoje = dataAlvo === hojeFortaleza.dataIso ? hojeFortaleza.minutosAtuais + 10 : -1;

    for (let t = inicioExp; t + duracaoProf <= fimExp; t += passo) {
      const tFim = t + duracaoProf;
      if (limiteMinimoHoje >= 0 && t < limiteMinimoHoje) continue;
      if (inicioInt >= 0 && fimInt > inicioInt && t < fimInt && tFim > inicioInt) continue;
      if (ocupados.some((o: any) => t < o.fim && tFim > o.inicio)) continue;
      if (bloqueiosParciais.some((b: any) => t < b.fim && tFim > b.inicio)) continue;
      slotsLivres.push(converterMinutosParaHora(t));
    }

    return {
      profissional_id: prof.id,
      nome: prof.nome_completo,
      especialidade: prof.especialidade_cargo || null,
      duracao_minutos: duracaoProf,
      horarios_livres: slotsLivres
    };
  });

  const profissionaisDisponiveis = resultadoProfs
    .filter((p: any) => Array.isArray(p.horarios_livres) && p.horarios_livres.length > 0)
    .map((p: any) => p.nome);

  return {
    servico_id: servico.id,
    servico_nome: servico.nome,
    valor: precoEfetivo,
    duracao_minutos: duracaoPadrao,
    data_agendamento: dataAlvo,
    data_agendamento_extenso: formatarDataBrNatural(dataAlvo, true),
    profissionais_disponiveis: profissionaisDisponiveis,
    profissionais: resultadoProfs
  };
}

/**
 * Consulta profissionais habilitados e horários livres reais para um ou mais serviços,
 * sem assumir "hoje" quando a data não foi informada e sugerindo o próximo dia livre nos próximos 7 dias se lotado.
 */
async function consultarHorariosServicoNoBanco(
  supabaseAdmin: any,
  loja: any,
  args: any,
  urlPublicaSistema?: string | null,
  sessaoId?: string | null,
  telefoneCliente?: string | null,
  textoContextoRecente?: string | null
): Promise<Record<string, any>> {
  try {
    const itensRequisitadosRaw: Array<{
      produto_id?: string | null;
      nome_servico?: string | null;
      profissional_nome?: string | null;
    }> = [];

    if (Array.isArray(args?.servicos) && args.servicos.length > 0) {
      for (const s of args.servicos) {
        if (s?.produto_id || s?.nome_servico) {
          itensRequisitadosRaw.push({
            produto_id: s.produto_id || null,
            nome_servico: s.nome_servico || null,
            profissional_nome: s.profissional_nome || args?.profissional_nome || null
          });
        }
      }
    } else if (Array.isArray(args?.servicos_ids) && args.servicos_ids.length > 0) {
      for (const id of args.servicos_ids) {
        if (id) {
          itensRequisitadosRaw.push({
            produto_id: String(id),
            nome_servico: null,
            profissional_nome: args?.profissional_nome || null
          });
        }
      }
    } else if (args?.produto_id || args?.nome_servico) {
      itensRequisitadosRaw.push({
        produto_id: args?.produto_id || null,
        nome_servico: args?.nome_servico || null,
        profissional_nome: args?.profissional_nome || null
      });
    }

    if (itensRequisitadosRaw.length === 0) {
      return { success: false, erro: "Informe pelo menos um serviço para consultar a agenda." };
    }

    const itensRequisitados = await expandirServicosCompostosNaLista(
      supabaseAdmin,
      loja.id,
      itensRequisitadosRaw,
      textoContextoRecente
    );

    const resolvidos = await Promise.all(
      itensRequisitados.map(async (item) => ({
        item,
        servicos: await buscarServicosCorrespondentesNoBanco(
          supabaseAdmin,
          loja.id,
          item.produto_id,
          item.nome_servico
        )
      }))
    );

    const servicosEncontrados: Array<{ servico: any; profissional_nome?: string | null }> = [];
    const servicosNaoEncontrados: string[] = [];
    const idsServicosAdicionados = new Set<string>();

    for (const r of resolvidos) {
      if (r.servicos.length > 0) {
        for (const servico of r.servicos) {
          if (servico?.id && !idsServicosAdicionados.has(servico.id)) {
            idsServicosAdicionados.add(servico.id);
            servicosEncontrados.push({
              servico,
              profissional_nome: r.item.profissional_nome
            });
          }
        }
      } else {
        servicosNaoEncontrados.push(String(r.item.nome_servico || r.item.produto_id || "Serviço"));
      }
    }

    if (servicosEncontrados.length === 0) {
      return {
        success: false,
        erro: `Não encontrei o(s) serviço(s) "${servicosNaoEncontrados.join(", ")}" ativo(s) no catálogo.`
      };
    }

    // Se o cliente informou um termo genérico / categoria / subcategoria que retornou 2+ serviços
    // (ex.: "depilação"), NÃO avançar para consulta de horários: listar opções e perguntar qual deseja.
    if (
      itensRequisitadosRaw.length === 1 &&
      !itensRequisitadosRaw[0].produto_id &&
      servicosEncontrados.length >= 2
    ) {
      const termoBuscado = String(itensRequisitadosRaw[0].nome_servico || "").trim();
      const linhasOpcoes = servicosEncontrados.map(({ servico }, idx) => {
        const valorSrv = Number(
          servico?.promocao_ativa && servico?.preco_promocional && Number(servico.preco_promocional) > 0
            ? servico.preco_promocional
            : servico?.preco_venda_varejo || 0
        );
        const valorFmt = valorSrv.toFixed(2).replace(".", ",");
        return `${idx + 1}. *${servico.nome}* — R$ ${valorFmt}`;
      });
      const sufixoTermo = termoBuscado ? ` de ${termoBuscado.toLowerCase()}` : "";
      return {
        success: false,
        precisa_escolher_servico: true,
        opcoes: servicosEncontrados.map(({ servico }) => ({
          id: servico.id,
          nome: servico.nome,
          preco: Number(
            servico?.promocao_ativa && servico?.preco_promocional && Number(servico.preco_promocional) > 0
              ? servico.preco_promocional
              : servico?.preco_venda_varejo || 0
          )
        })),
        erro: `Temos ${servicosEncontrados.length} opções${sufixoTermo}:\n${linhasOpcoes.join("\n")}\nQual delas você prefere agendar?`
      };
    }

    const contextoNorm = normalizarTextoSimples(String(textoContextoRecente || ""));
    const pediuCorteGenerico =
      /\bcortes?\b/.test(contextoNorm) &&
      !/\b(masculin[oa]|feminin[oa]|infantil|crianca|bebe|kids?)\b/.test(contextoNorm);
    const temAlgumCorte = servicosEncontrados.some(({ servico }) =>
      normalizarTextoSimples(String(servico?.nome || "")).includes("corte")
    );

    if (pediuCorteGenerico && temAlgumCorte) {
      const todosCortes = await buscarServicosCorrespondentesNoBanco(
        supabaseAdmin,
        loja.id,
        null,
        "corte"
      );
      for (const corteServ of todosCortes) {
        if (corteServ?.id && !idsServicosAdicionados.has(corteServ.id)) {
          idsServicosAdicionados.add(corteServ.id);
          servicosEncontrados.push({
            servico: corteServ,
            profissional_nome: null
          });
        }
      }
    }

    const linkCatalogo = obterLinkCatalogoLoja(loja, urlPublicaSistema);
    const dataInformadaRaw = String(args?.data_agendamento || "").trim();
    const temDataValida = /^\d{4}-\d{2}-\d{2}$/.test(dataInformadaRaw);

    // Nunca assumir "hoje" quando o cliente ainda não informou a data/dia da semana
    if (!temDataValida) {
      const servicosComProfs = await Promise.all(
        servicosEncontrados.map(async ({ servico, profissional_nome }) => {
          const duracaoPadrao = Number(servico.duracao_estimada_minutos || 30);
          const { profsRaw } = await listarProfissionaisHabilitadosServico(
            supabaseAdmin,
            loja.id,
            servico.id,
            duracaoPadrao,
            profissional_nome
          );
          return {
            servico_id: servico.id,
            servico_nome: servico.nome,
            valor: calcularPrecoVigenteServico(servico),
            duracao_minutos: duracaoPadrao,
            profissionais: profsRaw
              .map((p: any) => String(p.nome_completo || p.nome || "").trim())
              .filter(Boolean)
          };
        })
      );

      return {
        success: true,
        data_nao_informada: true,
        servicos_encontrados: servicosComProfs,
        servicos_nao_encontrados: servicosNaoEncontrados,
        link_agendamento_online: linkCatalogo,
        instrucao:
          "O cliente ainda não informou data ou dia da semana. Liste TODAS as opções encontradas em servicos_encontrados com seus respectivos preços, durações e profissionais disponíveis para ele escolher (nunca omita opções quando houver múltiplas alternativas, como Corte Masculino, Corte Feminino e Corte Infantil) e pergunte de forma acolhedora qual opção prefere e para qual dia gostaria de agendar."
      };
    }

    const hojeFortaleza = obterDataAtualFortalezaIso();
    const dataAlvo = dataInformadaRaw;
    const foneClienteNorm = telefoneCliente ? normalizarTelefoneComDdi(telefoneCliente) : null;

    const resultadosServicos = await Promise.all(
      servicosEncontrados.map(async ({ servico, profissional_nome }) => {
        const duracaoPadrao = Number(servico.duracao_estimada_minutos || 30);
        const { profsRaw, duracaoPorProf } = await listarProfissionaisHabilitadosServico(
          supabaseAdmin,
          loja.id,
          servico.id,
          duracaoPadrao,
          profissional_nome
        );

        const dispData = await consultarDisponibilidadeServicoParaData(
          supabaseAdmin,
          loja.id,
          servico,
          dataAlvo,
          profsRaw,
          duracaoPorProf,
          hojeFortaleza,
          sessaoId,
          foneClienteNorm
        );

        let proximaDataDisponivel: Record<string, any> | null = null;
        if (dispData.profissionais_disponiveis.length === 0 && profsRaw.length > 0) {
          for (let offset = 1; offset <= 7; offset++) {
            const dataCand = somarDiasIso(dataAlvo, offset);
            const dispCand = await consultarDisponibilidadeServicoParaData(
              supabaseAdmin,
              loja.id,
              servico,
              dataCand,
              profsRaw,
              duracaoPorProf,
              hojeFortaleza,
              sessaoId,
              foneClienteNorm
            );
            if (dispCand.profissionais_disponiveis.length > 0) {
              proximaDataDisponivel = {
                data_agendamento: dispCand.data_agendamento,
                data_agendamento_extenso: dispCand.data_agendamento_extenso,
                profissionais_disponiveis: dispCand.profissionais_disponiveis,
                profissionais: dispCand.profissionais
              };
              break;
            }
          }
        }

        return {
          ...dispData,
          lotado_na_data_solicitada: dispData.profissionais_disponiveis.length === 0,
          proxima_data_disponivel: proximaDataDisponivel
        };
      })
    );

    const regraApresentacao =
      "Por padrão, cite apenas os nomes das profissionais disponíveis para cada serviço e pergunte qual horário o cliente prefere. Liste horários individuais apenas se o cliente pedir explicitamente. Se algum serviço estiver lotado na data pedida e houver proxima_data_disponivel, já sugira proativamente a próxima data livre com as profissionais disponíveis.";

    if (resultadosServicos.length === 1 && servicosNaoEncontrados.length === 0) {
      return {
        success: true,
        ...resultadosServicos[0],
        regra_apresentacao: regraApresentacao,
        link_agendamento_online: linkCatalogo
      };
    }

    return {
      success: true,
      multi_servicos: true,
      data_agendamento: dataAlvo,
      data_agendamento_extenso: formatarDataBrNatural(dataAlvo, true),
      servicos: resultadosServicos,
      servicos_nao_encontrados: servicosNaoEncontrados,
      regra_apresentacao: regraApresentacao,
      link_agendamento_online: linkCatalogo
    };
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Erro em consultarHorariosServicoNoBanco:", err?.message || err);
    return { success: false, erro: "Não foi possível consultar a agenda de horários no momento." };
  }
}

/**
 * Grava pedido financeiro único (public.pedidos + public.itens_pedido) e um ou mais agendamentos
 * em public.agendamentos_servicos validando conflitos no banco e entre itens do mesmo lote.
 */
async function criarAgendamentoServicoNoBanco(
  supabaseAdmin: any,
  loja: any,
  telefoneCliente: string,
  clienteIdentificado: ClienteIdentificadoContexto | null,
  args: any,
  urlPublicaSistema?: string | null,
  sessaoId?: string | null,
  textoContextoRecente?: string | null
): Promise<Record<string, any>> {
  const registrarErroPreMarcacao = async (etapa: string, errObj: any) => {
    const msg = String(errObj?.message || errObj || "Erro desconhecido").slice(0, 260);
    const details = errObj?.details ? String(errObj.details).slice(0, 180) : "";
    const code = errObj?.code ? String(errObj.code) : "";
    const resumo = `[${etapa}]${code ? ` code=${code}` : ""} msg=${msg}${details ? ` details=${details}` : ""}`.slice(0, 500);
    console.error("[WhatsAppWebhook] erro_pre_marcacao_agendamento:", resumo);
    await registrarLogEdge(supabaseAdmin, {
      lojaId: loja?.id || null,
      nivel: "ERROR",
      origem: "whatsapp-webhook",
      contexto: "erro_pre_marcacao_agendamento",
      codigoErro: code || etapa,
      mensagem: resumo,
      erro: errObj,
      rotaUrl: "/functions/v1/whatsapp-webhook",
    });
  };

  try {
    const itensSolicitadosRaw: any[] =
      Array.isArray(args?.agendamentos) && args.agendamentos.length > 0
        ? args.agendamentos
        : [args];

    if (itensSolicitadosRaw.length === 0) {
      return { success: false, erro: "Nenhum serviço informado para agendamento." };
    }

    const itensSolicitados = await expandirServicosCompostosNaLista(
      supabaseAdmin,
      loja.id,
      itensSolicitadosRaw,
      textoContextoRecente
    );

    const hojeFortaleza = obterDataAtualFortalezaIso();
    const foneNormCheck = normalizarTelefoneComDdi(telefoneCliente);
    const clienteIdCheck = clienteIdentificado?.id || null;
    const nomeTitularPadrao =
      clienteIdentificado?.nomeCompleto || String(args?.nome_cliente || "").trim() || "Cliente WhatsApp";
    const agsClienteDiaCache = new Map<string, any[]>();

    const carregarAgsClienteNaData = async (dataAlvo: string): Promise<any[]> => {
      if (agsClienteDiaCache.has(dataAlvo)) return agsClienteDiaCache.get(dataAlvo)!;
      if (!clienteIdCheck && !foneNormCheck && !sessaoId) {
        agsClienteDiaCache.set(dataAlvo, []);
        return [];
      }
      const { data: agsDia } = await supabaseAdmin
        .from("agendamentos_servicos")
        .select(`
          id,
          item_pedido_id,
          produto_id,
          cliente_id,
          cliente_nome,
          cliente_whatsapp,
          whatsapp_sessao_id,
          status_agendamento,
          expira_em,
          hora_inicio,
          hora_fim,
          data_hora_inicio,
          data_hora_fim,
          produto:produtos(nome),
          profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)
        `)
        .eq("loja_id", loja.id)
        .eq("data_agendamento", dataAlvo)
        .in("status_agendamento", ["agendado", "confirmado", "em_atendimento", "pre_agendado"]);

      const filtradosCliente = (agsDia || []).filter((c: any) => {
        if (c.status_agendamento === "pre_agendado" && !preReservaEstaVigente(c.expira_em)) {
          return false;
        }
        const acompIds = new Set(
          (clienteIdentificado?.acompanhantesConhecidos || []).map((a) => a.id).filter(Boolean)
        );
        const mesmaSessao = Boolean(sessaoId && c.whatsapp_sessao_id && c.whatsapp_sessao_id === sessaoId);
        const mesmoCliId = Boolean(clienteIdCheck && c.cliente_id && c.cliente_id === clienteIdCheck);
        const ehAcompDoTitular = Boolean(c.cliente_id && acompIds.has(c.cliente_id));
        const foneRow = normalizarTelefoneComDdi(String(c.cliente_whatsapp || ""));
        const mesmoFone = Boolean(foneNormCheck && foneRow && foneRow === foneNormCheck);
        return mesmaSessao || mesmoCliId || ehAcompDoTitular || mesmoFone;
      });
      agsClienteDiaCache.set(dataAlvo, filtradosCliente);
      return filtradosCliente;
    };

    const itensValidados: Array<{
      servico: any;
      profSelecionado: any;
      dataAg: string;
      horaInicioStr: string;
      horaFimStr: string;
      minInicio: number;
      minFim: number;
      duracaoMin: number;
      valorServico: number;
      modalidadeLocal: string;
      valorTaxaDomicilio: number;
      dataHoraInicioIso: string;
      dataHoraFimIso: string;
      observacoesItem: string;
      clienteIdAlvo: string | null;
      clienteNomeAlvo: string;
      clienteWhatsappAlvo: string;
      clienteChave: string;
      ehAcompanhante: boolean;
      agendamentoPreSubstituir?: any | null;
    }> = [];

    let primeiroDuplicadoIgnorado: Record<string, any> | null = null;
    const pedirAposExistenteGlobal = args?.encadear_apos_existente === true;
    const pedirProximoDisponivelGlobal = args?.proximo_horario_disponivel === true;
    const horaRefExistenteGlobal = String(args?.hora_referencia_existente || "").trim().slice(0, 5);

    for (const itemReq of itensSolicitados) {
      const servico = await buscarServicoCatalogoNoBanco(
        supabaseAdmin,
        loja.id,
        itemReq?.produto_id,
        itemReq?.nome_servico
      );

      if (!servico) {
        return {
          success: false,
          erro: `Serviço "${itemReq?.nome_servico || itemReq?.produto_id || ""}" não encontrado ou inativo.`
        };
      }

      const pedirProximoDisponivelItem = Boolean(
        itemReq?.proximo_horario_disponivel ?? pedirProximoDisponivelGlobal
      );
      const dataAg = String(itemReq?.data_agendamento || args?.data_agendamento || "").trim();
      let horaInicioStr = String(itemReq?.hora_inicio || args?.hora_inicio || "").trim().slice(0, 5);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataAg)) {
        return {
          success: false,
          erro: `Data ou horário inválidos para o serviço ${servico.nome}.`
        };
      }
      if (
        !/^\d{2}:\d{2}$/.test(horaInicioStr) &&
        !pedirAposExistenteGlobal &&
        !pedirProximoDisponivelItem
      ) {
        return {
          success: false,
          erro: `Data ou horário inválidos para o serviço ${servico.nome}.`
        };
      }

      // Resolver cliente-alvo do item (titular ou acompanhante/familiar com faixa técnica 01000...)
      const acompNomeReq = String(itemReq?.acompanhante_nome ?? args?.acompanhante_nome ?? "").trim();
      const parentescoReq = String(itemReq?.parentesco_acompanhante ?? args?.parentesco_acompanhante ?? "").trim();
      const ehParaAcompFlag = Boolean(
        itemReq?.para_acompanhante ??
          args?.para_acompanhante ??
          (acompNomeReq || parentescoReq)
      );

      let nomeAcompResolvido = acompNomeReq;
      if (ehParaAcompFlag && !nomeAcompResolvido && parentescoReq) {
        const parentNorm = normalizarTextoSimples(parentescoReq);
        const parentConhecidos = (clienteIdentificado?.acompanhantesConhecidos || []).filter((a) =>
          normalizarTextoSimples(a.observacoes || "").includes(parentNorm)
        );
        if (parentConhecidos.length === 1) {
          nomeAcompResolvido = parentConhecidos[0].nome;
        }
      }

      const ehAcompanhanteEfetivo = Boolean(
        ehParaAcompFlag &&
          (!nomeAcompResolvido ||
            normalizarTextoSimples(nomeAcompResolvido) !== normalizarTextoSimples(nomeTitularPadrao))
      );

      let clienteIdAlvo: string | null = clienteIdCheck;
      let clienteNomeAlvo = nomeTitularPadrao;
      let clienteWhatsappAlvo = foneNormCheck;

      const jaTemCadAcomp = String(args?.ja_tem_cadastro_acompanhante || "").trim().toLowerCase();
      const confirmarAcompId = String(args?.confirmar_acompanhante_id || "").trim() || null;
      const forcarNovoPreCad = Boolean(args?.forcar_novo_pre_cadastro_acompanhante);

      const montarRotulosParentesco = (parRaw: string) => {
        const parNorm = normalizarTextoSimples(parRaw);
        if (/^(?:esposa|mulher|mae|filha|irma|namorada|noiva|amiga|tia|vo|avo|prima|sobrinha|companheira)$/.test(parNorm)) {
          const termo = parNorm === "mulher" ? "esposa" : parRaw.toLowerCase();
          return { sujeito: `A sua ${termo}`, posse: `da sua ${termo}` };
        }
        if (/^(?:filho|marido|esposo|pai|irmao|namorado|noivo|amigo|tio|primo|sobrinho|companheiro)$/.test(parNorm)) {
          const termo = parNorm === "esposo" ? "marido" : parRaw.toLowerCase();
          return { sujeito: `O seu ${termo}`, posse: `do seu ${termo}` };
        }
        return { sujeito: "Essa pessoa", posse: "dessa pessoa" };
      };

      if (ehAcompanhanteEfetivo && !nomeAcompResolvido && !confirmarAcompId) {
        const { sujeito, posse } = montarRotulosParentesco(parentescoReq);
        if (!jaTemCadAcomp) {
          return {
            success: false,
            precisa_perguntar_cadastro_acompanhante: true,
            erro: `Claro! ${sujeito} já tem cadastro com a gente?`
          };
        }
        if (jaTemCadAcomp === "sim" || jaTemCadAcomp === "nao_sei") {
          return {
            success: false,
            precisa_nome_completo_acompanhante: true,
            erro: "Me diga o nome completo para eu pesquisar aqui."
          };
        }
        if (jaTemCadAcomp === "nao") {
          return {
            success: false,
            precisa_nome_novo_acompanhante: true,
            erro: `Sem problemas! Me diga o nome completo ${posse} para eu fazer um pré-cadastro rapidinho.`
          };
        }
      }

      if (ehAcompanhanteEfetivo && (nomeAcompResolvido || confirmarAcompId)) {
        let idResolvidoParaVincular: string | null = confirmarAcompId;
        let deveForcarNovo = forcarNovoPreCad || jaTemCadAcomp === "nao";

        // Se ainda não houve confirmação explícita nem ordem para criar novo, pesquisa por nome + match de endereço
        if (!idResolvidoParaVincular && !deveForcarNovo && nomeAcompResolvido) {
          const candidatos = await buscarClientesPorNomeComMatchEndereco(
            supabaseAdmin,
            loja.id,
            nomeAcompResolvido,
            clienteIdentificado
          );
          const matchesEndereco = candidatos.filter((c) => c.enderecoBate);

          if (matchesEndereco.length === 1) {
            // Prioridade máxima: exatamente 1 cadastro com mesmo endereço -> seleciona automaticamente sem perguntar!
            idResolvidoParaVincular = matchesEndereco[0].id;
          } else if (candidatos.length === 1) {
            const unico = candidatos[0];
            const rotuloTel = unico.ehPreCadastro || !unico.telefoneExibicao
              ? "(pré-cadastro sem telefone confirmado)"
              : `— ${unico.telefoneExibicao}`;
            return {
              success: false,
              precisa_confirmar_cadastro_acompanhante: true,
              candidato_id: unico.id,
              candidato_nome: unico.nome,
              erro: `Encontrei este cadastro: *${unico.nome}* ${rotuloTel}. É essa pessoa mesmo?`
            };
          } else if (candidatos.length > 1) {
            const listaCand = candidatos.slice(0, 6);
            const linhas = listaCand
              .map((c, idx) => {
                const infoTel = c.ehPreCadastro || !c.telefoneExibicao
                  ? "(pré-cadastro sem telefone confirmado)"
                  : `— ${c.telefoneExibicao}`;
                return `${idx + 1}. *${c.nome}* ${infoTel}`;
              })
              .join("\n");
            return {
              success: false,
              precisa_escolher_homonimo_acompanhante: true,
              candidatos: listaCand.map((c) => ({
                id: c.id,
                nome: c.nome,
                telefone: c.ehPreCadastro ? "" : c.telefoneExibicao,
                eh_pre_cadastro: c.ehPreCadastro
              })),
              erro: `Encontrei mais de um cadastro com esse nome. Qual deles é?\n${linhas}\n(Ou me diga se não é nenhum desses.)`
            };
          } else {
            // 0 resultados: cria pré-cadastro novo com telefone técnico único
            deveForcarNovo = true;
          }
        }

        const cadAcomp = await localizarOuCriarPreCadastroAcompanhante(
          supabaseAdmin,
          loja.id,
          clienteIdentificado,
          foneNormCheck,
          nomeTitularPadrao,
          {
            nome: nomeAcompResolvido || "Acompanhante",
            parentesco: parentescoReq || "Acompanhante",
            confirmadoClienteId: idResolvidoParaVincular,
            forcarNovoPreCadastro: deveForcarNovo
          }
        );
        clienteIdAlvo = cadAcomp.clienteId;
        clienteNomeAlvo = cadAcomp.clienteNome;
        clienteWhatsappAlvo = cadAcomp.clienteWhatsapp;
      }

      const clienteChave = ehAcompanhanteEfetivo && !nomeAcompResolvido
        ? `acompanhante_pendente:${normalizarTextoSimples(parentescoReq || "familiar")}`
        : clienteIdAlvo
          ? `id:${clienteIdAlvo}`
          : `nome:${normalizarTextoSimples(clienteNomeAlvo)}`;

      // 1º PASSO: Verificar duplicidade de agendamento CONFIRMADO para a MESMA PESSOA na mesma data ANTES de checar ocupação de horário
      // (Diferencia confirmado de pré-reserva pendente 'pre_agendado' para permitir ajustes sem falso bloqueio)
      const [anoAgC, mesAgC, diaAgC] = dataAg.split("-");
      const dataBrC = anoAgC && mesAgC && diaAgC ? `${diaAgC}/${mesAgC}/${anoAgC}` : dataAg;
      const agsClienteNaData = await carregarAgsClienteNaData(dataAg);
      let agendamentoPreSubstituir: any | null = null;

      if (!(ehAcompanhanteEfetivo && !nomeAcompResolvido)) {
        const prevMesmoServico = itensValidados.find(
          (prev) =>
            prev.dataAg === dataAg &&
            prev.clienteChave === clienteChave &&
            prev.servico?.id === servico.id
        );
        if (prevMesmoServico) {
          const servPrev = prevMesmoServico.servico?.nome || servico.nome;
          const profPrev = rotuloProfissionalComEspecialidade(prevMesmoServico.profSelecionado);
          const sujeitoDup = ehAcompanhanteEfetivo ? `${clienteNomeAlvo} já tem` : "Você já tem";
          return {
            success: false,
            duplicidade_cliente_servico: true,
            servico_nome: servPrev,
            data_br: dataBrC,
            horario_existente: prevMesmoServico.horaInicioStr,
            profissional_nome: profPrev,
            erro: `${sujeitoDup} ${servPrev} agendado para o dia ${dataBrC} às ${prevMesmoServico.horaInicioStr} com ${profPrev}. Deseja manter esse horário, remarcar ou agendar outro serviço?`
          };
        }

        const mesmoClientePessoa = (c: any): boolean => {
          if (clienteIdAlvo && c.cliente_id) {
            return c.cliente_id === clienteIdAlvo;
          }
          const cNomeNorm = normalizarTextoSimples(String(c.cliente_nome || ""));
          const alvoNorm = normalizarTextoSimples(clienteNomeAlvo);
          return Boolean(cNomeNorm && alvoNorm && cNomeNorm === alvoNorm);
        };

        const agsMesmaPessoaMesmoSv = agsClienteNaData.filter(
          (c: any) => mesmoClientePessoa(c) && c.produto_id === servico.id
        );
        const agConfirmadoMesmoSv = agsMesmaPessoaMesmoSv.find(
          (c: any) => c.status_agendamento !== "pre_agendado"
        );
        if (agConfirmadoMesmoSv) {
          const exIniStrDup = String(agConfirmadoMesmoSv.hora_inicio || "").slice(0, 5);
          const servExDup = (agConfirmadoMesmoSv as any)?.produto?.nome || servico.nome;
          const profExDup = rotuloProfissionalComEspecialidade((agConfirmadoMesmoSv as any)?.profissional);
          const sujeitoDup = ehAcompanhanteEfetivo ? `${clienteNomeAlvo} já tem` : "Você já tem";
          const retornoDuplicado = {
            success: false,
            duplicidade_cliente_servico: true,
            servico_nome: servExDup,
            data_br: dataBrC,
            horario_existente: exIniStrDup,
            profissional_nome: profExDup,
            erro: `${sujeitoDup} ${servExDup} agendado para o dia ${dataBrC} às ${exIniStrDup} com ${profExDup}. Deseja manter esse horário, remarcar ou agendar outro serviço?`
          };
          if (itensSolicitados.length > 1) {
            if (!primeiroDuplicadoIgnorado) {
              primeiroDuplicadoIgnorado = retornoDuplicado;
            }
            continue;
          }
          return retornoDuplicado;
        }

        agendamentoPreSubstituir =
          agsMesmaPessoaMesmoSv.find((c: any) => c.status_agendamento === "pre_agendado") || null;

        // Se o cliente pediu horário relativo após agendamento já existente no mesmo dia,
        // calcula data_hora_inicio automaticamente a partir de data_hora_fim do agendamento existente
        if (pedirAposExistenteGlobal || !/^\d{2}:\d{2}$/.test(horaInicioStr)) {
          const agsMesmaPessoaExistentes = agsClienteNaData.filter(
            (c: any) =>
              mesmoClientePessoa(c) &&
              c.produto_id !== servico.id &&
              c.status_agendamento !== "pre_agendado"
          );
          const candidatosFim =
            agsMesmaPessoaExistentes.length > 0
              ? agsMesmaPessoaExistentes
              : agsClienteNaData.filter(
                  (c: any) => mesmoClientePessoa(c) && c.produto_id !== servico.id
                );
          if (candidatosFim.length > 0) {
            const minFimCalc = calcularMinutosFimAgendamentoReferencia(
              candidatosFim,
              /^\d{2}:\d{2}$/.test(horaRefExistenteGlobal) ? horaRefExistenteGlobal : null
            );
            if (minFimCalc > 0 && minFimCalc < 24 * 60) {
              horaInicioStr = converterMinutosParaHora(minFimCalc);
            }
          }
        }
      }

      if (!/^\d{2}:\d{2}$/.test(horaInicioStr) && !pedirProximoDisponivelItem) {
        return {
          success: false,
          erro: `Data ou horário inválidos para o serviço ${servico.nome}.`
        };
      }

      const urlAgendaLoja = obterLinkCatalogoLoja(loja, urlPublicaSistema);

      // Resolver profissional (permite agendamento simultâneo entre titular e acompanhante com profissionais diferentes)
      const profNomeRaw = String(itemReq?.profissional_nome || args?.profissional_nome || "").trim();
      const semPreferenciaProf = !profNomeRaw || clienteDeclarouSemPreferencia(profNomeRaw);
      const profNomeSolicitado = semPreferenciaProf ? "" : profNomeRaw;

      const duracaoPadrao = Number(servico.duracao_estimada_minutos || 30);
      const { profsRaw: todasProfs, duracaoPorProf } = await listarProfissionaisHabilitadosServico(
        supabaseAdmin,
        loja.id,
        servico.id,
        duracaoPadrao,
        null
      );

      let profSelecionado: any = null;
      if (itemReq?.profissional_id && !semPreferenciaProf) {
        const { data } = await supabaseAdmin
          .from("usuarios_loja")
          .select("id, nome_completo, especialidade_cargo")
          .eq("loja_id", loja.id)
          .eq("id", itemReq.profissional_id)
          .eq("ativo", true)
          .maybeSingle();
        profSelecionado = data;
      }

      // Encadeamento sequencial no mesmo dia APENAS quando múltiplos serviços forem para a MESMA PESSOA
      let minReqAlvo = /^\d{2}:\d{2}$/.test(horaInicioStr)
        ? converterHoraParaMinutos(horaInicioStr)
        : -1;
      const itensMesmoDiaMesmaPessoa = itensValidados.filter(
        (prev) => prev.dataAg === dataAg && prev.clienteChave === clienteChave
      );
      if (itensMesmoDiaMesmaPessoa.length > 0 && minReqAlvo >= 0) {
        const maxFimDia = Math.max(...itensMesmoDiaMesmaPessoa.map((prev) => prev.minFim));
        const sobrepoeLote = itensMesmoDiaMesmaPessoa.some(
          (prev) => minReqAlvo < prev.minFim && minReqAlvo + duracaoPadrao > prev.minInicio
        );
        if (sobrepoeLote || args?.encadear_sequencialmente === true) {
          minReqAlvo = Math.max(minReqAlvo, maxFimDia);
          horaInicioStr = converterMinutosParaHora(minReqAlvo);
        }
      }

      // Validação de disponibilidade estritamente na agenda do PROFISSIONAL (permite atendimentos simultâneos de titular + acompanhante)
      const temHorarioLivreParaProf = (p: any, horaStr: string): boolean => {
        if (!Array.isArray(p?.horarios_livres) || !p.horarios_livres.includes(horaStr)) return false;
        const dMin = Number(p.duracao_minutos || duracaoPorProf.get(p.profissional_id) || duracaoPadrao);
        const ini = converterHoraParaMinutos(horaStr);
        const fim = ini + dMin;
        return !itensValidados.some(
          (prev) =>
            prev.profSelecionado.id === p.profissional_id &&
            prev.dataAg === dataAg &&
            ini < prev.minFim &&
            fim > prev.minInicio
        );
      };

      const excluirIdsDisp = agendamentoPreSubstituir?.id
        ? new Set<string>([agendamentoPreSubstituir.id])
        : undefined;

      if (!profSelecionado) {
        const dispTodas = await consultarDisponibilidadeServicoParaData(
          supabaseAdmin,
          loja.id,
          servico,
          dataAg,
          todasProfs,
          duracaoPorProf,
          hojeFortaleza,
          sessaoId,
          foneNormCheck,
          { bloquearPreReservaPropriaSessao: true, excluirAgendamentoIds: excluirIdsDisp }
        );

        const idsJaAlocadosMesmaPessoa = new Set(
          itensMesmoDiaMesmaPessoa.map((prev) => prev.profSelecionado.id)
        );

        // Quando o cliente pediu horário relativo ("próximo horário disponível", "primeiro horário", "mais cedo", "agora", "qualquer horário")
        if (!/^\d{2}:\d{2}$/.test(horaInicioStr) && pedirProximoDisponivelItem) {
          const minMinimoSequencial =
            itensMesmoDiaMesmaPessoa.length > 0
              ? Math.max(...itensMesmoDiaMesmaPessoa.map((prev) => prev.minFim))
              : -1;

          if (profNomeSolicitado) {
            const filtroProfRel = normalizarTextoSimples(profNomeSolicitado);
            const profMatchRel = (dispTodas.profissionais || []).find((p: any) =>
              normalizarTextoSimples(p.nome || "").includes(filtroProfRel)
            );
            const slotsProfRel = profMatchRel
              ? (profMatchRel.horarios_livres || []).filter(
                  (h: string) =>
                    (minMinimoSequencial < 0 || converterHoraParaMinutos(h) >= minMinimoSequencial) &&
                    temHorarioLivreParaProf(profMatchRel, h)
                )
              : [];

            if (slotsProfRel.length > 0) {
              horaInicioStr = slotsProfRel[0];
              minReqAlvo = converterHoraParaMinutos(horaInicioStr);
            } else {
              let proxDataLivreProf: string | null = null;
              let proxHoraLivreProf: string | null = null;
              for (let offset = 1; offset <= 7; offset++) {
                const dataCand = somarDiasIso(dataAg, offset);
                const dispCand = await consultarDisponibilidadeServicoParaData(
                  supabaseAdmin,
                  loja.id,
                  servico,
                  dataCand,
                  todasProfs,
                  duracaoPorProf,
                  hojeFortaleza,
                  sessaoId,
                  foneNormCheck
                );
                const pCand = (dispCand.profissionais || []).find((p: any) =>
                  normalizarTextoSimples(p.nome || "").includes(filtroProfRel)
                );
                if (pCand && Array.isArray(pCand.horarios_livres) && pCand.horarios_livres.length > 0) {
                  proxDataLivreProf = dataCand;
                  proxHoraLivreProf = pCand.horarios_livres[0];
                  break;
                }
              }

              const nomeProfRel = profMatchRel
                ? rotuloProfissionalComEspecialidade(profMatchRel)
                : profNomeSolicitado;
              const msgSemHorarioProf = proxDataLivreProf && proxHoraLivreProf
                ? `${nomeProfRel} não tem mais horários livres em ${formatarDataBrNatural(dataAg, true)}. O próximo horário disponível com ${nomeProfRel} é em ${formatarDataBrNatural(proxDataLivreProf, true)}, às ${formatarHoraBrTexto(proxHoraLivreProf)}. Você gostaria de agendar nesse horário ou ver outras opções na agenda?\n\n${urlAgendaLoja}`
                : `${nomeProfRel} não tem mais horários livres para ${servico.nome} em ${formatarDataBrNatural(dataAg, true)}. Você prefere escolher outra profissional, outro dia ou consultar toda a agenda?\n\n${urlAgendaLoja}`;

              return {
                success: false,
                conflito_horario_profissional: true,
                url_agenda: urlAgendaLoja,
                erro: msgSemHorarioProf,
              };
            }
          } else {
            const candidatosPrimeiroSlot = (dispTodas.profissionais || [])
              .flatMap((p: any) =>
                (p.horarios_livres || [])
                  .filter(
                    (h: string) =>
                      (minMinimoSequencial < 0 || converterHoraParaMinutos(h) >= minMinimoSequencial) &&
                      temHorarioLivreParaProf(p, h)
                  )
                  .map((h: string) => ({
                    hora: h,
                    mins: converterHoraParaMinutos(h),
                    mesmaProf: idsJaAlocadosMesmaPessoa.has(p.profissional_id),
                  }))
              )
              .sort((a: any, b: any) => {
                if (a.mins !== b.mins) return a.mins - b.mins;
                return Number(b.mesmaProf) - Number(a.mesmaProf);
              });

            if (candidatosPrimeiroSlot.length > 0) {
              horaInicioStr = candidatosPrimeiroSlot[0].hora;
              minReqAlvo = candidatosPrimeiroSlot[0].mins;
            } else {
              return {
                success: false,
                url_agenda: urlAgendaLoja,
                erro: `Não encontrei horários livres para ${servico.nome} em ${formatarDataBrNatural(dataAg, true)}. Você pode consultar toda a agenda pelo link abaixo:\n\n${urlAgendaLoja}`,
              };
            }
          }
        }

        if (profNomeSolicitado) {
          const filtroProf = normalizarTextoSimples(profNomeSolicitado);
          const profMatch = (dispTodas.profissionais || []).find((p: any) =>
            normalizarTextoSimples(p.nome || "").includes(filtroProf)
          );

          if (profMatch && temHorarioLivreParaProf(profMatch, horaInicioStr)) {
            profSelecionado = {
              id: profMatch.profissional_id,
              nome_completo: profMatch.nome,
              especialidade_cargo: profMatch.especialidade || null,
              duracao_minutos: profMatch.duracao_minutos
            };
          } else if (profMatch) {
            const slotsDisponiveisDela = (profMatch.horarios_livres || []).filter((h: string) =>
              temHorarioLivreParaProf(profMatch, h)
            );
            const proxSlotDela =
              slotsDisponiveisDela.find((h: string) => converterHoraParaMinutos(h) >= minReqAlvo) ||
              slotsDisponiveisDela[0] ||
              null;

            const outrasLivres = (dispTodas.profissionais || []).filter(
              (p: any) => p.profissional_id !== profMatch.profissional_id && temHorarioLivreParaProf(p, horaInicioStr)
            );

            const nomeProfEscolhida = rotuloProfissionalComEspecialidade(profMatch);
            const msgOcupado = proxSlotDela
              ? `Esse horário das ${horaInicioStr} já está ocupado com ${nomeProfEscolhida}. O próximo horário disponível que ela tem é às ${proxSlotDela}. Você gostaria de marcar nesse horário ou prefere ver toda a agenda de horários disponíveis clicando no link abaixo?\n\n${urlAgendaLoja}`
              : `Esse horário das ${horaInicioStr} já está ocupado com ${nomeProfEscolhida} e ela não tem mais horários livres nesse dia. Você prefere escolher outro dia ou ver toda a agenda de horários disponíveis clicando no link abaixo?\n\n${urlAgendaLoja}`;

            return {
              success: false,
              conflito_horario_profissional: true,
              servico_nome: servico.nome,
              profissional_escolhida: nomeProfEscolhida,
              horario_solicitado: horaInicioStr,
              horario_solicitado_br: formatarHoraBrTexto(horaInicioStr),
              proximo_horario_mesma_profissional: proxSlotDela,
              proximo_horario_mesma_profissional_br: proxSlotDela ? formatarHoraBrTexto(proxSlotDela) : null,
              url_agenda: urlAgendaLoja,
              outras_profissionais_livres_no_horario: outrasLivres.map((o: any) => ({
                nome: rotuloProfissionalComEspecialidade(o)
              })),
              erro: msgOcupado
            };
          }
        } else {
          // Sem preferência: alocar profissional livre EXATAMENTE no horário solicitado
          const candidatasLivres = (dispTodas.profissionais || []).filter((p: any) =>
            temHorarioLivreParaProf(p, horaInicioStr)
          );

          const candidataMesmaProf = candidatasLivres.find((p: any) =>
            idsJaAlocadosMesmaPessoa.has(p.profissional_id)
          );
          const escolhidaAuto = candidataMesmaProf || candidatasLivres[0] || null;

          if (escolhidaAuto) {
            profSelecionado = {
              id: escolhidaAuto.profissional_id,
              nome_completo: escolhidaAuto.nome,
              especialidade_cargo: escolhidaAuto.especialidade || null,
              duracao_minutos: escolhidaAuto.duracao_minutos
            };
          } else if (Array.isArray(dispTodas.profissionais) && dispTodas.profissionais.length > 0) {
            // Nunca muda o horário pedido (ex: 09:00 -> 09:45) sem autorização, exceto no encadeamento de 2º+ serviço da mesma pessoa
            if (itensMesmoDiaMesmaPessoa.length > 0) {
              const slotsSequenciais = (dispTodas.profissionais || [])
                .flatMap((p: any) =>
                  (p.horarios_livres || [])
                    .filter((h: string) => converterHoraParaMinutos(h) >= minReqAlvo && temHorarioLivreParaProf(p, h))
                    .map((h: string) => ({
                      hora: h,
                      mins: converterHoraParaMinutos(h),
                      prof: p,
                      mesmaProf: idsJaAlocadosMesmaPessoa.has(p.profissional_id)
                    }))
                )
                .sort((a: any, b: any) => {
                  if (a.mins !== b.mins) return a.mins - b.mins;
                  return Number(b.mesmaProf) - Number(a.mesmaProf);
                });

              const melhorEncaixe = slotsSequenciais[0] || null;
              if (melhorEncaixe) {
                horaInicioStr = melhorEncaixe.hora;
                profSelecionado = {
                  id: melhorEncaixe.prof.profissional_id,
                  nome_completo: melhorEncaixe.prof.nome,
                  especialidade_cargo: melhorEncaixe.prof.especialidade || null,
                  duracao_minutos: melhorEncaixe.prof.duracao_minutos
                };
              }
            }

            if (!profSelecionado) {
              const sugestoesGerais = (dispTodas.profissionais || [])
                .flatMap((p: any) =>
                  (p.horarios_livres || [])
                    .filter((h: string) => temHorarioLivreParaProf(p, h))
                    .map((h: string) => ({ hora: h, mins: converterHoraParaMinutos(h), prof: p }))
                )
                .sort((a: any, b: any) => Math.abs(a.mins - minReqAlvo) - Math.abs(b.mins - minReqAlvo));

              const proximoGeral = sugestoesGerais[0];
              const msgSemVaga = proximoGeral
                ? `Esse horário das ${horaInicioStr} já está ocupado. O próximo horário disponível é às ${proximoGeral.hora} com ${rotuloProfissionalComEspecialidade(proximoGeral.prof)}. Você gostaria de marcar nesse horário ou prefere ver toda a agenda de horários disponíveis clicando no link abaixo?\n\n${urlAgendaLoja}`
                : `Não encontrei horários livres para ${servico.nome} em ${formatarDataBrNatural(dataAg, true)}. Você pode ver toda a agenda de horários disponíveis clicando no link abaixo:\n\n${urlAgendaLoja}`;

              return {
                success: false,
                conflito_horario_profissional: Boolean(proximoGeral),
                url_agenda: urlAgendaLoja,
                erro: msgSemVaga
              };
            }
          }
        }
      }

      if (!profSelecionado) {
        return {
          success: false,
          erro: `Não encontrei profissional disponível para ${servico.nome} neste horário.`
        };
      }

      // Se for para acompanhante e ainda faltar o nome dela(e), após segurar a disponibilidade no horário pedido, solicita apenas o nome
      if (ehAcompanhanteEfetivo && !nomeAcompResolvido) {
        const parNorm = normalizarTextoSimples(parentescoReq);
        let descParentesco = "do acompanhante";
        if (parNorm) {
          if (/^(?:esposa|mae|filha|irma|namorada|noiva|tia|vo|avo|prima|sobrinha)$/.test(parNorm)) {
            descParentesco = `da sua ${parentescoReq.toLowerCase()}`;
          } else if (/^(?:filho|marido|esposo|pai|irmao|namorado|noivo|tio|primo|sobrinho|companheiro)$/.test(parNorm)) {
            descParentesco = `do seu ${parentescoReq.toLowerCase()}`;
          } else {
            descParentesco = `do(a) ${parentescoReq.toLowerCase()}`;
          }
        }
        return {
          success: false,
          precisa_dados_acompanhante: true,
          horario_disponivel: true,
          servico_nome: servico.nome,
          data_br: dataBrC,
          horario_solicitado: horaInicioStr,
          erro: `Perfeito! Para deixar o agendamento registrado certinho no nome dela(e), qual é o nome ${descParentesco}?`
        };
      }

      const duracaoMin = Number(
        profSelecionado.duracao_minutos || duracaoPorProf.get(profSelecionado.id) || duracaoPadrao
      );
      const minInicio = converterHoraParaMinutos(horaInicioStr);
      const minFim = minInicio + duracaoMin;
      const horaFimStr = converterMinutosParaHora(minFim);

      // Verificar conflito final exclusivamente na agenda do PROFISSIONAL no banco e no lote
      const { data: conflitos } = await supabaseAdmin
        .from("agendamentos_servicos")
        .select("id, hora_inicio, hora_fim, status_agendamento, expira_em, whatsapp_sessao_id, cliente_whatsapp")
        .eq("loja_id", loja.id)
        .eq("profissional_id", profSelecionado.id)
        .eq("data_agendamento", dataAg)
        .in("status_agendamento", ["agendado", "aguardando_alocacao_gerencia", "confirmado", "em_atendimento", "pre_agendado"]);

      const temConflitoDb = (conflitos || []).some((c: any) => {
        if (agendamentoPreSubstituir && c.id === agendamentoPreSubstituir.id) return false;
        if (c.status_agendamento === "pre_agendado" && !preReservaEstaVigente(c.expira_em)) return false;
        const ci = converterHoraParaMinutos(c.hora_inicio);
        const cf = converterHoraParaMinutos(c.hora_fim);
        return minInicio < cf && minFim > ci;
      });

      const temConflitoLote = itensValidados.some(
        (prev) =>
          prev.profSelecionado.id === profSelecionado.id &&
          prev.dataAg === dataAg &&
          minInicio < prev.minFim &&
          minFim > prev.minInicio
      );

      if (temConflitoDb || temConflitoLote) {
        const nomeProfConflito = rotuloProfissionalComEspecialidade(profSelecionado);
        const dispConflito = await consultarDisponibilidadeServicoParaData(
          supabaseAdmin,
          loja.id,
          servico,
          dataAg,
          todasProfs,
          duracaoPorProf,
          hojeFortaleza,
          sessaoId,
          foneNormCheck,
          { bloquearPreReservaPropriaSessao: true, excluirAgendamentoIds: excluirIdsDisp }
        );
        const profDispConflito = (dispConflito.profissionais || []).find(
          (p: any) => p.profissional_id === profSelecionado.id
        );
        const slotsConflito = (profDispConflito?.horarios_livres || []).filter((h: string) =>
          temHorarioLivreParaProf(profDispConflito, h)
        );
        const proxSlotConflito =
          slotsConflito.find((h: string) => converterHoraParaMinutos(h) >= minInicio) ||
          slotsConflito[0] ||
          null;

        const msgConflitoFinal = proxSlotConflito
          ? `Esse horário das ${horaInicioStr} já está ocupado com ${nomeProfConflito}. O próximo horário disponível que ela tem é às ${proxSlotConflito}. Você gostaria de marcar nesse horário ou prefere ver toda a agenda de horários disponíveis clicando no link abaixo?\n\n${urlAgendaLoja}`
          : `Esse horário das ${horaInicioStr} já está ocupado com ${nomeProfConflito} e ela não tem mais horários livres nesse dia. Você prefere escolher outro dia ou ver toda a agenda de horários disponíveis clicando no link abaixo?\n\n${urlAgendaLoja}`;

        return {
          success: false,
          conflito_horario_profissional: true,
          servico_nome: servico.nome,
          profissional_escolhida: nomeProfConflito,
          horario_solicitado: horaInicioStr,
          proximo_horario_mesma_profissional: proxSlotConflito,
          url_agenda: urlAgendaLoja,
          erro: msgConflitoFinal
        };
      }

      const valorServico = calcularPrecoVigenteServico(servico);
      const modalidadeLocal =
        itemReq?.modalidade_local === "externo" ||
        args?.modalidade_local === "externo" ||
        servico.local_prestacao_servico === "externo"
          ? "externo"
          : "loja";
      const valorTaxaDomicilio =
        modalidadeLocal === "externo"
          ? Number(servico.taxa_deslocamento_domicilio ?? loja?.taxa_padrao_domicilio ?? 0)
          : 0;

      itensValidados.push({
        servico,
        profSelecionado,
        dataAg,
        horaInicioStr,
        horaFimStr,
        minInicio,
        minFim,
        duracaoMin,
        valorServico,
        modalidadeLocal,
        valorTaxaDomicilio,
        dataHoraInicioIso: `${dataAg}T${horaInicioStr}:00-03:00`,
        dataHoraFimIso: `${dataAg}T${horaFimStr}:00-03:00`,
        observacoesItem: itemReq?.observacoes
          ? String(itemReq.observacoes).slice(0, 300)
          : args?.observacoes
            ? String(args.observacoes).slice(0, 300)
            : ehAcompanhanteEfetivo
              ? `Agendado via Rubi IA (WhatsApp) — ${parentescoReq || "Acompanhante"} de ${nomeTitularPadrao}`
              : "Agendado via Rubi IA (WhatsApp)",
        clienteIdAlvo,
        clienteNomeAlvo,
        clienteWhatsappAlvo,
        clienteChave,
        ehAcompanhante: ehAcompanhanteEfetivo,
        agendamentoPreSubstituir
      });
    }

    if (itensValidados.length === 0 && primeiroDuplicadoIgnorado) {
      return primeiroDuplicadoIgnorado;
    }

    const itensNovos = itensValidados.filter((it) => !it.agendamentoPreSubstituir);
    const itensAjustePre = itensValidados.filter((it) => Boolean(it.agendamentoPreSubstituir));

    const subtotalServicos = Number(
      itensNovos.reduce((acc, it) => acc + it.valorServico, 0).toFixed(2)
    );
    const taxaPorData = new Map<string, number>();
    for (const it of itensValidados) {
      taxaPorData.set(it.dataAg, Math.max(taxaPorData.get(it.dataAg) || 0, it.valorTaxaDomicilio));
    }
    const valorTaxaDomicilioTotal = Number(
      Array.from(taxaPorData.values()).reduce((acc, v) => acc + v, 0).toFixed(2)
    );
    const valorTotal = Number((subtotalServicos + valorTaxaDomicilioTotal).toFixed(2));
    const clienteId = clienteIdentificado?.id || null;
    const telefoneNormalizado = normalizarTelefoneComDdi(telefoneCliente);
    const nomeFinal = nomeTitularPadrao;

    const agoraIso = new Date().toISOString();
    const expiraEm5Min = calcularExpiraEm5MinIso();

    // 1. Reutilizar pedido 'pre_venda' vigente da sessão ou criar novo
    let pedidoPreExistente: any = null;
    if (sessaoId) {
      const { data: pedPre } = await supabaseAdmin
        .from("pedidos")
        .select("id, numero_pedido, subtotal, subtotal_produtos, valor_frete, valor_taxa_domicilio, valor_total")
        .eq("loja_id", loja.id)
        .eq("whatsapp_sessao_id", sessaoId)
        .eq("status", "pre_venda")
        .gt("expira_em", agoraIso)
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pedPre) pedidoPreExistente = pedPre;
    }

    let novoPedido: any = pedidoPreExistente;
    if (novoPedido) {
      const novoSub = Number((Number(novoPedido.subtotal || 0) + subtotalServicos).toFixed(2));
      const novaTaxaDom = Math.max(Number(novoPedido.valor_taxa_domicilio || 0), valorTaxaDomicilioTotal);
      const novoTotalPed = Number((novoSub + Number(novoPedido.valor_frete || 0) + novaTaxaDom).toFixed(2));
      const { data: pedAtualizado, error: errUpdPed } = await supabaseAdmin
        .from("pedidos")
        .update({
          subtotal: novoSub,
          subtotal_produtos: Number(novoPedido.subtotal_produtos || 0),
          valor_taxa_domicilio: novaTaxaDom,
          valor_total: novoTotalPed,
          saldo_devedor: novoTotalPed,
          expira_em: expiraEm5Min,
          atualizado_em: agoraIso
        })
        .eq("id", novoPedido.id)
        .eq("loja_id", loja.id)
        .select("id, numero_pedido, subtotal, valor_taxa_domicilio, valor_total")
        .single();
      if (errUpdPed || !pedAtualizado) {
        await registrarErroPreMarcacao("update_pedido_pre_venda", errUpdPed);
        return { success: false, erro: "Não foi possível atualizar a pré-reserva de agendamento." };
      }
      novoPedido = pedAtualizado;
    } else {
      const { data: pedCriado, error: errPedido } = await supabaseAdmin
        .from("pedidos")
        .insert({
          loja_id: loja.id,
          cliente_id: clienteId,
          cliente_nome_avulso: clienteId ? null : nomeFinal,
          cliente_telefone_avulso: clienteId ? null : (normalizarTelefoneCelular13Digitos(telefoneNormalizado).slice(0, 20) || null),
          whatsapp_sessao_id: sessaoId || null,
          expira_em: expiraEm5Min,
          origem: "catalogo_online",
          tabela_preco_aplicada: "varejo",
          status: "pre_venda",
          status_pagamento: "aguardando_pagamento",
          subtotal: subtotalServicos,
          subtotal_produtos: 0,
          valor_desconto: 0,
          valor_frete: 0,
          valor_taxa_domicilio: valorTaxaDomicilioTotal,
          valor_total: valorTotal,
          valor_pago: 0,
          saldo_devedor: valorTotal,
          estoque_baixado: false,
          observacoes: "Pré-agendado via WhatsApp (Rubi IA)",
          data_venda: agoraIso
        })
        .select("id, numero_pedido, subtotal, valor_taxa_domicilio, valor_total")
        .single();

      if (errPedido || !pedCriado) {
        await registrarErroPreMarcacao("insert_pedido_pre_venda", errPedido);
        return { success: false, erro: "Não foi possível registrar o pedido financeiro do pré-agendamento." };
      }
      novoPedido = pedCriado;
    }

    // 2. Atualizar pré-agendamentos pendentes ajustados (sem duplicar itens nem cobrança)
    const agendamentosAtualizados: any[] = [];
    for (const it of itensAjustePre) {
      const agAlvo = it.agendamentoPreSubstituir;
      const { data: agUpd, error: errUpdAg } = await supabaseAdmin
        .from("agendamentos_servicos")
        .update({
          profissional_id: it.profSelecionado.id,
          cliente_id: it.clienteIdAlvo,
          cliente_nome: it.clienteNomeAlvo,
          cliente_whatsapp: it.clienteWhatsappAlvo,
          expira_em: expiraEm5Min,
          data_agendamento: it.dataAg,
          hora_inicio: `${it.horaInicioStr}:00`,
          hora_fim: `${it.horaFimStr}:00`,
          data_hora_inicio: it.dataHoraInicioIso,
          data_hora_fim: it.dataHoraFimIso,
          modalidade_local: it.modalidadeLocal || "loja",
          observacoes: it.observacoesItem
        })
        .eq("id", agAlvo.id)
        .eq("loja_id", loja.id)
        .select("id, item_pedido_id, produto_id, cliente_id, cliente_nome, modalidade_local, data_agendamento, hora_inicio, hora_fim, token_confirmacao")
        .single();

      if (errUpdAg || !agUpd) {
        await registrarErroPreMarcacao("update_agendamento_pre_agendado", errUpdAg);
        return { success: false, erro: "Não foi possível ajustar o horário da pré-marcação na agenda." };
      }
      agendamentosAtualizados.push(agUpd);
    }

    // 3. Criar Itens do Pedido em public.itens_pedido apenas para novos serviços
    let itensCriados: any[] = [];
    if (itensNovos.length > 0) {
      const itensPedidoPayload = itensNovos.map((it) => ({
        pedido_id: novoPedido.id,
        loja_id: loja.id,
        produto_id: it.servico.id,
        nome_produto: it.servico.nome,
        preco_custo_unitario: Number(it.servico.preco_custo || 0),
        preco_venda_unitario: it.valorServico,
        quantidade: 1,
        quantidade_solicitada: 1,
        subtotal: it.valorServico,
        tipo_item: "servico",
        tipo_unidade: "un",
        unidade_medida: "UN",
        tabela_preco_utilizada: "varejo"
      }));

      const { data: itensIns, error: errItem } = await supabaseAdmin
        .from("itens_pedido")
        .insert(itensPedidoPayload)
        .select("id");

      if (errItem || !Array.isArray(itensIns) || itensIns.length !== itensNovos.length) {
        await registrarErroPreMarcacao("insert_itens_pedido_pre_venda", errItem);
        if (!pedidoPreExistente) {
          await supabaseAdmin.from("itens_pedido").delete().eq("pedido_id", novoPedido.id).eq("loja_id", loja.id);
          await supabaseAdmin.from("pedidos").delete().eq("id", novoPedido.id).eq("loja_id", loja.id);
        }
        return { success: false, erro: "Não foi possível registrar os itens de serviço na pré-reserva." };
      }
      itensCriados = itensIns;
    }

    // 4. Criar Pré-Agendamentos vinculados em public.agendamentos_servicos para os novos itens (com dados do titular ou acompanhante)
    let agendamentosCriados: any[] = [...agendamentosAtualizados];
    if (itensNovos.length > 0) {
      const agendamentosPayload = itensNovos.map((it, idx) => ({
        loja_id: loja.id,
        pedido_id: novoPedido.id,
        item_pedido_id: itensCriados[idx].id,
        produto_id: it.servico.id,
        profissional_id: it.profSelecionado.id,
        cliente_id: it.clienteIdAlvo,
        cliente_nome: it.clienteNomeAlvo,
        cliente_whatsapp: it.clienteWhatsappAlvo,
        whatsapp_sessao_id: sessaoId || null,
        expira_em: expiraEm5Min,
        data_agendamento: it.dataAg,
        hora_inicio: `${it.horaInicioStr}:00`,
        hora_fim: `${it.horaFimStr}:00`,
        data_hora_inicio: it.dataHoraInicioIso,
        data_hora_fim: it.dataHoraFimIso,
        modalidade_local: it.modalidadeLocal || "loja",
        status_agendamento: "pre_agendado",
        observacoes: it.observacoesItem
      }));

      const { data: agsIns, error: errAg } = await supabaseAdmin
        .from("agendamentos_servicos")
        .insert(agendamentosPayload)
        .select("id, item_pedido_id, produto_id, cliente_id, cliente_nome, modalidade_local, data_agendamento, hora_inicio, hora_fim, token_confirmacao");

      if (errAg || !Array.isArray(agsIns) || agsIns.length !== itensNovos.length) {
        await registrarErroPreMarcacao("insert_agendamentos_pre_agendado", errAg);
        if (!pedidoPreExistente) {
          await supabaseAdmin.from("agendamentos_servicos").delete().eq("pedido_id", novoPedido.id).eq("loja_id", loja.id);
          await supabaseAdmin.from("itens_pedido").delete().eq("pedido_id", novoPedido.id).eq("loja_id", loja.id);
          await supabaseAdmin.from("pedidos").delete().eq("id", novoPedido.id).eq("loja_id", loja.id);
        }
        return { success: false, erro: "Não foi possível gravar a pré-marcação na agenda." };
      }
      agendamentosCriados = [...agendamentosAtualizados, ...agsIns];
    }

    // Renovar expira_em de eventuais pré-agendamentos anteriores do mesmo pedido
    if (pedidoPreExistente) {
      await supabaseAdmin
        .from("agendamentos_servicos")
        .update({ expira_em: expiraEm5Min })
        .eq("loja_id", loja.id)
        .eq("pedido_id", novoPedido.id)
        .eq("status_agendamento", "pre_agendado");
    }

    // Buscar lista consolidada de todos os pré-agendamentos vinculados a este pedido
    const { data: todosPreAgs } = await supabaseAdmin
      .from("agendamentos_servicos")
      .select(`
        id,
        item_pedido_id,
        produto_id,
        cliente_id,
        cliente_nome,
        modalidade_local,
        data_agendamento,
        hora_inicio,
        hora_fim,
        token_confirmacao,
        produto:produtos(nome),
        profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)
      `)
      .eq("loja_id", loja.id)
      .eq("pedido_id", novoPedido.id)
      .eq("status_agendamento", "pre_agendado")
      .order("data_agendamento", { ascending: true })
      .order("hora_inicio", { ascending: true });

    const resumoAgendamentos = (todosPreAgs && todosPreAgs.length > 0 ? todosPreAgs : agendamentosCriados).map(
      (ag: any, idx: number) => {
        const itFallback = itensValidados[idx];
        const horaIniCurta = String(ag.hora_inicio || itFallback?.horaInicioStr || "").slice(0, 5);
        const horaFimCurta = String(ag.hora_fim || itFallback?.horaFimStr || "").slice(0, 5);
        const dataAgRow = String(ag.data_agendamento || itFallback?.dataAg || "");
        const clienteNomeRow = String(ag.cliente_nome || itFallback?.clienteNomeAlvo || nomeFinal).trim();
        const ehAcompRow = Boolean(
          clienteNomeRow &&
            normalizarTextoSimples(clienteNomeRow) !== normalizarTextoSimples(nomeFinal)
        );
        return {
          agendamento_id: ag.id,
          item_pedido_id: ag.item_pedido_id || itensCriados[idx]?.id || null,
          produto_id: ag.produto_id || itFallback?.servico?.id || null,
          cliente_id: ag.cliente_id || itFallback?.clienteIdAlvo || null,
          cliente_nome: clienteNomeRow,
          eh_acompanhante: ehAcompRow,
          modalidade_local: ag.modalidade_local || itFallback?.modalidadeLocal || "loja",
          servico_nome: ag.produto?.nome || itFallback?.servico?.nome || "Serviço",
          profissional_nome: ag.profissional?.nome_completo || itFallback?.profSelecionado?.nome_completo || "Profissional",
          data_agendamento: dataAgRow,
          data_agendamento_extenso: formatarDataBrNatural(dataAgRow, true),
          hora_inicio: horaIniCurta,
          hora_inicio_br: formatarHoraBrTexto(horaIniCurta),
          hora_fim: horaFimCurta
        };
      }
    );

    // Buscar itens do pedido consolidado para apurar subtotais separados (serviços vs produtos)
    const { data: itensPedidoConsol } = await supabaseAdmin
      .from("itens_pedido")
      .select("tipo_item, subtotal")
      .eq("loja_id", loja.id)
      .eq("pedido_id", novoPedido.id);

    const subtotalServicosFinal = Number(
      (itensPedidoConsol || [])
        .filter((it: any) => it.tipo_item === "servico")
        .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );
    const subtotalProdutosFinal = Number(
      (itensPedidoConsol || [])
        .filter((it: any) => it.tipo_item !== "servico")
        .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );
    const valorFreteAtual = Number(novoPedido.valor_frete || 0);
    const valorTaxaDomFinal = Number(novoPedido.valor_taxa_domicilio ?? valorTaxaDomicilioTotal);
    const valorTotalFinal = Number(novoPedido.valor_total ?? valorTotal);
    const resumoTotaisAg = formatarBlocoTotaisPreReserva({
      subtotalServicos: subtotalServicosFinal,
      subtotalProdutos: subtotalProdutosFinal,
      valorFrete: valorFreteAtual,
      valorTaxaDomicilio: valorTaxaDomFinal,
      valorTotal: valorTotalFinal
    });

    const primeiro = resumoAgendamentos[0];
    return {
      success: true,
      modo: "pre_agendamento",
      multi_agendamentos: resumoAgendamentos.length > 1,
      pedido_id: novoPedido.id,
      valor_servico: Number(novoPedido.subtotal ?? subtotalServicos),
      subtotal_servicos: subtotalServicosFinal,
      subtotal_produtos: subtotalProdutosFinal,
      tem_servicos_e_produtos: subtotalServicosFinal > 0 && subtotalProdutosFinal > 0,
      valor_frete: valorFreteAtual,
      valor_taxa_domicilio: valorTaxaDomFinal,
      valor_total: valorTotalFinal,
      resumo_totais_formatado: resumoTotaisAg,
      expira_em: expiraEm5Min,
      agendamentos: resumoAgendamentos,
      agendamento_id: primeiro?.agendamento_id,
      servico_nome: primeiro?.servico_nome,
      profissional_nome: primeiro?.profissional_nome,
      data_agendamento: primeiro?.data_agendamento,
      data_agendamento_extenso: primeiro?.data_agendamento_extenso,
      hora_inicio: primeiro?.hora_inicio,
      hora_inicio_br: primeiro?.hora_inicio_br,
      hora_fim: primeiro?.hora_fim,
      pergunta_encerramento: "Deseja incluir mais algum serviço no seu pedido ou já posso confirmar na agenda?"
    };
  } catch (err: any) {
    await registrarErroPreMarcacao("excecao_criar_agendamento_servico", err);
    return { success: false, erro: "Erro inesperado ao criar a pré-marcação de agendamento." };
  }
}

/**
 * Efetiva definitivamente uma pré-reserva ('pre_venda' / 'pre_agendado') após confirmação do cliente,
 * revalidando expiração, baixando estoque de produtos de forma idempotente e disparando o comprovante único.
 */
interface OpcaoEnvioWebhook {
  id: string;
  codigo: string;
  nome: string;
  tipo: "retirada" | "entrega";
  forma_entrega_id: string | null;
  provedor: "retirada_loja" | "frete_proprio" | "uber" | "melhor_envio" | "transportadora";
  valor_frete: number | null;
  valor_texto: string;
  prazo_texto?: string | null;
  elegivel_frete_gratis: boolean;
  somente_online: boolean;
  requer_endereco_cep: boolean;
}

// [PEIXINHO 1] Helper puro para base elegível de Frete Grátis em pedidos híbridos:
// soma produtos (tipo_item !== 'servico') + serviços em domicílio (modalidade_local === 'externo').
// Serviços prestados na loja (modalidade_local === 'loja' ou padrão presencial) são ignorados.
function calcularSubtotalElegivelFreteGratis(
  itens: any[] = [],
  agendamentos: any[] = []
): {
  subtotalProdutos: number;
  subtotalServicosDomicilio: number;
  subtotalServicosLoja: number;
  subtotalElegivel: number;
} {
  const agPorItemId = new Map<string, any>();
  const agsExternosPorProdutoId = new Map<string, number>();
  for (const ag of agendamentos || []) {
    if (ag?.item_pedido_id) {
      agPorItemId.set(String(ag.item_pedido_id), ag);
    }
    if (ag?.modalidade_local === "externo" && ag?.produto_id) {
      const chaveProd = String(ag.produto_id);
      agsExternosPorProdutoId.set(chaveProd, (agsExternosPorProdutoId.get(chaveProd) || 0) + 1);
    }
  }

  let subtotalProdutos = 0;
  let subtotalServicosDomicilio = 0;
  let subtotalServicosLoja = 0;
  const externosConsumidosPorProd = new Map<string, number>();

  for (const it of itens || []) {
    const val = Number(it?.subtotal || 0);
    if (!Number.isFinite(val) || val <= 0) continue;
    if (it?.tipo_item !== "servico") {
      subtotalProdutos += val;
      continue;
    }
    const agVinc = it?.id ? agPorItemId.get(String(it.id)) : null;
    let ehExterno = false;
    if (agVinc) {
      ehExterno = agVinc.modalidade_local === "externo";
    } else if (it?.produto_id) {
      const chaveProd = String(it.produto_id);
      const totalExt = agsExternosPorProdutoId.get(chaveProd) || 0;
      const jaUsados = externosConsumidosPorProd.get(chaveProd) || 0;
      if (jaUsados < totalExt) {
        ehExterno = true;
        externosConsumidosPorProd.set(chaveProd, jaUsados + 1);
      }
    }
    if (ehExterno) {
      subtotalServicosDomicilio += val;
    } else {
      subtotalServicosLoja += val;
    }
  }

  const prodRound = Number(subtotalProdutos.toFixed(2));
  const domRound = Number(subtotalServicosDomicilio.toFixed(2));
  const lojaRound = Number(subtotalServicosLoja.toFixed(2));
  return {
    subtotalProdutos: prodRound,
    subtotalServicosDomicilio: domRound,
    subtotalServicosLoja: lojaRound,
    subtotalElegivel: Number((prodRound + domRound).toFixed(2))
  };
}

async function listarOpcoesEnvioLojaWebhook(
  supabaseAdmin: any,
  loja: any,
  shippingCfgParam?: any | null,
  formasEntregaParam?: any[] | null,
  subtotalElegivelFrete = 0
): Promise<{
  opcoes: OpcaoEnvioWebhook[];
  freteGratisAtivo: boolean;
  freteGratisMinimo: number;
  subtotalElegivelFrete: number;
  faltaParaFreteGratis: number;
  elegivelFreteGratis: boolean;
  aceitaPagamentoNaEntrega: boolean;
  resumoListaTexto: string;
}> {
  let shipping = shippingCfgParam;
  if (shipping === undefined || shipping === null) {
    const { data } = await supabaseAdmin
      .from("loja_shipping_configs")
      .select("*")
      .eq("loja_id", loja.id)
      .maybeSingle();
    shipping = data || {};
  }

  let formas: any[] = Array.isArray(formasEntregaParam) ? formasEntregaParam : [];
  if (formasEntregaParam === undefined || formasEntregaParam === null) {
    const { data } = await supabaseAdmin
      .from("formas_entrega")
      .select("id, nome, tipo, valor_taxa, tempo_estimado, ativo")
      .eq("loja_id", loja.id)
      .eq("ativo", true)
      .order("nome", { ascending: true });
    formas = data || [];
  }

  const configExtras = loja?.configuracoes_extras || {};
  const entregaRetirada = configExtras.entrega_retirada || {};
  const freteGratisAtivo = Boolean(shipping?.frete_gratis_ativo || loja?.frete_gratis_ativo);
  const freteGratisMinimo = Number(shipping?.frete_gratis_valor_minimo || loja?.frete_gratis_valor_minimo || 0);
  const subtotalElegivelNum = Number(Math.max(0, Number(subtotalElegivelFrete || 0)).toFixed(2));
  const elegivelFreteGratis = Boolean(
    freteGratisAtivo && freteGratisMinimo > 0 && subtotalElegivelNum >= freteGratisMinimo
  );
  const faltaParaFreteGratis =
    freteGratisAtivo && freteGratisMinimo > 0 && !elegivelFreteGratis
      ? Number((freteGratisMinimo - subtotalElegivelNum).toFixed(2))
      : 0;
  const aceitaPagamentoNaEntrega = loja?.aceita_pagamento_na_entrega === true;

  const opcoes: OpcaoEnvioWebhook[] = [];
  const formaRetirada = formas.find((f: any) => String(f.tipo || "").toLowerCase() === "retirada");
  const permiteRetirada = Boolean(
    loja?.retirada_loja_ativa ||
    shipping?.permite_retirada_loja ||
    shipping?.retirada_balcao_ativa ||
    shipping?.retirada_loja_ativa ||
    entregaRetirada?.trabalho_com_retirada ||
    formaRetirada
  );

  if (permiteRetirada) {
    opcoes.push({
      id: "retirada",
      codigo: "retirada",
      nome: formaRetirada?.nome || "Retirada na loja",
      tipo: "retirada",
      forma_entrega_id: formaRetirada?.id || null,
      provedor: "retirada_loja",
      valor_frete: 0,
      valor_texto: "Grátis",
      prazo_texto: formaRetirada?.tempo_estimado || null,
      elegivel_frete_gratis: false,
      somente_online: false,
      requer_endereco_cep: false
    });
  }

  let jaIncluiuFreteProprio = false;
  if (shipping?.frete_proprio_ativo === true) {
    const tipoCobr = String(shipping.frete_proprio_tipo_cobranca || "fixo").toLowerCase();
    const valBase = tipoCobr === "gratis" ? 0 : Number(shipping.frete_proprio_valor_padrao || 0);
    const gratuito = elegivelFreteGratis || valBase === 0;
    opcoes.push({
      id: "frete_proprio",
      codigo: "frete_proprio",
      nome: String(shipping.frete_proprio_nome || "Frete próprio da loja").trim(),
      tipo: "entrega",
      forma_entrega_id: null,
      provedor: "frete_proprio",
      valor_frete: gratuito ? 0 : valBase,
      valor_texto: elegivelFreteGratis
        ? `Grátis (pedido atingiu R$ ${formatarMoedaBr(freteGratisMinimo)})`
        : valBase > 0
          ? `R$ ${formatarMoedaBr(valBase)}`
          : tipoCobr === "manual"
            ? "A combinar"
            : "Grátis",
      prazo_texto: shipping.frete_proprio_prazo_estimado || null,
      elegivel_frete_gratis: elegivelFreteGratis,
      somente_online: false,
      requer_endereco_cep: true
    });
    jaIncluiuFreteProprio = true;
  }

  if (shipping?.uber_ativo === true) {
    opcoes.push({
      id: "uber",
      codigo: "uber",
      nome: "Uber Direct",
      tipo: "entrega",
      forma_entrega_id: null,
      provedor: "uber",
      valor_frete: null,
      valor_texto: "Calculado conforme endereço/CEP",
      prazo_texto: "Entrega expressa",
      elegivel_frete_gratis: false,
      somente_online: true,
      requer_endereco_cep: true
    });
  }

  if (shipping?.melhor_envio_ativo === true) {
    opcoes.push({
      id: "melhor_envio",
      codigo: "melhor_envio",
      nome: "Correios / Melhor Envio",
      tipo: "entrega",
      forma_entrega_id: null,
      provedor: "melhor_envio",
      valor_frete: null,
      valor_texto: "Calculado conforme CEP",
      prazo_texto: null,
      elegivel_frete_gratis: false,
      somente_online: true,
      requer_endereco_cep: true
    });
  }

  for (const f of formas) {
    const tipoF = String(f.tipo || "").toLowerCase();
    const nomeF = String(f.nome || "").trim();
    const nomeNorm = normalizarTextoSimples(nomeF);
    if (!nomeF || tipoF === "retirada") continue;

    if (
      jaIncluiuFreteProprio &&
      (tipoF === "proprio" || tipoF === "frota_propria") &&
      (nomeNorm.includes("proprio") || nomeNorm.includes("loja"))
    ) {
      continue;
    }

    const ehTranspOuCorreios =
      tipoF === "transportadora" ||
      tipoF === "correios" ||
      /correio|sedex|pac|jadlog|melhor\s*envio|transportadora/.test(nomeNorm);
    const ehAppTerceiro =
      tipoF === "app_entrega" || /\b(uber|99|lalamove|ifood|rappi)\b/.test(nomeNorm);
    const taxaNum = Number(f.valor_taxa || 0);
    const ehGratuitoPorMin = !ehTranspOuCorreios && !ehAppTerceiro && elegivelFreteGratis;
    const valorFinal = ehGratuitoPorMin ? 0 : taxaNum > 0 ? taxaNum : (ehTranspOuCorreios || ehAppTerceiro ? null : 0);

    opcoes.push({
      id: String(f.id),
      codigo: ehTranspOuCorreios ? "transportadora" : ehAppTerceiro ? "app_entrega" : tipoF || "entrega",
      nome: nomeF,
      tipo: "entrega",
      forma_entrega_id: String(f.id),
      provedor: ehTranspOuCorreios ? "transportadora" : ehAppTerceiro ? "uber" : "frete_proprio",
      valor_frete: valorFinal,
      valor_texto: ehGratuitoPorMin
        ? `Grátis (pedido atingiu R$ ${formatarMoedaBr(freteGratisMinimo)})`
        : valorFinal === null
          ? "Calculado conforme endereço/CEP"
          : valorFinal > 0
            ? `R$ ${formatarMoedaBr(valorFinal)}`
            : "Grátis / A combinar",
      prazo_texto: f.tempo_estimado || null,
      elegivel_frete_gratis: ehGratuitoPorMin,
      somente_online: ehTranspOuCorreios || ehAppTerceiro,
      requer_endereco_cep: true
    });
  }

  const resumoListaTexto = opcoes.length > 0
    ? opcoes
        .map((op, i) => {
          const prazo = op.prazo_texto ? ` — ${op.prazo_texto}` : "";
          const badgeOnline = op.somente_online ? " (pagamento online)" : "";
          return `${i + 1}. ${op.nome}: ${op.valor_texto}${prazo}${badgeOnline}`;
        })
        .join("\n")
    : "Consulte disponibilidade de entrega ou retirada com nossa equipe.";

  return {
    opcoes,
    freteGratisAtivo,
    freteGratisMinimo,
    subtotalElegivelFrete: subtotalElegivelNum,
    faltaParaFreteGratis,
    elegivelFreteGratis,
    aceitaPagamentoNaEntrega,
    resumoListaTexto
  };
}

function selecionarOpcaoEnvioWebhook(
  opcoes: OpcaoEnvioWebhook[],
  tipoEntrega?: string | null,
  modalidadeTexto?: string | null
): OpcaoEnvioWebhook | null {
  if (!opcoes.length) return null;
  const modNorm = normalizarTextoSimples(String(modalidadeTexto || ""));
  if (modNorm) {
    const porNomeExato = opcoes.find((o) => normalizarTextoSimples(o.nome) === modNorm || o.id === modalidadeTexto);
    if (porNomeExato) return porNomeExato;
    if (/\bretirada|retirar|balcao|loja\b/.test(modNorm)) {
      return opcoes.find((o) => o.tipo === "retirada") || null;
    }
    if (/\buber\b/.test(modNorm)) {
      return opcoes.find((o) => o.codigo === "uber" || normalizarTextoSimples(o.nome).includes("uber")) || null;
    }
    if (/\bcorreio|sedex|pac|melhor\s*envio\b/.test(modNorm)) {
      return opcoes.find((o) => o.codigo === "melhor_envio" || /correio|melhor/.test(normalizarTextoSimples(o.nome))) || null;
    }
    if (/\btransportadora|jadlog\b/.test(modNorm)) {
      return opcoes.find((o) => o.codigo === "transportadora" || normalizarTextoSimples(o.nome).includes("transportadora")) || null;
    }
    if (/\bfrete\s*proprio|motoboy|proprio|local\b/.test(modNorm)) {
      return opcoes.find((o) => o.codigo === "frete_proprio" || o.provedor === "frete_proprio") || null;
    }
    const porParcial = opcoes.find((o) => {
      const n = normalizarTextoSimples(o.nome);
      return n.includes(modNorm) || modNorm.includes(n);
    });
    if (porParcial) return porParcial;
  }

  if (tipoEntrega === "retirada") {
    return opcoes.find((o) => o.tipo === "retirada") || null;
  }
  if (tipoEntrega === "entrega") {
    const entregas = opcoes.filter((o) => o.tipo === "entrega");
    return entregas.length === 1 ? entregas[0] : null;
  }
  return null;
}

function extrairPreferenciasFechamentoTexto(texto?: string | null): {
  tipoEntrega?: "retirada" | "entrega";
  modalidadeEnvio?: string;
  decisaoPagamento?: "pagar_agora" | "acertar_na_loja" | "pagar_na_entrega" | "caderneta" | "fiado";
  formaPagamento?: "pagar_agora" | "acertar_na_loja" | "caderneta" | "fiado" | "pix" | "cartao_credito" | "cartao_debito" | "dinheiro";
  cartaoSemEspecificar?: boolean;
  trocoPara?: number;
  cep?: string;
} {
  const bruto = String(texto || "");
  const norm = normalizarTextoSimples(bruto);
  if (!norm) return {};

  let tipoEntrega: "retirada" | "entrega" | undefined;
  let modalidadeEnvio: string | undefined;
  if (/\b(retirar|retirada|balcao|buscar|pegar na loja|no salao|vou buscar)\b/i.test(norm)) {
    tipoEntrega = "retirada";
    modalidadeEnvio = "retirada";
  } else if (/\buber\b/i.test(norm)) {
    tipoEntrega = "entrega";
    modalidadeEnvio = "uber";
  } else if (/\b(correios|sedex|pac|melhor envio)\b/i.test(norm)) {
    tipoEntrega = "entrega";
    modalidadeEnvio = "melhor_envio";
  } else if (/\b(transportadora|jadlog)\b/i.test(norm)) {
    tipoEntrega = "entrega";
    modalidadeEnvio = "transportadora";
  } else if (/\b(frete proprio|entrega propria|motoboy)\b/i.test(norm)) {
    tipoEntrega = "entrega";
    modalidadeEnvio = "frete_proprio";
  } else if (/\b(entrega|entregar|delivery|em casa|mandar entregar|receber|endereco cadastrado|meu endereco|no meu endereco)\b/i.test(norm)) {
    tipoEntrega = "entrega";
  }

  let decisaoPagamento: "pagar_agora" | "acertar_na_loja" | "pagar_na_entrega" | "caderneta" | "fiado" | undefined;
  if (/\b(pagar agora|pelo link|link de pagamento|mercado pago|online)\b/i.test(norm)) {
    decisaoPagamento = "pagar_agora";
  } else if (/\bcaderneta\b/i.test(norm)) {
    decisaoPagamento = "caderneta";
  } else if (/\bfiado\b/i.test(norm)) {
    decisaoPagamento = "fiado";
  } else if (/\b(acertar na loja|pagar na loja|na retirada)\b/i.test(norm)) {
    decisaoPagamento = "acertar_na_loja";
  } else if (/\b(pagar na entrega|na entrega|ao receber)\b/i.test(norm)) {
    decisaoPagamento = "pagar_na_entrega";
  }

  let formaPagamento: "pagar_agora" | "acertar_na_loja" | "caderneta" | "fiado" | "pix" | "cartao_credito" | "cartao_debito" | "dinheiro" | undefined;
  let cartaoSemEspecificar = false;
  const temCredito = /\bcredito\b/i.test(norm);
  const temDebito = /\bdebito\b/i.test(norm);
  if (/\bcaderneta\b/i.test(norm)) {
    formaPagamento = "caderneta";
  } else if (/\bfiado\b/i.test(norm)) {
    formaPagamento = "fiado";
  } else if (/\bpix\b/i.test(norm)) {
    formaPagamento = "pagar_agora";
  } else if (temCredito && !temDebito) {
    formaPagamento = "cartao_credito";
  } else if (temDebito && !temCredito) {
    formaPagamento = "cartao_debito";
  } else if (decisaoPagamento === "pagar_agora") {
    formaPagamento = "pagar_agora";
  } else if (/\bcartao\b/i.test(norm) || (temCredito && temDebito)) {
    // NUNCA assumir crédito ou débito quando o cliente mencionar apenas "cartão"
    cartaoSemEspecificar = true;
  } else if (/\b(dinheiro|especie)\b/i.test(norm)) {
    formaPagamento = "dinheiro";
  } else if (decisaoPagamento === "acertar_na_loja") {
    formaPagamento = "acertar_na_loja";
  }

  let trocoPara: number | undefined;
  const matchTroco = bruto.match(/troco\s*(?:para|pra)?\s*R?\$?\s*([\d.,]+)/i);
  if (matchTroco && matchTroco[1]) {
    const clean = matchTroco[1].includes(",") && matchTroco[1].includes(".")
      ? matchTroco[1].replace(/\./g, "").replace(",", ".")
      : matchTroco[1].replace(",", ".");
    const num = parseFloat(clean);
    if (Number.isFinite(num) && num > 0) trocoPara = Number(num.toFixed(2));
  }

  let cep: string | undefined;
  const matchCep = bruto.match(/\b(\d{5})[-\s]?(\d{3})\b/);
  if (matchCep) {
    cep = `${matchCep[1]}-${matchCep[2]}`;
  }

  return { tipoEntrega, modalidadeEnvio, decisaoPagamento, formaPagamento, cartaoSemEspecificar, trocoPara, cep };
}

async function confirmarFechamentoPreReservaNoBanco(
  supabaseAdmin: any,
  loja: any,
  telefoneCliente: string,
  clienteIdentificado: ClienteIdentificadoContexto | null,
  sessaoId: string | null,
  urlPublicaSistema?: string | null,
  opcoes?: { args?: any; textoMensagemAtual?: string | null }
): Promise<Record<string, any>> {
  try {
    const agoraIso = new Date().toISOString();
    const telefoneNormalizado = normalizarTelefoneComDdi(telefoneCliente);
    const clienteId = clienteIdentificado?.id || null;

    let pedidoPre: any = null;
    if (sessaoId) {
      const { data } = await supabaseAdmin
        .from("pedidos")
        .select("*")
        .eq("loja_id", loja.id)
        .eq("whatsapp_sessao_id", sessaoId)
        .eq("status", "pre_venda")
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      pedidoPre = data;
    }

    if (!pedidoPre && clienteId) {
      const { data } = await supabaseAdmin
        .from("pedidos")
        .select("*")
        .eq("loja_id", loja.id)
        .eq("cliente_id", clienteId)
        .eq("status", "pre_venda")
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      pedidoPre = data;
    }

    if (!pedidoPre && telefoneNormalizado.length >= 8) {
      const sufixoFone = telefoneNormalizado.slice(-8);
      const { data } = await supabaseAdmin
        .from("pedidos")
        .select("*")
        .eq("loja_id", loja.id)
        .eq("status", "pre_venda")
        .ilike("cliente_telefone_avulso", `%${sufixoFone}%`)
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      pedidoPre = data;
    }

    if (!pedidoPre) {
      return {
        success: false,
        erro: "Não encontrei nenhuma pré-reserva ou pedido em aberto para confirmar agora. Gostaria de escolher os itens ou horários novamente?"
      };
    }

    const [{ data: itensPed }, { data: agsPre }] = await Promise.all([
      supabaseAdmin
        .from("itens_pedido")
        .select("*")
        .eq("loja_id", loja.id)
        .eq("pedido_id", pedidoPre.id),
      supabaseAdmin
        .from("agendamentos_servicos")
        .select(`
          *,
          produto:produtos(nome),
          profissional:usuarios_loja!agendamentos_servicos_profissional_id_fkey(nome_completo)
        `)
        .eq("loja_id", loja.id)
        .eq("pedido_id", pedidoPre.id)
        .eq("status_agendamento", "pre_agendado")
        .order("data_agendamento", { ascending: true })
        .order("hora_inicio", { ascending: true })
    ]);

    const itensList = itensPed || [];
    const agsList = agsPre || [];
    const estavaExpirado = !preReservaEstaVigente(pedidoPre.expira_em);

    // Se o TTL de 5 min já expirou, revalidar se horários e estoque ainda estão livres antes de promover
    if (estavaExpirado) {
      for (const ag of agsList) {
        const minIni = converterHoraParaMinutos(String(ag.hora_inicio || "").slice(0, 5));
        const minFim = converterHoraParaMinutos(String(ag.hora_fim || "").slice(0, 5));
        const { data: conflitos } = await supabaseAdmin
          .from("agendamentos_servicos")
          .select("id, hora_inicio, hora_fim, status_agendamento, expira_em, whatsapp_sessao_id, cliente_whatsapp")
          .eq("loja_id", loja.id)
          .eq("profissional_id", ag.profissional_id)
          .eq("data_agendamento", ag.data_agendamento)
          .in("status_agendamento", ["agendado", "aguardando_alocacao_gerencia", "confirmado", "em_atendimento", "pre_agendado"]);

        const colidiu = (conflitos || []).some((c: any) => {
          if (c.id === ag.id) return false;
          if (!agendamentoBloqueiaHorario(c, sessaoId, telefoneNormalizado)) return false;
          const ci = converterHoraParaMinutos(c.hora_inicio);
          const cf = converterHoraParaMinutos(c.hora_fim);
          return minIni < cf && minFim > ci;
        });

        if (colidiu) {
          const [aY, aM, aD] = String(ag.data_agendamento || "").split("-");
          const dataBr = aY && aM && aD ? `${aD}/${aM}/${aY}` : ag.data_agendamento;
          const servN = ag.produto?.nome || "o serviço";
          const profN = ag.profissional?.nome_completo || "a profissional";
          return {
            success: false,
            expirado_e_indisponivel: true,
            erro: `Como passaram mais de 5 minutos, o horário das ${formatarHoraBrTexto(String(ag.hora_inicio || "").slice(0, 5))} em ${dataBr} para ${servN} com ${profN} acabou de ser reservado por outro cliente. Posso verificar o próximo horário disponível para você?`
          };
        }
      }

      const itensFisicosExp = itensList.filter((it: any) => it.tipo_item !== "servico" && it.produto_id);
      if (itensFisicosExp.length > 0) {
        const reservadoOutros = await obterMapaEstoqueReservadoOutrasSessoes(supabaseAdmin, loja.id, sessaoId);
        const prodIdsFis = itensFisicosExp.map((it: any) => it.produto_id);
        const { data: prodsDb } = await supabaseAdmin
          .from("produtos")
          .select("id, nome, quantidade_estoque")
          .eq("loja_id", loja.id)
          .in("id", prodIdsFis);
        const mapaProds = new Map<string, any>((prodsDb || []).map((p: any) => [p.id, p]));

        for (const it of itensFisicosExp) {
          const p = mapaProds.get(it.produto_id);
          if (!p || p.quantidade_estoque === null) continue;
          const livre = Math.max(0, Number(p.quantidade_estoque || 0) - (reservadoOutros.get(p.id) || 0));
          if (Number(it.quantidade || 1) > livre) {
            return {
              success: false,
              expirado_e_indisponivel: true,
              erro: `Como a pré-reserva expirou após 5 minutos, o estoque disponível de "${p.nome}" agora é de ${livre} unidade(s). Deseja ajustar a quantidade?`
            };
          }
        }
      }
    }

    const temAgendamentos = agsList.length > 0;
    const itensFisicosCheck = itensList.filter((it: any) => it.tipo_item !== "servico" && it.produto_id);
    const temProdutosFisicos = itensFisicosCheck.length > 0;
    const appBaseUrlCheckout = obterAppBaseUrl(urlPublicaSistema);
    const linkPagamentoDireto = `${obterLinkCatalogoLoja(loja, urlPublicaSistema)}?pagar_pedido=${pedidoPre.id}`;

    let metadadosPedidoAtual = { ...(pedidoPre.metadados || {}) };
    let modalidadeEnvioResumo = String(metadadosPedidoAtual.modalidade_envio || "").trim();
    let tipoEntregaFinalResumo: "retirada" | "entrega" = metadadosPedidoAtual.tipo_entrega === "entrega" ? "entrega" : "retirada";
    let opcaoEnvioFinal: OpcaoEnvioWebhook | null = null;
    let fluxoPagamentoInstrucao = "";

    if (temProdutosFisicos) {
      // [PEIXINHO 1] Em pedidos híbridos, soma apenas produtos + serviços em domicílio (modalidade_local === 'externo'),
      // ignorando serviços prestados na loja (modalidade_local === 'loja' ou padrão presencial).
      const baseFreteGratis = calcularSubtotalElegivelFreteGratis(itensList, agsList);
      const opcoesInfo = await listarOpcoesEnvioLojaWebhook(
        supabaseAdmin,
        loja,
        null,
        null,
        baseFreteGratis.subtotalElegivel
      );
      const avisoFreteGratisBase =
        opcoesInfo.elegivelFreteGratis
          ? `\nDestaque claramente que o subtotal elegível (R$ ${formatarMoedaBr(baseFreteGratis.subtotalElegivel)}${baseFreteGratis.subtotalServicosLoja > 0 ? ", sem contar serviços na loja" : ""}) atingiu o mínimo de R$ ${formatarMoedaBr(opcoesInfo.freteGratisMinimo)} e tem **Frete Grátis** nas opções locais elegíveis!`
          : opcoesInfo.freteGratisAtivo && opcoesInfo.freteGratisMinimo > 0
            ? `\n**NÃO ofereça Frete Grátis** (o subtotal elegível é R$ ${formatarMoedaBr(baseFreteGratis.subtotalElegivel)}${baseFreteGratis.subtotalServicosLoja > 0 ? " — serviços prestados na loja NÃO entram no cálculo de frete grátis" : ""}). Informe que faltam **R$ ${formatarMoedaBr(opcoesInfo.faltaParaFreteGratis)}** em produtos${baseFreteGratis.subtotalServicosDomicilio > 0 ? " ou serviços em domicílio" : ""} para atingir o Frete Grátis (mínimo R$ ${formatarMoedaBr(opcoesInfo.freteGratisMinimo)}), ou ofereça o frete normal / retirada na loja.`
            : "";
      const prefsTexto = extrairPreferenciasFechamentoTexto(opcoes?.textoMensagemAtual);

      const tipoEntregaArg = opcoes?.args?.tipo_entrega as ("entrega" | "retirada" | undefined);
      const modalidadeArg = String(opcoes?.args?.modalidade_envio || "").trim();
      const cepArg = String(opcoes?.args?.cep_entrega || prefsTexto.cep || "").trim();
      const enderecoArg = String(opcoes?.args?.endereco_entrega_texto || "").trim();
      const formaPgtoArg = opcoes?.args?.forma_pagamento as
        | ("pagar_agora" | "acertar_na_loja" | "caderneta" | "fiado" | "pix" | "cartao_credito" | "cartao_debito" | "dinheiro" | undefined);
      const trocoArg = opcoes?.args?.troco_para ? Number(opcoes.args.troco_para) : prefsTexto.trocoPara;

      const modalidadeEfetivaTexto = modalidadeArg || prefsTexto.modalidadeEnvio || String(metadadosPedidoAtual.modalidade_envio || "").trim();
      const tipoEntregaInformado =
        tipoEntregaArg ||
        prefsTexto.tipoEntrega ||
        (metadadosPedidoAtual.entrega_confirmada ? metadadosPedidoAtual.tipo_entrega : undefined);

      // ETAPA 1A: Perguntar primeiro se prefere Retirada na loja ou Entrega / Frete
      const temOpcaoRetirada = opcoesInfo.opcoes.some((o) => o.tipo === "retirada");
      const opcoesSomenteEntrega = opcoesInfo.opcoes.filter((o) => o.tipo === "entrega");
      if (!tipoEntregaInformado && !modalidadeEfetivaTexto) {
        const resumoTipos = [
          temOpcaoRetirada ? "1. *Retirada na loja* (Grátis)" : null,
          opcoesSomenteEntrega.length > 0 ? `${temOpcaoRetirada ? "2." : "1."} *Entrega / Frete*` : null
        ].filter(Boolean).join("\n");

        return {
          success: true,
          confirmado: false,
          precisa_escolher_recebimento: true,
          etapa: "escolha_recebimento",
          opcoes_envio: opcoesInfo.opcoes,
          frete_gratis_ativo: opcoesInfo.freteGratisAtivo,
          frete_gratis_valor_minimo: opcoesInfo.freteGratisMinimo,
          subtotal_elegivel_frete_gratis: baseFreteGratis.subtotalElegivel,
          falta_para_frete_gratis: opcoesInfo.faltaParaFreteGratis,
          elegivel_frete_gratis: opcoesInfo.elegivelFreteGratis,
          instrucao_resposta:
            `Etapa 1 — Pergunte primeiro como o cliente prefere receber o pedido:\n${resumoTipos}\n` +
            avisoFreteGratisBase +
            `\nNÃO pergunte forma de pagamento ainda e NÃO assuma Uber Direct.`
        };
      }

      // ETAPA 1B: Se escolheu Entrega / Frete, confirmar endereço/CEP antes de listar/calcular
      const enderecoAtualPedido = String(pedidoPre.endereco_entrega || "").trim();
      const temEnderecoValido = Boolean(
        enderecoArg ||
        cepArg ||
        (enderecoAtualPedido &&
          enderecoAtualPedido !== "Retirada no balcão da loja" &&
          enderecoAtualPedido !== "Endereço a confirmar com o cliente") ||
        clienteIdentificado?.enderecoPrincipal
      );
      if (tipoEntregaInformado === "entrega" && !temEnderecoValido) {
        return {
          success: true,
          confirmado: false,
          precisa_endereco_entrega: true,
          etapa: "endereco_cep",
          instrucao_resposta:
            "Perfeito! Como você escolheu *Entrega / Frete*, confirme por favor o **endereço completo e o CEP** para eu listar as opções de entrega disponíveis e o frete."
        };
      }

      opcaoEnvioFinal = selecionarOpcaoEnvioWebhook(
        opcoesInfo.opcoes,
        tipoEntregaInformado || null,
        modalidadeEfetivaTexto || null
      );

      // ETAPA 1C: Se ainda não escolheu a opção específica de entrega ativa da loja, lista apenas as compatíveis/ativas
      if (!opcaoEnvioFinal) {
        const listaEntregaAtiva = opcoesSomenteEntrega.length > 0
          ? opcoesSomenteEntrega
              .map((op, i) => {
                const prazo = op.prazo_texto ? ` — ${op.prazo_texto}` : "";
                const tagOnline = op.somente_online ? " (pagamento online)" : "";
                return `${i + 1}. ${op.nome}: ${op.valor_texto}${prazo}${tagOnline}`;
              })
              .join("\n")
          : opcoesInfo.resumoListaTexto;

        return {
          success: true,
          confirmado: false,
          precisa_escolher_envio: true,
          etapa: "escolha_modalidade_frete",
          opcoes_envio: opcoesSomenteEntrega.length > 0 ? opcoesSomenteEntrega : opcoesInfo.opcoes,
          frete_gratis_ativo: opcoesInfo.freteGratisAtivo,
          frete_gratis_valor_minimo: opcoesInfo.freteGratisMinimo,
          subtotal_elegivel_frete_gratis: baseFreteGratis.subtotalElegivel,
          falta_para_frete_gratis: opcoesInfo.faltaParaFreteGratis,
          elegivel_frete_gratis: opcoesInfo.elegivelFreteGratis,
          instrucao_resposta:
            `Apresente APENAS as opções de entrega ativas nesta loja e peça para o cliente escolher uma:\n${listaEntregaAtiva}` +
            avisoFreteGratisBase +
            "\nNÃO assuma nenhuma modalidade antes da escolha do cliente e NÃO pergunte forma de pagamento ainda."
        };
      }

      tipoEntregaFinalResumo = opcaoEnvioFinal.tipo;
      modalidadeEnvioResumo = opcaoEnvioFinal.nome;

      // Recalcular frete com base na modalidade real escolhida
      const subtotalAtual = Number(pedidoPre.subtotal || 0);
      const taxaDomAtual = Number(pedidoPre.valor_taxa_domicilio || 0);
      let valorFreteNovo = 0;
      if (tipoEntregaFinalResumo === "entrega") {
        if (opcoesInfo.elegivelFreteGratis && !opcaoEnvioFinal.somente_online) {
          valorFreteNovo = 0;
        } else if (typeof opcaoEnvioFinal.valor_frete === "number") {
          valorFreteNovo = opcaoEnvioFinal.valor_frete;
        } else {
          valorFreteNovo = Number(pedidoPre.valor_frete || 0);
        }
      }
      const totalRecalc = Number((subtotalAtual + valorFreteNovo + taxaDomAtual).toFixed(2));
      const enderecoFinalTexto =
        tipoEntregaFinalResumo === "retirada"
          ? "Retirada no balcão da loja"
          : [
              enderecoArg ||
                (enderecoAtualPedido && enderecoAtualPedido !== "Retirada no balcão da loja"
                  ? enderecoAtualPedido
                  : clienteIdentificado?.enderecoPrincipal || "Endereço informado no WhatsApp"),
              cepArg && !String(enderecoArg || enderecoAtualPedido).includes(cepArg) ? `CEP: ${cepArg}` : null
            ]
              .filter(Boolean)
              .join(" - ");

      // Persistir modalidade e valor do frete em public.pedido_entregas (CHECK: uber | melhor_envio | retirada_loja | frete_proprio)
      const provedorTabelaEntrega: "retirada_loja" | "frete_proprio" | "uber" | "melhor_envio" =
        opcaoEnvioFinal.provedor === "retirada_loja"
          ? "retirada_loja"
          : opcaoEnvioFinal.provedor === "uber"
            ? "uber"
            : opcaoEnvioFinal.provedor === "melhor_envio"
              ? "melhor_envio"
              : "frete_proprio";

      const extrairCamposEnderecoEntrega = () => {
        const estr = (pedidoPre.metadados?.endereco_entrega_estruturado || null) as Record<string, any> | null;
        const cliEnd = clienteIdentificado?.enderecoCampos || null;
        const usarCliEnd = Boolean(cliEnd && (!enderecoArg || enderecoArg === clienteIdentificado?.enderecoPrincipal));

        let cep = String(cepArg || estr?.cep || (usarCliEnd ? cliEnd?.endereco_cep : "") || "").trim();
        let logradouro = String(estr?.logradouro || (usarCliEnd ? cliEnd?.endereco_logradouro : "") || "").trim();
        let numero = String(estr?.numero || (usarCliEnd ? cliEnd?.endereco_numero : "") || "").trim();
        let complemento = String(estr?.complemento || (usarCliEnd ? cliEnd?.endereco_complemento : "") || "").trim();
        let bairro = String(estr?.bairro || (usarCliEnd ? cliEnd?.endereco_bairro : "") || "").trim();
        let cidade = String(estr?.cidade || (usarCliEnd ? cliEnd?.endereco_cidade : "") || "").trim();
        let uf = String(estr?.uf || (usarCliEnd ? cliEnd?.endereco_estado : "") || "").trim().toUpperCase();

        // Parser resiliente para endereços em texto livre (ex.: "Rua X, 123 - Bairro: Centro - Recife/PE - CEP: 50000-000")
        const textoBase = String(enderecoFinalTexto || "").trim();
        if (textoBase && (!logradouro || !bairro || !cidade || !uf || !numero || !cep)) {
          let restante = textoBase;

          const mCep = restante.match(/(?:CEP\s*[:\-]?\s*)?(\d{5}[-\s]?\d{3})/i);
          if (mCep) {
            if (!cep) {
              const digs = mCep[1].replace(/\D/g, "");
              cep = `${digs.slice(0, 5)}-${digs.slice(5, 8)}`;
            }
            restante = restante.replace(mCep[0], " ").trim();
          }

          const mRef = restante.match(/(?:\s*[-,]\s*)?Ponto de Ref\s*:\s*[^-,]+/i);
          if (mRef) restante = restante.replace(mRef[0], " ").trim();

          const mCompl = restante.match(/Compl(?:emento)?\s*[:\-]?\s*([^-–—,/]+)/i);
          if (mCompl) {
            if (!complemento) complemento = mCompl[1].trim();
            restante = restante.replace(mCompl[0], " ").trim();
          }

          const mBairro = restante.match(/Bairro\s*[:\-]?\s*([^-–—,/]+)/i);
          if (mBairro) {
            if (!bairro) bairro = mBairro[1].trim();
            restante = restante.replace(mBairro[0], " ").trim();
          }

          const mCidadeUf = restante.match(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.]{1,60})\s*[\/\-]\s*([A-Z]{2})(?:\b|$)/);
          if (mCidadeUf) {
            if (!cidade) cidade = mCidadeUf[1].replace(/^[-–—,\s]+|[-–—,\s]+$/g, "").trim();
            if (!uf) uf = mCidadeUf[2].toUpperCase();
            restante = restante.replace(mCidadeUf[0], " ").trim();
          }

          const segmentos = restante
            .split(/\s+[-–—]\s+/)
            .map((s) => s.replace(/^[,;\s]+|[,;\s]+$/g, "").trim())
            .filter(Boolean);

          const segPrincipal = segmentos[0] || "";
          if (segPrincipal) {
            const mLogNum = segPrincipal.match(/^(.+?),\s*(?:n[º°o.]*\s*)?(\d+[A-Za-z0-9\-\/]*|S\/N)\b(?:\s*,\s*(.*))?$/i);
            if (mLogNum) {
              if (!logradouro) logradouro = mLogNum[1].trim();
              if (!numero) numero = mLogNum[2].trim();
              const sobra = (mLogNum[3] || "").trim();
              if (sobra && !bairro) bairro = sobra;
            } else {
              const partesVirg = segPrincipal.split(",").map((s) => s.trim()).filter(Boolean);
              if (!logradouro && partesVirg[0]) logradouro = partesVirg[0];
              if (!numero && partesVirg[1] && /^(\d+|S\/N)$/i.test(partesVirg[1])) {
                numero = partesVirg[1];
                if (!bairro && partesVirg[2]) bairro = partesVirg[2];
              } else if (!bairro && partesVirg[1]) {
                bairro = partesVirg[1];
              }
            }
          }

          if (!bairro && segmentos.length >= 2) {
            bairro = segmentos[1];
          }
          if (!cidade && segmentos.length >= 3) {
            cidade = segmentos[2];
          }
        }

        // Fallback final com cidade/UF do cadastro do cliente apenas se continuar vazio
        if (!cidade && cliEnd?.endereco_cidade) cidade = String(cliEnd.endereco_cidade).trim();
        if (!uf && cliEnd?.endereco_estado) uf = String(cliEnd.endereco_estado).trim().toUpperCase();

        return {
          destino_cep: cep ? cep.slice(0, 9) : null,
          destino_logradouro: logradouro ? logradouro.slice(0, 255) : (textoBase ? textoBase.slice(0, 255) : null),
          destino_numero: numero ? numero.slice(0, 20) : null,
          destino_complemento: complemento ? complemento.slice(0, 100) : null,
          destino_bairro: bairro ? bairro.slice(0, 100) : null,
          destino_cidade: cidade ? cidade.slice(0, 100) : null,
          destino_uf: /^[A-Z]{2}$/.test(uf) ? uf : null,
        };
      };

      const camposDestinoEntrega =
        tipoEntregaFinalResumo === "entrega"
          ? extrairCamposEnderecoEntrega()
          : {
              destino_cep: null,
              destino_logradouro: null,
              destino_numero: null,
              destino_complemento: null,
              destino_bairro: null,
              destino_cidade: null,
              destino_uf: null,
            };

      try {
        const { error: errPedEntrega } = await supabaseAdmin
          .from("pedido_entregas")
          .upsert(
            {
              pedido_id: pedidoPre.id,
              tipo_atendimento: tipoEntregaFinalResumo,
              ...camposDestinoEntrega,
              provedor: provedorTabelaEntrega,
              transportadora_nome: opcaoEnvioFinal.nome.slice(0, 100),
              servico_codigo: opcaoEnvioFinal.codigo.slice(0, 100),
              valor_frete: valorFreteNovo,
              prazo_estimado_texto: opcaoEnvioFinal.prazo_texto ? opcaoEnvioFinal.prazo_texto.slice(0, 100) : null,
              status_envio: "pendente",
              atualizado_em: agoraIso
            },
            { onConflict: "pedido_id" }
          );

        if (errPedEntrega) {
          await registrarErroSistemaWebhook(supabaseAdmin, {
            lojaId: loja.id,
            nivel: "WARN",
            contexto: "salvar_pedido_entregas_whatsapp",
            codigoErro: errPedEntrega.code || "PEDIDO_ENTREGAS_ERROR",
            mensagem: `code=${errPedEntrega.code || "n/a"} msg=${errPedEntrega.message || "n/a"} details=${errPedEntrega.details || "n/a"} | pedido_id=${pedidoPre.id}`,
            telefone: telefoneCliente
          });
        }
      } catch (errPeExc: any) {
        await registrarErroSistemaWebhook(supabaseAdmin, {
          lojaId: loja.id,
          nivel: "WARN",
          contexto: "salvar_pedido_entregas_whatsapp",
          codigoErro: "PEDIDO_ENTREGAS_EXC",
          mensagem: String(errPeExc?.message || errPeExc),
          telefone: telefoneCliente
        });
      }

      // ETAPA 2: Direcionamento de Pagamento (sem processar gateway no WhatsApp)
      const cadernetaElegivel =
        loja?.caderneta_ativa === true && clienteIdentificado?.possuiCadernetaAtiva === true;
      const fiadoElegivel = clienteIdentificado?.possuiFiadoAtivo === true;
      const pagamentoEntregaElegivel =
        tipoEntregaFinalResumo === "entrega" &&
        !opcaoEnvioFinal.somente_online &&
        opcoesInfo.aceitaPagamentoNaEntrega === true;

      const formaPgtoBruta = formaPgtoArg || prefsTexto.formaPagamento;
      const formaPgtoInformada =
        formaPgtoBruta === "caderneta" && !cadernetaElegivel
          ? undefined
          : formaPgtoBruta === "fiado" && !fiadoElegivel
            ? undefined
            : (formaPgtoBruta === "cartao_credito" || formaPgtoBruta === "cartao_debito" || formaPgtoBruta === "dinheiro") &&
              tipoEntregaFinalResumo === "entrega" &&
              !pagamentoEntregaElegivel
              ? undefined
              : formaPgtoBruta;

      const ehEntregaSomenteOnline =
        tipoEntregaFinalResumo === "entrega" &&
        !cadernetaElegivel &&
        !fiadoElegivel &&
        !pagamentoEntregaElegivel;

      const freteLabel =
        tipoEntregaFinalResumo === "retirada"
          ? "Grátis (Retirada)"
          : valorFreteNovo === 0
            ? (opcoesInfo.elegivelFreteGratis ? "Grátis (Frete Grátis)" : "A calcular / Grátis")
            : `R$ ${formatarMoedaBr(valorFreteNovo)}`;

      // Sempre grava modalidade e frete em public.pedidos imediatamente após Etapa 1
      metadadosPedidoAtual = {
        ...metadadosPedidoAtual,
        tipo_entrega: tipoEntregaFinalResumo,
        modalidade_envio: modalidadeEnvioResumo,
        entrega_confirmada: true
      };
      const basePatchEntrega: Record<string, any> = {
        forma_entrega_id: opcaoEnvioFinal.forma_entrega_id,
        nome_transportadora: tipoEntregaFinalResumo === "entrega" ? opcaoEnvioFinal.nome : null,
        tipo_operacao: tipoEntregaFinalResumo,
        valor_frete: valorFreteNovo,
        valor_total: totalRecalc,
        saldo_devedor: totalRecalc,
        endereco_entrega: enderecoFinalTexto,
        atualizado_em: agoraIso,
        metadados: metadadosPedidoAtual
      };

      const cartaoAmbiguoBloqueiaFechamento =
        Boolean(prefsTexto.cartaoSemEspecificar) &&
        prefsTexto.decisaoPagamento !== "pagar_agora" &&
        (!formaPgtoArg ||
          formaPgtoArg === "cartao_credito" ||
          formaPgtoArg === "cartao_debito" ||
          formaPgtoArg === "acertar_na_loja") &&
        ((tipoEntregaFinalResumo === "entrega" && pagamentoEntregaElegivel) ||
          tipoEntregaFinalResumo === "retirada");

      if (cartaoAmbiguoBloqueiaFechamento) {
        await supabaseAdmin
          .from("pedidos")
          .update({ ...basePatchEntrega, expira_em: calcularExpiraEm5MinIso() })
          .eq("id", pedidoPre.id)
          .eq("loja_id", loja.id);

        const perguntaCartao =
          tipoEntregaFinalResumo === "entrega"
            ? "Perfeito! Será cartão de crédito ou de débito para levarmos a maquininha na entrega?"
            : "Perfeito! Será cartão de crédito ou de débito?";

        return {
          success: true,
          confirmado: false,
          precisa_decisao_pagamento: true,
          precisa_especificar_cartao: true,
          etapa: "especificar_tipo_cartao",
          modalidade_envio: modalidadeEnvioResumo,
          valor_frete: valorFreteNovo,
          valor_total: totalRecalc,
          link_pagamento: linkPagamentoDireto,
          pergunta_cliente: perguntaCartao,
          instrucao_resposta:
            `NÃO finalize o pedido ainda e NÃO assuma cartão de crédito nem de débito. ` +
            `Pergunte exatamente de forma direta: "${perguntaCartao}"`
        };
      }

      // [PEIXINHO 2] Em pedidos híbridos, não fecha/confirma antes de o cliente definir o pagamento
      const ehPedidoHibridoPre = temAgendamentos && temProdutosFisicos;
      if (ehPedidoHibridoPre && ehEntregaSomenteOnline && !formaPgtoInformada) {
        await supabaseAdmin
          .from("pedidos")
          .update({ ...basePatchEntrega, expira_em: calcularExpiraEm5MinIso() })
          .eq("id", pedidoPre.id)
          .eq("loja_id", loja.id);

        const opcoesHibridoOnline: string[] = [
          `*Pagamento Online* (Mercado Pago / Pix) — pelo link: ${linkPagamentoDireto}`
        ];
        if (opcoesInfo.opcoes.some((o) => o.tipo === "retirada")) {
          opcoesHibridoOnline.push("*Retirar e acertar na loja* (se preferir trocar de entrega para retirada)");
        }
        const listaHibridoOnline = opcoesHibridoOnline.map((t, i) => `${i + 1}. ${t}`).join("\n");

        return {
          success: true,
          confirmado: false,
          precisa_decisao_pagamento: true,
          etapa: "direcionamento_pagamento",
          aceita_pagamento_na_entrega: false,
          modalidade_envio: modalidadeEnvioResumo,
          valor_frete: valorFreteNovo,
          valor_total: totalRecalc,
          link_pagamento: linkPagamentoDireto,
          instrucao_resposta:
            `Modalidade salva: *${modalidadeEnvioResumo}* (${freteLabel}). **NÃO confirme nem finalize o pedido ainda!** ` +
            `Informe que o pagamento na entrega não está habilitado para esta modalidade e pergunte como o cliente prefere pagar:\n${listaHibridoOnline}\n` +
            `NÃO processe Mercado Pago nem Pix dentro da conversa.`
        };
      }

      if (tipoEntregaFinalResumo === "retirada" && !formaPgtoInformada) {
        await supabaseAdmin
          .from("pedidos")
          .update({ ...basePatchEntrega, expira_em: calcularExpiraEm5MinIso() })
          .eq("id", pedidoPre.id)
          .eq("loja_id", loja.id);

        const opcoesPgtoRetirada: string[] = [
          `*Pagar agora online* (Mercado Pago / Pix) — pelo link: ${linkPagamentoDireto}`
        ];
        if (cadernetaElegivel) opcoesPgtoRetirada.push("*Caderneta*");
        if (fiadoElegivel) opcoesPgtoRetirada.push("*Fiado*");
        opcoesPgtoRetirada.push(
          "*Acertar na loja* (informe se será *Cartão de Crédito*, *Cartão de Débito*, *Dinheiro* ou *Pix* — sempre diferenciando crédito e débito)"
        );
        const listaPgtoRetirada = opcoesPgtoRetirada.map((t, i) => `${i + 1}. ${t}`).join("\n");

        return {
          success: true,
          confirmado: false,
          precisa_decisao_pagamento: true,
          etapa: "direcionamento_pagamento",
          caderneta_elegivel: cadernetaElegivel,
          fiado_elegivel: fiadoElegivel,
          modalidade_envio: modalidadeEnvioResumo,
          valor_frete: 0,
          valor_total: totalRecalc,
          link_pagamento: linkPagamentoDireto,
          instrucao_resposta:
            `Modalidade salva: *${modalidadeEnvioResumo}* (${freteLabel}). **NÃO confirme nem finalize o pedido ainda!** ` +
            `Agora pergunte de forma clara a forma de pagamento desejada:\n${listaPgtoRetirada}\n` +
            `Se o cliente responder apenas "cartão", pergunte se é crédito ou débito. NÃO tente processar Pix nem cartão dentro da conversa.`
        };
      }

      if (tipoEntregaFinalResumo === "entrega" && !ehEntregaSomenteOnline && !formaPgtoInformada) {
        await supabaseAdmin
          .from("pedidos")
          .update({ ...basePatchEntrega, expira_em: calcularExpiraEm5MinIso() })
          .eq("id", pedidoPre.id)
          .eq("loja_id", loja.id);

        const opcoesPgtoEntrega: string[] = [
          `*Pagamento Online* — pelo link: ${linkPagamentoDireto}`
        ];
        if (cadernetaElegivel) {
          opcoesPgtoEntrega.push("*Caderneta*");
        }
        if (fiadoElegivel) {
          opcoesPgtoEntrega.push("*Fiado*");
        }
        if (pagamentoEntregaElegivel) {
          opcoesPgtoEntrega.push(
            "*Pagar na entrega* (informe se será *Cartão de Crédito*, *Cartão de Débito* ou *Dinheiro* — se for dinheiro, avise se precisa de troco e para quanto)"
          );
        }
        const listaPgtoFmt = opcoesPgtoEntrega.map((t, i) => `${i + 1}. ${t}`).join("\n");

        return {
          success: true,
          confirmado: false,
          precisa_decisao_pagamento: true,
          etapa: "direcionamento_pagamento",
          caderneta_elegivel: cadernetaElegivel,
          fiado_elegivel: fiadoElegivel,
          aceita_pagamento_na_entrega: pagamentoEntregaElegivel,
          modalidade_envio: modalidadeEnvioResumo,
          valor_frete: valorFreteNovo,
          valor_total: totalRecalc,
          link_pagamento: linkPagamentoDireto,
          instrucao_resposta:
            `Modalidade salva: *${modalidadeEnvioResumo}* (${freteLabel}). Agora ofereça APENAS estas opções de pagamento:\n${listaPgtoFmt}\nNÃO processe Mercado Pago nem Pix dentro da conversa.`
        };
      }

      const formaPgtoSalvar = ehEntregaSomenteOnline || formaPgtoInformada === "pagar_agora" || formaPgtoInformada === "pix"
        ? "mercado_pago"
        : formaPgtoInformada || "a_definir";

      const trocoFinal =
        formaPgtoSalvar === "dinheiro" && trocoArg && trocoArg > 0 ? Number(trocoArg.toFixed(2)) : null;

      metadadosPedidoAtual = {
        ...metadadosPedidoAtual,
        pagamento_confirmado: !ehEntregaSomenteOnline && formaPgtoSalvar !== "mercado_pago",
        decisao_pagamento: ehEntregaSomenteOnline || formaPgtoSalvar === "mercado_pago"
          ? "pagar_agora"
          : formaPgtoSalvar === "caderneta"
            ? "caderneta"
            : formaPgtoSalvar === "fiado"
              ? "fiado"
              : tipoEntregaFinalResumo === "retirada"
                ? "acertar_na_loja"
                : "pagar_na_entrega"
      };

      const obsEntrega =
        formaPgtoSalvar === "dinheiro" && trocoFinal !== null
          ? `Pré-pedido via WhatsApp (Rubi IA) | Troco para R$ ${formatarMoedaBr(trocoFinal)}`
          : pedidoPre.observacoes || "Pré-pedido via WhatsApp (Rubi IA)";

      const patchParcial: Record<string, any> = {
        ...basePatchEntrega,
        forma_pagamento_catalogo: formaPgtoSalvar,
        troco_para: trocoFinal,
        observacoes: obsEntrega,
        metadados: metadadosPedidoAtual
      };

      await supabaseAdmin
        .from("pedidos")
        .update(patchParcial)
        .eq("id", pedidoPre.id)
        .eq("loja_id", loja.id);

      pedidoPre = { ...pedidoPre, ...patchParcial };

      if (ehEntregaSomenteOnline || formaPgtoSalvar === "mercado_pago") {
        fluxoPagamentoInstrucao =
          `Informe exatamente: *Pré-pedido recebido / Aguardando pagamento*. Modalidade: *${modalidadeEnvioResumo}* (${freteLabel}). ` +
          `Envie exatamente esta orientação com o link direto: "Clique no link abaixo para efetuar o pagamento. Assim que o pagamento for confirmado, enviaremos seu pedido." ${linkPagamentoDireto}`;
      } else if (formaPgtoSalvar === "caderneta") {
        fluxoPagamentoInstrucao = `Informe exatamente: *Pré-pedido recebido / Aguardando pagamento*. Modalidade: *${modalidadeEnvioResumo}* (${freteLabel}). Forma escolhida: *Caderneta*.`;
      } else if (formaPgtoSalvar === "fiado") {
        fluxoPagamentoInstrucao = `Informe exatamente: *Pré-pedido recebido / Aguardando pagamento*. Modalidade: *${modalidadeEnvioResumo}* (${freteLabel}). Forma escolhida: *Fiado*.`;
      } else if (tipoEntregaFinalResumo === "retirada") {
        fluxoPagamentoInstrucao = `Informe exatamente: *Pedido confirmado • Pagamento na retirada*. Modalidade: *${modalidadeEnvioResumo}* (${freteLabel}). Pagamento: *Acertar na loja*. O pagamento será realizado no ato da retirada (se preferir pagar online agora, segue o link opcional: ${linkPagamentoDireto}).`;
      } else if (formaPgtoSalvar === "dinheiro" && trocoFinal === null) {
        fluxoPagamentoInstrucao = `Informe exatamente: *Pedido confirmado • Pagamento na entrega*. Modalidade: *${modalidadeEnvioResumo}* (${freteLabel}). Pagamento na entrega em *Dinheiro*. O pagamento será realizado no ato da entrega. Pergunte se o cliente precisa de troco e para qual valor.`;
      } else {
        const descPgto =
          formaPgtoSalvar === "cartao_credito"
            ? "Cartão de Crédito"
            : formaPgtoSalvar === "cartao_debito"
              ? "Cartão de Débito"
              : formaPgtoSalvar === "dinheiro"
                ? `Dinheiro${trocoFinal !== null ? ` (troco para R$ ${formatarMoedaBr(trocoFinal)})` : ""}`
                : formaPgtoSalvar === "a_definir"
                  ? "no ato da entrega"
                  : formaPgtoSalvar;
        fluxoPagamentoInstrucao = `Informe exatamente: *Pedido confirmado • Pagamento na entrega*. Modalidade: *${modalidadeEnvioResumo}* (${freteLabel}). Pagamento na entrega via *${descPgto}*. O pagamento será realizado no ato da entrega.`;
      }
    }

    const statusFinalPedido = "pendente";
    const temProdutoConfirmacao = itensList.some((it: any) => it.tipo_item !== "servico");
    const temServicoConfirmacao = temAgendamentos || itensList.some((it: any) => it.tipo_item === "servico");
    const ehPedidoHibridoConfirmacao = temProdutoConfirmacao && temServicoConfirmacao;

    // 1. Promover pedido de 'pre_venda' para 'pendente' (permite edição na retaguarda) e limpar expira_em
    const { error: errPromPed } = await supabaseAdmin
      .from("pedidos")
      .update({
        status: statusFinalPedido,
        expira_em: null,
        ...(ehPedidoHibridoConfirmacao ? { levar_produto_no_atendimento: true } : {}),
        metadados: metadadosPedidoAtual,
        observacoes: temAgendamentos
          ? "Agendado via WhatsApp (Rubi IA)"
          : (pedidoPre.observacoes || "Pedido confirmado via WhatsApp (Rubi IA)"),
        atualizado_em: agoraIso
      })
      .eq("id", pedidoPre.id)
      .eq("loja_id", loja.id);

    if (errPromPed) {
      await registrarErroSistemaWebhook(supabaseAdmin, {
        lojaId: loja.id,
        nivel: "ERROR",
        contexto: "confirmar_fechamento_pedido",
        codigoErro: errPromPed.code || "DB_UPDATE_PEDIDO_ERROR",
        mensagem: `Erro ao promover Pedido #${pedidoPre.numero_pedido}: ${errPromPed.message}`,
        telefone: telefoneCliente
      });
      return { success: false, erro: "Falha ao confirmar o pedido no banco de dados." };
    }

    // 2. Promover pré-agendamentos de 'pre_agendado' para 'confirmado' e limpar expira_em
    if (temAgendamentos) {
      const { error: errPromAg } = await supabaseAdmin
        .from("agendamentos_servicos")
        .update({
          status_agendamento: "confirmado",
          expira_em: null
        })
        .eq("loja_id", loja.id)
        .eq("pedido_id", pedidoPre.id)
        .eq("status_agendamento", "pre_agendado");

      if (errPromAg) {
        await registrarErroSistemaWebhook(supabaseAdmin, {
          lojaId: loja.id,
          nivel: "ERROR",
          contexto: "confirmar_fechamento_agendamento",
          codigoErro: errPromAg.code || "DB_UPDATE_AGENDAMENTO_ERROR",
          mensagem: `Erro ao confirmar agendamentos do Pedido #${pedidoPre.numero_pedido}: ${errPromAg.message}`,
          telefone: telefoneCliente
        });
        return { success: false, erro: "Falha ao confirmar os horários na agenda." };
      }
    }

    // 3. Baixa idempotente de estoque apenas para status que demandam consumo fisico (alinhado ao EstoquePedidoService)
    const STATUS_QUE_BAIXAM_ESTOQUE_PEDIDO = new Set([
      "confirmado",
      "em_separacao",
      "em_expedicao",
      "aguardando_envio",
      "enviado",
      "pronto_para_retirar",
      "entregue",
      "concluido"
    ]);
    const itensFisicos = itensList.filter((it: any) => it.tipo_item !== "servico" && it.produto_id);
    if (itensFisicos.length > 0 && !pedidoPre.estoque_baixado && STATUS_QUE_BAIXAM_ESTOQUE_PEDIDO.has(statusFinalPedido)) {
      // Trava atômica (claim) para impedir baixa duplicada em chamadas concorrentes
      const { data: claimEstoque, error: errClaimEstoque } = await supabaseAdmin
        .from("pedidos")
        .update({ estoque_baixado: true, atualizado_em: agoraIso })
        .eq("id", pedidoPre.id)
        .eq("loja_id", loja.id)
        .not("estoque_baixado", "is", true)
        .select("id");

      if (errClaimEstoque) {
        await registrarLogEdge(supabaseAdmin, {
          lojaId: loja.id,
          nivel: "ERROR",
          origem: "whatsapp-webhook",
          contexto: "claim_baixa_estoque_pedido",
          codigoErro: errClaimEstoque.code || "CLAIM_ESTOQUE_ERROR",
          erro: errClaimEstoque,
        });
      } else if (claimEstoque && claimEstoque.length > 0) {
        const prodIds = Array.from(new Set(itensFisicos.map((it: any) => it.produto_id)));
        const varIds = Array.from(
          new Set(itensFisicos.map((it: any) => it.variacao_id).filter(Boolean))
        );
        const [{ data: prodsEstoque }, { data: varsEstoque }, { data: movsExistentes }] =
          await Promise.all([
            supabaseAdmin
              .from("produtos")
              .select("id, quantidade_estoque")
              .eq("loja_id", loja.id)
              .in("id", prodIds),
            varIds.length > 0
              ? supabaseAdmin
                  .from("variacoes_produto")
                  .select("id, produto_id, quantidade_estoque")
                  .eq("loja_id", loja.id)
                  .in("id", varIds)
              : Promise.resolve({ data: [] as any[] }),
            supabaseAdmin
              .from("movimentacoes_estoque")
              .select("produto_id, variacao_id, tipo_movimentacao")
              .eq("loja_id", loja.id)
              .eq("pedido_id", pedidoPre.id)
              .in("tipo_movimentacao", ["saida_venda", "entrada_estorno_cancelamento"]),
          ]);

        const mapaEst = new Map<string, number>(
          (prodsEstoque || []).map((p: any) => [p.id, Number(p.quantidade_estoque ?? 0)])
        );
        const mapaVar = new Map<string, number>(
          (varsEstoque || []).map((v: any) => [v.id, Number(v.quantidade_estoque ?? 0)])
        );
        const balancoMov = new Map<string, { saidas: number; estornos: number }>();
        for (const m of movsExistentes || []) {
          const chave = `${m.produto_id}|${m.variacao_id || ""}`;
          const atual = balancoMov.get(chave) || { saidas: 0, estornos: 0 };
          if (m.tipo_movimentacao === "saida_venda") atual.saidas += 1;
          if (m.tipo_movimentacao === "entrada_estorno_cancelamento") atual.estornos += 1;
          balancoMov.set(chave, atual);
        }

        const logsMovWpp: Array<Record<string, any>> = [];
        for (const it of itensFisicos) {
          const qtdBaixa = Number(it.quantidade || 1);
          if (qtdBaixa <= 0) continue;
          const variacaoId = it.variacao_id || null;
          let saldoAnt = 0;
          let saldoPost = 0;
          let atualizouSaldo = false;

          if (variacaoId && mapaVar.has(variacaoId)) {
            saldoAnt = mapaVar.get(variacaoId) || 0;
            saldoPost = Math.max(0, saldoAnt - qtdBaixa);
            mapaVar.set(variacaoId, saldoPost);

            const { error: errUpdVar } = await supabaseAdmin
              .from("variacoes_produto")
              .update({ quantidade_estoque: saldoPost })
              .eq("id", variacaoId)
              .eq("loja_id", loja.id);

            if (!errUpdVar) {
              atualizouSaldo = true;
              const { data: todasVars } = await supabaseAdmin
                .from("variacoes_produto")
                .select("quantidade_estoque")
                .eq("produto_id", it.produto_id)
                .eq("loja_id", loja.id);
              const saldoConsolidado = (todasVars || []).reduce(
                (acc: number, v: any) => acc + Number(v.quantidade_estoque || 0),
                0
              );
              await supabaseAdmin
                .from("produtos")
                .update({ quantidade_estoque: saldoConsolidado, atualizado_em: agoraIso })
                .eq("id", it.produto_id)
                .eq("loja_id", loja.id);
            } else {
              await registrarLogEdge(supabaseAdmin, {
                lojaId: loja.id,
                nivel: "ERROR",
                origem: "whatsapp-webhook",
                contexto: "baixa_estoque_variacao",
                codigoErro: errUpdVar.code || "VAR_UPDATE_ERROR",
                erro: errUpdVar,
              });
            }
          } else if (mapaEst.has(it.produto_id)) {
            saldoAnt = mapaEst.get(it.produto_id) || 0;
            saldoPost = Math.max(0, saldoAnt - qtdBaixa);
            mapaEst.set(it.produto_id, saldoPost);

            const { error: errUpdProd } = await supabaseAdmin
              .from("produtos")
              .update({ quantidade_estoque: saldoPost, atualizado_em: agoraIso })
              .eq("id", it.produto_id)
              .eq("loja_id", loja.id);

            if (!errUpdProd) {
              atualizouSaldo = true;
            } else {
              await registrarLogEdge(supabaseAdmin, {
                lojaId: loja.id,
                nivel: "ERROR",
                origem: "whatsapp-webhook",
                contexto: "baixa_estoque_produto",
                codigoErro: errUpdProd.code || "PROD_UPDATE_ERROR",
                erro: errUpdProd,
              });
            }
          }

          if (!atualizouSaldo) continue;

          const chaveItem = `${it.produto_id}|${variacaoId || ""}`;
          const regExistente = balancoMov.get(chaveItem);
          if (regExistente && regExistente.saidas > regExistente.estornos) {
            continue;
          }

          logsMovWpp.push({
            loja_id: loja.id,
            produto_id: it.produto_id,
            variacao_id: variacaoId,
            pedido_id: pedidoPre.id,
            tipo_movimentacao: "saida_venda",
            quantidade: qtdBaixa,
            saldo_anterior: saldoAnt,
            saldo_posterior: saldoPost,
            motivo: `Confirmação de pedido WhatsApp #${pedidoPre.numero_pedido}`,
            criado_em: agoraIso,
          });
        }

        if (logsMovWpp.length > 0) {
          const { error: errMov } = await supabaseAdmin
            .from("movimentacoes_estoque")
            .insert(logsMovWpp);
          if (errMov) {
            await registrarLogEdge(supabaseAdmin, {
              lojaId: loja.id,
              nivel: "ERROR",
              origem: "whatsapp-webhook",
              contexto: "inserir_movimentacoes_estoque",
              codigoErro: errMov.code || "MOV_INSERT_ERROR",
              erro: errMov,
            });
          }
        }
      }
    }

    // 4. Atualizar janela gratuita de 24h em public.clientes
    if (clienteId) {
      try {
        await supabaseAdmin
          .from("clientes")
          .update({ whatsapp_ultima_interacao_cliente_em: agoraIso })
          .eq("id", clienteId)
          .eq("loja_id", loja.id);
      } catch (_) {}
    }

    const appBaseUrl = obterAppBaseUrl(urlPublicaSistema);
    const nomeFinal =
      clienteIdentificado?.nomeCompleto ||
      pedidoPre.cliente_nome_avulso ||
      "Cliente";

    const resumoAgendamentos = agsList.map((ag: any) => {
      const horaIni = String(ag.hora_inicio || "").slice(0, 5);
      const horaFim = String(ag.hora_fim || "").slice(0, 5);
      return {
        agendamento_id: ag.id,
        produto_id: ag.produto_id,
        modalidade_local: ag.modalidade_local || "loja",
        servico_nome: ag.produto?.nome || "Serviço",
        profissional_nome: ag.profissional?.nome_completo || "Profissional",
        data_agendamento: ag.data_agendamento,
        data_agendamento_extenso: formatarDataBrNatural(ag.data_agendamento, true),
        hora_inicio: horaIni,
        hora_inicio_br: formatarHoraBrTexto(horaIni),
        hora_fim: horaFim,
        token_confirmacao: ag.token_confirmacao,
        link_confirmacao: ag.token_confirmacao
          ? `${appBaseUrl}/confirmar-agendamento/${ag.token_confirmacao}`
          : null
      };
    });

    // 5. Disparo único consolidado do comprovante automático
    const supabaseUrlEnv = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceKeyEnv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const nomeLojaWpp = loja.nome_fantasia || "Nossa Loja";
    const primeiroAg = resumoAgendamentos[0] || null;
    const linkUnicoPedido = primeiroAg?.link_confirmacao || null;
    let comprovanteAutomaticoEnviado = false;

    if (temAgendamentos && Boolean(loja?.whatsapp_auto_ativo) && loja?.wpp_auto_agendamento_criado === true && telefoneNormalizado && !ehTelefoneTecnicoAcompanhante(telefoneNormalizado) && primeiroAg) {
      try {
        const linkPublicoWpp = linkUnicoPedido || `${appBaseUrl}/confirmar-agendamento/${primeiroAg.token_confirmacao}`;
        let msgComprovante = "";

        if (resumoAgendamentos.length === 1) {
          const agItem = primeiroAg;
          const [anoAg, mesAg, diaAg] = String(agItem.data_agendamento || "").split("-");
          const dataPtBr = anoAg && mesAg && diaAg ? `${diaAg}/${mesAg}/${anoAg}` : agItem.data_agendamento;
          const localTextoWpp =
            agItem.modalidade_local === "externo"
              ? "No seu endereço"
              : `Na nossa loja: ${loja.endereco_logradouro || ""} ${loja.endereco_numero || ""}`.trim();

          msgComprovante = `✨ *Agendamento Confirmado - ${nomeLojaWpp}*

Olá, *${nomeFinal}*! Seu horário foi reservado com sucesso:

📅 *Data:* ${dataPtBr}
⏰ *Horário:* ${agItem.hora_inicio} às ${agItem.hora_fim}
✂️ *Serviço:* ${agItem.servico_nome}
👤 *Profissional:* ${agItem.profissional_nome}
📍 *Local:* ${localTextoWpp}

📲 *Gerencie seu agendamento (Confirmar / Remarcar / Cancelar):*
${linkPublicoWpp}

Agradecemos a sua preferência! Caso precise de qualquer ajuste, estamos à disposição.`.trim();
        } else {
          const formatarDataPtBrCurta = (iso?: string) => {
            const [anoAg, mesAg, diaAg] = String(iso || "").split("-");
            return anoAg && mesAg && diaAg ? `${diaAg}/${mesAg}/${anoAg}` : String(iso || "");
          };
          const resolverLocalTexto = (agItem: any) =>
            agItem.modalidade_local === "externo"
              ? "No seu endereço"
              : `Na nossa loja: ${loja.endereco_logradouro || ""} ${loja.endereco_numero || ""}`.trim();

          const datasDistintas = Array.from(
            new Set<string>(resumoAgendamentos.map((agItem: any) => String(agItem.data_agendamento || "")).filter(Boolean))
          );
          const mesmaData = datasDistintas.length === 1;
          const locaisDistintos = Array.from(
            new Set(resumoAgendamentos.map((agItem: any) => resolverLocalTexto(agItem)))
          );
          const mesmoLocal = locaisDistintos.length === 1;

          const cabecalhoAgrupado = [
            mesmaData ? `📅 *Data:* ${formatarDataPtBrCurta(datasDistintas[0])}` : "",
            mesmoLocal ? `📍 *Local:* ${locaisDistintos[0]}` : ""
          ]
            .filter(Boolean)
            .join("\n");

          const blocosServicos = resumoAgendamentos
            .map((agItem: any) => {
              const partesInfo = [
                !mesmaData ? `📅 ${formatarDataPtBrCurta(agItem.data_agendamento)}` : "",
                `⏰ ${agItem.hora_inicio} às ${agItem.hora_fim}`,
                `👤 ${agItem.profissional_nome}`,
                !mesmoLocal ? `📍 ${resolverLocalTexto(agItem)}` : ""
              ].filter(Boolean);
              return `• ✂️ *${agItem.servico_nome}*\n  ${partesInfo.join(" | ")}`;
            })
            .join("\n\n");

          msgComprovante = `✨ *Agendamentos Confirmados - ${nomeLojaWpp}*

Olá, *${nomeFinal}*! Seus horários do pedido *#${pedidoPre.numero_pedido}* foram reservados com sucesso:
${cabecalhoAgrupado ? `\n${cabecalhoAgrupado}\n` : "\n"}${blocosServicos}

📲 *Gerencie seus agendamentos (Confirmar / Remarcar / Cancelar):*
${linkPublicoWpp}

Agradecemos a sua preferência! Caso precise de qualquer ajuste, estamos à disposição.`.trim();
        }

        if (!supabaseUrlEnv || !supabaseServiceKeyEnv) {
          throw new Error("Variáveis de ambiente SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY ausentes no webhook.");
        }

        const respDispatch = await fetch(`${supabaseUrlEnv}/functions/v1/whatsapp-outbound-dispatch`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${supabaseServiceKeyEnv}`,
            apikey: supabaseServiceKeyEnv,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            loja_id: loja.id,
            cliente_id: clienteId,
            pedido_id: pedidoPre.id,
            telefone_destino: telefoneNormalizado,
            mensagem: msgComprovante,
            evento_gatilho: "agendamento_criado",
            descricao_auditoria: `Comprovante automático de agendamento via Rubi IA (#${pedidoPre.numero_pedido})`
          })
        });

        const jsonDispatch = await respDispatch.json().catch(() => null);
        if (respDispatch.ok && jsonDispatch?.sucesso && jsonDispatch?.modoEnvio && jsonDispatch.modoEnvio !== "manual_link") {
          comprovanteAutomaticoEnviado = true;
          for (const agItem of resumoAgendamentos) {
            const assinaturaHist = `${agItem.produto_id}|${agItem.data_agendamento}|${agItem.hora_inicio}`;
            try {
              await supabaseAdmin.from("historico_pedidos").insert({
                loja_id: loja.id,
                pedido_id: pedidoPre.id,
                usuario_id: null,
                tipo_evento: "comprovante_agendamento_enviado",
                status_anterior: null,
                status_novo: "confirmado",
                descricao: `Comprovante de agendamento enviado automaticamente via WhatsApp (${jsonDispatch.modoEnvio}).`,
                motivo: `${agItem.agendamento_id}|${assinaturaHist}`
              });
            } catch (_) {}
          }
        } else {
          const motivoLog = jsonDispatch?.detalheErro
            ? `${jsonDispatch?.motivo || "erro_meta_api"}: ${jsonDispatch.detalheErro}`
            : jsonDispatch?.motivo || `HTTP ${respDispatch.status}`;
          await registrarLogEdge(supabaseAdmin, {
            lojaId: loja?.id || null,
            nivel: "WARN",
            origem: "whatsapp-webhook",
            contexto: "disparo_comprovante_agendamento",
            codigoErro: jsonDispatch?.motivo || `HTTP_${respDispatch.status}`,
            mensagem: `Disparo automático não concluído no bot (${String(motivoLog).slice(0, 300)}).`,
            rotaUrl: "/functions/v1/whatsapp-webhook",
          });
        }
      } catch (errDisparoBot: any) {
        const msgSanitizada = String(errDisparoBot?.message || "Falha ao acionar whatsapp-outbound-dispatch").slice(0, 300);
        await registrarLogEdge(supabaseAdmin, {
          lojaId: loja?.id || null,
          nivel: "ERROR",
          origem: "whatsapp-webhook",
          contexto: "disparo_comprovante_agendamento",
          codigoErro: "DISPATCH_CALL_ERROR",
          mensagem: msgSanitizada,
          erro: errDisparoBot,
          rotaUrl: "/functions/v1/whatsapp-webhook",
        });
      }
    } else if (!temAgendamentos && Boolean(loja?.whatsapp_auto_ativo) && loja?.wpp_auto_pedido_confirmado !== false && telefoneNormalizado && !ehTelefoneTecnicoAcompanhante(telefoneNormalizado) && supabaseUrlEnv && supabaseServiceKeyEnv) {
      try {
        const resumoItensTxt = itensList
          .map((it: any) => `• ${Number(it.quantidade || 1)}x ${it.nome_produto} (R$ ${formatarMoedaBr(it.subtotal)})`)
          .join("\n");
        const freteTxtOut =
          tipoEntregaFinalResumo === "retirada"
            ? "Grátis (Retirada)"
            : Number(pedidoPre.valor_frete || 0) === 0
              ? "Grátis"
              : `R$ ${formatarMoedaBr(pedidoPre.valor_frete)}`;
        const decisaoPgtoPedido = String(
          pedidoPre?.metadados?.decisao_pagamento || metadadosPedidoAtual?.decisao_pagamento || ""
        )
          .trim()
          .toLowerCase();
        const formaPgtoPedido = String(pedidoPre?.forma_pagamento_catalogo || "")
          .trim()
          .toLowerCase();
        const exigePagamentoOnline =
          formaPgtoPedido === "mercado_pago" ||
          formaPgtoPedido === "pix" ||
          decisaoPgtoPedido === "pagar_agora" ||
          (tipoEntregaFinalResumo === "entrega" &&
            loja?.aceita_pagamento_na_entrega !== true &&
            formaPgtoPedido !== "caderneta" &&
            formaPgtoPedido !== "fiado");
        const ehPagamentoNaRetiradaOut =
          !exigePagamentoOnline &&
          (decisaoPgtoPedido === "acertar_na_loja" ||
            (tipoEntregaFinalResumo === "retirada" &&
              formaPgtoPedido !== "caderneta" &&
              formaPgtoPedido !== "fiado"));
        const ehPagamentoNaEntregaOut =
          !exigePagamentoOnline &&
          !ehPagamentoNaRetiradaOut &&
          (decisaoPgtoPedido === "pagar_na_entrega" ||
            (tipoEntregaFinalResumo === "entrega" &&
              ["cartao_credito", "cartao_debito", "dinheiro"].includes(formaPgtoPedido)));
        const rotuloFormaPgtoOut =
          formaPgtoPedido === "cartao_credito"
            ? "Cartão de Crédito"
            : formaPgtoPedido === "cartao_debito"
              ? "Cartão de Débito"
              : formaPgtoPedido === "dinheiro"
                ? `Dinheiro${pedidoPre.troco_para ? ` (troco para R$ ${formatarMoedaBr(pedidoPre.troco_para)})` : ""}`
                : formaPgtoPedido === "caderneta"
                  ? "Caderneta"
                  : formaPgtoPedido === "fiado"
                    ? "Fiado"
                    : "";
        const linhaPgtoOut =
          (ehPagamentoNaEntregaOut || ehPagamentoNaRetiradaOut) && rotuloFormaPgtoOut
            ? `\n💳 *Pagamento:* ${rotuloFormaPgtoOut} (${ehPagamentoNaRetiradaOut ? "na retirada" : "na entrega"})`
            : "";
        const linkOut = exigePagamentoOnline
          ? `\n\n💳 *Pagar online:* ${linkPagamentoDireto}`
          : "";
        const tituloMsgPed = ehPagamentoNaEntregaOut
          ? `✅ *Pedido confirmado • Pagamento na entrega - ${nomeLojaWpp}*`
          : ehPagamentoNaRetiradaOut
            ? `✅ *Pedido confirmado • Pagamento na retirada - ${nomeLojaWpp}*`
            : `📝 *Pré-pedido recebido / Aguardando pagamento - ${nomeLojaWpp}*`;
        const introMsgPed =
          ehPagamentoNaEntregaOut || ehPagamentoNaRetiradaOut
            ? `Olá, *${nomeFinal}*! Confirmamos seu pedido *#${pedidoPre.numero_pedido}*:`
            : `Olá, *${nomeFinal}*! Registramos seu pré-pedido *#${pedidoPre.numero_pedido}*:`;
        const rodapeMsgPed = ehPagamentoNaEntregaOut
          ? "\n\nO pagamento será realizado no ato da entrega."
          : ehPagamentoNaRetiradaOut
            ? "\n\nO pagamento será realizado no ato da retirada."
            : exigePagamentoOnline
              ? linkOut
                ? `\n\nClique no link abaixo para efetuar o pagamento. Assim que o pagamento for confirmado, enviaremos seu pedido.${linkOut}`
                : "\n\nO envio/separação final ocorrerá conforme a confirmação do pagamento."
              : `\n\nForma de pagamento selecionada: *${rotuloFormaPgtoOut || "A combinar"}*.`;
        const msgPedConf = `${tituloMsgPed}\n\n${introMsgPed}\n\n${resumoItensTxt}\n\n🚚 *Envio:* ${modalidadeEnvioResumo || (tipoEntregaFinalResumo === "retirada" ? "Retirada na loja" : "Entrega")}\n📦 *Frete:* ${freteTxtOut}${linhaPgtoOut}\n💰 *Total:* R$ ${formatarMoedaBr(pedidoPre.valor_total)}${rodapeMsgPed}`.trim();
        const respPedOut = await fetch(`${supabaseUrlEnv}/functions/v1/whatsapp-outbound-dispatch`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${supabaseServiceKeyEnv}`,
            apikey: supabaseServiceKeyEnv,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            loja_id: loja.id,
            cliente_id: clienteId,
            pedido_id: pedidoPre.id,
            telefone_destino: telefoneNormalizado,
            mensagem: msgPedConf,
            evento_gatilho: "pedido_confirmado",
            descricao_auditoria: `Comprovante automático de pedido via Rubi IA (#${pedidoPre.numero_pedido})`
          })
        });
        if (!respPedOut.ok) {
          const errPedTxt = await respPedOut.text().catch(() => "");
          await registrarErroSistemaWebhook(supabaseAdmin, {
            lojaId: loja.id,
            nivel: "ERROR",
            contexto: "disparo_comprovante_pedido",
            codigoErro: `HTTP_${respPedOut.status}`,
            mensagem: `Falha ao disparar comprovante do Pedido #${pedidoPre.numero_pedido}: ${errPedTxt.slice(0, 220)}`,
            telefone: telefoneCliente
          });
        }
      } catch (errPedDisparo: any) {
        await registrarErroSistemaWebhook(supabaseAdmin, {
          lojaId: loja.id,
          nivel: "ERROR",
          contexto: "disparo_comprovante_pedido",
          codigoErro: "DISPATCH_EXCEPTION",
          mensagem: String(errPedDisparo?.message || "Erro ao acionar whatsapp-outbound-dispatch para pedido"),
          telefone: telefoneCliente
        });
      }
    }

    const subtotalServicosConf = Number(
      itensList
        .filter((it: any) => it.tipo_item === "servico")
        .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );
    const subtotalProdutosConf = Number(
      itensList
        .filter((it: any) => it.tipo_item !== "servico")
        .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0)
        .toFixed(2)
    );
    const resumoTotaisConf = formatarBlocoTotaisPreReserva({
      subtotalServicos: subtotalServicosConf,
      subtotalProdutos: subtotalProdutosConf,
      valorFrete: Number(pedidoPre.valor_frete || 0),
      valorTaxaDomicilio: Number(pedidoPre.valor_taxa_domicilio || 0),
      valorTotal: Number(pedidoPre.valor_total || 0)
    });

    const statusPagamentoRetorno =
      metadadosPedidoAtual?.decisao_pagamento === "pagar_na_entrega"
        ? "pagamento_na_entrega"
        : metadadosPedidoAtual?.decisao_pagamento === "acertar_na_loja"
          ? "pagamento_na_retirada"
          : "aguardando_pagamento";
    const primeiro = resumoAgendamentos[0] || null;
    const precisaEnviarLinkPagamentoHibrido =
      ehPedidoHibridoConfirmacao && statusPagamentoRetorno === "aguardando_pagamento";
    return {
      success: true,
      confirmado: true,
      comprovante_automatico_enviado: comprovanteAutomaticoEnviado,
      instrucao_resposta: comprovanteAutomaticoEnviado
        ? (precisaEnviarLinkPagamentoHibrido
            ? `O comprovante do agendamento já foi enviado acima automaticamente. Como este é um pedido híbrido aguardando pagamento, informe o resumo financeiro e envie OBRIGATORIAMENTE o link de pagamento separado e rotulado (${linkPagamentoDireto}), sem citar número interno do pedido.`
            : "O comprovante completo com o link já foi enviado acima automaticamente. Responda em apenas 1 ou 2 frases curtas confirmando sem citar número interno de pedido e sem repetir a lista de serviços nem o link.")
        : fluxoPagamentoInstrucao
          ? `${fluxoPagamentoInstrucao} Use exatamente resumo_totais_formatado (sem citar número interno de pedido).${temAgendamentos ? " Inclua também o link de gerenciamento do agendamento separado e rotulado." : ""}`
          : "Confirme imediatamente usando exatamente resumo_totais_formatado (sem citar número interno de pedido e sem perguntar forma de pagamento), agrupando a data uma única vez se todos os serviços forem no mesmo dia e incluindo o link único se houver agendamento.",
      pedido_id: pedidoPre.id,
      status_pedido: statusFinalPedido,
      status_pagamento: statusPagamentoRetorno,
      modalidade_envio: modalidadeEnvioResumo || null,
      valor_frete: Number(pedidoPre.valor_frete || 0),
      link_pagamento: temProdutosFisicos ? linkPagamentoDireto : null,
      aceita_pagamento_na_entrega: loja?.aceita_pagamento_na_entrega === true,
      subtotal_servicos: subtotalServicosConf,
      subtotal_produtos: subtotalProdutosConf,
      valor_total: Number(pedidoPre.valor_total || 0),
      resumo_totais_formatado: resumoTotaisConf,
      multi_agendamentos: resumoAgendamentos.length > 1,
      agendamentos: resumoAgendamentos,
      link_confirmacao: comprovanteAutomaticoEnviado ? null : (primeiro?.link_confirmacao || null),
      itens: itensList.map((it: any) => ({
        nome_produto: it.nome_produto,
        tipo_item: it.tipo_item || "produto",
        quantidade: Number(it.quantidade || 1),
        subtotal: Number(it.subtotal || 0)
      }))
    };
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Exceção em confirmarFechamentoPreReservaNoBanco:", err?.message || err);
    await registrarErroSistemaWebhook(supabaseAdmin, {
      lojaId: loja?.id || null,
      nivel: "ERROR",
      contexto: "confirmar_fechamento_prereserva",
      codigoErro: "CONFIRM_EXCEPTION",
      mensagem: String(err?.message || "Erro inesperado ao confirmar a pré-reserva"),
      telefone: telefoneCliente
    });
    return { success: false, erro: "Erro inesperado ao confirmar a pré-reserva." };
  }
}

function extrairDataIsoDeTextoRecente(texto?: string | null): string | null {
  const norm = normalizarTextoSimples(String(texto || ""));
  if (!norm) return null;
  const hoje = obterDataAtualFortalezaIso().dataIso;
  if (/\bamanha\b/.test(norm)) return somarDiasIso(hoje, 1);
  if (/\bhoje\b/.test(norm)) return hoje;
  if (/\bdepois de amanha\b/.test(norm)) return somarDiasIso(hoje, 2);

  const diasSemanaMap: Array<[RegExp, number]> = [
    [/\bdomingo\b/, 0],
    [/\bsegunda(?:\s*-?\s*feira)?\b/, 1],
    [/\bterca(?:\s*-?\s*feira)?\b/, 2],
    [/\bquarta(?:\s*-?\s*feira)?\b/, 3],
    [/\bquinta(?:\s*-?\s*feira)?\b/, 4],
    [/\bsexta(?:\s*-?\s*feira)?\b/, 5],
    [/\bsabado\b/, 6]
  ];
  const [anoH, mesH, diaH] = hoje.split("-").map(Number);
  const dowHoje = new Date(Date.UTC(anoH, mesH - 1, diaH, 12, 0, 0)).getUTCDay();
  for (const [rx, targetDow] of diasSemanaMap) {
    if (rx.test(norm)) {
      let diff = (targetDow - dowHoje + 7) % 7;
      if (diff === 0) diff = 7;
      return somarDiasIso(hoje, diff);
    }
  }

  const mDataBr = norm.match(/\b(\d{1,2})\s*(?:\/|de\s+)\s*(\d{1,2}|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
  if (mDataBr) {
    const dNum = parseInt(mDataBr[1], 10);
    const mesesMap: Record<string, number> = {
      janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
      julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12
    };
    const mNum = /^\d+$/.test(mDataBr[2]) ? parseInt(mDataBr[2], 10) : (mesesMap[mDataBr[2]] || 0);
    if (dNum >= 1 && dNum <= 31 && mNum >= 1 && mNum <= 12) {
      let yNum = anoH;
      const cand = `${yNum}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
      if (cand < hoje) yNum += 1;
      return `${yNum}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
    }
  }
  return null;
}

function formatarRespostaFallbackPreAgendamento(resAg: Record<string, any>): string {
  if (!resAg.success) {
    return `Não consegui pré-reservar o agendamento agora: ${resAg.erro || "verifique os horários disponíveis e tente novamente."}`;
  }
  const listaAgs: any[] =
    Array.isArray(resAg.agendamentos) && resAg.agendamentos.length > 0 ? resAg.agendamentos : [resAg];
  const datasDistintas = Array.from(
    new Set(listaAgs.map((ag: any) => ag.data_agendamento).filter(Boolean))
  );
  const mesmaData = datasDistintas.length === 1;
  const dataUnicaBr = mesmaData
    ? (listaAgs[0]?.data_agendamento_extenso || formatarDataBrNatural(datasDistintas[0], true))
    : "";

  const linhas = listaAgs.map((ag: any) => {
    const horaBr = ag.hora_inicio_br || formatarHoraBrTexto(ag.hora_inicio);
    const rotuloAcomp = ag.eh_acompanhante && ag.cliente_nome ? ` (para *${ag.cliente_nome}*)` : "";
    if (mesmaData) {
      return `• *${ag.servico_nome}*${rotuloAcomp} com *${ag.profissional_nome}* — às *${horaBr}*`;
    }
    const dataBr = ag.data_agendamento_extenso || formatarDataBrNatural(ag.data_agendamento, true);
    return `• *${ag.servico_nome}*${rotuloAcomp} com *${ag.profissional_nome}* — *${dataBr}*, às *${horaBr}*`;
  });

  const cabecalho = mesmaData
    ? `Deixei pré-reservado para você por 5 minutos para *${dataUnicaBr}*:`
    : "Deixei pré-reservado para você por 5 minutos:";
  const totalTxt = resAg.resumo_totais_formatado
    ? `\n\n${resAg.resumo_totais_formatado}`
    : Number.isFinite(Number(resAg.valor_total))
      ? `\n\n${formatarBlocoTotaisPreReserva({
          subtotalServicos: Number(resAg.subtotal_servicos ?? resAg.valor_servico ?? resAg.valor_total),
          subtotalProdutos: Number(resAg.subtotal_produtos || 0),
          valorFrete: Number(resAg.valor_frete || 0),
          valorTaxaDomicilio: Number(resAg.valor_taxa_domicilio || 0),
          valorTotal: Number(resAg.valor_total)
        })}`
      : "";
  const pergunta =
    resAg.pergunta_encerramento ||
    "Deseja incluir mais algum serviço no seu pedido ou já posso confirmar na agenda?";
  return `${cabecalho}\n\n${linhas.join("\n")}${totalTxt}\n\n${pergunta}`;
}

function formatarRespostaFallbackConfirmacao(resConf: Record<string, any>): string {
  if (!resConf.success || !resConf.confirmado) {
    if (resConf.pergunta_cliente) {
      return String(resConf.pergunta_cliente);
    }
    return resConf.erro || "Não consegui confirmar a reserva agora. Gostaria de tentar novamente?";
  }
  const listaAgs: any[] = Array.isArray(resConf.agendamentos) ? resConf.agendamentos : [];
  const itensLista: any[] = Array.isArray(resConf.itens) ? resConf.itens : [];
  const itensProdutosLista = itensLista.filter((it: any) => it.tipo_item !== "servico");
  const itensProdutosTxt = itensProdutosLista.length > 0
    ? itensProdutosLista
        .map((it: any) => `• ${Number(it.quantidade || 1)}x *${it.nome_produto}* (R$ ${formatarMoedaBr(it.subtotal)})`)
        .join("\n")
    : "";
  const blocoTotaisConf =
    resConf.resumo_totais_formatado || `• *Total Geral:* *R$ ${formatarMoedaBr(resConf.valor_total)}*`;

  // [PEIXINHO 2] Garante link de pagamento (?pagar_pedido=) e link de agendamento separados e rotulados em pedidos híbridos
  if (listaAgs.length > 0) {
    const linkPgtoFallback =
      itensProdutosLista.length > 0 &&
      resConf.status_pagamento === "aguardando_pagamento" &&
      resConf.link_pagamento
        ? String(resConf.link_pagamento)
        : null;
    const blocoLinkPgto = linkPgtoFallback
      ? `\n\n💳 *Pagar pedido online:*\n${linkPgtoFallback}`
      : "";

    if (resConf.comprovante_automatico_enviado) {
      const plural = listaAgs.length > 1;
      const sufixoPedido = itensProdutosTxt
        ? linkPgtoFallback
          ? `\n\n🛒 *Pedido de produtos aguardando pagamento* (Total: *R$ ${formatarMoedaBr(resConf.valor_total)}*).${blocoLinkPgto}`
          : `\n\nTambém confirmamos o seu pedido de produtos (Total: *R$ ${formatarMoedaBr(resConf.valor_total)}*).`
        : "";
      return (plural
        ? "Prontinho! Seus agendamentos já estão confirmados e acabei de enviar o comprovante completo com o link de acompanhamento aqui acima. Qualquer dúvida ou ajuste, é só me chamar!"
        : "Prontinho! Seu agendamento já está confirmado e acabei de enviar o comprovante completo com o link de acompanhamento aqui acima. Qualquer dúvida ou ajuste, é só me chamar!") + sufixoPedido;
    }

    const datasDistintas = Array.from(
      new Set(listaAgs.map((ag: any) => ag.data_agendamento).filter(Boolean))
    );
    const mesmaData = datasDistintas.length === 1;
    const dataUnicaBr = mesmaData
      ? (listaAgs[0]?.data_agendamento_extenso || formatarDataBrNatural(datasDistintas[0], true))
      : "";

    const linhas = listaAgs.map((ag: any) => {
      const horaBr = ag.hora_inicio_br || formatarHoraBrTexto(ag.hora_inicio);
      if (mesmaData) {
        return `• *${ag.servico_nome}* com *${ag.profissional_nome}* — às *${horaBr}*`;
      }
      const dataBr = ag.data_agendamento_extenso || formatarDataBrNatural(ag.data_agendamento, true);
      return `• *${ag.servico_nome}* com *${ag.profissional_nome}* — *${dataBr}*, às *${horaBr}*`;
    });

    const linkUnico = resConf.link_confirmacao || listaAgs[0]?.link_confirmacao || null;
    const blocoLink = linkUnico ? `\n\n🔗 *Gerenciar agendamento (consultar, remarcar ou cancelar):*\n${linkUnico}` : "";
    const blocoProdutos = itensProdutosTxt ? `\n\n🛒 *Produtos incluídos:*\n${itensProdutosTxt}` : "";
    const cabecalho = mesmaData
      ? (listaAgs.length > 1
          ? `✅ Tudo certo! Seus agendamentos para *${dataUnicaBr}* foram confirmados:`
          : `✅ Tudo certo! Seu agendamento para *${dataUnicaBr}* foi confirmado:`)
      : (listaAgs.length > 1
          ? "✅ Tudo certo! Seus agendamentos foram confirmados:"
          : "✅ Tudo certo! Agendamento confirmado:");
    return `${cabecalho}\n\n${linhas.join("\n")}${blocoProdutos}\n\n${blocoTotaisConf}${blocoLinkPgto}${blocoLink}\n\nQualquer dúvida ou ajuste, é só chamar por aqui!`;
  }
  const blocoItens = itensProdutosTxt ? `${itensProdutosTxt}\n\n` : "";
  return `🎉 *Prontinho! Seu pedido já está confirmado!*\n\n${blocoItens}${blocoTotaisConf}\n\nNossa equipe já recebeu seu pedido e está separando tudo com muito carinho!`;
}

async function montarPayloadPreReservaDesdeContexto(
  supabaseAdmin: any,
  lojaId: string,
  textoContextoRecente: string,
  textoRespostaModelo: string,
  horaInicio: string,
  opcoes?: { excluirServicoIds?: Set<string> }
): Promise<Record<string, any> | null> {
  const textoCombinado = `${textoContextoRecente}\n${textoRespostaModelo}`;
  const dataAg = extrairDataIsoDeTextoRecente(textoCombinado);
  if (!dataAg) return null;

  const { data: servicosAtivos } = await supabaseAdmin
    .from("produtos")
    .select("id, nome, tipo_item, requer_agendamento")
    .eq("loja_id", lojaId)
    .eq("ativo", true)
    .or("tipo_item.eq.servico,requer_agendamento.eq.true")
    .limit(100);

  const normCtx = normalizarTextoSimples(textoContextoRecente);
  const normCombinado = normalizarTextoSimples(textoCombinado);
  const selecionados: Array<{ produto_id?: string; nome_servico: string; data_agendamento: string; hora_inicio: string }> = [];

  for (const s of (servicosAtivos || []) as Array<{ id: string; nome: string }>) {
    const nServ = normalizarTextoSimples(s.nome);
    if (!nServ) continue;
    if (normCtx.includes(nServ) || normCombinado.includes(nServ)) {
      selecionados.push({
        produto_id: s.id,
        nome_servico: s.nome,
        data_agendamento: dataAg,
        hora_inicio: horaInicio
      });
    }
  }

  if (textoContemPeEMao(textoContextoRecente) || textoContemPeEMao(textoCombinado)) {
    selecionados.push({
      nome_servico: "pé e mão",
      data_agendamento: dataAg,
      hora_inicio: horaInicio
    });
  }

  const expandidosRaw = await expandirServicosCompostosNaLista(
    supabaseAdmin,
    lojaId,
    selecionados,
    textoCombinado
  );

  const excluirIds = opcoes?.excluirServicoIds;
  const expandidosFiltrados =
    excluirIds && excluirIds.size > 0
      ? expandidosRaw.filter((it: any) => !it?.produto_id || !excluirIds.has(String(it.produto_id)))
      : expandidosRaw;
  const expandidos = expandidosFiltrados.length > 0 ? expandidosFiltrados : expandidosRaw;

  if (expandidos.length === 0) return null;
  return {
    data_agendamento: dataAg,
    hora_inicio: horaInicio,
    encadear_sequencialmente: true,
    agendamentos: expandidos
  };
}

function extrairHoraMinutosDeCampoIsoOuHora(isoStr?: string | null, horaStr?: string | null): number {
  const iso = String(isoStr || "").trim();
  if (iso) {
    const dt = new Date(iso);
    if (Number.isFinite(dt.getTime())) {
      const partes = new Intl.DateTimeFormat("en-GB", {
        timeZone: "America/Fortaleza",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      }).formatToParts(dt);
      const hh = Number(partes.find((p) => p.type === "hour")?.value);
      const mm = Number(partes.find((p) => p.type === "minute")?.value);
      if (Number.isFinite(hh) && Number.isFinite(mm)) {
        return (hh === 24 ? 0 : hh) * 60 + mm;
      }
    }
  }
  const hhmm = String(horaStr || "").trim().slice(0, 5);
  return converterHoraParaMinutos(hhmm);
}

function calcularMinutosFimAgendamentoReferencia(
  candidatos: any[],
  horaReferencia?: string | null
): number {
  if (!Array.isArray(candidatos) || candidatos.length === 0) return -1;

  const horaRefNorm = horaReferencia && /^\d{2}:\d{2}$/.test(horaReferencia) ? horaReferencia : null;
  let filtrados = candidatos;

  if (horaRefNorm) {
    const minRef = converterHoraParaMinutos(horaRefNorm);
    const porHora = candidatos.filter((c: any) => {
      const iniMin = extrairHoraMinutosDeCampoIsoOuHora(c?.data_hora_inicio, c?.hora_inicio);
      return iniMin === minRef;
    });
    if (porHora.length > 0) {
      filtrados = porHora;
    }
  }

  let maxFim = -1;
  for (const ag of filtrados) {
    const fimMin = extrairHoraMinutosDeCampoIsoOuHora(ag?.data_hora_fim, ag?.hora_fim);
    if (fimMin > maxFim) {
      maxFim = fimMin;
    }
  }
  return maxFim;
}

function clientePediuHorarioAposOutroServico(texto?: string | null): boolean {
  const norm = normalizarTextoSimples(String(texto || ""));
  if (!norm) return false;
  return /\b(?:(?:logo\s+)?(?:depois|apos)\s+(?:que\s+(?:acabar|terminar|finalizar)(?:\s+o\s+(?:outro|primeiro)(?:\s+servico|\s+agendamento|\s+atendimento)?)?|(?:d?o|a)\s+(?:outro|primeiro)(?:\s+servico|\s+agendamento|\s+atendimento)?)|(?:logo\s+)?em\s+seguida|na\s+sequencia|(?:quando|assim\s+que)\s+(?:acabar|terminar|finalizar)(?:\s+o\s+(?:outro|primeiro)(?:\s+servico|\s+agendamento|\s+atendimento)?)?|colado\s+no\s+(?:outro|primeiro))\b/i.test(
    norm
  );
}

async function resolverHorarioAposAgendamentoExistente(
  supabaseAdmin: any,
  lojaId: string,
  telefoneCliente: string,
  clienteIdentificado: ClienteIdentificadoContexto | null | undefined,
  sessaoId: string | null,
  dataAg: string,
  horaReferencia?: string | null
): Promise<{
  horaInicioCalculada: string | null;
  idsServicosConfirmadosDia: Set<string>;
}> {
  const idsServicosConfirmadosDia = new Set<string>();
  if (!lojaId || !/^\d{4}-\d{2}-\d{2}$/.test(dataAg)) {
    return { horaInicioCalculada: null, idsServicosConfirmadosDia };
  }

  const foneNormCheck = normalizarTelefoneComDdi(telefoneCliente);
  const clienteIdCheck = clienteIdentificado?.id || null;
  if (!clienteIdCheck && !foneNormCheck && !sessaoId) {
    return { horaInicioCalculada: null, idsServicosConfirmadosDia };
  }

  const { data: agsDia } = await supabaseAdmin
    .from("agendamentos_servicos")
    .select(
      "id, produto_id, cliente_id, cliente_whatsapp, whatsapp_sessao_id, status_agendamento, expira_em, hora_inicio, hora_fim, data_hora_inicio, data_hora_fim"
    )
    .eq("loja_id", lojaId)
    .eq("data_agendamento", dataAg)
    .in("status_agendamento", ["agendado", "confirmado", "em_atendimento", "pre_agendado"]);

  const doCliente = (agsDia || []).filter((c: any) => {
    if (c.status_agendamento === "pre_agendado" && !preReservaEstaVigente(c.expira_em)) {
      return false;
    }
    const mesmaSessao = Boolean(sessaoId && c.whatsapp_sessao_id && c.whatsapp_sessao_id === sessaoId);
    const mesmoCliId = Boolean(clienteIdCheck && c.cliente_id && c.cliente_id === clienteIdCheck);
    const foneRow = normalizarTelefoneComDdi(String(c.cliente_whatsapp || ""));
    const mesmoFone = Boolean(foneNormCheck && foneRow && foneRow === foneNormCheck);
    return mesmaSessao || mesmoCliId || mesmoFone;
  });

  const confirmados = doCliente.filter((c: any) => c.status_agendamento !== "pre_agendado");
  for (const ag of confirmados) {
    if (ag.produto_id) idsServicosConfirmadosDia.add(String(ag.produto_id));
  }

  const candidatos = confirmados.length > 0 ? confirmados : doCliente;
  const maxFim = calcularMinutosFimAgendamentoReferencia(candidatos, horaReferencia);
  const horaInicioCalculada = maxFim > 0 && maxFim < 24 * 60 ? converterMinutosParaHora(maxFim) : null;
  return { horaInicioCalculada, idsServicosConfirmadosDia };
}

function extrairHoraInicioDoTexto(texto?: string | null): string | null {
  const norm = normalizarTextoSimples(String(texto || ""));
  if (!norm) return null;

  const padroes: RegExp[] = [
    /(?:a\s*partir\s*d[ao]s?|por\s*volta\s*d[ao]s?|d[ao]s?|as)\s+(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i,
    /(?:a\s*partir\s*d[ao]s?|por\s*volta\s*d[ao]s?|d[ao]s?|as)\s+(\d{1,2})\s*horas?(?:\s*e\s*(\d{1,2}))?/i,
    /\b(\d{1,2})\s*h\s*(\d{2})?\b/i,
    /\b(\d{1,2}):(\d{2})\b/,
    /\b(\d{1,2})\s*horas?\b/i
  ];

  for (const rx of padroes) {
    const m = norm.match(rx);
    if (!m) continue;
    const h = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    }
  }
  return null;
}

function clienteDeclarouSemPreferencia(texto?: string | null): boolean {
  const norm = normalizarTextoSimples(String(texto || ""));
  if (!norm) return false;
  if (/\bqualquer\s+hor[aá]?rio\b|\bqualquer\s+hora\b/i.test(norm)) {
    const semQualquerHorario = norm
      .replace(/\b(?:em\s+|no\s+)?qualquer\s+hor[aá]?rio\b/gi, " ")
      .replace(/\b(?:em\s+|na\s+)?qualquer\s+hora\b/gi, " ")
      .trim();
    if (!semQualquerHorario) return false;
    return /\b(nao tenho preferencia|sem preferencia|qualquer\s+(?:profissional|cabeleireira|manicure|pedicure|um|uma)|tanto faz(?:\s+a\s+profissional)?|voce escolhe|vc escolhe|a que tiver livre|quem estiver livre|indiferente|pode escolher)\b/i.test(
      semQualquerHorario
    );
  }
  return /\b(nao tenho preferencia|sem preferencia|qualquer|qualquer um|qualquer uma|tanto faz|voce escolhe|vc escolhe|escolhe|a que tiver livre|quem estiver livre|indiferente|pode escolher|tanto faz a profissional)\b/i.test(
    norm
  );
}

function clientePediuProximoHorarioDisponivel(texto?: string | null): boolean {
  const norm = normalizarTextoSimples(String(texto || ""));
  if (!norm) return false;
  return /\b(?:proximo\s+horario(?:\s+disponivel)?|primeiro\s+horario(?:\s+disponivel|\s+livre)?|horario\s+mais\s+proximo|mais\s+cedo\s+possivel|o\s+mais\s+cedo|qualquer\s+horario|qualquer\s+hora|assim\s+que\s+possivel|quanto\s+antes|(?:para\s+|pra\s+)?agora(?:\s+mesmo)?)\b/i.test(
    norm
  );
}

function ehConfirmacaoEncerramentoDireta(texto?: string | null): boolean {
  const norm = normalizarTextoSimples(String(texto || ""))
    .replace(/[.,!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return false;
  if (
    extrairHoraInicioDoTexto(norm) ||
    clienteDeclarouSemPreferencia(norm) ||
    clientePediuProximoHorarioDisponivel(norm)
  ) {
    return false;
  }

  if (
    /^(?:nao|nao obrigado|nao obrigada|nao precisa|so isso|so isso mesmo|pode confirmar|pode marcar|pode fechar|confirma|confirmado|fechado|fechar|sim|sim pode|pode sim|tudo certo|por mim tudo certo)$/i.test(
      norm
    )
  ) {
    return true;
  }

  return /^(?:(?:nao|nao obrigado|nao obrigada|nao precisa|so isso|so isso mesmo|sim|ok|blz|beleza|pronto|perfeito|otimo|tudo certo|por mim tudo certo)\s+)?(?:ja\s+)?(?:pode\s+)?(?:confirmar|confirma|fechar|fecha|finalizar|finaliza|marcar|marca)(?:\s+(?:o\s+)?(?:meu\s+)?(?:pedido|agendamento|tudo|esse\s+pedido|essa\s+reserva|a\s+reserva|na\s+agenda))?(?:\s+(?:para|pra)\s+mim)?(?:\s+(?:por\s+favor|ja|agora))?(?:\s+(?:com|na|no|por|via)?\s*(?:retirada(?:\s+na\s+loja)?|entrega|pix|cartao(?:\s+de\s+(?:credito|debito))?|dinheiro|e|no|na))*\s*$/i.test(
    norm
  );
}

function montarPayloadPreReservaDesdeConsultaArgs(
  args: any,
  horaInicio: string,
  semPreferenciaProf: boolean
): Record<string, any> | null {
  const dataAg = String(args?.data_agendamento || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataAg)) return null;

  const itens: any[] = [];
  if (Array.isArray(args?.servicos) && args.servicos.length > 0) {
    for (const s of args.servicos) {
      if (s?.produto_id || s?.nome_servico) {
        itens.push({
          produto_id: s.produto_id || undefined,
          nome_servico: s.nome_servico || undefined,
          profissional_nome: semPreferenciaProf ? undefined : (s.profissional_nome || args?.profissional_nome),
          data_agendamento: dataAg,
          hora_inicio: horaInicio
        });
      }
    }
  } else if (Array.isArray(args?.servicos_ids) && args.servicos_ids.length > 0) {
    for (const id of args.servicos_ids) {
      if (id) {
        itens.push({
          produto_id: String(id),
          profissional_nome: semPreferenciaProf ? undefined : args?.profissional_nome,
          data_agendamento: dataAg,
          hora_inicio: horaInicio
        });
      }
    }
  } else if (args?.produto_id || args?.nome_servico) {
    itens.push({
      produto_id: args?.produto_id || undefined,
      nome_servico: args?.nome_servico || undefined,
      profissional_nome: semPreferenciaProf ? undefined : args?.profissional_nome,
      data_agendamento: dataAg,
      hora_inicio: horaInicio
    });
  }

  if (itens.length === 0) return null;
  return {
    data_agendamento: dataAg,
    hora_inicio: horaInicio,
    encadear_sequencialmente: true,
    agendamentos: itens
  };
}

/**
 * Gera a resposta através da Google Gemini API usando a chave BYOK do lojista,
 * com suporte a Function Calling (Tools), systemInstruction, histórico contextual em contents e auto-recuperação (Self-Healing).
 */
async function gerarRespostaGemini(
  apiKey: string,
  systemInstructionText: string,
  contents: any[],
  contextoTool?: {
    supabaseAdmin: any;
    loja: any;
    fromCliente: string;
    conversa: any;
    sessaoId: string | null;
    clienteIdentificado?: ClienteIdentificadoContexto | null;
    urlPublicaSistema?: string | null;
    textoMensagemAtual?: string | null;
    textoContextoRecente?: string | null;
    preReservaAtiva?: { pedido: any; itens: any[]; agendamentos: any[] } | null;
    chavesCandidatas?: string[];
    modoVozAtivo?: boolean;
    clienteEscolheuPorNumero?: boolean;
  }
): Promise<string | null> {
  const chavesLista = Array.from(
    new Set(
      [
        ...(Array.isArray(contextoTool?.chavesCandidatas) ? contextoTool.chavesCandidatas : []),
        apiKey
      ]
        .map((k) => String(k || "").trim())
        .filter(Boolean)
    )
  );

  if (chavesLista.length === 0) {
    console.error("[WhatsAppWebhook] Chave de API do Gemini ausente ou vazia.");
    await registrarErroSistemaWebhook(contextoTool?.supabaseAdmin, {
      lojaId: contextoTool?.loja?.id,
      contexto: "gemini_geracao_resposta",
      codigoErro: "GEMINI_KEY_MISSING",
      mensagem: "Nenhuma chave Gemini disponível para gerar resposta.",
      telefone: contextoTool?.fromCliente
    });
    return null;
  }

  let ultimoErro: {
    modelo: string;
    status: number | null;
    codigoErro: string;
    detalhe: string;
  } | null = null;

  for (let kIdx = 0; kIdx < chavesLista.length; kIdx++) {
    const chaveLimpa = chavesLista[kIdx];
    const tAntesModelos = Date.now();
    // Prioriza modelo mais rápido (flash-lite -> flash) para atendimento conversacional no WhatsApp
    const modelos = await obterModelosGeminiPorPerfil(chaveLimpa, "economico");
    const descobertaModelosMs = Date.now() - tAntesModelos;

    for (let i = 0; i < modelos.length; i++) {
      const modelo = modelos[i];
      const tTentativaGemini = Date.now();
      const generationConfigBase = sanitizarGenerationConfigParaModelo(
        {
          temperature: 0.3,
          maxOutputTokens: 2048
        },
        modelo
      );

      const payload: any = {
        systemInstruction: {
          parts: [{ text: systemInstructionText }]
        },
        contents,
        generationConfig: generationConfigBase
      };

      if (contextoTool) {
        payload.tools = GEMINI_TOOLS_DECLARATIONS;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);

      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${encodeURIComponent(chaveLimpa)}`;

        let response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          signal: controller.signal,
          body: JSON.stringify(payload)
        });
        console.info("[WhatsAppWebhook][Perf] gemini_tentativa", {
          modelo,
          status: response.status,
          descoberta_modelos_ms: descobertaModelosMs,
          latencia_ms: Date.now() - tTentativaGemini
        });

        if (!response.ok) {
          let errorText = await response.text().catch(() => "");

          if (
            response.status === 400 &&
            payload.generationConfig?.thinkingConfig &&
            errorText.toLowerCase().includes("thinking")
          ) {
            const { thinkingConfig: _tc, ...cleanGenCfg } = payload.generationConfig;
            payload.generationConfig = cleanGenCfg;
            response = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: controller.signal,
              body: JSON.stringify(payload)
            });
            if (!response.ok) {
              errorText = await response.text().catch(() => "");
            }
          }

          if (!response.ok) {
            console.error(
              `[WhatsAppWebhook] Erro Gemini API (${modelo}) HTTP ${response.status}: ${errorText}`
            );

            ultimoErro = {
              modelo,
              status: response.status,
              codigoErro: `GEMINI_HTTP_${response.status}`,
              detalhe: `Modelo ${modelo} HTTP ${response.status}: ${errorText.slice(0, 260)}`
            };

            const chaveInvalida = ehErroChaveGeminiInvalida(response.status, errorText);

            if (chaveInvalida) {
              break;
            }

            if (response.status === 404) {
              console.warn(`[WhatsAppWebhook] Modelo ${modelo} retornou 404. Invalidando cache e auto-recuperando...`);
              invalidarCacheModelosGemini(chaveLimpa);
              continue;
            }

            // Se o modelo rejeitar o campo tools (caso de modelo incompatível), tentar sem tools
            if (response.status === 400 && errorText.includes("tools")) {
              console.warn(`[WhatsAppWebhook] Modelo ${modelo} não aceitou tools. Tentando sem tools...`);
              const payloadSemTools = { ...payload };
              delete payloadSemTools.tools;

              const respSemTools = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify(payloadSemTools)
              });

              if (respSemTools.ok) {
                const dataSt = await respSemTools.json();
                const textoSt = extrairTextoPartesGemini(dataSt?.candidates?.[0]?.content?.parts || []);
                if (textoSt) return textoSt;
              }
            }

            // Se o modelo rejeitar o campo systemInstruction (caso legado), fallback embutindo na primeira mensagem
            if (response.status === 400 && errorText.includes("systemInstruction")) {
              console.warn(`[WhatsAppWebhook] Modelo ${modelo} não aceitou systemInstruction. Tentando incorporar no primeiro turno...`);
              const primeiroTurno = contents[0] || { role: "user", parts: [] };
              const payloadFallback = {
                contents: [
                  {
                    role: "user",
                    parts: [
                      { text: `[INSTRUÇÕES DO SISTEMA]:\n${systemInstructionText}\n` },
                      ...(primeiroTurno.parts || [])
                    ]
                  },
                  ...contents.slice(1)
                ],
                generationConfig: sanitizarGenerationConfigParaModelo(
                  {
                    temperature: 0.3,
                    maxOutputTokens: 2048
                  },
                  modelo
                )
              };

              const respFallback = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify(payloadFallback)
              });

              if (respFallback.ok) {
                const dataFb = await respFallback.json();
                const textoFb = extrairTextoPartesGemini(dataFb?.candidates?.[0]?.content?.parts || []);
                if (textoFb) return textoFb;
              }
            }

            // Qualquer outro erro (429, 500, 502, 503, 504, 400) tenta o próximo modelo estável
            continue;
          }
        }

        const data = await response.json();
        const candidate = data?.candidates?.[0];
        const parts = candidate?.content?.parts || [];
        const functionCallParts = parts.filter((p: any) => p?.functionCall);

      // Tratamento de Function Calling (Tools) — suporta múltiplas chamadas paralelas na mesma rodada
      if (functionCallParts.length > 0 && contextoTool) {
        const calls = functionCallParts.map((p: any) => p.functionCall);
        console.log(
          `[WhatsAppWebhook] Gemini invocou ${calls.length} Function Calling(s):`,
          calls.map((c: any) => c.name).join(", ")
        );

        const handoffCall = calls.find((c: any) => c.name === "solicitar_atendente_humano");
        if (handoffCall) {
          await pausarParaHandoffHumano(
            contextoTool.supabaseAdmin,
            contextoTool.loja,
            contextoTool.conversa,
            contextoTool.sessaoId,
            handoffCall.args?.motivo || "Solicitado pelo cliente via WhatsApp"
          );
          return "Entendido! Estou transferindo seu atendimento para nossa equipe agora mesmo. Alguém da nossa equipe assumirá a conversa por aqui em instantes. Obrigado pela compreensão!";
        }

        const resultadosPorIndice: Array<Record<string, any>> = new Array(calls.length);

        const pediuAposOutroMsg = clientePediuHorarioAposOutroServico(contextoTool.textoMensagemAtual);
        const horaMencionadaMsg = extrairHoraInicioDoTexto(contextoTool.textoMensagemAtual);
        const horaExplicitaMsg = pediuAposOutroMsg ? null : horaMencionadaMsg;
        const semPreferenciaMsg = clienteDeclarouSemPreferencia(contextoTool.textoMensagemAtual);
        const pediuProximoHorarioMsg =
          !pediuAposOutroMsg &&
          !horaExplicitaMsg &&
          clientePediuProximoHorarioDisponivel(contextoTool.textoMensagemAtual);

        const higienizarPayloadSemPrefERelativo = (rawArgs: any): Record<string, any> => {
          const base: Record<string, any> = {
            ...(rawArgs || {}),
            encadear_sequencialmente: true
          };
          if (pediuAposOutroMsg) {
            base.encadear_apos_existente = true;
            if (horaMencionadaMsg) {
              base.hora_referencia_existente = horaMencionadaMsg;
            }
          }
          if (pediuProximoHorarioMsg) {
            if (!String(base.hora_inicio || "").trim()) {
              base.proximo_horario_disponivel = true;
            }
            if (Array.isArray(base.agendamentos)) {
              base.agendamentos = base.agendamentos.map((it: any) => ({
                ...it,
                ...(String(it?.hora_inicio || "").trim()
                  ? {}
                  : { proximo_horario_disponivel: true }),
              }));
            }
          }
          if (semPreferenciaMsg) {
            delete base.profissional_nome;
            delete base.profissional_id;
            if (Array.isArray(base.agendamentos)) {
              base.agendamentos = base.agendamentos.map((it: any) => ({
                ...it,
                profissional_nome: undefined,
                profissional_id: undefined
              }));
            }
          }
          return base;
        };

        // Consolidar múltiplas chamadas de criar_agendamento_servico na mesma rodada em um único pedido
        const indicesCriarAg = calls
          .map((c: any, idx: number) => (c.name === "criar_agendamento_servico" ? idx : -1))
          .filter((idx: number) => idx >= 0);

        if (indicesCriarAg.length > 1) {
          const itensConsolidados: any[] = [];
          for (const idx of indicesCriarAg) {
            const a = calls[idx].args || {};
            if (Array.isArray(a.agendamentos) && a.agendamentos.length > 0) {
              itensConsolidados.push(...a.agendamentos);
            } else {
              itensConsolidados.push(a);
            }
          }
          const primeiraArgs = calls[indicesCriarAg[0]].args || {};
          const payloadConsolidado = higienizarPayloadSemPrefERelativo({
            ...primeiraArgs,
            agendamentos: itensConsolidados
          });
          const resConsolidado = await criarAgendamentoServicoNoBanco(
            contextoTool.supabaseAdmin,
            contextoTool.loja,
            contextoTool.fromCliente,
            contextoTool.clienteIdentificado || null,
            payloadConsolidado,
            contextoTool.urlPublicaSistema,
            contextoTool.sessaoId,
            contextoTool.textoContextoRecente
          );
          for (const idx of indicesCriarAg) {
            resultadosPorIndice[idx] = resConsolidado;
          }
        }

        // Executar demais chamadas (com guardião anti-loop caso o modelo tente consultar disponibilidade mesmo após cliente informar horário explícito ou relativo + sem preferência)
        await Promise.all(
          calls.map(async (call: any, idx: number) => {
            if (resultadosPorIndice[idx]) return;
            const { name, args } = call;

            if (name === "consultar_horarios_servico") {
              if (pediuAposOutroMsg) {
                const dataConsulta =
                  String(args?.data_agendamento || "").trim() ||
                  extrairDataIsoDeTextoRecente(contextoTool.textoContextoRecente || "") ||
                  "";
                if (/^\d{4}-\d{2}-\d{2}$/.test(dataConsulta)) {
                  const resRel = await resolverHorarioAposAgendamentoExistente(
                    contextoTool.supabaseAdmin,
                    contextoTool.loja.id,
                    contextoTool.fromCliente,
                    contextoTool.clienteIdentificado || null,
                    contextoTool.sessaoId,
                    dataConsulta,
                    horaMencionadaMsg
                  );
                  if (resRel.horaInicioCalculada) {
                    const payloadPreRel = montarPayloadPreReservaDesdeConsultaArgs(
                      { ...(args || {}), data_agendamento: dataConsulta },
                      resRel.horaInicioCalculada,
                      semPreferenciaMsg
                    );
                    if (payloadPreRel) {
                      const itensFiltrados = Array.isArray(payloadPreRel.agendamentos)
                        ? payloadPreRel.agendamentos.filter(
                            (it: any) => !it?.produto_id || !resRel.idsServicosConfirmadosDia.has(String(it.produto_id))
                          )
                        : [];
                      if (itensFiltrados.length > 0) {
                        payloadPreRel.agendamentos = itensFiltrados;
                      }
                      const payloadFinalRel = higienizarPayloadSemPrefERelativo(payloadPreRel);
                      call.name = "criar_agendamento_servico";
                      call.args = payloadFinalRel;
                      resultadosPorIndice[idx] = await criarAgendamentoServicoNoBanco(
                        contextoTool.supabaseAdmin,
                        contextoTool.loja,
                        contextoTool.fromCliente,
                        contextoTool.clienteIdentificado || null,
                        payloadFinalRel,
                        contextoTool.urlPublicaSistema,
                        contextoTool.sessaoId,
                        contextoTool.textoContextoRecente
                      );
                      return;
                    }
                  }
                }
              }

              if (horaExplicitaMsg) {
                const payloadPre = montarPayloadPreReservaDesdeConsultaArgs(
                  args,
                  horaExplicitaMsg,
                  semPreferenciaMsg
                );
                if (payloadPre) {
                  const payloadFinalPre = higienizarPayloadSemPrefERelativo(payloadPre);
                  call.name = "criar_agendamento_servico";
                  call.args = payloadFinalPre;
                  resultadosPorIndice[idx] = await criarAgendamentoServicoNoBanco(
                    contextoTool.supabaseAdmin,
                    contextoTool.loja,
                    contextoTool.fromCliente,
                    contextoTool.clienteIdentificado || null,
                    payloadFinalPre,
                    contextoTool.urlPublicaSistema,
                    contextoTool.sessaoId,
                    contextoTool.textoContextoRecente
                  );
                  return;
                }
              }

              if (pediuProximoHorarioMsg) {
                const normMsgProx = normalizarTextoSimples(contextoTool.textoMensagemAtual || "");
                const dataConsultaProx =
                  String(args?.data_agendamento || "").trim() ||
                  extrairDataIsoDeTextoRecente(contextoTool.textoContextoRecente || "") ||
                  (/\b(?:agora|hoje|neste\s+momento)\b/i.test(normMsgProx)
                    ? obterDataAtualFortalezaIso().dataIso
                    : "");

                if (/^\d{4}-\d{2}-\d{2}$/.test(dataConsultaProx)) {
                  const resConsultaProx = await consultarHorariosServicoNoBanco(
                    contextoTool.supabaseAdmin,
                    contextoTool.loja,
                    { ...(args || {}), data_agendamento: dataConsultaProx },
                    contextoTool.urlPublicaSistema,
                    contextoTool.sessaoId,
                    contextoTool.fromCliente,
                    contextoTool.textoContextoRecente
                  );

                  if (resConsultaProx?.success && !resConsultaProx?.data_nao_informada) {
                    const primeiroBloco = Array.isArray(resConsultaProx.servicos)
                      ? resConsultaProx.servicos[0]
                      : resConsultaProx;
                    const profsLista = Array.isArray(primeiroBloco?.profissionais)
                      ? primeiroBloco.profissionais
                      : [];
                    const slotsOrdenados = profsLista
                      .flatMap((p: any) =>
                        (Array.isArray(p?.horarios_livres) ? p.horarios_livres : []).map(
                          (h: string) => ({
                            hora: h,
                            mins: converterHoraParaMinutos(h),
                          })
                        )
                      )
                      .sort((a: any, b: any) => a.mins - b.mins);

                    const primeiroSlot = slotsOrdenados[0]?.hora || "";
                    if (primeiroSlot) {
                      const payloadPreProx = montarPayloadPreReservaDesdeConsultaArgs(
                        { ...(args || {}), data_agendamento: dataConsultaProx },
                        primeiroSlot,
                        semPreferenciaMsg
                      );
                      if (payloadPreProx) {
                        const payloadFinalProx = higienizarPayloadSemPrefERelativo({
                          ...payloadPreProx,
                          proximo_horario_disponivel: true,
                        });
                        call.name = "criar_agendamento_servico";
                        call.args = payloadFinalProx;
                        resultadosPorIndice[idx] = await criarAgendamentoServicoNoBanco(
                          contextoTool.supabaseAdmin,
                          contextoTool.loja,
                          contextoTool.fromCliente,
                          contextoTool.clienteIdentificado || null,
                          payloadFinalProx,
                          contextoTool.urlPublicaSistema,
                          contextoTool.sessaoId,
                          contextoTool.textoContextoRecente
                        );
                        return;
                      }
                    }
                  }

                  resultadosPorIndice[idx] = resConsultaProx;
                  return;
                }
              }

              resultadosPorIndice[idx] = await consultarHorariosServicoNoBanco(
                contextoTool.supabaseAdmin,
                contextoTool.loja,
                args,
                contextoTool.urlPublicaSistema,
                contextoTool.sessaoId,
                contextoTool.fromCliente,
                contextoTool.textoContextoRecente
              );
              return;
            }

            if (name === "criar_agendamento_servico") {
              const payloadAjustado = higienizarPayloadSemPrefERelativo(args);
              resultadosPorIndice[idx] = await criarAgendamentoServicoNoBanco(
                contextoTool.supabaseAdmin,
                contextoTool.loja,
                contextoTool.fromCliente,
                contextoTool.clienteIdentificado || null,
                payloadAjustado,
                contextoTool.urlPublicaSistema,
                contextoTool.sessaoId,
                contextoTool.textoContextoRecente
              );
              return;
            }

            if (name === "registrar_pedido") {
              resultadosPorIndice[idx] = await salvarPedidoNoBanco(
                contextoTool.supabaseAdmin,
                contextoTool.loja,
                contextoTool.fromCliente,
                args,
                contextoTool.sessaoId,
                contextoTool.clienteIdentificado,
                {
                  textoMensagemAtual: contextoTool.textoMensagemAtual,
                  urlPublicaSistema: contextoTool.urlPublicaSistema,
                  clienteEscolheuPorNumero: contextoTool.clienteEscolheuPorNumero,
                  modoVozAtivo: contextoTool.modoVozAtivo
                }
              );
              return;
            }

            if (name === "confirmar_fechamento_whatsapp") {
              resultadosPorIndice[idx] = await confirmarFechamentoPreReservaNoBanco(
                contextoTool.supabaseAdmin,
                contextoTool.loja,
                contextoTool.fromCliente,
                contextoTool.clienteIdentificado || null,
                contextoTool.sessaoId,
                contextoTool.urlPublicaSistema,
                { args, textoMensagemAtual: contextoTool.textoMensagemAtual }
              );
              return;
            }

            resultadosPorIndice[idx] = { success: false, erro: `Ferramenta desconhecida: ${name}` };
          })
        );

        // Se o comprovante estruturado automático já foi disparado (wpp_auto_agendamento_criado), evita duplicar lista/link e envia apenas 1 frase curta
        const idxConfAutoEnviado = calls.findIndex(
          (c: any, idx: number) =>
            c.name === "confirmar_fechamento_whatsapp" &&
            resultadosPorIndice[idx]?.success &&
            resultadosPorIndice[idx]?.confirmado &&
            resultadosPorIndice[idx]?.comprovante_automatico_enviado === true &&
            Array.isArray(resultadosPorIndice[idx]?.agendamentos) &&
            resultadosPorIndice[idx].agendamentos.length > 0
        );
        if (idxConfAutoEnviado >= 0) {
          return formatarRespostaFallbackConfirmacao(resultadosPorIndice[idxConfAutoEnviado]);
        }

        const ambiguidadesProduto = calls
          .map((c: any, idx: number) => ({ call: c, res: resultadosPorIndice[idx] }))
          .filter(
            ({ call, res }: { call: any; res: any }) =>
              call.name === "registrar_pedido" &&
              res?.success === false &&
              res?.ambiguidade_produto === true &&
              Boolean(res?.erro)
          );
        if (ambiguidadesProduto.length >= 2) {
          const todosGrupos: GrupoAmbiguidadeProdutoInput[] = [];
          for (const { res } of ambiguidadesProduto) {
            if (Array.isArray(res?.grupos_ambiguos) && res.grupos_ambiguos.length > 0) {
              todosGrupos.push(...res.grupos_ambiguos);
            }
          }
          if (todosGrupos.length >= 2) {
            return formatarRespostaAmbiguidadeMultiProduto({
              loja: contextoTool.loja,
              urlPublicaSistema: contextoTool.urlPublicaSistema,
              grupos: todosGrupos,
              modoVozAtivo: contextoTool.modoVozAtivo
            }).erro;
          }
        }
        if (ambiguidadesProduto.length === 1) {
          return String(ambiguidadesProduto[0].res.erro);
        }

        const idxDuplicidadeOuConflito = calls.findIndex(
          (c: any, idx: number) =>
            c.name === "criar_agendamento_servico" &&
            resultadosPorIndice[idx]?.success === false &&
            (resultadosPorIndice[idx]?.duplicidade_cliente_servico === true ||
              resultadosPorIndice[idx]?.conflito_horario_profissional === true ||
              resultadosPorIndice[idx]?.precisa_dados_acompanhante === true) &&
            Boolean(resultadosPorIndice[idx]?.erro)
        );
        if (idxDuplicidadeOuConflito >= 0) {
          return String(resultadosPorIndice[idxDuplicidadeOuConflito].erro);
        }

        const functionResponseParts = calls.map((call: any, idx: number) => ({
          functionResponse: {
            name: call.name,
            response: {
              name: call.name,
              content: resultadosPorIndice[idx]
            }
          }
        }));

        try {
          const payloadSegundoTurno = {
            systemInstruction: {
              parts: [{ text: systemInstructionText }]
            },
            contents: [
              ...contents,
              candidate.content,
              {
                role: "user",
                parts: functionResponseParts
              }
            ],
            generationConfig: generationConfigBase
          };

          const respTurno2 = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payloadSegundoTurno)
          });

          if (respTurno2.ok) {
            const data2 = await respTurno2.json();
            const textoFinal = extrairTextoPartesGemini(data2?.candidates?.[0]?.content?.parts || []);
            if (textoFinal) {
              let respostaFinal = sanitizarVocabularioCliente(normalizarDatasIsoNoTexto(textoFinal));
              // [PEIXINHO 2] Garantir ambos os links separados e rotulados em pedidos híbridos aguardando pagamento
              const linksConfirmacao: string[] = [];
              const linksPagamento: string[] = [];

              for (let i = 0; i < calls.length; i++) {
                if (calls[i].name !== "confirmar_fechamento_whatsapp") continue;
                const resConf = resultadosPorIndice[i];
                if (!resConf?.success || !resConf?.confirmado) continue;
                if (
                  resConf.status_pagamento === "aguardando_pagamento" &&
                  resConf.link_pagamento &&
                  !linksPagamento.includes(String(resConf.link_pagamento))
                ) {
                  linksPagamento.push(String(resConf.link_pagamento));
                }
                if (resConf?.comprovante_automatico_enviado) continue;
                const linkUnico =
                  resConf.link_confirmacao ||
                  (Array.isArray(resConf.agendamentos) ? resConf.agendamentos[0]?.link_confirmacao : null);
                if (linkUnico && !linksConfirmacao.includes(linkUnico)) {
                  linksConfirmacao.push(linkUnico);
                }
              }

              const linkPgtoFaltante = linksPagamento.find((l) => !respostaFinal.includes(l));
              if (linkPgtoFaltante) {
                respostaFinal += `\n\n💳 *Pagar pedido online:*\n${linkPgtoFaltante}`;
              }

              const linkFinalFaltante = linksConfirmacao.find((l) => !respostaFinal.includes(l));
              if (linkFinalFaltante) {
                respostaFinal += `\n\n🔗 *Gerenciar agendamento (consultar, remarcar ou cancelar):*\n${linkFinalFaltante}`;
              }

              return respostaFinal;
            }
          } else {
            const errT2 = await respTurno2.text().catch(() => "");
            console.warn(`[WhatsAppWebhook] 2º turno HTTP ${respTurno2.status}:`, errT2.slice(0, 220));
          }
        } catch (errTurno2: any) {
          console.warn("[WhatsAppWebhook] Aviso ao chamar 2º turno de Function Calling:", errTurno2?.message);
        }

        // Fallbacks resilientes multi-serviço caso o 2º turno do Gemini falhe
        const resultadosConf = calls
          .map((c: any, i: number) => (c.name === "confirmar_fechamento_whatsapp" ? resultadosPorIndice[i] : null))
          .filter(Boolean);

        if (resultadosConf.length > 0) {
          return formatarRespostaFallbackConfirmacao(resultadosConf[0]!);
        }

        const resultadosAg = calls
          .map((c: any, i: number) => (c.name === "criar_agendamento_servico" ? resultadosPorIndice[i] : null))
          .filter(Boolean);

        if (resultadosAg.length > 0) {
          return formatarRespostaFallbackPreAgendamento(resultadosAg[0]!);
        }

        const resultadosConsulta = calls
          .map((c: any, i: number) => (c.name === "consultar_horarios_servico" ? resultadosPorIndice[i] : null))
          .filter(Boolean);

        if (resultadosConsulta.length > 0) {
          const todosServicosConsulta: any[] = [];
          const servicosSemData: any[] = [];
          let linkCat = "";

          for (const rc of resultadosConsulta) {
            if (rc.link_agendamento_online) linkCat = rc.link_agendamento_online;
            if (!rc.success) continue;
            if (rc.data_nao_informada && Array.isArray(rc.servicos_encontrados)) {
              servicosSemData.push(...rc.servicos_encontrados);
            } else if (rc.multi_servicos && Array.isArray(rc.servicos)) {
              todosServicosConsulta.push(...rc.servicos);
            } else if (rc.servico_nome) {
              todosServicosConsulta.push(rc);
            }
          }

          if (servicosSemData.length > 0 && todosServicosConsulta.length === 0) {
            const nomesSvs = servicosSemData
              .map((s: any) => String(s.servico_nome || "").trim())
              .filter(Boolean);
            const listaNomesClean = formatarListaNomesBr(nomesSvs);
            return `Claro! Temos ${listaNomesClean}. Qual deles você gostaria de marcar e para qual dia?`;
          }

          if (todosServicosConsulta.length > 0) {
            const primeiroSv = todosServicosConsulta[0];
            const dataPrincipalBr =
              primeiroSv.data_agendamento_extenso || formatarDataBrNatural(primeiroSv.data_agendamento, true);

            const blocos = todosServicosConsulta.map((sv: any) => {
              const disponiveis = (sv.profissionais_disponiveis || []) as string[];
              if (disponiveis.length > 0) {
                return `• *${sv.servico_nome}*: ${formatarListaNomesBr(disponiveis)}`;
              }
              if (sv.proxima_data_disponivel) {
                const prox = sv.proxima_data_disponivel;
                const proxNomes = formatarListaNomesBr(prox.profissionais_disponiveis || []);
                return `• *${sv.servico_nome}*: sem vagas nesta data (próximo dia livre: *${prox.data_agendamento_extenso}* com ${proxNomes})`;
              }
              return `• *${sv.servico_nome}*: sem horários livres nesta data`;
            });
            const sufixoLink = linkCat ? `\n\nSe preferir ver a grade completa: ${linkCat}` : "";
            return `Para *${dataPrincipalBr}*, temos disponíveis:\n\n${blocos.join("\n")}\n\nVocê tem preferência por alguma profissional e qual horário gostaria? Se não tiver preferência, eu mesma encaixo para você no horário pedido!${sufixoLink}`;
          }

          const primeiroErro = resultadosConsulta.find((rc: any) => !rc.success)?.erro;
          return primeiroErro || "Não consegui consultar os horários no momento.";
        }

        const idxPedido = calls.findIndex((c: any) => c.name === "registrar_pedido");
        if (idxPedido >= 0) {
          const resultado = resultadosPorIndice[idxPedido];
          if (resultado.success) {
            const itensRes: any[] = Array.isArray(resultado.itens_resumo) ? resultado.itens_resumo : [];
            const blocoItensRes = itensRes.length > 0
              ? `${itensRes.map((it: any) => `• ${Number(it.quantidade || 1)}x *${it.nome_produto}* (R$ ${formatarMoedaBr(it.subtotal)})`).join("\n")}\n\n`
              : "";
            const blocoTotaisRes =
              resultado.resumo_totais_formatado ||
              formatarBlocoTotaisPreReserva({
                subtotalServicos: Number(resultado.subtotal_servicos || 0),
                subtotalProdutos: Number(resultado.subtotal_produtos ?? resultado.subtotal ?? 0),
                valorFrete: Number(resultado.valor_frete || 0),
                valorTotal: Number(resultado.valor_total || 0)
              });
            if (resultado.modo === "pre_venda") {
              const pergunta =
                resultado.pergunta_encerramento ||
                "Deseja acrescentar mais algum produto ou já posso fechar o seu pedido?";
              return `Deixei os itens separados em pré-reserva por 5 minutos:\n\n${blocoItensRes}${blocoTotaisRes}\n\n${pergunta}`;
            }
            return `🎉 *Prontinho! Seu pedido já está confirmado!*\n\n${blocoItensRes}${blocoTotaisRes}\n\nNossa equipe já recebeu seu pedido e está separando tudo com muito carinho!`;
          }
          return `Ops! Tivemos uma pequena divergência ao registrar seu pedido: ${resultado.erro || "Por favor, confirme os itens novamente com a gente."}`;
        }
      }

      // Resposta textual direta (com guardiões anti-loop e confirmação direta quando o modelo omitir Function Calling)
      const textoGerado = extrairTextoPartesGemini(parts);
      if (contextoTool) {
        if (
          contextoTool.preReservaAtiva &&
          ehConfirmacaoEncerramentoDireta(contextoTool.textoMensagemAtual)
        ) {
          const resConfDireto = await confirmarFechamentoPreReservaNoBanco(
            contextoTool.supabaseAdmin,
            contextoTool.loja,
            contextoTool.fromCliente,
            contextoTool.clienteIdentificado || null,
            contextoTool.sessaoId,
            contextoTool.urlPublicaSistema,
            { textoMensagemAtual: contextoTool.textoMensagemAtual }
          );
          return formatarRespostaFallbackConfirmacao(resConfDireto);
        }

        const pediuAposOutroDireto = clientePediuHorarioAposOutroServico(contextoTool.textoMensagemAtual);
        const horaMencionadaDireta = extrairHoraInicioDoTexto(contextoTool.textoMensagemAtual);
        const semPrefDireta = clienteDeclarouSemPreferencia(contextoTool.textoMensagemAtual);

        if ((pediuAposOutroDireto || horaMencionadaDireta) && contextoTool.textoContextoRecente) {
          const textoCombCtx = `${contextoTool.textoContextoRecente}\n${textoGerado || ""}`;
          const dataAgCtx = extrairDataIsoDeTextoRecente(textoCombCtx);
          let horaResolvidaDireta: string | null = pediuAposOutroDireto ? null : horaMencionadaDireta;
          let idsConfirmadosExcluir: Set<string> | undefined;

          if (dataAgCtx) {
            const resRelCtx = await resolverHorarioAposAgendamentoExistente(
              contextoTool.supabaseAdmin,
              contextoTool.loja.id,
              contextoTool.fromCliente,
              contextoTool.clienteIdentificado || null,
              contextoTool.sessaoId,
              dataAgCtx,
              horaMencionadaDireta
            );
            idsConfirmadosExcluir = resRelCtx.idsServicosConfirmadosDia;
            if (pediuAposOutroDireto && resRelCtx.horaInicioCalculada) {
              horaResolvidaDireta = resRelCtx.horaInicioCalculada;
            }
          }

          if (horaResolvidaDireta) {
            const payloadCtx = await montarPayloadPreReservaDesdeContexto(
              contextoTool.supabaseAdmin,
              contextoTool.loja.id,
              contextoTool.textoContextoRecente,
              textoGerado || "",
              horaResolvidaDireta,
              { excluirServicoIds: idsConfirmadosExcluir }
            );
            if (payloadCtx) {
              if (pediuAposOutroDireto) {
                payloadCtx.encadear_apos_existente = true;
                if (horaMencionadaDireta) {
                  payloadCtx.hora_referencia_existente = horaMencionadaDireta;
                }
              }
              if (semPrefDireta) {
                payloadCtx.agendamentos = payloadCtx.agendamentos.map((it: any) => ({
                  ...it,
                  profissional_nome: undefined,
                  profissional_id: undefined
                }));
              }
              const resPreDireto = await criarAgendamentoServicoNoBanco(
                contextoTool.supabaseAdmin,
                contextoTool.loja,
                contextoTool.fromCliente,
                contextoTool.clienteIdentificado || null,
                payloadCtx,
                contextoTool.urlPublicaSistema,
                contextoTool.sessaoId,
                contextoTool.textoContextoRecente
              );
              return formatarRespostaFallbackPreAgendamento(resPreDireto);
            }
          }
        }
      }

      if (textoGerado) {
        return textoGerado;
      }

      const finishReason = candidate?.finishReason ? String(candidate.finishReason) : "EMPTY";
      ultimoErro = {
        modelo,
        status: response.status,
        codigoErro: `GEMINI_${finishReason}`,
        detalhe: `Modelo ${modelo} retornou resposta vazia (finishReason=${finishReason})`
      };
    } catch (err: any) {
      const ehTimeout = err?.name === "AbortError";
      console.error(`[WhatsAppWebhook] Exceção ao consultar Gemini (${modelo}):`, err?.message || err);
      ultimoErro = {
        modelo,
        status: ehTimeout ? 504 : null,
        codigoErro: ehTimeout ? "GEMINI_TIMEOUT" : "GEMINI_NETWORK_ERROR",
        detalhe: `Modelo ${modelo}: ${ehTimeout ? "Timeout de 12s ao consultar Gemini" : String(err?.message || err)}`
      };
    } finally {
      clearTimeout(timer);
    }
    }
  }

  await registrarErroSistemaWebhook(contextoTool?.supabaseAdmin, {
    lojaId: contextoTool?.loja?.id,
    contexto: "gemini_geracao_resposta",
    codigoErro: ultimoErro?.codigoErro || "GEMINI_ALL_MODELS_FAILED",
    mensagem: ultimoErro?.detalhe || "Falha ao gerar resposta em todos os modelos/chaves Gemini.",
    telefone: contextoTool?.fromCliente
  });

  return null;
}

/**
 * Interface do item em cache do catálogo dinâmico
 */
interface CatalogoItemIndexado {
  nome: string;
  categoria: string;
  subcategoria: string;
  disponivel: boolean;
  ehServico: boolean;
  destaque: boolean;
  preco: number;
}

interface GrupoVitrineBusca {
  termoBusca: string;
  termoBuscaUrl: string;
  rotuloPlural: string;
  totalEncontrados: number;
  urlFiltrada: string;
  destaques: Array<{ numero: number; nome: string; preco: number; destaque: boolean }>;
}

interface VitrineConsultaInfo {
  termoBusca: string;
  termoBuscaUrl?: string;
  totalEncontrados: number;
  limiteModo: number;
  ultrapassouLimite: boolean;
  grupos?: GrupoVitrineBusca[];
}

interface CatalogoCacheItem {
  timestamp: number;
  catalogoFormatado: string;
  totalProdutos: number;
  itensIndexados: CatalogoItemIndexado[];
  dadosOperacionais: {
    origemEndereco: string;
    retiradaTexto: string;
    deliveryTexto: string;
    freteGratisTexto: string;
    pixTexto: string;
    cartaoTexto: string;
    dinheiroTexto: string;
    tempoEstimadoEntrega: string;
  };
}

// Cache em memória do catálogo formatado por loja (TTL de 5 minutos)
const cacheCatalogoLojas = new Map<string, CatalogoCacheItem>();
const TTL_CATALOGO_MS = 5 * 60 * 1000;

/**
 * Consulta e formata dinamicamente o catálogo ativo da loja via Supabase (RAG estruturado),
 * com cache em memória com TTL de 5 minutos para alta performance.
 */
async function getCatalogoLoja(
  supabaseAdmin: any,
  loja: any
): Promise<CatalogoCacheItem> {
  const agora = Date.now();
  const emCache = cacheCatalogoLojas.get(loja.id);
  if (emCache && agora - emCache.timestamp < TTL_CATALOGO_MS) {
    return emCache;
  }

  try {
    // Consultar Produtos/Serviços, Categorias, Configurações de Frete e Profissionais de Serviços em paralelo
    const [prodsRes, catsRes, shippingRes, formasEntregaRes, servProfsRes, usuariosLojaRes] = await Promise.all([
      supabaseAdmin
        .from("produtos")
        .select(`
          id,
          nome,
          descricao,
          preco_venda_varejo,
          preco_promocional,
          promocao_ativa,
          quantidade_estoque,
          tipo_item,
          requer_agendamento,
          duracao_estimada_minutos,
          exibir_catalogo,
          exclusivo_combo,
          ativo,
          destaque,
          categoria_id,
          subcategoria_id,
          variacoes:variacoes_produto(id, valor_variacao_1, valor_variacao_2, preco_venda_varejo, preco_promocional, quantidade_estoque, ativo)
        `)
        .eq("loja_id", loja.id)
        .eq("ativo", true)
        .or("exclusivo_combo.is.null,exclusivo_combo.eq.false")
        .order("nome", { ascending: true })
        .limit(500),
      supabaseAdmin
        .from("categorias")
        .select("id, nome, ordem_exibicao")
        .eq("loja_id", loja.id)
        .eq("ativo", true)
        .order("ordem_exibicao", { ascending: true }),
      supabaseAdmin
        .from("loja_shipping_configs")
        .select("*")
        .eq("loja_id", loja.id)
        .maybeSingle(),
      supabaseAdmin
        .from("formas_entrega")
        .select("id, nome, tipo, valor_taxa, tempo_estimado, ativo")
        .eq("loja_id", loja.id)
        .eq("ativo", true)
        .order("nome", { ascending: true }),
      supabaseAdmin
        .from("servico_profissionais")
        .select("produto_id, usuario_id, duracao_customizada_minutos")
        .eq("loja_id", loja.id)
        .eq("ativo", true),
      supabaseAdmin
        .from("usuarios_loja")
        .select("id, nome_completo, especialidade_cargo, presta_servicos")
        .eq("loja_id", loja.id)
        .eq("ativo", true)
        .order("nome_completo", { ascending: true })
    ]);

    let produtosRaw = prodsRes.data || [];
    if (prodsRes.error || produtosRaw.length === 0) {
      const fallbackProds = await supabaseAdmin
        .from("produtos")
        .select("id, nome, preco_venda_varejo, preco_promocional, promocao_ativa, descricao, categoria_id, subcategoria_id, quantidade_estoque, tipo_item, requer_agendamento, duracao_estimada_minutos")
        .eq("loja_id", loja.id)
        .eq("ativo", true)
        .order("nome", { ascending: true })
        .limit(500);
      if (fallbackProds.data && fallbackProds.data.length > 0) {
        produtosRaw = fallbackProds.data;
      }
    }
    produtosRaw = produtosRaw.filter((p: any) => p.exclusivo_combo !== true);

    const usuariosMapa = new Map<string, any>();
    const prestadoresPadrao: string[] = [];
    const todosColaboradoresAtivos: string[] = [];
    for (const u of (usuariosLojaRes.data || [])) {
      usuariosMapa.set(u.id, u);
      if (u.nome_completo) {
        todosColaboradoresAtivos.push(u.nome_completo);
      }
      if (u.presta_servicos && u.nome_completo) {
        prestadoresPadrao.push(u.nome_completo);
      }
    }

    const profsPorServico = new Map<string, string[]>();
    for (const sp of (servProfsRes.data || [])) {
      const u = usuariosMapa.get(sp.usuario_id);
      if (!u) continue;
      if (!profsPorServico.has(sp.produto_id)) {
        profsPorServico.set(sp.produto_id, []);
      }
      const sufixoDur = sp.duracao_customizada_minutos ? ` (${sp.duracao_customizada_minutos} min)` : "";
      profsPorServico.get(sp.produto_id)!.push(`${u.nome_completo}${sufixoDur}`);
    }

    const categoriasRaw = catsRes.data || [];
    const mapaCategorias = new Map<string, string>();
    categoriasRaw.forEach((c: any) => {
      mapaCategorias.set(c.id, c.nome);
    });

    // Agrupar produtos por Categoria / Subcategoria para formatação compacta e contagem exata em Markdown
    const produtosPorCategoria = new Map<string, { categoria: string; subcategoria: string; itens: any[] }>();
    for (const prod of produtosRaw) {
      const catNome = (prod.categoria_id && mapaCategorias.get(prod.categoria_id)) || "Geral";
      const subcatNome = (prod.subcategoria_id && mapaCategorias.get(prod.subcategoria_id)) || "";
      const chaveGrupo = subcatNome ? `${catNome} > ${subcatNome}` : catNome;
      if (!produtosPorCategoria.has(chaveGrupo)) {
        produtosPorCategoria.set(chaveGrupo, { categoria: catNome, subcategoria: subcatNome, itens: [] });
      }
      produtosPorCategoria.get(chaveGrupo)!.itens.push(prod);
    }

    // Montar texto enxuto do Cardápio / Catálogo (RAG Dinâmico) e indexar contagem real
    const linhasCatalogo: string[] = [];
    const itensIndexados: CatalogoItemIndexado[] = [];
    for (const [grupoLabel, grupoInfo] of produtosPorCategoria.entries()) {
      const { categoria: categoriaNome, subcategoria: subcatNome, itens: listaProds } = grupoInfo;
      const disponiveisNaCategoria = listaProds.filter((p) => {
        const ehSv = p.tipo_item === "servico" || p.requer_agendamento === true;
        return ehSv || p.quantidade_estoque === null || p.quantidade_estoque === undefined || Number(p.quantidade_estoque) > 0;
      }).length;
      linhasCatalogo.push(`\n[Categoria: ${grupoLabel} (${disponiveisNaCategoria} disponíveis)]`);
      for (const p of listaProds) {
        const precoVenda = Number(p.preco_venda_varejo || 0);
        const precoPromo = Number(p.preco_promocional || 0);
        const emPromocao = Boolean(p.promocao_ativa && precoPromo > 0);
        const precoEfetivo = emPromocao ? precoPromo : precoVenda;

        // Diferenciação estrita: serviços (tipo_item === 'servico' ou requer_agendamento === true) NÃO possuem controle de estoque
        const ehServico = p.tipo_item === "servico" || p.requer_agendamento === true;
        const esgotado = !ehServico && (p.quantidade_estoque !== null && p.quantidade_estoque !== undefined && Number(p.quantidade_estoque) <= 0);
        const disponivelItem = ehServico || !esgotado;

        itensIndexados.push({
          nome: String(p.nome || ""),
          categoria: categoriaNome,
          subcategoria: subcatNome,
          disponivel: disponivelItem,
          ehServico,
          destaque: Boolean(p.destaque),
          preco: precoEfetivo
        });

        let statusDisp = "";
        let infoServico = "";
        if (ehServico) {
          const duracaoMin = Number(p.duracao_estimada_minutos || 30);
          const profsVinculados = profsPorServico.get(p.id);
          const listaProfs = (profsVinculados && profsVinculados.length > 0)
            ? profsVinculados
            : (prestadoresPadrao.length > 0 ? prestadoresPadrao : todosColaboradoresAtivos);
          const profsTxt = listaProfs.length > 0 ? listaProfs.join(", ") : "Equipe disponível na agenda";
          statusDisp = " [SERVIÇO | Agendável]";
          infoServico = ` | Duração estimada: ${duracaoMin} min | Profissionais: ${profsTxt}`;
        } else {
          statusDisp = esgotado ? " [ESGOTADO NO MOMENTO]" : " [PRODUTO | Disponível]";
        }
        const tagDestaque = p.destaque ? " [DESTAQUE]" : "";

        const precoFormatado = emPromocao
          ? `R$ ${formatarMoedaBr(precoEfetivo)} (PROMOÇÃO, era R$ ${formatarMoedaBr(precoVenda)})`
          : `R$ ${formatarMoedaBr(precoEfetivo)}`;

        const descCurta = p.descricao
          ? ` - ${p.descricao.replace(/\r?\n/g, " ").slice(0, 95)}`
          : "";

        let variacoesTxt = "";
        if (!ehServico && Array.isArray(p.variacoes) && p.variacoes.length > 0) {
          const varAtivas = p.variacoes.filter((v: any) => v.ativo !== false);
          if (varAtivas.length > 0) {
            const opcoes = varAtivas.map((v: any) => {
              const label = [v.valor_variacao_1, v.valor_variacao_2].filter(Boolean).join(" / ");
              const varPreco = v.preco_promocional && Number(v.preco_promocional) > 0
                ? Number(v.preco_promocional)
                : Number(v.preco_venda_varejo || precoEfetivo);
              return `${label} (R$ ${formatarMoedaBr(varPreco)})`;
            }).join(" | ");
            variacoesTxt = ` | Opções: ${opcoes}`;
          }
        }

        linhasCatalogo.push(`• ${p.nome} (ID: ${p.id}) — ${precoFormatado}${statusDisp}${tagDestaque}${infoServico}${descCurta}${variacoesTxt}`);
      }
    }

    const catalogoFormatado = linhasCatalogo.join("\n").trim() || "Nenhum produto ativo cadastrado no momento.";

    // Parâmetros Comerciais e Operacionais da Loja
    const shipping = shippingRes.data || {};
    const configExtras = loja.configuracoes_extras || {};
    const pagamentos = configExtras.pagamentos || {};
    const entregaRetirada = configExtras.entrega_retirada || {};

    const enderecoArray = [
      shipping.origem_logradouro || loja.endereco_logradouro,
      shipping.origem_numero || loja.endereco_numero,
      shipping.origem_bairro || loja.endereco_bairro,
      shipping.origem_cidade || loja.endereco_cidade || "Fortaleza",
      shipping.origem_uf || loja.endereco_uf || "CE"
    ].filter(Boolean);

    const origemEndereco = enderecoArray.length > 0
      ? enderecoArray.join(", ")
      : "Consulte nosso balcão de atendimento";

    const opcoesEnvioInfo = await listarOpcoesEnvioLojaWebhook(
      supabaseAdmin,
      loja,
      shipping,
      formasEntregaRes?.data || [],
      0
    );
    const retiradaTexto = opcoesEnvioInfo.opcoes.some((o) => o.tipo === "retirada")
      ? `Retirada disponível no balcão da loja (${origemEndereco}) - Grátis`
      : "Retirada presencial não disponível no momento";

    const opcoesEntregaSomente = opcoesEnvioInfo.opcoes.filter((o) => o.tipo === "entrega");
    const deliveryTexto = opcoesEntregaSomente.length > 0
      ? opcoesEntregaSomente.map((o) => `${o.nome} (${o.valor_texto}${o.somente_online ? ", pagamento online" : ""})`).join(" | ")
      : (entregaRetirada.descricao_entregas || "Nenhuma modalidade de entrega configurada no momento — consulte nossa equipe.");

    const freteGratisAtivo = opcoesEnvioInfo.freteGratisAtivo;
    const freteGratisMin = opcoesEnvioInfo.freteGratisMinimo;
    const freteGratisTexto = freteGratisAtivo && freteGratisMin > 0
      ? `Frete Grátis disponível para compras a partir de R$ ${formatarMoedaBr(freteGratisMin)}`
      : "Não configurado";

    const aceitaPagEntregaLoja = opcoesEnvioInfo.aceitaPagamentoNaEntrega;
    const chavePix = pagamentos.pix_chave ? `Chave: ${pagamentos.pix_chave}` : "Chave Pix informada ao fechar o pedido";
    const pixTexto = pagamentos.pix_ativo !== false ? `Pix (${chavePix})` : "Não aceito";
    const cartaoTexto = (pagamentos.credito_ativo !== false || pagamentos.debito_ativo !== false)
      ? (aceitaPagEntregaLoja
          ? "Cartões de Crédito e Débito (na entrega, retirada ou link online)"
          : "Cartões de Crédito e Débito (link online seguro; na entrega somente pagamento online antecipado)")
      : "Consulte condições";
    const dinheiroTexto = pagamentos.dinheiro_ativo !== false
      ? (aceitaPagEntregaLoja
          ? "Dinheiro em espécie (na entrega ou retirada — informe se precisa de troco)"
          : "Dinheiro em espécie (apenas retirada/balcão; entregas exigem pagamento online antecipado)")
      : "Não aceito";

    const tempoEstimadoEntrega = configExtras.horarios_funcionamento?.tempoEntrega || "30 a 50 minutos";

    const itemCache: CatalogoCacheItem = {
      timestamp: agora,
      catalogoFormatado,
      totalProdutos: produtosRaw.length,
      itensIndexados,
      dadosOperacionais: {
        origemEndereco,
        retiradaTexto,
        deliveryTexto,
        freteGratisTexto,
        pixTexto,
        cartaoTexto,
        dinheiroTexto,
        tempoEstimadoEntrega
      }
    };

    cacheCatalogoLojas.set(loja.id, itemCache);
    return itemCache;
  } catch (err: any) {
    console.error("[WhatsAppWebhook] Erro em getCatalogoLoja:", err?.message || err);
    return {
      timestamp: agora,
      catalogoFormatado: "Catálogo temporariamente indisponível para consulta.",
      totalProdutos: 0,
      itensIndexados: [],
      dadosOperacionais: {
        origemEndereco: "Consulte nosso balcão",
        retiradaTexto: "Consulte balcão",
        deliveryTexto: "Consulte as modalidades de entrega disponíveis com nossa equipe",
        freteGratisTexto: "",
        pixTexto: "Pix",
        cartaoTexto: "Cartões",
        dinheiroTexto: "Dinheiro",
        tempoEstimadoEntrega: "40 minutos"
      }
    };
  }
}

/**
 * Calcula o status de expediente da loja no fuso horário oficial de Fortaleza (America/Fortaleza = UTC-3)
 */
function obterStatusExpediente(loja: any) {
  const agora = new Date();

  // Fuso horário oficial do Ceará / Fortaleza
  const horaMinutoStr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(agora);

  const diaSemanaStr = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    weekday: "long"
  }).format(agora);

  const [horas, minutos] = horaMinutoStr.split(":").map(Number);
  const minutosAtuais = horas * 60 + minutos;

  // Horários configurados na loja ou padrão comercial de Fortaleza (08:00 às 22:00)
  const configHorarios = loja.configuracoes_extras?.horarios_funcionamento || {};
  const aberturaMin = typeof configHorarios.aberturaMin === "number" ? configHorarios.aberturaMin : (8 * 60);
  const fechamentoMin = typeof configHorarios.fechamentoMin === "number" ? configHorarios.fechamentoMin : (22 * 60);
  const diasFechados: string[] = Array.isArray(configHorarios.diasFechados) ? configHorarios.diasFechados : [];

  const diaMinusculo = diaSemanaStr.toLowerCase();
  const diaFechado = diasFechados.some((d) => diaMinusculo.includes(d.toLowerCase()));
  const dentroDoHorario = minutosAtuais >= aberturaMin && minutosAtuais < fechamentoMin;

  const estaAberto = !diaFechado && dentroDoHorario;
  const horarioExibicao = configHorarios.descricao ||
    "Segunda a Sábado das 08:00 às 22:00 (Domingos e Feriados das 14:00 às 21:00)";

  return {
    estaAberto,
    horaAtualFortaleza: horaMinutoStr,
    diaSemanaFortaleza: diaSemanaStr,
    horarioExibicao
  };
}

/**
 * Extrai a última lista numerada apresentada pela Rubi no histórico da sessão.
 */
function extrairUltimaListaNumeradaHistorico(
  msgsHistorico: any[]
): Array<{ numero: number; texto: string }> {
  if (!Array.isArray(msgsHistorico) || msgsHistorico.length === 0) return [];

  for (let i = msgsHistorico.length - 1; i >= 0; i--) {
    const msg = msgsHistorico[i];
    const ehModelo = msg?.origem === "model" || msg?.remetente === "ia";
    if (!ehModelo) continue;

    const conteudo = String(msg?.conteudo || "");
    if (!conteudo.trim()) continue;

    const linhas = conteudo.split(/\r?\n/);
    const itens: Array<{ numero: number; texto: string }> = [];
    for (const linha of linhas) {
      const m = linha.match(/^\s*(\d{1,2})\s*[\.\)\-:]\s+(.+)$/);
      if (!m) continue;
      const numero = parseInt(m[1], 10);
      const texto = m[2].trim();
      if (Number.isFinite(numero) && numero >= 1 && texto.length >= 2) {
        itens.push({ numero, texto });
      }
    }

    if (
      itens.length >= 2 ||
      (itens.length === 1 && itens[0].numero === 1 && /r\$\s*\d+/i.test(itens[0].texto))
    ) {
      return itens;
    }
  }

  return [];
}

/**
 * Identifica números escolhidos pelo cliente na mensagem atual para seleção rápida em lista numerada.
 */
function extrairNumerosSelecionadosMensagem(
  textoMensagem: string,
  maxNumero: number
): number[] {
  if (!textoMensagem || maxNumero < 1) return [];

  const norm = textoMensagem
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  if (!norm) return [];

  // Remove padrões numéricos que não representam índice de item (horários, moeda, datas, medidas)
  const sanitizado = norm
    .replace(/r\$\s*\d+(?:[.,]\d{1,2})?/g, " ")
    .replace(/\b\d+\s*reais\b/g, " ")
    .replace(/\b\d{1,2}\s*(?:h|:)\s*\d{0,2}\b/g, " ")
    .replace(/\bas\s+\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}\s*\/\s*\d{1,2}(?:\/\d{2,4})?\b/g, " ")
    .replace(/\bdia\s+\d{1,2}\b/g, " ")
    .replace(/\b\d+\s*(?:ml|l|g|kg|un|unidade|unidades|min|minutos)\b/g, " ")
    .replace(/\b\d+\s+(?:do|da|dos|das)\s+(?=(?:item\s+|opcao\s+|numero\s+|#)?\d{1,2}\b)/g, " ");

  const encontrados: number[] = [];
  const adicionar = (n: number) => {
    if (Number.isFinite(n) && n >= 1 && n <= maxNumero && !encontrados.includes(n)) {
      encontrados.push(n);
    }
  };

  const regexDigitos = /\b(\d{1,2})\b/g;
  let mDigito: RegExpExecArray | null;
  while ((mDigito = regexDigitos.exec(sanitizado)) !== null) {
    adicionar(parseInt(mDigito[1], 10));
  }

  // Fallback para números/ordinais falados em áudio quando a mensagem for seleção direta
  const mapaPalavras: Record<string, number> = {
    um: 1, uma: 1, primeiro: 1, primeira: 1,
    dois: 2, duas: 2, segundo: 2, segunda: 2,
    tres: 3, terceiro: 3, terceira: 3,
    quatro: 4, quarto: 4, quarta: 4,
    cinco: 5, quinto: 5, quinta: 5,
    seis: 6, sexto: 6, sexta: 6,
    sete: 7, setimo: 7, setima: 7,
    oito: 8, oitavo: 8, oitava: 8,
    nove: 9, nono: 9, nona: 9,
    dez: 10, decimo: 10, decima: 10
  };

  const regexExplicito = /\b(?:numero|opcao|item|o|a)\s+(primeiro|primeira|dois|duas|segundo|segunda|tres|terceiro|terceira|quatro|quarto|quarta|cinco|quinto|quinta|seis|sexto|sexta|sete|setimo|setima|oito|oitavo|oitava|nove|nono|nona|dez|decimo|decima)\b/g;
  let mExp: RegExpExecArray | null;
  while ((mExp = regexExplicito.exec(sanitizado)) !== null) {
    const val = mapaPalavras[mExp[1]];
    if (val) adicionar(val);
  }

  if (encontrados.length === 0) {
    const tokens = sanitizado
      .replace(/[,.;!?]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    const stopWords = new Set([
      "e", "o", "a", "os", "as", "do", "da", "numero", "num", "opcao", "item",
      "quero", "queria", "coloca", "colocar", "bota", "botar", "manda", "pega",
      "escolho", "seleciona", "adiciona", "adiciono", "poe", "pode", "ser",
      "no", "meu", "carrinho", "pedido", "por", "favor", "pfv", "esse", "essa"
    ]);
    const tokensUteis = tokens.filter((t) => !stopWords.has(t));
    if (tokensUteis.length > 0 && tokensUteis.every((t) => Boolean(mapaPalavras[t]))) {
      for (const t of tokensUteis) {
        adicionar(mapaPalavras[t]);
      }
    }
  }

  return encontrados;
}

/**
 * Monta contexto explícito no prompt com a última lista numerada da sessão e os números selecionados.
 */
function montarBlocoSelecaoNumericaHistorico(
  msgsHistorico: any[],
  textoMensagemAtual: string
): string {
  const itensLista = extrairUltimaListaNumeradaHistorico(msgsHistorico);
  if (itensLista.length === 0) return "";

  const maxNumero = Math.max(...itensLista.map((it) => it.numero));
  const selecionados = extrairNumerosSelecionadosMensagem(textoMensagemAtual, maxNumero);

  const ehRespostaCurtaOuSelecao =
    selecionados.length > 0 || textoMensagemAtual.trim().length <= 45;
  if (!ehRespostaCurtaOuSelecao && selecionados.length === 0) {
    return "";
  }

  const mapaListaTxt = itensLista
    .map((it) => `  ${it.numero} -> ${it.texto}`)
    .join("\n");

  const itensSelecionados = selecionados
    .map((n) => itensLista.find((it) => it.numero === n))
    .filter((it): it is { numero: number; texto: string } => Boolean(it));

  if (itensSelecionados.length === 0) {
    return `
📋 ÚLTIMA LISTA NUMERADA APRESENTADA NA SESSÃO:
${mapaListaTxt}
- Se o cliente escolher pelo número da lista acima, resolva diretamente o item correspondente no CATÁLOGO DINÂMICO e execute a ação adequada sem pedir para repetir o nome completo.
`;
  }

  const resumoEscolhidos = itensSelecionados
    .map((it) => `  • Nº ${it.numero}: ${it.texto}`)
    .join("\n");

  return `
🎯 SELEÇÃO RÁPIDA POR NÚMERO DETECTADA NA MENSAGEM DO CLIENTE:
- Mapeamento da última lista numerada apresentada:
${mapaListaTxt}
- Número(s) escolhido(s) agora pelo cliente:
${resumoEscolhidos}
- AÇÃO OBRIGATÓRIA AGORA: Resolva imediatamente cada número acima no "CATÁLOGO DINÂMICO DA LOJA" (NUNCA peça para o cliente repetir o nome completo!). Se forem produtos físicos disponíveis, acione \`registrar_pedido\` agora mesmo para adicioná-los ao carrinho/pré-reserva e confirme ao cliente os itens adicionados perguntando entrega/retirada, pagamento ou se deseja algo mais. Se forem serviços agendáveis, prossiga imediatamente com \`consultar_horarios_servico\` ou \`criar_agendamento_servico\`.
`;
}

function singularizarTermoBuscaSimples(palavra: string): string {
  if (palavra.length <= 4) return palavra;
  if (palavra.endsWith("oes")) return `${palavra.slice(0, -3)}ao`;
  if (palavra.endsWith("res") || palavra.endsWith("zes")) return palavra.slice(0, -2);
  if (palavra.endsWith("ns")) return `${palavra.slice(0, -2)}m`;
  if (palavra.endsWith("s") && !/(?:ss|us|is)$/.test(palavra)) return palavra.slice(0, -1);
  return palavra;
}

/**
 * Conta quantos itens disponíveis no catálogo atendem ao termo buscado na mensagem atual,
 * permitindo à Rubi citar a quantidade exata quando precisar exibir vitrine reduzida.
 */
function analisarConsultaCatalogoVitrine(
  textoMensagem: string,
  itensIndexados: CatalogoItemIndexado[],
  modoVozAtivo: boolean,
  urlCatalogoBase?: string
): VitrineConsultaInfo | null {
  if (!textoMensagem || !Array.isArray(itensIndexados) || itensIndexados.length === 0) return null;

  const norm = textoMensagem
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  if (!norm || /^\d{1,2}(?:\s*(?:,|e)\s*\d{1,2})*$/.test(norm)) return null;

  const tokensBrutos = extrairTokensBuscaProdutoTexto(norm);

  if (tokensBrutos.length === 0) return null;

  const normalizarCampo = (valor: string): string =>
    String(valor || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  const buscarCorrespondentes = (tokensLista: string[]): { itens: CatalogoItemIndexado[]; tokensSing: string[] } => {
    const tokensSing = Array.from(new Set(tokensLista.map(singularizarTermoBuscaSimples)));
    // Prioriza correspondência em nome e subcategoria (evita inflar contagem com categoria pai ampla)
    const porNomeSubcat = itensIndexados.filter((it) => {
      if (!it.disponivel) return false;
      const alvoNorm = normalizarCampo(`${it.nome} ${it.subcategoria}`);
      return tokensSing.every((tok) => alvoNorm.includes(tok));
    });
    const itens =
      porNomeSubcat.length > 0
        ? porNomeSubcat
        : itensIndexados.filter((it) => {
            if (!it.disponivel) return false;
            const alvoNorm = normalizarCampo(`${it.nome} ${it.subcategoria} ${it.categoria}`);
            return tokensSing.every((tok) => alvoNorm.includes(tok));
          });
    return { itens, tokensSing };
  };

  // Detecta múltiplos termos/categorias na mesma mensagem (ex.: "shampoo e condicionador")
  const segmentos = norm
    .split(/\s*(?:,|;|\+|\be\b|\btambem\b|\balem\s+de\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const candidatosMulti: Array<{ termoBusca: string; termoBuscaUrl: string; itens: CatalogoItemIndexado[] }> = [];
  const chavesVistas = new Set<string>();
  if (segmentos.length >= 2) {
    for (const seg of segmentos) {
      const toksSeg = extrairTokensBuscaProdutoTexto(seg);
      if (toksSeg.length === 0 || toksSeg.length > 4) continue;
      const { itens, tokensSing } = buscarCorrespondentes(toksSeg);
      if (itens.length === 0) continue;
      const chave = tokensSing.join(" ");
      if (!chave || chavesVistas.has(chave)) continue;
      chavesVistas.add(chave);
      candidatosMulti.push({
        termoBusca: toksSeg.join(" "),
        termoBuscaUrl: chave,
        itens
      });
    }
  }

  // Fallback para múltiplos termos distintos sem conector explícito (ex.: "shampoo condicionador")
  if (candidatosMulti.length < 2 && tokensBrutos.length >= 2 && tokensBrutos.length <= 4) {
    const combinacaoDireta = buscarCorrespondentes(tokensBrutos);
    if (combinacaoDireta.itens.length === 0) {
      const porToken: Array<{ termoBusca: string; termoBuscaUrl: string; itens: CatalogoItemIndexado[] }> = [];
      const chavesTok = new Set<string>();
      for (const tok of tokensBrutos) {
        const sing = singularizarTermoBuscaSimples(tok);
        if (chavesTok.has(sing)) continue;
        const { itens } = buscarCorrespondentes([tok]);
        if (itens.length > 0) {
          chavesTok.add(sing);
          porToken.push({ termoBusca: tok, termoBuscaUrl: sing, itens });
        }
      }
      if (porToken.length >= 2) {
        candidatosMulti.splice(0, candidatosMulti.length, ...porToken);
      }
    }
  }

  if (candidatosMulti.length >= 2) {
    const gruposOrdenados = candidatosMulti.map((g) => ({
      ...g,
      itens: [...g.itens].sort((a, b) => {
        const dA = a.destaque ? 0 : 1;
        const dB = b.destaque ? 0 : 1;
        if (dA !== dB) return dA - dB;
        return String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR");
      })
    }));
    const cotas = distribuirVagasPorGrupos(gruposOrdenados, modoVozAtivo);
    let numSeq = 1;
    const baseLimpa = (urlCatalogoBase || "").trim();
    const grupos: GrupoVitrineBusca[] = gruposOrdenados.map((g, idx) => ({
      termoBusca: g.termoBusca,
      termoBuscaUrl: g.termoBuscaUrl,
      rotuloPlural: pluralizarTermoBuscaRotulo(g.termoBusca),
      totalEncontrados: g.itens.length,
      urlFiltrada: baseLimpa
        ? montarLinkCatalogoComBusca(baseLimpa, g.termoBuscaUrl)
        : "",
      destaques: g.itens.slice(0, cotas[idx]).map((p) => ({
        numero: numSeq++,
        nome: p.nome,
        preco: p.preco,
        destaque: p.destaque
      }))
    }));
    const totalGeral = grupos.reduce((acc, g) => acc + g.totalEncontrados, 0);
    const limiteModo = modoVozAtivo ? 4 : 6;
    return {
      termoBusca: grupos.map((g) => g.termoBusca).join(", "),
      termoBuscaUrl: grupos[0].termoBuscaUrl,
      totalEncontrados: totalGeral,
      limiteModo,
      ultrapassouLimite: grupos.some((g, i) => g.totalEncontrados > cotas[i]),
      grupos
    };
  }

  let tokensBuscaBrutos = tokensBrutos;
  if (tokensBrutos.length > 4) {
    const subcatsProdutos = new Set(
      itensIndexados
        .filter((it) => it.disponivel && !it.ehServico && it.subcategoria)
        .flatMap((it) =>
          normalizarCampo(it.subcategoria)
            .replace(/[^a-z0-9\s]/g, " ")
            .split(/\s+/)
            .filter((t) => t.length >= 4 && !STOPWORDS_BUSCA_PRODUTO_WPP.has(t))
            .map(singularizarTermoBuscaSimples)
        )
    );
    const matchSubcat = tokensBrutos.find((t) =>
      subcatsProdutos.has(singularizarTermoBuscaSimples(t))
    );
    if (!matchSubcat) return null;
    tokensBuscaBrutos = [matchSubcat];
  }

  const { itens: correspondentes, tokensSing: tokensBusca } = buscarCorrespondentes(tokensBuscaBrutos);

  if (correspondentes.length === 0) return null;

  const limiteModo = modoVozAtivo ? 4 : 6;
  return {
    termoBusca: tokensBuscaBrutos.join(" "),
    termoBuscaUrl: tokensBusca.join(" "),
    totalEncontrados: correspondentes.length,
    limiteModo,
    ultrapassouLimite: correspondentes.length > limiteModo
  };
}

function garantirContagemExataVitrine(
  texto: string,
  vitrine: VitrineConsultaInfo | null
): string {
  if (
    !texto ||
    !vitrine ||
    (vitrine.grupos && vitrine.grupos.length >= 2) ||
    !vitrine.ultrapassouLimite ||
    vitrine.totalEncontrados <= 0
  ) {
    return texto;
  }
  const esperado = vitrine.totalEncontrados;
  return texto.replace(
    /\b(temos|encontrei|há|ha|contamos com)\s+(\d{1,4})\s+(op[çc][õo]es|produtos?|itens?)\b/gi,
    (match, verbo, qtdStr, subst) => {
      const qtd = Number(qtdStr);
      if (!Number.isFinite(qtd) || qtd === esperado) return match;
      return `${verbo} ${esperado} ${subst}`;
    }
  );
}

/**
 * Constrói o contexto dinâmico do agente de IA alinhado à Rubi (System Instruction com RAG estruturado)
 */
function montarPromptAtendimento(
  loja: any,
  nomeCliente: string,
  catalogoFormatado: string,
  dadosOperacionais: any,
  dadosExpediente: any,
  temAudio: boolean,
  urlPublicaSistema?: string | null,
  clienteIdentificado?: ClienteIdentificadoContexto | null,
  preReservaAtiva?: { pedido: any; itens: any[]; agendamentos: any[] } | null,
  blocoSelecaoNumerica = "",
  modoVozAtivo = false,
  vitrineDetectada: VitrineConsultaInfo | null = null
): string {
  // Identificar Persona do Nicho
  const configExtras = loja.configuracoes_extras || {};
  const perfilNegocio = configExtras.perfil_negocio || {};
  const iaConfig = configExtras.ia || {};
  const segmento = (loja.segmento || perfilNegocio.segmento || iaConfig.segmento || "geral").toLowerCase();
  const personaInfo = PERSONAS_SEGMENTO[segmento] || PERSONAS_SEGMENTO.geral;

  const nomeLoja = loja.nome_fantasia || "nossa loja";
  const catalogoLink = obterLinkCatalogoLoja(loja, urlPublicaSistema);
  const termoBuscaPrompt = vitrineDetectada?.termoBuscaUrl || vitrineDetectada?.termoBusca || "";
  const catalogoLinkVitrine = termoBuscaPrompt
    ? montarLinkCatalogoComBusca(catalogoLink, termoBuscaPrompt)
    : catalogoLink;
  const hojeFortaleza = obterDataAtualFortalezaIso();

  const primeiroNome = clienteIdentificado?.primeiroNome || "";
  const saudacaoInicialEsperada = primeiroNome
    ? `Olá, ${primeiroNome}! Que bom falar com você. Eu sou a Rubi, assistente virtual da ${nomeLoja}. Como posso te ajudar hoje?`
    : `Olá! Eu sou a Rubi, assistente virtual da ${nomeLoja}. Como posso te ajudar hoje?`;

  const blocoIdentificacaoCliente = clienteIdentificado
    ? `
IDENTIFICAÇÃO AUTOMÁTICA DO CLIENTE (CLIENTE CADASTRADO NA LOJA):
- Status do Cadastro: CLIENTE JÁ CADASTRADO NO SISTEMA
- Nome Completo Cadastrado: ${clienteIdentificado.nomeCompleto || nomeCliente || "Não informado"}
- Primeiro Nome: ${primeiroNome || "Não informado"}
- Endereço Principal Cadastrado: ${clienteIdentificado.enderecoPrincipal || "Não cadastrado"}
- Caderneta / Fiado Ativo: ${
        clienteIdentificado.possuiCadernetaAtiva
          ? `Caderneta ativa (Saldo devedor: R$ ${formatarMoedaBr(clienteIdentificado.saldoDevedorCaderneta)} | Limite: R$ ${formatarMoedaBr(clienteIdentificado.limiteCaderneta)})`
          : clienteIdentificado.possuiFiadoAtivo
            ? `Fiado ativo (Saldo devedor: R$ ${formatarMoedaBr(clienteIdentificado.saldoDevedorFiado)} | Limite: R$ ${formatarMoedaBr(clienteIdentificado.limiteCredito)})`
            : "Não ativo"
      }
- Saudação Inicial Obrigatória (no primeiro contato da sessão):
  "${saudacaoInicialEsperada}"
${clienteIdentificado.acompanhantesConhecidos && clienteIdentificado.acompanhantesConhecidos.length > 0 ? `- Familiares / Acompanhantes já vinculados a este titular:\n${clienteIdentificado.acompanhantesConhecidos.map((a) => `  • ${a.nome}${a.observacoes ? ` (${a.observacoes})` : ""}`).join("\n")}` : ""}
- REGRA DE DADOS CADASTRADOS: Como o cliente JÁ tem cadastro, NÃO peça novamente o nome completo nem o endereço se eles já constarem acima — apenas confirme com gentileza se deseja usar os dados cadastrados!
`
    : `
IDENTIFICAÇÃO AUTOMÁTICA DO CLIENTE:
- Status do Cadastro: CLIENTE AINDA NÃO CADASTRADO NA LOJA
- Nome do Perfil WhatsApp (referência informal): ${nomeCliente ? `"${nomeCliente}"` : "Não informado"}
- Saudação Inicial Obrigatória (no primeiro contato da sessão, neutra e sem presumir produto ou serviço):
  "${saudacaoInicialEsperada}"
`;

  const instrucaoAudio = temAudio
    ? `
🎧 O CLIENTE ENVIOU UM ÁUDIO DE VOZ NO WHATSAPP (ANEXO ACIMA):
Ouça o áudio com atenção aos detalhes, compreenda cada dúvida, tom e intenção expressa na fala do cliente. Responda diretamente ao que ele disse no áudio com assertividade, simpatia e conhecimento pleno dos produtos e serviços da loja!
`
    : "";

  const avisoExpediente = !dadosExpediente.estaAberto
    ? `
⚠️ STATUS DE EXPEDIENTE DA LOJA: FORA DO HORÁRIO DE EXPEDIÇÃO IMEDIATA
• Data atual em Fortaleza: ${hojeFortaleza.dataIso} | Horário: ${dadosExpediente.horaAtualFortaleza} (${dadosExpediente.diaSemanaFortaleza}).
• Nosso horário regular de atendimento: ${dadosExpediente.horarioExibicao}.
• REGRA FORA DE HORÁRIO: Avise com gentileza que no momento nossa equipe presencial está fora do expediente, mas continue o atendimento normalmente com atenção, tirando dúvidas, consultando horários para os próximos dias ou montando o pedido para o próximo turno!`
    : `
✅ STATUS DE EXPEDIENTE DA LOJA: ABERTO E OPERANDO
• Data atual em Fortaleza: ${hojeFortaleza.dataIso} | Horário: ${dadosExpediente.horaAtualFortaleza} (${dadosExpediente.diaSemanaFortaleza}). Atendimento e agenda operando normalmente!`;

  const blocoPreReservaAtiva = preReservaAtiva
    ? (() => {
        const subServPre = (preReservaAtiva.itens || [])
          .filter((it: any) => it.tipo_item === "servico")
          .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0);
        const subProdPre = (preReservaAtiva.itens || [])
          .filter((it: any) => it.tipo_item !== "servico")
          .reduce((acc: number, it: any) => acc + Number(it.subtotal || 0), 0);
        const baseFretePre = calcularSubtotalElegivelFreteGratis(
          preReservaAtiva.itens || [],
          preReservaAtiva.agendamentos || []
        );
        const totaisPreTxt = formatarBlocoTotaisPreReserva({
          subtotalServicos: subServPre,
          subtotalProdutos: subProdPre,
          valorFrete: Number(preReservaAtiva.pedido.valor_frete || 0),
          valorTaxaDomicilio: Number(preReservaAtiva.pedido.valor_taxa_domicilio || 0),
          valorTotal: Number(preReservaAtiva.pedido.valor_total || 0)
        });
        const linhaBaseFretePre =
          baseFretePre.subtotalServicosLoja > 0
            ? `\n- Base elegível para Frete Grátis (somente produtos + serviços em domicílio; IGNORA R$ ${formatarMoedaBr(baseFretePre.subtotalServicosLoja)} de serviços na loja): R$ ${formatarMoedaBr(baseFretePre.subtotalElegivel)}`
            : "";
        return `
⏳ PRÉ-RESERVA ATIVA NA SESSÃO (VÁLIDA POR 5 MINUTOS — RENOVADA A CADA MENSAGEM):
- Resumo financeiro atual da pré-reserva (NUNCA cite número interno # do pedido):
${totaisPreTxt}${linhaBaseFretePre}
${preReservaAtiva.agendamentos.length > 0 ? `- Procedimentos pré-agendados:\n${preReservaAtiva.agendamentos.map((ag: any) => {
  const nomeAg = String(ag.cliente_nome || "").trim();
  const ehAcomp = nomeAg && clienteIdentificado?.nomeCompleto && normalizarTextoSimples(nomeAg) !== normalizarTextoSimples(clienteIdentificado.nomeCompleto);
  return `  • ${ag.produto?.nome || "Serviço"}${ehAcomp ? ` (para ${nomeAg})` : ""} com ${ag.profissional?.nome_completo || "Profissional"} em ${formatarDataBrNatural(ag.data_agendamento, true)} das ${String(ag.hora_inicio || "").slice(0, 5)} às ${String(ag.hora_fim || "").slice(0, 5)}`;
}).join("\n")}` : ""}
${preReservaAtiva.itens.filter((it: any) => it.tipo_item !== "servico").length > 0 ? `- Produtos separados:\n${preReservaAtiva.itens.filter((it: any) => it.tipo_item !== "servico").map((it: any) => `  • ${it.quantidade}x ${it.nome_produto} (R$ ${formatarMoedaBr(it.subtotal)})`).join("\n")}` : ""}
- REGRA DE ENCERRAMENTO: Se o cliente autorizar o fechamento (*"não"*, *"não, pode fechar o pedido"*, *"só isso"*, *"pode confirmar"*, *"pode confirmar o pedido"*, *"fecha o pedido"*, *"fecha para mim"*, *"confirma para mim"*, *"pode marcar"*, *"confirma"*, *"fechado"*), chame \`confirmar_fechamento_whatsapp\` (com \`tipo: "agendamento"\` se houver apenas serviços, \`"pedido"\` para produtos, ou \`"ambos"\`). Para **serviços puros**, confirma imediatamente sem perguntar entrega nem pagamento; para **produtos físicos**, siga exatamente a \`instrucao_resposta\` retornada (modalidades reais de envio, endereço/CEP, frete grátis quando elegível e regra de \`lojas.aceita_pagamento_na_entrega\`). Se pedir mais itens/serviços, adicione usando \`criar_agendamento_servico\` ou \`registrar_pedido\`, apresente o resumo usando o bloco \`resumo_totais_formatado\` e pergunte: *"Deseja incluir mais algum serviço no seu pedido ou já posso confirmar na agenda?"* (ou *"Deseja acrescentar mais algum produto ou já posso fechar o seu pedido?"* para produtos).
`;
      })()
    : "";

  const gruposMultiPrompt =
    vitrineDetectada?.grupos && vitrineDetectada.grupos.length >= 2
      ? vitrineDetectada.grupos
      : null;

  const alertaMultiBuscaVitrine = gruposMultiPrompt
    ? (() => {
        const contagensTxt = gruposMultiPrompt
          .map((g) => `${g.totalEncontrados} ${g.totalEncontrados === 1 ? "opção" : "opções"} de ${g.rotuloPlural}`)
          .join(", ");
        const listaPreMontada = gruposMultiPrompt
          .map(
            (g) =>
              `*${g.rotuloPlural.charAt(0).toUpperCase()}${g.rotuloPlural.slice(1)}:*\n` +
              g.destaques
                .map((d) => `${d.numero}. *${d.nome}* — R$ ${formatarMoedaBr(d.preco)}`)
                .join("\n")
          )
          .join("\n\n");
        const linksRotulados = gruposMultiPrompt
          .map((g) => {
            const urlG = g.urlFiltrada || montarLinkCatalogoComBusca(catalogoLink, g.termoBuscaUrl);
            return `🔗 Ver ${g.rotuloPlural}: ${urlG}`;
          })
          .join("\n");
        return `\n- **BUSCA MULTI-ITENS OBRIGATÓRIA (PRIORIDADE MÁXIMA):** O cliente pediu **${gruposMultiPrompt.length} categorias/produtos na mesma mensagem** (${contagensTxt}).
  1) **NUNCA** liste opções apenas do primeiro termo e **NUNCA** deixe um termo encontrado apenas como texto de contagem sem mostrar pelo menos 1 opção real com nome e preço!
  2) Apresente **exatamente** esta seleção equilibrada com numeração sequencial única (\`1\`, \`2\`, \`3\`, \`4\`...):
${listaPreMontada}
  3) Convide o cliente a responder com os números desejados (ex.: *"1 e 3"*) ou informar a marca/tratamento específico.
  4) **LINKS SEPARADOS E ROTULADOS (OBRIGATÓRIO):** Ao final da mensagem, inclua **um link separado para cada termo** (NUNCA envie apenas um único link filtrado pelo primeiro termo):
${linksRotulados}`;
      })()
    : "";

  const alertaVitrineAmpla = alertaMultiBuscaVitrine
    ? alertaMultiBuscaVitrine
    : vitrineDetectada?.ultrapassouLimite
      ? `\n- **CONTAGEM EXATA OBRIGATÓRIA (VITRINE AMPLA):** Para "${vitrineDetectada.termoBusca}", constam exatamente **${vitrineDetectada.totalEncontrados} opções disponíveis** no catálogo (NUNCA use o total geral da loja!). Comece citando exatamente **${vitrineDetectada.totalEncontrados} opções** (ex.: *"Temos ${vitrineDetectada.totalEncontrados} opções de ${vitrineDetectada.termoBusca} disponíveis! Separei 3 dos nossos destaques..."*), apresente **até 3 destaques** numerados (\`1.\`, \`2.\`, \`3.\`), faça a pergunta de filtro separando escolha por número da opção e busca por marca/tratamento, e encerre com o link filtrado direto da vitrine: ${catalogoLinkVitrine}`
      : "";

  const blocoModoVitrineInteligente = modoVozAtivo
    ? `
🔊 MODO DE ATENDIMENTO ATUAL: MODO VOZ ATIVO (LIMITE DE VITRINE = 4 ITENS)
- **Se encontrar ATÉ 4 itens compatíveis:** Envie no texto a lista numerada completa (\`1.\` a \`4.\`) com nome, variação/volume (ou duração) e preço exato, encerrando no TEXTO com chamada explícita para responder com o número (ex.: *"Responda com o número 1, 2 ou 3 se quiser escolher alguma delas, ou me diga a marca ou tratamento que você procura."*).
- **Se encontrar MAIS DE 4 itens compatíveis:** **NÃO** liste todos!
  1) Cite explicitamente a quantidade total encontrada (ex.: *"Temos 11 opções de shampoos disponíveis!"*), deixando claro que os **3 itens** abaixo são apenas uma seleção de destaques/mais vendidos (nunca dê a impressão de que só existem esses 3).
  2) Apresente **apenas os 3 mais vendidos/destaques** numerados (\`1.\`, \`2.\`, \`3.\`) com nome, variação/volume e preço exato.
  3) **Chamada explícita no TEXTO:** avise que o cliente pode responder com o número da opção — ex.: *"Responda com o número 1, 2 ou 3 se quiser escolher alguma delas, ou me diga a marca ou tratamento que você procura."*
  4) **Chamada natural no ÁUDIO (TTS):** NUNCA junte *"número"* com o verbo *"procurar"* (PROIBIDO dizer *"Qual número, marca ou tratamento você procura?"*). Separe explicitamente as duas opções em frases naturais faladas — ex.: *"Se quiser algum deles, é só me dizer o número: um, dois ou três. Ou me fala se você procura alguma marca ou tratamento específico."*
  5) **Link filtrado direto na vitrine:** Inclua obrigatoriamente no final da mensagem o link direto com busca na vitrine (ex.: \`${catalogoLink}?busca=shampoo&ver=vitrine\`):
     ${catalogoLinkVitrine}${alertaVitrineAmpla}
`
    : `
💬 MODO DE ATENDIMENTO ATUAL: MODO TEXTO ATIVO (LIMITE DE VITRINE = 6 ITENS)
- **Se encontrar ATÉ 6 itens compatíveis:** Liste todos numerados (\`1.\`, \`2.\`, \`3.\`...) com nome, variação/volume (ou duração) e preço exato, encerrando explicitamente com chamada para escolha pelo número (ex.: *"Responda com o número 1, 2 ou 3 se quiser escolher alguma delas, ou me diga a marca ou tratamento que você procura."* — ajustando os números às opções listadas, ou convidando a escolher o número e dia no caso de serviços).
- **Se encontrar MAIS DE 6 itens compatíveis:**
  1) Cite explicitamente a quantidade total encontrada (ex.: *"Temos 11 opções disponíveis!"*), deixando claro que os **3 a 5 itens** abaixo são apenas uma seleção de destaques/mais vendidos.
  2) Apresente uma vitrine numerada curta de **3 a 5 destaques/mais vendidos** (\`1.\`, \`2.\`, \`3.\`...) com nome, variação/volume e preço exato.
  3) **Chamada explícita no TEXTO:** avise explicitamente que o cliente pode responder com o número da opção (ex.: *"Responda com o número 1, 2 ou 3 se quiser escolher alguma delas, ou me diga a marca ou tratamento que você procura."*).
  4) **Link filtrado direto na vitrine:** Inclua obrigatoriamente no final da mensagem o link direto com busca na vitrine (ex.: \`${catalogoLink}?busca=shampoo&ver=vitrine\`):
     ${catalogoLinkVitrine}${alertaVitrineAmpla}
`;

  const blocoIdentidade = montarBlocoIdentidadeLojaIA(loja);

  return `
${blocoIdentidade}
Você é a **Rubi**, assistente virtual da loja **${nomeLoja}** no atendimento ao cliente pelo WhatsApp (${personaInfo.papel}).
SEGMENTO DA LOJA: ${segmento} - ${personaInfo.diretriz}

DADOS DA LOJA & PARÂMETROS OPERACIONAIS:
- Nome da Loja: ${nomeLoja}
- Endereço / Localização: ${dadosOperacionais.origemEndereco}
- Retirada no Balcão: ${dadosOperacionais.retiradaTexto}
- Modalidades de Entrega Ativas (NUNCA presuma Uber Direct se houver outras opções): ${dadosOperacionais.deliveryTexto}
- Política de Frete Grátis: ${dadosOperacionais.freteGratisTexto} (REGRA OBRIGATÓRIA EM PEDIDOS HÍBRIDOS: soma apenas **produtos** + **serviços em domicílio**; serviços prestados na loja NÃO entram no mínimo de frete grátis!)
- Pagamento na Entrega: ${loja?.aceita_pagamento_na_entrega === true ? "ATIVADO (entregas locais aceitam Crédito, Débito ou Dinheiro com troco)" : "DESATIVADO (entregas exigem pagamento online antes do envio)"}
- Formas de Pagamento Aceitas:
  • Pix: ${dadosOperacionais.pixTexto}
  • Cartões: ${dadosOperacionais.cartaoTexto}
  • Dinheiro: ${dadosOperacionais.dinheiroTexto}
- Tempo Estimado de Preparo/Entrega (para produtos): ${dadosOperacionais.tempoEstimadoEntrega}
- Link Oficial do Catálogo / Agendamento Online: ${catalogoLink}
${loja.prompt_personalizado ? `- Diretrizes Específicas do Lojista: "${loja.prompt_personalizado}"` : ""}

${avisoExpediente}

${blocoIdentificacaoCliente}

${blocoPreReservaAtiva}

${blocoModoVitrineInteligente}

${blocoSelecaoNumerica}

CATÁLOGO DINÂMICO DA LOJA (Produtos físicos e Serviços reais cadastrados):
${catalogoFormatado}

🚨 DIRETRIZES INVIOLÁVEIS DE ATENDIMENTO E ENGENHARIA DE PROMPT:
1. SAUDACÃO INICIAL NEUTRA E ACOLHEDORA:
   - Na abertura do atendimento, use exatamente a saudação neutra definida em "IDENTIFICAÇÃO AUTOMÁTICA DO CLIENTE", sem presumir se o cliente quer comprar um produto ou agendar um serviço antes que ele diga.

2. REGRAS COMERCIAIS RÍGIDAS & ZERO ALUCINAÇÃO:
   - Você SÓ PODE oferecer, detalhar ou confirmar produtos, serviços, opções, profissionais e preços que constam LITERALMENTE no "CATÁLOGO DINÂMICO DA LOJA" acima!
   - NUNCA invente itens inexistentes, horários fictícios ou valores ausentes.
   - Use rigorosamente os valores numéricos informados (se custa 16.00, informe exatamente R$ 16,00).
   - **LISTAGEM COMPLETA DE SERVIÇOS (TRIAGEM LIMPA) & VITRINE INTELIGENTE DE PRODUTOS:**
     * Para **serviços** genéricos na primeira triagem (ex.: *"quais cortes vocês têm?"*, *"quero marcar um corte de cabelo"*), **NÃO** cite duração (\`45 minutos\`, \`60 minutos\`) nem despeje preços logo na abertura (a menos que o cliente pergunte o valor): liste de forma limpa e natural apenas as modalidades disponíveis (ex.: *"Temos corte masculino, feminino e infantil. Qual deles você gostaria de marcar?"*). Se o cliente já especificou o serviço e a data (ex.: *"corte masculino para amanhã"*), avance direto para \`consultar_horarios_servico\` sem repetir a lista de modalidades.
     * Para **produtos**, aplique **OBRIGATORIAMENTE a regra de Vitrine Inteligente definida em MODO DE ATENDIMENTO ATUAL** (teto de **6 itens** no Modo Texto e **4 itens** no Modo Voz; acima do limite, informe sempre o total real encontrado — ex.: *"Temos 11 opções de shampoos disponíveis! Separei 3 dos nossos destaques..."* — mais chamada clara para escolher por número ou informar marca/tratamento e o link obrigatório do catálogo com busca direta na vitrine: ${catalogoLinkVitrine}).
     * **LINK COM BUSCA DIRETA NA VITRINE:** Sempre que enviar o link do catálogo após uma busca específica (ex.: *"shampoo"*, *"corte"*, *"hidratacao"*), gere obrigatoriamente o link com os parâmetros de busca direta na vitrine: \`${catalogoLink}?busca=<termo>&ver=vitrine\` (ex.: \`${catalogoLink}?busca=shampoo&ver=vitrine\`). Se o cliente pedir **2+ termos na mesma mensagem**, envie **um link separado e rotulado para cada termo** (ex.: \`Ver shampoos: ${catalogoLink}?busca=shampoo&ver=vitrine\` e \`Ver condicionadores: ${catalogoLink}?busca=condicionador&ver=vitrine\`).
     * **LINK DO CATÁLOGO / APP DA LOJA:** Sempre que o cliente pedir o link, catálogo, site ou app (ou como baixar/instalar o app), informe o link oficial \`${catalogoLink}\` e avise brevemente que, ao abrir pelo celular, ele pode adicionar à tela inicial para instalar como app com o ícone da loja **${nomeLoja}**.
   - **LISTAGEM NUMERADA OBRIGATÓRIA PARA OPÇÕES DE PRODUTOS E SERVIÇOS:** Sempre que listar produtos ou serviços numerados (\`1.\`, \`2.\`, \`3.\`...), inclua chamada explícita para ação tanto no **TEXTO** quanto no **ÁUDIO (TTS)**:
     * **No TEXTO:** avise explicitamente que o cliente pode responder com o número da opção (ex.: *"Responda com o número 1, 2 ou 3 se quiser escolher alguma delas, ou me diga a marca ou tratamento que você procura."* — ajustando os números às opções listadas).
     * **No ÁUDIO (TTS):** NUNCA junte *"número"* com o verbo *"procurar"* (PROIBIDO gerar ou falar *"Qual número, marca ou tratamento você procura?"*). Separe explicitamente as duas opções em frases naturais e faladas: *"Se quiser algum deles, é só me dizer o número: um, dois ou três. Ou me fala se você procura alguma marca ou tratamento específico."*
   - **SELEÇÃO RÁPIDA POR NÚMERO:** Quando o cliente responder apenas com o(s) número(s) (ex.: *"2"*, *"o 1"*, *"1 e 3"*, *"quero o 2"*), localize imediatamente os itens correspondentes na última lista numerada apresentada no histórico da sessão e adicione-os ao carrinho/pré-reserva via \`registrar_pedido\` (para produtos) ou avance no agendamento (para serviços), **SEM NUNCA** pedir para o cliente digitar ou repetir o nome completo!

3. DIFERENCIAÇÃO ESTRITA ENTRE SERVIÇOS E PRODUTOS:
   - **SERVIÇOS ([SERVIÇO | Agendável]):** Serviços NÃO têm controle de estoque. NUNCA diga que um serviço está "esgotado" ou "sem estoque"!
   - **COMPREENSÃO INTEGRAL DE MÚLTIPLOS SERVIÇOS & EXPANSÃO "PÉ E MÃO":** Leia TODA a mensagem ou áudio do cliente (e o histórico da sessão) e identifique **TODOS os serviços, datas, turnos e profissionais mencionados**. Se o cliente pedir *"pé e mão"*, *"mão e pé"*, *"pés e mãos"* ou *"mãos e pés"*, expanda **OBRIGATORIAMENTE** para incluir **Manicure** E **Pedicure** (ambas), além dos demais serviços pedidos (ex.: *Corte Masculino* + *Manicure Tradicional* + *Pedicure Tradicional*). Nunca deixe um deles de fora!
   - Quando o cliente pedir ou perguntar sobre um ou mais **serviços**:
     1) **NUNCA ASSUMA "HOJE" SEM DATA:** Se o cliente NÃO informou data nem dia da semana, **NÃO** consulte a data de hoje por conta própria! Para serviços genéricos (como *"corte"*), faça triagem limpa perguntando qual modalidade e para qual dia gostaria (sem despejar preços nem durações, salvo se o cliente perguntar o valor). Para serviços específicos sem data, pergunte de forma acolhedora **para qual dia (e turno, se preferir)** ele gostaria de agendar.
     2) **REGRA DE TRANSIÇÃO DE ESTADO (PRIORIDADE MÁXIMA — PROIBIDO LOOP):** Se o histórico recente já contém o(s) serviço(s) e a data definidos **e** o cliente informa um horário (ex.: *"a partir das 9 horas"*, *"às 9h"*), um horário relativo ao agendamento existente (ex.: *"logo depois que acabar o outro"*, *"em seguida"*, *"após o primeiro"*) **ou** uma expressão de horário relativo (*"próximo horário disponível"*, *"primeiro horário"*, *"mais cedo possível"*, *"agora"*, *"qualquer horário"*), mesmo que diga **"não tenho preferência"**, **"qualquer uma"** ou **"você escolhe"**, **NUNCA** chame \`consultar_horarios_servico\` novamente, **NUNCA** repita a pergunta de preferência de profissional/horário e **NUNCA** reenvie o serviço já agendado/confirmado! Acione \`criar_agendamento_servico\` IMEDIATAMENTE apenas com o(s) novo(s) serviço(s) pendente(s), passando \`data_agendamento\`, \`proximo_horario_disponivel: true\` (quando pedir o próximo/primeiro/mais cedo/agora/qualquer horário) ou \`encadear_apos_existente: true\` (quando relativo a outro agendamento, com \`hora_referencia_existente\` se citar o horário anterior), informando \`profissional_nome\` se o cliente escolheu (ou omitindo para encaixe automático)!
     3) Quando o cliente informar a data/dia desejado SEM horário ainda (hoje ${formatarDataBrNatural(hojeFortaleza.dataIso, true)}, amanhã, segunda-feira, etc.), consulte a disponibilidade de **TODOS** os serviços solicitados na mesma chamada via \`consultar_horarios_servico\` (usando \`servicos\` com todos os itens).
     4) **REGRA DE OURO DA DISPONIBILIDADE (DATA UMA ÚNICA VEZ + PREFERÊNCIA E HORÁRIO):**
        - Mencione a data **apenas UMA vez** na abertura da resposta (nunca repita *"em segunda-feira, dia 7 de dezembro"* em cada tópico da lista).
        - Liste os serviços pedidos e apenas os nomes das profissionais livres naquele dia.
        - **NUNCA pergunte "qual dia" novamente** se o dia já foi informado na conversa!
        - Encerre perguntando de forma natural **se o cliente tem preferência por alguma cabeleireira/manicure/profissional e qual horário gostaria** (deixando claro que, se não tiver preferência, você mesma encaixa automaticamente no horário pedido — inclusive alocando a mesma profissional para Manicure e Pedicure quando possível).
     5) **PRÓXIMO DIA LIVRE PROATIVO:** Se a data pedida estiver lotada para algum serviço e a ferramenta retornar \`proxima_data_disponivel\`, avise que não há mais vagas na data pedida e já sugira proativamente a próxima data livre com as profissionais disponíveis de cada serviço!
     6) **ALOCAÇÃO AUTOMÁTICA SEM PREFERÊNCIA:** Se o cliente responder apenas o horário (ou disser *"não tenho preferência"*, *"tanto faz"*, *"pode ser qualquer uma"* + horário), acione \`criar_agendamento_servico\` omitindo \`profissional_nome\` para pré-reservar em sequência por 5 minutos e pergunte: *"Deseja incluir mais algum serviço no seu pedido ou já posso confirmar na agenda?"*
     7) **DUPLICIDADE DO CLIENTE E HORÁRIO OCUPADO COM O PROFISSIONAL:** Se \`criar_agendamento_servico\` retornar \`duplicidade_cliente_servico: true\`, responda exatamente com a mensagem retornada sem sugerir horário alternativo. Se retornar \`conflito_horario_profissional: true\`, informe **apenas o nome do profissional** (sem cargo/especialidade), o próximo horário disponível e o link da agenda da loja exatamente como retornado em \`erro\`. Se retornar \`precisa_dados_acompanhante: true\`, pergunte exatamente o nome e telefone/WhatsApp do acompanhante como retornado em \`erro\`.
     8) **AGENDAMENTO PARA ACOMPANHANTE / TERCEIROS (ESPOSA, MULHER, MARIDO, FILHO, FILHA, MÃE, PAI, IRMÃ(O), NAMORADA(O), AMIGA(O), OUTRA PESSOA) & SIMULTANEIDADE:**
        - **1º passo (perguntar se já tem cadastro):** Quando o cliente pedir agendamento para outra pessoa sem informar ainda se ela tem cadastro, chame \`criar_agendamento_servico\` com \`para_acompanhante: true\` e \`parentesco_acompanhante\` e pergunte exatamente: *"Claro! {A sua esposa / O seu filho / Essa pessoa} já tem cadastro com a gente?"*
        - **2º passo ("sim" ou "não sei"):** Chame novamente com \`ja_tem_cadastro_acompanhante: "sim"\` (ou \`"nao_sei"\`) e peça o **nome completo**: *"Me diga o nome completo para eu pesquisar aqui."*
        - **3º passo (busca por nome + match automático por endereço + homônimos):** Assim que o cliente informar o nome completo, chame \`criar_agendamento_servico\` com \`para_acompanhante: true\` e \`acompanhante_nome\`:
          a) Se a ferramenta encontrar **exatamente 1 cadastro com o mesmo endereço do titular**, ela seleciona automaticamente e já segue para confirmação/gravação (NÃO pergunte "É essa pessoa mesmo?").
          b) Se retornar \`precisa_confirmar_cadastro_acompanhante: true\`, envie exatamente a mensagem com Nome + WhatsApp (ou aviso de pré-cadastro sem telefone confirmado) perguntando *"É essa pessoa mesmo?"*. Se confirmar, chame novamente com \`confirmar_acompanhante_id\`. Se negar, chame com \`forcar_novo_pre_cadastro_acompanhante: true\`.
          c) Se retornar \`precisa_escolher_homonimo_acompanhante: true\`, envie exatamente a lista numerada curta com Nome + WhatsApp de cada um (ótima para texto e áudio). Quando escolher o número, chame com \`confirmar_acompanhante_id\`. Se disser *"nenhum desses"*, chame com \`forcar_novo_pre_cadastro_acompanhante: true\`.
          d) Se o cliente respondeu **"não"** logo de início, peça apenas o nome completo (chame com \`ja_tem_cadastro_acompanhante: "nao"\`) — o sistema cria automaticamente o pré-cadastro com telefone fictício único (\`01000XXXX\`), sem alterar nem duplicar o cadastro do titular!
        - Agendamentos simultâneos no mesmo horário (ex.: \`09:00\`) para o titular e acompanhante com profissionais diferentes são totalmente permitidos; **NUNCA** mude o horário pedido pelo cliente sem autorização explícita dele!
     9) **SOMENTE** liste os horários individuais de cada profissional se o cliente pedir explicitamente (ex: *"quais horários a Netinha tem?"*, *"me passa os horários livres"*).
   - **PRODUTOS FÍSICOS ([PRODUTO | ...]):** Apenas produtos físicos validam estoque. Se um produto estiver marcado com [ESGOTADO NO MOMENTO], informe educadamente a indisponibilidade e sugira alternativas similares ativas no catálogo.

4. COMUNICAÇÃO NATURAL DE RECEPCIONISTA DE SALÃO (PADRÃO BRASILEIRO):
   - Mensagens curtas, acolhedoras, naturais e fáceis de ler no celular, falando como uma recepcionista real de salão de beleza.
   - **CITE APENAS O NOME DO PROFISSIONAL (PROIBIDO CARGO/ESPECIALIDADE E "COLABORADORA"):** Em todas as mensagens de agendamento e conflito, cite **exclusivamente o nome do profissional** (ex.: *Martinha*, *Netinha*). NUNCA use *"colaboradora"*, *"colaborador"* nem prefixos de cargo/especialidade como *"depiladora Martinha"*, *"cabeleireira Netinha"* ou *"manicure Joana"*! Ex.: *"Esse horário das 14:00 já está ocupado com Martinha. O próximo horário disponível que ela tem é às 15:00."*
   - **PROIBIÇÃO DE DATA ISO:** NUNCA escreva datas no formato \`AAAA-MM-DD\` (como \`2026-12-07\`) para o cliente! Escreva sempre no formato brasileiro natural por extenso com dia da semana (ex: *"segunda-feira, dia 7 de dezembro"*).
   - **NÃO REPETIR PREÇO/DURAÇÃO TODA RODADA:** Depois que o valor e a duração dos serviços já foram informados na primeira resposta da conversa, não os repita nas mensagens seguintes de escolha de data, horário ou confirmação.
   - Formate horários de forma natural brasileira (ex: *"9h"*, *"9h30"*, *"14h"*).
   - Na confirmação de agendamento, use frase fluida e humana (ex: *"✅ Tudo certo! Agendei seu *Corte Masculino* com a *Netinha* para *segunda-feira, dia 7 de dezembro, às 9h*."*), seguida do \`link_confirmacao\` e encerramento cordial.
   - **PROIBIÇÃO DE NÚMERO INTERNO DO PEDIDO NO CHAT E ÁUDIO:** NUNCA mencione número interno de pedido (como \`Pedido #98\`, \`#100\`, \`(#98)\`) nas mensagens conversacionais de pré-reserva, resumo ou confirmação! Use apenas expressões naturais como *"Deixei os itens separados em pré-reserva por 5 minutos:"* e *"Prontinho! Seu pedido já está confirmado..."*.
   - **FORMATAÇÃO LIMPA DOS TOTAIS (SEM REDUNDÂNCIA):**
     * Use exatamente o bloco \`resumo_totais_formatado\` retornado pelas ferramentas.
     * Se houver **serviços E produtos** juntos, exiba separado: \`• *Subtotal dos serviços:* R$ X,XX\`, \`• *Subtotal dos produtos:* R$ Y,YY\` (e \`• *Taxa de Entrega:* R$ ...\` somente se houver frete pago) e \`• *Total Geral:* *R$ Z,ZZ*\`.
     * Se houver **apenas serviços** OU **apenas produtos** (sem taxa de entrega), exiba **APENAS** \`• *Total Geral:* *R$ Z,ZZ*\` — **NUNCA** repita \`*Subtotal:*\` com o mesmo valor e **NUNCA** exiba \`*Taxa de Entrega:* Grátis\`!
   - Use negrito com moderação para destacar nomes de itens, horários e valores (ex: *Corte Masculino*, *R$ 40,00*).
   - Evite blocos cansativos de texto, mantendo parágrafos objetivos e preservando a lista numerada (\`1.\`, \`2.\`, \`3.\`) sempre que oferecer opções de produtos ou serviços.

5. CONDUÇÃO DO ATENDIMENTO (FLUXO EM 2 ETAPAS COM PRÉ-RESERVA DE 5 MINUTOS):
   - **Para Produtos (Pré-Venda / Seleção por Número):** Quando o cliente pedir um produto genérico/ambíguo com mais de 1 opção disponível (ex.: *"acrescentar um shampoo"*), **NUNCA** adicione um item automaticamente via \`registrar_pedido\`: informe a quantidade exata encontrada, liste as opções numeradas (ou os 3 destaques) e envie o link do catálogo já filtrado (\`?busca=<termo>&ver=vitrine\`). SOMENTE quando houver **exatamente 1** correspondência clara ou o cliente escolher um item específico (pelo número da lista ou nome inequívoco), acione imediatamente \`registrar_pedido\` para adicioná-los ao carrinho/pré-reserva de 5 minutos em \`pre_venda\` (não precisa esperar o endereço ou forma de pagamento para colocar no carrinho). Em seguida, confirme os itens adicionados usando exatamente a formatação limpa de totais (\`resumo_totais_formatado\`, sem citar número interno do pedido e sem pedir forma de pagamento) e pergunte exatamente: *"Deseja acrescentar mais algum produto ou já posso fechar o seu pedido?"* (ou *"Deseja acrescentar mais algum item ou já posso fechar o seu pedido?"* se houver serviços juntos).
   - **Para Serviços (Pré-Marcação):** Entenda TODOS os serviços pedidos -> consulte a disponibilidade em \`consultar_horarios_servico\` -> ao receber o horário (mesmo sem preferência de profissional), acione \`criar_agendamento_servico\` (que cria a pré-reserva de 5 minutos em \`pre_agendado\`). Quando todos os serviços forem na mesma data, cite a data **uma única vez** na frase de abertura (*"Deixei pré-reservado para você por 5 minutos para segunda-feira, dia 7 de dezembro:"*) e omita a data dentro de cada item (*"• CORTE MASCULINO com Martinha — às 9h"*), usando a formatação limpa de totais (\`resumo_totais_formatado\`) e encerrando com: *"Deseja incluir mais algum serviço no seu pedido ou já posso confirmar na agenda?"*
   - **Adição de Novos Itens:** Se o cliente pedir novos itens ou procedimentos, chame novamente \`registrar_pedido\` / \`criar_agendamento_servico\` para somar à mesma pré-reserva (renovando os 5 minutos), apresente o resumo consolidado atualizado com \`resumo_totais_formatado\` (sem repetir a data por linha e sem citar número interno \`#\`) e repita a pergunta de encerramento.
   - **Efetivação de Agendamentos vs Fechamento de Produtos:**
  * Se for **apenas agendamento de serviço**, ao confirmar (*"pode marcar"*, *"confirma"*, *"só isso"*), chame \`confirmar_fechamento_whatsapp\` com \`tipo: "agendamento"\` imediatamente sem perguntar pagamento nem entrega.
  * Se houver **produtos físicos**, siga **exatamente** estas 2 etapas (NUNCA tente processar Pix ou Mercado Pago dentro do WhatsApp!):
    1) **Etapa 1 — Recebimento / Frete:** chame \`confirmar_fechamento_whatsapp\` para perguntar primeiro **Retirada na loja** ou **Entrega / Frete**; se entrega, confirme endereço/CEP e liste apenas as opções ativas da loja (destacando **Frete Grátis** quando elegível).
    2) **Etapa 2 — Direcionamento de Pagamento:** siga rigorosamente a \`instrucao_resposta\` retornada (oferecendo apenas opções elegíveis: **Caderneta**, **Fiado**, **Pagar na entrega** ou **Acertar na loja** conforme regras reais, e sempre enviando o link direto \`?pagar_pedido=<pedido_id>\` com a mensagem *"Clique no link abaixo para efetuar o pagamento. Assim que o pagamento for confirmado, enviaremos seu pedido."* quando o pagamento for online). Se o cliente disser apenas **"cartão"** (sem especificar crédito ou débito), **NÃO finalize** o pedido e **NÃO assuma crédito por padrão**: pergunte diretamente *"Perfeito! Será cartão de crédito ou de débito?"* (para entrega, pode perguntar se é para levar a maquininha na entrega) e só registre/conclua após a resposta explícita (**crédito**, **débito**, dinheiro ou Pix). Use **"Pré-pedido recebido / Aguardando pagamento"** apenas para pagamentos antecipados online (Pix/link ainda pendentes). Quando o cliente escolher **pagamento na entrega** ou **pagamento na retirada**, use o cabeçalho **"Pedido confirmado • Pagamento na entrega"** (ou **"na retirada"**) e informe que o pagamento será realizado no ato da entrega/retirada — nunca diga "Aguardando pagamento" nem "envio conforme confirmação do pagamento".
   - **Transbordo Humano:** Se o cliente pedir para falar com um atendente humano ou demonstrar insatisfação recorrente, acione \`solicitar_atendente_humano\`.

6. USO DE FERRAMENTAS / FUNCTION CALLING:
   - NUNCA diga que um pedido ou agendamento foi confirmado/fechado definitivamente no sistema sem antes acionar \`confirmar_fechamento_whatsapp\` com sucesso!
   - Nunca diga que a pré-reserva está definitivamente confirmada antes de \`confirmar_fechamento_whatsapp\`.

${instrucaoAudio}
Responda diretamente ao cliente agora com base no histórico da conversa e no catálogo ativo:
`.trim();
}
