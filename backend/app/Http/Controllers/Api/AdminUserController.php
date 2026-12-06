<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Platform administrators look up accounts and suspend or reactivate them.
 * A suspended account cannot sign in, and any session it still has is closed on
 * its next request (EnsureAccountIsActive). Nothing is deleted: orders, staff
 * memberships and audit history stay as they are.
 */
class AdminUserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Restaurant::class);
        $filters = $request->validate([
            'search' => ['sometimes', 'string', 'max:100'],
            'status' => ['sometimes', Rule::in(['active', 'suspended'])],
            'type' => ['sometimes', Rule::in(['customer', 'staff', 'admin'])],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ]);

        $query = User::query()
            ->with(['staffMemberships' => fn ($memberships) => $memberships
                ->where('is_active', true)
                ->with('branch:id,name,restaurant_id', 'branch.restaurant:id,name')
                ->orderBy('id')])
            ->orderBy('name')
            ->orderBy('id');

        if (filled($filters['search'] ?? null)) {
            $term = '%'.addcslashes(trim($filters['search']), '%_\\').'%';
            $query->where(fn (Builder $search) => $search->where('name', 'like', $term)->orWhere('email', 'like', $term));
        }
        match ($filters['status'] ?? null) {
            'active' => $query->whereNull('suspended_at'),
            'suspended' => $query->whereNotNull('suspended_at'),
            default => null,
        };
        $activeStaff = fn (Builder $memberships) => $memberships->where('is_active', true);
        match ($filters['type'] ?? null) {
            'admin' => $query->where('is_platform_admin', true),
            'staff' => $query->where('is_platform_admin', false)->whereHas('staffMemberships', $activeStaff),
            'customer' => $query->where('is_platform_admin', false)->whereDoesntHave('staffMemberships', $activeStaff),
            default => null,
        };

        $page = $query->paginate($filters['per_page'] ?? 20);

        return response()->json([
            'data' => collect($page->items())->map(fn (User $user) => $this->payload($user))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function suspend(Request $request, User $user, ManagementInput $input, ManagementAudit $audit): JsonResponse
    {
        Gate::authorize('create', Restaurant::class);
        $input->only($request, ['reason']);
        $data = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:500']]);

        $updated = DB::transaction(function () use ($request, $user, $data, $audit) {
            $locked = User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            if ($locked->id === $request->user()->id) {
                throw ValidationException::withMessages(['user' => 'You cannot suspend your own account.']);
            }
            if ($locked->is_platform_admin) {
                throw ValidationException::withMessages(['user' => 'Platform administrators cannot be suspended here.']);
            }
            if ($locked->suspended_at !== null) {
                throw ValidationException::withMessages(['user' => 'This account is already suspended.']);
            }

            $locked->forceFill(['suspended_at' => now()])->save();
            $audit->record($request->user(), 'user', $locked->id, 'user_suspended', null,
                ['suspended_at' => null],
                ['suspended_at' => $locked->suspended_at->utc()->toIso8601String(), 'reason' => trim($data['reason'])]);

            return $locked;
        });

        return response()->json(['data' => $this->payload($updated->load(['staffMemberships' => fn ($memberships) => $memberships->where('is_active', true)->with('branch:id,name,restaurant_id', 'branch.restaurant:id,name')]))]);
    }

    public function reactivate(Request $request, User $user, ManagementInput $input, ManagementAudit $audit): JsonResponse
    {
        Gate::authorize('create', Restaurant::class);
        $input->only($request, []);

        $updated = DB::transaction(function () use ($request, $user, $audit) {
            $locked = User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            if ($locked->suspended_at === null) {
                throw ValidationException::withMessages(['user' => 'This account is not suspended.']);
            }

            $before = ['suspended_at' => $locked->suspended_at->utc()->toIso8601String()];
            $locked->forceFill(['suspended_at' => null])->save();
            $audit->record($request->user(), 'user', $locked->id, 'user_reactivated', null, $before, ['suspended_at' => null]);

            return $locked;
        });

        return response()->json(['data' => $this->payload($updated->load(['staffMemberships' => fn ($memberships) => $memberships->where('is_active', true)->with('branch:id,name,restaurant_id', 'branch.restaurant:id,name')]))]);
    }

    private function payload(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'is_platform_admin' => (bool) $user->is_platform_admin,
            'suspended_at' => $user->suspended_at?->utc()->toIso8601String(),
            'created_at' => $user->created_at?->utc()->toIso8601String(),
            'memberships' => $user->staffMemberships->map(fn (StaffMembership $membership) => [
                'branch_id' => $membership->branch_id,
                'branch_name' => $membership->branch?->name,
                'restaurant_name' => $membership->branch?->restaurant?->name,
                'role' => $membership->role,
            ])->values()->all(),
        ];
    }
}
