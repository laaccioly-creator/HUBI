-- ============================================================================
-- Migration: Data do Evento + Antecedência Recomendada (Não-Engessada)
-- Desc: Adiciona `requer_data_evento` em `produtos` e `data_evento`/`hora_evento`
--       em `agendamentos_servicos` com atualização das RPCs públicas/catálogo.
--       Modelagem relacional pura (sem JSONB) e isolamento estrito multi-tenant.
-- ============================================================================

-- 1. Coluna configurável em produtos (apenas serviços/combos com agenda utilizam)
ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS requer_data_evento BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.produtos.requer_data_evento IS
  'Quando TRUE em serviço/combo agendável, exige Data do Evento na contratação e usa dias_antecedencia como orientação ideal (sem bloqueio rígido).';

-- 2. Colunas relacionais nativas em agendamentos_servicos
ALTER TABLE public.agendamentos_servicos
  ADD COLUMN IF NOT EXISTS data_evento DATE NULL,
  ADD COLUMN IF NOT EXISTS hora_evento TIME NULL;

COMMENT ON COLUMN public.agendamentos_servicos.data_evento IS
  'Data alvo do evento do cliente (ex.: casamento, formatura, festa), usada para orientar início e ancorar etapas do dia 0.';

COMMENT ON COLUMN public.agendamentos_servicos.hora_evento IS
  'Horário previsto ou desejado para o evento do cliente (opcional).';

CREATE INDEX IF NOT EXISTS idx_agendamentos_servicos_loja_data_evento
  ON public.agendamentos_servicos (loja_id, data_evento)
  WHERE data_evento IS NOT NULL;

-- 3. Atualizar RPC obter_agendamento_por_token_publico incluindo data_evento e hora_evento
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
  data_evento DATE,
  hora_evento TIME,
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
    a.data_evento,
    a.hora_evento,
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

-- 4. Atualizar RPC obter_agendamentos_cliente_catalogo incluindo data_evento e hora_evento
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
  data_evento DATE,
  hora_evento TIME,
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
    a.data_evento::DATE,
    a.hora_evento::TIME,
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
