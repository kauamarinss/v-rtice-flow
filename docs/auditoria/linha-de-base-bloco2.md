# Linha de Base pós-Bloco 1 — Bloco 2 (`PROMPT-LV-36` / `B11`)

- **Data:** 2026-12-09
- **Branch:** `main`
- **Commit base (`git rev-parse --short HEAD`):** `a674bc6` (`LV-35: conclui resiliencia de erros, toasts, hooks e a11y e congela frontend`)
- **Pré-requisito de histórico (Bloco 1):** todos os 13 commits confirmados em `git log --oneline -40`:
  - `50cef8c` `A19: normaliza fins de linha para LF e aplica Prettier em src/`
  - `6b74205` `A22: corrige vulnerabilidades de devDependencies`
  - `0312e02` `LV-27: cria fabrica queryKeys e politica de staleTime`
  - `8dd8d19` `LV-28: aplica SessionState discriminado e permissoes fail-closed`
  - `1c6ab78` `LV-29: remove fallback de tenant, limpa cache em logout/401 e isola credenciais demo`
  - `ea5f1aa` `LV-30: move reset de senha, convite e perfil/notificacoes para a API`
  - `66979de` `LV-31: adiciona callback OAuth e remove campos demo do contrato`
  - `0204835` `LV-32: move filtros/contagens para a API e suporta from/to/tz no overview`
  - `ddbe3ec` `LV-33: move contagens de navegacao e busca global para a camada de dados`
  - `0acb9a5` `LV-34: adiciona validacao Zod em runtime e fidelidade 401/403 no mock`
  - `0fc04f0` `LV-26A: implementa contrato DELETE, DEPENDENCY_CONFLICT e ConfirmDeleteModal`
  - `3c18326` `LV-26B: integra ConfirmDeleteModal de exclusao governada nas 7 telas`
  - `a674bc6` `LV-35: conclui resiliencia de erros, toasts, hooks e a11y e congela frontend`
- **Provedor de cobertura instalado:** `@vitest/coverage-v8@4.1.12` (mesma versão do `vitest@4.1.12`).

---

## Medições

### Resumo geral

| Verificação | Comando | Resultado | Detalhes |
| --- | --- | --- | --- |
| Lint | `bun run lint` | **PASS** (0 erros) | 0 erros, 44 avisos (17 arquivos) |
| TypeScript | `bunx tsc --noEmit` | **PASS** (0 erros) | 0 erros |
| Testes | `bun run test` (`--maxWorkers=2`) | **PASS** (0 falhas) | 41 arquivos, 375 testes, 0 falhas (ver observação de concorrência abaixo) |
| Cobertura | `bunx vitest run --maxWorkers=2 --coverage --coverage.reporter=text-summary --coverage.reporter=json-summary` | **PASS** | Statements `77.64%`, Branches `67.41%`, Functions `75.07%`, Lines `79.42%` |
| Build (Mock / padrão) | `bun run build` | **PASS** | Client `9.45s` (2789 módulos) + SSR `4.46s` (212 módulos) |
| Build (HTTP) | `$env:VITE_USE_MOCK_API="false"; bun run build; Remove-Item Env:VITE_USE_MOCK_API` | **PASS** | Client `9.27s` (2789 módulos) + SSR `4.57s` (212 módulos) |
| Auditoria de pacotes | `bun audit` | **PASS** | 0 vulnerabilidades (0 críticas, 0 altas, 0 moderadas, 0 baixas — 527 pacotes) |

> **Observação sobre paralelismo do Vitest no ambiente atual (Windows):** sob paralelismo padrão irrestrito, a contenção de I/O no cold-start de `import("./mockVerticeApiClient")` elevou o tempo de `import` para ~180s e gerou timeouts intermitentes de 1000ms em `findByTestId` em 1–2 arquivos diferentes por rodada (`governed-deletion-lv26b.test.tsx`, `contract-v2-lv19.test.tsx`, `resilience-and-a11y-lv35.test.tsx`, `runs-routes.test.tsx`). Executando com `--maxWorkers=2` (tanto em `bun run test -- --maxWorkers=2` quanto na rodada com `--coverage`), **todos os 41 arquivos e 375 testes passaram com 0 falhas** de forma determinística.

---

