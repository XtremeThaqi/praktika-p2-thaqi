<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use App\Support\StaffMembershipManager;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StaffMembershipController extends Controller
{
    /**
     * One answer for every address that cannot be added, so the form never tells
     * a manager whether an email is registered, privileged or already a manager.
     */
    public const EMAIL_NOT_ADDED = 'This person could not be added. Check the email address, or ask them to create a Sofra account with it first.';

    public function store(Request $request, Branch $branch, StaffMembershipManager $manager): JsonResponse
    {
        Gate::authorize('manageMemberships', $branch);
        $this->rejectUnexpected($request, ['user_id', 'email', 'role', 'station_id']);

        $roles = $this->assignableRoles($request);
        $data = $request->validate([
            // Staff are added by account ID or by the email they registered with: exactly one.
            'user_id' => ['required_without:email', 'prohibits:email', 'integer', 'exists:users,id'],
            'email' => ['required_without:user_id', 'string', 'email:rfc', 'max:254'],
            'role' => ['required', 'string', Rule::in($roles)],
            'station_id' => ['sometimes', 'nullable', 'integer', Rule::exists('stations', 'id')->where('branch_id', $branch->id)],
        ]);
        if (($data['station_id'] ?? null) !== null && $data['role'] !== StaffMembership::ROLE_KITCHEN) {
            throw ValidationException::withMessages(['station_id' => 'Only kitchen staff can be assigned to a station.']);
        }

        if (array_key_exists('email', $data)) {
            $actor = $request->user();
            $target = User::whereRaw('lower(email) = ?', [Str::lower(trim($data['email']))])->first();
            // Unknown, administrator and own addresses, and existing managers, all get
            // the same validation answer rather than a 404 or 403 that would tell them apart.
            if (! $target || (! $actor->is_platform_admin && ($target->is_platform_admin || $target->id === $actor->id))) {
                throw ValidationException::withMessages(['email' => self::EMAIL_NOT_ADDED]);
            }
            try {
                $membership = $manager->assign($actor, $branch, $target, $data['role'], $data['station_id'] ?? null);
            } catch (AuthorizationException) {
                throw ValidationException::withMessages(['email' => self::EMAIL_NOT_ADDED]);
            }

            return response()->json(['data' => $this->payload($membership)], 201);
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
