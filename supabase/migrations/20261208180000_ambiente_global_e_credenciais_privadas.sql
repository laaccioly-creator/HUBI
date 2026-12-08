-- ==============================================================================
-- Migration: 20261208180000_ambiente_global_e_credenciais_privadas.sql
-- Objetivo:
--   1. Reforçar public.eh_super_admin_plataforma() (Luiz Augusto: 5585997374372@hubi.app / final 85997374372)
--   2. Adicionar chave mestra ambiente_global e padronizar url_publica_sistema em configuracoes_plataforma
--   3. Criar tabela singleton privada public.plataforma_credenciais_privadas (zero JSONB, RLS estrito Super Admin)
--   4. Migrar credenciais MP existentes com segurança (idempotente)
--   5. Atualizar defaults de loja_shipping_configs e RPCs SQL de frete para respeitar ambiente_global
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Reforço da função public.eh_super_admin_plataforma()
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.eh_super_admin_plataforma()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_email_admin TEXT;
    v_user_email TEXT;
    v_user_phone TEXT;
    v_digits_email TEXT;
    v_digits_phone TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN false;
    END IF;

    SELECT email_super_admin INTO v_email_admin
    FROM public.configuracoes_plataforma
    WHERE id = 1;

    v_email_admin := LOWER(TRIM(COALESCE(NULLIF(v_email_admin, ''), '5585997374372@hubi.app')));

    SELECT LOWER(TRIM(COALESCE(email, ''))), COALESCE(phone, '')
    INTO v_user_email, v_user_phone
    FROM auth.users
    WHERE id = v_uid;

    -- 1. Correspondência direta pelo e-mail canônico do Super Admin
    IF v_user_email <> '' AND (v_user_email = v_email_admin OR v_user_email = '5585997374372@hubi.app') THEN
        RETURN true;
    END IF;

    -- 2. Correspondência pelo telefone final 85997374372 (no prefixo do e-mail @hubi.app ou auth.users.phone)
    v_digits_email := REGEXP_REPLACE(SPLIT_PART(COALESCE(v_user_email, ''), '@', 1), '\D', '', 'g');
    v_digits_phone := REGEXP_REPLACE(COALESCE(v_user_phone, ''), '\D', '', 'g');

    IF RIGHT(v_digits_email, 11) = '85997374372' OR RIGHT(v_digits_phone, 11) = '85997374372' THEN
        RETURN true;
    END IF;

    RETURN false;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Chave Mestra ambiente_global e URL pública padrão em configuracoes_plataforma
-- ------------------------------------------------------------------------------
ALTER TABLE public.configuracoes_plataforma
  ADD COLUMN IF NOT EXISTS ambiente_global VARCHAR(20) NOT NULL DEFAULT 'production';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_configuracoes_plataforma_ambiente_global'
          AND conrelid = 'public.configuracoes_plataforma'::regclass
    ) THEN
        ALTER TABLE public.configuracoes_plataforma
          ADD CONSTRAINT chk_configuracoes_plataforma_ambiente_global
          CHECK (ambiente_global IN ('production', 'sandbox'));
    END IF;
END $$;

ALTER TABLE public.configuracoes_plataforma
  ALTER COLUMN url_publica_sistema SET DEFAULT 'https://rubi.ia.br';

UPDATE public.configuracoes_plataforma
SET
  ambiente_global = 'production',
  mp_ambiente = 'producao',
  url_publica_sistema = CASE
    WHEN url_publica_sistema IS NULL
      OR TRIM(url_publica_sistema) = ''
      OR LOWER(TRIM(url_publica_sistema)) LIKE '%hubi-studio.ai.studio%'
    THEN 'https://rubi.ia.br'
    ELSE TRIM(url_publica_sistema)
  END
WHERE id = 1;

COMMENT ON COLUMN public.configuracoes_plataforma.ambiente_global IS
  'Chave mestra única de ambiente controlada exclusivamente pelo Super Admin (production ou sandbox). Sincronizada automaticamente com mp_ambiente.';

