-- ==============================================================================
-- SISTEMA HUBI - RETENÇÃO DIFERENCIADA DE SISTEMA_LOGS & AGENDAMENTO PG_CRON
-- Versão: 20261231170600
-- ==============================================================================

-- 1. Atualiza função de expurgo para retenção por severidade:
--    - INFO e WARN: manter 30 dias
--    - ERROR e FATAL: manter 60 dias
CREATE OR REPLACE FUNCTION public.expurgar_sistema_logs_antigos()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_removidos INTEGER;
BEGIN
    DELETE FROM public.sistema_logs
    WHERE (nivel IN ('INFO', 'WARN') AND criado_em < NOW() - INTERVAL '30 days')
       OR (nivel IN ('ERROR', 'FATAL') AND criado_em < NOW() - INTERVAL '60 days');

    GET DIAGNOSTICS v_removidos = ROW_COUNT;
    RETURN v_removidos;
END;
$$;

REVOKE ALL ON FUNCTION public.expurgar_sistema_logs_antigos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expurgar_sistema_logs_antigos() TO service_role;

-- 2. Agendamento diário via pg_cron às 06:00 UTC (03:00 BRT), de forma segura e idempotente
DO $$
DECLARE
    v_job_id BIGINT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        SELECT jobid INTO v_job_id
          FROM cron.job
         WHERE jobname = 'hubi-expurgar-sistema-logs-diario'
         LIMIT 1;

        IF v_job_id IS NOT NULL THEN
            PERFORM cron.unschedule(v_job_id);
        END IF;

        PERFORM cron.schedule(
            'hubi-expurgar-sistema-logs-diario',
            '0 6 * * *',
            'SELECT public.expurgar_sistema_logs_antigos();'
        );
    END IF;
END $$;
