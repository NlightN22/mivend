import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    RebateAgreementContract,
    RebateSettlement,
    RebateSettlementPart,
    RebateSettlementResendPort,
    RebateSettlementResendService,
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

import { IntegrationInboxEvent } from '../../entities/integration-inbox-event.entity';
import { IntegrationOutboxEntry } from '../../entities/integration-outbox-entry.entity';
import { IntegrationOutboxService } from '../../integration-outbox.service';
import { OutboundGateway } from '../../outbound-gateway';
import { RebateErpReconciliationService } from '../../rebate-erp-reconciliation.service';
import { RebateSettlementResendSender } from '../../rebate-settlement-resend.sender';

// Real Postgres: the facts query joins the outbox, the inbox and the partner owner tables.
const { schema, extra } = testSchemaOptions('erp_integration_rebate_recon');
const ctx = testRequestContext as unknown as RequestContext;
const NOW = new Date();
const DAY = 86_400_000;
const AGREEMENT = ['a1', 'a2'].map((_, i) => `7777777${i}-7777-4777-8777-777777777777`);
const PARTNER = ['b1', 'b2'].map((_, i) => `6666666${i}-6666-4666-8666-666666666666`);
let sequence = 0;
const uuid = (): string => `0000${String(++sequence).padStart(4, '0')}-0000-4000-8000-000000000000`;

let db: DataSource;
let reads: RebateErpReconciliationService;
let resend: RebateSettlementResendService;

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
            IntegrationInboxEvent,
        ],
        synchronize: true,
    });
    await db.initialize();
    for (const ddl of [
        `CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`,
        `CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', growth jsonb, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, currency varchar, "recipientCounterpartyId" int)`,
        `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', id serial primary key, uuid uuid, number varchar, currency varchar)`,
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "partnerUuid" uuid, "recipientCounterpartyId" int)`,
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
        `CREATE TABLE contract (id serial primary key, "erpId" varchar, "counterpartyId" varchar, "organizationId" varchar, "isActive" boolean default true, "autoRenewal" boolean default false, "finishedOn" date, "validTo" date, "isCustomerContract" boolean default true, "updatedAt" timestamp default now())`,
        `CREATE TABLE staff_position (id serial primary key, "administratorId" varchar)`,
        `CREATE TABLE partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
        `CREATE TABLE territory (id serial primary key, "headAdministratorId" varchar)`,
        `CREATE TABLE territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
        `CREATE TABLE partner_territory_member (id serial primary key, "territoryId" int, "partnerId" int, "channelId" int, kind varchar, "validFrom" date, "validTo" date)`,
    ]) {
        await db.query(ddl);
    }
    const connection = createTestConnection(db);
    reads = new RebateErpReconciliationService(connection);
    const port = new RebateSettlementResendPort();
    const gateway = new OutboundGateway(connection, new IntegrationOutboxService(connection));
    new RebateSettlementResendSender(connection, gateway, port, {
        instanceType: 'central',
    } as never).onApplicationBootstrap();
    resend = new RebateSettlementResendService(connection, port);
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE rebate_settlement_part, rebate_settlement, integration_outbox, integration_inbox_event, partner, rebate_agreement, partner_counterparty, staff_position, partner_owner_assignment RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO partner (uuid, name) VALUES ('${PARTNER[0]}', 'Partner one'), ('${PARTNER[1]}', 'Partner two')`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", currency, "recipientCounterpartyId")
         VALUES ('${AGREEMENT[0]}', '1', '${PARTNER[0]}', 'USD', 1), ('${AGREEMENT[1]}', '2', '${PARTNER[1]}', 'USD', 2)`,
    );
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 1, '2020-01-01'), (2, 2, '2020-01-01')`,
    );
    await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('10'), ('20')`);
    await db.query(
        `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2020-01-01'), (2, 2, '2020-01-01')`,
    );
});

