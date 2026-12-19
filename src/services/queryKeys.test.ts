import { QueryClientProvider, hashKey, useQuery } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createVerticeQueryClient } from "@/lib/apiErrorHandler";
import { getApiClient } from "@/services/apiClient";
import { STALE_TIMES, queryKeys } from "@/services/queryKeys";

function isExactPrefix(prefix: readonly unknown[], key: readonly unknown[]): boolean {
  if (prefix.length > key.length) return false;
  return prefix.every((segment, index) => Object.is(segment, key[index]));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("queryKeys factory (A15)", () => {
  it("gera chaves distintas para orgIds e parâmetros diferentes", () => {
    const orgA = "org_atlas_varejo";
    const orgB = "org_contabil_prime";

    // Diferentes orgIds (inclusive null)
    expect(hashKey(queryKeys.workflows.list(orgA))).not.toBe(
      hashKey(queryKeys.workflows.list(orgB)),
    );
    expect(hashKey(queryKeys.workflows.list(orgA))).not.toBe(
      hashKey(queryKeys.workflows.list(null)),
    );
    expect(hashKey(queryKeys.runs.detail(orgA, "run_1"))).not.toBe(
      hashKey(queryKeys.runs.detail(orgB, "run_1")),
    );
    expect(hashKey(queryKeys.agents.detail(orgA, "agt_1"))).not.toBe(
      hashKey(queryKeys.agents.detail(orgB, "agt_1")),
    );
    expect(hashKey(queryKeys.integrations.connections(orgA))).not.toBe(
      hashKey(queryKeys.integrations.connections(orgB)),
    );
    expect(hashKey(queryKeys.aiProviders.list(orgA))).not.toBe(
      hashKey(queryKeys.aiProviders.list(orgB)),
    );
    expect(hashKey(queryKeys.variables.list(orgA))).not.toBe(
      hashKey(queryKeys.variables.list(orgB)),
    );
    expect(hashKey(queryKeys.team.members(orgA))).not.toBe(hashKey(queryKeys.team.members(orgB)));
    expect(hashKey(queryKeys.billing.usage(orgA))).not.toBe(hashKey(queryKeys.billing.usage(orgB)));
    expect(hashKey(queryKeys.settings.security(orgA))).not.toBe(
      hashKey(queryKeys.settings.security(orgB)),
    );
    expect(hashKey(queryKeys.templates.list(orgA))).not.toBe(
      hashKey(queryKeys.templates.list(orgB)),
    );

    // Diferentes parâmetros de consulta
    expect(hashKey(queryKeys.inbox.overview(orgA, { period: "7d" }))).not.toBe(
      hashKey(queryKeys.inbox.overview(orgA, { period: "30d" })),
    );
    expect(
      hashKey(
        queryKeys.inbox.overview(orgA, { period: "7d", from: "2026-01-01", to: "2026-01-07" }),
      ),
    ).not.toBe(
      hashKey(
        queryKeys.inbox.overview(orgA, { period: "7d", from: "2026-01-02", to: "2026-01-08" }),
      ),
    );
    expect(hashKey(queryKeys.workflows.list(orgA, { limit: 24 }))).not.toBe(
      hashKey(queryKeys.workflows.list(orgA, { limit: 24, cursor: "cur_2" })),
    );
    expect(hashKey(queryKeys.workflows.list(orgA, { search: "nfe" }))).not.toBe(
      hashKey(queryKeys.workflows.list(orgA, { search: "wms" })),
    );
    expect(hashKey(queryKeys.workflows.list(orgA, { status: "published" }))).not.toBe(
      hashKey(queryKeys.workflows.list(orgA, { status: "shadow" })),
    );
    expect(hashKey(queryKeys.workflows.list(orgA, { department: "fiscal" }))).not.toBe(
      hashKey(queryKeys.workflows.list(orgA, { department: "compras" })),
    );
    expect(hashKey(queryKeys.runs.list(orgA, { mode: "production" }))).not.toBe(
      hashKey(queryKeys.runs.list(orgA, { mode: "shadow" })),
    );
    expect(hashKey(queryKeys.integrations.connections(orgA))).not.toBe(
      hashKey(queryKeys.integrations.connections(orgA, "sap-s4hana")),
    );
    expect(hashKey(queryKeys.integrations.connections(orgA, "sap-s4hana"))).not.toBe(
      hashKey(queryKeys.integrations.connections(orgA, "mcp-server")),
    );
    expect(hashKey(queryKeys.variables.list(orgA, { environment: "production" }))).not.toBe(
      hashKey(queryKeys.variables.list(orgA, { environment: "shadow" })),
    );

    // Normalização de campos opcionais undefined mantém a mesma chave
    expect(hashKey(queryKeys.workflows.list(orgA))).toBe(
      hashKey(queryKeys.workflows.list(orgA, { cursor: undefined, search: undefined })),
    );
  });

  it("garante que queryKeys.<dominio>.all(orgId) é prefixo exato de .list, .detail e sub-chaves", () => {
    const orgId = "org_atlas_varejo";

    const domainPrefixChecks: ReadonlyArray<{
      name: string;
      prefix: readonly unknown[];
      children: ReadonlyArray<readonly unknown[]>;
    }> = [
      {
        name: "platform",
        prefix: queryKeys.platform.all(),
        children: [
          queryKeys.platform.overview(),
          queryKeys.platform.details(),
          queryKeys.platform.organizations(),
          queryKeys.platform.connectors(),
          queryKeys.platform.mcpDomains(),
          queryKeys.platform.supportTickets(),
        ],
      },
      {
        name: "inbox",
        prefix: queryKeys.inbox.all(orgId),
        children: [
          queryKeys.inbox.overview(orgId, { period: "7d" }),
          queryKeys.inbox.counts(orgId),
        ],
      },
      {
        name: "workflows",
        prefix: queryKeys.workflows.all(orgId),
        children: [
          queryKeys.workflows.list(orgId, { limit: 24 }),
          queryKeys.workflows.detail(orgId, "wf_auto_01"),
          queryKeys.workflows.versions(orgId, "wf_auto_01"),
          queryKeys.workflows.versions(orgId, "wf_auto_01", { limit: 25 }),
          queryKeys.workflows.version(orgId, "wf_auto_01", 7),
        ],
      },
      {
        name: "runs",
        prefix: queryKeys.runs.all(orgId),
        children: [
          queryKeys.runs.list(orgId, { limit: 25 }),
          queryKeys.runs.detail(orgId, "run_1040"),
          queryKeys.runs.externalOp(orgId, "op_1"),
          queryKeys.runs.approvals(orgId),
          queryKeys.runs.approvals(orgId, { status: "pending", limit: 25 }),
          queryKeys.runs.approval(orgId, "apr_1"),
          queryKeys.runs.quarantines(orgId, { run_id: "run_1040", limit: 25 }),
          queryKeys.runs.quarantine(orgId, "q_1"),
        ],
      },
      {
        name: "agents",
        prefix: queryKeys.agents.all(orgId),
        children: [
          queryKeys.agents.list(orgId),
          queryKeys.agents.detail(orgId, "agt_01"),
          queryKeys.agents.versions(orgId, "agt_01", { limit: 25 }),
        ],
      },
      {
        name: "integrations",
        prefix: queryKeys.integrations.all(orgId),
        children: [
          queryKeys.integrations.connections(orgId),
          queryKeys.integrations.connections(orgId, "sap-s4hana"),
          queryKeys.integrations.capabilities(orgId, "conn_1"),
          queryKeys.integrations.capabilitiesBySlug(orgId, "sap-s4hana", "conn_1"),
          queryKeys.integrations.boundCapabilities(orgId, "conn_1,conn_2"),
          queryKeys.integrations.usage(orgId, "conn_1", { limit: 25 }),
          queryKeys.integrations.mcpServers(orgId),
          queryKeys.integrations.mcpChanges(orgId, "conn_mcp_1"),
        ],
      },
      {
        name: "aiProviders",
        prefix: queryKeys.aiProviders.all(orgId),
        children: [queryKeys.aiProviders.list(orgId), queryKeys.aiProviders.fallbackPolicy(orgId)],
      },
      {
        name: "variables",
        prefix: queryKeys.variables.all(orgId),
        children: [
          queryKeys.variables.list(orgId),
          queryKeys.variables.list(orgId, { environment: "production" }),
        ],
      },
      {
        name: "team",
        prefix: queryKeys.team.all(orgId),
        children: [
          queryKeys.team.members(orgId, { limit: 25 }),
          queryKeys.team.departments(orgId),
          queryKeys.team.teams(orgId),
          queryKeys.team.roles(orgId),
          queryKeys.team.invites(orgId),
          queryKeys.team.activity(orgId, "mem_1"),
        ],
      },
      {
        name: "billing",
        prefix: queryKeys.billing.all(orgId),
        children: [queryKeys.billing.usage(orgId), queryKeys.billing.capacityRequests(orgId)],
      },
      {
        name: "settings",
        prefix: queryKeys.settings.all(orgId),
        children: [queryKeys.settings.security(orgId), queryKeys.settings.freezeWindows(orgId)],
      },
      {
        name: "templates",
        prefix: queryKeys.templates.all(orgId),
        children: [
          queryKeys.templates.list(orgId),
          queryKeys.templates.list(orgId, { segment: "varejo" }),
        ],
      },
      {
        name: "prototype",
        prefix: queryKeys.prototype.all(),
        children: [
          queryKeys.prototype.demoHints(),
          queryKeys.prototype.snapshot(),
          queryKeys.prototype.snapshot(orgId),
        ],
      },
    ];

    for (const check of domainPrefixChecks) {
      for (const child of check.children) {
        expect(
          isExactPrefix(check.prefix, child),
          `Esperava ${JSON.stringify(check.prefix)} como prefixo de ${JSON.stringify(child)} (${check.name})`,
        ).toBe(true);
      }
    }

    // Prefixos auxiliares de catálogo e notificações
    expect(
      isExactPrefix(
        queryKeys.integrations.catalog(),
        queryKeys.integrations.connector("sap-s4hana"),
      ),
    ).toBe(true);
    expect(
      isExactPrefix(queryKeys.settings.notifications(), queryKeys.settings.notifications(orgId)),
    ).toBe(true);
  });
});

describe("Política de staleTime (A32a)", () => {
  it("exporta constantes STALE_TIMES e configura STALE_TIMES.DEFAULT em createVerticeQueryClient", () => {
    expect(STALE_TIMES).toEqual({
      DEFAULT: 30_000,
      CATALOG: 5 * 60_000,
      OPERATIONAL: 10_000,
      SESSION: 60_000,
    });

    const qc = createVerticeQueryClient({ retry: false });
    expect(qc.getDefaultOptions().queries?.staleTime).toBe(STALE_TIMES.DEFAULT);
  });

  it("não dispara segunda chamada ao apiClient ao remontar query dentro do STALE_TIMES.DEFAULT", async () => {
    const qc = createVerticeQueryClient({ retry: false });
    const orgId = "org_atlas_varejo";
    const api = getApiClient();
    const listWorkflowsSpy = vi.spyOn(api, "listWorkflows");

    function WorkflowsConsumer() {
      const { data } = useQuery({
        queryKey: queryKeys.workflows.list(orgId, { limit: 24 }),
        queryFn: () => getApiClient().listWorkflows({ limit: 24 }),
      });
      return createElement(
        "div",
        { "data-testid": "wf-count" },
        data ? String(data.items.length) : "loading",
      );
    }

    const firstRender = render(
      createElement(QueryClientProvider, { client: qc }, createElement(WorkflowsConsumer)),
    );

    await waitFor(
      () => {
        expect(screen.getByTestId("wf-count").textContent).not.toBe("loading");
      },
      { timeout: 5_000 },
    );
    expect(listWorkflowsSpy).toHaveBeenCalledTimes(1);

    // Simula navegação para fora e retorno imediato (dentro dos 30s de STALE_TIMES.DEFAULT)
    firstRender.unmount();

    render(createElement(QueryClientProvider, { client: qc }, createElement(WorkflowsConsumer)));

    await waitFor(
      () => {
        expect(screen.getByTestId("wf-count").textContent).not.toBe("loading");
      },
      { timeout: 5_000 },
    );

    // Continua com apenas 1 chamada — dados servidos do cache fresh
    expect(listWorkflowsSpy).toHaveBeenCalledTimes(1);

    // Após invalidação pelo prefixo do domínio, dispara nova chamada normalmente
    await qc.invalidateQueries({ queryKey: queryKeys.workflows.all(orgId) });

    await waitFor(() => {
      expect(listWorkflowsSpy).toHaveBeenCalledTimes(2);
    });
  });
});
