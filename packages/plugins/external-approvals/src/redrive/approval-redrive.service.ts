import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, withAggregateLock } from 'shared';

import { ApprovalResultService } from '../approval-result.service';

export type RedriveOutcome =
    | 'APPLIED'
    | 'STALE'
    | 'REJECTED'
    | 'DUPLICATE'
    | 'FOREIGN'
    | 'NOT_FOUND'
    | 'NOT_REJECTED'
    | 'NO_PAYLOAD';

export interface RedriveResult {
    id: string;
    outcome: RedriveOutcome;
}

interface StoredRow {
    eventId: string;
    approvalId: string;
    status: string;
    rawPayload: string | null;
}

const INVALID_EVENT_ID = /^invalid:(\d+):(\d+)$/;

function positionOf(eventId: string): { partition: number; offset: string } {
    const match = INVALID_EVENT_ID.exec(eventId);
    return match
        ? { partition: Number(match[1]), offset: match[2] }
        : { partition: 0, offset: '0' };
}

// The rejected row is deleted and the stored body goes through the normal result path in one
// transaction under a per-row lock: a second redrive finds no row, a failure rolls it all back.
@Injectable()
export class ApprovalRedriveService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly results: ApprovalResultService,
    ) {}

    async redrive(ctx: RequestContext, ids: number[]): Promise<RedriveResult[]> {
        const out: RedriveResult[] = [];
        for (const id of ids) out.push({ id: String(id), outcome: await this.redriveOne(ctx, id) });
        return out;
    }

    private redriveOne(ctx: RequestContext, id: number): Promise<RedriveOutcome> {
        return withAggregateLock(this.connection, ctx, `approval-redrive:${id}`, async txCtx => {
            const [row] = await ctxQuery<StoredRow[]>(
                this.connection,
                txCtx,
                `SELECT "eventId", "approvalId", status, "rawPayload" FROM external_approval_result
                  WHERE id = $1 FOR UPDATE`,
                [id],
            );
            if (!row) return 'NOT_FOUND';
            if (row.status !== 'rejected') return 'NOT_REJECTED';
            if (row.rawPayload === null) return 'NO_PAYLOAD';
            await ctxQuery<unknown>(
                this.connection,
                txCtx,
                `DELETE FROM external_approval_result WHERE id = $1`,
                [id],
            );
            const outcome = await this.results.handle(
                { value: row.rawPayload, key: row.approvalId, ...positionOf(row.eventId) },
                txCtx,
            );
            return outcome.toUpperCase() as RedriveOutcome;
        });
    }
}
