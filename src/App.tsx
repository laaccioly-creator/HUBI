import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { hydratePublicAppUrl } from './utils/appUrl';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CartProvider } from './contexts/CartContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { FeedbackProvider } from './contexts/FeedbackContext';
import { usePermissions } from './hooks/usePermissions';
import { AppLayout } from './components/layout/AppLayout';
import { ErrorBoundary, inicializarCapturaErrosGlobais } from './components/common/ErrorBoundary';

// Inicializa captura global de erros não tratados no navegador
inicializarCapturaErrosGlobais();

import { DashboardCockpit } from './pages/DashboardCockpit';
import { AreaHubiCockpit } from './pages/AreaHubiCockpit';
import { PosCheckout } from './components/PosCheckout';
import { PedidosLista } from './components/PedidosLista';
import { VendasHistorico } from './components/VendasHistorico';
import { ProdutosEstoque } from './components/ProdutosEstoque';
import { ProdutoCadastro } from './components/ProdutoCadastro';
import { ClientesFiado } from './components/ClientesFiado';
import { CuponsGestao } from './components/CuponsGestao';
import { FinancasCaixa } from './components/FinancasCaixa';
import { EstatisticasAnalytics } from './components/EstatisticasAnalytics';
import { ConfiguracoesLoja } from './components/ConfiguracoesLoja';
import { ShippingSettingsScreen } from './components/shipping/ShippingSettingsScreen';
import { AssistenteRubi } from './components/AssistenteRubi';
import { CatalogoPublico } from './components/CatalogoPublico';
import { PedidoAndamentoPublico } from './components/PedidoAndamentoPublico';
import { ReciboPublico } from './components/ReciboPublico';
import { ConfiguracaoCatalogo } from './components/ConfiguracaoCatalogo';
import { CadastrosAuxiliares } from './components/CadastrosAuxiliares';
import { UsuariosGestao } from './components/UsuariosGestao';
import { AgendaServicosLoja } from './components/agendamento/AgendaServicosLoja';
import { ConfirmarAgendamentoPublico } from './pages/ConfirmarAgendamentoPublico';
import { CadastroPdv } from './components/CadastroPdv';

const RotaLogin: React.FC = () => {
  const { loja, session, carregando } = useAuth();
  if (!carregando && loja && session) {
    return <Navigate to="/" replace />;
  }
  return <CadastroPdv />;
};

interface RotaProtegidaProps {
  permitido: boolean;
  children: React.ReactElement;
  redirecionarPara?: string;
}

const RotaProtegida: React.FC<RotaProtegidaProps> = ({ permitido, children, redirecionarPara = '/pos' }) => {
  if (!permitido) {
    return <Navigate to={redirecionarPara} replace />;
  }
  return children;
};

const RedirecionamentoInicial: React.FC = () => {
  const { usuario } = useAuth();
  const permissions = usePermissions();

  const ehGestor = permissions.ehOwner || permissions.ehAdmin || permissions.ehGerente;
  const telaPref = usuario?.tela_inicial;

  // Regra de Redirecionamento da Raiz ('/'):
  // Se o perfil for 'owner', 'admin' ou 'gerente' (ou se a coluna tela_inicial === 'dashboard')
  if (ehGestor || telaPref === 'dashboard') {
    if (!permissions.podeAcessarDashboard) {
      return <Navigate to="/pos" replace />;
    }

    if (telaPref === 'pos') {
      return <Navigate to="/pos" replace />;
    }
    if (telaPref === 'pedidos' && permissions.podeAcessarPedidos) {
      return <Navigate to="/orders" replace />;
    }
    if (telaPref === 'vendas' && permissions.podeAcessarVendas) {
      return <Navigate to="/sales" replace />;
    }

    // Padrão mobile e desktop para gestores
    return <Navigate to="/dashboard" replace />;
  }

  // Se o perfil for 'vendedor', 'profissional', 'comum' (ou qualquer perfil operacional sem acesso gerencial)
  if (telaPref === 'agenda') {
    return <Navigate to="/agenda" replace />;
  }
  if (telaPref === 'pedidos' && permissions.podeAcessarPedidos) {
    return <Navigate to="/orders" replace />;
  }
  if (telaPref === 'vendas' && permissions.podeAcessarVendas) {
    return <Navigate to="/sales" replace />;
  }

  // Se o perfil for profissional e não houver preferência específica, abre diretamente na Agenda
  if (usuario?.perfil === 'profissional') {
    return <Navigate to="/agenda" replace />;
  }

  // Padrão operacional: PDV / Frente de Caixa
  return <Navigate to="/pos" replace />;
};

