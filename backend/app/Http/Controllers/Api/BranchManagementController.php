<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Restaurant;
use App\Support\BranchManagementAccess;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use App\Support\ManagementPayload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class BranchManagementController extends Controller
{
    public function index(Request $request, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('adminViewAny', Branch::class);
        $filters = $request->validate([
            'restaurant_id' => ['sometimes', 'integer', 'exists:restaurants,id'],
            'status' => ['sometimes', Rule::in(['active', 'suspended'])],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = Branch::query()->with('restaurant:id,name,slug,status');
        if (isset($filters['restaurant_id'])) {
            $query->where('restaurant_id', $filters['restaurant_id']);
        }
        if (isset($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        $page = $query->orderByDesc('id')->paginate(20);

        return response()->json([
            'data' => $page->getCollection()->map(fn (Branch $branch) => $payload->branch($branch))->values(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    public function store(Request $request, Restaurant $restaurant, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('create', Branch::class);
        $data = $input->branch($request, $restaurant->id);
        $branch = DB::transaction(function () use ($request, $restaurant, $data, $audit) {
            $branch = $restaurant->branches()->create($data);
            $audit->record($request->user(), 'branch', $branch->id, 'branch_created', $branch->id, null, $branch->only(['restaurant_id', 'name', 'slug', 'city', 'status']));

            return $branch;
        });

        return response()->json(['data' => $payload->branch($branch)], 201);
    }

    public function show(Branch $branch, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('manage', $branch);

        return response()->json(['data' => $payload->branch($branch)]);
    }

    public function update(Request $request, Branch $branch, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('manage', $branch);
        $data = $input->branch($request, $branch->restaurant_id, $branch);
        if ($data === []) {
            throw ValidationException::withMessages(['request' => 'Provide at least one branch profile field.']);
        }
        $updated = DB::transaction(function () use ($request, $branch, $data, $access, $audit) {
            $locked = Branch::whereKey($branch->id)->lockForUpdate()->firstOrFail();
            $access->assertStillAllowed($request->user(), $locked);
            $before = $locked->only(array_keys($data));
            $locked->fill($data);
            if ($locked->isDirty()) {
                $locked->save();
                $audit->record($request->user(), 'branch', $locked->id, 'branch_updated', $locked->id, $before, $locked->only(array_keys($data)));
            }

            return $locked;
        });

        return response()->json(['data' => $payload->branch($updated)]);
    }

    public function suspend(Request $request, Branch $branch, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        return $this->transition($request, $branch, $input, $audit, $payload, 'suspend');
    }

    public function reactivate(Request $request, Branch $branch, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        return $this->transition($request, $branch, $input, $audit, $payload, 'reactivate');
    }

    private function transition(Request $request, Branch $branch, ManagementInput $input, ManagementAudit $audit, ManagementPayload $payload, string $action): JsonResponse
    {
        Gate::authorize('updateStatus', $branch);
        $input->only($request, $action === 'suspend' ? ['reason'] : []);
        $data = $request->validate($action === 'suspend' ? ['reason' => ['required', 'string', 'min:8', 'max:500']] : []);
        $updated = DB::transaction(function () use ($request, $branch, $data, $audit, $action) {
            $locked = Branch::whereKey($branch->id)->lockForUpdate()->firstOrFail();
            $expected = $action === 'suspend' ? Branch::STATUS_ACTIVE : Branch::STATUS_SUSPENDED;
            abort_unless($locked->status === $expected, 409, 'This branch transition is not allowed from its current status.');
            $before = ['status' => $locked->status];
            $locked->status = $action === 'suspend' ? Branch::STATUS_SUSPENDED : Branch::STATUS_ACTIVE;
            $locked->save();
            $after = ['status' => $locked->status];
            if (isset($data['reason'])) {
                $after['reason'] = $data['reason'];
            }
            $audit->record($request->user(), 'branch', $locked->id, $action === 'suspend' ? 'branch_suspended' : 'branch_reactivated', $locked->id, $before, $after);

            return $locked;
        });

        return response()->json(['data' => $payload->branch($updated)]);
    }
}
