<?php

namespace App\Notifications;

use App\Models\Order;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\BroadcastMessage;
use Illuminate\Notifications\Notification;

/**
 * A customer notification about one of their orders: saved for the bell and
 * pushed on the customer's own channel. Every message names the restaurant,
 * so a customer with orders at several places knows which one it is about.
 */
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

    /**
     * The same fields as the saved notification, so the bell can show it at
     * once. Laravel adds the notification id and type.
     */
    public function toBroadcast(object $notifiable): BroadcastMessage
    {
        return new BroadcastMessage($this->toDatabase($notifiable));
    }

    /** "Order #7 from Demo Pizzeria Ardhi" */
    protected function orderLabel(): string
    {
        return "Order #{$this->order->id} from {$this->restaurantName()}";
    }

    protected function restaurantName(): string
    {
        $name = trim((string) $this->order->loadMissing('branch.restaurant')->branch?->restaurant?->name);

        return $name !== '' ? $name : 'the restaurant';
    }
}
