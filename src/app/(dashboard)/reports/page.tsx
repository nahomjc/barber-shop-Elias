import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { DateTime } from "luxon";
import { db } from "@/db";
import { bookingServices, bookings, services } from "@/db/schema";
import { Card, inputClass } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { getShop } from "@/lib/scheduling";
import { requireAdmin } from "@/server/guard";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const shop = await getShop();
  const timezone = shop?.timezone ?? "Africa/Addis_Ababa";
  const from = params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? params.from : DateTime.now().setZone(timezone).startOf("month").toFormat("yyyy-MM-dd");
  const to = params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to) ? params.to : DateTime.now().setZone(timezone).toFormat("yyyy-MM-dd");
  const start = DateTime.fromISO(from, { zone: timezone }).startOf("day");
  const end = DateTime.fromISO(to, { zone: timezone }).plus({ days: 1 }).startOf("day");
  const rows = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.shopId, admin.shopId), gte(bookings.startAt, start.toJSDate()), lt(bookings.startAt, end.toJSDate())));
  const lines = rows.length
    ? await db
        .select({ bookingId: bookingServices.bookingId, nameEn: services.nameEn })
        .from(bookingServices)
        .innerJoin(services, eq(bookingServices.serviceId, services.id))
        .where(inArray(bookingServices.bookingId, rows.map((row) => row.id)))
    : [];
  const byDay = new Map<string, { count: number; income: number }>();
  const byHour = new Map<number, number>();
  const byService = new Map<string, number>();
  let noShow = 0;
  let finished = 0;
  for (const booking of rows) {
    const day = DateTime.fromJSDate(booking.startAt, { zone: "utc" }).setZone(timezone).toFormat("yyyy-MM-dd");
    const bucket = byDay.get(day) ?? { count: 0, income: 0 };
    bucket.count += 1;
    if (["pending", "confirmed", "done"].includes(booking.status)) bucket.income += booking.totalPrice;
    byDay.set(day, bucket);
    if (booking.status !== "cancelled") {
      const hour = DateTime.fromJSDate(booking.startAt, { zone: "utc" }).setZone(timezone).hour;
      byHour.set(hour, (byHour.get(hour) ?? 0) + 1);
    }
    if (booking.status === "no_show") noShow += 1;
    if (booking.status === "done") finished += 1;
  }
  const bookingIds = new Set(rows.filter((row) => row.status !== "cancelled").map((row) => row.id));
  for (const line of lines) {
    if (!bookingIds.has(line.bookingId)) continue;
    byService.set(line.nameEn, (byService.get(line.nameEn) ?? 0) + 1);
  }
  const maxHour = Math.max(1, ...byHour.values());
  const denom = finished + noShow;
  const monthIncome = [...byDay.values()].reduce((sum, day) => sum + day.income, 0);

  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Reports</h1>
      <form className="mb-4 flex flex-wrap gap-2" action="/reports">
        <input className={inputClass} type="date" name="from" defaultValue={from} />
        <input className={inputClass} type="date" name="to" defaultValue={to} />
        <button className="rounded-lg bg-primary px-4 text-sm text-primary-foreground" type="submit">
          Update
        </button>
      </form>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Bookings</p>
          <p className="text-3xl font-semibold">{rows.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Expected income</p>
          <p className="text-3xl font-semibold">{formatMoney(monthIncome, "en")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">No-show rate</p>
          <p className="text-3xl font-semibold">{denom === 0 ? "0%" : `${Math.round((noShow / denom) * 100)}%`}</p>
        </Card>
      </div>
      <Card className="mb-4 p-4">
        <h2 className="mb-3 font-medium">Bookings and income per day</h2>
        <div className="space-y-2 text-sm">
          {[...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, value]) => (
            <div key={day} className="flex justify-between gap-3 border-b border-border py-1">
              <span>{day}</span>
              <span>{value.count} · {formatMoney(value.income, "en")}</span>
            </div>
          ))}
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-medium">Busiest hours</h2>
          {[...byHour.entries()].sort(([a], [b]) => a - b).map(([hour, count]) => (
            <div key={hour} className="mb-2">
              <div className="mb-1 flex justify-between text-xs">
                <span>{hour}:00</span>
                <span>{count}</span>
              </div>
              <div className="h-2 rounded bg-secondary">
                <div className="h-2 rounded bg-primary" style={{ width: `${(count / maxHour) * 100}%` }} />
              </div>
            </div>
          ))}
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 font-medium">Popular services</h2>
          {[...byService.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => (
            <div key={name} className="flex justify-between border-b border-border py-1 text-sm">
              <span>{name}</span>
              <span>{count}</span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
