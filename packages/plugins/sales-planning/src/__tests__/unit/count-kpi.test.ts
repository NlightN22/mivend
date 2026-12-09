import { describe, expect, it } from 'vitest';

import {
    COUNT_CUSTOMER_LINE,
    MAX_PLAN_COUNT,
    assertCountLines,
    totalBaseOf,
} from '../../count-kpi';
import { measureOf } from '../../kpi-measure';
import { territoryLines } from '../../territory-plan-lines';
import type { PlanSnapshot } from '../../types';

const snapshot = {
    kpis: { acb: { unit: 'count' }, turnover: { unit: 'money' } },
    head: { administratorId: '1', erpId: 'head-1' },
    assignee: { administratorId: '2', erpId: 'mgr-1' },
    members: ['c1', 'c2', 'c3'],
} as unknown as PlanSnapshot;

const line = (
    over: Record<string, unknown> = {},
): {
    kind: 'manager';
    metric: string;
    subjectId: string;
    parentLineId: number | null;
    targetAmount: number;
    amount: number;
    proposalAmount: number | null;
} => ({
    kind: 'manager' as const,
    metric: 'acb',
    subjectId: 'mgr-1',
    parentLineId: 1 as number | null,
    targetAmount: 2,
    amount: 2,
    proposalAmount: null,
    ...over,
});

describe('count KPI definition', () => {
    it('is never additive, counts active units and keeps an optional threshold', () => {
        expect(measureOf({ unit: 'count', additive: true })).toEqual({
            unit: 'count',
            additive: false,
            factSource: 'activeUnits',
            countParams: {
                countingUnit: 'counterparty',
                window: 'calendarMonth',
                thresholdAmount: null,
            },
        });
        expect(
            measureOf({ unit: 'count', additive: false, countThresholdAmount: 100 }).countParams
                ?.thresholdAmount,
        ).toBe(100);
    });

    it('chooses the counting unit: delivery points beside counterparties', () => {
        expect(
            measureOf({ unit: 'count', additive: false, countingUnit: 'delivery-point' })
                .countParams?.countingUnit,
        ).toBe('delivery-point');
    });

    it.each([
        { unit: 'count', factSource: 'turnover' },
        { unit: 'count', countThresholdAmount: 0 },
        { unit: 'money', factSource: 'activeUnits' },
        { unit: 'money', countThresholdAmount: 100 },
        { unit: 'pieces' },
        { unit: 'count', countingUnit: 'warehouse' },
        { unit: 'money', countingUnit: 'delivery-point' },
    ])('refuses %o', input => {
        expect(() => measureOf({ additive: false, ...input })).toThrow();
    });
});

describe('count plan lines', () => {
    it('are not created for customers, while a money KPI keeps them', () => {
        const lines = territoryLines(['acb', 'turnover'], {
            departmentErpId: 'd',
            headErpId: 'h',
            assigneeErpId: 'm',
            memberErpIds: ['c1'],
            countMetrics: new Set(['acb']),
        });
        expect(lines.filter(l => l.kind === 'customer').map(l => l.metric)).toEqual(['turnover']);
        expect(lines.filter(l => l.metric === 'acb')).toHaveLength(3);
    });

    it('refuse customer lines and values beyond the count limit, money lines are free', () => {
        expect(() => assertCountLines(snapshot, [line({ kind: 'customer' })])).toThrow(
            expect.objectContaining({ extensions: { code: COUNT_CUSTOMER_LINE } }),
        );
        for (const field of ['amount', 'targetAmount', 'proposalAmount']) {
            expect(() =>
                assertCountLines(snapshot, [line({ [field]: MAX_PLAN_COUNT + 1 })]),
            ).toThrow('at most');
        }
        expect(() =>
            assertCountLines(snapshot, [
                line({ metric: 'turnover', kind: 'customer', amount: MAX_PLAN_COUNT + 1 }),
            ]),
        ).not.toThrow();
    });

    it('take the frozen members as the base of the composed chain only', () => {
        expect(totalBaseOf(snapshot, line({ kind: 'department', parentLineId: null }))).toBe(3);
        expect(totalBaseOf(snapshot, line({ kind: 'head', subjectId: 'head-1' }))).toBe(3);
        expect(totalBaseOf(snapshot, line())).toBe(3);
        expect(totalBaseOf(snapshot, line({ subjectId: 'mgr-other' }))).toBe(0);
        expect(totalBaseOf(snapshot, line({ kind: 'department' }))).toBe(0);
        expect(totalBaseOf(snapshot, line({ metric: 'turnover' }))).toBeNull();
    });

    it('takes the delivery-point base for a delivery-point KPI in the chain only', () => {
        const points = {
            ...snapshot,
            kpis: {
                ...snapshot.kpis,
                [line().metric]: {
                    ...snapshot.kpis[line().metric],
                    count: {
                        countingUnit: 'delivery-point',
                        window: 'calendarMonth',
                        thresholdAmount: null,
                    },
                },
            },
        } as typeof snapshot;
        expect(totalBaseOf(points, line(), 7)).toBe(7);
        expect(totalBaseOf(points, line({ subjectId: 'mgr-other' }), 7)).toBe(0);
    });
});
