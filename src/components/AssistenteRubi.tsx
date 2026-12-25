import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Send,
  Bot,
  User,
  TrendingUp,
  Package,
  DollarSign,
  ArrowLeft,
  Minimize2,
  Mic,
  MicOff,
  RotateCcw,
  Volume2,
  AlertCircle,
  Lightbulb,
  Heart
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { useFeedbackModal } from '../contexts/FeedbackContext';
import { MobileHeader } from './layout/MobileHeader';
import { processarPerguntaRubiIA, DadosLojaRubi } from '../services/tutoriaisHubiService';
import { rubiChatService, MensagemRubi } from '../services/rubiChatService';
import { rubiRouterService } from '../services/rubiRouterService';
import { obterDataOperacao } from '../utils/dataOperacao';
import { falarComGeminiTTS, pararGeminiTTS } from '../services/geminiTtsService';
import { ModalFeedbackIA } from './feedback/ModalFeedbackIA';
import { TipoFeedback } from '../services/feedbackSistemaService';

export const AssistenteRubi: React.FC = () => {
  const { loja, usuario } = useAuth();
  const permissions = usePermissions();
  const { confirmar } = useFeedbackModal();
  const navigate = useNavigate();

  useEffect(() => {
    if (!permissions.podeAcessarRubiIA) {
      navigate('/pos');
    }
  }, [permissions.podeAcessarRubiIA, navigate]);

  // Mensagens sincronizadas com a tela reduzida (ChatAjudaIA)
  const [mensagens, setMensagens] = useState<MensagemRubi[]>(() => rubiChatService.obterHistorico());
  const [inputTexto, setInputTexto] = useState<string>('');
  const [pensando, setPensando] = useState<boolean>(false);
  const [alturaTeclado, setAlturaTeclado] = useState<number>(0);
  const endRef = useRef<HTMLDivElement>(null);
  const endMobileRef = useRef<HTMLDivElement>(null);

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

  // Reconhecimento de Voz (Microfone em Tela Cheia)
  const [escutandoVoz, setEscutandoVoz] = useState<boolean>(false);
  const [suporteVoz, setSuporteVoz] = useState<boolean>(false);
  const recognitionRef = useRef<any>(null);

  // Inicializar Web Speech API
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
            setInputTexto(textoLimpo);
          }
        };

        recognition.onerror = (event: any) => {
          console.warn('[Rubi Voice Error]:', event.error);
          setEscutandoVoz(false);
        };

        recognition.onend = () => {
          setEscutandoVoz(false);
        };

        recognitionRef.current = recognition;
      } catch (err) {
        console.warn('Falha ao instanciar SpeechRecognition na tela cheia:', err);
      }
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
    };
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
        console.warn('Erro ao acionar microfone:', e);
      }
    }
  };

  // Salvar no localStorage compartilhado para manter tudo sincronizado
  useEffect(() => {
    if (mensagens.length > 0) {
      rubiChatService.salvarHistorico(mensagens);
    }
  }, [mensagens]);

  const handleVoltarTelaReduzida = () => {
    rubiChatService.solicitarAberturaFlutuante();
    navigate(-1);
  };

  // Monitora redimensionamento da tela pelo teclado virtual no Mobile
  useEffect(() => {
    const handleVisualViewportChange = () => {
      if (window.visualViewport) {
        const offset = window.innerHeight - window.visualViewport.height;
        setAlturaTeclado(offset > 50 ? offset : 0);
        setTimeout(() => {
          endMobileRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      }
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleVisualViewportChange);
      window.visualViewport.addEventListener('scroll', handleVisualViewportChange);
    }

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleVisualViewportChange);
        window.visualViewport.removeEventListener('scroll', handleVisualViewportChange);
      }
    };
  }, []);

  useEffect(() => {
    const scrollSuave = () => {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      endMobileRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    };
    scrollSuave();
    const tId = setTimeout(scrollSuave, 60);
    return () => clearTimeout(tId);
  }, [mensagens, pensando]);

  const handleEnviarMensagem = async (textoPergunta?: string) => {
    if (escutandoVoz && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setEscutandoVoz(false);
    }

    const pergunta = (textoPergunta || inputTexto).trim();
    if (!pergunta || pensando || !loja?.id) return;

    const msgUser: MensagemRubi = {
      id: Date.now().toString(),
      remetente: 'usuario',
      texto: pergunta,
      data: new Date().toISOString()
    };

    setMensagens((prev) => [...prev, msgUser]);
    setInputTexto('');
    setPensando(true);

    try {
      if (!loja?.id) throw new Error('Loja não identificada');

      const resposta = await rubiRouterService.processarPerguntaDetalhada(pergunta, usuario, loja);

      setMensagens((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          remetente: 'ia',
          texto: resposta.texto,
          data: new Date().toISOString(),
          intencaoFeedback: resposta.intencaoFeedback ?? null,
          mensagemUsuarioOrigem: resposta.intencaoFeedback ? pergunta : undefined
        }
      ]);
      setPensando(false);
    } catch (e) {
      console.warn('Erro ao processar mensagem com Rubi IA:', e);
      setPensando(false);
    }
  };

  return (
    <div className="h-full w-full overflow-hidden select-none">
      {/* 1. VISÃO MOBILE EXCLUSIVA (TEMA CLARO PADRÃO PEDIDOS/PRODUTOS) */}
      <div className="block md:hidden h-full flex flex-col overflow-hidden bg-slate-50 text-slate-900 font-sans">
        {/* Header Superior Mobile Unificado */}
        <MobileHeader
          titulo={
            <div className="flex items-center gap-1.5">
              <span>Rubi IA</span>
              <span className="bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[10px] font-bold px-1.5 py-0.2 rounded border border-indigo-200 dark:border-indigo-500/30">
                Rubi
              </span>
            </div>
          }
          iconeTitulo={
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-sm shrink-0 mr-1.5">
              <Sparkles className="w-4 h-4" />
            </div>
          }
          onVoltar={handleVoltarTelaReduzida}
          acoesDireita={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleVoltarTelaReduzida}
                className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/30 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                title="Voltar para a tela reduzida flutuante"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Reduzir</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmar({
                    titulo: 'Nova conversa com a Rubi?',
                    mensagem: 'Deseja limpar o histórico atual e iniciar uma nova conversa com a Rubi?',
                    textoConfirmar: 'Nova Conversa',
                    textoCancelar: 'Cancelar',
                    onConfirmar: () => {
                      const novo = rubiChatService.limparHistorico();
                      setMensagens(novo);
                    }
                  });
                }}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition cursor-pointer"
                title="Nova conversa"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          }
        />

        {/* Área de Mensagens com Scroll */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {mensagens.map((msg) => {
            const ehUsuario = msg.remetente === 'usuario' || (msg as any).remetente === 'user';
            return (
              <div
                key={msg.id}
                className={`flex items-start gap-2.5 ${ehUsuario ? 'justify-end' : 'justify-start'}`}
              >
                {!ehUsuario && (
                  <div className="w-7 h-7 rounded-xl bg-indigo-500 flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div className="flex flex-col items-start gap-1 max-w-[82%]">
                  <div
                    className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                      ehUsuario
                        ? 'bg-emerald-600 text-white rounded-br-none shadow-xs font-medium'
                        : 'bg-white border border-slate-200 text-slate-800 rounded-bl-none shadow-xs whitespace-pre-line'
                    }`}
                  >
                    {msg.texto}
                  </div>
                  {!ehUsuario && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOuvirResposta(msg)}
                        className="text-[10px] flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-bold px-2 py-0.5 rounded-full hover:bg-indigo-50 transition cursor-pointer select-none"
                        title="Ouvir resposta com voz natural Gemini 3.8"
                      >
                        <Volume2 className={`w-3 h-3 ${msgIdFalando === msg.id ? 'animate-pulse text-indigo-600' : ''}`} />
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
                              ? 'bg-rose-50 border-rose-300 text-rose-800 hover:bg-rose-100'
                              : msg.intencaoFeedback === 'sugestao'
                                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-emerald-300 border-emerald-400 text-black hover:bg-emerald-400'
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

                {ehUsuario && (
                  <div className="w-7 h-7 rounded-xl bg-slate-200 flex items-center justify-center text-slate-700 shrink-0 mt-0.5">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {pensando && (
            <div className="flex items-center gap-2 text-indigo-600 text-xs p-2 bg-indigo-50/50 rounded-xl border border-indigo-100">
              <Sparkles className="w-4 h-4 animate-spin text-indigo-500" />
              <span className="font-semibold">Rubi está analisando os dados...</span>
            </div>
          )}
          <div ref={endMobileRef} />
        </div>

        {/* Rodapé Mobile: Sugestões e Input */}
        <div
          style={{ paddingBottom: alturaTeclado > 0 ? `${alturaTeclado + 8}px` : '12px' }}
          className="p-3 border-t border-slate-200 bg-white space-y-2 shrink-0 transition-all duration-150"
        >
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
            <button
              type="button"
              onClick={() => handleEnviarMensagem('Como estão as vendas e o faturamento?')}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 font-semibold"
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>Resumo de Vendas</span>
            </button>

            <button
              type="button"
              onClick={() => handleEnviarMensagem('Quais produtos estão com estoque baixo?')}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 font-semibold"
            >
              <Package className="w-3.5 h-3.5 text-amber-600" />
              <span>Alerta de Estoque</span>
            </button>

            <button
              type="button"
              onClick={() => handleEnviarMensagem('Quanto tenho a receber em fiado?')}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 font-semibold"
            >
              <DollarSign className="w-3.5 h-3.5 text-indigo-600" />
              <span>Total em Fiado</span>
            </button>

            <button
              type="button"
              onClick={() => abrirModalFeedback('erro')}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 font-semibold cursor-pointer"
            >
              <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
              <span>Reportar erro</span>
            </button>

            <button
              type="button"
              onClick={() => abrirModalFeedback('sugestao')}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 font-semibold cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
              <span>Sugerir melhoria</span>
            </button>

            <button
              type="button"
              onClick={() => abrirModalFeedback('elogio')}
              className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-300 font-semibold cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5 text-emerald-600" />
              <span>Fazer elogio</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleEnviarMensagem();
            }}
            className="flex items-center gap-2"
          >
            {suporteVoz && (
              <button
                type="button"
                onClick={alternarGravacaoVoz}
                className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
                  escutandoVoz
                    ? 'bg-rose-500 text-white border-rose-600 animate-pulse'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600 border-slate-300'
                }`}
                title={escutandoVoz ? 'Parar gravação' : 'Falar por voz via microfone'}
              >
                {escutandoVoz ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <input
              type="text"
              placeholder={escutandoVoz ? "Ouvindo sua voz..." : "Digite uma pergunta para a Rubi..."}
              value={inputTexto}
              onChange={(e) => setInputTexto(e.target.value)}
              onFocus={(e) => {
                setTimeout(() => {
                  e.target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                  endMobileRef.current?.scrollIntoView({ behavior: 'smooth' });
                }, 200);
              }}
              style={{
                color: '#000000',
                WebkitTextFillColor: '#000000',
                fontWeight: 700,
                caretColor: '#000000'
              }}
              className="flex-1 rubi-input-mobile bg-white border-2 border-slate-400 focus:border-emerald-600 rounded-xl px-3.5 py-2.5 text-xs text-black !text-black font-bold placeholder:text-slate-500 placeholder:font-medium focus:outline-none shadow-sm transition"
            />
            <button
              type="submit"
              disabled={!inputTexto.trim() || pensando}
              className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 disabled:opacity-50 transition cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      {/* 2. VISÃO DESKTOP (100% PRESERVADA NO TEMA ESCURO ORIGINAL) */}
      <div className="hidden md:flex flex-col h-full overflow-hidden bg-slate-950">
      <div className="p-4 border-b border-slate-800 bg-slate-900/60 backdrop-blur flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleVoltarTelaReduzida}
            className="px-3 py-2 rounded-2xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200 hover:text-white transition cursor-pointer flex items-center gap-2 text-xs font-bold"
            title="Voltar para tela reduzida (widget flutuante)"
          >
            <Minimize2 className="w-4 h-4 text-indigo-400" />
            <span>Voltar para tela reduzida</span>
          </button>
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-sm text-slate-100 flex items-center gap-2">
              <span>Rubi - Assistente de Inteligência Artificial</span>
              <span className="bg-indigo-500/20 text-indigo-300 text-[10px] font-bold px-1.5 py-0.5 rounded border border-indigo-500/30">
                Rubi IA
              </span>
            </h1>
            <p className="text-[11px] text-slate-400">Pergunte sobre faturamento, produtos, alertas de estoque e dicas de crescimento.</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            confirmar({
              titulo: 'Nova conversa com a Rubi?',
              mensagem: 'Deseja limpar o histórico atual e iniciar uma nova conversa com a Rubi?',
              textoConfirmar: 'Nova Conversa',
              textoCancelar: 'Cancelar',
              onConfirmar: () => {
                const novo = rubiChatService.limparHistorico();
                setMensagens(novo);
              }
            });
          }}
          className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-rose-400 transition cursor-pointer text-xs font-bold flex items-center gap-1.5"
          title="Limpar histórico da conversa"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Nova conversa</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 max-w-4xl mx-auto w-full">
        {mensagens.map((msg) => {
          const ehUsuario = msg.remetente === 'usuario' || (msg as any).remetente === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${ehUsuario ? 'justify-end' : 'justify-start'}`}
            >
              {!ehUsuario && (
                <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center text-white shrink-0 mt-1">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div className="flex flex-col items-start gap-1 max-w-lg">
                <div
                  className={`rounded-2xl p-4 text-xs leading-relaxed ${
                    ehUsuario
                      ? 'bg-emerald-600 text-white rounded-br-none shadow-md'
                      : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-bl-none shadow-sm whitespace-pre-line'
                  }`}
                >
                  {msg.texto}
                </div>
                {!ehUsuario && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOuvirResposta(msg)}
                      className="text-[10px] flex items-center gap-1.5 text-indigo-400 hover:text-indigo-300 font-bold px-2 py-0.5 rounded-full hover:bg-slate-800 transition cursor-pointer select-none"
                      title="Ouvir resposta com voz natural Gemini 3.8 Flash TTS"
                    >
                      <Volume2 className={`w-3 h-3 ${msgIdFalando === msg.id ? 'animate-pulse text-indigo-400' : ''}`} />
                      <span>{msgIdFalando === msg.id ? '🔊 Falando...' : '🔊 Ouvir com voz natural'}</span>
                    </button>
                    {msg.intencaoFeedback && (
                      <button
                        type="button"
                        onClick={() =>
                          abrirModalFeedback(msg.intencaoFeedback!, msg.mensagemUsuarioOrigem || '')
                        }
                        className={`text-[10px] inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-bold transition cursor-pointer ${
                          msg.intencaoFeedback === 'erro'
                            ? 'bg-rose-950/70 border-rose-500/50 text-rose-200 hover:bg-rose-900/70'
                            : msg.intencaoFeedback === 'sugestao'
                              ? 'bg-amber-950/70 border-amber-500/50 text-amber-200 hover:bg-amber-900/70'
                              : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200 hover:bg-emerald-900/70'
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

              {ehUsuario && (
                <div className="w-8 h-8 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300 shrink-0 mt-1">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}

        {pensando && (
          <div className="flex items-center gap-2 text-indigo-400 text-xs p-2">
            <Sparkles className="w-4 h-4 animate-spin" />
            <span>Rubi está analisando os dados da sua loja...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="p-4 border-t border-slate-800 bg-slate-900/90 max-w-4xl mx-auto w-full space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
          <button
            onClick={() => handleEnviarMensagem('Como estão as vendas e o faturamento?')}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-700"
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>Resumo de Vendas</span>
          </button>

          <button
            onClick={() => handleEnviarMensagem('Quais produtos estão com estoque baixo?')}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-700"
          >
            <Package className="w-3.5 h-3.5 text-amber-400" />
            <span>Alerta de Estoque</span>
          </button>

          <button
            onClick={() => handleEnviarMensagem('Quanto tenho a receber em fiado?')}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-700"
          >
            <DollarSign className="w-3.5 h-3.5 text-indigo-400" />
            <span>Total em Fiado</span>
          </button>

          <button
            type="button"
            onClick={() => abrirModalFeedback('erro')}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-700 cursor-pointer"
          >
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
            <span>Reportar erro</span>
          </button>

          <button
            type="button"
            onClick={() => abrirModalFeedback('sugestao')}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-700 cursor-pointer"
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
            <span>Sugerir melhoria</span>
          </button>

          <button
            type="button"
            onClick={() => abrirModalFeedback('elogio')}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 whitespace-nowrap flex items-center gap-1.5 transition border border-slate-700 cursor-pointer"
          >
            <Heart className="w-3.5 h-3.5 text-emerald-400" />
            <span>Fazer elogio</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleEnviarMensagem();
          }}
          className="flex items-center gap-2"
        >
          {suporteVoz && (
            <button
              type="button"
              onClick={alternarGravacaoVoz}
              className={`p-3 rounded-2xl border transition cursor-pointer ${
                escutandoVoz
                  ? 'bg-rose-600 text-white border-rose-500 animate-pulse shadow-lg shadow-rose-500/25'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
              title={escutandoVoz ? 'Parar microfone' : 'Falar por voz via microfone'}
            >
              {escutandoVoz ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <input
            type="text"
            placeholder={escutandoVoz ? "Ouvindo sua voz..." : "Digite uma pergunta para a Rubi..."}
            value={inputTexto}
            onChange={(e) => setInputTexto(e.target.value)}
            style={{
              color: '#ffffff',
              WebkitTextFillColor: '#ffffff',
              caretColor: '#ffffff'
            }}
            className="flex-1 rubi-input-desktop bg-slate-800 border border-slate-700 rounded-2xl px-4 py-3 text-xs text-white !text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={!inputTexto.trim() || pensando}
            className="p-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/25 disabled:opacity-50 transition"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
      </div>

      {loja && (
        <ModalFeedbackIA
          isOpen={modalFeedback.aberto}
          onClose={() =>
            setModalFeedback({ aberto: false, tipoSugerido: null, mensagemInicial: '' })
          }
          origem="chat_rubi"
          tipoSugerido={modalFeedback.tipoSugerido}
          mensagemInicial={modalFeedback.mensagemInicial}
        />
      )}
    </div>
  );
};
