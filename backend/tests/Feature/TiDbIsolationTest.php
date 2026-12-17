<?php

namespace Tests\Feature;

use App\Database\TiDbAwareMySqlConnector;
use Illuminate\Support\Facades\DB;
use PDO;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class TiDbIsolationTest extends TestCase
{
    /** @return array<string, array{string, bool}> */
    public static function servers(): array
    {
        return [
            'TiDB' => ['8.0.11-TiDB-v8.5.3-serverless', true],
            'MariaDB' => ['5.5.5-10.4.32-MariaDB', false],
            'MySQL' => ['8.0.36', false],
        ];
    }

    #[DataProvider('servers')]
    public function test_only_tidb_connections_are_set_to_read_committed(string $version, bool $changed): void
    {
        $pdo = new class($version) extends PDO
        {
            /** @var list<string> */
            public array $statements = [];

            public function __construct(private string $version) {}

            public function getAttribute(int $attribute): mixed
            {
                return $attribute === PDO::ATTR_SERVER_VERSION ? $this->version : null;
            }

            public function exec(string $statement): int|false
            {
                $this->statements[] = $statement;

                return 0;
            }
        };
        $connector = $this->app->make('db.connector.mysql');
        $this->assertInstanceOf(TiDbAwareMySqlConnector::class, $connector);

        (fn () => $this->configureConnection($pdo, ['charset' => 'utf8mb4', 'strict' => true]))->call($connector);

        $isolation = array_values(preg_grep('/ISOLATION/', $pdo->statements));
        $this->assertSame($changed ? ['SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED;'] : [], $isolation);
    }

    public function test_the_real_connection_has_the_expected_isolation_level_also_after_a_reconnect(): void
    {
        if (DB::getDriverName() !== 'mysql') {
            $this->markTestSkipped('Requires MariaDB or TiDB.');
        }

        $tiDb = str_contains((string) DB::scalar('select version()'), 'TiDB');
        $level = fn () => DB::selectOne("show variables where variable_name in ('tx_isolation', 'transaction_isolation')")->Value;

        $this->assertSame($tiDb ? 'READ-COMMITTED' : 'REPEATABLE-READ', $level());
        DB::reconnect();
        $this->assertSame($tiDb ? 'READ-COMMITTED' : 'REPEATABLE-READ', $level());
    }
}
