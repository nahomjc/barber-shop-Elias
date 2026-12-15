import { atLocalMinutes, localMinutes } from "./ethiopian-time";

export type BusyRange = { id?: string; start: Date; end: Date };

export type HoursRow = {
  weekday: number;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
};

export type BreakRow = { weekday: number; startTime: string; endTime: string };

export type ClosureRow = { barberId: string | null; start: Date; end: Date };

/**
 * Overlap is strict at the endpoints so a booking that ends at 10:30
 * does not block a booking that starts at 10:30.
 */
export function rangesOverlap(startA: Date, endA: Date, startB: Date, endB: Date): boolean {
  return startA < endB && endA > startB;
}

export function barbersWhoCanDoAll<T extends { id: string; isActive: boolean; serviceIds: string[] }>(
  barbers: T[],
  requiredServiceIds: string[],
): T[] {
  return barbers.filter(
    (barber) =>
      barber.isActive && requiredServiceIds.every((serviceId) => barber.serviceIds.includes(serviceId)),
  );
}

export function resolveWorkingHours(
  shopHours: HoursRow[],
  barberHours: HoursRow[],
  weekday: number,
): HoursRow | null {
  const rows = barberHours.length > 0 ? barberHours : shopHours;
  return rows.find((row) => row.weekday === weekday) ?? null;
}

export function resolveBreaks<T extends BreakRow>(
  shopBreaks: T[],
  barberBreaks: T[],
  barberHasCustomHours: boolean,
  weekday: number,
): T[] {
  const rows = barberHasCustomHours ? barberBreaks : shopBreaks;
  return rows.filter((row) => row.weekday === weekday);
}

export function applicableClosures(closures: ClosureRow[], barberId: string): ClosureRow[] {
  return closures.filter((closure) => closure.barberId === null || closure.barberId === barberId);
}

export function pickFirstFreeBarber(
  candidates: { id: string; busy: BusyRange[] }[],
  start: Date,
  end: Date,
  ignoreBookingId?: string,
): string | null {
  for (const candidate of candidates) {
    const blocked = candidate.busy.some((busy) => {
      if (ignoreBookingId && busy.id === ignoreBookingId) return false;
      return rangesOverlap(start, end, busy.start, busy.end);
    });
    if (!blocked) return candidate.id;
  }
  return null;
}

export interface SlotInput {
  timezone: string;
  date: string;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
  breaks: { startTime: string; endTime: string }[];
  bookings: BusyRange[];
  closedPeriods: { start: Date; end: Date }[];
  durationMin: number;
  slotIntervalMin: number;
  now: Date;
  minNoticeMin: number;
  ignoreBookingId?: string;
}

export function getAvailableStartTimes(input: SlotInput): Date[] {
  if (input.isClosed || input.durationMin <= 0 || input.slotIntervalMin <= 0) return [];

  const openMin = localMinutes(input.openTime);
  const closeMin = localMinutes(input.closeTime);
  if (!Number.isFinite(openMin) || !Number.isFinite(closeMin) || closeMin <= openMin) return [];

  const earliest = input.now.getTime() + input.minNoticeMin * 60_000;
  const starts: Date[] = [];

  for (let cursor = openMin; cursor + input.durationMin <= closeMin; cursor += input.slotIntervalMin) {
    const start = atLocalMinutes(input.date, cursor, input.timezone);
    const end = atLocalMinutes(input.date, cursor + input.durationMin, input.timezone);
    if (start.getTime() < earliest) continue;

    const hitsBreak = input.breaks.some((item) =>
      rangesOverlap(
        start,
        end,
        atLocalMinutes(input.date, localMinutes(item.startTime), input.timezone),
        atLocalMinutes(input.date, localMinutes(item.endTime), input.timezone),
      ),
    );
    if (hitsBreak) continue;

    const hitsClosure = input.closedPeriods.some((period) =>
      rangesOverlap(start, end, period.start, period.end),
    );
    if (hitsClosure) continue;

    const hitsBooking = input.bookings.some((booking) => {
      if (input.ignoreBookingId && booking.id === input.ignoreBookingId) return false;
      return rangesOverlap(start, end, booking.start, booking.end);
    });
    if (hitsBooking) continue;

    starts.push(start);
  }

  return starts;
}
