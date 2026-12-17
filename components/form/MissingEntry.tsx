"use client";

import Link from "next/link";
import { Card, CardHeader, CardSubtitle, CardTitle } from "@/components/ui/Card";

/** Shown when an edit link points at a buy, sell or deposit that was removed (here or on another device). */
export function MissingEntry({ what }: { what: "buy" | "sell" | "deposit" }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>This {what} isn&apos;t in your log any more</CardTitle>
          <CardSubtitle>It may have been removed, here or on another device.</CardSubtitle>
        </div>
      </CardHeader>
      <Link href="/" className="ns-label font-semibold text-ns-primary-text hover:underline">
        Back to the dashboard
      </Link>
    </Card>
  );
}
