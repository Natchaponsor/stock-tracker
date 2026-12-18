import { format } from "date-fns";
import { computeCashSummary } from "./cash";
import { computePositionMetrics } from "./positionMetrics";
import { resolveSector } from "./sectors";
import { computeStrategyStats } from "./strategyStats";
import type { CashDeposit, CustomSector, Position, Quote, Strategy, WatchlistItem } from "./types";

/**
 * A complete prompt asking Claude for a portfolio review and a buy / hold /
 * trim / sell plan, built from the book as it stands: cash, every holding with
 * its plan and journal, the strategies they follow, past trades and the
 * watchlist. Plain text the user copies into Claude; nothing is sent anywhere.
 */
export interface StrategyPromptInput {
  now: Date;
  startingCash: number;
  cashDeposits: CashDeposit[];
  positions: Position[];
  strategies: Strategy[];
  watchlist: WatchlistItem[];
  customSectors: CustomSector[];
  quotes: Map<string, Quote>;
}

/** Exact dollars with cents, for a prompt (the app's display format rounds large amounts). */
export function usd(value: number, signed = false): string {
  const text = Math.abs(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value < 0) return `-${text}`;
  return signed && value > 0 ? `+${text}` : text;
}

/** A fraction as a percent: 0.155 → "15.5%". */
function pct(value: number, signed = false): string {
  const text = `${Math.abs(value * 100).toFixed(1)}%`;
  if (value < 0) return `-${text}`;
  return signed && value > 0 ? `+${text}` : text;
}

const day = (iso: string) => format(new Date(iso), "yyyy-MM-dd");
const shares = (n: number) => `${Number(n.toFixed(4))}`;
/** Table cells can't hold pipes or line breaks. */
const cell = (text: string) => text.replace(/\|/g, "/").replace(/\s*\n\s*/g, " ").trim();

