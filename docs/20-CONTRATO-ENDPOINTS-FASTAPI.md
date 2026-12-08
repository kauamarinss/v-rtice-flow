# 20 — Contrato Oficial de Endpoints FastAPI (`IVerticeApiClient` v2)

> **Fonte de verdade de integração Frontend ↔ Backend — Vértice Flow (Etapa 20 / `PROMPT-LV-20`)**
> Este documento especifica 100% dos endpoints HTTP esperados pelo adaptador [`HttpVerticeApiClient`](../src/services/httpVerticeApiClient.ts) sobre o contrato TypeScript congelado [`IVerticeApiClient`](../src/types/verticeApi.ts), além do endpoint interno de sincronização de cotas (*entitlements*) com o sistema comercial/CPQ externo.

---

## 1. Visão Geral & Configuração de Ambiente

O frontend seleciona o adaptador em [`src/services/apiClient.ts`](../src/services/apiClient.ts) exclusivamente por variáveis de ambiente Vite:

| Variável | Padrão | Comportamento |
| --- | --- | --- |
| `VITE_USE_MOCK_API` | `true` | `true`: carrega `MockVerticeApiClient` via `import()` dinâmico (lazy). `false`: instancia `HttpVerticeApiClient` sem baixar o chunk de mocks. |
| `VITE_API_BASE_URL` | `http://localhost:8000` (em `.env.example`) | Prefixo base do servidor FastAPI (sem barra final). Se vazio, usa mesma origem (`/api/v1/...`). |

- **Prefixo RESTful oficial:** `/api/v1`
- **Transporte:** `fetch` nativo com `credentials: "include"` (autenticação via cookies `HttpOnly`, `SameSite=Lax`/`Strict` e `Secure` em HTTPS — **nunca** armazena JWT em `localStorage`).
- **CORS obrigatório no FastAPI:** `allow_credentials=True`, lista explícita de origens do frontend e liberação dos headers `Content-Type`, `Accept`, `X-Organization-Id`, `Idempotency-Key`, `If-Match` e exposição de `X-Request-Id`.
- **Timeout padrão do cliente:** `30_000 ms` (configurável via `HttpVerticeApiClientOptions.timeoutMs`), com suporte a `AbortSignal`.
- **Precisão numérica estrita:** valores monetários e tetos financeiros trafegam exclusivamente como **centavos inteiros** (`*_cents: int`), quantidades fiscais/decimais exatas como **strings decimais** (`*_decimal: str`) e taxas/temperaturas em **décimos inteiros** (`*_tenths: int`). **Zero `float`** para valores financeiros ou fiscais.

---

## 2. Headers Padronizados

| Header | Direção | Obrigatório | Regra de Uso |
| --- | --- | --- | --- |
| `Accept` | Request | Sim | Sempre `application/json`. |
| `Content-Type` | Request | Quando há body | Sempre `application/json` em requisições com payload. |
| `Cookie` | Request | Rotas autenticadas | Enviado automaticamente via `credentials: "include"` (`HttpOnly`). |
| `X-Organization-Id` | Request | Rotas multi-tenant | Enviado automaticamente com o `active_organization.id` da sessão ativa (omitido apenas em `/auth/login` e `/auth/invites/*`). O backend **deve** validar pertencimento do usuário (ou sessão de suporte do Fundador & CEO) à organização informada. |
| `Idempotency-Key` | Request | Mutações críticas | UUID v4 enviado obrigatoriamente em `startRun`, `reconcileRun`, `reconcileExternalOp`, `decideApproval` (espelhando `body.idempotency_key`), `resolveQuarantine` e `createOrganization`. |
| `If-Match` | Request | Controle otimista | Enviado no formato `"<expected_revision>"` em conjunto com `body.expected_revision` nas mutações com controle otimista (`patchWorkflowDraft`, `transitionWorkflowStatus`, `restoreWorkflowVersion`, `updateAgent`, `resolveQuarantine`, `decideApproval`, `escalateApproval`, `reconcileExternalOp`). Divergência retorna `409 REVISION_CONFLICT`. |
| `X-Request-Id` | Response | Recomendado (sempre) | ID de correlação propagado em `VerticeApiError.request_id` e exibido no componente `ApiErrorState` para suporte. |

---

## 3. Paginação por Cursor (`PageRequest` / `PaginatedResponse<T>`)

Todos os endpoints paginados aceitam os parâmetros de query abaixo:

| Parâmetro | Tipo | Descrição |
| --- | --- | --- |
| `cursor` | `string` (opcional) | Cursor opaco retornado no campo `next_cursor` da página anterior. |
| `limit` | `int` (opcional) | Quantidade máxima de itens por página (ex.: `20`, `50`, `100`). |
| `search` | `string` (opcional) | Termo de busca textual livre normalizado no servidor. |

**Envelope de resposta obrigatório:**

