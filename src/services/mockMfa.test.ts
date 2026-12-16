import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isRecoveryCode, MFA_CHALLENGE_TTL_MS, MFA_RECOVERY_CODES_COUNT } from "@/domain/mfa";
import { getApiClient, getPrototypeTools, resetApiClientForTests } from "@/services/apiClient";
import { MockVerticeApiClient } from "@/services/mockVerticeApiClient";
import {
  confirmMfaEnrollmentResultSchema,
  loginResultSchema,
  mfaEnrollmentSchema,
  verifyMfaChallengeRequestSchema,
} from "@/services/schemas";
import { VerticeApiError } from "@/types/verticeApi";

describe("LV-53 (B03) — MFA no Login, Inscrição, Desativação e Códigos de Recuperação (Mock + Schemas)", () => {
  let api: MockVerticeApiClient;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T12:00:00.000Z"));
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

  it("exige desafio MFA para o usuário do seed com MFA, rejeita código errado com MFA_INVALID_CODE, autentica com demoMfaCode e expira em 5 min com MFA_CHALLENGE_EXPIRED", async () => {
    const hints = await api.getDemoAccessHints();
    await api.logout();

    // 1. Login do usuário do seed com MFA (Ricardo Almeida) devolve mfa_required sem autenticar
    const loginRes = await api.login("ricardo.almeida@atlasvarejo.com.br", hints.demoUserPassword);
    expect(loginRes.status).toBe("mfa_required");
    if (loginRes.status !== "mfa_required") throw new Error("Expected mfa_required");
    expect(loginRes.methods).toEqual(["totp"]);
    expect(loginRes.expires_at).toBe(new Date(Date.now() + MFA_CHALLENGE_TTL_MS).toISOString());
    expect(await api.getSession()).toEqual({ authenticated: false });

    // 2. Código errado → 401 MFA_INVALID_CODE
    await expect(
      api.verifyMfaChallenge({ challenge_id: loginRes.challenge_id, code: "000000" }),
    ).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "MFA_INVALID_CODE",
      status: 401,
    });
    expect(await api.getSession()).toEqual({ authenticated: false });

    // 3. Código TOTP de demonstração autentica com sucesso
    const verifiedSession = await api.verifyMfaChallenge({
      challenge_id: loginRes.challenge_id,
      code: hints.demoMfaCode,
    });
    expect(verifiedSession.authenticated).toBe(true);
    expect(verifiedSession.user.email).toBe("ricardo.almeida@atlasvarejo.com.br");

    // 4. Novo desafio que expira após 5 minutos → 401 MFA_CHALLENGE_EXPIRED
    await api.logout();
    const challenge2 = await api.login(
      "ricardo.almeida@atlasvarejo.com.br",
      hints.demoUserPassword,
    );
    expect(challenge2.status).toBe("mfa_required");
    if (challenge2.status !== "mfa_required") throw new Error("Expected mfa_required");

    vi.advanceTimersByTime(MFA_CHALLENGE_TTL_MS + 1000);
    await expect(
      api.verifyMfaChallenge({ challenge_id: challenge2.challenge_id, code: hints.demoMfaCode }),
    ).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "MFA_CHALLENGE_EXPIRED",
      status: 401,
    });
  });

  it("permite uso único do demoMfaRecoveryCode em verifyMfaChallenge e devolve MFA_INVALID_CODE na segunda tentativa", async () => {
    const hints = await api.getDemoAccessHints();
    expect(isRecoveryCode(hints.demoMfaRecoveryCode)).toBe(true);

    // 1ª autenticação com o código de recuperação do seed → sucesso
    await api.logout();
    const res1 = await api.login("ricardo.almeida@atlasvarejo.com.br", hints.demoUserPassword);
    if (res1.status !== "mfa_required") throw new Error("Expected mfa_required");

    const session1 = await api.verifyMfaChallenge({
      challenge_id: res1.challenge_id,
      code: hints.demoMfaRecoveryCode,
    });
    expect(session1.authenticated).toBe(true);

    // 2ª autenticação tentando reutilizar o mesmo código → 401 MFA_INVALID_CODE
    await api.logout();
    const res2 = await api.login("ricardo.almeida@atlasvarejo.com.br", hints.demoUserPassword);
    if (res2.status !== "mfa_required") throw new Error("Expected mfa_required");

    await expect(
      api.verifyMfaChallenge({
        challenge_id: res2.challenge_id,
        code: hints.demoMfaRecoveryCode,
      }),
    ).rejects.toMatchObject({
      name: "VerticeApiError",
      code: "MFA_INVALID_CODE",
      status: 401,
    });
  });

  it("executa ciclo completo de inscrição (10 códigos XXXX-XXXX) e desativação via cliente lazy validado com Zod", async () => {
    const lazyClient = getApiClient();
    const proto = getPrototypeTools();
    const hints = await proto.getDemoAccessHints();

    // Entra como usuária sem MFA (Mariana Costa)
    await lazyClient.logout();
    const loginRes = await lazyClient.login(
      "mariana.costa@atlasvarejo.com.br",
      hints.demoUserPassword,
    );
    expect(loginRes.status).toBe("authenticated");

    const initialProfile = await lazyClient.getMyProfile();
    expect(initialProfile.mfa_enrolled).toBe(false);

    // Inicia inscrição
    const enrollment = await lazyClient.startMfaEnrollment();
    expect(enrollment.otpauth_uri).toContain("otpauth://totp/");
    expect(enrollment.secret_preview.length).toBeGreaterThan(4);

    // Código inválido falha sem ativar
    await expect(lazyClient.confirmMfaEnrollment({ code: "999999" })).rejects.toMatchObject({
      code: "MFA_INVALID_CODE",
      status: 401,
    });

    // Confirma com demoMfaCode -> devolve 10 códigos XXXX-XXXX e ativa mfa_enrolled
    const confirmed = await lazyClient.confirmMfaEnrollment({ code: hints.demoMfaCode });
    expect(confirmed.profile.mfa_enrolled).toBe(true);
    expect(confirmed.recovery_codes).toHaveLength(MFA_RECOVERY_CODES_COUNT);
    expect(new Set(confirmed.recovery_codes).size).toBe(MFA_RECOVERY_CODES_COUNT);
    for (const code of confirmed.recovery_codes) {
      expect(isRecoveryCode(code)).toBe(true);
    }

    // Próximo login da Mariana agora exige MFA e aceita um dos códigos gerados (uso único)
    await lazyClient.logout();
    const mfaLogin = await lazyClient.login(
      "mariana.costa@atlasvarejo.com.br",
      hints.demoUserPassword,
    );
    expect(mfaLogin.status).toBe("mfa_required");
    if (mfaLogin.status !== "mfa_required") throw new Error("Expected mfa_required");

    const generatedCode = confirmed.recovery_codes[0]!;
    const authenticated = await lazyClient.verifyMfaChallenge({
      challenge_id: mfaLogin.challenge_id,
      code: generatedCode,
    });
    expect(authenticated.authenticated).toBe(true);

    // Desativar com código errado rejeita com MFA_INVALID_CODE
    await expect(lazyClient.disableMfa({ code: "111111" })).rejects.toMatchObject({
      code: "MFA_INVALID_CODE",
      status: 401,
    });

    // Desativar com demoMfaCode volta mfa_enrolled para false
    const disabledProfile = await lazyClient.disableMfa({ code: hints.demoMfaCode });
    expect(disabledProfile.mfa_enrolled).toBe(false);
  });

  it("retorna mfa_enrollment_required quando mfa_policy é required_all e o usuário não está inscrito", async () => {
    const hints = await api.getDemoAccessHints();
    const currentSettings = await api.getOrgSecuritySettings();
    await api.saveOrgSecuritySettings({
      ...currentSettings,
      mfa_policy: "required_all",
    });

    await api.logout();
    const result = await api.login("lucas.ferreira@atlasvarejo.com.br", hints.demoUserPassword);
    expect(result.status).toBe("mfa_enrollment_required");
    if (result.status !== "mfa_enrollment_required") {
      throw new Error("Expected mfa_enrollment_required");
    }
    expect(result.session.authenticated).toBe(true);
    expect(result.session.user.email).toBe("lucas.ferreira@atlasvarejo.com.br");
  });

  it("valida schemas Zod de loginResult, verifyMfaChallenge, startMfaEnrollment e confirmMfaEnrollment", () => {
    // verifyMfaChallengeRequestSchema aceita TOTP 6 dígitos e código XXXX-XXXX, rejeita inválidos
    expect(
      verifyMfaChallengeRequestSchema.safeParse({ challenge_id: "mfa_1", code: "123456" }).success,
    ).toBe(true);
    expect(
      verifyMfaChallengeRequestSchema.safeParse({ challenge_id: "mfa_1", code: "VRT1-9A2B" })
        .success,
    ).toBe(true);
    expect(
      verifyMfaChallengeRequestSchema.safeParse({ challenge_id: "mfa_1", code: "abc" }).success,
    ).toBe(false);

    // mfaEnrollmentSchema valida estrutura obrigatória
    expect(
      mfaEnrollmentSchema.safeParse({
        otpauth_uri: "otpauth://totp/Vertice:a@b.com?secret=ABC&issuer=Vertice",
        secret_preview: "ABCD EFGH",
        expires_at: "2026-12-16T12:05:00.000Z",
      }).success,
    ).toBe(true);
    expect(
      mfaEnrollmentSchema.safeParse({
        otpauth_uri: "",
        secret_preview: "ABCD",
        expires_at: "not-a-date",
      }).success,
    ).toBe(false);

    // confirmMfaEnrollmentResultSchema exige exatamente 10 códigos no formato XXXX-XXXX
    const validCodes = Array.from({ length: 10 }, (_, idx) => `VRT${idx}-9A2B`);
    expect(
      confirmMfaEnrollmentResultSchema.safeParse({
        profile: { display_name: "Ana", job_title: "Analista", mfa_enrolled: true },
        recovery_codes: validCodes,
      }).success,
    ).toBe(true);
    expect(
      confirmMfaEnrollmentResultSchema.safeParse({
        profile: { display_name: "Ana", job_title: "Analista", mfa_enrolled: true },
        recovery_codes: validCodes.slice(0, 9),
      }).success,
    ).toBe(false);
    expect(
      confirmMfaEnrollmentResultSchema.safeParse({
        profile: { display_name: "Ana", job_title: "Analista", mfa_enrolled: true },
        recovery_codes: [...validCodes.slice(0, 9), "invalido"],
      }).success,
    ).toBe(false);

    // loginResultSchema aceita mfa_required válido e rejeita methods vazio
    expect(
      loginResultSchema.safeParse({
        status: "mfa_required",
        challenge_id: "mfa_1",
        methods: ["totp"],
        expires_at: "2026-12-16T12:05:00.000Z",
      }).success,
    ).toBe(true);
    expect(
      loginResultSchema.safeParse({
        status: "mfa_required",
        challenge_id: "mfa_1",
        methods: [],
        expires_at: "2026-12-16T12:05:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("lança VerticeApiError INVALID_STATE ao tentar iniciar inscrição quando MFA já está ativo", async () => {
    await expect(api.startMfaEnrollment()).rejects.toBeInstanceOf(VerticeApiError);
    await expect(api.startMfaEnrollment()).rejects.toMatchObject({
      code: "INVALID_STATE",
      status: 409,
    });
  });
});
