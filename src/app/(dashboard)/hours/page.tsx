import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { barbers, breaks, workingHours } from "@/db/schema";
import { Button, Card, inputClass, Notice } from "@/components/ui";
import { saveHours } from "@/server/catalog-actions";
import { requireAdmin } from "@/server/guard";

const WEEKDAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 0, label: "Sunday" },
];

function hhmm(value: string | undefined, fallback: string) {
  return (value || fallback).slice(0, 5);
}

export default async function HoursPage({
  searchParams,
}: {
  searchParams: Promise<{ barber?: string; notice?: string }>;
}) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const staff = await db.select().from(barbers).where(eq(barbers.shopId, admin.shopId));
  const scope = params.barber && params.barber !== "shop" ? params.barber : "shop";
  const barberId = scope === "shop" ? null : scope;
  const hours = await db
    .select()
    .from(workingHours)
    .where(and(eq(workingHours.shopId, admin.shopId), barberId ? eq(workingHours.barberId, barberId) : isNull(workingHours.barberId)));
  const breakRows = await db
    .select()
    .from(breaks)
    .where(and(eq(breaks.shopId, admin.shopId), barberId ? eq(breaks.barberId, barberId) : isNull(breaks.barberId)));

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Working hours</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Shop hours apply until a barber has their own rows. Slot length is set in Settings. Weekdays use Sunday = 0.
      </p>
      <Notice code={params.notice} />
      <div className="mb-4 flex flex-wrap gap-2">
        <a className="rounded-lg border border-border bg-card px-3 py-2 text-sm" href="/hours?barber=shop">
          Whole shop
        </a>
        {staff.map((barber) => (
          <a key={barber.id} className="rounded-lg border border-border bg-card px-3 py-2 text-sm" href={`/hours?barber=${barber.id}`}>
            {barber.name}
          </a>
        ))}
      </div>
      <Card className="p-4">
        <form action={saveHours} className="space-y-4">
          <input type="hidden" name="barberId" value={scope} />
          {WEEKDAYS.map((day) => {
            const hour = hours.find((row) => row.weekday === day.value);
            const dayBreaks = breakRows.filter((row) => row.weekday === day.value);
            return (
              <div key={day.value} className="grid gap-2 border-b border-border pb-4 md:grid-cols-6">
                <p className="font-medium md:col-span-6">{day.label}</p>
                <label className="text-sm">
                  Open
                  <input className={inputClass} type="time" name={`open_${day.value}`} defaultValue={hhmm(hour?.openTime, "08:00")} required />
                </label>
                <label className="text-sm">
                  Close
                  <input className={inputClass} type="time" name={`close_${day.value}`} defaultValue={hhmm(hour?.closeTime, "20:00")} required />
                </label>
                <label className="flex items-end gap-2 text-sm">
                  <input type="checkbox" name={`closed_${day.value}`} defaultChecked={hour?.isClosed ?? false} /> Closed
                </label>
                <label className="text-sm">
                  Break 1
                  <input className={inputClass} type="time" name={`b1s_${day.value}`} defaultValue={hhmm(dayBreaks[0]?.startTime, "")} />
                </label>
                <label className="text-sm">
                  Until
                  <input className={inputClass} type="time" name={`b1e_${day.value}`} defaultValue={hhmm(dayBreaks[0]?.endTime, "")} />
                </label>
                <label className="text-sm">
                  Break 2
                  <input className={inputClass} type="time" name={`b2s_${day.value}`} defaultValue={hhmm(dayBreaks[1]?.startTime, "")} />
                  <input className={`${inputClass} mt-1`} type="time" name={`b2e_${day.value}`} defaultValue={hhmm(dayBreaks[1]?.endTime, "")} />
                </label>
              </div>
            );
          })}
          <Button type="submit">Save hours</Button>
        </form>
      </Card>
    </div>
  );
}
