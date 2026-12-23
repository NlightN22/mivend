import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import {
    RebateAgreementError,
    RebateAgreementService,
    type SaveDraftInput,
} from '../../rebate-agreement.service';

// Real Postgres: draft create and edit, stale version, lifecycle and parallel transitions.
const { schema, extra } = testSchemaOptions('rebate_agreement_svc');
const ctx = {} as never;
const PARTNER = '33333333-3333-4333-8333-333333333333';
const TEMPLATE = '44444444-4444-4444-8444-444444444444';

let db: DataSource;
let service: RebateAgreementService;
let counter = 0;

const input = (patch: Partial<SaveDraftInput> = {}): SaveDraftInput => ({
    partnerUuid: PARTNER,
    templateUuid: TEMPLATE,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [{ threshold: 100_000, ratePercent: 2 }],
    limitAmount: null,
    goalPartnerCommitmentUuid: null,
    goalAmount: null,
    ...patch,
});
const status = async (uuid: string): Promise<string> =>
    (await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [uuid]))[0].status;
const code = async (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) => (e instanceof RebateAgreementError ? e.code : 'other'),
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, key varchar, version int, "nameKey" varchar, definition jsonb, status varchar, "allowedRoles" jsonb NOT NULL DEFAULT '[]', "fieldRules" jsonb NOT NULL DEFAULT '[]')`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar unique, version int default 1,
        "partnerUuid" uuid, "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar default 'draft',
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint,
        "goalPartnerCommitmentUuid" uuid, "goalSnapshotAmount" bigint, "goalAmount" bigint, "createdByUserId" int, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`);
    await db.query(`CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar, "partnerId" int, kind varchar, currency varchar,
        target numeric(18,3), status varchar, "validFrom" date, "validTo" date)`);
    await db.query(`CREATE TABLE role (id serial primary key, code varchar)`);
    await db.query(`CREATE TABLE user_roles_role ("userId" int, "roleId" int)`);
    await db.query(`INSERT INTO role (code) VALUES ('head')`);
    await db.query(`INSERT INTO user_roles_role VALUES (7, 1)`);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
    service = new RebateAgreementService(createTestConnection(db), numbering as never);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE partner, rebate_template, rebate_agreement, partner_commitment RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
    await db.query(
        `INSERT INTO rebate_template (uuid, key, version, "nameKey", definition, status)
         VALUES ($1, 'rebate-turnover', 1, 'n', $2, 'published')`,
        [TEMPLATE, JSON.stringify({ metrics: ['turnover'], intervals: ['quarter', 'year'] })],
    );
});

describe('RebateAgreementService on real Postgres', () => {
    it('creates a draft with a number and edits it in place', async () => {
        const uuid = await service.saveDraft(ctx, input(), 7);
        expect(await status(uuid)).toBe('draft');
        await service.saveDraft(ctx, input({ uuid, goalAmount: 900 }), 7);
        const [row] = await db.query(
            `SELECT "goalAmount"::text, number FROM rebate_agreement WHERE uuid = $1`,
            [uuid],
        );
        expect(row.goalAmount).toBe('900');
        expect(row.number).toMatch(/^100\d{7}$/);
    });

    it('takes the scale method of the template, and drops it with another template', async () => {
        await db.query(`UPDATE rebate_template SET definition = definition || $1::jsonb`, [
            JSON.stringify({ scaleMethod: 'progressive' }),
        ]);
        const uuid = await service.saveDraft(ctx, input(), 1);
        const method = async (): Promise<string> =>
            (
                await db.query(`SELECT "scaleMethod" AS m FROM rebate_agreement WHERE uuid = $1`, [
                    uuid,
                ])
            )[0].m;
        expect(await method()).toBe('progressive');
        await db.query(`UPDATE rebate_template SET definition = definition - 'scaleMethod'`);
        await service.saveDraft(ctx, input({ uuid }), 1);
        expect(await method()).toBe('whole-turnover');
    });

    it('refuses an invalid draft, an unknown partner and an unpublished template', async () => {
        expect(await code(service.saveDraft(ctx, input({ metric: 'margin' }), 1))).toBe('INVALID');
        expect(
            await code(
                service.saveDraft(
                    ctx,
                    input({ partnerUuid: '55555555-5555-4555-8555-555555555555' }),
                    1,
                ),
            ),
        ).toBe('PARTNER_NOT_FOUND');
        await db.query(`UPDATE rebate_template SET status = 'draft'`);
        expect(await code(service.saveDraft(ctx, input(), 1))).toBe('TEMPLATE_UNAVAILABLE');
    });

    it('refuses a stale version and an edit of a non-draft', async () => {
        const uuid = await service.saveDraft(ctx, input(), 1);
        expect(await code(service.saveDraft(ctx, input({ uuid, expectedVersion: 9 }), 1))).toBe(
            'STALE',
        );
        await db.query(`UPDATE rebate_agreement SET status = 'active'`);
        expect(await code(service.saveDraft(ctx, input({ uuid }), 1))).toBe('NOT_EDITABLE');
    });

    it('moves an active agreement through suspend, resume and end, and refuses the rest', async () => {
        const uuid = await service.saveDraft(ctx, input(), 1);
        expect(await code(service.transition(ctx, uuid, 'active'))).toBe('BAD_TRANSITION');
        await db.query(`UPDATE rebate_agreement SET status = 'active'`);
        await service.transition(ctx, uuid, 'suspended');
        await service.transition(ctx, uuid, 'active');
        await service.transition(ctx, uuid, 'ended');
        expect(await status(uuid)).toBe('ended');
        expect(await code(service.transition(ctx, uuid, 'active'))).toBe('BAD_TRANSITION');
    });

    it('lets one of two parallel suspend and end win without corrupting the state', async () => {
        const uuid = await service.saveDraft(ctx, input(), 1);
        await db.query(`UPDATE rebate_agreement SET status = 'active'`);
        const results = await Promise.all([
            code(service.transition(ctx, uuid, 'suspended')),
            code(service.transition(ctx, uuid, 'ended')),
        ]);
        expect(['suspended', 'ended']).toContain(await status(uuid));
        expect(results.filter(r => r === 'ok').length).toBeGreaterThanOrEqual(1);
    });

    it('publishes to the client only an approved agreement and can withdraw it', async () => {
        const uuid = await service.saveDraft(ctx, input(), 7);
        expect(await code(service.setPublished(ctx, uuid, true))).toBe('NOT_PUBLISHABLE');
        await db.query(`UPDATE rebate_agreement SET status = 'active'`);
        await service.setPublished(ctx, uuid, true);
        expect(
            (await db.query(`SELECT "publishedToClient" FROM rebate_agreement`))[0]
                .publishedToClient,
        ).toBe(true);
        await service.setPublished(ctx, uuid, false);
        expect(
            (await db.query(`SELECT "publishedToClient" FROM rebate_agreement`))[0]
                .publishedToClient,
        ).toBe(false);
    });
});

