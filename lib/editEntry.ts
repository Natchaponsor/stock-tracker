import type { Position } from "./types";

/**
 * Editing a recorded entry. A log row is one fill (a buy or a sell) or one cash
 * deposit; editing reopens the same form used to add it, prefilled. These links
 * and checks are shared by the log and the forms.
 */

/** The add-a-trade page, opened on one fill to edit it. */
export function editFillHref(positionId: string, fillId: string): string {
  return `/positions/new?position=${encodeURIComponent(positionId)}&fill=${encodeURIComponent(fillId)}`;
}

/** The add-cash page, opened on one deposit to edit it. */
export function editDepositHref(depositId: string): string {
  return `/cash/new?edit=${encodeURIComponent(depositId)}`;
}

/** Whether a fill is one of the position's buys ("entry") or sells ("exit"); null if it's gone. */
export function fillKind(position: Position, fillId: string): "entry" | "exit" | null {
  if (position.entries.some((f) => f.id === fillId)) return "entry";
  if (position.exits.some((f) => f.id === fillId)) return "exit";
  return null;
}

/**
 * A buy's symbol can change only while it is the position's one and only fill:
 * otherwise the symbol is shared with other buys or sells, and changing it here
 * would move them too.
 */
export function canChangeSymbol(position: Position): boolean {
  return position.entries.length === 1 && position.exits.length === 0;
}

const sum = (fills: { qty: number }[]) => fills.reduce((a, f) => a + f.qty, 0);

/** The most shares an edited fill can have (sells), or the fewest (buys), given the position's other fills. */
export function fillQtyBounds(position: Position, kind: "entry" | "exit", fillId: string): { min: number; max: number } {
  const entered = sum(position.entries.filter((f) => f.id !== fillId));
  const exited = sum(position.exits.filter((f) => f.id !== fillId));
  return kind === "entry"
    ? { min: Math.max(0, exited - entered), max: Infinity }
    : { min: 0, max: Math.max(0, entered - exited) };
}

/**
 * Why a new share count doesn't work for this fill, or null when it does. A buy
 * can't drop below what has already been sold from the position, and a sell
 * can't sell more than the position held.
 */
export function checkFillQty(position: Position, kind: "entry" | "exit", fillId: string, qty: number): string | null {
  if (!Number.isFinite(qty) || qty <= 0) return "Enter a quantity above zero.";
  const { min, max } = fillQtyBounds(position, kind, fillId);
  if (kind === "entry" && qty < min) {
    return `You've sold ${sum(position.exits)} shares of this ${position.symbol} position, so this buy needs at least ${min}.`;
  }
  if (kind === "exit" && qty > max) {
    return `This ${position.symbol} position only had ${max} shares left to sell.`;
  }
  return null;
}
