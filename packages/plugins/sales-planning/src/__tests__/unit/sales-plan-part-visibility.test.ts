import { describe, expect, it } from 'vitest';

import { SalesPlanPartVisibilityService } from '../../sales-plan-part-visibility.service';
import type { PlanScope } from '../../sales-plan-scope.service';
import { SalesPlan } from '../../entities/sales-plan.entity';
import { SalesPlanLine } from '../../entities/sales-plan-line.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';

// dept-1 > head-1 > mgr-1 > customer-1; head-1 > mgr-2; dept-1 > head-2 > mgr-3
const line = (id: number, parentLineId: number | null, kind: string, subjectId: string) => ({
    id,
    versionId: 1,
    parentLineId,
    kind,
    subjectId,
});
const lines = [
    line(1, null, 'department', 'dept-1'),
    line(2, 1, 'head', 'head-1'),
    line(3, 2, 'manager', 'mgr-1'),
    line(4, 3, 'customer', 'customer-1'),
    line(5, 2, 'manager', 'mgr-2'),
    line(6, 1, 'head', 'head-2'),
    line(7, 6, 'manager', 'mgr-3'),
];
const plan = { id: 1, departmentErpId: 'dept-1', ownerAdministratorId: '99' };

function visibility(
    scope: Partial<PlanScope>,
    planIds: number[] | null = [1],
    extraLines: typeof lines = [],
) {
    const rows: Array<[unknown, unknown[]]> = [
        [SalesPlan, [plan]],
        [
            SalesPlanVersion,
            [
                { id: 1, planId: 1 },
                { id: 2, planId: 1 },
            ],
        ],
        [SalesPlanLine, [...lines, ...extraLines]],
    ];
    const connection = {
        getRepository: (_ctx: unknown, entity: unknown) => ({
            find: async () => rows.find(([e]) => e === entity)?.[1] ?? [],
        }),
    };
    const base: PlanScope = {
        kind: 'own',
        administratorId: '1',
        callerErpId: null,
        readErpIds: new Set(),
        departmentErpIds: null,
        rootDepartmentErpId: null,
        ...scope,
    };
    return new SalesPlanPartVisibilityService(
        connection as never,
        { resolve: async () => base } as never,
        { visiblePlanIds: async () => planIds } as never,
    ).visibleParts({} as never);
}
const sorted = (ids: number[]): number[] => [...ids].sort((a, b) => a - b);

describe('SalesPlanPartVisibilityService', () => {
    it('reads every version of the plan with its own lines and never mixes them', async () => {
        const second = [
            { id: 11, versionId: 2, parentLineId: null, kind: 'department', subjectId: 'dept-1' },
            { id: 12, versionId: 2, parentLineId: 11, kind: 'head', subjectId: 'head-2' },
            { id: 13, versionId: 2, parentLineId: 12, kind: 'manager', subjectId: 'mgr-1' },
        ];
        const v = await visibility(
            { readErpIds: new Set(['mgr-1']), callerErpId: 'mgr-1' },
            [1],
            second,
        );
        expect(sorted(v.anchorLineIds)).toEqual([3, 4, 13]);
    });

    it('shows a manager the own line and below, never the head above or the peer', async () => {
        const v = await visibility({ readErpIds: new Set(['mgr-1']), callerErpId: 'mgr-1' });
        expect(v.wholePlanIds).toEqual([]);
        expect(sorted(v.anchorLineIds)).toEqual([3, 4]);
    });

    it('shows a head the own line and every line below, not the other head', async () => {
        const v = await visibility({
            kind: 'department',
            readErpIds: new Set(['head-1']),
            callerErpId: 'head-1',
            departmentErpIds: ['dept-1'],
            rootDepartmentErpId: 'dept-1',
        });
        expect(v.wholePlanIds).toEqual([]);
        expect(sorted(v.anchorLineIds)).toEqual([2, 3, 4, 5]);
    });

    it('shows the head of a parent department every part of the plan', async () => {
        const v = await visibility({
            kind: 'department',
            departmentErpIds: ['dept-0', 'dept-1'],
            rootDepartmentErpId: 'dept-0',
        });
        expect(v).toEqual({ wholePlanIds: [1], anchorLineIds: [] });
    });

    it('shows the plan owner every part and the company-wide scope every plan', async () => {
        expect(await visibility({ administratorId: '99' })).toEqual({
            wholePlanIds: [1],
            anchorLineIds: [],
        });
        expect(await visibility({ kind: 'all' }, null)).toEqual({
            wholePlanIds: null,
            anchorLineIds: [],
        });
    });

    it('shows nothing when no plan is visible', async () => {
        expect(await visibility({}, [])).toEqual({ wholePlanIds: [], anchorLineIds: [] });
    });
});
