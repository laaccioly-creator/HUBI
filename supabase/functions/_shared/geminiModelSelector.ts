// Módulo compartilhado: supabase/functions/_shared/geminiModelSelector.ts
// Seletor dinâmico centralizado de modelos Google Gemini com cache em memória (15 min),
// ordenação decrescente por versão (major.minor), perfis principal/economico e seletor isolado de TTS.

export type PerfilModeloGemini = "principal" | "economico";

export const TTL_CACHE_MODELOS_MS = 60 * 60 * 1000;
const TIMEOUT_DESCOBERTA_MODELOS_MS = 3000;

export const MODELOS_CONTINGENCIA_PRINCIPAL = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

export const MODELOS_CONTINGENCIA_ECONOMICO = [
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

export const MODELOS_CONTINGENCIA_TTS = [
  "gemini-2.5-flash-preview-tts",
  "gemini-2.5-pro-preview-tts",
] as const;

interface EntradaCacheModelos {
  modelosEstaveis: string[];
  modelosTts: string[];
  expiraEm: number;
}

const cacheDescobertaPorChave = new Map<string, EntradaCacheModelos>();
const requisicoesDescobertaEmAndamento = new Map<
  string,
  Promise<{ modelosEstaveis: string[]; modelosTts: string[] } | null>
>();

export function invalidarCacheModelosGemini(apiKey?: string): void {
  if (apiKey && apiKey.trim()) {
    cacheDescobertaPorChave.delete(apiKey.trim());
  } else {
    cacheDescobertaPorChave.clear();
  }
}

export function extrairVersaoGemini(nome: string): { major: number; minor: number } {
  const limpo = String(nome || "").replace(/^models\//i, "").trim().toLowerCase();
  const match = limpo.match(/^gemini-(\d+)(?:\.(\d+))?(?:-|$)/i);
  if (!match) return { major: 0, minor: 0 };
  const major = Number(match[1] || 0);
  const minor = Number(match[2] || 0);
  return {
    major: Number.isFinite(major) ? major : 0,
    minor: Number.isFinite(minor) ? minor : 0,
  };
}

export function ehModeloTextoEstavelHomologado(nomeBruto: string): boolean {
  const nome = String(nomeBruto || "").replace(/^models\//i, "").trim().toLowerCase();
  if (!nome.startsWith("gemini-")) return false;
  if (!nome.includes("flash")) return false;

  const termosExcluidos = [
    "gemini-1.0",
    "gemini-1.5",
    "preview",
    "-exp",
    "experimental",
    "thinking",
    "gemma",
    "learnlm",
    "embedding",
    "aqa",
    "bison",
    "robotics",
    "computer-use",
    "deep-research",
    "tts",
    "image",
    "live",
    "realtime",
    "customtools",
    "antigravity",
    "lyria",
    "nano",
    "-latest",
  ];

  return !termosExcluidos.some((termo) => nome.includes(termo));
}

export function ehModeloTtsCompativel(nomeBruto: string): boolean {
  const nome = String(nomeBruto || "").replace(/^models\//i, "").trim().toLowerCase();
  if (!nome.startsWith("gemini-")) return false;
  if (!nome.includes("tts")) return false;

  const termosExcluidos = [
    "gemini-1.0",
    "gemini-1.5",
    "embedding",
    "aqa",
    "bison",
    "image",
    "live",
    "realtime",
    "lyria",
  ];

  return !termosExcluidos.some((termo) => nome.includes(termo));
}

export function ordenarModelosPorPerfil(
  modelos: string[],
  perfil: PerfilModeloGemini = "principal"
): string[] {
  const unicos = Array.from(
    new Set(
      (modelos || [])
        .map((m) => String(m || "").replace(/^models\//i, "").trim())
        .filter(Boolean)
    )
  );

  const compararVersaoDesc = (a: string, b: string): number => {
    const va = extrairVersaoGemini(a);
    const vb = extrairVersaoGemini(b);
    if (vb.major !== va.major) return vb.major - va.major;
    if (vb.minor !== va.minor) return vb.minor - va.minor;
    return 0;
  };

  if (perfil === "economico") {
    const lites = unicos
      .filter((m) => m.toLowerCase().includes("lite"))
      .sort((a, b) => compararVersaoDesc(a, b) || a.length - b.length);
    const flashes = unicos
      .filter((m) => !m.toLowerCase().includes("lite"))
      .sort((a, b) => compararVersaoDesc(a, b) || a.length - b.length);
    return [...lites, ...flashes];
  }

  return [...unicos].sort((a, b) => {
    const diffVer = compararVersaoDesc(a, b);
    if (diffVer !== 0) return diffVer;
    const aLite = a.toLowerCase().includes("lite") ? 1 : 0;
    const bLite = b.toLowerCase().includes("lite") ? 1 : 0;
    if (aLite !== bLite) return aLite - bLite;
    return a.length - b.length;
  });
}

function ordenarModelosTts(modelos: string[]): string[] {
  const unicos = Array.from(
    new Set(
      (modelos || [])
        .map((m) => String(m || "").replace(/^models\//i, "").trim())
        .filter(Boolean)
    )
  );

  return unicos.sort((a, b) => {
    const va = extrairVersaoGemini(a);
    const vb = extrairVersaoGemini(b);
    if (vb.major !== va.major) return vb.major - va.major;
    if (vb.minor !== va.minor) return vb.minor - va.minor;
    const aFlash = a.toLowerCase().includes("flash") ? 0 : 1;
    const bFlash = b.toLowerCase().includes("flash") ? 0 : 1;
    if (aFlash !== bFlash) return aFlash - bFlash;
    const aPreview = a.toLowerCase().includes("preview") ? 1 : 0;
    const bPreview = b.toLowerCase().includes("preview") ? 1 : 0;
    return aPreview - bPreview;
  });
}

async function descobrirModelosNaGoogleApi(
  apiKey: string,
  forcarAtualizacao = false
): Promise<{ modelosEstaveis: string[]; modelosTts: string[] } | null> {
  const chave = (apiKey || "").trim();
  if (!chave) return null;

  if (!forcarAtualizacao) {
    const emCache = cacheDescobertaPorChave.get(chave);
    if (emCache && emCache.expiraEm > Date.now()) {
      return {
        modelosEstaveis: emCache.modelosEstaveis,
        modelosTts: emCache.modelosTts,
      };
    }
  }

  if (!forcarAtualizacao) {
    const emAndamento = requisicoesDescobertaEmAndamento.get(chave);
    if (emAndamento) return emAndamento;
  }

  const promessa = (async (): Promise<{ modelosEstaveis: string[]; modelosTts: string[] } | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_DESCOBERTA_MODELOS_MS);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(chave)}`;
      const res = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      const models = Array.isArray(data?.models) ? data.models : [];

      const geradores = models.filter((m: { supportedGenerationMethods?: unknown }) =>
        Array.isArray(m?.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes("generateContent")
      );

      const estaveisBrutos: string[] = [];
      const ttsBrutos: string[] = [];

      for (const m of geradores as Array<{ name?: unknown }>) {
        const nomeLimpo = String(m?.name || "").replace(/^models\//i, "").trim();
        if (!nomeLimpo) continue;
        if (ehModeloTtsCompativel(nomeLimpo)) {
          ttsBrutos.push(nomeLimpo);
        } else if (ehModeloTextoEstavelHomologado(nomeLimpo)) {
          estaveisBrutos.push(nomeLimpo);
        }
      }

      const modelosEstaveis = ordenarModelosPorPerfil(estaveisBrutos, "principal");
      const modelosTts = ordenarModelosTts(ttsBrutos);

      if (modelosEstaveis.length > 0 || modelosTts.length > 0) {
        cacheDescobertaPorChave.set(chave, {
          modelosEstaveis,
          modelosTts,
          expiraEm: Date.now() + TTL_CACHE_MODELOS_MS,
        });
      }

      return { modelosEstaveis, modelosTts };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();

  requisicoesDescobertaEmAndamento.set(chave, promessa);
  try {
    return await promessa;
  } finally {
    requisicoesDescobertaEmAndamento.delete(chave);
  }
}

export async function obterModelosGeminiPorPerfil(
  apiKey: string,
  perfil: PerfilModeloGemini = "principal",
  forcarAtualizacao = false
): Promise<string[]> {
  const descoberta = await descobrirModelosNaGoogleApi(apiKey, forcarAtualizacao);
  if (descoberta && descoberta.modelosEstaveis.length > 0) {
    return ordenarModelosPorPerfil(descoberta.modelosEstaveis, perfil);
  }
  return perfil === "economico"
    ? [...MODELOS_CONTINGENCIA_ECONOMICO]
    : [...MODELOS_CONTINGENCIA_PRINCIPAL];
}

export async function obterModelosGeminiTts(
  apiKey: string,
  forcarAtualizacao = false
): Promise<string[]> {
  const descoberta = await descobrirModelosNaGoogleApi(apiKey, forcarAtualizacao);
  if (descoberta && descoberta.modelosTts.length > 0) {
    console.info("[geminiModelSelector] Modelos TTS dinâmicos selecionados:", descoberta.modelosTts);
    return [...descoberta.modelosTts];
  }
  console.warn(
    "[geminiModelSelector] Descoberta dinâmica de TTS indisponível/vazia; usando contingência:",
    MODELOS_CONTINGENCIA_TTS
  );
  return [...MODELOS_CONTINGENCIA_TTS];
}

export function sanitizarGenerationConfigParaModelo(
  generationConfig: Record<string, unknown> | undefined,
  modelo: string
): Record<string, unknown> {
  const clone: Record<string, unknown> =
    generationConfig && typeof generationConfig === "object" ? { ...generationConfig } : {};
  const modeloLower = String(modelo || "").toLowerCase();

  if (modeloLower.includes("-tts")) {
    delete clone.thinkingConfig;
    return clone;
  }

  const { major, minor } = extrairVersaoGemini(modeloLower);
  const thinkingAtual =
    clone.thinkingConfig && typeof clone.thinkingConfig === "object"
      ? ({ ...(clone.thinkingConfig as Record<string, unknown>) })
      : {};

  if (major >= 3) {
    const level =
      typeof thinkingAtual.thinkingLevel === "string" && thinkingAtual.thinkingLevel.trim()
        ? thinkingAtual.thinkingLevel
        : "minimal";
    delete thinkingAtual.thinkingBudget;
    clone.thinkingConfig = {
      ...thinkingAtual,
      thinkingLevel: level,
    };
  } else if (major === 2 && minor === 5) {
    const budget =
      typeof thinkingAtual.thinkingBudget === "number" && Number.isFinite(thinkingAtual.thinkingBudget)
        ? thinkingAtual.thinkingBudget
        : 0;
    delete thinkingAtual.thinkingLevel;
    clone.thinkingConfig = {
      ...thinkingAtual,
      thinkingBudget: budget,
    };
  } else {
    delete clone.thinkingConfig;
  }

  return clone;
}

export function ehErroChaveGeminiInvalida(status: number, errorText: string): boolean {
  const errLower = String(errorText || "").toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    (status === 400 &&
      (errLower.includes("api_key_invalid") ||
        errLower.includes("api key not valid") ||
        errLower.includes("expired")))
  );
}

export function extrairTextoPartesGemini(parts: unknown[]): string {
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p): p is { text: string; thought?: boolean } => {
      if (!p || typeof p !== "object") return false;
      const item = p as { text?: unknown; thought?: unknown };
      return !item.thought && typeof item.text === "string" && item.text.trim().length > 0;
    })
    .map((p) => p.text)
    .join("\n")
    .trim();
}

export function extrairChaveGeminiRegistroLoja(
  registro: { gemini_api_key?: unknown; configuracoes_extras?: unknown } | null | undefined
): string {
  if (!registro) return "";
  if (typeof registro.gemini_api_key === "string" && registro.gemini_api_key.trim()) {
    return registro.gemini_api_key.trim();
  }
  let extras = registro.configuracoes_extras;
  if (typeof extras === "string") {
    try {
      extras = JSON.parse(extras);
    } catch {
      extras = null;
    }
  }
  if (extras && typeof extras === "object") {
    const iaObj = (extras as { ia?: { gemini_api_key?: unknown } }).ia;
    if (typeof iaObj?.gemini_api_key === "string" && iaObj.gemini_api_key.trim()) {
      return iaObj.gemini_api_key.trim();
    }
  }
  return "";
}

export async function resolverChavesGeminiCandidatas(
  supabaseAdmin: {
    from: (table: string) => any;
  } | null | undefined,
  loja: {
    id?: string | null;
    organizacao_id?: string | null;
    gemini_api_key?: unknown;
    configuracoes_extras?: unknown;
  } | null | undefined
): Promise<string[]> {
  const chaves: string[] = [];
  const adicionar = (valor: unknown) => {
    if (typeof valor === "string" && valor.trim()) {
      const limpa = valor.trim();
      if (!chaves.includes(limpa)) chaves.push(limpa);
    }
  };

  adicionar(extrairChaveGeminiRegistroLoja(loja));

  // Caminho rápido: se a loja já possui chave própria configurada, evita 2 round-trips extras ao Supabase
  if (chaves.length > 0) {
    return chaves;
  }

  const buscarIrmas =
    loja?.organizacao_id && supabaseAdmin
      ? supabaseAdmin
          .from("lojas")
          .select("ativo, gemini_api_key, configuracoes_extras")
          .eq("organizacao_id", loja.organizacao_id)
          .neq("id", loja.id)
          .limit(20)
          .then((res: any) => res, () => ({ data: null }))
      : Promise.resolve({ data: null });

  const buscarPlataforma = supabaseAdmin
    ? supabaseAdmin
        .from("configuracoes_plataforma")
        .select("gemini_api_key")
        .limit(10)
        .then((res: any) => res, () => ({ data: null }))
    : Promise.resolve({ data: null });

  const [irmasRes, cfgsRes] = await Promise.all([buscarIrmas, buscarPlataforma]);

  if (Array.isArray(irmasRes?.data)) {
    const ordenadas = [
      ...irmasRes.data.filter((item: { ativo?: boolean }) => item.ativo !== false),
      ...irmasRes.data.filter((item: { ativo?: boolean }) => item.ativo === false),
    ];
    for (const irma of ordenadas) {
      adicionar(extrairChaveGeminiRegistroLoja(irma));
    }
  }

  if (Array.isArray(cfgsRes?.data)) {
    for (const row of cfgsRes.data as Array<Record<string, unknown>>) {
      adicionar(row.gemini_api_key);
      if (row.chave === "gemini_api_key") {
        adicionar(row.valor);
      }
    }
  }

  adicionar(Deno.env.get("GEMINI_API_KEY"));
  adicionar(Deno.env.get("GOOGLE_AI_STUDIO_API_KEY"));
  return chaves;
}
