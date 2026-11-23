<?php

namespace App\Notifications;

use App\Models\Order;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

class OrderReadyNotification extends Notification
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
            'kind' => 'order_ready',
            'title' => 'Order ready for pickup',
            'message' => "Order #{$this->order->id} is ready for pickup.",
            'order_id' => $this->order->id,
            'tracking_path' => "/orders/{$this->order->id}",
        ];
    }
}
