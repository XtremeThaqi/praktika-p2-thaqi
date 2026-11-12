<?php

namespace Tests\Support;

use RuntimeException;

final class TestDatabaseSafety
{
    public static function assertSafe(array $database): void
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
            && in_array($connection['host'] ?? null, ['127.0.0.1', 'localhost', '::1'], true)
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
