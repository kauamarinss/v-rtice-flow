/**
 * Regras puras do Estúdio do Agente — Vértice Flow.
 *
 * Funções anotadas com `@migrate-to-backend` representam regras de negócio
 * determinísticas prontas para espelhamento no backend FastAPI com os mesmos
 * casos de teste unitários.
 */

import { parseBrlToCents } from "@/lib/ai";
import type {
  AgentEntity,
  AgentFilter,
  AgentLinkedWorkflow,
  AgentMemoryConfig,
  AgentRoleKind,
  AgentShareScope,
  AgentStatus,
  AgentSummary,
  AgentTone,
  AgentToolBinding,
  AiModelOption,
  AiProviderConfig,
  BlockingDependency,
  UpdateAgentRequest,
} from "@/types/verticeApi";

export interface AgentStatusCounts extends Record<string, number> {
  all: number;
  draft: number;
  shadow: number;
  active: number;
  archived: number;
}

export type StudioTab = "identity" | "model" | "tools" | "memory" | "versions";

export interface AgentStudioDraft {
  name: string;
  description: string;
  role_kind: AgentRoleKind;
  status: AgentStatus;
  department_label: string;
  tone: AgentTone;
  instructions: string;
  structured_output_rules: string;
  shared_with: AgentShareScope;
  provider_id: string | null;
  model_id: string | null;
  temperature_tenths: number;
  tool_bindings: AgentToolBinding[];
  delegated_agent_ids: string[];
  memory_config: AgentMemoryConfig;
}

export const DEFAULT_AGENT_MEMORY_CONFIG: AgentMemoryConfig = {
  short_term_window_messages: 12,
  persist_entity_context: true,
  context_sources: [],
  max_tokens_per_run: 8_000,
  max_cost_per_run_cents: 150,
  require_human_approval_for_writes: true,
};

export function createInitialAgentDraft(): AgentStudioDraft {
  return {
    name: "",
    description: "",
    role_kind: "specialist",
    status: "draft",
    department_label: "Operações",
    tone: "analytical_direct",
    instructions: "",
    structured_output_rules: "",
    shared_with: "organization",
    provider_id: null,
    model_id: null,
    temperature_tenths: 2,
    tool_bindings: [],
    delegated_agent_ids: [],
    memory_config: {
      ...DEFAULT_AGENT_MEMORY_CONFIG,
      context_sources: [...DEFAULT_AGENT_MEMORY_CONFIG.context_sources],
    },
  };
}

/**
 * Converte uma entidade de agente em rascunho editável com cópia defensiva
 * de coleções e configuração de memória.
 */
export function agentToStudioDraft(agent: AgentEntity): AgentStudioDraft {
  return {
    name: agent.name,
    description: agent.description,
    role_kind: agent.role_kind,
    status: agent.status,
    department_label: agent.department_label,
    tone: agent.tone,
    instructions: agent.instructions,
    structured_output_rules: agent.structured_output_rules ?? "",
    shared_with: agent.shared_with,
    provider_id: agent.provider_id,
    model_id: agent.model_id,
    temperature_tenths: agent.temperature_tenths,
    tool_bindings: agent.tool_bindings.map((binding) => ({ ...binding })),
    delegated_agent_ids: [...agent.delegated_agent_ids],
    memory_config: {
      ...agent.memory_config,
      context_sources: [...agent.memory_config.context_sources],
    },
  };
}

/**
 * Verifica se o rascunho atual diverge do último snapshot persistido.
 */
export function hasAgentDraftChanges(
  draft: AgentStudioDraft,
  savedSnapshot: AgentEntity | null,
): boolean {
  if (!savedSnapshot) return false;
  return (
    draft.name !== savedSnapshot.name ||
    draft.description !== savedSnapshot.description ||
    draft.role_kind !== savedSnapshot.role_kind ||
    draft.status !== savedSnapshot.status ||
    draft.department_label !== savedSnapshot.department_label ||
    draft.tone !== savedSnapshot.tone ||
    draft.instructions !== savedSnapshot.instructions ||
    draft.structured_output_rules !== (savedSnapshot.structured_output_rules ?? "") ||
    draft.shared_with !== savedSnapshot.shared_with ||
    draft.provider_id !== savedSnapshot.provider_id ||
    draft.model_id !== savedSnapshot.model_id ||
    draft.temperature_tenths !== savedSnapshot.temperature_tenths ||
    JSON.stringify(draft.tool_bindings) !== JSON.stringify(savedSnapshot.tool_bindings) ||
    JSON.stringify(draft.delegated_agent_ids) !==
      JSON.stringify(savedSnapshot.delegated_agent_ids) ||
    JSON.stringify(draft.memory_config) !== JSON.stringify(savedSnapshot.memory_config)
  );
}

/**
 * Filtra provedores BYOK elegíveis para vinculação em agentes (exclui desabilitados e planejados locais).
 * @migrate-to-backend
 */
