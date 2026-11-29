import { describe, expect, it } from 'vitest';

import { mapLimit } from '../../map-limit';

describe('mapLimit', () => {
    it('keeps the order of the results and never runs more than the limit at once', async () => {
        let running = 0;
        let peak = 0;
        const tasks = Array.from({ length: 9 }, (_, i) => async (): Promise<number> => {
            running += 1;
            peak = Math.max(peak, running);
            await new Promise(resolve => setTimeout(resolve, 5));
            running -= 1;
            return i;
        });
        expect(await mapLimit(tasks, 3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
        expect(peak).toBe(3);
    });

    it('rejects with the first failure', async () => {
        await expect(
            mapLimit([async () => 1, async () => Promise.reject(new Error('boom'))], 2),
        ).rejects.toThrow('boom');
    });
});
