<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\Order;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class BranchReport
{
    private const DEFAULT_RANGE_DAYS = 7;

    private const EXCLUDED_SALES_STATUSES = [
        Order::STATUS_CANCELLED,
        Order::STATUS_REJECTED,
    ];

    /**
     * Build a branch-scoped report. Calendar dates are interpreted in the branch timezone;
     * all database boundaries are converted to UTC with an exclusive next-day end boundary.
     *
     * @return array<string, mixed>
     */
    public function forBranch(Branch $branch, ?string $from = null, ?string $to = null): array
    {
        [$fromDate, $toDate] = $this->resolveDates($branch, $from, $to);
        $fromUtc = $fromDate->utc();
        $toExclusiveUtc = $toDate->addDay()->utc();

        $totals = $this->orderTotals($branch, $fromUtc, $toExclusiveUtc);
        $revenue = $this->collectedRevenue($branch, $fromUtc, $toExclusiveUtc);
        $ready = $this->readyTransitions();
        $preparation = $this->preparationAverage($branch, $fromUtc, $toExclusiveUtc, $ready);
        $lateReady = $this->lateReadyOrders($branch, $fromUtc, $toExclusiveUtc, $ready);

        return [
            'branch' => [
                'id' => $branch->id,
                'name' => $branch->name,
                'timezone' => $branch->timezone,
            ],
            'range' => [
                'from' => $fromDate->format('Y-m-d'),
                'to' => $toDate->format('Y-m-d'),
                'timezone' => $branch->timezone,
                'from_utc' => $fromUtc->toIso8601String(),
                'to_exclusive_utc' => $toExclusiveUtc->toIso8601String(),
            ],
            'summary' => [
                'orders' => (int) $totals->orders,
                'collected_revenue_cents' => $revenue,
                'average_preparation_seconds' => $preparation === null ? null : (int) round($preparation),
                'late_ready_orders' => $lateReady,
                'cancelled_orders' => (int) $totals->cancelled_orders,
                'rejected_orders' => (int) $totals->rejected_orders,
            ],
            'top_products' => $this->topProducts($branch, $fromUtc, $toExclusiveUtc),
        ];
    }

    /**
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    private function resolveDates(Branch $branch, ?string $from, ?string $to): array
    {
        $timezone = $branch->timezone ?: 'UTC';
        $today = CarbonImmutable::now($timezone)->startOfDay();
        $toDate = $to === null ? $today : $this->parseDate($to, $timezone, 'to');
        $fromDate = $from === null ? $toDate->subDays(self::DEFAULT_RANGE_DAYS - 1) : $this->parseDate($from, $timezone, 'from');

        if ($fromDate->greaterThan($toDate)) {
            throw ValidationException::withMessages([
                'to' => 'The end date must be on or after the start date.',
            ]);
        }

        return [$fromDate, $toDate];
    }

    private function parseDate(string $value, string $timezone, string $field): CarbonImmutable
    {
        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            throw ValidationException::withMessages([$field => 'Use the YYYY-MM-DD date format.']);
        }

        [$year, $month, $day] = array_map('intval', explode('-', $value));
        if (! checkdate($month, $day, $year)) {
            throw ValidationException::withMessages([$field => 'Choose a valid calendar date.']);
        }

        return CarbonImmutable::createFromFormat('!Y-m-d', $value, $timezone)->startOfDay();
    }

    private function orderTotals(Branch $branch, CarbonImmutable $fromUtc, CarbonImmutable $toExclusiveUtc): object
    {
        return DB::table('orders')
            ->where('branch_id', $branch->id)
            ->where('created_at', '>=', $fromUtc->format('Y-m-d H:i:s'))
            ->where('created_at', '<', $toExclusiveUtc->format('Y-m-d H:i:s'))
            ->selectRaw('COUNT(*) AS orders')
            ->selectRaw('SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS cancelled_orders', [Order::STATUS_CANCELLED])
            ->selectRaw('SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS rejected_orders', [Order::STATUS_REJECTED])
            ->firstOrFail();
    }

    /**
     * Revenue is based on the moment payment was received, not the order total.
     */
    private function collectedRevenue(Branch $branch, CarbonImmutable $fromUtc, CarbonImmutable $toExclusiveUtc): int
    {
        return (int) DB::table('payments')
            ->join('orders', 'orders.id', '=', 'payments.order_id')
            ->where('orders.branch_id', $branch->id)
            ->where('payments.status', Payment::STATUS_PAID)
            ->whereNotNull('payments.paid_at_utc')
            ->where('payments.paid_at_utc', '>=', $fromUtc->format('Y-m-d H:i:s'))
            ->where('payments.paid_at_utc', '<', $toExclusiveUtc->format('Y-m-d H:i:s'))
            ->whereNotIn('orders.status', self::EXCLUDED_SALES_STATUSES)
            ->sum('payments.amount_cents');
    }

    /**
     * One row per order: the first recorded transition to ready.
     */
    private function readyTransitions(): Builder
    {
        return DB::table('order_status_history')
            ->select('order_id')
            ->selectRaw('MIN(changed_at_utc) AS ready_at_utc')
            ->where('to_status', Order::STATUS_READY)
            ->groupBy('order_id');
    }

    private function preparationAverage(Branch $branch, CarbonImmutable $fromUtc, CarbonImmutable $toExclusiveUtc, Builder $ready): ?float
    {
        $average = DB::table('orders')
            ->joinSub($ready, 'ready_transitions', fn ($join) => $join->on('ready_transitions.order_id', '=', 'orders.id'))
            ->where('orders.branch_id', $branch->id)
            ->where('orders.created_at', '>=', $fromUtc->format('Y-m-d H:i:s'))
            ->where('orders.created_at', '<', $toExclusiveUtc->format('Y-m-d H:i:s'))
            ->whereNotIn('orders.status', self::EXCLUDED_SALES_STATUSES)
            ->whereNotNull('orders.preparation_started_at_utc')
            ->whereColumn('ready_transitions.ready_at_utc', '>=', 'orders.preparation_started_at_utc')
            ->selectRaw($this->averageSecondsExpression().' AS average_seconds')
            ->value('average_seconds');

        return $average === null ? null : (float) $average;
    }

    private function lateReadyOrders(Branch $branch, CarbonImmutable $fromUtc, CarbonImmutable $toExclusiveUtc, Builder $ready): int
    {
        return (int) DB::table('orders')
            ->joinSub($ready, 'ready_transitions', fn ($join) => $join->on('ready_transitions.order_id', '=', 'orders.id'))
            ->where('orders.branch_id', $branch->id)
            ->where('orders.created_at', '>=', $fromUtc->format('Y-m-d H:i:s'))
            ->where('orders.created_at', '<', $toExclusiveUtc->format('Y-m-d H:i:s'))
            ->whereNotIn('orders.status', self::EXCLUDED_SALES_STATUSES)
            ->whereNotNull('orders.estimated_ready_at_utc')
            ->whereColumn('ready_transitions.ready_at_utc', '>', 'orders.estimated_ready_at_utc')
            ->count();
    }

    /**
     * @return list<array{product_name: string, quantity: int}>
     */
    private function topProducts(Branch $branch, CarbonImmutable $fromUtc, CarbonImmutable $toExclusiveUtc): array
    {
        return DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.branch_id', $branch->id)
            ->where('orders.created_at', '>=', $fromUtc->format('Y-m-d H:i:s'))
            ->where('orders.created_at', '<', $toExclusiveUtc->format('Y-m-d H:i:s'))
            ->whereNotIn('orders.status', self::EXCLUDED_SALES_STATUSES)
            ->select('order_items.product_name_snapshot')
            ->selectRaw('SUM(order_items.quantity) AS quantity')
            ->groupBy('order_items.product_name_snapshot')
            ->orderByDesc('quantity')
            ->orderBy('order_items.product_name_snapshot')
            ->limit(5)
            ->get()
            ->map(fn (object $row) => [
                'product_name' => (string) $row->product_name_snapshot,
                'quantity' => (int) $row->quantity,
            ])
            ->values()
            ->all();
    }

    private function averageSecondsExpression(): string
    {
        return match (DB::getDriverName()) {
            'sqlite' => 'AVG((julianday(ready_transitions.ready_at_utc) - julianday(orders.preparation_started_at_utc)) * 86400.0)',
            'mysql', 'mariadb' => 'AVG(TIMESTAMPDIFF(SECOND, orders.preparation_started_at_utc, ready_transitions.ready_at_utc))',
            default => throw new RuntimeException('Branch reports do not support this database driver.'),
        };
    }
}
