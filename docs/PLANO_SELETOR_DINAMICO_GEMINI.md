# Plano de Implementação: Seletor Dinâmico de Modelos Google Gemini

**Protocolo:** Elefante e Peixinhos (`atomic-execution-protocol`)  
**Escopo:** Substituição de nomes de modelos Gemini fixos/legados por um seletor dinâmico centralizado com descoberta em tempo real via `/v1beta/models`, cache em memória de 15 minutos, seleção por perfil (`principal` / `economico`), isolamento estrito de Áudio/TTS e fallback resiliente entre modelos e chaves candidatas.

---

## 1. Inventário Completo de Chamadas Gemini no Repositório

### 1.1 Edge Functions (`supabase/functions/`) — Chamadas Diretas à Google Generative Language API (`v1beta`)

| Arquivo | Funções / Pontos de Chamada | Estado Atual (Modelo / Rota) | Perfil Alvo | Observações |
| :--- | :--- | :--- | :--- | :--- |
| `supabase/functions/gemini-proxy/index.ts` | `chamarGoogleGemini`, `acao: "testar_chave"`, `action: "generateContent"` | Lista estática `MODELOS_RAPIDOS_HOMOLOGADOS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"]`, sem `GET /v1beta/models`, chave única sem cascata de fallback, `thinkingBudget: 0` apenas para `gemini-2.5-flash`, e linha 533 mistura modelos de texto no fallback de `-tts`. | `principal` / `economico` + rota isolada TTS | Proxy Zero-Trust central para todo o frontend (`src/`). Passará a consumir `_shared/geminiModelSelector.ts` e expor `acao: "listar_modelos"`. |
| `supabase/functions/whatsapp-webhook/index.ts` | `gerarRespostaGemini` (chat com Function Calling) | `getAvailableGeminiModelsEdge` com cache sem TTL (infinito por instância), bônus fixos para `2.5`/`2.0` em `calcularScoreModeloEdge`, sem suporte a `thinkingLevel: 'minimal'` para `gemini-3.*`. | `principal` | Atendimento receptivo WhatsApp (Rubi IA) com tools de pedidos, catálogo e agendamentos. |
| `supabase/functions/whatsapp-webhook/index.ts` | `transcreverAudioGemini` (áudio -> texto) | Usa apenas `modelos[0]` sem loop de fallback em erro/timeout. | `economico` | Transcrição rápida de áudio de entrada para preservação de contexto entre turnos. |
| `supabase/functions/whatsapp-webhook/index.ts` | `sintetizarAudioGeminiTts` (`responseModalities: ["AUDIO"]`) | Lista hardcoded `["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"]`. | **TTS Isolado (`AUDIO`)** | Deve permanecer 100% isolado com descoberta/lista própria de modelos compatíveis com saída `AUDIO`, sem jamais cair em modelos de texto. |

### 1.2 Chat / Atendimento e Suporte no Frontend (`src/`)

| Arquivo | Funções / Pontos de Chamada | Estado Atual (Modelo / Rota) | Perfil Alvo | Observações |
| :--- | :--- | :--- | :--- | :--- |
| `src/services/rubiCatalogoService.ts` | `responderPerguntaClienteCatalogo` | Hardcoded `model: 'gemini-2.5-flash'` via `executarRequisicaoGemini('', requestBody, loja.id)`. | `principal` | Assistente do Catálogo Online (extração de intenção/busca e resposta consultiva ao consumidor). |
| `src/services/tutoriaisHubiService.ts` | `processarPerguntaRubiIA` (acionado por `AssistenteRubi.tsx` e `ChatAjudaIA.tsx` via `rubiRouterService.ts`) | Chama `executarRequisicaoGemini('', requestBody, loja.id)` sem perfil explícito (cai no default `'gemini-2.5-flash'`). | `economico` | Respostas de suporte operacional sobre uso da plataforma usando a base de tutoriais. |
| `src/services/whatsappIaService.ts` | `MODELOS_WHATSAPP_GEMINI`, `testarConexaoGemini` | Reexporta `MODELOS_FALLBACK_CONTINGENCIA` e delega `testarChaveGemini` para `geminiClient.ts`. | Alinhado ao central | Usado na validação de chave na tela de WhatsApp IA / `ConfiguracoesLoja.tsx`. |
| `src/components/ConfiguracoesLoja.tsx` | Teste de conexão BYOK (`testarChaveGemini`) | Exibe o modelo retornado pelo `gemini-proxy` (`acao: 'testar_chave'`). | N/A (validação) | Passará a refletir o modelo principal descoberto dinamicamente pela Edge Function. |

