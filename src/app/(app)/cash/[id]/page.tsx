import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Banknote, CheckCircle2, Lock, LockOpen, Receipt, Vault } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime, formatMoney, toNumber } from "@/lib/format";
import { cashBreakdown } from "@/lib/services/finance";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CloseCashForm } from "./close-cash-form";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function CashSessionDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePagePermission("cash:manage");

  const { id } = await params;
  const query = await searchParams;
  const opened = first(query.opened) === "1";
  const closed = first(query.closed) === "1";

  const session = await prisma.cashSession.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      openedAt: true,
      closedAt: true,
      openingFloat: true,
      expectedCash: true,
      countedCash: true,
      variance: true,
      notes: true,
      openedById: true,
      closedById: true,
      register: { select: { name: true, locationId: true } },
    },
  });

  if (!session) notFound();

  const [openedBy, closedBy, location, breakdown] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.openedById }, select: { name: true } }),
    session.closedById
      ? prisma.user.findUnique({ where: { id: session.closedById }, select: { name: true } })
      : Promise.resolve(null),
    session.register.locationId
      ? prisma.stockLocation.findUnique({ where: { id: session.register.locationId }, select: { name: true } })
      : Promise.resolve(null),
    session.status === "OPEN" ? cashBreakdown(session.openedAt, session.openingFloat) : Promise.resolve(null),
  ]);

  const expectedPesewas = breakdown?.expectedPesewas ?? Math.round(toNumber(session.expectedCash) * 100);
  const variance = toNumber(session.variance);

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${session.register.name} session`}
        description={`${location?.name ?? "No location"} · opened ${formatDateTime(session.openedAt)}`}
        backHref="/cash"
        backLabel="Cash sessions"
      />

      {opened ? (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="size-4" aria-hidden />
          <span>Cash session opened. The drawer is ready.</span>
        </div>
      ) : null}

      {closed ? (
        <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle2 className="size-4" aria-hidden />
          <span>Session closed and the variance was recorded.</span>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Status"
          value={session.status === "OPEN" ? "Open" : "Closed"}
          hint={session.closedAt ? `Closed ${formatDateTime(session.closedAt)}` : "Still taking cash"}
          icon={session.status === "OPEN" ? LockOpen : Lock}
          tone={session.status === "OPEN" ? "info" : "success"}
        />
        <StatCard
          label="Opening float"
          value={formatMoney(session.openingFloat)}
          hint={`Opened by ${openedBy?.name ?? "Unknown"}`}
          icon={Vault}
          tone="default"
        />
        <StatCard
          label="Expected cash"
          value={formatMoney(expectedPesewas / 100)}
          hint="Float + cash in − cash out − cash expenses"
          icon={Banknote}
          tone="default"
        />
        <StatCard
          label={session.status === "OPEN" ? "Session state" : "Variance"}
          value={session.status === "OPEN" ? "Count on close" : formatMoney(variance)}
          hint={
            session.status === "OPEN"
              ? "Count the drawer when you close"
              : variance === 0
                ? "Balanced"
                : variance > 0
                  ? "Over"
                  : "Short"
          }
          icon={Receipt}
          tone={
            session.status === "OPEN"
              ? "warning"
              : variance === 0
                ? "success"
                : "danger"
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3">
              <CardTitle>Breakdown</CardTitle>
              <StatusBadge status={session.status} />
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Opening float</span>
                <span className="tabular">{formatMoney(session.openingFloat)}</span>
              </div>
              {breakdown ? (
                <>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Cash payments in</span>
                    <span className="tabular">{formatMoney(breakdown.cashInPesewas / 100)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Cash refunds out</span>
                    <span className="tabular">{formatMoney(breakdown.cashOutPesewas / 100)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Cash expenses</span>
                    <span className="tabular">{formatMoney(breakdown.cashExpensesPesewas / 100)}</span>
                  </div>
                </>
              ) : null}
              <div className="flex justify-between gap-3 border-t border-border pt-2">
                <span className="text-muted-foreground">Expected cash</span>
                <span className="tabular font-medium">{formatMoney(expectedPesewas / 100)}</span>
              </div>
              {session.status === "CLOSED" ? (
                <>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Counted cash</span>
                    <span className="tabular">{formatMoney(session.countedCash)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Variance</span>
                    <span
                      className={
                        variance === 0
                          ? "tabular font-medium"
                          : variance > 0
                            ? "tabular font-medium text-success"
                            : "tabular font-medium text-destructive"
                      }
                    >
                      {formatMoney(variance)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Closed by</span>
                    <span>{closedBy?.name ?? "Unknown"}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Closed at</span>
                    <span>{formatDateTime(session.closedAt)}</span>
                  </div>
                </>
              ) : null}
              {session.notes ? (
                <div className="border-t border-border pt-2">
                  <p className="text-xs text-muted-foreground">Notes</p>
                  <p className="text-foreground">{session.notes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>How the expected figure is calculated</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>
                Expected cash is the opening float, plus confirmed cash payments received, minus
                confirmed cash refunds and cash expenses recorded after the session opened.
              </p>
              <p>
                Card, MoMo and transfer payments are excluded because they do not sit in the
                drawer. Close the session after counting the physical cash.
              </p>
            </CardContent>
          </Card>
        </div>

        {session.status === "OPEN" && breakdown ? (
          <CloseCashForm sessionId={session.id} expectedPesewas={breakdown.expectedPesewas} />
        ) : null}
      </div>
    </div>
  );
}

export default function CashSessionDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      }
    >
      <CashSessionDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
