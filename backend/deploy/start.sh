#!/bin/sh
# Starts everything the API needs in one container. The web server comes up first,
# so a sleeping demo answers as soon as it can; a database or Reverb problem is
# logged and never stops the API.
set -u

log() { printf '[start] %s\n' "$*"; }

port="${PORT:-10000}"
case "$port" in
    ''|*[!0-9]*) log "PORT '$port' is not a number; using 10000."; port=10000 ;;
esac
sed "s/__PORT__/${port}/" "${NGINX_TEMPLATE:-/etc/nginx/nginx.conf.template}" > "${NGINX_CONF:-/etc/nginx/nginx.conf}"

# Artisan runs as the web user, so it never leaves files PHP-FPM cannot write.
artisan() {
    setpriv --reuid=www-data --regid=www-data --init-groups php artisan "$@"
}

prepare_database() {
    if ! artisan migrate --force --no-interaction; then
        log 'ERROR: migrations failed (see above). Fix the database settings and redeploy.'
        return
    fi
    if [ "${SOFRA_DEMO_MODE:-false}" = "true" ]; then
        artisan sofra:demo-refresh --only-if-empty || log 'ERROR: the demo data could not be created.'
    fi
}

keep_reverb_running() {
    while true; do
        artisan reverb:start --host=127.0.0.1 --port=8080 || true
        log "Reverb stopped; starting it again in ${REVERB_RESTART_DELAY:-3} seconds."
        sleep "${REVERB_RESTART_DELAY:-3}"
    done
}

php-fpm --daemonize
prepare_database &
if [ "${BROADCAST_CONNECTION:-}" = "reverb" ] && [ "${REVERB_HOST:-127.0.0.1}" = "127.0.0.1" ]; then
    keep_reverb_running &
else
    log 'Reverb does not run here (BROADCAST_CONNECTION or REVERB_HOST points elsewhere).'
fi

log "Serving on port ${port}."
exec nginx -g 'daemon off;'
