import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateFactPort } from '../../rebate-fact-source';
import { RebateProgramError } from '../../rebate-program-error';
import { RebateProgramJoinService } from '../../rebate-program-join.service';
import { RebateProgramReadService } from '../../rebate-program-read.service';
import { RebateProgramService, type SaveProgramInput } from '../../rebate-program.service';

// Real Postgres: program draft and lifecycle, joining inside the scope, idempotency, races, exit and progress.
const { schema, extra } = testSchemaOptions('rebate_program_svc');
const ctx = {} as never;
const TEMPLATE = '44444444-4444-4444-8444-444444444444';
const SCOPE = '66666666-6666-4666-8666-666666666666';
const PARTNER_A = '33333333-3333-4333-8333-333333333333';
const PARTNER_B = '33333333-3333-4333-8333-333333333334';

let db: DataSource;
let programs: RebateProgramService;
let joins: RebateProgramJoinService;
let reads: RebateProgramReadService;
let counter = 0;
let verdict: 'matched' | 'not_matched' | 'unknown' = 'matched';
let turnover: { amount: number; dataDate: Date } | null = null;

const input = (patch: Partial<SaveProgramInput> = {}): SaveProgramInput => ({
    templateUuid: TEMPLATE,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [
        { threshold: 100, ratePercent: 2 },
        { threshold: 500, ratePercent: 3 },
    ],
    limitPerParticipant: null,
    limitProgram: null,
    goalKind: 'threshold',
    goalAmount: 1000,
    basePeriodFrom: null,
    basePeriodTo: null,
    zeroBaseAllowed: false,
    budgetPolicy: 'stop',
    ...patch,
});
const code = async (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) => (e instanceof RebateProgramError ? e.code : 'other'),
    );
const status = async (uuid: string): Promise<string> =>
    (await db.query(`SELECT status FROM rebate_program WHERE uuid = $1`, [uuid]))[0].status;
const rows = async (): Promise<number> =>
    Number((await db.query(`SELECT count(*) AS n FROM rebate_program_participation`))[0].n);
const addScope = (programUuid: string): Promise<unknown> =>
    db.query(
        `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose, "subjectType") VALUES ($1, 'rebate-program', $2, 'main', 'partner')`,
        [SCOPE, programUuid],
    );
// Activation itself is the approval flow, covered in external-approvals.
const activate = (uuid: string): Promise<unknown> =>
    db.query(`UPDATE rebate_program SET status = 'active' WHERE uuid = $1`, [uuid]);