```json
{
  "items": [],
  "next_cursor": "eyJvZmZzZXQiOjIwfQ==",
  "total": 142
}
```

Endpoints paginados no contrato v2:
- `GET /api/v1/workflows`
- `GET /api/v1/runs` (além de `workflow_id`, `status`, `mode`)
- `GET /api/v1/connections/{id}/usage`
- `GET /api/v1/members`
- `GET /api/v1/notifications`

---

## 4. Normalização de Erros HTTP (`VerticeApiError`)

O backend FastAPI deve retornar erros JSON no envelope canônico abaixo (o `HttpVerticeApiClient` também normaliza automaticamente o formato nativo do Pydantic/FastAPI `detail: [{ loc, msg, type }]` quando presente):

```json
{
  "code": "VALIDATION_ERROR",
  "message": "Alguns campos precisam de correção antes de continuar.",
  "request_id": "req_01J9X4K8M2N7P3Q5",
  "field_errors": [
    {
      "field": "timeout_ms",
      "message": "Deve ser um número inteiro maior que zero.",
      "code": "MIN_VALUE"
    }
  ]
}
```

### Tabela de Códigos HTTP & Comportamento no Interceptador Global (`src/lib/apiErrorHandler.ts`)

| HTTP | `code` canônico | Comportamento no Frontend (`QueryCache` / `MutationCache`) |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | Limpa a sessão autenticada no cache, cancela queries em voo, exibe toast informativo e redireciona para `/login?redirect=<rota_atual>&reason=session_expired`. |
| `403` | `FORBIDDEN` | Exibe toast claro de permissão negada (com `request_id` se presente) sem quebrar a tela atual nem encerrar a sessão. |
| `404` | `NOT_FOUND` | Propagado para o estado de recurso não encontrado da tela chamadora. |
| `408` | `TIMEOUT_ERROR` | Gerado pelo adaptador em timeout/abort; exibível via `<ApiErrorState>` com botão **Tentar novamente**. |
| `409` | `REVISION_CONFLICT` | Preserva propagação para o banner de conflito otimista nos editores (`/flows/$id` e `/agents/$id`) sem toast duplicado. |
| `422` | `VALIDATION_ERROR` / `VALIDATION_FAILED` | Propagado com `field_errors` estruturados; formulários utilizam `extractFieldErrors(error)` para exibir erros por campo e focar automaticamente o primeiro campo inválido. |
| `429` | `RATE_LIMITED` | Propagado com mensagem amigável de limite de taxa. |
| `500` / `502` / `503` | `INTERNAL_ERROR` / `SERVICE_UNAVAILABLE` | Em queries, exibido com `<ApiErrorState>` (botão **Tentar novamente** + `request_id`); em mutações, dispara toast com `request_id` para suporte. |
| `0` (rede) | `NETWORK_ERROR` | Gerado em falha de conectividade (`fetch` rejeitado); tratado igual a `5xx` com `<ApiErrorState>`. |

---

## 5. Mapa Completo de Endpoints (`/api/v1/...`)

Total mapeado: **104 métodos** de `IVerticeApiClient` (distribuídos em 8 domínios, incluindo variantes `POST`/`PUT` de upsert, `POST /connections/test` vs `POST /connections/{id}/test` e governança de Servidores MCP) + **1 endpoint interno** de sincronização de cotas CPQ.

### 5.1 Sessão & Multi-Tenant (9 métodos)

**Contrato da união discriminada `SessionState` (`AuthenticatedSession | AnonymousSession`):**

- **Estado autenticado (`AuthenticatedSession`):** `{ authenticated: true, ceo_session_unlocked?, support_session?, user: SessionUser, active_organization: OrganizationSummary, available_organizations: OrganizationSummary[] }`.
  - `SessionUser` inclui obrigatoriamente `role_id: string` (identificador do papel de sistema ou personalizado atribuído ao usuário na matriz RBAC da organização), além de `platform_role`, `approval_ceiling_cents`, `organization_ids`, `active_organization_id` e `department_ids`.
