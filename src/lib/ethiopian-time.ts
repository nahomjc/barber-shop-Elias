import { DateTime } from "luxon";

export const SHOP_TIMEZONE = "Africa/Addis_Ababa";

export type Lang = "am" | "en";

const AM_WEEKDAYS = ["እሁድ", "ሰኞ", "ማክሰኞ", "ረቡዕ", "ሐሙስ", "ዓርብ", "ቅዳሜ"] as const;
const AM_MONTHS = [
  "ጃንዩወሪ",
  "ፌብሩወሪ",
  "ማርች",
  "ኤፕሪል",
  "ሜይ",
  "ጁን",
  "ጁላይ",
  "ኦገስት",
  "ሴፕቴምበር",
  "ኦክቶበር",
  "ኖቬምበር",
  "ዲሴምበር",
] as const;

/**
 * Ethiopian civil clock is a 12-hour cycle that starts at 06:00 international.
 * 1:00 PM international is 7:00 Ethiopian. Minutes are unchanged.
 * Hour 12 is used instead of 0 (dawn and dusk).
 */
export function toEthiopianHour(hour24: number, minute: number): { hour: number; minute: number } {
  if (!Number.isInteger(hour24) || hour24 < 0 || hour24 > 23) {
    throw new Error(`hour24 must be 0..23, received ${hour24}`);
  }
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new Error(`minute must be 0..59, received ${minute}`);
  }
  const raw = (hour24 - 6 + 24) % 12;
  return { hour: raw === 0 ? 12 : raw, minute };
}

export function formatClock(hour: number, minute: number): string {
  return `${hour}:${String(minute).padStart(2, "0")}`;
}

export function zonedDateTime(date: Date, timezone = SHOP_TIMEZONE): DateTime {
  return DateTime.fromJSDate(date, { zone: "utc" }).setZone(timezone);
}

export function internationalTimeLabel(date: Date, timezone = SHOP_TIMEZONE): string {
  return zonedDateTime(date, timezone).toFormat("h:mm a");
}

export function ethiopianTimeLabel(date: Date, timezone = SHOP_TIMEZONE): string {
  const zoned = zonedDateTime(date, timezone);
  const eth = toEthiopianHour(zoned.hour, zoned.minute);
  return `${formatClock(eth.hour, eth.minute)} ሰዓት`;
}

/** Amharic users see both clocks. English users see the international clock. */
export function formatTimeForLanguage(date: Date, lang: Lang, timezone = SHOP_TIMEZONE): string {
  const international = internationalTimeLabel(date, timezone);
  if (lang === "en") return international;
  return `${ethiopianTimeLabel(date, timezone)} (${international})`;
}

export function weekdayIndex(date: string, timezone = SHOP_TIMEZONE): number {
  const zoned = DateTime.fromISO(date, { zone: timezone });
  if (!zoned.isValid) throw new Error(`Invalid date ${date}`);
  return zoned.weekday % 7;
}

export function amharicWeekday(jsWeekday: number): string {
  return AM_WEEKDAYS[jsWeekday] ?? "";
}

export function formatDateForLanguage(date: Date, lang: Lang, timezone = SHOP_TIMEZONE): string {
  const zoned = zonedDateTime(date, timezone);
  if (lang === "en") return zoned.toFormat("ccc, d LLL yyyy");
  const weekday = amharicWeekday(zoned.weekday % 7);
  const month = AM_MONTHS[zoned.month - 1];
  return `${weekday}፣ ${zoned.day} ${month} ${zoned.year}`;
}

export function formatWhen(date: Date, lang: Lang, timezone = SHOP_TIMEZONE): string {
  return `${formatDateForLanguage(date, lang, timezone)} · ${formatTimeForLanguage(date, lang, timezone)}`;
}

export function formatIsoDate(date: Date, timezone = SHOP_TIMEZONE): string {
  return zonedDateTime(date, timezone).toFormat("yyyy-MM-dd");
}

export function dayBounds(isoDate: string, timezone = SHOP_TIMEZONE): { start: Date; end: Date } {
  const start = DateTime.fromISO(isoDate, { zone: timezone }).startOf("day");
  if (!start.isValid) throw new Error(`Invalid date ${isoDate}`);
  return { start: start.toJSDate(), end: start.plus({ days: 1 }).toJSDate() };
}

export function upcomingDateStrings(now: Date, daysAhead: number, timezone = SHOP_TIMEZONE): string[] {
  const start = DateTime.fromJSDate(now, { zone: "utc" }).setZone(timezone).startOf("day");
  const dates: string[] = [];
  for (let i = 0; i < daysAhead; i += 1) {
    dates.push(start.plus({ days: i }).toFormat("yyyy-MM-dd"));
  }
  return dates;
}

export function atLocalMinutes(isoDate: string, minutes: number, timezone = SHOP_TIMEZONE): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  const zoned = DateTime.fromObject(
    {
      year,
      month,
      day,
      hour: Math.floor(minutes / 60),
      minute: minutes % 60,
      second: 0,
      millisecond: 0,
    },
    { zone: timezone },
  );
  if (!zoned.isValid) throw new Error(`Invalid local time ${isoDate} + ${minutes}`);
  return zoned.toJSDate();
}

export function localMinutes(time: string): number {
  const [hour, minute] = time.split(":");
  return Number(hour) * 60 + Number(minute);
}
