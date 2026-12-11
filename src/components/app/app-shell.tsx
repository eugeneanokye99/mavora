"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, Plus, Settings, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import type { NavGroup } from "@/lib/navigation";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Logo } from "@/components/app/logo";
import { NavIcon } from "@/components/app/nav-icon";

export type ShellUser = {
  name: string;
  email: string;
  roles: { key: string; name: string }[];
  permissions: string[];
};

type AppShellProps = {
  user: ShellUser;
  navigation: NavGroup[];
  pharmacyName: string;
  children: ReactNode;
};

function useActiveHref(navigation: NavGroup[], pathname: string) {
  return useMemo(() => {
    const candidates = navigation
      .flatMap((group) => group.items)
      .filter((item) => item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`))
      .sort((a, b) => b.href.length - a.href.length);

    return candidates[0]?.href ?? null;
  }, [navigation, pathname]);
}

export function AppShell({ user, navigation, pharmacyName, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const activeHref = useActiveHref(navigation, pathname);
  const [mobileOpen, setMobileOpen] = useState(false);

  const canSell = user.permissions.includes("sale:create");
  const canManageSettings = user.permissions.includes("settings:manage");

  const activeLabel =
    navigation.flatMap((group) => group.items).find((item) => item.href === activeHref)?.label ??
    "Mavora";

  const bottomItems = ["/", "/pos", "/sales", "/products", "/inventory"]
    .map((href) => navigation.flatMap((group) => group.items).find((item) => item.href === href))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 4);

  async function handleSignOut() {
    const result = await authClient.signOut();

    if (result.error) {
      toast.error("Could not sign out", { description: result.error.message });
      return;
    }

    router.replace("/login");
    router.refresh();
  }

  const nav = (
    <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {navigation.map((group) => (
        <div key={group.label} className="space-y-1">
          <p className="px-2 text-[0.65rem] font-semibold tracking-[0.12em] text-muted-foreground/80 uppercase">
            {group.label}
          </p>
          {group.items.map((item) => {
            const active = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <NavIcon name={item.icon} className={cn("size-4.5", active ? "text-primary" : "text-muted-foreground")} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const sidebarFooter = (
    <div className="border-t border-sidebar-border p-3">
      <div className="rounded-lg bg-sidebar-accent/50 px-3 py-2">
        <p className="truncate text-xs font-medium text-sidebar-foreground">{pharmacyName}</p>
        <p className="text-[0.65rem] text-muted-foreground">Ghana · GHS</p>
      </div>
    </div>
  );

  return (
    <div className="app-shell min-h-svh bg-muted/25">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <Link href="/" aria-label="Mavora Pharmacy home">
            <Logo />
          </Link>
        </div>
        {nav}
        {sidebarFooter}
      </aside>

      <div className="lg:pl-64 print:pl-0">
        <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur sm:px-5">
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" aria-hidden />
          </Button>

          <Link href="/" className="lg:hidden" aria-label="Mavora Pharmacy home">
            <Logo compact />
          </Link>

          <p className="hidden truncate text-sm font-medium text-foreground lg:block">{activeLabel}</p>

          <div className="ml-auto flex items-center gap-1.5">
            {canSell ? (
              <Button size="sm" render={<Link href="/pos" />} className="hidden sm:inline-flex">
                <Plus className="size-4" aria-hidden />
                New sale
              </Button>
            ) : null}

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-full p-0.5 pr-2 transition-colors hover:bg-muted"
                    aria-label="Open account menu"
                  />
                }
              >
                <Avatar>
                  <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                    {initials(user.name)}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden max-w-32 truncate text-left text-xs leading-tight sm:block">
                  <span className="block truncate font-medium text-foreground">{user.name}</span>
                  <span className="block truncate text-muted-foreground">
                    {user.roles[0]?.name ?? "Staff"}
                  </span>
                </span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="space-y-0.5">
                  <span className="block text-sm font-medium text-foreground">{user.name}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">{user.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5" aria-hidden />
                  {user.roles.map((role) => role.name).join(", ") || "No role"}
                </div>
                <DropdownMenuSeparator />
                {canManageSettings ? (
                  <DropdownMenuItem onClick={() => router.push("/settings")}>
                    <Settings className="size-4" aria-hidden />
                    Settings
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
                  <LogOut className="size-4" aria-hidden />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-3 py-4 pb-24 sm:px-5 sm:py-5 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile navigation */}
      <nav
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        aria-label="Primary"
      >
        <div className="grid grid-cols-5">
          {bottomItems.map((item) => {
            const active = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-1 py-2 text-[0.65rem] font-medium",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <NavIcon name={item.icon} className="size-5" />
                <span className="max-w-full truncate px-1">{item.shortLabel ?? item.label.split(" ")[0]}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center gap-1 py-2 text-[0.65rem] font-medium text-muted-foreground"
          >
            <Menu className="size-5" aria-hidden />
            <span>More</span>
          </button>
        </div>
      </nav>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 gap-0 bg-sidebar p-0">
          <SheetHeader className="border-b border-sidebar-border px-4 py-3">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <Logo />
          </SheetHeader>
          {nav}
          <div className="border-t border-sidebar-border p-3">
            <div className="mb-2 flex items-center gap-2 px-1">
              <Avatar size="sm">
                <AvatarFallback className="bg-primary/10 text-[0.65rem] font-semibold text-primary">
                  {initials(user.name)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-foreground">{user.name}</p>
                <p className="truncate text-[0.65rem] text-muted-foreground">{user.email}</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-start"
              onClick={handleSignOut}
            >
              <LogOut className="size-4" aria-hidden />
              Sign out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
