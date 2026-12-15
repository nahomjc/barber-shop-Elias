import Link from "next/link";
import { PhoneBar } from "@/components/book/phone";
import { loadBookingCatalog } from "@/server/public-booking";

export default async function LocationPage() {
  const { shop } = await loadBookingCatalog();
  const name = shop?.name ?? "Elias Beauty Salon";
  const address = shop?.address ?? "Addis Ababa, Ethiopia";
  return (
    <div className="flex flex-1 flex-col">
      <PhoneBar title="Elias" backHref="/book" />
      <div className="px-5">
        <h1 className="mt-2 text-[1.9rem] leading-tight font-semibold">Choose a location</h1>
        <div className="mt-4 flex gap-2">
          <span className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">Search on map</span>
          <span className="rounded-full bg-[#2a2a2a] px-4 py-2 text-sm text-white/80">Nearby</span>
        </div>
      </div>
      <div className="relative mt-4 flex-1">
        <MapArt />
        <div className="absolute inset-x-3 bottom-3 rounded-[1.4rem] bg-[#161616] p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-lg font-semibold">{name}</p>
              <p className="mt-1 text-sm text-[#f5c451]">{address}</p>
            </div>
            <p className="text-xs text-white/50">Addis</p>
          </div>
          <Link href="/book" className="mt-4 flex h-12 items-center justify-center rounded-full bg-white text-sm font-semibold text-black">
            Book Now
          </Link>
        </div>
      </div>
    </div>
  );
}

function MapArt() {
  return (
    <svg viewBox="0 0 400 520" className="h-full min-h-[420px] w-full bg-[#eceae4]" aria-hidden>
      <path d="M0 80 H400 M0 160 H400 M0 250 H400 M0 340 H400 M0 430 H400" stroke="#d5d1c8" strokeWidth="18" />
      <path d="M70 0 V520 M150 0 V520 M250 0 V520 M330 0 V520" stroke="#f7f6f2" strokeWidth="16" />
      <path d="M0 200 H400" stroke="#f3d27a" strokeWidth="10" />
      <circle cx="250" cy="250" r="10" fill="#f5a524" />
      <circle cx="250" cy="250" r="22" fill="#f5a524" opacity="0.25" />
      <g fill="#222">
        <circle cx="120" cy="120" r="5" />
        <circle cx="180" cy="300" r="5" />
        <circle cx="300" cy="160" r="5" />
        <circle cx="90" cy="380" r="5" />
      </g>
      <text x="168" y="210" fontSize="11" fill="#8a867c" fontFamily="sans-serif">
        ADDIS ABABA
      </text>
    </svg>
  );
}
