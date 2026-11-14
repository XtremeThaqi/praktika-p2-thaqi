<?php

namespace App\Support;

use App\Models\MenuCategory;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use App\Models\Station;
use App\Models\User;
use Illuminate\Support\Facades\Gate;

class MenuAccess
{
    /** Day 6 must call this for the persisted resource, never a client-supplied branch claim. */
    public function authorizeManagement(User $user, MenuCategory|Product|OptionGroup|OptionChoice|Station|ProductOptionGroup $resource): void
    {
        $persisted = $resource->newQuery()->findOrFail($resource->getKey());
        $branch = $persisted instanceof OptionChoice ? $persisted->optionGroup->branch : $persisted->branch;
        Gate::forUser($user)->authorize('manage', $branch);
    }
}
