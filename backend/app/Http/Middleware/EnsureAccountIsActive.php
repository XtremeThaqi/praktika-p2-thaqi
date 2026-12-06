<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * A suspended account is signed out on its next request, wherever it is still
 * signed in, and every authenticated endpoint answers 401 from then on.
 */
class EnsureAccountIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user !== null && $user->suspended_at !== null) {
            Auth::guard('web')->logout();
            Auth::guard('sanctum')->forgetUser();
            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }

            return response()->json(['message' => 'This account is suspended.', 'code' => 'account_suspended'], 401);
        }

        return $next($request);
    }
}
