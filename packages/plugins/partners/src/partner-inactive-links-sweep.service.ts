import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import {
    INACTIVE_LINK_REASON,
    PartnerInactiveLinksService,
} from './partner-inactive-links.service';
import { PartnerScopeService } from './partner-scope.service';

export const SWEEP_BATCH = 200;
export const SWEEP_MAX_BATCHES = 50;
const SAMPLE = 5;

export interface InactiveLinkSample {
    counterpartyId: number;
    partnerId: number;
}

export interface InactiveLinksSweepResult {
    dryRun: boolean;
    scanned: number;
    closed: number;
    changedMeanwhile: number;
    partners: number;
    partnersWithoutActiveCounterparty: number;
    batches: number;
    hasMore: boolean;
    nextAfterCounterpartyId: number | null;
    sample: InactiveLinkSample[];
    counterpartyIds: number[];
}

const NEXT = `SELECT c.id AS "counterpartyId", l."partnerId",
        NOT EXISTS (SELECT 1 FROM partner_counterparty o JOIN counterparty a ON a.id = o."counterpartyId"
                    WHERE o."partnerId" = l."partnerId" AND o."validTo" IS NULL AND a."isActive") AS "noActive"
     FROM counterparty c
     JOIN partner_counterparty l ON l."counterpartyId" = c.id AND l."validTo" IS NULL
     WHERE NOT c."isActive" AND c.id > $1 AND l."partnerId" <> ALL($3::int[])
     ORDER BY c.id LIMIT $2`;

// The one-time fill of what the stream hook does: same writer, bounded batches, each closure commits on its own.
@Injectable()
export class PartnerInactiveLinksSweepService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly inactive: PartnerInactiveLinksService,
    ) {}

    async run(
        ctx: RequestContext,
        options: {
            dryRun: boolean;
            afterCounterpartyId?: number;
            via?: string;
            excludePartnerIds?: number[];
        },
        batchSize = SWEEP_BATCH,
        maxBatches = SWEEP_MAX_BATCHES,
    ): Promise<InactiveLinksSweepResult> {
        await this.scopes.assertWholeCompany(ctx);
        const result: InactiveLinksSweepResult = {
            dryRun: options.dryRun,
            scanned: 0,
            closed: 0,
            changedMeanwhile: 0,
            partners: 0,
            partnersWithoutActiveCounterparty: 0,
            batches: 0,
            hasMore: false,
            nextAfterCounterpartyId: null,
            sample: [],
            counterpartyIds: [],
        };
        const partners = new Set<number>();
        const emptied = new Set<number>();
        const exclude = options.excludePartnerIds ?? [];
        let cursor = options.afterCounterpartyId ?? 0;
        while (result.batches < maxBatches) {
            const rows = await ctxQuery<
                Array<{ counterpartyId: number; partnerId: number; noActive: boolean }>
            >(this.connection, ctx, NEXT, [cursor, batchSize, exclude]);
            if (rows.length === 0) break;
            result.batches += 1;
            result.scanned += rows.length;
            cursor = rows[rows.length - 1].counterpartyId;
            for (const row of rows) {
                result.counterpartyIds.push(row.counterpartyId);
                partners.add(row.partnerId);
                if (row.noActive) emptied.add(row.partnerId);
                if (result.sample.length < SAMPLE)
                    result.sample.push({
                        counterpartyId: row.counterpartyId,
                        partnerId: row.partnerId,
                    });
                if (options.dryRun) continue;
                const closed = await this.inactive.closeIfInactive(
                    ctx,
                    row.counterpartyId,
                    `${INACTIVE_LINK_REASON}-sweep${options.via ? ` (${options.via})` : ''}`,
                );
                if (closed) result.closed += 1;
                else result.changedMeanwhile += 1;
            }
            if (rows.length < batchSize) break;
        }
        result.partners = partners.size;
        result.partnersWithoutActiveCounterparty = emptied.size;
        const more = await ctxQuery<Array<{ id: number }>>(this.connection, ctx, NEXT, [
            cursor,
            1,
            exclude,
        ]);
        result.hasMore = more.length > 0;
        result.nextAfterCounterpartyId = result.hasMore ? cursor : null;
        return result;
    }
}
