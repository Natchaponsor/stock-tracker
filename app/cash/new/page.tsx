"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useHydrated } from "@/hooks/useHydrated";
import { Skeleton } from "@/components/ui/Skeleton";
import { CashDepositForm } from "@/components/form/CashDepositForm";

/** Add cash, or with `?edit=<deposit id>` (from the Recorded log) change a logged deposit. */
function AddCashContent() {
  const hydrated = useHydrated();
  const editId = useSearchParams().get("edit") ?? undefined;
  return (
    <div className="space-y-6">
      <h1 className="ns-title text-ns-ink">{editId ? "Edit Cash" : "Add Cash"}</h1>
      {hydrated ? <CashDepositForm key={editId} editId={editId} /> : <Skeleton className="h-96" />}
    </div>
  );
}

export default function AddCashPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <AddCashContent />
    </Suspense>
  );
}
