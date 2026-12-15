/**
 * تواريخ بدون مناطق زمنية: التطبيق يتعامل مع أيام (YYYY-MM-DD) فقط.
 * new Date("2026-12-15") يُقرأ UTC ويطلع يوم غلط في بعض المناطق، فهنا نبني التاريخ محلياً.
 */

export function toDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function today(): string {
  return toDay(new Date());
}

export function addDays(s: string, n: number): string {
  const d = fromDay(s);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((fromDay(b).getTime() - fromDay(a).getTime()) / 86_400_000);
}

export function monthStart(s: string): string {
  return s.slice(0, 8) + "01";
}

export function monthEnd(s: string): string {
  const d = fromDay(monthStart(s));
  return toDay(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function addMonths(s: string, n: number): string {
  const d = fromDay(monthStart(s));
  return toDay(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

const MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

export function monthName(s: string): string {
  const d = fromDay(s);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function shortMonth(s: string): string {
  return MONTHS[fromDay(s).getMonth()];
}

/** 15 ديسمبر 2026 */
export function formatDay(s: string | null | undefined): string {
  if (!s) return "—";
  const d = fromDay(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
