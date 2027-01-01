# 📘 DOCUMENTAÇÃO TÉCNICA E ARQUITETURAL DO SISTEMA HUBI

> **Versão do Documento:** 2.1.0  
> **Data de Atualização:** 01/01/2027  
> **Classificação:** Documento Técnico de Arquitetura, Engenharia e Operações  
> **Público-alvo:** Desenvolvedores, Engenheiros de Software, Arquitetos e Agentes de IA

---

## 📑 SUMÁRIO
1. [Visão Geral do Sistema e Stack Tecnológica](#1-visão-geral-do-sistema-e-stack-tecnológica)
   - [1.1 Propósito e Objetivos do Produto](#11-propósito-e-objetivos-do-produto)
   - [1.2 Módulos Principais](#12-módulos-principais)
   - [1.3 Stack do Front-end](#13-stack-do-front-end)
   - [1.4 Stack do Back-end, BaaS e Infraestrutura](#14-stack-do-back-end-baas-e-infraestrutura)
2. [Arquitetura e Diretrizes Estabelecidas (Skills & Google Mantis)](#2-arquitetura-e-diretrizes-estabelecidas-skills--google-mantis)
   - [2.1 Prontidão e Framework de Segurança Google Mantis](#21-prontidão-e-framework-de-segurança-google-mantis)
   - [2.2 Padrões de Escrita de Código e Modularidade](#22-padrões-de-escrita-de-código-e-modularidade)
   - [2.3 Políticas Rígidas de Banco de Dados: Proibição de Metadados JSONB Genéricos](#23-políticas-rígidas-de-banco-de-dados-proibição-de-metadados-jsonb-genéricos)
   - [2.4 Padrões de Nomenclatura e Localização (pt-BR)](#24-padrões-de-nomenclatura-e-localização-pt-br)
   - [2.5 Desacoplamento Arquitetural Mandatório: PDV vs. Catálogo Online](#25-desacoplamento-arquitetural-mandatório-pdv-vs-catálogo-online)
   - [2.6 Suíte Anti-REA-Shield v2 e Blindagem Zero-Trust de IA](#26-suíte-anti-rea-shield-v2-e-blindagem-zero-trust-de-ia)
3. [Modelagem Atual do Banco de Dados (Supabase / PostgreSQL)](#3-modelagem-atual-do-banco-de-dados-supabase--postgresql)
   - [3.1 Visão Relacional Geral](#31-visão-relacional-geral)
   - [3.2 Dicionário Completo de Dados das Tabelas Críticas](#32-dicionário-completo-de-dados-das-tabelas-críticas)
   - [3.3 Triggers, Automações e Segurança no Banco (RLS)](#33-triggers-automações-e-segurança-no-banco-rls)
4. [Módulos e Fluxos Operacionais Existentes](#4-módulos-e-fluxos-operacionais-existentes)
   - [4.1 Fluxo do PDV (Frente de Caixa e Fechamento)](#41-fluxo-do-pdv-frente-de-caixa-e-fechamento)
   - [4.2 Fluxo de Edição de Pedidos Pendentes](#42-fluxo-de-edição-de-pedidos-pendentes)
   - [4.3 Fluxo do Catálogo Online Integrado (Arquitetura Desacoplada v2.0)](#43-fluxo-do-catálogo-online-integrado-arquitetura-desacoplada-v20)
   - [4.4 Sistema de Autenticação e Isolamento Multi-tenant](#44-sistema-de-autenticação-e-isolamento-multi-tenant)
   - [4.5 Fluxo de Despacho Manual e Rastreamento dos Correios (PAC e SEDEX)](#45-fluxo-de-despacho-manual-e-rastreamento-dos-correios-pac-e-sedex)
   - [4.6 Arquitetura de Despacho Manual e Rastreamento Multimodal](#46-arquitetura-de-despacho-manual-e-rastreamento-multimodal)
   - [4.7 Módulo Cockpit Executivo F1 & Gestão de Metas da Loja](#47-módulo-cockpit-executivo-f1--gestão-de-metas-da-loja)
   - [4.8 Módulo Área do Cliente e Onboarding no Catálogo Online](#48-módulo-área-do-cliente-e-onboarding-no-catálogo-online)
   - [4.9 Fluxo Idempotente de Controle e Movimentação de Estoque (Fase 3)](#49-fluxo-idempotente-de-controle-e-movimentação-de-estoque-fase-3)
   - [4.10 Central Unificada de Importação e Exportação (Planilhas XLSX e Feeds)](#410-central-unificada-de-importação-e-exportação-planilhas-xlsx-e-feeds)
   - [4.11 Módulo de Parâmetros Globais da Plataforma e Painel Super Admin](#411-módulo-de-parâmetros-globais-da-plataforma-e-painel-super-admin)
   - [4.12 Integração Nativa com Mercado Livre (OAuth 2.0, Estoque Local, Vínculo GDM e Expedição)](#412-integração-nativa-com-mercado-livre-oauth-20-estoque-local-vínculo-gdm-e-expedição)
   - [4.13 Módulo Caderneta de Mercadinho (Conta Corrente, Ciclo Mensal e Coexistência com Fiado)](#413-módulo-caderneta-de-mercadinho-conta-corrente-ciclo-mensal-e-coexistência-com-fiado)
   - [4.14 Importação de Clientes em Lote (WhatsApp, Google Contatos e CSV) com Guia Passo a Passo](#414-importação-de-clientes-em-lote-whatsapp-google-contatos-e-csv-com-guia-passo-a-passo)
   - [4.15 Módulo de Subcategorias e Hierarquia de Árvore no Catálogo e Estoque](#415-módulo-de-subcategorias-e-hierarquia-de-árvore-no-catálogo-e-estoque)
   - [4.16 Painel de Governança dos 10 Gatilhos Granulares de Disparo WhatsApp](#416-painel-de-governança-dos-10-gatilhos-granulares-de-disparo-whatsapp)
   - [4.17 Unificação de Identidade via WhatsApp e Saneamento de Duplicados](#417-unificação-de-identidade-via-whatsapp-e-saneamento-de-duplicados)
   - [4.18 Módulo de Agendamento de Serviços Omnichannel (PDV, Retaguarda e Catálogo Online PWA)](#418-módulo-de-agendamento-de-serviços-omnichannel-pdv-retaguarda-e-catálogo-online-pwa)
   - [4.19 Integração Nativa com Shopee e Publicação em Massa Unificada (ML & Shopee)](#419-integração-nativa-com-shopee-e-publicação-em-massa-unificada-ml--shopee)
   - [4.20 Cockpit Área HUBI (Super Admin)](#420-cockpit-área-hubi-super-admin)
   - [4.21 Onboarding Inteligente, Checklist de Prontidão e Governança de Módulos](#421-onboarding-inteligente-checklist-de-prontidão-e-governança-de-módulos)
   - [4.22 Regime de Caixa (`data_pagamento`), Comprovante no Catálogo e Recuperação de Senha via WhatsApp](#422-regime-de-caixa-data_pagamento-comprovante-no-catálogo-e-recuperação-de-senha-via-whatsapp)
   - [4.23 Módulo Fiscal Inteligente (iNotaFiscal — NFC-e / NF-e) e Carteira Fiscal Pré-Paga](#423-módulo-fiscal-inteligente-inotafiscal--nfc-e--nf-e-e-carteira-fiscal-pré-paga)
   - [4.24 Central de Feedbacks com IA (Erro, Sugestão e Elogio)](#424-central-de-feedbacks-com-ia-erro-sugestão-e-elogio)
   - [4.25 Pré-Reserva Atômica de 5 Minutos, Busca Aproximada de Terceiros e Fuso Unificado (Catálogo & Rubi IA)](#425-pré-reserva-atômica-de-5-minutos-busca-aproximada-de-terceiros-e-fuso-unificado-catálogo--rubi-ia)
   - [4.26 Unidades Aferíveis (KG, G, L, ML, M, CM) e Regras de Decisão de Pagamento no Catálogo](#426-unidades-aferíveis-kg-g-l-ml-m-cm-e-regras-de-decisão-de-pagamento-no-catálogo)
   - [4.27 Observabilidade Unificada (`sistema_logs` em 100% das Edge Functions e Retenção `pg_cron`)](#427-observabilidade-unificada-sistema_logs-em-100-das-edge-functions-e-retenção-pg_cron)
5. [Serviços e Utilitários Globais](#5-serviços-e-utilitários-globais)
   - [5.1 Supabase Client e Camada de Acesso a Dados](#51-supabase-client-e-camada-de-acesso-a-dados)
   - [5.2 Orquestrador e Serviços de Logística (Uber Direct, Melhor Envio e Despachos Manuais)](#52-orquestrador-e-serviços-de-logística-uber-direct-melhor-envio-e-despachos-manuais)
   - [5.3 Motor de Impressão Híbrido (ESC/POS Bluetooth, A4 PDF e Recibo Digital)](#53-motor-de-impressão-híbrido-escpos-bluetooth-a4-pdf-e-recibo-digital)
   - [5.4 Motor de Precificação Dinâmica (Pricing Engine)](#54-motor-de-precificação-dinâmica-pricing-engine)
   - [5.5 Gestão Transacional de Sessões de Caixa](#55-gestão-transacional-de-sessões-de-caixa)
   - [5.6 Componentes Globais e Formatação Centralizada](#56-componentes-globais-e-formatação-centralizada)
   - [5.7 Ciclo de Vida PWA, Persistência Resiliente e Padrão Visual Mobile](#57-ciclo-de-vida-pwa-persistência-resiliente-e-padrão-visual-mobile)
   - [5.8 Motor de Validação e Rastreamento Oficial dos Correios (`correiosValidator.ts` & `ModalRastreioPedido.tsx`)](#58-motor-de-validação-e-rastreamento-oficial-dos-correios-correiosvalidatorts--modalrastreiopedidotsx)
   - [5.9 Motor de Inteligência Calibrada System One (TypeSafe AI / Jev)](#59-motor-de-inteligência-calibrada-system-one-typesafe-ai--jev)
   - [5.10 Suíte Especializada de Micro-serviços Jev / TypeSafe AI](#510-suíte-especializada-de-micro-serviços-jev--typesafe-ai)
   - [5.11 Gerenciamento de Pilha de Overlays e Histórico Mobile (`overlayStackService.ts` & `useRegisterOverlay.ts`)](#511-gerenciamento-de-pilha-de-overlays-e-histórico-mobile-overlaystackservicets--useregisteroverlayts)
   - [5.12 Roteamento Híbrido da Rubi IA e Base de Conhecimento Local (`rubiRouterService.ts`)](#512-roteamento-híbrido-da-rubi-ia-e-base-de-conhecimento-local-rubirouterservicets)
   - [5.13 Infraestrutura de Monetização SaaS, Multi-Lojas e Mercado Pago](#513-infraestrutura-de-monetização-saas-multi-lojas-e-mercado-pago)
   - [5.14 Observabilidade Centralizada, Idempotência e Arquitetura de Dados Mestres (GDM)](#514-observabilidade-centralizada-idempotência-e-arquitetura-de-dados-mestres-gdm)
   - [5.15 Integração Nativa com Mercado Livre: Serviços Frontend e Edge Functions](#515-integração-nativa-com-mercado-livre-serviços-frontend-e-edge-functions)
   - [5.16 Gestão de Configurações da Plataforma e Assinaturas (`configuracoesPlataformaService.ts` & `useAssinaturaStatus.ts`)](#516-gestão-de-configurações-da-plataforma-e-assinaturas-configuracoesplataformaservicets--useassinaturastatusts)
   - [5.17 Motor e Ledger da Caderneta de Mercadinho (`cadernetaService.ts`)](#517-motor-e-ledger-da-caderneta-de-mercadinho-cadernetaservicets)
   - [5.18 Higienização Telefônica Brasileira e Parser Multi-Origem (`clientImportExportService.ts`)](#518-higienização-telefônica-brasileira-e-parser-multi-origem-clientimportexportservicets)
   - [5.19 Carteira Pré-Paga (Wallet) e Motor Híbrido de Notificações WhatsApp (`whatsappWalletService.ts`)](#519-carteira-pré-paga-wallet-e-motor-híbrido-de-notificações-whatsapp-whatsappwalletservicets)
   - [5.20 Fluxo Parametrizável de Pedidos com Itens por Quilo / Pesagem Posterior](#520-fluxo-parametrizável-de-pedidos-com-itens-por-quilo--pesagem-posterior)
   - [5.21 Motor de Geração Pix EMV / BR Code e Checksum CRC-16 (`pixUtils.ts`)](#521-motor-de-geração-pix-emv--br-code-e-checksum-crc-16-pixutilsts)
   - [5.22 Suíte de Segurança Client-Side Anti-REA-Shield v2 e Bootstrap em Simulação (`packages/anti-rea-shield`)](#522-suíte-de-segurança-client-side-anti-rea-shield-v2-e-bootstrap-em-simulação-packagesanti-rea-shield)
   - [5.23 Motor de Síntese de Voz Gemini Studio Voice TTS (`geminiTtsService.ts`)](#523-motor-de-síntese-de-voz-gemini-studio-voice-tts-geminittsservicets)
   - [5.24 Supabase Edge Function `gemini-proxy` (Blindagem Zero-Trust de Credenciais)](#524-supabase-edge-function-gemini-proxy-blindagem-zero-trust-de-credenciais)
   - [5.25 Motor de Agendamento e Gestão de Capacidade (`agendamentoService.ts`)](#525-motor-de-agendamento-e-gestão-de-capacidade-agendamentoservicets)
   - [5.26 Serviços de Marketplaces Unificados (Shopee, Publicação em Massa e Espelhamento de Imagens)](#526-serviços-de-marketplaces-unificados-shopee-publicação-em-massa-e-espelhamento-de-imagens)
   - [5.27 Serviços de Onboarding, Área HUBI, Comprovantes, Recuperação de Senha e Utilitários Recentes](#527-serviços-de-onboarding-área-hubi-comprovantes-recuperação-de-senha-e-utilitários-recentes)
   - [5.28 Serviços e Utilitários do Módulo Fiscal (`src/services/fiscal/`)](#528-serviços-e-utilitários-do-módulo-fiscal-srcservicesfiscal)
   - [5.29 Serviços e Helpers Recentes (Identidade IA, Feedbacks, Erros/Criptografia Fiscal, Unidades Aferíveis e Logs Edge)](#529-serviços-e-helpers-recentes-identidade-ia-feedbacks-erroscriptografia-fiscal-unidades-aferíveis-e-logs-edge)

---

## 1. VISÃO GERAL DO SISTEMA E STACK TECNOLÓGICA

### 1.1 Propósito e Objetivos do Produto
O **HUBI** é uma solução completa de Enterprise Resource Planning (ERP), Ponto de Venda (PDV) e E-commerce Omnichannel, desenhada especificamente para pequenos e médios varejistas, atacadistas e prestadores de serviços autônomos. A plataforma opera como uma aplicação web progressiva (PWA) de alta velocidade, capaz de funcionar com fluidez em desktop, tablets e smartphones, com suporte a operação híbrida (online e tolerância à desconexão offline temporária).

### 1.2 Módulos Principais
1. **PDV Multiplataforma (Frente de Caixa):**
   - Venda ágil com leitura ótica de código de barras (câmera ou scanner laser USB/Bluetooth).
   - Busca preditiva por nome, SKU, variação ou categoria.
   - Aplicação dinâmica de tabelas de preço com base no volume adicionado ao carrinho.
   - Múltiplas formas de pagamento em uma única venda (Split de pagamento: Dinheiro, PIX, Cartão Débito/Crédito, Fiado com limite de crédito).
2. **Catálogo Online Integrado (Vitrine Virtual PWA):**
   - Vitrine pública para o cliente final acessível por URL amigável (`/catalog/:slug`).
   - Cotação instantânea de frete via integrações com Uber Direct e Melhor Envio (Jadlog, Correios, etc.) ou opção de Retirada na Loja.
   - Finalização com pedido direto no WhatsApp do lojista e geração de PIX dinâmico (Mercado Pago / Asaas).
3. **Gestão de Pedidos e Andamento em Tempo Real:**
   - Kanban e tabela operacional de pedidos com atualização via Supabase Realtime.
   - Edição bidirecional completa de pedidos pendentes com recálculo automático de estoque e financeiro.
   - Rastreamento público do status do pedido para o cliente final (`/order-tracking/:id`).
4. **Catálogo de Produtos, Variações e Grade de Estoque:**
   - Controle de produtos simples, kits/combos e produtos com grade de até 2 eixos de variação (ex: Cor x Tamanho).
   - Códigos de barras e estoques individuais por variação.
   - Tabelas de preço progressivas por volume: Varejo, Atacado, Autoatacado e Preço Promocional temporário.
5. **Gestão de Clientes e Controle de Fiado (Crediário Próprio):**
   - Cadastro completo de clientes com histórico de compras e múltiplos endereços.
   - Controle de limite de crédito, saldo devedor e quitações parciais de fiado com abatimento de saldo e comprovantes digitais.
6. **Finanças, Sessões de Caixa e DRE de Lucro Real:**
   - Controle rigoroso de sessões de caixa (abertura com fundo de troco, suprimentos, sangrias, conferência cega e fechamento com apuração de quebra/sobra).
   - Contas a pagar e a receber com suporte a despesas fixas recorrentes e alerta preventivo de vencimento.
   - Apuração do Lucro Líquido Real deduzindo CMV (Custo das Mercadorias Vendidas) e taxas contratuais de maquininhas de cartão.
7. **Assistente Inteligente Rubi IA & Chat:**
   - Inteligência Artificial conversacional conectada aos dados da loja para insights analíticos, giro de estoque, identificação de produtos parados e sugestões comerciais.

### 1.3 Stack do Front-end
- **Linguagem:** TypeScript 5.7+ em modo estrito (`strict: true`).
- **Framework Principal:** React 18.3+ (Hooks, Context API, Memoização).
- **Bundler & Build Tool:** Vite 6.1+ com configurações otimizadas para PWA (`vite-plugin-pwa`).
- **Roteamento:** React Router DOM 6.29+ com controle de rotas protegidas por RBAC.
- **Estilização e Design System:** TailwindCSS 3.4+ com tema escuro nativo (*Dark Slate* com destaques em *Emerald* `#10B981`), utilitários de contraste e animações fluidas.
- **Biblioteca de Ícones:** Lucide React (0.475+).
- **Manipulação de Datas:** `date-fns` (4.1+) com localização para `pt-BR`.
- **Geração de Documentos:** `jspdf` (2.5+) para geração client-side de orçamentos e recibos A4.
- **Leitura e Exportação de Planilhas:** `xlsx` (SheetJS 0.18+) para importação/exportação de catálogo, clientes e pedidos.
- **Renderização de QR Codes & Pix:** `qrcode.react` e utilitário nativo `pixUtils.ts` para geração de BR Code (EMV) com cálculo matemático de CRC-16.
- **Áudio e Voz do Sistema:** Web Audio API nativa para sinfonias de bipe do PDV e motor de síntese de voz ultra-realista Gemini Studio Voice (`geminiTtsService.ts` com `gemini-3.8-flash-tts`).
- **Comunicação de Hardware:** Web Bluetooth API para impressão térmica direta sem drivers intermediários em impressoras ESC/POS (58mm e 80mm).
- **Hardening Client-Side:** Suíte de proteção `packages/anti-rea-shield` (ofuscação polimórfica, sentinela em runtime, armadilhas honeypot e anti-scraping em modo simulation).

### 1.4 Stack do Back-end, BaaS e Infraestrutura
- **Backend as a Service (BaaS):** Supabase Cloud / Self-Hosted.
- **Banco de Dados Relacional:** PostgreSQL 15 com extensões `uuid-ossp` e `pgcrypto`.
- **Segurança de Acesso:** Row Level Security (RLS) mandatória em todas as tabelas públicas com isolamento por `loja_id` e verificação de `auth.uid()`.
- **Sincronização em Tempo Real:** Supabase Realtime (WebSockets) nos canais de `pedidos`, `itens_pedido`, `pedido_entregas`, `caixas`, `loja_whatsapp_transacoes`, `documentos_fiscais` e `loja_fiscal_transacoes`.
- **Serverless Edge Functions:** Deno runtime no Supabase Functions para integrações protegidas que requerem chaves de API restritas e execução server-side:
  - `gemini-proxy`: Proxy Zero-Trust para chamadas ao Google Gemini com resolução hierárquica de chaves (BYOK > Loja no Banco > Plataforma `GEMINI_API_KEY`) sem exposição no bundle front-end.
  - `whatsapp-outbound-dispatch`: Orquestrador de notificações automáticas via Meta Cloud API com verificação de janela gratuita de 24h, débito atômico na carteira pré-paga e fallback manual.
  - `hubi-criar-recarga-whatsapp-mp`: Emissão de cobrança Pix dinâmica para recargas da carteira WhatsApp.
  - `fiscal-criar-recarga-mp`: Emissão de cobrança Pix dinâmica no Mercado Pago (com fallback Checkout Pro) para recargas da Carteira Fiscal pré-paga (`external_reference = "fiscal_wallet:<loja_id>:<transacao_id>"`).
  - `fiscal-emitir-nfce`: Emissão de NFC-e (modelo 65) via adaptador desacoplado **iNotaFiscal** (`POST /v1/nfce`), com `Idempotency-Key`, `Prefer: wait=20`, tratamento síncrono/assíncrono (`200`/`201`/`202`) e débito atômico na carteira fiscal apenas quando `status === 'autorizada'` em ambiente `producao`.
  - `fiscal-emitir-nfe`: Emissão desacoplada de NF-e (modelo 55) via adaptador **iNotaFiscal**, com validação de destinatário, `Idempotency-Key`, `Prefer: wait=20` e débito atômico apenas quando autorizada em produção.
  - `fiscal-baixar-documento`: Proxy autenticado para download seguro de DANFE (PDF) e XML da iNotaFiscal sem expor a chave da API no navegador.
  - `fiscal-salvar-senha-certificado`: Endpoint autenticado (`verify_jwt: true`) para salvar ou migrar `lojas.certificado_senha_criptografada` usando AES-256-GCM (`FISCAL_CERT_CRYPTO_KEY`).
  - `hubi-criar-assinatura-mp` & `hubi-webhook-mp`: Gestão de anuidade do software, checkout Mercado Pago e confirmação em tempo real (incluindo recargas `fiscal_wallet:` via `creditar_recarga_fiscal_atomico`).
  - `ml-oauth`, `ml-estoque-sync`, `ml-webhook`, `ml-etiquetas`: Conexão OAuth 2.0 com Mercado Livre, push de estoque, ingestão de pedidos e download de etiquetas.
  - `shopee-oauth`, `shopee-estoque-sync`, `shopee-webhook`: Conexão OAuth 2.0 com a Shopee (`_shared/shopeeClient.ts`), sincronização de estoque e ingestão idempotente de pedidos.
  - `espelhar-imagem-storage`: Espelhamento de imagens externas de produtos para o Supabase Storage (`_shared/imagemStorageHelper.ts`).
  - `recuperar-senha-whatsapp`: Emissão e validação de código de 6 dígitos via WhatsApp para redefinição segura de senha de colaboradores.
  - `whatsapp-lembretes-vencimento`: Disparo matinal agendado via `pg_cron` (08:00 BRT) para lembretes de vencimento de Caderneta e Fiado.
  - `criar-colaborador-loja`: Criação segura de operadores e colaboradores na loja com criptografia bcrypt.
  - `buscar-fotos-serpapi`: Busca automatizada de imagens de produtos via SerpApi com fallback global de plataforma.
  - `uber-dispatch` & `uber-webhook`: Despacho e rastreio de entregas expressas ponto a ponto.
  - `melhor-envio-despacho` & `melhor-envio-webhook`: Cotação, emissão de etiquetas e sincronização SRO / webhooks de rastreamento.
  - `whatsapp-webhook`: Receptor de eventos inbound da Meta Cloud API para ativação da janela gratuita de 24h e atendimento receptivo.
  - `typesafe-eval`: Proxy blindado para avaliações e julgamentos com o modelo **Jev (TypeSafe AI / System One)**.
  - Módulos compartilhados (`supabase/functions/_shared/` — 12 helpers): `mpPlataformaConfig.ts` (credenciais Mercado Pago), `whatsappMetaConfig.ts` (Meta Cloud API), `fiscalProviderConfig.ts` (provedor/credenciais fiscais iNotaFiscal), `fiscalCertCrypto.ts` (criptografia AES-256-GCM para senha de Certificado A1), `fiscalErrorFormatter.ts` (sanitização e mensagens amigáveis de erro fiscal), `credenciaisPlataforma.ts` (resolução centralizada de ambiente global e credenciais privadas), `identidadeLojaIa.ts` (bloco unificado de identidade/segmento/tom da loja nos prompts Gemini), `geminiModelSelector.ts`, `sistemaLogs.ts` (helper compartilhado de observabilidade em `public.sistema_logs`, adotado em **29/29 Edge Functions**), `mlClient.ts`, `shopeeClient.ts` e `imagemStorageHelper.ts`.
- **APIs e Gateways Externos:**
  - *iNotaFiscal API v1*: Emissão de documentos fiscais eletrônicos (`POST /v1/nfce`) com autenticação Bearer Token, `Idempotency-Key` e `Prefer: wait=20`.
  - *Uber Direct REST API v1*: Cotação de entrega expressa ponto a ponto e despacho de entregadores.
  - *Melhor Envio API v2*: Cotação de fretes multisedex (Correios, Jadlog, Loggi, Latam Cargo) e emissão de etiquetas.
  - *SerpApi Google Images Engine*: Enriquecimento de catálogo com busca automática de fotos de produtos via código de barras ou nome.
  - *TypeSafe AI System One (Jev)*: Avaliação preditiva, classificação calibrada de intenções, confirmações de atendimento e pontuações comportamentais sem alucinação de texto.

---

## 2. ARQUITETURA E DIRETRIZES ESTABELECIDAS (SKILLS & GOOGLE MANTIS)

### 2.1 Prontidão e Framework de Segurança Google Mantis
O repositório opera sob a governança contínua da suíte de auditoria e segurança **Google Mantis**. Qualquer alteração arquitetural, refatoração de infraestrutura ou correção de rotas deve aderir rigorosamente aos seguintes princípios:
1. **Modelagem Contínua de Ameaças (`mantis-threat-model`):**
   - Mapear claramente as fronteiras de confiança (*Trust Boundaries*). No HUBI, a fronteira mais sensível é a segregação entre o **Catálogo Público** (acesso anônimo via slug) e o **Painel Operacional do PDV/ERP** (acesso restrito por login do lojista e RLS).
   - Proteger estritamente rotas de mutação direta para que parâmetros de preço, estoque ou status de pagamento não possam ser fraudados pelo cliente final.
2. **Auditoria Estática Defensiva (`mantis-researcher` & `mantis-review`):**
   - Proibição de injeção direta de strings em consultas SQL. Uso exclusivo do query builder tipado do Supabase ou de stored procedures parametrizadas.
   - Validação exaustiva de tipos e sanitização de payloads de entrada antes de envio para persistência.
3. **Patching Seguro com Isolamento Transacional (`mantis-patch`):**
   - Alterações no banco de dados devem ser executadas em transações atômicas com migrações versionadas idempotentes (`ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`).
4. **Validação de Produção sem Armadilhas de Debug (`mantis-critic`):**
   - Não basear fluxos de negócios ou validações críticas em instruções `assert` ou logs de depuração que sejam descartados em compilações de produção.

### 2.2 Padrões de Escrita de Código e Modularidade
- **Tipagem Estrita (TypeScript):**
  - Proibição do uso arbitrário de `any`. Todas as estruturas de dados de entrada e saída devem possuir interfaces ou types declarados em `src/types.ts` ou subpastas de tipo (ex: `src/types/shipping.ts`).
  - Casts como `as any` só são tolerados em contextos transitórios de compatibilidade de bibliotecas externas e devem conter documentação explicativa.
- **Imports Estruturados:**
  - Agrupamento padronizado: (1) React e bibliotecas externas, (2) Tipos e interfaces, (3) Contextos e hooks, (4) Serviços e utilitários, (5) Componentes UI e ícones.
- **Estrutura de Pastas Coesa:**
  ```text
  src/
  ├── components/       # Componentes de interface e telas principais
  │   ├── layout/       # Componentes de casca, navegação e drawers
  │   └── shipping/     # Módulo dedicado de logística, frete e endereços
  ├── contexts/         # Context API (Auth, Cart, DataOperacao, Feedback, Theme)
  ├── hooks/            # Hooks customizados (usePermissions, useNetworkStatus)
  ├── lib/              # Singletons e clientes de infraestrutura (supabase.ts)
  ├── services/         # Camada de lógica de negócios, integrações e orquestradores
  ├── types/            # Definições de tipos TypeScript
  └── utils/            # Formatadores, cálculos matemáticos e helpers puros
  ```

### 2.3 Políticas Rígidas de Banco de Dados: Proibição de Metadados JSONB Genéricos
Historicamente, o sistema utilizava uma coluna genérica `metadados JSONB` na tabela `pedidos` para armazenar dados como entrega, rastreio, contato e dados fiscais. **Esta abordagem foi formalmente descontinuada e banida da arquitetura do HUBI.**
- **Diretriz de Modelagem Relacional Pura:**
  - Todas as entidades e atributos necessários para regras de negócio, relatórios, fechamento financeiro ou auditoria **devem obrigatoriamente possuir colunas relacionais nativas** ou tabelas filhas normalizadas.
  - *Exemplo 1 (Logística):* Em vez de salvar JSON dentro do pedido, foi criada a tabela filha `pedido_entregas` e a tabela `cliente_enderecos`.
  - *Exemplo 2 (Fechamento Financeiro):* A tabela `pedidos` possui colunas explícitas: `subtotal_produtos NUMERIC(10,2)`, `valor_desconto NUMERIC(10,2)`, `valor_frete NUMERIC(10,2)` e `valor_total NUMERIC(10,2)`.
  - *Exemplo 3 (Auditoria de Pedidos):* Foi criada a tabela relacional `historico_pedidos` para auditar alterações de status e edições com carimbo de data, operador e motivo.
- O campo `configuracoes_extras` na tabela `lojas` é a única exceção permitida, servindo estritamente para preferências cosméticas e flags de interface do usuário, nunca para integridade referencial ou fechamento contábil.

### 2.4 Padrões de Nomenclatura e Localização (pt-BR)
- Todas as tabelas, colunas, procedures, mensagens de validação, logs informativos e commits adotam o **Português do Brasil (pt-BR)**.
- Tabelas e colunas utilizam rigorosamente o padrão `snake_case` no plural para tabelas (`pedidos`, `produtos`, `formas_pagamento`) e no singular claro para colunas (`preco_venda_varejo`, `quantidade_estoque`).
- Valores monetários são formatados como `NUMERIC(12,2)` ou `NUMERIC(10,2)` e exibidos no padrão `R$ 0,00`.

### 2.5 Desacoplamento Arquitetural Mandatório: PDV vs. Catálogo Online
Em conformidade estrita com as diretrizes de governança do HUBI (`atomic-execution-protocol`):
- **Isolamento Absoluto de Domínios:** O sistema mantém separação arquitetural e de componentes 100% estrita entre a frente de caixa física do lojista (`PosCheckout.tsx`, `ModalPagamentoFechamento.tsx`) e a experiência do consumidor final no Catálogo Online PWA (`CatalogoPublico.tsx`, `ModalPagamentoFechamentoCatalogo.tsx`, `ModalEscolhaPagamento.tsx`, `ModalMeusDadosCliente.tsx`).
- **Prevenção de Efeitos Colaterais:** Nenhuma refatoração, melhoria visual ou regra de liquidação de autoatendimento na web pode compartilhar diretamente componentes de modal ou fluxos de confirmação de caixa físico, eliminando qualquer risco de quebra operacional no balcão da loja.

### 2.6 Suíte Anti-REA-Shield v2 e Blindagem Zero-Trust de IA
Para salvaguardar os ativos da aplicação contra engenharia reversa e vazamento de segredos:
- **Suíte Anti-REA-Shield v2 (`packages/anti-rea-shield`):**
  1. *Polymorphic Obfuscator:* Embaralhamento e mutação de classes CSS com hashes pseudo-aleatórios derivados de seeds criptográficas.
  2. *Runtime Sentinel:* Sentinela de integridade em memória operando em modo `simulation`, detectando alterações não-autorizadas no DOM e injeções de scripts sem penalizar a performance no mobile.
  3. *Supabase Honeypot & RLS Traps:* Tabelas e rotas armadilhas no PostgreSQL para identificação preventiva de scanners automatizados.
  4. *Zero-Trust Migrator:* Ferramental para validação estática de queries diretas e migração para RPCs e Edge Functions.
  5. *Anti-Scraping Harvest:* Marcas d'água canário e travas estruturais de paginação.
- **Blindagem Zero-Trust de IA (`gemini-proxy`):**
  - Todas as chamadas para a API oficial do Google Gemini são estritamente intermediadas pela Edge Function `gemini-proxy`.
  - O navegador do cliente jamais recebe ou processa chaves de API cruas em memória ou variáveis de ambiente de build (`VITE_*`), garantindo conformidade rigorosa com o princípio de mínimo privilégio e proteção BYOK.

---

## 3. MODELAGEM ATUAL DO BANCO DE DADOS (SUPABASE / POSTGRESQL)

### 3.1 Visão Relacional Geral
O modelo relacional do HUBI é multitenant estrito, indexado em torno da entidade central `lojas`. A grande maioria das tabelas possui chave estrangeira `loja_id` com deleção em cascata (`ON DELETE CASCADE`).

```mermaid
erDiagram
    lojas ||--o{ usuarios_loja : possui
    lojas ||--o{ produtos : cataloga
    lojas ||--o{ categorias : organiza
    categorias ||--o{ categorias : subcategorias
    categorias ||--o{ produtos : subcategoria_id
    lojas ||--o{ fornecedores : gerencia
    lojas ||--o{ clientes : atende
    lojas ||--o{ formas_pagamento : aceita
    lojas ||--o{ pedidos : transaciona
    lojas ||--o{ caixas : abre_fecha
    lojas ||--o{ sessoes_caixa : audita
    lojas ||--o{ loja_shipping_configs : configura
    lojas ||--o| loja_metas : define_metas
    lojas ||--o{ movimentacoes_estoque : audita_estoque
    lojas ||--o{ loja_whatsapp_transacoes : transaciona_wallet
    
    produtos ||--o{ variacoes_produto : grade
    produtos ||--o{ itens_combo : compoe
    produtos ||--o{ movimentacoes_estoque : registra_movimentacao
    
    clientes ||--o{ cliente_enderecos : reside
    clientes ||--o{ movimentacoes_saldo_cliente : fiado_historico
    clientes ||--o{ cliente_carrinho_itens : persiste_sacola
    clientes ||--o{ cliente_favoritos : favorita
    clientes ||--o{ cliente_notificacoes : recebe_avisos
    
    pedidos ||--o{ itens_pedido : contem
    pedidos ||--o{ pagamentos_pedido : liquida
    pedidos ||--o{ pedidos_pagamentos_previstos : planeja
    pedidos ||--o| pedido_entregas : despacha
    pedidos ||--o{ historico_pedidos : registra_log
    
    sessoes_caixa ||--o{ movimentacoes_caixa : movimenta
```

### 3.2 Dicionário Completo de Dados das Tabelas Críticas

#### 1. Tabela `lojas` (Raiz Multi-tenant)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo da empresa/loja |
| `nome_fantasia` | VARCHAR(150) | NOT NULL | Nome comercial exibido no PDV e catálogo |
| `razao_social` | VARCHAR(200) | NULL | Razão social jurídica |
| `tipo_documento` | VARCHAR(4) | CHECK in ('CPF', 'CNPJ') | Tipo de documento fiscal do estabelecimento |
| `numero_documento` | VARCHAR(20) | NULL | Número do CPF ou CNPJ |
| `telefone` | VARCHAR(20) | NULL | Telefone fixo de contato |
| `whatsapp` | VARCHAR(20) | NOT NULL | WhatsApp para onde os pedidos do catálogo são direcionados |
| `email` | VARCHAR(150) | NOT NULL | E-mail corporativo do lojista |
| `slug_catalogo` | VARCHAR(80) | UNIQUE, NOT NULL | Identificador público na URL do catálogo virtual |
| `cor_primaria` | VARCHAR(10) | DEFAULT '#10B981' | Cor de destaque da identidade visual |
| `moeda` | VARCHAR(5) | DEFAULT 'BRL' | Moeda padrão |
| `aceita_pedidos_online` | BOOLEAN | DEFAULT TRUE | Habilita recebimento de pedidos no catálogo |
| `valor_minimo_pedido` | NUMERIC(12,2) | DEFAULT 0.00 | Valor mínimo para checkout no catálogo |
| `endereco_logradouro` | VARCHAR(200) | NULL | Rua do estabelecimento |
| `endereco_numero` | VARCHAR(30) | NULL | Número |
| `endereco_complemento` | VARCHAR(100) | NULL | Complemento |
| `endereco_bairro` | VARCHAR(100) | NULL | Bairro |
| `endereco_cidade` | VARCHAR(100) | NULL | Cidade |
| `endereco_estado` | VARCHAR(2) | NULL | UF (ex: PE, SP) |
| `endereco_cep` | VARCHAR(10) | NULL | CEP da loja física |
| `organizacao_id` | UUID | NULL, FK -> organizacoes(id) ON DELETE RESTRICT | Vínculo hierárquico ao Conglomerado / Holding |
| `status_assinatura` | VARCHAR(20) | DEFAULT 'trial', CHECK ('trial', 'ativo', 'atrasado', 'bloqueado') | Ciclo de vida da assinatura individual da unidade |
| `trial_fim_em` | TIMESTAMPTZ | DEFAULT NOW() + 7 days | Término do período de degustação de 7 dias |
| `assinatura_fim_em` | TIMESTAMPTZ | NULL | Vencimento da anuidade de 12 meses da loja |
| `mp_preference_id` | TEXT | NULL | Identificador da preferência ativa de pagamento no Mercado Pago |
| `serpapi_key` | TEXT | NULL | Chave SerpApi BYOK do lojista para busca de fotos |
| `status_em_separacao` | BOOLEAN | DEFAULT FALSE | Habilita status intermediário 'em_separacao' no kanban |
| `status_em_expedicao` | BOOLEAN | DEFAULT FALSE | Habilita status intermediário 'em_expedicao' no kanban |
| `status_aguardando_envio` | BOOLEAN | DEFAULT FALSE | Habilita status intermediário 'aguardando_envio' no kanban |
| `status_enviado` | BOOLEAN | DEFAULT FALSE | Habilita status intermediário 'enviado' no kanban |
| `status_entregue` | BOOLEAN | DEFAULT FALSE | Habilita status final 'entregue' no fluxo operacional |
| `status_pronto_para_retirar` | BOOLEAN | DEFAULT FALSE | Habilita status 'pronto_para_retirar' para retiradas na loja |
| `caderneta_ativa` | BOOLEAN | DEFAULT FALSE | Feature toggle para habilitar o módulo de Caderneta de Mercadinho |
| `dia_vencimento_padrao_caderneta` | INTEGER | DEFAULT 10, CHECK (dia >= 1 AND dia <= 31) | Dia padrão de fechamento/acerto da caderneta na loja |
| `ciclo_padrao_caderneta` | TEXT | DEFAULT 'mensal' | Periodicidade padrão da caderneta ('mensal', 'quinzenal', 'semanal') |
| `dia_semana_padrao_caderneta` | INTEGER | NULL | Dia da semana padrão para acertos semanais (0 a 6) |
| `dia_vencimento_2_padrao_caderneta` | INTEGER | NULL | Segundo dia de vencimento no mês para acertos quinzenais |
| `trabalha_com_agenda` | BOOLEAN | DEFAULT FALSE | Habilita o módulo de agendamento de serviços e agenda na loja |
| `atendimento_domicilio_ativo` | BOOLEAN | DEFAULT FALSE | Habilita prestação de serviços em domicílio pela loja |
| `taxa_padrao_domicilio` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Taxa padrão de deslocamento para atendimentos a domicílio |
| `abater_taxa_domicilio_ao_fechar` | BOOLEAN | NOT NULL DEFAULT FALSE | Define se a taxa de domicílio é abatida do total ao concluir o serviço |
| `exigir_pesagem_previa_pagamento` | BOOLEAN | NOT NULL DEFAULT FALSE | Quando TRUE, pedidos no catálogo online com itens vendidos por quilo (kg) têm o pagamento bloqueado até o lojista aferir o peso real na balança |
| `whatsapp_auto_ativo` | BOOLEAN | NOT NULL DEFAULT FALSE | Habilita ou desabilita o envio automático de notificações via WhatsApp Cloud API |
| `whatsapp_ia_receptiva_ativa` | BOOLEAN | NOT NULL DEFAULT FALSE | Habilita atendimento receptivo automatizado pela IA no WhatsApp da loja |
| `wpp_auto_pedido_confirmado` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo automático ao confirmar novo pedido do catálogo |
| `wpp_auto_pesagem_concluida` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo automático ao liberar pagamento de itens pesáveis |
| `wpp_auto_status_separacao` | BOOLEAN | NOT NULL DEFAULT FALSE | Disparo automático em mudanças de status do pedido |
| `wpp_auto_pronto_retirada` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo automático quando o pedido está pronto para retirada |
| `wpp_auto_despacho_rastreio` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo automático com código e link de rastreio de envio |
| `wpp_auto_pedido_entregue` | BOOLEAN | NOT NULL DEFAULT FALSE | Disparo automático quando a entrega é concluída com sucesso |
| `wpp_auto_recibo_venda` | BOOLEAN | NOT NULL DEFAULT FALSE | Disparo automático do recibo digital de venda no PDV Balcão |
| `wpp_auto_comprovante_fiado` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo automático do comprovante de lançamento na caderneta/fiado |
| `wpp_auto_vencimento_caderneta` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo matinal automático (08:00 BRT) no dia do vencimento da Caderneta |
| `wpp_auto_vencimento_fiado` | BOOLEAN | NOT NULL DEFAULT TRUE | Disparo matinal automático (08:00 BRT) no dia do vencimento de compras Fiado |
| `desconto_padrao_atacado_percentual` | NUMERIC(5,2) | DEFAULT 0 | Percentual padrão de desconto automático para tabela Atacado |
| `tipo_minimo_padrao_atacado` | VARCHAR(30) | DEFAULT 'valor' | Critério de ativação do Atacado padrão ('valor', 'quantidade', 'sku') |
| `qtd_minima_padrao_atacado` | NUMERIC(12,3) | DEFAULT 0 | Quantidade mínima padrão no carrinho para Atacado |
| `valor_minimo_padrao_atacado` | NUMERIC(12,2) | DEFAULT 0 | Valor mínimo padrão no carrinho para Atacado |
| `qtd_minima_sku_padrao_atacado` | NUMERIC(12,3) | DEFAULT 0 | Quantidade mínima padrão por SKU para Atacado |
| `desconto_padrao_autoatacado_percentual` | NUMERIC(5,2) | DEFAULT 0 | Percentual padrão de desconto automático para tabela Autoatacado |
| `tipo_minimo_padrao_autoatacado` | VARCHAR(30) | DEFAULT 'valor' | Critério de ativação do Autoatacado padrão ('valor', 'quantidade', 'sku') |
| `qtd_minima_padrao_autoatacado` | NUMERIC(12,3) | DEFAULT 0 | Quantidade mínima padrão no carrinho para Autoatacado |
| `valor_minimo_padrao_autoatacado` | NUMERIC(12,2) | DEFAULT 0 | Valor mínimo padrão no carrinho para Autoatacado |
| `qtd_minima_sku_padrao_autoatacado` | NUMERIC(12,3) | DEFAULT 0 | Quantidade mínima padrão por SKU para Autoatacado |
| `whatsapp_saldo` | NUMERIC(12,2) | NOT NULL DEFAULT 2.00 | Saldo financeiro pré-pago da carteira de WhatsApp da loja (inicia com R$ 2,00 de degustação) |
| `whatsapp_bonus_expira_em` | TIMESTAMPTZ | DEFAULT (NOW() + INTERVAL '7 days') | Validade do bônus inicial restrita aos 7 primeiros dias de trial da loja |
| `whatsapp_alerta_saldo_baixo` | NUMERIC(10,2) | NOT NULL DEFAULT 5.00 | Limite financeiro para disparo de alerta visual de saldo acabando |
| `gemini_api_key` | TEXT | NULL | Chave de API oficial do Google Gemini (BYOK) - ponto único relacional para Vendedora IA, Rubi, Catálogo e PDV |
| `pode_trocar_loja` | BOOLEAN | NOT NULL DEFAULT TRUE | Permite ao operador alternar entre filiais vinculadas à mesma organização |
| `tipos_venda` | JSONB | DEFAULT '{"varejo":true,"atacado":true,"distribuidor":true}' | Flags de tipos de venda habilitados no PDV |
| `configuracoes_extras` | JSONB | DEFAULT '{}' | Preferências de layout, recibo e interface |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria temporal |

#### 2. Tabela `usuarios_loja` (Controle de Acesso RBAC)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do perfil na loja |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `usuario_auth_id` | UUID | NULL, FK -> auth.users(id) ON DELETE CASCADE | Vínculo com usuário autenticado Supabase (opcional para colaboradores locais via `criar_usuario_operador`) |
| `nome_completo` | VARCHAR(150) | NOT NULL | Nome do operador/vendedor |
| `email` | VARCHAR(150) | NOT NULL | E-mail de login |
| `senha_hash` | TEXT | NULL | Hash criptográfico bcrypt da senha do colaborador (`fn_garantir_bcrypt_senha_hash_usuario`) |
| `perfil` | VARCHAR(20) | CHECK in ('admin', 'gerente', 'vendedor', 'profissional') | Nível hierárquico de acesso (inclui perfil dedicado 'profissional' para prestadores de serviço) |
| `tela_inicial` | VARCHAR(50) | DEFAULT 'dashboard' | Rota/tela de pouso padrão após login do operador |
| `pode_ver_preco_custo` | BOOLEAN | DEFAULT FALSE | Permissão para visualizar custo e margens de lucro |
| `pode_exportar_relatorios` | BOOLEAN | DEFAULT FALSE | Permissão para exportar dados para planilhas |
| `pode_editar_vendas_passadas` | BOOLEAN | DEFAULT FALSE | Permissão de edição em vendas já concluídas |
| `pode_abrir_fechar_caixa` | BOOLEAN | DEFAULT FALSE | Permissão para gerenciar abertura e turno de caixa |
| `ativo` | BOOLEAN | DEFAULT TRUE | Status do usuário na loja |

#### 3. Tabela `produtos` (Catálogo Mestre e Tabelas de Preço por Volume)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do produto |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `categoria_id` | UUID | FK -> categorias(id) ON DELETE SET NULL | Categoria principal do produto |
| `subcategoria_id` | UUID | FK -> categorias(id) ON DELETE SET NULL | Subcategoria do produto na hierarquia |
| `fornecedor_id` | UUID | FK -> fornecedores(id) ON DELETE SET NULL | Fornecedor de origem |
| `nome` | VARCHAR(200) | NOT NULL | Nome comercial do produto |
| `codigo_interno` | VARCHAR(50) | NULL | Código de referência interna do lojista |
| `codigo_barras` | VARCHAR(50) | NULL | Código EAN/GTIN para leitura por leitor ótico |
| `descricao` | TEXT | NULL | Descrição detalhada do produto |
| `fotos_urls` | JSONB | DEFAULT '[]' | Lista de URLs de fotos hospedadas |
| `tipo_unidade` | VARCHAR(10) | DEFAULT 'un' | Unidade mestre (un, kg, l, m) |
| `unidade_medida` | VARCHAR(10) | NOT NULL DEFAULT 'UN' | Sigla padronizada da unidade de medida (UN, KG, G, L, ML, M, CM) |
| `permite_fracionado` | BOOLEAN | NOT NULL DEFAULT FALSE | Habilita digitação de quantidades decimais fracionadas (até 3 casas) |
| `venda_por_peso` | BOOLEAN | NOT NULL DEFAULT FALSE | Indica que o item é vendido por aferição em balança física |
| `codigo_balanca` | INTEGER | NULL | Código interno na balança comercial (padrão EAN-13 iniciando em 2) |
| `peso_bruto_kg` | NUMERIC(10,3) | DEFAULT 0.000 | Peso físico unitário do produto em kg para cubagem logística |
| `comprimento_cm` | NUMERIC(10,2) | DEFAULT 0.00 | Comprimento da embalagem para cotação de frete |
| `largura_cm` | NUMERIC(10,2) | DEFAULT 0.00 | Largura da embalagem para cotação de frete |
| `altura_cm` | NUMERIC(10,2) | DEFAULT 0.00 | Altura da embalagem para cotação de frete |
| `tipo_item` | VARCHAR(20) | CHECK in ('produto', 'servico') | Diferenciação entre produto físico e serviço |
| `taxa_deslocamento_domicilio` | NUMERIC(10,2) | NULL | Taxa específica de deslocamento para atendimento a domicílio deste serviço |
| `abater_taxa_domicilio_ao_fechar` | BOOLEAN | NULL | Sobrescrita por serviço para abatimento da taxa de domicílio ao fechar |
| `preco_custo` | NUMERIC(12,2) | DEFAULT 0.00 | Preço de custo unitário |
| `preco_venda_varejo` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Preço base unitário de varejo |
| `preco_venda_atacado` | NUMERIC(12,2) | NULL | Preço unitário no atacado |
| `tipo_minimo_atacado` | VARCHAR(30) | DEFAULT 'quantidade' | Critério mínimo do atacado ('quantidade' ou 'valor') |
| `qtd_minima_atacado` | NUMERIC(12,3) | DEFAULT 6 | Quantidade mínima para ativar preço de atacado |
| `valor_minimo_atacado` | NUMERIC(12,2) | NULL | Valor mínimo em reais para ativar preço de atacado |
| `preco_venda_autoatacado` | NUMERIC(12,2) | NULL | Preço unitário no autoatacado (caixa fechada) |
| `tipo_minimo_autoatacado` | VARCHAR(30) | DEFAULT 'quantidade' | Critério mínimo do autoatacado ('quantidade' ou 'valor') |
| `qtd_minima_autoatacado` | NUMERIC(12,3) | DEFAULT 24 | Quantidade mínima para ativar autoatacado |
| `valor_minimo_autoatacado` | NUMERIC(12,2) | NULL | Valor mínimo em reais para ativar autoatacado |
| `preco_promocional` | NUMERIC(12,2) | NULL | Preço promocional temporário |
| `promocao_ativa` | BOOLEAN | DEFAULT FALSE | Flag de ativação da promoção |
| `quantidade_estoque` | NUMERIC(12,3) | DEFAULT 0 | Saldo físico atual em estoque |
| `estoque_minimo_alerta` | NUMERIC(12,3) | DEFAULT 0 | Nível de alerta para reposição |
| `tem_variacoes` | BOOLEAN | DEFAULT FALSE | Indica se o produto possui grade de variações |
| `rotulo_variacao_1` | VARCHAR(50) | NULL | Ex: 'Tamanho', 'Voltagem', 'Sabor' |
| `rotulo_variacao_2` | VARCHAR(50) | NULL | Ex: 'Cor', 'Fragrância' |
| `eh_combo` | BOOLEAN | DEFAULT FALSE | Indica se o item é composto por produtos/serviços filhos |
| `exclusivo_combo` | BOOLEAN | NOT NULL DEFAULT FALSE | Oculta o item para venda avulsa no Catálogo Online e no PDV, servindo apenas para compor Kits/Combos |
| `modo_atendimento` | VARCHAR(20) | NOT NULL DEFAULT 'individual' | Definido automaticamente como `equipe` para combos de serviço e `individual` para serviços simples |
| `exibir_catalogo` | BOOLEAN | DEFAULT TRUE | Visibilidade no catálogo virtual |
| `destaque` | BOOLEAN | DEFAULT FALSE | Fixado no carrossel de destaques da vitrine |
| `ativo` | BOOLEAN | DEFAULT TRUE | Status geral de ativação do produto |

#### 4. Tabela `variacoes_produto` (Grade de Variações em até 2 Eixos)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID exclusivo da variação |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `produto_id` | UUID | FK -> produtos(id) ON DELETE CASCADE | Produto pai ao qual pertence |
| `valor_variacao_1` | VARCHAR(80) | NOT NULL | Ex: 'P', 'M', 'G', '110V' |
| `valor_variacao_2` | VARCHAR(80) | NULL | Ex: 'Preto', 'Vermelho', 'Morango' |
| `combinacao_nome` | VARCHAR(180) | NULL | Nome legível da combinação (ex: 'P - Preto') |
| `sku` | VARCHAR(50) | NULL | SKU próprio da variação |
| `codigo_barras` | VARCHAR(50) | NULL | Código de barras exclusivo da variação |
| `imagem_url` | TEXT | NULL | URL da foto específica desta variação (ex: foto da peça na cor correspondente) |
| `preco_custo` | NUMERIC(12,2) | NULL | Custo individual (se diferente do pai) |
| `preco_venda_varejo` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Preço de varejo da variação |
| `preco_venda_atacado` | NUMERIC(12,2) | NULL | Preço atacado da variação |
| `preco_venda_autoatacado` | NUMERIC(12,2) | NULL | Preço autoatacado da variação |
| `preco_promocional` | NUMERIC(12,2) | NULL | Preço promocional da variação |
| `quantidade_estoque` | NUMERIC(12,3) | DEFAULT 0 | Saldo físico individual desta variação |
| `estoque_minimo_alerta` | NUMERIC(12,3) | DEFAULT 0 | Alerta de estoque desta variação |
| `ativo` | BOOLEAN | DEFAULT TRUE | Ativação da variação |

#### 5. Tabela `pedidos` (Pedidos do PDV e Catálogo)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do pedido |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `numero_pedido` | BIGSERIAL | NOT NULL | Número sequencial legível para operador e cliente |
| `cliente_id` | UUID | FK -> clientes(id) ON DELETE SET NULL | Cliente associado (se identificado) |
| `vendedor_id` | UUID | FK -> usuarios_loja(id) ON DELETE SET NULL | Operador responsável pela emissão |
| `origem` | VARCHAR(20) | CHECK in ('pdv_mobile', 'pdv_desktop', 'catalogo_online', 'mercadolivre', 'shopee') | Canal gerador do pedido |
| `shopee_order_sn` | VARCHAR(80) | NULL | Identificador único idempotente do pedido na Shopee (`uq_pedidos_loja_shopee_order_sn`) |
| `tabela_preco_aplicada` | VARCHAR(20) | DEFAULT 'varejo' | Tabela de precificação adotada na venda |
| `status` | VARCHAR(50) | CHECK in ('pendente', 'confirmado', 'em_separacao', 'em_producao', 'em_expedicao', 'saiu_para_entrega', 'pronto_para_retirar', 'entregue', 'concluido', 'cancelado', 'vencido') | Estado do fluxo operacional |
| `status_pagamento` | VARCHAR(30) | DEFAULT 'aguardando_pagamento', CHECK in ('aguardando_pesagem', 'aguardando_pagamento', 'pago', 'parcialmente_pago', 'fiado', 'caderneta', 'cancelado') | Estado da quitação financeira (inclui retenção 'aguardando_pesagem' para pedidos com itens fracionados) |
| `forma_pagamento_catalogo` | VARCHAR(50) | NULL | Identificador da forma de pagamento escolhida no catálogo ou 'aguardando_pesagem' |
| `estoque_baixado` | BOOLEAN | DEFAULT FALSE | Flag de controle idempotente indicando se os itens já tiveram saída física realizada |
| `subtotal_produtos` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Soma dos produtos puros (sem taxas ou frete) |
| `subtotal` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Subtotal de compatibilidade |
| `valor_desconto` | NUMERIC(10,2) | DEFAULT 0.00 | Desconto total concedido |
| `desconto_percentual` | NUMERIC(5,2) | DEFAULT 0.00 | Percentual correspondente do desconto |
| `valor_frete` | NUMERIC(10,2) | DEFAULT 0.00 | Valor cobrado pelo transporte/entrega |
| `valor_taxa_domicilio` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Taxa de deslocamento em atendimentos externos/domicílio |
| `levar_produto_no_atendimento` | BOOLEAN | NOT NULL DEFAULT FALSE | Sinaliza pedido híbrido onde produtos acompanham o prestador até o atendimento |
| `valor_total` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Total final (Produtos - Desconto + Frete) |
| `valor_pago` | NUMERIC(12,2) | DEFAULT 0.00 | Soma dos valores já quitados |
| `saldo_devedor` | NUMERIC(12,2) | DEFAULT 0.00 | Valor pendente (em casos de fiado ou parcial) |
| `fiado_quitado` | BOOLEAN | DEFAULT FALSE | Flag de liquidação total do débito fiado |
| `data_vencimento_fiado` | DATE | NULL | Data de vencimento do saldo fiado |
| `eh_caderneta` | BOOLEAN | DEFAULT FALSE | Indica se a venda foi lançada na Caderneta de Mercadinho |
| `dia_vencimento_caderneta` | INTEGER | NULL | Dia de acerto no mês definido para o cliente |
| `ciclo_referencia_caderneta` | VARCHAR(7) | NULL | Mês de competência da fatura (ex: '2026-11') |
| `forma_entrega_id` | UUID | FK -> formas_entrega(id) ON DELETE SET NULL | Modalidade selecionada |
| `endereco_entrega` | TEXT | NULL | Endereço descritivo (fallback para entregas rápidas) |
| `troco_para` | NUMERIC(12,2) | NULL | Valor em espécie entregue pelo cliente para troco |
| `cupom_codigo` | VARCHAR(50) | NULL | Código do cupom aplicado na venda |
| `valor_desconto_cupom` | NUMERIC(12,2) | DEFAULT 0.00 | Valor do desconto provido pelo cupom |
| `cliente_nome_avulso` | VARCHAR(150) | NULL | Nome do cliente avulso (quando não cadastrado) |
| `cliente_telefone_avulso`| VARCHAR(20) | NULL | Telefone do cliente avulso |
| `cliente_documento_avulso`| VARCHAR(20) | NULL | CPF/CNPJ informado na hora da compra |
| `cliente_email_avulso` | VARCHAR(100) | NULL | E-mail do cliente avulso |
| `comprovante_pagamento_url` | TEXT | NULL | URL pública (Storage `comprovantes-pagamento`) ou Data URL do comprovante Pix enviado pelo cliente |
| `comprovante_enviado_em` | TIMESTAMPTZ | NULL | Carimbo de data/hora do envio do comprovante pelo cliente no Catálogo Online |
| `atualizado_por` | UUID | FK -> usuarios_loja(id) ON DELETE SET NULL | Último operador que editou o pedido |
| `observacoes` | TEXT | NULL | Notas internas e observações de entrega |
| `data_venda` | TIMESTAMPTZ | DEFAULT NOW() | Data contábil/operacional de emissão da venda |
| `data_pagamento` | TIMESTAMPTZ | NULL | Data/hora efetiva do recebimento/quitação (Regime de Caixa Real via triggers) |
| `motivo_cancelamento` | TEXT | NULL | Justificativa em caso de cancelamento |

#### 6. Tabela `pedido_entregas` (Módulo Dedicado de Logística e Frete)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do despacho de entrega |
| `pedido_id` | UUID | UNIQUE, NOT NULL, FK -> pedidos(id) ON DELETE CASCADE | Vínculo 1:1 com o pedido |
| `tipo_atendimento` | VARCHAR(20) | CHECK in ('retirada', 'entrega') | Modo de atendimento do pedido |
| `cliente_endereco_id` | UUID | FK -> cliente_enderecos(id) ON DELETE SET NULL | Endereço cadastrado selecionado |
| `destino_cep` | VARCHAR(9) | NULL | CEP de entrega congelado no fechamento |
| `destino_logradouro` | VARCHAR(255) | NULL | Rua de entrega congelada |
| `destino_numero` | VARCHAR(20) | NULL | Número de entrega |
| `destino_complemento` | VARCHAR(100) | NULL | Complemento |
| `destino_bairro` | VARCHAR(100) | NULL | Bairro |
| `destino_cidade` | VARCHAR(100) | NULL | Cidade |
| `destino_uf` | VARCHAR(2) | NULL | Estado (UF) |
| `destino_latitude` / `destino_longitude` | NUMERIC | NULL | Coordenadas para geolocalização e rotas |
| `provedor` | VARCHAR(30) | NULL | Provedor logístico responsável ('uber', 'melhor_envio', 'correios', 'frete_proprio', 'retirada_loja') |
| `cotacao_id` | TEXT | NULL | Identificador do token de cotação da transportadora (ex: dqt_ da Uber Direct) |
| `transportadora_nome` | VARCHAR(100) | NULL | Ex: 'Uber Direct', 'Correios', 'Jadlog' |
| `servico_codigo` | VARCHAR(100) | NULL | Código da rota/serviço no provedor |
| `servico_correios` | VARCHAR(20) | NULL | Subserviço dos Correios ('PAC' ou 'SEDEX') |
| `tipo_operacao` | VARCHAR(30) | NULL | Modalidade operacional ('correios', 'uber', 'melhor_envio') |
| `valor_frete` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Valor exato cobrado do cliente |
| `prazo_estimado_texto` | VARCHAR(100) | NULL | Ex: '30 a 60 min', '1 a 3 dias úteis' |
| `codigo_rastreio` | VARCHAR(100) | NULL | Código oficial de rastreamento (SRO 13 caracteres) |
| `link_rastreio` | TEXT | NULL | URL direta para acompanhamento no portal oficial |
| `status_envio` | VARCHAR(50) | NOT NULL DEFAULT 'pendente' | Estado do frete ('pendente', 'despachado', 'em_transito', 'saiu_para_entrega', 'entregue', 'cancelado') |
| `despachado_em` | TIMESTAMPTZ | NULL | Carimbo de data/hora do despacho ou postagem |
| `despachado_por` | UUID | FK -> usuarios_loja(id) ON DELETE SET NULL | Operador que realizou o despacho |

#### 7. Tabela `itens_pedido` (Linhas do Pedido com Snapshot Imutável)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do item |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `pedido_id` | UUID | FK -> pedidos(id) ON DELETE CASCADE | Pedido ao qual o item pertence |
| `produto_id` | UUID | FK -> produtos(id) ON DELETE RESTRICT | Produto de referência |
| `variacao_id` | UUID | FK -> variacoes_produto(id) ON DELETE SET NULL | Variação específica (se houver) |
| `tabela_preco_utilizada` | VARCHAR(20) | DEFAULT 'varejo' | Tabela utilizada no momento da venda |
| `nome_produto` | VARCHAR(200) | NOT NULL | Nome imutável congelado na hora da venda |
| `rotulo_variacao` | VARCHAR(150) | NULL | Rótulo congelado (ex: 'Vermelho / G') |
| `preco_custo_unitario` | NUMERIC(12,2) | DEFAULT 0.00 | Custo do item no momento da venda |
| `preco_venda_unitario` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Preço praticado por unidade |
| `quantidade` | NUMERIC(12,3) | NOT NULL DEFAULT 1 | Quantidade ou peso real final de itens adquiridos (3 casas decimais) |
| `quantidade_solicitada` | NUMERIC(12,3) | NULL | Quantidade/peso originalmente solicitado pelo cliente antes da pesagem balança |
| `tipo_unidade` | VARCHAR(10) | NULL | Tipo de unidade do produto (ex: 'kg', 'un', 'l', 'm'), herdado do cadastro mestre |
| `unidade_medida` | VARCHAR(10) | NOT NULL DEFAULT 'UN' | Unidade de medida gravada no snapshot (ex: 'KG', 'UN') |
| `peso_solicitado_kg` | NUMERIC(12,3) | NULL | Peso estimado em quilos solicitado na compra |
| `peso_real_kg` | NUMERIC(12,3) | NULL | Peso real aferido na balança física pela equipe da loja |
| `subtotal` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | `preco_venda_unitario * quantidade` |
| `observacoes` | VARCHAR(255) | NULL | Observação individual do item |

#### 8. Tabela `historico_pedidos` (Trilha de Auditoria Relacional)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do evento |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `pedido_id` | UUID | FK -> pedidos(id) ON DELETE CASCADE | Pedido auditado |
| `usuario_id` | UUID | FK -> usuarios_loja(id) ON DELETE SET NULL | Usuário que executou a ação |
| `tipo_evento` | VARCHAR(50) | NOT NULL | 'status_alterado', 'pedido_editado', 'criacao', 'pagamento_recebido', 'cancelado' |
| `status_anterior` | VARCHAR(50) | NULL | Status em que o pedido estava |
| `status_novo` | VARCHAR(50) | NULL | Novo status atribuído |
| `motivo` | TEXT | NULL | Justificativa ou motivo registrado pelo operador/sistema |
| `descricao` | TEXT | NULL | Descrição detalhada da ação em linguagem natural |
| `criado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbo de data/hora do evento |

#### 9. Tabela `sessoes_caixa` (Controle de Turnos e Terminais de Caixa)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID da sessão |
| `loja_id` | UUID | FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `terminal_id` | VARCHAR(50) | DEFAULT 'PDV-01' | Identificador do terminal físico/máquina |
| `aberto_por_usuario_id` | UUID | FK -> usuarios_loja(id) ON DELETE RESTRICT | Usuário que abriu o caixa |
| `fechado_por_usuario_id`| UUID | FK -> usuarios_loja(id) ON DELETE RESTRICT | Usuário que fechou e declarou valores |
| `aberto_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Momento da abertura |
| `fechado_em` | TIMESTAMPTZ | NULL | Momento do fechamento |
| `fundo_inicial` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Saldo em espécie do fundo de troco inicial |
| `status` | VARCHAR(20) | CHECK in ('ABERTO', 'FECHADO') | Estado da sessão |
| `total_entradas_sistema` | NUMERIC(12,2) | DEFAULT 0.00 | Entradas apuradas pelo sistema |
| `total_saidas_sistema` | NUMERIC(12,2) | DEFAULT 0.00 | Saídas e sangrias do sistema |
| `saldo_esperado_dinheiro`| NUMERIC(12,2) | DEFAULT 0.00 | Saldo calculado em dinheiro |
| `saldo_declarado_dinheiro`| NUMERIC(12,2)| NULL | Valor contado fisicamente na gaveta |
| `diferenca_dinheiro` | NUMERIC(12,2) | NULL | Quebra ou sobra de caixa (`declarado - esperado`) |

#### 10. Tabela `loja_shipping_configs` (Configurações de Logística, Frete Grátis e Retirada)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do registro de configurações logísticas |
| `loja_id` | UUID | UNIQUE, NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo 1:1 com a loja |
| `uber_ativo` | BOOLEAN | DEFAULT FALSE | Ativação do módulo de cotação Uber Direct |
| `uber_client_id` | TEXT | NULL | Client ID do app da Uber Direct (BYOK) |
| `uber_client_secret` | TEXT | NULL | Client Secret da Uber Direct |
| `uber_customer_id` | TEXT | NULL | Customer ID da conta Uber Direct |
| `melhor_envio_ativo` | BOOLEAN | DEFAULT FALSE | Ativação do módulo de cotação Melhor Envio |
| `melhor_envio_token` | TEXT | NULL | Token Bearer de acesso da API do Melhor Envio |
| `melhor_envio_sandbox` | BOOLEAN | DEFAULT FALSE | Flag de ambiente sandbox/testes do Melhor Envio |
| `retirada_balcao_ativa` | BOOLEAN | DEFAULT TRUE | Habilita opção de retirada presencial no balcão da loja |
| `retirada_loja_ativa` | BOOLEAN | DEFAULT TRUE | Flag relacional equivalente para controle de retirada |
| `permite_retirada_loja` | BOOLEAN | DEFAULT TRUE | Coluna de compatibilidade operacional |
| `frete_gratis_ativo` | BOOLEAN | DEFAULT FALSE | Ativa benefício de frete grátis por valor mínimo |
| `frete_gratis_valor_minimo`| NUMERIC(12,2)| DEFAULT 0.00 | Valor mínimo do subtotal de compras para gratuidade |
| `frete_proprio_ativo` | BOOLEAN | NOT NULL DEFAULT FALSE | Habilita modalidade de entrega própria da loja |
| `frete_proprio_nome` | VARCHAR(100) | NOT NULL DEFAULT 'Entrega Própria da Loja' | Nome comercial exibido no checkout do catálogo |
| `frete_proprio_tipo_cobranca` | VARCHAR(20) | NOT NULL DEFAULT 'fixo' | Tipo de precificação da entrega própria ('fixo', 'por_km', 'faixa_cep') |
| `frete_proprio_valor_padrao` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Taxa padrão aplicada na entrega própria |
| `frete_proprio_prazo_estimado` | VARCHAR(80) | NOT NULL DEFAULT 'Entrega hoje (30 a 60 min)' | Prazo estimado exibido ao cliente no seletor |
| `frete_proprio_raio_maximo_km` | NUMERIC(10,2) | NULL | Raio máximo de cobertura em km para entrega própria da loja |
| `origem_cep` | VARCHAR(9) | NOT NULL | CEP da loja física de onde saem os despachos |
| `origem_logradouro` | VARCHAR(255) | NULL | Rua de coleta para transportadoras |
| `origem_numero` | VARCHAR(20) | NULL | Número |
| `origem_complemento` | VARCHAR(100) | NULL | Complemento |
| `origem_bairro` | VARCHAR(100) | NULL | Bairro |
| `origem_cidade` | VARCHAR(100) | NULL | Cidade |
| `origem_uf` | VARCHAR(2) | NULL | Estado (UF) |
| `origem_latitude` | NUMERIC | NULL | Latitude de origem para cálculo de rotas |
| `origem_longitude` | NUMERIC | NULL | Longitude de origem para cálculo de rotas |
| `dias_preparacao` | INTEGER | DEFAULT 0 | Dias extras adicionados ao prazo da transportadora |
| `taxa_adicional_frete`| NUMERIC(10,2) | DEFAULT 0.00 | Sobretaxa ou margem adicionada ao valor cotado |

#### 11. Tabela `cliente_enderecos` (Múltiplos Endereços do Cliente e Geolocalização)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo do endereço |
| `cliente_id` | UUID | NOT NULL, FK -> clientes(id) ON DELETE CASCADE | Cliente proprietário do endereço |
| `identificador` | VARCHAR(50) | DEFAULT 'Outro' | Rótulo amigável (ex: 'Principal', 'Casa', 'Trabalho') |
| `cep` | VARCHAR(9) | NOT NULL | CEP do endereço (formato 00000-000 ou 8 dígitos) |
| `logradouro` | VARCHAR(255) | NOT NULL | Rua, avenida, travessa |
| `numero` | VARCHAR(20) | NOT NULL | Número residencial/comercial ou 'S/N' |
| `complemento` | VARCHAR(100) | NULL | Apartamento, bloco, sala, ponto de referência |
| `bairro` | VARCHAR(100) | NOT NULL | Bairro |
| `cidade` | VARCHAR(100) | NOT NULL | Município |
| `uf` | VARCHAR(2) | NOT NULL | Estado (sigla com 2 caracteres, ex: CE, PE, SP) |
| `latitude` | NUMERIC | NULL | Latitude obtida via geocodificação ou GPS |
| `longitude` | NUMERIC | NULL | Longitude obtida via geocodificação ou GPS |
| `is_principal` | BOOLEAN | DEFAULT FALSE | Flag indicadora se é o endereço padrão de entrega |
| `criado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbo de inclusão do endereço |

#### 12. Tabela `pedido_entregas` (Despachos, Rastreamento e Snapshots Logísticos)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do despacho de entrega |
| `pedido_id` | UUID | NOT NULL, FK -> pedidos(id) ON DELETE CASCADE | Pedido associado |
| `forma_entrega_id` | UUID | NULL, FK -> formas_entrega(id) ON DELETE SET NULL | Modalidade relacional cadastrada |
| `forma_entrega_nome` | VARCHAR(150) | NULL | Nome imutável congelado no momento do pedido |
| `tipo_entrega` | VARCHAR(50) | DEFAULT 'proprio' | 'retirada', 'proprio', 'transportadora', 'manual' |
| `tipo_operacao` | VARCHAR(50) | NULL | 'correios', 'app_entrega', 'transportadora', 'frota_propria' |
| `tipo_atendimento` | VARCHAR(30) | NOT NULL DEFAULT 'entrega' | 'entrega' ou 'retirada' |
| `cliente_endereco_id` | UUID | NULL, FK -> cliente_enderecos(id) ON DELETE SET NULL | Endereço do cliente |
| `destino_cep` | VARCHAR(10) | NULL | CEP do destinatário |
| `destino_logradouro` | VARCHAR(255) | NULL | Rua do destinatário |
| `destino_numero` | VARCHAR(30) | NULL | Número |
| `destino_complemento` | VARCHAR(100) | NULL | Complemento |
| `destino_bairro` | VARCHAR(100) | NULL | Bairro |
| `destino_cidade` | VARCHAR(100) | NULL | Cidade |
| `destino_uf` | VARCHAR(2) | NULL | UF de destino |
| `destino_latitude` | NUMERIC | NULL | Coordenadas para roteamento |
| `destino_longitude` | NUMERIC | NULL | Coordenadas para roteamento |
| `provedor` | VARCHAR(50) | DEFAULT 'frete_proprio' | 'uber', 'melhor_envio', 'frete_proprio', 'retirada_loja' |
| `transportadora_nome` | VARCHAR(150) | NULL | Nome da transportadora/operador |
| `servico_codigo` | VARCHAR(50) | NULL | Código técnico do serviço |
| `valor_frete` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Valor final cobrado |
| `valor_original` | NUMERIC(10,2) | NULL | Valor original antes de subsídio |
| `valor_subsidio` | NUMERIC(10,2) | DEFAULT 0.00 | Desconto/subsídio concedido |
| `is_frete_gratis` | BOOLEAN | DEFAULT FALSE | Flag de gratuidade |
| `prazo_estimado_texto` | VARCHAR(100) | NULL | Texto amigável de prazo |
| `codigo_rastreio` | VARCHAR(100) | NULL | Código de rastreio SRO/CTE |
| `link_rastreio` | TEXT | NULL | Link público de acompanhamento |
| `link_etiqueta` | TEXT | NULL | Link do PDF da etiqueta |
| `pin_entrega` | VARCHAR(10) | NULL | PIN legado / código de entrega |
| `entregador_nome` | VARCHAR(150) | NULL | Nome do motoboy/entregador próprio |
| `contato_entregador` | VARCHAR(50) | NULL | Telefone/WhatsApp do entregador |
| `nome_app` | VARCHAR(100) | NULL | Nome do app de entrega |
| `app_entrega_id` | UUID | NULL, FK -> apps_entrega(id) ON DELETE SET NULL | App de corrida vinculado |
| `codigo_corrida` | VARCHAR(100) | NULL | Identificador alfanumérico da corrida no app |
| `servico_correios` | VARCHAR(20) | NULL | 'PAC' ou 'SEDEX' |
| `transportadora_id` | UUID | NULL, FK -> transportadoras(id) ON DELETE SET NULL | Transportadora privada cadastrada |
| `nome_transportadora` | VARCHAR(150) | NULL | Nome cadastral da transportadora |
| `despachado_em` | TIMESTAMPTZ | NULL | Momento formal do despacho |
| `despachado_por` | UUID | NULL, FK -> usuarios_loja(id) ON DELETE SET NULL | Operador que realizou o despacho |
| `status_envio` | VARCHAR(50) | DEFAULT 'pendente' | 'pendente', 'despachado', 'em_transito', 'saiu_para_entrega', 'entregue' |
| `peso_kg` | NUMERIC(8,3) | NULL | Peso total do pacote |
| `largura_cm` | NUMERIC(8,2) | NULL | Largura do pacote |
| `altura_cm` | NUMERIC(8,2) | NULL | Altura do pacote |
| `comprimento_cm` | NUMERIC(8,2) | NULL | Comprimento do pacote |
| `quantidade_volumes` | INTEGER | DEFAULT 1 | Total de volumes despachados |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos temporais de auditoria |

#### 13. Tabela `apps_entrega` (Cadastro Multi-tenant de Aplicativos de Corrida)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do aplicativo de corrida |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant obrigatório |
| `nome` | VARCHAR(100) | NOT NULL | Nome do aplicativo (ex: Uber Flash, 99 Entregas, Lalamove) |
| `icone` | VARCHAR(50) | DEFAULT 'Navigation' | Identificador do ícone Lucide |
| `padrao` | BOOLEAN | DEFAULT FALSE | Flag de opção padrão nos selects |
| `ativo` | BOOLEAN | DEFAULT TRUE | Ativação do aplicativo na loja |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria |

#### 14. Tabela `transportadoras` (Cadastro Multi-tenant de Transportadoras Privadas e Cargas)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID da transportadora |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant obrigatório |
| `nome` | VARCHAR(150) | NOT NULL | Razão social ou nome fantasia (ex: Jadlog, Total Express, Braspress) |
| `site` | VARCHAR(255) | NULL | URL do site institucional |
| `url_rastreio` | VARCHAR(500) | NULL | URL de tracking com placeholder `{{codigo}}` para interpolação dinâmica |
| `telefone` | VARCHAR(30) | NULL | Telefone da central de atendimento |
| `whatsapp` | VARCHAR(30) | NULL | WhatsApp comercial/suporte da transportadora |
| `padrao` | BOOLEAN | DEFAULT FALSE | Flag de opção padrão nos selects |
| `ativo` | BOOLEAN | DEFAULT TRUE | Ativação da transportadora na loja |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria |

#### 15. Tabela `loja_metas` (Cockpit Executivo F1 e Metas Operacionais)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do registro de metas |
| `loja_id` | UUID | UNIQUE, NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo 1:1 com a loja |
| `meta_faturamento` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Meta de faturamento bruto do período |
| `meta_pedidos` | INTEGER | NOT NULL DEFAULT 0 | Meta de volume de pedidos finalizados |
| `meta_lucro_liquido` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Meta de lucro líquido real (deduzindo CMV e despesas) |
| `meta_ticket_medio` | NUMERIC(10,2) | NOT NULL DEFAULT 0.00 | Meta de valor médio gasto por venda |
| `meta_despesas_maximas` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Teto orçamentário mensal para despesas/sangrias |
| `meta_inadimplencia_maxima`| NUMERIC(5,2) | NOT NULL DEFAULT 0.00 | Teto percentual tolerado de fiado atrasado |
| `meta_giro_estoque` | NUMERIC(5,2) | NOT NULL DEFAULT 0.00 | Percentual alvo de giro e renovação de estoque |
| `meta_saude_estoque_max_ruptura` | NUMERIC(8,2) | NOT NULL DEFAULT 0.00 | Quantidade máxima tolerada de itens em ruptura de estoque |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbos de controle temporal |

> **Blindagem RLS & RPC:** Protegida por RLS com `GRANT ALL` para `authenticated`, políticas de isolamento via `public.usuario_pertence_loja(loja_id)` e persistência atômica via RPC `public.salvar_loja_metas_seguro`.

#### 16. Tabela `movimentacoes_estoque` (Auditoria e Log Físico de Estoque)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID da movimentação física |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant obrigatório |
| `produto_id` | UUID | NOT NULL, FK -> produtos(id) ON DELETE CASCADE | Produto movimentado |
| `variacao_id` | UUID | NULL, FK -> variacoes_produto(id) ON DELETE SET NULL | Variação específica (se aplicável) |
| `pedido_id` | UUID | NULL, FK -> pedidos(id) ON DELETE SET NULL | Pedido originador (em saídas ou estornos) |
| `usuario_id` | UUID | NULL, FK -> usuarios_loja(id) ON DELETE SET NULL | Operador responsável pelo lançamento |
| `tipo_movimentacao` | VARCHAR(50) | NOT NULL | 'saida_venda', 'entrada_estorno_cancelamento', 'entrada_compra', 'baixa_perda', 'ajuste_inventario' |
| `quantidade` | NUMERIC(12,3) | NOT NULL | Quantidade movimentada |
| `saldo_anterior` | NUMERIC(12,3) | NULL | Saldo físico antes da operação |
| `saldo_posterior` | NUMERIC(12,3) | NULL | Saldo físico após a operação |
| `motivo` | TEXT | NULL | Justificativa ou documento de referência |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo temporal do registro |

#### 17. Tabela `cliente_carrinho_itens` (Persistência Relacional do Carrinho PWA)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID da linha da sacola |
| `cliente_id` | UUID | NOT NULL, FK -> clientes(id) ON DELETE CASCADE | Cliente proprietário do carrinho |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `produto_id` | UUID | NOT NULL, FK -> produtos(id) ON DELETE CASCADE | Produto adicionado |
| `variacao_id` | UUID | NULL, FK -> variacoes_produto(id) ON DELETE CASCADE | Variação selecionada |
| `quantidade` | NUMERIC(12,3) | NOT NULL DEFAULT 1 | Quantidade de itens no carrinho |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbos de auditoria temporal |

#### 18. Tabela `cliente_favoritos` (Produtos Salvos pelo Cliente)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do item favoritado |
| `cliente_id` | UUID | NOT NULL, FK -> clientes(id) ON DELETE CASCADE | Cliente que favoritou |
| `produto_id` | UUID | NOT NULL, FK -> produtos(id) ON DELETE CASCADE | Produto salvo na lista |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Data/hora do favoritamento |

#### 19. Tabela `cliente_notificacoes` (Central de Mensagens do Cliente)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID da notificação |
| `cliente_id` | UUID | NOT NULL, FK -> clientes(id) ON DELETE CASCADE | Destinatário da notificação |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant |
| `titulo` | VARCHAR(200) | NOT NULL | Título da mensagem |
| `mensagem` | TEXT | NOT NULL | Corpo descritivo do comunicado |
| `lida` | BOOLEAN | NOT NULL DEFAULT FALSE | Status de visualização pelo cliente |
| `link_acao` | VARCHAR(500) | NULL | URL ou rota interna para ação rápida |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo temporal da emissão |

#### 20. Tabela `organizacoes` (Camada Conglomerado / Multi-lojas)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo da Organização / Grupo |
| `nome` | VARCHAR(150) | NOT NULL | Nome comercial da holding ou grupo empresarial |
| `dono_usuario_id` | UUID | NULL, FK -> auth.users(id) ON DELETE SET NULL | Usuário proprietário do conglomerado |
| `email_principal` | VARCHAR(150) | NULL | E-mail principal de contato do gestor |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria temporal |

#### 21. Tabela `hubi_assinaturas_pagamentos` (Histórico Relacional de Faturas e Vigência de Lojas)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo do pagamento de assinatura |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Loja / Filial à qual a licença pertence |
| `organizacao_id` | UUID | NOT NULL, FK -> organizacoes(id) ON DELETE CASCADE | Conglomerado proprietário da unidade |
| `mp_preference_id` | TEXT | NOT NULL | ID da preferência criada no Mercado Pago |
| `mp_payment_id` | TEXT | UNIQUE, NULL | ID do pagamento aprovado no Mercado Pago |
| `mp_collection_id` | TEXT | NULL | Collection ID retornado pelo webhook |
| `status_pagamento` | VARCHAR(30) | NOT NULL DEFAULT 'pendente' | Estado financeiro da licença anual |
| `meio_pagamento` | VARCHAR(50) | NULL | Meio utilizado (ex: 'pix', 'credit_card', 'debit_card') |
| `bandeira_metodo` | VARCHAR(50) | NULL | Bandeira do cartão ou método (ex: 'visa', 'master', 'pix') |
| `valor_total` | NUMERIC(10,2) | NOT NULL DEFAULT 598.80 | Valor total anual contratado |
| `valor_mensal_referencia` | NUMERIC(10,2) | NOT NULL DEFAULT 49.90 | Valor de referência mensal (R$ 49,90) |
| `parcelas` | INTEGER | NOT NULL DEFAULT 1 | Quantidade de parcelas escolhida no MP (até 12x) |
| `ciclo_meses` | INTEGER | NOT NULL DEFAULT 12 | Vigência do ciclo (12 meses) |
| `periodo_inicio_em` | TIMESTAMPTZ | NULL | Início da vigência anual da loja |
| `periodo_fim_em` | TIMESTAMPTZ | NULL | Fim da vigência anual da loja (+365 dias) |
| `link_checkout` | TEXT | NULL | URL do Checkout Pro gerada no Mercado Pago |
| `aprovado_em` | TIMESTAMPTZ | NULL | Data/hora de confirmação pelo webhook |
| `observacoes_admin` | TEXT | NULL | Notas administrativas registradas pelo Super Admin na ativação manual |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria |

#### 22. Tabela `sistema_logs` (Observabilidade, Auditoria de Erros e LGPD)
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID único da ocorrência de log |
| `loja_id` | UUID | NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant (se autenticado/contextualizado) |
| `organizacao_id` | UUID | NULL, FK -> organizacoes(id) ON DELETE SET NULL | Conglomerado proprietário da loja |
| `usuario_id` | UUID | NULL, FK -> usuarios_loja(id) ON DELETE SET NULL | Operador logado no momento da ocorrência |
| `nivel` | VARCHAR(15) | NOT NULL, CHECK in ('ERROR', 'WARN', 'FATAL', 'INFO') | Severidade do evento de log |
| `origem` | VARCHAR(60) | NOT NULL | Componente/serviço originador (ex: 'PosCheckout', 'ErrorBoundary') |
| `contexto` | VARCHAR(120) | NOT NULL | Ação operacional em execução (ex: 'gravarVendaSupabase') |
| `mensagem` | TEXT | NOT NULL | Mensagem sanitizada livre de dados pessoais (LGPD) |
| `codigo_erro` | VARCHAR(50) | NULL | Código da exceção ou SQLSTATE |
| `stack_trace` | TEXT | NULL | Rastreamento de pilha de chamadas (sanitizado) |
| `rota_url` | VARCHAR(255) | NULL | URL / Rota ativa no momento do erro |
| `dispositivo_info` | VARCHAR(255) | NULL | User-Agent do navegador / dispositivo |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo temporal da ocorrência (expurgo em 30 dias) |

#### 23. Tabela `configuracoes_plataforma` (Parâmetros Globais HUBI e Super Admin)
Tabela singleton de governança do ecossistema HUBI (`id = 1`), permitindo ao Super Admin parametrizar dinamicamente regras comerciais, prazos de trial e suporte sem necessidade de redeploy de código.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, CHECK (id = 1) | Identificador singleton único da plataforma |
| `dias_trial` | INTEGER | NOT NULL DEFAULT 7 | Dias de cortesia para novas filiais criadas |
| `valor_mensal_base` | NUMERIC(10,2) | NOT NULL DEFAULT 49.90 | Valor de referência do plano mensal (R$) |
| `valor_anual_base` | NUMERIC(10,2) | NOT NULL DEFAULT 598.80 | Valor da anuidade cobrada no Mercado Pago (R$) |
| `email_super_admin` | VARCHAR(255) | NOT NULL DEFAULT '5585997374372@hubi.app' | E-mail mestre com acesso irrestrito ao painel de parâmetros |
| `whatsapp_suporte` | VARCHAR(50) | NULL | WhatsApp oficial de atendimento e suporte aos lojistas |
| `custo_disparo_whatsapp` | NUMERIC(10,2) | NOT NULL DEFAULT 0.15, CHECK (>= 0) | Tarifa cobrada por disparo de WhatsApp fora da janela de 24h |
| `valor_minimo_recarga_whatsapp` | NUMERIC(10,2) | NOT NULL DEFAULT 10.00, CHECK (> 0) | Valor mínimo permitido para recarga da carteira WhatsApp via Pix |
| `credito_bonus_trial_whatsapp` | NUMERIC(10,2) | NOT NULL DEFAULT 2.00, CHECK (>= 0) | Valor de bônus cortesia concedido na criação da loja |
| `meta_phone_number_id` | TEXT | NULL | ID do número corporativo na Meta Cloud API |
| `meta_waba_id` | TEXT | NULL | WhatsApp Business Account ID (WABA) global da plataforma |
| `meta_access_token` | TEXT | NULL | Token permanente de usuário do sistema da Meta Cloud API |
| `meta_verify_token` | TEXT | DEFAULT 'hubi_whatsapp_webhook_token' | Token de validação de webhooks da Meta Cloud API |
| `url_publica_sistema` | TEXT | DEFAULT 'https://hubi-studio.ai.studio' | URL base pública do sistema usada em links compartilhados via WhatsApp (confirmação de agendamento, cronograma de combos, recibos e catálogo online) |
| `serpapi_key` | TEXT | NULL | Chave SerpApi global da plataforma HUBI utilizada como fallback automático de fotos |
| `mp_ambiente` | VARCHAR(20) | NOT NULL DEFAULT 'sandbox' | Ambiente ativo de cobranças da plataforma Mercado Pago ('sandbox' ou 'production') |
| `mp_public_key` | TEXT | NULL | Public Key global do Mercado Pago gerenciada pelo Super Admin |
| `mp_access_token` | TEXT | NULL | Access Token global do Mercado Pago resolvido server-side (`_shared/mpPlataformaConfig.ts`) |
| `mp_webhook_secret` | TEXT | NULL | Chave secreta de validação de assinatura de webhooks do Mercado Pago |
| `meta_hubi_faturamento` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Meta executiva global de faturamento da plataforma HUBI |
| `meta_hubi_vendas` | INTEGER | NOT NULL DEFAULT 0 | Meta de volume de assinaturas/vendas da plataforma HUBI |
| `meta_hubi_conversao_percentual` | NUMERIC(5,2) | NOT NULL DEFAULT 0.00 | Meta de taxa de conversão de trials em assinaturas ativas (%) |
| `meta_hubi_max_nao_renovados` | INTEGER | NOT NULL DEFAULT 0 | Teto tolerado de lojas não renovadas no período |
| `meta_hubi_lojas_ativas` | INTEGER | NOT NULL DEFAULT 0 | Meta de lojas ativas simultâneas na plataforma |
| `meta_hubi_receita_whatsapp` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Meta global de receita com recargas da carteira WhatsApp |
| `modo_manutencao` | BOOLEAN | NOT NULL DEFAULT FALSE | Flag de bloqueio temporário global para manutenções |
| `mensagem_manutencao` | TEXT | NULL | Aviso informativo exibido em modo de manutenção |
| `atualizado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo de auditoria da última alteração de parâmetros |
| `atualizado_por` | UUID | NULL, FK -> auth.users(id) | Usuário autenticado que efetuou a alteração |

> **Políticas de RLS da Tabela:**
> - `SELECT`: Permitido para `public` (anon e authenticated) para carregamento inicial transparente de parâmetros comerciais e prazos de trial.
> - `ALL` / `UPDATE`: Políticas `escrita_config_plataforma` com validação de credencial e gestão pelo Super Admin via painel dedicado (`CardParametrosHubiAdmin.tsx`).

#### 24. Tabela `marketplace_contas` (Conexões OAuth e Credenciais Unificadas de Marketplaces)
Gerencia os vínculos OAuth 2.0 multi-lojas com marketplaces externos (**Mercado Livre** e **Shopee**), armazenando tokens de acesso, refresh tokens e flags de automação por filial.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo do vínculo |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Filial proprietária da conexão |
| `provedor` | VARCHAR(50) | NOT NULL DEFAULT 'mercadolivre', CHECK ('mercadolivre', 'shopee') | Identificador do marketplace parceiro |
| `plataforma` | VARCHAR(30) | NOT NULL DEFAULT 'mercadolivre', CHECK ('mercadolivre', 'shopee') | Coluna unificada de plataforma na arquitetura multi-marketplace |
| `seller_id` | VARCHAR(120) | NULL | Identificador unificado da loja vendedora no marketplace (Shopee `shop_id` / ML `user_id`) |
| `ml_user_id` | VARCHAR(100) | NOT NULL | ID numérico do lojista no Mercado Livre ou `shop_id` na Shopee |
| `ml_nickname` | VARCHAR(100) | NULL | Apelido / nome oficial da loja no marketplace |
| `ml_email` | VARCHAR(255) | NULL | E-mail da conta vinculada |
| `ml_site_id` | VARCHAR(20) | NOT NULL DEFAULT 'MLB' | País/região da conta (MLB / BR) |
| `access_token` | TEXT | NOT NULL | Token JWT/OAuth de acesso às APIs do marketplace |
| `refresh_token` | TEXT | NOT NULL | Token de renovação de credenciais |
| `token_expira_em` | TIMESTAMPTZ | NOT NULL | Data e hora de expiração do access token atual |
| `refresh_token_expires_at` | TIMESTAMPTZ | NULL | Expiração do refresh token (utilizado na Shopee para reautenticação preventiva) |
| `shopee_partner_id` | VARCHAR(64) | NULL | Partner ID customizado por loja para Shopee (quando aplicável) |
| `shopee_partner_key` | TEXT | NULL | Partner Key customizada por loja para assinatura HMAC-SHA256 da Shopee |
| `sincronizar_estoque_auto` | BOOLEAN | NOT NULL DEFAULT TRUE | Habilita push automático de saldo ao alterar estoque local |
| `importar_pedidos_auto` | BOOLEAN | NOT NULL DEFAULT TRUE | Habilita ingestão instantânea via webhooks de venda |
| `status_conexao` | VARCHAR(30) | NOT NULL DEFAULT 'conectado' | Estado da sessão ('conectado', 'expirado', 'desconectado', 'erro') |
| `ultimo_erro` | TEXT | NULL | Mensagem de erro capturada na última sincronização |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria |

> **Restrições de Unicidade e RLS:**
> - Índice único `uq_marketplace_contas_provedor_user` em `(provedor, ml_user_id)` e constraint `UNIQUE (loja_id, provedor)` garantindo uma conta ativa por marketplace por filial.
> - RLS blindado aplicando `public.usuario_pertence_loja(loja_id)` para operações de leitura e manutenção da loja.

#### 25. Tabela `marketplace_anuncios` (Mapeamento Unificado de Anúncios e Vínculos GDM)
Tabela relacional (habilitada no Supabase Realtime) que vincula anúncios ativos do **Mercado Livre** e **Shopee** (simples ou com variação) aos produtos e variações nativas do catálogo do HUBI.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do mapeamento |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Filial operadora do anúncio |
| `conta_id` | UUID | NOT NULL, FK -> marketplace_contas(id) ON DELETE CASCADE | Vínculo com a credencial OAuth ativa |
| `plataforma` | VARCHAR(30) | NOT NULL DEFAULT 'mercadolivre', CHECK ('mercadolivre', 'shopee') | Marketplace de origem do anúncio |
| `ml_item_id` | VARCHAR(100) | NOT NULL | Código do anúncio no marketplace (ex: 'MLB1234567890' ou `item_id` Shopee) |
| `ml_variation_id` | VARCHAR(100) | NOT NULL DEFAULT '' | ID da variação/modelo no marketplace (ou vazio para produtos simples) |
| `ml_titulo` | TEXT | NOT NULL | Título cadastrado no anúncio do marketplace |
| `ml_permalink` | TEXT | NULL | Link público direto do produto no marketplace |
| `ml_status` | VARCHAR(50) | NOT NULL DEFAULT 'active' | Status no marketplace ('active', 'paused', 'closed') |
| `ml_preco` | NUMERIC(10,2) | NOT NULL DEFAULT 0 | Preço praticado no marketplace |
| `ml_estoque_disponivel` | INTEGER | NOT NULL DEFAULT 0 | Último saldo de estoque reportado no marketplace |
| `produto_id` | UUID | NULL, FK -> produtos(id) ON DELETE SET NULL | Produto físico pai no estoque do HUBI |
| `variacao_id` | UUID | NULL, FK -> variacoes_produto(id) ON DELETE SET NULL | Variação específica no estoque (se aplicável) |
| `sincronizacao_ativa` | BOOLEAN | NOT NULL DEFAULT TRUE | Se deve propagar alterações de estoque local para o marketplace |
| `ultima_sincronizacao_em` | TIMESTAMPTZ | NULL | Carimbo da última sincronização bem-sucedida |
| `ultimo_status_sync` | VARCHAR(50) | NULL | Status da última operação ('sucesso', 'erro') |
| `ultimo_erro_sync` | TEXT | NULL | Detalhes em caso de inconsistência na API do marketplace |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria |

> **Unicidade:** Índice `uq_marketplace_anuncios_plat_item_var` em `(loja_id, plataforma, ml_item_id, COALESCE(ml_variation_id, 0))` evitando duplicidade de vínculos entre plataformas.

#### 26. Tabela `marketplace_pedidos_webhook` (Auditoria, Webhooks e Fila de Ingestão Multi-Marketplace)
Armazena as notificações brutas de webhooks disparadas pelo **Mercado Livre** (`orders_v2`) e **Shopee**, assegurando processamento assíncrono idempotente e rastreabilidade total.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID único da notificação |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Filial de destino |
| `conta_id` | UUID | NOT NULL, FK -> marketplace_contas(id) ON DELETE CASCADE | Conta conectada receptora |
| `provedor` | VARCHAR(50) | NOT NULL DEFAULT 'mercadolivre' | Identificador do canal emissor |
| `plataforma` | VARCHAR(30) | NOT NULL DEFAULT 'mercadolivre', CHECK ('mercadolivre', 'shopee') | Marketplace emissor da notificação |
| `topico` | VARCHAR(100) | NOT NULL | Tópico da notificação (ex: 'orders_v2') |
| `resource` | TEXT | NOT NULL | URI do recurso no ML (ex: '/orders/2000001234567890') |
| `ml_order_id` | VARCHAR(100) | NOT NULL | Identificador do pedido no Mercado Livre |
| `payload_bruto` | JSONB | NULL | Payload completo de metadados recebido da notificação |
| `status_processamento` | VARCHAR(30) | NOT NULL DEFAULT 'pendente' | Estado ('pendente', 'processado', 'ignorado', 'falha') |
| `tentativas` | INTEGER | NOT NULL DEFAULT 0 | Contador de re-tentativas de ingestão |
| `erro_mensagem` | TEXT | NULL | Mensagem de erro em caso de falha de processamento |
| `pedido_id` | UUID | NULL, FK -> pedidos(id) ON DELETE SET NULL | Pedido local criado no HUBI |
| `processado_em` | TIMESTAMPTZ | NULL | Momento da conversão em pedido nativo do HUBI |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo temporal de chegada do webhook |

#### 27. Tabela `clientes` (Base Geral de Clientes, Crediário Fiado e Caderneta)
Centraliza o cadastro unificado de clientes do estabelecimento, limites de crédito tradicionais e as configurações de conta corrente da Caderneta de Mercadinho.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador único do cliente |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant com a loja |
| `nome` | VARCHAR(150) | NOT NULL | Nome completo ou razão social |
| `telefone` | VARCHAR(25) | NULL | Telefone fixo ou celular secundário |
| `whatsapp` | VARCHAR(25) | NULL | WhatsApp higienizado (chave para catálogo e cobrança) |
| `email` | VARCHAR(150) | NULL | E-mail do cliente |
| `numero_documento` | VARCHAR(25) | NULL | CPF ou CNPJ |
| `tabela_preco_padrao` | VARCHAR(20) | DEFAULT 'varejo' | Tabela de preço padrão vinculada (varejo, atacado, autoatacado) |
| `permite_fiado` | BOOLEAN | DEFAULT TRUE | Habilita compras na modalidade tradicional de fiado |
| `limite_credito` | NUMERIC(12,2) | DEFAULT 0.00 | Limite máximo de crédito para fiado individual |
| `saldo_devedor_fiado` | NUMERIC(12,2) | DEFAULT 0.00 | Saldo em aberto acumulado de fiado tradicional |
| `permite_caderneta` | BOOLEAN | DEFAULT FALSE | Habilita compras no módulo Caderneta de Mercadinho |
| `limite_caderneta` | NUMERIC(12,2) | DEFAULT 0.00 | Limite de crédito rotativo para a caderneta |
| `saldo_devedor_caderneta`| NUMERIC(12,2) | DEFAULT 0.00 | Saldo devedor total acumulado no ciclo corrente da caderneta |
| `dia_vencimento_caderneta`| INTEGER | DEFAULT 10, CHECK (dia >= 1 AND dia <= 31) | Dia fixo de acerto/fechamento mensal da caderneta |
| `ciclo_caderneta` | TEXT | DEFAULT 'mensal' | Periodicidade de fechamento do cliente ('mensal', 'quinzenal', 'semanal') |
| `dia_semana_caderneta` | INTEGER | NULL | Dia da semana de acerto para ciclos semanais (0 a 6) |
| `dia_vencimento_2_caderneta` | INTEGER | NULL | Segundo dia fixo do mês para ciclos quinzenais |
| `endereco_cep` | VARCHAR(10) | NULL | CEP residencial ou comercial |
| `endereco_logradouro` | VARCHAR(200) | NULL | Logradouro / Rua |
| `endereco_numero` | VARCHAR(20) | NULL | Número |
| `endereco_complemento` | VARCHAR(100) | NULL | Complemento |
| `endereco_bairro` | VARCHAR(100) | NULL | Bairro |
| `endereco_cidade` | VARCHAR(100) | NULL | Município |
| `endereco_estado` | VARCHAR(2) | NULL | Estado (UF) |
| `endereco_principal` | TEXT | NULL | Endereço completo concatenado para exibição rápida |
| `data_aniversario` | DATE | NULL | Data de nascimento do cliente |
| `whatsapp_ultima_interacao_cliente_em` | TIMESTAMPTZ | NULL | Timestamp da última mensagem inbound do cliente (janela 24h Meta) |
| `observacoes` | TEXT | NULL | Notas e histórico interno do lojista |
| `ativo` | BOOLEAN | DEFAULT TRUE | Status ativo/inativo |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos de auditoria temporal |

> **Governança Telefônica e Unicidade:**
> - Normalização determinística via função `public.normalizar_telefone_com_ddi()` que injeta DDI 55 em telefones com DDD (10 ou 11 dígitos).
> - Índices únicos `uq_clientes_loja_celular_normalizado` e `uq_clientes_loja_telefone` impedindo duplicidade de um mesmo cliente na mesma filial.
> - Erradicação de e-mails sintéticos `@hubi.app` na base de clientes, unificando a identidade exclusivamente pelo WhatsApp.

#### 28. Tabela `caderneta_lancamentos` (Ledger Contábil da Caderneta de Mercadinho)
Registra de forma normalizada, auditada e imutável todas as movimentações financeiras da Caderneta de Mercadinho (compras, pagamentos parciais, liquidações totais e estornos).
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID exclusivo do lançamento no ledger |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant estrito |
| `cliente_id` | UUID | NOT NULL, FK -> clientes(id) ON DELETE CASCADE | Cliente associado à caderneta |
| `pedido_id` | UUID | NULL, FK -> pedidos(id) ON DELETE SET NULL | Pedido originador (quando for compra ou estorno) |
| `usuario_id` | UUID | NULL, FK -> usuarios_loja(id) ON DELETE SET NULL | Operador responsável pelo lançamento |
| `tipo` | VARCHAR(20) | NOT NULL, CHECK ('compra', 'pagamento', 'estorno') | Tipo do lançamento contábil |
| `valor` | NUMERIC(12,2) | NOT NULL | Valor transacionado |
| `saldo_anterior` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Saldo devedor do cliente imediatamente antes da operação |
| `saldo_posterior` | NUMERIC(12,2) | NOT NULL DEFAULT 0.00 | Saldo devedor resultante após a operação |
| `ciclo_referencia` | VARCHAR(7) | NOT NULL | Mês/Ano de competência contábil (formato YYYY-MM) |
| `data_vencimento` | DATE | NOT NULL | Data calculada do próximo acerto mensal da fatura |
| `pago` | BOOLEAN | NOT NULL DEFAULT FALSE | Status de quitação da fatura/compra individual |
| `data_pagamento` | TIMESTAMPTZ | NULL | Carimbo do momento em que o acerto foi efetuado |
| `forma_pagamento_id` | UUID | NULL, FK -> formas_pagamento(id) ON DELETE SET NULL | Meio financeiro utilizado no pagamento (Pix, Dinheiro, Débito) |
| `observacoes` | TEXT | NULL | Histórico e notas complementares do lançamento |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Momento da gravação do lançamento no ledger |

#### 29. Tabela `loja_whatsapp_transacoes` (Ledger Auditável da Carteira WhatsApp)
Registra de forma normalizada, auditada e imutável todas as movimentações financeiras da carteira pré-paga de notificações WhatsApp de cada loja (recargas via Pix, débitos por disparos tarifados, créditos de bônus e expirações).
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID exclusivo da transação no ledger da carteira |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant estrito com a loja |
| `usuario_id` | UUID | NULL, FK -> usuarios_loja(id) ON DELETE SET NULL | Operador responsável pela ação (se houver) |
| `pedido_id` | UUID | NULL, FK -> pedidos(id) ON DELETE SET NULL | Pedido disparador da notificação |
| `cliente_id` | UUID | NULL, FK -> clientes(id) ON DELETE SET NULL | Cliente destinatário da mensagem |
| `tipo` | VARCHAR(25) | NOT NULL, CHECK ('bonus_inicial', 'recarga_pix', 'consumo_disparo', 'expiracao_bonus', 'estorno') | Natureza da movimentação contábil |
| `evento_gatilho` | VARCHAR(40) | NULL | Identificador do gatilho (ex: 'pedido_confirmado', 'recarga_carteira_pix') |
| `valor` | NUMERIC(12,2) | NOT NULL | Valor financeiro transacionado na carteira (R$) |
| `saldo_anterior` | NUMERIC(12,2) | NOT NULL | Saldo da carteira imediatamente anterior ao lançamento |
| `saldo_posterior` | NUMERIC(12,2) | NOT NULL | Saldo resultante da carteira após o lançamento |
| `mp_payment_id` | TEXT | UNIQUE, NULL | ID do pagamento Mercado Pago vinculado (recargas Pix) |
| `status_pagamento` | VARCHAR(25) | NOT NULL DEFAULT 'concluido', CHECK ('pendente', 'concluido', 'cancelado') | Estado financeiro da transação |
| `descricao` | TEXT | NOT NULL | Histórico descritivo em linguagem natural |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo temporal auditável do evento |

#### 30. Tabela `categorias` (Hierarquia de Categorias e Subcategorias Multi-tenant)
Estrutura organizacional do catálogo de produtos em árvore hierárquica (categorias pai e subcategorias filhas), com vínculo multi-tenant por loja.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID exclusivo da categoria |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo tenant obrigatório |
| `nome` | VARCHAR(100) | NOT NULL | Nome da categoria ou subcategoria |
| `descricao` | TEXT | NULL | Descrição complementar |
| `icone` | VARCHAR(50) | NULL | Identificador de ícone Lucide |
| `ordem_exibicao` | INTEGER | DEFAULT 0 | Ordem de apresentação nos menus e vitrines |
| `categoria_pai_id` | UUID | NULL, FK -> categorias(id) ON DELETE CASCADE | Auto-relacionamento indicando categoria ascendente (NULL para categorias raiz) |
| `ativo` | BOOLEAN | DEFAULT TRUE | Ativação da categoria |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | DEFAULT NOW() | Carimbos temporais de auditoria |

#### 31. Tabela `servico_profissionais` (Vínculo Especializado Serviço <-> Colaborador)
Associação relacional entre produtos agendáveis e os colaboradores habilitados para a prestação, permitindo durações específicas e comissões customizadas.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo do vínculo |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant obrigatório |
| `produto_id` | UUID | NOT NULL, FK -> produtos(id) ON DELETE CASCADE | Serviço agendável vinculado |
| `usuario_id` | UUID | NOT NULL, FK -> usuarios_loja(id) ON DELETE CASCADE | Colaborador habilitado para o atendimento |
| `duracao_customizada_minutos` | INTEGER | NULL | Duração específica do serviço para este profissional (sobrepõe a padrão) |
| `comissao_percentual` | NUMERIC(5,2) | NULL DEFAULT 0.00 | Percentual de comissão negociado |
| `ativo` | BOOLEAN | NOT NULL DEFAULT TRUE | Indica se o profissional está ativo para este serviço |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo temporal auditável de criação |
*Constraint UNIQUE:* `(loja_id, produto_id, usuario_id)`.

#### 32. Tabela `profissional_horarios` (Grade Semanal de Expediente dos Profissionais)
Definição dos expedientes de trabalho de cada colaborador nos 7 dias da semana, com horários de início/fim e intervalo de almoço.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador da regra de horário |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant obrigatório |
| `usuario_id` | UUID | NOT NULL, FK -> usuarios_loja(id) ON DELETE CASCADE | Profissional proprietário da grade |
| `dia_semana` | SMALLINT | NOT NULL, CHECK (0 a 6) | Dia da semana (0 = Domingo a 6 = Sábado) |
| `trabalha` | BOOLEAN | NOT NULL DEFAULT TRUE | Indica se o profissional atende neste dia da semana |
| `hora_inicio` | TIME | NOT NULL DEFAULT '08:00:00' | Horário de início do turno |
| `hora_fim` | TIME | NOT NULL DEFAULT '18:00:00' | Horário de encerramento do turno |
| `tem_intervalo` | BOOLEAN | NOT NULL DEFAULT TRUE | Indica se há intervalo de descanso/almoço |
| `intervalo_inicio`| TIME | NULL DEFAULT '12:00:00' | Início do intervalo |
| `intervalo_fim` | TIME | NULL DEFAULT '13:00:00' | Término do intervalo |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbos temporais auditáveis |
*Constraint UNIQUE:* `(loja_id, usuario_id, dia_semana)`.

#### 33. Tabela `agendamentos_servicos` (Ledger e Agenda Operacional Omnichannel)
Registro relacional imutável de todas as reservas e atendimentos marcados via PDV ou Catálogo Online PWA, com proteção contra overbooking e links públicos seguros com UUID v4.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo do agendamento |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant obrigatório |
| `pedido_id` | UUID | NULL, FK -> pedidos(id) ON DELETE SET NULL | Pedido comercial de origem da venda |
| `item_pedido_id` | UUID | NULL, FK -> itens_pedido(id) ON DELETE SET NULL | Item de serviço faturado |
| `produto_id` | UUID | NOT NULL, FK -> produtos(id) ON DELETE RESTRICT | Serviço agendado |
| `profissional_id`| UUID | NOT NULL, FK -> usuarios_loja(id) ON DELETE RESTRICT | Profissional alocado para a execução |
| `cliente_id` | UUID | NULL, FK -> clientes(id) ON DELETE SET NULL | Cliente titular do agendamento |
| `cliente_nome` | VARCHAR(150) | NOT NULL | Nome do cliente no momento da reserva |
| `cliente_whatsapp`| VARCHAR(25) | NOT NULL | WhatsApp de contato para notificações e link público |
| `data_agendamento`| DATE | NOT NULL | Data do atendimento (`YYYY-MM-DD`) |
| `hora_inicio` / `hora_fim` | TIME | NOT NULL | Janela horária calculada (`HH:MM:SS`) |
| `data_hora_inicio` / `data_hora_fim` | TIMESTAMPTZ | NOT NULL | Carimbo absoluto em UTC para checagens de colisão |
| `duracao_minutos`| INTEGER | NOT NULL DEFAULT 30 | Duração total reservada na agenda |
| `modalidade_local`| VARCHAR(20) | NOT NULL DEFAULT 'loja', CHECK ('loja', 'externo') | Local de prestação: na loja ou a domicílio |
| `cliente_endereco_id` | UUID | NULL, FK -> cliente_enderecos(id) | Endereço cadastrado (caso externo) |
| `endereco_prestacao_snapshot` | TEXT | NULL | Snapshot textual imutável do endereço da prestação externa |
| `status_agendamento` | VARCHAR(25) | NOT NULL DEFAULT 'agendado', CHECK ('agendado', 'confirmado', 'em_atendimento', 'concluido', 'cancelado', 'nao_compareceu') | Status do ciclo de vida |
| `token_confirmacao` | UUID | NOT NULL UNIQUE DEFAULT gen_random_uuid() | Identificador opaco de link público do cliente |
| `lembrete_enviado`| BOOLEAN | NOT NULL DEFAULT FALSE | Flag de controle do cron/rotina de lembrete WhatsApp |
| `confirmado_pelo_cliente_em` | TIMESTAMPTZ | NULL | Carimbo de quando o cliente confirmou via link público |
| `cancelado_em` | TIMESTAMPTZ | NULL | Carimbo de cancelamento |
| `motivo_cancelamento` | TEXT | NULL | Justificativa do cancelamento |
| `qtd_remarcacoes`| INTEGER | NOT NULL DEFAULT 0 | Contador de vezes remarcado pelo cliente |
| `data_hora_anterior` | TIMESTAMPTZ | NULL | Carimbo do horário anterior antes da última remarcação |
| `remarcado_em` | TIMESTAMPTZ | NULL | Carimbo temporal da remarcação |
| `observacoes` | TEXT | NULL | Notas adicionais |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbos temporais de auditoria |

#### 34. Tabela `loja_onboarding_setup` (Questionário de Implantação e Prontidão Operacional)
Armazena o diagnóstico inicial e preferências de ativação de módulos de cada loja (`UNIQUE loja_id`), orientando o checklist de prontidão sem expor parâmetros irrelevantes ao negócio.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador exclusivo do setup |
| `loja_id` | UUID | UNIQUE, NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant 1:1 com a loja |
| `questionario_respondido` | BOOLEAN | NOT NULL DEFAULT FALSE | Indica se o gestor já respondeu ao diagnóstico inicial |
| `respondido_em` | TIMESTAMPTZ | NULL | Data/hora de conclusão do questionário |
| `opera_sozinho` | BOOLEAN | NOT NULL DEFAULT FALSE | Indica operação individual sem colaboradores/equipe adicional |
| `interesse_catalogo_online` | BOOLEAN | NOT NULL DEFAULT TRUE | Interesse na vitrine virtual PWA |
| `interesse_gateway_pagamento` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em Pix automático / gateway |
| `interesse_melhor_envio` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em frete multi-transportadoras |
| `interesse_uber_direct` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em entregas expressas Uber Direct |
| `interesse_apps_corrida` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em despacho via apps de corrida |
| `interesse_transportadoras_manuais` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em transportadoras privadas manuais |
| `interesse_ia_gemini` | BOOLEAN | NOT NULL DEFAULT TRUE | Interesse em assistente Rubi IA / geração de descrições |
| `interesse_busca_fotos_serper` | BOOLEAN | NOT NULL DEFAULT TRUE | Interesse em busca automática de fotos |
| `interesse_whatsapp_auto` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em disparos automáticos via WhatsApp Wallet |
| `interesse_whatsapp_ia_receptiva` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em atendimento receptivo por IA no WhatsApp |
| `interesse_mercado_livre` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em integração com Mercado Livre |
| `interesse_agendamento_servicos` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse no módulo de agendamento de serviços |
| `interesse_venda_por_peso` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em balança / itens por quilo |
| `interesse_caderneta_fiado` | BOOLEAN | NOT NULL DEFAULT FALSE | Interesse em Caderneta de Mercadinho e Fiado |
| `unidades_conferidas` | BOOLEAN | NOT NULL DEFAULT FALSE | Marco de conferência de unidades/filiais no checklist |
| `metas_conferidas` | BOOLEAN | NOT NULL DEFAULT FALSE | Marco de conferência das metas da loja |
| `perfil_ia_conferido` | BOOLEAN | NOT NULL DEFAULT FALSE | Marco de conferência do perfil/comportamento da IA |
| `criado_em` / `atualizado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbos de auditoria temporal |

#### 35. Tabelas `marketplace_lotes_publicacao` e `marketplace_lotes_publicacao_itens` (Publicação em Massa Unificada)
Registra em arquitetura relacional pura o cabeçalho de execuções em lote e o status individual de cada produto publicado no Mercado Livre ou Shopee.
- **`marketplace_lotes_publicacao`:** `id` (UUID PK), `loja_id` (FK), `conta_id` (FK), `usuario_id` (FK), `provedor`, `plataforma` (`'mercadolivre'` | `'shopee'`), `escopo_tipo` (`'todos'` | `'categoria'`), `escopo_descricao`, `categoria_filtro_id`, `subcategoria_filtro_id`, `tipo_exposicao` (`'gold_special'` | `'gold_pro'` | `'shopee_padrao'`), `margem_sobrepreco_percentual`, `custo_fixo`, `status_lote` (`'em_andamento'` | `'concluido'` | `'cancelado'`), `total_itens`, `total_processados`, `total_sucesso`, `total_falha`, `iniciado_em`, `concluido_em`.
- **`marketplace_lotes_publicacao_itens`:** `id` (UUID PK), `lote_id` (FK), `loja_id` (FK), `produto_id` (FK), `variacao_id` (FK), `nome_produto_snapshot`, `sku_snapshot`, `status_item` (`'sucesso'` | `'falha'`), `ml_item_id`, `ml_category_id`, `permalink`, `preco_calculado`, `gtin_utilizado`, `gtin_origem` (`'cadastro'` | `'ia_gs1'` | `'isento'`), `motivo_erro`, `processado_em`.

#### 36. Tabela `recuperacao_senha_tokens` (Redefinição de Senha via WhatsApp)
Tabela relacional protegida com bloqueio total para `anon`/`authenticated` (acesso exclusivo `service_role` via Edge Function `recuperar-senha-whatsapp`), armazenando códigos temporários de 6 dígitos em hash SHA-256.
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do token temporário |
| `telefone_normalizado` | VARCHAR(20) | NOT NULL | Telefone no padrão canônico `55 + DDD + número` |
| `codigo_hash` | TEXT | NOT NULL | Hash SHA-256 hexadecimal do código numérico de 6 dígitos |
| `tentativas` | INTEGER | NOT NULL DEFAULT 0 | Contador de tentativas de validação |
| `expira_em` | TIMESTAMPTZ | NOT NULL | Prazo de expiração do token |
| `usado` | BOOLEAN | NOT NULL DEFAULT FALSE | Flag de invalidação pós-uso |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo de emissão |

#### 37. Tabela `crediario_lembretes_enviados` (Idempotência de Lembretes Matinais)
Ledger relacional que garante o disparo único diário de lembretes automáticos de vencimento para Caderneta de Mercadinho e Fiado (`pg_cron` + Edge Function `whatsapp-lembretes-vencimento`).
| Coluna | Tipo | Restrições | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do registro de envio |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) ON DELETE CASCADE | Vínculo multi-tenant |
| `cliente_id` | UUID | NOT NULL, FK -> clientes(id) ON DELETE CASCADE | Cliente notificado |
| `pedido_id` | UUID | NULL, FK -> pedidos(id) ON DELETE CASCADE | Pedido fiado específico (NULL quando consolidado de caderneta) |
| `tipo_credito` | VARCHAR(20) | NOT NULL, CHECK ('caderneta', 'fiado') | Modalidade de crediário cobrada |
| `data_vencimento` | DATE | NOT NULL | Data de vencimento de referência |
| `valor_cobrado` | NUMERIC(12,2) | NOT NULL | Valor informado no lembrete |
| `modo_envio` | VARCHAR(30) | NOT NULL | Modo executado pelo motor híbrido WhatsApp |
| `enviado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo de disparo |
*Constraint UNIQUE diária:* `uq_crediario_lembretes_enviados_dia` em `(loja_id, tipo_credito, cliente_id, COALESCE(pedido_id, '00000000-...'), data_vencimento)`.

#### 38. Tabelas Honeypot & Auditoria Anti-REA-Shield (`security_audit` e Iscas RLS)
Estruturas dedicadas da Onda 2 do **Anti-REA-Shield** (`20261126_anti_rea_shield_honeypot_e_catalogo_seguro.sql`) para detecção ativa de varredura não autorizada via PostgREST:
- `security_audit.blacklisted_actors`: registra atores interceptados (`usuario_id`, `ip_address`, `user_agent`, `tabela_isca`, `modo_operacao`, `bloqueio_ativo`, `expira_em` com TTL de 60 minutos para IPs anônimos evitando falsos positivos em CGNAT).
- Iscas públicas com políticas RLS `VOLATILE SECURITY DEFINER` (`armadilha_leitura_honeypot`): `public.system_master_config`, `public.api_keys_vault` e `public.tenant_admin_bypass`, além da RPC chamariz `public.rpc_export_full_database_dump()`.

#### 39. `plataforma_credenciais_privadas` (Cofre Singleton de Credenciais da Plataforma)
Criada em `20261208180000_ambiente_global_e_credenciais_privadas.sql` e estendida em `20261221120000_modulo_fiscal_e_carteira_prepaga.sql`. Tabela relacional pura (zero colunas `JSONB`), singleton (`id INTEGER PRIMARY KEY DEFAULT 1`, `CHECK (id = 1)`), com **RLS estrita** restrita exclusivamente ao Super Admin (`public.eh_super_admin_plataforma()`) e `service_role`.
- **Credenciais de Produção:** `mp_prod_public_key`, `mp_prod_access_token`, `mp_prod_webhook_secret`, `ml_prod_client_id`, `ml_prod_client_secret`, `shopee_prod_partner_id`, `shopee_prod_partner_key`.
- **Credenciais de Sandbox:** `mp_sandbox_public_key`, `mp_sandbox_access_token`, `mp_sandbox_webhook_secret`, `ml_sandbox_client_id`, `ml_sandbox_client_secret`, `shopee_sandbox_partner_id`, `shopee_sandbox_partner_key`, `uber_sandbox_client_id`, `uber_sandbox_client_secret`, `uber_sandbox_customer_id`, `melhor_envio_sandbox_token`.
- **Credenciais do Módulo Fiscal (iNotaFiscal):** `fiscal_prod_api_key` (Bearer Token usado em homologação e produção para NFC-e/NF-e), `fiscal_prod_api_secret` (opcional), `fiscal_sandbox_api_key` (opcional/fallback) e `fiscal_sandbox_api_secret` (opcional).
- **Auditoria:** `atualizado_em`, `atualizado_por`.
*Colunas relacionadas adicionadas a `configuracoes_plataforma`:* `ambiente_global` (`'production'` | `'sandbox'`, sincronizado por trigger), `custo_emissao_nota_fiscal` (`NUMERIC(10,2) DEFAULT 0.10`), `valor_minimo_recarga_fiscal` (`NUMERIC(10,2) DEFAULT 10.00`), `fiscal_provedor` (`VARCHAR(40) DEFAULT 'inotafiscal'`), `fiscal_ambiente` (`'homologacao'` | `'producao'`, `DEFAULT 'homologacao'`) e `franquia_notas_mensal` (`INT4 DEFAULT 400`).

#### 40. `documentos_fiscais` (Notas Fiscais Eletrônicas — NFC-e / NF-e)
Criada em `20261221120000_modulo_fiscal_e_carteira_prepaga.sql` (zero colunas `JSONB`). Isolamento multi-tenant via RLS (`auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id)`).

| Coluna | Tipo | Restrições / Default | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | Identificador único do documento fiscal |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) | Vínculo multi-tenant |
| `pedido_id` | UUID | NOT NULL, FK -> pedidos(id) | Pedido de origem |
| `tipo_documento` | VARCHAR(10) | NOT NULL (`'NFCE'`, `'NFE'`) | Modelo fiscal emitido |
| `ambiente` | VARCHAR(20) | NOT NULL (`'homologacao'`, `'producao'`) | Ambiente SEFAZ da emissão |
| `numero` | INT4 | NOT NULL | Numeração sequencial do documento |
| `serie` | INT4 | NOT NULL | Série fiscal da loja |
| `chave_acesso` | VARCHAR(44) | NULL | Chave de acesso de 44 dígitos da SEFAZ |
| `protocolo_autorizacao` | VARCHAR(50) | NULL | Protocolo retornado pela SEFAZ |
| `codigo_status_sefaz` | VARCHAR(10) | NULL | Código cStat da SEFAZ |
| `status` | VARCHAR(20) | NOT NULL DEFAULT `'processando'` | `'processando'`, `'autorizada'`, `'rejeitada'`, `'cancelada'` ou `'erro'` |
| `motivo_status` | TEXT | NULL | Mensagem descritiva do retorno |
| `valor_total` | NUMERIC(12,2) | NOT NULL | Valor total da nota |
| `xml_url` / `danfe_pdf_url` / `qrcode_url` | TEXT | NULL | Links para XML autorizado, PDF do DANFE e QR Code |
| `emitido_em` / `cancelado_em` / `criado_em` | TIMESTAMPTZ | `criado_em` DEFAULT NOW() | Carimbos de emissão, cancelamento e criação |

*Índices:* `idx_documentos_fiscais_loja_criado` `(loja_id, criado_em DESC)`, `idx_documentos_fiscais_pedido` `(pedido_id)` e `idx_documentos_fiscais_chave` `(chave_acesso)`.

#### 41. `loja_fiscal_transacoes` (Ledger Auditável da Carteira Fiscal Pré-Paga)
Espelha a estrutura de `loja_whatsapp_transacoes`, sem colunas `JSONB`, com RLS `auth.uid() IS NOT NULL AND public.usuario_pertence_loja(loja_id)`.

| Coluna | Tipo | Restrições / Default | Descrição |
| :--- | :--- | :--- | :--- |
| `id` | UUID | PK, DEFAULT gen_random_uuid() | ID do lançamento |
| `loja_id` | UUID | NOT NULL, FK -> lojas(id) | Vínculo multi-tenant |
| `usuario_id` | UUID | NULL, FK | Operador responsável (quando aplicável) |
| `documento_fiscal_id` | UUID | NULL, FK -> documentos_fiscais(id) | Nota vinculada ao consumo/estorno |
| `tipo` | VARCHAR(25) | NOT NULL | `'recarga_pix'`, `'consumo_nfce'`, `'consumo_nfe'` ou `'estorno'` |
| `valor` | NUMERIC(12,2) | NOT NULL | Valor do crédito ou débito |
| `saldo_anterior` / `saldo_posterior` | NUMERIC(12,2) | NOT NULL | Rastreabilidade contábil do saldo |
| `mp_payment_id` | TEXT | UNIQUE NULL | Chave de idempotência do pagamento Mercado Pago |
| `status_pagamento` | VARCHAR(25) | NOT NULL DEFAULT `'concluido'` | `'pendente'`, `'concluido'` ou `'cancelado'` |
| `descricao` | TEXT | NOT NULL | Histórico legível da movimentação |
| `criado_em` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | Carimbo de criação |

*Índices:* `idx_loja_fiscal_transacoes_loja_criado` `(loja_id, criado_em DESC)` e `idx_loja_fiscal_transacoes_mp_payment` `(mp_payment_id)`.

*Colunas fiscais e operacionais recentes adicionadas a tabelas existentes:*
- **`public.lojas`:** `aceita_pagamento_na_entrega` (`BOOLEAN NOT NULL DEFAULT false`, alterado para `false` em novas lojas preservando registros existentes — `20261221104000_set_default_false_aceita_pagamento_na_entrega_lojas.sql`), `modulo_fiscal_ativo` (`BOOLEAN DEFAULT false`), `fiscal_saldo` (`NUMERIC(12,2) DEFAULT 0.00`), `fiscal_alerta_saldo_baixo` (`NUMERIC(10,2) DEFAULT 2.00`), `inscricao_estadual`, `regime_tributario` (`DEFAULT 'simples_nacional'`), `certificado_digital_storage_path`, `certificado_senha_criptografada`, `certificado_validade`, `csc_token_id`, `csc_codigo`, `serie_nfce` / `ultimo_numero_nfce`, `serie_nfe` / `ultimo_numero_nfe` e `aliquota_simples_padrao`.
- **`public.produtos`:** `ncm`, `cest`, `origem_mercadoria` (`INT2 DEFAULT 0`), `cfop_padrao` (`DEFAULT '5102'`), `csosn_padrao` (`DEFAULT '102'`) e `unidade_tributavel` (`DEFAULT 'UN'`).
- **`public.clientes`:** `inscricao_estadual`, `indicador_ie` (`INT2 DEFAULT 9`, `CHECK` em `1`, `2`, `9`) e `atualizado_em` (`TIMESTAMPTZ DEFAULT NOW()`, adicionado para consistência com `salvar_cliente_catalogo` — `20261229183000`).
- **`public.agendamentos_servicos` & `public.pedidos`:** coluna `catalogo_sessao_id` (`UUID NULL`, indexada) para suporte a pré-reservas temporárias de 5 minutos por sessão do Catálogo Online / Rubi IA (`20261223150000`).
- **`public.feedbacks_sistema`** (*Nova — `20261224200500_feedbacks_sistema.sql`*): modelagem relacional pura (sem JSONB) para a Central de Feedbacks com IA exclusiva para usuários autenticados. Colunas: `id`, `loja_id`, `usuario_id`, `origem` (`'sistema_desktop' | 'sistema_mobile' | 'chat_rubi' | 'chat_ajuda'`), `tipo` (`'erro' | 'sugestao' | 'elogio'`), `prioridade` (`'critica' | 'alta' | 'media' | 'baixa'`), `status` (`'novo' | 'em_analise' | 'resolvido' | 'arquivado'`), `titulo_resumo`, `mensagem_usuario`, `resposta_ia`, `rota_url`, `dispositivo_info`, `observacoes_admin`, `resolvido_em`, `criado_em`, `atualizado_em`. RLS: `anon` revogado; `INSERT` por `usuario_pertence_loja(loja_id)`; `SELECT` por `usuario_pertence_loja(loja_id) OR eh_super_admin_plataforma()`; `UPDATE`/`DELETE` restritos a `eh_super_admin_plataforma()`.
- **Storage Privado:** Bucket `certificados-fiscais` (`public = false`, limite de 5 MB, arquivos `.pfx`/`.p12`), com política `certificados_fiscais_insert_loja` permitindo `INSERT` autenticado apenas na pasta `<loja_id>/` da própria loja e leitura (`SELECT`) restrita a `service_role`.

### 3.3 Triggers, Automações e Segurança no Banco (RLS)
1. **Baixa e Reajuste Automático de Estoque (`fn_atualizar_estoque_pedido`):**
   - Disparado em `AFTER INSERT` na tabela `itens_pedido`.
   - Se o item possuir `variacao_id`, deduz automaticamente de `variacoes_produto`.
   - Se o item for simples, deduz de `produtos`.
   - Se o produto for um kit/combo (`eh_combo = true`), consulta `itens_combo` e deduz o estoque dos produtos filhos proporcionalmente.
2. **Estorno de Estoque em Cancelamento (`trg_cancelar_pedido_estornar_estoque`):**
   - Disparado em `AFTER UPDATE` na tabela `pedidos` quando `status` muda para `cancelado`. Estorna instantaneamente as quantidades dos itens de volta aos seus respectivos produtos ou variações.
3. **Cancelamento em Cascata de Agendamentos (`trg_cancelar_agendamentos_ao_cancelar_pedido` / `fn_cancelar_agendamentos_ao_cancelar_pedido`):**
   - Disparado em `AFTER UPDATE OF status` na tabela `pedidos` quando `NEW.status = 'cancelado'` e `OLD.status IS DISTINCT FROM 'cancelado'`.
   - Cancela automaticamente os registros ativos em `agendamentos_servicos` (`requer_acao_gerencia = false`, `cancelado_em`, `motivo_cancelamento`) e suas etapas em `agendamento_alocacoes_equipe` (`status_alocacao = 'cancelado'`) vinculados ao pedido e à mesma `loja_id`.
4. **Auditoria Automática de Transição de Status (`fn_auditar_transicao_status_pedidos`):**
   - Disparado em `AFTER UPDATE` na tabela `pedidos` quando `OLD.status IS DISTINCT FROM NEW.status`.
   - Previne duplicidade com janela de idempotência defensiva (3 segundos).
   - Registra automaticamente o evento na tabela `historico_pedidos` contendo `status_anterior`, `status_novo`, `motivo`, transportadora/app envolvido e descrição humana detalhada.
5. **Sincronização de Regime de Caixa (`fn_sincronizar_data_pagamento_pedido`, `fn_preencher_data_pagamento_item` & `fn_sincronizar_pedido_apos_pagamento`):**
   - Mantém `pedidos.data_pagamento` e `pagamentos_pedido.data_pagamento` sincronizados automaticamente nas quitações em tempo real (limpando em pedidos `aguardando_pagamento`, `aguardando_pesagem` ou `cancelado`).
   - Alimenta as RPCs `obter_metricas_cockpit_f1` e `obter_metricas_cockpit` com apuração financeira por data efetiva de recebimento.
6. **Segurança de Senhas e Criação de Operadores (`fn_garantir_bcrypt_senha_hash_usuario`, `validar_senha_colaborador`, `atualizar_senha_hash_colaborador` & `criar_usuario_operador`):**
   - Garante criptografia automática com `pgcrypto` (`bcrypt`) em `usuarios_loja.senha_hash` via trigger e permite criação/autenticação de operadores sem dependência obrigatória de conta `auth.users`.
7. **Funções Security Definer & Utilitários de Banco:**
   - `public.normalizar_telefone_com_ddi(tel TEXT)`: Função `IMMUTABLE` que sanitiza caracteres não-dígito e adiciona o DDI nacional 55 determinístico para telefones com 10 e 11 dígitos.
   - `public.usuario_pertence_loja(p_loja_id UUID)`: Valida em tempo real se `auth.uid()` possui vínculo ativo com a loja solicitada.
   - `public.eh_gerente_ou_admin(p_loja_id UUID)`: Valida se o usuário tem privilégio gerencial para visualizar relatórios ou alterar parâmetros globais.
   - `public.rpc_listar_catalogo_protegido(...)`, `public.rpc_criar_pedido_catalogo_seguro(...)`, `public.rpc_autenticar_cliente_catalogo(...)` e `public.rpc_registrar_comprovante_pedido_catalogo(...)`: RPCs Zero-Trust para operação pública do Catálogo Online sem exposição direta de colunas internas/custos.
   - `public.obter_pedido_para_pagamento_catalogo(p_pedido_id UUID, p_slug_catalogo VARCHAR)`: RPC com `SECURITY DEFINER` liberada para `anon` e `authenticated`, retornando de forma segura e higienizada os dados do pedido pesado, itens (quantidades solicitadas e pesos aferidos na balança) e dados da caderneta com validação estrita de tenant (`loja_id`).
   - `public.debitar_saldo_whatsapp_atomico(...)`: RPC com bloqueio pessimista (`SELECT ... FOR UPDATE`) que abate a tarifa de disparo do saldo pré-pago e insere o evento no ledger auditável `loja_whatsapp_transacoes`.
   - `public.creditar_recarga_whatsapp_atomico(...)`: RPC idempotente invocada via webhook do Mercado Pago para creditar saldo e ativar automações após aprovação de recarga Pix.
   - `public.processar_pedido_shopee_atomico(...)`: RPC idempotente por `(loja_id, shopee_order_sn)` para ingestão de vendas da Shopee com baixa física de estoque.
   - `public.obter_dados_cockpit_area_hubi(...)`, `public.admin_atualizar_dados_loja(...)` e `public.ativar_assinatura_loja_manual(...)`: RPCs exclusivas do Super Admin para operação do Cockpit Área HUBI.
   - `public.eh_super_admin_plataforma()`: Valida de forma centralizada se o usuário autenticado pertence à lista/critério de Super Admin da plataforma, protegendo a leitura e escrita em `plataforma_credenciais_privadas` e RPCs administrativas.
   - `trg_sincronizar_ambiente_global_plataforma` / `public.sincronizar_ambiente_global_plataforma()`: Mantém `configuracoes_plataforma.ambiente_global` (`'production'` | `'sandbox'`) sincronizado em mutações administrativas.
   - `public.debitar_saldo_fiscal_atomico(p_loja_id, p_valor_tarifa, p_tipo, p_descricao, p_documento_fiscal_id, p_usuario_id)`: RPC exclusiva de `service_role` com bloqueio pessimista (`SELECT ... FOR UPDATE`) para debitar a carteira fiscal apenas após autorização efetiva em produção.
   - `public.creditar_recarga_fiscal_atomico(p_loja_id, p_valor_recarga, p_mp_payment_id, p_transacao_id)`: RPC exclusiva de `service_role`, idempotente por `mp_payment_id`, invocada pelo webhook `hubi-webhook-mp` para creditar recargas Pix fiscais.
   - `public.obter_monitor_fiscal_area_hubi(p_mes_inicio, p_mes_fim)`: RPC protegida por `eh_super_admin_plataforma()` que retorna o consolidado mensal de notas autorizadas e receita de recargas fiscais para o Cockpit Área HUBI.
   - `public.normalizar_celular_brasil_13(tel TEXT)` e `public.telefone_corresponde_celular_13(tel_armazenado TEXT, tel_13 TEXT)` (`20261222181000`): validação estrita de celular brasileiro no formato canônico de 13 dígitos (`55 + DDD + 9 + 8 dígitos`), corrigindo o loop de DDI duplicado (preservando DDD 55) e mantendo compatibilidade somente de leitura para cadastros legados de 12 dígitos.
   - `public.criar_link_mercado_pago(...)` (`20261222185000`): preenche `back_urls` sempre e envia `auto_return = 'approved'` **somente** quando `back_urls.success` usa HTTPS, prevenindo erro HTTP 400 (`invalid_auto_return`).
   - `public.obter_horarios_ocupados_profissional(...)` (`20261223120000`): alinhada ao fuso `'America/Fortaleza'`, unificando checagem de agendamentos ativos, pré-reservas não expiradas (`status_agendamento = 'pre_agendado' AND expira_em > NOW()`), alocações de equipe e bloqueios ativos.
   - `public.fn_normalizar_nome_busca`, `public.fn_chave_fonetica_nome`, `public.fn_similaridade_bigrama_nome`, `public.fn_endereco_cliente_corresponde`, `public.rpc_buscar_clientes_por_nome_agendamento` e `public.rpc_criar_pre_cadastro_acompanhante` (`20261223130000` & `20261223170000`): índice não-único case-insensitive `idx_clientes_loja_nome_lower` e busca fonética/aproximada de clientes e acompanhantes (terceiros) para Rubi IA e WhatsApp.
   - `public.rpc_pre_reservar_horario_catalogo`, `public.rpc_renovar_pre_reserva_catalogo`, `public.rpc_pre_reservar_produto_catalogo`, `public.rpc_confirmar_pre_reserva_agendamento_catalogo` e `public.rpc_obter_pre_reserva_ativa_catalogo` (`20261223150000` & `20261229203000`): pré-reserva atômica com TTL de 5 minutos por sessão do Catálogo Online / Rubi IA (`origem = 'catalogo_online'`, compatível com `pedidos_origem_check`).
   - `public.rpc_criar_pedido_catalogo_seguro(...)` (`20261226220000` & `20261231181500`): suporte a unidades aferíveis (`KG`, `G`, `L`, `ML`, `M`, `CM`) e correção de `pedidos.subtotal_produtos` em pedidos híbridos (somando apenas `tipo_item <> 'servico'`).
   - `public.fn_atualizar_timestamp_feedbacks_sistema()` & `trg_atualizar_feedbacks_sistema_timestamp` (`20261224200500`): mantém `feedbacks_sistema.atualizado_em` atualizado automaticamente.
   - `public.expurgar_sistema_logs_antigos()` (`20261231170600`): política diferenciada de retenção (`INFO`/`WARN`: 30 dias; `ERROR`/`FATAL`: 60 dias) agendada diariamente via `pg_cron` às 06:00 UTC (03:00 BRT), com execução restrita a `service_role`.

---

## 4. MÓDULOS E FLUXOS OPERACIONAIS EXISTENTES

### 4.1 Fluxo do PDV (Frente de Caixa e Fechamento)
O fluxo de frente de caixa é orquestrado por `PosCheckout.tsx` em sincronia direta com `CartContext.tsx` e `pricingEngine.ts`:

```mermaid
sequenceDiagram
    autonumber
    actor Operador as Operador do PDV
    participant PDV as PosCheckout UI
    participant Cart as CartContext
    participant Engine as pricingEngine
    participant Supa as Supabase DB
    participant Print as PrintService

    Operador->>PDV: Digita nome / Escaneia código de barras
    PDV->>Cart: adicionarItem(produto, variacao, qtd)
    Cart->>Engine: avaliarNivelCarrinho(itens)
    Engine-->>Cart: Retorna tabela ativa (Varejo / Atacado / Autoatacado)
    Cart-->>PDV: Atualiza totais, descontos automáticos e subtotais
    Operador->>PDV: Seleciona Entrega/Retirada e Formas de Pagamento
    Operador->>PDV: Clica em "Concluir Venda (F10)"
    PDV->>Supa: Inicia inserção em 'pedidos'
    PDV->>Supa: Insere linhas em 'itens_pedido' (Trigger baixa estoque)
    PDV->>Supa: Insere 'pedido_entregas' (se entrega ou retirada)
    PDV->>Supa: Insere 'pagamentos_pedido' (Split de pagamentos)
    PDV->>Supa: Insere movimentação na 'sessoes_caixa' ativa
    PDV->>Print: Dispara impressão (ESC/POS 58/80mm ou Recibo Digital)
    PDV->>Cart: limparCarrinho()
```

1. **Adição de Itens:** Os itens são adicionados por código de barras ou seleção rápida. Se o produto possuir variações, abre o seletor modal com os saldos individuais de cada variação.
2. **Motor de Precificação Dinâmica:** O `CartContext` submete os itens ao `pricingEngine.ts`. Se a quantidade somada atingir as regras de atacado (ex: 6+ un) ou autoatacado (ex: 24+ un), os preços unitários são rebaixados instantaneamente para a respectiva tabela, notificando o operador na tela.
3. **Entrega e Logística no PDV:** O componente `ShippingFulfillmentSelector` permite selecionar Retirada no Balcão ou Entrega (cotando Uber Direct ou Melhor Envio caso o lojista utilize entregadores externos).
4. **Finalização e Split de Pagamentos:** O operador pode dividir o pagamento entre múltiplas formas (ex: R$ 50,00 no PIX e R$ 100,00 no Cartão de Crédito). Se houver fiado, o sistema valida se o cliente possui crédito disponível (`limite_credito - saldo_devedor_fiado`).
5. **Persistência Transacional:** O PDV salva os registros em `pedidos`, `itens_pedido`, `pagamentos_pedido` e `pedido_entregas`, atualizando o caixa aberto e disparando o modal de impressão.

### 4.2 Fluxo de Edição de Pedidos Pendentes
A edição de pedidos pendentes permite corrigir quantidades, trocar variações, alterar o endereço de entrega, renegociar descontos ou modificar a forma de pagamento sem precisar cancelar o pedido original:
1. **Ponto de Entrada:** Na tela de Gestão de Pedidos (`PedidosLista.tsx` ou `PedidosListaMobile.tsx`), ao selecionar um pedido com status editável (`pendente`, `confirmado`, etc.), o operador clica em **"Editar Pedido"**.
2. **Carga no Estado Global:** O método `carregarPedidoParaEdicao(pedido)` do `CartContext` busca os dados completos do pedido no Supabase (incluindo seus itens, pagamentos previstos e dados de entrega em `pedido_entregas`).
3. **Modo Edição no PDV:** O operador é redirecionado para o PDV (`/pos`), que entra visualmente em modo de edição com um banner superior informativo. Os itens do pedido aparecem no carrinho com suas respectivas tabelas e descontos originais.
4. **Ajustes e Recálculo:** O operador pode adicionar novos produtos, remover itens, alterar quantidades ou renegociar o frete.
5. **Persistência e Histórico:** Ao salvar:
   - Os itens antigos são comparados e sincronizados na tabela `itens_pedido` (com o trigger do banco ajustando o saldo de estoque com base na diferença delta).
   - O registro do pedido na tabela `pedidos` é atualizado com os novos totais (`subtotal_produtos`, `valor_frete`, `valor_total`, `atualizado_por`).
   - A tabela `pedido_entregas` é atualizada com o novo endereço e frete.
   - Um evento do tipo `pedido_editado` é gravado na tabela `historico_pedidos`.

### 4.3 Fluxo do Catálogo Online Integrado
O catálogo online (`CatalogoPublico.tsx`) é a frente de vendas digital pública:
1. **Identificação da Loja:** A aplicação lê o parâmetro da rota (`/catalog/:slug`) e realiza a busca pública na tabela `lojas` filtrando por `slug_catalogo` e `aceita_pedidos_online = true`. Carrega as configurações logísticas relacionais (`loja_shipping_configs`) contendo as flags `retirada_balcao_ativa`, `frete_gratis_ativo` e `frete_gratis_valor_minimo`.
2. **Navegação, Enquadramento 3:4 e Visão Dedicada de Produto (Estilo E-Commerce Salvatore):**
   - Os produtos com `exibir_catalogo = true` e `ativo = true` são carregados via projeções explícitas seguras (`SELECT_PRODUTO_CATALOGO_COM_VARIACOES` / `rpc_listar_catalogo_protegido`).
   - Os cards da vitrine principal e listagens por categoria utilizam contêiner `aspect-[3/4]` com `object-contain` e fundo neutro (`bg-slate-100` / `bg-slate-900/60`), exibindo peças verticais inteiras sem cortes.
   - **Visão Focada do Produto (`ModalDetalhesProdutoCatalogo.tsx` em modo página dedicada):** Todo clique em produto da vitrine (foto, título, botão de olho ou adicionar em itens com variações) abre a visão de página completa dentro da área principal do catálogo abaixo do cabeçalho da loja (sem overlay escuro nem modal estreito), com botão claro para voltar para a vitrine (integrado ao `useRegisterOverlay` para suporte ao botão Voltar do navegador).
     - **Desktop (2 colunas largas) & Mobile (empilhado):** Galeria com coluna vertical de miniaturas à esquerda e imagem principal `aspect-[3/4]` com `object-contain` à direita.
     - **Variações Separadas por Eixo e Foto por Variação (`variacoes_produto.imagem_url`):** No cadastro (`ProdutoCadastro.tsx` e `ProdutosMobile.tsx`), o seletor compacto `SeletorFotoVariacao` fica junto às opções do eixo correspondente: em grades de 1 eixo, ao lado de cada opção do Nível 1; em grades de 2 eixos, na faixa `"Foto por opção de [RÓTULO 2] (opcional)"` abaixo dos chips do Nível 2, propagando automaticamente `imagem_url` para todas as combinações daquela mesma opção sem poluir a tabela de combinações. Na visão do catálogo, o **Eixo 1** (ex: Tamanho) exibe botões quadrados limpos desabilitando tamanhos esgotados na cor ativa, enquanto o **Eixo 2** (ex: Cores) exibe miniaturas visuais (`w-16 h-20`) com a foto de cada cor que troca instantaneamente a imagem principal da galeria ao ser clicada.
3. **Carrinho Persistente e Termômetro de Frete Grátis:**
   - Os itens do carrinho são sincronizados no `sessionStorage` do navegador para garantir que o cliente não perca suas escolhas em caso de recarregamento.
   - Na gaveta lateral (`CartDrawer.tsx`), se `frete_gratis_ativo = true` e `frete_gratis_valor_minimo > 0`, é renderizada a barra de progresso dinâmica em tempo real:
     - Enquanto o subtotal for inferior à meta, exibe a barra percentual e o saldo faltante (*"Faltam R$ XX,XX para você ganhar Frete Grátis"*).
     - Ao atingir ou superar a meta, exibe o selo comemorativo *"Parabéns! Você ganhou Frete Grátis!"* com a barra preenchida em 100%.
4. **Cálculo de Frete e Seleção de Modalidade (`ShippingFulfillmentSelector.tsx`):**
   - **Respeito à Flag de Retirada na Loja:** A opção/aba "Retirar na Loja" só é renderizada se `retirada_balcao_ativa` (ou `retirada_loja_ativa`) for `true`. Se a loja desativar essa opção nas configurações, a interface oculta a aba e força o atendimento estritamente como "Entrega a Domicílio".
   - **Aplicação e Exibição do Frete Grátis:**
     - Ao atingir a meta, a opção mais econômica cotada (ex: PAC, Jadlog econômico ou Uber Direct local) **é mantida na lista e convertida em opção gratuita** com valor `R$ 0,00`, exibindo o valor original riscado e badge verde destacada: `~~R$ 21,50~~ GRÁTIS`.
     - As demais modalidades mais rápidas (ex: Sedex) recebem um desconto de upgrade igual ao valor da modalidade econômica subsidiada pela loja.
     - A opção gratuita vem pré-selecionada por padrão.
   - **Múltiplos Endereços Secundários e Validação de Duplicidade:**
     - O cliente pode gerenciar seus endereços de entrega via `ModalEscolherOutroEndereco.tsx`.
     - O cliente pode cadastrar quantos endereços secundários distintos desejar (armazenados via `INSERT` relacional puro na tabela `cliente_enderecos`).
     - **Validação contra duplicidade:** O sistema impede cadastros redundantes se já houver um endereço na lista com o mesmo CEP e Número (e complemento se existente), emitindo aviso claro: *"Este endereço já está cadastrado na sua lista."*.
     - Ao cadastrar um novo endereço, o modal confirma a seleção, fecha automaticamente e dispara o recálculo imediato de cotação para o novo destino, sem reverter para o endereço principal ao re-renderizar.
5. **Identificação e Gestão de Dados Cadastrais (`ModalMeusDadosCliente.tsx`):**
   - Modal com abas para dados pessoais (Nome, WhatsApp, E-mail) e gestão de múltiplos endereços de entrega com validação em tempo real.
   - Sincronização automática com a sessão do cliente no catálogo e histórico de compras.
6. **Fechamento e Liquidação Desacoplada v2.0 (`ModalPagamentoFechamentoCatalogo.tsx` & `ModalEscolhaPagamento.tsx`):**
   - Em conformidade com o `atomic-execution-protocol`, a experiência de fechamento do catálogo online é 100% isolada da frente de caixa física do PDV.
   - **Opções de Liquidação Suportadas:**
     - *Pix Dinâmico Mercado Pago:* Geração de cobrança com QR Code na tela e código Copia e Cola. Assinatura ativa no canal WebSocket (`supabase.channel`) detecta a liquidação via webhook em tempo real e avança a interface automaticamente para o estado de sucesso.
     - *Pix Direto da Loja (EMV BR Code):* Geração com o utilitário nativo `pixUtils.ts`, formatando código Copia e Cola oficial com chave Pix, identificador do pedido e checksum CRC-16.
     - *Caderneta de Mercadinho:* Para clientes autorizados (`permite_caderneta = true`), permite debitar o valor do pedido na conta corrente mensal com validação de saldo disponível.
     - *Pagamento Presencial:* Dinheiro (com cálculo de troco) ou Cartão de Débito/Crédito na maquininha móvel na entrega/retirada.
   - **Retenção de Pagamento para Itens por Quilo (`lojas.exigir_pesagem_previa_pagamento = true`):** Quando o carrinho possui produtos pesáveis (`tipo_unidade = 'kg'`), a emissão de cobrança imediata é retida, marcando `status_pagamento = 'aguardando_pesagem'`. O cliente recebe notificação orientando que a loja aferirá o peso na balança antes do envio do link definitivo de pagamento.
   - O pedido é gravado na tabela `pedidos` com `origem = 'catalogo_online'` e itens em `itens_pedido`, despachando notificação formatada para o WhatsApp do lojista via `https://wa.me/...`.

### 4.4 Sistema de Autenticação e Isolamento Multi-tenant
1. **Sessão do Usuário:** O `AuthContext.tsx` gerencia a conexão com o Supabase Auth (`auth.users`). Ao efetuar login, o sistema busca na tabela `usuarios_loja` quais são as lojas vinculadas àquele e-mail ou UID.
2. **Seleção e Troca de Loja:** Em estabelecimentos com múltiplos operadores ou lojistas com filiais, o sistema permite alternar a loja ativa. O ID da loja selecionada é persistido em `localStorage` (`hubi_active_loja_id`).
3. **Validação Mandatória:** Em 100% das chamadas e hooks do sistema, toda operação de busca (`select`), inserção (`insert`), atualização (`update`) ou exclusão (`delete`) inclui explicitamente a cláusula `.eq('loja_id', loja.id)`.
4. **Proteção no Banco via Row Level Security (RLS):** Mesmo que um cliente web mal-intencionado altere o código no navegador, as políticas de segurança do PostgreSQL barram qualquer leitura ou mutação em registros cujo `loja_id` não corresponda às permissões validadas pela função `usuario_pertence_loja()`.

### 4.5 Fluxo de Despacho Manual e Rastreamento dos Correios (PAC e SEDEX)
Nos casos em que a postagem da encomenda é realizada diretamente no balcão de uma agência dos Correios (fora da emissão de etiquetas pelo Melhor Envio):
1. **Modal de Despacho de Pedido (`ModalDespacharPedido.tsx`):**
   - Ao selecionar a opção **Correios**, a interface exige a seleção explícita do serviço correspondente: **PAC** ou **SEDEX**.
   - **Crítica e Validação Estrita de Código SRO:** O botão de confirmação (*"Confirmar e Concluir"*) permanece bloqueado/desabilitado até que o operador digite um código de rastreamento válido no formato padrão dos Correios (13 caracteres: 2 letras de serviço + 9 dígitos com dígito verificador ponderado módulo 11 + sufixo de país `BR`).
   - O sistema valida a compatibilidade entre o serviço escolhido e os prefixos homologados dos Correios (ex: `PB`, `PM`, `AP`, `PE`, `PL` para PAC; `SB`, `SI`, `SP`, `SM`, `SX`, `SL`, `SZ` para SEDEX), exibindo dicas contextuais em tempo real e mensagens de erro específicas em `pt-BR`.
2. **Nomenclatura Padronizada:**
   - Toda referência ao frete na gestão de pedidos (`PedidosLista.tsx`, `PedidosListaMobile.tsx`), no modal de detalhes do pedido, no modal de recibo (`ReciboPedidoModal.tsx`) e na impressão térmica/digital (`printService.ts`) adota a nomenclatura oficial unificada: `Correios (PAC)` ou `Correios (SEDEX)`.
3. **Isolamento de Botões de Ação por Modalidade:**
   - No card de Logística e Despacho dos detalhes do pedido, botões exclusivos de entregas sob demanda (*"Acompanhar motorista no mapa ao vivo"* ou *"Copiar link de acompanhamento Uber"*) são suprimidos quando o envio for Correios.
   - É exibido com destaque o botão dedicado **"Rastrear Envio nos Correios"**.
4. **Modal de Rastreamento Avançado (`ModalRastreioPedido.tsx`):**
   - Apresenta stepper progressivo com todas as etapas operacionais (Pedido Confirmado, Etiqueta Emitida, Objeto Postado, Em Trânsito, Saiu para Entrega e Objeto Entregue).
   - Renderiza o **Histórico Detalhado de Movimentações**, listando cronologicamente os eventos reais dos Correios com carimbo de data/hora, cidades de origem/destino e unidades operacionais.
   - Fornece botão de acesso direto ao Portal Oficial dos Correios e compartilhamento formatado para o WhatsApp do cliente.

### 4.6 Arquitetura de Despacho Manual e Rastreamento Multimodal
Para atender a cenários onde a operação logística é executada manualmente pelo lojista ou equipe de expedição, o sistema conta com suporte a 4 modalidades estritas de despacho manual:

1. **Quatro Modalidades Estritas Homologadas:**
   - **Correios (PAC e SEDEX):** Validação estrita do código de rastreamento oficial de 13 dígitos com crítica de prefixo cruzada e dígito verificador ponderado.
   - **Aplicativo de Corrida (`app_entrega`):** Select dinâmico conectado à tabela relacional `apps_entrega` (ex: Uber Flash, 99 Entregas, Lalamove, Borzo). Entrada para o **Código da Corrida** e Link de Acompanhamento ao Vivo (sem exigência restritiva de PIN numérico).
   - **Transportadora Privada (`transportadora`):** Select dinâmico conectado à tabela relacional `transportadoras` (ex: Jadlog, Total Express, Braspress, Loggi Cargas), campo para Código de Rastreio/CTE e Valor do Frete.
   - **Frete Próprio (`frota_propria` / `motoboy`):** Informações do entregador responsável (nome completo) e canal de contato (telefone/WhatsApp).

2. **Governança Estrita de Botões de Rastreio (`ModalRastreioPedido.tsx`):**
   - **Exclusividade do Melhor Rastreio:** O botão `[ Melhor Rastreio ]` **só é exibido se `pedido_entregas.provedor === 'melhor_envio'`**.
   - **Transportadoras Cadastradas:**
     - Quando o pedido for despachado via transportadora manual (`transportadora_id`), o modal interpola dinamicamente o código de rastreio informado no placeholder `{{codigo}}` da coluna `url_rastreio` cadastrada, gerando o botão `[ Rastrear na {Nome da Transportadora} ]`.
     - Caso não haja código ou URL de rastreio mas a transportadora possua site institucional (`site`), disponibiliza o botão `[ Site da Transportadora ]`.
     - Se houver WhatsApp de suporte da transportadora (`whatsapp`), exibe atalho direto para atendimento.
     - **Nunca exibe o botão do Melhor Rastreio** para transportadoras manuais.
   - **Correios Manual (Balcão):** Exibe exclusivamente o botão `[ Ver no Portal dos Correios ]`.
   - **Uber Direct e Apps de Corrida:** Exibe exclusivamente botões nativos para o link da corrida ao vivo (`[ Acompanhar Motorista Uber ]` ou `[ Acompanhar Corrida ]`).

3. **Gerenciamento em Configurações de Frete (`ShippingSettingsScreen.tsx`):**
   - **Seção 7 (Aplicativos de Corrida):** CRUD completo da tabela `apps_entrega` (listagem, inclusão, edição, exclusão e toggle de status ativo/inativo).
   - **Seção 8 (Transportadoras Privadas & Cargas):** CRUD completo da tabela `transportadoras` (listagem, inclusão com suporte ao placeholder `{{codigo}}` na URL de rastreio, edição, exclusão e toggle de ativação).
   - **Eliminação de Redundâncias:** A antiga opção duplicada *"Trabalho com entregas"* na tela `ConfiguracoesLoja.tsx` foi removida em favor da centralização unificada em `ShippingSettingsScreen.tsx`.

### 4.7 Módulo Cockpit Executivo F1 & Gestão de Metas da Loja
O Cockpit Executivo F1 é o centro de comando analítico da loja, projetado para oferecer telemetria em tempo real com visual inspirado em painéis esportivos de alta precisão (*Cockpit F1*):
1. **Velocímetros Analógicos de Alta Precisão (`CockpitGaugeF1.tsx`):**
   - Renderização vetorial dinâmica em SVG com agulha indicadora, arcos coloridos por faixa de tolerância (Vermelho para crítico, Amarelo para atenção e Esmeralda para meta atingida) e valor absoluto central.
   - 6 Métricas Vitais Monitoradas:
     1. **Faturamento Bruto:** Receita total acumulada no período selecionado vs. meta financeira.
     2. **Volume de Pedidos:** Quantidade total de vendas finalizadas vs. meta de operações.
     3. **Lucro Líquido Real:** Lucro apurado após dedução exata de CMV (Custo das Mercadorias Vendidas), taxas contratuais de cartões/gateways e despesas operacionais lançadas.
     4. **Ticket Médio:** Valor médio por venda vs. alvo comercial da loja.
     5. **Inadimplência Máxima:** Percentual de débitos fiado em atraso vs. teto tolerado de risco.
     6. **Giro de Estoque:** Velocidade de renovação do catálogo físico vs. índice ótimo.
2. **Drawer Analítico Profundo (`CockpitMetricDrawer.tsx`):**
   - Ao clicar em qualquer velocímetro, abre-se uma gaveta lateral com decomposição multidimensional:
     - *Por Canal:* Divisão de receita entre PDV Desktop, PDV Mobile e Catálogo Online.
     - *Por Meio de Pagamento:* Participação relativa de Dinheiro, PIX, Cartão de Crédito/Débito e Fiado.
     - *Por Faixa Horária:* Identificação dos horários de pico (madrugada, manhã, tarde, noite) para otimização de escalas de atendentes.
     - *DRE de Lucro Real:* Detalhamento em cascata (Faturamento - CMV - Taxas - Despesas = Lucro Real).
     - *Diagnóstico Jev / System One:* Análise textual sem alucinação gerada pelo serviço `dashboardJevService.ts` com alertas de gargalos e recomendações de ação.
3. **Parametrização de Metas (`ConfiguracoesMetas.tsx` & `loja_metas`):**
   - Interface gerencial para os gestores configurarem suas metas mensais/semanais. Caso a loja não tenha metas cadastradas, o sistema adota as constantes `METAS_PADRAO_LOJA` do `dashboardService.ts` com valores zerados (0.00).
   - *Experiência de Edição Fluida:* Inputs numéricos com suporte a campo vazio (`""`) para digitação natural com Backspace/Delete sem travamento forçado de zeros, auto-seleção no foco e coerção numérica sanitizada no `onBlur` e no submit.
   - *Persistência Resiliente:* Salvamento atômico prioritário via RPC `salvar_loja_metas_seguro` com verificação de segurança `public.usuario_pertence_loja`, eliminando erros 401 de PostgREST.

### 4.8 Módulo Área do Cliente e Onboarding no Catálogo Online
O Catálogo Virtual PWA conta com uma camada completa de fidelização e autoatendimento para o cliente final:
1. **Onboarding e Autenticação Criptográfica (`ModalOnboardingCliente.tsx` & `clienteCatalogoService.ts`):**
   - O cliente se identifica informando seu WhatsApp (telefone) e uma senha pessoal.
   - A senha é criptografada no próprio navegador utilizando a **Web Crypto API** nativa (`crypto.subtle.digest('SHA-256')`) com salt determinístico escopado por `loja_id`, garantindo que senhas em texto puro jamais transitem ou sejam gravadas desprotegidas no banco.
2. **Persistência Relacional da Sacola (`cliente_carrinho_itens`):**
   - Ao efetuar login, os itens selecionados na vitrine deixam de depender apenas do navegador local e são sincronizados na tabela `cliente_carrinho_itens` com índice único `(cliente_id, produto_id, variacao_id)`.
   - Se o cliente iniciar a compra no celular e depois abrir o catálogo no computador, seus produtos e quantidades são recuperados instantaneamente.
3. **Painel do Cliente e Histórico de Pedidos (`ModalPedidosCliente.tsx`):**
   - Exibe a lista completa de compras passadas com status em tempo real, transportadora utilizada e valor total.
   - Fornece botão de **"Comprar Novamente"** (adiciona todos os itens ao carrinho em 1 clique).
4. **Produtos Favoritos e Notificações (`cliente_favoritos` & `cliente_notificacoes`):**
   - O cliente pode salvar produtos com o ícone de coração (`ModalFavoritosCliente.tsx`), armazenando as escolhas na tabela relacional `cliente_favoritos`.
   - Central de notificações (`ModalNotificacoesCliente.tsx`) para receber avisos sobre status de entrega, promoções relâmpago e mensagens do lojista.

### 4.9 Fluxo Idempotente de Controle e Movimentação de Estoque (Fase 3)
A arquitetura de estoque do HUBI adota controle estritamente idempotente para prevenir saídas duplicadas ou furos de estoque em ambientes de alta concorrência:
1. **Flag de Baixa Idempotente (`pedidos.estoque_baixado`):**
   - A coluna booleana `estoque_baixado` atua como trava definitiva de estado.
   - O serviço centralizador `EstoquePedidoService.ts` inspeciona o estado atômico no banco:
     - Apenas quando o pedido transita para status que consomem estoque (`confirmado`, `em_separacao`, `enviado`, `concluido`) e `estoque_baixado === false`, é efetuada a saída física e a flag é alternada para `true`.
     - Caso uma chamada concorrente ou re-tentativa ocorra, a operação é imediatamente ignorada sem duplo decremento.
2. **Estorno Seguro em Cancelamentos:**
   - Ao cancelar um pedido, o estorno só é aplicado se `estoque_baixado === true`. Pedidos cancelados antes de terem estoque consumido não provocam acréscimo indevido de saldo.
3. **Ajuste Delta em Edições de Pedidos:**
   - Em alterações de quantidades de pedidos em andamento, o serviço calcula a diferença líquida ($\Delta = \text{qtd\_nova} - \text{qtd\_antiga}$), debitando ou creditando estritamente a variação.
4. **Auditoria Contínua (`movimentacoes_estoque`):**
   - Cada evento físico de saída, estorno, entrada de compra ou inventário gera uma linha imutável com `saldo_anterior`, `saldo_posterior`, `quantidade`, `tipo_movimentacao`, `motivo`, `pedido_id` e operador responsável.

### 4.10 Central Unificada de Importação e Exportação (Planilhas XLSX e Feeds)
Para facilitar migrações de sistemas legados e integrações com canais externos de marketing:
1. **Hub Centralizado (`CentralImportarExportar.tsx`):**
   - Interface unificada com abas especializadas para Catálogo de Produtos, Clientes, Histórico de Pedidos e Financeiro.
2. **Processamento em Lote com SheetJS (`xlsx`):**
   - **Produtos (`ImportarExportarProdutos.tsx` & `productImportExportService.ts`):** Suporte a produtos simples e variações com grade de 2 eixos, preços de atacado, código EAN e links de fotos.
   - **Clientes (`ImportarClientes.tsx` & `clientImportExportService.ts`):** Higienização automática de CPFs/telefones com DDD e importação com saldos de crediário fiado.
   - **Pedidos e Finanças (`financeExportService.ts` & `orderImportExportService.ts`):** Exportação de relatórios contábeis para conferência tributária.
3. **Geração de Feeds para Marketplaces (`feedExportService.ts`):**
   - Geração dinâmica de catálogo estruturado em formato compatível com **Google Shopping** (XML/RSS) e **Meta Catalog** (Facebook/Instagram Shops CSV), permitindo campanhas de anúncios sincronizadas com os preços e estoques da loja.

### 4.11 Módulo de Parâmetros Globais da Plataforma e Painel Super Admin
Para conferir flexibilidade operacional aos mantenedores da plataforma sem necessidade de constantes deploys de código ou migrations DDL:
1. **Tabela Singleton de Governança (`public.configuracoes_plataforma`):**
   - Registro exclusivo com `id = 1` centralizando a parametrização de negócio do HUBI.
   - Parâmetros administráveis: `dias_trial` (dias de degustação para novas lojas cadastradas), `valor_mensal_base` (R$ 49,90), `valor_anual_base` (R$ 598,80), `email_super_admin`, `whatsapp_suporte`, credenciais globais do Mercado Pago (`mp_ambiente`, `mp_public_key`, `mp_access_token`, `mp_webhook_secret`), metas executivas da plataforma (`meta_hubi_*`), `modo_manutencao` e `mensagem_manutencao`.
2. **Camada de Autorização Super Admin:**
   - E-mail mestre global definido como `5585997374372@hubi.app`.
   - Validação a nível de banco de dados via função de segurança `public.eh_super_admin_plataforma()`, que inspeciona o e-mail do usuário autenticado (`auth.jwt() ->> 'email'`).
   - Validação na camada de UI através de `usePermissions.ts` expondo a flag booleana `ehSuperAdmin`.
3. **Painel de Gestão `CardParametrosHubiAdmin.tsx` & Cockpit Área HUBI (`AreaHubiCockpit.tsx`):**
   - Embutido na aba "Geral" da tela `ConfiguracoesLoja.tsx` com renderização restrita exclusivamente ao Super Admin autenticado, além do painel executivo dedicado **Área HUBI** (`/area-hubi`).
   - Interface com formulário reativo para edição dos parâmetros comerciais, credenciais Mercado Pago (`billingConfigSchema.ts`), status de manutenção e WhatsApp de suporte, persistindo as alterações via `configuracoesPlataformaService.ts`.
4. **Propagação Dinâmica no Ecossistema:**
   - **Trial de Degustação:** O hook `useAssinaturaStatus.ts` consome `dias_trial` do banco de dados, calculando a vigência de cortesia com precisão a partir de `loja.criado_em` + dias de trial configurados.
   - **Tarja de Degustação (`BannerAssinaturaTop.tsx`):** Exibe contagem regressiva em tempo real ("Restam X dias"), layout centralizado horizontalmente com fundo vermelho sólido e tipografia 100% branca pura, exibindo os valores parametrizados e o botão de conversão rápida.
   - **Checkout do Mercado Pago:** A Edge Function `hubi-criar-assinatura-mp` consulta os valores de anuidade diretamente da tabela singleton antes de emitir preferências de pagamento.

### 4.12 Integração Nativa com Mercado Livre (OAuth 2.0, Estoque Local, Vínculo GDM e Expedição)
O HUBI oferece integração nativa e em tempo real com o ecossistema do **Mercado Livre**, unificando o controle de estoque físico e online, mapeamento de variações de grade e automação de expedição:
1. **Arquitetura de Conexão OAuth 2.0 Multi-Loja:**
   - **Iniciação de Vínculo (`CardConexaoMercadoLivre.tsx` & `mercadoLivreService.ts`):** O lojista clica em "Conectar com Mercado Livre". O sistema verifica a persistência da sessão no Supabase Auth com fallback via `supabase.auth.refreshSession()` e requisita uma URL de autorização à Edge Function `ml-oauth?action=authorize_url`.
   - **Segurança HMAC anti-CSRF:** A URL gerada inclui um token `state` criptograficamente assinado com HMAC-SHA256 (`ML_STATE_HMAC_SECRET`) contendo o `loja_id` e um timestamp de expiração (15 minutos).
   - **Callback Transacional Resiliente (`ml-oauth`):**
     - O Mercado Livre redireciona o lojista via `GET` com os parâmetros `code` e `state` na URL.
     - A Edge Function `ml-oauth` opera com `verify_jwt = false` e trata a rota de callback como PRIMEIRA prioridade sem exigir header `Authorization`.
     - Valida a autenticidade da assinatura HMAC e a vigência do `state`.
     - Executa a troca do `code` por `access_token` e `refresh_token` na API oficial (`POST https://api.mercadolibre.com/oauth/token`).
     - Consulta os dados do vendedor via `GET https://api.mercadolibre.com/users/me` para capturar `id`, `nickname` e `email`.
     - Persiste as credenciais em `public.marketplace_contas` utilizando `SUPABASE_SERVICE_ROLE_KEY` através de uma rotina defensiva à prova de concorrência (busca prévia por `loja_id`/`ml_user_id` seguida de `UPDATE` ou `INSERT`), contornando limitações de conflito de índices parciais.
     - Redireciona o lojista via HTTP 302 de volta para a aplicação em produção (`https://hubi-studio.ai.studio/config?ml_status=success`).
2. **Mapeamento de Anúncios e Vínculo de Estoque GDM (`ModalVincularAnuncioMl.tsx`):**
   - Permite consultar e listar anúncios ativos da conta conectada no Mercado Livre.
   - O lojista pode associar cada anúncio (`MLB...`) e sua respectiva variação a um produto simples ou variação de grade nativa do estoque do HUBI, gravando o mapeamento na tabela `public.marketplace_anuncios`.
3. **Sincronização de Estoque Push e Pull:**
   - **Push Local -> Mercado Livre (`ml-estoque-sync`):** Sempre que o estoque local sofre movimentação (venda no PDV físico, entrada de mercadorias ou inventário), a Edge Function `ml-estoque-sync` atualiza a quantidade disponível (`available_quantity`) no Mercado Livre via API REST, prevenindo rupturas ou vendas sem estoque.
4. **Ingestão Automatizada de Vendas e Baixa Atômica:**
   - **Fila de Webhooks (`ml-webhook` & `marketplace_pedidos_webhook`):** Notificações de novos pedidos (`orders_v2`) enviadas pelo Mercado Livre são enfileiradas na tabela de auditoria.
   - **RPC Atômica no PostgreSQL (`processar_pedido_mercado_livre_atomico`):**
     - Cria o pedido em `public.pedidos` com canal de venda `'mercadolivre'`.
     - Associa ou cadastra o cliente comprador com endereço de entrega.
     - Insere os itens vinculados em `public.itens_pedido`.
     - Decrementa o saldo físico com a trava idempotente `estoque_baixado = true`.
     - Registra a movimentação no histórico imutável de `public.movimentacoes_estoque`.
5. **Expedição e Emissão de Etiquetas de Envio:**
   - **Identificação Visual (`PedidosLista.tsx`):** Pedidos gerados pelo Mercado Livre recebem badge em amarelo e preto com a marca do marketplace e número do pedido externo.
   - **Impressão de Etiquetas Oficiais (`ml-etiquetas`):** Botão direto na listagem de pedidos que aciona a Edge Function `ml-etiquetas`. A função realiza proxy autenticado na API de Shipments do Mercado Livre (`/shipment_labels`) e entrega o PDF/ZPL pronto para impressão em impressoras térmicas (Zebra, Elgin) ou folhas A4 com etiquetas adesivas.

### 4.13 Módulo Caderneta de Mercadinho (Conta Corrente, Ciclo Mensal e Coexistência com Fiado)
O HUBI introduz a modalidade **Caderneta de Mercadinho**, desenhada especificamente para comércios de vizinhança e compras recorrentes, operando no modelo de conta corrente contínua com ciclo de fechamento mensal:
1. **Coexistência com o Fiado Tradicional:**
   - O Fiado clássico (com vencimento determinado a cada venda avulsa, ex: 15 ou 30 dias após a data da compra) permanece 100% ativo e independente.
   - A Caderneta opera em paralelo: cada compra adiciona saldo devedor a uma fatura única mensal acumulada, sem que cada item tenha vencimento próprio.
2. **Ciclos Flexíveis de Fechamento e Vencimento (Mensal, Quinzenal e Semanal):**
   - O cliente (ou padrão da loja via `lojas.ciclo_padrao_caderneta`) pode operar em ciclo **Mensal** (dia fixo `dia_vencimento_caderneta`), **Quinzenal** (`dia_vencimento_caderneta` + `dia_vencimento_2_caderneta`) ou **Semanal** (`dia_semana_caderneta` de 0 a 6).
   - Os utilitários `cadernetaCiclo.ts` e o serviço contábil `cadernetaService.ts` calculam automaticamente o ciclo de competência (`YYYY-MM`) e a data exata do próximo acerto, inclusive tratando viradas de mês e meses com 28/29/30 dias.
3. **Controle Hierárquico e Limite de Crédito:**
   - **Toggle Global da Loja:** Controlado em `lojas.caderneta_ativa` e configurável na tela de Parâmetros Gerais da Loja.
   - **Habilitação por Cliente:** O lojista define individualmente no cadastro do cliente se ele está apto (`permite_caderneta`), estipulando seu `limite_caderneta` (R$) e o `dia_vencimento_caderneta`.
4. **Ledger Contábil Normalizado (`caderneta_lancamentos`):**
   - Todas as transações são registradas com saldo anterior, valor e saldo posterior, garantindo auditoria estrita sem uso de colunas genéricas JSONB.
   - Tipos de lançamento: `'compra'` (origem PDV), `'pagamento'` (amortização/quitação parcial ou total) e `'estorno'` (cancelamento de venda).
5. **Experiência no PDV (Frente de Caixa):**
   - Na etapa de fechamento de pagamento (`PosCheckout.tsx`), caso o cliente tenha caderneta ativa, é exibida a forma de pagamento **Caderneta** acompanhada de card analítico com o limite total, saldo devedor atual e saldo disponível.
   - Validação preventiva: caso a compra exceda o limite disponível, o botão de finalização é bloqueado com alerta amigável.
6. **Experiência no Catálogo Online (Cliente Autenticado):**
   - Se a loja tiver o módulo ativo e o cliente logado tiver permissão ou débitos pendentes, é exibido o botão **"Caderneta"** na barra superior do catálogo (`CatalogoPublico.tsx`).
   - O cliente abre o modal [`ModalCadernetaClienteCatalogo.tsx`](file:///c:/Users/User/Documents/HUBI/src/components/ModalCadernetaClienteCatalogo.tsx) para consultar de forma transparente seu extrato cronológico de compras, pagamentos, total devido e limite disponível, além de botão direto para contato via WhatsApp.
7. **Painel do Lojista e Amortizações (`ModalExtratoCadernetaCliente.tsx` & `ClientesFiado.tsx`):**
   - Card analítico dedicado de topo na tela de Clientes com o total consolidado de débitos em caderneta.
   - Coluna de acesso rápido e filtro exclusivo `Caderneta`.
   - Modal com timeline de transações, filtros por status e submodal para registrar quitação parcial ou total com baixa na conta e envio de comprovante via WhatsApp.

### 4.14 Importação de Clientes em Lote (WhatsApp, Google Contatos e CSV) com Guia Passo a Passo
Módulo universal acessível diretamente na tela de Clientes (`ClientesFiado.tsx`) e na Central de Importação (`ImportarClientes.tsx`), permitindo ao lojista carregar instantaneamente centenas de contatos:
1. **Parser Polimórfico Multi-Origem (SheetJS / XLSX):**
   - Leitura client-side sem envio de arquivos para servidores terceiros, compatível com `.csv`, `.xlsx` e `.xls`.
   - Mapeamento inteligente de colunas nativas do **Google Contacts CSV** (`Given Name`, `Family Name`, `Phone 1 - Value`, `Address 1 - Formatted`), extensões do **WhatsApp Web** (`Saved Name`, `Public Name`, `Display Name`, `Phone`, `Number`, `wa_id`, `Label`) e o modelo oficial do **HUBI**.
   - Tratamento de nomes em branco quando houver telefone válido (`Cliente (XX) 9XXXX-XXXX`), evitando perda de contatos.
2. **Motor de Higienização Telefônica Brasileira (`sanitizarTelefoneBrasileiro`):**
   - Desmembramento de números múltiplos concatenados por `:::` ou `/`.
   - Limpeza de caracteres não numéricos e sufixos de mensageria (`@c.us`, `@s.whatsapp.net`).
   - Remoção automática de DDI nacional `+55` para contatos de 12 ou 13 dígitos.
   - **Injeção Automática do DDD da Loja:** Quando o número for salvo no celular com 8 ou 9 dígitos (sem DDD), o motor insere automaticamente o DDD da loja (extraído do WhatsApp/telefone cadastrado).
   - **Normalização do 9º Dígito (Celulares Anatel):** Identifica se o primeiro dígito local após o DDD é `6, 7, 8 ou 9`. Caso tenha 10 dígitos, insere automaticamente o `9`, padronizando para `(DD) 9XXXX-XXXX`. Números fixos (`2, 3, 4, 5`) são mantidos em 10 dígitos `(DD) XXXX-XXXX`.
3. **Deduplicação Inteligente em Dois Níveis:**
   - Geração da **Chave Canônica** (`DDD + 8 últimos dígitos`), impedindo duplicidade por diferença de máscara ou presença/ausência do nono dígito.
   - **Intra-Arquivo:** Identifica números repetidos dentro da mesma planilha.
   - **Contra o Banco da Loja:** Cruzamento com os clientes já cadastrados.
   - **Diretriz Configurável pelo Lojista:**
     - Modo `Ignorar Duplicados` (Padrão): Não altera clientes existentes e cadastra apenas novos.
     - Modo `Atualizar Dados`: Atualiza telefones, endereços e configurações em lote, preservando intactos os saldos devedores de fiado e caderneta.
4. **Facilitador de Adoção da Caderneta em Lote:**
   - Durante o fluxo de importação, o lojista pode acionar o switch para ativar a Caderneta de Mercadinho para toda a lista importada, definindo o limite de crédito padrão e o dia fixo de vencimento com 1 clique.
5. **Gravação em Chunks (Batch Processing) e RLS:**
   - Inserção de novos cadastros em lotes de **50 registros** (`supabase.from('clientes').insert(loteNovos)`), reduzindo o tempo de processamento de minutos para poucos segundos, com fallback individual linha por linha caso haja restrição de schema.
   - Governança RLS total com cláusula explícita `.eq('loja_id', lojaId)`.
6. **Guia Didático Passo a Passo (`ModalGuiaExportacaoWhatsApp.tsx`):**
   - Modal com 3 abas ilustradas orientando o lojista sobre como extrair contatos do **Google Contatos** (`contacts.google.com`), do **WhatsApp Web/Business** (via extensões do Chrome) e disponibilizando download direto da **Planilha Modelo Simplificada** (Nome, WhatsApp, Endereço e Observações) em `.xlsx` e `.csv`.

### 4.15 Módulo de Subcategorias e Hierarquia de Árvore no Catálogo e Estoque
Para suportar catálogos extensos e departamentos complexos (ex: Moda > Camisas, Alimentos > Frios e Laticínios):
1. **Estrutura de Dados Hierárquica no Banco:**
   - Coluna `categoria_pai_id UUID NULL FK -> categorias(id) ON DELETE CASCADE` na tabela `public.categorias`.
   - Coluna `subcategoria_id UUID NULL FK -> categorias(id) ON DELETE SET NULL` na tabela `public.produtos`.
   - Índices de performance `idx_categorias_categoria_pai_id` e `idx_produtos_subcategoria_id`.
2. **Motor de Árvore e Resiliência (`categoriasHierarquia.ts`):**
   - Funções utilitárias puras: `obterArvoreCategorias(categorias)`, `obterCategoriaPaiId()`, `obterSubcategoriaIdProduto()`.
   - Cache resiliente em `localStorage` sob as chaves `hubi_subcategorias_pai_map_${lojaId}` e `hubi_produtos_subcategoria_map_${lojaId}`, permitindo operação contínua e tolerante a contingências offline.
3. **Componente Visual Unificado (`SeletorCategoriasHibrido.tsx`):**
   - Atua de forma intercambiável no PDV, Estoque e Catálogo Online.
   - *Desktop:* Dropdown com navegação em acordeão expansível ou menu cascata flutuante ao passar o cursor (`hover`).
   - *Mobile:* Bottom sheet / Drawer tátil com acordeão de subcategorias, contadores em tempo real de produtos ativos e suporte total a histórico de navegação via `useRegisterOverlay`.

### 4.16 Painel de Governança dos 10 Gatilhos Granulares de Disparo WhatsApp
O HUBI introduz controle cirúrgico de notificações automáticas via WhatsApp Cloud API através do painel `PainelGatilhosWhatsapp.tsx` (integrado na aba de Configurações de WhatsApp e IA):
1. **Dez Gatilhos Parametrizáveis por Filial (`public.lojas`):**
   - `wpp_auto_pedido_confirmado` *(Essencial)*: Disparo ao registrar novo pedido no catálogo online.
   - `wpp_auto_pesagem_concluida` *(Essencial)*: Disparo com valor total recalculado e link de pagamento pós-aferição na balança.
   - `wpp_auto_despacho_rastreio` *(Essencial)*: Disparo de código de rastreamento SRO/link dos Correios, Melhor Envio ou app de corrida.
   - `wpp_auto_pronto_retirada` *(Recomendado)*: Notificação ao cliente de que a encomenda está pronta para retirada no balcão da loja.
   - `wpp_auto_comprovante_fiado` *(Recomendado)*: Envio de comprovante de compras e amortizações na Caderneta de Mercadinho ou Fiado.
   - `wpp_auto_vencimento_caderneta` *(Recomendado)*: Disparo matinal automático às 08:00 BRT (`pg_cron` + `whatsapp-lembretes-vencimento`) no dia do vencimento da Caderneta de Mercadinho, com idempotência diária em `crediario_lembretes_enviados`.
   - `wpp_auto_vencimento_fiado` *(Recomendado)*: Disparo matinal automático às 08:00 BRT no dia do vencimento de compras Fiado em aberto.
   - `wpp_auto_status_separacao` *(Opcional)*: Notificação em transições operacionais intermediárias (`em_separacao`, `em_expedicao`).
   - `wpp_auto_pedido_entregue` *(Opcional)*: Mensagem de confirmação de entrega concluída com link de avaliação.
   - `wpp_auto_recibo_venda` *(Opcional)*: Disparo automático de recibo digital de vendas físicas efetuadas no PDV Balcão.
   - *Atendimento Receptivo (`lojas.whatsapp_ia_receptiva_ativa`):* Flag independente para habilitar respostas autônomas de atendimento receptivo com IA no WhatsApp da loja.
2. **Otimização Financeira da Carteira Pré-Paga:**
   - O lojista pode ativar ou desativar cada gatilho individualmente com switches visuais reativos, preservando créditos da carteira para eventos de maior impacto comercial.

### 4.17 Unificação de Identidade via WhatsApp e Saneamento de Duplicados
Para assegurar integridade no relacionamento com clientes e evitar furos contábeis de crediário:
1. **Função Imutável de Normalização (`normalizar_telefone_com_ddi`):**
   - Converte e formata qualquer entrada telefônica para o padrão canônico com DDI nacional `55` (`55 + DDD + 8 ou 9 dígitos`).
2. **Erradicação de E-mails Sintéticos na Base de Clientes:**
   - E-mails transitórios com formato `@hubi.app` foram definitivamente expurgados da tabela `public.clientes`, consolidando a chave natural unificada no número de WhatsApp.
3. **Consolidação e Mesclagem de Registros Duplicados:**
   - Rotina automatizada que agrupa clientes repetidos na mesma loja pelo telefone normalizado, transferindo pedidos, lançamentos de caderneta, débitos de fiado e endereços para o registro canônico principal e expurgando cadastros órfãos vazios.
4. **Blindagem Contra Novas Duplicidades:**
   - Implantação de constraints e índices únicos `uq_clientes_loja_celular_normalizado` e `uq_clientes_loja_telefone`, bloqueando tentativas de inserção redundante no Supabase.

### 4.18 Módulo de Agendamento de Serviços Omnichannel (PDV, Retaguarda e Catálogo Online PWA)
Implementação de ponta a ponta para negócios com prestação de serviços (barbearias, salões, clínicas, oficinas, estúdios, consultorias e técnicos), controlada pelos toggles globais `lojas.trabalha_com_agenda` e `lojas.atendimento_domicilio_ativo`:
1. **Configuração Granular de Produtos do Tipo Serviço e Taxa de Domicílio:**
   - Switch `requer_agendamento` na criação/edição de produtos com `tipo_item === 'servico'`.
   - Duração estimada parametrizável em minutos (ex: 30, 45, 60 min).
   - Local de execução estrito: `loja` (atendimento presencial), `externo` (domicílio do cliente) ou `ambos` (cliente escolhe no momento da reserva).
   - **Taxa de Deslocamento a Domicílio (`taxaDomicilioUtils.ts`):** Configuração padrão na loja (`taxa_padrao_domicilio`, `abater_taxa_domicilio_ao_fechar`) ou específica por serviço (`taxa_deslocamento_domicilio`), com opção de abater o valor da taxa no fechamento do atendimento e persistência em `pedidos.valor_taxa_domicilio`.
   - **Pedidos Híbridos (Produto + Serviço):** Suporte a carrinhos mistos no catálogo/PDV com flag `pedidos.levar_produto_no_atendimento` e emissão segmentada via `reciboServicoHelper.ts`.
2. **Habilitação, Perfil Profissional e Expediente:**
   - Na gestão de funcionários (`UsuariosGestao.tsx`), suporte ao perfil dedicado `'profissional'`, switch para habilitar colaboradores (`presta_servicos`) e vínculo granular de serviços atendidos (`ModalServicosProfissional.tsx`).
   - Grade semanal de 7 dias (`ModalExpedienteProfissional.tsx`) para cada colaborador, configurando dias de trabalho, turnos de atendimento e horários de intervalo/almoço gravados em `public.profissional_horarios`.
3. **Agendamento no PDV Físico:**
   - Ao adicionar um serviço agendável no caixa físico (`PosCheckout.tsx` / `PosCheckoutMobile.tsx`), o operador é direcionado ao `ModalSelecionarAgendamentoPdv.tsx`.
   - Seleção orientada de local (loja vs domicílio), colaborador habilitado, data e slot livre calculado em tempo real.
   - O item no carrinho ganha um badge visual informativo com data, horário e profissional.
   - Ao concluir a venda, o registro é inserido atomicamente em `public.agendamentos_servicos` com `status_agendamento = 'confirmado'`.
4. **Painel Visual de Controle da Agenda (`/agenda`):**
   - Rota e tela responsiva `AgendaServicosLoja.tsx` com visão em grade temporal ou cartões.
   - Filtros por data (Hoje, Amanhã, seletor de calendário), profissional e status.
   - Resumo rápido de KPIs do dia: Total do Dia, Confirmados, Aguardando Confirmação e Horários Livres.
   - Ações rápidas de gestão: Confirmar, Iniciar Atendimento, Concluir, Cancelar e Remarcar com recálculo imediato de conflitos.
5. **Experiência do Consumidor no Catálogo Online PWA:**
   - Botão **"Agendar Horário"** nos modos de vitrine e no modal de detalhes do produto, acionando o `ModalAgendarServicoCatalogo.tsx` (desacoplado arquiteturalmente do PDV).
   - Validação mandatória de endereço do cliente caso a modalidade seja externa/domicílio.
   - Isenção automática de frete quando o carrinho contiver exclusivamente serviços prestados na loja física.
   - Revalidação atômica de slots no momento do checkout para prevenção de race conditions / overbooking.
6. **Autonomia do Cliente via Link Público (`/confirmar-agendamento/:token`):**
   - Página pública autônoma `ConfirmarAgendamentoPublico.tsx` (`src/pages/ConfirmarAgendamentoPublico.tsx`) autenticada por token opaco UUID v4 sem necessidade de login.
   - Exibe a identidade visual da loja (logo, nome fantasia, WhatsApp) e detalhes do serviço, profissional, horário e endereço de atendimento (loja física ou domicílio).
   - **3 Botões de Ação Principais:**
     - **Confirmar Presença:** Chama `processar_acao_cliente_agendamento(token, 'confirmar')`, grava `confirmado_pelo_cliente_em = NOW()` e registra em `historico_pedidos`.
     - **Remarcar Horário:** Permite escolher colaborador habilitado, nova data e novos horários livres calculados em tempo real, liberando imediatamente o horário anterior no banco.
     - **Cancelar Atendimento:** Pede confirmação com motivo opcional, grava `cancelado_em = NOW()` e libera a vaga na agenda da loja.
   - Integração com Google Agenda, download de arquivo `.ics` (Apple/Outlook) e canal direto no WhatsApp da loja.
7. **Régua e Fila de Lembretes do Dia Anterior (`ModalLembretesPendentesAgenda.tsx`):**
   - Na retaguarda (`AgendaServicosLoja.tsx`), botão e alerta de topo indicam clientes com atendimento nas próximas horas que ainda não receberam lembrete.
   - Opção de disparo automático em 1 clique via WhatsApp Wallet ou envio manual gratuito um a um via WhatsApp Web (`wa.me`).
8. **Fluxo Unificado de Kits / Combos (`eh_combo`), Itens Exclusivos (`exclusivo_combo`) e Alocação Automática com Escalonamento Gerencial:**
   - **Cadastro Unificado (`ProdutoCadastro.tsx`, `ProdutosMobile.tsx`, `ConstrutorKitCombo.tsx`):** Pacotes de serviços e kits de produtos são criados exclusivamente ativando **Kit / Combo** (`eh_combo = true`), eliminando o seletor redundante de execução individual vs. equipe. Serviços simples (`eh_combo = false`) exibem diretamente a seleção de **Profissionais Habilitados** (`servico_profissionais`), enquanto combos herdam automaticamente profissionais e duração dos filhos (`itens_combo`), gravando `modo_atendimento = 'equipe'` automaticamente.
   - **Flag Relacional `exclusivo_combo`:** Produtos ou serviços marcados como **Exclusivo para Kit / Combo** permanecem ocultos da vitrine pública (`CatalogoPublico.tsx` e `rpc_listar_catalogo_protegido`) e da venda avulsa do PDV (`PosCheckout.tsx`, `PosCheckoutMobile.tsx`), sendo listados apenas na Gestão de Produtos & Serviços (com badge *Exclusivo Combo*) e na montagem de combos.
   - **Alocação Automática e Cenários A/B (`agendamentoService.ts`, `ModalAgendarServicoCatalogo.tsx`, `ModalSelecionarAgendamentoPdv.tsx`):** Ao agendar um combo, cliente e operador informam apenas data e horário (sem seleção manual de profissional).
     - **Cenário A (100% Alocado):** Todos os serviços/etapas recebem profissionais habilitados e livres (`agendamento_alocacoes_equipe`), com `requer_acao_gerencia = false`, seguindo normalmente para pagamento imediato.
     - **Cenário B (Conflito / Escalonamento Gerencial):** Não bloqueia a solicitação; grava `requer_acao_gerencia = true`, `status_agendamento = 'agendado'` e `motivo_escalonamento` detalhando a etapa descoberta. No Catálogo Online, retém o pagamento imediato exibindo mensagem acolhedora ao cliente; no PDV, alerta o operador para registro pendente de confirmação; e na Agenda (`AgendaServicosLoja.tsx` + `ModalResolverEquipeGerencia.tsx`), destaca a pendência para usuários `'gerente'`, `'admin'` ou `'owner'` definirem a equipe e concluírem o atendimento (`resolvido_por_usuario_id`, `resolvido_em`).
9. **Exclusão Condicional Segura de Produtos & Serviços (`ProdutosEstoque.tsx`, `ProdutosMobile.tsx`, `ProdutoService.excluirProdutoSemVendas`):**
   - Na tela de Produtos & Serviços (Desktop e Mobile), o botão de exclusão permanente (`Trash2`) é exibido exclusivamente quando o item está inativo (`ativo === false`) **e** não possui nenhuma venda registrada (`itens_pedido`) nem agendamentos vinculados (`agendamentos_servicos`), apurados em lote por `loja_id` sem queries N+1.
   - A confirmação via `ModalConfirmacaoExclusao` executa `ProdutoService.excluirProdutoSemVendas(produtoId, lojaId)`, que revalida as travas no banco, limpa dependências estruturais sem histórico financeiro (`itens_combo`, `servico_profissionais`, `servico_etapas_equipe`, `variacoes_produto`, `cliente_favoritos`, `cliente_carrinho_itens`, `movimentacoes_estoque`) e exclui o registro em `produtos` com isolamento multi-tenant.
10. **Clonagem Rápida de Produtos & Serviços (`ProdutosEstoque.tsx`, `ProdutosMobile.tsx`, `ProdutoCadastro.tsx`):**
   - Na coluna/área de Ações da listagem, o botão **Clonar** (`Copy`) navega para `/products/new?clonar=<id>`, suportando recarregamento de página.
   - O formulário de inclusão (`ProdutoCadastro.tsx`) carrega o item original com `.eq('loja_id', loja.id)` em modo `INSERT`, preservando configurações comerciais, categorias, variações (com `id` zerado), vínculos de `servico_profissionais` e composição `itens_combo`, enquanto sanitiza `nome` (`"${nome} (Cópia)"` com foco e seleção automática), `codigo_interno`, `codigo_barras`, `codigo_balanca`, `quantidade_estoque` (`0`), `fotos_urls` (`[]`), `destaque` (`false`) e `ativo` (`true`).

11. **Agenda Inteligente Multi-Dias de Combos de Serviço (`20261202230000_agenda_inteligente_multi_dias_combos.sql`):**
    - **Antecedência Relacional por Serviço/Etapa:** Colunas `produtos.dias_antecedencia_padrao` (exibida exclusivamente para `tipo_item === 'servico'` fora de combos) e `itens_combo.dias_antecedencia` (herdada no `ConstrutorKitCombo.tsx` e personalizável por etapa, gerando linha do tempo agrupada por dia).
    - **Teto Automático vs. Soft Limit Manual:** Parâmetro `lojas.limite_horas_combo_dia` (padrão `6`h/dia em `ConfiguracoesLoja.tsx`) aciona automaticamente a sinalização de combo multi-dias (`agendamentos_servicos.combo_multi_dias = true` e `requer_acao_gerencia = true`) na contratação, pré-alocando etapas prévias em `data_execucao` (`D - N`), mas atua apenas como aviso informativo não bloqueante na edição manual.
    - **Editor de Cronograma & Permissão Hierárquica (`ModalGerenciarAgendaCombo.tsx`, `AgendaServicosLoja.tsx`):** Usuários com `pode_gerenciar_agenda_equipe` (sempre ativo para `owner`, `admin` e `gerente`; delegável em `ModalUsuarioDrawer.tsx`) podem aprovar com 1 clique (**Confirmar Pré-Agenda**) ou editar datas (`agendamento_alocacoes_equipe.data_execucao`), horários e profissionais com verificação de conflitos multi-datas e disparo WhatsApp híbrido via gatilho `lojas.wpp_auto_agenda_combo_confirmada` (`whatsappWalletService.ts`, `PainelGatilhosWhatsapp.tsx`).
    - **Minha Agenda no Catálogo & Link Público (`ModalAgendaClienteCatalogo.tsx`, `CatalogoPublico.tsx`, `ModalPedidosCliente.tsx`, `ConfirmarAgendamentoPublico.tsx`):** Clientes autenticados no Catálogo Online consultam atendimentos próximos/históricos, prazos em organização pela equipe, exportam `.ics` multi-etapas e gerenciam presença pelo token público sem acoplamento com o PDV.
12. **Data do Evento + Data de Início Livre + Antecedência Recomendada Não-Engessada (`20261203003000_data_evento_agenda_flexivel.sql`):**
    - **Colunas Relacionais:** `produtos.requer_data_evento` (ativável somente em `tipo_item === 'servico'` agendável ou combo), `agendamentos_servicos.data_evento` e `agendamentos_servicos.hora_evento`, retornadas também pelas RPCs `obter_agendamento_por_token_publico` e `obter_agendamentos_cliente_catalogo`.
    - **Fluxo de Contratação (`ModalAgendarServicoCatalogo.tsx`, `ModalSelecionarAgendamentoPdv.tsx`, `agendamentoService.ts`):** Quando `requer_data_evento = true`, o cliente/operador informa a **Data do Evento** (`min = hoje`) e opcionalmente o horário do evento, visualiza uma orientação não bloqueante sobre a **antecedência ideal recomendada**, recebe pré-sugestão `max(hoje, data_evento - maxDiasAntecedencia)` e escolhe **livremente a Data de Início** entre hoje e `data_evento`, com pré-alocação distribuída nessa janela (sem agendar no passado e sem bloqueio falso por duração contínua).
    - **Exibição e Edição Flexível:** O editor da equipe (`ModalGerenciarAgendaCombo.tsx`) exibe **Evento** e **Início solicitado pelo cliente** com tag neutra `Ideal sugerido: Xd antes` sem trava de edição; cards da Agenda (`AgendaServicosLoja.tsx`), Minha Agenda (`ModalAgendaClienteCatalogo.tsx`), confirmação pública (`ConfirmarAgendamentoPublico.tsx`) e notificações WhatsApp destacam a Data/Hora do Evento.

### 4.19 Integração Nativa com Shopee e Publicação em Massa Unificada (ML & Shopee)
O HUBI expandiu sua arquitetura multi-marketplace (`20261126_shopee_marketplace_unificado.sql`) para unificar **Mercado Livre** e **Shopee** sob o mesmo modelo relacional de contas, anúncios, lotes de publicação e ingestão de pedidos:
1. **Conexão OAuth 2.0 Shopee (`CardConexaoShopee.tsx`, `ModalConectarShopee.tsx` & `shopee-oauth`):**
   - Assinatura HMAC-SHA256 via `_shared/shopeeClient.ts`, renovação preventiva de tokens (`refresh_token_expires_at`) e suporte opcional a credenciais `shopee_partner_id` / `shopee_partner_key` por filial.
2. **Sincronização de Estoque e Webhooks Shopee (`shopee-estoque-sync` & `shopee-webhook`):**
   - Push automático de saldo ao alterar estoque local e ingestão idempotente de pedidos com chave única `(loja_id, shopee_order_sn)` via RPC `processar_pedido_shopee_atomico`.
3. **Publicação em Massa com IA e Acompanhamento em Tempo Real:**
   - Modais dedicados `ModalPublicarMassaMl.tsx` e `ModalPublicarMassaShopee.tsx` com barras de progresso persistentes (`BarraProgressoPublicacaoMassaMl.tsx` e `BarraProgressoPublicacaoMassaShopee.tsx`), gravando cada execução em `marketplace_lotes_publicacao` e `marketplace_lotes_publicacao_itens`.
   - **Classificação & GTIN Assistidos (`mercadoLivreJevService.ts` & `descricaoComercialService.ts`):** Predição de categoria, sugestão de código GTIN/EAN (origem `cadastro`, `ia_gs1` ou `isento`) e enriquecimento automático de descrições comerciais via `gemini-proxy`.
   - **Espelhamento de Imagens no Storage (`imagemStorageService.ts` & `espelhar-imagem-storage`):** Garante hospedagem estável das fotos dos produtos no Supabase Storage para compatibilidade com as APIs dos marketplaces.
   - **Atualizações em Tempo Real:** Tabela `marketplace_anuncios` habilitada no Supabase Realtime para refletir imediatamente mudanças de status, estoque e vínculos (`ModalVincularAnuncioShopee.tsx`).

### 4.20 Cockpit Área HUBI (Super Admin)
Painel executivo global exclusivo para a administração central do ecossistema HUBI (`/area-hubi` — `AreaHubiCockpit.tsx`):
1. **Telemetria Consolidada da Plataforma (`areaHubiService.ts` & `obter_dados_cockpit_area_hubi`):**
   - Monitoramento em tempo real de faturamento de assinaturas, vendas totais, taxa de conversão de trials em planos ativos, inadimplência/não renovados, lojas ativas e receita com recargas da carteira WhatsApp comparados contra as metas `meta_hubi_*` configuradas em `ModalConfigurarMetasHubi.tsx`.
2. **Gestão Ativa de Lojas e Assinaturas:**
   - Edição administrativa de dados e status de filiais (`ModalEditarLojaSuperAdmin.tsx` via `admin_atualizar_dados_loja`).
   - Ativação manual de assinaturas anuais com registro auditável de observações em `hubi_assinaturas_pagamentos.observacoes_admin` (`ModalAtivarAssinaturaManual.tsx` via `ativar_assinatura_loja_manual`).
   - Acompanhamento de oportunidades comerciais e funil de conversão (`DrawerComercialAreaHubi.tsx`).

### 4.21 Onboarding Inteligente, Checklist de Prontidão e Governança de Módulos
Para acelerar a implantação de novos lojistas sem sobrecarregar a interface com funcionalidades irrelevantes ao seu nicho:
1. **Questionário Inicial de Implantação (`ModalQuestionarioOnboarding.tsx` & `onboardingSetupService.ts`):**
   - Captura o perfil operacional da loja (`opera_sozinho` para autônomos sem equipe adicional) e os módulos de interesse (`interesse_catalogo_online`, `interesse_agendamento_servicos`, `interesse_venda_por_peso`, `interesse_caderneta_fiado`, `interesse_whatsapp_auto`, `interesse_whatsapp_ia_receptiva`, `interesse_mercado_livre`, etc.), persistindo na tabela `loja_onboarding_setup`.
2. **Checklist de Prontidão (`useLojaProntidao.ts` & `ModalChecklistConfiguracao.tsx`):**
   - Calcula dinamicamente os passos pendentes essenciais da loja (dados cadastrais, formas de pagamento, categorias/produtos, metas `metas_conferidas`, perfil IA `perfil_ia_conferido`, unidades `unidades_conferidas`) com atalhos diretos para conclusão.
3. **Educação Contextual (`ModalPorQueUsarModulo.tsx`):**
   - Explica objetivamente os ganhos operacionais e financeiros de cada módulo antes da ativação pelo lojista.

### 4.22 Regime de Caixa (`data_pagamento`), Comprovante no Catálogo e Recuperação de Senha via WhatsApp
Conjunto de evoluções financeiras, de autoatendimento e segurança operacional:
1. **Regime de Caixa Real (`src/utils/regimeCaixa.ts` & `20261127_regime_caixa_data_pagamento.sql`):**
   - Migração da apuração do Cockpit F1, fluxo financeiro e relatórios de vendas para o **Regime de Caixa Real** baseado em `pedidos.data_pagamento` e `pagamentos_pedido.data_pagamento`, sincronizados via triggers automáticas no PostgreSQL (`obter_metricas_cockpit`).
2. **Comprovante de Pagamento Pix no Catálogo Online (`comprovantePedidoService.ts` & `ModalVisualizarComprovantePedido.tsx`):**
   - Permite ao consumidor anexar imagem ou PDF do comprovante diretamente no checkout/rastreamento do Catálogo Online (bucket público `comprovantes-pagamento`), gravando `comprovante_pagamento_url` e `comprovante_enviado_em` com segurança via `rpc_registrar_comprovante_pedido_catalogo`.
   - Na retaguarda (`PedidosLista.tsx` / `PedidosListaMobile.tsx`), o lojista visualiza o comprovante em modal dedicado para conferência e quitação rápida.
3. **Recuperação de Senha via WhatsApp (`ModalRecuperacaoSenha.tsx`, `recuperacaoSenhaService.ts` & `recuperar-senha-whatsapp`):**
   - Fluxo seguro de redefinição de senha para colaboradores e operadores utilizando código numérico de 6 dígitos enviado via WhatsApp, com hash SHA-256 armazenado em `recuperacao_senha_tokens`, controle de tentativas, expiração e atualização final em `bcrypt` via `atualizar_senha_hash_colaborador`.
4. **Prevenção de Duplicidade de Produtos (`produtoDuplicado.ts` & `ModalProdutoDuplicado.tsx`):**
   - Detecção proativa de produtos com mesmo código de barras (EAN) ou nome similar durante o cadastro, oferecendo abertura rápida do item existente ou confirmação consciente.

### 4.23 Módulo Fiscal Inteligente (iNotaFiscal — NFC-e / NF-e) e Carteira Fiscal Pré-Paga
Módulo construído sob arquitetura estritamente isolada (`src/components/fiscal/`, `src/services/fiscal/`, `supabase/functions/fiscal-*` e `supabase/functions/_shared/fiscalProviderConfig.ts`), sem impactar fluxos existentes de PDV, pedidos, caixa, estoque, agenda ou catálogo online:
1. **Modelo Comercial Pré-Pago (Sem Mensalidade Fiscal Extra):**
   - Incluso na licença base da plataforma; o lojista adiciona créditos via Pix dinâmico (Mercado Pago) na Carteira Fiscal pré-paga da loja (recarga mínima padrão **R$ 10,00**, configurável em `configuracoes_plataforma.valor_minimo_recarga_fiscal`).
   - Tarifa padrão de **R$ 0,10** por nota autorizada em produção (`configuracoes_plataforma.custo_emissao_nota_fiscal`).
   - **Regra rígida de cobrança:** o débito atômico (`debitar_saldo_fiscal_atomico`) ocorre **exclusivamente** quando `status === 'autorizada'` e `ambiente === 'producao'`. Notas em homologação ou rejeitadas não debitam saldo.
2. **Integração Desacoplada com API iNotaFiscal (`POST /v1/nfce`):**
   - Contrato oficial em `https://api.inotafiscal.com.br/v1`, autenticado apenas via **Bearer Token** (`Authorization: Bearer <api_key>`, com `api_secret` opcional/não bloqueante), utilizando `Idempotency-Key` e `Prefer: wait=20`.
   - Payload alinhado ao contrato oficial (valores em centavos, `quantidade` e `origem` como string, `gtin`), com tratamento para respostas `200`/`201` (síncronas) e `202` (assíncronas gravadas como `processando`).
   - Para NFC-e/NF-e no iNotaFiscal, testes de homologação SEFAZ utilizam a chave de produção (`fiscal_prod_api_key`) + Certificado A1 da empresa (com fallback para `fiscal_sandbox_api_key` quando aplicável).
3. **Preenchimento Fiscal Automático com IA (`gemini-proxy` Zero-Trust):**
   - Em **Produtos** (`SecaoFiscalProduto.tsx`), dispara automaticamente com debounce de 700ms ao informar nome/categoria **apenas quando `ncm` estiver vazio**, sugerindo `ncm`, `cest`, `cfop_padrao`, `csosn_padrao`, `origem_mercadoria` e `unidade_tributavel` sem sobrescrever edições manuais.
   - Em **Clientes** (`SecaoFiscalCliente.tsx`), dispara automaticamente com debounce de 600ms ao preencher CPF/CNPJ ou endereço **apenas quando IE estiver vazio e não editado manualmente**, sugerindo `indicador_ie` e padronização de endereço via ViaCEP/`gemini-proxy`.
4. **Certificado Digital A1, Emissão no PDV e Gestão Super Admin:**
   - Na sub-aba **Módulo Fiscal** de `ConfiguracoesLoja.tsx` (`ConfiguracoesFiscal.tsx`), a loja ativa `modulo_fiscal_ativo`, acompanha o saldo (`CardCarteiraFiscal.tsx`), faz recargas Pix (`ModalRecargaFiscal.tsx`), reaproveita os dados cadastrais já existentes em `lojas` e envia o Certificado A1 (`.pfx`/`.p12`) para o bucket privado `certificados-fiscais`.
   - No recibo/pós-venda (`ReciboPedidoModal.tsx`), o botão **`BotaoEmitirNfce.tsx`** é exibido **somente quando `loja.modulo_fiscal_ativo === true`**.
   - No painel de **Super Admin** (`CardConfigFiscalSuperAdmin.tsx`, acoplado em `CardParametrosHubiAdmin.tsx`), o administrador configura parâmetros globais (`configuracoes_plataforma`) e credenciais privadas (`plataforma_credenciais_privadas`), com controle de alterações (`isDirty`), carregamento protegido por `eh_super_admin_plataforma()` e recarga via `onAuthStateChange`.
   - No **Cockpit Área HUBI** (`CardMonitorFiscalAreaHubi.tsx`), exibe o consumo mensal de notas autorizadas frente à `franquia_notas_mensal` (barra verde/amarela/vermelha) e a receita consolidada de recargas fiscais.
5. **Expansão NF-e (modelo 55), Download Seguro, Criptografia A1 e Erros Amigáveis:**
   - **NF-e (modelo 55):** Edge Function `fiscal-emitir-nfe` e componente `BotaoEmitirNfe.tsx` acoplado em `ReciboPedidoModal.tsx`, com validação estruturada de destinatário (`validarCpfCnpj` e `validarDestinatarioNfe` em `fiscalErrorParser.ts`) e mesma trava de cobrança atômica somente se `autorizada` em `producao`.
   - **Download Seguro:** `fiscal-baixar-documento` atua como proxy autenticado para DANFE (PDF) e XML da iNotaFiscal sem expor chaves no navegador.
   - **Criptografia de Certificado A1:** `fiscal-salvar-senha-certificado` (`verify_jwt: true`) + `_shared/fiscalCertCrypto.ts` gravam `lojas.certificado_senha_criptografada` em AES-256-GCM (`enc:v1:...` via `FISCAL_CERT_CRYPTO_KEY`).
   - **Tratamento Amigável de Erros e Pendências:** `_shared/fiscalErrorFormatter.ts` (backend) e `fiscalErrorParser.ts` (frontend) sanitizam payloads fiscais e traduzem rejeições SEFAZ para `pt-BR`. `ModalConfiguracaoFiscalPendente.tsx` orienta o lojista quando faltam dados fiscais obrigatórios antes da emissão.

### 4.24 Central de Feedbacks com IA (Erro, Sugestão e Elogio)
- Fluxo exclusivo para usuários autenticados (lojistas e equipe), acessível a partir do layout principal (`AppLayout.tsx`), da `AssistenteRubi.tsx` e do `ChatAjudaIA.tsx` via **`ModalFeedbackIA.tsx`**.
- Utiliza `feedbackSistemaService.ts` com detecção local + classificação calibrada de intenção via Jev (`classificarIntencaoFeedbackComJev`) e gravação em `public.feedbacks_sistema` (com `origem`, `tipo`, `prioridade`, `titulo_resumo`, `rota_url` e `dispositivo_info`).
- Na **Área HUBI** (`AreaHubiCockpit.tsx`), o painel **`CardFeedbacksAreaHubi.tsx`** permite ao Super Admin filtrar por prioridade/tipo/origem/status, visualizar métricas e atualizar o fluxo (`novo` → `em_analise` → `resolvido` / `arquivado`) com observações administrativas.

### 4.25 Pré-Reserva Atômica de 5 Minutos, Busca Aproximada de Terceiros e Fuso Unificado (Catálogo & Rubi IA)
- **Pré-Reserva Temporária (5 min):** Ao selecionar horário ou produto pela Rubi IA / Catálogo Online, as RPCs `rpc_pre_reservar_horario_catalogo` e `rpc_pre_reservar_produto_catalogo` bloqueiam a disponibilidade por 5 minutos vinculada a `catalogo_sessao_id`, com renovação (`rpc_renovar_pre_reserva_catalogo`), consulta ativa (`rpc_obter_pre_reserva_ativa_catalogo`) e confirmação (`rpc_confirmar_pre_reserva_agendamento_catalogo`). O `origem` de pedidos de pré-reserva foi alinhado a `'catalogo_online'`.
- **Agendamento para Terceiros / Acompanhantes:** `rpc_buscar_clientes_por_nome_agendamento` (com normalização, chave fonética e similaridade por bigrama) e `rpc_criar_pre_cadastro_acompanhante` permitem localizar clientes homônimos ou pré-cadastrar acompanhantes durante o atendimento na Rubi IA e WhatsApp.
- **Consistência de Fuso e Telefone:** `obter_horarios_ocupados_profissional` alinhada a `'America/Fortaleza'`; validação estrita de celular brasileiro de 13 dígitos (`55 + DDD + 9 + 8 dígitos`) aplicada no cadastro, edição e login do catálogo.

### 4.26 Unidades Aferíveis (KG, G, L, ML, M, CM) e Regras de Decisão de Pagamento no Catálogo
- **`src/utils/unidadesAferiveis.ts`:** Centraliza a tipagem e rótulos das 6 unidades aferíveis (`KG`, `G`, `L`, `ML`, `M`, `CM`), agrupando por grandeza (`peso`, `volume`, `comprimento`, `unidade`), formatação padronizada e resolução segura para IA e RPCs do catálogo (`20261226220000_unidades_aferiveis_rpcs.sql`).
- **Decisão de Pagamento no Catálogo (`ModalDecisaoPagamentoCatalogo.tsx` & `regrasDecisaoPagamentoCatalogo.ts`):** Regras puras determinam dinamicamente se o cliente pode escolher **"Acertar na Loja"**, **"Pagar na Entrega"** (`cartao_credito`, `cartao_debito`, `dinheiro` com cálculo de troco) ou pagamento online antecipado — bloqueando pagamento na entrega em envios exclusivos via transportadora/Correios ou quando `aceita_pagamento_na_entrega = false`.
- **Gestão Detalhada de Clientes Desktop (`ModalDetalhesClienteDesktop.tsx`) e Mobile Agenda (`ModalDetalheAgendamentoMobile.tsx`):** Novo modal desktop completo de ficha/pedidos/vendas do cliente em `ClientesFiado.tsx` e novo modal mobile de detalhes e ações rápidas em `AgendaServicosLoja.tsx`.

### 4.27 Observabilidade Unificada (`sistema_logs` em 100% das Edge Functions e Retenção `pg_cron`)
- **Backend (29/29 Edge Functions):** Todas as 29 Edge Functions passaram a importar `supabase/functions/_shared/sistemaLogs.ts` (`registrarLogEdge` / `criarLoggerEdge`), garantindo execução não-bloqueante, `nivel` em caixa alta (`ERROR`/`WARN`/`FATAL`/`INFO`), `codigo_erro` limitado a 50 chars, `stack_trace` e sanitização LGPD/segredos antes de gravar em `public.sistema_logs`.
- **Frontend:** Cobertura expandida de `src/services/loggerService.ts` para **49 / 301** arquivos em `src/` (incluindo fluxos críticos de PDV, pedidos, pagamentos, catálogo, agenda e fiscal).
- **Retenção Automática:** `public.expurgar_sistema_logs_antigos()` atualizada (`20261231170600`) para retenção diferenciada (**30 dias** para `INFO`/`WARN` e **60 dias** para `ERROR`/`FATAL`) e agendada diariamente via `pg_cron` às 06:00 UTC (03:00 BRT).

---

## 5. SERVIÇOS E UTILITÁRIOS GLOBAIS

### 5.1 Supabase Client e Camada de Acesso a Dados
- Arquivo central: `src/lib/supabase.ts`.
- Exporta uma instância singleton do cliente Supabase configurada com persistência de sessão e taxa de eventos em tempo real (`eventsPerSecond: 10`).
- Chamadas a APIs e tabelas são centralizadas em serviços especializados (`syncService.ts`, `caixaService.ts`, `shippingOrchestrator.ts`, etc.) para garantir reuso, tratamento unificado de erros e desacoplamento da interface com a camada de dados.

### 5.2 Orquestrador e Serviços de Logística (Uber Direct, Melhor Envio e Despachos Manuais)
- **`shippingOrchestrator.ts`:**
  - Ponto de entrada unificado para cotações, persistência de entrega e governança de endereços de clientes.
  - **`listarAppsEntrega(lojaId)` / `criarAppEntrega(lojaId, dados)` / `atualizarAppEntrega(...)` / `excluirAppEntrega(...)`:** Gerenciamento multi-tenant completo da tabela `apps_entrega`.
  - **`listarTransportadoras(lojaId)` / `buscarTransportadora(id, lojaId)` / `criarTransportadora(...)` / `atualizarTransportadora(...)` / `excluirTransportadora(...)`:** Gerenciamento multi-tenant completo da tabela `transportadoras`.
  - **`despacharEntregaManual(pedidoId, lojaId, dados, usuarioId)`:** Persiste o snapshot do despacho manual preenchendo as colunas relacionais `app_entrega_id`, `codigo_corrida`, `transportadora_id`, `servico_correios` e `valor_frete` diretamente em `pedido_entregas`, sem uso de metadados genéricos JSONB.
  - **`cotarOpcoesFrete(req)`:** Recebe a lista de produtos (pesos e dimensões), CEPs e logradouro de origem/destino. Dispara consultas paralelas e assíncronas ao `uberDirectService.ts` e `melhorEnvioService.ts`, agrupando as cotações em `OpcaoFreteCotada[]`.
  - **`verificarMesmaRegiaoMetropolitana(origem, destino)`:** Algoritmo de proximidade geográfica que valida se o destino do cliente está contido no mesmo município ou raio de atendimento metropolitano da loja, filtrando rotas inviáveis da Uber Direct para outras cidades/estados.
  - **`aplicarSubsidioFreteGratis(opcoes, config, subtotal)`:** Analisa o subtotal de compras em relação a `frete_gratis_valor_minimo`. Identifica a opção cotada mais econômica, transforma seu valor em `R$ 0,00` (`is_frete_gratis: true`), grava o `valor_original` e aplica o subsídio proporcional nas opções de frete expresso/premium (`is_upgrade_subsidio: true`).
  - **`listarEnderecosCliente(clienteId)`:** Consulta a tabela `cliente_enderecos` com ordenação `is_principal DESC, criado_em DESC`. Caso o cliente só possua endereço gravado na tabela legada `clientes`, sintetiza defensivamente o registro principal garantindo disponibilidade imediata no seletor.
  - **`salvarNovoEnderecoCliente(clienteId, input)`:** Valida regras contra duplicidade estrita (`cep` + `numero` + `complemento`) e efetua inserção relacional pura (`INSERT INTO cliente_enderecos`) preservando o isolamento e permitindo número ilimitado de endereços secundários.
  - **`salvarPedidoEntrega(entrega)`:** Persiste o snapshot completo do despacho na tabela `pedido_entregas` com tratamento defensivo de FKs e integridade referencial.
- **`uberDirectService.ts`:**
  - Gerencia autenticação OAuth2 (Client Credentials) com a API da Uber Direct.
  - Cota entregas expressas ponto a ponto retornando estimativas em minutos.
- **`melhorEnvioService.ts`:**
  - Cota pacotes com Correios (SEDEX, PAC) e Jadlog (.Package, .Com).
  - Trata cubagem, dimensões mínimas e declaração de valor segurado.

### 5.3 Motor de Impressão Híbrido (ESC/POS Bluetooth, A4 PDF e Recibo Digital)
- Arquivo central: `src/services/printService.ts`.
- **Bobinas Térmicas (58mm e 80mm):**
  - Conexão direta via Web Bluetooth API com dispositivos seriais térmicos.
  - Conversão do layout do recibo em bytes de comando ESC/POS padrão de mercado (alinhamentos, negrito, cortes e quebras).
  - Fallback para impressão via diálogo do navegador com CSS `@media print` perfeitamente ajustado para larguras de bobina de 58mm (`200px`) e 80mm (`280px`).
- **Relatórios e Orçamentos em Folha A4:**
  - Renderização vetorial profissional via `jspdf` com cabeçalho da loja, tabela zebrada de produtos, dados do cliente, totais e bloco de assinatura.
- **Recibo Digital Formatado para WhatsApp:**
  - Geração de texto puro monoespaçado e estruturado com emojis para compartilhamento em um clique via API do WhatsApp.

### 5.4 Motor de Precificação Dinâmica (Pricing Engine)
- Arquivo central: `src/services/pricingEngine.ts`.
- Avalia o carrinho em tempo real para conceder automaticamente o melhor preço por volume (Varejo, Atacado com mínimo de 6 unidades ou Autoatacado com mínimo de 24 unidades).
- Respeita regras individuais de produtos (produtos que possuem atacado próprio) e promoções com data de validade ativa.

### 5.5 Gestão Transacional de Sessões de Caixa
- Arquivo central: `src/services/caixaService.ts`.
- Provê métodos com isolamento concorrente para:
  - `abrirSessaoCaixa(lojaId, usuarioId, fundoInicial, terminalId)`
  - `registrarMovimentacao(sessaoId, tipo, metodo, valor, descricao)`
  - `fecharSessaoCaixa(sessaoId, fechadoPor, saldoDeclarado, declaradoPorMetodo, observacoes)`
  - Apuração automática de quebra ou sobra de caixa com detalhamento por método (Dinheiro, PIX, Cartões).

### 5.6 Componentes Globais e Formatação Centralizada
- **Formatadores (`src/utils/formatters.ts`):**
  - `formatarMoeda(valor)`: Formata números para o padrão monetário brasileiro (`R$ 1.250,50`).
  - `formatarDocumento(doc)`: Máscara dinâmica para CPF (`000.000.000-00`) e CNPJ (`00.000.000/0000-00`).
  - `formatarTelefone(tel)`: Máscara para números de 8 e 9 dígitos com DDD (`(81) 99999-9999`).
  - `extrairObservacaoLimpa(obs)`: Higienizador de strings para eliminar resíduos de tags legadas de metadados.
- **Controle de Datas e Simulação de Operação (`src/utils/dataOperacao.ts` & `DataOperacaoContext.tsx`):**
  - Permite aos gestores simular operações em datas passadas ou futuras para fins de treinamento, conferência de lotes e testes contábeis, mantendo a integridade do banco de dados.
- **Feedback Auditivo (`src/services/audioService.ts`):**
  - Emite tons sintetizados nativamente via Web Audio API para confirmação de leitura de código de barras, adição de item ao carrinho, erro operacional e conclusão de venda.

### 5.7 Ciclo de Vida PWA, Persistência Resiliente e Padrão Visual Mobile
- **Prevenção de Perda de Dados por Gesto (*Pull-to-Refresh*):**
  - Aplicado `overscroll-behavior-y: contain` nas tags raiz (`html, body, #root`) para desabilitar o recarregamento acidental ao arrastar a tela no navegador mobile.
- **Detecção e Atualização Controlada do PWA:**
  - Configurado `registerType: 'prompt'` no plugin `vite-plugin-pwa`. Atualizações em segundo plano geram um toast discreto (`src/components/pwa/ReloadPrompt.tsx`): *"Nova versão disponível! Clique para atualizar"*, disparando a ativação apenas quando o operador clica no botão.
- **Persistência de Rascunho no PDV (`CartContext.tsx`):**
  - O estado do carrinho (itens, cliente selecionado, tabelas de preço, descontos, dados de entrega e frete) é sincronizado defensivamente em `localStorage` sob a chave `hubi_pos_cart_draft_${lojaId}`, resistindo a recarregamento de página, trocas de aba ou atualizações do PWA sem perda de itens. O rascunho é expurgado ao limpar o carrinho ou concluir a venda.
- **Padronização Visual no Tema Claro Mobile:**
  - Telas e modais do ciclo de checkout e logística (`ModalAtualizarEnderecoCliente`, `ModalEscolherOutroEndereco`, `ShippingFulfillmentSelector`, `modalFechamento` e wrapper de fulfillment em `PosCheckout`) utilizam o padrão visual mobile claro: fundo branco e cinza suave (`slate-50`/`slate-100`), textos de alto contraste (`slate-800`/`slate-900`) e elementos de ação e sucesso destacados em Verde Esmeralda (`#10B981`), eliminando tons residuais em azul/índigo.
- **Ajuste Financeiro e Discriminação de Frete no Fechamento:**
  - O modal de fechamento discrimina formalmente Subtotal dos Produtos, Descontos aplicados, Valor do Frete (com identificação da transportadora ou retirada presencial) e Total Geral da Venda ($\text{Total} = \text{Subtotal} - \text{Descontos} + \text{Frete}$), garantindo que a conferência (100%) dos múltiplos meios de pagamento considere o valor consolidado incluindo o frete.

### 5.8 Motor de Validação e Rastreamento Oficial dos Correios (`correiosValidator.ts` & `ModalRastreioPedido.tsx`)
O subsistema de suporte e integração com os Correios atua em duas frentes fundamentais: validação sintática estrita no client-side e sincronização resiliente de rastreamento com agregação de eventos históricos.

1. **Validador Estrutural de Códigos SRO (`src/utils/correiosValidator.ts`):**
   - **Formato Canônico:** Valida o padrão oficial de 13 caracteres: `^[A-Z]{2}\d{9}[A-Z]{2}$` (duas letras iniciais, 8 dígitos de número de série, 1 dígito verificador e a terminação de país `BR`).
   - **Algoritmo do Dígito Verificador (Módulo 11 Ponderado):**
     Calcula o 9º dígito numérico através da multiplicação ponderada pelos pesos `[8, 6, 4, 2, 3, 5, 9, 7]`. Aplica as regras de exceção dos Correios:
     $$\text{Soma} = \sum_{i=0}^{7} d_i \times w_i, \quad \text{Resto} = \text{Soma} \pmod{11}$$
     Se $\text{Resto} = 0 \implies \text{DV} = 5$; se $\text{Resto} = 1 \implies \text{DV} = 0$; caso contrário $\text{DV} = 11 - \text{Resto}$.
   - **Mapeamento de Prefixos Oficiais:**
     - **PAC:** `PB`, `PC`, `PD`, `PI`, `PJ`, `PK`, `PL`, `PN`, `PM`, `PE`, `AP`.
     - **SEDEX:** `SB`, `SC`, `SE`, `SF`, `SG`, `SI`, `SJ`, `SK`, `SL`, `SM`, `SN`, `SO`, `SP`, `SQ`, `SR`, `SS`, `ST`, `SU`, `SV`, `SW`, `SX`, `SY`, `SZ`, `DM`, `DJ`, `DN`, `DU`, `OA`, `OB`, `OC`.
   - **Funções Exportadas:**
     - `validarCodigoCorreios(codigo, servicoEsperado)`: Validação com retorno estruturado `{ valido: boolean; servicoDetectado?: 'PAC' | 'SEDEX' | 'OUTRO'; erro?: string }`.
     - `detectarServicoPorCodigo(codigo)`: Identifica automaticamente se um código informado pertence à modalidade PAC ou SEDEX.
     - `formatarCodigoCorreios(codigo)`: Higieniza e formata o código em caixa alta e remove espaços ou caracteres espúrios.

2. **Edge Function Resiliente (`melhor-envio-despacho/index.ts`):**
   - **Roteamento Inteligente de Rastreio:** Ao receber `acao = 'sincronizar_rastreio'`, verifica se o envio é Correios ou se o código é SRO (`isCorreios`).
   - **Blindagem contra Contaminação de Ordens:** Evita consultar ordens antigas ou sandbox do Melhor Envio para encomendas despachadas fisicamente no balcão dos Correios.
   - **Integração GraphQL com Melhor Rastreio:** Consulta `findByTrackingCode` para obter movimentações em tempo real.
   - **Preservação de Integridade:** Se o pacote já se encontra com status `entregue` no banco ou no histórico de movimentações, o status é mantido como definitivo, impedindo regressão indevida para "despachado". Atualiza `pedidos.status = 'entregue'` quando o pedido se encontrava como `enviado`.

3. **Interface do Modal de Rastreamento (`ModalRastreioPedido.tsx`):**
   - **Stepper Integrado:** Exibe o progresso macro com marcos de tempo baseados nos eventos reais:
     - *Pedido Realizado & Confirmado*
     - *Etiqueta Emitida & Despachado*
     - *Objeto Postado na Agência*
     - *Em Trânsito*
     - *Saiu para Entrega*
     - *Objeto Entregue* (com destaque visual esmeralda e data/hora oficial).
   - **Histórico Cronológico Detalhado:** Apresenta cada movimentação registrada (unidades de tratamento, agências, centros de distribuição, cidade/UF e descrições do carteiro).
   - **Ações Rápidas:** Acesso direto ao Portal dos Correios, Melhor Rastreio e envio de mensagem formatada para o WhatsApp do cliente.

### 5.9 Motor de Inteligência Calibrada System One (TypeSafe AI / Jev)
O HUBI integra a tecnologia **TypeSafe AI (modelo Jev)** para tomada de decisões semânticas rápidas, estruturadas e calibradas por probabilidades, sem o custo, lentidão ou risco de alucinação de texto de LLMs gerativos tradicionais.

1. **Blindagem e Governança de Segredos (`supabase-rls-guard` & `pii-leak-detector`):**
   - A chave de autenticação do TypeSafe (`TYPESAFE_API_KEY`) é mantida estritamente no cofre de segredos do servidor (*Supabase Secrets / Vault*), nunca exposta no bundle do front-end (`VITE_*`).
   - Todas as requisições do navegador são mediadas pela Edge Function oficial.

2. **Supabase Edge Function (`supabase/functions/typesafe-eval/index.ts`):**
   - **Endpoint:** `POST https://<project-ref>.supabase.co/functions/v1/typesafe-eval`
   - **Deploy:** `npx supabase functions deploy typesafe-eval --no-verify-jwt`
   - **Mapeamento de Entrada:**
     - `state`: String ou objeto JSON estruturado contendo o contexto a ser julgado (ex: mensagem do cliente, itens da sacola, histórico recente).
     - `questions`: Dicionário contendo perguntas com suas respectivas primitivas, instruções e critérios.
     - `model`: Modelo alvo (padrão: `jev-latest`).
   - **Comunicação:** Dispara requisições autenticadas diretamente para `https://api.typesafe.ai/v1/systemone`.
   - **Sanitização de Exceções:** Converte códigos de erro da API TypeSafe (401, 429, 422) em retornos padronizados em `pt-BR`, sem expor chaves ou rastros internos.

3. **Camada de Consumo Front-end (`src/services/typesafeService.ts`):**
   - Provê interface estrita e utilitários tipados em TypeScript para o ecossistema React:
     - `typesafeService.avaliar(estado, perguntas, modelo?)`: Despacha a avaliação via `supabase.functions.invoke('typesafe-eval')`.
     - `typesafeService.criarChoice(instrucoes, criterios)`: Primitiva para seleção exclusiva entre opções concorrentes com distribuição de probabilidade e nível de confiança.
     - `typesafeService.criarNoul(instrucoes, criterios?)`: Primitiva para avaliação booleana (sim/não) retornando a probabilidade de verdade (0.0 a 1.0).
     - `typesafeService.criarScore(instrucoes, niveis)`: Primitiva para avaliação ordinal com níveis descritivos ordenados.
   - **Padrões de Uso no HUBI:**
     - Triagem de intenção e urgência em mensagens recebidas via WhatsApp.
     - Classificação automática de dúvidas comerciais vs. operacionais no atendimento do Catálogo Online.
     - Detecção inteligente de comandos de sacola e pedidos de atacado por volume.

### 5.10 Suíte Especializada de Micro-serviços Jev / TypeSafe AI
Para evitar LLMs generalistas lentos e custosos nas operações transacionais diárias, o HUBI dispõe de uma suíte de micro-serviços construídos com julgamentos calibrados do modelo **Jev (System One)**:
1. **`addressParserJevService.ts` (Parser de Endereços):**
   - Transforma mensagens de texto livre enviadas por clientes em WhatsApp em objetos estruturados de endereço (`logradouro`, `numero`, `bairro`, `cidade`, `uf`, `cep`), contornando abreviações ou falta de pontuação.
2. **`cashAuditJevService.ts` (Auditoria Inteligente de Caixa):**
   - Analisa discrepâncias entre saldo esperado e saldo declarado em fechamentos de turno, identificando se a quebra/sobra decorre de erro operacional isolado, taxa de cartão não lançada ou padrão recorrente que demande atenção do gerente.
3. **`creditRiskJevService.ts` (Risco de Crédito no Fiado):**
   - Avalia o perfil de pontualidade, histórico de quitações e limite comprometido do cliente para sugerir aprovação, redução ou bloqueio preventivo de novas vendas a prazo.
4. **`orderGuardJevService.ts` (Guardião de Integridade de Pedidos):**
   - Analisa pedidos antes do despacho para alertar contra inconsistências de cubagem, divergências entre modalidade de frete e CEP de destino ou tentativas de fraude de valores.
5. **`dashboardJevService.ts` (Diagnósticos do Cockpit F1):**
   - Gera diagnósticos operacionais sintéticos baseados nos dados das metas da loja (ex: alertando sobre queda de ticket médio ou aumento de CMV) sem alucinações.
6. **`rubiCatalogoJevService.ts` & `catalogJevService.ts` (Atendimento Virtual na Vitrine):**
   - Atua na vitrine auxiliando o consumidor a escolher variações compatíveis, sugerindo produtos complementares e tirando dúvidas comerciais instantaneamente.

### 5.11 Gerenciamento de Pilha de Overlays e Histórico Mobile (`overlayStackService.ts` & `useRegisterOverlay.ts`)
Para garantir uma experiência de navegação nativa e fluida em dispositivos móveis e navegadores:
1. **Pilha LIFO de Modais (`overlayStackService.ts`):**
   - Mantém uma lista ordenada em memória de todas as caixas de diálogo, gavetas (*drawers*) e modais abertos no aplicativo.
2. **Sincronização com o Botão Voltar do Dispositivo (`popstate`):**
   - A cada abertura de overlay, registra um estado leve no histórico do navegador (`window.history.pushState({ hubiOverlayId })`).
   - Quando o operador pressiona o botão físico ou gesto de "Voltar" do celular, o serviço intercepta o evento `popstate`, desempilha exclusivamente o modal superior (`onClose()`) e cancela a navegação, impedindo que a aplicação saia da tela do PDV ou descarregue o carrinho.
3. **Interceptação da Tecla ESC:**
   - No computador desktop, a tecla ESC fecha progressivamente os modais de trás para frente, garantindo descarte ordenado.
4. **Hook Reativo `useRegisterOverlay`:**
   - Permite que qualquer componente registre e desregistre seus modais na pilha com uma única linha de código e descarte automático ao desmontar o componente.

### 5.12 Roteamento Híbrido da Rubi IA e Base de Conhecimento Local (`rubiRouterService.ts`)
O assistente da loja opera sob uma arquitetura de 3 estágios que prioriza velocidade de resposta e economia de recursos:
1. **Orçamento Rígido de Latência (< 800ms):**
   - O usuário não aguarda carregamentos sequenciais pesados de todo o banco de dados.
2. **Estágio 1 — Classificação Instantânea com Jev (~250ms):**
   - A pergunta do operador é classificada pelo modelo Jev em categorias estritas: `CONSULTA_CAIXA`, `GIRO_ESTOQUE`, `VENDAS_PERIODO`, `CREDITO_FIADO`, `TUTORIAL_SISTEMA` ou `CONVERSA_GERAL`.
3. **Estágio 2 — Execução Direcionada sob Demanda:**
   - **Tutoriais e Dúvidas de Sistema:** Atendidos instantaneamente via base de conhecimento local compilada em `tutoriaisHubiService.ts`, sem custo de chamada externa.
   - **Consultas Operacionais:** Apenas a tabela necessária é consultada com filtros estritos (ex: se o usuário perguntou sobre o caixa, busca apenas a sessão de caixa ativa).
4. **Estágio 3 — Motor Gerativo (`geminiService.ts`):**
   - Acionado apenas quando a pergunta envolver conselhos criativos abertos, estratégias de marketing ou análise textual aprofundada, recebendo o contexto já sintetizado e seguro.

#### 5.12.1 Centralização e Governança da Chave Gemini (BYOK Seguro)
Para garantir governança absoluta, segurança operacional e transparência para o lojista:
1. **Ponto Único e Obrigatório de Configuração (`ConfiguracoesLoja.tsx`):**
   - Campo obrigatório **"Chave de API do Google Gemini (Obrigatório)"** em *Configurações > Dados da Loja / IA*.
   - Validação bloqueante: a loja não pode ser salva sem o preenchimento da chave. Caso o lojista tente salvar em branco, a submissão é bloqueada, a aba de Dados da Loja é focalizada e um alerta claro em pt-BR é disparado.
   - Modal didático ilustrado `ModalComoObterGeminiApiKey.tsx` integrado com botão `[ Como obter a chave ]`, instruindo a criação gratuita de credencial no Google AI Studio em 4 passos.
2. **Persistência Relacional Pura:**
   - A credencial é armazenada na coluna relacional `gemini_api_key TEXT NOT NULL` da tabela `public.lojas` e sincronizada com `configuracoes_extras.ia.gemini_api_key`.
   - Proibição absoluta de armazenamento de segredos e chaves de API em `localStorage` ou variáveis desprotegidas no navegador.
3. **Erradicação de Modais e Solicitações Secundárias:**
   - Extintos todos os modais, botões flutuantes e prompts secundários de chave em `ProdutoCadastro.tsx` e `ProdutosMobile.tsx`.
   - Consumo transparente: a chave cadastrada na loja é injetada automaticamente para geração de títulos, descrições, assistente Rubi e catálogo online sem que operadores ou clientes finais precisem digitar qualquer chave.
4. **Proxy Server-Side Zero-Trust (`gemini-proxy`):**
   - Todas as requisições gerativas são mediadas pela Edge Function oficial `gemini-proxy`, eliminando o tráfego de chaves no bundle e prevenindo exposição no navegador.

### 5.13 Infraestrutura de Monetização SaaS, Multi-Lojas e Mercado Pago
A monetização do HUBI adota arquitetura de licença anual autônoma por unidade (`loja_id`), vinculada à camada de organização/conglomerado (`organizacoes`), eliminando qualquer risco de inadimplência cruzada:
1. **Ciclo de Vida Autônomo por Unidade:**
   - **Trial de Degustação (7 dias):** Toda nova filial cadastrada recebe automaticamente 7 dias corridos de acesso integral e irrestrito.
   - **Anuidade HUBI (12 meses):** Licença faturada em R$ 598,80 (equivalente a R$ 49,90/mês, parcelável em até 12x no Cartão de Crédito ou Pix à vista no Mercado Pago).
   - **Régua de Alerta de 7 Dias:** Nos últimos 7 dias da vigência de uma filial, o sistema ativa um banner informativo no topo da aplicação convocando o gestor para renovação antecipada. A renovação soma +365 dias ao vencimento atual, sem perda de dias restantes.
   - **Isolamento de Inadimplência:** Se uma filial expirar sem pagamento, o bloqueio operacional aplica-se estritamente à filial devedora (`TelaBloqueioAssinatura.tsx`), permitindo alternar a operação para outras filiais ativas do conglomerado sem interrupção.
2. **Edge Function `hubi-criar-assinatura-mp`:**
   - Gera a preferência de pagamento oficial no Mercado Pago com `external_reference = loja.id`, `installments = 12` e `unit_price = 598.80`.
   - Registra auditoria com status `pendente` na tabela `public.hubi_assinaturas_pagamentos` e armazena `mp_preference_id` na loja.
3. **Edge Function `hubi-webhook-mp` & Desbloqueio Realtime:**
   - Recebe as notificações de `payment` do Mercado Pago e valida a autenticidade diretamente na API REST do gateway.
   - Quando o status é `approved`, atualiza a loja para `status_assinatura = 'ativo'`, calcula a nova vigência (`assinatura_fim_em`), conclui a auditoria em `hubi_assinaturas_pagamentos` e propaga o evento instantaneamente para o front-end via `Supabase Realtime`, eliminando a necessidade de recarregamento manual pelo usuário.

### 5.14 Observabilidade Centralizada, Idempotência e Arquitetura de Dados Mestres (GDM)
1. **Infraestrutura Centralizada de Logs (`loggerService.ts` / `public.sistema_logs`):**
   - Tabela relacional normalizada com isolamento RLS multi-tenant (`loja_id`, `organizacao_id`, `usuario_id`, `nivel`, `origem`, `contexto`, `mensagem`, `codigo_erro`, `stack_trace`, `rota_url`, `dispositivo_info`).
   - Fila assíncrona não-bloqueante (buffer em lote a cada 4 segundos ou 10 entradas) garantindo zero impacto na experiência do PDV.
   - Sanitizador nativo de PII em conformidade estrita com LGPD (mascaramento automático de CPF, CNPJ, WhatsApp, e-mail e tokens de API).
   - Função nativa de expurgo automático de retenção de 30 dias (`public.expurgar_sistema_logs_antigos()`).
2. **Idempotência Operacional no Fechamento de Vendas (`VendaService`):**
   - Transmissão de `clientRequestId` exclusivo por tentativa de checkout.
   - Verificação preventiva em `public.pedidos` evitando duplicidade de vendas em caso de instabilidade de rede ou cliques múltiplos do operador.
   - Tratamento defensivo com cancelamento automático do cabeçalho em falhas parciais de itens ou pagamentos para eliminar pedidos órfãos/fantasmas.
3. **Arquitetura de Dados Mestres GDM (`gdmCatalogService.ts` / `src/types/gdm.ts`):**
   - Padronização de contratos canônicos (`GdmProdutoCanonico`, `GdmVariacaoCanonica`).
   - Mecanismo seguro de clonagem de catálogo mestre entre unidades do mesmo conglomerado, permitindo expansão rápida de filiais com replicação seletiva de categorias, regras de preço e variações de estoque.

### 5.15 Integração Nativa com Mercado Livre: Serviços Frontend e Edge Functions
1. **Camada de Serviços Frontend (`src/services/mercadoLivreService.ts`):**
   - Centraliza todas as interações da interface com o ecossistema Mercado Livre.
   - **Resiliência de Sessão Auth:** Executa `await supabase.auth.refreshSession()` preventivamente caso `supabase.auth.getSession()` retorne nulo, garantindo a recuperação da sessão persistida antes de gerar links de autorização.
   - **Métodos Principais:**
     - `obterUrlAutorizacao(lojaId)`: Invoca a Edge Function `ml-oauth?action=authorize_url` para obter a URL assinada com HMAC.
     - `buscarContaConectada(lojaId)`: Retorna as credenciais e status de conexão da tabela `marketplace_contas`.
     - `desconectarConta(lojaId)`: Revoga e exclui o vínculo de marketplace da loja.
     - `listarAnuncios(lojaId)`: Consulta os anúncios sincronizados e mapeados em `marketplace_anuncios`.
     - `vincularAnuncio(lojaId, dados)`: Cria ou atualiza o vínculo entre anúncio/variação ML e produto/variação HUBI.
     - `baixarEtiquetaEnvio(lojaId, shipmentId)`: Dispara download direto do PDF de envio via Edge Function `ml-etiquetas`.
2. **Suíte de Edge Functions Especializadas:**
   - **`ml-oauth` (`supabase/functions/ml-oauth/index.ts`):**
     - Orquestrador OAuth 2.0 operando com `verify_jwt = false`.
     - Tratamento imediato de preflight CORS (`OPTIONS` retornando status 200).
     - Rota prioritária de callback GET com verificação de assinatura HMAC (`ML_STATE_HMAC_SECRET`).
     - Troca de `code` por tokens oficiais e persistência transacional em `marketplace_contas` com busca defensiva prévia antes de `UPDATE`/`INSERT`.
     - Redirecionamento final HTTP 302 com fallback para a URL de produção (`https://hubi-studio.ai.studio`).
   - **`ml-estoque-sync` (`supabase/functions/ml-estoque-sync/index.ts`):**
     - Sincronização remota de estoque push via API REST (`PUT https://api.mercadolibre.com/items/{item_id}`).
     - Renovação automática de access token expirado utilizando refresh token em caso de erro 401.
   - **`ml-webhook` (`supabase/functions/ml-webhook/index.ts`):**
     - Receptor oficial de webhooks (`orders_v2`). Registra o payload bruto em `marketplace_pedidos_webhook` e invoca a RPC atômica `processar_pedido_mercado_livre_atomico`.
   - **`ml-etiquetas` (`supabase/functions/ml-etiquetas/index.ts`):**
     - Proxy autenticado com a API de Shipments do Mercado Livre (`/shipment_labels`) para entrega direta de etiquetas de despacho em PDF ou ZPL.
3. **Mapeador de Dados Canônicos (`src/utils/gdmMercadoLivreMapper.ts`):**
   - Utilitário que normaliza atributos de anúncios brutos do Mercado Livre para o modelo canônico de catálogo do HUBI (`GdmProdutoCanonico`), facilitando a conversão de variações de cor, tamanho e voltagem.

### 5.16 Gestão de Configurações da Plataforma e Assinaturas (`configuracoesPlataformaService.ts` & `useAssinaturaStatus.ts`)
1. **Serviço de Parâmetros Globais (`src/services/configuracoesPlataformaService.ts`):**
   - Fornece leitura e atualização da tabela singleton `public.configuracoes_plataforma`.
   - Utiliza tipagem estrita `ConfiguracoesPlataformaHubi` (`dias_trial`, `valor_mensal_base`, `valor_anual_base`, `email_super_admin`, `whatsapp_suporte`, `modo_manutencao`, `mensagem_manutencao`).
   - Implementa cache local em memória com expiração para garantir altíssimo desempenho sem sobrecarga de leituras no banco.
2. **Hook de Ciclo de Vida de Assinatura (`src/hooks/useAssinaturaStatus.ts`):**
   - Calcula em tempo real o estado de vigência da filial:
     - Período de cortesia (trial): calculado a partir de `loja.criado_em` + `dias_trial` configurados dinamicamente na plataforma (padrão de 7 dias).
     - Período de anuidade ativa: verificação de `loja.assinatura_fim_em` e flags de status.
   - Expõe valores de referência formatados para apresentação na UI (`valorMensalReferencia`, `valorAnualReferencia`).
3. **Componentes de Apresentação e Administração:**
   - **`CardParametrosHubiAdmin.tsx`:** Painel administrativo interativo integrado na aba "Geral" de `ConfiguracoesLoja.tsx`, renderizado exclusivamente quando o usuário autenticado for o Super Admin (`5585997374372@hubi.app`).
   - **`BannerAssinaturaTop.tsx`:** Tarja superior de trial com fundo vermelho sólido, tipografia 100% branca pura, texto de dias restantes centralizado horizontalmente e botão de conversão rápida alinhado lado a lado ao valor.

### 5.17 Motor e Ledger da Caderneta de Mercadinho (`cadernetaService.ts`)
1. **Regras de Negócio e Cálculo de Ciclo Temporal:**
   - **`calcularProximoVencimento(diaVencimento, dataBase)`:** Determina com precisão milimétrica a data do próximo acerto da fatura mensal. Caso o dia alvo no mês atual já tenha passado, projeta para o mês subsequente, tratando limites de meses com 28, 29 ou 30 dias (ex: dia 31 em fevereiro converge para o último dia válido do mês).
   - **`obterCicloReferenciaAtual(diaVencimento, dataBase)`:** Retorna a competência fiscal no formato `YYYY-MM`.
2. **Operações Contábeis e Ledger:**
   - **`obterResumoCliente(clienteId, lojaId)`:** Consolida instantaneamente limite contratado, saldo devedor atual, saldo disponível e data do próximo vencimento.
   - **`registrarCompraCaderneta(lojaId, clienteId, pedidoId, valor, usuarioId, observacoes)`:** Grava o débito em `public.caderneta_lancamentos` com snapshot do saldo anterior e posterior, e incrementa atômica e simultaneamente `clientes.saldo_devedor_caderneta`.
   - **`registrarPagamentoCaderneta(lojaId, clienteId, valor, formaPagamentoId, usuarioId, observacoes)`:** Registra a amortização ou liquidação total, decrementando o saldo devedor e vinculando o meio de pagamento financeiro.
   - **`listarExtratoCliente(lojaId, clienteId)`:** Retorna a linha do tempo cronológica com descrição de compras, pedidos vinculados e baixas efetuadas.

### 5.18 Higienização Telefônica Brasileira e Parser Multi-Origem (`clientImportExportService.ts`)
1. **Algoritmo de Normalização e Higienização (`sanitizarTelefoneBrasileiro`):**
   - Limpa ruídos de importação, caracteres não-dígito, sufixos de mensageria (`@c.us`, `@s.whatsapp.net`) e múltiplos telefones concatenados por `:::` ou `/`.
   - Remove o código internacional `55` quando presente em números de 12 ou 13 dígitos.
   - **Injeção de DDD de Fallback:** Extrai o DDD padrão da loja e o insere automaticamente em números locais salvos sem DDD (8 ou 9 dígitos).
   - **Ajuste Automático do Nono Dígito:** Analisa a faixa numérica da Anatel (dígitos `6`, `7`, `8` ou `9` após o DDD). Se o número possuir 10 dígitos, adiciona o nono dígito `9` antes dos 8 dígitos locais, padronizando para `(DD) 9XXXX-XXXX`. Telefones fixos mantêm o padrão de 10 dígitos.
   - **Chave Canônica de Deduplicação:** Gera a chave única `DDD + 8 últimos dígitos` para cruzamento à prova de falhas com a base existente.
2. **Mapeador Polimórfico de Colunas:**
   - Reconhece colunas do **Google Contacts CSV** (`Given Name`, `Family Name`, `Phone 1 - Value`, `Address 1 - Formatted`), extensões do **WhatsApp Web** (`Saved Name`, `Public Name`, `Display Name`, `Phone`, `Number`, `wa_id`, `Label`) e o layout padrão **HUBI**.
3. **Persistência em Chunks e Tolerância a Falhas:**
   - Executa inserções em lotes de 50 registros (`TAMANHO_LOTE = 50`) com fallback linha por linha em caso de restrição de schema, garantindo altíssima performance com isolamento multi-tenant `.eq('loja_id', lojaId)`.
4. **Geradores de Modelos:**
   - `downloadModeloSimplificadoXLSX()` e `downloadModeloSimplificadoCSV()` com as 4 colunas essenciais (*Nome*, *WhatsApp*, *Endereço*, *Observações*).

### 5.19 Carteira Pré-Paga (Wallet) e Motor Híbrido de Notificações WhatsApp (`whatsappWalletService.ts`)
1. **Modelagem Relacional e Colunas de Governança (`supabase/migrations/20261025_carteira_whatsapp_e_motor_hibrido.sql` & `20261102_add_flags_disparo_whatsapp_lojas.sql`):**
   - **Tabela `public.lojas`:**
     - `whatsapp_auto_ativo BOOLEAN NOT NULL DEFAULT FALSE`: Habilita/desabilita o envio automático de notificações via API oficial.
     - `wpp_auto_pedido_confirmado BOOLEAN NOT NULL DEFAULT TRUE`: Disparo automático ao confirmar novo pedido do catálogo.
     - `wpp_auto_pesagem_concluida BOOLEAN NOT NULL DEFAULT TRUE`: Disparo automático ao liberar pagamento de itens pesáveis.
     - `wpp_auto_status_separacao BOOLEAN NOT NULL DEFAULT FALSE`: Disparo automático em mudanças de status do pedido.
     - `wpp_auto_pronto_retirada BOOLEAN NOT NULL DEFAULT TRUE`: Disparo automático quando o pedido está pronto para retirada.
     - `wpp_auto_despacho_rastreio BOOLEAN NOT NULL DEFAULT TRUE`: Disparo automático com código e link de rastreio de envio.
     - `wpp_auto_pedido_entregue BOOLEAN NOT NULL DEFAULT FALSE`: Disparo automático quando a entrega é concluída com sucesso.
     - `wpp_auto_recibo_venda BOOLEAN NOT NULL DEFAULT FALSE`: Disparo automático do recibo digital de venda no PDV Balcão.
     - `wpp_auto_comprovante_fiado BOOLEAN NOT NULL DEFAULT TRUE`: Disparo automático do comprovante de lançamento na caderneta/fiado.
     - `whatsapp_saldo NUMERIC(12,2) NOT NULL DEFAULT 2.00`: Saldo financeiro pré-pago da loja (inicia com R$ 2,00 de bônus de degustação).
     - `whatsapp_bonus_expira_em TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '7 days')`: Validade do bônus inicial restrita aos 7 primeiros dias de trial da loja.
     - `whatsapp_alerta_saldo_baixo NUMERIC(10,2) NOT NULL DEFAULT 5.00`: Limite para disparo de alerta visual de saldo acabando no topo do painel.
   - **Tabela Singleton `public.configuracoes_plataforma`:**
     - `custo_disparo_whatsapp NUMERIC(10,2) NOT NULL DEFAULT 0.15`: Tarifa cobrada da carteira do lojista por disparo de template ativo fora da janela de 24h.
     - `valor_minimo_recarga_whatsapp NUMERIC(10,2) NOT NULL DEFAULT 10.00`: Valor mínimo permitido para depósito/recarga via Pix.
     - `credito_bonus_trial_whatsapp NUMERIC(10,2) NOT NULL DEFAULT 2.00`: Valor de cortesia concedido na criação da loja.
   - **Tabela `public.clientes`:**
     - `whatsapp_ultima_interacao_cliente_em TIMESTAMPTZ NULL`: Atualizado automaticamente para `NOW()` pela Edge Function `whatsapp-webhook` sempre que o cliente envia uma mensagem para a loja (habilita a janela gratuita de 24h da Meta).
   - **Nova Tabela `public.loja_whatsapp_transacoes` (Ledger Auditável da Carteira com RLS estrito via `public.usuario_pertence_loja(loja_id)`):**
     - Colunas tipadas: `id` (`UUID PK`), `loja_id` (`UUID FK`), `usuario_id` (`UUID NULL FK`), `pedido_id` (`UUID NULL FK`), `cliente_id` (`UUID NULL FK`), `tipo` (`VARCHAR(25)` — `'bonus_inicial'`, `'recarga_pix'`, `'consumo_disparo'`, `'expiracao_bonus'`, `'estorno'`), `evento_gatilho` (`VARCHAR(40)`), `valor` (`NUMERIC(12,2)`), `saldo_anterior` (`NUMERIC(12,2)`), `saldo_posterior` (`NUMERIC(12,2)`), `mp_payment_id` (`TEXT UNIQUE NULL`), `status_pagamento` (`VARCHAR(20)` — `'pendente'`, `'concluido'`, `'cancelado'`), `descricao` (`TEXT`), `criado_em` (`TIMESTAMPTZ`).
2. **Árvore de Decisão do Motor Híbrido (`whatsappWalletService.ts` & Edge Function `whatsapp-outbound-dispatch`):**
   - **Passo 1 — Expiração do Bônus de 7 Dias:** Caso a loja não possua recarga paga (`tipo = 'recarga_pix' AND status_pagamento = 'concluido'`) e `NOW() > loja.whatsapp_bonus_expira_em`, zera o saldo residual de bônus via RPC `debitar_saldo_whatsapp_atomico` (`tipo = 'expiracao_bonus'`).
   - **Passo 2 — Rota 1 (Janela de 24h Aberta — Custo Zero):** Se `clientes.whatsapp_ultima_interacao_cliente_em` ocorreu há menos de 24 horas, dispara a mensagem em segundo plano via Meta Cloud API como mensagem de sessão livre sem debitar saldo (`modoEnvio: 'auto_janela_24h'`).
   - **Passo 3 — Rota 2 (Fora da Janela de 24h com Automação Ativa e Saldo Disponível — Disparo Tarifado):** Se `loja.whatsapp_auto_ativo === true`, a flag específica do evento (`loja[wpp_flag] === true`) e `loja.whatsapp_saldo >= custo_disparo_whatsapp`, dispara via Meta Cloud API e executa débito atômico (`SELECT ... FOR UPDATE`) via RPC `debitar_saldo_whatsapp_atomico` (`modoEnvio: 'auto_tarifado'`).
   - **Passo 4 — Rota 3 (Fallback Manual Gratuito):** Se `whatsapp_auto_ativo === false`, flag desativada ou saldo insuficiente, retorna `modoEnvio: 'manual_link'` com a URL pré-formatada `https://api.whatsapp.com/send?phone=...&text=...` para abertura manual gratuita pelo operador.
3. **Recarga Instantânea via Pix Mercado Pago:**
   - **Edge Function `hubi-criar-recarga-whatsapp-mp`:** Valida `valor_recarga >= valor_minimo_recarga_whatsapp`, registra transação pendente em `loja_whatsapp_transacoes` e gera Pix dinâmico na API oficial do Mercado Pago com `external_reference = "whatsapp_wallet:${loja_id}:${transacao_id}"`.
   - **Edge Function `hubi-webhook-mp`:** Detecta notificações com prefixo `whatsapp_wallet:` e, quando `status === 'approved'`, invoca a RPC idempotente `creditar_recarga_whatsapp_atomico`, somando o valor em `lojas.whatsapp_saldo`, ativando `whatsapp_auto_ativo = true` e notificando o front-end via Supabase Realtime.

### 5.20 Fluxo Parametrizável de Pedidos com Itens por Quilo / Pesagem Posterior

O HUBI conta com um motor completo para comércio de hortifrúti, açougues, frios e produtos vendidos por peso ou a granel, onde a precificação final depende da conferência física dos itens na balança antes da liquidação financeira definitiva.

```mermaid
sequenceDiagram
    autonumber
    actor Cliente as Cliente (Catálogo PWA)
    participant Cat as CatalogoPublico
    participant Supa as Supabase (PostgreSQL)
    participant Ret as Retaguarda / PDV
    participant Bal as ModalConferenciaPesagemPedido
    participant Wpp as whatsappWalletService
    participant Pay as ModalPagamentoFechamentoCatalogo

    Cliente->>Cat: Monta pedido com itens vendidos por kg
    Note over Cat: loja.exigir_pesagem_previa_pagamento = TRUE
    Cliente->>Cat: Conclui checkout
    Cat->>Supa: Grava pedido (status_pagamento = 'aguardando_pesagem')
    Cat-->>Cliente: Notifica retenção de pagamento para aferição de peso
    Ret->>Bal: Operador abre pedido e informa pesos da balança
    Bal->>Bal: Recalcula subtotais, frete proporcional e total final
    Bal->>Supa: Atualiza itens_pedido (peso_real_kg) e pedidos (totais)
    Bal->>Supa: Baixa física de estoque (EstoquePedidoService)
    Bal->>Supa: Registra auditoria em historico_pedidos
    Bal->>Wpp: Dispara notificação com deep link (?pagar_pedido={id})
    Wpp-->>Cliente: Recebe WhatsApp com total apurado e link de pagamento
    Cliente->>Pay: Acessa catálogo via deep link e escolhe forma de quitação
    Pay->>Supa: Quita pedido via Pix / Caderneta / Entrega (Realtime sync)
```

1. **Modelagem Relacional de Suporte a Itens por Quilo e Precisão Decimal:**
   - **Precisão de 3 Casas Decimais (`NUMERIC(12,3)`):** Em conformidade com a diretriz `anti-jsonb-linter`, a manipulação de frações de peso opera exclusivamente com colunas numéricas tipadas (`produtos.quantidade_estoque`, `variacoes_produto.quantidade_estoque`, `itens_pedido.quantidade`, `itens_pedido.quantidade_solicitada`, `itens_pedido.peso_solicitado_kg`, `itens_pedido.peso_real_kg`).
   - **Colunas no Cadastro Mestre (`public.produtos`):**
     - `tipo_unidade VARCHAR(10) DEFAULT 'un'`: Unidade mestre (`'kg'`, `'un'`, `'l'`, `'m'`).
     - `unidade_medida VARCHAR(10) NOT NULL DEFAULT 'UN'`: Sigla padronizada (`'KG'`, `'UN'`).
     - `permite_fracionado BOOLEAN NOT NULL DEFAULT FALSE`: Habilita digitação decimal no carrinho e PDV.
     - `venda_por_peso BOOLEAN NOT NULL DEFAULT FALSE`: Sinaliza precificação por quilograma aferido em balança.
     - `codigo_balanca INTEGER NULL`: Código interno do produto configurado na balança etiquetadora.
   - **Colunas de Snapshot nas Linhas do Pedido (`public.itens_pedido`):**
     - `tipo_unidade VARCHAR(10) NULL`: Herdado do produto no ato da inserção para direcionar a conferência.
     - `unidade_medida VARCHAR(10) NOT NULL DEFAULT 'UN'`: Sigla congelada no momento da compra.
     - `quantidade_solicitada NUMERIC(12,3) NULL`: Quantidade ou peso original estimado pelo cliente.
     - `peso_solicitado_kg NUMERIC(12,3) NULL`: Peso de referência informado no catálogo online.
     - `peso_real_kg NUMERIC(12,3) NULL`: Peso definitivo pesado e validado pelo operador na retaguarda.
     - `quantidade NUMERIC(12,3) NOT NULL`: Quantidade final adotada para recálculo do subtotal (`peso_real_kg * preco_venda_unitario`).
   - **Decodificação de Etiquetas de Balança Comercial (`pesagemSchema.ts`):**
     - Função `decodificarEtiquetaBalancaEan13`: Realiza o parsing de códigos de barras padrão EAN-13 brasileiro iniciados com o dígito `2` (`2 CCCCC W/V WWWW D`), extraindo com exatidão o código do produto na balança e o peso em gramas (ou valor em centavos) para lançamento instantâneo no PDV.
   - **Modal de Entrada de Peso Fracionado (`ModalInputPesoFracionado.tsx`):**
     - Integrado a `PosCheckout.tsx`, `PosCheckoutMobile.tsx` e `CatalogoPublico.tsx`.
     - Permite entrada tátil por 3 modos intercambiáveis: **Quilos** (ex: `1.250 kg`), **Gramas** (ex: `1250 g`) ou **Valor em Reais** (ex: `R$ 15,00`), calculando automaticamente o peso equivalente em tempo real com base no preço do quilo.

2. **Parametrização por Loja e Retenção de Pagamento no Catálogo (`lojas.exigir_pesagem_previa_pagamento`):**
   - **Regra de Negócio Relacional:** A coluna `exigir_pesagem_previa_pagamento BOOLEAN NOT NULL DEFAULT FALSE` na tabela `public.lojas` permite ao estabelecimento reter a cobrança imediata de pedidos online sempre que houver produtos pesáveis no carrinho (`temItemPorQuiloNoCarrinho`).
   - **Fechamento do Carrinho sem Cobrança Imediata:**
     - Quando ativada a exigência, o catálogo omite a solicitação de pagamento antecipado (Pix dinâmico ou cartão) na etapa final de checkout.
     - O pedido é gravado no banco de dados com:
       - `status = 'pendente'`
       - `status_pagamento = 'aguardando_pesagem'`
       - `forma_pagamento_catalogo = 'aguardando_pesagem'`
     - Os pesos/quantidades solicitados pelo cliente são salvos em `quantidade_solicitada` e `peso_solicitado_kg`.
     - A interface exibe aviso claro e transparente ao cliente: *"Seu pedido contém itens por peso. Nossa equipe fará a pesagem exata dos produtos e enviará o valor final com link para pagamento no seu WhatsApp."*.

3. **Conferência e Aferição de Balança na Retaguarda/PDV (`ModalConferenciaPesagemPedido.tsx`):**
   - **Sinalização Operacional:** Na Central de Pedidos Desktop (`PedidosLista.tsx`) e Mobile (`PedidosListaMobile.tsx`), pedidos com `status_pagamento = 'aguardando_pesagem'` ganham destaque com badge âmbar/esmeralda e botão direto *"Pesar Pedido (Balança)"*.
   - **Aferição Ágil com Balança:**
     - O modal lista exclusivamente os itens por quilo (`tipoUnidade === 'kg' || ehPesavel`), permitindo digitação veloz com tolerância a vírgula e ponto numérico (`handleAlterarPeso`).
     - Itens convencionais em unidades (`un`) permanecem protegidos e inalterados na lista, entrando no somatório global de totais.
   - **Recálculo Atômico em Memória:**
     - Recalcula instantaneamente o subtotal de cada item pesado (`Math.round(pesoAferido * precoUnitario * 100) / 100`), o somatório de produtos (`subtotalProdutos`), descontos globais e cupons, frete fixo ou dinâmico e o `valorTotalDefinitivo`, apontando a variação monetária (`diferencaTotal`).
   - **Persistência Transacional em 5 Etapas:**
     1. **Atualização das Linhas (`itens_pedido`):** Atualiza em lote com `quantidade = pesoAferido`, `peso_real_kg = pesoAferido`, `unidade_medida = 'KG'`, `tipo_unidade = 'kg'` e `subtotal = pesoAferido * precoUnitario`.
     2. **Atualização do Pedido Mestre (`pedidos`):** Atualiza `subtotal`, `subtotal_produtos`, `valor_total`, `saldo_devedor`, avança o status operacional para `status = 'confirmado'` e altera `status_pagamento = 'aguardando_pagamento'`.
     3. **Baixa Idempotente de Estoque (`EstoquePedidoService.baixarEstoquePedido`):** Realiza a dedução física do estoque baseada no peso real pesado na balança, prevenindo baixas repetidas através da trava relacional `estoque_baixado = true` e registrando o histórico em `movimentacoes_estoque`.
     4. **Trilha de Auditoria (`historico_pedidos`):** Registra o evento `tipo_evento = 'pesagem_confirmada'`, com usuário responsável e detalhamento descritivo da variação do valor do pedido.
     5. **Disparo do Motor Híbrido de WhatsApp (`whatsappWalletService`):**
        - Monta a mensagem formatada para o cliente com o número do pedido, o valor total definitivo apurado e o deep link único de checkout.
        - Executa o disparo híbrido (janela gratuita de 24h, disparo tarifado pela carteira pré-paga ou fallback manual com link `wa.me`).

4. **Checkout Posterior e Liquidação no Catálogo Online (`ModalPagamentoFechamentoCatalogo.tsx`):**
   - **Deep Link Parametrizado:** O link enviado ao cliente segue o padrão:
     `https://[dominio]/catalog/[slug_loja]?pagar_pedido=[pedido_id]`
   - **RPC Security Definer de Consulta Segura (`obter_pedido_para_pagamento_catalogo`):**
     - Executada no carregamento do catálogo com deep link.
     - Valida a correspondência entre `p_pedido_id` e a loja proprietária (`loja_id`), retornando os dados higienizados do pedido e itens pesados sem expor PII sensível.
   - **Interface e Modalidades de Pagamento no Modal Desacoplado v2.0:**
     - **Quadro Comparativo Transparente:** Exibe para cada item a quantidade originalmente solicitada pelo cliente e o peso exato apurado na balança com o respectivo subtotal ajustado.
     - **Pix Dinâmico Mercado Pago:** Gera cobrança automática via API do Mercado Pago com QR Code e código Copia-e-Cola. Uma subscrição em tempo real (`supabase.channel`) escuta atualizações na tabela `pedidos` via Supabase Realtime; quando o webhook confirma o Pix (`status_pagamento = 'pago'`), a tela do cliente atualiza instantaneamente para o estado de concluído.
     - **Pix Direto da Loja (BR Code EMV):** Gera string oficial via `pixUtils.ts` com chave Pix da loja e checksum CRC-16 com botão de cópia e instruções para envio de comprovante.
     - **Caderneta de Mercadinho:** Caso o cliente possua autorização (`cliente.permite_caderneta = true`), o modal exibe o saldo devedor e limite disponível, permitindo debitar o valor do pedido pesado na conta corrente com 1 clique através de `CadernetaService.registrarCompraCaderneta`.
     - **Pagamento Presencial na Entrega/Retirada:** Opção para pagar na entrega em dinheiro (com campo de troco) ou cartão de débito/crédito na maquininha móvel do entregador.

### 5.21 Motor de Geração Pix EMV / BR Code e Checksum CRC-16 (`pixUtils.ts`)
Para garantir independência de intermediários bancários na cobrança direta:
1. **Geração Client-Side Nativa:**
   - O utilitário `src/utils/pixUtils.ts` formata o payload padrão BR Code (EMV QR Code) definido pelo Banco Central do Brasil.
2. **Cálculo de Checksum CRC-16/CCITT-FALSE:**
   - Algoritmo matemático estrito com polinômio `0x1021` e valor inicial `0xFFFF`, garantindo compatibilidade e leitura instantânea em 100% dos aplicativos bancários brasileiros (Nubank, Itaú, Bradesco, Santander, Banco do Brasil, Inter, Caixa, etc.).
3. **Funções Principais:**
   - `gerarPayloadPixEmv({ chavePix, nomeRecebedor, cidade, valor, identificador })`: Monta a string do código Pix Copia e Cola.
   - `calcularCrc16(payload)`: Calcula e anexa os 4 dígitos hexadecimais de integridade.
   - `formatarCampoEmv(id, valor)`: Formata estruturas Tag-Length-Value (TLV).

### 5.22 Suíte de Segurança Client-Side Anti-REA-Shield v2 e Blindagem Zero-Trust (`packages/anti-rea-shield`)
Para proteção ativa dos ativos do software contra clonagem, scraping e ataques de injeção:
1. **Estrutura Modular no Monorepo (`packages/anti-rea-shield/`):**
   - `01-polymorphic-obfuscator`: Scrambler de classes CSS que muta seletores para nomes pseudo-aleatórios em tempo de compilação.
   - `02-runtime-sentinel`: Sentinela de integridade em tempo de execução (`sentinel-core.ts`, `dom-watermark.ts`, `domain-lock.ts`).
   - `03-supabase-honeypot`: Tabelas e colunas chamariz no PostgreSQL (`02_honeypot_rls_traps.sql` e `20261126_anti_rea_shield_honeypot_e_catalogo_seguro.sql`) com schema `security_audit`, blacklist com TTL e políticas `armadilha_leitura_honeypot`.
   - `04-zero-trust-migrator`: Verificador de conformidade estática de consultas diretas e projeções públicas restritas (`src/lib/publicSelects.ts`).
   - `05-anti-scraping-harvest`: Proteção contra varreduras em lote via RPCs seguras (`rpc_listar_catalogo_protegido`, `rpc_criar_pedido_catalogo_seguro`, `rpc_autenticar_cliente_catalogo`) e injeção de canários nos feeds de dados.
   - `bin/test-clone.mjs`: Utilitário CLI de validação contra clonagem de interface e domínio.
2. **Bootstrap Passivo em Modo Simulação (`shieldBootstrap.ts`):**
   - Inicializado de forma não-bloqueante no entrypoint (`src/main.tsx`) via `inicializarAntiReaShield()`.
   - Opera por padrão em modo `'simulation'`, emitindo diagnósticos passivos no console sem interrupção de fluxo para lojistas ou clientes legítimos em redes lentas ou dispositivos móveis.

### 5.23 Motor de Síntese de Voz Gemini Studio Voice TTS (`geminiTtsService.ts`)
O HUBI introduz experiência conversacional auditiva humana com o motor Gemini Studio Voice TTS:
1. **Modelos de Alta Fidelidade e Vozes Naturais:**
   - Modelo primário: `gemini-3.8-flash-tts` no Google AI Studio, gerando entonação humana ultra-realista em Português do Brasil (`pt-BR`).
   - Vozes pré-configuradas: `Aoede` (melodiosa/acolhedora para atendimento), `Puck`, `Charon`.
   - Fallback de contingência em múltiplos níveis: `gemini-3.5-flash-lite` -> `gemini-2.0-flash` -> `Web Speech API` nativa do navegador.
2. **Otimização de Quota e Latência:**
   - Cache em memória com limite dinâmico (`cacheAudioUrls` até 80 entradas) indexado por hash da voz + texto.
   - Sanitização fonética automática (`limparTextoParaAudio`): expansão de moedas (`R$ 15,90` -> "15 reais e 90 centavos"), descarte de formatações markdown, URLs e tags internas.

### 5.24 Supabase Edge Function `gemini-proxy` (Blindagem Zero-Trust de Credenciais)
1. **Ponto Único de Saída para o Google Gemini:**
   - Endpoint seguro server-side em Deno (`supabase/functions/gemini-proxy/index.ts`).
2. **Resolução Hierárquica e Autônoma de Chaves:**
   - **Prioridade 1:** Chave BYOK explicitamente repassada pelo usuário.
   - **Prioridade 2:** Chave configurada na loja física (`lojas.gemini_api_key`) consultada no banco via Service Role.
   - **Prioridade 3:** Segredo global da plataforma armazenado no cofre do Supabase (`GEMINI_API_KEY`).
3. **CORS e Sanitização de Erros:**
   - Tratamento completo de preflight `OPTIONS` e devolução de erros amigáveis em `pt-BR` sem vazamento de chaves ou metadados de infraestrutura.

### 5.25 Motor de Agendamento e Gestão de Capacidade (`agendamentoService.ts`)
O `agendamentoService.ts` opera como motor unificado e centralizado de inteligência temporal e integridade da agenda:
1. **Listagem e Vínculo de Profissionais (`listarProfissionaisHabilitadosPorServico` & `salvarProfissionaisDoServico`):**
   - Retorna os colaboradores habilitados para o serviço especificado com fallback resiliente para todos os usuários com `presta_servicos = true` quando não houver restrição configurada.
2. **Expediente Semanal e Intervalos (`obterExpedienteProfissional` & `salvarExpedienteProfissional`):**
   - Gerencia a matriz de 7 dias com turnos de atendimento e horários de descanso em `public.profissional_horarios` (com fallback seguro padrão Seg-Sex 08:00 às 18:00 com almoço 12:00-13:00).
3. **Cálculo de Slots Disponíveis em Tempo Real (`calcularSlotsDisponiveis`):**
   - Cruza a grade de trabalho do colaborador para o dia da semana desejado, consulta os blocos ocupados via RPC otimizada `obter_horarios_ocupados_profissional`, subdivide o turno em janelas respeitando a duração do serviço e descarta blocos coincidentes com o almoço, agendamentos ativos ou horários já expirados no dia corrente.
4. **Reserva e Governança de Ciclo de Vida (`criarAgendamento`, `alterarStatusAgendamento` e `remarcarAgendamento`):**
   - Transições de estado controladas (`agendado`, `confirmado`, `em_atendimento`, `concluido`, `cancelado`).
   - Remarcação transacional via RPC `processar_acao_cliente_agendamento` com bloqueio `FOR UPDATE`, prevenindo colisões concorrentes, bloqueando qualquer alteração pelo cliente após o vencimento do horário (`data_hora_inicio <= NOW()`), validando `antecedencia_minima_remarcacao_horas` exclusivamente contra o horário originalmente marcado (permitindo qualquer slot futuro livre quando dentro do prazo), aplicando o fallback de expediente padrão (Seg-Sex `08:00`-`18:00`, intervalo `12:00`-`13:00`) quando o profissional ativo não possui linhas customizadas em `profissional_horarios`, validando bloqueios em `profissional_bloqueios_agenda`, confirmando automaticamente o novo horário (`status_agendamento = 'confirmado'`) e respeitando `limite_remarcacoes_cliente`.
   - Consulta rápida da agenda individual de cada colaborador em `UsuariosGestao.tsx` via `ModalAgendaColaborador.tsx` (expediente, bloqueios, compromissos preenchidos e horários livres sem trava de antecedência de cliente), além da exposição das regras de agenda (`antecedencia_minima_remarcacao_horas`, `limite_remarcacoes_cliente` e `antecedencia_lembrete_horas`) em `ConfiguracoesLoja.tsx`.
5. **Geração de Templates de Mensagens WhatsApp (`gerarMensagemWhatsappAgendamento`):**
   - Produz mensagens amigáveis em `pt-BR` com o resumo do atendimento, data, horário, colaborador, endereço e deep link opaco do cliente (`/confirmar-agendamento/:token`), acoplado ao motor `whatsappWalletService` para disparos automatizados na criação e na véspera do atendimento.
6. **Régua de Lembretes Pendentes (`obterLembretesPendentesLoja`, `marcarLembreteComoEnviado` e `processarLembretesPendentesLoja`):**
   - Localiza clientes com agendamentos ativos na janela configurada de antecedência da loja (`lojas.antecedencia_lembrete_horas`) que ainda não foram notificados.
   - Executa disparo híbrido automático com a Meta Cloud API (se ativo e com saldo) ou devolve links manuais formatados (`wa.me`) para envio gratuito sem custos.
7. **Seletor de Período, Visibilidade e Tratamento Runtime de Atrasados (`ModoPeriodoAgenda`, `resolverIntervaloPeriodoAgenda`, `isAgendamentoAtrasado`, `compararAgendamentosPorPrioridadeCronologica`, `listarAgendamentosLoja`):**
   - Sem alteração de schema no PostgreSQL, deriva em runtime quando agendamentos em aberto (`agendado`, `confirmado`, `em_atendimento`) ultrapassam a data/hora prevista.
   - Suporta presets tipados (`hoje_para_frente` padrão, `hoje`, `esta_semana`, `semana_passada`, `este_mes`, `mes_passado` e `personalizado`) com sincronia total dos 5 cards de KPI (`TOTAL`, `CONFIRMADOS`, `AGUARDANDO CONFIRMAÇÃO`, `PENDENTES`, `CONCLUÍDOS`) sobre o intervalo e busca selecionados.
   - Na visão padrão `"Hoje para frente"`, inclui atrasados em aberto ordenados no topo do mais antigo ao mais recente, libera consulta histórica sem trava de data ao filtrar `Concluídos`/`Cancelados`/`Não Compareceu`, exibe badges **`Atrasado • Não iniciado`** / **`Atrasado • Em andamento`** com situação financeira (`Pago` / `Aguardando pgto`) e bloqueia o botão `Iniciar` em itens atrasados ainda não iniciados (preservando `Concluir`, `Remarcar`, `WhatsApp` e `Cancelar / Não compareceu`).

### 5.26 Serviços de Marketplaces Unificados (Shopee, Publicação em Massa e Espelhamento de Imagens)
- **`shopeeService.ts`:** Orquestra conexão OAuth 2.0 com a Shopee (`shopee-oauth`), status da conta, listagem e vínculo de anúncios em `marketplace_anuncios` (`plataforma = 'shopee'`), além de disparo manual/automático de sincronização de estoque (`shopee-estoque-sync`).
- **`mercadoLivrePublicacaoMassaService.ts` & `shopeePublicacaoMassaService.ts`:** Motores de publicação em lote com controle de escopo (loja inteira ou categoria/subcategoria), aplicação de margem e custo fixo, persistência relacional em `marketplace_lotes_publicacao` / `marketplace_lotes_publicacao_itens` e acompanhamento em tempo real.
- **`mercadoLivreJevService.ts` & `descricaoComercialService.ts`:** Inteligência aplicada à publicação em marketplaces para classificação de categorias, inferência/validação de GTIN (`ia_gs1` / `isento`) e geração de descrições comerciais otimizadas para conversão.
- **`imagemStorageService.ts`:** Cliente da Edge Function `espelhar-imagem-storage` para espelhamento resiliente de fotos externas para o Supabase Storage.

### 5.27 Serviços de Onboarding, Área HUBI, Comprovantes, Recuperação de Senha e Utilitários Recentes
- **`areaHubiService.ts`:** Camada de dados do Cockpit Área HUBI consumindo as RPCs administrativas `obter_dados_cockpit_area_hubi`, `admin_atualizar_dados_loja`, `ativar_assinatura_loja_manual` e `obter_monitor_fiscal_area_hubi` (`obterMonitorFiscalMensal`).
- **`onboardingSetupService.ts` & `useLojaProntidao.ts`:** Persistência do questionário inicial (`loja_onboarding_setup`) e cálculo reativo do checklist de prontidão da filial.
- **`comprovantePedidoService.ts`:** Upload de comprovante Pix para o bucket `comprovantes-pagamento` e registro auditável via `rpc_registrar_comprovante_pedido_catalogo`.
- **`recuperacaoSenhaService.ts`:** Integração com a Edge Function `recuperar-senha-whatsapp` para solicitação e validação do token de 6 dígitos via WhatsApp.
- **`useSystemBillingConfig.ts` & `billingConfigSchema.ts`:** Hook e validação Zod para parametrização das credenciais do Mercado Pago e valores de assinatura pelo Super Admin.
- **Novos Utilitários (`src/utils/`):** `regimeCaixa.ts` (datas efetivas de pagamento), `cadernetaCiclo.ts` (cálculo de ciclos mensal/quinzenal/semanal), `taxaDomicilioUtils.ts` (regras de deslocamento e abatimento), `reciboServicoHelper.ts` (impressão e resumo de pedidos híbridos), `produtoDuplicado.ts` (detecção de duplicidade no cadastro) e `dateTime.ts` (formatação e normalização de fusos horários).

### 5.28 Serviços e Utilitários do Módulo Fiscal (`src/services/fiscal/`)
- **`fiscalTypes.ts`:** Tipagens TypeScript relacionais para documentos fiscais, carteira fiscal, transações, configurações da plataforma e payloads de sugestão por IA.
- **`fiscalWalletService.ts`:** Consulta de saldo (`fiscal_saldo`), estimativa de notas disponíveis, extrato paginado em `loja_fiscal_transacoes` e criação de recarga Pix via Edge Function `fiscal-criar-recarga-mp`.
- **`fiscalAiService.ts`:** Sugestão automática de enquadramento fiscal para produtos (`sugerirDadosFiscaisProduto`) e clientes (`sugerirDadosFiscaisCliente`) usando exclusivamente `gemini-proxy` (Zero-Trust) e consulta auxiliar ao ViaCEP.
- **`danfeImpressaoService.ts`:** Emissão/abertura de PDF oficial ou geração de HTML de DANFE NFC-e simplificado para bobinas térmicas de 58mm e 80mm.
- **`fiscalErrorParser.ts`:** Sanitização/extração amigável de erros de Edge Functions fiscais (`extrairErroEdgeFunctionFiscal`), além de `somenteDigitosFiscais`, `validarCpfCnpj` e `validarDestinatarioNfe`.

### 5.29 Serviços e Helpers Recentes (Identidade IA, Feedbacks, Erros/Criptografia Fiscal, Unidades Aferíveis e Logs Edge)
- **`src/services/identidadeLojaIaService.ts` & `supabase/functions/_shared/identidadeLojaIa.ts`:** Montam e anexam o bloco canônico de identidade da loja (segmento, tom de voz e tipo de oferta: `produtos` | `servicos` | `misto`) em todas as chamadas de IA (`gemini-proxy`, `whatsapp-webhook`, `rubiCatalogoService.ts`, etc.).
- **`src/services/feedbackSistemaService.ts`:** Detecção local (`detectarIntencaoFeedback`), classificação calibrada via Jev (`classificarIntencaoFeedbackComJev`), persistência (`classificarERegistrarFeedback`) e gestão administrativa (`listarFeedbacksAreaHubi`, `atualizarStatusFeedback`) sobre `public.feedbacks_sistema`.
- **`supabase/functions/_shared/fiscalCertCrypto.ts`:** Criptografia/descriptografia AES-256-GCM (`enc:v1:`) da senha do Certificado Digital A1 usando `FISCAL_CERT_CRYPTO_KEY`.
- **`supabase/functions/_shared/fiscalErrorFormatter.ts`:** Sanitização de objetos fiscais para log e conversão de rejeições técnicas SEFAZ/iNotaFiscal em mensagens amigáveis em `pt-BR`.
- **`supabase/functions/_shared/sistemaLogs.ts`:** Logger compartilhado não-bloqueante para `public.sistema_logs` (`registrarLogEdge`, `criarLoggerEdge`, `sanitizarTextoLogEdge`), padronizado em **29/29** Edge Functions.
- **`src/utils/unidadesAferiveis.ts`:** Regras e metadados das unidades aferíveis (`KG`, `G`, `L`, `ML`, `M`, `CM`), conversão de massa para persistência, rótulos dinâmicos de status (`Aguardando aferição`) e resolução segura para IA.
- **`src/components/catalogo/regrasDecisaoPagamentoCatalogo.ts`:** Motor puro de elegibilidade para "Acertar na Loja" vs. "Pagar na Entrega" vs. pagamento online no Catálogo Online.

---

> **Diretriz Final para Desenvolvedores e Agentes de IA:**
> Este documento reflete com exatidão a implementação presente na base de código. Ao criar novos módulos, telas ou funcionalidades, **é obrigatório** seguir a modelagem relacional pura (sem colunas JSON genéricas para dados de negócio), manter o padrão de nomenclatura em `pt-BR`, preservar a segurança multitenant com validação de `loja_id` e respeitar a governança da suíte Google Mantis.
