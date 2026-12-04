import { supabase } from '../lib/supabase';

export const DEFAULT_PUBLIC_APP_URL = 'https://hubi-studio.ai.studio';

let cachedPublicAppUrl: string | null = null;
let hydratePromise: Promise<string> | null = null;

/**
 * Normaliza a URL pública removendo espaços e barras finais.
 * Garante protocolo http(s) válido ou retorna o fallback padrão.
 */
export function normalizePublicAppUrl(url?: string | null): string {
  const clean = (url || '').trim().replace(/\/+$/, '');
  if (!clean) return DEFAULT_PUBLIC_APP_URL;
  if (!/^https?:\/\//i.test(clean)) return DEFAULT_PUBLIC_APP_URL;
  return clean;
}

/**
 * Retorna a URL base pública do sistema em memória (com fallback seguro).
 */
export function getPublicAppUrl(): string {
  return cachedPublicAppUrl || DEFAULT_PUBLIC_APP_URL;
}

/**
 * Atualiza imediatamente o cache em memória da URL base pública.
 */
export function setPublicAppUrlCache(url?: string | null): string {
  const normalized = normalizePublicAppUrl(url);
  cachedPublicAppUrl = normalized;
  return normalized;
}

/**
 * Hidrata uma única vez (ou quando forçado) o cache a partir de `configuracoes_plataforma.url_publica_sistema`.
 */
export async function hydratePublicAppUrl(force = false): Promise<string> {
  if (!force && cachedPublicAppUrl) {
    return cachedPublicAppUrl;
  }

  if (!force && hydratePromise) {
    return hydratePromise;
  }

  const requisicao = (async (): Promise<string> => {
    try {
      const { data, error } = await supabase
        .from('configuracoes_plataforma')
        .select('url_publica_sistema')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data && typeof data.url_publica_sistema === 'string' && data.url_publica_sistema.trim()) {
        return setPublicAppUrlCache(data.url_publica_sistema);
      }
      return cachedPublicAppUrl || DEFAULT_PUBLIC_APP_URL;
    } catch {
      return cachedPublicAppUrl || DEFAULT_PUBLIC_APP_URL;
    } finally {
      hydratePromise = null;
    }
  })();

  hydratePromise = requisicao;
  return requisicao;
}
