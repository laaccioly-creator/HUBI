-- =============================================================================
-- MIGRATION: 20261222181000_validacao_estrita_celular_13_digitos_catalogo.sql
-- Validação estrita de celular brasileiro (13 dígitos canônicos: 55 + DDD + 9 + 8 dígitos)
-- no cadastro, edição, login e verificação de duplicidade do Catálogo Online.
-- Nunca trunca nem remove o 9º dígito; rejeita entradas com 12 dígitos ou fora do padrão,
-- mantendo compatibilidade somente de leitura/correspondência para cadastros legados de 12 dígitos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ATUALIZAR public.normalizar_telefone_com_ddi
-- Corrige o loop de DDI duplicado (apenas >= 14 dígitos, preservando DDD 55 de 13 dígitos)
-- e garante prefixação de 55 para celulares nacionais válidos de 11 dígitos (inclusive DDD 55).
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

  -- Remove DDI 55 duplicado somente quando há >= 14 dígitos (preserva DDD 55 com 13 dígitos)
  WHILE digitos LIKE '5555%' AND length(digitos) >= 14 LOOP
    digitos := substr(digitos, 3);
  END LOOP;

  -- Celular nacional completo de 11 dígitos (DDD + 9 + 8 dígitos, inclusive DDD 55)
  IF length(digitos) = 11 AND digitos ~ '^[1-9]{2}9[0-9]{8}$' THEN
    RETURN '55' || digitos;
  END IF;

  -- Já contém DDI 55 único e 10 ou 11 dígitos nacionais (total 12 ou 13)
  IF length(digitos) IN (12, 13) AND digitos LIKE '55%' THEN
    RETURN digitos;
  END IF;

  -- Fixo/nacional com 10 ou 11 dígitos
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
-- 2. FUNÇÃO CANÔNICA ESTRITA: public.normalizar_celular_brasil_13
-- Aceita exclusivamente celular brasileiro completo (11 dígitos -> 55+11=13 ou 13 dígitos com 55+DDD+9+8).
-- Retorna NULL para 12 dígitos ou qualquer formato inválido.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalizar_celular_brasil_13(tel TEXT)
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

  WHILE digitos LIKE '5555%' AND length(digitos) >= 14 LOOP
    digitos := substr(digitos, 3);
  END LOOP;

  IF length(digitos) = 11 AND digitos ~ '^[1-9]{2}9[0-9]{8}$' THEN
    RETURN '55' || digitos;
  END IF;

  IF length(digitos) = 13 AND digitos ~ '^55[1-9]{2}9[0-9]{8}$' THEN
    RETURN digitos;
  END IF;

  RETURN NULL;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. FUNÇÃO DE CORRESPONDÊNCIA SEGURA (13 DÍGITOS + LEGADO 12 DÍGITOS)
-- Compara o registro armazenado contra o celular de 13 dígitos e o legado de 12 dígitos
-- (mesmo DDD + últimos 8 dígitos) sem jamais suprimir o 9º dígito na gravação.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.telefone_corresponde_celular_13(tel_armazenado TEXT, tel_13 TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_norm_armazenado TEXT;
  v_legado_12 TEXT;
BEGIN
  IF tel_armazenado IS NULL OR trim(tel_armazenado) = '' OR tel_13 IS NULL THEN
    RETURN FALSE;
  END IF;

  IF tel_13 !~ '^55[1-9]{2}9[0-9]{8}$' THEN
    RETURN FALSE;
  END IF;

  v_norm_armazenado := public.normalizar_telefone_com_ddi(tel_armazenado);
  IF v_norm_armazenado IS NULL THEN
    RETURN FALSE;
  END IF;

  v_legado_12 := substr(tel_13, 1, 4) || substr(tel_13, 6);

  RETURN v_norm_armazenado = tel_13 OR v_norm_armazenado = v_legado_12;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. RPC DE VERIFICAÇÃO PREVENTIVA DE DUPLICIDADE (13 DÍGITOS + LEGADO 12 DÍGITOS)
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
  v_tel_13 text;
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

  v_tel_13 := public.normalizar_celular_brasil_13(p_telefone);
  IF v_tel_13 IS NULL THEN
    RETURN QUERY SELECT false, NULL::text;
    RETURN;
  END IF;

  SELECT c.id, c.nome
  INTO v_cli
  FROM public.clientes c
  WHERE c.loja_id = p_loja_id
    AND (
      public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
      OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
    )
  ORDER BY
    CASE
      WHEN public.normalizar_telefone_com_ddi(c.telefone) = v_tel_13
        OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_13 THEN 0
      ELSE 1
    END,
    c.criado_em ASC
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
-- 5. RPC DE AUTENTICAÇÃO DO CLIENTE DO CATÁLOGO COM VALIDAÇÃO ESTRITA 13 DÍGITOS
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
  v_tel_13 text;
  v_tel_sem_ddi text;
  v_existe_conflito_13 boolean;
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

  v_tel_13 := public.normalizar_celular_brasil_13(COALESCE(NULLIF(TRIM(p_tel_ddi), ''), p_tel_sem_ddi));
  IF v_tel_13 IS NULL THEN
    RETURN QUERY SELECT
      false,
      'Número de telefone inválido. Informe o celular completo com DDI + DDD + 9 dígitos (13 dígitos no total, ex.: 5585999997010).'::text,
      NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::text,
      NULL::text, NULL::text, NULL::text, NULL::text, NULL::numeric, NULL::numeric,
      NULL::boolean, NULL::date, NULL::text, NULL::boolean, NULL::numeric,
      NULL::numeric, NULL::integer, NULL::text, NULL::integer, NULL::integer, NULL::timestamptz;
    RETURN;
  END IF;

  v_tel_sem_ddi := substr(v_tel_13, 3);

  SELECT *
  INTO v_cli
  FROM public.clientes c
  WHERE c.loja_id = p_loja_id
    AND (
      public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
      OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
      OR c.telefone IN (v_tel_13, v_tel_sem_ddi)
      OR c.whatsapp IN (v_tel_13, v_tel_sem_ddi)
    )
  ORDER BY
    CASE
      WHEN public.normalizar_telefone_com_ddi(c.telefone) = v_tel_13
        OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_13 THEN 0
      ELSE 1
    END,
    c.criado_em ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_cli.senha_hash IS NULL OR TRIM(v_cli.senha_hash) = '' THEN
    UPDATE public.clientes
    SET
      senha_hash = p_hash_ddi,
      telefone = v_tel_13,
      whatsapp = v_tel_13,
      email = CASE WHEN email LIKE '%@hubi.app%' THEN NULL ELSE email END
    WHERE public.clientes.id = v_cli.id
      AND public.clientes.loja_id = p_loja_id;

    v_cli.telefone := v_tel_13;
    v_cli.whatsapp := v_tel_13;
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
  ELSE
    -- Se o cliente autenticado possuia registro legado (12 dígitos ou com máscara), padroniza para 13 dígitos se não houver conflito
    IF COALESCE(v_cli.telefone, '') <> v_tel_13 OR COALESCE(v_cli.whatsapp, '') <> v_tel_13 THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.clientes c2
        WHERE c2.loja_id = p_loja_id
          AND c2.id <> v_cli.id
          AND (c2.telefone = v_tel_13 OR c2.whatsapp = v_tel_13)
      ) INTO v_existe_conflito_13;

      IF NOT v_existe_conflito_13 THEN
        UPDATE public.clientes
        SET
          telefone = v_tel_13,
          whatsapp = v_tel_13,
          atualizado_em = NOW()
        WHERE public.clientes.id = v_cli.id
          AND public.clientes.loja_id = p_loja_id;

        v_cli.telefone := v_tel_13;
        v_cli.whatsapp := v_tel_13;
      END IF;
    END IF;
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
-- 6. RPC salvar_cliente_catalogo COM VALIDAÇÃO 13 DÍGITOS E DEDUPLICAÇÃO SEGURA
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
    v_tel_13 TEXT;
    v_conflito_id UUID;
