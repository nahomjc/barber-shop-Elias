"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logoutAction } from "@/server/auth-actions";
import { cn } from "@/lib/utils";

const links = [
  ["/", "Today"],
  ["/bookings", "Bookings"],
  ["/services", "Services"],
  ["/hairstyles", "Hairstyles"],
  ["/barbers", "Barbers"],
  ["/hours", "Hours"],
  ["/closed-days", "Closed days"],
  ["/broadcasts", "Broadcasts"],
  ["/customers", "Customers"],
  ["/users", "Users"],
  ["/reports", "Reports"],
  ["/qr", "QR code"],
  ["/settings", "Settings"],
] as const;

export function Shell({ children, adminName }: { children: React.ReactNode; adminName: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="px-4 py-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-sidebar-foreground/70">Elias</p>
        <p className="text-lg font-semibold">Beauty Salon</p>
        <p className="mt-1 text-xs text-sidebar-foreground/70">{adminName}</p>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto px-3">
        {links.map(([href, label]) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={cn(
                "block rounded-lg px-3 py-2 text-sm",
                active ? "bg-white/10 text-white" : "text-sidebar-foreground/80 hover:bg-white/5",
              )}
            >
              {label}
            </Link>
          );
        })}
      </div>
      <div className="space-y-1 p-3">
        <Link href="/book" className="block rounded-full px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-white/5">
          Customer app
        </Link>
      <form action={logoutAction}>
        <button className="w-full rounded-full px-3 py-2 text-left text-sm text-sidebar-foreground/80 hover:bg-white/5" type="submit">
          Log out
        </button>
      </form>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[240px_1fr]">
      <aside className="hidden bg-sidebar text-sidebar-foreground md:block">{nav}</aside>
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button className="absolute inset-0 bg-black/40" type="button" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 bg-sidebar text-sidebar-foreground">{nav}</aside>
        </div>
      ) : null}
      <div className="min-w-0">
        <header className="flex items-center gap-3 border-b border-border px-4 py-3 md:hidden">
          <button className="rounded-lg border border-border px-3 py-2 text-sm" type="button" onClick={() => setOpen(true)}>
            Menu
          </button>
          <p className="font-semibold">Elias Beauty Salon</p>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
