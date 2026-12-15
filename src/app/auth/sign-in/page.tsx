"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Card, inputClass, labelClass } from "@/components/ui";
import { signInAction } from "@/server/auth-actions";

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}

function SignInForm() {
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(
    params.get("error") === "not-admin" ? "This account is not an admin yet. Ask a staff member to grant access from Users." : null,
  );

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Addis Ababa</p>
        <h1 className="mt-2 text-2xl font-semibold">Elias Beauty Salon</h1>
        <p className="mt-1 text-sm text-muted-foreground">Staff sign in. Customers book on Telegram and pay at the shop.</p>
        {error ? <p className="mt-4 rounded-lg bg-secondary px-3 py-2 text-sm">{error}</p> : null}
        <form
          className="mt-6 space-y-4"
          action={async (formData) => {
            const result = await signInAction(formData);
            if (result?.error) setError(result.error);
          }}
        >
          <label className="block">
            <span className={labelClass}>Email</span>
            <input className={inputClass} name="email" type="email" autoComplete="username" required />
          </label>
          <label className="block">
            <span className={labelClass}>Password</span>
            <input className={inputClass} name="password" type="password" autoComplete="current-password" required />
          </label>
          <Button className="w-full" type="submit">
            Sign in
          </Button>
        </form>
        <p className="mt-4 text-sm text-muted-foreground">
          <Link className="underline" href="/auth/sign-up">
            Create a staff account
          </Link>
          {" · "}
          <Link className="underline" href="/auth/reset-password">
            Forgot password
          </Link>
        </p>
      </Card>
    </main>
  );
}
