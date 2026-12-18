import { describe, expect, it } from 'vitest';

import {
    assertDistributionKpis,
    assertLinesFitPlan,
    assertSingleMonth,
    distributionDrafts,
    distributionSubject,
    parseDistributionSubject,
} from '../../distribution-plan-rules';
import { lineAccess, type PlanAccess } from '../../line-scope';
import { lockedLines, sharedAnchors, submitBlock } from '../../part-rules';
import { validateLineTree } from '../../line-tree';
import type { FrozenKpi } from '../../types';

const kpi = (over: Partial<FrozenKpi> = {}): FrozenKpi => ({
    name: 'Partners',
    unit: 'count',
    additive: false,
    factSource: null,
    definitionVersion: 1,
    filters: [],
    count: { countingUnit: 'partner', window: 'calendarMonth', thresholdAmount: null },
    ...over,
});

describe('the subject of a distribution line', () => {
    it('joins the territory and the brand and splits at the first colon only', () => {
        expect(distributionSubject(7, 'brand-a')).toBe('7:brand-a');
        expect(parseDistributionSubject('7:brand:with:colons')).toEqual({
            territoryId: 7,
            brandErpId: 'brand:with:colons',
        });
        for (const bad of ['', 'brand-a', ':brand', '7:', 'x:brand', '1.5:brand']) {
            expect(parseDistributionSubject(bad)).toBeNull();
        }
    });
});

describe('distribution plan rules', () => {
    it('covers exactly one calendar month', () => {
        expect(() => assertSingleMonth('2026-02-01', '2026-02-28')).not.toThrow();
        expect(() => assertSingleMonth('2028-02-01', '2028-02-29')).not.toThrow();
        for (const [from, to] of [
            ['2026-02-02', '2026-02-28'],
            ['2026-02-01', '2026-02-27'],
            ['2026-02-01', '2026-03-31'],
        ]) {
            expect(() => assertSingleMonth(from, to)).toThrow(/exactly one calendar month/);
        }
    });

    it('counts partners with a count KPI that has no slice sets', () => {
        expect(() => assertDistributionKpis({ partners: kpi() })).not.toThrow();
        const bad = [
            kpi({ unit: 'money', count: undefined }),
            kpi({
                count: {
                    countingUnit: 'delivery-point',
                    window: 'calendarMonth',
                    thresholdAmount: null,
                },
            }),
            kpi({ filters: [{ setCode: 'brands' }] }),
        ];
        for (const one of bad) {
            expect(() => assertDistributionKpis({ one })).toThrow(/cannot be used/);
        }
    });

    it('makes top lines whose target equals the count and refuses a bad line', () => {
        const drafts = distributionDrafts([
            { territoryId: '3', brandErpId: 'b', metric: 'partners', count: 4 },
        ]);
        expect(drafts).toEqual([
            {
                key: 'distribution:0',
                parentKey: null,
                kind: 'distribution',
                subjectId: '3:b',
                metric: 'partners',
                targetAmount: 4,
                proposalAmount: null,
                amount: 4,
            },
        ]);
        expect(() => validateLineTree(drafts)).not.toThrow();
        const line = { territoryId: '3', brandErpId: 'b', metric: 'partners', count: 1 };
        for (const bad of [
            { ...line, territoryId: 'x' },
            { ...line, territoryId: '0' },
            { ...line, brandErpId: ' ' },
            { ...line, count: -1 },
            { ...line, count: 0.5 },
            { ...line, count: 1_000_000_000 },
        ]) {
            expect(() => distributionDrafts([bad])).toThrow();
        }
    });

    it('keeps distribution lines to distribution plans', () => {
        expect(() => assertLinesFitPlan(true, [{ kind: 'distribution' }])).not.toThrow();
        expect(() => assertLinesFitPlan(false, [{ kind: 'department' }])).not.toThrow();
        expect(() => assertLinesFitPlan(true, [{ kind: 'department' }])).toThrow(
            /distribution lines only/,
        );
        expect(() => assertLinesFitPlan(false, [{ kind: 'distribution' }])).toThrow(
            /belong to a distribution plan/,
        );
    });

    it('allows no child under a distribution line and no distribution line below another', () => {
        const top = {
            key: 'a',
            parentKey: null,
            kind: 'distribution' as const,
            subjectId: '1:b',
            metric: 'm',
            targetAmount: 1,
            proposalAmount: null,
            amount: 1,
        };
        expect(() =>
            validateLineTree([
                top,
                { ...top, key: 'b', parentKey: 'a', kind: 'head', subjectId: 'h' },
            ]),
        ).toThrow(/cannot sit under/);
        expect(() =>
            validateLineTree([top, { ...top, key: 'b', parentKey: 'a', subjectId: '2:b' }]),
        ).toThrow(/cannot sit under/);
    });
});

describe('distribution lines in scope and approval', () => {
    const lines = [
        { id: 1, parentLineId: null, kind: 'distribution' as const, subjectId: '1:b' },
        { id: 2, parentLineId: null, kind: 'distribution' as const, subjectId: '2:b' },
    ];
    const access = (over: Partial<PlanAccess>): PlanAccess => ({
        kind: 'team',
        readErpIds: new Set(),
        writeErpId: 'head',
        teamErpIds: new Set(['head']),
        ownerInTeam: false,
        isOwner: false,
        ...over,
    });

    it('shows a reader the lines of the own territories and lets only the whole-plan writers change them', () => {
        const reader = lineAccess(lines, access({ territoryIds: new Set(['2']) }));
        expect([...reader.visible]).toEqual([2]);
        expect([reader.owned.size, reader.writable.size, reader.attachable.size]).toEqual([
            0, 0, 0,
        ]);
        expect(lineAccess(lines, access({})).visible.size).toBe(0);
        const owner = lineAccess(lines, access({ isOwner: true }));
        expect([...owner.visible].sort()).toEqual([1, 2]);
        expect([...owner.writable].sort()).toEqual([1, 2]);
    });

    it('sends distribution lines up as one part anchored at the first line', () => {
        const input = {
            lines,
            anchorLineId: 1,
            owned: true,
            versionIsDraft: true,
            statusOf: () => null,
        };
        expect(submitBlock(input)).toBeNull();
        expect(submitBlock({ ...input, owned: false })).toBe('NOT_OWNER');
        expect([...sharedAnchors(lines).values()]).toEqual(lines.map(() => 1));
        expect(lockedLines(lines, [{ anchorLineId: 1, status: 'submitted' }]).size).toBe(
            lines.length,
        );
    });
});
