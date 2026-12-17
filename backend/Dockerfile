# The API, Reverb (WebSockets) and the demo photos in one image, for one free web service.
FROM php:8.3-fpm-bookworm

# pcntl lets Reverb shut down cleanly; the rest is what Laravel and MySQL need.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates git nginx unzip \
    && docker-php-ext-install -j"$(nproc)" opcache pcntl pdo_mysql \
    && rm -rf /var/lib/apt/lists/* /etc/nginx/sites-enabled/default

# Database TLS trusts the system CA bundle (TiDB Cloud has a publicly signed certificate).
ENV MYSQL_ATTR_SSL_CA=/etc/ssl/certs/ca-certificates.crt

RUN mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY deploy/php.ini /usr/local/etc/php/conf.d/sofra.ini
COPY deploy/php-fpm.conf /usr/local/etc/php-fpm.d/zz-sofra.conf
COPY deploy/nginx.conf /etc/nginx/nginx.conf.template
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /var/www/html

# Dependencies are cached separately from the code.
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --prefer-dist --no-scripts --no-autoloader

COPY . .
RUN mkdir -p bootstrap/cache storage/app/public storage/framework/cache/data \
        storage/framework/sessions storage/framework/views storage/logs \
    && composer dump-autoload --no-dev --optimize \
    && cp -r database/seeders/assets/demo-photos storage/app/public/demo-photos \
    && php artisan storage:link \
    && php artisan route:cache \
    && chown -R www-data:www-data storage bootstrap/cache

EXPOSE 10000
CMD ["sh", "deploy/start.sh"]
