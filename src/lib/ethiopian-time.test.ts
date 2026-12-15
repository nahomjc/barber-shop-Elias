import { describe, expect, it } from "vitest";
import {
  amharicWeekday,
  ethiopianTimeLabel,
  formatTimeForLanguage,
  internationalTimeLabel,
  toEthiopianHour,
  weekdayIndex,
} from "./ethiopian-time";

describe("toEthiopianHour", () => {
  it("maps 1:00 PM to 7:00", () => {
    expect(toEthiopianHour(13, 0)).toEqual({ hour: 7, minute: 0 });
  });

  it("maps 8:00 AM to 2:00", () => {
    expect(toEthiopianHour(8, 0)).toEqual({ hour: 2, minute: 0 });
  });

  it("maps 6:00 AM and 6:00 PM to 12:00", () => {
    expect(toEthiopianHour(6, 0)).toEqual({ hour: 12, minute: 0 });
    expect(toEthiopianHour(18, 0)).toEqual({ hour: 12, minute: 0 });
  });

  it("maps 7:00 PM to 1:00 and keeps minutes", () => {
    expect(toEthiopianHour(19, 15)).toEqual({ hour: 1, minute: 15 });
  });

  it("maps midnight to 6:00", () => {
    expect(toEthiopianHour(0, 30)).toEqual({ hour: 6, minute: 30 });
  });

  it("maps noon to 6:00", () => {
    expect(toEthiopianHour(12, 0)).toEqual({ hour: 6, minute: 0 });
  });
});

describe("formatTimeForLanguage", () => {
  const onePmAddis = new Date("2026-06-15T10:00:00.000Z");

  it("shows both clocks for Amharic", () => {
    expect(ethiopianTimeLabel(onePmAddis)).toBe("7:00 ሰዓት");
    expect(internationalTimeLabel(onePmAddis)).toBe("1:00 PM");
    expect(formatTimeForLanguage(onePmAddis, "am")).toBe("7:00 ሰዓት (1:00 PM)");
  });

  it("shows the international clock for English", () => {
    expect(formatTimeForLanguage(onePmAddis, "en")).toBe("1:00 PM");
  });

  it("formats 8:00 AM Addis as 2:00 Ethiopian", () => {
    const eightAm = new Date("2026-06-15T05:00:00.000Z");
    expect(formatTimeForLanguage(eightAm, "am")).toBe("2:00 ሰዓት (8:00 AM)");
  });
});

describe("weekday names", () => {
  it("uses Amharic day names with Sunday as 0", () => {
    expect(amharicWeekday(0)).toBe("እሁድ");
    expect(amharicWeekday(1)).toBe("ሰኞ");
    expect(amharicWeekday(2)).toBe("ማክሰኞ");
    expect(amharicWeekday(3)).toBe("ረቡዕ");
    expect(amharicWeekday(4)).toBe("ሐሙስ");
    expect(amharicWeekday(5)).toBe("ዓርብ");
    expect(amharicWeekday(6)).toBe("ቅዳሜ");
  });

  it("reads the weekday in Addis Ababa", () => {
    expect(weekdayIndex("2026-06-15")).toBe(1);
    expect(weekdayIndex("2026-06-14")).toBe(0);
  });
});
