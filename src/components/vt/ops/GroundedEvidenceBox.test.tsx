import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GroundedEvidenceBox } from "./GroundedEvidenceBox";
import type { ApprovalBatchItem } from "@/types/verticeApi";

describe("LV-63 — GroundedEvidenceBox com variante generic", () => {
  it("renderiza campos genéricos formatados (money_cents, decimal, date, code, text), resumo e fontes", () => {
    const item: ApprovalBatchItem = {
      id: "item_gen_1",
      sku: "DOC-2026-01",
      description: "Reembolso corporativo fora da política padrão",
      unit: "UN",
      suggested_qty_decimal: "1",
      approved_qty_decimal: "1",
      unit_price_cents: 125_000,
      selected: true,
      evidence: {
        kind: "generic",
        divergence_summary: "Valor acima do limite automático de R$ 1.000,00.",
        fields: [
          { label: "Valor solicitado", value: "125000", format: "money_cents" },
          { label: "Quantidade", value: "2.5", format: "decimal" },
          { label: "Data do documento", value: "2026-11-29T14:30:00Z", format: "date" },
          { label: "Protocolo ERP", value: "REQ-99812", format: "code" },
          { label: "Centro de custo", value: "Operações Sul", format: "text" },
        ],
        sources: [
          { label: "Portal de Despesas", ref: "EXP-2026-8841" },
          { label: "Política Interna v4" },
        ],
      },
    };

    render(<GroundedEvidenceBox item={item} />);

    expect(screen.getByTestId("generic-evidence-box")).toBeTruthy();
    expect(screen.getByText(/Evidência estruturada/)).toBeTruthy();
    expect(screen.getByText("Valor acima do limite automático de R$ 1.000,00.")).toBeTruthy();
    expect(screen.getByText("Valor solicitado")).toBeTruthy();
    expect(screen.getByText(/1\.250,00/)).toBeTruthy();
    expect(screen.getByText("2,5")).toBeTruthy();
    expect(screen.getByText("REQ-99812")).toBeTruthy();
    expect(screen.getByText("Operações Sul")).toBeTruthy();
    expect(screen.getByText("Portal de Despesas")).toBeTruthy();
    expect(screen.getByText("EXP-2026-8841")).toBeTruthy();
    expect(screen.getByText("Política Interna v4")).toBeTruthy();
  });

  it("renderiza corretamente quando divergence_summary e sources são omitidos", () => {
    const item: ApprovalBatchItem = {
      id: "item_gen_2",
      sku: "DOC-2026-02",
      description: "Liberação simples",
      unit: "UN",
      suggested_qty_decimal: "1",
      approved_qty_decimal: "1",
      unit_price_cents: 50_000,
      selected: true,
      evidence: {
        kind: "generic",
        fields: [{ label: "Solicitante", value: "Equipe Comercial" }],
      },
    };

    render(<GroundedEvidenceBox item={item} />);

    expect(screen.getByTestId("generic-evidence-box")).toBeTruthy();
    expect(screen.getByText("Equipe Comercial")).toBeTruthy();
    expect(screen.queryByText("Fontes auditáveis")).toBeNull();
  });
});
