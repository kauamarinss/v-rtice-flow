import { describe, expect, it } from "vitest";
import {
  MFA_CHALLENGE_TTL_MS,
  MFA_RECOVERY_CODES_COUNT,
  isMfaRequiredByPolicy,
  isRecoveryCode,
  isTotpCode,
} from "./mfa";

describe("LV-53 (B03) — Regras puras de MFA (src/domain/mfa.ts)", () => {
  it("valida códigos TOTP de exatamente 6 dígitos numéricos", () => {
    expect(isTotpCode("000000")).toBe(true);
    expect(isTotpCode("123456")).toBe(true);
    expect(isTotpCode("987654")).toBe(true);

    expect(isTotpCode("")).toBe(false);
    expect(isTotpCode("12345")).toBe(false);
    expect(isTotpCode("1234567")).toBe(false);
    expect(isTotpCode("12345a")).toBe(false);
    expect(isTotpCode("123 456")).toBe(false);
    expect(isTotpCode(" 123456")).toBe(false);
    expect(isTotpCode("VRT1-9A2B")).toBe(false);
  });

  it("valida códigos de recuperação no formato XXXX-XXXX ([A-Z0-9]{4}-[A-Z0-9]{4})", () => {
    expect(isRecoveryCode("VRT1-9A2B")).toBe(true);
    expect(isRecoveryCode("ABCD-1234")).toBe(true);
    expect(isRecoveryCode("0000-ZZZZ")).toBe(true);

    expect(isRecoveryCode("")).toBe(false);
    expect(isRecoveryCode("vrt1-9a2b")).toBe(false);
    expect(isRecoveryCode("VRT19A2B")).toBe(false);
    expect(isRecoveryCode("VRT-9A2B")).toBe(false);
    expect(isRecoveryCode("VRT1-9A2")).toBe(false);
    expect(isRecoveryCode("VRT12-9A2B")).toBe(false);
    expect(isRecoveryCode("VRT1_9A2B")).toBe(false);
    expect(isRecoveryCode("123456")).toBe(false);
    expect(isRecoveryCode(" VRT1-9A2B")).toBe(false);
  });

  it("aplica corretamente as regras de mfa_policy por PlatformRole e constantes canônicas", () => {
    expect(MFA_CHALLENGE_TTL_MS).toBe(5 * 60_000);
    expect(MFA_RECOVERY_CODES_COUNT).toBe(10);

    expect(isMfaRequiredByPolicy("required_all", "operator")).toBe(true);
    expect(isMfaRequiredByPolicy("required_all", "manager")).toBe(true);
    expect(isMfaRequiredByPolicy("required_all", "org_admin")).toBe(true);
    expect(isMfaRequiredByPolicy("required_all", "super_admin")).toBe(true);

    expect(isMfaRequiredByPolicy("admins_only", "operator")).toBe(false);
    expect(isMfaRequiredByPolicy("admins_only", "manager")).toBe(false);
    expect(isMfaRequiredByPolicy("admins_only", "org_admin")).toBe(true);
    expect(isMfaRequiredByPolicy("admins_only", "super_admin")).toBe(true);

    expect(isMfaRequiredByPolicy("optional", "operator")).toBe(false);
    expect(isMfaRequiredByPolicy("optional", "manager")).toBe(false);
    expect(isMfaRequiredByPolicy("optional", "org_admin")).toBe(false);
    expect(isMfaRequiredByPolicy("optional", "super_admin")).toBe(false);
  });
});
