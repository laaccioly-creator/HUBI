-- Migration: Trigger de Conclusão em Cascata de Agendamentos ao Concluir Pedido + Backfill Idempotente
-- Espelho exato de 20261203104000_trigger_cancelamento_cascata_agendamentos.sql
-- Dispara EXCLUSIVAMENTE quando NEW.status = 'concluido' (não dispara em 'entregue')
-- Isolamento multi-tenant via loja_id em todas as operações

CREATE OR REPLACE FUNCTION public.fn_concluir_agendamentos_ao_concluir_pedido()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agendamento_ids UUID[];
BEGIN
  IF NEW.status = 'concluido' AND OLD.status IS DISTINCT FROM 'concluido' THEN
    WITH agendamentos_atualizados AS (
      UPDATE public.agendamentos_servicos
      SET
        status_agendamento = 'concluido',
        requer_acao_gerencia = FALSE,
        atualizado_em = NOW()
      WHERE loja_id = NEW.loja_id
        AND pedido_id = NEW.id
        AND status_agendamento IN ('agendado', 'confirmado', 'em_atendimento')
      RETURNING id
    )
    SELECT ARRAY_AGG(id) INTO v_agendamento_ids
    FROM agendamentos_atualizados;

    IF v_agendamento_ids IS NOT NULL AND array_length(v_agendamento_ids, 1) > 0 THEN
      UPDATE public.agendamento_alocacoes_equipe
      SET status_alocacao = 'concluido'
      WHERE loja_id = NEW.loja_id
        AND agendamento_id = ANY(v_agendamento_ids)
        AND status_alocacao NOT IN ('concluido', 'cancelado');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_concluir_agendamentos_ao_concluir_pedido ON public.pedidos;

CREATE TRIGGER trg_concluir_agendamentos_ao_concluir_pedido
AFTER UPDATE OF status ON public.pedidos
FOR EACH ROW
WHEN (NEW.status = 'concluido' AND OLD.status IS DISTINCT FROM 'concluido')
EXECUTE FUNCTION public.fn_concluir_agendamentos_ao_concluir_pedido();

-- Backfill único (idempotente):
-- 1) Conclui primeiro as alocações de equipe vinculadas aos agendamentos em aberto cujos pedidos já estão concluídos
UPDATE public.agendamento_alocacoes_equipe AS ae
SET status_alocacao = 'concluido'
FROM public.agendamentos_servicos AS ag
INNER JOIN public.pedidos AS p
  ON p.id = ag.pedido_id
  AND p.loja_id = ag.loja_id
WHERE ae.agendamento_id = ag.id
  AND ae.loja_id = ag.loja_id
  AND p.status = 'concluido'
  AND ag.status_agendamento IN ('agendado', 'confirmado', 'em_atendimento')
  AND ae.status_alocacao NOT IN ('concluido', 'cancelado');

-- 2) Conclui os agendamentos em aberto cujos pedidos já estão concluídos
UPDATE public.agendamentos_servicos AS ag
SET
  status_agendamento = 'concluido',
  requer_acao_gerencia = FALSE,
  atualizado_em = NOW()
FROM public.pedidos AS p
WHERE ag.pedido_id = p.id
  AND ag.loja_id = p.loja_id
  AND p.status = 'concluido'
  AND ag.status_agendamento IN ('agendado', 'confirmado', 'em_atendimento');
