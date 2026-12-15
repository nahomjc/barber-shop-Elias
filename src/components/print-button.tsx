"use client";

export function PrintButton() {
  return (
    <button className="rounded-lg border border-border px-4 py-2 text-sm" type="button" onClick={() => window.print()}>
      Print
    </button>
  );
}
