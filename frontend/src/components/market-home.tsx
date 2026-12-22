"use client";

import Link from "next/link";
import { Activity, ArrowDown, ArrowDownUp, ArrowRight, ArrowUpRight, ChartNoAxesCombined, ChevronLeft, ChevronRight, CircleDollarSign, Newspaper, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/select";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CoinIcon, DataError, Delta } from "@/components/market-ui";
import { MarketHeatmap, Sparkline } from "@/components/market-charts";
import { useAccount } from "@/components/site-shell";
import { errorMessage } from "@/lib/api";
import { money, percent, useResource, type Article, type Coin, type Market } from "@/lib/market";

type SortKey = "rank" | "price" | "change" | "marketCap" | "volume";
const pageSize = 20;
const filters = [
  { id: "all", text: "Все монеты" },
  { id: "gaining", text: "Рост", icon: TrendingUp },
  { id: "falling", text: "Падение", icon: TrendingDown },
] as const;

function CoinTable({ coins }: { coins: Coin[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "rank", descending: false });
  const normalized = query.trim().toLowerCase();
  const matched = coins
    .filter((coin) => `${coin.name} ${coin.symbol}`.toLowerCase().includes(normalized))
    .filter((coin) => filter === "all" || (filter === "gaining" ? (coin.change ?? 0) > 0 : (coin.change ?? 0) < 0))
    .sort((left, right) => {
      const a = left[sort.key];
      const b = right[sort.key];
      if (a == null) return b == null ? 0 : 1;
      if (b == null) return -1;
      return (a - b) * (sort.descending ? -1 : 1);
    });
  const pageCount = Math.max(1, Math.ceil(matched.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const first = (currentPage - 1) * pageSize;
  const shown = matched.slice(first, first + pageSize);
  const columns = [
    { key: "price", label: "Цена" }, { key: "change", label: "24 ч" },
    { key: "marketCap", label: "Капитализация" }, { key: "volume", label: "Объём 24 ч" },
  ] as const;

  function changeSort(key: SortKey) {
    setSort((current) => ({ key, descending: current.key === key ? !current.descending : key !== "rank" }));
    setPage(1);
  }

  return (
    <Card className="market-table-card">
      <div className="table-toolbar">
        <div className="market-filters" role="group" aria-label="Динамика за 24 часа">
          {filters.map(({ id, text, ...option }) => {
            const Icon = "icon" in option ? option.icon : null;
            return <Button key={id} size="sm" variant="ghost" aria-pressed={filter === id} onClick={() => { setFilter(id); setPage(1); }}>
              {Icon && <Icon aria-hidden />}{text}
            </Button>;
          })}
        </div>
        <SearchField label="Поиск монет" clearLabel="Очистить поиск монет" placeholder="Название или тикер" value={query} onChange={(value) => { setQuery(value); setPage(1); }} />
      </div>
      <Table className="market-table" id="market-results">
        <TableHeader>
          <TableRow>
            <TableHead aria-sort={sort.key === "rank" ? sort.descending ? "descending" : "ascending" : "none"}><button onClick={() => changeSort("rank")} aria-label="Сортировать по месту">#</button></TableHead>
            <TableHead>Актив</TableHead>
            {columns.map(({ key, label }) => <TableHead key={key} aria-sort={sort.key === key ? sort.descending ? "descending" : "ascending" : "none"}><button onClick={() => changeSort(key)}>{label} {sort.key === key && sort.descending ? <ArrowDown size={13} aria-hidden /> : <ArrowDownUp size={12} aria-hidden />}</button></TableHead>)}
            <TableHead>Последние 7 дней</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody key={JSON.stringify([normalized, filter, sort.key, sort.descending, currentPage])} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-200">
          {shown.map((coin) => (
            <TableRow key={coin.id} className="market-row">
              <TableCell className="rank-cell">{coin.rank ?? "—"}</TableCell>
              <TableCell><Link href={`/coins/${coin.id}`} className="coin-link"><CoinIcon coin={coin} /><strong>{coin.name}</strong><span>{coin.symbol}</span></Link></TableCell>
              <TableCell className="price-cell">{money(coin.price)}</TableCell>
              <TableCell><Delta value={coin.change} /></TableCell>
              <TableCell>{money(coin.marketCap, true)}</TableCell>
              <TableCell>{money(coin.volume, true)}</TableCell>
              <TableCell><div className="market-row-tail"><Sparkline values={coin.sparkline} up={(coin.sparkline.at(-1) ?? 0) >= (coin.sparkline[0] ?? 0)} /><ChevronRight className="market-row-arrow" size={15} aria-hidden /></div></TableCell>
            </TableRow>
          ))}
          {!shown.length && <TableRow><TableCell colSpan={7}><p className="empty-state">Монеты не найдены.</p></TableCell></TableRow>}
        </TableBody>
      </Table>
      <div className="market-table-footer">
        <p role="status">{shown.length ? `Показано ${first + 1}–${first + shown.length} из ${matched.length}` : "Показано 0"}{matched.length !== coins.length ? ` · Всего ${coins.length}` : ""}</p>
        {pageCount > 1 && (
          <nav className="market-pagination" aria-label="Страницы таблицы монет">
            <Button size="icon-sm" variant="outline" aria-label="Предыдущая страница" aria-controls="market-results" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft aria-hidden /></Button>
            {Array.from({ length: pageCount }, (_, index) => {
              const number = index + 1;
              return <Button key={number} size="icon-sm" variant={number === currentPage ? "default" : "ghost"} aria-label={`Страница ${number}`} aria-current={number === currentPage ? "page" : undefined} aria-controls="market-results" onClick={() => setPage(number)}>{number}</Button>;
            })}
            <Button size="icon-sm" variant="outline" aria-label="Следующая страница" aria-controls="market-results" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight aria-hidden /></Button>
          </nav>
        )}
      </div>
    </Card>
  );
}

const newsLanguages = [{ value: "ru", label: "Русский" }, { value: "en", label: "English" }];

function NewsSection() {
  const [language, setLanguage] = useState("ru");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, reload } = useResource<{ articles: Article[]; demo: boolean }>(`/news?${new URLSearchParams({ lang: language, q: search })}`);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(query.trim());
  }

  return (
    <section className="market-section" id="news">
      <div className="section-heading">
        <div><h2>Новости рынка</h2><p>{data?.demo ? "Демонстрационная подборка материалов о криптовалютах" : "Публикации о криптовалютах и цифровых активах"}</p></div>
        <form className="news-tools" onSubmit={submit}>
          <SearchField label="Поиск новостей" clearLabel="Очистить поиск новостей" placeholder="Поиск новостей" value={query} onChange={setQuery} onClear={() => setSearch("")} maxLength={80} />
          <Select label="Язык новостей" value={language} options={newsLanguages} onChange={setLanguage} />
          <Button type="submit" variant="outline">Найти</Button>
        </form>
      </div>
      {error ? <DataError message={errorMessage(error)} retry={reload} /> : !data ? <LoadingIndicator label="Загружаем новости…" className="min-h-28" /> : data.articles.length ? (
        <div className="news-grid">
          {data.articles.map((article) => (
            <a className="news-card" key={article.url} href={article.url} target="_blank" rel="noreferrer">
              <span className="news-icon"><Newspaper size={19} aria-hidden /></span>
              <span className="news-copy"><small>{article.source}</small><strong>{article.title}</strong>{article.publishedAt && <NewsDate publishedAt={article.publishedAt} />}</span>
              <ArrowUpRight size={17} aria-hidden />
            </a>
          ))}
        </div>
      ) : <p className="empty-state">По этому запросу ничего не нашлось.</p>}
    </section>
  );
}

function NewsDate({ publishedAt }: { publishedAt: string }) {
  const raw = publishedAt.includes("T") ? publishedAt : publishedAt.replace(" ", "T") + "Z";
  const date = new Date(raw);
  if (Number.isNaN(date.valueOf())) return null;

  return <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(date)}</time>;
}

