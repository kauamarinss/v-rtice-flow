/**
 * Geradores determinísticos das fixtures:
 * - `docs/contract-fixtures/compiler.json` (>= 20 grafos → códigos esperados)
 * - `docs/contract-fixtures/engine-scenarios.json` (>= 12 cenários de execução determinística)
 */

import type {
  GraphEdge,
  GraphNode,
  JsonValue,
  RunStatus,
  StepStatus,
  ValidationIssueCode,
  WorkflowGraph,
} from "@/types/verticeApi";
import { validateGraph, type CompileContext } from "../compiler";
import { simulate, type SimulatedEvent, type SimulateInput } from "../simulate";

export interface CompilerExpectedIssue {
  code: ValidationIssueCode;
  severity: "error" | "warning";
  node_id?: string;
}

export interface CompilerFixtureCase {
  id: string;
  description: string;
  input: {
    graph: WorkflowGraph;
    context: CompileContext;
  };
  expected: {
    valid: boolean;
    issues: CompilerExpectedIssue[];
  };
}

export interface CompilerFixture {
  schema_version: "1.0.0";
  cases: CompilerFixtureCase[];
}

export interface EngineScenarioFixtureCase {
  id: string;
  description: string;
  input: {
    graph: WorkflowGraph;
    simulation: SimulateInput;
  };
  expected: {
    status: RunStatus;
    node_statuses: Record<string, StepStatus>;
    taken_ports: Record<string, string | null>;
    outputs: Record<string, Record<string, JsonValue>>;
    event_kinds: SimulatedEvent["kind"][];
    total_ai_cost_cents: number;
    error_code?: string;
  };
}

export interface EngineScenariosFixture {
  schema_version: "1.0.0";
  cases: EngineScenarioFixtureCase[];
}

function mkNode(
  id: string,
  subtype: string,
  category: GraphNode["category"],
  kind: GraphNode["kind"],
  config: GraphNode["config"] = {},
  extra: Partial<GraphNode> = {},
): GraphNode {
  return {
    id,
    kind,
    label: id,
    position: { x: 0, y: 0 },
    config,
    ...(category !== undefined ? { category } : {}),
    subtype,
    ...extra,
  };
}

function mkEdge(source: string, target: string, condition?: string): GraphEdge {
  return {
    id: `${source}__${target}${condition ? `__${condition}` : ""}`,
    source,
    target,
    ...(condition !== undefined ? { condition } : {}),
  };
}

function makeCompilerCase(
  id: string,
  description: string,
  graph: WorkflowGraph,
  context: CompileContext = {},
): CompilerFixtureCase {
  const issues = validateGraph(graph, context);
  return {
    id,
    description,
    input: { graph, context },
    expected: {
      valid: !issues.some((i) => i.severity === "error"),
      issues: issues.map((i) => ({
        code: i.code,
        severity: i.severity,
        ...(i.node_id !== undefined ? { node_id: i.node_id } : {}),
      })),
    },
  };
}

const SAMPLE_PROD_CONN = {
  id: "conn_sap_prod",
  environment: "production" as const,
  status: "active" as const,
  account_label: "SAP Produção",
};

const SAMPLE_DRAFT_CONN = {
  id: "conn_sap_draft",
  environment: "draft" as const,
  status: "active" as const,
  account_label: "SAP Sandbox Rascunho",
};

const SAMPLE_DISABLED_CONN = {
  id: "conn_sap_disabled",
  environment: "production" as const,
  status: "disabled" as const,
  account_label: "SAP Desativado",
};

const SAMPLE_ACTIVE_AGENT = { id: "agt_fiscal_01", status: "active" as const };
const SAMPLE_ARCHIVED_AGENT = { id: "agt_old_01", status: "archived" as const };
const SAMPLE_ACTIVE_PROVIDER = { id: "prov_openai_01", status: "active" as const };

