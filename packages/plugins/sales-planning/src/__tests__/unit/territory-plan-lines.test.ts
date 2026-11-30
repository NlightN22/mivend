import { describe, expect, it } from 'vitest';

import type { LineDraft } from '../../line-tree';
import { validateLineTree } from '../../line-tree';
import { planWarnings } from '../../sales-plan-mapping';
import { reconcileTerritoryLines, territoryLines } from '../../territory-plan-lines';

const base = { departmentErpId: 'dept-1', assigneeErpId: 'mgr-1', memberErpIds: ['c1', 'c2'] };
const subjects = (lines: LineDraft[], kind: string, metric = 'turnover'): string[] =>
    lines
        .filter(l => l.kind === kind && l.metric === metric)
        .map(l => l.subjectId)
        .sort();

describe('territoryLines', () => {
    it('builds department, manager and customer lines per KPI and the tree is valid', () => {
        const lines = territoryLines(['turnover', 'margin'], base);
        expect(lines).toHaveLength(8);
        expect(subjects(lines, 'manager', 'margin')).toEqual(['mgr-1']);
        expect(subjects(lines, 'customer')).toEqual(['c1', 'c2']);
        expect(() => validateLineTree(lines)).not.toThrow();
        expect(lines.every(l => l.amount === 0 && l.targetAmount === 0)).toBe(true);
    });

    it('without an assignee carries the department line only', () => {
        const lines = territoryLines(['turnover'], { ...base, assigneeErpId: null });
        expect(lines.map(l => l.kind)).toEqual(['department']);
    });
});

describe('reconcileTerritoryLines', () => {
    const edited = (): LineDraft[] =>
        territoryLines(['turnover'], base).map(l =>
            l.subjectId === 'c1' ? { ...l, targetAmount: 500, amount: 500 } : l,
        );

    it('keeps amounts of staying members, adds new ones at zero and drops the removed', () => {
        const next = reconcileTerritoryLines(edited(), ['turnover'], {
            ...base,
            memberErpIds: ['c1', 'c3'],
        });
        expect(subjects(next, 'customer')).toEqual(['c1', 'c3']);
        expect(next.find(l => l.subjectId === 'c1')?.amount).toBe(500);
        expect(next.find(l => l.subjectId === 'c3')?.amount).toBe(0);
        expect(() => validateLineTree(next)).not.toThrow();
    });

    it('moves the manager line to a new assignee keeping its amount and customers', () => {
        const lines = edited().map(l => (l.kind === 'manager' ? { ...l, amount: 900 } : l));
        const next = reconcileTerritoryLines(lines, ['turnover'], {
            ...base,
            assigneeErpId: 'mgr-2',
        });
        expect(next.filter(l => l.kind === 'manager')).toMatchObject([
            { subjectId: 'mgr-2', amount: 900 },
        ]);
        expect(subjects(next, 'customer')).toEqual(['c1', 'c2']);
    });

    it('drops the manager and customer lines when nobody is assigned and restores them later', () => {
        const none = reconcileTerritoryLines(edited(), ['turnover'], {
            ...base,
            assigneeErpId: null,
        });
        expect(none.map(l => l.kind)).toEqual(['department']);
        const again = reconcileTerritoryLines(none, ['turnover'], base);
        expect(subjects(again, 'customer')).toEqual(['c1', 'c2']);
        expect(() => validateLineTree(again)).not.toThrow();
    });
});

describe('planWarnings', () => {
    const snapshot = (assignee: unknown): never =>
        ({ territory: { id: '1', name: 'n', channel: 'c' }, assignee }) as never;
    it('warns about a missing assignee or a missing ERP id and stays silent for other plans', () => {
        expect(planWarnings(snapshot(null))).toEqual(['NO_ASSIGNEE']);
        expect(planWarnings(snapshot({ administratorId: '1', erpId: null }))).toEqual([
            'ASSIGNEE_WITHOUT_ERP_ID',
        ]);
        expect(planWarnings(snapshot({ administratorId: '1', erpId: 'm' }))).toEqual([]);
        expect(planWarnings(null)).toEqual([]);
    });
});
