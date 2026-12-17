<?php

namespace Tests\Unit;

use Illuminate\Config\Repository;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Tests\Support\TestDatabaseSafety;

class TestDatabaseSafetyTest extends TestCase
{
    private function configuration(string $name, string $driver, string $database): array
    {
        return [
            'default' => $name,
            'connections' => [
                $name => [
                    'driver' => $driver,
                    'database' => $database,
                    'url' => null,
                    'host' => '127.0.0.1',
                    'unix_socket' => '',
                ],
            ],
        ];
    }

    public function test_only_in_memory_sqlite_or_the_isolated_local_mysql_database_is_allowed(): void
    {
        foreach ([
            $this->configuration('sqlite', 'sqlite', ':memory:'),
            $this->configuration('mysql', 'mysql', 'praktika_p2_test'),
            $this->configuration('mariadb', 'mariadb', 'praktika_p2_test'),
        ] as $configuration) {
            TestDatabaseSafety::assertSafe($configuration);
            $this->assertTrue(true);
        }
    }

    public function test_development_database_urls_and_connection_overrides_are_rejected(): void
    {
        $mysql = $this->configuration('mysql', 'mysql', 'praktika_p2_test');
        $sqlite = $this->configuration('sqlite', 'sqlite', ':memory:');
        $url = $mysql;
        $url['connections']['mysql']['url'] = 'mysql://127.0.0.1/praktika_p2';
        $sqliteUrl = $sqlite;
        $sqliteUrl['connections']['sqlite']['url'] = 'mysql://127.0.0.1/praktika_p2';
        $writeOverride = $mysql;
        $writeOverride['connections']['mysql']['write'] = ['database' => 'praktika_p2'];
        $readOverride = $mysql;
        $readOverride['connections']['mysql']['read'] = ['database' => 'praktika_p2'];
        $remoteHost = $mysql;
        $remoteHost['connections']['mysql']['host'] = 'production.example.invalid';
        $socket = $mysql;
        $socket['connections']['mysql']['unix_socket'] = '/tmp/other-mysql.sock';

        foreach ([
            $this->configuration('mysql', 'mysql', 'praktika_p2'),
            $this->configuration('mariadb', 'mariadb', 'praktika_p2'),
            $this->configuration('sqlite', 'sqlite', 'database.sqlite'),
            $this->configuration('mysql', 'mariadb', 'praktika_p2_test'),
            $this->configuration('pgsql', 'pgsql', 'praktika_p2_test'),
            $url, $sqliteUrl, $writeOverride, $readOverride, $remoteHost, $socket,
        ] as $configuration) {
            try {
                TestDatabaseSafety::assertSafe($configuration);
                $this->fail('Unsafe database configuration was accepted.');
            } catch (RuntimeException $exception) {
                $this->assertStringContainsString('Unsafe test database configuration', $exception->getMessage());
            }
        }
    }

    public function test_a_remote_host_is_allowed_only_when_this_run_names_exactly_that_host(): void
    {
        $remote = $this->configuration('mysql', 'mysql', 'praktika_p2_test');
        $remote['connections']['mysql']['host'] = 'db.example.invalid';
        TestDatabaseSafety::assertSafe($remote, 'db.example.invalid');

        // Naming a host never relaxes the other rules, and local databases keep working.
        TestDatabaseSafety::assertSafe($this->configuration('mysql', 'mysql', 'praktika_p2_test'), 'db.example.invalid');
        $liveDatabase = $remote;
        $liveDatabase['connections']['mysql']['database'] = 'sofra';
        $url = $remote;
        $url['connections']['mysql']['url'] = 'mysql://db.example.invalid/sofra';

        foreach ([
            [$remote, null], [$remote, ''], [$remote, 'other.example.invalid'], [$remote, 'example.invalid'],
            [$liveDatabase, 'db.example.invalid'], [$url, 'db.example.invalid'],
        ] as [$configuration, $allowedHost]) {
            try {
                TestDatabaseSafety::assertSafe($configuration, $allowedHost);
            } catch (RuntimeException $exception) {
                $this->assertStringContainsString('Unsafe test database configuration', $exception->getMessage());

                continue;
            }
            $this->fail('Unsafe remote database configuration was accepted.');
        }
    }

    public function test_setup_rejects_unsafe_configuration_before_refresh_database_is_called(): void
    {
        $probe = new class('testProbe') extends \Tests\TestCase
        {
            use RefreshDatabase;

            public bool $refreshCalled = false;

            public function inspectSetup(array $database): void
            {
                $app = new Application;
                $app->instance('config', new Repository(['database' => $database]));
                $this->app = $app;
                $this->setUpTraits();
            }

            public function refreshDatabase(): void
            {
                $this->refreshCalled = true;
            }

            public function test_probe(): void {}
        };

        try {
            $probe->inspectSetup($this->configuration('mysql', 'mysql', 'praktika_p2'));
            $this->fail('Unsafe configuration reached the database refresh trait.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Unsafe test database configuration', $exception->getMessage());
        }
        $this->assertFalse($probe->refreshCalled);
    }
}
