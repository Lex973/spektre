"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { CoinIcon, DataError, Delta } from "@/components/market-ui";
import { PriceChart } from "@/components/market-charts";
import { TradeForm, TradeGuest } from "@/components/trade-form";
import { FavoriteButton } from "@/components/favorite-button";
import { useAccount } from "@/components/site-shell";
import { ApiError, errorMessage } from "@/lib/api";
import { money, useResource, type Coin, type QuotePoint } from "@/lib/market";

const periods = [{ days: 1, title: "24 часа" }, { days: 7, title: "7 дней" }, { days: 30, title: "30 дней" }];

export function CoinPage({ id }: { id: string }) {
  const { user } = useAccount();
  const [days, setDays] = useState(1);
  const asset = useResource<{ coin: Coin; demo: boolean }>(`/coins/${encodeURIComponent(id)}`);
  const chart = useResource<{ points: QuotePoint[] }>(`/coins/${encodeURIComponent(id)}/chart?days=${days}`);
  const coin = asset.data?.coin;
  const missing = asset.error instanceof ApiError && asset.error.status === 404;

  return (
    <main className="site-width page-space coin-page">
      <Link href="/#market" className="back-link"><ArrowLeft size={17} aria-hidden /> К рынку</Link>
      {missing ? <h1>Монета не найдена</h1> : asset.error ? <DataError message={errorMessage(asset.error)} retry={asset.reload} /> : !coin ? (
        <LoadingIndicator label="Загружаем данные монеты…" className="min-h-40" />
      ) : (
        <>
          <div className="coin-heading">
            <CoinIcon coin={coin} large />
            <div><div className="coin-title"><h1>{coin.name}</h1><span>{coin.symbol}</span></div><p>Цена и динамика в USD</p></div>
            <div className="coin-heading-actions">{asset.data?.demo && <Badge variant="outline">Демо-режим</Badge>}{user && <FavoriteButton key={id} id={id} />}</div>
          </div>
          <div className="coin-layout">
            <Card className="coin-chart-card">
              <div className="coin-chart-head">
                <div><span>Текущая цена</span><div className="coin-price"><strong>{money(coin.price)}</strong><Delta value={coin.change} /></div></div>
                <div className="periods" aria-label="Период графика">{periods.map((period) => <Button key={period.days} size="sm" variant={days === period.days ? "secondary" : "ghost"} onClick={() => setDays(period.days)} aria-pressed={days === period.days}>{period.title}</Button>)}</div>
              </div>
              {chart.error ? <DataError message={errorMessage(chart.error)} retry={chart.reload} /> : !chart.data ? <LoadingIndicator label="Загружаем график…" className="min-h-72" /> : chart.data.points.length ? <PriceChart points={chart.data.points} days={days} /> : <p className="empty-state">За этот период данных нет.</p>}
            </Card>
            <div className="coin-sidebar">
            <Card className="coin-metrics">
              <h2>Показатели</h2>
              <dl><div><dt>Капитализация</dt><dd>{money(coin.marketCap, true)}</dd></div><div><dt>Объём за 24 часа</dt><dd>{money(coin.volume, true)}</dd></div><div><dt>Место на рынке</dt><dd>{coin.rank ? `#${coin.rank}` : "—"}</dd></div><div><dt>Изменение за 24 часа</dt><dd><Delta value={coin.change} /></dd></div></dl>
            </Card>
            {user ? <TradeForm key={coin.id} coin={coin} /> : <TradeGuest />}
            </div>
          </div>
        </>
      )}
    </main>
  );
}
