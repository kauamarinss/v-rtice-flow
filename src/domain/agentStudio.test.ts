import { describe, expect, it } from "vitest";
import {
  addContextSource,
  agentToStudioDraft,
  buildAgentUpdatePayload,
  clampMaxTokensPerRun,
  clampMemoryWindow,
  computeAgentDeleteBlockingDependencies,
  createInitialAgentDraft,
  getAvailableSubAgents,
  getSelectableAiProviders,
  hasAgentDraftChanges,
  removeContextSource,
  resolveAgentModelLabel,
  resolveEffectiveProviderModel,
  resolveOrgDefaultProvider,
  shouldArchiveAgentOnDelete,
} from "./agentStudio";
import type { AgentEntity, AiProviderConfig } from "@/types/verticeApi";

function makeProvider(overrides: Partial<AiProviderConfig> = {}): AiProviderConfig {
  return {
    id: "prov_openai",
    organization_id: "org_atlas",
    kind: "openai",
    display_name: "OpenAI Corp",
    status: "active",
    is_default_provider: true,
    default_model_id: "gpt-4.1",
    available_models: [
      {
        id: "gpt-4.1",
        label: "GPT-4.1",
        context_window_tokens: 128_000,
        input_cost_per_1m_cents: 1200,
        output_cost_per_1m_cents: 3600,
        supports_tools: true,
        supports_json_schema: true,
      },
      {
        id: "gpt-4.1-mini",
        label: "GPT-4.1 Mini",
        context_window_tokens: 128_000,
        input_cost_per_1m_cents: 250,
        output_cost_per_1m_cents: 900,
        supports_tools: true,
        supports_json_schema: true,
      },
    ],
    keys: [],
    monthly_token_limit: 5_000_000,
    monthly_budget_cents: 250_000,
    estimated_tokens_30d: 100_000,
    estimated_spend_cents: 4_500,
    latency_p50_ms: 420,
    ...overrides,
  };
}

function makeAgent(overrides: Partial<AgentEntity> = {}): AgentEntity {
  return {
    id: "agt_01",
    organization_id: "org_atlas",
    code: "AGT-01",
    name: "Auditor Fiscal",
    description: "Conferência fiscal 3-Way Match",
    role_kind: "specialist",
    status: "active",
    department_label: "Fiscal",
    tone: "formal_audit",
    instructions: "Validar divergências em centavos inteiros.",
    structured_output_rules: '{"status":"ok"}',
    provider_id: null,
    model_id: null,
    temperature_tenths: 2,
    tool_bindings: [
      {
        connection_id: "conn_erp",
        connector_slug: "sap_b1",
        capability_key: "fetch_po",
        permission_mode: "read_only",
      },
    ],
    delegated_agent_ids: [],
    memory_config: {
      short_term_window_messages: 12,
      persist_entity_context: true,
      context_sources: ["Manual Fiscal"],
      max_tokens_per_run: 8_000,
      max_cost_per_run_cents: 150,
      require_human_approval_for_writes: true,
    },
    shared_with: "organization",
    revision: 2,
    versions: [
      {
        version: 1,
        created_at: "2026-01-01T10:00:00Z",
        summary: "Versão inicial",
        instructions: "Inicial",
        model_id: "org_default",
      },
      {
        version: 2,
        created_at: "2026-01-02T10:00:00Z",
        summary: "Ajuste fiscal",
        instructions: "Validar divergências em centavos inteiros.",
        model_id: "org_default",
      },
    ],
    used_in_workflow_ids: ["wf_01"],
    linked_workflows: [
      { id: "wf_01", code: "AUTO-01", name: "Auditoria 3-Way Match", status: "published" },
    ],
    updated_at: "2026-01-02T10:00:00Z",
    ...overrides,
  };
}

