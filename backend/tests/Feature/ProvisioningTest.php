<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class ProvisioningTest extends TestCase
{
    use RefreshDatabase;

    public function test_trusted_cli_creates_an_administrator_and_audits_without_password_data(): void
    {
        $this->artisan('sofra:admin-create')
            ->expectsQuestion('Administrator email', '  ADMIN@EXAMPLE.COM  ')
            ->expectsQuestion('Administrator name', 'Sofra Administrator')
            ->expectsQuestion('Password (at least 12 characters)', 'CorrectHorse123!')
            ->expectsQuestion('Confirm password', 'CorrectHorse123!')
            ->assertSuccessful();

        $admin = User::where('email', 'admin@example.com')->firstOrFail();
        $this->assertTrue($admin->is_platform_admin);
        $this->assertTrue(Hash::check('CorrectHorse123!', $admin->password));
        $this->assertDatabaseHas('audit_logs', ['subject_type' => 'user', 'subject_id' => $admin->id, 'action' => 'administrator_provisioned_cli']);
        $this->assertStringNotContainsString('CorrectHorse123!', json_encode(AuditLog::firstOrFail()->toArray()));
    }

    public function test_existing_user_requires_explicit_promotion_and_keeps_password(): void
    {
        $user = User::factory()->create(['email' => 'existing@example.com', 'password' => 'CorrectHorse123!']);
        $hash = $user->password;
        $this->artisan('sofra:admin-create')->expectsQuestion('Administrator email', $user->email)->assertFailed();
        $this->assertFalse($user->fresh()->is_platform_admin);
        $this->artisan('sofra:admin-create', ['--promote-existing' => true])
            ->expectsQuestion('Administrator email', $user->email)
            ->expectsConfirmation("Promote existing account {$user->email} without changing its password?", 'yes')
            ->assertSuccessful();
        $this->assertTrue($user->fresh()->is_platform_admin);
        $this->assertSame($hash, $user->fresh()->password);
    }

    public function test_demo_password_reset_is_explicit_and_keeps_seeded_roles(): void
    {
        $this->app->instance('env', 'local');
        $this->artisan('db:seed')->assertSuccessful();
        $user = User::where('email', 'manager@demo.sofra.invalid')->firstOrFail();
        $oldHash = $user->password;
        $this->artisan('sofra:demo-passwords')->expectsConfirmation('Reset passwords for all six fictional accounts?', 'no')->assertFailed();
        $this->assertSame($oldHash, $user->fresh()->password);
        $this->artisan('sofra:demo-passwords')
            ->expectsConfirmation('Reset passwords for all six fictional accounts?', 'yes')
            ->expectsQuestion('New demo password (at least 12 characters)', 'DemoPassword123!')
            ->expectsQuestion('Confirm demo password', 'DemoPassword123!')
            ->assertSuccessful();
        $this->assertTrue(Hash::check('DemoPassword123!', $user->fresh()->password));
        // The administrator's password is set the same way, and it stays an administrator.
        $admin = User::where('email', 'admin@demo.sofra.invalid')->firstOrFail();
        $this->assertTrue(Hash::check('DemoPassword123!', $admin->password));
        $this->assertTrue($admin->is_platform_admin);
        $this->assertDatabaseCount('staff_memberships', 14);
    }
}
