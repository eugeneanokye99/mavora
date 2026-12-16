import { Suspense } from "react";
import Link from "next/link";
import { BarChart3, Boxes, CircleDollarSign, Download, TrendingUp } from "lucide-react";

import { requirePagePermission, userCan } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

async function ReportsContent() {
  const user = await requirePagePermission("report:read");
  const canFinancial = userCan(user, "report:financial");

  const cards = [
    {
      href: "/reports/sales",
      title: "Sales report",
      description: "Revenue, discounts, refunds, top products, cashier performance, and payment mix for a chosen period.",
      icon: TrendingUp,
      show: true,
    },
    {
      href: "/reports/stock",
      title: "Stock report",
      description: "Stock valuation, low-stock items, expiry risk, and dead stock so buying and write-offs are based on facts.",
      icon: Boxes,
      show: true,
    },
    {
      href: "/reports/financial",
      title: "Financial summary",
      description: "Revenue vs cost of goods, expenses, gross/net profit, cash movement, and receivables.",
      icon: CircleDollarSign,
      show: canFinancial,
    },
  ].filter((card) => card.show);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        description="Operational and financial reports for the pharmacy. Use the date filters on each report, then export a CSV when you need to share or archive it."
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.href} href={card.href} className="block">
              <Card className="h-full transition-colors hover:border-primary/30 hover:bg-muted/20">
                <CardHeader className="space-y-3">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </div>
                  <div>
                    <CardTitle className="text-base">{card.title}</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">{card.description}</p>
                  </div>
                </CardHeader>
                <CardContent>
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-primary">
                    <BarChart3 className="size-4" aria-hidden />
                    Open report
                  </span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
            <Download className="size-4" aria-hidden />
          </div>
          <div>
            <p className="font-medium text-foreground">Exports</p>
            <p className="mt-1">
              CSV exports respect the same filters and permissions as the on-screen report. Financial exports are only available to users with the financial report permission.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <div className="grid gap-4 md:grid-cols-3">
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="h-40 rounded-xl" />
          </div>
        </div>
      }
    >
      <ReportsContent />
    </Suspense>
  );
}
