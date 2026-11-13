<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BusinessCategory;
use App\Models\Restaurant;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use App\Support\ManagementPayload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RestaurantManagementController extends Controller
{
    public function categories(): JsonResponse
    {
        Gate::authorize('viewAny', Restaurant::class);

        return response()->json(['data' => BusinessCategory::where('is_active', true)
            ->orderBy('name')->get(['id', 'name', 'slug'])]);
    }

    public function index(Request $request, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('viewAny', Restaurant::class);
        $filters = $request->validate([
            'search' => ['sometimes', 'string', 'max:100'],
            'status' => ['sometimes', Rule::in(['pending', 'approved', 'rejected', 'suspended'])],
            'business_category_id' => ['sometimes', 'integer', 'exists:business_categories,id'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = Restaurant::query()->with('businessCategory:id,name,slug')->withCount('branches');
        if (! empty($filters['search'])) {
            $term = addcslashes($filters['search'], '%_');
            $query->where(fn ($q) => $q->where('name', 'like', "%{$term}%")
                ->orWhere('slug', 'like', "%{$term}%"));
        }
        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if (isset($filters['business_category_id'])) {
            $query->where('business_category_id', $filters['business_category_id']);
        }
        $page = $query->orderByDesc('id')->paginate($filters['per_page'] ?? 20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (Restaurant $restaurant) => $payload->restaurant($restaurant))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function show(Restaurant $restaurant, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('view', $restaurant);
        $data = $payload->restaurant($restaurant);
        $data['branches'] = $restaurant->branches()->orderBy('id')->get(['id', 'name', 'slug', 'city', 'status']);

        return response()->json(['data' => $data]);
    }

    public function store(Request $request, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('create', Restaurant::class);
        $data = $input->restaurant($request);
        $restaurant = DB::transaction(function () use ($request, $data, $audit) {
            $restaurant = Restaurant::create($data);
            $audit->record($request->user(), 'restaurant', $restaurant->id, 'restaurant_created', null, null, $restaurant->only(['name', 'slug', 'business_category_id', 'status']));

            return $restaurant;
        });

        return response()->json(['data' => $payload->restaurant($restaurant)], 201);
    }

    public function update(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('update', $restaurant);
        $data = $input->restaurant($request, $restaurant);
        if ($data === []) {
            throw ValidationException::withMessages(['request' => 'Provide at least one profile field.']);
        }
        $updated = DB::transaction(function () use ($request, $restaurant, $data, $audit) {
            $locked = Restaurant::whereKey($restaurant->id)->lockForUpdate()->firstOrFail();
            $before = $locked->only(array_keys($data));
            $locked->fill($data);
            if ($locked->isDirty()) {
                $locked->save();
                $audit->record($request->user(), 'restaurant', $locked->id, 'restaurant_updated', null, $before, $locked->only(array_keys($data)));
            }

            return $locked;
        });

        return response()->json(['data' => $payload->restaurant($updated)]);
    }

    public function approve(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        return $this->transition($request, $restaurant, $input, $audit, $payload, 'approve');
    }

    public function reject(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        return $this->transition($request, $restaurant, $input, $audit, $payload, 'reject');
    }

    public function suspend(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        return $this->transition($request, $restaurant, $input, $audit, $payload, 'suspend');
    }

    public function reactivate(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        return $this->transition($request, $restaurant, $input, $audit, $payload, 'reactivate');
    }

    private function transition(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload, string $action): JsonResponse
    {
        Gate::authorize('transition', $restaurant);
        $needsReason = in_array($action, ['reject', 'suspend'], true);
        $input->only($request, $needsReason ? ['reason'] : []);
        $data = $request->validate($needsReason ? ['reason' => ['required', 'string', 'min:8', 'max:500']] : []);

        $updated = DB::transaction(function () use ($request, $restaurant, $action, $data, $audit) {
            $locked = Restaurant::whereKey($restaurant->id)->lockForUpdate()->firstOrFail();
            $allowed = match ($action) {
                'approve', 'reject' => $locked->status === Restaurant::STATUS_PENDING,
                'suspend' => $locked->status === Restaurant::STATUS_APPROVED,
                'reactivate' => $locked->status === Restaurant::STATUS_SUSPENDED && $locked->approved_by !== null && $locked->approved_at !== null,
            };
            abort_unless($allowed, 409, 'This restaurant transition is not allowed from its current status.');

            $before = $this->statusSnapshot($locked);
            if ($action === 'approve') {
                $locked->status = Restaurant::STATUS_APPROVED;
                $locked->approved_by = $request->user()->id;
                $locked->approved_at = now()->utc();
            } else {
                $locked->status = match ($action) {
                    'reject' => Restaurant::STATUS_REJECTED,
                    'suspend' => Restaurant::STATUS_SUSPENDED,
                    'reactivate' => Restaurant::STATUS_APPROVED,
                };
            }
            $locked->save();
            $after = $this->statusSnapshot($locked);
            if (isset($data['reason'])) {
                $after['reason'] = $data['reason'];
            }
            $event = match ($action) {
                'approve' => 'restaurant_approved',
                'reject' => 'restaurant_rejected',
                'suspend' => 'restaurant_suspended',
                'reactivate' => 'restaurant_reactivated',
            };
            $audit->record($request->user(), 'restaurant', $locked->id, $event, null, $before, $after);

            return $locked;
        });

        return response()->json(['data' => $payload->restaurant($updated)]);
    }

    private function statusSnapshot(Restaurant $restaurant): array
    {
        return [
            'status' => $restaurant->status,
            'approved_by' => $restaurant->approved_by,
            'approved_at' => $restaurant->approved_at?->toIso8601String(),
        ];
    }
}
