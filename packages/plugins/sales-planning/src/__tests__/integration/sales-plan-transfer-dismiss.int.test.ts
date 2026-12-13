import { beforeEach, describe, expect, it } from 'vitest';
import { setTimeout as delay } from 'timers/promises';
import { withAggregateLock } from 'shared';

import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanPart } from '../../entities/sales-plan-part.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { RANGE_CHANGE_NOT_PENDING } from '../../range-change-ack.rules';
import { SalesPlanRangeDismissService } from '../../sales-plan-range-dismiss.service';
import { SalesPlanTransferReviewService } from '../../sales-plan-transfer-review.service';
import { planLockKey } from '../../sales-plan.service';
import {
    changes,
    connection,
    ctx,
    dataSource,
    plan,
    service,
    useRangeChangeFixture,
    version,
} from './range-change-fixture';

// Real Postgres: a transfer between two planned territories is answered by each plan on its own.
useRangeChangeFixture('sales_plan_transfer_dismiss');

let other: SalesPlan;
let transfer: string;
const reviews = (): SalesPlanTransferReviewService =>
    new SalesPlanTransferReviewService(connection);
const dismissals = (): SalesPlanRangeDismissService =>
    new SalesPlanRangeDismissService(
        connection,
        {
            resolve: async () => ({
                kind: 'own',
                administratorId: '1',
                callerErpId: 'head-1',
                readErpIds: new Set(['head-1']),
                teamErpIds: new Set<string>(),
                teamAdministratorIds: [],
            }),
        } as never,
        { isVisible: async () => true } as never,
        service,
        reviews(),
    );
const dismiss = (comment: string): Promise<void> =>
    dismissals().dismiss(Object.create(ctx) as typeof ctx, plan.id as number, transfer, comment);
const pending = async (planId: number): Promise<string[]> =>
    (await reviews().pending(ctx, planId)).map(change => change.uuid);
const listed = (): Promise<SalesPlanRangeDismissal[]> => dismissals().list(ctx, plan.id as number);

const approve = async (planId: number, versionId: number): Promise<void> => {
    await dataSource.getRepository(SalesPlan).update(planId, { effectiveVersionId: versionId });
    await dataSource.getRepository(SalesPlanLine).save(
        new SalesPlanLine({
            versionId,
            parentLineId: null,
            kind: 'department',
            subjectId: 'dept-1',
            metric: 'turnover',
            targetAmount: 100,
            proposalAmount: null,
            amount: 100,
        }),
    );
};

// A part of a new revision sent after the transfer was decided.
const verify = async (tx: typeof ctx): Promise<void> => {
    const revision = await connection.getRepository(tx, SalesPlanVersion).save(
        new SalesPlanVersion({
            planId: plan.id as number,
            versionNumber: 2,
            status: 'draft',
            basis: 'orders',
            createdByAdministratorId: '1',
            acknowledgedRangeChanges: [],
        }),
    );
    await connection.getRepository(tx, SalesPlanPart).save(
        new SalesPlanPart({
            versionId: revision.id as number,
            planId: plan.id as number,
            ordinal: 1,
            number: '1-01',
            kind: 'department',
            anchorLineId: 1,
            status: 'submitted',
            revision: 1,
            submittedByAdministratorId: '1',
        } as never),
    );
};

beforeEach(async () => {
    const [{ id: target }] = await dataSource.query(
        `INSERT INTO "territory" ("uuid", "name", "departmentErpId", "channelId", "headAdministratorId", "type")
         VALUES (gen_random_uuid(), 'Target', 'dept-1', 1, '1', 'primary') RETURNING id`,
    );
    other = await dataSource.getRepository(SalesPlan).save(
        new SalesPlan({
            number: '2',
            periodStart: '2026-12-01',
            periodEnd: '2026-12-31',
            departmentErpId: 'dept-1',
            ownerAdministratorId: '1',
            territoryId: Number(target),
        }),
    );
    await dataSource.getRepository(SalesPlanVersion).update(version.id as number, {
        status: 'approved',
    });
    await approve(plan.id as number, version.id as number);
    await approve(other.id as number, version.id as number);
    [{ uuid: transfer }] = await dataSource.query(
        `INSERT INTO territory_transfer_request (uuid, number, "fromTerritoryId", "toTerritoryId", "channelId", counterparties, partners, reason, "effectiveDate", status, "initiatorAdministratorId", "decidedAt")
         VALUES (gen_random_uuid(), '1', $1, $2, 1, '[{"counterpartyId": 1}]', '[{"partnerId": 1}]', 'r', '2026-12-05', 'approved', '1', now()) RETURNING uuid`,
        [plan.territoryId, Number(target)],
    );
});

describe('plan transfer dismissal', () => {
    it('takes the transfer off this plan only and keeps what was answered', async () => {
        await dismiss('  one small customer ');
        expect(await pending(plan.id as number)).toEqual([]);
        expect(await pending(other.id as number)).toEqual([transfer]);
        expect((await reviews().candidatePlanIds(ctx)).map(row => row.id)).toEqual([other.id]);
        expect(await listed()).toMatchObject([
            {
                changeUuid: transfer,
                comment: 'one small customer',
                change: {
                    kind: 'transferOut',
                    territoryName: 'Target',
                    effectiveFrom: '2026-12-05',
                    customers: 1,
                    products: 0,
                },
            },
        ]);
    });

    it('keeps one row and the first comment on parallel calls and a repeat', async () => {
        await Promise.all([dismiss('first'), dismiss('first')]);
        await dismiss('second');
        expect(await listed()).toMatchObject([{ comment: 'first' }]);
    });

    it('is not something a submit has to name', async () => {
        await expect(service.acknowledge(ctx, plan, version, changes)).resolves.toBeUndefined();
        expect(await pending(plan.id as number)).toEqual([transfer]);
    });

    it('waits for a running part submission and is refused once it verifies the transfer', async () => {
        let late: Promise<unknown> = Promise.resolve();
        await withAggregateLock(connection, ctx, planLockKey(plan.id as number), async tx => {
            late = dismiss('late').catch((error: unknown) => error);
            await delay(200);
            await verify(tx);
        });
        expect(await late).toMatchObject({ extensions: { code: RANGE_CHANGE_NOT_PENDING } });
        expect(await listed()).toEqual([]);
    });
});
