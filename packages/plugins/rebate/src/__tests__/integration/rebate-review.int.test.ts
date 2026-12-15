import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateSettlementAdjustment } from '../../entities/rebate-settlement-adjustment.entity';
import { RebateSettlementLine } from '../../entities/rebate-settlement-line.entity';
import { RebateSettlement } from '../../entities/rebate-settlement.entity';
import { RebateRecoveryService } from '../../rebate-recovery.service';
import { RebateSettlementLinesService } from '../../rebate-settlement-lines.service';
import { FakeSalesLines, sale } from './settlement-lines-support';
import { RebateAccrualRunService } from '../../rebate-accrual-run.service';
import type { RebateFactPort, RebateTurnover } from '../../rebate-fact-source';
import { RebateReviewError } from '../../rebate-review-error';
import { RebateReviewService } from '../../rebate-review.service';
import { RebateSettlementApprovalPort } from '../../rebate-settlement-approval.port';
import { RebateSettlementApprovalService } from '../../rebate-settlement-approval.service';
import { RebateSettlementOutboundService } from '../../rebate-settlement-outbound.service';
import { RebateSettlementService } from '../../rebate-settlement.service';

// Real Postgres: preparation and approval of a calculation; no step here ever gets an answer from the ERP.
const { schema, extra } = testSchemaOptions('rebate_review');
const ctx = { activeUserId: 7 } as never;
const AGREEMENT = '22222222-2222-4222-8222-222222222222';

let db: DataSource;
let settlements: RebateSettlementService;
let review: RebateReviewService;
let approval: RebateSettlementApprovalService;
let filed: string[];
let run: RebateAccrualRunService;
let outbound: RebateSettlementOutboundService;
let counter = 0;
let turnoverAt: Record<string, number>;
let published: string[];
const source = new FakeSalesLines();

const facts = {
    turnover: async (
        _c: unknown,
        _p: string,
        _cur: string,
        _from: string,
        to: string,
    ): Promise<RebateTurnover | null> =>
        turnoverAt[to] === undefined
            ? null
            : { amount: turnoverAt[to], dataDate: new Date('2027-04-01T00:00:00Z') },
} as unknown as RebateFactPort;

const stored = (uuid: string): Promise<RebateSettlement> =>
    db.getRepository(RebateSettlement).findOneByOrFail({ uuid });
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) => (e instanceof RebateReviewError ? e.code : String(e)),
    );
type Outcome = 'approved' | 'rejected';
const decide = (uuid: string, version: number, outcome: Outcome, comment: string | null = null) =>
    approval.applyDecision(ctx, { settlementUuid: uuid, version, outcome, comment });
