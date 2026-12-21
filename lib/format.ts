/**
 * Money in `currency` (US dollars unless given), with its narrow symbol: $1,240,
 * ฿41,600. `compact` shortens large amounts for tight cells: ฿75.4K, $1.2M.
 * `exact` keeps the cents on large amounts too: $1,240.50.
 */
export function formatCurrency(
  value: number,
  opts: { signed?: boolean; currency?: string; compact?: boolean; exact?: boolean } = {}
): string {
  const { signed = false, currency = "USD", compact = false, exact = false } = opts;
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    ...(compact && abs >= 10_000
      ? { notation: "compact", maximumFractionDigits: 1 }
      : exact
        ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
        : { maximumFractionDigits: abs >= 1000 ? 0 : 2 }),
  });
  if (!signed) return value < 0 ? `-${formatted}` : formatted;
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

export function formatPct(value: number, opts: { signed?: boolean; decimals?: number } = {}): string {
  const { signed = false, decimals = 1 } = opts;
  const pct = value * 100;
  const formatted = `${Math.abs(pct).toFixed(decimals)}%`;
  if (!signed) return pct < 0 ? `-${formatted}` : formatted;
  if (pct > 0) return `+${formatted}`;
  if (pct < 0) return `-${formatted}`;
  return formatted;
}

export function formatR(value: number, opts: { signed?: boolean } = {}): string {
  const { signed = false } = opts;
  const formatted = `${Math.abs(value).toFixed(2)}R`;
  if (!signed) return value < 0 ? `-${formatted}` : formatted;
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function glyph(value: number): "▲" | "▼" | "•" {
  if (value > 0) return "▲";
  if (value < 0) return "▼";
  return "•";
}

/** "as of 1:00 PM" → "As of 1:00 PM", for a phrase that opens a line. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "$12,480.25" → ["$12,480", ".25"], so the cents can fade back on the silk. */
export function splitCents(value: number, currency = "USD"): [string, string] {
  const text = value.toLocaleString("en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  });
  const dot = text.lastIndexOf(".");
  return dot === -1 ? [text, ""] : [text.slice(0, dot), text.slice(dot)];
}
