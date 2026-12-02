-- =============================================================================
-- MIGRATION: 20261202230000_agenda_inteligente_multi_dias_combos.sql
-- Agenda Inteligente Multi-Dias de Combos de Serviço:
--   1. Colunas relacionais de antecedência em dias (produtos e itens_combo)
--   2. Parâmetros de limite diário de combo e gatilho WhatsApp em lojas
--   3. Flag combo_multi_dias em agendamentos_servicos
--   4. Data de execução e dias de antecedência em agendamento_alocacoes_equipe
--   5. Garantia de permissão pode_gerenciar_agenda_equipe para admin/gerente/owner
--   6. Atualização de RPCs públicas (ocupados, token público e agenda do cliente)
-- =============================================================================

-- 1. public.produtos: antecedência padrão (exclusiva de serviços)
ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS dias_antecedencia_padrao INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'produtos_dias_antecedencia_padrao_check'
  ) THEN
    ALTER TABLE public.produtos
      ADD CONSTRAINT produtos_dias_antecedencia_padrao_check CHECK (dias_antecedencia_padrao >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.produtos.dias_antecedencia_padrao
  IS 'Antecedência padrão em dias antes do evento principal (usado apenas quando tipo_item = servico; 0 = mesmo dia)';

-- 2. public.itens_combo: antecedência em dias herdada/ajustável por etapa de serviço
ALTER TABLE public.itens_combo
  ADD COLUMN IF NOT EXISTS dias_antecedencia INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'itens_combo_dias_antecedencia_check'
  ) THEN
    ALTER TABLE public.itens_combo
      ADD CONSTRAINT itens_combo_dias_antecedencia_check CHECK (dias_antecedencia >= 0);
  END IF;
END $$;

COMMENT ON COLUMN public.itens_combo.dias_antecedencia
  IS 'Dias de antecedência em relação à data principal do combo (herdado de produtos.dias_antecedencia_padrao)';

-- 3. public.lojas: limite automático diário e gatilho granular de WhatsApp
ALTER TABLE public.lojas
  ADD COLUMN IF NOT EXISTS limite_horas_combo_dia INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS wpp_auto_agenda_combo_confirmada BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'lojas_limite_horas_combo_dia_check'
  ) THEN
    ALTER TABLE public.lojas
      ADD CONSTRAINT lojas_limite_horas_combo_dia_check CHECK (limite_horas_combo_dia BETWEEN 1 AND 24);
  END IF;
END $$;

COMMENT ON COLUMN public.lojas.limite_horas_combo_dia
  IS 'Limite máximo automático de horas contínuas por dia para combos de serviço antes de acionar pré-agenda multi-dias';
COMMENT ON COLUMN public.lojas.wpp_auto_agenda_combo_confirmada
  IS 'Disparo WhatsApp automático ao fechar/confirmar a agenda multi-dias do combo para o cliente';

-- 4. public.agendamentos_servicos: indicador de cronograma multi-dias
ALTER TABLE public.agendamentos_servicos
  ADD COLUMN IF NOT EXISTS combo_multi_dias BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.agendamentos_servicos.combo_multi_dias
  IS 'Indica que o agendamento de combo possui etapas distribuídas em múltiplos dias';

-- 5. public.agendamento_alocacoes_equipe: data_execucao e dias_antecedencia
ALTER TABLE public.agendamento_alocacoes_equipe
  ADD COLUMN IF NOT EXISTS data_execucao DATE NULL,
  ADD COLUMN IF NOT EXISTS dias_antecedencia INTEGER NOT NULL DEFAULT 0;

