<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Tests\Support\TestDatabaseSafety;

abstract class TestCase extends BaseTestCase
{
    private static ?string $remoteTestHost = null;

    public function createApplication()
    {
        // Read before Laravel loads .env, so only a variable set for this run counts.
        self::$remoteTestHost ??= (string) getenv(TestDatabaseSafety::REMOTE_HOST_VARIABLE);

        $app = parent::createApplication();

        // Laravel calls this before setUpTraits(), which can run migrate:fresh.
        TestDatabaseSafety::assertSafe($app['config']->get('database'), self::$remoteTestHost);

        return $app;
    }

    protected function setUpTraits()
    {
        // Recheck after application-created callbacks, before any database trait runs.
        TestDatabaseSafety::assertSafe($this->app['config']->get('database'), self::$remoteTestHost);

        return parent::setUpTraits();
    }
}
