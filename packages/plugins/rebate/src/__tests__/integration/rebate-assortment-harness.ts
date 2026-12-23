import { afterAll, beforeAll, beforeEach } from 'vitest';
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
import { RebateFactPort } from '../../rebate-fact-source';
import { RebateGrowthBaseService } from '../../rebate-growth-base.service';
import type { RebateTurnoverFilter } from '../../rebate-turnover-filter';
import { RebateRecoveryService } from '../../rebate-recovery.service';
import { RebateSettlementLinesService } from '../../rebate-settlement-lines.service';
import { RebateSettlementService } from '../../rebate-settlement.service';
import { RebateOverlapApprovalPort } from '../../overlap/rebate-overlap-approval.port';
import { RebateOverlapService } from '../../overlap/rebate-overlap.service';
import { RebateOverlapShareService } from '../../overlap/rebate-overlap-share.service';
import { createSettlementTables, FakeSalesLines, sale } from './settlement-lines-support';

// Real Postgres: catalog names of the items, the filing, and money booked by the item count of each interval.
const { schema, extra } = testSchemaOptions('rebate_assortment');
export const ctx = {} as never;
export const PARTNER = '33333333-3333-4333-8333-333333333333';
export const TEMPLATE = '44444444-4444-4444-8444-444444444444';
export const GROWTH_TEMPLATE = '44444444-4444-4444-8444-444444444446';
export const TURNOVER_TEMPLATE = '44444444-4444-4444-8444-444444444445';

export let db: DataSource;
export let agreements: RebateAgreementService;
export let approvals: RebateApprovalService;
export let accrual: RebateAccrualService;
export let settlements: RebateSettlementService;
export let overlaps: RebateOverlapService;
export let growthBases: RebateGrowthBaseService;
export const signedAnswer = { refuse: false, blocked: false };
const signedGate = {
    assertCanFile: async (): Promise<void> => {
        if (signedAnswer.refuse) throw new RebateAgreementError('SIGNED_DOCUMENT_REQUIRED', ['7']);
    },
    blocksActivation: async (): Promise<boolean> => signedAnswer.blocked,
};
export const overlapPort = new RebateOverlapApprovalPort();
export const overlapRequests: string[] = [];
export const source = new FakeSalesLines();
let counter = 0;
export let enqueued = 0;
// Per interval start: how many of the two items were shipped; absent means unknown.
let boughtIn: Record<string, number> = {};
export const setBought = (value: Record<string, number>): void => {
    boughtIn = value;
};

export let scopes: Record<string, RebateTurnoverFilter | 'outside' | null>;
export const facts = new RebateFactPort();
facts.registerFilter({
    filter: async (_c, owner) =>
        owner.uuid in scopes
            ? scopes[owner.uuid]
            : { counterpartyIds: null, include: [], exclude: [] },
    describe: async () => ({ goods: null, counterparties: null, participants: null }),
});
// Turnover by window start; a window not listed has 100 000, null is an unknown source.
let turnoverFrom: Record<string, number | null> = {};
export const setTurnover = (value: Record<string, number | null>): void => {
    turnoverFrom = value;
};
export const turnoverReads: string[] = [];
// Shared module caches carry a file's own registration into later files of a worker, so each file starts from these.
export const registerHarnessFacts = (): void =>
    facts.register({
        turnover: async (_c, _p, _cur, from) => {
            turnoverReads.push(from);
            const amount = from in turnoverFrom ? turnoverFrom[from] : 100_000;
            return amount === null ? null : { amount, dataDate: new Date('2027-04-01T00:00:00Z') };
        },
        boughtItems: async (_c, _p, from, _to, items) =>
            boughtIn[from] === undefined ? null : items.map((_, i) => i < boughtIn[from]),
    });
registerHarnessFacts();

export const draft = (patch: Record<string, unknown> = {}): SaveDraftInput => ({
    partnerUuid: PARTNER,
    templateUuid: TEMPLATE,
    currency: 'RUB',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'assortment',
    scale: [{ threshold: 0, ratePercent: 2 }],
    limitAmount: null,
    goalPartnerCommitmentUuid: null,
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
export const failure = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) =>
            e instanceof RebateAgreementError ? `${e.code}:${e.issues.join(',')}` : 'other',
    );
export const activate = (uuid: string): Promise<unknown> =>
    db.query(`UPDATE rebate_agreement SET status = 'active' WHERE uuid = $1`, [uuid]);
export const booked = (): Promise<Array<{ amount: string; kind: string }>> =>
    db.query(`SELECT "amountAccrued"::text AS amount, kind FROM rebate_accrual_slice ORDER BY id`);

