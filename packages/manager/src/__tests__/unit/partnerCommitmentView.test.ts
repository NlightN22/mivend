import { describe, expect, it } from 'vitest';

import type { PartnerCommitmentSummary } from '../../api/partnerCommitments';
import { partnerCommitmentView } from '../../utils/partnerCommitmentView';

const summary = (over: Partial<PartnerCommitmentSummary>): PartnerCommitmentSummary => ({
    partnerId: '1',
    worstCounterpartyId: '5',
    worstState: 'BEHIND',
    worstRatio: '0.6250',
    counts: { grace: 0, onTrack: 2, behind: 1, critical: 0, unreachable: 1, unknown: 0 },
    evaluatedAt: '2026-12-10T05:30:00.000Z',
    hasLeftOut: false,
    counterpartiesWithCommitments: 3,
    counterpartiesVisible: 3,
    partiallyVisible: false,
    ...over,
});

describe('partnerCommitmentView', () => {
    it('shows the worst state with the percent and only the non-empty counts, worst first', () => {
        const view = partnerCommitmentView(summary({}));
        expect(view).toMatchObject({
            key: 'BEHIND',
            variant: 'warning',
            percent: 63,
            unreachable: 1,
        });
        expect(view.counts).toEqual([
            { key: 'BEHIND', n: 1 },
            { key: 'ON_TRACK', n: 2 },
        ]);
    });

    it('reads UNKNOWN as no data, never as on plan', () => {
        const view = partnerCommitmentView(
            summary({
                worstState: 'UNKNOWN',
                worstRatio: null,
                counts: {
                    grace: 0,
                    onTrack: 0,
                    behind: 0,
                    critical: 0,
                    unreachable: 0,
                    unknown: 2,
                },
            }),
        );
        expect(view).toMatchObject({ key: 'NO_DATA', variant: 'neutral', percent: null });
    });

    it('treats an unexpected state as no data', () => {
        expect(partnerCommitmentView(summary({ worstState: 'SOMETHING' })).key).toBe('NO_DATA');
    });

    it('carries the partial flag and the oldest evaluation', () => {
        const view = partnerCommitmentView(summary({ partiallyVisible: true }));
        expect(view.partial).toBe(true);
        expect(view.evaluatedAt).toBe('2026-12-10T05:30:00.000Z');
    });
});
