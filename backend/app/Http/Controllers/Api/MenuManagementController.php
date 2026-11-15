<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use App\Models\Station;
use App\Support\BranchManagementAccess;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class MenuManagementController extends Controller
{
    private const TYPES = ['categories' => MenuCategory::class, 'products' => Product::class, 'stations' => Station::class, 'option-groups' => OptionGroup::class];

    private function type(string $type): string
    {
        return self::TYPES[$type] ?? abort(404);
    }

    private function resource(Branch $branch, string $type, int $id): Model
    {
        $class = $this->type($type);

        return $class::where('branch_id', $branch->id)->findOrFail($id);
    }

    private function authorizeBranch(Branch $branch): void
    {
        Gate::authorize('manage', $branch);
    }

    private function rules(Branch $branch, string $type, ?Model $model = null): array
    {
        $required = $model ? 'sometimes' : 'required';
        $table = (new (self::TYPES[$type]))->getTable();
        $common = [
            'name' => [$required, 'string', 'min:2', 'max:160'],
            'slug' => [$required, 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', Rule::unique($table, 'slug')->where('branch_id', $branch->id)->ignore($model?->id)],
            'sort_order' => ['sometimes', 'integer', 'between:0,65535'],
        ];
        if ($type === 'stations') {
            return $common + ['is_active' => ['sometimes', 'boolean']];
        }
        if ($type === 'categories' || $type === 'option-groups') {
            return $common + ['description' => ['sometimes', 'nullable', 'string', 'max:4000'], 'is_active' => ['sometimes', 'boolean']];
        }

        return $common + [
            'menu_category_id' => [$required, 'integer', Rule::exists('menu_categories', 'id')->where('branch_id', $branch->id)],
            'station_id' => ['sometimes', 'nullable', 'integer', Rule::exists('stations', 'id')->where('branch_id', $branch->id)],
            'description' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'ingredients' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'allergens' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'price_cents' => [$required, 'integer', 'between:0,1000000'],
            'prep_minutes' => ['sometimes', 'integer', 'between:0,240'],
            'is_available' => ['sometimes', 'boolean'],
        ];
    }

    private function validatePayload(Request $request, array $rules, ManagementInput $input): array
    {
        $input->only($request, array_keys($rules));
        $data = $request->validate($rules);
        if ($data === []) {
            throw ValidationException::withMessages(['request' => 'Provide at least one field.']);
        }

        return $data;
    }

    private function checkProduct(Branch $branch, array $data, ?Product $product = null): void
    {
        if (array_key_exists('station_id', $data) && $data['station_id'] !== null && $data['station_id'] !== $product?->station_id && ! Station::where('branch_id', $branch->id)->where('is_active', true)->whereKey($data['station_id'])->exists()) {
            throw ValidationException::withMessages(['station_id' => 'Choose an active station in this branch.']);
        }
    }

    private function assertPublishable(Product $product): void
    {
        if (! $product->menuCategory->is_active) {
            throw ValidationException::withMessages(['menu_category_id' => 'Activate the category before making this product available.']);
        }
        foreach ($product->optionGroups as $group) {
            if ($group->pivot->min_selections > 0 && (! $group->is_active || $group->choices()->where('is_available', true)->count() < $group->pivot->min_selections)) {
                throw ValidationException::withMessages(['groups' => 'A required group is inactive or has too few available choices.']);
            }
        }
    }

    private function payload(Model $model): array
    {
        $data = $model->toArray();
        if ($model instanceof Product) {
            $model->loadMissing(['menuCategory:id,branch_id,name,is_active', 'station:id,branch_id,name,is_active', 'optionGroups.choices']);
            $data['category'] = $model->menuCategory?->only(['id', 'name', 'is_active']);
            $data['station'] = $model->station?->only(['id', 'name', 'is_active']);
            $data['groups'] = $model->optionGroups->map(fn ($g) => ['id' => $g->id, 'name' => $g->name, 'min_selections' => $g->pivot->min_selections, 'max_selections' => $g->pivot->max_selections, 'sort_order' => $g->pivot->sort_order])->all();
            $data['image_url'] = $model->image_path ? Storage::disk('public')->url($model->image_path) : null;
        }
        if ($model instanceof MenuCategory) {
            $data['products_count'] = $model->products_count ?? $model->products()->count();
        }
        if ($model instanceof Station) {
            $data['products_count'] = $model->products_count ?? $model->products()->count();
        }
        if ($model instanceof OptionGroup) {
            $data['choices'] = $model->relationLoaded('choices') ? $model->choices->toArray() : $model->choices()->get()->toArray();
        }

        return $data;
    }

    public function index(Request $request, Branch $branch, string $type): JsonResponse
    {
        $this->authorizeBranch($branch);
        $class = $this->type($type);
        $filters = $request->validate(['search' => ['sometimes', 'string', 'max:160'], 'category_id' => ['sometimes', 'integer'], 'is_available' => ['sometimes', 'boolean'], 'is_active' => ['sometimes', 'boolean'], 'page' => ['sometimes', 'integer', 'min:1']]);
        $query = $class::where('branch_id', $branch->id);
        if ($type === 'products') {
            $query->with(['menuCategory:id,branch_id,name,is_active', 'station:id,branch_id,name,is_active', 'optionGroups.choices']);
        } elseif ($type === 'option-groups') {
            $query->with('choices');
        } else {
            $query->withCount('products');
        }
        if (! empty($filters['search'])) {
            $query->where('name', 'like', '%'.str_replace(['%', '_'], ['\\%', '\\_'], $filters['search']).'%');
        }
        if ($type === 'products') {
            if (isset($filters['category_id'])) {
                $query->where('menu_category_id', $filters['category_id']);
            }
            if (isset($filters['is_available'])) {
                $query->where('is_available', $filters['is_available']);
            }
        } elseif (isset($filters['is_active'])) {
            $query->where('is_active', $filters['is_active']);
        }
        $page = $query->orderBy('sort_order')->orderBy('id')->paginate(20);

        return response()->json(['data' => $page->getCollection()->map(fn ($model) => $this->payload($model)), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]]);
    }

    public function show(Branch $branch, string $type, int $id): JsonResponse
    {
        $this->authorizeBranch($branch);

        return response()->json(['data' => $this->payload($this->resource($branch, $type, $id))]);
    }

    public function store(Request $request, Branch $branch, string $type, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        $this->authorizeBranch($branch);
        $class = $this->type($type);
        $data = $this->validatePayload($request, $this->rules($branch, $type), $input);
        $model = DB::transaction(function () use ($request, $branch, $type, $class, $data, $access, $audit) {
            $access->assertStillAllowed($request->user(), $branch);
            if ($type === 'products') {
                $this->checkProduct($branch, $data);
            }
            $model = $class::create(['branch_id' => $branch->id] + $data);
            if ($model instanceof Product && $model->is_available) {
                $this->assertPublishable($model);
            }
            $audit->record($request->user(), $type, $model->id, 'menu_'.$type.'_created', $branch->id, null, $this->snapshot($model));

            return $model;
        });

        return response()->json(['data' => $this->payload($model)], 201);
    }

    public function update(Request $request, Branch $branch, string $type, int $id, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        $this->authorizeBranch($branch);
        $model = $this->resource($branch, $type, $id);
        $data = $this->validatePayload($request, $this->rules($branch, $type, $model), $input);
        $model = DB::transaction(function () use ($request, $branch, $type, $id, $data, $access, $audit) {
            $access->assertStillAllowed($request->user(), $branch);
            $class = $this->type($type);
            $model = $class::where('branch_id', $branch->id)->lockForUpdate()->findOrFail($id);
            $before = $this->snapshot($model);
            if ($model instanceof Product) {
                $this->checkProduct($branch, $data, $model);
            }
            $model->fill($data);
            if ($model->isDirty()) {
                $model->save();
                if ($model instanceof Product && $model->is_available) {
                    $this->assertPublishable($model);
                }
                if ($model instanceof OptionGroup && ! $model->is_active) {
                    $this->assertGroupAssignments($model);
                }
                $audit->record($request->user(), $type, $model->id, 'menu_'.$type.'_updated', $branch->id, $before, $this->snapshot($model));
            }

            return $model;
        });

        return response()->json(['data' => $this->payload($model)]);
    }

    private function snapshot(Model $model): array
    {
        return $model->except(['image_path', 'description', 'ingredients', 'allergens', 'created_at', 'updated_at']);
    }

    public function choiceStore(Request $request, Branch $branch, int $group, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        return $this->choiceWrite($request, $branch, $group, null, $input, $access, $audit);
    }

    public function choiceUpdate(Request $request, Branch $branch, int $group, int $choice, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        return $this->choiceWrite($request, $branch, $group, $choice, $input, $access, $audit);
    }

    private function choiceWrite(Request $request, Branch $branch, int $groupId, ?int $choiceId, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        $this->authorizeBranch($branch);
        $group = OptionGroup::where('branch_id', $branch->id)->findOrFail($groupId);
        $choice = $choiceId ? $group->choices()->findOrFail($choiceId) : null;
        $required = $choice ? 'sometimes' : 'required';
        $rules = ['name' => [$required, 'string', 'min:2', 'max:160'], 'slug' => [$required, 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', Rule::unique('option_choices', 'slug')->where('option_group_id', $groupId)->ignore($choice?->id)], 'price_delta_cents' => [$required, 'integer', 'between:-1000000,1000000'], 'sort_order' => ['sometimes', 'integer', 'between:0,65535'], 'is_available' => ['sometimes', 'boolean']];
        $data = $this->validatePayload($request, $rules, $input);
        $choice = DB::transaction(function () use ($request, $branch, $groupId, $choiceId, $data, $access, $audit) {
            $access->assertStillAllowed($request->user(), $branch);
            $group = OptionGroup::where('branch_id', $branch->id)->findOrFail($groupId);
            $choice = $choiceId ? $group->choices()->findOrFail($choiceId) : null;
            $before = $choice?->only(['name', 'slug', 'price_delta_cents', 'is_available', 'sort_order']);
            if ($choice) {
                $choice->fill($data);
                if (! $choice->isDirty()) {
                    return $choice;
                } $choice->save();
            } else {
                $choice = $group->choices()->create($data);
            }
            if (! $choice->is_available) {
                $this->assertGroupAssignments($group);
            }
            $audit->record($request->user(), 'option_choice', $choice->id, $before ? 'menu_choice_updated' : 'menu_choice_created', $branch->id, $before, $choice->only(['name', 'slug', 'price_delta_cents', 'is_available', 'sort_order']));

            return $choice;
        });

        return response()->json(['data' => $choice], $choiceId ? 200 : 201);
    }

    private function assertGroupAssignments(OptionGroup $group): void
    {
        foreach ($group->products()->where('is_available', true)->get() as $product) {
            $this->assertPublishable($product);
        }
    }

    public function assignments(Request $request, Branch $branch, int $product): JsonResponse
    {
        $this->authorizeBranch($branch);

        return response()->json(['data' => $this->payload(Product::where('branch_id', $branch->id)->findOrFail($product))['groups']]);
    }

    public function saveAssignments(Request $request, Branch $branch, int $product, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        $this->authorizeBranch($branch);
        $item = Product::where('branch_id', $branch->id)->findOrFail($product);
        $input->only($request, ['groups']);
        $data = $request->validate(['groups' => ['required', 'array', 'max:30'], 'groups.*' => ['required', 'array:id,min_selections,max_selections,sort_order'], 'groups.*.id' => ['required', 'integer', 'distinct', Rule::exists('option_groups', 'id')->where('branch_id', $branch->id)], 'groups.*.min_selections' => ['required', 'integer', 'between:0,20'], 'groups.*.max_selections' => ['required', 'integer', 'between:0,20'], 'groups.*.sort_order' => ['required', 'integer', 'between:0,65535']]);
        foreach ($data['groups'] as $row) {
            if ($row['max_selections'] < $row['min_selections']) {
                throw ValidationException::withMessages(['groups' => 'Maximum selections must be at least the minimum.']);
            }
        }
        $item = DB::transaction(function () use ($request, $branch, $product, $data, $access, $audit) {
            $access->assertStillAllowed($request->user(), $branch);
            $item = Product::where('branch_id', $branch->id)->lockForUpdate()->findOrFail($product);
            $before = $this->payload($item)['groups'];
            $current = array_map(fn ($row) => ['id' => $row['id'], 'min_selections' => $row['min_selections'], 'max_selections' => $row['max_selections'], 'sort_order' => $row['sort_order']], $before);
            $desired = $data['groups'];
            usort($desired, fn ($a, $b) => [$a['sort_order'], $a['id']] <=> [$b['sort_order'], $b['id']]);
            if ($current === $desired) {
                return $item;
            }
            foreach ($data['groups'] as $row) {
                $group = OptionGroup::where('branch_id', $branch->id)->findOrFail($row['id']);
                if ($item->is_available && $row['min_selections'] > 0 && (! $group->is_active || $group->choices()->where('is_available', true)->count() < $row['min_selections'])) {
                    throw ValidationException::withMessages(['groups' => 'A required group needs enough available choices.']);
                }
            }
            ProductOptionGroup::where('product_id', $item->id)->delete();
            foreach ($data['groups'] as $row) {
                ProductOptionGroup::create(['branch_id' => $branch->id, 'product_id' => $item->id, 'option_group_id' => $row['id'], 'min_selections' => $row['min_selections'], 'max_selections' => $row['max_selections'], 'sort_order' => $row['sort_order']]);
            }
            $item->unsetRelation('optionGroups');
            $after = $this->payload($item)['groups'];
            if ($before !== $after) {
                $audit->record($request->user(), 'product', $item->id, 'menu_assignments_updated', $branch->id, $before, $after);
            }

            return $item;
        });

        return response()->json(['data' => $this->payload($item)['groups']]);
    }

    public function image(Request $request, Branch $branch, int $product, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        $this->authorizeBranch($branch);
        $item = Product::where('branch_id', $branch->id)->findOrFail($product);
        $request->validate(['image' => ['required', 'file', 'image', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120', 'dimensions:max_width=6000,max_height=6000']]);
        $image = $request->file('image');
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($image->getRealPath());
        if (! in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true) || ! @getimagesize($image->getRealPath())) {
            throw ValidationException::withMessages(['image' => 'Choose a valid JPEG, PNG or WebP image.']);
        }
        $extension = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime];
        $path = "menus/{$branch->id}/{$item->id}/".bin2hex(random_bytes(16)).'.'.$extension;
        $disk = Storage::disk('public');
        if (! $disk->put($path, file_get_contents($image->getRealPath()))) {
            throw ValidationException::withMessages(['image' => 'The image could not be saved.']);
        }
        $old = null;
        try {
            DB::transaction(function () use ($request, $branch, $product, $path, $access, $audit, &$old) {
                $access->assertStillAllowed($request->user(), $branch);
                $item = Product::where('branch_id', $branch->id)->lockForUpdate()->findOrFail($product);
                $old = $item->image_path;
                $item->image_path = $path;
                $item->save();
                $audit->record($request->user(), 'product', $item->id, 'menu_image_changed', $branch->id, ['has_image' => (bool) $old], ['has_image' => true]);
            });
        } catch (\Throwable $e) {
            $disk->delete($path);
            throw $e;
        }
        if ($old && str_starts_with($old, "menus/{$branch->id}/{$product}/")) {
            $disk->delete($old);
        }

        return response()->json(['data' => $this->payload($item->fresh())]);
    }

    public function removeImage(Request $request, Branch $branch, int $product, BranchManagementAccess $access, ManagementAudit $audit): JsonResponse
    {
        $this->authorizeBranch($branch);
        $item = DB::transaction(function () use ($request, $branch, $product, $access, $audit, &$old) {
            $access->assertStillAllowed($request->user(), $branch);
            $item = Product::where('branch_id', $branch->id)->lockForUpdate()->findOrFail($product);
            $old = $item->image_path;
            if ($old) {
                $item->image_path = null;
                $item->save();
                $audit->record($request->user(), 'product', $item->id, 'menu_image_changed', $branch->id, ['has_image' => true], ['has_image' => false]);
            }

            return $item;
        });
        if ($old && str_starts_with($old, "menus/{$branch->id}/{$product}/")) {
            Storage::disk('public')->delete($old);
        }

        return response()->json(['data' => $this->payload($item)]);
    }
}
