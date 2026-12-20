<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\OpeningHour;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderItemPreparationEvent;
use App\Models\OrderStatusHistory;
use App\Models\Product;
use App\Models\ReadyTimeHistory;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

class OrderPayload
{
    public function manager(Order $order): array
    {
        return $this->base($order, $order->items()->get());
    }

    public function kitchen(Order $order, ?int $stationId): array
    {
        $items = $stationId === null
            ? $order->items()->get()
            : $order->items()->where('station_id', $stationId)->get();

        return $this->base($order, $items, $stationId);
    }

    /** Branch columns the customer projection reads; list queries eager load the same set. */
    public const CUSTOMER_BRANCH_COLUMNS = 'branch:id,restaurant_id,name,city,timezone,pickup_instructions,address_line_1,address_line_2,postal_code,contact_phone';

    /** Relations the customer list projection needs, so each page costs a fixed number of queries. */
    public const CUSTOMER_LIST_RELATIONS = [
        self::CUSTOMER_BRANCH_COLUMNS,
        'branch.restaurant:id,name',
        'items.options',
        'payment',
        'statusHistory',
        'readyTimeHistory',
    ];

    /**
     * Customer-facing projection for order tracking and reconnect recovery.
     * It intentionally omits staff identities, payment records, station
     * assignments and every other internal fulfillment field.
     *
     * The list ($detail = false) adds only the restaurant; the detail adds where
     * and when to collect: address, phone and opening hours. Missing values are
     * returned as null, never filled in.
     */
    public function customer(Order $order, bool $detail = true): array
    {
        $order->loadMissing(self::CUSTOMER_LIST_RELATIONS);
        if ($detail) {
            $order->loadMissing(['branch.openingHours' => fn ($hours) => $hours->orderBy('weekday')->orderBy('opens_at')]);
        }

        $branch = $order->branch;

        return [
            'id' => $order->id,
            'branch_id' => $order->branch_id,
            'restaurant' => $branch?->restaurant ? [
                'id' => $branch->restaurant->id,
                'name' => $branch->restaurant->name,
            ] : null,
            'branch' => $branch ? [
                'id' => $branch->id,
                'name' => $branch->name,
                'city' => $branch->city,
                'timezone' => $branch->timezone,
                'pickup_instructions' => $branch->pickup_instructions,
                ...($detail ? $this->customerBranchDetail($branch) : []),
            ] : null,
            'pickup_mode' => $order->pickup_mode,
            'requested_pickup_at_utc' => $this->iso($order->requested_pickup_at_utc),
            'estimated_ready_at_utc' => $this->iso($order->estimated_ready_at_utc),
            'preparation_started_at_utc' => $this->iso($order->preparation_started_at_utc),
            'capacity_released_at_utc' => $this->iso($order->capacity_released_at_utc),
            'status' => $order->status,
            'status_version' => $order->status_version,
            'can_cancel' => OrderWorkflow::customerCanCancel($order),
            'total_cents' => $order->total_cents,
            'payment' => $order->payment ? ['status' => $order->payment->status] : null,
            'server_time_utc' => now()->utc()->toIso8601String(),
            'created_at' => $this->iso($order->created_at),
            'items' => $order->items->map(fn (OrderItem $item) => [
                'id' => $item->id,
                'product_name_snapshot' => $item->product_name_snapshot,
                'quantity' => $item->quantity,
                'unit_price_cents' => $item->unit_price_cents,
                'line_total_cents' => $item->line_total_cents,
                'note' => $item->note,
                'options' => $item->options->map(fn ($option) => [
                    'group_name_snapshot' => $option->group_name_snapshot,
                    'choice_name_snapshot' => $option->choice_name_snapshot,
                    'price_delta_cents_snapshot' => $option->price_delta_cents_snapshot,
                ])->values()->all(),
            ])->values()->all(),
            'status_history' => $order->statusHistory->map(fn (OrderStatusHistory $history) => [
                'version' => $history->version,
                'from_status' => $history->from_status,
                'to_status' => $history->to_status,
                'reason' => $history->reason,
                'changed_at_utc' => $this->iso($history->changed_at_utc),
            ])->values()->all(),
            'ready_time_history' => $order->readyTimeHistory->map(fn (ReadyTimeHistory $history) => [
                'previous_ready_at_utc' => $this->iso($history->previous_ready_at_utc),
                'new_ready_at_utc' => $this->iso($history->new_ready_at_utc),
                'reason' => $history->reason,
                'changed_at_utc' => $this->iso($history->changed_at_utc),
            ])->values()->all(),
        ];
    }

