<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\IdempotencyKey;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\PickupSlot;
use App\Models\Product;
use App\Models\ReadyTimeHistory;
use App\Models\StaffMembership;
use App\Models\User;
use App\Support\MenuPrice;
use App\Support\OrderWorkflow;
use App\Support\PickupTokenService;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class OrderDemoSeeder extends Seeder
{
    /**
     * Demonstration orders. Every order is created once under a stable
     * idempotency key and then moved through OrderWorkflow. A rerun skips a
     * fixture as soon as its key exists, so tokens are never consumed twice.
     *
     * @var array<int, array<string, mixed>>
     */
    private const FIXTURES = [
        [
            'key' => 'sofra-demo-order-01',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'pending',
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 1, 'choices' => ['portion:demo-choice-0', 'extras:demo-choice-0']],
                ['product' => 'demo-menu-item-4', 'quantity' => 2, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-02',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'scheduled',
            'slot_offset' => 60,
            'slot_capacity' => 1,
            'target' => 'pending',
            'lines' => [
                ['product' => 'demo-menu-item-1', 'quantity' => 1, 'choices' => ['portion:demo-choice-0']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-03',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'scheduled',
            'slot_offset' => 90,
            'target' => 'accepted',
            'lines' => [
                ['product' => 'demo-menu-item-3', 'quantity' => 1, 'choices' => ['portion:demo-choice-1']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-04',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'preparing',
            'ready_offset' => 30,
            'change_deadline_offset' => 15,
            'item_states' => ['completed', 'in_progress'],
            'lines' => [
                ['product' => 'demo-menu-item-1', 'quantity' => 1, 'choices' => ['portion:demo-choice-1', 'extras:demo-choice-1']],
                ['product' => 'demo-menu-item-4', 'quantity' => 1, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-05',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'preparing_overdue',
            'ready_offset' => 30,
            'item_states' => ['in_progress'],
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 1, 'choices' => ['portion:demo-choice-0']],
                ['product' => 'demo-menu-item-2', 'quantity' => 1, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-06',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'ready',
            'ready_offset' => 20,
            'paid' => false,
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 2, 'choices' => ['portion:demo-choice-0', 'extras:demo-choice-0']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-07',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'scheduled',
            'slot_offset' => 120,
            'target' => 'ready',
            'paid' => true,
            'lines' => [
                ['product' => 'demo-menu-item-3', 'quantity' => 1, 'choices' => ['portion:demo-choice-1']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-08',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'completed',
            'ready_offset' => 20,
            'lines' => [
                ['product' => 'demo-menu-item-1', 'quantity' => 1, 'choices' => ['portion:demo-choice-0']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-09',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'stacion',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'completed',
            'ready_offset' => 20,
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 1, 'choices' => ['portion:demo-choice-0']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-10',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'stacion',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'scheduled',
            'slot_offset' => 180,
            'target' => 'cancelled_customer',
            'lines' => [
                ['product' => 'demo-menu-item-4', 'quantity' => 1, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-11',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'cancelled_manager',
            'ready_offset' => 30,
            'lines' => [
                ['product' => 'demo-menu-item-3', 'quantity' => 1, 'choices' => ['portion:demo-choice-1']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-12',
            'restaurant' => 'demo-pizzeria-ardhi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'rejected',
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 1, 'choices' => ['portion:demo-choice-0']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-13',
            'restaurant' => 'demo-kuzhina-lisi',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'pending',
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 2, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-14',
            'restaurant' => 'demo-kuzhina-lisi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'ready',
            'ready_offset' => 20,
            'paid' => false,
            'lines' => [
                ['product' => 'demo-menu-item-2', 'quantity' => 1, 'choices' => []],
                ['product' => 'demo-menu-item-3', 'quantity' => 1, 'choices' => ['portion:demo-choice-0']],
            ],
        ],
        [
            'key' => 'sofra-demo-order-15',
            'restaurant' => 'demo-kuzhina-lisi',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'completed',
            'ready_offset' => 20,
            'lines' => [
                ['product' => 'demo-menu-item-1', 'quantity' => 1, 'choices' => []],
                ['product' => 'demo-menu-item-4', 'quantity' => 1, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-16',
            'restaurant' => 'demo-kuzhina-lisi',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'accepted',
            'ready_offset' => 35,
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 1, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-17',
            'restaurant' => 'demo-laboratori-i-shpejte',
            'branch' => 'qender',
            'customer' => 'customer-two@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'preparing',
            'ready_offset' => 25,
            'item_states' => ['in_progress'],
            'lines' => [
                ['product' => 'demo-menu-item-0', 'quantity' => 1, 'choices' => ['portion:demo-choice-0', 'extras:demo-choice-0']],
                ['product' => 'demo-menu-item-3', 'quantity' => 1, 'choices' => []],
            ],
        ],
        [
            'key' => 'sofra-demo-order-18',
            'restaurant' => 'demo-kafe-panorama',
            'branch' => 'qender',
            'customer' => 'customer-one@demo.sofra.invalid',
            'mode' => 'asap',
            'target' => 'ready',
            'ready_offset' => 15,
            'paid' => false,
            'lines' => [
                ['product' => 'demo-menu-item-2', 'quantity' => 1, 'choices' => ['portion:demo-choice-1']],
                ['product' => 'demo-menu-item-4', 'quantity' => 1, 'choices' => []],
            ],
        ],
    ];

    public function run(): void
    {
        $seeded = [];
        foreach (self::FIXTURES as $fixture) {
            try {
                $orderId = $this->seedFixture($fixture);
            } catch (\Throwable $exception) {
                throw new RuntimeException("Unable to seed {$fixture['key']}: {$exception->getMessage()}", 0, $exception);
            }
            if ($orderId !== null) {
                $seeded[] = $orderId;
            }
        }

        $this->markNotificationsRead($seeded);
    }

    /**
     * Moving the seeded orders through the workflow notifies their customers.
     * Those updates are history, not news, so a demo customer starts with no
     * unread notifications. Only notifications about the orders seeded in this
     * run are touched; anything else stays as it is.
     *
     * Notifications are sent after their transaction commits. When the nightly
     * refresh wraps the whole seed in one transaction they only appear once it
     * commits, so this waits for that commit too (Laravel runs the outer
     * transaction's callbacks after those of the transactions inside it).
     *
     * @param  list<int>  $orderIds
     */
    private function markNotificationsRead(array $orderIds): void
    {
        if ($orderIds === []) {
            return;
        }

        DB::afterCommit(fn () => $this->markRead($orderIds));
    }

    /**
     * @param  list<int>  $orderIds
     */
    private function markRead(array $orderIds): void
    {
        $ids = DatabaseNotification::query()
            ->whereNull('read_at')
            ->where('notifiable_type', (new User)->getMorphClass())
            ->whereIn('notifiable_id', Order::whereIn('id', $orderIds)->select('customer_id'))
            ->get()
            ->filter(fn (DatabaseNotification $notification) => in_array($notification->data['order_id'] ?? null, $orderIds, true))
            ->modelKeys();

        if ($ids !== []) {
            DatabaseNotification::whereIn('id', $ids)->update(['read_at' => now()]);
        }
    }

    /**
     * @param  array<string, mixed>  $fixture
     */
    private function seedFixture(array $fixture): ?int
    {
        $customer = User::where('email', $fixture['customer'])->firstOrFail();

        if (IdempotencyKey::where('user_id', $customer->id)->where('key', $fixture['key'])->exists()) {
            return null;
        }

        return DB::transaction(function () use ($fixture, $customer): ?int {
            $existing = IdempotencyKey::where('user_id', $customer->id)
                ->where('key', $fixture['key'])
                ->lockForUpdate()
                ->first();
            if ($existing !== null) {
                return null;
            }

            $branch = $this->branch($fixture['restaurant'], $fixture['branch']);
            $manager = $this->staff($branch, StaffMembership::ROLE_MANAGER);
            $slot = $fixture['mode'] === 'scheduled'
                ? $this->reserveSlot($branch, $fixture['slot_offset'], $fixture['slot_capacity'] ?? null)
                : null;
            $order = $this->createOrder($fixture, $customer, $branch, $slot);
            $this->applyTarget($fixture, $order, $branch, $manager);

            IdempotencyKey::create([
                'user_id' => $customer->id,
                'branch_id' => $branch->id,
                'order_id' => $order->id,
                'key' => $fixture['key'],
                'request_hash' => hash('sha256', json_encode($fixture, JSON_THROW_ON_ERROR)),
                'expires_at' => now()->addDays(7),
            ]);

            return $order->id;
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $fixture
     */
    private function applyTarget(array $fixture, Order $order, Branch $branch, User $manager): void
    {
        $workflow = app(OrderWorkflow::class);
        $target = $fixture['target'];

        if ($target === 'pending') {
            return;
        }

        if ($target === 'cancelled_customer') {
            $workflow->cancelByCustomer($order->id, $order->customer_id, $order->customer);

            return;
        }

        if ($target === 'rejected') {
            $workflow->reject(
                $order->id,
                $branch->id,
                $manager,
                'Sorry, we can’t prepare this dish in time for your pickup.',
            );

            return;
        }

        $estimate = $this->estimate($fixture, $order);
        $order = $workflow->accept($order->id, $branch->id, $manager, $estimate);

        if ($target === 'accepted') {
            return;
        }

        if ($target === 'cancelled_manager') {
            $workflow->cancel(
                $order->id,
                $branch->id,
                $manager,
                true,
                'Sorry, we can’t have your order ready at the time you chose.',
            );

            return;
        }

        $kitchen = $this->staff($branch, StaffMembership::ROLE_KITCHEN);
        $order = $workflow->startPreparation($order->id, $branch->id, $kitchen);

        if (isset($fixture['change_deadline_offset'])) {
            // Extend the estimate that accept() just saved, so the persisted
            // deadline history shows a real, visible extension rather than a
            // previous and new value within the same second.
            $workflow->updateEstimatedReady(
                $order->id,
                $branch->id,
                $manager,
                $order->estimated_ready_at_utc->copy()->addMinutes($fixture['change_deadline_offset'])->utc(),
                'The kitchen is a little busier than expected.',
            );
            $order = $order->fresh();
        }

        $items = $order->items()->orderBy('id')->get();
        foreach ($fixture['item_states'] ?? [] as $index => $state) {
            if ($state === 'in_progress' && isset($items[$index])) {
                $workflow->updateItem($order->id, $branch->id, $items[$index]->id, $kitchen, OrderItem::PREPARATION_IN_PROGRESS);
            }
            if ($state === 'completed' && isset($items[$index])) {
                $workflow->updateItem($order->id, $branch->id, $items[$index]->id, $kitchen, OrderItem::PREPARATION_IN_PROGRESS);
                $workflow->updateItem($order->id, $branch->id, $items[$index]->id, $kitchen, OrderItem::PREPARATION_COMPLETED);
            }
        }

        if ($target === 'preparing') {
            return;
        }

        if ($target === 'preparing_overdue') {
            $this->makeOverdue($order->fresh());

            return;
        }

        foreach ($order->items()->orderBy('id')->get() as $item) {
            if ($item->preparation_status === OrderItem::PREPARATION_PENDING) {
                $workflow->updateItem($order->id, $branch->id, $item->id, $kitchen, OrderItem::PREPARATION_IN_PROGRESS);
            }
            if ($item->preparation_status !== OrderItem::PREPARATION_COMPLETED) {
                $workflow->updateItem($order->id, $branch->id, $item->id, $kitchen, OrderItem::PREPARATION_COMPLETED);
            }
        }

        $workflow->confirmPackaging($order->id, $branch->id, $kitchen);
        $order = $workflow->markReady($order->id, $branch->id, $kitchen);

        if (($fixture['paid'] ?? false) === true) {
            $pickup = $this->staff($branch, StaffMembership::ROLE_PICKUP);
            $order = $workflow->recordPayment($order->id, $branch->id, $pickup);
        }

        if ($target !== 'completed') {
            return;
        }

        $pickup = $this->staff($branch, StaffMembership::ROLE_PICKUP);
        $workflow->recordPayment($order->id, $branch->id, $pickup);
        $token = $order->pickupToken()->firstOrFail();
        $code = app(PickupTokenService::class)->reveal($token);
        $workflow->handover($order->id, $branch->id, $pickup, $code);
    }

    private function estimate(array $fixture, Order $order): Carbon
    {
        if ($fixture['mode'] === 'scheduled' && $order->pickupSlot !== null) {
            $slotStart = $order->pickupSlot->starts_at_utc->copy()->utc();

            // Completed historical fixtures use a past slot, but the workflow
            // still needs a future acceptance estimate for a live order.
            return $slotStart->gt(now()->utc()) ? $slotStart : now()->addMinutes(10)->utc();
        }

        return now()->addMinutes($fixture['ready_offset'] ?? 30)->utc();
    }

    /**
     * @param  array<string, mixed>  $fixture
     */
    private function createOrder(array $fixture, User $customer, Branch $branch, ?PickupSlot $slot): Order
    {
        $prices = app(MenuPrice::class);
        $priced = [];
        $total = 0;

        foreach ($fixture['lines'] as $line) {
            $product = Product::where('branch_id', $branch->id)
                ->where('slug', $line['product'])
                ->with(['station:id,name', 'optionGroups.choices'])
                ->firstOrFail();
            $choiceIds = $this->choiceIds($branch, $product, $line['choices']);
            $unit = $prices->calculate($product->id, $choiceIds);
            $priced[] = ['product' => $product, 'choice_ids' => $choiceIds, 'unit_cents' => $unit];
            $total += $unit * $line['quantity'];
        }

        $order = Order::create([
            'branch_id' => $branch->id,
            'customer_id' => $customer->id,
            'pickup_slot_id' => $slot?->id,
            'pickup_mode' => $fixture['mode'],
            'requested_pickup_at_utc' => $slot?->starts_at_utc,
            'status' => Order::STATUS_PENDING,
            'status_version' => 1,
            'total_cents' => $total,
        ]);

        foreach ($fixture['lines'] as $index => $line) {
            $data = $priced[$index];
            $product = $data['product'];
            $item = $order->items()->create([
                'product_id' => $product->id,
                'station_id' => $product->station_id,
                'station_name_snapshot' => $product->station?->name,
                'product_name_snapshot' => $product->name,
                'quantity' => $line['quantity'],
                'unit_price_cents' => $data['unit_cents'],
                'line_total_cents' => $data['unit_cents'] * $line['quantity'],
                'note' => null,
            ]);

            $selected = array_fill_keys($data['choice_ids'], true);
            foreach ($product->optionGroups as $group) {
                foreach ($group->choices as $choice) {
                    if (isset($selected[$choice->id])) {
                        $item->options()->create([
                            'option_choice_id' => $choice->id,
                            'group_name_snapshot' => $group->name,
                            'choice_name_snapshot' => $choice->name,
                            'price_delta_cents_snapshot' => $choice->price_delta_cents,
                        ]);
                    }
                }
            }
        }

        $order->statusHistory()->create([
            'version' => 1,
            'to_status' => Order::STATUS_PENDING,
            'changed_at_utc' => now()->utc(),
        ]);
        $order->payment()->create([
            'status' => 'unpaid',
            'amount_cents' => $total,
        ]);
        app(PickupTokenService::class)->issue($order);

        return $order->fresh();
    }

    /**
     * @param  array<int, string>  $references
     * @return array<int, int>
     */
    private function choiceIds(Branch $branch, Product $product, array $references): array
    {
        $ids = [];
        foreach ($references as $reference) {
            [$groupSlug, $choiceSlug] = explode(':', $reference, 2);
            $group = $product->optionGroups->firstWhere('slug', 'demo-menu-'.$groupSlug);
            if ($group === null) {
                throw new RuntimeException("Choice group {$groupSlug} is not assigned to product {$product->slug}.");
            }
            $choice = $group->choices->firstWhere('slug', $choiceSlug);
            if ($choice === null) {
                throw new RuntimeException("Choice {$choiceSlug} is missing from group {$groupSlug} at branch {$branch->id}.");
            }
            $ids[] = $choice->id;
        }

        return $ids;
    }

    private function reserveSlot(Branch $branch, int $offsetMinutes, ?int $capacity): PickupSlot
    {
        $localStart = $this->slotStart($branch, $offsetMinutes);
        // Outside opening hours, several offsets can land on the same first slot of
        // the next shift. Ordinary orders then take the next slot instead of
        // overfilling the deliberately full one.
        while ($capacity === null && ($existing = PickupSlot::where('branch_id', $branch->id)->where('starts_at_utc', $localStart->copy()->utc())->first())
            && $existing->reserved_count >= $existing->capacity) {
            $localStart = $this->slotStartFrom($branch, $localStart->copy()->addMinute());
        }
        $slot = PickupSlot::firstOrCreate(
            ['branch_id' => $branch->id, 'starts_at_utc' => $localStart->copy()->utc()],
            [
                'ends_at_utc' => $localStart->copy()->addMinutes($branch->slot_interval_minutes)->utc(),
                'capacity' => $capacity ?? $branch->max_pickup_orders_per_slot,
                'reserved_count' => 0,
            ],
        );

        if ($capacity !== null && $slot->capacity !== $capacity && $slot->reserved_count === 0) {
            $slot->capacity = $capacity;
            $slot->save();
        }

        if ($slot->reserved_count >= $slot->capacity) {
            throw new RuntimeException("Pickup slot {$slot->id} is unexpectedly full.");
        }

        $slot->increment('reserved_count');

        return $slot->fresh();
    }

    private function slotStart(Branch $branch, int $offsetMinutes): Carbon
    {
        return $this->slotStartFrom($branch, Carbon::now($branch->timezone)->addMinutes($offsetMinutes)->setSecond(0));
    }

    /**
     * The first slot the app itself would offer at or after $target: aligned to an
     * opening time and wholly inside one of that day's opening records, as
     * OrderController checks when an order is placed.
     */
    private function slotStartFrom(Branch $branch, Carbon $target): Carbon
    {
        $interval = max(1, $branch->slot_interval_minutes);
        $target = $target->copy()->setTimezone($branch->timezone)->setSecond(0);
        $hours = $branch->openingHours()->get();

        for ($day = 0; $day <= 8; $day++) {
            $date = $target->copy()->startOfDay()->addDays($day);
            $candidates = [];
            foreach ($hours->where('weekday', $date->dayOfWeekIso) as $hour) {
                $open = Carbon::parse($date->toDateString().' '.$hour->opens_at, $branch->timezone);
                $close = Carbon::parse($date->toDateString().' '.$hour->closes_at, $branch->timezone);
                if ($hour->closes_next_day) {
                    $close->addDay();
                }
                for ($start = $open->copy(); $start->copy()->addMinutes($interval)->lte($close); $start->addMinutes($interval)) {
                    if ($start->gte($target)) {
                        $candidates[] = $start->copy();
                        break;
                    }
                }
            }
            if ($candidates !== []) {
                usort($candidates, fn (Carbon $a, Carbon $b) => $a <=> $b);

                return $candidates[0];
            }
        }

        throw new RuntimeException("Branch {$branch->id} has no pickup slot in the next week.");
    }

    private function branch(string $restaurantSlug, string $branchSlug): Branch
    {
        return Branch::whereHas('restaurant', fn ($query) => $query->where('slug', $restaurantSlug))
            ->where('slug', $branchSlug)
            ->firstOrFail();
    }

    private function staff(Branch $branch, string $role): User
    {
        $membership = StaffMembership::where('branch_id', $branch->id)
            ->where('role', $role)
            ->where('is_active', true)
            ->with('user')
            ->first();

        if ($membership === null || $membership->user === null) {
            throw new RuntimeException("No {$role} member is available at branch {$branch->id}.");
        }

        return $membership->user;
    }

    /**
     * A preparing order can legitimately be overdue. The workflow cannot set a
     * deadline in the past because that action validates a future time for live
     * users. This fixture therefore runs every transition through the workflow
     * first, then moves the already-persisted timeline into the past so the
     * kitchen queue shows an honest overdue example.
     *
     * The synthetic timeline is internally coherent: accepted 35 minutes ago,
     * preparation started 30 minutes ago, the deadline was extended 5 minutes
     * 20 minutes ago, and that extended deadline elapsed 10 minutes ago.
     */
    private function makeOverdue(Order $order): void
    {
        $now = now()->utc();
        $created = $now->copy()->subMinutes(45);
        $accepted = $now->copy()->subMinutes(35);
        $started = $now->copy()->subMinutes(30);
        $previousDeadline = $now->copy()->subMinutes(15);
        $deadlineChangedAt = $now->copy()->subMinutes(20);
        $deadline = $now->copy()->subMinutes(10);

        $order->timestamps = false;
        $order->forceFill([
            'created_at' => $created,
            'updated_at' => $now,
            'estimated_ready_at_utc' => $deadline,
            'preparation_started_at_utc' => $started,
        ])->save();

        $order->statusHistory()->where('to_status', Order::STATUS_PENDING)->update(['changed_at_utc' => $created]);
        $order->statusHistory()->where('to_status', Order::STATUS_ACCEPTED)->update(['changed_at_utc' => $accepted]);
        $order->statusHistory()->where('to_status', Order::STATUS_PREPARING)->update(['changed_at_utc' => $started]);

        $order->items()
            ->where('preparation_status', OrderItem::PREPARATION_IN_PROGRESS)
            ->update(['preparation_started_at_utc' => $started]);

        foreach ($order->items()->with('preparationEvents')->get() as $item) {
            $item->preparationEvents()->update(['changed_at_utc' => $started]);
            if ($item->preparation_status === OrderItem::PREPARATION_IN_PROGRESS) {
                $item->preparation_started_at_utc = $started;
                $item->save();
            }
        }

        ReadyTimeHistory::create([
            'order_id' => $order->id,
            'changed_by' => $order->statusHistory()->where('to_status', Order::STATUS_PREPARING)->value('changed_by'),
            'previous_ready_at_utc' => $previousDeadline,
            'new_ready_at_utc' => $deadline,
            'reason' => 'The kitchen is running behind.',
            'changed_at_utc' => $deadlineChangedAt,
        ]);
    }
}
