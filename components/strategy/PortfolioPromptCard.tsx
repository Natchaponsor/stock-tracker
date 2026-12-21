"use client";

import { useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Check, Copy, RefreshCw, Sparkles } from "lucide-react";
import { Card, CardHeader, CardTitle, CardSubtitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { textareaClass } from "@/components/form/FormField";
import { usePositionStore } from "@/store/usePositionStore";
import { useQuotes } from "@/hooks/useQuotes";
import { useRefreshPrices } from "@/hooks/useRefreshPrices";
import { buildStrategyPrompt, collectHoldings, usd } from "@/lib/strategyPrompt";
import { computeCashSummary } from "@/lib/cash";

const NO_EXTRA_SYMBOLS: string[] = [];

/**
 * Builds, on request, a complete prompt asking Claude for a portfolio review and
 * a buy / hold / trim / sell plan: cash available, every holding with its plan
 * and journal, the strategies, closed trades and the watchlist. Generating takes
 * a fresh price fix first. The prompt is only copied, never sent anywhere.
 */
export function PortfolioPromptCard() {
  const startingCash = usePositionStore((s) => s.startingCash);
  const cashDeposits = usePositionStore((s) => s.cashDeposits);
  const positions = usePositionStore((s) => s.positions);
  const strategies = usePositionStore((s) => s.strategies);
  const watchlist = usePositionStore((s) => s.watchlist);
  const customSectors = usePositionStore((s) => s.customSectors);
  const hidden = usePositionStore((s) => s.hidePnl);
  // Open positions and the watchlist are tracked app-wide, so this covers both.
  const { quotes } = useQuotes(NO_EXTRA_SYMBOLS);
  const { refresh, refreshing } = useRefreshPrices();

  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const promptRef = useRef<HTMLTextAreaElement>(null);

  // Rebuilt whenever the book or prices change after generating, so the prompt
  // always matches what the rest of the app shows.
  const prompt = useMemo(
    () =>
      generatedAt
        ? buildStrategyPrompt({
            now: generatedAt,
            startingCash,
            cashDeposits,
            positions,
            strategies,
            watchlist,
            customSectors,
            quotes,
          })
        : "",
    [generatedAt, startingCash, cashDeposits, positions, strategies, watchlist, customSectors, quotes]
  );

  const summary = useMemo(() => {
    const holdings = collectHoldings(positions, quotes, strategies, customSectors);
    const { cash } = computeCashSummary(startingCash, positions, cashDeposits);
    return { holdings: holdings.length, cash };
  }, [positions, quotes, strategies, customSectors, startingCash, cashDeposits]);

  async function generate() {
    setCopy("idle");
    await refresh();
    setGeneratedAt(new Date());
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopy("copied");
      setTimeout(() => setCopy((c) => (c === "copied" ? "idle" : c)), 2500);
    } catch {
      // Clipboard blocked: select the text so it can be copied by hand. The hint
      // stays until the next generate or copy.
      promptRef.current?.select();
      setCopy("manual");
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Ask Claude for a portfolio plan</CardTitle>
          <CardSubtitle>
            A complete prompt with your holdings, cash and strategies, asking for a buy, hold or sell call on each
            position.
          </CardSubtitle>
        </div>
      </CardHeader>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant={generatedAt ? "secondary" : "primary"} onClick={generate} disabled={refreshing}>
            {generatedAt ? (
              <RefreshCw className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {refreshing ? "Getting latest prices…" : generatedAt ? "Regenerate" : "Generate prompt"}
          </Button>
          {generatedAt && (
            <Button variant="primary" onClick={copyPrompt} disabled={refreshing}>
              {copy === "copied" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copy === "copied" ? "Copied" : "Copy prompt"}
            </Button>
          )}
        </div>

        <p className="ns-caption text-ns-ink-muted">
          {generatedAt
            ? `Generated ${format(generatedAt, "MMM d, h:mm a")} · ${summary.holdings} ${summary.holdings === 1 ? "holding" : "holdings"}`
            : `Takes the latest prices first. Includes ${summary.holdings} ${summary.holdings === 1 ? "holding" : "holdings"}`}
          {hidden ? "" : ` · ${usd(summary.cash)} cash available`}
        </p>

        {copy === "manual" && (
          <p role="status" className="ns-caption text-ns-ink-muted">
            {hidden
              ? "Copying is blocked here. Show amounts to see the prompt and copy it by hand."
              : "Copying is blocked here. The prompt is selected: press ⌘C or Ctrl+C."}
          </p>
        )}

        {generatedAt &&
          (hidden ? (
            <p className="rounded-ns-md bg-ns-sunken px-4 py-3 text-sm text-ns-ink-muted">
              The preview is hidden while amounts are hidden. Copy prompt still copies the full prompt.
            </p>
          ) : (
            <textarea
              ref={promptRef}
              readOnly
              value={prompt}
              rows={14}
              aria-label="Portfolio prompt"
              className={`${textareaClass} resize-y font-mono text-[12.5px] leading-relaxed`}
            />
          ))}
      </div>
    </Card>
  );
}
