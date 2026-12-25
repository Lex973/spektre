"use client";

import { usePreferences } from "@/components/site-preferences";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, LogOut, Pencil, Plus, Star, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Notice, type NoticeTone } from "@/components/ui/notice";
import { useAccount } from "@/components/site-shell";
import { Portfolio } from "@/components/portfolio";
import { ProfileEditForm } from "@/components/profile-edit-form";
import { DataError } from "@/components/market-ui";
import { ApiError, errorMessage, mutate } from "@/lib/api";
import { useResource } from "@/lib/market";
import { dateTime, rubles, topUpLabel, type Profile, type TopUp } from "@/lib/profile";

function topUpNotice(status: TopUp["status"]): { text: string; tone: NoticeTone } {
  if (status === "succeeded") return { text: "Пополнение зачислено.", tone: "success" };
  if (status === "canceled") return { text: "Пополнение отменено.", tone: "error" };
  return { text: topUpLabel[status], tone: "info" };
}

export function ProfilePage({ returning }: { returning?: string }) {
  const { t, money, locale, language, currency } = usePreferences();
  const router = useRouter();
  const { user, setUser } = useAccount();
  const { data: profile, error, reload } = useResource<Profile>("/profile");
  const profileUser = profile?.user ?? user;
  const [notice, setNotice] = useState<{ text: string; tone: NoticeTone }>();
  const [busy, setBusy] = useState<string>();
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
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

  function closeEditor() {
    setEditing(false);
    editButton.current?.focus();
  }

  return (
    <main className="site-width page-space profile-page">
      <div className="profile-heading">
        <div><h1>{t("Мой профиль")}</h1>{profileUser && <p className="subtle">{profileUser.name} · {profileUser.email}</p>}</div>
        {profileUser && <div className="profile-heading-actions">
          <Button ref={editButton} variant="outline" aria-expanded={editing} aria-controls={editing ? "profile-editor" : undefined} onClick={() => setEditing(true)}><Pencil aria-hidden />{t("Редактировать профиль")}</Button>
          <Button variant="outline" onClick={logout}><LogOut aria-hidden />{t("Выйти")}</Button>
        </div>}
      </div>
      {notice && <Notice message={notice.text} tone={notice.tone} dismiss={() => setNotice(undefined)} />}
      {Boolean(error) && !(error instanceof ApiError && error.status === 401) && <DataError message={t(errorMessage(error))} retry={reload} />}
      {editing && profileUser && <ProfileEditForm key={profileUser.id} user={profileUser} onCancel={closeEditor}
        onExpired={() => { setUser(null); router.replace("/login"); }}
        onSaved={(saved) => {
          setUser(saved);
          setNotice({ text: "Профиль обновлён.", tone: "success" });
          reload();
          closeEditor();
        }} />}
      {!profile && !error && <LoadingIndicator label={t("Загружаем профиль…")} className="min-h-52" />}
      {profile && <>
        <div className="profile-overview">
          <Card className="wallet-card">
            <Wallet size={24} aria-hidden />
            <p>{t("Виртуальный баланс")}</p><strong data-testid="balance">{money(profile.balance)}</strong>
            <span>{currency === "USD" ? t("Виртуальные USD") : `${t("Эквивалент в")} ${currency}`}</span>
          </Card>
          <Card className="profile-section">
            <h2>{t("Пополнить баланс")}</h2>
            <p className="subtle">{t("Выберите пакет. Оплата тестовая, списания не будет.")}</p>
            {profile.paymentDemo && <Badge variant="outline" className="self-start">{t("Локальная демонстрация оплаты")}</Badge>}
            <div className="package-grid">
              {profile.packages.map((amount) => <Button key={amount} variant="outline" onClick={() => startTopUp(amount)} disabled={busy !== undefined}><span><strong>{rubles(amount, locale)}</strong><small>+{money(amount)} {t("на баланс")}</small></span><Plus size={17} aria-hidden /></Button>)}
            </div>
          </Card>
        </div>
        <div className="profile-overview">
          <Card className="profile-section">
            <h2>{t("Избранное")}</h2>
            {profile.favorites.length ? <ul className="profile-list">{profile.favorites.map((asset) =>
              <li key={asset.coin_id}><Link href={`/coins/${asset.coin_id}`}><strong>{asset.name}</strong> <span>{asset.symbol}</span></Link><Button variant="ghost" size="icon-sm" aria-label={language === "en" ? `Remove ${asset.name} from favorites` : `Убрать ${asset.name} из избранного`} onClick={() => removeFavorite(asset.coin_id)}><Star className="fill-current text-primary" aria-hidden /></Button></li>
            )}</ul> : <p className="subtle">{t("Добавьте актив в избранное на его странице.")}</p>}
          </Card>
          <Card className="profile-section">
            <h2>{t("История пополнений")}</h2>
            {profile.topups.length ? <ul className="profile-list payments-list">{profile.topups.map((payment) => (
              <li key={payment.id}>
                <ArrowDownLeft size={17} aria-hidden />
                <div><strong>{money(payment.package)}</strong><span>{dateTime(payment.createdAt, locale)}</span></div>
                <span className="payment-status">{t(topUpLabel[payment.status])}</span>
                {payment.status === "pending" && <div className="payment-actions">
                  {payment.confirmationUrl && <a className={buttonVariants({ variant: "ghost", size: "sm" })} href={payment.confirmationUrl} aria-label={t("Открыть оплату")}><ArrowUpRight aria-hidden /></a>}
                  <Button size="sm" variant="outline" onClick={() => checkTopUp(payment.id)} disabled={busy !== undefined}>{t("Проверить")}</Button>
                </div>}
              </li>
            ))}</ul> : <p className="subtle">{t("Пополнений пока нет.")}</p>}
          </Card>
        </div>
        <Portfolio positions={profile.positions} trades={profile.trades} realizedPnl={profile.realizedPnl} />
      </>}
    </main>
  );
}
