-- =============================================================================
-- Migration: 20261202_fix_rls_equipe_e_itens_combo.sql
-- Descrição: Compatibiliza as políticas RLS das tabelas de equipe e combos
--            (`servico_etapas_equipe`, `servico_etapa_profissionais`,
--            `agendamento_alocacoes_equipe`, `itens_combo`) para operação
--            da loja sem sessão JWT ativa no auth.uid(), seguindo o padrão
--            existente de isolamento lógico via `loja_id IS NOT NULL`.
-- Diretrizes: 100% Relacional (Zero JSONB), Idempotente, pt-BR
-- =============================================================================

-- 1. public.servico_etapas_equipe
ALTER TABLE public.servico_etapas_equipe ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.servico_etapas_equipe TO anon, authenticated;

DROP POLICY IF EXISTS "servico_etapas_equipe_loja_select_policy" ON public.servico_etapas_equipe;
DROP POLICY IF EXISTS "servico_etapas_equipe_loja_insert_policy" ON public.servico_etapas_equipe;
DROP POLICY IF EXISTS "servico_etapas_equipe_loja_update_policy" ON public.servico_etapas_equipe;
DROP POLICY IF EXISTS "servico_etapas_equipe_loja_delete_policy" ON public.servico_etapas_equipe;
DROP POLICY IF EXISTS "servico_etapas_equipe_public_select_policy" ON public.servico_etapas_equipe;
DROP POLICY IF EXISTS "servico_etapas_equipe_operacao_loja_policy" ON public.servico_etapas_equipe;

CREATE POLICY "servico_etapas_equipe_operacao_loja_policy" ON public.servico_etapas_equipe
  FOR ALL TO public
  USING (loja_id IS NOT NULL)
  WITH CHECK (loja_id IS NOT NULL);

-- 2. public.servico_etapa_profissionais
ALTER TABLE public.servico_etapa_profissionais ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.servico_etapa_profissionais TO anon, authenticated;

DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_select_policy" ON public.servico_etapa_profissionais;
DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_insert_policy" ON public.servico_etapa_profissionais;
DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_update_policy" ON public.servico_etapa_profissionais;
DROP POLICY IF EXISTS "servico_etapa_profissionais_loja_delete_policy" ON public.servico_etapa_profissionais;
DROP POLICY IF EXISTS "servico_etapa_profissionais_public_select_policy" ON public.servico_etapa_profissionais;
DROP POLICY IF EXISTS "servico_etapa_profissionais_operacao_loja_policy" ON public.servico_etapa_profissionais;

CREATE POLICY "servico_etapa_profissionais_operacao_loja_policy" ON public.servico_etapa_profissionais
  FOR ALL TO public
  USING (loja_id IS NOT NULL)
  WITH CHECK (loja_id IS NOT NULL);

-- 3. public.agendamento_alocacoes_equipe
ALTER TABLE public.agendamento_alocacoes_equipe ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.agendamento_alocacoes_equipe TO anon, authenticated;

DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_select_policy" ON public.agendamento_alocacoes_equipe;
DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_insert_policy" ON public.agendamento_alocacoes_equipe;
DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_update_policy" ON public.agendamento_alocacoes_equipe;
DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_loja_delete_policy" ON public.agendamento_alocacoes_equipe;
DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_public_insert_policy" ON public.agendamento_alocacoes_equipe;
DROP POLICY IF EXISTS "agendamento_alocacoes_equipe_operacao_loja_policy" ON public.agendamento_alocacoes_equipe;

CREATE POLICY "agendamento_alocacoes_equipe_operacao_loja_policy" ON public.agendamento_alocacoes_equipe
  FOR ALL TO public
  USING (loja_id IS NOT NULL)
  WITH CHECK (loja_id IS NOT NULL);

-- 4. public.itens_combo
ALTER TABLE public.itens_combo ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.itens_combo TO anon, authenticated;

DROP POLICY IF EXISTS "itens_combo_loja_all" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_select_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_insert_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_update_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_loja_delete_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_public_select_policy" ON public.itens_combo;
DROP POLICY IF EXISTS "itens_combo_operacao_loja_policy" ON public.itens_combo;

CREATE POLICY "itens_combo_operacao_loja_policy" ON public.itens_combo
  FOR ALL TO public
  USING (loja_id IS NOT NULL)
  WITH CHECK (loja_id IS NOT NULL);
