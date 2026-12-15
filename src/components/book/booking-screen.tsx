"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatMoney } from "@/lib/format";
import { loadBookingDay, placePublicBooking, type DayChip, type SlotChip } from "@/server/public-booking";

type ServiceChoice = { id: string; name: string; price: number; durationMin: number };
type StyleCard = { id: string; name: string; imageUrl: string; serviceName: string };

export function BookingScreen({
  barberId,
  barberName,
  photoUrl,
  services,
  styles,
  initial,
}: {
  barberId: string;
  barberName: string;
  photoUrl: string | null;
  services: ServiceChoice[];
  styles: StyleCard[];
  initial: { dates: DayChip[]; slots: SlotChip[]; selected: string; serviceId: string };
}) {
  const [tab, setTab] = useState<"booking" | "portfolio" | "about">("booking");
  const [serviceId, setServiceId] = useState(initial.serviceId);
  const [dates, setDates] = useState(initial.dates);
  const [selected, setSelected] = useState(initial.selected);
  const [slots, setSlots] = useState(initial.slots);
  const [slot, setSlot] = useState<SlotChip | null>(initial.slots[2] ?? initial.slots[0] ?? null);
  const [askDetails, setAskDetails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const service = services.find((item) => item.id === serviceId) ?? services[0];
  const month = dates.find((day) => day.date === selected)?.month ?? dates[0]?.month ?? "";

  function refresh(nextService: string, date?: string) {
    startTransition(async () => {
      const day = await loadBookingDay({ barberId, serviceId: nextService, date });
      setDates(day.dates);
      setSelected(day.selected);
      setSlots(day.slots);
      setSlot(day.slots[0] ?? null);
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative h-52 bg-[#1a1a1a]">
        {photoUrl ? (
          <img src={photoUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-end bg-[radial-gradient(circle_at_70%_20%,#4a4a4a,transparent_35%),linear-gradient(#2a2a2a,#111)] p-5 text-5xl font-semibold">
            {barberName.slice(0, 1)}
          </div>
        )}
        <Link href="/book" aria-label="Back" className="absolute top-4 left-4 grid h-9 w-9 place-items-center rounded-full bg-black/50">
          ←
        </Link>
      </div>
      <div className="px-5 pt-4">
        <h1 className="text-2xl font-semibold">{barberName}</h1>
        <p className="mt-1 text-sm text-[#f5c451]">{service ? `${service.name} · ${formatMoney(service.price, "en")}` : "Barber"}</p>
        <div className="mt-4 grid grid-cols-3 rounded-full bg-[#1c1c1c] p-1 text-center text-sm">
          {(
            [
              ["booking", "Booking"],
              ["portfolio", "Portfolio"],
              ["about", "About"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={id === tab ? "rounded-full bg-white py-2 font-semibold text-black" : "py-2 text-white/60"}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "booking" ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4">
          <div className="flex items-center justify-between">
            <p className="text-lg font-medium">{month}</p>
          </div>
          <label className="mt-3 block text-xs tracking-[0.16em] text-white/40">
            SERVICE
            <select
              value={serviceId}
              onChange={(event) => {
                setServiceId(event.target.value);
                refresh(event.target.value);
              }}
              className="mt-2 h-11 w-full rounded-full border border-white/10 bg-[#1a1a1a] px-4 text-sm text-white"
            >
              {services.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {formatMoney(item.price, "en")} · {item.durationMin} min
                </option>
              ))}
            </select>
          </label>
          <p className="mt-4 text-xs tracking-[0.16em] text-white/40">DATE</p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
            {dates.map((day) => {
              const active = day.date === selected;
              return (
                <button
                  key={day.date}
                  type="button"
                  disabled={!day.open || pending}
                  onClick={() => {
                    setSelected(day.date);
                    refresh(serviceId, day.date);
                  }}
                  className={`grid h-16 w-14 shrink-0 place-items-center rounded-2xl text-center ${active ? "bg-white text-black" : "bg-[#1c1c1c] text-white"} disabled:opacity-30`}
                >
                  <span className="text-lg leading-none font-semibold">{day.day}</span>
                  <span className="text-[10px] tracking-wide">{day.weekday}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-xs tracking-[0.16em] text-white/40">TIME</p>
          <div className="mt-2 flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {slots.length === 0 ? <p className="text-sm text-white/50">No open times on this day.</p> : null}
            {slots.map((item) => (
              <button
                key={item.iso}
                type="button"
                onClick={() => setSlot(item)}
                className={`h-10 shrink-0 rounded-full px-4 text-sm ${slot?.iso === item.iso ? "bg-white font-semibold text-black" : "bg-[#1c1c1c] text-white"}`}
              >
                {item.label.replace(":00", "").replace(" ", "")}
              </button>
            ))}
          </div>
          {error ? <p className="mt-4 text-sm text-red-300">{error}</p> : null}
          {done ? <p className="mt-4 text-sm text-white">Booked. Pay at the shop. Reference {done.slice(0, 8)}.</p> : null}
        </div>
      ) : null}

      {tab === "portfolio" ? (
        <div className="grid grid-cols-2 gap-3 px-5 pt-5 pb-8">
          {styles.length === 0 ? <p className="col-span-2 text-sm text-white/50">Hairstyle photos will show here once the shop adds them.</p> : null}
          {styles.map((style) => (
            <figure key={style.id} className="overflow-hidden rounded-2xl bg-[#1c1c1c]">
              <img src={style.imageUrl} alt="" className="h-28 w-full object-cover" />
              <figcaption className="px-3 py-2 text-sm">
                <p className="font-medium">{style.name}</p>
                <p className="text-xs text-white/45">{style.serviceName}</p>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}

      {tab === "about" ? (
        <div className="px-5 pt-5 pb-8 text-sm text-white/70">
          <p>{barberName} works at Elias Beauty Salon in Addis Ababa.</p>
          <p className="mt-2">Prices are shown so you can choose. You pay at the shop after the service.</p>
        </div>
      ) : null}

      {tab === "booking" && !done ? (
        <div className="mt-auto rounded-t-[1.6rem] bg-white px-4 pt-4 pb-4 text-black">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span>{selected ? formatLong(selected) : "Pick a day"}</span>
            <span className="font-medium">{slot?.range ?? "Pick a time"}</span>
          </div>
          <button
            type="button"
            disabled={!slot || pending}
            onClick={() => {
              setError(null);
              setAskDetails(true);
            }}
            className="h-12 w-full rounded-full bg-black text-sm font-semibold text-white disabled:opacity-40"
          >
            Book Now
          </button>
        </div>
      ) : null}

      {askDetails ? (
        <form
          className="absolute inset-0 z-10 flex items-end bg-black/60"
          action={(formData) => {
            const name = String(formData.get("name") ?? "");
            const phone = String(formData.get("phone") ?? "");
            if (!slot) return;
            startTransition(async () => {
              const result = await placePublicBooking({
                barberId,
                serviceId,
                startAt: slot.iso,
                name,
                phone,
              });
              if (!result.ok) {
                setError(result.message);
                setAskDetails(false);
                return;
              }
              setDone(result.bookingId);
              setAskDetails(false);
            });
          }}
        >
          <div className="w-full rounded-t-[1.6rem] bg-[#161616] p-5">
            <p className="text-lg font-semibold">Your details</p>
            <p className="mt-1 text-sm text-white/50">The desk confirms this booking. Pay at the shop.</p>
            <input name="name" required placeholder="Name" className="mt-4 h-11 w-full rounded-full bg-[#222] px-4 text-sm outline-none" />
            <input name="phone" required placeholder="Phone" className="mt-3 h-11 w-full rounded-full bg-[#222] px-4 text-sm outline-none" />
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setAskDetails(false)} className="h-11 flex-1 rounded-full bg-[#2a2a2a] text-sm">
                Cancel
              </button>
              <button type="submit" disabled={pending} className="h-11 flex-1 rounded-full bg-white text-sm font-semibold text-black">
                {pending ? "Booking…" : "Confirm"}
              </button>
            </div>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function formatLong(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
