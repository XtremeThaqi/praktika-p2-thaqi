<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

class StaffMembershipManager
{
    public function assign(User $actor, Branch $branch, User $target, string $role, ?int $stationId = null): StaffMembership
    {
        return DB::transaction(function () use ($actor, $branch, $target, $role, $stationId) {
            $this->assertManagerStillActive($actor, $branch);
            $this->assertTargetAllowed($actor, $target, $role);

            User::whereKey($target->id)->lockForUpdate()->firstOrFail();
            $membership = StaffMembership::where('user_id', $target->id)
                ->where('branch_id', $branch->id)
                ->lockForUpdate()
                ->first();
            $before = $membership ? $this->snapshot($membership) : null;

            if ($membership && ! $actor->is_platform_admin && $membership->role === StaffMembership::ROLE_MANAGER) {
                throw new AuthorizationException;
            }

            $membership ??= new StaffMembership(['user_id' => $target->id, 'branch_id' => $branch->id]);
            $membership->role = $role;
            $membership->station_id = $role === StaffMembership::ROLE_KITCHEN ? $stationId : null;
            $membership->is_active = true;
            $membership->save();

            $this->auditIfChanged($actor, $branch, $membership, $before);

            return $membership;
        }, 3);
    }

    public function update(User $actor, Branch $branch, StaffMembership $membership, ?string $role, ?bool $isActive, ?int $stationId = null, bool $stationProvided = false): StaffMembership
    {
        return DB::transaction(function () use ($actor, $branch, $membership, $role, $isActive, $stationId, $stationProvided) {
            $this->assertManagerStillActive($actor, $branch);
            $target = User::whereKey($membership->user_id)->lockForUpdate()->firstOrFail();
            $locked = StaffMembership::whereKey($membership->id)->lockForUpdate()->firstOrFail();
            if ($locked->branch_id !== $branch->id) {
                throw new NotFoundHttpException;
            }

            $this->assertTargetAllowed($actor, $target, $role ?? $locked->role);
            if (! $actor->is_platform_admin && $locked->role === StaffMembership::ROLE_MANAGER) {
                throw new AuthorizationException;
            }

            $before = $this->snapshot($locked);
            if ($role !== null) {
                $locked->role = $role;
            }
            if ($isActive !== null) {
                $locked->is_active = $isActive;
            }
            if ($locked->role !== StaffMembership::ROLE_KITCHEN) {
                $locked->station_id = null;
            } elseif ($stationProvided) {
                $locked->station_id = $stationId;
            }
            $locked->save();

            $this->auditIfChanged($actor, $branch, $locked, $before);

            return $locked;
        }, 3);
    }

    private function assertManagerStillActive(User $actor, Branch $branch): void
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

    private function assertTargetAllowed(User $actor, User $target, string $role): void
    {
        if (! $actor->is_platform_admin && ($actor->id === $target->id || $target->is_platform_admin || $role === StaffMembership::ROLE_MANAGER)) {
            throw new AuthorizationException;
        }
    }

    private function snapshot(StaffMembership $membership): array
    {
        return [
            'user_id' => $membership->user_id,
            'role' => $membership->role,
            'station_id' => $membership->station_id,
            'is_active' => $membership->is_active,
        ];
    }

    private function auditIfChanged(User $actor, Branch $branch, StaffMembership $membership, ?array $before): void
    {
        $after = $this->snapshot($membership);
        if ($before === $after) {
            return;
        }

        AuditLog::create([
            'actor_user_id' => $actor->id,
            'branch_id' => $branch->id,
            'subject_type' => 'staff_membership',
            'subject_id' => $membership->id,
            'action' => $before === null ? 'staff_assigned' : ($after['is_active'] ? 'staff_updated' : 'staff_deactivated'),
            'before_state' => $before,
            'after_state' => $after,
        ]);
    }
}
