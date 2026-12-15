import { and, asc, eq, gte, inArray } from "drizzle-orm";
import type { Bot } from "grammy";
import { db } from "@/db";
import { admins, barbers, bookings, customers, serviceStyles, services } from "@/db/schema";
import type { BotContext } from "./types";
import {
  barberKeyboard,
  bookingKeyboard,
  confirmKeyboard,
  declineReasonKeyboard,
  dayKeyboard,
  languageKeyboard,
  phoneKeyboard,
  serviceKeyboard,
  styleKeyboard,
  timeKeyboard,
} from "./keyboards";
import { resetSession, type SessionData } from "./session";
import type { Lang } from "@/lib/ethiopian-time";
import { formatWhen } from "@/lib/ethiopian-time";
import { formatDuration, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { notifyAdmins, notifyCustomerBooking } from "@/lib/notify";
import {
  availableStarts,
  bookableDates,
  bookingDetail,
  createBooking,
  eligibleBarbers,
  getShop,
  getShopSettings,
  rescheduleBooking,
  setBookingStatus,
} from "@/lib/scheduling";

function langOf(value: string | null | undefined): Lang {
  return value === "en" ? "en" : "am";
}

async function ack(ctx: BotContext, alert?: string) {
  if (!ctx.callbackQuery) return;
  await ctx.answerCallbackQuery(alert ? { text: alert, show_alert: true } : {}).catch(() => undefined);
}

async function shopOrWarn(ctx: BotContext, lang: Lang) {
  const shop = await getShop();
  if (!shop) {
    await ctx.reply(t(lang, "no_shop"));
    return null;
  }
  return shop;
}

async function linkAdminCode(ctx: BotContext, code: string) {
  if (!ctx.chat) return false;
  const [admin] = await db.select().from(admins).where(eq(admins.telegramLinkCode, code)).limit(1);
  if (!admin || !admin.isActive) return false;
  await db.update(admins).set({ telegramChatId: ctx.chat.id }).where(eq(admins.id, admin.id));
  await ctx.reply(t("en", "admin_linked"));
  return true;
}

async function findCustomer(telegramId: number) {
  const [customer] = await db.select().from(customers).where(eq(customers.telegramId, telegramId)).limit(1);
  return customer ?? null;
}

async function activeServices(shopId: string) {
  return db
    .select()
    .from(services)
    .where(and(eq(services.shopId, shopId), eq(services.isActive, true)))
    .orderBy(asc(services.sortOrder), asc(services.nameEn));
}

async function showServices(ctx: BotContext, lang: Lang, edit = false) {
  const shop = await shopOrWarn(ctx, lang);
  if (!shop) return;
  const rows = await activeServices(shop.id);
  ctx.session.step = "services";
  const text = t(lang, "choose_services");
  const markup = serviceKeyboard(rows, ctx.session.selectedServiceIds, lang);
  if (edit) {
    await ctx.editMessageText(text, { reply_markup: markup }).catch(async () => {
      await ctx.reply(text, { reply_markup: markup });
    });
    return;
  }
  await ctx.reply(text, { reply_markup: markup });
}

async function askPhone(ctx: BotContext, lang: Lang) {
  ctx.session.step = "phone";
  await ctx.reply(t(lang, "share_phone"), { reply_markup: phoneKeyboard(lang) });
}

async function showStyle(ctx: BotContext, lang: Lang, serviceId: string) {
  const [service] = await db.select().from(services).where(eq(services.id, serviceId)).limit(1);
  if (!service) return;
  const styles = await db
    .select()
    .from(serviceStyles)
    .where(and(eq(serviceStyles.serviceId, serviceId), eq(serviceStyles.isActive, true)))
    .orderBy(asc(serviceStyles.sortOrder));
  ctx.session.step = "style";
  if (styles.length > 0) {
    try {
      const messages = await ctx.replyWithMediaGroup(
        styles.slice(0, 10).map((style) => ({
          type: "photo" as const,
          media: style.telegramFileId || style.imageUrl,
          caption: lang === "am" ? style.nameAm : style.nameEn,
        })),
      );
      for (let index = 0; index < messages.length; index += 1) {
        const message = messages[index];
        const photos = message && "photo" in message ? message.photo : undefined;
        const fileId = photos?.[photos.length - 1]?.file_id;
        const style = styles[index];
        if (fileId && style && style.telegramFileId !== fileId) {
          await db.update(serviceStyles).set({ telegramFileId: fileId }).where(eq(serviceStyles.id, style.id));
        }
      }
    } catch (error) {
      console.error("Style album failed", error);
    }
  }
  const name = lang === "am" ? service.nameAm : service.nameEn;
  await ctx.reply(t(lang, "choose_style", { service: name }), {
    reply_markup: styleKeyboard(styles, lang),
  });
}

async function afterStyles(ctx: BotContext, lang: Lang) {
  const shop = await shopOrWarn(ctx, lang);
  if (!shop) return;
  if (ctx.session.rescheduleBookingId) {
    await showDays(ctx, lang);
    return;
  }
  const choices = await eligibleBarbers(shop.id, ctx.session.selectedServiceIds);
  if (choices.length === 0) {
    await ctx.reply(t(lang, "no_barber"));
    return;
  }
  if (choices.length === 1) {
    ctx.session.barberId = choices[0].id;
    await showDays(ctx, lang);
    return;
  }
  ctx.session.step = "barber";
  await ctx.reply(t(lang, "choose_barber"), { reply_markup: barberKeyboard(choices, lang) });
}

async function quote(shopId: string, serviceIds: string[]) {
  if (serviceIds.length === 0) return { price: 0, duration: 0 };
  const rows = await db
    .select()
    .from(services)
    .where(and(eq(services.shopId, shopId), inArray(services.id, serviceIds)));
  return {
    price: rows.reduce((sum, row) => sum + row.price, 0),
    duration: rows.reduce((sum, row) => sum + row.durationMin, 0),
  };
}

async function showDays(ctx: BotContext, lang: Lang) {
  const shop = await shopOrWarn(ctx, lang);
  if (!shop || !ctx.session.barberId) return;
  const detail = ctx.session.rescheduleBookingId ? await bookingDetail(ctx.session.rescheduleBookingId) : null;
  const dates = await bookableDates({
    shopId: shop.id,
    barberId: ctx.session.barberId,
    serviceIds: ctx.session.selectedServiceIds,
    durationMin: detail?.booking.totalDurationMin,
    ignoreBookingId: ctx.session.rescheduleBookingId,
  });
  if (dates.length === 0) {
    await ctx.reply(t(lang, "no_days"));
    return;
  }
  ctx.session.step = "day";
  const totals = detail
    ? { price: detail.booking.totalPrice, duration: detail.booking.totalDurationMin }
    : await quote(shop.id, ctx.session.selectedServiceIds);
  const intro = ctx.session.rescheduleBookingId ? t(lang, "reschedule_pick_day") : t(lang, "choose_day");
  await ctx.reply(
    `${t(lang, "totals", {
      price: formatMoney(totals.price, lang),
      duration: formatDuration(totals.duration, lang),
    })}\n${intro}`,
    { reply_markup: dayKeyboard(dates, lang, shop.timezone) },
  );
}

async function showTimes(ctx: BotContext, lang: Lang, page = 0, prefix?: string) {
  const shop = await shopOrWarn(ctx, lang);
  if (!shop || !ctx.session.barberId || !ctx.session.date) return;
  const detail = ctx.session.rescheduleBookingId ? await bookingDetail(ctx.session.rescheduleBookingId) : null;
  const slots = await availableStarts({
    shopId: shop.id,
    barberId: ctx.session.barberId,
    serviceIds: ctx.session.selectedServiceIds,
    date: ctx.session.date,
    durationMin: detail?.booking.totalDurationMin,
    ignoreBookingId: ctx.session.rescheduleBookingId,
  });
  ctx.session.slotIsos = slots.map((slot) => slot.toISOString());
  ctx.session.timePage = page;
  if (slots.length === 0) {
    await ctx.reply(prefix ? `${prefix}\n\n${t(lang, "no_slots")}` : t(lang, "no_slots"));
    await showDays(ctx, lang);
    return;
  }
  ctx.session.step = "time";
  const text = prefix ? `${prefix}\n\n${t(lang, "choose_time")}` : t(lang, "choose_time");
  await ctx.reply(text, { reply_markup: timeKeyboard(ctx.session.slotIsos, page, lang, shop.timezone) });
}

async function showSummary(ctx: BotContext, lang: Lang) {
  const shop = await shopOrWarn(ctx, lang);
  if (!shop || !ctx.session.slotIso || !ctx.session.barberId) return;
  const rows = await activeServices(shop.id);
  const chosen = rows.filter((row) => ctx.session.selectedServiceIds.includes(row.id));
  const serviceNames = chosen.map((row) => (lang === "am" ? row.nameAm : row.nameEn)).join(", ");
  const styleIds = Object.values(ctx.session.styleChoices).filter((id): id is string => Boolean(id));
  const styleRows =
    styleIds.length === 0
      ? []
      : await db.select().from(serviceStyles).where(inArray(serviceStyles.id, styleIds));
  const styleNames =
    styleRows.map((row) => (lang === "am" ? row.nameAm : row.nameEn)).join(", ") || t(lang, "none");
  const barberName =
    ctx.session.barberId === "any"
      ? t(lang, "any_barber")
      : ((await db.select().from(barbers).where(eq(barbers.id, ctx.session.barberId)).limit(1))[0]?.name ??
        t(lang, "any_barber"));
  const when = formatWhen(new Date(ctx.session.slotIso), lang, shop.timezone);
  const detail = ctx.session.rescheduleBookingId ? await bookingDetail(ctx.session.rescheduleBookingId) : null;
  const totals = detail
    ? { price: detail.booking.totalPrice, duration: detail.booking.totalDurationMin }
    : await quote(shop.id, ctx.session.selectedServiceIds);
  ctx.session.step = "confirm";
  const text = [
    t(lang, "summary_intro"),
    `${t(lang, "services")}: ${serviceNames}`,
    `${t(lang, "style")}: ${styleNames}`,
    `${t(lang, "barber")}: ${barberName}`,
    `${t(lang, "date")}: ${when}`,
    `${t(lang, "price")}: ${formatMoney(totals.price, lang)}`,
    `${t(lang, "duration")}: ${formatDuration(totals.duration, lang)}`,
  ].join("\n");
  await ctx.reply(text, { reply_markup: confirmKeyboard(lang) });
}

async function customerMayChange(shopId: string, startAt: Date) {
  const shopSettings = await getShopSettings(shopId);
  if (!shopSettings?.allowCustomerCancel) return "forbidden" as const;
  if (Date.now() > startAt.getTime() - shopSettings.cancelBeforeMin * 60_000) return "late" as const;
  return "ok" as const;
}

function rememberServices(session: SessionData, serviceIds: string[], barberId: string, bookingId: string) {
  session.selectedServiceIds = serviceIds;
  session.barberId = barberId;
  session.rescheduleBookingId = bookingId;
  session.styleQueue = [];
  session.styleChoices = {};
}

export function registerHandlers(bot: Bot<BotContext>) {
  bot.command("start", async (ctx) => {
    const payload = ctx.match?.toString().trim() ?? "";
    if (payload && (await linkAdminCode(ctx, payload))) return;
    if (!ctx.from) return;
    resetSession(ctx.session);
    const customer = await findCustomer(ctx.from.id);
    if (customer?.isBlocked) {
      await db.update(customers).set({ isBlocked: false }).where(eq(customers.id, customer.id));
    }
    if (!customer) {
      ctx.session.step = "language";
      await ctx.reply(t("am", "start_welcome"), { reply_markup: languageKeyboard() });
      return;
    }
    const lang = langOf(customer.language);
    if (!customer.phone) {
      await askPhone(ctx, lang);
      return;
    }
    await showServices(ctx, lang);
  });

  bot.command("help", async (ctx) => {
    const customer = ctx.from ? await findCustomer(ctx.from.id) : null;
    await ctx.reply(t(langOf(customer?.language), "help"));
  });

  bot.command("language", async (ctx) => {
    ctx.session.step = "language";
    await ctx.reply(t("am", "choose_language"), { reply_markup: languageKeyboard() });
  });

  bot.command("admin", async (ctx) => {
    const code = ctx.match?.toString().trim() ?? "";
    if (!code || !(await linkAdminCode(ctx, code))) {
      await ctx.reply(t("en", "admin_bad_code"));
    }
  });

  bot.command("cancel", async (ctx) => {
    const customer = ctx.from ? await findCustomer(ctx.from.id) : null;
    resetSession(ctx.session);
    await ctx.reply(t(langOf(customer?.language), "flow_cancelled"), { reply_markup: { remove_keyboard: true } });
  });

  bot.command("mybookings", async (ctx) => {
    if (!ctx.from) return;
    const customer = await findCustomer(ctx.from.id);
    const lang = langOf(customer?.language);
    if (!customer) {
      await ctx.reply(t(lang, "my_bookings_empty"));
      return;
    }
    const shop = await getShop();
    if (!shop) return;
    const upcoming = await db
      .select()
      .from(bookings)
      .where(
        and(
          eq(bookings.customerId, customer.id),
          inArray(bookings.status, ["pending", "confirmed"]),
          gte(bookings.startAt, new Date()),
        ),
      )
      .orderBy(asc(bookings.startAt))
      .limit(8);
    if (upcoming.length === 0) {
      await ctx.reply(t(lang, "my_bookings_empty"));
      return;
    }
    await ctx.reply(t(lang, "my_bookings_title"));
    for (const booking of upcoming) {
      const detail = await bookingDetail(booking.id);
      if (!detail) continue;
      const names = detail.lines.map((line) => (lang === "am" ? line.nameAm : line.nameEn)).join(", ");
      await ctx.reply(
        `${formatWhen(booking.startAt, lang, shop.timezone)}\n${names}\n${detail.barber?.name ?? ""}`,
        { reply_markup: bookingKeyboard(booking.id, lang) },
      );
    }
  });

  bot.on("message:contact", async (ctx) => {
    if (!ctx.from) return;
    const shop = await getShop();
    if (!shop) {
      await ctx.reply(t("am", "no_shop"));
      return;
    }
    const contact = ctx.message.contact;
    if (contact.user_id && contact.user_id !== ctx.from.id) {
      await ctx.reply(t("am", "share_phone"));
      return;
    }
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ") || ctx.from.first_name;
    let customer = await findCustomer(ctx.from.id);
    if (!customer) {
      const [created] = await db
        .insert(customers)
        .values({
          shopId: shop.id,
          telegramId: ctx.from.id,
          telegramUsername: ctx.from.username,
          name,
          phone: contact.phone_number,
          language: "am",
        })
        .returning();
      customer = created;
    } else {
      await db
        .update(customers)
        .set({ phone: contact.phone_number, name: name || customer.name, telegramUsername: ctx.from.username, isBlocked: false })
        .where(eq(customers.id, customer.id));
    }
    const lang = langOf(customer.language);
    await ctx.reply(t(lang, "phone_saved"), { reply_markup: { remove_keyboard: true } });
    await showServices(ctx, lang);
  });

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    if (!ctx.from) return;
    const shop = await getShop();
    const customer = await findCustomer(ctx.from.id);
    const lang = langOf(customer?.language);

    if (data === "dc:stop") {
      ctx.session.declineBookingId = undefined;
      await ack(ctx);
      await ctx.reply(t("en", "flow_cancelled"));
      return;
    }

    if (data.startsWith("ad:")) {
      await handleAdminCallback(ctx, data);
      return;
    }

    if (data === "ln:am" || data === "ln:en") {
      const chosen: Lang = data === "ln:en" ? "en" : "am";
      await ack(ctx);
      if (!shop) {
        await ctx.reply(t(chosen, "no_shop"));
        return;
      }
      if (!customer) {
        await db.insert(customers).values({
          shopId: shop.id,
          telegramId: ctx.from.id,
          telegramUsername: ctx.from.username,
          name: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(" "),
          language: chosen,
        });
        await ctx.reply(t(chosen, "language_updated"));
        await askPhone(ctx, chosen);
        return;
      }
      await db.update(customers).set({ language: chosen }).where(eq(customers.id, customer.id));
      await ctx.reply(t(chosen, "language_updated"));
      if (!customer.phone) {
        await askPhone(ctx, chosen);
        return;
      }
      if (ctx.session.step === "language") await showServices(ctx, chosen);
      return;
    }

    if (data.startsWith("mb:c:") || data.startsWith("mb:r:")) {
      const bookingId = data.slice(5);
      const detail = await bookingDetail(bookingId);
      if (!detail || detail.booking.customerId !== customer?.id) {
        await ack(ctx, t(lang, "unavailable"));
        return;
      }
      const gate = await customerMayChange(detail.booking.shopId, detail.booking.startAt);
      if (gate === "forbidden") {
        await ack(ctx, t(lang, "cancel_not_allowed"));
        return;
      }
      if (gate === "late") {
        await ack(ctx, t(lang, "cancel_too_late"));
        return;
      }
      if (data.startsWith("mb:c:")) {
        const result = await setBookingStatus({
          bookingId,
          toStatus: "cancelled",
          actor: `customer:${customer.id}`,
          reason: "customer",
        });
        await ack(ctx, result.ok ? t(lang, "cancelled_ok") : t(lang, "unavailable"));
        if (result.ok) {
          await ctx.reply(t(lang, "cancelled_ok"));
          await notifyAdmins(bookingId, "cancelled").catch((error) => console.error(error));
        }
        return;
      }
      await ack(ctx);
      rememberServices(
        ctx.session,
        detail.lines.map((line) => line.serviceId),
        detail.booking.barberId,
        detail.booking.id,
      );
      await showDays(ctx, lang);
      return;
    }

    if (!customer || !shop) {
      await ack(ctx);
      ctx.session.step = "language";
      await ctx.reply(t("am", "start_welcome"), { reply_markup: languageKeyboard() });
      return;
    }

    if (data.startsWith("svc:")) {
      const token = data.slice(4);
      if (token === "go") {
        if (ctx.session.selectedServiceIds.length === 0) {
          await ack(ctx, t(lang, "pick_service"));
          return;
        }
        await ack(ctx);
        const rows = await activeServices(shop.id);
        const queue: string[] = [];
        for (const service of rows) {
          if (!ctx.session.selectedServiceIds.includes(service.id) || !service.hasStyles) continue;
          const styles = await db
            .select()
            .from(serviceStyles)
            .where(and(eq(serviceStyles.serviceId, service.id), eq(serviceStyles.isActive, true)))
            .limit(1);
          if (styles.length > 0) queue.push(service.id);
        }
        ctx.session.styleQueue = queue;
        ctx.session.styleChoices = {};
        ctx.session.rescheduleBookingId = undefined;
        if (queue.length === 0) await afterStyles(ctx, lang);
        else await showStyle(ctx, lang, queue[0]);
        return;
      }
      await ack(ctx);
      const selected = new Set(ctx.session.selectedServiceIds);
      if (selected.has(token)) selected.delete(token);
      else selected.add(token);
      ctx.session.selectedServiceIds = [...selected];
      await showServices(ctx, lang, true);
      return;
    }

    if (data.startsWith("st:")) {
      await ack(ctx);
      const current = ctx.session.styleQueue[0];
      if (!current) return;
      const choice = data.slice(3);
      ctx.session.styleChoices[current] = choice === "none" ? null : choice;
      ctx.session.styleQueue = ctx.session.styleQueue.slice(1);
      if (ctx.session.styleQueue.length > 0) await showStyle(ctx, lang, ctx.session.styleQueue[0]);
      else await afterStyles(ctx, lang);
      return;
    }

    if (data.startsWith("br:")) {
      await ack(ctx);
      ctx.session.barberId = data.slice(3);
      await showDays(ctx, lang);
      return;
    }

    if (data.startsWith("dy:")) {
      await ack(ctx);
      ctx.session.date = data.slice(3);
      await showTimes(ctx, lang, 0);
      return;
    }

    if (data.startsWith("pg:")) {
      await ack(ctx);
      await showTimes(ctx, lang, Number(data.slice(3)) || 0);
      return;
    }

    if (data.startsWith("tm:")) {
      await ack(ctx);
      const index = Number(data.slice(3));
      const iso = ctx.session.slotIsos?.[index];
      if (!iso) {
        await ctx.reply(t(lang, "unavailable"));
        return;
      }
      ctx.session.slotIso = iso;
      await showSummary(ctx, lang);
      return;
    }

    if (data === "go:no") {
      await ack(ctx);
      resetSession(ctx.session);
      await ctx.reply(t(lang, "flow_cancelled"));
      return;
    }

    if (data === "go:ok") {
      if (!ctx.session.slotIso || !ctx.session.barberId || ctx.session.selectedServiceIds.length === 0) {
        await ack(ctx, t(lang, "use_buttons"));
        return;
      }
      await ack(ctx);
      if (ctx.session.rescheduleBookingId) {
        const result = await rescheduleBooking({
          bookingId: ctx.session.rescheduleBookingId,
          startAt: new Date(ctx.session.slotIso),
          barberId: ctx.session.barberId,
          actor: `customer:${customer.id}`,
        });
        if (!result.ok) {
          await showTimes(ctx, lang, 0, t(lang, result.reason === "conflict" ? "conflict" : "unavailable"));
          return;
        }
        const bookingId = result.bookingId;
        resetSession(ctx.session);
        const detail = await bookingDetail(bookingId);
        await ctx.reply(
          t(lang, "rescheduled_ok", {
            when: formatWhen(detail?.booking.startAt ?? new Date(), lang, shop.timezone),
            barber: detail?.barber?.name ?? "",
          }),
        );
        await notifyAdmins(bookingId, "rescheduled").catch((error) => console.error(error));
        return;
      }
      const result = await createBooking({
        shopId: shop.id,
        customerId: customer.id,
        barberId: ctx.session.barberId,
        services: ctx.session.selectedServiceIds.map((serviceId) => ({
          serviceId,
          styleId: ctx.session.styleChoices[serviceId] ?? null,
        })),
        startAt: new Date(ctx.session.slotIso),
        source: "telegram",
        actor: `customer:${customer.id}`,
      });
      if (!result.ok) {
        await showTimes(ctx, lang, 0, t(lang, result.reason === "conflict" ? "conflict" : "unavailable"));
        return;
      }
      const detail = await bookingDetail(result.bookingId);
      resetSession(ctx.session);
      await ctx.reply(
        t(lang, "booked", {
          when: formatWhen(detail?.booking.startAt ?? new Date(), lang, shop.timezone),
          services: detail?.lines.map((line) => (lang === "am" ? line.nameAm : line.nameEn)).join(", ") ?? "",
          barber: detail?.barber?.name ?? "",
          price: formatMoney(detail?.booking.totalPrice ?? 0, lang),
          duration: formatDuration(detail?.booking.totalDurationMin ?? 0, lang),
        }),
      );
      await notifyAdmins(result.bookingId, "new").catch((error) => console.error(error));
      return;
    }

    await ack(ctx, t(lang, "use_buttons"));
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    const adminCode = text.match(/(?:^|\s)\/admin(?:@[A-Za-z0-9_]+)?\s+([A-Za-z0-9]+)/i)?.[1];
    if (adminCode) {
      if (!(await linkAdminCode(ctx, adminCode))) await ctx.reply(t("en", "admin_bad_code"));
      return;
    }
    if (text === t("en", "cancel") || text === t("am", "cancel")) {
      const customer = ctx.from ? await findCustomer(ctx.from.id) : null;
      resetSession(ctx.session);
      await ctx.reply(t(langOf(customer?.language), "flow_cancelled"), { reply_markup: { remove_keyboard: true } });
      return;
    }
    if (await completeDecline(ctx, text)) return;
    const customer = ctx.from ? await findCustomer(ctx.from.id) : null;
    await ctx.reply(t(langOf(customer?.language), "use_buttons"));
  });
}

