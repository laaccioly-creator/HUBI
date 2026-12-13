# Plano de Otimização de Performance — Cadastro com IA e Pesquisa de Fotos na Internet

**Data da Auditoria:** 12/12/2026  
**Escopo Auditado:** `ProdutoCadastro.tsx`, `ProdutosMobile.tsx`, `ModalPesquisaFotosInternet.tsx`, `geminiService.ts`, `descricaoComercialService.ts`, `serpApiService.ts`, `catalogJevService.ts`, `typesafeService.ts`, `imagemStorageService.ts` e Edge Functions (`gemini-proxy`, `buscar-fotos-serpapi`, `typesafe-eval`, `espelhar-imagem-storage`).  
**Regra de Ouro:** Zero regressão na regra homologada entre `preco_custo` e `preco_venda_varejo` (mediana do Radar + `calcularCustoConservadorPorRadar` / `calcularCustoEstimadoServico`) e preservação total do cache instantâneo do Radar de Preços.

---

## 1. Diagnóstico Exato dos Gargalos

### 1.1. Por que o "Radar de Preços" abre em `< 1s` logo após "Preencher com IA"?
Durante o clique em **"Preencher com IA"**, `atualizarProdutoExistenteComIA` (`src/services/geminiService.ts:2542`) já executa `pesquisarPrecosRadarUnificadoProxy` e, ao receber os resultados, `ProdutoCadastro.tsx:3178` chama `construirDadosMercadoDeItensRadar(...)`, que grava os dados em memória e `localStorage`.  
Quando o usuário abre o **Radar de Preços** logo depois, `pesquisarPrecosMercadoIA` (`src/components/ProdutoCadastro.tsx:559`) atinge **cache hit em 0ms**. Ou seja, o tempo real do Radar estava embutido dentro dos ~12 segundos do botão "Preencher com IA".

---

### 1.2. Gargalos do Fluxo **"Preencher com IA"** (Tempo atual: ~10s a 14s | Anterior: ~5s a 6s)

