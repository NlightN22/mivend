import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import { DataSource } from 'typeorm';

import { ReportingGapsService } from '../../hierarchy/reporting-gaps.service';

// Real Postgres: the inactive links listed for data quality.
const options = testSchemaOptions('reporting_gaps');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let gaps: ReportingGapsService;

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
            "absenceReason" varchar);
         CREATE TABLE "administrator" ("firstName" varchar, "lastName" varchar, "customFieldsErpid" varchar, "deletedAt" timestamp);
         CREATE TABLE "erp_user" ("erpId" varchar NOT NULL, "fullName" varchar)`,
    );
    await dataSource.query(
        `INSERT INTO "employee_manager" ("erpId", "managerErpIds", "isActive", "isDeleted") VALUES
            ('boss', '{}', true, false),
            ('gone', '{boss}', false, false),
            ('dead', '{gone}', true, true),
            ('a', '{dead}', true, false),
            ('b', '{gone}', true, false),
            ('c', '{gone}', true, false),
            ('lost', '{}', false, false),
            ('d', '{lost}', true, false),
            ('empty', '{boss}', false, false)`,
    );
    await dataSource.query(
        `INSERT INTO "erp_user" VALUES ('gone', 'Former Head'), ('boss', 'Top Person')`,
    );
    gaps = new ReportingGapsService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(options.schema);
});

describe('reporting hierarchy gaps', () => {
    it('lists the inactive links with active people below and who takes them over', async () => {
        const page = await gaps.list(ctx, {});
        expect(page.totalItems).toBe(3);
        expect(
            page.items.map(g => [g.erpId, g.subordinateCount, g.nextHead?.erpId ?? null]),
        ).toEqual([
            ['gone', 2, 'boss'],
            ['dead', 1, 'boss'],
            ['lost', 1, null],
        ]);
        expect(page.items[0]).toMatchObject({
            name: 'Former Head',
            nextHead: { name: 'Top Person' },
        });
    });

    it('pages and searches on the server', async () => {
        const second = await gaps.list(ctx, { skip: 1, take: 1 });
        expect([second.totalItems, second.items.map(g => g.erpId)]).toEqual([3, ['dead']]);
        const found = await gaps.list(ctx, { search: 'former' });
        expect(found.items.map(g => g.erpId)).toEqual(['gone']);
    });
});