### 1.3 Cadastro / Enriquecimento de Produtos, Visão, Marketplaces e Radar de Preços (`src/`)

| Arquivo | Funções / Pontos de Chamada | Estado Atual (Modelo / Rota) | Perfil Alvo | Observações |
| :--- | :--- | :--- | :--- | :--- |
| `src/services/geminiClient.ts` | `getAvailableGeminiModels`, `getAvailableGeminiModel`, `calcularScoreModelo`, `testarChaveGemini`, `MODELOS_FALLBACK_CONTINGENCIA` | Centralizador atual no frontend, porém estático (não consulta descoberta via `gemini-proxy`) e com bônus fixos para `2.5` e `2.0`. | `principal` / `economico` | Será o cliente central tipado do frontend, mantendo Zero-Trust (sem expor API Keys no navegador). |
| `src/services/geminiService.ts` | `invocarGeminiProxyDireto`, `executarRequisicaoGemini`, `chamarGeminiProxy` | Default hardcoded `'gemini-2.5-flash'` quando `model` não é informado. | `principal` (default) / `economico` | Camada de transporte para o `gemini-proxy`; passará a aceitar e propagar `perfil`. |
| `src/services/geminiService.ts` | `identificarProdutoPorFoto`, `identificarProdutoPorTextoOuEan`, `identificarTermoBuscaPorFotoIA`, `atualizarProdutoExistenteComIA`, `gerarTextosApresentacaoCatalogoIA` | Passam via `executarRequisicaoGemini` / `chamarGeminiProxy` / `invocarGeminiProxyDireto` com `model: 'gemini-2.5-flash'`. | `principal` | Análise multimodal de fotos/NF, "Preencher com nossa IA" e geração de textos de apresentação. |
| `src/services/geminiService.ts` | `gerarDescricaoExclusivaIA`, `estimarDimensoesEPesoProduto` | Usam `executarRequisicaoGemini` / `chamarGeminiProxy` (default `'gemini-2.5-flash'`). | `economico` | Geração rápida de texto curto e estimativa logística de peso/dimensões. |
| `src/services/geminiService.ts` | `buscarOfertasComplementaresGeminiSearch`, `pesquisarPrecosRadarUnificadoProxy`, `pesquisarPrecosServicosLocaisGeminiSearch` | Hardcoded `model: 'gemini-2.5-flash-lite'` via `invocarGeminiProxyDireto` / `executarRequisicaoGemini`. | `economico` | Radar de Preços IA e grounding de ofertas de mercado (alto volume e baixa latência). |
| `src/services/descricaoComercialService.ts` | `gerarDescricaoComercialProfissional` / `garantirDescricaoProfissionalMarketplace` | Chama `supabase.functions.invoke('gemini-proxy', { body: { model: 'gemini-2.5-flash', ... } })`. | `economico` | Enriquecimento textual em lote/cadastro para catálogo e marketplaces. |
| `src/services/mercadoLivreJevService.ts` | Fallback de extração de marca, modelo e atributos obrigatórios ML | Chama `supabase.functions.invoke('gemini-proxy', { body: { model: 'gemini-2.5-flash', ... } })`. | `principal` | Extração JSON estruturada de atributos obrigatórios do Mercado Livre. |
| `src/components/ProdutoCadastro.tsx`, `src/services/catalogJevService.ts`, `src/services/serpApiService.ts` | Consumidores indiretos e comentários | Consomem `geminiService.ts`; possuem apenas comentários citando nomes legados (`gemini-3.5-flash-lite`, `gemini-3.8-flash`). | Indireto | Sem chamadas HTTP diretas à Gemini API. |

