import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { DiscountRegistryService } from '../../discount-registry.service';
import {
    TestCounterparty,
    TestGroup,
    TestRegistryEntry,
    mapEntity,
    sequentialNumbering,
} from './discount-registry-harness';

const { schema, extra } = testSchemaOptions('price_entry_discount_registry_customer');
const ctx = testRequestContext;
const days = (n: number): Date => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

let dataSource: DataSource;
let service: DiscountRegistryService;

async function seed(number: string, counterpartyIds: string[] | null): Promise<void> {
    await dataSource.getRepository(TestRegistryEntry).save({
        number,
        priceTypeCode: 'price-type-wholesale',
        status: 'materialized',
        validFrom: days(-10),
        validTo: days(30),
        percent: 5,
        counterpartyIds,
    });
}

const numbers = async (filter: Record<string, unknown>): Promise<string[]> =>
    (await service.findAllPaginated(ctx, { filter })).items.map(i => i.number).sort();

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestRegistryEntry, TestCounterparty, TestGroup],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new DiscountRegistryService(
        mapEntity(createTestConnection(dataSource)),
        sequentialNumbering(),
    );
    await dataSource
        .getRepository(TestCounterparty)
        .save([
            { shortName: 'Customer One', erpGroupLabel: 'Retail: south' },
            { shortName: 'Customer Two' },
        ]);
    await seed('1000000001', ['1']);
    await seed('1000000002', ['2']);
    await seed('1000000003', ['1', '2']);
    await seed('1000000004', null);
    await seed('1000000005', []);
    await seed('1000000006', ['legacy-key']);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('discount registry customer filter (integration, real Postgres)', () => {
    it('in matches a grant that names any of the picked customers', async () => {
        expect(await numbers({ customer: { in: ['Customer One'] } })).toEqual([
            '1000000001',
            '1000000003',
        ]);
        expect(await numbers({ customer: { in: ['Customer One', 'Customer Two'] } })).toEqual([
            '1000000001',
            '1000000002',
            '1000000003',
        ]);
    });

    it('the empty member adds the company-wide grants and a non-numeric id does not break the query', async () => {
        expect(await numbers({ customer: { in: ['Customer Two', ''] } })).toEqual([
            '1000000002',
            '1000000003',
            '1000000004',
            '1000000005',
            '1000000006',
        ]);
    });

    it('notIn drops every grant that touches a picked customer', async () => {
        expect(await numbers({ customer: { notIn: ['Customer One'] } })).toEqual([
            '1000000002',
            '1000000004',
            '1000000005',
            '1000000006',
        ]);
        expect(await numbers({ customer: { notIn: ['Customer One', ''] } })).toEqual([
            '1000000002',
        ]);
    });

    it('inGroup and notInGroup follow the customers group labels, with Not specified', async () => {
        expect(await numbers({ customer: { inGroup: ['Retail: south'] } })).toEqual([
            '1000000001',
            '1000000003',
        ]);
        expect(await numbers({ customer: { notInGroup: ['Retail: south'] } })).toEqual([
            '1000000002',
            '1000000004',
            '1000000005',
            '1000000006',
        ]);
        expect(await numbers({ customer: { inGroup: ['', 'Retail: south'] } })).toHaveLength(6);
    });

    it('refuses the typed contains operator', async () => {
        await expect(numbers({ customer: { contains: 'One' } })).rejects.toThrow();
    });
});
