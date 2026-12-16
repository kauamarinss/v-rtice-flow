import { beforeEach, describe, expect, it } from "vitest";
import { IDEMPOTENCY_TTL_MS, createIdempotencyKey } from "@/domain/idempotency";
import { MOCK_STORE_KEY, MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import type { MockStore } from "@/services/mock/store";

describe("MockVerticeApiClient — Idempotência fiel na janela de 24 h (LV-51 / A02)", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  it("replay de startRun com mesma chave e mesmo payload devolve a mesma execução sem duplicar listRuns", async () => {
    const before = await api.listRuns();
    const key = createIdempotencyKey();

    const first = await api.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Simulação idempotente LV-51",
    });

    const replay = await api.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Simulação idempotente LV-51",
    });

    expect(replay.id).toBe(first.id);
    expect(replay.started_at).toBe(first.started_at);
    expect(replay.idempotency_key).toBe(key);

    const after = await api.listRuns();
    expect(after.total).toBe(before.total + 1);
    expect(after.items.filter((r) => r.id === first.id)).toHaveLength(1);
  });

  it("retorna 409 IDEMPOTENCY_KEY_REUSED quando a mesma chave é enviada com payload diferente", async () => {
    const key = createIdempotencyKey();

    await api.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Payload original",
    });

    await expect(
      api.startRun({
        idempotency_key: key,
        workflow_id: "wf_auto_01",
        mode: "simulation",
        reference: "Payload alterado",
      }),
    ).rejects.toMatchObject({
      code: "IDEMPOTENCY_KEY_REUSED",
      status: 409,
    });
  });

  it("falha injetada via setMockFailureMode antes da execução não grava registro, permitindo retry único", async () => {
    const before = await api.listRuns();
    const key = createIdempotencyKey();

    await api.setMockFailureMode({
      method: "startRun",
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Falha 500 injetada antes da execução",
    });

    await expect(
      api.startRun({
        idempotency_key: key,
        workflow_id: "wf_auto_01",
        mode: "simulation",
        reference: "Retry após 500",
      }),
    ).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 500,
    });

    // Limpa falha injetada e tenta novamente com a MESMA chave
    await api.setMockFailureMode(null);

    const retried = await api.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Retry após 500",
    });

    const afterFirstSuccess = await api.listRuns();
    expect(afterFirstSuccess.total).toBe(before.total + 1);

    // Replay subsequente devolve exatamente a mesma execução sem duplicar
    const replay = await api.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Retry após 500",
    });
    expect(replay.id).toBe(retried.id);
    expect((await api.listRuns()).total).toBe(before.total + 1);
  });

  it("expira registro após janela de 24 h permitindo nova execução com a mesma chave", async () => {
    const key = createIdempotencyKey();

    const first = await api.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Antes da janela de 24h",
    });

    // Envelhece artificialmente o registro em localStorage além de 24 h
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as MockStore;
    const recordKeys = Object.keys(parsed.idempotency_records);
    expect(recordKeys).toHaveLength(1);
    const expiredIso = new Date(Date.now() - IDEMPOTENCY_TTL_MS - 60_000).toISOString();
    parsed.idempotency_records[recordKeys[0]!]!.created_at = expiredIso;
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

    const freshClient = new MockVerticeApiClient(0);
    const second = await freshClient.startRun({
      idempotency_key: key,
      workflow_id: "wf_auto_01",
      mode: "simulation",
      reference: "Antes da janela de 24h",
    });

    expect(second.id).not.toBe(first.id);
  });

  it("rejeita chave ausente ou fora do formato com 422 VALIDATION_ERROR antes de mutar", async () => {
    const before = await api.listRuns();

    await expect(
      api.startRun({
        idempotency_key: "curta",
        workflow_id: "wf_auto_01",
        mode: "simulation",
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 422,
    });

    expect((await api.listRuns()).total).toBe(before.total);
  });
});
