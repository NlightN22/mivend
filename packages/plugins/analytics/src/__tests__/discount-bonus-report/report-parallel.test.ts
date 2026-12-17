import { describe, expect, it } from 'vitest';

import { runBounded } from '../../discount-bonus-report/report-parallel';

describe('runBounded', () => {
    it('starts no further call after the first failure', async () => {
        const started: number[] = [];
        const run = async (n: number): Promise<number> => {
            started.push(n);
            await new Promise(resolve => setTimeout(resolve, 5));
            if (n === 1) throw new Error('boom');
            return n;
        };
        await expect(runBounded([1, 2, 3, 4, 5, 6], 2, run)).rejects.toThrow('boom');
        expect(started.length).toBeLessThanOrEqual(2 + 1);
        expect(started).not.toContain(6);
    });

    it('keeps the order of the answers', async () => {
        expect(await runBounded([1, 2, 3], 2, async n => n * 2)).toEqual([2, 4, 6]);
    });
});
