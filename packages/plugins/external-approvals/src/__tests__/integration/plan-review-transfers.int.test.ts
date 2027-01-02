import { AllocationReserveService } from '@mivend/plugin-sales-planning';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    PlanPartRequestPort,
    PLANNING_MODEL_ENTITIES,
    SalesPlan,
    SalesPlanLifecycleService,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanPart,
    SalesPlanPartDecisionService,
    SalesPlanPartService,
    SalesPlanRangeDismissal,
    SalesPlanTransferReviewService,
    SalesPlanVersion,
} from '@mivend/plugin-sales-planning';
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
import { PlanReviewResolutionService } from '../../plan-review/plan-review-resolution.service';

// Real Postgres: which approved transfers still ask for a review of a plan.
const { schema, extra } = testSchemaOptions('external_plan_review_transfers');
const ctx = testRequestContext;
const ENTITIES = [
    SalesChannel,
    Territory,
    SalesPlan,
    ...PLANNING_MODEL_ENTITIES,
    SalesPlanVersion,
    SalesPlanLine,
    SalesPlanAllocation,
    SalesPlanPart,
    SalesPlanRangeDismissal,
    TerritoryTransferRequest,
];
let dataSource: DataSource;
let service: SalesPlanTransferReviewService;
let parts: SalesPlanPartService;
let decisions: SalesPlanPartDecisionService;
// Who submits: the manager of the line, or the plan owner who answers for the top line.
let caller = { administratorId: '1', callerErpId: 'erp-1' };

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
    const connection = createTestConnection(dataSource);
    service = new SalesPlanTransferReviewService(connection);
    const scopes = {
        resolve: async () => ({
            ...caller,
            kind: 'own',
            readErpIds: new Set([caller.callerErpId]),
            teamErpIds: new Set<string>(),
            teamAdministratorIds: [] as string[],
        }),
    } as never;
    const port = new PlanPartRequestPort();
    port.register(async () => undefined);
    parts = new SalesPlanPartService(
        connection,
        scopes,
        {} as never,
        {} as never,
        port,
        { acknowledge: async () => undefined } as never,
        { assertUnchanged: async () => undefined } as never,
        new AllocationReserveService(connection),
    );
    decisions = new SalesPlanPartDecisionService(
        connection,
        new SalesPlanLifecycleService(connection),
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        `TRUNCATE sales_plan_range_dismissal, sales_plan_part, sales_plan_line, sales_plan_version, sales_plan, territory_transfer_request, territory, sales_channel RESTART IDENTITY CASCADE`,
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
        `INSERT INTO territory_transfer_request (uuid, number, "fromTerritoryId", "toTerritoryId", "channelId", counterparties, partners, reason, "effectiveDate", status, "initiatorAdministratorId", "decidedAt")
         VALUES (gen_random_uuid(), '1', 1, 2, 1, '[{"counterpartyId": 1}]', '[{"partnerId": 1}]', 'r', $1, $2, '1', $3)`,
        [day, status, decidedAt],
    );

describe('a transfer into an approved plan period', () => {
    it('is pending for the plans of both sides', async () => {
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
    });

    it.each([
        ['a request that is not approved', '2026-11-10T10:00:00Z', 'submitted', '2026-12-01'],
        ['a day after the period', '2026-11-10T10:00:00Z', 'approved', '2027-01-01'],
    ])('asks nothing for %s', async (_name, decidedAt, status, day) => {
        await move(decidedAt, status, day);
        expect(await service.candidatePlanIds(ctx)).toEqual([]);
    });

    it('asks for the running plans when the move is made inside their period', async () => {
        await move('2026-12-02T10:00:00Z', 'approved', '2026-12-02');
        expect((await service.candidatePlanIds(ctx)).map(r => r.id).sort()).toEqual([1, 2]);
        expect((await service.pending(ctx, 1))[0].effectiveFrom).toBe('2026-12-02');
    });
});

