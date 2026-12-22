import { expect, test, type Page } from "@playwright/test";

async function expectPageFits(page: Page) {
  const width = page.viewportSize()!.width;
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test("главная, аккаунт, монета и оплата помещаются от 320 до 1440 пикселей", async ({ page }) => {
  const viewports = [
    { width: 320, height: 640 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ];
  await page.setViewportSize(viewports[0]);
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Войти в аккаунт" })).toBeVisible();
  await expectPageFits(page);

  await page.goto("/register");
  await expectPageFits(page);
  await page.getByLabel("Имя").fill("Проверка адаптива");
  await page.getByLabel("Почта").fill(`responsive-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Пароль", { exact: true }).fill("test-password");
  await page.getByLabel("Повторите пароль").fill("test-password");
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await expect(page.getByTestId("balance")).toBeVisible();
  await page.getByRole("button", { name: /1\s?000 ₽/ }).click();
  await expect(page.getByRole("heading", { name: "Демо-оплата" })).toBeVisible();
  const checkout = page.url();

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("table").getByRole("link", { name: /^Bitcoin BTC$/ })).toBeVisible();
    await expect(page.locator("#heatmap svg a").first()).toBeVisible();
    await expectPageFits(page);

    await page.goto("/coins/bitcoin");
    await expect(page.getByRole("heading", { name: "Bitcoin" })).toBeVisible();
    await expect(page.getByLabel("Количество BTC")).toBeVisible();
    await expectPageFits(page);

    await page.goto("/profile");
    await expect(page.getByText("Ожидает оплаты", { exact: true })).toBeVisible();
    await expectPageFits(page);

    await page.goto(checkout);
    await expect(page.getByRole("button", { name: "Отменить платёж" })).toBeVisible();
    await expectPageFits(page);
  }

  await page.getByRole("button", { name: "Отменить платёж" }).click();
  await expect(page.getByText("Отменено", { exact: true }).last()).toBeVisible();
  await expect(page.getByTestId("balance")).toContainText("0,00");

  await page.setViewportSize(viewports[0]);
  await page.goto("/coins/bitcoin");
  await page.getByRole("button", { name: "7 дней" }).click();
  await expect(page.getByRole("button", { name: "7 дней" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".recharts-area").first()).toBeVisible();
  await page.getByRole("button", { name: "В избранное", exact: true }).click();
  await expect(page.getByRole("button", { name: "В избранном", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/profile");
  await page.getByRole("button", { name: "Убрать Bitcoin из избранного" }).click();
  await expect(page.getByText("Добавьте актив в избранное на его странице.")).toBeVisible();
  await expectPageFits(page);
});
