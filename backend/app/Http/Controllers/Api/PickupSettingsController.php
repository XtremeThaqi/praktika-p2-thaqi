<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Support\BranchManagementAccess;
use App\Support\ManagementAudit;
use App\Support\ManagementInput;
use App\Support\ManagementPayload;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class PickupSettingsController extends Controller
{
    public function show(Branch $branch, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('manage', $branch);

        return response()->json(['data' => $payload->settings($branch)]);
    }

    public function update(Request $request, Branch $branch, ManagementInput $input, BranchManagementAccess $access, ManagementAudit $audit, ManagementPayload $payload): JsonResponse
    {
        Gate::authorize('manage', $branch);
        $data = $input->pickupSettings($request);
        $updated = DB::transaction(function () use ($request, $branch, $data, $access, $audit, $payload) {
            $locked = Branch::whereKey($branch->id)->lockForUpdate()->firstOrFail();
            $access->assertStillAllowed($request->user(), $locked);
            $before = $payload->settings($locked);
            $locked->fill($data);
            if ($locked->isDirty()) {
                $locked->save();
                $audit->record($request->user(), 'branch', $locked->id, 'pickup_settings_updated', $locked->id, $before, $payload->settings($locked));
            }

            return $locked;
        });

        return response()->json(['data' => $payload->settings($updated)]);
    }
}
