<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Support\BranchAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class StaffBranchController extends Controller
{
    public function index(Request $request, BranchAccess $access): JsonResponse
    {
        Gate::authorize('viewAny', Branch::class);

        $user = $request->user();
        $page = $access->visibleTo($user)
            ->with(['staffMemberships' => fn ($query) => $query
                ->where('user_id', $user->id)
                ->where('is_active', true)])
            ->orderBy('id')
            ->paginate(20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (Branch $branch) => [
                'id' => $branch->id,
                'name' => $branch->name,
                'city' => $branch->city,
                'status' => $branch->status,
                'restaurant' => [
                    'id' => $branch->restaurant->id,
                    'name' => $branch->restaurant->name,
                ],
                'role' => $user->is_platform_admin
                    ? 'administrator'
                    : $branch->staffMemberships->first()?->role,
            ])->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage()],
        ]);
    }

    public function context(Request $request, Branch $branch, BranchAccess $access): JsonResponse
    {
        Gate::authorize('view', $branch);
        $branch->load('restaurant:id,name,slug');

        return response()->json(['data' => [
            'id' => $branch->id,
            'name' => $branch->name,
            'status' => $branch->status,
            'city' => $branch->city,
            'timezone' => $branch->timezone,
            'default_prep_minutes' => $branch->default_prep_minutes,
            // The kitchen hides station labels when there is only one.
            'station_count' => $branch->stations()->where('is_active', true)->count(),
            'restaurant' => [
                'id' => $branch->restaurant->id,
                'name' => $branch->restaurant->name,
            ],
            'role' => $access->roleFor($request->user(), $branch),
        ]]);
    }

    public function memberships(Branch $branch): JsonResponse
    {
        Gate::authorize('viewMemberships', $branch);

        return response()->json(['data' => $branch->staffMemberships()
            ->with(['user:id,name,email', 'station:id,name'])
            ->orderBy('id')
            ->get()
            ->map(fn (StaffMembership $membership) => [
                'id' => $membership->id,
                'user' => [
                    'id' => $membership->user->id,
                    'name' => $membership->user->name,
                    'email' => $membership->user->email,
                ],
                'station_id' => $membership->station_id,
                'station' => $membership->station ? ['id' => $membership->station->id, 'name' => $membership->station->name] : null,
                'role' => $membership->role,
                'is_active' => $membership->is_active,
            ])]);
    }
}
