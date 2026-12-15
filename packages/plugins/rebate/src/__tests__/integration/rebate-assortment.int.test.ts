import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateAccrualService } from '../../rebate-accrual.service';
import {
    RebateAgreementError,
    RebateAgreementService,
    type SaveDraftInput,
} from '../../rebate-agreement.service';
import { RebateApprovalService } from '../../rebate-approval.service';
import { RebateClientReadService } from '../../rebate-client-read.service';
import { RebateFactPort } from '../../rebate-fact-source';
import type { RebateTurnoverFilter } from '../../rebate-turnover-filter';
import { RebateSettlementService } from '../../rebate-settlement.service';

// Real Postgres: catalog names of the items, the filing, and money booked by the item count of each interval.
const { schema, extra } = testSchemaOptions('rebate_assortment');
const ctx = {} as never;
const PARTNER = '33333333-3333-4333-8333-333333333333';
const TEMPLATE = '44444444-4444-4444-8444-444444444444';
const TURNOVER_TEMPLATE = '44444444-4444-4444-8444-444444444445';

let db: DataSource;
let agreements: RebateAgreementService;
let approvals: RebateApprovalService;
let accrual: RebateAccrualService;
let settlements: RebateSettlementService;
let counter = 0;
let enqueued = 0;
// Per interval start: how many of the two items were shipped; absent means unknown.
let boughtIn: Record<string, number>;

let scopes: Record<string, RebateTurnoverFilter | 'outside' | null>;
const facts = new RebateFactPort();
facts.registerFilter({
    filter: async (_c, owner) =>
        owner.uuid in scopes
            ? scopes[owner.uuid]
            : { counterpartyIds: null, include: [], exclude: [] },
    describe: async () => ({ goods: null, counterparties: null, participants: null }),
});
facts.register({
    turnover: async () => ({ amount: 100_000, dataDate: new Date('2027-04-01T00:00:00Z') }),
    boughtItems: async (_c, _p, from, _to, items) =>
        boughtIn[from] === undefined ? null : items.map((_, i) => i < boughtIn[from]),
});

const draft = (patch: Record<string, unknown> = {}): SaveDraftInput => ({
    partnerUuid: PARTNER,
    templateUuid: TEMPLATE,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'assortment',
    scale: [{ threshold: 0, ratePercent: 2 }],
    limitAmount: null,
    goalCommitmentUuid: null,
    goalAmount: null,
    assortment: {
        target: 2,
        items: [
            { kind: 'product', entityId: '1' },
            { kind: 'category', erpId: 'g-1' },
        ],
    },
    ...patch,
});
const failure = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) =>
            e instanceof RebateAgreementError ? `${e.code}:${e.issues.join(',')}` : 'other',
    );
const activate = (uuid: string): Promise<unknown> =>
    db.query(`UPDATE rebate_agreement SET status = 'active' WHERE uuid = $1`, [uuid]);
