-- =============================================================================
-- Migration: Suporte a até 5 fotos por variação/cor (imagens_urls text[])
--            mantendo imagem_url como foto de capa e atualizando RPC pública
-- =============================================================================

-- 1. Adiciona coluna explícita text[] (sem JSONB) em variacoes_produto
ALTER TABLE public.variacoes_produto
  ADD COLUMN IF NOT EXISTS imagens_urls TEXT[] DEFAULT '{}'::text[];

COMMENT ON COLUMN public.variacoes_produto.imagens_urls
  IS 'Array com até 5 URLs de fotos específicas desta variação/cor (a posição 0 espelha imagem_url)';

-- 2. Backfill retrocompatível: registros com imagem_url preenchido passam a ter [imagem_url]
UPDATE public.variacoes_produto
SET imagens_urls = ARRAY[imagem_url]
WHERE imagem_url IS NOT NULL
  AND btrim(imagem_url) <> ''
  AND (imagens_urls IS NULL OR cardinality(imagens_urls) = 0);

-- 3. Atualiza a RPC pública rpc_listar_catalogo_protegido incluindo imagens_urls
--    com isolamento multi-tenant por loja_id e sem expor preco_custo.
DROP FUNCTION IF EXISTS public.rpc_listar_catalogo_protegido(uuid, integer, integer);

CREATE OR REPLACE FUNCTION public.rpc_listar_catalogo_protegido(
  p_loja_id uuid,
  p_limite integer DEFAULT 60,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  loja_id uuid,
  categoria_id uuid,
  subcategoria_id uuid,
  sub_subcategoria_id uuid,
  nome text,
  codigo_interno text,
  codigo_barras text,
  descricao text,
  fotos_urls jsonb,
  tipo_unidade text,
  unidade_medida text,
  permite_fracionado boolean,
  venda_por_peso boolean,
  preco_venda_varejo numeric,
  preco_venda_atacado numeric,
  qtd_minima_atacado numeric,
  preco_venda_autoatacado numeric,
  qtd_minima_autoatacado numeric,
  preco_promocional numeric,
  promocao_ativa boolean,
  quantidade_estoque numeric,
  tem_variacoes boolean,
  rotulo_variacao_1 text,
  rotulo_variacao_2 text,
  eh_combo boolean,
  destaque boolean,
  tipo_item text,
  requer_agendamento boolean,
  duracao_estimada_minutos integer,
  local_prestacao_servico text,
  taxa_deslocamento_domicilio numeric,
  variacoes jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, security_audit
AS $$
DECLARE
  v_limite_seguro integer;
BEGIN
  IF p_loja_id IS NULL THEN
    RAISE EXCEPTION 'Identificador da loja é obrigatório.';
  END IF;

  IF security_audit.ator_esta_bloqueado() THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.lojas l
    WHERE l.id = p_loja_id
      AND COALESCE(l.aceita_pedidos_online, true) = true
  ) THEN
    RETURN;
  END IF;

  v_limite_seguro := LEAST(GREATEST(COALESCE(p_limite, 60), 1), 120);

  RETURN QUERY
  SELECT
    p.id,
    p.loja_id,
    p.categoria_id,
    p.subcategoria_id,
    p.sub_subcategoria_id,
    p.nome::text,
    p.codigo_interno::text,
    p.codigo_barras::text,
    p.descricao::text,
    COALESCE(p.fotos_urls, '[]'::jsonb),
    p.tipo_unidade::text,
    p.unidade_medida::text,
    COALESCE(p.permite_fracionado, false),
    COALESCE(p.venda_por_peso, false),
    p.preco_venda_varejo,
    p.preco_venda_atacado,
    p.qtd_minima_atacado,
    p.preco_venda_autoatacado,
    p.qtd_minima_autoatacado,
    p.preco_promocional,
    COALESCE(p.promocao_ativa, false),
    p.quantidade_estoque,
    COALESCE(p.tem_variacoes, false),
    p.rotulo_variacao_1::text,
    p.rotulo_variacao_2::text,
    COALESCE(p.eh_combo, false),
    COALESCE(p.destaque, false),
    COALESCE(p.tipo_item, 'produto')::text,
    COALESCE(p.requer_agendamento, false),
    COALESCE(p.duracao_estimada_minutos, 30),
    COALESCE(p.local_prestacao_servico, 'loja')::text,
    p.taxa_deslocamento_domicilio,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', v.id,
            'loja_id', v.loja_id,
            'produto_id', v.produto_id,
            'valor_variacao_1', v.valor_variacao_1,
            'valor_variacao_2', v.valor_variacao_2,
            'combinacao_nome', v.combinacao_nome,
            'sku', v.sku,
            'codigo_barras', v.codigo_barras,
            'imagem_url', v.imagem_url,
            'imagens_urls', COALESCE(
              v.imagens_urls,
              CASE
                WHEN v.imagem_url IS NOT NULL AND btrim(v.imagem_url) <> '' THEN ARRAY[v.imagem_url]
                ELSE '{}'::text[]
              END
            ),
            'preco_venda_varejo', v.preco_venda_varejo,
            'preco_venda_atacado', v.preco_venda_atacado,
            'preco_venda_autoatacado', v.preco_venda_autoatacado,
            'preco_promocional', v.preco_promocional,
            'quantidade_estoque', v.quantidade_estoque,
            'ativo', v.ativo
          )
          ORDER BY v.criado_em ASC
        )
        FROM public.variacoes_produto v
        WHERE v.produto_id = p.id
          AND v.loja_id = p_loja_id
          AND COALESCE(v.ativo, true) = true
      ),
      '[]'::jsonb
    )
  FROM public.produtos p
  WHERE p.loja_id = p_loja_id
    AND p.ativo = true
    AND p.exibir_catalogo = true
    AND COALESCE(p.exclusivo_combo, false) = false
  ORDER BY COALESCE(p.destaque, false) DESC, p.nome ASC
  LIMIT v_limite_seguro
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_listar_catalogo_protegido(uuid, integer, integer) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
