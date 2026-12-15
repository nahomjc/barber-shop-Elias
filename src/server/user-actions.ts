"use server";

import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { admins, auditLogs } from "@/db/schema";
import { requireAdmin } from "./guard";

function go(notice: string): never {
  redirect(`/users?notice=${encodeURIComponent(notice)}`);
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
const nameSchema = z.string().trim().min(1).max(80);

export async function makeAdmin(formData: FormData) {
  const me = await requireAdmin();
  const email = emailSchema.safeParse(formData.get("email"));
  const name = nameSchema.safeParse(formData.get("name"));
  if (!email.success || !name.success) go("invalid");

  const [existing] = await db.select().from(admins).where(eq(admins.email, email.data)).limit(1);
  if (existing) {
    if (existing.shopId !== me.shopId) go("invalid");
    await db
      .update(admins)
      .set({ isActive: true, name: name.data })
      .where(eq(admins.id, existing.id));
    await db.insert(auditLogs).values({
      shopId: me.shopId,
      adminId: me.id,
      action: "activate",
      entity: "admin",
      entityId: existing.id,
      changes: { email: email.data },
    });
    go("saved");
  }

  const [created] = await db
    .insert(admins)
    .values({
      shopId: me.shopId,
      name: name.data,
      email: email.data,
      passwordHash: "managed-by-neon-auth",
      telegramLinkCode: randomBytes(4).toString("hex"),
      isActive: true,
    })
    .returning({ id: admins.id });

  await db.insert(auditLogs).values({
    shopId: me.shopId,
    adminId: me.id,
    action: "create",
    entity: "admin",
    entityId: created?.id ?? null,
    changes: { email: email.data },
  });
  go("saved");
}

export async function setAdminActive(formData: FormData) {
  const me = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  const active = formData.get("active") === "true";
  if (!id.success) go("invalid");
  if (id.data === me.id && !active) go("own");

  const [row] = await db
    .select()
    .from(admins)
    .where(and(eq(admins.id, id.data), eq(admins.shopId, me.shopId)))
    .limit(1);
  if (!row) go("invalid");

  await db.update(admins).set({ isActive: active }).where(eq(admins.id, row.id));
  await db.insert(auditLogs).values({
    shopId: me.shopId,
    adminId: me.id,
    action: active ? "activate" : "deactivate",
    entity: "admin",
    entityId: row.id,
    changes: { email: row.email },
  });
  go("saved");
}

export async function regenerateUserLink(formData: FormData) {
  const me = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("invalid");

  const [row] = await db
    .select()
    .from(admins)
    .where(and(eq(admins.id, id.data), eq(admins.shopId, me.shopId)))
    .limit(1);
  if (!row) go("invalid");

  await db
    .update(admins)
    .set({ telegramLinkCode: randomBytes(4).toString("hex") })
    .where(eq(admins.id, row.id));
  go("saved");
}

export async function unlinkTelegram(formData: FormData) {
  const me = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("invalid");

  const [row] = await db
    .select()
    .from(admins)
    .where(and(eq(admins.id, id.data), eq(admins.shopId, me.shopId)))
    .limit(1);
  if (!row) go("invalid");

  await db.update(admins).set({ telegramChatId: null }).where(eq(admins.id, row.id));
  go("saved");
}
