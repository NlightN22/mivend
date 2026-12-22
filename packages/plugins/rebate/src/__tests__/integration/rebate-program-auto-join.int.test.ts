import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestConnection } from 'shared';

import {
    RebateProgramAutoJoinService,
    type AutoJoinResult,
} from '../../rebate-program-auto-join.service';
import {
    PARTNER_A,
    PARTNER_B,
    activeProgram,
    ctx,
    db,
    input,
    join,
    joins,
    reads,
    resetProgramHarness,
    setTurnover,
    setVerdict,
    startProgramHarness,
    stopProgramHarness,
} from './rebate-program-harness';

// Real Postgres: partners matching the rules join by themselves; nobody who ever had a row, nobody needing a goal or acceptance.

beforeAll(() => startProgramHarness('rebate_program_auto_join'));
afterAll(stopProgramHarness);
beforeEach(resetProgramHarness);

const run = (): Promise<AutoJoinResult> =>
    new RebateProgramAutoJoinService(createTestConnection(db), joins).run(ctx, '2027-03-01');
const modes = async (uuid: string): Promise<string[]> =>
    (await reads.participants(ctx, uuid)).map(p => `${p.partnerUuid}:${p.joiningMode}`).sort();

describe('automatic joining of a program', () => {
    it('joins every matching partner once and repeats as a no-op', async () => {
        const uuid = await activeProgram(input({ goalKind: 'threshold' }));
        expect(await run()).toMatchObject({ programs: 1, joined: 2, skipped: 0 });
        expect(await modes(uuid)).toEqual([`${PARTNER_A}:automatic`, `${PARTNER_B}:automatic`]);
        expect(await run()).toMatchObject({ joined: 0 });
    });

    it('skips partners outside the rules and keeps an exit final', async () => {
        const uuid = await activeProgram();
        await join(uuid, PARTNER_A);
        await joins.exit(ctx, uuid, PARTNER_A, null);
        setVerdict('not_matched');
        expect(await run()).toMatchObject({ joined: 0, skipped: 1 });
        setVerdict('matched');
        await run();
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.status).toBe('exited');
        expect((await reads.participation(ctx, uuid, PARTNER_B))?.joiningMode).toBe('automatic');
    });

    it('leaves programs with their own goal, an acceptance or no automatic mode alone', async () => {
        await activeProgram(input({ goalKind: 'agreed', goalAmount: null }));
        expect(await run()).toMatchObject({ programs: 0, joined: 0 });
        await db.query(
            `UPDATE rebate_program SET "goalKind" = 'threshold', "requiresAcceptance" = true`,
        );
        expect(await run()).toMatchObject({ programs: 0 });
        await db.query(
            `UPDATE rebate_program SET "requiresAcceptance" = false;
             UPDATE rebate_template SET definition = jsonb_set(definition, '{joiningModes}', '["manager"]')`,
        );
        expect(await run()).toMatchObject({ programs: 0 });
    });

    it('waits for a base period fact that is not known and joins when it is', async () => {
        await activeProgram(input({ basePeriodFrom: '2026-01-01', basePeriodTo: '2026-12-31' }));
        setTurnover(null);
        expect(await run()).toMatchObject({ joined: 0, skipped: 2 });
        setTurnover({ amount: 500, dataDate: new Date() });
        expect(await run()).toMatchObject({ joined: 2 });
    });

    it('goes on with the next partner when one fails', async () => {
        const uuid = await activeProgram();
        const poisoned = {
            join: (c: never, i: { partnerUuid: string }, ...rest: never[]) =>
                i.partnerUuid === PARTNER_A
                    ? Promise.reject(new Error('lock timeout'))
                    : joins.join(c, i as never, ...(rest as [never, never])),
        };
        const result = await new RebateProgramAutoJoinService(
            createTestConnection(db),
            poisoned as never,
        ).run(ctx, '2027-03-01');
        expect(result).toMatchObject({ joined: 1, failed: 1 });
        expect(await modes(uuid)).toEqual([`${PARTNER_B}:automatic`]);
    });
});
