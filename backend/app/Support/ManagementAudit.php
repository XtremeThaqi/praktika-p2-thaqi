<?php

namespace App\Support;

use App\Models\AuditLog;
use App\Models\User;

class ManagementAudit
{
    public function record(User $actor, string $subjectType, int $subjectId, string $action, ?int $branchId, ?array $before, ?array $after): void
    {
        AuditLog::create([
            'actor_user_id' => $actor->id,
            'branch_id' => $branchId,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'action' => $action,
            'before_state' => $before,
            'after_state' => $after,
        ]);
    }
}
