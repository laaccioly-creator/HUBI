-- ==============================================================================
-- MIGRATION: 20261224200500_feedbacks_sistema.sql
-- Central de Feedbacks com IA (Erro, Sugestao de Melhoria e Elogio)
-- Exclusiva para usuarios autenticados (lojistas e equipe)
-- Modelagem relacional pura (sem JSONB) + RLS multi-tenant e super admin
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.feedbacks_sistema (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  usuario_id UUID NULL REFERENCES public.usuarios_loja(id) ON DELETE SET NULL,
  origem VARCHAR(25) NOT NULL CHECK (origem IN ('sistema_desktop', 'sistema_mobile', 'chat_rubi', 'chat_ajuda')),
  tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('erro', 'sugestao', 'elogio')),
  prioridade VARCHAR(15) NOT NULL DEFAULT 'media' CHECK (prioridade IN ('critica', 'alta', 'media', 'baixa')),
  status VARCHAR(20) NOT NULL DEFAULT 'novo' CHECK (status IN ('novo', 'em_analise', 'resolvido', 'arquivado')),
  titulo_resumo VARCHAR(160) NOT NULL,
  mensagem_usuario TEXT NOT NULL,
  resposta_ia TEXT NULL,
  rota_url VARCHAR(255) NULL,
  dispositivo_info VARCHAR(255) NULL,
  observacoes_admin TEXT NULL,
  resolvido_em TIMESTAMPTZ NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_sistema_prioridade_criado_em
  ON public.feedbacks_sistema (prioridade, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_feedbacks_sistema_loja_criado_em
  ON public.feedbacks_sistema (loja_id, criado_em DESC);

-- Trigger de atualizacao automatica da coluna atualizado_em
CREATE OR REPLACE FUNCTION public.fn_atualizar_timestamp_feedbacks_sistema()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.atualizado_em = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_atualizar_feedbacks_sistema_timestamp ON public.feedbacks_sistema;
CREATE TRIGGER trg_atualizar_feedbacks_sistema_timestamp
  BEFORE UPDATE ON public.feedbacks_sistema
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_atualizar_timestamp_feedbacks_sistema();

-- Privilegios explicitos: somente usuarios autenticados e service_role
REVOKE ALL ON TABLE public.feedbacks_sistema FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.feedbacks_sistema TO authenticated;
GRANT ALL ON TABLE public.feedbacks_sistema TO service_role;

-- Blindagem RLS obrigatoria
ALTER TABLE public.feedbacks_sistema ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedbacks_sistema_insert_loja" ON public.feedbacks_sistema;
DROP POLICY IF EXISTS "feedbacks_sistema_select_loja_ou_super_admin" ON public.feedbacks_sistema;
DROP POLICY IF EXISTS "feedbacks_sistema_update_super_admin" ON public.feedbacks_sistema;
DROP POLICY IF EXISTS "feedbacks_sistema_delete_super_admin" ON public.feedbacks_sistema;

CREATE POLICY "feedbacks_sistema_insert_loja"
  ON public.feedbacks_sistema
  FOR INSERT
  TO authenticated
  WITH CHECK (public.usuario_pertence_loja(loja_id));

CREATE POLICY "feedbacks_sistema_select_loja_ou_super_admin"
  ON public.feedbacks_sistema
  FOR SELECT
  TO authenticated
  USING (public.usuario_pertence_loja(loja_id) OR public.eh_super_admin_plataforma());

CREATE POLICY "feedbacks_sistema_update_super_admin"
  ON public.feedbacks_sistema
  FOR UPDATE
  TO authenticated
  USING (public.eh_super_admin_plataforma())
  WITH CHECK (public.eh_super_admin_plataforma());

CREATE POLICY "feedbacks_sistema_delete_super_admin"
  ON public.feedbacks_sistema
  FOR DELETE
  TO authenticated
  USING (public.eh_super_admin_plataforma());
