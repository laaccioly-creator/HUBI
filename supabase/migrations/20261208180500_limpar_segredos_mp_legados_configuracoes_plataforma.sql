-- ==============================================================================
-- Migration: 20261208180500_limpar_segredos_mp_legados_configuracoes_plataforma.sql
-- Objetivo: Remover segredos privados legados de Mercado Pago da tabela pública
--   public.configuracoes_plataforma após migração para plataforma_credenciais_privadas
--   e deploy validado das Edge Functions (Peixinho 2).
-- ==============================================================================

UPDATE public.configuracoes_plataforma
SET
  mp_access_token = NULL,
  mp_webhook_secret = NULL
WHERE id = 1
  AND (mp_access_token IS NOT NULL OR mp_webhook_secret IS NOT NULL);
