import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
    PARTNER_A,
    PARTNER_B,
    activeProgram,
    code,
    ctx,
    db,
    decisions,
    filings,
    withdrawn,
    input,
    join,
    joins,
    programs,
    reads,
    resetProgramHarness,
    rows,
    setActorErpId,
    setTurnover,
    setVerdict,
    startProgramHarness,
    stopProgramHarness,
} from './rebate-program-harness';

// A program that starts after today keeps the rejoin rules the same on every day (the exit date defaults to the database's current date).
const Y = new Date().getUTCFullYear() + 1;
const NEXT_YEAR = { periodFrom: `${Y}-01-01`, periodTo: `${Y}-12-31` };

// Real Postgres: joining a program inside the scope, goal of a participation, idempotency, races and exit.

beforeAll(() => startProgramHarness('rebate_program_join'));
afterAll(stopProgramHarness);
beforeEach(resetProgramHarness);

describe('RebateProgramJoinService on real Postgres', () => {
    it('joins a partner inside the scope with the program goal and the version', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        await join(uuid);
        const [row] = await reads.participants(ctx, uuid);
        expect(row).toMatchObject({
            partnerUuid: PARTNER_A,
            status: 'joined',
            goalAmount: 1000,
            joiningMode: 'manager',
            programVersion: 1,
        });
        await join(uuid, PARTNER_B, 300);
        expect((await reads.participation(ctx, uuid, PARTNER_B))?.goalAmount).toBe(300);
    });

    it('copies the target of a partner commitment and refuses both goals', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        const [{ uuid: link }] = await db.query(
            `INSERT INTO partner_commitment (uuid, "partnerId", kind, currency, target, status, "validFrom", "validTo")
             VALUES (gen_random_uuid(), 1, 'amount', 'RUB', 70.25, 'effective', '${Y}-01-01', '${Y}-12-31') RETURNING uuid`,
        );
        const both = join(uuid, PARTNER_A, 300, link);
        await expect(both).rejects.toMatchObject({ code: 'INVALID', issues: ['GOAL_AMBIGUOUS'] });
        expect(await rows()).toBe(0);
        await join(uuid, PARTNER_A, null, link);
        await db.query(`UPDATE partner_commitment SET target = 999`);
        expect(await reads.participation(ctx, uuid, PARTNER_A)).toMatchObject({
            goalAmount: 7025,
            goalPartnerCommitmentUuid: link,
        });
        await expect(join(uuid, PARTNER_B, null, link)).rejects.toMatchObject({
            issues: ['GOAL_COMMITMENT_NOT_FOUND'],
        });
    });

    it('refuses a partner outside or unknown to the scope, fail closed', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        setVerdict('not_matched');
        expect(await code(join(uuid))).toBe('OUT_OF_SCOPE');
        setVerdict('unknown');
        expect(await code(join(uuid))).toBe('SCOPE_UNKNOWN');
        expect(await rows()).toBe(0);
    });

    it('refuses joining a draft, a suspended program, an unknown partner and invalid figures', async () => {
        const draftUuid = await programs.saveDraft(ctx, input(), 1);
        expect(await code(join(draftUuid))).toBe('PROGRAM_NOT_ACTIVE');
        const uuid = await activeProgram(NEXT_YEAR);
        await programs.transition(ctx, uuid, 'suspended');
        expect(await code(join(uuid))).toBe('PROGRAM_NOT_ACTIVE');
        await programs.resume(ctx, uuid);
        expect(await code(join(uuid, '55555555-5555-4555-8555-555555555555'))).toBe(
            'PARTNER_NOT_FOUND',
        );
        expect(await code(join(uuid, PARTNER_A, 0))).toBe('INVALID');
    });

    it('refuses to join while a live rebate of the partner overlaps, and joins when the period is apart (#503)', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        await db.query(
            `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", status, "periodFrom", "periodTo")
             VALUES (gen_random_uuid(), '1000000077', $1, 'active', '${Y}-03-01', '${Y}-04-01')`,
            [PARTNER_A],
        );
        expect(await code(join(uuid))).toBe('OVERLAP');
        expect(await rows()).toBe(0);
        await db.query(
            `UPDATE rebate_agreement SET "periodFrom" = '2030-01-01', "periodTo" = '2030-06-30'`,
        );
        await join(uuid);
        expect(await rows()).toBe(1);
    });

    it('is idempotent: a repeat join and parallel joins of one partner give one row', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        const first = await join(uuid);
        expect(await join(uuid)).toBe(first);
        const results = await Promise.all(Array.from({ length: 6 }, () => join(uuid, PARTNER_B)));
        expect(new Set(results).size).toBe(1);
        expect(await rows()).toBe(2);
    });

    it('serializes a join racing a suspend: no participation appears after the suspend won', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        const [joined, suspended] = await Promise.all([
            code(join(uuid)),
            code(programs.transition(ctx, uuid, 'suspended')),
        ]);
        expect(suspended).toBe('ok');
        expect(await rows()).toBe(joined === 'ok' ? 1 : 0);
        if (joined !== 'ok') expect(joined).toBe('PROGRAM_NOT_ACTIVE');
        expect(await code(join(uuid, PARTNER_B))).toBe('PROGRAM_NOT_ACTIVE');
    });

    it('exits by date only, keeps the row and is idempotent', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        expect(await code(joins.exit(ctx, uuid, PARTNER_A, null))).toBe('NOT_JOINED');
        await join(uuid);
        await joins.exit(ctx, uuid, PARTNER_A, `${Y}-03-15`);
        await joins.exit(ctx, uuid, PARTNER_A, `${Y}-09-01`);
        expect(await reads.participation(ctx, uuid, PARTNER_A)).toMatchObject({
            status: 'exited',
            exitedOn: `${Y}-03-15`,
        });
        // The new turnover would start inside the period already counted for the old participation.
        expect(await code(join(uuid))).toBe('REJOIN_TOO_EARLY');
        expect(await rows()).toBe(1);
        expect(await code(joins.exit(ctx, uuid, PARTNER_A, 'soon'))).toBe('INVALID');
    });

    it('files a rejoin as a new participation that joins only when approved', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        const first = await join(uuid);
        await joins.exit(ctx, uuid, PARTNER_A, null);
        setActorErpId(null);
        expect(await code(join(uuid))).toBe('NO_ERP_ID');
        setActorErpId('erp-1');
        const [second, repeat] = await Promise.all([join(uuid), join(uuid)]);
        expect(repeat).toBe(second);
        expect(second).not.toBe(first);
        expect(await rows()).toBe(2);
        expect(filings).toEqual([{ participationUuid: second, initiatorErpId: 'erp-1' }]);
        expect(await reads.participation(ctx, uuid, PARTNER_A)).toMatchObject({
            status: 'approval',
            countedFrom: `${Y}-01-01`,
        });

        const decision = { participationUuid: second, attempt: 1, outcome: 'approved' as const };
        const applied = await Promise.all([
            decisions.applyDecision(ctx, decision),
            decisions.applyDecision(ctx, decision),
        ]);
        expect(applied.filter(r => r.applied)).toHaveLength(1);
        expect(await decisions.applyDecision(ctx, decision)).toMatchObject({ applied: false });
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.status).toBe('joined');
    });

    it('withdraws a pending rejoin: a late decision cannot revive it and it can be filed again', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        await join(uuid);
        await joins.exit(ctx, uuid, PARTNER_A, null);
        const second = await join(uuid);
        await joins.exit(ctx, uuid, PARTNER_A, null);
        expect(withdrawn).toEqual([second]);
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.status).toBe('declined');
        const late = { participationUuid: second, attempt: 1, outcome: 'approved' as const };
        expect(await decisions.applyDecision(ctx, late)).toMatchObject({ applied: false });
        expect(await join(uuid)).toBe(second);
        expect(await decisions.applyDecision(ctx, late)).toMatchObject({ applied: false });
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.status).toBe('approval');
    });

    it('files a declined rejoin again as its next version', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        await join(uuid);
        await joins.exit(ctx, uuid, PARTNER_A, null);
        const second = await join(uuid);
        const rejected = { participationUuid: second, attempt: 1, outcome: 'rejected' as const };
        await decisions.applyDecision(ctx, rejected);
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.status).toBe('declined');

        expect(await join(uuid)).toBe(second);
        expect(await decisions.applyDecision(ctx, rejected)).toMatchObject({ applied: false });
        expect(
            await db.query(
                `SELECT attempt, status FROM rebate_program_participation WHERE uuid = $1`,
                [second],
            ),
        ).toEqual([{ attempt: 2, status: 'approval' }]);
        expect(filings).toHaveLength(2);
    });

    it('takes the goal of a participant from where the goal kind says', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        const kind = (value: string): Promise<unknown> =>
            db.query(`UPDATE rebate_program SET "goalKind" = $1, "goalAmount" = NULL`, [value]);
        await kind('agreed');
        await expect(join(uuid)).rejects.toMatchObject({ issues: ['GOAL_AMOUNT_REQUIRED'] });
        await join(uuid, PARTNER_A, 4000);
        expect((await reads.participation(ctx, uuid, PARTNER_A))?.goalAmount).toBe(4000);
        await kind('commitment');
        await expect(join(uuid, PARTNER_B, 300)).rejects.toMatchObject({
            issues: ['GOAL_AMBIGUOUS'],
        });
        await expect(join(uuid, PARTNER_B)).rejects.toMatchObject({
            issues: ['GOAL_COMMITMENT_REQUIRED'],
        });
    });
});

