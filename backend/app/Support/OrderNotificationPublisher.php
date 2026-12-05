<?php

namespace App\Support;

use App\Models\Order;
use App\Notifications\OrderDeadlineChangedNotification;
use App\Notifications\OrderReadyNotification;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

class OrderNotificationPublisher
{
    /**
     * Publish one customer notification after the mutation's transaction commits.
     * A failed notification is logged and swallowed so it can never turn an
     * already-persisted order mutation into a failed HTTP response.
     */
    public function publish(Order $order, string $changeType): void
    {
        DB::afterCommit(function () use ($order, $changeType): void {
            $notification = match ($changeType) {
                'ready' => new OrderReadyNotification($order),
                'deadline_changed' => new OrderDeadlineChangedNotification($order),
                default => null,
            };

            if ($notification === null) {
                return;
            }

            try {
                $order->customer()->firstOrFail()->notify($notification);
            } catch (Throwable $exception) {
                Log::warning('Order notification delivery failed.', [
                    'order_id' => $order->id,
                    'change_type' => $changeType,
                    'notification' => $notification::class,
                    'exception' => $exception->getMessage(),
                ]);
            }
        });
    }
}
