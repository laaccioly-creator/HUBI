-- =============================================================================
-- MIGRATION: 20261222185000_fix_criar_link_mercado_pago_auto_return_https.sql
-- Garante que back_urls seja sempre preenchido na RPC criar_link_mercado_pago
-- e que auto_return = 'approved' seja enviado somente quando back_urls.success
-- utilizar protocolo HTTPS, prevenindo erro HTTP 400 (invalid_auto_return).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.criar_link_mercado_pago(
    p_loja_id UUID,
    p_itens JSONB,
    p_pedido_numero BIGINT,
    p_cliente_email TEXT DEFAULT 'cliente@hubi.app',
    p_back_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_access_token TEXT;
    v_ambiente TEXT;
    v_back_url TEXT;
    v_success_url TEXT;
    v_response extensions.http_response;
    v_payload JSONB;
    v_body JSONB;
    v_headers extensions.http_header[];
BEGIN
    SELECT 
        configuracoes_extras->'pagamentos_digitais'->'mercado_pago'->>'access_token',
        COALESCE(configuracoes_extras->'pagamentos_digitais'->'mercado_pago'->>'ambiente', 'sandbox')
    INTO v_access_token, v_ambiente
    FROM public.lojas
    WHERE id = p_loja_id;

    IF v_access_token IS NULL OR trim(v_access_token) = '' THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'mensagem', 'Access Token do Mercado Pago não configurado.'
        );
    END IF;

    v_payload := jsonb_build_object(
        'items', p_itens,
        'external_reference', 'PEDIDO_' || p_pedido_numero
    );

    v_back_url := NULLIF(regexp_replace(TRIM(COALESCE(p_back_url, '')), '/+$', ''), '');
    IF v_back_url IS NULL THEN
        v_back_url := 'https://hubi-studio.ai.studio/order-tracking/' || p_pedido_numero;
    END IF;

    v_success_url := v_back_url || '?status=aprovado&pedido=' || p_pedido_numero;
    v_payload := v_payload || jsonb_build_object(
        'back_urls', jsonb_build_object(
            'success', v_success_url,
            'failure', v_back_url || '?status=falha&pedido=' || p_pedido_numero,
            'pending', v_back_url || '?status=pendente&pedido=' || p_pedido_numero
        )
    );

    IF v_success_url ~* '^https://' THEN
        v_payload := v_payload || jsonb_build_object('auto_return', 'approved');
    END IF;

    v_headers := ARRAY[
        extensions.http_header('Authorization', 'Bearer ' || trim(v_access_token)),
        extensions.http_header('Content-Type', 'application/json')
    ];

    SELECT * INTO v_response FROM extensions.http((
        'POST',
        'https://api.mercadopago.com/checkout/preferences',
        v_headers,
        'application/json',
        v_payload::TEXT
    )::extensions.http_request);

    v_body := v_response.content::JSONB;

    IF v_response.status IN (200, 201) AND (v_body->>'init_point') IS NOT NULL THEN
        RETURN jsonb_build_object(
            'sucesso', true,
            'preferenceId', v_body->>'id',
            'linkPagamento', v_body->>'init_point',
            'mensagem', 'Link de pagamento gerado com sucesso!'
        );
    ELSE
        RETURN jsonb_build_object(
            'sucesso', false,
            'mensagem', COALESCE(v_body->>'message', 'Falha ao criar link de pagamento no Mercado Pago.')
        );
    END IF;

EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'sucesso', false,
        'mensagem', 'Erro no servidor: ' || SQLERRM
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_link_mercado_pago TO anon, authenticated, service_role;
