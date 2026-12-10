import Link from "next/link";
import { ShieldX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";

export default function Forbidden() {
  return (
    <div className="mx-auto w-full max-w-xl py-10">
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={ShieldX}
          title="You do not have access to this area"
          description="Your role does not include the permission this screen requires. Ask a manager or administrator if you need access, or return to the dashboard."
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
