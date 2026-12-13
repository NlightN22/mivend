import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { OrderFloorFactsService } from '../../order-floor-facts.service';
import { FloorPriceService } from '../../floor-price.service';
import { PriceEntryService } from '../../price-entry.service';

// Minimal tables the SQL and entity reads touch; entities are mapped onto them by the real connection helper.
const ctx = testRequestContext;
const { schema, extra } = testSchemaOptions('price_entry_floor_facts');
let dataSource: DataSource;
let service: OrderFloorFactsService;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [],
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE TABLE "order" (id serial PRIMARY KEY,
        "customFieldsIsexternal" boolean, "customFieldsErporderid" varchar, "customerId" integer)`);
    const connection = createTestConnection(dataSource);
    service = new OrderFloorFactsService(
        connection,
        new FloorPriceService(connection, new PriceEntryService(connection)),
        { forOrderId: async () => [] } as never,
        { approvedPrices: async () => new Map() } as never,
        { getForCustomer: async () => null } as never,
    );
});

afterEach(async () => {
    await dataSource.query('TRUNCATE TABLE "order" RESTART IDENTITY');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('OrderFloorFactsService origin guard (real Postgres)', () => {
    it('yields no facts for an ERP-origin order, by flag and by ERP order id', async () => {
        await dataSource.query(
            `INSERT INTO "order" ("customFieldsIsexternal", "customFieldsErporderid")
             VALUES (true, NULL), (false, 'erp-1')`,
        );
        expect(await service.forOrder(ctx, '1')).toEqual([]);
        expect(await service.forOrder(ctx, '2')).toEqual([]);
    });

    it('yields no facts for an unknown order', async () => {
        expect(await service.forOrder(ctx, '99')).toEqual([]);
    });
});
