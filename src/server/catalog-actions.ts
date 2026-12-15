"use server";

import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { DateTime } from "luxon";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import {
  admins,
  auditLogs,
  barberServices,
  barbers,
  bookings,
  breaks,
  closedDays,
  serviceStyles,
  services,
  settings,
  workingHours,
} from "@/db/schema";
import { keyFromPublicUrl, deletePublicObject, uploadPublicObject } from "@/lib/r2";
import { notifyCustomerBooking } from "@/lib/notify";
import { getShop, setBookingStatus } from "@/lib/scheduling";
import { actorFor, requireAdmin } from "./guard";

function go(path: string, notice: string): never {
  redirect(`${path}?notice=${encodeURIComponent(notice)}`);
}

async function audit(shopId: string, adminId: string, action: string, entity: string, entityId: string | null, changes: unknown) {
  await db.insert(auditLogs).values({ shopId, adminId, action, entity, entityId, changes });
}

const serviceSchema = z.object({
  id: z.uuid().optional(),
  nameAm: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().min(1).max(80),
  descriptionAm: z.string().trim().max(400).optional(),
  descriptionEn: z.string().trim().max(400).optional(),
  price: z.coerce.number().positive().max(1_000_000),
  durationMin: z.coerce.number().int().positive().max(480),
  hasStyles: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999),
});

export async function saveService(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = serviceSchema.safeParse({
    id: formData.get("id") || undefined,
    nameAm: formData.get("nameAm"),
    nameEn: formData.get("nameEn"),
    descriptionAm: formData.get("descriptionAm") || undefined,
    descriptionEn: formData.get("descriptionEn") || undefined,
    price: formData.get("price"),
    durationMin: formData.get("durationMin"),
    hasStyles: formData.get("hasStyles") === "on",
    isActive: formData.get("isActive") === "on",
    sortOrder: formData.get("sortOrder") || 0,
  });
  if (!parsed.success) go("/services", "invalid");
  const value = parsed.data;
  if (value.id) {
    await db
      .update(services)
      .set({
        nameAm: value.nameAm,
        nameEn: value.nameEn,
        descriptionAm: value.descriptionAm || null,
        descriptionEn: value.descriptionEn || null,
        price: value.price,
        durationMin: value.durationMin,
        hasStyles: value.hasStyles,
        isActive: value.isActive,
        sortOrder: value.sortOrder,
      })
      .where(and(eq(services.id, value.id), eq(services.shopId, admin.shopId)));
    await audit(admin.shopId, admin.id, "service.update", "service", value.id, value);
  } else {
    const { id: _id, ...fields } = value;
    const [created] = await db
      .insert(services)
      .values({
        shopId: admin.shopId,
        ...fields,
        descriptionAm: fields.descriptionAm || null,
        descriptionEn: fields.descriptionEn || null,
      })
      .returning();
    await audit(admin.shopId, admin.id, "service.create", "service", created.id, value);
  }
  go("/services", "saved");
}

export async function deleteService(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("/services", "invalid");
  try {
    await db.delete(services).where(and(eq(services.id, id.data), eq(services.shopId, admin.shopId)));
    await audit(admin.shopId, admin.id, "service.delete", "service", id.data, null);
  } catch {
    go("/services", "in-use");
  }
  go("/services", "saved");
}

const barberSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(40).optional(),
  isActive: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999),
  serviceIds: z.array(z.uuid()),
});

export async function saveBarber(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = barberSchema.safeParse({
    id: formData.get("id") || undefined,
    name: formData.get("name"),
    phone: formData.get("phone") || undefined,
    isActive: formData.get("isActive") === "on",
    sortOrder: formData.get("sortOrder") || 0,
    serviceIds: formData.getAll("serviceIds").map(String),
  });
  if (!parsed.success) go("/barbers", "invalid");
  const value = parsed.data;
  const catalog = await db.select({ id: services.id }).from(services).where(eq(services.shopId, admin.shopId));
  const allowed = new Set(catalog.map((row) => row.id));
  const serviceIds = value.serviceIds.filter((id) => allowed.has(id));
  let barberId = value.id;
  if (barberId) {
    await db
      .update(barbers)
      .set({
        name: value.name,
        phone: value.phone || null,
        isActive: value.isActive,
        sortOrder: value.sortOrder,
      })
      .where(and(eq(barbers.id, barberId), eq(barbers.shopId, admin.shopId)));
  } else {
    const [created] = await db
      .insert(barbers)
      .values({
        shopId: admin.shopId,
        name: value.name,
        phone: value.phone || null,
        isActive: value.isActive,
        sortOrder: value.sortOrder,
      })
      .returning();
    barberId = created.id;
  }
  await db.delete(barberServices).where(eq(barberServices.barberId, barberId));
  if (serviceIds.length > 0) {
    await db.insert(barberServices).values(serviceIds.map((serviceId) => ({ barberId, serviceId })));
  }
  await audit(admin.shopId, admin.id, "barber.save", "barber", barberId, { ...value, serviceIds });
  go("/barbers", "saved");
}

