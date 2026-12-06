<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Restaurant;
use App\Support\ManagementInput;
use App\Support\MenuPrice;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class CartQuoteController extends Controller
{
    public function __invoke(Request $request, Branch $branch, ManagementInput $input, MenuPrice $price): JsonResponse
    {
        abort_if(strlen($request->getContent()) > 16_384, 413, 'Cart quote is too large.');
        $input->only($request, ['lines']);
        $wholeNumber = fn ($attribute, $value, $fail) => is_int($value) ? null : $fail('The '.$attribute.' field must be a whole JSON number.');
        $data = $request->validate([
            'lines' => ['required', 'array', 'min:1', 'max:20'],
            'lines.*' => ['required', 'array:id,product_id,choice_ids,quantity,note'],
            'lines.*.id' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{1,64}$/D', 'distinct'],
            'lines.*.product_id' => ['required', 'integer', 'min:1', $wholeNumber],
            // Unique within one line only: two dishes may share an option group, so the same choice can appear on different lines.
            'lines.*.choice_ids' => ['present', 'array', 'max:60', fn ($attribute, $value, $fail) => is_array($value) && count($value) !== count(array_unique($value, SORT_REGULAR)) ? $fail('Choose each option only once.') : null],
            'lines.*.choice_ids.*' => ['required', 'integer', 'min:1', $wholeNumber],
            'lines.*.quantity' => ['required', 'integer', 'between:1,20', $wholeNumber],
            'lines.*.note' => ['sometimes', 'nullable', 'string', 'max:500'],
        ]);

        $branch->load('restaurant');
        abort_unless(
            $branch->status === Branch::STATUS_ACTIVE
                && $branch->restaurant?->status === Restaurant::STATUS_APPROVED,
            404
        );
        if (! $branch->pickup_enabled) {
            return response()->json(['message' => 'Pickup ordering is currently unavailable for this branch.'], 409);
        }

        $priced = $price->calculateBatch($branch->id, $data['lines']);
        $subtotal = 0;
        $valid = true;
        $result = [];

        foreach ($data['lines'] as $index => $line) {
            $item = $priced[$index];
            $product = $item['product'];
            $unit = $item['unit_cents'];
            $lineTotal = $unit === null ? null : $unit * $line['quantity'];
            $error = $item['error'];
            if ($lineTotal !== null && ($lineTotal > 2_147_483_647 || $subtotal + $lineTotal > 2_147_483_647)) {
                $lineTotal = null;
                $unit = null;
                $error = 'This cart total is too large.';
            }
            if ($lineTotal === null) {
                $valid = false;
            } else {
                $subtotal += $lineTotal;
            }

            $publicProduct = $lineTotal !== null ? $product : null;
            $selected = array_fill_keys($line['choice_ids'], true);
            $choices = $publicProduct ? $publicProduct->optionGroups
                ->flatMap(fn ($group) => $group->choices)
                ->filter(fn ($choice) => isset($selected[$choice->id]))
                ->map(fn ($choice) => ['id' => $choice->id, 'name' => $choice->name, 'price_delta_cents' => $choice->price_delta_cents])
                ->values()->all() : [];

            $result[] = [
                'id' => $line['id'],
                'product_id' => $line['product_id'],
                'quantity' => $line['quantity'],
                'valid' => $lineTotal !== null,
                'reason' => $error,
                'name' => $publicProduct?->name,
                'image_url' => $publicProduct?->image_path ? Storage::disk('public')->url($publicProduct->image_path) : null,
                'choices' => $choices,
                'unit_price_cents' => $unit,
                'line_total_cents' => $lineTotal,
            ];
        }

        if (! $valid) {
            $subtotal = null;
        }

        return response()->json(['data' => [
            'branch' => ['id' => $branch->id, 'name' => $branch->name, 'restaurant_name' => $branch->restaurant->name],
            'lines' => $result,
            'valid' => $valid,
            'subtotal_cents' => $subtotal,
        ]]);
    }
}
