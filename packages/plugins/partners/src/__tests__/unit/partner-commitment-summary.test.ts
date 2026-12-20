import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type {
    CommitmentShortfallSummary,
    CommitmentShortfallSummaryService,
} from '@mivend/plugin-commitment-tracking';
import { describe, expect, it, vi } from 'vitest';

import { rollUpPartner } from '../../partner-commitment-rollup';
import {
    COUNTERPARTY_BATCH,
    PartnerCommitmentSummaryService,
} from '../../partner-commitment-summary.service';
import type { PartnerReadService } from '../../partner-read.service';

const none = { grace: 0, onTrack: 0, behind: 0, critical: 0, unreachable: 0, unknown: 0 };

function row(
    counterpartyId: number,
    patch: Partial<Omit<CommitmentShortfallSummary, 'counts'>> & {
        counts?: Partial<typeof none>;
    } = {},
): CommitmentShortfallSummary {
    return {
        counterpartyId: String(counterpartyId),
        worstState: 'ON_TRACK',
        worstRatio: '1.2',
        evaluatedAt: new Date('2026-12-10T05:30:00Z'),
        hasLeftOut: false,
        ...patch,
        counts: { ...none, onTrack: 1, ...patch.counts },
    };
}

function byId(...rows: CommitmentShortfallSummary[]): Map<string, CommitmentShortfallSummary> {
    return new Map(rows.map(r => [r.counterpartyId, r]));
}

describe('rollUpPartner', () => {
    it('is absent when no visible counterparty has a live commitment', () => {
        expect(rollUpPartner(1, ['1', '2'], 2, byId(row(9)))).toBeNull();
    });

    it('lets the worst counterparty win and sums the counts', () => {
        const rolled = rollUpPartner(
            1,
            ['1', '2', '3'],
            3,
            byId(
                row(1),
                row(2, { worstState: 'CRITICAL', counts: { onTrack: 0, critical: 2 } }),
                row(3, { worstState: 'BEHIND', counts: { onTrack: 0, behind: 1 } }),
            ),
        )!;
        expect(rolled.worstState).toBe('CRITICAL');
        expect(rolled.worstCounterpartyId).toBe('2');
        expect(rolled.counts).toMatchObject({ onTrack: 1, critical: 2, behind: 1 });
    });

    it('never shows unknown as on track', () => {
        const rolled = rollUpPartner(
            1,
            ['1', '2'],
            2,
            byId(
                row(1),
                row(2, {
                    worstState: 'UNKNOWN',
                    counts: { onTrack: 0, unknown: 1 },
                    worstRatio: null,
                }),
            ),
        )!;
        expect(rolled.worstState).toBe('UNKNOWN');
        expect(rolled.worstCounterpartyId).toBe('2');
    });

    it('takes the lowest ratio and ignores a missing one', () => {
        const rolled = rollUpPartner(
            1,
            ['1', '2', '3'],
            3,
            byId(
                row(1, { worstRatio: '0.9' }),
                row(2, { worstRatio: '0.25' }),
                row(3, { worstRatio: null }),
            ),
        )!;
        expect(rolled.worstRatio).toBe('0.25');
        expect(
            rollUpPartner(1, ['1'], 1, byId(row(1, { worstRatio: null })))!.worstRatio,
        ).toBeNull();
    });

    it('takes the oldest evaluation', () => {
        const rolled = rollUpPartner(
            1,
            ['1', '2', '3'],
            3,
            byId(
                row(1, { evaluatedAt: new Date('2026-12-10T05:30:00Z') }),
                row(2, { evaluatedAt: new Date('2026-12-01T05:30:00Z') }),
                row(3, { evaluatedAt: null }),
            ),
        )!;
        expect(rolled.evaluatedAt).toEqual(new Date('2026-12-01T05:30:00Z'));
    });

    it('reports coverage and marks a partially visible partner', () => {
        const rolled = rollUpPartner(1, ['1', '2', '3'], 5, byId(row(1), row(2)))!;
        expect(rolled).toMatchObject({
            counterpartiesWithCommitments: 2,
            counterpartiesVisible: 3,
            partiallyVisible: true,
        });
        expect(rollUpPartner(1, ['1'], 1, byId(row(1)))!.partiallyVisible).toBe(false);
    });
});

describe('PartnerCommitmentSummaryService', () => {
    const ctx = {} as RequestContext;

    function build(
        counterparties: number,
        partners = [1],
    ): { service: PartnerCommitmentSummaryService; summarize: ReturnType<typeof vi.fn> } {
        const links = Array.from({ length: counterparties }, (_, i) => ({
            partnerId: 1,
            counterpartyId: i + 1,
        }));
        const summarize = vi.fn(async (_c: RequestContext, ids: readonly string[]) =>
            ids.map(id => row(Number(id))),
        );
        const connection = {
            getRepository: () => ({
                query: async () => [{ partnerId: 1, total: String(counterparties) }],
            }),
        } as unknown as TransactionalConnection;
        const read = {
            visibleIds: async () => partners,
            visibleLinks: async (_c: unknown, ids: number[]) => (ids.length ? links : []),
        } as unknown as PartnerReadService;
        const service = new PartnerCommitmentSummaryService(connection, read, {
            summarize,
        } as unknown as CommitmentShortfallSummaryService);
        return { service, summarize };
    }

    it('asks the counterparty summary in batches of at most 200', async () => {
        const { service, summarize } = build(COUNTERPARTY_BATCH * 2 + 1);
        const [summary] = await service.summarize(ctx, [1]);
        expect(summarize.mock.calls.map(call => call[1].length)).toEqual([200, 200, 1]);
        expect(summary.counterpartiesWithCommitments).toBe(401);
    });

    it('refuses more than 50 partners', async () => {
        const { service } = build(1);
        const ids = Array.from({ length: 51 }, (_, i) => i + 1);
        await expect(service.summarize(ctx, ids)).rejects.toMatchObject({
            extensions: { code: 'QUERY_TOO_LARGE' },
        });
    });

    it('returns nothing for partners outside the caller scope', async () => {
        const { service, summarize } = build(3, []);
        expect(await service.summarize(ctx, [1])).toEqual([]);
        expect(summarize).not.toHaveBeenCalled();
    });
});
