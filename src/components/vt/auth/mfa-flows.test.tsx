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
import { SettingsPage } from "@/routes/settings";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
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

function renderMfaApp(initialPath = "/login") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({ component: TestShell });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/inbox",
    component: () => <div data-testid="mfa-test-inbox">Central de operações</div>,
  });
  const loginRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/login",
    component: LoginPage,
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: SettingsPage,
  });

  const routeTree = rootRoute.addChildren([inboxRoute, loginRoute, settingsRoute]);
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

describe("LV-53 (B03) — Fluxos de UI de MFA (Login + Inscrição/Desativação + Códigos de Recuperação)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  it("exige segunda etapa TOTP para usuário com MFA, exibe erros de código inválido/expirado, permite voltar e autentica com demoMfaCode", async () => {
    const client = getApiClient();
    const hints = await getPrototypeTools().getDemoAccessHints();
    await client.logout();

    const { router } = renderMfaApp("/login");
    expect(await screen.findByTestId("login-page")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("E-mail corporativo"), {
      target: { value: "ricardo.almeida@atlasvarejo.com.br" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: hints.demoUserPassword },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));

    const mfaInput = await screen.findByTestId("login-mfa-code-input");
    expect(mfaInput).toHaveAttribute("inputmode", "numeric");
    expect(mfaInput).toHaveAttribute("autocomplete", "one-time-code");

    // Código incorreto exibe erro MFA_INVALID_CODE sem sessão expirada
    fireEvent.change(mfaInput, { target: { value: "000000" } });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));
    expect(await screen.findByTestId("login-mfa-error")).toHaveTextContent(
      /Código de verificação inválido/i,
    );
    expect(screen.queryByText(/Sua sessão expirou/i)).not.toBeInTheDocument();

    // Simula expiração do desafio no store persistido -> MFA_CHALLENGE_EXPIRED
    const raw = window.localStorage.getItem(MOCK_STORE_KEY);
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as {
      pending_mfa_challenges: Record<string, { expires_at: string }>;
    };
    for (const chal of Object.values(parsed.pending_mfa_challenges)) {
      chal.expires_at = new Date(Date.now() - 60_000).toISOString();
    }
    window.localStorage.setItem(MOCK_STORE_KEY, JSON.stringify(parsed));

    // Reinicia singleton para reler do localStorage
    resetApiClientForTests();
    fireEvent.change(mfaInput, { target: { value: hints.demoMfaCode } });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));
    expect(await screen.findByTestId("login-mfa-error")).toHaveTextContent(/expirou/i);

    // Botão voltar retorna ao formulário de e-mail/senha
    fireEvent.click(screen.getByTestId("login-mfa-back-btn"));
    expect(await screen.findByTestId("login-submit-btn")).toBeInTheDocument();

    // Novo login + código TOTP de demonstração entra em /inbox
    fireEvent.click(screen.getByTestId("login-submit-btn"));
    const mfaInput2 = await screen.findByTestId("login-mfa-code-input");
    fireEvent.change(mfaInput2, { target: { value: hints.demoMfaCode } });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
    expect(await screen.findByTestId("mfa-test-inbox")).toBeInTheDocument();
  }, 15_000);

  it("troca para código de recuperação XXXX-XXXX no login, autentica uma vez e rejeita na segunda tentativa", async () => {
    const client = getApiClient();
    const hints = await getPrototypeTools().getDemoAccessHints();
    await client.logout();

    const first = renderMfaApp("/login");
    fireEvent.change(await screen.findByLabelText("E-mail corporativo"), {
      target: { value: "ricardo.almeida@atlasvarejo.com.br" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: hints.demoUserPassword },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));

    await screen.findByTestId("login-mfa-form");
    fireEvent.click(screen.getByTestId("login-mfa-toggle-recovery"));

    const recoveryInput = screen.getByTestId("login-mfa-code-input");
    expect(recoveryInput).toHaveAttribute("placeholder", "XXXX-XXXX");

    // Formato inválido bloqueado pela validação com isRecoveryCode
    fireEvent.change(recoveryInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));
    expect(await screen.findByTestId("login-mfa-error")).toHaveTextContent(/XXXX-XXXX/);

    // Código de recuperação demo autentica na 1ª tentativa
    fireEvent.change(recoveryInput, { target: { value: hints.demoMfaRecoveryCode } });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));

    await waitFor(() => {
      expect(first.router.state.location.pathname).toBe("/inbox");
    });
    first.unmount();

    // Logout e 2ª tentativa com o mesmo código de recuperação → rejeita com erro de uso único
    await getApiClient().logout();
    renderMfaApp("/login");
    fireEvent.change(await screen.findByLabelText("E-mail corporativo"), {
      target: { value: "ricardo.almeida@atlasvarejo.com.br" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: hints.demoUserPassword },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));

    await screen.findByTestId("login-mfa-form");
    fireEvent.click(screen.getByTestId("login-mfa-toggle-recovery"));
    fireEvent.change(screen.getByTestId("login-mfa-code-input"), {
      target: { value: hints.demoMfaRecoveryCode },
    });
    fireEvent.click(screen.getByTestId("login-mfa-submit-btn"));
    expect(await screen.findByTestId("login-mfa-error")).toHaveTextContent(
      /inválido ou já utilizado/i,
    );
  }, 15_000);

  it("redireciona para /settings com aviso 'Sua organização exige MFA' em mfa_enrollment_required e exibe 10 códigos de recuperação uma única vez", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const client = getApiClient();
    const hints = await getPrototypeTools().getDemoAccessHints();
    await client.logout();

    // Diego Martins pertence à Contabilidade Prisma (mfa_policy: "required_all") e não tem MFA inscrito
    const first = renderMfaApp("/login");
    fireEvent.change(await screen.findByLabelText("E-mail corporativo"), {
      target: { value: "diego.martins@prismacontabil.com.br" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: hints.demoUserPassword },
    });
    fireEvent.click(screen.getByTestId("login-submit-btn"));

    await waitFor(() => {
      expect(first.router.state.location.pathname).toBe("/settings");
    });
    expect(await screen.findByTestId("mfa-enrollment-required-banner")).toHaveTextContent(
      /Sua organização exige MFA/i,
    );

    // Inicia inscrição e vê secret_preview + otpauth_uri copiável
    fireEvent.click(await screen.findByTestId("mfa-start-enrollment-btn"));
    const uriInput = await screen.findByTestId("mfa-otpauth-uri-input");
    expect((uriInput as HTMLInputElement).value).toContain("otpauth://totp/");
    expect(screen.getByTestId("mfa-secret-preview").textContent).toBeTruthy();

    fireEvent.click(screen.getByTestId("mfa-copy-uri-btn"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith((uriInput as HTMLInputElement).value);
    });

    // Confirma com demoMfaCode -> exibe os 10 códigos de recuperação com botão Copiar códigos
    fireEvent.change(screen.getByTestId("mfa-confirm-code-input"), {
      target: { value: hints.demoMfaCode },
    });
    fireEvent.click(screen.getByTestId("mfa-confirm-enrollment-btn"));

    const recoveryPanel = await screen.findByTestId("mfa-recovery-codes-panel");
    expect(recoveryPanel).toHaveTextContent(/uma única vez/i);
    const items = screen.getAllByTestId("mfa-recovery-code-item");
    expect(items).toHaveLength(10);

    fireEvent.click(screen.getByTestId("mfa-copy-recovery-codes-btn"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("profile-mfa-status-badge")).toHaveTextContent("Ativo na conta");

    // Ao sair da tela e voltar, os códigos de recuperação NÃO são exibidos novamente
    first.unmount();
    renderMfaApp("/settings");
    expect(await screen.findByTestId("profile-mfa-status-badge")).toHaveTextContent(
      "Ativo na conta",
    );
    expect(screen.queryByTestId("mfa-recovery-codes-panel")).not.toBeInTheDocument();

    // Desativação pede código e desativa MFA
    fireEvent.click(screen.getByTestId("mfa-open-disable-btn"));
    fireEvent.change(await screen.findByTestId("mfa-disable-code-input"), {
      target: { value: hints.demoMfaCode },
    });
    fireEvent.click(screen.getByTestId("mfa-confirm-disable-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("profile-mfa-status-badge")).toHaveTextContent("Não configurado");
    });
  }, 15_000);
});
