import {
  VerticeApiError,
  type Approval,
  type ApprovalStatus,
  type DecideApprovalRequest,
  type ExternalOp,
  type IVerticeApiClient,
  type OverviewPeriod,
  type PatchDraftRequest,
  type QuarantineRecord,
  type ReconcileExternalOpRequest,
  type ReconcileRequest,
  type ResolveQuarantineRequest,
  type RunDetail,
  type RunFilter,
  type RunSummary,
  type StartRunRequest,
  type ValidationIssue,
  type ValidationReport,
  type WorkflowDetail,
  type WorkflowSummary,
} from "@/types/verticeApi";
import {
  calculateItemLineCents,
  centsToDecimal,
  exceedsAllowanceCeilingDecimal,
  isDifferentFromSuggested,
  maxAllowanceQty,
  normalizeDecimalQuantityInput,
  parseCanonicalDecimalScaled,
} from "@/lib/format";
import { createSeedStore, type MockStore } from "./mockSeed";
import { computeOverview } from "./mockOverview";

export const MOCK_STORE_KEY = "vertice_mock_store_v2_1_1";

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const delay = (ms = 120) => new Promise((r) => setTimeout(r, ms));

function toSummary(w: WorkflowDetail): WorkflowSummary {
  const { graph: _g, budget_cap_cents: _b, currency: _c, ...rest } = w;
  return rest;
}
function toRunSummary(r: RunDetail): RunSummary {
  const { steps: _s, idempotency_key: _i, ...rest } = r;
  return rest;
}

function isStoreSchemaCurrent(parsed: Partial<MockStore> | null | undefined): parsed is MockStore {
  if (!parsed || parsed.version !== "2.1.1") return false;
  if (!Array.isArray(parsed.activity) || !Array.isArray(parsed.quarantine) || !Array.isArray(parsed.external_ops)) {
    return false;
  }
  if (
    !Array.isArray(parsed.approvals) ||
    !parsed.approvals.every(
      (a) =>
        Array.isArray(a.items) &&
        typeof a.expected_preview_sha256 === "string" &&
        a.items.every(
          (it) =>
            typeof it.approved_qty_decimal === "string" &&
            (it.evidence.kind !== "stock_turnover" || typeof it.evidence.wms_position.coverage_days_decimal === "string"),
        ),
    )
  ) {
    return false;
  }
  if (!parsed.quarantine.every((q) => Array.isArray(q.rows) && typeof q.total_rows_ingested === "number")) {
    return false;
  }
  return true;
}

/** Cliente mock: estado local persistido em localStorage (no servidor/SSR usa memória). */
export class MockVerticeApiClient implements IVerticeApiClient {
  readonly isMockMode = true;
  private memory: MockStore | null = null;

  constructor(private readonly latencyMs = 120) {}

