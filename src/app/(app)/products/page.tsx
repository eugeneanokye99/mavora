import { Suspense } from "react";
import Link from "next/link";
import { Plus, Search, SlidersHorizontal } from "lucide-react";

import { prisma } from "@/lib/prisma";
import { requirePagePermission, userCan } from "@/lib/auth-session";
import { formatMoney, formatQuantity, toNumber } from "@/lib/format";
import { PageHeader } from "@/components/app/page-header";
import { DataTable, Pagination, TableToolbar, type DataColumn } from "@/components/app/data-table";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/app/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/app/native-select";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type SearchParams = Record<string, string | string[] | undefined>;

type ProductRow = {
  id: string;
  name: string;
  genericName: string | null;
  sku: string;
  reorderLevel: unknown;
  sellingPrice: unknown;
  status: string;
  prescriptionClass: string;
  category: { name: string } | null;
  stock: number;
};

const PAGE_SIZE = 20;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function ProductsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requirePagePermission("product:read");
  const canWrite = userCan(user, "product:write");

  const filters = await searchParams;
  const q = (first(filters.q) ?? "").trim();
  const category = first(filters.category) ?? "";
  const status = first(filters.status) ?? "";
  const page = Math.max(1, Number(first(filters.page) ?? "1") || 1);

  const where = {
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { genericName: { contains: q, mode: "insensitive" as const } },
            { brandName: { contains: q, mode: "insensitive" as const } },
            { sku: { contains: q, mode: "insensitive" as const } },
            { barcodes: { some: { barcode: { contains: q } } } },
          ],
        }
      : {}),
    ...(category ? { categoryId: category } : {}),
    ...(status ? { status: status as "ACTIVE" | "INACTIVE" | "DISCONTINUED" } : {}),
  };

  const [products, total, categories] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        name: true,
        genericName: true,
        sku: true,
        reorderLevel: true,
        sellingPrice: true,
        status: true,
        prescriptionClass: true,
        category: { select: { name: true } },
      },
    }),
    prisma.product.count({ where }),
    prisma.productCategory.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const stockRows = products.length
    ? await prisma.stockBatch.groupBy({
        by: ["productId"],
        where: {
          productId: { in: products.map((product) => product.id) },
          status: "ACTIVE",
          availableQty: { gt: 0 },
          expiryDate: { gt: new Date() },
          location: { isSellable: true },
        },
        _sum: { availableQty: true },
      })
    : [];

  const stockByProduct = new Map(stockRows.map((row) => [row.productId, toNumber(row._sum.availableQty)]));

  const rows: ProductRow[] = products.map((product) => ({
    ...product,
    stock: stockByProduct.get(product.id) ?? 0,
  }));

  const columns: DataColumn<ProductRow>[] = [
    {
      key: "product",
      header: "Product",
      cell: (product) => (
        <div className="min-w-0">
          <Link href={`/products/${product.id}`} className="block truncate font-medium text-foreground hover:text-primary">
            {product.name}
          </Link>
          <span className="block truncate text-xs text-muted-foreground">
            {product.genericName ? `${product.genericName} · ` : ""}
            {product.sku}
          </span>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      hideBelow: "lg",
      cell: (product) => (
        <span className="text-sm text-muted-foreground">{product.category?.name ?? "Uncategorised"}</span>
      ),
    },
    {
      key: "class",
      header: "Class",
      hideBelow: "sm",
      cell: (product) => <StatusBadge status={product.prescriptionClass} />,
    },
    {
      key: "stock",
      header: "In stock",
      align: "right",
      cell: (product) => {
        const low = product.stock <= toNumber(product.reorderLevel);
        return (
          <span
            className={cn(
              "tabular inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium",
              product.stock <= 0
                ? "bg-destructive/10 text-destructive"
                : low
                  ? "bg-warning/15 text-warning"
                  : "text-foreground",
            )}
          >
            {formatQuantity(product.stock)}
          </span>
        );
      },
    },
    {
      key: "price",
      header: "Price",
      align: "right",
      cell: (product) => (
        <span className="tabular text-sm font-medium">{formatMoney(product.sellingPrice)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      hideBelow: "md",
      cell: (product) => <StatusBadge status={product.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (product) => (
        <Link href={`/products/${product.id}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
          View
        </Link>
      ),
    },
  ];

  const hasFilters = Boolean(q || category || status);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Products"
        description="Your catalogue, pricing and prescription classifications."
        actions={
          canWrite ? (
            <Button size="sm" render={<Link href="/products/new" />}>
              <Plus className="size-4" aria-hidden />
              New product
            </Button>
          ) : undefined
        }
      />

      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(product) => product.id}
        emptyTitle={hasFilters ? "No products match your filters" : "No products yet"}
        emptyDescription={
          hasFilters
            ? "Try a different search term, or clear the filters to see the whole catalogue."
            : canWrite
              ? "Add your first product to start receiving stock and selling."
              : "An administrator or inventory officer can add products to the catalogue."
        }
        emptyAction={
          hasFilters ? (
            <Button variant="outline" size="sm" render={<Link href="/products" />}>
              Clear filters
            </Button>
          ) : canWrite ? (
            <Button size="sm" render={<Link href="/products/new" />}>
              <Plus className="size-4" aria-hidden />
              Add product
            </Button>
          ) : undefined
        }
        toolbar={
          <form method="get" className="w-full">
            <TableToolbar>
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  name="q"
                  defaultValue={q}
                  placeholder="Search name, generic or SKU…"
                  className="h-9 pl-8"
                  aria-label="Search products"
                />
              </div>
              <NativeSelect name="category" defaultValue={category} className="sm:w-48" aria-label="Filter by category">
                <option value="">All categories</option>
                {categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.name}</option>
                ))}
              </NativeSelect>
              <NativeSelect name="status" defaultValue={status} className="sm:w-36" aria-label="Filter by status">
                <option value="">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="DISCONTINUED">Discontinued</option>
              </NativeSelect>
              <Button type="submit" variant="secondary" size="sm">
                <SlidersHorizontal className="size-4" aria-hidden />
                Apply
              </Button>
              {hasFilters ? (
                <Button type="button" variant="ghost" size="sm" render={<Link href="/products" />}>
                  Reset
                </Button>
              ) : null}
            </TableToolbar>
          </form>
        }
        footer={
          total > 0 ? (
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/products" searchParams={filters} />
          ) : null
        }
      />

      {rows.length === 0 && !hasFilters ? (
        <Card className="border-dashed p-4 text-center text-xs text-muted-foreground">
          Tip: products can be added manually here or imported later from a supplier catalogue.
        </Card>
      ) : null}
    </div>
  );
}

export default function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <ProductsContent searchParams={searchParams} />
    </Suspense>
  );
}