### 1.4 Áudio / Voz (TTS) — Estritamente Isolado

| Arquivo | Funções / Pontos de Chamada | Estado Atual (Modelo / Rota) | Perfil Alvo | Observações |
| :--- | :--- | :--- | :--- | :--- |
| `src/services/geminiTtsService.ts` | `falarComGeminiTTS`, `requisitarAudioGemini` (consumido por `AssistenteRubi.tsx`, `ChatAjudaIA.tsx`, `ChatRubiCatalogo.tsx`) | Constantes obsoletas/inexistentes `MODELO_PRIMARIO = 'gemini-3.8-flash-tts'` e `MODELOS_FALLBACK = ['gemini-3.8-flash']` (misturando modelo de texto); síntese na nuvem está desativada retornando `null` (mantém Web Speech API). | **TTS Isolado (`AUDIO`)** | Alinhar constantes ao catálogo isolado de TTS sem alterar o comportamento de fallback Web Speech API nem a UX dos chats. |
| `supabase/functions/whatsapp-webhook/index.ts` | `sintetizarAudioGeminiTts` | Lista fixa `["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"]` com `responseModalities: ["AUDIO"]`. | **TTS Isolado (`AUDIO`)** | Passará a usar `obterModelosGeminiTts` do módulo `_shared` (somente modelos compatíveis com saída `AUDIO`). |

---

## 2. Arquitetura do Resolvedor Dinâmico Centralizado

A arquitetura preserva estritamente o modelo **Zero-Trust BYOK**: o navegador nunca recebe nem envia diretamente a chave da API para `generativelanguage.googleapis.com`; toda descoberta real contra `/v1beta/models` ocorre nas Edge Functions (`supabase/functions/_shared/`), enquanto o frontend (`src/services/geminiClient.ts`) solicita perfis (`'principal'` ou `'economico'`) e consulta modelos resolvidos via `gemini-proxy`.

### 2.1 Módulo Compartilhado das Edge Functions (`supabase/functions/_shared/geminiModelSelector.ts`)

1. **Cache em Memória por Chave (TTL de 15 minutos):**
   - Estrutura `Map<string, { modelosEstaveis: string[]; modelosTts: string[]; expiraEm: number }>` com `TTL_CACHE_MODELOS_MS = 15 * 60 * 1000`.
   - Deduplicação de chamadas concorrentes (`inFlight`) para a mesma chave.
   - Invalidação seletiva imediata (`invalidarCacheModelosGemini(apiKey)`) sempre que um modelo retornar `HTTP 404`.

2. **Descoberta em Tempo Real (`GET /v1beta/models?key=...`):**
   - Timeout de `4000ms` via `AbortController`.
   - Filtra apenas entradas cujo `supportedGenerationMethods` contenha `"generateContent"`.
   - **Filtro de Estabilidade (Texto/Multimodal):**
     - Exclui obrigatoriamente qualquer modelo que contenha: `preview`, `exp`, `thinking`, `gemma`, `learnlm`, `embedding`, `aqa`, `bison`, `robotics`, `computer-use`, `deep-research`, `tts`, `image`, `live`, `realtime`, `customtools`, `antigravity`, `lyria`, `nano`, `latest`, `gemini-1.0`, `gemini-1.5`.
     - Restringe ao prefixo `gemini-` pertencente à família estável `flash` / `flash-lite` (evitando regressão para modelos pesados `pro` ou experimentais).

