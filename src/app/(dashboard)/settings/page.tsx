import { eq } from "drizzle-orm";
import { db } from "@/db";
import { admins, settings, shops } from "@/db/schema";
import { Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { regenerateLinkCode, saveSettings } from "@/server/catalog-actions";
import { requireAdmin } from "@/server/guard";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requireAdmin();
  const params = await searchParams;
  const [shop] = await db.select().from(shops).where(eq(shops.id, user.shopId)).limit(1);
  const [shopSettings] = await db.select().from(settings).where(eq(settings.shopId, user.shopId)).limit(1);
  const [admin] = await db.select().from(admins).where(eq(admins.id, user.id)).limit(1);
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Settings</h1>
      <Notice code={params.notice} />
      <Card className="mb-6 p-4">
        <h2 className="mb-2 font-medium">Link Telegram</h2>
        <p className="text-sm text-muted-foreground">
          Open Connect Telegram on the Users page, or send only <code>/admin {admin?.telegramLinkCode}</code> in a private chat. New bookings, cancellations and reschedules are sent to linked admins.
        </p>
        <p className="mt-2 text-sm">{admin?.telegramChatId ? "This account is linked." : "Not linked yet."}</p>
        <form action={regenerateLinkCode} className="mt-3">
          <Button type="submit" variant="outline">
            New link code
          </Button>
        </form>
      </Card>
      <Card className="p-4">
        <form action={saveSettings} className="grid gap-3 md:grid-cols-2">
          <label>
            <span className={labelClass}>Shop name</span>
            <input className={inputClass} name="shopName" defaultValue={shop?.name ?? ""} required />
          </label>
          <label>
            <span className={labelClass}>Phone</span>
            <input className={inputClass} name="phone" defaultValue={shop?.phone ?? ""} />
          </label>
          <label className="md:col-span-2">
            <span className={labelClass}>Address</span>
            <input className={inputClass} name="address" defaultValue={shop?.address ?? ""} />
          </label>
          <label className="md:col-span-2">
            <span className={labelClass}>Map link</span>
            <input className={inputClass} name="mapUrl" defaultValue={shop?.mapUrl ?? ""} placeholder="https://" />
          </label>
          <label>
            <span className={labelClass}>Slot interval (minutes)</span>
            <input className={inputClass} type="number" name="slotIntervalMin" min="5" defaultValue={shopSettings?.slotIntervalMin ?? 15} />
          </label>
          <label>
            <span className={labelClass}>Minimum notice (minutes)</span>
            <input className={inputClass} type="number" name="minNoticeMin" min="0" defaultValue={shopSettings?.minNoticeMin ?? 30} />
          </label>
          <label>
            <span className={labelClass}>Days ahead</span>
            <input className={inputClass} type="number" name="bookingDaysAhead" min="1" max="30" defaultValue={shopSettings?.bookingDaysAhead ?? 7} />
          </label>
          <label>
            <span className={labelClass}>Reminder before (minutes)</span>
            <input className={inputClass} type="number" name="reminderBeforeMin" min="5" defaultValue={shopSettings?.reminderBeforeMin ?? 60} />
          </label>
          <label>
            <span className={labelClass}>Customer must cancel before (minutes)</span>
            <input className={inputClass} type="number" name="cancelBeforeMin" min="0" defaultValue={shopSettings?.cancelBeforeMin ?? 60} />
          </label>
          <label className="flex items-end gap-2 text-sm">
            <input type="checkbox" name="allowCustomerCancel" defaultChecked={shopSettings?.allowCustomerCancel ?? true} />
            Customers can cancel and reschedule
          </label>
          <Button className="md:col-span-2" type="submit">
            Save settings
          </Button>
        </form>
      </Card>
    </div>
  );
}
