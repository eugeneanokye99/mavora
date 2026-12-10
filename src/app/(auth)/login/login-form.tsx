"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

const DEMO_ACCOUNTS = [
  { email: "owner@mavora.test", role: "Owner" },
  { email: "manager@mavora.test", role: "Manager" },
  { email: "pharmacist@mavora.test", role: "Pharmacist" },
  { email: "technician@mavora.test", role: "Technician" },
  { email: "cashier@mavora.test", role: "Cashier" },
  { email: "inventory@mavora.test", role: "Inventory" },
  { email: "procurement@mavora.test", role: "Procurement" },
  { email: "accountant@mavora.test", role: "Accountant" },
  { email: "admin@mavora.test", role: "Administrator" },
];

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDev = process.env.NODE_ENV !== "production";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const result = await authClient.signIn.email({
      email: email.trim().toLowerCase(),
      password,
      rememberMe: true,
    });

    if (result.error) {
      setPending(false);
      setError(
        result.error.status === 401
          ? "That email and password do not match an active staff account."
          : (result.error.message ?? "Sign-in failed. Please try again."),
      );
      return;
    }

    toast.success("Signed in", { description: "Welcome back to Mavora Pharmacy." });

    const requested = searchParams.get("next");
    const next = requested && requested.startsWith("/") && !requested.startsWith("//") ? requested : "/";

    router.replace(next);
    router.refresh();
  }

  return (
    <div className="w-full max-w-sm space-y-5">
      <div className="space-y-1.5">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Staff sign in</h1>
        <p className="text-sm text-muted-foreground">
          Use the email address and password issued by your pharmacy administrator.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <div className="relative">
            <Mail className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@mavora.test"
              className="h-10 pl-8"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••••"
              className="h-10 pr-10 pl-8"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>

        {error ? (
          <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="animate-spin" aria-hidden />
              Signing in…
            </>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>

      {isDev ? (
        <>
          <div className="flex items-center gap-3">
            <Separator className="flex-1" />
            <span className="text-[0.65rem] font-medium tracking-wider text-muted-foreground uppercase">
              Demo accounts
            </span>
            <Separator className="flex-1" />
          </div>

          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="size-3.5" aria-hidden />
              Local testing only. Password: <code className="rounded bg-muted px-1 py-0.5">Password123!</code>
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword("Password123!");
                    setError(null);
                  }}
                  className="rounded-md border border-border bg-card px-2 py-1.5 text-left text-[0.7rem] transition-colors hover:border-primary/40 hover:bg-accent"
                >
                  <span className="block truncate font-medium text-foreground">{account.role}</span>
                  <span className="block truncate text-muted-foreground">{account.email.split("@")[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
