import { describe, expect, it } from 'vitest';
import {
    nearPairLimit,
    oldestCheck,
    refreshProblemKey,
    refreshProblems,
    type ControlRefreshState,
} from '../../api/territoryProductPass';

const state = (channelId: string, status: string, checkedAt: string): ControlRefreshState => ({
    channelId,
    channelName: channelId,
    status,
    checkedAt,
    changedAt: null,
    changedProducts: 0,
});

describe('background pass of product coverage', () => {
    it('warns only about channels whose last update did not go through', () => {
        const states = [state('1', 'ok', '2026-01-02'), state('2', 'over_limit', '2026-01-01')];
        expect(refreshProblems(states).map(s => s.channelId)).toEqual(['2']);
        expect(oldestCheck(states)).toBe('2026-01-01');
        expect(oldestCheck([])).toBeNull();
    });

    it('treats an unknown status as a failure', () => {
        expect(refreshProblemKey('over_limit')).toBe('over_limit');
        expect(refreshProblemKey('new_code')).toBe('failed');
    });

    it('marks the largest territory from four fifths of the limit', () => {
        const size = { pairsLimit: 100 } as Parameters<typeof nearPairLimit>[0];
        expect(nearPairLimit({ ...size, largestPairs: 79 })).toBe(false);
        expect(nearPairLimit({ ...size, largestPairs: 80 })).toBe(true);
    });
});