describe('a portal application of the client', () => {
    const apply = (programUuid: string, request: typeof ctx = ctx): Promise<string> =>
        joins.join(
            request,
            { programUuid, partnerUuid: PARTNER_A, goalAmount: null, baseAmount: null },
            7,
            'client',
        );
    const publish = (): Promise<unknown> =>
        db.query(`UPDATE rebate_program SET "publishedToClient" = true`);
    const left = async (): Promise<string> => {
        const uuid = await activeProgram(NEXT_YEAR);
        await join(uuid);
        await db.query(
            `UPDATE rebate_program_participation SET status = 'exited', "exitedOn" = current_date - 1,
                    "publishedToClient" = true`,
        );
        await db.query(
            `UPDATE rebate_program SET "periodFrom" = current_date - 30, "periodTo" = current_date + 30`,
        );
        return uuid;
    };

    beforeEach(async () => {
        await db.query(
            `ALTER TABLE administrator ADD COLUMN IF NOT EXISTS "customFieldsErpid" varchar`,
        );
        await db.query(`ALTER TABLE administrator ADD COLUMN IF NOT EXISTS "deletedAt" timestamp`);
        await db.query(`TRUNCATE partner_owner_assignment, staff_position RESTART IDENTITY`);
        await db.query(
            `CREATE TABLE IF NOT EXISTS employee_manager ("erpId" varchar, "managerErpIds" text[], "isActive" boolean default true, "isDeleted" boolean default false)`,
        );
        await db.query(`TRUNCATE employee_manager`);
        await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('owner-erp')`);
        await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('1')`);
        await db.query(
            `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2020-01-01')`,
        );
    });

    it('files a rejoin in the name of the partner manager, once under parallel calls', async () => {
        const uuid = await left();
        await publish();
        filings.length = 0;
        const [first, second] = await Promise.all([apply(uuid), apply(uuid)]);
        expect(first).toBe(second);
        expect(filings).toEqual([{ participationUuid: first, initiatorErpId: 'owner-erp' }]);
        const [row] = await db.query(
            `SELECT status, "joiningMode", "publishedToClient" FROM rebate_program_participation WHERE uuid = $1`,
            [first],
        );
        expect(row).toEqual({ status: 'approval', joiningMode: 'client', publishedToClient: true });
    });

    it('files a first joining for approval, without an exit date, once under parallel calls', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        expect(await code(apply(uuid))).toBe('NOT_FOUND');
        await publish();
        filings.length = 0;
        const [first, second] = await Promise.all([apply(uuid), apply(uuid)]);
        expect(first).toBe(second);
        expect(filings).toEqual([{ participationUuid: first, initiatorErpId: 'owner-erp' }]);
        const [row] = await db.query(
            `SELECT status, "joiningMode", "publishedToClient", "previousExitDate", attempt FROM rebate_program_participation WHERE uuid = $1`,
            [first],
        );
        expect(row).toEqual({
            status: 'approval',
            joiningMode: 'client',
            publishedToClient: true,
            previousExitDate: null,
            attempt: 1,
        });
    });

    it('lets a declined first application be filed again after the pause', async () => {
        const uuid = await activeProgram(NEXT_YEAR);
        await publish();
        const first = await apply(uuid);
        await db.query(
            `UPDATE rebate_program_participation SET status = 'declined', "updatedAt" = now() WHERE uuid = $1`,
            [first],
        );
        expect(await code(apply(uuid))).toBe('REAPPLY_TOO_SOON');
        await db.query(
            `UPDATE rebate_program_participation SET "updatedAt" = now() - interval '25 hours'`,
        );
        expect(await code(apply(uuid))).toBe('ok');
    });

    it('treats an internal exit as a first joining, but never touches an internal live participation', async () => {
        const uuid = await left();
        await publish();
        await db.query(`UPDATE rebate_program_participation SET "publishedToClient" = false`);
        const created = await apply(uuid);
        const [row] = await db.query(
            `SELECT status, "previousExitDate" FROM rebate_program_participation WHERE uuid = $1`,
            [created],
        );
        expect(row).toEqual({ status: 'approval', previousExitDate: null });
        await db.query(
            `UPDATE rebate_program_participation SET status = 'joined' WHERE uuid = $1`,
            [created],
        );
        await db.query(`UPDATE rebate_program_participation SET "publishedToClient" = false`);
        expect(await code(apply(uuid))).toBe('NOT_FOUND');
    });

    it('does not rejoin without a responsible manager', async () => {
        const uuid = await left();
        await publish();
        await db.query(`TRUNCATE partner_owner_assignment`);
        expect(await code(apply(uuid))).toBe('NO_ERP_ID');
        expect(await rows()).toBe(1);
    });

    it('refuses a manager who is a head, because Work would skip the approver step of the initiator', async () => {
        const uuid = await left();
        await publish();
        await db.query(
            `INSERT INTO employee_manager ("erpId", "managerErpIds") VALUES ('sub-1', ARRAY['owner-erp'])`,
        );
        // The team is read once per request context, so the changed hierarchy needs a new request.
        expect(await code(apply(uuid, {} as never))).toBe('NO_ERP_ID');
    });

    it('makes a declined client wait 24 hours before the next application', async () => {
        const uuid = await left();
        await publish();
        const first = await apply(uuid);
        await db.query(
            `UPDATE rebate_program_participation SET status = 'declined', "updatedAt" = now() WHERE uuid = $1`,
            [first],
        );
        expect(await code(apply(uuid))).toBe('REAPPLY_TOO_SOON');
        await db.query(
            `UPDATE rebate_program_participation SET "updatedAt" = now() - interval '25 hours' WHERE uuid = $1`,
            [first],
        );
        expect(await code(apply(uuid))).toBe('ok');
    });

    describe('base period', () => {
        const withBase = (patch: object = {}): Promise<string> =>
            activeProgram(
                input({ basePeriodFrom: '2026-01-01', basePeriodTo: '2026-12-31', ...patch }),
            );
        const base = async (uuid: string): Promise<number | null | undefined> =>
            (await reads.participation(ctx, uuid, PARTNER_A))?.baseAmount as
                | number
                | null
                | undefined;

        it('fixes the base from the sales of the base period at joining', async () => {
            const uuid = await withBase();
            setTurnover({ amount: 4200.4, dataDate: new Date() });
            await join(uuid);
            setTurnover({ amount: 9999, dataDate: new Date() });
            expect(await base(uuid)).toBe(4200);
        });

        it('refuses a typed base, an unknown base and a zero base unless allowed', async () => {
            const uuid = await withBase();
            setTurnover({ amount: 100, dataDate: new Date() });
            await expect(
                joins.join(
                    ctx,
                    { programUuid: uuid, partnerUuid: PARTNER_A, goalAmount: null, baseAmount: 5 },
                    1,
                ),
            ).rejects.toMatchObject({ issues: ['BASE_FROM_FACT'] });
            setTurnover(null);
            await expect(join(uuid)).rejects.toMatchObject({ issues: ['BASE_UNKNOWN'] });
            setTurnover({ amount: 0, dataDate: new Date() });
            await expect(join(uuid)).rejects.toMatchObject({ issues: ['ZERO_BASE_NOT_ALLOWED'] });
            expect(await rows()).toBe(0);
            const open = await withBase({ zeroBaseAllowed: true });
            await join(open);
            expect(await base(open)).toBe(0);
        });
    });
});
