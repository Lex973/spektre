"use client";

import { usePreferences } from "@/components/site-preferences";
import { useId } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis } from "recharts";
import { direction, type Coin, type QuotePoint } from "@/lib/market";

export function Sparkline({ values, up, hero = false }: { values: number[]; up: boolean; hero?: boolean }) {
  const gradient = useId();
  if (values.length < 2) return null;
  const stroke = hero ? "var(--primary)" : up ? "var(--gain)" : "var(--loss)";

  return (
    <div className={hero ? "hero-plot" : "sparkline"} aria-hidden>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart accessibilityLayer={false} data={values.map((price) => ({ price }))} margin={{ left: 0, right: 0, top: 3, bottom: 1 }}>
          <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1"><stop offset="2%" stopColor={stroke} stopOpacity={hero ? 0.43 : 0.23} /><stop offset="100%" stopColor={stroke} stopOpacity={0.01} /></linearGradient></defs>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Area dataKey="price" type="monotone" stroke={stroke} strokeWidth={hero ? 1.8 : 1.4} fill={`url(#${gradient})`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PriceChart({ points, days }: { points: QuotePoint[]; days: number }) {
  const { t, money, locale, currency, rate } = usePreferences();
  const gradient = useId();
  const clock = new Intl.DateTimeFormat(locale, days === 1 ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });
  const prices = points.map((point) => point.price * rate).filter(Number.isFinite);
  const span = prices.length ? Math.max(...prices) - Math.min(...prices) : 0;
  const digits = span > 0 ? Math.min(8, Math.max(2, Math.ceil(-Math.log10(span / 4)))) : 2;
  const axisMoney = new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: digits, minimumFractionDigits: digits });

  return (
    <div className="coin-plot" role="group" aria-label={`${t("График цены")} · ${currency}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={points} margin={{ top: 14, right: 4, bottom: 6, left: 4 }}>
          <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity={0.32} /><stop offset="100%" stopColor="var(--primary)" stopOpacity={0} /></linearGradient></defs>
          <XAxis dataKey="timestamp" minTickGap={45} tickFormatter={(value) => clock.format(value)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
          <YAxis orientation="right" mirror width={0} tickMargin={6} domain={["auto", "auto"]} tickFormatter={(value) => axisMoney.format(Number(value) * rate)} tick={{ fontSize: 11, fill: "var(--muted-foreground)", stroke: "var(--card)", strokeWidth: 3, paintOrder: "stroke" }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(value) => [money(Number(value)), t("Цена")]} labelFormatter={(value) => clock.format(Number(value))} contentStyle={{ borderRadius: 6, borderColor: "var(--border)", backgroundColor: "var(--popover)", color: "var(--popover-foreground)" }} />
          <Area dataKey="price" type="monotone" stroke="var(--primary)" strokeWidth={2} fill={`url(#${gradient})`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

type Tile = { x: number; y: number; width: number; height: number; depth: number; name?: string; id?: string; change?: number | null };

function HeatTile({ x, y, width, height, depth, name, id, change = null }: Tile) {
  const { percent } = usePreferences();
  if (depth !== 1 || !id || !name || width < 19 || height < 14) return null;
  const palette = { positive: ["var(--gain-surface)", "var(--gain)"], negative: ["var(--loss-surface)", "var(--loss)"], neutral: ["var(--muted)", "var(--muted-foreground)"] };
  const [fill, ink] = palette[direction(change)];
  const large = width >= 125 && height >= 54;
  const fontSize = large ? 19 : width >= 52 && height >= 23 ? 12 : 9;
  const characters = Array.from(name);
  const capacity = Math.floor((width - 10) / fontSize);
  const label = characters.length <= capacity ? name : characters.slice(0, Math.min(capacity, 2)).join("");
  const movement = percent(change);
  const movementSize = large ? 13 : 10;
  const showMovement = height >= 54 && movement.length * movementSize <= width - 10;
  const centerX = x + width / 2;
  const centerY = y + height / 2;

  return (
    <a href={`/coins/${id}`} aria-label={`${name} ${movement}`}>
      <title>{name} {movement}</title>
      <rect x={x + 2} y={y + 2} width={width - 4} height={height - 4} rx={Math.min(7, (height - 4) / 3)} fill={fill} />
      <text x={centerX} y={centerY - (showMovement ? 9 : 0)} dominantBaseline="central" textAnchor="middle" fill={ink} fontSize={fontSize} fontWeight={600}>{label}</text>
      {showMovement && <text x={centerX} y={centerY + 12} dominantBaseline="central" textAnchor="middle" fill={ink} fontSize={movementSize}>{movement}</text>}
    </a>
  );
}

export function MarketHeatmap({ coins }: { coins: Coin[] }) {
  const { t } = usePreferences();
  const data = coins.filter((coin) => (coin.marketCap ?? 0) > 0).slice(0, 18)
    .map((coin) => ({ size: coin.marketCap ?? 0, name: coin.symbol, id: coin.id, change: coin.change }));
  if (!data.length) return <p className="empty-state">{t("Пока нет данных для карты.")}</p>;

  return (
    <div className="heat-plot">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <Treemap data={data} dataKey="size" content={<HeatTile x={0} y={0} width={0} height={0} depth={0} />} isAnimationActive={false} />
      </ResponsiveContainer>
    </div>
  );
}