describe("domain/agentStudio", () => {
  it("hidrata rascunho com cópia defensiva e detecta alterações corretamente", () => {
    const agent = makeAgent();
    const draft = agentToStudioDraft(agent);

    expect(hasAgentDraftChanges(draft, null)).toBe(false);
    expect(hasAgentDraftChanges(draft, agent)).toBe(false);

    // Mutação nas cópias não deve contaminar o snapshot original
    draft.tool_bindings[0]!.permission_mode = "propose_with_approval";
    expect(agent.tool_bindings[0]!.permission_mode).toBe("read_only");
    expect(hasAgentDraftChanges(draft, agent)).toBe(true);

    const freshDraft = createInitialAgentDraft();
    expect(freshDraft.department_label).toBe("Operações");
    expect(freshDraft.memory_config.max_cost_per_run_cents).toBe(150);
  });

  it("filtra provedores selecionáveis, resolve padrão da org, rótulo e modelo efetivo", () => {
    const activeDefault = makeProvider({ id: "prov_a", is_default_provider: true });
    const degraded = makeProvider({
      id: "prov_b",
      display_name: "Anthropic",
      kind: "anthropic",
      status: "degraded",
      is_default_provider: false,
      default_model_id: "claude-sonnet",
      available_models: [
        {
          id: "claude-sonnet",
          label: "Claude Sonnet",
          context_window_tokens: 200_000,
          input_cost_per_1m_cents: 1500,
          output_cost_per_1m_cents: 7500,
          supports_tools: true,
          supports_json_schema: true,
        },
      ],
    });
    const disabled = makeProvider({
      id: "prov_off",
      status: "disabled",
      is_default_provider: false,
    });
    const planned = makeProvider({
      id: "prov_local",
      status: "planned_local",
      is_default_provider: false,
    });

    const all = [activeDefault, degraded, disabled, planned];
    expect(getSelectableAiProviders(all).map((p) => p.id)).toEqual(["prov_a", "prov_b"]);
    expect(resolveOrgDefaultProvider(all)?.id).toBe("prov_a");
    expect(resolveOrgDefaultProvider([degraded, disabled])?.id).toBe("prov_b");
    expect(resolveOrgDefaultProvider([disabled, planned])).toBeNull();

    // Rótulo de modelo
    expect(resolveAgentModelLabel(null, all)).toBe("Padrão da organização");
    expect(resolveAgentModelLabel(makeAgent(), all)).toBe("Padrão da org (OpenAI Corp · gpt-4.1)");
    expect(resolveAgentModelLabel(makeAgent(), [])).toBe("Padrão da organização");
    expect(
      resolveAgentModelLabel(makeAgent({ provider_id: "prov_b", model_id: "claude-sonnet" }), all),
    ).toBe("Anthropic · claude-sonnet");
    expect(
      resolveAgentModelLabel(makeAgent({ provider_id: "prov_desconhecido", model_id: "m1" }), all),
    ).toBe("m1");

    // Provedor e modelo efetivos
    const effDefault = resolveEffectiveProviderModel(null, null, all);
    expect(effDefault?.provider.id).toBe("prov_a");
    expect(effDefault?.model.id).toBe("gpt-4.1");

    const effExplicit = resolveEffectiveProviderModel("prov_a", "gpt-4.1-mini", all);
    expect(effExplicit?.model.id).toBe("gpt-4.1-mini");

    expect(resolveEffectiveProviderModel("prov_a", "modelo-inexistente", all)).toBeNull();
    expect(resolveEffectiveProviderModel(null, null, [])).toBeNull();
  });

  it("seleciona apenas especialistas não arquivados e diferentes do agente atual para sub-agentes", () => {
    const current = makeAgent({ id: "agt_coord", role_kind: "coordinator" });
    const specActive = makeAgent({ id: "agt_s1", role_kind: "specialist", status: "active" });
    const specDraft = makeAgent({ id: "agt_s2", role_kind: "specialist", status: "draft" });
    const specArchived = makeAgent({ id: "agt_s3", role_kind: "specialist", status: "archived" });
    const otherCoord = makeAgent({ id: "agt_c2", role_kind: "coordinator", status: "active" });

    const result = getAvailableSubAgents(
      [current, specActive, specDraft, specArchived, otherCoord],
      "agt_coord",
    );
    expect(result.map((a) => a.id)).toEqual(["agt_s1", "agt_s2"]);
  });

  it("valida custo em centavos inteiros e monta payload respeitando coordinator vs specialist", () => {
    const agent = makeAgent();
    const draft = agentToStudioDraft(agent);
    draft.delegated_agent_ids = ["agt_s1"];

    // Custo inválido falha com mensagem exata
    const invalid = buildAgentUpdatePayload({
      snapshot: agent,
      draft,
      costCapInput: "nao-e-numero",
      versionSummary: "",
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errorMessage).toContain("teto de custo por execução");
    }

    // Specialist limpa delegated_agent_ids e omite version_summary vazio
    const specialistPayload = buildAgentUpdatePayload({
      snapshot: agent,
      draft,
      costCapInput: "2,75",
      versionSummary: "   ",
    });
    expect(specialistPayload.ok).toBe(true);
    if (specialistPayload.ok) {
      expect(specialistPayload.payload.expected_revision).toBe(2);
      expect(specialistPayload.payload.delegated_agent_ids).toEqual([]);
      expect(specialistPayload.payload.memory_config?.max_cost_per_run_cents).toBe(275);
      expect("version_summary" in specialistPayload.payload).toBe(false);
    }

    // Coordinator preserva delegated_agent_ids e inclui version_summary aparado
    draft.role_kind = "coordinator";
    const coordPayload = buildAgentUpdatePayload({
      snapshot: agent,
      draft,
      costCapInput: "10,00",
      versionSummary: "  Nota da versão  ",
    });
    expect(coordPayload.ok).toBe(true);
    if (coordPayload.ok) {
      expect(coordPayload.payload.delegated_agent_ids).toEqual(["agt_s1"]);
      expect(coordPayload.payload.memory_config?.max_cost_per_run_cents).toBe(1000);
      expect(coordPayload.payload.version_summary).toBe("Nota da versão");
    }
  });

  it("consolida dependências bloqueantes de exclusão e regra de soft vs hard delete", () => {
    // Com linked_workflows + serverBlocking deduplicado
    const depsWithLinked = computeAgentDeleteBlockingDependencies({
      linkedWorkflows: [
        { id: "wf_01", code: "AUTO-01", name: "Auditoria 3-Way Match", status: "published" },
      ],
      usedInWorkflowIds: ["wf_01", "wf_ignored_when_linked_present"],
      serverBlocking: [
        { id: "wf_01", label: "AUTO-01 · Auditoria 3-Way Match", type: "workflow" },
        { id: "wf_99", label: "AUTO-99 · Concorrente", type: "workflow" },
      ],
    });
    expect(depsWithLinked).toHaveLength(2);
    expect(depsWithLinked.map((d) => d.id)).toEqual(["wf_01", "wf_99"]);

    // Fallback para used_in_workflow_ids quando linked_workflows vier vazio
    const depsFallback = computeAgentDeleteBlockingDependencies({
      linkedWorkflows: [],
      usedInWorkflowIds: ["wf_legacy"],
      serverBlocking: [],
    });
    expect(depsFallback).toEqual([{ id: "wf_legacy", label: "wf_legacy", type: "workflow" }]);

    // Soft delete vs hard delete
    expect(shouldArchiveAgentOnDelete(null)).toBe(false);
    expect(
      shouldArchiveAgentOnDelete(
        makeAgent({
          status: "draft",
          versions: [makeAgent().versions[0]!],
        }),
      ),
    ).toBe(false);
    expect(shouldArchiveAgentOnDelete(makeAgent({ status: "draft" }))).toBe(true);
    expect(
      shouldArchiveAgentOnDelete(
        makeAgent({
          status: "active",
          versions: [makeAgent().versions[0]!],
        }),
      ),
    ).toBe(true);
  });

  it("manipula fontes de contexto e normaliza limites numéricos de memória", () => {
    expect(addContextSource(["Manual"], "  Política Q4  ")).toEqual(["Manual", "Política Q4"]);
    expect(addContextSource(["Manual"], "Manual")).toEqual(["Manual"]);
    expect(addContextSource(["Manual"], "   ")).toEqual(["Manual"]);
    expect(removeContextSource(["Manual", "Política Q4"], "Manual")).toEqual(["Política Q4"]);

    expect(clampMemoryWindow("20")).toBe(20);
    expect(clampMemoryWindow("-5")).toBe(0);
    expect(clampMemoryWindow("")).toBe(0);
    expect(clampMemoryWindow("abc")).toBe(0);

    expect(clampMaxTokensPerRun("10000")).toBe(10000);
    expect(clampMaxTokensPerRun("100")).toBe(256);
    expect(clampMaxTokensPerRun("")).toBe(256);
    expect(clampMaxTokensPerRun("abc")).toBe(256);
  });
});
