import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  FINANCIAL_DEPARTMENT_SLUGS,
  evaluateApprovalDecision,
  evaluateWorkflowTransition,
  findBlockingFreezeWindow,
  resolveApprovalCeilingCents,
} from "./governance";
import {
  buildGovernanceFixture,
  serializeGovernanceFixture,
  serializeGovernanceOutcome,
  type GovernanceFixture,
} from "./governanceFixtures";

const COMMITTED_FIXTURE_PATH = path.resolve(
  process.cwd(),
  "docs",
  "contract-fixtures",
  "governance.json",
);

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

describe("LV-59 — Governança como regra de domínio (docs/contract-fixtures/governance.json)", () => {
  const generatedFixture = buildGovernanceFixture();
  const generatedRaw = serializeGovernanceFixture(generatedFixture);
  const committedRaw = normalizeNewlines(readFileSync(COMMITTED_FIXTURE_PATH, "utf8"));
  const committedFixture = JSON.parse(committedRaw) as GovernanceFixture;

  it("arquivo commitado é idêntico ao gerado por buildGovernanceFixture()", () => {
    expect(
      generatedFixture,
      "docs/contract-fixtures/governance.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committedFixture);

    expect(
      generatedRaw,
      "Serialização de governance.json difere do arquivo commitado — rode bun run contract:fixtures",
    ).toBe(committedRaw);
  });

  it("publica slugs financeiros e cumpre o mínimo de vetores (≥10 aprovação, ≥14 transição, ≥24 total) com IDs únicos", () => {
    expect(committedFixture.financial_department_slugs).toEqual([...FINANCIAL_DEPARTMENT_SLUGS]);
    expect(committedFixture.approval_cases.length).toBeGreaterThanOrEqual(10);
    expect(committedFixture.transition_cases.length).toBeGreaterThanOrEqual(14);
    expect(
      committedFixture.approval_cases.length + committedFixture.transition_cases.length,
    ).toBeGreaterThanOrEqual(24);

    const allIds = [
      ...committedFixture.ceiling_cases.map((c) => c.id),
      ...committedFixture.approval_cases.map((c) => c.id),
      ...committedFixture.transition_cases.map((c) => c.id),
    ];
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it("executa todos os ceiling_cases contra resolveApprovalCeilingCents()", () => {
    expect(committedFixture.ceiling_cases.length).toBeGreaterThanOrEqual(6);
    for (const testCase of committedFixture.ceiling_cases) {
      const actual = resolveApprovalCeilingCents(testCase.input.member, testCase.input.role);
      expect(actual, `Caso ceiling falhou: ${testCase.id}`).toBe(testCase.expected);
    }
  });

  it("executa todos os approval_cases contra evaluateApprovalDecision() e garante mensagens em pt-BR", () => {
    for (const testCase of committedFixture.approval_cases) {
      const actual = evaluateApprovalDecision(testCase.input);
      expect(
        serializeGovernanceOutcome(actual),
        `Caso de aprovação falhou: ${testCase.id}`,
      ).toEqual(testCase.expected);

      if (!actual.allowed) {
        expect(actual.message.trim().length, testCase.id).toBeGreaterThan(10);
        if (actual.rule === "approval_ceiling") {
          expect(actual.details.ceiling_cents).toBe(testCase.input.approverCeilingCents);
        }
      }
    }

    // Bordas obrigatórias presentes e verificadas
    expect(
      committedFixture.approval_cases.some((c) => c.id === "approve_equal_to_ceiling_allowed"),
    ).toBe(true);
    expect(
      committedFixture.approval_cases.some(
        (c) => c.id === "approve_unlimited_ceiling_null_allowed",
      ),
    ).toBe(true);
    expect(
      committedFixture.approval_cases.some((c) => c.id === "reject_above_ceiling_allowed"),
    ).toBe(true);
  });

  it("executa todos os transition_cases contra evaluateWorkflowTransition() e garante mensagens em pt-BR", () => {
    for (const testCase of committedFixture.transition_cases) {
      const actual = evaluateWorkflowTransition(testCase.input);
      expect(
        serializeGovernanceOutcome(actual),
        `Caso de transição falhou: ${testCase.id}`,
      ).toEqual(testCase.expected);

      if (!actual.allowed) {
        expect(actual.message.trim().length, testCase.id).toBeGreaterThan(10);
        if (actual.rule === "freeze_window") {
          expect(actual.details.freeze_window_id.length).toBeGreaterThan(0);
          expect(Number.isNaN(Date.parse(actual.details.freeze_window_ends_at))).toBe(false);
        }
      }
    }

    // Bordas obrigatórias presentes e verificadas
    expect(
      committedFixture.transition_cases.some(
        (c) => c.id === "publish_blocked_when_freeze_ends_now_inclusive",
      ),
    ).toBe(true);
    expect(
      committedFixture.transition_cases.some(
        (c) => c.id === "publish_allowed_by_selected_departments_freeze_outside_scope",
      ),
    ).toBe(true);
    expect(
      committedFixture.transition_cases.some(
        (c) => c.id === "publish_allowed_by_financial_only_freeze_outside_scope",
      ),
    ).toBe(true);
  });

  it("findBlockingFreezeWindow ignora referência de data inválida (NaN) e aceita Date e epoch ms", () => {
    const fw = committedFixture.transition_cases.find(
      (c) => c.id === "publish_blocked_by_all_production_freeze",
    )!.input.activeFreezeWindows[0]!;

    expect(findBlockingFreezeWindow([fw], "compras", "not-a-date")).toBeNull();
    expect(
      findBlockingFreezeWindow([fw], "compras", new Date("2026-12-02T12:00:00.000Z"))?.id,
    ).toBe(fw.id);
    expect(
      findBlockingFreezeWindow([fw], "compras", Date.parse("2026-12-02T12:00:00.000Z"))?.id,
    ).toBe(fw.id);
  });
});
