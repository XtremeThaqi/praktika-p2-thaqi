<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BranchManagementController;
use App\Http\Controllers\Api\CartQuoteController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\MenuManagementController;
use App\Http\Controllers\Api\OpeningHoursController;
use App\Http\Controllers\Api\PickupSettingsController;
use App\Http\Controllers\Api\PublicMenuController;
use App\Http\Controllers\Api\RestaurantManagementController;
use App\Http\Controllers\Api\StaffBranchController;
use App\Http\Controllers\Api\StaffMembershipController;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json([
    'status' => 'ok',
    'service' => 'sofra-api',
]));

Route::post('/auth/register', [AuthController::class, 'register'])->middleware('throttle:auth-register');
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:auth-login');

// Public discovery and a read-only cart calculation; no order or cart is persisted.
Route::get('/public/branches', [PublicMenuController::class, 'branches']);
Route::get('/public/branches/{branch}/menu', [PublicMenuController::class, 'show']);
Route::post('/public/branches/{branch}/cart/quote', CartQuoteController::class)->middleware('throttle:30,1');
Route::get('/public/branches/{branch}/pickup-slots', [OrderController::class, 'slots']);

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::patch('/auth/profile', [AuthController::class, 'updateProfile']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/orders', [OrderController::class, 'store']);
    Route::get('/orders', [OrderController::class, 'index']);
    Route::get('/orders/{order}', [OrderController::class, 'show']);
    Route::post('/orders/{order}/cancel', [OrderController::class, 'cancel']);

    Route::get('/staff/branches', [StaffBranchController::class, 'index']);
    Route::get('/staff/branches/{branch}/context', [StaffBranchController::class, 'context']);
    Route::get('/staff/branches/{branch}/memberships', [StaffBranchController::class, 'memberships']);
    Route::post('/staff/branches/{branch}/memberships', [StaffMembershipController::class, 'store']);
    Route::patch('/staff/branches/{branch}/memberships/{membership}', [StaffMembershipController::class, 'update']);

    Route::get('/admin/business-categories', [RestaurantManagementController::class, 'categories']);
    Route::get('/admin/restaurants', [RestaurantManagementController::class, 'index']);
    Route::post('/admin/restaurants', [RestaurantManagementController::class, 'store']);
    Route::get('/admin/restaurants/{restaurant}', [RestaurantManagementController::class, 'show']);
    Route::patch('/admin/restaurants/{restaurant}', [RestaurantManagementController::class, 'update']);
    Route::post('/admin/restaurants/{restaurant}/approve', [RestaurantManagementController::class, 'approve']);
    Route::post('/admin/restaurants/{restaurant}/reject', [RestaurantManagementController::class, 'reject']);
    Route::post('/admin/restaurants/{restaurant}/suspend', [RestaurantManagementController::class, 'suspend']);
    Route::post('/admin/restaurants/{restaurant}/reactivate', [RestaurantManagementController::class, 'reactivate']);
    Route::get('/admin/branches', [BranchManagementController::class, 'index']);
    Route::post('/admin/restaurants/{restaurant}/branches', [BranchManagementController::class, 'store']);
    Route::post('/admin/branches/{branch}/suspend', [BranchManagementController::class, 'suspend']);
    Route::post('/admin/branches/{branch}/reactivate', [BranchManagementController::class, 'reactivate']);
    Route::get('/manage/branches/{branch}', [BranchManagementController::class, 'show']);
    Route::patch('/manage/branches/{branch}', [BranchManagementController::class, 'update']);
    Route::get('/manage/branches/{branch}/opening-hours', [OpeningHoursController::class, 'show']);
    Route::put('/manage/branches/{branch}/opening-hours', [OpeningHoursController::class, 'update']);
    Route::get('/manage/branches/{branch}/pickup-settings', [PickupSettingsController::class, 'show']);
    Route::put('/manage/branches/{branch}/pickup-settings', [PickupSettingsController::class, 'update']);
    Route::get('/manage/branches/{branch}/menu/{type}', [MenuManagementController::class, 'index'])->whereIn('type', ['categories', 'products', 'stations', 'option-groups']);
    Route::post('/manage/branches/{branch}/menu/{type}', [MenuManagementController::class, 'store'])->whereIn('type', ['categories', 'products', 'stations', 'option-groups']);
    Route::get('/manage/branches/{branch}/menu/{type}/{id}', [MenuManagementController::class, 'show'])->whereIn('type', ['categories', 'products', 'stations', 'option-groups']);
    Route::patch('/manage/branches/{branch}/menu/{type}/{id}', [MenuManagementController::class, 'update'])->whereIn('type', ['categories', 'products', 'stations', 'option-groups']);
    Route::post('/manage/branches/{branch}/menu/option-groups/{group}/choices', [MenuManagementController::class, 'choiceStore']);
    Route::patch('/manage/branches/{branch}/menu/option-groups/{group}/choices/{choice}', [MenuManagementController::class, 'choiceUpdate']);
    Route::get('/manage/branches/{branch}/menu/products/{product}/groups', [MenuManagementController::class, 'assignments']);
    Route::put('/manage/branches/{branch}/menu/products/{product}/groups', [MenuManagementController::class, 'saveAssignments']);
    Route::post('/manage/branches/{branch}/menu/products/{product}/image', [MenuManagementController::class, 'image']);
    Route::delete('/manage/branches/{branch}/menu/products/{product}/image', [MenuManagementController::class, 'removeImage']);
});
