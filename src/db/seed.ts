import { config } from "dotenv";
import { hash } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { count, eq } from "drizzle-orm";
import {
  admins,
  barberServices,
  barbers,
  services,
  settings,
  shops,
  workingHours,
} from "./schema";

config({ path: ".env.local" });
config({ path: ".env", override: true });

const DEFAULT_SERVICES = [
  { nameAm: "ፀጉር", nameEn: "Haircut", price: 300, durationMin: 30, hasStyles: true, sortOrder: 1 },
  { nameAm: "የልጆች ፀጉር", nameEn: "Kids haircut", price: 300, durationMin: 25, hasStyles: true, sortOrder: 2 },
  { nameAm: "ቅርጽና ፂም", nameEn: "Shape-up and beard", price: 200, durationMin: 20, hasStyles: false, sortOrder: 3 },
  { nameAm: "የፊት ስቲም", nameEn: "Face steam", price: 150, durationMin: 15, hasStyles: false, sortOrder: 4 },
  { nameAm: "በሻምፖ እናጥባለን", nameEn: "Shampoo wash", price: 100, durationMin: 10, hasStyles: false, sortOrder: 5 },
  { nameAm: "ጀል እንቀባለን", nameEn: "Gel styling", price: 100, durationMin: 5, hasStyles: false, sortOrder: 6 },
  { nameAm: "ቀለም እንቀባለን", nameEn: "Hair coloring", price: 400, durationMin: 45, hasStyles: true, sortOrder: 7 },
] as const;

async function main() {
  const { db } = await import("./index");
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!process.env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL before seeding.");
  }

  let [shop] = await db.select().from(shops).where(eq(shops.name, "Elias Beauty Salon")).limit(1);
  if (!shop) {
    [shop] = await db
      .insert(shops)
      .values({
        name: "Elias Beauty Salon",
        address: "Addis Ababa, Ethiopia",
        timezone: "Africa/Addis_Ababa",
      })
      .returning();
  }

  const [serviceCount] = await db
    .select({ value: count() })
    .from(services)
    .where(eq(services.shopId, shop.id));

  if ((serviceCount?.value ?? 0) === 0) {
    await db.insert(services).values(
      DEFAULT_SERVICES.map((service) => ({
        shopId: shop.id,
        nameAm: service.nameAm,
        nameEn: service.nameEn,
        price: service.price,
        durationMin: service.durationMin,
        hasStyles: service.hasStyles,
        sortOrder: service.sortOrder,
        isActive: true,
      })),
    );
  }

  let [barber] = await db.select().from(barbers).where(eq(barbers.shopId, shop.id)).limit(1);
  if (!barber) {
    [barber] = await db
      .insert(barbers)
      .values({ shopId: shop.id, name: "Elias", isActive: true, sortOrder: 0 })
      .returning();
  }

  const catalog = await db.select().from(services).where(eq(services.shopId, shop.id));
  for (const service of catalog) {
    await db
      .insert(barberServices)
      .values({ barberId: barber.id, serviceId: service.id })
      .onConflictDoNothing();
  }

  const [hourCount] = await db
    .select({ value: count() })
    .from(workingHours)
    .where(eq(workingHours.shopId, shop.id));
  if ((hourCount?.value ?? 0) === 0) {
    await db.insert(workingHours).values(
      [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
        shopId: shop.id,
        barberId: null,
        weekday,
        openTime: "08:00:00",
        closeTime: "20:00:00",
        isClosed: false,
      })),
    );
  }

  await db
    .insert(settings)
    .values({ shopId: shop.id })
    .onConflictDoNothing();

  if (email && password) {
    const [existingAdmin] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
    if (!existingAdmin) {
      const passwordHash = await hash(password, 10);
      await db.insert(admins).values({
        shopId: shop.id,
        name: "Salon admin",
        email,
        passwordHash,
        telegramLinkCode: randomBytes(4).toString("hex"),
        isActive: true,
      });
    }
    console.log(`Seeded ${shop.name} (${shop.id}). Admin: ${email}`);
    return;
  }

  console.log(`Seeded ${shop.name} (${shop.id}). Staff accounts are created in Neon Auth.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
