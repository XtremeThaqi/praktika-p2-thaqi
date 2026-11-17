<?php

namespace App\Support;

use App\Models\Product;
use Illuminate\Validation\ValidationException;

class MenuPrice
{
    /** Validate one hypothetical unit. Choices are distinct persisted integer IDs, not quantities or prices. */
    public function calculate(int $productId, array $choiceIds): int
    {
        if (! array_is_list($choiceIds) || count($choiceIds) !== count(array_unique($choiceIds, SORT_REGULAR))) {
            $this->invalid('Choose each option only once.');
        }
        foreach ($choiceIds as $id) {
            if (! is_int($id) || $id < 1) {
                $this->invalid('Selections must be positive integer choice IDs.');
            }
        }
        // Always reload persisted prices and availability; never accept a client's model or total.
        $product = Product::with(['menuCategory', 'optionGroups.choices'])->findOrFail($productId);
        if (! $product->is_available || ! $product->menuCategory->is_active) {
            $this->invalid('This product is unavailable.');
        }
        $remaining = array_fill_keys($choiceIds, true);
        $total = $product->price_cents;
        foreach ($product->optionGroups as $group) {
            $selected = $group->choices->whereIn('id', $choiceIds);
            if ((! $group->is_active && ($selected->isNotEmpty() || $group->pivot->min_selections > 0)) || $selected->count() < $group->pivot->min_selections || $selected->count() > $group->pivot->max_selections) {
                $this->invalid('Option group availability or selection limits are not satisfied.');
            }
            foreach ($selected as $choice) {
                if (! $choice->is_available) {
                    $this->invalid('A selected choice is unavailable.');
                }
                unset($remaining[$choice->id]);
                $total += $choice->price_delta_cents;
            }
        }
        if ($remaining || $total < 0 || $total > 2147483647) {
            $this->invalid('Selections are unassigned or the resulting price is invalid.');
        }

        return $total;
    }

    private function invalid(string $message): never
    {
        throw ValidationException::withMessages(['choices' => $message]);
    }
}
