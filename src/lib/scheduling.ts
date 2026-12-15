import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  auditLogs,
  barberServices,
  barbers,
  bookingServices,
  bookingStatusHistory,
  bookings,
  breaks,
  closedDays,
  customers,
  serviceStyles,
  services,
  settings,
  shops,
  workingHours,
} from "@/db/schema";
import { isExclusionViolation } from "./errors";
import { dayBounds, formatIsoDate, upcomingDateStrings, weekdayIndex } from "./ethiopian-time";
import {
  applicableClosures,
  barbersWhoCanDoAll,
  getAvailableStartTimes,
  pickFirstFreeBarber,
  resolveBreaks,
  resolveWorkingHours,
  type BusyRange,
  type HoursRow,
} from "./slots";

type DbTx = PgTransaction<NodePgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;
type Executor = typeof db | DbTx;

const ACTIVE = ["pending", "confirmed"] as const;

const choiceSchema = z.object({
  serviceId: z.uuid(),
  styleId: z.uuid().nullable().optional(),
});

export const createBookingSchema = z.object({
  shopId: z.uuid(),
  customerId: z.uuid().nullable().optional(),
  barberId: z.string().min(1),
  services: z.array(choiceSchema).min(1),
  source: z.enum(["telegram", "walk_in", "phone"]),
  walkInName: z.string().trim().max(120).nullable().optional(),
  walkInPhone: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  actor: z.string().min(1).max(80),
  initialStatus: z.enum(["pending", "confirmed"]).optional(),
});

export type BookingResult =
  | { ok: true; bookingId: string; barberId: string }
  | { ok: false; reason: "invalid" | "unavailable" | "conflict" };

export function floorToMinute(date: Date): Date {
  const copy = new Date(date.getTime());
  copy.setUTCSeconds(0, 0);
  return copy;
}

export async function getShop() {
  const [shop] = await db.select().from(shops).limit(1);
  return shop ?? null;
}

export async function getShopSettings(shopId: string) {
  const [row] = await db.select().from(settings).where(eq(settings.shopId, shopId)).limit(1);
  return row ?? null;
}

function adminIdFromActor(actor: string): string | null {
  if (!actor.startsWith("admin:")) return null;
  const id = actor.slice("admin:".length);
  return z.uuid().safeParse(id).success ? id : null;
}

async function writeAudit(
  executor: Executor,
  entry: {
    shopId: string;
    actor: string;
    action: string;
    entity: string;
    entityId?: string | null;
    changes?: unknown;
  },
) {
  await executor.insert(auditLogs).values({
    shopId: entry.shopId,
    adminId: adminIdFromActor(entry.actor),
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    changes: entry.changes ?? null,
  });
}

async function lockBarbers(executor: Executor, ids: string[]) {
  if (ids.length === 0) return;
  const list = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  await executor.execute(sql`select id from barbers where id in (${list}) order by id for update`);
}

type CatalogService = typeof services.$inferSelect;

async function loadCatalog(shopId: string, choices: { serviceId: string; styleId?: string | null }[]) {
  const ids = choices.map((choice) => choice.serviceId);
  if (new Set(ids).size !== ids.length) return null;
  const rows = await db
    .select()
    .from(services)
    .where(and(eq(services.shopId, shopId), inArray(services.id, ids), eq(services.isActive, true)));
  if (rows.length !== ids.length) return null;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ordered: { service: CatalogService; styleId: string | null }[] = [];
  for (const choice of choices) {
    const service = byId.get(choice.serviceId);
    if (!service) return null;
    let styleId: string | null = choice.styleId ?? null;
    if (styleId) {
      const [style] = await db
        .select()
        .from(serviceStyles)
        .where(
          and(
            eq(serviceStyles.id, styleId),
            eq(serviceStyles.serviceId, service.id),
            eq(serviceStyles.isActive, true),
          ),
        )
        .limit(1);
      if (!style) return null;
    } else {
      styleId = null;
    }
    ordered.push({ service, styleId });
  }
  return ordered;
}

export async function eligibleBarbers(shopId: string, serviceIds: string[], executor: Executor = db) {
  const rows = await executor
    .select()
    .from(barbers)
    .where(eq(barbers.shopId, shopId))
    .orderBy(asc(barbers.sortOrder), asc(barbers.name));
  const links = rows.length
    ? await executor
        .select()
        .from(barberServices)
        .where(inArray(barberServices.barberId, rows.map((barber) => barber.id)))
    : [];
  const byBarber = new Map<string, string[]>();
  for (const link of links) {
    const list = byBarber.get(link.barberId) ?? [];
    list.push(link.serviceId);
    byBarber.set(link.barberId, list);
  }
  return barbersWhoCanDoAll(
    rows.map((barber) => ({ ...barber, serviceIds: byBarber.get(barber.id) ?? [] })),
    serviceIds,
  );
}

