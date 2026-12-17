"use client";

import { useHydrated } from "@/hooks/useHydrated";
import { Skeleton } from "@/components/ui/Skeleton";
import { StrategyManager } from "@/components/strategy/StrategyManager";
import { PortfolioPromptCard } from "@/components/strategy/PortfolioPromptCard";

export default function StrategiesPage() {
  const hydrated = useHydrated();

  return (
    <div className="space-y-6">
      <h1 className="ns-title text-ns-ink">Strategies</h1>
      {hydrated ? (
        <>
          <StrategyManager />
          <PortfolioPromptCard />
        </>
      ) : (
        <Skeleton className="h-64" />
      )}
    </div>
  );
}
