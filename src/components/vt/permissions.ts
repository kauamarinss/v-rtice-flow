import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  evaluateApprovalDecision,
  findBlockingFreezeWindow,
  resolveApprovalCeilingCents,
  type GovernanceBlockRule,
} from "@/domain/governance";
import { resolveEffectivePermissions } from "@/domain/permissions";
import { formatCentsBRL } from "@/lib/format";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  ApiErrorDetails,
  Department,
  FreezeWindowEntity,
  PermissionKey,
  PlatformRole,
} from "@/types/verticeApi";
import { useActiveOrgId, useOptionalSession } from "./session";

export interface ApprovalRestrictionOptions {
  decision?: "approved" | "rejected";
  requestedByUserId?: string | null;
}

export interface ApprovalRestrictionResult {
  allowed: boolean;
  kind: "permission" | "ceiling" | "sod" | null;
  rule: GovernanceBlockRule | null;
  reason: string | null;
  details: ApiErrorDetails | null;
}

export interface PermissionsContextValue {
  platformRole: PlatformRole | null;
  roleName: string | null;
  userId: string | null;
  userEmail: string | null;
  permissions: ReadonlySet<PermissionKey>;
  approvalCeilingCents: number | null;
  isSodEnforced: boolean;
  activeFreezeWindows: FreezeWindowEntity[];
  can: (permission: PermissionKey) => boolean;
  canAny: (permissions: readonly PermissionKey[]) => boolean;
  canApproveAmountCents: (amountCents: number) => boolean;
  getApprovalRestriction: (
    amountCents: number,
    options?: ApprovalRestrictionOptions,
  ) => ApprovalRestrictionResult;
  getPublishFreezeBlock: (workflowDepartment: Department) => FreezeWindowEntity | null;
  isLoading: boolean;
}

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
  const activeOrgId = useActiveOrgId();
  const userId = isAuthenticated ? session.user.id : null;
  const userEmail = isAuthenticated ? session.user.email : null;

  const rolesQuery = useQuery({
    queryKey: queryKeys.team.roles(activeOrgId),
    queryFn: () => getApiClient().listRoles(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const securityQuery = useQuery({
    queryKey: queryKeys.settings.security(activeOrgId),
    queryFn: () => getApiClient().getOrgSecuritySettings(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const freezeQuery = useQuery({
    queryKey: queryKeys.settings.freezeWindows(activeOrgId),
    queryFn: () => getApiClient().listFreezeWindows(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  return useMemo<PermissionsContextValue>(() => {
    const roles = rolesQuery.data ?? [];
    const resolved = resolveEffectivePermissions({
      session,
      roles,
      securitySettings: securityQuery.data ?? null,
      freezeWindows: freezeQuery.data ?? [],
    });

    const { platformRole, roleName, permissions, isSodEnforced, activeFreezeWindows } = resolved;

    const matchedRole =
      isAuthenticated && session
        ? (roles.find((role) => role.id === session.user.role_id) ?? null)
        : null;
    const approvalCeilingCents =
      isAuthenticated && session
        ? resolveApprovalCeilingCents(
            {
              platform_role: session.user.platform_role,
              approval_ceiling_cents: session.user.approval_ceiling_cents,
            },
            matchedRole,
          )
        : 0;

    const displayRoleName = roleName ?? "Sessão não autenticada";

    const can = (permission: PermissionKey): boolean => permissions.has(permission);

    const canAny = (required: readonly PermissionKey[]): boolean => {
      if (!isAuthenticated) return false;
      return required.length === 0 || required.some((perm) => permissions.has(perm));
    };

    const getApprovalRestriction = (
      amountCents: number,
      options?: ApprovalRestrictionOptions,
    ): ApprovalRestrictionResult => {
      if (!permissions.has("approvals.decide")) {
        return {
          allowed: false,
          kind: "permission",
          rule: null,
          reason: `O papel ativo (${displayRoleName}) não possui a permissão "approvals.decide" para decidir lotes de aprovação.`,
          details: null,
        };
      }

      const evaluation = evaluateApprovalDecision({
        decision: options?.decision ?? "approved",
        approvedTotalCents: amountCents,
        approverUserId: userId ?? "",
        approverCeilingCents: approvalCeilingCents,
        requestedByUserId: options?.requestedByUserId ?? null,
        sodEnforced: isSodEnforced,
      });

      if (!evaluation.allowed) {
        if (evaluation.rule === "approval_ceiling") {
          const ceilingCents = evaluation.details.ceiling_cents;
          return {
            allowed: false,
            kind: "ceiling",
            rule: evaluation.rule,
            reason: `Alçada financeira insuficiente para o papel ${displayRoleName}: o lote soma ${formatCentsBRL(amountCents)}, acima do teto configurado de ${formatCentsBRL(ceilingCents)}.`,
            details: evaluation.details,
          };
        }
        return {
          allowed: false,
          kind: "sod",
          rule: evaluation.rule,
          reason: evaluation.message,
          details: evaluation.details,
        };
      }

      return { allowed: true, kind: null, rule: null, reason: null, details: null };
    };

    const canApproveAmountCents = (amountCents: number): boolean =>
      getApprovalRestriction(amountCents).allowed;

    const getPublishFreezeBlock = (workflowDepartment: Department): FreezeWindowEntity | null =>
      findBlockingFreezeWindow(activeFreezeWindows, workflowDepartment);

    return {
      platformRole,
      roleName,
      userId,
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
    userId,
    userEmail,
  ]);
}
