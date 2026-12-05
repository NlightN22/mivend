import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    PRODUCT_MANUFACTURER_COLUMN,
} from 'shared';

import { SalesPlanVersionRule } from '../../entities/sales-plan-version-rule.entity';
import { TerritoryRangeConditionsService } from '../../territory-range-conditions.service';
import type { FrozenRangeRow } from '../../territory-range-split';

// Real Postgres: the frozen territory rules re-evaluated against the saved range of a version.
const { schema, extra } = testSchemaOptions('territory_range_conditions');
const ENTITIES = [SalesPlanVersionRule];
const ctx = testRequestContext;
let dataSource: DataSource;
let service: TerritoryRangeConditionsService;

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE manufacturer (id serial PRIMARY KEY, "externalId" varchar);
         CREATE TABLE product (id serial PRIMARY KEY, "customFieldsExternalid" varchar,
            "${PRODUCT_MANUFACTURER_COLUMN}" int, "deletedAt" timestamp)`,
    );
    service = new TerritoryRangeConditionsService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const product = (erpId: string, brand: number, deleted = false): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO product ("customFieldsExternalid", "${PRODUCT_MANUFACTURER_COLUMN}", "deletedAt")
         VALUES ($1, $2, ${deleted ? 'now()' : 'NULL'})`,
        [erpId, brand],
    );

const rule = (territory: number, filter: object, exclude = false): Promise<unknown> =>
    dataSource.getRepository(SalesPlanVersionRule).save({
        versionId: 1,
        ruleUuid: '00000000-0000-4000-8000-000000000001',
        productTerritoryId: territory,
        exclude,
        validFrom: '2026-01-01',
        validTo: null,
        filter: filter as Record<string, unknown>,
    });

const row = (customer: string, erp: string, territory = 5): FrozenRangeRow => ({
    customerErpId: customer,
    productErpId: erp,
    productTerritoryId: territory,
    validFrom: '2026-01-01',
    validTo: null,
});

const read = (rows: FrozenRangeRow[]) =>
    service.windows(ctx, {
        versionId: 1,
        rows,
        segment: { from: '2026-03-01', to: '2026-03-31' },
        timeZone: 'UTC',
    });

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE sales_plan_version_rule, manufacturer, product RESTART IDENTITY',
    );
    await dataSource.query(`INSERT INTO manufacturer ("externalId") VALUES ('m1'), ('m2')`);
    await product('a', 1);
    await product('b', 1);
    await product('c', 2);
    await rule(5, { manufacturerIds: [1] });
});

describe('TerritoryRangeConditionsService', () => {
    const saved = [row('c1', 'a'), row('c1', 'b')];

    it('sends the rule conditions while the rules give the saved range', async () => {
        const found = await read(saved);
        expect(found?.get('c1')).toEqual([
            {
                validFrom: new Date('2026-03-01T00:00:00Z'),
                validTo: new Date('2026-04-01T00:00:00Z'),
                include: [{ manufacturerIds: ['m1'] }],
                exclude: [],
            },
        ]);
    });

    it('keeps the ids after a reclassification adds or removes a product', async () => {
        await product('d', 1);
        expect(await read(saved)).toBeNull();
        await dataSource.query(`DELETE FROM product WHERE "customFieldsExternalid" IN ('d', 'b')`);
        expect(await read(saved)).toBeNull();
    });

    it('keeps the ids when a product deleted before the freeze still matches the rules', async () => {
        await product('old', 1, true);
        expect(await read(saved)).toBeNull();
    });

    it('covers a product deleted after the freeze, also in an exclude sent as ids', async () => {
        await dataSource.query(`UPDATE product SET "deletedAt" = now()`);
        await rule(5, { productIds: [2] }, true);
        await dataSource.query(`UPDATE manufacturer SET "externalId" = NULL WHERE id = 2`);
        const found = await read([row('c1', 'a')]);
        expect(found?.get('c1')?.[0].exclude).toEqual([{ productIds: ['b'] }]);
    });

    it('decides per territory and customer: the rest stays as saved ids, equal days become one slice', async () => {
        await rule(6, { manufacturerIds: [2] });
        const found = await read([
            ...saved,
            row('c1', 'c', 6),
            // c2 holds only a part of what the rules of territory 5 give.
            row('c2', 'a'),
        ]);
        expect(found?.get('c1')).toHaveLength(1);
        expect(found?.get('c1')?.[0].include).toEqual([
            { manufacturerIds: ['m1'] },
            { manufacturerIds: ['m2'] },
        ]);
        expect(found?.get('c2')?.[0].productIds).toEqual(['a']);
    });

    it('answers null without frozen rules', async () => {
        expect(await read([row('c1', 'a', 7)])).toBeNull();
    });
});
