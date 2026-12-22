import { expect, test } from "@playwright/test";

test("регистрация сохраняет браузерную сессию до выхода", async ({ page }) => {
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: "Создать аккаунт" }).press("Enter");

  const email = `reader-${crypto.randomUUID()}@example.test`;
  await page.getByLabel("Имя").fill("Анна");
  await page.getByLabel("Почта").fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill("test-password");
  await page.getByLabel("Повторите пароль").fill("test-password");
  await page.getByRole("button", { name: "Зарегистрироваться" }).press("Enter");

  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText(email)).toBeVisible();
  await page.reload();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Выйти" }).press("Enter");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/login$/);
});
