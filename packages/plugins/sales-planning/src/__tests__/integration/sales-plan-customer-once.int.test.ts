import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, withAggregateLock } from 'shared';

import { PARTNER_REPEATED } from '../../composition-errors';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { draftOf } from '../../line-writer-helpers';
import type { LineDraft } from '../../line-tree';
import { SalesPlanLineWriterService } from '../../sales-plan-line-writer.service';
import { planLockKey } from '../../sales-plan.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

// Real Postgres: a territory plan keeps a partner on one line per KPI in every line write, concurrent ones included.
let f: CompositionFixture;
let writer: SalesPlanLineWriterService;

beforeAll(async () => {
    f = await createCompositionFixture('sales_plan_customer_once');
    writer = new SalesPlanLineWriterService(
        f.connection,
        {
            resolve: async () => ({
                kind: 'all',
                administratorId: '1',
                readErpIds: new Set(),
                teamErpIds: new Set(),
                teamAdministratorIds: [],
            }),
        } as never,
        { isVisible: async () => true } as never,
        { assertVisible: async () => undefined } as never,
        { lockedLineIds: async () => new Set<number>() } as never,
    );
});

beforeEach(async () => {
    await f.reset();
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const repeated = { extensions: { code: PARTNER_REPEATED } };
const linesOf = (versionId: number): Promise<SalesPlanLine[]> =>
    f.dataSource.getRepository(SalesPlanLine).find({ where: { versionId }, order: { id: 'ASC' } });
const draftsOf = async (versionId: number): Promise<LineDraft[]> =>
    (await linesOf(versionId)).map(draftOf);
const customers = async (versionId: number): Promise<SalesPlanLine[]> =>
    (await linesOf(versionId)).filter(l => l.kind === 'partner');

interface TwoManagers {
    planId: number;
    versionId: number;
    first: number;
    second: number;
}

// A second head with a manager under the department, so the plan has two manager lines.
async function twoManagers(keepCustomer: boolean): Promise<TwoManagers> {
    const plan = await f.createPlan();
    const drafts = await draftsOf(plan.versionId);
    const department = drafts.find(l => l.kind === 'department')!;
    const head = drafts.find(l => l.kind === 'head')!;
    const manager = drafts.find(l => l.kind === 'manager')!;
    await f.plans.saveLines(f.ctx, plan.versionId, [
        ...drafts.filter(l => keepCustomer || l.kind !== 'partner'),
        { ...head, key: 'h2', parentKey: department.key, subjectId: 'erp-2' },
        { ...manager, key: 'm2', parentKey: 'h2', subjectId: 'erp-3' },
    ]);
    const lines = await linesOf(plan.versionId);
    const managerOf = (erpId: string): number =>
        lines.find(l => l.kind === 'manager' && l.subjectId === erpId)!.id as number;
    return { ...plan, first: managerOf('erp-1'), second: managerOf('erp-3') };
}

const add = async (versionId: number, managerId: number, ctx = f.ctx): Promise<unknown> =>
    writer.changeUnder(
        ctx,
        versionId,
        managerId,
        [
            {
                key: 'n',
                kind: 'partner',
                subjectId: await f.partnerUuid(1),
                metric: 'turnover',
                targetAmount: 1,
                amount: 1,
            },
        ],
        [],
    );

// A repeat stored before the rule, written past the services.
async function legacy(): Promise<TwoManagers> {
    const plan = await twoManagers(true);
    const [kept] = await customers(plan.versionId);
    await f.dataSource.getRepository(SalesPlanLine).save(
        new SalesPlanLine({
            ...draftOf(kept),
            versionId: plan.versionId,
            parentLineId: plan.second,
        }),
    );
    return plan;
}

describe('a partner once per KPI in a territory plan', () => {
    it('refuses a repeat under another manager line, by line change and by whole-tree save', async () => {
        const { versionId, second } = await twoManagers(true);
        await expect(add(versionId, second)).rejects.toMatchObject(repeated);
        const drafts = await draftsOf(versionId);
        const customer = drafts.find(l => l.kind === 'partner')!;
        const other = drafts.find(l => l.subjectId === 'erp-3')!;
        await expect(
            f.plans.saveLines(f.ctx, versionId, [
                ...drafts,
                { ...customer, key: 'again', parentKey: other.key },
            ]),
        ).rejects.toMatchObject(repeated);
        expect(await customers(versionId)).toHaveLength(1);
    });

    it('lets one of two concurrent adds through', async () => {
        const { planId, versionId, first, second } = await twoManagers(false);
        let late: Promise<unknown> | undefined;
        let settled = false;
        await withAggregateLock(f.connection, f.ctx, planLockKey(planId), async txCtx => {
            await add(versionId, first, txCtx);
            late = add(versionId, second).finally(() => (settled = true));
            late.catch(() => undefined);
            await new Promise(resolve => setTimeout(resolve, 300));
            expect(settled).toBe(false);
        });
        await expect(late).rejects.toMatchObject(repeated);
        expect(await customers(versionId)).toHaveLength(1);
    });

    it('adds no member line at a revision when the customer stays on another line', async () => {
        const { planId, versionId, second } = await twoManagers(false);
        await add(versionId, second);
        await f.dataSource.query(
            `UPDATE "sales_plan_version" SET "status" = 'rejected' WHERE "id" = $1`,
            [versionId],
        );
        const next = await f.plans.revise(f.ctx, planId, null, '1');
        expect(await customers(next.id as number)).toMatchObject([
            { subjectId: await f.partnerUuid(1), amount: 1 },
        ]);
    });

    it('keeps a stored repeat editable, revisable and removable', async () => {
        const { planId, versionId, second } = await legacy();
        const extra = (await customers(versionId)).find(l => l.parentLineId === second)!;
        await writer.updateLines(f.ctx, versionId, [{ lineId: String(extra.id), amount: 0 }]);
        await f.dataSource.query(
            `UPDATE "sales_plan_version" SET "status" = 'rejected' WHERE "id" = $1`,
            [versionId],
        );
        const next = (await f.plans.revise(f.ctx, planId, null, '1')).id as number;
        const carried = await customers(next);
        expect(carried).toHaveLength(2);
        const manager = (await linesOf(next)).find(l => l.subjectId === 'erp-3')!;
        const doomed = carried.find(l => l.parentLineId === manager.id)!;
        await writer.changeUnder(f.ctx, next, manager.id as number, [], [String(doomed.id)]);
        expect(await customers(next)).toHaveLength(1);
    });
});
