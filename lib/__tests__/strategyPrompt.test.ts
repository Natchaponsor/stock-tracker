import { describe, expect, it } from "vitest";
import { buildStrategyPrompt, collectHoldings, usd } from "../strategyPrompt";
import type { CashDeposit, Position, Quote, Strategy } from "../types";

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();

function position(p: Partial<Position> & Pick<Position, "id" | "symbol">): Position {
  return {
    status: "open",
    strategyIds: [],
    customTags: [],
    thesis: "",
    stop: null,
    target: null,
    entries: [],
    exits: [],
    notes: [],
    isSeed: false,
    createdAt: at(2026, 10, 1),
    updatedAt: at(2026, 10, 1),
    ...p,
  };
}

const swing: Strategy = {
  id: "s1",
  name: "Golden Cross Swing",
  entryRule: "Buy the 50/200 EMA golden cross",
  exitRule: "Sell on two closes below the 200-EMA",
  createdAt: at(2026, 9, 1),
  updatedAt: at(2026, 9, 1),
};

const aapl = position({
  id: "a",
  symbol: "AAPL",
  strategyIds: ["s1"],
  thesis: "Trend | reclaim\nof the 200-day",
  stop: 170,
  target: 230,
  entries: [{ id: "a1", date: at(2026, 10, 17), price: 180, qty: 10 }],
  notes: [{ id: "n1", date: at(2026, 11, 2), text: "Holding above the 50-day", priceAtNote: 195 }],
});
const nvda = position({
  id: "n",
  symbol: "NVDA",
  customTags: ["Momentum"],
  entries: [{ id: "n1", date: at(2026, 10, 2), price: 100, qty: 5 }],
});
const pltr = position({
  id: "p",
  symbol: "PLTR",
  status: "closed",
  strategyIds: ["s1"],
  entries: [{ id: "p1", date: at(2026, 9, 29), price: 30, qty: 10 }],
  exits: [{ id: "p2", date: at(2026, 10, 17), price: 25, qty: 10 }],
});

const quotes = new Map<string, Quote>([
  ["AAPL", { symbol: "AAPL", price: 200, changePct: 1.5, asOf: at(2026, 12, 16) }],
  ["MSFT", { symbol: "MSFT", price: 400, changePct: -0.25, asOf: at(2026, 12, 16) }],
]);

const deposit: CashDeposit = {
  id: "c1",
  date: at(2026, 11, 1),
  currency: "THB",
  amount: 34000,
  rate: 34,
  rateSource: "entered",
  rateDate: null,
  createdAt: at(2026, 11, 1),
  updatedAt: at(2026, 11, 1),
};

function build() {
  return buildStrategyPrompt({
    now: new Date(2026, 11, 17, 14, 5),
    startingCash: 10000,
    cashDeposits: [deposit],
    positions: [aapl, nvda, pltr],
    strategies: [swing],
    watchlist: [
      { symbol: "AAPL", addedAt: at(2026, 9, 1), updatedAt: at(2026, 9, 1) },
      { symbol: "MSFT", addedAt: at(2026, 9, 1), updatedAt: at(2026, 9, 1), note: "Wait for earnings" },
    ],
    customSectors: [],
    quotes,
  });
}

describe("strategy prompt", () => {
  it("formats dollars exactly, with cents", () => {
    expect(usd(6645.123)).toBe("$6,645.12");
    expect(usd(-52.5, true)).toBe("-$52.50");
    expect(usd(1550, true)).toBe("+$1,550.00");
  });

  it("folds open lots by symbol and leaves closed positions out", () => {
    const extra = position({ id: "a2", symbol: "AAPL", entries: [{ id: "x", date: at(2026, 11, 1), price: 210, qty: 5 }] });
    const holdings = collectHoldings([aapl, extra, nvda, pltr], quotes, [swing], []);
    expect(holdings.map((h) => h.symbol)).toEqual(["AAPL", "NVDA"]);
    const a = holdings[0];
    expect(a.shares).toBe(15);
    expect(a.avgCost).toBeCloseTo(190);
    expect(a.marketValue).toBe(3000);
    expect(a.unrealizedPnl).toBeCloseTo(150);
    // No quote: valued at average cost, P&L unknown.
    expect(holdings[1]).toMatchObject({ price: null, marketValue: 500, unrealizedPnl: null });
  });

  it("states the cash available, capital and totals from the book", () => {
    const prompt = build();
    // Cash = 10,000 + 1,000 deposit - 1,800 - 500 - 300 bought + 250 sold.
    expect(prompt).toContain("**Cash available to invest: $8,650.00**");
    expect(prompt).toContain("Capital put in: $11,000.00 (starting cash $10,000.00 + 1 deposit worth $1,000.00)");
    // 8,650 cash + 2,000 AAPL + 500 NVDA at cost.
    expect(prompt).toContain("Total portfolio value: $11,150.00");
    expect(prompt).toContain("Change since start: +$150.00 (+1.4%)");
    expect(prompt).toContain("no price for NVDA (valued at average cost)");
    expect(prompt).toContain("Exported: 2026-12-17 14:05");
  });

  it("details each holding with its plan, strategy, thesis and journal", () => {
    const prompt = build();
    expect(prompt).toContain("| AAPL | Technology | 10 | $180.00 | $200.00 | +1.50% | $2,000.00 | 17.9% | +$200.00 (+11.1%) | Golden Cross Swing |");
    expect(prompt).toContain("- Plan: stop $170.00 (-15.0% from last price); target $230.00 (+15.0% from last price)");
    // Pipes and line breaks can't break the markdown.
    expect(prompt).toContain("- Thesis: Trend / reclaim of the 200-day");
    expect(prompt).toContain("- Journal 2026-11-02 (price then $195.00): Holding above the 50-day");
    expect(prompt).toContain("- Strategy: Momentum");
    expect(prompt).toContain("- Plan: no stop set; no target set");
  });

  it("includes strategy rules with their record, closed trades and the unheld watchlist", () => {
    const prompt = build();
    expect(prompt).toContain("- Entry rule: Buy the 50/200 EMA golden cross");
    expect(prompt).toContain("- Record: 2 trades, 1 closed, win rate 0.0%, average return -16.7%");
    expect(prompt).toContain("| PLTR | 2026-09-29 | 2026-10-17 | 10 | $30.00 | $25.00 | -$50.00 | -16.7% | 18 | Golden Cross Swing |");
    expect(prompt).toContain("- MSFT at $400.00 (-0.25% today): Wait for earnings");
    expect(prompt).not.toMatch(/^- AAPL at/m);
    expect(prompt).toContain("how to deploy the $8,650.00 available");
  });

  it("says so when the book is all cash", () => {
    const prompt = buildStrategyPrompt({
      now: new Date(2026, 11, 17),
      startingCash: 5000,
      cashDeposits: [],
      positions: [],
      strategies: [],
      watchlist: [],
      customSectors: [],
      quotes: new Map(),
    });
    expect(prompt).toContain("None: the portfolio is all cash.");
    expect(prompt).toContain("**Cash available to invest: $5,000.00** (100.0% of the portfolio)");
    expect(prompt).toContain("Prices: no live quotes yet");
    expect(prompt).not.toContain("## Sector exposure");
  });
});
