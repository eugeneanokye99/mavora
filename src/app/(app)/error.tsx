"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app] render failure", error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-xl py-10">
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={TriangleAlert}
          title="Something went wrong on this screen"
          description="The rest of the pharmacy workspace is still available. Try again, and tell an administrator if it keeps happening."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button size="sm" onClick={reset}>
                <RotateCcw className="size-4" aria-hidden />
                Try again
              </Button>
              <Button variant="outline" size="sm" render={<Link href="/" />}>
                Back to dashboard
              </Button>
            </div>
          }
        />
        {error.digest ? (
          <p className="border-t border-border px-4 py-2 text-center text-[0.7rem] text-muted-foreground">
            Reference: <span className="font-mono">{error.digest}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