export function buildCompilerFixture(): CompilerFixture {
  const cases: CompilerFixtureCase[] = [
    // 1. Grafo vazio
    makeCompilerCase("graph_empty", "Grafo sem nós emite GRAPH_EMPTY.", { nodes: [], edges: [] }),

    // 2. Sem gatilho
    makeCompilerCase(
      "graph_no_trigger",
      "Grafo sem nó da categoria trigger emite GRAPH_NO_TRIGGER.",
      {
        nodes: [
          mkNode("map_1", "data_map", "data", "deterministic"),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("map_1", "end_1")],
      },
    ),

    // 3. Múltiplos gatilhos
    makeCompilerCase("graph_multiple_triggers", "Dois gatilhos emitem GRAPH_MULTIPLE_TRIGGERS.", {
      nodes: [
        mkNode("trg_1", "trigger_manual", "trigger", "source"),
        mkNode("trg_2", "trigger_webhook", "trigger", "source"),
        mkNode("end_1", "gov_terminal", "governance", "terminal"),
      ],
      edges: [mkEdge("trg_1", "end_1"), mkEdge("trg_2", "end_1")],
    }),

    // 4. Ciclo direto (A → B → A)
    makeCompilerCase("graph_cycle_direct", "Ciclo entre dois nós emite GRAPH_CYCLE.", {
      nodes: [
        mkNode("trg_1", "trigger_manual", "trigger", "source"),
        mkNode("map_a", "data_map", "data", "deterministic"),
        mkNode("map_b", "data_map", "data", "deterministic"),
      ],
      edges: [mkEdge("trg_1", "map_a"), mkEdge("map_a", "map_b"), mkEdge("map_b", "map_a")],
    }),

    // 5. Nó inalcançável
    makeCompilerCase(
      "node_unreachable_orphan",
      "Nó desconectado do gatilho emite NODE_UNREACHABLE.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
          mkNode("orphan_1", "data_map", "data", "deterministic"),
        ],
        edges: [mkEdge("trg_1", "end_1")],
      },
    ),

    // 6. Aresta dangling (target inexistente)
    makeCompilerCase(
      "edge_dangling_target",
      "Aresta apontando para nó inexistente emite EDGE_DANGLING.",
      {
        nodes: [mkNode("trg_1", "trigger_manual", "trigger", "source")],
        edges: [mkEdge("trg_1", "ghost_node")],
      },
    ),

    // 7. Porta inválida em logic_if_else
    makeCompilerCase(
      "edge_condition_invalid_if_else",
      "Condição 'sim' em logic_if_else emite EDGE_CONDITION_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("if_1", "logic_if_else", "logic", "decision", {
            logic_combinator: "AND",
            logic_conditions_json: JSON.stringify([
              { field: "{{trigger.total_cents}}", operator: ">", value: "100" },
            ]),
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "if_1"), mkEdge("if_1", "end_1", "sim")],
      },
    ),

    // 8. Porta inválida em logic_switch
    makeCompilerCase(
      "edge_condition_invalid_switch",
      "Condição fora de switch_cases_json (e != default) emite EDGE_CONDITION_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("sw_1", "logic_switch", "logic", "decision", {
            switch_field: "{{trigger.uf}}",
            switch_cases_json: JSON.stringify([{ match: "SP", label: "São Paulo" }]),
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "sw_1"), mkEdge("sw_1", "end_1", "RJ")],
      },
    ),

    // 9. Aresta saindo de gov_terminal
    makeCompilerCase(
      "edge_from_terminal_invalid",
      "Aresta saindo de gov_terminal emite EDGE_CONDITION_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
          mkNode("end_2", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "end_1"), mkEdge("end_1", "end_2")],
      },
    ),

    // 10. Config inválida (logic_conditions_json malformado)
    makeCompilerCase(
      "node_config_invalid_json",
      "JSON malformado em logic_conditions_json emite NODE_CONFIG_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("if_1", "logic_if_else", "logic", "decision", {
            logic_conditions_json: "{invalido",
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "if_1"), mkEdge("if_1", "end_1", "true_branch")],
      },
    ),

    // 11. Config inválida (conversão não suportada em data_format_convert)
    makeCompilerCase(
      "node_config_invalid_format_convert",
      "Conversão xml → csv não suportada na v1 emite NODE_CONFIG_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("conv_1", "data_format_convert", "data", "deterministic", {
            source_format: "xml",
            target_format: "csv",
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "conv_1"), mkEdge("conv_1", "end_1")],
      },
    ),

    // 12. Config inválida (action_http com URL inválida)
    makeCompilerCase(
      "node_config_invalid_http_url",
      "URL sem http/https em action_http emite NODE_CONFIG_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("http_1", "action_http", "action", "action", {
            http_method: "POST",
            http_url: "ftp://servidor.interno/arquivo",
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "http_1"), mkEdge("http_1", "end_1")],
      },
    ),

    // 13. Expressão sintaticamente inválida
    makeCompilerCase(
      "expression_invalid_syntax",
      "Chamada de função em expressão emite EXPRESSION_INVALID.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("var_1", "data_variable", "data", "deterministic", {
            variable_name: "upper_id",
            variable_expression: "{{trigger.id.toUpperCase()}}",
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "var_1"), mkEdge("var_1", "end_1")],
      },
    ),

    // 14. Referência a etapa inexistente
    makeCompilerCase(
      "expression_unknown_ref_missing_node",
      "Referência a etapa inexistente emite EXPRESSION_UNKNOWN_REF.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("var_1", "data_variable", "data", "deterministic", {
            variable_name: "total",
            variable_expression: "{{etapa_que_nao_existe.valor}}",
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "var_1"), mkEdge("var_1", "end_1")],
      },
    ),

    // 15. Referência a etapa futura (não ancestral)
    makeCompilerCase(
      "expression_unknown_ref_future_node",
      "Referência a nó posterior no DAG emite EXPRESSION_UNKNOWN_REF.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("var_1", "data_variable", "data", "deterministic", {
            variable_name: "futuro",
            variable_expression: "{{map_2.mapped_payload}}",
          }),
          mkNode("map_2", "data_map", "data", "deterministic"),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "var_1"), mkEdge("var_1", "map_2"), mkEdge("map_2", "end_1")],
      },
    ),

    // 16. Subtipo fora da v1 em rascunho → warning (válido em draft_only)
    makeCompilerCase(
      "node_not_executable_warning_in_draft",
      "Subtipo fora da v1 (data_transform) gera warning em draft_only mantendo valid=true.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("tr_1", "data_transform", "data", "deterministic", {
            normalize_currency_cents: true,
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "tr_1"), mkEdge("tr_1", "end_1")],
      },
      { targetStatus: "draft_only" },
    ),

    // 17. Subtipo fora da v1 em shadow → error (bloqueia promoção)
    makeCompilerCase(
      "node_not_executable_error_in_shadow",
      "Subtipo fora da v1 (logic_loop) gera error em shadow impedindo promoção.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("loop_1", "logic_loop", "logic", "deterministic", {
            loop_collection_expr: "{{trigger.items}}",
            max_iterations: 50,
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "loop_1"), mkEdge("loop_1", "end_1")],
      },
      { targetStatus: "shadow" },
    ),

    // 18. Ação sem conexão vinculada
    makeCompilerCase(
      "connection_required_missing",
      "action_connector sem connection_id emite CONNECTION_REQUIRED.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("act_1", "action_connector", "action", "action", {}),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "act_1"), mkEdge("act_1", "end_1")],
      },
    ),

    // 19. Ação com conexão desativada
    makeCompilerCase(
      "connection_required_disabled",
      "action_connector com conexão desativada emite CONNECTION_REQUIRED.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode(
            "act_1",
            "action_connector",
            "action",
            "action",
            {},
            { connection_id: SAMPLE_DISABLED_CONN.id },
          ),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "act_1"), mkEdge("act_1", "end_1")],
      },
      { targetStatus: "shadow", connections: [SAMPLE_DISABLED_CONN] },
    ),

    // 20. Conexão draft em produção → CONNECTION_DRAFT_IN_PRODUCTION
    makeCompilerCase(
      "connection_draft_in_production_blocked",
      "Conexão em ambiente draft em fluxo published emite CONNECTION_DRAFT_IN_PRODUCTION.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode(
            "act_1",
            "action_connector",
            "action",
            "action",
            {},
            { connection_id: SAMPLE_DRAFT_CONN.id },
          ),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "act_1"), mkEdge("act_1", "end_1")],
      },
      { targetStatus: "published", connections: [SAMPLE_DRAFT_CONN] },
    ),

    // 21. Agente ausente em ai_agent_ref → AGENT_REQUIRED
    makeCompilerCase(
      "agent_required_missing_ref",
      "ai_agent_ref sem agent_id emite AGENT_REQUIRED.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("ai_1", "ai_agent_ref", "ai", "ai_agent", { ai_prompt: "Analise." }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "ai_1"), mkEdge("ai_1", "end_1")],
      },
      {
        targetStatus: "published",
        agents: [SAMPLE_ACTIVE_AGENT],
        aiProviders: [SAMPLE_ACTIVE_PROVIDER],
      },
    ),

    // 22. Agente arquivado → AGENT_REQUIRED
    makeCompilerCase(
      "agent_required_archived_agent",
      "Nó de IA vinculado a agente arquivado emite AGENT_REQUIRED.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode(
            "ai_1",
            "ai_analyze",
            "ai",
            "ai_agent",
            { ai_prompt: "Analise." },
            { agent_id: SAMPLE_ARCHIVED_AGENT.id },
          ),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "ai_1"), mkEdge("ai_1", "end_1")],
      },
      { targetStatus: "published", agents: [SAMPLE_ARCHIVED_AGENT] },
    ),

    // 23. Grafo completo válido em produção
    makeCompilerCase(
      "valid_production_hybrid_graph",
      "Grafo híbrido completo com gatilho, lógica, IA, aprovação, ação de produção e terminais é válido.",
      {
        nodes: [
          mkNode("trg_1", "trigger_webhook", "trigger", "source", { http_method: "POST" }),
          mkNode("if_1", "logic_if_else", "logic", "decision", {
            logic_combinator: "AND",
            logic_conditions_json: JSON.stringify([
              { field: "{{trigger.total_cents}}", operator: ">", value: "500000" },
            ]),
          }),
          mkNode(
            "ai_1",
            "ai_analyze",
            "ai",
            "ai_agent",
            { ai_prompt: "Analisar divergência" },
            { agent_id: SAMPLE_ACTIVE_AGENT.id },
          ),
          mkNode("apr_1", "gov_approval", "governance", "approval", {
            sla_hours: 24,
            approval_ceiling_cents: 5_000_000,
          }),
          mkNode(
            "act_1",
            "action_connector",
            "action",
            "action",
            {},
            { connection_id: SAMPLE_PROD_CONN.id },
          ),
          mkNode("end_ok", "gov_terminal", "governance", "terminal"),
          mkNode("end_rej", "gov_terminal", "governance", "terminal"),
        ],
        edges: [
          mkEdge("trg_1", "if_1"),
          mkEdge("if_1", "ai_1", "true_branch"),
          mkEdge("if_1", "act_1", "false_branch"),
          mkEdge("ai_1", "apr_1"),
          mkEdge("apr_1", "act_1", "approved"),
          mkEdge("apr_1", "end_rej", "rejected"),
          mkEdge("act_1", "end_ok"),
        ],
      },
      {
        targetStatus: "published",
        connections: [SAMPLE_PROD_CONN],
        agents: [SAMPLE_ACTIVE_AGENT],
        aiProviders: [SAMPLE_ACTIVE_PROVIDER],
      },
    ),

    // 24. Variável não declarada em vars gera warning EXPRESSION_UNKNOWN_REF
    makeCompilerCase(
      "expression_unknown_var_warning",
      "Referência a vars.CHAVE ausente de variableKeys gera warning EXPRESSION_UNKNOWN_REF mantendo valid=true.",
      {
        nodes: [
          mkNode("trg_1", "trigger_manual", "trigger", "source"),
          mkNode("var_1", "data_variable", "data", "deterministic", {
            variable_name: "destino",
            variable_expression: "{{vars.EMAIL_INEXISTENTE}}",
          }),
          mkNode("end_1", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg_1", "var_1"), mkEdge("var_1", "end_1")],
      },
      { targetStatus: "published", variableKeys: ["EMAIL_CONTROLADORIA"] },
    ),
  ];

  return {
    schema_version: "1.0.0",
    cases,
  };
}

