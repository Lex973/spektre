import type { User } from "@/lib/api";

export type TopUp = {
  id: string;
  package: number;
  status: "creating" | "pending" | "canceled" | "succeeded";
  confirmationUrl: string | null;
  createdAt: string;
  creditedAt: string | null;
};

export type Favorite = { coin_id: string; name: string; symbol: string };

export type Profile = {
  user: User;
  balance: string;
  packages: number[];
  topups: TopUp[];
  favorites: Favorite[];
  paymentDemo: boolean;
  positions: Position[];
  trades: Trade[];
  realizedPnl: string;
};

export const topUpLabel: Record<TopUp["status"], string> = {
  creating: "Создаётся",
  pending: "Ожидает оплаты",
  canceled: "Отменено",
  succeeded: "Зачислено",
};

export function rubles(amount: number, locale = "ru-RU") {
  return `${new Intl.NumberFormat(locale).format(amount)} ₽`;
}

export function dateTime(value: string, locale = "ru-RU") {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export type Position = {
  coin_id: string;
  name: string;
  symbol: string;
  quantity: string;
  cost_basis: string;
  average_price: string;
};

export type Trade = {
  id: string;
  coin_id: string;
  symbol: string;
  side: "buy" | "sell";
  quantity: string;
  price: string;
  total: string;
  realized_pnl: string | null;
  created_at: string;
};

export type Valuation = {
  positions: Record<string, { value: string; unrealizedPnl: string }>;
  unrealizedPnl: string | null;
};

export function coinQuantity(decimal: string, locale = "ru-RU") {
  const [whole, fraction] = decimal.split(".");
  const display = new Intl.NumberFormat(locale).format(BigInt(whole));
  const tail = fraction?.replace(/0+$/, "");
  return tail ? `${display}${locale === "ru-RU" ? "," : "."}${tail}` : display;
}
