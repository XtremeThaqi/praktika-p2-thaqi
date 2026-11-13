<?php

namespace App\Support;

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

    private function minutes(string $time): int
    {
        [$hours, $minutes] = array_map('intval', explode(':', $time));

        return $hours * 60 + $minutes;
    }
}
