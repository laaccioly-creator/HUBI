import { supabase } from '../lib/supabase';

export type NivelLog = 'ERROR' | 'WARN' | 'FATAL' | 'INFO';

export interface EntradaLog {
  loja_id?: string | null;
  organizacao_id?: string | null;
  usuario_id?: string | null;
  nivel: NivelLog;
  origem: string;
  contexto: string;
  mensagem: string;
  codigo_erro?: string | null;
  stack_trace?: string | null;
  rota_url?: string | null;
  dispositivo_info?: string | null;
}

export interface ContextoGlobalLogger {
  lojaId?: string | null;
  organizacaoId?: string | null;
  usuarioId?: string | null;
}

export interface OpcoesDiagnostico {
  /** Módulo ou fluxo auditado (ex.: 'IA-Produto') */
  origem: string;
  /** Identificador curto da etapa (ex.: 'captura_foto', 'visao_gemini', 'timeout_total') */
  contexto: string;
  /** Nível do evento persistido em `public.sistema_logs` (padrão: 'INFO') */
  nivel?: 'INFO' | 'WARN' | 'ERROR';
  /** Duração medida da etapa em milissegundos */
  tempoMs?: number;
  /** Tamanho da imagem/payload em KB, quando aplicável */
  tamanhoKb?: number;
  /** Descrição objetiva da etapa ou resultado (texto puro, sem JSONB/PII) */
  detalhe?: string;
  /** Tenant opcional; se omitido usa o contexto global do logger */
  lojaId?: string | null;
  /** Código curto de erro/timeout (ex.: 'TIMEOUT', 'MAX_TOKENS', 'HTTP_504') */
  codigoErro?: string | null;
  /** Objeto de erro original (mensagem e stack são sanitizados) */
  erro?: unknown;
  /** Força flush imediato (automático quando nivel === 'ERROR' ou timeout) */
  imediato?: boolean;
}

/**
 * Sanitizador de PII e Segredos para conformidade estrita com LGPD (pii-leak-detector)
 */
function sanitizarTexto(texto: string): string {
  if (!texto) return '';

  return texto
    // E-mails
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '***@***.***')
    // CPFs formatados ou numéricos (11 dígitos)
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '***.***.***-**')
    // CNPJs formatados
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '**.***.***/****-**')
    // Telefones / WhatsApp (ex: +55 81 99999-9999 ou (81) 99999-9999)
    .replace(/(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?(?:9?\d{4}[-\s]?\d{4})\b/g, '(**) *****-****')
    // Chaves de API / Bearer Tokens / Secrets
    .replace(/(Bearer\s+)[a-zA-Z0-9\-._~+/]+=*/gi, '$1[TOKEN_REDACTED]')
    .replace(/(sk_live_[a-zA-Z0-9_]+|key-[a-zA-Z0-9_]+|serpapi_[a-zA-Z0-9_]+|APP_USR-[A-Za-z0-9\-]+|TEST-[A-Za-z0-9\-]+)/gi, '[API_KEY_REDACTED]');
}

const QUERY_PARAMS_SENSIVEIS =
  /^(?:access_token|refresh_token|id_token|token|api_?key|serpapi_key|client_secret|secret|password|senha|authorization|auth|jwt|code|csc_codigo|signature|sig|hash|cpf|cnpj|email|e-mail|telefone|whatsapp|fone|phone|celular)$/i;

/**
 * Sanitiza URL/rota removendo query params e hashes sensíveis (tokens, chaves, PII)
 */
function sanitizarRotaUrl(rota: string | null | undefined): string | null {
  if (!rota) return null;
  const bruta = String(rota).trim();
  if (!bruta) return null;

  try {
    const base = 'https://hubi.local';
    const url = new URL(bruta, base);
    const paramsLimpos = new URLSearchParams();
    url.searchParams.forEach((valor, chave) => {
      if (QUERY_PARAMS_SENSIVEIS.test(chave)) {
        paramsLimpos.set(chave, '[REDACTED]');
      } else {
        paramsLimpos.set(chave, sanitizarTexto(valor));
      }
    });
    const queryStr = paramsLimpos.toString();
    const caminhoBase = bruta.startsWith('http://') || bruta.startsWith('https://')
      ? `${url.origin}${url.pathname}`
      : url.pathname;
    const resultado = queryStr ? `${caminhoBase}?${queryStr}` : caminhoBase;
    return sanitizarTexto(resultado).slice(0, 255);
  } catch {
    return sanitizarTexto(bruta.split('#')[0]).slice(0, 255);
  }
}

/**
 * Sanitiza metadados de dispositivo/user-agent antes da persistência
 */
function sanitizarDispositivoInfo(info: string | null | undefined): string | null {
  if (!info) return null;
  const limpo = sanitizarTexto(String(info).trim()).replace(/[\r\n]+/g, ' ');
  return limpo ? limpo.slice(0, 255) : null;
}

