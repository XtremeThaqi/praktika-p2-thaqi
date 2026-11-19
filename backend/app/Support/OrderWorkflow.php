<?php

namespace App\Support;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PickupSlot;
use App\Models\ReadyTimeHistory;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

class OrderWorkflow
{
    public function accept(int $orderId, int $branchId, User $actor, Carbon $estimatedReadyAt): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor, $estimatedReadyAt) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_PENDING], 'Only pending orders can be accepted.');

            $readyAt = $estimatedReadyAt->copy()->utc();
            if ($readyAt->lte(now()->utc())) {
                throw ValidationException::withMessages(['estimated_ready_at' => 'Choose an estimated pickup time in the future.']);
            }

            $order->estimated_ready_at_utc = $readyAt;
            $this->transition($order, Order::STATUS_ACCEPTED, $actor);

            return $order->fresh();
        }, 3);
    }

    public function reject(int $orderId, int $branchId, User $actor, string $reason): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor, $reason) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_PENDING], 'Only pending orders can be rejected.');
            $this->releaseCapacity($order);
            $this->transition($order, Order::STATUS_REJECTED, $actor, $reason);

            return $order->fresh();
        }, 3);
    }

    public function cancel(int $orderId, int $branchId, User $actor, bool $manager, ?string $reason = null): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor, $manager, $reason) {
            $order = $this->lockOrder($orderId, $branchId);
            $allowed = $manager
                ? [Order::STATUS_ACCEPTED, Order::STATUS_PREPARING, Order::STATUS_READY]
                : [Order::STATUS_PENDING];
            $this->requireStatus($order, $allowed, $manager
                ? 'Only accepted, preparing or ready orders can be cancelled by a manager.'
                : 'Only pending orders can be cancelled.');

            $this->releaseCapacity($order);
            $this->transition($order, Order::STATUS_CANCELLED, $actor, $manager ? $reason : null);

            return $order->fresh();
        }, 3);
    }

    public function cancelByCustomer(int $orderId, int $customerId, User $actor): Order
    {
        return DB::transaction(function () use ($orderId, $customerId, $actor) {
            $order = Order::where('customer_id', $customerId)
                ->whereKey($orderId)
                ->lockForUpdate()
                ->firstOrFail();
            $this->requireStatus($order, [Order::STATUS_PENDING], 'Only pending orders can be cancelled.');

            $this->releaseCapacity($order);
            $this->transition($order, Order::STATUS_CANCELLED, $actor);

            return $order->fresh();
        }, 3);
    }

    public function updateEstimatedReady(int $orderId, int $branchId, User $actor, Carbon $estimatedReadyAt, string $reason): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor, $estimatedReadyAt, $reason) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_ACCEPTED, Order::STATUS_PREPARING], 'Only accepted or preparing orders can receive a new estimated ready time.');

            $readyAt = $estimatedReadyAt->copy()->utc();
            if ($readyAt->lte(now()->utc())) {
                throw ValidationException::withMessages(['estimated_ready_at' => 'Choose an estimated pickup time in the future.']);
            }
            if ($order->estimated_ready_at_utc?->equalTo($readyAt)) {
                throw ValidationException::withMessages(['estimated_ready_at' => 'Choose a different estimated pickup time.']);
            }

            $previous = $order->estimated_ready_at_utc?->copy();
            $order->estimated_ready_at_utc = $readyAt;
            $order->save();

            ReadyTimeHistory::create([
                'order_id' => $order->id,
                'changed_by' => $actor->id,
                'previous_ready_at_utc' => $previous?->utc(),
                'new_ready_at_utc' => $readyAt,
                'reason' => $reason,
                'changed_at_utc' => now()->utc(),
            ]);

            return $order->fresh();
        }, 3);
    }

    public function startPreparation(int $orderId, int $branchId, User $actor): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_ACCEPTED], 'Only accepted orders can enter preparation.');

            $order->preparation_started_at_utc = now()->utc();
            $this->transition($order, Order::STATUS_PREPARING, $actor);

            return $order->fresh();
        }, 3);
    }

    public function updateItem(int $orderId, int $branchId, int $itemId, User $actor, string $targetStatus): OrderItem
    {
        return DB::transaction(function () use ($orderId, $branchId, $itemId, $actor, $targetStatus) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_PREPARING], 'Items can only be prepared while the order is in preparation.');

            $item = $order->items()->whereKey($itemId)->lockForUpdate()->firstOrFail();
            $from = $item->preparation_status;

            if ($targetStatus === OrderItem::PREPARATION_IN_PROGRESS) {
                if ($from !== OrderItem::PREPARATION_PENDING) {
                    throw new ConflictHttpException('Only pending items can be started.');
                }
                $item->preparation_status = OrderItem::PREPARATION_IN_PROGRESS;
                $item->preparation_started_at_utc = now()->utc();
            } elseif ($targetStatus === OrderItem::PREPARATION_COMPLETED) {
                if ($from !== OrderItem::PREPARATION_IN_PROGRESS) {
                    throw new ConflictHttpException('Only in-progress items can be completed.');
                }
                $item->preparation_status = OrderItem::PREPARATION_COMPLETED;
                $item->preparation_completed_at_utc = now()->utc();
                $item->completed_by = $actor->id;
            } else {
                throw ValidationException::withMessages(['status' => 'Choose in_progress or completed.']);
            }

            $item->save();
            $item->preparationEvents()->create([
                'station_id' => $item->station_id,
                'changed_by' => $actor->id,
                'from_status' => $from,
                'to_status' => $item->preparation_status,
                'changed_at_utc' => now()->utc(),
            ]);

            return $item->fresh();
        }, 3);
    }

    public function confirmPackaging(int $orderId, int $branchId, User $actor): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_PREPARING], 'Packaging can only be confirmed while the order is in preparation.');
            $this->assertEveryItemCompleted($order, 'Every item must be completed before packaging can be confirmed.');

            if ($order->packaging_confirmed_at_utc === null) {
                $order->packaging_confirmed_at_utc = now()->utc();
                $order->packaging_confirmed_by = $actor->id;
                $order->save();
            }

            return $order->fresh();
        }, 3);
    }

    public function markReady(int $orderId, int $branchId, User $actor): Order
    {
        return DB::transaction(function () use ($orderId, $branchId, $actor) {
            $order = $this->lockOrder($orderId, $branchId);
            $this->requireStatus($order, [Order::STATUS_PREPARING], 'Only orders in preparation can be marked ready.');
            $this->assertEveryItemCompleted($order, 'Every item must be completed before the order can be marked ready.');

            if ($order->packaging_confirmed_at_utc === null) {
                throw new ConflictHttpException('Confirm packaging before marking the order ready.');
            }

            $this->transition($order, Order::STATUS_READY, $actor);

            return $order->fresh();
        }, 3);
    }

    private function lockOrder(int $orderId, int $branchId): Order
    {
        return Order::where('branch_id', $branchId)->whereKey($orderId)->lockForUpdate()->firstOrFail();
    }

    private function requireStatus(Order $order, array $allowed, string $message): void
    {
        if (! in_array($order->status, $allowed, true)) {
            throw new ConflictHttpException($message);
        }
    }

    private function assertEveryItemCompleted(Order $order, string $message): void
    {
        $total = $order->items()->count();
        $incomplete = $order->items()->where('preparation_status', '!=', OrderItem::PREPARATION_COMPLETED)->exists();

        if ($total === 0 || $incomplete) {
            throw new ConflictHttpException($message);
        }
    }

    private function releaseCapacity(Order $order): void
    {
        if ($order->pickup_slot_id === null || $order->capacity_released_at_utc !== null) {
            return;
        }

        $slot = PickupSlot::whereKey($order->pickup_slot_id)->lockForUpdate()->first();
        if ($slot && $slot->reserved_count > 0) {
            $slot->decrement('reserved_count');
        }

        $order->capacity_released_at_utc = now()->utc();
    }

    private function transition(Order $order, string $toStatus, User $actor, ?string $reason = null): void
    {
        $fromStatus = $order->status;
        $order->status = $toStatus;
        $order->status_version++;
        $order->save();

        $order->statusHistory()->create([
            'changed_by' => $actor->id,
            'version' => $order->status_version,
            'from_status' => $fromStatus,
            'to_status' => $toStatus,
            'reason' => $reason,
            'changed_at_utc' => now()->utc(),
        ]);
    }
}