const AppRotasInternas: React.FC = () => {
  const permissions = usePermissions();

  return (
    <Routes>
      {/* Rota Pública do Catálogo Online do Cliente */}
      <Route path="/catalog/:slug" element={<CatalogoPublico />} />
      <Route path="/catalog" element={<CatalogoPublico />} />

      {/* Rota Pública de Acompanhamento / Andamento do Pedido (TELA003/TELA003A) */}
      <Route path="/order-tracking/:id" element={<PedidoAndamentoPublico />} />

      {/* Rota Pública do Recibo Digital Oficial */}
      <Route path="/recibo/:id" element={<ReciboPublico />} />
      <Route path="/recibo-publico/:id" element={<ReciboPublico />} />

      {/* Rota Pública de Confirmação, Remarcação e Gestão de Agendamento */}
      <Route path="/confirmar-agendamento/:token" element={<ConfirmarAgendamentoPublico />} />
      <Route path="/agendamento/:token" element={<ConfirmarAgendamentoPublico />} />

      {/* Rota de Login / Renovação de Sessão */}
      <Route path="/login" element={<RotaLogin />} />

      {/* Rotas Internas do HUBI */}
      <Route path="/" element={<AppLayout />}>
        <Route index element={<RedirecionamentoInicial />} />
        <Route
          path="dashboard"
          element={
            <RotaProtegida
              permitido={permissions.podeAcessarDashboard}
              redirecionarPara="/pos"
            >
              <DashboardCockpit />
            </RotaProtegida>
          }
        />
        <Route path="pos" element={<PosCheckout />} />
        <Route path="agenda" element={<AgendaServicosLoja />} />
        <Route path="orders" element={<PedidosLista />} />
        <Route
          path="sales"
          element={
            <RotaProtegida permitido={permissions.podeAcessarVendas}>
              <VendasHistorico />
            </RotaProtegida>
          }
        />
        
        {/* Produtos & Estoque */}
        <Route path="products" element={<ProdutosEstoque />} />
        <Route path="produtos" element={<Navigate to="/products" replace />} />
        <Route
          path="products/create"
          element={
            <RotaProtegida permitido={permissions.podeCadastrarAlterarProdutos} redirecionarPara="/products">
              <ProdutoCadastro />
            </RotaProtegida>
          }
        />
        <Route
          path="products/new"
          element={
            <RotaProtegida permitido={permissions.podeCadastrarAlterarProdutos} redirecionarPara="/products">
              <ProdutoCadastro />
            </RotaProtegida>
          }
        />
        <Route
          path="products/edit/:id"
          element={
            <RotaProtegida permitido={permissions.podeCadastrarAlterarProdutos} redirecionarPara="/products">
              <ProdutoCadastro />
            </RotaProtegida>
          }
        />

        {/* Cadastros Auxiliares (Apenas Admin/Owner) */}
        <Route
          path="auxiliares"
          element={
            <RotaProtegida permitido={permissions.podeAcessarAuxiliares}>
              <CadastrosAuxiliares />
            </RotaProtegida>
          }
        />

        {/* Clientes */}
        <Route path="customers" element={<ClientesFiado />} />

        {/* Finanças (Gestores / Admin / Owner) */}
        <Route
          path="finances"
          element={
            <RotaProtegida permitido={permissions.podeAcessarFinancas}>
              <FinancasCaixa />
            </RotaProtegida>
          }
        />

        {/* Analytics / Relatórios */}
        <Route
          path="analytics"
          element={
            <RotaProtegida permitido={permissions.podeAcessarAnalytics}>
              <EstatisticasAnalytics />
            </RotaProtegida>
          }
        />

        {/* Gestão de Usuários (Apenas Admin/Owner) */}
        <Route
          path="users"
          element={
            <RotaProtegida permitido={permissions.podeAcessarUsuarios}>
              <UsuariosGestao />
            </RotaProtegida>
          }
        />

        {/* Assistente Rubi IA (Gestores / Admin / Owner) */}
        <Route
          path="smart-assistant"
          element={
            <RotaProtegida permitido={permissions.podeAcessarRubiIA}>
              <AssistenteRubi />
            </RotaProtegida>
          }
        />

        {/* Catálogo Online (Gestão e Personalização) */}
        <Route
          path="catalog-config"
          element={
            <RotaProtegida permitido={permissions.podeAcessarCatalogo}>
              <ConfiguracaoCatalogo />
            </RotaProtegida>
          }
        />
        <Route
          path="catalog-admin"
          element={
            <RotaProtegida permitido={permissions.podeAcessarCatalogo}>
              <ConfiguracaoCatalogo />
            </RotaProtegida>
          }
        />

        {/* Cupons de Desconto */}
        <Route
          path="coupons"
          element={
            <RotaProtegida permitido={permissions.podeAcessarCupons}>
              <CuponsGestao />
            </RotaProtegida>
          }
        />

        {/* Configurações (Apenas Admin/Owner) */}
        <Route
          path="config"
          element={
            <RotaProtegida permitido={permissions.podeAcessarConfig}>
              <ConfiguracoesLoja />
            </RotaProtegida>
          }
        />
        <Route
          path="area-hubi"
          element={
            <RotaProtegida permitido={permissions.ehSuperAdmin} redirecionarPara="/config">
              <AreaHubiCockpit />
            </RotaProtegida>
          }
        />
        <Route
          path="config/frete"
          element={
            <RotaProtegida permitido={permissions.podeAcessarConfig}>
              <ShippingSettingsScreen />
            </RotaProtegida>
          }
        />
        <Route
          path="configuracoes/frete"
          element={
            <RotaProtegida permitido={permissions.podeAcessarConfig}>
              <ShippingSettingsScreen />
            </RotaProtegida>
          }
        />
        <Route
          path="config/tipos-venda"
          element={
            <RotaProtegida permitido={permissions.podeAcessarConfig}>
              <ConfiguracoesLoja subTelaInicial="tipos-venda" />
            </RotaProtegida>
          }
        />
        <Route
          path="configuracoes/tipos-venda"
          element={
            <RotaProtegida permitido={permissions.podeAcessarConfig}>
              <ConfiguracoesLoja subTelaInicial="tipos-venda" />
            </RotaProtegida>
          }
        />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/pos" replace />} />
    </Routes>
  );
};

import { DataOperacaoProvider } from './contexts/DataOperacaoContext';
import { MenuProvider } from './contexts/MenuContext';

import { ReloadPrompt } from './components/pwa/ReloadPrompt';

export const App: React.FC = () => {
  useEffect(() => {
    void hydratePublicAppUrl();
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <DataOperacaoProvider>
          <CartProvider>
            <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <FeedbackProvider>
                <MenuProvider>
                  <ErrorBoundary origem="AppRotas">
                    <AppRotasInternas />
                  </ErrorBoundary>
                  <ReloadPrompt />
                </MenuProvider>
              </FeedbackProvider>
            </Router>
          </CartProvider>
        </DataOperacaoProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};
export default App;

