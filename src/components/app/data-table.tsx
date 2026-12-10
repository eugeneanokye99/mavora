import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/app/empty-state";

export type DataColumn<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  align?: "left" | "center" | "right";
  className?: string;
  headerClassName?: string;
  hideBelow?: "sm" | "md" | "lg" | "xl";
};

const hideClasses = {
  sm: "hidden sm:table-cell",
  md: "hidden md:table-cell",
  lg: "hidden lg:table-cell",
  xl: "hidden xl:table-cell",
} as const;

const alignClasses = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
} as const;

type DataTableProps<T> = {
  columns: DataColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  toolbar?: ReactNode;
  footer?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  className?: string;
};

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  toolbar,
  footer,
  emptyTitle = "Nothing here yet",
  emptyDescription,
  emptyAction,
  className,
}: DataTableProps<T>) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-card", className)}>
      {toolbar ? <div className="border-b border-border p-3">{toolbar}</div> : null}

      {rows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                {columns.map((column) => (
                  <TableHead
                    key={column.key}
                    className={cn(
                      "h-9 text-xs font-medium tracking-wide text-muted-foreground uppercase",
                      alignClasses[column.align ?? "left"],
                      column.hideBelow ? hideClasses[column.hideBelow] : undefined,
                      column.headerClassName,
                    )}
                  >
                    {column.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={getRowKey(row)} className="hover:bg-muted/30">
                  {columns.map((column) => (
                    <TableCell
                      key={column.key}
                      className={cn(
                        "py-2.5 align-middle",
                        alignClasses[column.align ?? "left"],
                        column.hideBelow ? hideClasses[column.hideBelow] : undefined,
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {footer ? <div className="border-t border-border">{footer}</div> : null}
    </div>
  );
}

export function TableToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center", className)}>
      {children}
    </div>
  );
}

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  searchParams?: Record<string, string | string[] | undefined>;
};

function buildHref(
  basePath: string,
  searchParams: Record<string, string | string[] | undefined>,
  page: number,
) {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(searchParams)) {
    if (key === "page" || value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) params.append(key, entry);
    } else {
      params.set(key, value);
    }
  }

  if (page > 1) params.set("page", String(page));

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function Pagination({ page, pageSize, total, basePath, searchParams = {} }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), totalPages);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);

  const pages: number[] = [];
  const start = Math.max(1, current - 2);
  const end = Math.min(totalPages, start + 4);
  for (let index = Math.max(1, end - 4); index <= end; index += 1) {
    pages.push(index);
  }

  return (
    <div className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">
        Showing <span className="font-medium text-foreground">{from}</span>–
        <span className="font-medium text-foreground">{to}</span> of{" "}
        <span className="font-medium text-foreground">{total}</span>
      </p>

      {totalPages > 1 ? (
        <nav className="flex items-center gap-1" aria-label="Pagination">
          <Link
            href={buildHref(basePath, searchParams, Math.max(1, current - 1))}
            aria-disabled={current === 1}
            className={cn(
              buttonVariants({ variant: "outline", size: "icon-sm" }),
              current === 1 && "pointer-events-none opacity-40",
            )}
          >
            <ChevronLeft className="size-3.5" aria-hidden />
            <span className="sr-only">Previous page</span>
          </Link>

          {pages.map((entry) => (
            <Link
              key={entry}
              href={buildHref(basePath, searchParams, entry)}
              aria-current={entry === current ? "page" : undefined}
              className={cn(
                buttonVariants({
                  variant: entry === current ? "default" : "ghost",
                  size: "icon-sm",
                }),
                "tabular text-xs",
              )}
            >
              {entry}
            </Link>
          ))}

          <Link
            href={buildHref(basePath, searchParams, Math.min(totalPages, current + 1))}
            aria-disabled={current === totalPages}
            className={cn(
              buttonVariants({ variant: "outline", size: "icon-sm" }),
              current === totalPages && "pointer-events-none opacity-40",
            )}
          >
            <ChevronRight className="size-3.5" aria-hidden />
            <span className="sr-only">Next page</span>
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
