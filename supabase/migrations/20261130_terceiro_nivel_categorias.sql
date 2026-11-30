-- Migration: Suporte a Hierarquia de Categorias em 3 Níveis (Categoria > Subcategoria > Grupo / Sub-subcategoria)
-- Data: 2026-11-30
-- Idempotente: utiliza ADD COLUMN IF NOT EXISTS e CREATE INDEX IF NOT EXISTS

-- 1. Coluna relacional explícita de 3º nível na tabela public.produtos
ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS sub_subcategoria_id uuid NULL
  REFERENCES public.categorias(id) ON DELETE SET NULL;

-- 2. Índice de performance para filtragem e contagem por sub_subcategoria_id
CREATE INDEX IF NOT EXISTS idx_produtos_sub_subcategoria_id
  ON public.produtos(sub_subcategoria_id);

-- 3. Atualiza RPC pública do catálogo protegido para incluir sub_subcategoria_id na projeção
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
  taxa_deslocamento_domicilio numeric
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

  -- Valida que a loja existe e aceita catálogo/pedidos online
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
    p.taxa_deslocamento_domicilio
  FROM public.produtos p
  WHERE p.loja_id = p_loja_id
    AND p.ativo = true
    AND p.exibir_catalogo = true
  ORDER BY COALESCE(p.destaque, false) DESC, p.nome ASC
  LIMIT v_limite_seguro
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_listar_catalogo_protegido(uuid, integer, integer) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
