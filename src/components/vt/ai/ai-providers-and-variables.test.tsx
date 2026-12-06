import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { AiProvidersPage } from "@/routes/ai-providers";
import { VariablesPage } from "@/routes/variables";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";

function renderRoute(initialPath: "/ai-providers" | "/variables") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => <Outlet />,
  });

  const aiProvidersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/ai-providers",
    component: AiProvidersPage,
  });

  const variablesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/variables",
    component: VariablesPage,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([aiProvidersRoute, variablesRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return {
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe("Central de Provedores de IA (/ai-providers) e Cofre de Variáveis (/variables) — PROMPT-LV-10", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("renders all 6 providers, adds/validates/revokes masked API key, switches default model, saves fallback chain and persists across F5", async () => {
    const first = renderRoute("/ai-providers");

    // 1. All 6 provider cards render on opaque surfaces, plus local_self_hosted planned banner & >=80% alert on Anthropic
    expect(await screen.findByTestId("ai-provider-card-openai")).toBeInTheDocument();
    expect(screen.getByTestId("ai-provider-card-anthropic")).toBeInTheDocument();
    expect(screen.getByTestId("ai-provider-card-google_gemini")).toBeInTheDocument();
    expect(screen.getByTestId("ai-provider-card-deepseek")).toBeInTheDocument();
    expect(screen.getByTestId("ai-provider-card-openrouter")).toBeInTheDocument();
    expect(screen.getByTestId("ai-provider-card-local_self_hosted")).toBeInTheDocument();

    expect(screen.queryByTestId("ai-providers-prototype-badge")).not.toBeInTheDocument();
    expect(screen.getByTestId("local-provider-planned-banner")).toHaveTextContent(
      /Suporte planejado/i,
    );
    expect(screen.getByTestId("provider-budget-alert-anthropic")).toHaveTextContent(/85%/i);
    expect(screen.getByTestId("org-default-model-summary")).toHaveTextContent(/OpenAI/i);
    expect(screen.getByTestId("org-default-model-summary")).toHaveTextContent(/gpt-4\.1-mini/i);

    // 2. Open ProviderConfigDrawer for OpenAI -> add masked key, validate format, revoke key
    fireEvent.click(screen.getByTestId("manage-provider-btn-openai"));
    const drawer = await screen.findByTestId("provider-config-drawer");
    expect(drawer.className).toContain("vt-surface-opaque");
    expect(drawer.className).not.toContain("vt-glass");
    expect(within(drawer).getByTestId("drawer-honesty-notice")).toHaveTextContent(
      /Verificação apenas de formato local/i,
    );

    const rawSecret = "sk-proj-test-secret-key-9012";
    fireEvent.change(within(drawer).getByLabelText(/Rótulo da chave/i), {
      target: { value: "Chave Auditoria Fiscal" },
    });
    fireEvent.change(within(drawer).getByLabelText(/Chave de API/i), {
      target: { value: rawSecret },
    });
    fireEvent.change(within(drawer).getByLabelText(/Teto mensal da chave/i), {
      target: { value: "1500,00" },
    });
    fireEvent.click(within(drawer).getByTestId("submit-add-api-key-btn"));

    await waitFor(() => {
      expect(within(drawer).getByText("Chave Auditoria Fiscal")).toBeInTheDocument();
      expect(within(drawer).getByText("sk-proj-••••9012")).toBeInTheDocument();
    });
    // Raw key is never rendered or persisted in clear
    expect(screen.queryByText(rawSecret)).not.toBeInTheDocument();
    expect(window.localStorage.getItem(MOCK_STORE_KEY) ?? "").not.toContain(rawSecret);

    // Find newly added key row and run local format validation + revocation
    const addedKeyRow = within(drawer)
      .getByText("Chave Auditoria Fiscal")
      .closest("[data-testid^='api-key-row-']") as HTMLElement;
    const addedKeyId = addedKeyRow.getAttribute("data-testid")!.replace("api-key-row-", "");

    fireEvent.click(within(addedKeyRow).getByTestId(`validate-key-btn-${addedKeyId}`));
    await waitFor(() => {
      expect(within(addedKeyRow).getByTestId(`api-key-note-${addedKeyId}`)).toHaveTextContent(
        /Verificação apenas de formato local/i,
      );
    });

    fireEvent.click(within(addedKeyRow).getByTestId(`revoke-key-btn-${addedKeyId}`));
    await waitFor(() => {
      expect(within(addedKeyRow).getByText("Revogada")).toBeInTheDocument();
    });

    // Close OpenAI drawer, open Anthropic drawer and switch org default model to claude-3-7-sonnet
    fireEvent.click(within(drawer).getByTestId("close-provider-drawer-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("provider-config-drawer")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("manage-provider-btn-anthropic"));
    const antDrawer = await screen.findByTestId("provider-config-drawer");
    fireEvent.click(within(antDrawer).getByRole("tab", { name: /Modelos/i }));
    fireEvent.click(await within(antDrawer).findByTestId("set-default-model-claude-3-7-sonnet"));

    await waitFor(() => {
      expect(screen.getByTestId("org-default-model-summary")).toHaveTextContent(/Anthropic/i);
      expect(screen.getByTestId("org-default-model-summary")).toHaveTextContent(
        /claude-3-7-sonnet/i,
      );
    });

    fireEvent.click(within(antDrawer).getByTestId("close-provider-drawer-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("provider-config-drawer")).not.toBeInTheDocument();
    });

    // 3. Reorder fallback chain (move step 1 up to become step 0) and save
    const fallbackCard = screen.getByTestId("fallback-policy-card");
    expect(fallbackCard.className).toContain("vt-surface-opaque");
    fireEvent.click(within(fallbackCard).getByTestId("fallback-move-up-1"));
    fireEvent.click(within(fallbackCard).getByTestId("save-fallback-policy-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("org-fallback-summary")).toHaveTextContent(
        /Anthropic \(claude-sonnet-4\) → OpenAI/i,
      );
    });

    // 4. Simulate browser reload (F5) and confirm persistence
    first.unmount();
    renderRoute("/ai-providers");

    expect(await screen.findByTestId("ai-provider-card-anthropic")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByTestId("org-default-model-summary")).toHaveTextContent(
        /claude-3-7-sonnet/i,
      );
      expect(screen.getByTestId("org-fallback-summary")).toHaveTextContent(
        /Anthropic \(claude-sonnet-4\) → OpenAI/i,
      );
    });
  }, 15_000);

  it("creates, validates, filters, masks and deletes variables/secrets in /variables and persists across F5", async () => {
    const first = renderRoute("/variables");

    // Seeded variables render on opaque table
    const table = await screen.findByTestId("variables-table");
    expect(table.className).toContain("vt-surface-opaque");
    expect(table.className).not.toContain("vt-glass");
    expect(within(table).getByTestId("variable-row-TAXA_TOLERANCIA_PRECO_BP")).toBeInTheDocument();
    expect(within(table).getByTestId("variable-value-SAP_ODATA_CLIENT_SECRET")).toHaveTextContent(
      "••••••••",
    );

    // Open modal -> test auto-normalization to UPPER_SNAKE_CASE and leading-digit validation
    fireEvent.click(screen.getByTestId("open-new-variable-btn"));
    const modal = await screen.findByTestId("variable-secret-modal");
    expect(modal.className).toContain("vt-surface-opaque");
    expect(within(modal).getByTestId("variable-modal-honesty-notice")).toHaveTextContent(
      /cofre KMS do backend/i,
    );

    const keyInput = within(modal).getByLabelText(/Nome da chave/i) as HTMLInputElement;
    // Spaces, lowercase and accents auto-normalize to UPPER_SNAKE_CASE
    fireEvent.change(keyInput, {
      target: { value: "chave erp produção" },
    });
    expect(keyInput.value).toBe("CHAVE_ERP_PRODUCAO");

    // Leading digit is still rejected with clear user-facing error (no regex jargon)
    fireEvent.change(keyInput, {
      target: { value: "123_INVALIDA" },
    });
    fireEvent.click(within(modal).getByTestId("submit-variable-btn"));
    expect(await within(modal).findByTestId("variable-key-error")).toHaveTextContent(
      /letras maiúsculas/i,
    );

    // Fix key and create MINHA_VAR in shadow environment
    fireEvent.change(keyInput, {
      target: { value: "minha var" },
    });
    expect(keyInput.value).toBe("MINHA_VAR");
    fireEvent.change(within(modal).getByLabelText(/Escopo de ambiente/i), {
      target: { value: "shadow" },
    });
    fireEvent.change(within(modal).getByLabelText(/^Valor/i), {
      target: { value: "VALOR_SOMBRA_123" },
    });
    fireEvent.change(within(modal).getByLabelText(/Descrição operacional/i), {
      target: { value: "Variável criada no teste para uso no editor visual." },
    });
    fireEvent.click(within(modal).getByTestId("submit-variable-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("variable-secret-modal")).not.toBeInTheDocument();
      expect(screen.getByTestId("variable-row-MINHA_VAR")).toBeInTheDocument();
      expect(screen.getByTestId("copy-var-ref-MINHA_VAR")).toHaveTextContent("{{env.MINHA_VAR}}");
    });

    // Filter by Modo sombra -> MINHA_VAR visible, TAXA_TOLERANCIA_PRECO_BP (production) hidden
    fireEvent.click(screen.getByRole("tab", { name: "Modo sombra" }));
    await waitFor(() => {
      expect(screen.getByTestId("variable-row-MINHA_VAR")).toBeInTheDocument();
      expect(
        screen.queryByTestId("variable-row-TAXA_TOLERANCIA_PRECO_BP"),
      ).not.toBeInTheDocument();
    });

    // Switch back to Todos and enable "Somente segredos"
    fireEvent.click(screen.getByRole("tab", { name: "Todos" }));
    fireEvent.click(screen.getByTestId("filter-secrets-only-switch"));
    await waitFor(() => {
      expect(screen.getByTestId("variable-row-SAP_ODATA_CLIENT_SECRET")).toBeInTheDocument();
      expect(screen.queryByTestId("variable-row-MINHA_VAR")).not.toBeInTheDocument();
    });

    // Clear filters and delete WEBHOOK_SIGNING_SECRET_HOMOLOG via opaque confirmation modal
    fireEvent.click(screen.getByTestId("variables-clear-filters-btn"));
    const deleteBtn = await screen.findByTestId("delete-var-btn-WEBHOOK_SIGNING_SECRET_HOMOLOG");
    fireEvent.click(deleteBtn);

    const confirmModal = await screen.findByTestId("delete-variable-modal");
    expect(confirmModal.className).toContain("vt-surface-opaque");
    fireEvent.click(within(confirmModal).getByTestId("confirm-delete-variable-btn"));

    await waitFor(() => {
      expect(screen.queryByTestId("delete-variable-modal")).not.toBeInTheDocument();
      expect(
        screen.queryByTestId("variable-row-WEBHOOK_SIGNING_SECRET_HOMOLOG"),
      ).not.toBeInTheDocument();
    });

    // Simulate reload (F5) -> MINHA_VAR persists and deleted secret stays removed
    first.unmount();
    renderRoute("/variables");

    expect(await screen.findByTestId("variable-row-MINHA_VAR")).toBeInTheDocument();
    expect(
      screen.queryByTestId("variable-row-WEBHOOK_SIGNING_SECRET_HOMOLOG"),
    ).not.toBeInTheDocument();
  }, 15_000);
});
