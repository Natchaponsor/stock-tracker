/**
 * A buy or sell can be entered as a dollar amount ($500) or as a share count
 * (12 sh). The book always stores shares; these turn one into the other.
 */
export type SizeMode = "amount" | "shares";

/** Fractional shares are kept to 6 decimals, as brokers do. */
export function roundShares(qty: number): number {
  return Math.round(qty * 1e6) / 1e6;
}

/** Dollars to the cent. */
export function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

function positive(text: string): number | null {
  const n = parseFloat(text);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * The shares a size field stands for, or null while it can't be worked out
 * (empty, zero, or an amount with no price yet).
 *
 * `max` is the whole holding, for a sell: an entry that matches it to the cent
 * (amount) or to 6 decimals (shares) sells exactly all of it, so no sliver of a
 * share is left open by rounding.
 */
export function sharesFor(mode: SizeMode, value: string, price: string, max?: number): number | null {
  const v = positive(value);
  if (v === null) return null;
  if (mode === "shares") {
    if (max !== undefined && Math.abs(v - max) < 1e-6) return max;
    return v;
  }
  const p = positive(price);
  if (p === null) return null;
  if (max !== undefined && Math.abs(v - max * p) < 0.005) return max;
  return roundShares(v / p);
}

/** What a share count comes to at a price, to the cent; null without a price. */
export function amountFor(qty: number, price: string): number | null {
  const p = positive(price);
  return p === null ? null : roundCents(qty * p);
}

/** A share count without trailing zeros: 12, 2.662974. */
export function formatShares(qty: number): string {
  return String(roundShares(qty));
}
