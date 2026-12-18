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
        return 'Order not accepted';
    }

    protected function message(): string
    {
        return "{$this->orderLabel()} was rejected. Open the order for details.";
    }
}
