<?php

namespace App\Support;

use Carbon\Carbon;
use Illuminate\Http\Request;

// Shared by the manager and kitchen ready-time changes, so both validate the same way.
class ReadyTimeChangeInput
{
    public function __construct(private ManagementInput $input) {}

    /** @return array{0: Carbon, 1: string} */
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
