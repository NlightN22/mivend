import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createFixture, type Fixture } from './fixture';
import type { TypedCharacteristic } from '../../product/product-rule-types';

// Real Postgres: typed characteristic conditions read erp_property and erp_property_typed_value by the product's ERP id.
let f: Fixture;
let territory: number;
const ids: Record<string, number> = {};

beforeAll(async () => {
    f = await createFixture('territories_product_typed');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function typed(
    owner: string,
    property: string,
    kind: 'text' | 'number' | 'boolean',
    value: string | number | boolean,
): Promise<void> {
    await f.dataSource.query(
        `INSERT INTO "erp_property_typed_value" ("ownerId", "propertyId", "kind", "valueKey", "textValue", "numberValue", "boolValue")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
            owner,
            property,
            kind,
            `${kind}:${value}`,
            kind === 'text' ? String(value) : null,
            kind === 'number' ? value : null,
            kind === 'boolean' ? value : null,
        ],
    );
}

beforeEach(async () => {
    await f.reset();
    territory = Number((await f.territory('t', 'dept-1', 'b2b', '1', 'product')).id);
    await f.dataSource.query(
        `INSERT INTO "erp_property" ("entityId", "name", "isActive") VALUES ('p-vol', 'Volume', true), ('p-org', 'Origin', true), ('p-new', 'Seasonal', true), ('p-old', 'Volume', false)`,
    );
    for (const [name, owner] of [
        ['Oil 4L', 'e1'],
        ['Oil 20L', 'e2'],
        ['Grease', 'e3'],
    ]) {
        ids[name] = await f.product(name);
        await f.dataSource.query(
            `UPDATE "product" SET "customFieldsExternalid" = $1 WHERE id = $2`,
            [owner, ids[name]],
        );
    }
    await typed('e1', 'p-vol', 'number', 4);
    await typed('e2', 'p-vol', 'number', 20);
    await typed('e1', 'p-org', 'text', 'Imported from Finland');
    await typed('e2', 'p-org', 'text', 'Local');
    await typed('e1', 'p-new', 'boolean', true);
    await typed('e2', 'p-new', 'boolean', false);
    await typed('e3', 'p-old', 'number', 5);
});

const names = async (characteristics: TypedCharacteristic[]): Promise<string[]> => {
    const page = await f.productRules.previewList(
        f.ctx,
        territory,
        [{ exclude: false, filter: { characteristics }, validTo: null }],
        { validFrom: '2026-01-01' },
    );
    return page.items.map(i => i.name).sort();
};

describe('typed characteristic conditions in a rule', () => {
    it('matches a number range, a text part and a yes/no value', async () => {
        expect(await names([{ key: 'Volume', kind: 'number', min: 5 }])).toEqual(['Oil 20L']);
        expect(await names([{ key: 'Volume', kind: 'number', min: 4, max: 4 }])).toEqual([
            'Oil 4L',
        ]);
        expect(await names([{ key: 'Origin', kind: 'text', contains: 'FINLAND' }])).toEqual([
            'Oil 4L',
        ]);
        expect(await names([{ key: 'Seasonal', kind: 'boolean', value: false }])).toEqual([
            'Oil 20L',
        ]);
    });

    it('ORs entries of one key and ANDs different keys', async () => {
        expect(
            await names([
                { key: 'Volume', kind: 'number', max: 4 },
                { key: 'Volume', kind: 'number', min: 20 },
            ]),
        ).toEqual(['Oil 20L', 'Oil 4L']);
        expect(
            await names([
                { key: 'Volume', kind: 'number', min: 1 },
                { key: 'Seasonal', kind: 'boolean', value: true },
            ]),
        ).toEqual(['Oil 4L']);
    });

    it('ignores an inactive property of the same name and finds nothing for an unknown key', async () => {
        expect(await names([{ key: 'Volume', kind: 'number', min: 5, max: 5 }])).toEqual([]);
        expect(await names([{ key: 'Nope', kind: 'boolean', value: true }])).toEqual([]);
    });

    it('takes a literal percent sign in a text part, not a wildcard', async () => {
        expect(await names([{ key: 'Origin', kind: 'text', contains: '%' }])).toEqual([]);
    });
});
