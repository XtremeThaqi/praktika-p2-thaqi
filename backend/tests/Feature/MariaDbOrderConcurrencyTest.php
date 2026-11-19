<?php

namespace Tests\Feature;

use App\Models\{Branch, PickupSlot, Restaurant};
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
            while (! file_exists($directory.DIRECTORY_SEPARATOR.'first') && microtime(true) < $deadline) usleep(20_000);
            $second = $this->startWorker($workerPath, $slot->id, $directory, 'second', 0);
            fclose($first['pipes'][0]); fclose($first['pipes'][1]); fclose($first['pipes'][2]);
            fclose($second['pipes'][0]); fclose($second['pipes'][1]); fclose($second['pipes'][2]);
            $this->assertSame(0, proc_close($first['process'])); $this->assertSame(0, proc_close($second['process']));
            $this->assertSame(1, PickupSlot::findOrFail($slot->id)->reserved_count);
            $results = [file_get_contents($directory.DIRECTORY_SEPARATOR.'first-result'), file_get_contents($directory.DIRECTORY_SEPARATOR.'second-result')]; sort($results);
            $this->assertSame(['full', 'reserved'], $results);
        } finally {
            foreach (glob($directory.DIRECTORY_SEPARATOR.'*') ?: [] as $file) @unlink($file);
            @rmdir($directory);
        }
    }

    /** @return array{process: resource, pipes: array<int, resource>} */
    private function startWorker(string $workerPath, int $slotId, string $directory, string $marker, int $holdSeconds): array
    {
        $command = implode(' ', array_map('escapeshellarg', [PHP_BINARY, $workerPath, (string) $slotId, $directory, $marker, (string) $holdSeconds]));
        $pipes = []; $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);
        return ['process' => $process, 'pipes' => $pipes];
    }
}
