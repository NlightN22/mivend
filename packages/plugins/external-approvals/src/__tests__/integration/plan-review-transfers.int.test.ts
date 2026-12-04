import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { SalesPlan, SalesPlanVersion } from '@mivend/plugin-sales-planning';
import { SalesChannel, Territory, TerritoryTransferRequest } from '@mivend/plugin-territories';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { rangeSummaryOf } from '../../plan-review/plan-review-body';
import { PlanReviewTransfersService } from '../../plan-review/plan-review-transfers.service';

// Real Postgres: which approved transfers still ask for a review of a plan.
const { schema, extra } = testSchemaOptions('external_plan_review_transfers');
const ctx = testRequestContext;
const ENTITIES = [SalesChannel, Territory, SalesPlan, SalesPlanVersion, TerritoryTransferRequest];
let dataSource: DataSource;
let service: PlanReviewTransfersService;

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
    service = new PlanReviewTransfersService(createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE sales_plan_version, sales_plan, territory_transfer_request, territory, sales_channel RESTART IDENTITY CASCADE`,
    );
    await dataSource.query(
        `INSERT INTO "sales_channel" ("uuid", "name", "active") VALUES (gen_random_uuid(), 'b2b', true)`,
    );
    for (const name of ['Source', 'Target']) {
        await dataSource.query(
            `INSERT INTO "territory" ("uuid", "name", "departmentErpId", "channelId", "headAdministratorId")
             VALUES (gen_random_uuid(), $1, 'dept-1', 1, '1')`,
            [name],
        );
    }
    for (const territoryId of [1, 2]) {
        const version = await dataSource.getRepository(SalesPlanVersion).save(
            new SalesPlanVersion({
                planId: territoryId,
                versionNumber: 1,
                status: 'approved',
                basis: 'orders',
                createdByAdministratorId: '1',
                acknowledgedRangeChanges: [],
                submittedAt: new Date('2026-11-01T10:00:00Z'),
            }),
        );
        await dataSource.getRepository(SalesPlan).save(
            new SalesPlan({
                number: String(territoryId),
                periodStart: '2026-12-01',
                periodEnd: '2026-12-31',
                departmentErpId: 'dept-1',
                ownerAdministratorId: '1',
                territoryId,
                effectiveVersionId: version.id as number,
            }),
        );
    }
});

const move = (decidedAt: string, status = 'approved', day = '2026-12-01'): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO territory_transfer_request (uuid, number, "fromTerritoryId", "toTerritoryId", "channelId", counterparties, reason, "effectiveDate", status, "initiatorAdministratorId", "decidedAt")
         VALUES (gen_random_uuid(), '1', 1, 2, 1, '[{"counterpartyId": 1}]', 'r', $1, $2, '1', $3)`,
        [day, status, decidedAt],
    );

describe('a transfer into an approved future period', () => {
    it('is pending for the plans of both sides until a revision is submitted after the move', async () => {
        await move('2026-11-10T10:00:00Z');
        expect((await service.candidatePlanIds(ctx)).map(r => r.id).sort()).toEqual([1, 2]);
        const [out] = await service.pending(ctx, 1);
        expect(out).toMatchObject({
            transfer: 'out',
            productTerritoryName: 'Target',
            customers: 1,
        });
        expect((await service.pending(ctx, 2))[0].transfer).toBe('in');
        expect(rangeSummaryOf({ ...out, changeUuid: out.uuid } as never)).toContain(
            '1 customers move out of the territory to "Target"',
        );
        await dataSource.query(
            `UPDATE sales_plan_version SET "submittedAt" = '2026-11-11T10:00:00Z' WHERE "planId" = 1`,
        );
        expect(await service.pending(ctx, 1)).toEqual([]);
    });

    it.each([
        ['a request that is not approved', '2026-11-10T10:00:00Z', 'submitted', '2026-12-01'],
        [
            'a period already running at the decision',
            '2026-12-02T10:00:00Z',
            'approved',
            '2027-01-01',
        ],
        ['a day after the period', '2026-11-10T10:00:00Z', 'approved', '2027-01-01'],
    ])('asks nothing for %s', async (_name, decidedAt, status, day) => {
        await move(decidedAt, status, day);
        expect(await service.candidatePlanIds(ctx)).toEqual([]);
    });
});