function makeScenarioCase(
  id: string,
  description: string,
  graph: WorkflowGraph,
  simulation: SimulateInput,
): EngineScenarioFixtureCase {
  const result = simulate(graph, simulation);
  return {
    id,
    description,
    input: { graph, simulation },
    expected: {
      status: result.status,
      node_statuses: result.node_statuses,
      taken_ports: result.taken_ports,
      outputs: result.outputs,
      event_kinds: result.events.map((ev) => ev.kind),
      total_ai_cost_cents: result.total_ai_cost_cents,
      ...(result.error_code !== undefined ? { error_code: result.error_code } : {}),
    },
  };
}

const SAMPLE_NFE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc>
  <NFe>
    <infNFe Id="NFe35261142108911000180550010000804121445109281">
      <ide><nNF>080412</nNF><serie>1</serie><dhEmi>2026-11-29T10:15:00-03:00</dhEmi></ide>
      <emit><CNPJ>42108911000180</CNPJ><xNome>Fornecedor Alfa S/A</xNome></emit>
      <dest><CNPJ>11222333000181</CNPJ><xNome>Atlas Varejo Ltda</xNome></dest>
      <det nItem="1">
        <prod>
          <cProd>SKU-4410</cProd>
          <xProd>Cabo Industrial 10mm</xProd>
          <NCM>85444900</NCM>
          <qCom>10.0000</qCom>
          <vUnCom>125.50</vUnCom>
          <vProd>1255.00</vProd>
        </prod>
      </det>
      <det nItem="2">
        <prod>
          <cProd>SKU-4420</cProd>
          <xProd>Conector Blindado</xProd>
          <NCM>85369090</NCM>
          <qCom>2.0000</qCom>
          <vUnCom>50.25</vUnCom>
          <vProd>100.50</vProd>
        </prod>
      </det>
      <total><ICMSTot><vNF>1355.50</vNF></ICMSTot></total>
    </infNFe>
  </NFe>
