import Link from "next/link";
import { FileQuestion } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";

export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-xl py-10">
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={FileQuestion}
          title="We could not find that record"
          description="It may have been removed, or the link may be out of date. Use the dashboard or the section menu to continue."
          action={
            <Button size="sm" render={<Link href="/" />}>
              Back to dashboard
            </Button>
          }
        />
      </div>
    </div>
  );
}
