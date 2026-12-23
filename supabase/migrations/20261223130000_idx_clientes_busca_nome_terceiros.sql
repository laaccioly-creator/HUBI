-- =============================================================================
-- Migration: 20261223130000_idx_clientes_busca_nome_terceiros.sql
-- Objetivo:
--   1. Criar índice não-único case-insensitive por loja e nome em public.clientes
--      (permite homônimos e acelera buscas na Rubi IA / WhatsApp).
--   2. Criar RPCs SECURITY DEFINER estritamente isoladas por loja_id para:
--      - Buscar candidatos por nome com verificação interna de match de endereço
--        (clientes + cliente_enderecos) sem expor endereço PII de terceiros.
--      - Criar pré-cadastro de acompanhante/terceiro com telefone técnico único
--        no padrão 01000XXXX (sem alterar nem duplicar o cadastro do titular).
-- =============================================================================

-- 1. Índice de busca case-insensitive por loja e nome (NÃO usar UNIQUE!)
CREATE INDEX IF NOT EXISTS idx_clientes_loja_nome_lower
  ON public.clientes (loja_id, lower(nome));

-- 2. Função auxiliar para comparar endereços normalizados entre dois clientes da mesma loja
CREATE OR REPLACE FUNCTION public.fn_endereco_cliente_corresponde(
  p_loja_id UUID,
  p_cliente_a UUID,
  p_cliente_b UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_bate BOOLEAN := FALSE;
BEGIN
  IF p_loja_id IS NULL OR p_cliente_a IS NULL OR p_cliente_b IS NULL THEN
    RETURN FALSE;
  END IF;

  IF p_cliente_a = p_cliente_b THEN
    RETURN TRUE;
  END IF;

  WITH enderecos_a AS (
    SELECT
      NULLIF(regexp_replace(COALESCE(c.endereco_cep, ''), '\D', '', 'g'), '') AS cep,
      NULLIF(regexp_replace(lower(trim(COALESCE(c.endereco_logradouro, ''))), '\s+', ' ', 'g'), '') AS logradouro,
      NULLIF(regexp_replace(lower(trim(COALESCE(c.endereco_numero, ''))), '\s+', '', 'g'), '') AS numero,
      NULLIF(regexp_replace(lower(trim(COALESCE(c.endereco_bairro, ''))), '\s+', ' ', 'g'), '') AS bairro
    FROM public.clientes c
    WHERE c.id = p_cliente_a AND c.loja_id = p_loja_id

    UNION ALL

    SELECT
      NULLIF(regexp_replace(COALESCE(ce.cep, ''), '\D', '', 'g'), '') AS cep,
      NULLIF(regexp_replace(lower(trim(COALESCE(ce.logradouro, ''))), '\s+', ' ', 'g'), '') AS logradouro,
      NULLIF(regexp_replace(lower(trim(COALESCE(ce.numero, ''))), '\s+', '', 'g'), '') AS numero,
      NULLIF(regexp_replace(lower(trim(COALESCE(ce.bairro, ''))), '\s+', ' ', 'g'), '') AS bairro
    FROM public.cliente_enderecos ce
    JOIN public.clientes c ON c.id = ce.cliente_id
    WHERE ce.cliente_id = p_cliente_a AND c.loja_id = p_loja_id
  ),
  enderecos_b AS (
    SELECT
      NULLIF(regexp_replace(COALESCE(c.endereco_cep, ''), '\D', '', 'g'), '') AS cep,
      NULLIF(regexp_replace(lower(trim(COALESCE(c.endereco_logradouro, ''))), '\s+', ' ', 'g'), '') AS logradouro,
      NULLIF(regexp_replace(lower(trim(COALESCE(c.endereco_numero, ''))), '\s+', '', 'g'), '') AS numero,
      NULLIF(regexp_replace(lower(trim(COALESCE(c.endereco_bairro, ''))), '\s+', ' ', 'g'), '') AS bairro
    FROM public.clientes c
    WHERE c.id = p_cliente_b AND c.loja_id = p_loja_id

    UNION ALL

    SELECT
      NULLIF(regexp_replace(COALESCE(ce.cep, ''), '\D', '', 'g'), '') AS cep,
      NULLIF(regexp_replace(lower(trim(COALESCE(ce.logradouro, ''))), '\s+', ' ', 'g'), '') AS logradouro,
      NULLIF(regexp_replace(lower(trim(COALESCE(ce.numero, ''))), '\s+', '', 'g'), '') AS numero,
      NULLIF(regexp_replace(lower(trim(COALESCE(ce.bairro, ''))), '\s+', ' ', 'g'), '') AS bairro
    FROM public.cliente_enderecos ce
    JOIN public.clientes c ON c.id = ce.cliente_id
    WHERE ce.cliente_id = p_cliente_b AND c.loja_id = p_loja_id
  )
  SELECT EXISTS (
    SELECT 1
    FROM enderecos_a a
    CROSS JOIN enderecos_b b
    WHERE (
      -- Regra 1: CEP (8 dígitos) + número
      a.cep IS NOT NULL AND length(a.cep) = 8 AND a.numero IS NOT NULL
      AND b.cep IS NOT NULL AND length(b.cep) = 8 AND b.numero IS NOT NULL
      AND a.cep = b.cep
      AND a.numero = b.numero
    ) OR (
      -- Regra 2: logradouro + número + bairro
      a.logradouro IS NOT NULL AND a.numero IS NOT NULL AND a.bairro IS NOT NULL
      AND b.logradouro IS NOT NULL AND b.numero IS NOT NULL AND b.bairro IS NOT NULL
      AND a.logradouro = b.logradouro
      AND a.numero = b.numero
      AND a.bairro = b.bairro
    )
  ) INTO v_bate;

  RETURN COALESCE(v_bate, FALSE);
EXCEPTION
  WHEN OTHERS THEN
    RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_endereco_cliente_corresponde(UUID, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_endereco_cliente_corresponde(UUID, UUID, UUID) TO anon, authenticated, service_role;

-- 3. RPC para buscar clientes por nome (case-insensitive, ignorando espaços extras)
--    com match automático de endereço sem expor endereço bruto de outros clientes.
CREATE OR REPLACE FUNCTION public.rpc_buscar_clientes_por_nome_agendamento(
  p_loja_id UUID,
  p_nome_busca TEXT,
  p_cliente_titular_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  nome TEXT,
  telefone_exibicao TEXT,
  eh_pre_cadastro BOOLEAN,
  endereco_bate BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nome_norm TEXT;
BEGIN
  IF p_loja_id IS NULL THEN
    RETURN;
  END IF;

  v_nome_norm := regexp_replace(lower(trim(COALESCE(p_nome_busca, ''))), '\s+', ' ', 'g');
  IF length(v_nome_norm) < 3 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH candidatos AS (
    SELECT
      c.id,
      trim(COALESCE(c.nome, '')) AS nome,
      regexp_replace(COALESCE(NULLIF(trim(c.whatsapp), ''), NULLIF(trim(c.telefone), ''), ''), '\D', '', 'g') AS tel_digitos,
      regexp_replace(lower(trim(COALESCE(c.nome, ''))), '\s+', ' ', 'g') AS nome_norm
    FROM public.clientes c
    WHERE c.loja_id = p_loja_id
      AND COALESCE(c.ativo, TRUE) = TRUE
      AND (
        lower(c.nome) = v_nome_norm
        OR regexp_replace(lower(trim(COALESCE(c.nome, ''))), '\s+', ' ', 'g') = v_nome_norm
        OR regexp_replace(lower(trim(COALESCE(c.nome, ''))), '\s+', ' ', 'g') LIKE '%' || v_nome_norm || '%'
      )
    ORDER BY
      CASE WHEN regexp_replace(lower(trim(COALESCE(c.nome, ''))), '\s+', ' ', 'g') = v_nome_norm THEN 0 ELSE 1 END,
      c.nome ASC
    LIMIT 8
  )
  SELECT
    cand.id,
    cand.nome,
    CASE
      WHEN cand.tel_digitos = '' OR cand.tel_digitos ~ '^01000' THEN ''
      WHEN length(cand.tel_digitos) = 13 AND left(cand.tel_digitos, 2) = '55' THEN
        '(' || substr(cand.tel_digitos, 3, 2) || ') ' || substr(cand.tel_digitos, 5, 5) || '-' || substr(cand.tel_digitos, 10, 4)
      WHEN length(cand.tel_digitos) = 12 AND left(cand.tel_digitos, 2) = '55' THEN
        '(' || substr(cand.tel_digitos, 3, 2) || ') ' || substr(cand.tel_digitos, 5, 4) || '-' || substr(cand.tel_digitos, 9, 4)
      WHEN length(cand.tel_digitos) = 11 THEN
        '(' || substr(cand.tel_digitos, 1, 2) || ') ' || substr(cand.tel_digitos, 3, 5) || '-' || substr(cand.tel_digitos, 8, 4)
      WHEN length(cand.tel_digitos) = 10 THEN
        '(' || substr(cand.tel_digitos, 1, 2) || ') ' || substr(cand.tel_digitos, 3, 4) || '-' || substr(cand.tel_digitos, 7, 4)
      ELSE cand.tel_digitos
    END AS telefone_exibicao,
    (cand.tel_digitos = '' OR cand.tel_digitos ~ '^01000') AS eh_pre_cadastro,
    CASE
      WHEN p_cliente_titular_id IS NOT NULL THEN
        public.fn_endereco_cliente_corresponde(p_loja_id, p_cliente_titular_id, cand.id)
      ELSE FALSE
    END AS endereco_bate
  FROM candidatos cand;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_buscar_clientes_por_nome_agendamento(UUID, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_buscar_clientes_por_nome_agendamento(UUID, TEXT, UUID) TO anon, authenticated, service_role;

-- 4. RPC para criar pré-cadastro de acompanhante/terceiro com telefone técnico único (01000XXXX)
--    seguindo exatamente o mesmo padrão adotado no WhatsApp webhook.
CREATE OR REPLACE FUNCTION public.rpc_criar_pre_cadastro_acompanhante(
  p_loja_id UUID,
  p_nome TEXT,
  p_parentesco TEXT DEFAULT 'Acompanhante',
  p_cliente_titular_id UUID DEFAULT NULL,
  p_nome_titular TEXT DEFAULT NULL,
  p_telefone_titular TEXT DEFAULT NULL
)
RETURNS TABLE (
  cliente_id UUID,
  cliente_nome TEXT,
  cliente_telefone TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nome_limpo TEXT;
  v_parentesco_cap TEXT;
  v_obs TEXT;
  v_maior_seq INTEGER := 0;
  v_tel_tecnico TEXT;
  v_tentativa INTEGER;
  v_novo_id UUID;
  v_titular RECORD;
  v_cep TEXT := NULL;
  v_logradouro TEXT := NULL;
  v_numero TEXT := NULL;
  v_complemento TEXT := NULL;
  v_bairro TEXT := NULL;
  v_cidade TEXT := NULL;
  v_estado TEXT := NULL;
  v_end_principal TEXT := NULL;
BEGIN
  IF p_loja_id IS NULL THEN
    RAISE EXCEPTION 'Loja inválida para pré-cadastro.';
  END IF;

  v_nome_limpo := regexp_replace(trim(COALESCE(p_nome, '')), '\s+', ' ', 'g');
  IF length(v_nome_limpo) < 2 THEN
    RAISE EXCEPTION 'Informe um nome válido para criar o pré-cadastro.';
  END IF;

  v_parentesco_cap := COALESCE(NULLIF(trim(COALESCE(p_parentesco, '')), ''), 'Acompanhante');
  v_parentesco_cap := upper(left(v_parentesco_cap, 1)) || lower(substr(v_parentesco_cap, 2));

  v_obs := format(
    'Pré-cadastro acompanhante — %s de %s%s',
    v_parentesco_cap,
    COALESCE(NULLIF(trim(COALESCE(p_nome_titular, '')), ''), 'Cliente Titular'),
    CASE
      WHEN NULLIF(trim(COALESCE(p_telefone_titular, '')), '') IS NOT NULL
      THEN ' (Tel titular: ' || trim(p_telefone_titular) || ')'
      ELSE ''
    END
  );

  IF p_cliente_titular_id IS NOT NULL THEN
    SELECT
      c.endereco_cep,
      c.endereco_logradouro,
      c.endereco_numero,
      c.endereco_complemento,
      c.endereco_bairro,
      c.endereco_cidade,
      c.endereco_estado,
      c.endereco_principal
    INTO v_titular
    FROM public.clientes c
    WHERE c.id = p_cliente_titular_id
      AND c.loja_id = p_loja_id
    LIMIT 1;

    IF FOUND THEN
      v_cep := v_titular.endereco_cep;
      v_logradouro := v_titular.endereco_logradouro;
      v_numero := v_titular.endereco_numero;
      v_complemento := v_titular.endereco_complemento;
      v_bairro := v_titular.endereco_bairro;
      v_cidade := v_titular.endereco_cidade;
      v_estado := v_titular.endereco_estado;
      v_end_principal := v_titular.endereco_principal;
    END IF;
  END IF;

  SELECT COALESCE(MAX(
    CASE
      WHEN c.telefone ~ '^01000[0-9]+$' THEN (substring(c.telefone FROM 6))::INTEGER
      ELSE 0
    END
  ), 0)
  INTO v_maior_seq
  FROM public.clientes c
  WHERE c.loja_id = p_loja_id
    AND c.telefone LIKE '01000%';

  FOR v_tentativa IN 1..5 LOOP
    v_tel_tecnico := '01000' || lpad((v_maior_seq + v_tentativa)::TEXT, 4, '0');

    BEGIN
      INSERT INTO public.clientes (
        loja_id,
        nome,
        telefone,
        whatsapp,
        telefone_is_whatsapp,
        tabela_preco_padrao,
        permite_fiado,
        limite_credito,
        saldo_devedor_fiado,
        endereco_cep,
        endereco_logradouro,
        endereco_numero,
        endereco_complemento,
        endereco_bairro,
        endereco_cidade,
        endereco_estado,
        endereco_principal,
        observacoes,
        ativo
      ) VALUES (
        p_loja_id,
        v_nome_limpo,
        v_tel_tecnico,
        NULL,
        FALSE,
        'varejo',
        FALSE,
        0,
        0,
        v_cep,
        v_logradouro,
        v_numero,
        v_complemento,
        v_bairro,
        v_cidade,
        v_estado,
        v_end_principal,
        v_obs,
        TRUE
      )
      RETURNING id INTO v_novo_id;

      RETURN QUERY SELECT v_novo_id, v_nome_limpo, v_tel_tecnico;
      RETURN;
    EXCEPTION
      WHEN unique_violation THEN
        CONTINUE;
    END;
  END LOOP;

  RAISE EXCEPTION 'Não foi possível gerar identificador único para o pré-cadastro.';
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_criar_pre_cadastro_acompanhante(UUID, TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_criar_pre_cadastro_acompanhante(UUID, TEXT, TEXT, UUID, TEXT, TEXT) TO anon, authenticated, service_role;
