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
        $this->rejectUnexpected($request, ['user_id', 'role']);

        $roles = $this->assignableRoles($request);
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'role' => ['required', 'string', Rule::in($roles)],
        ]);

        $membership = $manager->assign(
            $request->user(), $branch, User::findOrFail($data['user_id']), $data['role'],
        );

        return response()->json(['data' => $this->payload($membership)], 201);
    }

    public function update(Request $request, Branch $branch, StaffMembership $membership, StaffMembershipManager $manager): JsonResponse
    {
        Gate::authorize('manageMemberships', $branch);
        abort_unless($membership->branch_id === $branch->id, 404);
        $this->rejectUnexpected($request, ['role', 'is_active']);

        $data = $request->validate([
            'role' => ['sometimes', 'required', 'string', Rule::in($this->assignableRoles($request))],
            'is_active' => ['sometimes', 'required', 'boolean'],
        ]);
        if ($data === []) {
            throw ValidationException::withMessages(['request' => 'Provide a role or active state.']);
        }

        $updated = $manager->update(
            $request->user(), $branch, $membership,
            $data['role'] ?? null,
            array_key_exists('is_active', $data) ? (bool) $data['is_active'] : null,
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
        return [
            'id' => $membership->id,
            'user_id' => $membership->user_id,
            'branch_id' => $membership->branch_id,
            'role' => $membership->role,
            'is_active' => $membership->is_active,
        ];
    }
}
