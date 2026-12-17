"use client";

import { useId, useState } from "react";
import { formatCurrency } from "@/lib/format";
import { amountFor, formatShares, roundCents, sharesFor, type SizeMode } from "@/lib/fillSize";
import { inputClass } from "./FormField";

/**
 * The size of a buy or sell, typed as a dollar amount (the default) or as
 * shares. `initial` prefills it from a recorded fill when editing.
 */
export function useFillSize(initial?: { qty: number; price: number }) {
  const initialAmount = initial ? String(roundCents(initial.qty * initial.price)) : "";
  const [mode, setMode] = useState<SizeMode>("amount");
  const [value, setValue] = useState(initialAmount);

  /** The shares this stands for at `price`; see `sharesFor` for `max`. */
  function shares(price: string, max?: number): number | null {
    // An edit whose amount and price are untouched keeps its exact share count,
    // whatever rounding the amount went through.
    if (initial && mode === "amount" && value === initialAmount && price === String(initial.price)) return initial.qty;
    return sharesFor(mode, value, price, max);
  }

  /** Switch how the size is typed, carrying over what is already entered. */
  function switchTo(next: SizeMode, price: string) {
    if (next === mode) return;
    const qty = shares(price);
    if (qty !== null) {
      const amount = amountFor(qty, price);
      setValue(next === "shares" ? formatShares(qty) : amount !== null ? String(amount) : "");
    }
    setMode(next);
  }

  return { mode, value, setValue, shares, switchTo };
}

export type FillSize = ReturnType<typeof useFillSize>;

/** Amount or Shares: a small switch for a card header. */
export function FillSizeToggle({ size, price }: { size: FillSize; price: string }) {
  const option = (mode: SizeMode, label: string) => (
    <button
      type="button"
      aria-pressed={size.mode === mode}
      onClick={() => size.switchTo(mode, price)}
      className="px-3! py-1! text-[13px]!"
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Enter the size as" className="oc-seg shrink-0 p-0.5!">
      {option("amount", "Amount")}
      {option("shares", "Shares")}
    </div>
  );
}

/**
 * The size input. Its hint shows the other side of the conversion (≈ shares
 * for an amount, = dollars for shares) plus any `note`, such as a limit.
 */
export function FillSizeField({
  size,
  price,
  max,
  note,
}: {
  size: FillSize;
  price: string;
  max?: number;
  note?: string;
}) {
  const id = useId();
  const qty = size.shares(price, max);
  const amount = qty !== null ? amountFor(qty, price) : null;
  const conversion =
    size.mode === "amount"
      ? qty !== null
        ? `≈ ${formatShares(qty)} sh`
        : size.value && !price
          ? "Add the price to see the shares"
          : null
      : amount !== null
        ? `= ${formatCurrency(amount, { exact: true })}`
        : null;
  const hint = [conversion, note].filter(Boolean).join(" · ");

  return (
    <div>
      <label htmlFor={id} className="oc-field-label">
        {size.mode === "amount" ? "Amount ($)" : "Shares"}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step="any"
        min="0"
        value={size.value}
        onChange={(e) => size.setValue(e.target.value)}
        placeholder={size.mode === "amount" ? "500" : "10"}
        className={inputClass}
      />
      {hint && <span className="ns-caption mt-1.5 block font-normal text-ns-ink-subtle">{hint}</span>}
    </div>
  );
}
