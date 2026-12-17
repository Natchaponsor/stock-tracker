"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader, CardTitle, CardSubtitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { FormField, inputClass } from "./FormField";
import { usePositionStore } from "@/store/usePositionStore";
import { computePositionMetrics } from "@/lib/positionMetrics";
import { allocateFifoSell } from "@/lib/portfolio";
import type { Fill, Position } from "@/lib/types";
import { parseDateInputAsLocal, todayDateInputValue } from "@/lib/date";
import { format } from "date-fns";
import { checkFillQty, fillQtyBounds } from "@/lib/editEntry";
import { amountFor, formatShares } from "@/lib/fillSize";
import { formatCurrency } from "@/lib/format";
import { MissingEntry } from "./MissingEntry";
import { leaveForm } from "./leaveForm";
import { FillSizeField, FillSizeToggle, useFillSize } from "./FillSize";
import type { FillRef } from "./BuyForm";

/** Sell shares, or, with `edit`, change one recorded sell (its price, shares and date). */
export function SellForm({ edit }: { edit?: FillRef }) {
  const positions = usePositionStore((s) => s.positions);
  if (!edit) return <NewSellForm />;
  const position = positions.find((p) => p.id === edit.positionId);
  const fill = position?.exits.find((f) => f.id === edit.fillId);
  if (!position || !fill) return <MissingEntry what="sell" />;
  return <EditSellForm position={position} fill={fill} />;
}

/**
 * The sell form prefilled with one recorded sell. The symbol stays: the sale
 * belongs to its position. A FIFO sell across several lots is logged as one
 * row per lot, so this changes the row that was opened.
 */
function EditSellForm({ position, fill }: { position: Position; fill: Fill }) {
  const router = useRouter();
  const updateFill = usePositionStore((s) => s.updateFill);
  const [price, setPrice] = useState(String(fill.price));
  const size = useFillSize(fill);
  const [date, setDate] = useState(format(new Date(fill.date), "yyyy-MM-dd"));
  const [error, setError] = useState<string | null>(null);
  const { max } = fillQtyBounds(position, "exit", fill.id);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const p = parseFloat(price);
    if (!Number.isFinite(p) || p <= 0) {
      setError("Enter a price above zero.");
      return;
    }
    const q = size.shares(price, max) ?? NaN;
    const qtyError = checkFillQty(position, "exit", fill.id, q);
    if (qtyError) {
      setError(qtyError);
      return;
    }
    updateFill(position.id, "exit", fill.id, { date: parseDateInputAsLocal(date).toISOString(), price: p, qty: q });
    leaveForm(router);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Edit sell</CardTitle>
            <CardSubtitle>Change the price, size or date of this {position.symbol} sale</CardSubtitle>
          </div>
          <FillSizeToggle size={size} price={price} />
        </CardHeader>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <FormField label="Symbol" hint="A sale stays with its position">
            <select value={position.symbol} disabled className={inputClass}>
              <option value={position.symbol}>{position.symbol}</option>
            </select>
          </FormField>
          <FormField label="Price">
            <input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass} />
          </FormField>
          <FillSizeField size={size} price={price} max={max} note={sellAllNote(max, price)} />
          <FormField label="Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </FormField>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-ns-danger">
            {error}
          </p>
        )}
      </Card>

      <div className="flex gap-3">
        <Button type="button" variant="ghost" onClick={() => leaveForm(router)}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Save changes
        </Button>
      </div>
    </form>
  );
}

/** "Max 12 sh ($2,253.12)": the whole holding, in dollars too once there's a price. */
function sellAllNote(openQty: number, price: string): string {
  const all = amountFor(openQty, price);
  return `Max ${formatShares(openQty)} sh${all !== null ? ` (${formatCurrency(all, { exact: true })})` : ""}`;
}

function NewSellForm() {
  const router = useRouter();
  const positions = usePositionStore((s) => s.positions);
  const addFill = usePositionStore((s) => s.addFill);
  const closePosition = usePositionStore((s) => s.closePosition);

  // Grouped by symbol, not by individual position — the user picks what to sell,
  // not which lot; a sell is allocated across open lots oldest-first (FIFO).
  const bySymbol = useMemo(() => {
    const groups = new Map<string, typeof positions>();
    for (const p of positions) {
      if (p.status !== "open") continue;
      if (computePositionMetrics(p, null).openQty <= 0) continue;
      const list = groups.get(p.symbol) ?? [];
      list.push(p);
      groups.set(p.symbol, list);
    }
    return Array.from(groups.entries())
      .map(([symbol, lots]) => ({
        symbol,
        lots,
        openQty: lots.reduce((a, p) => a + computePositionMetrics(p, null).openQty, 0),
      }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [positions]);

  const [symbol, setSymbol] = useState(bySymbol[0]?.symbol ?? "");
  const [price, setPrice] = useState("");
  const size = useFillSize();
  const [date, setDate] = useState(todayDateInputValue());
  const [error, setError] = useState<string | null>(null);

  const selected = bySymbol.find((g) => g.symbol === symbol);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selected) return;

    const p = parseFloat(price);
    const q = size.shares(price, selected.openQty) ?? NaN;
    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(q) || q <= 0) {
      setError(`Enter a price and ${size.mode === "amount" ? "an amount" : "a share count"} above zero.`);
      return;
    }

    const allocations = allocateFifoSell(selected.lots, q);
    if (!allocations) {
      setError(`You only hold ${formatShares(selected.openQty)} shares of ${selected.symbol}.`);
      return;
    }

    const fillDate = parseDateInputAsLocal(date).toISOString();
    allocations.forEach((alloc, i) => {
      addFill(alloc.positionId, "exit", {
        id: `fill-${Date.now()}-${i}`,
        date: fillDate,
        price: p,
        qty: alloc.qty,
      });
      if (alloc.willFullyClose) closePosition(alloc.positionId);
    });

    router.push(`/positions/${allocations[allocations.length - 1].positionId}`);
  }

  if (bySymbol.length === 0) {
    return (
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Sell shares</CardTitle>
            <CardSubtitle>You don&apos;t hold any outstanding shares to sell right now.</CardSubtitle>
          </div>
        </CardHeader>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Sell shares</CardTitle>
            <CardSubtitle>
              Sell all or part of a holding you currently have open — oldest shares sell first (FIFO)
            </CardSubtitle>
          </div>
          <FillSizeToggle size={size} price={price} />
        </CardHeader>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <FormField label="Symbol">
            <select value={symbol} onChange={(e) => setSymbol(e.target.value)} className={inputClass}>
              {bySymbol.map((g) => (
                <option key={g.symbol} value={g.symbol}>
                  {g.symbol} — {g.openQty} sh open
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Price">
            <input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass} />
          </FormField>
          <FillSizeField size={size} price={price} max={selected?.openQty} note={selected ? sellAllNote(selected.openQty, price) : undefined} />
          <FormField label="Date">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </FormField>
        </div>
        {error && <p className="mt-3 text-sm text-ns-danger">{error}</p>}
      </Card>

      <Button type="submit" variant="primary">
        Sell shares
      </Button>
    </form>
  );
}
