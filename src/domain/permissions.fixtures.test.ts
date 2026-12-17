import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_RBAC_CEILING_CENTS,
  DEFAULT_ROLE_PERMISSIONS,
} from "@/lib/team";
import { PLATFORM_ROLE_ORDER } from "@/lib/tenant";
import { resolveEffectivePermissions } from "./permissions";
import {
  buildPermissionsFixture,
  serializeEffectivePermissions,
  serializePermissionsFixture,
  type PermissionsFixture,
} from "./permissionsFixtures";

const COMMITTED_FIXTURE_PATH = path.resolve(
  process.cwd(),
  "docs",
  "contract-fixtures",
  "permissions.json",
);

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

describe("LV-57 — Contract fixtures de permissões (docs/contract-fixtures/permissions.json)", () => {
  const generatedFixture = buildPermissionsFixture();
  const generatedRaw = serializePermissionsFixture(generatedFixture);
  const committedRaw = normalizeNewlines(readFileSync(COMMITTED_FIXTURE_PATH, "utf8"));
  const committedFixture = JSON.parse(committedRaw) as PermissionsFixture;

  it("arquivo commitado é idêntico ao gerado por buildPermissionsFixture()", () => {
    expect(
      generatedFixture,
      "docs/contract-fixtures/permissions.json desatualizado — rode bun run contract:fixtures",
    ).toEqual(committedFixture);

    expect(
      generatedRaw,
      "Serialização de permissions.json difere do arquivo commitado — rode bun run contract:fixtures",
    ).toBe(committedRaw);
  });

  it("publica permission_keys, platform_roles, default_role_permissions e default_ceiling_cents canônicos", () => {
    expect(committedFixture.permission_keys).toEqual([...ALL_PERMISSION_KEYS]);
    expect(committedFixture.platform_roles).toEqual([...PLATFORM_ROLE_ORDER]);
    expect(committedFixture.default_role_permissions).toEqual({
      super_admin: [...DEFAULT_ROLE_PERMISSIONS.super_admin],
      org_admin: [...DEFAULT_ROLE_PERMISSIONS.org_admin],
      manager: [...DEFAULT_ROLE_PERMISSIONS.manager],
      operator: [...DEFAULT_ROLE_PERMISSIONS.operator],
    });
    expect(committedFixture.default_ceiling_cents).toEqual(DEFAULT_RBAC_CEILING_CENTS);
  });

  it("contém ao menos 12 resolve_cases únicos e todos passam contra resolveEffectivePermissions", () => {
    expect(committedFixture.resolve_cases.length).toBeGreaterThanOrEqual(12);

    const caseIds = committedFixture.resolve_cases.map((item) => item.id);
    expect(new Set(caseIds).size).toBe(committedFixture.resolve_cases.length);

    for (const testCase of committedFixture.resolve_cases) {
      const actual = serializeEffectivePermissions(
        resolveEffectivePermissions({
          session: testCase.input.session,
          roles: testCase.input.roles,
          securitySettings: testCase.input.securitySettings,
          freezeWindows: testCase.input.freezeWindows,
          nowMs: testCase.input.nowMs,
        }),
      );

      expect(actual, `Caso de fixture falhou: ${testCase.id}`).toEqual(testCase.expected);
    }

    // LV-58: casos de runs.execute e SoD fail-closed presentes na fixture
    const opCase = committedFixture.resolve_cases.find(
      (item) => item.id === "operator_system_role_matched",
    );
    expect(opCase?.expected.permissions).toContain("runs.execute");

    const readonlyCase = committedFixture.resolve_cases.find(
      (item) => item.id === "readonly_custom_role_without_runs_execute",
    );
    expect(readonlyCase?.expected.permissions).not.toContain("runs.execute");

    const nullSettingsCases = committedFixture.resolve_cases.filter(
      (item) => item.input.session?.authenticated && item.input.securitySettings === null,
    );
    expect(nullSettingsCases.length).toBeGreaterThanOrEqual(2);
    for (const testCase of nullSettingsCases) {
      expect(testCase.expected.isSodEnforced, testCase.id).toBe(true);
    }
  });
});
