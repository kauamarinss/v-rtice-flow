import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STATIC_NODE_CATALOG } from "@/components/vt/editor/nodeCatalog";
import { validateGraph } from "./compiler";
import { evaluateConditions } from "./conditions";
import { EXECUTABLE_SUBTYPES_V1, NON_EXECUTABLE_SUBTYPES_V1 } from "./executableSubtypes";
import { evaluateExpression } from "./expressions";
import {
  buildCompilerFixture,
  buildEngineScenariosFixture,
  type CompilerFixture,
  type EngineScenariosFixture,
} from "./fixtures/compilerAndScenariosFixtures";
import {
  buildConditionsFixture,
  buildExpressionsFixture,
  serializeJsonFixture,
  type ConditionsFixture,
  type ExpressionsFixture,
} from "./fixtures/expressionsAndConditionsFixtures";
import { buildNodeCatalogFixture, type NodeCatalogFixture } from "./fixtures/nodeCatalogFixture";
import { simulate } from "./simulate";

const FIXTURES_DIR = path.resolve(process.cwd(), "docs", "contract-fixtures");

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

function readCommittedFixture<T>(filename: string): { raw: string; parsed: T } {
  const fullPath = path.join(FIXTURES_DIR, filename);
  const raw = normalizeNewlines(readFileSync(fullPath, "utf8"));
  return { raw, parsed: JSON.parse(raw) as T };
}

