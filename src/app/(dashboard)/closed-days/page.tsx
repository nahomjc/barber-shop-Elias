import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { barbers, closedDays } from "@/db/schema";
import { Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { formatWhen } from "@/lib/ethiopian-time";
import { deleteClosedDay, saveClosedDay } from "@/server/catalog-actions";
import { requireAdmin } from "@/server/guard";
import { getShop } from "@/lib/scheduling";

export default async function ClosedDaysPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const shop = await getShop();
  const timezone = shop?.timezone ?? "Africa/Addis_Ababa";
  const rows = await db.select().from(closedDays).where(eq(closedDays.shopId, admin.shopId)).orderBy(desc(closedDays.startAt));
  const staff = await db.select().from(barbers).where(eq(barbers.shopId, admin.shopId));
  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Closed days</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        New bookings are blocked in this range. If you notify customers, appointments already booked in the range are cancelled and they get a Telegram message.
      </p>
      <Notice code={params.notice} />
      <Card className="mb-6 p-4">
        <form action={saveClosedDay} className="grid gap-3 md:grid-cols-2">
          <label>
            <span className={labelClass}>Start date</span>
            <input className={inputClass} type="date" name="startDate" required />
          </label>
          <label>
            <span className={labelClass}>Start time</span>
            <input className={inputClass} type="time" name="startTime" defaultValue="08:00" required />
          </label>
          <label>
            <span className={labelClass}>End date</span>
            <input className={inputClass} type="date" name="endDate" required />
          </label>
          <label>
            <span className={labelClass}>End time</span>
            <input className={inputClass} type="time" name="endTime" defaultValue="20:00" required />
          </label>
          <label>
            <span className={labelClass}>Reason in Amharic</span>
            <input className={inputClass} name="reasonAm" />
          </label>
          <label>
            <span className={labelClass}>Reason in English</span>
            <input className={inputClass} name="reasonEn" />
          </label>
          <label>
            <span className={labelClass}>Barber</span>
            <select className={inputClass} name="barberId" defaultValue="">
              <option value="">Whole shop</option>
              {staff.map((barber) => (
                <option key={barber.id} value={barber.id}>
                  {barber.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-end gap-2 text-sm">
            <input type="checkbox" name="notify" defaultChecked /> Cancel existing bookings and message customers
          </label>
          <Button type="submit">Add closure</Button>
        </form>
      </Card>
      <div className="space-y-3">
        {rows.map((row) => (
          <Card key={row.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p>
                {formatWhen(row.startAt, "en", timezone)} – {formatWhen(row.endAt, "en", timezone)}
              </p>
              <p className="text-muted-foreground">{row.reasonEn || row.reasonAm || "No reason"} · {row.barberId ? "One barber" : "Whole shop"}</p>
            </div>
            <form action={deleteClosedDay}>
              <input type="hidden" name="id" value={row.id} />
              <Button type="submit" variant="outline" size="sm">
                Remove
              </Button>
            </form>
          </Card>
        ))}
      </div>
    </div>
  );
}
