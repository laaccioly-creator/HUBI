import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { Loja, UsuarioLoja, Organizacao } from '../types';
import { authClientIsolado } from '../services/usuarioService';
import { gerarEmailSintetico, normalizarTelefoneComDDI } from '../utils/formatters';
import { hydratePublicAppUrl } from '../utils/appUrl';
import { logger } from '../services/loggerService';

interface AuthContextType {
  loja: Loja | null;
  usuario: UsuarioLoja | null;
  usuarioLogado: (UsuarioLoja & { nome: string }) | null;
  session: any | null;
  organizacao: Organizacao | null;
  lojasDisponiveis: Loja[];
  carregando: boolean;
  setLoja: (loja: Loja | null) => void;
  selecionarLoja: (lojaId: string) => Promise<boolean>;
  trocarLoja: (lojaId: string) => Promise<boolean>;
  setLojaAtiva: (lojaId: string) => Promise<boolean>;
  selecionarUsuario: (usuarioId: string) => Promise<boolean>;
  cadastrarPdv: (dadosLoja: Partial<Loja>, dadosUsuario: Partial<UsuarioLoja>) => Promise<Loja>;
  cadastrarMinimalista: (params: {
    nome: string;
    email?: string;
    whatsapp?: string;
    nomeLoja?: string;
    senha?: string;
  }) => Promise<Loja>;
  adicionarNovaFilial: (params: {
    nome: string;
    whatsapp?: string;
    numero_documento?: string;
    cidade?: string;
    estado?: string;
    endereco_cep?: string;
    endereco_logradouro?: string;
    endereco_numero?: string;
    endereco_complemento?: string;
    endereco_bairro?: string;
    endereco_cidade?: string;
    endereco_estado?: string;
  }) => Promise<Loja>;
  entrarComEmail: (email: string, senha?: string) => Promise<boolean>;
  entrarComGoogle: () => Promise<any>;
  desconectarPdv: () => void | Promise<void>;
  recarregarDadosLoja: () => Promise<void>;
}

const STORAGE_KEY_LOJA_ID = 'hubi_active_loja_id';
const STORAGE_KEY_USUARIO_ID = 'hubi_active_usuario_id';
const UUID_LOJA_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const limparCachesPdvsSalvos = () => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY_LOJA_ID);
    localStorage.removeItem(STORAGE_KEY_USUARIO_ID);
    localStorage.removeItem('hubi_user_real_name');
    Object.keys(localStorage).forEach(key => {
      const keyLower = key.toLowerCase();
      if (
        keyLower.includes('pdv_salvo') ||
        keyLower.includes('pdvs_salvos') ||
        keyLower.includes('conta_salva') ||
        keyLower.includes('contas_salvas')
      ) {
        localStorage.removeItem(key);
      }
    });
  } catch {
    // Silencioso caso storage esteja indisponível
  }
};

const limparCachesSessaoLocal = () => {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.clear();
    const chavesParaPreservar = ['hubi_catalogo_slug', 'theme', 'vite-ui-theme'];
    Object.keys(localStorage).forEach(key => {
      if (chavesParaPreservar.includes(key)) return;
      const keyLower = key.toLowerCase();
      if (
        key.startsWith('sb-') ||
        key.startsWith('hubi_') ||
        key === STORAGE_KEY_LOJA_ID ||
        key === STORAGE_KEY_USUARIO_ID ||
        keyLower.includes('pdv_salvo') ||
        keyLower.includes('pdvs_salvos') ||
        keyLower.includes('conta_salva') ||
        keyLower.includes('contas_salvas')
      ) {
        localStorage.removeItem(key);
      }
    });
  } catch {
    // Silencioso caso storage esteja indisponível
  }
  limparCachesPdvsSalvos();
};

const extrairLojaIdRetornoUrl = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const lojaIdParam = params.get('loja_id')?.trim();
    if (lojaIdParam && UUID_LOJA_REGEX.test(lojaIdParam)) {
      localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaIdParam);
      return lojaIdParam;
    }
    const extRef = params.get('external_reference')?.trim();
    if (extRef && UUID_LOJA_REGEX.test(extRef)) {
      localStorage.setItem(STORAGE_KEY_LOJA_ID, extRef);
      return extRef;
    }
    const ultimoCheckoutRaw = sessionStorage.getItem('hubi_last_mp_debug');
    if (
      ultimoCheckoutRaw &&
      (params.has('payment_id') || params.has('collection_id') || params.has('assinatura') || params.has('status'))
    ) {
      const parsed = JSON.parse(ultimoCheckoutRaw);
      const idCheckout = typeof parsed?.loja_id === 'string' ? parsed.loja_id.trim() : '';
      if (idCheckout && UUID_LOJA_REGEX.test(idCheckout)) {
        localStorage.setItem(STORAGE_KEY_LOJA_ID, idCheckout);
        return idCheckout;
      }
    }
  } catch {
    // Silencioso caso storage esteja indisponível
  }
  return null;
};