CREATE OR REPLACE FUNCTION public.sincronizar_ambiente_global_plataforma()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.ambiente_global IS NULL THEN
            NEW.ambiente_global := CASE WHEN NEW.mp_ambiente = 'sandbox' THEN 'sandbox' ELSE 'production' END;
        END IF;
        NEW.mp_ambiente := CASE WHEN NEW.ambiente_global = 'sandbox' THEN 'sandbox' ELSE 'producao' END;
        RETURN NEW;
    END IF;

    IF NEW.ambiente_global IS DISTINCT FROM OLD.ambiente_global THEN
        NEW.mp_ambiente := CASE WHEN NEW.ambiente_global = 'sandbox' THEN 'sandbox' ELSE 'producao' END;
    ELSIF NEW.mp_ambiente IS DISTINCT FROM OLD.mp_ambiente THEN
        NEW.ambiente_global := CASE WHEN NEW.mp_ambiente = 'sandbox' THEN 'sandbox' ELSE 'production' END;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sincronizar_ambiente_global_plataforma ON public.configuracoes_plataforma;
CREATE TRIGGER trg_sincronizar_ambiente_global_plataforma
BEFORE INSERT OR UPDATE ON public.configuracoes_plataforma
FOR EACH ROW
EXECUTE FUNCTION public.sincronizar_ambiente_global_plataforma();

-- ------------------------------------------------------------------------------
-- 3. Nova Tabela Singleton Privada: public.plataforma_credenciais_privadas
--    (Totalmente isolada das honeypots api_keys_vault / system_master_config / tenant_admin_bypass)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plataforma_credenciais_privadas (
    id INTEGER PRIMARY KEY DEFAULT 1,

    -- Conjunto 1: Produção da Plataforma / Marketplaces
    mp_prod_public_key TEXT,
    mp_prod_access_token TEXT,
    mp_prod_webhook_secret TEXT,
    ml_prod_client_id TEXT,
    ml_prod_client_secret TEXT,
    shopee_prod_partner_id TEXT,
    shopee_prod_partner_key TEXT,

    -- Conjunto 2: Sandbox / Homologação (uso exclusivo em testes do Super Admin)
    mp_sandbox_public_key TEXT,
    mp_sandbox_access_token TEXT,
    mp_sandbox_webhook_secret TEXT,
    ml_sandbox_client_id TEXT,
    ml_sandbox_client_secret TEXT,
    shopee_sandbox_partner_id TEXT,
    shopee_sandbox_partner_key TEXT,
    uber_sandbox_client_id TEXT,
    uber_sandbox_client_secret TEXT,
    uber_sandbox_customer_id TEXT,
    melhor_envio_sandbox_token TEXT,

    -- Auditoria
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    atualizado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,

    CONSTRAINT chk_plataforma_credenciais_privadas_singleton CHECK (id = 1)
);

COMMENT ON TABLE public.plataforma_credenciais_privadas IS
  'Cofre relacional singleton (id=1) de credenciais privadas da plataforma Rubi (Produção e Sandbox). Acesso restrito a service_role e Super Admin.';

