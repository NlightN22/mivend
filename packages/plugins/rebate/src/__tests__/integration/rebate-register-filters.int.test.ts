import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { ListFilter } from 'shared';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { RebateRegisterService, type RegisterPage } from '../../rebate-register.service';
import { createRegisterTables } from './register-tables';

// Real Postgres: territory and brand filters of the agreements register, narrowing only inside the caller's partners.
const { schema, extra } = testSchemaOptions('rebate_register_filters');
const ctx = {} as never;
const uuid = (n: number): string => `10000000-0000-4000-8000-00000000000${n}`;
const SCALE = JSON.stringify([{ threshold: 100, ratePercent: 1 }]);
const TERRITORY_NORTH = 10;
const TERRITORY_SOUTH = 11;
const TERRITORY_HIDDEN_ONLY = 12;

let db: DataSource;
let service: RebateRegisterService;

// The caller works with the partners owned by administrator 1: partners 1 and 2; partner 3 is owned by administrator 2.
const SEES = ['1'];

async function page(
    filter: ListFilter | null,
    owners: string[] | null = SEES,
): Promise<RegisterPage<Record<string, unknown>>> {
    return service.agreements(
        ctx,
        { sort: { number: 'ASC' }, ...(filter ? { filter } : {}) },
        { owners },
    );
}
const numbers = async (
    filter: ListFilter | null,
    owners: string[] | null = SEES,
): Promise<string[]> => (await page(filter, owners)).items.map(i => String(i.number));

async function scope(
    agreement: number,
    criteria: Array<[string, boolean, unknown]>,
): Promise<void> {
    const [{ id }] = await db.query(
        `INSERT INTO applicability_scope ("ownerType", "ownerUuid", purpose) VALUES ('rebate-agreement', $1, 'goods') RETURNING id`,
        [uuid(agreement)],
    );
    for (const [key, exclude, value] of criteria) {
        await db.query(
            `INSERT INTO scope_criterion ("scopeId", "sliceKey", operator, "valueJson", exclude) VALUES ($1, $2, 'in', $3::jsonb, $4)`,
            [id, key, JSON.stringify(value), exclude],
        );
    }
}

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await createRegisterTables(db);
    service = new RebateRegisterService(createTestConnection(db));
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(
        `TRUNCATE partner, rebate_agreement, rebate_accrual_slice, rebate_settlement, administrator, staff_position, partner_owner_assignment,
         territory, territory_assignee, partner_territory_member, manufacturer, applicability_scope, scope_criterion RESTART IDENTITY`,
    );
    await db.query(
        `INSERT INTO partner (uuid, name) VALUES ('20000000-0000-4000-8000-000000000001', 'Alpha'),
         ('20000000-0000-4000-8000-000000000002', 'Beta'), ('20000000-0000-4000-8000-000000000003', 'Gamma')`,
    );
    const agreements: Array<[number, string, number]> = [
        [1, '1001', 1],
        [2, '1002', 2],
        [3, '1003', 2],
        [4, '1004', 3],
        [5, '1005', 1],
    ];
    for (const [n, number, partner] of agreements) {
        await db.query(
            `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", currency, status, "periodFrom", "periodTo", "settlementInterval", scale, metric)
             VALUES ($1, $2, $3, 'RUB', 'active', '2027-01-01', '2027-12-31', 'year', $4, 'turnover')`,
            [uuid(n), number, `20000000-0000-4000-8000-00000000000${partner}`, SCALE],
        );
    }
    await db.query(`INSERT INTO staff_position ("administratorId") VALUES ('1'), ('2')`);
    await db.query(
        `INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES (1, 1, '2000-01-01'), (2, 1, '2000-01-01'), (3, 2, '2000-01-01')`,
    );
    await db.query(
        `INSERT INTO territory (id, name) VALUES (10, 'North'), (11, 'South'), (12, 'Hidden only')`,
    );
    await db.query(
        `INSERT INTO partner_territory_member ("territoryId", "partnerId", kind, "validFrom", "validTo") VALUES
         (10, 1, 'primary', '2000-01-01', NULL), (11, 2, 'primary', '2000-01-01', NULL),
         (12, 3, 'primary', '2000-01-01', NULL), (10, 2, 'product', '2000-01-01', NULL),
         (11, 1, 'primary', '2000-01-01', '2001-01-01'), (11, 1, 'primary', '2999-01-01', NULL)`,
    );
    await db.query(
        `INSERT INTO manufacturer (id, name) VALUES (7, 'Acme'), (8, 'Bolt'), (9, 'Core')`,
    );
    await scope(2, [
        ['product.brand', false, ['7']],
        ['product.brand', true, ['8']],
    ]);
    await scope(3, [['product.category', false, ['cat']]]);
    await scope(4, [['product.brand', false, ['7']]]);
    await scope(5, [
        ['product.brand', true, ['7']],
        ['product.brand', false, 8],
    ]);
});