async function settle(
    over: Partial<RebateSettlement> = {},
    partner: 0 | 1 = 0,
): Promise<RebateSettlement> {
    return db.getRepository(RebateSettlement).save(
        new RebateSettlement({
            uuid: uuid(),
            number: String(3_000_000_000 + ++sequence),
            agreementUuid: AGREEMENT[partner],
            agreementVersion: 1,
            periodFrom: new Date(Date.UTC(2020, 0, 1 + sequence)).toISOString().slice(0, 10),
            periodTo: '2027-03-31',
            factBase: 1_000_000,
            ratePercent: '2',
            settledBefore: 0,
            amount: 20_000,
            status: 'confirmed',
            ...over,
        }),
    );
}

async function send(
    settlementUuid: string,
    over: {
        amount?: number;
        version?: number;
        type?: string;
        ageDays?: number;
        status?: string;
    } = {},
): Promise<void> {
    await db.getRepository(IntegrationOutboxEntry).save({
        eventId: uuid(),
        eventType: 'rebate-settlement.ready',
        payload: {
            type: over.type ?? 'ready',
            settlementUuid,
            version: over.version ?? 1,
            amount: over.amount ?? 20_000,
        },
        status: (over.status ?? 'published') as 'published',
        publishedAt: new Date(NOW.getTime() - (over.ageDays ?? 1) * DAY),
    });
}

const answer = (settlementUuid: string, version: string): Promise<unknown> =>
    db.getRepository(IntegrationInboxEvent).save({
        stream: 'rebate-settlement',
        entityId: settlementUuid,
        version,
        sourceEventId: uuid(),
        payload: {},
        status: 'processed',
    });

const states = async (ownerIds: string[] | null = null): Promise<Record<string, number>> => {
    const { rows } = await reads.summary(ctx, { ownerIds }, 14, NOW);
    return rows.reduce<Record<string, number>>(
        (acc, r) => ({
            ...acc,
            [`${r.kind}:${r.state}`]: (acc[`${r.kind}:${r.state}`] ?? 0) + r.count,
        }),
        {},
    );
};
const anomalies = async (ownerIds: string[] | null = null): Promise<string[]> =>
    (await reads.anomalies(ctx, { ownerIds, take: 100 }, 14, NOW)).items
        .map(i => `${i.number}:${i.anomaly}`)
        .sort();

