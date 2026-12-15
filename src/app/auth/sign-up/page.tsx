"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, inputClass, labelClass } from "@/components/ui";
import { signUpAction } from "@/server/auth-actions";

export default function SignUpPage() {
  const [error, setError] = useState<string | null>(null);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md p-6">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Addis Ababa</p>
        <h1 className="mt-2 text-2xl font-semibold">Create staff account</h1>
        <p className="mt-1 text-sm text-muted-foreground">This account signs in to the salon dashboard.</p>
        {error ? <p className="mt-4 rounded-lg bg-secondary px-3 py-2 text-sm">{error}</p> : null}
        <form
          className="mt-6 space-y-4"
          action={async (formData) => {
            const result = await signUpAction(formData);
            if (result?.error) setError(result.error);
          }}
        >
          <label className="block">
            <span className={labelClass}>Name</span>
            <input className={inputClass} name="name" autoComplete="name" required />
          </label>
          <label className="block">
            <span className={labelClass}>Email</span>
            <input className={inputClass} name="email" type="email" autoComplete="username" required />
          </label>
          <label className="block">
            <span className={labelClass}>Password</span>
            <input className={inputClass} name="password" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          <Button className="w-full" type="submit">
            Create account
          </Button>
        </form>
        <p className="mt-4 text-sm text-muted-foreground">
          <Link className="underline" href="/auth/sign-in">
            Already have an account
          </Link>
        </p>
      </Card>
    </main>
  );
}
