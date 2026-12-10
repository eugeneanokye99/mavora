import { Plus } from "lucide-react";

import { cn } from "@/lib/utils";

export function Logo({
  className,
  compact = false,
  inverted = false,
}: {
  className?: string;
  compact?: boolean;
  inverted?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-xl shadow-sm",
          inverted ? "bg-white/15 text-white" : "bg-primary text-primary-foreground",
        )}
      >
        <Plus className="size-5" strokeWidth={2.75} aria-hidden />
      </span>
      {compact ? null : (
        <span className="leading-tight">
          <span
            className={cn(
              "block font-heading text-[0.95rem] font-semibold tracking-tight",
              inverted ? "text-white" : "text-foreground",
            )}
          >
            Mavora
          </span>
          <span
            className={cn(
              "block text-[0.65rem] font-medium tracking-[0.14em] uppercase",
              inverted ? "text-white/60" : "text-muted-foreground",
            )}
          >
            Pharmacy
          </span>
        </span>
      )}
    </div>
  );
}
