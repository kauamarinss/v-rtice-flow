import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetApiClientForTests } from "@/services/apiClient";
import { HttpVerticeApiClient } from "@/services/httpVerticeApiClient";
import { MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import { VerticeApiError } from "@/types/verticeApi";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LV-54 (B04) — Descoberta e Início de SSO (Mock & HTTP)", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    window.localStorage.clear();
    resetApiClientForTests();
    api = new MockVerticeApiClient(0);
    api.resetStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetApiClientForTests();
  });

  it("descobre SSO apenas para domínio configurado com sso_enabled: true e não vaza existência de e-mail para domínios desconhecidos", async () => {
    await api.logout();

    // Organização do seed com SSO ativo: Contabilidade Prisma Ltda. (prismacontabil.com.br)
    const prismaKnown = await api.discoverSso({ email: "patricia.lima@prismacontabil.com.br" });
    expect(prismaKnown).toEqual({
      sso_enabled: true,
      provider: "google_workspace_saml",
      organization_name: "Contabilidade Prisma Ltda.",
    });

    // Qualquer e-mail do mesmo domínio descobre por domínio sem revelar se a conta existe
    const prismaAny = await api.discoverSso({ email: "nao.cadastrado@prismacontabil.com.br" });
    expect(prismaAny).toEqual({
      sso_enabled: true,
      provider: "google_workspace_saml",
      organization_name: "Contabilidade Prisma Ltda.",
    });

    // Organização do seed com sso_enabled: false (Grupo Atlas Varejo)
    const atlasDisabled = await api.discoverSso({ email: "ricardo.almeida@atlasvarejo.com.br" });
    expect(atlasDisabled).toEqual({ sso_enabled: false });

    // Domínio desconhecido ou formato inválido -> { sso_enabled: false } sem erro nem vazamento
    expect(await api.discoverSso({ email: "alguem@empresa-desconhecida.com.br" })).toEqual({
      sso_enabled: false,
    });
    expect(await api.discoverSso({ email: "invalido" })).toEqual({ sso_enabled: false });
  });

  it("startSso autentica a sessão do usuário correspondente no mock e retorna URL interna de callback com redirect seguro", async () => {
    await api.logout();
    expect(await api.getSession()).toEqual({ authenticated: false });

    const started = await api.startSso({
      email: "patricia.lima@prismacontabil.com.br",
      redirect: "/flows",
    });

    expect(started.authorization_url).toBe("/login?sso=success&redirect=%2Fflows");

    const session = await api.getSession();
    expect(session.authenticated).toBe(true);
    if (!session.authenticated) throw new Error("Expected authenticated session");
    expect(session.user.email).toBe("patricia.lima@prismacontabil.com.br");
    expect(session.user.name).toBe("Patrícia Lima");
    expect(session.user.platform_role).toBe("org_admin");
    expect(session.active_organization.slug).toBe("prisma-contabil");
  });

  it("startSso sanitiza redirect externo e rejeita domínio sem SSO habilitado com 403 SSO_DOMAIN_NOT_ALLOWED", async () => {
    await api.logout();

    const unsafeRedirect = await api.startSso({
      email: "diego.martins@prismacontabil.com.br",
      redirect: "https://evil.example/steal",
    });
    expect(unsafeRedirect.authorization_url).toBe("/login?sso=success&redirect=%2Finbox");

    await api.logout();

    await expect(
      api.startSso({ email: "ricardo.almeida@atlasvarejo.com.br" }),
    ).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "SSO_DOMAIN_NOT_ALLOWED",
      status: 403,
    });
  });

  it("HttpVerticeApiClient.startSso aceita authorization_url HTTPS e recusa URLs sem https://", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ authorization_url: "https://idp.prismacontabil.com.br/sso/saml?state=ok" }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ authorization_url: "http://insecure.prismacontabil.com.br/sso/saml" }),
      )
      .mockResolvedValueOnce(jsonResponse({ authorization_url: "javascript:alert(1)" }))
      .mockResolvedValueOnce(jsonResponse({ authorization_url: "/login?sso=success" }));

    const httpClient = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: fetchMock,
    });

    const valid = await httpClient.startSso({ email: "patricia.lima@prismacontabil.com.br" });
    expect(valid.authorization_url).toBe("https://idp.prismacontabil.com.br/sso/saml?state=ok");

    for (let i = 0; i < 3; i += 1) {
      await expect(
        httpClient.startSso({ email: "patricia.lima@prismacontabil.com.br" }),
      ).rejects.toThrow(VerticeApiError);
    }

    const httpOnlyMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ authorization_url: "http://evil.example/sso" }));
    const httpClient2 = new HttpVerticeApiClient({
      baseUrl: "https://api.vertice.ai",
      fetchImpl: httpOnlyMock,
    });

    await expect(
      httpClient2.startSso({ email: "patricia.lima@prismacontabil.com.br" }),
    ).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "INTERNAL_ERROR",
      status: 502,
      message: expect.stringMatching(/HTTPS/i),
    });
  });
});
