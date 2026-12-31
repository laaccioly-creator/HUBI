# Plano de Implementação — Padronização de Logs de Erro (`public.sistema_logs`)

> **Status:** Planejamento (nenhum arquivo de código alterado)  
> **Data da auditoria:** 2026-12-31  
> **Objetivo:** Padronizar e completar o registro não-bloqueante de erros (`ERROR` / `FATAL`) e avisos relevantes (`WARN`) em `public.sistema_logs`, corrigir perdas silenciosas, reduzir ruído repetitivo e ativar retenção automática via `pg_cron`.

---

## 1. Diagnóstico da Infraestrutura Atual

### 1.1 Schema e RLS (`supabase/migrations/20261017010000_criar_tabela_sistema_logs.sql`)
- **Colunas:** `id`, `loja_id`, `organizacao_id`, `usuario_id`, `nivel`, `origem` (`VARCHAR(60)`), `contexto` (`VARCHAR(120)`), `mensagem` (`TEXT`), `codigo_erro` (`VARCHAR(50)`), `stack_trace` (`TEXT`), `rota_url` (`VARCHAR(255)`), `dispositivo_info` (`VARCHAR(255)`), `criado_em`.
- **Constraint crítica:** `CHECK (nivel IN ('ERROR', 'WARN', 'FATAL', 'INFO'))` (obrigatoriamente em **caixa alta**).
- **Índices existentes:**
  - `idx_sistema_logs_loja_criado (loja_id, criado_em DESC)`
  - `idx_sistema_logs_nivel_criado (nivel, criado_em DESC)`
  - `idx_sistema_logs_origem_criado (origem, criado_em DESC)`
- **RLS:** `INSERT` aberto para `anon`/`authenticated`; `SELECT` restrito a `eh_gerente_ou_admin(loja_id)`; `UPDATE`/`DELETE` revogados de `anon`/`authenticated`.
- **Retenção existente (não agendada):** função `public.expurgar_sistema_logs_antigos()` já existe apagando tudo com mais de 30 dias sem diferenciar nível, e **não há agendamento `pg_cron`** em nenhuma migration.

### 1.2 Principais Achados Críticos
1. **Perda silenciosa em `hubi-webhook-mp`:** envia `nivel` em minúsculas (`"error"` / `"warn"`), violando o `CHECK` constraint, e trunca `codigo_erro` em `.slice(0, 80)` quando a coluna é `VARCHAR(50)`.
2. **Ausência de helper compartilhado no backend:** não existe `supabase/functions/_shared/sistemaLogs.ts`. Cada uma das 8 Edge Functions que logam implementa seu próprio insert local, com divergências de `origem`, `codigo_erro`, sanitização LGPD e ausência de `stack_trace`.
3. **20 de 28 Edge Functions não gravam nada em `sistema_logs`** — incluindo webhooks críticos (`ml-webhook`, `shopee-webhook`, `melhor-envio-webhook`, `uber-webhook`) e integrações pesadas (`melhor-envio-despacho`, `ml-estoque-sync`, `buscar-fotos-serpapi`).
4. **Cobertura baixa no Frontend:** apenas **12 de 284** arquivos em `src/` utilizam `loggerService.ts`, enquanto há **302 `console.error`**, **1.429 `catch`** e **293 `catch` vazios**.
5. **Contexto global ausente em rotas públicas:** `logger.definirContexto(...)` é chamado apenas em `src/components/layout/AppLayout.tsx` (L435); rotas públicas (`CatalogoPublico`, `ConfirmarAgendamentoPublico`, `PedidoAndamentoPublico`) não definem `lojaId` globalmente.
6. **Ruído de `WARN` em `onboardingSetupService.ts`:** emite `"Sessão Supabase authenticated indisponível..."` sem deduplicação/cooldown a cada avaliação disparada por `useLojaProntidao.ts`.

---

## 2. Inventário Completo das Lacunas

### 2.1 Frontend (`src/`)

