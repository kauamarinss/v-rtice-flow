import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDeleteModal } from "./ConfirmDeleteModal";

describe("LV-26A — ConfirmDeleteModal", () => {
  it("renderiza modal 100% opaco com entidade, código, avisos e erro", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <ConfirmDeleteModal
        open={true}
        onClose={onClose}
        onConfirm={onConfirm}
        title="Excluir automação"
        description="Esta ação remove o rascunho da automação da lista ativa."
        entityName="Auditoria 3-Way Match"
        entityCode="AUTO-01"
        warnings={[
          "As integrações vinculadas permanecem ativas para outros fluxos.",
          "Esta ação não pode ser desfeita após a confirmação.",
        ]}
        errorMessage="Falha temporária ao processar a exclusão."
      />,
    );

    const modal = screen.getByTestId("confirm-delete-modal");
    expect(modal.className).toContain("vt-surface-opaque");
    expect(modal.className).not.toContain("vt-glass");

    expect(screen.getByText("Excluir automação")).toBeTruthy();
    expect(screen.getByText("Auditoria 3-Way Match")).toBeTruthy();
    expect(screen.getByText("AUTO-01")).toBeTruthy();
    expect(screen.getByTestId("confirm-delete-warnings")).toBeTruthy();
    expect(screen.getByTestId("confirm-delete-error").textContent).toContain(
      "Falha temporária ao processar a exclusão.",
    );

    const confirmBtn = screen.getByTestId("confirm-delete-confirm-btn") as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("mantém botão destrutivo desabilitado quando blockingDependencies não está vazio", () => {
    const onConfirm = vi.fn();

    render(
      <ConfirmDeleteModal
        open={true}
        onClose={vi.fn()}
        onConfirm={onConfirm}
        title="Excluir agente de IA"
        description="Remova o agente das automações antes de excluir."
        entityName="Analista Fiscal de Divergências"
        entityCode="AGT-01"
        blockingDependencies={[
          { id: "wf_auto_01", label: "AUTO-01 · Auditoria 3-Way Match", type: "workflow" },
          { id: "wf_auto_02", label: "AUTO-02 · Reposição Curva A", type: "workflow" },
        ]}
      />,
    );

    const blockingList = screen.getByTestId("confirm-delete-blocking-list");
    expect(blockingList.textContent).toContain("AUTO-01 · Auditoria 3-Way Match");
    expect(blockingList.textContent).toContain("AUTO-02 · Reposição Curva A");

    const confirmBtn = screen.getByTestId("confirm-delete-confirm-btn") as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);
    fireEvent.click(confirmBtn);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("exige correspondência exata em requireTypedConfirmation e reseta o campo ao fechar e reabrir", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    const baseProps = {
      onClose,
      onConfirm,
      title: "Excluir organização",
      description: "A organização será marcada como excluída (soft delete).",
      entityName: "Contabilidade Prisma Ltda.",
      entityCode: "prisma-contabil",
      requireTypedConfirmation: "prisma-contabil",
      confirmLabel: "Confirmar exclusão da empresa",
    };

    const { rerender } = render(<ConfirmDeleteModal open={true} {...baseProps} />);

    const input = screen.getByTestId("confirm-delete-typed-input") as HTMLInputElement;
    const confirmBtn = screen.getByTestId("confirm-delete-confirm-btn") as HTMLButtonElement;

    // Inicialmente desabilitado
    expect(confirmBtn.disabled).toBe(true);

    // Texto parcial ou com caixa diferente mantém desabilitado
    fireEvent.change(input, { target: { value: "prisma-contabi" } });
    expect(confirmBtn.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "PRISMA-CONTABIL" } });
    expect(confirmBtn.disabled).toBe(true);

    // Texto exato habilita
    fireEvent.change(input, { target: { value: "prisma-contabil" } });
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Fechar e reabrir limpa o texto digitado
    rerender(<ConfirmDeleteModal open={false} {...baseProps} />);
    rerender(<ConfirmDeleteModal open={true} {...baseProps} />);

    const reopenedInput = screen.getByTestId("confirm-delete-typed-input") as HTMLInputElement;
    const reopenedConfirmBtn = screen.getByTestId(
      "confirm-delete-confirm-btn",
    ) as HTMLButtonElement;
    expect(reopenedInput.value).toBe("");
    expect(reopenedConfirmBtn.disabled).toBe(true);
  });

  it("suporta mode='archive' e bloqueia fechamento/ações enquanto isPending=true", () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmDeleteModal
        open={true}
        onClose={onClose}
        onConfirm={onConfirm}
        isPending={true}
        mode="archive"
        title="Arquivar e remover automação"
        description="O histórico de execuções em /runs será preservado."
        entityName="Auditoria 3-Way Match"
        entityCode="AUTO-01"
      />,
    );

    const cancelBtn = screen.getByTestId("confirm-delete-cancel-btn") as HTMLButtonElement;
    const confirmBtn = screen.getByTestId("confirm-delete-confirm-btn") as HTMLButtonElement;
    expect(cancelBtn.disabled).toBe(true);
    expect(confirmBtn.disabled).toBe(true);
    expect(confirmBtn.textContent).toContain("Arquivar registro");
    fireEvent.click(cancelBtn);
    expect(onClose).not.toHaveBeenCalled();
  });
});
