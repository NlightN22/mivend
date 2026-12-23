import { afterAll, beforeAll, beforeEach } from 'vitest';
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

import { RebateAgreementContract } from '../../entities/rebate-agreement-contract.entity';
import { RebateSettlementAdjustment } from '../../entities/rebate-settlement-adjustment.entity';
import { RebateSettlementLine } from '../../entities/rebate-settlement-line.entity';
import { RebateSettlement } from '../../entities/rebate-settlement.entity';
import { RebateGrowthBaseService } from '../../rebate-growth-base.service';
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

export const ctx = { activeUserId: 7 } as never;
export const AGREEMENT = '22222222-2222-4222-8222-222222222222';

type Outcome = 'approved' | 'rejected';

// Real Postgres wiring of the settlement, review and approval services; registers its own hooks, one schema per suite.
export interface ReviewFixture {
    db: DataSource;
    settlements: RebateSettlementService;
    review: RebateReviewService;
    bases: RebateGrowthBaseService;
    approval: RebateSettlementApprovalService;
    run: RebateAccrualRunService;
    outbound: RebateSettlementOutboundService;
    filed: string[];
    published: string[];
    turnoverAt: Record<string, number>;
    source: FakeSalesLines;
    stored: (uuid: string) => Promise<RebateSettlement>;
    code: (work: Promise<unknown>) => Promise<string>;
    decide: (
        uuid: string,
        version: number,
        outcome: Outcome,
        comment?: string | null,
    ) => Promise<{ applied: boolean }>;
    approve: (uuid: string) => Promise<void>;
    firstQuarter: () => Promise<string>;
}

