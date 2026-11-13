<?php

namespace App\Policies;

use App\Models\Restaurant;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class RestaurantPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->is_platform_admin;
    }

    public function view(User $user, Restaurant $restaurant): Response
    {
        return $user->is_platform_admin ? Response::allow() : Response::denyAsNotFound();
    }

    public function create(User $user): bool
    {
        return $user->is_platform_admin;
    }

    public function update(User $user, Restaurant $restaurant): Response
    {
        return $this->view($user, $restaurant);
    }

    public function transition(User $user, Restaurant $restaurant): Response
    {
        return $this->view($user, $restaurant);
    }
}
