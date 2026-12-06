import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import { withTeams } from '../../fading/fading-team-filter';

const ctx = {} as RequestContext;
const hierarchy = {
    team: async (_ctx: RequestContext, id: string) => ({
        administratorIds: id === '2' ? ['2', '4', '5'] : [id],
        erpIds: [],
    }),
};

describe('withTeams', () => {
    it('turns a chosen person into the person and the reporting team', async () => {
        const out = await withTeams(ctx, hierarchy, { assigneeId: { eq: '2' } });
        expect(out?.assigneeId).toEqual({ in: ['2', '4', '5'] });
    });

    it('expands an exclusion and a list the same way, keeping the other fields', async () => {
        const out = await withTeams(ctx, hierarchy, {
            territoryName: { contains: 'north' },
            assigneeId: { notIn: ['2', '9'] },
        });
        expect(out).toEqual({
            territoryName: { contains: 'north' },
            assigneeId: { notIn: ['2', '4', '5', '9'] },
        });
    });

    it('reaches a person inside _and and _or', async () => {
        const out = await withTeams(ctx, hierarchy, {
            _and: [{ assigneeId: { in: ['2'] } }, { _or: [{ assigneeId: { eq: '7' } }] }],
        });
        expect(out).toEqual({
            _and: [
                { assigneeId: { in: ['2', '4', '5'] } },
                { _or: [{ assigneeId: { in: ['7'] } }] },
            ],
        });
    });

    it('leaves a filter without a person alone', async () => {
        expect(await withTeams(ctx, hierarchy, undefined)).toBeUndefined();
        expect(await withTeams(ctx, hierarchy, { shortName: { in: ['a'] } })).toEqual({
            shortName: { in: ['a'] },
        });
    });
});