| Pasta | Arquivos | Com `logger` | Com `console.error` | Total `console.error` | Total `catch` | `catch` vazios |
|---|---:|---:|---:|---:|---:|---:|
| `src/services/` | 68 | 8 | 24 | 94 | 476 | 105 |
| `src/components/` | 172 | 4 | 66 | 189 | 848 | 147 |
| `src/pages/` | 4 | 0 | 2 | 5 | 18 | 2 |
| `src/contexts/` | 6 | 0 | 2 | 8 | 43 | 17 |
| `src/hooks/` | 10 | 0 | 4 | 5 | 17 | 8 |
| `src/utils/` | 24 | 0 | 1 | 1 | 27 | 14 |
| **Total `src/`** | **284** | **12** | **99** | **302** | **1.429** | **293** |

#### Arquivos prioritários — `src/services/`
- `shippingOrchestrator.ts` (14 `console.error`, 34 `warn`, 26 `catch`, 75 chamadas Supabase)
- `cadernetaService.ts` (7 `console.error`, 12 `catch`, 1 vazio, 33 chamadas Supabase)
- `melhorEnvioService.ts` (6 `console.error`, 8 `catch`, 2 vazios)
- `rubiCatalogoService.ts` (5 `console.error`, 11 `catch`, 1 vazio)
- `clienteCatalogoService.ts` (4 `console.error`, 14 `warn`, 16 `catch`)
- `caixaService.ts` (4 `console.error`, 9 `catch`, 29 chamadas Supabase)
- `paymentGatewayService.ts` (4 `console.error`, 7 `warn`, 8 `catch`)
- `dashboardJevService.ts` (4 `console.error`, 10 `catch`, 4 vazios)
- `configuracoesPlataformaService.ts` (3 `console.error`, 12 `catch`, 5 vazios)
- `whatsappIaService.ts` (3 `console.error`, 8 `catch`)
- `cupomService.ts` (3 `console.error`, 6 `catch`, 1 vazio)
- `mercadoLivreService.ts` (2 `console.error`, 13 `catch`), `mercadoLivrePublicacaoMassaService.ts` (10 `warn`, 7 `catch`), `mercadoLivreJevService.ts` (8 `catch`)
- `shopeeService.ts` (2 `console.error`, 10 `catch`), `shopeePublicacaoMassaService.ts` (7 `catch`)
- `serpApiService.ts` (1 `console.error`, 28 `catch`, **16 vazios**)
- `dashboardService.ts` (2 `console.error`, 13 `catch`, 5 vazios)
- `syncService.ts` (2 `console.error`, 3 `catch`)
- `printService.ts` (2 `console.error`, 8 `catch`)
- `whatsappWalletService.ts` (1 `console.error`, 9 `catch`, 5 vazios)
- `geminiTtsService.ts` (15 `catch`, 7 vazios)
- `uberDirectService.ts` (10 `warn`, 7 `catch`, 3 vazios)
- `geminiClient.ts` (6 `catch`, 1 vazio)
- *Cobertura parcial a completar:* `agendamentoService.ts` (18 `console.error`, 10 `catch` vazios) e `geminiService.ts` (12 `catch` vazios)

#### Arquivos prioritários — `src/components/`, `src/pages/`, `src/contexts/`, `src/hooks/`
- **PDV / Pedidos / Pagamentos / Catálogo:**
  - `src/components/PedidosLista.tsx` (15 `console.error`, 47 `catch`, 4 vazios)
  - `src/components/PosCheckout.tsx` (7 `console.error`, 27 `catch`, 6 vazios)
  - `src/components/ModalPagamentoFechamento.tsx` (5 `console.error`, 16 `catch`, 2 vazios)
  - `src/components/catalogo/ModalPagamentoFechamentoCatalogo.tsx` (3 `console.error`, 12 `warn`, 17 `catch`, 3 vazios)
  - `src/components/CatalogoPublico.tsx` (`logger` parcial; 6 `console.error`, 26 `warn`, **25 `catch` vazios**)
  - `src/components/ChatRubiCatalogo.tsx` (1 `console.error`, 23 `catch`, **17 vazios**)
  - `src/components/PedidoAndamentoPublico.tsx` (2 `console.error`, 6 `catch`, 2 vazios)
  - `src/components/catalogo/ModalMeusDadosCliente.tsx` (4 `console.error`, 7 `catch`, 1 vazio)
