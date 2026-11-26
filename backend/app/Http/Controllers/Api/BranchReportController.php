<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Support\BranchReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class BranchReportController extends Controller
{
    public function show(Request $request, Branch $branch, BranchReport $reports): JsonResponse
    {
        Gate::authorize('viewReports', $branch);
        $filters = $request->validate([
            'from' => ['sometimes', 'string'],
            'to' => ['sometimes', 'string'],
        ]);

        return response()->json([
            'data' => $reports->forBranch($branch, $filters['from'] ?? null, $filters['to'] ?? null),
        ]);
    }
}
