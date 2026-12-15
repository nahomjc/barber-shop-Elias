import { and, asc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { bookings, broadcasts } from "@/db/schema";
import { processBroadcast } from "@/lib/broadcast";
import { notifyCustomerBooking } from "@/lib/notify";
import { getShop, getShopSettings } from "@/lib/scheduling";

export const maxDuration = 60;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  return Boolean(secret) && header === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!authorized(request)) return new Response("unauthorized", { status: 401 });

  const shop = await getShop();
  const shopSettings = shop ? await getShopSettings(shop.id) : null;
  let reminders = 0;
  if (shop && shopSettings) {
    const now = new Date();
    const horizon = new Date(now.getTime() + shopSettings.reminderBeforeMin * 60_000);
    const due = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(
        and(
          eq(bookings.shopId, shop.id),
          inArray(bookings.status, ["pending", "confirmed"]),
          isNull(bookings.reminderSentAt),
          gt(bookings.startAt, now),
          lte(bookings.startAt, horizon),
        ),
      )
      .orderBy(asc(bookings.startAt))
      .limit(50);
    for (const booking of due) {
      const [claimed] = await db
        .update(bookings)
        .set({ reminderSentAt: now })
        .where(and(eq(bookings.id, booking.id), isNull(bookings.reminderSentAt)))
        .returning({ id: bookings.id });
      if (!claimed) continue;
      const delivered = await notifyCustomerBooking(booking.id, "reminder");
      if (!delivered) {
        await db.update(bookings).set({ reminderSentAt: null }).where(eq(bookings.id, booking.id));
        continue;
      }
      reminders += 1;
    }
  }

  const pending = await db.select().from(broadcasts).where(eq(broadcasts.status, "sending")).limit(1);
  let resumed: string | null = null;
  if (pending[0]) {
    await processBroadcast(pending[0].id);
    resumed = pending[0].id;
  }

  return Response.json({ reminders, resumed });
}
