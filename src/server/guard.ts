import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { admins, shops } from "@/db/schema";
import { auth } from "@/lib/auth/server";

export async function requireAdmin() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.email) redirect("/auth/sign-in");

  const email = user.email.toLowerCase();
  const [existing] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
  if (existing?.isActive) return staff(existing);

  const [shop] = await db.select().from(shops).limit(1);
  const [anyStaff] = shop
    ? await db.select({ id: admins.id }).from(admins).where(eq(admins.shopId, shop.id)).limit(1)
    : [];
  if (!shop || anyStaff) {
    await auth.signOut();
    redirect("/auth/sign-in?error=not-admin");
  }

  try {
    const [created] = await db
      .insert(admins)
      .values({
        shopId: shop.id,
        name: user.name || "Salon admin",
        email,
        passwordHash: "managed-by-neon-auth",
        telegramLinkCode: randomBytes(4).toString("hex"),
        isActive: true,
      })
      .returning();
    return staff(created);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [row] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
    if (!row) throw error;
    return staff(row);
  }
}

function staff(admin: { id: string; shopId: string; name: string; email: string }) {
  return { id: admin.id, shopId: admin.shopId, name: admin.name, email: admin.email };
}

function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
    if ("code" in current && current.code === "23505") return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

export function actorFor(adminId: string) {
  return `admin:${adminId}`;
}
