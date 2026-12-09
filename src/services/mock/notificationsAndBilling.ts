import {
  VerticeApiError,
  type DepartmentUsageBreakdown,
  type InvoiceRecord,
  type MemberUsageBreakdown,
  type NotificationItem,
  type OrganizationPlan,
  type OrganizationSummary,
  type OrganizationUsageSummary,
  type PageRequest,
  type PaginatedResponse,
} from "@/types/verticeApi";
import { computeUsagePercentInt } from "@/lib/ai";
import { PLAN_TIER_SPECS } from "@/lib/billing";
import { formatCentsBRL } from "@/lib/format";
import { buildQueue } from "../mockOverview";
import { paginateItems } from "./pagination";
import { clone, getActiveOrgId, scopeStoreForOrg, type MockStore } from "./store";
import {
  DEFAULT_ORG_ID,
  PRISMA_ORG_ID,
  VANGUARDA_ORG_ID,
  buildDefaultEntitlementsForOrg,
} from "./tenants";

const VALID_PLANS = new Set<OrganizationPlan>(["starter", "growth", "enterprise"]);
const SEVERITY_RANK: Record<NotificationItem["severity"], number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

/**
 * Distribui um total inteiro de forma exata (soma === total) usando pesos inteiros,
 * sem qualquer aritmética de ponto flutuante.
 */
function distributeIntegerProportionally(total: number, weights: readonly number[]): number[] {
  const safeTotal = Math.max(0, Math.trunc(total));
  if (weights.length === 0) return [];
  const safeWeights = weights.map((w) => Math.max(1, Math.trunc(w)));
  const sumWeights = safeWeights.reduce((acc, w) => acc + w, 0);
  if (sumWeights <= 0 || safeTotal === 0) {
    return weights.map(() => 0);
  }

  const totalBig = BigInt(safeTotal);
  const weightSumBig = BigInt(sumWeights);
  const shares = safeWeights.map((w) => Number((totalBig * BigInt(w)) / weightSumBig));
  let remainder = safeTotal - shares.reduce((acc, s) => acc + s, 0);

  for (let i = 0; remainder > 0 && i < shares.length; i++) {
    shares[i] = (shares[i] ?? 0) + 1;
    remainder -= 1;
  }
  return shares;
}

function getOrgCycleBaseRuns(orgId: string, activityCount30d: number): number {
  // Mantém coerência demonstrativa por porte de organização usando apenas inteiros.
  // Atlas (~82% do plano Enterprise de 25.000) exibe barra âmbar >= 80% e alerta proativo de cota.
  if (orgId === DEFAULT_ORG_ID) return 19_480 + activityCount30d;
  if (orgId === PRISMA_ORG_ID) return 4_820 + activityCount30d;
  if (orgId === VANGUARDA_ORG_ID) return 1_440 + activityCount30d;
  return activityCount30d;
}

