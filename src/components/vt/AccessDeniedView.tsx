import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, FlaskConical, Lock } from "lucide-react";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { usePermissions } from "@/components/vt/permissions";
import { isMockMode } from "@/services/apiClient";
import type { PermissionKey } from "@/types/verticeApi";

export interface AccessDeniedViewProps {
  areaLabel: string;
  requiredPermissions: readonly PermissionKey[];
  description?: string;
}

export function AccessDeniedView({
  areaLabel,
  requiredPermissions,
  description,
}: AccessDeniedViewProps) {
  const navigate = useNavigate();
  const perms = usePermissions();

  return (
    <div data-testid="access-denied-view" className="mx-auto max-w-[680px] py-8">
      <OpaqueSurface className="space-y-5 p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-card bg-vt-warning-bg text-vt-warning">
            <Lock aria-hidden className="size-6" />
          </span>
          <div className="space-y-1.5">
            <h1 className="font-brand text-2xl font-bold tracking-h2 text-vt-graphite">
              Permissão insuficiente para esta área
            </h1>
            <p className="text-sm leading-relaxed text-vt-muted-text">
              {description ??
                `A seção "${areaLabel}" exige permissão específica na matriz RBAC da organização. Seu perfil ativo no momento é `}
              {!description && (
                <>
                  <strong className="font-semibold text-vt-graphite">
                    {perms.roleName ?? "Sessão não autenticada"}
                  </strong>
                  .
                </>
              )}
            </p>
          </div>
        </div>

        <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-4 py-3 text-xs text-vt-muted-text">
          <p className="font-semibold text-vt-graphite">
            {requiredPermissions.length > 1
              ? "Permissões aceitas (ao menos uma):"
              : "Permissão exigida:"}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {requiredPermissions.map((perm) => (
              <code
                key={perm}
                className="rounded-md border border-vt-border bg-vt-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-vt-graphite"
              >
                {perm}
              </code>
            ))}
          </div>
          <p className="mt-2 leading-relaxed">
            Solicite ao Admin da Empresa a revisão da matriz RBAC em Equipe e permissões caso você
            precise acessar esta seção.
          </p>
        </div>

        {isMockMode && (
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-graphite"
          >
            <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
            <p className="leading-relaxed">
              <strong className="font-semibold">Modo Protótipo (Mocks Locais):</strong> este
              bloqueio reflete a matriz RBAC configurada localmente; em produção a autorização é
              validada no backend FastAPI.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <VtButton
            variant="primary"
            data-testid="access-denied-back-inbox"
            onClick={() => void navigate({ to: "/inbox" })}
          >
            <ArrowLeft aria-hidden className="size-4" />
            Voltar à Central de operações
          </VtButton>
        </div>
      </OpaqueSurface>
    </div>
  );
}
