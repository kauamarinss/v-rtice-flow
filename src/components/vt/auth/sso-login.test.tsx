import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/vt/AppShell";
import { isPublicAuthPath } from "@/components/vt/nav";
import { PreferencesProvider } from "@/components/vt/preferences";
import { SessionProvider } from "@/components/vt/session";
import { LoginPage } from "@/routes/login";
import * as apiClientModule from "@/services/apiClient";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function TestShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  if (isPublicAuthPath(pathname)) {
    return <Outlet />;
  }
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function renderSsoApp(initialPath = "/login") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({ component: TestShell });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div data-testid="sso-test-inbox">Central de operações</div>,
  });
  const flowsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/flows",
    component: () => <div data-testid="sso-test-flows">Automações</div>,
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: LoginPage,
  });

  const routeTree = rootRoute.addChildren([inboxRoute, flowsRoute, loginRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <PreferencesProvider>
          <SessionProvider>
            <RouterProvider router={router} />
          </SessionProvider>
        </PreferencesProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("LV-54 (B04) — Fluxos de UI de Descoberta e Callback SSO em /login", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  it("exibe o botão de SSO apenas para o domínio configurado e conclui o fluxo mock levando ao destino", async () => {
    await getApiClient().logout();

    const { router } = renderSsoApp("/login?redirect=/flows");
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();

    const emailInput = screen.getByLabelText("E-mail corporativo");

    // Domínio sem SSO habilitado (Atlas Varejo) não exibe botão de SSO
    fireEvent.change(emailInput, { target: { value: "ricardo.almeida@atlasvarejo.com.br" } });
    fireEvent.blur(emailInput);

    await waitFor(() => {
      expect(screen.queryByTestId("login-sso-btn")).not.toBeInTheDocument();
    });

    // Domínio com SSO habilitado (Contabilidade Prisma Ltda.) exibe botão com rótulo de SSO_PROVIDER_LABELS
    fireEvent.change(emailInput, { target: { value: "patricia.lima@prismacontabil.com.br" } });
    fireEvent.blur(emailInput);

    const ssoBtn = await screen.findByTestId("login-sso-btn");
    expect(ssoBtn).toHaveTextContent("Entrar com Google Workspace SAML");
    expect(screen.getByTestId("login-sso-panel")).toHaveTextContent("Contabilidade Prisma Ltda.");

    // Alterar para domínio desconhecido remove o botão de SSO
    fireEvent.change(emailInput, { target: { value: "usuario@outrodominio.com.br" } });
    expect(screen.queryByTestId("login-sso-btn")).not.toBeInTheDocument();

    // Retornar ao domínio Prisma e iniciar fluxo SSO
    fireEvent.change(emailInput, { target: { value: "patricia.lima@prismacontabil.com.br" } });
    fireEvent.blur(emailInput);

    const ssoBtnReady = await screen.findByTestId("login-sso-btn");
    fireEvent.click(ssoBtnReady);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/flows");
    });
    expect(await screen.findByTestId("sso-test-flows")).toBeInTheDocument();
  }, 15_000);

  it("exibe a mensagem correspondente para ?sso_error=SSO_ASSERTION_INVALID e demais códigos", async () => {
    await getApiClient().logout();

    const view1 = renderSsoApp("/login?sso_error=SSO_ASSERTION_INVALID");
    const banner1 = await screen.findByTestId("login-sso-error-banner");
    expect(banner1).toHaveTextContent(/resposta do provedor de identidade \(SSO\) é inválida/i);
    view1.unmount();

    const view2 = renderSsoApp("/login?sso_error=SSO_DOMAIN_NOT_ALLOWED");
    const banner2 = await screen.findByTestId("login-sso-error-banner");
    expect(banner2).toHaveTextContent(/domínio do seu e-mail não está autorizado/i);
    view2.unmount();

    renderSsoApp("/login?sso_error=SSO_USER_NOT_PROVISIONED");
    const banner3 = await screen.findByTestId("login-sso-error-banner");
    expect(banner3).toHaveTextContent(/não está provisionada/i);
  });

  it("refaz a sessão ao chegar em /login?sso=success&redirect=/flows e leva ao destino seguro", async () => {
    const client = getApiClient();
    await client.logout();
    await client.startSso({ email: "patricia.lima@prismacontabil.com.br", redirect: "/flows" });

    const { router } = renderSsoApp("/login?sso=success&redirect=/flows");

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/flows");
    });
    expect(await screen.findByTestId("sso-test-flows")).toBeInTheDocument();
  });

  it("recusa authorization_url sem https:// no modo HTTP sem redirecionar window.location", async () => {
    const realClient = getApiClient();
    const fakeHttpClient = {
      ...realClient,
      isMockMode: false,
      getSession: vi.fn().mockResolvedValue({ authenticated: false }),
      discoverSso: vi.fn().mockResolvedValue({
        sso_enabled: true,
        provider: "okta",
        organization_name: "Empresa HTTP",
      }),
      startSso: vi.fn().mockResolvedValue({
        authorization_url: "http://insecure-idp.example/sso",
      }),
    };

    vi.spyOn(apiClientModule, "getApiClient").mockReturnValue(fakeHttpClient);
    const assignSpy = vi.fn();
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, assign: assignSpy },
    });

    try {
      renderSsoApp("/login");
      const emailInput = await screen.findByLabelText("E-mail corporativo");
      fireEvent.change(emailInput, { target: { value: "ana@empresahttp.com.br" } });
      fireEvent.blur(emailInput);

      const ssoBtn = await screen.findByTestId("login-sso-btn");
      expect(ssoBtn).toHaveTextContent("Entrar com Okta Workforce Identity (SAML 2.0 / OIDC)");
      fireEvent.click(ssoBtn);

      const errorBanner = await screen.findByTestId("login-sso-error-banner");
      expect(errorBanner).toHaveTextContent(/somente endereços HTTPS são permitidos/i);
      expect(assignSpy).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: originalLocation,
      });
    }
  });
});