// A draft with a department line over a manager line with one customer; the manager part goes up first.
async function draft(versionNumber: number): Promise<{ manager: number; top: number }> {
    const version = await dataSource.getRepository(SalesPlanVersion).save(
        new SalesPlanVersion({
            planId: 1,
            versionNumber,
            status: 'draft',
            basis: 'orders',
            createdByAdministratorId: '1',
            acknowledgedRangeChanges: [],
            snapshot: {
                method: 'manual',
                filters: {},
                baseline: null,
                kpis: { turnover: { unit: 'money', factSource: 'turnover' } as never },
                sets: {},
            },
        }),
    );
    const line = async (
        kind: SalesPlanLine['kind'],
        subjectId: string,
        parentLineId: number | null,
    ): Promise<number> => {
        const saved = await dataSource.getRepository(SalesPlanLine).save(
            new SalesPlanLine({
                versionId: version.id as number,
                parentLineId,
                kind,
                subjectId,
                metric: 'turnover',
                targetAmount: 100,
                amount: 100,
            }),
        );
        return saved.id as number;
    };
    const top = await line('department', 'dept-1', null);
    const manager = await line('manager', 'erp-2', top);
    await line('partner', '00000000-0000-4000-8000-000000000001', manager);
    return { manager, top };
}

async function send(anchor: number, as: 'manager' | 'owner'): Promise<number> {
    caller =
        as === 'owner'
            ? { administratorId: '1', callerErpId: 'erp-1' }
            : { administratorId: '2', callerErpId: 'erp-2' };
    return parts.submit(ctx, anchor);
}

async function decide(partId: number, outcome: 'approved' | 'returned'): Promise<void> {
    const part = await dataSource.getRepository(SalesPlanPart).findOneByOrFail({ id: partId });
    const result = await decisions.applyDecision(ctx, {
        partId,
        revision: part.revision,
        outcome,
        comment: null,
        decidedBy: 'approver',
    });
    expect(result).toEqual({ applied: true });
}

const moveNow = (): Promise<unknown> =>
    dataSource.query(
        `INSERT INTO territory_transfer_request (uuid, number, "fromTerritoryId", "toTerritoryId", "channelId", counterparties, partners, reason, "effectiveDate", status, "initiatorAdministratorId", "decidedAt")
         VALUES (gen_random_uuid(), '1', 1, 2, 1, '[{"counterpartyId": 1}]', '[{"partnerId": 1}]', 'r', '2999-12-01', 'approved', '1', now())`,
    );

describe('a transfer decided while a plan goes through its parts', () => {
    beforeEach(async () => {
        await dataSource.query(`DELETE FROM sales_plan_version WHERE "planId" = 1`);
        await dataSource.query(
            `UPDATE sales_plan SET "periodStart" = '2999-12-01', "periodEnd" = '2999-12-31', "effectiveVersionId" = NULL WHERE id = 1`,
        );
    });

    const effective = async (): Promise<number | null> =>
        (await dataSource.getRepository(SalesPlan).findOneByOrFail({ id: 1 })).effectiveVersionId;

    it.each([['stays approved'], ['is returned and sent again']])(
        'asks for a review when a part sent before the move %s and the rest follows it',
        async story => {
            const { manager, top } = await draft(1);
            const first = await send(manager, 'manager');
            await moveNow();
            if (story !== 'stays approved') {
                await decide(first, 'returned');
                await send(manager, 'manager');
            }
            await decide(first, 'approved');
            await decide(await send(top, 'owner'), 'approved');
            expect(await effective()).not.toBeNull();
            expect(await service.pending(ctx, 1)).toHaveLength(1);
        },
    );

    it('is covered by a revision whose parts all go up after the move', async () => {
        const original = await draft(1);
        await decide(await send(original.manager, 'manager'), 'approved');
        await decide(await send(original.top, 'owner'), 'approved');
        await moveNow();
        const [asked] = await service.pending(ctx, 1);
        const resolutions = new PlanReviewResolutionService(createTestConnection(dataSource));
        expect(await resolutions.of(ctx, 1, asked.uuid, false)).toBeNull();
        const revision = await draft(2);
        expect(await service.pending(ctx, 1)).toHaveLength(1);
        const first = await send(revision.manager, 'manager');
        expect(await service.pending(ctx, 1)).toEqual([]);
        expect(await resolutions.of(ctx, 1, asked.uuid, false)).toEqual({ resolution: 'revised' });
        await decide(first, 'approved');
        await decide(await send(revision.top, 'owner'), 'approved');
        expect(await service.pending(ctx, 1)).toEqual([]);
    });
});
