import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "primary";

const TONE_BY_STATUS: Record<string, Tone> = {
  ACTIVE: "success",
  COMPLETED: "success",
  CONFIRMED: "success",
  APPROVED: "success",
  PAID: "success",
  DISPENSED: "success",
  REGISTERED: "success",
  VERIFIED: "info",
  RECEIVED: "info",
  SUBMITTED: "info",
  PARTIALLY_PAID: "warning",
  PARTIALLY_RECEIVED: "warning",
  PARTIALLY_DISPENSED: "warning",
  PARTIALLY_REFUNDED: "warning",
  DRAFT: "neutral",
  PENDING: "warning",
  OPEN: "info",
  CREDIT: "warning",
  OVERDUE: "danger",
  LOW: "warning",
  OUT_OF_STOCK: "danger",
  EXPIRED: "danger",
  EXPIRING: "warning",
  REJECTED: "danger",
  CANCELLED: "danger",
  VOIDED: "danger",
  BLACKLISTED: "danger",
  SUSPENDED: "danger",
  REVOKED: "danger",
  QUARANTINED: "warning",
  DEPLETED: "neutral",
  RETURNED: "neutral",
  DAMAGED: "danger",
  INACTIVE: "neutral",
  DISCONTINUED: "neutral",
  UNREGISTERED: "warning",
  CONTROLLED: "danger",
  PRESCRIPTION_ONLY: "warning",
  PHARMACY_ONLY: "info",
  OTC: "success",
  INFO: "info",
  SUCCESS: "success",
  WARNING: "warning",
  CRITICAL: "danger",
};

const TONE_CLASSES: Record<Tone, string> = {
  success: "border-success/20 bg-success/10 text-success",
  warning: "border-warning/25 bg-warning/15 text-warning",
  danger: "border-destructive/20 bg-destructive/10 text-destructive",
  info: "border-info/20 bg-info/10 text-info",
  primary: "border-primary/20 bg-primary/10 text-primary",
  neutral: "border-border bg-muted text-muted-foreground",
};

export function StatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: string;
  label?: string;
  tone?: Tone;
  className?: string;
}) {
  const resolved = tone ?? TONE_BY_STATUS[status] ?? "neutral";
  const text = label ?? status.toLowerCase().replaceAll("_", " ");

  return (
    <Badge
      variant="outline"
      className={cn("gap-1.5 capitalize", TONE_CLASSES[resolved], className)}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {text}
    </Badge>
  );
}
