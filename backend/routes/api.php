<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\StaffBranchController;
use App\Http\Controllers\Api\StaffMembershipController;
use Illuminate\Support\Facades\Route;

Route::get('/health', fn () => response()->json([
    'status' => 'ok',
    'service' => 'sofra-api',
]));

Route::post('/auth/register', [AuthController::class, 'register'])->middleware('throttle:auth-register');
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('throttle:auth-login');

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::post('/auth/logout', [AuthController::class, 'logout']);

    Route::get('/staff/branches', [StaffBranchController::class, 'index']);
    Route::get('/staff/branches/{branch}/context', [StaffBranchController::class, 'context']);
    Route::get('/staff/branches/{branch}/memberships', [StaffBranchController::class, 'memberships']);
    Route::post('/staff/branches/{branch}/memberships', [StaffMembershipController::class, 'store']);
    Route::patch('/staff/branches/{branch}/memberships/{membership}', [StaffMembershipController::class, 'update']);
});
