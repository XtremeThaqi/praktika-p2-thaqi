<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use App\Support\StaffMembershipManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StaffMembershipController extends Controller
{
    public function store(Request $request, Branch $branch, StaffMembershipManager $manager): JsonResponse
    {
        Gate::authorize('manageMemberships', $branch);
        $this->rejectUnexpected($request, ['user_id', 'role', 'station_id']);

        $roles = $this->assignableRoles($request);
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'role' => ['required', 'string', Rule::in($roles)],
            'station_id' => ['sometimes', 'nullable', 'integer', Rule::exists('stations', 'id')->where('branch_id', $branch->id)],
        ]);
        if (($data['station_id'] ?? null) !== null && $data['role'] !== StaffMembership::ROLE_KITCHEN) {
            throw ValidationException::withMessages(['station_id' => 'Only kitchen staff can be assigned to a station.']);
        }

        $membership = $manager->assign(
            $request->user(), $branch, User::findOrFail($data['user_id']), $data['role'], $data['station_id'] ?? null,
        );

        return response()->json(['data' => $this->payload($membership)], 201);
    }

    public function update(Request $request, Branch $branch, StaffMembership $membership, StaffMembershipManager $manager): JsonResponse
    {
        Gate::authorize('manageMemberships', $branch);
        abort_unless($membership->branch_id === $branch->id, 404);
        $this->rejectUnexpected($request, ['role', 'is_active', 'station_id']);

        $data = $request->validate([
            'role' => ['sometimes', 'required', 'string', Rule::in($this->assignableRoles($request))],
            'is_active' => ['sometimes', 'required', 'boolean'],
            'station_id' => ['sometimes', 'nullable', 'integer', Rule::exists('stations', 'id')->where('branch_id', $branch->id)],
        ]);
        if ($data === []) {
            throw ValidationException::withMessages(['request' => 'Provide a role, active state or station.']);
        }
        $effectiveRole = $data['role'] ?? $membership->role;
        if ($effectiveRole !== StaffMembership::ROLE_KITCHEN && ($data['station_id'] ?? null) !== null) {
            throw ValidationException::withMessages(['station_id' => 'Only kitchen staff can be assigned to a station.']);
        }

        $updated = $manager->update(
            $request->user(), $branch, $membership,
            $data['role'] ?? null,
            array_key_exists('is_active', $data) ? (bool) $data['is_active'] : null,
            $data['station_id'] ?? null,
            array_key_exists('station_id', $data),
        );

        return response()->json(['data' => $this->payload($updated)]);
    }

    private function assignableRoles(Request $request): array
    {
        $roles = [StaffMembership::ROLE_KITCHEN, StaffMembership::ROLE_PICKUP];
        if ($request->user()->is_platform_admin) {
            $roles[] = StaffMembership::ROLE_MANAGER;
        }

        return $roles;
    }

    private function rejectUnexpected(Request $request, array $allowed): void
    {
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            throw ValidationException::withMessages(['request' => 'Unexpected fields are not allowed.']);
        }
    }

    private function payload(StaffMembership $membership): array
    {
        $membership->loadMissing('station:id,name');

        return [
            'id' => $membership->id,
            'user_id' => $membership->user_id,
            'branch_id' => $membership->branch_id,
            'station_id' => $membership->station_id,
            'station' => $membership->station ? ['id' => $membership->station->id, 'name' => $membership->station->name] : null,
            'role' => $membership->role,
            'is_active' => $membership->is_active,
        ];
    }
}
