# Plano de Implementação — Padronização do Botão "Salvar Alterações" (Elefante e Peixinhos)

> **Status:** Planejamento concluído (nenhum arquivo de código foi alterado nesta etapa).  
> **Execução posterior recomendada:** Gemini 4 Orchestrator (um peixinho atômico por vez, validando `npx tsc --noEmit` e `npm run build` a cada etapa).  
> **Escopo de referência:** Aba *Opções de Pagamento* em `src/components/ConfiguracoesLoja.tsx`.

---

## O Elefante (Visão Geral)

### Objetivo Único
Padronizar o botão **"Salvar Alterações"** em todas as telas, abas e modais de edição/configuração do HUBI (ERP, Configurações, Cadastros e Modais Administrativos), garantindo previsibilidade visual, ergonomia em formulários longos e proteção contra cliques desnecessários ou perda de alterações.

### Padrão Alvo Obrigatório
1. **Posição:** Cabeçalho fixo (`sticky top-0`) no topo da tela/modal, canto superior direito, sempre visível em qualquer altura da rolagem (no mobile, alocado em `acoesDireita` do `MobileHeader`).
2. **Controle `isDirty` (snapshot inicial vs. estado atual):**
   - **Sem alterações (`!isDirty`):** botão **sempre visível**, porém **desabilitado** em cinza neutro (`bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 cursor-not-allowed`). Nunca ocultar o botão com `{isDirty && ...}`.
   - **Com alteração (`isDirty`):** botão **habilitado** no padrão visual oficial do sistema: `bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400` (tanto no tema claro quanto no tema escuro, removendo dependência exclusiva do override `html.light .hubi-btn-cta` em `src/index.css`).
   - **Salvando:** estado `disabled` com indicador `Loader2` (`Salvando...`).
   - **Após salvar com sucesso:** atualizar o snapshot base para o estado recém-salvo (e sincronizar `setTemAlteracoesNaoSalvas(false)` quando integrado ao guarda de saída), retornando o botão imediatamente para **desabilitado**.
3. **Abrangência:** Qualquer alteração de campo de texto, número, preço, select, checkbox/toggle, foto, variação, combo, lista de itens ou aba deve acionar `isDirty`.
4. **Remoção de duplicidade:** Telas que hoje possuem botão de salvar duplicado no rodapé (ex.: *Meu Recibo*) ou apenas no rodapé sem versão no cabeçalho sticky devem concentrar a ação principal no topo à direita.
5. **Preservação de arquitetura:** Manter desacoplamento total entre ERP/Configurações e PDV/Catálogo Público. Nenhuma regra de negócio, RLS ou schema de banco de dados deve ser alterado durante essa padronização.

### Ponto Crítico de CSS Identificado na Varredura
Em `src/index.css`, a regra `html.light .hubi-btn-cta` força fundo `#6EE7B7` (emerald-300), borda `#34D399` (emerald-400) e texto `#000000` apenas no **tema claro**. No **tema escuro**, os botões que combinam `hubi-btn-cta` com `bg-emerald-600 text-white` ficam verde-escuro com texto branco. Ao migrar para `bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400`, o comportamento fica uniforme nos dois temas — inclusive dispensando sobrescritas frágeis no CSS global.

---

### Diagnóstico Completo da Varredura

#### (a) Já está no padrão (ou parcial avançado — referência)
Nenhum componente do sistema cumpre hoje **100%** dos 3 critérios em ambos os temas sem algum ajuste fino. Os mais próximos são:

- **`src/components/ConfiguracoesLoja.tsx` (sub-telas: `geral`, `dados-loja`, `pagamentos`, `prazos-taxas`, `pedidos-vendas`, `status-pedidos`, `parceiros`):**
  - *Já possui:* header `sticky top-0` à direita, snapshot/`isDirty` completo, botão visível desabilitado em cinza quando `!isDirty`, e atualização do snapshot ao salvar.
  - *Ajustes pendentes:* trocar `bg-emerald-600 text-white` por `bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400` (desktop e mobile), remover o botão duplicado no rodapé de `recibo`, e padronizar as sub-telas `tipos-venda` e `whatsapp-ia` (listadas no item *b*).
- **`src/components/ConfiguracaoCatalogo.tsx` (visão desktop):**
  - *Já possui:* header `sticky top-0` à direita, snapshot/`isDirty` e token `bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400`.
  - *Ajustes pendentes:* hoje **oculta** o botão quando `!isDirty` (`{isDirty && ...}`), em vez de exibi-lo desabilitado em cinza neutro.

#### (b) Precisa ajustar (por módulo)

