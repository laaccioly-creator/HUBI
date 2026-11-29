import { supabase } from '../lib/supabase';

export const PREFIXO_STORAGE_PROJETO =
  'https://eylpiwynsbnmcacmwiqg.supabase.co/storage/v1/object/public/';

/**
 * Verifica se a URL já pertence ao bucket público do Supabase Storage deste projeto.
 */
export function ehUrlStorageProjeto(url: string): boolean {
  const limpa = String(url || '').trim();
  return Boolean(limpa) && limpa.startsWith(PREFIXO_STORAGE_PROJETO);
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
 * Espelha uma URL externa no bucket público `produtos` do Supabase Storage via Edge Function,
 * com suporte a fallback automático pela `thumbnailUrl` (Google/Serper) em caso de bloqueio anti-hotlink.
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
    const { data, error } = await supabase.functions.invoke('espelhar-imagem-storage', {
      body: {
        url: alvoPrincipal,
        ...(thumbLimpa && thumbLimpa !== alvoPrincipal ? { thumbnail_url: thumbLimpa } : {}),
        loja_id: lojaId,
        ...(produtoId ? { produto_id: produtoId } : {}),
      },
    });

    if (error) {
      return {
        sucesso: false,
        urlPublica: null,
        erro: 'Falha ao conectar com o servidor de armazenamento de imagens.'
      };
    }

    if (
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

    return {
      sucesso: false,
      urlPublica: null,
      erro: typeof data?.erro === 'string' && data.erro.trim()
        ? data.erro.trim()
        : 'Não foi possível baixar esta imagem do site de origem.'
    };
  } catch {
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
  thumbnailUrl?: string
): Promise<string> {
  const urlLimpa = String(url || '').trim();
  const thumbLimpa = String(thumbnailUrl || '').trim();
  if (!urlLimpa || !lojaId) return urlLimpa;

  // Não duplica URLs já hospedadas no projeto nem interfere com Data URLs / blob URLs
  if (!ehUrlExternaParaEspelhar(urlLimpa)) {
    return urlLimpa;
  }

  try {
    const { data, error } = await supabase.functions.invoke('espelhar-imagem-storage', {
      body: {
        url: urlLimpa,
        ...(thumbLimpa && thumbLimpa !== urlLimpa ? { thumbnail_url: thumbLimpa } : {}),
        loja_id: lojaId,
        ...(produtoId ? { produto_id: produtoId } : {}),
      },
    });

    if (error) {
      console.warn('[imagemStorageService] Aviso ao invocar espelhar-imagem-storage; mantendo URL original.');
      return urlLimpa;
    }

    if (
      data?.sucesso === true &&
      typeof data.url_publica === 'string' &&
      ehUrlStorageProjeto(data.url_publica)
    ) {
      return data.url_publica;
    }

    return urlLimpa;
  } catch {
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
  produtoId?: string
): Promise<string[]> {
  if (!Array.isArray(urls) || urls.length === 0 || !lojaId) {
    return Array.isArray(urls) ? urls : [];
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

    const novaPromessa = espelharImagemParaStorage(limpa, lojaId, produtoId);
    promessasPorUrl.set(limpa, novaPromessa);
    return novaPromessa;
  };

  const resolvidas = await Promise.all(urls.map((u) => obterPromessa(u)));
  return resolvidas.filter((u) => Boolean(u && u.trim()));
}