describe('territory filter of the agreements register (real Postgres)', () => {
    it('matches the primary territory the partner is in today, never another kind or date', async () => {
        expect(await numbers({ territory: { in: [String(TERRITORY_NORTH)] } })).toEqual([
            '1001',
            '1005',
        ]);
        expect(await numbers({ territory: { in: [String(TERRITORY_SOUTH)] } })).toEqual([
            '1002',
            '1003',
        ]);
        expect(await numbers({ territory: { in: ['10', '11'] } })).toHaveLength(4);
        const named = await page(null);
        expect(named.items.map(i => i.territoryNames)).toEqual([
            'North',
            'South',
            'South',
            'North',
        ]);
    });

    it('a filter only narrows the visible rows: totals and items never include or hint at a hidden partner', async () => {
        const unfiltered = await page(null);
        expect(unfiltered.totalItems).toBe(4);
        const onlyHidden = await page({ territory: { in: [String(TERRITORY_HIDDEN_ONLY)] } });
        const unknown = await page({ territory: { in: ['999'] } });
        expect(onlyHidden).toEqual(unknown);
        expect(onlyHidden.totalItems).toBe(0);
        const notNorth = await page({ territory: { notIn: ['10'] } });
        expect(notNorth.items.map(i => i.number)).toEqual(['1002', '1003']);
        expect(notNorth.totalItems).toBe(2);
        const everything = await page({ territory: { notIn: ['999'] } });
        expect(everything.items).toEqual(unfiltered.items);
        expect(everything.totalItems).toBe(unfiltered.totalItems);
        expect(await numbers({ territory: { in: ['12'] } }, ['2'])).toEqual(['1004']);
    });

    it('rejects an operator the field does not offer and keeps hostile values as data', async () => {
        await expect(page({ territory: { contains: '1' } })).rejects.toThrow();
        const hostile = "10') OR 1=1; DROP TABLE rebate_agreement; --";
        expect(await numbers({ territory: { in: [hostile] } })).toEqual([]);
        expect(await numbers(null)).toHaveLength(4);
    });
});

describe('brand filter of the agreements register (real Postgres)', () => {
    it('matches a goods scope naming the brand and the whole assortment, not an exclusion or other criteria', async () => {
        expect(await numbers({ brand: { in: ['7'] } })).toEqual(['1001', '1002']);
        expect(await numbers({ brand: { in: ['8'] } })).toEqual(['1001', '1005']);
        expect(await numbers({ brand: { in: ['9'] } })).toEqual(['1001']);
        expect(await numbers({ brand: { in: ['7', '8'] } })).toEqual(['1001', '1002', '1005']);
    });

    it('not in drops what applies to the brand, including the whole assortment', async () => {
        expect(await numbers({ brand: { notIn: ['7'] } })).toEqual(['1003', '1005']);
        expect(await numbers({ brand: { notIn: ['9'] } })).toEqual(['1002', '1003', '1005']);
    });

    it('never reaches a partner the caller does not own and shows the brand columns', async () => {
        expect(await numbers({ brand: { in: ['7'] } })).not.toContain('1004');
        expect((await page({ brand: { in: ['7'] } })).totalItems).toBe(2);
        expect(await numbers({ brand: { in: ['7'] } }, ['2'])).toEqual(['1004']);
        const items = (await page(null)).items;
        expect(items.map(i => [i.brandNames, i.wholeAssortment])).toEqual([
            [null, true],
            ['Acme', false],
            [null, false],
            ['Bolt', false],
        ]);
    });

    it('combines with the territory filter and the register filters', async () => {
        expect(
            await numbers({ _and: [{ territory: { in: ['10'] } }, { brand: { in: ['8'] } }] }),
        ).toEqual(['1001', '1005']);
        expect(await numbers({ brand: { in: ['7'] }, territory: { in: ['11'] } })).toEqual([
            '1002',
        ]);
    });
});
