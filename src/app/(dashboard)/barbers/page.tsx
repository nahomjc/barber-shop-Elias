import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { barberServices, barbers, services } from "@/db/schema";
import { Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { deleteBarber, saveBarber } from "@/server/catalog-actions";
import { requireAdmin } from "@/server/guard";

export default async function BarbersPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const staff = await db.select().from(barbers).where(eq(barbers.shopId, admin.shopId)).orderBy(asc(barbers.sortOrder));
  const catalog = await db.select().from(services).where(eq(services.shopId, admin.shopId)).orderBy(asc(services.sortOrder));
  const links = staff.length
    ? await db.select().from(barberServices)
    : [];
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Barbers</h1>
      <Notice code={params.notice} />
      <div className="space-y-4">
        {staff.map((barber) => {
          const mine = new Set(links.filter((link) => link.barberId === barber.id).map((link) => link.serviceId));
          return (
            <Card key={barber.id} className="p-4">
              <form action={saveBarber} className="grid gap-3">
                <input type="hidden" name="id" value={barber.id} />
                <div className="grid gap-3 md:grid-cols-2">
                  <label>
                    <span className={labelClass}>Name</span>
                    <input className={inputClass} name="name" defaultValue={barber.name} required />
                  </label>
                  <label>
                    <span className={labelClass}>Phone</span>
                    <input className={inputClass} name="phone" defaultValue={barber.phone ?? ""} />
                  </label>
                  <label>
                    <span className={labelClass}>Sort order</span>
                    <input className={inputClass} name="sortOrder" type="number" min="0" defaultValue={barber.sortOrder} />
                  </label>
                  <label className="flex items-end gap-2 text-sm">
                    <input type="checkbox" name="isActive" defaultChecked={barber.isActive} /> Active
                  </label>
                </div>
                <fieldset>
                  <legend className={labelClass}>Services this barber can do</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {catalog.map((service) => (
                      <label key={service.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="serviceIds" value={service.id} defaultChecked={mine.has(service.id)} />
                        {service.nameEn}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Button type="submit">Save</Button>
              </form>
              <form action={deleteBarber} className="mt-2">
                <input type="hidden" name="id" value={barber.id} />
                <Button type="submit" variant="outline" size="sm">
                  Delete
                </Button>
              </form>
            </Card>
          );
        })}
        <Card className="p-4">
          <h2 className="mb-3 font-medium">Add barber</h2>
          <form action={saveBarber} className="grid gap-3">
            <label>
              <span className={labelClass}>Name</span>
              <input className={inputClass} name="name" required />
            </label>
            <label>
              <span className={labelClass}>Phone</span>
              <input className={inputClass} name="phone" />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isActive" defaultChecked /> Active
            </label>
            <input type="hidden" name="sortOrder" value="0" />
            <div className="grid gap-2 sm:grid-cols-2">
              {catalog.map((service) => (
                <label key={service.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="serviceIds" value={service.id} defaultChecked />
                  {service.nameEn}
                </label>
              ))}
            </div>
            <Button type="submit">Add</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
