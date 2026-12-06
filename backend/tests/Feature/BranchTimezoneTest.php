<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Branch timezones must be real IANA names, or opening hours, "open now" and
 * pickup slots cannot be worked out for the branch.
 */
class BranchTimezoneTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        $user = User::factory()->create();
        $user->forceFill(['is_platform_admin' => true])->save();

        return $user;
    }

    private function branchData(array $extra = []): array
    {
        return ['name' => 'Central', 'slug' => 'central', 'address_line_1' => 'Main Street 1', 'city' => 'Lipjan', ...$extra];
    }

    public function test_a_new_branch_gets_a_valid_default_timezone(): void
    {
        $restaurant = Restaurant::factory()->create();

        $this->actingAs($this->admin())->postJson("/api/admin/restaurants/{$restaurant->id}/branches", $this->branchData())
            ->assertCreated()->assertJsonPath('data.timezone', 'Europe/Belgrade');

        // The column default too, for rows written without the model.
        DB::table('branches')->insert([
            'restaurant_id' => $restaurant->id, 'name' => 'Raw', 'slug' => 'raw', 'address_line_1' => 'Main Street 2', 'city' => 'Lipjan',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->assertSame('Europe/Belgrade', DB::table('branches')->where('slug', 'raw')->value('timezone'));

        foreach (Branch::pluck('timezone') as $timezone) {
            $this->assertContains($timezone, timezone_identifiers_list());
        }
    }

    public function test_an_invalid_timezone_is_refused_on_create_and_update(): void
    {
        $admin = $this->admin();
        $restaurant = Restaurant::factory()->create();
        foreach (['Europe/Pristina', 'Mars/Olympus', 'UTC+1', ''] as $timezone) {
            $this->actingAs($admin)->postJson("/api/admin/restaurants/{$restaurant->id}/branches", $this->branchData(['timezone' => $timezone]))
                ->assertUnprocessable()->assertJsonValidationErrors(['timezone']);
        }
        $this->assertDatabaseCount('branches', 0);

        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$restaurant->id}/branches", $this->branchData(['timezone' => 'Europe/Tirane']))
            ->assertCreated()->assertJsonPath('data.timezone', 'Europe/Tirane');

        $branch = Branch::firstOrFail();
        $manager = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $manager->id, 'branch_id' => $branch->id, 'role' => 'manager', 'is_active' => true]);
        $this->actingAs($manager)->patchJson("/api/manage/branches/{$branch->id}", ['timezone' => 'Europe/Pristina'])
            ->assertUnprocessable()->assertJsonValidationErrors(['timezone']);
        $this->assertSame('Europe/Tirane', $branch->fresh()->timezone);

        $this->actingAs($manager)->patchJson("/api/manage/branches/{$branch->id}", ['timezone' => 'Europe/Belgrade'])->assertOk();
        $this->assertSame('Europe/Belgrade', $branch->fresh()->timezone);
    }

    public function test_the_migration_moves_old_rows_off_the_invalid_name(): void
    {
        $restaurant = Restaurant::factory()->create();
        $old = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        $other = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'timezone' => 'Europe/Tirane']);
        DB::table('branches')->where('id', $old->id)->update(['timezone' => 'Europe/Pristina']);

        $migration = require database_path('migrations/2026_12_06_000001_set_valid_branch_timezone_default.php');
        $migration->up();

        $this->assertSame('Europe/Belgrade', $old->fresh()->timezone);
        $this->assertSame('Europe/Tirane', $other->fresh()->timezone, 'Valid timezones are left alone.');
        $this->assertSame(0, DB::table('branches')->where('timezone', 'Europe/Pristina')->count());
    }
}
