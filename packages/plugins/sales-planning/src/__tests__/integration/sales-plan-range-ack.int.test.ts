import { describe, expect, it } from 'vitest';
import { Counterparty } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';

import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { RANGE_CHANGES_NOT_ACKNOWLEDGED } from '../../range-change-ack.rules';
import { planLockKey } from '../../sales-plan.service';
import {
    changes,
    connection,
    ctx,
    dataSource,
    plan,
    recordChange,
    service,
    useRangeChangeFixture,
    version,
} from './range-change-fixture';

// Real Postgres: the read of pending changes, the refusal, the stored acknowledgement and the plan lock around them.
useRangeChangeFixture('sales_plan_range_ack');

const locked = <T>(run: () => Promise<T>): Promise<T> =>
    withAggregateLock(connection, ctx, planLockKey(plan.id as number), run);
const stored = async (): Promise<string[]> =>
    (await dataSource.getRepository(SalesPlanVersion).findOneByOrFail({ id: version.id }))
        .acknowledgedRangeChanges;

describe('plan range acknowledgement', () => {
    it('leaves out a change that takes effect after the plan period', async () => {
        const primary = plan.territoryId as number;
        const customer = Number(
            (await dataSource.getRepository(Counterparty).findOneByOrFail({ erpId: 'c1' })).id,
        );
        await recordChange(primary, customer, '2027-01-01');
        expect((await service.pending(ctx, plan)).map(change => change.uuid).sort()).toEqual(
            [...changes].sort(),
        );
    });

    it('lists the changes recorded after the plan was made', async () => {
        expect((await service.pending(ctx, plan)).map(change => change.uuid).sort()).toEqual(
            [...changes].sort(),
        );
    });

    it('refuses a submit that leaves a change out, naming it, and stores nothing', async () => {
        await expect(service.acknowledge(ctx, plan, version, [changes[0]])).rejects.toMatchObject({
            extensions: { code: RANGE_CHANGES_NOT_ACKNOWLEDGED, changeUuids: [changes[1]] },
        });
        expect(await stored()).toEqual([]);
    });

    it('stores the acknowledgement on the revision and lists nothing after it', async () => {
        await service.acknowledge(ctx, plan, version, changes);
        expect([...(await stored())].sort()).toEqual([...changes].sort());
        expect(await service.pending(ctx, plan)).toEqual([]);
    });

    it('lists a change again when the revision that named it was withdrawn', async () => {
        await service.acknowledge(ctx, plan, version, changes);
        await dataSource
            .getRepository(SalesPlanVersion)
            .update({ id: version.id }, { status: 'cancelled' });
        expect(await service.pending(ctx, plan)).toHaveLength(2);
    });

    it('lists nothing for a product territory plan', async () => {
        const productPlan = new SalesPlan({ ...plan, id: undefined, territoryId: null });
        expect(await service.pending(ctx, productPlan)).toEqual([]);
    });

    it('serialises two concurrent submits under the plan lock: both complete, none lost', async () => {
        const results = await Promise.allSettled([
            locked(() => service.acknowledge(ctx, plan, version, changes)),
            locked(() => service.acknowledge(ctx, plan, version, changes)),
        ]);
        expect(results.every(r => r.status === 'fulfilled')).toBe(true);
        expect([...(await stored())].sort()).toEqual([...changes].sort());
    });

    it('a submit that races a new change is refused until that change is named too', async () => {
        const first = locked(() => service.acknowledge(ctx, plan, version, changes));
        await first;
        const primary = plan.territoryId as number;
        const [row] = await dataSource.query(
            `SELECT pc."counterpartyId" FROM "partner_territory_member" m
             JOIN "partner_counterparty" pc ON pc."partnerId" = m."partnerId" LIMIT 1`,
        );
        const late = await recordChange(primary, row.counterpartyId, '2026-12-02');
        await expect(
            locked(() => service.acknowledge(ctx, plan, version, changes)),
        ).rejects.toMatchObject({ extensions: { changeUuids: [late] } });
        await locked(() => service.acknowledge(ctx, plan, version, [...changes, late]));
        expect(await stored()).toContain(late);
    });
});
