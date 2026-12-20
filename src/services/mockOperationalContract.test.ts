import { beforeEach, describe, expect, it } from "vitest";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { MockVerticeApiClient } from "@/services/mockVerticeApiClient";

describe("LV-63 — Contrato Operacional no Mock (ciclo de vida, eventos, gatilhos, auditoria, cotas, módulos e upload)", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    resetApiClientForTests();
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("cancelRun cancela execuções ativas, rejeita 409 INVALID_STATE nas terminais e registra evento run_cancelled + auditoria", async () => {
    const started = await api.startRun({
      idempotency_key: "idem-lv63-start-cancel-01",
      workflow_id: "wf_auto_01",
      mode: "shadow",
      reference: "LOTE-CANCEL-01",
      input: { invoice_id: "NFe-999" },
    });
    expect(started.status).toBe("queued");
    expect(started.retry_of_run_id).toBeNull();
    expect(started.cancel_reason).toBeNull();

    const cancelled = await api.cancelRun(started.id, {
      idempotency_key: "idem-lv63-cancel-01",
      reason: "Solicitado pela controladoria",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancel_reason).toBe("Solicitado pela controladoria");
    expect(cancelled.finished_at).not.toBeNull();

    // Segunda tentativa em execução já cancelada -> 409 INVALID_STATE
    await expect(
      api.cancelRun(started.id, {
        idempotency_key: "idem-lv63-cancel-02",
        reason: "Repetido",
      }),
    ).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 409,
    });

    // Linha do tempo em ordem crescente de seq contém run_started e run_cancelled
    const eventsPage = await api.listRunEvents(started.id);
    expect(eventsPage.items.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < eventsPage.items.length; i += 1) {
      expect(eventsPage.items[i]!.seq).toBeGreaterThan(eventsPage.items[i - 1]!.seq);
    }
    expect(eventsPage.items[0]!.type).toBe("run_started");
    expect(eventsPage.items.some((e) => e.type === "run_cancelled")).toBe(true);

    // Auditoria registra run.cancelled
    const audit = await api.listAuditEvents({ action: "run.cancelled", entity_id: started.id });
    expect(audit.items.length).toBe(1);
    expect(audit.items[0]!.action).toBe("run.cancelled");
  });

  it("retryRun cria nova execução com retry_of_run_id para cancelled/failed/expired e rejeita queued/succeeded", async () => {
    const started = await api.startRun({
      idempotency_key: "idem-lv63-retry-src-01",
      workflow_id: "wf_auto_01",
      mode: "shadow",
      reference: "LOTE-RETRY-01",
      input: { source_batch: "B-42" },
      input_file_ids: ["file_mock_01"],
    });

    // Não permite repetir execução ainda em queued
    await expect(
      api.retryRun(started.id, { idempotency_key: "idem-lv63-retry-fail-01" }),
    ).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 409,
    });

    await api.cancelRun(started.id, { idempotency_key: "idem-lv63-retry-cancel-01" });

    const retried = await api.retryRun(started.id, {
      idempotency_key: "idem-lv63-retry-ok-01",
    });
    expect(retried.id).not.toBe(started.id);
    expect(retried.retry_of_run_id).toBe(started.id);
    expect(retried.mode).toBe("shadow");
    expect(retried.trigger_kind).toBe("retry");
    expect(retried.cancel_reason).toBeNull();
  });

  it("getWorkflowTriggers e rotateWebhookSecret retornam gatilhos, exibem secret uma única vez e nunca vazam segredo na auditoria", async () => {
    const triggersBefore = await api.getWorkflowTriggers("wf_auto_01");
    expect(triggersBefore.webhook).not.toBeNull();
    expect(triggersBefore.webhook?.auth_mode).toBe("hmac");
    expect(triggersBefore.webhook?.url).toContain("/api/v1/hooks/");

    const rotated = await api.rotateWebhookSecret("wf_auto_01", {
      idempotency_key: "idem-lv63-rotate-wh-01",
      auth_mode: "token",
    });
    expect(rotated.auth_mode).toBe("token");
    expect(rotated.secret).toMatch(/^whsec_/);
    expect(rotated.secret_preview).toContain("••••");

    const triggersAfter = await api.getWorkflowTriggers("wf_auto_01");
    expect(triggersAfter.webhook?.auth_mode).toBe("token");
    expect(triggersAfter.webhook?.secret_preview).toBe(rotated.secret_preview);
    expect("secret" in (triggersAfter.webhook ?? {})).toBe(false);

    const audit = await api.listAuditEvents({ action: "workflow.webhook_secret_rotated" });
    expect(audit.items.length).toBe(1);
    expect(JSON.stringify(audit.items[0])).not.toContain(rotated.secret);
  });

  it("listAuditEvents exige audit.view (permitida para org_admin e manager, negada para operator)", async () => {
    const adminAudit = await api.listAuditEvents({ limit: 10 });
    expect(adminAudit.items.length).toBeGreaterThan(0);

    await api.switchDemoRole("manager");
    const managerAudit = await api.listAuditEvents({ limit: 10 });
    expect(managerAudit.items.length).toBeGreaterThan(0);

    await api.switchDemoRole("operator");
    await expect(api.listAuditEvents()).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  it("uploadFile aceita CSV/JSON/XML/ZIP dentro dos limites e rejeita 415 e 413", async () => {
    const client = getApiClient();
    const csv = new File(["sku,qty\nSKU-001,10\n"], "entrada.csv", { type: "text/csv" });
    const uploaded = await client.uploadFile(csv, { purpose: "run_input" });
    expect(uploaded.id).toMatch(/^file_/);
    expect(uploaded.name).toBe("entrada.csv");
    expect(uploaded.content_type).toBe("text/csv");
    expect(uploaded.size_bytes).toBe(csv.size);
    expect(uploaded.sha256).toMatch(/^[a-f0-9]{64}$/);

    const badFile = new File(["binary"], "malware.exe", { type: "application/octet-stream" });
    await expect(client.uploadFile(badFile, { purpose: "run_input" })).rejects.toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
      status: 415,
    });

    const oversized = new Blob([new Uint8Array(16)], { type: "text/csv" });
    Object.defineProperty(oversized, "size", { value: 26 * 1024 * 1024 });
    await expect(client.uploadFile(oversized, { purpose: "run_input" })).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
    });
  });

  it("aplica 403 MODULE_DISABLED em MCP, Freeze Windows e campos SoD/SSO de saveOrgSecuritySettings", async () => {
    await api.switchDemoRole("super_admin");
    await api.updateOrganizationEntitlements("org_atlas_varejo", {
      enabled_modules: ["core_governance"],
    });
    await api.switchDemoRole("org_admin");

    await expect(api.listFreezeWindows()).rejects.toMatchObject({
      code: "MODULE_DISABLED",
      status: 403,
      details: { module: "freeze_windows_sod" },
    });

    await expect(
      api.discoverMcpServer({
        endpoint_url: "https://mcp.atlasvarejo.interno/sse",
        transport: "streamable_http",
        auth_method: "secret_ref",
      }),
    ).rejects.toMatchObject({
      code: "MODULE_DISABLED",
      status: 403,
      details: { module: "mcp_connectors" },
    });

    await expect(
      api.saveOrgSecuritySettings({
        sod_enforced: true,
        mfa_policy: "admins_only",
        sso_enabled: false,
        sso_provider: "none",
        sso_domain: "",
        session_timeout_minutes: 480,
      }),
    ).rejects.toMatchObject({
      code: "MODULE_DISABLED",
      status: 403,
      details: { module: "freeze_windows_sod" },
    });
  });

  it("aplica 409 QUOTA_EXCEEDED em monthly_runs (sem bloquear simulation) e active_agents", async () => {
    await api.switchDemoRole("super_admin");
    const usage = await api.getOrganizationUsage();
    await api.updateOrganizationEntitlements("org_atlas_varejo", {
      monthly_run_limit: 1,
      max_active_agents: usage.active_agents,
    });
    await api.switchDemoRole("org_admin");

    // 1a execução em shadow consome a única cota disponível no mês civil corrente
    const allowedShadow = await api.startRun({
      idempotency_key: "idem-lv63-quota-run-00",
      workflow_id: "wf_auto_01",
      mode: "shadow",
    });
    expect(allowedShadow.mode).toBe("shadow");

    // 2a execução em shadow bloqueada por monthly_runs
    await expect(
      api.startRun({
        idempotency_key: "idem-lv63-quota-run-01",
        workflow_id: "wf_auto_01",
        mode: "shadow",
      }),
    ).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
      status: 409,
      details: { quota: "monthly_runs", limit: 1, used: 1 },
    });

    // simulation nunca bloqueia por cota
    const sim = await api.startRun({
      idempotency_key: "idem-lv63-quota-sim-01",
      workflow_id: "wf_auto_01",
      mode: "simulation",
    });
    expect(sim.mode).toBe("simulation");

    // criar agente bloqueado por active_agents
    await expect(
      api.createAgent({
        name: "Agente Excedente",
        role_kind: "specialist",
      }),
    ).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
      status: 409,
      details: { quota: "active_agents", limit: usage.active_agents, used: usage.active_agents },
    });
  });
});
