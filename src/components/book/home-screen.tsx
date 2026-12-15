"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { BookBarber } from "@/server/public-booking";
import { formatMoney } from "@/lib/format";

export function HomeScreen({
  greetingDate,
  barbers,
  shopName,
}: {
  greetingDate: string;
  barbers: BookBarber[];
  shopName: string;
}) {
  const [query, setQuery] = useState("");
  const featured = barbers[0];
  const nearby = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return barbers.filter((barber) => !needle || barber.name.toLowerCase().includes(needle) || shopName.toLowerCase().includes(needle));
  }, [barbers, query, shopName]);

  return (
    <div className="flex flex-1 flex-col px-5 pt-6 pb-6">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-[0.32em]">Elias</p>
        <span className="text-lg" aria-hidden>
          ⌂
        </span>
      </div>
      <h1 className="mt-6 text-[2rem] leading-none font-semibold tracking-tight">Hey there</h1>
      <p className="mt-2 text-sm text-white/55">{greetingDate}</p>
      <label className="mt-5 block">
        <span className="sr-only">Search</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search"
          className="h-12 w-full rounded-full border border-white/10 bg-[#1a1a1a] px-5 text-sm outline-none placeholder:text-white/35"
        />
      </label>

      {featured ? (
        <section className="mt-6">
          <p className="text-[11px] font-medium tracking-[0.18em] text-white/45">YOUR BARBER</p>
          <div className="mt-3 flex items-center gap-3 rounded-[1.4rem] bg-white p-3 text-black">
            <Portrait name={featured.name} photoUrl={featured.photoUrl} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{featured.name}</p>
              <p className="text-xs text-black/55">{featured.services[0]?.name} · {formatMoney(featured.services[0]?.price ?? 0, "en")}</p>
            </div>
            <Link href={`/book/${featured.id}`} className="rounded-full bg-black px-4 py-2 text-sm font-semibold text-white">
              Book
            </Link>
          </div>
        </section>
      ) : null}

      <section className="mt-6">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-medium tracking-[0.18em] text-white/45">AT THE SALON</p>
          <Link href="/book/location" className="text-xs text-white/55">
            Location
          </Link>
        </div>
        {nearby.length === 0 ? <p className="mt-4 text-sm text-white/50">No barber matches that search.</p> : null}
        <div className="mt-3 grid grid-cols-2 gap-3">
          {nearby.map((barber) => (
            <article key={barber.id} className="overflow-hidden rounded-[1.3rem] bg-[#1a1a1a]">
              <div className="relative h-28">
                <ChairPhoto name={barber.name} photoUrl={barber.photoUrl} />
                <p className="absolute top-2 left-2 rounded-full bg-black/70 px-2 py-1 text-[10px] font-medium text-[#f5c451]">
                  {formatMoney(Math.min(...barber.services.map((service) => service.price)), "en")}
                </p>
              </div>
              <div className="px-3 pt-3 pb-3">
                <p className="text-[10px] tracking-wide text-white/45">OPEN TODAY</p>
                <p className="truncate font-semibold">{barber.name}</p>
                <p className="text-xs text-white/45">{shopName}</p>
                <Link href={`/book/${barber.id}`} className="mt-3 block text-center text-sm font-semibold">
                  Book Now
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function Portrait({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  if (photoUrl) return <img src={photoUrl} alt="" className="h-14 w-14 rounded-2xl object-cover" />;
  return (
    <div className="grid h-14 w-14 place-items-center rounded-2xl bg-black text-lg font-semibold text-white">{name.slice(0, 1)}</div>
  );
}

function ChairPhoto({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  if (photoUrl) return <img src={photoUrl} alt="" className="h-full w-full object-cover" />;
  return (
    <div className="flex h-full items-end bg-[radial-gradient(circle_at_30%_20%,#3a3a3a,transparent_40%),linear-gradient(#242424,#111)] p-3 text-2xl font-semibold text-white/80">
      {name.slice(0, 1)}
    </div>
  );
}
