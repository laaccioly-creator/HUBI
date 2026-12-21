-- ==============================================================================
-- MIGRATION: 20261221120000_modulo_fiscal_e_carteira_prepaga.sql
-- Módulo: Módulo Fiscal Inteligente (NFC-e & NF-e) + Carteira Fiscal Pré-Paga
-- Governança: supabase-rls-guard, anti-jsonb-linter, pii-leak-detector
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Parâmetros Globais Não-Sensíveis (public.configuracoes_plataforma)
-- ------------------------------------------------------------------------------
ALTER TABLE public.configuracoes_plataforma
  ADD COLUMN IF NOT EXISTS custo_emissao_nota_fiscal NUMERIC(10,2) NOT NULL DEFAULT 0.10 CHECK (custo_emissao_nota_fiscal >= 0),
  ADD COLUMN IF NOT EXISTS valor_minimo_recarga_fiscal NUMERIC(10,2) NOT NULL DEFAULT 10.00 CHECK (valor_minimo_recarga_fiscal > 0),
  ADD COLUMN IF NOT EXISTS fiscal_provedor VARCHAR(40) NOT NULL DEFAULT 'inotafiscal',
  ADD COLUMN IF NOT EXISTS fiscal_ambiente VARCHAR(20) NOT NULL DEFAULT 'homologacao' CHECK (fiscal_ambiente IN ('homologacao', 'producao')),
  ADD COLUMN IF NOT EXISTS franquia_notas_mensal INT4 NOT NULL DEFAULT 400 CHECK (franquia_notas_mensal > 0);

COMMENT ON COLUMN public.configuracoes_plataforma.custo_emissao_nota_fiscal IS 'Tarifa debitada da carteira fiscal da loja por nota autorizada em produção';
COMMENT ON COLUMN public.configuracoes_plataforma.valor_minimo_recarga_fiscal IS 'Valor mínimo permitido para recarga Pix da carteira fiscal';
COMMENT ON COLUMN public.configuracoes_plataforma.fiscal_provedor IS 'Identificador do provedor fiscal ativo (ex: inotafiscal)';
COMMENT ON COLUMN public.configuracoes_plataforma.fiscal_ambiente IS 'Ambiente fiscal global da plataforma (homologacao ou producao)';
COMMENT ON COLUMN public.configuracoes_plataforma.franquia_notas_mensal IS 'Franquia mensal de referência para monitoramento de consumo fiscal na Área HUBI';

-- ------------------------------------------------------------------------------
-- 2. Credenciais Privadas do Provedor Fiscal (public.plataforma_credenciais_privadas)
--    Tabela já blindada via RLS estrito para Super Admin e service_role
-- ------------------------------------------------------------------------------
ALTER TABLE public.plataforma_credenciais_privadas
  ADD COLUMN IF NOT EXISTS fiscal_prod_api_key TEXT,
  ADD COLUMN IF NOT EXISTS fiscal_prod_api_secret TEXT,
  ADD COLUMN IF NOT EXISTS fiscal_sandbox_api_key TEXT,
  ADD COLUMN IF NOT EXISTS fiscal_sandbox_api_secret TEXT;

-- ------------------------------------------------------------------------------
-- 3. Configurações Fiscais e Carteira na Loja (public.lojas)
--    Reaproveita nome_fantasia, razao_social, tipo_documento, numero_documento e endereco_*
-- ------------------------------------------------------------------------------
ALTER TABLE public.lojas
  ADD COLUMN IF NOT EXISTS modulo_fiscal_ativo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fiscal_saldo NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS fiscal_alerta_saldo_baixo NUMERIC(10,2) NOT NULL DEFAULT 2.00,
  ADD COLUMN IF NOT EXISTS inscricao_estadual VARCHAR(30),
  ADD COLUMN IF NOT EXISTS regime_tributario VARCHAR(30) NOT NULL DEFAULT 'simples_nacional',
  ADD COLUMN IF NOT EXISTS certificado_digital_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS certificado_senha_criptografada TEXT,
  ADD COLUMN IF NOT EXISTS certificado_validade TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS csc_token_id VARCHAR(20),
  ADD COLUMN IF NOT EXISTS csc_codigo TEXT,
  ADD COLUMN IF NOT EXISTS serie_nfce INT4 NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS ultimo_numero_nfce INT4 NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS serie_nfe INT4 NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS ultimo_numero_nfe INT4 NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS aliquota_simples_padrao NUMERIC(5,2) NOT NULL DEFAULT 0.00;

