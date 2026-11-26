<?php

namespace App\Policies;

use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class BranchPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->is_platform_admin || $user->staffMemberships()
            ->where('is_active', true)
            ->whereIn('role', [
                StaffMembership::ROLE_MANAGER,
                StaffMembership::ROLE_KITCHEN,
                StaffMembership::ROLE_PICKUP,
            ])->exists();
    }

    public function view(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [
            StaffMembership::ROLE_MANAGER,
            StaffMembership::ROLE_KITCHEN,
            StaffMembership::ROLE_PICKUP,
        ]) ? Response::allow() : Response::denyAsNotFound();
    }

    public function viewMemberships(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [StaffMembership::ROLE_MANAGER])
            ? Response::allow() : Response::denyAsNotFound();
    }

    public function manageMemberships(User $user, Branch $branch): Response
    {
        return $this->viewMemberships($user, $branch);
    }

    public function adminViewAny(User $user): bool
    {
        return $user->is_platform_admin;
    }

    public function create(User $user): bool
    {
        return $user->is_platform_admin;
    }

    public function manage(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [StaffMembership::ROLE_MANAGER])
            ? Response::allow() : Response::denyAsNotFound();
    }

    public function manageOrders(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [StaffMembership::ROLE_MANAGER])
            ? Response::allow() : Response::denyAsNotFound();
    }

    public function viewReports(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [StaffMembership::ROLE_MANAGER])
            ? Response::allow() : Response::denyAsNotFound();
    }

    public function prepareOrders(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [StaffMembership::ROLE_KITCHEN])
            ? Response::allow() : Response::denyAsNotFound();
    }

    public function handlePickup(User $user, Branch $branch): Response
    {
        return $this->hasRole($user, $branch, [StaffMembership::ROLE_PICKUP])
            ? Response::allow() : Response::denyAsNotFound();
    }

    public function updateStatus(User $user, Branch $branch): Response
    {
        return $user->is_platform_admin ? Response::allow() : Response::denyAsNotFound();
    }

    private function hasRole(User $user, Branch $branch, array $roles): bool
    {
        return $user->is_platform_admin || $branch->staffMemberships()
            ->where('user_id', $user->id)
            ->where('is_active', true)
            ->whereIn('role', $roles)
            ->exists();
    }
}
