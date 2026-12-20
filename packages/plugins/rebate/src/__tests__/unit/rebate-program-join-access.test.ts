import { ForbiddenError } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { RebateProgramResolver } from '../../rebate-program.resolver';

// Joining, rejoining and exit reach only the partners of the caller's own hierarchy.
vi.mock('../../rebate-identity', () => ({ assertSeesPartners: () => undefined }));

describe('program membership of a partner outside the hierarchy', () => {
    it('is refused before anything is written', async () => {
        const joins = { join: vi.fn(), exit: vi.fn() };
        const visibility = { assertPartner: vi.fn().mockRejectedValue(new ForbiddenError()) };
        const resolver = Object.assign(Object.create(RebateProgramResolver.prototype), {
            joins,
            visibility,
        }) as RebateProgramResolver;
        const args = { programUuid: 'p', partnerUuid: 'x' };
        const ctx = {} as never;

        await expect(resolver.joinRebateProgram(ctx, args)).rejects.toThrow(ForbiddenError);
        await expect(resolver.exitRebateProgram(ctx, args)).rejects.toThrow(ForbiddenError);
        expect(joins.join).not.toHaveBeenCalled();
        expect(joins.exit).not.toHaveBeenCalled();
    });
});
