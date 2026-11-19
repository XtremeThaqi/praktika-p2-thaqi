<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\StaffMembership;
use App\Models\User;

class KitchenAccess
{
    public function stationId(User $user, Branch $branch): ?int
    {
        if ($user->is_platform_admin) {
            return null;
        }

        $stationId = StaffMembership::where('user_id', $user->id)
            ->where('branch_id', $branch->id)
            ->where('role', StaffMembership::ROLE_KITCHEN)
            ->where('is_active', true)
            ->value('station_id');

        return $stationId === null ? null : (int) $stationId;
    }

    public function assertOrderVisible(Order $order, ?int $stationId): void
    {
        if ($stationId === null) {
            return;
        }

        abort_unless($order->items()->where('station_id', $stationId)->exists(), 404);
    }

    public function assertItemVisible(OrderItem $item, ?int $stationId): void
    {
        if ($stationId === null) {
            return;
        }

        abort_unless($item->station_id === $stationId, 404);
    }
}
