import "server-only";

export type ReportRangeKey = "today" | "7d" | "30d" | "month" | "custom";

export function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function parseDateInput(value: string | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value + "T00:00:00.000Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

export function endOfDayUtc(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

export function startOfDayUtc(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function resolveRange(filters: Record<string, string | string[] | undefined>) {
  const range = (first(filters.range) ?? "30d") as ReportRangeKey;
  const now = new Date();
  const todayStart = startOfDayUtc(now);

  let from: Date;
  let to: Date = endOfDayUtc(now);
  let label = "Last 30 days";

  if (range === "today") {
    from = todayStart;
    label = "Today";
  } else if (range === "7d") {
    from = new Date(todayStart);
    from.setUTCDate(from.getUTCDate() - 6);
    label = "Last 7 days";
  } else if (range === "month") {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    label = "This month";
  } else if (range === "custom") {
    const fromRaw = parseDateInput(first(filters.from));
    const toRaw = parseDateInput(first(filters.to));
    from = fromRaw ? startOfDayUtc(fromRaw) : new Date(todayStart.getTime() - 29 * 86400000);
    to = toRaw ? endOfDayUtc(toRaw) : endOfDayUtc(now);
    label = "Custom range";
  } else {
    from = new Date(todayStart);
    from.setUTCDate(from.getUTCDate() - 29);
    label = "Last 30 days";
  }

  if (from > to) {
    const t = from;
    from = startOfDayUtc(to);
    to = endOfDayUtc(t);
  }

  const normalized = (["today", "7d", "30d", "month", "custom"].includes(range) ? range : "30d") as ReportRangeKey;
  return { range: normalized, from, to, label };
}

export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(rows: Record<string, unknown>[], columns: { key: string; header: string }[]): string {
  const header = columns.map((c) => csvEscape(c.header)).join(",");
  const body = rows.map((row) => columns.map((c) => csvEscape(row[c.key])).join(",")).join("\n");
  return header + "\n" + body + (body ? "\n" : "");
}

export function moneyNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function pct(part: number, total: number): number {
  if (!total) return 0;
  return (part / total) * 100;
}

export function dateParam(date: Date): string {
  return date.toISOString().slice(0, 10);
}
