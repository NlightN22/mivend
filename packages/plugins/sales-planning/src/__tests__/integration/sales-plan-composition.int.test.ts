import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, withAggregateLock } from 'shared';
import { channelLockKey } from '@mivend/plugin-territories';

import { COMPOSITION_CHANGED, COMPOSITION_LOCKED } from '../../composition-errors';
import { planLockKey } from '../../sales-plan.service';
import { createCompositionFixture, PERIOD, type CompositionFixture } from './composition-fixture';

// Real Postgres, real territory writers: the frozen composition of a plan, its check at the first part submit and the lock around it.
let f: CompositionFixture;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_composition');
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const changed = { extensions: { code: COMPOSITION_CHANGED } };
const productsOf = async (versionId: number): Promise<string[]> =>
    (
        (await f.rows.rangesFor(f.ctx, versionId, f.primary, ['cp-1', 'cp-2'], PERIOD))?.rows ?? []
    ).map(row => `${row.customerErpId}:${row.productErpId}`);

describe('frozen composition', () => {
    it('keeps the fact ranges of an approved version when the territory changes, a revision picks them up', async () => {
        const { planId, versionId } = await f.createPlan();
        expect(await productsOf(versionId)).toEqual(['cp-1:p-bolt']);
        await f.submit(versionId);
        await f.dataSource.query(
            `UPDATE "sales_plan_version" SET "status" = 'approved' WHERE "id" = $1`,
            [versionId],
        );

        await f.setBrand(20);
        // Starts after today and before the period: only a composition taken on the period start sees it.
        await f.addMember(2, f.ctx, '2998-01-01');

        expect(await productsOf(versionId)).toEqual(['cp-1:p-bolt']);
        const next = await f.plans.revise(f.ctx, planId, 'range moved', '7');
        expect(await productsOf(next.id as number)).toEqual(['cp-1:p-nut', 'cp-2:p-nut']);
        expect(next.snapshot?.members).toEqual(['cp-1', 'cp-2']);
        // The period is ahead of today, so the revision composes on its start.
        expect(next.snapshot?.composedOn).toBe(PERIOD.from);
        const rules = await f.dataSource.query(
            `SELECT "filter" FROM "sales_plan_version_rule" WHERE "versionId" = $1`,
            [next.id],
        );
        expect(rules).toEqual([{ filter: { manufacturerIds: [20] } }]);
    });

    it('refuses the first part submit after a range change until the draft is refreshed', async () => {
        const { versionId } = await f.createPlan();
        await f.setBrand(20);
        await expect(f.submit(versionId)).rejects.toMatchObject(changed);

        await f.plans.refreshComposition(f.ctx, versionId);

        expect(await productsOf(versionId)).toEqual(['cp-1:p-nut']);
        await f.submit(versionId);
        await expect(f.plans.refreshComposition(f.ctx, versionId)).rejects.toMatchObject({
            extensions: { code: COMPOSITION_LOCKED },
        });
    });

    it('accepts the same days cut into new rows and does not check again for later parts', async () => {
        const { versionId } = await f.createPlan();
        await f.setBrand(10, '2999-12-15');
        await f.submit(versionId, 'manager');
        await f.setBrand(20);
        await f.dataSource.query(`UPDATE "sales_plan_part" SET "status" = 'approved'`);
        await expect(f.submit(versionId, 'head')).resolves.toEqual(expect.any(Number));
    });

    it('refuses a new customer line outside the frozen members', async () => {
        const { versionId } = await f.createPlan();
        await expect(f.addCustomerLine(versionId, 'cp-2')).rejects.toMatchObject({
            extensions: { code: 'CUSTOMER_OUTSIDE_COMPOSITION' },
        });
    });
});

describe('submit against a concurrent territory writer', () => {
    // The writer holds the channel lock with its change uncommitted; the submit must wait and then see it.
    async function whileWriting(
        versionId: number,
        write: (txCtx: CompositionFixture['ctx']) => Promise<unknown>,
    ): Promise<void> {
        let submitted: Promise<unknown> | undefined;
        let settled = false;
        await withAggregateLock(f.connection, f.ctx, channelLockKey(f.channel), async txCtx => {
            await write(txCtx);
            submitted = f.submit(versionId).finally(() => (settled = true));
            submitted.catch(() => undefined);
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(settled).toBe(false);
        });
        await expect(submitted).rejects.toMatchObject(changed);
    }

    it('a member add', async () => {
        const { versionId } = await f.createPlan();
        await whileWriting(versionId, txCtx => f.addMember(2, txCtx));
    });

    it('a rule save', async () => {
        const { versionId } = await f.createPlan();
        await whileWriting(versionId, txCtx => f.setBrand(20, undefined, txCtx));
    });

    it('a writer that comes second waits for the submit and leaves it standing', async () => {
        const { planId, versionId } = await f.createPlan();
        let added: Promise<unknown> | undefined;
        let settled = false;
        await withAggregateLock(f.connection, f.ctx, planLockKey(planId), async txCtx => {
            await f.submit(versionId, 'manager', txCtx);
            added = f.addMember(2).finally(() => (settled = true));
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(settled).toBe(false);
        });
        await added;
        const parts = await f.dataSource.query(`SELECT "status" FROM "sales_plan_part"`);
        expect(parts).toEqual([{ status: 'submitted' }]);
    });
});
