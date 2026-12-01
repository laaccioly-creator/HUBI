-- =============================================================================
-- Migration: 20261202_combos_kits_unificados_etapas.sql
-- Descrição: Extensão relacional de public.itens_combo para sequenciamento
--            de Combos de Serviços (ordem, offset_minutos, duracao_override),
--            RLS multi-tenant e leitura pública segura no Catálogo Online.
-- Diretrizes: 100% Relacional (Zero JSONB), Idempotente, pt-BR
-- =============================================================================

-- 1. Garantir tabela public.itens_combo e adicionar colunas de sequenciamento
CREATE TABLE IF NOT EXISTS public.itens_combo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  produto_combo_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE CASCADE,
  produto_filho_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
  variacao_filho_id UUID REFERENCES public.variacoes_produto(id) ON DELETE SET NULL,
  quantidade NUMERIC(12,3) NOT NULL DEFAULT 1,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.itens_combo
  ADD COLUMN IF NOT EXISTS ordem INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS offset_minutos INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS duracao_override_minutos INTEGER NULL;

-- Constraints idempotentes para offset e duração override
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_combo_offset_minutos_check'
      AND conrelid = 'public.itens_combo'::regclass
  ) THEN
    ALTER TABLE public.itens_combo
      ADD CONSTRAINT itens_combo_offset_minutos_check CHECK (offset_minutos >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'itens_combo_duracao_override_check'
      AND conrelid = 'public.itens_combo'::regclass
  ) THEN
    ALTER TABLE public.itens_combo
      ADD CONSTRAINT itens_combo_duracao_override_check CHECK (duracao_override_minutos IS NULL OR duracao_override_minutos > 0);
  END IF;
END $$;

COMMENT ON COLUMN public.itens_combo.ordem IS 'Ordem de execução/exibição do item ou serviço filho dentro do Kit/Combo';
COMMENT ON COLUMN public.itens_combo.offset_minutos IS 'Deslocamento em minutos a partir do início do combo (0 = simultâneo desde o início)';
COMMENT ON COLUMN public.itens_combo.duracao_override_minutos IS 'Duração customizada em minutos para este serviço no combo; NULL usa produtos.duracao_estimada_minutos do filho';

-- Índices para consultas rápidas no PDV, Catálogo Online e Agenda
CREATE INDEX IF NOT EXISTS idx_itens_combo_pai ON public.itens_combo(produto_combo_id);
CREATE INDEX IF NOT EXISTS idx_itens_combo_filho ON public.itens_combo(produto_filho_id);
CREATE INDEX IF NOT EXISTS idx_itens_combo_pai_ordem
  ON public.itens_combo(loja_id, produto_combo_id, ordem, offset_minutos);

-- 2. Blindagem RLS Multi-Tenant + Leitura Pública Segura para Catálogo Online
ALTER TABLE public.itens_combo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "itens_combo_loja_all" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_select_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_insert_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_update_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_delete_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_public_select_policy" ON public.itens_combo;

CREATE POLICY "itens_combo_loja_select_policy" ON public.itens_combo
  FOR SELECT TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

CREATE POLICY "itens_combo_loja_insert_policy" ON public.itens_combo
  FOR INSERT TO authenticated
  WITH CHECK (public.usuario_pertence_loja(loja_id));

CREATE POLICY "itens_combo_loja_update_policy" ON public.itens_combo
  FOR UPDATE TO authenticated
  USING (public.usuario_pertence_loja(loja_id))
  WITH CHECK (public.usuario_pertence_loja(loja_id));

CREATE POLICY "itens_combo_loja_delete_policy" ON public.itens_combo
  FOR DELETE TO authenticated
  USING (public.usuario_pertence_loja(loja_id));

CREATE POLICY "itens_combo_public_select_policy" ON public.itens_combo
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.produtos p
      WHERE p.id = itens_combo.produto_combo_id
        AND p.ativo = TRUE
        AND p.exibir_catalogo = TRUE
    )
  );
