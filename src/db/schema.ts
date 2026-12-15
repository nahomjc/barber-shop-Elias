import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Weekday values follow JavaScript / PostgreSQL DOW: 0 = Sunday … 6 = Saturday.
 * The exclusion constraint that blocks double booking is added in SQL
 * (btree_gist + EXCLUDE USING gist). Drizzle cannot express that constraint.
 */

export const shops = pgTable("shops", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  phone: text("phone"),
  address: text("address"),
  mapUrl: text("map_url"),
  timezone: text("timezone").notNull().default("Africa/Addis_Ababa"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const admins = pgTable("admins", {
  id: uuid("id").primaryKey().defaultRandom(),
  shopId: uuid("shop_id")
    .notNull()
    .references(() => shops.id),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  telegramChatId: bigint("telegram_chat_id", { mode: "number" }),
  telegramLinkCode: text("telegram_link_code"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const barbers = pgTable("barbers", {
  id: uuid("id").primaryKey().defaultRandom(),
  shopId: uuid("shop_id")
    .notNull()
    .references(() => shops.id),
  name: text("name").notNull(),
  phone: text("phone"),
  photoUrl: text("photo_url"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  shopId: uuid("shop_id")
    .notNull()
    .references(() => shops.id),
  nameAm: text("name_am").notNull(),
  nameEn: text("name_en").notNull(),
  descriptionAm: text("description_am"),
  descriptionEn: text("description_en"),
  price: numeric("price", { precision: 10, scale: 2, mode: "number" }).notNull(),
  durationMin: integer("duration_min").notNull(),
  hasStyles: boolean("has_styles").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const barberServices = pgTable(
  "barber_services",
  {
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.barberId, table.serviceId] })],
);

export const serviceStyles = pgTable("service_styles", {
  id: uuid("id").primaryKey().defaultRandom(),
  serviceId: uuid("service_id")
    .notNull()
    .references(() => services.id, { onDelete: "cascade" }),
  nameAm: text("name_am").notNull(),
  nameEn: text("name_en").notNull(),
  imageUrl: text("image_url").notNull(),
  telegramFileId: text("telegram_file_id"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const workingHours = pgTable(
  "working_hours",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id),
    barberId: uuid("barber_id").references(() => barbers.id),
    weekday: smallint("weekday").notNull(),
    openTime: time("open_time").notNull(),
    closeTime: time("close_time").notNull(),
    isClosed: boolean("is_closed").notNull().default(false),
  },
  (table) => [
    check("working_hours_weekday_check", sql`${table.weekday} between 0 and 6`),
  ],
);

export const breaks = pgTable(
  "breaks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id),
    barberId: uuid("barber_id").references(() => barbers.id),
    weekday: smallint("weekday").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
  },
  (table) => [check("breaks_weekday_check", sql`${table.weekday} between 0 and 6`)],
);

export const closedDays = pgTable("closed_days", {
  id: uuid("id").primaryKey().defaultRandom(),
  shopId: uuid("shop_id")
    .notNull()
    .references(() => shops.id),
  barberId: uuid("barber_id").references(() => barbers.id),
  startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  endAt: timestamp("end_at", { withTimezone: true }).notNull(),
  reasonAm: text("reason_am"),
  reasonEn: text("reason_en"),
  notifyCustomers: boolean("notify_customers").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id),
    telegramId: bigint("telegram_id", { mode: "number" }).notNull().unique(),
    telegramUsername: text("telegram_username"),
    name: text("name"),
    phone: text("phone"),
    language: text("language").notNull().default("am"),
    isBlocked: boolean("is_blocked").notNull().default(false),
    noShowCount: integer("no_show_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("customers_language_check", sql`${table.language} in ('am', 'en')`)],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id),
    customerId: uuid("customer_id").references(() => customers.id),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    totalPrice: numeric("total_price", { precision: 10, scale: 2, mode: "number" }).notNull(),
    totalDurationMin: integer("total_duration_min").notNull(),
    status: text("status").notNull().default("pending"),
    source: text("source").notNull().default("telegram"),
    walkInName: text("walk_in_name"),
    walkInPhone: text("walk_in_phone"),
    notes: text("notes"),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    cancelledReason: text("cancelled_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bookings_shop_start_idx").on(table.shopId, table.startAt),
    index("bookings_barber_start_idx").on(table.barberId, table.startAt),
    check(
      "bookings_status_check",
      sql`${table.status} in ('pending', 'confirmed', 'done', 'cancelled', 'no_show')`,
    ),
    check(
      "bookings_source_check",
      sql`${table.source} in ('telegram', 'walk_in', 'phone')`,
    ),
    check("bookings_range_check", sql`${table.endAt} > ${table.startAt}`),
  ],
);

export const bookingServices = pgTable("booking_services", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id")
    .notNull()
    .references(() => services.id),
  styleId: uuid("style_id").references(() => serviceStyles.id),
  priceAtBooking: numeric("price_at_booking", {
    precision: 10,
    scale: 2,
    mode: "number",
  }).notNull(),
  durationAtBooking: integer("duration_at_booking").notNull(),
});

export const bookingStatusHistory = pgTable("booking_status_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  changedBy: text("changed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const broadcasts = pgTable(
  "broadcasts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id),
    messageAm: text("message_am").notNull(),
    messageEn: text("message_en").notNull(),
    imageUrl: text("image_url"),
    audience: text("audience").notNull().default("all"),
    audienceDate: date("audience_date"),
    status: text("status").notNull().default("draft"),
    sentCount: integer("sent_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    createdBy: uuid("created_by").references(() => admins.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("broadcasts_audience_check", sql`${table.audience} in ('all', 'booked_on_date')`),
    check(
      "broadcasts_status_check",
      sql`${table.status} in ('draft', 'sending', 'sent', 'failed')`,
    ),
  ],
);

export const broadcastRecipients = pgTable(
  "broadcast_recipients",
  {
    broadcastId: uuid("broadcast_id")
      .notNull()
      .references(() => broadcasts.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("queued"),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.broadcastId, table.customerId] }),
    check(
      "broadcast_recipients_status_check",
      sql`${table.status} in ('queued', 'sent', 'failed')`,
    ),
  ],
);

export const botSessions = pgTable("bot_sessions", {
  key: text("key").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  shopId: uuid("shop_id")
    .primaryKey()
    .references(() => shops.id),
  slotIntervalMin: integer("slot_interval_min").notNull().default(15),
  minNoticeMin: integer("min_notice_min").notNull().default(30),
  bookingDaysAhead: integer("booking_days_ahead").notNull().default(7),
  reminderBeforeMin: integer("reminder_before_min").notNull().default(60),
  allowCustomerCancel: boolean("allow_customer_cancel").notNull().default(true),
  cancelBeforeMin: integer("cancel_before_min").notNull().default(60),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  shopId: uuid("shop_id")
    .notNull()
    .references(() => shops.id),
  adminId: uuid("admin_id").references(() => admins.id),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  changes: jsonb("changes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
