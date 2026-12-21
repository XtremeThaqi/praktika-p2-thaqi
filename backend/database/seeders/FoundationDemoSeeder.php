<?php

namespace Database\Seeders;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\OpeningHour;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use App\Support\DemoMode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class FoundationDemoSeeder extends Seeder
{
    /**
     * Fictional, varied opening hours (branch timezone, Europe/Belgrade) so
     * "Open now" changes the directory through the day: a bakery that opens
     * early, a cafe with daytime hours, pizzerias into the evening, a fast-food
     * branch past midnight and a traditional kitchen closed on Sundays.
     *
     * @var array<string, array<int, array{string, string, bool}|null>>
     */
    private const OPENING_HOURS = [
        'demo-furra-drita/qender' => [1 => ['06:00', '15:00', false], 2 => ['06:00', '15:00', false], 3 => ['06:00', '15:00', false], 4 => ['06:00', '15:00', false], 5 => ['06:00', '15:00', false], 6 => ['06:00', '15:00', false], 7 => ['07:00', '13:00', false]],
        'demo-kafe-panorama/qender' => [1 => ['07:30', '19:00', false], 2 => ['07:30', '19:00', false], 3 => ['07:30', '19:00', false], 4 => ['07:30', '19:00', false], 5 => ['07:30', '19:00', false], 6 => ['09:00', '19:00', false], 7 => ['09:00', '19:00', false]],
        'demo-kafe-panorama/oborr' => [1 => ['07:30', '19:00', false], 2 => ['07:30', '19:00', false], 3 => ['07:30', '19:00', false], 4 => ['07:30', '19:00', false], 5 => ['07:30', '19:00', false], 6 => ['09:00', '19:00', false], 7 => ['09:00', '19:00', false]],
        'demo-pizzeria-ardhi/qender' => [1 => ['11:00', '23:00', false], 2 => ['11:00', '23:00', false], 3 => ['11:00', '23:00', false], 4 => ['11:00', '23:00', false], 5 => ['11:00', '23:00', false], 6 => ['11:00', '23:00', false], 7 => ['11:00', '23:00', false]],
        'demo-pizzeria-ardhi/stacion' => [1 => ['12:00', '22:00', false], 2 => ['12:00', '22:00', false], 3 => ['12:00', '22:00', false], 4 => ['12:00', '22:00', false], 5 => ['12:00', '22:00', false], 6 => ['12:00', '22:00', false], 7 => ['12:00', '22:00', false]],
        'demo-laboratori-i-shpejte/qender' => [1 => ['10:00', '01:00', true], 2 => ['10:00', '01:00', true], 3 => ['10:00', '01:00', true], 4 => ['10:00', '01:00', true], 5 => ['10:00', '01:00', true], 6 => ['10:00', '01:00', true], 7 => ['10:00', '01:00', true]],
        'demo-kuzhina-lisi/qender' => [1 => ['12:00', '22:00', false], 2 => ['12:00', '22:00', false], 3 => ['12:00', '22:00', false], 4 => ['12:00', '22:00', false], 5 => ['12:00', '22:00', false], 6 => ['12:00', '22:00', false], 7 => null],
    ];

    /** The description the demo restaurants had before they got their own; replaced on the next run. */
    public const LEGACY_RESTAURANT_DESCRIPTION = 'Fictional restaurant for Sofra development and testing.';

    private const LEGACY_PICKUP_INSTRUCTIONS = 'Fictional demo pickup point. Present your pickup code at the counter.';

    /** The names the demo customers had before; a name still in that form is replaced on the next run. */
    private const LEGACY_CUSTOMER_NAMES = ['Demo Customer One', 'Demo Customer Two'];

    public const PICKUP_INSTRUCTIONS = 'Show your pickup code at the counter and pay when you collect.';

