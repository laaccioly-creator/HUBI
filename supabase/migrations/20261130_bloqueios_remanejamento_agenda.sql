-- =============================================================================
-- Migration: Férias, Bloqueios de Agenda, Remanejamento e Gatilho WhatsApp
-- Data: 2026-11-30
-- Descrição:
--   1. Cria tabela relacional public.profissional_bloqueios_agenda com RLS
--   2. Adiciona permissão pode_gerenciar_agenda_equipe em public.usuarios_loja
--   3. Adiciona gatilho wpp_auto_remanejamento_agenda em public.lojas
--   4. Atualiza RPC public.obter_horarios_ocupados_profissional para considerar bloqueios
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabela public.profissional_bloqueios_agenda
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profissional_bloqueios_agenda (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  usuario_id UUID NOT NULL REFERENCES public.usuarios_loja(id) ON DELETE CASCADE,
  motivo VARCHAR(30) NOT NULL CHECK (motivo IN ('ferias', 'atestado_doenca', 'folga_imprevista', 'desligamento', 'outro')),
  data_inicio DATE NOT NULL,
  data_fim DATE NOT NULL,
  dia_inteiro BOOLEAN NOT NULL DEFAULT TRUE,
  hora_inicio TIME NULL,
  hora_fim TIME NULL,
  observacoes TEXT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_por_usuario_id UUID NULL REFERENCES public.usuarios_loja(id) ON DELETE SET NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profissional_bloqueios_loja_usuario
  ON public.profissional_bloqueios_agenda (loja_id, usuario_id, ativo);

CREATE INDEX IF NOT EXISTS idx_profissional_bloqueios_datas
  ON public.profissional_bloqueios_agenda (data_inicio, data_fim);

ALTER TABLE public.profissional_bloqueios_agenda ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profissional_bloqueios_agenda'
      AND policyname = 'profissional_bloqueios_agenda_select_loja'
  ) THEN
    CREATE POLICY profissional_bloqueios_agenda_select_loja
      ON public.profissional_bloqueios_agenda
      FOR SELECT
      TO authenticated
      USING (public.usuario_pertence_loja(loja_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profissional_bloqueios_agenda'
      AND policyname = 'profissional_bloqueios_agenda_insert_loja'
  ) THEN
    CREATE POLICY profissional_bloqueios_agenda_insert_loja
      ON public.profissional_bloqueios_agenda
      FOR INSERT
      TO authenticated
      WITH CHECK (public.usuario_pertence_loja(loja_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profissional_bloqueios_agenda'
      AND policyname = 'profissional_bloqueios_agenda_update_loja'
  ) THEN
    CREATE POLICY profissional_bloqueios_agenda_update_loja
      ON public.profissional_bloqueios_agenda
      FOR UPDATE
      TO authenticated
      USING (public.usuario_pertence_loja(loja_id))
      WITH CHECK (public.usuario_pertence_loja(loja_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profissional_bloqueios_agenda'
      AND policyname = 'profissional_bloqueios_agenda_delete_loja'
  ) THEN
    CREATE POLICY profissional_bloqueios_agenda_delete_loja
      ON public.profissional_bloqueios_agenda
      FOR DELETE
      TO authenticated
      USING (public.usuario_pertence_loja(loja_id));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profissional_bloqueios_agenda'
      AND policyname = 'profissional_bloqueios_agenda_select_publico'
  ) THEN
    CREATE POLICY profissional_bloqueios_agenda_select_publico
      ON public.profissional_bloqueios_agenda
      FOR SELECT
      TO anon, authenticated
      USING (ativo = TRUE);
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2. Permissão granular em public.usuarios_loja
-- -----------------------------------------------------------------------------
ALTER TABLE public.usuarios_loja
  ADD COLUMN IF NOT EXISTS pode_gerenciar_agenda_equipe BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE public.usuarios_loja
SET pode_gerenciar_agenda_equipe = TRUE
WHERE perfil IN ('owner', 'admin', 'gerente')
  AND COALESCE(pode_gerenciar_agenda_equipe, FALSE) = FALSE;

-- -----------------------------------------------------------------------------
-- 3. Gatilho de remanejamento de agenda em public.lojas
-- -----------------------------------------------------------------------------
ALTER TABLE public.lojas
  ADD COLUMN IF NOT EXISTS wpp_auto_remanejamento_agenda BOOLEAN NOT NULL DEFAULT TRUE;

-- -----------------------------------------------------------------------------
-- 4. Atualização da RPC public.obter_horarios_ocupados_profissional
-- -----------------------------------------------------------------------------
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
    AND a.status_agendamento NOT IN ('cancelado', 'nao_compareceu')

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

COMMENT ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE)
  IS 'Consulta horários ocupados e bloqueios/férias ativos de um profissional em uma data sem vazar PII';

REVOKE ALL ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE) TO anon, authenticated, service_role;
