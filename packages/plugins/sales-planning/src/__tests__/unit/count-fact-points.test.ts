import { describe, expect, it, vi } from 'vitest';

import { CountFactService } from '../../count-fact.service';
import type { FrozenKpi } from '../../types';

vi.mock('../../count-fact-points', () => ({
    deliveryPointBase: vi.fn(
        async (_c: unknown, _x: unknown, members: string[]) => members.length * 4,
    ),
}));

const kpi: FrozenKpi = {
    name: 'Active points',
    unit: 'count',
    additive: false,
    factSource: 'activeUnits',
    definitionVersion: 1,
    filters: [],
    count: { countingUnit: 'delivery-point', window: 'calendarMonth', thresholdAmount: null },
};

describe('CountFactService delivery-point unit', () => {
    it('asks for point units filtered by the members, reads the total row and bases on the points', async () => {
        const asked: Array<Record<string, unknown>> = [];
        const base = {
            countActiveUnits: vi.fn(async (request: Record<string, unknown>) => {
                asked.push(request);
                return {
                    outcome: 'OK',
                    rows: [
                        {
                            setId: '',
                            periodStart: new Date('2026-10-01T00:00:00Z'),
                            activeUnits: 5,
                        },
                    ],
                };
            }),
        };
        const members = {
            onDays: vi.fn(
                async (_c: unknown, _t: number, days: string[]) =>
                    new Map(days.map(d => [d, [{ partner: 'p1', ids: ['c1', 'c2'] }]])),
            ),
        };
        const slices = {
            visibleScope: async () => ({ visible: null, managers: null }),
            resolveGroups: async () => ({
                state: 'OK',
                productCategoryIds: [],
                customerGroupIds: [],
                empty: false,
            }),
        };
        const service = new CountFactService(
            {} as never,
            slices as never,
            base as never,
            members as never,
            { rangesFor: async () => null } as never,
        );
        const outcomes = await service.read({} as never, {
            version: {
                snapshot: {
                    kpis: { act: kpi },
                    sets: {},
                    head: { erpId: 'head-1' },
                    assignee: { erpId: 'mgr-1' },
                },
            } as never,
            plan: { territoryId: 5, periodStart: '2026-10-01', periodEnd: '2026-10-31' } as never,
            code: 'act',
            lines: [{ id: 1, parentLineId: null, kind: 'department', subjectId: 'd' }] as never,
            read: { budget: { remaining: 5, exceeded: false }, scope: null },
        });
        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({
            unit: 'DELIVERY_POINT',
            counterpartyIds: ['c1', 'c2'],
            sets: [],
        });
        expect(outcomes(1).count?.months).toEqual([
            { month: '2026-10', fact: 5, base: 8, unavailableReason: null },
        ]);
    });
});
