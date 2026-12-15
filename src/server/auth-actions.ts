"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

export async function signInAction(formData: FormData) {
  const { error } = await auth.signIn.email({
    email: field(formData, "email"),
    password: field(formData, "password"),
  });
  if (error) {
    const message =
      error.code === "invalid_credentials" || error.code === "INVALID_EMAIL_OR_PASSWORD"
        ? "Invalid email or password."
        : error.message || "Sign in failed.";
    return { error: message };
  }
  redirect("/");
}

export async function signUpAction(formData: FormData) {
  const { error } = await auth.signUp.email({
    email: field(formData, "email"),
    password: field(formData, "password"),
    name: field(formData, "name") || "Salon admin",
  });
  if (error) return { error: error.message || "Sign up failed." };
  redirect("/");
}

export async function logoutAction() {
  await auth.signOut();
  redirect("/auth/sign-in");
}