describe("LV-62 — Contract fixtures do motor de execução (5 arquivos em docs/contract-fixtures/)", () => {
  it("expressions.json é idêntico ao gerado, tem >= 40 casos únicos e todos passam contra evaluateExpression", () => {
    const generated = buildExpressionsFixture();
    const generatedRaw = serializeJsonFixture(generated);
    const { raw: committedRaw, parsed: committed } =
      readCommittedFixture<ExpressionsFixture>("expressions.json");

    expect(
      generated,
      "docs/contract-fixtures/expressions.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(generatedRaw).toBe(committedRaw);

    expect(committed.cases.length).toBeGreaterThanOrEqual(40);
    const ids = committed.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(committed.cases.length);

    for (const tc of committed.cases) {
      const actual = evaluateExpression(tc.input.template, tc.input.context, tc.input.options);
      expect(actual, `Caso de expressão falhou: ${tc.id}`).toEqual(tc.expected);
    }
  });

  it("conditions.json é idêntico ao gerado, tem >= 30 casos únicos e todos passam contra evaluateConditions", () => {
    const generated = buildConditionsFixture();
    const generatedRaw = serializeJsonFixture(generated);
    const { raw: committedRaw, parsed: committed } =
      readCommittedFixture<ConditionsFixture>("conditions.json");

    expect(
      generated,
      "docs/contract-fixtures/conditions.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(generatedRaw).toBe(committedRaw);

    expect(committed.cases.length).toBeGreaterThanOrEqual(30);
    const ids = committed.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(committed.cases.length);

    for (const tc of committed.cases) {
      const actual = evaluateConditions(tc.input.rules, tc.input.combinator, tc.input.context);
      expect(actual, `Caso de condição falhou: ${tc.id}`).toEqual(tc.expected);
    }
  });

  it("compiler.json é idêntico ao gerado, tem >= 20 grafos cobrindo os 14 códigos e todos passam contra validateGraph", () => {
    const generated = buildCompilerFixture();
    const generatedRaw = serializeJsonFixture(generated);
    const { raw: committedRaw, parsed: committed } =
      readCommittedFixture<CompilerFixture>("compiler.json");

    expect(
      generated,
      "docs/contract-fixtures/compiler.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(generatedRaw).toBe(committedRaw);

    expect(committed.cases.length).toBeGreaterThanOrEqual(20);
    const ids = committed.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(committed.cases.length);

    const observedCodes = new Set<string>();
    for (const tc of committed.cases) {
      const issues = validateGraph(tc.input.graph, tc.input.context);
      const actual = {
        valid: !issues.some((i) => i.severity === "error"),
        issues: issues.map((i) => ({
          code: i.code,
          severity: i.severity,
          ...(i.node_id !== undefined ? { node_id: i.node_id } : {}),
        })),
      };
      expect(actual, `Caso de compilador falhou: ${tc.id}`).toEqual(tc.expected);
      for (const issue of issues) observedCodes.add(issue.code);
    }

    const allCanonicalCodes = [
      "GRAPH_EMPTY",
      "GRAPH_NO_TRIGGER",
      "GRAPH_MULTIPLE_TRIGGERS",
      "GRAPH_CYCLE",
      "NODE_UNREACHABLE",
      "EDGE_DANGLING",
      "EDGE_CONDITION_INVALID",
      "NODE_CONFIG_INVALID",
      "EXPRESSION_INVALID",
      "EXPRESSION_UNKNOWN_REF",
      "NODE_NOT_EXECUTABLE",
      "CONNECTION_REQUIRED",
      "CONNECTION_DRAFT_IN_PRODUCTION",
      "AGENT_REQUIRED",
    ];
    for (const code of allCanonicalCodes) {
      expect(observedCodes.has(code), `Código ${code} ausente em compiler.json`).toBe(true);
    }
  });

  it("engine-scenarios.json é idêntico ao gerado, tem >= 12 cenários e todos passam contra simulate", () => {
    const generated = buildEngineScenariosFixture();
    const generatedRaw = serializeJsonFixture(generated);
    const { raw: committedRaw, parsed: committed } =
      readCommittedFixture<EngineScenariosFixture>("engine-scenarios.json");

    expect(
      generated,
      "docs/contract-fixtures/engine-scenarios.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(generatedRaw).toBe(committedRaw);

    expect(committed.cases.length).toBeGreaterThanOrEqual(12);
    const ids = committed.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(committed.cases.length);

    for (const tc of committed.cases) {
      const result = simulate(tc.input.graph, tc.input.simulation);
      const actual = {
        status: result.status,
        node_statuses: result.node_statuses,
        taken_ports: result.taken_ports,
        outputs: result.outputs,
        event_kinds: result.events.map((ev) => ev.kind),
        total_ai_cost_cents: result.total_ai_cost_cents,
        ...(result.error_code !== undefined ? { error_code: result.error_code } : {}),
      };
      expect(actual, `Cenário do motor falhou: ${tc.id}`).toEqual(tc.expected);
    }
  });

  it("node-catalog.json é idêntico ao gerado e cobre 100% dos subtipos do catálogo visual", () => {
    const generated = buildNodeCatalogFixture();
    const generatedRaw = serializeJsonFixture(generated);
    const { raw: committedRaw, parsed: committed } =
      readCommittedFixture<NodeCatalogFixture>("node-catalog.json");

    expect(
      generated,
      "docs/contract-fixtures/node-catalog.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(generatedRaw).toBe(committedRaw);

    expect(committed.total_subtypes).toBe(STATIC_NODE_CATALOG.length + 1);
    expect(committed.executable_v1_count).toBe(EXECUTABLE_SUBTYPES_V1.length);
    expect(committed.non_executable_v1_count).toBe(NON_EXECUTABLE_SUBTYPES_V1.length);
    expect(committed.executable_v1_count + committed.non_executable_v1_count).toBe(
      committed.total_subtypes,
    );

    const catalogSubtypes = new Set(committed.nodes.map((n) => n.subtype));
    for (const staticTpl of STATIC_NODE_CATALOG) {
      expect(catalogSubtypes.has(staticTpl.subtype as never), staticTpl.subtype).toBe(true);
    }
    expect(catalogSubtypes.has("ai_agent_ref")).toBe(true);

    for (const entry of committed.nodes) {
      expect(entry.config_json_schema).toHaveProperty("type", "object");
      expect(entry.default_output_schema.length).toBeGreaterThan(0);
    }
  });
});
