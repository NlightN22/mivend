import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStageTimer, formatStages } from '../../stage-timer';

afterEach(() => vi.restoreAllMocks());

describe('stage timer', () => {
    it('logs each stage with calls and ms once the total passes the threshold', async () => {
        const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
        let clock = 0;
        const timer = createStageTimer(500, () => clock);
        await timer.time('searchService', async () => {
            clock += 700;
        });
        await timer.time('productLookup', async () => {
            clock += 100;
        });
        timer.report('search');
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0][0])).toBe(
            'search took 800 ms: searchService 1x 700 ms, productLookup 1x 100 ms',
        );
    });

    it('stays silent below the threshold and still records a failed stage', async () => {
        const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
        const timer = createStageTimer(500, () => 0);
        await expect(timer.time('x', () => Promise.reject(new Error('boom')))).rejects.toThrow(
            'boom',
        );
        timer.report('search');
        expect(warn).not.toHaveBeenCalled();
    });

    it('sums repeated calls of one stage', () => {
        const text = formatStages('search', 10, new Map([['a', { calls: 2, ms: 3.4 }]]));
        expect(text).toBe('search took 10 ms: a 2x 3 ms');
    });
});
