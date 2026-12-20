/**
 * Compilador estático determinístico de grafos (`validateGraph`).
 * Usado por `validateWorkflow`, como pré-condição para `shadow` e `published` em
 * `transitionWorkflowStatus`, e validado contra `docs/contract-fixtures/compiler.json`.
 *
 * @migrate-to-backend O backend FastAPI (BE-07 / BE-09) deve emitir exatamente estes
 * códigos e severidades ao validar/promover workflows.
 */

import type {
  AgentSummary,
  AiProviderConfig,
  ConnectorConnection,
  GraphEdge,
  GraphNode,
  ValidationIssue,
  WorkflowGraph,
  WorkflowStatus,
} from "@/types/verticeApi";
import {
  isExecutableSubtypeV1,
  KNOWN_SUBTYPE_SET,
  resolveEngineNodeCategory,
  SUBTYPE_ENGINE_POLICIES,
  type KnownNodeSubtype,
} from "./executableSubtypes";
import {
  extractExpressionPaths,
  RESERVED_EXPRESSION_ROOTS,
  type ParsedExpressionPath,
} from "./expressions";
import {
  parseStrictLogicConditionsJson,
  parseStrictMappingsJson,
  parseStrictSwitchCasesJson,
  validateNodeConfig,
} from "./nodeConfigSchemas";

export interface CompileContext {
  /** Estágio alvo da validação: `"draft_only"` (padrão), `"shadow"` ou `"published"`. */
  targetStatus?: WorkflowStatus;
  /** Conexões cadastradas na organização ativa (para validar existência, status e ambiente `draft`). */
  connections?: readonly Pick<
    ConnectorConnection,
    "id" | "environment" | "status" | "account_label"
  >[];
  /** Agentes cadastrados na organização ativa (para validar existência e status). */
  agents?: readonly Pick<AgentSummary, "id" | "status">[];
  /** Provedores de IA da organização ativa (para validar disponibilidade em nós diretos). */
  aiProviders?: readonly Pick<AiProviderConfig, "id" | "status">[];
  /** Chaves de variáveis disponíveis no ambiente de execução (para checar `vars.<key>`). */
  variableKeys?: readonly string[];
}

const RESERVED_ROOT_SET: ReadonlySet<string> = new Set(RESERVED_EXPRESSION_ROOTS);

function hasQuarantinePort(node: GraphNode): boolean {
  return (
    node.subtype === "gov_quarantine" ||
    node.config["failure_mode"] === "quarantine" ||
    node.config["quarantine_port"] === true
  );
}

/**
 * Calcula os ancestrais estritos de cada nó em um grafo (via BFS reversa nas arestas válidas).
 */
function computeAncestorsMap(
  nodes: readonly GraphNode[],
  validEdges: readonly GraphEdge[],
): Map<string, Set<string>> {
  const parents = new Map<string, string[]>();
  for (const node of nodes) {
    parents.set(node.id, []);
  }
  for (const edge of validEdges) {
    parents.get(edge.target)?.push(edge.source);
  }

  const ancestors = new Map<string, Set<string>>();
  for (const node of nodes) {
    const visited = new Set<string>();
    const queue = [...(parents.get(node.id) ?? [])];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);
      for (const p of parents.get(current) ?? []) {
        if (!visited.has(p)) queue.push(p);
      }
    }
    ancestors.set(node.id, visited);
  }
  return ancestors;
}

/**
 * Detecta ciclos determinísticos usando algoritmo de Kahn (remoção iterativa de grau de entrada 0).
 * Retorna os IDs dos nós pertencentes ou dependentes de ciclos.
 */
function detectCycleNodeIds(
  nodes: readonly GraphNode[],
  validEdges: readonly GraphEdge[],
): string[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const node of nodes) {
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
  }
  for (const edge of validEdges) {
    adj.get(edge.source)?.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  for (const node of nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
    }
  }

  let visitedCount = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visitedCount += 1;
    for (const next of adj.get(current) ?? []) {
      const deg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  if (visitedCount === nodes.length) return [];
  return nodes.filter((n) => (inDegree.get(n.id) ?? 0) > 0).map((n) => n.id);
}

/**
 * Retorna o conjunto de portas condicionais válidas para um nó de origem.
 */
