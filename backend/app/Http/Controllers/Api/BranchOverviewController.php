<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Order;
use App\Support\OpeningSchedule;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * The branch overview ("Përmbledhja"): what needs attention right now, read
 * from the same orders the manager, kitchen and pickup screens use. Read-only.
 */
class BranchOverviewController extends Controller
{
    private const NEXT_PICKUPS = 6;

    private const IN_KITCHEN = [Order::STATUS_ACCEPTED, Order::STATUS_PREPARING];

    public function show(Request $request, Branch $branch, OpeningSchedule $schedule): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $branch->loadMissing(['restaurant:id,name,status', 'openingHours']);
        $now = now()->utc();

        $counts = array_fill_keys([Order::STATUS_PENDING, Order::STATUS_ACCEPTED, Order::STATUS_PREPARING, Order::STATUS_READY], 0);
        Order::where('branch_id', $branch->id)
            ->whereIn('status', array_keys($counts))
            ->selectRaw('status, count(*) as aggregate')
            ->groupBy('status')
            ->get()
            ->each(function ($row) use (&$counts) {
                $counts[$row->status] = (int) $row->aggregate;
            });

        $late = Order::where('branch_id', $branch->id)
            ->whereIn('status', self::IN_KITCHEN)
            ->whereNotNull('estimated_ready_at_utc')
            ->where('estimated_ready_at_utc', '<', $now)
            ->count();

        [$dayStart, $dayEnd] = $this->today($branch, $now);
        $completedToday = Order::where('branch_id', $branch->id)
            ->where('status', Order::STATUS_COMPLETED)
            ->whereBetween('completed_at_utc', [$dayStart, $dayEnd])
            ->count();

        $next = Order::where('branch_id', $branch->id)
            ->whereIn('status', [...self::IN_KITCHEN, Order::STATUS_READY])
            ->with('customer:id,name')
            ->withSum('items as item_count', 'quantity')
            // When it really became ready, not the estimate: "Ready since 18:04".
            ->withMax(['statusHistory as ready_at_utc' => fn ($history) => $history->where('to_status', Order::STATUS_READY)], 'changed_at_utc')
            ->orderByRaw('coalesce(estimated_ready_at_utc, requested_pickup_at_utc, created_at) asc')
            ->orderBy('id')
            ->limit(self::NEXT_PICKUPS)
            ->get()
            ->map(fn (Order $order) => [
                'id' => $order->id,
                'status' => $order->status,
                'customer_name' => $order->customer?->name,
                'pickup_mode' => $order->pickup_mode,
                'requested_pickup_at_utc' => $order->requested_pickup_at_utc?->utc()->toIso8601String(),
                'estimated_ready_at_utc' => $order->estimated_ready_at_utc?->utc()->toIso8601String(),
                'ready_at_utc' => $order->status === Order::STATUS_READY && $order->ready_at_utc
                    ? Carbon::parse($order->ready_at_utc, 'UTC')->toIso8601String()
                    : null,
                'item_count' => (int) $order->item_count,
                'late' => in_array($order->status, self::IN_KITCHEN, true)
                    && $order->estimated_ready_at_utc !== null
                    && $order->estimated_ready_at_utc->lt($now),
            ])
            ->values();

        $user = $request->user();

        return response()->json([
            'data' => [
                'branch' => [
                    'id' => $branch->id,
                    'name' => $branch->name,
                    'restaurant_name' => $branch->restaurant?->name,
                    'status' => $branch->status,
                    'timezone' => $branch->timezone,
                    'accepts_orders' => $branch->acceptsNewPickupOrders(),
                    'open_now' => $schedule->isOpenAt($branch->openingHours, $branch->timezone, $now),
                ],
                'counts' => [
                    'waiting' => $counts[Order::STATUS_PENDING],
                    'accepted' => $counts[Order::STATUS_ACCEPTED],
                    'preparing' => $counts[Order::STATUS_PREPARING],
                    'ready' => $counts[Order::STATUS_READY],
                    'late' => $late,
                    'completed_today' => $completedToday,
                ],
                'next_pickups' => $next,
                // Managers see the kitchen and pickup screens only if they also hold that role.
                'access' => [
                    'kitchen' => Gate::forUser($user)->allows('prepareOrders', $branch),
                    'pickup' => Gate::forUser($user)->allows('handlePickup', $branch),
                ],
                'server_time_utc' => $now->toIso8601String(),
            ],
        ]);
    }

    /** @return array{0: CarbonInterface, 1: CarbonInterface} Today in the branch's own timezone, as UTC bounds. */
    private function today(Branch $branch, CarbonInterface $now): array
    {
        $local = $now->copy()->setTimezone($branch->timezone ?: config('app.timezone'));

        return [$local->copy()->startOfDay()->utc(), $local->copy()->endOfDay()->utc()];
    }
}