BEGIN
    IF p_telefone IS NOT NULL AND TRIM(p_telefone) <> '' THEN
        v_tel_13 := public.normalizar_celular_brasil_13(p_telefone);
        IF v_tel_13 IS NULL THEN
            RETURN jsonb_build_object(
                'sucesso', false,
                'erro', 'Número de telefone inválido. Informe o celular completo com DDI + DDD + 9 dígitos (13 dígitos no total, ex.: 5585999997010).'
            );
        END IF;
    ELSIF p_cliente_id IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'erro', 'Número de telefone inválido. Informe o celular completo com DDI + DDD + 9 dígitos (13 dígitos no total, ex.: 5585999997010).'
        );
    END IF;

    IF p_cliente_id IS NOT NULL THEN
        IF v_tel_13 IS NOT NULL THEN
            SELECT c.id INTO v_conflito_id
            FROM public.clientes c
            WHERE c.loja_id = p_loja_id
              AND c.id <> p_cliente_id
              AND (
                public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
                OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
              )
            LIMIT 1;

            IF v_conflito_id IS NOT NULL THEN
                RETURN jsonb_build_object(
                    'sucesso', false,
                    'erro', 'Este número de celular já está cadastrado para outro cliente nesta loja.'
                );
            END IF;
        END IF;

        UPDATE public.clientes
        SET
            nome = TRIM(p_nome),
            telefone = COALESCE(v_tel_13, telefone),
            whatsapp = COALESCE(v_tel_13, whatsapp),
            email = COALESCE(NULLIF(TRIM(p_email), ''), email),
            numero_documento = COALESCE(NULLIF(TRIM(p_cpf_cnpj), ''), numero_documento),
            data_aniversario = COALESCE(p_aniversario, data_aniversario),
            endereco_principal = COALESCE(NULLIF(TRIM(p_endereco), ''), endereco_principal),
            atualizado_em = NOW()
        WHERE id = p_cliente_id AND loja_id = p_loja_id
        RETURNING id INTO v_cliente_id;
    END IF;

    IF v_cliente_id IS NULL AND v_tel_13 IS NOT NULL THEN
        SELECT c.id INTO v_cliente_id
        FROM public.clientes c
        WHERE c.loja_id = p_loja_id
          AND (
            public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
            OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
          )
        ORDER BY
          CASE
            WHEN public.normalizar_telefone_com_ddi(c.telefone) = v_tel_13
              OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_13 THEN 0
            ELSE 1
          END,
          c.criado_em ASC
        LIMIT 1;

        IF v_cliente_id IS NOT NULL THEN
            UPDATE public.clientes
            SET
                nome = COALESCE(NULLIF(TRIM(p_nome), ''), nome),
                telefone = v_tel_13,
                whatsapp = v_tel_13,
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
            v_tel_13,
            v_tel_13,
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
