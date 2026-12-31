import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { caixaService, EVENTO_CAIXA_STATUS_ALTERADO } from '../services/caixaService';
import { logger } from '../services/loggerService';
import { SessaoCaixa } from '../types';

export interface StatusCaixaAtivoResult {
  temCaixaAberto: boolean;
  sessaoAtiva: SessaoCaixa | null;
  horasAberto: number;
  alertaCaixaProlongado: boolean;
  carregando: boolean;
  recarregar: () => Promise<void>;
}

const LIMITE_HORAS_CAIXA_PROLONGADO = 20;
let contadorCanalCaixa = 0;

export function useStatusCaixaAtivo(): StatusCaixaAtivoResult {
  const { loja, usuario } = useAuth();
  const [sessaoAtiva, setSessaoAtiva] = useState<SessaoCaixa | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [agoraMs, setAgoraMs] = useState<number>(() => Date.now());
  const carregandoInicialRef = useRef<boolean>(true);

  const lojaId = loja?.id || null;
  const usuarioId = usuario?.id || null;

  const recarregar = useCallback(async () => {
    if (!lojaId || !usuarioId) {
      setSessaoAtiva(null);
      setCarregando(false);
      carregandoInicialRef.current = false;
      return;
    }

    try {
      const sessao = await caixaService.obterQualquerSessaoAtiva(lojaId);
      setSessaoAtiva(sessao && sessao.status === 'ABERTO' ? sessao : null);
      setAgoraMs(Date.now());
    } catch (err) {
      logger.warn('useStatusCaixaAtivo', 'verificar_status_caixa_ativo', err instanceof Error ? err.message : String(err), { loja_id: lojaId });
    } finally {
      setCarregando(false);
      carregandoInicialRef.current = false;
    }
  }, [lojaId, usuarioId]);

  useEffect(() => {
    carregandoInicialRef.current = true;
    if (!lojaId || !usuarioId) {
      setSessaoAtiva(null);
      setCarregando(false);
      carregandoInicialRef.current = false;
      return;
    }

    void recarregar();

    contadorCanalCaixa += 1;
    const sufixoUnico =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${contadorCanalCaixa}`;
    const channelName = `status-caixa-ativo-${lojaId}-${sufixoUnico}`;

    const canal = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sessoes_caixa',
          filter: `loja_id=eq.${lojaId}`
        },
        () => {
          void recarregar();
        }
      )
      .subscribe();

    const handleEventoLocal = () => {
      void recarregar();
    };
    window.addEventListener(EVENTO_CAIXA_STATUS_ALTERADO, handleEventoLocal);

    // Atualiza o relógio local a cada 60s para o contador de 20h sem consultas extras ao banco
    const intervaloTimer = window.setInterval(() => {
      setAgoraMs(Date.now());
    }, 60000);

    return () => {
      window.clearInterval(intervaloTimer);
      window.removeEventListener(EVENTO_CAIXA_STATUS_ALTERADO, handleEventoLocal);
      void supabase.removeChannel(canal);
    };
  }, [lojaId, usuarioId, recarregar]);

  const temCaixaAberto = Boolean(sessaoAtiva && sessaoAtiva.status === 'ABERTO');
  const abertoMs = sessaoAtiva?.aberto_em ? new Date(sessaoAtiva.aberto_em).getTime() : 0;
  const horasAberto =
    temCaixaAberto && Number.isFinite(abertoMs) && abertoMs > 0
      ? Math.max(0, (agoraMs - abertoMs) / 3600000)
      : 0;
  const alertaCaixaProlongado = temCaixaAberto && horasAberto >= LIMITE_HORAS_CAIXA_PROLONGADO;

  return {
    temCaixaAberto,
    sessaoAtiva,
    horasAberto,
    alertaCaixaProlongado,
    carregando,
    recarregar
  };
}