function getAllowedEdgeConditions(node: GraphNode): ReadonlySet<string> {
  const allowed = new Set<string>();
  const subtype = node.subtype;

  if (subtype && KNOWN_SUBTYPE_SET.has(subtype)) {
    const policy = SUBTYPE_ENGINE_POLICIES[subtype as KnownNodeSubtype];
    for (const port of policy.output_ports) {
      allowed.add(port);
    }
  } else if (node.kind === "approval") {
    allowed.add("approved");
    allowed.add("rejected");
    allowed.add("expired");
  } else if (node.kind === "decision") {
    allowed.add("true_branch");
    allowed.add("false_branch");
  }

  if (subtype === "logic_switch") {
    const parsedCases = parseStrictSwitchCasesJson(node.config["switch_cases_json"]);
    if (parsedCases.ok) {
      for (const c of parsedCases.cases) {
        allowed.add(c.match);
      }
    }
    allowed.add("default");
  }

  if (hasQuarantinePort(node)) {
    allowed.add("quarantined");
  }

  return allowed;
}

/**
 * Extrai todas as strings de configuração/mapeamento de um nó que podem conter expressões `{{...}}`.
 */
function collectNodeExpressionTemplates(node: GraphNode): string[] {
  const templates: string[] = [];

  if (node.input_mappings) {
    for (const mapping of node.input_mappings) {
      if (mapping.expression) templates.push(mapping.expression);
    }
  }

  const directKeys = [
    "switch_field",
    "variable_expression",
    "source_expression",
    "http_url",
    "ai_prompt",
    "reason_expression",
  ] as const;

  for (const key of directKeys) {
    const val = node.config[key];
    if (typeof val === "string" && val.length > 0) {
      templates.push(val);
    }
  }

  if (typeof node.config["logic_conditions_json"] === "string") {
    const conds = parseStrictLogicConditionsJson(node.config["logic_conditions_json"]);
    if (conds.ok) {
      for (const r of conds.rules) {
        if (r.field) templates.push(r.field);
        if (r.value) templates.push(r.value);
      }
    }
  }

  if (typeof node.config["mappings_json"] === "string") {
    const maps = parseStrictMappingsJson(node.config["mappings_json"]);
    if (maps.ok) {
      for (const m of maps.mappings) {
        if (m.expression) templates.push(m.expression);
      }
    }
  }

  if (typeof node.config["headers_json"] === "string" && node.config["headers_json"].trim()) {
    try {
      const parsed: unknown = JSON.parse(node.config["headers_json"]);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        for (const v of Object.values(parsed)) {
          if (typeof v === "string") templates.push(v);
        }
      }
    } catch {
      /* erro de JSON já reportado por NODE_CONFIG_INVALID */
    }
  }

  if (typeof node.config["body_json"] === "string" && node.config["body_json"].trim()) {
    templates.push(node.config["body_json"]);
  }

  if (typeof node.config["template_json"] === "string" && node.config["template_json"].trim()) {
    templates.push(node.config["template_json"]);
  }

  return templates;
}

/**
 * Compila e valida estaticamente um `WorkflowGraph` retornando todas as `ValidationIssue[]`
 * em ordem determinística.
 */
