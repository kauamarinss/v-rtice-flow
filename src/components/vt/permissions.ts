import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import { DEFAULT_ORG_ID, PLATFORM_ROLE_LABELS } from "@/lib/tenant";
import { formatCentsBRL } from "@/lib/format";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_RBAC_CEILING_CENTS,
  DEFAULT_ROLE_PERMISSIONS,
  isFreezeWindowCurrentlyActive,
} from "@/lib/team";
import type {
  CustomRoleEntity,
  Department,
  FreezeWindowEntity,
  PermissionKey,
  PlatformRole,
} from "@/types/verticeApi";
import { useOptionalSession } from "./session";

export interface ApprovalRestrictionResult {
  allowed: boolean;
  kind: "permission" | "ceiling" | null;
  reason: string | null;
}

export interface PermissionsContextValue {
  platformRole: PlatformRole;
  roleName: string;
  userEmail: string | null;
  permissions: ReadonlySet<PermissionKey>;
  approvalCeilingCents: number | null;
  isSodEnforced: boolean;
  activeFreezeWindows: FreezeWindowEntity[];
  can: (permission: PermissionKey) => boolean;
  canAny: (permissions: readonly PermissionKey[]) => boolean;
  canApproveAmountCents: (amountCents: number) => boolean;
  getApprovalRestriction: (amountCents: number) => ApprovalRestrictionResult;
  getPublishFreezeBlock: (workflowDepartment: Department) => FreezeWindowEntity | null;
  isLoading: boolean;
}

const FINANCIAL_DEPARTMENT_SLUGS = new Set([
  "financeiro_fiscal",
  "financeiro",
  "fiscal",
  "contabil",
  "tesouraria",
  "controladoria",
]);

function resolveMatchedRole(
  roles: readonly CustomRoleEntity[],
  platformRole: PlatformRole,
): CustomRoleEntity | null {
  if (platformRole === "super_admin") return null;
  return (
    roles.find((r) => r.is_system && r.base_role === platformRole) ??
    roles.find((r) => r.base_role === platformRole) ??
    null
  );
}

/**
 * Hook central de controle visual de permissões RBAC, alçadas em centavos inteiros,
 * Segregação de Funções (SoD) e Janelas de Congelamento (Freeze Windows).
 * Em testes sem SessionProvider, assume `org_admin` com alçada ilimitada para preservar
 * compatibilidade integral com os fluxos anteriores (LV-01 a LV-12).
 */
export function usePermissions(): PermissionsContextValue {
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;
  const platformRole: PlatformRole = session?.user?.platform_role ?? "org_admin";
  const userEmail = session?.user?.email ?? null;

  const rolesQuery = useQuery({
    queryKey: queryKeys.team.roles(activeOrgId),
    queryFn: () => getApiClient().listRoles(),
    placeholderData: (prev) => prev,
  });

  const securityQuery = useQuery({
    queryKey: queryKeys.settings.security(activeOrgId),
    queryFn: () => getApiClient().getOrgSecuritySettings(),
    placeholderData: (prev) => prev,
  });

  const freezeQuery = useQuery({
    queryKey: queryKeys.settings.freezeWindows(activeOrgId),
    queryFn: () => getApiClient().listFreezeWindows(),
    placeholderData: (prev) => prev,
  });

  return useMemo<PermissionsContextValue>(() => {
    const roles = rolesQuery.data ?? [];
    const matchedRole = resolveMatchedRole(roles, platformRole);

    const permissionList: readonly PermissionKey[] =
      platformRole === "super_admin"
        ? ALL_PERMISSION_KEYS
        : matchedRole
          ? matchedRole.permissions
          : DEFAULT_ROLE_PERMISSIONS[platformRole];

    const permissions = new Set<PermissionKey>(permissionList);

    const approvalCeilingCents: number | null =
      platformRole === "super_admin"
        ? null
        : matchedRole
          ? matchedRole.default_approval_ceiling_cents
          : DEFAULT_RBAC_CEILING_CENTS[platformRole];

    const roleName =
      platformRole === "super_admin"
        ? PLATFORM_ROLE_LABELS.super_admin
        : (matchedRole?.name ?? PLATFORM_ROLE_LABELS[platformRole]);

    const isSodEnforced = securityQuery.data?.sod_enforced_demo ?? false;
    const nowMs = Date.now();
    const activeFreezeWindows = (freezeQuery.data ?? []).filter((fw) =>
      isFreezeWindowCurrentlyActive(fw.starts_at, fw.ends_at, fw.active, nowMs),
    );

    const can = (permission: PermissionKey): boolean => permissions.has(permission);

    const canAny = (required: readonly PermissionKey[]): boolean =>
      required.length === 0 || required.some((perm) => permissions.has(perm));

    const canApproveAmountCents = (amountCents: number): boolean => {
      if (!permissions.has("approvals.decide")) return false;
      if (approvalCeilingCents === null) return true;
      return amountCents <= approvalCeilingCents;
    };

    const getApprovalRestriction = (amountCents: number): ApprovalRestrictionResult => {
      if (!permissions.has("approvals.decide")) {
        return {
          allowed: false,
          kind: "permission",
          reason: `O papel ativo (${roleName}) não possui a permissão "approvals.decide" para decidir lotes de aprovação.`,
        };
      }
      if (approvalCeilingCents !== null && amountCents > approvalCeilingCents) {
        return {
          allowed: false,
          kind: "ceiling",
          reason: `Alçada financeira insuficiente para o papel ${roleName}: o lote soma ${formatCentsBRL(amountCents)}, acima do teto configurado de ${formatCentsBRL(approvalCeilingCents)}.`,
        };
      }
      return { allowed: true, kind: null, reason: null };
    };

    const getPublishFreezeBlock = (workflowDepartment: Department): FreezeWindowEntity | null => {
      for (const fw of activeFreezeWindows) {
        if (fw.scope === "all_production") return fw;
        if (fw.scope === "financial_only" && FINANCIAL_DEPARTMENT_SLUGS.has(workflowDepartment)) {
          return fw;
        }
        if (
          fw.scope === "selected_departments" &&
          fw.department_ids?.includes(workflowDepartment)
        ) {
          return fw;
        }
      }
      return null;
    };

    return {
      platformRole,
      roleName,
      userEmail,
      permissions,
      approvalCeilingCents,
      isSodEnforced,
      activeFreezeWindows,
      can,
      canAny,
      canApproveAmountCents,
      getApprovalRestriction,
      getPublishFreezeBlock,
      isLoading: rolesQuery.isLoading || securityQuery.isLoading,
    };
  }, [
    rolesQuery.data,
    rolesQuery.isLoading,
    securityQuery.data,
    securityQuery.isLoading,
    freezeQuery.data,
    platformRole,
    userEmail,
  ]);
}