3. **Extração Numérica (`major.minor`) e Ordenação por Versão:**
   - Parser `extrairVersaoMajorMinor(nome)`: extrai `(major, minor)` via regex `/^gemini-(\d+)(?:\.(\d+))?-/i` (ex.: `gemini-3.8-flash` -> `3.08`, `gemini-3.6-flash` -> `3.06`, `gemini-3.5-flash-lite` -> `3.05`, `gemini-2.5-flash` -> `2.05`, `gemini-2.0-flash` -> `2.00`).
   - Ordena estritamente da versão mais alta para a mais baixa, **sem bônus fixos hardcoded** para `2.5` ou `2.0`. Quando novas gerações GA (`3.0`, `3.5`, `3.6`, `3.8`, etc.) forem disponibilizadas na conta, assumem automaticamente o topo.

4. **Perfis de Seleção para Texto / Multimodal (`PerfilModeloGemini = "principal" | "economico"`):**
   - **Perfil `principal`:** Prioriza o modelo `flash` estável da versão mais alta -> depois `flash-lite` da versão mais alta -> versões anteriores na mesma ordem (ex.: `gemini-X.Y-flash` -> `gemini-X.Y-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.5-flash-lite` -> `gemini-2.0-flash`). Indicado para chat com Function Calling, visão/OCR, extração estruturada de marketplaces e cadastro de produto.
   - **Perfil `economico`:** Prioriza `flash-lite` da versão mais alta -> `flash` da versão mais alta -> versões anteriores (ex.: `gemini-X.Y-flash-lite` -> `gemini-X.Y-flash` -> `gemini-2.5-flash-lite` -> `gemini-2.5-flash` -> `gemini-2.0-flash`). Indicado para Radar de Preços, estimativa de dimensões, descrições em lote, tutoriais/ajuda e transcrição rápida.
   - **Lista de contingência estática** (caso `GET /v1beta/models` falhe ou dê timeout):
     - `principal`: `["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"]`
     - `economico`: `["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"]`

5. **Compatibilidade Automática de `thinkingConfig` (`sanitizarGenerationConfigParaModelo`):**
   - Modelos `gemini-3.*` (`major >= 3` e não-TTS): injeta `thinkingConfig: { thinkingLevel: "minimal" }` quando não houver configuração explícita e remove `thinkingBudget`.
   - Modelos `gemini-2.5*` (não-TTS): injeta `thinkingConfig: { thinkingBudget: 0 }` quando não houver configuração explícita e remove `thinkingLevel`.
   - Demais modelos (`gemini-2.0*`, etc.): remove `thinkingConfig`.
   - Se a Google API retornar `HTTP 400` indicando rejeição de `thinkingConfig`/`thinkingLevel`/`thinkingBudget`, o executor remove `thinkingConfig` e refaz a requisição automaticamente.

6. **Resolução de Chaves Candidatas e Matriz de Fallback Automático:**
   - Ordem única em `resolverChavesGeminiCandidatas(supabaseAdmin, loja)`:
     1. `lojas.gemini_api_key`
     2. `lojas.configuracoes_extras.ia.gemini_api_key`
     3. Loja irmã ativa (e depois inativa) da mesma `organizacao_id`
     4. `configuracoes_plataforma` (`gemini_api_key` ou linha `chave = 'gemini_api_key'`)
     5. Secrets de ambiente (`GEMINI_API_KEY`, `GOOGLE_AI_STUDIO_API_KEY`)
   - Matriz de fallback no executor resiliente:
     - `401`, `403`, ou `400` (`API_KEY_INVALID` / `expired`): interrompe os modelos da chave atual e avança para a próxima chave candidata.
     - `404`: invalida o cache da chave e avança para o próximo modelo da lista.
     - `429`, `500`, `502`, `503`, `504` ou timeout (`AbortError`): avança para o próximo modelo; se todos os modelos falharem com `429` na chave BYOK, avança para a próxima chave candidata.
     - `400` de payload (`tools`, `systemInstruction`, `responseSchema`, `thinkingConfig`): tenta retry sanitizado; persistindo falha, avança para o próximo modelo.
   - `extrairTextoPartesGemini(parts)`: ignora partes de raciocínio (`part.thought === true`) e concatena o texto útil final.

