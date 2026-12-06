<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class SetDemoPasswords extends Command
{
    protected $signature = 'sofra:demo-passwords';

    protected $description = 'Set one local password for the six fictional demo accounts, the administrator included';

    public function handle(): int
    {
        if (! app()->environment('local')) {
            $this->error('This command is available only in the local environment.');

            return self::FAILURE;
        }

        $emails = [
            'manager@demo.sofra.invalid',
            'kitchen@demo.sofra.invalid',
            'pickup@demo.sofra.invalid',
            'customer-one@demo.sofra.invalid',
            'customer-two@demo.sofra.invalid',
            'admin@demo.sofra.invalid',
        ];
        $users = User::whereIn('email', $emails)->get();
        if ($users->count() !== count($emails)) {
            $this->error('Seed the foundation data first. No passwords were changed.');

            return self::FAILURE;
        }
        if (! $this->confirm('Reset passwords for all six fictional accounts?', false)) {
            return self::FAILURE;
        }

        $password = (string) $this->secret('New demo password (at least 12 characters)');
        $confirmation = (string) $this->secret('Confirm demo password');
        if (mb_strlen($password) < 12 || $password !== $confirmation) {
            $this->error('Password is too short or confirmation does not match. No passwords were changed.');

            return self::FAILURE;
        }

        DB::transaction(function () use ($users, $password) {
            foreach ($users as $user) {
                $user->password = $password;
                $user->save();
            }
        });
        $this->info('Demo passwords updated.');

        return self::SUCCESS;
    }
}
