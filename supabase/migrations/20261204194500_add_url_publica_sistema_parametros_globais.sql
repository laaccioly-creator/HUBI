-- Adiciona coluna relacional explícita para a URL pública base do sistema (WhatsApp, Catálogo, Recibos, Agendamentos)
ALTER TABLE public.configuracoes_plataforma
  ADD COLUMN IF NOT EXISTS url_publica_sistema TEXT DEFAULT 'https://hubi-studio.ai.studio';

UPDATE public.configuracoes_plataforma
  SET url_publica_sistema = 'https://hubi-studio.ai.studio'
WHERE url_publica_sistema IS NULL OR TRIM(url_publica_sistema) = '';

COMMENT ON COLUMN public.configuracoes_plataforma.url_publica_sistema IS
  'URL base pública do sistema usada em links compartilhados via WhatsApp (confirmação de agendamento, cronograma de combos, recibos e catálogo online).';
