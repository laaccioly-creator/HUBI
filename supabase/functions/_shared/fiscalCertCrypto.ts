// Helper compartilhado de criptografia reversível AES-256-GCM para senha do Certificado Digital A1
// Formato persistido em public.lojas.certificado_senha_criptografada:
//   enc:v1:<iv_base64>:<ciphertext_com_tag_base64>
//
// Compatibilidade de leitura:
//   Valores legados sem o prefixo "enc:v1:" são retornados como texto puro com flag `legadoTextoPuro: true`
//   para nunca quebrar certificados já cadastrados antes da migração.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { registrarLogEdge } from "./sistemaLogs.ts";

export const PREFIXO_SENHA_CERT_ENC = "enc:v1:";
const ENV_CHAVE_CRYPTO = "FISCAL_CERT_CRYPTO_KEY";

function bytesParaBase64(bytes: Uint8Array): string {
  let binario = "";
  for (let i = 0; i < bytes.length; i++) {
    binario += String.fromCharCode(bytes[i]);
  }
  return btoa(binario);
}

function base64ParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binario = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) {
    bytes[i] = binario.charCodeAt(i);
  }
  return bytes;
}

function hexParaBytes(hex: string): Uint8Array<ArrayBuffer> {
  const pares = hex.length / 2;
  const bytes = new Uint8Array(new ArrayBuffer(pares));
  for (let i = 0; i < pares; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function derivarChaveAes256Gcm(segredoOverride?: string): Promise<CryptoKey> {
  const rawSecret = String(segredoOverride ?? Deno.env.get(ENV_CHAVE_CRYPTO) ?? "").trim();
  if (!rawSecret) {
    throw new Error(
      `Secret ${ENV_CHAVE_CRYPTO} não configurada no ambiente Supabase. Configure antes de salvar ou ler senhas criptografadas.`
    );
  }

  let keyBytes: Uint8Array<ArrayBuffer>;
  if (/^[0-9a-fA-F]{64}$/.test(rawSecret)) {
    keyBytes = hexParaBytes(rawSecret);
  } else {
    let decodedOk = false;
    try {
      const candidate = base64ParaBytes(rawSecret);
      if (candidate.byteLength === 32) {
        keyBytes = candidate;
        decodedOk = true;
      }
    } catch {
      decodedOk = false;
    }

    if (!decodedOk) {
      // Passphrase arbitrária: deriva 256 bits determinísticos via SHA-256
      const encoded = new TextEncoder().encode(rawSecret);
      const digest = await crypto.subtle.digest("SHA-256", encoded);
      keyBytes = new Uint8Array(digest);
    }
  }

  return crypto.subtle.importKey(
    "raw",
    keyBytes!,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Verifica se o valor salvo em `lojas.certificado_senha_criptografada` já está no formato cifrado.
 */
export function senhaCertificadoEstaCriptografada(valor?: string | null): boolean {
  return typeof valor === "string" && valor.startsWith(PREFIXO_SENHA_CERT_ENC);
}

/**
 * Criptografa a senha do certificado A1 com AES-256-GCM e IV aleatório de 96 bits.
 * Nunca grava nem retorna texto puro em caso de erro de configuração.
 */
export async function criptografarSenhaCertificado(
  senhaPura: string,
  segredoOverride?: string
): Promise<string> {
  const limpa = String(senhaPura ?? "").trim();
  if (!limpa) {
    throw new Error("A senha do certificado A1 não pode estar vazia.");
  }

  const chave = await derivarChaveAes256Gcm(segredoOverride);
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const payloadBytes = new TextEncoder().encode(limpa);
  const cifrado = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    chave,
    payloadBytes
  );

  return `${PREFIXO_SENHA_CERT_ENC}${bytesParaBase64(iv)}:${bytesParaBase64(new Uint8Array(cifrado))}`;
}

/**
 * Descriptografa a senha do certificado A1.
 * Mantém compatibilidade com valores legados ainda em texto puro (sem prefixo `enc:v1:`).
 */
export async function descriptografarSenhaCertificado(
  valorArmazenado?: string | null,
  segredoOverride?: string
): Promise<{ senha: string; legadoTextoPuro: boolean } | null> {
  const bruto = String(valorArmazenado ?? "").trim();
  if (!bruto) return null;

  if (!senhaCertificadoEstaCriptografada(bruto)) {
    return { senha: bruto, legadoTextoPuro: true };
  }

  const resto = bruto.slice(PREFIXO_SENHA_CERT_ENC.length);
  const separador = resto.indexOf(":");
  if (separador <= 0) {
    throw new Error("Formato inválido de senha criptografada do certificado A1.");
  }

  const ivB64 = resto.slice(0, separador);
  const cipherB64 = resto.slice(separador + 1);
  if (!ivB64 || !cipherB64) {
    throw new Error("Payload incompleto de senha criptografada do certificado A1.");
  }

  const chave = await derivarChaveAes256Gcm(segredoOverride);
  const iv = base64ParaBytes(ivB64);
  const cipherBytes = base64ParaBytes(cipherB64);
  const decifrado = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    chave,
    cipherBytes
  );

  return {
    senha: new TextDecoder().decode(decifrado),
    legadoTextoPuro: false,
  };
}

/**
 * Leitura padronizada da senha do certificado A1 para Edge Functions fiscais.
 * Nunca registra a senha em logs; apenas alerta via `sistema_logs` se o valor ainda estiver legado em texto puro.
 */
export async function obterSenhaCertificadoLoja(
  supabaseAdmin: SupabaseClient<any>,
  lojaId: string,
  origemLog: string
): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("lojas")
    .select("certificado_senha_criptografada")
    .eq("id", lojaId)
    .maybeSingle();

  if (error) {
    await registrarLogEdge(supabaseAdmin, {
      lojaId,
      nivel: "ERROR",
      origem: origemLog,
      contexto: "ler_senha_certificado_a1",
      codigoErro: error.code || "CERT_PASS_READ_ERROR",
      erro: error,
    });
    return null;
  }

  const valor = (data?.certificado_senha_criptografada as string | null | undefined) ?? null;
  if (!valor) return null;

  const resultado = await descriptografarSenhaCertificado(valor);
  if (!resultado) return null;

  if (resultado.legadoTextoPuro) {
    await registrarLogEdge(supabaseAdmin, {
      lojaId,
      nivel: "WARN",
      origem: origemLog,
      contexto: "senha_certificado_legado_texto_puro",
      codigoErro: "CERT_PASS_PLAINTEXT_LEGACY",
      mensagem:
        "Senha do certificado A1 lida em formato legado (texto puro). Execute a migração via fiscal-salvar-senha-certificado (acao: migrar_existente).",
    });
  }

  return resultado.senha;
}