export function MarketHome() {
  const { user } = useAccount();
  const { data, error, reload } = useResource<Market>("/market");
  const btc = data?.coins.find((coin) => coin.id === "bitcoin");
  const metrics = [
    { label: "Капитализация рынка", value: money(data?.summary.marketCap ?? null, true), icon: ChartNoAxesCombined, extra: data?.summary.change },
    { label: "Объём торгов за 24 часа", value: money(data?.summary.volume ?? null, true), icon: Activity },
    { label: "Доля Bitcoin", value: percent(data?.summary.btcDominance ?? null, false), icon: CircleDollarSign },
  ];

  return (
    <main className="site-width market-main">
      <section className="market-hero">
        <div className="hero-copy">
          {data?.demo && <div className="hero-status"><span />Демо-режим</div>}
          <h1>Рынок криптовалют</h1>
          <p>Котировки, новости и виртуальная торговля на одной платформе.</p>
          <Link href={user ? "/profile" : "/register"} className={buttonVariants({ size: "sm", className: "hero-cta" })}><WalletCards aria-hidden />{user ? "Мой портфель" : "Открыть демосчёт"}<ArrowRight aria-hidden /></Link>
        </div>
        {btc && <Link href="/coins/bitcoin" className="hero-market" aria-label="Открыть страницу Bitcoin"><div><span>Bitcoin · BTC <ArrowUpRight size={13} aria-hidden /></span><strong>{money(btc.price)}</strong><Delta value={btc.change} /></div><Sparkline values={btc.sparkline} up hero /></Link>}
      </section>

      <div className="metric-grid" aria-label="Сводка рынка">
        {metrics.map((metric) => (
          <Card className="metric-card" key={metric.label}>
            <span className="metric-icon"><metric.icon size={19} aria-hidden /></span>
            <div><p>{metric.label}</p><strong>{metric.value}</strong></div>
            {typeof metric.extra === "number" && <Delta value={metric.extra} />}
          </Card>
        ))}
      </div>

      <section className="market-section" id="market">
        <div className="section-heading"><div><h2>Котировки монет</h2><p>Цены, динамика и объём торгов</p></div><Badge variant="outline">USD</Badge></div>
        {error ? <DataError message={errorMessage(error)} retry={reload} /> : data ? <CoinTable coins={data.coins} /> : <LoadingIndicator label="Загружаем котировки…" className="min-h-48" />}
      </section>
      <NewsSection />
      <section className="market-section" id="heatmap">
        <div className="section-heading"><div><h2>Тепловая карта</h2><p>Размер плитки показывает капитализацию монеты.</p></div><div className="heat-legend"><span className="positive">+ Рост</span><span className="negative">− Падение</span></div></div>
        <Card className="heat-card">
          {data ? <MarketHeatmap coins={data.coins} /> : error ? <DataError message="Данные для карты временно недоступны." /> : <LoadingIndicator label="Загружаем тепловую карту…" className="min-h-56" />}
        </Card>
      </section>
    </main>
  );
}
