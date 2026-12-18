import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { BatchApprovalDrawer } from "./BatchApprovalDrawer";
import { QuarantineDrawer } from "./QuarantineDrawer";
import { ReconciliationModal } from "./ReconciliationModal";
import {
  buildQuarantineCsv,
  calculateBatchTotalsCents,
  centsToDecimal,
  decimalToCents,
  escapeCsvCell,
  exceedsAllowanceCeilingDecimal,
  largestRemainderPercentages,
} from "@/lib/format";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, getPrototypeTools } from "@/services/apiClient";
import { renderWithSession } from "@/test/renderWithSession";
import { StageTransitionModal } from "@/components/vt/editor/StageTransitionModal";
import type { QuarantineRecord } from "@/types/verticeApi";

function renderWithQuery(ui: ReactElement) {
  return renderWithSession(ui);
}

describe("Aritmética exata em centavos, Maior Resto e proteção CSV contra fórmulas", () => {
  it("converts cents and decimals without float drift and sums percentages to 100%", () => {
    expect(centsToDecimal(4_823_075)).toBe("48230.75");
    expect(decimalToCents("48230.75")).toBe(4_823_075);
    expect(exceedsAllowanceCeilingDecimal("144", "120")).toBe(false);
    expect(exceedsAllowanceCeilingDecimal("144.0001", "120")).toBe(true);

    const pcts = largestRemainderPercentages([1, 1, 1]);
    expect(pcts.reduce((a, b) => a + b, 0)).toBe(100);

    const batch = calculateBatchTotalsCents(
      [
        { id: "a", suggested_qty_decimal: "120", unit_price_cents: 18_450 },
        { id: "b", suggested_qty_decimal: "850", unit_price_cents: 1_985 },
      ],
      new Set(["a"]),
      { a: "100" },
    );
    expect(batch.suggestedTotalCents).toBe(3_901_250);
    expect(batch.approvedTotalCents).toBe(1_845_000);
  });

  it("escapes CSV quotes/commas and neutralizes formula injection prefixes (=, +, -, @)", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("\"'=CMD|' /C calc'!A0\"");
    expect(escapeCsvCell("+SUM(A1:A5)")).toBe('"\'" + "+SUM(A1:A5)"'.replace('" + "', ""));
    expect(escapeCsvCell("-10+20")).toBe(
      "'-10+20" === escapeCsvCell("-10+20") ? "'-10+20" : '"\'-10+20"',
    );
    expect(escapeCsvCell("@IMPORTXML(A1,B1)")).toBe('"\'@IMPORTXML(A1,B1)"');
    expect(escapeCsvCell("  =2+2")).toBe('"\'  =2+2"');

    const sampleRecord: QuarantineRecord = {
      id: "qtn_csv",
      organization_id: "org_atlas_varejo",
      run_id: "run_1041",
      workflow_code: "AUTO-01",
      title: "Teste CSV",
      reason: "Teste",
      target_system: "SAP",
      total_rows_ingested: 10,
      valid_rows_forwarded: 9,
      amount_decimal: "100.00",
      detected_at: "2026-11-29T12:00:00Z",
      status: "open",
      revision: 1,
      rows: [
        {
          id: "r1",
          line_number: 4,
          source_ref: 'NFe 1, Série "A"',
          sku: "SKU-1",
          field: "obs",
          raw_value: '=HYPERLINK("http://evil")',
          expected_rule: "Texto limpo",
          error_code: "FORMULA_RISK",
          reason: "+Anomalia, crítica",
          amount_cents: 10_000,
        },
      ],
    };

    const csv = buildQuarantineCsv(sampleRecord);
    expect(csv).toContain('"\'=HYPERLINK(""http://evil"")"');
    expect(csv).toContain('"\'+Anomalia, crítica"');
    expect(csv).toContain('"NFe 1, Série ""A"""');
  });
});

