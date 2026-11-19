<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class FoundationDemoSeeder extends Seeder
{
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

        $restaurants = [
            ['slug' => 'demo-pizzeria-ardhi', 'name' => 'Demo Pizzeria Ardhi', 'category' => 'pizzeria'],
            ['slug' => 'demo-kuzhina-lisi', 'name' => 'Demo Kuzhina Lisi', 'category' => 'traditional-restaurant'],
            ['slug' => 'demo-furra-drita', 'name' => 'Demo Furra Drita', 'category' => 'bakery'],
        ];

        foreach ($restaurants as $data) {
            Restaurant::firstOrCreate(
                ['slug' => $data['slug']],
                [
                    'name' => $data['name'],
                    'business_category_id' => BusinessCategory::where('slug', $data['category'])->firstOrFail()->id,
                    'description' => 'Fictional restaurant for Sofra development and testing.',
                ],
            );
        }

        $branches = [
            ['restaurant' => 'demo-pizzeria-ardhi', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 1'],
            ['restaurant' => 'demo-pizzeria-ardhi', 'slug' => 'stacion', 'name' => 'Stacion', 'address' => 'Rruga Demo 2'],
            ['restaurant' => 'demo-kuzhina-lisi', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 3'],
            ['restaurant' => 'demo-furra-drita', 'slug' => 'qender', 'name' => 'Qendër', 'address' => 'Rruga Demo 4'],
        ];

        foreach ($branches as $data) {
            $restaurant = Restaurant::where('slug', $data['restaurant'])->firstOrFail();
            Branch::firstOrCreate(
                ['restaurant_id' => $restaurant->id, 'slug' => $data['slug']],
                ['name' => $data['name'], 'address_line_1' => $data['address'], 'city' => 'Lipjan'],
            );
        }

        $users = [
            'manager@demo.sofra.invalid' => 'Demo Manager',
            'kitchen@demo.sofra.invalid' => 'Demo Kitchen',
            'pickup@demo.sofra.invalid' => 'Demo Pickup',
            'customer-one@demo.sofra.invalid' => 'Demo Customer One',
            'customer-two@demo.sofra.invalid' => 'Demo Customer Two',
        ];

        foreach ($users as $email => $name) {
            User::firstOrCreate(
                ['email' => $email],
                ['name' => $name, 'password' => Str::random(48)],
            );
        }

        $pizzeria = Restaurant::where('slug', 'demo-pizzeria-ardhi')->firstOrFail();
        $center = Branch::where('restaurant_id', $pizzeria->id)->where('slug', 'qender')->firstOrFail();
        $station = Branch::where('restaurant_id', $pizzeria->id)->where('slug', 'stacion')->firstOrFail();

        $assignments = [
            ['email' => 'manager@demo.sofra.invalid', 'branch_id' => $center->id, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'manager@demo.sofra.invalid', 'branch_id' => $station->id, 'role' => StaffMembership::ROLE_MANAGER],
            ['email' => 'kitchen@demo.sofra.invalid', 'branch_id' => $center->id, 'role' => StaffMembership::ROLE_KITCHEN],
            ['email' => 'pickup@demo.sofra.invalid', 'branch_id' => $station->id, 'role' => StaffMembership::ROLE_PICKUP],
        ];

        foreach ($assignments as $assignment) {
            StaffMembership::firstOrCreate(
                [
                    'user_id' => User::where('email', $assignment['email'])->firstOrFail()->id,
                    'branch_id' => $assignment['branch_id'],
                ],
                ['role' => $assignment['role']],
            );
        }

        // Menu seeding is optional; when it has already created the demo station,
        // scope the demo kitchen user so station isolation can be demonstrated.
        $demoStation = Station::where('branch_id', $center->id)->where('slug', 'demo-menu-kitchen')->first();
        if ($demoStation) {
            StaffMembership::where('user_id', User::where('email', 'kitchen@demo.sofra.invalid')->firstOrFail()->id)
                ->where('branch_id', $center->id)
                ->where('role', StaffMembership::ROLE_KITCHEN)
                ->whereNull('station_id')
                ->update(['station_id' => $demoStation->id]);
        }
    }
}
