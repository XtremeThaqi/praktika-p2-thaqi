<?php

namespace App\Notifications;

class OrderAcceptedNotification extends OrderCustomerNotification
{
    protected function kind(): string
    {
        return 'order_accepted';
    }

    protected function title(): string
    {
        return 'Order accepted';
    }

    protected function message(): string
    {
        return "{$this->orderLabel()} was accepted.";
    }
}
