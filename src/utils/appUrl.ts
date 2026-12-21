import { useSyncExternalStore } from 'react'; // 🔴 [INCLUSÃO]
import { supabase } from '../lib/supabase';

// 🔴 [ALTERAÇÃO] Fallback dinâmico sem domínio hardcoded (prioriza window.location.origin no navegador)
export function getFallbackPublicAppUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  const envUrl = (import.meta.env?.VITE_APP_URL || '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(envUrl) ? envUrl : '';
}

// 🔴 [ALTERAÇÃO] Mantido por compatibilidade sem valor fixo rubi.ia.br
export const DEFAULT_PUBLIC_APP_URL = getFallbackPublicAppUrl();

let cachedPublicAppUrl: string | null = null;
let hydratePromise: Promise<string> | null = null;
const listeners = new Set<() => void>(); // 🔴 [INCLUSÃO]

function notificarListenersPublicAppUrl(): void { // 🔴 [INCLUSÃO]
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  });
}

/**
 * Normaliza uma URL pública opcional removendo espaços e barras finais.
 * Retorna `null` quando vazia ou sem protocolo http(s) válido.
 */
// 🔴 [INCLUSÃO]
export function normalizeOptionalPublicAppUrl(url?: string | null): string | null {
  const clean = (url || '').trim().replace(/\/+$/, '');
  if (!clean) return null;
  if (!/^https?:\/\//i.test(clean)) return null;
  return clean;
}

/**
 * Normaliza a URL pública removendo espaços e barras finais.
 * Garante protocolo http(s) válido ou retorna o fallback dinâmico (window.location.origin).
 */
export function normalizePublicAppUrl(url?: string | null): string {
  return normalizeOptionalPublicAppUrl(url) || getFallbackPublicAppUrl(); // 🔴 [ALTERAÇÃO]
}

/**
 * Retorna a URL base pública do sistema em memória:
 * 1ª prioridade: `configuracoes_plataforma.url_publica_sistema` em cache
 * 2ª prioridade: `window.location.origin` (fallback dinâmico)
 */
export function getPublicAppUrl(): string {
  return cachedPublicAppUrl || getFallbackPublicAppUrl(); // 🔴 [ALTERAÇÃO]
}

/**
 * Retorna a URL base usada ao abrir/navegar para o Catálogo Online pelo painel:
 * - Em ambiente local (`localhost` ou `127.0.0.1`), utiliza `window.location.origin`.
 * - Nos demais ambientes (produção), utiliza `configuracoes_plataforma.url_publica_sistema`.
 */
export function getCatalogNavigationBaseUrl(publicAppUrl?: string): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const hostname = (window.location.hostname || '').toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return window.location.origin.replace(/\/+$/, '');
    }
  }
  return normalizeOptionalPublicAppUrl(publicAppUrl) || getPublicAppUrl();
}

/**
 * Atualiza imediatamente o cache em memória da URL base pública.
 * Se nulo/vazio, limpa o cache para utilizar o fallback dinâmico (`window.location.origin`).
 */
export function setPublicAppUrlCache(url?: string | null): string {
  const normalized = normalizeOptionalPublicAppUrl(url); // 🔴 [ALTERAÇÃO]
  cachedPublicAppUrl = normalized; // 🔴 [ALTERAÇÃO]
  notificarListenersPublicAppUrl(); // 🔴 [INCLUSÃO]
  return normalized || getFallbackPublicAppUrl(); // 🔴 [ALTERAÇÃO]
}

/**
 * Limpa/invalida o cache em memória da URL base pública e notifica componentes inscritos.
 */
// 🔴 [INCLUSÃO]
export function clearPublicAppUrlCache(): void {
  cachedPublicAppUrl = null;
  hydratePromise = null;
  notificarListenersPublicAppUrl();
}

/**
 * Inscreve listeners para atualizações imediatas da URL pública em memória.
 */
// 🔴 [INCLUSÃO]
export function subscribePublicAppUrl(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Hook reativo para consumir a URL base pública sempre sincronizada com o banco e cache.
 */
// 🔴 [INCLUSÃO]
export function usePublicAppUrl(): string {
  return useSyncExternalStore(subscribePublicAppUrl, getPublicAppUrl, getPublicAppUrl);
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

      if (!error && data) { // 🔴 [ALTERAÇÃO] Atualiza mesmo quando vazio/nulo para limpar cache obsoleto e ativar fallback local
        return setPublicAppUrlCache(data.url_publica_sistema);
      }
      return cachedPublicAppUrl || getFallbackPublicAppUrl(); // 🔴 [ALTERAÇÃO]
    } catch {
      return cachedPublicAppUrl || getFallbackPublicAppUrl(); // 🔴 [ALTERAÇÃO]
    } finally {
      hydratePromise = null;
    }
  })();

  hydratePromise = requisicao;
  return requisicao;
}
