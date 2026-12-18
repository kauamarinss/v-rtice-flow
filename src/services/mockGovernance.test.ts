import { beforeEach, describe, expect, it } from "vitest";
import { DEMO_USER_PASSWORD } from "./mock/demoCredentials";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "./mockVerticeApiClient";

describe("LV-59 — Governança no mock (alçada, SoD, congelamento e autoria)", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    api = new MockVerticeApiClient(0);
  });

  it("bloqueia decisão de aprovação acima do teto de alçada com 409 GOVERNANCE_BLOCKED (details.ceiling_cents) e libera rejeição", async () => {
    // Loga como Operador (Lucas Ferreira — teto padrão R$ 10.000,00 = 1_000_000 cents)
    await api.login("lucas.ferreira@atlasvarejo.com.br", DEMO_USER_PASSWORD);
    const apr = await api.getApproval("apr_501"); // R$ 48.230,75 > R$ 10.000,00
    expect(apr.requested_by_user_id).toBeNull();

    await expect(
      api.decideApproval("apr_501", {
        idempotency_key: "idem_gov_ceiling_block_01",
        expected_preview_sha256: apr.expected_preview_sha256,
        expected_revision: apr.revision,
        decision: "approved",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "GOVERNANCE_BLOCKED",
      details: {
        rule: "approval_ceiling",
        ceiling_cents: 1_000_000,
      },
    });

    // Rejeição acima do teto nunca é bloqueada pelo teto financeiro
    const rejected = await api.decideApproval("apr_501", {
      idempotency_key: "idem_gov_ceiling_reject_01",
      expected_preview_sha256: apr.expected_preview_sha256,
      expected_revision: apr.revision,
      decision: "rejected",
      justification: "Fornecedor divergente do pedido aprovado.",
    });
    expect(rejected.status).toBe("rejected");
    expect(rejected.decided_by_user_id).toBe("mem_atlas_003");
  });

  it("bloqueia aprovação por SoD (409 GOVERNANCE_BLOCKED, details.rule=sod) quando solicitante tenta decidir a própria aprovação", async () => {
    // Habilita SoD na organização ativa (Atlas Varejo) como Admin
    const currentSec = await api.getOrgSecuritySettings();
    await api.saveOrgSecuritySettings({
      sod_enforced: true,
      mfa_policy: currentSec.mfa_policy,
      sso_enabled: currentSec.sso_enabled,
      sso_provider: currentSec.sso_provider,
      sso_domain: currentSec.sso_domain,
      session_timeout_minutes: currentSec.session_timeout_minutes,
    });

    // apr_502 foi solicitada por Mariana Costa (mem_atlas_002)
    await api.login("mariana.costa@atlasvarejo.com.br", DEMO_USER_PASSWORD);
    const apr = await api.getApproval("apr_502");
    expect(apr.requested_by_user_id).toBe("mem_atlas_002");

    // Mariana não pode aprovar nem rejeitar a própria solicitação com SoD ativa
    await expect(
      api.decideApproval("apr_502", {
        idempotency_key: "idem_gov_sod_approve_01",
        expected_preview_sha256: apr.expected_preview_sha256,
        expected_revision: apr.revision,
        decision: "approved",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "GOVERNANCE_BLOCKED",
      details: {
        rule: "sod",
      },
    });

    await expect(
      api.decideApproval("apr_502", {
        idempotency_key: "idem_gov_sod_reject_01",
        expected_preview_sha256: apr.expected_preview_sha256,
        expected_revision: apr.revision,
        decision: "rejected",
        justification: "Tentativa de auto-rejeição sob SoD.",
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "GOVERNANCE_BLOCKED",
      details: {
        rule: "sod",
      },
    });
  });

  it("bloqueia publicação em janela de congelamento ativa (409 GOVERNANCE_BLOCKED com freeze_window_id e ends_at) e respeita escopo e ordem de avaliação", async () => {
    const now = Date.now();
    const startsAt = new Date(now - 60 * 60 * 1000).toISOString();
    const endsAt = new Date(now + 2 * 60 * 60 * 1000).toISOString();

    const freeze = await api.upsertFreezeWindow({
      title: "Congelamento Fiscal Emergencial",
      reason: "Fechamento extraordinário de apuração ICMS.",
      starts_at: startsAt,
      ends_at: endsAt,
      scope: "financial_only",
      active: true,
    });

    const wfFinance = await api.getWorkflow("wf_auto_01");
    expect(wfFinance.department).toBe("financeiro_fiscal");

    // Ordem de avaliação (§5.2): 409 REVISION_CONFLICT precede 409 GOVERNANCE_BLOCKED
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: wfFinance.revision - 1,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "REVISION_CONFLICT",
    });

    // Com revisão correta, bloqueia por janela de congelamento ativa
    await expect(
      api.transitionWorkflowStatus("wf_auto_01", {
        target_status: "published",
        expected_revision: wfFinance.revision,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "GOVERNANCE_BLOCKED",
      details: {
        rule: "freeze_window",
        freeze_window_id: freeze.id,
        freeze_window_ends_at: freeze.ends_at,
      },
    });

    // Departamento fora do escopo (compras) não é bloqueado por janela financial_only
    const wfCompras = await api.getWorkflow("wf_auto_02");
    expect(wfCompras.department).toBe("compras");
    const promoted = await api.transitionWorkflowStatus("wf_auto_02", {
      target_status: "published",
      expected_revision: wfCompras.revision,
    });
    expect(promoted.status).toBe("published");
    expect(promoted.published_by_user_id).toBe("mem_atlas_001");
  });

  it("bloqueia auto-promoção para shadow e published sob SoD ativa usando last_edited_by_user_id e preenche autoria em runs", async () => {
    const currentSec = await api.getOrgSecuritySettings();
    await api.saveOrgSecuritySettings({
      sod_enforced: true,
      mfa_policy: currentSec.mfa_policy,
      sso_enabled: currentSec.sso_enabled,
      sso_provider: currentSec.sso_provider,
      sso_domain: currentSec.sso_domain,
      session_timeout_minutes: currentSec.session_timeout_minutes,
    });

    // Ricardo Almeida (mem_atlas_001) edita wf_auto_02 -> last_edited_by_user_id = mem_atlas_001
    const wf = await api.getWorkflow("wf_auto_02");
    const patched = await api.patchWorkflowDraft("wf_auto_02", {
      expected_revision: wf.revision,
      ops: [{ op: "update_metadata", changes: { description: "Descrição atualizada sob SoD" } }],
    });
    expect(patched.last_edited_by_user_id).toBe("mem_atlas_001");

    // Ricardo não pode promover para shadow nem published com SoD ativa
    await expect(
      api.transitionWorkflowStatus("wf_auto_02", {
        target_status: "shadow",
        expected_revision: patched.revision,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: "GOVERNANCE_BLOCKED",
      details: { rule: "sod" },
    });

    // Retornar para archived não é bloqueado por SoD
    const archived = await api.transitionWorkflowStatus("wf_auto_02", {
      target_status: "archived",
      expected_revision: patched.revision,
    });
    expect(archived.status).toBe("archived");

    // Execução manual preenche triggered_by_user_id e trigger_kind = "manual"
    const run = await api.startRun({
      idempotency_key: "idem_gov_manual_run_01",
      workflow_id: "wf_auto_01",
      mode: "simulation",
    });
    expect(run.triggered_by_user_id).toBe("mem_atlas_001");
    expect(run.trigger_kind).toBe("manual");
  });
});
