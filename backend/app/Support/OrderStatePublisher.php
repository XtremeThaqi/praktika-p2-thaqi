<?php

namespace App\Support;

use App\Events\OrderStateChanged;
use App\Models\Order;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class OrderStatePublisher
{
    /**
     * Publish one lifecycle event after the mutation's transaction commits.
     * A failed broadcast is logged and swallowed so it can never turn an
     * already-persisted order mutation into a failed HTTP response.
     */
    public function publish(Order $order, string $changeType): void
    {
        $stationIds = $order->items()
            ->whereNotNull('station_id')
            ->distinct()
            ->pluck('station_id')
            ->map(fn ($stationId) => (int) $stationId)
            ->all();

        $event = new OrderStateChanged(
            orderId: $order->id,
            branchId: $order->branch_id,
            status: $order->status,
            statusVersion: $order->status_version,
            estimatedReadyAtUtc: $order->estimated_ready_at_utc?->copy()->utc()->toIso8601String(),
            changeType: $changeType,
            stationIds: $stationIds,
            occurredAtUtc: now()->utc()->toIso8601String(),
        );

        DB::afterCommit(function () use ($event, $order, $changeType): void {
            try {
                event($event);
            } catch (Throwable $exception) {
                Log::warning('Order state broadcast failed.', [
                    'order_id' => $order->id,
                    'change_type' => $changeType,
                    'exception' => $exception->getMessage(),
                ]);
            }
        });
    }
}
