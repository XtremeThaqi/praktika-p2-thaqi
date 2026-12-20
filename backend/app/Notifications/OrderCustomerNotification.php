<?php

namespace App\Notifications;

use App\Models\Order;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

// Every message names the restaurant, for customers with orders at several places.
abstract class OrderCustomerNotification extends Notification
{
    use Queueable;

    public function __construct(protected readonly Order $order) {}

    public function via(object $notifiable): array
    {
        return ['database', 'broadcast'];
    }

    abstract protected function kind(): string;

    abstract protected function title(): string;

    abstract protected function message(): string;

    public function toDatabase(object $notifiable): array
    {
        return [
            'kind' => $this->kind(),
            'title' => $this->title(),
            'message' => $this->message(),
            'order_id' => $this->order->id,
            'restaurant_name' => $this->restaurantName(),
            'estimated_ready_at_utc' => $this->order->estimated_ready_at_utc?->copy()->utc()->toIso8601String(),
            'tracking_path' => "/orders/{$this->order->id}",
        ];
    }

    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toDatabase($notifiable));
    }

    protected function orderLabel(): string
    {
        return "Order #{$this->order->id} from {$this->restaurantName()}";
    }

    protected function restaurantName(): string
    {
        return $this->order->loadMissing('branch.restaurant')->branch->restaurant->name;
    }
}