export function getSelectableAiProviders(
  providers: readonly AiProviderConfig[],
): AiProviderConfig[] {
  return providers.filter((p) => p.status !== "planned_local" && p.status !== "disabled");
}

/**
 * Resolve o provedor padrão efetivo da organização a partir da lista BYOK configurada.
 * @migrate-to-backend
 */
export function resolveOrgDefaultProvider(
  providers: readonly AiProviderConfig[],
): AiProviderConfig | null {
  const selectable = getSelectableAiProviders(providers);
  return providers.find((p) => p.is_default_provider) ?? selectable[0] ?? null;
}

/**
 * Monta o rótulo legível do provedor/modelo ativo de um agente persistido.
 */
export function resolveAgentModelLabel(
  savedSnapshot: AgentSummary | null,
  providers: readonly AiProviderConfig[],
): string {
  if (!savedSnapshot) return "Padrão da organização";
  const orgDefaultProvider = resolveOrgDefaultProvider(providers);
  if (!savedSnapshot.provider_id && !savedSnapshot.model_id) {
    return orgDefaultProvider
      ? `Padrão da org (${orgDefaultProvider.display_name} · ${orgDefaultProvider.default_model_id})`
      : "Padrão da organização";
  }
  const prov = providers.find((p) => p.id === savedSnapshot.provider_id);
  if (prov) {
    return `${prov.display_name} · ${savedSnapshot.model_id ?? prov.default_model_id}`;
  }
  return savedSnapshot.model_id ?? "Padrão da organização";
}

export interface EffectiveProviderModel {
  provider: AiProviderConfig;
  model: AiModelOption;
}

/**
 * Resolve o provedor e o modelo efetivos (explicitamente escolhidos ou herdados da organização)
 * para exibição de janela de contexto e custos por 1M tokens.
 */
export function resolveEffectiveProviderModel(
  draftProviderId: string | null,
  draftModelId: string | null,
  providers: readonly AiProviderConfig[],
): EffectiveProviderModel | null {
  const selectedProvider = draftProviderId
    ? (providers.find((p) => p.id === draftProviderId) ?? null)
    : null;
  const effProv = selectedProvider ?? resolveOrgDefaultProvider(providers);
  if (!effProv) return null;
  const effModelId = draftModelId ?? effProv.default_model_id;
  const effModel = effProv.available_models.find((m) => m.id === effModelId);
  if (!effModel) return null;
  return { provider: effProv, model: effModel };
}

/**
 * Seleciona agentes especialistas ativos elegíveis para delegação por um coordenador.
 * @migrate-to-backend
 */
export function getAvailableSubAgents(
  allOrgAgents: readonly AgentSummary[],
  currentAgentId: string,
): AgentSummary[] {
  return allOrgAgents.filter(
    (a) => a.id !== currentAgentId && a.role_kind === "specialist" && a.status !== "archived",
  );
}

export type BuildAgentUpdatePayloadResult =
  { ok: true; payload: UpdateAgentRequest } | { ok: false; errorMessage: string };

/**
 * Valida o teto de custo em centavos inteiros e monta o payload de atualização otimista (`expected_revision`),
 * garantindo que sub-agentes delegados sejam limpos quando `role_kind !== "coordinator"`.
 * @migrate-to-backend
 */
export function buildAgentUpdatePayload(params: {
  snapshot: AgentEntity;
  draft: AgentStudioDraft;
  costCapInput: string;
  versionSummary: string;
}): BuildAgentUpdatePayloadResult {
  const { snapshot, draft, costCapInput, versionSummary } = params;
  const parsedCostCents = parseBrlToCents(costCapInput);
  if (parsedCostCents === null) {
    return {
      ok: false,
      errorMessage:
        "Informe um valor válido em reais para o teto de custo por execução (ex.: 1,50).",
    };
  }

  const trimmedSummary = versionSummary.trim();
  const payload: UpdateAgentRequest = {
    expected_revision: snapshot.revision,
    ...(trimmedSummary ? { version_summary: trimmedSummary } : {}),
    name: draft.name,
    description: draft.description,
    role_kind: draft.role_kind,
    status: draft.status,
    department_label: draft.department_label,
    tone: draft.tone,
    instructions: draft.instructions,
    structured_output_rules: draft.structured_output_rules,
    provider_id: draft.provider_id,
    model_id: draft.model_id,
    temperature_tenths: draft.temperature_tenths,
    tool_bindings: draft.tool_bindings,
    delegated_agent_ids: draft.role_kind === "coordinator" ? draft.delegated_agent_ids : [],
    memory_config: {
      ...draft.memory_config,
      max_cost_per_run_cents: parsedCostCents,
    },
    shared_with: draft.shared_with,
  };

  return { ok: true, payload };
}

/**
 * Consolida e deduplica dependências bloqueantes de exclusão do agente a partir de
 * `linked_workflows` e retorno 409 do servidor.
 * @migrate-to-backend
 */