### 1. ESLint (`bun run lint`) — 0 erros, 44 avisos

#### Agrupado por regra

| Regra | Erros | Avisos | Arquivos |
| --- | ---: | ---: | ---: |
| `react-refresh/only-export-components` | 0 | 37 | 14 |
| `react-hooks/exhaustive-deps` | 0 | 7 | 3 |
| **Total** | **0** | **44** | **17** |

#### Agrupado por arquivo

| Arquivo | Erros | Avisos | Regra(s) e linhas |
| --- | ---: | ---: | --- |
| `src/components/ui/badge.tsx` | 0 | 1 | `react-refresh/only-export-components` (L32:17) |
| `src/components/ui/button.tsx` | 0 | 1 | `react-refresh/only-export-components` (L49:18) |
| `src/components/ui/form.tsx` | 0 | 1 | `react-refresh/only-export-components` (L163:3) |
| `src/components/ui/navigation-menu.tsx` | 0 | 1 | `react-refresh/only-export-components` (L111:3) |
| `src/components/ui/sidebar.tsx` | 0 | 1 | `react-refresh/only-export-components` (L743:3) |
| `src/components/ui/toggle.tsx` | 0 | 1 | `react-refresh/only-export-components` (L42:18) |
| `src/components/vt/CommandPalette.tsx` | 0 | 4 | `react-hooks/exhaustive-deps` (L148:9, L185:9, L197:9, L235:9) |
| `src/components/vt/NotificationCenterPopover.tsx` | 0 | 2 | `react-hooks/exhaustive-deps` (L59:9 ref L80, L59:9 ref L84) |
| `src/components/vt/ProviderLogo.tsx` | 0 | 4 | `react-refresh/only-export-components` (L54:14, L113:14, L214:17, L218:17) |
| `src/components/vt/StatusBadge.tsx` | 0 | 12 | `react-refresh/only-export-components` (L58:14, L65:14, L76:14, L82:14, L88:14, L98:14, L104:14, L111:14, L118:14, L125:14, L131:14, L137:14) |
| `src/components/vt/VtDateRangePicker.tsx` | 0 | 7 | `react-refresh/only-export-components` (L34:17, L51:17, L57:17, L65:17, L103:17, L113:17, L132:17) |
| `src/components/vt/agents/AgentToolsBinding.tsx` | 0 | 1 | `react-hooks/exhaustive-deps` (L167:6) |
| `src/components/vt/editor/NodeCatalogDrawer.tsx` | 0 | 1 | `react-refresh/only-export-components` (L34:17) |
| `src/components/vt/preferences.tsx` | 0 | 2 | `react-refresh/only-export-components` (L105:17, L109:17) |
| `src/components/vt/session.tsx` | 0 | 3 | `react-refresh/only-export-components` (L233:17, L239:17, L247:17) |
| `src/components/vt/templates/TemplatePreviewModal.tsx` | 0 | 1 | `react-refresh/only-export-components` (L54:17) |
| `src/components/vt/variables/VariableSecretModal.tsx` | 0 | 1 | `react-refresh/only-export-components` (L14:17) |

---

### 2. TypeScript (`bunx tsc --noEmit`)

- **Total de erros:** `0`

---

### 3. Testes (`bun run test`)

- **Arquivos de teste:** `41` (`41 passed`)
- **Testes:** `375` (`375 passed`, `0 failed`)
- **Duração (`--maxWorkers=2`):** `139.06s`

---

### 4. Cobertura v8 (`vitest run --coverage`)

#### Totais globais (`coverage/coverage-summary.json`)

| Métrica | Cobertos / Total | Percentual |
| --- | ---: | ---: |
| Statements | 10601 / 13654 | **77.64%** |
| Branches | 8502 / 12612 | **67.41%** |
| Functions | 2924 / 3895 | **75.07%** |
| Lines | 9797 / 12335 | **79.42%** |

#### Cobertura dos arquivos acompanhados

