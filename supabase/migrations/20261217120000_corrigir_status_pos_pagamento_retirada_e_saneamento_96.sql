-- ==============================================================================
-- HUBI: Correção na transição pós-pagamento para Retirada na Loja
--       + Saneamento cirúrgico do pedido #96 (Ceiça Profissionais de Beleza)
-- ==============================================================================

DROP FUNCTION IF EXISTS public.confirmar_pagamento_mercado_pago(UUID, BIGINT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.confirmar_pagamento_mercado_pago(UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, INTEGER);

CREATE OR REPLACE FUNCTION public.confirmar_pagamento_mercado_pago(
    p_loja_id UUID,
    p_pedido_numero BIGINT,
    p_payment_id TEXT DEFAULT NULL,
    p_status TEXT DEFAULT 'approved',
    p_payment_type TEXT DEFAULT NULL,
    p_payment_method TEXT DEFAULT NULL,
    p_parcelas INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_access_token TEXT;
    v_pedido RECORD;
    v_forma_pagamento_id UUID;
    v_status_mp TEXT := NULL;
    v_valor_recebido NUMERIC := NULL;
    v_payment_type TEXT := p_payment_type;
    v_payment_method TEXT := p_payment_method;
    v_parcelas INTEGER := COALESCE(p_parcelas, 1);
    v_tipo_db VARCHAR(30) := 'cartao_credito';
    v_nome_padrao VARCHAR(100) := 'Cartão de Crédito (Mercado Pago)';
    v_sessao_id UUID := NULL;
    v_usuario_sessao_id UUID := NULL;
    v_response extensions.http_response;
    v_headers extensions.http_header[];
    v_body JSONB;
    v_entrega_tipo TEXT := NULL;
    v_entrega_provedor TEXT := NULL;
    v_tem_entrega_row BOOLEAN := FALSE;
    v_status_pronto_para_retirar BOOLEAN := FALSE;
    v_eh_exclusivo_servico BOOLEAN := FALSE;
    v_eh_retirada_ou_sem_entrega BOOLEAN := FALSE;
    v_novo_status TEXT;
BEGIN
    -- 1. Localizar o pedido da loja
    SELECT * INTO v_pedido
    FROM public.pedidos
    WHERE loja_id = p_loja_id AND numero_pedido = p_pedido_numero;

    IF v_pedido.id IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'mensagem', 'Pedido #' || p_pedido_numero || ' não encontrado nesta loja.'
        );
    END IF;

    -- 2. Buscar access_token e configuração de status da loja
    SELECT configuracoes_extras->'pagamentos_digitais'->'mercado_pago'->>'access_token',
           COALESCE(status_pronto_para_retirar, FALSE)
    INTO v_access_token, v_status_pronto_para_retirar
    FROM public.lojas
    WHERE id = p_loja_id;

    -- 3. Se temos p_payment_id e access_token, consulta status real e detalhes do meio de pagamento na API do Mercado Pago
    IF p_payment_id IS NOT NULL AND trim(p_payment_id) != '' AND v_access_token IS NOT NULL AND trim(v_access_token) != '' THEN
        BEGIN
            v_headers := ARRAY[
                extensions.http_header('Authorization', 'Bearer ' || trim(v_access_token)),
                extensions.http_header('Content-Type', 'application/json')
            ];

            SELECT * INTO v_response FROM extensions.http((
                'GET',
                'https://api.mercadopago.com/v1/payments/' || trim(p_payment_id),
                v_headers,
                'application/json',
                NULL
            )::extensions.http_request);

            IF v_response.status = 200 THEN
                v_body := v_response.content::JSONB;
                v_status_mp := v_body->>'status';
                IF (v_body->>'transaction_amount') IS NOT NULL THEN
                    v_valor_recebido := (v_body->>'transaction_amount')::NUMERIC;
                END IF;
                IF (v_body->>'payment_type_id') IS NOT NULL AND trim(v_body->>'payment_type_id') != '' THEN
                    v_payment_type := v_body->>'payment_type_id';
                END IF;
                IF (v_body->>'payment_method_id') IS NOT NULL AND trim(v_body->>'payment_method_id') != '' THEN
                    v_payment_method := v_body->>'payment_method_id';
                END IF;
                IF (v_body->>'installments') IS NOT NULL THEN
                    v_parcelas := (v_body->>'installments')::INTEGER;
                END IF;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_status_mp := NULL;
        END;
    END IF;

    -- Fallback se verificação via HTTP falhou ou não foi enviada
    IF v_status_mp IS NULL THEN
        IF p_status IN ('approved', 'aprovado') THEN
            v_status_mp := 'approved';
        END IF;
    END IF;

    -- Se não estiver aprovado, retorna status atual sem alterar o pedido
    IF v_status_mp IS NULL OR v_status_mp != 'approved' THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'status_mp', COALESCE(v_status_mp, 'pendente'),
            'mensagem', 'Pagamento ainda não foi aprovado pelo Mercado Pago (Status: ' || COALESCE(v_status_mp, 'pendente') || ').'
        );
    END IF;

    -- 4. Definir valor recebido
    IF v_valor_recebido IS NULL OR v_valor_recebido <= 0 THEN
        v_valor_recebido := v_pedido.valor_total;
    END IF;

    -- 5. Classificar o meio de pagamento real retornado pelo Mercado Pago
    IF lower(COALESCE(v_payment_type, '')) IN ('credit_card', 'cartao_credito') THEN
        v_tipo_db := 'cartao_credito';
        IF v_payment_method IS NOT NULL AND trim(v_payment_method) != '' THEN
            v_nome_padrao := 'Cartão de Crédito ' || upper(trim(v_payment_method)) || ' (Mercado Pago)';
        ELSE
            v_nome_padrao := 'Cartão de Crédito (Mercado Pago)';
        END IF;
    ELSIF lower(COALESCE(v_payment_type, '')) IN ('debit_card', 'cartao_debito') THEN
        v_tipo_db := 'cartao_debito';
        IF v_payment_method IS NOT NULL AND trim(v_payment_method) != '' THEN
            v_nome_padrao := 'Cartão de Débito ' || upper(trim(v_payment_method)) || ' (Mercado Pago)';
        ELSE
            v_nome_padrao := 'Cartão de Débito (Mercado Pago)';
        END IF;
    ELSIF lower(COALESCE(v_payment_type, '')) IN ('bank_transfer', 'pix') OR lower(COALESCE(v_payment_method, '')) = 'pix' THEN
        v_tipo_db := 'pix';
        v_nome_padrao := 'Pix (Mercado Pago)';
    ELSIF lower(COALESCE(v_payment_type, '')) IN ('ticket', 'boleto') THEN
        v_tipo_db := 'outro';
        v_nome_padrao := 'Boleto (Mercado Pago)';
    ELSE
        v_tipo_db := 'cartao_credito';
        v_nome_padrao := 'Cartão de Crédito (Mercado Pago)';
    END IF;

    -- 6. Localizar ou criar forma de pagamento correspondente ao tipo real
    SELECT id INTO v_forma_pagamento_id
    FROM public.formas_pagamento
    WHERE loja_id = p_loja_id
      AND ativo = TRUE
      AND tipo = v_tipo_db
    ORDER BY
      CASE
        WHEN lower(nome) = lower(v_nome_padrao) THEN 1
        WHEN lower(nome) LIKE '%mercado pago%' THEN 2
        ELSE 3
      END
    LIMIT 1;

    IF v_forma_pagamento_id IS NULL THEN
        INSERT INTO public.formas_pagamento (loja_id, nome, tipo, taxa_percentual, ativo, exibir_catalogo)
        VALUES (p_loja_id, v_nome_padrao, v_tipo_db, 0.99, TRUE, TRUE)
        RETURNING id INTO v_forma_pagamento_id;
    END IF;

    -- 7. Substituir pagamentos pendentes/incorretos e registrar o pagamento definitivo
    DELETE FROM public.pagamentos_pedido WHERE pedido_id = v_pedido.id;

    INSERT INTO public.pagamentos_pedido (
        loja_id,
        pedido_id,
        forma_pagamento_id,
        valor,
        parcelas,
        valor_taxa,
        valor_liquido,
        data_pagamento,
        eh_pagamento_fiado
    ) VALUES (
        p_loja_id,
        v_pedido.id,
        v_forma_pagamento_id,
        v_valor_recebido,
        COALESCE(v_parcelas, 1),
        0.00,
        v_valor_recebido,
        NOW(),
        FALSE
    );

    -- 8. Consultar pedido_entregas e tipo de itens antes de definir o status pós-pagamento
    SELECT pe.tipo_atendimento, pe.provedor
    INTO v_entrega_tipo, v_entrega_provedor
    FROM public.pedido_entregas pe
    WHERE pe.pedido_id = v_pedido.id
    LIMIT 1;

    v_tem_entrega_row := FOUND;

    SELECT EXISTS (
        SELECT 1
        FROM public.itens_pedido ip
        LEFT JOIN public.produtos pr ON pr.id = ip.produto_id
        WHERE ip.pedido_id = v_pedido.id
    ) AND NOT EXISTS (
        SELECT 1
        FROM public.itens_pedido ip
        LEFT JOIN public.produtos pr ON pr.id = ip.produto_id
        WHERE ip.pedido_id = v_pedido.id
          AND COALESCE(ip.tipo_item, pr.tipo_item, 'produto') <> 'servico'
    ) INTO v_eh_exclusivo_servico;

    IF v_tem_entrega_row THEN
        v_eh_retirada_ou_sem_entrega :=
            lower(COALESCE(v_entrega_tipo, '')) = 'retirada'
            OR lower(COALESCE(v_entrega_provedor, '')) = 'retirada_loja';
    ELSE
        v_eh_retirada_ou_sem_entrega :=
            COALESCE(v_pedido.endereco_entrega, '') ILIKE '%retirada%'
            OR COALESCE(v_pedido.levar_produto_no_atendimento, FALSE) IS TRUE
            OR (
                COALESCE(v_pedido.valor_frete, 0) <= 0
                AND v_pedido.forma_entrega_id IS NULL
                AND NULLIF(TRIM(COALESCE(v_pedido.nome_transportadora, '')), '') IS NULL
            );
    END IF;

    IF v_pedido.status IN ('concluido', 'cancelado', 'enviado', 'saiu_para_entrega', 'entregue') THEN
        v_novo_status := v_pedido.status;
    ELSIF v_eh_exclusivo_servico THEN
        v_novo_status := 'confirmado';
    ELSIF v_eh_retirada_ou_sem_entrega THEN
        v_novo_status := CASE
            WHEN COALESCE(v_status_pronto_para_retirar, FALSE) IS TRUE THEN 'pronto_para_retirar'
            ELSE 'confirmado'
        END;
    ELSE
        v_novo_status := 'aguardando_envio';
    END IF;

    UPDATE public.pedidos
    SET
        status_pagamento = 'pago',
        status = v_novo_status,
        valor_pago = v_valor_recebido,
        saldo_devedor = 0,
        atualizado_em = NOW()
    WHERE id = v_pedido.id
      AND loja_id = p_loja_id;

    -- 9. Se houver sessão de caixa aberta para esta loja, vincula movimentação no turno do caixa
    SELECT id, aberto_por_usuario_id INTO v_sessao_id, v_usuario_sessao_id
    FROM public.sessoes_caixa
    WHERE loja_id = p_loja_id AND status = 'ABERTO'
    ORDER BY aberto_em DESC
    LIMIT 1;

    IF v_sessao_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.movimentacoes_caixa
            WHERE sessao_caixa_id = v_sessao_id AND pedido_id = v_pedido.id
        ) THEN
            INSERT INTO public.movimentacoes_caixa (
                loja_id,
                sessao_caixa_id,
                pedido_id,
                tipo,
                metodo_pagamento,
                valor,
                descricao,
                criado_por_usuario_id,
                criado_em
            ) VALUES (
                p_loja_id,
                v_sessao_id,
                v_pedido.id,
                'VENDA',
                CASE
                    WHEN v_tipo_db = 'pix' THEN 'PIX'
                    WHEN v_tipo_db = 'cartao_credito' THEN 'CARTAO_CREDITO'
                    WHEN v_tipo_db = 'cartao_debito' THEN 'CARTAO_DEBITO'
                    WHEN v_tipo_db = 'dinheiro' THEN 'DINHEIRO'
                    ELSE 'OUTROS'
                END,
                v_valor_recebido,
                'Venda Catálogo #' || p_pedido_numero || ' (' || v_nome_padrao || ')',
                COALESCE(v_usuario_sessao_id, '00000000-0000-0000-0000-000000000000'::UUID),
                NOW()
            );
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'sucesso', true,
        'pedido_id', v_pedido.id,
        'pedido_numero', p_pedido_numero,
        'status', v_novo_status,
        'status_pagamento', 'pago',
        'valor_pago', v_valor_recebido,
        'mensagem', 'Pagamento aprovado e registrado com sucesso!'
    );

EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'sucesso', false,
        'mensagem', 'Erro ao confirmar pagamento: ' || SQLERRM
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.confirmar_pagamento_mercado_pago(UUID, BIGINT, TEXT, TEXT, TEXT, TEXT, INTEGER) TO anon, authenticated, service_role;

-- Saneamento cirúrgico apenas para o pedido #96 da loja Ceiça Profissionais de Beleza
UPDATE public.pedidos p
SET
    status = CASE
        WHEN COALESCE(l.status_pronto_para_retirar, FALSE) IS TRUE THEN 'pronto_para_retirar'
        ELSE 'confirmado'
    END,
    atualizado_em = NOW()
FROM public.lojas l
WHERE p.loja_id = l.id
  AND l.id = 'ddc70451-28d5-4f9d-84f3-92a19b163a2f'
  AND p.numero_pedido = 96
  AND p.status = 'aguardando_envio';
