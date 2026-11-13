<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;

class BranchManagementAccess
{
    public function assertStillAllowed(User $actor, Branch $branch): void
    {
        if ($actor->is_platform_admin) {
            return;
        }

        $membership = StaffMembership::where('user_id', $actor->id)
            ->where('branch_id', $branch->id)
            ->lockForUpdate()
            ->first();
        if (! $membership || ! $membership->is_active || $membership->role !== StaffMembership::ROLE_MANAGER) {
            throw new AuthorizationException;
        }
    }
}
