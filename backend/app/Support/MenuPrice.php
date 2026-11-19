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
        $product = Product::with(['menuCategory', 'station:id,name', 'optionGroups.choices'])->findOrFail($productId);

        return $this->calculateLoaded($product, $choiceIds);
    }

    /**
     * Price bounded cart lines with one eager-loaded product query. The caller validates
     * payload shape and branch eligibility before using these customer-facing results.
     *
     * @return array<int, array{product: ?Product, unit_cents: ?int, error: ?string}>
     */
    public function calculateBatch(int $branchId, array $lines): array
    {
        $products = Product::query()
            ->where('branch_id', $branchId)
            ->whereIn('id', array_column($lines, 'product_id'))
            ->with(['menuCategory', 'station:id,name', 'optionGroups.choices'])
            ->get()
            ->keyBy('id');

        $results = [];
        foreach ($lines as $line) {
            $product = $products->get($line['product_id']);
            if (! $product) {
                $results[] = ['product' => null, 'unit_cents' => null, 'error' => 'This dish is no longer available at this branch.'];

                continue;
            }

            try {
                $results[] = ['product' => $product, 'unit_cents' => $this->calculateLoaded($product, $line['choice_ids']), 'error' => null];
            } catch (ValidationException $e) {
                $results[] = ['product' => $product, 'unit_cents' => null, 'error' => $e->errors()['choices'][0] ?? 'This configuration needs attention.'];
            }
        }

        return $results;
    }

    private function calculateLoaded(Product $product, array $choiceIds): int
    {
        if (! array_is_list($choiceIds) || count($choiceIds) !== count(array_unique($choiceIds, SORT_REGULAR))) {
            $this->invalid('Choose each option only once.');
        }
        foreach ($choiceIds as $id) {
            if (! is_int($id) || $id < 1) {
                $this->invalid('Selections must be positive integer choice IDs.');
            }
        }
        if (! $product->is_available || ! $product->menuCategory->is_active) {
            $this->invalid('This product is unavailable.');
        }
        $remaining = array_fill_keys($choiceIds, true);
        $total = $product->price_cents;
        foreach ($product->optionGroups as $group) {
            $selected = $group->choices->whereIn('id', $choiceIds);
            if ((! $group->is_active && ($selected->isNotEmpty() || $group->pivot->min_selections > 0)) || $selected->count() < $group->pivot->min_selections || $selected->count() > $group->pivot->max_selections) {
                $this->invalid("Choices for {$group->name} are unavailable or outside its selection limits.");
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