-- ------------------------------------------------------------------------------
-- 4. Metadados Tributários de Produtos (public.produtos)
-- ------------------------------------------------------------------------------
ALTER TABLE public.produtos
  ADD COLUMN IF NOT EXISTS ncm VARCHAR(10),
  ADD COLUMN IF NOT EXISTS cest VARCHAR(10),
  ADD COLUMN IF NOT EXISTS origem_mercadoria INT2 NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cfop_padrao VARCHAR(10) NOT NULL DEFAULT '5102',
  ADD COLUMN IF NOT EXISTS csosn_padrao VARCHAR(10) NOT NULL DEFAULT '102',
  ADD COLUMN IF NOT EXISTS unidade_tributavel VARCHAR(10) NOT NULL DEFAULT 'UN';

-- ------------------------------------------------------------------------------
-- 5. Campos Fiscais Opcionais de Clientes para NF-e (public.clientes)
-- ------------------------------------------------------------------------------
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS inscricao_estadual VARCHAR(30),
  ADD COLUMN IF NOT EXISTS indicador_ie INT2 NOT NULL DEFAULT 9 CHECK (indicador_ie IN (1, 2, 9));

-- ------------------------------------------------------------------------------
-- 6. Nova Tabela Relacional: public.documentos_fiscais (Zero JSONB)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.documentos_fiscais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  tipo_documento VARCHAR(10) NOT NULL CHECK (tipo_documento IN ('NFCE', 'NFE')),
  ambiente VARCHAR(20) NOT NULL CHECK (ambiente IN ('homologacao', 'producao')),
  numero INT4 NOT NULL,
  serie INT4 NOT NULL,
  chave_acesso VARCHAR(44),
  protocolo_autorizacao VARCHAR(50),
  codigo_status_sefaz VARCHAR(10),
  status VARCHAR(20) NOT NULL DEFAULT 'processando' CHECK (status IN ('processando', 'autorizada', 'rejeitada', 'cancelada', 'erro')),
  motivo_status TEXT,
  valor_total NUMERIC(12,2) NOT NULL,
  xml_url TEXT,
  danfe_pdf_url TEXT,
  qrcode_url TEXT,
  emitido_em TIMESTAMPTZ,
  cancelado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documentos_fiscais_loja_criado
  ON public.documentos_fiscais(loja_id, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_documentos_fiscais_pedido
  ON public.documentos_fiscais(pedido_id);

CREATE INDEX IF NOT EXISTS idx_documentos_fiscais_chave
  ON public.documentos_fiscais(chave_acesso)
  WHERE chave_acesso IS NOT NULL;

COMMENT ON TABLE public.documentos_fiscais IS 'Registro relacional de documentos fiscais (NFC-e / NF-e) emitidos por loja';

ALTER TABLE public.documentos_fiscais ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "documentos_fiscais_select_policy" ON public.documentos_fiscais;
DROP POLICY IF EXISTS "documentos_fiscais_insert_policy" ON public.documentos_fiscais;
DROP POLICY IF EXISTS "documentos_fiscais_update_policy" ON public.documentos_fiscais;
DROP POLICY IF EXISTS "documentos_fiscais_delete_policy" ON public.documentos_fiscais;

CREATE POLICY "documentos_fiscais_select_policy"
  ON public.documentos_fiscais
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

CREATE POLICY "documentos_fiscais_insert_policy"
  ON public.documentos_fiscais
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

CREATE POLICY "documentos_fiscais_update_policy"
  ON public.documentos_fiscais
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

CREATE POLICY "documentos_fiscais_delete_policy"
  ON public.documentos_fiscais
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

GRANT ALL ON TABLE public.documentos_fiscais TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. Nova Tabela Relacional: public.loja_fiscal_transacoes (Ledger Auditável, Zero JSONB)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.loja_fiscal_transacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  usuario_id UUID NULL REFERENCES public.usuarios_loja(id) ON DELETE SET NULL,
  documento_fiscal_id UUID NULL REFERENCES public.documentos_fiscais(id) ON DELETE SET NULL,
  tipo VARCHAR(25) NOT NULL CHECK (tipo IN ('recarga_pix', 'consumo_nfce', 'consumo_nfe', 'estorno')),
  valor NUMERIC(12,2) NOT NULL,
  saldo_anterior NUMERIC(12,2) NOT NULL,
  saldo_posterior NUMERIC(12,2) NOT NULL,
  mp_payment_id TEXT UNIQUE NULL,
  status_pagamento VARCHAR(25) NOT NULL DEFAULT 'concluido' CHECK (status_pagamento IN ('pendente', 'concluido', 'cancelado')),
  descricao TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loja_fiscal_transacoes_loja_criado
  ON public.loja_fiscal_transacoes(loja_id, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_loja_fiscal_transacoes_mp_payment
  ON public.loja_fiscal_transacoes(mp_payment_id)
  WHERE mp_payment_id IS NOT NULL;

COMMENT ON TABLE public.loja_fiscal_transacoes IS 'Ledger relacional auditável de recargas Pix e consumo por emissão fiscal da loja';

ALTER TABLE public.loja_fiscal_transacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "loja_fiscal_transacoes_select_policy" ON public.loja_fiscal_transacoes;
DROP POLICY IF EXISTS "loja_fiscal_transacoes_insert_policy" ON public.loja_fiscal_transacoes;
DROP POLICY IF EXISTS "loja_fiscal_transacoes_update_policy" ON public.loja_fiscal_transacoes;
DROP POLICY IF EXISTS "loja_fiscal_transacoes_delete_policy" ON public.loja_fiscal_transacoes;

CREATE POLICY "loja_fiscal_transacoes_select_policy"
  ON public.loja_fiscal_transacoes
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

CREATE POLICY "loja_fiscal_transacoes_insert_policy"
  ON public.loja_fiscal_transacoes
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

CREATE POLICY "loja_fiscal_transacoes_update_policy"
  ON public.loja_fiscal_transacoes
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id))
  WITH CHECK (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

CREATE POLICY "loja_fiscal_transacoes_delete_policy"
  ON public.loja_fiscal_transacoes
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id));

