-- Migration: Controle opt-in de resposta em voz (TTS puro) por sessão WhatsApp
ALTER TABLE public.whatsapp_sessoes
  ADD COLUMN IF NOT EXISTS resposta_voz_ativa BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.whatsapp_sessoes.resposta_voz_ativa IS
  'Flag opt-in por sessão indicando se o cliente ativou respostas em áudio (TTS) da Rubi IA';

-- Garantir RLS ativo conforme governança supabase-rls-guard
ALTER TABLE public.whatsapp_sessoes ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
