-- Migration: Unificação de Auditoria em movimentacoes_estoque, Blindagem de Trigger Legada e RPCs de Marketplace
-- Data: 2026-12-15
-- Diretrizes: supabase-rls-guard, anti-jsonb-linter, pt-BR

-- ==============================================================================
-- 1. DESATIVAÇÃO DEFENSIVA DE TRIGGER LEGADA DE BAIXA CEGA EM itens_pedido
-- A baixa física e auditoria de pedidos operacionais e do Catálogo Online devem
-- ocorrer exclusivamente pelo fluxo idempotente unificado (EstoquePedidoService).
-- ==============================================================================
DROP TRIGGER IF EXISTS trg_atualizar_estoque_ao_inserir_item ON public.itens_pedido;
DROP FUNCTION IF EXISTS public.fn_atualizar_estoque_pedido();

-- ==============================================================================
-- 2. BLINDAGEM RLS MULTI-TENANT EXPLICITADA EM public.movimentacoes_estoque
-- ==============================================================================
ALTER TABLE public.movimentacoes_estoque ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "movimentacoes_estoque_loja_all" ON public.movimentacoes_estoque;
DROP POLICY IF EXISTS "movimentacoes_estoque_select_loja" ON public.movimentacoes_estoque;
DROP POLICY IF EXISTS "movimentacoes_estoque_insert_loja" ON public.movimentacoes_estoque;
DROP POLICY IF EXISTS "movimentacoes_estoque_update_loja" ON public.movimentacoes_estoque;
DROP POLICY IF EXISTS "movimentacoes_estoque_delete_loja" ON public.movimentacoes_estoque;

CREATE POLICY "movimentacoes_estoque_select_loja"
ON public.movimentacoes_estoque
FOR SELECT
USING (public.usuario_pertence_loja(loja_id));

CREATE POLICY "movimentacoes_estoque_insert_loja"
ON public.movimentacoes_estoque
FOR INSERT
WITH CHECK (public.usuario_pertence_loja(loja_id));

CREATE POLICY "movimentacoes_estoque_update_loja"
ON public.movimentacoes_estoque
FOR UPDATE
USING (public.usuario_pertence_loja(loja_id))
WITH CHECK (public.usuario_pertence_loja(loja_id));

CREATE POLICY "movimentacoes_estoque_delete_loja"
ON public.movimentacoes_estoque
FOR DELETE
USING (public.usuario_pertence_loja(loja_id));

