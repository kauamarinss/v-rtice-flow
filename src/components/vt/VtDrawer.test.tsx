import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import { VtDrawer, type VtDrawerSize } from "./VtDrawer";
import { VtButton } from "./surfaces";

function DrawerHarness({
  size = "lg",
  description,
  withResize = false,
  floating = false,
  withInitialFocus = false,
}: {
  size?: VtDrawerSize;
  description?: string;
  withResize?: boolean;
  floating?: boolean;
  withInitialFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resizable = useResizableDrawer({
    defaultWidth: 640,
    minWidth: 420,
    maxWidth: 1000,
    enabled: withResize,
  });

  return (
    <div>
      <button type="button" data-testid="drawer-trigger" onClick={() => setOpen(true)}>
        Abrir drawer
      </button>
      <VtDrawer
        open={open}
        onOpenChange={setOpen}
        title="Painel lateral de teste"
        description={description}
        size={size}
        resizable={withResize ? resizable : undefined}
        floating={floating}
        initialFocusRef={withInitialFocus ? inputRef : undefined}
        testId="vt-drawer-under-test"
        footer={
          <VtButton variant="secondary" onClick={() => setOpen(false)}>
            Concluir
          </VtButton>
        }
      >
        <input ref={inputRef} data-testid="drawer-first-input" aria-label="Campo do drawer" />
      </VtDrawer>
    </div>
  );
}

describe("LV-42 — VtDrawer", () => {
  it("renderiza painel lateral opaco com aria-labelledby, aria-describedby e largura por tamanho", () => {
    render(<DrawerHarness size="md" description="Descrição do painel lateral" />);

    fireEvent.click(screen.getByTestId("drawer-trigger"));

    const drawer = screen.getByTestId("vt-drawer-under-test");
    expect(drawer.getAttribute("role")).toBe("dialog");
    expect(drawer.className).toContain("vt-drawer-panel");
    expect(drawer.className).toContain("vt-surface-opaque");
    expect(drawer.className).not.toContain("vt-glass");
    expect(drawer.className).toContain("w-[min(560px,100vw)]");

    const title = screen.getByText("Painel lateral de teste");
    const desc = screen.getByText("Descrição do painel lateral");
    expect(title.id).toBeTruthy();
    expect(desc.id).toBeTruthy();
    expect(drawer.getAttribute("aria-labelledby")).toBe(title.id);
    expect(drawer.getAttribute("aria-describedby")).toBe(desc.id);
  });

  it("direciona foco inicial para initialFocusRef, fecha com Escape e devolve foco ao gatilho", async () => {
    render(<DrawerHarness withInitialFocus />);

    const trigger = screen.getByTestId("drawer-trigger");
    trigger.focus();
    fireEvent.click(trigger);

    const input = await screen.findByTestId("drawer-first-input");
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });

    fireEvent.keyDown(input, { key: "Escape", code: "Escape" });

    await waitFor(() => {
      expect(screen.queryByTestId("vt-drawer-under-test")).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("integra useResizableDrawer com largura controlada e alça acessível", () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 1440,
    });
    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMediaMock);

    try {
      render(<DrawerHarness withResize floating />);
      fireEvent.click(screen.getByTestId("drawer-trigger"));

      const drawer = screen.getByTestId("vt-drawer-under-test");
      expect(drawer.style.width).toBe("640px");
      expect(drawer.className).toContain("rounded-modal");

      const handle = screen.getByTestId("drawer-resize-handle");
      expect(handle.getAttribute("role")).toBe("separator");
      expect(handle.getAttribute("aria-valuenow")).toBe("640");

      fireEvent.keyDown(handle, { key: "ArrowLeft" });
      expect(drawer.style.width).toBe("664px");

      fireEvent.keyDown(handle, { key: "Home" });
      expect(drawer.style.width).toBe("640px");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
