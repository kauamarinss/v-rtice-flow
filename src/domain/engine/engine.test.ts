import { describe, expect, it } from "vitest";
import type { GraphNode, WorkflowGraph } from "@/types/verticeApi";
import { validateGraph } from "./compiler";
import { compareExactDecimals, parseExactDecimal } from "./conditions";
import {
  computeRetryBackoffSeconds,
  resolveDefaultRetryMaxAttempts,
  resolveDefaultTimeoutSeconds,
} from "./executableSubtypes";
import { redactSecretsInJson, SECRET_MASK } from "./expressions";
import { validateNodeConfig } from "./nodeConfigSchemas";
import { simulate } from "./simulate";

function makeNode(
  id: string,
  subtype: string,
  category: GraphNode["category"],
  kind: GraphNode["kind"],
  config: GraphNode["config"] = {},
): GraphNode {
  return {
    id,
    kind,
    label: id,
    position: { x: 0, y: 0 },
    config,
    ...(category !== undefined ? { category } : {}),
    subtype,
  };
}

describe("Motor de Execução — Regras complementares de domínio", () => {
  it("calcula backoff exponencial em segundos inteiros com teto de 300s", () => {
    expect(computeRetryBackoffSeconds(2, 1)).toBe(2);
    expect(computeRetryBackoffSeconds(2, 2)).toBe(4);
    expect(computeRetryBackoffSeconds(2, 3)).toBe(8);
    expect(computeRetryBackoffSeconds(60, 4)).toBe(300);
    expect(computeRetryBackoffSeconds(0, 1)).toBe(1);
    expect(computeRetryBackoffSeconds(500, 1)).toBe(300);
  });

  it("aplica padrões normativos de retry_max_attempts e timeout_seconds por tipo de nó", () => {
    const writeHttp = makeNode("h1", "action_http", "action", "action", {
      http_method: "POST",
      http_url: "https://api.example.com/v1/orders",
    });
    const readHttp = makeNode("h2", "action_http", "action", "action", {
      http_method: "GET",
      http_url: "https://api.example.com/v1/orders",
    });
    const aiNode = makeNode("a1", "ai_analyze", "ai", "ai_agent", {});
    const logicNode = makeNode("l1", "logic_wait", "logic", "deterministic", {
      wait_duration: 10,
      wait_unit: "segundos",
    });

    expect(resolveDefaultRetryMaxAttempts(writeHttp)).toBe(0);
    expect(resolveDefaultRetryMaxAttempts(readHttp)).toBe(2);
    expect(resolveDefaultRetryMaxAttempts(aiNode)).toBe(2);
    expect(resolveDefaultRetryMaxAttempts(logicNode)).toBe(0);

    expect(resolveDefaultTimeoutSeconds(logicNode)).toBe(10);
    expect(resolveDefaultTimeoutSeconds(writeHttp)).toBe(30);
    expect(resolveDefaultTimeoutSeconds(aiNode)).toBe(120);

    const cappedTimeoutNode = makeNode("a2", "ai_analyze", "ai", "ai_agent", {
      timeout_seconds: 999,
    });
    expect(resolveDefaultTimeoutSeconds(cappedTimeoutNode)).toBe(300);
  });

  it("compara decimais exatos sem perda de precisão (incluindo notação científica e negativos)", () => {
    const a = parseExactDecimal("0.10000000000000000001")!;
    const b = parseExactDecimal("0.10000000000000000002")!;
    expect(compareExactDecimals(a, b)).toBe(-1);

    const zeroPos = parseExactDecimal("+0.00")!;
    const zeroNeg = parseExactDecimal("-0.000")!;
    expect(compareExactDecimals(zeroPos, zeroNeg)).toBe(0);

    const sci = parseExactDecimal(1e-6)!;
    const dec = parseExactDecimal("0.000001")!;
    expect(compareExactDecimals(sci, dec)).toBe(0);
  });

  it("mascara recursivamente segredos em strings, arrays e objetos aninhados", () => {
    const redacted = redactSecretsInJson(
      {
        header: "Bearer top_secret_value",
        items: ["ok", "prefix-top_secret_value-suffix"],
        nested: { token: "top_secret_value" },
      },
      ["top_secret_value"],
    );

    expect(redacted).toEqual({
      header: `Bearer ${SECRET_MASK}`,
      items: ["ok", `prefix-${SECRET_MASK}-suffix`],
      nested: { token: SECRET_MASK },
    });
  });

  it("valida schemas de config de nós v1 rejeitando limites fora do intervalo", () => {
    const badRetry = makeNode("n1", "action_http", "action", "action", {
      http_method: "GET",
      http_url: "https://api.example.com/ok",
      retry_max_attempts: 9,
    });
    expect(validateNodeConfig(badRetry).ok).toBe(false);

    const badTimeout = makeNode("n2", "logic_wait", "logic", "deterministic", {
      wait_duration: 10,
      wait_unit: "segundos",
      timeout_seconds: 301,
    });
    expect(validateNodeConfig(badTimeout).ok).toBe(false);

    const badVar = makeNode("n3", "data_variable", "data", "deterministic", {
      variable_name: "123-invalido",
      variable_expression: "ok",
    });
    expect(validateNodeConfig(badVar).ok).toBe(false);
  });

  it("executa retry transitório idempotente, logic_error_handler e pausa waiting_approval em produção", () => {
    const retryGraph: WorkflowGraph = {
      nodes: [
        makeNode("trg", "trigger_manual", "trigger", "source"),
        makeNode("get_api", "action_http", "action", "action", {
          http_method: "GET",
          http_url: "https://api.example.com/status",
          retry_max_attempts: 2,
        }),
        makeNode("done", "gov_terminal", "governance", "terminal"),
      ],
      edges: [
        { id: "e1", source: "trg", target: "get_api" },
        { id: "e2", source: "get_api", target: "done" },
      ],
    };

    const retryRes = simulate(retryGraph, {
      mode: "production",
      injectedFailures: {
        get_api: {
          error_code: "UPSTREAM_503",
          error_message: "Indisponível temporariamente",
          transient_failures: 2,
        },
      },
    });
    expect(retryRes.status).toBe("succeeded");
    expect(retryRes.steps.find((s) => s.node_id === "get_api")?.attempt).toBe(3);

    const errorHandlerGraph: WorkflowGraph = {
      nodes: [
        makeNode("trg", "trigger_manual", "trigger", "source"),
        makeNode("step_fail", "data_map", "data", "deterministic", {
          failure_mode: "quarantine",
          quarantine_port: true,
        }),
        makeNode("handler", "logic_error_handler", "logic", "deterministic", {
          fallback_action: "quarantine_and_notify",
        }),
        makeNode("end_q", "gov_terminal", "governance", "terminal", {
          final_outcome: "quarantined",
        }),
        makeNode("end_ok", "gov_terminal", "governance", "terminal", { final_outcome: "ok" }),
      ],
      edges: [
        { id: "e1", source: "trg", target: "step_fail" },
        { id: "e2", source: "step_fail", target: "handler", condition: "quarantined" },
        { id: "e3", source: "step_fail", target: "end_ok" },
        { id: "e4", source: "handler", target: "end_q", condition: "quarantined" },
      ],
    };

    expect(validateGraph(errorHandlerGraph, { targetStatus: "published" })).toEqual([]);
    const errRes = simulate(errorHandlerGraph, {
      mode: "simulation",
      injectedFailures: {
        step_fail: { error_code: "SCHEMA_MISMATCH", error_message: "Campo obrigatório ausente" },
      },
    });
    expect(errRes.status).toBe("succeeded");
    expect(errRes.node_statuses["end_ok"]).toBe("skipped");
    expect(errRes.node_statuses["end_q"]).toBe("succeeded");
    expect(errRes.taken_ports["handler"]).toBe("quarantined");

    const prodApprovalGraph: WorkflowGraph = {
      nodes: [
        makeNode("trg", "trigger_manual", "trigger", "source"),
        makeNode("apr", "gov_approval", "governance", "approval", { sla_hours: 12 }),
        makeNode("done", "gov_terminal", "governance", "terminal"),
      ],
      edges: [
        { id: "e1", source: "trg", target: "apr" },
        { id: "e2", source: "apr", target: "done", condition: "approved" },
      ],
    };

    const paused = simulate(prodApprovalGraph, { mode: "production" });
    expect(paused.status).toBe("waiting_approval");
    expect(paused.node_statuses["apr"]).toBe("waiting_approval");
  });
});
