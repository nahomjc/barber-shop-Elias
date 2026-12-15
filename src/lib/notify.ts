import { Bot, GrammyError, InlineKeyboard } from "grammy";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { admins, customers } from "@/db/schema";
import type { Lang } from "./ethiopian-time";
import { formatWhen } from "./ethiopian-time";
import { formatDuration, formatMoney } from "./format";
import { t } from "./i18n";
import { bookingDetail } from "./scheduling";

let bot: Bot | null = null;

export function telegramBot(): Bot | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  if (!bot) bot = new Bot(token);
  return bot;
}

export async function sendCustomerText(telegramId: number, text: string, customerId?: string) {
  const api = telegramBot();
  if (!api) return { ok: false as const, blocked: false, error: "Telegram is not configured" };
  try {
    await api.api.sendMessage(telegramId, text);
    return { ok: true as const, blocked: false };
  } catch (error) {
    const blocked = error instanceof GrammyError && error.error_code === 403;
    if (blocked && customerId) {
      await db.update(customers).set({ isBlocked: true }).where(eq(customers.id, customerId));
    }
    const message = error instanceof Error ? error.message : "send failed";
    return { ok: false as const, blocked, error: message };
  }
}

export async function sendCustomerPhoto(telegramId: number, photo: string, caption: string, customerId?: string) {
  const api = telegramBot();
  if (!api) return { ok: false as const, blocked: false, error: "Telegram is not configured" };
  try {
    await api.api.sendPhoto(telegramId, photo, { caption });
    return { ok: true as const, blocked: false };
  } catch (error) {
    const blocked = error instanceof GrammyError && error.error_code === 403;
    if (blocked && customerId) {
      await db.update(customers).set({ isBlocked: true }).where(eq(customers.id, customerId));
    }
    const message = error instanceof Error ? error.message : "send failed";
    return { ok: false as const, blocked, error: message };
  }
}

function personName(detail: NonNullable<Awaited<ReturnType<typeof bookingDetail>>>): string {
  return detail.customer?.name || detail.booking.walkInName || "Customer";
}

function personPhone(detail: NonNullable<Awaited<ReturnType<typeof bookingDetail>>>): string {
  return detail.customer?.phone || detail.booking.walkInPhone || "—";
}

function serviceLine(detail: NonNullable<Awaited<ReturnType<typeof bookingDetail>>>, lang: Lang): string {
  return detail.lines
    .map((line) => (lang === "am" ? line.nameAm : line.nameEn))
    .join(", ");
}

function styleLine(detail: NonNullable<Awaited<ReturnType<typeof bookingDetail>>>, lang: Lang): string {
  const names = detail.lines
    .map((line) => (lang === "am" ? line.styleNameAm : line.styleNameEn))
    .filter((name): name is string => Boolean(name));
  return names.length ? names.join(", ") : t(lang, "none");
}

export async function notifyCustomerBooking(
  bookingId: string,
  kind: "confirmed" | "cancelled" | "rescheduled" | "reminder" | "closed",
  closedReason?: { am?: string | null; en?: string | null },
) {
  const detail = await bookingDetail(bookingId);
  if (!detail?.customer || !detail.shop) return false;
  const lang: Lang = detail.customer.language === "en" ? "en" : "am";
  const when = formatWhen(detail.booking.startAt, lang, detail.shop.timezone);
  const servicesText = serviceLine(detail, lang);
  const barber = detail.barber?.name ?? t(lang, "none");
  const text =
    kind === "confirmed"
      ? t(lang, "confirmed_customer", { when, services: servicesText, barber })
      : kind === "cancelled"
        ? t(lang, "cancelled_by_shop", {
            when,
            reason: detail.booking.cancelledReason?.trim() || t(lang, "none"),
          })
        : kind === "rescheduled"
          ? t(lang, "rescheduled_ok", { when, barber })
          : kind === "reminder"
            ? t(lang, "reminder", { when, services: servicesText, barber })
            : t(lang, "closed_notice", {
                when,
                reason: (lang === "en" ? closedReason?.en : closedReason?.am) || t(lang, "none"),
              });
  const result = await sendCustomerText(detail.customer.telegramId, text, detail.customer.id);
  return result.ok || result.blocked;
}

export async function notifyAdmins(bookingId: string, kind: "new" | "cancelled" | "rescheduled") {
  const api = telegramBot();
  const detail = await bookingDetail(bookingId);
  if (!api || !detail?.shop) return;
  const lang: Lang = "en";
  const when = formatWhen(detail.booking.startAt, lang, detail.shop.timezone);
  const vars = {
    source: detail.booking.source,
    name: personName(detail),
    phone: personPhone(detail),
    services: serviceLine(detail, lang),
    style: styleLine(detail, lang),
    barber: detail.barber?.name ?? "—",
    when,
    reason: detail.booking.cancelledReason?.trim() || "—",
    price: formatMoney(detail.booking.totalPrice, lang),
    duration: formatDuration(detail.booking.totalDurationMin, lang),
  };
  const text =
    kind === "new"
      ? t("en", "admin_new", vars)
      : kind === "cancelled"
        ? t("en", "admin_cancelled", vars)
        : t("en", "admin_rescheduled", vars);
  const keyboard = new InlineKeyboard()
    .text(t("en", "admin_confirm"), `ad:ok:${detail.booking.id}`)
    .text(t("en", "admin_cancel"), `ad:no:${detail.booking.id}`)
    .row()
    .text(t("en", "admin_call"), `ad:ph:${detail.booking.id}`);
  const photo = detail.lines.find((line) => line.telegramFileId || line.imageUrl);
  const recipients = await db
    .select()
    .from(admins)
    .where(eq(admins.shopId, detail.shop.id));
  for (const admin of recipients) {
    if (!admin.isActive || !admin.telegramChatId) continue;
    try {
      if (photo && kind !== "cancelled") {
        await api.api.sendPhoto(admin.telegramChatId, photo.telegramFileId || photo.imageUrl || "", {
          caption: text,
          reply_markup: keyboard,
        });
      } else {
        await api.api.sendMessage(admin.telegramChatId, text, { reply_markup: keyboard });
      }
    } catch (error) {
      console.error("Admin Telegram notification failed", error);
    }
  }
}
