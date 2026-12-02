export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isoDate(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!ISO_DATE_RE.test(text)) return "";
  const date = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? "" : text;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function period(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return PERIOD_RE.test(text) ? text : "";
}

export function dateNotFuture(value: string): boolean {
  return Boolean(value) && value <= todayIso();
}

export function dateInPeriod(date: string, month: string): boolean {
  return Boolean(date && month && date.slice(0, 7) === month);
}

export function periodNotFuture(value: string): boolean {
  return Boolean(value) && value <= new Date().toISOString().slice(0, 7);
}

export function money(value: unknown, options: { positive?: boolean } = {}): number | null {
  const number = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(number) || number < 0 || (options.positive && number <= 0)) return null;
  return Math.round(number * 100) / 100;
}

export function text(value: unknown, max: number, required = false): string | null {
  const result = typeof value === "string" ? value.trim() : "";
  if ((required && !result) || result.length > max) return null;
  return result;
}

export function validEmail(value: unknown): string {
  const result = typeof value === "string" ? value.trim().toLowerCase() : "";
  return result.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(result) ? result : "";
}

export function validHttpUrl(value: unknown): string {
  const result = typeof value === "string" ? value.trim() : "";
  try {
    const url = new URL(result);
    return ["http:", "https:"].includes(url.protocol) ? result : "";
  } catch {
    return "";
  }
}
