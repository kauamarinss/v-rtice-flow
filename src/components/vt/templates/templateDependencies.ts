import type { ConnectorConnection, ConnectorDefinition } from "@/types/verticeApi";

export interface ConnectorDependencyCheck {
  slug: string;
  name: string;
  status: "connected" | "needs_reauth" | "missing";
  accountLabel: string | null;
}

export function evaluateTemplateDependencies(
  requiredSlugs: readonly string[],
  connectors: readonly ConnectorDefinition[],
  connections: readonly ConnectorConnection[],
): ConnectorDependencyCheck[] {
  const catalogBySlug = new Map(connectors.map((c) => [c.slug, c]));

  return requiredSlugs.map((slug) => {
    const def = catalogBySlug.get(slug);
    const matching = connections.filter(
      (c) => c.connector_slug === slug && c.status !== "disabled",
    );
    const active = matching.find((c) => c.status === "active");
    const reauth = matching.find(
      (c) =>
        c.status === "needs_reauth" ||
        c.status === "expired" ||
        c.status === "pending_authorization",
    );

    if (active) {
      return {
        slug,
        name: def?.name ?? slug,
        status: "connected",
        accountLabel: active.account_label,
      };
    }
    if (reauth) {
      return {
        slug,
        name: def?.name ?? slug,
        status: "needs_reauth",
        accountLabel: reauth.account_label,
      };
    }
    return {
      slug,
      name: def?.name ?? slug,
      status: "missing",
      accountLabel: null,
    };
  });
}
