ALTER TABLE public.lojas
  ADD COLUMN IF NOT EXISTS aceita_pagamento_na_entrega BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.lojas.aceita_pagamento_na_entrega IS
  'Define se formas presenciais (Dinheiro, Cartão de Débito e Cartão de Crédito na maquininha) ficam disponíveis para pedidos de entrega no Catálogo Online.';
