import { matchesIsoDateBounds } from "@/domain/runs";
import type {
  AuditEvent,
  AuditEventActor,
  AuditEventChange,
  AuditEventFilter,
  PaginatedResponse,
} from "@/types/verticeApi";
import { paginateItems } from "./pagination";
import { clone, getActiveOrgId, type MockStore } from "./store";
import { DEFAULT_ORG_ID, PRISMA_ORG_ID, VANGUARDA_ORG_ID } from "./tenantIds";

const SECRET_FIELD_PATTERN = /(secret|password|token|raw_key|api_key|credential|private_key)/i;

function sanitizeAuditChanges(
  changes?: readonly AuditEventChange[],
): AuditEventChange[] | undefined {
  if (!changes || changes.length === 0) return undefined;
  const sanitized: AuditEventChange[] = [];
  for (const ch of changes) {
    if (SECRET_FIELD_PATTERN.test(ch.field)) {
      sanitized.push({
        field: ch.field,
        ...(ch.from !== undefined ? { from: "••••" } : {}),
        ...(ch.to !== undefined ? { to: "••••" } : {}),
      });
    } else {
      sanitized.push(clone(ch));
    }
  }
  return sanitized;
}

export function buildSeedAuditEvents(): AuditEvent[] {
  return [
    {
      id: "aud_atlas_003",
      organization_id: DEFAULT_ORG_ID,
      at: "2026-11-29T14:20:00Z",
      actor: {
        kind: "user",
        user_id: "mem_atlas_002",
        name: "Mariana Costa",
      },
      action: "workflow.published",
      entity_type: "workflow",
      entity_id: "wf_auto_01",
      entity_label: "AUTO-01 · Auditoria 3-Way Match NFe × Pedido × Recebimento",
      summary: "Automação promovida para Modo sombra (v1.7-sombra).",
      changes: [{ field: "status", from: "draft_only", to: "shadow" }],
    },
    {
      id: "aud_atlas_002",
      organization_id: DEFAULT_ORG_ID,
      at: "2026-11-29T11:10:00Z",
      actor: {
        kind: "user",
        user_id: "mem_atlas_001",
        name: "Ricardo Almeida",
      },
      action: "security.settings_updated",
      entity_type: "organization_security",
      entity_id: DEFAULT_ORG_ID,
      entity_label: "Grupo Atlas Varejo",
      summary: "Segregação de Funções (SoD) ativada para aprovações e publicações.",
      changes: [{ field: "sod_enforced", from: false, to: true }],
    },
    {
      id: "aud_atlas_001",
      organization_id: DEFAULT_ORG_ID,
      at: "2026-11-28T16:45:00Z",
      actor: {
        kind: "system",
        name: "Motor Vértice",
      },
      action: "run.started",
      entity_type: "run",
      entity_id: "run_1042",
      entity_label: "run_1042 · NFe-080412",
      summary: "Execução iniciada em modo sombra via webhook fiscal.",
    },
    {
      id: "aud_prisma_001",
      organization_id: PRISMA_ORG_ID,
      at: "2026-11-29T10:30:00Z",
      actor: {
        kind: "user",
        user_id: "mem_prisma_001",
        name: "Fernanda Oliveira",
      },
      action: "workflow.published",
      entity_type: "workflow",
      entity_id: "wf_prisma_01",
      entity_label: "AUTO-11 · Conciliação Fiscal Mensal",
      summary: "Automação publicada em produção.",
      changes: [{ field: "status", from: "shadow", to: "published" }],
    },
    {
      id: "aud_vanguarda_001",
      organization_id: VANGUARDA_ORG_ID,
      at: "2026-11-29T09:15:00Z",
      actor: {
        kind: "user",
        user_id: "mem_vanguarda_001",
        name: "Henrique Nogueira",
      },
      action: "workflow.created",
      entity_type: "workflow",
      entity_id: "wf_vanguarda_01",
      entity_label: "AUTO-21 · Triagem de Leads & Crédito B2B",
      summary: "Automação inicial criada na organização.",
    },
  ];
}

export interface RecordAuditEventInput {
  organization_id?: string;
  action: string;
  entity_type: string;
  entity_id: string;
  entity_label?: string;
  summary: string;
  actor?: AuditEventActor;
  changes?: AuditEventChange[];
  request_id?: string;
}

export function recordAuditEvent(store: MockStore, input: RecordAuditEventInput): AuditEvent {
  store.audit_events ??= [];
  const orgId = input.organization_id ?? getActiveOrgId(store);
  const supportSession = store.session.support_session;
  const defaultActor: AuditEventActor = supportSession?.active
    ? {
        kind: "platform_support",
        user_id: store.session.user.id,
        name: supportSession.actor_name,
      }
    : store.session.authenticated
      ? {
          kind: "user",
          user_id: store.session.user.id,
          name: store.session.user.name,
        }
      : {
          kind: "system",
          name: "Sistema Vértice",
        };

  const seq = store.audit_events.length + 1;
  const safeChanges = sanitizeAuditChanges(input.changes);
  const entry: AuditEvent = {
    id: `aud_${Date.now().toString(36)}_${seq}`,
    organization_id: orgId,
    at: new Date().toISOString(),
    actor: input.actor ?? defaultActor,
    action: input.action,
    entity_type: input.entity_type,
    entity_id: input.entity_id,
    ...(input.entity_label ? { entity_label: input.entity_label } : {}),
    ...(input.request_id ? { request_id: input.request_id } : {}),
    summary: input.summary,
    ...(safeChanges && safeChanges.length > 0 ? { changes: safeChanges } : {}),
  };

  store.audit_events.unshift(entry);
  return entry;
}

export function listAuditEventsOp(
  store: MockStore,
  filter?: AuditEventFilter,
): PaginatedResponse<AuditEvent> {
  const orgId = getActiveOrgId(store);
  const events = (store.audit_events ?? []).filter((evt) => {
    if (evt.organization_id !== orgId) return false;
    if (filter?.actor_user_id && evt.actor.user_id !== filter.actor_user_id) return false;
    if (filter?.entity_type && evt.entity_type !== filter.entity_type) return false;
    if (filter?.entity_id && evt.entity_id !== filter.entity_id) return false;
    if (filter?.action && evt.action !== filter.action) return false;
    if (!matchesIsoDateBounds(evt.at, filter?.from, filter?.to)) return false;
    return true;
  });

  const sorted = [...events].sort((a, b) => {
    const aMs = Date.parse(a.at);
    const bMs = Date.parse(b.at);
    if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && bMs !== aMs) {
      return bMs - aMs;
    }
    return b.id.localeCompare(a.id);
  });

  return paginateItems(clone(sorted), filter, {
    defaultLimit: 25,
    maxLimit: 100,
    searchMatcher: (evt, q) =>
      `${evt.action} ${evt.entity_type} ${evt.entity_id} ${evt.entity_label ?? ""} ${evt.summary} ${evt.actor.name ?? ""}`
        .toLowerCase()
        .includes(q),
  });
}