    /**
     * Fictional restaurants. Each is recognised as ours by its reserved
     * slug together with its slug@demo.sofra.invalid contact address.
     *
     * @var array<int, array{slug: string, name: string, category: string, description: string}>
     */
    public const RESTAURANTS = [
        ['slug' => 'demo-pizzeria-ardhi', 'name' => 'Demo Pizzeria Ardhi', 'category' => 'pizzeria', 'description' => 'Wood-fired pizzas on slow-proved dough, with bright tomato sauce and a blistered crust.'],
        ['slug' => 'demo-kuzhina-lisi', 'name' => 'Demo Kuzhina Lisi', 'category' => 'traditional-restaurant', 'description' => 'Home-style cooking: clay-pot bean stew, stuffed peppers and fresh salads.'],
        ['slug' => 'demo-furra-drita', 'name' => 'Demo Furra Drita', 'category' => 'bakery', 'description' => 'A neighbourhood bakery with flaky pastries, butter croissants and coffee from early morning.'],
        ['slug' => 'demo-laboratori-i-shpejte', 'name' => 'Demo Laboratori i Shpejtë', 'category' => 'fast-food', 'description' => 'Juicy burgers, crisp fries and quick bites, cooked to order until late.'],
        ['slug' => 'demo-kafe-panorama', 'name' => 'Demo Kafe Panorama', 'category' => 'cafe', 'description' => 'Espresso, creamy cappuccino and something sweet, from breakfast to early evening.'],
    ];

    /**
     * The demo restaurants this seeder created.
     *
     * @return Builder<Restaurant>
     */
    public static function demoRestaurants(): Builder
    {
        return Restaurant::query()->where(function (Builder $query) {
            foreach (array_column(self::RESTAURANTS, 'slug') as $slug) {
                $query->orWhere(fn (Builder $pair) => $pair->where('slug', $slug)->where('contact_email', self::contactEmail($slug)));
            }
        });
    }

    public static function contactEmail(string $slug): string
    {
        return $slug.'@demo.sofra.invalid';
    }

    public const BRANCH_ADDRESS_PREFIX = 'Rruga Demo ';

