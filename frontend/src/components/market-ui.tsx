"use client";

import Image from "next/image";
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { direction, percent, type Coin } from "@/lib/market";

const coinStyle: Record<string, [string, string, string]> = {
  BTC: ["#fff0d6", "#9d5200", "₿"], ETH: ["#e9ecff", "#404cbb", "Ξ"],
  USDT: ["#d9f4e9", "#0a755a", "₮"], BNB: ["#fff3cc", "#8b6200", "B"],
  SOL: ["#e8defc", "#583991", "S"], USDC: ["#e0efff", "#1a62a4", "$"],
  XRP: ["#e5e9f2", "#2c3649", "X"], DOGE: ["#f7ecd5", "#86651f", "Ð"],
  TON: ["#dff4ff", "#006da0", "T"], ADA: ["#e3e7fb", "#303f9b", "A"],
};

export function CoinIcon({ coin, large }: { coin: Coin; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [background, color, letter] = coinStyle[coin.symbol] ?? ["#e8eeff", "#3c52a7", coin.symbol.slice(0, 1)];
  const size = large ? 38 : 24;

  return (
    <span className="coin-icon" aria-hidden style={{ width: size, height: size, background, color, fontSize: large ? 19 : 12 }}>
      {coin.image && coin.image.startsWith("https://") && !failed
        ? <Image unoptimized src={coin.image} alt="" width={size} height={size} onError={() => setFailed(true)} />
        : letter}
    </span>
  );
}

export function Delta({ value }: { value: number | null }) {
  return <span className={`delta ${direction(value)}`}>{percent(value)}</span>;
}

export function DataError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="data-error" role="status">
      <CircleAlert size={18} aria-hidden />
      <span>{message}</span>
      {retry && <Button variant="outline" size="sm" onClick={retry}>Повторить</Button>}
    </div>
  );
}
