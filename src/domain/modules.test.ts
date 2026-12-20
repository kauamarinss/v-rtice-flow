import { describe, expect, it } from "vitest";
import {
  ALWAYS_ENABLED_MODULES,
  MODULE_REQUIREMENTS,
  SECURITY_SETTINGS_FIELD_MODULES,
  evaluateMethodModuleAccess,
  evaluateSecuritySettingsModuleAccess,
  isModuleEnabled,
  requiredModuleForMethod,
} from "./modules";
import type { SaveOrgSecuritySettingsRequest } from "@/types/verticeApi";

const BASE_SECURITY_REQ: SaveOrgSecuritySettingsRequest = {
  sod_enforced: false,
  mfa_policy: "admins_only",
  sso_enabled: false,
  sso_provider: "none",
  sso_domain: "",
  session_timeout_minutes: 480,
};

describe("LV-63 — Módulos contratados (src/domain/modules.ts)", () => {
  it("mantém core_governance sempre ativo independente da lista enabled_modules", () => {
    expect(ALWAYS_ENABLED_MODULES).toEqual(["core_governance"]);
    expect(isModuleEnabled([], "core_governance")).toBe(true);
    expect(isModuleEnabled(undefined, "core_governance")).toBe(true);
    expect(isModuleEnabled([], "mcp_connectors")).toBe(false);
    expect(isModuleEnabled(["mcp_connectors"], "mcp_connectors")).toBe(true);
  });

  it("mapeia corretamente os métodos MCP e Freeze Windows em MODULE_REQUIREMENTS", () => {
    expect(requiredModuleForMethod("discoverMcpServer")).toBe("mcp_connectors");
    expect(requiredModuleForMethod("createMcpConnection")).toBe("mcp_connectors");
    expect(requiredModuleForMethod("updateMcpToolPolicies")).toBe("mcp_connectors");
    expect(requiredModuleForMethod("approveMcpToolChange")).toBe("mcp_connectors");
    expect(requiredModuleForMethod("checkMcpServerChanges")).toBe("mcp_connectors");
    expect(requiredModuleForMethod("deleteMcpServer")).toBe("mcp_connectors");
    expect(requiredModuleForMethod("listFreezeWindows")).toBe("freeze_windows_sod");
    expect(requiredModuleForMethod("upsertFreezeWindow")).toBe("freeze_windows_sod");
    expect(requiredModuleForMethod("deleteFreezeWindow")).toBe("freeze_windows_sod");
    expect(requiredModuleForMethod("listWorkflows")).toBeUndefined();
    expect(Object.keys(MODULE_REQUIREMENTS)).toHaveLength(9);
  });

  it("bloqueia com 403 MODULE_DISABLED quando o módulo do método não está habilitado", () => {
    expect(evaluateMethodModuleAccess("discoverMcpServer", ["core_governance"])).toMatchObject({
      allowed: false,
      code: "MODULE_DISABLED",
      status: 403,
      module: "mcp_connectors",
    });
    expect(
      evaluateMethodModuleAccess("discoverMcpServer", ["core_governance", "mcp_connectors"]),
    ).toEqual({ allowed: true });
    expect(evaluateMethodModuleAccess("listFreezeWindows", ["core_governance"])).toMatchObject({
      allowed: false,
      code: "MODULE_DISABLED",
      status: 403,
      module: "freeze_windows_sod",
    });
  });

  it("aplica exigência por campo em saveOrgSecuritySettings para SoD e SSO", () => {
    expect(SECURITY_SETTINGS_FIELD_MODULES).toEqual({
      sod_enforced: "freeze_windows_sod",
      sso_enabled: "enterprise_security_sso",
      sso_provider: "enterprise_security_sso",
      sso_domain: "enterprise_security_sso",
    });

    // Ajustes básicos (MFA / timeout) funcionam sem módulos extras
    expect(
      evaluateSecuritySettingsModuleAccess(
        { ...BASE_SECURITY_REQ, mfa_policy: "required_all", session_timeout_minutes: 120 },
        BASE_SECURITY_REQ,
        ["core_governance"],
      ),
    ).toEqual({ allowed: true });

    // Ativar SoD sem freeze_windows_sod bloqueia
    expect(
      evaluateSecuritySettingsModuleAccess(
        { ...BASE_SECURITY_REQ, sod_enforced: true },
        BASE_SECURITY_REQ,
        ["core_governance"],
      ),
    ).toMatchObject({
      allowed: false,
      code: "MODULE_DISABLED",
      status: 403,
      module: "freeze_windows_sod",
    });

    // Ativar SSO sem enterprise_security_sso bloqueia
    expect(
      evaluateSecuritySettingsModuleAccess(
        {
          ...BASE_SECURITY_REQ,
          sso_enabled: true,
          sso_provider: "okta",
          sso_domain: "empresa.com.br",
        },
        BASE_SECURITY_REQ,
        ["core_governance", "freeze_windows_sod"],
      ),
    ).toMatchObject({
      allowed: false,
      code: "MODULE_DISABLED",
      status: 403,
      module: "enterprise_security_sso",
    });

    // Com ambos habilitados permite tudo
    expect(
      evaluateSecuritySettingsModuleAccess(
        {
          ...BASE_SECURITY_REQ,
          sod_enforced: true,
          sso_enabled: true,
          sso_provider: "okta",
          sso_domain: "empresa.com.br",
        },
        BASE_SECURITY_REQ,
        ["core_governance", "freeze_windows_sod", "enterprise_security_sso"],
      ),
    ).toEqual({ allowed: true });
  });
});
