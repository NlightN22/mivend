import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withinBudget } from '../../contract-limit/within-budget';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('withinBudget', () => {
    it('returns the answer that arrives in time', async () => {
        const onTimeout = vi.fn();
        await expect(withinBudget(Promise.resolve([1]), 100, onTimeout)).resolves.toEqual([1]);
        await vi.advanceTimersByTimeAsync(200);
        expect(onTimeout).not.toHaveBeenCalled();
    });

    it('gives up with null when the read is slower than the budget', async () => {
        const onTimeout = vi.fn();
        const result = withinBudget(new Promise<never>(() => undefined), 100, onTimeout);
        await vi.advanceTimersByTimeAsync(100);
        await expect(result).resolves.toBeNull();
        expect(onTimeout).toHaveBeenCalledOnce();
    });
});