export function computeAgentDeleteBlockingDependencies(params: {
  linkedWorkflows: readonly AgentLinkedWorkflow[];
  serverBlocking: readonly BlockingDependency[];
}): BlockingDependency[] {
  const { linkedWorkflows, serverBlocking } = params;
  const map = new Map<string, BlockingDependency>();

  for (const wf of linkedWorkflows) {
    const dep: BlockingDependency = {
      id: wf.id,
      label: `${wf.code} · ${wf.name}`,
      type: "workflow",
    };
    map.set(`${dep.type}:${dep.id}`, dep);
  }

  for (const dep of serverBlocking) {
    map.set(`${dep.type}:${dep.id}`, dep);
  }

  return [...map.values()];
}

/**
 * Define se a exclusão de um agente deve usar arquivamento governado (`soft delete`)
 * em vez de exclusão definitiva (`hard delete`).
 * @migrate-to-backend
 */
export function shouldArchiveAgentOnDelete(agent: AgentSummary | null): boolean {
  return Boolean(agent && (agent.revision > 1 || agent.status !== "draft"));
}

function normalizeAgentText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Ordenação determinística de agentes para paginação por cursor opaco:
 * `updated_at` decrescente, depois `id` decrescente.
 *
 * @migrate-to-backend Mesma cláusula `ORDER BY updated_at DESC, id DESC` no backend FastAPI.
 */
export function sortAgentsStable<T extends Pick<AgentSummary, "id" | "updated_at">>(
  agents: readonly T[],
): T[] {
  return [...agents].sort((a, b) => {
    const aMs = Date.parse(a.updated_at);
    const bMs = Date.parse(b.updated_at);
    if (!Number.isNaN(aMs) && !Number.isNaN(bMs) && bMs !== aMs) {
      return bMs - aMs;
    }
    if (b.updated_at !== a.updated_at) {
      return b.updated_at.localeCompare(a.updated_at);
    }
    return b.id.localeCompare(a.id);
  });
}

/**
 * Avalia se um agente corresponde ao termo de busca textual livre.
 *
 * @migrate-to-backend A busca textual de `GET /api/v1/agents` deve ser executada no backend
 * FastAPI antes da paginação por cursor.
 */
export function matchesAgentSearch(agent: AgentSummary, rawQuery: string): boolean {
  const q = normalizeAgentText(rawQuery);
  if (!q) return true;
  const haystack = normalizeAgentText(
    `${agent.code} ${agent.name} ${agent.description} ${agent.department_label}`,
  );
  return haystack.includes(q);
}

/**
 * Filtra agentes por busca textual e status.
 *
 * @migrate-to-backend A filtragem de `GET /api/v1/agents` deve ocorrer no backend FastAPI
 * antes da paginação por cursor.
 */
export function filterAgents<T extends AgentSummary>(
  agents: readonly T[],
  filter?: Pick<AgentFilter, "search" | "status">,
): T[] {
  const search = filter?.search ?? "";
  const status = filter?.status;
  return agents.filter((agent) => {
    if (status && agent.status !== status) return false;
    if (search && !matchesAgentSearch(agent, search)) return false;
    return true;
  });
}

/**
 * Calcula `status_counts` sobre o conjunto filtrado de agentes antes da paginação.
 *
 * @migrate-to-backend As contagens agregadas (`status_counts`) de `GET /api/v1/agents` devem ser
 * calculadas no backend FastAPI antes do `LIMIT`/cursor.
 */
export function computeAgentStatusCounts(agents: readonly AgentSummary[]): AgentStatusCounts {
  const counts: AgentStatusCounts = {
    all: agents.length,
    draft: 0,
    shadow: 0,
    active: 0,
    archived: 0,
  };
  for (const agent of agents) {
    counts[agent.status] += 1;
  }
  return counts;
}

/**
 * Adiciona uma fonte de contexto autorizada, preservando unicidade após `trim()`.
 */
export function addContextSource(sources: readonly string[], rawSource: string): string[] {
  const trimmed = rawSource.trim();
  if (!trimmed || sources.includes(trimmed)) {
    return [...sources];
  }
  return [...sources, trimmed];
}

/**
 * Remove uma fonte de contexto autorizada.
 */
export function removeContextSource(sources: readonly string[], target: string): string[] {
  return sources.filter((item) => item !== target);
}

/**
 * Normaliza a janela de memória curta (inteiro >= 0).
 */
export function clampMemoryWindow(rawValue: string): number {
  const parsed = Number.parseInt(rawValue || "0", 10);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, parsed);
}

/**
 * Normaliza o teto de tokens por execução (inteiro >= 256).
 */
export function clampMaxTokensPerRun(rawValue: string): number {
  const parsed = Number.parseInt(rawValue || "256", 10);
  if (Number.isNaN(parsed)) return 256;
  return Math.max(256, parsed);
}
