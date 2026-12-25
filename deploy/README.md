# Развёртывание «Спектра» в Yandex Cloud

## 1. Виртуальная машина

Создайте ВМ Compute Cloud с Ubuntu 24.04 LTS и публичным IPv4. Для сборки на сервере начните с 2 vCPU, 4 ГБ ОЗУ и диска 25 ГБ. Проверьте стоимость конфигурации в консоли и остаток стартового гранта.

В настройках доступа выберите SSH-ключ и пользователя `yc-user`. Для новой пары ключей на Mac можно использовать команды ниже. В консоль Yandex Cloud вставьте только содержимое файла с расширением `.pub`.

```bash
mkdir -p ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/spektre_yc
pbcopy < ~/.ssh/spektre_yc.pub
```

В группе безопасности откройте входящие TCP-порты 80 и 443 для посетителей сайта и 22 для вашего SSH-клиента. Добавьте запись A для домена или поддомена с публичным IPv4 сервера. Для автоматического выпуска сертификата дождитесь, пока эта запись начнёт возвращать IP виртуальной машины.

[Создание ВМ](https://yandex.cloud/ru/docs/compute/quickstart/quick-create-linux) · [Привязка домена к ВМ](https://yandex.cloud/en/docs/dns/tutorials/bind-domain-vm/console)

## 2. Загрузка проекта

Из корня проекта на Mac передайте рабочие файлы на сервер. Замените IP на адрес вашей ВМ.

```bash
server=yc-user@203.0.113.10
ssh -i ~/.ssh/spektre_yc "$server" 'mkdir -p ~/spektre'
rsync -a -e "ssh -i $HOME/.ssh/spektre_yc" \
  --include='/deploy/.env.example' \
  --exclude='.env' --exclude='.env.*' --exclude='.git' --exclude='.idea' \
  --exclude='.next' --exclude='node_modules' --exclude='vendor' \
  --exclude='*.log' --exclude='*.key' --exclude='*.sqlite*' \
  --exclude='/backend/storage/app/private/*' --exclude='/backend/storage/app/public/*' \
  --exclude='/backend/storage/framework/sessions/*' \
  --exclude='/frontend/playwright-report' --exclude='/frontend/test-results' \
  compose.production.yaml deploy backend frontend "$server:~/spektre/"
ssh -i ~/.ssh/spektre_yc "$server"
```

## 3. Настройка и запуск

На сервере установите Docker и Compose. Создайте `.env.deploy` один раз, чтобы при обновлениях сохранить пароль PostgreSQL и ключ Laravel.

```bash
sudo apt update
sudo apt install -y docker.io docker-compose-v2
cd ~/spektre
umask 077
if [ ! -e .env.deploy ]; then
  sed '/^APP_KEY=/d; /^DB_PASSWORD=/d' deploy/.env.example > .env.deploy
  printf 'APP_KEY=base64:%s\nDB_PASSWORD=%s\n' \
    "$(openssl rand -base64 32)" "$(openssl rand -hex 32)" >> .env.deploy
fi
nano .env.deploy
```

В `SITE_DOMAIN` укажите свой домен без `https://`. Для новостей заполните `NEWSDATA_API_KEY`, для котировок можно указать `COINGECKO_API_KEY`. Платежи по умолчанию работают в режиме имитации.

```bash
sudo docker compose --env-file .env.deploy -f compose.production.yaml config --quiet
sudo docker compose --env-file .env.deploy -f compose.production.yaml up -d --build
sudo docker compose --env-file .env.deploy -f compose.production.yaml ps
```

Миграции применяются при запуске Laravel. Caddy получает сертификат и публикует интерфейс и API на одном домене. PostgreSQL хранит данные в томе `postgres-data`.

Откройте главную страницу по HTTPS и проверьте `/api/market`. Перед защитой откройте сайт без VPN из сети, с которой будут смотреть проект.
