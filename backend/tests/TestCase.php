<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Tests\Support\TestDatabaseSafety;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $app = parent::createApplication();

        // Laravel calls this before setUpTraits(), which can run migrate:fresh.
        TestDatabaseSafety::assertSafe($app['config']->get('database'));

        return $app;
    }

    protected function setUpTraits()
    {
        // Recheck after application-created callbacks, before any database trait runs.
        TestDatabaseSafety::assertSafe($this->app['config']->get('database'));

        return parent::setUpTraits();
    }
}
