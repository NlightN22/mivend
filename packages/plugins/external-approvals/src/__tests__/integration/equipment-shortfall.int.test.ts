import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    Contract,
    ContractEquipmentBlockService,
    Counterparty,
    type ContractConsumptionPort,
} from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { EquipmentShortfallPlannerService } from '../../equipment-shortfall/equipment-shortfall-planner.service';
import { ExternalCommitmentNonFulfilmentRequest } from '../../entities/external-commitment-non-fulfilment-request.entity';
import { approvalBodyViolations } from '../../request-contract/request-contract';

// Real Postgres: one request per equipment contract after the term end, none while the turnover source is down.
const { schema, extra } = testSchemaOptions('external_equipment_shortfall');
const ctx = testRequestContext;
const AFTER_END = new Date('2027-01-02T05:30:00Z');
const ENTITIES = [
    Contract,
    Counterparty,
    Partner,
    PartnerCounterparty,
    ExternalCommitmentNonFulfilmentRequest,
];
const fetchTurnover = vi.fn();
let db: DataSource;
let planner: EquipmentShortfallPlannerService;

const rows = (): Promise<Array<Record<string, unknown>>> =>
    db.query(`SELECT * FROM external_commitment_non_fulfilment_request ORDER BY id`);

const turnover = (amount: number, requests: Array<{ key: string }>): Map<string, unknown[]> =>
    new Map(
        requests.map(r => [r.key, [{ currency: 'RUB', quantity: '0', amount: String(amount) }]]),
    );

const addContract = (over: Record<string, unknown>): Promise<unknown> =>
    db.getRepository(Contract).save({
        uuid: randomUUID(),
        number: '3',
        erpId: 'ct-1',
        counterpartyId: '1',
        currency: 'RUB',
        organizationId: 'org-1',
        priceTypeId: 'pt-1',
        contractKind: 'customer',
        contractType: 'sale',
        validFrom: '2026-01-01',
        validTo: '2026-12-31',
        brandManufacturerId: 'brand-1',
        equipmentValueMinor: '1000000',
        equipmentWriteOffPercent: '5.00',
        ...over,
    } as never);

function makePlanner(): EquipmentShortfallPlannerService {
    const connection = createTestConnection(db);
    const blocks = new ContractEquipmentBlockService(connection, {
        fetch: fetchTurnover,
    } as unknown as ContractConsumptionPort);
    return new EquipmentShortfallPlannerService(
        connection,
        blocks,
        { create: async () => ctx } as never,
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
}

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
    });
    await db.initialize();
    await db.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public');
    await db.synchronize();
    for (const table of [
        `administrator (id serial primary key, "customFieldsErpid" varchar, "deletedAt" timestamp)`,
        `manufacturer (id serial primary key, "externalId" varchar, name varchar)`,
        `partner_owner_assignment (id serial primary key, "partnerId" int, "positionId" int, "validFrom" date, "validTo" date)`,
        `staff_position (id serial primary key, "administratorId" varchar)`,
        `partner_territory_member (id serial primary key, "partnerId" int, "territoryId" int, kind varchar, "channelId" int, "validFrom" date, "validTo" date)`,
        `territory (id serial primary key, "headAdministratorId" varchar)`,
        `territory_assignee (id serial primary key, "territoryId" int, "administratorId" varchar, "validFrom" date, "validTo" date)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    planner = makePlanner();
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    fetchTurnover.mockReset();
    fetchTurnover.mockImplementation(async (_ctx, requests) => turnover(20000, requests));
    await db.query(
        `TRUNCATE external_commitment_non_fulfilment_request, contract, partner_counterparty, partner, counterparty, administrator, manufacturer RESTART IDENTITY CASCADE`,
    );
    await db.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('manager-1')`);
    await db.query(`INSERT INTO manufacturer ("externalId", name) VALUES ('brand-1', 'Brand A')`);
    await db.getRepository(Counterparty).save({
        erpId: 'cp-1',
        legalName: 'Customer 123 LLC',
        shortName: 'Customer 123',
        assignedManagerId: '1',
    });
    await db
        .getRepository(Partner)
        .save({ uuid: randomUUID(), number: '9000001', name: 'Partner A' } as never);
    await db
        .getRepository(PartnerCounterparty)
        .insert({ partnerId: 1, counterpartyId: 1, validFrom: '2026-01-01' });
    await addContract({});
});

describe('equipment shortfall request', () => {
    it('files one valid request with the contract as document, however often the planner runs', async () => {
        await planner.planAll(AFTER_END);
        await planner.planAll(AFTER_END);
        const all = await rows();
        expect(all).toHaveLength(1);
        const body = all[0].requestBody as {
            documentNumber: string;
            participants: { manager: { id: string } };
            commitmentNonFulfilment: {
                partnerName: string;
                results: Array<Record<string, unknown>>;
            };
        };
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.documentNumber).toBe('3');
        expect(body.participants.manager.id).toBe('manager-1');
        expect(body.commitmentNonFulfilment.partnerName).toBe('Partner A');
        expect(body.commitmentNonFulfilment.results[0]).toMatchObject({
            planned: 1000000,
            actual: 100000,
        });
        expect(all[0].documentUuid).toBe((await db.query(`SELECT uuid FROM contract`))[0].uuid);
    });

    it('files nothing when the write-off is complete', async () => {
        fetchTurnover.mockImplementation(async (_ctx, requests) => turnover(200000, requests));
        await planner.planAll(AFTER_END);
        expect(await rows()).toHaveLength(0);
    });

    it('files nothing before the term end', async () => {
        await planner.planAll(new Date('2026-12-31T10:00:00Z'));
        expect(await rows()).toHaveLength(0);
    });

    it('files nothing while the turnover is unavailable, then files', async () => {
        fetchTurnover.mockRejectedValueOnce(new Error('source down'));
        await planner.planAll(AFTER_END);
        expect(await rows()).toHaveLength(0);
        await planner.planAll(AFTER_END);
        expect(await rows()).toHaveLength(1);
    });

    it('files nothing for a contract without equipment', async () => {
        await db.query(
            `UPDATE contract SET "equipmentValueMinor" = NULL, "equipmentWriteOffPercent" = NULL`,
        );
        await planner.planAll(AFTER_END);
        expect(await rows()).toHaveLength(0);
    });

    it('does not file a second notice after the term end moves', async () => {
        await planner.planAll(AFTER_END);
        await db.query(`UPDATE contract SET "validTo" = '2026-12-30'`);
        await planner.planAll(AFTER_END);
        expect(await rows()).toHaveLength(1);
    });

    it('skips contracts that can never be filed and lists the newest term end first', async () => {
        await addContract({ uuid: randomUUID(), number: 'A-7', erpId: 'ct-2' });
        await addContract({
            uuid: randomUUID(),
            number: '8',
            erpId: 'ct-3',
            validTo: '2026-12-15',
        });
        const result = await planner.planAll(AFTER_END);
        expect(result.candidates).toBe(2);
        const numbers = (await rows()).map(
            r => (r.requestBody as { documentNumber: string }).documentNumber,
        );
        expect(numbers).toEqual(['3', '8']);
    });

    it('files one request when two planners run at once', async () => {
        const other = makePlanner();
        await Promise.all([planner.planAll(AFTER_END), other.planAll(AFTER_END)]);
        expect(await rows()).toHaveLength(1);
    });
});
