import { eq } from "drizzle-orm";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { Shell } from "@/components/shell";
import { requireAdmin } from "@/server/guard";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const [admin] = await db.select().from(admins).where(eq(admins.id, user.id)).limit(1);
  return <Shell adminName={admin?.name || user.name || "Admin"}>{children}</Shell>;
}
