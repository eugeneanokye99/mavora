import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftRight, CalendarClock, Layers, PackagePlus, Pencil, Pill } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { daysUntil, formatDate, formatDateTime, formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { DataTable, type DataColumn } from "@/components/app/data-table";
import { ConfirmAction } from "@/components/app/confirm-action";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { setProductStatus } from "../actions";

type BatchRow = {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  availableQty: unknown;
  unitCost: unknown;
  sellingPrice: unknown;
  status: string;
  location: { name: string };
};

async function ProductDetailContent({ id, received }: { id: string; received?: string }) {
  const user = await requirePagePermission("product:read");

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: true,
      manufacturer: true,
      barcodes: { orderBy: [{ isPrimary: "desc" }, { barcode: "asc" }] },
      batches: {
        orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }],
        include: { location: { select: { name: true } } },
      },
      movements: {
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          user: { select: { name: true } },
          batch: { select: { batchNumber: true } },
        },
      },
    },
  });

  if (!product) notFound();

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const sellable = product.batches.filter(
    (batch) =>
      batch.status === "ACTIVE" &&
      new Date(batch.expiryDate) > today &&
      toNumber(batch.availableQty) > 0,
  );

  const stock = sellable.reduce((sum, batch) => sum + toNumber(batch.availableQty), 0);
  const stockValue = sellable.reduce(
    (sum, batch) => sum + toNumber(batch.availableQty) * toNumber(batch.unitCost),
    0,
  );

  const canWrite = userCan(user, "product:write");
  const canReceive = userCan(user, "inventory:receive");
  const isActive = product.status === "ACTIVE";

  const batchColumns: DataColumn<BatchRow>[] = [
    {
      key: "batch",
      header: "Batch",
      cell: (batch) => (
        <div>
          <span className="block font-medium text-foreground">{batch.batchNumber}</span>
          <span className="block text-xs text-muted-foreground">{batch.location.name}</span>
        </div>
      ),
    },
    {
      key: "expiry",
      header: "Expiry",
      cell: (batch) => {
        const days = daysUntil(batch.expiryDate);
        return (
          <div>
            <span
              className={cn(
                "block text-sm",
                days <= 0
                  ? "font-medium text-destructive"
                  : days <= 90
                    ? "font-medium text-warning"
                    : "text-foreground",
              )}
            >
              {formatDate(batch.expiryDate)}
            </span>
            <span className="block text-xs text-muted-foreground">
              {days <= 0 ? "Expired" : `${days} day${days === 1 ? "" : "s"} left`}
            </span>
          </div>
        );
      },
    },
    {
      key: "available",
      header: "Available",
      align: "right",
      cell: (batch) => (
        <span className="tabular text-sm">
          {formatQuantity(batch.availableQty)} {product.unit}
        </span>
      ),
    },
    {
      key: "cost",
      header: "Unit cost",
      align: "right",
      hideBelow: "sm",
      cell: (batch) => <span className="tabular text-sm text-muted-foreground">{formatMoney(batch.unitCost)}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      cell: (batch) => <StatusBadge status={batch.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title={product.name}
        description={
          [product.genericName, product.strength, product.packSize].filter(Boolean).join(" · ") ||
          product.sku
        }
        backHref="/products"
        backLabel="Products"
        actions={
          <>
            {canReceive ? (
              <Button variant="outline" size="sm" render={<Link href={`/inventory/receive?product=${product.id}`} />}>
                <PackagePlus className="size-4" aria-hidden />
                Receive stock
              </Button>
            ) : null}
            {canWrite ? (
              <Button size="sm" render={<Link href={`/products/${product.id}/edit`} />}>
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            ) : null}
            {canWrite ? (
              <ConfirmAction
                action={setProductStatus}
                fields={{ id: product.id, status: isActive ? "INACTIVE" : "ACTIVE" }}
                trigger={isActive ? "Deactivate" : "Reactivate"}
                triggerVariant="outline"
                triggerSize="sm"
                title={isActive ? "Deactivate this product?" : "Reactivate this product?"}
                description={
                  isActive
                    ? "Inactive products stay in the catalogue and keep their history, but cannot be sold at the POS."
                    : "The product will become available for sale again. Stock and history are unchanged."
                }
                confirmLabel={isActive ? "Deactivate" : "Reactivate"}
                destructive={isActive}
              />
            ) : null}
          </>
        }
      />

      {received ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
          <span className="font-medium">Stock received.</span>
          <span className="text-success/90">
            Movement {received} was recorded and added to the batch list below.
          </span>
        </div>
      ) : null}

      {!isActive ? (
        <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          This product is {product.status.toLowerCase()} and cannot be sold at the POS.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sellable stock" value={`${formatQuantity(stock)} ${product.unit}`} icon={Layers} tone={stock <= 0 ? "danger" : "default"} hint={`Reorder at ${formatQuantity(product.reorderLevel)}`} />
        <StatCard label="Stock value at cost" value={formatMoney(stockValue)} icon={Pill} tone="info" hint="Sellable batches only" />
        <StatCard label="Selling price" value={formatMoney(product.sellingPrice)} icon={CalendarClock} tone="success" hint={`Purchase ${formatMoney(product.purchasePrice)}`} />
        <StatCard label="Batches on record" value={String(product.batches.length)} icon={Layers} hint={`${sellable.length} sellable`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-sm font-semibold">Batches — first expiry first out</h2>
              <Link href="/inventory/batches" className="text-xs font-medium text-primary hover:underline">
                All batches
              </Link>
            </div>
            <DataTable
              columns={batchColumns}
              rows={product.batches as BatchRow[]}
              getRowKey={(batch) => batch.id}
              emptyTitle="No stock received"
              emptyDescription="Receive a batch to make this product sellable."
              emptyAction={
                canReceive ? (
                  <Button size="sm" render={<Link href={`/inventory/receive?product=${product.id}`} />}>
                    Receive stock
                  </Button>
                ) : undefined
              }
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowLeftRight className="size-4 text-muted-foreground" aria-hidden />
                Recent stock movements
              </CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {product.movements.length === 0 ? (
                <p className="px-4 pb-2 text-sm text-muted-foreground">No movements recorded yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {product.movements.map((movement) => (
                    <li key={movement.id} className="flex items-center justify-between gap-3 px-4 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">
                          {movement.type.toLowerCase().replaceAll("_", " ")} · {movement.batch.batchNumber}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {movement.reference} · {movement.user.name} · {formatDateTime(movement.createdAt)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "tabular shrink-0 text-sm font-medium",
                          toNumber(movement.quantityIn) > 0 ? "text-success" : "text-destructive",
                        )}
                      >
                        {toNumber(movement.quantityIn) > 0 ? "+" : "−"}
                        {formatQuantity(toNumber(movement.quantityIn) || toNumber(movement.quantityOut))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Detail label="Status"><StatusBadge status={product.status} /></Detail>
              <Detail label="Class"><StatusBadge status={product.prescriptionClass} /></Detail>
              <Detail label="Type">{product.productType === "MEDICINE" ? "Medicine" : "Non-medicine"}</Detail>
              <Detail label="Category">{product.category?.name ?? "Uncategorised"}</Detail>
              <Detail label="Manufacturer">{product.manufacturer?.name ?? "—"}</Detail>
              <Detail label="Dosage form">{product.dosageForm ? product.dosageForm.toLowerCase() : "—"}</Detail>
              <Detail label="Route">{product.route ? product.route.toLowerCase() : "—"}</Detail>
              <Detail label="Storage">{product.storageCondition.toLowerCase().replaceAll("_", " ")}</Detail>
              <Detail label="Pack size">{product.packSize ?? "—"}</Detail>
              <Detail label="Barcodes">{product.barcodes.length ? product.barcodes.map((barcode) => barcode.barcode).join(", ") : "—"}</Detail>
              <Detail label="FDA registration">
                {product.registrationNumber ?? "Not recorded"}
                {product.registrationNumber ? (
                  <span className="mt-1 block"><StatusBadge status={product.registrationStatus} /></span>
                ) : null}
              </Detail>
              {product.description ? (
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  {product.description}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Traceability</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>SKU <span className="font-medium text-foreground">{product.sku}</span></p>
              <p>Created {formatDate(product.createdAt)}</p>
              <p>Last updated {formatDateTime(product.updatedAt)}</p>
              <Link href="/audit" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-2 w-full")}>
                View audit trail
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm text-foreground">{children}</span>
    </div>
  );
}

async function ProductDetailRoute({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const received = typeof query.received === "string" ? query.received : undefined;

  return <ProductDetailContent id={id} received={received} />;
}

export default function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" />}>
      <ProductDetailRoute params={params} searchParams={searchParams} />
    </Suspense>
  );
}
