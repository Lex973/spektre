import { expect, test } from "@playwright/test";

test("демо-оплата начисляет выбранный пакет и сохраняет историю", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Имя").fill("Демо-пользователь");
  await page.getByLabel("Почта").fill(`topup-${crypto.randomUUID()}@example.test`);
  await page.getByLabel("Пароль", { exact: true }).fill("test-password");
  await page.getByLabel("Повторите пароль").fill("test-password");
  await page.getByRole("button", { name: "Зарегистрироваться" }).press("Enter");
  await expect(page).toHaveURL(/\/profile$/);
  await page.getByRole("button", { name: /1\s?000 ₽/ }).press("Enter");
  await expect(page).toHaveURL(/\/checkout\//);
  await page.getByRole("button", { name: "Подтвердить тестовый платёж" }).press("Enter");
  await expect(page).toHaveURL(/\/profile/);
  await expect(page.getByTestId("balance")).toContainText(/1\s?000,00/);
  await expect(page.getByText("Зачислено", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("balance")).toContainText(/1\s?000,00/);
  await expect(page.getByText("Зачислено", { exact: true })).toHaveCount(1);
});
