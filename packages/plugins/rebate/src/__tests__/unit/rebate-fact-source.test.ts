import { describe, expect, it, vi } from 'vitest';

import { RebateFactPort } from '../../rebate-fact-source';
import type { RebateTurnoverFilter } from '../../rebate-turnover-filter';

const ctx = {} as never;
const owner = { kind: 'program' as const, uuid: 'p' };

function port(filter: RebateTurnoverFilter | 'outside' | null) {
    const turnover = vi.fn(async () => ({ amount: 1, dataDate: new Date() }));
    const facts = new RebateFactPort();
    facts.register({ turnover, boughtItems: async () => [] });
    facts.registerFilter({ filter: async () => filter, describe: vi.fn() });
    return { facts, turnover };
}

describe('RebateFactPort under a scope', () => {
    it.each([
        ['outside', true],
        [null, false],
    ] as const)('asks for no turnover when the filter is %s', async (filter, outside) => {
        const { facts, turnover } = port(filter);
        expect(await facts.turnover(ctx, 'x', 'RUB', 'a', 'b', owner)).toBeNull();
        expect(await facts.isOutsideScope(ctx, owner, 'x')).toBe(outside);
        expect(turnover).not.toHaveBeenCalled();
    });
});
