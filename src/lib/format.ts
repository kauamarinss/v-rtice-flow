const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** Formata string decimal sem aritmética de float. */
export function formatDecimalBRL(v: string | null): string {
  if (v === null) return "—";
  const [int = "0", frac = ""] = v.split(".");
  const cents = BigInt(int) * 100n + BigInt((frac + "00").slice(0, 2)) * (int.startsWith("-") ? -1n : 1n);
  return brl.format(Number(cents) / 100);
}
export function formatCentsBRL(c: number | null): string {
  return c === null ? "—" : brl.format(c / 100);
}
const dt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
export function formatDateTime(iso: string | null): string {
  return iso ? dt.format(new Date(iso)) : "—";
}