1. **Configurações da Loja e Submódulos**
   - `src/components/ConfiguracoesLoja.tsx`:
     - Desktop/mobile: atualizar classe do botão habilitado nas abas gerais para `emerald-300 / black`.
     - Sub-tela `recibo`: remover botão duplicado no rodapé (linhas 6461–6485).
     - Sub-tela `tipos-venda`: não possui `isDirty` (depende só de ter 1 tipo marcado) e o botão diz apenas *"Salvar"*.
     - Sub-tela `whatsapp-ia`: delega ao `saveRef` de `ConfiguracoesWhatsAppIA.tsx`, sem `isDirty` e sem feedback de alteração pendente.
   - `src/components/configuracoes/ConfiguracoesWhatsAppIA.tsx`:
     - Falta snapshot inicial/atual das credenciais Meta Cloud API (`whatsapp_ia_receptiva_ativa`, `meta_phone_number_id`, `meta_waba_id`, `meta_access_token`) e callback `onDirtyChange` para o cabeçalho pai (`ConfiguracoesLoja.tsx`).
   - `src/components/configuracoes/ConfiguracoesMetas.tsx`:
     - Botão *"Salvar Metas"* fica apenas no rodapé, sem `sticky` no topo e sem `isDirty` (funciona tanto embutido em `ConfiguracoesLoja.tsx` quanto como modal `isModal`).
   - `src/components/configuracoes/CardParametrosHubiAdmin.tsx`:
     - Botão *"Salvar Parâmetros Globais"* já usa `emerald-300 / black`, mas fica apenas no rodapé e não possui `isDirty`.
   - `src/components/configuracoes/PainelApresentacaoCatalogo.tsx`:
     - Botões de *"Salvar"* ficam por card de categoria/especialidade e sem `isDirty`.

2. **Catálogo Online (Configuração)**
   - `src/components/ConfiguracaoCatalogo.tsx`:
     - Exibir botão desabilitado em cinza quando `!isDirty` (em vez de ocultar).
     - Avaliar modal interno de *"Salvar Novo Link"* (slug): manter ou adicionar comparação `slugEditado !== slugAtual`.
   - `src/components/ConfiguracaoCatalogoMobile.tsx`:
     - Usa `btnSalvarFixoClass` (`bg-emerald-600 text-white`) repetido no rodapé de 16 sub-telas, sem `isDirty` e sem botão sticky no topo (`MobileHeader` `acoesDireita`).

3. **Frete, Entregas e Marketplaces**
   - `src/components/shipping/ShippingSettingsScreen.tsx`:
     - Botão *"Salvar Alterações"* está no topo, mas o header **não** é `sticky top-0`, usa `bg-emerald-600 text-white` e **não** tem `isDirty`.
     - Modal interno de transportadora (*"Salvar Alterações"* / *"Cadastrar Transportadora"*) também sem `isDirty`.
   - `src/components/mercadolivre/CardConexaoMercadoLivre.tsx`:
     - Botão *"Salvar Preferências Mercado Livre"* no rodapé, sem `isDirty` e sem estilo padronizado.
   - `src/components/shopee/CardConexaoShopee.tsx`:
     - Botão *"Salvar Preferências Shopee"* no rodapé, sem `isDirty` e sem estilo padronizado.

4. **Cadastro e Edição de Produtos & Serviços (Desktop e Mobile)**
   - `src/components/ProdutoCadastro.tsx`:
     - **Já possui** `gerarSnapshotProduto`, `snapshotInicial`, `snapshotAtual` e `isDirty` integrados ao guarda de saída!
     - *Porém:* o header desktop **não** é `sticky top-0`, o botão *"Salvar Produto / Salvar Serviço"* está apenas no final do formulário (linha ~6776) e **não** fica desabilitado quando `!isDirty`! No mobile, `MobileHeader` também está sem `acoesDireita`.
   - `src/components/ProdutosMobile.tsx`:
     - **Já possui** `snapshotInicialForm`, `snapshotAtualForm` e `temAlteracoesFormulario`!
     - *Porém:* o botão *"Salvar Alterações"* (edição) / *"Adicionar produto"* (criação) fica no rodapé (linha ~7957) e **não** fica desabilitado quando `!temAlteracoesFormulario`; além disso, o `MobileHeader` do formulário (linha ~5592) ainda não exibe o botão de salvar no topo à direita.

5. **Cadastros Auxiliares e Cupons**
   - `src/components/CadastrosAuxiliares.tsx`:
     - **Já possui** `isDirtyPrecificacao`, `isDirtyCategoria`, `isDirtyUnidade`, `isDirtyFornecedor` e `isDirtyPagamento`!
     - *Ajustes:* seção `precificacao` tem botão *"Salvar Regras de Precificação"* no rodapé (`bg-emerald-600`), sem header sticky e sem `disabled={!isDirtyPrecificacao}`; modais internos (`categorias`, `unidades`, `fornecedores`, `pagamentos`, `formas_envio`, `apps_corrida`, `transportadoras`) têm botões de submit no rodapé sem header sticky de ação e os 3 últimos (`formas_envio`, `apps_corrida`, `transportadoras`) ainda não têm `isDirty`.
   - `src/components/CuponsGestao.tsx`:
     - Telas de criação/edição de cupom usam botões *"Salvar Cupom"* / *"Salvar"* fixos no rodapé, sem header sticky no topo e sem `isDirty`.
   - `src/components/ModalGerenciarCategorias.tsx`:
     - Botão *"Salvar Alterações"* / *"Salvar Categoria"* fica no rodapé do modal, sem `sticky` no topo e sem `isDirty`.