    public function run(): void
    {
        $categories = [
            'pizzeria' => 'Pizzeria',
            'fast-food' => 'Fast food',
            'traditional-restaurant' => 'Traditional restaurant',
            'cafe' => 'Cafe',
            'bakery' => 'Bakery',
            'dessert-shop' => 'Dessert shop',
        ];

        foreach ($categories as $slug => $name) {
            BusinessCategory::firstOrCreate(['slug' => $slug], ['name' => $name]);
        }

        foreach (self::RESTAURANTS as $data) {
            $restaurant = Restaurant::firstOrCreate(
                ['slug' => $data['slug']],
                [
                    'name' => $data['name'],
                    'business_category_id' => BusinessCategory::where('slug', $data['category'])->firstOrFail()->id,
                    'description' => $data['description'],
                    'contact_email' => self::contactEmail($data['slug']),
                ],
            );

            if ($restaurant->contact_email !== self::contactEmail($data['slug'])) {
                throw new \RuntimeException("The reserved demo restaurant slug {$data['slug']} belongs to a non-demo record.");
            }

            // Databases seeded before the demo copy was written get it now; an edited description is kept.
            if ($restaurant->description === self::LEGACY_RESTAURANT_DESCRIPTION) {
                $restaurant->forceFill(['description' => $data['description']])->save();
            }

            // Publish only our own fictional records. A manually created record that
            // happens to share a slug is left untouched.
            if ($restaurant->status === Restaurant::STATUS_PENDING
                && $restaurant->approved_at === null) {
                $restaurant->forceFill([
                    'status' => Restaurant::STATUS_APPROVED,
                    'approved_at' => now()->utc(),
                ])->save();
            }
        }

        $branches = [
            ['restaurant' => 'demo-pizzeria-ardhi', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 1'],
            // One branch sits in a second fictional-data city so the directory's city filter has a choice to offer.
            ['restaurant' => 'demo-pizzeria-ardhi', 'slug' => 'stacion', 'name' => 'Stacion', 'address' => 'Rruga Demo 2', 'city' => 'Prishtinë'],
            ['restaurant' => 'demo-kuzhina-lisi', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 3'],
            ['restaurant' => 'demo-furra-drita', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 4'],
            ['restaurant' => 'demo-laboratori-i-shpejte', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 5'],
            ['restaurant' => 'demo-kafe-panorama', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 6'],
            ['restaurant' => 'demo-kafe-panorama', 'slug' => 'oborr', 'name' => 'Oborr (i mbyllur)', 'address' => 'Rruga Demo 7'],
        ];

        foreach ($branches as $data) {
            $restaurant = Restaurant::where('slug', $data['restaurant'])->firstOrFail();
            $branch = Branch::firstOrCreate(
                ['restaurant_id' => $restaurant->id, 'slug' => $data['slug']],
                [
                    'name' => $data['name'],
                    'address_line_1' => $data['address'],
                    'city' => $data['city'] ?? 'Lipjan',
                    'contact_email' => $data['restaurant'].'-'.$data['slug'].'@demo.sofra.invalid',
                    'pickup_instructions' => self::PICKUP_INSTRUCTIONS,
                ],
            );

            if (! $branch->wasRecentlyCreated && ! $this->isDemoBranch($branch)) {
                throw new \RuntimeException("The reserved demo branch {$data['restaurant']}/{$data['slug']} belongs to a non-demo record.");
            }

            if ($branch->wasRecentlyCreated && $data['slug'] === 'oborr') {
                $branch->forceFill([
                    'status' => Branch::STATUS_SUSPENDED,
                    'pickup_enabled' => false,
                    'pickup_instructions' => 'This fictional branch is intentionally closed for the demo edge case.',
                ])->save();
            }

            if ($this->isDemoBranch($branch)) {
                if ($branch->pickup_instructions === self::LEGACY_PICKUP_INSTRUCTIONS) {
                    $branch->forceFill(['pickup_instructions' => self::PICKUP_INSTRUCTIONS])->save();
                }
                // Databases seeded before the second city was added move the branch on the next run.
                $city = $data['city'] ?? 'Lipjan';
                if ($branch->city !== $city) {
                    $branch->forceFill(['city' => $city])->save();
                }
                // Some local PHP builds do not ship the Europe/Pristina alias.
                // Europe/Belgrade has the same offset and DST rules.
                if (! in_array($branch->timezone, timezone_identifiers_list(), true)) {
                    $branch->forceFill(['timezone' => 'Europe/Belgrade'])->save();
                }
                $this->ensureOpeningHours($branch, $this->openingHours($data['restaurant'].'/'.$data['slug']));
            }
        }

        $users = [
            'manager@demo.sofra.invalid' => 'Demo Manager',
            'kitchen@demo.sofra.invalid' => 'Demo Kitchen',
            'pickup@demo.sofra.invalid' => 'Demo Pickup',
            // Fictional customers with everyday Albanian names, so order cards read like real ones.
            'customer-one@demo.sofra.invalid' => 'Arta Krasniqi',
            'customer-two@demo.sofra.invalid' => 'Blerim Gashi',
        ];

        foreach ($users as $email => $name) {
            $user = User::firstOrCreate(
                ['email' => $email],
                ['name' => $name, 'password' => Str::random(48)],
            );
            if (in_array($user->name, self::LEGACY_CUSTOMER_NAMES, true)) {
                $user->update(['name' => $name]);
            }
        }

        $this->ensureAdministrator();

        $pizzeria = Restaurant::where('slug', 'demo-pizzeria-ardhi')->firstOrFail();
        $pizzeriaCenter = Branch::where('restaurant_id', $pizzeria->id)->where('slug', 'qender')->firstOrFail();
        $pizzeriaStation = Branch::where('restaurant_id', $pizzeria->id)->where('slug', 'stacion')->firstOrFail();
        $kuzhina = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-kuzhina-lisi'))
            ->where('slug', 'qender')->firstOrFail();
        $burger = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-laboratori-i-shpejte'))
            ->where('slug', 'qender')->firstOrFail();
        $cafe = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-kafe-panorama'))
            ->where('slug', 'qender')->firstOrFail();
        $bakery = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-furra-drita'))
            ->where('slug', 'qender')->firstOrFail();

        $assignments = [
            ['email' => 'manager@demo.sofra.invalid', 'branch' => $pizzeriaCenter, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'manager@demo.sofra.invalid', 'branch' => $pizzeriaStation, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'kitchen@demo.sofra.invalid', 'branch' => $pizzeriaCenter, 'role' => StaffMembership::ROLE_KITCHEN],
            ['email' => 'kitchen@demo.sofra.invalid', 'branch' => $pizzeriaStation, 'role' => StaffMembership::ROLE_KITCHEN],
            ['email' => 'pickup@demo.sofra.invalid', 'branch' => $pizzeriaStation, 'role' => StaffMembership::ROLE_PICKUP],
            ['email' => 'pickup@demo.sofra.invalid', 'branch' => $pizzeriaCenter, 'role' => StaffMembership::ROLE_PICKUP],
            ['email' => 'manager@demo.sofra.invalid', 'branch' => $kuzhina, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'kitchen@demo.sofra.invalid', 'branch' => $kuzhina, 'role' => StaffMembership::ROLE_KITCHEN],
            ['email' => 'pickup@demo.sofra.invalid', 'branch' => $kuzhina, 'role' => StaffMembership::ROLE_PICKUP],
            ['email' => 'manager@demo.sofra.invalid', 'branch' => $burger, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'kitchen@demo.sofra.invalid', 'branch' => $burger, 'role' => StaffMembership::ROLE_KITCHEN],
            ['email' => 'manager@demo.sofra.invalid', 'branch' => $cafe, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'kitchen@demo.sofra.invalid', 'branch' => $cafe, 'role' => StaffMembership::ROLE_KITCHEN],
            ['email' => 'manager@demo.sofra.invalid', 'branch' => $bakery, 'role' => StaffMembership::ROLE_MANAGER],
        ];

        foreach ($assignments as $assignment) {
            StaffMembership::firstOrCreate(
                [
                    'user_id' => User::where('email', $assignment['email'])->firstOrFail()->id,
                    'branch_id' => $assignment['branch']->id,
                ],
                ['role' => $assignment['role']],
            );
        }

        // Menu seeding is optional; when it has already created the main station
        // ("Pizza oven"), scope the demo kitchen user so station isolation can be demonstrated.
        $demoStation = Station::where('branch_id', $pizzeriaCenter->id)->where('slug', 'demo-menu-kitchen')->first();
        if ($demoStation) {
            StaffMembership::where('user_id', User::where('email', 'kitchen@demo.sofra.invalid')->firstOrFail()->id)
                ->where('branch_id', $pizzeriaCenter->id)
                ->where('role', StaffMembership::ROLE_KITCHEN)
                ->whereNull('station_id')
                ->update(['station_id' => $demoStation->id]);
        }
    }

    private function isDemoBranch(Branch $branch): bool
    {
        return $branch->address_line_1 !== null
            && str_starts_with($branch->address_line_1, self::BRANCH_ADDRESS_PREFIX);
    }

    public const ADMIN_EMAIL = 'admin@demo.sofra.invalid';

    /**
     * The fictional platform administrator. Like the other demo accounts it has
     * no usable password until sofra:demo-passwords sets one. Admin rights are
     * granted only to the account this seeder creates, and that is audited the
     * same way as sofra:admin-create.
     */
    private function ensureAdministrator(): void
    {
        $admin = User::firstOrCreate(
            ['email' => self::ADMIN_EMAIL],
            ['name' => 'Demo Administrator', 'password' => Str::random(48)],
        );

        if ($admin->wasRecentlyCreated) {
            $admin->forceFill(['is_platform_admin' => true])->save();
            AuditLog::create([
                'actor_user_id' => null,
                'subject_type' => 'user',
                'subject_id' => $admin->id,
                'action' => 'administrator_provisioned_demo',
                'before_state' => null,
                'after_state' => ['is_platform_admin' => true],
            ]);

            return;
        }

        if (! $admin->is_platform_admin) {
            throw new \RuntimeException('The reserved demo administrator address '.self::ADMIN_EMAIL.' belongs to a non-administrator account.');
        }
    }

    /**
     * On the live demo one restaurant never closes, so a visitor can order at any hour.
     *
     * @return array<int, array{string, string, bool}|null>
     */
    private function openingHours(string $branch): array
    {
        return DemoMode::enabled() && $branch === 'demo-pizzeria-ardhi/qender'
            ? array_fill(1, 7, ['00:00', '00:00', true])
            : self::OPENING_HOURS[$branch];
    }

    private function ensureOpeningHours(Branch $branch, array $schedule): void
    {
        // Preserve manually configured hours. The demo writes its schedule when the
        // branch has no hours, or still has the round-the-clock set earlier demo
        // versions generated (7 records of 00:00-23:59).
        $existing = $branch->openingHours()->get();
        $generated = $existing->count() === 7
            && $existing->every(fn (OpeningHour $hour) => substr($hour->opens_at, 0, 5) === '00:00'
                && substr($hour->closes_at, 0, 5) === '23:59' && ! $hour->closes_next_day);
        if ($existing->isNotEmpty() && ! $generated) {
            return;
        }

        $branch->openingHours()->delete();
        foreach ($schedule as $weekday => $hours) {
            if ($hours === null) {
                continue;
            }
            [$opens, $closes, $nextDay] = $hours;
            OpeningHour::create(['branch_id' => $branch->id, 'weekday' => $weekday, 'opens_at' => $opens, 'closes_at' => $closes, 'closes_next_day' => $nextDay]);
        }
    }
}
