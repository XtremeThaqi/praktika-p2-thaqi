<?php

namespace Tests\Feature;

// use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    public function test_laravel_health_route_is_available(): void
    {
        $response = $this->get('/up');

        $response->assertStatus(200);
    }
}
