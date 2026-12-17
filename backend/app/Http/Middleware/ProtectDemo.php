<?php

namespace App\Http\Middleware;

use App\Support\DemoMode;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Keeps the shared public demo usable: the administrator only looks, and staff
 * cannot upload files, change who works where or close a restaurant. Changes are
 * refused unless listed here, so a new endpoint starts out protected.
 */
class ProtectDemo
{
    private const ALLOWED_CHANGES = [
        'api/auth/logout',
        'api/orders',
        'api/orders/*',
        'api/notifications/*',
        'api/manage/branches/*/orders/*',
        'api/manage/branches/*/menu/*',
        'api/kitchen/branches/*',
        'api/pickup/branches/*',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (! DemoMode::enabled() || $request->isMethodSafe() || $this->allows($request)) {
            return $next($request);
        }

        return response()->json([
            'message' => $request->user()?->is_platform_admin
                ? 'The demo administrator can look at everything but change nothing.'
                : 'This is switched off in the live demo, because everyone shares it.',
            'code' => 'demo_restricted',
        ], 403);
    }

    private function allows(Request $request): bool
    {
        $user = $request->user();
        if ($user?->is_platform_admin) {
            return $request->is('api/auth/logout');
        }
        if ($request->is('api/manage/branches/*/menu/products/*/image')) {
            return false;
        }
        if ($request->is('api/auth/profile')) {
            return $user !== null && ! DemoMode::isSharedAccount($user);
        }

        return $request->is(...self::ALLOWED_CHANGES);
    }
}
