<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Support\DemoMode;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class RefreshDemo extends Command
{
    protected $signature = 'sofra:demo-refresh {--only-if-empty : Do nothing when the demo already has data}';

    protected $description = 'Delete everything visitors did on the live demo and seed it again (demo mode only)';

    /** Every table with rows, children before the records they point to. */
    private const TABLES = [
        'sessions', 'password_reset_tokens', 'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs',
        'notifications', 'idempotency_keys', 'pickup_tokens', 'payments', 'ready_time_history', 'order_status_history',
        'order_item_preparation_events', 'order_item_options', 'order_items', 'orders', 'pickup_slots',
        'product_option_groups', 'option_choices', 'option_groups', 'products', 'menu_categories',
        'staff_memberships', 'stations', 'opening_hours', 'audit_logs', 'branches', 'restaurants',
        'business_categories', 'users',
    ];

    public function handle(): int
    {
        if (! DemoMode::enabled()) {
            $this->error('This deletes every order and account, so it runs only with SOFRA_DEMO_MODE=true.');

            return self::FAILURE;
        }

        if ($this->option('only-if-empty') && User::exists()) {
            $this->info('The demo already has data. Nothing was changed.');

            return self::SUCCESS;
        }

        // A real administrator means this is not a throwaway demo database.
        if (User::where('is_platform_admin', true)->where('email', 'not like', '%'.DemoMode::EMAIL_SUFFIX)->exists()) {
            $this->error('This database has an administrator who is not a demo account. Nothing was changed.');

            return self::FAILURE;
        }

        // Order events wait for the outer commit, so live updates stay off until after it.
        $broadcasting = config('broadcasting.default');
        config(['broadcasting.default' => 'null']);
        try {
            // All or nothing: visitors keep the old demo until the new one is complete, or if it fails.
            DB::transaction(function () {
                foreach (self::TABLES as $table) {
                    DB::table($table)->delete();
                }
                if ($this->call('sofra:demo-seed') !== self::SUCCESS) {
                    throw new RuntimeException('Seeding failed, so the previous demo data was kept.');
                }
            });
        } finally {
            config(['broadcasting.default' => $broadcasting]);
        }
        $this->info('The live demo is fresh.');

        return self::SUCCESS;
    }
}
