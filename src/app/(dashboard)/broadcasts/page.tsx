import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { broadcasts } from "@/db/schema";
import { Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { sendBroadcast } from "@/server/booking-actions";
import { requireAdmin } from "@/server/guard";

export default async function BroadcastsPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const rows = await db.select().from(broadcasts).where(eq(broadcasts.shopId, admin.shopId)).orderBy(desc(broadcasts.createdAt)).limit(20);
  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Broadcast</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Messages go out in batches of about 25 per second. Customers who blocked the bot are marked and skipped next time.
      </p>
      <Notice code={params.notice} />
      <Card className="mb-6 p-4">
        <form action={sendBroadcast} className="grid gap-3">
          <label>
            <span className={labelClass}>Amharic message</span>
            <textarea className={`${inputClass} h-28 py-2`} name="messageAm" required />
          </label>
          <label>
            <span className={labelClass}>English message</span>
            <textarea className={`${inputClass} h-28 py-2`} name="messageEn" required />
          </label>
          <label>
            <span className={labelClass}>Optional image</span>
            <input className={inputClass} type="file" name="image" accept="image/jpeg,image/png,image/webp" />
          </label>
          <label>
            <span className={labelClass}>Audience</span>
            <select className={inputClass} name="audience" defaultValue="all">
              <option value="all">All customers</option>
              <option value="booked_on_date">Customers booked on a date</option>
            </select>
          </label>
          <label>
            <span className={labelClass}>Date, if limited to bookings</span>
            <input className={inputClass} type="date" name="audienceDate" />
          </label>
          <Button type="submit">Send</Button>
        </form>
      </Card>
      <div className="space-y-3">
        {rows.map((row) => (
          <Card key={row.id} className="p-4 text-sm">
            <p className="font-medium">{row.status} · sent {row.sentCount} · failed {row.failedCount}</p>
            <p className="mt-1 text-muted-foreground">{row.audience}{row.audienceDate ? ` · ${row.audienceDate}` : ""}</p>
            <p className="mt-2">{row.messageEn}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