- **Cadastros / Agenda / Fiscal / Configs:**
  - `src/components/ProdutosMobile.tsx` (`logger` parcial; 11 `console.error`, 8 `catch` vazios)
  - `src/components/ProdutoCadastro.tsx` (`logger` parcial; 9 `console.error`, 16 `catch` vazios)
  - `src/components/ProdutosEstoque.tsx` (6 `console.error`, 28 `catch`)
  - `src/components/agendamento/AgendaServicosLoja.tsx` (6 `console.error`, 16 `catch`)
  - `src/components/agendamento/ModalSelecionarAgendamentoPdv.tsx` (5 `console.error`, 6 `catch`)
  - `src/components/CadastrosAuxiliares.tsx` (5 `console.error`, 32 `catch`)
  - `src/components/ConfiguracoesLoja.tsx` (4 `console.error`, 19 `catch`, 5 vazios)
  - `src/components/ClientePerfilMobile.tsx` (4 `console.error`, 11 `catch`)
  - `src/components/agendamento/ConfirmacaoAgendamentoPublico.tsx` (4 `console.error`, 7 `catch`)
  - `src/components/shipping/ModalImprimirEtiqueta.tsx` (2 `console.error`, 6 `catch`)
  - `src/components/fiscal/BotaoEmitirNfe.tsx`, `src/components/fiscal/ModalRecargaFiscal.tsx`, `src/components/configuracoes/ModalRecargaWhatsapp.tsx`
- **Páginas / Contextos / Hooks:**
  - `src/pages/ConfirmarAgendamentoPublico.tsx` (4 `console.error`, 10 `catch`)
  - `src/pages/DashboardCockpit.tsx` (1 `console.error`, 5 `catch`)
  - `src/contexts/AuthContext.tsx` (4 `console.error`, 32 `catch`)
  - `src/contexts/DataOperacaoContext.tsx` (4 `console.error`, 2 `catch`)
  - `src/hooks/useAssinaturaStatus.ts` (2 `console.error`, 8 `catch`)
  - `src/hooks/usePedidosRealtime.ts`, `src/hooks/useStatusCaixaAtivo.ts`, `src/hooks/useNetworkStatus.ts` (1 `console.error` cada)

---

### 2.2 Edge Functions e `_shared/`

#### Edge Functions que JÁ logam (8/28) — ajustes pendentes
| Function | Helper atual | `origem` | `contexto` | `codigo_erro` | `stack_trace` | `loja_id` | Pendência |
|---|---|---|---|---|---|---|---|
| `hubi-webhook-mp` | `registrarLogWebhook` | ⚠️ `"edge_function"` | ✅ | ❌ `slice(0,80)` | ❌ | ✅ | **Corrigir `nivel` para UPPERCASE** e `codigo_erro` para `slice(0,50)`; logar `catch` principais. |
| `whatsapp-webhook` | `registrarErroSistemaWebhook` + `registrarErroTtsLog` | ✅ | ✅ | ⚠️ (falta no TTS) | ❌ | ✅ | Preencher `stack_trace`, adicionar `codigo_erro` em TTS e cobrir `catch` críticos ainda só em `console.error`. |
| `whatsapp-outbound-dispatch` | `registrarLogSistema` | ✅ | ✅ | ✅ | ❌ | ✅ | Migrar para helper compartilhado e gravar `stack_trace`. |
| `gemini-proxy` | `registrarLogSistema` | ⚠️ `"IA-Produto"` | ✅ | ✅ | ❌ | ✅ | Reaproveitar cliente admin, padronizar `origem: "gemini-proxy"` e gravar `stack_trace`. |
| `fiscal-emitir-nfe` | inline local | ✅ | ✅ | ✅ | ⚠️ JSON | ✅ | Migrar para helper compartilhado e manter detalhes sanitizados + stack real quando houver exceção JS. |
| `fiscal-emitir-nfce` | inline local | ✅ | ✅ | ✅ | ⚠️ JSON | ✅ | Mesmo padrão acima. |
| `fiscal-baixar-documento` | inline local | ✅ | ✅ | ✅ | ⚠️ JSON | ✅ | Mesmo padrão acima. |
| `recuperar-senha-whatsapp` | `registrarLogMeta` | ✅ | ✅ | ✅ | ❌ | ✅ | Tipar `SupabaseClient<any>`, migrar para helper e cobrir demais `catch` internos. |

