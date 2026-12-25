import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export type Coin = {
  id: string;
  name: string;
  symbol: string;
  rank: number | null;
  price: number | null;
  change: number | null;
  marketCap: number | null;
  volume: number | null;
  sparkline: number[];
  image: string | null;
  updatedAt: string | null;
};

export type Market = {
  summary: { marketCap: number | null; volume: number | null; btcDominance: number | null; change: number | null };
  coins: Coin[];
  demo: boolean;
};

export type Article = { title: string; url: string; source: string; publishedAt: string | null };
export type QuotePoint = { timestamp: number; price: number };

export function money(value: number | string | null, compact = false, locale = "ru-RU", currency = "USD", rate = 1) {
  if (value === null || !Number.isFinite(Number(value))) return "—";
  const amount = Number(value) * rate;
  return new Intl.NumberFormat(locale, {
    style: "currency", currency,
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: compact ? 2 : Math.abs(amount) < 1 ? 8 : 2,
    minimumFractionDigits: compact ? 0 : 2,
  }).format(amount);
}

export function percent(value: number | null, signed = true, locale = "ru-RU") {
  if (value === null) return "—";
  const sign = signed && value > 0 ? "+" : "";
  return `${sign}${new Intl.NumberFormat(locale, { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)}%`;
}

export function direction(value: number | null) {
  return value == null || value === 0 ? "neutral" : value > 0 ? "positive" : "negative";
}

export function useResource<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: unknown }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ path, data });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ path, error });
    });
    return () => controller.abort();
  }, [path, attempt]);

  return {
    data: result?.path === path ? result.data : undefined,
    error: result?.path === path ? result.error : undefined,
    pending: path !== null && result?.path !== path,
    reload() { setResult(undefined); setAttempt((value) => value + 1); },
  };
}
