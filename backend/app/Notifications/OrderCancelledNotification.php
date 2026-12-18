<?php

namespace App\Notifications;

class OrderCancelledNotification extends OrderCustomerNotification
{
    protected function kind(): string
    {
        return 'order_cancelled';
    }

    protected function title(): string
    {
        return 'Order cancelled';
    }

    protected function message(): string
    {
        return "{$this->orderLabel()} was cancelled by the restaurant. Open the order for details.";
    }
}
