<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

/**
 * Platform overview for administrators: counts only, no names or records.
 * Each group links to the admin screen that manages it. Read-only.
 */
class AdminOverviewController extends Controller
{
    private const LIVE = [Order::STATUS_PENDING, Order::STATUS_ACCEPTED, Order::STATUS_PREPARING, Order::STATUS_READY];

    public function show(): JsonResponse
    {
        Gate::authorize('viewAny', Restaurant::class);

        $restaurants = $this->byColumn(Restaurant::query(), 'status', [
            Restaurant::STATUS_PENDING, Restaurant::STATUS_APPROVED, Restaurant::STATUS_SUSPENDED, Restaurant::STATUS_REJECTED,
        ]);
        $branches = $this->byColumn(Branch::query(), 'status', [Branch::STATUS_ACTIVE, Branch::STATUS_SUSPENDED]);
        $orders = $this->byColumn(Order::query(), 'status', self::LIVE);

        $staff = User::whereHas('staffMemberships', fn (Builder $query) => $query->where('is_active', true));

        return response()->json([
            'data' => [
                'restaurants' => [...$restaurants, 'total' => array_sum($restaurants)],
                'branches' => [...$branches, 'total' => array_sum($branches)],
                'categories' => [
                    'active' => BusinessCategory::where('is_active', true)->count(),
                    'inactive' => BusinessCategory::where('is_active', false)->count(),
                ],
                'users' => [
                    'total' => User::count(),
                    'administrators' => User::where('is_platform_admin', true)->count(),
                    'staff' => (clone $staff)->where('is_platform_admin', false)->count(),
                    'customers' => User::where('is_platform_admin', false)
                        ->whereDoesntHave('staffMemberships', fn (Builder $query) => $query->where('is_active', true))
                        ->count(),
                    'managers' => StaffMembership::where('is_active', true)->where('role', StaffMembership::ROLE_MANAGER)->distinct()->count('user_id'),
                    'suspended' => User::whereNotNull('suspended_at')->count(),
                ],
                'orders' => [
                    'live' => array_sum($orders),
                    'waiting' => $orders[Order::STATUS_PENDING],
                    'last_24_hours' => Order::where('created_at', '>=', now()->subDay())->count(),
                ],
                'server_time_utc' => now()->utc()->toIso8601String(),
            ],
        ]);
    }

    /** @param list<string> $values @return array<string, int> one count per value, zero when absent */
    private function byColumn(Builder $query, string $column, array $values): array
    {
        $counts = array_fill_keys($values, 0);
        $query->whereIn($column, $values)
            ->selectRaw("{$column}, count(*) as aggregate")
            ->groupBy($column)
            ->get()
            ->each(function ($row) use (&$counts, $column) {
                $counts[$row->{$column}] = (int) $row->aggregate;
            });

        return $counts;
    }
}
