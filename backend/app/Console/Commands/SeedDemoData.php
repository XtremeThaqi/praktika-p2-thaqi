<?php

namespace App\Console\Commands;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\OptionGroup;
use App\Models\Order;
use App\Models\PickupSlot;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Database\Seeders\FoundationDemoSeeder;
use Database\Seeders\MenuDemoSeeder;
use Database\Seeders\OrderDemoSeeder;
use Illuminate\Console\Command;

class SeedDemoData extends Command
{
    protected $signature = 'sofra:demo-seed';

    protected $description = 'Create the fictional local demonstration dataset (local environment only)';

    public function handle(): int
    {
        if (! app()->environment('local')) {
            $this->error('This command is available only in the local environment.');
            $this->line('Use the normal migrations and trusted provisioning commands for other environments.');

            return self::FAILURE;
        }

        // Seeding historical fixtures must not depend on a running Reverb server.
        // Restore the configured driver when the command returns or throws.
        $previousBroadcasting = config('broadcasting.default');
        config(['broadcasting.default' => 'null']);

        try {
            foreach ([FoundationDemoSeeder::class, MenuDemoSeeder::class, OrderDemoSeeder::class] as $seeder) {
                if ($this->call('db:seed', ['--class' => $seeder, '--force' => true]) !== self::SUCCESS) {
                    $this->error("Demo seeding stopped while running {$seeder}.");

                    return self::FAILURE;
                }
            }
        } finally {
            config(['broadcasting.default' => $previousBroadcasting]);
        }

        $pizzeriaCenter = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-pizzeria-ardhi'))
            ->where('slug', 'qender')
            ->first();

        $this->info('Fictional Sofra demo data is ready.');
        $this->table(['Record', 'Count'], [
            ['Business categories', BusinessCategory::count()],
            ['Published demo restaurants', Restaurant::where('status', Restaurant::STATUS_APPROVED)->where('description', FoundationDemoSeeder::RESTAURANT_DESCRIPTION)->count()],
            ['Demo restaurants', Restaurant::where('description', FoundationDemoSeeder::RESTAURANT_DESCRIPTION)->count()],
            ['Demo branches', Branch::where('address_line_1', 'like', FoundationDemoSeeder::BRANCH_ADDRESS_PREFIX.'%')->count()],
            ['Opening-hour rows', OpeningHour::whereHas('branch', fn ($query) => $query->where('address_line_1', 'like', FoundationDemoSeeder::BRANCH_ADDRESS_PREFIX.'%'))->count()],
            ['Demo users', User::where('email', 'like', '%@demo.sofra.invalid')->count()],
            ['Staff memberships', StaffMembership::whereHas('user', fn ($query) => $query->where('email', 'like', '%@demo.sofra.invalid'))->count()],
            ['Menu categories', MenuCategory::where('slug', 'demo-menu-selection')->count()],
            ['Products', Product::where('slug', 'like', 'demo-menu-item-%')->count()],
            ['Unavailable products', Product::where('slug', 'like', 'demo-menu-item-%')->where('is_available', false)->count()],
            ['Option groups', OptionGroup::where('slug', 'like', 'demo-menu-%')->count()],
            ['Orders', Order::whereHas('customer', fn ($query) => $query->where('email', 'like', '%@demo.sofra.invalid'))->count()],
            ['Fully reserved slots', PickupSlot::whereColumn('reserved_count', 'capacity')->count()],
        ]);

        if ($pizzeriaCenter !== null) {
            $this->line("Main demonstration branch: Demo Pizzeria Ardhi / Qendër (branch id {$pizzeriaCenter->id}).");
            $this->line('Customer tracking, kitchen and pickup routes use this branch id.');
        }

        $this->line('Accounts use the five fictional @demo.sofra.invalid addresses. Set their local passwords with php artisan sofra:demo-passwords.');
        $this->line('Create the platform administrator separately with php artisan sofra:admin-create.');

        return self::SUCCESS;
    }
}
