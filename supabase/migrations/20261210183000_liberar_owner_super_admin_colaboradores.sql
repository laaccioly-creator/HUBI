-- ==============================================================================
-- Migration: 20261210183000_liberar_owner_super_admin_colaboradores.sql
-- Objetivo: Garantir que perfil 'owner', dono da organização (organizacoes.dono_usuario_id)
-- e Super Admin da plataforma tenham permissão total na Gestão de Colaboradores
-- e funções auxiliares multi-tenant (eh_gerente_ou_admin, eh_admin_loja e usuario_pertence_loja).
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Atualizar public.eh_gerente_ou_admin(p_loja_id UUID) -- 🔴 [ALTERAÇÃO]
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.eh_gerente_ou_admin(p_loja_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR p_loja_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- 1. Super Admin da plataforma -- 🔴 [INCLUSÃO]
    IF public.eh_super_admin_plataforma() THEN
        RETURN TRUE;
    END IF;

    -- 2. Vínculo direto na loja como owner, admin ou gerente ativo -- 🔴 [ALTERAÇÃO]
    IF EXISTS (
        SELECT 1
        FROM public.usuarios_loja
        WHERE usuario_auth_id = auth.uid()
          AND loja_id = p_loja_id
          AND ativo = TRUE
          AND LOWER(TRIM(COALESCE(perfil, ''))) IN ('owner', 'admin', 'gerente')
    ) THEN
        RETURN TRUE;
    END IF;

    -- 3. Dono da organização proprietária da loja -- 🔴 [INCLUSÃO]
    IF EXISTS (
        SELECT 1
        FROM public.lojas l
        JOIN public.organizacoes o ON o.id = l.organizacao_id
        WHERE l.id = p_loja_id
          AND o.dono_usuario_id = auth.uid()
    ) THEN
        RETURN TRUE;
    END IF;

    -- 4. Owner (ou Admin/Gerente com pode_trocar_loja) em qualquer loja da mesma organização -- 🔴 [INCLUSÃO]
    IF EXISTS (
        SELECT 1
        FROM public.lojas l_alvo
        JOIN public.lojas l_grupo ON l_grupo.organizacao_id = l_alvo.organizacao_id
        JOIN public.usuarios_loja ul ON ul.loja_id = l_grupo.id
        WHERE l_alvo.id = p_loja_id
          AND l_alvo.organizacao_id IS NOT NULL
          AND ul.usuario_auth_id = auth.uid()
          AND ul.ativo = TRUE
          AND (
            LOWER(TRIM(COALESCE(ul.perfil, ''))) = 'owner'
            OR (
              LOWER(TRIM(COALESCE(ul.perfil, ''))) IN ('admin', 'gerente')
              AND COALESCE(ul.pode_trocar_loja, FALSE) = TRUE
            )
          )
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.eh_gerente_ou_admin(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Atualizar public.eh_admin_loja(p_loja_id UUID) -- 🔴 [ALTERAÇÃO]
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.eh_admin_loja(p_loja_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR p_loja_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- 1. Super Admin da plataforma -- 🔴 [INCLUSÃO]
    IF public.eh_super_admin_plataforma() THEN
        RETURN TRUE;
    END IF;

    -- 2. Vínculo direto na loja como owner ou admin ativo -- 🔴 [ALTERAÇÃO]
    IF EXISTS (
        SELECT 1
        FROM public.usuarios_loja
        WHERE usuario_auth_id = auth.uid()
          AND loja_id = p_loja_id
          AND ativo = TRUE
          AND LOWER(TRIM(COALESCE(perfil, ''))) IN ('owner', 'admin')
    ) THEN
        RETURN TRUE;
    END IF;

    -- 3. Dono da organização proprietária da loja -- 🔴 [INCLUSÃO]
    IF EXISTS (
        SELECT 1
        FROM public.lojas l
        JOIN public.organizacoes o ON o.id = l.organizacao_id
        WHERE l.id = p_loja_id
          AND o.dono_usuario_id = auth.uid()
    ) THEN
        RETURN TRUE;
    END IF;

    -- 4. Owner (ou Admin com pode_trocar_loja) em qualquer loja da mesma organização -- 🔴 [INCLUSÃO]
    IF EXISTS (
        SELECT 1
        FROM public.lojas l_alvo
        JOIN public.lojas l_grupo ON l_grupo.organizacao_id = l_alvo.organizacao_id
        JOIN public.usuarios_loja ul ON ul.loja_id = l_grupo.id
        WHERE l_alvo.id = p_loja_id
          AND l_alvo.organizacao_id IS NOT NULL
          AND ul.usuario_auth_id = auth.uid()
          AND ul.ativo = TRUE
          AND (
            LOWER(TRIM(COALESCE(ul.perfil, ''))) = 'owner'
            OR (
              LOWER(TRIM(COALESCE(ul.perfil, ''))) = 'admin'
              AND COALESCE(ul.pode_trocar_loja, FALSE) = TRUE
            )
          )
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.eh_admin_loja(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Atualizar public.usuario_pertence_loja(p_loja_id UUID) -- 🔴 [ALTERAÇÃO]
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.usuario_pertence_loja(p_loja_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Se não houver usuário autenticado ou a loja for nula, recusa de imediato
    IF auth.uid() IS NULL OR p_loja_id IS NULL THEN
        RETURN FALSE;
    END IF;

    -- 0. Super Admin da plataforma -- 🔴 [INCLUSÃO]
    IF public.eh_super_admin_plataforma() THEN
        RETURN TRUE;
    END IF;

    -- 1. Vínculo direto em public.usuarios_loja (colaboradores e operadores cadastrados)
    IF EXISTS (
        SELECT 1
        FROM public.usuarios_loja
        WHERE usuario_auth_id = auth.uid()
          AND loja_id = p_loja_id
          AND ativo = TRUE
    ) THEN
        RETURN TRUE;
    END IF;

    -- 2. Vínculo como dono/proprietário da organização que possui esta filial
    IF EXISTS (
        SELECT 1
        FROM public.lojas l
        JOIN public.organizacoes o ON o.id = l.organizacao_id
        WHERE l.id = p_loja_id
          AND o.dono_usuario_id = auth.uid()
    ) THEN
        RETURN TRUE;
    END IF;

    -- 3. Vínculo como operador admin/owner de qualquer loja do mesmo conglomerado da filial alvo
    IF EXISTS (
        SELECT 1
        FROM public.lojas l_alvo
        JOIN public.lojas l_grupo ON l_grupo.organizacao_id = l_alvo.organizacao_id
        JOIN public.usuarios_loja ul ON ul.loja_id = l_grupo.id
        WHERE l_alvo.id = p_loja_id
          AND l_alvo.organizacao_id IS NOT NULL
          AND ul.usuario_auth_id = auth.uid()
          AND LOWER(TRIM(COALESCE(ul.perfil, ''))) IN ('owner', 'admin') -- 🔴 [ALTERAÇÃO]
          AND ul.ativo = TRUE
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.usuario_pertence_loja(UUID) TO authenticated, service_role, anon;

COMMIT;
