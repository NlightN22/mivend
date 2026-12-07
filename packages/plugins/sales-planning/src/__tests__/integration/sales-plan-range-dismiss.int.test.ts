import { beforeEach, describe, expect, it } from 'vitest';
import { setTimeout as delay } from 'timers/promises';
import { withAggregateLock } from 'shared';

import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanRangeDismissal } from '../../entities/sales-plan-range-dismissal.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { RANGE_CHANGE_NOT_PENDING } from '../../range-change-ack.rules';
import { SalesPlanRangeDismissService } from '../../sales-plan-range-dismiss.service';
import type { PlanScope } from '../../sales-plan-scope.service';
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

// Real Postgres: who may answer a change, what is stored, and the plan lock against a revision submit.
useRangeChangeFixture('sales_plan_range_dismiss');

const owner: PlanScope = {
    kind: 'own',
    administratorId: '1',
    callerErpId: 'head-1',
    readErpIds: new Set(['head-1']),
    teamErpIds: new Set<string>(),
    teamAdministratorIds: [],
};
let scope: PlanScope;
let visible: boolean;
const dismissals = (): SalesPlanRangeDismissService =>
    new SalesPlanRangeDismissService(
        connection,
        { resolve: async () => scope } as never,
        { isVisible: async () => visible } as never,
        service,
        new SalesPlanTransferReviewService(connection),
    );
const dismiss = (change = changes[0], comment = '  stock only  '): Promise<void> =>
    dismissals().dismiss(
        Object.create(ctx) as typeof ctx,
        plan.id as number,
        change as string,
        comment,
    );
const rows = (): Promise<SalesPlanRangeDismissal[]> =>
    dataSource.getRepository(SalesPlanRangeDismissal).find();
const pending = async (): Promise<string[]> =>
    (await service.fresh(ctx, plan)).map(change => change.uuid);
const stored = async (): Promise<string[]> =>
    (await dataSource.getRepository(SalesPlanVersion).findOneByOrFail({ id: version.id }))
        .acknowledgedRangeChanges;

beforeEach(async () => {
    scope = owner;
    visible = true;
    await dataSource.getRepository(SalesPlanLine).save(
        new SalesPlanLine({
            versionId: version.id as number,
            parentLineId: null,
            kind: 'department',
            subjectId: 'dept-1',
            metric: 'turnover',
            targetAmount: 100,
            proposalAmount: null,
            amount: 100,
        }),
    );
});

describe('plan range change dismissal', () => {
    it('records who and why and takes the change off the pending list', async () => {
        await dismiss();
        expect(await rows()).toMatchObject([
            {
                changeUuid: changes[0],
                comment: 'stock only',
                dismissedByAdministratorId: '1',
                change: { kind: 'range', effectiveFrom: '2026-11-01', customers: 1, products: 1 },
            },
        ]);
        expect(await pending()).toEqual([changes[1]]);
    });

    it('lets a revision go up without naming a dismissed change', async () => {
        await dismiss();
        await service.acknowledge(ctx, plan, version, [changes[1] as string]);
        expect(await stored()).toEqual([changes[1]]);
    });

    it('keeps one row and the first comment on a repeat and on two parallel calls', async () => {
        await Promise.all([dismiss(changes[0], 'first'), dismiss(changes[0], 'first')]);
        await dismiss(changes[0], 'second');
        expect(await rows()).toMatchObject([{ comment: 'first' }]);
    });

    it.each(['   ', 'x'.repeat(2001)])(
        'refuses a comment that is blank or too long',
        async text => {
            await expect(dismiss(changes[0], text)).rejects.toThrow();
            expect(await rows()).toEqual([]);
        },
    );

    it('refuses a change that was never pending for the plan', async () => {
        await expect(dismiss('6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f')).rejects.toMatchObject({
            extensions: { code: RANGE_CHANGE_NOT_PENDING },
        });
        await expect(dismiss('not-a-uuid')).rejects.toMatchObject({
            extensions: { code: RANGE_CHANGE_NOT_PENDING },
        });
    });

    it('refuses a reader who could not submit the plan, and hides a plan out of scope', async () => {
        scope = { ...owner, administratorId: '2', callerErpId: 'manager-2' };
        await expect(dismiss()).rejects.toThrow('error.forbidden');
        visible = false;
        await expect(dismiss()).rejects.toThrow('error.entity-with-id-not-found');
        expect(await rows()).toEqual([]);
    });

    it('waits for a running submit and is refused once the revision covers the change', async () => {
        let late: Promise<unknown> = Promise.resolve();
        await withAggregateLock(connection, ctx, planLockKey(plan.id as number), async tx => {
            late = dismiss().catch((error: unknown) => error);
            await delay(200);
            await service.acknowledge(tx, plan, version, changes);
        });
        expect(await late).toMatchObject({ extensions: { code: RANGE_CHANGE_NOT_PENDING } });
        expect(await rows()).toEqual([]);
    });

    it('makes a submit that waited for it go up without the dismissed change', async () => {
        let submit: Promise<unknown> = Promise.resolve();
        await withAggregateLock(connection, ctx, planLockKey(plan.id as number), async tx => {
            await dismissals().dismiss(tx, plan.id as number, changes[0] as string, 'no');
            const other = Object.create(ctx) as typeof ctx;
            submit = withAggregateLock(connection, other, planLockKey(plan.id as number), next =>
                service.acknowledge(next, plan, version, changes),
            );
            await delay(200);
        });
        await submit;
        expect(await stored()).toEqual([changes[1]]);
        expect(await rows()).toHaveLength(1);
    });
});
