import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';

import { territoryIdsOfHeads } from '../../distribution-directory.service';
import { ctx, f, useDistributionFixture } from './distribution-plan-fixture';
import {
    NORTH,
    SOUTH,
    createDistributionPlan,
    dline,
    lineIdOf,
    versionOf,
} from './distribution-plan-kit';
import { head, manager, scopeOf } from './distribution-plan-scopes';

useDistributionFixture();

const subjectsSeenBy = async (planId: number): Promise<string[]> =>
    (await f.linesService.lines(ctx, await versionOf(planId), 'partners', null, {}, true)).map(
        line => line.subjectId,
    );

describe('who sees a distribution plan', () => {
    it('shows the company-wide scope every line and a head or a manager the lines of the own territories only', async () => {
        const planId = await createDistributionPlan({
            distributionLines: [
                dline(NORTH, 'brand-a', 5),
                dline(NORTH, 'brand-b', 2),
                dline(SOUTH, 'brand-a', 3),
            ],
        });
        expect(await subjectsSeenBy(planId)).toEqual(['1:brand-a', '1:brand-b', '2:brand-a']);
        f.scope = head([NORTH]);
        expect(await subjectsSeenBy(planId)).toEqual(['1:brand-a', '1:brand-b']);
        f.scope = manager([SOUTH]);
        expect(await subjectsSeenBy(planId)).toEqual(['2:brand-a']);
    });

    it('lists the plan for those who see a territory of it and hides it from everyone else', async () => {
        const planId = await createDistributionPlan();
        for (const scope of [head([NORTH]), manager([SOUTH])]) {
            f.scope = scope;
            expect((await f.read.list(ctx, null, true)).items.map(p => p.id)).toEqual([
                String(planId),
            ]);
            expect(await f.read.plan(ctx, planId, true)).toMatchObject({
                ownerAdministratorId: null,
            });
            expect((await f.read.versions(ctx, planId)).length).toBe(1);
        }
        f.scope = scopeOf('team', '7', 'head-2', ['9']);
        expect((await f.read.list(ctx, null, true)).items).toEqual([]);
        expect(await f.read.plan(ctx, planId, true)).toBeNull();
        expect(await f.read.versions(ctx, planId)).toEqual([]);
        expect(await subjectsSeenBy(planId)).toEqual([]);
    });

    it('lets a reader of a territory see its lines but never change them', async () => {
        const planId = await createDistributionPlan();
        const versionId = await versionOf(planId);
        const lineId = await lineIdOf('1:brand-a', versionId);
        f.scope = head([NORTH]);
        const [line] = await f.linesService.lines(ctx, versionId, 'partners', null, {}, true);
        expect([line.editable, line.proposable, line.canAddChildren, line.canAllocate]).toEqual([
            false,
            false,
            false,
            false,
        ]);
        await expect(
            f.writer.updateLines(ctx, versionId, [{ lineId: String(lineId), amount: 9 }]),
        ).rejects.toThrow(ForbiddenError);
        await expect(f.write.cancelDraft(ctx, versionId)).rejects.toThrow(ForbiddenError);
        const other = await lineIdOf('2:brand-a', versionId);
        await expect(
            f.writer.updateLines(ctx, versionId, [{ lineId: String(other), amount: 9 }]),
        ).rejects.toThrow();
        expect(
            (await f.dataSource.query('SELECT amount FROM sales_plan_line ORDER BY id')).map(
                (row: { amount: number }) => Number(row.amount),
            ),
        ).toEqual([5, 3]);
    });

    it('finds the territories a person heads', async () => {
        const ids = (administrators: string[]): Promise<Set<string>> =>
            territoryIdsOfHeads(f.connection, ctx, administrators);
        expect([...(await ids(['8']))].sort()).toEqual(['1', '3', '4']);
        expect([...(await ids(['9']))]).toEqual(['2']);
        expect([...(await ids(['8', '9']))].sort()).toEqual(['1', '2', '3', '4']);
        expect((await ids([])).size).toBe(0);
    });
});
