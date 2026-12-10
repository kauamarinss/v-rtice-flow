import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidHttpsOAuthUrl } from "@/lib/integrations";
import { IntegrationDetailPage } from "@/routes/integrations.$slug";
import { IntegrationsPage } from "@/routes/integrations.index";
import { IntegrationsOAuthCallbackPage } from "@/routes/integrations.oauth.callback";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";
import { renderWithSession } from "@/test/renderWithSession";

function renderOAuthRouter(initialPath: string) {
  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const integrationsIndexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations",
    component: IntegrationsPage,
  });

  const integrationDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/$slug",
    component: () => {
      const { slug } = integrationDetailRoute.useParams();
      return <IntegrationDetailPage slug={slug} />;
    },
  });

  const oauthCallbackRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/integrations/oauth/callback",
    component: IntegrationsOAuthCallbackPage,
  });

  const routeTree = rootRoute.addChildren([
    integrationsIndexRoute,
    integrationDetailRoute,
    oauthCallbackRoute,
  ]);

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...renderWithSession(<RouterProvider router={router} />),
  };
}

describe("Etapa 5 / PROMPT-LV-31 — Callback OAuth Real (/integrations/oauth/callback) (A06)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("initiates OAuth, completes via /integrations/oauth/callback, activates existing connection without calling reauthorizeConnection", async () => {
    const api = getApiClient();
    const reauthorizeSpy = vi.spyOn(api, "reauthorizeConnection");
    const completeSpy = vi.spyOn(api, "completeConnectionOAuth");

    const beforeConnections = await api.listConnections("google-sheets");
    const { router } = renderOAuthRouter("/integrations/google-sheets");

    expect(await screen.findByTestId("integration-detail-header")).toHaveTextContent(
      "Google Sheets",
    );

    // Abre modal e cria nova conta OAuth (inicia como pending_authorization)
    fireEvent.click(screen.getByTestId("connect-new-account-btn"));
    const modal = await screen.findByTestId("connect-account-modal");

    fireEvent.change(within(modal).getByLabelText(/Rótulo da conta/i), {
      target: { value: "Google Sheets · Controladoria OAuth" },
    });
    fireEvent.change(within(modal).getByLabelText(/Domínio Google Workspace/i), {
      target: { value: "controladoria.atlasvarejo.com.br" },
    });

    fireEvent.click(within(modal).getByTestId("connect-account-submit"));

    // Etapa 2: URL gerada aponta para /integrations/oauth/callback e botão diz "Simular retorno do provedor"
    const oauthPanel = await within(modal).findByTestId("oauth-step-2-panel");
    expect(within(oauthPanel).getByTestId("oauth-authorization-url")).toHaveTextContent(
      /\/integrations\/oauth\/callback\?code=mock_code_.*&state=oauth_/,
    );
    const continueBtn = within(oauthPanel).getByTestId("oauth-complete-callback-btn");
    expect(continueBtn).toHaveTextContent("Simular retorno do provedor");

    // Captura a conexão criada antes de concluir o callback
    const pendingList = await api.listConnections("google-sheets");
    expect(pendingList.length).toBe(beforeConnections.length + 1);
    const pendingConn = pendingList.find(
      (c) => c.account_label === "Google Sheets · Controladoria OAuth",
    );
    expect(pendingConn).toBeDefined();
    expect(pendingConn?.status).toBe("pending_authorization");

    // Clica para navegar ao callback /integrations/oauth/callback
    fireEvent.click(continueBtn);

    // Aguarda conclusão via completeConnectionOAuth e redirecionamento para /integrations/google-sheets
    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/integrations/google-sheets");
      expect(screen.getByText("Google Sheets · Controladoria OAuth")).toBeInTheDocument();
    });

    // Verifica que completeConnectionOAuth foi chamado e reauthorizeConnection JAMAIS foi chamado
    expect(completeSpy).toHaveBeenCalledTimes(1);
    expect(reauthorizeSpy).not.toHaveBeenCalled();

    // Verifica que a mesma conexão existente foi ativada (sem criar duplicata)
    const afterConnections = await api.listConnections("google-sheets");
    expect(afterConnections.length).toBe(beforeConnections.length + 1);
    const activated = afterConnections.find((c) => c.id === pendingConn!.id);
    expect(activated?.status).toBe("active");
  }, 15_000);

  it("displays 422 error when state is invalid or expired on /integrations/oauth/callback", async () => {
    renderOAuthRouter(
      "/integrations/oauth/callback?code=mock_code_unknown&state=invalid_state_xyz",
    );

    const errorBox = await screen.findByTestId("oauth-callback-error");
    expect(errorBox).toHaveTextContent(/Estado OAuth inválido ou expirado/i);
    expect(screen.getByTestId("oauth-callback-back-integrations")).toBeInTheDocument();
  });

  it("displays provider error when callback receives error=access_denied without calling completeConnectionOAuth", async () => {
    const api = getApiClient();
    const completeSpy = vi.spyOn(api, "completeConnectionOAuth");

    renderOAuthRouter("/integrations/oauth/callback?error=access_denied");

    const errorBox = await screen.findByTestId("oauth-callback-error");
    expect(errorBox).toHaveTextContent(/access_denied/i);
    expect(errorBox).toHaveTextContent(/Autorização negada pelo provedor/i);
    expect(completeSpy).not.toHaveBeenCalled();
  });

  it("validates HTTPS-only URLs for external OAuth redirects in HTTP mode", () => {
    expect(isValidHttpsOAuthUrl("https://accounts.google.com/o/oauth2/v2/auth?state=abc")).toBe(
      true,
    );
    expect(isValidHttpsOAuthUrl("http://insecure.example.com/oauth")).toBe(false);
    expect(isValidHttpsOAuthUrl("javascript:alert(1)")).toBe(false);
    expect(isValidHttpsOAuthUrl("/integrations/oauth/callback?code=1&state=2")).toBe(false);
  });
});