6. **Modais e Drawers de Edição (Clientes, Usuários, Recibo, Agenda e Área Rubi)**
   - `src/components/ModalNovoCliente.tsx`:
     - **Já possui** `snapshotInicial`, `snapshotAtual` e `isDirty`! Falta posicionar/espelhar *"Salvar Alterações"* no header sticky superior direito, desabilitar quando `!isDirty` (em modo edição e criação com validação) e usar `bg-emerald-300 hover:bg-emerald-400 text-black border-emerald-400`.
   - `src/components/ClientePerfilMobile.tsx`:
     - **Já possui** `snapshotInicial`, `snapshotAtual` e `temAlteracoesForm`! Falta colocar o botão no topo (`MobileHeader` / sticky da aba de dados), desabilitar quando `!temAlteracoesForm` e padronizar cor `emerald-300 / black`.
   - `src/components/ModalUsuarioDrawer.tsx`:
     - **Já possui** `snapshotInicial`, `snapshotAtual`, `temAlteracoesForm` e já usa `emerald-300 / black`! Falta mover/fixar o botão no header sticky do drawer e desabilitar quando `!temAlteracoesForm`.
   - `src/components/ModalConfigurarRecibo.tsx`:
     - Botão *"Salvar"* apenas no rodapé, sem `isDirty`.
   - `src/components/agendamento/ModalExpedienteProfissional.tsx`:
     - Botão *"Salvar Grade de Expediente"* no rodapé, sem `isDirty`.
   - `src/components/agendamento/ModalServicosProfissional.tsx`:
     - Botão *"Salvar Serviços"* no rodapé, sem `isDirty`.
   - `src/components/agendamento/ModalGerenciarAgendaCombo.tsx`:
     - Botão *"Salvar & Confirmar Agenda do Combo"* no rodapé (já possui referência a snapshot base de etapas — verificar se pode ligar `isDirty` ou manter ação de confirmação quando pendente).
   - `src/components/areaHubi/ModalEditarLojaSuperAdmin.tsx`:
     - Botão *"Salvar Alterações"* no rodapé, sem `isDirty`.
   - `src/components/areaHubi/ModalConfigurarMetasHubi.tsx`:
     - Botão *"Salvar Metas"* no rodapé, sem `isDirty`.
   - `src/components/catalogo/ModalMeusDadosCliente.tsx` (edição de perfil/endereço do cliente no catálogo — avaliar em separado por ser área do consumidor final):
     - Possui dois formulários independentes (*"Salvar Dados Pessoais"* e *"Atualizar Endereço"*), ambos no rodapé e sem `isDirty`.
   - `src/components/shipping/ModalAtualizarEnderecoCliente.tsx`:
     - Botão no rodapé, sem `isDirty`.

#### (c) Não se aplica (fora do escopo de "Salvar Alterações" com `isDirty`)
- **PDV / Checkout / Fechamento de Venda (ações transacionais imediatas):**
  - `PosCheckout.tsx`, `PosCheckoutMobile.tsx`, `ModalPagamentoFechamento.tsx`, `CarrinhoVenda.tsx`, `ModalInputPesoFracionado.tsx`, `ModalSelecionarAgendamentoPdv.tsx`.
- **Catálogo Público e Fluxos Públicos do Consumidor Final (sem edição administrativa):**
  - `CatalogoPublico.tsx`, `PaginaApresentacaoCatalogo.tsx`, `BarraNavegacaoApresentacao.tsx`, `ModalDetalhesProdutoCatalogo.tsx`, `ModalAgendarServicoCatalogo.tsx`, `ModalAgendaClienteCatalogo.tsx`, `ModalBuscaClienteCatalogo.tsx`, `ModalContatoClienteCatalogo.tsx`, `ModalFavoritosCliente.tsx`, `ModalNotificacoesCliente.tsx`, `ModalPedidosCliente.tsx`, `ModalCadernetaClienteCatalogo.tsx`, `ModalExtratoCadernetaCliente.tsx`, `ModalPagamentoFechamentoCatalogo.tsx`, `ModalEscolhaPagamento.tsx`, `PedidoAndamentoPublico.tsx`, `ReciboPublico.tsx`, `ConfirmacaoAgendamentoPublico.tsx`, `pages/ConfirmarAgendamentoPublico.tsx`, `pages/OrderTracking.tsx`, `ChatRubiCatalogo.tsx`.
  - *(Exceção opcional a decidir na execução: `ModalMeusDadosCliente.tsx` e `ModalEnderecoClienteCatalogo.tsx`, que têm edição de cadastro pelo cliente — tratados apenas se o usuário quiser unificar também o lado cliente).*
