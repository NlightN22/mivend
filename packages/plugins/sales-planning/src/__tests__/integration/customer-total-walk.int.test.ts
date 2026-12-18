import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import { DataSource } from 'typeorm';

import { CustomerTotalPeopleService } from '../../totals/customer-total-people.service';
import type { PersonTotals } from '../../totals/customer-total-tree';

// Real Postgres: the reporting rows the level tree of the customer totals is built from.
const options = testSchemaOptions('customer_total_walk');
const ctx = {} as RequestContext;
const period = {
    from: '2999-01-01',
    to: '2999-12-31',
    metric: 'turnover',
    basis: 'orders' as const,
};
let dataSource: DataSource;
let people: CustomerTotalPeopleService;
let team: string[] | null = null;

const person = (erpId: string, total: number): PersonTotals => ({
    person: erpId,
    customers: 1,
    total,
    primaryAmount: total,
    productAmount: null,
    missingPrimary: 0,
    missingProduct: 0,
    draftOnly: 0,
    notAdded: 0,
    otherTerritory: 0,
});

beforeAll(async () => {
    await createTestSchema(options.schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        ...options,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "employee_manager" ("erpId" varchar NOT NULL, "managerErpIds" varchar[] NOT NULL,
            "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false);
         CREATE TABLE "administrator" ("firstName" varchar, "lastName" varchar, "customFieldsErpid" varchar, "deletedAt" timestamp);
         CREATE TABLE "erp_user" ("erpId" varchar NOT NULL, "fullName" varchar)`,
    );
    const connection = createTestConnection(dataSource);
    people = new CustomerTotalPeopleService(
        connection,
        { base: async () => ({ root: team ? team[0] : null, team }) } as never,
        new ReportingHierarchyService(connection),
    );
    vi.spyOn(
        people as unknown as { persons(): Promise<PersonTotals[]> },
        'persons',
    ).mockResolvedValue([
        person('boss', 1),
        person('mid', 10),
        person('low', 100),
        person('deep', 1000),
    ]);
});

beforeEach(async () => {
    team = null;
    await dataSource.query(`TRUNCATE "employee_manager"`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(options.schema);
});

async function rows(list: Array<[string, string[], boolean?]>): Promise<void> {
    for (const [erpId, heads, active = true] of list) {
        await dataSource.query(`INSERT INTO "employee_manager" VALUES ($1, $2, $3, false)`, [
            erpId,
            heads,
            active,
        ]);
    }
}
const children = async (at: string | null): Promise<Array<[string | null, number | null]>> =>
    (await people.level(ctx, period, at, {})).children.map(c => [c.personErpId, c.totals.total]);

describe('the level tree over the reporting rows', () => {
    it('sums every level below, several heads included', async () => {
        await rows([
            ['mid', ['boss']],
            ['low', ['mid', 'boss']],
            ['deep', ['low']],
        ]);
        expect(await children(null)).toEqual([['boss', 1111]]);
        expect(await children('boss')).toEqual([
            ['mid', 1110],
            ['low', 1100],
        ]);
        const deep = await people.level(ctx, period, 'deep', {});
        expect(deep.path.map(p => p.personErpId)).toEqual(['boss', 'low', 'deep']);
    });

    it('a cycle without a top stands on one of its people', async () => {
        await rows([
            ['mid', ['low']],
            ['low', ['mid']],
        ]);
        const top = await children(null);
        expect(top.reduce((sum, [, total]) => sum + (total ?? 0), 0)).toBe(1111);
    });

    it('skips an inactive link: the people below belong to the head above', async () => {
        await rows([
            ['mid', ['boss'], false],
            ['low', ['mid']],
            ['deep', ['low']],
        ]);
        expect(await children(null)).toEqual([
            ['boss', 1101],
            ['mid', 10],
        ]);
        expect(await children('boss')).toEqual([['low', 1100]]);
    });

    it('a scoped caller never climbs or lists beyond the own team', async () => {
        await rows([
            ['boss', ['chief']],
            ['mid', ['boss'], false],
            ['low', ['mid', 'peer']],
        ]);
        team = ['boss', 'low'];
        const level = await people.level(ctx, period, 'low', {});
        expect(level.path.map(p => p.personErpId)).toEqual(['boss', 'low']);
    });
});
