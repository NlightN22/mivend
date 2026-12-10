import { Inject, Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';

import { ApprovalsClient } from '../approvals.client';
import { EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { WorkTasksError } from './work-tasks.errors';
import { EMPTY_PAGE, UNAVAILABLE_PAGE, mapTasksBody } from './work-tasks.mapping';
import type { WorkTaskPage } from './work-tasks.mapping';

function isUnknownEmployee(body: unknown): boolean {
    return JSON.stringify(body ?? '').includes('not a known employee');
}

export const WORK_TASKS_MAX_SIZE = 100;
const TASK_SCOPES = new Set(['mine', 'initiated']);
const TASK_STATES = new Set(['open', 'completed']);

export interface WorkTasksArgs {
    scope: string;
    state?: string | null;
    q?: string | null;
    cursor?: string | null;
    size?: number | null;
}

// The person is always the signed-in administrator's own 1C employee id; the caller never names one.
@Injectable()
export class WorkTasksService {
    constructor(
        private readonly client: ApprovalsClient,
        private readonly accessScope: AccessScopeService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async mine(ctx: RequestContext, args: WorkTasksArgs): Promise<WorkTaskPage> {
        if (!this.client.isConfigured()) return UNAVAILABLE_PAGE;
        const employeeId = await this.accessScope.getActorErpId(ctx);
        if (!employeeId) return EMPTY_PAGE;
        const response = await this.client.listTasks(this.params(employeeId, args));
        if (response.status === 401 || response.status === 403)
            throw new WorkTasksError('key-refused');
        if (response.status === 404 && isUnknownEmployee(response.body)) return EMPTY_PAGE;
        if (response.status === 429) throw new WorkTasksError('rate-limited');
        if (response.status !== 200) throw new WorkTasksError('unavailable');
        return mapTasksBody(response.body, this.options.baseUrl);
    }

    private params(employeeId: string, args: WorkTasksArgs): Record<string, string> {
        if (!TASK_SCOPES.has(args.scope)) throw new Error('Unknown scope');
        const state = args.state ?? 'open';
        if (!TASK_STATES.has(state)) throw new Error('Unknown state');
        const size = Math.min(
            Math.max(Math.trunc(args.size ?? WORK_TASKS_MAX_SIZE), 1),
            WORK_TASKS_MAX_SIZE,
        );
        const params: Record<string, string> = {
            employeeId,
            scope: args.scope,
            state,
            type: 'approval',
            size: String(size),
        };
        if (args.q) params.q = args.q;
        if (args.cursor) params.cursor = args.cursor;
        return params;
    }
}
