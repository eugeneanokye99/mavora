import Link from "next/link";
import { Suspense } from "react";
import { HardHat } from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

type PlaceholderPageProps = {
  params: Promise<{ slug: string[] }>;
};

async function PlaceholderContent({ params }: PlaceholderPageProps) {
  const { slug } = await params;
  const path = `/${slug.join("/")}`;
  const title = slug[slug.length - 1]
    .replaceAll("-", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={`This screen is scheduled for a later milestone. Route: ${path}`}
        backHref="/"
        backLabel="Dashboard"
      />
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={HardHat}
          title="Under construction"
          description="The database, permissions and navigation for this area are ready. Its screens land in the next phase of the build."
          action={
            <Button variant="outline" size="sm" render={<Link href="/" />}>
              Back to dashboard
            </Button>
          }
        />
      </div>
    </div>
  );
}

export default function PlaceholderPage({ params }: PlaceholderPageProps) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      }
    >
      <PlaceholderContent params={params} />
    </Suspense>
  );
}
