"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { customersForBroadcast, processBroadcast } from "@/lib/broadcast";
import { uploadPublicObject } from "@/lib/r2";
import { notifyAdmins, notifyCustomerBooking } from "@/lib/notify";
import { createBooking, getShop, rescheduleBooking, setBookingStatus } from "@/lib/scheduling";
import { actorFor, requireAdmin } from "./guard";

function go(path: string, notice: string): never {
  redirect(`${path}?notice=${encodeURIComponent(notice)}`);
}

async function changeStatus(formData: FormData, toStatus: "confirmed" | "done" | "no_show") {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("/bookings", "invalid");
  const result = await setBookingStatus({
    bookingId: id.data,
    toStatus,
    actor: actorFor(admin.id),
    reason: null,
  });
  if (!result.ok) go(`/bookings/${id.data}`, "unavailable");
  if (toStatus === "confirmed") await notifyCustomerBooking(id.data, "confirmed");
  go(`/bookings/${id.data}`, "saved");
}

export async function confirmBooking(formData: FormData) {
  await changeStatus(formData, "confirmed");
}

export async function cancelBooking(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  const reason = z.string().trim().min(1).max(300).safeParse(formData.get("reason"));
  if (!id.success) go("/bookings", "invalid");
  if (!reason.success) go(`/bookings/${id.data}`, "invalid");
  const result = await setBookingStatus({
    bookingId: id.data,
    toStatus: "cancelled",
    actor: actorFor(admin.id),
    reason: reason.data,
  });
  if (!result.ok) go(`/bookings/${id.data}`, "unavailable");
  const sent = await notifyCustomerBooking(id.data, "cancelled");
  await notifyAdmins(id.data, "cancelled");
  go(`/bookings/${id.data}`, sent ? "declined" : "saved");
}

export async function completeBooking(formData: FormData) {
  await changeStatus(formData, "done");
}

export async function noShowBooking(formData: FormData) {
  await changeStatus(formData, "no_show");
}

export async function rescheduleFromDashboard(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      id: z.uuid(),
      startAt: z.string().min(1),
      barberId: z.uuid(),
    })
    .safeParse({
      id: formData.get("id"),
      startAt: formData.get("startAt"),
      barberId: formData.get("barberId"),
    });
  if (!parsed.success) go("/bookings", "invalid");
  const startAt = new Date(parsed.data.startAt);
  const result = await rescheduleBooking({
    bookingId: parsed.data.id,
    startAt,
    barberId: parsed.data.barberId,
    actor: actorFor(admin.id),
  });
  if (!result.ok) redirect(`/bookings/${parsed.data.id}?notice=${result.reason}`);
  await notifyCustomerBooking(parsed.data.id, "rescheduled");
  await notifyAdmins(parsed.data.id, "rescheduled");
  go(`/bookings/${parsed.data.id}`, "saved");
}

export async function createStaffBooking(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      source: z.enum(["walk_in", "phone"]),
      name: z.string().trim().min(1).max(120),
      phone: z.string().trim().max(40).optional(),
      barberId: z.uuid(),
      startAt: z.string().min(1),
      notes: z.string().trim().max(500).optional(),
      serviceIds: z.array(z.uuid()).min(1),
    })
    .safeParse({
      source: formData.get("source"),
      name: formData.get("name"),
      phone: formData.get("phone") || undefined,
      barberId: formData.get("barberId"),
      startAt: formData.get("startAt"),
      notes: formData.get("notes") || undefined,
      serviceIds: formData.getAll("serviceIds").map(String),
    });
  if (!parsed.success) go("/bookings/new", "invalid");
  const result = await createBooking({
    shopId: admin.shopId,
    barberId: parsed.data.barberId,
    services: parsed.data.serviceIds.map((serviceId) => ({
      serviceId,
      styleId: null,
    })),
    startAt: new Date(parsed.data.startAt),
    source: parsed.data.source,
    walkInName: parsed.data.name,
    walkInPhone: parsed.data.phone,
    notes: parsed.data.notes,
    actor: actorFor(admin.id),
    initialStatus: "confirmed",
  });
  if (!result.ok) redirect(`/bookings/new?notice=${result.reason}`);
  await notifyAdmins(result.bookingId, "new");
  go(`/bookings/${result.bookingId}`, "saved");
}

const broadcastSchema = z.object({
  messageAm: z.string().trim().min(1).max(1000),
  messageEn: z.string().trim().min(1).max(1000),
  audience: z.enum(["all", "booked_on_date"]),
  audienceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function sendBroadcast(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = broadcastSchema.safeParse({
    messageAm: formData.get("messageAm"),
    messageEn: formData.get("messageEn"),
    audience: formData.get("audience"),
    audienceDate: formData.get("audienceDate") || undefined,
  });
  if (!parsed.success) go("/broadcasts", "invalid");
  if (parsed.data.audience === "booked_on_date" && !parsed.data.audienceDate) go("/broadcasts", "invalid");
  const shop = await getShop();
  if (!shop) go("/broadcasts", "invalid");
  let imageUrl: string | null = null;
  const file = formData.get("image");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      go("/broadcasts", "image");
    }
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      imageUrl = await uploadPublicObject(
        `broadcasts/${crypto.randomUUID()}.${ext}`,
        Buffer.from(await file.arrayBuffer()),
        file.type,
      );
    } catch {
      go("/broadcasts", "r2");
    }
  }
  const audience = await customersForBroadcast(
    admin.shopId,
    parsed.data.audience,
    parsed.data.audienceDate ?? null,
    shop.timezone,
  );
  const { broadcasts, broadcastRecipients } = await import("@/db/schema");
  const [created] = await db
    .insert(broadcasts)
    .values({
      shopId: admin.shopId,
      messageAm: parsed.data.messageAm,
      messageEn: parsed.data.messageEn,
      imageUrl,
      audience: parsed.data.audience,
      audienceDate: parsed.data.audienceDate ?? null,
      status: "draft",
      createdBy: admin.id,
    })
    .returning();
  if (audience.length > 0) {
    await db.insert(broadcastRecipients).values(
      audience.map((customer) => ({
        broadcastId: created.id,
        customerId: customer.id,
      })),
    );
  }
  await processBroadcast(created.id);
  go("/broadcasts", "sent");
}
