import {
  ALL_PERMISSION_KEYS,
  DEFAULT_RBAC_CEILING_CENTS,
  DEFAULT_ROLE_PERMISSIONS,
  isFreezeWindowCurrentlyActive,
} from "@/lib/team";
import { PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import type {
  CustomRoleEntity,
  FreezeWindowEntity,
  OrgSecuritySettings,
  PermissionKey,
  PlatformRole,
  SessionState,
} from "@/types/verticeApi";

export interface ResolveEffectivePermissionsInput {
  session: SessionState | null | undefined;
  roles: readonly CustomRoleEntity[];
  securitySettings?: OrgSecuritySettings | null;
  freezeWindows?: readonly FreezeWindowEntity[];
  nowMs?: number;
}

export interface EffectivePermissions {
  platformRole: PlatformRole | null;
  roleName: string | null;
  permissions: ReadonlySet<PermissionKey>;
  approvalCeilingCents: number | null;
  isSodEnforced: boolean;
  activeFreezeWindows: FreezeWindowEntity[];
}

/**
 * Calcula as permissões efetivas, alçada financeira em centavos inteiros,
 * Segregação de Funções (SoD) e Janelas de Congelamento ativas a partir
 * da sessão autenticada e da matriz RBAC da organização.
 *
 * Opera estritamente em modo **fail-closed**:
 * - Sem sessão ou sessão anônima (`authenticated === false`): retorna conjunto vazio de
 *   permissões, `platformRole: null`, `roleName: null`, `approvalCeilingCents: 0`,
 *   `isSodEnforced: true` e `activeFreezeWindows: []`.
 * - Com sessão autenticada e `securitySettings` ausente (`null` ou `undefined`, por exemplo
 *   enquanto carrega ou em caso de erro): assume `isSodEnforced: true` (fail-closed).
 * - Autenticado como `super_admin`: todas as permissões e alçada ilimitada (`null`).
 * - Autenticado em organização cliente: resolve exatamente por `role.id === session.user.role_id`;
 *   se `role_id` não for encontrado na lista, aplica apenas `DEFAULT_ROLE_PERMISSIONS[platform_role]`
 *   e `DEFAULT_RBAC_CEILING_CENTS[platform_role]` (nunca seleciona outro papel por `base_role`
 *   e nunca faz fallback para `"org_admin"`).
 *
 * @migrate-to-backend A resolução definitiva de permissões, alçadas e travas de governança
 * deve ocorrer no backend FastAPI em cada requisição autenticada.
 */
export function resolveEffectivePermissions({
  session,
  roles,
  securitySettings,
  freezeWindows,
  nowMs,
}: ResolveEffectivePermissionsInput): EffectivePermissions {
  if (!session || !session.authenticated) {
    return {
      platformRole: null,
      roleName: null,
      permissions: new Set<PermissionKey>(),
      approvalCeilingCents: 0,
      isSodEnforced: true,
      activeFreezeWindows: [],
    };
  }

  const platformRole = session.user.platform_role;
  const referenceMs = nowMs ?? Date.now();
  const activeFreezeWindows = (freezeWindows ?? []).filter((fw) =>
    isFreezeWindowCurrentlyActive(fw.starts_at, fw.ends_at, fw.active, referenceMs),
  );
  const isSodEnforced = securitySettings?.sod_enforced ?? true;

  if (platformRole === "super_admin") {
    return {
      platformRole,
      roleName: PLATFORM_ROLE_LABELS.super_admin,
      permissions: new Set<PermissionKey>(ALL_PERMISSION_KEYS),
      approvalCeilingCents: null,
      isSodEnforced,
      activeFreezeWindows,
    };
  }

  const matchedRole = roles.find((role) => role.id === session.user.role_id) ?? null;

  if (matchedRole) {
    return {
      platformRole,
      roleName: matchedRole.name,
      permissions: new Set<PermissionKey>(matchedRole.permissions),
      approvalCeilingCents: matchedRole.default_approval_ceiling_cents,
      isSodEnforced,
      activeFreezeWindows,
    };
  }

  return {
    platformRole,
    roleName: PLATFORM_ROLE_LABELS[platformRole],
    permissions: new Set<PermissionKey>(DEFAULT_ROLE_PERMISSIONS[platformRole]),
    approvalCeilingCents: DEFAULT_RBAC_CEILING_CENTS[platformRole],
    isSodEnforced,
    activeFreezeWindows,
  };
}