UPDATE public.agendamento_alocacoes_equipe
SET data_execucao = (data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE
WHERE data_execucao IS NULL
  AND data_hora_inicio IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_agendamento_alocacoes_equipe_data_execucao
  ON public.agendamento_alocacoes_equipe(loja_id, profissional_id, data_execucao, status_alocacao);

COMMENT ON COLUMN public.agendamento_alocacoes_equipe.data_execucao
  IS 'Data calendário efetiva em que a etapa do combo será executada';
COMMENT ON COLUMN public.agendamento_alocacoes_equipe.dias_antecedencia
  IS 'Dias de antecedência desta etapa em relação à data principal do agendamento';

-- 6. public.usuarios_loja: garantir permissão ativa para Proprietário/Admin/Gerente
UPDATE public.usuarios_loja
SET pode_gerenciar_agenda_equipe = TRUE
WHERE perfil IN ('owner', 'admin', 'gerente')
  AND COALESCE(pode_gerenciar_agenda_equipe, FALSE) = FALSE;

-- 7. Atualizar obter_horarios_ocupados_profissional considerando data_execucao multi-dias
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
    AND a.status_agendamento NOT IN ('cancelado', 'nao_compareceu')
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

-- 8. Atualizar obter_agendamento_por_token_publico incluindo combo_multi_dias / modo_atendimento / requer_acao_gerencia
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
  modo_atendimento VARCHAR,
  requer_acao_gerencia BOOLEAN,
  combo_multi_dias BOOLEAN,
  eh_combo BOOLEAN,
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
    COALESCE(a.modo_atendimento, 'individual')::VARCHAR AS modo_atendimento,
    COALESCE(a.requer_acao_gerencia, FALSE)::BOOLEAN AS requer_acao_gerencia,
    COALESCE(a.combo_multi_dias, FALSE)::BOOLEAN AS combo_multi_dias,
    COALESCE(p.eh_combo, FALSE)::BOOLEAN AS eh_combo,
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

-- 9. RPC pública para listar etapas/alocações de um agendamento a partir do token de confirmação
DROP FUNCTION IF EXISTS public.obter_alocacoes_agendamento_publico(TEXT);

CREATE OR REPLACE FUNCTION public.obter_alocacoes_agendamento_publico(p_token TEXT)
RETURNS TABLE (
  alocacao_id UUID,
  agendamento_id UUID,
  etapa_id UUID,
  ordem INTEGER,
  nome_etapa VARCHAR,
  data_execucao DATE,
  dias_antecedencia INTEGER,
  data_hora_inicio TIMESTAMPTZ,
  data_hora_fim TIMESTAMPTZ,
  profissional_id UUID,
  profissional_nome VARCHAR,
  especialidade_cargo VARCHAR,
  status_alocacao VARCHAR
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
    ae.id::UUID AS alocacao_id,
    ae.agendamento_id::UUID,
    ae.etapa_id::UUID,
    COALESCE(et.ordem, 1)::INTEGER AS ordem,
    COALESCE(et.nome_etapa, 'Etapa do Pacote')::VARCHAR AS nome_etapa,
    COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE)::DATE AS data_execucao,
    COALESCE(ae.dias_antecedencia, 0)::INTEGER AS dias_antecedencia,
    ae.data_hora_inicio,
    ae.data_hora_fim,
    ae.profissional_id::UUID,
    COALESCE(NULLIF(TRIM(u.nome_completo), ''), 'Equipe a definir')::VARCHAR AS profissional_nome,
    u.especialidade_cargo::VARCHAR,
    ae.status_alocacao::VARCHAR
  FROM public.agendamentos_servicos a
  JOIN public.agendamento_alocacoes_equipe ae
    ON ae.agendamento_id = a.id
   AND ae.loja_id = a.loja_id
  LEFT JOIN public.servico_etapas_equipe et
    ON et.id = ae.etapa_id
   AND et.loja_id = ae.loja_id
  LEFT JOIN public.usuarios_loja u
    ON u.id = ae.profissional_id
   AND u.loja_id = ae.loja_id
  WHERE a.token_confirmacao = TRIM(p_token)::UUID
  ORDER BY
    COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE) ASC,
    ae.data_hora_inicio ASC,
    COALESCE(et.ordem, 999) ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.obter_alocacoes_agendamento_publico(TEXT) TO PUBLIC, anon, authenticated, service_role;

-- 10. RPCs do Catálogo Online para o cliente consultar sua Minha Agenda com isolamento estrito
DROP FUNCTION IF EXISTS public.obter_agendamentos_cliente_catalogo(UUID, UUID, TEXT);

