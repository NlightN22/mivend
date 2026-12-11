import { describe, expect, it } from 'vitest';

import { worstState, type StateCounts } from '../../commitment-rollup';

const counts = (over: Partial<StateCounts>): StateCounts => ({
    grace: 0,
    onTrack: 0,
    behind: 0,
    critical: 0,
    unreachable: 0,
    unknown: 0,
    ...over,
});

describe('worstState', () => {
    it.each([
        [{ critical: 1, behind: 2, unknown: 1, onTrack: 3, grace: 1 }, 'CRITICAL'],
        [{ behind: 1, unknown: 1, onTrack: 3, grace: 1 }, 'BEHIND'],
        [{ unknown: 1, onTrack: 3, grace: 1 }, 'UNKNOWN'],
        [{ unknown: 1 }, 'UNKNOWN'],
        [{ onTrack: 2, grace: 1 }, 'ON_TRACK'],
        [{ grace: 2 }, 'GRACE'],
    ] as const)('%j is %s', (input, expected) => {
        expect(worstState(counts(input))).toBe(expected);
    });

    it('never reads unknown data as on track', () => {
        for (const onTrack of [0, 1, 5]) {
            expect(worstState(counts({ onTrack, unknown: 1 }))).not.toBe('ON_TRACK');
        }
    });

    it('does not let the unreachable flag change the state it already has', () => {
        expect(worstState(counts({ onTrack: 1, unreachable: 1 }))).toBe('ON_TRACK');
    });
});
