import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    RebateReviewError,
    RebateAgreementContract,
    RebateSettlement,
    RebateSettlementPart,
    RebateSettlementResendPort,
    RebateSettlementResendService,
    RebateTransferStatusService,
} from '@mivend/plugin-rebate';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { IntegrationOutboxEntry } from '../../entities/integration-outbox-entry.entity';
import { IntegrationOutboxService } from '../../integration-outbox.service';
import { OutboundGateway } from '../../outbound-gateway';
import { RebateSettlementResendSender } from '../../rebate-settlement-resend.sender';

// Real Postgres: the lock of the incoming facts decides between a double click and a late answer.
const { schema, extra } = testSchemaOptions('erp_integration_rebate_resend');
const ctx = testRequestContext as unknown as RequestContext;
const SETTLEMENT = '88888888-8888-4888-8888-888888888888';
const SENT = {
    type: 'ready',
    eventId: '11111111-1111-4111-8111-111111111111',
    settlementUuid: SETTLEMENT,
    version: 1,
    recipientCounterpartyId: 'cp-1',
    amount: 20000,
};

let db: DataSource;
let resend: RebateSettlementResendService;
let status: RebateTransferStatusService;

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), [RebateSettlement, RebateSettlementPart]);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [
            RebateSettlement,
            RebateSettlementPart,
            RebateAgreementContract,
            IntegrationOutboxEntry,
        ],
        synchronize: true,
    });
    await db.initialize();
    await db.query(
        `CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', growth jsonb, id serial primary key, uuid uuid, "partnerUuid" uuid, "recipientCounterpartyId" int)`,
    );
    await db.query(
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "partnerUuid" uuid, "recipientCounterpartyId" int)`,
    );
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE contract (id serial primary key, "erpId" varchar, "counterpartyId" varchar, "organizationId" varchar, "isActive" boolean default true, "autoRenewal" boolean default false, "finishedOn" date, "validTo" date, "isCustomerContract" boolean default true, "updatedAt" timestamp default now())`,
    );
    const connection = createTestConnection(db);
    const port = new RebateSettlementResendPort();
    const gateway = new OutboundGateway(connection, new IntegrationOutboxService(connection));
    new RebateSettlementResendSender(connection, gateway, port, {
        instanceType: 'central',
    } as never).onApplicationBootstrap();
    resend = new RebateSettlementResendService(connection, port);
    status = new RebateTransferStatusService(connection);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        'TRUNCATE rebate_settlement_part, rebate_settlement, integration_outbox, rebate_agreement',
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, "partnerUuid") VALUES ('77777777-7777-4777-8777-777777777777', gen_random_uuid())`,
    );
    await db.getRepository(RebateSettlement).save(
        new RebateSettlement({
            uuid: SETTLEMENT,
            number: '3000000001',
            agreementUuid: '77777777-7777-4777-8777-777777777777',
            agreementVersion: 1,
            periodFrom: '2027-01-01',
            periodTo: '2027-03-31',
            factBase: 1_000_000,
            ratePercent: '2',
            settledBefore: 0,
            amount: 20_000,
            status: 'confirmed',
            erpTransferStatus: 'rejected',
            erpTransferNote: 'invalid',
        }),
    );
});

const publishedRow = (): Promise<IntegrationOutboxEntry> =>
    db.getRepository(IntegrationOutboxEntry).save({
        eventId: '22222222-2222-4222-8222-222222222222',
        eventType: 'rebate-settlement.ready',
        payload: SENT,
        status: 'published',
    });
const rows = (): Promise<IntegrationOutboxEntry[]> =>
    db.getRepository(IntegrationOutboxEntry).find({ order: { id: 'ASC' } });
const stored = (): Promise<RebateSettlement> =>
    db.getRepository(RebateSettlement).findOneByOrFail({ uuid: SETTLEMENT });
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: unknown) => (e instanceof RebateReviewError ? e.code : String(e)),
    );

describe('resend of a refused rebate settlement', () => {
    it('queues the same data once with a new event id for a double click', async () => {
        await publishedRow();
        const outcomes = await Promise.all([1, 2].map(() => code(resend.resend(ctx, SETTLEMENT))));
        expect(outcomes.sort()).toEqual(['NOT_REJECTED', 'ok']);
        const [, again, ...rest] = await rows();
        expect(rest).toEqual([]);
        expect(again.status).toBe('pending');
        expect(again.payload).toEqual({ ...SENT, eventId: again.eventId });
        expect(again.eventId).not.toBe(SENT.eventId);
        expect(await stored()).toMatchObject({
            erpTransferStatus: 'not_sent',
            erpTransferNote: null,
        });
    });

    it('queues the whole last set again: the chunks before the header, the older set untouched', async () => {
        const save = (payload: Record<string, unknown>, eventId: string): Promise<unknown> =>
            db.getRepository(IntegrationOutboxEntry).save({
                eventId,
                eventType: 'rebate-settlement.ready',
                payload,
                status: 'published',
            });
        const chunk = (i: number): Record<string, unknown> => ({
            type: 'lines',
            settlementUuid: SETTLEMENT,
            version: 1,
            chunkIndex: i,
            chunkCount: 2,
            lines: [],
        });
        await save(chunk(0), '33333333-3333-4333-8333-333333333330');
        await save(chunk(1), '33333333-3333-4333-8333-333333333331');
        await save(SENT, '33333333-3333-4333-8333-333333333332');
        await resend.resend(ctx, SETTLEMENT);
        const queued = (await rows()).slice(3);
        expect(queued.map(r => r.payload.type)).toEqual(['lines', 'lines', 'ready']);
        expect(queued.map(r => r.payload.chunkIndex)).toEqual([0, 1, undefined]);
        expect(queued.every(r => r.status === 'pending' && r.payload.eventId === r.eventId)).toBe(
            true,
        );
    });

    it('lets the accepted answer of the same version apply after it, not before', async () => {
        await publishedRow();
        const accepted = { type: 'accepted' as const, version: 1 };
        expect(await status.apply(ctx, SETTLEMENT, accepted)).toBe('ignored');
        await resend.resend(ctx, SETTLEMENT);
        expect(await status.apply(ctx, SETTLEMENT, accepted)).toBe('applied');
        expect((await stored()).erpTransferStatus).toBe('accepted');
        expect(await code(resend.resend(ctx, SETTLEMENT))).toBe('NOT_REJECTED');
    });

    it('never reopens a posted settlement', async () => {
        await publishedRow();
        await db.query(`UPDATE rebate_settlement SET "erpTransferStatus" = 'posted'`);
        expect(await code(resend.resend(ctx, SETTLEMENT))).toBe('NOT_REJECTED');
        expect(await rows()).toHaveLength(1);
    });

    it('changes nothing when no event was ever sent', async () => {
        expect(await code(resend.resend(ctx, SETTLEMENT))).toBe('NOTHING_SENT');
        expect(await rows()).toEqual([]);
        expect((await stored()).erpTransferStatus).toBe('rejected');
    });
});
