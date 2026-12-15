"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { DateTime } from "luxon";
import { z } from "zod";
import { db } from "@/db";
import { barberServices, barbers, serviceStyles, services } from "@/db/schema";
import { internationalTimeLabel, upcomingDateStrings } from "@/lib/ethiopian-time";
import { notifyAdmins } from "@/lib/notify";
import { availableStarts, bookableDates, createBooking, getShop, getShopSettings } from "@/lib/scheduling";

export type BookBarber = {
  id: string;
  name: string;
  photoUrl: string | null;
  services: { id: string; name: string; price: number; durationMin: number }[];
};

export async function loadBookingCatalog() {
  const shop = await getShop();
  if (!shop) return { shop: null, barbers: [] as BookBarber[] };
  const staff = await db
    .select()
    .from(barbers)
    .where(and(eq(barbers.shopId, shop.id), eq(barbers.isActive, true)))
    .orderBy(asc(barbers.sortOrder), asc(barbers.name));
  const catalog = await db
    .select()
    .from(services)
    .where(and(eq(services.shopId, shop.id), eq(services.isActive, true)))
    .orderBy(asc(services.sortOrder));
  const links = await db.select().from(barberServices);
  const allowed = new Map<string, Set<string>>();
  for (const link of links) {
    const set = allowed.get(link.barberId) ?? new Set<string>();
    set.add(link.serviceId);
    allowed.set(link.barberId, set);
  }
  const rows: BookBarber[] = staff.map((barber) => ({
    id: barber.id,
    name: barber.name,
    photoUrl: barber.photoUrl,
    services: catalog
      .filter((service) => allowed.get(barber.id)?.has(service.id))
      .map((service) => ({
        id: service.id,
        name: service.nameEn,
        price: service.price,
        durationMin: service.durationMin,
      })),
  }));
  return { shop, barbers: rows.filter((barber) => barber.services.length > 0) };
}

export async function loadBarberStyles(barberId: string) {
  const catalog = await loadBookingCatalog();
  const barber = catalog.barbers.find((row) => row.id === barberId);
  if (!catalog.shop || !barber) return [];
  const ids = barber.services.map((service) => service.id);
  if (ids.length === 0) return [];
  const names = new Map(barber.services.map((service) => [service.id, service.name]));
  const rows = await db
    .select({
      id: serviceStyles.id,
      name: serviceStyles.nameEn,
      imageUrl: serviceStyles.imageUrl,
      serviceId: serviceStyles.serviceId,
    })
    .from(serviceStyles)
    .where(and(eq(serviceStyles.isActive, true), inArray(serviceStyles.serviceId, ids)));
  return rows.map((row) => ({ ...row, serviceName: names.get(row.serviceId) ?? "" }));
}

const daySchema = z.object({
  barberId: z.uuid(),
  serviceId: z.uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function loadBookingDay(input: z.input<typeof daySchema>) {
  const parsed = daySchema.safeParse(input);
  if (!parsed.success) return { dates: [] as DayChip[], slots: [] as SlotChip[], selected: "" };
  const shop = await getShop();
  const shopSettings = shop ? await getShopSettings(shop.id) : null;
  if (!shop || !shopSettings) return { dates: [] as DayChip[], slots: [] as SlotChip[], selected: "" };

  const now = new Date();
  const open = new Set(
    await bookableDates({
      shopId: shop.id,
      barberId: parsed.data.barberId,
      serviceIds: [parsed.data.serviceId],
      now,
    }),
  );
  const dates = upcomingDateStrings(now, shopSettings.bookingDaysAhead, shop.timezone).map((date) => {
    const zoned = DateTime.fromISO(date, { zone: shop.timezone });
    return {
      date,
      open: open.has(date),
      day: zoned.toFormat("d"),
      weekday: zoned.toFormat("ccc").toUpperCase(),
      month: zoned.toFormat("LLLL yyyy"),
    };
  });
  const selected = dates.find((day) => day.date === parsed.data.date && day.open)?.date
    ?? dates.find((day) => day.open)?.date
    ?? dates[0]?.date
    ?? "";
  const starts = selected
    ? await availableStarts({
        shopId: shop.id,
        barberId: parsed.data.barberId,
        serviceIds: [parsed.data.serviceId],
        date: selected,
        now,
      })
    : [];
  const service = await db.select().from(services).where(eq(services.id, parsed.data.serviceId)).limit(1);
  const durationMin = service[0]?.durationMin ?? 30;
  return {
    dates,
    selected,
    slots: starts.map((start) => ({
      iso: start.toISOString(),
      label: internationalTimeLabel(start, shop.timezone),
      range: `${internationalTimeLabel(start, shop.timezone).replace(" ", "")} – ${internationalTimeLabel(new Date(start.getTime() + durationMin * 60_000), shop.timezone)}`,
    })),
  };
}

export type DayChip = {
  date: string;
  open: boolean;
  day: string;
  weekday: string;
  month: string;
};

export type SlotChip = { iso: string; label: string; range: string };

const placeSchema = z.object({
  barberId: z.uuid(),
  serviceId: z.uuid(),
  startAt: z.string().datetime(),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(40),
});

export async function placePublicBooking(input: z.input<typeof placeSchema>) {
  const parsed = placeSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "Add your name and phone, then pick a time." };
  const shop = await getShop();
  if (!shop) return { ok: false as const, message: "The shop is not ready for bookings yet." };
  const result = await createBooking({
    shopId: shop.id,
    barberId: parsed.data.barberId,
    services: [{ serviceId: parsed.data.serviceId }],
    source: "phone",
    walkInName: parsed.data.name,
    walkInPhone: parsed.data.phone,
    actor: "web:guest",
    initialStatus: "pending",
    startAt: new Date(parsed.data.startAt),
  });
  if (!result.ok) {
    return {
      ok: false as const,
      message: result.reason === "conflict" ? "That time was just taken. Pick another." : "That time is not available.",
    };
  }
  try {
    await notifyAdmins(result.bookingId, "new");
  } catch {
    // The booking is saved even when Telegram is not configured.
  }
  return { ok: true as const, bookingId: result.bookingId };
}