| Arquivo | Lines | Statements | Branches | Functions |
| --- | ---: | ---: | ---: | ---: |
| `src/services/httpVerticeApiClient.ts` | **95.77%** (317/331) | 92.47% (332/359) | 81.08% (210/259) | 98.57% (138/140) |
| `src/lib/apiErrorHandler.ts` | **80.18%** (85/106) | 74.78% (86/115) | 59.45% (88/148) | 88.88% (16/18) |
| `src/routes/flows.$id.tsx` | **71.25%** (300/421) | 68.23% (320/469) | 62.14% (243/391) | 57.63% (83/144) |
| `src/components/vt/editor/NodeInspectorPanel.tsx` | **54.92%** (106/193) | 48.73% (116/238) | 51.54% (183/355) | 28.80% (36/125) |
| `src/routes/agents.$id.tsx` | **58.80%** (157/267) | 56.61% (167/295) | 52.65% (129/245) | 43.00% (43/100) |

---

### 5. Builds (`mock` e `HTTP`) e Top 10 maiores `.js` do build HTTP

- **`bun run build` (padrão / `VITE_USE_MOCK_API` não definido):** **SUCESSO** (client `9.45s`, SSR `4.46s`).
- **`$env:VITE_USE_MOCK_API="false"; bun run build; Remove-Item Env:VITE_USE_MOCK_API`:** **SUCESSO** (client `9.27s`, SSR `4.57s`).
  - Observação: `mockVerticeApiClient-RZudvUgs.js` (380.02 KiB) continua sendo emitido como chunk lazy no bundle HTTP em função do `import("./mockVerticeApiClient")` em `src/services/apiClient.ts` (não é baixado em runtime quando `isMockMode === false`, mas ainda é gerado no build).

#### 10 maiores `.js` em `.output/public/assets` (build HTTP, em KiB = `Length / 1KB`)

| # | Arquivo | Tamanho (KB / KiB) |
| ---: | --- | ---: |
| 1 | `index-Cl-gby1j.js` | 1169.14 |
| 2 | `ApiErrorState-BLV5_A8B.js` | 388.25 |
| 3 | `mockVerticeApiClient-RZudvUgs.js` | 380.02 |
| 4 | `flows._id-BEf4xjRp.js` | 213.39 |
| 5 | `runs._id-C3PiY_XH.js` | 65.88 |
| 6 | `agents._id-HUEDne5w.js` | 57.73 |
| 7 | `integrations._slug-B3ADPpgs.js` | 55.53 |
| 8 | `integrations._slug-GbXyWm8y.js` | 46.93 |
| 9 | `react-resizable-panels-CXmF_HSl.js` | 33.29 |
| 10 | `runs._id-BioHqQ-e.js` | 26.66 |

---

### 6. Auditoria de Segurança (`bun audit`)

- **Pacotes verificados:** `527`
- **Críticas:** `0`
- **Altas:** `0`
- **Moderadas:** `0`
- **Baixas:** `0`
- **Saída:** `No vulnerabilities found (checked 527 packages)`

---

## Inventário

### 1. Total de linhas dos arquivos grandes

| Arquivo | Total de linhas |
| --- | ---: |
| `src/routes/flows.$id.tsx` | **1868** |
| `src/components/vt/editor/NodeInspectorPanel.tsx` | **1694** |
| `src/routes/agents.$id.tsx` | **1613** |

---

### 2. Arquivos em `src/routes` e `src/components` que importam `@radix-ui/react-dialog`

**Total:** **28 arquivos** (25 em `src/routes` + `src/components/vt`, incluindo `ConfirmDeleteModal.tsx` criado na `LV-26A`, e 3 em `src/components/ui`, sendo `command.tsx` importação apenas de tipo `DialogProps`):