export function getOrganizationUsageOp(store: MockStore): OrganizationUsageSummary {
  const activeOrgId = getActiveOrgId(store);
  const activeOrgs = store.organizations.filter((o) => o.deleted_at == null);
  const org =
    activeOrgs.find((o) => o.id === activeOrgId) ?? activeOrgs[0] ?? store.organizations[0]!;
  const planSpec = PLAN_TIER_SPECS[org.plan];
  const scoped = scopeStoreForOrg(store, activeOrgId);

  // Atividade nos últimos 30 dias
  const endMin = Math.floor(Date.parse(store.reference_at) / 60_000);
  const start30d = endMin - 30 * 1440;
  let activity30d = 0;
  const deptActivityCounts = [0, 0, 0, 0];
  for (const [m, deptIdx] of scoped.activity) {
    if (m >= start30d && m < endMin) {
      activity30d += 1;
      if (deptIdx >= 0 && deptIdx < 4) {
        deptActivityCounts[deptIdx] = (deptActivityCounts[deptIdx] ?? 0) + 1;
      }
    }
  }

  const runsUsed = getOrgCycleBaseRuns(activeOrgId, activity30d) + scoped.runs.length;
  const runsLimit = org.monthly_run_limit;

  // Consumo exato de tokens e gasto de IA (centavos inteiros) — fonte única de verdade
  // sincronizada com `/ai-providers` e `/admin` (sem dupla contagem de execuções avulsas).
  const orgProviders = store.ai_providers.filter((p) => p.organization_id === activeOrgId);
  const aiTokensUsed = orgProviders.reduce((acc, p) => acc + Math.trunc(p.estimated_tokens_30d), 0);
  const aiSpendCents = orgProviders.reduce(
    (acc, p) => acc + Math.trunc(p.estimated_spend_cents),
    0,
  );
  const aiBudgetCents = org.monthly_ai_budget_cents;

  const orgMembers = store.members.filter((m) => m.organization_id === activeOrgId);
  const activeMembers = orgMembers.filter((m) => m.status === "active").length;
  const activeWorkflows = scoped.workflows.filter(
    (w) => w.status === "shadow" || w.status === "published",
  ).length;

  // Quebra por departamento (100% inteiros, somando exatamente runsUsed e aiSpendCents)
  const orgDepartments = store.departments.filter((d) => d.organization_id === activeOrgId);
  const deptFallback =
    orgDepartments.length > 0
      ? orgDepartments
      : [{ id: "dept_default", slug: "operacoes", name: "Operações" }];

  const deptWeights = deptFallback.map((dept, idx) => {
    const wfCount = scoped.workflows.filter((w) => w.department === dept.slug).length;
    const actCount = deptActivityCounts[idx % 4] ?? 0;
    return Math.max(1, wfCount * 40 + Math.trunc(actCount / 10) + (idx === 0 ? 15 : 5));
  });
  const deptRunShares = distributeIntegerProportionally(runsUsed, deptWeights);
  const deptSpendShares = distributeIntegerProportionally(aiSpendCents, deptWeights);

  const byDepartment: DepartmentUsageBreakdown[] = deptFallback.map((dept, idx) => ({
    department_name: dept.name,
    runs: deptRunShares[idx] ?? 0,
    ai_spend_cents: deptSpendShares[idx] ?? 0,
  }));

  // Quebra por colaborador (100% inteiros)
  const activeOrInvitedMembers =
    orgMembers.filter((m) => m.status !== "disabled").length > 0
      ? orgMembers.filter((m) => m.status !== "disabled")
      : orgMembers;

  const decidedApprovalsCount = scoped.approvals.filter(
    (a) => a.status === "approved" || a.status === "rejected",
  ).length;
  const totalApprovalsDemo = Math.max(decidedApprovalsCount, activeOrInvitedMembers.length * 6);

  const memberWeights = activeOrInvitedMembers.map((member, idx) => {
    const roleWeight =
      member.platform_role === "org_admin" ? 38 : member.platform_role === "manager" ? 30 : 18;
    return Math.max(5, roleWeight - idx * 2);
  });
  const memberRunShares = distributeIntegerProportionally(runsUsed, memberWeights);
  const memberSpendShares = distributeIntegerProportionally(aiSpendCents, memberWeights);
  const memberApprovalShares = distributeIntegerProportionally(totalApprovalsDemo, memberWeights);

  const byUser: MemberUsageBreakdown[] = activeOrInvitedMembers.map((member, idx) => ({
    member_name: member.name,
    runs_triggered: memberRunShares[idx] ?? 0,
    approvals_decided: memberApprovalShares[idx] ?? 0,
    ai_spend_cents: memberSpendShares[idx] ?? 0,
  }));

  // Histórico demonstrativo de faturas em centavos inteiros
  const baseFee = planSpec.monthlyPriceCents;
  const invoices: InvoiceRecord[] = [
    {
      id: `inv_${org.slug}_2026_11`,
      month_label: "Novembro / 2026 (ciclo atual)",
      amount_cents: baseFee,
      status: "open",
    },
    {
      id: `inv_${org.slug}_2026_10`,
      month_label: "Outubro / 2026",
      amount_cents: baseFee,
      status: "paid",
    },
    {
      id: `inv_${org.slug}_2026_09`,
      month_label: "Setembro / 2026",
      amount_cents: baseFee,
      status: "paid",
    },
    {
      id: `inv_${org.slug}_2026_08`,
      month_label: "Agosto / 2026",
      amount_cents: baseFee,
      status: "paid",
    },
  ];

  const entitlements = org.entitlements ?? buildDefaultEntitlementsForOrg(org);
  const activeAgents = store.agents.filter(
    (a) => a.organization_id === activeOrgId && a.deleted_at == null && a.status !== "archived",
  ).length;
  const capacityRequests = store.capacity_revision_requests
    .filter((r) => r.organization_id === activeOrgId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  return {
    organization_id: activeOrgId,
    plan: org.plan,
    billing_cycle_label: "01/11/2026 – 30/11/2026",
    runs_used: runsUsed,
    runs_limit: entitlements.monthly_run_limit,
    ai_tokens_used: aiTokensUsed,
    ai_spend_cents: aiSpendCents,
    ai_budget_cents: entitlements.monthly_ai_budget_cents,
    active_members: activeMembers,
    members_limit: planSpec.membersLimit,
    active_workflows: activeWorkflows,
    workflows_limit: entitlements.max_active_flows,
    active_agents: activeAgents,
    agents_limit: entitlements.max_active_agents,
    entitlements: clone(entitlements),
    capacity_revision_requests: clone(capacityRequests),
    by_department: byDepartment,
    by_user: byUser,
    invoices,
  };
}

export function requestPlanChangeDemoOp(
  store: MockStore,
  newPlan: OrganizationPlan,
): OrganizationSummary {
  if (!VALID_PLANS.has(newPlan)) {
    throw new VerticeApiError(
      "VALIDATION_FAILED",
      422,
      `Plano inválido: "${String(newPlan)}". Escolha Starter, Growth ou Enterprise.`,
    );
  }

  const activeOrgId = getActiveOrgId(store);
  const org = store.organizations.find((o) => o.id === activeOrgId && o.deleted_at == null);
  if (!org) {
    throw new VerticeApiError("NOT_FOUND", 404, "Organização ativa não encontrada.");
  }

  const spec = PLAN_TIER_SPECS[newPlan];
  org.plan = newPlan;
  org.monthly_run_limit = spec.monthlyRunLimit;
  org.monthly_ai_budget_cents = spec.monthlyAiBudgetCents;
  org.entitlements = {
    ...buildDefaultEntitlementsForOrg(org),
    max_active_flows: spec.workflowsLimit,
    updated_at: new Date().toISOString(),
  };

  return clone(org);
}

/* ── Central de Notificações Dinâmica por Organização ─────────────────────── */

export function computeQuotaTotalsForOrg(
  store: MockStore,
  activeOrgId: string,
): {
  runsUsed: number;
  runsLimit: number;
  aiSpendCents: number;
  aiBudgetCents: number;
} {
  const org = store.organizations.find((o) => o.id === activeOrgId) ?? store.organizations[0]!;
  const endMin = Math.floor(Date.parse(store.reference_at) / 60_000);
  const start30d = endMin - 30 * 1440;
  const activity = store.activity_by_org[activeOrgId] ?? [];
  let activity30d = 0;
  for (let i = 0; i < activity.length; i++) {
    const m = activity[i]![0];
    if (m >= start30d && m < endMin) {
      activity30d += 1;
    }
  }
  const orgRuns = store.runs.filter((r) => (r.organization_id ?? DEFAULT_ORG_ID) === activeOrgId);
  const runsUsed = getOrgCycleBaseRuns(activeOrgId, activity30d) + orgRuns.length;
  const aiSpendCents = store.ai_providers.reduce(
    (acc, p) =>
      p.organization_id === activeOrgId ? acc + Math.trunc(p.estimated_spend_cents) : acc,
    0,
  );
  return {
    runsUsed,
    runsLimit: org.monthly_run_limit,
    aiSpendCents,
    aiBudgetCents: org.monthly_ai_budget_cents,
  };
}

function deriveNotificationsForActiveOrg(store: MockStore): NotificationItem[] {
  const activeOrgId = getActiveOrgId(store);
  const scoped = scopeStoreForOrg(store, activeOrgId);
  const queue = buildQueue(scoped);
  const readSet = new Set(store.read_notification_ids_by_org[activeOrgId] ?? []);
  const items: NotificationItem[] = [];

  // 1. Reconciliações abertas (critical)
  for (const q of queue.filter((it) => it.kind === "reconciliation")) {
    const id = `notif_reconcile_${q.run_id}`;
    items.push({
      id,
      organization_id: activeOrgId,
      severity: "critical",
      kind: "reconciliation",
      title: `Reconciliação pendente · ${q.workflow_code}`,
      description: q.title,
      target_route: `/runs/${q.run_id}`,
      read: readSet.has(id),
      created_at: store.reference_at,
    });
  }

  // 2. Aprovações pendentes / SLA próximo e encaminhamentos para alçada superior
  for (const q of queue.filter((it) => it.kind === "approval")) {
    const apr = scoped.approvals.find((a) => a.id === q.ref_id);
    const id = `notif_approval_${q.ref_id}`;
    items.push({
      id,
      organization_id: activeOrgId,
      severity: q.sla_near || apr?.escalated_at ? "warning" : "info",
      kind: "approval_sla",
      title: apr?.escalated_at
        ? `Encaminhado para alçada superior · ${q.workflow_code}`
        : q.sla_near
          ? `SLA próximo · Aprovação ${q.workflow_code}`
          : `Aprovação pendente · ${q.workflow_code}`,
      description: apr?.escalated_at
        ? `${q.title} · Encaminhado por ${apr.escalated_by_name ?? "Operador"} para ${apr.escalated_to_name ?? "Gestor"}.`
        : q.title,
      target_route: "/inbox",
      read: readSet.has(id),
      created_at: apr?.escalated_at ?? q.due_at ?? store.reference_at,
    });
  }

  // 3. Quarentenas abertas
  for (const q of queue.filter((it) => it.kind === "quarantine")) {
    const id = `notif_quarantine_${q.ref_id}`;
    items.push({
      id,
      organization_id: activeOrgId,
      severity: "warning",
      kind: "quarantine",
      title: `Quarentena de dados aberta · ${q.workflow_code}`,
      description: q.title,
      target_route: "/inbox",
      read: readSet.has(id),
      created_at: store.reference_at,
    });
  }

  // 4. Alertas de consumo >= 80% (execuções ou orçamento de IA)
  const quota = computeQuotaTotalsForOrg(store, activeOrgId);
  const runsPct = computeUsagePercentInt(quota.runsUsed, quota.runsLimit);
  if (runsPct >= 80) {
    const id = `notif_quota_runs_${activeOrgId}`;
    items.push({
      id,
      organization_id: activeOrgId,
      severity: runsPct >= 100 ? "critical" : "warning",
      kind: "quota_alert",
      title:
        runsPct >= 100
          ? `Limite mensal de execuções atingido (${runsPct}%)`
          : `Consumo de execuções em ${runsPct}% da cota mensal`,
      description: `${quota.runsUsed.toLocaleString("pt-BR")} de ${quota.runsLimit.toLocaleString("pt-BR")} execuções utilizadas no ciclo atual.`,
      target_route: "/billing",
      read: readSet.has(id),
      created_at: store.reference_at,
    });
  }

  const aiPct = computeUsagePercentInt(quota.aiSpendCents, quota.aiBudgetCents);
  if (aiPct >= 80) {
    const id = `notif_quota_ai_${activeOrgId}`;
    items.push({
      id,
      organization_id: activeOrgId,
      severity: aiPct >= 100 ? "critical" : "warning",
      kind: "quota_alert",
      title:
        aiPct >= 100
          ? `Orçamento mensal de IA atingido (${aiPct}%)`
          : `Gasto estimado de IA em ${aiPct}% do orçamento`,
      description: `${formatCentsBRL(quota.aiSpendCents)} de ${formatCentsBRL(quota.aiBudgetCents)} no ciclo demonstrativo.`,
      target_route: "/billing",
      read: readSet.has(id),
      created_at: store.reference_at,
    });
  }

  // 5. Conexões sinalizadas para reautorização ou expiradas
  const reauthConns = store.connections.filter(
    (c) =>
      c.organization_id === activeOrgId && (c.status === "needs_reauth" || c.status === "expired"),
  );
  for (const conn of reauthConns) {
    const id = `notif_system_conn_${conn.id}`;
    items.push({
      id,
      organization_id: activeOrgId,
      severity: "info",
      kind: "system",
      title: `Conexão requer reautorização · ${conn.account_label}`,
      description: `Renove as credenciais em Integrações para manter os fluxos vinculados operantes.`,
      target_route: `/integrations/${conn.connector_slug}`,
      read: readSet.has(id),
      created_at: conn.last_tested_at ?? conn.created_at,
    });
  }

  items.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      Date.parse(b.created_at) - Date.parse(a.created_at),
  );

  return items;
}

