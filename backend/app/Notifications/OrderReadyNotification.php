<?php

namespace App\Notifications;

class OrderReadyNotification extends OrderCustomerNotification
{
    protected function kind(): string
    {
        return 'order_ready';
    }

    protected function title(): string
    {
        return 'Order ready for pickup';
    }

    protected function message(): string
    {
        return "{$this->orderLabel()} is ready for pickup.";
    }
}