- **Telas somente de leitura, listagem, filtros, KPIs e relatórios:**
  - `DashboardCockpit.tsx`, `EstatisticasAnalytics.tsx`, `VendasHistorico.tsx`, `VendasHistoricoMobile.tsx`, `PedidosLista.tsx`, `PedidosListaMobile.tsx`, `ProdutosEstoque.tsx`, `ClientesFiado.tsx`, `UsuariosGestao.tsx`, `FinancasCaixa.tsx` (operações de caixa são ações imediatas), `FinancasMobile.tsx`, `AgendaServicosLoja.tsx`, `AreaHubiCockpit.tsx`, `AssistenteRubi.tsx`, `ChatAjudaIA.tsx`.
- **Importação, Exportação e Onboarding / Assistentes de passo único:**
  - `CentralImportarExportar.tsx`, `ExportarClientes.tsx`, `ExportarPedidos.tsx`, `ImportarClientes.tsx`, `ImportarExportarProdutos.tsx`, `ImportarPedidos.tsx`, `ModalImportarClientes.tsx`, `ModalGuiaExportacaoWhatsApp.tsx`, `ModalQuestionarioOnboarding.tsx`, `ModalOnboardingCliente.tsx`, `ModalOnboardingSerpApi.tsx`, `ModalChecklistConfiguracao.tsx`, `ModalComoObterGeminiApiKey.tsx`.
- **Gatilhos de persistência automática imediata (toggle-save direto no banco):**
  - `PainelGatilhosWhatsapp.tsx` (salva imediatamente cada toggle/parâmetro no Supabase ao clicar — não tem conceito de formulário pendente).
- **Modais de confirmação, ação única, impressão, câmera, leitura e feedback:**
  - `ModalAberturaCaixa.tsx`, `ModalCaixaFechadoAviso.tsx`, `ModalAlterarStatusPedido.tsx`, `ModalConfirmacaoExclusao.tsx`, `ModalConfirmarTipoItemIA.tsx`, `ModalDivergenciaPrecoCombo.tsx`, `ModalDuvidaProdutoIA.tsx`, `ModalEditorDescricaoComercial.tsx`, `ModalEntradaEstoque.tsx`, `ModalHistoricoFiadoCliente.tsx`, `ModalItensPedido.tsx`, `ModalLeitorCodigoBarras.tsx`, `ModalPesquisaFotosInternet.tsx`, `ModalProdutoDuplicado.tsx`, `ModalQuotaExcedidaSerpApi.tsx`, `ModalReceberFiado.tsx`, `ModalReciboPedido.tsx`, `ModalRecuperacaoSenha.tsx`, `ModalSeletorDataOperacao.tsx`, `ModalVolumetriaProduto.tsx`, `ModalDetalhesProduto.tsx`, `ModalConferenciaPesagemPedido.tsx`, `ModalDefinirEnvio.tsx`, `ModalVisualizarComprovantePedido.tsx`, `ReciboPedidoModal.tsx`, `ModalDespacharPedido.tsx`, `ModalEscolherOutroEndereco.tsx`, `ModalImprimirEtiqueta.tsx`, `ModalRastreioPedido.tsx`, `ModalTutorialMelhorEnvio.tsx`, `ModalTutorialUberDirect.tsx`, `ModalVerNoMapaLoja.tsx`, `ModalBloqueioERemanejamentoAgenda.tsx`, `ModalAgendaColaborador.tsx`, `ModalLembretesPendentesAgenda.tsx`, `ModalResolverEquipeGerencia.tsx`, `ModalMiniCurriculoProfissional.tsx`, `ModalAtivarAssinaturaManual.tsx`, `ModalAdicionarLoja.tsx`, `ModalConectarMercadoLivre.tsx`, `ModalPublicarMassaMl.tsx`, `ModalVincularAnuncioMl.tsx`, `ModalConectarShopee.tsx`, `ModalPublicarMassaShopee.tsx`, `ModalVincularAnuncioShopee.tsx`, `ModalCameraCapturaMobile.tsx`, `ModalPorQueUsarModulo.tsx`, `ModalAlertaFeedback.tsx`, `DesktopAppPrompt.tsx`, `ReloadPrompt.tsx`.
- **Componentes estruturais, banners, badges, wrappers e subcomponentes de UI:**
  - `App.tsx`, `AppLayout.tsx`, `MobileHeader.tsx`, `MobileMenuDrawer.tsx`, `BannerAssinaturaTop.tsx`, `BannerDataOperacao.tsx`, `TelaBloqueioAssinatura.tsx`, `BadgeStatusCaixaTopo.tsx`, `ErrorBoundary.tsx`, `CockpitGaugeF1.tsx`, `CockpitMetricDrawer.tsx`, `ModalDesdobramentoMetricaLojas.tsx`, `DrawerComercialAreaHubi.tsx`, `CardCarteiraWhatsapp.tsx`, `ConstrutorKitCombo.tsx`, `ConstrutorEtapasEquipeServico.tsx`, `SeletorFotoVariacao.tsx`, `SeletorCategoriasHibrido.tsx`, `MoneyInput.tsx`, `InputQuantidadeCarrinho.tsx`, `DescricaoFormatadaProduto.tsx`, `SpinnerPesquisandoIA.tsx`, `OrderReceiptFinancialSummary.tsx`, `ShippingFulfillmentSelector.tsx`, `BarraProgressoPublicacaoMassaMl.tsx`, `BarraProgressoPublicacaoMassaShopee.tsx`, `CadastroPdv.tsx`.

