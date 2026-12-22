import { expect, test } from "@playwright/test";

test("после пополнения можно купить и продать долю Bitcoin", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Имя").fill("Трейдер");
  await page.getByLabel("Почта").fill(`trade-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Пароль", { exact: true }).fill("test-password");
  await page.getByLabel("Повторите пароль").fill("test-password");
  await page.getByRole("button", { name: "Зарегистрироваться" }).press("Enter");
  await expect(page).toHaveURL(/\/profile$/);
  await page.getByRole("button", { name: /1\s?000 ₽/ }).press("Enter");
  await page.getByRole("button", { name: "Подтвердить тестовый платёж" }).press("Enter");
  await expect(page.getByTestId("balance")).toContainText(/1\s?000,00/);

  await page.goto("/coins/bitcoin");
  await page.getByLabel("Количество BTC").fill("0.001");
  const buy = page.getByRole("button", { name: "Подтвердить покупку" });
  await expect(buy).toBeEnabled();
  await buy.press("Enter");
  await expect(page.getByText("Покупка выполнена.")).toBeVisible();

  await page.getByRole("button", { name: "Продать", exact: true }).press("Enter");
  await page.getByLabel("Количество BTC").fill("0.0005");
  const sell = page.getByRole("button", { name: "Подтвердить продажу" });
  await expect(sell).toBeEnabled();
  await sell.press("Enter");
  await expect(page.getByText("Продажа выполнена.")).toBeVisible();

  await page.getByRole("link", { name: "Профиль", exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "История сделок" })).toBeVisible();
  await expect(page.getByText("Продажа BTC")).toBeVisible();
  await expect(page.getByText("Покупка BTC")).toBeVisible();
  await expect(page.getByRole("row", { name: /Bitcoin/ })).toContainText(/0,0005/);
});
