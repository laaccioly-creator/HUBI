-- Migration: Unidades Aferíveis (KG, G, L, ML, M, CM) nas RPCs do Catálogo Online
-- Data: 2026-12-26
-- Aditiva e cirúrgica: mantém assinaturas, retornos base, RLS e estrutura de tabelas intactos.
-- 1. rpc_criar_pedido_catalogo_seguro: preserva unidade_medida/tipo_unidade para as 6 unidades
--    e grava peso_solicitado_kg apenas com massa real em kg (KG direto, G / 1000, NULL para L/ML/M/CM).
-- 2. obter_pedido_para_pagamento_catalogo: inclui ip.tipo_unidade no JSONB dos itens.

CREATE OR REPLACE FUNCTION public.rpc_criar_pedido_catalogo_seguro(
  p_loja_id uuid,
  p_produto_ids uuid[],
  p_variacao_ids uuid[],
  p_quantidades numeric[],
  p_cliente_id uuid DEFAULT NULL,
  p_tabela_preco_solicitada text DEFAULT 'varejo',
  p_cupom_id uuid DEFAULT NULL,
  p_forma_entrega_id uuid DEFAULT NULL,
  p_valor_frete numeric DEFAULT 0,
  p_valor_taxa_domicilio numeric DEFAULT 0,
  p_levar_produto_no_atendimento boolean DEFAULT false,
  p_status_pagamento text DEFAULT 'aguardando_pagamento',
  p_forma_pagamento_catalogo text DEFAULT 'a_combinar',
  p_eh_venda_caderneta boolean DEFAULT false,
  p_ciclo_referencia_caderneta text DEFAULT NULL,
  p_data_vencimento_fiado date DEFAULT NULL,
  p_endereco_entrega text DEFAULT NULL,
  p_observacoes text DEFAULT NULL,
  p_nome_transportadora text DEFAULT NULL,
  p_servico_correios text DEFAULT NULL,
  p_tipo_operacao text DEFAULT 'entrega',
  p_cliente_nome_avulso text DEFAULT NULL,
  p_cliente_telefone_avulso text DEFAULT NULL,
  p_cliente_documento_avulso text DEFAULT NULL,
  p_cliente_email_avulso text DEFAULT NULL,
  p_data_venda timestamptz DEFAULT now()
)
RETURNS TABLE (
  pedido_id uuid,
  numero_pedido bigint,
  subtotal numeric,
  valor_desconto numeric,
  valor_frete numeric,
  valor_total numeric,
  itens_ids uuid[]
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, security_audit
AS $$
DECLARE
  v_loja record;
  v_prod public.produtos%ROWTYPE;
  v_var public.variacoes_produto%ROWTYPE;
  v_cupom public.cupons%ROWTYPE;
  v_forma_entrega public.formas_entrega%ROWTYPE;
  v_qtd_itens integer;
  v_idx integer;
  v_prod_id uuid;
  v_var_id uuid;
  v_qtd numeric;
  v_tabela_efetiva text;
  v_tabela_item text;
  v_atacado_ativo boolean;
  v_distribuidor_ativo boolean;
  v_criterio_atacado text;
  v_criterio_auto text;
  v_desc_atacado numeric(12,2) := 0;
  v_desc_auto numeric(12,2) := 0;
  v_qtd_min_atacado numeric(12,3) := 0;
  v_val_min_atacado numeric(12,2) := 0;
  v_sku_min_atacado numeric(12,3) := 0;
  v_qtd_min_auto numeric(12,3) := 0;
  v_val_min_auto numeric(12,2) := 0;
  v_sku_min_auto numeric(12,3) := 0;
  v_total_varejo numeric(12,2) := 0;
  v_total_pecas numeric(12,3) := 0;
  v_algum_sku_atacado boolean := false;
  v_algum_sku_auto boolean := false;
  v_elegivel_atacado boolean := false;
  v_elegivel_auto boolean := false;
  v_min_sku_item_atacado numeric(12,3) := 0;
  v_min_sku_item_auto numeric(12,3) := 0;
  v_preco_varejo numeric(12,2);
  v_preco_promo numeric(12,2);
  v_preco_explicit numeric(12,2);
  v_preco_unitario numeric(12,2);
  v_preco_custo numeric(12,2);
  v_subtotal_item numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_desconto_cupom numeric(12,2) := 0;
  v_cupom_codigo text := NULL;
  v_cupom_id_valido uuid := NULL;
  v_frete_gratis_cupom boolean := false;
  v_elegivel_frete_gratis_loja boolean := false;
  v_valor_frete numeric(12,2) := 0;
  v_valor_taxa_dom numeric(12,2) := 0;
  v_valor_total numeric(12,2) := 0;
  v_pedido_id uuid;
  v_numero_pedido bigint;
  v_item_id uuid;
  v_itens_ids uuid[] := ARRAY[]::uuid[];
  v_status_pagamento_seguro text;
  v_tipo_unidade text;
  v_unidade_medida text;
  v_eh_aferivel boolean;
  v_un_med_norm text;
  v_tipo_un_norm text;
  v_rotulo_variacao text;
  v_data_op timestamptz := COALESCE(p_data_venda, now());
  v_tel_avulso_norm text;
  v_cliente_id_efetivo uuid;
BEGIN
  -- 1. Guarda de bloqueio Honeypot / Anti-REA
  IF EXISTS (
    SELECT 1
    FROM information_schema.routines
    WHERE routine_schema = 'security_audit'
      AND routine_name = 'ator_esta_bloqueado'
  ) THEN
    IF security_audit.ator_esta_bloqueado() THEN
      RAISE EXCEPTION 'Operação bloqueada por política de segurança.';
    END IF;
  END IF;

  IF p_loja_id IS NULL THEN
    RAISE EXCEPTION 'Identificador da loja é obrigatório.';
  END IF;

  -- Normalização de telefone e vinculação automática a cliente já existente na loja
  v_tel_avulso_norm := public.normalizar_telefone_com_ddi(p_cliente_telefone_avulso);
  v_cliente_id_efetivo := p_cliente_id;
  IF v_cliente_id_efetivo IS NULL AND v_tel_avulso_norm IS NOT NULL AND length(v_tel_avulso_norm) >= 10 THEN
    SELECT c.id INTO v_cliente_id_efetivo
    FROM public.clientes c
    WHERE c.loja_id = p_loja_id
      AND (
        public.normalizar_telefone_com_ddi(c.telefone) = v_tel_avulso_norm
        OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_avulso_norm
      )
    ORDER BY c.criado_em ASC
    LIMIT 1;
  END IF;

  -- 2. Validação da loja, catálogo ativo e regras relacionais de precificação
  SELECT
    l.id,
    l.aceita_pedidos_online,
    l.tipos_venda,
    l.frete_gratis_ativo,
    l.frete_gratis_valor_minimo,
    l.desconto_padrao_atacado_percentual,
    l.tipo_minimo_padrao_atacado,
    l.qtd_minima_padrao_atacado,
    l.valor_minimo_padrao_atacado,
    l.qtd_minima_sku_padrao_atacado,
    l.desconto_padrao_autoatacado_percentual,
    l.tipo_minimo_padrao_autoatacado,
    l.qtd_minima_padrao_autoatacado,
    l.valor_minimo_padrao_autoatacado,
    l.qtd_minima_sku_padrao_autoatacado
  INTO v_loja
  FROM public.lojas l
  WHERE l.id = p_loja_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loja não localizada.';
  END IF;

  IF COALESCE(v_loja.aceita_pedidos_online, true) = false THEN
    RAISE EXCEPTION 'Esta loja não está aceitando pedidos online no momento.';
  END IF;

  -- 3. Validação estrutural dos arrays de itens
  v_qtd_itens := COALESCE(array_length(p_produto_ids, 1), 0);
  IF v_qtd_itens <= 0 THEN
    RAISE EXCEPTION 'O carrinho precisa conter ao menos um item válido.';
  END IF;

  IF COALESCE(array_length(p_variacao_ids, 1), 0) <> v_qtd_itens
     OR COALESCE(array_length(p_quantidades, 1), 0) <> v_qtd_itens THEN
    RAISE EXCEPTION 'Parâmetros inconsistentes para os itens do pedido.';
  END IF;

  -- Determina modalidades comerciais ativas e normaliza critérios estritamente (> 0)
  v_atacado_ativo := COALESCE((v_loja.tipos_venda->>'atacado')::boolean, false);
  v_distribuidor_ativo := COALESCE(
    (v_loja.tipos_venda->>'distribuidor')::boolean,
    (v_loja.tipos_venda->>'autoatacado')::boolean,
    false
  );

  v_desc_atacado := GREATEST(COALESCE(v_loja.desconto_padrao_atacado_percentual, 0), 0);
  v_qtd_min_atacado := GREATEST(COALESCE(v_loja.qtd_minima_padrao_atacado, 0), 0);
  v_val_min_atacado := GREATEST(COALESCE(v_loja.valor_minimo_padrao_atacado, 0), 0);
  v_sku_min_atacado := GREATEST(COALESCE(v_loja.qtd_minima_sku_padrao_atacado, 0), 0);

  v_criterio_atacado := CASE
    WHEN NOT v_atacado_ativo THEN NULL
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_atacado, '')) IN ('quantidade', 'quantidade_total') THEN
      CASE WHEN v_qtd_min_atacado > 0 THEN 'quantidade' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_atacado, '')) = 'valor' THEN
      CASE WHEN v_val_min_atacado > 0 THEN 'valor' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_atacado, '')) = 'minimo_sku' THEN 'minimo_sku'
    WHEN v_val_min_atacado > 0 THEN 'valor'
    WHEN v_qtd_min_atacado > 0 THEN 'quantidade'
    WHEN v_sku_min_atacado > 0 THEN 'minimo_sku'
    ELSE NULL
  END;

  v_desc_auto := GREATEST(COALESCE(v_loja.desconto_padrao_autoatacado_percentual, 0), 0);
  v_qtd_min_auto := GREATEST(COALESCE(v_loja.qtd_minima_padrao_autoatacado, 0), 0);
  v_val_min_auto := GREATEST(COALESCE(v_loja.valor_minimo_padrao_autoatacado, 0), 0);
  v_sku_min_auto := GREATEST(COALESCE(v_loja.qtd_minima_sku_padrao_autoatacado, 0), 0);

  v_criterio_auto := CASE
    WHEN NOT v_distribuidor_ativo THEN NULL
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_autoatacado, '')) IN ('quantidade', 'quantidade_total') THEN
      CASE WHEN v_qtd_min_auto > 0 THEN 'quantidade' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_autoatacado, '')) = 'valor' THEN
      CASE WHEN v_val_min_auto > 0 THEN 'valor' ELSE NULL END
    WHEN LOWER(COALESCE(v_loja.tipo_minimo_padrao_autoatacado, '')) = 'minimo_sku' THEN 'minimo_sku'
    WHEN v_val_min_auto > 0 THEN 'valor'
    WHEN v_qtd_min_auto > 0 THEN 'quantidade'
    WHEN v_sku_min_auto > 0 THEN 'minimo_sku'
    ELSE NULL
  END;

  -- 4A. Primeira passada: valida catálogo e acumula total varejo + peças + elegibilidade SKU
  FOR v_idx IN 1..v_qtd_itens LOOP
    v_var := NULL;
    v_prod_id := p_produto_ids[v_idx];
    v_var_id := p_variacao_ids[v_idx];
    v_qtd := p_quantidades[v_idx];

    IF v_prod_id IS NULL OR v_qtd IS NULL OR v_qtd <= 0 THEN
      RAISE EXCEPTION 'Item inválido ou quantidade não positiva no pedido.';
    END IF;

    SELECT *
    INTO v_prod
    FROM public.produtos p
    WHERE p.id = v_prod_id
      AND p.loja_id = p_loja_id
      AND COALESCE(p.ativo, true) = true
      AND COALESCE(p.exibir_catalogo, true) = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Um dos produtos selecionados não está disponível no catálogo.';
    END IF;

    IF v_var_id IS NOT NULL THEN
      SELECT *
      INTO v_var
      FROM public.variacoes_produto vp
      WHERE vp.id = v_var_id
        AND vp.produto_id = v_prod.id
        AND vp.loja_id = p_loja_id
        AND COALESCE(vp.ativo, true) = true;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Uma das variações selecionadas não está mais disponível.';
      END IF;
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_varejo := COALESCE(v_var.preco_venda_varejo, v_prod.preco_venda_varejo, 0);
    ELSE
      v_preco_varejo := COALESCE(v_prod.preco_venda_varejo, 0);
    END IF;

    v_total_varejo := v_total_varejo + (v_preco_varejo * v_qtd);
    v_total_pecas := v_total_pecas + v_qtd;

    IF v_criterio_atacado = 'minimo_sku' THEN
      v_min_sku_item_atacado := CASE
        WHEN v_prod.tipo_minimo_atacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_atacado, 0) > 0 THEN v_prod.qtd_minima_atacado
        WHEN v_sku_min_atacado > 0 THEN v_sku_min_atacado
        ELSE 0
      END;
      IF v_min_sku_item_atacado > 0 AND v_qtd >= v_min_sku_item_atacado THEN
        v_algum_sku_atacado := true;
      END IF;
    END IF;

    IF v_criterio_auto = 'minimo_sku' THEN
      v_min_sku_item_auto := CASE
        WHEN v_prod.tipo_minimo_autoatacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_autoatacado, 0) > 0 THEN v_prod.qtd_minima_autoatacado
        WHEN v_sku_min_auto > 0 THEN v_sku_min_auto
        ELSE 0
      END;
      IF v_min_sku_item_auto > 0 AND v_qtd >= v_min_sku_item_auto THEN
        v_algum_sku_auto := true;
      END IF;
    END IF;
  END LOOP;

  -- Determina a tabela efetiva exclusivamente no servidor (impede fraude via DevTools)
  v_elegivel_auto := v_distribuidor_ativo AND (
    (v_criterio_auto = 'valor' AND v_val_min_auto > 0 AND v_total_varejo >= v_val_min_auto) OR
    (v_criterio_auto = 'quantidade' AND v_qtd_min_auto > 0 AND v_total_pecas >= v_qtd_min_auto) OR
    (v_criterio_auto = 'minimo_sku' AND v_algum_sku_auto)
  );

  v_elegivel_atacado := v_atacado_ativo AND (
    (v_criterio_atacado = 'valor' AND v_val_min_atacado > 0 AND v_total_varejo >= v_val_min_atacado) OR
    (v_criterio_atacado = 'quantidade' AND v_qtd_min_atacado > 0 AND v_total_pecas >= v_qtd_min_atacado) OR
    (v_criterio_atacado = 'minimo_sku' AND v_algum_sku_atacado)
  );

  IF v_elegivel_auto THEN
    v_tabela_efetiva := 'autoatacado';
  ELSIF v_elegivel_atacado THEN
    v_tabela_efetiva := 'atacado';
  ELSE
    v_tabela_efetiva := 'varejo';
  END IF;

  -- 4B. Segunda passada de cálculo: soma subtotal autoritativo aplicando a tabela efetiva
  FOR v_idx IN 1..v_qtd_itens LOOP
    v_var := NULL;
    v_prod_id := p_produto_ids[v_idx];
    v_var_id := p_variacao_ids[v_idx];
    v_qtd := p_quantidades[v_idx];

    SELECT * INTO v_prod FROM public.produtos p WHERE p.id = v_prod_id AND p.loja_id = p_loja_id;
    IF v_var_id IS NOT NULL THEN
      SELECT * INTO v_var FROM public.variacoes_produto vp WHERE vp.id = v_var_id AND vp.produto_id = v_prod.id AND vp.loja_id = p_loja_id;
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_varejo := COALESCE(v_var.preco_venda_varejo, v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_var.preco_promocional, 0) > 0 THEN v_var.preco_promocional
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    ELSE
      v_preco_varejo := COALESCE(v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    END IF;

    v_tabela_item := v_tabela_efetiva;
    IF v_criterio_auto = 'minimo_sku' OR v_criterio_atacado = 'minimo_sku' THEN
      v_min_sku_item_auto := CASE
        WHEN v_criterio_auto = 'minimo_sku' AND v_prod.tipo_minimo_autoatacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_autoatacado, 0) > 0 THEN v_prod.qtd_minima_autoatacado
        WHEN v_criterio_auto = 'minimo_sku' AND v_sku_min_auto > 0 THEN v_sku_min_auto
        ELSE 0
      END;
      v_min_sku_item_atacado := CASE
        WHEN v_criterio_atacado = 'minimo_sku' AND v_prod.tipo_minimo_atacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_atacado, 0) > 0 THEN v_prod.qtd_minima_atacado
        WHEN v_criterio_atacado = 'minimo_sku' AND v_sku_min_atacado > 0 THEN v_sku_min_atacado
        ELSE 0
      END;

      IF v_distribuidor_ativo AND v_criterio_auto = 'minimo_sku' AND v_min_sku_item_auto > 0 AND v_qtd >= v_min_sku_item_auto THEN
        v_tabela_item := 'autoatacado';
      ELSIF v_atacado_ativo AND v_criterio_atacado = 'minimo_sku' AND v_min_sku_item_atacado > 0 AND v_qtd >= v_min_sku_item_atacado THEN
        IF v_tabela_item <> 'autoatacado' THEN v_tabela_item := 'atacado'; END IF;
      ELSIF v_tabela_item = 'autoatacado' AND v_criterio_auto = 'minimo_sku' THEN
        v_tabela_item := CASE WHEN v_atacado_ativo AND v_criterio_atacado <> 'minimo_sku' AND v_elegivel_atacado THEN 'atacado' ELSE 'varejo' END;
      ELSIF v_tabela_item = 'atacado' AND v_criterio_atacado = 'minimo_sku' THEN
        v_tabela_item := 'varejo';
      END IF;
    END IF;

    IF v_tabela_item = 'autoatacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_autoatacado, 0), NULLIF(v_prod.preco_venda_autoatacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_autoatacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_auto > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_auto / 100.0), 2);
      ELSE
        IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
          v_preco_unitario := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        ELSE
          v_preco_unitario := COALESCE(NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        END IF;
      END IF;
    ELSIF v_tabela_item = 'atacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_atacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_atacado > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_atacado / 100.0), 2);
      ELSE
        v_preco_unitario := v_preco_varejo;
      END IF;
    ELSE
      v_preco_unitario := COALESCE(v_preco_promo, v_preco_varejo);
    END IF;

    v_subtotal_item := ROUND(v_preco_unitario * v_qtd, 2);
    v_subtotal := ROUND(v_subtotal + v_subtotal_item, 2);
  END LOOP;

  -- 5. Validação e recálculo de cupom de desconto no servidor
  IF p_cupom_id IS NOT NULL THEN
    SELECT *
    INTO v_cupom
    FROM public.cupons c
    WHERE c.id = p_cupom_id
      AND c.loja_id = p_loja_id
      AND COALESCE(c.ativo, true) = true;

    IF FOUND THEN
      IF (v_cupom.data_inicio IS NULL OR v_cupom.data_inicio <= now())
         AND (v_cupom.data_fim IS NULL OR v_cupom.data_fim >= now())
         AND (v_cupom.limite_usos IS NULL OR COALESCE(v_cupom.usos_count, 0) < v_cupom.limite_usos)
         AND (COALESCE(v_cupom.tem_valor_minimo, false) = false OR v_subtotal >= COALESCE(v_cupom.valor_minimo_carrinho, 0)) THEN

        v_cupom_id_valido := v_cupom.id;
        v_cupom_codigo := v_cupom.codigo;

        IF v_cupom.tipo = 'desconto_fixo' THEN
          v_desconto_cupom := LEAST(v_subtotal, GREATEST(ROUND(COALESCE(v_cupom.valor, 0), 2), 0));
        ELSIF v_cupom.tipo = 'desconto_percentual' THEN
          v_desconto_cupom := LEAST(v_subtotal, ROUND(v_subtotal * GREATEST(COALESCE(v_cupom.valor, 0), 0) / 100.0, 2));
        ELSIF v_cupom.tipo = 'frete_gratis' THEN
          v_frete_gratis_cupom := true;
        END IF;
      END IF;
    END IF;
  END IF;

  -- 6. Validação de frete e taxa de domicílio
  v_elegivel_frete_gratis_loja := COALESCE(v_loja.frete_gratis_ativo, false) = true
    AND v_subtotal >= COALESCE(v_loja.frete_gratis_valor_minimo, 0);

  IF v_frete_gratis_cupom OR v_elegivel_frete_gratis_loja THEN
    v_valor_frete := 0;
  ELSE
    v_valor_frete := GREATEST(ROUND(COALESCE(p_valor_frete, 0), 2), 0);
    IF p_forma_entrega_id IS NOT NULL THEN
      SELECT *
      INTO v_forma_entrega
      FROM public.formas_entrega fe
      WHERE fe.id = p_forma_entrega_id
        AND fe.loja_id = p_loja_id
        AND COALESCE(fe.ativo, true) = true;

      IF FOUND AND v_forma_entrega.tipo = 'taxa_fixa' AND COALESCE(v_forma_entrega.valor_taxa, 0) > 0 THEN
        v_valor_frete := GREATEST(v_valor_frete, ROUND(v_forma_entrega.valor_taxa, 2));
      END IF;
    END IF;
  END IF;

  v_valor_taxa_dom := GREATEST(ROUND(COALESCE(p_valor_taxa_domicilio, 0), 2), 0);
  v_valor_total := GREATEST(ROUND(v_subtotal + v_valor_frete + v_valor_taxa_dom - v_desconto_cupom, 2), 0);

  v_status_pagamento_seguro := CASE
    WHEN p_status_pagamento IN ('aguardando_pesagem', 'aguardando_pagamento', 'fiado', 'caderneta') THEN p_status_pagamento
    ELSE 'aguardando_pagamento'
  END;

  -- 7. Inserção atômica do pedido
  INSERT INTO public.pedidos (
    loja_id,
    cliente_id,
    origem,
    status,
    status_pagamento,
    forma_pagamento_catalogo,
    eh_venda_caderneta,
    ciclo_referencia_caderneta,
    data_vencimento_fiado,
    fiado_quitado,
    tabela_preco_aplicada,
    subtotal,
    subtotal_produtos,
    valor_frete,
    valor_taxa_domicilio,
    levar_produto_no_atendimento,
    valor_desconto,
    valor_total,
    saldo_devedor,
    troco_para,
    cupom_id,
    cupom_codigo,
    valor_desconto_cupom,
    endereco_entrega,
    observacoes,
    forma_entrega_id,
    nome_transportadora,
    servico_correios,
    tipo_operacao,
    cliente_nome_avulso,
    cliente_telefone_avulso,
    cliente_documento_avulso,
    cliente_email_avulso,
    data_venda,
    criado_em,
    atualizado_em
  )
  VALUES (
    p_loja_id,
    v_cliente_id_efetivo,
    'catalogo_online',
    'pendente',
    v_status_pagamento_seguro,
    COALESCE(NULLIF(TRIM(p_forma_pagamento_catalogo), ''), 'a_combinar'),
    COALESCE(p_eh_venda_caderneta, false),
    p_ciclo_referencia_caderneta,
    p_data_vencimento_fiado,
    false,
    v_tabela_efetiva,
    v_subtotal,
    v_subtotal,
    v_valor_frete,
    v_valor_taxa_dom,
    COALESCE(p_levar_produto_no_atendimento, false),
    v_desconto_cupom,
    v_valor_total,
    v_valor_total,
    NULL,
    v_cupom_id_valido,
    v_cupom_codigo,
    v_desconto_cupom,
    p_endereco_entrega,
    NULLIF(TRIM(COALESCE(p_observacoes, '')), ''),
    p_forma_entrega_id,
    p_nome_transportadora,
    p_servico_correios,
    COALESCE(NULLIF(TRIM(p_tipo_operacao), ''), 'entrega'),
    p_cliente_nome_avulso,
    COALESCE(v_tel_avulso_norm, NULLIF(TRIM(p_cliente_telefone_avulso), '')),
    p_cliente_documento_avulso,
    p_cliente_email_avulso,
    v_data_op,
    v_data_op,
    v_data_op
  )
  RETURNING id, public.pedidos.numero_pedido
  INTO v_pedido_id, v_numero_pedido;

  -- 8. Inserção atômica dos itens com snapshot de preço e custo autoritativo
  FOR v_idx IN 1..v_qtd_itens LOOP
    v_var := NULL;
    v_prod_id := p_produto_ids[v_idx];
    v_var_id := p_variacao_ids[v_idx];
    v_qtd := p_quantidades[v_idx];

    SELECT *
    INTO v_prod
    FROM public.produtos p
    WHERE p.id = v_prod_id
      AND p.loja_id = p_loja_id;

    IF v_var_id IS NOT NULL THEN
      SELECT *
      INTO v_var
      FROM public.variacoes_produto vp
      WHERE vp.id = v_var_id
        AND vp.produto_id = v_prod.id
        AND vp.loja_id = p_loja_id;
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_varejo := COALESCE(v_var.preco_venda_varejo, v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_var.preco_promocional, 0) > 0 THEN v_var.preco_promocional
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    ELSE
      v_preco_varejo := COALESCE(v_prod.preco_venda_varejo, 0);
      v_preco_promo := CASE
        WHEN COALESCE(v_prod.promocao_ativa, false) = true AND COALESCE(v_prod.preco_promocional, 0) > 0 THEN v_prod.preco_promocional
        ELSE NULL
      END;
    END IF;

    v_tabela_item := v_tabela_efetiva;
    IF v_criterio_auto = 'minimo_sku' OR v_criterio_atacado = 'minimo_sku' THEN
      v_min_sku_item_auto := CASE
        WHEN v_criterio_auto = 'minimo_sku' AND v_prod.tipo_minimo_autoatacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_autoatacado, 0) > 0 THEN v_prod.qtd_minima_autoatacado
        WHEN v_criterio_auto = 'minimo_sku' AND v_sku_min_auto > 0 THEN v_sku_min_auto
        ELSE 0
      END;
      v_min_sku_item_atacado := CASE
        WHEN v_criterio_atacado = 'minimo_sku' AND v_prod.tipo_minimo_atacado = 'minimo_sku' AND COALESCE(v_prod.qtd_minima_atacado, 0) > 0 THEN v_prod.qtd_minima_atacado
        WHEN v_criterio_atacado = 'minimo_sku' AND v_sku_min_atacado > 0 THEN v_sku_min_atacado
        ELSE 0
      END;

      IF v_distribuidor_ativo AND v_criterio_auto = 'minimo_sku' AND v_min_sku_item_auto > 0 AND v_qtd >= v_min_sku_item_auto THEN
        v_tabela_item := 'autoatacado';
      ELSIF v_atacado_ativo AND v_criterio_atacado = 'minimo_sku' AND v_min_sku_item_atacado > 0 AND v_qtd >= v_min_sku_item_atacado THEN
        IF v_tabela_item <> 'autoatacado' THEN v_tabela_item := 'atacado'; END IF;
      ELSIF v_tabela_item = 'autoatacado' AND v_criterio_auto = 'minimo_sku' THEN
        v_tabela_item := CASE WHEN v_atacado_ativo AND v_criterio_atacado <> 'minimo_sku' AND v_elegivel_atacado THEN 'atacado' ELSE 'varejo' END;
      ELSIF v_tabela_item = 'atacado' AND v_criterio_atacado = 'minimo_sku' THEN
        v_tabela_item := 'varejo';
      END IF;
    END IF;

    IF v_tabela_item = 'autoatacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_autoatacado, 0), NULLIF(v_prod.preco_venda_autoatacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_autoatacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_auto > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_auto / 100.0), 2);
      ELSE
        IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
          v_preco_unitario := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        ELSE
          v_preco_unitario := COALESCE(NULLIF(v_prod.preco_venda_atacado, 0), v_preco_varejo);
        END IF;
      END IF;
    ELSIF v_tabela_item = 'atacado' THEN
      IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
        v_preco_explicit := COALESCE(NULLIF(v_var.preco_venda_atacado, 0), NULLIF(v_prod.preco_venda_atacado, 0));
      ELSE
        v_preco_explicit := NULLIF(v_prod.preco_venda_atacado, 0);
      END IF;

      IF v_preco_explicit IS NOT NULL THEN
        v_preco_unitario := v_preco_explicit;
      ELSIF v_desc_atacado > 0 THEN
        v_preco_unitario := ROUND(v_preco_varejo * (1 - v_desc_atacado / 100.0), 2);
      ELSE
        v_preco_unitario := v_preco_varejo;
      END IF;
    ELSE
      v_preco_unitario := COALESCE(v_preco_promo, v_preco_varejo);
    END IF;

    IF v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN
      v_preco_custo := COALESCE(v_var.preco_custo, v_prod.preco_custo, 0);
      v_rotulo_variacao := NULLIF(TRIM(CONCAT(v_var.valor_variacao_1, ' ', COALESCE(v_var.valor_variacao_2, ''))), '');
    ELSE
      v_preco_custo := COALESCE(v_prod.preco_custo, 0);
      v_rotulo_variacao := NULL;
    END IF;

    v_un_med_norm := LOWER(NULLIF(TRIM(v_prod.unidade_medida), ''));
    v_tipo_un_norm := LOWER(NULLIF(TRIM(v_prod.tipo_unidade), ''));
    v_tipo_unidade := CASE
      WHEN v_un_med_norm IN ('kg', 'g', 'l', 'ml', 'm', 'cm') THEN v_un_med_norm
      WHEN v_tipo_un_norm IN ('kg', 'g', 'l', 'ml', 'm', 'cm') THEN v_tipo_un_norm
      ELSE COALESCE(v_tipo_un_norm, v_un_med_norm, 'un')
    END;
    v_eh_aferivel := v_tipo_unidade IN ('kg', 'g', 'l', 'ml', 'm', 'cm');
    v_unidade_medida := CASE
      WHEN v_eh_aferivel THEN UPPER(v_tipo_unidade)
      WHEN v_un_med_norm IS NOT NULL THEN UPPER(v_un_med_norm)
      ELSE 'UN'
    END;

    v_subtotal_item := ROUND(v_preco_unitario * v_qtd, 2);

    INSERT INTO public.itens_pedido (
      loja_id,
      pedido_id,
      produto_id,
      tipo_item,
      variacao_id,
      tabela_preco_utilizada,
      nome_produto,
      rotulo_variacao,
      preco_custo_unitario,
      preco_venda_unitario,
      quantidade,
      quantidade_solicitada,
      unidade_medida,
      tipo_unidade,
      peso_solicitado_kg,
      subtotal,
      criado_em
    )
    VALUES (
      p_loja_id,
      v_pedido_id,
      v_prod.id,
      COALESCE(v_prod.tipo_item, 'produto'),
      CASE WHEN v_var_id IS NOT NULL AND v_var.id IS NOT NULL THEN v_var.id ELSE NULL END,
      v_tabela_item,
      v_prod.nome,
      v_rotulo_variacao,
      v_preco_custo,
      v_preco_unitario,
      v_qtd,
      v_qtd,
      v_unidade_medida,
      v_tipo_unidade,
      CASE
        WHEN v_tipo_unidade = 'kg' THEN v_qtd
        WHEN v_tipo_unidade = 'g' THEN ROUND(v_qtd / 1000.0, 3)
        ELSE NULL
      END,
      v_subtotal_item,
      v_data_op
    )
    RETURNING id INTO v_item_id;

    v_itens_ids := array_append(v_itens_ids, v_item_id);
  END LOOP;

  RETURN QUERY
  SELECT
    v_pedido_id,
    v_numero_pedido,
    v_subtotal,
    v_desconto_cupom,
    v_valor_frete,
    v_valor_total,
    v_itens_ids;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_criar_pedido_catalogo_seguro(
  uuid, uuid[], uuid[], numeric[], uuid, text, uuid, uuid, numeric, numeric,
  boolean, text, text, boolean, text, date, text, text, text, text, text,
  text, text, text, text, timestamptz
) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.obter_pedido_para_pagamento_catalogo(
  p_pedido_id UUID,
  p_slug_catalogo VARCHAR
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loja_id UUID;
  v_pedido RECORD;
  v_itens JSONB;
  v_cliente RECORD;
  v_slug_limpo VARCHAR;
BEGIN
  v_slug_limpo := LOWER(TRIM(COALESCE(p_slug_catalogo, '')));

  -- 1. Validar que o slug corresponde a uma loja ativa existente
  SELECT id INTO v_loja_id
  FROM public.lojas
  WHERE LOWER(TRIM(slug_catalogo)) = v_slug_limpo
     OR id::text = v_slug_limpo
  LIMIT 1;

  IF v_loja_id IS NULL THEN
    RETURN jsonb_build_object(
      'sucesso', false,
      'codigo', 'LOJA_NAO_ENCONTRADA',
      'mensagem', 'Loja não identificada pelo catálogo informado.'
    );
  END IF;

  -- 2. Buscar o pedido garantindo isolamento estrito de tenant (loja_id)
  SELECT
    p.id,
    p.numero_pedido,
    p.loja_id,
    p.cliente_id,
    p.status,
    p.status_pagamento,
    p.subtotal,
    p.subtotal_produtos,
    p.valor_frete,
    p.valor_desconto,
    p.valor_desconto_cupom,
    p.valor_total,
    p.saldo_devedor,
    p.cliente_nome_avulso,
    p.cliente_telefone_avulso,
    p.forma_pagamento_catalogo,
    p.criado_em,
    p.atualizado_em
  INTO v_pedido
  FROM public.pedidos p
  WHERE p.id = p_pedido_id AND p.loja_id = v_loja_id;

  IF v_pedido.id IS NULL THEN
    RETURN jsonb_build_object(
      'sucesso', false,
      'codigo', 'PEDIDO_NAO_ENCONTRADO',
      'mensagem', 'Pedido não encontrado ou não pertence a esta unidade.'
    );
  END IF;

  -- 3. Obter dados seguros do cliente associado se houver (sem expor PII desnecessário)
  IF v_pedido.cliente_id IS NOT NULL THEN
    SELECT
      c.id,
      c.nome,
      c.permite_caderneta,
      COALESCE(c.saldo_devedor_caderneta, 0) AS saldo_devedor_caderneta,
      COALESCE(c.limite_credito_caderneta, 0) AS limite_credito_caderneta
    INTO v_cliente
    FROM public.clientes c
    WHERE c.id = v_pedido.cliente_id AND c.loja_id = v_loja_id;
  END IF;

  -- 4. Obter itens do pedido com histórico de pesagem e subtotais
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ip.id,
        'produto_id', ip.produto_id,
        'nome_produto', ip.nome_produto,
        'rotulo_variacao', ip.rotulo_variacao,
        'quantidade', ip.quantidade,
        'quantidade_solicitada', COALESCE(ip.quantidade_solicitada, ip.quantidade),
        'peso_solicitado_kg', ip.peso_solicitado_kg,
        'peso_real_kg', ip.peso_real_kg,
        'preco_venda_unitario', ip.preco_venda_unitario,
        'subtotal', ip.subtotal,
        'unidade_medida', ip.unidade_medida,
        'tipo_unidade', ip.tipo_unidade
      ) ORDER BY ip.criado_em ASC
    ),
    '[]'::jsonb
  )
  INTO v_itens
  FROM public.itens_pedido ip
  WHERE ip.pedido_id = v_pedido.id AND ip.loja_id = v_loja_id;

  RETURN jsonb_build_object(
    'sucesso', true,
    'pedido', jsonb_build_object(
      'id', v_pedido.id,
      'numero_pedido', v_pedido.numero_pedido,
      'loja_id', v_pedido.loja_id,
      'cliente_id', v_pedido.cliente_id,
      'status', v_pedido.status,
      'status_pagamento', v_pedido.status_pagamento,
      'subtotal', v_pedido.subtotal,
      'subtotal_produtos', v_pedido.subtotal_produtos,
      'valor_frete', v_pedido.valor_frete,
      'valor_desconto', v_pedido.valor_desconto,
      'valor_desconto_cupom', v_pedido.valor_desconto_cupom,
      'valor_total', v_pedido.valor_total,
      'saldo_devedor', v_pedido.saldo_devedor,
      'cliente_nome_avulso', v_pedido.cliente_nome_avulso,
      'cliente_telefone_avulso', v_pedido.cliente_telefone_avulso,
      'forma_pagamento_catalogo', v_pedido.forma_pagamento_catalogo,
      'criado_em', v_pedido.criado_em,
      'itens', v_itens,
      'cliente', CASE 
        WHEN v_cliente.id IS NOT NULL THEN jsonb_build_object(
          'id', v_cliente.id,
          'nome', v_cliente.nome,
          'permite_caderneta', COALESCE(v_cliente.permite_caderneta, false),
          'saldo_devedor_caderneta', v_cliente.saldo_devedor_caderneta,
          'limite_credito_caderneta', v_cliente.limite_credito_caderneta
        )
        ELSE NULL 
      END
    )
  );
END;
$$;

COMMENT ON FUNCTION public.obter_pedido_para_pagamento_catalogo(UUID, VARCHAR) IS 
  'Consulta segura e pública de dados de pedido para quitação online após separação/pesagem balança no catálogo.';

-- Conceder permissão de execução
GRANT EXECUTE ON FUNCTION public.obter_pedido_para_pagamento_catalogo(UUID, VARCHAR) TO anon;
GRANT EXECUTE ON FUNCTION public.obter_pedido_para_pagamento_catalogo(UUID, VARCHAR) TO authenticated;
GRANT EXECUTE ON FUNCTION public.obter_pedido_para_pagamento_catalogo(UUID, VARCHAR) TO service_role;

NOTIFY pgrst, 'reload schema';