---

## Os Peixinhos (Execução Atômica em Etapas)

Cada peixinho deve ser executado isoladamente, seguido de verificação obrigatória (`npx tsc --noEmit` e `npm run build` sem erros) antes de avançar para o próximo.

### Peixinho 1 — Alinhamento Visual em `ConfiguracoesLoja.tsx` (Desktop + Mobile) e Sub-tela `tipos-venda`
- **Arquivos envolvidos:**
  - `src/components/ConfiguracoesLoja.tsx`
- **O que muda:**
  - Padronizar a classe visual do botão **"Salvar Alterações"** no header `sticky top-0` (desktop) e em `MobileHeader` `acoesDireita` (mobile) para `bg-emerald-300 hover:bg-emerald-400 text-black border border-emerald-400` quando habilitado (`isDirty && !salvando`), e cinza neutro quando desabilitado.
  - Remover o botão duplicado **"Salvar Alterações"** no rodapé da sub-tela `recibo` (manter apenas o do topo sticky).
  - Na sub-tela `tipos-venda`, adicionar snapshot inicial/atual dos booleans (`tipoVendaVarejo`, `tipoVendaAtacado`, `tipoVendaDistribuidor`), calcular `isDirtyTiposVenda`, renomear o botão para **"Salvar Alterações"** e desabilitá-lo quando `!isDirtyTiposVenda || salvandoTiposVenda || nenhumSelecionado`.
  - **Risco de efeito colateral:** garantir que `handleSalvarTiposVenda` atualize o snapshot após sucesso para voltar o botão a cinza, sem interferir no `isDirty` das demais sub-telas.
- **Critério de validação:**
  - Abrir `geral`, `dados-loja`, `pagamentos`, `recibo`, `pedidos-vendas`, `status-pedidos` e `tipos-venda`: botão no topo direito inicia desabilitado em cinza, habilita em `emerald-300` ao alterar qualquer campo/toggle e volta a desabilitado após salvar; `recibo` sem botão duplicado no rodapé; tema claro e escuro conferidos; `npx tsc --noEmit` e `npm run build` OK.

### Peixinho 2 — `ConfiguracoesWhatsAppIA.tsx` + integração `isDirty` com `ConfiguracoesLoja.tsx`
- **Arquivos envolvidos:**
  - `src/components/configuracoes/ConfiguracoesWhatsAppIA.tsx`
  - `src/components/ConfiguracoesLoja.tsx`
- **O que muda:**
  - Criar snapshot inicial/atual em `ConfiguracoesWhatsAppIA.tsx` cobrindo `whatsappIaReceptivaAtiva`, `metaPhoneNumberId`, `metaWabaId` e `metaAccessToken`.
  - Expor callback `onDirtyChange?: (dirty: boolean) => void` para o componente pai `ConfiguracoesLoja.tsx`.
  - Em `ConfiguracoesLoja.tsx`, desabilitar o botão do topo (`sticky` desktop e `MobileHeader` mobile) na sub-tela `whatsapp-ia` quando `!whatsappIaDirty || salvandoWhatsAppIA`, renomear para **"Salvar Alterações"** e padronizar em `emerald-300 / black` vs cinza neutro.
  - Atualizar snapshot ao concluir `handleSalvarConexaoMeta`.
  - **Risco de efeito colateral:** não interferir na lógica de `sincronizarSwitchComCredenciaisMeta`, nem nos toggles de salvamento imediato do `CardCarteiraWhatsapp` ou `PainelGatilhosWhatsapp`.
- **Critério de validação:**
  - Abrir *WhatsApp com IA*: botão inicia desabilitado; alterar qualquer credencial Meta ou switch habilita o botão; após salvar, retorna a desabilitado; testar conexão Meta continua funcionando; `tsc` e `build` OK.

### Peixinho 3 — `ConfiguracoesMetas.tsx` (Página e Modal)
- **Arquivos envolvidos:**
  - `src/components/configuracoes/ConfiguracoesMetas.tsx`
- **O que muda:**
  - Adicionar snapshot inicial/atual com os 7 campos de metas (faturamento, pedidos, lucro líquido, ticket médio, despesas máximas, inadimplência máxima, ruptura máxima de estoque).
  - Mover/espelhar o botão **"Salvar Alterações"** para o header `sticky top-0` à direita (tanto no modo embutido em `ConfiguracoesLoja.tsx` quanto no modo `isModal`), sempre visível: desabilitado em cinza quando `!isDirty`, habilitado em `emerald-300 / black` quando `isDirty`.
  - Garantir que o botão **"Restaurar Padrões"** torne `isDirty = true` (se os valores diferirem do snapshot salvo) e que salvar atualize o snapshot.
  - **Risco de efeito colateral:** respeitar bloqueio de permissão (`!podeEditar`) sem exibir botão ativo para perfis sem permissão.
