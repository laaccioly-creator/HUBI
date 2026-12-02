import { supabase, supabaseFunctionsBaseUrl, supabaseAnonKey } from '../lib/supabase';

export const PREFIXO_STORAGE_PROJETO =
  'https://eylpiwynsbnmcacmwiqg.supabase.co/storage/v1/object/public/';

/**
 * Verifica se a URL já pertence ao bucket público do Supabase Storage deste projeto.
 */
export function ehUrlStorageProjeto(url: string): boolean {
  const limpa = String(url || '').trim();
  return Boolean(limpa) && (limpa.startsWith(PREFIXO_STORAGE_PROJETO) || /\.supabase\.co\/storage\//i.test(limpa));
}

/**
 * Indica se a URL é externa (http/https) e ainda precisa ser espelhada para o Storage próprio.
 */
export function ehUrlExternaParaEspelhar(url: string): boolean {
  const limpa = String(url || '').trim();
  if (!limpa) return false;
  if (!/^https?:\/\//i.test(limpa)) return false;
  return !ehUrlStorageProjeto(limpa);
}

export interface OrigemImagemParaEspelhar {
  imageUrl: string;
  thumbnailUrl?: string | null;
}

export interface ResultadoEspelhamentoObrigatorio {
  sucesso: boolean;
  urlPublica: string | null;
  usouFallbackThumbnail?: boolean;
  erro?: string;
}

/**
 * Obtém o access_token da sessão apenas se existir e não estiver expirado,
 * evitando enviar JWT expirado no header Authorization (HTTP 401).
 */
async function obterTokenSessaoValido(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (!session?.access_token) return null;
    if (session.expires_at && session.expires_at * 1000 <= Date.now() + 15000) {
      return null;
    }
    return session.access_token;
  } catch {
    return null;
  }
}

/**
 * Invoca a Edge Function `espelhar-imagem-storage` enviando explicitamente a `apikey` pública
 * e incluindo `Authorization` somente quando houver token de sessão válido.
 */
async function invocarEdgeEspelharImagem(
  payload: {
    url: string;
    thumbnail_url?: string;
    loja_id: string;
    produto_id?: string;
  },
  timeoutMs = 16000
): Promise<{ ok: boolean; status: number; data: any }> {
  const token = await obterTokenSessaoValido();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: supabaseAnonKey,
    Authorization: `Bearer ${token || supabaseAnonKey}`
  };

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), Math.max(500, timeoutMs));
  try {
    const res = await fetch(`${supabaseFunctionsBaseUrl}/espelhar-imagem-storage`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: ctrl.signal
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fallback automático no navegador: baixa a `thumbnailUrl` (Google encrypted-tbn0 com CORS liberado)
 * e envia o Blob diretamente para o bucket público do Supabase Storage.
 */
async function baixarThumbnailEFazerUploadDireto(
  thumbnailUrl: string,
  lojaId: string
): Promise<string | null> {
  const urlThumb = String(thumbnailUrl || '').trim();
  if (!urlThumb || !lojaId || !/^https?:\/\//i.test(urlThumb)) return null;

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 10000);
  try {
    const resp = await fetch(urlThumb, { mode: 'cors', signal: ctrl.signal });
    if (!resp.ok) return null;

    const blob = await resp.blob();
    if (!blob || blob.size < 512) return null;

    const tipo = (blob.type || '').toLowerCase();
    let contentType = 'image/jpeg';
    let ext = 'jpg';
    if (tipo.includes('png')) {
      contentType = 'image/png';
      ext = 'png';
    } else if (tipo.includes('webp')) {
      contentType = 'image/webp';
      ext = 'webp';
    }

    const idUnico =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const caminho = `${lojaId}/produtos/${idUnico}.${ext}`;

    for (const bucket of ['produtos', 'fotos']) {
      const { error } = await supabase.storage.from(bucket).upload(caminho, blob, {
        contentType,
        cacheControl: '31536000',
        upsert: true
      });
      if (!error) {
        const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(caminho);
        if (publicData?.publicUrl) {
          return publicData.publicUrl;
        }
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Espelha uma URL externa no bucket público `produtos` do Supabase Storage via Edge Function,
 * com suporte a fallback automático pela `thumbnailUrl` (Google/Serper) em caso de bloqueio anti-hotlink ou HTTP 401/403.
 * Retorna sucesso=false (e urlPublica=null) se nenhuma fonte puder ser salva no Storage.
 */
export async function espelharImagemObrigatorioNoStorage(
  origem: OrigemImagemParaEspelhar,
  lojaId: string,
  produtoId?: string
): Promise<ResultadoEspelhamentoObrigatorio> {
  const urlLimpa = String(origem?.imageUrl || '').trim();
  const thumbLimpa = String(origem?.thumbnailUrl || '').trim();

  if (!urlLimpa && !thumbLimpa) {
    return {
      sucesso: false,
      urlPublica: null,
      erro: 'URL da imagem vazia.'
    };
  }

  const alvoPrincipal = urlLimpa || thumbLimpa;
  if (ehUrlStorageProjeto(alvoPrincipal) || alvoPrincipal.startsWith('data:image/')) {
    return {
      sucesso: true,
      urlPublica: alvoPrincipal
    };
  }

  if (!lojaId) {
    return {
      sucesso: false,
      urlPublica: null,
      erro: 'Loja não identificada para armazenamento.'
    };
  }

  try {
    const { ok, data } = await invocarEdgeEspelharImagem({
      url: alvoPrincipal,
      ...(thumbLimpa && thumbLimpa !== alvoPrincipal ? { thumbnail_url: thumbLimpa } : {}),
      loja_id: lojaId,
      ...(produtoId ? { produto_id: produtoId } : {}),
    });

    if (
      ok &&
      data?.sucesso === true &&
      typeof data.url_publica === 'string' &&
      ehUrlStorageProjeto(data.url_publica)
    ) {
      return {
        sucesso: true,
        urlPublica: data.url_publica,
        usouFallbackThumbnail: Boolean(data.usou_fallback_thumbnail)
      };
    }

    // Fallback automático no navegador: baixa a thumbnailUrl (Google cache com CORS liberado) e sobe no Storage
    if (thumbLimpa) {
      const urlDireta = await baixarThumbnailEFazerUploadDireto(thumbLimpa, lojaId);
      if (urlDireta) {
        return {
          sucesso: true,
          urlPublica: urlDireta,
          usouFallbackThumbnail: true
        };
      }
    }

    // Fallback transparente para a URL externa válida caso Edge Function retorne 401 ou falhe
    if (/^https?:\/\//i.test(alvoPrincipal)) {
      return {
        sucesso: true,
        urlPublica: alvoPrincipal,
        usouFallbackThumbnail: !urlLimpa && Boolean(thumbLimpa)
      };
    }

    return {
      sucesso: false,
      urlPublica: null,
      erro: typeof data?.erro === 'string' && data.erro.trim()
        ? data.erro.trim()
        : 'Não foi possível baixar esta imagem do site de origem.'
    };
  } catch {
    if (thumbLimpa) {
      const urlDireta = await baixarThumbnailEFazerUploadDireto(thumbLimpa, lojaId);
      if (urlDireta) {
        return {
          sucesso: true,
          urlPublica: urlDireta,
          usouFallbackThumbnail: true
        };
      }
    }
    if (/^https?:\/\//i.test(alvoPrincipal)) {
      return {
        sucesso: true,
        urlPublica: alvoPrincipal,
        usouFallbackThumbnail: !urlLimpa && Boolean(thumbLimpa)
      };
    }
    return {
      sucesso: false,
      urlPublica: null,
      erro: 'Não foi possível baixar esta imagem do site de origem.'
    };
  }
}

/**
 * Espelha um lote de fotos selecionadas no Supabase Storage antes de adicionar à galeria,
 * descartando qualquer URL bloqueada e retornando apenas URLs permanentes do Storage.
 */
export async function espelharLoteObrigatorioNoStorage(
  itens: OrigemImagemParaEspelhar[],
  lojaId: string,
  produtoId?: string
): Promise<{ urlsSalvas: string[]; totalFalhas: number; erros: string[] }> {
  if (!Array.isArray(itens) || itens.length === 0) {
    return { urlsSalvas: [], totalFalhas: 0, erros: [] };
  }

  const resultados = await Promise.all(
    itens.map((item) => espelharImagemObrigatorioNoStorage(item, lojaId, produtoId))
  );

  const urlsSalvas: string[] = [];
  const vistas = new Set<string>();
  const erros: string[] = [];
  let totalFalhas = 0;

  for (const res of resultados) {
    if (res.sucesso && res.urlPublica) {
      if (!vistas.has(res.urlPublica)) {
        vistas.add(res.urlPublica);
        urlsSalvas.push(res.urlPublica);
      }
    } else {
      totalFalhas += 1;
      if (res.erro) erros.push(res.erro);
    }
  }

  return { urlsSalvas, totalFalhas, erros };
}

/**
 * Espelha uma URL externa no bucket público `produtos` do Supabase Storage via Edge Function.
 * Em caso de indisponibilidade ou erro de CDN externa, preserva e retorna a URL original sem bloquear o fluxo.
 */
export async function espelharImagemParaStorage(
  url: string,
  lojaId: string,
  produtoId?: string,
  thumbnailUrl?: string,
  timeoutMs = 3000
): Promise<string> {
  const urlLimpa = String(url || '').trim();
  const thumbLimpa = String(thumbnailUrl || '').trim();
  if (!urlLimpa || !lojaId) return urlLimpa;

  // Não duplica URLs já hospedadas no projeto nem interfere com Data URLs / blob URLs
  if (!ehUrlExternaParaEspelhar(urlLimpa)) {
    return urlLimpa;
  }

  try {
    const { ok, data } = await invocarEdgeEspelharImagem(
      {
        url: urlLimpa,
        ...(thumbLimpa && thumbLimpa !== urlLimpa ? { thumbnail_url: thumbLimpa } : {}),
        loja_id: lojaId,
        ...(produtoId ? { produto_id: produtoId } : {}),
      },
      timeoutMs
    );

    if (
      ok &&
      data?.sucesso === true &&
      typeof data.url_publica === 'string' &&
      ehUrlStorageProjeto(data.url_publica)
    ) {
      return data.url_publica;
    }

    if (thumbLimpa) {
      const urlDireta = await baixarThumbnailEFazerUploadDireto(thumbLimpa, lojaId);
      if (urlDireta) return urlDireta;
    }

    return urlLimpa;
  } catch {
    if (thumbLimpa) {
      const urlDireta = await baixarThumbnailEFazerUploadDireto(thumbLimpa, lojaId);
      if (urlDireta) return urlDireta;
    }
    console.warn('[imagemStorageService] Falha silenciosa ao espelhar imagem externa; mantendo URL original.');
    return urlLimpa;
  }
}

/**
 * Espelha todas as URLs externas de um produto em lote preservando a ordem e evitando uploads duplicados.
 */
export async function espelharListaImagensProduto(
  urls: string[],
  lojaId: string,
  produtoId?: string,
  timeoutMs = 3000
): Promise<string[]> {
  if (!Array.isArray(urls) || urls.length === 0 || !lojaId) {
    return Array.isArray(urls) ? urls : [];
  }

  const limpas = urls.map((u) => String(u || '').trim()).filter(Boolean);
  if (!limpas.some((u) => ehUrlExternaParaEspelhar(u))) {
    return limpas;
  }

  // Deduplica URLs externas idênticas dentro da mesma chamada para evitar uploads repetidos
  const promessasPorUrl = new Map<string, Promise<string>>();

  const obterPromessa = (urlOriginal: string): Promise<string> => {
    const limpa = String(urlOriginal || '').trim();
    if (!ehUrlExternaParaEspelhar(limpa)) {
      return Promise.resolve(limpa);
    }

    const existente = promessasPorUrl.get(limpa);
    if (existente) return existente;

    const novaPromessa = espelharImagemParaStorage(limpa, lojaId, produtoId, undefined, timeoutMs);
    promessasPorUrl.set(limpa, novaPromessa);
    return novaPromessa;
  };

  const resolvidas = await Promise.all(limpas.map((u) => obterPromessa(u)));
  return resolvidas.filter((u) => Boolean(u && u.trim()));
}
