<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Regras de execução das etapas (Antigravity)
- Ambiente: Windows, PowerShell, Bun.
- Nunca edite `vite.config.ts`, `src/server.ts` nem `.lovable/project.json`.
- Rotas e componentes nunca importam `src/services/mock/*`.
- O contrato só muda quando a etapa autoriza. Nesse caso, atualize juntos: `src/types`, `src/services/schemas` (`.exactOptional()` para `campo?: T`), `contractRoutes.ts`, `endpointAccess.ts`, `HttpVerticeApiClient`, `MockVerticeApiClient`, o encaminhador em `apiClient.ts` e `docs/20-CONTRATO-ENDPOINTS-FASTAPI.md`. Depois rode `bun run openapi:generate` e `bun run contract:fixtures`.
- Regras de negócio novas: funções puras em `src/domain` com `@migrate-to-backend`, com vetores em `docs/contract-fixtures` quando a etapa pedir. Mock mínimo para funções novas: caminho feliz e erros principais.
- Depois da INT-04, regra de negócio nova nasce só no backend. O frontend só a duplica quando o editor precisa de resposta imediata (validação enquanto o usuário edita), e sempre com vetores compartilhados em `docs/contract-fixtures`.
- Proibido: `any`, `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, apagar ou enfraquecer teste, alterar `.md` não citado na etapa. Sem Playwright nem E2E (só na INT-02).
- Etapa que cria rota: `bun run build` antes do typecheck.
- Resolva no código. Pare só para decisão de produto, arquivo protegido ou mudança de contrato não autorizada.
- Fechamento: `bun run check` verde (com timeout de teste no Windows: `bun run test:coverage -- --maxWorkers=2`, depois `build` e `check:bundle`). Commit com a mensagem indicada, `git push origin main`, nunca reescrever histórico (o repositório é sincronizado com o Lovable). Relatório final curto: o que mudou, decisões, resultado da verificação.

## Project rules
- Este arquivo (`AGENTS.md`) é a **única fonte de instruções de engenharia** do repositório para o fluxo de desenvolvimento no **Antigravity**.
- Data access goes **strictly** through `IVerticeApiClient` (`src/types/verticeApi.ts`) for production FastAPI contracts, and `IPrototypeTools` (`getPrototypeTools()` in `src/services/apiClient.ts`) exclusively for local prototype/demo utilities (`switchDemoRole`, `unlockCeoTestMode`, `exportPrototypeSnapshot`, `resetPrototypeStore`, `setMockFailureMode`). `getApiClient()` lazy-loads `MockVerticeApiClient` via dynamic `import()` while mock mode is on — keeps the initial bundle lean and the UI swappable for the future FastAPI backend.
- **PROIBIDO importar `src/services/mock/*` ou `src/services/mockVerticeApiClient` em `src/routes/*` ou `src/components/*`.** Constantes compartilhadas de domínio (IDs padrão, departamentos por segmento, chaves de storage, rótulos de papéis/planos) vivem exclusivamente em `src/lib/*`.
- **Camada `src/domain/` (`@migrate-to-backend`):** regras de negócio puras ficam isoladas em `src/domain/` com a anotação `@migrate-to-backend` e testes unitários dedicados, prontas para reimplementação no backend FastAPI com os mesmos casos de teste. Módulos atuais: `agentStudio.ts`, `deployGuard.ts`, `endpointAccess.ts`, `errorCatalog.ts`, `governance.ts` (com `governanceFixtures.ts`), `idempotency.ts`, `mfa.ts`, `nodeInspector.ts`, `password.ts`, `permissions.ts` (com `permissionsFixtures.ts`), `runs.ts`, `session.ts`, `sso.ts`, `workflowEditor.ts` e `workflows.ts`.
- **Mock mínimo para funções novas:** ao implementar novas operações no mock local, cubra apenas o caminho feliz e os erros principais definidos no contrato (sem inflar lógica paralela que será portada ao backend FastAPI).
- **Fábrica de Query Keys (`src/services/queryKeys.ts`):** toda chave do TanStack Query deve vir exclusivamente de `queryKeys` (escopadas por `orgId` quando multi-tenant) respeitando a política central de `STALE_TIMES` (`DEFAULT`, `CATALOG`, `OPERATIONAL`, `SESSION`).
- **Validação em runtime (`src/services/schemas/`):** respostas da API são validadas com Zod em `src/services/schemas/` (no `HttpVerticeApiClient` e no mock). Por conta de `exactOptionalPropertyTypes: true`, propriedades opcionais `campo?: T` devem usar **`.exactOptional()`** (nunca `.optional()`).
- **Mudança de contrato exige aviso e regeneração de artefatos:** qualquer alteração em endpoints, payloads, headers ou códigos de erro exige aviso prévio explícito e atualização sincronizada das camadas (`src/types/`, `src/services/schemas/`, `src/services/contractRoutes.ts`, `src/domain/endpointAccess.ts`, `MockVerticeApiClient`, `HttpVerticeApiClient`, o encaminhador em `src/services/apiClient.ts` e `docs/20-CONTRATO-ENDPOINTS-FASTAPI.md`), seguida obrigatoriamente de `bun run openapi:generate` e `bun run contract:fixtures`.
- **Arquivos protegidos (PROIBIDO editar):** `vite.config.ts`, `src/server.ts` e `.lovable/project.json`.
- Design tokens live in `src/styles/tokens.css` inside `@layer base`, mapped to Tailwind in `src/styles.css` `@theme inline` — unlayered globals would override utilities.
- Glass classes (`vt-glass-*`) only on nav/header/toolbar/popovers; data surfaces use `OpaqueSurface` — per the project's visual constitution.
- Never hand-write `-webkit-backdrop-filter` next to the standard property — the production CSS build drops the standard one.

---

# Constituição Visual, Arquitetural e de Contratos — Vértice (Design System v2.1.1)

Você está construindo o frontend web da **Vértice** (`Vértice Flow`), plataforma SaaS B2B corporativa premium para desenhar, simular, governar e operar automações híbridas (etapas determinísticas + agentes de IA). Qualquer violação das diretrizes abaixo invalida a entrega.

## 1. Direção Visual v2.1.1: Apple-Refined Soft Enterprise Minimalism & Selective Liquid Glass
Inspire-se na clareza óptica, fluidez cinética, hierarquia espacial, raios concêntricos e acabamento artesanal do macOS e iPadOS da Apple — adaptados para conforto corporativo em jornadas de 8h+, mantendo identidade 100% própria da Vértice (NÃO copie ícones proprietários do iOS, NÃO use azul `#007AFF` como cor primária, NÃO use SF Pro/SF Symbols e NÃO crie modo escuro).

### A. Logotipos Institucionais e Uso Controlado do Laranja (~65% branco, ~20% neutros claros, ~10% grafite, ~5% laranja)
- Use exclusivamente os SVGs institucionais em `/brand/vertice-horizontal-fundo-claro.svg` (sidebar expandida `256px` e telas de autenticação) e `/brand/vertice-simbolo-fundo-claro.svg` (sidebar recolhida `68px`), compostos pelos dois vértices concêntricos e ponto `#C65A2D`, sem distorção, sem reconstrução em HTML e sem slogans.
- O ícone quadrado laranja (`app-icon.svg` / `vertice-icone-plano.png`) é estritamente restrito a redes sociais/app store e PROIBIDO na interface web. Jamais tinja ícones ou componentes indiscriminadamente de laranja.
- `#B84A1A` (`--vt-color-orange-deep`, hover `#9D3E14`, active `#873511`): CTA primário com texto branco (`5,21:1` AA) e sutil luz interna superior, indicador ativo e anel de foco duplo suave (`2px #B84A1A` + halo `4px rgba(184,74,26,0.22)`). Máximo 1 CTA primário dominante por seção.
- `#C65A2D` (`--vt-color-orange`): ponto do logo e série primária de gráficos (nunca texto pequeno sobre branco).
- `#F9EDE5` (`--vt-color-orange-mist`): seleção ativa e preenchimento suave de área em gráficos.
- Tinta principal `#222321`, texto secundário AA `#62645F`, contorno essencial de controles `#858780`.

### B. Separação Estrita de Materiais: Dados Opacos vs. Liquid Glass Seletivo
1. **Superfícies Operacionais 100% OPACAS (`.vt-surface-opaque` — `#FFFFFF` sobre canvas `#F5F5F3`):**
   - Tabelas (`DataTable`), formulários, documentos, prévias de aprovação em lote, cards de KPI (`MetricCard`), gráficos (`ChartCard`), painel do Assistente, drawers/modais e nós do grafo (`GraphNode`) DEVEM permanecer 100% opacos com borda sutil `1px solid rgba(34,35,33,0.07)` e sombra difusa `--vt-shadow-xs`. Jamais aplique vidro fosco atrás de tabelas, números financeiros ou formulários.
2. **Camadas Flutuantes em *Liquid Glass* Seletivo (`.vt-glass-nav`, `.vt-glass-toolbar`, `.vt-glass-popover`):**
   - Vidro fosco (`rgba(252,252,251,0.76)` a `rgba(255,255,255,0.86)` + `backdrop-filter: blur(20px–24px) saturate(180%)` + borda externa `rgba(34,35,33,0.08)` + brilho especular interno superior `inset 0 1px 0 rgba(255,255,255,0.88)`) é **ESTRITAMENTE RESTRITO** a: Sidebar flutuante, Header sticky (`60px`), Dock flutuante de ferramentas do canvas, menus dropdown, `CommandPalette (⌘K)`, popovers e scrims leves de modal (`blur(6px)`).
   - Máximo de 2 camadas `backdrop-filter` simultâneas; zero blur em listas longas ou nós do grafo.
   - Suporte obrigatório a `@media (prefers-reduced-transparency: reduce)` e ao toggle `"Reduzir transparência"` (`.vt-reduce-transparency`) convertendo todo `.vt-glass-*` em `#FFFFFF`/`#FCFCFB` sólido.

### C. Tipografia, Geometria Concêntrica, Evolução Sistemática e Estados Semânticos
- **Evolução por primitivos:** centralize ajustes em `src/styles/tokens.css`, `src/styles.css` e `src/components/vt/*` (`OpaqueSurface`, `GlassPopover`, `VtButton`, `SegmentedControl`, `StatusBadge`, `ProviderLogo`), evitando overrides isolados por tela.
- **Fontes:** `Manrope` (`600–700`, tracking `-0.022em` em `H1`), `Inter` (`400–600`, `font-variant-numeric: tabular-nums` / `.vt-num` obrigatório em KPIs, moedas e tabelas em `pt-BR`) e `JetBrains Mono` (IDs, chaves NFe, SHA-256, JSON).
- **Raios concêntricos:** Shell `26px`, Gráficos/Modais `24px`, Cards/Tabelas/Assistente `22px` (filhos internos `14px`), Toolbars/Popovers `16px` (`padding 4px` + botões `12px`), Botões/Inputs (`40px`) e `GraphNode` (`208×76px`) `12px`, `SegmentedControl` `12px` com `padding 3px` e thumb branco deslizante de `9px`.
- **Cinética e acessibilidade:** curva fluida `cubic-bezier(0.22, 1, 0.36, 1)`, feedback tátil `active:scale-[0.985]`, respeito a `@media (prefers-reduced-motion: reduce)` e foco de teclado visível em todos os controles (inclusive `SegmentedControl`).
- **Estados semânticos (sempre Ícone Lucide + Rótulo em português + Cor):**
  - Concluído (`#177245` / `#E8F5EC`)
  - Aguardando aprovação (`#87510D` / `#FFF3DB`)
  - Falhou (`#B42318` / `#FDECEA`)
  - Em execução (`#245A8D` / `#EAF3FA`)
  - Agente de IA (`#6941A5` / `#F3EEFB` — semântico apenas)
  - Requer reconciliação (`#934329` / `#FBECE6`)
  - Rascunho (`#62645F` / `#EFEFEC`)
  - Modo sombra (`#245A8D` / `#EAF3FA` com contorno tracejado)

## 2. Arquitetura Real de Rotas (21 Rotas Navegáveis)
O diretório `src/routes/` possui **23 arquivos `.tsx`**: o layout raiz `__root.tsx`, o redirecionamento `index.tsx` (`/` → `/inbox`) e todas as **21 rotas navegáveis** oficiais da plataforma organizadas por grupo de navegação e escopo de autenticação:

| Grupo | Rota | Rótulo / Função |
| --- | --- | --- |
| **Operação** | `/inbox` | **Central de operações** — KPIs, saúde operacional e fila humana unificada |
| **Operação** | `/flows` | **Automações** — biblioteca híbrida, filtros por departamento e criação assistida |
| **Operação** | `/flows/$id` | **Editor Visual de Fluxo Híbrido** — canvas, catálogo de nós, Data Mapper I/O, POP e simulação |
| **Operação** | `/runs` | **Execuções** — histórico consolidado, filtros e pendências operacionais |
| **Operação** | `/runs/$id` | **Detalhe da Execução** — linha do tempo por etapa, inspetor de payload e exportação auditável |
| **Construção & Ecossistema** | `/agents` | **Agentes de IA** — diretório de especialistas e coordenadores multi-agente |
| **Construção & Ecossistema** | `/agents/$id` | **Estúdio do Agente** — instruções, modelo BYOK, ferramentas, memória, versões e Playground |
| **Construção & Ecossistema** | `/templates` | **Templates** — hub multi-segmento com prévia de conectores e instalação em 1 clique |
| **Construção & Ecossistema** | `/integrations` | **Integrações** — catálogo extensível de conectores e contas conectadas |
| **Construção & Ecossistema** | `/integrations/$slug` | **Detalhe da Integração** — contas multi-tenant, capacidades e uso derivado dos grafos/agentes |
| **Construção & Ecossistema** | `/integrations/oauth/callback` | **Callback OAuth 2.0** — validação de `code`/`state` e ativação segura de conexão corporativa |
| **Organização & Governança** | `/ai-providers` | **Provedores de IA** — central BYOK, chaves mascaradas, fallback e orçamento unificado |
| **Organização & Governança** | `/variables` | **Variáveis e segredos** — cofre por ambiente (`all`, `production`, `shadow`, `draft`) |
| **Organização & Governança** | `/team` | **Equipe e permissões** — colaboradores, departamentos dinâmicos, equipes, RBAC e SoD |
| **Organização & Governança** | `/billing` | **Consumo e plano** — cotas do ciclo, ROI simulado e comparação comercial |
| **Organização & Governança** | `/settings` | **Configurações** — acessibilidade visual, MFA/SSO, Freeze Windows e preferências |
| **Plataforma Vértice** | `/admin` | **Painel Executivo Vértice** — exclusivo do Fundador & CEO (Kauã Marins) |
| **Plataforma Vértice** | `/dev` | **Ferramentas de protótipo** — backup/restauração do mock, injeção de falhas e prontidão FastAPI (exclusivo do Fundador & CEO) |
| **Acesso Público** | `/login` | **Entrar** — autenticação corporativa e portal de acesso de teste CEO |
| **Acesso Público** | `/reset-password` | **Redefinir senha** — etapas 1 (solicitação) e 2 (nova senha com validação de força) |
| **Acesso Público** | `/invite/$token` | **Aceitar convite** — validação de token (`valid`, `invalid`, `expired`, `used`) e onboarding |

## 3. Hierarquia Executiva (Fundador & CEO · Kauã Marins) e Cotas Operacionais & Telemetria (Sem CPQ Interno)
- **Hierarquia oficial da plataforma:**
  - O dono único da plataforma é **Kauã Marins** (`kaua.marins@vertice.ai`), **Fundador & CEO · Vértice** (badge curto: `CEO · Vértice`; valor interno retrocompatível `PlatformRole = "super_admin"`). Jamais exiba os rótulos legados `"Super Admin"` ou `"Console Super Admin"` na interface visível.
  - O acesso ao **Painel Executivo Vértice** (`/admin`, grupo da sidebar **Plataforma Vértice**) é restrito exclusivamente ao Fundador & CEO.
  - **Proibição de personificação e escalonamento para clientes:** usuários de empresas clientes (`org_admin` — Admin da Empresa, `manager` — Gestor, `operator` — Operador) **nunca** podem alternar livremente para contas de outros funcionários nem escalar para CEO em `/admin`.
  - **Modo de avaliação multi-perfil (ambiente de teste):** apenas mediante autenticação com a senha demonstrativa do CEO Kauã Marins (`vertice-ceo`, restrita ao modo protótipo via `IPrototypeTools`) libera-se o switcher de visualização de perfis/empresas para testar a plataforma e retornar ao Painel Executivo em 1 clique.
- **Separação arquitetural — Cotas Operacionais (*Entitlements*) & Telemetria (*Metering*) sem CPQ interno:**
  - **Regras de precificação comercial, cálculo de propostas, valores de projetos/agentes/fluxos/setup e faturamento ficam estritamente FORA da plataforma (em sistema comercial/CPQ externo).** Jamais embuta preço unitário em reais, valor/hora de consultoria, parcelas de setup ou calculadora de proposta nos contratos de domínio (`OrganizationEntitlements`, `CapacityRevisionRequest`, `IVerticeApiClient`).
  - A **Vértice Flow** mantém exclusivamente **cotas operacionais habilitadas** (`OrganizationEntitlements`: limites de execuções mensais, máximo de agentes ativos, máximo de fluxos ativos, módulos habilitados e referência opcional de contrato externo `external_contract_ref`), **telemetria de uso** (*metering* em inteiros exatos) e **controle técnico de IA (BYOK / `monthly_ai_budget_cents` como trava técnica de proteção de gasto de API)**.
  - Revisões de capacidade solicitadas pelos clientes passam por `CapacityRevisionRequest` (`requestCapacityRevision`) e a sincronização de limites habilitados pelo CEO ou webhook comercial futuro ocorre via `updateOrganizationEntitlements`.
  - Planos legados em `src/lib/billing.ts` (`starter`, `growth`, `enterprise`) mantêm compatibilidade estrutural enquanto o consumo de execuções, orçamento técnico de IA, assentos e automações é expresso em inteiros exatos / centavos inteiros.
  - Orçamento e gasto técnico de IA de cada organização possuem **fonte única de verdade** sincronizada entre `/ai-providers`, `/billing` e `/admin`.
  - Teto padrão de alçada financeira unificado em centavos inteiros (`DEFAULT_RBAC_CEILING_CENTS` e `ROLE_DEMO_META`): **Admin da Empresa / CEO** = Ilimitada (`null`), **Gestor** = R$ 250.000,00 (`25_000_000`), **Operador** = R$ 10.000,00 (`1_000_000`).

## 4. Regras de Contratos FastAPI, Precisão e Honestidade de Simulação (`UI-HONESTY-01`)
- **Camada de serviço única:** toda leitura e mutação deve passar exclusivamente pela interface tipada `IVerticeApiClient` (`VITE_USE_MOCK_API=true` por padrão), com carregamento lazy do `MockVerticeApiClient` em `src/services/apiClient.ts` e persistência em `localStorage` sob `MOCK_STORE_KEY` (`vertice_mock_store_v2_2_0`, com migração segura da chave legada `vertice_mock_store_v2_1_1`).
- **Arquitetura de domínio, cache e validação:**
  - `src/domain/`: funções puras de regra de negócio com a anotação `@migrate-to-backend` (`agentStudio.ts`, `deployGuard.ts`, `endpointAccess.ts`, `errorCatalog.ts`, `governance.ts`, `idempotency.ts`, `mfa.ts`, `nodeInspector.ts`, `password.ts`, `permissions.ts`, `runs.ts`, `session.ts`, `sso.ts`, `workflowEditor.ts`, `workflows.ts` e geradores `*Fixtures.ts`), garantindo paridade entre mock atual e backend futuro via vetores compartilhados em `docs/contract-fixtures/`.
  - `src/services/queryKeys.ts`: fábrica central de Query Keys escopadas por `orgId` e constantes `STALE_TIMES` para o TanStack Query.
  - `src/services/schemas/`: validação Zod em runtime para payloads de resposta da API; toda propriedade opcional `campo?: T` deve usar **`.exactOptional()`** (compatível com `exactOptionalPropertyTypes: true`).
  - **Governança de contrato:** qualquer alteração em endpoints, payloads, headers ou códigos de erro exige **aviso prévio**, atualização obrigatória de `docs/20-CONTRATO-ENDPOINTS-FASTAPI.md` junto com `src/types/`, `src/services/schemas/`, `src/services/contractRoutes.ts`, `src/domain/endpointAccess.ts`, `MockVerticeApiClient`, `HttpVerticeApiClient` e `src/services/apiClient.ts`, e regeneração via `bun run openapi:generate` e `bun run contract:fixtures`.
- **Aritmética exata e tipagem estrita:** **PROIBIDO `float`** para cálculos monetários, porcentagens financeiras ou quantidades fiscais (use centavos inteiros, `BigInt` ou strings decimais exatas). **Zero `any`** explícito ou implícito.
- **Proteção de sessão e rascunhos:**
  - Logout (`logout`) persiste `authenticated: false` e o guarda de autenticação redireciona rotas privadas para `/login?redirect=<rota>`.
  - Editores com estado mutável (`/flows/$id`, `/agents/$id`) bloqueiam saída acidental com alterações não salvas (`useBlocker` + `beforeunload`) e desabilitam salvamento quando não há alterações (`!hasUnsavedChanges`).
- **Enums canônicos obrigatórios:**
  - `WorkflowStatus`: `'draft_only' | 'shadow' | 'published' | 'archived'`
  - `RunMode`: `'simulation' | 'shadow' | 'production'`
  - `RunStatus`: `'queued' | 'running' | 'waiting_approval' | 'requires_reconciliation' | 'succeeded' | 'failed' | 'cancelled' | 'expired'`
  - `ApprovalStatus`: `'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled'`
  - `ReconcileAction`: `'verify_remote' | 'mark_already_committed' | 'authorize_single_retry' | 'abort'`
  - `ValidationSource`: `'mock_client_preview' | 'server_compiler'`
- **Controle otimista e domínio:**
  - Controle otimista de rascunho sempre pelo campo **`expected_revision`** (retornando conflito estruturado `409 REVISION_CONFLICT` se divergir).
  - `AUTO-01` (Auditoria 3-Way Match) deve conter sempre as **3 fontes reais** (`parse_nfe`, `fetch_po`, `fetch_receipt`) e as **4 ramificações terminais** (match limpo, liberação aprovada, rejeição/glosa e SLA expirado).
  - `Modo sombra` (`shadow`) bloqueia fisicamente escritas externas; apenas execuções em `production` podem gerar `requires_reconciliation`, e reconciliação nunca pode ter retry cego.
  - O uso de conexões (`usage_workflow_ids` e `listConnectionUsage`) deve derivar dinamicamente dos nós (`connection_id`/`connector_slug`) nos grafos e dos vínculos reais de ferramentas nos agentes da organização ativa.
- **Honestidade Estrita (`UI-HONESTY-01`):** enquanto `isMockMode === true`, NUNCA apresente segurança, governança, criptografia ou execução externa como homologadas pelo servidor. Rotule explicitamente como `"Modo Protótipo (Mocks Locais)"`, `"Pré-checagem estrutural simulada no cliente"` e `"Simulação visual de interface"`.

## 5. Regras de Sincronização Local ↔ GitHub ↔ Lovable
- **Proibido backend paralelo:** não ative Lovable Cloud, Supabase, chaves reais de LLM nem mova regras de negócio/mocks para `src/server.ts`.
- **Arquivos estruturais protegidos:** não altere `vite.config.ts`, `src/server.ts` nem `.lovable/project.json`. Mantenha `bun` como gerenciador de pacotes para preservar compatibilidade com `bun.lock`.
- **Licenças e validação:** use apenas dependências sob licenças permissivas (`MIT`, `Apache-2.0` pura, `BSD`, `ISC`). Ao concluir cada etapa, rode em sequência `bun run lint`, `bunx tsc --noEmit`, `bun run test` e `bun run build` e corrija qualquer erro antes de encerrar.

## 6. Protocolo Obrigatório de Encerramento (Git / GitHub)
Ao finalizar **toda** tarefa ou etapa concluída com sucesso (`bun run lint`, `bunx tsc --noEmit`, `bun run test` e `bun run build` verdes), é **OBRIGATÓRIO** encerrar o relatório de conclusão com a seção **"Comandos Git para subir ao GitHub"** contendo um bloco **PowerShell** pronto para copiar e colar, utilizando a branch real ativa do repositório (verificada via `git branch --show-current`) e uma mensagem seguindo **Conventional Commits** (`feat(...)`, `fix(...)`, `refactor(...)`, `docs(...)`) que resuma objetivamente a entrega:

```powershell
git status --short --branch
git add -A
git commit -m "feat(escopo): resumo objetivo da entrega"
git push origin <branch-real>
```

> Nunca reescreva histórico já publicado (`--force`, `rebase` ou `amend` em commits enviados) para preservar a sincronização com o Lovable.