function strategyNames(position: Position, strategies: Strategy[]): string[] {
  const named = position.strategyIds
    .map((id) => strategies.find((s) => s.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  return [...named, ...position.customTags];
}

/** Every open lot of one symbol, folded into one holding. */
export interface Holding {
  symbol: string;
  sector: string;
  lots: Position[];
  shares: number;
  costBasis: number;
  avgCost: number;
  price: number | null;
  changePct: number | null;
  quoteAsOf: string | null;
  marketValue: number;
  unrealizedPnl: number | null;
  realizedPnl: number;
  firstEntry: string | null;
  daysHeld: number;
  strategies: string[];
}

export function collectHoldings(
  positions: Position[],
  quotes: Map<string, Quote>,
  strategies: Strategy[],
  customSectors: CustomSector[]
): Holding[] {
  const bySymbol = new Map<string, Position[]>();
  for (const p of positions) {
    if (p.status !== "open") continue;
    if (computePositionMetrics(p, null).openQty <= 0) continue;
    bySymbol.set(p.symbol, [...(bySymbol.get(p.symbol) ?? []), p]);
  }

  const holdings: Holding[] = [];
  for (const [symbol, lots] of bySymbol) {
    const quote = quotes.get(symbol);
    const price = quote?.price ?? null;
    let qty = 0;
    let costBasis = 0;
    let realizedPnl = 0;
    let daysHeld = 0;
    const firstDates: string[] = [];
    for (const lot of lots) {
      const m = computePositionMetrics(lot, price);
      qty += m.openQty;
      costBasis += m.costBasis;
      realizedPnl += m.realizedPnl;
      daysHeld = Math.max(daysHeld, m.daysHeld);
      firstDates.push(...lot.entries.map((f) => f.date));
    }
    const avgCost = qty > 0 ? costBasis / qty : 0;
    holdings.push({
      symbol,
      sector: resolveSector(symbol, customSectors).name,
      lots,
      shares: qty,
      costBasis,
      avgCost,
      price,
      changePct: quote?.changePct ?? null,
      quoteAsOf: quote?.asOf ?? null,
      marketValue: (price ?? avgCost) * qty,
      unrealizedPnl: price === null ? null : (price - avgCost) * qty,
      realizedPnl,
      firstEntry: firstDates.sort()[0] ?? null,
      daysHeld,
      strategies: Array.from(new Set(lots.flatMap((l) => strategyNames(l, strategies)))),
    });
  }
  return holdings.sort((a, b) => b.marketValue - a.marketValue);
}

/** How far the price sits from a level, as a share of the price: negative = below. */
function distance(level: number, price: number | null): string {
  if (price === null || price <= 0) return "";
  return ` (${pct((level - price) / price, true)} from last price)`;
}

function holdingDetail(h: Holding, total: number): string[] {
  const lines: string[] = [`### ${h.symbol}`];
  const weight = total > 0 ? pct(h.marketValue / total) : "n/a";
  lines.push(
    `- ${shares(h.shares)} shares, average cost ${usd(h.avgCost)}, cost basis ${usd(h.costBasis)}`,
    h.price === null
      ? `- Last price: no quote available (valued at average cost)`
      : `- Last price ${usd(h.price)}${h.changePct === null ? "" : ` (${h.changePct >= 0 ? "+" : ""}${h.changePct.toFixed(2)}% today)`}, market value ${usd(h.marketValue)}, ${weight} of the portfolio`,
    h.unrealizedPnl === null
      ? `- Unrealized P&L: unknown until a price arrives`
      : `- Unrealized P&L ${usd(h.unrealizedPnl, true)} (${h.costBasis > 0 ? pct(h.unrealizedPnl / h.costBasis, true) : "n/a"})`
  );
  if (h.realizedPnl !== 0) lines.push(`- Already realized on partial sells: ${usd(h.realizedPnl, true)}`);
  lines.push(`- Held ${h.daysHeld} days (first buy ${h.firstEntry ? day(h.firstEntry) : "unknown"}); sector: ${h.sector}`);
  lines.push(`- Strategy: ${h.strategies.length > 0 ? h.strategies.join(", ") : "none tagged"}`);

  for (const [i, lot] of h.lots.entries()) {
    const label = h.lots.length > 1 ? `Lot ${i + 1}: ` : "";
    const plan: string[] = [];
    plan.push(lot.stop !== null ? `stop ${usd(lot.stop)}${distance(lot.stop, h.price)}` : "no stop set");
    plan.push(lot.target !== null ? `target ${usd(lot.target)}${distance(lot.target, h.price)}` : "no target set");
    lines.push(`- ${label}Plan: ${plan.join("; ")}`);
    const buys = lot.entries.map((f) => `${day(f.date)} ${shares(f.qty)} @ ${usd(f.price)}`).join(", ");
    lines.push(`- ${label}Buys: ${buys}`);
    if (lot.exits.length > 0) {
      lines.push(`- ${label}Partial sells: ${lot.exits.map((f) => `${day(f.date)} ${shares(f.qty)} @ ${usd(f.price)}`).join(", ")}`);
    }
    if (lot.thesis.trim()) lines.push(`- ${label}Thesis: ${cell(lot.thesis)}`);
    const notes = [...lot.notes].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    for (const n of notes) {
      const at = n.priceAtNote !== null ? ` (price then ${usd(n.priceAtNote)})` : "";
      lines.push(`- ${label}Journal ${day(n.date)}${at}: ${cell(n.text)}`);
    }
  }
  return lines;
}

export function buildStrategyPrompt(input: StrategyPromptInput): string {
  const { now, startingCash, cashDeposits, positions, strategies, watchlist, customSectors, quotes } = input;
  const cash = computeCashSummary(startingCash, positions, cashDeposits);
  const holdings = collectHoldings(positions, quotes, strategies, customSectors);
  const positionsValue = holdings.reduce((a, h) => a + h.marketValue, 0);
  const total = cash.cash + positionsValue;
  const change = total - cash.capital;
  const unpriced = holdings.filter((h) => h.price === null).map((h) => h.symbol);
  const unrealized = holdings.reduce((a, h) => a + (h.unrealizedPnl ?? 0), 0);
  const realized = positions.reduce((a, p) => a + computePositionMetrics(p, null).realizedPnl, 0);
  const quoteTimes = holdings
    .map((h) => h.quoteAsOf)
    .filter((t): t is string => Boolean(t))
    .sort();
  const latestQuote = quoteTimes.at(-1);

  const out: string[] = [];
  out.push(
    "# Portfolio review and plan",
    "",
    "You are an experienced swing trader and portfolio analyst reviewing my US stock portfolio. Below is everything my trade journal holds: cash, every open position with its plan and journal, the rule sets I trade by, my closed trades and my watchlist. Give me a full analysis of the portfolio as it stands and a strategy going forward, with a clear buy more / hold / trim / sell call for every holding.",
    "",
    "If you can look up current prices, news, earnings dates and charts, do so and say what you found. If not, say that you're working only from the data below. Prices may be delayed.",
    "",
    "## Account",
    `- Exported: ${format(now, "yyyy-MM-dd HH:mm")} (my local time)`,
    `- Prices: ${latestQuote ? `latest quote ${format(new Date(latestQuote), "yyyy-MM-dd HH:mm")}` : "no live quotes yet"}${unpriced.length > 0 ? `; no price for ${unpriced.join(", ")} (valued at average cost)` : ""}`,
    "- Currency: US dollars",
    `- **Cash available to invest: ${usd(cash.cash)}** (${total > 0 ? pct(cash.cash / total) : "n/a"} of the portfolio)`,
    `- Open positions: ${usd(positionsValue)} across ${holdings.length} ${holdings.length === 1 ? "stock" : "stocks"}`,
    `- Total portfolio value: ${usd(total)}`,
    `- Capital put in: ${usd(cash.capital)} (starting cash ${usd(cash.startingCash)}${cashDeposits.length > 0 ? ` + ${cashDeposits.length} ${cashDeposits.length === 1 ? "deposit" : "deposits"} worth ${usd(cash.totalDeposited)}` : ""})`,
    `- Change since start: ${usd(change, true)}${cash.capital > 0 ? ` (${pct(change / cash.capital, true)})` : ""}`,
    `- Realized P&L to date: ${usd(realized, true)}; unrealized on open positions: ${usd(unrealized, true)}`,
    ""
  );

  out.push("## Open positions", "");
  if (holdings.length === 0) {
    out.push("None: the portfolio is all cash.", "");
  } else {
    out.push(
      "| Symbol | Sector | Shares | Avg cost | Last price | Today | Market value | Weight | Unrealized P&L | Strategy |",
      "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |"
    );
    for (const h of holdings) {
      out.push(
        `| ${h.symbol} | ${cell(h.sector)} | ${shares(h.shares)} | ${usd(h.avgCost)} | ${h.price === null ? "n/a" : usd(h.price)} | ${h.changePct === null ? "n/a" : `${h.changePct >= 0 ? "+" : ""}${h.changePct.toFixed(2)}%`} | ${usd(h.marketValue)} | ${total > 0 ? pct(h.marketValue / total) : "n/a"} | ${h.unrealizedPnl === null ? "n/a" : `${usd(h.unrealizedPnl, true)} (${h.costBasis > 0 ? pct(h.unrealizedPnl / h.costBasis, true) : "n/a"})`} | ${cell(h.strategies.join(", ") || "none")} |`
      );
    }
    out.push("");
    for (const h of holdings) out.push(...holdingDetail(h, total), "");
  }

  const sectorTotals = new Map<string, number>();
  for (const h of holdings) sectorTotals.set(h.sector, (sectorTotals.get(h.sector) ?? 0) + h.marketValue);
  if (sectorTotals.size > 0) {
    out.push("## Sector exposure", "");
    for (const [name, value] of [...sectorTotals].sort((a, b) => b[1] - a[1])) {
      out.push(`- ${name}: ${usd(value)} (${total > 0 ? pct(value / total) : "n/a"})`);
    }
    out.push(`- Cash: ${usd(cash.cash)} (${total > 0 ? pct(cash.cash / total) : "n/a"})`, "");
  }

  out.push("## My strategies (rule sets)", "");
  if (strategies.length === 0) {
    out.push("None written down yet.", "");
  } else {
    for (const s of strategies) {
      const stats = computeStrategyStats(s.id, positions);
      const record =
        stats.closedCount > 0
          ? `${stats.totalCount} trades, ${stats.closedCount} closed, win rate ${pct(stats.winRate ?? 0)}, average return ${pct(stats.avgReturnPct ?? 0, true)}`
          : `${stats.totalCount} ${stats.totalCount === 1 ? "trade" : "trades"}, none closed yet`;
      out.push(
        `### ${s.name}`,
        `- Entry rule: ${s.entryRule.trim() ? cell(s.entryRule) : "not written"}`,
        `- Exit rule: ${s.exitRule.trim() ? cell(s.exitRule) : "not written"}`,
        `- Record: ${record}`,
        ""
      );
    }
  }

  const closed = positions
    .filter((p) => p.status === "closed" && p.exits.length > 0)
    .map((p) => ({ p, m: computePositionMetrics(p, null) }))
    .sort((a, b) => (b.p.exits.at(-1)?.date ?? "").localeCompare(a.p.exits.at(-1)?.date ?? ""));
  out.push("## Closed trades", "");
  if (closed.length === 0) {
    out.push("None yet.", "");
  } else {
    out.push(
      "| Symbol | Bought | Sold | Shares | Avg entry | Avg exit | Realized P&L | Return | Days | Strategy |",
      "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |"
    );
    for (const { p, m } of closed) {
      const firstBuy = [...p.entries].sort((a, b) => a.date.localeCompare(b.date))[0];
      const lastSell = [...p.exits].sort((a, b) => b.date.localeCompare(a.date))[0];
      out.push(
        `| ${p.symbol} | ${firstBuy ? day(firstBuy.date) : "n/a"} | ${day(lastSell.date)} | ${shares(m.totalQtyExited)} | ${usd(m.avgEntryPrice)} | ${m.avgExitPrice === null ? "n/a" : usd(m.avgExitPrice)} | ${usd(m.realizedPnl, true)} | ${m.returnPct === null ? "n/a" : pct(m.returnPct, true)} | ${m.daysHeld} | ${cell(strategyNames(p, strategies).join(", ") || "none")} |`
      );
    }
    out.push("");
  }

  const held = new Set(holdings.map((h) => h.symbol));
  const watching = watchlist.filter((w) => !held.has(w.symbol));
  out.push("## Watchlist (not held)", "");
  if (watching.length === 0) {
    out.push("Nothing else on the watchlist.", "");
  } else {
    for (const w of watching) {
      const q = quotes.get(w.symbol);
      const price = q?.price != null ? ` at ${usd(q.price)}${q.changePct != null ? ` (${q.changePct >= 0 ? "+" : ""}${q.changePct.toFixed(2)}% today)` : ""}` : "";
      out.push(`- ${w.symbol}${price}${w.note?.trim() ? `: ${cell(w.note)}` : ""}`);
    }
    out.push("");
  }

  out.push(
    "## What I want from you",
    "",
    "1. **Portfolio health:** concentration, sector balance, how much is in cash, and the biggest risks right now.",
    "2. **Each open position:** one call (buy more, hold, trim or sell) with the reasoning. Check it against the rules of the strategy it's tagged with and against my thesis, say whether my stop and target still make sense, and give the price levels that would change your call.",
    `3. **Using the cash:** how to deploy the ${usd(cash.cash)} available, or why to keep it. Give specific share counts and dollar amounts that fit within the cash, and say whether anything on my watchlist is worth starting.`,
    "4. **Strategy check:** which of my rule sets are working, judging by my closed trades, and what to change.",
    "5. **Action list:** a short, prioritized list of what to do next, with exact orders (symbol, buy or sell, shares, price or condition).",
    "",
    "Keep the numbers consistent with the data above, and say clearly where you're making an assumption."
  );

  return out.join("\n");
}
