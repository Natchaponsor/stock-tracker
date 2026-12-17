import { describe, expect, it } from "vitest";
import { canChangeSymbol, checkFillQty, editDepositHref, editFillHref, fillKind, fillQtyBounds } from "../editEntry";
import type { Position } from "../types";

function position(entries: [string, number][], exits: [string, number][] = []): Position {
  const at = new Date(2026, 10, 1).toISOString();
  return {
    id: "p1",
    symbol: "NVDA",
    status: "open",
    strategyIds: [],
    customTags: [],
    thesis: "",
    stop: null,
    target: null,
    entries: entries.map(([id, qty]) => ({ id, date: at, price: 100, qty })),
    exits: exits.map(([id, qty]) => ({ id, date: at, price: 110, qty })),
    notes: [],
    isSeed: false,
    createdAt: at,
    updatedAt: at,
  };
}

describe("editing a recorded entry", () => {
  it("links to the add pages with the entry to prefill", () => {
    expect(editFillHref("pos 1", "fill-2")).toBe("/positions/new?position=pos%201&fill=fill-2");
    expect(editDepositHref("cash-x")).toBe("/cash/new?edit=cash-x");
  });

  it("tells buys from sells, and notices a fill that's gone", () => {
    const p = position([["b1", 10]], [["s1", 4]]);
    expect(fillKind(p, "b1")).toBe("entry");
    expect(fillKind(p, "s1")).toBe("exit");
    expect(fillKind(p, "nope")).toBeNull();
  });

  it("lets a buy's symbol change only when it's the position's only fill", () => {
    expect(canChangeSymbol(position([["b1", 10]]))).toBe(true);
    expect(canChangeSymbol(position([["b1", 10], ["b2", 5]]))).toBe(false);
    expect(canChangeSymbol(position([["b1", 10]], [["s1", 4]]))).toBe(false);
  });

  it("keeps a buy at or above what was already sold from the other buys", () => {
    const p = position([["b1", 10], ["b2", 5]], [["s1", 12]]);
    expect(fillQtyBounds(p, "entry", "b1").min).toBe(7);
    expect(checkFillQty(p, "entry", "b1", 7)).toBeNull();
    expect(checkFillQty(p, "entry", "b1", 6)).toMatch(/at least 7/);
  });

  it("keeps a sell within what the position held", () => {
    const p = position([["b1", 10]], [["s1", 4], ["s2", 3]]);
    expect(fillQtyBounds(p, "exit", "s1").max).toBe(7);
    expect(checkFillQty(p, "exit", "s1", 7)).toBeNull();
    expect(checkFillQty(p, "exit", "s1", 8)).toMatch(/only had 7/);
    expect(checkFillQty(p, "exit", "s1", 0)).toMatch(/above zero/);
  });
});
