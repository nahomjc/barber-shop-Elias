import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bookings, customers } from "@/db/schema";
import { Badge, Card } from "@/components/ui";
import { requireAdmin } from "@/server/guard";

export default async function CustomersPage() {
  const admin = await requireAdmin();
  const rows = await db
    .select({
      customer: customers,
      total: sql<number>`count(${bookings.id})::int`,
    })
    .from(customers)
    .leftJoin(bookings, eq(bookings.customerId, customers.id))
    .where(eq(customers.shopId, admin.shopId))
    .groupBy(customers.id)
    .orderBy(desc(customers.createdAt));

  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Customers</h1>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              <th className="p-3 font-medium">Name</th>
              <th className="p-3 font-medium">Phone</th>
              <th className="p-3 font-medium">Language</th>
              <th className="p-3 font-medium">Bookings</th>
              <th className="p-3 font-medium">No-shows</th>
              <th className="p-3 font-medium">Bot</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.customer.id} className="border-b border-border last:border-0">
                <td className="p-3">{row.customer.name || "—"}</td>
                <td className="p-3">{row.customer.phone || "—"}</td>
                <td className="p-3">{row.customer.language === "en" ? "English" : "አማርኛ"}</td>
                <td className="p-3">{row.total}</td>
                <td className="p-3">{row.customer.noShowCount}</td>
                <td className="p-3">{row.customer.isBlocked ? <Badge>Blocked</Badge> : "Can message"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <Card className="mt-4 p-4 text-sm text-muted-foreground">No Telegram customers yet.</Card> : null}
    </div>
  );
}
