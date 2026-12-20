-- ============================================================================
-- Migration: 20261220223000_corrigir_integridade_financeiro_entrega_caixa.sql
-- Escopo:
--   1) Corrigir public.fn_gerar_financeiro_pagamento() para gravar forma_pagamento real
--      a partir de public.formas_pagamento + saneamento dos pedidos #103, #104 e #109.
--   2) Saneamento de public.pedido_entregas.status_envio nos pedidos #107 e #108.
--   3) Sincronizacao em tempo real dos totais de public.sessoes_caixa enquanto status = 'ABERTO'.
-- ============================================================================

-- 1. Ponto 1: Atualizar public.fn_gerar_financeiro_pagamento() preservando toda a logica
-- e preenchendo explicitamente forma_pagamento com base em public.formas_pagamento.
CREATE OR REPLACE FUNCTION public.fn_gerar_financeiro_pagamento()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_data_vencimento_fiado DATE;
    v_numero_pedido BIGINT;
    v_transacao_pendente_id UUID;
    v_valor_pendente NUMERIC(12,2);
    v_fp_tipo VARCHAR(50);
    v_fp_nome VARCHAR(120);
    v_forma_pagamento VARCHAR(50);
BEGIN
    -- Resolver forma de pagamento real na tabela public.formas_pagamento (isolada por loja_id)
    IF NEW.forma_pagamento_id IS NOT NULL THEN
        SELECT LOWER(TRIM(tipo)), LOWER(TRIM(nome))
        INTO v_fp_tipo, v_fp_nome
        FROM public.formas_pagamento
        WHERE id = NEW.forma_pagamento_id
          AND loja_id = NEW.loja_id
        LIMIT 1;
    END IF;

    IF NEW.eh_pagamento_fiado IS TRUE THEN
        v_forma_pagamento := 'fiado';
    ELSIF v_fp_tipo IN ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'fiado', 'caderneta', 'outro') THEN
        v_forma_pagamento := v_fp_tipo;
    ELSIF COALESCE(v_fp_nome, '') LIKE '%pix%' THEN
        v_forma_pagamento := 'pix';
    ELSIF COALESCE(v_fp_nome, '') LIKE '%deb%' OR COALESCE(v_fp_nome, '') LIKE '%déb%' THEN
        v_forma_pagamento := 'cartao_debito';
    ELSIF COALESCE(v_fp_nome, '') LIKE '%cred%' OR COALESCE(v_fp_nome, '') LIKE '%créd%' THEN
        v_forma_pagamento := 'cartao_credito';
    ELSIF COALESCE(v_fp_nome, '') LIKE '%dinheiro%' THEN
        v_forma_pagamento := 'dinheiro';
    ELSIF COALESCE(v_fp_nome, '') LIKE '%fiado%' THEN
        v_forma_pagamento := 'fiado';
    ELSIF COALESCE(v_fp_nome, '') LIKE '%caderneta%' THEN
        v_forma_pagamento := 'caderneta';
    ELSE
        v_forma_pagamento := 'dinheiro';
    END IF;

    -- Se for pagamento/registro a prazo (Fiado)
    IF NEW.eh_pagamento_fiado IS TRUE THEN
        -- Buscar data de vencimento acordada e numero do pedido
        SELECT data_vencimento_fiado, numero_pedido
        INTO v_data_vencimento_fiado, v_numero_pedido
        FROM public.pedidos
        WHERE id = NEW.pedido_id;

        INSERT INTO public.transacoes_financeiras (
            loja_id,
            tipo,
            categoria,
            descricao,
            valor,
            forma_pagamento,
            data_vencimento,
            data_pagamento,
            status,
            pedido_id
        ) VALUES (
            NEW.loja_id,
            'ENTRADA',
            'Venda a Prazo (Fiado)',
            'Venda a Prazo (Fiado) - Pedido #' || COALESCE(v_numero_pedido::text, SUBSTRING(NEW.pedido_id::text, 1, 8)),
            NEW.valor_liquido,
            v_forma_pagamento,
            COALESCE(v_data_vencimento_fiado, (CURRENT_DATE + INTERVAL '30 days')::DATE),
            NULL,
            'pendente',
            NEW.pedido_id
        );
    ELSE
        -- Se for pagamento a vista ou quitacao real do fiado
        -- Verificar se existe transacao de fiado pendente associada a este pedido
        SELECT id, valor INTO v_transacao_pendente_id, v_valor_pendente
        FROM public.transacoes_financeiras
        WHERE pedido_id = NEW.pedido_id
          AND status = 'pendente'
          AND tipo = 'ENTRADA'
        LIMIT 1;

        IF v_transacao_pendente_id IS NOT NULL THEN
            IF NEW.valor_liquido >= v_valor_pendente THEN
                -- Quitacao total da pendencia
                UPDATE public.transacoes_financeiras
                SET status = 'pago',
                    data_pagamento = COALESCE(NEW.data_pagamento, NOW()),
                    categoria = 'Recebimento de Fiado',
                    forma_pagamento = v_forma_pagamento,
                    atualizado_em = NOW()
                WHERE id = v_transacao_pendente_id;
            ELSE
                -- Quitacao parcial: abate o valor da pendencia
                UPDATE public.transacoes_financeiras
                SET valor = valor - NEW.valor_liquido,
                    atualizado_em = NOW()
                WHERE id = v_transacao_pendente_id;

                -- Registra a parcela quitada como transacao paga
                INSERT INTO public.transacoes_financeiras (
                    loja_id,
                    tipo,
                    categoria,
                    descricao,
                    valor,
                    forma_pagamento,
                    data_vencimento,
                    data_pagamento,
                    status,
                    pedido_id
                ) VALUES (
                    NEW.loja_id,
                    'ENTRADA',
                    'Recebimento de Fiado',
                    'Recebimento Parcial Fiado - Pedido #' || SUBSTRING(NEW.pedido_id::text, 1, 8),
                    NEW.valor_liquido,
                    v_forma_pagamento,
                    CURRENT_DATE,
                    COALESCE(NEW.data_pagamento, NOW()),
                    'pago',
                    NEW.pedido_id
                );
            END IF;
        ELSE
            -- Pagamento imediato comum (Dinheiro, PIX, Cartao, etc.)
            INSERT INTO public.transacoes_financeiras (
                loja_id,
                tipo,
                categoria,
                descricao,
                valor,
                forma_pagamento,
                data_vencimento,
                data_pagamento,
                status,
                pedido_id
            ) VALUES (
                NEW.loja_id,
                'ENTRADA',
                'Venda',
                'Recebimento Pedido #' || NEW.pedido_id,
                NEW.valor_liquido,
                v_forma_pagamento,
                CURRENT_DATE,
                COALESCE(NEW.data_pagamento, NOW()),
                'pago',
                NEW.pedido_id
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- Saneamento estrito na loja ddc70451-28d5-4f9d-84f3-92a19b163a2f (#103, #104 e #109)
UPDATE public.transacoes_financeiras
SET forma_pagamento = 'pix',
    atualizado_em = NOW()
WHERE id = '898aedd6-48c1-4fe4-9708-36ee115b9333'
  AND pedido_id = '381248d9-ba16-4c29-ba74-67e61b956b86'
  AND loja_id = 'ddc70451-28d5-4f9d-84f3-92a19b163a2f';

UPDATE public.transacoes_financeiras
SET forma_pagamento = 'cartao_debito',
    atualizado_em = NOW()
WHERE id = 'c4a4d896-9689-4a6a-aaee-5faac1881e5e'
  AND pedido_id = 'dcfaab39-6310-40df-b6c3-a5fc29dadd5f'
  AND loja_id = 'ddc70451-28d5-4f9d-84f3-92a19b163a2f';

UPDATE public.transacoes_financeiras
SET forma_pagamento = 'cartao_debito',
    atualizado_em = NOW()
WHERE id = '6daa7c29-e10a-49cc-ba8b-dca17742f4ff'
  AND pedido_id = 'ac79b9dc-8882-4547-9e76-07a4c699e0d5'
  AND loja_id = 'ddc70451-28d5-4f9d-84f3-92a19b163a2f';


-- 2. Ponto 3: Saneamento de public.pedido_entregas (#107 e #108) com isolamento via public.pedidos.loja_id
UPDATE public.pedido_entregas
SET status_envio = 'pendente',
    atualizado_em = NOW()
WHERE id = '0b9640d3-9164-44f4-a941-cbd64818fa55'
  AND pedido_id = 'b67ab24f-2d18-498f-9fd8-b3f3f0362e7d'
  AND EXISTS (
      SELECT 1
      FROM public.pedidos p
      WHERE p.id = public.pedido_entregas.pedido_id
        AND p.loja_id = 'ddc70451-28d5-4f9d-84f3-92a19b163a2f'
  );

UPDATE public.pedido_entregas
SET status_envio = 'entregue',
    atualizado_em = NOW()
WHERE id = 'ef5e7ab0-30a7-4290-9fc0-f1503e9fb2dc'
  AND pedido_id = '9d63bde8-6c06-454c-af8a-0704ba24da26'
  AND EXISTS (
      SELECT 1
      FROM public.pedidos p
      WHERE p.id = public.pedido_entregas.pedido_id
        AND p.loja_id = 'ddc70451-28d5-4f9d-84f3-92a19b163a2f'
  );


-- 3. Ponto 4: Sincronizacao em tempo real dos totais em public.sessoes_caixa enquanto status = 'ABERTO'
CREATE OR REPLACE FUNCTION public.fn_recalcular_totais_sessao_caixa(p_sessao_id UUID)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_fundo_inicial NUMERIC(12,2);
    v_status VARCHAR(30);
    v_entradas NUMERIC(12,2);
    v_saidas NUMERIC(12,2);
    v_vendas_dinheiro NUMERIC(12,2);
    v_suprimentos NUMERIC(12,2);
    v_saldo_esperado NUMERIC(12,2);
BEGIN
    IF p_sessao_id IS NULL THEN
        RETURN;
    END IF;

    SELECT fundo_inicial, status
    INTO v_fundo_inicial, v_status
    FROM public.sessoes_caixa
    WHERE id = p_sessao_id;

    IF NOT FOUND OR COALESCE(v_status, '') <> 'ABERTO' THEN
        RETURN;
    END IF;

    SELECT
        COALESCE(SUM(CASE WHEN m.tipo IN ('VENDA', 'SUPRIMENTO') THEN COALESCE(m.valor, 0) ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN m.tipo IN ('SANGRIA', 'DESPESA') THEN COALESCE(m.valor, 0) ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN m.tipo = 'VENDA' AND m.metodo_pagamento = 'DINHEIRO' THEN COALESCE(m.valor, 0) ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN m.tipo = 'SUPRIMENTO' THEN COALESCE(m.valor, 0) ELSE 0 END), 0)
    INTO v_entradas, v_saidas, v_vendas_dinheiro, v_suprimentos
    FROM public.movimentacoes_caixa m
    LEFT JOIN public.pedidos p ON p.id = m.pedido_id
    WHERE m.sessao_caixa_id = p_sessao_id
      AND (m.pedido_id IS NULL OR COALESCE(p.status, '') <> 'cancelado');

    v_saldo_esperado := ROUND((COALESCE(v_fundo_inicial, 0) + v_vendas_dinheiro + v_suprimentos - v_saidas)::NUMERIC, 2);

    UPDATE public.sessoes_caixa
    SET total_entradas_sistema = ROUND(v_entradas::NUMERIC, 2),
        total_saidas_sistema = ROUND(v_saidas::NUMERIC, 2),
        saldo_esperado_dinheiro = v_saldo_esperado
    WHERE id = p_sessao_id
      AND status = 'ABERTO';
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_trg_sincronizar_totais_sessao_caixa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM public.fn_recalcular_totais_sessao_caixa(OLD.sessao_caixa_id);
        RETURN OLD;
    ELSIF TG_OP = 'UPDATE' THEN
        IF OLD.sessao_caixa_id IS DISTINCT FROM NEW.sessao_caixa_id THEN
            PERFORM public.fn_recalcular_totais_sessao_caixa(OLD.sessao_caixa_id);
        END IF;
        PERFORM public.fn_recalcular_totais_sessao_caixa(NEW.sessao_caixa_id);
        RETURN NEW;
    ELSE
        PERFORM public.fn_recalcular_totais_sessao_caixa(NEW.sessao_caixa_id);
        RETURN NEW;
    END IF;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sincronizar_totais_sessao_caixa ON public.movimentacoes_caixa;
CREATE TRIGGER trg_sincronizar_totais_sessao_caixa
    AFTER INSERT OR UPDATE OR DELETE ON public.movimentacoes_caixa
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_sincronizar_totais_sessao_caixa();

CREATE OR REPLACE FUNCTION public.fn_trg_recalcular_caixa_pedido_cancelado()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_sessao_id UUID;
BEGIN
    FOR v_sessao_id IN
        SELECT DISTINCT m.sessao_caixa_id
        FROM public.movimentacoes_caixa m
        JOIN public.sessoes_caixa s ON s.id = m.sessao_caixa_id
        WHERE m.pedido_id = NEW.id
          AND s.status = 'ABERTO'
    LOOP
        PERFORM public.fn_recalcular_totais_sessao_caixa(v_sessao_id);
    END LOOP;
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_recalcular_caixa_pedido_cancelado ON public.pedidos;
CREATE TRIGGER trg_recalcular_caixa_pedido_cancelado
    AFTER UPDATE OF status ON public.pedidos
    FOR EACH ROW
    WHEN (NEW.status = 'cancelado' AND OLD.status IS DISTINCT FROM 'cancelado')
    EXECUTE FUNCTION public.fn_trg_recalcular_caixa_pedido_cancelado();

-- Backfill imediato de todas as sessoes atualmente abertas (inclui 67579cd5-a4a6-4c25-bf12-cf13008a4e66)
DO $$
DECLARE
    v_sessao UUID;
BEGIN
    FOR v_sessao IN
        SELECT id
        FROM public.sessoes_caixa
        WHERE status = 'ABERTO'
    LOOP
        PERFORM public.fn_recalcular_totais_sessao_caixa(v_sessao);
    END LOOP;
END;
$$;
