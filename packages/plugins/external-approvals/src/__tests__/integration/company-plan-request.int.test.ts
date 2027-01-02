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

// Real Postgres: the company names and totals come from the facts SQL.
let dataSource: DataSource;
const { schema, extra } = testSchemaOptions('external_company_plan');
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
        `organization_requisites ("erpId" varchar PRIMARY KEY, "legalName" varchar)`,
        `sales_plan_version_range (id serial PRIMARY KEY, "versionId" int, "productTerritoryId" int)`,
    ]) {
        await dataSource.query(`CREATE TABLE ${table}`);
    }
    await dataSource.query(`INSERT INTO channel ("defaultCurrencyCode") VALUES ('RUB')`);
    await dataSource.query(`INSERT INTO administrator ("customFieldsErpid") VALUES ('director-1')`);
    await dataSource.query(
        `INSERT INTO organization_requisites VALUES ('org-1', 'Alpha'), ('org-2', 'Beta')`,
    );
    const one = async (sql: string, params: unknown[]): Promise<number> =>
        Number((await dataSource.query(sql, params))[0].id);
    const planId = await one(
        `INSERT INTO sales_plan (uuid, number, "periodStart", "periodEnd", "ownerAdministratorId")
         VALUES ($1, '0010000001', '2026-12-01', '2026-12-31', '1') RETURNING id`,
        [randomUUID()],
    );
    const versionId = await one(
        `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId", snapshot)
         VALUES ($1, $2, 1, 'draft', 'orders', '1', '{"kpis":{
             "turnover":{"unit":"money","factSource":"turnover"},
             "gross-profit":{"unit":"money","factSource":"gross-profit"}}}'::jsonb) RETURNING id`,
        [randomUUID(), planId],
    );
    const line = (company: string, metric: string, amount: number): Promise<number> =>
        one(
            `INSERT INTO sales_plan_line ("versionId", kind, "subjectId", metric, "targetAmount", amount)
             VALUES ($1, 'company', $2, $3, $4, $4) RETURNING id`,
            [versionId, company, metric, amount],
        );
    const anchor = await line('org-1', 'turnover', 100000);
    await line('org-1', 'gross-profit', 2500);
    await line('org-2', 'turnover', 50000);
    partId = await one(
        `INSERT INTO sales_plan_part (uuid, "planId", "versionId", "anchorLineId", ordinal, number, kind, revision, status, "submittedByAdministratorId")
         VALUES ($1, $2, $3, $4, 1, '0010000001-01-01', 'company', 1, 'submitted', '1') RETURNING id`,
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

describe('company plan requests', () => {
    it('submits one company with the totals of all its KPI lines', async () => {
        const loaded = await new PlanFactsService(createTestConnection(dataSource)).load(
            ctx,
            partId,
        );
        if (loaded.kind !== 'ready') throw new Error(loaded.reason);
        const body = buildPlanRequestBody(loaded.facts, { sourceId: 'mivend' });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlan).not.toHaveProperty('planKind');
        expect(body.salesPlan).not.toHaveProperty('composition');
        expect(body.salesPlan).toMatchObject({
            scope: { kind: 'company', subjectName: 'Alpha' },
            department: { id: 'org-1', name: 'Alpha' },
            totals: [
                { metric: 'turnover', amount: '1000.00' },
                { metric: 'gross-profit', amount: '25.00' },
            ],
        });
    });

    it('cancels the whole plan naming all its companies', async () => {
        const facts = await new PlanCancelFactsService(createTestConnection(dataSource)).load(
            ctx,
            cancellationId,
        );
        const body = buildPlanCancelBody(facts!, { sourceId: 'mivend' });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlanCancellation).toMatchObject({
            department: { id: 'org-1', name: 'Организации компании (2)' },
            scope: { kind: 'company', subjectName: 'Организации компании (2)' },
            totals: [
                { metric: 'turnover', amount: '1500.00' },
                { metric: 'gross-profit', amount: '25.00' },
            ],
        });
    });
});