async function handleAdminCallback(ctx: BotContext, data: string) {
  const [, action, bookingId] = data.split(":");
  const detail = bookingId ? await bookingDetail(bookingId) : null;
  if (!detail) {
    await ack(ctx, t("en", "admin_already"));
    return;
  }
  if (action === "ph") {
    const phone = detail.customer?.phone || detail.booking.walkInPhone;
    await ack(ctx);
    await ctx.reply(
      phone
        ? t("en", "admin_phone_msg", { name: detail.customer?.name || detail.booking.walkInName || "Customer", phone })
        : t("en", "admin_missing_phone"),
    );
    return;
  }
  if (action === "ok") {
    const result = await setBookingStatus({ bookingId: detail.booking.id, toStatus: "confirmed", actor: "admin:telegram" });
    await ack(ctx, result.ok ? t("en", "admin_updated") : t("en", "admin_already"));
    if (result.ok) await notifyCustomerBooking(detail.booking.id, "confirmed");
    return;
  }
  if (action === "no") {
    if (!["pending", "confirmed"].includes(detail.booking.status)) {
      await ack(ctx, t("en", "admin_already"));
      return;
    }
    const admin = ctx.chat ? await linkedAdmin(ctx.chat.id) : null;
    if (!admin) {
      await ack(ctx, t("en", "admin_bad_code"));
      return;
    }
    ctx.session.declineBookingId = detail.booking.id;
    await ack(ctx);
    await ctx.reply(t("en", "admin_ask_reason"), { reply_markup: declineReasonKeyboard() });
  }
}

async function linkedAdmin(chatId: number) {
  const [admin] = await db.select().from(admins).where(eq(admins.telegramChatId, chatId)).limit(1);
  return admin?.isActive ? admin : null;
}

async function completeDecline(ctx: BotContext, text: string) {
  const bookingId = ctx.session.declineBookingId;
  if (!bookingId || !ctx.chat) return false;
  const admin = await linkedAdmin(ctx.chat.id);
  if (!admin) {
    ctx.session.declineBookingId = undefined;
    return false;
  }
  const reason = text.trim();
  if (!reason || reason.length > 300) {
    await ctx.reply(t("en", "admin_ask_reason"));
    return true;
  }
  const result = await setBookingStatus({
    bookingId,
    toStatus: "cancelled",
    actor: `admin:${admin.id}`,
    reason,
  });
  ctx.session.declineBookingId = undefined;
  if (!result.ok) {
    await ctx.reply(t("en", "admin_already"));
    return true;
  }
  const sent = await notifyCustomerBooking(bookingId, "cancelled");
  await notifyAdmins(bookingId, "cancelled");
  await ctx.reply(t("en", sent ? "admin_declined" : "admin_declined_offline"));
  return true;
}
