import { describe, expect, it } from "vitest";
import { evaluatePasswordStrength, isPasswordStrong } from "./password";

describe("evaluatePasswordStrength / isPasswordStrong", () => {
  it("flags all criteria as false for an empty password", () => {
    expect(evaluatePasswordStrength("")).toEqual({
      minLength: false,
      hasLetter: false,
      hasDigit: false,
    });
    expect(isPasswordStrong("")).toBe(false);
  });

  it("rejects passwords shorter than 8 characters even with letters and digits", () => {
    expect(evaluatePasswordStrength("Abc1234")).toEqual({
      minLength: false,
      hasLetter: true,
      hasDigit: true,
    });
    expect(isPasswordStrong("Abc1234")).toBe(false);
  });

  it("rejects passwords without letters", () => {
    expect(evaluatePasswordStrength("12345678")).toEqual({
      minLength: true,
      hasLetter: false,
      hasDigit: true,
    });
    expect(isPasswordStrong("12345678")).toBe(false);
  });

  it("rejects passwords without digits", () => {
    expect(evaluatePasswordStrength("VerticeFlow")).toEqual({
      minLength: true,
      hasLetter: true,
      hasDigit: false,
    });
    expect(isPasswordStrong("VerticeFlow")).toBe(false);
  });

  it("accepts strong passwords with at least 8 chars, letters (including accented) and digits", () => {
    expect(evaluatePasswordStrength("Vertice2026")).toEqual({
      minLength: true,
      hasLetter: true,
      hasDigit: true,
    });
    expect(isPasswordStrong("Vertice2026")).toBe(true);
    expect(isPasswordStrong("Ação2026")).toBe(true);
  });
});
