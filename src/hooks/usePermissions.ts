import { useAuth } from '../contexts/AuthContext';

export interface PermissionsState {
  ehSuperAdmin: boolean;
  ehOwner: boolean;
  ehAdmin: boolean;
  ehGerente: boolean;
  ehProfissional: boolean;
  ehVendedorOuComum: boolean;
  podeTrocarLoja: boolean;

  // Permissões granulares
  podeUsoCelularPessoal: boolean;
  podeVerTransacoesOutros: boolean;
  podeDarDesconto: boolean;
  podeCadastrarAlterarProdutos: boolean;
  podeGerenciarEstoque: boolean;
  podeAtivarFiado: boolean;
  podeVerPrecoCusto: boolean;
  podeExportarRelatorios: boolean;
  podeEditarVendasPassadas: boolean;
  podeAbrirFecharCaixa: boolean;
  podeGerenciarAgenda: boolean;
  podeGerenciarAgendaEquipe: boolean;

  // Acessos aos módulos do sistema
  podeAcessarDashboard: boolean;
  podeAcessarPdv: boolean;
  podeAcessarPedidos: boolean;
  podeAcessarVendas: boolean;
  podeAcessarProdutos: boolean;
  podeAcessarClientes: boolean;
  podeAcessarFinancas: boolean;
  podeAcessarAnalytics: boolean;
  podeAcessarRubiIA: boolean;
  podeAcessarCatalogo: boolean;
  podeAcessarCupons: boolean;
  podeAcessarAuxiliares: boolean;
  podeAcessarUsuarios: boolean;
  podeAcessarConfig: boolean;
  podeAcessarAgenda: boolean;

  // Verificação de dispositivo
  bloqueadoPorDispositivoMovel: boolean;
}

export const usePermissions = (): PermissionsState => {
  const { usuario, session } = useAuth();

  const emailUsuario = (session?.user?.email || usuario?.email || '').toLowerCase().trim();
  const digitosEmail = emailUsuario.split('@')[0].replace(/\D/g, '');
  const digitosPhone = String(session?.user?.phone || usuario?.whatsapp_atendimento || '').replace(/\D/g, '');
  const ehSuperAdmin =
    emailUsuario === '5585997374372@hubi.app' ||
    digitosEmail.endsWith('85997374372') ||
    digitosPhone.endsWith('85997374372');

  const perfil = String(usuario?.perfil || 'comum').trim().toLowerCase(); // 🔴 [ALTERAÇÃO] Normaliza perfil para aceitar owner/admin/gerente independente de caixa/espaços
  const ehOwner = ehSuperAdmin || perfil === 'owner';
  const ehAdmin = ehOwner || perfil === 'admin';
  const ehGerente = ehAdmin || perfil === 'gerente';
  const ehProfissional = perfil === 'profissional';
  const ehVendedorOuComum = !ehAdmin && !ehGerente;
  const podeTrocarLoja = ehOwner || Boolean(usuario?.pode_trocar_loja);

  // Permissões Granulares
  const podeUsoCelularPessoal = ehAdmin || (usuario?.pode_uso_celular_pessoal ?? true);
  const podeVerTransacoesOutros = ehAdmin || (usuario?.pode_ver_transacoes_outros ?? false);
  const podeDarDesconto = ehAdmin || (usuario?.pode_dar_desconto ?? false);
  const podeCadastrarAlterarProdutos = ehAdmin || (usuario?.pode_cadastrar_alterar_produtos ?? false);
  const podeGerenciarEstoque = ehAdmin || (usuario?.pode_gerenciar_estoque ?? false);
  const podeAtivarFiado = ehAdmin || (usuario?.pode_ativar_fiado ?? false);
  const podeVerPrecoCusto = ehAdmin || (usuario?.pode_ver_preco_custo ?? false);
  const podeExportarRelatorios = ehAdmin || (usuario?.pode_exportar_relatorios ?? false);
  const podeEditarVendasPassadas = ehAdmin || (usuario?.pode_editar_vendas_passadas ?? false);
  const podeAbrirFecharCaixa = ehAdmin || (usuario?.pode_abrir_fechar_caixa ?? false);
  const podeGerenciarAgenda = ehGerente || Boolean(usuario?.pode_gerenciar_agenda_equipe);
  const podeGerenciarAgendaEquipe = podeGerenciarAgenda;

  // Módulos
  const podeAcessarDashboard = ehGerente; // Gestores (Owner, Admin e Gerente)
  const podeAcessarPdv = true; // Todos os operadores autorizados podem vender no PDV
  const podeAcessarPedidos = true; // Todos os operadores podem acessar tela de pedidos (com escopo filtrado)
  const podeAcessarVendas = true; // Todos os operadores podem acessar histórico de vendas
  const podeAcessarProdutos = true; // Usuários comuns podem consultar produtos e preços
  const podeAcessarClientes = true; // Usuários comuns podem consultar e cadastrar clientes
  // A funcionalidade Finanças e Caixa só deve ficar ativa se abertura e fechamento de caixa for permitido para o usuário
  const podeAcessarFinancas = ehOwner || podeAbrirFecharCaixa;
  const podeAcessarAnalytics = ehGerente || podeExportarRelatorios; // Gestores ou com permissão explícita
  const podeAcessarRubiIA = ehGerente; // Assistente IA estratégica para gestores
  const podeAcessarCatalogo = ehGerente; // Gestores, Admin e Owner podem gerenciar o catálogo
  const podeAcessarCupons = ehGerente || podeDarDesconto; // Gestores ou operadores autorizados
  const podeAcessarAuxiliares = ehAdmin; // Somente Owner e Admin
  const podeAcessarUsuarios = ehGerente; // 🔴 [ALTERAÇÃO] Owner, Admin, Gerente e Super Admin podem gerenciar colaboradores
  const podeAcessarConfig = ehAdmin; // Somente Owner e Admin

  // Detecção de celular para verificar se o operador tem permissão de usar celular pessoal
  const isMobileScreen = typeof window !== 'undefined' && (
    window.innerWidth < 768 ||
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
  );

  const bloqueadoPorDispositivoMovel = isMobileScreen && !ehAdmin && !podeUsoCelularPessoal;

  return {
    ehSuperAdmin,
    ehOwner,
    ehAdmin,
    ehGerente,
    ehProfissional,
    ehVendedorOuComum,
    podeTrocarLoja,
    podeUsoCelularPessoal,
    podeVerTransacoesOutros,
    podeDarDesconto,
    podeCadastrarAlterarProdutos,
    podeGerenciarEstoque,
    podeAtivarFiado,
    podeVerPrecoCusto,
    podeExportarRelatorios,
    podeEditarVendasPassadas,
    podeAbrirFecharCaixa,
    podeGerenciarAgenda,
    podeGerenciarAgendaEquipe,
    podeAcessarDashboard,
    podeAcessarPdv,
    podeAcessarPedidos,
    podeAcessarVendas,
    podeAcessarProdutos,
    podeAcessarClientes,
    podeAcessarFinancas,
    podeAcessarAnalytics,
    podeAcessarRubiIA,
    podeAcessarCatalogo,
    podeAcessarCupons,
    podeAcessarAuxiliares,
    podeAcessarUsuarios,
    podeAcessarConfig,
    podeAcessarAgenda: true,
    bloqueadoPorDispositivoMovel
  };
};
