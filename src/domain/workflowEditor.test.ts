import { describe, expect, it } from "vitest";
import {
  applyAssistantProposalToGraph,
  buildWorkflowDraftPatchOps,
  canRedoGraph,
  canUndoGraph,
  checkpointGraphHistory,
  cloneGraph,
  computeDraftGraphCounts,
  computeWorkflowDeleteBlockingDependencies,
  createGraphHistory,
  diffWorkflowToPatchOps,
  graphsEqual,
  hasWorkflowUnsavedChanges,
  pushGraphHistory,
  redoGraphHistory,
  remapGraphNodeConnections,
  undoGraphHistory,
  updatePresentNodePosition,
} from "./workflowEditor";
import type {
  ConnectorConnection,
  GraphEdge,
  GraphNode,
  WorkflowDetail,
  WorkflowGraph,
} from "@/types/verticeApi";

function makeNode(id: string, overrides: Partial<GraphNode> = {}): GraphNode {
  return {
    id,
    kind: "deterministic",
    label: `Etapa ${id}`,
    description: `Descrição ${id}`,
    config: { connector: "Motor Vértice" },
    position: { x: 100, y: 120 },
    ...overrides,
  };
}

function makeEdge(source: string, target: string, overrides: Partial<GraphEdge> = {}): GraphEdge {
  return {
    id: `${source}__${target}`,
    source,
    target,
    ...overrides,
  };
}

function makeWorkflow(overrides: Partial<WorkflowDetail> = {}): WorkflowDetail {
  const n1 = makeNode("n1", { kind: "source", label: "Entrada" });
  const n2 = makeNode("n2", { kind: "ai_agent", label: "Triagem IA" });
  const e1 = makeEdge("n1", "n2");
  return {
    id: "wf_test_01",
    organization_id: "org_atlas_varejo",
    code: "AUTO-99",
    name: "Fluxo de Teste",
    description: "Descrição original",
    department: "financeiro",
    status: "draft_only",
    owner: "Ana Costa",
    active_version: "v1.0",
    revision: 3,
    node_count: 2,
    deterministic_node_count: 1,
    ai_node_count: 1,
    runs_7d_count: 12,
    success_rate_7d_tenths: 980,
    spark_7d: [1, 2, 2, 1, 2, 2, 2],
    updated_at: "2026-11-29T10:00:00Z",
    budget_cap_cents: 500_000,
    currency: "BRL",
    has_run_history: false,
    last_edited_by_user_id: "mem_atlas_002",
    published_by_user_id: null,
    graph: { nodes: [n1, n2], edges: [e1] },
    versions: [],
    ...overrides,
  };
}

