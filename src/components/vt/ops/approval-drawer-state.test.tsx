import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { BatchApprovalDrawer } from "@/components/vt/ops/BatchApprovalDrawer";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { renderWithSession } from "@/test/renderWithSession";

describe("Operações — Reset de Estado ao Alternar Lote no BatchApprovalDrawer", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
    resetApiClientForTests();
  });

  it("A20: trocar approvalId em BatchApprovalDrawer atualiza estado e limpa justificativa para o novo item", async () => {
    const [apr501, apr502] = await Promise.all([
      getApiClient().getApproval("apr_501"),
      getApiClient().getApproval("apr_502"),
    ]);

    function DrawerSwitchHarness() {
      const [currentId, setCurrentId] = useState<string>("apr_501");
      return (
        <div>
          <button
            type="button"
            data-testid="switch-approval-btn"
            onClick={() => setCurrentId("apr_502")}
          >
            Trocar lote
          </button>
          <BatchApprovalDrawer approvalId={currentId} open={true} onOpenChange={() => {}} />
        </div>
      );
    }

    renderWithSession(<DrawerSwitchHarness />);

    expect(await screen.findByText(apr501.title)).toBeInTheDocument();
    const justificationInput = screen.getByLabelText(
      /Justificativa auditável da decisão/i,
    ) as HTMLTextAreaElement;
    fireEvent.change(justificationInput, {
      target: { value: "Justificativa temporária do lote apr_501" },
    });
    expect(justificationInput.value).toBe("Justificativa temporária do lote apr_501");

    // Troca para o segundo lote mantendo o drawer aberto
    fireEvent.click(screen.getByTestId("switch-approval-btn"));

    expect(await screen.findByText(apr502.title)).toBeInTheDocument();
    await waitFor(() => {
      const updatedInput = screen.getByLabelText(
        /Justificativa auditável da decisão/i,
      ) as HTMLTextAreaElement;
      expect(updatedInput.value).toBe("");
    });
  });
});
