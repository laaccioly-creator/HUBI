-- =============================================================================
-- MIGRATION: 20261201_agendamento_equipe_etapas_escalonamento.sql
-- Módulo de Agendamento de Serviços em Equipe (Simultâneas e Sequenciais),
-- Alocação Automática pelo Sistema e Escalonamento Gerencial / Owner
-- Diretrizes: 100% Relacional (Zero JSONB operacional), RLS Multi-Tenant, pt-BR
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Evolução da Tabela public.produtos
-- -----------------------------------------------------------------------------
ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS modo_atendimento VARCHAR(20) NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS permite_escalonamento_gerencia BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_produtos_modo_atendimento'
  ) THEN
    ALTER TABLE public.produtos
      ADD CONSTRAINT chk_produtos_modo_atendimento
      CHECK (modo_atendimento IN ('individual', 'equipe'));
  END IF;
END $$;

COMMENT ON COLUMN public.produtos.modo_atendimento IS 'Define se o serviço é executado por 1 profissional (individual) ou roteiro multi-profissional (equipe)';
COMMENT ON COLUMN public.produtos.permite_escalonamento_gerencia IS 'Permite registrar agendamento como aguardando_alocacao_gerencia quando a equipe estiver incompleta no horário desejado';

-- -----------------------------------------------------------------------------
-- 2. Nova Tabela public.servico_etapas_equipe (Roteiro do Pacote/Serviço)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.servico_etapas_equipe (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL DEFAULT 1,
  nome_etapa VARCHAR(120) NOT NULL,
  offset_minutos INTEGER NOT NULL DEFAULT 0 CHECK (offset_minutos >= 0),
  duracao_minutos INTEGER NOT NULL DEFAULT 60 CHECK (duracao_minutos > 0),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.servico_etapas_equipe IS 'Roteiro relacional de etapas simultâneas ou sequenciais de serviços prestados em equipe';
COMMENT ON COLUMN public.servico_etapas_equipe.offset_minutos IS 'Deslocamento em minutos a partir do início do serviço; offsets iguais indicam etapas simultâneas';

CREATE INDEX IF NOT EXISTS idx_servico_etapas_equipe_busca
  ON public.servico_etapas_equipe(loja_id, produto_id, ativo, ordem);

-- -----------------------------------------------------------------------------
-- 3. Nova Tabela public.servico_etapa_profissionais (Habilitados por Etapa)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.servico_etapa_profissionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  etapa_id UUID NOT NULL REFERENCES public.servico_etapas_equipe(id) ON DELETE CASCADE,
  usuario_id UUID NOT NULL REFERENCES public.usuarios_loja(id) ON DELETE CASCADE,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_servico_etapa_profissionais UNIQUE (loja_id, etapa_id, usuario_id)
);

COMMENT ON TABLE public.servico_etapa_profissionais IS 'Colaboradores habilitados para executar cada etapa específica de um serviço em equipe';

CREATE INDEX IF NOT EXISTS idx_servico_etapa_profissionais_etapa
  ON public.servico_etapa_profissionais(loja_id, etapa_id, ativo);

CREATE INDEX IF NOT EXISTS idx_servico_etapa_profissionais_usuario
  ON public.servico_etapa_profissionais(loja_id, usuario_id, ativo);

-- -----------------------------------------------------------------------------
-- 4. Evolução da Tabela public.agendamentos_servicos
-- -----------------------------------------------------------------------------
ALTER TABLE public.agendamentos_servicos
  ALTER COLUMN profissional_id DROP NOT NULL;