describe("domain/workflowEditor — histórico do grafo (empilhar, desfazer, refazer)", () => {
  it("empilha alterações, ignora no-op e limpa o future ao ramificar", () => {
    const g0: WorkflowGraph = { nodes: [makeNode("n1")], edges: [] };
    const g1: WorkflowGraph = { nodes: [makeNode("n1"), makeNode("n2")], edges: [] };
    const g2: WorkflowGraph = {
      nodes: [makeNode("n1"), makeNode("n2")],
      edges: [makeEdge("n1", "n2")],
    };

    const h0 = createGraphHistory(g0);
    expect(canUndoGraph(h0)).toBe(false);
    expect(canRedoGraph(h0)).toBe(false);

    // No-op mantém referência
    expect(pushGraphHistory(h0, cloneGraph(g0))).toBe(h0);

    const h1 = pushGraphHistory(h0, g1);
    expect(canUndoGraph(h1)).toBe(true);
    expect(canRedoGraph(h1)).toBe(false);
    expect(h1.past).toHaveLength(1);
    expect(h1.present.nodes).toHaveLength(2);

    const undone = undoGraphHistory(h1);
    expect(canUndoGraph(undone)).toBe(false);
    expect(canRedoGraph(undone)).toBe(true);
    expect(undone.present.nodes).toHaveLength(1);

    // Novo push limpa future
    const branched = pushGraphHistory(undone, g2);
    expect(branched.future).toHaveLength(0);
    expect(branched.past).toHaveLength(1);
    expect(branched.present.edges).toHaveLength(1);
  });

  it("desfaz e refaz mantendo limite máximo de entradas e no-op nas pontas", () => {
    const h0 = createGraphHistory({ nodes: [makeNode("n0")], edges: [] });
    expect(undoGraphHistory(h0)).toBe(h0);
    expect(redoGraphHistory(h0)).toBe(h0);

    let history = h0;
    for (let i = 1; i <= 5; i += 1) {
      history = pushGraphHistory(history, { nodes: [makeNode(`n${i}`)], edges: [] }, 3);
    }

    // Past respeita maxEntries = 3
    expect(history.past).toHaveLength(3);
    expect(history.present.nodes[0]?.id).toBe("n5");

    const u1 = undoGraphHistory(history, 2);
    expect(u1.present.nodes[0]?.id).toBe("n4");
    expect(u1.future).toHaveLength(1);

    const u2 = undoGraphHistory(u1, 2);
    expect(u2.present.nodes[0]?.id).toBe("n3");
    expect(u2.future).toHaveLength(2);

    const u3 = undoGraphHistory(u2, 2);
    expect(u3.present.nodes[0]?.id).toBe("n2");
    // Future limitado a maxEntries = 2
    expect(u3.future).toHaveLength(2);

    const r1 = redoGraphHistory(u3, 2);
    expect(r1.present.nodes[0]?.id).toBe("n3");
    expect(r1.past).toHaveLength(1);
    expect(r1.future).toHaveLength(1);
  });

  it("suporta checkpoint de arraste e atualização de posição sem poluir o histórico", () => {
    const h0 = createGraphHistory({
      nodes: [makeNode("n1", { position: { x: 10, y: 20 } })],
      edges: [],
    });

    const hCheck = checkpointGraphHistory(h0);
    expect(hCheck.past).toHaveLength(1);

    const hMoved1 = updatePresentNodePosition(hCheck, "n1", { x: 50, y: 80 });
    const hMoved2 = updatePresentNodePosition(hMoved1, "n1", { x: 150, y: 200 });
    expect(hMoved2.past).toHaveLength(1);
    expect(hMoved2.present.nodes[0]?.position).toEqual({ x: 150, y: 200 });

    const hUndone = undoGraphHistory(hMoved2);
    expect(hUndone.present.nodes[0]?.position).toEqual({ x: 10, y: 20 });
  });
});

describe("domain/workflowEditor — detecção de alterações não salvas", () => {
  it("retorna false quando snapshot é nulo ou idêntico e true quando nome, descrição ou grafo mudam", () => {
    const wf = makeWorkflow();

    expect(
      hasWorkflowUnsavedChanges(null, {
        name: wf.name,
        description: wf.description,
        graph: cloneGraph(wf.graph),
      }),
    ).toBe(false);

    expect(
      hasWorkflowUnsavedChanges(wf, {
        name: wf.name,
        description: wf.description,
        graph: cloneGraph(wf.graph),
      }),
    ).toBe(false);

    expect(
      hasWorkflowUnsavedChanges(wf, {
        name: "Nome alterado",
        description: wf.description,
        graph: cloneGraph(wf.graph),
      }),
    ).toBe(true);

    expect(
      hasWorkflowUnsavedChanges(wf, {
        name: wf.name,
        description: "Nova descrição",
        graph: cloneGraph(wf.graph),
      }),
    ).toBe(true);

    const modifiedGraph = cloneGraph(wf.graph);
    modifiedGraph.nodes[0]!.label = "Entrada editada";
    expect(graphsEqual(wf.graph, modifiedGraph)).toBe(false);
    expect(
      hasWorkflowUnsavedChanges(wf, {
        name: wf.name,
        description: wf.description,
        graph: modifiedGraph,
      }),
    ).toBe(true);
  });
});

