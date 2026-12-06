<?php

namespace App\Support;

use App\Models\OpeningHour;
use Carbon\CarbonInterface;
use Illuminate\Validation\ValidationException;

class OpeningSchedule
{
    public function validateAndSort(array $intervals): array
    {
        $week = 7 * 24 * 60;
        $normalized = [];
        foreach ($intervals as $index => $interval) {
            $start = ($interval['weekday'] - 1) * 1440 + $this->minutes($interval['opens_at']);
            $end = ($interval['weekday'] - 1) * 1440 + $this->minutes($interval['closes_at']) + ($interval['closes_next_day'] ? 1440 : 0);
            if ($end <= $start || $end - $start > 1440 || ($interval['closes_next_day'] && $this->minutes($interval['closes_at']) > $this->minutes($interval['opens_at']))) {
                throw ValidationException::withMessages(["intervals.$index" => 'The closing time must follow the opening time within 24 hours.']);
            }
            $normalized[] = ['start' => $start, 'end' => $end, 'value' => $interval];
        }

        usort($normalized, fn ($a, $b) => $a['start'] <=> $b['start']);
        for ($index = 1; $index < count($normalized); $index++) {
            if ($normalized[$index - 1]['end'] > $normalized[$index]['start']) {
                throw ValidationException::withMessages(['intervals' => 'Opening intervals overlap.']);
            }
        }
        if (count($normalized) > 1 && end($normalized)['end'] > $normalized[0]['start'] + $week) {
            throw ValidationException::withMessages(['intervals' => 'Opening intervals overlap across the week boundary.']);
        }

        return array_map(fn ($row) => $row['value'], $normalized);
    }

    /**
     * Whether a branch is open at the given moment, from its saved records and
     * timezone. Null when that cannot be known (no records, unknown timezone),
     * so "unknown" is never reported as closed or open.
     *
     * Matches openingState() in frontend/src/lib/restaurant-hours.ts: a shift
     * covers opens_at up to (not including) closes_at, an overnight shift runs
     * into the next day, and a same-day close of 23:59 lasts until midnight.
     *
     * @param  iterable<array{weekday: int, opens_at: string, closes_at: string, closes_next_day: bool}|OpeningHour>  $hours
     */
    public function isOpenAt(iterable $hours, ?string $timezone, CarbonInterface $now): ?bool
    {
        try {
            $zone = new \DateTimeZone((string) $timezone);
        } catch (\Exception) {
            return null;
        }
        $local = $now->copy()->setTimezone($zone);
        $weekday = $local->dayOfWeekIso;
        $previous = $weekday === 1 ? 7 : $weekday - 1;
        $minute = $local->hour * 60 + $local->minute;

        $known = false;
        foreach ($hours as $hour) {
            $opens = $this->parse((string) $hour['opens_at']);
            $closes = $this->parse((string) $hour['closes_at']);
            $day = (int) $hour['weekday'];
            if ($opens === null || $closes === null || $day < 1 || $day > 7) {
                continue;
            }
            $known = true;
            $nextDay = (bool) $hour['closes_next_day'];
            $end = $nextDay ? $closes + 1440 : ($closes === 1439 ? 1440 : $closes);
            if ($day === $weekday && $minute >= $opens && $minute < $end) {
                return true;
            }
            if ($nextDay && $day === $previous && $minute + 1440 >= $opens && $minute + 1440 < $end) {
                return true;
            }
        }

        return $known ? false : null;
    }

    /** "09:30" or "09:30:00" as minutes after midnight; null when malformed. */
    private function parse(string $time): ?int
    {
        if (! preg_match('/^(\d{1,2}):(\d{2})(?::\d{2})?$/', $time, $match) || (int) $match[1] > 23 || (int) $match[2] > 59) {
            return null;
        }

        return (int) $match[1] * 60 + (int) $match[2];
    }

    private function minutes(string $time): int
    {
        [$hours, $minutes] = array_map('intval', explode(':', $time));

        return $hours * 60 + $minutes;
    }
}
