import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { barbers } from "@/db/schema";
import { Badge, Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { formatWhen } from "@/lib/ethiopian-time";
import { formatMoney } from "@/lib/format";
import { availableStarts, bookingDetail } from "@/lib/scheduling";
import { cancelBooking, completeBooking, confirmBooking, noShowBooking, rescheduleFromDashboard } from "@/server/booking-actions";
import { requireAdmin } from "@/server/guard";

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: string; date?: string; barberId?: string }>;
}) {
  const admin = await requireAdmin();
  const { id } = await params;
  const query = await searchParams;
  const detail = await bookingDetail(id);
  if (!detail || detail.booking.shopId !== admin.shopId || !detail.shop) notFound();
  const timezone = detail.shop.timezone;
  const staff = await db
    .select()
    .from(barbers)
    .where(and(eq(barbers.shopId, admin.shopId), eq(barbers.isActive, true)))
    .orderBy(asc(barbers.sortOrder));
  const date = query.date || "";
  const barberId = query.barberId || detail.booking.barberId;
  const open = ["pending", "confirmed"].includes(detail.booking.status);
  const slots =
    open && date
      ? await availableStarts({
          shopId: admin.shopId,
          barberId,
          serviceIds: detail.lines.map((line) => line.serviceId),
          date,
          durationMin: detail.booking.totalDurationMin,
          ignoreBookingId: detail.booking.id,
        })
      : [];

  return (
    <div>
      <Link className="text-sm text-muted-foreground" href="/bookings">
        Back to bookings
      </Link>
      <div className="mt-2 mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">{formatWhen(detail.booking.startAt, "en", timezone)}</h1>
        <Badge>{detail.booking.status}</Badge>
        <Badge>{detail.booking.source}</Badge>
      </div>
      <Notice code={query.notice} />
      <Card className="mb-4 space-y-2 p-4 text-sm">
        <p>Customer: {detail.customer?.name || detail.booking.walkInName || "—"}</p>
        <p>Phone: {detail.customer?.phone || detail.booking.walkInPhone || "—"}</p>
        <p>Barber: {detail.barber?.name}</p>
        <p>
          Services:{" "}
          {detail.lines
            .map((line) => `${line.nameEn}${line.styleNameEn ? ` (${line.styleNameEn})` : ""}`)
            .join(", ")}
        </p>
        <p>
          {formatMoney(detail.booking.totalPrice, "en")} · {detail.booking.totalDurationMin} min · pay at the shop
        </p>
        {detail.booking.notes ? <p>Notes: {detail.booking.notes}</p> : null}
        {detail.booking.cancelledReason ? <p>Decline reason: {detail.booking.cancelledReason}</p> : null}
      </Card>
      {open ? (
        <div className="mb-6 flex flex-wrap gap-2">
          {detail.booking.status === "pending" ? (
            <form action={confirmBooking}>
              <input type="hidden" name="id" value={detail.booking.id} />
              <Button type="submit">Confirm</Button>
            </form>
          ) : null}
          <form action={completeBooking}>
            <input type="hidden" name="id" value={detail.booking.id} />
            <Button type="submit" variant="secondary">
              Mark done
            </Button>
          </form>
          <form action={noShowBooking}>
            <input type="hidden" name="id" value={detail.booking.id} />
            <Button type="submit" variant="outline">
              No-show
            </Button>
          </form>
        </div>
      ) : null}
      {open ? (
        <Card className="mb-6 p-4">
          <h2 className="mb-1 font-medium">Decline booking</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            The customer receives this reason on Telegram.
          </p>
          <form action={cancelBooking} className="space-y-3">
            <input type="hidden" name="id" value={detail.booking.id} />
            <label className="block">
              <span className={labelClass}>Reason</span>
              <textarea
                className="min-h-24 w-full rounded-2xl border border-border bg-[#161616] px-4 py-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                name="reason"
                required
                maxLength={300}
                rows={3}
                placeholder="We are fully booked at that time."
              />
            </label>
            <Button type="submit" variant="destructive">
              Decline and notify
            </Button>
          </form>
        </Card>
      ) : null}
      {open ? (
        <Card className="p-4">
          <h2 className="mb-3 font-medium">Reschedule</h2>
          <form className="grid gap-3 sm:grid-cols-3" action={`/bookings/${detail.booking.id}`}>
            <label>
              <span className={labelClass}>Barber</span>
              <select className={inputClass} name="barberId" defaultValue={barberId}>
                {staff.map((barber) => (
                  <option key={barber.id} value={barber.id}>
                    {barber.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={labelClass}>Date</span>
              <input className={inputClass} type="date" name="date" defaultValue={date} required />
            </label>
            <div className="flex items-end">
              <Button type="submit" variant="outline">
                Show times
              </Button>
            </div>
          </form>
          {date ? (
            slots.length === 0 ? (
              <p className="mt-3 text-sm">No free time for that barber on this day.</p>
            ) : (
              <form action={rescheduleFromDashboard} className="mt-4 space-y-3">
                <input type="hidden" name="id" value={detail.booking.id} />
                <input type="hidden" name="barberId" value={barberId} />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {slots.map((slot) => (
                    <label key={slot.toISOString()} className="rounded-lg border border-border px-2 py-2 text-sm">
                      <input className="mr-2" type="radio" name="startAt" value={slot.toISOString()} required />
                      {formatWhen(slot, "en", timezone).split("·").pop()}
                    </label>
                  ))}
                </div>
                <Button type="submit">Move booking</Button>
              </form>
            )
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