async function loadScheduleContext(executor: Executor, shopId: string, barberIds: string[], date: string) {
  const [shop] = await executor.select().from(shops).where(eq(shops.id, shopId)).limit(1);
  const [shopSettings] = await executor.select().from(settings).where(eq(settings.shopId, shopId)).limit(1);
  if (!shop || !shopSettings) return null;
  const bounds = dayBounds(date, shop.timezone);
  const hourRows = await executor.select().from(workingHours).where(eq(workingHours.shopId, shopId));
  const breakRows = await executor.select().from(breaks).where(eq(breaks.shopId, shopId));
  const closureRows = await executor
    .select()
    .from(closedDays)
    .where(
      and(
        eq(closedDays.shopId, shopId),
        sql`${closedDays.startAt} < ${bounds.end}`,
        sql`${closedDays.endAt} > ${bounds.start}`,
      ),
    );
  const busyRows =
    barberIds.length === 0
      ? []
      : await executor
          .select({
            id: bookings.id,
            barberId: bookings.barberId,
            startAt: bookings.startAt,
            endAt: bookings.endAt,
          })
          .from(bookings)
          .where(
            and(
              inArray(bookings.barberId, barberIds),
              inArray(bookings.status, [...ACTIVE]),
              sql`${bookings.startAt} < ${bounds.end}`,
              sql`${bookings.endAt} > ${bounds.start}`,
            ),
          );

  return { shop, shopSettings, hourRows, breakRows, closureRows, busyRows, bounds };
}

function toHours(row: { weekday: number; openTime: string; closeTime: string; isClosed: boolean }): HoursRow {
  return {
    weekday: row.weekday,
    openTime: row.openTime,
    closeTime: row.closeTime,
    isClosed: row.isClosed,
  };
}

export async function availableStarts(options: {
  shopId: string;
  barberId: string | "any";
  serviceIds: string[];
  date: string;
  durationMin?: number;
  ignoreBookingId?: string;
  now?: Date;
  executor?: Executor;
}): Promise<Date[]> {
  const executor = options.executor ?? db;
  const catalog = await executor
    .select()
    .from(services)
    .where(and(eq(services.shopId, options.shopId), inArray(services.id, options.serviceIds)));
  if (catalog.length !== new Set(options.serviceIds).size) return [];
  const durationMin =
    options.durationMin ?? catalog.reduce((sum, service) => sum + service.durationMin, 0);
  const eligible = await eligibleBarbers(options.shopId, options.serviceIds, executor);
  const chosen =
    options.barberId === "any" ? eligible : eligible.filter((barber) => barber.id === options.barberId);
  if (chosen.length === 0 || durationMin <= 0) return [];

  const context = await loadScheduleContext(
    executor,
    options.shopId,
    chosen.map((barber) => barber.id),
    options.date,
  );
  if (!context) return [];
  const now = options.now ?? new Date();
  const union = new Map<number, Date>();
  const weekday = weekdayIndex(options.date, context.shop.timezone);

  for (const barber of chosen) {
    const barberHours = context.hourRows.filter((row) => row.barberId === barber.id).map(toHours);
    const shopHours = context.hourRows.filter((row) => row.barberId === null).map(toHours);
    const weekdayHours = resolveWorkingHours(shopHours, barberHours, weekday);
    if (!weekdayHours) continue;
    const barberBreaks = context.breakRows
      .filter((row) => row.barberId === barber.id)
      .map((row) => ({ weekday: row.weekday, startTime: row.startTime, endTime: row.endTime }));
    const shopBreaks = context.breakRows
      .filter((row) => row.barberId === null)
      .map((row) => ({ weekday: row.weekday, startTime: row.startTime, endTime: row.endTime }));
    const dayBreaks = resolveBreaks(shopBreaks, barberBreaks, barberHours.length > 0, weekday);
    const closures = applicableClosures(
      context.closureRows.map((row) => ({
        barberId: row.barberId,
        start: row.startAt,
        end: row.endAt,
      })),
      barber.id,
    );
    const busy: BusyRange[] = context.busyRows
      .filter((row) => row.barberId === barber.id)
      .map((row) => ({ id: row.id, start: row.startAt, end: row.endAt }));
    const starts = getAvailableStartTimes({
      timezone: context.shop.timezone,
      date: options.date,
      openTime: weekdayHours.openTime,
      closeTime: weekdayHours.closeTime,
      isClosed: weekdayHours.isClosed,
      breaks: dayBreaks,
      bookings: busy,
      closedPeriods: closures,
      durationMin,
      slotIntervalMin: context.shopSettings.slotIntervalMin,
      now,
      minNoticeMin: context.shopSettings.minNoticeMin,
      ignoreBookingId: options.ignoreBookingId,
    });
    for (const start of starts) union.set(start.getTime(), start);
  }

  return [...union.values()].sort((a, b) => a.getTime() - b.getTime());
}