class LoggerService {
  private static instance: LoggerService;
  private filaLogs: EntradaLog[] = [];
  private timeoutEnvio: NodeJS.Timeout | null = null;
  private enviando: boolean = false;
  private contextoGlobal: ContextoGlobalLogger = {};

  private constructor() {
    // Registra flush automático para não perder erros ao fechar/ocultar aba ou app
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        void this.flush();
      });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          void this.flush();
        }
      });
    }
  }

  public static getInstance(): LoggerService {
    if (!LoggerService.instance) {
      LoggerService.instance = new LoggerService();
    }
    return LoggerService.instance;
  }

  /**
   * Define o contexto global de tenant/usuário ativo para enriquecer logs automáticos
   */
  public definirContexto(contexto: ContextoGlobalLogger): void {
    this.contextoGlobal = { ...this.contextoGlobal, ...contexto };
  }

  /**
   * Registra um erro crítico ou exceção no sistema com despacho imediato
   */
  public error(
    origem: string,
    contexto: string,
    erro: unknown,
    opcoes?: Partial<EntradaLog>
  ): void {
    this.registrar('ERROR', origem, contexto, erro, opcoes, true);
  }

  /**
   * Registra um alerta operacional ou aviso de salvaguarda
   */
  public warn(
    origem: string,
    contexto: string,
    mensagem: string,
    opcoes?: Partial<EntradaLog>
  ): void {
    this.registrar('WARN', origem, contexto, mensagem, opcoes);
  }

  /**
   * Registra uma falha fatal com despacho imediato
   */
  public fatal(
    origem: string,
    contexto: string,
    erro: unknown,
    opcoes?: Partial<EntradaLog>
  ): void {
    this.registrar('FATAL', origem, contexto, erro, { ...opcoes }, true);
  }

  /**
   * Registra um evento informativo de auditoria
   */
  public info(
    origem: string,
    contexto: string,
    mensagem: string,
    opcoes?: Partial<EntradaLog>
  ): void {
    this.registrar('INFO', origem, contexto, mensagem, opcoes);
  }

  /**
   * Registra diagnóstico estruturado em texto puro em `public.sistema_logs` (sem JSONB)
   * e espelha sempre no console para facilitar depuração no mobile.
   *
   * Exemplo de uso:
   * ```ts
   * registrarDiagnosticoMobile({
   *   origem: 'IA-Produto',
   *   contexto: 'captura_foto',
   *   tempoMs: 142,
   *   tamanhoKb: 38,
   *   detalhe: 'Compressão concluída',
   *   lojaId: loja?.id
   * });
   * ```
   */
  public diagnostico(opcoes: OpcoesDiagnostico): void {
    const nivel = opcoes.nivel ?? 'INFO';
    const prefixos: string[] = [];
    if (typeof opcoes.tempoMs === 'number' && Number.isFinite(opcoes.tempoMs)) {
      prefixos.push(`${Math.round(opcoes.tempoMs)}ms`);
    }
    if (typeof opcoes.tamanhoKb === 'number' && Number.isFinite(opcoes.tamanhoKb)) {
      prefixos.push(`${Math.round(opcoes.tamanhoKb)} KB`);
    }

    const erroMsg =
      opcoes.erro instanceof Error
        ? opcoes.erro.message
        : typeof opcoes.erro === 'string'
        ? opcoes.erro
        : '';
    const corpo = [opcoes.detalhe, erroMsg].filter((p) => Boolean(p && p.trim())).join(' | ') || opcoes.contexto;
    const mensagemFinal = prefixos.length > 0 ? `[${prefixos.join(' | ')}] ${corpo}` : corpo;

    const linhaConsole = `[${opcoes.origem}] ${opcoes.contexto}: ${mensagemFinal}`;
    if (nivel === 'ERROR') {
      console.error(linhaConsole, opcoes.erro ?? '');
    } else if (nivel === 'WARN') {
      console.warn(linhaConsole);
    } else {
      console.log(linhaConsole);
    }

    const ehTimeout =
      Boolean(opcoes.codigoErro && opcoes.codigoErro.toUpperCase().includes('TIMEOUT')) ||
      /timeout|tempo limite|demorou mais|aborterror/i.test(mensagemFinal);
    const deveFlushImediato = opcoes.imediato ?? (nivel === 'ERROR' || ehTimeout);

    const conteudo: unknown =
      opcoes.erro instanceof Error
        ? Object.assign(new Error(mensagemFinal), {
            stack: opcoes.erro.stack,
            code: opcoes.codigoErro || (opcoes.erro as { code?: string }).code || (ehTimeout ? 'TIMEOUT' : undefined),
          })
        : mensagemFinal;

    this.registrar(
      nivel,
      opcoes.origem,
      opcoes.contexto,
      conteudo,
      {
        loja_id: opcoes.lojaId,
        codigo_erro: opcoes.codigoErro || (ehTimeout ? 'TIMEOUT' : null),
      },
      deveFlushImediato
    );
  }

  /**
   * Dispara imediatamente o envio da fila pendente para `public.sistema_logs`.
   */
  public async flush(): Promise<void> {
    if (this.timeoutEnvio) {
      clearTimeout(this.timeoutEnvio);
      this.timeoutEnvio = null;
    }
    await this.despacharFila();
  }

  /**
   * Processa a entrada de log, sanitiza PII e adiciona à fila de despacho
   */
  private registrar(
    nivel: NivelLog,
    origem: string,
    contexto: string,
    conteudo: unknown,
    opcoes?: Partial<EntradaLog>,
    imediato: boolean = false
  ): void {
    let mensagemBruta = '';
    let stackTrace: string | null = null;
    let codigoErro: string | null = null;

    if (conteudo instanceof Error) {
      mensagemBruta = conteudo.message || 'Erro sem mensagem definida';
      stackTrace = conteudo.stack || null;
      codigoErro = (conteudo as any).code || null;
    } else if (typeof conteudo === 'string') {
      mensagemBruta = conteudo;
    } else if (conteudo && typeof conteudo === 'object') {
      mensagemBruta = (conteudo as any).message || JSON.stringify(conteudo);
      codigoErro = (conteudo as any).code || null;
    } else {
      mensagemBruta = String(conteudo);
    }

    const mensagemSanitizada = sanitizarTexto(mensagemBruta);
    const stackSanitizada = stackTrace ? sanitizarTexto(stackTrace) : null;
    const rotaAtual = typeof window !== 'undefined' ? window.location.pathname + window.location.search : null;
    const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 250) : null;

    const entrada: EntradaLog = {
      loja_id: opcoes?.loja_id || this.contextoGlobal.lojaId || null,
      organizacao_id: opcoes?.organizacao_id || this.contextoGlobal.organizacaoId || null,
      usuario_id: opcoes?.usuario_id || this.contextoGlobal.usuarioId || null,
      nivel,
      origem: origem.slice(0, 60),
      contexto: contexto.slice(0, 120),
      mensagem: mensagemSanitizada.slice(0, 4000),
      codigo_erro: (codigoErro || opcoes?.codigo_erro || null)?.toString().slice(0, 50),
      stack_trace: stackSanitizada ? stackSanitizada.slice(0, 6000) : null,
      rota_url: sanitizarRotaUrl(opcoes?.rota_url || rotaAtual),
      dispositivo_info: sanitizarDispositivoInfo(opcoes?.dispositivo_info || userAgent),
    };

    // Log visual no console em ambiente de desenvolvimento
    if (import.meta.env.DEV) {
      const estilo =
        nivel === 'FATAL'
          ? 'color: #ff0055; font-weight: bold;'
          : nivel === 'ERROR'
          ? 'color: #ef4444; font-weight: bold;'
          : nivel === 'WARN'
          ? 'color: #f59e0b; font-weight: bold;'
          : 'color: #10b981;';

      console.groupCollapsed(`%c[HUBI ${nivel}] ${origem} -> ${contexto}`, estilo);
      console.log('Mensagem:', mensagemSanitizada);
      if (stackTrace) console.log('Stack:', stackTrace);
      console.log('Metadados:', entrada);
      console.groupEnd();
    }

    this.filaLogs.push(entrada);

    if (imediato || this.filaLogs.length >= 10) {
      if (this.timeoutEnvio) {
        clearTimeout(this.timeoutEnvio);
        this.timeoutEnvio = null;
      }
      void this.despacharFila();
    } else if (!this.timeoutEnvio) {
      this.timeoutEnvio = setTimeout(() => {
        this.timeoutEnvio = null;
        this.despacharFila();
      }, 1500);
    }
  }

  /**
   * Envia os logs acumulados para o Supabase sem bloquear a thread principal
   */
  private async despacharFila(): Promise<void> {
    if (this.enviando || this.filaLogs.length === 0) return;

    this.enviando = true;
    const lote = [...this.filaLogs];
    this.filaLogs = [];

    try {
      const { error } = await supabase.from('sistema_logs').insert(lote);

      if (error) {
        // Exibe aviso local sem reinserir na fila para evitar loop de falhas
        if (import.meta.env.DEV) {
          console.warn('[LoggerService] Não foi possível persistir lote de logs no Supabase:', error.message);
        }
      }
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('[LoggerService] Exceção de rede ao enviar logs:', err);
      }
    } finally {
      this.enviando = false;

      // Se novos logs entraram na fila durante o envio, agenda próximo ciclo
      if (this.filaLogs.length > 0 && !this.timeoutEnvio) {
        this.timeoutEnvio = setTimeout(() => {
          this.timeoutEnvio = null;
          this.despacharFila();
        }, 1500);
      }
    }
  }
}

export const logger = LoggerService.getInstance();

/**
 * Helper reutilizável para registrar etapas/tempos/falhas mobile em `public.sistema_logs`
 * (sem JSONB genérico), espelhando no console e com flush imediato em erro/timeout.
 */
export function registrarDiagnosticoMobile(opcoes: OpcoesDiagnostico): void {
  logger.diagnostico(opcoes);
}
