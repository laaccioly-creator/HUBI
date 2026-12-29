-- =============================================================================
-- MIGRATION: 20261229183000_fix_salvar_cliente_catalogo_e_atualizado_em.sql
-- Corrige a falha "Não foi possível salvar os dados do cliente." no checkout
-- do Catálogo Online ("Pagar agora" / "Acertar na loja"):
--   1. Garante a existência da coluna public.clientes.atualizado_em (ausente no
--      schema base, causava SQLSTATE 42703 nos UPDATEs de salvar_cliente_catalogo
--      e rpc_autenticar_cliente_catalogo).
--   2. Endurece public.salvar_cliente_catalogo contra:
--        - nome NULL/vazio em UPDATE;
--        - colisão em índices únicos de telefone (uq_clientes_loja_telefone /
--          uq_clientes_loja_celular_normalizado) por registros legados duplicados
--          ou concorrência (23505);
--        - engolimento silencioso de erros (registra em public.sistema_logs sem
--          PII e devolve codigo_erro/constraint_nome/detalhe_erro sanitizados).
-- =============================================================================

-- 1. Garante a coluna atualizado_em em public.clientes (corrige 42703)
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMPTZ DEFAULT NOW();

-- 2. Atualiza public.salvar_cliente_catalogo preservando assinatura e retorno
CREATE OR REPLACE FUNCTION public.salvar_cliente_catalogo(
    p_loja_id UUID,
    p_nome TEXT,
    p_telefone TEXT,
    p_email TEXT DEFAULT NULL,
    p_cpf_cnpj TEXT DEFAULT NULL,
    p_aniversario DATE DEFAULT NULL,
    p_endereco TEXT DEFAULT NULL,
    p_cliente_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_cliente_id UUID;
    v_cliente JSONB;
    v_tel_13 TEXT;
    v_conflito_id UUID;
    v_sqlstate TEXT;
    v_sqlerrm TEXT;
    v_constraint TEXT;
    v_msg_sanitizada TEXT;
    v_nome_limpo TEXT;
    v_pode_padronizar_tel BOOLEAN := TRUE;
BEGIN
    v_nome_limpo := NULLIF(TRIM(COALESCE(p_nome, '')), '');

    IF p_telefone IS NOT NULL AND TRIM(p_telefone) <> '' THEN
        v_tel_13 := public.normalizar_celular_brasil_13(p_telefone);
        IF v_tel_13 IS NULL THEN
            RETURN jsonb_build_object(
                'sucesso', false,
                'codigo_erro', 'TELEFONE_INVALIDO',
                'erro', 'Número de telefone inválido. Informe o celular completo com DDI + DDD + 9 dígitos (13 dígitos no total, ex.: 5585999997010).'
            );
        END IF;
    ELSIF p_cliente_id IS NULL THEN
        RETURN jsonb_build_object(
            'sucesso', false,
            'codigo_erro', 'TELEFONE_OBRIGATORIO',
            'erro', 'Número de telefone inválido. Informe o celular completo com DDI + DDD + 9 dígitos (13 dígitos no total, ex.: 5585999997010).'
        );
    END IF;

    IF p_cliente_id IS NOT NULL THEN
        IF v_tel_13 IS NOT NULL THEN
            SELECT c.id INTO v_conflito_id
            FROM public.clientes c
            WHERE c.loja_id = p_loja_id
              AND c.id <> p_cliente_id
              AND (
                public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
                OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
              )
            LIMIT 1;

            IF v_conflito_id IS NOT NULL THEN
                -- Se existir outro cadastro com exatamente este telefone, evita erro 23505 e informa conflito amigável
                RETURN jsonb_build_object(
                    'sucesso', false,
                    'codigo_erro', 'TELEFONE_DUPLICADO',
                    'erro', 'Este número de celular já está cadastrado para outro cliente nesta loja.'
                );
            END IF;
        END IF;

        UPDATE public.clientes
        SET
            nome = COALESCE(v_nome_limpo, nome),
            telefone = COALESCE(v_tel_13, telefone),
            whatsapp = COALESCE(v_tel_13, whatsapp),
            email = COALESCE(NULLIF(TRIM(p_email), ''), email),
            numero_documento = COALESCE(NULLIF(TRIM(p_cpf_cnpj), ''), numero_documento),
            data_aniversario = COALESCE(p_aniversario, data_aniversario),
            endereco_principal = COALESCE(NULLIF(TRIM(p_endereco), ''), endereco_principal),
            atualizado_em = NOW()
        WHERE id = p_cliente_id AND loja_id = p_loja_id
        RETURNING id INTO v_cliente_id;
    END IF;

    IF v_cliente_id IS NULL AND v_tel_13 IS NOT NULL THEN
        SELECT c.id INTO v_cliente_id
        FROM public.clientes c
        WHERE c.loja_id = p_loja_id
          AND (
            public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
            OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
          )
        ORDER BY
          CASE
            WHEN public.normalizar_telefone_com_ddi(c.telefone) = v_tel_13
              OR public.normalizar_telefone_com_ddi(c.whatsapp) = v_tel_13 THEN 0
            ELSE 1
          END,
          c.criado_em ASC
        LIMIT 1;

        IF v_cliente_id IS NOT NULL THEN
            -- Evita violação 23505 caso exista registro legado duplicado ocupando exatamente v_tel_13
            SELECT NOT EXISTS (
                SELECT 1
                FROM public.clientes c2
                WHERE c2.loja_id = p_loja_id
                  AND c2.id <> v_cliente_id
                  AND (
                    c2.telefone = v_tel_13
                    OR public.normalizar_telefone_com_ddi(COALESCE(NULLIF(c2.whatsapp, ''), c2.telefone)) = v_tel_13
                  )
            ) INTO v_pode_padronizar_tel;

            UPDATE public.clientes
            SET
                nome = COALESCE(v_nome_limpo, nome),
                telefone = CASE WHEN v_pode_padronizar_tel THEN v_tel_13 ELSE telefone END,
                whatsapp = CASE WHEN v_pode_padronizar_tel THEN v_tel_13 ELSE whatsapp END,
                email = COALESCE(NULLIF(TRIM(p_email), ''), email),
                numero_documento = COALESCE(NULLIF(TRIM(p_cpf_cnpj), ''), numero_documento),
                data_aniversario = COALESCE(p_aniversario, data_aniversario),
                endereco_principal = COALESCE(NULLIF(TRIM(p_endereco), ''), endereco_principal),
                atualizado_em = NOW()
            WHERE id = v_cliente_id AND loja_id = p_loja_id;
        END IF;
    END IF;

    IF v_cliente_id IS NULL THEN
        IF v_nome_limpo IS NULL THEN
            RETURN jsonb_build_object(
                'sucesso', false,
                'codigo_erro', 'NOME_OBRIGATORIO',
                'erro', 'Por favor, informe seu nome completo para concluir o pedido.'
            );
        END IF;

        BEGIN
            INSERT INTO public.clientes (
                loja_id,
                nome,
                telefone,
                whatsapp,
                email,
                numero_documento,
                data_aniversario,
                endereco_principal,
                tabela_preco_padrao,
                atualizado_em
            )
            VALUES (
                p_loja_id,
                v_nome_limpo,
                v_tel_13,
                v_tel_13,
                NULLIF(TRIM(p_email), ''),
                NULLIF(TRIM(p_cpf_cnpj), ''),
                p_aniversario,
                NULLIF(TRIM(p_endereco), ''),
                'varejo',
                NOW()
            )
            RETURNING id INTO v_cliente_id;
        EXCEPTION WHEN unique_violation THEN
            -- Recuperação segura para corrida simultânea (reaproveita o cadastro recém-criado)
            SELECT c.id INTO v_cliente_id
            FROM public.clientes c
            WHERE c.loja_id = p_loja_id
              AND v_tel_13 IS NOT NULL
              AND (
                c.telefone = v_tel_13
                OR public.normalizar_telefone_com_ddi(COALESCE(NULLIF(c.whatsapp, ''), c.telefone)) = v_tel_13
                OR public.telefone_corresponde_celular_13(c.telefone, v_tel_13)
                OR public.telefone_corresponde_celular_13(c.whatsapp, v_tel_13)
              )
            ORDER BY c.criado_em ASC
            LIMIT 1;

            IF v_cliente_id IS NULL THEN
                RAISE;
            END IF;
        END;
    END IF;

    SELECT jsonb_build_object(
        'id', c.id,
        'loja_id', c.loja_id,
        'nome', c.nome,
        'telefone', c.telefone,
        'whatsapp', c.whatsapp,
        'email', c.email,
        'numero_documento', c.numero_documento,
        'tabela_preco_padrao', c.tabela_preco_padrao,
        'endereco_principal', c.endereco_principal,
        'endereco_secundario', c.endereco_secundario,
        'saldo_devedor_fiado', c.saldo_devedor_fiado,
        'limite_credito', c.limite_credito,
        'permite_fiado', c.permite_fiado,
        'data_aniversario', c.data_aniversario,
        'observacoes', c.observacoes,
        'permite_caderneta', c.permite_caderneta,
        'limite_caderneta', c.limite_caderneta,
        'saldo_devedor_caderneta', c.saldo_devedor_caderneta,
        'dia_vencimento_caderneta', c.dia_vencimento_caderneta,
        'ciclo_caderneta', c.ciclo_caderneta,
        'dia_semana_caderneta', c.dia_semana_caderneta,
        'dia_vencimento_2_caderneta', c.dia_vencimento_2_caderneta,
        'criado_em', c.criado_em
    )
    INTO v_cliente
    FROM public.clientes c
    WHERE c.id = v_cliente_id;

    RETURN jsonb_build_object('sucesso', true, 'cliente_id', v_cliente_id, 'cliente', v_cliente);
EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS
        v_sqlstate = RETURNED_SQLSTATE,
        v_sqlerrm = MESSAGE_TEXT,
        v_constraint = CONSTRAINT_NAME;

    -- Sanitização LGPD: remove e-mails, números longos e pares Key(...)=() antes de logar/retornar
    v_msg_sanitizada := regexp_replace(
        regexp_replace(
            regexp_replace(
                COALESCE(v_sqlerrm, 'Erro desconhecido'),
                '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}',
                '***@***.***',
                'g'
            ),
            '\b\d{10,14}\b',
            '[NUM]',
            'g'
        ),
        'Key\s*\([^)]*\)\s*=\s*\([^)]*\)',
        'Key([REDACTED])',
        'gi'
    );

    BEGIN
        INSERT INTO public.sistema_logs (
            loja_id,
            nivel,
            origem,
            contexto,
            mensagem,
            codigo_erro
        ) VALUES (
            p_loja_id,
            'ERROR',
            'CatalogoPublico-RPC',
            'salvar_cliente_catalogo',
            LEFT(
                'Falha ao salvar cliente no catálogo | constraint=' ||
                COALESCE(NULLIF(v_constraint, ''), 'n/a') ||
                ' | tem_cliente_id=' || (p_cliente_id IS NOT NULL)::TEXT ||
                ' | msg=' || v_msg_sanitizada,
                4000
            ),
            LEFT(COALESCE(v_sqlstate, 'UNKNOWN'), 50)
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    RETURN jsonb_build_object(
        'sucesso', false,
        'erro', 'Não foi possível salvar os dados do cliente.',
        'codigo_erro', COALESCE(v_sqlstate, 'UNKNOWN'),
        'constraint_nome', NULLIF(v_constraint, ''),
        'detalhe_erro', LEFT(v_msg_sanitizada, 500)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.salvar_cliente_catalogo(UUID, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, UUID) TO anon, authenticated, service_role;
