"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Card, CardHeader, CardTitle, CardSubtitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { FormField, inputClass, textareaClass } from "./FormField";
import { StrategyTagPicker } from "./StrategyTagPicker";
import { MissingEntry } from "./MissingEntry";
import { FillSizeField, FillSizeToggle, useFillSize } from "./FillSize";
import { leaveForm } from "./leaveForm";
import { usePositionStore } from "@/store/usePositionStore";
import { parseDateInputAsLocal, todayDateInputValue } from "@/lib/date";
import { canChangeSymbol, checkFillQty, fillQtyBounds } from "@/lib/editEntry";
import type { Fill, Position } from "@/lib/types";

/** Which recorded buy to edit: a position and one of its entry fills. */
export interface FillRef {
  positionId: string;
  fillId: string;
}

/**
 * Buy shares, or, with `edit`, change a recorded buy. Editing opens the same
 * form prefilled with the buy and its position's plan (strategy, thesis, stop,
 * target), which are saved too.
 */
export function BuyForm({ edit }: { edit?: FillRef }) {
  const positions = usePositionStore((s) => s.positions);
  if (!edit) return <BuyFormFields />;
  const position = positions.find((p) => p.id === edit.positionId);
  const fill = position?.entries.find((f) => f.id === edit.fillId);
  if (!position || !fill) return <MissingEntry what="buy" />;
  return <BuyFormFields editing={{ position, fill }} />;
}

function BuyFormFields({ editing }: { editing?: { position: Position; fill: Fill } }) {
  const router = useRouter();
  const positions = usePositionStore((s) => s.positions);
  const strategies = usePositionStore((s) => s.strategies);
  const addPosition = usePositionStore((s) => s.addPosition);
  const addFill = usePositionStore((s) => s.addFill);
  const updateFill = usePositionStore((s) => s.updateFill);
  const updatePosition = usePositionStore((s) => s.updatePosition);

  const position = editing?.position;
  const fill = editing?.fill;

  const [symbol, setSymbol] = useState(position?.symbol ?? "");
  const [strategyIds, setStrategyIds] = useState<string[]>(position?.strategyIds ?? []);
  const [customTags, setCustomTags] = useState<string[]>(position?.customTags ?? []);
  const [thesis, setThesis] = useState(position?.thesis ?? "");
  const [stop, setStop] = useState(position?.stop != null ? String(position.stop) : "");
  const [target, setTarget] = useState(position?.target != null ? String(position.target) : "");

  const [price, setPrice] = useState(fill ? String(fill.price) : "");
  const size = useFillSize(fill);
  const [date, setDate] = useState(fill ? format(new Date(fill.date), "yyyy-MM-dd") : todayDateInputValue());
  const [error, setError] = useState<string | null>(null);

  const trimmedSymbol = symbol.trim().toUpperCase();
  const symbolLocked = position !== undefined && !canChangeSymbol(position);
  // When adding, a buy of a symbol already held tops up that position instead of starting one.
  const existingOpen = useMemo(
    () => (editing ? undefined : positions.find((p) => p.symbol === trimmedSymbol && p.status === "open")),
    [editing, positions, trimmedSymbol]
  );
  const minQty = position && fill ? fillQtyBounds(position, "entry", fill.id).min : 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!trimmedSymbol) return;

    const p = parseFloat(price);
    const q = size.shares(price) ?? NaN;
    if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(q) || q <= 0) {
      setError(`Enter a price and ${size.mode === "amount" ? "an amount" : "a share count"} above zero.`);
      return;
    }
    const fillDate = parseDateInputAsLocal(date).toISOString();
    const plan = {
      strategyIds,
      customTags,
      thesis,
      stop: stop ? parseFloat(stop) : null,
      target: target ? parseFloat(target) : null,
    };

    if (position && fill) {
      const qtyError = checkFillQty(position, "entry", fill.id, q);
      if (qtyError) {
        setError(qtyError);
        return;
      }
      updateFill(position.id, "entry", fill.id, { date: fillDate, price: p, qty: q });
      updatePosition(position.id, { ...plan, ...(symbolLocked ? {} : { symbol: trimmedSymbol }) });
      leaveForm(router);
      return;
    }

    const newFill = { id: `fill-${Date.now()}`, date: fillDate, price: p, qty: q };

    if (existingOpen) {
      addFill(existingOpen.id, "entry", newFill);
      router.push(`/positions/${existingOpen.id}`);
      return;
    }

    const id = `pos-${Date.now()}`;
    const now = new Date().toISOString();
    addPosition({
      id,
      symbol: trimmedSymbol,
      status: "open",
      ...plan,
      entries: [newFill],
      exits: [],
      notes: [],
      isSeed: false,
      createdAt: now,
      updatedAt: now,
    });
    router.push(`/positions/${id}`);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{editing ? "Edit buy" : "Buy shares"}</CardTitle>
            <CardSubtitle>
              {editing
                ? `Changes this buy and the plan for your ${position!.symbol} position`
                : existingOpen
                  ? `Adds to your existing open ${trimmedSymbol} position`
                  : "New symbol, strategy, and plan"}
            </CardSubtitle>
          </div>
        </CardHeader>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <FormField
            label="Symbol"
            hint={symbolLocked ? "Shared with this position's other buys and sells" : undefined}
          >
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              className={inputClass}
              placeholder="AAPL"
              disabled={symbolLocked}
            />
          </FormField>
          {!existingOpen && (
            <>
              <FormField label="Stop (optional)">
                <input type="number" step="0.01" value={stop} onChange={(e) => setStop(e.target.value)} className={inputClass} />
              </FormField>
              <FormField label="Target (optional)">
                <input type="number" step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass} />
              </FormField>
            </>
          )}
        </div>
        {!existingOpen && (
          <div className="mt-4 space-y-4">
            <FormField label="Strategy Notes">
              <StrategyTagPicker
                strategies={strategies}
                strategyIds={strategyIds}
                customTags={customTags}
                onChangeStrategyIds={setStrategyIds}
                onChangeCustomTags={setCustomTags}
              />
            </FormField>
            <FormField label="Thesis">
              <textarea value={thesis} onChange={(e) => setThesis(e.target.value)} className={textareaClass} rows={3} />
            </FormField>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Fill</CardTitle>
            <CardSubtitle>The buy execution — price, size, and date</CardSubtitle>
          </div>
          <FillSizeToggle size={size} price={price} />
        </CardHeader>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <FormField label="Price">
            <input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass} />
          </FormField>
          <FillSizeField size={size} price={price} note={minQty > 0 ? `At least ${minQty} sh (already sold)` : undefined} />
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
        {editing && (
          <Button type="button" variant="ghost" onClick={() => leaveForm(router)}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary">
          {editing ? "Save changes" : "Buy shares"}
        </Button>
      </div>
    </form>
  );
}