- **Critério de validação:**
  - Abrir Metas via Configurações e via modal no Dashboard; botão desabilitado ao abrir, habilitado ao editar qualquer valor ou restaurar padrões, desabilitado após salvar; header permanece visível ao rolar; `tsc` e `build` OK.

### Peixinho 4 — `ConfiguracaoCatalogo.tsx` (Desktop)
- **Arquivos envolvidos:**
  - `src/components/ConfiguracaoCatalogo.tsx`
- **O que muda:**
  - No header `sticky top-0` direito (linha ~460), substituir a renderização condicional `{isDirty && ...}` por botão **sempre visível**: desabilitado em cinza neutro quando `!isDirty || salvando`, habilitado em `emerald-300 / black` quando `isDirty && !salvando`.
  - No bloco de edição do slug (*"Salvar Novo Link"*), desabilitar em cinza quando o slug digitado for igual ao `slug_catalogo` atual da loja.
  - **Risco de efeito colateral:** manter intacto `forcarHidratacaoAposSalvarRef` e `hasUnsavedChangesRef`.
- **Critério de validação:**
  - Ao carregar `/catalog-config` desktop, botão aparece cinza/desabilitado; ao alterar cor, modo de exibição ou qualquer opção, habilita em `emerald-300`; após salvar, retorna a desabilitado; `tsc` e `build` OK.

### Peixinho 5 — `ConfiguracaoCatalogoMobile.tsx` (16 Sub-telas Mobile)
- **Arquivos envolvidos:**
  - `src/components/ConfiguracaoCatalogoMobile.tsx`
- **O que muda:**
  - Criar snapshot único (`gerarSnapshotCatalogoMobile`) cobrindo todos os estados editáveis da loja/catálogo mobile, mais `isDirty` e sincronização pós-carregamento e pós-salvamento.
  - Colocar botão **"Salvar Alterações"** no canto superior direito do `headerSubtelaClass` (fixo/sticky no topo de cada sub-tela editável, usando `emerald-300 / black` quando `isDirty` e cinza neutro quando `!isDirty`).
  - Remover ou desativar o `btnSalvarFixoClass` verde-escuro repetido nos rodapés das sub-telas para manter fonte única de ação.
  - **Risco de efeito colateral:** cuidado ao hidratar estados assíncronos da loja para não disparar `isDirty = true` antes da primeira interação do usuário; não afetar modais de compartilhar link ou slug.
- **Critério de validação:**
  - Navegar por sub-telas mobile (ex.: Identidade, Aparência, Regras, Mensagens): botão aparece fixo no topo direito em todas, inicia desabilitado em cinza, habilita ao alterar campo/toggle e volta a desabilitado após salvar; `tsc` e `build` OK.

### Peixinho 6 — `ShippingSettingsScreen.tsx` (Frete e Entregas)
- **Arquivos envolvidos:**
  - `src/components/shipping/ShippingSettingsScreen.tsx`
- **O que muda:**
  - Transformar o cabeçalho (linha ~573) em `sticky top-0 z-20` com fundo opaco/translúcido adequado nos temas claro e escuro.
  - Criar snapshot inicial/atual de todos os campos de configuração de frete (endereço de origem, credenciais Uber Direct, Melhor Envio, frete próprio, retirada, subsídio/regras de frete grátis e toggles).
  - Padronizar botão **"Salvar Alterações"** à direita: desabilitado em cinza quando `!isDirty || salvando`, habilitado em `emerald-300 / black` quando `isDirty && !salvando`; atualizar snapshot após salvar.
  - No modal interno de edição de transportadora, aplicar `isDirty` local (desabilitar *"Salvar Alterações"* quando em modo edição sem mudança).
  - **Risco de efeito colateral:** não alterar cálculos de frete, cotações nem integração de tokens BYOK (e jamais logar credenciais/chaves).
- **Critério de validação:**
  - Abrir `/configuracoes/frete`: ao rolar até o final da página, cabeçalho + botão permanecem fixos no topo; botão inicia cinza, habilita ao editar qualquer campo/toggle e volta a cinza após salvar; `tsc` e `build` OK.

### Peixinho 7 — `ProdutoCadastro.tsx` (Cadastro/Edição de Produtos e Serviços Desktop)
- **Arquivos envolvidos:**
  - `src/components/ProdutoCadastro.tsx`
