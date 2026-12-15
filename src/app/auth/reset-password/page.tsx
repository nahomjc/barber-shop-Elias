import Link from "next/link";
import { Card } from "@/components/ui";

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md p-6">
        <h1 className="text-2xl font-semibold">Reset password</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Password reset emails are sent by Neon Auth. Ask the salon owner for a new sign-in if you cannot reach the inbox.
        </p>
        <p className="mt-4 text-sm">
          <Link className="underline" href="/auth/sign-in">
            Back to sign in
          </Link>
        </p>
      </Card>
    </main>
  );
}