async function approve(uuid: string): Promise<void> {
    await approval.submit(ctx, uuid, (await stored(uuid)).revision);
    await decide(uuid, (await stored(uuid)).revision, 'approved');
}
async function firstQuarter(): Promise<string> {
    const [uuid] = await settlements.settleDue(ctx, AGREEMENT, '2027-04-05');
    return uuid;
}

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [
        RebateSettlement,
        RebateSettlementAdjustment,
        RebateSettlementLine,
    ]);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [RebateSettlement, RebateSettlementAdjustment, RebateSettlementLine],
        synchronize: true,
    });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_agreement (assortment jsonb, metric varchar, id serial primary key, uuid uuid, number varchar, version int default 1,
        status varchar, "periodFrom" date, "periodTo" date, "settlementInterval" varchar, "partnerUuid" uuid, currency varchar,
        scale jsonb, "limitAmount" bigint, "recipientCounterpartyId" int)`);
    await db.query(`CREATE TABLE rebate_accrual_slice ( assortment jsonb,id serial primary key, uuid uuid, "agreementUuid" uuid,
        "sliceTo" date, "settlementUuid" uuid)`);
    await db.query(`CREATE TABLE rebate_program (assortment jsonb, id serial primary key, uuid uuid, number varchar, status varchar,
        currency varchar, "periodFrom" date)`);
    await db.query(`CREATE TABLE rebate_program_participation (id serial primary key, uuid uuid, "programUuid" uuid,
        "partnerUuid" uuid, "recipientCounterpartyId" int)`);
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE counterparty (id serial primary key, "erpId" varchar, "mainContractId" varchar)`,
    );
    await db.query(
        `CREATE TABLE contract (id serial primary key, "erpId" varchar, "counterpartyId" varchar, "organizationId" varchar)`,
    );
    await db.query(`CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int,
        "validFrom" date, "validTo" date)`);
    const connection = createTestConnection(db);
    const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
    const eventBus = {
        publish: async (e: { settlementUuid: string }) => void published.push(e.settlementUuid),
    };
    const lines = new RebateSettlementLinesService(connection, source as never);
    settlements = new RebateSettlementService(
        connection,
        numbering as never,
        facts,
        lines,
        new RebateRecoveryService(connection, numbering as never, lines),
    );
    review = new RebateReviewService(connection, facts, lines);
    const port = new RebateSettlementApprovalPort();
    port.register({ enqueue: async (_c, f) => void filed.push(f.settlementUuid) });
    approval = new RebateSettlementApprovalService(connection, eventBus as never, port, {
        getActorErpId: async () => 'staff-1',
    } as never);
    run = new RebateAccrualRunService(connection, {} as never, settlements, eventBus as never);
    outbound = new RebateSettlementOutboundService(connection);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_agreement, rebate_accrual_slice, rebate_settlement, rebate_settlement_adjustment, rebate_settlement_line RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, status, "periodFrom", "periodTo", "settlementInterval", "partnerUuid", currency, scale)
         VALUES ($1, '5001', 'active', '2027-01-01', '2027-12-31', 'quarter', gen_random_uuid(), 'RUB', $2)`,
        [AGREEMENT, JSON.stringify([{ threshold: 100_000, ratePercent: 2 }])],
    );
    turnoverAt = { '2027-03-31': 1_000_000, '2027-06-30': 1_500_000 };
    published = [];
    filed = [];
    source.unknown = false;
    source.docs = ['2027-02-01', '2027-05-01', '2027-08-01'].map((d, i) =>
        sale(`s${i}`, d, 'p1', 100_000),
    );
});

describe('approval of a settlement', () => {
    it('confirms on approval and calculates the next period while the ERP has never replied', async () => {
        const first = await firstQuarter();
        expect(published).toEqual([]);
        expect(await outbound.load(ctx, first)).toBeNull();
        await approve(first);
        expect((await outbound.load(ctx, first))?.amount).toBe(20_000);
        const [second] = await settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        await approve(second);
        expect(await stored(first)).toMatchObject({ erpTransferStatus: 'not_sent' });
        expect(await stored(second)).toMatchObject({
            amount: 10_000,
            status: 'confirmed',
            erpTransferStatus: 'not_sent',
        });
        expect(published).toEqual([first, second]);
    });

    it('calculates the next period while the earlier one is still unchecked', async () => {
        await firstQuarter();
        expect(await settlements.settleDue(ctx, AGREEMENT, '2027-07-05')).toHaveLength(1);
    });

    it('files one version for parallel submissions and freezes the calculation', async () => {
        const uuid = await firstQuarter();
        const results = await Promise.all([1, 2, 3].map(() => code(approval.submit(ctx, uuid, 0))));
        expect(results.filter(r => r === 'ok')).toHaveLength(1);
        expect(filed).toEqual([uuid]);
        expect(await stored(uuid)).toMatchObject({ status: 'approval', revision: 1 });
        expect(await code(review.adjust(ctx, uuid, 1, 100, 'late'))).toBe('ON_APPROVAL');
        expect(await code(review.recalculate(ctx, uuid, 1))).toBe('ON_APPROVAL');
    });

    it('sends one event for parallel results and keeps the result final', async () => {
        const uuid = await firstQuarter();
        await approval.submit(ctx, uuid, 0);
        const results = await Promise.all([1, 2, 3, 4].map(() => decide(uuid, 1, 'approved')));
        expect(results.filter(r => r.applied)).toHaveLength(1);
        expect(published).toEqual([uuid]);
        expect((await decide(uuid, 1, 'rejected', 'late')).applied).toBe(false);
        expect(await code(review.adjust(ctx, uuid, 2, 100, 'late'))).toBe('ALREADY_CONFIRMED');
    });

    it('lets only one of two concurrent writers change what both have seen', async () => {
        const uuid = await firstQuarter();
        const results = await Promise.all([
            code(review.adjust(ctx, uuid, 0, -500, 'a')),
            code(review.adjust(ctx, uuid, 0, -700, 'b')),
            code(approval.submit(ctx, uuid, 0)),
        ]);
        expect(results.filter(r => r === 'ok')).toHaveLength(1);
        const row = await stored(uuid);
        const [{ total }] = await db.query(
            `SELECT COALESCE(SUM(amount), 0)::int AS total FROM rebate_settlement_adjustment`,
        );
        expect(row.adjustmentAmount).toBe(total);
        expect(row.revision).toBe(1);
    });

    it('returns a rejected calculation with the comment for a higher version', async () => {
        const uuid = await firstQuarter();
        await approval.submit(ctx, uuid, 0);
        await decide(uuid, 1, 'rejected', 'check the base');
        expect(await stored(uuid)).toMatchObject({
            status: 'returned',
            reviewNote: 'check the base',
            revision: 2,
        });
        expect(published).toEqual([]);
        await review.adjust(ctx, uuid, 2, -5_000, 'excluded goods');
        await approval.submit(ctx, uuid, 3);
        expect((await decide(uuid, 1, 'approved')).applied).toBe(false);
        await decide(uuid, 4, 'approved');
        expect((await outbound.load(ctx, uuid))?.amount).toBe(15_000);
    });

    it('keeps an adjustment out of the next period and refuses a negative result', async () => {
        const uuid = await firstQuarter();
        expect(await code(review.adjust(ctx, uuid, 0, -20_001, 'x'))).toBe('ADJUSTMENT_NEGATIVE');
        await review.adjust(ctx, uuid, 0, -5_000, 'x');
        const [second] = await settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect((await stored(second)).amount).toBe(10_000);
    });

    it('never lets adjustments and later periods exceed the limit', async () => {
        await db.query(`UPDATE rebate_agreement SET "limitAmount" = 28000`);
        const uuid = await firstQuarter();
        expect(await code(review.adjust(ctx, uuid, 0, 9_000, 'x'))).toBe('ADJUSTMENT_OVER_LIMIT');
        await review.adjust(ctx, uuid, 0, 3_000, 'x');
        const [second] = await settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect((await stored(second)).amount).toBe(5_000);
    });

    it('refuses to submit a calculation adjusted to nothing', async () => {
        const uuid = await firstQuarter();
        await review.adjust(ctx, uuid, 0, -20_000, 'x');
        expect(await code(approval.submit(ctx, uuid, 1))).toBe('NOTHING_PAYABLE');
        expect(await stored(uuid)).toMatchObject({ status: 'created', revision: 1 });
        expect(filed).toEqual([]);
    });

    it('lets an unchanged returned calculation be submitted again', async () => {
        const uuid = await firstQuarter();
        await approval.submit(ctx, uuid, 0);
        await decide(uuid, 1, 'rejected', 'explain');
        await approval.submit(ctx, uuid, 2);
        expect(await stored(uuid)).toMatchObject({ status: 'approval', revision: 3 });
    });

    it('recalculates the latest unconfirmed period from the current facts only', async () => {
        const uuid = await firstQuarter();
        turnoverAt['2027-03-31'] = 800_000;
        await approval.submit(ctx, uuid, 0);
        await decide(uuid, 1, 'rejected', 'late returns');
        await review.recalculate(ctx, uuid, 2);
        expect(await stored(uuid)).toMatchObject({
            amount: 16_000,
            factBase: 800_000,
            status: 'created',
            reviewNote: null,
        });
        delete turnoverAt['2027-03-31'];
        expect(await code(review.recalculate(ctx, uuid, 3))).toBe('FACT_UNKNOWN');
        turnoverAt['2027-03-31'] = 800_000;
        await settlements.settleDue(ctx, AGREEMENT, '2027-07-05');
        expect(await code(review.recalculate(ctx, uuid, 3))).toBe('NOT_LATEST');
    });

    it('re-publishes only confirmed settlements that were not acknowledged', async () => {
        const uuid = await firstQuarter();
        await db.query(`UPDATE rebate_settlement SET "createdAt" = now() - interval '2 days'`);
        await run['republishUnsent'](ctx);
        expect(published).toEqual([]);
        await approve(uuid);
        await db.query(`UPDATE rebate_settlement SET "reviewedAt" = now() - interval '2 days'`);
        published = [];
        await run['republishUnsent'](ctx);
        expect(published).toEqual([uuid]);
    });
});

describe('recipient that left the partner', () => {
    async function named(): Promise<string> {
        await db.query(`TRUNCATE partner, counterparty, partner_counterparty RESTART IDENTITY`);
        await db.query(`INSERT INTO partner (uuid) SELECT "partnerUuid" FROM rebate_agreement`);
        await db.query(`INSERT INTO counterparty ("erpId") VALUES ('cp-1')`);
        await db.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo")
             VALUES (1, 1, '2020-01-01', NULL)`,
        );
        await db.query(`UPDATE rebate_agreement SET "recipientCounterpartyId" = 1`);
        return firstQuarter();
    }
    const leave = (): Promise<unknown> =>
        db.query(`UPDATE partner_counterparty SET "validTo" = current_date`);

    it('goes to approval while the recipient belongs to the partner', async () => {
        const uuid = await named();
        expect(await code(approval.submit(ctx, uuid, 0))).toBe('ok');
        expect(filed).toEqual([uuid]);
    });

    it('is held back from approval with a reason, and the recipient is not replaced', async () => {
        const uuid = await named();
        await leave();
        expect(await code(approval.submit(ctx, uuid, 0))).toBe('RECIPIENT_LEFT_PARTNER');
        expect(filed).toEqual([]);
        expect(await stored(uuid)).toMatchObject({ status: 'created', revision: 0 });
        const [{ id }] = await db.query(
            `SELECT "recipientCounterpartyId" AS id FROM rebate_agreement`,
        );
        expect(id).toBe(1);
    });

    it('is not handed to the ERP when the recipient leaves after the approval', async () => {
        const uuid = await named();
        await approve(uuid);
        expect((await outbound.load(ctx, uuid))?.recipientErpId).toBe('cp-1');
        await leave();
        expect((await outbound.load(ctx, uuid))?.recipientErpId).toBeNull();
    });

    it('goes again once the recipient is a counterparty of the partner again', async () => {
        const uuid = await named();
        await leave();
        expect(await code(approval.submit(ctx, uuid, 0))).toBe('RECIPIENT_LEFT_PARTNER');
        await db.query(`UPDATE partner_counterparty SET "validTo" = NULL`);
        expect(await code(approval.submit(ctx, uuid, 0))).toBe('ok');
    });

    describe('lines follow the payable amount', () => {
        const lineSum = async (uuid: string): Promise<number> =>
            Number(
                (
                    await db.query(
                        `SELECT COALESCE(SUM("rebateAmount"), 0)::text AS s FROM rebate_settlement_line WHERE "settlementUuid" = $1`,
                        [uuid],
                    )
                )[0].s,
            );

        it('re-allocates after an adjustment and after a recalculation', async () => {
            const uuid = await firstQuarter();
            expect(await lineSum(uuid)).toBe(20_000);
            await review.adjust(ctx, uuid, 0, -5_000, 'excluded goods');
            expect(await lineSum(uuid)).toBe(15_000);
            turnoverAt['2027-03-31'] = 1_500_000;
            await review.recalculate(ctx, uuid, 1);
            expect(await lineSum(uuid)).toBe(25_000);
        });

        it('keeps the calculation when the lines cannot be fetched', async () => {
            const uuid = await firstQuarter();
            source.unknown = true;
            expect(await code(review.recalculate(ctx, uuid, 0))).toBe('FACT_UNKNOWN');
            expect(await lineSum(uuid)).toBe(20_000);
        });

        it('refuses to adjust, recalculate or submit a recovery as a payout', async () => {
            const uuid = await firstQuarter();
            await db.query(
                `UPDATE rebate_settlement SET kind = 'recovery', amount = -3000 WHERE uuid = $1`,
                [uuid],
            );
            expect(await code(review.adjust(ctx, uuid, 0, -100, 'x'))).toBe('RECOVERY_FIXED');
            expect(await code(review.recalculate(ctx, uuid, 0))).toBe('RECOVERY_FIXED');
            expect(await code(approval.submit(ctx, uuid, 0))).toBe('ok');
            await db.query(
                `UPDATE rebate_settlement SET kind = 'recovery', amount = 3000, status = 'created' WHERE uuid = $1`,
                [uuid],
            );
            expect(await code(approval.submit(ctx, uuid, (await stored(uuid)).revision))).toBe(
                'NOTHING_PAYABLE',
            );
        });
    });
});
