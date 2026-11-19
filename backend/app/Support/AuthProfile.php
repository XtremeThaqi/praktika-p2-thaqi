<?php

namespace App\Support;

use App\Models\StaffMembership;
use App\Models\User;

class AuthProfile
{
    public function for(User $user): array
    {
        $memberships = $user->staffMemberships()
            ->where('is_active', true)
            ->whereIn('role', [
                StaffMembership::ROLE_MANAGER,
                StaffMembership::ROLE_KITCHEN,
                StaffMembership::ROLE_PICKUP,
            ])
            ->with(['branch.restaurant', 'station:id,name'])
            ->get()
            ->map(fn (StaffMembership $membership) => [
                'branch_id' => $membership->branch_id,
                'branch_name' => $membership->branch->name,
                'restaurant_id' => $membership->branch->restaurant_id,
                'restaurant_name' => $membership->branch->restaurant->name,
                'role' => $membership->role,
                'station_id' => $membership->station_id,
                'station_name' => $membership->station?->name,
            ])
            ->values()
            ->all();

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'is_platform_admin' => $user->is_platform_admin,
            'memberships' => $memberships,
        ];
    }
}
