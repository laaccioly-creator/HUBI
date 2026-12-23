-- =============================================================================
-- Migration: 20261223170000_busca_aproximada_clientes_terceiros.sql
-- Objetivo:
--   Aprimorar public.rpc_buscar_clientes_por_nome_agendamento com:
--   1. Normalização de acentos, pontuação e espaços (sem depender de extensões externas).
--   2. Busca aproximada/fonética (y->i, ph->f, th->t, ch/sh->x, letras duplicadas nn->n)
--      e similaridade de bigramas (Dice) para tolerar falhas de transcrição de voz.
--   3. Busca por dígitos de telefone/WhatsApp quando o termo informado tiver 10+ dígitos.
--   Mantém isolamento estrito por p_loja_id e não expõe PII além do já previsto.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.fn_normalizar_nome_busca(p_texto TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT trim(
    regexp_replace(
      regexp_replace(
        translate(
          lower(COALESCE(p_texto, '')),
          'áàâãäéèêëíìîïóòôõöúùûüçñýÿÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝŸ',
          'aaaaaeeeeiiiiooooouuuucnyyAAAAAEEEEIIIIOOOOOUUUUCNYY'
        ),
        '[^a-z0-9\s]+',
        ' ',
        'g'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.fn_chave_fonetica_nome(p_texto TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_s TEXT;
BEGIN
  v_s := public.fn_normalizar_nome_busca(p_texto);
  IF v_s = '' THEN
    RETURN '';
  END IF;

  v_s := replace(v_s, 'ph', 'f');
  v_s := replace(v_s, 'th', 't');
  v_s := replace(v_s, 'ch', 'x');
  v_s := replace(v_s, 'sh', 'x');
  v_s := replace(v_s, 'qu', 'k');
  v_s := replace(v_s, 'ck', 'k');
  v_s := regexp_replace(v_s, 'sc([ei])', 's\1', 'g');
  v_s := regexp_replace(v_s, 'xc([ei])', 's\1', 'g');
  v_s := regexp_replace(v_s, 'c([ei])', 's\1', 'g');
  v_s := replace(v_s, 'w', 'v');
  v_s := replace(v_s, 'y', 'i');
  v_s := replace(v_s, 'h', '');
  -- Colapsa letras consecutivas duplicadas (ex.: nn->n, ll->l, tt->t)
  v_s := regexp_replace(v_s, '([a-z0-9])\1+', '\1', 'g');

  RETURN trim(regexp_replace(v_s, '\s+', ' ', 'g'));
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_similaridade_bigrama_nome(p_a TEXT, p_b TEXT)
RETURNS DOUBLE PRECISION
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_a TEXT := regexp_replace(COALESCE(p_a, ''), '\s+', '', 'g');
  v_b TEXT := regexp_replace(COALESCE(p_b, ''), '\s+', '', 'g');
  v_len_a INTEGER := length(v_a);
  v_len_b INTEGER := length(v_b);
  v_total_a INTEGER;
  v_total_b INTEGER;
  v_inter INTEGER := 0;
BEGIN
  IF v_len_a < 2 OR v_len_b < 2 THEN
    IF v_a <> '' AND v_a = v_b THEN
      RETURN 1.0;
    END IF;
    RETURN 0.0;
  END IF;

  WITH bg_a AS (
    SELECT DISTINCT substr(v_a, i, 2) AS g
    FROM generate_series(1, v_len_a - 1) AS i
  ),
  bg_b AS (
    SELECT DISTINCT substr(v_b, i, 2) AS g
    FROM generate_series(1, v_len_b - 1) AS i
  )
  SELECT
    (SELECT count(*) FROM bg_a),
    (SELECT count(*) FROM bg_b),
    (SELECT count(*) FROM bg_a JOIN bg_b USING (g))
  INTO v_total_a, v_total_b, v_inter;

  IF v_total_a = 0 OR v_total_b = 0 THEN
    RETURN 0.0;
  END IF;

  RETURN (2.0 * v_inter::DOUBLE PRECISION) / (v_total_a + v_total_b)::DOUBLE PRECISION;
END;
$$;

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
  v_nome_fon TEXT;
  v_primeiro_fon TEXT;
  v_digitos_busca TEXT;
BEGIN
  IF p_loja_id IS NULL THEN
    RETURN;
  END IF;

  v_digitos_busca := regexp_replace(COALESCE(p_nome_busca, ''), '\D', '', 'g');
  v_nome_norm := public.fn_normalizar_nome_busca(p_nome_busca);
  v_nome_fon := public.fn_chave_fonetica_nome(p_nome_busca);
  v_primeiro_fon := split_part(v_nome_fon, ' ', 1);

  IF length(v_nome_norm) < 3 AND length(v_digitos_busca) < 10 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH base AS (
    SELECT
      c.id,
      trim(COALESCE(c.nome, '')) AS nome,
      regexp_replace(COALESCE(NULLIF(trim(c.whatsapp), ''), NULLIF(trim(c.telefone), ''), ''), '\D', '', 'g') AS tel_digitos,
      public.fn_normalizar_nome_busca(c.nome) AS nome_norm,
      public.fn_chave_fonetica_nome(c.nome) AS nome_fon,
      split_part(public.fn_chave_fonetica_nome(c.nome), ' ', 1) AS primeiro_fon
    FROM public.clientes c
    WHERE c.loja_id = p_loja_id
      AND COALESCE(c.ativo, TRUE) = TRUE
  ),
  pontuados AS (
    SELECT
      b.id,
      b.nome,
      b.tel_digitos,
      GREATEST(
        CASE WHEN length(v_digitos_busca) >= 10 AND b.tel_digitos <> '' AND right(b.tel_digitos, 8) = right(v_digitos_busca, 8) THEN 1.0 ELSE 0.0 END,
        CASE WHEN v_nome_norm <> '' AND b.nome_norm = v_nome_norm THEN 1.0 ELSE 0.0 END,
        CASE WHEN v_nome_fon <> '' AND b.nome_fon = v_nome_fon THEN 0.97 ELSE 0.0 END,
        CASE WHEN length(v_nome_norm) >= 3 AND b.nome_norm LIKE '%' || v_nome_norm || '%' THEN 0.90 ELSE 0.0 END,
        CASE WHEN length(v_nome_fon) >= 4 AND b.nome_fon LIKE '%' || v_nome_fon || '%' THEN 0.86 ELSE 0.0 END,
        CASE
          WHEN length(v_primeiro_fon) >= 3 AND b.primeiro_fon = v_primeiro_fon THEN 0.72
          WHEN length(v_primeiro_fon) >= 3 AND public.fn_similaridade_bigrama_nome(v_primeiro_fon, b.primeiro_fon) >= 0.72 THEN 0.66
          ELSE 0.0
        END,
        CASE WHEN v_nome_norm <> '' THEN public.fn_similaridade_bigrama_nome(v_nome_norm, b.nome_norm) ELSE 0.0 END,
        CASE WHEN v_nome_fon <> '' THEN public.fn_similaridade_bigrama_nome(v_nome_fon, b.nome_fon) ELSE 0.0 END
      ) AS score
    FROM base b
  ),
  candidatos AS (
    SELECT
      p.id,
      p.nome,
      p.tel_digitos,
      p.score
    FROM pontuados p
    WHERE p.score >= 0.58
    ORDER BY p.score DESC, p.nome ASC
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

CREATE INDEX IF NOT EXISTS idx_clientes_loja_nome_fonetico
  ON public.clientes (loja_id, (public.fn_chave_fonetica_nome(nome)))
  WHERE COALESCE(ativo, TRUE) = TRUE;

NOTIFY pgrst, 'reload schema';
