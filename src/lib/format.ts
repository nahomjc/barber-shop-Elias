import type { Lang } from "./ethiopian-time";

export function formatMoney(amount: number, lang: Lang): string {
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return lang === "am" ? `${text} ብር` : `${text} ETB`;
}

export function formatDuration(minutes: number, lang: Lang): string {
  return lang === "am" ? `${minutes} ደቂቃ` : `${minutes} min`;
}

export function serviceButtonLabel(
  name: string,
  price: number,
  durationMin: number,
  lang: Lang,
  selected: boolean,
): string {
  const mark = selected ? "✓ " : "";
  return `${mark}${name} · ${formatMoney(price, lang)} · ${formatDuration(durationMin, lang)}`;
}
