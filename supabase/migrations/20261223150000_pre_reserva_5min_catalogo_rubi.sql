-- =============================================================================
-- Migration: 20261223150000_pre_reserva_5min_catalogo_rubi.sql
-- Objetivo:
--   Replicar no Catálogo Online (Rubi IA) o mesmo esquema de pré-reserva com
--   TTL de 5 minutos já adotado no bot do WhatsApp:
--   1. Coluna relacional tipada catalogo_sessao_id em agendamentos_servicos e pedidos
--   2. RPCs SECURITY DEFINER atômicas com pg_advisory_xact_lock (isoladas por loja_id
--      e catalogo_sessao_id, sem expor PII e sem colunas JSONB)
--   3. Promoção atômica de 'pre_agendado' -> 'agendado' ao confirmar (revalidando
--      se o slot ainda está livre caso o TTL de 5 min tenha expirado)
-- =============================================================================

-- 1. Colunas relacionais e índices parciais (sem JSONB)
ALTER TABLE public.agendamentos_servicos
  ADD COLUMN IF NOT EXISTS catalogo_sessao_id UUID NULL;

CREATE INDEX IF NOT EXISTS idx_agendamentos_pre_agendado_cat_sessao
  ON public.agendamentos_servicos(loja_id, catalogo_sessao_id, expira_em)
  WHERE status_agendamento = 'pre_agendado' AND catalogo_sessao_id IS NOT NULL;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS catalogo_sessao_id UUID NULL;

CREATE INDEX IF NOT EXISTS idx_pedidos_pre_venda_cat_sessao
  ON public.pedidos(loja_id, catalogo_sessao_id, expira_em)
  WHERE status = 'pre_venda' AND catalogo_sessao_id IS NOT NULL;

