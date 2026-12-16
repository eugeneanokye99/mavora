import { Suspense } from "react";
import Link from "next/link";

import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/auth-session";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ExpenseForm } from "./expense-form";

async function NewExpenseContent() {
  await requirePagePermission("expense:write");

  const categories = await prisma.expenseCategory.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Record an expense"
        description="Log money leaving the pharmacy. Cash expenses reduce the expected drawer for the open session."
        backHref="/expenses"
        backLabel="Expenses"
        actions={
          <Button variant="outline" size="sm" render={<Link href="/cash" />}>
            Cash sessions
          </Button>
        }
      />

      {categories.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>No expense categories yet</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>Set up at least one expense category before recording spending.</p>
            <Button variant="outline" size="sm" render={<Link href="/settings" />}>
              Open settings
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ExpenseForm categories={categories} />
      )}
    </div>
  );
}

export default function NewExpensePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      }
    >
      <NewExpenseContent />
    </Suspense>
  );
}
