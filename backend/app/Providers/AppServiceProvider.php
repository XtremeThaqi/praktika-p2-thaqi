<?php

namespace App\Providers;

use App\Database\TiDbAwareMySqlConnector;
use App\Models\Branch;
use App\Models\Restaurant;
use App\Policies\BranchPolicy;
use App\Policies\RestaurantPolicy;
use App\Support\DemoMode;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        // Laravel uses this class for every new MySQL connection, reconnects included.
        $this->app->bind('db.connector.mysql', TiDbAwareMySqlConnector::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::policy(Branch::class, BranchPolicy::class);
        Gate::policy(Restaurant::class, RestaurantPolicy::class);

        RateLimiter::for('auth-login', function (Request $request) {
            $email = $request->input('email');
            $key = is_string($email) ? Str::lower(trim($email)) : '';

            return Limit::perMinute(5)->by($key.'|'.$request->ip());
        });

        // Behind the demo's proxies every visitor arrives from the same few addresses
        // and shares the demo accounts, so the limits there count everyone together.
        RateLimiter::for('auth-register', fn (Request $request) => Limit::perHour(DemoMode::enabled() ? 60 : 10)->by($request->ip()));
        RateLimiter::for('demo-login', fn (Request $request) => Limit::perMinute(60)->by($request->ip()));
        RateLimiter::for('cart-quote', fn (Request $request) => Limit::perMinute(DemoMode::enabled() ? 240 : 30)->by($request->user()?->id ?? $request->ip()));

        RateLimiter::for('order-create', function (Request $request) {
            $user = $request->user();
            $identity = $user ? (string) $user->id : (string) $request->ip();

            return Limit::perMinute(DemoMode::enabled() ? 30 : 10)->by($identity.'|'.$request->ip());
        });

        // Adding staff by email is limited so it cannot be used to test many addresses.
        RateLimiter::for('staff-assign', fn (Request $request) => Limit::perMinute(20)->by(($request->user()?->id ?? 'guest').'|'.$request->ip()));

        RateLimiter::for('pickup-verify', function (Request $request) {
            $user = $request->user();
            $identity = $user ? (string) $user->id : (string) $request->ip();

            return Limit::perMinute(DemoMode::enabled() ? 60 : 20)->by($identity.'|'.$request->ip());
        });
    }
}
