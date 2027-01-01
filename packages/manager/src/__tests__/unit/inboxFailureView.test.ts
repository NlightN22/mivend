import { describe, expect, it } from 'vitest';
import { failureAgeDays, sortByLastAttempt, toSummaryRows } from '../../utils/inboxFailureView';

const NOW = new Date('2027-01-01T12:00:00Z').getTime();

describe('failureAgeDays', () => {
    it('counts whole days since the first failure', () => {
        expect(failureAgeDays('2026-12-29T12:00:00Z', NOW)).toBe(3);
        expect(failureAgeDays('2026-10-09T12:00:00Z', NOW)).toBe(84);
    });

    it('is zero for a failure of today and never negative', () => {
        expect(failureAgeDays('2027-01-01T08:00:00Z', NOW)).toBe(0);
        expect(failureAgeDays('2027-01-02T08:00:00Z', NOW)).toBe(0);
    });

    it('is null when the first failure is unknown', () => {
        expect(failureAgeDays(null, NOW)).toBeNull();
    });
});

describe('sortByLastAttempt', () => {
    it('orders newest last attempt first without mutating the input', () => {
        const events = [
            { id: '1', updatedAt: '2026-10-01T00:00:00Z' },
            { id: '2', updatedAt: '2027-01-01T00:00:00Z' },
            { id: '3', updatedAt: '2026-12-01T00:00:00Z' },
        ] as Parameters<typeof sortByLastAttempt>[0];

        expect(sortByLastAttempt(events).map(e => e.id)).toEqual(['2', '3', '1']);
        expect(events.map(e => e.id)).toEqual(['1', '2', '3']);
    });
});

describe('toSummaryRows', () => {
    it('adds the age of the oldest failure and keeps an unknown one null', () => {
        const rows = toSummaryRows(
            [
                { stream: 'product', failedCount: 12833, oldestFailedAt: '2026-10-09T12:00:00Z' },
                { stream: 'bank', failedCount: 2, oldestFailedAt: null },
            ],
            NOW,
        );

        expect(rows).toEqual([
            {
                stream: 'product',
                failedCount: 12833,
                oldestFailedAt: '2026-10-09T12:00:00Z',
                oldestAgeDays: 84,
            },
            { stream: 'bank', failedCount: 2, oldestFailedAt: null, oldestAgeDays: null },
        ]);
    });
});
