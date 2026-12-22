import { Suspense } from "react";
import { CheckCheck, RefreshCw } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { refreshNotificationsAction, markNotificationReadAction, markAllNotificationsReadAction } from "./actions";

type SearchParams = Record<string, string | string[] | undefined>;
function first(value: string | string[] | undefined) { return Array.isArray(value) ? value[0] : value; }

type Row = {
  id: string;
  type: string;
  severity: string;
  title: string;
  message: string;
  createdAt: Date;
  readAt: Date | null;
};

async function NotificationsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePagePermission("notification:read");
  const sp = await searchParams;
  const refreshed = first(sp.refreshed) === "1";

  const notifications = await prisma.notification.findMany({
    orderBy: [{ readAt: "asc" }, { createdAt: "desc" }],
    take: 100,
    select: { id: true, type: true, severity: true, title: true, message: true, createdAt: true, readAt: true },
  });

  const rows: Row[] = notifications;
  const unread = rows.filter((r) => !r.readAt).length;

  const columns: DataColumn<Row>[] = [
    { key: "severity", header: "Severity", cell: (r) => <StatusBadge status={r.severity} /> },
    { key: "title", header: "Notification", cell: (r) => (
      <div>
        <p className={r.readAt ? "text-muted-foreground" : "font-medium text-foreground"}>{r.title}</p>
        <p className="text-xs text-muted-foreground">{r.message}</p>
      </div>
    ) },
    { key: "createdAt", header: "Created", className: "whitespace-nowrap text-muted-foreground", cell: (r) => formatDateTime(r.createdAt) },
    { key: "status", header: "Status", cell: (r) => r.readAt ? <span className="text-xs text-muted-foreground">Read</span> : <StatusBadge status="PENDING" label="Unread" /> },
    { key: "actions", header: "", className: "text-right", cell: (r) => r.readAt ? null : (
      <form action={markNotificationReadAction}>
        <input type="hidden" name="id" value={r.id} />
        <Button type="submit" variant="ghost" size="sm">Mark read</Button>
      </form>
    ) },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications"
        description="Operational alerts for low stock, expiry risk, and outstanding credit. Refresh to recalculate from live data."
        actions={
          <div className="flex items-center gap-2">
            <form action={refreshNotificationsAction}>
              <Button type="submit" variant="outline">
                <RefreshCw className="size-4" aria-hidden />
                Refresh alerts
              </Button>
            </form>
            {unread > 0 ? (
              <form action={markAllNotificationsReadAction}>
                <Button type="submit" variant="ghost">
                  <CheckCheck className="size-4" aria-hidden />
                  Mark all read
                </Button>
              </form>
            ) : null}
          </div>
        }
      />

      {refreshed ? <div className="rounded-lg border border-success/20 bg-success/10 px-3 py-2 text-sm text-success">Notifications refreshed.</div> : null}

      <Card>
        <CardContent className="p-4 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{unread}</span> unread notification{unread === 1 ? "" : "s"}.
        </CardContent>
      </Card>

      <DataTable columns={columns} rows={rows} getRowKey={(r) => r.id} emptyTitle="No notifications" emptyDescription="Use Refresh alerts to generate low-stock, expiry, and credit alerts from current data." />
    </div>
  );
}

export default function NotificationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full rounded-xl" /></div>}>
      <NotificationsContent searchParams={searchParams} />
    </Suspense>
  );
}