async function startsForBarber(
  executor: Executor,
  options: {
    shopId: string;
    barberId: string;
    serviceIds: string[];
    date: string;
    durationMin: number;
    ignoreBookingId?: string;
    now: Date;
  },
) {
  return availableStarts({ ...options, executor });
}

export async function createBooking(raw: z.input<typeof createBookingSchema> & { startAt: Date }): Promise<BookingResult> {
  const parsed = createBookingSchema.safeParse(raw);
  if (!parsed.success || Number.isNaN(raw.startAt.getTime())) return { ok: false, reason: "invalid" };
  const input = parsed.data;
  if ((input.source === "walk_in" || input.source === "phone") && !input.walkInName?.trim() && !input.customerId) {
    return { ok: false, reason: "invalid" };
  }
  const catalog = await loadCatalog(input.shopId, input.services);
  if (!catalog) return { ok: false, reason: "invalid" };
  const durationMin = catalog.reduce((sum, line) => sum + line.service.durationMin, 0);
  const totalPrice = catalog.reduce((sum, line) => sum + line.service.price, 0);
  const serviceIds = catalog.map((line) => line.service.id);
  const eligible = await eligibleBarbers(input.shopId, serviceIds);
  const ordered =
    input.barberId === "any" ? eligible : eligible.filter((barber) => barber.id === input.barberId);
  if (ordered.length === 0) return { ok: false, reason: "unavailable" };

  const startAt = floorToMinute(raw.startAt);
  const [shop] = await db.select().from(shops).where(eq(shops.id, input.shopId)).limit(1);
  if (!shop) return { ok: false, reason: "invalid" };
  const date = formatIsoDate(startAt, shop.timezone);
  const now = new Date();
  const openFor = await availableStarts({
    shopId: input.shopId,
    barberId: input.barberId === "any" ? "any" : ordered[0].id,
    serviceIds,
    date,
    durationMin,
    now,
  });
  if (!openFor.some((slot) => slot.getTime() === startAt.getTime())) {
    return { ok: false, reason: "unavailable" };
  }

  if (input.customerId) {
    const [existing] = await db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.customerId, input.customerId),
          eq(bookings.startAt, startAt),
          inArray(bookings.status, [...ACTIVE]),
        ),
      )
      .limit(1);
    if (existing) return { ok: true, bookingId: existing.id, barberId: existing.barberId };
  }

  const status = input.initialStatus ?? (input.source === "telegram" ? "pending" : "confirmed");
  const endAt = new Date(startAt.getTime() + durationMin * 60_000);

  try {
    const created = await db.transaction(async (tx) => {
      const ids = ordered.map((barber) => barber.id);
      await lockBarbers(tx, ids);
      const fresh = await loadScheduleContext(tx, input.shopId, ids, date);
      if (!fresh) return null;
      const busyByBarber = new Map<string, BusyRange[]>();
      for (const row of fresh.busyRows) {
        const list = busyByBarber.get(row.barberId) ?? [];
        list.push({ id: row.id, start: row.startAt, end: row.endAt });
        busyByBarber.set(row.barberId, list);
      }
      const stillFree: string[] = [];
      for (const barber of ordered) {
        const slots = await startsForBarber(tx, {
          shopId: input.shopId,
          barberId: barber.id,
          serviceIds,
          date,
          durationMin,
          now,
        });
        if (slots.some((slot) => slot.getTime() === startAt.getTime())) stillFree.push(barber.id);
      }
      const barberId =
        input.barberId === "any"
          ? pickFirstFreeBarber(
              stillFree.map((id) => ({ id, busy: busyByBarber.get(id) ?? [] })),
              startAt,
              endAt,
            )
          : stillFree[0] ?? null;
      if (!barberId) return null;

      const [booking] = await tx
        .insert(bookings)
        .values({
          shopId: input.shopId,
          customerId: input.customerId ?? null,
          barberId,
          startAt,
          endAt,
          totalPrice,
          totalDurationMin: durationMin,
          status,
          source: input.source,
          walkInName: input.walkInName ?? null,
          walkInPhone: input.walkInPhone ?? null,
          notes: input.notes ?? null,
        })
        .returning();
      await tx.insert(bookingServices).values(
        catalog.map((line) => ({
          bookingId: booking.id,
          serviceId: line.service.id,
          styleId: line.styleId,
          priceAtBooking: line.service.price,
          durationAtBooking: line.service.durationMin,
        })),
      );
      await tx.insert(bookingStatusHistory).values({
        bookingId: booking.id,
        fromStatus: null,
        toStatus: status,
        changedBy: input.actor,
      });
      await writeAudit(tx, {
        shopId: input.shopId,
        actor: input.actor,
        action: "booking.create",
        entity: "booking",
        entityId: booking.id,
        changes: { startAt: startAt.toISOString(), barberId, status, source: input.source },
      });
      return booking;
    });
    if (!created) return { ok: false, reason: "conflict" };
    return { ok: true, bookingId: created.id, barberId: created.barberId };
  } catch (error) {
    if (isExclusionViolation(error)) return { ok: false, reason: "conflict" };
    throw error;
  }
}

