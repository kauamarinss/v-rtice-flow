import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import { VerticeApiError } from "@/types/verticeApi";

describe("LV-34 (A21 & A10) — Fidelidade do Mock (401/403, isolamento, failureMode e Zod)", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    window.localStorage.clear();
    resetApiClientForTests();
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetApiClientForTests();
  });

  it("retorna cópias serializadas isoladas (mutar retorno não corrompe estado interno do mock)", async () => {
    const wf1 = await api.getWorkflow("wf_auto_01");
    const originalName = wf1.name;
    const originalNodeLabel = wf1.graph.nodes[0]!.label;

    wf1.name = "MUTADO EM MEMÓRIA";
    wf1.graph.nodes[0]!.label = "NÓ CORROMPIDO";
    wf1.graph.nodes.push({
      id: "injected_node",
      kind: "deterministic",
      label: "Intruso",
      config: {},
      position: { x: 0, y: 0 },
    });

    const wf2 = await api.getWorkflow("wf_auto_01");
    expect(wf2.name).toBe(originalName);
    expect(wf2.graph.nodes[0]!.label).toBe(originalNodeLabel);
    expect(wf2.graph.nodes.some((n) => n.id === "injected_node")).toBe(false);

    const session1 = await api.getSession();
    if (!session1.authenticated) throw new Error("Expected authenticated session");
    session1.user.name = "Hacker";
    const session2 = await api.getSession();
    if (!session2.authenticated) throw new Error("Expected authenticated session");
    expect(session2.user.name).not.toBe("Hacker");
  });

  it("retorna 401 UNAUTHORIZED para métodos privados quando sessão está anônima e mantém os 10 métodos públicos + IPrototypeTools acessíveis", async () => {
    const loggedOut = await api.logout();
    expect(loggedOut).toEqual({ authenticated: false });

    // Métodos privados representativos de todos os domínios devem lançar 401
    const privateCalls: Array<() => Promise<unknown>> = [
      () => api.listOrganizations(),
      () => api.getMyProfile(),
      () => api.getNotificationPreferences(),
      () => api.listWorkflows(),
      () => api.getWorkflow("wf_auto_01"),
      () => api.listRuns(),
      () => api.listApprovals(),
      () => api.listQuarantines(),
      () => api.getOperationsOverview({ period: "7d" }),
      () => api.getNavigationCounts(),
      () => api.listConnectors(),
      () => api.listConnections(),
      () => api.listAiProviders(),
      () => api.listVariables(),
      () => api.listAgents(),
      () => api.listDepartments(),
      () => api.listRoles(),
      () => api.listMembers(),
      () => api.listFreezeWindows(),
      () => api.getOrgSecuritySettings(),
      () => api.listTemplates(),
      () => api.listNotifications(),
      () => api.getOrganizationUsage(),
      () => api.getPlatformOverview(),
    ];

    for (const call of privateCalls) {
      await expect(call()).rejects.toMatchObject({
        name: "VerticeApiError",
        code: "UNAUTHORIZED",
        status: 401,
        message: "Sessão não autenticada.",
      });
    }

    // Lista exata dos 10 métodos públicos isentos de 401
    expect(await api.getSession()).toEqual({ authenticated: false });
    expect(await api.logout()).toEqual({ authenticated: false });
    const ssoDiscovered = await api.discoverSso({ email: "patricia.lima@prismacontabil.com.br" });
    expect(ssoDiscovered.sso_enabled).toBe(true);
    const ssoStarted = await api.startSso({ email: "patricia.lima@prismacontabil.com.br" });
    expect(ssoStarted.authorization_url).toContain("/login?sso=success");
    await api.logout();
    await expect(
      api.requestPasswordReset("ricardo.almeida@atlasvarejo.com.br"),
    ).resolves.toBeUndefined();
    const resetToken = await api.getLatestPasswordResetToken("ricardo.almeida@atlasvarejo.com.br");
    expect(resetToken).toBeTruthy();
    await expect(api.confirmPasswordReset(resetToken!, "NovaSenha2026")).resolves.toBeUndefined();
    const inviteResolution = await api.resolveInviteToken("atlas-camila-2026");
    expect(inviteResolution.status).toBe("valid");

    // IPrototypeTools não passa pela regra de 401 de produção
    const hints = await api.getDemoAccessHints();
    expect(hints.ceoEmail).toBeTruthy();
    expect(hints.demoMfaCode).toBeTruthy();
    expect(hints.demoMfaRecoveryCode).toBeTruthy();
    await expect(api.setMockFailureMode(null)).resolves.toBeUndefined();

    // login e acceptInvite autenticam a partir de sessão anônima
    const accepted = await api.acceptInvite("atlas-camila-2026", {
      name: "Camila Nogueira",
      email: "camila.nogueira@atlasvarejo.com.br",
      password: "Convite2026",
    });
    expect(accepted.authenticated).toBe(true);

    // verifyMfaChallenge também é público (isento de 401 UNAUTHORIZED)
    await api.logout();
    const mfaPrompt = await api.login("ricardo.almeida@atlasvarejo.com.br", "Vertice2026");
    expect(mfaPrompt.status).toBe("mfa_required");
    if (mfaPrompt.status !== "mfa_required") throw new Error("Expected mfa_required");
    const relogged = await api.verifyMfaChallenge({
      challenge_id: mfaPrompt.challenge_id,
      code: hints.demoMfaCode,
    });
    expect(relogged.authenticated).toBe(true);
  });

  it("valida 403 FORBIDDEN via resolveEffectivePermissions nas mutações protegidas críticas", async () => {
    // 1. Perfil operator (sem workflows.edit, workflows.publish, reconciliation.execute, integrations.manage, ai_providers.manage, agents.manage, team.manage, settings.manage)
    await api.switchDemoRole("operator");

    const operatorForbiddenOps: Array<() => Promise<unknown>> = [
      () => api.createWorkflow({ origin: "blank_assistant", name: "Bloqueado" }),
      () => api.patchWorkflowDraft("wf_auto_01", { expected_revision: 7, ops: [] }),
      () =>
        api.transitionWorkflowStatus("wf_auto_01", {
          target_status: "published",
          expected_revision: 7,
        }),
      () =>
        api.reconcileExternalOp("ext_901", {
          idempotency_key: "idem-operator-forbidden-01",
          action: "verify_remote",
        }),
      () =>
        api.createConnection({
          connector_slug: "sap-s4hana",
          account_label: "Bloqueado",
          environment: "shadow",
        }),
      () =>
        api.upsertAiProvider({
          kind: "openai",
          display_name: "Bloqueado",
          monthly_budget_cents: 100_000,
        }),
      () =>
        api.createAgent({
          name: "Bloqueado",
          role_kind: "specialist",
          department_label: "Financeiro/Fiscal",
          description: "Sem permissão",
        }),
      () =>
        api.upsertRole({
          name: "Cargo Inválido",
          base_role: "operator",
          permissions: ["inbox.view"],
          default_approval_ceiling_cents: 0,
        }),
      () =>
        api.saveOrgSecuritySettings({
          sod_enforced: true,
          mfa_policy: "admins_only",
          sso_enabled: false,
          sso_provider: "none",
          sso_domain: "atlasvarejo.com.br",
          session_timeout_minutes: 480,
        }),
      () =>
        api.upsertFreezeWindow({
          title: "Janela",
          reason: "Teste",
          starts_at: "2026-12-20T00:00:00Z",
          ends_at: "2026-12-21T00:00:00Z",
          scope: "all_production",
          active: true,
        }),
      () => api.getPlatformOverview(),
    ];

    for (const op of operatorForbiddenOps) {
      await expect(op()).rejects.toMatchObject({
        name: "VerticeApiError",
        code: "FORBIDDEN",
        status: 403,
        message: "Permissão insuficiente para esta operação.",
      });
    }

    // 2. Perfil manager pode editar workflows e agentes, mas não gerenciar equipe, segurança, IA BYOK ou painel CEO
    await api.switchDemoRole("manager");
    const createdByManager = await api.createWorkflow({
      origin: "blank_assistant",
      name: "Criado pelo Gestor",
    });
    expect(createdByManager.id).toBeTruthy();

    await expect(
      api.upsertDepartment({ name: "Sem Permissão", color_hint: "neutral" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });

    await expect(
      api.saveOrgSecuritySettings({
        sod_enforced: true,
        mfa_policy: "admins_only",
        sso_enabled: false,
        sso_provider: "none",
        sso_domain: "atlasvarejo.com.br",
        session_timeout_minutes: 480,
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });

    await expect(
      api.upsertAiProvider({
        kind: "openai",
        display_name: "Sem Permissão",
        monthly_budget_cents: 100_000,
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });

    // 3. Perfil org_admin pode gerenciar segurança/equipe, mas não endpoints exclusivos do CEO (super_admin)
    await api.switchDemoRole("org_admin");
    await expect(api.getPlatformOverview()).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });
    await expect(
      api.updateOrganizationEntitlements("org_atlas_varejo", { monthly_run_limit: 99_999 }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });
    await expect(
      api.upsertMcpDomainRule({
        domain_pattern: "*.blocked.test",
        status: "blocked",
        note: "Restrito ao CEO",
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });

    // 4. Papel personalizado (Auditor Fiscal: sem approvals.decide) recebe 403 ao decidir aprovação
    await api.login("renata.barros@atlasvarejo.com.br", "Vertice2026");
    const apr = await api.getApproval("apr_501");
    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_auditor_denied",
        expected_preview_sha256: apr.expected_preview_sha256,
        decision: "approved",
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
      message: "Permissão insuficiente para esta operação.",
    });
  });

  it("injeta e limpa falhas via IPrototypeTools.setMockFailureMode (por método e global)", async () => {
    const client = getApiClient();
    const proto = getPrototypeTools();

    // 1. Falha direcionada a um único método
    await proto.setMockFailureMode({
      method: "listWorkflows",
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Motor temporariamente indisponível.",
    });

    await expect(client.listWorkflows()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "SERVICE_UNAVAILABLE",
      status: 503,
      message: "Motor temporariamente indisponível.",
    });

    // Outros métodos continuam operando normalmente
    const runs = await client.listRuns();
    expect(runs.items.length).toBeGreaterThan(0);

    // 2. Falha global (method omitido)
    await proto.setMockFailureMode({
      status: 500,
      code: "INTERNAL_ERROR",
    });

    await expect(client.listRuns()).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 500,
    });
    await expect(client.getSession()).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 500,
    });

    // 3. Limpar com null restaura operação normal
    await proto.setMockFailureMode(null);
    const restoredWorkflows = await client.listWorkflows();
    expect(restoredWorkflows.items.length).toBeGreaterThan(0);
  });

  it("valida saídas do createLazyMockApiClient com schemas Zod em MODE === 'test' e lança 502 se houver float em *_cents", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = getApiClient();

    // Inicializa store válido em localStorage
    const validSession = await client.getSession();
    expect(validSession.authenticated).toBe(true);

    // Corrompe monthly_ai_budget_cents com float no store persistido
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as {
      organizations: Array<{ monthly_ai_budget_cents: number }>;
      roles: Array<{ default_approval_ceiling_cents: number | null }>;
    };
    parsed.organizations[0]!.monthly_ai_budget_cents = 1500000.25;
    parsed.roles[0]!.default_approval_ceiling_cents = 999.5;
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

    try {
      await client.getSession();
      throw new Error("Expected 502 contract violation on session");
    } catch (err) {
      expect(err).toBeInstanceOf(VerticeApiError);
      expect(err).toMatchObject({
        code: "INTERNAL_ERROR",
        status: 502,
        message: "Resposta da API fora do contrato.",
      });
    }

    try {
      await client.listRoles();
      throw new Error("Expected 502 contract violation on roles");
    } catch (err) {
      expect(err).toBeInstanceOf(VerticeApiError);
      expect(err).toMatchObject({
        code: "INTERNAL_ERROR",
        status: 502,
        message: "Resposta da API fora do contrato.",
      });
    }

    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it("LV-50 (A12): rejeita senha incorreta com 401 INVALID_CREDENTIALS e bloqueia após 5 falhas com 423 ACCOUNT_LOCKED", async () => {
    const hints = await api.getDemoAccessHints();
    expect(hints.demoUserPassword).toBeTruthy();

    await api.logout();
    const targetEmail = "ricardo.almeida@atlasvarejo.com.br";

    // 4 falhas consecutivas -> 401 INVALID_CREDENTIALS com mensagem genérica
    for (let i = 1; i <= 4; i += 1) {
      await expect(api.login(targetEmail, `errada-${i}`)).rejects.toMatchObject({
        name: "VerticeApiError",
        code: "INVALID_CREDENTIALS",
        status: 401,
        message: "E-mail ou senha incorretos.",
      });
    }

    // 5ª falha -> 423 ACCOUNT_LOCKED com retry_after_seconds de 15 minutos (900 s)
    await expect(api.login(targetEmail, "errada-5")).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "ACCOUNT_LOCKED",
      status: 423,
      details: { retry_after_seconds: 900 },
    });

    // Mesmo com a senha correta durante o bloqueio, continua 423 ACCOUNT_LOCKED
    await expect(api.login(targetEmail, hints.demoUserPassword)).rejects.toMatchObject({
      code: "ACCOUNT_LOCKED",
      status: 423,
    });

    // Outro e-mail não é afetado e autentica com a senha única de demonstração
    const otherLogin = await api.login("mariana.costa@atlasvarejo.com.br", hints.demoUserPassword);
    expect(otherLogin.status).toBe("authenticated");
    if (otherLogin.status !== "authenticated") throw new Error("Expected authenticated login");
    expect(otherLogin.session.authenticated).toBe(true);
  });

  it("LV-50 (A29 & A32): retorna 409 DUPLICATE_RESOURCE com field_errors, 409 DEPENDENCY_CONFLICT com details e retryAfterSeconds no failureMode", async () => {
    // 1. Variável duplicada -> 409 DUPLICATE_RESOURCE com field_errors em key
    await api.upsertVariable({
      key: "CHAVE_UNICA_LV50",
      value: "100",
      is_secret: false,
      environment: "production",
      description: "Original",
    });

    await expect(
      api.upsertVariable({
        key: "CHAVE_UNICA_LV50",
        value: "200",
        is_secret: false,
        environment: "production",
        description: "Duplicada",
      }),
    ).rejects.toMatchObject({
      code: "DUPLICATE_RESOURCE",
      status: 409,
      field_errors: [expect.objectContaining({ field: "key" })],
    });

    // 2. Departamento duplicado -> 409 DUPLICATE_RESOURCE com field_errors em name
    await expect(
      api.upsertDepartment({
        name: "Financeiro/Fiscal",
        color_hint: "terracotta",
      }),
    ).rejects.toMatchObject({
      code: "DUPLICATE_RESOURCE",
      status: 409,
      field_errors: [expect.objectContaining({ field: "name" })],
    });

    // 3. Exclusão de departamento com automações -> 409 DEPENDENCY_CONFLICT com details.blocking_dependencies
    const depts = await api.listDepartments();
    const finDept = depts.find((d) => d.slug === "financeiro_fiscal")!;
    await expect(api.deleteDepartment(finDept.id)).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: expect.arrayContaining([
          expect.objectContaining({ type: "workflow" }),
        ]),
      },
    });

    // 4. Exclusão de variável vinculada a conexão -> 409 DEPENDENCY_CONFLICT com details.blocking_dependencies
    const secretVar = await api.upsertVariable({
      key: "SECRET_CONEXAO_LV50",
      value: "super-secret",
      is_secret: true,
      environment: "production",
      description: "Segredo vinculado",
    });
    const conn = await api.createConnection({
      connector_slug: "custom-rest-api",
      account_label: "ERP LV-50",
      environment: "production",
      config_values: {
        base_url: "https://erp.lv50.internal/api",
        auth_header_name: "Authorization (Bearer)",
        timeout_ms: "5000",
        credential_secret_ref: secretVar.key,
      },
    });
    await expect(api.deleteVariable(secretVar.id)).rejects.toMatchObject({
      code: "DEPENDENCY_CONFLICT",
      status: 409,
      details: {
        blocking_dependencies: [{ id: conn.id, label: conn.account_label, type: "connection" }],
      },
    });

    // 5. setMockFailureMode com retryAfterSeconds preenche details.retry_after_seconds
    await api.setMockFailureMode({
      method: "listWorkflows",
      status: 429,
      code: "RATE_LIMITED",
      retryAfterSeconds: 25,
    });
    await expect(api.listWorkflows()).rejects.toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
      details: { retry_after_seconds: 25 },
    });
    await api.setMockFailureMode(null);
  });

  it("LV-58 — aplica refinamentos de workflows.publish, workflows.edit e runs.execute no mock", async () => {
    const hints = await api.getDemoAccessHints();
    // Garante que estamos como admin da organização para criar papéis e membros de teste
    await api.switchDemoRole("org_admin");

    // Cria 3 papéis personalizados distintos:
    // 1) Editor puro (workflows.view + workflows.edit, sem workflows.publish e sem runs.execute)
    const editorOnlyRole = await api.upsertRole({
      name: "Editor Sem Publicacao",
      base_role: "operator",
      permissions: ["workflows.view", "workflows.edit", "runs.view"],
      default_approval_ceiling_cents: 0,
    });
    // 2) Publicador puro (workflows.view + workflows.publish, sem workflows.edit)
    const publisherOnlyRole = await api.upsertRole({
      name: "Publicador Sem Edicao",
      base_role: "operator",
      permissions: ["workflows.view", "workflows.publish", "runs.view"],
      default_approval_ceiling_cents: 0,
    });
    // 3) Operador sem runs.execute
    const operatorWithoutExecRole = await api.upsertRole({
      name: "Operador Sem Execucao",
      base_role: "operator",
      permissions: ["inbox.view", "workflows.view", "runs.view"],
      default_approval_ceiling_cents: 1_000_000,
    });

    const editorMember = await api.inviteMember({
      name: "Eduardo Editor",
      email: "eduardo.editor@atlasvarejo.com.br",
      role_id: editorOnlyRole.id,
      department_ids: ["dept_atlas_fin"],
      approval_ceiling_cents: 0,
    });
    const publisherMember = await api.inviteMember({
      name: "Paula Publicadora",
      email: "paula.publicadora@atlasvarejo.com.br",
      role_id: publisherOnlyRole.id,
      department_ids: ["dept_atlas_fin"],
      approval_ceiling_cents: 0,
    });
    const noExecMember = await api.inviteMember({
      name: "Otavio Sem Execucao",
      email: "otavio.noexec@atlasvarejo.com.br",
      role_id: operatorWithoutExecRole.id,
      department_ids: ["dept_atlas_fin"],
      approval_ceiling_cents: 1_000_000,
    });

    // Ativa os 3 colaboradores via acceptInvite
    await api.logout();
    await api.acceptInvite(editorMember.invite_token!, {
      name: editorMember.name,
      email: editorMember.email,
      password: hints.demoUserPassword,
    });

    // 1. Usuário só com edit:
    // - recebe 403 ao publicar (published) e ao promover para shadow
    const wfBefore = await api.getWorkflow("wf_auto_01");
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: wfBefore.revision,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // Move para draft_only (permitido só com edit!)
    const asDraft = await api.transitionWorkflowStatus("wf_auto_01", {
      target_status: "draft_only",
      expected_revision: wfBefore.revision,
    });
    expect(asDraft.status).toBe("draft_only");

    // Tenta promover draft_only -> shadow só com edit -> 403
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "shadow",
        expected_revision: asDraft.revision,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // Simulação passa só com edit
    const simRun = await api.startRun({
      idempotency_key: "idem-lv58-editor-sim-001",
      workflow_id: "wf_auto_01",
      mode: "simulation",
    });
    expect(simRun.mode).toBe("simulation");

    // Sem runs.execute, shadow falha com 403
    await expect(
      api.startRun({
        idempotency_key: "idem-lv58-editor-shadow-001",
        workflow_id: "wf_auto_01",
        mode: "shadow",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // 2. Usuário só com publish (sem edit):
    await api.logout();
    await api.acceptInvite(publisherMember.invite_token!, {
      name: publisherMember.name,
      email: publisherMember.email,
      password: hints.demoUserPassword,
    });

    // Promove para shadow e depois published sem possuir workflows.edit!
    const asShadow = await api.transitionWorkflowStatus("wf_auto_01", {
      target_status: "shadow",
      expected_revision: asDraft.revision,
    });
    expect(asShadow.status).toBe("shadow");

    const asPublished = await api.transitionWorkflowStatus("wf_auto_01", {
      target_status: "published",
      expected_revision: asShadow.revision,
    });
    expect(asPublished.status).toBe("published");

    // Não consegue voltar para draft_only nem arquivar nem simular sem workflows.edit
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "draft_only",
        expected_revision: asPublished.revision,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "archived",
        expected_revision: asPublished.revision,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    await expect(
      api.startRun({
        idempotency_key: "idem-lv58-pub-sim-001",
        workflow_id: "wf_auto_01",
        mode: "simulation",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // 3. Operador sem runs.execute recebe 403 em produção e sombra
    await api.logout();
    await api.acceptInvite(noExecMember.invite_token!, {
      name: noExecMember.name,
      email: noExecMember.email,
      password: hints.demoUserPassword,
    });

    await expect(
      api.startRun({
        idempotency_key: "idem-lv58-noexec-prod-001",
        workflow_id: "wf_auto_01",
        mode: "production",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
    await expect(
      api.startRun({
        idempotency_key: "idem-lv58-noexec-shadow-001",
        workflow_id: "wf_auto_01",
        mode: "shadow",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });

    // 4. Operador padrão (Lucas Ferreira) possui runs.execute por padrão: consegue rodar produção e sombra, mas não simulação
    await api.logout();
    const opLogin = await api.login("lucas.ferreira@atlasvarejo.com.br", hints.demoUserPassword);
    expect(opLogin.status).toBe("authenticated");

    const prodRun = await api.startRun({
      idempotency_key: "idem-lv58-op-prod-001",
      workflow_id: "wf_auto_01",
      mode: "production",
    });
    expect(prodRun.mode).toBe("production");

    const shadowRun = await api.startRun({
      idempotency_key: "idem-lv58-op-shadow-001",
      workflow_id: "wf_auto_01",
      mode: "shadow",
    });
    expect(shadowRun.mode).toBe("shadow");

    await expect(
      api.startRun({
        idempotency_key: "idem-lv58-op-sim-001",
        workflow_id: "wf_auto_01",
        mode: "simulation",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", status: 403 });
  });
});