describe('the template of an agreement', () => {
    const restrict = (roles: string[], rules: object[]): Promise<unknown> =>
        db.query(`UPDATE rebate_template SET "allowedRoles" = $1, "fieldRules" = $2`, [
            JSON.stringify(roles),
            JSON.stringify(rules),
        ]);
    const locked = {
        field: 'limitAmount',
        presence: 'locked',
        default: '5000',
        min: null,
        max: null,
    };

    it('stores the locked default and refuses another value', async () => {
        await restrict([], [locked]);
        const uuid = await service.saveDraft(ctx, input(), 7);
        const [row] = await db.query(
            `SELECT "limitAmount"::text AS "limit" FROM rebate_agreement WHERE uuid = $1`,
            [uuid],
        );
        expect(row.limit).toBe('5000');
        await expect(service.saveDraft(ctx, input({ limitAmount: 6000 }), 7)).rejects.toMatchObject(
            {
                code: 'INVALID',
                issues: ['TERM_LIMIT_FIXED'],
            },
        );
    });

    it('holds the copied target of a linked partner commitment to the goal range', async () => {
        await restrict(
            [],
            [
                {
                    field: 'goalAmount',
                    presence: 'optional',
                    default: null,
                    min: 1_000_000,
                    max: null,
                },
            ],
        );
        const linked = async (kind: string, target: string): Promise<string> => {
            const [{ uuid }] = await db.query(
                `INSERT INTO partner_commitment (uuid, "partnerId", kind, currency, target, status, "validFrom", "validTo")
                 VALUES (gen_random_uuid(), 1, $1, 'RUB', $2, 'effective', '2027-01-01', '2027-12-31') RETURNING uuid`,
                [kind, target],
            );
            return service.saveDraft(ctx, input({ goalPartnerCommitmentUuid: uuid }), 7);
        };
        await expect(linked('amount', '5000')).rejects.toMatchObject({
            issues: ['TERM_GOAL_BELOW_MIN'],
        });
        await expect(linked('volume', '50000')).rejects.toMatchObject({
            issues: ['GOAL_COMMITMENT_UNCOMPARABLE'],
        });
        const uuid = await linked('amount', '20000');
        const [row] = await db.query(
            `SELECT "goalAmount", "goalSnapshotAmount" FROM rebate_agreement WHERE uuid = $1`,
            [uuid],
        );
        expect(row).toEqual({ goalAmount: null, goalSnapshotAmount: '2000000' });
    });

    it('is usable only by the roles it names', async () => {
        await restrict(['head'], []);
        const as = (activeUserId: number): never => ({ activeUserId }) as never;
        expect(await code(service.saveDraft(as(7), input(), 7))).toBe('ok');
        expect(await code(service.saveDraft(as(8), input(), 8))).toBe('ROLE_NOT_ALLOWED');
    });
});
