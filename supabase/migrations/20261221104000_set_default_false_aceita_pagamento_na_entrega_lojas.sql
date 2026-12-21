-- Altera apenas o valor padrão (DEFAULT) da coluna para novas lojas.
-- Lojas já existentes permanecem com o valor atualmente salvo.
ALTER TABLE public.lojas
  ALTER COLUMN aceita_pagamento_na_entrega SET DEFAULT false;

COMMENT ON COLUMN public.lojas.aceita_pagamento_na_entrega IS
  'Define se formas presenciais (Dinheiro, Cartão de Débito e Cartão de Crédito na maquininha) ficam disponíveis para pedidos de entrega no Catálogo Online. Padrão: false para novas lojas.';
