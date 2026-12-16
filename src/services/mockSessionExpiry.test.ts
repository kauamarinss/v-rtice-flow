import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getApiClient, resetApiClientForTests } from "@/services/apiClient";
import { MockVerticeApiClient } from "@/services/mockVerticeApiClient";

describe("LV-52 (B02) — Expiração deslizante e renovação de sessão no Mock", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T10:00:00.000Z"));
    window.localStorage.clear();
    resetApiClientForTests();
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetApiClientForTests();
  });

  it("preenche expires_at = agora + session_timeout_minutes em login, aceite de convite e getSession autenticada", async () => {
    // 1. Configura session_timeout_minutes = 30 na organização ativa (Atlas Varejo)
    const currentSettings = await api.getOrgSecuritySettings();
    await api.saveOrgSecuritySettings({
      sod_enforced: currentSettings.sod_enforced,
      mfa_policy: currentSettings.mfa_policy,
      sso_enabled: currentSettings.sso_enabled,
      sso_provider: currentSettings.sso_provider,
      sso_domain: currentSettings.sso_domain,
      session_timeout_minutes: 30,
    });

    // 2. Login às 10:05 → expires_at = 10:35
    vi.setSystemTime(new Date("2026-12-16T10:05:00.000Z"));
    const loggedIn = await api.login("mariana.costa@atlasvarejo.com.br", "Vertice2026");
    expect(loggedIn.status).toBe("authenticated");
    if (loggedIn.status !== "authenticated") throw new Error("Expected authenticated login");
    expect(loggedIn.session.authenticated).toBe(true);
    expect(loggedIn.session.expires_at).toBe("2026-12-16T10:35:00.000Z");

    // 3. getSession autenticada às 10:15 renova para 10:45
    vi.setSystemTime(new Date("2026-12-16T10:15:00.000Z"));
    const fetched = await api.getSession();
    expect(fetched.authenticated).toBe(true);
    if (!fetched.authenticated) throw new Error("Expected authenticated session");
    expect(fetched.expires_at).toBe("2026-12-16T10:45:00.000Z");

    // 4. Aceite de convite às 10:20 → expires_at = 10:50
    await api.logout();
    vi.setSystemTime(new Date("2026-12-16T10:20:00.000Z"));
    const accepted = await api.acceptInvite("atlas-camila-2026", {
      name: "Camila Nogueira",
      email: "camila.nogueira@atlasvarejo.com.br",
      password: "Convite2026",
    });
    expect(accepted.authenticated).toBe(true);
    if (!accepted.authenticated) throw new Error("Expected authenticated session");
    expect(accepted.expires_at).toBe("2026-12-16T10:50:00.000Z");
  });

  it("aplica expiração deslizante em chamadas privadas e lança 401 UNAUTHORIZED (tornando anônima) após o prazo", async () => {
    // Configura timeout mínimo (15 min) na organização ativa
    const sec = await api.getOrgSecuritySettings();
    await api.saveOrgSecuritySettings({
      sod_enforced: sec.sod_enforced,
      mfa_policy: sec.mfa_policy,
      sso_enabled: sec.sso_enabled,
      sso_provider: sec.sso_provider,
      sso_domain: sec.sso_domain,
      session_timeout_minutes: 15,
    });

    // Login às 10:00 → expira às 10:15
    vi.setSystemTime(new Date("2026-12-16T10:00:00.000Z"));
    const login0 = await api.login("mariana.costa@atlasvarejo.com.br", "Vertice2026");
    expect(login0.status).toBe("authenticated");
    if (login0.status !== "authenticated") throw new Error("Expected authenticated login");
    expect(login0.session.expires_at).toBe("2026-12-16T10:15:00.000Z");

    // Chamada privada às 10:10 (ainda dentro do prazo) desliza expires_at para 10:25
    vi.setSystemTime(new Date("2026-12-16T10:10:00.000Z"));
    const workflows = await api.listWorkflows();
    expect(workflows.items.length).toBeGreaterThan(0);

    // Às 10:20 (após o prazo original de 10:15, mas antes do prazo deslizado de 10:25), ainda está válida
    vi.setSystemTime(new Date("2026-12-16T10:20:00.000Z"));
    const renewed = await api.renewSession();
    expect(renewed.authenticated).toBe(true);
    expect(renewed.expires_at).toBe("2026-12-16T10:35:00.000Z");

    // Avança para 10:35:01 (expirada): chamada privada torna sessão anônima e lança 401 UNAUTHORIZED
    vi.setSystemTime(new Date("2026-12-16T10:35:01.000Z"));
    await expect(api.listWorkflows()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "UNAUTHORIZED",
      status: 401,
    });

    // Sessão agora está anônima em getSession e renewSession rejeita com 401 UNAUTHORIZED
    expect(await api.getSession()).toEqual({ authenticated: false });
    await expect(api.renewSession()).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "UNAUTHORIZED",
      status: 401,
    });
  });

  it("valida renewSession pelo cliente lazy (Zod) e devolve anônima em getSession se o prazo já venceu", async () => {
    const lazyClient = getApiClient();

    const sec = await lazyClient.getOrgSecuritySettings();
    await lazyClient.saveOrgSecuritySettings({
      sod_enforced: sec.sod_enforced,
      mfa_policy: sec.mfa_policy,
      sso_enabled: sec.sso_enabled,
      sso_provider: sec.sso_provider,
      sso_domain: sec.sso_domain,
      session_timeout_minutes: 15,
    });

    vi.setSystemTime(new Date("2026-12-16T10:10:00.000Z"));
    const renewed = await lazyClient.renewSession();
    expect(renewed.authenticated).toBe(true);
    expect(renewed.expires_at).toBe("2026-12-16T10:25:00.000Z");

    vi.setSystemTime(new Date("2026-12-16T10:26:00.000Z"));
    expect(await lazyClient.getSession()).toEqual({ authenticated: false });
  });
});
