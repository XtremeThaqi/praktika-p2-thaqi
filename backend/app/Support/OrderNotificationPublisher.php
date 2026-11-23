<?php

namespace App\Support;

use App\Models\Order;
use App\Notifications\OrderDeadlineChangedNotification;
use App\Notifications\OrderReadyNotification;
use Illuminate\Support\Facades\DB;

class OrderNotificationPublisher
{
    public function publish(Order $order, string $changeType): void
    {
        DB::afterCommit(function () use ($order, $changeType): void {
            $notification = match ($changeType) {
                'ready' => new OrderReadyNotification($order),
                'deadline_changed' => new OrderDeadlineChangedNotification($order),
                default => null,
            };

            if ($notification !== null) {
                $order->customer()->firstOrFail()->notify($notification);
            }
        });
    }
}
