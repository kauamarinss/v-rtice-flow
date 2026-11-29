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

## Project rules
- Data access goes only through `IVerticeApiClient` (`src/types/verticeApi.ts`); `getApiClient()` returns `MockVerticeApiClient` (localStorage) while mock mode is on — keeps the UI swappable for the future FastAPI backend.
- Design tokens live in `src/styles/tokens.css` inside `@layer base`, mapped to Tailwind in `src/styles.css` `@theme inline` — unlayered globals would override utilities.
- Glass classes (`vt-glass-*`) only on nav/header/toolbar/popovers; data surfaces use `OpaqueSurface` — per the project's visual constitution.
- Never hand-write `-webkit-backdrop-filter` next to the standard property — the production CSS build drops the standard one.

---

# Constituição Visual, Arquitetural e de Contratos — Vértice (Design System v2.1.1)

Você está construindo o frontend web da **Vértice** (`Vértice Flow`), plataforma SaaS B2B corporativa premium para desenhar, simular, governar e operar automações híbridas (etapas determinísticas + agentes de IA). Qualquer violação das diretrizes abaixo invalida a entrega.

## 1. Direção Visual v2.1.1: Apple-Refined Soft Enterprise Minimalism & Selective Liquid Glass
Inspire-se na clareza óptica, fluidez cinética, hierarquia espacial, raios concêntricos e acabamento artesanal do macOS e iPadOS da Apple — adaptados para conforto corporativo em jornadas de 8h+, mantendo identidade 100% própria da Vértice (NÃO copie ícones proprietários do iOS, NÃO use azul `#007AFF` como cor primária, NÃO use SF Pro/SF Symbols e NÃO crie modo escuro).

### A. Logotipos Institucionais e Uso Controlado do Laranja (~65% branco, ~20% neutros claros, ~10% grafite, ~5% laranja)
- Use exclusivamente os SVGs institucionais em `/brand/vertice-horizontal-fundo-claro.svg` (sidebar expandida `240px`) e `/brand/vertice-simbolo-fundo-claro.svg` (sidebar recolhida `68px`), compostos pelos dois vértices concêntricos e ponto `#C65A2D`, sem distorção, sem reconstrução em HTML e sem slogans.
- O ícone quadrado laranja (`vertice-icone-plano.png`) é estritamente restrito a redes sociais e PROIBIDO na interface web. Jamais tinja ícones ou componentes indiscriminadamente de laranja.
- `#B84A1A` (`--vt-color-orange-deep`, hover `#9D3E14`, active `#873511`): CTA primário com texto branco (`5,21:1` AA) e sutil luz interna superior, indicador ativo e anel de foco duplo suave (`2px #B84A1A` + halo `4px rgba(184,74,26,0.22)`). Máximo 1 CTA primário dominante por seção.
- `#C65A2D` (`--vt-color-orange`): ponto do logo e série primária de gráficos (nunca texto pequeno sobre branco).
- `#F9EDE5` (`--vt-color-orange-mist`): seleção ativa e preenchimento suave de área em gráficos.
- Tinta principal `#222321`, texto secundário AA `#62645F`, contorno essencial de controles `#858780`.

### B. Separação Estrita de Materiais: Dados Opacos vs. Liquid Glass Seletivo
1. **Superfícies Operacionais 100% OPACAS (`.vt-surface-opaque` — `#FFFFFF` sobre canvas `#F5F5F3`):**
   - Tabelas (`DataTable`), formulários, documentos, prévias de aprovação em lote, cards de KPI (`MetricCard`), gráficos (`ChartCard`), painel do Assistente e nós do grafo (`GraphNode`) DEVEM permanecer 100% opacos com borda sutil `1px solid rgba(34,35,33,0.07)` e sombra difusa `--vt-shadow-xs`. Jamais aplique vidro fosco atrás de tabelas, números financeiros ou formulários.
2. **Camadas Flutuantes em *Liquid Glass* Seletivo (`.vt-glass-nav`, `.vt-glass-toolbar`, `.vt-glass-popover`):**
   - Vidro fosco (`rgba(252,252,251,0.76)` a `rgba(255,255,255,0.86)` + `backdrop-filter: blur(20px–24px) saturate(180%)` + borda externa `rgba(34,35,33,0.08)` + brilho especular interno superior `inset 0 1px 0 rgba(255,255,255,0.88)`) é **ESTRITAMENTE RESTRITO** a: Sidebar flutuante, Header sticky (`60px`), Dock flutuante de ferramentas do canvas, menus dropdown, `CommandPalette (⌘K)`, popovers e scrims leves de modal (`blur(6px)`).
   - Máximo de 2 camadas `backdrop-filter` simultâneas; zero blur em listas longas ou nós do grafo.
   - Suporte obrigatório a `@media (prefers-reduced-transparency: reduce)` e ao toggle `"Reduzir transparência"` (`.vt-reduce-transparency`) convertendo todo `.vt-glass-*` em `#FFFFFF`/`#FCFCFB` sólido.

### C. Tipografia, Geometria Concêntrica, Evolução Sistemática e Estados Semânticos
- **Evolução por primitivos:** centralize ajustes em `src/styles/tokens.css`, `tailwind.config.ts` e `src/components/vt/*` (`OpaqueSurface`, `GlassChrome`, `VtButton`, `SegmentedControl`, `StatusBadge`), evitando overrides isolados por tela.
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

## 2. Regras de Contratos FastAPI, Precisão e Honestidade de Simulação (`UI-HONESTY-01`)
- **Rotas fixas:** mantenha exclusivamente as 6 rotas aprovadas (`/inbox`, `/flows`, `/flows/:id`, `/runs`, `/runs/:id`, `/settings`). Rótulos oficiais da navegação: `/inbox` = **Central de operações**, `/flows` = **Automações**, `/runs` = **Execuções**, `/settings` = **Configurações**.
- **Camada de serviço única:** toda leitura e mutação deve passar pela interface tipada `IVerticeApiClient` (`VITE_USE_MOCK_API=true` por padrão), com persistência no `MockVerticeApiClient` em `localStorage` sob a chave `vertice_mock_store_v2_1_1` para que mutações reflitam em todas as telas e sobrevivam a reload (`F5`).
- **Aritmética exata e tipagem estrita:** **PROIBIDO `float`** para cálculos monetários ou quantidades fiscais (use centavos inteiros ou strings decimais exatas). Elimine `any` explícito ou implícito.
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
- **Honestidade Estrita (`UI-HONESTY-01`):** enquanto `isMockMode === true`, NUNCA apresente segurança, governança, criptografia ou execução externa como homologadas pelo servidor. Rotule explicitamente como `"Modo Protótipo (Mocks Locais)"`, `"Pré-checagem estrutural simulada no cliente"` e `"Simulação visual de interface"`.

## 3. Regras de Sincronização Local ↔ GitHub ↔ Lovable
- **Proibido backend paralelo:** não ative Lovable Cloud, Supabase, chaves reais de LLM nem mova regras de negócio/mocks para `src/server.ts`.
- **Arquivos estruturais protegidos:** não altere `vite.config.ts`, `src/server.ts` nem `.lovable/project.json`. Mantenha `bun` como gerenciador de pacotes para preservar compatibilidade com `bun.lock`.
- **Licenças e validação:** use apenas dependências sob licenças permissivas (`MIT`, `Apache-2.0` pura, `BSD`, `ISC`). Ao concluir cada etapa, rode `bun run test` e `bun run build` e corrija qualquer erro antes do commit.