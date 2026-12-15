import { describe, expect, it } from "vitest";
import { atLocalMinutes } from "./ethiopian-time";
import {
  applicableClosures,
  barbersWhoCanDoAll,
  getAvailableStartTimes,
  pickFirstFreeBarber,
  rangesOverlap,
  resolveBreaks,
  resolveWorkingHours,
  type SlotInput,
} from "./slots";

const TZ = "Africa/Addis_Ababa";
const DATE = "2026-06-15";

function local(time: string, date = DATE): Date {
  const [hour, minute] = time.split(":").map(Number);
  return atLocalMinutes(date, hour * 60 + minute, TZ);
}

function base(overrides: Partial<SlotInput> = {}): SlotInput {
  return {
    timezone: TZ,
    date: DATE,
    openTime: "08:00",
    closeTime: "20:00",
    isClosed: false,
    breaks: [],
    bookings: [],
    closedPeriods: [],
    durationMin: 30,
    slotIntervalMin: 15,
    now: new Date("2026-06-15T03:00:00.000Z"),
    minNoticeMin: 30,
    ...overrides,
  };
}

function labels(slots: Date[]): string[] {
  return slots.map((slot) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(slot),
  );
}

describe("rangesOverlap", () => {
  it("treats back-to-back ranges as free", () => {
    expect(rangesOverlap(local("10:00"), local("10:30"), local("10:30"), local("11:00"))).toBe(false);
  });

  it("detects a partial overlap", () => {
    expect(rangesOverlap(local("10:00"), local("10:30"), local("10:15"), local("10:45"))).toBe(true);
  });
});

describe("getAvailableStartTimes", () => {
  it("fits the full service duration inside working hours", () => {
    const slots = getAvailableStartTimes(base({ durationMin: 45 }));
    const times = labels(slots);
    expect(times[0]).toBe("08:00");
    expect(times.at(-1)).toBe("19:15");
    expect(times).not.toContain("19:30");
  });

  it("uses the summed duration of multiple services", () => {
    const haircut = 30;
    const beard = 20;
    const slots = getAvailableStartTimes(base({ durationMin: haircut + beard }));
    expect(labels(slots).at(-1)).toBe("19:00");
    const start = slots[0];
    expect(start.getTime() + 50 * 60_000).toBe(local("08:50").getTime());
  });

  it("keeps the next slot free when a booking ends on that minute", () => {
    const slots = getAvailableStartTimes(
      base({
        bookings: [{ id: "a", start: local("10:00"), end: local("10:30") }],
      }),
    );
    const times = labels(slots);
    expect(times).not.toContain("10:00");
    expect(times).not.toContain("10:15");
    expect(times).toContain("10:30");
  });

  it("removes a slot that crosses a break and keeps the edges", () => {
    const slots = labels(
      getAvailableStartTimes(
        base({
          breaks: [{ startTime: "12:00", endTime: "13:00" }],
        }),
      ),
    );
    expect(slots).toContain("11:30");
    expect(slots).not.toContain("11:45");
    expect(slots).not.toContain("12:00");
    expect(slots).not.toContain("12:45");
    expect(slots).toContain("13:00");
  });

  it("blocks slots that overlap a closed period", () => {
    const slots = labels(
      getAvailableStartTimes(
        base({
          closedPeriods: [{ start: local("14:00"), end: local("16:00") }],
        }),
      ),
    );
    expect(slots).toContain("13:30");
    expect(slots).not.toContain("13:45");
    expect(slots).not.toContain("14:00");
    expect(slots).not.toContain("15:45");
    expect(slots).toContain("16:00");
  });

  it("returns nothing on a closed weekday", () => {
    expect(getAvailableStartTimes(base({ isClosed: true }))).toEqual([]);
  });

  it("drops past slots and slots inside the minimum notice", () => {
    const slots = labels(
      getAvailableStartTimes(
        base({
          now: new Date("2026-06-15T06:00:00.000Z"),
          minNoticeMin: 30,
        }),
      ),
    );
    expect(slots).not.toContain("09:00");
    expect(slots).not.toContain("09:15");
    expect(slots[0]).toBe("09:30");
  });

  it("offers a slot that starts exactly at the notice boundary", () => {
    const slots = labels(
      getAvailableStartTimes(
        base({
          now: local("09:00"),
          minNoticeMin: 30,
        }),
      ),
    );
    expect(slots[0]).toBe("09:30");
  });

  it("ignores the booking being rescheduled", () => {
    const slots = labels(
      getAvailableStartTimes(
        base({
          bookings: [
            { id: "move-me", start: local("10:00"), end: local("10:30") },
            { id: "keep", start: local("11:00"), end: local("11:30") },
          ],
          ignoreBookingId: "move-me",
        }),
      ),
    );
    expect(slots).toContain("10:00");
    expect(slots).not.toContain("11:00");
    expect(slots).not.toContain("11:15");
    expect(slots).toContain("11:30");
  });

  it("does not offer a slot when the duration cannot finish before close", () => {
    const slots = getAvailableStartTimes(
      base({ openTime: "19:00", closeTime: "20:00", durationMin: 90 }),
    );
    expect(slots).toEqual([]);
  });
});

