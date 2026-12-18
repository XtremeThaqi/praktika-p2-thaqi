<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Order;
use App\Support\ManagementInput;
use App\Support\OrderPayload;
use App\Support\OrderWorkflow;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class ManagerOrderController extends Controller
{
    public function index(Request $request, Branch $branch, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $filters = $request->validate([
            'status' => ['sometimes', 'string', 'max:160'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'finished' => ['sometimes', 'string', 'in:today'],
        ]);

        $query = Order::where('branch_id', $branch->id);
        if (isset($filters['status'])) {
            $statuses = $this->statuses($filters['status']);
            $query->whereIn('status', $statuses);
        }
        if (isset($filters['finished'])) {
            $this->finishedToday($query, $branch);
        }

        $page = $query
            ->with([
                'customer:id,name',
                'items.options',
                'items.completedBy:id,name',
                'items.preparationEvents.changedBy:id,name',
                'statusHistory.changedBy:id,name',
                'readyTimeHistory.changedBy:id,name',
                'payment',
                'packagingConfirmedBy:id,name',
            ])
            ->tap(fn ($query) => $this->orderForWork($query))
            ->paginate((int) ($filters['per_page'] ?? 20));

        $counts = array_fill_keys(Order::ALL_STATUSES, 0);
        Order::where('branch_id', $branch->id)
            ->selectRaw('status, count(*) as aggregate')
            ->groupBy('status')
            ->get()
            ->each(function ($row) use (&$counts) {
                $counts[$row->status] = (int) $row->aggregate;
            });

        return response()->json([
            'data' => $page->getCollection()->map(fn (Order $order) => $payload->manager($order))->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'total' => $page->total(),
                'counts' => $counts,
                'server_time_utc' => now()->utc()->toIso8601String(),
            ],
        ]);
    }

    /**
     * Completed, rejected or cancelled since midnight in the branch's own time
     * zone, judged by the status change that closed the order.
     */
    private function finishedToday(Builder $query, Branch $branch): void
    {
        $finished = [Order::STATUS_COMPLETED, Order::STATUS_REJECTED, Order::STATUS_CANCELLED];
        $since = now($branch->timezone ?: 'UTC')->startOfDay()->utc();

        $query
            ->whereIn('status', $finished)
            ->whereHas('statusHistory', fn (Builder $history) => $history
                ->whereIn('to_status', $finished)
                ->where('changed_at_utc', '>=', $since));
    }

    /**
     * New orders waiting for a decision first, oldest first; then orders in
     * progress by their ready time (none set last); then finished ones, newest first.
     */
    private function orderForWork(Builder $query): void
    {
        $active = implode(',', array_fill(0, count(Order::ACTIVE_STATUSES), '?'));
        $pending = Order::STATUS_PENDING;

        $query
            ->orderByRaw("case when status = ? then 0 when status in ($active) then 1 else 2 end", [$pending, ...Order::ACTIVE_STATUSES])
            ->orderByRaw("case when status in ($active) and estimated_ready_at_utc is null then 1 else 0 end", Order::ACTIVE_STATUSES)
            ->orderByRaw("case when status in ($active) then estimated_ready_at_utc end asc", Order::ACTIVE_STATUSES)
            ->orderByRaw('case when status = ? then created_at end asc', [$pending])
            ->orderByDesc('created_at')
            ->orderByDesc('id');
    }

    public function show(Branch $branch, int $order, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);

        return response()->json(['data' => $payload->manager($model)]);
    }

    public function accept(Request $request, Branch $branch, int $order, ManagementInput $input, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $readyAt = $this->estimatedReadyAt($request, $input);

        $updated = $workflow->accept($order, $branch->id, $request->user(), $readyAt);

        return response()->json(['data' => $payload->manager($updated)]);
    }

    public function estimatedReady(Request $request, Branch $branch, int $order, ManagementInput $input, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $input->only($request, ['estimated_ready_at', 'reason']);
        if (is_string($request->input('reason'))) {
            $request->merge(['reason' => trim($request->input('reason'))]);
        }
        $data = $request->validate([
            'estimated_ready_at' => ['required', 'date'],
            'reason' => ['required', 'string', 'min:8', 'max:500'],
        ]);
        $readyAt = Carbon::parse($data['estimated_ready_at'])->utc();

        $updated = $workflow->updateEstimatedReady($order, $branch->id, $request->user(), $readyAt, $data['reason']);

        return response()->json(['data' => $payload->manager($updated)]);
    }

    public function reject(Request $request, Branch $branch, int $order, ManagementInput $input, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $reason = $this->reason($request, $input);
        $updated = $workflow->reject($order, $branch->id, $request->user(), $reason);

        return response()->json(['data' => $payload->manager($updated)]);
    }

    public function cancel(Request $request, Branch $branch, int $order, ManagementInput $input, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('manageOrders', $branch);
        $reason = $this->reason($request, $input);
        $updated = $workflow->cancel($order, $branch->id, $request->user(), true, $reason);

        return response()->json(['data' => $payload->manager($updated)]);
    }

    private function reason(Request $request, ManagementInput $input): string
    {
        if (is_string($request->input('reason'))) {
            $request->merge(['reason' => trim($request->input('reason'))]);
        }
        $input->only($request, ['reason']);
        $data = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:500']]);

        return $data['reason'];
    }

    private function estimatedReadyAt(Request $request, ManagementInput $input): Carbon
    {
        $input->only($request, ['estimated_ready_at']);
        $data = $request->validate(['estimated_ready_at' => ['required', 'date']]);
        $readyAt = Carbon::parse($data['estimated_ready_at'])->utc();
        if ($readyAt->lte(now()->utc())) {
            throw ValidationException::withMessages(['estimated_ready_at' => 'Choose an estimated pickup time in the future.']);
        }

        return $readyAt;
    }

    private function statuses(string $value): array
    {
        $statuses = array_values(array_filter(array_map('trim', explode(',', $value)), fn (string $status) => $status !== ''));
        if ($statuses === [] || array_diff($statuses, Order::ALL_STATUSES) !== []) {
            throw ValidationException::withMessages(['status' => 'Choose valid order statuses.']);
        }

        return array_values(array_unique($statuses));
    }
}
