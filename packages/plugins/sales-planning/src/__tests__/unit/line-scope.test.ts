import { describe, expect, it } from 'vitest';

import { departmentSubtree, levelOf, lineVisibility } from '../../line-scope';

const lines = [
    { id: 1, parentLineId: null, kind: 'department' as const, subjectId: 'dep-a' },
    { id: 2, parentLineId: 1, kind: 'manager' as const, subjectId: 'mgr-1' },
    { id: 3, parentLineId: 1, kind: 'manager' as const, subjectId: 'mgr-2' },
    { id: 4, parentLineId: 2, kind: 'customer' as const, subjectId: 'customer-1' },
    { id: 5, parentLineId: 3, kind: 'customer' as const, subjectId: 'customer-2' },
];

describe('lineVisibility', () => {
    it('shows every line to a department head and above', () => {
        const view = lineVisibility(lines, { kind: 'department', managerErpIds: new Set() });
        expect([...view.inScope].sort()).toEqual([1, 2, 3, 4, 5]);
        expect(view.ancestors.size).toBe(0);
    });

    it('limits a manager to the own subtree and shows the department line as a total only', () => {
        const view = lineVisibility(lines, { kind: 'own', managerErpIds: new Set(['mgr-1']) });
        expect([...view.inScope].sort()).toEqual([2, 4]);
        expect([...view.ancestors]).toEqual([1]);
    });

    it('shows nothing to a manager with no line in the plan', () => {
        const view = lineVisibility(lines, { kind: 'own', managerErpIds: new Set(['mgr-9']) });
        expect(view.inScope.size).toBe(0);
        expect(view.ancestors.size).toBe(0);
    });
});

describe('departmentSubtree', () => {
    it('collects the department and every department below it, once', () => {
        const departments = [
            { erpId: 'a', parentErpId: null },
            { erpId: 'b', parentErpId: 'a' },
            { erpId: 'c', parentErpId: 'b' },
            { erpId: 'd', parentErpId: 'x' },
        ];
        expect(departmentSubtree('b', departments).sort()).toEqual(['b', 'c']);
    });

    it('survives a cycle in the ERP data', () => {
        const departments = [
            { erpId: 'a', parentErpId: 'b' },
            { erpId: 'b', parentErpId: 'a' },
        ];
        expect(departmentSubtree('a', departments).sort()).toEqual(['a', 'b']);
    });
});

describe('lineVisibility with a head level', () => {
    const tree = [
        { id: 1, parentLineId: null, kind: 'department' as const, subjectId: 'dep-a' },
        { id: 2, parentLineId: 1, kind: 'head' as const, subjectId: 'head-1' },
        { id: 3, parentLineId: 2, kind: 'manager' as const, subjectId: 'mgr-1' },
        { id: 4, parentLineId: 2, kind: 'manager' as const, subjectId: 'mgr-2' },
        { id: 5, parentLineId: 3, kind: 'customer' as const, subjectId: 'customer-1' },
    ];

    it('shows the head and the department above a manager as read-only totals', () => {
        const view = lineVisibility(tree, { kind: 'own', managerErpIds: new Set(['mgr-1']) });
        expect([...view.inScope].sort()).toEqual([3, 5]);
        expect([...view.ancestors].sort()).toEqual([1, 2]);
    });

    it('lets a department head see and edit the head line with everything below', () => {
        const view = lineVisibility(tree, { kind: 'department', managerErpIds: new Set() });
        expect(view.inScope.has(2)).toBe(true);
        expect(view.ancestors.size).toBe(0);
    });
});

describe('levelOf', () => {
    const shown = [
        { id: 1, parentLineId: null },
        { id: 2, parentLineId: 1 },
        { id: 3, parentLineId: 1 },
        { id: 4, parentLineId: 2 },
        { id: 9, parentLineId: 8 },
    ];

    it('returns the roots: no parent, or a parent the caller cannot see', () => {
        expect(levelOf(shown, null).map(l => l.id)).toEqual([1, 9]);
    });

    it('returns only the direct children of the given line', () => {
        expect(levelOf(shown, 1).map(l => l.id)).toEqual([2, 3]);
        expect(levelOf(shown, 4)).toEqual([]);
    });
});
