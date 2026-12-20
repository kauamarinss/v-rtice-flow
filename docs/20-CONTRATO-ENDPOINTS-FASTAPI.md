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
- **CORS obrigatório no FastAPI:** `allow_credentials=True`, lista explícita de origens do frontend, liberação dos headers `Content-Type`, `Accept`, `X-Organization-Id`, `X-CSRF-Token`, `Idempotency-Key`, `If-Match` e exposição dos headers de resposta `X-Request-Id`, `Retry-After` e `Idempotent-Replayed`.
- **Timeout padrão do cliente:** `30_000 ms` (configurável via `HttpVerticeApiClientOptions.timeoutMs`), com suporte a `AbortSignal`.
- **Precisão numérica estrita:** valores monetários e tetos financeiros trafegam exclusivamente como **centavos inteiros** (`*_cents: int`), quantidades fiscais/decimais exatas como **strings decimais** (`DecimalString`, ex.: `"120"`, `"3.5"`, `suggested_qty_decimal`, `approved_qty_decimal`, quantidades em `ThreeWayMatchEvidence` e `StockTurnoverEvidence`) e taxas/temperaturas em **décimos inteiros** (`*_tenths: int`). **Zero `float`** para valores financeiros ou fiscais.
- **Fonte da verdade e artefatos gerados para o backend:** a fonte da verdade executável do contrato são os tipos TypeScript (`src/types/verticeApi.ts` e `src/types/domains/*`), os schemas Zod (`src/services/schemas/*`), a tabela única de rotas (`src/services/contractRoutes.ts`), a matriz de acesso (`src/domain/endpointAccess.ts`) e o catálogo de erros (`src/domain/errorCatalog.ts`). Os artefatos em [`docs/openapi/vertice-v1.openapi.json`](./openapi/vertice-v1.openapi.json) e [`docs/contract-fixtures/`](./contract-fixtures/README.md) são **gerados** a partir dessa fonte via `bun run openapi:generate` e `bun run contract:fixtures`, respectivamente, e **consumidos em modo leitura pelo backend FastAPI**, que nunca os edita manualmente.
- **Vetores compartilhados em `docs/contract-fixtures/`:** diretório de fixtures JSON determinísticas geradas por `bun run contract:fixtures` a partir das regras puras em `src/domain/*` (`@migrate-to-backend`), usadas tanto nos testes do frontend quanto na suíte de conformidade do backend FastAPI para garantir paridade exata sem divergência silenciosa:
  - `docs/contract-fixtures/permissions.json`: chaves de permissão, papéis de plataforma, matrizes padrão, tetos padrão de alçada e casos de resolução de `resolveEffectivePermissions`;
  - `docs/contract-fixtures/governance.json`: casos de resolução de teto de alçada, aprovação (SoD + teto financeiro) e transição de estágio de automações (SoD + janelas de congelamento UTC);
  - `docs/contract-fixtures/errors.json`: catálogo canônico `ApiErrorCode → { status, default_message, scope }` (`"server"` vs `"client_only"`), consumido pelo backend na infraestrutura de erros (BE-03).

---

## 2. Headers Padronizados, Tenant & Proteção CSRF

| Header | Direção | Obrigatório | Regra de Uso |
| --- | --- | --- | --- |
| `Accept` | Request | Sim | Sempre `application/json`. |
| `Content-Type` | Request | Quando há body | Sempre `application/json` em requisições com payload. |
| `Cookie` | Request | Rotas autenticadas | Enviado automaticamente via `credentials: "include"` (cookie de sessão `vt_session` com `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` + cookie `vt_csrf` para proteção CSRF). |
| `X-Organization-Id` | Request | Rotas de tenant | Enviado automaticamente com o `active_organization.id` da sessão ativa nas rotas multi-tenant. Omitido em rotas públicas de autenticação (`/auth/login`, `/auth/mfa/verify`, `/auth/password-reset`, `/auth/password-reset/confirm`, `/auth/invites/*`) e em **todas** as rotas de plataforma (`/admin/*`). O backend **deve** validar pertencimento do usuário (ou sessão de suporte do Fundador & CEO) à organização informada. |
| `X-CSRF-Token` | Request | Métodos de escrita (`POST`, `PUT`, `PATCH`, `DELETE`) | Valor lido do cookie `vt_csrf` via *double-submit cookie* e enviado automaticamente pelo `HttpVerticeApiClient` em todo método de escrita, **inclusive** `POST /api/v1/auth/login`. Obrigatório na lista de headers liberados pelo CORS. |
| `Idempotency-Key` | Request | Mutações críticas | Chave criada uma vez por intenção do usuário (16–128 caracteres em `^[A-Za-z0-9_\-:.]+$`, UUID v4 por padrão) espelhando obrigatoriamente `body.idempotency_key` em `startRun`, `reconcileRun`, `reconcileExternalOp`, `decideApproval`, `resolveQuarantine`, `createMcpConnection`, `approveMcpToolChange` e `createOrganization`. |
| `If-Match` | Request | Controle otimista | Enviado no formato `"<expected_revision>"` em conjunto com `body.expected_revision` nas mutações com controle otimista (`patchWorkflowDraft`, `transitionWorkflowStatus`, `restoreWorkflowVersion`, `updateAgent`, `resolveQuarantine`, `decideApproval`, `escalateApproval`, `reconcileExternalOp`). Divergência retorna `409 REVISION_CONFLICT`. |
| `Idempotent-Replayed` | Response | Em replay idempotente | Valor `true` quando o servidor devolve a resposta originalmente gravada para a mesma `Idempotency-Key` e mesmo payload dentro da janela de 24 h. Obrigatório em `expose_headers` do CORS. |
| `X-Request-Id` | Response | Recomendado (sempre) | ID de correlação propagado em `VerticeApiError.request_id` e exibido no componente `ApiErrorState` para suporte. |
| `Retry-After` | Response | `423`, `429` e `503` | Aceito em segundos inteiros (delta-seconds) ou data HTTP (IMF-fixdate). Normalizado pelo cliente em `VerticeApiError.details.retry_after_seconds` e respeitado no `retryDelay` do TanStack Query (teto de 60 s). |

### Regra de Isolamento de Tenant × Plataforma (`/admin/*`)

> Nas rotas de tenant, a organização vem **exclusivamente** do header `X-Organization-Id`; corpos de requisição não carregam `organization_id`. As rotas `/admin/*` são de plataforma, não recebem o header e recebem a organização-alvo no path.

### Proteção CSRF (*Double-Submit Cookie*) e Topologia de Domínio

- **Cookie `vt_csrf`:** emitido em todo `GET /api/v1/session` (**inclusive** para sessões anônimas antes do login), com atributos **não `HttpOnly`** (para leitura via `document.cookie`), `SameSite=Lax`, `Secure` em HTTPS e `Path=/`.
- **Validação no servidor:** toda requisição `POST`, `PUT`, `PATCH` ou `DELETE` (**inclusive** `POST /api/v1/auth/login`) deve apresentar `X-CSRF-Token` igual ao cookie `vt_csrf`; em divergência ou ausência, o backend retorna `403 CSRF_TOKEN_INVALID`.
- **CORS:** `X-CSRF-Token` deve constar explicitamente em `allow_headers` no FastAPI.
- **Topologia de domínio obrigatória em produção:** o *double-submit cookie* só funciona se o frontend conseguir ler `vt_csrf` via `document.cookie`, o que exige que frontend e API FastAPI compartilhem o **mesmo domínio registrável** — por exemplo, `app.vertice.com` e `api.vertice.com` com o cookie emitido com `Domain=.vertice.com`, ou ambos atrás do mesmo proxy reverso no mesmo host. Com domínios registráveis diferentes, o mecanismo não funciona e o deploy deve ser ajustado.

### Idempotência

- **Origem e espelhamento obrigatório:** nas 8 mutações críticas (`startRun`, `reconcileRun`, `reconcileExternalOp`, `decideApproval`, `resolveQuarantine`, `createMcpConnection`, `approveMcpToolChange` e `createOrganization`), a chave é criada **uma única vez por intenção do usuário** na UI, enviada no campo obrigatório `idempotency_key` do corpo JSON e espelhada no header HTTP `Idempotency-Key`. O cliente HTTP nunca gera chaves por chamada e rejeita chave ausente ou inválida (`422 VALIDATION_ERROR`) antes de abrir conexão.
- **Formato:** string de **16 a 128 caracteres** aderente à expressão regular `^[A-Za-z0-9_\-:.]+$` (UUID v4 por padrão via `crypto.randomUUID()`, compatível com chaves determinísticas como `idem_decide_<approval_id>_r<revision>_<decision>`).
- **Escopo da chave:** composto por **organização + usuário + método HTTP + rota** (em rotas `/admin/*`, escopo de plataforma + usuário + método HTTP + rota).
- **Retenção:** janela de **24 horas** a partir da execução bem-sucedida original (falhas anteriores à execução não gravam registro, permitindo nova tentativa com a mesma chave).
- **Replay (mesma chave e mesmo payload):** ao receber a mesma `Idempotency-Key` com payload equivalente (desconsiderando o campo `idempotency_key`) dentro da janela de 24 h, o servidor **não reexecuta** a operação e devolve a resposta original com o header `Idempotent-Replayed: true`.
- **Conflito (mesma chave e payload diferente):** reutilizar a mesma `Idempotency-Key` com payload diferente dentro da janela de 24 h retorna `409 IDEMPOTENCY_KEY_REUSED`.
- **CORS:** `Idempotency-Key` deve constar em `allow_headers` e `Idempotent-Replayed` deve constar em `expose_headers` no FastAPI.

