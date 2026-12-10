import { beforeEach, describe, expect, it } from "vitest";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient } from "@/services/apiClient";

describe("Integrações — Derivação Dinâmica de Uso de Conexões em Fluxos e Agentes", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("Fix I8: links seeded workflow nodes to real connections and dynamically derives connection usage for workflows and agents", async () => {
    const client = getApiClient();

    // AUTO-01 has real SEFAZ/SAP/WMS/Slack node bindings and NO Google Sheets
    const auto01 = await client.getWorkflow("wf_auto_01");
    const auto01ConnIds = auto01.graph.nodes
      .map((n) => n.connection_id)
      .filter((id): id is string => Boolean(id));
    expect(auto01ConnIds).toContain("conn_atlas_sefaz_01");
    expect(auto01ConnIds).toContain("conn_atlas_sap_01");
    expect(auto01ConnIds).toContain("conn_atlas_wms_01");
    expect(auto01ConnIds).toContain("conn_atlas_slack_01");
    expect(auto01ConnIds).not.toContain("conn_atlas_sheets_01");

    // AUTO-03 links its TMS node to Google Sheets
    const auto03 = await client.getWorkflow("wf_auto_03");
    const tmsNode = auto03.graph.nodes.find((n) => n.id === "src_tms");
    expect(tmsNode?.connection_id).toBe("conn_atlas_sheets_01");
    expect(tmsNode?.connector_slug).toBe("google-sheets");

    // listConnections dynamically derives workflow + agent usage
    const connections = await client.listConnections();
    const sheets = connections.find((c) => c.id === "conn_atlas_sheets_01");
    expect(sheets).toBeDefined();
    expect(sheets?.usage_workflow_ids).toContain("wf_auto_03");
    expect(sheets?.usage_workflow_ids).not.toContain("wf_auto_01");
    expect(sheets?.usage_agent_ids).toContain("agt_atlas_02");
    expect(sheets?.usage_agent_ids).toContain("agt_atlas_03");

    // listConnectionUsage never mentions AUTO-01 for Google Sheets and includes AUTO-03 + agents
    const sheetsUsage = await client.listConnectionUsage("conn_atlas_sheets_01");
    expect(sheetsUsage.items.some((u) => u.workflow_code === "AUTO-01")).toBe(false);
    expect(sheetsUsage.items.some((u) => u.workflow_code === "AUTO-03")).toBe(true);
    expect(sheetsUsage.items.some((u) => u.source_kind === "agent")).toBe(true);

    // Dynamically adding a Google Sheets node to wf_auto_01 updates derived usage immediately
    await client.patchWorkflowDraft("wf_auto_01", {
      expected_revision: auto01.revision,
      ops: [
        {
          op: "add_node",
          node: {
            id: "act_sheets_log",
            label: "Registrar auditoria em Planilha",
            kind: "action",
            category: "action",
            config: { target: "google_sheets" },
            position: { x: 1120, y: 20 },
            connection_id: "conn_atlas_sheets_01",
            connector_slug: "google-sheets",
          },
        },
      ],
    });

    const updatedConnections = await client.listConnections();
    const updatedSheets = updatedConnections.find((c) => c.id === "conn_atlas_sheets_01");
    expect(updatedSheets?.usage_workflow_ids).toContain("wf_auto_01");
    const updatedUsage = await client.listConnectionUsage("conn_atlas_sheets_01");
    expect(updatedUsage.items.some((u) => u.workflow_code === "AUTO-01")).toBe(true);
  });
});
