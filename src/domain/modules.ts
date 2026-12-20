/**
 * @migrate-to-backend
 * Matriz canônica de exigência de módulos contratados (`EnabledPlatformModule`) por método
 * do contrato `IVerticeApiClient` e por campo sensível em `saveOrgSecuritySettings`.
 *
 * Política:
 * - `"core_governance"` está sempre ativo em todas as organizações (nunca bloqueia).
 * - `"mcp_connectors"` cobre os métodos multi-tenant de Servidores MCP (`/mcp/*`).
 * - `"freeze_windows_sod"` cobre as rotas de Janelas de Congelamento (`/governance/freeze-windows*`)
 *   e a habilitação/alteração de SoD (`sod_enforced`) em `saveOrgSecuritySettings`.
 * - `"enterprise_security_sso"` cobre a habilitação/configuração de SSO (`sso_enabled`,
 *   `sso_provider`, `sso_domain`) em `saveOrgSecuritySettings`.
 * - Qualquer violação retorna HTTP `403 MODULE_DISABLED` com `details: { module }`.
 */

import type { ApiEndpointMethod } from "@/domain/endpointAccess";
import type {
  EnabledPlatformModule,
  OrgSecuritySettings,
  SaveOrgSecuritySettingsRequest,
} from "@/types/verticeApi";

export const ALWAYS_ENABLED_MODULES: readonly EnabledPlatformModule[] = ["core_governance"];

const ALWAYS_ENABLED_SET: ReadonlySet<EnabledPlatformModule> = new Set(ALWAYS_ENABLED_MODULES);

/**
 * Mapeamento `método -> módulo exigido`, espelhado em `CONTRACT_ROUTES[method].module`
 * e exportado como `x-vertice-module` no documento OpenAPI 3.1.
 */
export const MODULE_REQUIREMENTS: {
  readonly discoverMcpServer: "mcp_connectors";
  readonly createMcpConnection: "mcp_connectors";
  readonly updateMcpToolPolicies: "mcp_connectors";
  readonly approveMcpToolChange: "mcp_connectors";
  readonly checkMcpServerChanges: "mcp_connectors";
  readonly deleteMcpServer: "mcp_connectors";
  readonly listFreezeWindows: "freeze_windows_sod";
  readonly upsertFreezeWindow: "freeze_windows_sod";
  readonly deleteFreezeWindow: "freeze_windows_sod";
} & Partial<Readonly<Record<ApiEndpointMethod, EnabledPlatformModule>>> = {
  /* ── Servidores MCP Governados (tenant) ───────────────────────────────── */
  discoverMcpServer: "mcp_connectors",
  createMcpConnection: "mcp_connectors",
  updateMcpToolPolicies: "mcp_connectors",
  approveMcpToolChange: "mcp_connectors",
  checkMcpServerChanges: "mcp_connectors",
  deleteMcpServer: "mcp_connectors",

  /* ── Janelas de Congelamento & SoD ────────────────────────────────────── */
  listFreezeWindows: "freeze_windows_sod",
  upsertFreezeWindow: "freeze_windows_sod",
  deleteFreezeWindow: "freeze_windows_sod",
};

/**
 * Mapeamento de campos governados por módulo em `saveOrgSecuritySettings`.
 * Diferentemente de métodos inteiros, `saveOrgSecuritySettings` permanece acessível para
 * ajustes básicos (`mfa_policy`, `session_timeout_minutes`), exigindo o módulo correspondente
 * apenas quando o payload ativa ou altera campos de SoD ou SSO.
 */
export const SECURITY_SETTINGS_FIELD_MODULES: Readonly<
  Record<"sod_enforced" | "sso_enabled" | "sso_provider" | "sso_domain", EnabledPlatformModule>
> = {
  sod_enforced: "freeze_windows_sod",
  sso_enabled: "enterprise_security_sso",
  sso_provider: "enterprise_security_sso",
  sso_domain: "enterprise_security_sso",
};

export type ModuleAccessDecision =
  | { allowed: true }
  | {
      allowed: false;
      code: "MODULE_DISABLED";
      status: 403;
      module: EnabledPlatformModule;
      message: string;
    };

export function isModuleEnabled(
  enabledModules: readonly EnabledPlatformModule[] | undefined,
  module: EnabledPlatformModule,
): boolean {
  if (ALWAYS_ENABLED_SET.has(module)) {
    return true;
  }
  return Array.isArray(enabledModules) && enabledModules.includes(module);
}

export function requiredModuleForMethod(
  method: ApiEndpointMethod,
): EnabledPlatformModule | undefined {
  return MODULE_REQUIREMENTS[method];
}

export function evaluateMethodModuleAccess(
  method: ApiEndpointMethod,
  enabledModules: readonly EnabledPlatformModule[] | undefined,
): ModuleAccessDecision {
  const required = requiredModuleForMethod(method);
  if (!required || isModuleEnabled(enabledModules, required)) {
    return { allowed: true };
  }
  return {
    allowed: false,
    code: "MODULE_DISABLED",
    status: 403,
    module: required,
    message: `O módulo "${required}" não está habilitado para esta organização.`,
  };
}

export function evaluateSecuritySettingsModuleAccess(
  next: SaveOrgSecuritySettingsRequest,
  current: Pick<
    OrgSecuritySettings,
    "sod_enforced" | "sso_enabled" | "sso_provider" | "sso_domain"
  > | null,
  enabledModules: readonly EnabledPlatformModule[] | undefined,
): ModuleAccessDecision {
  const prevSod = current?.sod_enforced ?? false;
  const touchesSod = next.sod_enforced || next.sod_enforced !== prevSod;
  if (touchesSod && !isModuleEnabled(enabledModules, "freeze_windows_sod")) {
    return {
      allowed: false,
      code: "MODULE_DISABLED",
      status: 403,
      module: "freeze_windows_sod",
      message:
        'O módulo "freeze_windows_sod" é obrigatório para configurar Segregação de Funções (SoD).',
    };
  }

  const prevSsoEnabled = current?.sso_enabled ?? false;
  const prevSsoProvider = current?.sso_provider ?? "none";
  const prevSsoDomain = (current?.sso_domain ?? "").trim().toLowerCase();
  const nextSsoDomain = next.sso_domain.trim().toLowerCase();

  const touchesSso =
    next.sso_enabled ||
    next.sso_provider !== "none" ||
    nextSsoDomain.length > 0 ||
    next.sso_enabled !== prevSsoEnabled ||
    next.sso_provider !== prevSsoProvider ||
    nextSsoDomain !== prevSsoDomain;

  if (touchesSso && !isModuleEnabled(enabledModules, "enterprise_security_sso")) {
    return {
      allowed: false,
      code: "MODULE_DISABLED",
      status: 403,
      module: "enterprise_security_sso",
      message: 'O módulo "enterprise_security_sso" é obrigatório para configurar autenticação SSO.',
    };
  }

  return { allowed: true };
}
