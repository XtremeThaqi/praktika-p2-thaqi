<?php

declare(strict_types=1);

use App\Http\Controllers\Api\OrderController;
use App\Models\User;
use App\Support\ManagementInput;
use App\Support\MenuPrice;
use App\Support\OrderStatePublisher;
use App\Support\PickupTokenService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Tests\Support\TestDatabaseSafety;

[$script, $userId, $branchId, $productId, $key, $directory, $marker] = $argv + [null, null, null, null, null, null, null];
$database = getenv('DB_DATABASE') ?: '';
$host = getenv('DB_HOST') ?: '127.0.0.1';

require_once __DIR__.'/TestDatabaseSafety.php';
$remoteHost = getenv(TestDatabaseSafety::REMOTE_HOST_VARIABLE) ?: null;

if ($database !== 'praktika_p2_test' || ! TestDatabaseSafety::allowsHost($host, $remoteHost)) {
    fwrite(STDERR, "Unsafe MariaDB worker configuration.\n");
    exit(2);
}

$resultFile = $directory.DIRECTORY_SEPARATOR.$marker.'-result';

try {
    require __DIR__.'/../../vendor/autoload.php';
    $app = require __DIR__.'/../../bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();

    if (config('database.default') !== 'mysql' || config('database.connections.mysql.database') !== 'praktika_p2_test') {
        throw new RuntimeException('Refusing to run outside the isolated MariaDB test database.');
    }

    $user = User::findOrFail((int) $userId);

    // Both workers must reach the idempotency-key lookup at the same time so
    // they reproduce the real double-submit lock ordering.
    file_put_contents($directory.DIRECTORY_SEPARATOR.$marker.'-ready', 'ready');
    $deadline = microtime(true) + 10;
    while (! file_exists($directory.DIRECTORY_SEPARATOR.'go') && microtime(true) < $deadline) {
        usleep(10_000);
    }

    $payload = [
        'branch_id' => (int) $branchId,
        'pickup_mode' => 'asap',
        'expected_total_cents' => 800,
        'lines' => [[
            'product_id' => (int) $productId,
            'choice_ids' => [],
            'quantity' => 1,
            'note' => null,
        ]],
    ];

    $request = Request::create('/api/orders', 'POST', $payload, [], [], [
        'HTTP_ACCEPT' => 'application/json',
        'HTTP_IDEMPOTENCY_KEY' => (string) $key,
    ]);
    $request->setUserResolver(fn () => $user);

    $response = $app->make(OrderController::class)->store(
        $request,
        $app->make(ManagementInput::class),
        $app->make(MenuPrice::class),
        $app->make(PickupTokenService::class),
        $app->make(OrderStatePublisher::class),
    );

    $body = $response->getData(true);
    file_put_contents($resultFile, json_encode([
        'status' => $response->getStatusCode(),
        'idempotent' => $body['idempotent'] ?? false,
        'order_id' => $body['data']['id'] ?? null,
    ]));
    exit(0);
} catch (Throwable $exception) {
    file_put_contents($resultFile, json_encode([
        'status' => 500,
        'exception' => get_class($exception),
        'message' => $exception->getMessage(),
    ]));
    exit(1);
}