### Sessão

- **Cookie de sessão `vt_session`:** cookie de autenticação da API com atributos obrigatórios `HttpOnly`, `Secure`, `SameSite=Lax` e `Path=/` (nunca legível via JavaScript). É emitido exclusivamente por `login` (`POST /api/v1/auth/login`, nos status `"authenticated"` e `"mfa_enrollment_required"`), `verifyMfaChallenge` (`POST /api/v1/auth/mfa/verify`), `acceptInvite` (`POST /api/v1/auth/invites/{token}/accept`) e pelo callback de SSO (`GET /api/v1/auth/sso/callback`), e removido/expirado por `logout` (`POST /api/v1/auth/logout`).
- **Expiração deslizante (*sliding expiration*):** toda sessão autenticada retorna `expires_at` (timestamp ISO-8601 UTC). Toda requisição autenticada válida renova o prazo no servidor para `agora + session_timeout_minutes`, utilizando o `session_timeout_minutes` configurado nas políticas de segurança da organização ativa (`OrgSecuritySettings`, entre `15` e `1440` minutos; padrão `480`).
- **Renovação explícita (`renewSession`):** quando a sessão se aproxima do vencimento (janela de aviso de 120 segundos na interface), o frontend chama `POST /api/v1/auth/session/renew` (exige cookie de sessão válido e `X-CSRF-Token`) para renovar explicitamente o prazo e receber o novo `AuthenticatedSession` com `expires_at` atualizado.
- **Comportamento após expiração:** vencido o prazo de `expires_at`, a sessão deixa de ser válida no servidor; qualquer rota privada passa a retornar `401 UNAUTHORIZED` e `GET /api/v1/session` retorna `AnonymousSession` (`{ authenticated: false }`). O frontend cancela queries em voo, limpa o cache multi-tenant e redireciona para `/login?reason=session_expired`.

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
  "total": 142,
  "status_counts": {
    "all": 142
  }
}
```

> `status_counts` é opcional no envelope genérico e **obrigatório** em `GET /api/v1/workflows` e `GET /api/v1/runs`, sendo calculado sobre o conjunto filtrado do tenant **antes** do filtro da aba `status` e **antes** da paginação por cursor.

Endpoints paginados no contrato v2:
- `GET /api/v1/workflows` (além de `status`, `department`)
- `GET /api/v1/runs` (além de `workflow_id`, `status`, `mode`, `from`, `to`)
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

```json
{
  "code": "DEPENDENCY_CONFLICT",
  "message": "Remova o agente das automações vinculadas antes de excluí-lo.",
  "request_id": "req_01J9X5M0P1Q2R3S4",
  "details": {
    "blocking_dependencies": [
      {
        "id": "wf_auto_01",
        "label": "AUTO-01 · Auditoria 3-Way Match NFe × Pedido × Recebimento Físico",
        "type": "workflow"
      }
    ]
  }
}
```

```json
{
  "code": "GOVERNANCE_BLOCKED",
  "message": "Alçada financeira insuficiente: o lote soma R$ 48.230,75, acima do teto configurado de R$ 10.000,00.",
  "request_id": "req_01J9X6N2P3Q4R5S6",
  "details": {
    "rule": "approval_ceiling",
    "ceiling_cents": 1000000
  }
}
```

> **Envelope `details` de `409 GOVERNANCE_BLOCKED` (`ApiErrorDetails`):**
> - `details.rule`: `"approval_ceiling" | "sod" | "freeze_window"` (obrigatório quando `code === "GOVERNANCE_BLOCKED"`).
> - Quando `rule === "approval_ceiling"`: inclui `details.ceiling_cents` (inteiro em centavos `>= 0`).
> - Quando `rule === "sod"`: contém apenas `{ "rule": "sod" }`.
> - Quando `rule === "freeze_window"`: inclui `details.freeze_window_id` (`string`) e `details.freeze_window_ends_at` (`IsoDateTime` em UTC).

### Tabela Canônica de Códigos HTTP & Comportamento no Interceptador Global (`src/domain/errorCatalog.ts` · `src/lib/apiErrorHandler.ts`)

> **Regra 1-para-1 (LV-60):** cada `ApiErrorCode` possui **exatamente um** status HTTP canônico definido em [`src/domain/errorCatalog.ts`](../src/domain/errorCatalog.ts) (`ERROR_STATUS`) e exportado em [`docs/contract-fixtures/errors.json`](./contract-fixtures/errors.json). O código legado de validação removido do contrato (`ApiErrorCode`) é aceito apenas como tolerância de compatibilidade no parser de resposta do `HttpVerticeApiClient`, que o converte automaticamente para `VALIDATION_ERROR`.

#### Códigos emitidos pelo servidor (`scope: "server"`)

| HTTP | `code` canônico | Comportamento no Frontend (`QueryCache` / `MutationCache`) |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | Exclusivo para sessão ausente ou expirada (`isUnauthorizedError` verifica **somente** `code === "UNAUTHORIZED"`). Limpa a sessão autenticada no cache, cancela queries em voo, exibe toast informativo e redireciona para `/login?redirect=<rota_atual>&reason=session_expired`. |
| `401` | `INVALID_CREDENTIALS` | Exclusivo de autenticação com credenciais incorretas (`POST /api/v1/auth/login` e desbloqueio local de protótipo), com mensagem genérica sem vazar existência do e-mail. **Não** dispara fluxo de sessão expirada; `login.tsx` exibe `"E-mail ou senha incorretos."`. |
| `401` | `MFA_INVALID_CODE` | Código TOTP de 6 dígitos ou código de recuperação inválido (ou código de recuperação já consumido) em `verifyMfaChallenge`, `confirmMfaEnrollment` ou `disableMfa`. **Não** dispara fluxo de sessão expirada; a UI exibe erro inline no campo de código. |
| `401` | `MFA_CHALLENGE_EXPIRED` | Desafio de login MFA ou sessão de inscrição MFA expirada (validade de 5 minutos) ou inexistente. **Não** dispara fluxo de sessão expirada; a UI instrui o usuário a reiniciar o fluxo. |
| `401` | `SSO_ASSERTION_INVALID` | Asserção SAML ou token/estado OIDC inválido, adulterado ou expirado no callback `GET /api/v1/auth/sso/callback` (redirecionado como `/login?sso_error=SSO_ASSERTION_INVALID`). **Não** dispara fluxo de sessão expirada; `login.tsx` exibe mensagem amigável. |
| `403` | `FORBIDDEN` | Exibe toast claro de permissão negada (com `request_id` se presente) sem quebrar a tela atual nem encerrar a sessão. |
| `403` | `CSRF_TOKEN_INVALID` | **Não** tratado como `FORBIDDEN` genérico. O interceptador invalida a query de sessão (disparando `GET /api/v1/session` para reemitir `vt_csrf`) e exibe `"Sua sessão de segurança foi renovada. Tente a ação novamente."`. |
| `403` | `SSO_DOMAIN_NOT_ALLOWED` | Domínio do e-mail não possui SSO habilitado ou não corresponde ao `sso_domain` da organização em `POST /api/v1/auth/sso/start` ou `GET /api/v1/auth/sso/callback` (`/login?sso_error=SSO_DOMAIN_NOT_ALLOWED`). |
| `403` | `SSO_USER_NOT_PROVISIONED` | Usuário autenticado no IdP não está provisionado ou está desativado na organização (`/login?sso_error=SSO_USER_NOT_PROVISIONED`). |
| `404` | `NOT_FOUND` | Propagado para o estado de recurso não encontrado da tela chamadora. |
| `409` | `REVISION_CONFLICT` | Reservado exclusivamente para concorrência otimista (`expected_revision` / `If-Match`). `isRevisionConflictError` verifica **somente** `code === "REVISION_CONFLICT"`; preserva propagação para o banner de conflito otimista nos editores (`/flows/$id` e `/agents/$id`) sem toast duplicado. |
| `409` | `DEPENDENCY_CONFLICT` | Reservado para bloqueios por vínculos/integridade referencial (exclusões governadas, variáveis vinculadas a conexões, departamentos com automações) com `details.blocking_dependencies: Array<{ id, label, type }>`. Não abre banner de revisão. |
| `409` | `INVALID_STATE` | Transição ou operação não permitida no estado atual do recurso (ex.: status incompatível, aprovação já decidida, conector planejado). Sempre emitido com HTTP `409` (também é o fallback padrão do adaptador HTTP quando um `409` chega sem `code` conhecido). Não abre banner de revisão. |
| `409` | `DUPLICATE_RESOURCE` | Violação de unicidade (ex.: chave de variável duplicada, nome/slug de departamento duplicado) acompanhada de `field_errors` no campo correspondente; os formulários consomem via `extractFieldErrors`. Não abre banner de revisão. |
| `409` | `IDEMPOTENCY_KEY_REUSED` | Mesma `Idempotency-Key` reutilizada com payload diferente em mutação idempotente (regras detalhadas na Etapa de Idempotência / `LV-51`). Não abre banner de revisão. |
| `409` | `GOVERNANCE_BLOCKED` | Bloqueio por regra de governança (`details.rule`: `"approval_ceiling"`, `"sod"` ou `"freeze_window"`), acompanhado conforme a regra de `details.ceiling_cents`, `details.freeze_window_id` e `details.freeze_window_ends_at`. **Não** é conflito de revisão (`isRevisionConflictError` retorna `false` e não abre o banner de conflito). O interceptador global (`formatGovernanceBlockedMessage`) adapta a mensagem exibida conforme `details.rule`. |
| `422` | `VALIDATION_ERROR` | Código único canônico para erros de validação de entrada/schema. Propagado com `field_errors` estruturados; formulários utilizam `extractFieldErrors(error)` para exibir erros por campo e focar automaticamente o primeiro campo inválido. |
| `423` | `ACCOUNT_LOCKED` | Retornado em `POST /api/v1/auth/login` após 5 falhas consecutivas para o mesmo e-mail (bloqueio de 15 minutos), com header `Retry-After` normalizado em `details.retry_after_seconds`; `login.tsx` informa o tempo restante. |
| `429` | `RATE_LIMITED` | Header `Retry-After` (segundos ou data HTTP) normalizado em `details.retry_after_seconds`; `retryDelay` do TanStack Query respeita o valor até o teto de 60 s; em mutações, dispara toast `"Muitas requisições. Tente novamente em N s."`. |
| `500` | `INTERNAL_ERROR` | Erro interno inesperado no servidor (no cliente, violações de schema Zod em respostas também são convertidas em `INTERNAL_ERROR`). Em queries, exibido com `<ApiErrorState>` (botão **Tentar novamente** + `request_id`); em mutações, dispara toast com `request_id` para suporte. |
| `503` | `SERVICE_UNAVAILABLE` | Serviço temporariamente indisponível; `Retry-After` também é normalizado em `details.retry_after_seconds` e respeitado no `retryDelay` (teto de 60 s). Tratado com `<ApiErrorState>` em queries e toast com `request_id` em mutações. |

#### Códigos exclusivos do cliente HTTP (`scope: "client_only"` — não emitidos pelo FastAPI)

| HTTP | `code` canônico | Origem e Comportamento no Frontend |
| --- | --- | --- |
| `408` | `TIMEOUT_ERROR` | Gerado exclusivamente pelo adaptador HTTP do navegador em timeout/abort (`AbortSignal`); exibível via `<ApiErrorState>` com botão **Tentar novamente**. |
| `0` (rede) | `NETWORK_ERROR` | Gerado exclusivamente pelo adaptador HTTP do navegador em falha de conectividade (`fetch` rejeitado sem resposta HTTP); tratado igual a `5xx` com `<ApiErrorState>`. |

---

## 5. Mapa Completo de Endpoints (`/api/v1/...`)

Total mapeado: **128 métodos** de `IVerticeApiClient` (distribuídos em 8 domínios, incluindo renovação explícita de sessão `POST /auth/session/renew`, desafio e ciclo de vida de MFA `/auth/mfa/verify` e `/me/mfa/*`, descoberta e início de SSO `/auth/sso/discover` e `/auth/sso/start`, paginação por cursor opaco com `status_counts` em workflows, execuções, aprovações, quarentenas e agentes, versões de workflows e agentes como recursos dedicados `/workflows/{id}/versions*` e `/agents/{id}/versions`, variantes `POST`/`PUT` de upsert, `POST /connections/test` vs `POST /connections/{id}/test`, conclusão OAuth via `POST /connections/oauth/complete`, contagens agregadas de navegação `GET /navigation/counts`, fluxos de conta pessoal `/auth/password-reset*` e `/me/*`, governança de Servidores MCP e as 6 rotas governadas de exclusão com retorno `200 OK` + `DeletionResult`) + **1 endpoint de callback de servidor** (`GET /api/v1/auth/sso/callback`) + **1 endpoint interno** de sincronização de cotas CPQ.

> **Contrato comum de exclusões governadas (`DeletionResult` — `200 OK` JSON):**
> `{ "id": "<id>", "deletion_mode": "hard" | "soft", "deleted_at": "<ISO-8601>" | null }` (`deleted_at` é obrigatoriamente `null` quando `deletion_mode === "hard"` e preenchido com timestamp ISO-8601 quando `deletion_mode === "soft"`). Listagens ativas filtram `deleted_at == null`, preservando `/runs` e trilhas de auditoria. As rotas `DELETE` legadas (`deleteVariable`, `deleteDepartment`, `deleteFreezeWindow`, `deleteMcpDomainRule`) permanecem retornando `204 No Content`.

> **Matriz única de acesso (`src/domain/endpointAccess.ts`):** a coluna **Acesso** em todas as tabelas abaixo corresponde 1-para-1 a `ENDPOINT_ACCESS` (`public`, `authenticated`, `super_admin` ou `PermissionKey`), complementada pelos refinamentos obrigatórios em `ACCESS_REFINEMENTS` (exportados como `x-vertice-access-refinement` no OpenAPI 3.1) nos endpoints cuja permissão depende do payload (`transitionWorkflowStatus` e `startRun`). Toda mutação (`POST`, `PUT`, `PATCH`, `DELETE`) exige `X-CSRF-Token`.
>
> **Lista canônica de permissões (`PermissionKey` — 15 chaves):** `inbox.view`, `approvals.decide`, `quarantine.resolve`, `reconciliation.execute`, `workflows.view`, `workflows.edit`, `workflows.publish`, `runs.view`, `runs.execute`, `integrations.manage`, `ai_providers.manage`, `agents.manage`, `team.manage`, `billing.view`, `settings.manage`.
> - `runs.execute` (*Executar automações em sombra e produção*): concedida por padrão a `org_admin`, `manager` e `operator`; nunca concedida por padrão a papéis somente leitura.

### 5.1 Sessão, Conta Pessoal, MFA, SSO & Multi-Tenant (22 métodos)

**Contrato da união discriminada `SessionState` (`AuthenticatedSession | AnonymousSession`):**

- **Estado autenticado (`AuthenticatedSession`):** `{ authenticated: true, expires_at: string, ceo_session_unlocked?, support_session?, user: SessionUser, active_organization: OrganizationSummary, available_organizations: OrganizationSummary[] }`.
  - `expires_at` é um timestamp **ISO-8601 UTC** representando o limite atual da sessão deslizante (`agora + session_timeout_minutes` da organização ativa).
  - `SessionUser` inclui obrigatoriamente `role_id: string` (identificador do papel de sistema ou personalizado atribuído ao usuário na matriz RBAC da organização), além de `platform_role`, `approval_ceiling_cents`, `organization_ids`, `active_organization_id` e `department_ids`.
- **Estado anônimo / encerrado (`AnonymousSession`):** `{ authenticated: false }` (sem `expires_at`, `user`, `active_organization` ou `available_organizations`). Deve ser retornado por `POST /api/v1/auth/logout` e por `GET /api/v1/session` quando não houver cookie válido ou após expiração da sessão (ou `401 UNAUTHORIZED`, que o cliente normaliza para `{ authenticated: false }`).

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 1 | `getSession()` | `GET /api/v1/session` | `public` | Cookie, `X-Organization-Id` (opcional) | Emite/renova cookie `vt_csrf` (inclusive anônimo). Quando autenticada e dentro do prazo, aplica expiração deslizante (`expires_at = agora + session_timeout_minutes`) e retorna `AuthenticatedSession` (com `expires_at`, `user.role_id` e `available_organizations`), sincronizando `X-Organization-Id` no cliente; quando sem cookie válido ou expirada, retorna `AnonymousSession` (`{ authenticated: false }`). |
| 2 | `renewSession()` | `POST /api/v1/auth/session/renew` | `authenticated` | Cookie, `X-Organization-Id` (opcional), `X-CSRF-Token` | Renova explicitamente o prazo deslizante da sessão autenticada (`expires_at = agora + session_timeout_minutes` da organização ativa) e retorna `AuthenticatedSession` atualizado. Retorna `401 UNAUTHORIZED` se anônima ou já expirada. |
| 3 | `switchOrganization(orgId)` | `POST /api/v1/session/organization` | `authenticated` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{ organization_id }`. Retorna `AuthenticatedSession` (atualizando `expires_at`, `user.active_organization_id` e `user.role_id` na organização destino). |
| 4 | `enterCeoSupportMode(orgId, reason)` | `POST /api/v1/session/support-mode` | `super_admin` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Restrito ao Fundador & CEO. Body `{ organization_id, reason }`. Retorna `AuthenticatedSession`. |
| 5 | `exitCeoSupportMode()` | `DELETE /api/v1/session/support-mode` | `super_admin` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Encerra sessão de suporte executivo. Retorna `AuthenticatedSession`. |
| 6 | `login(email, password)` | `POST /api/v1/auth/login` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `{ email, password }` (`password` obrigatório). Retorna `LoginResult`: `{ status: "authenticated", session }` (cookie `HttpOnly` emitido), `{ status: "mfa_required", challenge_id, methods: ["totp"], expires_at }` (sem autenticar ainda; desafio válido por 5 min) ou `{ status: "mfa_enrollment_required", session }` (autentica e orienta inscrição MFA em `/settings` quando exigido por `mfa_policy`). Erros: `401 INVALID_CREDENTIALS` (mensagem genérica), `423 ACCOUNT_LOCKED` (`Retry-After`), `429 RATE_LIMITED` (`Retry-After`). |
| 7 | `verifyMfaChallenge(req)` | `POST /api/v1/auth/mfa/verify` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `{ challenge_id, code }` (`code` aceita TOTP de 6 dígitos `^\d{6}$` ou código de recuperação `^[A-Z0-9]{4}-[A-Z0-9]{4}$` de uso único). Emite cookie `HttpOnly` e retorna `AuthenticatedSession` com `expires_at`. Erros: `401 MFA_INVALID_CODE`, `401 MFA_CHALLENGE_EXPIRED`. |
| 8 | `discoverSso(req)` | `POST /api/v1/auth/sso/discover` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `{ email }`. Retorna `SsoDiscoveryResult` (`{ sso_enabled, provider?, organization_name? }`) com base exclusiva no domínio configurado em `OrgSecuritySettings` (`sso_enabled: true` + `sso_domain`). Para domínios desconhecidos ou sem SSO, devolve `{ sso_enabled: false }` sem revelar se o e-mail existe. |
| 9 | `startSso(req)` | `POST /api/v1/auth/sso/start` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `{ email, redirect? }`. Gera transação/estado anti-CSRF no backend e retorna `{ authorization_url }` (`https://...` em produção). Erros: `403 SSO_DOMAIN_NOT_ALLOWED`, `403 SSO_USER_NOT_PROVISIONED`, `422 VALIDATION_ERROR`. |
| 10 | `logout()` | `POST /api/v1/auth/logout` | `public` | Cookie, `X-CSRF-Token` | Revoga sessão e limpa cookie `HttpOnly`. Retorna `AnonymousSession` (`{ authenticated: false }`). |
| 11 | `requestPasswordReset(email)` | `POST /api/v1/auth/password-reset` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `{ email }`. Registra solicitação temporária e dispara instruções por e-mail (sem vazar existência da conta). Retorna `204 No Content`. |
| 12 | `confirmPasswordReset(token, newPassword)` | `POST /api/v1/auth/password-reset/confirm` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `{ token, new_password }`. Valida token temporário e força mínima da senha (mín. 8 caracteres, letra e número; `422 VALIDATION_ERROR` se inválido/expirado). Retorna `204 No Content`. |
| 13 | `resolveInviteToken(token)` | `GET /api/v1/auth/invites/{token}` | `public` | — (público, sem `X-Organization-Id`) | Retorna `InviteTokenResolution` (`valid \| invalid \| expired \| used`). |
| 14 | `acceptInvite(token, req)` | `POST /api/v1/auth/invites/{token}/accept` | `public` | `X-CSRF-Token` (público, sem `X-Organization-Id`) | Body `AcceptInviteRequest` (`{ name, email, password }`, `password` obrigatório e validado por força). Emite cookie e retorna `AuthenticatedSession` (com `expires_at` e `user.role_id` do papel atribuído ao convite). |
| 15 | `getMyProfile()` | `GET /api/v1/me/profile` | `authenticated` | Cookie, `X-Organization-Id` (opcional) | Retorna `UserProfile` (`{ display_name, job_title, mfa_enrolled }`). |
| 16 | `updateMyProfile(req)` | `PATCH /api/v1/me/profile` | `authenticated` | Cookie, `X-Organization-Id` (opcional), `X-CSRF-Token` | Body `UpdateMyProfileRequest` (`{ display_name?, job_title? }`; `mfa_enrolled` é estritamente somente leitura). Retorna `UserProfile`. |
| 17 | `startMfaEnrollment()` | `POST /api/v1/me/mfa/enrollment` | `authenticated` | Cookie, `X-Organization-Id` (opcional), `X-CSRF-Token` | Inicia inscrição TOTP para o usuário autenticado. Retorna `MfaEnrollment` (`{ otpauth_uri, secret_preview, expires_at }`, válido por 5 minutos). |
| 18 | `confirmMfaEnrollment(req)` | `POST /api/v1/me/mfa/enrollment/confirm` | `authenticated` | Cookie, `X-Organization-Id` (opcional), `X-CSRF-Token` | Body `{ code }` (TOTP de 6 dígitos). Ativa MFA no perfil e retorna `{ profile: UserProfile, recovery_codes: string[] }` com **10 códigos** no formato `XXXX-XXXX` exibidos uma única vez. Erros: `401 MFA_INVALID_CODE`, `401 MFA_CHALLENGE_EXPIRED`. |
| 19 | `disableMfa(req)` | `POST /api/v1/me/mfa/disable` | `authenticated` | Cookie, `X-Organization-Id` (opcional), `X-CSRF-Token` | Body `{ code }` (TOTP de 6 dígitos ou código de recuperação válido). Desativa MFA, invalida códigos de recuperação remanescentes e retorna `UserProfile` (`mfa_enrolled: false`). Erros: `401 MFA_INVALID_CODE`. |
| 20 | `getNotificationPreferences()` | `GET /api/v1/me/notification-preferences` | `authenticated` | Cookie, `X-Organization-Id` (opcional) | Retorna `NotificationPreferences` (`{ sla_email, reconciliation_immediate, daily_digest }`). |
| 21 | `updateNotificationPreferences(req)` | `PUT /api/v1/me/notification-preferences` | `authenticated` | Cookie, `X-Organization-Id` (opcional), `X-CSRF-Token` | Body `NotificationPreferences` (`{ sla_email, reconciliation_immediate, daily_digest }`). Retorna `NotificationPreferences`. |
| 22 | `listOrganizations()` | `GET /api/v1/organizations` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `OrganizationSummary[]` visíveis ao ator. |

#### MFA

- **União discriminada `LoginResult`:** `POST /api/v1/auth/login` avalia o estado `mfa_enrolled` do usuário e a política `OrgSecuritySettings.mfa_policy` da organização ativa:
  1. Se `mfa_enrolled === true`: **não** cria cookie de sessão ainda e retorna `{ status: "mfa_required", challenge_id, methods: ["totp"], expires_at }` com desafio válido por **5 minutos**. O cliente conclui a autenticação via `POST /api/v1/auth/mfa/verify`.
  2. Se `mfa_enrolled === false` e a política exigir inscrição: cria a sessão autenticada e retorna `{ status: "mfa_enrollment_required", session }`, levando o usuário à seção de perfil/segurança de `/settings` com o aviso `"Sua organização exige MFA"`.
  3. Caso contrário: cria a sessão autenticada e retorna `{ status: "authenticated", session }`.
- **Regras de `OrgSecuritySettings.mfa_policy`:**
  - `required_all`: exige inscrição de MFA para **todos** os usuários da organização.
  - `admins_only`: exige inscrição de MFA para usuários com papel `org_admin` e `super_admin`.
  - `optional`: não impõe inscrição obrigatória (o usuário pode ativar voluntariamente em `/settings`).
- **Desafio e validade:** desafios de login (`challenge_id`) e sessões pendentes de inscrição expiram em **5 minutos** (`expires_at`). Após o prazo, `verifyMfaChallenge` e `confirmMfaEnrollment` retornam `401 MFA_CHALLENGE_EXPIRED`.
- **Formatos aceitos no campo `code`:**
  - **TOTP de 6 dígitos:** expressão regular `^\d{6}$`.
  - **Código de recuperação:** expressão regular `^[A-Z0-9]{4}-[A-Z0-9]{4}$` (aceito em `verifyMfaChallenge` e `disableMfa`).
- **Códigos de recuperação:**
  - **Quantidade e formato:** `POST /api/v1/me/mfa/enrollment/confirm` gera exatamente **10 códigos** no formato `XXXX-XXXX` (`^[A-Z0-9]{4}-[A-Z0-9]{4}$`).
  - **Exibição única:** os códigos em texto claro são retornados **uma única vez** na resposta de `confirmMfaEnrollment` e nunca mais expostos em endpoints subsequentes (`GET /api/v1/me/profile` retorna apenas `mfa_enrolled: boolean`).
  - **Uso único:** cada código de recuperação pode autenticar **uma única vez** em `verifyMfaChallenge`; após consumido, o mesmo código deve retornar `401 MFA_INVALID_CODE`.
  - **Pendência de backend:** a verificação criptográfica TOTP (RFC 6238) e o armazenamento exclusivo do **hash** (nunca texto claro) dos códigos de recuperação serão implementados no backend FastAPI.
- **Isolamento de erros 401 de MFA:** nem `401 MFA_INVALID_CODE` nem `401 MFA_CHALLENGE_EXPIRED` disparam o fluxo de sessão expirada (`isUnauthorizedError` verifica exclusivamente `code === "UNAUTHORIZED"`).

#### SSO

- **Descoberta por domínio (`POST /api/v1/auth/sso/discover` — `public`):**
  - Recebe `{ "email": "usuario@empresa.com.br" }` e retorna `SsoDiscoveryResult` (`{ "sso_enabled": boolean, "provider"?: SsoProvider, "organization_name"?: string }`).
  - Quando o domínio do e-mail corresponde ao `sso_domain` de uma organização ativa com `sso_enabled: true`, retorna `sso_enabled: true`, `provider` e `organization_name`.
  - Para domínios desconhecidos, inválidos ou sem SSO habilitado, devolve **sempre** `{ "sso_enabled": false }` sem revelar se o endereço de e-mail existe na plataforma.
- **Início do fluxo (`POST /api/v1/auth/sso/start` — `public`):**
  - Recebe `{ "email": "usuario@empresa.com.br", "redirect"?: "/rota-interna" }`, registra o estado anti-CSRF/nonce no servidor e retorna `{ "authorization_url": "https://..." }`.
  - Em modo HTTP (`VITE_USE_MOCK_API=false`), tanto o `HttpVerticeApiClient` quanto `login.tsx` recusam qualquer `authorization_url` que não utilize estritamente `https://` antes de invocar `window.location.assign(authorization_url)`.
- **Callback de servidor (`GET /api/v1/auth/sso/callback` — rota de servidor FastAPI, fora de `IVerticeApiClient`):**
  - O provedor de identidade (Okta, Microsoft Entra ID ou Google Workspace SAML/OIDC) retorna diretamente para `GET /api/v1/auth/sso/callback` no backend FastAPI (nunca expondo asserções/tokens ao JavaScript do navegador).
  - Em caso de sucesso: o backend valida a assinatura da asserção/token e o `state`/`RelayState`, verifica o domínio e o provisionamento do usuário na organização, emite o cookie de sessão `HttpOnly` e responde com **HTTP 302** para `/login?sso=success&redirect=<rota_segura>` (sanitizada para caminho estritamente interno). Ao receber `?sso=success`, `login.tsx` refaz `GET /api/v1/session`, invalida o cache multi-tenant e navega para `<rota_segura>` (fallback `/inbox`).
  - Em caso de falha: o backend **não** cria cookie de sessão e responde com **HTTP 302** para `/login?sso_error=<código>` utilizando um dos códigos canônicos abaixo:
    - `SSO_DOMAIN_NOT_ALLOWED`: domínio do e-mail não autorizado para SSO na organização.
    - `SSO_ASSERTION_INVALID`: asserção SAML ou token/estado OIDC inválido, adulterado ou expirado.
    - `SSO_USER_NOT_PROVISIONED`: usuário autenticado no IdP não está provisionado ou está desativado na organização.
  - **Pendência de backend:** a integração criptográfica SAML 2.0 / OIDC (validação de certificados/JWKS do IdP, `RelayState`/PKCE e provisionamento JIT/SCIM) será implementada no servidor FastAPI.

### 5.2 Automações / Workflows (12 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 23 | `listWorkflows(filter?)` | `GET /api/v1/workflows` | `workflows.view` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`, `status`, `department` (`WorkflowFilter`). Filtra `deleted_at == null`. Retorna `PaginatedResponse<WorkflowSummary>` (com `organization_id` obrigatório, `has_run_history: boolean` calculado sobre todas as execuções de qualquer período e `deleted_at?: string \| null`) e `status_counts` (`all`, `published`, `shadow`, `draft_only`). |
| 24 | `getWorkflow(id)` | `GET /api/v1/workflows/{id}` | `workflows.view` | Cookie, `X-Organization-Id` | Retorna `WorkflowDetail` (incluindo `organization_id` e `has_run_history`; sem `versions` embutido — consulte `/workflows/{id}/versions`). |
| 25 | `createWorkflow(req)` | `POST /api/v1/workflows` | `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `CreateWorkflowRequest`. Retorna `WorkflowDetail`. |
| 26 | `duplicateWorkflow(id)` | `POST /api/v1/workflows/{id}/duplicate` | `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Clona automação em `draft_only`. Retorna `WorkflowDetail`. |
| 27 | `patchWorkflowDraft(id, req)` | `PATCH /api/v1/workflows/{id}/draft` | `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`If-Match`** | Body `PatchDraftRequest` (`expected_revision`, `ops`). Retorna `WorkflowDetail` ou `409 REVISION_CONFLICT`. |
| 28 | `transitionWorkflowStatus(id, req)` | `POST /api/v1/workflows/{id}/status` | `workflows.view` + refinamento por `target_status`: `shadow` \| `published` → `workflows.publish`; `draft_only` \| `archived` → `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`If-Match`** | Body `TransitionWorkflowStatusRequest`. Promover não exige `workflows.edit` (base para SoD). Avalia `401/403 → 404 → 409 REVISION_CONFLICT → 409 GOVERNANCE_BLOCKED (SoD e Freeze Windows) → 409 INVALID_STATE / 422 VALIDATION_ERROR` (pré-condição do compilador estático definido em [`docs/30-MOTOR-DE-EXECUCAO.md`](./30-MOTOR-DE-EXECUCAO.md), com `field_errors[].code` em `ValidationIssueCode`, unificando `CONNECTION_DRAFT_IN_PRODUCTION`). Atualiza `published_by_user_id` ao publicar e retorna `WorkflowDetail`. |
| 29 | `validateWorkflow(id, draftGraph?)` | `POST /api/v1/workflows/{id}/validate` | `workflows.view` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{ draft_graph? }`. Retorna `ValidationReport` (`validation_source: "server_compiler"`, `issues[].code: ValidationIssueCode`) conforme as regras do compilador em [`docs/30-MOTOR-DE-EXECUCAO.md`](./30-MOTOR-DE-EXECUCAO.md) e vetores em `docs/contract-fixtures/compiler.json`. |
| 30 | `listWorkflowVersions(id, page?)` | `GET /api/v1/workflows/{id}/versions` | `workflows.view` | Cookie, `X-Organization-Id` | Query `cursor`, `limit` (padrão 25, máx. 100), `search` (`PageRequest`). Ordenação estável `saved_at DESC, revision DESC`. Retorna `PaginatedResponse<WorkflowVersionSummary>` (sem `graph`). |
| 31 | `getWorkflowVersion(id, revision)` | `GET /api/v1/workflows/{id}/versions/{revision}` | `workflows.view` | Cookie, `X-Organization-Id` | Retorna `WorkflowVersionRecord` completo (com `graph`) da revisão solicitada, ou `404 NOT_FOUND`. |
| 32 | `restoreWorkflowVersion(id, revision, expectedRevision)` | `POST /api/v1/workflows/{id}/versions/{revision}/restore` | `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`If-Match`** | Body `{ expected_revision }`. Retorna `WorkflowDetail`. |
| 33 | `testWorkflowNode(workflowId, nodeId, draftGraph)` | `POST /api/v1/workflows/{workflowId}/nodes/{nodeId}/test` | `workflows.view` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{ draft_graph }`. Retorna `NodeTestResult`. |
| 34 | `deleteWorkflow(workflowId)` | `DELETE /api/v1/workflows/{id}` | `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` se `status` for `published` ou `shadow`. Em `draft_only`/`archived`: hard delete sem execuções ou soft delete (`deleted_at`) preservando `/runs` se houver histórico. Retorna `200 OK` com `DeletionResult`. |

#### Governança em `transitionWorkflowStatus` (vetores compartilhados em `docs/contract-fixtures/governance.json`)

- **Campos de autoria em `WorkflowDetail`:** `last_edited_by_user_id: string | null` (atualizado em criação, duplicação, edição de rascunho e restauração de revisão) e `published_by_user_id: string | null` (atualizado quando `target_status === "published"`).
- **Ordem obrigatória de avaliação:** `401/403` (autenticação, tenant e permissão refinada por `target_status`) → `404 NOT_FOUND` → `409 REVISION_CONFLICT` (`expected_revision` / `If-Match`) → `409 GOVERNANCE_BLOCKED` → transição de estado (`409 INVALID_STATE`) e validação de conteúdo (`422 VALIDATION_ERROR`).
- **Travas avaliadas em `409 GOVERNANCE_BLOCKED` (somente para `target_status` em `"shadow"` ou `"published"`; `draft_only` e `archived` nunca são bloqueados):**
  1. **Segregação de Funções (`details.rule = "sod"`):** quando `sod_enforced === true` e `actorUserId === last_edited_by_user_id` (não nulo), bloqueia a promoção para `shadow` ou `published`.
  2. **Janela de Congelamento (`details.rule = "freeze_window"`):** quando existe janela com `active === true`, `starts_at <= now <= ends_at` em **UTC** (fronteiras inclusivas) e escopo aplicável ao departamento do fluxo (`all_production`, `financial_only` para departamentos financeiros/fiscais, ou `selected_departments` contendo `workflow.department`), bloqueia com `details.freeze_window_id` e `details.freeze_window_ends_at`.

### 5.3 Execuções, Aprovações, Quarentena, Reconciliação & Visão Operacional (15 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 35 | `listRuns(filter?)` | `GET /api/v1/runs` | `runs.view` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`, `workflow_id`, `status`, `mode`, `from`, `to` (`RunFilter`). Retorna `PaginatedResponse<RunSummary>` com `status_counts` (`all`, `waiting_action`, `reconciliation`, `succeeded`, `failed_other`, além de contagens por status canônico). |
| 36 | `getRun(id)` | `GET /api/v1/runs/{id}` | `runs.view` | Cookie, `X-Organization-Id` | Retorna `RunDetail` com `steps: RunStep[]` (`status: StepStatus = RunStatus \| "skipped"`, `attempt?`, `error_code?`, `error_message?`, `subtype?`) conforme a semântica do motor em [`docs/30-MOTOR-DE-EXECUCAO.md`](./30-MOTOR-DE-EXECUCAO.md). |
| 37 | `startRun(req)` | `POST /api/v1/runs` | `workflows.view` + refinamento por `mode`: `simulation` → `workflows.edit`; `shadow` \| `production` → `runs.execute` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`** | Body `StartRunRequest`. Execução do DAG, modos (`simulation`, `shadow` com `would_execute`/`shadow_auto`, `production`), orçamento `budget_cap_cents` (`BUDGET_EXCEEDED`) e zero retry cego seguem a especificação executável em [`docs/30-MOTOR-DE-EXECUCAO.md`](./30-MOTOR-DE-EXECUCAO.md) (`docs/contract-fixtures/engine-scenarios.json`). Retorna `RunDetail`. |
| 38 | `reconcileRun(id, req)` | `POST /api/v1/runs/{id}/reconcile` | `reconciliation.execute` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`** | Body `ReconcileRequest`. Retorna `RunDetail`. |
| 39 | `getExternalOp(idOrRunId)` | `GET /api/v1/external-ops/{idOrRunId}` | `runs.view` | Cookie, `X-Organization-Id` | Retorna `ExternalOp`. |
| 40 | `reconcileExternalOp(idOrRunId, req)` | `POST /api/v1/external-ops/{idOrRunId}/reconcile` | `reconciliation.execute` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`**, `If-Match` (se revisão enviada) | Body `ReconcileExternalOpRequest`. Zero retry cego; apenas em `production`. Retorna `ExternalOp`. |
| 41 | `listApprovals(filter?)` | `GET /api/v1/approvals` | `inbox.view` | Cookie, `X-Organization-Id` | Query `cursor`, `limit` (padrão 25, máx. 100), `search`, `status`, `run_id`, `workflow_id`, `from`, `to` (`ApprovalFilter`). Ordenação estável `requested_at DESC, id DESC`. Retorna `PaginatedResponse<Approval>` com `status_counts` calculado sobre o total filtrado antes da paginação. |
| 42 | `getApproval(id)` | `GET /api/v1/approvals/{id}` | `inbox.view` | Cookie, `X-Organization-Id` | Retorna `Approval`. |
| 43 | `decideApproval(id, req)` | `POST /api/v1/approvals/{id}/decide` | `approvals.decide` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`**, `If-Match` (se revisão enviada) | Body `DecideApprovalRequest` (`expected_preview_sha256`, `item_overrides` decimais). Avalia `401/403 → 404 → 409 REVISION_CONFLICT → 409 GOVERNANCE_BLOCKED (SoD e teto de alçada) → 409 INVALID_STATE / 422 VALIDATION_ERROR (incluindo regra +20%)`. Registra `decided_by_user_id` e retorna `Approval`. |
| 44 | `escalateApproval(id, req?)` | `POST /api/v1/approvals/{id}/escalate` | `approvals.decide` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, `If-Match` (se revisão enviada) | Body `EscalateApprovalRequest`. Retorna `Approval`. |
| 45 | `listQuarantines(filter?)` | `GET /api/v1/quarantines` | `inbox.view` | Cookie, `X-Organization-Id` | Query `cursor`, `limit` (padrão 25, máx. 100), `search`, `status`, `run_id` (`QuarantineFilter`). Ordenação estável `detected_at DESC, id DESC`. Retorna `PaginatedResponse<QuarantineRecord>` com `status_counts` calculado sobre o total filtrado antes da paginação. |
| 46 | `getQuarantine(id)` | `GET /api/v1/quarantines/{id}` | `inbox.view` | Cookie, `X-Organization-Id` | Retorna `QuarantineRecord`. |
| 47 | `resolveQuarantine(id, req)` | `POST /api/v1/quarantines/{id}/resolve` | `quarantine.resolve` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`**, **`If-Match`** | Body `ResolveQuarantineRequest`. Retorna `QuarantineRecord`. |
| 48 | `getOperationsOverview(filter)` | `GET /api/v1/operations/overview` | `inbox.view` | Cookie, `X-Organization-Id` | Query `period` (`today \| 7d \| 30d`), `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`), `tz` (IANA, ex.: `America/Sao_Paulo`) via `OverviewFilter`. Retorna `OperationsOverview`. |
| 49 | `getNavigationCounts()` | `GET /api/v1/navigation/counts` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `NavigationCounts` (`{ inbox_pending: int, runs_attention: int }`) calculado sobre todos os registros da organização ativa (sem truncamento por página) para os badges globais da sidebar. |

#### Autoria em `RunSummary` / `Approval` e Governança em `decideApproval` (`docs/contract-fixtures/governance.json`)

- **Campos de autoria:**
  - `RunSummary`: `triggered_by_user_id: string | null` e `trigger_kind: "manual" | "schedule" | "webhook" | "retry" | "system"`.
  - `Approval`: `requested_by_user_id: string | null` (`null` quando o gatilho foi automático) e `decided_by_user_id?: string` (preenchido após a decisão).
- **Resolução do teto de alçada (`resolveApprovalCeilingCents`):** `super_admin` sempre tem teto `null` (ilimitado); override individual do colaborador (`OrganizationMember.approval_ceiling_cents`) vence o padrão do papel (`CustomRoleEntity.default_approval_ceiling_cents`); `null` significa ilimitado; centavos sempre inteiros.
- **Ordem obrigatória de avaliação em `decideApproval`:** `401/403` (`approvals.decide`) → `404 NOT_FOUND` → replay idempotente → `409 REVISION_CONFLICT` (`expected_revision` / `If-Match` / `expected_preview_sha256`) → `409 GOVERNANCE_BLOCKED` → estado da aprovação (`409 INVALID_STATE`) e validação de conteúdo (`422 VALIDATION_ERROR`, incluindo itens desconhecidos, regra `+20%` e justificativa obrigatória).
- **Travas avaliadas em `409 GOVERNANCE_BLOCKED`:**
  1. **Segregação de Funções (`details.rule = "sod"`):** quando `sod_enforced === true`, `requested_by_user_id !== null` e `approverUserId === requested_by_user_id`, bloqueia tanto `"approved"` quanto `"rejected"`.
  2. **Teto de alçada financeira (`details.rule = "approval_ceiling"`):** quando `decision === "approved"`, o teto efetivo não é `null` e `approved_total_cents > approverCeilingCents`, bloqueia com `details.ceiling_cents`. Rejeições (`decision === "rejected"`), totais iguais ao teto e teto `null` (ilimitado) nunca são bloqueados pela alçada.

### 5.4 Central de Integrações v2 & Cofre de Variáveis (17 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 50 | `listConnectors()` | `GET /api/v1/connectors` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `ConnectorDefinition[]`. |
| 51 | `getConnector(slug)` | `GET /api/v1/connectors/{slug}` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `ConnectorDefinition`. |
| 52 | `listConnections(connectorSlug?)` | `GET /api/v1/connections` | `authenticated` | Cookie, `X-Organization-Id` | Query `connector_slug`. Retorna `ConnectorConnection[]` (uso derivado dinamicamente de grafos e agentes). |
| 53 | `createConnection(req)` | `POST /api/v1/connections` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `CreateConnectionRequest`. Retorna `ConnectorConnection` (ou `422` com `field_errors`). |
| 54 | `updateConnection(id, req)` | `PATCH /api/v1/connections/{id}` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpdateConnectionRequest`. Retorna `ConnectorConnection`. |
| 55 | `testConnection(reqOrId)` | `POST /api/v1/connections/{id}/test` *(id)* ou `POST /api/v1/connections/test` *(DTO pré-salvamento)* | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{}` ou `TestConnectionRequest`. Retorna `ConnectionTestResult` (`latency_ms` inteiro). |
| 56 | `disconnectConnection(id)` | `POST /api/v1/connections/{id}/disconnect` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `ConnectorConnection` (`status: "disabled"`). |
| 57 | `initiateConnectionOAuth(connectionId)` | `POST /api/v1/connections/{id}/oauth/start` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Inicia fluxo OAuth 2.0 em 2 etapas sobre conexão existente (`pending_authorization`). Retorna `OAuthInitiationResult` (`authorization_url`, `state`, `expires_at`). |
| 58 | `completeConnectionOAuth(req)` | `POST /api/v1/connections/oauth/complete` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `CompleteConnectionOAuthRequest` (`{ code, state }`). Valida e consome o `state` pendente, ativa a conexão existente (`status: "active"`) sem duplicar; retorna `422 VALIDATION_ERROR` se `state` inválido ou expirado. Retorna `ConnectorConnection`. |
| 59 | `reauthorizeConnection(connectionId)` | `POST /api/v1/connections/{id}/reauthorize` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Reautoriza uma conexão existente (`needs_reauth` / `expired`). Retorna `ConnectorConnection`. |
| 60 | `listConnectionCapabilities(connectionId)` | `GET /api/v1/connections/{id}/capabilities` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `ConnectorCapability[]` (`VerticeSchema` + `CapabilityRiskProfile` + `schema_hash`). |
| 61 | `refreshConnectionCapabilities(connectionId)` | `POST /api/v1/connections/{id}/capabilities/refresh` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Reintrospecta catálogo/OpenAPI/MCP da conexão. Retorna `ConnectorCapability[]`. |
| 62 | `upsertCustomHttpOperation(connectionId, op)` | `POST /api/v1/connections/{id}/operations` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertCustomHttpOperationRequest` (`custom-rest-api`). Retorna `ConnectorCapability`. |
| 63 | `listConnectionUsage(connectionId, page?)` | `GET /api/v1/connections/{id}/usage` | `authenticated` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<ConnectionUsageLog>`. Consultado sob demanda por conexão selecionada. |
| 64 | `listVariables(env?)` | `GET /api/v1/variables` | `authenticated` | Cookie, `X-Organization-Id` | Query `environment` (`all \| draft \| shadow \| production`). Retorna `EnvironmentVariable[]` (com `used_in_workflows?: Array<{ id, code, name }>` e `used_in_connection_ids?` calculados pela camada de dados; sem `used_in_workflow_ids`). |
| 65 | `upsertVariable(req)` | `POST /api/v1/variables` *(novo)* ou `PUT /api/v1/variables/{id}` *(edição)* | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertVariableRequest`. Chave duplicada no mesmo ambiente retorna `409 DUPLICATE_RESOURCE` com `field_errors` em `key`. Retorna `EnvironmentVariable` (valor mascarado se `is_secret: true`). |
| 66 | `deleteVariable(id)` | `DELETE /api/v1/variables/{id}` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` com `details.blocking_dependencies` se referenciada via `secret_ref` por conexões. Retorna `204 No Content`. |

### 5.5 Provedores de IA (BYOK) & Estúdio de Agentes (18 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 67 | `listAiProviders()` | `GET /api/v1/ai/providers` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `AiProviderConfig[]` (chaves sempre mascaradas, `latency_p50_ms` inteiro). |
| 68 | `upsertAiProvider(req)` | `POST /api/v1/ai/providers` *(novo)* ou `PUT /api/v1/ai/providers/{id}` *(edição)* | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertAiProviderRequest`. Retorna `AiProviderConfig`. |
| 69 | `addAiProviderKey(providerId, req)` | `POST /api/v1/ai/providers/{providerId}/keys` | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `AddAiProviderKeyRequest`. Cofre criptografado no backend. Retorna `AiProviderConfig`. |
| 70 | `revokeAiProviderKey(providerId, keyId)` | `DELETE /api/v1/ai/providers/{providerId}/keys/{keyId}` | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Revoga chave BYOK. Retorna `AiProviderConfig`. |
| 71 | `validateAiKeyFormat(providerId, keyId)` | `POST /api/v1/ai/providers/{providerId}/keys/{keyId}/validate` | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `AiKeyFormatValidationResult` (`{ provider_id, key_id, format_valid, checked_at, message }`). |
| 72 | `setDefaultAiModel(providerId, modelId)` | `PUT /api/v1/ai/providers/{providerId}/default-model` | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{ model_id }`. Retorna `AiProviderConfig`. |
| 73 | `getAiFallbackPolicy()` | `GET /api/v1/ai/fallback-policy` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `AiFallbackPolicy`. |
| 74 | `saveAiFallbackPolicy(policy)` | `PUT /api/v1/ai/fallback-policy` | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `SaveAiFallbackPolicyRequest` (sem `organization_id`; tenant exclusivamente via `X-Organization-Id`). Retorna `AiFallbackPolicy`. |
| 75 | `deleteAiProvider(providerId)` | `DELETE /api/v1/ai/providers/{id}` | `ai_providers.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` se for o provedor padrão da organização ou único provedor ativo de agente ativo. Retorna `200 OK` com `DeletionResult`. |
| 76 | `listAgents(filter?)` | `GET /api/v1/agents` | `authenticated` | Cookie, `X-Organization-Id` | Query `cursor`, `limit` (padrão 25, máx. 100), `search`, `status` (`AgentFilter`). Filtra `deleted_at == null`, ordenação estável `updated_at DESC, id DESC`. Retorna `PaginatedResponse<AgentSummary>` (sem `instructions`, `tool_bindings`, `memory_config`, `versions` nem `used_in_workflow_ids`) com `status_counts`. |
| 77 | `getAgent(id)` | `GET /api/v1/agents/{id}` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `AgentEntity` (enriquecido com `linked_workflows?: Array<{ id, code, name, status }>`; sem `versions` nem `used_in_workflow_ids`). |
| 78 | `listAgentVersions(id, page?)` | `GET /api/v1/agents/{id}/versions` | `authenticated` | Cookie, `X-Organization-Id` | Query `cursor`, `limit` (padrão 25, máx. 100), `search` (`PageRequest`). Ordenação estável `created_at DESC, version DESC`. Retorna `PaginatedResponse<AgentVersionSnapshot>`. |
| 79 | `createAgent(req)` | `POST /api/v1/agents` | `agents.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `CreateAgentRequest`. Retorna `AgentEntity`. |
| 80 | `updateAgent(id, req)` | `PATCH /api/v1/agents/{id}` | `agents.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`If-Match`** | Body `UpdateAgentRequest` (`expected_revision`). Retorna `AgentEntity` ou `409 REVISION_CONFLICT`. |
| 81 | `duplicateAgent(id)` | `POST /api/v1/agents/{id}/duplicate` | `agents.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `AgentEntity`. |
| 82 | `restoreAgentVersion(id, version)` | `POST /api/v1/agents/{id}/versions/{version}/restore` | `agents.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `AgentEntity`. |
| 83 | `runAgentPlayground(id, prompt)` | `POST /api/v1/agents/{id}/playground` | `agents.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{ prompt }`. Retorna `AgentPlaygroundMessage`. |
| 84 | `deleteAgent(agentId)` | `DELETE /api/v1/agents/{id}` | `agents.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` listando em `details.blocking_dependencies` todos os workflows ativos (`deleted_at == null`) que referenciam o agente. Hard delete sem histórico ou soft delete (`deleted_at`) com histórico. Retorna `200 OK` com `DeletionResult`. |

### 5.6 Equipe, Governança, Templates, Notificações & Cotas/Telemetria (26 métodos)

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 85 | `listDepartments()` | `GET /api/v1/departments` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `DepartmentEntity[]`. |
| 86 | `upsertDepartment(req)` | `POST /api/v1/departments` *(novo)* ou `PUT /api/v1/departments/{id}` *(edição)* | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertDepartmentRequest`. Nome/identificador duplicado retorna `409 DUPLICATE_RESOURCE` com `field_errors` em `name`. Retorna `DepartmentEntity`. |
| 87 | `deleteDepartment(id)` | `DELETE /api/v1/departments/{id}` | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` com `details.blocking_dependencies` listando automações vinculadas. Retorna `204 No Content`. |
| 88 | `listTeams()` | `GET /api/v1/teams` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `TeamEntity[]`. |
| 89 | `upsertTeam(req)` | `POST /api/v1/teams` *(novo)* ou `PUT /api/v1/teams/{id}` *(edição)* | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertTeamRequest`. Retorna `TeamEntity`. |
| 90 | `listRoles()` | `GET /api/v1/roles` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `CustomRoleEntity[]`. |
| 91 | `upsertRole(req)` | `POST /api/v1/roles` *(novo)* ou `PUT /api/v1/roles/{id}` *(edição)* | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertRoleRequest`. Retorna `CustomRoleEntity`. |
| 92 | `listMembers(page?)` | `GET /api/v1/members` | `authenticated` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<OrganizationMember>` (`mfa_enabled`). |
| 93 | `getMemberActivitySummary(memberId)` | `GET /api/v1/members/{memberId}/activity` | `team.manage` | Cookie, `X-Organization-Id` | Retorna `MemberActivitySummary`. |
| 94 | `inviteMember(req)` | `POST /api/v1/members/invite` | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `InviteMemberRequest`. Retorna `OrganizationMember`. |
| 95 | `updateMember(id, req)` | `PATCH /api/v1/members/{id}` | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpdateMemberRequest` (`mfa_enabled?`). Retorna `OrganizationMember`. |
| 96 | `toggleMemberStatus(id)` | `POST /api/v1/members/{id}/toggle-status` | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Alterna entre `active` e `disabled`. Retorna `OrganizationMember`. |
| 97 | `removeTeamMember(memberId)` | `DELETE /api/v1/members/{id}` | `team.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` em auto-remoção ou remoção do último administrador ativo. Retorna `200 OK` com `DeletionResult`. |
| 98 | `listFreezeWindows()` | `GET /api/v1/governance/freeze-windows` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `FreezeWindowEntity[]`. |
| 99 | `upsertFreezeWindow(req)` | `POST /api/v1/governance/freeze-windows` *(novo)* ou `PUT /api/v1/governance/freeze-windows/{id}` *(edição)* | `settings.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpsertFreezeWindowRequest`. Retorna `FreezeWindowEntity`. |
| 100 | `deleteFreezeWindow(id)` | `DELETE /api/v1/governance/freeze-windows/{id}` | `settings.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `204 No Content`. |
| 101 | `getOrgSecuritySettings()` | `GET /api/v1/governance/security-settings` | `authenticated` | Cookie, `X-Organization-Id` | Retorna `OrgSecuritySettings` (`sod_enforced`, `sso_enabled`, `mfa_policy`, `sso_provider`, `sso_domain`, `session_timeout_minutes`). |
| 102 | `saveOrgSecuritySettings(req)` | `PUT /api/v1/governance/security-settings` | `settings.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `SaveOrgSecuritySettingsRequest` (`sod_enforced`, `sso_enabled`). Retorna `OrgSecuritySettings`. |
| 103 | `listTemplates(kind?, segment?)` | `GET /api/v1/templates` | `authenticated` | Cookie, `X-Organization-Id` | Query `kind`, `segment`. Retorna `TemplateItem[]`. |
| 104 | `installTemplate(templateId)` | `POST /api/v1/templates/{templateId}/install` | `workflows.edit` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `InstalledTemplateResult`. |
| 105 | `listNotifications(page?)` | `GET /api/v1/notifications` | `authenticated` | Cookie, `X-Organization-Id` | Query `cursor`, `limit`, `search`. Retorna `PaginatedResponse<NotificationItem>`. |
| 106 | `markNotificationRead(id)` | `POST /api/v1/notifications/{id}/read` | `authenticated` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `NotificationItem`. |
| 107 | `markAllNotificationsRead()` | `POST /api/v1/notifications/read-all` | `authenticated` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Retorna `NotificationItem[]`. |
| 108 | `getOrganizationUsage()` | `GET /api/v1/usage` | `billing.view` | Cookie, `X-Organization-Id` | Retorna `OrganizationUsageSummary` (telemetria exata + `entitlements` + `invoices`). |
| 109 | `requestCapacityRevision(req)` | `POST /api/v1/capacity-revisions` | `billing.view` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `CreateCapacityRevisionRequest`. Retorna `CapacityRevisionRequest`. |
| 110 | `listCapacityRevisionRequests(orgId?)` | `GET /api/v1/capacity-revisions` | `billing.view` | Cookie, `X-Organization-Id` | Query `organization_id` (opcional, CEO pode filtrar). Retorna `CapacityRevisionRequest[]`. |

### 5.7 Painel Executivo Vértice — Fundador & CEO (9 métodos)

Todos os endpoints `/api/v1/admin/*` são de plataforma (sem header `X-Organization-Id`; organização-alvo recebida no path quando aplicável) e exigem autenticação com papel `super_admin` (**Fundador & CEO · Vértice**); qualquer outro papel deve receber `403 FORBIDDEN`.

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 111 | `updateOrganizationEntitlements(orgId, req)` | `PUT /api/v1/admin/organizations/{orgId}/entitlements` | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Body `UpdateOrganizationEntitlementsRequest`. Atualiza cotas operacionais da organização-alvo indicada no path. Retorna `OrganizationEntitlements`. |
| 112 | `getPlatformOverview()` | `GET /api/v1/admin/overview` | `super_admin` | Cookie (sem `X-Organization-Id`) | Retorna `PlatformOverviewMetrics`. |
| 113 | `getPlatformAdminDetails()` | `GET /api/v1/admin/details` | `super_admin` | Cookie (sem `X-Organization-Id`) | Retorna `PlatformAdminDetails`. |
| 114 | `createOrganization(req)` | `POST /api/v1/admin/organizations` | `super_admin` | Cookie, `X-CSRF-Token`, **`Idempotency-Key`** (sem `X-Organization-Id`) | Body `CreateOrganizationRequest`. Provisiona tenant + departamentos padrão + admin inicial. Retorna `OrganizationSummary`. |
| 115 | `updateOrganizationAdmin(orgId, req)` | `PATCH /api/v1/admin/organizations/{orgId}` | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Body `UpdateOrganizationAdminRequest`. Retorna `OrganizationSummary`. |
| 116 | `deleteOrganization(organizationId)` | `DELETE /api/v1/admin/organizations/{id}` | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Bloqueia `409 DEPENDENCY_CONFLICT` ao tentar excluir a última empresa ativa; aplica soft delete (`deleted_at`) e troca `active_organization` se a excluída era a ativa. Retorna `200 OK` com `DeletionResult`. |
| 117 | `updateGlobalConnectorAvailability(slug, availability)` | `PATCH /api/v1/admin/connectors/{slug}/availability` | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Body `{ availability }`. Retorna `ConnectorDefinition`. |
| 118 | `listGlobalSupportTickets()` | `GET /api/v1/admin/support-tickets` | `super_admin` | Cookie (sem `X-Organization-Id`) | Retorna `SupportTicket[]`. |
| 119 | `resolveSupportTicket(ticketId, nextStatus?)` | `PATCH /api/v1/admin/support-tickets/{ticketId}` | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Body `{ status? }`. Retorna `SupportTicket`. |

### 5.8 Servidores MCP Governados & Allowlist Global (9 métodos — Etapa 22)

A comunicação real Streamable HTTP / OAuth 2.1 com servidores MCP ocorre exclusivamente no backend FastAPI (nunca no navegador). Todas as políticas de ferramentas aplicam regra *fail-closed* para escrita externa e rastreamento de `schema_hash` / descrição (proteção contra *tool poisoning*).

| # | Método `IVerticeApiClient` | HTTP & Path | Acesso | Headers | Query / Body / Retorno |
| --- | --- | --- | --- | --- | --- |
| 120 | `discoverMcpServer(req)` | `POST /api/v1/mcp/discover` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `DiscoverMcpServerRequest`. Valida allowlist/blocklist de domínios e executa `server/discover` + `tools/list`. Retorna `McpServerDiscoveryResult`. |
| 121 | `createMcpConnection(req)` | `POST /api/v1/mcp/connections` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`** | Body `CreateMcpConnectionRequest`. Aplica validação *fail-closed* nas políticas por ferramenta. Retorna `ConnectorConnection` (`connector_slug: "mcp-server"`). |
| 122 | `updateMcpToolPolicies(connectionId, req)` | `PUT /api/v1/mcp/connections/{connectionId}/policies` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `UpdateMcpToolPoliciesRequest`. Atualiza `enabled`, confirmação de risco, `permission_mode`, `on_input_required` e `max_calls_per_run`. Retorna `ConnectorConnection`. |
| 123 | `approveMcpToolChange(connectionId, toolKey, req)` | `POST /api/v1/mcp/connections/{connectionId}/tools/{toolKey}/approve-change` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token`, **`Idempotency-Key`** | Body `{ idempotency_key }`. Aprova alteração pendente de descrição ou `input_schema`, atualiza `approved_schema_hash` e remove suspensão. Retorna `ConnectorConnection`. |
| 124 | `checkMcpServerChanges(connectionId)` | `POST /api/v1/mcp/connections/{connectionId}/check-changes` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Body `{}`. Reconsulta `tools/list` e compara `schema_hash` / descrição. Diff de descrição suspende para Agentes (`agents_only`); diff de schema suspende para Fluxos e Agentes (`flows_and_agents`). Retorna `ConnectorConnection`. |
| 125 | `deleteMcpServer(connectionId)` | `DELETE /api/v1/mcp/connections/{connectionId}` | `integrations.manage` | Cookie, `X-Organization-Id`, `X-CSRF-Token` | Bloqueia `409 DEPENDENCY_CONFLICT` se houver vínculo ativo em fluxo `published`/`shadow`; caso contrário remove conexão MCP e capacidades. Retorna `200 OK` com `DeletionResult`. |
| 126 | `listMcpDomainRules()` | `GET /api/v1/admin/mcp-domains` | `super_admin` | Cookie (sem `X-Organization-Id`) | Restrito ao Fundador & CEO (`super_admin`). Retorna `McpDomainAllowlistRule[]`. |
| 127 | `upsertMcpDomainRule(req)` | `POST /api/v1/admin/mcp-domains` *(novo)* ou `PUT /api/v1/admin/mcp-domains/{id}` *(edição)* | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Restrito ao Fundador & CEO. Body `UpsertMcpDomainRuleRequest` (`allowed \| blocked`). Retorna `McpDomainAllowlistRule`. |
| 128 | `deleteMcpDomainRule(id)` | `DELETE /api/v1/admin/mcp-domains/{id}` | `super_admin` | Cookie, `X-CSRF-Token` (sem `X-Organization-Id`) | Restrito ao Fundador & CEO. Retorna `204 No Content`. |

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

Os métodos abaixo pertencem exclusivamente a `IPrototypeTools` ([`src/types/verticeApi.ts`](../src/types/verticeApi.ts) / [`src/services/apiClient.ts`](../src/services/apiClient.ts)) para demonstração local com `VITE_USE_MOCK_API=true` e **NÃO existem nem devem ser implementados** no backend FastAPI:

- `switchDemoRole`
- `unlockCeoTestMode`
- `getDemoAccessHints`
- `getLatestPasswordResetToken`
- `simulateMcpDrift`
- `setMockFailureMode`
- `exportPrototypeSnapshot`
- `resetPrototypeStore`
- `requestPlanChangeDemo`