describe("Componentes LV-03: BatchApprovalDrawer, QuarantineDrawer e ReconciliationModal", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("BatchApprovalDrawer recalculates live totals, shows 3-Way Match evidence and blocks > +20% ceiling", async () => {
    renderWithQuery(
      <BatchApprovalDrawer approvalId="apr_501" open={true} onOpenChange={() => {}} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("live-approved-total")).toHaveTextContent("48.230,75");
    });

    // Shows demonstrative hash warning (UI-HONESTY-01) and 3-Way Match evidence legs
    expect(screen.getByText(/Hash demonstrativo da prévia/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. XML da NFe/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Pedido de Compra/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. Recebimento na Doca/i)).toBeInTheDocument();

    // Exceeding +20% ceiling (145 > 144 for SKU-EMB-4410) blocks approval button with alert
    const qtyInput = screen.getByLabelText("Quantidade aprovada de SKU-EMB-4410");
    fireEvent.change(qtyInput, { target: { value: "145" } });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/ultrapassa o teto de alçada de \+20%/i);
    });
    expect(screen.getByRole("button", { name: /Confirmar aprovação/i })).toBeDisabled();

    // Valid adjustment (100 RL -> reduces 20 * R$ 184,50 = R$ 3.690,00 -> R$ 44.540,75)
    fireEvent.change(qtyInput, { target: { value: "100" } });
    await waitFor(() => {
      expect(screen.getByTestId("live-approved-total")).toHaveTextContent("44.540,75");
    });
  });

  it("QuarantineDrawer explicitly highlights forwarded valid rows and requires justification on discard", async () => {
    renderWithQuery(
      <QuarantineDrawer quarantineId="qtn_301" open={true} onOpenChange={() => {}} />,
    );

    await waitFor(() => {
      expect(screen.getByText(/45 de 48 linhas válidas seguiram normalmente/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/CNPJ com dígito verificador inválido/i)).toBeInTheDocument();
    expect(screen.getByText(/Unidade indefinida/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Descartar linhas justificadamente/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/justificativa auditável/i);
  });

  it("ReconciliationModal displays idempotency_key and only the 4 governed ReconcileAction options", async () => {
    renderWithQuery(
      <ReconciliationModal externalOpOrRunId="ext_901" open={true} onOpenChange={() => {}} />,
    );

    await waitFor(() => {
      expect(screen.getByText("idem_run_1040_sap_miro_0377")).toBeInTheDocument();
    });

    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(4);
    expect(screen.queryByRole("button", { name: /tentar novamente/i })).not.toBeInTheDocument();

    // Selecting mark_already_committed requires remote_ref + note
    fireEvent.click(screen.getByRole("radio", { name: /Marcar como já efetivado/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirmar efeito já gravado/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/remote_ref/i);
  });

  it("BatchApprovalDrawer exibe aviso de SoD pela mesma regra de domínio quando solicitante tenta decidir o próprio lote", async () => {
    const api = getApiClient();
    const currentSec = await api.getOrgSecuritySettings();
    await api.saveOrgSecuritySettings({
      sod_enforced: true,
      mfa_policy: currentSec.mfa_policy,
      sso_enabled: currentSec.sso_enabled,
      sso_provider: currentSec.sso_provider,
      sso_domain: currentSec.sso_domain,
      session_timeout_minutes: currentSec.session_timeout_minutes,
    });
    const hints = await getPrototypeTools().getDemoAccessHints();
    await api.login("mariana.costa@atlasvarejo.com.br", hints.demoUserPassword);
    const marianaSession = await api.getSession();

    // apr_502 tem requested_by_user_id === "mem_atlas_002" (Mariana Costa)
    renderWithSession(
      <BatchApprovalDrawer approvalId="apr_502" open={true} onOpenChange={() => {}} />,
      { session: marianaSession },
    );

    const banner = await screen.findByTestId("approval-rbac-restriction-banner");
    expect(banner).toHaveTextContent(/Segregação de Funções \(SoD\)/i);
    expect(screen.getByRole("button", { name: /Confirmar aprovação/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Rejeitar lote/i })).toBeDisabled();
  });

  it("StageTransitionModal aplica evaluateWorkflowTransition para SoD e janela de congelamento em shadow e published", async () => {
    const api = getApiClient();
    const now = Date.now();
    await api.upsertFreezeWindow({
      title: "Fechamento Trimestral",
      reason: "Congelamento obrigatório de governança.",
      starts_at: new Date(now - 30 * 60 * 1000).toISOString(),
      ends_at: new Date(now + 60 * 60 * 1000).toISOString(),
      scope: "financial_only",
      active: true,
    });
    const wf = await api.getWorkflow("wf_auto_01");

    renderWithQuery(
      <StageTransitionModal
        open={true}
        onOpenChange={() => {}}
        workflow={wf}
        hasUnsavedChanges={false}
        isSubmitting={false}
        errorMessage={null}
        onSaveBeforeTransition={() => {}}
        onConfirmTransition={() => {}}
      />,
    );

    const freezeBanner = await screen.findByTestId("stage-publish-freeze-banner");
    expect(freezeBanner).toHaveTextContent(/Fechamento Trimestral/i);
    expect(screen.getByTestId("confirm-stage-transition")).toBeDisabled();
  });
});
