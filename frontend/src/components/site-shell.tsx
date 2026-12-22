"use client";

import Link from "next/link";
import { Activity, ArrowUpRight, CircleUserRound } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Session, type User } from "@/lib/api";
import { buttonVariants } from "@/components/ui/button";

const AccountContext = createContext<{
  user: User | null;
  setUser: (user: User | null) => void;
}>({ user: null, setUser: () => {} });

export const useAccount = () => useContext(AccountContext);

function Brand() {
  return (
    <Link href="/" className="brand" aria-label="Спектр, главная">
      <span className="brand-mark"><Activity size={21} strokeWidth={2.6} aria-hidden /></span>
      <span>спектр<span className="brand-dot">.</span></span>
    </Link>
  );
}

export function SiteShell({ children }: { children: ReactNode }) {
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
          <nav className="main-nav" aria-label="Основная навигация">
            <Link href="/#market">Рынок</Link>
            <Link href="/#news">Новости</Link>
            <Link href="/#heatmap">Тепловая карта</Link>
          </nav>
          <div className="account-actions">
            {user ? (
              <Link href="/profile" className={buttonVariants({ variant: "outline" })}><CircleUserRound aria-hidden /> Профиль</Link>
            ) : (
              <>
                <Link href="/login" className={buttonVariants({ variant: "ghost" })}>Войти</Link>
                <Link href="/register" className={buttonVariants()}>Регистрация <ArrowUpRight aria-hidden /></Link>
              </>
            )}
          </div>
        </div>
      </header>
      {children}
      <footer className="site-footer">
        <div className="site-width footer-inner">
          <Brand />
          <p>Учебная криптобиржа · Котировки в USD</p>
          <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Данные CoinGecko <ArrowUpRight size={14} aria-hidden /></a>
        </div>
      </footer>
    </AccountContext.Provider>
  );
}
