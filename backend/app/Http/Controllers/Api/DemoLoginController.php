<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\AuthProfile;
use App\Support\DemoMode;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;

/** Signs a visitor in to one of the shared demo accounts. Does not exist outside demo mode. */
class DemoLoginController extends Controller
{
    public function __invoke(Request $request, AuthProfile $profiles): JsonResponse
    {
        abort_unless(DemoMode::enabled(), 404);
        abort_unless($request->hasSession(), 403);

        $data = $request->validate(['role' => ['required', 'string', Rule::in(array_keys(DemoMode::ACCOUNTS))]]);
        $user = User::where('email', DemoMode::ACCOUNTS[$data['role']])->whereNull('suspended_at')->first();
        if ($user === null) {
            return response()->json(['message' => 'The demo accounts are being prepared. Try again in a minute.', 'code' => 'demo_not_ready'], 503);
        }

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json(['data' => $profiles->for($user)]);
    }
}