const saoLojasIguais = (a: Loja | null, b: Loja | null): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.id !== b.id) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loja, setLoja] = useState<Loja | null>(null);
  const lojaRef = useRef<Loja | null>(null);
  lojaRef.current = loja;
  const [usuario, setUsuario] = useState<UsuarioLoja | null>(null);
  const [session, setSession] = useState<any | null>(null);
  const [organizacao, setOrganizacao] = useState<Organizacao | null>(null);
  const [lojasDisponiveis, setLojasDisponiveis] = useState<Loja[]>([]);
  const lojasDisponiveisRef = useRef<Loja[]>([]);
  lojasDisponiveisRef.current = lojasDisponiveis;
  const [carregando, setCarregando] = useState<boolean>(true);
  const sincronizandoLojaRef = useRef<boolean>(false);
  const sessionUserIdRef = useRef<string | null>(null);

  const atualizarLojaSeMudou = useCallback((novaLoja: Loja | null) => {
    setLoja((atual) => (saoLojasIguais(atual, novaLoja) ? atual : novaLoja));
  }, []);

  const usuarioLogado = usuario
    ? ({ ...usuario, nome: usuario.nome || usuario.nome_completo } as UsuarioLoja & { nome: string })
    : null;

  // Helper para resolver e auto-curar nomes genéricos ('Proprietário', 'Operador') para o nome real do usuário
  const resolverNomeRealUsuario = async (
    authUserId: string | null | undefined,
    authEmail: string | null | undefined,
    nomeAtual?: string | null
  ): Promise<string> => {
    const ehGenerico = (n?: string | null) =>
      !n || ['proprietario', 'proprietário', 'operador', 'administrador', 'admin', 'user', 'owner'].includes(n.trim().toLowerCase());

    // 1. Se o nome atual do registro já for um nome real e não-genérico, preserva
    if (nomeAtual && !ehGenerico(nomeAtual)) {
      localStorage.setItem('hubi_user_real_name', nomeAtual.trim());
      return nomeAtual.trim();
    }

    // 2. Metadados do usuário autenticado no Supabase Auth (auth.users.raw_user_meta_data)
    try {
      const { data: { session: s } } = await supabase.auth.getSession();
      const metaName =
        s?.user?.user_metadata?.nome_completo ||
        s?.user?.user_metadata?.full_name ||
        s?.user?.user_metadata?.name;
      if (metaName && !ehGenerico(metaName)) {
        const limpo = metaName.trim();
        localStorage.setItem('hubi_user_real_name', limpo);
        return limpo;
      }
    } catch {}

    // 3. Consulta ao cadastro de usuários da loja
    try {
      if (authUserId) {
        const { data: outrosUsers } = await supabase
          .from('usuarios_loja')
          .select('nome_completo')
          .eq('usuario_auth_id', authUserId)
          .not('nome_completo', 'ilike', '%Propriet%')
          .not('nome_completo', 'ilike', '%Operador%')
          .order('criado_em', { ascending: false })
          .limit(1);
        if (outrosUsers && outrosUsers[0]?.nome_completo) {
          const limpo = outrosUsers[0].nome_completo.trim();
          localStorage.setItem('hubi_user_real_name', limpo);
          return limpo;
        }
      }
      if (authEmail) {
        const { data: outrosUsersEmail } = await supabase
          .from('usuarios_loja')
          .select('nome_completo')
          .ilike('email', authEmail.trim())
          .not('nome_completo', 'ilike', '%Propriet%')
          .not('nome_completo', 'ilike', '%Operador%')
          .order('criado_em', { ascending: false })
          .limit(1);
        if (outrosUsersEmail && outrosUsersEmail[0]?.nome_completo) {
          const limpo = outrosUsersEmail[0].nome_completo.trim();
          localStorage.setItem('hubi_user_real_name', limpo);
          return limpo;
        }
      }
    } catch {}

    // 4. Último recurso: cache local ou fallback seguro
    const salvoLocal = localStorage.getItem('hubi_user_real_name')?.trim();
    if (salvoLocal && !ehGenerico(salvoLocal)) {
      return salvoLocal;
    }

    return nomeAtual?.trim() || 'Operador';
  };

  // Carregar lojas e identificar se há uma loja ativa salva ou selecionada
  const carregarLoja = async (silencioso = false) => {
    if (sincronizandoLojaRef.current) {
      return;
    }
    sincronizandoLojaRef.current = true;
    try {
      if (!silencioso && !lojaRef.current) {
        setCarregando(true);
      }

      // Verificar primeiro se há sessão oficial no Supabase Auth ou operador autenticado local
      const { data: { session: sessaoAtual } } = await supabase.auth.getSession();
      void hydratePublicAppUrl(Boolean(sessaoAtual?.user));
      setSession(sessaoAtual);
      const authUser = sessaoAtual?.user || null;
      sessionUserIdRef.current = authUser?.id || null;
      const activeUsuarioId = localStorage.getItem(STORAGE_KEY_USUARIO_ID);

      if (!authUser && !activeUsuarioId) {
        limparCachesPdvsSalvos();
        setLojasDisponiveis([]);
        setLoja(null);
        setUsuario(null);
        setOrganizacao(null);
        return;
      }

      let operadorLocalValidado: UsuarioLoja | null = null;
      if (!authUser && activeUsuarioId) {
        const { data: userLocalDb } = await supabase
          .from('usuarios_loja')
          .select('*')
          .eq('id', activeUsuarioId)
          .maybeSingle();

        if (!userLocalDb || userLocalDb.ativo === false) {
          limparCachesPdvsSalvos();
          setLojasDisponiveis([]);
          setLoja(null);
          setUsuario(null);
          setOrganizacao(null);
          return;
        }
        operadorLocalValidado = userLocalDb as UsuarioLoja;
      }

      const lojaIdRetorno = extrairLojaIdRetornoUrl();
      const activeLojaId = lojaIdRetorno || localStorage.getItem(STORAGE_KEY_LOJA_ID);

      if (authUser) {
        try {
          await supabase.rpc('sincronizar_meu_usuario_auth');
        } catch (rpcErr) {
          logger.warn('AuthContext', 'sincronizar_usuario_auth_rpc', String(rpcErr));
        }
      }

      const { data: todasLojas, error: erroLojas } = await supabase
        .from('lojas')
        .select('*')
        .order('criado_em', { ascending: false });

      if (erroLojas) {
        logger.warn('AuthContext', 'listar_lojas', erroLojas.message);
      }

      if (todasLojas && todasLojas.length > 0) {
        const emailAtualCarga = (
          authUser?.email ||
          operadorLocalValidado?.email ||
          ''
        )
          .toLowerCase()
          .trim();
        const ehSuperAdminCarga = emailAtualCarga === '5585997374372@hubi.app';
        let lojasPermitidas = todasLojas;

        if (ehSuperAdminCarga) {
          const orgsHolding = new Set(
            todasLojas
              .filter(
                (l) =>
                  (l.email || '').toLowerCase().trim() === '5585997374372@hubi.app' ||
                  (operadorLocalValidado?.loja_id && l.id === operadorLocalValidado.loja_id)
              )
              .map((l) => l.organizacao_id)
              .filter(Boolean)
          );
          const lojasHolding = todasLojas.filter(
            (l) =>
              (l.email || '').toLowerCase().trim() === '5585997374372@hubi.app' ||
              (operadorLocalValidado?.loja_id && l.id === operadorLocalValidado.loja_id) ||
              (l.organizacao_id && orgsHolding.has(l.organizacao_id))
          );
          if (lojasHolding.length > 0) {
            lojasPermitidas = lojasHolding;
          }
        } else if (!authUser && operadorLocalValidado) {
          const emailOperador = (operadorLocalValidado.email || '').toLowerCase().trim();
          const podeTrocarLocal =
            operadorLocalValidado.perfil === 'owner' ||
            Boolean(operadorLocalValidado.pode_trocar_loja);
          const lojaDoOperador = todasLojas.find(l => l.id === operadorLocalValidado!.loja_id);
          const orgIdOperador = lojaDoOperador?.organizacao_id;

          lojasPermitidas = podeTrocarLocal
            ? todasLojas.filter(
                l =>
                  l.id === operadorLocalValidado!.loja_id ||
                  (orgIdOperador && l.organizacao_id === orgIdOperador) ||
                  (emailOperador && (l.email || '').toLowerCase().trim() === emailOperador)
              )
            : todasLojas.filter(l => l.id === operadorLocalValidado!.loja_id);
        }

        setLojasDisponiveis(lojasPermitidas);

        const savedLojaId = localStorage.getItem(STORAGE_KEY_LOJA_ID) || activeLojaId;
        let lojaParaAtivar: Loja | null = null;
        if (savedLojaId) {
          lojaParaAtivar = lojasPermitidas.find(l => l.id === savedLojaId) || null;
          if (!lojaParaAtivar) {
            localStorage.removeItem(STORAGE_KEY_LOJA_ID);
          }
        }

        // Se a loja salva for válida e pertencer à lista carregada, OBRIGATORIAMENTE usamos ela.
        // Quando operador local não-GoTrue estiver ativo, priorizar sempre a loja vinculada a ele.
        if (!lojaParaAtivar && operadorLocalValidado) {
          lojaParaAtivar =
            lojasPermitidas.find(l => l.id === operadorLocalValidado!.loja_id) ||
            lojasPermitidas[0] ||
            null;
        }
        if (!lojaParaAtivar && authUser && lojasPermitidas.length > 0) {
          lojaParaAtivar = lojasPermitidas[0];
        }

        if (lojaParaAtivar) {
          atualizarLojaSeMudou(lojaParaAtivar);
          localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaParaAtivar.id);

          if (lojaParaAtivar.organizacao_id) {
            try {
              const { data: orgData } = await supabase
                .from('organizacoes')
                .select('*')
                .eq('id', lojaParaAtivar.organizacao_id)
                .maybeSingle();
              if (orgData) {
                setOrganizacao(orgData as Organizacao);
              }
            } catch (orgErr) {
              logger.warn('AuthContext', 'carregar_organizacao_loja', String(orgErr));
            }
          }

          // Resolução soberana do operador ativo da loja
          let usuarioAtivo: UsuarioLoja | null = null;

          // 1. Prioridade Soberana: usuário autenticado na sessão ativa do Supabase Auth (auth.users)
          if (authUser?.id) {
            const emailAuthLimpo = (authUser.email || '').trim().toLowerCase();
            const { data: userAuth } = await supabase
              .from('usuarios_loja')
              .select('*')
              .eq('loja_id', lojaParaAtivar.id)
              .or(`usuario_auth_id.eq.${authUser.id},email.ilike.${emailAuthLimpo}`)
              .maybeSingle();

            if (userAuth && userAuth.ativo !== false) {
              usuarioAtivo = userAuth;
              if (!userAuth.usuario_auth_id) {
                await supabase
                  .from('usuarios_loja')
                  .update({ usuario_auth_id: authUser.id })
                  .eq('id', userAuth.id);
                try {
                  await supabase.rpc('sincronizar_meu_usuario_auth');
                } catch {}
                usuarioAtivo = { ...userAuth, usuario_auth_id: authUser.id };
              }
            }
          }

          // 2. Se não houver operador por authUser na loja ativa, verifica se há operador salvo localmente compatível
          if (!usuarioAtivo && activeUsuarioId) {
            const { data: userSalvo } = await supabase
              .from('usuarios_loja')
              .select('*')
              .eq('id', activeUsuarioId)
              .eq('loja_id', lojaParaAtivar.id)
              .maybeSingle();

            if (userSalvo && userSalvo.ativo !== false) {
              const emailAuth = (authUser?.email || '').trim().toLowerCase();
              const emailSalvo = (userSalvo.email || '').trim().toLowerCase();
              if (!authUser || emailAuth === emailSalvo) {
                usuarioAtivo = userSalvo as UsuarioLoja;
              } else {
                localStorage.removeItem(STORAGE_KEY_USUARIO_ID);
                localStorage.removeItem('hubi_user_real_name');
              }
            }
          }

          // 3. Fallback final: primeiro usuário ativo da loja
          if (!usuarioAtivo) {
            const { data: usuarios } = await supabase
              .from('usuarios_loja')
              .select('*')
              .eq('loja_id', lojaParaAtivar.id)
              .eq('ativo', true)
              .order('criado_em', { ascending: true });

            if (usuarios && usuarios.length > 0) {
              usuarioAtivo = usuarios[0] as UsuarioLoja;
            }
          }

          if (usuarioAtivo) {
            const nomeReal = await resolverNomeRealUsuario(authUser?.id, authUser?.email, usuarioAtivo.nome_completo);
            if (nomeReal && nomeReal !== usuarioAtivo.nome_completo) {
              usuarioAtivo = { ...usuarioAtivo, nome_completo: nomeReal };
              supabase.from('usuarios_loja').update({ nome_completo: nomeReal }).eq('id', usuarioAtivo.id).then();
            }
            (usuarioAtivo as any).nome = usuarioAtivo.nome_completo;
            setUsuario(usuarioAtivo);
            localStorage.setItem(STORAGE_KEY_USUARIO_ID, usuarioAtivo.id);
            localStorage.setItem('hubi_user_real_name', usuarioAtivo.nome_completo);
          }
        } else {
          setLoja(null);
          setUsuario(null);
        }
      } else {
        setLojasDisponiveis([]);
        setLoja(null);
        setUsuario(null);
        localStorage.removeItem(STORAGE_KEY_LOJA_ID);
        localStorage.removeItem(STORAGE_KEY_USUARIO_ID);
      }
    } catch (err) {
      logger.error('AuthContext', 'inicializar_pdv', err);
      if (!lojaRef.current) {
        setLoja(null);
      }
    } finally {
      sincronizandoLojaRef.current = false;
      setCarregando(false);
    }
  };

  const carregarLojaRef = useRef(carregarLoja);
  carregarLojaRef.current = carregarLoja;

  const recarregarDadosLoja = useCallback(async () => {
    await carregarLojaRef.current(true);
  }, []);

  // Selecionar um usuário/operador da loja
  const selecionarUsuario = async (usuarioId: string): Promise<boolean> => {
    try {
      const { data: userBuscado, error } = await supabase
        .from('usuarios_loja')
        .select('*')
        .eq('id', usuarioId)
        .single();

      if (error || !userBuscado) {
        console.warn('Usuário não encontrado:', usuarioId);
        return false;
      }

      // Limpa filtros salvos na sessão ao trocar de operador/usuário
      try {
        sessionStorage.clear();
        Object.keys(localStorage).forEach(key => {
          if (key.startsWith('hubi_filtro_') || key.startsWith('hubi_mob_filtro_')) {
            localStorage.removeItem(key);
          }
        });
      } catch {}

      setUsuario(userBuscado);
      localStorage.setItem(STORAGE_KEY_USUARIO_ID, userBuscado.id);
      return true;
    } catch (e) {
      logger.error('AuthContext', 'trocar_operador', e);
      return false;
    }
  };

  // Selecionar uma loja existente
  const selecionarLoja = async (lojaId: string): Promise<boolean> => {
    try {
      if (!session?.user && !usuario) {
        return false;
      }

      const emailAtual = (session?.user?.email || usuario?.email || '').toLowerCase().trim();
      const ehSuperAdmin = emailAtual === '5585997374372@hubi.app';
      const podeTrocar = ehSuperAdmin || usuario?.perfil === 'owner' || Boolean(usuario?.pode_trocar_loja);

      if (!podeTrocar) {
        alert('Você não tem permissão para trocar de unidade.');
        return false;
      }

      // 1. Atualiza e persiste a chave no localStorage imediatamente após validar sessão e permissão
      localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaId);

      // 2. Atualiza o estado da loja imediatamente se ela já estiver disponível em memória
      const lojaPrevia = lojasDisponiveisRef.current.find(l => l.id === lojaId) || lojasDisponiveis.find(l => l.id === lojaId);
      if (lojaPrevia) {
        setLoja(lojaPrevia);
      }

      setCarregando(true);

      const { data: lojaBuscada, error } = await supabase
        .from('lojas')
        .select('*')
        .eq('id', lojaId)
        .single();

      if (error || !lojaBuscada) {
        throw new Error('Não foi possível carregar a loja selecionada.');
      }

      const { data: { session: sessaoAtiva } } = await supabase.auth.getSession();
      const authUserId = sessaoAtiva?.user?.id || session?.user?.id || null;
      const authEmail = (sessaoAtiva?.user?.email || emailAtual).toLowerCase().trim();
      const ehSuperAdminOuOwner = ehSuperAdmin || usuario?.perfil === 'owner';

      // Buscar usuário específico do operador logado na loja destino
      let usuarioDestino: UsuarioLoja | null = null;

      if (authUserId) {
        const { data: userByAuth } = await supabase
          .from('usuarios_loja')
          .select('*')
          .eq('loja_id', lojaBuscada.id)
          .eq('usuario_auth_id', authUserId)
          .maybeSingle();
        if (userByAuth) usuarioDestino = userByAuth as UsuarioLoja;
      }

      if (!usuarioDestino && authEmail) {
        const { data: userByEmail } = await supabase
          .from('usuarios_loja')
          .select('*')
          .eq('loja_id', lojaBuscada.id)
          .ilike('email', authEmail)
          .maybeSingle();
        if (userByEmail) {
          usuarioDestino = userByEmail as UsuarioLoja;
          if (authUserId && !userByEmail.usuario_auth_id) {
            try {
              await supabase
                .from('usuarios_loja')
                .update({ usuario_auth_id: authUserId })
                .eq('id', userByEmail.id);
              usuarioDestino = { ...usuarioDestino, usuario_auth_id: authUserId } as UsuarioLoja;
            } catch {}
          }
        }
      }

      // Se não encontrou operador nesta loja:
      if (!usuarioDestino) {
        if (ehSuperAdminOuOwner) {
          const { data: ownerUser } = await supabase
            .from('usuarios_loja')
            .select('*')
            .eq('loja_id', lojaBuscada.id)
            .eq('perfil', 'owner')
            .order('criado_em', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (ownerUser) {
            usuarioDestino = ownerUser;
          } else {
            const nomeProprietario = await resolverNomeRealUsuario(authUserId, authEmail, usuario?.nome_completo || 'Proprietário');
            const { data: novoOwner } = await supabase
              .from('usuarios_loja')
              .insert([{
                loja_id: lojaBuscada.id,
                usuario_auth_id: authUserId,
                nome_completo: nomeProprietario,
                email: authEmail || lojaBuscada.email,
                perfil: 'owner',
                pode_uso_celular_pessoal: true,
                pode_ver_transacoes_outros: true,
                pode_dar_desconto: true,
                pode_cadastrar_alterar_produtos: true,
                pode_gerenciar_estoque: true,
                pode_ativar_fiado: true,
                pode_ver_preco_custo: true,
                pode_exportar_relatorios: true,
                pode_editar_vendas_passadas: true,
                pode_trocar_loja: true,
                ativo: true
              }])
              .select()
              .single();
            if (novoOwner) usuarioDestino = novoOwner;
          }
        } else {
          alert('Você não tem permissão para acessar esta unidade.');
          return false;
        }
      }

      if (!usuarioDestino) {
        alert('Não foi possível vincular o seu usuário a esta unidade.');
        return false;
      }

      setLoja(lojaBuscada);
      localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaBuscada.id);

      if (lojaBuscada.organizacao_id) {
        try {
          const { data: orgData } = await supabase
            .from('organizacoes')
            .select('*')
            .eq('id', lojaBuscada.organizacao_id)
            .maybeSingle();
          if (orgData) {
            setOrganizacao(orgData as Organizacao);
          }
        } catch (orgErr) {
          logger.warn('AuthContext', 'carregar_organizacao_selecao_loja', String(orgErr));
        }
      }

      const nomeReal = await resolverNomeRealUsuario(authUserId, authEmail, usuarioDestino.nome_completo);
      if (nomeReal && nomeReal !== usuarioDestino.nome_completo) {
        usuarioDestino = { ...usuarioDestino, nome_completo: nomeReal } as UsuarioLoja;
        supabase.from('usuarios_loja').update({ nome_completo: nomeReal }).eq('id', usuarioDestino.id).then();
      }

      setUsuario(usuarioDestino);
      localStorage.setItem(STORAGE_KEY_USUARIO_ID, usuarioDestino.id);
      if (usuarioDestino.nome_completo) {
        localStorage.setItem('hubi_user_real_name', usuarioDestino.nome_completo);
      }

      return true;
    } catch (e) {
      logger.error('AuthContext', 'selecionar_loja', e, { loja_id: lojaId });
      return false;
    } finally {
      setCarregando(false);
    }
  };

  // Entrar com WhatsApp e Senha (validação estrita via Supabase Auth e RPC SECURITY DEFINER)
  const entrarComEmail = async (emailBusca: string, senha?: string): Promise<boolean> => {
    const ERRO_CREDENCIAIS_INVALIDAS =
      'WhatsApp ou senha incorretos. Verifique seus dados e tente novamente.';

    try {
      const inputTrim = (emailBusca || '').trim();
      const senhaInformada = (senha || '').trim();

      if (!inputTrim) {
        throw new Error('Por favor, informe seu número de WhatsApp cadastrado.');
      }
      if (!senhaInformada) {
        throw new Error('Por favor, digite sua senha de acesso.');
      }

      // Isolamento absoluto de sessão: limpa qualquer cache/estado da conta anterior antes do novo login
      sessionUserIdRef.current = null;
      lojaRef.current = null;
      limparCachesSessaoLocal();
      setLojasDisponiveis([]);
      setLoja(null);
      setUsuario(null);
      setOrganizacao(null);

      // Higienização canônica do identificador para 55 + DDD + número (@hubi.app)
      let telefoneNormalizado = '';
      let emailAuth = '';

      if (inputTrim.includes('@')) {
        const emailLower = inputTrim.toLowerCase();
        if (emailLower.endsWith('@hubi.app') || emailLower.endsWith('@hubi.internal')) {
          const parteNumerica = emailLower.split('@')[0];
          telefoneNormalizado = normalizarTelefoneComDDI(parteNumerica);
          if (
            telefoneNormalizado.length < 12 ||
            telefoneNormalizado.length > 13 ||
            !telefoneNormalizado.startsWith('55')
          ) {
            throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
          }
          emailAuth = gerarEmailSintetico(telefoneNormalizado);
        } else {
          emailAuth = emailLower;
        }
      } else {
        telefoneNormalizado = normalizarTelefoneComDDI(inputTrim);
        if (
          telefoneNormalizado.length < 12 ||
          telefoneNormalizado.length > 13 ||
          !telefoneNormalizado.startsWith('55')
        ) {
          throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
        }
        emailAuth = `${telefoneNormalizado}@hubi.app`;
      }

      // Etapa A: Validação obrigatória no Supabase Auth (signInWithPassword)
      let autenticadoViaGoTrue = false;
      let authUserId: string | null = null;
      let sessaoAutenticada: any | null = null;

      const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
        email: emailAuth,
        password: senhaInformada,
      });

      if (!authErr && authData?.session?.user) {
        autenticadoViaGoTrue = true;
        authUserId = authData.session.user.id;
        sessaoAutenticada = authData.session;
      }

      // Etapa B: Fallback controlado para colaboradores com senha_hash local via RPC SECURITY DEFINER
      let autenticadoViaRpcLocal = false;
      let usuarioLocalValidadoId: string | null = null;
      let lojaIdValidada: string | null = null;

      if (!autenticadoViaGoTrue) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('validar_senha_colaborador', {
          p_telefone: telefoneNormalizado || inputTrim,
          p_senha: senhaInformada,
        });

        const resultadoRpc = Array.isArray(rpcData) ? rpcData[0] : rpcData;
        if (!rpcErr && resultadoRpc?.valido === true) {
          if (resultadoRpc.ativo === false) {
            throw new Error('Este usuário foi desativado pelo administrador da loja.');
          }
          autenticadoViaRpcLocal = true;
          usuarioLocalValidadoId = resultadoRpc.usuario_id || null;
          lojaIdValidada = resultadoRpc.loja_id || null;
        }
      }

      // Etapa C: Bloqueio imediato caso nenhuma validação criptográfica tenha sucesso
      if (!autenticadoViaGoTrue && !autenticadoViaRpcLocal) {
        throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
      }

      // Carregamento pós-autenticação (somente após validação confirmada)
      let usuarioEncontrado: UsuarioLoja | null = null;
      let lojaAssociada: Loja | null = null;
      const mapaLojasLogin = new Map<string, Loja>();

      if (autenticadoViaGoTrue && authUserId) {
        const { data: porAuthId } = await supabase
          .from('usuarios_loja')
          .select('*, loja:lojas(*)')
          .eq('usuario_auth_id', authUserId);

        let candidatos = (porAuthId || []) as any[];

        if (candidatos.length === 0) {
          const telSemDdi =
            telefoneNormalizado.startsWith('55') && telefoneNormalizado.length >= 12
              ? telefoneNormalizado.slice(2)
              : telefoneNormalizado;

          const orFallback = telefoneNormalizado
            ? `email.ilike.${emailAuth},email.ilike.${telSemDdi}@hubi.internal,email.ilike.${telefoneNormalizado}@hubi.internal,whatsapp_atendimento.eq.${telefoneNormalizado},whatsapp_atendimento.eq.${telSemDdi}`
            : `email.ilike.${emailAuth}`;

          const { data: porContato } = await supabase
            .from('usuarios_loja')
            .select('*, loja:lojas(*)')
            .or(orFallback);

          candidatos = (porContato || []) as any[];
        }

        if (candidatos.length > 0) {
          const uCand = candidatos.find((u) => u.ativo !== false) || candidatos[0];

          if (uCand.ativo === false) {
            await supabase.auth.signOut().catch(() => {});
            limparCachesPdvsSalvos();
            throw new Error('Este usuário foi desativado pelo administrador da loja.');
          }

          if (!uCand.usuario_auth_id && uCand.loja_id) {
            try {
              await supabase
                .from('usuarios_loja')
                .update({ usuario_auth_id: authUserId })
                .eq('id', uCand.id)
                .eq('loja_id', uCand.loja_id);
              uCand.usuario_auth_id = authUserId;
            } catch {}
          }

          usuarioEncontrado = uCand as UsuarioLoja;
          lojaAssociada = (uCand.loja || null) as Loja | null;
          candidatos.forEach((cand) => {
            if (cand.ativo !== false && cand.loja?.id) {
              mapaLojasLogin.set(cand.loja.id, cand.loja as Loja);
            }
          });

          if (!lojaAssociada && uCand.loja_id) {
            const { data: lojaDb } = await supabase
              .from('lojas')
              .select('*')
              .eq('id', uCand.loja_id)
              .maybeSingle();
            if (lojaDb) {
              lojaAssociada = lojaDb as Loja;
            }
          }
        }

        // Fallback para proprietário cujo vínculo em usuarios_loja esteja sendo sincronizado
        if (!usuarioEncontrado) {
          const { data: lojasEncontradas } = await supabase
            .from('lojas')
            .select('*')
            .ilike('email', emailAuth)
            .limit(1);

          if (lojasEncontradas && lojasEncontradas.length > 0) {
            const primeiraLoja = lojasEncontradas[0] as Loja;
            lojaAssociada = primeiraLoja;
            lojasEncontradas.forEach((l) => {
              if (l?.id) mapaLojasLogin.set(l.id, l as Loja);
            });

            const { data: usuarios } = await supabase
              .from('usuarios_loja')
              .select('*')
              .eq('loja_id', primeiraLoja.id)
              .order('criado_em', { ascending: true });

            if (usuarios && usuarios.length > 0) {
              let u = (usuarios.find((item) => item.ativo !== false) || usuarios[0]) as UsuarioLoja;
              if (u.ativo === false) {
                await supabase.auth.signOut().catch(() => {});
                limparCachesPdvsSalvos();
                throw new Error('Este usuário foi desativado pelo administrador da loja.');
              }
              if (!u.usuario_auth_id || u.usuario_auth_id !== authUserId) {
                try {
                  await supabase
                    .from('usuarios_loja')
                    .update({ usuario_auth_id: authUserId })
                    .eq('id', u.id)
                    .eq('loja_id', primeiraLoja.id);
                  u = { ...u, usuario_auth_id: authUserId };
                } catch {}
              }
              usuarioEncontrado = u;
            }
          }
        }

        if (!usuarioEncontrado || !lojaAssociada) {
          await supabase.auth.signOut().catch(() => {});
          limparCachesPdvsSalvos();
          throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
        }

        setSession(sessaoAutenticada);
      } else if (autenticadoViaRpcLocal) {
        if (!usuarioLocalValidadoId || !lojaIdValidada) {
          throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
        }

        const { data: userLocal } = await supabase
          .from('usuarios_loja')
          .select('*, loja:lojas(*)')
          .eq('id', usuarioLocalValidadoId)
          .eq('loja_id', lojaIdValidada)
          .maybeSingle();

        if (!userLocal) {
          throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
        }
        if (userLocal.ativo === false) {
          throw new Error('Este usuário foi desativado pelo administrador da loja.');
        }

        usuarioEncontrado = userLocal as UsuarioLoja;
        lojaAssociada = ((userLocal as any).loja || null) as Loja | null;

        if (!lojaAssociada) {
          const { data: lojaDb } = await supabase
            .from('lojas')
            .select('*')
            .eq('id', lojaIdValidada)
            .maybeSingle();
          if (lojaDb) {
            lojaAssociada = lojaDb as Loja;
          }
        }
      }

      if (!usuarioEncontrado || !lojaAssociada) {
        throw new Error(ERRO_CREDENCIAIS_INVALIDAS);
      }

      localStorage.removeItem('hubi_user_real_name');
      localStorage.removeItem(STORAGE_KEY_USUARIO_ID);

      mapaLojasLogin.set(lojaAssociada.id, lojaAssociada);
      const lojasDoLogin = Array.from(mapaLojasLogin.values());

      atualizarLojaSeMudou(lojaAssociada);
      lojaRef.current = lojaAssociada;
      setLojasDisponiveis(lojasDoLogin);
      localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaAssociada.id);

      (usuarioEncontrado as any).nome = usuarioEncontrado.nome_completo;
      setUsuario(usuarioEncontrado);
      localStorage.setItem(STORAGE_KEY_USUARIO_ID, usuarioEncontrado.id);
      if (usuarioEncontrado.nome_completo) {
        localStorage.setItem('hubi_user_real_name', usuarioEncontrado.nome_completo.trim());
      }
      return true;
    } catch (err: any) {
      throw err;
    }
  };

  // Login com Google OAuth oficial do Supabase (Abre tela do Google com prompt=select_account)
  const entrarComGoogle = async () => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        queryParams: {
          prompt: 'select_account',
          access_type: 'offline'
        },
        redirectTo: window.location.origin
      }
    });

    if (error) {
      throw error;
    }
    return data;
  };

  // Cadastro Minimalista (Nome + WhatsApp + Nome Loja + Senha -> Gera E-mail Sintético)
  const cadastrarMinimalista = async (params: {
    nome: string;
    email?: string;
    whatsapp?: string;
    nomeLoja?: string;
    senha?: string;
  }): Promise<Loja> => {
    const nomeLimpo = params.nome.trim();
    const nomeLojaLimpo = (params.nomeLoja || params.nome).trim();
    const whatsappLimpo = (params.whatsapp || '').replace(/\D/g, '');
    const emailLimpo = params.email?.trim().toLowerCase() || (whatsappLimpo ? gerarEmailSintetico(whatsappLimpo) : '');

    if (!emailLimpo) {
      throw new Error('Por favor, informe um número de WhatsApp válido.');
    }

    // 1. Verificar se já existe uma loja com este e-mail ou WhatsApp para evitar duplicatas
    const query = supabase
      .from('lojas')
      .select('*');

    const orClauses = [`email.ilike.${emailLimpo}`];
    if (whatsappLimpo) {
      orClauses.push(`whatsapp.eq.${whatsappLimpo}`);
    }

    const { data: lojasExistentes } = await query
      .or(orClauses.join(','))
      .order('criado_em', { ascending: false });

    if (lojasExistentes && lojasExistentes.length > 0) {
      // Se houver mais de uma, preferir a que tiver clientes ou a mais recente
      let lojaEscolhida = lojasExistentes[0];
      for (const l of lojasExistentes) {
        const { count } = await supabase
          .from('clientes')
          .select('*', { count: 'exact', head: true })
          .eq('loja_id', l.id);
        if (count && count > 0) {
          lojaEscolhida = l;
          break;
        }
      }

      setLoja(lojaEscolhida);
      localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaEscolhida.id);

      const { data: usuarios } = await supabase
        .from('usuarios_loja')
        .select('*')
        .eq('loja_id', lojaEscolhida.id)
        .limit(1);

      if (usuarios && usuarios.length > 0) {
        setUsuario(usuarios[0]);
      }
      return lojaEscolhida;
    }

    const slugBase = (nomeLojaLimpo || nomeLimpo)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const slugFinal = `${slugBase || 'loja'}-${Math.floor(1000 + Math.random() * 9000)}`;

    const novaLojaPayload: Partial<Loja> = {
      status_assinatura: 'trial',
      trial_fim_em: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      nome_fantasia: nomeLojaLimpo,
      razao_social: nomeLojaLimpo,
      tipo_documento: 'CPF',
      whatsapp: whatsappLimpo || '00000000000',
      email: emailLimpo,
      slug_catalogo: slugFinal,
      cor_primaria: '#10B981',
      moeda: 'BRL',
      aceita_pedidos_online: true,
      resumo_whatsapp: true,
      tipo_plano: 'GROW',
      valor_minimo_pedido: 0,
      sobre_loja: `Bem-vindo ao catálogo de ${nomeLojaLimpo}! Faça seus pedidos online aqui.`
    };

    const { data: lojaCriada, error: erroLoja } = await supabase
      .from('lojas')
      .insert([novaLojaPayload])
      .select()
      .single();

    if (erroLoja || !lojaCriada) {
      throw new Error(`Erro ao criar conta: ${erroLoja?.message || 'Falha na criação da loja'}`);
    }

    // Obter sessão atual do Supabase Auth ou registrar usuário se senha for fornecida
    let authUserId: string | null = null;
    const { data: { session: sessaoAtual } } = await supabase.auth.getSession();
    if (sessaoAtual?.user) {
      authUserId = sessaoAtual.user.id;
    } else if (params.senha && params.senha.trim().length >= 6) {
      try {
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email: emailLimpo,
          password: params.senha.trim(),
          options: {
            data: {
              nome: nomeLimpo,
              full_name: nomeLimpo,
              nome_loja: nomeLojaLimpo,
              telefone: params.whatsapp || whatsappLimpo,
            }
          }
        });
        if (!signUpErr && signUpData?.user) {
          authUserId = signUpData.user.id;
        }
      } catch (authErr) {
        logger.warn('AuthContext', 'registrar_usuario_supabase_auth', String(authErr));
      }
    }

    // Criar Usuário Proprietário (Owner) com todas as permissões ativas e usuario_auth_id vinculado
    const novoUsuarioPayload: Partial<UsuarioLoja> = {
      loja_id: lojaCriada.id,
      usuario_auth_id: authUserId,
      nome_completo: nomeLimpo,
      email: emailLimpo,
      whatsapp_atendimento: whatsappLimpo || null,
      perfil: 'owner',
      pode_uso_celular_pessoal: true,
      pode_ver_transacoes_outros: true,
      pode_dar_desconto: true,
      pode_cadastrar_alterar_produtos: true,
      pode_gerenciar_estoque: true,
      pode_ativar_fiado: true,
      pode_ver_preco_custo: true,
      pode_exportar_relatorios: true,
      pode_editar_vendas_passadas: true,
      ativo: true
    };

    const { data: usuarioCriado } = await supabase
      .from('usuarios_loja')
      .insert([novoUsuarioPayload])
      .select()
      .single();

    if (authUserId) {
      try {
        await supabase.rpc('sincronizar_meu_usuario_auth');
      } catch (rpcErr) {
        logger.warn('AuthContext', 'sincronizar_pos_criacao_loja', String(rpcErr));
      }
    }

    // Criar dados padrão essenciais do PDV (Formas de Pagamento e Entrega)
    try {
      await supabase.from('formas_pagamento').insert([
        { loja_id: lojaCriada.id, nome: 'Dinheiro', tipo: 'dinheiro', taxa_percentual: 0, ativo: true, exibir_catalogo: true },
        { loja_id: lojaCriada.id, nome: 'Pix (Imediato)', tipo: 'pix', taxa_percentual: 0, ativo: true, exibir_catalogo: true },
        { loja_id: lojaCriada.id, nome: 'Cartão de Débito', tipo: 'cartao_debito', taxa_percentual: 1.5, ativo: true, exibir_catalogo: true },
        { loja_id: lojaCriada.id, nome: 'Cartão de Crédito 1x', tipo: 'cartao_credito', taxa_percentual: 3.2, maximo_parcelas: 12, ativo: true, exibir_catalogo: true },
        { loja_id: lojaCriada.id, nome: 'Fiado / A Prazo', tipo: 'fiado', taxa_percentual: 0, ativo: true, exibir_catalogo: false }
      ]);

      await supabase.from('formas_entrega').insert([
        { loja_id: lojaCriada.id, nome: 'Retirada no Balcão', tipo: 'retirada', valor_taxa: 0, tempo_estimado: 'Imediato', ativo: true },
        { loja_id: lojaCriada.id, nome: 'Entrega Motoboy / Local', tipo: 'taxa_fixa', valor_taxa: 10.00, tempo_estimado: '30 a 50 min', ativo: true }
      ]);

      await supabase.from('categorias').insert([
        { loja_id: lojaCriada.id, nome: 'Geral', ordem_exibicao: 1, ativo: true },
        { loja_id: lojaCriada.id, nome: 'Destaques', ordem_exibicao: 2, ativo: true }
      ]);
    } catch (seedErr) {
      logger.warn('AuthContext', 'inicializar_tabelas_padrao_pdv', String(seedErr));
    }

    setLoja(lojaCriada);
    if (usuarioCriado) setUsuario(usuarioCriado);
    setLojasDisponiveis(prev => [lojaCriada, ...prev]);
    localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaCriada.id);

    return lojaCriada;
  };

  // Cadastrar um PDV completo com dados estendidos
  const cadastrarPdv = async (dadosLoja: Partial<Loja>, dadosUsuario: Partial<UsuarioLoja>): Promise<Loja> => {
    return cadastrarMinimalista({
      nome: dadosLoja.nome_fantasia || 'Meu Estabelecimento',
      email: dadosLoja.email || 'contato@loja.com'
    });
  };

  // Adicionar nova filial vinculada à organização atual
  const adicionarNovaFilial = async (params: {
    nome: string;
    whatsapp?: string;
    numero_documento?: string;
    cidade?: string;
    estado?: string;
    endereco_cep?: string;
    endereco_logradouro?: string;
    endereco_numero?: string;
    endereco_complemento?: string;
    endereco_bairro?: string;
    endereco_cidade?: string;
    endereco_estado?: string;
  }): Promise<Loja> => {
    const nomeLimpo = params.nome.trim();
    if (!nomeLimpo) throw new Error('O nome da loja é obrigatório.');

    const { data: { session } } = await supabase.auth.getSession();
    const authUserId = session?.user?.id || null;
    const authEmail = session?.user?.email || loja?.email || 'contato@hubi.app';

    // Determinar organizacao_id
    let orgId = organizacao?.id || loja?.organizacao_id || null;
    if (!orgId) {
      const { data: novaOrg } = await supabase
        .from('organizacoes')
        .insert([{
          nome: `Grupo ${loja?.nome_fantasia || nomeLimpo}`,
          dono_usuario_id: authUserId,
          email_principal: authEmail
        }])
        .select()
        .single();

      if (novaOrg) {
        orgId = novaOrg.id;
        setOrganizacao(novaOrg as Organizacao);
        if (loja?.id) {
          await supabase.from('lojas').update({ organizacao_id: novaOrg.id }).eq('id', loja.id);
          setLoja(prev => prev ? { ...prev, organizacao_id: novaOrg.id } : null);
        }
      }
    }

    const slugBase = nomeLimpo
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const slugFinal = `${slugBase || 'filial'}-${Math.floor(1000 + Math.random() * 9000)}`;
    const trialFimIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const cidadeFinal = params.endereco_cidade || params.cidade || loja?.endereco_cidade || null;
    const estadoFinal = params.endereco_estado || params.estado || loja?.endereco_estado || null;

    const novaLojaPayload: Partial<Loja> = {
      organizacao_id: orgId,
      status_assinatura: 'trial',
      trial_fim_em: trialFimIso,
      nome_fantasia: nomeLimpo,
      razao_social: nomeLimpo,
      tipo_documento: 'CPF',
      numero_documento: params.numero_documento || null,
      whatsapp: params.whatsapp ? params.whatsapp.replace(/\D/g, '') : (loja?.whatsapp || '00000000000'),
      email: authEmail,
      endereco_cep: params.endereco_cep ? params.endereco_cep.replace(/\D/g, '') : (loja?.endereco_cep || null),
      endereco_logradouro: params.endereco_logradouro || loja?.endereco_logradouro || null,
      endereco_numero: params.endereco_numero || loja?.endereco_numero || null,
      endereco_complemento: params.endereco_complemento || loja?.endereco_complemento || null,
      endereco_bairro: params.endereco_bairro || loja?.endereco_bairro || null,
      endereco_cidade: cidadeFinal,
      endereco_estado: estadoFinal,
      slug_catalogo: slugFinal,
      cor_primaria: loja?.cor_primaria || '#10B981',
      moeda: 'BRL',
      aceita_pedidos_online: true,
      resumo_whatsapp: true,
      tipo_plano: 'GROW',
      valor_minimo_pedido: 0,
      sobre_loja: `Bem-vindo à ${nomeLimpo}! Faça seus pedidos online aqui.`
    };

    const { data: novaLoja, error: erroLoja } = await supabase
      .from('lojas')
      .insert([novaLojaPayload])
      .select()
      .single();

    if (erroLoja || !novaLoja) {
      throw new Error(`Erro ao criar filial: ${erroLoja?.message || 'Falha na criação da filial'}`);
    }

    // Criar perfil de Owner para o usuário na nova filial
    if (authUserId) {
      const nomeProprietario = await resolverNomeRealUsuario(authUserId, authEmail, usuario?.nome_completo);
      await supabase.from('usuarios_loja').insert([{
        loja_id: novaLoja.id,
        usuario_auth_id: authUserId,
        nome_completo: nomeProprietario,
        email: authEmail,
        perfil: 'owner',
        pode_uso_celular_pessoal: true,
        pode_ver_transacoes_outros: true,
        pode_dar_desconto: true,
        pode_cadastrar_alterar_produtos: true,
        pode_gerenciar_estoque: true,
        pode_ativar_fiado: true,
        pode_ver_preco_custo: true,
        pode_exportar_relatorios: true,
        pode_editar_vendas_passadas: true,
        ativo: true
      }]);
    }

    // Formas de pagamento, entrega e logística padrão para a nova filial
    try {
      await supabase.from('formas_pagamento').insert([
        { loja_id: novaLoja.id, nome: 'Dinheiro', tipo: 'dinheiro', taxa_percentual: 0, ativo: true, exibir_catalogo: true },
        { loja_id: novaLoja.id, nome: 'Pix (Imediato)', tipo: 'pix', taxa_percentual: 0, ativo: true, exibir_catalogo: true },
        { loja_id: novaLoja.id, nome: 'Cartão de Débito', tipo: 'cartao_debito', taxa_percentual: 1.5, ativo: true, exibir_catalogo: true },
        { loja_id: novaLoja.id, nome: 'Cartão de Crédito 1x', tipo: 'cartao_credito', taxa_percentual: 3.2, maximo_parcelas: 12, ativo: true, exibir_catalogo: true }
      ]);
      await supabase.from('formas_entrega').insert([
        { loja_id: novaLoja.id, nome: 'Retirada no Balcão', tipo: 'retirada', valor_taxa: 0, tempo_estimado: 'Imediato', ativo: true }
      ]);
      await supabase.from('categorias').insert([
        { loja_id: novaLoja.id, nome: 'Geral', ordem_exibicao: 1, ativo: true }
      ]);
      try {
        await supabase.from('loja_shipping_configs').insert([{
          loja_id: novaLoja.id,
          retirada_balcao_ativa: true,
          retirada_loja_ativa: true,
          permite_retirada_loja: true,
          frete_gratis_ativo: false,
          frete_gratis_valor_minimo: 0.00
        }]);
      } catch {}
    } catch (seedErr) {
      logger.warn('AuthContext', 'inicializar_tabelas_filial', String(seedErr));
    }

    setLojasDisponiveis(prev => [novaLoja as Loja, ...prev]);
    return novaLoja as Loja;
  };

  // Desconectar / Trocar de PDV (Limpeza completa de ambiente e encerramento de sessão)
  const desconectarPdv = async () => {
    sessionUserIdRef.current = null;
    lojaRef.current = null;
    try {
      await supabase.auth.signOut().catch(() => {});
    } catch {}

    limparCachesSessaoLocal();

    setLojasDisponiveis([]);
    setLoja(null);
    setUsuario(null);
    setSession(null);
    setOrganizacao(null);

    // Notificar formulários e componentes da tela de login para limpeza imediata de credenciais
    try {
      window.dispatchEvent(new CustomEvent('hubi_logout_limpar_formulario'));
    } catch {}
  };

  useEffect(() => {
    carregarLoja();

    // Escutar eventos de login com OAuth (Google, etc.) e restauração de sessão
    const { data: authListener } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        const activeUserLocal = localStorage.getItem(STORAGE_KEY_USUARIO_ID);
        if (!activeUserLocal) {
          sessionUserIdRef.current = null;
          setSession(null);
          setLojasDisponiveis([]);
          setLoja(null);
          setUsuario(null);
          setOrganizacao(null);
        }
        return;
      }

      // Ignora re-fetch completo quando apenas o token foi renovado (ex: troca de janela/aba)
      // ou quando SIGNED_IN/INITIAL_SESSION re-emitem sessão para o mesmo user.id já carregado
      if (
        session?.user?.id &&
        session.user.id === sessionUserIdRef.current &&
        lojaRef.current &&
        (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION')
      ) {
        setSession((prev: any) => (prev?.access_token === session.access_token ? prev : session));
        return;
      }

      if (event === 'TOKEN_REFRESHED') {
        if (session) {
          setSession((prev: any) => (prev?.access_token === session.access_token ? prev : session));
        }
        return;
      }

      // 1. Autocura imediata para eventos efetivos de entrada/inicialização de sessão
      if (session?.user) {
        try {
          await supabase.rpc('sincronizar_meu_usuario_auth');
        } catch (rpcErr) {
          logger.warn('AuthContext', 'sincronizar_auth_state_change_rpc', String(rpcErr));
        }
      }

      // Prevenção de reversão involuntária para o administrador ao renovar token ou iniciar sessão:
      // Se já existe um operador local ativo na loja (STORAGE_KEY_USUARIO_ID) e o e-mail da sessão for diferente,
      // a sessão local do operador ativo tem precedência soberana!
      const activeUserLocal = localStorage.getItem(STORAGE_KEY_USUARIO_ID);
      const activeLojaLocal = localStorage.getItem(STORAGE_KEY_LOJA_ID);

      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        if (session?.user?.email) {
          sessionUserIdRef.current = session.user.id;
          setSession(session);
          const emailAuth = session.user.email.toLowerCase();
          const nomeAuth =
            session.user.user_metadata?.nome_completo ||
            session.user.user_metadata?.full_name ||
            session.user.user_metadata?.name ||
            emailAuth.split('@')[0];

          // Se for login explícito (SIGNED_IN) e o operador salvo em cache pertencia a outro usuário,
          // limpa o cache do operador anterior para assumir a nova identidade autenticada
          if (event === 'SIGNED_IN' && activeUserLocal) {
            const { data: checkLocal } = await supabase
              .from('usuarios_loja')
              .select('id, email, loja_id')
              .eq('id', activeUserLocal)
              .maybeSingle();

            if (checkLocal) {
              const emailLocal = (checkLocal.email || '').toLowerCase().trim();
              if (emailLocal && emailLocal !== emailAuth) {
                localStorage.removeItem(STORAGE_KEY_USUARIO_ID);
                localStorage.removeItem('hubi_user_real_name');
              }
            }
          }

          // Autocura / Sincronização referencial em usuarios_loja
          try {
            await supabase
              .from('usuarios_loja')
              .update({ usuario_auth_id: session.user.id })
              .ilike('email', emailAuth)
              .is('usuario_auth_id', null);
            await supabase.rpc('sincronizar_meu_usuario_auth');
          } catch (syncErr) {
            logger.warn('AuthContext', 'sincronizar_usuarios_loja_state_change', String(syncErr));
          }

          // 1. Obter todos os usuários_loja associados a este usuário autenticado (sem .limit(1))
          const { data: usersLoja } = await supabase
            .from('usuarios_loja')
            .select('*, loja:lojas(*)')
            .or(`usuario_auth_id.eq.${session.user.id},email.ilike.${emailAuth}`)
            .order('criado_em', { ascending: true });

          // 2. Obter todas as lojas associadas diretamente a este e-mail (proprietário) (sem .limit(1))
          const { data: lojasExistentes } = await supabase
            .from('lojas')
            .select('*')
            .ilike('email', emailAuth)
            .order('criado_em', { ascending: true });

          // Agregar todas as lojas disponíveis para o usuário
          const mapaLojas = new Map<string, Loja>();
          (lojasExistentes || []).forEach(l => mapaLojas.set(l.id, l));
          (usersLoja || []).forEach(u => {
            const l = (u as any).loja as Loja | null;
            if (l && l.id) mapaLojas.set(l.id, l);
          });
          const listaLojasUsuario = Array.from(mapaLojas.values());
          if (listaLojasUsuario.length > 0) {
            setLojasDisponiveis(listaLojasUsuario);
          }

          const savedLojaId =
            extrairLojaIdRetornoUrl() ||
            localStorage.getItem(STORAGE_KEY_LOJA_ID) ||
            activeLojaLocal;

          // Se houver uma loja salva no localStorage e ela pertencer à lista do usuário,
          // selecione OBRIGATORIAMENTE essa loja salva!
          let lojaEscolhida: Loja | null = null;
          if (savedLojaId) {
            lojaEscolhida = listaLojasUsuario.find(l => l.id === savedLojaId) || null;
            if (!lojaEscolhida) {
              localStorage.removeItem(STORAGE_KEY_LOJA_ID);
            }
          }

          // NUNCA force o fallback para lojas[0] se a loja salva no localStorage for válida.
          // Só use fallback para o primeiro índice se realmente não houver loja salva válida.
          if (!lojaEscolhida && listaLojasUsuario.length > 0) {
            lojaEscolhida = listaLojasUsuario[0];
          }

          if (lojaEscolhida) {
            atualizarLojaSeMudou(lojaEscolhida);
            localStorage.setItem(STORAGE_KEY_LOJA_ID, lojaEscolhida.id);

            // Carregar o operador correspondente à loja escolhida
            let uFinal: UsuarioLoja | null = null;
            if (usersLoja && usersLoja.length > 0) {
              const uMatch = usersLoja.find(u => u.loja_id === lojaEscolhida!.id);
              if (uMatch) uFinal = uMatch as UsuarioLoja;
            }

            if (!uFinal) {
              const { data: userLojaDb } = await supabase
                .from('usuarios_loja')
                .select('*')
                .eq('loja_id', lojaEscolhida.id)
                .or(`usuario_auth_id.eq.${session.user.id},email.ilike.${emailAuth}`)
                .order('criado_em', { ascending: true })
                .limit(1)
                .maybeSingle();
              if (userLojaDb) uFinal = userLojaDb as UsuarioLoja;
            }

            if (uFinal) {
              (uFinal as any).nome = uFinal.nome_completo;
              setUsuario(uFinal);
              localStorage.setItem(STORAGE_KEY_USUARIO_ID, uFinal.id);
              if (uFinal.nome_completo) {
                localStorage.setItem('hubi_user_real_name', uFinal.nome_completo.trim());
              }
            }
            return;
          }

          if (listaLojasUsuario.length === 0) {
            try {
              await cadastrarMinimalista({
                nome: nomeAuth,
                email: emailAuth
              });
            } catch (e) {
              logger.error('AuthContext', 'auto_criar_conta_pos_oauth', e);
            }
          }
        }
      }
    });

    // Listener de foco e visibilidade da janela:
    // Garante que, ao retornar de outra aba ou janela, a loja salva seja mantida sem perda de contexto
    const handleRevalidarFoco = () => {
      const savedLojaId = localStorage.getItem(STORAGE_KEY_LOJA_ID);
      if (!savedLojaId || !localStorage.getItem(STORAGE_KEY_USUARIO_ID)) return;

      const lojaSalva = lojasDisponiveisRef.current.find(l => l.id === savedLojaId);
      if (lojaSalva) {
        setLoja((lojaAtual) => {
          if (!lojaAtual || lojaAtual.id !== savedLojaId) {
            return lojaSalva;
          }
          return lojaAtual;
        });
      }
    };

    window.addEventListener('focus', handleRevalidarFoco);
    document.addEventListener('visibilitychange', handleRevalidarFoco);

    return () => {
      authListener.subscription.unsubscribe();
      window.removeEventListener('focus', handleRevalidarFoco);
      document.removeEventListener('visibilitychange', handleRevalidarFoco);
    };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loja,
        usuario,
        usuarioLogado,
        session,
        organizacao,
        lojasDisponiveis,
        carregando,
        setLoja,
        selecionarLoja,
        trocarLoja: selecionarLoja,
        setLojaAtiva: selecionarLoja,
        selecionarUsuario,
        cadastrarPdv,
        cadastrarMinimalista,
        adicionarNovaFilial,
        entrarComEmail,
        entrarComGoogle,
        desconectarPdv,
        recarregarDadosLoja
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
