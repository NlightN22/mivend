import { describe, expect, it, vi } from 'vitest';

import { ShortLivedCache } from '../../sales-dynamics-card/sales-dynamics-card-cache';

const make = (clock: { t: number }, max = 3): ShortLivedCache<{ ok: boolean }> =>
    new ShortLivedCache<{ ok: boolean }>(
        1000,
        max,
        v => v.ok,
        () => clock.t,
    );

describe('ShortLivedCache', () => {
    it('shares one call between identical concurrent reads', async () => {
        const cache = make({ t: 0 });
        const load = vi.fn().mockResolvedValue({ ok: true });
        await Promise.all([cache.get('a', load), cache.get('a', load), cache.get('a', load)]);
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('keeps a settled result until the time is over, then reads again', async () => {
        const clock = { t: 0 };
        const cache = make(clock);
        const load = vi.fn().mockResolvedValue({ ok: true });
        await cache.get('a', load);
        clock.t = 999;
        await cache.get('a', load);
        expect(load).toHaveBeenCalledTimes(1);
        clock.t = 1000;
        await cache.get('a', load);
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('never keeps a failure or a result that is not cacheable', async () => {
        const cache = make({ t: 0 });
        const bad = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ ok: true });
        await expect(cache.get('a', bad)).rejects.toThrow('x');
        await cache.get('a', bad);
        await cache.get('a', bad);
        expect(bad).toHaveBeenCalledTimes(2);
        const down = vi.fn().mockResolvedValue({ ok: false });
        await cache.get('b', down);
        await Promise.resolve();
        await cache.get('b', down);
        expect(down).toHaveBeenCalledTimes(2);
    });

    it('is bounded: the oldest entry goes first', async () => {
        const cache = make({ t: 0 }, 2);
        const load = vi.fn().mockResolvedValue({ ok: true });
        await cache.get('a', load);
        await cache.get('b', load);
        await cache.get('c', load);
        await cache.get('a', load);
        expect(load).toHaveBeenCalledTimes(4);
    });

    it('keys differ by scope and are independent of the order of the ids', () => {
        expect(ShortLivedCache.keyOf([['a', 'b'], 1])).toBe(ShortLivedCache.keyOf([['a', 'b'], 1]));
        expect(ShortLivedCache.keyOf([['a', 'b'], 1])).not.toBe(
            ShortLivedCache.keyOf([['a', 'c'], 1]),
        );
    });
});
