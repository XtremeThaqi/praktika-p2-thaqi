<?php

namespace App\Support;

use App\Models\User;

// Visitors share these accounts, so they sign in by role, never by password.
class DemoMode
{
    public const ACCOUNTS = [
        'customer' => 'customer-one@demo.sofra.invalid',
        'manager' => 'manager@demo.sofra.invalid',
        'kitchen' => 'kitchen@demo.sofra.invalid',
        'pickup' => 'pickup@demo.sofra.invalid',
        'admin' => 'admin@demo.sofra.invalid',
    ];

    public const EMAIL_SUFFIX = '@demo.sofra.invalid';

    public static function enabled(): bool
    {
        return config('demo.enabled') === true;
    }

    public static function isSharedAccount(User $user): bool
    {
        return str_ends_with($user->email, self::EMAIL_SUFFIX);
    }
}
