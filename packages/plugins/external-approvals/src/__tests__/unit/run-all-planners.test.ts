import { describe, expect, it, vi } from 'vitest';

import { runAllPlanners } from '../../equipment-shortfall/run-all-planners';

describe('runAllPlanners', () => {
    it('runs the second planner when the first throws and then rejects', async () => {
        const second = vi.fn().mockResolvedValue({ queued: 1 });
        await expect(
            runAllPlanners({
                commitments: () => Promise.reject(new Error('boom')),
                equipment: second,
            }),
        ).rejects.toThrow('commitments: boom');
        expect(second).toHaveBeenCalledOnce();
    });

    it('returns every result when nothing fails', async () => {
        await expect(runAllPlanners({ a: async () => 1, b: async () => 2 })).resolves.toEqual({
            a: 1,
            b: 2,
        });
    });
});
