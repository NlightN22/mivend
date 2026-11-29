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
} from 'shared';

import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanMetric } from '../../entities/sales-plan-metric.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanLinesService } from '../../sales-plan-lines.service';
import type { PlanScope } from '../../sales-plan-scope.service';

// Real Postgres: the level of the tree is cut from lines read inside the caller's scope, then paged.
let dataSource: DataSource;
let service: SalesPlanLinesService;
let scope: PlanScope;
let versionId: number;
let ids: Record<string, number>;

const { schema, extra } = testSchemaOptions('sales_plan_lines');
const ctx = testRequestContext;
const ENTITIES = [SalesPlan, SalesPlanVersion, SalesPlanLine, SalesPlanMetric];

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
    service = new SalesPlanLinesService(
        createTestConnection(dataSource),
        { resolve: async () => scope } as never,
        { subjects: async () => new Map() } as never,
        {
            isVisible: async () => true,
            metrics: async () => [{ code: 'turnover', additive: true }],
        } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE sales_plan, sales_plan_version, sales_plan_line RESTART IDENTITY',
    );
    await dataSource.query(
        `INSERT INTO sales_plan (uuid, number, "periodStart", "periodEnd", "departmentErpId", "ownerAdministratorId")
         VALUES (gen_random_uuid(), '0010000001', '2026-12-01', '2026-12-31', 'dept-1', '7')`,
    );
    await dataSource.query(
        `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId")
         VALUES (gen_random_uuid(), 1, 1, 'draft', 'orders', '7')`,
    );
    versionId = 1;
    ids = {};
    const rows: Array<[string, string, string | null]> = [
        ['dept-1', 'department', null],
        ['head-1', 'head', 'dept-1'],
        ['mgr-1', 'manager', 'head-1'],
        ['mgr-2', 'manager', 'head-1'],
        ['customer-1', 'customer', 'mgr-1'],
        ['customer-2', 'customer', 'mgr-1'],
        ['customer-3', 'customer', 'mgr-1'],
        ['customer-4', 'customer', 'mgr-2'],
    ];
    for (const [subject, kind, parent] of rows) {
        const [{ id }] = await dataSource.query(
            `INSERT INTO sales_plan_line ("versionId", "parentLineId", kind, "subjectId", metric, "targetAmount", amount)
             VALUES ($1, $2, $3, $4, 'turnover', 100, 100) RETURNING id`,
            [versionId, parent ? ids[parent] : null, kind, subject],
        );
        ids[subject] = id;
    }
    scope = {
        kind: 'department',
        managerErpIds: new Set(),
        departmentErpIds: null,
        administratorId: '7',
    };
});

const subjects = async (
    parentLineId: number | null,
    window: { skip?: number; take?: number } = {},
): Promise<string[]> =>
    (await service.lines(ctx, versionId, 'turnover', parentLineId, window, true)).map(
        l => l.subjectId,
    );

describe('one level of the tree', () => {
    it('returns the root alone without a parent line, not every line', async () => {
        expect(await subjects(null)).toEqual(['dept-1']);
    });

    it('returns the direct children of the given line only', async () => {
        expect(await subjects(ids['mgr-1'])).toEqual(['customer-1', 'customer-2', 'customer-3']);
        expect(await subjects(ids['head-1'])).toEqual(['mgr-1', 'mgr-2']);
    });

    it('pages after the level is cut', async () => {
        expect(await subjects(ids['mgr-1'], { skip: 1, take: 1 })).toEqual(['customer-2']);
        expect(await subjects(ids['mgr-1'], { skip: 5, take: 10 })).toEqual([]);
    });

    it('roots a manager at the department total and shows only the own line below the head', async () => {
        scope = {
            kind: 'own',
            managerErpIds: new Set(['mgr-1']),
            departmentErpIds: null,
            administratorId: '9',
        };
        expect(await subjects(null)).toEqual(['dept-1']);
        expect(await subjects(ids['head-1'])).toEqual(['mgr-1']);
        expect(await subjects(ids['mgr-2'])).toEqual([]);
    });
});
