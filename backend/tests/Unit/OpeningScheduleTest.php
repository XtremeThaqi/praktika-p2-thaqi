<?php

namespace Tests\Unit;

use App\Support\OpeningSchedule;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * "Open now" at the edges. The cases live in tests/Fixtures/opening-hours-cases.json
 * and the frontend runs the same file against openingState(), so both sides agree.
 */
class OpeningScheduleTest extends TestCase
{
    /** @return array<string, array{array<int, array<string, mixed>>, string, string, bool|null}> */
    public static function cases(): array
    {
        $fixture = json_decode((string) file_get_contents(__DIR__.'/../Fixtures/opening-hours-cases.json'), true, 512, JSON_THROW_ON_ERROR);
        $cases = [];
        foreach ($fixture['cases'] as $case) {
            $cases[$case['name']] = [$fixture['schedules'][$case['schedule']], $case['timezone'], $case['now'], $case['open']];
        }

        return $cases;
    }

    #[DataProvider('cases')]
    public function test_open_now_matches_the_shared_cases(array $hours, string $timezone, string $now, ?bool $open): void
    {
        $this->assertSame($open, (new OpeningSchedule)->isOpenAt($hours, $timezone, CarbonImmutable::parse($now)));
    }

    public function test_database_times_with_seconds_are_read(): void
    {
        $hours = [['weekday' => 3, 'opens_at' => '09:00:00', 'closes_at' => '17:00:00', 'closes_next_day' => false]];

        $this->assertTrue((new OpeningSchedule)->isOpenAt($hours, 'Europe/Belgrade', CarbonImmutable::parse('2026-11-18T08:00:00Z')));
    }
}