- **Estado anônimo / encerrado (`AnonymousSession`):** `{ authenticated: false }` (sem `user`, `active_organization` ou `available_organizations`). Deve ser retornado por `POST /api/v1/auth/logout` e por `GET /api/v1/session` quando não houver cookie válido (ou `401 UNAUTHORIZED`, que o cliente normaliza para `{ authenticated: false }`).

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 1 | `getSession()` | `GET /api/v1/session` | Cookie, `X-Organization-Id` (opcional) | Retorna `SessionState` (`AuthenticatedSession` com `user.role_id` e `available_organizations`, ou `AnonymousSession` `{ authenticated: false }`) e sincroniza `X-Organization-Id` no cliente. |
| 2 | `switchOrganization(orgId)` | `POST /api/v1/session/organization` | Cookie, `X-Organization-Id` | Body `{ organization_id }`. Retorna `AuthenticatedSession` (atualizando `user.active_organization_id` e `user.role_id` na organização destino). |
| 3 | `enterCeoSupportMode(orgId, reason)` | `POST /api/v1/session/support-mode` | Cookie, `X-Organization-Id` | Restrito ao Fundador & CEO. Body `{ organization_id, reason }`. Retorna `AuthenticatedSession`. |
| 4 | `exitCeoSupportMode()` | `DELETE /api/v1/session/support-mode` | Cookie, `X-Organization-Id` | Encerra sessão de suporte executivo. Retorna `AuthenticatedSession`. |
| 5 | `login(email, password?)` | `POST /api/v1/auth/login` | — (público) | Body `{ email, password? }`. Emite cookie `HttpOnly` e retorna `AuthenticatedSession` (incluindo `user.role_id`). |
| 6 | `logout()` | `POST /api/v1/auth/logout` | Cookie | Revoga sessão e limpa cookie `HttpOnly`. Retorna `AnonymousSession` (`{ authenticated: false }`). |
| 7 | `resolveInviteToken(token)` | `GET /api/v1/auth/invites/{token}` | — (público) | Retorna `InviteTokenResolution` (`valid \| invalid \| expired \| used`). |
| 8 | `acceptInvite(token, req)` | `POST /api/v1/auth/invites/{token}/accept` | — (público) | Body `AcceptInviteRequest`. Emite cookie e retorna `AuthenticatedSession` (com `user.role_id` do papel atribuído ao convite). |
| 9 | `listOrganizations()` | `GET /api/v1/organizations` | Cookie, `X-Organization-Id` | Retorna `OrganizationSummary[]` visíveis ao ator. |

### 5.2 Automações / Workflows (9 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 10 | `listWorkflows(page?)` | `GET /api/v1/workflows` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<WorkflowSummary>`. |
| 11 | `getWorkflow(id)` | `GET /api/v1/workflows/{id}` | Cookie, `X-Organization-Id` | Retorna `WorkflowDetail`. |
| 12 | `createWorkflow(req)` | `POST /api/v1/workflows` | Cookie, `X-Organization-Id` | Body `CreateWorkflowRequest`. Retorna `WorkflowDetail`. |
| 13 | `duplicateWorkflow(id)` | `POST /api/v1/workflows/{id}/duplicate` | Cookie, `X-Organization-Id` | Clona automação em `draft_only`. Retorna `WorkflowDetail`. |
| 14 | `patchWorkflowDraft(id, req)` | `PATCH /api/v1/workflows/{id}/draft` | Cookie, `X-Organization-Id`, **`If-Match`** | Body `PatchDraftRequest` (`expected_revision`, `ops`). Retorna `WorkflowDetail` ou `409 REVISION_CONFLICT`. |
| 15 | `transitionWorkflowStatus(id, req)` | `POST /api/v1/workflows/{id}/status` | Cookie, `X-Organization-Id`, **`If-Match`** | Body `TransitionWorkflowStatusRequest`. Valida SoD e Freeze Windows. Retorna `WorkflowDetail`. |
| 16 | `validateWorkflow(id, draftGraph?)` | `POST /api/v1/workflows/{id}/validate` | Cookie, `X-Organization-Id` | Body `{ draft_graph? }`. Retorna `ValidationReport` (`validation_source: "server_compiler"`). |
| 17 | `restoreWorkflowVersion(id, revision, expectedRevision)` | `POST /api/v1/workflows/{id}/versions/{revision}/restore` | Cookie, `X-Organization-Id`, **`If-Match`** | Body `{ expected_revision }`. Retorna `WorkflowDetail`. |
| 18 | `testWorkflowNode(workflowId, nodeId, draftGraph)` | `POST /api/v1/workflows/{workflowId}/nodes/{nodeId}/test` | Cookie, `X-Organization-Id` | Body `{ draft_graph }`. Retorna `NodeTestResult`. |