7. **Seletor Isolado de Áudio / TTS (`obterModelosGeminiTts`):**
   - Descobre exclusivamente modelos compatíveis com saída `AUDIO` (nomes com `-tts`, mesmo quando ainda marcados como `preview-tts` na API da Google, ordenados por versão `major.minor` decrescente com prioridade `flash` > `pro`).
   - Contingência estática: `["gemini-2.5-flash-preview-tts", "gemini-2.5-pro-preview-tts"]`.
   - Regra estrita: **proibido** incluir modelos de texto puro na fila de fallback do TTS.

### 2.2 Módulo Central no Frontend (`src/services/geminiClient.ts`)

- Exporta `export type PerfilModeloGemini = 'principal' | 'economico'`.
- Substitui pesos fixos de `2.5`/`2.0` em `calcularScoreModelo` por ordenação pura de versão `(major, minor)` + prioridade pelo perfil escolhido.
- Mantém cache em memória com TTL de 15 minutos por `(chaveOuLojaId, perfil)` e consulta dinâmica via `gemini-proxy` (`acao: 'listar_modelos'`), sem expor chaves no navegador.
- Mantém `getAvailableGeminiModels`, `getAvailableGeminiModel`, `testarChaveGemini`, `invalidarCacheGemini` e `MODELOS_FALLBACK_CONTINGENCIA` compatíveis com os consumidores existentes.

---

## 3. Plano de Execução Fatiado ("Peixinhos")

### Peixinho 1 — Núcleo Compartilhado `_shared` + `whatsapp-webhook` (Texto / Multimodal)
- **Arquivos:**
  - `supabase/functions/_shared/geminiModelSelector.ts` (novo)
  - `supabase/functions/whatsapp-webhook/index.ts` (edição cirúrgica)
- **Ações:**
  - Criar `geminiModelSelector.ts` com cache 15m, filtro de estabilidade, parser `major.minor`, perfis `principal` e `economico`, `sanitizarGenerationConfigParaModelo` (`3.*` e `2.5*`), `resolverChavesGeminiCandidatas`, `extrairTextoPartesGemini` e `obterModelosGeminiTts` (preparado para o Peixinho 4).
  - Refatorar `whatsapp-webhook/index.ts` para usar o módulo compartilhado em `gerarRespostaGemini` (perfil `principal`) e `transcreverAudioGemini` (perfil `economico`, agora com fallback completo), removendo a lógica duplicada de descoberta/chaves e mantendo intactas as regras de agendamento, TTS e gravação em `public.sistema_logs`.
- **Validação:** `npx tsc --noEmit`, validação sintática TypeScript/Deno dos dois arquivos da Edge Function, `git diff --stat` e deploy `npx supabase functions deploy whatsapp-webhook`.

### Peixinho 2 — `gemini-proxy` (Edge Function de Proxy do Frontend)
- **Arquivos:**
  - `supabase/functions/gemini-proxy/index.ts`
- **Ações:**
  - Integrar `_shared/geminiModelSelector.ts` substituindo `MODELOS_RAPIDOS_HOMOLOGADOS` estático e a resolução manual de chaves.
  - Aceitar `perfil?: "principal" | "economico"` no body (mantendo retrocompatibilidade se `model` vier preenchido).
  - Adicionar `acao: "listar_modelos"` para descoberta dinâmica via proxy com cache de 15 minutos e sem exposição de segredos.
  - Atualizar `acao: "testar_chave"` para validar a chave usando os modelos estáveis descobertos dinamicamente.
  - Aplicar `sanitizarGenerationConfigParaModelo` (`thinkingLevel: "minimal"` para `3.*`, `thinkingBudget: 0` para `2.5*`) e fallback entre modelos/chaves em `401`, `403`, `404`, `429`, `5xx` e timeout.
  - Remover mistura de modelos de texto na fila quando a requisição for `-tts` (linha 533).