export async function rescheduleBooking(raw: {
  bookingId: string;
  startAt: Date;
  barberId?: string;
  actor: string;
}): Promise<BookingResult> {
  const actor = z.string().min(1).safeParse(raw.actor);
  const bookingId = z.uuid().safeParse(raw.bookingId);
  if (!actor.success || !bookingId.success || Number.isNaN(raw.startAt.getTime())) {
    return { ok: false, reason: "invalid" };
  }
  const [current] = await db.select().from(bookings).where(eq(bookings.id, bookingId.data)).limit(1);
  if (!current || !ACTIVE.includes(current.status as (typeof ACTIVE)[number])) {
    return { ok: false, reason: "unavailable" };
  }
  const lines = await db.select().from(bookingServices).where(eq(bookingServices.bookingId, current.id));
  const serviceIds = lines.map((line) => line.serviceId);
  const nextBarber = raw.barberId && raw.barberId !== "any" ? raw.barberId : current.barberId;
  const eligible = await eligibleBarbers(current.shopId, serviceIds);
  if (!eligible.some((barber) => barber.id === nextBarber)) return { ok: false, reason: "unavailable" };
  const [shop] = await db.select().from(shops).where(eq(shops.id, current.shopId)).limit(1);
  if (!shop) return { ok: false, reason: "invalid" };
  const startAt = floorToMinute(raw.startAt);
  const date = formatIsoDate(startAt, shop.timezone);
  const now = new Date();
  const slots = await availableStarts({
    shopId: current.shopId,
    barberId: nextBarber,
    serviceIds,
    date,
    durationMin: current.totalDurationMin,
    ignoreBookingId: current.id,
    now,
  });
  if (!slots.some((slot) => slot.getTime() === startAt.getTime())) return { ok: false, reason: "unavailable" };
  const endAt = new Date(startAt.getTime() + current.totalDurationMin * 60_000);

  try {
    const updated = await db.transaction(async (tx) => {
      await lockBarbers(tx, [nextBarber]);
      const [locked] = await tx.select().from(bookings).where(eq(bookings.id, current.id)).for("update");
      if (!locked || !ACTIVE.includes(locked.status as (typeof ACTIVE)[number])) return null;
      const fresh = await startsForBarber(tx, {
        shopId: locked.shopId,
        barberId: nextBarber,
        serviceIds,
        date,
        durationMin: locked.totalDurationMin,
        ignoreBookingId: locked.id,
        now,
      });
      if (!fresh.some((slot) => slot.getTime() === startAt.getTime())) return null;
      const [row] = await tx
        .update(bookings)
        .set({ startAt, endAt, barberId: nextBarber, updatedAt: new Date(), reminderSentAt: null })
        .where(eq(bookings.id, locked.id))
        .returning();
      await writeAudit(tx, {
        shopId: locked.shopId,
        actor: actor.data,
        action: "booking.reschedule",
        entity: "booking",
        entityId: locked.id,
        changes: {
          from: locked.startAt.toISOString(),
          to: startAt.toISOString(),
          barberId: nextBarber,
        },
      });
      return row;
    });
    if (!updated) return { ok: false, reason: "conflict" };
    return { ok: true, bookingId: updated.id, barberId: updated.barberId };
  } catch (error) {
    if (isExclusionViolation(error)) return { ok: false, reason: "conflict" };
    throw error;
  }
}

