<?php

namespace App\Support;

use App\Models\User;

/**
 * The public demonstration (SOFRA_DEMO_MODE). Visitors share six fictional
 * accounts, so those accounts are reached by role and never by password.
 */
class DemoMode
{
    /** @var array<string, string> */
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
