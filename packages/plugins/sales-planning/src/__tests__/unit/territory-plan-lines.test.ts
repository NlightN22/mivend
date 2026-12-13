import { describe, expect, it } from 'vitest';

import type { LineDraft } from '../../line-tree';
import { carriesAmounts, dropConfirmation, splitRetake } from '../../composition-drop';
import { validateLineTree } from '../../line-tree';
import { planWarnings } from '../../sales-plan-mapping';
import { reconcileTerritoryLines, territoryLines } from '../../territory-plan-lines';

const base = {
    departmentErpId: 'dept-1',
    headErpId: 'head-1',
    assigneeErpId: 'mgr-1',
    memberPartnerUuids: ['c1', 'c2'],
};
const subjects = (lines: LineDraft[], kind: string, metric = 'turnover'): string[] =>
    lines
        .filter(l => l.kind === kind && l.metric === metric)
        .map(l => l.subjectId)
        .sort();

describe('territoryLines', () => {
    it('builds department, head, manager and customer lines per KPI and the tree is valid', () => {
        const lines = territoryLines(['turnover', 'margin'], base);
        expect(lines).toHaveLength(10);
        expect(subjects(lines, 'head')).toEqual(['head-1']);
        expect(subjects(lines, 'manager', 'margin')).toEqual(['mgr-1']);
        expect(subjects(lines, 'partner')).toEqual(['c1', 'c2']);
        expect(() => validateLineTree(lines)).not.toThrow();
        expect(lines.every(l => l.amount === 0 && l.targetAmount === 0)).toBe(true);
    });

    it('without an assignee stops at the head line, without a head ERP id at the department line', () => {
        expect(
            territoryLines(['turnover'], { ...base, assigneeErpId: null }).map(l => l.kind),
        ).toEqual(['department', 'head']);
        expect(territoryLines(['turnover'], { ...base, headErpId: null }).map(l => l.kind)).toEqual(
            ['department'],
        );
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
            memberPartnerUuids: ['c1', 'c3'],
        });
        expect(subjects(next, 'partner')).toEqual(['c1', 'c3']);
        expect(next.find(l => l.subjectId === 'c1')?.amount).toBe(500);
        expect(next.find(l => l.subjectId === 'c3')?.amount).toBe(0);
        expect(() => validateLineTree(next)).not.toThrow();
    });

    it('adds no second line for a member the owner keeps under another head', () => {
        const [department, head, manager, , c2] = territoryLines(['turnover'], base);
        const other = { ...head, key: 'h2', subjectId: 'head-2' };
        const otherManager = { ...manager, key: 'm2', parentKey: 'h2', subjectId: 'mgr-2' };
        const moved = { ...c2, key: 'x', parentKey: 'm2', subjectId: 'c1', amount: 700 };
        const next = reconcileTerritoryLines(
            [department, head, manager, c2, other, otherManager, moved],
            ['turnover'],
            base,
        );
        expect(subjects(next, 'partner')).toEqual(['c1', 'c2']);
        expect(next.find(l => l.subjectId === 'c1')?.amount).toBe(700);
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
        expect(subjects(next, 'partner')).toEqual(['c1', 'c2']);
    });

    it('drops the manager and customer lines when nobody is assigned and restores them later', () => {
        const none = reconcileTerritoryLines(edited(), ['turnover'], {
            ...base,
            assigneeErpId: null,
        });
        expect(none.map(l => l.kind)).toEqual(['department', 'head']);
        const again = reconcileTerritoryLines(none, ['turnover'], base);
        expect(subjects(again, 'partner')).toEqual(['c1', 'c2']);
        expect(() => validateLineTree(again)).not.toThrow();
    });
});

describe('reconcile with a new head', () => {
    it('moves the head line to the new head and keeps everything below it', () => {
        const lines = territoryLines(['turnover'], base).map(l =>
            l.kind === 'head' ? { ...l, amount: 700 } : l,
        );
        const next = reconcileTerritoryLines(lines, ['turnover'], { ...base, headErpId: 'head-2' });
        expect(next.filter(l => l.kind === 'head')).toMatchObject([
            { subjectId: 'head-2', amount: 700 },
        ]);
        expect(subjects(next, 'partner')).toEqual(['c1', 'c2']);
        expect(() => validateLineTree(next)).not.toThrow();
    });
});

describe('splitRetake', () => {
    it('reports every line that would not be stored, including those below a line that left', () => {
        const lines = territoryLines(['turnover'], base).map(l => ({ ...l, amount: 5 }));
        const second = { ...lines[2], key: 'm2', subjectId: 'mgr-9' };
        const below = { ...lines[3], key: 'c9', parentKey: 'm2', subjectId: 'c9' };
        const existing = [...lines, second, below];
        const split = splitRetake(existing, reconcileTerritoryLines(existing, ['turnover'], base));
        expect(split.dropped.map(l => l.key)).toEqual(['m2', 'c9']);
        expect(split.lines).toHaveLength(lines.length);
    });

    it('counts any entered figure and ties the confirmation to the figures, not their order', () => {
        const [a, b] = territoryLines(['turnover'], base);
        expect(carriesAmounts(a)).toBe(false);
        expect(carriesAmounts({ ...a, proposalAmount: 1 })).toBe(true);
        expect(carriesAmounts({ ...a, targetAmount: 1 })).toBe(true);
        expect(dropConfirmation([a, b])).toBe(dropConfirmation([b, a]));
        expect(dropConfirmation([a])).not.toBe(dropConfirmation([{ ...a, amount: 1 }]));
    });
});

describe('planWarnings', () => {
    const snapshot = (assignee: unknown): never =>
        ({ territory: { id: '1', name: 'n', channel: 'c' }, assignee }) as never;
    it('warns about a head without an ERP id first', () => {
        const withHead = {
            territory: { id: '1', name: 'n', channel: 'c' },
            head: { administratorId: '1', erpId: null },
            assignee: { administratorId: '2', erpId: 'm' },
        } as never;
        expect(planWarnings(withHead)).toEqual(['HEAD_WITHOUT_ERP_ID']);
    });

    it('warns about a missing assignee or a missing ERP id and stays silent for other plans', () => {
        expect(planWarnings(snapshot(null))).toEqual(['NO_ASSIGNEE']);
        expect(planWarnings(snapshot({ administratorId: '1', erpId: null }))).toEqual([
            'ASSIGNEE_WITHOUT_ERP_ID',
        ]);
        expect(planWarnings(snapshot({ administratorId: '1', erpId: 'm' }))).toEqual([]);
        expect(planWarnings(null)).toEqual([]);
    });
});
