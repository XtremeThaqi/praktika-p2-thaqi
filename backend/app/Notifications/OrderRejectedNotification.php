<?php

namespace App\Notifications;

class OrderRejectedNotification extends OrderCustomerNotification
{
    protected function kind(): string
    {
        return 'order_rejected';
    }

    protected function title(): string
    {
        return 'Order rejected';
    }

    protected function message(): string
    {
        return "{$this->restaurantName()} rejected order #{$this->order->id}. See why.";
    }
}
