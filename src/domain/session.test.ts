import { describe, expect, it } from "vitest";
import {
  DEFAULT_SESSION_TIMEOUT_MINUTES,
  DEFAULT_SESSION_WARNING_SECONDS,
  computeSessionExpiresAt,
  computeSessionExpiryState,
  formatSessionCountdown,
} from "./session";

describe("LV-52 (B02) — Regras puras de expiração de sessão (src/domain/session.ts)", () => {
  const baseMs = Date.parse("2026-12-16T12:00:00.000Z");

  it("retorna status 'active' quando faltam mais de warningSeconds (padrão 120 s)", () => {
    const expiresAt = new Date(baseMs + 121_000).toISOString();
    expect(computeSessionExpiryState(expiresAt, baseMs)).toEqual({
      status: "active",
      secondsLeft: 121,
    });

    // Fração acima de 120 s arredonda para 121 s (ainda fora da janela de aviso)
    const expiresAtFrac = new Date(baseMs + 120_001).toISOString();
    expect(computeSessionExpiryState(expiresAtFrac, baseMs)).toEqual({
      status: "active",
      secondsLeft: 121,
    });
  });

  it("retorna status 'warning' exatamente a 120 s do fim até 1 s restante", () => {
    const atBoundary = new Date(baseMs + DEFAULT_SESSION_WARNING_SECONDS * 1000).toISOString();
    expect(computeSessionExpiryState(atBoundary, baseMs)).toEqual({
      status: "warning",
      secondsLeft: 120,
    });

    const atHalfMinute = new Date(baseMs + 30_000).toISOString();
    expect(computeSessionExpiryState(atHalfMinute, baseMs)).toEqual({
      status: "warning",
      secondsLeft: 30,
    });

    const atLastFraction = new Date(baseMs + 250).toISOString();
    expect(computeSessionExpiryState(atLastFraction, baseMs)).toEqual({
      status: "warning",
      secondsLeft: 1,
    });
  });

  it("retorna status 'expired' exatamente no prazo, após o prazo ou para timestamp inválido", () => {
    expect(computeSessionExpiryState(new Date(baseMs).toISOString(), baseMs)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });

    expect(computeSessionExpiryState(new Date(baseMs - 5_000).toISOString(), baseMs)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });

    expect(computeSessionExpiryState("data-invalida", baseMs)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });

    expect(computeSessionExpiryState("", baseMs)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });

    expect(computeSessionExpiryState(new Date(baseMs + 60_000).toISOString(), Number.NaN)).toEqual({
      status: "expired",
      secondsLeft: 0,
    });
  });

  it("respeita warningSeconds customizado e desativa janela de aviso quando <= 0", () => {
    const expiresAt = new Date(baseMs + 45_000).toISOString();
    expect(computeSessionExpiryState(expiresAt, baseMs, 60)).toEqual({
      status: "warning",
      secondsLeft: 45,
    });
    expect(computeSessionExpiryState(expiresAt, baseMs, 30)).toEqual({
      status: "active",
      secondsLeft: 45,
    });
    expect(computeSessionExpiryState(expiresAt, baseMs, 0)).toEqual({
      status: "active",
      secondsLeft: 45,
    });
  });

  it("calcula expires_at ISO-8601 UTC a partir de session_timeout_minutes com fallback seguro", () => {
    expect(computeSessionExpiresAt(baseMs, 15)).toBe("2026-12-16T12:15:00.000Z");
    expect(computeSessionExpiresAt(baseMs, 480)).toBe("2026-12-16T20:00:00.000Z");
    expect(computeSessionExpiresAt(baseMs, 0)).toBe(
      new Date(baseMs + DEFAULT_SESSION_TIMEOUT_MINUTES * 60_000).toISOString(),
    );
  });

  it("formata a contagem regressiva em mm:ss corretamente", () => {
    expect(formatSessionCountdown(120)).toBe("02:00");
    expect(formatSessionCountdown(65)).toBe("01:05");
    expect(formatSessionCountdown(9)).toBe("00:09");
    expect(formatSessionCountdown(0)).toBe("00:00");
    expect(formatSessionCountdown(-10)).toBe("00:00");
  });
});