    /** Address, phone and opening hours for collecting a customer order. */
    private function customerBranchDetail(Branch $branch): array
    {
        $hours = $branch->openingHours
            ->sortBy([['weekday', 'asc'], ['opens_at', 'asc']])
            ->map(fn (OpeningHour $hour) => [
                'weekday' => $hour->weekday,
                'opens_at' => substr((string) $hour->opens_at, 0, 5),
                'closes_at' => substr((string) $hour->closes_at, 0, 5),
                'closes_next_day' => (bool) $hour->closes_next_day,
            ])
            ->values()
            ->all();

        return [
            'address_line_1' => $this->filled($branch->address_line_1),
            'address_line_2' => $this->filled($branch->address_line_2),
            'postal_code' => $this->filled($branch->postal_code),
            'contact_phone' => $this->filled($branch->contact_phone),
            // Weekday 1 = Monday … 7 = Sunday, times in the branch timezone above. Null when none are saved.
            'opening_hours' => $hours === [] ? null : $hours,
        ];
    }

    private function filled(?string $value): ?string
    {
        return $value === null || trim($value) === '' ? null : $value;
    }

    /**
     * Pickup-station projection: enough information to identify, charge and
     * hand over an order, without customer contact details, staff histories
     * or internal station assignments.
     */
    public function pickup(Order $order): array
    {
        $order->loadMissing([
            'branch:id,name,timezone',
            'customer:id,name',
            'items.options',
            'payment.recordedBy:id,name',
            'completedBy:id,name',
        ]);

        return [
            'id' => $order->id,
            'branch_id' => $order->branch_id,
            'branch' => $order->branch ? [
                'id' => $order->branch->id,
                'name' => $order->branch->name,
                'timezone' => $order->branch->timezone,
            ] : null,
            'status' => $order->status,
            'status_version' => $order->status_version,
            'pickup_mode' => $order->pickup_mode,
            'requested_pickup_at_utc' => $this->iso($order->requested_pickup_at_utc),
            'estimated_ready_at_utc' => $this->iso($order->estimated_ready_at_utc),
            'total_cents' => $order->total_cents,
            'server_time_utc' => now()->utc()->toIso8601String(),
            'created_at' => $this->iso($order->created_at),
            'customer' => $order->customer ? ['id' => $order->customer->id, 'name' => $order->customer->name] : null,
            'payment' => $order->payment ? [
                'status' => $order->payment->status,
                'amount_cents' => $order->payment->amount_cents,
                'paid_at_utc' => $this->iso($order->payment->paid_at_utc),
                'recorded_by' => $this->user($order->payment->recordedBy),
            ] : null,
            'items' => $order->items->map(fn (OrderItem $item) => [
                'id' => $item->id,
                'product_name_snapshot' => $item->product_name_snapshot,
                'quantity' => $item->quantity,
                'unit_price_cents' => $item->unit_price_cents,
                'line_total_cents' => $item->line_total_cents,
                'note' => $item->note,
                'options' => $item->options->map(fn ($option) => [
                    'group_name_snapshot' => $option->group_name_snapshot,
                    'choice_name_snapshot' => $option->choice_name_snapshot,
                    'price_delta_cents_snapshot' => $option->price_delta_cents_snapshot,
                ])->values()->all(),
            ])->values()->all(),
            'completed_at_utc' => $this->iso($order->completed_at_utc),
            'completed_by' => $this->user($order->completedBy),
        ];
    }

