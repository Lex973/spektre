"use client";

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { money, percent, useResource } from "@/lib/market";
import { english } from "@/lib/translations";

type Language = "ru" | "en";
type Currency = "USD" | "EUR" | "RUB";
const key = "spektre.preferences";
const defaults = "ru:USD";
let unsavedPreference: string | undefined;

function read() {
  if (unsavedPreference !== undefined) return unsavedPreference;
  try { return window.localStorage.getItem(key) ?? defaults; }
  catch { return defaults; }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(key, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(key, callback);
  };
}

function save(language: Language, currency: Currency) {
  const preference = `${language}:${currency}`;
  try {
    window.localStorage.setItem(key, preference);
    unsavedPreference = undefined;
  } catch {
    unsavedPreference = preference;
  }
  window.dispatchEvent(new Event(key));
}

type Preferences = {
  language: Language;
  locale: string;
  currency: Currency;
  rate: number;
  preferredCurrency: Currency;
  ratePending: boolean;
  rateUnavailable: boolean;
  retryRates: () => void;
  setLanguage: (language: Language) => void;
  setCurrency: (currency: Currency) => void;
  t: (text: string) => string;
  money: (value: number | string | null, compact?: boolean) => string;
  percent: (value: number | null, signed?: boolean) => string;
};

const PreferencesContext = createContext<Preferences | null>(null);

export function SitePreferences({ children }: { children: ReactNode }) {
  const [storedLanguage, storedCurrency] = useSyncExternalStore(subscribe, read, () => defaults).split(":");
  const language = storedLanguage === "en" ? "en" : "ru";
  const locale = language === "en" ? "en-US" : "ru-RU";
  const preferredCurrency = storedCurrency === "EUR" || storedCurrency === "RUB" ? storedCurrency : "USD";
  const needsRate = preferredCurrency !== "USD";
  const rates = useResource<Partial<Record<Currency, number>>>(needsRate ? "/exchange-rates" : null);
  const availableRate = rates.data?.[preferredCurrency];
  const rate = typeof availableRate === "number" && Number.isFinite(availableRate) && availableRate > 0 ? availableRate : undefined;
  const currency = rate === undefined ? "USD" : preferredCurrency;
  const t = language === "en" ? (text: string) => english.get(text) ?? text : (text: string) => text;

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  return <PreferencesContext.Provider value={{
    language, locale, currency, rate: rate ?? 1, preferredCurrency, t,
    ratePending: needsRate && rates.pending,
    rateUnavailable: needsRate && !rates.pending && rate === undefined,
    retryRates: rates.reload,
    setLanguage: (next) => save(next, preferredCurrency),
    setCurrency: (next) => save(language, next),
    money: (value, compact) => money(value, compact, locale, currency, rate ?? 1),
    percent: (value, signed) => percent(value, signed, locale),
  }}>
    <title>{language === "en" ? "Spektr — Cryptocurrency market" : "Спектр — рынок криптовалют"}</title>
    {children}
  </PreferencesContext.Provider>;
}

export function usePreferences() {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error("Site preferences provider is missing");
  return preferences;
}
