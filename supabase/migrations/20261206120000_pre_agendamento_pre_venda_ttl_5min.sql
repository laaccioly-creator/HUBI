-- =============================================================================
-- MIGRAÇÃO: Pré-Marcação de Agenda (pre_agendado) e Pré-Venda (pre_venda) com TTL 5 min
-- Projeto: HUBI (Omnichannel WhatsApp + PDV + Catálogo Online)
-- =============================================================================

-- 1. Colunas relacionais e índice parcial em public.agendamentos_servicos
ALTER TABLE public.agendamentos_servicos
  ADD COLUMN IF NOT EXISTS expira_em TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_sessao_id UUID NULL REFERENCES public.whatsapp_sessoes(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'agendamentos_servicos'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status_agendamento%'
  LOOP
    EXECUTE format('ALTER TABLE public.agendamentos_servicos DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;

  ALTER TABLE public.agendamentos_servicos
    ADD CONSTRAINT chk_agendamentos_servicos_status_agendamento
    CHECK (status_agendamento IN (
      'pre_agendado',
      'agendado',
      'aguardando_alocacao_gerencia',
      'confirmado',
      'em_atendimento',
      'concluido',
      'cancelado',
      'nao_compareceu'
    ));
END $$;

CREATE INDEX IF NOT EXISTS idx_agendamentos_pre_agendado_expira
  ON public.agendamentos_servicos(loja_id, data_agendamento, expira_em)
  WHERE status_agendamento = 'pre_agendado';

-- 2. Colunas relacionais e índice parcial em public.pedidos
ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS expira_em TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_sessao_id UUID NULL REFERENCES public.whatsapp_sessoes(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'pedidos'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ~* '\mstatus\M'
      AND pg_get_constraintdef(c.oid) NOT ILIKE '%status_pagamento%'
  LOOP
    EXECUTE format('ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;

  ALTER TABLE public.pedidos
    ADD CONSTRAINT pedidos_status_check
    CHECK (status IN (
      'pre_venda',
      'orcamento',
      'pendente',
      'confirmado',
      'em_separacao',
      'em_producao',
      'em_expedicao',
      'envio_pendente',
      'aguardando_envio',
      'saiu_para_entrega',
      'enviado',
      'pronto_para_retirar',
      'entregue',
      'concluido',
      'vencido',
      'cancelado'
    ));
END $$;

CREATE INDEX IF NOT EXISTS idx_pedidos_pre_venda_expira
  ON public.pedidos(loja_id, expira_em)
  WHERE status = 'pre_venda';

-- 3. Atualizar RPC obter_horarios_ocupados_profissional considerando pré-agendamentos vigentes (expira_em > NOW())
CREATE OR REPLACE FUNCTION public.obter_horarios_ocupados_profissional(
  p_loja_id UUID,
  p_profissional_id UUID,
  p_data DATE
)
RETURNS TABLE (
  hora_inicio TIME,
  hora_fim TIME
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.hora_inicio,
    a.hora_fim
  FROM public.agendamentos_servicos a
  WHERE a.loja_id = p_loja_id
    AND a.profissional_id = p_profissional_id
    AND a.data_agendamento = p_data
    AND (
      a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
      OR (a.status_agendamento = 'pre_agendado' AND a.expira_em > NOW())
    )
    AND (
      COALESCE(a.modo_atendimento, 'individual') = 'individual'
      OR NOT EXISTS (
        SELECT 1
        FROM public.agendamento_alocacoes_equipe ae_chk
        WHERE ae_chk.agendamento_id = a.id
      )
    )

  UNION ALL

  SELECT
    (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::TIME AS hora_inicio,
    (ae.data_hora_fim AT TIME ZONE 'America/Sao_Paulo')::TIME AS hora_fim
  FROM public.agendamento_alocacoes_equipe ae
  JOIN public.agendamentos_servicos a ON a.id = ae.agendamento_id
  WHERE ae.loja_id = p_loja_id
    AND ae.profissional_id = p_profissional_id
    AND ae.status_alocacao = 'alocado'
    AND (
      a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
      OR (a.status_agendamento = 'pre_agendado' AND a.expira_em > NOW())
    )
    AND COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE) = p_data

  UNION ALL

  SELECT
    CASE
      WHEN b.dia_inteiro THEN TIME '00:00:00'
      ELSE COALESCE(b.hora_inicio, TIME '00:00:00')
    END AS hora_inicio,
    CASE
      WHEN b.dia_inteiro THEN TIME '23:59:59'
      ELSE COALESCE(b.hora_fim, TIME '23:59:59')
    END AS hora_fim
  FROM public.profissional_bloqueios_agenda b
  WHERE b.loja_id = p_loja_id
    AND b.usuario_id = p_profissional_id
    AND b.ativo = TRUE
    AND b.data_inicio <= p_data
    AND b.data_fim >= p_data

  ORDER BY hora_inicio ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE) TO anon, authenticated, service_role;

-- 4. RPC pública para consultar quantidades reservadas temporariamente em pré-vendas vigentes
CREATE OR REPLACE FUNCTION public.obter_estoque_reservado_pre_venda(
  p_loja_id UUID
)
RETURNS TABLE (
  produto_id UUID,
  quantidade_reservada NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ip.produto_id,
    COALESCE(SUM(ip.quantidade), 0)::NUMERIC AS quantidade_reservada
  FROM public.itens_pedido ip
  JOIN public.pedidos p ON p.id = ip.pedido_id
  WHERE p.loja_id = p_loja_id
    AND p.status = 'pre_venda'
    AND p.expira_em > NOW()
    AND ip.produto_id IS NOT NULL
  GROUP BY ip.produto_id;
END;
$$;

REVOKE ALL ON FUNCTION public.obter_estoque_reservado_pre_venda(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_estoque_reservado_pre_venda(UUID) TO anon, authenticated, service_role;
