<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Support\BranchManagementAccess;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use App\Support\ManagementPayload;
use App\Support\OpeningSchedule;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class OpeningHoursController extends Controller
{
    public function show(Branch $branch, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('manage', $branch);

        return response()->json(['data' => $this->hours($branch, $payload)]);
    }

    public function update(Request $request, Branch $branch, ManagementInput $input, OpeningSchedule $schedule, BranchManagementAccess $access, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('manage', $branch);
        $input->only($request, ['intervals']);
        $data = $request->validate([
            'intervals' => ['present', 'array', 'max:35'],
            'intervals.*' => ['required', 'array:weekday,opens_at,closes_at,closes_next_day'],
            'intervals.*.weekday' => ['required', 'integer', 'between:1,7'],
            'intervals.*.opens_at' => ['required', 'date_format:H:i'],
            'intervals.*.closes_at' => ['required', 'date_format:H:i'],
            'intervals.*.closes_next_day' => ['required', 'boolean'],
        ]);
        $intervals = $schedule->validateAndSort($data['intervals']);
        $after = DB::transaction(function () use ($request, $branch, $intervals, $access, $audit, $payload) {
            $locked = Branch::whereKey($branch->id)->lockForUpdate()->firstOrFail();
            $access->assertStillAllowed($request->user(), $locked);
            $before = $this->hours($locked, $payload);
            $next = array_map(fn ($row) => [
                'weekday' => (int) $row['weekday'],
                'opens_at' => $row['opens_at'],
                'closes_at' => $row['closes_at'],
                'closes_next_day' => (bool) $row['closes_next_day'],
            ], $intervals);
            if ($before !== $next) {
                $locked->openingHours()->delete();
                $locked->openingHours()->createMany($next);
                $audit->record($request->user(), 'branch', $locked->id, 'opening_hours_updated', $locked->id, ['intervals' => $before], ['intervals' => $next]);
            }

            return $next;
        });

        return response()->json(['data' => $after]);
    }

    private function hours(Branch $branch, ManagementPayload $payload): array
    {
        return $branch->openingHours()->orderBy('weekday')->orderBy('opens_at')->get()
            ->map(fn ($hour) => $payload->hours($hour))->all();
    }
}