#### Edge Functions SEM nenhum log em `sistema_logs` (20/28)
- **Webhooks externos (críticos):**
  - `melhor-envio-webhook` (0 `console.error`, 2 `catch`)
  - `ml-webhook` (4 `console.error/warn`, 3 `catch` — inclui RPC `processar_pedido_mercado_livre_atomico`)
  - `shopee-webhook` (3 `console.error/warn`, 3 `catch` — inclui HMAC inválido e exceção geral)
  - `uber-webhook` (8 `console.error/warn`, 4 `catch` — falhas ao atualizar entrega/pedido/histórico)
- **Mercado Pago / Financeiro:**
  - `hubi-criar-assinatura-mp` (4 `console.error/warn`, 3 `catch`)
  - `hubi-criar-recarga-whatsapp-mp` (3 `console.error/warn`, 4 `catch`)
  - `fiscal-criar-recarga-mp` (2 `console.error/warn`, 4 `catch`)
- **Logística:**
  - `melhor-envio-despacho` (**26 `console.error/warn`, 33 `catch`**)
  - `uber-dispatch` (3 `console.error/warn`, 6 `catch`)
- **Marketplaces:**
  - `ml-estoque-sync` (**17 `console.error/warn`, 19 `catch`**)
  - `ml-oauth` (7 `console.error/warn`, 4 `catch`)
  - `ml-etiquetas` (2 `console.error/warn`, 3 `catch`)
  - `shopee-estoque-sync` (2 `console.error/warn`, 10 `catch`)
  - `shopee-oauth` (2 `console.error/warn`, 6 `catch`)
- **IA / Serper / WhatsApp / Utilitárias:**
  - `buscar-fotos-serpapi` (0 `console.error`, 6 `catch`)
  - `whatsapp-lembretes-vencimento` (1 `console.error`, 2 `catch`)
  - `typesafe-eval` (0 `console.error`, 3 `catch`)
  - `criar-colaborador-loja` (1 `console.error`, 3 `catch`)
  - `espelhar-imagem-storage` (1 `console.error`, 2 `catch`)
  - `manifest-loja` (1 `console.error`, 1 `catch`)

#### Módulos `_shared/` (10 arquivos)
Nenhum módulo em `supabase/functions/_shared/` possui helper ou gravação em `sistema_logs`. Os seguintes possuem `catch` internos que retornam fallback sem log estruturado: `geminiModelSelector.ts`, `mlClient.ts`, `shopeeClient.ts`, `imagemStorageHelper.ts`, `mpPlataformaConfig.ts`.

---

## 3. Plano de Implementação Passo a Passo

### Fase P0 — Correção Imediata e Fundação do Backend
- [ ] **P0.1 — Criar `supabase/functions/_shared/sistemaLogs.ts`:**
  - Exportar `registrarLogEdge(supabaseAdmin: SupabaseClient<any>, params)` e `criarLoggerEdge(supabaseAdmin, origem, rotaUrl)`.
  - Garantir execução **não-bloqueante** com `try/catch` interno (nunca derruba a Edge Function).
  - Normalizar `nivel` para uppercase (`'ERROR' | 'WARN' | 'FATAL' | 'INFO'`).
  - Extrair automaticamente `mensagem` e `stack_trace` quando receber `erro: unknown`.
  - Sanitizar PII/segredos (LGPD): CPF, CNPJ, e-mail, telefone/WhatsApp, tokens `Bearer`, `serpapi_key`, chaves Mercado Pago / Meta / Uber / Melhor Envio.
  - Respeitar limites do schema: `origem` ≤ 60, `contexto` ≤ 120, `codigo_erro` ≤ 50, `mensagem` ≤ 4000, `stack_trace` ≤ 6000, `rota_url` ≤ 255.
  - Compatível com Deno 2 / `deno check` (usar `type SupabaseClient` + `SupabaseClient<any>`).
