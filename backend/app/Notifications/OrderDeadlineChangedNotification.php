<?php

namespace App\Notifications;

use App\Models\Order;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

class OrderDeadlineChangedNotification extends Notification
{
    use Queueable;

    public function __construct(private readonly Order $order) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toDatabase(object $notifiable): array
    {
        return [
            'kind' => 'deadline_changed',
            'title' => 'Estimated pickup time changed',
            'message' => 'The restaurant updated your estimated pickup time.',
            'order_id' => $this->order->id,
            'estimated_ready_at_utc' => $this->order->estimated_ready_at_utc?->utc()->toIso8601String(),
            'tracking_path' => "/orders/{$this->order->id}",
        ];
    }
}