- **O que muda:**
  - Aproveitar o `snapshotInicial`, `snapshotAtual` e `isDirty` **já existentes** no componente (verificando que fotos, variações, combos, preços, categorias, etapas de equipe e toggles já estão cobertos em `gerarSnapshotProduto`).
  - Tornar o cabeçalho desktop (linha ~4350) `sticky top-0 z-20` com fundo adequado ao tema claro/escuro e posicionar no canto superior direito o botão **"Salvar Alterações"** (edição) / **"Salvar Produto"** ou **"Salvar Serviço"** (criação), vinculado a `disabled={!isDirty || salvando}`, com `emerald-300 / black` quando ativo e cinza neutro quando inativo.
  - Espelhar o mesmo botão compacto em `acoesDireita` do `MobileHeader` (para acessos móveis à rota `/products/edit/:id`).
  - Remover ou manter apenas como ação secundária? Preferencialmente manter **apenas no topo sticky** (ou manter *Cancelar* + *Salvar* no rodapé sincronizado com o mesmo `disabled={!isDirty || salvando}` caso o formulário seja muito longo — decisão padrão: topo sticky como primário e sem botão divergente no rodapé).
  - **Risco de efeito colateral:** atenção ao fluxo de clonagem (`nomeOrigemClone`), retorno de combo (`retornoCombo`) e criação de item novo (em criação, garantir que preencher campos obrigatórios torne `isDirty = true`).
- **Critério de validação:**
  - Abrir edição de um produto, de um serviço e de um combo: botão fixo no topo direito inicia desabilitado em cinza; alterar preço, foto, variação ou componente de combo habilita em `emerald-300`; salvar atualiza snapshot e desabilita novamente; `tsc` e `build` OK.

### Peixinho 8 — `ProdutosMobile.tsx` (Cadastro/Edição Mobile)
- **Arquivos envolvidos:**
  - `src/components/ProdutosMobile.tsx`
- **O que muda:**
  - Aproveitar `snapshotInicialForm`, `snapshotAtualForm` e `temAlteracoesFormulario` **já existentes**.
  - Adicionar botão **"Salvar Alterações"** (edição) / **"Adicionar"** (novo) no `acoesDireita` do `MobileHeader` (linha ~5592) — mantendo compatibilidade visual com o link *"Ver no Mercado Livre"* quando existir.
  - Vincular `disabled={!temAlteracoesFormulario || salvandoProduto}` com estilo `emerald-300 / black` quando ativo e cinza neutro quando desabilitado.
  - Alinhar ou remover o botão duplicado do rodapé (linha ~7957) para não haver dois estados divergentes.
  - **Risco de efeito colateral:** respeitar permissão `permissions.podeCadastrarAlterarProdutos` e não interferir na restauração de rascunho local nem no modal de câmera.
- **Critério de validação:**
  - No viewport mobile, abrir produto existente: botão no topo direito inicia cinza; editar qualquer campo/foto/variação habilita em `emerald-300`; salvar volta a cinza; `tsc` e `build` OK.

### Peixinho 9 — `CadastrosAuxiliares.tsx` e `ModalGerenciarCategorias.tsx`
- **Arquivos envolvidos:**
  - `src/components/CadastrosAuxiliares.tsx`
  - `src/components/ModalGerenciarCategorias.tsx`
- **O que muda:**
  - Em `CadastrosAuxiliares.tsx`:
    - Na seção `precificacao`, posicionar **"Salvar Alterações"** em cabeçalho sticky interno à direita usando o `isDirtyPrecificacao` existente, desabilitado em cinza quando `!isDirtyPrecificacao || salvando` e `emerald-300 / black` quando ativo.
    - Nos modais de edição existentes (`categorias`, `unidades`, `fornecedores`, `pagamentos`), conectar os `isDirty*` já existentes ao botão no topo sticky direito do modal (`disabled={!isDirty || salvando}`).
    - Criar `isDirty` simples por comparação ao item editado nos 3 modais que ainda não possuem (`formas_envio`, `apps_corrida`, `transportadoras`).
  - Em `ModalGerenciarCategorias.tsx`:
    - Adicionar `isDirty` comparando estado inicial (nome, imagem, subcategorias/grupos/pai) vs atual e posicionar botão **"Salvar Alterações"** no header sticky direito.
  - **Risco de efeito colateral:** manter funcionando os handlers de confirmação de saída (`fecharModalCategoria`, etc.) e os fallbacks de criação em lote.
- **Critério de validação:**
  - Testar cada aba de `/auxiliares` (precificação, categorias, unidades, fornecedores, pagamentos, formas de envio, apps de corrida, transportadoras) e o modal de categorias: botão no topo direito inicia cinza, habilita com alteração e volta a cinza ao salvar; `tsc` e `build` OK.

### Peixinho 10 — `CuponsGestao.tsx` e `ModalConfigurarRecibo.tsx`
- **Arquivos envolvidos:**
  - `src/components/CuponsGestao.tsx`
  - `src/components/ModalConfigurarRecibo.tsx`