export async function setBookingStatus(raw: {
  bookingId: string;
  toStatus: "confirmed" | "cancelled" | "done" | "no_show";
  actor: string;
  reason?: string | null;
}): Promise<{ ok: true } | { ok: false; reason: "invalid" | "unavailable" }> {
  const bookingId = z.uuid().safeParse(raw.bookingId);
  const actor = z.string().min(1).safeParse(raw.actor);
  const toStatus = z.enum(["confirmed", "cancelled", "done", "no_show"]).safeParse(raw.toStatus);
  if (!bookingId.success || !actor.success || !toStatus.success) return { ok: false, reason: "invalid" };

  const updated = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(bookings).where(eq(bookings.id, bookingId.data)).for("update");
    if (!current) return { error: "unavailable" as const };
    const from = current.status;
    const allowed =
      (toStatus.data === "confirmed" && from === "pending") ||
      (["cancelled", "done", "no_show"].includes(toStatus.data) && ACTIVE.includes(from as (typeof ACTIVE)[number]));
    if (!allowed) return { error: "unavailable" as const };
    await tx
      .update(bookings)
      .set({
        status: toStatus.data,
        updatedAt: new Date(),
        cancelledReason: toStatus.data === "cancelled" ? raw.reason ?? null : current.cancelledReason,
      })
      .where(eq(bookings.id, current.id));
    await tx.insert(bookingStatusHistory).values({
      bookingId: current.id,
      fromStatus: from,
      toStatus: toStatus.data,
      changedBy: actor.data,
    });
    if (toStatus.data === "no_show" && current.customerId) {
      const [customer] = await tx.select().from(customers).where(eq(customers.id, current.customerId)).limit(1);
      if (customer) {
        await tx
          .update(customers)
          .set({ noShowCount: customer.noShowCount + 1 })
          .where(eq(customers.id, customer.id));
      }
    }
    await writeAudit(tx, {
      shopId: current.shopId,
      actor: actor.data,
      action: `booking.${toStatus.data}`,
      entity: "booking",
      entityId: current.id,
      changes: { from, to: toStatus.data, reason: raw.reason ?? null },
    });
    return { error: null, shopId: current.shopId };
  });

  if (updated.error) return { ok: false, reason: updated.error };
  return { ok: true };
}

export async function bookingDetail(bookingId: string) {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) return null;
  const [customer] = booking.customerId
    ? await db.select().from(customers).where(eq(customers.id, booking.customerId)).limit(1)
    : [null];
  const [barber] = await db.select().from(barbers).where(eq(barbers.id, booking.barberId)).limit(1);
  const [shop] = await db.select().from(shops).where(eq(shops.id, booking.shopId)).limit(1);
  const lines = await db
    .select({
      serviceId: bookingServices.serviceId,
      styleId: bookingServices.styleId,
      priceAtBooking: bookingServices.priceAtBooking,
      durationAtBooking: bookingServices.durationAtBooking,
      nameAm: services.nameAm,
      nameEn: services.nameEn,
      styleNameAm: serviceStyles.nameAm,
      styleNameEn: serviceStyles.nameEn,
      imageUrl: serviceStyles.imageUrl,
      telegramFileId: serviceStyles.telegramFileId,
    })
    .from(bookingServices)
    .innerJoin(services, eq(bookingServices.serviceId, services.id))
    .leftJoin(serviceStyles, eq(bookingServices.styleId, serviceStyles.id))
    .where(eq(bookingServices.bookingId, booking.id));
  return { booking, customer: customer ?? null, barber: barber ?? null, shop: shop ?? null, lines };
}

export async function bookableDates(options: {
  shopId: string;
  barberId: string | "any";
  serviceIds: string[];
  durationMin?: number;
  ignoreBookingId?: string;
  now?: Date;
}) {
  const shopSettings = await getShopSettings(options.shopId);
  const [shop] = await db.select().from(shops).where(eq(shops.id, options.shopId)).limit(1);
  if (!shop || !shopSettings) return [];
  const dates = upcomingDateStrings(options.now ?? new Date(), shopSettings.bookingDaysAhead, shop.timezone);
  const open: string[] = [];
  for (const date of dates) {
    const slots = await availableStarts({ ...options, date, now: options.now });
    if (slots.length > 0) open.push(date);
  }
  return open;
}
