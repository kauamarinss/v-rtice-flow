import { createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FlaskConical, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useActiveOrgId } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { ConnectorConnection } from "@/types/verticeApi";

export interface IntegrationsOAuthCallbackSearch {
  code?: string;
  state?: string;
  error?: string;
  error_description?: string;
}

export const Route = createFileRoute("/integrations/oauth/callback")({
  validateSearch: (search: Record<string, unknown>): IntegrationsOAuthCallbackSearch => ({
    ...(typeof search["code"] === "string" ? { code: search["code"] } : {}),
    ...(typeof search["state"] === "string" ? { state: search["state"] } : {}),
    ...(typeof search["error"] === "string" ? { error: search["error"] } : {}),
    ...(typeof search["error_description"] === "string"
      ? { error_description: search["error_description"] }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: "Concluindo autorização OAuth — Vértice" },
      {
        name: "description",
        content: "Processamento seguro do retorno OAuth 2.0 para ativação de conexão corporativa.",
      },
      { property: "og:title", content: "Concluindo autorização OAuth — Vértice" },
      {
        property: "og:description",
        content: "Processamento seguro do retorno OAuth 2.0 para ativação de conexão corporativa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IntegrationsOAuthCallbackRoute,
});

function IntegrationsOAuthCallbackRoute() {
  return <IntegrationsOAuthCallbackPage />;
}

function formatProviderOAuthError(errorCode: string, errorDescription: string): string {
  const cleanCode = errorCode.trim();
  const cleanDesc = errorDescription.trim();
  if (cleanCode === "access_denied") {
    return cleanDesc
      ? `Autorização negada pelo provedor (access_denied): ${cleanDesc}`
      : "Autorização negada pelo provedor (access_denied). Nenhuma conexão foi ativada.";
  }
  return cleanDesc
    ? `O provedor retornou erro OAuth (${cleanCode}): ${cleanDesc}`
    : `O provedor retornou erro durante a autorização OAuth (${cleanCode}).`;
}

export function IntegrationsOAuthCallbackPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const activeOrgId = useActiveOrgId();

  const { code, state, providerError, providerErrorDescription } = useRouterState({
    select: (s) => {
      const raw = s.location.search as Record<string, unknown>;
      const fallbackParams =
        typeof s.location.searchStr === "string" ? new URLSearchParams(s.location.searchStr) : null;
      const readParam = (key: string): string => {
        const direct = raw[key];
        if (typeof direct === "string") return direct;
        return fallbackParams?.get(key) ?? "";
      };
      return {
        code: readParam("code").trim(),
        state: readParam("state").trim(),
        providerError: readParam("error").trim(),
        providerErrorDescription: readParam("error_description").trim(),
      };
    },
  });

  const [apiError, setApiError] = useState<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: Promise<ConnectorConnection> } | null>(null);

  const staticError = providerError
    ? formatProviderOAuthError(providerError, providerErrorDescription)
    : !code || !state
      ? "Parâmetros OAuth incompletos: código de autorização (code) ou estado (state) ausente."
      : null;

  useEffect(() => {
    if (staticError) return;

    let active = true;
    const requestKey = `${code}::${state}`;
    setApiError(null);

    const promise =
      inFlightRef.current && inFlightRef.current.key === requestKey
        ? inFlightRef.current.promise
        : getApiClient().completeConnectionOAuth({ code, state });
    inFlightRef.current = { key: requestKey, promise };

    promise
      .then(async (connection) => {
        if (!active) return;
        const targetOrgId = activeOrgId ?? connection.organization_id;
        await qc.invalidateQueries({ queryKey: queryKeys.integrations.all(targetOrgId) });
        toast.success(`Conta "${connection.account_label}" autorizada e ativa.`);
        void navigate({
          to: "/integrations/$slug",
          params: { slug: connection.connector_slug },
          replace: true,
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Não foi possível concluir a autorização OAuth.";
        setApiError(message);
      });

    return () => {
      active = false;
    };
  }, [activeOrgId, code, navigate, qc, state, staticError]);

  const errorMessage = staticError ?? apiError;

  return (
    <div
      data-testid="oauth-callback-page"
      className="mx-auto flex min-h-[60vh] w-full max-w-[560px] items-center justify-center px-4 py-10"
    >
      <OpaqueSurface className="w-full space-y-5 p-7 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
            Autorização OAuth 2.0
          </span>
          {isMockMode && (
            <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-warning">
              <FlaskConical aria-hidden className="size-3" />
              Modo Protótipo (Mocks Locais)
            </span>
          )}
        </div>

        {errorMessage ? (
          <div data-testid="oauth-callback-error" role="alert" className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-card bg-vt-danger-bg text-vt-danger">
                <ShieldAlert aria-hidden className="size-5" />
              </span>
              <div className="space-y-1.5">
                <h1 className="font-brand text-xl font-bold tracking-h2 text-vt-graphite">
                  Não foi possível concluir a autorização OAuth
                </h1>
                <p className="text-sm leading-relaxed text-vt-muted-text">{errorMessage}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-vt-border-subtle pt-4">
              <VtButton asChild variant="primary">
                <Link to="/integrations" data-testid="oauth-callback-back-integrations">
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar para integrações
                </Link>
              </VtButton>
            </div>
          </div>
        ) : (
          <div
            data-testid="oauth-callback-loading"
            role="status"
            aria-busy="true"
            className="space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-card bg-vt-info-bg text-vt-info">
                <Loader2 aria-hidden className="size-5 animate-spin" />
              </span>
              <div className="space-y-1.5">
                <h1 className="font-brand text-xl font-bold tracking-h2 text-vt-graphite">
                  Validando retorno do provedor…
                </h1>
                <p className="text-sm leading-relaxed text-vt-muted-text">
                  Confirmando o parâmetro <code className="font-mono text-xs">state</code> e
                  ativando a conexão cadastrada. Você será redirecionado automaticamente.
                </p>
              </div>
            </div>
          </div>
        )}
      </OpaqueSurface>
    </div>
  );
}
