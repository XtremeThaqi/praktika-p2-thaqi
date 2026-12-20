<?php

use App\Http\Controllers\Api\AdminOverviewController;
use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BranchManagementController;
use App\Http\Controllers\Api\BranchOverviewController;
use App\Http\Controllers\Api\BranchReportController;
use App\Http\Controllers\Api\BusinessCategoryController;
use App\Http\Controllers\Api\CartQuoteController;
use App\Http\Controllers\Api\DemoLoginController;
use App\Http\Controllers\Api\KitchenOrderController;
use App\Http\Controllers\Api\ManagerOrderController;
use App\Http\Controllers\Api\MenuManagementController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\OpeningHoursController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PickupOrderController;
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
Route::post('/auth/demo-login', DemoLoginController::class)->middleware('throttle:demo-login'); // 404 unless demo mode is on

// Public discovery and a read-only cart calculation; no order or cart is persisted.
Route::get('/public/branches', [PublicMenuController::class, 'branches']);
Route::get('/public/branches/{branch}/menu', [PublicMenuController::class, 'show']);
Route::post('/public/branches/{branch}/cart/quote', CartQuoteController::class)->middleware('throttle:cart-quote');
Route::get('/public/branches/{branch}/pickup-slots', [OrderController::class, 'slots']);

// Guests get 200 with `data: null`, so a session check isn't logged as a failed request; a suspended account still gets 401.
Route::get('/auth/me', [AuthController::class, 'me'])->middleware('active');

Route::middleware(['auth:sanctum', 'active', 'demo'])->group(function () {
    Route::patch('/auth/profile', [AuthController::class, 'updateProfile']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/orders', [OrderController::class, 'store'])->middleware('throttle:order-create');
    Route::get('/orders', [OrderController::class, 'index']);
    Route::get('/orders/{order}', [OrderController::class, 'show']);
    Route::get('/orders/{order}/pickup-code', [OrderController::class, 'pickupCode']);
    Route::post('/orders/{order}/cancel', [OrderController::class, 'cancel']);
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::get('/notifications/unread-count', [NotificationController::class, 'unreadCount']);
    Route::patch('/notifications/{notification}/read', [NotificationController::class, 'markRead']);

    Route::get('/staff/branches', [StaffBranchController::class, 'index']);
    Route::get('/staff/branches/{branch}/context', [StaffBranchController::class, 'context']);
    Route::get('/staff/branches/{branch}/memberships', [StaffBranchController::class, 'memberships']);
    Route::post('/staff/branches/{branch}/memberships', [StaffMembershipController::class, 'store'])->middleware('throttle:staff-assign');
    Route::patch('/staff/branches/{branch}/memberships/{membership}', [StaffMembershipController::class, 'update']);

    Route::get('/admin/business-categories', [RestaurantManagementController::class, 'categories']);
    // Category maintenance (all categories, with counts); the route above stays the active list for forms.
    Route::get('/admin/overview', [AdminOverviewController::class, 'show']);
    Route::get('/admin/users', [AdminUserController::class, 'index']);
    Route::post('/admin/users/{user}/suspend', [AdminUserController::class, 'suspend']);
    Route::post('/admin/users/{user}/reactivate', [AdminUserController::class, 'reactivate']);
    Route::get('/admin/categories', [BusinessCategoryController::class, 'index']);
    Route::post('/admin/categories', [BusinessCategoryController::class, 'store']);
    Route::patch('/admin/categories/{category}', [BusinessCategoryController::class, 'update']);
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
    Route::get('/manage/branches/{branch}/reports', [BranchReportController::class, 'show']);
    Route::get('/manage/branches/{branch}/overview', [BranchOverviewController::class, 'show']);
    Route::get('/manage/branches/{branch}/orders', [ManagerOrderController::class, 'index']);
    Route::get('/manage/branches/{branch}/orders/{order}', [ManagerOrderController::class, 'show'])->whereNumber('order');
    Route::post('/manage/branches/{branch}/orders/{order}/accept', [ManagerOrderController::class, 'accept'])->whereNumber('order');
    Route::post('/manage/branches/{branch}/orders/{order}/reject', [ManagerOrderController::class, 'reject'])->whereNumber('order');
    Route::post('/manage/branches/{branch}/orders/{order}/cancel', [ManagerOrderController::class, 'cancel'])->whereNumber('order');
    Route::patch('/manage/branches/{branch}/orders/{order}/estimated-ready-at', [ManagerOrderController::class, 'estimatedReady'])->whereNumber('order');
    Route::get('/kitchen/branches/{branch}/orders', [KitchenOrderController::class, 'index']);
    Route::get('/kitchen/branches/{branch}/orders/{order}', [KitchenOrderController::class, 'show'])->whereNumber('order');
    Route::post('/kitchen/branches/{branch}/orders/{order}/start', [KitchenOrderController::class, 'start'])->whereNumber('order');
    Route::patch('/kitchen/branches/{branch}/orders/{order}/items/{item}', [KitchenOrderController::class, 'updateItem'])->whereNumber('order')->whereNumber('item');
    Route::post('/kitchen/branches/{branch}/orders/{order}/packaging', [KitchenOrderController::class, 'packaging'])->whereNumber('order');
    Route::post('/kitchen/branches/{branch}/orders/{order}/ready', [KitchenOrderController::class, 'ready'])->whereNumber('order');
    Route::patch('/kitchen/branches/{branch}/orders/{order}/estimated-ready-at', [KitchenOrderController::class, 'estimatedReady'])->whereNumber('order');
    Route::get('/pickup/branches/{branch}/orders', [PickupOrderController::class, 'index']);
    Route::post('/pickup/branches/{branch}/verify', [PickupOrderController::class, 'verify'])->middleware('throttle:pickup-verify');
    Route::post('/pickup/branches/{branch}/orders/{order}/payment', [PickupOrderController::class, 'payment'])->whereNumber('order');
    Route::post('/pickup/branches/{branch}/orders/{order}/handover', [PickupOrderController::class, 'handover'])->whereNumber('order')->middleware('throttle:pickup-verify');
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
