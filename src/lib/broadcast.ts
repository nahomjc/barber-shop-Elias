import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { broadcastRecipients, broadcasts, bookings, customers } from "@/db/schema";
import { dayBounds } from "./ethiopian-time";
import { sendCustomerPhoto, sendCustomerText } from "./notify";

const BATCH = 25;

export async function processBroadcast(broadcastId: string) {
  const [broadcast] = await db.select().from(broadcasts).where(eq(broadcasts.id, broadcastId)).limit(1);
  if (!broadcast || broadcast.status === "sent") return broadcast ?? null;

  await db.update(broadcasts).set({ status: "sending" }).where(eq(broadcasts.id, broadcastId));

  const queued = await db
    .select({
      customerId: broadcastRecipients.customerId,
      telegramId: customers.telegramId,
      language: customers.language,
      isBlocked: customers.isBlocked,
    })
    .from(broadcastRecipients)
    .innerJoin(customers, eq(broadcastRecipients.customerId, customers.id))
    .where(and(eq(broadcastRecipients.broadcastId, broadcastId), eq(broadcastRecipients.status, "queued")));

  let sent = broadcast.sentCount;
  let failed = broadcast.failedCount;

  for (let index = 0; index < queued.length; index += BATCH) {
    const batch = queued.slice(index, index + BATCH);
    await Promise.all(
      batch.map(async (recipient) => {
        const lang = recipient.language === "en" ? "en" : "am";
        const text = lang === "en" ? broadcast.messageEn : broadcast.messageAm;
        if (recipient.isBlocked) {
          failed += 1;
          await db
            .update(broadcastRecipients)
            .set({ status: "failed", error: "blocked" })
            .where(
              and(
                eq(broadcastRecipients.broadcastId, broadcastId),
                eq(broadcastRecipients.customerId, recipient.customerId),
              ),
            );
          return;
        }
        const result = broadcast.imageUrl
          ? await sendCustomerPhoto(recipient.telegramId, broadcast.imageUrl, text, recipient.customerId)
          : await sendCustomerText(recipient.telegramId, text, recipient.customerId);
        if (result.ok) {
          sent += 1;
          await db
            .update(broadcastRecipients)
            .set({ status: "sent", sentAt: new Date() })
            .where(
              and(
                eq(broadcastRecipients.broadcastId, broadcastId),
                eq(broadcastRecipients.customerId, recipient.customerId),
              ),
            );
        } else {
          failed += 1;
          await db
            .update(broadcastRecipients)
            .set({ status: "failed", error: result.error })
            .where(
              and(
                eq(broadcastRecipients.broadcastId, broadcastId),
                eq(broadcastRecipients.customerId, recipient.customerId),
              ),
            );
        }
      }),
    );
    await db
      .update(broadcasts)
      .set({ sentCount: sent, failedCount: failed })
      .where(eq(broadcasts.id, broadcastId));
    if (index + BATCH < queued.length) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  const status = sent === 0 && failed > 0 ? "failed" : "sent";
  await db.update(broadcasts).set({ status, sentCount: sent, failedCount: failed }).where(eq(broadcasts.id, broadcastId));
  return db.select().from(broadcasts).where(eq(broadcasts.id, broadcastId)).limit(1).then((rows) => rows[0] ?? null);
}

export async function customersForBroadcast(
  shopId: string,
  audience: "all" | "booked_on_date",
  audienceDate: string | null,
  timezone: string,
) {
  if (audience === "all") {
    return db.select().from(customers).where(eq(customers.shopId, shopId));
  }
  if (!audienceDate) return [];
  const bounds = dayBounds(audienceDate, timezone);
  const detailed = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.shopId, shopId), inArray(bookings.status, ["pending", "confirmed"])));
  const ids = new Set<string>();
  for (const booking of detailed) {
    if (booking.customerId && booking.startAt < bounds.end && booking.endAt > bounds.start) {
      ids.add(booking.customerId);
    }
  }
  if (ids.size === 0) return [];
  return db.select().from(customers).where(inArray(customers.id, [...ids]));
}
