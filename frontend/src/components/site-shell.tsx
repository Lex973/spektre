"use client";

import { usePreferences } from "@/components/site-preferences";
import Link from "next/link";
import { Activity, ArrowUpRight, CircleUserRound, Coins } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Session, type User } from "@/lib/api";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

const siteLanguages = [{ value: "ru", label: "Русский", lang: "ru" }, { value: "en", label: "English", lang: "en" }] as const;
const currencies = ["USD", "EUR", "RUB"] as const;
const AccountContext = createContext<{
  user: User | null;
  setUser: (user: User | null) => void;
}>({ user: null, setUser: () => {} });

export const useAccount = () => useContext(AccountContext);

function Brand() {
  const { t, language } = usePreferences();
  return (
    <Link href="/" className="brand" aria-label={t("Спектр, главная")}>
      <span className="brand-mark"><Activity size={21} strokeWidth={2.6} aria-hidden /></span>
      <span>{language === "en" ? "spektr" : "спектр"}<span className="brand-dot">.</span></span>
    </Link>
  );
}

export function SiteShell({ children }: { children: ReactNode }) {
  const { t, currency, language, locale, preferredCurrency, setLanguage, setCurrency, ratePending, rateUnavailable, retryRates } = usePreferences();
  const currencyNames = new Intl.DisplayNames(locale, { type: "currency" });
  const currencyOptions = currencies.map((value) => ({ value, label: `${value} · ${currencyNames.of(value)}` }));
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api<Session>("/session", { signal: controller.signal }).then((session) => setUser(session.user)).catch(() => {});
    return () => controller.abort();
  }, []);

  return (
    <AccountContext.Provider value={{ user, setUser }}>
      <header className="site-header">
        <div className="site-width header-inner">
          <Brand />
          <nav className="main-nav" aria-label={t("Основная навигация")}>
            <Link href="/#market">{t("Рынок")}</Link>
            <Link href="/#news">{t("Новости")}</Link>
            <Link href="/#heatmap">{t("Тепловая карта")}</Link>
          </nav>
          <div className="display-settings" role="group" aria-label={t("Настройки отображения")}>
            <Select label={t("Язык сайта")} value={language} options={siteLanguages} onChange={setLanguage} triggerLabel={language.toUpperCase()} />
            <Select label={t("Валюта отображения")} value={preferredCurrency} options={currencyOptions} onChange={setCurrency} triggerLabel={preferredCurrency}
              icon={Coins} describedBy={ratePending || rateUnavailable ? "exchange-rate-status" : undefined} />
          </div>
          <div className="account-actions">
            {user ? (
              <Link href="/profile" className={buttonVariants({ variant: "outline" })}><CircleUserRound aria-hidden />{" "}{t("Профиль")}</Link>
            ) : (
              <>
                <Link href="/login" className={buttonVariants({ variant: "ghost" })}>{t("Войти")}</Link>
                <Link href="/register" className={buttonVariants()}>{t("Регистрация")}{" "}<ArrowUpRight aria-hidden /></Link>
              </>
            )}
          </div>
        </div>
      </header>
      {(ratePending || rateUnavailable) && <div className="site-width exchange-rate-status">
        <p id="exchange-rate-status" role="status">{t(rateUnavailable ? "Курс недоступен. Цены показаны в USD." : "Загружаем курс, пока показаны USD.")}</p>
        {rateUnavailable && <button type="button" onClick={retryRates}>{t("Повторить")}</button>}
      </div>}
      {children}
      <footer className="site-footer">
        <div className="site-width footer-inner">
          <Brand />
          <p>{t("Учебная криптобиржа")} · {t("Котировки в")} {currency} · {t("Обновление 26.12")}</p>
          <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">{t("Данные CoinGecko")}{" "}<ArrowUpRight size={14} aria-hidden /></a>
        </div>
      </footer>
    </AccountContext.Provider>
  );
}
