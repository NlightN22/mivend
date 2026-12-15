import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
    PARTNER_A,
    PARTNER_B,
    activeProgram,
    code,
    ctx,
    db,
    input,
    join,
    joins,
    programs,
    reads,
    resetProgramHarness,
    setTurnover,
    startProgramHarness,
    status,
    stopProgramHarness,
} from './rebate-program-harness';

// Real Postgres: program draft and lifecycle, and progress of a participation.

beforeAll(() => startProgramHarness('rebate_program_svc'));
afterAll(stopProgramHarness);
beforeEach(resetProgramHarness);

describe('RebateProgramService on real Postgres', () => {
    it('creates a numbered draft, edits it in place and refuses stale and non-draft edits', async () => {
        const uuid = await programs.saveDraft(ctx, input(), 7);
        await programs.saveDraft(ctx, input({ uuid, goalAmount: 900 }), 7);
        const program = await reads.program(ctx, uuid);
        expect(program).toMatchObject({ goalAmount: 900, status: 'draft', limitProgram: null });
        expect(String(program?.number)).toMatch(/^200\d{7}$/);
        expect(await code(programs.saveDraft(ctx, input({ uuid, expectedVersion: 9 }), 1))).toBe(
            'STALE',
        );
        await db.query(`UPDATE rebate_program SET status = 'active'`);
        expect(await code(programs.saveDraft(ctx, input({ uuid }), 1))).toBe('NOT_EDITABLE');
    });

    it('refuses an invalid draft and an agreement template', async () => {
        expect(await code(programs.saveDraft(ctx, input({ budgetPolicy: 'x' }), 1))).toBe(
            'INVALID',
        );
        await db.query(
            `UPDATE rebate_template SET definition = '{"metrics":["turnover"],"intervals":["quarter"]}'`,
        );
        expect(await code(programs.saveDraft(ctx, input(), 1))).toBe('TEMPLATE_UNAVAILABLE');
    });

    it('never activates a draft or a program in approval from the API', async () => {
        const uuid = await programs.saveDraft(ctx, input(), 1);
        expect(await code(programs.resume(ctx, uuid))).toBe('BAD_TRANSITION');
        await db.query(`UPDATE rebate_program SET status = 'approval'`);
        expect(await code(programs.resume(ctx, uuid))).toBe('BAD_TRANSITION');
        expect(await code(programs.saveDraft(ctx, input({ uuid }), 1))).toBe('NOT_EDITABLE');
        expect(await status(uuid)).toBe('approval');
    });

    it('suspends, resumes and ends a running program; ended stays ended', async () => {
        const uuid = await activeProgram();
        await programs.transition(ctx, uuid, 'suspended');
        const resumed = await Promise.all([
            code(programs.resume(ctx, uuid)),
            code(programs.resume(ctx, uuid)),
        ]);
        expect(resumed.sort()).toEqual(['BAD_TRANSITION', 'ok']);
        expect(await status(uuid)).toBe('active');
        await programs.transition(ctx, uuid, 'ended');
        expect(await code(programs.resume(ctx, uuid))).toBe('BAD_TRANSITION');
    });
});

describe('RebateProgramReadService progress', () => {
    it('keeps an unknown fact null and reuses the scale for a known one', async () => {
        const uuid = await activeProgram();
        await join(uuid);
        expect(await reads.progress(ctx, uuid, PARTNER_A)).toBeNull();
        setTurnover({ amount: 250, dataDate: new Date('2027-02-01T00:00:00Z') });
        expect(await reads.progress(ctx, uuid, PARTNER_A)).toMatchObject({
            ratePercent: 2,
            currentStep: 0,
            nextThreshold: 500,
            missingToNext: 250,
            goalPercent: 25,
            factBase: 250,
        });
        expect(await reads.progress(ctx, uuid, PARTNER_B)).toBeNull();
    });

    it('lists programs and participants within the take bound', async () => {
        const uuid = await activeProgram();
        await join(uuid);
        expect((await reads.programs(ctx, 1)).length).toBe(1);
        expect(await reads.participants(ctx, uuid, 0)).toEqual([]);
        const [row] = await reads.participants(ctx, uuid, 10);
        expect([row.partnerId, row.partnerName]).toEqual(['1', 'Partner A']);
    });

    it('refuses to join a program whose period is over and checks the exit date', async () => {
        const over = await activeProgram({
            periodFrom: '2020-01-01',
            periodTo: '2020-12-31',
            basePeriodFrom: null,
            basePeriodTo: null,
        });
        expect(await code(join(over))).toBe('PROGRAM_ENDED');
        const uuid = await activeProgram();
        await join(uuid);
        expect(await code(joins.exit(ctx, uuid, PARTNER_A, '2000-01-01'))).toBe('INVALID');
        expect(await code(joins.exit(ctx, uuid, PARTNER_A, '2999-01-01'))).toBe('INVALID');
    });
});