const booked = (): Promise<Array<{ amount: string; kind: string }>> =>
    db.query(`SELECT "amountAccrued"::text AS amount, kind FROM rebate_accrual_slice ORDER BY id`);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    for (const sql of [
        `CREATE TABLE partner (id serial primary key, uuid uuid)`,
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, version int, definition jsonb, status varchar,
            "allowedRoles" jsonb NOT NULL DEFAULT '[]', "fieldRules" jsonb NOT NULL DEFAULT '[]')`,
        `CREATE TABLE rebate_agreement (id serial primary key, uuid uuid, number varchar unique, version int default 1,
            "partnerUuid" uuid, "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar default 'draft',
            "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint,
            "goalCommitmentUuid" uuid, "goalAmount" bigint, "createdByUserId" int, assortment jsonb, "recipientCounterpartyId" int, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`,
        `CREATE TABLE rebate_accrual_slice ( assortment jsonb,id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
            "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
            "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid,
            unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`,
        `CREATE TABLE rebate_settlement ( assortment jsonb,id serial primary key, uuid uuid, number varchar unique, "agreementUuid" uuid,
            "agreementVersion" int, "periodFrom" date, "periodTo" date, "factBase" bigint, "ratePercent" numeric(9,4),
            "settledBefore" bigint, amount bigint, "adjustmentAmount" bigint default 0, "programUuid" uuid,
            unique ("agreementUuid", "periodFrom", "periodTo"))`,
        `CREATE TABLE rebate_program (id serial primary key, uuid uuid, number varchar, status varchar, "periodFrom" date, "periodTo" date)`,
        `CREATE TABLE rebate_program_participation (id serial primary key, "programUuid" uuid, "partnerUuid" uuid, status varchar)`,
        `CREATE TABLE customer ("userId" int, "customFieldsCounterpartyid" int, "deletedAt" timestamp)`,
        `CREATE TABLE partner_counterparty ("partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
        `INSERT INTO customer VALUES (11, 1, null), (12, 2, null)`,
        `INSERT INTO partner_counterparty VALUES (1, 1, '2020-01-01', null)`,
        `CREATE TABLE product (id int primary key, "customFieldsExternalid" varchar, "deletedAt" timestamp)`,
        `CREATE TABLE product_translation (id serial primary key, "baseId" int, "languageCode" varchar, name varchar)`,
        `CREATE TABLE manufacturer (id int primary key, "externalId" varchar, name varchar)`,
        `CREATE TABLE collection_translation (id serial primary key, "baseId" int, "languageCode" varchar, name varchar, slug varchar)`,
        `INSERT INTO product VALUES (1, 'p-1', null)`,
        `INSERT INTO product_translation ("baseId", "languageCode", name) VALUES (1, 'en', 'Item one'), (1, 'ru', 'Позиция один')`,
        `INSERT INTO collection_translation ("baseId", "languageCode", name, slug) VALUES (5, 'ru', 'Группа', 'cat-g-1')`,
    ]) {
        await db.query(sql);
    }
    const connection = createTestConnection(db);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
    agreements = new RebateAgreementService(connection, numbering as never);
    approvals = new RebateApprovalService(
        connection,
        agreements,
        { enqueue: async () => void (enqueued += 1) } as never,
        { getActorErpId: async () => 'erp-1' } as never,
        facts,
    );
    accrual = new RebateAccrualService(connection, facts);
    settlements = new RebateSettlementService(connection, numbering as never, facts);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    boughtIn = {};
    scopes = {};
    enqueued = 0;
    await db.query(
        `TRUNCATE partner, rebate_template, rebate_agreement, rebate_accrual_slice, rebate_settlement RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
    await db.query(
        `INSERT INTO rebate_template (uuid, version, definition, status) VALUES ($1, 1, $2, 'published')`,
        [TURNOVER_TEMPLATE, JSON.stringify({ metrics: ['turnover'], intervals: ['quarter'] })],
    );
    await db.query(
        `INSERT INTO rebate_template (uuid, version, definition, status, "fieldRules") VALUES ($1, 1, $2, 'published', $3)`,
        [
            TEMPLATE,
            JSON.stringify({ metrics: ['assortment'], intervals: ['quarter'] }),
            JSON.stringify([
                { field: 'goalAmount', presence: 'required', default: null, min: null, max: null },
            ]),
        ],
    );
});

describe('assortment rebate on real Postgres', () => {
    it('stores the items under their catalog names and refuses an unknown one', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        const [row] = await db.query(`SELECT assortment FROM rebate_agreement WHERE uuid = $1`, [
            uuid,
        ]);
        expect(row.assortment).toEqual({
            target: 2,
            items: [
                { kind: 'product', erpId: 'p-1', name: 'Позиция один' },
                { kind: 'category', erpId: 'g-1', name: 'Группа' },
            ],
        });
        const unknown = draft({
            assortment: { target: 1, items: [{ kind: 'brand', entityId: '9' }] },
        });
        expect(await failure(agreements.saveDraft(ctx, unknown, null))).toContain(
            'ASSORTMENT_ITEM_UNKNOWN',
        );
    });

    it('files the agreement for approval once', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        expect(await failure(approvals.submit(ctx, uuid))).toBe('ok');
        expect(enqueued).toBe(1);
        const [row] = await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [uuid]);
        expect(row.status).toBe('approval');
    });

    it('accrues only when the target is met, reverses when returns undo it, books nothing unknown', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        await activate(uuid);
        expect(await accrual.accrue(ctx, uuid, '2027-01-10')).toBe('unknown');
        boughtIn = { '2027-01-01': 1 };
        expect(await accrual.accrue(ctx, uuid, '2027-01-20')).toBe('unchanged');
        boughtIn = { '2027-01-01': 2 };
        expect(await accrual.accrue(ctx, uuid, '2027-02-01')).toBe('accrued');
        boughtIn = { '2027-01-01': 1 };
        expect(await accrual.accrue(ctx, uuid, '2027-02-10')).toBe('reversed');
        expect(await booked()).toEqual([
            { amount: '2000', kind: 'accrual' },
            { amount: '-2000', kind: 'reversal' },
        ]);
        const counts = await db.query(`SELECT assortment FROM rebate_accrual_slice ORDER BY id`);
        expect(counts.map((r: { assortment: unknown }) => r.assortment)).toEqual([
            { met: 2, total: 2, target: 2 },
            { met: 1, total: 2, target: 2 },
        ]);
    });

    it('closes the ended interval and starts the next one from zero', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        await activate(uuid);
        boughtIn = { '2027-01-01': 2, '2027-04-01': 2 };
        await accrual.accrue(ctx, uuid, '2027-04-05');
        expect(await booked()).toEqual([
            { amount: '2000', kind: 'accrual' },
            { amount: '2000', kind: 'accrual' },
        ]);
        expect(await accrual.accrue(ctx, uuid, '2027-04-09')).toBe('unchanged');
    });

    it('settles each interval on its own turnover and subtracts nothing paid before', async () => {
        const uuid = await agreements.saveDraft(ctx, draft({ limitAmount: 3000 }), null);
        await activate(uuid);
        boughtIn = { '2027-01-01': 2, '2027-04-01': 1, '2027-07-01': 2 };
        await settlements.settleDue(ctx, uuid, '2027-10-01');
        await settlements.settleDue(ctx, uuid, '2027-10-02');
        const rows = await db.query(
            `SELECT "periodFrom"::text AS "from", amount::text, "settledBefore"::text AS before FROM rebate_settlement ORDER BY id`,
        );
        // The third quarter is cut by what is left of the limit; the unmet second one creates nothing.
        expect(rows).toEqual([
            { from: '2027-01-01', amount: '2000', before: '0' },
            { from: '2027-07-01', amount: '1000', before: '0' },
        ]);
        const [first] = await db.query(`SELECT assortment FROM rebate_settlement ORDER BY id`);
        expect(first.assortment).toEqual({ met: 2, total: 2, target: 2 });
    });

    it('shows a client its own item count and what is missing, without ERP ids, and nothing to a stranger', async () => {
        const uuid = await agreements.saveDraft(ctx, draft(), null);
        await activate(uuid);
        await db.query(`UPDATE rebate_agreement SET "publishedToClient" = true`);
        const year = new Date().getUTCFullYear();
        await db.query(`UPDATE rebate_agreement SET "periodFrom" = $1, "periodTo" = $2`, [
            `${year}-01-01`,
            `${year}-12-31`,
        ]);
        boughtIn = Object.fromEntries(
            ['01', '04', '07', '10'].map(month => [`${year}-${month}-01`, 1]),
        );
        const client = new RebateClientReadService(createTestConnection(db), facts);
        const own = await client.progress({ activeUserId: 11 } as never, uuid);
        expect(own).toMatchObject({ ratePercent: 0, amountIfEndedNow: 0, goalPercent: null });
        expect(own?.assortment).toMatchObject({ bought: 1, target: 2, total: 2, met: false });
        expect(own?.assortment?.missing.map(i => i.name)).toEqual(['Группа']);
        expect(await client.progress({ activeUserId: 12 } as never, uuid)).toBeNull();
    });

    describe('the guard against paying twice (#503)', () => {
        const turnoverDraft = (patch: Record<string, unknown> = {}): SaveDraftInput =>
            draft({
                templateUuid: TURNOVER_TEMPLATE,
                metric: 'turnover',
                scale: [{ threshold: 0, ratePercent: 1 }],
                assortment: null,
                ...patch,
            });
        const goods = (...productIds: string[]): RebateTurnoverFilter => ({
            counterpartyIds: null,
            include: [{ productIds }],
            exclude: [],
        });
        const numberOf = async (uuid: string): Promise<string> =>
            (await db.query(`SELECT number FROM rebate_agreement WHERE uuid = $1`, [uuid]))[0]
                .number;

        it('refuses a second agreement of another metric whose period and unknown scope overlap', async () => {
            const turnover = await agreements.saveDraft(ctx, turnoverDraft(), null);
            const assortment = await agreements.saveDraft(ctx, draft(), null);
            expect(await failure(approvals.submit(ctx, turnover))).toBe('ok');
            expect(await failure(approvals.submit(ctx, assortment))).toBe(
                `OVERLAP:${await numberOf(turnover)}`,
            );
            const [row] = await db.query(`SELECT status FROM rebate_agreement WHERE uuid = $1`, [
                assortment,
            ]);
            expect(row.status).toBe('draft');
        });

        it('files when the period is apart or the goods are provably apart', async () => {
            const turnover = await agreements.saveDraft(ctx, turnoverDraft(), null);
            expect(await failure(approvals.submit(ctx, turnover))).toBe('ok');
            const later = await agreements.saveDraft(
                ctx,
                draft({ periodFrom: '2028-01-01', periodTo: '2028-12-31' }),
                null,
            );
            expect(await failure(approvals.submit(ctx, later))).toBe('ok');
            const apart = await agreements.saveDraft(ctx, draft(), null);
            scopes[turnover] = goods('p-a');
            scopes[apart] = goods('p-b');
            expect(await failure(approvals.submit(ctx, apart))).toBe('ok');
        });

        it('refuses when the goods overlap, and when an agreement is in the same scope', async () => {
            const turnover = await agreements.saveDraft(ctx, turnoverDraft(), null);
            expect(await failure(approvals.submit(ctx, turnover))).toBe('ok');
            const assortment = await agreements.saveDraft(ctx, draft(), null);
            scopes[turnover] = goods('p-a', 'p-b');
            scopes[assortment] = goods('p-b');
            expect(await failure(approvals.submit(ctx, assortment))).toBe(
                `OVERLAP:${await numberOf(turnover)}`,
            );
        });
    });
});
