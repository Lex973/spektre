"use client";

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
import { money, useResource, type Coin } from "@/lib/market";
import { coinQuantity, type Profile, type Trade } from "@/lib/profile";

export function TradeGuest() {
  return (
    <Card className="coin-metrics trade-card">
      <h2>Учебная торговля</h2>
      <p className="subtle">Войдите, чтобы покупать и продавать монеты с виртуального баланса.</p>
      <Link href="/login" className={buttonVariants({ variant: "outline" })}>Войти для торговли</Link>
    </Card>
  );
}

export function TradeForm({ coin }: { coin: Coin }) {
  const { data: profile, reload } = useResource<Profile>("/profile");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [quantity, setQuantity] = useState("");
  const [notice, setNotice] = useState<{ text: string; detail?: string; error?: boolean }>();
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
        detail: `${coinQuantity(trade.quantity)} ${trade.symbol} · ${money(trade.total)}`,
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
      <h2>Учебная торговля</h2>
      <div className="trade-switch" aria-label="Тип сделки">
        <Button type="button" disabled={busy} aria-pressed={buying} onClick={() => changeSide("buy")} variant={buying ? "default" : "outline"}><ArrowDownLeft aria-hidden /> Купить</Button>
        <Button type="button" disabled={busy} aria-pressed={!buying} onClick={() => changeSide("sell")} variant={!buying ? "default" : "outline"}><ArrowUpRight aria-hidden /> Продать</Button>
      </div>
      <p className="subtle">{buying ? `Баланс ${profile ? money(profile.balance) : "—"}` : `В портфеле ${holding ? coinQuantity(holding.quantity) : "0"} ${coin.symbol}`}</p>
      <form className="trade-fields" onSubmit={submit}>
        <Label htmlFor="trade-quantity">Количество {coin.symbol}</Label>
        <Input id="trade-quantity" inputMode="decimal" placeholder="0,00" value={quantity} maxLength={24} onChange={(event) => setQuantity(event.target.value)} required disabled={busy} />
        <p className="subtle">Ориентировочная сумма <strong>{estimate}</strong></p>
        <Button type="submit" disabled={busy || coin.price === null || !profile}>{busy ? "Выполняем…" : buying ? "Подтвердить покупку" : "Подтвердить продажу"}{busy && <LoadingMark />}</Button>
      </form>
      {notice && <Notice tone={notice.error ? "error" : "success"} message={notice.text} detail={notice.detail} dismiss={notice.error ? undefined : () => setNotice(undefined)} />}
    </Card>
  );
}