export function listNotificationsOp(
  store: MockStore,
  page?: PageRequest,
): PaginatedResponse<NotificationItem> {
  const items = clone(deriveNotificationsForActiveOrg(store));
  return paginateItems(items, page, {
    searchMatcher: (item, q) =>
      item.title.toLowerCase().includes(q) || item.description.toLowerCase().includes(q),
  });
}

export function markNotificationReadOp(store: MockStore, id: string): NotificationItem {
  const activeOrgId = getActiveOrgId(store);
  const current = deriveNotificationsForActiveOrg(store);
  const found = current.find((n) => n.id === id);
  if (!found) {
    throw new VerticeApiError(
      "NOT_FOUND",
      404,
      `Notificação "${id}" não encontrada na organização ativa.`,
    );
  }
  const existing = store.read_notification_ids_by_org[activeOrgId] ?? [];
  if (!existing.includes(id)) {
    store.read_notification_ids_by_org[activeOrgId] = [...existing, id];
  }
  return clone({ ...found, read: true });
}

export function markAllNotificationsReadOp(store: MockStore): NotificationItem[] {
  const activeOrgId = getActiveOrgId(store);
  const current = deriveNotificationsForActiveOrg(store);
  const merged = new Set<string>(store.read_notification_ids_by_org[activeOrgId] ?? []);
  for (const item of current) {
    merged.add(item.id);
  }
  store.read_notification_ids_by_org[activeOrgId] = [...merged];
  return clone(current.map((item) => ({ ...item, read: true })));
}
