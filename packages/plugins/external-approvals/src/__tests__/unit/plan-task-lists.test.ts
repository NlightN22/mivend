import { describe, expect, it, vi } from 'vitest';

import { planTaskLists } from '../../territory-task/plan-task-lists';

const done = { recipients: 1, queued: 1 };

describe('the daily list pass', () => {
    it('plans the gain lists even when the unassigned lists fail, and still fails the run', async () => {
        const gains = { planAll: vi.fn(async () => done) };
        const unassigned = {
            planAll: async () => {
                throw new Error('unassigned failed');
            },
        };
        await expect(planTaskLists(unassigned, gains)).rejects.toThrow('unassigned failed');
        expect(gains.planAll).toHaveBeenCalledTimes(1);
    });

    it('returns both results', async () => {
        const planner = { planAll: async () => done };
        await expect(planTaskLists(planner, planner)).resolves.toEqual({
            unassigned: done,
            gains: done,
        });
    });
});