describe('rebate settlement ERP reconciliation', () => {
    it('counts what was handed to the ERP by exchange state, recovery apart, ignoring settlements not meant for it', async () => {
        const sent = await settle();
        await send(sent.uuid);
        const accepted = await settle({ erpTransferStatus: 'accepted' });
        await send(accepted.uuid);
        await answer(accepted.uuid, '1');
        const rejected = await settle({
            erpTransferStatus: 'rejected',
            erpTransferNote: 'invalid',
        });
        await send(rejected.uuid);
        await settle();
        const left = await settle({ agreementUuid: AGREEMENT[1] }, 1);
        await db.query(
            `UPDATE partner_counterparty SET "validTo" = '2021-01-01' WHERE "partnerId" = 2`,
        );
        await settle({ kind: 'recovery', amount: -3_000, erpTransferStatus: 'posted' });
        await settle({ status: 'approval' });
        await settle({ amount: 0 });
        expect(left.uuid).toBeDefined();
        expect(await states()).toEqual({
            'regular:sent': 1,
            'regular:accepted': 1,
            'regular:rejected': 1,
            'regular:notSent': 1,
            'regular:blocked': 1,
            'recovery:posted': 1,
        });
        const summary = await reads.summary(ctx, { ownerIds: null }, 14, NOW);
        expect(summary.oldestUnansweredDays).toBe(1);
        expect(summary.rows.find(r => r.state === 'sent')).toMatchObject({
            period: '2027-03',
            currency: 'USD',
            amount: 20_000,
        });
    });

    it('finds unanswered, rejected, version, amount and duplicate drift and nothing for a healthy settlement', async () => {
        const healthy = await settle({ erpTransferStatus: 'posted' });
        await send(healthy.uuid);
        await answer(healthy.uuid, '1');
        const old = await settle();
        await send(old.uuid, { ageDays: 20 });
        const fresh = await settle();
        await send(fresh.uuid, { ageDays: 13 });
        const rejected = await settle({ erpTransferStatus: 'rejected' });
        await send(rejected.uuid);
        const stale = await settle({ erpTransferStatus: 'accepted' });
        await send(stale.uuid, { version: 2 });
        await answer(stale.uuid, '1');
        const changed = await settle({ adjustmentAmount: 500 });
        await send(changed.uuid);
        const twice = await settle();
        await send(twice.uuid);
        await send(twice.uuid, { amount: 21_000 });
        expect(await anomalies()).toEqual(
            [
                `${old.number}:unanswered`,
                `${rejected.number}:rejected`,
                `${stale.number}:versionMismatch`,
                `${changed.number}:amountChanged`,
                `${twice.number}:amountChanged`,
                `${twice.number}:duplicate`,
            ].sort(),
        );
    });

    it('is not blocked by a missing answer: a never answered, old settlement stays only an informational row', async () => {
        const old = await settle();
        await send(old.uuid, { ageDays: 60 });
        const { items } = await reads.anomalies(ctx, { ownerIds: null, take: 10 }, 14, NOW);
        expect(items).toEqual([
            expect.objectContaining({ anomaly: 'unanswered', canResend: false }),
        ]);
        expect(await db.getRepository(RebateSettlement).countBy({ uuid: old.uuid })).toBe(1);
    });

    it('shows only the partners of the visible owners, nothing for an empty scope', async () => {
        const mine = await settle();
        await send(mine.uuid, { ageDays: 30 });
        const foreign = await settle({}, 1);
        await send(foreign.uuid, { ageDays: 30 });
        expect(await anomalies(null)).toHaveLength(2);
        expect(await anomalies(['10'])).toEqual([`${mine.number}:unanswered`]);
        expect(await anomalies(['20'])).toEqual([`${foreign.number}:unanswered`]);
        expect(await anomalies(['30'])).toEqual([]);
        expect(await anomalies([])).toEqual([]);
        expect(await states(['10'])).toEqual({ 'regular:sent': 1 });
        expect(await states([])).toEqual({});
    });

    it('narrows by the period end and pages the anomaly list on the server', async () => {
        for (const periodTo of ['2027-01-31', '2027-02-28', '2027-03-31']) {
            const s = await settle({ periodTo, erpTransferStatus: 'rejected' });
            await send(s.uuid);
        }
        const page = await reads.anomalies(ctx, { ownerIds: null, take: 2, skip: 2 }, 14, NOW);
        expect(page.totalItems).toBe(3);
        expect(page.items).toHaveLength(1);
        const march = await reads.summary(
            ctx,
            { ownerIds: null, periodFrom: '2027-03-01' },
            14,
            NOW,
        );
        expect(march.rows.map(r => r.period)).toEqual(['2027-03']);
    });

    it('drops a refused settlement from the list once it is sent again, two clicks queue one event', async () => {
        const s = await settle({ erpTransferStatus: 'rejected', erpTransferNote: 'invalid' });
        await send(s.uuid, { ageDays: 2 });
        expect(await anomalies()).toEqual([`${s.number}:rejected`]);
        const clicks = await Promise.allSettled([
            resend.resend(ctx, s.uuid),
            resend.resend(ctx, s.uuid),
        ]);
        expect(clicks.filter(c => c.status === 'fulfilled')).toHaveLength(1);
        expect(await db.getRepository(IntegrationOutboxEntry).countBy({ status: 'pending' })).toBe(
            1,
        );
        expect(await anomalies()).toEqual([]);
        expect(await states()).toEqual({ 'regular:notSent': 1 });
    });
});
