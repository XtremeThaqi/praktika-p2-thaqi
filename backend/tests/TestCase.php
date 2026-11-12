<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        if (config('database.default') === 'mysql' && config('database.connections.mysql.database') !== 'praktika_p2_test') {
            throw new \RuntimeException('MariaDB tests may run only against praktika_p2_test.');
        }
    }
}
