<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\IdempotencyKey;
use App\Models\Order;
use App\Models\PickupSlot;
use App\Support\ManagementInput;
use App\Support\MenuPrice;
use App\Support\OrderPayload;
use App\Support\OrderStatePublisher;
use App\Support\OrderWorkflow;
use App\Support\PickupTokenService;
use Carbon\Carbon;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function slots(Request $request, Branch $branch): JsonResponse
    {
        $date = $request->validate(['date' => ['required', 'date_format:Y-m-d']])['date'];
        $branch->load(['restaurant', 'openingHours']);
        abort_unless($branch->acceptsNewPickupOrders(), 404);
        abort_if($branch->max_pickup_orders_per_slot < 1 || $branch->slot_interval_minutes < 1, 409);
        $zone = new \DateTimeZone($branch->timezone);
        $day = Carbon::createFromFormat('Y-m-d', $date, $zone)->startOfDay();
        if ($day->lt(Carbon::now($zone)->startOfDay()) || $day->gt(Carbon::now($zone)->startOfDay()->addDays($branch->advance_booking_days))) {
            return response()->json(['data' => []]);
        }
        $slots = [];
        $hours = $branch->openingHours->where('weekday', $day->dayOfWeekIso);
        foreach ($hours as $hour) {
            $start = Carbon::parse($date.' '.$hour->opens_at, $zone);
            $end = Carbon::parse($date.' '.$hour->closes_at, $zone);
            if ($hour->closes_next_day) {
                $end->addDay();
            } for ($cursor = $start->copy(); $cursor->copy()->addMinutes($branch->slot_interval_minutes)->lte($end); $cursor->addMinutes($branch->slot_interval_minutes)) {
                if ($cursor->lte(Carbon::now($zone))) {
                    continue;
                } $slot = PickupSlot::where('branch_id', $branch->id)->where('starts_at_utc', $cursor->copy()->utc())->first();
                $capacity = $slot?->capacity ?? $branch->max_pickup_orders_per_slot;
                $reserved = $slot?->reserved_count ?? 0;
                $slots[] = ['starts_at' => $cursor->toIso8601String(), 'ends_at' => $cursor->copy()->addMinutes($branch->slot_interval_minutes)->toIso8601String(), 'remaining' => max(0, $capacity - $reserved), 'available' => $reserved < $capacity];
            }
        }

        return response()->json(['data' => $slots]);
    }

    public function store(Request $request, ManagementInput $input, MenuPrice $prices, PickupTokenService $pickupTokens, OrderStatePublisher $publisher): JsonResponse
    {
        $input->only($request, ['branch_id', 'pickup_mode', 'scheduled_slot_start', 'expected_total_cents', 'lines']);
        $data = $request->validate(['branch_id' => ['required', 'integer', 'min:1'], 'pickup_mode' => ['required', 'in:asap,scheduled'], 'scheduled_slot_start' => ['nullable', 'date'], 'expected_total_cents' => ['required', 'integer', 'min:0'], 'lines' => ['required', 'array', 'min:1', 'max:20'], 'lines.*' => ['required', 'array:product_id,choice_ids,quantity,note'], 'lines.*.product_id' => ['required', 'integer', 'min:1'], 'lines.*.choice_ids' => ['present', 'array', 'max:60', fn ($attribute, $value, $fail) => is_array($value) && count($value) !== count(array_unique($value, SORT_REGULAR)) ? $fail('Choose each option only once.') : null], 'lines.*.choice_ids.*' => ['integer', 'min:1'], 'lines.*.quantity' => ['required', 'integer', 'between:1,20'], 'lines.*.note' => ['nullable', 'string', 'max:500']]);
        if (($data['pickup_mode'] === 'scheduled') !== ! empty($data['scheduled_slot_start'])) {
            throw ValidationException::withMessages(['scheduled_slot_start' => 'A scheduled pickup requires one slot.']);
        }
        $key = trim((string) $request->header('Idempotency-Key'));
        if (! preg_match('/^[A-Za-z0-9._-]{8,128}$/D', $key)) {
            return response()->json(['message' => 'A valid Idempotency-Key header is required.'], 422);
        }
        $normalized = $data;
        foreach ($normalized['lines'] as &$line) {
            sort($line['choice_ids'], SORT_NUMERIC);
        } $hash = hash('sha256', json_encode($normalized, JSON_THROW_ON_ERROR));
        try {
            return DB::transaction(function () use ($request, $data, $key, $hash, $prices, $pickupTokens, $publisher) {
                $existing = IdempotencyKey::where('user_id', $request->user()->id)->where('key', $key)->lockForUpdate()->first();
                if ($existing) {
                    if (! hash_equals($existing->request_hash, $hash)) {
                        return response()->json(['message' => 'This idempotency key was used for a different request.', 'code' => 'idempotency_conflict'], 409);
                    }

                    return response()->json(['data' => $existing->order->load('items.options', 'payment'), 'idempotent' => true]);
                }
                $branch = Branch::with(['restaurant', 'openingHours'])->lockForUpdate()->findOrFail($data['branch_id']);
                abort_unless($branch->acceptsNewPickupOrders(), 409);
                abort_if($branch->max_pickup_orders_per_slot < 1 || $branch->slot_interval_minutes < 1, 409);
                $now = Carbon::now($branch->timezone);
                if ($data['pickup_mode'] === 'asap' && ! $this->isOpenAt($branch, $now)) {
                    return response()->json(['message' => 'This branch is not accepting ASAP orders right now.', 'code' => 'closed'], 409);
                } $priced = $prices->calculateBatch($branch->id, $data['lines']);
                $total = 0;
                foreach ($priced as $i => $result) {
                    if ($result['unit_cents'] === null) {
                        return response()->json(['message' => 'One or more items are unavailable.', 'code' => 'cart_invalid'], 409);
                    }$total += $result['unit_cents'] * $data['lines'][$i]['quantity'];
                }
                if ($total !== $data['expected_total_cents']) {
                    $quote = ['subtotal_cents' => $total, 'lines' => array_map(fn ($r) => ['unit_price_cents' => $r['unit_cents']], $priced)];

                    return response()->json(['message' => 'Menu prices changed. Confirm the updated total before retrying.', 'code' => 'price_changed', 'data' => $quote], 409);
                }
                $slot = null;
                if ($data['pickup_mode'] === 'scheduled') {
                    $local = Carbon::parse($data['scheduled_slot_start'])->setTimezone($branch->timezone);
                    $end = $local->copy()->addMinutes($branch->slot_interval_minutes);
                    if ($local->lt($now) || ! $this->withinOpeningHours($branch, $local, $end) || ! $this->isSlotBoundary($branch, $local) || $local->copy()->startOfDay()->gt($now->copy()->startOfDay()->addDays($branch->advance_booking_days))) {
                        return response()->json(['message' => 'That pickup slot is unavailable.', 'code' => 'slot_unavailable'], 409);
                    } $start = $local->copy()->utc();
                    $slot = PickupSlot::where('branch_id', $branch->id)->where('starts_at_utc', $start)->lockForUpdate()->first();
                    if (! $slot) {
                        $slot = PickupSlot::create(['branch_id' => $branch->id, 'starts_at_utc' => $start, 'ends_at_utc' => $end->copy()->utc(), 'capacity' => $branch->max_pickup_orders_per_slot, 'reserved_count' => 0]);
                    } if ($slot->reserved_count >= $slot->capacity) {
                        return response()->json(['message' => 'That pickup slot is full or unavailable.', 'code' => 'slot_full'], 409);
                    } $slot->increment('reserved_count');
                }
                $order = Order::create(['branch_id' => $branch->id, 'customer_id' => $request->user()->id, 'pickup_slot_id' => $slot?->id, 'pickup_mode' => $data['pickup_mode'], 'requested_pickup_at_utc' => $slot?->starts_at_utc, 'status' => 'pending', 'status_version' => 1, 'total_cents' => $total]);
                foreach ($data['lines'] as $i => $line) {
                    $product = $priced[$i]['product'];
                    $item = $order->items()->create(['product_id' => $product->id, 'station_id' => $product->station_id, 'station_name_snapshot' => $product->station?->name, 'product_name_snapshot' => $product->name, 'quantity' => $line['quantity'], 'unit_price_cents' => $priced[$i]['unit_cents'], 'line_total_cents' => $priced[$i]['unit_cents'] * $line['quantity'], 'note' => $line['note'] ?? null]);
                    $selected = array_fill_keys($line['choice_ids'], true);
                    foreach ($product->optionGroups as $group) {
                        foreach ($group->choices as $choice) {
                            if (isset($selected[$choice->id])) {
                                $item->options()->create(['option_choice_id' => $choice->id, 'group_name_snapshot' => $group->name, 'choice_name_snapshot' => $choice->name, 'price_delta_cents_snapshot' => $choice->price_delta_cents]);
                            }
                        }
                    }
                }
                $order->statusHistory()->create(['version' => 1, 'to_status' => 'pending', 'changed_at_utc' => now()->utc()]);
                $order->payment()->create(['status' => 'unpaid', 'amount_cents' => $total]);
                $pickupTokens->issue($order);
                // Sent after the commit, so staff screens hear about the new order at once.
                $publisher->publish($order, 'placed');
                IdempotencyKey::create(['user_id' => $request->user()->id, 'branch_id' => $branch->id, 'order_id' => $order->id, 'key' => $key, 'request_hash' => $hash, 'expires_at' => now()->addHours(24)]);

                return response()->json(['data' => $order->load('items.options', 'payment')], 201);
            }, 3);
        } catch (UniqueConstraintViolationException $e) {
            $existing = IdempotencyKey::where('user_id', $request->user()->id)->where('key', $key)->first();
            if ($existing && hash_equals($existing->request_hash, $hash)) {
                return response()->json(['data' => $existing->order->load('items.options', 'payment'), 'idempotent' => true]);
            }

            return response()->json(['message' => 'This idempotency key was used for a different request.', 'code' => 'idempotency_conflict'], 409);
        }
    }

    public function index(Request $request, OrderPayload $payload): JsonResponse
    {
        $page = Order::where('customer_id', $request->user()->id)
            ->with(OrderPayload::CUSTOMER_LIST_RELATIONS)
            ->latest()
            ->paginate(20);
        $page->setCollection($page->getCollection()->map(fn (Order $order) => $payload->customer($order, detail: false)));

        return response()->json(['data' => $page]);
    }

    public function show(Request $request, Order $order, OrderPayload $payload): JsonResponse
    {
        abort_unless($order->customer_id === $request->user()->id, 404);

        return response()->json(['data' => $payload->customer($order)]);
    }

    public function pickupCode(Request $request, Order $order, PickupTokenService $pickupTokens): JsonResponse
    {
        abort_unless($order->customer_id === $request->user()->id, 404);

        $token = $order->pickupToken()->first();
        if ($token === null) {
            return response()->json([
                'message' => 'A pickup code is not available for this order.',
                'code' => 'pickup_code_unavailable',
            ], 404);
        }

        $used = $token->isUsed();
        $terminal = in_array($order->status, [Order::STATUS_COMPLETED, Order::STATUS_REJECTED, Order::STATUS_CANCELLED], true);
        $available = ! $used && ! $terminal;

        return response()->json(['data' => [
            'order_id' => $order->id,
            'status' => $order->status,
            'available' => $available,
            'used' => $used,
            'code' => $available ? $pickupTokens->reveal($token) : null,
            'message' => match (true) {
                $used => 'This pickup code has already been used.',
                $order->status === Order::STATUS_COMPLETED => 'This order was completed and the pickup code is no longer active.',
                $terminal => 'This order is no longer eligible for pickup.',
                default => null,
            },
        ]]);
    }

    public function cancel(Request $request, Order $order, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        abort_unless($order->customer_id === $request->user()->id, 404);
        $updated = $workflow->cancelByCustomer($order->id, $request->user()->id, $request->user());

        return response()->json(['data' => $payload->customer($updated)]);
    }

    private function isOpenAt(Branch $branch, Carbon $at): bool
    {
        return $this->withinOpeningHours($branch, $at, $at) || $this->withinOpeningHours($branch, $at->copy()->subDay(), $at);
    }

    private function withinOpeningHours(Branch $branch, Carbon $start, Carbon $end): bool
    {
        foreach ($branch->openingHours->where('weekday', $start->dayOfWeekIso) as $hour) {
            $open = Carbon::parse($start->toDateString().' '.$hour->opens_at, $branch->timezone);
            $close = Carbon::parse($start->toDateString().' '.$hour->closes_at, $branch->timezone);
            if ($hour->closes_next_day) {
                $close->addDay();
            }if ($start->gte($open) && $end->lte($close)) {
                return true;
            }
        }

        return false;
    }

    private function isSlotBoundary(Branch $branch, Carbon $start): bool
    {
        foreach ($branch->openingHours->where('weekday', $start->dayOfWeekIso) as $hour) {
            $open = Carbon::parse($start->toDateString().' '.$hour->opens_at, $branch->timezone);
            if ($start->gte($open) && $start->diffInMinutes($open) % $branch->slot_interval_minutes === 0) {
                return true;
            }
        }

        return false;
    }
}
