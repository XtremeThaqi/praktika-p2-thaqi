<?php

declare(strict_types=1);

use App\Models\Order;
use App\Models\User;
use App\Support\OrderWorkflow;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Tests\Support\TestDatabaseSafety;

[$script, $orderId, $actorId, $code, $directory, $marker, $holdSeconds] = $argv + [null, null, null, null, null, null, '0'];
$database = getenv('DB_DATABASE') ?: '';
$host = getenv('DB_HOST') ?: '127.0.0.1';

require_once __DIR__.'/TestDatabaseSafety.php';
$remoteHost = getenv(TestDatabaseSafety::REMOTE_HOST_VARIABLE) ?: null;

if ($database !== 'praktika_p2_test' || ! TestDatabaseSafety::allowsHost($host, $remoteHost)) {
    fwrite(STDERR, "Unsafe MariaDB worker configuration.\n");
    exit(2);
}

$resultFile = $directory.DIRECTORY_SEPARATOR.$marker.'-result';
$outerTransaction = false;

try {
    require __DIR__.'/../../vendor/autoload.php';
    $app = require __DIR__.'/../../bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();

    if (config('database.default') !== 'mysql'
        || (config('database.connections.mysql.database') ?? null) !== 'praktika_p2_test'
        || ! TestDatabaseSafety::allowsHost(config('database.connections.mysql.host'), $remoteHost)) {
        throw new RuntimeException('Refusing to run outside the isolated local MariaDB test database.');
    }

    $order = Order::findOrFail((int) $orderId);
    $actor = User::findOrFail((int) $actorId);

    if ((int) $holdSeconds > 0) {
        DB::beginTransaction();
        $outerTransaction = true;
        Order::whereKey($order->id)->lockForUpdate()->firstOrFail();
        file_put_contents($directory.DIRECTORY_SEPARATOR.$marker, 'locked');
        sleep((int) $holdSeconds);
    }

    $app->make(OrderWorkflow::class)->handover($order->id, $order->branch_id, $actor, (string) $code);
    if ($outerTransaction) {
        DB::commit();
    }
    file_put_contents($resultFile, 'completed');
    exit(0);
} catch (ConflictHttpException) {
    if ($outerTransaction && DB::transactionLevel() > 0) {
        DB::commit();
    }
    file_put_contents($resultFile, 'conflict');
    exit(0);
} catch (Throwable $exception) {
    while (DB::transactionLevel() > 0) {
        DB::rollBack();
    }
    file_put_contents($resultFile, get_class($exception));
    exit(1);
}
