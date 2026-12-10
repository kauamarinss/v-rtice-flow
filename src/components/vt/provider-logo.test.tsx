import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import {
  PROVIDER_MONOGRAM_FALLBACKS,
  PROVIDER_SVG_ASSETS,
  getProviderLogoPath,
} from "@/components/vt/providerLogoRegistry";
import { AI_PROVIDER_KIND_ORDER } from "@/lib/ai";
import { CONNECTOR_CATALOG } from "@/services/mock/connectorsCatalog";

describe("ProviderLogo — Biblioteca oficial local de logos (PROMPT-LV-11.5)", () => {
  it("renders official local SVG images (/brand/providers/*.svg) for AI providers and catalog connectors", () => {
    const samples: ReadonlyArray<{ key: string; name: string; expectedSrc: string }> = [
      { key: "openai", name: "OpenAI", expectedSrc: "/brand/providers/openai.svg" },
      { key: "anthropic", name: "Anthropic", expectedSrc: "/brand/providers/anthropic.svg" },
      {
        key: "google_gemini",
        name: "Google Gemini",
        expectedSrc: "/brand/providers/google_gemini.svg",
      },
      { key: "deepseek", name: "DeepSeek", expectedSrc: "/brand/providers/deepseek.svg" },
      { key: "openrouter", name: "OpenRouter", expectedSrc: "/brand/providers/openrouter.svg" },
      {
        key: "google-sheets",
        name: "Google Sheets",
        expectedSrc: "/brand/providers/google-sheets.svg",
      },
      { key: "slack", name: "Slack", expectedSrc: "/brand/providers/slack.svg" },
      { key: "sap-s4hana", name: "SAP S/4HANA", expectedSrc: "/brand/providers/sap-s4hana.svg" },
      { key: "hubspot", name: "HubSpot", expectedSrc: "/brand/providers/hubspot.svg" },
      { key: "postgresql", name: "PostgreSQL", expectedSrc: "/brand/providers/postgresql.svg" },
      { key: "shopify", name: "Shopify", expectedSrc: "/brand/providers/shopify.svg" },
    ];

    for (const sample of samples) {
      const { container, unmount } = render(
        <ProviderLogo brandKey={sample.key} name={sample.name} size="md" />,
      );
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.getAttribute("data-logo-mode")).toBe("svg");
      expect(wrapper.className).toContain("bg-vt-surface");
      expect(wrapper.className).toContain("shadow-vt-xs");

      const img = container.querySelector("img");
      expect(img).not.toBeNull();
      expect(img?.getAttribute("src")).toBe(sample.expectedSrc);
      expect(img?.getAttribute("alt")).toBe("");
      expect(img?.getAttribute("aria-hidden")).toBe("true");
      unmount();
    }
  });

  it("maps every official asset strictly to an existing, sanitized local SVG file with viewBox", () => {
    const publicRoot = resolve(process.cwd(), "public");
    const entries = Object.entries(PROVIDER_SVG_ASSETS);
    expect(entries.length).toBeGreaterThanOrEqual(35);

    for (const [slug, assetPath] of entries) {
      expect(assetPath).toMatch(/^\/brand\/providers\/[a-z0-9_-]+\.svg$/);
      expect(getProviderLogoPath(slug)).toBe(assetPath);

      const diskPath = resolve(publicRoot, assetPath.replace(/^\//, ""));
      expect(existsSync(diskPath), `Missing SVG asset on disk: ${diskPath}`).toBe(true);

      const svgContent = readFileSync(diskPath, "utf8");
      expect(svgContent.toLowerCase()).toContain("<svg");
      expect(svgContent.toLowerCase()).toContain("</svg>");
      expect(svgContent).toMatch(/viewBox\s*=\s*["'][^"']+["']/i);
      expect(svgContent).not.toMatch(/<script\b|javascript:|on\w+\s*=/i);
    }
  });

  it("renders clean corporate typographic monograms for regional brands without public official SVGs", () => {
    for (const [slug, expectedMonogram] of Object.entries(PROVIDER_MONOGRAM_FALLBACKS)) {
      const { container, unmount } = render(<ProviderLogo brandKey={slug} name={slug} size="lg" />);
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.getAttribute("data-logo-mode")).toBe("monogram");
      expect(container.querySelector("img")).toBeNull();
      expect(wrapper.textContent).toBe(expectedMonogram);
      unmount();
    }
  });

  it("renders Lucide icon fallback for generic/technical connectors and unknown future slugs", () => {
    const genericKeys = [
      "local_self_hosted",
      "custom-rest-api",
      "api-rest",
      "webhooks",
      "openapi-custom",
      "erp-wms-generico",
      "erp-generic",
      "unknown-future-connector",
    ];

    for (const key of genericKeys) {
      const { container, unmount } = render(<ProviderLogo brandKey={key} name={key} size="sm" />);
      const wrapper = container.firstElementChild as HTMLElement;
      expect(wrapper.getAttribute("data-logo-mode")).toBe("lucide");
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("svg")).not.toBeNull();
      unmount();
    }
  });

  it("falls back gracefully to Lucide icon on image load error and resets when brandKey changes", () => {
    const { container, rerender } = render(
      <ProviderLogo brandKey="openai" name="OpenAI" size="md" />,
    );

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img!);

    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute("data-logo-mode")).toBe("lucide");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).not.toBeNull();

    // Switching brandKey resets error state and loads the new official asset
    rerender(<ProviderLogo brandKey="anthropic" name="Anthropic" size="md" />);
    expect(wrapper.getAttribute("data-logo-mode")).toBe("svg");
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/brand/providers/anthropic.svg",
    );
  });

  it("supports all standardized sizes (xs, sm, md, lg) and unframed mode across full catalogs", () => {
    const { container: xsContainer } = render(
      <ProviderLogo brandKey="slack" name="Slack" size="xs" framed={false} />,
    );
    const xsEl = xsContainer.firstElementChild as HTMLElement;
    expect(xsEl.className).toContain("size-5");
    expect(xsEl.className).not.toContain("bg-vt-surface");

    const { container: lgContainer } = render(
      <ProviderLogo brandKey="slack" name="Slack" size="lg" framed />,
    );
    const lgEl = lgContainer.firstElementChild as HTMLElement;
    expect(lgEl.className).toContain("size-11");
    expect(lgEl.className).toContain("rounded-[12px]");
    expect(lgEl.className).toContain("bg-vt-surface");

    // Every connector in catalog and every AI provider kind resolves cleanly
    for (const connector of CONNECTOR_CATALOG) {
      const { container, unmount } = render(
        <ProviderLogo brandKey={connector.slug} name={connector.name} />,
      );
      expect(["svg", "monogram", "lucide"]).toContain(
        container.firstElementChild?.getAttribute("data-logo-mode"),
      );
      unmount();
    }

    for (const kind of AI_PROVIDER_KIND_ORDER) {
      const { container, unmount } = render(<ProviderLogo brandKey={kind} name={kind} />);
      expect(["svg", "lucide"]).toContain(
        container.firstElementChild?.getAttribute("data-logo-mode"),
      );
      unmount();
    }
  });
});
