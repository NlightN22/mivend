import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import type { RebateFactPort } from '../../rebate-fact-source';
import { RebateRecoveryService } from '../../rebate-recovery.service';
import { RebateSettlementLinesService } from '../../rebate-settlement-lines.service';
import { RebateSettlementService } from '../../rebate-settlement.service';
import {
    createSettlementTables,
    FakeSalesLines,
    sale,
    saleReturn,
} from './settlement-lines-support';

// Real Postgres: a return after a payout is withheld once, by a negative settlement linked to the original.
const { schema, extra } = testSchemaOptions('rebate_recovery');
const ctx = {} as never;
const AGREEMENT = '22222222-2222-4222-8222-222222222222';
const SCALE = [
    { threshold: 1_000_000, ratePercent: 2 },
    { threshold: 2_000_000, ratePercent: 3 },
];

let db: DataSource;
let service: RebateSettlementService;
let lines: RebateSettlementLinesService;
let source: FakeSalesLines;
let counter = 0;
let published: string[] = [];
let turnoverAt: Record<string, number>;

const factPort = {
    turnover: async (_c: unknown, _p: string, _cur: string, _f: string, to: string) =>
        turnoverAt[to] === undefined
            ? null
            : { amount: turnoverAt[to], dataDate: new Date('2027-04-01T00:00:00Z') },
    isOutsideScope: async () => false,
} as unknown as RebateFactPort;

type Row = {
    kind: string;
    amount: string;
    settledBefore: string;
    version: number;
    linked: string | null;
    uuid: string;
};
const rows = (): Promise<Row[]> =>
    db.query(
        `SELECT kind, amount::text, "settledBefore"::text, "recalculationVersion" AS version, "correctsSettlementUuid" AS linked, uuid
           FROM rebate_settlement ORDER BY id`,
    );
const confirmAll = (): Promise<unknown> =>
    db.query(`UPDATE rebate_settlement SET status = 'confirmed'`);
const lineSum = async (uuid: string): Promise<number> =>
    Number(
        (
            await db.query(
                `SELECT COALESCE(SUM("rebateAmount"), 0)::text AS s FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
                [uuid],
            )
        )[0].s,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, version int default 1, status varchar,
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, "partnerUuid" uuid, currency varchar, scale jsonb, "limitAmount" bigint)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint, assortment jsonb, id serial primary key, uuid uuid, "agreementUuid" uuid, "agreementVersion" int,
        "sliceFrom" date, "sliceTo" date, kind varchar, "correctsSliceUuid" uuid, "factBase" bigint, "ratePercent" numeric(9,4),
        "amountAccrued" bigint, "factDataDate" timestamp, "settlementUuid" uuid, "programUuid" uuid)`);
    await createSettlementTables(db);
    const connection = createTestConnection(db);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` } as never;
    source = new FakeSalesLines();
    lines = new RebateSettlementLinesService(connection, source as never);
    const recovery = new RebateRecoveryService(connection, numbering, lines, factPort as never);
    service = new RebateSettlementService(
        connection,
        numbering,
        factPort as never,
        lines,
        recovery,
        {
            publish: async (e: { settlementUuid: string }) => void published.push(e.settlementUuid),
        } as never,
    );
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_agreement, rebate_accrual_slice, rebate_settlement, rebate_settlement_line RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, status, "periodFrom", "periodTo", "settlementInterval", "partnerUuid", currency, scale)
         VALUES ($1, 'active', '2027-01-01', '2027-12-31', 'quarter', gen_random_uuid(), 'RUB', $2)`,
        [AGREEMENT, JSON.stringify(SCALE)],
    );
    published = [];
    turnoverAt = { '2027-03-31': 2_000_000 };
    source.unknown = false;
    source.docs = [
        sale('s1', '2027-02-01', 'p1', 1_200_000),
        sale('s2', '2027-03-01', 'p2', 800_000),
    ];
});

async function settleFirstQuarter(): Promise<void> {
    await service.settleDue(ctx, AGREEMENT, '2027-04-05');
    await confirmAll();
}

describe('settlement lines', () => {
    it('allocates the amount to the sales of the period by their share, once', async () => {
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        const [first] = await rows();
        expect(first.amount).toBe('60000');
        const stored = await db.query(
            `SELECT "documentId", "rebateAmount"::text AS rebate FROM rebate_settlement_line ORDER BY "documentId"`,
        );
        expect(stored).toEqual([
            { documentId: 's1', rebate: '36000' },
            { documentId: 's2', rebate: '24000' },
        ]);
        await lines.store(ctx, first.uuid, source.docs, 60_000);
        expect(await db.query(`SELECT 1 FROM rebate_settlement_line`)).toHaveLength(2);
    });

    it('re-allocates the same lines when the payable amount changes', async () => {
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        const [first] = await rows();
        await lines.reallocate(ctx, first.uuid, 50_000);
        expect(await lineSum(first.uuid)).toBe(50_000);
    });

    it('waits while the lines are unknown and settles on the next run', async () => {
        source.unknown = true;
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-05')).toHaveLength(0);
        source.unknown = false;
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-06')).toHaveLength(1);
    });
});

