import type { StorageAdapter } from "grammy";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { botSessions } from "@/db/schema";

export type SessionStep =
  | "idle"
  | "language"
  | "phone"
  | "services"
  | "style"
  | "barber"
  | "day"
  | "time"
  | "confirm";

export type SessionData = {
  step: SessionStep;
  selectedServiceIds: string[];
  styleQueue: string[];
  styleChoices: Record<string, string | null>;
  barberId?: string;
  date?: string;
  slotIsos?: string[];
  timePage?: number;
  slotIso?: string;
  rescheduleBookingId?: string;
  declineBookingId?: string;
};

export function initialSession(): SessionData {
  return {
    step: "idle",
    selectedServiceIds: [],
    styleQueue: [],
    styleChoices: {},
    timePage: 0,
  };
}

export function resetSession(session: SessionData) {
  const fresh = initialSession();
  session.step = fresh.step;
  session.selectedServiceIds = [];
  session.styleQueue = [];
  session.styleChoices = {};
  session.barberId = undefined;
  session.date = undefined;
  session.slotIsos = undefined;
  session.timePage = 0;
  session.slotIso = undefined;
  session.rescheduleBookingId = undefined;
  session.declineBookingId = undefined;
}

export const sessionStorage: StorageAdapter<SessionData> = {
  async read(key) {
    const [row] = await db.select().from(botSessions).where(eq(botSessions.key, key)).limit(1);
    if (!row) return undefined;
    return row.data as SessionData;
  },
  async write(key, value) {
    await db
      .insert(botSessions)
      .values({ key, data: value, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: botSessions.key,
        set: { data: value, updatedAt: new Date() },
      });
  },
  async delete(key) {
    await db.delete(botSessions).where(eq(botSessions.key, key));
  },
};