</nfeProc>`;

export function buildEngineScenariosFixture(): EngineScenariosFixture {
  const ifElseGraph: WorkflowGraph = {
    nodes: [
      mkNode("trg", "trigger_manual", "trigger", "source"),
      mkNode("cond", "logic_if_else", "logic", "decision", {
        logic_combinator: "AND",
        logic_conditions_json: JSON.stringify([
          { field: "{{trigger.total_cents}}", operator: ">", value: "500000" },
        ]),
      }),
      mkNode("end_high", "gov_terminal", "governance", "terminal", { final_outcome: "high_value" }),
      mkNode("end_low", "gov_terminal", "governance", "terminal", { final_outcome: "standard" }),
    ],
    edges: [
      mkEdge("trg", "cond"),
      mkEdge("cond", "end_high", "true_branch"),
      mkEdge("cond", "end_low", "false_branch"),
    ],
  };

  const switchGraph: WorkflowGraph = {
    nodes: [
      mkNode("trg", "trigger_webhook", "trigger", "source"),
      mkNode("sw", "logic_switch", "logic", "decision", {
        switch_field: "{{trigger.risk_tier}}",
        switch_cases_json: JSON.stringify([
          { match: "alto", label: "Risco alto" },
          { match: "medio", label: "Risco médio" },
        ]),
      }),
      mkNode("end_alto", "gov_terminal", "governance", "terminal", { final_outcome: "escalated" }),
      mkNode("end_medio", "gov_terminal", "governance", "terminal", { final_outcome: "reviewed" }),
      mkNode("end_default", "gov_terminal", "governance", "terminal", {
        final_outcome: "auto_cleared",
      }),
    ],
    edges: [
      mkEdge("trg", "sw"),
      mkEdge("sw", "end_alto", "alto"),
      mkEdge("sw", "end_medio", "medio"),
      mkEdge("sw", "end_default", "default"),
    ],
  };

  const cases: EngineScenarioFixtureCase[] = [
    // 1. Fluxo linear determinístico com variável e data_map
    makeScenarioCase(
      "linear_variable_and_map",
      "Fluxo linear: trigger → data_variable → data_map → gov_terminal preserva tipos e interpola.",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode("set_var", "data_variable", "data", "deterministic", {
            variable_name: "ref_formatada",
            variable_expression: "DOC-{{trigger.invoice_number}}",
          }),
          mkNode("map_out", "data_map", "data", "deterministic", {
            mappings_json: JSON.stringify({
              reference: "{{vars.ref_formatada}}",
              total_cents: "{{trigger.total_cents}}",
              run_mode: "{{run.mode}}",
            }),
          }),
          mkNode("done", "gov_terminal", "governance", "terminal", { final_outcome: "mapped" }),
        ],
        edges: [mkEdge("trg", "set_var"), mkEdge("set_var", "map_out"), mkEdge("map_out", "done")],
      },
      {
        mode: "simulation",
        triggerPayload: { invoice_number: "080412", total_cents: 4823075 },
      },
    ),

    // 2. If/Else tomando ramo true (ramo false vira skipped)
    makeScenarioCase(
      "if_else_true_skips_false_branch",
      "logic_if_else verdadeiro ativa true_branch e marca false_branch como skipped.",
      ifElseGraph,
      {
        mode: "simulation",
        triggerPayload: { total_cents: 750000 },
      },
    ),

    // 3. If/Else tomando ramo false (ramo true vira skipped)
    makeScenarioCase(
      "if_else_false_skips_true_branch",
      "logic_if_else falso ativa false_branch e marca true_branch como skipped.",
      ifElseGraph,
      {
        mode: "simulation",
        triggerPayload: { total_cents: 250000 },
      },
    ),

    // 4. Switch com match explícito
    makeScenarioCase(
      "switch_matches_explicit_case",
      "logic_switch casa caso 'alto' e marca casos 'medio' e 'default' como skipped.",
      switchGraph,
      {
        mode: "simulation",
        triggerPayload: { risk_tier: "alto" },
      },
    ),

    // 5. Switch caindo em default
    makeScenarioCase(
      "switch_falls_back_to_default",
      "logic_switch sem correspondência cai na porta default.",
      switchGraph,
      {
        mode: "simulation",
        triggerPayload: { risk_tier: "baixo" },
      },
    ),

    // 6. Convergência (merge) após ramos exclusivos: nó final executa quando 1 aresta é ativa e 1 inativa
    makeScenarioCase(
      "branch_merge_executes_when_one_incoming_active",
      "Nó de convergência após if/else executa quando todas as arestas de entrada estão resolvidas (1 ativa + 1 inativa).",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode("cond", "logic_and_or", "logic", "decision", {
            logic_combinator: "OR",
            logic_conditions_json: JSON.stringify([
              { field: "{{trigger.uf}}", operator: "==", value: "SP" },
              { field: "{{trigger.priority}}", operator: "==", value: "alta" },
            ]),
          }),
          mkNode("fast_track", "data_variable", "data", "deterministic", {
            variable_name: "rota",
            variable_expression: "rapida",
          }),
          mkNode("std_track", "data_variable", "data", "deterministic", {
            variable_name: "rota",
            variable_expression: "padrao",
          }),
          mkNode("merge_map", "data_map", "data", "deterministic", {
            mappings_json: JSON.stringify({ rota_final: "{{vars.rota}}" }),
          }),
          mkNode("done", "gov_terminal", "governance", "terminal"),
        ],
        edges: [
          mkEdge("trg", "cond"),
          mkEdge("cond", "fast_track", "true_branch"),
          mkEdge("cond", "std_track", "false_branch"),
          mkEdge("fast_track", "merge_map"),
          mkEdge("std_track", "merge_map"),
          mkEdge("merge_map", "done"),
        ],
      },
      {
        mode: "simulation",
        triggerPayload: { uf: "RJ", priority: "alta" },
      },
    ),

    // 7. logic_filter rejeitando registro
    makeScenarioCase(
      "logic_filter_blocks_unmatched_record",
      "logic_filter falso suprime aresta incondicional e segue apenas por filtered_out.",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode("flt", "logic_filter", "logic", "decision", {
            logic_combinator: "AND",
            logic_conditions_json: JSON.stringify([
              { field: "{{trigger.active}}", operator: "equals", value: "true" },
            ]),
          }),
          mkNode("proceed", "gov_terminal", "governance", "terminal", {
            final_outcome: "processed",
          }),
          mkNode("discard", "gov_terminal", "governance", "terminal", {
            final_outcome: "filtered_out",
          }),
        ],
        edges: [
          mkEdge("trg", "flt"),
          mkEdge("flt", "proceed"),
          mkEdge("flt", "discard", "filtered_out"),
        ],
      },
      {
        mode: "simulation",
        triggerPayload: { active: false },
      },
    ),

    // 8. Fan-out paralelo com logic_branch + logic_wait + convergência
    makeScenarioCase(
      "parallel_branch_and_wait_join",
      "logic_branch dispara duas trilhas paralelas que convergem em data_json.",
      {
        nodes: [
          mkNode("trg", "trigger_schedule", "trigger", "source", {
            cron_expression: "0 8 * * 1-5",
          }),
          mkNode("br", "logic_branch", "logic", "decision", { branch_strategy: "parallel_all" }),
          mkNode("wait_a", "logic_wait", "logic", "deterministic", {
            wait_duration: 5,
            wait_unit: "minutos",
          }),
          mkNode("var_b", "data_variable", "data", "deterministic", {
            variable_name: "tag",
            variable_expression: "ok",
          }),
          mkNode("join_json", "data_json", "data", "deterministic", {
            template_json: JSON.stringify({
              waited_seconds: "{{wait_a.waited_seconds}}",
              tag: "{{vars.tag}}",
            }),
          }),
          mkNode("done", "gov_terminal", "governance", "terminal"),
        ],
        edges: [
          mkEdge("trg", "br"),
          mkEdge("br", "wait_a"),
          mkEdge("br", "var_b"),
          mkEdge("wait_a", "join_json"),
          mkEdge("var_b", "join_json"),
          mkEdge("join_json", "done"),
        ],
      },
      { mode: "simulation" },
    ),

    // 9. data_filter sobre lista + data_format_convert JSON → CSV
    makeScenarioCase(
      "data_filter_and_json_to_csv",
      "data_filter filtra itens acima de 10000 centavos e data_format_convert converte lista para CSV.",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode("flt", "data_filter", "data", "deterministic", {
            source_expression: "{{trigger.items}}",
            logic_combinator: "AND",
            logic_conditions_json: JSON.stringify([
              { field: "{{item.total_cents}}", operator: ">=", value: "10000" },
            ]),
          }),
          mkNode("to_csv", "data_format_convert", "data", "deterministic", {
            source_format: "json",
            target_format: "csv",
            source_expression: "{{flt.valid_items}}",
            delimiter: ";",
          }),
          mkNode("done", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg", "flt"), mkEdge("flt", "to_csv"), mkEdge("to_csv", "done")],
      },
      {
        mode: "simulation",
        triggerPayload: {
          items: [
            { sku: "A1", total_cents: 15000 },
            { sku: "B2", total_cents: 4500 },
            { sku: "C3", total_cents: 22000 },
          ],
        },
      },
    ),

    // 10. data_format_convert CSV → JSON + data_json extraindo caminho
    makeScenarioCase(
      "csv_to_json_and_json_extract",
      "Converte CSV de entrada em JSON e extrai primeiro SKU via data_json.",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode("from_csv", "data_format_convert", "data", "deterministic", {
            source_format: "csv",
            target_format: "json",
            source_expression: "{{trigger.csv_body}}",
            delimiter: ",",
          }),
          mkNode("pick_first", "data_json", "data", "deterministic", {
            source_expression: "{{from_csv}}",
            json_path: "$.data[0].sku",
          }),
          mkNode("done", "gov_terminal", "governance", "terminal"),
        ],
        edges: [
          mkEdge("trg", "from_csv"),
          mkEdge("from_csv", "pick_first"),
          mkEdge("pick_first", "done"),
        ],
      },
      {
        mode: "simulation",
        triggerPayload: {
          csv_body: "sku,qty\nSKU-10,5\nSKU-20,12",
        },
      },
    ),

    // 11. data_format_convert XML de NF-e → JSON (centavos inteiros exatos) + decisão condicional
    makeScenarioCase(
      "nfe_xml_to_json_and_threshold_decision",
      "Converte XML de NF-e para JSON com total_cents exato (135550) e roteia por logic_if_else.",
      {
        nodes: [
          mkNode("trg", "trigger_webhook", "trigger", "source"),
          mkNode("parse_nfe", "data_format_convert", "data", "deterministic", {
            source_format: "xml_nfe",
            target_format: "json",
            source_expression: "{{trigger.xml_content}}",
          }),
          mkNode("check_total", "logic_if_else", "logic", "decision", {
            logic_combinator: "AND",
            logic_conditions_json: JSON.stringify([
              { field: "{{parse_nfe.total_cents}}", operator: ">", value: "100000" },
            ]),
          }),
          mkNode("end_review", "gov_terminal", "governance", "terminal", {
            final_outcome: "review_required",
          }),
          mkNode("end_auto", "gov_terminal", "governance", "terminal", {
            final_outcome: "auto_approved",
          }),
        ],
        edges: [
          mkEdge("trg", "parse_nfe"),
          mkEdge("parse_nfe", "check_total"),
          mkEdge("check_total", "end_review", "true_branch"),
          mkEdge("check_total", "end_auto", "false_branch"),
        ],
      },
      {
        mode: "simulation",
        triggerPayload: { xml_content: SAMPLE_NFE_XML },
      },
    ),

    // 12. Modo shadow: gov_approval → shadow_auto (approved) + action_http POST → would_execute
    makeScenarioCase(
      "shadow_mode_auto_approval_and_would_execute",
      "Em shadow, gov_approval registra shadow_auto → approved e escrita externa registra would_execute sem gravar.",
      {
        nodes: [
          mkNode("trg", "trigger_webhook", "trigger", "source"),
          mkNode("apr", "gov_approval", "governance", "approval", {
            sla_hours: 24,
            approval_ceiling_cents: 500000,
          }),
          mkNode("post_erp", "action_http", "action", "action", {
            http_method: "POST",
            http_url: "https://erp.empresa.interno/v1/faturas",
          }),
          mkNode("end_ok", "gov_terminal", "governance", "terminal", {
            final_outcome: "shadow_ok",
          }),
          mkNode("end_rej", "gov_terminal", "governance", "terminal", {
            final_outcome: "rejected",
          }),
        ],
        edges: [
          mkEdge("trg", "apr"),
          mkEdge("apr", "post_erp", "approved"),
          mkEdge("apr", "end_rej", "rejected"),
          mkEdge("post_erp", "end_ok"),
        ],
      },
      {
        mode: "shadow",
        triggerPayload: { invoice_id: "NF-900" },
      },
    ),

    // 13. Orçamento de IA excedido → BUDGET_EXCEEDED
    makeScenarioCase(
      "ai_budget_exceeded_fails_run",
      "Quando o custo acumulado de IA ultrapassa budget_cap_cents, etapa falha com BUDGET_EXCEEDED e run vira failed.",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode(
            "ai_1",
            "ai_classify",
            "ai",
            "ai_agent",
            { ai_prompt: "Classificar" },
            { agent_id: "agt_1" },
          ),
          mkNode(
            "ai_2",
            "ai_summarize",
            "ai",
            "ai_agent",
            { ai_prompt: "Resumir" },
            { agent_id: "agt_1" },
          ),
          mkNode("done", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg", "ai_1"), mkEdge("ai_1", "ai_2"), mkEdge("ai_2", "done")],
      },
      {
        mode: "simulation",
        budgetCapCents: 50,
        aiStepCostCents: 35,
      },
    ),

    // 14. Produção com operação externa incerta → requires_reconciliation (zero retry cego) + mascaramento de segredos
    makeScenarioCase(
      "production_uncertain_external_op_and_secret_masking",
      "Falha incerta em escrita de produção leva para requires_reconciliation sem retry cego e mascara segredos.",
      {
        nodes: [
          mkNode("trg", "trigger_manual", "trigger", "source"),
          mkNode("map_1", "data_map", "data", "deterministic", {
            mappings_json: JSON.stringify({
              leaked_attempt: "{{vars.API_SECRET}}",
              public_tag: "{{vars.ENV_TAG}}",
            }),
          }),
          mkNode(
            "act_write",
            "action_connector",
            "action",
            "action",
            { writes_external: true },
            { connection_id: "conn_sap_prod" },
          ),
          mkNode("done", "gov_terminal", "governance", "terminal"),
        ],
        edges: [mkEdge("trg", "map_1"), mkEdge("map_1", "act_write"), mkEdge("act_write", "done")],
      },
      {
        mode: "production",
        vars: { API_SECRET: "super_secret_token_123", ENV_TAG: "prod-br" },
        secretVarKeys: ["API_SECRET"],
        injectedFailures: {
          act_write: {
            error_code: "REMOTE_TIMEOUT_UNCERTAIN",
            error_message: "Timeout após envio ao SAP S/4HANA; efeito remoto incerto.",
            uncertain: true,
          },
        },
      },
    ),
  ];

  return {
    schema_version: "1.0.0",
    cases,
  };
}
