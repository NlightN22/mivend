import { Injectable } from '@nestjs/common';
import { Logger, RequestContext, TransactionalConnection } from '@vendure/core';
import { MAX_UNIT_IDS } from '@mivend/plugin-analytics';
import { ctxQuery } from 'shared';

import { todayIso } from '../date-today';
import { LifecycleApplyService } from './lifecycle-apply.service';
import { LifecycleFactsService } from './lifecycle-facts.service';
import { LifecycleMethodService } from './lifecycle-method.service';

const loggerCtx = 'PartnerLifecycle';
const PARTNERS_PER_PAGE = 100;
const IDS_PER_BATCH = 10_000;

export interface RefreshResult {
    outcome: 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';
    partners: number;
    changed: number;
    skippedTooLarge: number;
}

interface PartnerIds {
    partnerId: number;
    erpIds: string[];
}

// Walks the partners by id in pages, asks the analytics service outside any transaction, then applies each batch under locks; a failed fact call writes nothing for the batch.
@Injectable()
export class LifecycleRefreshService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly methods: LifecycleMethodService,
        private readonly facts: LifecycleFactsService,
        private readonly apply: LifecycleApplyService,
    ) {}

    async run(ctx: RequestContext, now: Date = new Date()): Promise<RefreshResult> {
        const method = await this.methods.current(ctx);
        const today = todayIso(now);
        const result: RefreshResult = {
            outcome: 'OK',
            partners: 0,
            changed: 0,
            skippedTooLarge: 0,
        };
        let after = 0;
        for (;;) {
            const page = await this.page(ctx, after);
            if (page.length === 0) return result;
            after = page[page.length - 1].partnerId;
            const fits = page.filter(p => p.erpIds.length <= MAX_UNIT_IDS);
            result.skippedTooLarge += page.length - fits.length;
            for (const batch of batches(fits)) {
                const answer = await this.facts.forPartners(
                    new Map(batch.map(p => [p.partnerId, p.erpIds])),
                    method,
                    today,
                    now,
                );
                if (answer.outcome !== 'OK') {
                    Logger.warn(`Lifecycle refresh stopped: ${answer.outcome}`, loggerCtx);
                    return { ...result, outcome: answer.outcome };
                }
                const applied = await this.apply.apply(
                    ctx,
                    { ...method, id: Number(method.id) },
                    answer.facts,
                    today,
                    now,
                );
                result.partners += batch.length;
                result.changed += applied.changed;
            }
        }
    }

    private async page(ctx: RequestContext, after: number): Promise<PartnerIds[]> {
        const rows = await ctxQuery<Array<{ id: number; erpIds: string[] }>>(
            this.connection,
            ctx,
            `SELECT p."id", array_agg(c."erpId" ORDER BY c."id") AS "erpIds"
            FROM "partner" p
            JOIN "partner_counterparty" l ON l."partnerId" = p."id" AND l."validTo" IS NULL
            JOIN "counterparty" c ON c."id" = l."counterpartyId" AND c."erpId" <> ''
            WHERE p."retiredIntoPartnerId" IS NULL AND p."id" > $1
            GROUP BY p."id" ORDER BY p."id" LIMIT ${PARTNERS_PER_PAGE}`,
            [after],
        );
        return rows.map(row => ({ partnerId: Number(row.id), erpIds: row.erpIds }));
    }
}

function* batches(partners: PartnerIds[]): Generator<PartnerIds[]> {
    let batch: PartnerIds[] = [];
    let size = 0;
    for (const partner of partners) {
        if (batch.length && size + partner.erpIds.length > IDS_PER_BATCH) {
            yield batch;
            batch = [];
            size = 0;
        }
        batch.push(partner);
        size += partner.erpIds.length;
    }
    if (batch.length) yield batch;
}