export function reviewFixture(schemaName: string): ReviewFixture {
    const { schema, extra } = testSchemaOptions(schemaName);
    const f: ReviewFixture = {
        db: undefined as unknown as DataSource,
        settlements: undefined as unknown as RebateSettlementService,
        review: undefined as unknown as RebateReviewService,
        bases: undefined as unknown as RebateGrowthBaseService,
        approval: undefined as unknown as RebateSettlementApprovalService,
        run: undefined as unknown as RebateAccrualRunService,
        outbound: undefined as unknown as RebateSettlementOutboundService,
        filed: [] as string[],
        published: [] as string[],
        turnoverAt: {} as Record<string, number>,
        source: new FakeSalesLines(),
        stored: (uuid: string): Promise<RebateSettlement> =>
            f.db.getRepository(RebateSettlement).findOneByOrFail({ uuid }),
        code: (work: Promise<unknown>): Promise<string> =>
            work.then(
                () => 'ok',
                (e: unknown) => (e instanceof RebateReviewError ? e.code : String(e)),
            ),
        decide: (uuid: string, version: number, outcome: Outcome, comment: string | null = null) =>
            f.approval.applyDecision(ctx, { settlementUuid: uuid, version, outcome, comment }),
        approve: async (uuid: string): Promise<void> => {
            await f.approval.submit(ctx, uuid, (await f.stored(uuid)).revision);
            await f.decide(uuid, (await f.stored(uuid)).revision, 'approved');
        },
        firstQuarter: async (): Promise<string> => {
            const [uuid] = await f.settlements.settleDue(ctx, AGREEMENT, '2027-04-05');
            return uuid;
        },
    };
    let counter = 0;
    const facts = {
        turnover: async (
            _c: unknown,
            _p: string,
            _cur: string,
            _from: string,
            to: string,
        ): Promise<RebateTurnover | null> =>
            f.turnoverAt[to] === undefined
                ? null
                : { amount: f.turnoverAt[to], dataDate: new Date('2027-04-01T00:00:00Z') },
    } as unknown as RebateFactPort;
    beforeAll(async () => {
        setEntityIdStrategy(new AutoIncrementIdStrategy(), [
            RebateSettlement,
            RebateSettlementAdjustment,
            RebateSettlementLine,
        ]);
        await createTestSchema(schema);
        f.db = new DataSource({
            type: 'postgres',
            ...testDataSourceConnectionOptions(),
            schema,
            extra,
            entities: [
                RebateSettlement,
                RebateSettlementAdjustment,
                RebateSettlementLine,
                RebateAgreementContract,
            ],
            synchronize: true,
        });
        await f.db.initialize();
        await f.db
            .query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, number varchar, version int default 1,
            status varchar, "periodFrom" date, "periodTo" date, "settlementInterval" varchar, "partnerUuid" uuid, currency varchar,
            scale jsonb, "limitAmount" bigint, "recipientCounterpartyId" int)`);
        await f.db
            .query(`CREATE TABLE rebate_accrual_slice ("volumeKg" numeric(15,3), "unweighedAmount" bigint, assortment jsonb, id serial primary key, uuid uuid, "agreementUuid" uuid,
            "sliceTo" date, "settlementUuid" uuid)`);
        await f.db
            .query(`CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, id serial primary key, uuid uuid, number varchar, status varchar,
            currency varchar, "periodFrom" date)`);
        await f.db
            .query(`CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "programUuid" uuid,
            "partnerUuid" uuid, "recipientCounterpartyId" int)`);
        await f.db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
        await f.db.query(
            `CREATE TABLE counterparty (id serial primary key, "erpId" varchar, "mainContractId" varchar)`,
        );
        await f.db.query(
            `CREATE TABLE contract (id serial primary key, "erpId" varchar, "counterpartyId" varchar, "organizationId" varchar, "isActive" boolean default true, "autoRenewal" boolean default false, "finishedOn" date, "validTo" date, "isCustomerContract" boolean default true, "updatedAt" timestamp default now())`,
        );
        await f.db
            .query(`CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int,
            "validFrom" date, "validTo" date)`);
        const connection = createTestConnection(f.db);
        const numbering = { next: async () => `100${String(++counter).padStart(7, '0')}` };
        const eventBus = {
            publish: async (e: { settlementUuid: string }) =>
                void f.published.push(e.settlementUuid),
        };
        await f.db
            .query(`CREATE TABLE rebate_growth_base (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
            "agreementUuid" uuid, "periodFrom" date, "periodTo" date, "baseFrom" date, "baseTo" date, "baseAmount" bigint, "minimumBase" bigint,
            "effectiveBase" bigint, "basePeriod" varchar, currency varchar, "dataDate" timestamp, source varchar,
            unique ("agreementUuid", "periodFrom", "periodTo"))`);
        f.bases = new RebateGrowthBaseService(connection, facts);
        const lines = new RebateSettlementLinesService(connection, f.source as never);
        f.settlements = new RebateSettlementService(
            connection,
            numbering as never,
            facts,
            lines,
            new RebateRecoveryService(connection, numbering as never, lines, facts as never),
            eventBus as never,
            undefined,
            f.bases,
        );
        f.review = new RebateReviewService(connection, facts, lines, undefined, f.bases);
        const port = new RebateSettlementApprovalPort();
        port.register({ enqueue: async (_c, filing) => void f.filed.push(filing.settlementUuid) });
        f.approval = new RebateSettlementApprovalService(connection, eventBus as never, port, {
            getActorErpId: async () => 'staff-1',
        } as never);
        f.run = new RebateAccrualRunService(
            connection,
            {} as never,
            f.settlements,
            eventBus as never,
        );
        f.outbound = new RebateSettlementOutboundService(connection);
    });

    afterAll(async () => {
        await f.db?.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        await f.db.query(
            `TRUNCATE rebate_agreement, rebate_growth_base, rebate_accrual_slice, rebate_settlement, rebate_settlement_adjustment, rebate_settlement_line RESTART IDENTITY`,
        );
        await f.db.query(
            `INSERT INTO rebate_agreement (uuid, number, status, "periodFrom", "periodTo", "settlementInterval", "partnerUuid", currency, scale)
             VALUES ($1, '5001', 'active', '2027-01-01', '2027-12-31', 'quarter', gen_random_uuid(), 'RUB', $2)`,
            [AGREEMENT, JSON.stringify([{ threshold: 100_000, ratePercent: 2 }])],
        );
        f.turnoverAt = { '2027-03-31': 1_000_000, '2027-06-30': 1_500_000 };
        f.published = [];
        f.filed = [];
        f.source.unknown = false;
        f.source.docs = ['2027-02-01', '2027-05-01', '2027-08-01'].map((d, i) =>
            sale(`s${i}`, d, 'p1', 100_000),
        );
    });
    return f;
}
