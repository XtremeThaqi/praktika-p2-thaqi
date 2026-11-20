<?php

namespace App\Events;

use Illuminate\Broadcasting\InteractsWithSockets;
use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

class OrderStateChanged implements ShouldBroadcastNow
{
    use Dispatchable, InteractsWithSockets;

    /**
     * @param  array<int, int>  $stationIds
     */
    public function __construct(
        public readonly int $orderId,
        public readonly int $branchId,
        public readonly string $status,
        public readonly int $statusVersion,
        public readonly ?string $estimatedReadyAtUtc,
        public readonly string $changeType,
        public readonly array $stationIds,
        public readonly string $occurredAtUtc,
    ) {}

    /**
     * @return array<int, PrivateChannel>
     */
    public function broadcastOn(): array
    {
        $channels = [
            new PrivateChannel('orders.'.$this->orderId),
            new PrivateChannel('branches.'.$this->branchId.'.orders'),
            new PrivateChannel('branches.'.$this->branchId.'.kitchen'),
        ];

        foreach (array_unique($this->stationIds) as $stationId) {
            $channels[] = new PrivateChannel('stations.'.$stationId);
        }

        return $channels;
    }

    public function broadcastAs(): string
    {
        return 'OrderStateChanged';
    }

    /**
     * Deliberately minimal: identifiers and lifecycle markers only. Customer,
     * staff, payment and item detail stay behind the authorized HTTP API.
     *
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return [
            'order_id' => $this->orderId,
            'branch_id' => $this->branchId,
            'status' => $this->status,
            'status_version' => $this->statusVersion,
            'estimated_ready_at_utc' => $this->estimatedReadyAtUtc,
            'change_type' => $this->changeType,
            'occurred_at_utc' => $this->occurredAtUtc,
        ];
    }
}