1. `src/components/ui/command.tsx:4` (`import { type DialogProps } from "@radix-ui/react-dialog";`)
2. `src/components/ui/dialog.tsx:4` (`import * as DialogPrimitive from "@radix-ui/react-dialog";`)
3. `src/components/ui/sheet.tsx:4` (`import * as SheetPrimitive from "@radix-ui/react-dialog";`)
4. `src/components/vt/CeoAccessModal.tsx:1`
5. `src/components/vt/CommandPalette.tsx:1`
6. `src/components/vt/ConfirmDeleteModal.tsx:1`
7. `src/components/vt/UnsavedChangesDialog.tsx:1`
8. `src/components/vt/admin/AdminOrganizationsTable.tsx:1`
9. `src/components/vt/admin/CreateOrganizationModal.tsx:1`
10. `src/components/vt/admin/EditOrgLimitsModal.tsx:1`
11. `src/components/vt/agents/CreateAgentModal.tsx:1`
12. `src/components/vt/ai/AddProviderModal.tsx:1`
13. `src/components/vt/ai/ProviderConfigDrawer.tsx:1`
14. `src/components/vt/billing/CapacityRevisionModal.tsx:1`
15. `src/components/vt/editor/NodeCatalogDrawer.tsx:1`
16. `src/components/vt/editor/StageTransitionModal.tsx:1`
17. `src/components/vt/editor/WorkflowVersionHistoryModal.tsx:1`
18. `src/components/vt/flows/CreateWorkflowModal.tsx:1`
19. `src/components/vt/integrations/ConnectAccountModal.tsx:1`
20. `src/components/vt/integrations/mcp/ConnectMcpModal.tsx:1`
21. `src/components/vt/ops/BatchApprovalDrawer.tsx:1`
22. `src/components/vt/ops/QuarantineDrawer.tsx:1`
23. `src/components/vt/ops/ReconciliationModal.tsx:1`
24. `src/components/vt/team/InviteMemberModal.tsx:1`
25. `src/components/vt/team/MemberActivityDrawer.tsx:1`
26. `src/components/vt/templates/TemplatePreviewModal.tsx:1`
27. `src/components/vt/variables/VariableSecretModal.tsx:1`
28. `src/routes/dev.tsx:1`

---

### 3. Arquivos em `src/components/ui/` não importados fora de `src/components/ui/`

- **Total de arquivos em `src/components/ui/`:** `46`
- **Importados fora de `src/components/ui/` (2):** `src/components/ui/sonner.tsx` (`src/routes/__root.tsx`) e `src/components/ui/switch.tsx` (10 arquivos em `src/components/vt/**` e `src/routes/**`).
- **Não importados por nenhum arquivo fora de `src/components/ui/` (44):**
  1. `src/components/ui/accordion.tsx`
  2. `src/components/ui/alert-dialog.tsx`
  3. `src/components/ui/alert.tsx`
  4. `src/components/ui/aspect-ratio.tsx`
  5. `src/components/ui/avatar.tsx`
  6. `src/components/ui/badge.tsx`
  7. `src/components/ui/breadcrumb.tsx`
  8. `src/components/ui/button.tsx`
  9. `src/components/ui/calendar.tsx`
  10. `src/components/ui/card.tsx`
  11. `src/components/ui/carousel.tsx`
  12. `src/components/ui/chart.tsx`
  13. `src/components/ui/checkbox.tsx`
  14. `src/components/ui/collapsible.tsx`
  15. `src/components/ui/command.tsx`
  16. `src/components/ui/context-menu.tsx`
  17. `src/components/ui/dialog.tsx`
  18. `src/components/ui/drawer.tsx`
  19. `src/components/ui/dropdown-menu.tsx`
  20. `src/components/ui/form.tsx`
  21. `src/components/ui/hover-card.tsx`
  22. `src/components/ui/input-otp.tsx`
  23. `src/components/ui/input.tsx`
  24. `src/components/ui/label.tsx`
  25. `src/components/ui/menubar.tsx`
  26. `src/components/ui/navigation-menu.tsx`
  27. `src/components/ui/pagination.tsx`
  28. `src/components/ui/popover.tsx`
  29. `src/components/ui/progress.tsx`
  30. `src/components/ui/radio-group.tsx`
  31. `src/components/ui/resizable.tsx`
  32. `src/components/ui/scroll-area.tsx`
  33. `src/components/ui/select.tsx`
  34. `src/components/ui/separator.tsx`
  35. `src/components/ui/sheet.tsx`
  36. `src/components/ui/sidebar.tsx`
  37. `src/components/ui/skeleton.tsx`
  38. `src/components/ui/slider.tsx`
  39. `src/components/ui/table.tsx`
  40. `src/components/ui/tabs.tsx`
  41. `src/components/ui/textarea.tsx`
  42. `src/components/ui/toggle-group.tsx`
  43. `src/components/ui/toggle.tsx`
  44. `src/components/ui/tooltip.tsx`

---

### 4. Rotas em `src/routes/` (exceto `__root.tsx`) — identificador `component:` e status de exportação

