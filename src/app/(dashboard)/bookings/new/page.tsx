import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { barbers, services } from "@/db/schema";
import { Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { formatWhen } from "@/lib/ethiopian-time";
import { formatMoney } from "@/lib/format";
import { availableStarts, getShop } from "@/lib/scheduling";
import { createStaffBooking } from "@/server/booking-actions";
import { requireAdmin } from "@/server/guard";

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const shop = await getShop();
  const timezone = shop?.timezone ?? "Africa/Addis_Ababa";
  const notice = typeof params.notice === "string" ? params.notice : undefined;
  const catalog = shop
    ? await db.select().from(services).where(and(eq(services.shopId, shop.id), eq(services.isActive, true))).orderBy(asc(services.sortOrder))
    : [];
  const staff = shop
    ? await db.select().from(barbers).where(and(eq(barbers.shopId, shop.id), eq(barbers.isActive, true))).orderBy(asc(barbers.sortOrder))
    : [];
  const selected = (Array.isArray(params.serviceIds) ? params.serviceIds : typeof params.serviceIds === "string" ? [params.serviceIds] : []).filter(Boolean);
  const barberId = typeof params.barberId === "string" ? params.barberId : staff[0]?.id;
  const date = typeof params.date === "string" ? params.date : "";
  const slots =
    shop && barberId && date && selected.length
      ? await availableStarts({ shopId: shop.id, barberId, serviceIds: selected, date })
      : [];

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Walk-in or phone booking</h1>
      <p className="mb-4 text-sm text-muted-foreground">Uses the same free-time rules as the Telegram bot. Payment is taken at the shop.</p>
      <Notice code={notice} />
      <Card className="mb-4 p-4">
        <form className="grid gap-4" action="/bookings/new">
          <label className="block">
            <span className={labelClass}>Source</span>
            <select className={inputClass} name="source" defaultValue={typeof params.source === "string" ? params.source : "walk_in"}>
              <option value="walk_in">Walk-in</option>
              <option value="phone">Phone</option>
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Name</span>
            <input className={inputClass} name="name" defaultValue={typeof params.name === "string" ? params.name : ""} required />
          </label>
          <label className="block">
            <span className={labelClass}>Phone</span>
            <input className={inputClass} name="phone" defaultValue={typeof params.phone === "string" ? params.phone : ""} />
          </label>
          <fieldset>
            <legend className={labelClass}>Services</legend>
            <div className="space-y-2">
              {catalog.map((service) => (
                <label key={service.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="serviceIds" value={service.id} defaultChecked={selected.includes(service.id)} />
                  {service.nameEn} · {formatMoney(service.price, "en")} · {service.durationMin} min
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className={labelClass}>Barber</span>
            <select className={inputClass} name="barberId" defaultValue={barberId}>
              {staff.map((barber) => (
                <option key={barber.id} value={barber.id}>
                  {barber.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>Date</span>
            <input className={inputClass} type="date" name="date" defaultValue={date} required />
          </label>
          <Button type="submit" variant="outline">
            Show free times
          </Button>
        </form>
      </Card>
      {date && selected.length > 0 ? (
        <Card className="p-4">
          {slots.length === 0 ? (
            <p className="text-sm">No free time fits these services on that day.</p>
          ) : (
            <form action={createStaffBooking} className="space-y-3">
              <input type="hidden" name="source" value={typeof params.source === "string" ? params.source : "walk_in"} />
              <input type="hidden" name="name" value={typeof params.name === "string" ? params.name : ""} />
              <input type="hidden" name="phone" value={typeof params.phone === "string" ? params.phone : ""} />
              <input type="hidden" name="barberId" value={barberId} />
              {selected.map((id) => (
                <input key={id} type="hidden" name="serviceIds" value={id} />
              ))}
              <p className="text-sm font-medium">Choose a start time</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {slots.map((slot) => (
                  <label key={slot.toISOString()} className="rounded-lg border border-border px-2 py-2 text-sm">
                    <input className="mr-2" type="radio" name="startAt" value={slot.toISOString()} required />
                    {formatWhen(slot, "en", timezone).split("·").pop()}
                  </label>
                ))}
              </div>
              <Button type="submit">Book</Button>
            </form>
          )}
        </Card>
      ) : null}
      <p className="mt-4 text-sm">
        <Link href="/bookings">Back to bookings</Link>
      </p>
    </div>
  );
}
