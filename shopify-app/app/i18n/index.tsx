import { createContext, useContext, type ReactNode } from "react";
import { en, fr, type MessageKey } from "./messages";

export type Locale = "fr" | "en";
export type { MessageKey };

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, fr };

/** Shopify passes ?locale=fr-FR to embedded apps; fall back on the browser's language. */
export function detectLocale(request: Request): Locale {
  const param = new URL(request.url).searchParams.get("locale") || "";
  if (param) return param.toLowerCase().startsWith("fr") ? "fr" : "en";
  const accept = request.headers.get("accept-language") || "";
  return accept.toLowerCase().startsWith("fr") ? "fr" : "en";
}

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionaries[locale][key] ?? en[key] ?? key;
  return vars ? template.replace(/\{(\w+)\}/g, (_, name: string) => (name in vars ? String(vars[name]) : `{${name}}`)) : template;
}

export function hasKey(key: string): key is MessageKey {
  return key in en;
}

const LocaleContext = createContext<Locale>("en");

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useT() {
  const locale = useContext(LocaleContext);
  return (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars);
}

export function formatPercent(locale: Locale, value: number, digits = 1): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "percent", maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(locale: Locale, value: number, digits = 0): string {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: digits }).format(Number.isFinite(value) ? value : 0);
}

export function formatDate(locale: Locale, value: string | Date | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium" }).format(new Date(value));
}

export function formatDateTime(locale: Locale, value: string | Date): string {
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