| Arquivo | Linha `component:` | Identificador | Linha da definição | Exportado no mesmo arquivo? |
| --- | ---: | --- | ---: | --- |
| `src/routes/admin.tsx` | L54 | `SuperAdminPage` | L61 | Sim |
| `src/routes/agents.$id.tsx` | L94 | `AgentStudioRoute` | L97 | Não |
| `src/routes/agents.index.tsx` | L69 | `AgentsPage` | L115 | Sim |
| `src/routes/ai-providers.tsx` | L72 | `AiProvidersPage` | L75 | Sim |
| `src/routes/billing.tsx` | L61 | `BillingPage` | L181 | Sim |
| `src/routes/dev.tsx` | L50 | `DevToolsPage` | L232 | Sim |
| `src/routes/flows.$id.tsx` | L112 | `FlowEditorRoute` | L115 | Não |
| `src/routes/flows.index.tsx` | L73 | `FlowsPage` | L82 | Sim |
| `src/routes/inbox.tsx` | L67 | `OperationsPage` | L131 | Sim |
| `src/routes/index.tsx` | — | *(sem `component:`; apenas `beforeLoad` redirect para `/inbox`, L3–7)* | — | N/A |
| `src/routes/integrations.$slug.tsx` | L87 | `IntegrationDetailRoute` | L90 | Não |
| `src/routes/integrations.index.tsx` | L73 | `IntegrationsPage` | L113 | Sim |
| `src/routes/integrations.oauth.callback.tsx` | L44 | `IntegrationsOAuthCallbackPage` | L60 | Sim |
| `src/routes/invite.$token.tsx` | L53 | `InviteRouteComponent` | L56 | Não |
| `src/routes/login.tsx` | L48 | `LoginPage` | L62 | Sim |
| `src/routes/reset-password.tsx` | L47 | `ResetPasswordPage` | L52 | Sim |
| `src/routes/runs.$id.tsx` | L68 | `RunDetailRoute` | L71 | Não |
| `src/routes/runs.index.tsx` | L80 | `RunsPage` | L86 | Sim |
| `src/routes/settings.tsx` | L34 | `SettingsPage` | L76 | Sim |
| `src/routes/team.tsx` | L41 | `TeamPage` | L48 | Sim |
| `src/routes/templates.tsx` | L64 | `TemplatesPage` | L78 | Sim |
| `src/routes/variables.tsx` | L61 | `VariablesPage` | L71 | Sim |

---

### 5. Arquivos de teste cujo nome contém `-lv` seguido de número

**Total:** **11 arquivos**

1. `src/components/vt/consistency-lv24.test.tsx`
2. `src/components/vt/editor/shell-and-dev-mode-lv17.test.tsx`
3. `src/components/vt/foundation-lv16.test.tsx`
4. `src/components/vt/governed-deletion-lv26b.test.tsx`
5. `src/components/vt/integrations/contract-v2-lv19.test.tsx`
6. `src/components/vt/integrations/mcp-and-mobile-lv22.test.tsx`
7. `src/components/vt/integrations/oauth-callback-lv31.test.tsx`
8. `src/components/vt/polish-lv23.test.tsx`
9. `src/components/vt/rbac-hitl-lv18.test.tsx`
10. `src/components/vt/resilience-and-a11y-lv35.test.tsx`
11. `src/components/vt/subheader-polish-lv25.test.tsx`

---

### 6. Mapa de linhas atuais dos pontos citados no Bloco 2

