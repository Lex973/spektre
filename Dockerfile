FROM node:22-bookworm-slim AS frontend-build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ENV NEXT_TELEMETRY_DISABLED=1 BACKEND_ORIGIN=http://127.0.0.1:8080 SPEKTRE_STANDALONE=1
RUN npm run build \
    && mkdir -p public .next/standalone/.next \
    && cp -R public .next/standalone/public \
    && cp -R .next/static .next/standalone/.next/static

FROM php:8.4-apache-bookworm
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev unzip supervisor \
    && docker-php-ext-install bcmath pdo_pgsql \
    && a2enmod rewrite remoteip proxy proxy_http \
    && sed -i 's/Listen 80/Listen 8080/' /etc/apache2/ports.conf \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
COPY --from=frontend-build /usr/local/bin/node /usr/local/bin/node
WORKDIR /var/www/html
COPY backend/ ./
RUN COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader \
    && chown -R www-data:www-data storage bootstrap/cache
COPY --from=frontend-build --chown=www-data:www-data /app/.next/standalone /opt/frontend
COPY deploy/amvera/apache.conf /etc/apache2/sites-available/000-default.conf
COPY deploy/amvera/supervisord.conf /etc/supervisor/conf.d/spektre.conf
COPY deploy/amvera/start.sh /usr/local/bin/spektre-start
EXPOSE 8080
CMD ["sh", "/usr/local/bin/spektre-start"]