### 5.3 Execuções, Aprovações, Quarentena, Reconciliação & Visão Operacional (14 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 19 | `listRuns(filter?)` | `GET /api/v1/runs` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`, `workflow_id`, `status`, `mode`. Retorna `PaginatedResponse<RunSummary>`. |
| 20 | `getRun(id)` | `GET /api/v1/runs/{id}` | Cookie, `X-Organization-Id` | Retorna `RunDetail`. |
| 21 | `startRun(req)` | `POST /api/v1/runs` | Cookie, `X-Organization-Id`, **`Idempotency-Key`** | Body `StartRunRequest`. `shadow` bloqueia fisicamente escritas externas. Retorna `RunDetail`. |
| 22 | `reconcileRun(id, req)` | `POST /api/v1/runs/{id}/reconcile` | Cookie, `X-Organization-Id`, **`Idempotency-Key`** | Body `ReconcileRequest`. Retorna `RunDetail`. |
| 23 | `getExternalOp(idOrRunId)` | `GET /api/v1/external-ops/{idOrRunId}` | Cookie, `X-Organization-Id` | Retorna `ExternalOp`. |
| 24 | `reconcileExternalOp(idOrRunId, req)` | `POST /api/v1/external-ops/{idOrRunId}/reconcile` | Cookie, `X-Organization-Id`, **`Idempotency-Key`**, `If-Match` (se revisão enviada) | Body `ReconcileExternalOpRequest`. Zero retry cego; apenas em `production`. Retorna `ExternalOp`. |
| 25 | `listApprovals(status?)` | `GET /api/v1/approvals` | Cookie, `X-Organization-Id` | Query `status`. Retorna `Approval[]`. |
| 26 | `getApproval(id)` | `GET /api/v1/approvals/{id}` | Cookie, `X-Organization-Id` | Retorna `Approval`. |
| 27 | `decideApproval(id, req)` | `POST /api/v1/approvals/{id}/decide` | Cookie, `X-Organization-Id`, **`Idempotency-Key`**, `If-Match` (se revisão enviada) | Body `DecideApprovalRequest` (`expected_preview_sha256`, `item_overrides` decimais). Valida teto de alçada e regra +20%. Retorna `Approval`. |
| 28 | `escalateApproval(id, req?)` | `POST /api/v1/approvals/{id}/escalate` | Cookie, `X-Organization-Id`, `If-Match` (se revisão enviada) | Body `EscalateApprovalRequest`. Retorna `Approval`. |
| 29 | `listQuarantines(runId?)` | `GET /api/v1/quarantines` | Cookie, `X-Organization-Id` | Query `run_id`. Retorna `QuarantineRecord[]`. |
| 30 | `getQuarantine(id)` | `GET /api/v1/quarantines/{id}` | Cookie, `X-Organization-Id` | Retorna `QuarantineRecord`. |
| 31 | `resolveQuarantine(id, req)` | `POST /api/v1/quarantines/{id}/resolve` | Cookie, `X-Organization-Id`, **`Idempotency-Key`**, **`If-Match`** | Body `ResolveQuarantineRequest`. Retorna `QuarantineRecord`. |
| 32 | `getOperationsOverview(period)` | `GET /api/v1/operations/overview` | Cookie, `X-Organization-Id` | Query `period` (`today \| 7d \| 30d`). Retorna `OperationsOverview`. |

