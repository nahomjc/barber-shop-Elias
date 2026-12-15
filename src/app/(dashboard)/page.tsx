import Link from "next/link";
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { barbers, bookings, customers } from "@/db/schema";
import { Badge, Button, Card } from "@/components/ui";
import { dayBounds, formatIsoDate, formatWhen } from "@/lib/ethiopian-time";
import { formatMoney } from "@/lib/format";
import { getShop } from "@/lib/scheduling";
import { requireAdmin } from "@/server/guard";

export default async function HomePage() {
  const admin = await requireAdmin();
  const shop = await getShop();
  const timezone = shop?.timezone ?? "Africa/Addis_Ababa";
  const today = formatIsoDate(new Date(), timezone);
  const bounds = dayBounds(today, timezone);
  const rows = await db
    .select({
      booking: bookings,
      customerName: customers.name,
      barberName: barbers.name,
    })
    .from(bookings)
    .leftJoin(customers, eq(bookings.customerId, customers.id))
    .innerJoin(barbers, eq(bookings.barberId, barbers.id))
    .where(and(eq(bookings.shopId, admin.shopId), gte(bookings.startAt, bounds.start), lt(bookings.startAt, bounds.end)))
    .orderBy(asc(bookings.startAt));
  const [upcoming] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(bookings)
    .where(
      and(
        eq(bookings.shopId, admin.shopId),
        inArray(bookings.status, ["pending", "confirmed"]),
        gte(bookings.startAt, new Date()),
      ),
    );
  const income = rows
    .filter((row) => ["pending", "confirmed", "done"].includes(row.booking.status))
    .reduce((sum, row) => sum + row.booking.totalPrice, 0);

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Today</h1>
          <p className="text-sm text-muted-foreground">Prices are information only. Customers pay at the shop.</p>
        </div>
        <Button asChild>
          <Link href="/bookings/new">New booking</Link>
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Today&apos;s bookings</p>
          <p className="text-3xl font-semibold">{rows.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Upcoming</p>
          <p className="text-3xl font-semibold">{upcoming?.value ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-muted-foreground">Expected today</p>
          <p className="text-3xl font-semibold">{formatMoney(income, "en")}</p>
        </Card>
      </div>
      <div className="mt-6 space-y-3">
        {rows.length === 0 ? <Card className="p-4 text-sm text-muted-foreground">No bookings today.</Card> : null}
        {rows.map((row) => (
          <Link key={row.booking.id} href={`/bookings/${row.booking.id}`} className="block">
            <Card className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium">{formatWhen(row.booking.startAt, "en", timezone)}</p>
                <p className="text-sm text-muted-foreground">
                  {row.customerName || row.booking.walkInName || "Walk-in"} · {row.barberName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge>{row.booking.status}</Badge>
                <span className="text-sm">{formatMoney(row.booking.totalPrice, "en")}</span>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
