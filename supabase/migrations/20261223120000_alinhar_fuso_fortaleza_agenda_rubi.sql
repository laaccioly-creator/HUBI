-- =============================================================================
-- Migration: 20261223120000_alinhar_fuso_fortaleza_agenda_rubi.sql
-- Objetivo:
--   1. Alinhar o fuso horário de public.obter_horarios_ocupados_profissional
--      para 'America/Fortaleza' (mesmo fuso usado na listagem e confirmação da
--      Rubi IA no Catálogo Online).
--   2. Manter checagem unificada de agendamentos ativos, pré-reservas não
--      expiradas (status_agendamento = 'pre_agendado' AND expira_em > NOW()),
--      alocações de equipe e bloqueios ativos em profissional_bloqueios_agenda.
-- =============================================================================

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
    (ae.data_hora_inicio AT TIME ZONE 'America/Fortaleza')::TIME AS hora_inicio,
    (ae.data_hora_fim AT TIME ZONE 'America/Fortaleza')::TIME AS hora_fim
  FROM public.agendamento_alocacoes_equipe ae
  JOIN public.agendamentos_servicos a ON a.id = ae.agendamento_id
  WHERE ae.loja_id = p_loja_id
    AND ae.profissional_id = p_profissional_id
    AND ae.status_alocacao = 'alocado'
    AND (
      a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
      OR (a.status_agendamento = 'pre_agendado' AND a.expira_em > NOW())
    )
    AND COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Fortaleza')::DATE) = p_data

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
