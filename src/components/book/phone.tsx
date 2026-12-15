import Link from "next/link";
import type { ReactNode } from "react";

export function Phone({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-[#d5d5da] px-3 py-6 text-white sm:px-6 sm:py-10">
      <div className="relative mx-auto flex h-[min(860px,100dvh)] w-full max-w-[400px] flex-col overflow-hidden rounded-[2.2rem] bg-[#111111] shadow-[0_28px_70px_rgba(0,0,0,0.28)]">
        {children}
      </div>
    </div>
  );
}

export function PhoneBar({ title, backHref }: { title: string; backHref?: string }) {
  return (
    <div className="flex items-center justify-between px-4 pt-5 pb-2">
      {backHref ? (
        <Link href={backHref} aria-label="Back" className="grid h-9 w-9 place-items-center rounded-full text-lg">
          ←
        </Link>
      ) : (
        <span className="w-9" />
      )}
      <p className="text-[11px] font-semibold uppercase tracking-[0.32em]">{title}</p>
      <span className="grid h-9 w-9 place-items-center text-lg tracking-widest">···</span>
    </div>
  );
}