| Arquivo | Símbolo / Ponto | Linhas atuais |
| --- | --- | --- |
| `src/start.ts` | Array `requestMiddleware` em `startInstance` | L33–35 (`requestMiddleware` em L34) |
| `src/routes/__root.tsx` | Links do Google Fonts (`preconnect` + `stylesheet`) | L183–188 |
| `src/styles/tokens.css` | Tokens `--vt-font-brand`, `--vt-font-ui`, `--vt-font-mono` | L87–89 |
| `src/services/httpVerticeApiClient.ts` | `KNOWN_ERROR_CODES` | L160–174 |
| `src/services/httpVerticeApiClient.ts` | `mapStatusToErrorCode` | L208–219 |
| `src/services/httpVerticeApiClient.ts` | `normalizeHttpErrorResponse` | L315–384 |
| `src/services/httpVerticeApiClient.ts` | `request` | L451–591 |
| `src/services/httpVerticeApiClient.ts` | 8 chamadas com `idempotencyKey` | `startRun` (L857), `reconcileRun` (L866), `reconcileExternalOp` (L882), `decideApproval` (L907), `resolveQuarantine` (L941), `createMcpConnection` (L1132), `approveMcpToolChange` (L1152), `createOrganization` (L1606) |
| `src/services/httpVerticeApiClient.ts` | Paths `/admin/*` | `listMcpDomainRules` (L1175), `upsertMcpDomainRule` (L1183, L1189), `deleteMcpDomainRule` (L1197), `getPlatformOverview` (L1591), `getPlatformAdminDetails` (L1598), `createOrganization` (L1605), `updateOrganizationAdmin` (L1617), `deleteOrganization` (L1625), `updateGlobalConnectorAvailability` (L1636), `listGlobalSupportTickets` (L1644), `resolveSupportTicket` (L1654) |
| `src/services/httpVerticeApiClient.ts` | Path `/organizations/{orgId}/entitlements` | `updateOrganizationEntitlements` (L1575–1584; path em L1581) |
| `src/lib/apiErrorHandler.ts` | `isUnauthorizedError` | L61–63 |
| `src/lib/apiErrorHandler.ts` | `isRevisionConflictError` | L73–79 |
| `src/lib/apiErrorHandler.ts` | `defaultQueryRetry` | L322–331 |
| `src/services/mock/integrations.ts` | Duplicidade de variável (`upsertVariableOp`, `VALIDATION_FAILED` 422) | L1587–1600 (throw em L1595–1599) |
| `src/services/mock/integrations.ts` | Vínculo com conexões via `secret_ref` (`deleteVariableOp`, `INVALID_STATE` 409) | L1677–1692 (throw em L1680–1691) |
| `src/services/mock/team.ts` | Duplicidade de departamento no update (`upsertDepartmentOp`, `VALIDATION_FAILED` 422) | L487–498 (throw em L493–497) |
| `src/services/mock/team.ts` | Duplicidade de departamento no create (`upsertDepartmentOp`, `VALIDATION_FAILED` 422) | L507–513 (throw em L508–512) |
| `src/services/mock/team.ts` | Vínculo de departamento com automações (`deleteDepartmentOp`, `INVALID_STATE` 409) | L544–556 (throw em L551–555) |
| `src/services/mock/team.ts` | Duplicidade de função RBAC (`upsertRoleOp`, `VALIDATION_FAILED` 422) | L698–704 (throw em L699–703) |
| `src/services/mock/team.ts` | Duplicidade de colaborador/convite (`inviteMemberOp`, `VALIDATION_FAILED` 422) | L770–779 (throw em L774–778) |
| `src/services/mock/team.ts` | Vínculo/restrição ao remover membro (`removeTeamMemberOp`, `DEPENDENCY_CONFLICT` 409) | L931–938 (throw em L935–937) |
| `src/types/domains/tenant.ts` | `SessionUser` | L97–109 |
| `src/types/domains/tenant.ts` | `AuthenticatedSession` | L120–129 |
| `src/types/domains/tenant.ts` | `OrgSecuritySettings` | L265–273 |
| `src/types/domains/ai.ts` | `SaveAiFallbackPolicyRequest` | L110–115 |

---

### 7. Método de `IPrototypeTools` criado na `LV-30` para simulação de MFA

- **Nome exato do método:** `setSimulatedMfaEnrolled(enrolled: boolean): Promise<UserProfile>`
- **Localizações:**
  - Interface `IPrototypeTools`: `src/types/verticeApi.ts:1176`
  - Encaminhamento lazy no cliente: `src/services/apiClient.ts:257`
  - Implementação no mock client: `src/services/mockVerticeApiClient.ts:1250` → `src/services/mock/tenants.ts:599` (`setSimulatedMfaEnrolledOp`)
  - Uso na interface com o texto `"Simulação local: não ativa MFA real"`: `src/components/vt/settings/ProfileSettingsSection.tsx:65` (chamada da mutação) e `src/components/vt/settings/ProfileSettingsSection.tsx:246` (rótulo exibido ao usuário)