- [ ] **P0.2 — Corrigir `hubi-webhook-mp/index.ts`:**
  - Trocar `registrarLogWebhook` pelo helper compartilhado `_shared/sistemaLogs.ts` (corrigindo `nivel` minúsculo e `codigo_erro` > 50).
  - Registrar também exceções dos `catch` principais e `origem: "hubi-webhook-mp"`.
  - Validar com `deno check` e manter `--no-verify-jwt` no deploy.

### Fase P1 — Instrumentação dos Webhooks e Integrações Externas
- [ ] **P1.1 — Webhooks sem log (prioridade máxima):**
  - `ml-webhook` (falhas de payload, token, RPC atômica, `FATAL` no `catch` raiz).
  - `shopee-webhook` (assinatura HMAC inválida como `WARN`, erros de API e `FATAL` no `catch` raiz).
  - `melhor-envio-webhook` (erros de atualização e `FATAL` no `catch` raiz).
  - `uber-webhook` (falha ao atualizar entrega/pedido/histórico e `FATAL` no `catch` raiz).
  - `whatsapp-lembretes-vencimento` (falhas no disparo matinal e exceção raiz).
- [ ] **P1.2 — Pagamentos, frete, marketplaces e IA:**
  - Mercado Pago / Carteiras: `hubi-criar-assinatura-mp`, `hubi-criar-recarga-whatsapp-mp`, `fiscal-criar-recarga-mp`.
  - Logística: `melhor-envio-despacho`, `uber-dispatch`.
  - Marketplaces: `ml-estoque-sync`, `ml-oauth`, `ml-etiquetas`, `shopee-estoque-sync`, `shopee-oauth`.
  - IA / Busca / Utilitárias: `buscar-fotos-serpapi`, `typesafe-eval`, `criar-colaborador-loja`, `espelhar-imagem-storage`, `manifest-loja`.
- [ ] **P1.3 — Unificar as 7 Edge Functions restantes que já logam:**
  - Migrar `whatsapp-webhook`, `whatsapp-outbound-dispatch`, `gemini-proxy`, `fiscal-emitir-nfe`, `fiscal-emitir-nfce`, `fiscal-baixar-documento` e `recuperar-senha-whatsapp` para `_shared/sistemaLogs.ts` (preenchendo `stack_trace` e `codigo_erro`).
  - *Nota:* ao fazer deploy, preservar `verify_jwt: false` (`--no-verify-jwt`) em todas as funções que já operam com `false`.
- [ ] **P1.4 — Verificar `_shared/`:**
  - Propagar ou registrar erros reais (sem spam) em `mlClient.ts`, `shopeeClient.ts`, `geminiModelSelector.ts` e `imagemStorageHelper.ts` (apenas em falhas finais após retry/fallback).

### Fase P2 — Padronização no Frontend (`src/`)
- [ ] **P2.1 — Melhorias pontuais em `src/services/loggerService.ts`:**
  - Adicionar flush em `pagehide` / `visibilitychange` (para não perder erros antes de fechar aba/app).
  - Garantir sanitização de `dispositivo_info`/`rota_url` (remover query params sensíveis, se houver).
  - Definir `logger.definirContexto({ lojaId })` nas rotas públicas (`CatalogoPublico`, `ConfirmarAgendamentoPublico`, `PedidoAndamentoPublico`).
- [ ] **P2.2 — Onda 1 (Financeiro, PDV e Pedidos):**
  - `cadernetaService.ts`, `caixaService.ts`, `paymentGatewayService.ts`, `vendaService.ts`.
  - `PedidosLista.tsx`, `PosCheckout.tsx`, `ModalPagamentoFechamento.tsx`, `ModalPagamentoFechamentoCatalogo.tsx`.
  - *Regra de segurança:* manter o desacoplamento entre PDV (`PosCheckout`, `ModalPagamentoFechamento`) e Catálogo Online (`CatalogoPublico`, `ModalPagamentoFechamentoCatalogo`).
