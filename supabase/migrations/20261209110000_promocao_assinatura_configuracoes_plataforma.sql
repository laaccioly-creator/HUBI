-- ============================================================================
-- Migração: Colunas promocionais de assinatura em public.configuracoes_plataforma
-- Governança: anti-jsonb-linter (colunas relacionais tipadas) e supabase-rls-guard
-- A tabela public.configuracoes_plataforma já possui RLS habilitado e políticas
-- de leitura/escrita protegidas por eh_super_admin_plataforma().
-- ============================================================================

ALTER TABLE public.configuracoes_plataforma
  ADD COLUMN IF NOT EXISTS promocao_assinatura_ativa BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS promocao_titulo VARCHAR(100) NULL DEFAULT 'Oferta Especial de Lançamento',
  ADD COLUMN IF NOT EXISTS promocao_valor_mensal_anual NUMERIC(10,2) NULL,
  ADD COLUMN IF NOT EXISTS promocao_valor_anual_total NUMERIC(10,2) NULL,
  ADD COLUMN IF NOT EXISTS promocao_valor_mensal_avulso NUMERIC(10,2) NULL,
  ADD COLUMN IF NOT EXISTS promocao_validade_fim DATE NULL;

COMMENT ON COLUMN public.configuracoes_plataforma.promocao_assinatura_ativa IS 'Ativa ou desativa a campanha promocional temporária de assinatura.';
COMMENT ON COLUMN public.configuracoes_plataforma.promocao_titulo IS 'Título ou selo exibido no modal de assinatura enquanto a promoção estiver vigente.';
COMMENT ON COLUMN public.configuracoes_plataforma.promocao_valor_mensal_anual IS 'Valor mensal de referência promocional do plano anual (ex.: 99.90).';
COMMENT ON COLUMN public.configuracoes_plataforma.promocao_valor_anual_total IS 'Valor total anual promocional calculado (promocao_valor_mensal_anual * 12).';
COMMENT ON COLUMN public.configuracoes_plataforma.promocao_valor_mensal_avulso IS 'Valor mensal avulso promocional opcional (sem fidelidade).';
COMMENT ON COLUMN public.configuracoes_plataforma.promocao_validade_fim IS 'Data limite (inclusiva) da campanha promocional de assinatura.';
