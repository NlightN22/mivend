import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    PLANNING_MODEL_ENTITIES,
    SalesPlan,
    SalesPlanAllocation,
    SalesPlanCancellation,
    SalesPlanLine,
    SalesPlanMetric,
    SalesPlanPart,
    SalesPlanRangeDismissal,
    SalesPlanVersion,
} from '@mivend/plugin-sales-planning';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { buildPlanCancelBody } from '../../plan-cancel/plan-cancel-body';
import { PlanCancelFactsService } from '../../plan-cancel/plan-cancel-facts.service';
import { PlanFactsService } from '../../plan/plan-facts.service';
import { buildPlanRequestBody } from '../../plan/plan-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

// Real Postgres: the positions, the composition and the company identity come from the facts SQL.
let dataSource: DataSource;
const { schema, extra } = testSchemaOptions('external_distribution_plan');
const ctx = testRequestContext;
const ENTITIES = [
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanRangeDismissal,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanMetric,
    SalesPlanPart,
    SalesPlanCancellation,
];
let partId: number;
let cancellationId: number;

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
    for (const table of [
        `department (id serial PRIMARY KEY, "erpId" varchar, name varchar)`,
        `administrator (id serial PRIMARY KEY, "firstName" varchar, "lastName" varchar, "customFieldsErpid" varchar)`,
        `channel (id serial PRIMARY KEY, "defaultCurrencyCode" varchar)`,
        `organization_requisites ("erpId" varchar PRIMARY KEY, "legalName" varchar, "isActive" boolean NOT NULL DEFAULT true)`,
        `sales_plan_version_range (id serial PRIMARY KEY, "versionId" int, "productTerritoryId" int)`,
    ]) {
        await dataSource.query(`CREATE TABLE ${table}`);
    }
    await dataSource.query(`INSERT INTO channel ("defaultCurrencyCode") VALUES ('RUB')`);
    await dataSource.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('director-1')`);
    await dataSource.query(
        `INSERT INTO organization_requisites VALUES ('org-2', 'Beta', true), ('org-1', 'Alpha', true), ('org-0', 'Gone', false)`,
    );
    const one = async (sql: string, params: unknown[]): Promise<number> =>
        Number((await dataSource.query(sql, params))[0].id);
    const planId = await one(
        `INSERT INTO sales_plan (uuid, number, "periodStart", "periodEnd", "ownerAdministratorId")
         VALUES ($1, '0010000001', '2026-12-01', '2026-12-31', '1') RETURNING id`,
        [randomUUID()],
    );
    const versionId = await one(
        `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId")
         VALUES ($1, $2, 1, 'draft', 'orders', '1') RETURNING id`,
        [randomUUID(), planId],
    );
    const line = (subject: string, amount: number): Promise<number> =>
        one(
            `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
             VALUES ($1, 'distribution', $2, 'partners', $3, $3) RETURNING id`,
            [versionId, subject, amount],
        );
    const anchor = await line('1:brand-a', 5);
    await line('2:brand-a', 3);
    await line('2:brand:b', 4);
    partId = await one(
        `INSERT INTO sales_plan_part (uuid, "planId", "versionId", "anchorLineId", ordinal, number, kind, revision, status, "submittedByAdministratorId")
         VALUES ($1, $2, $3, $4, 1, '0010000001-01-01', 'distribution', 1, 'submitted', '1') RETURNING id`,
        [randomUUID(), planId, versionId, anchor],
    );
    cancellationId = await one(
        `INSERT INTO sales_plan_cancellation (uuid, number, "planId", "versionId", revision, reason, status, "initiatorAdministratorId", auto)
         VALUES ($1, '0010000002', $2, $3, 1, 'Why', 'pending', '1', false) RETURNING id`,
        [randomUUID(), planId, versionId],
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const whole = {
    planKind: 'distribution',
    composition: { territoryCount: 2, brandCount: 2 },
    totals: [{ metric: 'distribution-positions', amount: '12' }],
    scope: { kind: 'company', subjectName: 'Организации компании (2)' },
    department: { id: 'org-1', name: 'Организации компании (2)' },
};

const submission = async () => {
    const loaded = await new PlanFactsService(createTestConnection(dataSource)).load(ctx, partId);
    if (loaded.kind !== 'ready') throw new Error(loaded.reason);
    return buildPlanRequestBody(loaded.facts, { sourceId: 'mivend' });
};

const cancellation = async () => {
    const service = new PlanCancelFactsService(createTestConnection(dataSource));
    const facts = await service.load(ctx, cancellationId);
    return buildPlanCancelBody(facts!, { sourceId: 'mivend' });
};

const refusedWith = (code: string) => ({ extensions: { code } });

describe('distribution plan requests', () => {
    it('submits the positions and size of the whole plan under the company', async () => {
        const body = await submission();
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlan).toMatchObject(whole);
        expect(body.currency).toBe('RUB');
    });

    it('cancels with the same figures and no currency', async () => {
        const body = await cancellation();
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlanCancellation).toMatchObject(whole);
        expect(body.salesPlanCancellation.composition).toEqual(whole.composition);
        expect(body).not.toHaveProperty('currency');
    });

    it('refuses the distribution metric without the distribution plan kind', async () => {
        const body = await submission();
        delete body.salesPlan.planKind;
        expect(approvalBodyViolations(body)).not.toEqual([]);
    });

    it('refuses a second KPI, so no position is counted twice', async () => {
        await dataSource.query(
            `UPDATE sales_plan_line SET metric = 'other' WHERE "subjectId" = '2:brand:b'`,
        );
        const refused = refusedWith('DISTRIBUTION_PLAN_SINGLE_KPI');
        await expect(submission()).rejects.toMatchObject(refused);
        await dataSource.query(`UPDATE sales_plan_line SET metric = 'partners'`);
    });

    it('refuses a total the service cannot take', async () => {
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 999999999 WHERE "subjectId" = '1:brand-a'`,
        );
        const refused = refusedWith('DISTRIBUTION_PLAN_TOTAL_TOO_LARGE');
        await expect(submission()).rejects.toMatchObject(refused);
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 5 WHERE "subjectId" = '1:brand-a'`,
        );
    });

    it('refuses both requests without an active organization', async () => {
        await dataSource.query(`UPDATE organization_requisites SET "isActive" = false`);
        const refused = refusedWith('DISTRIBUTION_PLAN_NO_ORGANIZATION');
        await expect(submission()).rejects.toMatchObject(refused);
        await expect(cancellation()).rejects.toMatchObject(refused);
    });
});
