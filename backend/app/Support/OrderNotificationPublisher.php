<?php

namespace App\Support;

use App\Models\Order;
use App\Notifications\OrderAcceptedNotification;
use App\Notifications\OrderCancelledNotification;
use App\Notifications\OrderDeadlineChangedNotification;
use App\Notifications\OrderReadyNotification;
use App\Notifications\OrderRejectedNotification;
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
                'accepted' => new OrderAcceptedNotification($order),
                'rejected' => new OrderRejectedNotification($order),
                'cancelled' => new OrderCancelledNotification($order),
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
