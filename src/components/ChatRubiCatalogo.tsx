import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sparkles,
  Send,
  X,
  Bot,
  User,
  Loader2,
  Maximize2,
  Minimize2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ShoppingBag,
  Plus,
  Check,
  CheckCircle2,
  Info,
  Eye,
  Package,
  ExternalLink,
  Radio,
  Calendar,
  Play,
  Pause,
  Search,
  ChevronRight
} from 'lucide-react';
import { audioService } from '../services/audioService';
import { logger } from '../services/loggerService';
import {
  pararGeminiTTS,
  sintetizarAudioGeminiTTS
} from '../services/geminiTtsService';
import {
  responderPerguntaClienteCatalogo,
  AcaoCtaRubiCatalogo,
  ContextoLojaCatalogo,
  DecisaoPagamentoHibrido,
  EstadoAgendamentoTerceiro,
  ModalidadeRecebimentoHibrido,
  OpcaoRapidaRubiCatalogo,
  PreReservaAgendamentoAtiva,
  PERSONAS_SEGMENTO
} from '../services/rubiCatalogoService';
import { agendamentoService } from '../services/agendamentoService';
import { DescricaoFormatadaProduto } from './DescricaoFormatadaProduto';
import { Produto, VariacaoProduto } from '../types';
import { useTheme } from '../contexts/ThemeContext';

interface MensagemChat {
  id: string;
  remetente: 'user' | 'rubi';
  texto: string;
  data: Date;
  produtosSugeridos?: Produto[];
  acaoCta?: AcaoCtaRubiCatalogo;
  // [STT-MULTI-CATALOGO] Suporte a múltiplos botões de filtro (um por termo buscado)
  acoesCta?: AcaoCtaRubiCatalogo[];
  // [PEIXINHO 1] Botões rápidos para escolha retirada vs. entrega em pedidos híbridos
  opcoesRapidas?: OpcaoRapidaRubiCatalogo[];
  // [PEIXINHO 2] Texto resumido exclusivo para síntese de voz (sem listar produtos)
  textoAudioCurto?: string;
  adicionadoPorVoz?: boolean;
  audioUrl?: string;
  carregandoAudio?: boolean;
  autoplayBloqueado?: boolean;
  erroAudio?: string;
}

interface ChatRubiCatalogoProps {
  contexto: ContextoLojaCatalogo;
  onAdicionarAoCarrinho?: (produto: Produto, variacao?: VariacaoProduto | null, quantidade?: number) => void;
  onAbrirModalVariacao?: (produto: Produto) => void;
  onClienteAtualizado?: (clienteData: { nome?: string; telefone?: string; endereco?: string }) => void;
  corTema?: string;
  mensagemExterna?: { id: number; texto: string; produto?: Produto } | null;
  abertoExterno?: boolean;
  onFecharExterno?: () => void;
  ocultarBotaoFlutuante?: boolean;
  onExecutarAcaoCta?: (acao: AcaoCtaRubiCatalogo) => void;
  onRenovarPreReserva?: () => void;
  onLimparCarrinhoAposPedido?: () => void;
}

const RUBI_FAB_POS_STORAGE_KEY = 'hubi_rubi_fab_pos_v1';
const RUBI_VOZ_ATIVA_STORAGE_KEY = 'hubi_rubi_voz_ativa_v1';

const formatarTempoAudio = (segundos: number): string => {
  if (!Number.isFinite(segundos) || segundos <= 0) return '0:00';
  const total = Math.floor(segundos);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

interface MiniPlayerAudioWhatsAppProps {
  audioUrl: string;
  msgId: string;
  isDark: boolean;
  onStartPlay: (msgId: string, audioEl: HTMLAudioElement) => void;
  onStopPlay: (msgId: string) => void;
}

const MiniPlayerAudioWhatsApp: React.FC<MiniPlayerAudioWhatsAppProps> = ({
  audioUrl,
  msgId,
  isDark,
  onStartPlay,
  onStopPlay
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [tocando, setTocando] = useState(false);
  const [tempoAtual, setTempoAtual] = useState(0);
  const [duracao, setDuracao] = useState(0);

  const alternarPlayPause = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    onStartPlay(msgId, el);
    el.play().catch((err) => {
      console.warn('[ChatRubi] Não foi possível reproduzir o áudio:', err);
      setTocando(false);
      onStopPlay(msgId);
    });
  };

  const buscarPosicao = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const novoTempo = Number(e.target.value);
    if (!el || !Number.isFinite(novoTempo)) return;
    el.currentTime = novoTempo;
    setTempoAtual(novoTempo);
  };

  const progressoPercent = duracao > 0 ? Math.min(100, (tempoAtual / duracao) * 100) : 0;

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl rounded-bl-xs border w-full max-w-[270px] shadow-xs ${
        isDark
          ? 'bg-slate-800 border-slate-700/80 text-slate-200'
          : 'bg-white border-slate-200 text-slate-800'
      }`}
    >
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuracao(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuracao(d);
        }}
        onTimeUpdate={(e) => setTempoAtual(e.currentTarget.currentTime)}
        onPlay={() => setTocando(true)}
        onPause={() => {
          setTocando(false);
          onStopPlay(msgId);
        }}
        onEnded={() => {
          setTocando(false);
          setTempoAtual(0);
          onStopPlay(msgId);
        }}
      />

      <button
        type="button"
        onClick={alternarPlayPause}
        aria-label={tocando ? 'Pausar áudio' : 'Reproduzir áudio'}
        className="w-8 h-8 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shrink-0 transition cursor-pointer shadow-xs"
      >
        {tocando ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="relative h-2 flex items-center">
          <div
            className={`w-full h-1.5 rounded-full overflow-hidden ${
              isDark ? 'bg-slate-700' : 'bg-emerald-200/80'
            }`}
          >
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-100"
              style={{ width: `${progressoPercent}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duracao > 0 ? duracao : 1}
            step={0.1}
            value={Math.min(tempoAtual, duracao > 0 ? duracao : 1)}
            onChange={buscarPosicao}
            aria-label="Posição do áudio"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
        <div className={`flex items-center justify-between text-[10px] font-medium tabular-nums ${
          isDark ? 'text-slate-400' : 'text-slate-600'
        }`}>
          <span>{formatarTempoAudio(tempoAtual)}</span>
          <span>{formatarTempoAudio(duracao)}</span>
        </div>
      </div>
    </div>
  );
};
const RUBI_FAB_MARGEM_PX = 12;
const RUBI_FAB_DRAG_THRESHOLD_PX = 6;
const SILENCIO_DEBOUNCE_VOZ_MS = 3000;

const juntarTranscricaoSemDuplicar = (base: string, trecho: string): string => {
  const b = (base || '').trim();
  const t = (trecho || '').trim();
  if (!b) return t;
  if (!t) return b;

  const bLower = b.toLowerCase();
  const tLower = t.toLowerCase();

  if (tLower.startsWith(bLower)) return t;
  if (bLower.endsWith(tLower)) return b;

  const palavrasBase = b.split(/\s+/);
  const palavrasTrecho = t.split(/\s+/);
  const maxOverlap = Math.min(palavrasBase.length, palavrasTrecho.length);

  for (let overlap = maxOverlap; overlap > 0; overlap--) {
    const sufixoBase = palavrasBase.slice(palavrasBase.length - overlap).join(' ').toLowerCase();
    const prefixoTrecho = palavrasTrecho.slice(0, overlap).join(' ').toLowerCase();
    if (sufixoBase === prefixoTrecho) {
      return [...palavrasBase, ...palavrasTrecho.slice(overlap)].join(' ').trim();
    }
  }

  return `${b} ${t}`.replace(/\s+/g, ' ').trim();
};

const formatarNegrito = (texto: string) => {
  const partes = texto.split(/(\*\*[^*]+\*\*)/g);
  return partes.map((parte, i) => {
    if (parte.startsWith('**') && parte.endsWith('**')) {
      return (
        <strong key={i} className="font-extrabold text-slate-900 dark:text-slate-100">
          {parte.slice(2, -2)}
        </strong>
      );
    }
    return parte;
  });
};

const renderizarConteudoMensagem = (texto: string) => {
  const linhas = texto.split('\n');

  return (
    <div className="space-y-1.5 leading-relaxed">
      {linhas.map((linha, idx) => {
        if (!linha.trim()) {
          return <div key={idx} className="h-1" />;
        }

        // Detectar links markdown [Texto](URL)
        const matchLink = linha.match(/\[([^\]]+)\]\(([^)]+)\)/);
        if (matchLink) {
          const textoAntes = linha.slice(0, matchLink.index);
          const linkTexto = matchLink[1];
          const linkUrl = matchLink[2];
          const textoDepois = linha.slice((matchLink.index || 0) + matchLink[0].length);

          const ehRastreio = linkUrl.includes('/order-tracking/');
          const ehPagarPedido = linkUrl.includes('pagar_pedido=');
          const ehWhatsApp = linkUrl.includes('wa.me');

          return (
            <div key={idx} className="space-y-2 my-1">
              {textoAntes && <p>{formatarNegrito(textoAntes)}</p>}
              <a
                href={linkUrl}
                target={ehRastreio || ehPagarPedido ? '_self' : '_blank'}
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-sm cursor-pointer ${
                  ehRastreio
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300'
                    : ehPagarPedido
                      ? 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 dark:bg-emerald-600 dark:hover:bg-emerald-500 dark:text-white dark:border-emerald-500'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {ehRastreio ? <Package className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                <span>{linkTexto}</span>
              </a>
              {textoDepois && <p>{formatarNegrito(textoDepois)}</p>}
            </div>
          );
        }

        return <p key={idx}>{formatarNegrito(linha)}</p>;
      })}
    </div>
  );
};

