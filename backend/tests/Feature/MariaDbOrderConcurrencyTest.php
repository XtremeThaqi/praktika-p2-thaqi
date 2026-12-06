<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\IdempotencyKey;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\PickupSlot;
use App\Models\PickupToken;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\User;
use App\Support\PickupTokenService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Tests\TestCase;

/**
 * This test deliberately uses two PHP worker processes and two independent
 * MariaDB connections. It is not run under SQLite, where row locks do not
 * provide the same concurrency guarantee.
 */
class MariaDbOrderConcurrencyTest extends TestCase
{
    // Do not wrap this test in the parent transaction: child workers must see
    // the committed slot row and acquire an actual MariaDB row lock.
    use DatabaseMigrations;

    public function test_two_customers_competing_for_the_last_slot_cannot_both_reserve_it(): void
    {
        if (config('database.default') !== 'mysql' || ! extension_loaded('pdo_mysql') || ! function_exists('proc_open')) {
            $this->markTestSkipped('Requires the isolated MariaDB phpunit configuration, pdo_mysql, and proc_open.');
        }

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'max_pickup_orders_per_slot' => 1]);
        $slot = PickupSlot::create(['branch_id' => $branch->id, 'starts_at_utc' => Carbon::parse('2030-01-01 10:00:00', 'UTC'), 'ends_at_utc' => Carbon::parse('2030-01-01 10:30:00', 'UTC'), 'capacity' => 1, 'reserved_count' => 0]);
        $directory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'sofra-order-lock-'.bin2hex(random_bytes(6));
        mkdir($directory, 0700, false);

        try {
            $workerPath = realpath(__DIR__.'/../Support/MariaDbSlotWorker.php');
            $first = $this->startWorker($workerPath, $slot->id, $directory, 'first', 2);
            $deadline = microtime(true) + 5;
            while (! file_exists($directory.DIRECTORY_SEPARATOR.'first') && microtime(true) < $deadline) {
                usleep(20_000);
            }
            $second = $this->startWorker($workerPath, $slot->id, $directory, 'second', 0);
            fclose($first['pipes'][0]);
            fclose($first['pipes'][1]);
            fclose($first['pipes'][2]);
            fclose($second['pipes'][0]);
            fclose($second['pipes'][1]);
            fclose($second['pipes'][2]);
            $this->assertSame(0, proc_close($first['process']));
            $this->assertSame(0, proc_close($second['process']));
            $this->assertSame(1, PickupSlot::findOrFail($slot->id)->reserved_count);
            $results = [file_get_contents($directory.DIRECTORY_SEPARATOR.'first-result'), file_get_contents($directory.DIRECTORY_SEPARATOR.'second-result')];
            sort($results);
            $this->assertSame(['full', 'reserved'], $results);
        } finally {
            foreach (glob($directory.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
                @unlink($file);
            }
            @rmdir($directory);
        }
    }

    public function test_two_concurrent_acceptances_produce_one_transition_and_one_history_entry(): void
    {
        if (config('database.default') !== 'mysql' || ! extension_loaded('pdo_mysql') || ! function_exists('proc_open')) {
            $this->markTestSkipped('Requires the isolated MariaDB phpunit configuration, pdo_mysql, and proc_open.');
        }

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $product = Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id]);
        $actor = User::factory()->create();
        $order = Order::create([
            'branch_id' => $branch->id,
            'customer_id' => $actor->id,
            'pickup_mode' => 'asap',
            'status' => Order::STATUS_PENDING,
            'status_version' => 1,
            'total_cents' => $product->price_cents,
        ]);
        $order->items()->create([
            'product_id' => $product->id,
            'product_name_snapshot' => $product->name,
            'quantity' => 1,
            'unit_price_cents' => $product->price_cents,
            'line_total_cents' => $product->price_cents,
        ]);
        $order->statusHistory()->create(['version' => 1, 'to_status' => 'pending', 'changed_at_utc' => now()->utc()]);

        $directory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'sofra-workflow-lock-'.bin2hex(random_bytes(6));
        mkdir($directory, 0700, false);

        try {
            $workerPath = realpath(__DIR__.'/../Support/MariaDbOrderWorkflowWorker.php');
            $deadline = now()->addMinutes(30)->utc()->toIso8601String();
            $first = $this->startWorkflowWorker($workerPath, $order->id, $actor->id, $deadline, $directory, 'first', 2);
            $waitDeadline = microtime(true) + 5;
            while (! file_exists($directory.DIRECTORY_SEPARATOR.'first') && microtime(true) < $waitDeadline) {
                usleep(20_000);
            }
            $second = $this->startWorkflowWorker($workerPath, $order->id, $actor->id, $deadline, $directory, 'second', 0);
            fclose($first['pipes'][0]);
            fclose($first['pipes'][1]);
            fclose($first['pipes'][2]);
            fclose($second['pipes'][0]);
            fclose($second['pipes'][1]);
            fclose($second['pipes'][2]);
            $this->assertSame(0, proc_close($first['process']));
            $this->assertSame(0, proc_close($second['process']));

            $results = [file_get_contents($directory.DIRECTORY_SEPARATOR.'first-result'), file_get_contents($directory.DIRECTORY_SEPARATOR.'second-result')];
            sort($results);
            $this->assertSame(['accepted', 'conflict'], $results);
            $stored = Order::with('statusHistory')->findOrFail($order->id);
            $this->assertSame(Order::STATUS_ACCEPTED, $stored->status);
            $this->assertSame([1, 2], $stored->statusHistory->pluck('version')->all());
            $this->assertSame(1, $stored->statusHistory->where('to_status', 'accepted')->count());
        } finally {
            foreach (glob($directory.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
                @unlink($file);
            }
            @rmdir($directory);
        }
    }

    public function test_two_concurrent_handovers_with_the_same_token_complete_once(): void
    {
        if (config('database.default') !== 'mysql' || ! extension_loaded('pdo_mysql') || ! function_exists('proc_open')) {
            $this->markTestSkipped('Requires the isolated MariaDB phpunit configuration, pdo_mysql, and proc_open.');
        }

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $product = Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id]);
        $customer = User::factory()->create();
        $firstActor = User::factory()->create();
        $secondActor = User::factory()->create();

        $order = Order::create([
            'branch_id' => $branch->id,
            'customer_id' => $customer->id,
            'pickup_mode' => 'asap',
            'status' => Order::STATUS_READY,
            'status_version' => 4,
            'total_cents' => $product->price_cents,
            'estimated_ready_at_utc' => now()->addMinutes(30)->utc(),
            'packaging_confirmed_at_utc' => now()->utc(),
            'packaging_confirmed_by' => $firstActor->id,
        ]);
        $order->items()->create([
            'product_id' => $product->id,
            'product_name_snapshot' => $product->name,
            'quantity' => 1,
            'unit_price_cents' => $product->price_cents,
            'line_total_cents' => $product->price_cents,
            'preparation_status' => OrderItem::PREPARATION_COMPLETED,
            'preparation_started_at_utc' => now()->subMinutes(10)->utc(),
            'preparation_completed_at_utc' => now()->subMinutes(5)->utc(),
            'completed_by' => $firstActor->id,
        ]);
        foreach ([
            [1, null, Order::STATUS_PENDING],
            [2, Order::STATUS_PENDING, Order::STATUS_ACCEPTED],
            [3, Order::STATUS_ACCEPTED, Order::STATUS_PREPARING],
            [4, Order::STATUS_PREPARING, Order::STATUS_READY],
        ] as [$version, $from, $to]) {
            $order->statusHistory()->create([
                'version' => $version,
                'from_status' => $from,
                'to_status' => $to,
                'changed_at_utc' => now()->utc(),
            ]);
        }
        $order->payment()->create([
            'status' => Payment::STATUS_PAID,
            'amount_cents' => $product->price_cents,
            'paid_at_utc' => now()->utc(),
            'recorded_by' => $firstActor->id,
        ]);

        $tokens = app(PickupTokenService::class);
        $code = $tokens->reveal($tokens->issue($order));

        $directory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'sofra-handover-lock-'.bin2hex(random_bytes(6));
        mkdir($directory, 0700, false);
        $first = null;
        $second = null;

        try {
            $workerPath = realpath(__DIR__.'/../Support/MariaDbPickupHandoverWorker.php');
            $first = $this->startHandoverWorker($workerPath, $order->id, $firstActor->id, $code, $directory, 'first', 2);
            $waitDeadline = microtime(true) + 5;
            while (! file_exists($directory.DIRECTORY_SEPARATOR.'first') && microtime(true) < $waitDeadline) {
                usleep(20_000);
            }
            $this->assertFileExists(
                $directory.DIRECTORY_SEPARATOR.'first',
                'The first worker did not acquire the order lock before the race started.'
            );
            $second = $this->startHandoverWorker($workerPath, $order->id, $secondActor->id, $code, $directory, 'second', 0);
            $firstExit = $this->finishHandoverWorker($first);
            $first = null;
            $secondExit = $this->finishHandoverWorker($second);
            $second = null;
            $this->assertSame(0, $firstExit);
            $this->assertSame(0, $secondExit);

            $firstResult = trim(file_get_contents($directory.DIRECTORY_SEPARATOR.'first-result'));
            $secondResult = trim(file_get_contents($directory.DIRECTORY_SEPARATOR.'second-result'));
            $results = [$firstResult, $secondResult];
            sort($results);
            $this->assertSame(['completed', 'conflict'], $results);

            $winner = $firstResult === 'completed' ? $firstActor : $secondActor;
            $loser = $firstResult === 'completed' ? $secondActor : $firstActor;
            $stored = Order::with(['statusHistory', 'payment', 'pickupToken'])->findOrFail($order->id);

            $this->assertSame(Order::STATUS_COMPLETED, $stored->status);
            $this->assertSame(5, $stored->status_version);
            $this->assertNotNull($stored->completed_at_utc);
            $this->assertSame($winner->id, $stored->completed_by);
            $this->assertNotSame($loser->id, $stored->completed_by);
            $this->assertSame(Payment::STATUS_PAID, $stored->payment->status);
            $this->assertNotNull($stored->pickupToken->used_at_utc);
            $this->assertSame($winner->id, $stored->pickupToken->used_by);
            $this->assertSame([1, 2, 3, 4, 5], $stored->statusHistory->pluck('version')->all());
            $this->assertSame(1, $stored->statusHistory->where('to_status', Order::STATUS_COMPLETED)->count());

            $completedHistory = $stored->statusHistory->firstWhere('to_status', Order::STATUS_COMPLETED);
            $this->assertNotNull($completedHistory);
            $this->assertSame($winner->id, (int) $completedHistory->changed_by);
            $this->assertNotNull($completedHistory->changed_at_utc);
        } finally {
            if ($first !== null) {
                $this->finishHandoverWorker($first);
            }
            if ($second !== null) {
                $this->finishHandoverWorker($second);
            }
            foreach (glob($directory.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
                @unlink($file);
            }
            @rmdir($directory);
        }
    }

    public function test_two_simultaneous_requests_with_the_same_idempotency_key_create_one_order(): void
    {
        if (config('database.default') !== 'mysql' || ! extension_loaded('pdo_mysql') || ! function_exists('proc_open')) {
            $this->markTestSkipped('Requires the isolated MariaDB phpunit configuration, pdo_mysql, and proc_open.');
        }

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'status' => Branch::STATUS_ACTIVE,
            'timezone' => 'UTC',
            'pickup_enabled' => true,
            'slot_interval_minutes' => 30,
            'advance_booking_days' => 2,
            'max_pickup_orders_per_slot' => 8,
        ]);
        foreach (range(1, 7) as $weekday) {
            OpeningHour::create(['branch_id' => $branch->id, 'weekday' => $weekday, 'opens_at' => '00:00', 'closes_at' => '23:59']);
        }
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $product = Product::factory()->create([
            'branch_id' => $branch->id,
            'menu_category_id' => $category->id,
            'price_cents' => 800,
            'is_available' => true,
        ]);
        $customer = User::factory()->create();
        $key = 'concurrent-idempotency-'.bin2hex(random_bytes(6));

        $directory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'sofra-order-idempotency-'.bin2hex(random_bytes(6));
        mkdir($directory, 0700, false);
        $first = null;
        $second = null;

        try {
            $workerPath = realpath(__DIR__.'/../Support/MariaDbOrderPlacementWorker.php');
            $first = $this->startOrderPlacementWorker($workerPath, $customer->id, $branch->id, $product->id, $key, $directory, 'first');
            $second = $this->startOrderPlacementWorker($workerPath, $customer->id, $branch->id, $product->id, $key, $directory, 'second');

            $deadline = microtime(true) + 10;
            while ((! file_exists($directory.DIRECTORY_SEPARATOR.'first-ready') || ! file_exists($directory.DIRECTORY_SEPARATOR.'second-ready')) && microtime(true) < $deadline) {
                usleep(20_000);
            }
            $this->assertFileExists($directory.DIRECTORY_SEPARATOR.'first-ready');
            $this->assertFileExists($directory.DIRECTORY_SEPARATOR.'second-ready');
            file_put_contents($directory.DIRECTORY_SEPARATOR.'go', 'go');

            $firstExit = $this->finishHandoverWorker($first);
            $first = null;
            $secondExit = $this->finishHandoverWorker($second);
            $second = null;

            $results = [
                json_decode((string) file_get_contents($directory.DIRECTORY_SEPARATOR.'first-result'), true),
                json_decode((string) file_get_contents($directory.DIRECTORY_SEPARATOR.'second-result'), true),
            ];
            $statuses = array_column($results, 'status');
            sort($statuses);

            $this->assertSame(0, $firstExit, 'The first worker crashed: '.json_encode($results[0]));
            $this->assertSame(0, $secondExit, 'The second worker crashed: '.json_encode($results[1]));
            $this->assertSame([200, 201], $statuses, 'A simultaneous retry must return the original order instead of failing: '.json_encode($results));

            $this->assertSame(1, Order::count());
            $this->assertSame(1, IdempotencyKey::where('user_id', $customer->id)->where('key', $key)->count());
            $this->assertSame(1, PickupToken::count());
            $this->assertSame($results[0]['order_id'], $results[1]['order_id']);
        } finally {
            if ($first !== null) {
                $this->finishHandoverWorker($first);
            }
            if ($second !== null) {
                $this->finishHandoverWorker($second);
            }
            foreach (glob($directory.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
                @unlink($file);
            }
            @rmdir($directory);
        }
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startWorker(string $workerPath, int $slotId, string $directory, string $marker, int $holdSeconds): array
    {
        $command = implode(' ', array_map('escapeshellarg', [PHP_BINARY, $workerPath, (string) $slotId, $directory, $marker, (string) $holdSeconds]));
        $pipes = [];
        $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);

        return ['process' => $process, 'pipes' => $pipes];
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startWorkflowWorker(string $workerPath, int $orderId, int $actorId, string $deadline, string $directory, string $marker, int $holdSeconds): array
    {
        $command = implode(' ', array_map('escapeshellarg', [PHP_BINARY, $workerPath, (string) $orderId, (string) $actorId, $deadline, $directory, $marker, (string) $holdSeconds]));
        $pipes = [];
        $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);

        return ['process' => $process, 'pipes' => $pipes];
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startHandoverWorker(string $workerPath, int $orderId, int $actorId, string $code, string $directory, string $marker, int $holdSeconds): array
    {
        $command = implode(' ', array_map('escapeshellarg', [PHP_BINARY, $workerPath, (string) $orderId, (string) $actorId, $code, $directory, $marker, (string) $holdSeconds]));
        $pipes = [];
        $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);

        return ['process' => $process, 'pipes' => $pipes];
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startOrderPlacementWorker(string $workerPath, int $userId, int $branchId, int $productId, string $key, string $directory, string $marker): array
    {
        $command = implode(' ', array_map('escapeshellarg', [PHP_BINARY, $workerPath, (string) $userId, (string) $branchId, (string) $productId, $key, $directory, $marker]));
        $pipes = [];
        $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);

        return ['process' => $process, 'pipes' => $pipes];
    }

    /** @param array{process: resource, pipes: array<int, resource>} $worker */
    private function finishHandoverWorker(array $worker): int
    {
        foreach ($worker['pipes'] as $pipe) {
            if (is_resource($pipe)) {
                fclose($pipe);
            }
        }

        return proc_close($worker['process']);
    }
}
