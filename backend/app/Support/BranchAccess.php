<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

class BranchAccess
{
    public function visibleTo(User $user): Builder
    {
        $query = Branch::query()->with('restaurant:id,name,slug');

        if (! $user->is_platform_admin) {
            $query->whereHas('staffMemberships', fn (Builder $memberships) => $memberships
                ->where('user_id', $user->id)
                ->where('is_active', true)
                ->whereIn('role', [
                    StaffMembership::ROLE_MANAGER,
                    StaffMembership::ROLE_KITCHEN,
                    StaffMembership::ROLE_PICKUP,
                ]));
        }

        return $query;
    }

    public function roleFor(User $user, Branch $branch): ?string
    {
        if ($user->is_platform_admin) {
            return 'administrator';
        }

        return $branch->staffMemberships()
            ->where('user_id', $user->id)
            ->where('is_active', true)
            ->whereIn('role', [
                StaffMembership::ROLE_MANAGER,
                StaffMembership::ROLE_KITCHEN,
                StaffMembership::ROLE_PICKUP,
            ])
            ->value('role');
    }
}