- **O que muda:**
  - Em `CuponsGestao.tsx`: nas telas de criação/edição de cupom (frete grátis, desconto percentual e desconto fixo), mover o botão **"Salvar Alterações"** (edição) / **"Salvar Cupom"** (criação) para o topo `sticky top-0` à direita, adicionar snapshot/`isDirty` e aplicar padrão `emerald-300 / black` vs cinza neutro.
  - Em `ModalConfigurarRecibo.tsx`: adicionar snapshot/`isDirty` e posicionar **"Salvar Alterações"** no cabeçalho sticky do modal.
  - **Risco de efeito colateral:** não quebrar regras de validação de código único/datas/valores mínimos dos cupons.
- **Critério de validação:**
  - Abrir cupom existente e modal de recibo: botão no topo direito inicia cinza, habilita ao editar qualquer campo, salva e volta a cinza; `tsc` e `build` OK.

### Peixinho 11 — Modais e Drawers de Edição (Clientes, Usuários, Área Rubi e Marketplaces)
- **Arquivos envolvidos:**
  - `src/components/ModalNovoCliente.tsx`
  - `src/components/ClientePerfilMobile.tsx`
  - `src/components/ModalUsuarioDrawer.tsx`
  - `src/components/mercadolivre/CardConexaoMercadoLivre.tsx`
  - `src/components/shopee/CardConexaoShopee.tsx`
  - `src/components/configuracoes/CardParametrosHubiAdmin.tsx`
  - `src/components/areaHubi/ModalEditarLojaSuperAdmin.tsx`
  - `src/components/areaHubi/ModalConfigurarMetasHubi.tsx`
- **O que muda:**
  - Nos 3 primeiros (`ModalNovoCliente`, `ClientePerfilMobile`, `ModalUsuarioDrawer`), **reaproveitar os snapshots/`isDirty` já prontos**, colocando o botão **"Salvar Alterações"** no header sticky superior direito, desabilitando em cinza quando `!isDirty` e usando `emerald-300 / black` quando `isDirty`.
  - Nos 5 últimos (Marketplaces, Parâmetros Globais SuperAdmin e modais Área Rubi), adicionar snapshot/`isDirty` e posicionar **"Salvar Alterações"** no topo sticky direito do card/modal com o mesmo padrão visual.
  - **Risco de efeito colateral:** no `ModalUsuarioDrawer`, manter validação de upload de foto (`uploadingFoto`) e `autoComplete="off"`; no `CardParametrosHubiAdmin`, preservar trava `origemAtual !== 'banco'` e botão de atalho *"Área Rubi"*.
- **Critério de validação:**
  - Abrir cada modal/drawer/card em modo edição: botão fixo no topo direito inicia cinza, habilita ao alterar campo/foto/toggle, volta a cinza ao salvar; `tsc` e `build` OK.

### Peixinho 12 — Modais de Edição de Agenda, Apresentação e Endereço *(Opcional / Fechamento)*
- **Arquivos envolvidos:**
  - `src/components/agendamento/ModalExpedienteProfissional.tsx`
  - `src/components/agendamento/ModalServicosProfissional.tsx`
  - `src/components/agendamento/ModalGerenciarAgendaCombo.tsx`
  - `src/components/configuracoes/PainelApresentacaoCatalogo.tsx`
  - `src/components/shipping/ModalAtualizarEnderecoCliente.tsx`
  - `src/components/catalogo/ModalMeusDadosCliente.tsx` *(apenas se desejar aplicar também ao modal do consumidor final)*
- **O que muda:**
  - Adicionar snapshot/`isDirty` onde ausente e posicionar **"Salvar Alterações"** no header sticky direito em padrão `emerald-300 / black` vs cinza neutro.
  - No `ModalGerenciarAgendaCombo.tsx`, respeitar o snapshot base já existente de etapas (`etapasBase`) ao definir `disabled`.
  - No `PainelApresentacaoCatalogo.tsx`, manter salvamento por especialidade/categoria com `isDirty` individual por item (desabilitando em cinza quando o card não foi editado).
  - **Risco de efeito colateral:** garantir que `ModalMeusDadosCliente.tsx` (se incluído) não interfira no fluxo de checkout do Catálogo Público.
- **Critério de validação:**
  - Abrir expediente, serviços do profissional, agenda de combo, apresentação do catálogo e atualização de endereço: botões iniciam desabilitados em cinza, habilitam ao alterar dados e retornam a desabilitado após salvar; `npx tsc --noEmit` e `npm run build` OK.

---

### Ordem Recomendada e Regra de Ouro na Execução
1. Executar estritamente **um peixinho por vez**, em commits isolados e reversíveis.
2. Em **todo** peixinho: rodar `npx tsc --noEmit` e `npm run build` antes de prosseguir.
3. Jamais alterar componentes marcados em **(c) Não se aplica** (especialmente PDV e checkout do catálogo).
4. Não criar colunas `JSONB`, nem alterar RLS ou regras de banco durante esta padronização de UI/estado.
5. Ao concluir o Peixinho 12, fazer checagem visual rápida em **tema claro** e **tema escuro** (desktop e mobile) validando contraste do botão habilitado (`emerald-300` + texto preto) e desabilitado (cinza neutro).
