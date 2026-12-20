<?php

namespace App\Support;

use Carbon\Carbon;
use Illuminate\Http\Request;

/**
 * The input for changing an order's estimated ready time, read the same way for
 * the manager and the kitchen: a time and a reason of 8 to 500 characters. The
 * workflow then applies the shared rules (accepted or preparing only, a future
 * time that differs from the current one) and writes the history.
 */
class ReadyTimeChangeInput
{
    public function __construct(private ManagementInput $input) {}

    /** @return array{0: Carbon, 1: string} The new time in UTC and the trimmed reason. */
    public function read(Request $request): array
    {
        $this->input->only($request, ['estimated_ready_at', 'reason']);
        if (is_string($request->input('reason'))) {
            $request->merge(['reason' => trim($request->input('reason'))]);
        }
        $data = $request->validate([
            'estimated_ready_at' => ['required', 'date'],
            'reason' => ['required', 'string', 'min:8', 'max:500'],
        ]);

        return [Carbon::parse($data['estimated_ready_at'])->utc(), $data['reason']];
    }
}