    private function base(Order $order, $items, ?int $viewerStationId = null): array
    {
        $order->loadMissing([
            'customer:id,name',
            'statusHistory.changedBy:id,name',
            'readyTimeHistory.changedBy:id,name',
            'payment',
            'packagingConfirmedBy:id,name',
        ]);
        $allItems = $order->items()->get();
        $items->loadMissing(['options', 'completedBy:id,name', 'preparationEvents.changedBy:id,name']);

        return [
            'id' => $order->id,
            'branch_id' => $order->branch_id,
            'pickup_slot_id' => $order->pickup_slot_id,
            'pickup_mode' => $order->pickup_mode,
            'requested_pickup_at_utc' => $this->iso($order->requested_pickup_at_utc),
            'estimated_ready_at_utc' => $this->iso($order->estimated_ready_at_utc),
            'preparation_started_at_utc' => $this->iso($order->preparation_started_at_utc),
            'packaging_confirmed_at_utc' => $this->iso($order->packaging_confirmed_at_utc),
            'capacity_released_at_utc' => $this->iso($order->capacity_released_at_utc),
            'status' => $order->status,
            'status_version' => $order->status_version,
            'total_cents' => $order->total_cents,
            'suggested_prep_minutes' => $this->suggestedPrepMinutes($order, $allItems),
            'server_time_utc' => now()->utc()->toIso8601String(),
            'created_at' => $this->iso($order->created_at),
            'customer' => $order->customer ? ['id' => $order->customer->id, 'name' => $order->customer->name] : null,
            'packaging_confirmed_by' => $this->user($order->packagingConfirmedBy),
            'items' => $items->map(fn (OrderItem $item) => $this->item($item))->values()->all(),
            'payment' => $order->payment ? [
                'status' => $order->payment->status,
                'amount_cents' => $order->payment->amount_cents,
            ] : null,
            'status_history' => $order->statusHistory->map(fn (OrderStatusHistory $history) => [
                'version' => $history->version,
                'from_status' => $history->from_status,
                'to_status' => $history->to_status,
                'reason' => $history->reason,
                'changed_by' => $this->user($history->changedBy),
                'changed_at_utc' => $this->iso($history->changed_at_utc),
            ])->values()->all(),
            'ready_time_history' => $order->readyTimeHistory->map(fn (ReadyTimeHistory $history) => [
                'previous_ready_at_utc' => $this->iso($history->previous_ready_at_utc),
                'new_ready_at_utc' => $this->iso($history->new_ready_at_utc),
                'reason' => $history->reason,
                'changed_by' => $this->user($history->changedBy),
                'changed_at_utc' => $this->iso($history->changed_at_utc),
            ])->values()->all(),
            'preparation' => [
                'items_total' => $allItems->count(),
                'items_completed' => $allItems->where('preparation_status', OrderItem::PREPARATION_COMPLETED)->count(),
                'all_items_completed' => $allItems->isNotEmpty()
                    && $allItems->every(fn (OrderItem $item) => $item->preparation_status === OrderItem::PREPARATION_COMPLETED),
                'packaging_confirmed' => $order->packaging_confirmed_at_utc !== null,
                'viewer_station_id' => $viewerStationId,
            ],
        ];
    }

    /**
     * Minutes to suggest for a ready time. Items are prepared in parallel, so it
     * is the longest base preparation time of the order's dishes, not their sum.
     * Falls back to the branch's default when no dish has a time set.
     */
    private function suggestedPrepMinutes(Order $order, Collection $allItems): int
    {
        $productIds = $allItems->pluck('product_id')->filter()->unique()->values();
        $longest = $productIds->isEmpty() ? 0 : (int) Product::whereIn('id', $productIds)->max('prep_minutes');
        if ($longest > 0) {
            return $longest;
        }

        return (int) (Branch::whereKey($order->branch_id)->value('default_prep_minutes') ?: 20);
    }

    private function item(OrderItem $item): array
    {
        $item->loadMissing(['options', 'completedBy:id,name', 'preparationEvents.changedBy:id,name']);

        return [
            'id' => $item->id,
            'product_id' => $item->product_id,
            'product_name_snapshot' => $item->product_name_snapshot,
            'quantity' => $item->quantity,
            'unit_price_cents' => $item->unit_price_cents,
            'line_total_cents' => $item->line_total_cents,
            'note' => $item->note,
            'station_id' => $item->station_id,
            'station_name_snapshot' => $item->station_name_snapshot,
            'preparation_status' => $item->preparation_status,
            'preparation_started_at_utc' => $this->iso($item->preparation_started_at_utc),
            'preparation_completed_at_utc' => $this->iso($item->preparation_completed_at_utc),
            'completed_by' => $this->user($item->completedBy),
            'options' => $item->options->map(fn ($option) => [
                'group_name_snapshot' => $option->group_name_snapshot,
                'choice_name_snapshot' => $option->choice_name_snapshot,
                'price_delta_cents_snapshot' => $option->price_delta_cents_snapshot,
            ])->values()->all(),
            'preparation_events' => $item->preparationEvents->map(fn (OrderItemPreparationEvent $event) => [
                'from_status' => $event->from_status,
                'to_status' => $event->to_status,
                'station_id' => $event->station_id,
                'changed_by' => $this->user($event->changedBy),
                'changed_at_utc' => $this->iso($event->changed_at_utc),
            ])->values()->all(),
        ];
    }

    private function user(?User $user): ?array
    {
        return $user ? ['id' => $user->id, 'name' => $user->name] : null;
    }

    private function iso(?CarbonInterface $date): ?string
    {
        return $date?->copy()->utc()->toIso8601String();
    }
}
