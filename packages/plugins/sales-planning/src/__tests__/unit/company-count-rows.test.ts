import { describe, expect, it } from 'vitest';

import { channelRows } from '../../company-count/company-count-rows';

const t = (territoryId: number, channelId: number) => ({
    territoryId,
    channelId,
    planId: territoryId,
    versionId: territoryId,
});
const base = {
    metric: 'base',
    metricName: 'Active base',
    names: new Map([
        [1, 'Retail'],
        [2, 'Wholesale'],
    ]),
};

describe('channelRows', () => {
    it('adds counts inside a channel and never across channels', () => {
        const out = channelRows({
            ...base,
            territories: [t(1, 1), t(2, 1), t(3, 2)],
            targets: new Map([
                ['base|1', 9],
                ['base|2', 4],
            ]),
            figures: new Map([
                [1, { fact: 5 }],
                [2, { fact: 2 }],
                [3, { fact: 1 }],
            ]),
        });
        expect(out.map(r => [r.channelName, r.target, r.fact])).toEqual([
            ['Retail', 9, 7],
            ['Wholesale', 4, 1],
        ]);
        expect(out).toHaveLength(2);
    });

    it('gives a reason instead of a partial sum or a zero', () => {
        const out = channelRows({
            ...base,
            territories: [t(1, 1), t(2, 1)],
            targets: new Map(),
            figures: new Map([
                [1, { fact: 5 }],
                [2, { reason: 'territory without plan' }],
            ]),
        });
        expect(out[0]).toMatchObject({
            fact: null,
            unavailableReason: 'territory without plan',
            target: 0,
        });
    });

    it('has no row for a channel without a territory', () => {
        expect(
            channelRows({ ...base, territories: [], targets: new Map(), figures: new Map() }),
        ).toEqual([]);
    });
});
