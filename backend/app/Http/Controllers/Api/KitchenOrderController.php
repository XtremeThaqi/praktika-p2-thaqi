<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Order;
use App\Models\OrderItem;
use App\Support\KitchenAccess;
use App\Support\OrderPayload;
use App\Support\OrderWorkflow;
use App\Support\ReadyTimeChangeInput;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class KitchenOrderController extends Controller
{
    public function index(Request $request, Branch $branch, KitchenAccess $access, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $filters = $request->validate([
            'status' => ['sometimes', 'string', 'max:80'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        $stationId = $access->stationId($request->user(), $branch);
        $statuses = $this->statuses($filters['status'] ?? implode(',', Order::ACTIVE_STATUSES));

        $query = Order::where('branch_id', $branch->id)->whereIn('status', $statuses);
        if ($stationId !== null) {
            $query->whereHas('items', fn ($items) => $items->where('station_id', $stationId));
        }

        $page = (clone $query)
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
            ->orderBy('estimated_ready_at_utc')
            ->orderBy('id')
            ->paginate((int) ($filters['per_page'] ?? 20));

        $counts = array_fill_keys(Order::ACTIVE_STATUSES, 0);
        (clone $query)
            ->selectRaw('status, count(*) as aggregate')
            ->groupBy('status')
            ->get()
            ->each(function ($row) use (&$counts) {
                $counts[$row->status] = (int) $row->aggregate;
            });

        return response()->json([
            'data' => $page->getCollection()->map(fn (Order $order) => $payload->kitchen($order, $stationId))->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'total' => $page->total(),
                'counts' => $counts,
                'viewer_station_id' => $stationId,
                'server_time_utc' => now()->utc()->toIso8601String(),
            ],
        ]);
    }

    public function show(Request $request, Branch $branch, int $order, KitchenAccess $access, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);
        $stationId = $access->stationId($request->user(), $branch);
        $access->assertOrderVisible($model, $stationId);

        return response()->json(['data' => $payload->kitchen($model, $stationId)]);
    }

    public function start(Request $request, Branch $branch, int $order, KitchenAccess $access, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);
        $stationId = $access->stationId($request->user(), $branch);
        $access->assertOrderVisible($model, $stationId);

        $updated = $workflow->startPreparation($order, $branch->id, $request->user());

        return response()->json(['data' => $payload->kitchen($updated, $stationId)]);
    }

    public function updateItem(Request $request, Branch $branch, int $order, int $item, KitchenAccess $access, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);
        $stationId = $access->stationId($request->user(), $branch);
        $access->assertOrderVisible($model, $stationId);
        $orderItem = OrderItem::where('order_id', $model->id)->findOrFail($item);
        $access->assertItemVisible($orderItem, $stationId);

        $data = $request->validate([
            'status' => ['required', 'string', Rule::in([OrderItem::PREPARATION_IN_PROGRESS, OrderItem::PREPARATION_COMPLETED])],
        ]);
        $workflow->updateItem($order, $branch->id, $item, $request->user(), $data['status']);
        $updated = Order::where('branch_id', $branch->id)->findOrFail($order);

        return response()->json(['data' => $payload->kitchen($updated, $stationId)]);
    }

    public function packaging(Request $request, Branch $branch, int $order, KitchenAccess $access, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);
        $stationId = $access->stationId($request->user(), $branch);
        $access->assertOrderVisible($model, $stationId);

        $updated = $workflow->confirmPackaging($order, $branch->id, $request->user());

        return response()->json(['data' => $payload->kitchen($updated, $stationId)]);
    }

    /**
     * The kitchen moves the estimated ready time, with a reason. Same rules and
     * history as the manager's change (OrderWorkflow::updateEstimatedReady); only
     * kitchen staff of this branch, and a station cook only for an order with
     * items at their station.
     */
    public function estimatedReady(Request $request, Branch $branch, int $order, KitchenAccess $access, ReadyTimeChangeInput $input, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);
        $stationId = $access->stationId($request->user(), $branch);
        $access->assertOrderVisible($model, $stationId);
        [$readyAt, $reason] = $input->read($request);

        $updated = $workflow->updateEstimatedReady($order, $branch->id, $request->user(), $readyAt, $reason);

        return response()->json(['data' => $payload->kitchen($updated, $stationId)]);
    }

    public function ready(Request $request, Branch $branch, int $order, KitchenAccess $access, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('prepareOrders', $branch);
        $model = Order::where('branch_id', $branch->id)->findOrFail($order);
        $stationId = $access->stationId($request->user(), $branch);
        $access->assertOrderVisible($model, $stationId);

        $data = $request->validate(['confirm_packaging' => ['sometimes', 'boolean']]);
        $updated = $workflow->markReady($order, $branch->id, $request->user(), (bool) ($data['confirm_packaging'] ?? false));

        return response()->json(['data' => $payload->kitchen($updated, $stationId)]);
    }

    private function statuses(string $value): array
    {
        $statuses = array_values(array_filter(array_map('trim', explode(',', $value)), fn (string $status) => $status !== ''));
        if ($statuses === [] || array_diff($statuses, Order::ACTIVE_STATUSES) !== []) {
            throw ValidationException::withMessages(['status' => 'Kitchen orders can only be accepted, preparing or ready.']);
        }

        return array_values(array_unique($statuses));
    }
}
