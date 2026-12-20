/**
 * Executor em memória determinístico do motor de automações (`simulate`).
 *
 * Implementa a semântica normativa definida em `docs/30-MOTOR-DE-EXECUCAO.md`:
 * - Execução topológica de DAG com resolução de arestas ativas/inativas e marcação `skipped`;
 * - Contexto de dados (`trigger`, saídas por `node.id`, `vars`, `run`) com mascaramento de segredos;
 * - Nós determinísticos (gatilhos, lógica, dados, CSV ↔ JSON, XML NF-e → JSON) e governança;
 * - Modos `simulation`, `shadow` (`shadow_auto` + `would_execute`) e `production` (`requires_reconciliation`);
 * - Trava de orçamento de IA (`budget_cap_cents` → `BUDGET_EXCEEDED`).
 *
 * @migrate-to-backend O backend FastAPI (BE-07 / BE-09) deve replicar exatamente esta
 * semântica e passar em todos os cenários de `docs/contract-fixtures/engine-scenarios.json`.
 */

import type {
  GraphEdge,
  GraphNode,
  IsoDateTime,
  JsonValue,
  NodeOutputField,
  RunMode,
  RunStatus,
  RunStep,
  StepAuditNote,
  StepStatus,
  WorkflowGraph,
} from "@/types/verticeApi";
import { conditionValuesEqual, evaluateConditions, parseExactDecimal } from "./conditions";
import {
  resolveDefaultRetryMaxAttempts,
  resolveEngineNodeCategory,
  type EngineFailureMode,
} from "./executableSubtypes";
import {
  evaluateExpression,
  redactSecretsInJson,
  type ExpressionContext,
  type ExpressionWarning,
} from "./expressions";
import {
  parseStrictLogicConditionsJson,
  parseStrictMappingsJson,
  parseStrictSwitchCasesJson,
} from "./nodeConfigSchemas";

export interface SimulatedEvent {
  at: IsoDateTime;
  node_id: string;
  kind:
    | "would_execute"
    | "shadow_auto"
    | "budget_exceeded"
    | "warning"
    | "uncertain_external_op"
    | "quarantined";
  summary: string;
  details?: Record<string, JsonValue>;
}

export interface InjectedNodeFailure {
  error_code: string;
  error_message: string;
  /** Quando true em ação externa não idempotente em produção, produz `requires_reconciliation`. */
  uncertain?: boolean;
  /** Número de falhas transitórias antes de suceder (para testar retry idempotente). */
  transient_failures?: number;
}

export interface SimulateInput {
  runId?: string;
  workflowCode?: string;
  mode?: RunMode;
  startedAt?: IsoDateTime;
  triggerPayload?: Record<string, JsonValue>;
  triggerFiles?: Record<string, string>;
  vars?: Record<string, JsonValue>;
  secretVarKeys?: readonly string[];
  approvalDecisions?: Record<string, "approved" | "rejected" | "expired">;
  budgetCapCents?: number | null;
  aiStepCostCents?: number | Record<string, number>;
  mockOutputs?: Record<string, Record<string, JsonValue>>;
  injectedFailures?: Record<string, InjectedNodeFailure>;
}

export interface SimulateResult {
  status: RunStatus;
  steps: RunStep[];
  node_statuses: Record<string, StepStatus>;
  taken_ports: Record<string, string | null>;
  outputs: Record<string, Record<string, JsonValue>>;
  events: SimulatedEvent[];
  total_ai_cost_cents: number;
  total_duration_ms: number;
  error_code?: string;
  error_message?: string;
}

type EdgeState = "pending" | "active" | "inactive";

const DEFAULT_STARTED_AT = "2026-12-01T12:00:00.000Z";
const DEFAULT_AI_STEP_COST_CENTS = 38;

const DURATION_BY_KIND_MS: Record<GraphNode["kind"], number> = {
  source: 120,
  deterministic: 80,
  ai_agent: 640,
  decision: 30,
  approval: 90,
  action: 210,
  terminal: 40,
};

function addMs(iso: string, offsetMs: number): string {
  return new Date(Date.parse(iso) + offsetMs).toISOString();
}

function getFailureMode(node: GraphNode): EngineFailureMode {
  const raw = node.config["failure_mode"];
  if (raw === "halt_run" || raw === "quarantine" || raw === "retry_once" || raw === "escalate") {
    return raw;
  }
  return node.config["quarantine_port"] === true ? "quarantine" : "halt_run";
}

function parseSchemaExample(field: NodeOutputField): JsonValue {
  if (field.type === "number") {
    const asInt = Number.parseInt(field.example, 10);
    if (Number.isInteger(asInt) && String(asInt) === field.example.trim()) return asInt;
  }
  if (field.type === "boolean") {
    if (field.example === "true") return true;
    if (field.example === "false") return false;
  }
  if (field.type === "array" || field.type === "object") {
    try {
      return JSON.parse(field.example) as JsonValue;
    } catch {
      return field.example;
    }
  }
  return field.example;
}

function buildSimulatedOutputFromSchema(node: GraphNode): Record<string, JsonValue> {
  if (node.output_schema && node.output_schema.length > 0) {
    const out: Record<string, JsonValue> = {};
    for (const field of node.output_schema) {
      out[field.key] = parseSchemaExample(field);
    }
    return out;
  }
  if (node.kind === "ai_agent" || resolveEngineNodeCategory(node) === "ai") {
    return {
      classification: "divergencia_quantidade",
      confidence_pct: 94,
      recommendation: "Encaminhar para aprovação humana",
    };
  }
  if (node.subtype === "action_http") {
    return {
      status_code: 200,
      response_body: { accepted: true, simulated: true },
    };
  }
  return {
    remote_status: "ok",
    remote_ref: `SIM-${node.id.toUpperCase()}`,
  };
}