| # | Gargalo Identificado | Onde está no Código | Causa Técnica | Impacto Estimado |
|---|---|---|---|---|
| **G1** | **Fila de 3 modelos inexistentes antes do `gemini-2.5-flash`** (regressão do commit `39ee4bb`) | `supabase/functions/gemini-proxy/index.ts:13-18`, `487-540`; `src/services/geminiService.ts:952, 1365, 2131, 3576`; `src/services/descricaoComercialService.ts:193` | `MODELOS_RAPIDOS_HOMOLOGADOS` passou a tentar em série `gemini-3.5-flash-lite` → `gemini-3.8-flash-lite` → `gemini-3.8-flash` (que retornam HTTP `404` na API v1beta do Google) antes de alcançar `gemini-2.5-flash`. **Cada** chamada ao `gemini-proxy` desperdiça 3 round-trips HTTP sequenciais (e até 4s cada em caso de oscilação). | **+1,5s a +3,5s por chamada** ao `gemini-proxy` |
| **G2** | **Thinking ativado por padrão no `gemini-2.5-flash` no Radar** | `src/services/geminiService.ts:3573-3586`; `supabase/functions/gemini-proxy/index.ts:91-94` | `pesquisarPrecosRadarUnificadoProxy` envia `model: 'gemini-3.5-flash-lite'` **sem** `thinkingConfig: { thinkingBudget: 0 }`. Ao cair no fallback `gemini-2.5-flash`, o raciocínio interno (thinking) fica ligado por padrão apenas para estruturar JSON de snippets já coletados do Serper. Como `estagio1Promise` depende dele (`geminiService.ts:2731`), **nem o Estágio 1 destrava a UI**. | **+3,0s a +6,0s** (trava Estágio 1 inteiro) |
| **G3** | **3 a 4 chamadas concorrentes/encadeadas ao `gemini-proxy` + 2ª passagem sequencial na descrição** | `src/services/geminiService.ts:2608-2764`; `src/services/descricaoComercialService.ts:402-426, 449-557` | No mesmo clique, `atualizarProdutoExistenteComIA` dispara em `Promise.all`: (a) `pesquisarPrecosRadarUnificadoProxy` (1× Gemini + 2–4× Serper), (b) `geminiPromise` (1× Gemini gerando `descricao_curta` que depois é descartada!) e (c) `gerarDescricaoComercialProfissional` (1× Serper `buscarEspecificacoesProdutoSerper` → 1× Gemini de 1600 tokens → e se `< 850` chars, uma **2ª chamada sequencial ao Gemini** para expandir). O `await Promise.all` (linha 2758) só libera após o ramo mais lento. | **+3,5s a +6,5s** (chegando a +10s quando aciona expansão) |
| **G4** | **Auditoria EAN (`Serper` + `typesafe-eval`) travando o `Promise.all` principal** | `src/services/geminiService.ts:2597-2606, 2758`; `src/services/catalogJevService.ts:1649-1741`; `src/services/serpApiService.ts:2128-2139` | `descobrirEAuditarEanComSerperJev` executa 1–2 consultas sequenciais ao Serper (até 4,5s cada) seguidas de `typesafe-eval` (timeout 4,5s) e permanece presa no `Promise.all` que controla o encerramento do fluxo. | **+1,5s a +4,0s** na cauda do `Promise.all` |
| **G5** | **Classificação JEV redundante e sequencial após resposta** | `src/components/ProdutoCadastro.tsx:2994-3006, 3165-3173`; `src/services/geminiService.ts:2778-2780`; `src/components/ProdutosMobile.tsx:3158-3181` | No desktop, `onEstagio1Pronto` passa `categoria_sugerida: ''`, fazendo `aplicarDadosSugeridosIA` disparar `catalogJevService.classificarCategoriaLoja` (`typesafe-eval`) prematuramente no Estágio 1, antes mesmo de o Gemini sugerir a categoria. Além disso, `estimarDimensoesComJev` roda em série pós-`Promise.all`. No mobile, `identificarProdutoPorTextoOuEan` (`geminiService.ts:1395`) chama `gerarDescricaoComercialProfissional` **sequencialmente depois** do Gemini+Radar, e `aplicarSugestaoMobile` chama `classificarCategoriaLoja` sempre (sem match local 0ms antes). | **+1,0s a +3,0s** (Desktop) / **+5,0s a +9,0s** (Mobile) |
| **G6** | **Lookup repetido da chave BYOK no Postgres em cada chamada ao `gemini-proxy`** | `supabase/functions/gemini-proxy/index.ts:396-449`; `src/services/geminiService.ts:873-886` | Cada invocação simultânea ao `gemini-proxy` consulta `lojas` (e até 20 `lojasIrmas`) no Postgres sem cache em memória de curta duração na instância Deno, além do `getSession()` repetido no cliente. | **+150ms a +400ms** por chamada |

---

### 1.3. Gargalos do Fluxo **"Pesquisar foto na internet"** (Aumento de latência observado após commit `95a5545`)

