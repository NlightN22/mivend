import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    CommitmentShortfallSummaryService,
    type CommitmentShortfallSummary,
} from '@mivend/plugin-commitment-tracking';
import { QueryTooLargeError, ctxQueryBounded } from 'shared';

import { rollUpPartner } from './partner-commitment-rollup';
import { PartnerReadService } from './partner-read.service';
import type { PartnerCommitmentSummaryDto } from './types';

export const PARTNER_SUMMARY_MAX_IDS = 50;
export const COUNTERPARTY_BATCH = 200;

// Commitment lag of a partner is the roll-up of its visible open counterparties; hidden ones stay out.
@Injectable()
export class PartnerCommitmentSummaryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly summaries: CommitmentShortfallSummaryService,
    ) {}

    async summarize(
        ctx: RequestContext,
        partnerIds: readonly number[],
    ): Promise<PartnerCommitmentSummaryDto[]> {
        const asked = [...new Set(partnerIds)];
        if (asked.length > PARTNER_SUMMARY_MAX_IDS)
            throw new QueryTooLargeError(PARTNER_SUMMARY_MAX_IDS);
        const visible = await this.partners.visibleIds(ctx, asked);
        const links = await this.partners.visibleLinks(ctx, visible);
        if (links.length === 0) return [];
        const bySummary = await this.read(ctx, [
            ...new Set(links.map(l => String(l.counterpartyId))),
        ]);
        const open = await this.openLinkCounts(ctx, visible);
        return visible.flatMap(partnerId => {
            const own = links
                .filter(l => l.partnerId === partnerId)
                .map(l => String(l.counterpartyId));
            return rollUpPartner(partnerId, own, open.get(partnerId) ?? 0, bySummary) ?? [];
        });
    }

    private async read(
        ctx: RequestContext,
        counterpartyIds: string[],
    ): Promise<Map<string, CommitmentShortfallSummary>> {
        const found = new Map<string, CommitmentShortfallSummary>();
        for (let from = 0; from < counterpartyIds.length; from += COUNTERPARTY_BATCH) {
            const batch = counterpartyIds.slice(from, from + COUNTERPARTY_BATCH);
            for (const row of await this.summaries.summarize(ctx, batch)) {
                found.set(row.counterpartyId, row);
            }
        }
        return found;
    }

    private async openLinkCounts(
        ctx: RequestContext,
        partnerIds: readonly number[],
    ): Promise<Map<number, number>> {
        const rows = await ctxQueryBounded<{ partnerId: number; total: string }>(
            this.connection,
            ctx,
            `SELECT "partnerId", count(*) AS total FROM partner_counterparty
             WHERE "validTo" IS NULL AND "partnerId" = ANY($1::int[]) GROUP BY "partnerId"`,
            [partnerIds],
            PARTNER_SUMMARY_MAX_IDS,
        );
        return new Map(rows.map(row => [Number(row.partnerId), Number(row.total)]));
    }
}
