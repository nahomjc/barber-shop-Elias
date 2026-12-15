import Link from "next/link";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { DateTime } from "luxon";
import { db } from "@/db";
import { barbers, bookings, customers } from "@/db/schema";
import { Badge, Button, Card, inputClass, Notice } from "@/components/ui";
import { dayBounds, formatWhen } from "@/lib/ethiopian-time";
import { formatMoney } from "@/lib/format";
import { getShop } from "@/lib/scheduling";
import { requireAdmin } from "@/server/guard";

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string; status?: string; notice?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const shop = await getShop();
  const timezone = shop?.timezone ?? "Africa/Addis_Ababa";
  const view = params.view === "week" || params.view === "table" ? params.view : "day";
  const anchor = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : DateTime.now().setZone(timezone).toFormat("yyyy-MM-dd");
  const startDay = view === "week" ? DateTime.fromISO(anchor, { zone: timezone }).startOf("week") : DateTime.fromISO(anchor, { zone: timezone });
  const endDay = view === "week" ? startDay.plus({ days: 7 }) : startDay.plus({ days: 1 });
  const rows = await db
    .select({ booking: bookings, customerName: customers.name, barberName: barbers.name })
    .from(bookings)
    .leftJoin(customers, eq(bookings.customerId, customers.id))
    .innerJoin(barbers, eq(bookings.barberId, barbers.id))
    .where(
      and(
        eq(bookings.shopId, admin.shopId),
        gte(bookings.startAt, startDay.toJSDate()),
        lt(bookings.startAt, endDay.toJSDate()),
        params.status ? eq(bookings.status, params.status) : undefined,
      ),
    )
    .orderBy(asc(bookings.startAt));
  const days = view === "week" ? Array.from({ length: 7 }, (_, index) => startDay.plus({ days: index })) : [startDay];
  const prev = startDay.minus({ days: view === "week" ? 7 : 1 }).toFormat("yyyy-MM-dd");
  const next = startDay.plus({ days: view === "week" ? 7 : 1 }).toFormat("yyyy-MM-dd");

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">Bookings</h1>
        <Button asChild>
          <Link href="/bookings/new">Walk-in or phone</Link>
        </Button>
      </div>
      <Notice code={params.notice} />
      <div className="mb-4 flex flex-wrap gap-2">
        {(["day", "week", "table"] as const).map((item) => (
          <Link key={item} className="rounded-lg border border-border bg-card px-3 py-2 text-sm capitalize" href={`/bookings?view=${item}&date=${anchor}`}>
            {item}
          </Link>
        ))}
        <Link className="rounded-lg border border-border px-3 py-2 text-sm" href={`/bookings?view=${view}&date=${prev}`}>
          Previous
        </Link>
        <Link className="rounded-lg border border-border px-3 py-2 text-sm" href={`/bookings?view=${view}&date=${next}`}>
          Next
        </Link>
        <form className="flex gap-2" action="/bookings">
          <input type="hidden" name="view" value={view} />
          <select className={inputClass} name="status" defaultValue={params.status || ""}>
            <option value="">All statuses</option>
            {["pending", "confirmed", "done", "cancelled", "no_show"].map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline">
            Filter
          </Button>
        </form>
      </div>
      {view === "table" ? (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">When</th>
                <th className="p-3 font-medium">Customer</th>
                <th className="p-3 font-medium">Barber</th>
                <th className="p-3 font-medium">Status</th>
                <th className="p-3 font-medium">Price</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.booking.id} className="border-b border-border last:border-0">
                  <td className="p-3">
                    <Link href={`/bookings/${row.booking.id}`}>{formatWhen(row.booking.startAt, "en", timezone)}</Link>
                  </td>
                  <td className="p-3">{row.customerName || row.booking.walkInName || "—"}</td>
                  <td className="p-3">{row.barberName}</td>
                  <td className="p-3">{row.booking.status}</td>
                  <td className="p-3">{formatMoney(row.booking.totalPrice, "en")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={view === "week" ? "grid gap-3 md:grid-cols-7" : "space-y-3"}>
          {days.map((day) => {
            const key = day.toFormat("yyyy-MM-dd");
            const { start, end } = dayBounds(key, timezone);
            const items = rows.filter((row) => row.booking.startAt >= start && row.booking.startAt < end);
            return (
              <Card key={key} className="p-3">
                <p className="mb-2 text-sm font-medium">{day.toFormat("ccc d LLL")}</p>
                <div className="space-y-2">
                  {items.length === 0 ? <p className="text-xs text-muted-foreground">Open</p> : null}
                  {items.map((row) => (
                    <Link key={row.booking.id} href={`/bookings/${row.booking.id}`} className="block rounded-lg bg-secondary p-2 text-xs">
                      <span className="font-medium">{formatWhen(row.booking.startAt, "en", timezone).split("·").pop()}</span>
                      <span className="mt-1 block">{row.customerName || row.booking.walkInName || "Walk-in"}</span>
                      <Badge className="mt-1">{row.booking.status}</Badge>
                    </Link>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
