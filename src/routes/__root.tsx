import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, Compass, RefreshCw } from "lucide-react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { AppShell } from "../components/vt/AppShell";
import { ApiErrorState } from "../components/vt/ApiErrorState";
import { AuthGuard } from "../components/vt/AuthGuard";
import { isPublicAuthPath } from "../components/vt/nav";
import { PreferencesProvider } from "../components/vt/preferences";
import { SessionProvider } from "../components/vt/session";
import { OpaqueSurface, VtButton } from "../components/vt/surfaces";
import { Toaster } from "../components/ui/sonner";
import { isVerticeApiError } from "../lib/apiErrorHandler";

export function NotFoundComponent() {
  return (
    <div
      data-testid="not-found-page"
      className="flex min-h-screen items-center justify-center bg-vt-canvas px-4 py-10 text-vt-graphite"
    >
      <OpaqueSurface className="w-full max-w-[460px] space-y-6 p-7 text-center sm:p-9">
        <div className="flex flex-col items-center gap-4">
          <img
            src="/brand/vertice-horizontal-fundo-claro.svg"
            alt="Vértice"
            className="h-7 w-auto"
          />
          <span className="flex size-12 items-center justify-center rounded-card bg-vt-orange-mist text-vt-orange-deep">
            <Compass aria-hidden className="size-6" />
          </span>
        </div>

        <div className="space-y-2">
          <p className="vt-num font-mono text-xs font-semibold uppercase tracking-caps text-vt-orange-deep">
            Erro 404
          </p>
          <h1 className="font-brand text-2xl font-bold tracking-h2 text-vt-graphite">
            Página não encontrada
          </h1>
          <p className="text-sm leading-relaxed text-vt-muted-text">
            O endereço que você tentou acessar não existe, foi movido ou não está disponível neste
            ambiente.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <VtButton asChild variant="primary">
            <Link to="/inbox" data-testid="not-found-back-inbox">
              <ArrowLeft aria-hidden className="size-4" />
              Voltar para a Central de operações
            </Link>
          </VtButton>
        </div>
      </OpaqueSurface>
    </div>
  );
}

export function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  if (isVerticeApiError(error)) {
    return (
      <div
        data-testid="error-boundary-page"
        className="flex min-h-screen flex-col items-center justify-center gap-6 bg-vt-canvas px-4 py-10 text-vt-graphite"
      >
        <img src="/brand/vertice-horizontal-fundo-claro.svg" alt="Vértice" className="h-7 w-auto" />
        <ApiErrorState
          error={error}
          onRetry={() => {
            router.invalidate();
            reset();
          }}
          secondaryAction={
            <VtButton asChild variant="secondary">
              <a href="/inbox" data-testid="error-back-inbox">
                <ArrowLeft aria-hidden className="size-4" />
                Ir para a Central de operações
              </a>
            </VtButton>
          }
        />
      </div>
    );
  }

  return (
    <div
      data-testid="error-boundary-page"
      className="flex min-h-screen items-center justify-center bg-vt-canvas px-4 py-10 text-vt-graphite"
    >
      <OpaqueSurface className="w-full max-w-[480px] space-y-6 p-7 text-center sm:p-9">
        <div className="flex flex-col items-center gap-4">
          <img
            src="/brand/vertice-horizontal-fundo-claro.svg"
            alt="Vértice"
            className="h-7 w-auto"
          />
          <span className="flex size-12 items-center justify-center rounded-card bg-vt-danger-bg text-vt-danger">
            <AlertTriangle aria-hidden className="size-6" />
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-brand text-2xl font-bold tracking-h2 text-vt-graphite">
            Não foi possível carregar esta página
          </h1>
          <p className="text-sm leading-relaxed text-vt-muted-text">
            Ocorreu um erro inesperado ao exibir este conteúdo. Você pode tentar recarregar ou
            retornar à Central de operações.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-2.5 pt-1">
          <VtButton
            variant="primary"
            data-testid="error-retry-btn"
            onClick={() => {
              router.invalidate();
              reset();
            }}
          >
            <RefreshCw aria-hidden className="size-4" />
            Tentar novamente
          </VtButton>
          <VtButton asChild variant="secondary">
            <a href="/inbox" data-testid="error-back-inbox">
              <ArrowLeft aria-hidden className="size-4" />
              Ir para a Central de operações
            </a>
          </VtButton>
        </div>
      </OpaqueSurface>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Vértice" },
      {
        name: "description",
        content: "Vértice Flow — desenhe, simule e governe automações híbridas.",
      },
      { property: "og:title", content: "Vértice" },
      {
        property: "og:description",
        content: "Vértice Flow — desenhe, simule e governe automações híbridas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/brand/vertice-simbolo-fundo-claro.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Manrope:wght@600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublicAuth = isPublicAuthPath(pathname);

  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <SessionProvider>
          <AuthGuard>
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            {isPublicAuth ? (
              <Outlet />
            ) : (
              <AppShell>
                <Outlet />
              </AppShell>
            )}
          </AuthGuard>
          <Toaster position="bottom-right" />
        </SessionProvider>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
