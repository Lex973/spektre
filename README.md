# Спектр

Учебная криптобиржа с котировками в USD, графиками, новостями и тепловой картой. В аккаунте доступны избранное, виртуальный портфель, покупка и продажа монет, история сделок и тестовых пополнений.

`frontend/` — Next.js, React и shadcn/ui. `backend/` — PHP, Laravel и PostgreSQL.

## Локальный запуск

Понадобятся Node.js 22 или новее, PHP 8.4 или новее с расширениями `bcmath` и `pdo_pgsql`, Composer и PostgreSQL.

1. Создайте пустую базу PostgreSQL `kursovaya`. Скопируйте настройки Laravel.

   ```sh
   cd backend
   composer install
   cp .env.example .env
   ```

2. Укажите в `backend/.env` свои параметры `DB_*`. В шаблоне указан порт `55432`, стандартный порт PostgreSQL — `5432`. Подготовьте базу и запустите API.

   ```sh
   php artisan key:generate
   php artisan migrate
   php artisan serve --host=127.0.0.1 --port=8100
   ```

3. В другом терминале из корня проекта запустите интерфейс.

   ```sh
   cd frontend
   npm ci
   npm run dev -- --hostname 127.0.0.1 --port 3100
   ```

Откройте [Спектр](http://127.0.0.1:3100). В демонстрационном режиме внешние ключи не нужны. Для проверки зарегистрируйтесь, выберите пакет на 1 000 ₽ в профиле и подтвердите демо-платёж. На баланс поступит 1 000 виртуальных USD. Затем откройте Bitcoin, добавьте его в избранное и совершите пробную покупку.

## Внешние сервисы и публикация

| Сервис | Настройки в серверном окружении Laravel |
| --- | --- |
| CoinGecko | `MARKET_DEMO=false` и `COINGECKO_API_KEY` |
| NewsData.io | `NEWS_DEMO=false` и `NEWSDATA_API_KEY` |
| Тестовый магазин ЮKassa | `PAYMENT_DEMO=false`, `YOOKASSA_SHOP_ID` и `YOOKASSA_SECRET_KEY` |

При публикации укажите публичный HTTPS-адрес в `APP_URL`, отключите `APP_DEBUG` и включите `SESSION_SECURE_COOKIE`. Соберите Next.js командой `npm run build` и запустите `npm start`. Разместите интерфейс и API на одном домене. Направьте `/api/*` в Laravel с корнем `backend/public` или задайте адрес сервера Laravel в `BACKEND_ORIGIN` при сборке Next.js.

Для ЮKassa настройте уведомления `payment.succeeded` и `payment.canceled` на `/api/yookassa/webhook`. Для проверки используйте [тестовые карты ЮKassa](https://yookassa.ru/developers/payment-acceptance/testing-and-going-live/testing). Ключи задаются на сервере.

## Проверки

- Laravel — `php artisan test` из `backend/`. Создайте отдельную базу `kursovaya_test` и передайте параметры подключения через переменные окружения, если они отличаются от `phpunit.xml`.
- Браузерные сценарии — `npx playwright install chromium`, затем `npm test` из `frontend/`. Запустите Laravel со всеми тремя переключателями `*_DEMO=true`.
- Линтер, типы и сборка — `npm run lint`, `npx tsc --noEmit` и `npm run build` из `frontend/`.
