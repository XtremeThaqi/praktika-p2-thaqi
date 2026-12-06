<?php

use App\Models\Order;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Illuminate\Support\Facades\Broadcast;

/*
|--------------------------------------------------------------------------
| Sofra private order channels
|--------------------------------------------------------------------------
|
| Channel names are only addresses. Every subscription is authorized here
| against the authenticated user's persisted memberships, never against a
| branch, station or order identifier supplied by the client alone.
|
*/

Broadcast::channel('orders.{orderId}', function (User $user, string $orderId) {
    if (! ctype_digit($orderId)) {
        return false;
    }

    return Order::whereKey((int) $orderId)
        ->where('customer_id', $user->id)
        ->exists();
});

Broadcast::channel('branches.{branchId}.orders', function (User $user, string $branchId) {
    if (! ctype_digit($branchId)) {
        return false;
    }

    if ($user->is_platform_admin) {
        return true;
    }

    return StaffMembership::where('user_id', $user->id)
        ->where('branch_id', (int) $branchId)
        ->whereIn('role', [StaffMembership::ROLE_MANAGER, StaffMembership::ROLE_PICKUP])
        ->where('is_active', true)
        ->exists();
});

Broadcast::channel('branches.{branchId}.kitchen', function (User $user, string $branchId) {
    if (! ctype_digit($branchId)) {
        return false;
    }

    if ($user->is_platform_admin) {
        return true;
    }

    return StaffMembership::where('user_id', $user->id)
        ->where('branch_id', (int) $branchId)
        ->where('role', StaffMembership::ROLE_KITCHEN)
        ->where('is_active', true)
        ->whereNull('station_id')
        ->exists();
});

Broadcast::channel('stations.{stationId}', function (User $user, string $stationId) {
    if (! ctype_digit($stationId)) {
        return false;
    }

    $station = Station::find((int) $stationId);
    if ($station === null) {
        return false;
    }

    if ($user->is_platform_admin) {
        return true;
    }

    return StaffMembership::where('user_id', $user->id)
        ->where('branch_id', $station->branch_id)
        ->where('role', StaffMembership::ROLE_KITCHEN)
        ->where('is_active', true)
        ->where('station_id', $station->id)
        ->exists();
});

/*
| A customer's own notifications. Only the signed-in user may listen to
| their own channel; the id in the name is never trusted on its own.
*/
Broadcast::channel('users.{userId}', function (User $user, string $userId) {
    return ctype_digit($userId) && (int) $userId === $user->id;
});