/** Parser CSV determinístico (RFC 4180 básico, com delimitador `,` ou `;`). */
function parseCsvToJson(csvText: string, delimiter: "," | ";"): Record<string, JsonValue>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const normalized = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);

  if (rows.length < 2) return [];
  const headers = rows[0]!;
  const out: Record<string, JsonValue>[] = [];
  for (let r = 1; r < rows.length; r += 1) {
    const values = rows[r]!;
    const obj: Record<string, JsonValue> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c];
      if (!header) continue;
      obj[header] = values[c] ?? "";
    }
    out.push(obj);
  }
  return out;
}

function serializeJsonToCsv(items: readonly JsonValue[], delimiter: "," | ";"): string {
  const objects = items.filter(
    (item): item is Record<string, JsonValue> =>
      typeof item === "object" && item !== null && !Array.isArray(item),
  );
  if (objects.length === 0) return "";
  const headers = Object.keys(objects[0]!);
  const escapeCell = (val: JsonValue): string => {
    const str = val === null ? "" : typeof val === "string" ? val : String(val);
    if (str.includes(delimiter) || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map((h) => escapeCell(h)).join(delimiter)];
  for (const obj of objects) {
    lines.push(headers.map((h) => escapeCell(obj[h] ?? null)).join(delimiter));
  }
  return lines.join("\n");
}

function extractXmlTag(xml: string, tag: string): string | null {
  const re = new RegExp(
    `<(?:[A-Za-z0-9_]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9_]+:)?${tag}>`,
  );
  const match = re.exec(xml);
  return match?.[1] !== undefined ? match[1].trim() : null;
}

function decimalStringToCentsInt(raw: string | null): number {
  if (!raw) return 0;
  const dec = parseExactDecimal(raw);
  if (!dec) return 0;
  let scaled: bigint;
  if (dec.scale === 2) {
    scaled = dec.unscaled;
  } else if (dec.scale < 2) {
    scaled = dec.unscaled * 10n ** BigInt(2 - dec.scale);
  } else {
    const divisor = 10n ** BigInt(dec.scale - 2);
    scaled = dec.unscaled / divisor;
  }
  const signed = dec.negative ? -scaled : scaled;
  return Number(signed);
}

/** Parser determinístico de XML de NF-e (modelo 55) sem dependências externas e sem float. */
function parseNfeXmlToJson(xml: string): Record<string, JsonValue> {
  const infNfeIdMatch = /<infNFe[^>]*\bId=["']NFe(\d{44})["']/.exec(xml);
  const accessKey = extractXmlTag(xml, "chNFe") ?? infNfeIdMatch?.[1] ?? "";
  const invoiceNumber = extractXmlTag(xml, "nNF") ?? "";
  const series = extractXmlTag(xml, "serie") ?? "";
  const issuedAt = extractXmlTag(xml, "dhEmi") ?? extractXmlTag(xml, "dEmi") ?? "";

  const emitBlock = extractXmlTag(xml, "emit") ?? "";
  const destBlock = extractXmlTag(xml, "dest") ?? "";
  const totalBlock = extractXmlTag(xml, "ICMSTot") ?? extractXmlTag(xml, "total") ?? xml;

  const issuerCnpj = extractXmlTag(emitBlock, "CNPJ") ?? "";
  const issuerName = extractXmlTag(emitBlock, "xNome") ?? "";
  const recipientCnpj = extractXmlTag(destBlock, "CNPJ") ?? extractXmlTag(destBlock, "CPF") ?? "";
  const recipientName = extractXmlTag(destBlock, "xNome") ?? "";
  const totalRaw = extractXmlTag(totalBlock, "vNF");
  const totalCents = decimalStringToCentsInt(totalRaw);

  const items: Record<string, JsonValue>[] = [];
  const detRe = /<det\b[^>]*>([\s\S]*?)<\/det>/g;
  let detMatch: RegExpExecArray | null = detRe.exec(xml);
  while (detMatch !== null) {
    const detBody = detMatch[1] ?? "";
    const prodBody = extractXmlTag(detBody, "prod") ?? detBody;
    items.push({
      sku: extractXmlTag(prodBody, "cProd") ?? "",
      description: extractXmlTag(prodBody, "xProd") ?? "",
      ncm: extractXmlTag(prodBody, "NCM") ?? "",
      qty_decimal: extractXmlTag(prodBody, "qCom") ?? "0",
      unit_price_cents: decimalStringToCentsInt(extractXmlTag(prodBody, "vUnCom")),
      total_cents: decimalStringToCentsInt(extractXmlTag(prodBody, "vProd")),
    });
    detMatch = detRe.exec(xml);
  }

  return {
    access_key: accessKey,
    invoice_number: invoiceNumber,
    series,
    issued_at: issuedAt,
    issuer_cnpj: issuerCnpj,
    issuer_name: issuerName,
    recipient_cnpj: recipientCnpj,
    recipient_name: recipientName,
    total_cents: totalCents,
    items,
  };
}

function waitDurationToSeconds(duration: number, unit: string): number {
  const safeDuration = Math.max(1, Math.trunc(duration));
  switch (unit) {
    case "segundos":
      return safeDuration;
    case "horas":
      return safeDuration * 3600;
    case "dias":
      return safeDuration * 86_400;
    case "minutos":
    default:
      return safeDuration * 60;
  }
}

function extractSimpleJsonPath(source: JsonValue, jsonPath: string): JsonValue {
  const trimmed = jsonPath.trim();
  if (!trimmed || trimmed === "$") return source;
  const cleaned = trimmed.startsWith("$.") ? trimmed.slice(2) : trimmed;
  const parts = cleaned.split(".").filter((p) => p.length > 0);
  let current: JsonValue = source;
  for (const part of parts) {
    if (part.endsWith("[*]")) {
      const key = part.slice(0, -3);
      if (key && typeof current === "object" && current !== null && !Array.isArray(current)) {
        current = current[key] ?? null;
      }
      if (!Array.isArray(current)) return [];
      continue;
    }
    const idxMatch = /^([A-Za-z0-9_-]+)\[(\d+)\]$/.exec(part);
    if (idxMatch) {
      const key = idxMatch[1]!;
      const idx = Number.parseInt(idxMatch[2]!, 10);
      if (typeof current === "object" && current !== null && !Array.isArray(current)) {
        const arr = current[key];
        current = Array.isArray(arr) ? (arr[idx] ?? null) : null;
      } else {
        return null;
      }
      continue;
    }
    if (typeof current === "object" && current !== null && !Array.isArray(current)) {
      current = current[part] ?? null;
    } else {
      return null;
    }
  }
  return current;
}

function interpolateJsonTemplate(
  rawJson: JsonValue,
  context: ExpressionContext,
  warnings: ExpressionWarning[],
): JsonValue {
  if (typeof rawJson === "string") {
    if (!rawJson.includes("{{")) return rawJson;
    const res = evaluateExpression(rawJson, context);
    if (!res.ok) return null;
    warnings.push(...res.warnings);
    return res.value;
  }
  if (Array.isArray(rawJson)) {
    return rawJson.map((item) => interpolateJsonTemplate(item, context, warnings));
  }
  if (typeof rawJson === "object" && rawJson !== null) {
    const out: Record<string, JsonValue> = {};
    for (const [k, v] of Object.entries(rawJson)) {
      out[k] = interpolateJsonTemplate(v, context, warnings);
    }
    return out;
  }
  return rawJson;
}

function resolveAiStepCost(
  nodeId: string,
  aiStepCostCents: number | Record<string, number> | undefined,
): number {
  if (typeof aiStepCostCents === "number") return Math.max(0, Math.trunc(aiStepCostCents));
  if (aiStepCostCents && typeof aiStepCostCents[nodeId] === "number") {
    return Math.max(0, Math.trunc(aiStepCostCents[nodeId]!));
  }
  return DEFAULT_AI_STEP_COST_CENTS;
}

/**
 * Executa um grafo em memória de forma 100% determinística.
 */
export function simulate(graph: WorkflowGraph, input: SimulateInput = {}): SimulateResult {
  const mode: RunMode = input.mode ?? "simulation";
  const startedAt: IsoDateTime = input.startedAt ?? DEFAULT_STARTED_AT;
  const runId = input.runId ?? "run_sim_001";
  const workflowCode = input.workflowCode ?? "AUTO-SIM";
  const budgetCapCents = input.budgetCapCents ?? null;

  const secretVarKeys = input.secretVarKeys ?? [];
  const runtimeVars: Record<string, JsonValue> = { ...(input.vars ?? {}) };
  const secretValues: string[] = [];
  for (const key of secretVarKeys) {
    const val = runtimeVars[key];
    if (typeof val === "string" && val.length > 0) {
      secretValues.push(val);
    }
  }

  const triggerRoot: Record<string, JsonValue> = {
    ...(input.triggerPayload ?? {}),
    ...(input.triggerFiles ? { files: input.triggerFiles } : {}),
  };

  const nodeOutputs: Record<string, Record<string, JsonValue>> = {};
  const nodeStatuses: Record<string, StepStatus> = {};
  const takenPorts: Record<string, string | null> = {};
  const events: SimulatedEvent[] = [];
  const steps: RunStep[] = [];

  if (graph.nodes.length === 0) {
    return {
      status: "failed",
      steps,
      node_statuses: nodeStatuses,
      taken_ports: takenPorts,
      outputs: nodeOutputs,
      events,
      total_ai_cost_cents: 0,
      total_duration_ms: 0,
      error_code: "GRAPH_EMPTY",
      error_message: "Grafo sem etapas para execução.",
    };
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const validEdges = graph.edges.filter((ed) => nodeMap.has(ed.source) && nodeMap.has(ed.target));

  const incomingEdges = new Map<string, GraphEdge[]>();
  const outgoingEdges = new Map<string, GraphEdge[]>();
  for (const node of graph.nodes) {
    incomingEdges.set(node.id, []);
    outgoingEdges.set(node.id, []);
  }
  for (const edge of validEdges) {
    incomingEdges.get(edge.target)?.push(edge);
    outgoingEdges.get(edge.source)?.push(edge);
  }

  const edgeState = new Map<string, EdgeState>(validEdges.map((ed) => [ed.id, "pending"]));
  const processed = new Set<string>();
  const lastUpstreamErrorByNode = new Map<string, { error_code: string; error_message: string }>();

  let cursorMs = 0;
  let totalAiCostCents = 0;
  let runStatus: RunStatus = "succeeded";
  let runErrorCode: string | undefined;
  let runErrorMessage: string | undefined;
  let halted = false;

  const buildContext = (): ExpressionContext => ({
    trigger: triggerRoot,
    nodes: nodeOutputs,
    vars: runtimeVars,
    secretVarKeys,
    run: {
      id: runId,
      mode,
      started_at: startedAt,
    },
  });

  const maxIterations = graph.nodes.length * 2 + 4;
  for (let iter = 0; iter < maxIterations && !halted; iter += 1) {
    const readyNodes: GraphNode[] = [];
    for (const node of graph.nodes) {
      if (processed.has(node.id)) continue;
      const inEdges = incomingEdges.get(node.id) ?? [];
      if (inEdges.length === 0) {
        if (resolveEngineNodeCategory(node) === "trigger") {
          readyNodes.push(node);
        }
        continue;
      }
      const allResolved = inEdges.every((ed) => edgeState.get(ed.id) !== "pending");
      if (allResolved) {
        readyNodes.push(node);
      }
    }

    if (readyNodes.length === 0) break;

    for (const node of readyNodes) {
      if (halted) break;
      processed.add(node.id);

      const inEdges = incomingEdges.get(node.id) ?? [];
      const outEdges = outgoingEdges.get(node.id) ?? [];

      // Se possui arestas de entrada e TODAS ficaram inativas → nó vira "skipped"
      if (inEdges.length > 0 && inEdges.every((ed) => edgeState.get(ed.id) === "inactive")) {
        nodeStatuses[node.id] = "skipped";
        takenPorts[node.id] = null;
        for (const ed of outEdges) {
          edgeState.set(ed.id, "inactive");
        }
        steps.push({
          node_id: node.id,
          label: node.label,
          node_kind: node.kind,
          ...(node.subtype ? { subtype: node.subtype } : {}),
          status: "skipped",
          started_at: null,
          finished_at: null,
          duration_ms: 0,
          output_summary: "Etapa ignorada (ramo não tomado).",
        });
        continue;
      }

      const stepStartedAt = addMs(startedAt, cursorMs);
      const baseDuration = DURATION_BY_KIND_MS[node.kind];
      const stepWarnings: ExpressionWarning[] = [];
      const auditNotes: StepAuditNote[] = [];
      const failureMode = getFailureMode(node);
      const hasQuarantinePort =
        node.subtype === "gov_quarantine" ||
        failureMode === "quarantine" ||
        node.config["quarantine_port"] === true;

      // Resolve input_mappings
      const resolvedInput: Record<string, JsonValue> = {
        workflow_code: workflowCode,
        node_id: node.id,
        mode,
      };
      let inputEvalError: { code: string; message: string } | null = null;
      if (node.input_mappings && node.input_mappings.length > 0) {
        const ctx = buildContext();
        for (const mapping of node.input_mappings) {
          if (!mapping.target_field.trim()) continue;
          const ev = evaluateExpression(mapping.expression, ctx, {
            required: false,
            failureMode,
          });
          if (!ev.ok) {
            inputEvalError = { code: ev.error_code, message: ev.message };
            break;
          }
          stepWarnings.push(...ev.warnings);
          resolvedInput[mapping.target_field] = ev.value;
        }
      }

      // Verifica falhas injetadas (para testes de retry, quarantine, error_handler, requires_reconciliation)
      const injected = input.injectedFailures?.[node.id];
      const category = resolveEngineNodeCategory(node);
      const maxRetries = failureMode === "retry_once" ? 1 : resolveDefaultRetryMaxAttempts(node);

      let attempt = 1;
      let stepFailed: { error_code: string; error_message: string; uncertain?: boolean } | null =
        inputEvalError
          ? { error_code: inputEvalError.code, error_message: inputEvalError.message }
          : null;

      if (!stepFailed && injected) {
        if (injected.uncertain && mode === "production" && category === "action") {
          stepFailed = {
            error_code: injected.error_code,
            error_message: injected.error_message,
            uncertain: true,
          };
        } else if (
          injected.transient_failures !== undefined &&
          injected.transient_failures <= maxRetries
        ) {
          attempt = injected.transient_failures + 1;
        } else {
          attempt = maxRetries + 1;
          stepFailed = {
            error_code: injected.error_code,
            error_message: injected.error_message,
          };
        }
      }

      // Verifica orçamento de IA antes de executar nós de IA
      if (!stepFailed && (category === "ai" || node.kind === "ai_agent")) {
        const stepCost = resolveAiStepCost(node.id, input.aiStepCostCents);
        if (budgetCapCents !== null && totalAiCostCents + stepCost > budgetCapCents) {
          stepFailed = {
            error_code: "BUDGET_EXCEEDED",
            error_message: `Orçamento máximo de IA (${budgetCapCents} centavos) excedido ao tentar executar "${node.label}".`,
          };
          events.push({
            at: stepStartedAt,
            node_id: node.id,
            kind: "budget_exceeded",
            summary: stepFailed.error_message,
            details: {
              budget_cap_cents: budgetCapCents,
              accumulated_cents: totalAiCostCents,
              step_cost_cents: stepCost,
            },
          });
        } else {
          totalAiCostCents += stepCost;
        }
      }

      if (stepFailed) {
        const stepFinishedAt = addMs(stepStartedAt, baseDuration);
        cursorMs += baseDuration + 30;

        if (stepFailed.uncertain) {
          nodeStatuses[node.id] = "requires_reconciliation";
          takenPorts[node.id] = null;
          runStatus = "requires_reconciliation";
          runErrorCode = stepFailed.error_code;
          runErrorMessage = stepFailed.error_message;
          halted = true;
          events.push({
            at: stepFinishedAt,
            node_id: node.id,
            kind: "uncertain_external_op",
            summary: `Operação externa incerta em "${node.label}" — requer reconciliação (zero retry cego).`,
          });
          steps.push({
            node_id: node.id,
            label: node.label,
            node_kind: node.kind,
            ...(node.subtype ? { subtype: node.subtype } : {}),
            status: "requires_reconciliation",
            attempt,
            error_code: stepFailed.error_code,
            error_message: stepFailed.error_message,
            started_at: stepStartedAt,
            finished_at: stepFinishedAt,
            duration_ms: baseDuration,
            output_summary: stepFailed.error_message,
            idempotency_key: `idem_${runId}_${node.id}`,
            input_payload: redactSecretsInJson(resolvedInput, secretValues) as Record<
              string,
              JsonValue
            >,
            output_payload: { effect_state: "uncertain", error_code: stepFailed.error_code },
          });
          continue;
        }

        // Tratamento de falha por quarantine / error_handler vs halt_run
        const hasErrorRoute = outEdges.some(
          (ed) =>
            ed.condition === "quarantined" ||
            ed.condition === "error" ||
            nodeMap.get(ed.target)?.subtype === "logic_error_handler",
        );

        if (
          stepFailed.error_code !== "BUDGET_EXCEEDED" &&
          (failureMode === "quarantine" || hasErrorRoute)
        ) {
          nodeStatuses[node.id] = "failed";
          const routePort = outEdges.some((ed) => ed.condition === "quarantined")
            ? "quarantined"
            : "error";
          takenPorts[node.id] = routePort;
          nodeOutputs[node.id] = {
            error_code: stepFailed.error_code,
            error_message: stepFailed.error_message,
            quarantined: true,
          };
          events.push({
            at: stepFinishedAt,
            node_id: node.id,
            kind: "quarantined",
            summary: `Falha em "${node.label}" isolada na rota "${routePort}".`,
          });
          for (const ed of outEdges) {
            const targetIsHandler = nodeMap.get(ed.target)?.subtype === "logic_error_handler";
            if (ed.condition === routePort || targetIsHandler) {
              edgeState.set(ed.id, "active");
              lastUpstreamErrorByNode.set(ed.target, {
                error_code: stepFailed.error_code,
                error_message: stepFailed.error_message,
              });
            } else {
              edgeState.set(ed.id, "inactive");
            }
          }
          steps.push({
            node_id: node.id,
            label: node.label,
            node_kind: node.kind,
            ...(node.subtype ? { subtype: node.subtype } : {}),
            status: "failed",
            attempt,
            error_code: stepFailed.error_code,
            error_message: stepFailed.error_message,
            started_at: stepStartedAt,
            finished_at: stepFinishedAt,
            duration_ms: baseDuration,
            output_summary: stepFailed.error_message,
            quarantine_port: hasQuarantinePort,
            ...(hasQuarantinePort ? { quarantined_rows_count: 1 } : {}),
            input_payload: redactSecretsInJson(resolvedInput, secretValues) as Record<
              string,
              JsonValue
            >,
            output_payload: nodeOutputs[node.id]!,
          });
          continue;
        }

        // halt_run ou BUDGET_EXCEEDED: interrompe execução
        nodeStatuses[node.id] = "failed";
        takenPorts[node.id] = null;
        runStatus = "failed";
        runErrorCode = stepFailed.error_code;
        runErrorMessage = stepFailed.error_message;
        halted = true;
        steps.push({
          node_id: node.id,
          label: node.label,
          node_kind: node.kind,
          ...(node.subtype ? { subtype: node.subtype } : {}),
          status: "failed",
          attempt,
          error_code: stepFailed.error_code,
          error_message: stepFailed.error_message,
          started_at: stepStartedAt,
          finished_at: stepFinishedAt,
          duration_ms: baseDuration,
          output_summary: stepFailed.error_message,
          input_payload: redactSecretsInJson(resolvedInput, secretValues) as Record<
            string,
            JsonValue
          >,
          output_payload: {
            error_code: stepFailed.error_code,
            error_message: stepFailed.error_message,
          },
        });
        continue;
      }

      // Execução normal do nó conforme subtipo
      const ctx = buildContext();
      let stepOutput: Record<string, JsonValue> = {};
      let takenPort: string | null = null;
      let stepStatus: StepStatus = "succeeded";
      let stepSummary = `Etapa "${node.label}" concluída.`;
      let suppressUnconditionalEdges = false;
      const stepDurationMs = baseDuration;

      const subtype = node.subtype;

      if (category === "trigger") {
        const defaults = buildSimulatedOutputFromSchema(node);
        stepOutput = {
          ...defaults,
          ...(input.triggerPayload ?? {}),
          ...(input.triggerFiles ? { files: input.triggerFiles } : {}),
        };
        Object.assign(triggerRoot, stepOutput);
        stepSummary = `Gatilho "${node.label}" iniciado (${mode}).`;
      } else if (subtype === "logic_if_else" || subtype === "logic_and_or") {
        const conds = parseStrictLogicConditionsJson(node.config["logic_conditions_json"]);
        const combinator = node.config["logic_combinator"] === "OR" ? "OR" : "AND";
        if (conds.ok) {
          const evalRes = evaluateConditions(conds.rules, combinator, ctx);
          if (evalRes.ok) {
            stepWarnings.push(...evalRes.warnings);
            takenPort = evalRes.passed ? "true_branch" : "false_branch";
            stepOutput =
              subtype === "logic_and_or"
                ? {
                    all_rules_passed: evalRes.passed,
                    passed_count: evalRes.passed_count,
                    matched_branch: takenPort,
                  }
                : {
                    condition_passed: evalRes.passed,
                    matched_branch: takenPort,
                  };
            stepSummary = `Condição avaliada (${combinator}): ${takenPort}.`;
          }
        } else {
          takenPort = "true_branch";
          stepOutput = { condition_passed: true, matched_branch: takenPort };
        }
      } else if (subtype === "logic_filter") {
        const conds = parseStrictLogicConditionsJson(node.config["logic_conditions_json"]);
        const combinator = node.config["logic_combinator"] === "OR" ? "OR" : "AND";
        let passed = true;
        if (conds.ok) {
          const evalRes = evaluateConditions(conds.rules, combinator, ctx);
          if (evalRes.ok) {
            stepWarnings.push(...evalRes.warnings);
            passed = evalRes.passed;
          }
        }
        takenPort = passed ? "passed" : "filtered_out";
        suppressUnconditionalEdges = !passed;
        stepOutput = { passed, matched_branch: takenPort };
        stepSummary = passed ? "Registro aprovado no filtro." : "Registro filtrado (descartado).";
      } else if (subtype === "logic_switch") {
        const switchFieldExpr = String(node.config["switch_field"] ?? "");
        const evalField = evaluateExpression(switchFieldExpr, ctx);
        let evaluatedVal: JsonValue = null;
        if (evalField.ok) {
          stepWarnings.push(...evalField.warnings);
          evaluatedVal = evalField.value;
        }
        const casesRes = parseStrictSwitchCasesJson(node.config["switch_cases_json"]);
        let matchedCase = "default";
        if (casesRes.ok) {
          const hit = casesRes.cases.find((c) => conditionValuesEqual(evaluatedVal, c.match));
          if (hit) {
            matchedCase = hit.match;
          } else if (
            evaluatedVal === null &&
            !outEdges.some((ed) => ed.condition === "default") &&
            casesRes.cases.length > 0
          ) {
            // Fallback determinístico em simulação sem payload explícito: prioriza ramo com IA/aprovação ou primeiro caso
            const preferredEdge =
              outEdges.find((ed) => nodeMap.get(ed.target)?.kind === "ai_agent") ??
              outEdges.find((ed) => nodeMap.get(ed.target)?.kind === "approval") ??
              outEdges[0];
            matchedCase = preferredEdge?.condition ?? casesRes.cases[0]!.match;
          }
        }
        takenPort = matchedCase;
        stepOutput = { matched_case: matchedCase, evaluated_value: evaluatedVal };
        stepSummary = `Roteador Switch direcionou para "${matchedCase}".`;
      } else if (subtype === "logic_wait") {
        const dur =
          typeof node.config["wait_duration"] === "number" ? node.config["wait_duration"] : 15;
        const unit = String(node.config["wait_unit"] ?? "minutos");
        const waitedSeconds = waitDurationToSeconds(dur, unit);
        const resumedAt = addMs(stepStartedAt, waitedSeconds * 1000);
        stepOutput = { resumed_at: resumedAt, waited_seconds: waitedSeconds };
        stepSummary = `Espera simulada de ${dur} ${unit} (${waitedSeconds}s).`;
      } else if (subtype === "logic_branch") {
        stepOutput = { branches_started: outEdges.length };
        stepSummary = `Ramificação paralela iniciou ${outEdges.length} trilha(s).`;
      } else if (subtype === "logic_error_handler") {
        const upstreamErr = lastUpstreamErrorByNode.get(node.id);
        const errorCaught = upstreamErr !== undefined;
        const fallbackAction = String(node.config["fallback_action"] ?? "quarantine_and_notify");
        takenPort = errorCaught
          ? fallbackAction === "quarantine_and_notify" &&
            outEdges.some((ed) => ed.condition === "quarantined")
            ? "quarantined"
            : "error"
          : "normal";
        stepOutput = {
          error_caught: errorCaught,
          recovery_path: takenPort,
          ...(upstreamErr
            ? {
                caught_error_code: upstreamErr.error_code,
                caught_error_message: upstreamErr.error_message,
              }
            : {}),
        };
        stepSummary = errorCaught
          ? `Erro "${upstreamErr.error_code}" interceptado; rota "${takenPort}".`
          : "Sem erro upstream; seguindo rota normal.";
      } else if (subtype === "data_variable") {
        const varName = String(node.config["variable_name"] ?? "var_local").trim();
        const varExpr = String(node.config["variable_expression"] ?? "");
        const evalVar = evaluateExpression(varExpr, ctx);
        let value: JsonValue = null;
        if (evalVar.ok) {
          stepWarnings.push(...evalVar.warnings);
          value = evalVar.value;
        }
        runtimeVars[varName] = value;
        stepOutput = { variable_name: varName, variable_value: value };
        stepSummary = `Variável "${varName}" definida.`;
      } else if (subtype === "data_map") {
        const mapped: Record<string, JsonValue> = {};
        if (typeof node.config["mappings_json"] === "string") {
          const parsedMap = parseStrictMappingsJson(node.config["mappings_json"]);
          if (parsedMap.ok) {
            for (const entry of parsedMap.mappings) {
              const ev = evaluateExpression(entry.expression, ctx);
              if (ev.ok) {
                stepWarnings.push(...ev.warnings);
                mapped[entry.target] = ev.value;
              }
            }
          }
        }
        if (node.input_mappings) {
          for (const m of node.input_mappings) {
            if (m.target_field.trim() && resolvedInput[m.target_field] !== undefined) {
              mapped[m.target_field] = resolvedInput[m.target_field]!;
            }
          }
        }
        stepOutput = { mapped_payload: mapped, ...mapped };
        stepSummary = `Mapeamento estruturado produziu ${Object.keys(mapped).length} campo(s).`;
      } else if (subtype === "data_filter") {
        const srcExpr =
          typeof node.config["source_expression"] === "string"
            ? node.config["source_expression"]
            : "";
        let sourceList: JsonValue[] = [];
        if (srcExpr) {
          const ev = evaluateExpression(srcExpr, ctx);
          if (ev.ok) {
            stepWarnings.push(...ev.warnings);
            if (Array.isArray(ev.value)) sourceList = ev.value;
          }
        } else if (Array.isArray(resolvedInput["items"])) {
          sourceList = resolvedInput["items"];
        }
        const conds =
          typeof node.config["logic_conditions_json"] === "string"
            ? parseStrictLogicConditionsJson(node.config["logic_conditions_json"])
            : null;
        const combinator = node.config["logic_combinator"] === "OR" ? "OR" : "AND";

        const validItems: JsonValue[] = [];
        const filteredOutItems: JsonValue[] = [];
        for (const item of sourceList) {
          if (!conds || !conds.ok) {
            validItems.push(item);
            continue;
          }
          const itemRecord: Record<string, JsonValue> =
            typeof item === "object" && item !== null && !Array.isArray(item)
              ? item
              : { value: item };
          const itemCtx: ExpressionContext = {
            ...ctx,
            nodes: { ...(ctx.nodes ?? {}), item: itemRecord },
          };
          const itemEval = evaluateConditions(conds.rules, combinator, itemCtx);
          if (itemEval.ok && itemEval.passed) {
            validItems.push(item);
          } else {
            filteredOutItems.push(item);
          }
        }
        stepOutput = {
          valid_items: validItems,
          filtered_out_items: filteredOutItems,
          valid_items_count: validItems.length,
          filtered_out_count: filteredOutItems.length,
        };
        stepSummary = `Filtro de lista: ${validItems.length} válido(s), ${filteredOutItems.length} descartado(s).`;
      } else if (subtype === "data_format_convert") {
        const srcFormat = String(node.config["source_format"] ?? "csv");
        const dstFormat = String(node.config["target_format"] ?? "json");
        const delimiter = node.config["delimiter"] === ";" ? ";" : ",";
        const srcExpr =
          typeof node.config["source_expression"] === "string"
            ? node.config["source_expression"]
            : "";
        let rawInput: JsonValue = null;
        if (srcExpr) {
          const ev = evaluateExpression(srcExpr, ctx);
          if (ev.ok) {
            stepWarnings.push(...ev.warnings);
            rawInput = ev.value;
          }
        } else if (resolvedInput["source"] !== undefined) {
          rawInput = resolvedInput["source"];
        }

        if (srcFormat === "csv" && dstFormat === "json") {
          const parsedRows =
            typeof rawInput === "string" ? parseCsvToJson(rawInput, delimiter) : [];
          stepOutput = {
            converted_format: "json",
            items_extracted: parsedRows.length,
            data: parsedRows,
          };
        } else if (srcFormat === "json" && dstFormat === "csv") {
          const arr = Array.isArray(rawInput) ? rawInput : [];
          const csv = serializeJsonToCsv(arr, delimiter);
          stepOutput = {
            converted_format: "csv",
            items_extracted: arr.length,
            data: csv,
          };
        } else if ((srcFormat === "xml" || srcFormat === "xml_nfe") && dstFormat === "json") {
          const parsedNfe = typeof rawInput === "string" ? parseNfeXmlToJson(rawInput) : {};
          const items = Array.isArray(parsedNfe["items"]) ? parsedNfe["items"] : [];
          stepOutput = {
            converted_format: "json",
            items_extracted: items.length,
            data: parsedNfe,
            ...parsedNfe,
          };
        }
        stepSummary = `Conversão ${srcFormat.toUpperCase()} → ${dstFormat.toUpperCase()} concluída.`;
      } else if (subtype === "data_json") {
        if (
          typeof node.config["template_json"] === "string" &&
          node.config["template_json"].trim()
        ) {
          try {
            const parsedTpl = JSON.parse(node.config["template_json"]) as JsonValue;
            const jsonResult = interpolateJsonTemplate(parsedTpl, ctx, stepWarnings);
            stepOutput = { json_result: jsonResult };
          } catch {
            stepOutput = { json_result: null };
          }
        } else {
          const srcExpr =
            typeof node.config["source_expression"] === "string"
              ? node.config["source_expression"]
              : "";
          let base: JsonValue = null;
          if (srcExpr) {
            const ev = evaluateExpression(srcExpr, ctx);
            if (ev.ok) {
              stepWarnings.push(...ev.warnings);
              base = ev.value;
            }
          }
          const jp = typeof node.config["json_path"] === "string" ? node.config["json_path"] : "$";
          const extracted = extractSimpleJsonPath(base, jp);
          stepOutput = { json_result: extracted };
        }
        stepSummary = "Manipulação JSON concluída.";
      } else if (subtype === "gov_approval" || node.kind === "approval") {
        const ceilingCents =
          typeof node.config["approval_ceiling_cents"] === "number"
            ? node.config["approval_ceiling_cents"]
            : 0;
        if (mode === "shadow") {
          takenPort = "approved";
          stepOutput = {
            decision: "approved",
            approved_total_cents: ceilingCents,
            decided_by: "shadow_auto",
            shadow_auto: true,
          };
          events.push({
            at: stepStartedAt,
            node_id: node.id,
            kind: "shadow_auto",
            summary: `Aprovação "${node.label}" registrada em modo sombra seguindo automaticamente pela porta approved (shadow_auto).`,
          });
          auditNotes.push({
            at: stepStartedAt,
            kind: "approval",
            actor: "Motor Vértice (shadow_auto)",
            summary: "Proposta registrada em modo sombra; rota approved seguida automaticamente.",
          });
          stepSummary = "Proposta registrada em modo sombra (shadow_auto → approved).";
        } else if (mode === "production" && !input.approvalDecisions?.[node.id]) {
          stepStatus = "waiting_approval";
          runStatus = "waiting_approval";
          halted = true;
          stepOutput = { decision: "pending", approved_total_cents: 0 };
          stepSummary = "Aguardando decisão humana de alçada.";
        } else {
          const decision = input.approvalDecisions?.[node.id] ?? "approved";
          takenPort = decision;
          stepOutput = {
            decision,
            approved_total_cents: decision === "approved" ? ceilingCents : 0,
            decided_by: "Simulador Local Vértice",
          };
          stepSummary = `Aprovação simulada com desfecho "${decision}".`;
        }
      } else if (subtype === "gov_quarantine") {
        const hasQuarantinedItems =
          Array.isArray(resolvedInput["quarantined_items"]) &&
          resolvedInput["quarantined_items"].length > 0;
        const quarantinedCount = hasQuarantinedItems
          ? (resolvedInput["quarantined_items"] as JsonValue[]).length
          : 0;
        const validCount = Array.isArray(resolvedInput["valid_items"])
          ? (resolvedInput["valid_items"] as JsonValue[]).length
          : 1;
        takenPort = hasQuarantinedItems ? "quarantined" : null;
        stepOutput = {
          valid_rows_forwarded: validCount,
          quarantined_rows_count: quarantinedCount,
        };
        if (hasQuarantinedItems) {
          events.push({
            at: stepStartedAt,
            node_id: node.id,
            kind: "quarantined",
            summary: `${quarantinedCount} registro(s) encaminhado(s) à porta quarantined.`,
          });
        }
        stepSummary = `Quarentena: ${validCount} válido(s), ${quarantinedCount} isolado(s).`;
      } else if (subtype === "gov_terminal" || node.kind === "terminal") {
        const outcome =
          typeof node.config["final_outcome"] === "string" && node.config["final_outcome"].trim()
            ? node.config["final_outcome"].trim()
            : "completed";
        stepOutput = { final_outcome: outcome, terminal_node_id: node.id };
        stepSummary = `Desfecho terminal "${node.label}" alcançado (${outcome}).`;
      } else if (category === "action" || node.kind === "action") {
        const isWriteAction =
          subtype === "action_http"
            ? String(node.config["http_method"] ?? "POST").toUpperCase() !== "GET"
            : node.config["writes_external"] !== false;

        stepOutput = input.mockOutputs?.[node.id]
          ? { ...input.mockOutputs[node.id]! }
          : buildSimulatedOutputFromSchema(node);

        if (mode === "simulation" || (mode === "shadow" && isWriteAction)) {
          events.push({
            at: stepStartedAt,
            node_id: node.id,
            kind: "would_execute",
            summary: `Ação "${node.label}" bloqueada em modo ${mode} (evento would_execute registrado).`,
            details: {
              subtype: subtype ?? node.kind,
              writes_external: isWriteAction,
            },
          });
          auditNotes.push({
            at: stepStartedAt,
            kind: "system",
            actor: "Motor Vértice",
            summary: `would_execute: escrita externa suprimida em modo ${mode}.`,
          });
          stepOutput["would_execute"] = true;
          stepOutput["external_write_executed"] = false;
          stepSummary = `Ação simulada (${mode}) — evento would_execute registrado sem escrita externa.`;
        } else {
          stepOutput["external_write_executed"] = isWriteAction;
          stepSummary = `Ação "${node.label}" executada.`;
        }
      } else if (category === "ai" || node.kind === "ai_agent") {
        stepOutput = input.mockOutputs?.[node.id]
          ? { ...input.mockOutputs[node.id]! }
          : buildSimulatedOutputFromSchema(node);
        stepSummary = `Etapa de IA "${node.label}" concluída (${mode}).`;
      } else {
        // Fallback determinístico para nós legados sem subtipo explícito
        stepOutput = input.mockOutputs?.[node.id]
          ? { ...input.mockOutputs[node.id]! }
          : buildSimulatedOutputFromSchema(node);
        stepSummary = `Etapa determinística "${node.label}" concluída.`;
      }

      // Garante zero vazamento de segredos em saídas e avisos
      const sanitizedOutput = redactSecretsInJson(stepOutput, secretValues) as Record<
        string,
        JsonValue
      >;
      const sanitizedInput = redactSecretsInJson(resolvedInput, secretValues) as Record<
        string,
        JsonValue
      >;

      for (const w of stepWarnings) {
        events.push({
          at: stepStartedAt,
          node_id: node.id,
          kind: "warning",
          summary: w.message,
          details: { code: w.code, path: w.path },
        });
      }

      const stepFinishedAt =
        stepStatus === "waiting_approval" ? null : addMs(stepStartedAt, stepDurationMs);
      if (stepFinishedAt !== null) {
        cursorMs += stepDurationMs + 30;
      }

      nodeOutputs[node.id] = sanitizedOutput;
      nodeStatuses[node.id] = stepStatus;
      takenPorts[node.id] = takenPort;

      // Atualiza estado das arestas de saída
      if (stepStatus === "succeeded") {
        const isTerminal = subtype === "gov_terminal" || node.kind === "terminal";
        for (const ed of outEdges) {
          if (isTerminal) {
            edgeState.set(ed.id, "inactive");
            continue;
          }
          if (!ed.condition || ed.condition.trim() === "") {
            edgeState.set(ed.id, suppressUnconditionalEdges ? "inactive" : "active");
          } else if (takenPort !== null && ed.condition === takenPort) {
            edgeState.set(ed.id, "active");
          } else {
            edgeState.set(ed.id, "inactive");
          }
        }
      }

      const stepIdemKey =
        node.kind === "approval" || node.kind === "action" || node.kind === "terminal"
          ? `idem_${runId}_${node.id}`
          : null;

      steps.push({
        node_id: node.id,
        label: node.label,
        node_kind: node.kind,
        ...(node.subtype ? { subtype: node.subtype } : {}),
        status: stepStatus,
        attempt,
        started_at: stepStartedAt,
        finished_at: stepFinishedAt,
        duration_ms: stepFinishedAt !== null ? stepDurationMs : null,
        output_summary: stepSummary,
        quarantine_port: hasQuarantinePort,
        ...(hasQuarantinePort ? { quarantined_rows_count: 0 } : {}),
        ...(stepIdemKey ? { idempotency_key: stepIdemKey } : {}),
        input_payload: sanitizedInput,
        output_payload: sanitizedOutput,
        audit_notes:
          auditNotes.length > 0
            ? auditNotes
            : [
                {
                  at: stepFinishedAt ?? stepStartedAt,
                  kind: "system",
                  actor: "Simulador Local Vértice",
                  summary: `Etapa executada em modo ${mode}.`,
                },
              ],
      });
    }
  }

  return {
    status: runStatus,
    steps,
    node_statuses: nodeStatuses,
    taken_ports: takenPorts,
    outputs: nodeOutputs,
    events,
    total_ai_cost_cents: totalAiCostCents,
    total_duration_ms: cursorMs,
    ...(runErrorCode !== undefined ? { error_code: runErrorCode } : {}),
    ...(runErrorMessage !== undefined ? { error_message: runErrorMessage } : {}),
  };
}
