import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { RebateFactPort } from '../../rebate-fact-source';
import {
    RebateParticipationApprovalPort,
    type RebateParticipationFiling,
} from '../../rebate-participation-approval.port';
import { RebateParticipationApprovalService } from '../../rebate-participation-approval.service';
import { RebateProgramAcceptanceService } from '../../rebate-program-acceptance.service';
import { RebateProgramError } from '../../rebate-program-error';
import { RebateProgramJoinService } from '../../rebate-program-join.service';
import { RebateProgramReadService } from '../../rebate-program-read.service';
import { RebateProgramService, type SaveProgramInput } from '../../rebate-program.service';

export const ctx = {} as never;
export const TEMPLATE = '44444444-4444-4444-8444-444444444444';
export const SCOPE = '66666666-6666-4666-8666-666666666666';
export const PARTNER_A = '33333333-3333-4333-8333-333333333333';
export const PARTNER_B = '33333333-3333-4333-8333-333333333334';

export let db: DataSource;
export let programs: RebateProgramService;
export let joins: RebateProgramJoinService;
export let decisions: RebateParticipationApprovalService;
export const filings: RebateParticipationFiling[] = [];
export const withdrawn: string[] = [];
let actorErpId: string | null = 'erp-1';
export const setActorErpId = (value: string | null): void => {
    actorErpId = value;
};
export let reads: RebateProgramReadService;
export let acceptances: RebateProgramAcceptanceService;
let counter = 0;
let verdict: 'matched' | 'not_matched' | 'unknown' = 'matched';
let turnover: { amount: number; dataDate: Date } | null = null;
let schema = '';
export const setVerdict = (value: typeof verdict): void => {
    verdict = value;
};
export const setTurnover = (value: typeof turnover): void => {
    turnover = value;
};

