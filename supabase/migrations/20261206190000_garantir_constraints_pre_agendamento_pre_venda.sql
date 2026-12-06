-- Migration idempotente: garante colunas expira_em / whatsapp_sessao_id
-- e constraints CHECK aceitando 'pre_venda' (pedidos) e 'pre_agendado' (agendamentos_servicos).

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS expira_em TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_sessao_id UUID NULL;

ALTER TABLE public.agendamentos_servicos
  ADD COLUMN IF NOT EXISTS expira_em TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_sessao_id UUID NULL;

DO $$
DECLARE
  v_con TEXT;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.pedidos'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
      AND pg_get_constraintdef(oid) NOT ILIKE '%status_pagamento%'
  LOOP
    EXECUTE format('ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS %I', v_con);
  END LOOP;

  ALTER TABLE public.pedidos
    ADD CONSTRAINT pedidos_status_check
    CHECK (
      status IN (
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
      )
    );
END $$;

DO $$
DECLARE
  v_con TEXT;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.agendamentos_servicos'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status_agendamento%'
  LOOP
    EXECUTE format('ALTER TABLE public.agendamentos_servicos DROP CONSTRAINT IF EXISTS %I', v_con);
  END LOOP;

  ALTER TABLE public.agendamentos_servicos
    ADD CONSTRAINT chk_agendamentos_servicos_status_agendamento
    CHECK (
      status_agendamento IN (
        'pre_agendado',
        'agendado',
        'aguardando_alocacao_gerencia',
        'confirmado',
        'em_atendimento',
        'concluido',
        'cancelado',
        'nao_compareceu'
      )
    );
END $$;
