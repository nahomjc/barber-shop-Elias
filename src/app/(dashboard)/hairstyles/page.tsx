import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { serviceStyles, services } from "@/db/schema";
import { Badge, Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { deleteStyle, saveStyle, toggleStyle } from "@/server/catalog-actions";
import { requireAdmin } from "@/server/guard";

export default async function HairstylesPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const catalog = await db
    .select()
    .from(services)
    .where(eq(services.shopId, admin.shopId))
    .orderBy(asc(services.sortOrder));
  const allStyles: Array<(typeof serviceStyles.$inferSelect) & { serviceName: string }> = [];
  for (const service of catalog) {
    const rows = await db
      .select()
      .from(serviceStyles)
      .where(eq(serviceStyles.serviceId, service.id))
      .orderBy(asc(serviceStyles.sortOrder));
    allStyles.push(...rows.map((row) => ({ ...row, serviceName: service.nameEn })));
  }

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold">Hairstyles</h1>
      <p className="mb-4 text-sm text-muted-foreground">Photos are stored in Cloudflare R2 and sent in the Telegram booking flow.</p>
      <Notice code={params.notice} />
      <Card className="mb-6 p-4">
        <form action={saveStyle} className="grid gap-3 md:grid-cols-2">
          <label>
            <span className={labelClass}>Service</span>
            <select className={inputClass} name="serviceId" required>
              {catalog.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.nameEn}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className={labelClass}>Photo</span>
            <input className={inputClass} name="image" type="file" accept="image/jpeg,image/png,image/webp" required />
          </label>
          <label>
            <span className={labelClass}>Amharic name</span>
            <input className={inputClass} name="nameAm" required />
          </label>
          <label>
            <span className={labelClass}>English name</span>
            <input className={inputClass} name="nameEn" required />
          </label>
          <label>
            <span className={labelClass}>Sort order</span>
            <input className={inputClass} name="sortOrder" type="number" min="0" defaultValue="0" />
          </label>
          <label className="flex items-end gap-2 text-sm">
            <input type="checkbox" name="isActive" defaultChecked /> Active
          </label>
          <Button type="submit">Upload</Button>
        </form>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {allStyles.map((style) => (
          <Card key={style.id} className="overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={style.imageUrl} alt={style.nameEn} className="h-44 w-full object-cover" />
            <div className="space-y-2 p-3">
              <p className="font-medium">{style.nameEn}</p>
              <p className="text-sm text-muted-foreground">{style.nameAm}</p>
              <p className="text-xs text-muted-foreground">{style.serviceName}</p>
              <Badge>{style.isActive ? "Active" : "Hidden"}</Badge>
              <div className="flex gap-2">
                <form action={toggleStyle}>
                  <input type="hidden" name="id" value={style.id} />
                  <Button type="submit" size="sm" variant="outline">
                    {style.isActive ? "Hide" : "Show"}
                  </Button>
                </form>
                <form action={deleteStyle}>
                  <input type="hidden" name="id" value={style.id} />
                  <Button type="submit" size="sm" variant="destructive">
                    Delete
                  </Button>
                </form>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