describe("domain/workflowEditor — montagem de ops (diffWorkflowToPatchOps e buildWorkflowDraftPatchOps)", () => {
  it("retorna lista vazia quando não há diferenças", () => {
    const wf = makeWorkflow();
    expect(diffWorkflowToPatchOps(wf, wf.name, wf.description, cloneGraph(wf.graph))).toEqual([]);
  });

  it("gera ops canônicas para metadados, remoção/adição/atualização de nós e arestas", () => {
    const wf = makeWorkflow();
    const n1Updated = makeNode("n1", { kind: "source", label: "Entrada Editada" });
    const n3Added = makeNode("n3", { kind: "terminal", label: "Fim" });
    const eAdded = makeEdge("n1", "n3", { condition: "ok" });

    const ops = diffWorkflowToPatchOps(wf, "Novo Nome", "Nova Descrição", {
      nodes: [n1Updated, n3Added],
      edges: [eAdded],
    });

    expect(ops).toEqual([
      {
        op: "update_metadata",
        changes: { name: "Novo Nome", description: "Nova Descrição" },
      },
      { op: "remove_edge", edge_id: "n1__n2" },
      { op: "remove_node", node_id: "n2" },
      {
        op: "update_node",
        node_id: "n1",
        changes: {
          kind: n1Updated.kind,
          label: n1Updated.label,
          description: n1Updated.description,
          config: n1Updated.config,
          position: n1Updated.position,
        },
      },
      { op: "add_node", node: n3Added },
      { op: "add_edge", edge: eAdded },
    ]);
  });

  it("substitui aresta modificada por remove_edge + add_edge e preserva nome salvo se rascunho vazio", () => {
    const wf = makeWorkflow();
    const updatedEdge: GraphEdge = {
      ...wf.graph.edges[0]!,
      condition: "com_divergencia",
    };

    const ops = buildWorkflowDraftPatchOps(wf, {
      name: "   ",
      description: wf.description,
      graph: {
        nodes: cloneGraph(wf.graph).nodes,
        edges: [updatedEdge],
      },
    });

    expect(ops).toEqual([
      { op: "remove_edge", edge_id: "n1__n2" },
      { op: "add_edge", edge: updatedEdge },
    ]);
  });
});

describe("domain/workflowEditor — regras auxiliares (bloqueios, contagens, proposta e remapeamento)", () => {
  it("consolida bloqueios de exclusão por status ativo e dependências do servidor sem duplicar", () => {
    const publishedWf = makeWorkflow({ status: "published" });
    const deps = computeWorkflowDeleteBlockingDependencies(publishedWf, [
      { id: "run_1", label: "Execução ativa", type: "run" },
      { id: publishedWf.id, label: "Duplicado", type: "workflow_status" },
    ]);

    expect(deps).toHaveLength(2);
    expect(deps.some((d) => d.type === "run" && d.id === "run_1")).toBe(true);

    const shadowWf = makeWorkflow({ status: "shadow" });
    const shadowDeps = computeWorkflowDeleteBlockingDependencies(shadowWf, []);
    expect(shadowDeps[0]?.label).toMatch(/Ativa em modo sombra/);

    const draftDeps = computeWorkflowDeleteBlockingDependencies(makeWorkflow(), []);
    expect(draftDeps).toEqual([]);
  });

  it("calcula contagens híbridas, aplica propostas replace/append e remapeia conexões", () => {
    const wf = makeWorkflow();
    expect(computeDraftGraphCounts(wf.graph)).toEqual({
      total: 2,
      ai: 1,
      deterministic: 1,
      edges: 1,
    });

    const proposal = {
      mode: "append" as const,
      nodes: [makeNode("n2"), makeNode("n3")],
      edges: [makeEdge("n1", "n2"), makeEdge("n2", "n3")],
    };
    const appended = applyAssistantProposalToGraph(wf.graph, proposal);
    expect(appended.nodes.map((n) => n.id)).toEqual(["n1", "n2", "n3"]);
    expect(appended.edges.map((e) => e.id)).toEqual(["n1__n2", "n2__n3"]);

    const replaced = applyAssistantProposalToGraph(wf.graph, proposal, "replace");
    expect(replaced.nodes.map((n) => n.id)).toEqual(["n2", "n3"]);

    const connections: ConnectorConnection[] = [
      {
        id: "conn_prod_1",
        organization_id: "org_test",
        connector_slug: "sap-s4hana",
        account_label: "SAP Produção",
        environment: "production",
        status: "active",
        auth_type: "oauth2",
        masked_credential_preview: "sap_***_prod",
        scopes: ["miro.read", "miro.write"],
        config_summary: { tenant: "PRD" },
        last_tested_at: "2026-11-29T10:00:00Z",
        last_test_note: "OK",
        created_at: "2026-11-01T10:00:00Z",
        usage_workflow_ids: [],
      },
    ];
    const remapped = remapGraphNodeConnections(
      wf.graph,
      { n1: "conn_prod_1", n2: "conn_unknown" },
      connections,
    );
    expect(remapped.nodes[0]?.connection_id).toBe("conn_prod_1");
    expect(remapped.nodes[0]?.config["connector"]).toBe("SAP Produção");
    expect(remapped.nodes[1]?.connection_id).toBe("conn_unknown");
    expect(remapped.nodes[1]?.config["connector"]).toBe("Motor Vértice");
  });
});