export function validateGraph(
  graph: WorkflowGraph,
  context: CompileContext = {},
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const targetStatus: WorkflowStatus = context.targetStatus ?? "draft_only";
  const isStrictTarget = targetStatus === "shadow" || targetStatus === "published";

  // 1. Grafo vazio
  if (graph.nodes.length === 0) {
    issues.push({
      severity: "error",
      code: "GRAPH_EMPTY",
      message: "O grafo não possui nenhuma etapa desenhada.",
    });
    return issues;
  }

  const nodeMap = new Map<string, GraphNode>(graph.nodes.map((n) => [n.id, n]));

  // 2. Arestas pendentes (EDGE_DANGLING)
  const validEdges: GraphEdge[] = [];
  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) {
      issues.push({
        severity: "error",
        code: "EDGE_DANGLING",
        message: `Conexão "${edge.id}" referencia etapa inexistente (${edge.source} → ${edge.target}).`,
      });
    } else {
      validEdges.push(edge);
    }
  }

  // 3. Gatilhos (exatamente 1 nó da categoria trigger)
  const triggers = graph.nodes.filter((n) => resolveEngineNodeCategory(n) === "trigger");
  if (triggers.length === 0) {
    issues.push({
      severity: "error",
      code: "GRAPH_NO_TRIGGER",
      message: "O grafo deve possuir exatamente 1 etapa da categoria gatilho (trigger).",
    });
  } else if (triggers.length > 1) {
    for (let i = 1; i < triggers.length; i += 1) {
      const extra = triggers[i]!;
      issues.push({
        severity: "error",
        code: "GRAPH_MULTIPLE_TRIGGERS",
        message: `O grafo possui ${triggers.length} gatilhos; apenas 1 etapa de gatilho é permitida ("${extra.label}").`,
        node_id: extra.id,
      });
    }
  }

  // 4. Ciclos (GRAPH_CYCLE)
  const cycleNodeIds = detectCycleNodeIds(graph.nodes, validEdges);
  if (cycleNodeIds.length > 0) {
    const firstCycleNodeId = cycleNodeIds[0]!;
    issues.push({
      severity: "error",
      code: "GRAPH_CYCLE",
      message: `Ciclo detectado no grafo envolvendo a etapa "${nodeMap.get(firstCycleNodeId)?.label ?? firstCycleNodeId}".`,
      node_id: firstCycleNodeId,
    });
  }

  // 5. Alcançabilidade a partir dos gatilhos (NODE_UNREACHABLE)
  const outgoingAdj = new Map<string, string[]>();
  for (const node of graph.nodes) outgoingAdj.set(node.id, []);
  for (const edge of validEdges) {
    outgoingAdj.get(edge.source)?.push(edge.target);
  }

  const reachable = new Set<string>();
  const bfsQueue = triggers.map((t) => t.id);
  while (bfsQueue.length > 0) {
    const curr = bfsQueue.shift()!;
    if (reachable.has(curr)) continue;
    reachable.add(curr);
    for (const next of outgoingAdj.get(curr) ?? []) {
      if (!reachable.has(next)) bfsQueue.push(next);
    }
  }

  for (const node of graph.nodes) {
    const isTrigger = resolveEngineNodeCategory(node) === "trigger";
    if (isTrigger) continue;
    const isUnreachable =
      triggers.length > 0
        ? !reachable.has(node.id)
        : !validEdges.some((ed) => ed.target === node.id);
    if (isUnreachable) {
      issues.push({
        severity: "error",
        code: "NODE_UNREACHABLE",
        message: `Etapa "${node.label}" não é alcançável a partir do gatilho.`,
        node_id: node.id,
      });
    }
  }

  // 6. Validação de condições nas arestas (EDGE_CONDITION_INVALID)
  for (const edge of validEdges) {
    const sourceNode = nodeMap.get(edge.source)!;
    const isTerminal = sourceNode.kind === "terminal" || sourceNode.subtype === "gov_terminal";
    if (isTerminal) {
      issues.push({
        severity: "error",
        code: "EDGE_CONDITION_INVALID",
        message: `Etapa terminal "${sourceNode.label}" não pode possuir arestas de saída.`,
        node_id: sourceNode.id,
      });
      continue;
    }

    if (edge.condition !== undefined && edge.condition.trim() !== "") {
      const allowedPorts = getAllowedEdgeConditions(sourceNode);
      if (!allowedPorts.has(edge.condition)) {
        const expectedList =
          allowedPorts.size > 0
            ? Array.from(allowedPorts).sort().join(", ")
            : "nenhuma condição (aresta incondicional)";
        issues.push({
          severity: "error",
          code: "EDGE_CONDITION_INVALID",
          message: `Porta "${edge.condition}" inválida na saída de "${sourceNode.label}" (esperado: ${expectedList}).`,
          node_id: sourceNode.id,
        });
      }
    }
  }

  // Pré-cálculo de ancestrais e mapas de contexto
  const ancestorsMap = computeAncestorsMap(graph.nodes, validEdges);
  const connectionMap = context.connections
    ? new Map(context.connections.map((c) => [c.id, c]))
    : null;
  const agentMap = context.agents ? new Map(context.agents.map((a) => [a.id, a])) : null;
  const providerMap = context.aiProviders
    ? new Map(context.aiProviders.map((p) => [p.id, p]))
    : null;
  const knownVarKeys = context.variableKeys ? new Set(context.variableKeys) : null;

  // 7. Validações por nó: executabilidade, config, expressões, conexões e agentes
  for (const node of graph.nodes) {
    const category = resolveEngineNodeCategory(node);

    // 7a. Subtipo executável na v1 (NODE_NOT_EXECUTABLE)
    if (!isExecutableSubtypeV1(node.subtype)) {
      const reason =
        node.subtype && KNOWN_SUBTYPE_SET.has(node.subtype)
          ? SUBTYPE_ENGINE_POLICIES[node.subtype as KnownNodeSubtype].non_executable_reason
          : "Subtipo ausente ou não reconhecido no catálogo executável v1.";
      issues.push({
        severity: isStrictTarget ? "error" : "warning",
        code: "NODE_NOT_EXECUTABLE",
        message:
          `Etapa "${node.label}" (${node.subtype ?? node.kind}) não é executável na v1. ${reason ?? ""}`.trim(),
        node_id: node.id,
      });
    }

    // 7b. Schema de config (NODE_CONFIG_INVALID)
    const configResult = validateNodeConfig(node);
    if (!configResult.ok) {
      issues.push({
        severity: "error",
        code: "NODE_CONFIG_INVALID",
        message: `Configuração inválida em "${node.label}": ${configResult.errors[0]}`,
        node_id: node.id,
      });
    }

    // 7c. Expressões `{{...}}` (EXPRESSION_INVALID e EXPRESSION_UNKNOWN_REF)
    const templates = collectNodeExpressionTemplates(node);
    const nodeAncestors = ancestorsMap.get(node.id) ?? new Set<string>();
    const reportedInvalid = new Set<string>();
    const reportedUnknownRef = new Set<string>();

    for (const tpl of templates) {
      if (!tpl.includes("{{") && !tpl.includes("}}")) continue;
      const extracted = extractExpressionPaths(tpl);
      if (!extracted.ok) {
        if (!reportedInvalid.has(extracted.message)) {
          reportedInvalid.add(extracted.message);
          issues.push({
            severity: "error",
            code: "EXPRESSION_INVALID",
            message: `Expressão inválida em "${node.label}": ${extracted.message}`,
            node_id: node.id,
          });
        }
        continue;
      }

      for (const parsedPath of extracted.paths) {
        validateExpressionPathReferences({
          node,
          parsedPath,
          nodeMap,
          nodeAncestors,
          knownVarKeys,
          reportedUnknownRef,
          issues,
        });
      }
    }

    // 7d. Conexões em ações e conexões `draft` em produção
    if (
      node.subtype === "action_connector" ||
      (category === "action" &&
        node.subtype !== "action_http" &&
        node.subtype !== "action_mcp_tool")
    ) {
      if (!node.connection_id) {
        issues.push({
          severity: "error",
          code: "CONNECTION_REQUIRED",
          message: `Etapa de ação "${node.label}" exige uma conexão corporativa vinculada.`,
          node_id: node.id,
        });
      } else if (connectionMap) {
        const conn = connectionMap.get(node.connection_id);
        if (!conn || conn.status === "disabled") {
          issues.push({
            severity: "error",
            code: "CONNECTION_REQUIRED",
            message: `Conexão vinculada à etapa "${node.label}" está ausente ou desativada.`,
            node_id: node.id,
          });
        }
      }
    }

    if (targetStatus === "published" && node.connection_id && connectionMap) {
      const conn = connectionMap.get(node.connection_id);
      if (conn && conn.environment === "draft") {
        issues.push({
          severity: "error",
          code: "CONNECTION_DRAFT_IN_PRODUCTION",
          message: `Etapa "${node.label}" utiliza a conexão "${conn.account_label}" em ambiente Rascunho (draft), proibido em fluxos publicados.`,
          node_id: node.id,
        });
      }
    }

    // 7e. Agente / provedor de IA obrigatório (AGENT_REQUIRED)
    if (category === "ai" || node.kind === "ai_agent") {
      if (node.subtype === "ai_agent_ref" && !node.agent_id) {
        issues.push({
          severity: "error",
          code: "AGENT_REQUIRED",
          message: `Etapa de agente "${node.label}" exige um agente cadastrado vinculado.`,
          node_id: node.id,
        });
      } else if (node.agent_id && agentMap) {
        const agent = agentMap.get(node.agent_id);
        if (!agent || agent.status === "archived") {
          issues.push({
            severity: "error",
            code: "AGENT_REQUIRED",
            message: `Agente vinculado à etapa "${node.label}" não foi encontrado ou está arquivado.`,
            node_id: node.id,
          });
        }
      } else if (!node.agent_id && !node.provider_id) {
        if (providerMap) {
          const hasActiveProvider = Array.from(providerMap.values()).some(
            (p) => p.status === "active",
          );
          if (!hasActiveProvider) {
            issues.push({
              severity: "error",
              code: "AGENT_REQUIRED",
              message: `Etapa de IA "${node.label}" exige um agente vinculado ou provedor de IA ativo.`,
              node_id: node.id,
            });
          }
        } else {
          issues.push({
            severity: "error",
            code: "AGENT_REQUIRED",
            message: `Etapa de IA "${node.label}" exige um agente (agent_id) ou provedor (provider_id) configurado.`,
            node_id: node.id,
          });
        }
      } else if (node.provider_id && providerMap) {
        const prov = providerMap.get(node.provider_id);
        if (!prov || prov.status === "disabled") {
          issues.push({
            severity: "error",
            code: "AGENT_REQUIRED",
            message: `Provedor de IA vinculado à etapa "${node.label}" não foi encontrado ou está desativado.`,
            node_id: node.id,
          });
        }
      }
    }
  }

  return issues;
}

