-- Migration: Trigger de Cancelamento em Cascata de Agendamentos ao Cancelar Pedido + Saneamento Retroativo
-- Isolamento multi-tenant via loja_id em todas as operações

CREATE OR REPLACE FUNCTION public.fn_cancelar_agendamentos_ao_cancelar_pedido()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado' THEN
    UPDATE public.agendamentos_servicos
    SET
      status_agendamento = 'cancelado',
      requer_acao_gerencia = FALSE,
      cancelado_em = COALESCE(cancelado_em, NOW()),
      motivo_cancelamento = COALESCE(NULLIF(TRIM(NEW.motivo_cancelamento), ''), 'Pedido cancelado no painel'),
      atualizado_em = NOW()
    WHERE loja_id = NEW.loja_id
      AND pedido_id = NEW.id
      AND status_agendamento NOT IN ('cancelado', 'concluido');

    UPDATE public.agendamento_alocacoes_equipe
    SET status_alocacao = 'cancelado'
    WHERE loja_id = NEW.loja_id
      AND status_alocacao <> 'cancelado'
      AND agendamento_id IN (
        SELECT id
        FROM public.agendamentos_servicos
        WHERE loja_id = NEW.loja_id
          AND pedido_id = NEW.id
      );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cancelar_agendamentos_ao_cancelar_pedido ON public.pedidos;

CREATE TRIGGER trg_cancelar_agendamentos_ao_cancelar_pedido
AFTER UPDATE OF status ON public.pedidos
FOR EACH ROW
WHEN (NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado')
EXECUTE FUNCTION public.fn_cancelar_agendamentos_ao_cancelar_pedido();

-- Saneamento retroativo para pedidos já cancelados com agendamentos ou alocações ainda ativos
UPDATE public.agendamentos_servicos AS ag
SET
  status_agendamento = 'cancelado',
  requer_acao_gerencia = FALSE,
  cancelado_em = COALESCE(ag.cancelado_em, NOW()),
  motivo_cancelamento = COALESCE(
    NULLIF(TRIM(ag.motivo_cancelamento), ''),
    NULLIF(TRIM(p.motivo_cancelamento), ''),
    'Pedido cancelado no painel'
  ),
  atualizado_em = NOW()
FROM public.pedidos AS p
WHERE ag.pedido_id = p.id
  AND ag.loja_id = p.loja_id
  AND p.status = 'cancelado'
  AND ag.status_agendamento NOT IN ('cancelado', 'concluido');

UPDATE public.agendamento_alocacoes_equipe AS ae
SET status_alocacao = 'cancelado'
FROM public.agendamentos_servicos AS ag
INNER JOIN public.pedidos AS p
  ON p.id = ag.pedido_id
  AND p.loja_id = ag.loja_id
WHERE ae.agendamento_id = ag.id
  AND ae.loja_id = ag.loja_id
  AND p.status = 'cancelado'
  AND ae.status_alocacao <> 'cancelado';
