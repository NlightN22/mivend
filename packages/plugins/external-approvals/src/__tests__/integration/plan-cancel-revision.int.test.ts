import { describe, expect, it } from 'vitest';
import { testRequestContext as ctx } from 'shared';

import { usePlanCancelHarness } from './plan-cancel-harness';

// Real Postgres: a cancellation and an open revision must never live together, whoever comes first.
const h = usePlanCancelHarness('external_plan_cancel_revision');

const effective = async (): Promise<number | null> =>
    (await h.one<{ id: number | null }>(`SELECT "effectiveVersionId" AS id FROM sales_plan`)).id;
const counts = (): Promise<{ open: number; pending: number }> =>
    h.one(
        `SELECT (SELECT count(*)::int FROM sales_plan_version WHERE status IN ('draft', 'submitted')) AS open,
                (SELECT count(*)::int FROM sales_plan_cancellation WHERE status = 'pending') AS pending`,
    );
const openVersion = (planId: number, status: string): Promise<{ id: number }> =>
    h.one(
        `INSERT INTO sales_plan_version (uuid, "planId", "versionNumber", status, basis, "createdByAdministratorId")
         VALUES (gen_random_uuid(), $1, 2, $2, 'orders', '1') RETURNING id`,
        [planId, status],
    );

describe('a cancellation and an open revision', () => {
    it.each(['draft', 'submitted'])('refuses to ask while a %s version is open', async status => {
        const s = await h.seedPlan();
        await openVersion(s.planId, status);
        await expect(h.service.request(ctx, s.planId, 'Why')).rejects.toMatchObject({
            extensions: { code: 'PLAN_CANCEL_OPEN_REVISION' },
        });
        expect(await h.service.state(ctx, s.planId, true)).toMatchObject({
            canCancel: false,
            blockedReason: 'PLAN_CANCEL_OPEN_REVISION',
        });
        expect((await h.service.state(ctx, s.planId, false)).blockedReason).toBeNull();
        expect((await counts()).pending).toBe(0);
    });

    it('refuses to revise while a cancellation waits, and revises once it is approved', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        await expect(h.plans.revise(ctx, s.planId, 'Change', '1')).rejects.toMatchObject({
            extensions: { code: 'PLAN_REVISE_CANCELLATION_PENDING' },
        });
        expect((await counts()).open).toBe(0);
        await h.results.tryHandle(ctx, await h.message());
        expect(await effective()).toBeNull();
        await expect(h.plans.revise(ctx, s.planId, null, '1')).resolves.toMatchObject({
            versionNumber: 2,
        });
    });

    it('lets exactly one of a concurrent request and revision through', async () => {
        const s = await h.seedPlan();
        const outcomes = await Promise.allSettled([
            h.service.request(ctx, s.planId, 'Why'),
            h.plans.revise(ctx, s.planId, 'Change', '1'),
        ]);
        expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1);
        const { open, pending } = await counts();
        expect(open + pending).toBe(1);
    });

    it.each(['draft', 'submitted'])(
        'does not apply an approval to a plan that already has a %s version',
        async status => {
            const s = await h.seedPlan();
            await h.service.request(ctx, s.planId, 'Why');
            await openVersion(s.planId, status);
            await expect(h.results.tryHandle(ctx, await h.message())).resolves.toBe('stale');
            expect(await effective()).toBe(s.versionId);
            expect((await h.service.state(ctx, s.planId, true)).cancellation?.status).toBe('stale');
        },
    );

    it('does not apply a not-required answer to a plan that has an open version', async () => {
        const s = await h.seedPlan();
        await h.service.request(ctx, s.planId, 'Why');
        await openVersion(s.planId, 'draft');
        h.createApproval.mockResolvedValue({ status: 200, body: { state: 'not-required' } });
        await h.sender.processDue();
        expect(await effective()).toBe(s.versionId);
        expect((await h.service.state(ctx, s.planId, true)).cancellation?.status).toBe('stale');
    });
});