  private load(): MockStore {
    if (typeof window === "undefined" || !window.localStorage) {
      this.memory ??= createSeedStore();
      return this.memory;
    }
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<MockStore>;
        if (isStoreSchemaCurrent(parsed)) return parsed;
      } catch {
        /* reseed below */
      }
    }
    const seed = createSeedStore();
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(seed));
    return seed;
  }

  private save(store: MockStore) {
    if (typeof window === "undefined" || !window.localStorage) {
      this.memory = store;
      return;
    }
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(store));
  }

  resetStore() {
    this.memory = null;
    if (typeof window !== "undefined") window.localStorage?.removeItem(MOCK_STORE_KEY);
  }

  private async tick() {
    if (this.latencyMs > 0) await delay(this.latencyMs);
  }

  async listWorkflows() {
    await this.tick();
    return this.load().workflows.map(toSummary);
  }

  async getWorkflow(id: string) {
    await this.tick();
    const wf = this.load().workflows.find((w) => w.id === id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
    return clone(wf);
  }

  async patchWorkflowDraft(id: string, req: PatchDraftRequest) {
    await this.tick();
    const store = this.load();
    const wf = store.workflows.find((w) => w.id === id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, `Fluxo ${id} não encontrado.`);
    if (wf.revision !== req.expected_revision) {
      throw new VerticeApiError(
        "REVISION_CONFLICT",
        409,
        `Revisão esperada ${req.expected_revision}, atual ${wf.revision}.`,
      );
    }
    const g = wf.graph;
    for (const op of req.ops) {
      switch (op.op) {
        case "add_node":
          g.nodes.push(op.node);
          break;
        case "update_node": {
          const node = g.nodes.find((x) => x.id === op.node_id);
          if (node) Object.assign(node, op.changes);
          break;
        }
        case "remove_node":
          g.nodes = g.nodes.filter((x) => x.id !== op.node_id);
          g.edges = g.edges.filter((x) => x.source !== op.node_id && x.target !== op.node_id);
          break;
        case "add_edge":
          g.edges.push(op.edge);
          break;
        case "remove_edge":
          g.edges = g.edges.filter((x) => x.id !== op.edge_id);
          break;
        case "update_metadata":
          if (op.changes.name !== undefined) wf.name = op.changes.name;
          if (op.changes.description !== undefined) wf.description = op.changes.description;
          break;
      }
    }
    wf.revision += 1;
    wf.node_count = g.nodes.length;
    wf.updated_at = new Date().toISOString();
    this.save(store);
    return clone(wf);
  }

  /** Pré-checagem estrutural simulada no cliente — NÃO é o compilador do servidor. */
  async validateWorkflow(id: string): Promise<ValidationReport> {
    const wf = await this.getWorkflow(id);
    const issues: ValidationIssue[] = [];
    const ids = new Set(wf.graph.nodes.map((x) => x.id));
    for (const edge of wf.graph.edges) {
      if (!ids.has(edge.source) || !ids.has(edge.target))
        issues.push({ severity: "error", code: "DANGLING_EDGE", message: `Conexão ${edge.id} aponta para etapa inexistente.` });
    }
    for (const node of wf.graph.nodes) {
      const hasIn = wf.graph.edges.some((x) => x.target === node.id);
      const hasOut = wf.graph.edges.some((x) => x.source === node.id);
      if (node.kind !== "source" && !hasIn)
        issues.push({ severity: "error", code: "UNREACHABLE_NODE", message: `"${node.label}" não recebe nenhuma conexão.`, node_id: node.id });
      if (node.kind !== "terminal" && !hasOut)
        issues.push({ severity: "warning", code: "DEAD_END", message: `"${node.label}" não leva a nenhuma etapa.`, node_id: node.id });
    }
    return {
      workflow_id: id,
      revision: wf.revision,
      validation_source: "mock_client_preview",
      valid: !issues.some((i) => i.severity === "error"),
      issues,
      checked_at: new Date().toISOString(),
    };
  }

  async listRuns(filter: RunFilter = {}) {
    await this.tick();
    return this.load()
      .runs.filter(
        (r) =>
          (!filter.workflow_id || r.workflow_id === filter.workflow_id) &&
          (!filter.status || r.status === filter.status) &&
          (!filter.mode || r.mode === filter.mode),
      )
      .map(toRunSummary);
  }

  async getRun(id: string) {
    await this.tick();
    const run = this.load().runs.find((r) => r.id === id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, `Execução ${id} não encontrada.`);
    return clone(run);
  }

  async startRun(req: StartRunRequest) {
    await this.tick();
    const store = this.load();
    const wf = store.workflows.find((w) => w.id === req.workflow_id);
    if (!wf) throw new VerticeApiError("NOT_FOUND", 404, "Fluxo não encontrado.");
    if (req.mode === "production" && wf.status !== "published")
      throw new VerticeApiError("INVALID_STATE", 422, "Somente fluxos publicados executam em produção.");
    const now = new Date().toISOString();
    const id = `run_${1000 + store.runs.length + 43}`;
    const run: RunDetail = {
      id,
      workflow_id: wf.id,
      workflow_code: wf.code,
      workflow_name: wf.name,
      mode: req.mode,
      status: "queued",
      started_at: now,
      finished_at: null,
      amount_decimal: null,
      reference: "Simulação manual",
      idempotency_key: `idem_${id}`,
      steps: [],
    };
    store.runs.unshift(run);
    this.save(store);
    return clone(run);
  }

  async getExternalOp(idOrRunId: string): Promise<ExternalOp> {
    await this.tick();
    const op = this.load().external_ops.find((x) => x.id === idOrRunId || x.run_id === idOrRunId);
    if (!op) throw new VerticeApiError("NOT_FOUND", 404, `Operação externa ${idOrRunId} não encontrada.`);
    return clone(op);
  }

  async reconcileExternalOp(idOrRunId: string, req: ReconcileExternalOpRequest): Promise<ExternalOp> {
    await this.tick();
    const store = this.load();
    const op = store.external_ops.find((x) => x.id === idOrRunId || x.run_id === idOrRunId);
    if (!op) throw new VerticeApiError("NOT_FOUND", 404, "Operação externa não encontrada.");
    const run = store.runs.find((r) => r.id === op.run_id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução vinculada não encontrada.");

    if (run.mode !== "production") {
      throw new VerticeApiError(
        "INVALID_STATE",
        422,
        "Apenas execuções em produção podem operar reconciliação de efeito externo.",
      );
    }
    if (req.expected_revision !== undefined && op.revision !== req.expected_revision) {
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Esta operação externa foi atualizada por outro operador.");
    }
    if (run.status !== "requires_reconciliation" || op.status !== "uncertain") {
      throw new VerticeApiError("INVALID_STATE", 422, "Esta operação externa já foi reconciliada.");
    }

    const note = req.note?.trim() ?? "";
    const remoteRef = req.remote_ref?.trim() ?? "";
    const now = new Date().toISOString();

    switch (req.action) {
      case "verify_remote": {
        op.last_verification = {
          checked_at: now,
          remote_found: false,
          remote_status: "Simulação local (Mocks Locais) · Nenhum registro efetivado na massa demonstrativa",
          suggested_remote_ref: null,
          summary: `Simulação visual de interface para ${op.idempotency_key} (nenhuma chamada real ao SAP S/4HANA foi realizada): nenhuma fatura efetivada automaticamente consta no mock local. Se houve escrituração manual pela controladoria, registre a referência em "Marcar como já efetivado"; caso contrário, autorize 1 única tentativa ou aborte.`,
        };
        op.audit_log.push({
          at: now,
          action: "verify_remote",
          ...(note ? { note } : {}),
        });
        op.revision += 1;
        break;
      }
      case "mark_already_committed": {
        if (!remoteRef) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Informe a referência remota (remote_ref) comprovando o efeito já gravado.",
          );
        }
        if (!note) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Nota auditada obrigatória para marcar a operação como já efetivada.",
          );
        }
        op.status = "committed";
        op.remote_ref = remoteRef;
        op.audit_log.push({
          at: now,
          action: "mark_already_committed",
          remote_ref: remoteRef,
          note,
        });
        op.revision += 1;
        run.status = "succeeded";
        run.finished_at = now;
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.status = "succeeded";
            step.finished_at = now;
            step.output_summary = `Reconciliado (simulação local) com referência remota ${remoteRef}`;
          }
        }
        break;
      }
      case "authorize_single_retry": {
        if (!note) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Nota auditada obrigatória para autorizar uma única nova tentativa.",
          );
        }
        op.status = "retry_authorized";
        op.audit_log.push({
          at: now,
          action: "authorize_single_retry",
          note,
        });
        op.revision += 1;
        run.status = "queued";
        run.finished_at = null;
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.status = "queued";
            step.output_summary = "1 única tentativa autorizada sob a mesma chave de idempotência (simulação local)";
          }
        }
        break;
      }
      case "abort": {
        if (!note) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            "Nota auditada obrigatória para abortar a operação externa.",
          );
        }
        op.status = "aborted";
        op.audit_log.push({
          at: now,
          action: "abort",
          note,
        });
        op.revision += 1;
        run.status = "cancelled";
        run.finished_at = now;
        for (const step of run.steps) {
          if (step.status === "requires_reconciliation") {
            step.status = "cancelled";
            step.finished_at = now;
            step.output_summary = "Operação abortada por decisão auditada (simulação local)";
          }
        }
        break;
      }
    }

    this.save(store);
    return clone(op);
  }

  async reconcileRun(id: string, req: ReconcileRequest) {
    const store = this.load();
    const hasExtOp = store.external_ops.some((x) => x.run_id === id);
    if (hasExtOp) {
      await this.reconcileExternalOp(id, {
        action: req.action,
        ...(req.note !== undefined ? { note: req.note } : {}),
        ...(req.remote_ref !== undefined ? { remote_ref: req.remote_ref } : {}),
      });
      return this.getRun(id);
    }
    await this.tick();
    const run = store.runs.find((r) => r.id === id);
    if (!run) throw new VerticeApiError("NOT_FOUND", 404, "Execução não encontrada.");
    if (run.mode !== "production") {
      throw new VerticeApiError("INVALID_STATE", 422, "Apenas execuções em produção permitem reconciliação.");
    }
    if (run.status !== "requires_reconciliation")
      throw new VerticeApiError("INVALID_STATE", 422, "Execução não requer reconciliação.");
    const note = req.note?.trim() ?? "";
    const remoteRef = req.remote_ref?.trim() ?? "";
    if (req.action === "mark_already_committed" && (!remoteRef || !note)) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Informe remote_ref e nota auditada.");
    }
    if ((req.action === "authorize_single_retry" || req.action === "abort") && !note) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Nota auditada obrigatória.");
    }
    const next: Record<ReconcileRequest["action"], RunDetail["status"]> = {
      verify_remote: "requires_reconciliation",
      mark_already_committed: "succeeded",
      authorize_single_retry: "queued",
      abort: "cancelled",
    };
    run.status = next[req.action];
    if (run.status === "succeeded" || run.status === "cancelled") run.finished_at = new Date().toISOString();
    this.save(store);
    return clone(run);
  }

  async listApprovals(status?: ApprovalStatus): Promise<Approval[]> {
    await this.tick();
    return clone(this.load().approvals.filter((a) => !status || a.status === status));
  }

  async getApproval(id: string): Promise<Approval> {
    await this.tick();
    const apr = this.load().approvals.find((a) => a.id === id);
    if (!apr) throw new VerticeApiError("NOT_FOUND", 404, `Aprovação ${id} não encontrada.`);
    return clone(apr);
  }

  async decideApproval(id: string, req: DecideApprovalRequest) {
    await this.tick();
    const store = this.load();
    const apr = store.approvals.find((a) => a.id === id);
    if (!apr) throw new VerticeApiError("NOT_FOUND", 404, "Aprovação não encontrada.");

    const idempotencyKey = req.idempotency_key.trim();
    if (!idempotencyKey) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Chave de idempotência (idempotency_key) obrigatória.");
    }
    if (apr.status !== "pending" && apr.decision_idempotency_key === idempotencyKey) {
      return clone(apr);
    }

    if (req.expected_revision !== undefined && apr.revision !== req.expected_revision) {
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Esta aprovação foi alterada por outra pessoa.");
    }
    if (apr.status !== "pending") {
      throw new VerticeApiError("INVALID_STATE", 422, "Aprovação não está pendente.");
    }
    const expectedHash = req.expected_preview_sha256.trim();
    if (!expectedHash) {
      throw new VerticeApiError("VALIDATION_FAILED", 422, "Hash da prévia do lote (expected_preview_sha256) obrigatório.");
    }
    if (expectedHash !== apr.expected_preview_sha256) {
      throw new VerticeApiError("REVISION_CONFLICT", 409, "O resumo do lote foi alterado antes da confirmação.");
    }

    const justification = req.justification?.trim() ?? "";
    const nextItems = clone(apr.items);
    const knownItemIds = new Set(nextItems.map((it) => it.id));

    if (req.selected_item_ids !== undefined) {
      for (const selId of req.selected_item_ids) {
        if (!knownItemIds.has(selId)) {
          throw new VerticeApiError("VALIDATION_FAILED", 422, `Item ${selId} não pertence a este lote.`);
        }
      }
      const selectedSet = new Set(req.selected_item_ids);
      for (const item of nextItems) {
        item.selected = selectedSet.has(item.id);
      }
    }

    if (req.item_overrides !== undefined) {
      for (const [overrideId, rawDecimal] of Object.entries(req.item_overrides)) {
        if (!knownItemIds.has(overrideId)) {
          throw new VerticeApiError("VALIDATION_FAILED", 422, `Item ${overrideId} não pertence a este lote.`);
        }
        if (parseCanonicalDecimalScaled(rawDecimal) === null) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            `Quantidade inválida em item_overrides[${overrideId}]: informe string decimal exata (ex.: "120").`,
          );
        }
      }
    }

    for (const item of nextItems) {
      const overrideRaw = req.item_overrides?.[item.id];
      const canonicalQty =
        overrideRaw !== undefined
          ? normalizeDecimalQuantityInput(overrideRaw)
          : String(item.suggested_qty);

      if (canonicalQty === null) {
        throw new VerticeApiError(
          "VALIDATION_FAILED",
          422,
          `Quantidade inválida para o item ${item.sku}: informe string decimal exata.`,
        );
      }

      if (item.selected && req.decision === "approved") {
        const scaled = parseCanonicalDecimalScaled(canonicalQty);
        if (scaled === null || scaled <= 0n) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            `Quantidade aprovada do item ${item.sku} deve ser maior que zero (ou desmarque o item).`,
          );
        }
        if (exceedsAllowanceCeilingDecimal(canonicalQty, item.suggested_qty)) {
          throw new VerticeApiError(
            "VALIDATION_FAILED",
            422,
            `Item ${item.sku} excede o teto de alçada (+20%: máx. ${maxAllowanceQty(item.suggested_qty)} ${item.unit}).`,
          );
        }
        item.approved_qty_decimal = canonicalQty;
        item.approved_qty = Number(scaled / 10_000n);
      } else {
        item.selected = req.decision === "approved" ? item.selected : false;
        item.approved_qty_decimal = "0";
        item.approved_qty = 0;
      }
    }

    if (req.decision === "approved" && nextItems.length > 0 && !nextItems.some((it) => it.selected)) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Selecione ao menos um item para aprovar o lote ou utilize a rejeição total.",
      );
    }

    const hasAdjustments = nextItems.some(
      (it) => !it.selected || isDifferentFromSuggested(it.approved_qty_decimal, it.suggested_qty),
    );

    if ((req.decision === "rejected" || hasAdjustments) && !justification) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Justificativa obrigatória sempre que houver item desmarcado, quantidade ajustada ou rejeição total.",
      );
    }

    let approvedTotalBigInt = 0n;
    if (req.decision === "approved") {
      if (nextItems.length > 0) {
        for (const it of nextItems) {
          if (it.selected) {
            approvedTotalBigInt += BigInt(calculateItemLineCents(it.approved_qty_decimal, it.unit_price_cents));
          }
        }
      } else {
        approvedTotalBigInt = BigInt(apr.suggested_total_cents);
      }
    }
    const approvedTotalCents = Number(approvedTotalBigInt);
    const now = new Date().toISOString();

    apr.items = nextItems;
    apr.approved_total_cents = approvedTotalCents;
    if (req.decision === "approved") {
      apr.amount_decimal = centsToDecimal(approvedTotalCents);
    }
    apr.status = req.decision;
    apr.revision += 1;
    apr.decided_at = now;
    apr.decision_idempotency_key = idempotencyKey;
    if (justification) {
      apr.justification = justification;
      apr.decision_comment = justification;
    }

    const run = store.runs.find((r) => r.id === apr.run_id);
    if (run && run.status === "waiting_approval") {
      run.status = req.decision === "approved" ? "succeeded" : "cancelled";
      run.finished_at = now;
      if (req.decision === "approved") {
        run.amount_decimal = centsToDecimal(approvedTotalCents);
      }
      for (const step of run.steps) {
        if (step.status === "waiting_approval") {
          step.status = run.status;
          step.finished_at = now;
          step.output_summary =
            req.decision === "approved"
              ? `Lote aprovado (${centsToDecimal(approvedTotalCents)} BRL · simulação local)`
              : "Lote rejeitado pela alçada (simulação local)";
        }
      }
    }

    this.save(store);
    return clone(apr);
  }

  async getQuarantine(id: string): Promise<QuarantineRecord> {
    await this.tick();
    const q = this.load().quarantine.find((x) => x.id === id);
    if (!q) throw new VerticeApiError("NOT_FOUND", 404, `Registro em quarentena ${id} não encontrado.`);
    return clone(q);
  }

  async resolveQuarantine(id: string, req: ResolveQuarantineRequest) {
    await this.tick();
    const store = this.load();
    const q = store.quarantine.find((x) => x.id === id);
    if (!q) throw new VerticeApiError("NOT_FOUND", 404, "Registro em quarentena não encontrado.");
    if (q.revision !== req.expected_revision)
      throw new VerticeApiError("REVISION_CONFLICT", 409, "Este registro foi alterado por outra pessoa.");
    if (q.status !== "open") throw new VerticeApiError("INVALID_STATE", 422, "Registro já tratado.");

    const justification = req.justification?.trim() ?? "";
    if (req.action === "discard" && !justification) {
      throw new VerticeApiError(
        "VALIDATION_FAILED",
        422,
        "Informe uma justificativa auditável para descartar as linhas em quarentena.",
      );
    }

    q.status = req.action === "release" ? "released" : "discarded";
    q.revision += 1;
    q.resolved_at = new Date().toISOString();
    if (justification) q.discard_justification = justification;
    this.save(store);
    return clone(q);
  }

  async getOperationsOverview(period: OverviewPeriod) {
    await this.tick();
    return computeOverview(this.load(), period);
  }
}
