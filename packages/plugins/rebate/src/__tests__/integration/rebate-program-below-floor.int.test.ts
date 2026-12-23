import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
    code,
    ctx,
    input,
    programs,
    reads,
    resetProgramHarness,
    startProgramHarness,
} from './rebate-program-harness';

// Real Postgres: the below-the-floor attribute and the funding shares of a program (#529); information only.
beforeAll(() => startProgramHarness('rebate_program_floor'));
afterAll(() => import('./rebate-program-harness').then(m => m.stopProgramHarness()));
beforeEach(resetProgramHarness);

describe('a program below the floor setting and funding', () => {
    it('defaults to not allowed with no funding stated', async () => {
        const uuid = await programs.saveDraft(ctx, input(), 7);
        expect(await reads.program(ctx, uuid)).toMatchObject({
            belowFloorAllowed: false,
            fundingOwnPercent: null,
            fundingSupplierPercent: null,
        });
    });

    it('stores the attribute and the shares and changes them in the draft', async () => {
        const uuid = await programs.saveDraft(
            ctx,
            input({ belowFloorAllowed: true, fundingOwnPercent: 40, fundingSupplierPercent: 60 }),
            7,
        );
        expect(await reads.program(ctx, uuid)).toMatchObject({
            belowFloorAllowed: true,
            fundingOwnPercent: 40,
            fundingSupplierPercent: 60,
        });
        await programs.saveDraft(ctx, input({ uuid, belowFloorAllowed: false }), 7);
        expect(await reads.program(ctx, uuid)).toMatchObject({
            belowFloorAllowed: false,
            fundingOwnPercent: null,
        });
    });

    it.each([
        [{ fundingOwnPercent: 120 }],
        [{ fundingOwnPercent: 30, fundingSupplierPercent: 30 }],
    ])('refuses shares that are out of range or do not make the whole: %j', async shares => {
        expect(await code(programs.saveDraft(ctx, input(shares), 7))).toBe('INVALID');
    });
});
