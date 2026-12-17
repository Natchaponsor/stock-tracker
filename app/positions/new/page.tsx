"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useHydrated } from "@/hooks/useHydrated";
import { Skeleton } from "@/components/ui/Skeleton";
import { BuyForm } from "@/components/form/BuyForm";
import { SellForm } from "@/components/form/SellForm";
import { usePositionStore } from "@/store/usePositionStore";
import { fillKind } from "@/lib/editEntry";

/**
 * Buy or sell shares (`?mode=buy|sell`). With `?position=<id>&fill=<id>` (from
 * the Recorded log) the same form opens prefilled to edit that buy or sell; the
 * fill itself says which form it is.
 */
function NewPositionContent() {
  const hydrated = useHydrated();
  const params = useSearchParams();
  const positions = usePositionStore((s) => s.positions);
  const positionId = params.get("position");
  const fillId = params.get("fill");
  const edit = positionId && fillId ? { positionId, fillId } : undefined;

  const position = edit ? positions.find((p) => p.id === edit.positionId) : undefined;
  const editKind = position && edit ? fillKind(position, edit.fillId) : null;
  const mode = edit ? (editKind === "exit" ? "sell" : "buy") : params.get("mode") === "sell" ? "sell" : "buy";
  const title = `${edit ? "Edit" : mode === "sell" ? "Sell" : "Buy"} ${edit ? (mode === "sell" ? "Sell" : "Buy") : "Shares"}`;

  return (
    <div className="space-y-6">
      <h1 className="ns-title text-ns-ink">{title}</h1>
      {hydrated ? (
        mode === "sell" ? (
          <SellForm key={fillId ?? "new"} edit={edit} />
        ) : (
          <BuyForm key={fillId ?? "new"} edit={edit} />
        )
      ) : (
        <Skeleton className="h-96" />
      )}
    </div>
  );
}

export default function NewPositionPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <NewPositionContent />
    </Suspense>
  );
}
