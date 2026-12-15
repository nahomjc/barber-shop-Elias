import { InlineKeyboard, Keyboard } from "grammy";
import { DateTime } from "luxon";
import type { Lang } from "@/lib/ethiopian-time";
import { amharicWeekday, formatTimeForLanguage } from "@/lib/ethiopian-time";
import { serviceButtonLabel } from "@/lib/format";
import { t } from "@/lib/i18n";

function clip(text: string): string {
  return [...text].slice(0, 64).join("");
}

export function languageKeyboard() {
  return new InlineKeyboard().text("🇪🇹 አማርኛ", "ln:am").text("🇬🇧 English", "ln:en");
}

export function phoneKeyboard(lang: Lang) {
  return new Keyboard()
    .requestContact(t(lang, "share_phone_button"))
    .row()
    .text(t(lang, "cancel"))
    .resized()
    .oneTime();
}

export function serviceKeyboard(
  rows: { id: string; nameAm: string; nameEn: string; price: number; durationMin: number }[],
  selected: string[],
  lang: Lang,
) {
  const keyboard = new InlineKeyboard();
  for (const row of rows) {
    const name = lang === "am" ? row.nameAm : row.nameEn;
    keyboard
      .text(
        clip(serviceButtonLabel(name, row.price, row.durationMin, lang, selected.includes(row.id))),
        `svc:${row.id}`,
      )
      .row();
  }
  keyboard.text(t(lang, "continue"), "svc:go").row();
  keyboard.text(t(lang, "cancel"), "go:no");
  return keyboard;
}

export function styleKeyboard(
  styles: { id: string; nameAm: string; nameEn: string }[],
  lang: Lang,
) {
  const keyboard = new InlineKeyboard();
  for (const style of styles) {
    keyboard.text(clip(lang === "am" ? style.nameAm : style.nameEn), `st:${style.id}`).row();
  }
  keyboard.text(t(lang, "no_preference"), "st:none").row();
  keyboard.text(t(lang, "cancel"), "go:no");
  return keyboard;
}

export function barberKeyboard(barbers: { id: string; name: string }[], lang: Lang) {
  const keyboard = new InlineKeyboard();
  for (const barber of barbers) {
    keyboard.text(clip(`💈 ${barber.name}`), `br:${barber.id}`).row();
  }
  keyboard.text(t(lang, "any_barber"), "br:any").row();
  keyboard.text(t(lang, "cancel"), "go:no");
  return keyboard;
}

export function dayKeyboard(dates: string[], lang: Lang, timezone: string) {
  const keyboard = new InlineKeyboard();
  dates.forEach((iso, index) => {
    const zoned = DateTime.fromISO(iso, { zone: timezone });
    const label =
      lang === "am"
        ? `📅 ${amharicWeekday(zoned.weekday % 7)} ${zoned.day}`
        : `📅 ${zoned.toFormat("ccc d LLL")}`;
    keyboard.text(label, `dy:${iso}`);
    if (index % 2 === 1) keyboard.row();
  });
  keyboard.row().text(t(lang, "cancel"), "go:no");
  return keyboard;
}

export function timeKeyboard(isos: string[], page: number, lang: Lang, timezone: string) {
  const pageSize = 8;
  const slice = isos.slice(page * pageSize, (page + 1) * pageSize);
  const keyboard = new InlineKeyboard();
  slice.forEach((iso, index) => {
    keyboard.text(formatTimeForLanguage(new Date(iso), lang, timezone), `tm:${page * pageSize + index}`);
    if (index % 2 === 1) keyboard.row();
  });
  if (page > 0) keyboard.text(t(lang, "page_prev"), `pg:${page - 1}`);
  if ((page + 1) * pageSize < isos.length) keyboard.text(t(lang, "page_next"), `pg:${page + 1}`);
  keyboard.row().text(t(lang, "cancel"), "go:no");
  return keyboard;
}

export function declineReasonKeyboard() {
  return new InlineKeyboard().text(t("en", "cancel"), "dc:stop");
}

export function confirmKeyboard(lang: Lang) {
  return new InlineKeyboard().text(t(lang, "confirm"), "go:ok").text(t(lang, "cancel"), "go:no");
}

export function bookingKeyboard(bookingId: string, lang: Lang) {
  return new InlineKeyboard()
    .text(t(lang, "cancel_booking"), `mb:c:${bookingId}`)
    .text(t(lang, "reschedule"), `mb:r:${bookingId}`);
}
