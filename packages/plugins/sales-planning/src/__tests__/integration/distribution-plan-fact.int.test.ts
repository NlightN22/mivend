import { describe, expect, it } from 'vitest';
import type { ActiveUnitCountRow } from '@mivend/plugin-analytics';

import { DistributionFactService } from '../../distribution-fact.service';
import { SalesPlanFactService, type SalesPlanFactRowDto } from '../../sales-plan-fact.service';
import { ctx, f, useDistributionFixture } from './distribution-plan-fixture';
import { NORTH, SOUTH, createDistributionPlan, dline, versionOf } from './distribution-plan-kit';

useDistributionFixture();

const MONTH = new Date('2026-01-01T00:00:00Z');
const row = (setId: string, activeUnits: number): ActiveUnitCountRow => ({
    setId,
    periodStart: MONTH,
    dimensionId: '',
    activeUnits,
});

type FactRow = SalesPlanFactRowDto;

interface Stubs {
    members?: Map<string, Array<{ partner: string; ids: string[] }>> | null;
    ranges?: number;
    rows?: ActiveUnitCountRow[];
    outcome?: string;
    visible?: Set<string> | null;
}

function factOf(stubs: Stubs): { service: SalesPlanFactService; asked: unknown[] } {
    const asked: unknown[] = [];
    const distribution = new DistributionFactService(
        { visibleScope: async () => ({ visible: stubs.visible ?? null }) } as never,
        {
            countActiveUnits: async (request: unknown) => {
                asked.push(request);
                return { outcome: stubs.outcome ?? 'OK', rows: stubs.rows ?? [] };
            },
        } as never,
        {
            onDays: async (_c: unknown, territoryId: number, days: string[]) =>
                stubs.members === null
                    ? null
                    : new Map([
                          [
                              days[0],
                              territoryId === Number(NORTH)
                                  ? [
                                        { partner: 'p-1', ids: ['cp-1', 'cp-2'] },
                                        { partner: 'p-2', ids: ['cp-3'] },
                                    ]
                                  : [],
                          ],
                      ]),
        } as never,
        { rangesFor: async () => ({ rows: new Array(stubs.ranges ?? 0).fill({}) }) } as never,
    );
    const service = new SalesPlanFactService(
        f.connection,
        f.linesService,
        {} as never,
        {} as never,
        { pending: async () => [] } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
        distribution,
    );
    return { service, asked };
}

const factRows = async (
    stubs: Stubs,
    mayRead = true,
    existing?: number,
): Promise<{ rows: Array<FactRow & { subject: unknown }>; asked: unknown[] }> => {
    const planId = existing ?? (await createDistributionPlan());
    const { service, asked } = factOf(stubs);
    const dto = await service.fact(ctx, await versionOf(planId), null, mayRead);
    const subjects = await f.dataSource.query('SELECT id, "subjectId" FROM sales_plan_line');
    const subjectOf = new Map(
        subjects.map((r: { id: number; subjectId: string }) => [String(r.id), r.subjectId]),
    );
    return { rows: dto.rows.map(r => ({ ...r, subject: subjectOf.get(r.lineId) })), asked };
};

describe('the fact of a distribution plan', () => {
    it('counts the partners of the territory that bought the brand, one call per line, never summed', async () => {
        const { rows, asked } = await factRows({
            rows: [row('p.0', 4), row('p.1', 0)],
        });
        const north = rows.find(r => r.subject === '1:brand-a')!;
        expect([north.plan, north.fact, north.gap, north.factBase, north.factMonth]).toEqual([
            5,
            1,
            -4,
            2,
            '2026-01',
        ]);
        const south = rows.find(r => r.subject === '2:brand-a')!;
        expect([south.plan, south.fact, south.unavailableReason]).toEqual([3, 0, null]);
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({
            filters: { manufacturerIds: ['brand-a'] },
            sets: [
                { setId: 'p.0', unitIds: ['cp-1', 'cp-2'] },
                { setId: 'p.1', unitIds: ['cp-3'] },
            ],
        });
    });

    it('gives no figure with a typed reason when the source cannot say', async () => {
        const planId = await createDistributionPlan();
        const reasons = async (stubs: Stubs, mayRead = true): Promise<unknown[]> =>
            (await factRows(stubs, mayRead, planId)).rows
                .filter(r => r.subject === '1:brand-a')
                .map(r => [r.fact, r.unavailableReason]);
        expect(await reasons({ ranges: 1 })).toEqual([[null, 'product range not counted']]);
        expect(await reasons({ members: null })).toEqual([[null, 'no customer set']]);
        expect(await reasons({ outcome: 'TOO_LARGE' })).toEqual([[null, 'fact request too large']]);
        expect(await reasons({ outcome: 'UNAVAILABLE' })).toEqual([
            [null, 'analytics unavailable'],
        ]);
        expect(await reasons({ visible: new Set(['cp-1']) })).toEqual([[null, 'customers hidden']]);
        expect(await reasons({}, false)).toEqual([[null, 'no analytics right']]);
    });

    it('says the period has not started for a month to come', async () => {
        const planId = await createDistributionPlan({
            periodStart: new Date('2099-01-01'),
            periodEnd: new Date('2099-01-31'),
        });
        const dto = await factOf({}).service.fact(ctx, await versionOf(planId), null, true);
        expect(dto.rows.map(r => [r.fact, r.unavailableReason])).toEqual([
            [null, 'period not started'],
            [null, 'period not started'],
        ]);
    });

    it('counts zero for a territory without partners and does not ask the source', async () => {
        const planId = await createDistributionPlan({
            distributionLines: [dline(SOUTH, 'brand-a', 3)],
        });
        const { service, asked } = factOf({});
        const dto = await service.fact(ctx, await versionOf(planId), null, true);
        expect(dto.rows.map(r => [r.fact, r.factBase])).toEqual([[0, 0]]);
        expect(asked).toEqual([]);
    });
});
