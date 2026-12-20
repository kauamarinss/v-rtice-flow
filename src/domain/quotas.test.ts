import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildConnectorsCatalogFixture } from "@/services/mock/connectorsCatalog";
import { buildTemplatesCatalogFixture } from "@/services/mock/templates";
import {
  countActiveAgents,
  countActiveFlows,
  countMonthlyRunsUsed,
  evaluateActiveAgentsQuota,
  evaluateActiveFlowsQuota,
  evaluateMonthlyAiBudgetQuota,
  evaluateMonthlyRunsQuota,
  sumMonthlyAiCostCents,
} from "./quotas";
import { buildQuotasFixture, serializeQuotasFixture, type QuotasFixture } from "./quotasFixtures";

const FIXTURES_DIR = path.resolve(process.cwd(), "docs", "contract-fixtures");

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

describe("LV-63 — Cotas e Fixtures de Catálogo (quotas.json, connectors.json, templates.json)", () => {
  it("valida 100% dos vetores em docs/contract-fixtures/quotas.json contra as funções puras", () => {
    const generated = buildQuotasFixture();
    const generatedRaw = serializeQuotasFixture(generated);
    const committedRaw = normalizeNewlines(
      readFileSync(path.join(FIXTURES_DIR, "quotas.json"), "utf8"),
    );
    const committed = JSON.parse(committedRaw) as QuotasFixture;

    expect(
      generated,
      "docs/contract-fixtures/quotas.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committed);
    expect(generatedRaw).toBe(committedRaw);

    for (const testCase of committed.monthly_runs_count_cases) {
      expect(
        countMonthlyRunsUsed(testCase.runs, testCase.reference_at, testCase.timezone),
        testCase.id,
      ).toBe(testCase.expected_used);
    }

    for (const testCase of committed.active_flows_count_cases) {
      expect(countActiveFlows(testCase.workflows), testCase.id).toBe(testCase.expected_used);
    }

    for (const testCase of committed.active_agents_count_cases) {
      expect(countActiveAgents(testCase.agents), testCase.id).toBe(testCase.expected_used);
    }

    for (const testCase of committed.monthly_ai_cost_count_cases) {
      expect(
        sumMonthlyAiCostCents(testCase.entries, testCase.reference_at, testCase.timezone),
        testCase.id,
      ).toBe(testCase.expected_used_cents);
    }

    for (const testCase of committed.enforcement_cases) {
      if (testCase.kind === "monthly_runs") {
        expect(evaluateMonthlyRunsQuota(testCase.input), testCase.id).toEqual(testCase.expected);
      } else if (testCase.kind === "active_flows") {
        expect(evaluateActiveFlowsQuota(testCase.input), testCase.id).toEqual(testCase.expected);
      } else if (testCase.kind === "active_agents") {
        expect(evaluateActiveAgentsQuota(testCase.input), testCase.id).toEqual(testCase.expected);
      } else {
        expect(evaluateMonthlyAiBudgetQuota(testCase.input), testCase.id).toEqual(
          testCase.expected,
        );
      }
    }
  });

  it("garante que docs/contract-fixtures/connectors.json está sincronizado com connectorsCatalog.ts", () => {
    const generated = buildConnectorsCatalogFixture();
    const generatedRaw = `${JSON.stringify(generated, null, 2)}\n`;
    const committedRaw = normalizeNewlines(
      readFileSync(path.join(FIXTURES_DIR, "connectors.json"), "utf8"),
    );

    expect(generatedRaw).toBe(committedRaw);
    expect(generated.connectors.length).toBeGreaterThanOrEqual(20);
    for (const conn of generated.connectors) {
      expect(conn.slug).toBeTruthy();
      expect(conn.name).toBeTruthy();
      expect(conn.category).toBeTruthy();
      expect(conn.auth_type).toBeTruthy();
      expect(Array.isArray(conn.config_fields)).toBe(true);
      expect(Array.isArray(conn.capabilities)).toBe(true);
    }
  });

  it("garante que docs/contract-fixtures/templates.json está sincronizado com templates.ts e inclui grafos completos", () => {
    const generated = buildTemplatesCatalogFixture();
    const generatedRaw = `${JSON.stringify(generated, null, 2)}\n`;
    const committedRaw = normalizeNewlines(
      readFileSync(path.join(FIXTURES_DIR, "templates.json"), "utf8"),
    );

    expect(generatedRaw).toBe(committedRaw);
    const workflowTemplates = generated.templates.filter((t) => t.kind === "workflow");
    expect(workflowTemplates.length).toBeGreaterThanOrEqual(5);
    for (const tpl of workflowTemplates) {
      expect("graph" in tpl && Array.isArray(tpl.graph.nodes) && tpl.graph.nodes.length > 0).toBe(
        true,
      );
    }
  });
});
