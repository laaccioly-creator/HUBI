# 🗺️ MAPA DE COMPONENTES E ARQUITETURA FRONTEND (HUBI)

> **Versão do Documento:** 2.1.0  
> **Data de Atualização:** 01/01/2027  
> **Classificação:** Guia de Referência Rápida de Componentes, Hooks, Serviços e Utilitários  
> **Objetivo:** Localização cirúrgica de arquivos em `src/`, agilizando a navegação de desenvolvedores e agentes de IA com máxima economia de contexto.

---

## 📑 ÍNDICE DE MÓDULOS
1. [PDV e Frente de Caixa (Desktop & Mobile)](#1-pdv-e-frente-de-caixa-desktop--mobile)
2. [Cockpit Executivo F1, Analytics e Metas](#2-cockpit-executivo-f1-analytics-e-metas)
3. [Gestão de Pedidos, Andamento e Recibos](#3-gestão-de-pedidos-andamento-e-recibos)
4. [Logística, Despacho e Rastreamento](#4-logística-despacho-e-rastreamento)
5. [Catálogo Online, Vitrine e Área do Cliente (PWA)](#5-catálogo-online-vitrine-e-área-do-cliente-pwa)
6. [Produtos, Estoque, Variações e Categorias](#6-produtos-estoque-variações-e-categorias)
7. [Clientes, Crediário Fiado e Usuários](#7-clientes-crediário-fiado-e-usuários)
8. [Finanças, Caixa e Turnos Operacionais](#8-finanças-caixa-e-turnos-operacionais)
9. [Assistentes Virtuais Rubi IA e Suporte Inteligente](#9-assistentes-virtuais-rubi-ia-e-suporte-inteligente)
10. [Central de Importação, Exportação e Feeds](#10-central-de-importação-exportação-e-feeds)
11. [Layout, Navegação e Componentes Globais / Modais](#11-layout-navegação-e-componentes-globais--modais)
12. [Camada de Estado (Contexts) e Hooks Customizados](#12-camada-de-estado-contexts-e-hooks-customizados)
13. [Camada de Serviços de Negócio e Infraestrutura (`src/services/`)](#13-camada-de-serviços-de-negócio-e-infraestrutura-srcservices)
14. [Utilitários, Validações e Schemas (`src/utils/` & `src/lib/validations/`)](#14-utilitários-validações-e-schemas-srcutils--srclibvalidations)
15. [Suíte de Segurança Anti-REA-Shield v2 (`packages/anti-rea-shield/`)](#15-suíte-de-segurança-anti-rea-shield-v2-packagesanti-rea-shield)
16. [Serverless Edge Functions do Supabase (`supabase/functions/`)](#16-serverless-edge-functions-do-supabase-supabasefunctions)
17. [Módulo de Agendamento de Serviços Omnichannel](#17-módulo-de-agendamento-de-serviços-omnichannel)
18. [Integração Nativa Shopee e Publicação em Massa (ML & Shopee)](#18-integração-nativa-shopee-e-publicação-em-massa-ml--shopee)
19. [Cockpit Área HUBI (Super Admin) e Onboarding de Implantação](#19-cockpit-área-hubi-super-admin-e-onboarding-de-implantação)
20. [Módulo Fiscal Inteligente (iNotaFiscal — NFC-e / NF-e)](#20-módulo-fiscal-inteligente-inotafiscal--nfc-e--nf-e)

---

## 1. PDV e Frente de Caixa (Desktop & Mobile)

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Frente de Caixa Desktop** | `src/components/PosCheckout.tsx` | Tela mestre do PDV desktop, leitor ótico/laser, atalhos de teclado (F2-F10), split de pagamento e recibo pós-venda. |
| **Frente de Caixa Mobile** | `src/components/PosCheckoutMobile.tsx` | Versão tátil para celulares e tablets com teclado numérico ágil, leitor de câmera e finalização rápida. |
| **Terminal de Venda / Balcão** | `src/components/CadastroPdv.tsx` | Atalho para venda rápida integrada na visão de retaguarda. |
| **Input de Quantidade no Carrinho** | `src/components/ui/InputQuantidadeCarrinho.tsx` | Componente de entrada numérica para digitação rápida de grandes volumes no carrinho com seleção automática no foco. |
| **Entrada de Peso Fracionado (Balança)** | `src/components/ui/ModalInputPesoFracionado.tsx` | Modal tátil de digitação rápida de quantidade por peso (Kg, Gramas ou Valor R$) com recálculo automático para itens pesáveis. |
| **Input Monetário pt-BR** | `src/components/ui/MoneyInput.tsx` | Componente de entrada numérica monetária formatada em tempo real com máscara e tratamento decimal. |
| **Carrinho de Venda Isolado** | `src/components/vendas/CarrinhoVenda.tsx` | Componente reutilizável de carrinho de compras e cálculo de subtotais. |
| **Modal de Liquidação / Pagamento** | `src/components/ModalPagamentoFechamento.tsx` | Modal com split de pagamentos (Dinheiro, Cartões, PIX, Fiado) e conferência de troco. |
| **Leitor de Código de Barras (Câmera)**| `src/components/ModalLeitorCodigoBarras.tsx` | Leitor ótico por câmera de dispositivo móvel para escaneamento instantâneo de EAN/GTIN. |
| **Recebimento de Pedido Pendente** | `src/components/ModalReceberPagamento.tsx` | *(Integrado)* Quitação financeira de pedidos pendentes unificada diretamente no fluxo de liquidação do PDV. |

---

## 2. Cockpit Executivo F1, Analytics e Metas

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Velocímetro Analógico F1 (Gauge)** | `src/components/dashboard/CockpitGaugeF1.tsx` | Gauge SVG com ponteiro dinâmico, arcos coloridos, zonas de tolerância e comparação meta vs. realizado. |
| **Drawer Analítico de Métrica F1** | `src/components/dashboard/CockpitMetricDrawer.tsx` | Drawer lateral com decomposição profunda da métrica (canais, formas de pagamento, horários de pico, DRE real e insights Jev). |
| **Desdobramento de Métrica por Loja** | `src/components/dashboard/ModalDesdobramentoMetricaLojas.tsx` | Modal intermediário acionado na visão "Todas as Lojas" para desdobrar a métrica em velocímetros individuais por filial, comparação de metas e atalho para auditoria geral ou por loja. |
| **Configuração de Metas da Loja** | `src/components/configuracoes/ConfiguracoesMetas.tsx` | Painel para parametrização de metas (faturamento, pedidos, ticket médio, lucro, despesas, inadimplência e giro/ruptura). Suporta edição fluida sem travamento de zero, seleção no foco e persistência atômica via RPC. |
| **Estatísticas e Analytics Clássico** | `src/components/EstatisticasAnalytics.tsx` | Painel de relatórios gráficos de faturamento, curvas de vendas e giro de estoque. |
| **Página Mestre Cockpit F1** | `src/pages/DashboardCockpit.tsx` | Visão executiva em tela cheia com velocímetro, cards de KPIs e atalhos analíticos. |

---

## 3. Gestão de Pedidos, Andamento e Recibos

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Central de Pedidos Desktop** | `src/components/PedidosLista.tsx` | Kanban e listagem com filtros de status, busca por cliente, edição de pedidos e drawer de detalhes. |
| **Central de Pedidos Mobile** | `src/components/PedidosListaMobile.tsx` | Painel de pedidos com cards táteis, abas de status e drawer de ações otimizado para celular. |
| **Conferência e Pesagem de Pedido (Balança)** | `src/components/pedidos/ModalConferenciaPesagemPedido.tsx` | Painel de digitação ágil de peso na balança para itens por quilo, recálculo atômico em tempo real de subtotais e frete/desconto, baixa de estoque idempotente e disparo de notificação/deep link via WhatsApp. |
| **Modal de Itens do Pedido** | `src/components/ModalItensPedido.tsx` | Visualizador rápido dos produtos, variações, quantidades e preços do pedido. |
| **Modal de Alteração de Status** | `src/components/ModalAlterarStatusPedido.tsx` | Modal para avançar ou regredir status do pedido com justificativa e persistência de histórico auditado. |
| **Definição de Envio em Pedido** | `src/components/pedidos/ModalDefinirEnvio.tsx` | Seleção de transportadora e modalidade de entrega para pedidos pendentes. |
| **Modal de Recibo do Pedido** | `src/components/pedidos/ReciboPedidoModal.tsx` | Visualização do cupom térmico (58/80mm), envio via WhatsApp e atalhos de impressão direta. |
| **Visualizador de Comprovante Pix** | `src/components/pedidos/ModalVisualizarComprovantePedido.tsx` | Modal de conferência na retaguarda para visualizar comprovantes (imagem ou PDF) enviados pelo cliente no Catálogo Online. |
| **Visualizador de Recibo Genérico** | `src/components/ModalReciboPedido.tsx` | Componente de pré-visualização e impressão de cupom fiscal/não-fiscal. |
| **Página Pública do Recibo** | `src/components/ReciboPublico.tsx` | Página web pública (`/recibo/:id`) acessível via QR Code ou link compartilhado com o cliente. |
| **Acompanhamento Público do Pedido** | `src/components/PedidoAndamentoPublico.tsx` | Tela pública de tracking (`/order-tracking/:id`) com progresso em tempo real do preparo e entrega. |
| **Página de Rastreamento de Pedido** | `src/pages/OrderTracking.tsx` | Página wrapper de roteamento público para acompanhamento em tempo real do pedido. |
| **Resumo Financeiro do Recibo** | `src/components/shipping/OrderReceiptFinancialSummary.tsx` | Bloco discriminado de subtotal, frete, desconto e valor final do pedido. |
| **Histórico de Vendas Concluídas** | `src/components/VendasHistorico.tsx` | Grid desktop de vendas finalizadas com filtros por data operacional e reimpressão de cupons. |
| **Histórico de Vendas Mobile** | `src/components/VendasHistoricoMobile.tsx` | Histórico tátil para consulta e estorno de vendas no smartphone. |

---

## 4. Logística, Despacho e Rastreamento

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Configuração de Frete e Entregas** | `src/components/shipping/ShippingSettingsScreen.tsx` | Hub de logística: Frete Próprio (fixo/km/manual), Uber Direct, Melhor Envio, Apps de Corrida e Transportadoras. |
| **Seletor de Entrega / Frete** | `src/components/shipping/ShippingFulfillmentSelector.tsx` | Seletor com abas de Retirada na Loja, Frete Grátis e cotação de transportadoras. |
| **Modal de Despacho Multimodal** | `src/components/shipping/ModalDespacharPedido.tsx` | Despacho manual em 4 modalidades: Correios (PAC/SEDEX), App de Corrida, Transportadora Privada e Motoboy Próprio. |
| **Modal de Impressão de Etiqueta** | `src/components/shipping/ModalImprimirEtiqueta.tsx` | Pré-visualização e impressão de etiqueta térmica dos Correios/Melhor Envio com código de barras Code128. |
| **Modal de Rastreio do Pedido** | `src/components/shipping/ModalRastreioPedido.tsx` | Stepper progressivo e linha do tempo de eventos SRO dos Correios ou Melhor Rastreio. |
| **Seleção de Outro Endereço** | `src/components/shipping/ModalEscolherOutroEndereco.tsx` | Modal de escolha entre múltiplos endereços cadastrados do cliente. |
| **Atualização de Endereço do Cliente** | `src/components/shipping/ModalAtualizarEnderecoCliente.tsx` | Cadastro e edição de endereços com geocodificação e validação contra duplicidade. |
| **Visualizador de Raio no Mapa** | `src/components/shipping/ModalVerNoMapaLoja.tsx` | Mapa interativo com raio de entrega da loja física e endereço do cliente. |
| **Tutorial de Integração Uber Direct** | `src/components/shipping/ModalTutorialUberDirect.tsx` | Guia passo a passo para configuração de credenciais BYOK da Uber Direct. |
| **Tutorial de Integração Melhor Envio** | `src/components/shipping/ModalTutorialMelhorEnvio.tsx` | Guia passo a passo para integração de token e geração de etiquetas do Melhor Envio. |

---

## 5. Catálogo Online, Vitrine e Área do Cliente (PWA)

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Vitrine Pública do Catálogo** | `src/components/CatalogoPublico.tsx` | E-commerce PWA (`/catalog/:slug`) com cards `aspect-[3/4]` (`object-contain`), busca, categorias em árvore, visão dedicada de produto e carrinho com termômetro de frete grátis. |
| **Área do Cliente: Login & Onboarding** | `src/components/ModalOnboardingCliente.tsx` | Modal de identificação, cadastro e autenticação por WhatsApp e senha com Web Crypto SHA-256. |
| **Área do Cliente: Histórico de Pedidos** | `src/components/ModalPedidosCliente.tsx` | Visualização dos pedidos anteriores do cliente, status em tempo real e reordenação com 1 clique. |
| **Área do Cliente: Favoritos** | `src/components/ModalFavoritosCliente.tsx` | Gerenciamento de produtos favoritados persistidos na tabela `cliente_favoritos`. |
| **Área do Cliente: Notificações** | `src/components/ModalNotificacoesCliente.tsx` | Central de avisos, promoções e atualizações de entrega da loja para o cliente. |
| **Área do Cliente: Meus Endereços** | `src/components/ModalEnderecoClienteCatalogo.tsx` | Gerenciamento de múltiplos endereços de entrega pelo próprio cliente final. |
| **Área do Cliente: Caderneta e Extrato** | `src/components/ModalCadernetaClienteCatalogo.tsx` | Visualização transparente de compras na caderneta, débitos do ciclo mensal, limite disponível e contato com a loja. |
| **Fechamento e Liquidação do Catálogo v2.0** | `src/components/catalogo/ModalPagamentoFechamentoCatalogo.tsx` | Modal mestre de pagamento do catálogo: Pix MP com Realtime, Pix Direto EMV, Caderneta de Mercadinho, Cartão/Dinheiro na entrega e quitação pós-pesagem. |
| **Escolha de Meio de Pagamento Online** | `src/components/catalogo/ModalEscolhaPagamento.tsx` | Seletor e roteador de modalidades de pagamento exclusivo do Catálogo Online. |
| **Decisão de Pagamento (Loja / Entrega)** | `src/components/catalogo/ModalDecisaoPagamentoCatalogo.tsx` | Modal do Catálogo Online para o cliente escolher entre acertar na loja, pagar na entrega (cartão/dinheiro com troco) ou seguir para pagamento online. |
| **Regras de Decisão de Pagamento** | `src/components/catalogo/regrasDecisaoPagamentoCatalogo.ts` | Motor puro que define elegibilidade de pagamento na retirada/entrega (bloqueando transportadoras/Correios e respeitando `aceita_pagamento_na_entrega`). |
| **Meus Dados e Endereços (Catálogo)** | `src/components/catalogo/ModalMeusDadosCliente.tsx` | Painel de autoatendimento para edição de dados pessoais e gestão de múltiplos endereços pelo cliente final. |
| **Busca Inteligente no Catálogo** | `src/components/ModalBuscaClienteCatalogo.tsx` | Modal de busca instantânea com filtros e sugestões semânticas. |
| **Detalhes do Produto no Catálogo** | `src/components/ModalDetalhesProdutoCatalogo.tsx` | Visão dedicada estilo e-commerce (Salvatore) com galeria vertical + principal `aspect-[3/4]`, variações separadas por eixo (botões de tamanho + miniaturas visuais de cor por `imagem_url`), preview compacto de descrição (6 linhas) com modal completo via `useRegisterOverlay` e compra direta. |
| **Dúvidas de Produto com IA** | `src/components/ModalDuvidaProdutoIA.tsx` | Esclarecimento de dúvidas técnicas sobre o item usando IA sem alucinação. |
| **Assistente Rubi no Catálogo** | `src/components/ChatRubiCatalogo.tsx` | Chat flutuante de atendimento e recomendação de produtos com tecnologia Jev / System One. |
| **Contato e Informações da Loja** | `src/components/ModalContatoClienteCatalogo.tsx` | Dados de contato, WhatsApp de suporte, mapa e horários de funcionamento da loja. |
| **Configuração do Catálogo (Desktop)** | `src/components/ConfiguracaoCatalogo.tsx` | Gestão de identidade visual, cores, banners promocionais e links da vitrine. |
| **Configuração do Catálogo (Mobile)** | `src/components/ConfiguracaoCatalogoMobile.tsx` | Versão mobile para ajustes rápidos da vitrine virtual na palma da mão. |

---

## 6. Produtos, Estoque, Variações e Categorias

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Estoque de Produtos Desktop** | `src/components/ProdutosEstoque.tsx` | Catálogo geral desktop com filtros por categoria, saldo de estoque, custo, margens e ações em lote. |
| **Gestão de Produtos Mobile** | `src/components/ProdutosMobile.tsx` | Gestão completa no celular com cards responsivos, grade cartesiana de 2 níveis de variação e seletor de foto no eixo correspondente (`imagem_url`). |
| **Cadastro e Edição de Produto** | `src/components/ProdutoCadastro.tsx` | Formulário completo com grade de até 2 eixos (matriz cartesiana), seletor de foto por opção do eixo com propagação automática em 2 níveis, preços progressivos e fotos. |
| **Seletor de Foto por Variação** | `src/components/produtos/SeletorFotoVariacao.tsx` | Seletor compacto de foto específica por variação/cor (1 clique da galeria do produto, upload para Storage ou URL manual). |
| **Alerta de Produto Duplicado** | `src/components/ModalProdutoDuplicado.tsx` | Modal preventivo exibido ao detectar produto com mesmo EAN ou nome similar no cadastro, evitando duplicidade de catálogo. |
| **Construtor Unificado de Kit / Combo** | `src/components/combos/ConstrutorKitCombo.tsx` | Montagem de kits de produtos e combos de serviços com cálculo automático de estoque virtual, custo, duração e soma de preços avulsos. |
| **Alerta de Divergência de Preço do Combo** | `src/components/combos/ModalDivergenciaPrecoCombo.tsx` | Modal comparativo preventivo exibido ao salvar Kit/Combo com preço zerado ou divergência >= 20% frente à soma dos componentes. |
| **Câmera In-App Mobile (Anti-OOM)** | `src/components/ui/ModalCameraCapturaMobile.tsx` | Modal leve de captura fotográfica via WebRTC (`getUserMedia`) com downsampling nativo, fallback sem `capture` e liberação imediata de memória para cadastro de produtos e análise IA. |
| **Detalhes Rápidos do Produto** | `src/components/ModalDetalhesProduto.tsx` | Ficha técnica com estoque de cada variação, SKU e código de barras. |
| **Entrada Rápida de Estoque** | `src/components/ModalEntradaEstoque.tsx` | Lançamento ágil de compras e ajustes com atualização do custo médio e auditoria de movimentação. |
| **Gestão de Categorias** | `src/components/ModalGerenciarCategorias.tsx` | Modal para criação, edição e ordenação de categorias da loja. |
| **Seletor de Categorias Híbrido** | `src/components/ui/SeletorCategoriasHibrido.tsx` | Seletor de categorias e subcategorias em árvore com suporte a dropdown cascata no desktop e gaveta bottom sheet no mobile. |
| **Renderizador de Descrição** | `src/components/DescricaoFormatadaProduto.tsx` | Exibição de textos com formatação enriquecida, quebras de linha e destaques em negrito. |

---

## 7. Clientes, Crediário Fiado e Usuários

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Gestão de Clientes e Fiado Desktop** | `src/components/ClientesFiado.tsx` | Painel geral de clientes, limite de crédito, saldo devedor fiado, bloqueio e extrato. |
| **Detalhes do Cliente Desktop** | `src/components/ModalDetalhesClienteDesktop.tsx` | Modal desktop completo com ficha cadastral, histórico pesquisável de pedidos ativos/vendas concluídas e atalho direto para WhatsApp. |
| **Perfil Financeiro do Cliente Mobile** | `src/components/ClientePerfilMobile.tsx` | Visão mobile do cliente com compras a prazo pendentes e histórico de pagamentos. |
| **Cadastro Rápido de Novo Cliente** | `src/components/ModalNovoCliente.tsx` | Cadastro ágil de cliente com busca de CEP via ViaCEP e limite de crédito inicial. |
| **Histórico de Compras Fiado** | `src/components/ModalHistoricoFiadoCliente.tsx` | Modal detalhado de pedidos comprados no fiado com status aberto, parcial e quitado. |
| **Amortização e Quitação de Fiado** | `src/components/ModalReceberFiado.tsx` | Baixa de débitos de fiado com split de pagamento e envio de comprovante via WhatsApp. |
| **Extrato da Caderneta de Mercadinho**| `src/components/ModalExtratoCadernetaCliente.tsx` | Painel da caderneta com limite de crédito, saldo devedor, amortização/quitação e envio de comprovante por WhatsApp. |
| **Quitação Unificada de Caderneta** | `src/components/caderneta/ModalPagamentoCadernetaUnificado.tsx` | *(Integrado)* Quitação da caderneta unificada diretamente nos modais especializados `ModalExtratoCadernetaCliente.tsx` e `ModalPagamentoFechamentoCatalogo.tsx`. |
| **Importação de Clientes em Lote** | `src/components/ModalImportarClientes.tsx` | Modal universal para upload de CSV/Excel (WhatsApp/Google), prévia com higienização e adoção em lote da Caderneta. |
| **Guia Didático de Exportação Contatos**| `src/components/ModalGuiaExportacaoWhatsApp.tsx` | Guia com 3 abas ilustradas (Google Contatos, WhatsApp Web e Planilha HUBI) com download de modelos. |
| **Gestão de Usuários e Permissões** | `src/components/UsuariosGestao.tsx` | Controle de operadores da loja com controle RBAC (Admin, Gerente, Vendedor), restrições de tela e acesso rápido ao expediente, serviços, ausências e agenda individual (`ModalAgendaColaborador`). |
| **Drawer de Usuário e Loja** | `src/components/ModalUsuarioDrawer.tsx` | Drawer lateral para perfil do operador, seleção da tela inicial padrão e alternância de filial. |

---

## 8. Finanças, Caixa e Turnos Operacionais

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Controle de Caixa e Finanças Desktop**| `src/components/FinancasCaixa.tsx` | Abertura/fechamento de caixa, sangrias, suprimentos, conferência cega e contas a pagar/receber. |
| **Controle Financeiro Mobile** | `src/components/FinancasMobile.tsx` | Versão mobile para lançamentos de despesas e conferência do turno do PDV. |
| **Banner de Data Operacional** | `src/components/BannerDataOperacao.tsx` | Alerta visual permanente indicando operação em data simulada ou retroativa. |
| **Seletor de Data Operacional** | `src/components/ModalSeletorDataOperacao.tsx` | Modal para troca controlada da data contábil ativa para auditoria ou lançamentos passados. |

---

## 9. Assistentes Virtuais Rubi IA e Suporte Inteligente

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Assistente Executiva Rubi IA** | `src/components/AssistenteRubi.tsx` | Chat principal conectado às métricas da loja, estoque estagnado, previsões e insights de vendas. |
| **Chat de Ajuda e Tutoriais IA** | `src/components/ChatAjudaIA.tsx` | Assistente contextual para tirar dúvidas operacionais sobre o sistema com passo a passo. |
| **Busca de Fotos com SerpApi** | `src/components/ModalPesquisaFotosInternet.tsx` | Busca automática de fotos em alta resolução no Google Imagens por EAN ou descrição. |
| **Onboarding da Chave SerpApi** | `src/components/ModalOnboardingSerpApi.tsx` | Modal explicativo para o lojista cadastrar sua chave BYOK da SerpApi. |
| **Alerta de Quota SerpApi** | `src/components/ModalQuotaExcedidaSerpApi.tsx` | Aviso amigável quando o limite gratuito mensal de consultas da SerpApi é atingido. |
| **Feedback Visual de IA** | `src/components/SpinnerPesquisandoIA.tsx` | Animação elegante de processamento para operações assistidas por inteligência artificial. |

---

## 10. Central de Importação, Exportação e Feeds

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Central de Importação/Exportação** | `src/components/CentralImportarExportar.tsx` | Hub consolidado para intercâmbio de dados em planilhas Excel (XLSX). |
| **Importar/Exportar Produtos** | `src/components/ImportarExportarProdutos.tsx` | Carga e download de produtos, grades de variação, preços e fotos. |
| **Importar Clientes** | `src/components/ImportarClientes.tsx` | Importação em lote de clientes com higienização de telefones, integração com o guia didático e download de modelos. |
| **Exportar Clientes** | `src/components/ExportarClientes.tsx` | Exportação da base de clientes para planilhas gerenciais. |
| **Importar Pedidos** | `src/components/ImportarPedidos.tsx` | Migração e importação de histórico de pedidos legados. |
| **Exportar Pedidos** | `src/components/ExportarPedidos.tsx` | Relatório consolidado de pedidos e itens vendidos por período. |

---

## 11. Layout, Navegação e Componentes Globais / Modais

| Nome Visual / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Layout Mestre da Aplicação** | `src/components/layout/AppLayout.tsx` | Barra de navegação superior, badges de conexão, troca de tema e atalhos rápidos. |
| **Cabeçalho Mobile Superior** | `src/components/layout/MobileHeader.tsx` | Cabeçalho responsivo para dispositivos móveis com indicador de filial, botão voltar e status. |
| **Menu Lateral Mobile** | `src/components/layout/MobileMenuDrawer.tsx` | Drawer de navegação responsivo para dispositivos móveis com suporte a gestos e histórico. |
| **Configurações Gerais da Loja** | `src/components/ConfiguracoesLoja.tsx` | Cadastro da empresa, CNPJ, dados de contato, impressoras térmicas, regras de agenda/remarcação/lembretes e preferências. |
| **Gestão de Cupons Promocionais** | `src/components/CuponsGestao.tsx` | Criação e controle de validade de cupons de desconto fixo ou percentual. |
| **Cadastros Auxiliares** | `src/components/CadastrosAuxiliares.tsx` | Cadastro de fornecedores, categorias e dados auxiliares do ERP. |
| **Configuração de Recibo** | `src/components/ModalConfigurarRecibo.tsx` | Personalização do cabeçalho, rodapé e logotipo dos cupons impressos. |
| **Confirmação de Exclusão** | `src/components/ModalConfirmacaoExclusao.tsx` | Modal com trava de segurança para deleções irreversíveis de registros. |
| **Diálogo de Alerta / Feedback** | `src/components/ModalAlertaFeedback.tsx` | Modal acessível de feedback para mensagens de sucesso, alerta ou erro operacional. |
| **Central de Feedbacks com IA** | `src/components/feedback/ModalFeedbackIA.tsx` | Modal autenticado para relato de erro, sugestão ou elogio com classificação calibrada via Jev (`AppLayout.tsx`, `AssistenteRubi.tsx` e `ChatAjudaIA.tsx`). |
| **Tutorial Chave Gemini AI** | `src/components/configuracoes/ModalComoObterGeminiApiKey.tsx` | Modal educativo ilustrado em 4 passos com links diretos e botão de colar para obtenção de API Key gratuita no Google AI Studio. |
| **Modal Nova Filial (Conglomerado)** | `src/components/lojas/ModalAdicionarLoja.tsx` | Cadastro de nova unidade/filial com degustação gratuita, formulário de endereço completo (CEP, logradouro, número, complemento, bairro, cidade, UF), autopreenchimento assíncrono via ViaCEP e foco automático. |
| **Parâmetros Globais HUBI (Admin)** | `src/components/configuracoes/CardParametrosHubiAdmin.tsx` | Painel exclusivo do Super Admin (`5585997374372@hubi.app`) para controle de dias de trial, valores base, credenciais MP e modo manutenção. |
| **Checklist de Prontidão da Loja** | `src/components/configuracoes/ModalChecklistConfiguracao.tsx` | Modal interativo guiando o lojista pelos passos pendentes de implantação conforme módulos ativados no onboarding. |
| **Recuperação de Senha via WhatsApp** | `src/components/ModalRecuperacaoSenha.tsx` | Fluxo de redefinição de senha de colaborador por código de 6 dígitos enviado via WhatsApp. |
| **Painel Carteira Pré-Paga WhatsApp** | `src/components/configuracoes/CardCarteiraWhatsapp.tsx` | Painel de gestão da Carteira Pré-Paga de WhatsApp: switch de automação, saldo em tempo real, estimativa de disparos e histórico auditável paginado. |
| **Modal Recarga Carteira WhatsApp** | `src/components/configuracoes/ModalRecargaWhatsapp.tsx` | Modal de recarga instantânea de créditos WhatsApp via Pix Mercado Pago com QR Code dinâmico e atualização automática via Supabase Realtime. |
| **Configurações de WhatsApp e IA** | `src/components/configuracoes/ConfiguracoesWhatsAppIA.tsx` | Painel de configuração de credenciais, prompts e parâmetros da Vendedora e Atendente IA. |
| **Painel de Gatilhos Granulares WhatsApp** | `src/components/configuracoes/PainelGatilhosWhatsapp.tsx` | Painel de controle individual dos 10 gatilhos de disparo automático via Meta Cloud API (incluindo vencimentos de Caderneta/Fiado). |
| **Conexão Mercado Livre** | `src/components/mercadolivre/CardConexaoMercadoLivre.tsx` | Card de integração OAuth 2.0 com Mercado Livre, status em tempo real, dados do vendedor e ações de vínculo. |
| **Modal Conectar Mercado Livre** | `src/components/mercadolivre/ModalConectarMercadoLivre.tsx` | Modal de inicialização guiada da conexão OAuth 2.0 com o Mercado Livre. |
| **Vínculo de Anúncio ML** | `src/components/mercadolivre/ModalVincularAnuncioMl.tsx` | Modal para associação de anúncios/variações do Mercado Livre aos produtos e variações nativas do HUBI. |
| **Publicação em Massa ML** | `src/components/mercadolivre/ModalPublicarMassaMl.tsx` | Modal de configuração e disparo em lote de anúncios para o Mercado Livre com IA de categoria/GTIN e margem. |
| **Progresso Publicação em Massa ML** | `src/components/mercadolivre/BarraProgressoPublicacaoMassaMl.tsx` | Barra flutuante de acompanhamento em tempo real dos lotes de publicação no Mercado Livre. |
| **Banner de Trial e Renovação Anual** | `src/components/assinatura/BannerAssinaturaTop.tsx` | Tarja superior centralizada em vermelho e branco puro com dias restantes de trial e conversão rápida colada ao valor. |
| **Tela de Bloqueio Operacional** | `src/components/assinatura/TelaBloqueioAssinatura.tsx` | Bloqueio irremovível da filial vencida, checkout Mercado Pago (12x R$ 49,90) e alternador para lojas ativas. |
| **Prompt de Atualização PWA** | `src/components/pwa/ReloadPrompt.tsx` | Toast discreto de notificação para recarregar quando uma nova versão do app estiver pronta. |
| **Prompt de Instalação Desktop** | `src/components/DesktopAppPrompt.tsx` | Convite contextual para instalação do HUBI como aplicativo nativo no computador. |
| **Contenção Global de Erros** | `src/components/common/ErrorBoundary.tsx` | Error Boundary React com fallback Dark Slate, recuperação de sessão e captura global de exceções. |

---

## 12. Camada de Estado (Contexts) e Hooks Customizados

### Contextos Globais (`src/contexts/`)
| Contexto | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **CartContext** | `src/contexts/CartContext.tsx` | Carrinho do PDV, tabelas de atacado/autoatacado, frete, rascunho em `localStorage` e recálculos. |
| **AuthContext** | `src/contexts/AuthContext.tsx` | Sessão do usuário Supabase Auth, perfil ativo, permissões RBAC e isolamento multi-tenant (`loja_id`). |
| **DataOperacaoContext** | `src/contexts/DataOperacaoContext.tsx` | Gestão da data contábil/fiscal ativa para fechamento de turnos e auditorias retroativas. |
| **FeedbackContext** | `src/contexts/FeedbackContext.tsx` | Sistema global de alertas, toasts e diálogos de confirmação padronizados em `pt-BR`. |
| **MenuContext** | `src/contexts/MenuContext.tsx` | Gerenciamento de abertura/fechamento do menu lateral e controle de navegação responsiva. |
| **ThemeContext** | `src/contexts/ThemeContext.tsx` | Alternância de temas visuais (Dark Slate e Light Mode Mobile). |

### Hooks Customizados (`src/hooks/`)
| Hook | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **useRegisterOverlay** | `src/hooks/useRegisterOverlay.ts` | Registra modais e drawers na pilha global, conectando-os à tecla ESC e ao botão voltar do celular. |
| **usePedidosRealtime** | `src/hooks/usePedidosRealtime.ts` | Assinatura WebSocket do Supabase Realtime para atualização instantânea da central de pedidos. |
| **useProdutos** | `src/hooks/useProdutos.ts` | Hook reativo para listagem, filtros rápidos e cache em memória do catálogo de produtos. |
| **usePermissions** | `src/hooks/usePermissions.ts` | Validação declarativa de permissões RBAC do operador autenticado e flag mestre `ehSuperAdmin` (`5585997374372@hubi.app`). |
| **useNetworkStatus** | `src/hooks/useNetworkStatus.ts` | Monitoramento contínuo do status online/offline da conexão com a internet. |
| **useAssinaturaStatus** | `src/hooks/useAssinaturaStatus.ts` | Avaliação dinâmica do ciclo de vida da loja (Trial via `dias_trial` global, Ativo, Alerta 7 dias, Bloqueado), valores de referência e Realtime. |
| **useGlobalNavigation** | `src/hooks/useGlobalNavigation.ts` | Hook de navegação segura para controle de telas, parâmetros de rota e histórico. |
| **useLojaProntidao** | `src/hooks/useLojaProntidao.ts` | Cálculo reativo de prontidão e checklist de implantação baseado em `loja_onboarding_setup`. |
| **useSystemBillingConfig** | `src/hooks/useSystemBillingConfig.ts` | Hook de leitura e salvamento das credenciais Mercado Pago e parâmetros comerciais globais (Super Admin). |

---

## 13. Camada de Serviços de Negócio e Infraestrutura (`src/services/`)

### Orquestradores, Logística e Hardware
| Serviço | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **shippingOrchestrator** | `src/services/shippingOrchestrator.ts` | Motor unificado de frete: comparação Frete Próprio vs. Uber vs. Melhor Envio, múltiplos endereços e subsídios. |
| **uberDirectService** | `src/services/uberDirectService.ts` | Conexão com API Uber Direct v1 para cotação e despacho de corridas ponto a ponto. |
| **melhorEnvioService** | `src/services/melhorEnvioService.ts` | Conexão com Melhor Envio para fretes com Correios/Jadlog e emissão de etiquetas. |
| **printService** | `src/services/printService.ts` | Motor térmico ESC/POS via Web Bluetooth API (58/80mm), fallback HTML e recibo digital WhatsApp. |
| **receiptPdfService** | `src/services/receiptPdfService.ts` | Geração vetorial de comprovantes e orçamentos em folhas A4 em PDF via `jspdf`. |
| **audioService** | `src/services/audioService.ts` | Feedback sonoro sintetizado nativamente pela Web Audio API para scanners e finalização de vendas. |
| **geminiTtsService** | `src/services/geminiTtsService.ts` | Motor de voz conversacional Gemini Studio Voice TTS (`gemini-3.8-flash-tts`) em pt-BR com voz Aoede e cache de áudio. |
| **overlayStackService** | `src/services/overlayStackService.ts` | Gerenciamento de pilha de overlays, interceptação do evento `popstate` e tecla ESC sem conflitos. |
| **shieldBootstrap** | `src/services/shieldBootstrap.ts` | Acoplamento e inicialização segura da suíte Anti-REA-Shield v2 em modo simulation no bootstrap do app. |

### Finanças, Vendas, Estoque e Operações
| Serviço | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **dashboardService** | `src/services/dashboardService.ts` | Motor do Cockpit F1: cálculo de faturamento, pedidos, ticket médio, DRE real, CMV, inadimplência e metas. |
| **caixaService** | `src/services/caixaService.ts` | Abertura de turno, suprimentos, sangrias, conferência cega e apuração de quebra/sobra. |
| **pricingEngine** | `src/services/pricingEngine.ts` | Aplicação automática de regras de Atacado (6+ un), Autoatacado (24+ un) e Promoções ativas. |
| **estoquePedidoService**| `src/services/estoquePedidoService.ts`| Baixa e estorno estritamente idempotentes de estoque de pedidos com log em `movimentacoes_estoque`. |
| **vendaService** | `src/services/vendaService.ts` | Transações de finalização de vendas do PDV e split de meios de pagamento. |
| **produtoService** | `src/services/produtoService.ts` | Operações centralizadas de consulta, mutação, delta de variações e exclusão condicional segura (`excluirProdutoSemVendas`) de produtos e serviços inativos sem histórico. |
| **cadernetaService** | `src/services/cadernetaService.ts` | Gestão de ledger da Caderneta de Mercadinho, cálculo de ciclo mensal de acerto, compras e amortizações. |
| **cupomService** | `src/services/cupomService.ts` | Validação de regras e aplicação de cupons de desconto no PDV e catálogo. |
| **clienteCatalogoService**| `src/services/clienteCatalogoService.ts`| Autenticação com Web Crypto SHA-256, sincronização de carrinho, favoritos e notificações do cliente. |
| **syncService** | `src/services/syncService.ts` | Sincronização em segundo plano entre o banco local IndexedDB e o Supabase. |
| **offlineDb** | `src/services/offlineDb.ts` | Armazenamento local persistente em IndexedDB para operação em contingência offline. |
| **paymentGatewayService**| `src/services/paymentGatewayService.ts`| Emissão de cobranças e QR Code PIX dinâmico (Mercado Pago / Asaas). |
| **usuarioService** | `src/services/usuarioService.ts` | CRUD e controle de operadores da loja com preferências de tela inicial. |
| **serpApiService** | `src/services/serpApiService.ts` | Integração com Edge Function para busca de imagens de produtos no Google Imagens. |
| **loggerService** | `src/services/loggerService.ts` | Singleton de observabilidade com fila assíncrona não-bloqueante, sanitizador de PII (LGPD) e cobertura expandida em **49 / 301** arquivos de `src/`. |
| **feedbackSistemaService** | `src/services/feedbackSistemaService.ts` | Detecção local, classificação de intenção via Jev e CRUD administrativo da Central de Feedbacks (`public.feedbacks_sistema`). |
| **identidadeLojaIaService** | `src/services/identidadeLojaIaService.ts` | Construtor unificado de bloco de identidade da loja (segmento, tom de voz e tipo de oferta) anexado às chamadas de IA. |
| **gdmCatalogService** | `src/services/gdmCatalogService.ts` | Governança GDM: exportação canônica e clonagem de catálogos mestre entre filiais de uma organização. |
| **mercadoLivreService** | `src/services/mercadoLivreService.ts` | Conexão OAuth com refresh preventivo de sessão, gestão de anúncios, vínculo de grades e download de etiquetas. |
| **mercadoLivrePublicacaoMassaService** | `src/services/mercadoLivrePublicacaoMassaService.ts` | Orquestração em lote de publicações no Mercado Livre com persistência relacional de progresso e erros. |
| **shopeeService** | `src/services/shopeeService.ts` | Conexão OAuth 2.0 Shopee, gestão de anúncios, vínculo de estoque e sincronização com API Shopee. |
| **shopeePublicacaoMassaService** | `src/services/shopeePublicacaoMassaService.ts` | Orquestração em lote de publicações na Shopee com persistência em `marketplace_lotes_publicacao`. |
| **imagemStorageService** | `src/services/imagemStorageService.ts` | Espelhamento de URLs externas de fotos para o Supabase Storage garantindo estabilidade em marketplaces. |
| **comprovantePedidoService** | `src/services/comprovantePedidoService.ts` | Upload de comprovantes Pix/transferência para Storage e registro seguro via RPC no catálogo online. |
| **recuperacaoSenhaService** | `src/services/recuperacaoSenhaService.ts` | Fluxo de solicitação e validação de código de 6 dígitos via WhatsApp para redefinição de senha. |
| **areaHubiService** | `src/services/areaHubiService.ts` | Camada de consumo das RPCs executivas e administrativas do Cockpit Área HUBI (Super Admin). |
| **onboardingSetupService** | `src/services/onboardingSetupService.ts` | Persistência e consulta do questionário inicial e marcos de implantação em `loja_onboarding_setup`. |
| **configuracoesPlataformaService** | `src/services/configuracoesPlataformaService.ts` | Singleton de governança com cache em memória para parâmetros de trial, valores base, tarifas da Carteira WhatsApp e Super Admin. |
| **whatsappWalletService** | `src/services/whatsappWalletService.ts` | Motor híbrido de notificações WhatsApp (Janela 24h gratuita, Disparo Tarifado Cloud API e Fallback Manual Gratuito), extrato e recarga Pix da carteira pré-paga. |
| **agendamentoService** | `src/services/agendamentoService.ts` | Motor de cálculo de slots disponíveis sem overbooking, gestão de expedientes, vínculo serviço-profissionais, remarcação atômica, templates de mensagens WhatsApp, resolução de períodos (`ModoPeriodoAgenda`, `resolverIntervaloPeriodoAgenda`) e helpers puros de atraso (`isAgendamentoAtrasado`, `compararAgendamentosPorPrioridadeCronologica`). |

### Inteligência Artificial e Família TypeSafe AI / Jev
| Serviço | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **typesafeService** | `src/services/typesafeService.ts` | Cliente das primitivas System One (Choice, Noul, Score) via Edge Function blindada. |
| **rubiRouterService** | `src/services/rubiRouterService.ts` | Roteador híbrido de IA: classifica intenções com Jev (< 250ms) e roteia para tutoriais locais ou Gemini. |
| **whatsappIaService** | `src/services/whatsappIaService.ts` | Orquestrador de atendimento inteligente e automações da IA integrada ao WhatsApp. |
| **geminiClient** | `src/services/geminiClient.ts` | Cliente HTTP e autenticação para chamadas ao modelo Google Gemini. |
| **dashboardJevService** | `src/services/dashboardJevService.ts` | Análise preditiva e diagnósticos operacionais executivos para o Cockpit F1. |
| **catalogJevService** | `src/services/catalogJevService.ts` | Busca semântica e recomendação inteligente de produtos na vitrine virtual. |
| **rubiCatalogoJevService**| `src/services/rubiCatalogoJevService.ts`| Assistente de atendimento ao cliente final no catálogo para auxílio na sacola de compras. |
| **rubiCatalogoService** | `src/services/rubiCatalogoService.ts` | Serviço de orquestração do chat flutuante do catálogo com histórico de mensagens. |
| **rubiChatService** | `src/services/rubiChatService.ts` | Orquestração do chat administrativo da Rubi IA com histórico e contexto da loja. |
| **tutoriaisHubiService** | `src/services/tutoriaisHubiService.ts` | Base de conhecimento e guias passo a passo de todas as funcionalidades do HUBI. |
| **geminiService** | `src/services/geminiService.ts` | Motor gerativo complementar integrado via Edge Function proxy `gemini-proxy` para redação e análise com proteção BYOK. |
| **addressParserJevService**| `src/services/addressParserJevService.ts`| Extração e estruturação inteligente de endereços informados em texto livre ou WhatsApp. |
| **cashAuditJevService** | `src/services/cashAuditJevService.ts` | Auditoria inteligente de fechamento de turnos e detecção de padrões de quebra/sobra. |
| **creditRiskJevService**| `src/services/creditRiskJevService.ts`| Avaliação probabilística de risco de crédito para concessão de fiado a clientes. |
| **orderGuardJevService** | `src/services/orderGuardJevService.ts` | Guardião contra anomalias em pedidos, fraudes de frete e inconsistências de valores. |
| **mercadoLivreJevService** | `src/services/mercadoLivreJevService.ts` | Classificação inteligente de categorias, inferência de GTIN e suporte preditivo na publicação em marketplaces. |
| **descricaoComercialService** | `src/services/descricaoComercialService.ts` | Geração de descrições comerciais otimizadas para produtos e anúncios via `gemini-proxy`. |

### Importação, Exportação e Feeds
| Serviço | Arquivo | Responsabilidade |
| :--- | :--- | :--- |
| **productImportExportService**| `src/services/productImportExportService.ts`| Parsing e geração de planilhas Excel (XLSX) de produtos e variações. |
| **clientImportExportService** | `src/services/clientImportExportService.ts` | Parsing de Google Contatos/WhatsApp/CSV, higienização telefônica (+55, 9º dígito, DDD da loja), inserção em chunks e Caderneta. |
| **orderImportExportService** | `src/services/orderImportExportService.ts` | Exportação de histórico de vendas e importação de pedidos legados. |
| **financeExportService** | `src/services/financeExportService.ts` | Exportação de lançamentos financeiros, despesas e fluxo de caixa em XLSX. |
| **feedExportService** | `src/services/feedExportService.ts` | Geração de catálogo XML/CSV para integração com Google Shopping e Meta Catalog. |

---

## 14. Utilitários, Validações e Schemas (`src/utils/` & `src/lib/validations/`)

| Utilitário / Validador | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **correiosValidator.ts** | `src/utils/correiosValidator.ts` | Validador sintático de SRO dos Correios com algoritmo de módulo 11 e mapeamento PAC/SEDEX. |
| **dataOperacao.ts** | `src/utils/dataOperacao.ts` | Helpers de cálculo temporal considerando a data contábil simulada vs. data do relógio. |
| **formatters.ts** | `src/utils/formatters.ts` | Formatadores puros: `formatarMoeda`, `formatarDocumento` (CPF/CNPJ), `formatarTelefone`, etc. |
| **geoUtils.ts** | `src/utils/geoUtils.ts` | Cálculos de distância euclidiana/Haversine e geocodificação de endereços. |
| **historicoPedidoUtils.ts**| `src/utils/historicoPedidoUtils.ts` | Formatação e categorização visual de logs da tabela `historico_pedidos`. |
| **shippingDisplay.ts** | `src/utils/shippingDisplay.ts` | Helpers visuais para badges de frete grátis, etiquetas de prazos e nomes de transportadoras. |
| **statusPedidoUtils.ts** | `src/utils/statusPedidoUtils.ts` | Rótulos em `pt-BR`, cores e fluxos de transição dos estados de pedidos. |
| **imageCompressor.ts** | `src/utils/imageCompressor.ts` | Compressor de fotos no cliente via `createObjectURL` e Canvas para prevenir Out-of-Memory (OOM) no mobile. |
| **gdmMercadoLivreMapper.ts** | `src/utils/gdmMercadoLivreMapper.ts` | Normalizador de atributos e variações de anúncios do Mercado Livre para modelo canônico GDM. |
| **categoriasHierarquia.ts** | `src/utils/categoriasHierarquia.ts` | Montagem de árvore de categorias/subcategorias, resolução de pais, ordenação e persistência em cache local. |
| **pixUtils.ts** | `src/utils/pixUtils.ts` | Geração client-side de payload Pix Copia e Cola (BR Code padrão EMV) com cálculo de checksum CRC-16/CCITT-FALSE. |
| **regimeCaixa.ts** | `src/utils/regimeCaixa.ts` | Resolução de data efetiva de recebimento (`data_pagamento`) para apuração financeira em Regime de Caixa Real. |
| **cadernetaCiclo.ts** | `src/utils/cadernetaCiclo.ts` | Cálculo de datas de fechamento e ciclos flexíveis (mensal, quinzenal e semanal) da Caderneta de Mercadinho. |
| **taxaDomicilioUtils.ts** | `src/utils/taxaDomicilioUtils.ts` | Cálculo de taxa de deslocamento a domicílio com suporte a abatimento ao concluir atendimento. |
| **reciboServicoHelper.ts** | `src/utils/reciboServicoHelper.ts` | Formatação e segmentação de recibos para pedidos híbridos contendo produtos e serviços agendados. |
| **produtoDuplicado.ts** | `src/utils/produtoDuplicado.ts` | Heurística de detecção preventiva de produtos duplicados por EAN ou similaridade nominal. |
| **dateTime.ts** | `src/utils/dateTime.ts` | Utilitários de manipulação, conversão e formatação segura de datas e horários locais/UTC. |
| **unidadesAferiveis.ts** | `src/utils/unidadesAferiveis.ts` | Regras, metadados, rótulos por grandeza (`peso`, `volume`, `comprimento`, `unidade`) e resolução segura das unidades aferíveis (`KG`, `G`, `L`, `ML`, `M`, `CM`). |
| **publicSelects.ts** | `src/lib/publicSelects.ts` | Projeções explícitas e estritas de colunas públicas para consultas do Catálogo Online (Zero-Trust). |
| **billingConfigSchema.ts** | `src/lib/validations/billingConfigSchema.ts` | Schema Zod para validação de credenciais do Mercado Pago e parâmetros comerciais globais da plataforma. |
| **pesagemSchema.ts** | `src/lib/validations/pesagemSchema.ts` | Validação Zod de quantidades fracionadas (até 3 decimais) e decodificação de código de barras EAN-13 de balança comercial iniciado com 2. |
| **cadernetaSchema.ts** | `src/lib/validations/cadernetaSchema.ts` | Schemas Zod de validação de crédito, dias de acerto e lançamentos contábeis da Caderneta de Mercadinho. |
| **checkoutSchema.ts** | `src/lib/validations/checkoutSchema.ts` | Schemas Zod para validação rigorosa de splits de pagamento, endereço e finalização de compras. |

---

## 15. Suíte de Segurança Anti-REA-Shield v2 (`packages/anti-rea-shield/`)

| Módulo / Elemento | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Core & Entrypoint** | `packages/anti-rea-shield/src/index.ts` | Ponto de entrada exportando inicializador de sentinela, motor de risco e manifestos chamarizes. |
| **Configuração da Suíte** | `packages/anti-rea-shield/src/core/shield.config.ts` | Configurações de modo de execução (`simulation`), sementes de ofuscação e regras de tolerância. |
| **Motor de Risco** | `packages/anti-rea-shield/src/core/risk-engine.ts` | Avaliação heurística de anomalias, injeções de script no DOM e desvios de integridade de runtime. |
| **Skill 01: Ofuscação Polimórfica** | `packages/anti-rea-shield/skills/01-polymorphic-obfuscator/` | Plugin Vite (`vite-plugin-rea-poison.ts`) e scrambler de classes CSS (`css-class-scrambler.ts`). |
| **Skill 02: Sentinela de Runtime** | `packages/anti-rea-shield/skills/02-runtime-sentinel/` | Monitoramento passivo de DOM (`dom-watermark.ts`), trava de domínio (`domain-lock.ts`) e integridade. |
| **Skill 03: Honeypot Supabase** | `packages/anti-rea-shield/skills/03-supabase-honeypot/` | Manifestos decoys inativos e armadilhas SQL RLS (`sql/02_honeypot_rls_traps.sql`). |
| **Skill 04: Migrador Zero-Trust** | `packages/anti-rea-shield/skills/04-zero-trust-migrator/` | Scanner AST de queries PostgREST e gerador de templates RPC/Edge Functions protegidas. |
| **Skill 05: Anti-Scraping Harvest**| `packages/anti-rea-shield/skills/05-anti-scraping-harvest/` | Canários de rastreamento (`canary-watermark.ts`), proteção de paginação e bloqueio OpenAPI. |
| **CLI do Anti-REA-Shield** | `packages/anti-rea-shield/bin/cli.mjs` | Utilitário de linha de comando para auditoria, inspeção e build com proteções ativas. |
| **Validador Anti-Clonagem** | `packages/anti-rea-shield/bin/test-clone.mjs` | Script de verificação de proteção contra clonagem de domínio, marcas d'água e iscas de segurança. |

---

## 16. Serverless Edge Functions do Supabase (`supabase/functions/`)

| Função Serverless | Diretório | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **gemini-proxy** | `supabase/functions/gemini-proxy/` | Proxy Zero-Trust para Google Gemini com resolução hierárquica de chaves (BYOK > Loja > Plataforma) e CORS seguro. |
| **whatsapp-outbound-dispatch** | `supabase/functions/whatsapp-outbound-dispatch/` | Disparo oficial de mensagens Meta Cloud API com checagem de janela 24h, débito na carteira e fallback manual. |
| **hubi-criar-recarga-whatsapp-mp**| `supabase/functions/hubi-criar-recarga-whatsapp-mp/`| Geração de Pix dinâmico no Mercado Pago para recarga pré-paga da carteira WhatsApp. |
| **fiscal-criar-recarga-mp** | `supabase/functions/fiscal-criar-recarga-mp/` | Geração de Pix dinâmico (com fallback Checkout Pro) no Mercado Pago para recarga pré-paga da Carteira Fiscal (`fiscal_wallet:`). |
| **fiscal-emitir-nfce** | `supabase/functions/fiscal-emitir-nfce/` | Adaptador **iNotaFiscal** (`POST /v1/nfce`) com Bearer Token, `Idempotency-Key`, `Prefer: wait=20`, tratamento `200`/`201`/`202` e débito atômico em produção. |
| **fiscal-emitir-nfe** | `supabase/functions/fiscal-emitir-nfe/` | Emissão desacoplada de NF-e (modelo 55) via adaptador **iNotaFiscal**, com `Idempotency-Key`, `Prefer: wait=20` e débito atômico somente se autorizada em produção. |
| **fiscal-baixar-documento** | `supabase/functions/fiscal-baixar-documento/` | Proxy autenticado para download seguro de DANFE (PDF) e XML da iNotaFiscal sem expor chaves no navegador. |
| **fiscal-salvar-senha-certificado** | `supabase/functions/fiscal-salvar-senha-certificado/` | Endpoint autenticado (`verify_jwt: true`) para salvar/migrar `lojas.certificado_senha_criptografada` em AES-256-GCM (`FISCAL_CERT_CRYPTO_KEY`). |
| **hubi-criar-assinatura-mp** | `supabase/functions/hubi-criar-assinatura-mp/` | Emissão de preferência Checkout Pro Mercado Pago para anuidade de 12 meses (R$ 598,80) por filial. |
| **hubi-webhook-mp** | `supabase/functions/hubi-webhook-mp/` | Receptor webhook unificado para liquidações de assinaturas anuais, recargas Pix de WhatsApp e recargas da Carteira Fiscal (`fiscal_wallet:`). |
| **ml-oauth** | `supabase/functions/ml-oauth/` | Fluxo OAuth 2.0 com Mercado Livre com assinatura anti-CSRF HMAC e callback transacional seguro. |
| **ml-estoque-sync** | `supabase/functions/ml-estoque-sync/` | Sincronização push automática de saldo de estoque local para anúncios ativos do Mercado Livre. |
| **ml-webhook** | `supabase/functions/ml-webhook/` | Ingestão resiliente e idempotente de notificações de venda (`orders_v2`) do Mercado Livre. |
| **ml-etiquetas** | `supabase/functions/ml-etiquetas/` | Proxy autenticado para download direto de etiquetas de expedição em PDF/ZPL do Mercado Livre. |
| **shopee-oauth** | `supabase/functions/shopee-oauth/` | Fluxo OAuth 2.0 com a Shopee usando assinatura HMAC-SHA256 (`_shared/shopeeClient.ts`). |
| **shopee-estoque-sync** | `supabase/functions/shopee-estoque-sync/` | Sincronização push de estoque local para anúncios vinculados na Shopee. |
| **shopee-webhook** | `supabase/functions/shopee-webhook/` | Receptor de notificações de pedidos da Shopee com ingestão atômica via `processar_pedido_shopee_atomico`. |
| **espelhar-imagem-storage** | `supabase/functions/espelhar-imagem-storage/` | Download seguro e espelhamento de imagens externas para o Supabase Storage (`_shared/imagemStorageHelper.ts`). |
| **recuperar-senha-whatsapp** | `supabase/functions/recuperar-senha-whatsapp/` | Emissão e validação de tokens de 6 dígitos via WhatsApp para redefinição de senha de colaboradores. |
| **whatsapp-lembretes-vencimento** | `supabase/functions/whatsapp-lembretes-vencimento/` | Rotina matinal (`pg_cron` 08:00 BRT) de lembretes automáticos de vencimento de Caderneta e Fiado. |
| **criar-colaborador-loja** | `supabase/functions/criar-colaborador-loja/` | Provisionamento seguro de colaboradores/operadores da loja via servidor. |
| **whatsapp-webhook** | `supabase/functions/whatsapp-webhook/` | Receptor de eventos inbound da Meta Cloud API para ativação de janela de 24h e atendimento IA receptivo. |
| **typesafe-eval** | `supabase/functions/typesafe-eval/` | Proxy blindado para avaliações e classificações calibradas com o modelo System One Jev (TypeSafe AI). |
| **buscar-fotos-serpapi** | `supabase/functions/buscar-fotos-serpapi/` | Enriquecimento de catálogo com busca de fotos de produtos via Google Imagens (BYOK e fallback de plataforma). |
| **uber-dispatch** & **webhook** | `supabase/functions/uber-dispatch/` | Cotação e despacho sob demanda ponto a ponto via Uber Direct v1 com acompanhamento de rotas. |
| **melhor-envio-despacho** & **webhook** | `supabase/functions/melhor-envio-despacho/` | Cotação multi-sedex, emissão de etiquetas e rastreamento GraphQL (`melhor-envio-webhook`). |
| **Módulos Compartilhados (`_shared` — 12)** | `supabase/functions/_shared/` | Helpers server-side: `sistemaLogs.ts` (adotado em **29/29** Edge Functions), `identidadeLojaIa.ts`, `fiscalCertCrypto.ts`, `fiscalErrorFormatter.ts`, `fiscalProviderConfig.ts`, `geminiModelSelector.ts`, `mpPlataformaConfig.ts`, `whatsappMetaConfig.ts`, `credenciaisPlataforma.ts`, `mlClient.ts`, `shopeeClient.ts` e `imagemStorageHelper.ts`. |

---

## 17. Módulo de Agendamento de Serviços Omnichannel

| Componente | Arquivo | Rota / Localização | Resumo da Responsabilidade |
| :--- | :--- | :--- | :--- |
| **AgendaServicosLoja** | `src/components/agendamento/AgendaServicosLoja.tsx` | `/agenda` | Painel visual de controle da agenda: seletor de período completo (`Hoje para frente`, `Hoje`, `Esta semana`, `Semana passada`, `Este mês`, `Mês passado` e `Período personalizado`), filtros por profissional e status/atrasados, fila prioritária de atendimentos atrasados em aberto, KPIs sincronizados com o intervalo e ações operacionais (concluir retroativo, iniciar somente no prazo, cancelar, não compareceu e remarcar). |
| **ModalDetalheAgendamentoMobile** | `src/components/agendamento/ModalDetalheAgendamentoMobile.tsx` | Agenda (`AgendaServicosLoja.tsx`) | Visão mobile em tela cheia com detalhes completos do agendamento e ações operacionais rápidas (iniciar, concluir, remarcar, WhatsApp, cancelar / não compareceu). |
| **ModalSelecionarAgendamentoPdv** | `src/components/agendamento/ModalSelecionarAgendamentoPdv.tsx` | PDV (`PosCheckout.tsx` e `PosCheckoutMobile.tsx`) | Modal obrigatório ao adicionar itens do tipo serviço agendável no caixa físico. Permite selecionar local (loja/externo), profissional, data e slot livre em tempo real. |
| **ModalExpedienteProfissional** | `src/components/agendamento/ModalExpedienteProfissional.tsx` | Usuários (`UsuariosGestao.tsx`) | Configuração semanal de grade de horários de expediente de cada funcionário (7 dias da semana, horários de entrada/saída e intervalo de almoço). |
| **ModalAgendaColaborador** | `src/components/agendamento/ModalAgendaColaborador.tsx` | Usuários (`UsuariosGestao.tsx`) | Modal de consulta rápida da agenda do profissional por data (atalhos Hoje/Amanhã/setas/calendário, expediente/bloqueios, compromissos preenchidos e horários livres reais com link para `/agenda?profissional=...`). |
| **ModalServicosProfissional** | `src/components/agendamento/ModalServicosProfissional.tsx` | Usuários (`UsuariosGestao.tsx`) | Vínculo especializado dos serviços que cada profissional está habilitado a executar, duração customizada e comissão. |
| **ModalAgendarServicoCatalogo** | `src/components/catalogo/ModalAgendarServicoCatalogo.tsx` | Catálogo (`CatalogoPublico.tsx`) | Experiência de agendamento mobile-first para o consumidor final na vitrine pública. Etapas de escolha de modalidade (loja/domicílio), profissional, carrossel de datas e grade de horários. |
| **ConfirmarAgendamentoPublico** | `src/pages/ConfirmarAgendamentoPublico.tsx` | `/confirmar-agendamento/:token` | Página pública autônoma do cliente (sem login) para confirmação, remarcação dentro da janela de antecedência e cancelamento via RPC atômica, com bloqueio de auto-gestão em horários vencidos e redirecionamento para WhatsApp da loja. |
| **ConfirmacaoAgendamentoPublico** | `src/components/agendamento/ConfirmacaoAgendamentoPublico.tsx` | `/confirmar-agendamento/:token` | Componente visual auxiliar de confirmação, remarcação e cancelamento pelo cliente final com bloqueio para horários vencidos e validação de antecedência sobre o horário marcado. |
| **ModalLembretesPendentesAgenda** | `src/components/agendamento/ModalLembretesPendentesAgenda.tsx` | Agenda (`AgendaServicosLoja.tsx`) | Fila de lembretes de atendimento do dia seguinte com opção de disparo em lote automático via WhatsApp Wallet ou disparo manual gratuito item a item via WhatsApp Web (`wa.me`). |
| **ModalGerenciarAgendaCombo** | `src/components/agendamento/ModalGerenciarAgendaCombo.tsx` | Agenda (`AgendaServicosLoja.tsx`) | Editor completo do cronograma de combos de serviço (data por etapa, horários, troca de profissional com detecção de conflitos multi-datas, soft limit de horas/dia e confirmação WhatsApp híbrida). |
| **ModalAgendaClienteCatalogo** | `src/components/catalogo/ModalAgendaClienteCatalogo.tsx` | Catálogo (`CatalogoPublico.tsx`, `ModalPedidosCliente.tsx`) | Visão "Minha Agenda" desacoplada para o cliente do Catálogo Online (próximos agendamentos, histórico, cronograma multi-dias por etapa, Google Agenda / `.ics` e link público de confirmação). |
| **PainelGatilhosWhatsapp** | `src/components/configuracoes/PainelGatilhosWhatsapp.tsx` | Configurações da Loja | Parametrização dos gatilhos de criação e lembrete de agendamento (antecedência em horas, limite de remarcações pelo cliente e antecedência mínima). |

---

## 18. Integração Nativa Shopee e Publicação em Massa (ML & Shopee)

| Componente | Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **CardConexaoShopee** | `src/components/shopee/CardConexaoShopee.tsx` | Card de status da conta Shopee conectada, controle de sincronização de estoque e acesso ao publicador em massa. |
| **ModalConectarShopee** | `src/components/shopee/ModalConectarShopee.tsx` | Fluxo guiado de autorização OAuth 2.0 com a Shopee e configuração opcional de Partner ID/Key da loja. |
| **ModalVincularAnuncioShopee** | `src/components/shopee/ModalVincularAnuncioShopee.tsx` | Associação de anúncios/modelos ativos da Shopee aos produtos e variações do estoque do HUBI. |
| **ModalPublicarMassaShopee** | `src/components/shopee/ModalPublicarMassaShopee.tsx` | Disparo em lote de produtos da loja ou categoria selecionada para a Shopee com margem configurável. |
| **BarraProgressoPublicacaoMassaShopee** | `src/components/shopee/BarraProgressoPublicacaoMassaShopee.tsx` | Indicador persistente em tempo real do andamento, sucessos e falhas de lotes publicados na Shopee. |
| **ModalConectarMercadoLivre** | `src/components/mercadolivre/ModalConectarMercadoLivre.tsx` | Modal de conexão OAuth 2.0 com o Mercado Livre e verificação de sessão. |
| **ModalPublicarMassaMl** | `src/components/mercadolivre/ModalPublicarMassaMl.tsx` | Publicação em lote no Mercado Livre com seleção de exposição (`gold_special`/`gold_pro`), categoria IA e GTIN. |
| **BarraProgressoPublicacaoMassaMl** | `src/components/mercadolivre/BarraProgressoPublicacaoMassaMl.tsx` | Indicador em tempo real do progresso de publicação em massa no Mercado Livre. |

---

## 19. Cockpit Área HUBI (Super Admin) e Onboarding de Implantação

| Componente | Arquivo | Rota / Localização | Resumo da Responsabilidade |
| :--- | :--- | :--- | :--- |
| **AreaHubiCockpit** | `src/pages/AreaHubiCockpit.tsx` | `/area-hubi` | Painel executivo exclusivo do Super Admin com KPIs globais da plataforma, funil de assinaturas e gestão de lojas. |
| **DrawerComercialAreaHubi** | `src/components/areaHubi/DrawerComercialAreaHubi.tsx` | `/area-hubi` | Gaveta de acompanhamento comercial, filtros de trials/renovações e histórico de contato com lojistas. |
| **ModalAtivarAssinaturaManual** | `src/components/areaHubi/ModalAtivarAssinaturaManual.tsx` | `/area-hubi` | Ativação manual de licença anual de uma loja com registro de observações administrativas. |
| **ModalConfigurarMetasHubi** | `src/components/areaHubi/ModalConfigurarMetasHubi.tsx` | `/area-hubi` | Parametrização das metas executivas globais da plataforma HUBI (`meta_hubi_*`). |
| **ModalEditarLojaSuperAdmin** | `src/components/areaHubi/ModalEditarLojaSuperAdmin.tsx` | `/area-hubi` | Edição administrativa de dados cadastrais e status operacional de qualquer loja da plataforma. |
| **CardFeedbacksAreaHubi** | `src/components/areaHubi/CardFeedbacksAreaHubi.tsx` | `/area-hubi` | Central administrativa de feedbacks com IA (`public.feedbacks_sistema`): filtros por prioridade/tipo/origem/status e atualização do fluxo de atendimento. |
| **ModalQuestionarioOnboarding** | `src/components/onboarding/ModalQuestionarioOnboarding.tsx` | Onboarding Inicial | Diagnóstico inicial guiado (operação individual vs. equipe e seleção de módulos de interesse). |
| **ModalPorQueUsarModulo** | `src/components/onboarding/ModalPorQueUsarModulo.tsx` | Onboarding / Configurações | Explicação contextual dos benefícios operacionais de cada módulo antes da ativação. |
| **ModalChecklistConfiguracao** | `src/components/configuracoes/ModalChecklistConfiguracao.tsx` | Header / Configurações | Checklist dinâmico de prontidão da loja conectado ao `useLojaProntidao`. |

---

## 20. Módulo Fiscal Inteligente (iNotaFiscal — NFC-e / NF-e)

### 20.1 Componentes e Modais (`src/components/fiscal/`)

| Componente / Modal | Caminho do Arquivo | Localização / Acoplamento | Resumo da Responsabilidade |
| :--- | :--- | :--- | :--- |
| **ConfiguracoesFiscal** | `src/components/fiscal/ConfiguracoesFiscal.tsx` | `ConfiguracoesLoja.tsx` (sub-aba `fiscal`) | Painel da loja para ativar `modulo_fiscal_ativo`, reutilizar dados cadastrais de `lojas`, configurar IE/regime/CSC/séries/alíquota e enviar Certificado A1 (`.pfx`/`.p12`) ao bucket privado `certificados-fiscais` (`sticky top-0` + `isDirty`). |
| **CardCarteiraFiscal** | `src/components/fiscal/CardCarteiraFiscal.tsx` | `ConfiguracoesFiscal.tsx` | Exibe saldo pré-pago (`fiscal_saldo`), estimativa de notas disponíveis e extrato paginado em tempo real de `loja_fiscal_transacoes`. |
| **ModalRecargaFiscal** | `src/components/fiscal/ModalRecargaFiscal.tsx` | `CardCarteiraFiscal.tsx` | Modal de recarga Pix via Mercado Pago (QR Code e copia e cola) com confirmação automática via Realtime. |
| **SecaoFiscalProduto** | `src/components/fiscal/SecaoFiscalProduto.tsx` | `ProdutoCadastro.tsx` e `ProdutosMobile.tsx` | Acordeão **"Dados Fiscais (NFC-e / NF-e)"** com preenchimento automático por IA (debounce 700ms apenas quando `ncm` está vazio) preservando edições manuais. |
| **SecaoFiscalCliente** | `src/components/fiscal/SecaoFiscalCliente.tsx` | `ModalNovoCliente.tsx` | Bloco recolhível **"Dados Fiscais (NF-e)"** (`inscricao_estadual` e `indicador_ie`) com sugestão automática via ViaCEP/`gemini-proxy` (debounce 600ms quando IE está vazio e intocado). |
| **BotaoEmitirNfce** | `src/components/fiscal/BotaoEmitirNfce.tsx` | `ReciboPedidoModal.tsx` (PDV/Pedidos) | Acionamento de emissão de NFC-e e impressão do DANFE; renderizado **somente** quando `loja.modulo_fiscal_ativo === true`. |
| **BotaoEmitirNfe** | `src/components/fiscal/BotaoEmitirNfe.tsx` | `ReciboPedidoModal.tsx` (PDV/Pedidos) | Acionamento de emissão de NF-e (modelo 55), validação de destinatário e impressão do DANFE. |
| **ModalConfiguracaoFiscalPendente** | `src/components/fiscal/ModalConfiguracaoFiscalPendente.tsx` | `BotaoEmitirNfce.tsx`, `BotaoEmitirNfe.tsx`, `ReciboPedidoModal.tsx` | Modal orientativo exibido quando faltam configurações fiscais obrigatórias antes da emissão da nota. |
| **CardConfigFiscalSuperAdmin** | `src/components/fiscal/CardConfigFiscalSuperAdmin.tsx` | `CardParametrosHubiAdmin.tsx` (`/config`) | Configuração exclusiva de Super Admin dos parâmetros globais (`configuracoes_plataforma`) e credenciais privadas iNotaFiscal (`plataforma_credenciais_privadas`), com controle `isDirty` e recarga via `onAuthStateChange`. |
| **CardMonitorFiscalAreaHubi** | `src/components/fiscal/CardMonitorFiscalAreaHubi.tsx` | `AreaHubiCockpit.tsx` (`/area-hubi`) | Monitor mensal de notas autorizadas frente à `franquia_notas_mensal` (barra verde/amarela/vermelha) e receita consolidada de recargas fiscais. |

### 20.2 Serviços (`src/services/fiscal/`) e Pontos de Integração

| Tipo | Caminho do Arquivo | Resumo da Responsabilidade |
| :--- | :--- | :--- |
| **Tipos Fiscais** | `src/services/fiscal/fiscalTypes.ts` | Contratos TypeScript relacionais de documentos fiscais, carteira pré-paga, transações e sugestões de IA. |
| **Serviço de Carteira** | `src/services/fiscal/fiscalWalletService.ts` | Leitura de saldo, cálculo de notas estimadas, extrato paginado e abertura de recarga Pix via `fiscal-criar-recarga-mp`. |
| **Serviço de IA Fiscal** | `src/services/fiscal/fiscalAiService.ts` | `sugerirDadosFiscaisProduto` e `sugerirDadosFiscaisCliente` via `gemini-proxy` (Zero-Trust) e ViaCEP. |
| **Impressão DANFE** | `src/services/fiscal/danfeImpressaoService.ts` | Impressão/visualização de PDF oficial ou HTML de DANFE NFC-e simplificado (58mm / 80mm). |
| **Parser de Erros Fiscais** | `src/services/fiscal/fiscalErrorParser.ts` | Extração sanitizada de erros de Edge Functions fiscais e validadores (`validarCpfCnpj`, `validarDestinatarioNfe`). |
| **Monitor Área HUBI** | `src/services/areaHubiService.ts` | Função `obterMonitorFiscalMensal` consumindo a RPC `obter_monitor_fiscal_area_hubi`. |
| **Edge Function (Emissão NFC-e)** | `supabase/functions/fiscal-emitir-nfce/index.ts` | Adaptador iNotaFiscal (`POST /v1/nfce`) com `Idempotency-Key`, `Prefer: wait=20`, tratamento `200`/`201`/`202` e débito atômico somente em `autorizada` + `producao`. |
| **Edge Function (Emissão NF-e)** | `supabase/functions/fiscal-emitir-nfe/index.ts` | Emissão desacoplada de NF-e (modelo 55) via adaptador iNotaFiscal com débito atômico somente se autorizada em produção. |
| **Edge Function (Download Seguro)** | `supabase/functions/fiscal-baixar-documento/index.ts` | Proxy autenticado para download de DANFE (PDF) e XML sem expor a chave da API no navegador. |
| **Edge Function (Senha Cert. A1)** | `supabase/functions/fiscal-salvar-senha-certificado/index.ts` | Salva/migra `lojas.certificado_senha_criptografada` em AES-256-GCM (`verify_jwt: true`). |
| **Edge Function (Recarga)** | `supabase/functions/fiscal-criar-recarga-mp/index.ts` | Criação de Pix dinâmico no Mercado Pago (com fallback Checkout Pro) para crédito na Carteira Fiscal. |
| **Config / Crypto / Erros (`_shared`)** | `supabase/functions/_shared/fiscalProviderConfig.ts`, `fiscalCertCrypto.ts`, `fiscalErrorFormatter.ts` | Resolução de provedor/token iNotaFiscal, criptografia AES-256-GCM da senha do certificado A1 e sanitização/tradução de erros fiscais para `pt-BR`. |
| **Webhook Compartilhado** | `supabase/functions/hubi-webhook-mp/index.ts` | Tratamento do prefixo `fiscal_wallet:` acionando `creditar_recarga_fiscal_atomico`. |


