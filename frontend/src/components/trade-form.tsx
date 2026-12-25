"use client";

import { usePreferences } from "@/components/site-preferences";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { LoadingMark } from "@/components/ui/loading-indicator";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { errorMessage, mutate } from "@/lib/api";
import { useResource, type Coin } from "@/lib/market";
import { coinQuantity, type Profile, type Trade } from "@/lib/profile";

export function TradeGuest() {
  const { t } = usePreferences();
  return (
    <Card className="coin-metrics trade-card">
      <h2>{t("Учебная торговля")}</h2>
      <p className="subtle">{t("Войдите, чтобы покупать и продавать монеты с виртуального баланса.")}</p>
      <Link href="/login" className={buttonVariants({ variant: "outline" })}>{t("Войти для торговли")}</Link>
    </Card>
  );
}

export function TradeForm({ coin }: { coin: Coin }) {
  const { t, money, locale } = usePreferences();
  const { data: profile, reload } = useResource<Profile>("/profile");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [quantity, setQuantity] = useState("");
  const [notice, setNotice] = useState<{ text: string; trade?: Trade; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const request = useRef<{ order: string; key: string } | null>(null);
  const holding = profile?.positions.find((position) => position.coin_id === coin.id);
  const buying = side === "buy";
  const decimal = quantity.trim().replace(",", ".");
  const estimate = coin.price !== null && decimal && Number(decimal) > 0 ? money(Number(decimal) * coin.price) : "—";

  function changeSide(next: "buy" | "sell") {
    setSide(next);
    setNotice(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,12})?$/.test(decimal) || Number(decimal) <= 0) {
      setNotice({ text: "Укажите количество больше нуля, до 12 знаков после запятой.", error: true });
      return;
    }
    const order = `${coin.id}:${side}:${decimal}`;
    setNotice(undefined);
    setBusy(true);
    try {
      if (request.current?.order !== order) request.current = { order, key: crypto.randomUUID() };
      const { trade } = await mutate<{ trade: Trade; balance: string }>("/trades", { coin: coin.id, side, quantity: decimal, requestId: request.current.key });
      setNotice({
        text: buying ? "Покупка выполнена." : "Продажа выполнена.",
        trade,
      });
      setQuantity("");
      request.current = null;
      reload();
    } catch (failure) {
      setNotice({ text: errorMessage(failure), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="coin-metrics trade-card">
      <h2>{t("Учебная торговля")}</h2>
      <div className="trade-switch" aria-label={t("Тип сделки")}>
        <Button type="button" disabled={busy} aria-pressed={buying} onClick={() => changeSide("buy")} variant={buying ? "default" : "outline"}><ArrowDownLeft aria-hidden />{" "}{t("Купить")}</Button>
        <Button type="button" disabled={busy} aria-pressed={!buying} onClick={() => changeSide("sell")} variant={!buying ? "default" : "outline"}><ArrowUpRight aria-hidden />{" "}{t("Продать")}</Button>
      </div>
      <p className="subtle">{buying ? `${t("Баланс")} ${profile ? money(profile.balance) : "—"}` : `${t("В портфеле")} ${holding ? coinQuantity(holding.quantity, locale) : "0"} ${coin.symbol}`}</p>
      <form className="trade-fields" onSubmit={submit}>
        <Label htmlFor="trade-quantity">{t("Количество")} {coin.symbol}</Label>
        <Input id="trade-quantity" inputMode="decimal" placeholder={locale === "ru-RU" ? "0,00" : "0.00"} value={quantity} maxLength={24} onChange={(event) => setQuantity(event.target.value)} required disabled={busy} />
        <p className="subtle">{t("Ориентировочная сумма")}{" "}<strong>{estimate}</strong></p>
        <Button type="submit" disabled={busy || coin.price === null || !profile}>{busy ? t("Выполняем…") : buying ? t("Подтвердить покупку") : t("Подтвердить продажу")}{busy && <LoadingMark />}</Button>
      </form>
      {notice && <Notice tone={notice.error ? "error" : "success"} message={notice.text} detail={notice.trade && `${coinQuantity(notice.trade.quantity, locale)} ${notice.trade.symbol} · ${money(notice.trade.total)}`} dismiss={notice.error ? undefined : () => setNotice(undefined)} />}
    </Card>
  );
}