export function installAssortmentHarness(): void {
    beforeAll(async () => {
        registerHarnessFacts();
        await createTestSchema(schema);
        db = new DataSource({
            type: 'postgres',
            ...testDataSourceConnectionOptions(),
            schema,
            extra,
        });
        await db.initialize();
        for (const sql of [
            `CREATE TABLE partner (id serial primary key, uuid uuid)`,
            `CREATE TABLE rebate_template (id serial primary key, uuid uuid, version int, definition jsonb, status varchar,
            "allowedRoles" jsonb NOT NULL DEFAULT '[]', "fieldRules" jsonb NOT NULL DEFAULT '[]')`,
            `CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, id serial primary key, uuid uuid, number varchar unique, version int default 1,
            "partnerUuid" uuid, "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar default 'draft',
            "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint,
            "goalPartnerCommitmentUuid" uuid, "goalSnapshotAmount" bigint, "goalAmount" bigint, "scopeUuid" uuid, "createdByUserId" int, "approvalRequestId" varchar, assortment jsonb, growth jsonb, "recipientCounterpartyId" int, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`,
            `CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar, "partnerId" int, kind varchar, currency varchar,
            target numeric(18,3), status varchar, "validFrom" date, "validTo" date)`,
            `CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint,  assortment jsonb,id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
            "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
            "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid, "overlapTrace" jsonb,
            unique ("agreementUuid", "agreementVersion", "sliceFrom", "sliceTo", kind))`,
            `CREATE TABLE rebate_growth_base (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
            "agreementUuid" uuid, "periodFrom" date, "periodTo" date, "baseFrom" date, "baseTo" date, "baseAmount" bigint, "minimumBase" bigint,
            "effectiveBase" bigint, "basePeriod" varchar, currency varchar, "dataDate" timestamp, source varchar,
            unique ("agreementUuid", "periodFrom", "periodTo"))`,
            `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', id serial primary key, uuid uuid, number varchar, status varchar, "periodFrom" date, "periodTo" date)`,
            `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, "programUuid" uuid, "partnerUuid" uuid, status varchar)`,
            `CREATE TABLE applicability_scope (id serial primary key, "ownerUuid" uuid, purpose varchar, version int default 1)`,
            `CREATE TABLE rebate_overlap_approval (id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, status varchar default 'approval',
            mode varchar, "capPercent" numeric(9,4), priority jsonb, items jsonb, currency varchar, "totalPayout" bigint, "approvalRequestId" varchar,
            "createdByUserId" int, "createdAt" timestamp default now(), "updatedAt" timestamp default now())`,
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
        await createSettlementTables(db);
        const connection = createTestConnection(db);
        const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
        agreements = new RebateAgreementService(connection, numbering as never);
        approvals = new RebateApprovalService(
            connection,
            agreements,
            { enqueue: async () => void (enqueued += 1) } as never,
            { getActorErpId: async () => 'erp-1' } as never,
            facts,
            signedGate as never,
        );
        growthBases = new RebateGrowthBaseService(connection, facts);
        const share = new RebateOverlapShareService(connection, facts, growthBases);
        accrual = new RebateAccrualService(connection, facts, share);
        overlaps = new RebateOverlapService(
            connection,
            numbering as never,
            overlapPort,
            { getActorErpId: async () => 'erp-1' } as never,
            facts,
        );
        const lines = new RebateSettlementLinesService(connection, source as never);
        settlements = new RebateSettlementService(
            connection,
            numbering as never,
            facts,
            lines,
            new RebateRecoveryService(
                connection,
                numbering as never,
                lines,
                facts as never,
                share,
                growthBases,
            ),
            { publish: async () => undefined } as never,
            share,
            growthBases,
        );
    });

    afterAll(async () => {
        await db?.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        signedAnswer.refuse = false;
        signedAnswer.blocked = false;
        boughtIn = {};
        turnoverFrom = {};
        turnoverReads.length = 0;
        source.docs = ['2027-02-01', '2027-05-01', '2027-08-01', '2027-11-01'].map((d, i) =>
            sale(`s${i}`, d, 'p1', 100_000),
        );
        scopes = {};
        enqueued = 0;
        source.itemProducts = { 'product:p-1': ['p1'], 'category:g-1': ['p2'] };
        await db.query(
            `TRUNCATE partner, rebate_template, rebate_growth_base, rebate_agreement, rebate_accrual_slice, rebate_settlement, rebate_settlement_line, rebate_overlap_approval, applicability_scope RESTART IDENTITY`,
        );
        await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
        await db.query(
            `INSERT INTO rebate_template (uuid, version, definition, status) VALUES ($1, 1, $2, 'published')`,
            [TURNOVER_TEMPLATE, JSON.stringify({ metrics: ['turnover'], intervals: ['quarter'] })],
        );
        await db.query(
            `INSERT INTO rebate_template (uuid, version, definition, status) VALUES ($1, 1, $2, 'published')`,
            [
                GROWTH_TEMPLATE,
                JSON.stringify({ metrics: ['growth'], intervals: ['quarter', 'year'] }),
            ],
        );
        await db.query(
            `INSERT INTO rebate_template (uuid, version, definition, status, "fieldRules") VALUES ($1, 1, $2, 'published', $3)`,
            [
                TEMPLATE,
                JSON.stringify({ metrics: ['assortment'], intervals: ['quarter'] }),
                JSON.stringify([
                    {
                        field: 'goalAmount',
                        presence: 'required',
                        default: null,
                        min: null,
                        max: null,
                    },
                ]),
            ],
        );
    });
}