export async function deleteBarber(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("/barbers", "invalid");
  try {
    await db.delete(barbers).where(and(eq(barbers.id, id.data), eq(barbers.shopId, admin.shopId)));
    await audit(admin.shopId, admin.id, "barber.delete", "barber", id.data, null);
  } catch {
    go("/barbers", "in-use");
  }
  go("/barbers", "saved");
}

const styleSchema = z.object({
  serviceId: z.uuid(),
  nameAm: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().min(1).max(80),
  sortOrder: z.coerce.number().int().min(0).max(999),
  isActive: z.boolean(),
});

export async function saveStyle(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = styleSchema.safeParse({
    serviceId: formData.get("serviceId"),
    nameAm: formData.get("nameAm"),
    nameEn: formData.get("nameEn"),
    sortOrder: formData.get("sortOrder") || 0,
    isActive: formData.get("isActive") === "on",
  });
  if (!parsed.success) go("/hairstyles", "invalid");
  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, parsed.data.serviceId), eq(services.shopId, admin.shopId)))
    .limit(1);
  if (!service) go("/hairstyles", "invalid");
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) go("/hairstyles", "image");
  if (file.size > 5 * 1024 * 1024) go("/hairstyles", "image");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) go("/hairstyles", "image");
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  let imageUrl: string;
  try {
    imageUrl = await uploadPublicObject(
      `styles/${crypto.randomUUID()}.${ext}`,
      Buffer.from(await file.arrayBuffer()),
      file.type,
    );
  } catch {
    go("/hairstyles", "r2");
  }
  const [created] = await db
    .insert(serviceStyles)
    .values({
      serviceId: service.id,
      nameAm: parsed.data.nameAm,
      nameEn: parsed.data.nameEn,
      imageUrl,
      isActive: parsed.data.isActive,
      sortOrder: parsed.data.sortOrder,
    })
    .returning();
  await db.update(services).set({ hasStyles: true }).where(eq(services.id, service.id));
  await audit(admin.shopId, admin.id, "style.create", "service_style", created.id, parsed.data);
  go("/hairstyles", "saved");
}

export async function toggleStyle(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("/hairstyles", "invalid");
  const [style] = await db
    .select({ style: serviceStyles, shopId: services.shopId })
    .from(serviceStyles)
    .innerJoin(services, eq(serviceStyles.serviceId, services.id))
    .where(eq(serviceStyles.id, id.data))
    .limit(1);
  if (!style || style.shopId !== admin.shopId) go("/hairstyles", "invalid");
  await db.update(serviceStyles).set({ isActive: !style.style.isActive }).where(eq(serviceStyles.id, id.data));
  await audit(admin.shopId, admin.id, "style.toggle", "service_style", id.data, { isActive: !style.style.isActive });
  go("/hairstyles", "saved");
}

export async function deleteStyle(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("/hairstyles", "invalid");
  const [style] = await db
    .select({ style: serviceStyles, shopId: services.shopId })
    .from(serviceStyles)
    .innerJoin(services, eq(serviceStyles.serviceId, services.id))
    .where(eq(serviceStyles.id, id.data))
    .limit(1);
  if (!style || style.shopId !== admin.shopId) go("/hairstyles", "invalid");
  try {
    await db.delete(serviceStyles).where(eq(serviceStyles.id, id.data));
  } catch {
    go("/hairstyles", "in-use");
  }
  const key = keyFromPublicUrl(style.style.imageUrl);
  if (key) await deletePublicObject(key).catch(() => undefined);
  await audit(admin.shopId, admin.id, "style.delete", "service_style", id.data, null);
  go("/hairstyles", "saved");
}