CREATE OR REPLACE FUNCTION public.obter_agendamentos_cliente_catalogo(
  p_loja_id UUID,
  p_cliente_id UUID DEFAULT NULL,
  p_cliente_whatsapp TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  loja_id UUID,
  pedido_id UUID,
  produto_id UUID,
  produto_nome VARCHAR,
  eh_combo BOOLEAN,
  duracao_minutos INTEGER,
  profissional_id UUID,
  profissional_nome VARCHAR,
  modo_atendimento VARCHAR,
  requer_acao_gerencia BOOLEAN,
  combo_multi_dias BOOLEAN,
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
  confirmado_pelo_cliente_em TIMESTAMPTZ,
  observacoes TEXT,
  criado_em TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tel_digitos TEXT;
BEGIN
  IF p_loja_id IS NULL THEN
    RETURN;
  END IF;

  v_tel_digitos := REGEXP_REPLACE(COALESCE(p_cliente_whatsapp, ''), '\D', '', 'g');
  IF v_tel_digitos LIKE '55%' AND LENGTH(v_tel_digitos) >= 12 THEN
    v_tel_digitos := SUBSTRING(v_tel_digitos FROM 3);
  END IF;

  IF p_cliente_id IS NULL AND LENGTH(v_tel_digitos) < 8 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    a.id::UUID,
    a.loja_id::UUID,
    a.pedido_id::UUID,
    a.produto_id::UUID,
    COALESCE(p.nome, 'Serviço Agendado')::VARCHAR AS produto_nome,
    COALESCE(p.eh_combo, FALSE)::BOOLEAN AS eh_combo,
    COALESCE(p.duracao_estimada_minutos, 30)::INTEGER AS duracao_minutos,
    a.profissional_id::UUID,
    COALESCE(
      NULLIF(TRIM(u.nome_completo), ''),
      CASE WHEN COALESCE(a.modo_atendimento, 'individual') = 'equipe' THEN 'Equipe Especializada' ELSE 'Profissional' END
    )::VARCHAR AS profissional_nome,
    COALESCE(a.modo_atendimento, 'individual')::VARCHAR AS modo_atendimento,
    COALESCE(a.requer_acao_gerencia, FALSE)::BOOLEAN AS requer_acao_gerencia,
    COALESCE(a.combo_multi_dias, FALSE)::BOOLEAN AS combo_multi_dias,
    a.cliente_id::UUID,
    a.cliente_nome::VARCHAR,
    a.cliente_whatsapp::VARCHAR,
    a.data_agendamento::DATE,
    a.hora_inicio::TIME,
    a.hora_fim::TIME,
    a.data_hora_inicio::TIMESTAMPTZ,
    a.data_hora_fim::TIMESTAMPTZ,
    a.modalidade_local::VARCHAR,
    a.endereco_prestacao_snapshot::TEXT,
    a.status_agendamento::VARCHAR,
    a.token_confirmacao::UUID,
    a.confirmado_pelo_cliente_em::TIMESTAMPTZ,
    a.observacoes::TEXT,
    a.criado_em::TIMESTAMPTZ
  FROM public.agendamentos_servicos a
  LEFT JOIN public.produtos p ON p.id = a.produto_id AND p.loja_id = a.loja_id
  LEFT JOIN public.usuarios_loja u ON u.id = a.profissional_id AND u.loja_id = a.loja_id
  WHERE a.loja_id = p_loja_id
    AND (
      (p_cliente_id IS NOT NULL AND a.cliente_id = p_cliente_id)
      OR (
        LENGTH(v_tel_digitos) >= 8
        AND RIGHT(REGEXP_REPLACE(COALESCE(a.cliente_whatsapp, ''), '\D', '', 'g'), LENGTH(v_tel_digitos)) = v_tel_digitos
      )
    )
  ORDER BY a.data_agendamento DESC, a.hora_inicio ASC
  LIMIT 100;
END;
$$;

GRANT EXECUTE ON FUNCTION public.obter_agendamentos_cliente_catalogo(UUID, UUID, TEXT) TO PUBLIC, anon, authenticated, service_role;

DROP FUNCTION IF EXISTS public.obter_etapas_agendamentos_cliente_catalogo(UUID, UUID[]);

CREATE OR REPLACE FUNCTION public.obter_etapas_agendamentos_cliente_catalogo(
  p_loja_id UUID,
  p_agendamento_ids UUID[]
)
RETURNS TABLE (
  alocacao_id UUID,
  agendamento_id UUID,
  etapa_id UUID,
  ordem INTEGER,
  nome_etapa VARCHAR,
  data_execucao DATE,
  dias_antecedencia INTEGER,
  data_hora_inicio TIMESTAMPTZ,
  data_hora_fim TIMESTAMPTZ,
  profissional_id UUID,
  profissional_nome VARCHAR,
  especialidade_cargo VARCHAR,
  status_alocacao VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_loja_id IS NULL OR p_agendamento_ids IS NULL OR COALESCE(ARRAY_LENGTH(p_agendamento_ids, 1), 0) = 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    ae.id::UUID AS alocacao_id,
    ae.agendamento_id::UUID,
    ae.etapa_id::UUID,
    COALESCE(et.ordem, 1)::INTEGER AS ordem,
    COALESCE(et.nome_etapa, 'Etapa do Combo')::VARCHAR AS nome_etapa,
    COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE)::DATE AS data_execucao,
    COALESCE(ae.dias_antecedencia, 0)::INTEGER AS dias_antecedencia,
    ae.data_hora_inicio,
    ae.data_hora_fim,
    ae.profissional_id::UUID,
    COALESCE(NULLIF(TRIM(u.nome_completo), ''), 'Equipe a definir')::VARCHAR AS profissional_nome,
    u.especialidade_cargo::VARCHAR,
    ae.status_alocacao::VARCHAR
  FROM public.agendamento_alocacoes_equipe ae
  LEFT JOIN public.servico_etapas_equipe et
    ON et.id = ae.etapa_id
   AND et.loja_id = ae.loja_id
  LEFT JOIN public.usuarios_loja u
    ON u.id = ae.profissional_id
   AND u.loja_id = ae.loja_id
  WHERE ae.loja_id = p_loja_id
    AND ae.agendamento_id = ANY(p_agendamento_ids)
  ORDER BY
    ae.agendamento_id,
    COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo')::DATE) ASC,
    ae.data_hora_inicio ASC,
    COALESCE(et.ordem, 999) ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.obter_etapas_agendamentos_cliente_catalogo(UUID, UUID[]) TO PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