- **Validação:** `npx tsc --noEmit`, validação sintática TypeScript/Deno de `gemini-proxy/index.ts`, `git diff --stat` e deploy `npx supabase functions deploy gemini-proxy --no-verify-jwt`.

### Peixinho 3 — Helper Central `src/` + Serviços de IA de Produtos, Radar e Catálogo
- **Arquivos:**
  - `src/services/geminiClient.ts`
  - `src/services/geminiService.ts`
  - `src/services/rubiCatalogoService.ts`
  - `src/services/tutoriaisHubiService.ts`
  - `src/services/descricaoComercialService.ts`
  - `src/services/mercadoLivreJevService.ts`
  - `src/services/whatsappIaService.ts`
- **Ações:**
  - Atualizar `geminiClient.ts` para suportar `PerfilModeloGemini` (`'principal' | 'economico'`), cache 15m, remoção de bônus hardcoded `2.5`/`2.0` e integração com `acao: 'listar_modelos'` do `gemini-proxy`.
  - Atualizar `geminiService.ts` para aceitar `perfil` em `executarRequisicaoGemini` / `invocarGeminiProxyDireto` / `chamarGeminiProxy`, removendo modelos hardcoded `'gemini-2.5-flash'` e `'gemini-2.5-flash-lite'`:
    - `principal`: `identificarProdutoPorFoto`, `identificarProdutoPorTextoOuEan`, `identificarTermoBuscaPorFotoIA`, `atualizarProdutoExistenteComIA`, `gerarTextosApresentacaoCatalogoIA`.
    - `economico`: `gerarDescricaoExclusivaIA`, `estimarDimensoesEPesoProduto`, `buscarOfertasComplementaresGeminiSearch`, `pesquisarPrecosRadarUnificadoProxy`, `pesquisarPrecosServicosLocaisGeminiSearch`.
  - Atualizar `rubiCatalogoService.ts` (`perfil: 'principal'`), `mercadoLivreJevService.ts` (`perfil: 'principal'`), `tutoriaisHubiService.ts` (`perfil: 'economico'`), `descricaoComercialService.ts` (`perfil: 'economico'`) e `whatsappIaService.ts`.
- **Validação:** `npx tsc --noEmit`, `npm run build` e `git diff --stat` garantindo zero alteração em UI, layout, PDV ou carrinho.

### Peixinho 4 — Áudio / TTS Isolado (`whatsapp-webhook` TTS + `geminiTtsService.ts`)
- **Arquivos:**
  - `supabase/functions/whatsapp-webhook/index.ts` (`sintetizarAudioGeminiTts`)
  - `src/services/geminiTtsService.ts`
- **Ações:**
  - Conectar `sintetizarAudioGeminiTts` ao seletor isolado `obterModelosGeminiTts` de `_shared/geminiModelSelector.ts`, com fallback entre modelos `AUDIO` (`-tts`) e chaves candidatas e log em `sistema_logs` em caso de falha, sem jamais misturar modelos de texto.
  - Atualizar `src/services/geminiTtsService.ts` removendo referências inexistentes/mistas (`gemini-3.8-flash-tts`, `gemini-3.8-flash`) e alinhando constantes apenas a modelos TTS compatíveis com saída `AUDIO`, mantendo intacto o comportamento atual de voz desativada por padrão / Web Speech API e sem alterar componentes de UI (`AssistenteRubi.tsx`, `ChatAjudaIA.tsx`, `ChatRubiCatalogo.tsx`).
- **Validação:** `npx tsc --noEmit`, `npm run build`, validação sintática de `whatsapp-webhook/index.ts`, `git diff --stat` e deploy `npx supabase functions deploy whatsapp-webhook`.
