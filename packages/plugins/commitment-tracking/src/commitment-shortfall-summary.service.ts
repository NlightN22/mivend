import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService, localIsoDay } from '@mivend/plugin-counterparty';
import { QueryTooLargeError, ctxQueryBounded } from 'shared';

import { worstState, type StateCounts, type SummaryState } from './commitment-rollup';

export const SUMMARY_MAX_IDS = 200;

export interface CommitmentShortfallSummary {
    counterpartyId: string;
    worstState: SummaryState;
    worstRatio: string | null;
    counts: StateCounts;
    // The oldest evaluation among the counterparty's commitments; null when none was evaluated yet.
    evaluatedAt: Date | null;
    hasLeftOut: boolean;
}

interface Row {
    counterpartyId: string;
    grace: string;
    onTrack: string;
    behind: string;
    critical: string;
    unreachable: string;
    unknown: string;
    worstRatio: string | null;
    evaluatedAt: Date | null;
    hasLeftOut: boolean;
}

const JUDGED = `('ON_TRACK', 'BEHIND', 'CRITICAL')`;

// Only live commitments (active, non-terminated contract, active counterparty, period containing today) count.
const SUMMARY_SQL = `SELECT c."counterpartyId" AS "counterpartyId",
        count(*) FILTER (WHERE f.state = 'GRACE') AS grace,
        count(*) FILTER (WHERE f.state = 'ON_TRACK') AS "onTrack",
        count(*) FILTER (WHERE f.state = 'BEHIND') AS behind,
        count(*) FILTER (WHERE f.state = 'CRITICAL') AS critical,
        count(*) FILTER (WHERE f.unreachable AND f.state IN ${JUDGED}) AS unreachable,
        count(*) FILTER (WHERE f.id IS NULL OR f.state NOT IN ('GRACE', 'ON_TRACK', 'BEHIND', 'CRITICAL')) AS unknown,
        min(f.ratio) FILTER (WHERE f.state IN ${JUDGED}) AS "worstRatio",
        min(f."evaluatedAt") AS "evaluatedAt",
        count(f."leftOut") > 0 AS "hasLeftOut"
   FROM contract_commitment cc
   JOIN contract c ON c.id = cc."contractId" AND c."isActive"
   JOIN counterparty p ON p.id::text = c."counterpartyId" AND p."isActive"
   LEFT JOIN contract_commitment_fact f ON f."commitmentId" = cc.id
  WHERE cc."isActive" AND c."counterpartyId" = ANY($1::text[])
    AND COALESCE(cc."validFrom", c."validFrom") <= $2::date
    AND COALESCE(cc."validTo", c."validTo") >= $2::date
  GROUP BY c."counterpartyId"`;

@Injectable()
export class CommitmentShortfallSummaryService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    // One row per visible counterparty with a live commitment; a hidden or commitment-free one is absent.
    async summarize(
        ctx: RequestContext,
        counterpartyIds: readonly string[],
        now: Date = new Date(),
    ): Promise<CommitmentShortfallSummary[]> {
        const asked = [...new Set(counterpartyIds.map(String))];
        if (asked.length > SUMMARY_MAX_IDS) throw new QueryTooLargeError(SUMMARY_MAX_IDS);
        const visible = await this.counterparties.visibleIdsAmong(ctx, asked, true);
        if (visible.length === 0) return [];
        const rows = await ctxQueryBounded<Row>(
            this.connection,
            ctx,
            SUMMARY_SQL,
            [visible, localIsoDay(now)],
            SUMMARY_MAX_IDS,
        );
        return rows.map(toSummary);
    }
}

function toSummary(row: Row): CommitmentShortfallSummary {
    const counts: StateCounts = {
        grace: Number(row.grace),
        onTrack: Number(row.onTrack),
        behind: Number(row.behind),
        critical: Number(row.critical),
        unreachable: Number(row.unreachable),
        unknown: Number(row.unknown),
    };
    return {
        counterpartyId: row.counterpartyId,
        worstState: worstState(counts),
        worstRatio: row.worstRatio,
        counts,
        evaluatedAt: row.evaluatedAt,
        hasLeftOut: row.hasLeftOut,
    };
}