export const input = (patch: Partial<SaveProgramInput> = {}): SaveProgramInput => ({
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
export const code = async (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) => (e instanceof RebateProgramError ? e.code : 'other'),
    );
export const status = async (uuid: string): Promise<string> =>
    (await db.query(`SELECT status FROM rebate_program WHERE uuid = $1`, [uuid]))[0].status;
export const rows = async (): Promise<number> =>
    Number((await db.query(`SELECT count(*) AS n FROM rebate_program_participation`))[0].n);
export const addScope = (programUuid: string): Promise<unknown> =>
    db.query(
        `INSERT INTO applicability_scope (uuid, "ownerType", "ownerUuid", purpose, "subjectType") VALUES ($1, 'rebate-program', $2, 'main', 'partner')`,
        [SCOPE, programUuid],
    );
// Activation itself is the approval flow, covered in external-approvals.
export const activate = (uuid: string): Promise<unknown> =>
    db.query(`UPDATE rebate_program SET status = 'active' WHERE uuid = $1`, [uuid]);
export async function activeProgram(patch: Partial<SaveProgramInput> = {}): Promise<string> {
    const uuid = await programs.saveDraft(ctx, input(patch), 1);
    await addScope(uuid);
    await activate(uuid);
    return uuid;
}
export const join = (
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

export async function startProgramHarness(name: string): Promise<void> {
    const options = testSchemaOptions(name);
    schema = options.schema;
    const { extra } = options;
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(
        `CREATE TABLE partner (id serial primary key, uuid uuid, name varchar, status varchar default 'active')`,
    );
    await db.query(
        `CREATE TABLE applicability_scope (id serial primary key, uuid uuid, "ownerType" varchar, "ownerUuid" uuid, purpose varchar, "subjectType" varchar, version int default 1)`,
    );
    await db.query(
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, key varchar, version int, "nameKey" varchar, definition jsonb, status varchar, "allowedRoles" jsonb NOT NULL DEFAULT '[]', "fieldRules" jsonb NOT NULL DEFAULT '[]')`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid,
        status varchar, "periodFrom" date, "periodTo" date)`);
    await db.query(
        `CREATE TABLE rebate_overlap_approval (id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, status varchar, items jsonb, mode varchar, "capPercent" numeric, priority jsonb)`,
    );
    await db.query(`CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar unique, version int default 1,
        status varchar default 'draft', "templateUuid" uuid, "templateVersion" int, currency varchar, "periodFrom" date, "periodTo" date,
        "settlementInterval" varchar, metric varchar, scale jsonb, "limitPerParticipant" bigint, "limitProgram" bigint,
        "goalKind" varchar, "goalAmount" bigint, "basePeriodFrom" date, "basePeriodTo" date, "zeroBaseAllowed" boolean,
        "budgetPolicy" varchar, "createdByUserId" int, "publishedToClient" boolean default false, "requiresAcceptance" boolean default false, "updatedAt" timestamp default now())`);
    await db.query(`CREATE TABLE rebate_program_acceptance (id serial primary key, uuid uuid, number varchar, "programUuid" uuid, "termsVersion" int, "partnerUuid" uuid,
        channel varchar, "acceptedByCustomerId" int, "acceptedByUserId" int, "acceptedByName" varchar, "acceptedAt" timestamp, note varchar,
        UNIQUE ("programUuid", "partnerUuid", "termsVersion"))`);
    await db.query(
        `CREATE TABLE customer (id serial primary key, "userId" int, "firstName" varchar, "lastName" varchar)`,
    );
    await db.query(
        `CREATE TABLE administrator (id serial primary key, "userId" int, "firstName" varchar, "lastName" varchar)`,
    );
    await db.query(`CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar, "partnerId" int, kind varchar, currency varchar,
        target numeric(18,3), status varchar, "validFrom" date, "validTo" date)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(`CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "programUuid" uuid,
        "programVersion" int, "partnerUuid" uuid, "baseAmount" bigint, "goalAmount" bigint, "goalPartnerCommitmentUuid" uuid,
        "joiningMode" varchar, "joinedAt" timestamp, status varchar default 'joined', "exitedOn" date, "joinedByUserId" int,
        "recipientCounterpartyId" int, "publishedToClient" boolean default false,
        "updatedAt" timestamp default now())`);
    await db.query(
        `CREATE UNIQUE INDEX ON rebate_program_participation ("programUuid", "partnerUuid") WHERE status <> 'exited'`,
    );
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
    const approval = new RebateParticipationApprovalPort();
    approval.register({
        enqueue: async (_ctx, filing) => {
            filings.push(filing);
        },
        withdraw: async (_ctx, participationUuid) => {
            withdrawn.push(participationUuid);
        },
    });
    const accessScope = { getActorErpId: async () => actorErpId };
    const joinFacts = new RebateFactPort();
    joinFacts.register(facts as never);
    joins = new RebateProgramJoinService(
        connection,
        scopes as never,
        joinFacts,
        approval,
        accessScope as never,
        new ReportingHierarchyService(connection),
    );
    decisions = new RebateParticipationApprovalService(connection, new RebateFactPort());
    reads = new RebateProgramReadService(connection, facts as never);
    acceptances = new RebateProgramAcceptanceService(connection, numbering as never);
}

export async function stopProgramHarness(): Promise<void> {
    await db?.destroy();
    await dropTestSchema(schema);
}

export async function resetProgramHarness(): Promise<void> {
    verdict = 'matched';
    turnover = null;
    actorErpId = 'erp-1';
    filings.length = 0;
    withdrawn.length = 0;
    await db.query(
        `TRUNCATE partner, applicability_scope, rebate_template, rebate_agreement, rebate_program, rebate_program_participation, rebate_program_acceptance, partner_commitment, customer, administrator RESTART IDENTITY`,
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
                goalKinds: ['threshold', 'commitment', 'agreed'],
                budgetPolicies: ['stop'],
                joiningModes: ['manager', 'automatic'],
            }),
        ],
    );
}