GRANT ALL ON TABLE public.loja_fiscal_transacoes TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 8. RPCs Transacionais Atômicas + Monitor Executivo Área HUBI
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.debitar_saldo_fiscal_atomico(
  p_loja_id UUID,
  p_valor_tarifa NUMERIC,
  p_tipo VARCHAR,
  p_descricao TEXT,
  p_documento_fiscal_id UUID DEFAULT NULL,
  p_usuario_id UUID DEFAULT NULL
)
RETURNS TABLE (
  sucesso BOOLEAN,
  motivo VARCHAR,
  saldo_anterior NUMERIC,
  saldo_posterior NUMERIC,
  transacao_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saldo_atual NUMERIC(12,2);
  v_modulo_ativo BOOLEAN;
  v_tarifa NUMERIC(12,2);
  v_novo_saldo NUMERIC(12,2);
  v_transacao_id UUID;
BEGIN
  IF p_tipo NOT IN ('consumo_nfce', 'consumo_nfe') THEN
    RETURN QUERY SELECT FALSE, 'tipo_transacao_invalido'::VARCHAR, 0.00::NUMERIC, 0.00::NUMERIC, NULL::UUID;
    RETURN;
  END IF;

  v_tarifa := GREATEST(0.00, ROUND(COALESCE(p_valor_tarifa, 0.00), 2));

  SELECT
    COALESCE(l.fiscal_saldo, 0.00),
    COALESCE(l.modulo_fiscal_ativo, FALSE)
  INTO v_saldo_atual, v_modulo_ativo
  FROM public.lojas l
  WHERE l.id = p_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'loja_nao_encontrada'::VARCHAR, 0.00::NUMERIC, 0.00::NUMERIC, NULL::UUID;
    RETURN;
  END IF;

  IF NOT v_modulo_ativo THEN
    RETURN QUERY SELECT FALSE, 'modulo_fiscal_desativado'::VARCHAR, v_saldo_atual, v_saldo_atual, NULL::UUID;
    RETURN;
  END IF;

  IF v_saldo_atual < v_tarifa THEN
    RETURN QUERY SELECT FALSE, 'saldo_insuficiente'::VARCHAR, v_saldo_atual, v_saldo_atual, NULL::UUID;
    RETURN;
  END IF;

  v_novo_saldo := ROUND(v_saldo_atual - v_tarifa, 2);

  UPDATE public.lojas
  SET fiscal_saldo = v_novo_saldo
  WHERE id = p_loja_id;

  INSERT INTO public.loja_fiscal_transacoes (
    loja_id,
    usuario_id,
    documento_fiscal_id,
    tipo,
    valor,
    saldo_anterior,
    saldo_posterior,
    status_pagamento,
    descricao
  ) VALUES (
    p_loja_id,
    p_usuario_id,
    p_documento_fiscal_id,
    p_tipo,
    -v_tarifa,
    v_saldo_atual,
    v_novo_saldo,
    'concluido',
    COALESCE(NULLIF(TRIM(p_descricao), ''), 'Emissão de documento fiscal autorizada')
  )
  RETURNING id INTO v_transacao_id;

  RETURN QUERY SELECT TRUE, 'ok'::VARCHAR, v_saldo_atual, v_novo_saldo, v_transacao_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.creditar_recarga_fiscal_atomico(
  p_loja_id UUID,
  p_valor_recarga NUMERIC,
  p_mp_payment_id TEXT,
  p_transacao_id UUID DEFAULT NULL
)
RETURNS TABLE (
  sucesso BOOLEAN,
  ja_processado BOOLEAN,
  saldo_anterior NUMERIC,
  saldo_posterior NUMERIC,
  transacao_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saldo_atual NUMERIC(12,2);
  v_novo_saldo NUMERIC(12,2);
  v_valor_limpo NUMERIC(12,2);
  v_tx_existente_id UUID;
  v_tx_final_id UUID;
BEGIN
  v_valor_limpo := ROUND(COALESCE(p_valor_recarga, 0.00), 2);
  IF v_valor_limpo <= 0 THEN
    RETURN QUERY SELECT FALSE, FALSE, 0.00::NUMERIC, 0.00::NUMERIC, NULL::UUID;
    RETURN;
  END IF;

  -- Idempotência estrita por mp_payment_id já concluído
  IF p_mp_payment_id IS NOT NULL AND TRIM(p_mp_payment_id) <> '' THEN
    SELECT id INTO v_tx_existente_id
    FROM public.loja_fiscal_transacoes
    WHERE mp_payment_id = p_mp_payment_id
      AND status_pagamento = 'concluido'
    LIMIT 1;

    IF FOUND THEN
      SELECT COALESCE(fiscal_saldo, 0.00) INTO v_saldo_atual
      FROM public.lojas
      WHERE id = p_loja_id;
      RETURN QUERY SELECT TRUE, TRUE, COALESCE(v_saldo_atual, 0.00), COALESCE(v_saldo_atual, 0.00), v_tx_existente_id;
      RETURN;
    END IF;
  END IF;

  -- Trava pessimista na linha da loja
  SELECT COALESCE(fiscal_saldo, 0.00)
  INTO v_saldo_atual
  FROM public.lojas
  WHERE id = p_loja_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, FALSE, 0.00::NUMERIC, 0.00::NUMERIC, NULL::UUID;
    RETURN;
  END IF;

  v_novo_saldo := ROUND(v_saldo_atual + v_valor_limpo, 2);

  UPDATE public.lojas
  SET fiscal_saldo = v_novo_saldo
  WHERE id = p_loja_id;

  IF p_transacao_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.loja_fiscal_transacoes WHERE id = p_transacao_id AND loja_id = p_loja_id
  ) THEN
    UPDATE public.loja_fiscal_transacoes
    SET
      valor = v_valor_limpo,
      saldo_anterior = v_saldo_atual,
      saldo_posterior = v_novo_saldo,
      mp_payment_id = p_mp_payment_id,
      status_pagamento = 'concluido',
      descricao = COALESCE(NULLIF(TRIM(descricao), ''), 'Recarga de Créditos Fiscais via Pix')
    WHERE id = p_transacao_id
      AND loja_id = p_loja_id
    RETURNING id INTO v_tx_final_id;
  ELSE
    INSERT INTO public.loja_fiscal_transacoes (
      loja_id,
      tipo,
      valor,
      saldo_anterior,
      saldo_posterior,
      mp_payment_id,
      status_pagamento,
      descricao
    ) VALUES (
      p_loja_id,
      'recarga_pix',
      v_valor_limpo,
      v_saldo_atual,
      v_novo_saldo,
      p_mp_payment_id,
      'concluido',
      'Recarga de Créditos Fiscais via Pix'
    )
    RETURNING id INTO v_tx_final_id;
  END IF;

  RETURN QUERY SELECT TRUE, FALSE, v_saldo_atual, v_novo_saldo, v_tx_final_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.obter_monitor_fiscal_area_hubi(
  p_mes_inicio TIMESTAMPTZ DEFAULT date_trunc('month', NOW()),
  p_mes_fim TIMESTAMPTZ DEFAULT (date_trunc('month', NOW()) + INTERVAL '1 month')
)
RETURNS TABLE (
  notas_autorizadas_mes INT4,
  franquia_notas_mensal INT4,
  receita_recargas_mes NUMERIC,
  lojas_fiscal_ativo INT4,
  custo_emissao_nota_fiscal NUMERIC,
  fiscal_ambiente VARCHAR,
  fiscal_provedor VARCHAR
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notas INT4 := 0;
  v_franquia INT4 := 400;
  v_receita NUMERIC(12,2) := 0.00;
  v_lojas_ativas INT4 := 0;
  v_custo NUMERIC(10,2) := 0.10;
  v_ambiente VARCHAR(20) := 'homologacao';
  v_provedor VARCHAR(40) := 'inotafiscal';
BEGIN
  IF NOT public.eh_super_admin_plataforma() THEN
    RAISE EXCEPTION 'Acesso negado ao monitor fiscal da Área HUBI.';
  END IF;

  SELECT
    COALESCE(cp.franquia_notas_mensal, 400),
    COALESCE(cp.custo_emissao_nota_fiscal, 0.10),
    COALESCE(cp.fiscal_ambiente, 'homologacao'),
    COALESCE(cp.fiscal_provedor, 'inotafiscal')
  INTO v_franquia, v_custo, v_ambiente, v_provedor
  FROM public.configuracoes_plataforma cp
  WHERE cp.id = 1;

  SELECT COUNT(*)::INT4 INTO v_notas
  FROM public.documentos_fiscais df
  WHERE df.status = 'autorizada'
    AND COALESCE(df.emitido_em, df.criado_em) >= p_mes_inicio
    AND COALESCE(df.emitido_em, df.criado_em) < p_mes_fim;

  SELECT COALESCE(SUM(t.valor), 0.00)::NUMERIC(12,2) INTO v_receita
  FROM public.loja_fiscal_transacoes t
  WHERE t.tipo = 'recarga_pix'
    AND t.status_pagamento = 'concluido'
    AND t.criado_em >= p_mes_inicio
    AND t.criado_em < p_mes_fim;

  SELECT COUNT(*)::INT4 INTO v_lojas_ativas
  FROM public.lojas l
  WHERE l.modulo_fiscal_ativo = TRUE;

  RETURN QUERY
  SELECT
    v_notas,
    v_franquia,
    v_receita,
    v_lojas_ativas,
    v_custo,
    v_ambiente,
    v_provedor;
END;
$$;

REVOKE ALL ON FUNCTION public.debitar_saldo_fiscal_atomico(UUID, NUMERIC, VARCHAR, TEXT, UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.debitar_saldo_fiscal_atomico(UUID, NUMERIC, VARCHAR, TEXT, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.creditar_recarga_fiscal_atomico(UUID, NUMERIC, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.creditar_recarga_fiscal_atomico(UUID, NUMERIC, TEXT, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.obter_monitor_fiscal_area_hubi(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_monitor_fiscal_area_hubi(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 9. Bucket Privado Storage: certificados-fiscais
--    Upload autenticado isolado na pasta da própria loja (<loja_id>/...); leitura apenas service_role
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'certificados-fiscais',
  'certificados-fiscais',
  false,
  5242880,
  ARRAY['application/x-pkcs12', 'application/octet-stream']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "certificados_fiscais_insert_loja" ON storage.objects;
DROP POLICY IF EXISTS "certificados_fiscais_service_all" ON storage.objects;

CREATE POLICY "certificados_fiscais_insert_loja"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'certificados-fiscais'
    AND auth.uid() IS NOT NULL
    AND split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.usuario_pertence_loja(split_part(name, '/', 1)::uuid)
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
