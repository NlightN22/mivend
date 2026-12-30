import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
    OWNER,
    allocation,
    amountOf,
    codeOf,
    ctx,
    dataSource,
    draft,
    idOf,
    lifecycle,
    parts,
    plans,
    request,
    resetHarness,
    scopes,
    startHarness,
    state,
    stopHarness,
    tree,
    stored,
    writer,
} from './allocation-harness';

beforeAll(startHarness);
afterAll(stopHarness);
beforeEach(resetHarness);

const submitMgr1 = async (): Promise<unknown> => {
    state.scope = scopes.manager();
    return parts.submit(ctx, await idOf('mgr-1'));
};

describe('approval needs a reconciled decomposition', () => {
    it('blocks a part whose children do not add up and passes it once reconciled', async () => {
        await draft();
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 50 WHERE "subjectId" = 'partner-8'`,
        );
        expect(await codeOf(submitMgr1())).toBe('PLAN_UNRECONCILED');
        expect(state.enqueued).toEqual([]);
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 100 WHERE "subjectId" = 'partner-8'`,
        );
        await submitMgr1();
        expect(state.enqueued).toHaveLength(1);
    });

    it('refuses a part whose own line has no total and sends nothing', async () => {
        await draft();
        await dataSource.query(`UPDATE sales_plan_line SET amount = 0 WHERE "subjectId" = 'mgr-1'`);
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 0 WHERE "subjectId" LIKE 'partner-%'`,
        );
        await expect(submitMgr1()).rejects.toThrow('The part has no total');
        expect(state.enqueued).toEqual([]);
    });

    it('blocks over distribution as well', async () => {
        await draft();
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 250 WHERE "subjectId" = 'mgr-1'`,
        );
        expect(await codeOf(submitMgr1())).toBe('PLAN_UNRECONCILED');
    });

    it('a stored reserve closes the gap', async () => {
        const v = await draft();
        await dataSource.query(
            `UPDATE sales_plan_line SET amount = 50 WHERE "subjectId" = 'partner-8'`,
        );
        state.scope = scopes.owner();
        const req = await request(v, 'mgr-1', { method: 'manual', reserveAmount: 50 });
        req.figures = [
            { lineId: String(await idOf('partner-1')), value: 200 },
            { lineId: String(await idOf('partner-8')), value: 50 },
        ];
        await allocation.apply(ctx, req, true);
        await submitMgr1();
        expect(state.enqueued).toHaveLength(1);
    });

    it('a reserve of a model that does not allow it blocks the part', async () => {
        const v = await draft();
        state.scope = scopes.owner();
        await allocation.apply(ctx, await request(v, 'mgr-1', { reserveAmount: 30 }), true);
        await dataSource.query(`UPDATE planning_model SET "reserveAllowed" = false`);
        expect(await codeOf(submitMgr1())).toBe('PLAN_UNRECONCILED');
    });
});

describe('who may allocate', () => {
    it('a manager cannot allocate a line above their own, a stranger does not see the plan', async () => {
        const v = await draft();
        state.scope = scopes.manager();
        expect(await codeOf(allocation.apply(ctx, await request(v, 'head-1'), true))).toBe(
            'ENTITY_NOT_FOUND',
        );
        state.scope = scopes.stranger();
        expect(await codeOf(allocation.apply(ctx, await request(v, 'mgr-1'), true))).toBe(
            'ENTITY_NOT_FOUND',
        );
        expect(await amountOf('mgr-1')).toBe(300);
        expect(await stored()).toEqual([]);
    });
});

describe('concurrent writers', () => {
    it('two allocations of one line leave the children of exactly one of them', async () => {
        const v = await draft();
        const [a, b] = await Promise.all([
            request(v, 'head-1', {
                method: 'weights',
                figures: [
                    { lineId: String(await idOf('mgr-1')), value: 3 },
                    { lineId: String(await idOf('mgr-2')), value: 1 },
                ],
            }),
            request(v, 'head-1', {
                method: 'weights',
                figures: [
                    { lineId: String(await idOf('mgr-1')), value: 1 },
                    { lineId: String(await idOf('mgr-2')), value: 3 },
                ],
            }),
        ]);
        await Promise.all([allocation.apply(ctx, a, true), allocation.apply(ctx, b, true)]);
        const result = [await amountOf('mgr-1'), await amountOf('mgr-2')];
        expect([
            [450, 150],
            [150, 450],
        ]).toContainEqual(result);
        expect(await stored()).toHaveLength(1);
    });

    it('an allocation racing an amount change never mixes the two', async () => {
        const v = await draft();
        const req = await request(v, 'head-1', { method: 'even' });
        const headId = String(await idOf('head-1'));
        const [applied] = await Promise.allSettled([
            allocation.apply(ctx, req, true),
            writer.updateLines(ctx, v, [{ lineId: headId, targetAmount: 700, amount: 700 }]),
        ]);
        const sum = (await amountOf('mgr-1')) + (await amountOf('mgr-2'));
        if (applied.status === 'fulfilled') expect([600, 700]).toContain(sum);
        else expect(sum).toBe(600);
        if (applied.status === 'rejected') {
            expect(await codeOf(Promise.reject(applied.reason))).toBe('ALLOCATION_STALE');
        }
    });
});

describe('a revision keeps the reserve', () => {
    it('copies the allocation rows onto the new version lines', async () => {
        const v = await draft();
        await allocation.apply(ctx, await request(v, 'head-1', { reserveAmount: 40 }), true);
        const submitted = await lifecycle.submit(ctx, v, {
            method: 'manual',
            filters: {},
            baseline: null,
        });
        await lifecycle.applyDecision(ctx, {
            versionId: v,
            entityVersion: submitted.versionNumber,
            outcome: 'approved',
            decidedBy: 'approver',
        });
        const planId = Number(
            (
                await dataSource.query('SELECT "planId" FROM sales_plan_version WHERE id = $1', [v])
            )[0].planId,
        );
        const next = await plans.revise(ctx, planId, 'why', OWNER);
        const rows = await dataSource.query(
            `SELECT a."reserveAmount", l."subjectId", l."versionId" FROM sales_plan_allocation a JOIN sales_plan_line l ON l.id = a."parentLineId" WHERE a."versionId" = $1`,
            [next.id],
        );
        expect(rows).toEqual([{ reserveAmount: '40', subjectId: 'head-1', versionId: next.id }]);
    });
});

describe('a full resave of the lines keeps the reserve', () => {
    it('moves it to the rewritten line and drops it only with the line', async () => {
        const v = await draft();
        await allocation.apply(ctx, await request(v, 'head-1', { reserveAmount: 40 }), true);
        const reserves = (): Promise<Array<{ subjectId: string; reserveAmount: string }>> =>
            dataSource.query(
                `SELECT l."subjectId", a."reserveAmount" FROM sales_plan_allocation a JOIN sales_plan_line l ON l.id = a."parentLineId"`,
            );
        await plans.saveLines(ctx, v, tree);
        expect(await reserves()).toEqual([{ subjectId: 'head-1', reserveAmount: '40' }]);
        await plans.saveLines(ctx, v, tree.slice(0, 1));
        expect(await reserves()).toEqual([]);
    });
});
