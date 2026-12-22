"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, LogOut, Plus, Star, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Notice, type NoticeTone } from "@/components/ui/notice";
import { useAccount } from "@/components/site-shell";
import { Portfolio } from "@/components/portfolio";
import { DataError } from "@/components/market-ui";
import { ApiError, errorMessage, mutate } from "@/lib/api";
import { money, useResource } from "@/lib/market";
import { dateTime, rubles, topUpLabel, type Profile, type TopUp } from "@/lib/profile";

function topUpNotice(status: TopUp["status"]): { text: string; tone: NoticeTone } {
  if (status === "succeeded") return { text: "Пополнение зачислено.", tone: "success" };
  if (status === "canceled") return { text: "Пополнение отменено.", tone: "error" };
  return { text: topUpLabel[status], tone: "info" };
}

export function ProfilePage({ returning }: { returning?: string }) {
  const router = useRouter();
  const { setUser } = useAccount();
  const { data: profile, error, reload } = useResource<Profile>("/profile");
  const [notice, setNotice] = useState<{ text: string; tone: NoticeTone }>();
  const [busy, setBusy] = useState<string>();
  const request = useRef<{ package: number; key: string } | null>(null);
  const handled = useRef<string | null>(null);
  const reloadRef = useRef(reload);

  useEffect(() => { reloadRef.current = reload; }, [reload]);
  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) router.replace("/login");
  }, [error, router]);

  useEffect(() => {
    if (!returning || handled.current === returning) return;
    handled.current = returning;
    mutate<TopUp>(`/topups/${encodeURIComponent(returning)}/check`)
      .then(({ status }) => {
        setNotice(topUpNotice(status));
        reloadRef.current();
      })
      .catch((failure) => {
        if (failure instanceof ApiError && failure.status === 401) router.replace("/login");
        else setNotice({ text: errorMessage(failure), tone: "error" });
      });
  }, [returning, router]);

  async function logout() {
    try {
      await mutate("/logout");
      setUser(null);
      router.replace("/login");
    } catch (failure) {
      setNotice({ text: errorMessage(failure), tone: "error" });
    }
  }

  async function startTopUp(amount: number) {
    setBusy("package");
    setNotice(undefined);
    try {
      if (request.current?.package !== amount) request.current = { package: amount, key: crypto.randomUUID() };
      const payment = await mutate<TopUp>("/topups", { package: amount, requestId: request.current.key });
      if (payment.confirmationUrl && payment.status === "pending") window.location.assign(payment.confirmationUrl);
      else {
        request.current = null;
        reload();
      }
    } catch (failure) {
      setNotice({ text: errorMessage(failure), tone: "error" });
    } finally {
      setBusy(undefined);
    }
  }

  async function checkTopUp(id: string) {
    setBusy(id);
    try {
      const payment = await mutate<TopUp>(`/topups/${id}/check`);
      setNotice(topUpNotice(payment.status));
      reload();
    } catch (failure) {
      setNotice({ text: errorMessage(failure), tone: "error" });
    } finally {
      setBusy(undefined);
    }
  }

  async function removeFavorite(id: string) {
    try {
      await mutate(`/favorites/${encodeURIComponent(id)}`, {}, "DELETE");
      reload();
    } catch (failure) {
      setNotice({ text: errorMessage(failure), tone: "error" });
    }
  }

  return (
    <main className="site-width page-space profile-page">
      <div className="profile-heading"><div><h1>Мой профиль</h1>{profile && <p className="subtle">{profile.user.name} · {profile.user.email}</p>}</div>{profile && <Button variant="outline" onClick={logout}><LogOut aria-hidden /> Выйти</Button>}</div>
      {notice && <Notice message={notice.text} tone={notice.tone} dismiss={() => setNotice(undefined)} />}
      {Boolean(error) && !(error instanceof ApiError && error.status === 401) && <DataError message={errorMessage(error)} retry={reload} />}
      {!profile && !error && <LoadingIndicator label="Загружаем профиль…" className="min-h-52" />}
      {profile && <>
        <div className="profile-overview">
          <Card className="wallet-card">
            <Wallet size={24} aria-hidden />
            <p>Виртуальный баланс</p><strong data-testid="balance">{money(profile.balance)}</strong>
            <span>Виртуальные USD</span>
          </Card>
          <Card className="profile-section">
            <h2>Пополнить баланс</h2>
            <p className="subtle">Выберите пакет. Оплата тестовая, списания не будет.</p>
            {profile.paymentDemo && <Badge variant="outline" className="self-start">Локальная демонстрация оплаты</Badge>}
            <div className="package-grid">
              {profile.packages.map((amount) => <Button key={amount} variant="outline" onClick={() => startTopUp(amount)} disabled={busy !== undefined}><span><strong>{rubles(amount)}</strong><small>+{money(amount)} на баланс</small></span><Plus size={17} aria-hidden /></Button>)}
            </div>
          </Card>
        </div>
        <div className="profile-overview">
          <Card className="profile-section">
            <h2>Избранное</h2>
            {profile.favorites.length ? <ul className="profile-list">{profile.favorites.map((asset) =>
              <li key={asset.coin_id}><Link href={`/coins/${asset.coin_id}`}><strong>{asset.name}</strong> <span>{asset.symbol}</span></Link><Button variant="ghost" size="icon-sm" aria-label={`Убрать ${asset.name} из избранного`} onClick={() => removeFavorite(asset.coin_id)}><Star className="fill-current text-primary" aria-hidden /></Button></li>
            )}</ul> : <p className="subtle">Добавьте актив в избранное на его странице.</p>}
          </Card>
          <Card className="profile-section">
            <h2>История пополнений</h2>
            {profile.topups.length ? <ul className="profile-list payments-list">{profile.topups.map((payment) => (
              <li key={payment.id}>
                <ArrowDownLeft size={17} aria-hidden />
                <div><strong>{money(payment.package)}</strong><span>{dateTime(payment.createdAt)}</span></div>
                <span className="payment-status">{topUpLabel[payment.status]}</span>
                {payment.status === "pending" && <div className="payment-actions">
                  {payment.confirmationUrl && <a className={buttonVariants({ variant: "ghost", size: "sm" })} href={payment.confirmationUrl} aria-label="Открыть оплату"><ArrowUpRight aria-hidden /></a>}
                  <Button size="sm" variant="outline" onClick={() => checkTopUp(payment.id)} disabled={busy !== undefined}>Проверить</Button>
                </div>}
              </li>
            ))}</ul> : <p className="subtle">Пополнений пока нет.</p>}
          </Card>
        </div>
        <Portfolio positions={profile.positions} trades={profile.trades} realizedPnl={profile.realizedPnl} />
      </>}
    </main>
  );
}