INSERT INTO public.plataforma_credenciais_privadas (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

UPDATE public.plataforma_credenciais_privadas pcp
SET
  mp_sandbox_public_key = COALESCE(pcp.mp_sandbox_public_key,
    CASE WHEN COALESCE(cp.mp_access_token, '') LIKE 'TEST-%' OR COALESCE(cp.mp_public_key, '') LIKE 'TEST-%' THEN cp.mp_public_key END),
  mp_sandbox_access_token = COALESCE(pcp.mp_sandbox_access_token,
    CASE WHEN COALESCE(cp.mp_access_token, '') LIKE 'TEST-%' THEN cp.mp_access_token END),
  mp_sandbox_webhook_secret = COALESCE(pcp.mp_sandbox_webhook_secret,
    CASE WHEN COALESCE(cp.mp_access_token, '') LIKE 'TEST-%' THEN cp.mp_webhook_secret END),
  mp_prod_public_key = COALESCE(pcp.mp_prod_public_key,
    CASE WHEN COALESCE(cp.mp_access_token, '') <> '' AND COALESCE(cp.mp_access_token, '') NOT LIKE 'TEST-%' THEN cp.mp_public_key END),
  mp_prod_access_token = COALESCE(pcp.mp_prod_access_token,
    CASE WHEN COALESCE(cp.mp_access_token, '') <> '' AND COALESCE(cp.mp_access_token, '') NOT LIKE 'TEST-%' THEN cp.mp_access_token END),
  mp_prod_webhook_secret = COALESCE(pcp.mp_prod_webhook_secret,
    CASE WHEN COALESCE(cp.mp_access_token, '') <> '' AND COALESCE(cp.mp_access_token, '') NOT LIKE 'TEST-%' THEN cp.mp_webhook_secret END)
FROM public.configuracoes_plataforma cp
WHERE pcp.id = 1 AND cp.id = 1;

-- ------------------------------------------------------------------------------
-- 4. Blindagem RLS Estrita em public.plataforma_credenciais_privadas
-- ------------------------------------------------------------------------------
REVOKE ALL ON TABLE public.plataforma_credenciais_privadas FROM PUBLIC;
REVOKE ALL ON TABLE public.plataforma_credenciais_privadas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plataforma_credenciais_privadas TO authenticated;
GRANT ALL ON TABLE public.plataforma_credenciais_privadas TO service_role;

ALTER TABLE public.plataforma_credenciais_privadas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_admin_select_credenciais_privadas" ON public.plataforma_credenciais_privadas;
DROP POLICY IF EXISTS "super_admin_insert_credenciais_privadas" ON public.plataforma_credenciais_privadas;
DROP POLICY IF EXISTS "super_admin_update_credenciais_privadas" ON public.plataforma_credenciais_privadas;
DROP POLICY IF EXISTS "super_admin_delete_credenciais_privadas" ON public.plataforma_credenciais_privadas;

CREATE POLICY "super_admin_select_credenciais_privadas"
ON public.plataforma_credenciais_privadas
FOR SELECT
TO authenticated
USING (public.eh_super_admin_plataforma());

CREATE POLICY "super_admin_insert_credenciais_privadas"
ON public.plataforma_credenciais_privadas
FOR INSERT
TO authenticated
WITH CHECK (public.eh_super_admin_plataforma());

CREATE POLICY "super_admin_update_credenciais_privadas"
ON public.plataforma_credenciais_privadas
FOR UPDATE
TO authenticated
USING (public.eh_super_admin_plataforma())
WITH CHECK (public.eh_super_admin_plataforma());

CREATE POLICY "super_admin_delete_credenciais_privadas"
ON public.plataforma_credenciais_privadas
FOR DELETE
TO authenticated
USING (public.eh_super_admin_plataforma());

-- ------------------------------------------------------------------------------
-- 5. Lojas em Produção por Padrão (loja_shipping_configs) + RPCs de Frete
-- ------------------------------------------------------------------------------
ALTER TABLE public.loja_shipping_configs
  ALTER COLUMN uber_sandbox_mode SET DEFAULT false,
  ALTER COLUMN melhor_envio_sandbox_mode SET DEFAULT false;

UPDATE public.loja_shipping_configs
SET
  uber_sandbox_mode = false,
  melhor_envio_sandbox_mode = false
WHERE uber_sandbox_mode IS DISTINCT FROM false
   OR melhor_envio_sandbox_mode IS DISTINCT FROM false;

-- 5.1 Cotação Melhor Envio via RPC respeitando ambiente_global
CREATE OR REPLACE FUNCTION public.cotar_frete_melhor_envio_rpc(
    p_loja_id UUID,
    p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
SET statement_timeout TO '30s'
AS $$
DECLARE
    v_token_loja TEXT;
    v_token_sandbox TEXT;
    v_token TEXT;
    v_sandbox BOOLEAN := false;
    v_url TEXT;
    v_response extensions.http_response;
    v_json JSONB;
BEGIN
    PERFORM set_config('http.timeout_msec', '20000', true);

    SELECT COALESCE(ambiente_global = 'sandbox', false)
    INTO v_sandbox
    FROM public.configuracoes_plataforma
    WHERE id = 1;

    SELECT melhor_envio_token
    INTO v_token_loja
    FROM public.loja_shipping_configs
    WHERE loja_id = p_loja_id;

    IF v_sandbox THEN
        SELECT melhor_envio_sandbox_token
        INTO v_token_sandbox
        FROM public.plataforma_credenciais_privadas
        WHERE id = 1;

        v_token := NULLIF(TRIM(COALESCE(v_token_sandbox, '')), '');
        IF v_token IS NULL THEN
            v_token := NULLIF(TRIM(COALESCE(v_token_loja, '')), '');
        END IF;
        v_url := 'https://sandbox.melhorenvio.com.br/api/v2/me/shipment/calculate';
    ELSE
        v_token := NULLIF(TRIM(COALESCE(v_token_loja, '')), '');
        v_url := 'https://melhorenvio.com.br/api/v2/me/shipment/calculate';
    END IF;

    IF v_token IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Token do Melhor Envio não configurado para esta loja.'
        );
    END IF;

    SELECT * INTO v_response FROM extensions.http((
        'POST',
        v_url,
        ARRAY[
            extensions.http_header('Accept', 'application/json'),
            extensions.http_header('Content-Type', 'application/json'),
            extensions.http_header('Authorization', 'Bearer ' || v_token),
            extensions.http_header('User-Agent', 'Rubi Sistema (suporte@rubi.ia.br)')
        ],
        'application/json',
        p_payload::TEXT
    )::extensions.http_request);

    BEGIN
        v_json := v_response.content::JSONB;
        RETURN jsonb_build_object(
            'sucesso', (v_response.status >= 200 AND v_response.status < 300),
            'status', v_response.status,
            'dados', v_json
        );
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'status', v_response.status,
            'erro', 'Resposta não JSON do Melhor Envio.'
        );
    END;

EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'sucesso', false,
        'erro', 'Erro ao executar cotação no Melhor Envio.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cotar_frete_melhor_envio_rpc(UUID, JSONB) TO anon, authenticated, service_role;

-- 5.2 Cotação Uber Direct via RPC respeitando ambiente_global
CREATE OR REPLACE FUNCTION public.cotar_frete_uber_rpc(
    p_loja_id UUID,
    p_pickup_address TEXT,
    p_dropoff_address TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
SET statement_timeout TO '30s'
AS $$
DECLARE
    v_client_id_loja TEXT;
    v_client_secret_loja TEXT;
    v_customer_id_loja TEXT;
    v_client_id_sandbox TEXT;
    v_client_secret_sandbox TEXT;
    v_customer_id_sandbox TEXT;
    v_client_id TEXT;
    v_client_secret TEXT;
    v_customer_id TEXT;
    v_sandbox BOOLEAN := false;
    v_token_url TEXT := 'https://login.uber.com/oauth/v2/token';
    v_quote_url TEXT;
    v_token_res extensions.http_response;
    v_quote_res extensions.http_response;
    v_token_json JSONB;
    v_quote_json JSONB;
    v_access_token TEXT;
    v_body TEXT;
    v_quote_payload JSONB;
BEGIN
    PERFORM set_config('http.timeout_msec', '20000', true);

    SELECT COALESCE(ambiente_global = 'sandbox', false)
    INTO v_sandbox
    FROM public.configuracoes_plataforma
    WHERE id = 1;

    SELECT uber_client_id, uber_client_secret, uber_customer_id
    INTO v_client_id_loja, v_client_secret_loja, v_customer_id_loja
    FROM public.loja_shipping_configs
    WHERE loja_id = p_loja_id;

    IF v_sandbox THEN
        SELECT uber_sandbox_client_id, uber_sandbox_client_secret, uber_sandbox_customer_id
        INTO v_client_id_sandbox, v_client_secret_sandbox, v_customer_id_sandbox
        FROM public.plataforma_credenciais_privadas
        WHERE id = 1;

        v_client_id := COALESCE(NULLIF(TRIM(v_client_id_sandbox), ''), NULLIF(TRIM(v_client_id_loja), ''));
        v_client_secret := COALESCE(NULLIF(TRIM(v_client_secret_sandbox), ''), NULLIF(TRIM(v_client_secret_loja), ''));
        v_customer_id := COALESCE(NULLIF(TRIM(v_customer_id_sandbox), ''), NULLIF(TRIM(v_customer_id_loja), ''));
    ELSE
        v_client_id := NULLIF(TRIM(v_client_id_loja), '');
        v_client_secret := NULLIF(TRIM(v_client_secret_loja), '');
        v_customer_id := NULLIF(TRIM(v_customer_id_loja), '');
    END IF;

    IF v_client_id IS NULL OR v_client_secret IS NULL OR v_customer_id IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Credenciais Uber Direct não configuradas na loja.'
        );
    END IF;

    v_body := 'client_id=' || trim(v_client_id) ||
              '&client_secret=' || trim(v_client_secret) ||
              '&grant_type=client_credentials&scope=eats.deliveries';

    SELECT * INTO v_token_res FROM extensions.http((
        'POST',
        v_token_url,
        ARRAY[
            extensions.http_header('Content-Type', 'application/x-www-form-urlencoded')
        ],
        'application/x-www-form-urlencoded',
        v_body
    )::extensions.http_request);

    IF v_token_res.status != 200 THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'status', v_token_res.status,
            'erro', 'Falha na autenticação OAuth2 com a Uber Direct.'
        );
    END IF;

    v_token_json := v_token_res.content::JSONB;
    v_access_token := v_token_json->>'access_token';

    IF v_access_token IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Token de acesso não retornado pela Uber Direct.'
        );
    END IF;

    IF v_sandbox THEN
        v_quote_url := 'https://sandbox-api.uber.com/v1/customers/' || trim(v_customer_id) || '/delivery_quotes';
    ELSE
        v_quote_url := 'https://api.uber.com/v1/customers/' || trim(v_customer_id) || '/delivery_quotes';
    END IF;

    v_quote_payload := jsonb_build_object(
        'pickup_address', p_pickup_address,
        'dropoff_address', p_dropoff_address
    );

    SELECT * INTO v_quote_res FROM extensions.http((
        'POST',
        v_quote_url,
        ARRAY[
            extensions.http_header('Accept', 'application/json'),
            extensions.http_header('Content-Type', 'application/json'),
            extensions.http_header('Authorization', 'Bearer ' || v_access_token)
        ],
        'application/json',
        v_quote_payload::TEXT
    )::extensions.http_request);

    BEGIN
        v_quote_json := v_quote_res.content::JSONB;
        RETURN jsonb_build_object(
            'sucesso', (v_quote_res.status >= 200 AND v_quote_res.status < 300),
            'status', v_quote_res.status,
            'dados', v_quote_json
        );
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'status', v_quote_res.status,
            'erro', 'Resposta da Uber não pôde ser convertida em JSON.'
        );
    END;

EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'sucesso', false,
        'erro', 'Erro ao executar cotação na Uber Direct.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.cotar_frete_uber_rpc(UUID, TEXT, TEXT) TO anon, authenticated, service_role;

-- 5.3 Despacho Melhor Envio via RPC respeitando ambiente_global
CREATE OR REPLACE FUNCTION public.despachar_melhor_envio_rpc(
    p_loja_id UUID,
    p_pedido_id UUID,
    p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
SET statement_timeout TO '60s'
AS $$
DECLARE
    v_token_loja TEXT;
    v_token_sandbox TEXT;
    v_token TEXT;
    v_sandbox BOOLEAN := false;
    v_base_url TEXT;
    v_response extensions.http_response;
    v_cart_json JSONB;
    v_order_id TEXT;
    v_checkout_res extensions.http_response;
    v_tracking TEXT;
    v_url_etiqueta TEXT;
    v_url_rastreio TEXT;
    v_now TIMESTAMPTZ := clock_timestamp();
BEGIN
    PERFORM set_config('http.timeout_msec', '30000', true);

    SELECT COALESCE(ambiente_global = 'sandbox', false)
    INTO v_sandbox
    FROM public.configuracoes_plataforma
    WHERE id = 1;

    SELECT melhor_envio_token
    INTO v_token_loja
    FROM public.loja_shipping_configs
    WHERE loja_id = p_loja_id;

    IF v_sandbox THEN
        SELECT melhor_envio_sandbox_token
        INTO v_token_sandbox
        FROM public.plataforma_credenciais_privadas
        WHERE id = 1;

        v_token := COALESCE(NULLIF(TRIM(v_token_sandbox), ''), NULLIF(TRIM(v_token_loja), ''));
        v_base_url := 'https://sandbox.melhorenvio.com.br';
    ELSE
        v_token := NULLIF(TRIM(v_token_loja), '');
        v_base_url := 'https://melhorenvio.com.br';
    END IF;

    IF v_token IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Token do Melhor Envio não configurado para esta loja.'
        );
    END IF;

    -- 1. Inserção no Carrinho (POST /api/v2/me/cart)
    SELECT * INTO v_response FROM extensions.http((
        'POST',
        v_base_url || '/api/v2/me/cart',
        ARRAY[
            extensions.http_header('Accept', 'application/json'),
            extensions.http_header('Content-Type', 'application/json'),
            extensions.http_header('Authorization', 'Bearer ' || v_token),
            extensions.http_header('User-Agent', 'Rubi Sistema (suporte@rubi.ia.br)')
        ],
        'application/json',
        p_payload::TEXT
    )::extensions.http_request);

    IF v_response.status < 200 OR v_response.status >= 300 THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'status', v_response.status,
            'erro', 'Erro ao adicionar envio ao carrinho do Melhor Envio.'
        );
    END IF;

    BEGIN
        v_cart_json := v_response.content::JSONB;
        v_order_id := v_cart_json->>'id';
    EXCEPTION WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Resposta inválida do Melhor Envio ao criar ordem no carrinho.'
        );
    END;

    IF v_order_id IS NULL OR trim(v_order_id) = '' THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Melhor Envio não retornou o ID da ordem criada.'
        );
    END IF;

    -- 2. Checkout / Compra da Etiqueta (POST /api/v2/me/shipment/checkout)
    SELECT * INTO v_checkout_res FROM extensions.http((
        'POST',
        v_base_url || '/api/v2/me/shipment/checkout',
        ARRAY[
            extensions.http_header('Accept', 'application/json'),
            extensions.http_header('Content-Type', 'application/json'),
            extensions.http_header('Authorization', 'Bearer ' || v_token),
            extensions.http_header('User-Agent', 'Rubi Sistema (suporte@rubi.ia.br)')
        ],
        'application/json',
        jsonb_build_object('orders', jsonb_build_array(v_order_id))::TEXT
    )::extensions.http_request);

    -- 3. Geração da Etiqueta (POST /api/v2/me/shipment/generate)
    PERFORM extensions.http((
        'POST',
        v_base_url || '/api/v2/me/shipment/generate',
        ARRAY[
            extensions.http_header('Accept', 'application/json'),
            extensions.http_header('Content-Type', 'application/json'),
            extensions.http_header('Authorization', 'Bearer ' || v_token),
            extensions.http_header('User-Agent', 'Rubi Sistema (suporte@rubi.ia.br)')
        ],
        'application/json',
        jsonb_build_object('orders', jsonb_build_array(v_order_id))::TEXT
    )::extensions.http_request);

    v_tracking := COALESCE(v_cart_json->>'tracking', v_cart_json->>'protocol', v_order_id);
    v_url_rastreio := 'https://melhorrastreio.com.br/rastreio/' || v_tracking;
    v_url_etiqueta := v_base_url || '/painel/envios';

    IF p_pedido_id IS NOT NULL THEN
        UPDATE public.pedido_entregas
        SET codigo_rastreio = v_tracking,
            link_rastreio = v_url_rastreio,
            link_etiqueta = v_url_etiqueta,
            status_envio = 'despachado',
            despachado_em = v_now,
            atualizado_em = v_now
        WHERE pedido_id = p_pedido_id;

        UPDATE public.pedidos
        SET status = CASE WHEN status = 'concluido' THEN 'concluido' WHEN status = 'cancelado' THEN 'cancelado' ELSE 'enviado' END,
            codigo_rastreio = v_tracking,
            link_rastreio = v_url_rastreio,
            despachado_em = v_now,
            atualizado_em = v_now
        WHERE id = p_pedido_id;
    END IF;

    RETURN jsonb_build_object(
        'sucesso', true,
        'ordem_id', v_order_id,
        'codigo_rastreio', v_tracking,
        'link_rastreio', v_url_rastreio,
        'link_etiqueta', v_url_etiqueta
    );

EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
        'sucesso', false,
        'erro', 'Exceção ao despachar no Melhor Envio.'
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.despachar_melhor_envio_rpc(UUID, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.despachar_melhor_envio_rpc(UUID, UUID, JSONB) TO service_role;

COMMIT;
