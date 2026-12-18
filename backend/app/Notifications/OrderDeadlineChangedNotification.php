<?php

namespace App\Notifications;

class OrderDeadlineChangedNotification extends OrderCustomerNotification
{
    protected function kind(): string
    {
        return 'deadline_changed';
    }

    protected function title(): string
    {
        return 'Estimated pickup time changed';
    }

    protected function message(): string
    {
        return "{$this->restaurantName()} updated the estimated pickup time for order #{$this->order->id}.";
    }
}