const timeSchema = z.string().regex(/^\d{2}:\d{2}$/);

export async function saveHours(formData: FormData) {
  const admin = await requireAdmin();
  const scope = String(formData.get("barberId") || "shop");
  const barberId = scope === "shop" ? null : scope;
  if (barberId && !z.uuid().safeParse(barberId).success) go("/hours", "invalid");
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  const hourRows: {
    shopId: string;
    barberId: string | null;
    weekday: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  }[] = [];
  const breakRows: {
    shopId: string;
    barberId: string | null;
    weekday: number;
    startTime: string;
    endTime: string;
  }[] = [];
  for (const weekday of weekdays) {
    const open = timeSchema.safeParse(formData.get(`open_${weekday}`));
    const close = timeSchema.safeParse(formData.get(`close_${weekday}`));
    if (!open.success || !close.success || open.data >= close.data) go("/hours", "invalid");
    hourRows.push({
      shopId: admin.shopId,
      barberId,
      weekday,
      openTime: `${open.data}:00`,
      closeTime: `${close.data}:00`,
      isClosed: formData.get(`closed_${weekday}`) === "on",
    });
    for (const index of [1, 2]) {
      const start = String(formData.get(`b${index}s_${weekday}`) || "");
      const end = String(formData.get(`b${index}e_${weekday}`) || "");
      if (!start && !end) continue;
      if (!timeSchema.safeParse(start).success || !timeSchema.safeParse(end).success || start >= end) {
        go("/hours", "invalid");
      }
      breakRows.push({
        shopId: admin.shopId,
        barberId,
        weekday,
        startTime: `${start}:00`,
        endTime: `${end}:00`,
      });
    }
  }
  await db.delete(workingHours).where(
    and(eq(workingHours.shopId, admin.shopId), barberId ? eq(workingHours.barberId, barberId) : isNull(workingHours.barberId)),
  );
  await db.delete(breaks).where(
    and(eq(breaks.shopId, admin.shopId), barberId ? eq(breaks.barberId, barberId) : isNull(breaks.barberId)),
  );
  await db.insert(workingHours).values(hourRows);
  if (breakRows.length > 0) await db.insert(breaks).values(breakRows);
  await audit(admin.shopId, admin.id, "hours.save", "working_hours", null, { barberId });
  go(`/hours?barber=${scope}`, "saved");
}

export async function saveClosedDay(formData: FormData) {
  const admin = await requireAdmin();
  const shop = await getShop();
  if (!shop) go("/closed-days", "invalid");
  const schema = z.object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startTime: timeSchema,
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endTime: timeSchema,
    reasonAm: z.string().trim().max(200).optional(),
    reasonEn: z.string().trim().max(200).optional(),
    notify: z.boolean(),
    barberId: z.uuid().optional(),
  });
  const parsed = schema.safeParse({
    startDate: formData.get("startDate"),
    startTime: formData.get("startTime"),
    endDate: formData.get("endDate"),
    endTime: formData.get("endTime"),
    reasonAm: formData.get("reasonAm") || undefined,
    reasonEn: formData.get("reasonEn") || undefined,
    notify: formData.get("notify") === "on",
    barberId: formData.get("barberId") || undefined,
  });
  if (!parsed.success) go("/closed-days", "invalid");
  const startAt = DateTime.fromISO(`${parsed.data.startDate}T${parsed.data.startTime}`, { zone: shop.timezone });
  const endAt = DateTime.fromISO(`${parsed.data.endDate}T${parsed.data.endTime}`, { zone: shop.timezone });
  if (!startAt.isValid || !endAt.isValid || endAt <= startAt) go("/closed-days", "invalid");
  const [created] = await db
    .insert(closedDays)
    .values({
      shopId: admin.shopId,
      barberId: parsed.data.barberId ?? null,
      startAt: startAt.toJSDate(),
      endAt: endAt.toJSDate(),
      reasonAm: parsed.data.reasonAm || null,
      reasonEn: parsed.data.reasonEn || null,
      notifyCustomers: parsed.data.notify,
    })
    .returning();
  let cancelled = 0;
  if (parsed.data.notify) {
    const rows = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.shopId, admin.shopId), inArray(bookings.status, ["pending", "confirmed"])));
    for (const booking of rows) {
      const applies = !parsed.data.barberId || booking.barberId === parsed.data.barberId;
      const overlaps = booking.startAt < endAt.toJSDate() && booking.endAt > startAt.toJSDate();
      if (!applies || !overlaps) continue;
      const result = await setBookingStatus({
        bookingId: booking.id,
        toStatus: "cancelled",
        actor: actorFor(admin.id),
        reason: parsed.data.reasonEn || parsed.data.reasonAm || "closed",
      });
      if (result.ok) {
        cancelled += 1;
        await notifyCustomerBooking(booking.id, "closed", {
          am: parsed.data.reasonAm,
          en: parsed.data.reasonEn,
        });
      }
    }
  }
  await audit(admin.shopId, admin.id, "closed_day.create", "closed_day", created.id, { cancelled });
  go("/closed-days", cancelled ? `cancelled-${cancelled}` : "saved");
}