describe('recovery after a payout', () => {
    it('is created confirmed, goes on to the ERP at once and needs no approval request', async () => {
        await settleFirstQuarter();
        published = [];
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
        await service.settleDue(ctx, AGREEMENT, '2027-04-20');
        const [, recovery] = await rows();
        const [row] = await db.query(
            `SELECT status, "reviewedAt" IS NOT NULL AS reviewed, "erpTransferStatus" FROM rebate_settlement WHERE uuid = $1`,
            [recovery.uuid],
        );
        expect(row).toEqual({ status: 'confirmed', reviewed: true, erpTransferStatus: 'not_sent' });
        expect(published).toEqual([recovery.uuid]);
        await service.settleDue(ctx, AGREEMENT, '2027-04-21');
        expect(published).toEqual([recovery.uuid]);
    });

    it('reclaims the whole difference when a return drops the partner below a reached step', async () => {
        await settleFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-20')).toHaveLength(1);
        const [original, recovery] = await rows();
        expect(recovery).toMatchObject({
            kind: 'recovery',
            amount: '-36000',
            settledBefore: '60000',
            version: 1,
            linked: original.uuid,
        });
        expect(await lineSum(recovery.uuid)).toBe(-36_000);
        const stored = await db.query(
            `SELECT "documentType", "baseDocumentId", "baseAmount"::text AS base FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
            [recovery.uuid],
        );
        expect(stored).toEqual([{ documentType: 'return', baseDocumentId: 's2', base: '-800000' }]);
    });

    it('reclaims the entire rebate below the first step', async () => {
        await settleFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-10', 'p1', 1_200_000, 's1'));
        await service.settleDue(ctx, AGREEMENT, '2027-04-20');
        expect((await rows())[1].amount).toBe('-60000');
    });

    it('creates one recovery for a repeat run and for parallel runs', async () => {
        await settleFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
        await Promise.all([1, 2, 3, 4].map(() => service.settleDue(ctx, AGREEMENT, '2027-04-20')));
        await service.settleDue(ctx, AGREEMENT, '2027-04-21');
        expect((await rows()).filter(r => r.kind === 'recovery')).toHaveLength(1);
    });

    it('withholds a later return in a second version with only its own lines', async () => {
        await settleFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
        await service.settleDue(ctx, AGREEMENT, '2027-04-20');
        source.docs.push(saleReturn('r2', '2027-04-25', 'p1', 400_000, 's1'));
        await service.settleDue(ctx, AGREEMENT, '2027-04-30');
        const recoveries = (await rows()).filter(r => r.kind === 'recovery');
        expect(recoveries.map(r => [r.version, r.amount])).toEqual([
            [1, '-36000'],
            [2, '-24000'],
        ]);
        const second = await db.query(
            `SELECT "documentId" FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
            [recoveries[1].uuid],
        );
        expect(second).toEqual([{ documentId: 'r2' }]);
    });

    it('counts the recovery in what the next settlement paid before, so a return is not withheld twice', async () => {
        await settleFirstQuarter();
        source.docs.push(
            saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'),
            sale('s3', '2027-05-01', 'p1', 300_000),
        );
        await service.settleDue(ctx, AGREEMENT, '2027-04-20');
        turnoverAt['2027-06-30'] = 1_500_000;
        await service.settleDue(ctx, AGREEMENT, '2027-07-05');
        const all = await rows();
        expect(all.map(r => [r.kind, r.amount, r.settledBefore])).toEqual([
            ['regular', '60000', '0'],
            ['recovery', '-36000', '60000'],
            ['regular', '6000', '24000'],
        ]);
        expect(all.reduce((sum, r) => sum + Number(r.amount), 0)).toBe(30_000);
        await confirmAll();
        await service.settleDue(ctx, AGREEMENT, '2027-07-06');
        expect((await rows()).filter(r => r.kind === 'recovery')).toHaveLength(1);
    });

    it('still withholds when the agreement has ended and no later settlement follows', async () => {
        await settleFirstQuarter();
        await db.query(`UPDATE rebate_agreement SET status = 'ended'`);
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
        expect(await service.settleDue(ctx, AGREEMENT, '2027-04-20')).toHaveLength(1);
    });

    const validReturn = (): void => {
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
    };
    it.each([
        [
            'an original that is not confirmed yet',
            async () => {
                validReturn();
                await db.query(`UPDATE rebate_settlement SET status = 'created'`);
            },
        ],
        [
            'a source that cannot say',
            async () => {
                validReturn();
                source.unknown = true;
            },
        ],
        [
            'a return that names no realization',
            async () => void source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, null)),
        ],
        [
            'a return that names a realization outside the agreement',
            async () => void source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 'old')),
        ],
        ['no return', async () => undefined],
    ])('creates nothing for %s', async (_name, arrange) => {
        await settleFirstQuarter();
        await arrange();
        await service.settleDue(ctx, AGREEMENT, '2027-04-20');
        expect((await rows()).filter(r => r.kind === 'recovery')).toHaveLength(0);
    });
});

describe('a progressive scale', () => {
    beforeEach(async () => {
        await db.query(`UPDATE rebate_agreement SET "scaleMethod" = 'progressive'`);
        turnoverAt = { '2027-03-31': 2_500_000 };
        source.docs = [
            sale('s1', '2027-02-01', 'p1', 1_200_000),
            sale('s2', '2027-03-01', 'p2', 1_300_000),
        ];
    });

    it('settles each step on its own part and spreads the total by the sale amounts', async () => {
        await service.settleDue(ctx, AGREEMENT, '2027-04-05');
        const [first] = await rows();
        expect(first.amount).toBe('35000');
        const stored = await db.query(
            `SELECT "rebateAmount"::text AS rebate FROM rebate_settlement_line ORDER BY "documentId"`,
        );
        expect(stored).toEqual([{ rebate: '16800' }, { rebate: '18200' }]);
    });

    it('takes back after a return only what the returned part earned', async () => {
        await settleFirstQuarter();
        source.docs.push(saleReturn('r1', '2027-04-10', 'p2', 800_000, 's2'));
        await service.settleDue(ctx, AGREEMENT, '2027-04-20');
        const [, recovery] = await rows();
        expect(recovery).toMatchObject({ kind: 'recovery', amount: '-21000' });
        expect(await lineSum(recovery.uuid)).toBe(-21_000);
    });
});