async function activeProgram(patch: Partial<SaveProgramInput> = {}): Promise<string> {
    const uuid = await programs.saveDraft(ctx, input(patch), 1);
    await addScope(uuid);
    await activate(uuid);
    return uuid;
}
const join = (
    programUuid: string,
    partnerUuid = PARTNER_A,
    goal: number | null = null,
    link: string | null = null,
): Promise<string> =>
    joins.join(
        ctx,
        {
            programUuid,
            partnerUuid,
            goalAmount: goal,
            goalPartnerCommitmentUuid: link,
            baseAmount: null,
        },
        1,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await db.query(
        `CREATE TABLE applicability_scope (id serial primary key, uuid uuid, "ownerType" varchar, "ownerUuid" uuid, purpose varchar, "subjectType" varchar, version int default 1)`,
    );
    await db.query(
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, key varchar, version int, "nameKey" varchar, definition jsonb, status varchar, "allowedRoles" jsonb NOT NULL DEFAULT '[]', "fieldRules" jsonb NOT NULL DEFAULT '[]')`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("belowFloorAllowed" boolean not null default false, growth jsonb, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid,
        status varchar, "periodFrom" date, "periodTo" date)`);
    await db.query(
        `CREATE TABLE rebate_overlap_approval (id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, status varchar, items jsonb, mode varchar, "capPercent" numeric, priority jsonb)`,
    );
    await db.query(`CREATE TABLE rebate_program (assortment jsonb, id serial primary key, uuid uuid, number varchar unique, version int default 1,
        status varchar default 'draft', "templateUuid" uuid, "templateVersion" int, currency varchar, "periodFrom" date, "periodTo" date,
        "settlementInterval" varchar, metric varchar, scale jsonb, "limitPerParticipant" bigint, "limitProgram" bigint,
        "goalKind" varchar, "goalAmount" bigint, "basePeriodFrom" date, "basePeriodTo" date, "zeroBaseAllowed" boolean,
        "budgetPolicy" varchar, "createdByUserId" int, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`);
    await db.query(`CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar, "partnerId" int, kind varchar, currency varchar,
        target numeric(18,3), status varchar, "validFrom" date, "validTo" date)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE rebate_program_participation (id serial primary key, uuid uuid, "programUuid" uuid,
        "programVersion" int, "partnerUuid" uuid, "baseAmount" bigint, "goalAmount" bigint, "goalPartnerCommitmentUuid" uuid,
        "joiningMode" varchar, "joinedAt" timestamp, status varchar default 'joined', "exitedOn" date, "joinedByUserId" int,
        "recipientCounterpartyId" int, "publishedToClient" boolean default false,
        "updatedAt" timestamp default now(), UNIQUE ("programUuid", "partnerUuid"))`);
    await db.query(
        `CREATE TABLE staff_position (id serial primary key, "administratorId" varchar)`,
    );
    await db.query(
        `CREATE TABLE partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE territory (id serial primary key, "headAdministratorId" varchar)`);
    await db.query(
        `CREATE TABLE territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE partner_territory_member (id serial primary key, "territoryId" int, "partnerId" int, "channelId" int,
        kind varchar, "validFrom" date, "validTo" date)`);
    const connection = createTestConnection(db);
    const numbering = { next: async () => `200${String(++counter).padStart(7, '0')}` };
    const scopes = { evaluatePartner: async () => verdict };
    const facts = { turnover: async () => turnover };
    programs = new RebateProgramService(connection, numbering as never);
    joins = new RebateProgramJoinService(connection, scopes as never, new RebateFactPort());
    reads = new RebateProgramReadService(connection, facts as never);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    verdict = 'matched';
    turnover = null;
    await db.query(
        `TRUNCATE partner, applicability_scope, rebate_template, rebate_agreement, rebate_program, rebate_program_participation, partner_commitment RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid, name) VALUES ($1, 'Partner A'), ($2, 'Partner B')`, [
        PARTNER_A,
        PARTNER_B,
    ]);
    await db.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status) VALUES ($1, 'rebate-program-turnover', 1, 'n', $2, 'published')`,
        [
            TEMPLATE,
            JSON.stringify({
                kind: 'program',
                metrics: ['turnover'],
                intervals: ['quarter'],
                goalKinds: ['threshold'],
                budgetPolicies: ['stop'],
                joiningModes: ['manager'],
            }),
        ],
    );
});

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

describe('RebateProgramJoinService on real Postgres', () => {
    it('joins a partner inside the scope with the program goal and the version', async () => {
        const uuid = await activeProgram();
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
        const uuid = await activeProgram();
        const [{ uuid: link }] = await db.query(
            `INSERT INTO partner_commitment (uuid, "partnerId", kind, currency, target, status, "validFrom", "validTo")
             VALUES (gen_random_uuid(), 1, 'amount', 'RUB', 70.25, 'effective', '2027-01-01', '2027-12-31') RETURNING uuid`,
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
        const uuid = await activeProgram();
        verdict = 'not_matched';
        expect(await code(join(uuid))).toBe('OUT_OF_SCOPE');
        verdict = 'unknown';
        expect(await code(join(uuid))).toBe('SCOPE_UNKNOWN');
        expect(await rows()).toBe(0);
    });

    it('refuses joining a draft, a suspended program, an unknown partner and invalid figures', async () => {
        const draftUuid = await programs.saveDraft(ctx, input(), 1);
        expect(await code(join(draftUuid))).toBe('PROGRAM_NOT_ACTIVE');
        const uuid = await activeProgram();
        await programs.transition(ctx, uuid, 'suspended');
        expect(await code(join(uuid))).toBe('PROGRAM_NOT_ACTIVE');
        await programs.resume(ctx, uuid);
        expect(await code(join(uuid, '55555555-5555-4555-8555-555555555555'))).toBe(
            'PARTNER_NOT_FOUND',
        );
        expect(await code(join(uuid, PARTNER_A, 0))).toBe('INVALID');
    });

    it('refuses to join while a live rebate of the partner overlaps, and joins when the period is apart (#503)', async () => {
        const uuid = await activeProgram();
        await db.query(
            `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", status, "periodFrom", "periodTo")
             VALUES (gen_random_uuid(), '1000000077', $1, 'active', '2027-03-01', '2027-04-01')`,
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
        const uuid = await activeProgram();
        const first = await join(uuid);
        expect(await join(uuid)).toBe(first);
        const results = await Promise.all(Array.from({ length: 6 }, () => join(uuid, PARTNER_B)));
        expect(new Set(results).size).toBe(1);
        expect(await rows()).toBe(2);
    });

    it('serializes a join racing a suspend: no participation appears after the suspend won', async () => {
        const uuid = await activeProgram();
        const [joined, suspended] = await Promise.all([
            code(join(uuid)),
            code(programs.transition(ctx, uuid, 'suspended')),
        ]);
        expect(suspended).toBe('ok');
        expect(await rows()).toBe(joined === 'ok' ? 1 : 0);
        if (joined !== 'ok') expect(joined).toBe('PROGRAM_NOT_ACTIVE');
        expect(await code(join(uuid, PARTNER_B))).toBe('PROGRAM_NOT_ACTIVE');
    });

    it('exits by date only, keeps the row, is idempotent and does not allow a rejoin', async () => {
        const uuid = await activeProgram();
        expect(await code(joins.exit(ctx, uuid, PARTNER_A, null))).toBe('NOT_JOINED');
        await join(uuid);
        await joins.exit(ctx, uuid, PARTNER_A, '2027-03-15');
        await joins.exit(ctx, uuid, PARTNER_A, '2027-09-01');
        expect(await reads.participation(ctx, uuid, PARTNER_A)).toMatchObject({
            status: 'exited',
            exitedOn: '2027-03-15',
        });
        expect(await code(join(uuid))).toBe('ALREADY_EXITED');
        expect(await rows()).toBe(1);
        expect(await code(joins.exit(ctx, uuid, PARTNER_A, 'soon'))).toBe('INVALID');
    });
});

describe('RebateProgramReadService progress', () => {
    it('keeps an unknown fact null and reuses the scale for a known one', async () => {
        const uuid = await activeProgram();
        await join(uuid);
        expect(await reads.progress(ctx, uuid, PARTNER_A)).toBeNull();
        turnover = { amount: 250, dataDate: new Date('2027-02-01T00:00:00Z') };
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
