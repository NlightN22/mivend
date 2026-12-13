import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { NotificationTypeSettingService } from '@mivend/plugin-notification';
import {
    SalesPlanRangeAckService,
    SalesPlanRangeDismissService,
    SalesPlanTransferReviewService,
    SalesPlanVersion,
} from '@mivend/plugin-sales-planning';
import { TerritoryRangeChangeService } from '@mivend/plugin-territories';
import {
    createTestConnection,
    dropTestSchema,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { createPlanReviewDatabase, seedPlanReview } from './plan-review-harness';
import type { ApprovalsClient } from '../../approvals.client';
import { PlanReviewFactsService } from '../../plan-review/plan-review-facts.service';
import { PlanReviewPlannerService } from '../../plan-review/plan-review-planner.service';
import { PlanReviewResolutionService } from '../../plan-review/plan-review-resolution.service';
import { PlanReviewSenderService } from '../../plan-review/plan-review-sender.service';
import { actionTaskViolations } from '../../request-contract/request-contract';

// Real Postgres: from the portal's answer (or a revision, or a new owner) to the close request Work receives.
const { schema, extra } = testSchemaOptions('external_plan_review_resolution');
const CHANGE = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const createActionTask = vi.fn();
let ctx: typeof testRequestContext;
let dataSource: DataSource;
let connection: ReturnType<typeof createTestConnection>;
let settings: NotificationTypeSettingService;
let sender: PlanReviewSenderService;
let planId: number;

// A new context per pass: the pending list is remembered per request.
const plan = async (): Promise<void> => {
    const fresh = Object.create(testRequestContext) as typeof testRequestContext;
    await new PlanReviewPlannerService(
        connection,
        new PlanReviewFactsService(connection),
        new SalesPlanRangeAckService(connection, new TerritoryRangeChangeService(connection)),
        new SalesPlanTransferReviewService(connection),
        new PlanReviewResolutionService(connection),
        settings,
        { create: async () => fresh } as never,
        { instanceType: 'central', sourceId: 'mivend' },
    ).planAll();
    await sender.processDue();
};
const dismiss = (comment: string, uuid = CHANGE): Promise<void> =>
    new SalesPlanRangeDismissService(
        connection,
        {
            resolve: async () => ({
                kind: 'own',
                administratorId: '1',
                callerErpId: 'head-1',
                readErpIds: new Set(['head-1']),
                teamErpIds: new Set<string>(),
                teamAdministratorIds: [] as string[],
            }),
        } as never,
        { isVisible: async () => true } as never,
        new SalesPlanRangeAckService(connection, new TerritoryRangeChangeService(connection)),
        new SalesPlanTransferReviewService(connection),
    ).dismiss(ctx, planId, uuid, comment);
const closeBody = (): Record<string, unknown> => createActionTask.mock.calls[1]?.[0];

beforeAll(async () => {
    dataSource = await createPlanReviewDatabase(schema, extra);
    connection = createTestConnection(dataSource);
    settings = new NotificationTypeSettingService(connection);
    sender = new PlanReviewSenderService(
        connection,
        { createActionTask } as unknown as ApprovalsClient,
        { create: async () => testRequestContext } as never,
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    ctx = Object.create(testRequestContext) as typeof testRequestContext;
    createActionTask.mockReset();
    createActionTask.mockResolvedValue({ status: 201, body: { state: 'open' } });
    planId = await seedPlanReview(dataSource, settings, CHANGE);
    await plan();
});

describe('plan review task close resolution', () => {
    it('closes a dismissed change as not-affected with the comment', async () => {
        await dismiss('only stock lines moved');
        await plan();
        expect(closeBody()).toMatchObject({
            businessKey: CHANGE,
            revision: 2,
            closed: true,
            resolution: 'not-affected',
            reason: 'only stock lines moved',
        });
        expect(actionTaskViolations(closeBody())).toEqual([]);
    });

    it('closes the task of a dismissed transfer as not-affected and leaves the other one open', async () => {
        const [{ uuid }] = await dataSource.query(
            `INSERT INTO territory_transfer_request (uuid, number, "fromTerritoryId", "toTerritoryId", "channelId", counterparties, partners, reason, "effectiveDate", status, "initiatorAdministratorId", "decidedAt")
             VALUES (gen_random_uuid(), '1', 1, 2, 1, '[{"counterpartyId": 1}]', '[{"partnerId": 1}]', 'r', '2026-12-05', 'approved', '1', now()) RETURNING uuid`,
        );
        await plan();
        await dismiss('one customer', uuid);
        await plan();
        expect(createActionTask).toHaveBeenCalledTimes(3);
        const closed = createActionTask.mock.calls[2]?.[0];
        expect(closed).toMatchObject({
            businessKey: uuid,
            closed: true,
            resolution: 'not-affected',
            reason: 'one customer',
        });
        expect(actionTaskViolations(closed)).toEqual([]);
    });

    it('closes a change a submitted revision covers as revised, without a reason', async () => {
        await dataSource.getRepository(SalesPlanVersion).save(
            new SalesPlanVersion({
                planId,
                versionNumber: 2,
                status: 'submitted',
                basis: 'orders',
                createdByAdministratorId: '1',
                acknowledgedRangeChanges: [CHANGE],
            }),
        );
        await plan();
        expect(closeBody()).toMatchObject({ closed: true, resolution: 'revised' });
        expect(closeBody()).not.toHaveProperty('reason');
    });

    it('closes the task of a former owner as reassigned and opens one for the new owner', async () => {
        await dataSource.query(`UPDATE administrator SET "customFieldsErpid" = 'head-2'`);
        await plan();
        expect(closeBody()).toMatchObject({
            closed: true,
            resolution: 'reassigned',
            assignee: { id: 'head-1' },
        });
        createActionTask.mockResolvedValue({
            status: 200,
            body: { state: 'closed', outcome: 'auto-closed' },
        });
    });

    it('sends no resolution when the plan itself fell away', async () => {
        await dataSource.query(`UPDATE sales_plan SET "effectiveVersionId" = NULL`);
        await plan();
        expect(closeBody()).toMatchObject({ closed: true });
        expect(closeBody()).not.toHaveProperty('resolution');
        expect(closeBody()).not.toHaveProperty('reason');
    });

    it('is no candidate any more once dismissed and without an open task', async () => {
        await dataSource.query(`TRUNCATE external_plan_review_task`);
        await dismiss('no');
        expect(await new PlanReviewFactsService(connection).candidatePlanIds(ctx)).toEqual([]);
    });
});