| # | Gargalo Identificado | Onde está no Código | Causa Técnica | Impacto Estimado |
|---|---|---|---|---|
| **F1** | **Validação semântica `typesafe-eval` (JEV) bloqueando a exibição da grade de fotos** | `src/services/geminiService.ts:1940-1950, 1985-1992`; `src/services/catalogJevService.ts:1046-1126` | Após o Serper já retornar 30 imagens pré-ranqueadas, `pesquisarFotosProdutoNaInternet` aguarda `filtrarFotosCompativeisComJev` (20 perguntas `noul` para `typesafe-eval` → `api.typesafe.ai/v1/systemone`, timeout `1200ms`). Quando aciona complemento (`fotos.length < 6`), roda uma **2ª rodada JEV em série** (+1200ms). | **+1,0s a +2,4s** bloqueando a renderização inicial |
| **F2** | **Múltiplas consultas sequenciais ao Serper por causa das aspas estritas + contexto longo** | `supabase/functions/buscar-fotos-serpapi/index.ts:406-408, 519, 651-661`; `src/services/geminiService.ts:1966-1983`; `src/services/serpApiService.ts:1089-1099, 1189-1220` | A query hierárquica entre aspas (`"Nome" Grupo Subcat Cat Segmento Especialidade`, até 8 tokens extras) frequentemente retorna 0 ou `< 6` fotos. Isso dispara fallbacks **em cascata sequencial**: (1) dentro da Edge Function (`querySemAspas`), (2) no `geminiService.ts` (`fotos.length < 6` → nova chamada à Edge + novo JEV), (3) no `serpApiService.ts` (recursões Fallback #1 e #2). | **+1,0s a +3,5s** em termos compostos ou com taxonomia longa |
| **F3** | **Query obrigatória ao Postgres em `buscar-fotos-serpapi` para 99% das lojas** | `supabase/functions/buscar-fotos-serpapi/index.ts:285-339` | A condição `if (lojaId && supabaseAdmin && (!apiKey || !ramoAtividade || safeParam !== "off"))` é **sempre verdadeira** para lojas não-adultas (onde `safeParam === ""`), forçando consulta à tabela `lojas` em toda busca, mesmo quando o frontend já enviou `apiKey`, `ramo_atividade` e `especialidade`. | **+150ms a +400ms** em toda pesquisa |
| **F4** | **Chamada silenciosa ao Gemini Vision mesmo quando o produto já possui nome** | `src/components/ModalPesquisaFotosInternet.tsx:448-477` | Se o produto já tiver 1 foto na galeria e nome preenchido, abrir o modal dispara `identificarTermoBuscaPorFotoIA` (que passa pelo `gemini-proxy` com os 3× 404) em paralelo sem necessidade na maioria dos casos (só serve se a busca textual retornar 0 fotos). | Consumo extra de cota e concorrência de rede |
| **F5** | **Espelhamento no Storage bloqueando confirmação por até 16s em links com hotlink lento** | `src/components/ModalPesquisaFotosInternet.tsx:545-560`; `src/services/imagemStorageService.ts:58-90, 188-218`; `supabase/functions/espelhar-imagem-storage/index.ts:57-106` | O espelhamento **já é sob demanda** (não ocorre antes de selecionar — ponto positivo). Porém, ao clicar em confirmar, `invocarEdgeEspelharImagem` usa timeout de **16s** por imagem antes de cair no fallback da thumbnail Google (`encrypted-tbn0`), travando o fechamento do modal se 1 único site de origem estiver lento/bloqueando o download. | **+3s a +16s** no clique final em sites lentos/anti-hotlink |

---

## 2. Plano de Otimização em Etapas Independentes (Protocolo Peixinho)

Cada etapa abaixo é atômica, testável isoladamente (`npx tsc --noEmit` + `npm run build` + medição via logs `[HUBI PERF ⏱️]`) e preserva integralmente a lógica de precificação.

### 🐟 Peixinho 1 — Eliminar 404s em cascata e ativar `thinkingBudget: 0` no `gemini-proxy` (Maior ganho imediato)
- **Ações:**
  1. Em `supabase/functions/gemini-proxy/index.ts`:
     - Colocar `"gemini-2.5-flash"` (ou modelo Flash-Lite real homologado pela conta, ex. `"gemini-2.5-flash-lite"` após confirmação de disponibilidade) como **1º item** de `MODELOS_RAPIDOS_HOMOLOGADOS`, removendo os aliases inexistentes (`gemini-3.5-flash-lite`, `gemini-3.8-flash-lite`, `gemini-3.8-flash`) que causam 3× HTTP 404 por requisição.
     - Aplicar `thinkingConfig: { thinkingBudget: 0 }` como padrão quando o payload for JSON/curto (ou não solicitar thinking explicitamente) no `gemini-2.5-flash`.
     - Adicionar cache em memória na instância Deno (TTL de 5 minutos, chaveado por `loja_id`) para a chave BYOK resolvida da loja, evitando queries repetidas à tabela `lojas` em chamadas simultâneas.
     - Aumentar `TIMEOUT_CHAMADA_GOOGLE_MS` de `4000ms` para `7000ms` somente para a 1ª tentativa válida (evitando abortos falsos em descrições de 1200+ chars que disparam retry).
  2. Em `src/services/geminiService.ts` e `src/services/descricaoComercialService.ts`:
     - Atualizar o `model` padrão enviado ao proxy para o modelo real (`'gemini-2.5-flash-lite'` / `'gemini-2.5-flash'`) e enviar explicitamente `thinkingConfig: { thinkingBudget: 0 }` em `pesquisarPrecosRadarUnificadoProxy` (`geminiService.ts:3578`).
- **Ganho esperado:** **-4,5s a -7,0s** no "Preencher com IA" (tempo cai de ~12s para ~5–6s só com este peixinho) e **-1,5s** em chamadas de visão/descrição.
- **Risco de regressão:** Nulo (mesmo modelo final que já estava respondendo hoje na 4ª tentativa, apenas sem os 3× 404 e sem thinking desperdiçado no JSON do Radar).

---

### 🐟 Peixinho 2 — Unificar chamadas Gemini duplicadas e desacoplar tarefas secundárias no "Preencher com IA" (Desktop + Mobile)
- **Ações:**
  1. **Eliminar a chamada redundante de `geminiPromise` vs `descricaoProfissionalPromise`** em `atualizarProdutoExistenteComIA` (`src/services/geminiService.ts:2608-2764`):
     - Quando `precisaGerarDescricaoProfissional === true`, pedir no **mesmo JSON enxuto** (ou remover `descricao_curta` da `geminiPromise` reduzindo `maxOutputTokens` de 450 para `220` apenas para `{ nome_padronizado, categoria_sugerida, tipo_unidade, peso_kg, altura_cm, largura_cm, comprimento_cm }`) — ou fundir metadados + descrição em uma única chamada estruturada ao `gemini-proxy`.
     - Em `src/services/descricaoComercialService.ts:449` e `543`:
       - Reaproveitar os snippets já coletados pelo Radar (quando fornecidos por parâmetro opcional `snippetsWebExternos`) para evitar uma chamada extra ao Serper (`buscarEspecificacoesProdutoSerper`), economizando ~600ms e 1 crédito Serper por preenchimento.
       - Remover/condicionar a **2ª passagem sequencial de expansão** (`textoGerado.length < 850` / `< 650`) quando `canal === 'cadastro'`, aceitando descrições válidas `>= 500` caracteres em 1 única passagem.
  2. **Não travar o encerramento principal nem o Estágio 1 com EAN e Classificação JEV redundante:**
     - Em `ProdutoCadastro.tsx:3165`: no callback `onEstagio1Pronto`, **não** disparar `catalogJevService.classificarCategoriaLoja` quando `categoria_sugerida` estiver vazia (aguardar a sugestão da IA no Estágio 2 para fazer match local em 0ms primeiro, chamando JEV apenas se o match local falhar).
     - Desacoplar `eanSerperJevPromise` do `Promise.all` bloqueante: aplicar o EAN descoberto de forma assíncrona progressiva (callback `onEanDescoberto`) caso o campo `codigoBarras` continue vazio, sem segurar o spinner principal.
     - Em `geminiService.ts:2778`: usar o fallback determinístico instantâneo `extrairDimensoesEPesoTexto` (0ms) quando `parsedIA` não retornar dimensões, evitando a chamada sequencial extra a `estimarDimensoesComJev`.
  3. **Corrigir a cascata sequencial do Mobile (`ProdutosMobile.tsx` + `identificarProdutoPorTextoOuEan`):**
     - Em `geminiService.ts:1395` (`identificarProdutoPorTextoOuEan`): ajustar o prompt para já retornar descrição comercial completa na mesma chamada (evitando a chamada sequencial pós-`Promise.all` a `gerarDescricaoComercialProfissional`), ou disparar em paralelo quando necessário.
     - Em `ProdutosMobile.tsx:3157` (`aplicarSugestaoMobile`): tentar match local determinístico por nome nas `categorias` (0ms) antes de chamar `catalogJevService.classificarCategoriaLoja`.
- **Ganho esperado:** **-2,0s a -3,5s** adicionais no Desktop (chegando a **~2,5s–4,0s totais**, com Estágio 1 destravando a tela em **~1,5s–2,5s**) e **-5,0s a -7,0s** no Mobile.
- **Proteção estrita de `preco_custo` vs `preco_venda_varejo` e Radar:**
  - `pesquisarPrecosRadarUnificadoProxy` continua sendo executado em paralelo no Estágio 1, mantendo exatamente `calcularResumoPrecosRadar` → `precoVendaFinal` (mediana), `calcularCustoConservadorPorRadar` / `calcularCustoEstimadoServico` → `precoCustoFinal` e salvamento no cache do Radar via `construirDadosMercadoDeItensRadar`.

---

### 🐟 Peixinho 3 — Otimizar busca de fotos na internet (`buscar-fotos-serpapi` + `serpApiService.ts` + `ModalPesquisaFotosInternet.tsx`)
- **Ações:**
  1. **Eliminar a query desnecessária ao Postgres na Edge Function `buscar-fotos-serpapi`:**
     - Em `supabase/functions/buscar-fotos-serpapi/index.ts:285`: só consultar a tabela `lojas` quando `!apiKey` (ou quando `ramoAtividade` não foi enviado e `safeParam` não foi definido explicitamente pelo cliente). Enviar `safe: safeOff ? 'off' : 'active'` explícito do frontend (`serpApiService.ts:1128`) para que lojas comuns nunca acionem lookup no Postgres. Adicionar também cache em memória (TTL 5 min) para fallback de chave da loja.
  2. **Tornar a validação JEV de fotos não-bloqueante ou condicional:**
     - Em `src/services/geminiService.ts:1940-1950` e `src/services/catalogJevService.ts:1046`: aplicar imediatamente a pré-pontuação determinística (`calcularScoreEstritoModeloJev` / `avaliarFotoServicoDeterministico`, **0ms**) que já filtra variantes erradas e serviços, reduzindo o orçamento do JEV ou aplicando o refinamento apenas quando houver baixa confiança determinística (ou em segundo plano sem atrasar a primeira exibição da grade).
  3. **Evitar 2–3 round-trips sequenciais de fallback de aspas:**
     - Em `supabase/functions/buscar-fotos-serpapi/index.ts:651`: manter o fallback sem aspas **exclusivamente no servidor** (evitando que o cliente faça uma 2ª ida completa à Edge Function) e acionar o fallback no servidor quando `results.length < 6` (não apenas `=== 0`), mesclando e deduplicando na mesma resposta HTTP — eliminando o bloco duplicado de complemento sequencial em `geminiService.ts:1966-2006` e a recursão redundante em `serpApiService.ts:1189`.
     - Limitar o contexto complementar da query inicial a no máximo 3–4 tokens mais específicos (em vez de 8), aumentando drasticamente a taxa de sucesso na **1ª consulta** ao Serper.
  4. **Disparar Gemini Vision em `ModalPesquisaFotosInternet.tsx:448` somente se a busca textual retornar 0 fotos:**
     - Remover o disparo especulativo de `identificarTermoBuscaPorFotoIA` quando `termoInicial` já está preenchido; acioná-lo apenas no fallback `qtdInicial === 0`.
  5. **Reduzir timeout do espelhamento sob demanda ao confirmar seleção:**
     - Em `src/services/imagemStorageService.ts:65`: reduzir `timeoutMs` de `invocarEdgeEspelharImagem` de `16000ms` para `6000ms` (com fallback rápido para `baixarThumbnailEFazerUploadDireto` em `4000ms`), evitando travar o botão "Adicionar" por 16 segundos quando um domínio externo bloqueia o servidor.
- **Ganho esperado:** **-1,5s a -3,5s** na abertura/listagem da grade de fotos (tempo típico caindo para **~0,7s–1,5s**) e confirmação de seleção até **2,5x mais rápida** em sites com anti-hotlink.

---

### 🐟 Peixinho 4 — Cache de sessão para token e telemetria comparativa de performance
- **Ações:**
  - Cachear o `access_token` da sessão por 10s em helper compartilhado (ou reaproveitar a mesma promise de `getSession()`) em `geminiService.ts:873` e `typesafeService.ts:60`, eliminando chamadas concorrentes repetidas de `supabase.auth.getSession()`.
  - Padronizar logs `[HUBI PERF ⏱️]` por sub-etapa (Serper, Gemini Proxy + `modeloUsado` + `tentativaNumero`, Descrição, EAN, Fotos) para validação objetiva antes/depois no DevTools.
- **Ganho esperado:** **-100ms a -300ms** de overhead fixo + visibilidade exata de cada etapa.

---

## 3. Resumo de Ganho Esperado

| Fluxo | Tempo Atual (Observado) | Meta Após Otimização | Redução Esperada |
|---|---|---|---|
| **Preencher com IA (Desktop — Estágio 1 / Preços)** | ~8s a 10s | **~1,5s a 2,5s** | **~75%** |
| **Preencher com IA (Desktop — Completo c/ Descrição)** | ~11s a 13s | **~2,8s a 4,2s** | **~68%** |
| **Preencher com IA (Mobile)** | ~12s a 16s | **~3,0s a 4,5s** | **~72%** |
| **Radar de Preços (pós-IA)** | `< 1s` (cache) | **`< 0,1s` (mantido)** | Preservado |
| **Radar de Preços (cold / primeira chamada)** | ~6s a 9s | **~1,5s a 2,5s** | **~72%** |
| **Pesquisar foto na internet (abrir grade)** | ~3,5s a 6,5s | **~0,7s a 1,5s** | **~75%** |

---

## 4. Lista Exata dos Arquivos que Serão Tocados na Execução

### Edge Functions (Supabase — exigirá `npx supabase functions deploy`)
1. `supabase/functions/gemini-proxy/index.ts` *(Peixinho 1)*
2. `supabase/functions/buscar-fotos-serpapi/index.ts` *(Peixinho 3)*

### Camada de Serviços (Frontend)
3. `src/services/geminiService.ts` *(Peixinhos 1, 2, 3 e 4)*
4. `src/services/descricaoComercialService.ts` *(Peixinhos 1 e 2)*
5. `src/services/serpApiService.ts` *(Peixinho 3)*
6. `src/services/catalogJevService.ts` *(Peixinhos 2 e 3)*
7. `src/services/typesafeService.ts` *(Peixinho 4)*
8. `src/services/imagemStorageService.ts` *(Peixinho 3)*

### Componentes de Interface
9. `src/components/ProdutoCadastro.tsx` *(Peixinho 2)*
10. `src/components/ProdutosMobile.tsx` *(Peixinho 2)*
11. `src/components/ModalPesquisaFotosInternet.tsx` *(Peixinho 3)*

---

## 5. Checklist de Validação Pós-Implementação (Após Aprovação)
1. Executar `npx tsc --noEmit` e `npm run build` sem erros.
2. Realizar deploy das Edge Functions atualizadas (`gemini-proxy` e `buscar-fotos-serpapi`).
3. Validar em console DevTools (`[HUBI PERF ⏱️]`):
   - `tentativaNumero === 1` no `gemini-proxy` (zero 404s em cascata).
   - `preco_custo` sempre coerente e estritamente inferior a `preco_venda_varejo` (tanto para produtos quanto serviços).
   - Abertura do Radar de Preços após "Preencher com IA" mantendo cache instantâneo (`0ms`).
   - Grade de "Pesquisar foto na internet" carregando em uma única ida à Edge Function com relevância preservada.
