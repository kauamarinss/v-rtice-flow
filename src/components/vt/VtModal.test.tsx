import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { VtModal, type VtModalSize } from "./VtModal";
import { VtButton } from "./surfaces";

function ModalHarness({
  size = "md",
  description,
  preventClose = false,
  withInitialFocus = false,
}: {
  size?: VtModalSize;
  description?: string;
  preventClose?: boolean;
  withInitialFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div>
      <button type="button" data-testid="modal-trigger" onClick={() => setOpen(true)}>
        Abrir modal
      </button>
      <VtModal
        open={open}
        onOpenChange={setOpen}
        title="Título do modal de teste"
        description={description}
        size={size}
        preventClose={preventClose}
        initialFocusRef={withInitialFocus ? inputRef : undefined}
        testId="vt-modal-under-test"
        footer={
          <VtButton variant="secondary" onClick={() => setOpen(false)}>
            Fechar
          </VtButton>
        }
      >
        <input ref={inputRef} data-testid="modal-first-input" aria-label="Campo principal" />
      </VtModal>
    </div>
  );
}

describe("LV-42 — VtModal", () => {
  it("aplica superfície opaca, mapa de tamanhos, aria-labelledby e aria-describedby", () => {
    render(<ModalHarness size="lg" description="Descrição acessível do modal" />);

    fireEvent.click(screen.getByTestId("modal-trigger"));

    const dialog = screen.getByTestId("vt-modal-under-test");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.className).toContain("vt-modal-panel");
    expect(dialog.className).toContain("vt-surface-opaque");
    expect(dialog.className).not.toContain("vt-glass");
    expect(dialog.className).toContain("w-[min(640px,calc(100vw-32px))]");

    const title = screen.getByText("Título do modal de teste");
    const desc = screen.getByText("Descrição acessível do modal");
    expect(title.id).toBeTruthy();
    expect(desc.id).toBeTruthy();
    expect(dialog.getAttribute("aria-labelledby")).toBe(title.id);
    expect(dialog.getAttribute("aria-describedby")).toBe(desc.id);
  });

  it("omite aria-describedby quando description não é informada", () => {
    render(<ModalHarness size="sm" />);
    fireEvent.click(screen.getByTestId("modal-trigger"));

    const dialog = screen.getByTestId("vt-modal-under-test");
    expect(dialog.getAttribute("aria-describedby")).toBeNull();
    expect(dialog.className).toContain("w-[min(480px,calc(100vw-32px))]");
  });

  it("direciona foco inicial para initialFocusRef, fecha com Escape e devolve foco ao gatilho", async () => {
    render(<ModalHarness withInitialFocus />);

    const trigger = screen.getByTestId("modal-trigger");
    trigger.focus();
    fireEvent.click(trigger);

    const input = await screen.findByTestId("modal-first-input");
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });

    fireEvent.keyDown(input, { key: "Escape", code: "Escape" });

    await waitFor(() => {
      expect(screen.queryByTestId("vt-modal-under-test")).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("bloqueia Escape e fechamento quando preventClose=true e dispara onSubmit quando usado como formulário", () => {
    const onOpenChange = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());

    render(
      <VtModal
        open={true}
        onOpenChange={onOpenChange}
        title="Modal em envio"
        preventClose={true}
        onSubmit={onSubmit}
        testId="submitting-modal"
        footer={
          <VtButton type="submit" variant="primary" data-testid="submit-btn">
            Salvar
          </VtButton>
        }
      >
        <p>Conteúdo</p>
      </VtModal>,
    );

    const dialog = screen.getByTestId("submitting-modal");
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("submit-btn"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
