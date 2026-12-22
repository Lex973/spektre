import { expect, test } from "@playwright/test";

test("таблица открывает монету на мобильном экране", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Рынок криптовалют" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Поиск монет" }).fill("btc");
  const bitcoin = page.getByRole("table").getByRole("link", { name: /Bitcoin/ });
  await expect(bitcoin).toBeVisible();
  await expect(page.getByRole("table").getByRole("link", { name: /Ethereum/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await bitcoin.press("Enter");
  await expect(page).toHaveURL(/\/coins\/bitcoin$/);
  await expect(page.getByRole("heading", { name: "Bitcoin" })).toBeVisible();
  await expect(page.getByRole("button", { name: "7 дней" })).toBeVisible();
});

test("пагинация показывает 100 монет, поиск и фильтр работают по всему списку", async ({ page }) => {
  const coins = Array.from({ length: 100 }, (_, index) => ({
    id: `asset-${index + 1}`, rank: index + 1, name: `Монета ${index + 1}`, symbol: `COIN${index + 1}`,
    price: 100, change: index === 99 ? -1 : 1, marketCap: 1000, volume: 100,
    sparkline: [], image: null, updatedAt: null,
  }));
  await page.route("**/api/market", (route) => route.fulfill({
    json: { summary: { marketCap: 1000, volume: 100, btcDominance: 50, change: 1 }, coins, demo: false },
  }));

  await page.goto("/");
  const table = page.getByRole("table");
  const pagination = page.getByRole("navigation", { name: "Страницы таблицы монет" });
  await expect(table.getByRole("link")).toHaveCount(20);
  await expect(pagination.getByRole("button", { name: "Предыдущая страница" })).toBeDisabled();
  await pagination.getByRole("button", { name: "Страница 5", exact: true }).press("Enter");
  await expect(table.getByRole("link", { name: /Монета 100/ })).toBeVisible();
  await expect(pagination.getByRole("button", { name: "Следующая страница" })).toBeDisabled();

  const search = page.getByRole("searchbox", { name: "Поиск монет" });
  await search.fill("COIN25");
  await expect(table.getByRole("link")).toHaveCount(1);
  await expect(table.getByRole("link", { name: /Монета 25/ })).toBeVisible();
  await expect(pagination).toHaveCount(0);

  await search.fill("");
  await expect(pagination.getByRole("button", { name: "Страница 1", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Падение", exact: true }).press("Enter");
  await expect(table.getByRole("link")).toHaveCount(1);
  await expect(table.getByRole("link", { name: /Монета 100/ })).toBeVisible();
});

test("язык новостей и очистка поиска доступны с клавиатуры", async ({ page }) => {
  await page.route("**/api/news?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: { demo: false, articles: [{
      title: params.get("lang") === "en" ? "English headline" : "Русская новость",
      source: "Тест", url: "https://example.com/news", publishedAt: null,
    }] } });
  });

  await page.goto("/");
  const language = page.getByRole("combobox", { name: "Язык новостей" });
  await language.press("Enter");
  await expect(language).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByText("English headline")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Поиск монет" });
  await search.fill("bitcoin");
  await page.getByRole("button", { name: "Очистить поиск монет" }).press("Enter");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
});

test("индикатор рынка виден до получения котировок", async ({ page }) => {
  let release: () => void = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/market", async (route) => {
    await wait;
    await route.fulfill({ json: {
      demo: false, summary: { marketCap: 1, volume: 1, btcDominance: 50, change: 1 },
      coins: [{ id: "bitcoin", name: "Bitcoin", symbol: "BTC", rank: 1, price: 100, change: 1, marketCap: 1000, volume: 100, sparkline: [], image: null, updatedAt: null }],
    } });
  });

  await page.goto("/");
  const loading = page.locator("#market").getByRole("status");
  try {
    await expect(loading).toHaveText("Загружаем котировки…");
  } finally {
    release();
  }
  await expect(page.getByRole("table").getByRole("link", { name: /Bitcoin/ })).toBeVisible();
  await expect(loading).not.toContainText("Загружаем котировки…");
});

test("клик по цене открывает страницу монеты", async ({ page }) => {
  await page.goto("/");
  const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: /^Bitcoin BTC$/ }) });
  const price = row.locator(".price-cell");
  await price.scrollIntoViewIfNeeded();
  const bounds = await price.boundingBox();
  expect(bounds).not.toBeNull();

  await page.mouse.click(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
  await expect(page).toHaveURL(/\/coins\/bitcoin$/);
});

test("у каждой видимой плитки тепловой карты есть подпись", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const coins = Array.from({ length: 18 }, (_, index) => ({
    id: `asset-${index + 1}`, rank: index + 1, name: `Монета ${index + 1}`,
    symbol: index === 0 ? "BTC" : `TOKEN${index + 1}`, price: 100, change: 1,
    marketCap: index === 0 ? 19000 : 1300 - index * 64, volume: 100,
    sparkline: [], image: null, updatedAt: null,
  }));
  await page.route("**/api/market", (route) => route.fulfill({
    json: { summary: { marketCap: 1, volume: 1, btcDominance: 50, change: 1 }, coins, demo: false },
  }));

  await page.goto("/");
  const tiles = page.locator("#heatmap svg a:has(rect)");
  await expect(tiles.first()).toBeVisible();
  await expect(page.locator("#heatmap svg a:has(rect):not(:has(text))")).toHaveCount(0);

  const abbreviations = await tiles.evaluateAll((links) => links.filter((link) => {
    const label = link.querySelector("text")?.textContent ?? "";
    const full = link.getAttribute("aria-label") ?? "";
    return label.length <= 2 && full.startsWith("TOKEN");
  }).length);
  expect(abbreviations).toBeGreaterThan(0);
});
