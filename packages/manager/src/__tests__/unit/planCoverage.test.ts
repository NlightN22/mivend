import { describe, expect, it } from 'vitest';
import { planStateCounts, planStateOptions } from '../../api/planCoverage';

const summary = {
    territories: 7,
    planned: 4,
    noPlan: 2,
    cancelled: 1,
    withoutAssignee: 3,
    territoriesOutside: 2,
    outsidePartners: 5,
    hiddenPartners: 0,
    outsidePairs: 0,
    hiddenPartners: 0,
};

describe('plan coverage chips', () => {
    it('counts every chip from the summary', () => {
        expect(planStateCounts(summary)).toEqual({
            all: 7,
            withoutPlan: 3,
            withoutAssignee: 3,
            outside: 2,
        });
    });

    it('filters the list by the chip on the server', () => {
        const query = {
            search: ' ',
            conditions: [],
            columns: [],
            sort: { field: 'members', dir: 'DESC' as const },
            take: 10,
            skip: 0,
        };
        expect(planStateOptions(query, 'withoutPlan').filter).toEqual({
            _and: [{}, { planState: { in: ['noPlan', 'cancelled'] } }],
        });
        expect(planStateOptions(query, 'all').filter).toEqual({ _and: [{}] });
    });
});
