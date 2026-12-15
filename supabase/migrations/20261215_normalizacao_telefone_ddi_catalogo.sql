-- =============================================================================
-- MIGRATION: 20261215_normalizacao_telefone_ddi_catalogo.sql
-- Blindagem de normalização de telefone/WhatsApp com DDI 55 e unificação de
-- busca/cadastro/autenticação de clientes no Catálogo Online.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. FUNÇÃO CANÔNICA IMMUTABLE: public.normalizar_telefone_com_ddi
-- Remove DDI 55 duplicado (5555... -> 55...) e evita prefixação dupla validando
-- que o DDD brasileiro não inicia com 55 (DDD 55 inexistente no Brasil).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalizar_telefone_com_ddi(tel TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  digitos TEXT;
BEGIN
  IF tel IS NULL OR trim(tel) = '' THEN
    RETURN NULL;
  END IF;

  digitos := regexp_replace(tel, '\D', '', 'g');
  IF digitos = '' THEN
    RETURN NULL;
  END IF;

  -- Remove DDI 55 duplicado (ex.: 555585999997000 -> 5585999997000)
  WHILE digitos LIKE '5555%' AND length(digitos) >= 12 LOOP
    digitos := substr(digitos, 3);
  END LOOP;

  -- Já contém DDI 55 único e 10 ou 11 dígitos nacionais (total 12 ou 13)
  IF length(digitos) IN (12, 13) AND digitos LIKE '55%' THEN
    RETURN digitos;
  END IF;

  -- Possui 10 ou 11 dígitos (DDD + número): prefixa 55 somente se não iniciar com DDD 55 (inexistente no Brasil)
  IF length(digitos) IN (10, 11) THEN
    IF substr(digitos, 1, 2) <> '55' THEN
      RETURN '55' || digitos;
    END IF;
    RETURN digitos;
  END IF;

  RETURN digitos;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. RPC DE VERIFICAÇÃO PREVENTIVA DE TELEFONE NO CATÁLOGO (SEM EXPOR PII)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.rpc_verificar_cliente_catalogo_por_telefone(uuid, text);

CREATE OR REPLACE FUNCTION public.rpc_verificar_cliente_catalogo_por_telefone(
  p_loja_id uuid,
  p_telefone text
)
RETURNS TABLE (
  existe boolean,
  primeiro_nome text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, security_audit
AS $$
DECLARE
  v_tel_norm text;
  v_cli record;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.routines
    WHERE routine_schema = 'security_audit'
      AND routine_name = 'ator_esta_bloqueado'
  ) THEN
    IF security_audit.ator_esta_bloqueado() THEN
      RETURN QUERY SELECT false, NULL::text;
      RETURN;
    END IF;
  END IF;

  IF p_loja_id IS NULL THEN
    RETURN QUERY SELECT false, NULL::text;
    RETURN;
  END IF;

  v_tel_norm := public.normalizar_telefone_com_ddi(p_telefone);
  IF v_tel_norm IS NULL OR length(v_tel_norm) < 10 THEN
    RETURN QUERY SELECT false, NULL::text;
    RETURN;
  END IF;

  SELECT c.id, c.nome
  INTO v_cli
  FROM public.clientes c
  WHERE c.loja_id = p_loja_id
    AND (
      public.normalizar_telefone_com_ddi(c.telefone) = v_tel_norm
      OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_norm
    )
  ORDER BY c.criado_em ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::text;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    true,
    NULLIF(split_part(trim(COALESCE(v_cli.nome, 'Cliente')), ' ', 1), '')::text;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_verificar_cliente_catalogo_por_telefone(uuid, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. RPC DE AUTENTICAÇÃO DO CLIENTE DO CATÁLOGO (UNIFICADA VIA normalizar_telefone_com_ddi)
-- Localiza inclusive clientes pré-cadastrados pelo PDV com/sem DDI ou máscara.
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.rpc_autenticar_cliente_catalogo(uuid, text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.rpc_autenticar_cliente_catalogo(
  p_loja_id uuid,
  p_tel_ddi text,
  p_tel_sem_ddi text,
  p_hash_ddi text,
  p_hash_sem_ddi text,
  p_senha_legado text
)
RETURNS TABLE (
  sucesso boolean,
  mensagem text,
  id uuid,
  loja_id uuid,
  nome text,
  telefone text,
  whatsapp text,
  email text,
  numero_documento text,
  tabela_preco_padrao text,
  endereco_principal text,
  endereco_secundario text,
  saldo_devedor_fiado numeric,
  limite_credito numeric,
  permite_fiado boolean,
  data_aniversario date,
  observacoes text,
  permite_caderneta boolean,
  limite_caderneta numeric,
  saldo_devedor_caderneta numeric,
  dia_vencimento_caderneta integer,
  ciclo_caderneta text,
  dia_semana_caderneta integer,
  dia_vencimento_2_caderneta integer,
  criado_em timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, security_audit
AS $$
DECLARE
  v_cli record;
  v_tel_norm text;
  v_tel_sem_ddi text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.routines
    WHERE routine_schema = 'security_audit'
      AND routine_name = 'ator_esta_bloqueado'
  ) THEN
    IF security_audit.ator_esta_bloqueado() THEN
      RETURN QUERY SELECT
        false, 'Operação bloqueada por política de segurança.'::text,
        NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text,
        NULL::text, NULL::text, NULL::text, NULL::text, NULL::numeric, NULL::numeric,
        NULL::boolean, NULL::date, NULL::text, NULL::boolean, NULL::numeric,
        NULL::numeric, NULL::integer, NULL::text, NULL::integer, NULL::integer, NULL::timestamptz;
      RETURN;
    END IF;
  END IF;

  IF p_loja_id IS NULL THEN
    RETURN QUERY SELECT
      false, 'Identificador da loja é obrigatório.'::text,
      NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text,
      NULL::text, NULL::text, NULL::text, NULL::text, NULL::numeric, NULL::numeric,
      NULL::boolean, NULL::date, NULL::text, NULL::boolean, NULL::numeric,
      NULL::numeric, NULL::integer, NULL::text, NULL::integer, NULL::integer, NULL::timestamptz;
    RETURN;
  END IF;

  v_tel_norm := public.normalizar_telefone_com_ddi(COALESCE(NULLIF(TRIM(p_tel_ddi), ''), p_tel_sem_ddi));
  v_tel_sem_ddi := CASE
    WHEN v_tel_norm IS NOT NULL AND v_tel_norm LIKE '55%' AND length(v_tel_norm) IN (12, 13)
      THEN substr(v_tel_norm, 3)
    ELSE COALESCE(NULLIF(TRIM(p_tel_sem_ddi), ''), v_tel_norm)
  END;

  SELECT *
  INTO v_cli
  FROM public.clientes c
  WHERE c.loja_id = p_loja_id
    AND (
      (v_tel_norm IS NOT NULL AND (
        public.normalizar_telefone_com_ddi(c.telefone) = v_tel_norm
        OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_norm
      ))
      OR c.telefone IN (v_tel_norm, v_tel_sem_ddi, p_tel_ddi, p_tel_sem_ddi)
      OR c.whatsapp IN (v_tel_norm, v_tel_sem_ddi, p_tel_ddi, p_tel_sem_ddi)
    )
  ORDER BY c.criado_em ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_cli.senha_hash IS NULL OR TRIM(v_cli.senha_hash) = '' THEN
    UPDATE public.clientes
    SET
      senha_hash = p_hash_ddi,
      telefone = COALESCE(v_tel_norm, p_tel_ddi),
      whatsapp = COALESCE(v_tel_norm, p_tel_ddi),
      email = CASE WHEN email LIKE '%@hubi.app%' THEN NULL ELSE email END
    WHERE public.clientes.id = v_cli.id
      AND public.clientes.loja_id = p_loja_id;

    v_cli.telefone := COALESCE(v_tel_norm, p_tel_ddi);
    v_cli.whatsapp := COALESCE(v_tel_norm, p_tel_ddi);
    IF v_cli.email LIKE '%@hubi.app%' THEN
      v_cli.email := NULL;
    END IF;
  ELSIF v_cli.senha_hash NOT IN (p_hash_ddi, p_hash_sem_ddi, COALESCE(p_senha_legado, '')) THEN
    RETURN QUERY SELECT
      false, 'Senha incorreta. Verifique e tente novamente.'::text,
      NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text,
      NULL::text, NULL::text, NULL::text, NULL::text, NULL::numeric, NULL::numeric,
      NULL::boolean, NULL::date, NULL::text, NULL::boolean, NULL::numeric,
      NULL::numeric, NULL::integer, NULL::text, NULL::integer, NULL::integer, NULL::timestamptz;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    true,
    'Autenticado com sucesso.'::text,
    v_cli.id,
    v_cli.loja_id,
    v_cli.nome::text,
    v_cli.telefone::text,
    v_cli.whatsapp::text,
    v_cli.email::text,
    v_cli.numero_documento::text,
    v_cli.tabela_preco_padrao::text,
    v_cli.endereco_principal::text,
    v_cli.endereco_secundario::text,
    v_cli.saldo_devedor_fiado,
    v_cli.limite_credito,
    v_cli.permite_fiado,
    v_cli.data_aniversario,
    v_cli.observacoes::text,
    v_cli.permite_caderneta,
    v_cli.limite_caderneta,
    v_cli.saldo_devedor_caderneta,
    v_cli.dia_vencimento_caderneta::integer,
    v_cli.ciclo_caderneta::text,
    v_cli.dia_semana_caderneta,
    v_cli.dia_vencimento_2_caderneta,
    v_cli.criado_em;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_autenticar_cliente_catalogo(uuid, text, text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. FUNÇÃO SEGURA salvar_cliente_catalogo COM DEDUPLICAÇÃO POR TELEFONE NORMALIZADO
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.salvar_cliente_catalogo(
    p_loja_id UUID,
    p_nome TEXT,
    p_telefone TEXT,
    p_email TEXT DEFAULT NULL,
    p_cpf_cnpj TEXT DEFAULT NULL,
    p_aniversario DATE DEFAULT NULL,
    p_endereco TEXT DEFAULT NULL,
    p_cliente_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cliente_id UUID;
    v_cliente JSONB;
    v_tel_norm TEXT;
    v_tel_final TEXT;
BEGIN
    v_tel_norm := public.normalizar_telefone_com_ddi(p_telefone);
    v_tel_final := COALESCE(v_tel_norm, NULLIF(TRIM(p_telefone), ''));

    IF p_cliente_id IS NOT NULL THEN
        UPDATE public.clientes
        SET
            nome = TRIM(p_nome),
            telefone = COALESCE(v_tel_final, telefone),
            whatsapp = COALESCE(v_tel_final, whatsapp),
            email = COALESCE(NULLIF(TRIM(p_email), ''), email),
            numero_documento = COALESCE(NULLIF(TRIM(p_cpf_cnpj), ''), numero_documento),
            data_aniversario = COALESCE(p_aniversario, data_aniversario),
            endereco_principal = COALESCE(NULLIF(TRIM(p_endereco), ''), endereco_principal),
            atualizado_em = NOW()
        WHERE id = p_cliente_id AND loja_id = p_loja_id
        RETURNING id INTO v_cliente_id;
    END IF;

    IF v_cliente_id IS NULL AND v_tel_norm IS NOT NULL THEN
        SELECT c.id INTO v_cliente_id
        FROM public.clientes c
        WHERE c.loja_id = p_loja_id
          AND (
            public.normalizar_telefone_com_ddi(c.telefone) = v_tel_norm
            OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_norm
          )
        ORDER BY c.criado_em ASC
        LIMIT 1;

        IF v_cliente_id IS NOT NULL THEN
            UPDATE public.clientes
            SET
                nome = COALESCE(NULLIF(TRIM(p_nome), ''), nome),
                telefone = v_tel_final,
                whatsapp = v_tel_final,
                email = COALESCE(NULLIF(TRIM(p_email), ''), email),
                numero_documento = COALESCE(NULLIF(TRIM(p_cpf_cnpj), ''), numero_documento),
                data_aniversario = COALESCE(p_aniversario, data_aniversario),
                endereco_principal = COALESCE(NULLIF(TRIM(p_endereco), ''), endereco_principal),
                atualizado_em = NOW()
            WHERE id = v_cliente_id AND loja_id = p_loja_id;
        END IF;
    END IF;

    IF v_cliente_id IS NULL THEN
        INSERT INTO public.clientes (
            loja_id,
            nome,
            telefone,
            whatsapp,
            email,
            numero_documento,
            data_aniversario,
            endereco_principal,
            tabela_preco_padrao
        )
        VALUES (
            p_loja_id,
            TRIM(p_nome),
            v_tel_final,
            v_tel_final,
            NULLIF(TRIM(p_email), ''),
            NULLIF(TRIM(p_cpf_cnpj), ''),
            p_aniversario,
            NULLIF(TRIM(p_endereco), ''),
            'varejo'
        )
        RETURNING id INTO v_cliente_id;
    END IF;

    SELECT jsonb_build_object(
        'id', c.id,
        'loja_id', c.loja_id,
        'nome', c.nome,
        'telefone', c.telefone,
        'whatsapp', c.whatsapp,
        'email', c.email,
        'numero_documento', c.numero_documento,
        'tabela_preco_padrao', c.tabela_preco_padrao,
        'endereco_principal', c.endereco_principal,
        'endereco_secundario', c.endereco_secundario,
        'saldo_devedor_fiado', c.saldo_devedor_fiado,
        'limite_credito', c.limite_credito,
        'permite_fiado', c.permite_fiado,
        'data_aniversario', c.data_aniversario,
        'observacoes', c.observacoes,
        'permite_caderneta', c.permite_caderneta,
        'limite_caderneta', c.limite_caderneta,
        'saldo_devedor_caderneta', c.saldo_devedor_caderneta,
        'dia_vencimento_caderneta', c.dia_vencimento_caderneta,
        'ciclo_caderneta', c.ciclo_caderneta,
        'dia_semana_caderneta', c.dia_semana_caderneta,
        'dia_vencimento_2_caderneta', c.dia_vencimento_2_caderneta,
        'criado_em', c.criado_em
    )
    INTO v_cliente
    FROM public.clientes c
    WHERE c.id = v_cliente_id;

    RETURN jsonb_build_object('sucesso', true, 'cliente_id', v_cliente_id, 'cliente', v_cliente);
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('sucesso', false, 'erro', 'Não foi possível salvar os dados do cliente.');
END;
$$;

GRANT EXECUTE ON FUNCTION public.salvar_cliente_catalogo(UUID, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, UUID) TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. RPC rpc_criar_pedido_catalogo_seguro COM NORMALIZAÇÃO E VÍNCULO AUTOMÁTICO
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.rpc_criar_pedido_catalogo_seguro(
  uuid, uuid[], uuid[], numeric[], uuid, text, uuid, uuid, numeric, numeric,
  boolean, text, text, boolean, text, date, text, text, text, text, text,
  text, text, text, text, timestamptz
);

CREATE OR REPLACE FUNCTION public.rpc_criar_pedido_catalogo_seguro(
  p_loja_id uuid,
  p_produto_ids uuid[],
  p_variacao_ids uuid[],
  p_quantidades numeric[],
  p_cliente_id uuid DEFAULT NULL,
  p_tabela_preco_solicitada text DEFAULT 'varejo',
  p_cupom_id uuid DEFAULT NULL,
  p_forma_entrega_id uuid DEFAULT NULL,
  p_valor_frete numeric DEFAULT 0,
  p_valor_taxa_domicilio numeric DEFAULT 0,
  p_levar_produto_no_atendimento boolean DEFAULT false,
  p_status_pagamento text DEFAULT 'aguardando_pagamento',
  p_forma_pagamento_catalogo text DEFAULT 'a_combinar',
  p_eh_venda_caderneta boolean DEFAULT false,
  p_ciclo_referencia_caderneta text DEFAULT NULL,
  p_data_vencimento_fiado date DEFAULT NULL,
  p_endereco_entrega text DEFAULT NULL,
  p_observacoes text DEFAULT NULL,
  p_nome_transportadora text DEFAULT NULL,
  p_servico_correios text DEFAULT NULL,
  p_tipo_operacao text DEFAULT 'entrega',
  p_cliente_nome_avulso text DEFAULT NULL,
  p_cliente_telefone_avulso text DEFAULT NULL,
  p_cliente_documento_avulso text DEFAULT NULL,
  p_cliente_email_avulso text DEFAULT NULL,
  p_data_venda timestamptz DEFAULT now()
)
RETURNS TABLE (
  pedido_id uuid,
  numero_pedido bigint,
  subtotal numeric,
  valor_desconto numeric,
  valor_frete numeric,
  valor_total numeric,
  itens_ids uuid[]
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, security_audit
AS $$
DECLARE
  v_loja record;
  v_prod public.produtos%ROWTYPE;
  v_var public.variacoes_produto%ROWTYPE;
  v_cupom public.cupons%ROWTYPE;
  v_forma_entrega public.formas_entrega%ROWTYPE;
  v_qtd_itens integer;
  v_idx integer;
  v_prod_id uuid;
  v_var_id uuid;
  v_qtd numeric;
  v_tabela_efetiva text;
  v_tabela_item text;
  v_atacado_ativo boolean;
  v_distribuidor_ativo boolean;
  v_criterio_atacado text;
  v_criterio_auto text;
  v_desc_atacado numeric(12,2) := 0;
  v_desc_auto numeric(12,2) := 0;
  v_qtd_min_atacado numeric(12,3) := 0;
  v_val_min_atacado numeric(12,2) := 0;
  v_sku_min_atacado numeric(12,3) := 0;
  v_qtd_min_auto numeric(12,3) := 0;
  v_val_min_auto numeric(12,2) := 0;
  v_sku_min_auto numeric(12,3) := 0;
  v_total_varejo numeric(12,2) := 0;
  v_total_pecas numeric(12,3) := 0;
  v_algum_sku_atacado boolean := false;
  v_algum_sku_auto boolean := false;
  v_elegivel_atacado boolean := false;
  v_elegivel_auto boolean := false;
  v_min_sku_item_atacado numeric(12,3) := 0;
  v_min_sku_item_auto numeric(12,3) := 0;
  v_preco_varejo numeric(12,2);
  v_preco_promo numeric(12,2);
  v_preco_explicit numeric(12,2);
  v_preco_unitario numeric(12,2);
  v_preco_custo numeric(12,2);
  v_subtotal_item numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_desconto_cupom numeric(12,2) := 0;
  v_cupom_codigo text := NULL;
  v_cupom_id_valido uuid := NULL;
  v_frete_gratis_cupom boolean := false;
  v_elegivel_frete_gratis_loja boolean := false;
  v_valor_frete numeric(12,2) := 0;
  v_valor_taxa_dom numeric(12,2) := 0;
  v_valor_total numeric(12,2) := 0;
  v_pedido_id uuid;
  v_numero_pedido bigint;
  v_item_id uuid;
  v_itens_ids uuid[] := ARRAY[]::uuid[];
  v_status_pagamento_seguro text;
  v_tipo_unidade text;
  v_unidade_medida text;
  v_eh_kg boolean;
  v_rotulo_variacao text;
  v_data_op timestamptz := COALESCE(p_data_venda, now());
  v_tel_avulso_norm text;
  v_cliente_id_efetivo uuid;
BEGIN
  -- 1. Guarda de bloqueio Honeypot / Anti-REA
  IF EXISTS (
    SELECT 1
    FROM information_schema.routines
    WHERE routine_schema = 'security_audit'
      AND routine_name = 'ator_esta_bloqueado'
  ) THEN
    IF security_audit.ator_esta_bloqueado() THEN
      RAISE EXCEPTION 'Operação bloqueada por política de segurança.';
    END IF;
  END IF;

  IF p_loja_id IS NULL THEN
    RAISE EXCEPTION 'Identificador da loja é obrigatório.';
  END IF;

  -- Normalização de telefone e vinculação automática a cliente já existente na loja
  v_tel_avulso_norm := public.normalizar_telefone_com_ddi(p_cliente_telefone_avulso);
  v_cliente_id_efetivo := p_cliente_id;
  IF v_cliente_id_efetivo IS NULL AND v_tel_avulso_norm IS NOT NULL AND length(v_tel_avulso_norm) >= 10 THEN
    SELECT c.id INTO v_cliente_id_efetivo
    FROM public.clientes c
    WHERE c.loja_id = p_loja_id
      AND (
        public.normalizar_telefone_com_ddi(c.telefone) = v_tel_avulso_norm
        OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_avulso_norm
      )
    ORDER BY c.criado_em ASC
    LIMIT 1;
  END IF;

  -- 2. Validação da loja, catálogo ativo e regras relacionais de precificação
  SELECT
    l.id,
    l.aceita_pedidos_online,
    l.tipos_venda,
    l.frete_gratis_ativo,
    l.frete_gratis_valor_minimo,
    l.desconto_padrao_atacado_percentual,
    l.tipo_minimo_padrao_atacado,
    l.qtd_minima_padrao_atacado,
    l.valor_minimo_padrao_atacado,
    l.qtd_minima_sku_padrao_atacado,
    l.desconto_padrao_autoatacado_percentual,
    l.tipo_minimo_padrao_autoatacado,
    l.qtd_minima_padrao_autoatacado,
    l.valor_minimo_padrao_autoatacado,
    l.qtd_minima_sku_padrao_autoatacado
  INTO v_loja
  FROM public.lojas l
  WHERE l.id = p_loja_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loja não localizada.';
  END IF;

  IF COALESCE(v_loja.aceita_pedidos_online, true) = false THEN
    RAISE EXCEPTION 'Esta loja não está aceitando pedidos online no momento.';
  END IF;

  -- 3. Validação estrutural dos arrays de itens
  v_qtd_itens := COALESCE(array_length(p_produto_ids, 1), 0);
  IF v_qtd_itens <= 0 THEN
    RAISE EXCEPTION 'O carrinho precisa conter ao menos um item válido.';
  END IF;

  IF COALESCE(array_length(p_variacao_ids, 1), 0) <> v_qtd_itens
     OR COALESCE(array_length(p_quantidades, 1), 0) <> v_qtd_itens THEN
    RAISE EXCEPTION 'Parâmetros inconsistentes para os itens do pedido.';
  END IF;

  -- Determina modalidades comerciais ativas e normaliza critérios estritamente (> 0)
  v_atacado_ativo := COALESCE((v_loja.tipos_venda->>'atacado')::boolean, false);
  v_distribuidor_ativo := COALESCE(
    (v_loja.tipos_venda->>'distribuidor')::boolean,
    (v_loja.tipos_venda->>'autoatacado')::boolean,
    false
  );

  v_desc_atacado := GREATEST(COALESCE(v_loja.desconto_padrao_atacado_percentual, 0), 0);
  v_qtd_min_atacado := GREATEST(COALESCE(v_loja.qtd_minima_padrao_atacado, 0), 0);
  v_val_min_atacado := GREATEST(COALESCE(v_loja.valor_minimo_padrao_atacado, 0), 0);
  v_sku_min_atacado := GREATEST(COALESCE(v_loja.qtd_minima_sku_padrao_atacado, 0), 0);

  v_criterio_atacado := CASE
    WHEN NOT v_atacado_ativo THEN NULL
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_atacado, '')) IN ('quantidade', 'quantidade_total') THEN
      CASE WHEN v_qtd_min_atacado > 0 THEN 'quantidade' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_atacado, '')) = 'valor' THEN
      CASE WHEN v_val_min_atacado > 0 THEN 'valor' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_atacado, '')) = 'minimo_sku' THEN 'minimo_sku'
    WHEN v_val_min_atacado > 0 THEN 'valor'
    WHEN v_qtd_min_atacado > 0 THEN 'quantidade'
    WHEN v_sku_min_atacado > 0 THEN 'minimo_sku'
    ELSE NULL
  END;

  v_desc_auto := GREATEST(COALESCE(v_loja.desconto_padrao_autoatacado_percentual, 0), 0);
  v_qtd_min_auto := GREATEST(COALESCE(v_loja.qtd_minima_padrao_autoatacado, 0), 0);
  v_val_min_auto := GREATEST(COALESCE(v_loja.valor_minimo_padrao_autoatacado, 0), 0);
  v_sku_min_auto := GREATEST(COALESCE(v_loja.qtd_minima_sku_padrao_autoatacado, 0), 0);

  v_criterio_auto := CASE
    WHEN NOT v_distribuidor_ativo THEN NULL
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_autoatacado, '')) IN ('quantidade', 'quantidade_total') THEN
      CASE WHEN v_qtd_min_auto > 0 THEN 'quantidade' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_autoatacado, '')) = 'valor' THEN
      CASE WHEN v_val_min_auto > 0 THEN 'valor' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_autoatacado, '')) = 'minimo_sku' THEN 'minimo_sku'
    WHEN v_val_min_auto > 0 THEN 'valor'
    WHEN v_qtd_min_auto > 0 THEN 'quantidade'
    WHEN v_sku_min_auto > 0 THEN 'minimo_sku'
    ELSE NULL
  END;

  -- 4A. Primeira passada: valida catálogo e acumula total varejo + peças + elegibilidade SKU
  FOR v_idx IN 1..v_qtd_itens LOOP
    v_var := NULL;
    v_prod_id := p_produto_ids[v_idx];
    v_var_id := p_variacao_ids[v_idx];
    v_qtd := p_quantidades[v_idx];

    IF v_prod_id IS NULL OR v_qtd IS NULL OR v_qtd <= 0 THEN
      RAISE EXCEPTION 'Item inválido ou quantidade não positiva no pedido.';
    END IF;

    SELECT *
    INTO v_prod
    FROM public.produtos p
    WHERE p.id = v_prod_id
      AND p.loja_id = p_loja_id
      AND COALESCE(p.ativo, true) = true
      AND COALESCE(p.exibir_catalogo, true) = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Um dos produtos selecionados não está disponível no catálogo.';
    END IF;

    IF v_var_id IS NOT NULL THEN
      SELECT *
      INTO v_var
      FROM public.variacoes_produto vp
      WHERE vp.id = v_var_id
        AND vp.produto_id = v_prod.id
        AND vp.loja_id = p_loja_id
        AND COALESCE(vp.ativo, true) = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Uma das variações selecionadas não está mais disponível.';
      END IF;
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_varejo := COALESCE(v_var.preco_venda_varejo, v_prod.preco_venda_varejo, 0);
    ELSE
      v_preco_varejo := COALESCE(v_prod.preco_venda_varejo, 0);
    END IF;

    v_total_varejo := v_total_varejo + (v_preco_varejo * v_qtd);
    v_total_pecas := v_total_pecas + v_qtd;

    IF v_criterio_atacado = 'minimo_sku' THEN
      v_min_sku_item_atacado := CASE
        WHEN v_prod.tipo_minimo_atacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_atacado, 0) > 0 THEN v_prod.qtd_minima_atacado
        WHEN v_sku_min_atacado > 0 THEN v_sku_min_atacado
        ELSE 0
      END;
      IF v_min_sku_item_atacado > 0 AND v_qtd >= v_min_sku_item_atacado THEN
        v_algum_sku_atacado := true;
      END IF;
    END IF;

    IF v_criterio_auto = 'minimo_sku' THEN
      v_min_sku_item_auto := CASE
        WHEN v_prod.tipo_minimo_autoatacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_autoatacado, 0) > 0 THEN v_prod.qtd_minima_autoatacado
        WHEN v_sku_min_auto > 0 THEN v_sku_min_auto
        ELSE 0
      END;
      IF v_min_sku_item_auto > 0 AND v_qtd >= v_min_sku_item_auto THEN
        v_algum_sku_auto := true;
      END IF;
    END IF;
  END LOOP;

  -- Determina a tabela efetiva exclusivamente no servidor (impede fraude via DevTools)
  v_elegivel_auto := v_distribuidor_ativo AND (
    (v_criterio_auto = 'valor' AND v_val_min_auto > 0 AND v_total_varejo >= v_val_min_auto) OR
    (v_criterio_auto = 'quantidade' AND v_qtd_min_auto > 0 AND v_total_pecas >= v_qtd_min_auto) OR
    (v_criterio_auto = 'minimo_sku' AND v_algum_sku_auto)
  );

  v_elegivel_atacado := v_atacado_ativo AND (
    (v_criterio_atacado = 'valor' AND v_val_min_atacado > 0 AND v_total_varejo >= v_val_min_atacado) OR
    (v_criterio_atacado = 'quantidade' AND v_qtd_min_atacado > 0 AND v_total_pecas >= v_qtd_min_atacado) OR
    (v_criterio_atacado = 'minimo_sku' AND v_algum_sku_atacado)
  );

  IF v_elegivel_auto THEN
    v_tabela_efetiva := 'autoatacado';
  ELSIF v_elegivel_atacado THEN
    v_tabela_efetiva := 'atacado';
  ELSE
    v_tabela_efetiva := 'varejo';
  END IF;

  -- 4B. Segunda passada de cálculo: soma subtotal autoritativo aplicando a tabela efetiva
  FOR v_idx IN 1..v_qtd_itens LOOP
    v_var := NULL;
    v_prod_id := p_produto_ids[v_idx];
    v_var_id := p_variacao_ids[v_idx];
    v_qtd := p_quantidades[v_idx];

    SELECT * INTO v_prod FROM public.produtos p WHERE p.id = v_prod_id AND p.loja_id = p_loja_id;
    IF v_var_id IS NOT NULL THEN
      SELECT * INTO v_var FROM public.variacoes_produto vp WHERE vp.id = v_var_id AND vp.produto_id = v_prod.id AND vp.loja_id = p_loja_id;
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_varejo := COALESCE(v_var.preco_venda_varejo, v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_var.preco_promocional, 0) > 0 THEN v_var.preco_promocional
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    ELSE
      v_preco_varejo := COALESCE(v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    END IF;

    v_tabela_item := v_tabela_efetiva;
    IF v_criterio_auto = 'minimo_sku' OR v_criterio_atacado = 'minimo_sku' THEN
      v_min_sku_item_auto := CASE
        WHEN v_criterio_auto = 'minimo_sku' AND v_prod.tipo_minimo_autoatacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_autoatacado, 0) > 0 THEN v_prod.qtd_minima_autoatacado
        WHEN v_criterio_auto = 'minimo_sku' AND v_sku_min_auto > 0 THEN v_sku_min_auto
        ELSE 0
      END;
      v_min_sku_item_atacado := CASE
        WHEN v_criterio_atacado = 'minimo_sku' AND v_prod.tipo_minimo_atacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_atacado, 0) > 0 THEN v_prod.qtd_minima_atacado
        WHEN v_criterio_atacado = 'minimo_sku' AND v_sku_min_atacado > 0 THEN v_sku_min_atacado
        ELSE 0
      END;

      IF v_distribuidor_ativo AND v_criterio_auto = 'minimo_sku' AND v_min_sku_item_auto > 0 AND v_qtd >= v_min_sku_item_auto THEN
        v_tabela_item := 'autoatacado';
      ELSIF v_atacado_ativo AND v_criterio_atacado = 'minimo_sku' AND v_min_sku_item_atacado > 0 AND v_qtd >= v_min_sku_item_atacado THEN
        IF v_tabela_item <> 'autoatacado' THEN v_tabela_item := 'atacado'; END IF;
      ELSIF v_tabela_item = 'autoatacado' AND v_criterio_auto = 'minimo_sku' THEN
        v_tabela_item := CASE WHEN v_atacado_ativo AND v_criterio_atacado <> 'minimo_sku' AND v_elegivel_atacado THEN 'atacado' ELSE 'varejo' END;
      ELSIF v_tabela_item = 'atacado' AND v_criterio_atacado = 'minimo_sku' THEN
        v_tabela_item := 'varejo';
      END IF;
    END IF;

    IF v_tabela_item = 'autoatacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_autoatacado, 0), NULLIF(v_prod.preco_venda_autoatacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_autoatacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_auto > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_auto / 100.0), 2);
      ELSE
        IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
          v_preco_unitario := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        ELSE
          v_preco_unitario := COALESCE(NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        END IF;
      END IF;
    ELSIF v_tabela_item = 'atacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_atacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_atacado > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_atacado / 100.0), 2);
      ELSE
        v_preco_unitario := v_preco_varejo;
      END IF;
    ELSE
      v_preco_unitario := COALESCE(v_preco_promo, v_preco_varejo);
    END IF;

    v_subtotal_item := ROUND(v_preco_unitario * v_qtd, 2);
    v_subtotal := ROUND(v_subtotal + v_subtotal_item, 2);
  END LOOP;

  -- 5. Validação e recálculo de cupom de desconto no servidor
  IF p_cupom_id IS NOT NULL THEN
    SELECT *
    INTO v_cupom
    FROM public.cupons c
    WHERE c.id = p_cupom_id
      AND c.loja_id = p_loja_id
      AND COALESCE(c.ativo, true) = true;

    IF FOUND THEN
      IF (v_cupom.data_inicio IS NULL OR v_cupom.data_inicio <= now())
         AND (v_cupom.data_fim IS NULL OR v_cupom.data_fim >= now())
         AND (v_cupom.limite_usos IS NULL OR COALESCE(v_cupom.usos_count, 0) < v_cupom.limite_usos)
         AND (COALESCE(v_cupom.tem_valor_minimo, false) = false OR v_subtotal >= COALESCE(v_cupom.valor_minimo_carrinho, 0)) THEN

        v_cupom_id_valido := v_cupom.id;
        v_cupom_codigo := v_cupom.codigo;

        IF v_cupom.tipo = 'desconto_fixo' THEN
          v_desconto_cupom := LEAST(v_subtotal, GREATEST(ROUND(COALESCE(v_cupom.valor, 0), 2), 0));
        ELSIF v_cupom.tipo = 'desconto_percentual' THEN
          v_desconto_cupom := LEAST(v_subtotal, ROUND(v_subtotal * GREATEST(COALESCE(v_cupom.valor, 0), 0) / 100.0, 2));
        ELSIF v_cupom.tipo = 'frete_gratis' THEN
          v_frete_gratis_cupom := true;
        END IF;
      END IF;
    END IF;
  END IF;

  -- 6. Validação de frete e taxa de domicílio
  v_elegivel_frete_gratis_loja := COALESCE(v_loja.frete_gratis_ativo, false) = true
    AND v_subtotal >= COALESCE(v_loja.frete_gratis_valor_minimo, 0);

  IF v_frete_gratis_cupom OR v_elegivel_frete_gratis_loja THEN
    v_valor_frete := 0;
  ELSE
    v_valor_frete := GREATEST(ROUND(COALESCE(p_valor_frete, 0), 2), 0);
    IF p_forma_entrega_id IS NOT NULL THEN
      SELECT *
      INTO v_forma_entrega
      FROM public.formas_entrega fe
      WHERE fe.id = p_forma_entrega_id
        AND fe.loja_id = p_loja_id
        AND COALESCE(fe.ativo, true) = true;

      IF FOUND AND v_forma_entrega.tipo = 'taxa_fixa' AND COALESCE(v_forma_entrega.valor_taxa, 0) > 0 THEN
        v_valor_frete := GREATEST(v_valor_frete, ROUND(v_forma_entrega.valor_taxa, 2));
      END IF;
    END IF;
  END IF;

  v_valor_taxa_dom := GREATEST(ROUND(COALESCE(p_valor_taxa_domicilio, 0), 2), 0);
  v_valor_total := GREATEST(ROUND(v_subtotal + v_valor_frete + v_valor_taxa_dom - v_desconto_cupom, 2), 0);

  v_status_pagamento_seguro := CASE
    WHEN p_status_pagamento IN ('aguardando_pesagem', 'aguardando_pagamento', 'fiado', 'caderneta') THEN p_status_pagamento
    ELSE 'aguardando_pagamento'
  END;

  -- 7. Inserção atômica do pedido
  INSERT INTO public.pedidos (
    loja_id,
    cliente_id,
    origem,
    status,
    status_pagamento,
    forma_pagamento_catalogo,
    eh_venda_caderneta,
    ciclo_referencia_caderneta,
    data_vencimento_fiado,
    fiado_quitado,
    tabela_preco_aplicada,
    subtotal,
    subtotal_produtos,
    valor_frete,
    valor_taxa_domicilio,
    levar_produto_no_atendimento,
    valor_desconto,
    valor_total,
    saldo_devedor,
    troco_para,
    cupom_id,
    cupom_codigo,
    valor_desconto_cupom,
    endereco_entrega,
    observacoes,
    forma_entrega_id,
    nome_transportadora,
    servico_correios,
    tipo_operacao,
    cliente_nome_avulso,
    cliente_telefone_avulso,
    cliente_documento_avulso,
    cliente_email_avulso,
    data_venda,
    criado_em,
    atualizado_em
  )
  VALUES (
    p_loja_id,
    v_cliente_id_efetivo,
    'catalogo_online',
    'pendente',
    v_status_pagamento_seguro,
    COALESCE(NULLIF(TRIM(p_forma_pagamento_catalogo), ''), 'a_combinar'),
    COALESCE(p_eh_venda_caderneta, false),
    p_ciclo_referencia_caderneta,
    p_data_vencimento_fiado,
    false,
    v_tabela_efetiva,
    v_subtotal,
    v_subtotal,
    v_valor_frete,
    v_valor_taxa_dom,
    COALESCE(p_levar_produto_no_atendimento, false),
    v_desconto_cupom,
    v_valor_total,
    v_valor_total,
    NULL,
    v_cupom_id_valido,
    v_cupom_codigo,
    v_desconto_cupom,
    p_endereco_entrega,
    NULLIF(TRIM(COALESCE(p_observacoes, '')), ''),
    p_forma_entrega_id,
    p_nome_transportadora,
    p_servico_correios,
    COALESCE(NULLIF(TRIM(p_tipo_operacao), ''), 'entrega'),
    p_cliente_nome_avulso,
    COALESCE(v_tel_avulso_norm, NULLIF(TRIM(p_cliente_telefone_avulso), '')),
    p_cliente_documento_avulso,
    p_cliente_email_avulso,
    v_data_op,
    v_data_op,
    v_data_op
  )
  RETURNING id, public.pedidos.numero_pedido
  INTO v_pedido_id, v_numero_pedido;

  -- 8. Inserção atômica dos itens com snapshot de preço e custo autoritativo
  FOR v_idx IN 1..v_qtd_itens LOOP
    v_var := NULL;
    v_prod_id := p_produto_ids[v_idx];
    v_var_id := p_variacao_ids[v_idx];
    v_qtd := p_quantidades[v_idx];

    SELECT *
    INTO v_prod
    FROM public.produtos p
    WHERE p.id = v_prod_id
      AND p.loja_id = p_loja_id;

    IF v_var_id IS NOT NULL THEN
      SELECT *
      INTO v_var
      FROM public.variacoes_produto vp
      WHERE vp.id = v_var_id
        AND vp.produto_id = v_prod.id
        AND vp.loja_id = p_loja_id;
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_varejo := COALESCE(v_var.preco_venda_varejo, v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_var.preco_promocional, 0) > 0 THEN v_var.preco_promocional
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    ELSE
      v_preco_varejo := COALESCE(v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    END IF;

    v_tabela_item := v_tabela_efetiva;
    IF v_criterio_auto = 'minimo_sku' OR v_criterio_atacado = 'minimo_sku' THEN
      v_min_sku_item_auto := CASE
        WHEN v_criterio_auto = 'minimo_sku' AND v_prod.tipo_minimo_autoatacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_autoatacado, 0) > 0 THEN v_prod.qtd_minima_autoatacado
        WHEN v_criterio_auto = 'minimo_sku' AND v_sku_min_auto > 0 THEN v_sku_min_auto
        ELSE 0
      END;
      v_min_sku_item_atacado := CASE
        WHEN v_criterio_atacado = 'minimo_sku' AND v_prod.tipo_minimo_atacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_atacado, 0) > 0 THEN v_prod.qtd_minima_atacado
        WHEN v_criterio_atacado = 'minimo_sku' AND v_sku_min_atacado > 0 THEN v_sku_min_atacado
        ELSE 0
      END;

      IF v_distribuidor_ativo AND v_criterio_auto = 'minimo_sku' AND v_min_sku_item_auto > 0 AND v_qtd >= v_min_sku_item_auto THEN
        v_tabela_item := 'autoatacado';
      ELSIF v_atacado_ativo AND v_criterio_atacado = 'minimo_sku' AND v_min_sku_item_atacado > 0 AND v_qtd >= v_min_sku_item_atacado THEN
        IF v_tabela_item <> 'autoatacado' THEN v_tabela_item := 'atacado'; END IF;
      ELSIF v_tabela_item = 'autoatacado' AND v_criterio_auto = 'minimo_sku' THEN
        v_tabela_item := CASE WHEN v_atacado_ativo AND v_criterio_atacado <> 'minimo_sku' AND v_elegivel_atacado THEN 'atacado' ELSE 'varejo' END;
      ELSIF v_tabela_item = 'atacado' AND v_criterio_atacado = 'minimo_sku' THEN
        v_tabela_item := 'varejo';
      END IF;
    END IF;

    IF v_tabela_item = 'autoatacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_autoatacado, 0), NULLIF(v_prod.preco_venda_autoatacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_autoatacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_auto > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_auto / 100.0), 2);
      ELSE
        IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
          v_preco_unitario := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        ELSE
          v_preco_unitario := COALESCE(NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        END IF;
      END IF;
    ELSIF v_tabela_item = 'atacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_atacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_atacado > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_atacado / 100.0), 2);
      ELSE
        v_preco_unitario := v_preco_varejo;
      END IF;
    ELSE
      v_preco_unitario := COALESCE(v_preco_promo, v_preco_varejo);
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_custo := COALESCE(v_var.preco_custo, v_prod.preco_custo, 0);
      v_rotulo_variacao := NULLIF(TRIM(CONCAT(v_var.valor_variacao_1, ' ', COALESCE(v_var.valor_variacao_2, ''))), '');
    ELSE
      v_preco_custo := COALESCE(v_prod.preco_custo, 0);
      v_rotulo_variacao := NULL;
    END IF;

    v_tipo_unidade := LOWER(COALESCE(NULLIF(TRIM(v_prod.tipo_unidade), ''), NULLIF(TRIM(v_prod.unidade_medida), ''), 'un'));
    v_eh_kg := v_tipo_unidade = 'kg';
    v_unidade_medida := CASE
      WHEN v_eh_kg THEN 'KG'
      WHEN NULLIF(TRIM(v_prod.unidade_medida), '') IS NOT NULL THEN UPPER(TRIM(v_prod.unidade_medida))
      ELSE 'UN'
    END;

    v_subtotal_item := ROUND(v_preco_unitario * v_qtd, 2);

    INSERT INTO public.itens_pedido (
      loja_id,
      pedido_id,
      produto_id,
      tipo_item,
      variacao_id,
      tabela_preco_utilizada,
      nome_produto,
      rotulo_variacao,
      preco_custo_unitario,
      preco_venda_unitario,
      quantidade,
      quantidade_solicitada,
      unidade_medida,
      tipo_unidade,
      peso_solicitado_kg,
      subtotal,
      criado_em
    )
    VALUES (
      p_loja_id,
      v_pedido_id,
      v_prod.id,
      COALESCE(v_prod.tipo_item, 'produto'),
      CASE WHEN v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN v_var.id ELSE NULL END,
      v_tabela_item,
      v_prod.nome,
      v_rotulo_variacao,
      v_preco_custo,
      v_preco_unitario,
      v_qtd,
      v_qtd,
      v_unidade_medida,
      v_tipo_unidade,
      CASE WHEN v_eh_kg THEN v_qtd ELSE NULL END,
      v_subtotal_item,
      v_data_op
    )
    RETURNING id INTO v_item_id;

    v_itens_ids := array_append(v_itens_ids, v_item_id);
  END LOOP;

  RETURN QUERY
  SELECT
    v_pedido_id,
    v_numero_pedido,
    v_subtotal,
    v_desconto_cupom,
    v_valor_frete,
    v_valor_total,
    v_itens_ids;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_criar_pedido_catalogo_seguro(
  uuid, uuid[], uuid[], numeric[], uuid, text, uuid, uuid, numeric, numeric,
  boolean, text, text, boolean, text, date, text, text, text, text, text,
  text, text, text, text, timestamptz
) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