export const ChatRubiCatalogo: React.FC<ChatRubiCatalogoProps> = ({
  contexto,
  onAdicionarAoCarrinho,
  onAbrirModalVariacao,
  onClienteAtualizado,
  corTema = '#10b981',
  mensagemExterna,
  abertoExterno,
  onFecharExterno,
  ocultarBotaoFlutuante = false,
  onExecutarAcaoCta,
  onRenovarPreReserva,
  onLimparCarrinhoAposPedido
}) => {
  const { isDark } = useTheme();
  const [aberto, setAberto] = useState<boolean>(false);
  const [telaCheia, setTelaCheia] = useState<boolean>(false);
  const [inputTexto, setInputTexto] = useState<string>('');
  const [pensando, setPensando] = useState<boolean>(false);
  const [ultimoProdutoSugerido, setUltimoProdutoSugerido] = useState<Produto | null>(null);
  const [produtoEmFoco, setProdutoEmFoco] = useState<Produto | null>(null);
  const [produtoModalDetalhe, setProdutoModalDetalhe] = useState<Produto | null>(null);
  // [PEIXINHO 2] Estado de seleção múltipla por mensagem e proteção contra clique duplo
  const [selecaoProdutosPorMsg, setSelecaoProdutosPorMsg] = useState<Record<string, string[]>>({});
  const [adicionadosPorMsg, setAdicionadosPorMsg] = useState<Record<string, string[]>>({});
  const [processandoLoteMsgId, setProcessandoLoteMsgId] = useState<string | null>(null);
  const estadoAgendamentoTerceiroRef = useRef<EstadoAgendamentoTerceiro | null>(null);
  const preReservaAtivaRef = useRef<PreReservaAgendamentoAtiva | null>(null);
  // [PEIXINHO 1] Guarda a escolha de recebimento ('retirada' | 'entrega') dos produtos em pedidos híbridos
  const modalidadeRecebimentoHibridoRef = useRef<ModalidadeRecebimentoHibrido | null>(null);
  // [PEIXINHO 2] Guarda a decisão de pagamento em pedidos híbridos
  const decisaoPagamentoHibridoRef = useRef<DecisaoPagamentoHibrido | null>(null);
  const ultimoClickAddProdutoRef = useRef<{ prodId: string; ts: number }>({ prodId: '', ts: 0 });
  const catalogoSessaoIdRef = useRef<string>(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : '00000000-0000-4000-8000-' + Math.random().toString(16).slice(2, 14).padEnd(12, '0')
  );

  // Nome do cliente e identificação
  const [nomeCliente, setNomeCliente] = useState<string>(
    contexto.nomeClienteAtual || contexto.clienteAtual?.nome || ''
  );

  // Controle de Voz (Speech-to-Text - Microfone)
  const [escutandoVoz, setEscutandoVoz] = useState<boolean>(false);
  const [suporteVozSTT, setSuporteVozSTT] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);

  // Modo Sempre Atenta (Inicia desligado por padrão para respeitar a política de microfone/gesto do usuário)
  const [modoWakeWord, setModoWakeWord] = useState<boolean>(false);
  const modoWakeWordRef = useRef<boolean>(false);
  const rubiFalandoRef = useRef<boolean>(false);
  const erroAtivoRef = useRef<boolean>(false);
  const abertoRef = useRef<boolean>(false);
  const wakeWordTimeoutRef = useRef<any>(null);

  useEffect(() => {
    modoWakeWordRef.current = modoWakeWord;
  }, [modoWakeWord]);

  useEffect(() => {
    abertoRef.current = aberto;
  }, [aberto]);

  // Limpa flag antiga do localStorage para evitar auto-ativação indevida ao recarregar a tela
  useEffect(() => {
    try {
      localStorage.removeItem('hubi_rubi_wake_word');
    } catch {}
  }, []);

  // Refs para controle resiliente de fala (evita corte abrupto e aguarda término da frase)
  const deveContinuarOuvindoRef = useRef<boolean>(false);
  const silencioTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textoCapturadoRef = useRef<string>('');
  const textoBaseSessaoRef = useRef<string>('');
  const pararGravacaoVozRef = useRef<(enviarSeTiverTexto?: boolean) => void>(() => {});

  // Manter textoCapturadoRef sincronizado
  useEffect(() => {
    textoCapturadoRef.current = inputTexto;
  }, [inputTexto]);

  // Controle de Áudio (Text-to-Speech - Gemini Flash TTS): inicia sempre em modo texto (false)
  const [audioAtivo, setAudioAtivo] = useState<boolean>(false);
  const audioAtivoRef = useRef<boolean>(false);
  const [rubiFalando, setRubiFalando] = useState<boolean>(false);
  const [mensagemReproduzindoId, setMensagemReproduzindoId] = useState<string | null>(null);
  const audioElementoAtivoRef = useRef<HTMLAudioElement | null>(null);
  const abortControllersAudioRef = useRef<Map<string, AbortController>>(new Map());

  useEffect(() => {
    audioAtivoRef.current = audioAtivo;
    try {
      sessionStorage.removeItem(RUBI_VOZ_ATIVA_STORAGE_KEY);
    } catch {}
  }, [audioAtivo]);

  // Controle de diálogo ativo vs. repouso e prevenção de eco
  const pensandoRef = useRef<boolean>(false);
  const ultimoMomentoInteracaoRef = useRef<number>(0);
  const ultimoChimeRef = useRef<number>(0);

  useEffect(() => {
    pensandoRef.current = pensando;
  }, [pensando]);

  // Notificação / Toast visual dentro do chat
  const [toastNotificacao, setToastNotificacao] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);

  const [posicaoBotao, setPosicaoBotao] = useState<{ x: number; y: number } | null>(() => {
    try {
      const salvo = sessionStorage.getItem(RUBI_FAB_POS_STORAGE_KEY);
      if (!salvo) return null;
      const parsed = JSON.parse(salvo);
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return { x: Number(parsed.x), y: Number(parsed.y) };
      }
    } catch {}
    return null;
  });
  const [arrastandoBotao, setArrastandoBotao] = useState<boolean>(false);
  const botaoFlutuanteRef = useRef<HTMLDivElement | null>(null);
  const dragBotaoRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    arrastou: boolean;
    ultimaPos: { x: number; y: number };
  } | null>(null);
  const suprimirCliqueBotaoRef = useRef<boolean>(false);

  const clamparPosicaoBotao = useCallback((x: number, y: number): { x: number; y: number } => {
    const rect = botaoFlutuanteRef.current?.getBoundingClientRect();
    const largura = rect?.width && rect.width > 0 ? rect.width : 168;
    const altura = rect?.height && rect.height > 0 ? rect.height : 44;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const maxX = Math.max(RUBI_FAB_MARGEM_PX, vw - largura - RUBI_FAB_MARGEM_PX);
    const maxY = Math.max(RUBI_FAB_MARGEM_PX, vh - altura - RUBI_FAB_MARGEM_PX);
    return {
      x: Math.min(Math.max(RUBI_FAB_MARGEM_PX, x), maxX),
      y: Math.min(Math.max(RUBI_FAB_MARGEM_PX, y), maxY)
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || ocultarBotaoFlutuante) return;

    const ajustarLimites = () => {
      setPosicaoBotao((prev) => {
        if (!prev) return prev;
        const ajustada = clamparPosicaoBotao(prev.x, prev.y);
        if (ajustada.x === prev.x && ajustada.y === prev.y) return prev;
        try {
          sessionStorage.setItem(RUBI_FAB_POS_STORAGE_KEY, JSON.stringify(ajustada));
        } catch {}
        return ajustada;
      });
    };

    const rafId = window.requestAnimationFrame(ajustarLimites);
    window.addEventListener('resize', ajustarLimites);
    window.addEventListener('orientationchange', ajustarLimites);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', ajustarLimites);
      window.removeEventListener('orientationchange', ajustarLimites);
    };
  }, [ocultarBotaoFlutuante, clamparPosicaoBotao]);

  const handleFabPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rect = botaoFlutuanteRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragBotaoRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left,
      origY: rect.top,
      arrastou: false,
      ultimaPos: { x: rect.left, y: rect.top }
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleFabPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const info = dragBotaoRef.current;
    if (!info || info.pointerId !== e.pointerId) return;
    const dx = e.clientX - info.startX;
    const dy = e.clientY - info.startY;
    if (!info.arrastou) {
      if (Math.hypot(dx, dy) < RUBI_FAB_DRAG_THRESHOLD_PX) return;
      info.arrastou = true;
      setArrastandoBotao(true);
    }
    const pos = clamparPosicaoBotao(info.origX + dx, info.origY + dy);
    info.ultimaPos = pos;
    setPosicaoBotao(pos);
  };

  const handleFabPointerUpOuCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    const info = dragBotaoRef.current;
    if (!info || info.pointerId !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (info.arrastou) {
      suprimirCliqueBotaoRef.current = true;
      window.setTimeout(() => {
        suprimirCliqueBotaoRef.current = false;
      }, 0);
      const posFinal = clamparPosicaoBotao(info.ultimaPos.x, info.ultimaPos.y);
      setPosicaoBotao(posFinal);
      try {
        sessionStorage.setItem(RUBI_FAB_POS_STORAGE_KEY, JSON.stringify(posFinal));
      } catch {}
    }

    dragBotaoRef.current = null;
    setArrastandoBotao(false);
  };

  const handleFabClick = () => {
    if (suprimirCliqueBotaoRef.current) {
      suprimirCliqueBotaoRef.current = false;
      return;
    }
    setAberto(true);
  };

  const nomeLoja = contexto.loja.nome_fantasia || 'nossa loja';
  const perfilNegocio = contexto.loja.configuracoes_extras?.perfil_negocio || {};
  const segmento = perfilNegocio.segmento || 'geral';
  const personaInfo = PERSONAS_SEGMENTO[segmento] || PERSONAS_SEGMENTO.geral;
  const totalServicosCatalogo = (contexto.produtos || []).filter((p) => p.tipo_item === 'servico').length;
  const totalItensCatalogo = (contexto.produtos || []).length;
  const trabalhaComServicos =
    Boolean(contexto.loja.trabalha_com_agenda) ||
    (totalItensCatalogo > 0 && totalServicosCatalogo >= Math.ceil(totalItensCatalogo / 2));

  // Mensagem inicial acolhedora personalizada
  const [mensagens, setMensagens] = useState<MensagemChat[]>(() => {
    const nomeInicial = contexto.nomeClienteAtual || contexto.clienteAtual?.nome || '';
    if (nomeInicial) {
      return [
        {
          id: '1',
          remetente: 'rubi',
          texto: `Olá, **${nomeInicial}**! Sou a **Rubi** da **${nomeLoja}**. Em que posso lhe ajudar hoje?`,
          data: new Date()
        }
      ];
    }
    return [
      {
        id: '1',
        remetente: 'rubi',
        texto: `Olá! Sou a **Rubi** da **${nomeLoja}**. Em que posso lhe ajudar hoje?`,
        data: new Date()
      }
    ];
  });

  // Atualizar nome se contexto mudar
  useEffect(() => {
    if (contexto.nomeClienteAtual && contexto.nomeClienteAtual !== nomeCliente) {
      setNomeCliente(contexto.nomeClienteAtual);
    }
  }, [contexto.nomeClienteAtual]);

  const pararGravacaoVoz = (enviarSeTiverTexto: boolean = false) => {
    deveContinuarOuvindoRef.current = false;
    if (silencioTimerRef.current) {
      clearTimeout(silencioTimerRef.current);
      silencioTimerRef.current = null;
    }
    if (wakeWordTimeoutRef.current) {
      clearTimeout(wakeWordTimeoutRef.current);
      wakeWordTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        if (!enviarSeTiverTexto && typeof recognitionRef.current.abort === 'function') {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {}
    }
    setEscutandoVoz(false);

    if (enviarSeTiverTexto && textoCapturadoRef.current.trim()) {
      const aEnviar = textoCapturadoRef.current.trim();
      textoBaseSessaoRef.current = '';
      textoCapturadoRef.current = '';
      setInputTexto('');
      enviarMensagem(aEnviar);
    } else {
      textoBaseSessaoRef.current = '';
      textoCapturadoRef.current = '';
    }
  };

  pararGravacaoVozRef.current = pararGravacaoVoz;

  // Inicializar Web Speech Recognition (Ditado contínuo com debounce de silêncio)
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      setSuporteVozSTT(true);
      try {
        const recognition = new SpeechRecognition();
        recognition.lang = 'pt-BR';
        recognition.continuous = true; // Mantém o microfone aberto durante pausas curtas na fala
        recognition.interimResults = true;

        recognition.onstart = () => {
          setEscutandoVoz(true);
        };

        recognition.onresult = (event: any) => {
          // Se o modal estiver fechado, interrompe a escuta imediatamente
          if (!abertoRef.current) {
            try {
              if (typeof recognition.abort === 'function') {
                recognition.abort();
              } else {
                recognition.stop();
              }
            } catch {}
            return;
          }

          // Ignora resultados residuais após encerramento manual/timer ou enquanto a Rubi processa
          if (!deveContinuarOuvindoRef.current || pensandoRef.current) return;

          let finalTranscript = '';
          let interimTranscript = '';

          // Reconstrói do zero a partir do evento atual (evita duplicações entre parciais e finais)
          for (let i = 0; i < event.results.length; ++i) {
            const item = event.results[i];
            const pedaco = (item?.[0]?.transcript || '').trim();
            if (!pedaco) continue;

            if (item.isFinal) {
              finalTranscript = juntarTranscricaoSemDuplicar(finalTranscript, pedaco);
            } else {
              interimTranscript = juntarTranscricaoSemDuplicar(interimTranscript, pedaco);
            }
          }

          const textoSessao = juntarTranscricaoSemDuplicar(finalTranscript, interimTranscript);
          const textoLimpo = juntarTranscricaoSemDuplicar(textoBaseSessaoRef.current, textoSessao);
          if (!textoLimpo) return;

          // Atualiza o input substituindo o valor (nunca fazendo +=)
          textoCapturadoRef.current = textoLimpo;
          setInputTexto(textoLimpo);

          // Reinicia o timer de silêncio a cada nova palavra ou resultado parcial recebido
          if (silencioTimerRef.current) {
            clearTimeout(silencioTimerRef.current);
          }
          silencioTimerRef.current = setTimeout(() => {
            silencioTimerRef.current = null;
            if (abertoRef.current && deveContinuarOuvindoRef.current && !pensandoRef.current) {
              pararGravacaoVozRef.current(true);
            }
          }, SILENCIO_DEBOUNCE_VOZ_MS);
        };

        recognition.onerror = (event: any) => {
          console.warn('[Rubi Voice Error]:', event.error);
          erroAtivoRef.current = true;
          deveContinuarOuvindoRef.current = false;
          if (silencioTimerRef.current) {
            clearTimeout(silencioTimerRef.current);
            silencioTimerRef.current = null;
          }
          setModoWakeWord(false);
          setEscutandoVoz(false);

          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            mostrarToastFeedback('Permissão de microfone negada. Toque no microfone e autorize no navegador.');
          } else if (event.error === 'audio-capture') {
            mostrarToastFeedback('Microfone indisponível ou em uso por outro aplicativo.');
          }
        };

        recognition.onend = () => {
          // Alguns navegadores encerram a sessão após pausas curtas mesmo com continuous = true.
          // Se o usuário não parou manualmente nem atingiu o limite de silêncio, retoma preservando o texto.
          if (
            deveContinuarOuvindoRef.current &&
            abertoRef.current &&
            !erroAtivoRef.current &&
            !pensandoRef.current
          ) {
            textoBaseSessaoRef.current = textoCapturadoRef.current;
            try {
              recognition.start();
              return;
            } catch (err) {
              console.warn('[Rubi Voice] Não foi possível retomar escuta:', err);
            }
          }
          if (silencioTimerRef.current) {
            clearTimeout(silencioTimerRef.current);
            silencioTimerRef.current = null;
          }
          setEscutandoVoz(false);
          deveContinuarOuvindoRef.current = false;
        };

        recognitionRef.current = recognition;
      } catch (err) {
        console.warn('Falha ao instanciar SpeechRecognition:', err);
      }
    }

    return () => {
      deveContinuarOuvindoRef.current = false;
      textoBaseSessaoRef.current = '';
      if (silencioTimerRef.current) {
        clearTimeout(silencioTimerRef.current);
        silencioTimerRef.current = null;
      }
      if (wakeWordTimeoutRef.current) {
        clearTimeout(wakeWordTimeoutRef.current);
        wakeWordTimeoutRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          if (typeof recognitionRef.current.abort === 'function') {
            recognitionRef.current.abort();
          } else {
            recognitionRef.current.stop();
          }
        } catch {}
      }
    };
  }, []);

  const alternarGravacaoVoz = () => {
    if (!recognitionRef.current) {
      mostrarToastFeedback('Reconhecimento de voz não suportado neste navegador. Digite sua mensagem!');
      return;
    }

    if (escutandoVoz) {
      pararGravacaoVoz(true);
    } else {
      erroAtivoRef.current = false;
      deveContinuarOuvindoRef.current = true;
      textoBaseSessaoRef.current = '';
      textoCapturadoRef.current = '';
      setInputTexto('');
      if (silencioTimerRef.current) {
        clearTimeout(silencioTimerRef.current);
        silencioTimerRef.current = null;
      }
      setEscutandoVoz(true);
      try {
        recognitionRef.current.start();
      } catch (e) {
        console.warn('Erro ao acionar microfone:', e);
        deveContinuarOuvindoRef.current = false;
        setEscutandoVoz(false);
      }
    }
  };

  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const [vozesDisponiveis, setVozesDisponiveis] = useState<SpeechSynthesisVoice[]>([]);

  // Carregar e monitorar vozes do sistema (SpeechSynthesis)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const carregarVozes = () => {
      const v = window.speechSynthesis.getVoices();
      if (v && v.length > 0) {
        setVozesDisponiveis(v);
      }
    };

    carregarVozes();
    window.speechSynthesis.onvoiceschanged = carregarVozes;

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  // Seleciona preferencialmente vozes femininas em português para a persona Rubi
  const selecionarMelhorVozFeminina = (voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null => {
    if (!voices || voices.length === 0) return null;

    // [PEIXINHO 2] Filtra estritamente vozes em Português do Brasil (pt-BR), evitando cair em pt-PT
    const vozesPt = voices.filter(v => /^pt[-_]br$/i.test(String(v.lang || '').trim()));

    if (vozesPt.length === 0) return null;

    // Nomes femininos conhecidos nos motores de TTS (Windows/Edge, Google/Android, Apple/iOS)
    const nomesFemininos = [
      'francisca', // Microsoft Francisca (Natural) - excelente voz feminina no Edge/Windows
      'maria',     // Microsoft Maria (Windows)
      'leticia',   // Microsoft Leticia
      'luciana',   // iOS / macOS / Safari / Siri
      'fernanda',
      'vitória',
      'vitoria',
      'heloisa',
      'camila',
      'yara',
      'brenda',
      'raquel',
      'joana',
      'female',
      'feminina',
      'mulher',
      'zira'
    ];

    const nomesMasculinos = [
      'antonio', 'antônio', 'daniel', 'felipe', 'thiago', 'tiago',
      'ricardo', 'helio', 'hélio', 'male', 'masculino', 'homem', 'julio', 'júlio', 'yuri', 'hector'
    ];

    // 1ª Tentativa: Voz em português com nome explicitamente feminino
    for (const pista of nomesFemininos) {
      const voz = vozesPt.find(v => {
        const n = v.name.toLowerCase();
        return n.includes(pista) && !nomesMasculinos.some(m => n.includes(m));
      });
      if (voz) return voz;
    }

    // 2ª Tentativa: Voz em português que NÃO contenha nomes masculinos (ex: Google português do Brasil)
    const vozNaoMasculina = vozesPt.find(v => {
      const n = v.name.toLowerCase();
      return !nomesMasculinos.some(m => n.includes(m));
    });
    if (vozNaoMasculina) return vozNaoMasculina;

    // 3ª Tentativa: Qualquer voz em português disponível
    return vozesPt[0];
  };

  // Síntese de Voz Humanizada (Pronúncia natural de valores e termos do dia a dia)
  const limparTextoParaAudio = (texto: string): string => {
    return texto
      .replace(/\[PRODUTOS(?:_RECOMENDADOS)?:\s*[^\]]+\]/gi, '') // Remove tags de produtos
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // [Texto do link](url) -> Texto do link
      .replace(/\*\*([^*]+)\*\*/g, '$1') // Remove negrito
      .replace(/\*([^*]+)\*/g, '$1') // Remove itálico
      .replace(/#{1,6}\s*/g, '') // Remove títulos markdown
      .replace(/•|\*|-/g, '') // Remove bullets
      .replace(/R\$\s*(\d+)[.,](\d{2})/g, (_m, reais, centavos) => {
        // Humanização de preços falados
        const cent = parseInt(centavos, 10);
        if (cent === 0) return `${reais} reais`;
        return `${reais} e ${centavos}`;
      })
      .replace(/R\$\s*(\d+)/g, '$1 reais')
      .replace(/\bWhatsApp\b/gi, 'WhatsApp')
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '') // Remove emojis para a voz não falar os nomes
      .replace(/\n\s*\n/g, '. ')
      .replace(/\n/g, ', ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  const retomarWakeWordPosFala = () => {
    setRubiFalando(false);
    rubiFalandoRef.current = false;
    setMensagemReproduzindoId(null);
    currentUtteranceRef.current = null;
    ultimoMomentoInteracaoRef.current = Date.now();
    if (abertoRef.current && modoWakeWordRef.current && recognitionRef.current) {
      if (wakeWordTimeoutRef.current) {
        clearTimeout(wakeWordTimeoutRef.current);
      }
      wakeWordTimeoutRef.current = setTimeout(() => {
        if (abertoRef.current && modoWakeWordRef.current && !rubiFalandoRef.current && !pensandoRef.current) {
          try {
            recognitionRef.current.start();
          } catch {}
        }
      }, 350);
    }
  };

  const iniciarPlayNoPlayer = (msgId: string, audioEl: HTMLAudioElement) => {
    if (audioElementoAtivoRef.current && audioElementoAtivoRef.current !== audioEl) {
      try {
        audioElementoAtivoRef.current.pause();
      } catch {}
    }
    if (recognitionRef.current && escutandoVoz) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    audioElementoAtivoRef.current = audioEl;
    setRubiFalando(true);
    rubiFalandoRef.current = true;
    setMensagemReproduzindoId(msgId);
  };

  const pararPlayNoPlayer = (msgId: string) => {
    setMensagemReproduzindoId(prev => {
      if (prev === msgId) {
        setRubiFalando(false);
        rubiFalandoRef.current = false;
        audioElementoAtivoRef.current = null;
        retomarWakeWordPosFala();
        return null;
      }
      return prev;
    });
  };

  // Gera o áudio via geminiTtsService (timeout curto no primário + fallback rápido), sem autoplay nem spinner
  const falarMensagemGemini = async (msgId: string, texto: string, audioUrlExistente?: string) => {
    if (!audioAtivoRef.current) return;

    if (audioUrlExistente) {
      setMensagens(prev =>
        prev.map(m =>
          m.id === msgId
            ? { ...m, carregandoAudio: false, audioUrl: audioUrlExistente, erroAudio: undefined }
            : m
        )
      );
      return;
    }

    // Cancela requisição anterior desta mesma mensagem se houver
    const controllerAnterior = abortControllersAudioRef.current.get(msgId);
    if (controllerAnterior) {
      try { controllerAnterior.abort(); } catch {}
    }

    const controller = new AbortController();
    abortControllersAudioRef.current.set(msgId, controller);

    try {
      const resultado = await sintetizarAudioGeminiTTS(texto, {
        loja: contexto?.loja,
        voiceName: 'Aoede',
        signal: controller.signal
      });

      if (controller.signal.aborted || resultado.cancelado || !audioAtivoRef.current) {
        return;
      }

      if (!resultado.sucesso || !resultado.blobUrl) {
        console.warn('[ChatRubi] Síntese de áudio não concluída:', {
          msgId,
          motivo: resultado.erro || 'Sem dados de áudio retornados.',
          duracaoMs: resultado.duracaoMs
        });
        return;
      }

      setMensagens(prev =>
        prev.map(m =>
          m.id === msgId
            ? {
                ...m,
                carregandoAudio: false,
                audioUrl: resultado.blobUrl,
                autoplayBloqueado: false,
                erroAudio: undefined
              }
            : m
        )
      );
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted || !audioAtivoRef.current) {
        return;
      }
      console.warn('[ChatRubi] Exceção ao gerar áudio TTS:', {
        msgId,
        motivo: err?.message || String(err)
      });
    } finally {
      if (abortControllersAudioRef.current.get(msgId) === controller) {
        abortControllersAudioRef.current.delete(msgId);
      }
    }
  };

  const pararFalaRubi = () => {
    abortControllersAudioRef.current.forEach((ctrl) => {
      try { ctrl.abort(); } catch {}
    });
    abortControllersAudioRef.current.clear();

    if (audioElementoAtivoRef.current) {
      try {
        audioElementoAtivoRef.current.pause();
        audioElementoAtivoRef.current.currentTime = 0;
      } catch {}
      audioElementoAtivoRef.current = null;
    }

    pararGeminiTTS();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setRubiFalando(false);
    rubiFalandoRef.current = false;
    setMensagemReproduzindoId(null);
    currentUtteranceRef.current = null;
    setMensagens(prev =>
      prev.some(m => m.carregandoAudio)
        ? prev.map(m => (m.carregandoAudio ? { ...m, carregandoAudio: false } : m))
        : prev
    );
  };

  const ativarModoVozNaMensagem = (msg: MensagemChat) => {
    setAudioAtivo(true);
    audioAtivoRef.current = true;
    mostrarToastFeedback('Modo voz ativado');
    // [PEIXINHO 2] Prioriza texto de áudio curto (sem listar produtos) quando disponível
    void falarMensagemGemini(msg.id, msg.textoAudioCurto || msg.texto, msg.audioUrl);
  };

  const voltarParaModoTexto = () => {
    audioAtivoRef.current = false;
    setAudioAtivo(false);
    pararFalaRubi();
    mostrarToastFeedback('Voltando para o modo texto');
  };

  // Função explícita de parada geral: microfone, áudio, timers e wake word
  const pararEscutaEAudio = () => {
    // 1. Desativar flags de continuidade e modo Wake Word
    deveContinuarOuvindoRef.current = false;
    modoWakeWordRef.current = false;
    setModoWakeWord(false);
    erroAtivoRef.current = false;

    // 2. Limpar timers ativos de silêncio e reinício de wake word
    if (silencioTimerRef.current) {
      clearTimeout(silencioTimerRef.current);
      silencioTimerRef.current = null;
    }
    if (wakeWordTimeoutRef.current) {
      clearTimeout(wakeWordTimeoutRef.current);
      wakeWordTimeoutRef.current = null;
    }

    // 3. Forçar parada imediata do microfone liberando hardware
    if (recognitionRef.current) {
      try {
        if (typeof recognitionRef.current.abort === 'function') {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {}
    }
    setEscutandoVoz(false);

    // 4. Interromper áudio e síntese de voz (TTS)
    pararFalaRubi();

    // 5. Limpar buffers de texto transcrito
    textoBaseSessaoRef.current = '';
    textoCapturadoRef.current = '';
    setInputTexto('');
  };

  const handleCloseModal = () => {
    audioAtivoRef.current = false;
    setAudioAtivo(false);
    pararEscutaEAudio();
    setAberto(false);
    setProdutoEmFoco(null);
    if (onFecharExterno) onFecharExterno();
  };

  const executarAcaoCta = (acao: AcaoCtaRubiCatalogo) => {
    handleCloseModal();
    if (onExecutarAcaoCta) {
      onExecutarAcaoCta(acao);
    }
  };

  // Parada geral e retorno ao modo texto ao fechar o chat
  useEffect(() => {
    if (!aberto) {
      audioAtivoRef.current = false;
      setAudioAtivo(false);
      pararEscutaEAudio();
    }
  }, [aberto]);

  // Cleanup obrigatório ao desmontar o componente
  useEffect(() => {
    return () => {
      pararEscutaEAudio();
    };
  }, []);

  const mostrarToastFeedback = (msg: string) => {
    setToastNotificacao(msg);
    setTimeout(() => {
      setToastNotificacao(null);
    }, 3500);
  };

  useEffect(() => {
    if (aberto) {
      setTimeout(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [mensagens, aberto, pensando]);

  // Envio de mensagem (por clique ou voz)
  const enviarMensagem = async (textoPersonalizado?: string, produtoAlvo?: Produto | null) => {
    const texto = (textoPersonalizado || inputTexto).trim();
    if (!texto || pensandoRef.current) return;

    pensandoRef.current = true;
    pararFalaRubi();
    pararGravacaoVoz(false);
    textoCapturadoRef.current = '';

    if (produtoAlvo) {
      setProdutoEmFoco(produtoAlvo);
      setUltimoProdutoSugerido(produtoAlvo);
    }

    const produtoAtivo = produtoAlvo !== undefined ? produtoAlvo : produtoEmFoco;

    const msgUsuario: MensagemChat = {
      id: Date.now().toString(),
      remetente: 'user',
      texto,
      data: new Date()
    };

    setMensagens(prev => [...prev, msgUsuario]);
    setInputTexto('');
    setPensando(true);
    ultimoMomentoInteracaoRef.current = Date.now();

    try {
      const ultimaMsgRubiObj = [...mensagens].reverse().find((m) => m.remetente === 'rubi');
      const ultimosSugeridosMsg =
        ultimaMsgRubiObj?.produtosSugeridos && ultimaMsgRubiObj.produtosSugeridos.length >= 2
          ? ultimaMsgRubiObj.produtosSugeridos
          : undefined;

      const contextoAtualizado: ContextoLojaCatalogo = {
        ...contexto,
        nomeClienteAtual: nomeCliente,
        ultimoProdutoSugerido: produtoAtivo || ultimoProdutoSugerido,
        ultimosProdutosSugeridos: ultimosSugeridosMsg,
        produtoConsultado: produtoAtivo || undefined,
        modoVozAtivo: audioAtivoRef.current,
        estadoAgendamentoTerceiro: estadoAgendamentoTerceiroRef.current || undefined,
        catalogoSessaoId: catalogoSessaoIdRef.current,
        preReservaAtiva: preReservaAtivaRef.current,
        modalidadeRecebimentoHibrido: modalidadeRecebimentoHibridoRef.current,
        decisaoPagamentoHibrido: decisaoPagamentoHibridoRef.current,
        historicoMensagens: mensagens.slice(-8).map(m => ({
          autor: m.remetente === 'user' ? 'cliente' : 'rubi',
          texto: m.texto
        })),
        produtosJaSugeridosIds: Array.from(
          new Set(
            mensagens
              .flatMap(m => m.produtosSugeridos?.map(p => p.id) || [])
              .filter(Boolean) as string[]
          )
        )
      };

      const respostaRubi = await responderPerguntaClienteCatalogo(texto, contextoAtualizado);

      // Atualiza estado do fluxo de agendamento para terceiros (sem alterar o cliente logado)
      if (respostaRubi.estadoAgendamentoTerceiro !== undefined) {
        estadoAgendamentoTerceiroRef.current = respostaRubi.estadoAgendamentoTerceiro;
      }

      // Atualiza estado local da pré-reserva de 5 minutos
      if (respostaRubi.preReservaAtiva !== undefined) {
        preReservaAtivaRef.current = respostaRubi.preReservaAtiva;
      }

      // [PEIXINHO 1] Atualiza/limpa escolha de recebimento em pedidos híbridos
      if (respostaRubi.modalidadeRecebimentoHibrido !== undefined) {
        modalidadeRecebimentoHibridoRef.current = respostaRubi.modalidadeRecebimentoHibrido;
      }
      // [PEIXINHO 2] Atualiza/limpa decisão de pagamento em pedidos híbridos
      if (respostaRubi.decisaoPagamentoHibrido !== undefined) {
        decisaoPagamentoHibridoRef.current = respostaRubi.decisaoPagamentoHibrido;
      }
      if (respostaRubi.pedidoConfirmado) {
        modalidadeRecebimentoHibridoRef.current = null;
        decisaoPagamentoHibridoRef.current = null;
      }

      // Limpa totalmente o carrinho (state + storage + Supabase) após confirmação do pedido no chat
      if (respostaRubi.pedidoConfirmado && onLimparCarrinhoAposPedido) {
        onLimparCarrinhoAposPedido();
      }

      // Se novos dados de cadastro foram detectados
      if (respostaRubi.dadosCadastroDetectados) {
        if (respostaRubi.dadosCadastroDetectados.nome) {
          setNomeCliente(respostaRubi.dadosCadastroDetectados.nome);
        }
        if (onClienteAtualizado) {
          onClienteAtualizado(respostaRubi.dadosCadastroDetectados);
        }
      }

      // Se produtos foram sugeridos, guardar o primeiro como referência
      if (respostaRubi.produtosSugeridos && respostaRubi.produtosSugeridos.length > 0) {
        setUltimoProdutoSugerido(respostaRubi.produtosSugeridos[0]);
      }

      const msgRubiId = (Date.now() + 1).toString();
      const deveSintetizarVoz = audioAtivoRef.current;

      const msgRubi: MensagemChat = {
        id: msgRubiId,
        remetente: 'rubi',
        texto: respostaRubi.texto,
        produtosSugeridos: respostaRubi.produtosSugeridos,
        acaoCta: respostaRubi.acaoCta,
        acoesCta: respostaRubi.acoesCta,
        opcoesRapidas: respostaRubi.opcoesRapidas,
        // [PEIXINHO 2] Preserva áudio curto na mensagem para ativação/replay posterior
        textoAudioCurto: respostaRubi.textoAudioCurto,
        carregandoAudio: false,
        data: new Date()
      };

      setMensagens(prev => [...prev, msgRubi]);

      if (deveSintetizarVoz) {
        void falarMensagemGemini(msgRubiId, respostaRubi.textoAudioCurto || respostaRubi.texto);
      }
    } catch (e) {
      logger.error('ChatRubiCatalogo', 'enviar_mensagem_rubi', e);
      const erroTexto = 'Tive um pequeno contratempo, mas estou aqui! Pode me perguntar sobre nossos produtos, atacado, entregas e como fechar o seu pedido.';
      const erroMsgId = (Date.now() + 1).toString();
      setMensagens(prev => [
        ...prev,
        {
          id: erroMsgId,
          remetente: 'rubi',
          texto: erroTexto,
          carregandoAudio: false,
          data: new Date()
        }
      ]);
      if (audioAtivoRef.current) {
        void falarMensagemGemini(erroMsgId, erroTexto);
      }
    } finally {
      setPensando(false);
      pensandoRef.current = false;
      ultimoMomentoInteracaoRef.current = Date.now();
    }
  };

  // Suporte a mensagens disparadas externamente (ex: Dúvidas sobre o produto)
  const ultimaMsgExternaProcessadaRef = useRef<number | null>(null);

  useEffect(() => {
    if (abertoExterno === true) {
      setAberto(true);
    } else if (abertoExterno === false && aberto) {
      handleCloseModal();
    }
  }, [abertoExterno]);

  useEffect(() => {
    if (mensagemExterna && mensagemExterna.id !== ultimaMsgExternaProcessadaRef.current) {
      ultimaMsgExternaProcessadaRef.current = mensagemExterna.id;
      setAberto(true);
      if (mensagemExterna.produto) {
        setProdutoEmFoco(mensagemExterna.produto);
        setUltimoProdutoSugerido(mensagemExterna.produto);
      } else {
        setProdutoEmFoco(null);
      }
      const ehServicoExterno = Boolean(
        mensagemExterna.produto &&
        String(mensagemExterna.produto.tipo_item || '').toLowerCase() === 'servico'
      );
      const textoAjustado = ehServicoExterno
        ? mensagemExterna.texto.replace(/sobre o produto\b/i, 'sobre o serviço')
        : mensagemExterna.texto;
      enviarMensagem(textoAjustado, mensagemExterna.produto ?? null);
    }
  }, [mensagemExterna]);

  const handleAbrirDetalhesProduto = (produto: Produto) => {
    if (onAbrirModalVariacao) {
      handleCloseModal();
      onAbrirModalVariacao(produto);
      return;
    }
    setProdutoModalDetalhe(produto);
  };

  // [PEIXINHO 2] Alterna checkbox e adiciona todos os produtos selecionados de uma vez (1 mensagem + 1 áudio)
  const toggleSelecaoProdutoMsg = (msgId: string, produtoId: string) => {
    setSelecaoProdutosPorMsg((prev) => {
      const atuais = prev[msgId] || [];
      const jaMarcado = atuais.includes(produtoId);
      const proximos = jaMarcado
        ? atuais.filter((id) => id !== produtoId)
        : [...atuais, produtoId];
      return { ...prev, [msgId]: proximos };
    });
  };

  const handleAdicionarSelecionadosMsg = (msgId: string, produtosDaMsg: Produto[]) => {
    if (processandoLoteMsgId === msgId) return;
    const idsMarcados = selecaoProdutosPorMsg[msgId] || [];
    if (idsMarcados.length === 0) return;

    const selecionados = produtosDaMsg.filter(
      (p) =>
        idsMarcados.includes(p.id) &&
        String(p.tipo_item || 'produto').toLowerCase() !== 'servico'
    );
    if (selecionados.length === 0) return;

    setProcessandoLoteMsgId(msgId);
    try {
      const produtosSimples = selecionados.filter(
        (p) => !(p.tem_variacoes && p.variacoes && p.variacoes.length > 0)
      );
      const primeiroComVariacao = selecionados.find(
        (p) => p.tem_variacoes && p.variacoes && p.variacoes.length > 0
      );

      if (onAdicionarAoCarrinho && produtosSimples.length > 0) {
        for (const prod of produtosSimples) {
          onAdicionarAoCarrinho(prod, null, 1);
          if (contexto?.loja?.id && catalogoSessaoIdRef.current) {
            void agendamentoService
              .preReservarProdutoCatalogo({
                lojaId: contexto.loja.id,
                catalogoSessaoId: catalogoSessaoIdRef.current,
                produtoId: prod.id,
                quantidade: 1,
                clienteId: contexto.clienteAtual?.id || null,
                clienteNome: nomeCliente || contexto.clienteAtual?.nome || 'Cliente',
                clienteWhatsapp:
                  contexto.clienteAtual?.whatsapp || contexto.clienteAtual?.telefone || ''
              })
              .then((resPre) => {
                if (resPre?.sucesso && resPre.expiraEm && preReservaAtivaRef.current) {
                  preReservaAtivaRef.current = {
                    ...preReservaAtivaRef.current,
                    expiraEmIso: resPre.expiraEm
                  };
                }
              })
              .catch(() => {});
          }
        }

        const preReservaExistente = preReservaAtivaRef.current;
        const temPreReservaVigente = Boolean(
          preReservaExistente && new Date(preReservaExistente.expiraEmIso).getTime() > Date.now()
        );
        const nomes = produtosSimples.map((p) => p.nome);
        const listaNomesFmt =
          nomes.length === 1
            ? nomes[0]
            : nomes.length === 2
              ? `${nomes[0]} e ${nomes[1]}`
              : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;

        mostrarToastFeedback(
          produtosSimples.length === 1
            ? `"${nomes[0]}" adicionado à sacola! 🛍️`
            : `${produtosSimples.length} produtos adicionados à sacola! 🛍️`
        );

        const textoConfirmacao = temPreReservaVigente
          ? `Pronto! Adicionei: ${listaNomesFmt} à sua sacola e renovei seu horário pré-reservado por mais 5 minutos. Deseja incluir mais alguma coisa ou já posso confirmar o pedido?`
          : `Pronto! Adicionei: ${listaNomesFmt} à sua sacola. Deseja incluir mais alguma coisa ou já posso confirmar o pedido?`;
        const confirmId = `rubi-add-lote-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const deveSintetizarVoz = audioAtivoRef.current;

        setMensagens((prev) => [
          ...prev,
          {
            id: confirmId,
            remetente: 'rubi',
            texto: textoConfirmacao,
            carregandoAudio: false,
            data: new Date()
          }
        ]);

        if (deveSintetizarVoz) {
          void falarMensagemGemini(confirmId, textoConfirmacao);
        }

        setAdicionadosPorMsg((prev) => ({
          ...prev,
          [msgId]: Array.from(new Set([...(prev[msgId] || []), ...produtosSimples.map((p) => p.id)]))
        }));
      }

      // Limpa a seleção daquele bloco para evitar clique duplo
      setSelecaoProdutosPorMsg((prev) => ({ ...prev, [msgId]: [] }));

      if (primeiroComVariacao && onAbrirModalVariacao) {
        handleCloseModal();
        onAbrirModalVariacao(primeiroComVariacao);
      }
    } finally {
      setTimeout(() => {
        setProcessandoLoteMsgId((atual) => (atual === msgId ? null : atual));
      }, 300);
    }
  };

  const handleAdicionarProdutoClick = (produto: Produto) => {
    const agoraMs = Date.now();
    if (
      ultimoClickAddProdutoRef.current.prodId === produto.id &&
      agoraMs - ultimoClickAddProdutoRef.current.ts < 400
    ) {
      return;
    }
    ultimoClickAddProdutoRef.current = { prodId: produto.id, ts: agoraMs };

    const ehServico = String(produto.tipo_item || '').toLowerCase() === 'servico';
    if (produto.tem_variacoes && produto.variacoes && produto.variacoes.length > 0) {
      if (onAbrirModalVariacao) {
        handleCloseModal();
        onAbrirModalVariacao(produto);
      }
    } else if (ehServico) {
      handleCloseModal();
      if (onAdicionarAoCarrinho) {
        onAdicionarAoCarrinho(produto, null, 1);
      }
    } else {
      if (onAdicionarAoCarrinho) {
        onAdicionarAoCarrinho(produto, null, 1);
        mostrarToastFeedback(`"${produto.nome}" adicionado à sacola! 🛍️`);

        const preReservaExistente = preReservaAtivaRef.current;
        const temPreReservaVigente = Boolean(
          preReservaExistente && new Date(preReservaExistente.expiraEmIso).getTime() > Date.now()
        );

        const msgId = `rubi-add-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const textoConfirmacao = temPreReservaVigente
          ? `Perfeito! Adicionei o ${produto.nome} à sua sacola e renovei seu horário pré-reservado por mais 5 minutos. Deseja incluir mais alguma coisa ou já posso confirmar o pedido?`
          : `Perfeito! Adicionei o ${produto.nome} à sua sacola. Deseja incluir mais alguma coisa ou já posso confirmar o pedido?`;
        const deveSintetizarVoz = audioAtivoRef.current;

        const msgConfirmacao: MensagemChat = {
          id: msgId,
          remetente: 'rubi',
          texto: textoConfirmacao,
          carregandoAudio: false,
          data: new Date()
        };

        setMensagens(prev => [...prev, msgConfirmacao]);

        if (deveSintetizarVoz) {
          void falarMensagemGemini(msgId, textoConfirmacao);
        }

        // Pré-reserva produto ('pre_venda' 5 min) e renova eventuais pré-agendamentos ativos desta sessão
        if (contexto?.loja?.id && catalogoSessaoIdRef.current) {
          void agendamentoService
            .preReservarProdutoCatalogo({
              lojaId: contexto.loja.id,
              catalogoSessaoId: catalogoSessaoIdRef.current,
              produtoId: produto.id,
              quantidade: 1,
              clienteId: contexto.clienteAtual?.id || null,
              clienteNome: nomeCliente || contexto.clienteAtual?.nome || 'Cliente',
              clienteWhatsapp: contexto.clienteAtual?.whatsapp || contexto.clienteAtual?.telefone || ''
            })
            .then((res) => {
              if (res.expiraEm && preReservaAtivaRef.current) {
                preReservaAtivaRef.current = {
                  ...preReservaAtivaRef.current,
                  expiraEmIso: res.expiraEm
                };
              }
            });
        }

        onRenovarPreReserva?.();
      }
    }
  };

  // Perguntas Rápidas (Organizadas em 2 Linhas Fixas, sem scroll horizontal)
  const duvidasRapidas = produtoEmFoco
    ? produtoEmFoco.tipo_item === 'servico'
      ? [
          'Como funciona esse serviço?',
          'Qual a duração e valor?',
          'Como agendar um horário?',
          'Quais as formas de pagamento?'
        ]
      : [
          'Quais as especificações técnicas?',
          'Tem disponibilidade e entrega?',
          'Quais as formas de pagamento?',
          'Como adicionar e comprar?'
        ]
    : trabalhaComServicos
      ? [
          'Quais serviços vocês oferecem?',
          'Como agendar um horário?',
          'Quais profissionais atendem?',
          'Quais as formas de pagamento?'
        ]
      : segmento === 'sexshop'
        ? [
            'A embalagem é discreta?',
            'Quais os produtos mais vendidos?',
            'Como funciona a entrega?',
            'Quais as formas de pagamento?'
          ]
        : [
            'Como funciona o atacado?',
            'Quais as formas de pagamento?',
            'Como funciona a entrega?',
            'Como usar cupom de desconto?'
          ];

  return (
    <>
      {/* BOTÃO FLUTUANTE DA RUBI IA (Despoluído, Otimizado e Arrastável) */}
      {!ocultarBotaoFlutuante && (
        <div
          ref={botaoFlutuanteRef}
          style={
            posicaoBotao
              ? { left: posicaoBotao.x, top: posicaoBotao.y, touchAction: 'none' }
              : { touchAction: 'none' }
          }
          className={`fixed z-40 flex items-center select-none ${
            posicaoBotao ? '' : 'bottom-20 sm:bottom-6 left-4'
          }`}
        >
          <button
            type="button"
            onPointerDown={handleFabPointerDown}
            onPointerMove={handleFabPointerMove}
            onPointerUp={handleFabPointerUpOuCancel}
            onPointerCancel={handleFabPointerUpOuCancel}
            onClick={handleFabClick}
            style={{ touchAction: 'none' }}
            className={`bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 hover:from-emerald-400 hover:to-sky-400 text-white font-bold px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-full shadow-2xl flex items-center gap-2 ${
              arrastandoBotao ? 'transition-none scale-105 cursor-grabbing' : 'transition-all duration-300 transform hover:scale-105 cursor-pointer active:scale-95'
            } group border border-white/20`}
            title="Fale com a Rubi IA por Voz ou Chat (arraste para reposicionar)"
          >
            <div className="relative">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 animate-pulse text-amber-200" />
              <span className="absolute -top-1 -right-1 flex h-2 w-2 sm:h-2.5 sm:w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 sm:h-2.5 sm:w-2.5 bg-emerald-100"></span>
              </span>
            </div>
            <span className="text-[11px] sm:text-xs font-black tracking-wide drop-shadow-sm whitespace-nowrap">
              Fale com a Rubi ✨
            </span>
            {modoWakeWord && (
              <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping ml-0.5" title="Rubi em modo escuta contínua" />
            )}
          </button>
        </div>
      )}

      {/* MODAL / DRAWER DE CHAT (JANELA OU TELA CHEIA) */}
      {aberto && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleCloseModal();
            }
          }}
          className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-start ${telaCheia ? 'p-0' : 'sm:pl-6 bg-black/60 backdrop-blur-xs p-0 sm:p-4'} animate-in fade-in`}
        >
          <div
            className={`w-full shadow-2xl flex flex-col overflow-hidden transition-all duration-300 border ${
              isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
            } ${
              telaCheia
                ? 'fixed inset-0 z-50 h-full max-w-none rounded-none'
                : 'sm:max-w-md h-[85vh] sm:h-[650px] rounded-t-3xl sm:rounded-3xl animate-in slide-in-from-bottom-6'
            }`}
          >
            {/* Header */}
            <div className={`p-3.5 border-b flex items-center justify-between shrink-0 ${
              isDark
                ? 'bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950/60 border-slate-800'
                : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
                    <Bot className="w-5 h-5" />
                  </div>
                  {rubiFalando && (
                    <span className="absolute -bottom-1 -right-1 flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className={`font-extrabold text-sm ${isDark ? 'text-white' : 'text-slate-900'}`}>Rubi IA</span>
                    <span className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/30">
                      {rubiFalando ? 'FALANDO...' : 'ONLINE'}
                    </span>
                  </div>
                  <span className={`text-[11px] block truncate max-w-[200px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {personaInfo.papel} • {nomeLoja}
                  </span>
                </div>
              </div>

              {/* Botões de Ação no Header (Tela Cheia, Fechar) */}
              <div className="flex items-center gap-1.5">
                {/* Botão Tela Cheia / Restaurar */}
                <button
                  type="button"
                  onClick={() => setTelaCheia(!telaCheia)}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/70'
                  }`}
                  title={telaCheia ? 'Restaurar Janela' : 'Abrir em Tela Cheia'}
                >
                  {telaCheia ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                {/* Fechar */}
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className={`p-2 rounded-xl transition cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-200/70'
                  }`}
                  title="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Toast de Notificação interno */}
            {toastNotificacao && (
              <div className="bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 flex items-center justify-center gap-1.5 shadow-md animate-in slide-in-from-top-2">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{toastNotificacao}</span>
              </div>
            )}

            {/* Mensagens */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {mensagens.map(msg => (
                <div key={msg.id} className="space-y-2.5">
                  <div className={`flex gap-2.5 ${msg.remetente === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.remetente === 'rubi' && (
                      <div className="w-7 h-7 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                        <Sparkles className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div className="flex flex-col items-start gap-1 max-w-[85%]">
                      {/* Bolha 1: Somente o texto da resposta */}
                      <div
                        className={`rounded-2xl p-3.5 leading-relaxed whitespace-pre-wrap ${
                          msg.remetente === 'user'
                            ? 'bg-emerald-600 text-white rounded-br-xs shadow-md ml-auto'
                            : isDark
                            ? 'bg-slate-800 text-slate-200 rounded-bl-xs border border-slate-700/80 shadow-xs'
                            : 'bg-white text-slate-800 rounded-bl-xs border border-slate-200 shadow-2xs'
                        }`}
                      >
                        {msg.remetente === 'rubi'
                          ? renderizarConteudoMensagem(msg.texto)
                          : msg.texto}

                        {msg.remetente === 'rubi' &&
                          msg.acaoCta &&
                          (!msg.acaoCta.posicionarAbaixoCards || !msg.produtosSugeridos?.length) && (
                          <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                            <button
                              type="button"
                              onClick={() => executarAcaoCta(msg.acaoCta!)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-[11px] font-bold transition shadow-xs cursor-pointer"
                            >
                              {msg.acaoCta.tipo === 'ver_equipe' ? (
                                <User className="w-3.5 h-3.5 shrink-0" />
                              ) : msg.acaoCta.tipo === 'ver_carrinho' ? (
                                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                              ) : msg.acaoCta.tipo === 'escolher_servico_agendar' ? (
                                <Calendar className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{msg.acaoCta.label}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {msg.remetente === 'user' && (
                      <div className="w-7 h-7 rounded-xl bg-emerald-700 text-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>

                  {/* [PEIXINHO 1] Botões rápidos de escolha (ex.: retirada junto com serviço vs. entrega) */}
                  {msg.remetente === 'rubi' && msg.opcoesRapidas && msg.opcoesRapidas.length > 0 && (
                    <div className="pl-9 pr-1 flex flex-wrap gap-1.5 animate-in fade-in">
                      {msg.opcoesRapidas.map((opcao, idxOp) => (
                        <button
                          key={`${msg.id}-op-${idxOp}`}
                          type="button"
                          disabled={pensando}
                          onClick={() => void enviarMensagem(opcao.mensagem)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${
                            isDark
                              ? 'bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border-emerald-500/40'
                              : 'bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400'
                          }`}
                        >
                          {opcao.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* [PEIXINHO 2] CARDS INTERATIVOS DE PRODUTOS / SERVIÇOS SUGERIDOS (checkbox multi-seleção quando >= 2 produtos físicos) */}
                  {msg.produtosSugeridos && msg.produtosSugeridos.length > 0 && (() => {
                    const produtosFisicosMsg = msg.produtosSugeridos.filter(
                      (item) => String(item.tipo_item || 'produto').toLowerCase() !== 'servico'
                    );
                    const usarMultiSelecao = produtosFisicosMsg.length >= 2;
                    const idsMarcadosMsg = selecaoProdutosPorMsg[msg.id] || [];
                    const idsAdicionadosMsg = adicionadosPorMsg[msg.id] || [];
                    const qtdMarcadosMsg = idsMarcadosMsg.filter((id) =>
                      produtosFisicosMsg.some((p) => p.id === id)
                    ).length;

                    return (
                    <div className="pl-9 pr-1 space-y-1.5 animate-in fade-in">
                      <span className={`text-[10px] font-bold uppercase tracking-wider block ${
                        isDark ? 'text-slate-400' : 'text-slate-600'
                      }`}>
                        {msg.produtosSugeridos.every(
                          (item) => String(item.tipo_item || '').toLowerCase() === 'servico'
                        )
                          ? 'Serviços Recomendados:'
                          : msg.produtosSugeridos.some(
                              (item) => String(item.tipo_item || '').toLowerCase() === 'servico'
                            )
                          ? 'Opções Encontradas:'
                          : 'Produtos Recomendados:'}
                      </span>
                      <div className={`grid ${telaCheia ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3' : 'grid-cols-1'} gap-1.5`}>
                        {msg.produtosSugeridos.map(prod => {
                          const ehServicoCard = String(prod.tipo_item || '').toLowerCase() === 'servico';
                          const selecionadoCard = usarMultiSelecao && !ehServicoCard && idsMarcadosMsg.includes(prod.id);
                          const jaAdicionadoCard = usarMultiSelecao && !ehServicoCard && idsAdicionadosMsg.includes(prod.id);
                          const precoEfetivo = Number(
                            prod.promocao_ativa && prod.preco_promocional && Number(prod.preco_promocional) > 0
                              ? prod.preco_promocional
                              : prod.preco_venda_varejo || 0
                          );
                          const temAtacado = Number(prod.preco_venda_atacado || 0) > 0;
                          const fotoUrl = prod.fotos_urls && prod.fotos_urls.length > 0 ? prod.fotos_urls[0] : null;
                          return (
                            <div
                              key={prod.id}
                              onClick={() => {
                                if (usarMultiSelecao && !ehServicoCard) {
                                  toggleSelecaoProdutoMsg(msg.id, prod.id);
                                }
                              }}
                              className={`rounded-xl p-2 flex items-center justify-between gap-2 shadow-xs group transition border ${
                                usarMultiSelecao && !ehServicoCard ? 'cursor-pointer' : ''
                              } ${
                                selecionadoCard
                                  ? isDark
                                    ? 'bg-emerald-950/40 border-emerald-500 ring-1 ring-emerald-500/40'
                                    : 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-400/50'
                                  : isDark
                                    ? 'bg-slate-950/90 border-slate-800 hover:border-emerald-500/50'
                                    : 'bg-white border-slate-200 hover:border-emerald-500/50 shadow-2xs'
                              }`}
                            >
                              <div
                                onClick={(e) => {
                                  if (usarMultiSelecao && !ehServicoCard) return;
                                  e.stopPropagation();
                                  handleAbrirDetalhesProduto(prod);
                                }}
                                className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer"
                                title={
                                  usarMultiSelecao && !ehServicoCard
                                    ? selecionadoCard
                                      ? 'Desmarcar produto'
                                      : 'Marcar produto para adicionar'
                                    : ehServicoCard
                                      ? 'Toque para ver detalhes deste serviço'
                                      : 'Toque para ver fotos e detalhes deste produto'
                                }
                              >
                                {fotoUrl ? (
                                  <img
                                    src={fotoUrl}
                                    alt={prod.nome}
                                    className={`w-10 h-10 object-cover object-top rounded-lg shrink-0 border transition ${
                                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
                                    }`}
                                  />
                                ) : (
                                  <div className={`w-10 h-10 rounded-lg border flex items-center justify-center p-1 select-none shrink-0 ${
                                    isDark ? 'bg-slate-800 border-slate-700 text-slate-500' : 'bg-slate-100 border-slate-200 text-slate-400'
                                  }`}>
                                    <span className="text-[9px] font-medium text-center leading-tight select-none">Sem foto</span>
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <span className={`font-bold text-xs block truncate leading-tight transition ${
                                    isDark ? 'text-slate-100 group-hover:text-emerald-300' : 'text-slate-900 group-hover:text-emerald-700'
                                  }`}>
                                    {prod.nome}
                                  </span>
                                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                    <span className={`text-xs font-black whitespace-nowrap ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                      R$ {precoEfetivo.toFixed(2).replace('.', ',')}
                                    </span>
                                    {temAtacado && (
                                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                                        isDark
                                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                                          : 'bg-amber-50 text-amber-800 border-amber-300'
                                      }`}>
                                        Atacado R$ {Number(prod.preco_venda_atacado).toFixed(2)}
                                      </span>
                                    )}
                                    {jaAdicionadoCard && !selecionadoCard && (
                                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                                        isDark
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                          : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                      }`}>
                                        Na sacola
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* BOTÕES COMPACTOS: OLHO (detalhe sem marcar) + CHECKBOX (>=2 produtos) ou + ADICIONAR / AGENDAR */}
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAbrirDetalhesProduto(prod);
                                  }}
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer border shadow-xs ${
                                    isDark
                                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-700/80'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 border-slate-300'
                                  }`}
                                  title={ehServicoCard ? 'Ver detalhes do serviço' : 'Ver detalhes do produto'}
                                >
                                  <Eye className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                                </button>

                                {ehServicoCard ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAdicionarProdutoClick(prod);
                                    }}
                                    className="px-2.5 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition shrink-0 cursor-pointer shadow-xs hover:scale-105"
                                    title="Agendar este serviço"
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                    <span>Agendar</span>
                                  </button>
                                ) : usarMultiSelecao ? (
                                  <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={selecionadoCard}
                                    aria-label={selecionadoCard ? `Desmarcar ${prod.nome}` : `Selecionar ${prod.nome}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleSelecaoProdutoMsg(msg.id, prod.id);
                                    }}
                                    className={`w-8 h-8 rounded-xl border-2 flex items-center justify-center transition shrink-0 cursor-pointer ${
                                      selecionadoCard
                                        ? isDark
                                          ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                                          : 'bg-emerald-300 border-emerald-500 text-black'
                                        : isDark
                                          ? 'bg-slate-900 border-slate-600 hover:border-emerald-400 text-transparent'
                                          : 'bg-white border-slate-300 hover:border-emerald-500 text-transparent'
                                    }`}
                                    title={selecionadoCard ? 'Desmarcar item' : 'Marcar item'}
                                  >
                                    <Check className="w-4 h-4 stroke-[3]" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAdicionarProdutoClick(prod);
                                    }}
                                    className="px-2.5 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1 transition shrink-0 cursor-pointer shadow-xs hover:scale-105"
                                    title="Adicionar este produto à sacola"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Adicionar</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* [PEIXINHO 2] Botão único para adicionar todos os produtos marcados */}
                      {usarMultiSelecao && (
                        <div className="pt-0.5">
                          <button
                            type="button"
                            disabled={qtdMarcadosMsg === 0 || processandoLoteMsgId === msg.id}
                            onClick={() => handleAdicionarSelecionadosMsg(msg.id, msg.produtosSugeridos || [])}
                            className={`w-full sm:w-auto px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                              isDark
                                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 font-bold'
                                : 'bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400 font-bold'
                            }`}
                          >
                            {processandoLoteMsgId === msg.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            ) : (
                              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>Adicionar selecionados ({qtdMarcadosMsg})</span>
                          </button>
                        </div>
                      )}

                      {msg.remetente === 'rubi' && (() => {
                        // [STT-MULTI-CATALOGO] Exibe um botão de filtro por termo quando houver múltiplos termos
                        const ctasAbaixoCards =
                          msg.acoesCta && msg.acoesCta.length > 0
                            ? msg.acoesCta.filter((c) => c.posicionarAbaixoCards)
                            : msg.acaoCta?.posicionarAbaixoCards
                              ? [msg.acaoCta]
                              : [];
                        if (ctasAbaixoCards.length === 0) return null;
                        return (
                          <div className="pt-0.5 flex flex-wrap justify-start gap-1.5">
                            {ctasAbaixoCards.map((cta, idxCta) => (
                              <button
                                key={`${cta.tipo}-${cta.termoBusca || idxCta}`}
                                type="button"
                                onClick={() => executarAcaoCta(cta)}
                                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                                  isDark
                                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:text-emerald-800'
                                }`}
                              >
                                <Search className="w-3 h-3 shrink-0" />
                                <span>{cta.label}</span>
                                <ChevronRight className="w-3 h-3 shrink-0" />
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                    );
                  })()}

                  {/* Controle de voz e player TTS sempre após os cards recomendados (evita layout shift) */}
                  {msg.remetente === 'rubi' && (
                    <div className="pl-9 flex flex-col items-start gap-1 max-w-[85%]">
                      <div className="flex flex-wrap items-center gap-2 pl-1">
                        {audioAtivo ? (
                          <button
                            type="button"
                            onClick={voltarParaModoTexto}
                            aria-pressed={true}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                              isDark
                                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                            }`}
                            title="Parar áudio e voltar para o modo texto"
                          >
                            <VolumeX className="w-3 h-3 shrink-0" />
                            <span className="whitespace-nowrap">Voltar para texto</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => ativarModoVozNaMensagem(msg)}
                            aria-pressed={false}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                              isDark
                                ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-emerald-300 hover:border-emerald-500/40'
                                : 'bg-slate-100 border-slate-300 text-slate-700 hover:text-emerald-700 hover:bg-slate-200'
                            }`}
                            title="Ativar respostas por voz"
                          >
                            <Volume2 className="w-3 h-3 shrink-0" />
                            <span className="whitespace-nowrap">Ativar voz</span>
                          </button>
                        )}
                      </div>

                      {audioAtivo && msg.audioUrl && (
                        <MiniPlayerAudioWhatsApp
                          audioUrl={msg.audioUrl}
                          msgId={msg.id}
                          isDark={isDark}
                          onStartPlay={iniciarPlayNoPlayer}
                          onStopPlay={pararPlayNoPlayer}
                        />
                      )}
                    </div>
                  )}
                </div>
              ))}

              {pensando && (
                <div className="flex gap-2.5 items-center text-slate-400 italic">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  </div>
                  <div className="bg-slate-800 border border-slate-700 rounded-2xl px-3.5 py-2 text-[11px]">
                    Rubi está pensando na melhor recomendação...
                  </div>
                </div>
              )}

              {/* Indicador visual de escuta por voz ativa */}
              {escutandoVoz && (
                <div className="flex items-center gap-2 p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl text-rose-300 text-xs font-semibold animate-pulse">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
                  </span>
                  <span>Escutando sua voz... Pode falar agora!</span>
                </div>
              )}

              <div ref={endRef} />
            </div>

            {/* Dúvidas Rápidas (Organizadas em 2 Linhas Fixas, SEM scroll horizontal) */}
            <div className={`p-2.5 border-t grid grid-cols-2 gap-1.5 shrink-0 ${
              isDark ? 'bg-slate-950/80 border-slate-800/80' : 'bg-slate-50 border-slate-200'
            }`}>
              {duvidasRapidas.map((duvida, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => enviarMensagem(duvida, produtoEmFoco)}
                  disabled={pensando}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition text-center truncate cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-slate-800/90 hover:bg-slate-750 text-slate-200 hover:text-emerald-300 border-slate-700/80'
                      : 'bg-[#F3F4F6] hover:bg-emerald-50 text-[#1F2937] hover:text-emerald-800 border-[#D1D5DB] shadow-2xs'
                  }`}
                  title={duvida}
                >
                  {duvida}
                </button>
              ))}
            </div>



            {/* Formulário de Envio com Microfone Integrado */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                enviarMensagem();
              }}
              className={`p-3 border-t flex items-center gap-2 shrink-0 ${
                isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              {/* Botão de Microfone para falar */}
              <button
                type="button"
                onClick={alternarGravacaoVoz}
                className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
                  escutandoVoz
                    ? isDark
                      ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-400 shadow-xs'
                      : 'bg-emerald-50 border-emerald-400 text-emerald-700 shadow-xs'
                    : isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/50'
                    : 'bg-slate-100 border-slate-300 text-slate-700 hover:text-emerald-700 hover:bg-slate-200'
                }`}
                title={escutandoVoz ? 'Concluir gravação e enviar' : 'Falar com a Rubi por microfone'}
              >
                {escutandoVoz ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                placeholder={
                  escutandoVoz
                    ? 'Ouvindo... fale à vontade no seu ritmo'
                    : trabalhaComServicos
                      ? 'Fale ou pergunte sobre serviços, valores, horários...'
                      : 'Fale ou pergunte sobre produtos, preços, entrega...'
                }
                value={inputTexto}
                onChange={(e) => setInputTexto(e.target.value)}
                disabled={pensando}
                className={`flex-1 rounded-xl px-3.5 py-2.5 text-xs outline-none transition border ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-emerald-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-500 focus:border-emerald-500 focus:bg-white'
                }`}
              />

              <button
                type="submit"
                disabled={!inputTexto.trim() || pensando}
                className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition disabled:opacity-40 cursor-pointer shrink-0 shadow-xs active:scale-95"
                title="Enviar mensagem"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Detalhes do Produto Selecionado na conversa com a Rubi */}
      {produtoModalDetalhe && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-[9999] animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl relative animate-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setProdutoModalDetalhe(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-xl bg-slate-800/80 hover:bg-slate-800 transition cursor-pointer"
              title="Fechar detalhes"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Foto em destaque */}
            <div className="w-full h-44 rounded-2xl bg-slate-950 overflow-hidden border border-slate-800 flex items-center justify-center relative">
              {produtoModalDetalhe.fotos_urls && produtoModalDetalhe.fotos_urls.length > 0 && produtoModalDetalhe.fotos_urls[0] ? (
                <img
                  src={produtoModalDetalhe.fotos_urls[0]}
                  alt={produtoModalDetalhe.nome}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-2 text-center select-none bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500">
                  <span className="text-[10px] sm:text-xs font-medium text-center leading-tight select-none">Sem foto</span>
                </div>
              )}
            </div>

            {/* Informações básicas */}
            <div className="space-y-1.5">
              {produtoModalDetalhe.categoria?.nome && (
                <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full inline-block">
                  {produtoModalDetalhe.categoria.nome}
                </span>
              )}
              <h3 className="font-bold text-sm text-slate-100 leading-snug">
                {produtoModalDetalhe.nome}
              </h3>
              <div className="flex items-baseline gap-2 pt-0.5">
                <span className="text-base font-black text-emerald-400">
                  R$ {Number(produtoModalDetalhe.preco_promocional || produtoModalDetalhe.preco_venda_varejo || 0).toFixed(2)}
                </span>
                {Number(produtoModalDetalhe.preco_venda_atacado || 0) > 0 && (
                  <span className="text-[11px] bg-amber-500/20 text-amber-300 font-bold px-2 py-0.5 rounded-md border border-amber-500/30">
                    Atacado R$ {Number(produtoModalDetalhe.preco_venda_atacado).toFixed(2)}
                  </span>
                )}
              </div>
            </div>

            {/* Descrição detalhada formatada */}
            <div className="max-h-48 overflow-y-auto space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Detalhes do Produto:
              </span>
              <DescricaoFormatadaProduto descricao={produtoModalDetalhe.descricao} />
            </div>

            {/* Ações */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const prod = produtoModalDetalhe;
                  setProdutoModalDetalhe(null);
                  handleAdicionarProdutoClick(prod);
                }}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {String(produtoModalDetalhe.tipo_item || '').toLowerCase() === 'servico'
                    ? 'Agendar Horário'
                    : 'Adicionar à Sacola'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const prod = produtoModalDetalhe;
                  const ehServ = String(prod.tipo_item || '').toLowerCase() === 'servico';
                  setProdutoModalDetalhe(null);
                  setProdutoEmFoco(prod);
                  enviarMensagem(
                    ehServ
                      ? `Olá Rubi! Gostaria de tirar uma dúvida sobre o serviço "${prod.nome}". Pode me dar mais informações sobre ele?`
                      : `Olá Rubi! Gostaria de tirar uma dúvida sobre o produto "${prod.nome}". Pode me dar mais informações sobre ele?`,
                    prod
                  );
                }}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-emerald-400 font-bold text-xs flex items-center justify-center gap-2 border border-emerald-500/30 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {String(produtoModalDetalhe.tipo_item || '').toLowerCase() === 'servico'
                    ? 'Tirar dúvida sobre este serviço com a Rubi'
                    : 'Tirar dúvida sobre este produto com a Rubi'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

