import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { services } from "@/db/schema";
import { Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { deleteService, saveService } from "@/server/catalog-actions";
import { requireAdmin } from "@/server/guard";

export default async function ServicesPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const rows = await db.select().from(services).where(eq(services.shopId, admin.shopId)).orderBy(asc(services.sortOrder));
  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Services</h1>
      <p className="mb-4 text-sm text-muted-foreground">Turning a service off hides it from the Telegram bot. Prices are shown only; payment happens at the shop.</p>
      <Notice code={params.notice} />
      <div className="space-y-4">
        {rows.map((service) => (
          <Card key={service.id} className="p-4">
            <form action={saveService} className="grid gap-3 md:grid-cols-2">
              <input type="hidden" name="id" value={service.id} />
              <label>
                <span className={labelClass}>Amharic name</span>
                <input className={inputClass} name="nameAm" defaultValue={service.nameAm} required />
              </label>
              <label>
                <span className={labelClass}>English name</span>
                <input className={inputClass} name="nameEn" defaultValue={service.nameEn} required />
              </label>
              <label>
                <span className={labelClass}>Amharic description</span>
                <input className={inputClass} name="descriptionAm" defaultValue={service.descriptionAm ?? ""} />
              </label>
              <label>
                <span className={labelClass}>English description</span>
                <input className={inputClass} name="descriptionEn" defaultValue={service.descriptionEn ?? ""} />
              </label>
              <label>
                <span className={labelClass}>Price ETB</span>
                <input className={inputClass} name="price" type="number" min="1" step="0.01" defaultValue={service.price} required />
              </label>
              <label>
                <span className={labelClass}>Duration minutes</span>
                <input className={inputClass} name="durationMin" type="number" min="1" defaultValue={service.durationMin} required />
              </label>
              <label>
                <span className={labelClass}>Sort order</span>
                <input className={inputClass} name="sortOrder" type="number" min="0" defaultValue={service.sortOrder} />
              </label>
              <div className="flex items-end gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="hasStyles" defaultChecked={service.hasStyles} /> Styles
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="isActive" defaultChecked={service.isActive} /> Active
                </label>
              </div>
              <div className="flex gap-2 md:col-span-2">
                <Button type="submit">Save</Button>
              </div>
            </form>
            <form action={deleteService} className="mt-2">
              <input type="hidden" name="id" value={service.id} />
              <Button type="submit" variant="outline" size="sm">
                Delete
              </Button>
            </form>
            <p className="mt-2 text-xs text-muted-foreground">{formatMoney(service.price, "en")} · {service.durationMin} min</p>
          </Card>
        ))}
        <Card className="p-4">
          <h2 className="mb-3 font-medium">Add service</h2>
          <form action={saveService} className="grid gap-3 md:grid-cols-2">
            <label>
              <span className={labelClass}>Amharic name</span>
              <input className={inputClass} name="nameAm" required />
            </label>
            <label>
              <span className={labelClass}>English name</span>
              <input className={inputClass} name="nameEn" required />
            </label>
            <label>
              <span className={labelClass}>Price ETB</span>
              <input className={inputClass} name="price" type="number" min="1" step="0.01" required />
            </label>
            <label>
              <span className={labelClass}>Duration minutes</span>
              <input className={inputClass} name="durationMin" type="number" min="1" required />
            </label>
            <label>
              <span className={labelClass}>Sort order</span>
              <input className={inputClass} name="sortOrder" type="number" min="0" defaultValue="0" />
            </label>
            <div className="flex items-end gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="hasStyles" /> Styles
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="isActive" defaultChecked /> Active
              </label>
            </div>
            <Button type="submit">Add</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
