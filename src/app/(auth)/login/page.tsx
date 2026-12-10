import type { Metadata } from "next";
import { Suspense } from "react";
import { BadgeCheck, LockKeyhole, PackageSearch, ReceiptText } from "lucide-react";

import { Logo } from "@/components/app/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Staff sign-in for Mavora Pharmacy management system.",
};

export default function LoginPage() {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[radial-gradient(circle_at_20%_0%,oklch(0.62_0.11_176),transparent_55%),linear-gradient(160deg,oklch(0.38_0.08_180),oklch(0.28_0.055_185))] p-10 text-white lg:flex">
        <div className="absolute -right-24 -bottom-24 size-96 rounded-full bg-white/5" aria-hidden />
        <div className="absolute top-1/3 -left-16 size-64 rounded-full bg-white/5" aria-hidden />

        <Logo inverted />

        <div className="relative max-w-md space-y-6">
          <div className="space-y-3">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[0.68rem] font-medium tracking-wide backdrop-blur">
              <BadgeCheck className="size-3.5" aria-hidden />
              Built for Ghanaian community pharmacies
            </p>
            <h1 className="font-heading text-3xl font-semibold leading-tight tracking-tight">
              Every sale, batch and prescription — accounted for.
            </h1>
            <p className="text-sm leading-relaxed text-white/70">
              One workspace for dispensing, inventory, procurement and daily finance. Expiry-aware
              stock, complete audit trails, and receipts your patients can trust.
            </p>
          </div>

          <ul className="space-y-3 text-sm text-white/80">
            <li className="flex items-start gap-2.5">
              <PackageSearch className="mt-0.5 size-4 shrink-0 text-white/60" aria-hidden />
              First-expiry-first-out allocation with batch-level cost tracking.
            </li>
            <li className="flex items-start gap-2.5">
              <LockKeyhole className="mt-0.5 size-4 shrink-0 text-white/60" aria-hidden />
              Role-based access for pharmacists, cashiers, stores and accounts.
            </li>
            <li className="flex items-start gap-2.5">
              <ReceiptText className="mt-0.5 size-4 shrink-0 text-white/60" aria-hidden />
              Split payments, customer credit and printable receipts.
            </li>
          </ul>
        </div>

        <p className="relative text-xs text-white/45">
          Mavora Health Services Ltd · Pharmacy Council of Ghana · FDA Ghana
        </p>
      </aside>

      <main className="flex min-h-svh flex-col bg-background">
        <div className="flex h-14 items-center border-b border-border px-4 lg:hidden">
          <Logo />
        </div>

        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
          <Suspense fallback={<div className="h-[26rem] w-full max-w-sm animate-pulse rounded-xl bg-muted/50" />}>
            <LoginForm />
          </Suspense>
        </div>

        <p className="pb-6 text-center text-xs text-muted-foreground">
          © 2026 Mavora Health Services Ltd · Accra, Ghana
        </p>
      </main>
    </div>
  );
}