describe("barber filtering", () => {
  const barbers = [
    { id: "a", isActive: true, serviceIds: ["cut", "beard"] },
    { id: "b", isActive: true, serviceIds: ["cut"] },
    { id: "c", isActive: false, serviceIds: ["cut", "beard"] },
  ];

  it("keeps only active barbers who offer every selected service", () => {
    expect(barbersWhoCanDoAll(barbers, ["cut", "beard"]).map((barber) => barber.id)).toEqual(["a"]);
  });

  it("assigns the first free barber", () => {
    const start = local("10:00");
    const end = local("10:30");
    const picked = pickFirstFreeBarber(
      [
        { id: "a", busy: [{ start, end }] },
        { id: "b", busy: [] },
      ],
      start,
      end,
    );
    expect(picked).toBe("b");
  });

  it("lets a reschedule ignore its own booking when picking a barber", () => {
    const start = local("10:00");
    const end = local("10:30");
    const picked = pickFirstFreeBarber(
      [{ id: "a", busy: [{ id: "self", start, end }] }],
      start,
      end,
      "self",
    );
    expect(picked).toBe("a");
  });
});

describe("hours and closures", () => {
  it("uses shop hours until a barber has custom hours", () => {
    const shop = [{ weekday: 1, openTime: "08:00", closeTime: "20:00", isClosed: false }];
    const custom = [{ weekday: 1, openTime: "10:00", closeTime: "18:00", isClosed: false }];
    expect(resolveWorkingHours(shop, [], 1)?.openTime).toBe("08:00");
    expect(resolveWorkingHours(shop, custom, 1)?.openTime).toBe("10:00");
    expect(resolveWorkingHours(shop, custom, 2)).toBeNull();
  });

  it("uses breaks from the same scope as the hours", () => {
    const shopBreaks = [{ weekday: 1, startTime: "12:00", endTime: "13:00" }];
    const barberBreaks = [{ weekday: 1, startTime: "15:00", endTime: "15:30" }];
    expect(resolveBreaks(shopBreaks, barberBreaks, false, 1)).toEqual(shopBreaks);
    expect(resolveBreaks(shopBreaks, barberBreaks, true, 1)).toEqual(barberBreaks);
  });

  it("applies shop-wide closures and that barber's closures", () => {
    const closures = [
      { barberId: null, start: local("08:00"), end: local("12:00") },
      { barberId: "a", start: local("14:00"), end: local("15:00") },
      { barberId: "b", start: local("16:00"), end: local("17:00") },
    ];
    expect(applicableClosures(closures, "a").map((item) => item.barberId)).toEqual([null, "a"]);
  });
});
