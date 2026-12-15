import am from "../../locales/am.json";
import en from "../../locales/en.json";
import type { Lang } from "./ethiopian-time";

const dictionaries = { am, en } as const;

export type MessageKey = keyof typeof en;

export function t(lang: Lang, key: MessageKey, vars?: Record<string, string | number>): string {
  const primary = dictionaries[lang][key] as string | undefined;
  let text = primary || dictionaries.en[key] || key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}
