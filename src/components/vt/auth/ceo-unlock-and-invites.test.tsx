import { beforeEach, describe, expect, it } from "vitest";
import { MOCK_STORE_KEY } from "@/lib/storage";
import { CEO_DEMO_EMAIL, CEO_DEMO_NAME, CEO_DEMO_PASSCODE } from "@/services/mock/demoCredentials";
import { getApiClient, getPrototypeTools } from "@/services/apiClient";
import { VerticeApiError } from "@/types/verticeApi";

describe("Autenticação — Desbloqueio CEO e Ciclo de Vida de Convites", () => {
  beforeEach(() => {
    window.localStorage.removeItem(MOCK_STORE_KEY);
  });

  it("validates CEO unlock passcode via IPrototypeTools and invite token lifecycle via IVerticeApiClient", async () => {
    const client = getApiClient();
    const proto = getPrototypeTools();

    await expect(proto.unlockCeoTestMode("senha-errada")).rejects.toThrow(VerticeApiError);

    const ceoSession = await proto.unlockCeoTestMode(CEO_DEMO_PASSCODE);
    expect(ceoSession.authenticated).toBe(true);
    if (!ceoSession.authenticated) throw new Error("Expected authenticated CEO session");
    expect(ceoSession.ceo_session_unlocked).toBe(true);
    expect(ceoSession.user.name).toBe(CEO_DEMO_NAME);
    expect(ceoSession.user.email).toBe(CEO_DEMO_EMAIL);
    expect(ceoSession.user.platform_role).toBe("super_admin");

    // Invite token resolution covers valid, invalid, expired and used
    const validReal = await client.resolveInviteToken("atlas-camila-2026");
    expect(validReal.status).toBe("valid");
    expect(validReal.invited_email).toBe("camila.nogueira@atlasvarejo.com.br");

    expect((await client.resolveInviteToken("token-invalido-999")).status).toBe("invalid");
    expect((await client.resolveInviteToken("token-expirado")).status).toBe("expired");
    expect((await client.resolveInviteToken("token-usado")).status).toBe("used");

    // Accepting real member invite marks token as used on subsequent lookup
    const acceptedSession = await client.acceptInvite("atlas-camila-2026", {
      name: "Camila Nogueira",
      email: "camila.nogueira@atlasvarejo.com.br",
      password: "Vertice2026",
    });
    expect(acceptedSession.authenticated).toBe(true);
    if (!acceptedSession.authenticated) throw new Error("Expected authenticated invite session");
    expect(acceptedSession.user.email).toBe("camila.nogueira@atlasvarejo.com.br");
    expect((await client.resolveInviteToken("atlas-camila-2026")).status).toBe("used");
  });
});