export async function deleteClosedDay(formData: FormData) {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) go("/closed-days", "invalid");
  await db.delete(closedDays).where(and(eq(closedDays.id, id.data), eq(closedDays.shopId, admin.shopId)));
  await audit(admin.shopId, admin.id, "closed_day.delete", "closed_day", id.data, null);
  go("/closed-days", "saved");
}

const settingsSchema = z.object({
  slotIntervalMin: z.coerce.number().int().min(5).max(120),
  minNoticeMin: z.coerce.number().int().min(0).max(24 * 60),
  bookingDaysAhead: z.coerce.number().int().min(1).max(30),
  reminderBeforeMin: z.coerce.number().int().min(5).max(24 * 60),
  allowCustomerCancel: z.boolean(),
  cancelBeforeMin: z.coerce.number().int().min(0).max(24 * 60),
  shopName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(200).optional(),
  mapUrl: z.string().trim().max(300).optional(),
});

export async function saveSettings(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = settingsSchema.safeParse({
    slotIntervalMin: formData.get("slotIntervalMin"),
    minNoticeMin: formData.get("minNoticeMin"),
    bookingDaysAhead: formData.get("bookingDaysAhead"),
    reminderBeforeMin: formData.get("reminderBeforeMin"),
    allowCustomerCancel: formData.get("allowCustomerCancel") === "on",
    cancelBeforeMin: formData.get("cancelBeforeMin"),
    shopName: formData.get("shopName"),
    phone: formData.get("phone") || undefined,
    address: formData.get("address") || undefined,
    mapUrl: formData.get("mapUrl") || undefined,
  });
  if (!parsed.success) go("/settings", "invalid");
  if (parsed.data.mapUrl && !z.url().safeParse(parsed.data.mapUrl).success) go("/settings", "invalid");
  await db
    .insert(settings)
    .values({
      shopId: admin.shopId,
      slotIntervalMin: parsed.data.slotIntervalMin,
      minNoticeMin: parsed.data.minNoticeMin,
      bookingDaysAhead: parsed.data.bookingDaysAhead,
      reminderBeforeMin: parsed.data.reminderBeforeMin,
      allowCustomerCancel: parsed.data.allowCustomerCancel,
      cancelBeforeMin: parsed.data.cancelBeforeMin,
    })
    .onConflictDoUpdate({
      target: settings.shopId,
      set: {
        slotIntervalMin: parsed.data.slotIntervalMin,
        minNoticeMin: parsed.data.minNoticeMin,
        bookingDaysAhead: parsed.data.bookingDaysAhead,
        reminderBeforeMin: parsed.data.reminderBeforeMin,
        allowCustomerCancel: parsed.data.allowCustomerCancel,
        cancelBeforeMin: parsed.data.cancelBeforeMin,
      },
    });
  const { shops } = await import("@/db/schema");
  await db
    .update(shops)
    .set({
      name: parsed.data.shopName,
      phone: parsed.data.phone || null,
      address: parsed.data.address || null,
      mapUrl: parsed.data.mapUrl || null,
    })
    .where(eq(shops.id, admin.shopId));
  await audit(admin.shopId, admin.id, "settings.update", "settings", admin.shopId, parsed.data);
  go("/settings", "saved");
}

export async function regenerateLinkCode() {
  const admin = await requireAdmin();
  const code = randomBytes(4).toString("hex");
  await db.update(admins).set({ telegramLinkCode: code }).where(eq(admins.id, admin.id));
  await audit(admin.shopId, admin.id, "admin.link_code", "admin", admin.id, null);
  go("/settings", "saved");
}
