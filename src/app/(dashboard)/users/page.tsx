import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { Badge, Button, Card, inputClass, labelClass, Notice } from "@/components/ui";
import { requireAdmin } from "@/server/guard";
import { makeAdmin, regenerateUserLink, setAdminActive, unlinkTelegram } from "@/server/user-actions";

type AuthUser = { id: string; email: string; name: string | null };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const me = await requireAdmin();
  const params = await searchParams;
  const staff = await db.select().from(admins).where(eq(admins.shopId, me.shopId)).orderBy(admins.createdAt);
  const adminEmails = new Set(staff.map((row) => row.email.toLowerCase()));

  let accounts: AuthUser[] = [];
  try {
    const result = await db.execute(
      sql`select id::text as id, email, name from neon_auth."user" order by email`,
    );
    const rows = (Array.isArray(result) ? result : result.rows) as AuthUser[];
    accounts = rows.filter((row) => row.email && !adminEmails.has(row.email.toLowerCase()));
  } catch (error) {
    console.error("Could not list sign-in accounts", error);
  }

  const bot = process.env.BOT_USERNAME?.replace(/^@/, "") || "";

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold">Users</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Make a sign-in account an admin, then connect that admin to Telegram so new bookings arrive in the bot.
      </p>
      <Notice code={params.notice} />

      <Card className="mb-6 p-4">
        <h2 className="mb-3 font-medium">Add an admin</h2>
        <form action={makeAdmin} className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
          <label>
            <span className={labelClass}>Name</span>
            <input className={inputClass} name="name" required maxLength={80} />
          </label>
          <label>
            <span className={labelClass}>Email</span>
            <input className={inputClass} name="email" type="email" required />
          </label>
          <Button type="submit">Make admin</Button>
        </form>
      </Card>

      <h2 className="mb-3 text-lg font-medium">Staff</h2>
      <div className="mb-8 grid gap-3">
        {staff.map((row) => {
          const linked = Boolean(row.telegramChatId);
          const startLink = bot && row.telegramLinkCode ? `https://t.me/${bot}?start=${row.telegramLinkCode}` : "";
          return (
            <Card key={row.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {row.name} {row.id === me.id ? <span className="text-muted-foreground">(you)</span> : null}
                  </p>
                  <p className="text-sm text-muted-foreground">{row.email}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge>{row.isActive ? "Admin" : "Removed"}</Badge>
                    <Badge>{linked ? "Telegram connected" : "Telegram not connected"}</Badge>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.isActive && row.id !== me.id ? (
                    <form action={setAdminActive}>
                      <input type="hidden" name="id" value={row.id} />
                      <input type="hidden" name="active" value="false" />
                      <Button type="submit" variant="outline" size="sm">
                        Remove admin
                      </Button>
                    </form>
                  ) : null}
                  {!row.isActive ? (
                    <form action={setAdminActive}>
                      <input type="hidden" name="id" value={row.id} />
                      <input type="hidden" name="active" value="true" />
                      <Button type="submit" size="sm">
                        Make admin
                      </Button>
                    </form>
                  ) : null}
                </div>
              </div>
              {row.isActive ? (
                <div className="mt-4 border-t border-border pt-3 text-sm">
                  <p className="text-muted-foreground">
                    {linked
                      ? "This admin receives new bookings, cancellations and reschedules in Telegram."
                      : "Open the bot with the button below, or send the command in a private chat with the bot."}
                  </p>
                  {row.telegramLinkCode ? (
                    <p className="mt-2">
                      Or send only this text: <code>/admin {row.telegramLinkCode}</code>
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {startLink ? (
                      <Button asChild size="sm">
                        <a href={startLink} target="_blank" rel="noreferrer">
                          Connect Telegram
                        </a>
                      </Button>
                    ) : null}
                    <form action={regenerateUserLink}>
                      <input type="hidden" name="id" value={row.id} />
                      <Button type="submit" variant="outline" size="sm">
                        New link code
                      </Button>
                    </form>
                    {linked ? (
                      <form action={unlinkTelegram}>
                        <input type="hidden" name="id" value={row.id} />
                        <Button type="submit" variant="outline" size="sm">
                          Disconnect Telegram
                        </Button>
                      </form>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </Card>
          );
        })}
      </div>

      <h2 className="mb-3 text-lg font-medium">Sign-in accounts</h2>
      {accounts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Every signed-in account is already an admin, or none have registered yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Name</th>
                <th className="p-3 font-medium">Email</th>
                <th className="p-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id} className="border-b border-border last:border-0">
                  <td className="p-3">{account.name || "—"}</td>
                  <td className="p-3">{account.email}</td>
                  <td className="p-3 text-right">
                    <form action={makeAdmin}>
                      <input type="hidden" name="email" value={account.email} />
                      <input type="hidden" name="name" value={account.name || account.email} />
                      <Button type="submit" size="sm">
                        Make admin
                      </Button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