-- 2. RPC: Criar ou atualizar pré-reserva temporária de horário (TTL 5 minutos)
CREATE OR REPLACE FUNCTION public.rpc_pre_reservar_horario_catalogo(
  p_loja_id UUID,
  p_catalogo_sessao_id UUID,
  p_produto_id UUID,
  p_profissional_id UUID,
  p_data_agendamento DATE,
  p_hora_inicio TIME,
  p_hora_fim TIME,
  p_cliente_id UUID DEFAULT NULL,
  p_cliente_nome TEXT DEFAULT 'Cliente',
  p_cliente_whatsapp TEXT DEFAULT '',
  p_modalidade_local TEXT DEFAULT 'loja'
)
RETURNS TABLE (
  sucesso BOOLEAN,
  agendamento_id UUID,
  expira_em TIMESTAMPTZ,
  motivo TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lock_key BIGINT;
  v_expira_em TIMESTAMPTZ := NOW() + INTERVAL '5 minutes';
  v_data_hora_inicio TIMESTAMPTZ;
  v_data_hora_fim TIMESTAMPTZ;
  v_conflito_ag BOOLEAN := FALSE;
  v_conflito_eq BOOLEAN := FALSE;
  v_conflito_bloq BOOLEAN := FALSE;
  v_ag_existente_id UUID;
  v_modalidade VARCHAR(20);
  v_cliente_id_valido UUID := NULL;
BEGIN
  IF p_loja_id IS NULL OR p_catalogo_sessao_id IS NULL OR p_produto_id IS NULL
     OR p_profissional_id IS NULL OR p_data_agendamento IS NULL
     OR p_hora_inicio IS NULL OR p_hora_fim IS NULL OR p_hora_fim <= p_hora_inicio THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'parametros_invalidos'::TEXT;
    RETURN;
  END IF;

  -- Trava transacional por loja + profissional + data para impedir corrida entre chats
  v_lock_key := hashtextextended(
    p_loja_id::TEXT || '|' || p_profissional_id::TEXT || '|' || p_data_agendamento::TEXT,
    0
  );
  PERFORM pg_advisory_xact_lock(v_lock_key);

  -- Validar vínculo do serviço e profissional à loja
  IF NOT EXISTS (
    SELECT 1 FROM public.produtos pr
    WHERE pr.id = p_produto_id AND pr.loja_id = p_loja_id AND pr.ativo IS DISTINCT FROM FALSE
  ) THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'servico_invalido'::TEXT;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios_loja ul
    WHERE ul.id = p_profissional_id AND ul.loja_id = p_loja_id AND ul.ativo IS DISTINCT FROM FALSE
  ) THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'profissional_invalido'::TEXT;
    RETURN;
  END IF;

  IF p_cliente_id IS NOT NULL THEN
    SELECT c.id INTO v_cliente_id_valido
    FROM public.clientes c
    WHERE c.id = p_cliente_id AND c.loja_id = p_loja_id
    LIMIT 1;
  END IF;

  v_data_hora_inicio := (p_data_agendamento::TEXT || ' ' || p_hora_inicio::TEXT)::TIMESTAMP AT TIME ZONE 'America/Fortaleza';
  v_data_hora_fim := (p_data_agendamento::TEXT || ' ' || p_hora_fim::TEXT)::TIMESTAMP AT TIME ZONE 'America/Fortaleza';
  v_modalidade := CASE WHEN p_modalidade_local = 'externo' THEN 'externo' ELSE 'loja' END;

  -- Verificar conflito com bloqueios ativos do profissional
  SELECT EXISTS (
    SELECT 1
    FROM public.profissional_bloqueios_agenda b
    WHERE b.loja_id = p_loja_id
      AND b.usuario_id = p_profissional_id
      AND b.ativo = TRUE
      AND b.data_inicio <= p_data_agendamento
      AND b.data_fim >= p_data_agendamento
      AND (
        b.dia_inteiro = TRUE
        OR (
          p_hora_inicio < COALESCE(b.hora_fim, TIME '23:59:59')
          AND p_hora_fim > COALESCE(b.hora_inicio, TIME '00:00:00')
        )
      )
  ) INTO v_conflito_bloq;

  IF v_conflito_bloq THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'bloqueio_agenda'::TEXT;
    RETURN;
  END IF;

  -- Verificar conflito com agendamentos confirmados/ativos ou pré-reservas vigentes de OUTRA sessão
  SELECT EXISTS (
    SELECT 1
    FROM public.agendamentos_servicos a
    WHERE a.loja_id = p_loja_id
      AND a.profissional_id = p_profissional_id
      AND a.data_agendamento = p_data_agendamento
      AND (
        a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
        OR (
          a.status_agendamento = 'pre_agendado'
          AND a.expira_em > NOW()
          AND a.catalogo_sessao_id IS DISTINCT FROM p_catalogo_sessao_id
        )
      )
      AND (
        COALESCE(a.modo_atendimento, 'individual') = 'individual'
        OR NOT EXISTS (
          SELECT 1 FROM public.agendamento_alocacoes_equipe ae_chk
          WHERE ae_chk.agendamento_id = a.id
        )
      )
      AND p_hora_inicio < a.hora_fim
      AND p_hora_fim > a.hora_inicio
  ) INTO v_conflito_ag;

  IF v_conflito_ag THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'ocupado'::TEXT;
    RETURN;
  END IF;

  -- Verificar conflito com alocações de equipe (America/Fortaleza)
  SELECT EXISTS (
    SELECT 1
    FROM public.agendamento_alocacoes_equipe ae
    JOIN public.agendamentos_servicos a ON a.id = ae.agendamento_id
    WHERE ae.loja_id = p_loja_id
      AND ae.profissional_id = p_profissional_id
      AND ae.status_alocacao = 'alocado'
      AND (
        a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
        OR (
          a.status_agendamento = 'pre_agendado'
          AND a.expira_em > NOW()
          AND a.catalogo_sessao_id IS DISTINCT FROM p_catalogo_sessao_id
        )
      )
      AND COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Fortaleza')::DATE) = p_data_agendamento
      AND p_hora_inicio < (ae.data_hora_fim AT TIME ZONE 'America/Fortaleza')::TIME
      AND p_hora_fim > (ae.data_hora_inicio AT TIME ZONE 'America/Fortaleza')::TIME
  ) INTO v_conflito_eq;

  IF v_conflito_eq THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'ocupado'::TEXT;
    RETURN;
  END IF;

  -- Reaproveitar pré-reserva existente desta sessão para o mesmo serviço (trocar horário libera o anterior)
  SELECT a.id INTO v_ag_existente_id
  FROM public.agendamentos_servicos a
  WHERE a.loja_id = p_loja_id
    AND a.catalogo_sessao_id = p_catalogo_sessao_id
    AND a.produto_id = p_produto_id
    AND a.status_agendamento = 'pre_agendado'
  ORDER BY a.criado_em DESC
  LIMIT 1;

  IF v_ag_existente_id IS NOT NULL THEN
    UPDATE public.agendamentos_servicos
    SET
      profissional_id = p_profissional_id,
      cliente_id = v_cliente_id_valido,
      cliente_nome = LEFT(COALESCE(NULLIF(TRIM(p_cliente_nome), ''), 'Cliente'), 150),
      cliente_whatsapp = LEFT(COALESCE(TRIM(p_cliente_whatsapp), ''), 25),
      data_agendamento = p_data_agendamento,
      hora_inicio = p_hora_inicio,
      hora_fim = p_hora_fim,
      data_hora_inicio = v_data_hora_inicio,
      data_hora_fim = v_data_hora_fim,
      modalidade_local = v_modalidade,
      expira_em = v_expira_em,
      atualizado_em = NOW()
    WHERE id = v_ag_existente_id
      AND loja_id = p_loja_id
      AND catalogo_sessao_id = p_catalogo_sessao_id;
  ELSE
    INSERT INTO public.agendamentos_servicos (
      loja_id,
      produto_id,
      profissional_id,
      cliente_id,
      cliente_nome,
      cliente_whatsapp,
      data_agendamento,
      hora_inicio,
      hora_fim,
      data_hora_inicio,
      data_hora_fim,
      modalidade_local,
      status_agendamento,
      expira_em,
      catalogo_sessao_id,
      observacoes,
      criado_em,
      atualizado_em
    )
    VALUES (
      p_loja_id,
      p_produto_id,
      p_profissional_id,
      v_cliente_id_valido,
      LEFT(COALESCE(NULLIF(TRIM(p_cliente_nome), ''), 'Cliente'), 150),
      LEFT(COALESCE(TRIM(p_cliente_whatsapp), ''), 25),
      p_data_agendamento,
      p_hora_inicio,
      p_hora_fim,
      v_data_hora_inicio,
      v_data_hora_fim,
      v_modalidade,
      'pre_agendado',
      v_expira_em,
      p_catalogo_sessao_id,
      'Pré-reserva temporária (5 min) via chat Rubi IA no Catálogo Online',
      NOW(),
      NOW()
    )
    RETURNING id INTO v_ag_existente_id;
  END IF;

  -- Renova demais pré-reservas vigentes desta mesma sessão por mais 5 minutos
  UPDATE public.agendamentos_servicos ag_r
  SET expira_em = v_expira_em, atualizado_em = NOW()
  WHERE ag_r.loja_id = p_loja_id
    AND ag_r.catalogo_sessao_id = p_catalogo_sessao_id
    AND ag_r.status_agendamento = 'pre_agendado'
    AND ag_r.expira_em > NOW()
    AND ag_r.id IS DISTINCT FROM v_ag_existente_id;

  UPDATE public.pedidos p_r
  SET expira_em = v_expira_em, atualizado_em = NOW()
  WHERE p_r.loja_id = p_loja_id
    AND p_r.catalogo_sessao_id = p_catalogo_sessao_id
    AND p_r.status = 'pre_venda'
    AND p_r.expira_em > NOW();

  RETURN QUERY SELECT TRUE, v_ag_existente_id, v_expira_em, NULL::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_pre_reservar_horario_catalogo(UUID, UUID, UUID, UUID, DATE, TIME, TIME, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_pre_reservar_horario_catalogo(UUID, UUID, UUID, UUID, DATE, TIME, TIME, UUID, TEXT, TEXT, TEXT) TO anon, authenticated, service_role;

-- 3. RPC: Renovar TTL (+5 minutos) de pré-reservas ativas da sessão do catálogo
CREATE OR REPLACE FUNCTION public.rpc_renovar_pre_reserva_catalogo(
  p_loja_id UUID,
  p_catalogo_sessao_id UUID
)
RETURNS TABLE (
  agendamentos_renovados INTEGER,
  pedidos_renovados INTEGER,
  novo_expira_em TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_novo_expira TIMESTAMPTZ := NOW() + INTERVAL '5 minutes';
  v_ags INT := 0;
  v_peds INT := 0;
BEGIN
  IF p_loja_id IS NULL OR p_catalogo_sessao_id IS NULL THEN
    RETURN QUERY SELECT 0, 0, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  UPDATE public.agendamentos_servicos
  SET expira_em = v_novo_expira, atualizado_em = NOW()
  WHERE loja_id = p_loja_id
    AND catalogo_sessao_id = p_catalogo_sessao_id
    AND status_agendamento = 'pre_agendado'
    AND expira_em > NOW();
  GET DIAGNOSTICS v_ags = ROW_COUNT;

  UPDATE public.pedidos
  SET expira_em = v_novo_expira, atualizado_em = NOW()
  WHERE loja_id = p_loja_id
    AND catalogo_sessao_id = p_catalogo_sessao_id
    AND status = 'pre_venda'
    AND expira_em > NOW();
  GET DIAGNOSTICS v_peds = ROW_COUNT;

  RETURN QUERY SELECT v_ags, v_peds, CASE WHEN (v_ags + v_peds) > 0 THEN v_novo_expira ELSE NULL::TIMESTAMPTZ END;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_renovar_pre_reserva_catalogo(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_renovar_pre_reserva_catalogo(UUID, UUID) TO anon, authenticated, service_role;

-- 4. RPC: Pré-reservar produto em 'pre_venda' (TTL 5 min) e renovar pré-agendamentos da sessão
CREATE OR REPLACE FUNCTION public.rpc_pre_reservar_produto_catalogo(
  p_loja_id UUID,
  p_catalogo_sessao_id UUID,
  p_produto_id UUID,
  p_quantidade NUMERIC DEFAULT 1,
  p_cliente_id UUID DEFAULT NULL,
  p_cliente_nome TEXT DEFAULT 'Cliente',
  p_cliente_whatsapp TEXT DEFAULT ''
)
RETURNS TABLE (
  sucesso BOOLEAN,
  pedido_id UUID,
  expira_em TIMESTAMPTZ,
  motivo TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_lock_key BIGINT;
  v_expira_em TIMESTAMPTZ := NOW() + INTERVAL '5 minutes';
  v_prod public.produtos%ROWTYPE;
  v_pedido_id UUID;
  v_item_id UUID;
  v_preco_unit NUMERIC(12,2);
  v_qtd NUMERIC(12,3);
  v_qtd_nova NUMERIC(12,3);
  v_subtotal_total NUMERIC(12,2);
  v_cliente_id_valido UUID := NULL;
  v_reservado_outros NUMERIC(12,3) := 0;
BEGIN
  IF p_loja_id IS NULL OR p_catalogo_sessao_id IS NULL OR p_produto_id IS NULL THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'parametros_invalidos'::TEXT;
    RETURN;
  END IF;

  v_qtd := GREATEST(1, COALESCE(p_quantidade, 1));

  v_lock_key := hashtextextended(
    p_loja_id::TEXT || '|pre_venda|' || p_catalogo_sessao_id::TEXT,
    0
  );
  PERFORM pg_advisory_xact_lock(v_lock_key);

  SELECT * INTO v_prod
  FROM public.produtos
  WHERE id = p_produto_id
    AND loja_id = p_loja_id
    AND ativo IS DISTINCT FROM FALSE
    AND exibir_catalogo IS DISTINCT FROM FALSE
    AND exclusivo_combo IS DISTINCT FROM TRUE
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'produto_indisponivel'::TEXT;
    RETURN;
  END IF;

  -- Checar estoque livre considerando pré-vendas vigentes de outras sessões
  IF COALESCE(v_prod.tipo_item, 'produto') <> 'servico' AND v_prod.quantidade_estoque IS NOT NULL THEN
    SELECT COALESCE(SUM(ip.quantidade), 0) INTO v_reservado_outros
    FROM public.itens_pedido ip
    JOIN public.pedidos p ON p.id = ip.pedido_id
    WHERE p.loja_id = p_loja_id
      AND p.status = 'pre_venda'
      AND p.expira_em > NOW()
      AND p.catalogo_sessao_id IS DISTINCT FROM p_catalogo_sessao_id
      AND ip.produto_id = p_produto_id;

    IF (v_prod.quantidade_estoque - v_reservado_outros) < v_qtd THEN
      RETURN QUERY SELECT FALSE, NULL::UUID, NULL::TIMESTAMPTZ, 'sem_estoque'::TEXT;
      RETURN;
    END IF;
  END IF;

  IF p_cliente_id IS NOT NULL THEN
    SELECT c.id INTO v_cliente_id_valido
    FROM public.clientes c
    WHERE c.id = p_cliente_id AND c.loja_id = p_loja_id
    LIMIT 1;
  END IF;

  v_preco_unit := CASE
    WHEN COALESCE(v_prod.promocao_ativa, FALSE) = TRUE
         AND COALESCE(v_prod.preco_promocional, 0) > 0
      THEN v_prod.preco_promocional
    ELSE COALESCE(v_prod.preco_venda_varejo, 0)
  END;

  SELECT p.id INTO v_pedido_id
  FROM public.pedidos p
  WHERE p.loja_id = p_loja_id
    AND p.catalogo_sessao_id = p_catalogo_sessao_id
    AND p.status = 'pre_venda'
    AND p.expira_em > NOW()
  ORDER BY p.criado_em DESC
  LIMIT 1;

  IF v_pedido_id IS NULL THEN
    INSERT INTO public.pedidos (
      loja_id,
      cliente_id,
      origem,
      status,
      status_pagamento,
      tabela_preco_aplicada,
      subtotal,
      subtotal_produtos,
      valor_frete,
      valor_taxa_domicilio,
      valor_desconto,
      valor_total,
      saldo_devedor,
      tipo_operacao,
      cliente_nome_avulso,
      cliente_telefone_avulso,
      observacoes,
      expira_em,
      catalogo_sessao_id,
      data_venda,
      criado_em,
      atualizado_em
    )
    VALUES (
      p_loja_id,
      v_cliente_id_valido,
      'catalogo',
      'pre_venda',
      'pendente',
      'varejo',
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      'retirada',
      LEFT(COALESCE(NULLIF(TRIM(p_cliente_nome), ''), 'Cliente'), 150),
      NULLIF(LEFT(COALESCE(TRIM(p_cliente_whatsapp), ''), 25), ''),
      'Pré-reserva temporária (5 min) via chat Rubi IA no Catálogo Online',
      v_expira_em,
      p_catalogo_sessao_id,
      NOW(),
      NOW(),
      NOW()
    )
    RETURNING id INTO v_pedido_id;
  END IF;

  SELECT ip.id, ip.quantidade INTO v_item_id, v_qtd_nova
  FROM public.itens_pedido ip
  WHERE ip.loja_id = p_loja_id
    AND ip.pedido_id = v_pedido_id
    AND ip.produto_id = p_produto_id
    AND ip.variacao_id IS NULL
  LIMIT 1;

  IF v_item_id IS NOT NULL THEN
    v_qtd_nova := COALESCE(v_qtd_nova, 0) + v_qtd;
    UPDATE public.itens_pedido
    SET
      quantidade = v_qtd_nova,
      quantidade_solicitada = v_qtd_nova,
      preco_venda_unitario = v_preco_unit,
      subtotal = ROUND((v_qtd_nova * v_preco_unit)::NUMERIC, 2)
    WHERE id = v_item_id AND loja_id = p_loja_id;
  ELSE
    INSERT INTO public.itens_pedido (
      loja_id,
      pedido_id,
      produto_id,
      tipo_item,
      tabela_preco_utilizada,
      nome_produto,
      preco_custo_unitario,
      preco_venda_unitario,
      quantidade,
      quantidade_solicitada,
      unidade_medida,
      tipo_unidade,
      subtotal,
      criado_em
    )
    VALUES (
      p_loja_id,
      v_pedido_id,
      v_prod.id,
      COALESCE(v_prod.tipo_item, 'produto'),
      'varejo',
      v_prod.nome,
      COALESCE(v_prod.preco_custo, 0),
      v_preco_unit,
      v_qtd,
      v_qtd,
      'UN',
      COALESCE(NULLIF(TRIM(v_prod.tipo_unidade), ''), 'un'),
      ROUND((v_qtd * v_preco_unit)::NUMERIC, 2),
      NOW()
    );
  END IF;

  SELECT COALESCE(SUM(ip.subtotal), 0) INTO v_subtotal_total
  FROM public.itens_pedido ip
  WHERE ip.loja_id = p_loja_id AND ip.pedido_id = v_pedido_id;

  UPDATE public.pedidos
  SET
    subtotal = v_subtotal_total,
    subtotal_produtos = v_subtotal_total,
    valor_total = v_subtotal_total,
    saldo_devedor = v_subtotal_total,
    expira_em = v_expira_em,
    atualizado_em = NOW()
  WHERE id = v_pedido_id AND loja_id = p_loja_id;

  -- Renova também eventuais pré-agendamentos vigentes desta sessão
  UPDATE public.agendamentos_servicos ag_r
  SET expira_em = v_expira_em, atualizado_em = NOW()
  WHERE ag_r.loja_id = p_loja_id
    AND ag_r.catalogo_sessao_id = p_catalogo_sessao_id
    AND ag_r.status_agendamento = 'pre_agendado'
    AND ag_r.expira_em > NOW();

  RETURN QUERY SELECT TRUE, v_pedido_id, v_expira_em, NULL::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_pre_reservar_produto_catalogo(UUID, UUID, UUID, NUMERIC, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_pre_reservar_produto_catalogo(UUID, UUID, UUID, NUMERIC, UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 5. RPC: Confirmar pré-reserva de agendamento ('pre_agendado' -> 'agendado')
CREATE OR REPLACE FUNCTION public.rpc_confirmar_pre_reserva_agendamento_catalogo(
  p_loja_id UUID,
  p_catalogo_sessao_id UUID,
  p_agendamento_id UUID,
  p_pedido_id UUID,
  p_item_pedido_id UUID DEFAULT NULL,
  p_cliente_id UUID DEFAULT NULL,
  p_cliente_nome TEXT DEFAULT NULL,
  p_cliente_whatsapp TEXT DEFAULT NULL
)
RETURNS TABLE (
  sucesso BOOLEAN,
  agendamento_id UUID,
  motivo TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ag public.agendamentos_servicos%ROWTYPE;
  v_lock_key BIGINT;
  v_conflito BOOLEAN := FALSE;
  v_cliente_id_valido UUID := NULL;
BEGIN
  SELECT * INTO v_ag
  FROM public.agendamentos_servicos
  WHERE id = p_agendamento_id
    AND loja_id = p_loja_id
    AND catalogo_sessao_id = p_catalogo_sessao_id
    AND status_agendamento = 'pre_agendado'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, NULL::UUID, 'nao_encontrado'::TEXT;
    RETURN;
  END IF;

  v_lock_key := hashtextextended(
    p_loja_id::TEXT || '|' || v_ag.profissional_id::TEXT || '|' || v_ag.data_agendamento::TEXT,
    0
  );
  PERFORM pg_advisory_xact_lock(v_lock_key);

  -- Se o TTL de 5 min já expirou, revalidar se outro cliente ou bloqueio ocupou o horário
  IF v_ag.expira_em IS NULL OR v_ag.expira_em <= NOW() THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.profissional_bloqueios_agenda b
      WHERE b.loja_id = p_loja_id
        AND b.usuario_id = v_ag.profissional_id
        AND b.ativo = TRUE
        AND b.data_inicio <= v_ag.data_agendamento
        AND b.data_fim >= v_ag.data_agendamento
        AND (
          b.dia_inteiro = TRUE
          OR (
            v_ag.hora_inicio < COALESCE(b.hora_fim, TIME '23:59:59')
            AND v_ag.hora_fim > COALESCE(b.hora_inicio, TIME '00:00:00')
          )
        )
    )
    OR EXISTS (
      SELECT 1
      FROM public.agendamentos_servicos a
      WHERE a.loja_id = p_loja_id
        AND a.id <> v_ag.id
        AND a.profissional_id = v_ag.profissional_id
        AND a.data_agendamento = v_ag.data_agendamento
        AND (
          a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
          OR (
            a.status_agendamento = 'pre_agendado'
            AND a.expira_em > NOW()
            AND a.catalogo_sessao_id IS DISTINCT FROM p_catalogo_sessao_id
          )
        )
        AND (
          COALESCE(a.modo_atendimento, 'individual') = 'individual'
          OR NOT EXISTS (
            SELECT 1 FROM public.agendamento_alocacoes_equipe ae_chk
            WHERE ae_chk.agendamento_id = a.id
          )
        )
        AND v_ag.hora_inicio < a.hora_fim
        AND v_ag.hora_fim > a.hora_inicio
    )
    OR EXISTS (
      SELECT 1
      FROM public.agendamento_alocacoes_equipe ae
      JOIN public.agendamentos_servicos a ON a.id = ae.agendamento_id
      WHERE ae.loja_id = p_loja_id
        AND ae.profissional_id = v_ag.profissional_id
        AND ae.status_alocacao = 'alocado'
        AND a.id <> v_ag.id
        AND (
          a.status_agendamento IN ('agendado', 'aguardando_alocacao_gerencia', 'confirmado', 'em_atendimento')
          OR (
            a.status_agendamento = 'pre_agendado'
            AND a.expira_em > NOW()
            AND a.catalogo_sessao_id IS DISTINCT FROM p_catalogo_sessao_id
          )
        )
        AND COALESCE(ae.data_execucao, (ae.data_hora_inicio AT TIME ZONE 'America/Fortaleza')::DATE) = v_ag.data_agendamento
        AND v_ag.hora_inicio < (ae.data_hora_fim AT TIME ZONE 'America/Fortaleza')::TIME
        AND v_ag.hora_fim > (ae.data_hora_inicio AT TIME ZONE 'America/Fortaleza')::TIME
    ) INTO v_conflito;

    IF v_conflito THEN
      RETURN QUERY SELECT FALSE, NULL::UUID, 'expirado_e_ocupado'::TEXT;
      RETURN;
    END IF;
  END IF;

  IF p_cliente_id IS NOT NULL THEN
    SELECT c.id INTO v_cliente_id_valido
    FROM public.clientes c
    WHERE c.id = p_cliente_id AND c.loja_id = p_loja_id
    LIMIT 1;
  END IF;

  UPDATE public.agendamentos_servicos
  SET
    status_agendamento = 'agendado',
    expira_em = NULL,
    pedido_id = p_pedido_id,
    item_pedido_id = COALESCE(p_item_pedido_id, item_pedido_id),
    cliente_id = COALESCE(v_cliente_id_valido, cliente_id),
    cliente_nome = COALESCE(NULLIF(LEFT(TRIM(COALESCE(p_cliente_nome, '')), 150), ''), cliente_nome),
    cliente_whatsapp = COALESCE(NULLIF(LEFT(TRIM(COALESCE(p_cliente_whatsapp, '')), 25), ''), cliente_whatsapp),
    observacoes = 'Agendamento confirmado via chat Rubi IA no Catálogo Online',
    atualizado_em = NOW()
  WHERE id = v_ag.id
    AND loja_id = p_loja_id
    AND catalogo_sessao_id = p_catalogo_sessao_id;

  RETURN QUERY SELECT TRUE, v_ag.id, NULL::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_confirmar_pre_reserva_agendamento_catalogo(UUID, UUID, UUID, UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_confirmar_pre_reserva_agendamento_catalogo(UUID, UUID, UUID, UUID, UUID, UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 6. RPC: Consultar pré-reserva de agendamento ativa da sessão atual (sem PII)
CREATE OR REPLACE FUNCTION public.rpc_obter_pre_reserva_ativa_catalogo(
  p_loja_id UUID,
  p_catalogo_sessao_id UUID
)
RETURNS TABLE (
  agendamento_id UUID,
  produto_id UUID,
  profissional_id UUID,
  data_agendamento DATE,
  hora_inicio TIME,
  hora_fim TIME,
  expira_em TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_loja_id IS NULL OR p_catalogo_sessao_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    a.id AS agendamento_id,
    a.produto_id,
    a.profissional_id,
    a.data_agendamento,
    a.hora_inicio,
    a.hora_fim,
    a.expira_em
  FROM public.agendamentos_servicos a
  WHERE a.loja_id = p_loja_id
    AND a.catalogo_sessao_id = p_catalogo_sessao_id
    AND a.status_agendamento = 'pre_agendado'
    AND a.expira_em > NOW()
  ORDER BY a.atualizado_em DESC, a.criado_em DESC
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_obter_pre_reserva_ativa_catalogo(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_obter_pre_reserva_ativa_catalogo(UUID, UUID) TO anon, authenticated, service_role;
