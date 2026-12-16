import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { PartnerScopeService } from '../partner-scope.service';
import { PartnerEmptyPort, type EmptyDecision } from './partner-empty.port';

export const EMPTY_SWEEP_BATCH = 200;
export const EMPTY_SWEEP_MAX_BATCHES = 50;

export interface EmptyPartnerRow {
    partnerId: number;
    number: string;
    decision: EmptyDecision;
    detail: string | null;
}

export interface EmptyPartnersSweepResult {
    dryRun: boolean;
    scanned: number;
    deactivated: number;
    tasks: number;
    hasLink: number;
    skipped: number;
    batches: number;
    hasMore: boolean;
    nextAfterPartnerId: number | null;
    partners: EmptyPartnerRow[];
}

const NEXT = `SELECT p.id AS "partnerId", p.number FROM partner p
     WHERE p.status = 'active' AND p."retiredIntoPartnerId" IS NULL AND p.id > $1 AND p.id <> ALL($3::int[])
       AND NOT EXISTS (SELECT 1 FROM partner_counterparty l WHERE l."partnerId" = p.id AND l."validTo" IS NULL)
     ORDER BY p.id LIMIT $2`;

// Partners with no open counterparty link: each is decided on its own transaction by the same evaluator the stream hook uses.
@Injectable()
export class PartnerEmptySweepService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly empty: PartnerEmptyPort,
    ) {}

    async run(
        ctx: RequestContext,
        options: { dryRun: boolean; afterPartnerId?: number; excludePartnerIds?: number[] },
        batchSize = EMPTY_SWEEP_BATCH,
        maxBatches = EMPTY_SWEEP_MAX_BATCHES,
    ): Promise<EmptyPartnersSweepResult> {
        await this.scopes.assertWholeCompany(ctx);
        const result: EmptyPartnersSweepResult = {
            dryRun: options.dryRun,
            scanned: 0,
            deactivated: 0,
            tasks: 0,
            hasLink: 0,
            skipped: 0,
            batches: 0,
            hasMore: false,
            nextAfterPartnerId: null,
            partners: [],
        };
        const exclude = options.excludePartnerIds ?? [];
        let cursor = options.afterPartnerId ?? 0;
        while (result.batches < maxBatches) {
            const rows = await ctxQuery<Array<{ partnerId: number; number: string }>>(
                this.connection,
                ctx,
                NEXT,
                [cursor, batchSize, exclude],
            );
            if (rows.length === 0) break;
            result.batches += 1;
            cursor = rows[rows.length - 1].partnerId;
            for (const row of rows) {
                const outcome = await this.empty.evaluate(ctx, row.partnerId, {
                    dryRun: options.dryRun,
                    allowTask: true,
                });
                result.scanned += 1;
                if (outcome.decision === 'deactivated') result.deactivated += 1;
                else if (outcome.decision === 'task') result.tasks += 1;
                else if (outcome.decision === 'has-link') result.hasLink += 1;
                else result.skipped += 1;
                result.partners.push({ ...row, ...outcome });
            }
            if (rows.length < batchSize) break;
        }
        const more = await ctxQuery<Array<{ partnerId: number }>>(this.connection, ctx, NEXT, [
            cursor,
            1,
            exclude,
        ]);
        result.hasMore = more.length > 0;
        result.nextAfterPartnerId = result.hasMore ? cursor : null;
        return result;
    }
}