-- ==============================================================================
-- 3. RPC ATÔMICA MERCADO LIVRE COM AUDITORIA OBRIGATÓRIA EM movimentacoes_estoque
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.processar_pedido_mercado_livre_atomico(
    p_loja_id UUID,
    p_ml_order_id BIGINT,
    p_ml_pack_id BIGINT,
    p_ml_shipment_id BIGINT,
    p_ml_logistic_type VARCHAR(40),
    p_cliente_nome VARCHAR(150),
    p_subtotal NUMERIC(12,2),
    p_valor_frete NUMERIC(12,2),
    p_valor_total NUMERIC(12,2),
    p_produto_id UUID,
    p_variacao_id UUID,
    p_quantidade INTEGER,
    p_preco_unitario NUMERIC(12,2)
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pedido_existente_id UUID;
    v_novo_pedido_id UUID;
    v_numero_pedido INTEGER;
    v_nome_prod VARCHAR;
    v_rotulo_var VARCHAR;
    v_saldo_anterior NUMERIC(12,3) := 0;
    v_saldo_posterior NUMERIC(12,3) := 0;
BEGIN
    -- 1. Trava de Idempotência: se o ml_order_id já foi importado nesta loja, retorna o ID existente
    SELECT id INTO v_pedido_existente_id
    FROM public.pedidos
    WHERE loja_id = p_loja_id AND ml_order_id = p_ml_order_id
    FOR UPDATE;

    IF v_pedido_existente_id IS NOT NULL THEN
        RETURN v_pedido_existente_id;
    END IF;

    -- 2. Calcula próximo número sequencial do pedido na loja
    SELECT COALESCE(MAX(numero_pedido), 0) + 1 INTO v_numero_pedido
    FROM public.pedidos
    WHERE loja_id = p_loja_id;

    -- 3. Insere o cabeçalho em public.pedidos com origem 'mercadolivre'
    INSERT INTO public.pedidos (
        loja_id,
        numero_pedido,
        origem,
        tabela_preco_aplicada,
        status,
        status_pagamento,
        estoque_baixado,
        subtotal,
        valor_desconto,
        valor_frete,
        valor_total,
        valor_pago,
        saldo_devedor,
        fiado_quitado,
        cliente_nome_avulso,
        observacoes,
        data_venda,
        ml_order_id,
        ml_pack_id,
        ml_shipment_id,
        ml_logistic_type
    ) VALUES (
        p_loja_id,
        v_numero_pedido,
        'mercadolivre',
        'varejo',
        'aguardando_envio',
        'pago',
        TRUE,
        p_subtotal,
        0,
        p_valor_frete,
        p_valor_total,
        p_valor_total,
        0,
        TRUE,
        p_cliente_nome,
        'Pedido importado automaticamente via Mercado Livre (#' || p_ml_order_id::TEXT || ')',
        NOW(),
        p_ml_order_id,
        p_ml_pack_id,
        p_ml_shipment_id,
        p_ml_logistic_type
    )
    RETURNING id INTO v_novo_pedido_id;

    -- 4. Busca nome do produto e rótulo da variação para preencher colunas NOT NULL de itens_pedido
    SELECT nome INTO v_nome_prod FROM public.produtos WHERE id = p_produto_id AND loja_id = p_loja_id;
    IF p_variacao_id IS NOT NULL THEN
        SELECT combinacao_nome INTO v_rotulo_var FROM public.variacoes_produto WHERE id = p_variacao_id AND loja_id = p_loja_id;
    END IF;

    INSERT INTO public.itens_pedido (
        loja_id,
        pedido_id,
        produto_id,
        variacao_id,
        nome_produto,
        rotulo_variacao,
        quantidade,
        preco_venda_unitario,
        subtotal
    ) VALUES (
        p_loja_id,
        v_novo_pedido_id,
        p_produto_id,
        p_variacao_id,
        COALESCE(v_nome_prod, 'Produto Mercado Livre'),
        v_rotulo_var,
        p_quantidade,
        p_preco_unitario,
        ROUND(p_quantidade * p_preco_unitario, 2)
    );

    -- 5. Abate imediatamente o saldo físico local (com ROW LOCK FOR UPDATE) e registra auditoria
    IF p_variacao_id IS NOT NULL THEN
        SELECT COALESCE(quantidade_estoque, 0) INTO v_saldo_anterior
        FROM public.variacoes_produto
        WHERE id = p_variacao_id AND loja_id = p_loja_id
        FOR UPDATE;

        v_saldo_posterior := GREATEST(0, COALESCE(v_saldo_anterior, 0) - p_quantidade);

        UPDATE public.variacoes_produto
        SET quantidade_estoque = v_saldo_posterior
        WHERE id = p_variacao_id AND loja_id = p_loja_id;

        UPDATE public.produtos
        SET quantidade_estoque = GREATEST(0, COALESCE(quantidade_estoque, 0) - p_quantidade)
        WHERE id = p_produto_id AND loja_id = p_loja_id;
    ELSE
        SELECT COALESCE(quantidade_estoque, 0) INTO v_saldo_anterior
        FROM public.produtos
        WHERE id = p_produto_id AND loja_id = p_loja_id
        FOR UPDATE;

        v_saldo_posterior := GREATEST(0, COALESCE(v_saldo_anterior, 0) - p_quantidade);

        UPDATE public.produtos
        SET quantidade_estoque = v_saldo_posterior
        WHERE id = p_produto_id AND loja_id = p_loja_id;
    END IF;

    -- 6. Registro obrigatório de auditoria em public.movimentacoes_estoque
    INSERT INTO public.movimentacoes_estoque (
        loja_id,
        produto_id,
        variacao_id,
        pedido_id,
        usuario_id,
        tipo_movimentacao,
        quantidade,
        saldo_anterior,
        saldo_posterior,
        motivo,
        criado_em
    ) VALUES (
        p_loja_id,
        p_produto_id,
        p_variacao_id,
        v_novo_pedido_id,
        NULL,
        'saida_venda',
        p_quantidade,
        COALESCE(v_saldo_anterior, 0),
        COALESCE(v_saldo_posterior, 0),
        'Saída por venda - Pedido #' || v_numero_pedido::TEXT,
        NOW()
    );

    RETURN v_novo_pedido_id;
END;
$$;

-- ==============================================================================
-- 4. RPC ATÔMICA SHOPEE COM AUDITORIA OBRIGATÓRIA EM movimentacoes_estoque
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.processar_pedido_shopee_atomico(
    p_loja_id uuid,
    p_shopee_order_sn character varying,
    p_cliente_nome character varying,
    p_subtotal numeric,
    p_valor_frete numeric,
    p_valor_total numeric,
    p_produto_id uuid,
    p_variacao_id uuid,
    p_quantidade integer,
    p_preco_unitario numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_pedido_existente_id UUID;
    v_novo_pedido_id UUID;
    v_numero_pedido INTEGER;
    v_nome_prod VARCHAR;
    v_rotulo_var VARCHAR;
    v_saldo_anterior NUMERIC(12,3) := 0;
    v_saldo_posterior NUMERIC(12,3) := 0;
BEGIN
    -- 1. Trava de Idempotência: se o shopee_order_sn já foi importado nesta loja, retorna o ID existente
    SELECT id INTO v_pedido_existente_id
    FROM public.pedidos
    WHERE loja_id = p_loja_id AND shopee_order_sn = p_shopee_order_sn
    FOR UPDATE;

    IF v_pedido_existente_id IS NOT NULL THEN
        RETURN v_pedido_existente_id;
    END IF;

    -- 2. Próximo número sequencial do pedido na loja
    SELECT COALESCE(MAX(numero_pedido), 0) + 1 INTO v_numero_pedido
    FROM public.pedidos
    WHERE loja_id = p_loja_id;

    -- 3. Insere pedido em public.pedidos com origem = 'shopee'
    INSERT INTO public.pedidos (
        loja_id,
        numero_pedido,
        origem,
        tabela_preco_aplicada,
        status,
        status_pagamento,
        estoque_baixado,
        subtotal,
        valor_desconto,
        valor_frete,
        valor_total,
        valor_pago,
        saldo_devedor,
        fiado_quitado,
        cliente_nome_avulso,
        observacoes,
        data_venda,
        shopee_order_sn
    ) VALUES (
        p_loja_id,
        v_numero_pedido,
        'shopee',
        'varejo',
        'aguardando_envio',
        'pago',
        TRUE,
        p_subtotal,
        0,
        p_valor_frete,
        p_valor_total,
        p_valor_total,
        0,
        TRUE,
        p_cliente_nome,
        'Pedido importado automaticamente via Shopee (#' || p_shopee_order_sn || ')',
        NOW(),
        p_shopee_order_sn
    )
    RETURNING id INTO v_novo_pedido_id;

    -- 4. Busca nome do produto/variação e grava item em public.itens_pedido
    SELECT nome INTO v_nome_prod FROM public.produtos WHERE id = p_produto_id AND loja_id = p_loja_id;
    IF p_variacao_id IS NOT NULL THEN
        SELECT combinacao_nome INTO v_rotulo_var FROM public.variacoes_produto WHERE id = p_variacao_id AND loja_id = p_loja_id;
    END IF;

    INSERT INTO public.itens_pedido (
        loja_id,
        pedido_id,
        produto_id,
        variacao_id,
        nome_produto,
        rotulo_variacao,
        quantidade,
        preco_venda_unitario,
        subtotal
    ) VALUES (
        p_loja_id,
        v_novo_pedido_id,
        p_produto_id,
        p_variacao_id,
        COALESCE(v_nome_prod, 'Produto Shopee'),
        v_rotulo_var,
        p_quantidade,
        p_preco_unitario,
        ROUND(p_quantidade * p_preco_unitario, 2)
    );

    -- 5. Abate imediatamente o saldo físico local (com ROW LOCK FOR UPDATE)
    IF p_variacao_id IS NOT NULL THEN
        SELECT COALESCE(quantidade_estoque, 0) INTO v_saldo_anterior
        FROM public.variacoes_produto
        WHERE id = p_variacao_id AND loja_id = p_loja_id
        FOR UPDATE;

        v_saldo_posterior := GREATEST(0, COALESCE(v_saldo_anterior, 0) - p_quantidade);

        UPDATE public.variacoes_produto
        SET quantidade_estoque = v_saldo_posterior
        WHERE id = p_variacao_id AND loja_id = p_loja_id;

        UPDATE public.produtos
        SET quantidade_estoque = GREATEST(0, COALESCE(quantidade_estoque, 0) - p_quantidade)
        WHERE id = p_produto_id AND loja_id = p_loja_id;
    ELSE
        SELECT COALESCE(quantidade_estoque, 0) INTO v_saldo_anterior
        FROM public.produtos
        WHERE id = p_produto_id AND loja_id = p_loja_id
        FOR UPDATE;

        v_saldo_posterior := GREATEST(0, COALESCE(v_saldo_anterior, 0) - p_quantidade);

        UPDATE public.produtos
        SET quantidade_estoque = v_saldo_posterior
        WHERE id = p_produto_id AND loja_id = p_loja_id;
    END IF;

    -- 6. Registro obrigatório de auditoria em public.movimentacoes_estoque
    INSERT INTO public.movimentacoes_estoque (
        loja_id,
        produto_id,
        variacao_id,
        pedido_id,
        usuario_id,
        tipo_movimentacao,
        quantidade,
        saldo_anterior,
        saldo_posterior,
        motivo,
        criado_em
    ) VALUES (
        p_loja_id,
        p_produto_id,
        p_variacao_id,
        v_novo_pedido_id,
        NULL,
        'saida_venda',
        p_quantidade,
        COALESCE(v_saldo_anterior, 0),
        COALESCE(v_saldo_posterior, 0),
        'Saída por venda - Pedido #' || v_numero_pedido::TEXT,
        NOW()
    );

    RETURN v_novo_pedido_id;
END;
$function$;
