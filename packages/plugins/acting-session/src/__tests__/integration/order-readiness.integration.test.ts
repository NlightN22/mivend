import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { OrderReadinessService } from '../../order-readiness.service';

const { schema, extra } = testSchemaOptions('acting_order_readiness');
let dataSource: DataSource;
let counterparty: Record<string, unknown>;
let contract: Record<string, unknown> | null;

function service(): OrderReadinessService {
    const connection = createTestConnection(dataSource);
    const repo = connection.getRepository(testRequestContext, 'x' as never);
    const connectionWithCounterparty = {
        getRepository: () => Object.assign(repo, { findOne: async () => counterparty }),
    };
    return new OrderReadinessService(
        connectionWithCounterparty as never,
        { assertWritableOrOfOwnedPartner: vi.fn() } as never,
        { resolveOrderContract: async () => contract } as never,
        { hasPartner: async () => true } as never,
    );
}

const read = (tradingPointId: string | null = null) =>
    service().read(testRequestContext, '1', tradingPointId);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), extra });
    await dataSource.initialize();
    await dataSource.query(`
        CREATE TABLE price_type (id serial PRIMARY KEY, "externalId" varchar, "isActive" boolean);
        CREATE TABLE trading_point (id serial PRIMARY KEY, "counterpartyId" varchar,
            "isActive" boolean, "customerStatus" varchar);
    `);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('TRUNCATE price_type, trading_point RESTART IDENTITY');
    counterparty = {
        id: '1',
        isActive: true,
        erpId: 'e1',
        inn: '7700000000',
        legalName: 'Counterparty LLC',
        legalAddress: 'Address 1',
    };
    contract = { organizationId: 'org-1', priceTypeId: 'price-type-wholesale' };
});

const codes = async (point: string | null = null): Promise<string[]> =>
    (await read(point)).items.map(i => i.code).sort();

describe('OrderReadinessService (real Postgres)', () => {
    it('is ready with an active price type and an active trading point', async () => {
        await dataSource.query(`INSERT INTO price_type ("externalId", "isActive")
            VALUES ('price-type-wholesale', true)`);
        await dataSource.query(`INSERT INTO trading_point ("counterpartyId", "isActive", "customerStatus")
            VALUES ('1', true, 'active')`);
        expect(await read()).toEqual({ ready: true, items: [] });
    });

    it('lists missing requisites as warnings that do not block', async () => {
        await dataSource.query(`INSERT INTO price_type ("externalId", "isActive")
            VALUES ('price-type-wholesale', true)`);
        await dataSource.query(`INSERT INTO trading_point ("counterpartyId", "isActive", "customerStatus")
            VALUES ('1', true, 'active')`);
        counterparty = { ...counterparty, inn: null, legalAddress: '' };
        const result = await read();
        expect(result.ready).toBe(true);
        expect(result.items.map(i => i.code)).toEqual(['missing-inn', 'missing-legal-address']);
    });

    it('flags an inactive price type, no trading point and a point of another counterparty', async () => {
        await dataSource.query(`INSERT INTO price_type ("externalId", "isActive")
            VALUES ('price-type-wholesale', false)`);
        await dataSource.query(`INSERT INTO trading_point ("counterpartyId", "isActive", "customerStatus")
            VALUES ('2', true, 'active')`);
        expect(await codes()).toEqual(['no-trading-point', 'price-type-inactive']);
        expect(await codes('1')).toEqual([
            'no-trading-point',
            'price-type-inactive',
            'trading-point-invalid',
        ]);
    });

    it('is not ready without a contract or for an inactive counterparty', async () => {
        contract = null;
        counterparty = { ...counterparty, isActive: false };
        const result = await read();
        expect(result.ready).toBe(false);
        expect(result.items.filter(i => i.severity === 'error').map(i => i.code)).toEqual([
            'counterparty-inactive',
            'no-usable-contract',
        ]);
    });
});
