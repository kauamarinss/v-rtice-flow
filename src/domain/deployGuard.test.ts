import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MockProductionBlockedView } from "@/components/vt/MockProductionBlockedView";
import { isMockBlocked } from "./deployGuard";

describe("isMockBlocked", () => {
  const cases: ReadonlyArray<{
    isProduction: boolean;
    isMockMode: boolean;
    allowMockInProduction: boolean;
    expected: boolean;
  }> = [
    { isProduction: false, isMockMode: false, allowMockInProduction: false, expected: false },
    { isProduction: false, isMockMode: false, allowMockInProduction: true, expected: false },
    { isProduction: false, isMockMode: true, allowMockInProduction: false, expected: false },
    { isProduction: false, isMockMode: true, allowMockInProduction: true, expected: false },
    { isProduction: true, isMockMode: false, allowMockInProduction: false, expected: false },
    { isProduction: true, isMockMode: false, allowMockInProduction: true, expected: false },
    { isProduction: true, isMockMode: true, allowMockInProduction: false, expected: true },
    { isProduction: true, isMockMode: true, allowMockInProduction: true, expected: false },
  ];

  it.each(cases)(
    "retorna $expected para isProduction=$isProduction, isMockMode=$isMockMode, allowMockInProduction=$allowMockInProduction",
    ({ isProduction, isMockMode, allowMockInProduction, expected }) => {
      expect(
        isMockBlocked({
          isProduction,
          isMockMode,
          allowMockInProduction,
        }),
      ).toBe(expected);
    },
  );
});

describe("MockProductionBlockedView", () => {
  it("renderiza a superfície opaca explicando como configurar produção ou demonstração", () => {
    render(createElement(MockProductionBlockedView));

    const container = screen.getByTestId("mock-production-blocked-view");
    expect(container).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveClass("vt-surface-opaque");
    expect(screen.getByAltText("Vértice")).toBeInTheDocument();
    expect(
      screen.getByText(/Este build de produção está em modo de demonstração sem autorização\./),
    ).toBeInTheDocument();
    expect(screen.getByText("VITE_USE_MOCK_API=false")).toBeInTheDocument();
    expect(screen.getByText("VITE_API_BASE_URL")).toBeInTheDocument();
    expect(screen.getByText("VITE_ALLOW_MOCK_IN_PRODUCTION=true")).toBeInTheDocument();
  });
});
