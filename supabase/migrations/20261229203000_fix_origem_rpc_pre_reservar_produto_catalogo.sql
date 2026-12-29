-- =============================================================================
-- MIGRATION: 20261229203000_fix_origem_rpc_pre_reservar_produto_catalogo.sql
-- Corrige o valor de `origem` na RPC public.rpc_pre_reservar_produto_catalogo
-- (criada em 20261223150000_pre_reserva_5min_catalogo_rubi.sql) de 'catalogo'
-- para 'catalogo_online', alinhando com a constraint `pedidos_origem_check`
-- ('pdv_mobile', 'pdv_desktop', 'catalogo_online', 'mercadolivre', 'shopee').
-- Restante da lógica, assinatura, SECURITY DEFINER e permissões preservados.
-- =============================================================================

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
      'catalogo_online',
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