- [ ] **P2.3 — Onda 2 (Auth, Logística e Realtime):**
  - `AuthContext.tsx`, `DataOperacaoContext.tsx`, `useAssinaturaStatus.ts`, `usePedidosRealtime.ts`, `useStatusCaixaAtivo.ts`.
  - `shippingOrchestrator.ts`, `melhorEnvioService.ts`, `uberDirectService.ts`, `ModalImprimirEtiqueta.tsx`.
- [ ] **P2.4 — Onda 3 (Marketplaces, IA, Catálogo e Restante):**
  - `mercadoLivreService.ts`, `mercadoLivrePublicacaoMassaService.ts`, `shopeeService.ts`, `shopeePublicacaoMassaService.ts`, `serpApiService.ts`.
  - `rubiCatalogoService.ts`, `clienteCatalogoService.ts`, `geminiTtsService.ts`, `geminiClient.ts`, `whatsappWalletService.ts`, `whatsappIaService.ts`.
  - `ChatRubiCatalogo.tsx`, `CatalogoPublico.tsx`, `ConfirmarAgendamentoPublico.tsx`, `AgendaServicosLoja.tsx`, `BotaoEmitirNfe.tsx`, `ModalRecargaFiscal.tsx`, `ModalRecargaWhatsapp.tsx`, `ProdutosMobile.tsx`, `ProdutoCadastro.tsx`.

### Fase P3 — Ruído de `onboardingSetupService` e Retenção `pg_cron`
- [ ] **P3.1 — Resolver `WARN` repetitivo em `onboardingSetupService.ts`:**
  - **Ajuste de sessão (causa raiz):** em `useLojaProntidao.ts`, aguardar sessão Supabase `authenticated` hidratada antes de chamar `obterOuCriarSetupLoja` para inicialização de registro.
  - **Redução de ruído (defesa imediata):** em `onboardingSetupService.ts`, deduplicar `obterOuCriarSetupLoja:sem_sessao` via `Set<string>` / cooldown (ex.: 30 min por `lojaId`), emitindo no máximo 1 `WARN` por sessão/loja (e manter `WARN` em `salvarRespostasOnboarding:sem_sessao` por ser ação explícita do usuário).
- [ ] **P3.2 — Atualizar política de retenção e agendar `pg_cron`:**
  - Criar nova migration em `supabase/migrations/` atualizando `public.expurgar_sistema_logs_antigos()` para retenção por severidade:
    ```sql
    DELETE FROM public.sistema_logs
    WHERE (nivel IN ('INFO', 'WARN') AND criado_em < NOW() - INTERVAL '30 days')
       OR (nivel IN ('ERROR', 'FATAL') AND criado_em < NOW() - INTERVAL '60 days');
    ```
  - Agendar execução diária via `pg_cron` (ex.: `0 6 * * *` UTC = 03:00 BRT), seguindo o padrão condicional `IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')` já usado em `20261127_gatilhos_vencimento_caderneta_fiado.sql`.

---

## 4. Checklist de Validação (por Entrega)

- [ ] **Edge Functions:** rodar `deno check supabase/functions/<func>/index.ts` em toda função alterada antes do deploy.
- [ ] **Deploy seguro:** verificar `verify_jwt` atual (`npx supabase functions list --project-ref eylpiwynsbnmcacmwiqg`) e passar `--no-verify-jwt` sempre que `verify_jwt: false`.
- [ ] **Frontend:** rodar `npx tsc --noEmit` e `npm run build` após cada onda.
- [ ] **Teste em banco (smoke test):** provocar/simular 1 erro controlado (ex.: `hubi-webhook-mp` com token ausente ou erro de validação) e confirmar registro em `public.sistema_logs` com `nivel` em caixa alta, `origem`, `contexto`, `codigo_erro`, `mensagem`, `stack_trace` e `loja_id`, **sem vazar PII/segredos**.
- [ ] **Não-regressão:** confirmar que nenhuma falha de gravação em `sistema_logs` interrompe o fluxo principal (venda, checkout, webhook ou resposta da Rubi).
