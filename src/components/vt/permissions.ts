import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { resolveEffectivePermissions } from "@/domain/permissions";
import { formatCentsBRL } from "@/lib/format";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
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
  platformRole: PlatformRole | null;
  roleName: string | null;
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

/**
 * Hook de permissões efetivas RBAC, alçadas em centavos inteiros,
 * Segregação de Funções (SoD) e Janelas de Congelamento (Freeze Windows).
 *
 * Opera em modo **fail-closed** delegando o cálculo puro para `resolveEffectivePermissions`:
 * sem sessão autenticada, retorna conjunto vazio de permissões e `platformRole: null`.
 */
export function usePermissions(): PermissionsContextValue {
  const sessionCtx = useOptionalSession();
  const session = sessionCtx?.session ?? null;
  const isAuthenticated = session?.authenticated === true;
  const activeOrgId = isAuthenticated ? session.active_organization.id : DEFAULT_ORG_ID;
  const userEmail = isAuthenticated ? session.user.email : null;

  const rolesQuery = useQuery({
    queryKey: queryKeys.team.roles(activeOrgId),
    queryFn: () => getApiClient().listRoles(),
    enabled: isAuthenticated,
    placeholderData: (prev) => prev,
  });

  const securityQuery = useQuery({
    queryKey: queryKeys.settings.security(activeOrgId),
    queryFn: () => getApiClient().getOrgSecuritySettings(),
    enabled: isAuthenticated,
    placeholderData: (prev) => prev,
  });

  const freezeQuery = useQuery({
    queryKey: queryKeys.settings.freezeWindows(activeOrgId),
    queryFn: () => getApiClient().listFreezeWindows(),
    enabled: isAuthenticated,
    placeholderData: (prev) => prev,
  });

  return useMemo<PermissionsContextValue>(() => {
    const resolved = resolveEffectivePermissions({
      session,
      roles: rolesQuery.data ?? [],
      securitySettings: securityQuery.data ?? null,
      freezeWindows: freezeQuery.data ?? [],
    });

    const {
      platformRole,
      roleName,
      permissions,
      approvalCeilingCents,
      isSodEnforced,
      activeFreezeWindows,
    } = resolved;

    const displayRoleName = roleName ?? "Sessão não autenticada";

    const can = (permission: PermissionKey): boolean => permissions.has(permission);

    const canAny = (required: readonly PermissionKey[]): boolean => {
      if (!isAuthenticated) return false;
      return required.length === 0 || required.some((perm) => permissions.has(perm));
    };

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
          reason: `O papel ativo (${displayRoleName}) não possui a permissão "approvals.decide" para decidir lotes de aprovação.`,
        };
      }
      if (approvalCeilingCents !== null && amountCents > approvalCeilingCents) {
        return {
          allowed: false,
          kind: "ceiling",
          reason: `Alçada financeira insuficiente para o papel ${displayRoleName}: o lote soma ${formatCentsBRL(amountCents)}, acima do teto configurado de ${formatCentsBRL(approvalCeilingCents)}.`,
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
      isLoading: Boolean(
        sessionCtx?.isLoading ||
        (isAuthenticated && (rolesQuery.isLoading || securityQuery.isLoading)),
      ),
    };
  }, [
    session,
    isAuthenticated,
    sessionCtx?.isLoading,
    rolesQuery.data,
    rolesQuery.isLoading,
    securityQuery.data,
    securityQuery.isLoading,
    freezeQuery.data,
    userEmail,
  ]);
}
