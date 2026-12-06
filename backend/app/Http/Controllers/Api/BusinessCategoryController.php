<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BusinessCategory;
use App\Models\Restaurant;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Platform administrators maintain the business categories (restaurant types).
 * Categories are never deleted, because restaurants keep pointing at them; an
 * inactive category is hidden from discovery filters and cannot be chosen for a
 * restaurant, while restaurants already in it are left as they are.
 */
class BusinessCategoryController extends Controller
{
    private const FIELDS = ['name', 'slug', 'description', 'is_active'];

    public function index(): JsonResponse
    {
        Gate::authorize('viewAny', Restaurant::class);

        return response()->json(['data' => BusinessCategory::query()
            ->withCount('restaurants')
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->map(fn (BusinessCategory $category) => $this->payload($category))]);
    }

    public function store(Request $request, ManagementInput $input, ManagementAudit $audit): JsonResponse
    {
        Gate::authorize('create', Restaurant::class);
        $input->only($request, self::FIELDS);
        $data = $this->validated($request, true);

        $category = DB::transaction(function () use ($request, $data, $audit) {
            $category = BusinessCategory::create($data + ['is_active' => true]);
            $audit->record($request->user(), 'business_category', $category->id, 'business_category_created', null, null, $this->state($category));

            return $category;
        });

        return response()->json(['data' => $this->payload($category->loadCount('restaurants'))], 201);
    }

    public function update(Request $request, BusinessCategory $category, ManagementInput $input, ManagementAudit $audit): JsonResponse
    {
        Gate::authorize('create', Restaurant::class);
        $input->only($request, self::FIELDS);
        $data = $this->validated($request, false, $category);

        $updated = DB::transaction(function () use ($request, $category, $data, $audit) {
            $locked = BusinessCategory::whereKey($category->id)->lockForUpdate()->firstOrFail();
            $before = $this->state($locked);
            $locked->fill($data)->save();
            $after = $this->state($locked);
            if ($before !== $after) {
                $action = match (true) {
                    $before['is_active'] && ! $after['is_active'] => 'business_category_deactivated',
                    ! $before['is_active'] && $after['is_active'] => 'business_category_reactivated',
                    default => 'business_category_updated',
                };
                $audit->record($request->user(), 'business_category', $locked->id, $action, null, $before, $after);
            }

            return $locked;
        });

        return response()->json(['data' => $this->payload($updated->loadCount('restaurants'))]);
    }

    private function validated(Request $request, bool $creating, ?BusinessCategory $category = null): array
    {
        $required = $creating ? 'required' : 'sometimes';
        $data = $request->validate([
            'name' => [$required, 'string', 'min:2', 'max:160', Rule::unique('business_categories', 'name')->ignore($category?->id)],
            'slug' => [$required, 'string', 'max:120', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::unique('business_categories', 'slug')->ignore($category?->id)],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'is_active' => [$creating ? 'prohibited' : 'sometimes', 'boolean'],
        ]);
        if (array_key_exists('name', $data)) {
            $data['name'] = trim($data['name']);
        }
        if (array_key_exists('description', $data)) {
            $data['description'] = filled($data['description']) ? trim($data['description']) : null;
        }

        return $data;
    }

    private function state(BusinessCategory $category): array
    {
        return [
            'name' => $category->name,
            'slug' => $category->slug,
            'description' => $category->description,
            'is_active' => (bool) $category->is_active,
        ];
    }

    private function payload(BusinessCategory $category): array
    {
        return ['id' => $category->id, ...$this->state($category), 'restaurants_count' => (int) $category->restaurants_count];
    }
}