ALTER TABLE public.agendamentos_servicos
  ADD COLUMN IF NOT EXISTS modo_atendimento VARCHAR(20) NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS requer_acao_gerencia BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS motivo_escalonamento TEXT NULL,
  ADD COLUMN IF NOT EXISTS resolvido_por_usuario_id UUID NULL REFERENCES public.usuarios_loja(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolvido_em TIMESTAMPTZ NULL;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  -- Remove qualquer constraint CHECK antiga sobre status_agendamento antes de recriar com o novo status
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
      'agendado',
      'aguardando_alocacao_gerencia',
      'confirmado',
      'em_atendimento',
      'concluido',
      'cancelado',
      'nao_compareceu'
    ));

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_agendamentos_modo_atendimento'
  ) THEN
    ALTER TABLE public.agendamentos_servicos
      ADD CONSTRAINT chk_agendamentos_modo_atendimento
      CHECK (modo_atendimento IN ('individual', 'equipe'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_agendamentos_escalonamento_gerencia
  ON public.agendamentos_servicos(loja_id, status_agendamento, data_agendamento)
  WHERE requer_acao_gerencia = TRUE OR status_agendamento = 'aguardando_alocacao_gerencia';

-- -----------------------------------------------------------------------------
-- 5. Nova Tabela public.agendamento_alocacoes_equipe
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agendamento_alocacoes_equipe (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  agendamento_id UUID NOT NULL REFERENCES public.agendamentos_servicos(id) ON DELETE CASCADE,
  etapa_id UUID NOT NULL REFERENCES public.servico_etapas_equipe(id) ON DELETE RESTRICT,
  profissional_id UUID NULL REFERENCES public.usuarios_loja(id) ON DELETE RESTRICT,
  data_hora_inicio TIMESTAMPTZ NOT NULL,
  data_hora_fim TIMESTAMPTZ NOT NULL,
  status_alocacao VARCHAR(25) NOT NULL DEFAULT 'alocado' CHECK (status_alocacao IN ('alocado', 'pendente_gerencia', 'concluido', 'cancelado')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.agendamento_alocacoes_equipe IS 'Reserva individual de cada profissional por etapa nos atendimentos em equipe';

CREATE INDEX IF NOT EXISTS idx_agendamento_alocacoes_equipe_agendamento
  ON public.agendamento_alocacoes_equipe(loja_id, agendamento_id);

CREATE INDEX IF NOT EXISTS idx_agendamento_alocacoes_equipe_profissional
  ON public.agendamento_alocacoes_equipe(loja_id, profissional_id, status_alocacao, data_hora_inicio);

-- -----------------------------------------------------------------------------
-- 6. Segurança RLS (Multi-Tenant por loja_id + SELECT público seguro em etapas)
-- -----------------------------------------------------------------------------

-- 6.1. public.servico_etapas_equipe
ALTER TABLE public.servico_etapas_equipe ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "servico_etapas_equipe_loja_select_policy" ON public.servico_etapas_equipe;
CREATE POLICY "servico_etapas_equipe_loja_select_policy" ON public.servico_etapas_equipe
  FOR SELECT
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapas_equipe_loja_insert_policy" ON public.servico_etapas_equipe;
CREATE POLICY "servico_etapas_equipe_loja_insert_policy" ON public.servico_etapas_equipe
  FOR INSERT
  TO authenticated
  WITH CHECK (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapas_equipe_loja_update_policy" ON public.servico_etapas_equipe;
CREATE POLICY "servico_etapas_equipe_loja_update_policy" ON public.servico_etapas_equipe
  FOR UPDATE
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id))
  WITH CHECK (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapas_equipe_loja_delete_policy" ON public.servico_etapas_equipe;
CREATE POLICY "servico_etapas_equipe_loja_delete_policy" ON public.servico_etapas_equipe
  FOR DELETE
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapas_equipe_public_select_policy" ON public.servico_etapas_equipe;
CREATE POLICY "servico_etapas_equipe_public_select_policy" ON public.servico_etapas_equipe
  FOR SELECT
  TO anon, authenticated
  USING (ativo = TRUE);

-- 6.2. public.servico_etapa_profissionais
ALTER TABLE public.servico_etapa_profissionais ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_select_policy" ON public.servico_etapa_profissionais;
CREATE POLICY "servico_etapa_profissionais_loja_select_policy" ON public.servico_etapa_profissionais
  FOR SELECT
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_insert_policy" ON public.servico_etapa_profissionais;
CREATE POLICY "servico_etapa_profissionais_loja_insert_policy" ON public.servico_etapa_profissionais
  FOR INSERT
  TO authenticated
  WITH CHECK (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_update_policy" ON public.servico_etapa_profissionais;
CREATE POLICY "servico_etapa_profissionais_loja_update_policy" ON public.servico_etapa_profissionais
  FOR UPDATE
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id))
  WITH CHECK (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_delete_policy" ON public.servico_etapa_profissionais;
CREATE POLICY "servico_etapa_profissionais_loja_delete_policy" ON public.servico_etapa_profissionais
  FOR DELETE
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "servico_etapa_profissionais_public_select_policy" ON public.servico_etapa_profissionais;
CREATE POLICY "servico_etapa_profissionais_public_select_policy" ON public.servico_etapa_profissionais
  FOR SELECT
  TO anon, authenticated
  USING (ativo = TRUE);

-- 6.3. public.agendamento_alocacoes_equipe
ALTER TABLE public.agendamento_alocacoes_equipe ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_select_policy" ON public.agendamento_alocacoes_equipe;
CREATE POLICY "agendamento_alocacoes_equipe_loja_select_policy" ON public.agendamento_alocacoes_equipe
  FOR SELECT
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_insert_policy" ON public.agendamento_alocacoes_equipe;
CREATE POLICY "agendamento_alocacoes_equipe_loja_insert_policy" ON public.agendamento_alocacoes_equipe
  FOR INSERT
  TO authenticated
  WITH CHECK (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_update_policy" ON public.agendamento_alocacoes_equipe;
CREATE POLICY "agendamento_alocacoes_equipe_loja_update_policy" ON public.agendamento_alocacoes_equipe
  FOR UPDATE
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id))
  WITH CHECK (public.usuario_pertence_loja(loja_id));

DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_delete_policy" ON public.agendamento_alocacoes_equipe;
CREATE POLICY "agendamento_alocacoes_equipe_loja_delete_policy" ON public.agendamento_alocacoes_equipe
  FOR DELETE
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

-- Permite inserção pelo Catálogo Online sem liberar SELECT público (proteção contra vazamento de PII)
DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_public_insert_policy" ON public.agendamento_alocacoes_equipe;
CREATE POLICY "agendamento_alocacoes_equipe_public_insert_policy" ON public.agendamento_alocacoes_equipe
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    loja_id IS NOT NULL
    AND agendamento_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.agendamentos_servicos ag
      WHERE ag.id = agendamento_alocacoes_equipe.agendamento_id
        AND ag.loja_id = agendamento_alocacoes_equipe.loja_id
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Atualização das RPCs Security Definer
-- -----------------------------------------------------------------------------

-- 7.1. Obter horários ocupados (agendamentos individuais + alocações de equipe + bloqueios)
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
  -- Agendamentos individuais (ou equipe sem detalhamento na tabela de alocações)
  SELECT
    a.hora_inicio,
    a.hora_fim
  FROM public.agendamentos_servicos a
  WHERE a.loja_id = p_loja_id
    AND a.profissional_id = p_profissional_id
    AND a.data_agendamento = p_data
    AND a.status_agendamento NOT IN ('cancelado', 'nao_compareceu')
    AND (
      COALESCE(a.modo_atendimento, 'individual') = 'individual'
      OR NOT EXISTS (
        SELECT 1
        FROM public.agendamento_alocacoes_equipe ae_chk
        WHERE ae_chk.agendamento_id = a.id
      )
    )

  UNION ALL

  -- Alocações individuais por etapa de serviços em equipe
  SELECT
    (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::TIME AS hora_inicio,
    (ae.data_hora_fim AT TIME ZONE 'America/Sao_Paulo')::TIME AS hora_fim
  FROM public.agendamento_alocacoes_equipe ae
  JOIN public.agendamentos_servicos a ON a.id = ae.agendamento_id
  WHERE ae.loja_id = p_loja_id
    AND ae.profissional_id = p_profissional_id
    AND ae.status_alocacao = 'alocado'
    AND a.status_agendamento NOT IN ('cancelado', 'nao_compareceu')
    AND (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE = p_data

  UNION ALL

  -- Bloqueios e férias ativos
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
  IS 'Consulta horários ocupados (individual, alocações de equipe e bloqueios/férias) sem vazar PII';

REVOKE ALL ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_horarios_ocupados_profissional(UUID, UUID, DATE) TO anon, authenticated, service_role;

-- 7.2. Atualizar fallback de nome na consulta pública por token para suportar equipe sem profissional líder
DROP FUNCTION IF EXISTS public.obter_agendamento_por_token_publico(TEXT);

CREATE OR REPLACE FUNCTION public.obter_agendamento_por_token_publico(p_token TEXT)
RETURNS TABLE (
  id UUID,
  loja_id UUID,
  loja_nome VARCHAR,
  loja_whatsapp VARCHAR,
  loja_slug VARCHAR,
  loja_logo TEXT,
  cor_primaria VARCHAR,
  endereco_completo TEXT,
  pedido_id UUID,
  produto_id UUID,
  produto_nome VARCHAR,
  servico_nome VARCHAR,
  duracao_minutos INTEGER,
  duracao_estimada_minutos INTEGER,
  preco_venda_varejo NUMERIC,
  profissional_id UUID,
  profissional_nome VARCHAR,
  especialidade_cargo VARCHAR,
  cliente_id UUID,
  cliente_nome VARCHAR,
  cliente_whatsapp VARCHAR,
  data_agendamento DATE,
  hora_inicio TIME,
  hora_fim TIME,
  data_hora_inicio TIMESTAMPTZ,
  data_hora_fim TIMESTAMPTZ,
  modalidade_local VARCHAR,
  endereco_prestacao_snapshot TEXT,
  status_agendamento VARCHAR,
  token_confirmacao UUID,
  lembrete_enviado BOOLEAN,
  confirmado_pelo_cliente_em TIMESTAMPTZ,
  cancelado_em TIMESTAMPTZ,
  motivo_cancelamento TEXT,
  qtd_remarcacoes INTEGER,
  limite_remarcacoes_cliente INTEGER,
  antecedencia_minima_remarcacao_horas INTEGER,
  data_hora_anterior TIMESTAMPTZ,
  remarcado_em TIMESTAMPTZ,
  observacoes TEXT,
  criado_em TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_token IS NULL OR TRIM(p_token) = '' THEN
    RETURN;
  END IF;

  BEGIN
    PERFORM TRIM(p_token)::UUID;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN;
  END;

  RETURN QUERY
  SELECT
    a.id,
    a.loja_id,
    l.nome_fantasia::VARCHAR AS loja_nome,
    l.whatsapp::VARCHAR AS loja_whatsapp,
    l.slug_catalogo::VARCHAR AS loja_slug,
    l.url_logo::TEXT AS loja_logo,
    l.cor_primaria::VARCHAR AS cor_primaria,
    NULLIF(
      CONCAT_WS(
        ', ',
        NULLIF(TRIM(l.endereco_logradouro), ''),
        NULLIF(TRIM(l.endereco_numero), ''),
        NULLIF(TRIM(l.endereco_bairro), ''),
        NULLIF(TRIM(l.endereco_cidade), ''),
        NULLIF(TRIM(l.endereco_estado), '')
      ),
      ''
    )::TEXT AS endereco_completo,
    a.pedido_id,
    a.produto_id,
    COALESCE(p.nome, 'Serviço Agendado')::VARCHAR AS produto_nome,
    COALESCE(p.nome, 'Serviço Agendado')::VARCHAR AS servico_nome,
    COALESCE(sp.duracao_customizada_minutos, p.duracao_estimada_minutos, 30)::INTEGER AS duracao_minutos,
    COALESCE(sp.duracao_customizada_minutos, p.duracao_estimada_minutos, 30)::INTEGER AS duracao_estimada_minutos,
    COALESCE(p.preco_venda_varejo, 0)::NUMERIC AS preco_venda_varejo,
    a.profissional_id,
    COALESCE(
      NULLIF(TRIM(u.nome_completo), ''),
      CASE WHEN COALESCE(a.modo_atendimento, 'individual') = 'equipe' THEN 'Equipe Especializada' ELSE 'Profissional' END
    )::VARCHAR AS profissional_nome,
    u.especialidade_cargo::VARCHAR,
    a.cliente_id,
    a.cliente_nome,
    a.cliente_whatsapp,
    a.data_agendamento,
    a.hora_inicio,
    a.hora_fim,
    a.data_hora_inicio,
    a.data_hora_fim,
    a.modalidade_local::VARCHAR,
    a.endereco_prestacao_snapshot,
    a.status_agendamento::VARCHAR,
    a.token_confirmacao,
    a.lembrete_enviado,
    a.confirmado_pelo_cliente_em,
    a.cancelado_em,
    a.motivo_cancelamento,
    a.qtd_remarcacoes,
    l.limite_remarcacoes_cliente,
    l.antecedencia_minima_remarcacao_horas,
    a.data_hora_anterior,
    a.remarcado_em,
    a.observacoes,
    a.criado_em
  FROM public.agendamentos_servicos a
  JOIN public.lojas l ON l.id = a.loja_id
  LEFT JOIN public.produtos p ON p.id = a.produto_id
  LEFT JOIN public.usuarios_loja u ON u.id = a.profissional_id
  LEFT JOIN public.servico_profissionais sp
    ON sp.loja_id = a.loja_id
   AND sp.produto_id = a.produto_id
   AND sp.usuario_id = a.profissional_id
   AND sp.ativo = TRUE
  WHERE a.token_confirmacao = TRIM(p_token)::UUID
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.obter_agendamento_por_token_publico(TEXT) TO PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
