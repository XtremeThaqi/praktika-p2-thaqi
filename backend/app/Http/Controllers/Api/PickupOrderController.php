<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Order;
use App\Support\OrderPayload;
use App\Support\OrderWorkflow;
use App\Support\PickupTokenService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class PickupOrderController extends Controller
{
    public function index(Branch $branch, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('handlePickup', $branch);

        $orders = Order::with([
            'branch:id,name,timezone',
            'customer:id,name',
            'items.options',
            'payment.recordedBy:id,name',
            'completedBy:id,name',
        ])
            ->where('branch_id', $branch->id)
            ->where('status', Order::STATUS_READY)
            ->orderBy('estimated_ready_at_utc')
            ->orderBy('id')
            ->limit(50)
            ->get();

        return response()->json([
            'data' => $orders->map(fn (Order $order) => $payload->pickup($order))->values(),
            'meta' => ['server_time_utc' => now()->utc()->toIso8601String()],
        ]);
    }

    public function verify(Request $request, Branch $branch, PickupTokenService $pickupTokens, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('handlePickup', $branch);

        $data = $request->validate([
            'code' => ['required', 'string', 'max:64'],
        ]);

        $token = $pickupTokens->findByCode($data['code']);
        if ($token === null) {
            return $this->invalidCode();
        }

        $order = $token->order()->first();
        if ($order === null || $order->branch_id !== $branch->id) {
            return $this->invalidCode();
        }
        if ($token->isUsed()) {
            return response()->json([
                'message' => 'This pickup code has already been used.',
                'code' => 'pickup_code_used',
            ], 409);
        }
        if ($order->status !== Order::STATUS_READY) {
            return response()->json([
                'message' => 'This order is not ready for pickup.',
                'code' => 'pickup_not_ready',
            ], 409);
        }

        return response()->json(['data' => $payload->pickup($order)]);
    }

    public function payment(Request $request, Branch $branch, int $order, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('handlePickup', $branch);

        $updated = $workflow->recordPayment($order, $branch->id, $request->user());

        return response()->json(['data' => $payload->pickup($updated)]);
    }

    public function handover(Request $request, Branch $branch, int $order, OrderWorkflow $workflow, OrderPayload $payload): JsonResponse
    {
        Gate::authorize('handlePickup', $branch);

        // Either the full code, or the last four characters of the code of the order staff picked from the ready list.
        $data = $request->validate([
            'code' => ['required_without:code_last4', 'prohibits:code_last4', 'string', 'max:64'],
            'code_last4' => ['required_without:code', 'string', 'max:16'],
            'record_payment' => ['sometimes', 'boolean'],
        ]);

        $lastFour = ! isset($data['code']);
        $updated = $workflow->handover($order, $branch->id, $request->user(), $lastFour ? $data['code_last4'] : $data['code'], (bool) ($data['record_payment'] ?? false), $lastFour);

        return response()->json(['data' => $payload->pickup($updated)]);
    }

    private function invalidCode(): JsonResponse
    {
        return response()->json([
            'message' => 'That pickup code is not valid for this branch.',
            'code' => 'pickup_code_invalid',
        ], 404);
    }
}