function validateExpressionPathReferences(params: {
  node: GraphNode;
  parsedPath: ParsedExpressionPath;
  nodeMap: Map<string, GraphNode>;
  nodeAncestors: Set<string>;
  knownVarKeys: Set<string> | null;
  reportedUnknownRef: Set<string>;
  issues: ValidationIssue[];
}): void {
  const { node, parsedPath, nodeMap, nodeAncestors, knownVarKeys, reportedUnknownRef, issues } =
    params;

  if (parsedPath.root === "vars") {
    if (knownVarKeys && parsedPath.segments[0]?.kind === "property") {
      const varKey = parsedPath.segments[0].key;
      if (!knownVarKeys.has(varKey) && !reportedUnknownRef.has(parsedPath.raw)) {
        reportedUnknownRef.add(parsedPath.raw);
        issues.push({
          severity: "warning",
          code: "EXPRESSION_UNKNOWN_REF",
          message: `Variável "vars.${varKey}" referenciada em "${node.label}" não está declarada no ambiente.`,
          node_id: node.id,
        });
      }
    }
    return;
  }

  if (parsedPath.root === "run") {
    const firstSeg = parsedPath.segments[0];
    if (
      firstSeg &&
      firstSeg.kind === "property" &&
      firstSeg.key !== "id" &&
      firstSeg.key !== "mode" &&
      firstSeg.key !== "started_at"
    ) {
      if (!reportedUnknownRef.has(parsedPath.raw)) {
        reportedUnknownRef.add(parsedPath.raw);
        issues.push({
          severity: "error",
          code: "EXPRESSION_UNKNOWN_REF",
          message: `Propriedade desconhecida "${parsedPath.raw}" em "${node.label}" (use run.id, run.mode ou run.started_at).`,
          node_id: node.id,
        });
      }
    }
    return;
  }

  if (RESERVED_ROOT_SET.has(parsedPath.root)) {
    return;
  }

  // Raiz `item` é permitida dentro do predicado de `data_filter`
  if (node.subtype === "data_filter" && parsedPath.root === "item") {
    return;
  }

  // Referência a outro nó do grafo
  if (!nodeMap.has(parsedPath.root)) {
    if (!reportedUnknownRef.has(parsedPath.raw)) {
      reportedUnknownRef.add(parsedPath.raw);
      issues.push({
        severity: "error",
        code: "EXPRESSION_UNKNOWN_REF",
        message: `Referência "${parsedPath.raw}" em "${node.label}" aponta para etapa inexistente "${parsedPath.root}".`,
        node_id: node.id,
      });
    }
    return;
  }

  if (!nodeAncestors.has(parsedPath.root)) {
    if (!reportedUnknownRef.has(parsedPath.raw)) {
      reportedUnknownRef.add(parsedPath.raw);
      issues.push({
        severity: "error",
        code: "EXPRESSION_UNKNOWN_REF",
        message: `Referência "${parsedPath.raw}" em "${node.label}" aponta para etapa "${parsedPath.root}" que não precede este nó no grafo.`,
        node_id: node.id,
      });
    }
  }
}