### 5.4 Central de Integrações v2 & Cofre de Variáveis (16 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 33 | `listConnectors()` | `GET /api/v1/connectors` | Cookie, `X-Organization-Id` | Retorna `ConnectorDefinition[]`. |
| 34 | `getConnector(slug)` | `GET /api/v1/connectors/{slug}` | Cookie, `X-Organization-Id` | Retorna `ConnectorDefinition`. |
| 35 | `listConnections(connectorSlug?)` | `GET /api/v1/connections` | Cookie, `X-Organization-Id` | Query `connector_slug`. Retorna `ConnectorConnection[]` (uso derivado dinamicamente de grafos e agentes). |
| 36 | `createConnection(req)` | `POST /api/v1/connections` | Cookie, `X-Organization-Id` | Body `CreateConnectionRequest`. Retorna `ConnectorConnection` (ou `422` com `field_errors`). |
| 37 | `updateConnection(id, req)` | `PATCH /api/v1/connections/{id}` | Cookie, `X-Organization-Id` | Body `UpdateConnectionRequest`. Retorna `ConnectorConnection`. |
| 38 | `testConnection(reqOrId)` | `POST /api/v1/connections/{id}/test` *(id)* ou `POST /api/v1/connections/test` *(DTO pré-salvamento)* | Cookie, `X-Organization-Id` | Body `{}` ou `TestConnectionRequest`. Retorna `ConnectionTestResult` (`latency_ms` inteiro). |
| 39 | `disconnectConnection(id)` | `POST /api/v1/connections/{id}/disconnect` | Cookie, `X-Organization-Id` | Retorna `ConnectorConnection` (`status: "disabled"`). |
| 40 | `initiateConnectionOAuth(connectionId)` | `POST /api/v1/connections/{id}/oauth/start` | Cookie, `X-Organization-Id` | Inicia fluxo OAuth 2.0 em 2 etapas. Retorna `OAuthInitiationResult` (`authorization_url`, `state`, `expires_at`). |
| 41 | `reauthorizeConnection(connectionId)` | `POST /api/v1/connections/{id}/reauthorize` | Cookie, `X-Organization-Id` | Retorna `ConnectorConnection`. |
| 42 | `listConnectionCapabilities(connectionId)` | `GET /api/v1/connections/{id}/capabilities` | Cookie, `X-Organization-Id` | Retorna `ConnectorCapability[]` (`VerticeSchema` + `CapabilityRiskProfile` + `schema_hash`). |
| 43 | `refreshConnectionCapabilities(connectionId)` | `POST /api/v1/connections/{id}/capabilities/refresh` | Cookie, `X-Organization-Id` | Reintrospecta catálogo/OpenAPI/MCP da conexão. Retorna `ConnectorCapability[]`. |
| 44 | `upsertCustomHttpOperation(connectionId, op)` | `POST /api/v1/connections/{id}/operations` | Cookie, `X-Organization-Id` | Body `UpsertCustomHttpOperationRequest` (`custom-rest-api`). Retorna `ConnectorCapability`. |
| 45 | `listConnectionUsage(connectionId, page?)` | `GET /api/v1/connections/{id}/usage` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<ConnectionUsageLog>`. |
| 46 | `listVariables(env?)` | `GET /api/v1/variables` | Cookie, `X-Organization-Id` | Query `environment` (`all \| draft \| shadow \| production`). Retorna `EnvironmentVariable[]`. |
| 47 | `upsertVariable(req)` | `POST /api/v1/variables` *(novo)* ou `PUT /api/v1/variables/{id}` *(edição)* | Cookie, `X-Organization-Id` | Body `UpsertVariableRequest`. Retorna `EnvironmentVariable` (valor mascarado se `is_secret: true`). |
| 48 | `deleteVariable(id)` | `DELETE /api/v1/variables/{id}` | Cookie, `X-Organization-Id` | Retorna `204 No Content`. |

### 5.5 Provedores de IA (BYOK) & Estúdio de Agentes (15 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 49 | `listAiProviders()` | `GET /api/v1/ai/providers` | Cookie, `X-Organization-Id` | Retorna `AiProviderConfig[]` (chaves sempre mascaradas). |
| 50 | `upsertAiProvider(req)` | `POST /api/v1/ai/providers` *(novo)* ou `PUT /api/v1/ai/providers/{id}` *(edição)* | Cookie, `X-Organization-Id` | Body `UpsertAiProviderRequest`. Retorna `AiProviderConfig`. |
| 51 | `addAiProviderKey(providerId, req)` | `POST /api/v1/ai/providers/{providerId}/keys` | Cookie, `X-Organization-Id` | Body `AddAiProviderKeyRequest`. Cofre criptografado no backend. Retorna `AiProviderConfig`. |
| 52 | `revokeAiProviderKey(providerId, keyId)` | `DELETE /api/v1/ai/providers/{providerId}/keys/{keyId}` | Cookie, `X-Organization-Id` | Revoga chave BYOK. Retorna `AiProviderConfig`. |
| 53 | `validateAiKeyFormat(providerId, keyId)` | `POST /api/v1/ai/providers/{providerId}/keys/{keyId}/validate` | Cookie, `X-Organization-Id` | Retorna `AiKeyFormatValidationResult`. |
| 54 | `setDefaultAiModel(providerId, modelId)` | `PUT /api/v1/ai/providers/{providerId}/default-model` | Cookie, `X-Organization-Id` | Body `{ model_id }`. Retorna `AiProviderConfig`. |
| 55 | `getAiFallbackPolicy()` | `GET /api/v1/ai/fallback-policy` | Cookie, `X-Organization-Id` | Retorna `AiFallbackPolicy`. |
| 56 | `saveAiFallbackPolicy(policy)` | `PUT /api/v1/ai/fallback-policy` | Cookie, `X-Organization-Id` | Body `SaveAiFallbackPolicyRequest`. Retorna `AiFallbackPolicy`. |
| 57 | `listAgents()` | `GET /api/v1/agents` | Cookie, `X-Organization-Id` | Retorna `AgentEntity[]`. |
| 58 | `getAgent(id)` | `GET /api/v1/agents/{id}` | Cookie, `X-Organization-Id` | Retorna `AgentEntity`. |
| 59 | `createAgent(req)` | `POST /api/v1/agents` | Cookie, `X-Organization-Id` | Body `CreateAgentRequest`. Retorna `AgentEntity`. |
| 60 | `updateAgent(id, req)` | `PATCH /api/v1/agents/{id}` | Cookie, `X-Organization-Id`, **`If-Match`** | Body `UpdateAgentRequest` (`expected_revision`). Retorna `AgentEntity` ou `409 REVISION_CONFLICT`. |
| 61 | `duplicateAgent(id)` | `POST /api/v1/agents/{id}/duplicate` | Cookie, `X-Organization-Id` | Retorna `AgentEntity`. |
| 62 | `restoreAgentVersion(id, version)` | `POST /api/v1/agents/{id}/versions/{version}/restore` | Cookie, `X-Organization-Id` | Retorna `AgentEntity`. |
| 63 | `runAgentPlayground(id, prompt)` | `POST /api/v1/agents/{id}/playground` | Cookie, `X-Organization-Id` | Body `{ prompt }`. Retorna `AgentPlaygroundMessage`. |

### 5.6 Equipe, Governança, Templates, Notificações & Cotas/Telemetria (26 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 64 | `listDepartments()` | `GET /api/v1/departments` | Cookie, `X-Organization-Id` | Retorna `DepartmentEntity[]`. |
| 65 | `upsertDepartment(req)` | `POST /api/v1/departments` *(novo)* ou `PUT /api/v1/departments/{id}` *(edição)* | Cookie, `X-Organization-Id` | Body `UpsertDepartmentRequest`. Retorna `DepartmentEntity`. |
| 66 | `deleteDepartment(id)` | `DELETE /api/v1/departments/{id}` | Cookie, `X-Organization-Id` | Retorna `204 No Content`. |
| 67 | `listTeams()` | `GET /api/v1/teams` | Cookie, `X-Organization-Id` | Retorna `TeamEntity[]`. |
| 68 | `upsertTeam(req)` | `POST /api/v1/teams` *(novo)* ou `PUT /api/v1/teams/{id}` *(edição)* | Cookie, `X-Organization-Id` | Body `UpsertTeamRequest`. Retorna `TeamEntity`. |
| 69 | `listRoles()` | `GET /api/v1/roles` | Cookie, `X-Organization-Id` | Retorna `CustomRoleEntity[]`. |
| 70 | `upsertRole(req)` | `POST /api/v1/roles` *(novo)* ou `PUT /api/v1/roles/{id}` *(edição)* | Cookie, `X-Organization-Id` | Body `UpsertRoleRequest`. Retorna `CustomRoleEntity`. |
| 71 | `listMembers(page?)` | `GET /api/v1/members` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<OrganizationMember>`. |
| 72 | `getMemberActivitySummary(memberId)` | `GET /api/v1/members/{memberId}/activity` | Cookie, `X-Organization-Id` | Retorna `MemberActivitySummary`. |
| 73 | `inviteMember(req)` | `POST /api/v1/members/invite` | Cookie, `X-Organization-Id` | Body `InviteMemberRequest`. Retorna `OrganizationMember`. |
| 74 | `updateMember(id, req)` | `PATCH /api/v1/members/{id}` | Cookie, `X-Organization-Id` | Body `UpdateMemberRequest`. Retorna `OrganizationMember`. |
| 75 | `toggleMemberStatus(id)` | `POST /api/v1/members/{id}/toggle-status` | Cookie, `X-Organization-Id` | Alterna entre `active` e `disabled`. Retorna `OrganizationMember`. |
| 76 | `listFreezeWindows()` | `GET /api/v1/governance/freeze-windows` | Cookie, `X-Organization-Id` | Retorna `FreezeWindowEntity[]`. |
| 77 | `upsertFreezeWindow(req)` | `POST /api/v1/governance/freeze-windows` *(novo)* ou `PUT /api/v1/governance/freeze-windows/{id}` *(edição)* | Cookie, `X-Organization-Id` | Body `UpsertFreezeWindowRequest`. Retorna `FreezeWindowEntity`. |
| 78 | `deleteFreezeWindow(id)` | `DELETE /api/v1/governance/freeze-windows/{id}` | Cookie, `X-Organization-Id` | Retorna `204 No Content`. |
| 79 | `getOrgSecuritySettings()` | `GET /api/v1/governance/security-settings` | Cookie, `X-Organization-Id` | Retorna `OrgSecuritySettings`. |
| 80 | `saveOrgSecuritySettings(req)` | `PUT /api/v1/governance/security-settings` | Cookie, `X-Organization-Id` | Body `SaveOrgSecuritySettingsRequest`. Retorna `OrgSecuritySettings`. |
| 81 | `listTemplates(kind?, segment?)` | `GET /api/v1/templates` | Cookie, `X-Organization-Id` | Query `kind`, `segment`. Retorna `TemplateItem[]`. |
| 82 | `installTemplate(templateId)` | `POST /api/v1/templates/{templateId}/install` | Cookie, `X-Organization-Id` | Retorna `InstalledTemplateResult`. |
| 83 | `listNotifications(page?)` | `GET /api/v1/notifications` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<NotificationItem>`. |
| 84 | `markNotificationRead(id)` | `POST /api/v1/notifications/{id}/read` | Cookie, `X-Organization-Id` | Retorna `NotificationItem`. |
| 85 | `markAllNotificationsRead()` | `POST /api/v1/notifications/read-all` | Cookie, `X-Organization-Id` | Retorna `NotificationItem[]`. |
| 86 | `getOrganizationUsage()` | `GET /api/v1/usage` | Cookie, `X-Organization-Id` | Retorna `OrganizationUsageSummary` (telemetria exata + `entitlements`). |
| 87 | `requestCapacityRevision(req)` | `POST /api/v1/capacity-revisions` | Cookie, `X-Organization-Id` | Body `CreateCapacityRevisionRequest`. Retorna `CapacityRevisionRequest`. |
| 88 | `listCapacityRevisionRequests(orgId?)` | `GET /api/v1/capacity-revisions` | Cookie, `X-Organization-Id` | Query `organization_id` (opcional, CEO pode filtrar). Retorna `CapacityRevisionRequest[]`. |
| 89 | `updateOrganizationEntitlements(orgId, req)` | `PUT /api/v1/organizations/{orgId}/entitlements` | Cookie, `X-Organization-Id` | Restrito ao Fundador & CEO na UI. Body `UpdateOrganizationEntitlementsRequest`. Retorna `OrganizationEntitlements`. |

### 5.7 Painel Executivo Vértice — Fundador & CEO (7 métodos)

Todos os endpoints `/api/v1/admin/*` exigem autenticação com papel `super_admin` (**Fundador & CEO · Vértice**); qualquer outro papel deve receber `403 FORBIDDEN`.

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 90 | `getPlatformOverview()` | `GET /api/v1/admin/overview` | Cookie | Retorna `PlatformOverviewMetrics`. |
| 91 | `getPlatformAdminDetails()` | `GET /api/v1/admin/details` | Cookie | Retorna `PlatformAdminDetails`. |
| 92 | `createOrganization(req)` | `POST /api/v1/admin/organizations` | Cookie, **`Idempotency-Key`** | Body `CreateOrganizationRequest`. Provisiona tenant + departamentos padrão + admin inicial. Retorna `OrganizationSummary`. |
| 93 | `updateOrganizationAdmin(orgId, req)` | `PATCH /api/v1/admin/organizations/{orgId}` | Cookie | Body `UpdateOrganizationAdminRequest`. Retorna `OrganizationSummary`. |
| 94 | `updateGlobalConnectorAvailability(slug, availability)` | `PATCH /api/v1/admin/connectors/{slug}/availability` | Cookie | Body `{ availability }`. Retorna `ConnectorDefinition`. |
| 95 | `listGlobalSupportTickets()` | `GET /api/v1/admin/support-tickets` | Cookie | Retorna `SupportTicket[]`. |
| 96 | `resolveSupportTicket(ticketId, nextStatus?)` | `PATCH /api/v1/admin/support-tickets/{ticketId}` | Cookie | Body `{ status? }`. Retorna `SupportTicket`. |

### 5.8 Servidores MCP Governados & Allowlist Global (8 métodos — Etapa 22)

A comunicação real Streamable HTTP / OAuth 2.1 com servidores MCP ocorre exclusivamente no backend FastAPI (nunca no navegador). Todas as políticas de ferramentas aplicam regra *fail-closed* para escrita externa e rastreamento de `schema_hash` / descrição (proteção contra *tool poisoning*).

| # | Método `IVerticeApiClient` | HTTP & Path | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- |
| 97 | `discoverMcpServer(req)` | `POST /api/v1/mcp/discover` | Cookie, `X-Organization-Id` | Body `DiscoverMcpServerRequest`. Valida allowlist/blocklist de domínios e executa `server/discover` + `tools/list`. Retorna `McpServerDiscoveryResult`. |
| 98 | `createMcpConnection(req)` | `POST /api/v1/mcp/connections` | Cookie, `X-Organization-Id`, **`Idempotency-Key`** | Body `CreateMcpConnectionRequest`. Aplica validação *fail-closed* nas políticas por ferramenta. Retorna `ConnectorConnection` (`connector_slug: "mcp-server"`). |
| 99 | `updateMcpToolPolicies(connectionId, req)` | `PUT /api/v1/mcp/connections/{connectionId}/policies` | Cookie, `X-Organization-Id` | Body `UpdateMcpToolPoliciesRequest`. Atualiza `enabled`, confirmação de risco, `permission_mode`, `on_input_required` e `max_calls_per_run`. Retorna `ConnectorConnection`. |
| 100 | `approveMcpToolChange(connectionId, toolKey)` | `POST /api/v1/mcp/connections/{connectionId}/tools/{toolKey}/approve-change` | Cookie, `X-Organization-Id`, **`Idempotency-Key`** | Aprova alteração pendente de descrição ou `input_schema`, atualiza `approved_schema_hash` e remove suspensão. Retorna `ConnectorConnection`. |
| 101 | `checkMcpServerChanges(connectionId, simulateDrift?)` | `POST /api/v1/mcp/connections/{connectionId}/check-changes` | Cookie, `X-Organization-Id` | Reconsulta `tools/list` e compara `schema_hash` / descrição. Diff de descrição suspende para Agentes (`agents_only`); diff de schema suspende para Fluxos e Agentes (`flows_and_agents`). Retorna `ConnectorConnection`. |
| 102 | `listMcpDomainRules()` | `GET /api/v1/admin/mcp-domains` | Cookie | Restrito ao Fundador & CEO (`super_admin`). Retorna `McpDomainAllowlistRule[]`. |
| 103 | `upsertMcpDomainRule(req)` | `POST /api/v1/admin/mcp-domains` *(novo)* ou `PUT /api/v1/admin/mcp-domains/{id}` *(edição)* | Cookie | Restrito ao Fundador & CEO. Body `UpsertMcpDomainRuleRequest` (`allowed \| blocked`). Retorna `McpDomainAllowlistRule`. |
| 104 | `deleteMcpDomainRule(id)` | `DELETE /api/v1/admin/mcp-domains/{id}` | Cookie | Restrito ao Fundador & CEO. Retorna `204 No Content`. |

---

## 6. Endpoint Interno de Sincronização de Cotas (CPQ / Sistema Comercial Externo)

Conforme a arquitetura desacoplada da Vértice Flow (**zero regras de precificação comercial, cálculo de propostas ou faturamento dentro do produto**), o futuro site comercial/CPQ externo sincroniza os limites técnicos contratados para cada empresa cliente através de um endpoint interno dedicado de serviço-para-serviço (M2M):

### `PUT /api/v1/internal/organizations/{id}/entitlements`

- **Finalidade:** aplicar ou atualizar de forma idempotente as cotas operacionais (`OrganizationEntitlements`) habilitadas para a organização `{id}` após fechamento comercial, aditivo contratual ou revisão de capacidade no CPQ externo.
- **Autenticação obrigatória (M2M — nunca exposto ao navegador):**
  - `Authorization: Bearer <VERTICE_INTERNAL_SYNC_TOKEN>` (token rotacionável por segredo de servidor) **ou** mTLS interno;
  - `X-Vertice-Signature: sha256=<hmac_hex>` (HMAC-SHA256 sobre `<timestamp>.<raw_body>`) + `X-Vertice-Timestamp: <unix_epoch_seconds>` (janela anti-replay de ±300 s);
  - `Idempotency-Key: <uuid_ou_event_id_externo>` obrigatório para garantir entrega exatamente-uma-vez em retentativas de webhook.
- **Payload de requisição (`UpdateOrganizationEntitlementsRequest`):**

```json
{
  "contract_label": "Enterprise Sob Medida · Ciclo 2026",
  "external_contract_ref": "CPQ-2026-00418",
  "monthly_run_limit": 250000,
  "max_active_agents": 40,
  "max_active_flows": 120,
  "ai_billing_mode": "byok",
  "monthly_ai_budget_cents": 2500000,
  "enabled_modules": [
    "core_governance",
    "enterprise_security_sso",
    "freeze_windows_sod",
    "on_prem_gateway",
    "mcp_connectors"
  ]
}
```

> **Regra de isolamento:** o payload **jamais** contém preços em reais, valor/hora de consultoria, parcelas de setup ou descontos comerciais. `monthly_ai_budget_cents` representa exclusivamente a **trava técnica de proteção de gasto de API de IA** (em centavos inteiros exatos).

- **Resposta de sucesso (`200 OK` — `OrganizationEntitlements`):**

```json
{
  "contract_label": "Enterprise Sob Medida · Ciclo 2026",
  "external_contract_ref": "CPQ-2026-00418",
  "monthly_run_limit": 250000,
  "max_active_agents": 40,
  "max_active_flows": 120,
  "ai_billing_mode": "byok",
  "monthly_ai_budget_cents": 2500000,
  "enabled_modules": [
    "core_governance",
    "enterprise_security_sso",
    "freeze_windows_sod",
    "on_prem_gateway",
    "mcp_connectors"
  ],
  "updated_at": "2026-12-06T03:00:00Z"
}
```

- **Efeitos colaterais esperados no FastAPI:**
  1. Persiste `OrganizationEntitlements` e sincroniza `monthly_run_limit` e `monthly_ai_budget_cents` na organização (fonte única de verdade entre `/ai-providers`, `/billing` e `/admin`).
  2. Registra entrada de auditoria `org_entitlements_updated` em `AdminAuditLogEntry` contendo `external_contract_ref` e o identificador do emissor interno.
  3. Opcionalmente marca eventuais `CapacityRevisionRequest` abertas correspondentes como `applied`.
- **Códigos de erro:** `401 UNAUTHORIZED` (assinatura/token inválido ou timestamp expirado), `404 NOT_FOUND` (organização inexistente), `422 VALIDATION_ERROR` (limites negativos, módulo desconhecido ou valor não inteiro em `monthly_ai_budget_cents`).

---

## 7. Exclusões Explícitas (`IPrototypeTools`)

Os métodos abaixo pertencem exclusivamente a `IPrototypeTools` ([`src/services/apiClient.ts`](../src/services/apiClient.ts)) para demonstração local com `VITE_USE_MOCK_API=true` e **NÃO existem nem devem ser implementados** no backend FastAPI:

- `switchDemoRole`
- `unlockCeoTestMode`
- `exportPrototypeSnapshot`
- `resetPrototypeStore`
- `requestPlanChangeDemo`
