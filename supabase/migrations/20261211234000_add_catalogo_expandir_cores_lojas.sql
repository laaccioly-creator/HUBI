-- =============================================================================
-- Migration: Adiciona flag explícita catalogo_expandir_cores em public.lojas
--            para expandir variações de cor em cards individuais na vitrine
-- =============================================================================
ALTER TABLE public.lojas
  ADD COLUMN IF NOT EXISTS catalogo_expandir_cores BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.lojas.catalogo_expandir_cores
  IS 'Quando true, exibe um card separado por variação de cor na vitrine do Catálogo Online, mantendo os tamanhos agrupados dentro do produto.';
