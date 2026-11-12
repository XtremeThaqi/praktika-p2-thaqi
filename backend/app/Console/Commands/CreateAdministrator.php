<?php

namespace App\Console\Commands;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

class CreateAdministrator extends Command
{
    protected $signature = 'sofra:admin-create {--promote-existing : Promote an existing account without changing its password}';

    protected $description = 'Provision a platform administrator through the trusted local CLI';

    public function handle(): int
    {
        $email = Str::lower(trim((string) $this->ask('Administrator email')));
        $validator = Validator::make(['email' => $email], ['email' => ['required', 'email:rfc', 'max:254']]);
        if ($validator->fails()) {
            $this->error('Enter a valid email address.');

            return self::FAILURE;
        }

        $existing = User::where('email', $email)->first();
        if ($existing) {
            if ($existing->is_platform_admin) {
                $this->info('This account is already an administrator.');

                return self::SUCCESS;
            }
            if (! $this->option('promote-existing')) {
                $this->error('Account exists. Re-run with --promote-existing to promote it explicitly.');

                return self::FAILURE;
            }
            if (! $this->confirm("Promote existing account {$email} without changing its password?", false)) {
                return self::FAILURE;
            }
            DB::transaction(function () use ($existing) {
                $existing->forceFill(['is_platform_admin' => true])->save();
                AuditLog::create([
                    'actor_user_id' => null,
                    'subject_type' => 'user',
                    'subject_id' => $existing->id,
                    'action' => 'administrator_provisioned_cli',
                    'before_state' => ['is_platform_admin' => false],
                    'after_state' => ['is_platform_admin' => true],
                ]);
            });
            $this->info('Administrator access granted.');

            return self::SUCCESS;
        }

        $name = trim((string) $this->ask('Administrator name'));
        $password = (string) $this->secret('Password (at least 12 characters)');
        $confirmation = (string) $this->secret('Confirm password');
        $validator = Validator::make(
            compact('name', 'email', 'password'),
            ['name' => ['required', 'string', 'min:2', 'max:160'], 'email' => ['required', 'email:rfc', 'max:254'], 'password' => ['required', Password::min(12)]],
        );
        if ($validator->fails() || $password !== $confirmation) {
            $this->error('Name or password is invalid, or password confirmation does not match.');

            return self::FAILURE;
        }

        DB::transaction(function () use ($name, $email, $password) {
            $user = User::create(compact('name', 'email', 'password'));
            $user->forceFill(['is_platform_admin' => true])->save();
            AuditLog::create([
                'actor_user_id' => null,
                'subject_type' => 'user',
                'subject_id' => $user->id,
                'action' => 'administrator_provisioned_cli',
                'before_state' => null,
                'after_state' => ['is_platform_admin' => true],
            ]);
        });
        $this->info('Administrator account created.');

        return self::SUCCESS;
    }
}
