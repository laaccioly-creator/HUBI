import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  X,
  Send,
  Sparkles,
  Bot,
  User,
  TrendingUp,
  Package,
  DollarSign,
  Mic,
  MicOff,
  ExternalLink,
  Volume2,
  AlertCircle,
  Lightbulb,
  Heart
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { processarPerguntaRubiIA, DadosLojaRubi } from '../services/tutoriaisHubiService';
import { rubiChatService, MensagemRubi } from '../services/rubiChatService';
import { rubiRouterService } from '../services/rubiRouterService';
import { obterDataOperacao } from '../utils/dataOperacao';
import { falarComGeminiTTS, pararGeminiTTS } from '../services/geminiTtsService';
import { ModalFeedbackIA } from './feedback/ModalFeedbackIA';
import { TipoFeedback } from '../services/feedbackSistemaService';

export const ChatAjudaIA: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { loja, usuario } = useAuth();
  const [aberto, setAberto] = useState<boolean>(false);

  // Chat com IA sincronizado com AssistenteRubi (tela cheia)
  const [mensagens, setMensagens] = useState<MensagemRubi[]>(() => rubiChatService.obterHistorico());
  const [inputMensagem, setInputMensagem] = useState<string>('');
  const [enviando, setEnviando] = useState<boolean>(false);
  const [alturaTeclado, setAlturaTeclado] = useState<number>(0);
  const [isMobile, setIsMobile] = useState<boolean>(() => typeof window !== 'undefined' && window.innerWidth < 768);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Síntese de Voz Natural (Gemini 3.8 Flash TTS)
  const [msgIdFalando, setMsgIdFalando] = useState<string | null>(null);
  const [modalFeedback, setModalFeedback] = useState<{
    aberto: boolean;
    tipoSugerido: TipoFeedback | null;
    mensagemInicial: string;
  }>({ aberto: false, tipoSugerido: null, mensagemInicial: '' });

  const abrirModalFeedback = (tipo: TipoFeedback, mensagemInicial = '') => {
    setModalFeedback({ aberto: true, tipoSugerido: tipo, mensagemInicial });
  };

  const obterRotuloAcaoFeedback = (tipo: TipoFeedback) => {
    if (tipo === 'erro') return 'Reportar erro';
    if (tipo === 'sugestao') return 'Sugerir melhoria';
    return 'Fazer elogio';
  };

  useEffect(() => {
    return () => {
      pararGeminiTTS();
    };
  }, []);

  const handleOuvirResposta = (msg: MensagemRubi) => {
    if (msgIdFalando === msg.id) {
      pararGeminiTTS();
      setMsgIdFalando(null);
      return;
    }

    setMsgIdFalando(msg.id);
    falarComGeminiTTS(msg.texto, {
      loja,
      voiceName: 'Aoede',
      onEnd: () => setMsgIdFalando(null),
      onError: () => setMsgIdFalando(null)
    });
  };

  // Monitora redimensionamento de viewport móvel e teclado virtual
  useEffect(() => {
    const handleVisualViewportChange = () => {
      if (window.visualViewport) {
        const offset = window.innerHeight - window.visualViewport.height;
        setAlturaTeclado(offset > 50 ? offset : 0);
        setTimeout(() => {
          chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      }
    };

    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener('resize', handleResize);

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleVisualViewportChange);
      window.visualViewport.addEventListener('scroll', handleVisualViewportChange);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleVisualViewportChange);
        window.visualViewport.removeEventListener('scroll', handleVisualViewportChange);
      }
    };
  }, []);

  // Reconhecimento de Voz (Microfone)
  const [escutandoVoz, setEscutandoVoz] = useState<boolean>(false);
  const [suporteVoz, setSuporteVoz] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);

  // Inicializar Web Speech API (Microfone)
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      setSuporteVoz(true);
      try {
        const recognition = new SpeechRecognition();
        recognition.lang = 'pt-BR';
        recognition.continuous = false;
        recognition.interimResults = true;

        recognition.onstart = () => {
          setEscutandoVoz(true);
        };

        recognition.onresult = (event: any) => {
          let finalTranscript = '';
          let interimTranscript = '';
          for (let i = 0; i < event.results.length; ++i) {
            const item = event.results[i];
            const pedaco = (item?.[0]?.transcript || '').trim();
            if (!pedaco) continue;

            if (item.isFinal) {
              if (!finalTranscript) {
                finalTranscript = pedaco;
              } else if (pedaco.toLowerCase().startsWith(finalTranscript.toLowerCase())) {
                finalTranscript = pedaco;
              } else if (!finalTranscript.toLowerCase().endsWith(pedaco.toLowerCase())) {
                finalTranscript += ' ' + pedaco;
              }
            } else {
              if (!interimTranscript) {
                interimTranscript = pedaco;
              } else if (pedaco.toLowerCase().startsWith(interimTranscript.toLowerCase())) {
                interimTranscript = pedaco;
              } else if (!interimTranscript.toLowerCase().endsWith(pedaco.toLowerCase())) {
                interimTranscript += ' ' + pedaco;
              }
            }
          }

          if (
            finalTranscript &&
            interimTranscript &&
            interimTranscript.toLowerCase().startsWith(finalTranscript.toLowerCase())
          ) {
            interimTranscript = interimTranscript.slice(finalTranscript.length).trim();
          }

          const textoLimpo = (finalTranscript + ' ' + interimTranscript).replace(/\s+/g, ' ').trim();
          if (textoLimpo) {
            setInputMensagem(textoLimpo);
          }
        };

        recognition.onerror = (event: any) => {
          console.warn('Erro no reconhecimento de voz:', event.error);
          setEscutandoVoz(false);
        };

        recognition.onend = () => {
          setEscutandoVoz(false);
        };

        recognitionRef.current = recognition;
      } catch (err) {
        console.warn('Falha ao instanciar SpeechRecognition:', err);
      }
    }
  }, []);

  const alternarGravacaoVoz = () => {
    if (!recognitionRef.current) return;

    if (escutandoVoz) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setEscutandoVoz(false);
    } else {
      try {
        recognitionRef.current.start();
      } catch (e) {
        console.warn('Erro ao iniciar escuta do microfone:', e);
      }
    }
  };

  // Salva no localStorage compartilhado sempre que as mensagens mudarem
  useEffect(() => {
    if (mensagens.length > 0) {
      rubiChatService.salvarHistorico(mensagens);
    }
  }, [mensagens]);

  // Se voltar da tela cheia com solicitação para reabrir flutuante
  useEffect(() => {
    if (rubiChatService.verificarESinalizarAberturaFlutuante()) {
      setAberto(true);
      setMensagens(rubiChatService.obterHistorico());
    }
  }, [location.pathname]);

  // Se o usuário abrir o chat, atualiza as mensagens com o que foi conversado em tela cheia
  // Sincroniza histórico e garante rolagem automática ao abrir o chat ou alterar mensagens
  useEffect(() => {
    if (aberto) {
      setMensagens(rubiChatService.obterHistorico());
      const scrollSuave = () => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      };
      scrollSuave();
      const tId = setTimeout(scrollSuave, 80);
      return () => clearTimeout(tId);
    }
  }, [aberto]);

  // Rolagem automática imediata e suave ao enviar nova mensagem ou receber resposta da IA
  useEffect(() => {
    if (aberto) {
      const scrollSuave = () => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      };
      scrollSuave();
      const tId = setTimeout(scrollSuave, 60);
      return () => clearTimeout(tId);
    }
  }, [mensagens, enviando, aberto]);

  // Inteligência Unificada idêntica ao Assistente Rubi do Desktop
  const handleEnviarMensagem = async (textoDireto?: string) => {
    if (escutandoVoz && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setEscutandoVoz(false);
    }

    const texto = (textoDireto || inputMensagem).trim();
    if (!texto || enviando) return;

    const novaMsgUser: MensagemRubi = {
      id: Date.now().toString(),
      remetente: 'usuario',
      texto,
      data: new Date().toISOString()
    };

    setMensagens((prev) => [...prev, novaMsgUser]);
    setInputMensagem('');
    setEnviando(true);

    try {
      if (!loja?.id) throw new Error('Loja não identificada');

      const resposta = await rubiRouterService.processarPerguntaDetalhada(texto, usuario, loja);

      setMensagens((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          remetente: 'ia',
          texto: resposta.texto,
          data: new Date().toISOString(),
          intencaoFeedback: resposta.intencaoFeedback ?? null,
          mensagemUsuarioOrigem: resposta.intencaoFeedback ? texto : undefined
        }
      ]);
    } catch (err) {
      setMensagens((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          remetente: 'ia',
          texto: 'Desculpe, tive uma instabilidade momentânea ao consultar os dados da loja. Por favor, tente novamente.',
          data: new Date().toISOString()
        }
      ]);
    } finally {
      setEnviando(false);
    }
  };

  // Posição arrastável da bolinha da Rubi IA (Drag and Drop)
  const [posicao, setPosicao] = useState<{ x: number; y: number } | null>(() => {
    try {
      const salvo = localStorage.getItem('hubi_rubi_ia_pos');
      if (salvo) return JSON.parse(salvo);
    } catch {}
    return null;
  });

  const arrastandoRef = useRef<boolean>(false);
  const posInicialMouseRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const posInicialBtnRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const houveArrastoRef = useRef<boolean>(false);

  const iniciarArrasto = (e: React.MouseEvent | React.TouchEvent) => {
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    const btnEl = e.currentTarget as HTMLElement;
    const rect = btnEl.getBoundingClientRect();

    arrastandoRef.current = true;
    houveArrastoRef.current = false;
    posInicialMouseRef.current = { x: clientX, y: clientY };
    posInicialBtnRef.current = { x: rect.left, y: rect.top };

    const emMovimento = (moveEvent: MouseEvent | TouchEvent) => {
      if (!arrastandoRef.current) return;
      const curX = 'touches' in moveEvent ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const curY = 'touches' in moveEvent ? moveEvent.touches[0].clientY : moveEvent.clientY;

      const deltaX = curX - posInicialMouseRef.current.x;
      const deltaY = curY - posInicialMouseRef.current.y;

      if (Math.hypot(deltaX, deltaY) > 6) houveArrastoRef.current = true;

      const novoX = Math.max(10, Math.min(window.innerWidth - 65, posInicialBtnRef.current.x + deltaX));
      const novoY = Math.max(10, Math.min(window.innerHeight - 65, posInicialBtnRef.current.y + deltaY));

      setPosicao({ x: novoX, y: novoY });
    };

    const finalizarArrasto = () => {
      arrastandoRef.current = false;
      window.removeEventListener('mousemove', emMovimento);
      window.removeEventListener('mouseup', finalizarArrasto);
      window.removeEventListener('touchmove', emMovimento);
      window.removeEventListener('touchend', finalizarArrasto);
      setPosicao((pos) => {
        if (pos) localStorage.setItem('hubi_rubi_ia_pos', JSON.stringify(pos));
        return pos;
      });
    };

    window.addEventListener('mousemove', emMovimento);
    window.addEventListener('mouseup', finalizarArrasto);
    window.addEventListener('touchmove', emMovimento, { passive: true });
    window.addEventListener('touchend', finalizarArrasto);
  };

  const handleClickBotao = () => {
    if (!houveArrastoRef.current) setAberto((prev) => !prev);
  };

  // Se já estiver na tela cheia da Rubi IA (/smart-assistant), não renderiza o widget flutuante para evitar duplicidade
  if (location.pathname === '/smart-assistant') {
    return null;
  }

  return (
    <>
      <div
        style={posicao ? { left: `${posicao.x}px`, top: `${posicao.y}px`, bottom: 'auto', right: 'auto' } : {}}
        className={`${posicao ? 'fixed' : 'fixed bottom-5 right-4 md:bottom-6 md:right-6'} z-40 animate-in fade-in duration-200 select-none`}
      >
        <button
          type="button"
          onMouseDown={iniciarArrasto}
          onTouchStart={iniciarArrasto}
          onClick={handleClickBotao}
          className="relative w-13 h-13 md:w-14 md:h-14 rounded-full bg-gradient-to-tr from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-500 hover:to-purple-500 text-white shadow-xl shadow-indigo-600/30 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-grab active:cursor-grabbing border-2 border-white/40 ring-2 ring-indigo-500/20"
          title="Assistente Rubi IA • Clique para abrir ou arraste pela tela"
        >
          {aberto ? (
            <X className="w-6 h-6 pointer-events-none" />
          ) : (
            <div className="relative pointer-events-none">
              <Sparkles className="w-6 h-6 text-white animate-pulse" />
              <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full border-2 border-indigo-900" />
            </div>
          )}
        </button>
      </div>

      {aberto && (
        <div
          style={{
            bottom: isMobile && alturaTeclado > 0 ? `${alturaTeclado}px` : undefined,
            maxHeight: isMobile && alturaTeclado > 0 ? `calc(100dvh - ${alturaTeclado}px)` : undefined
          }}
          className="fixed bottom-0 md:bottom-24 right-0 md:right-6 z-50 w-full md:w-[420px] max-w-full h-[100dvh] md:h-[620px] max-h-[100dvh] md:max-h-[92vh] bg-white md:bg-slate-900 border border-slate-200 md:border-slate-800 md:rounded-3xl rounded-t-3xl shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-6 md:zoom-in-95 duration-200 select-none text-slate-800 md:text-slate-100"
        >
          <div className="p-3.5 bg-white md:bg-slate-900/90 border-b border-slate-200 md:border-slate-800 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/25 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-slate-800 md:text-slate-100 flex items-center gap-1.5">
                  <span>Rubi - Assistente IA</span>
                  <span className="bg-indigo-50 md:bg-indigo-500/20 text-indigo-700 md:text-indigo-300 text-[10px] font-bold px-1.5 py-0.2 rounded border border-indigo-200 md:border-indigo-500/30">
                    Rubi IA
                  </span>
                </h3>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Online • Inteligência de Vendas e Gestão</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setAberto(false);
                  navigate('/smart-assistant');
                }}
                className="p-1.5 rounded-xl hover:bg-slate-100 md:hover:bg-slate-800 text-slate-500 md:text-slate-400 transition cursor-pointer"
                title="Abrir em tela cheia"
              >
                <ExternalLink className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setAberto(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 md:hover:bg-slate-800 text-slate-500 md:text-slate-400 transition cursor-pointer"
                title="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60 md:bg-slate-950/40">
            {mensagens.map((msg) => (
              <div
                key={msg.id}
                className={`flex items-start gap-2.5 ${msg.remetente === 'usuario' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.remetente === 'ia' && (
                  <div className="w-7 h-7 rounded-xl bg-indigo-500 flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div className="flex flex-col items-start gap-1 max-w-[82%]">
                  <div
                    className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                      msg.remetente === 'usuario'
                        ? 'bg-emerald-600 text-white rounded-br-none shadow-xs font-medium'
                        : 'bg-white md:bg-slate-800 border border-slate-200 md:border-slate-700 text-slate-800 md:text-slate-100 rounded-bl-none shadow-xs whitespace-pre-line'
                    }`}
                  >
                    {msg.texto}
                  </div>
                  {msg.remetente === 'ia' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOuvirResposta(msg)}
                        className="text-[10px] flex items-center gap-1 text-indigo-600 md:text-indigo-400 hover:text-indigo-800 md:hover:text-indigo-200 font-bold px-2 py-0.5 rounded-full hover:bg-indigo-50 md:hover:bg-slate-800 transition cursor-pointer select-none"
                        title="Ouvir resposta com voz natural Gemini 3.8"
                      >
                        <Volume2 className={`w-3 h-3 ${msgIdFalando === msg.id ? 'animate-pulse text-indigo-600 md:text-indigo-400' : ''}`} />
                        <span>{msgIdFalando === msg.id ? '🔊 Falando...' : '🔊 Ouvir'}</span>
                      </button>
                      {msg.intencaoFeedback && (
                        <button
                          type="button"
                          onClick={() =>
                            abrirModalFeedback(msg.intencaoFeedback!, msg.mensagemUsuarioOrigem || '')
                          }
                          className={`text-[10px] inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-bold transition cursor-pointer ${
                            msg.intencaoFeedback === 'erro'
                              ? 'bg-rose-50 md:bg-rose-950/70 border-rose-300 md:border-rose-500/50 text-rose-800 md:text-rose-200 hover:bg-rose-100 md:hover:bg-rose-900/70'
                              : msg.intencaoFeedback === 'sugestao'
                                ? 'bg-amber-50 md:bg-amber-950/70 border-amber-300 md:border-amber-500/50 text-amber-800 md:text-amber-200 hover:bg-amber-100 md:hover:bg-amber-900/70'
                                : 'bg-emerald-300 md:bg-emerald-950/70 border-emerald-400 md:border-emerald-500/50 text-black md:text-emerald-200 hover:bg-emerald-400 md:hover:bg-emerald-900/70'
                          }`}
                        >
                          {msg.intencaoFeedback === 'erro' && <AlertCircle className="w-3 h-3" />}
                          {msg.intencaoFeedback === 'sugestao' && <Lightbulb className="w-3 h-3" />}
                          {msg.intencaoFeedback === 'elogio' && <Heart className="w-3 h-3" />}
                          <span>{obterRotuloAcaoFeedback(msg.intencaoFeedback)}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {msg.remetente === 'usuario' && (
                  <div className="w-7 h-7 rounded-xl bg-slate-200 md:bg-slate-800 flex items-center justify-center text-slate-700 md:text-slate-300 shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            ))}
            {enviando && (
              <div className="flex items-center gap-2 text-indigo-600 md:text-indigo-400 text-xs p-2.5 bg-indigo-50 md:bg-indigo-950/30 rounded-xl border border-indigo-100 md:border-indigo-800/40">
                <Sparkles className="w-4 h-4 animate-spin text-indigo-500" />
                <span className="font-semibold">Rubi está analisando os dados da sua loja...</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div
            style={{
              paddingBottom: isMobile && alturaTeclado > 0 ? `${alturaTeclado + 8}px` : '12px'
            }}
            className="p-3 bg-white md:bg-slate-900 border-t border-slate-200 md:border-slate-800 space-y-2 shrink-0 transition-all duration-150"
          >
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
              <button
                type="button"
                onClick={() => handleEnviarMensagem('Como estão as vendas e o faturamento?')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 md:bg-slate-800 hover:bg-slate-200 md:hover:bg-slate-700 text-slate-800 md:text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 md:border-slate-700 font-semibold text-[11px] cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                <span>Resumo de Vendas</span>
              </button>
              <button
                type="button"
                onClick={() => handleEnviarMensagem('Quais produtos estão com estoque baixo?')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 md:bg-slate-800 hover:bg-slate-200 md:hover:bg-slate-700 text-slate-800 md:text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 md:border-slate-700 font-semibold text-[11px] cursor-pointer"
              >
                <Package className="w-3.5 h-3.5 text-amber-500" />
                <span>Alerta de Estoque</span>
              </button>
              <button
                type="button"
                onClick={() => handleEnviarMensagem('Quanto tenho a receber em fiado?')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 md:bg-slate-800 hover:bg-slate-200 md:hover:bg-slate-700 text-slate-800 md:text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 md:border-slate-700 font-semibold text-[11px] cursor-pointer"
              >
                <DollarSign className="w-3.5 h-3.5 text-indigo-500" />
                <span>Total em Fiado</span>
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleEnviarMensagem();
              }}
              className="flex items-center gap-1.5"
            >
              <div className="flex-1 flex items-center bg-white md:bg-slate-800 border-2 border-slate-400 md:border-slate-700 rounded-xl px-3 py-1.5 focus-within:border-emerald-600 md:focus-within:border-indigo-500 shadow-sm transition">
                <input
                  type="text"
                  placeholder={escutandoVoz ? 'Ouvindo sua voz...' : 'Digite uma pergunta para a Rubi...'}
                  value={inputMensagem}
                  onChange={(e) => setInputMensagem(e.target.value)}
                  onFocus={(e) => {
                    setTimeout(() => {
                      e.target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                    }, 200);
                  }}
                  style={
                    isMobile
                      ? {
                          color: '#000000',
                          WebkitTextFillColor: '#000000',
                          fontWeight: 700,
                          caretColor: '#000000'
                        }
                      : {
                          color: '#ffffff',
                          WebkitTextFillColor: '#ffffff',
                          caretColor: '#ffffff'
                        }
                  }
                  className={`flex-1 bg-transparent text-xs ${
                    isMobile
                      ? 'rubi-input-mobile text-black !text-black font-bold placeholder:text-slate-500 placeholder:font-medium'
                      : 'rubi-input-desktop text-white !text-white font-normal placeholder:text-slate-400 placeholder:font-normal'
                  } focus:outline-none`}
                />
                {suporteVoz && (
                  <button
                    type="button"
                    onClick={alternarGravacaoVoz}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      escutandoVoz ? 'bg-rose-600 text-white animate-bounce shadow-md' : 'text-slate-400 hover:text-indigo-600 md:hover:text-indigo-400'
                    }`}
                    title={escutandoVoz ? 'Parar gravação' : 'Falar por voz'}
                  >
                    {escutandoVoz ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={!inputMensagem.trim() || enviando}
                className="p-2.5 rounded-xl bg-emerald-600 md:bg-indigo-600 hover:bg-emerald-700 md:hover:bg-indigo-500 disabled:opacity-40 text-white shadow-md shadow-emerald-600/20 md:shadow-indigo-500/20 transition cursor-pointer shrink-0"
                title="Enviar pergunta"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {loja && (
        <ModalFeedbackIA
          isOpen={modalFeedback.aberto}
          onClose={() =>
            setModalFeedback({ aberto: false, tipoSugerido: null, mensagemInicial: '' })
          }
          origem="chat_ajuda"
          tipoSugerido={modalFeedback.tipoSugerido}
          mensagemInicial={modalFeedback.mensagemInicial}
        />
      )}
    </>
  );
};
