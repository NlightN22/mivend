import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import { DataSource } from 'typeorm';

import { ReportingHierarchyService } from '../../../index';

// Real Postgres: the walks over a deep chain with cycles, several heads and inactive links.
const options = testSchemaOptions('reporting_hierarchy');
const request = (): RequestContext => ({}) as RequestContext;
const ctx = {} as RequestContext;
let dataSource: DataSource;
let hierarchy: ReportingHierarchyService;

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
            "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false,
            "departmentErpId" varchar, "absenceReason" varchar);
         CREATE TABLE "administrator" ("id" int PRIMARY KEY, "customFieldsErpid" varchar, "deletedAt" timestamp);
         CREATE TABLE "erp_user" ("erpId" varchar NOT NULL, "fullName" varchar)`,
    );
    hierarchy = new ReportingHierarchyService(createTestConnection(dataSource));
});

beforeEach(async () => {
    await dataSource.query(`TRUNCATE "employee_manager", "administrator", "erp_user"`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(options.schema);
});

type Row = [erpId: string, heads: string[], active?: boolean];
async function rows(list: Row[]): Promise<void> {
    for (const [erpId, heads, active = true] of list) {
        await dataSource.query(
            `INSERT INTO "employee_manager" ("erpId", "managerErpIds", "isActive") VALUES ($1, $2, $3)`,
            [erpId, heads, active],
        );
    }
}
async function admins(...ids: number[]): Promise<void> {
    for (const id of ids) {
        await dataSource.query(
            `INSERT INTO "administrator" ("id", "customFieldsErpid") VALUES ($1, $2)`,
            [id, `e${id}`],
        );
    }
}
const erpIds = async (id: number): Promise<string[]> =>
    (await hierarchy.team(request(), id)).erpIds.sort();

describe('team', () => {
    it('takes every level below, several heads and a cycle once', async () => {
        await admins(1, 2, 3, 4);
        await rows([
            ['e2', ['e1']],
            ['e3', ['e2', 'e9']],
            ['e4', ['e3']],
            ['e1', ['e4']],
        ]);
        expect(await erpIds(1)).toEqual(['e1', 'e2', 'e3', 'e4']);
        expect((await hierarchy.team(request(), 1)).administratorIds.sort()).toEqual([
            '1',
            '2',
            '3',
            '4',
        ]);
    });

    it('walks through inactive and deleted links without counting them', async () => {
        await admins(1, 2, 3, 4);
        await rows([
            ['e2', ['e1'], false],
            ['e3', ['e2'], false],
            ['e4', ['e3']],
            ['e5', ['e3']],
        ]);
        expect(await erpIds(1)).toEqual(['e1', 'e4', 'e5']);
        expect((await hierarchy.team(request(), 1)).administratorIds.sort()).toEqual(['1', '4']);
    });

    it('a gap without heads above leaves the people below unreachable', async () => {
        await admins(1);
        await rows([
            ['e2', [], false],
            ['e3', ['e2']],
        ]);
        expect(await erpIds(1)).toEqual(['e1']);
    });
});

describe('heads', () => {
    it('gives the nearest heads with an administrator, over several paths and through a cycle', async () => {
        await admins(1, 3, 5);
        await rows([
            ['e5', ['e3', 'e2']],
            ['e3', ['e1']],
            ['e2', ['e1']],
            ['e1', ['e5']],
        ]);
        expect(await hierarchy.heads(ctx, 'e5')).toEqual(['1', '3']);
    });

    it('passes over an inactive head, account or not, also from an inactive person', async () => {
        await admins(1, 2);
        await rows([
            ['e3', ['e2'], false],
            ['e2', ['e1'], false],
        ]);
        expect(await hierarchy.heads(ctx, 'e3')).toEqual(['1']);
    });
});

describe('graph', () => {
    it('replaces an inactive head with its heads and keeps a scoped caller inside the team', async () => {
        await rows([
            ['e2', ['e1'], false],
            ['e3', ['e2', 'e9']],
            ['e9', ['e1']],
            ['e4', ['e3']],
        ]);
        const all = await hierarchy.graph(ctx, null);
        expect([...all.subtree('e1')].sort()).toEqual(['e1', 'e3', 'e4', 'e9']);
        expect(all.directs('e1').sort()).toEqual(['e3', 'e9']);
        expect(all.path('e1', 'e4')).toEqual(['e1', 'e3', 'e4']);
        const scoped = await hierarchy.graph(ctx, ['e3', 'e4']);
        expect(scoped.path(null, 'e4')).toEqual(['e3', 'e4']);
    });
});
