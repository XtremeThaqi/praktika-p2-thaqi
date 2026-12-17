<?php

namespace Tests\Support;

use RuntimeException;

final class TestDatabaseSafety
{
    /**
     * Names the one remote host a single run may use. Without it, only a
     * database on this computer is accepted.
     */
    public const REMOTE_HOST_VARIABLE = 'SOFRA_TEST_REMOTE_DB_HOST';

    public static function allowsHost(mixed $host, ?string $remoteHost = null): bool
    {
        if (! is_string($host)) {
            return false;
        }

        return in_array($host, ['127.0.0.1', 'localhost', '::1'], true)
            || ($remoteHost !== null && $remoteHost !== '' && $host === $remoteHost);
    }

    public static function assertSafe(array $database, ?string $remoteHost = null): void
    {
        $name = $database['default'] ?? null;
        $connection = is_string($name) ? ($database['connections'][$name] ?? null) : null;

        if (! is_array($connection)
            || ! empty($connection['url'])
            || array_key_exists('read', $connection)
            || array_key_exists('write', $connection)) {
            self::reject();
        }

        if ($name === 'sqlite'
            && ($connection['driver'] ?? null) === 'sqlite'
            && ($connection['database'] ?? null) === ':memory:') {
            return;
        }

        if (in_array($name, ['mysql', 'mariadb'], true)
            && ($connection['driver'] ?? null) === $name
            && ($connection['database'] ?? null) === 'praktika_p2_test'
            && self::allowsHost($connection['host'] ?? null, $remoteHost)
            && empty($connection['unix_socket'])) {
            return;
        }

        self::reject();
    }

    private static function reject(): never
    {
        throw new RuntimeException('Unsafe test database configuration. Use in-memory SQLite or local praktika_p2_test without a database URL or read/write overrides.');
    }
}
