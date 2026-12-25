"use client";

import { usePreferences } from "@/components/site-preferences";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { direction, useResource } from "@/lib/market";
import { coinQuantity, dateTime, type Profile, type Valuation } from "@/lib/profile";

function Profit({ value }: { value: string | null }) {
  const { money } = usePreferences();
  const sign = value === null ? null : Number(value);
  return <span className={`delta ${direction(sign)}`}>{sign !== null && sign > 0 ? "+" : ""}{money(value)}</span>;
}

export function Portfolio({ positions, trades, realizedPnl }: Pick<Profile, "positions" | "trades" | "realizedPnl">) {
  const { t, money, locale } = usePreferences();
  const quote = useResource<Valuation>("/portfolio/valuation");
  return (
    <>
      <Card className="profile-section positions-card">
        <div className="portfolio-heading">
          <h2>{t("Портфель")}</h2>
          <div className="portfolio-pnl"><span>{t("По открытым позициям")}{" "}<Profit value={quote.data?.unrealizedPnl ?? null} /></span><span>{t("По закрытым сделкам")}{" "}<Profit value={realizedPnl} /></span></div>
        </div>
        {positions.length ? <>
          {Boolean(quote.error) && <Notice tone="error" message={t("Рыночная оценка временно недоступна.")} retry={quote.reload} />}
          <Table className="positions-table">
            <TableHeader><TableRow><TableHead>{t("Актив")}</TableHead><TableHead>{t("Количество")}</TableHead><TableHead>{t("Средняя цена")}</TableHead><TableHead>{t("Стоимость")}</TableHead><TableHead>{t("Прибыль / убыток")}</TableHead></TableRow></TableHeader>
            <TableBody>{positions.map((position) => {
              const current = quote.data?.positions[position.coin_id];
              return <TableRow key={position.coin_id}>
                <TableCell><Link href={`/coins/${position.coin_id}`}><strong>{position.name}</strong> <span className="subtle">{position.symbol}</span></Link></TableCell>
                <TableCell>{coinQuantity(position.quantity, locale)}</TableCell>
                <TableCell>{money(position.average_price)}</TableCell>
                <TableCell>{money(current?.value ?? null)}</TableCell>
                <TableCell><Profit value={current?.unrealizedPnl ?? null} /></TableCell>
              </TableRow>;
            })}</TableBody>
          </Table>
        </> : <p className="subtle">{t("Открытых позиций пока нет.")}{" "}<Link className="text-primary underline" href="/#market">{t("Перейти к котировкам")}</Link></p>}
      </Card>
      <Card className="profile-section positions-card">
        <h2>{t("История сделок")}</h2>
        {trades.length ? <ul className="profile-list trade-history">{trades.map((trade) =>
          <li key={trade.id}>
            {trade.side === "buy" ? <ArrowDownLeft className="trade-direction" size={17} aria-hidden /> : <ArrowUpRight className="trade-direction" size={17} aria-hidden />}
            <div className="trade-description"><strong>{trade.side === "buy" ? t("Покупка") : t("Продажа")} {trade.symbol}</strong><span>{dateTime(trade.created_at, locale)}</span></div>
            <div className="trade-quantity"><strong>{coinQuantity(trade.quantity, locale)} {trade.symbol}</strong><span>{t("по")} {money(trade.price)}</span></div>
            <strong className="trade-total">{money(trade.total)}</strong>
            {trade.realized_pnl !== null && <div className="trade-profit"><Profit value={trade.realized_pnl} /></div>}
          </li>
        )}</ul> : <p className="subtle">{t("Сделок пока нет.")}</p>}
      </Card>
    </>
  );
}
