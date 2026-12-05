import { describe, expect, it } from 'vitest';

import {
    departmentSubtree,
    levelOf,
    lineAccess,
    readsWholePlan,
    type PlanAccess,
    type ScopeLine,
} from '../../line-scope';

// dept-1 > head-1 > mgr-1 > customer-1 and customer-9, mgr-2 > customer-2; head-2 > mgr-3; dept-sub > head-3 > mgr-4
const line = (
    id: number,
    parentLineId: number | null,
    kind: ScopeLine['kind'],
    subjectId: string,
): ScopeLine => ({ id, parentLineId, kind, subjectId });
const tree: ScopeLine[] = [
    line(1, null, 'department', 'dept-1'),
    line(2, 1, 'head', 'head-1'),
    line(3, 2, 'manager', 'mgr-1'),
    line(4, 3, 'customer', 'customer-1'),
    line(5, 3, 'customer', 'customer-9'),
    line(6, 2, 'manager', 'mgr-2'),
    line(7, 6, 'customer', 'customer-2'),
    line(8, 1, 'head', 'head-2'),
    line(9, 8, 'manager', 'mgr-3'),
    line(10, 1, 'department', 'dept-sub'),
    line(11, 10, 'head', 'head-3'),
    line(12, 11, 'manager', 'mgr-4'),
];

const access = (over: Partial<PlanAccess>): PlanAccess => ({
    kind: 'own',
    readErpIds: new Set(),
    writeErpId: null,
    departmentErpIds: null,
    rootDepartmentErpId: null,
    planDepartmentErpId: 'dept-1',
    isOwner: false,
    ...over,
});
const ids = (set: Set<number>): number[] => [...set].sort((a, b) => a - b);

const manager = access({ readErpIds: new Set(['mgr-1']), writeErpId: 'mgr-1' });
const head = access({
    kind: 'department',
    readErpIds: new Set(['head-1']),
    writeErpId: 'head-1',
    departmentErpIds: new Set(['dept-1', 'dept-sub']),
    rootDepartmentErpId: 'dept-1',
});

describe('manager', () => {
    const view = lineAccess(tree, manager);

    it('sees the own manager line and the customers below, nothing above or beside', () => {
        expect(ids(view.visible)).toEqual([3, 4, 5]);
    });

    it('changes customers under the own line, not the target of the own line', () => {
        expect(ids(view.writable)).toEqual([4, 5]);
        expect(ids(view.proposable)).toEqual([3, 4, 5]);
        expect(view.wholePlanWrite).toBe(false);
    });

    it('is a stranger to a plan with no line of the own', () => {
        const stranger = lineAccess(
            tree,
            access({ readErpIds: new Set(['mgr-9']), writeErpId: 'mgr-9' }),
        );
        expect(stranger.visible.size).toBe(0);
        expect(stranger.writable.size).toBe(0);
    });
});

describe('head of a group', () => {
    const view = lineAccess(tree, head);

    it('sees the own head line and the managers, customers below, not a peer head or the department', () => {
        expect(ids(view.visible)).toEqual([2, 3, 4, 5, 6, 7]);
    });

    it('sets the targets of the managers below, not the own head target, and not a peer subtree', () => {
        expect(ids(view.writable)).toEqual([3, 4, 5, 6, 7]);
        expect(ids(view.proposable)).toEqual([2, 3, 4, 5, 6, 7]);
    });
});

describe('plan owner and the company-wide scope', () => {
    it('see and change the whole plan, the top line included', () => {
        const owner = lineAccess(tree, { ...head, isOwner: true, writeErpId: 'boss' });
        expect(ids(owner.visible)).toHaveLength(12);
        expect(owner.writable.has(1)).toBe(true);
        expect(owner.wholePlanWrite).toBe(true);
        expect(owner.proposable.size).toBe(0);
        expect(ids(owner.attachable)).toHaveLength(12);
        const director = lineAccess(tree, access({ kind: 'all' }));
        expect(ids(director.visible)).toHaveLength(12);
        expect(ids(director.writable)).toHaveLength(12);
        expect(ids(director.proposable)).toHaveLength(12);
    });
});

describe('a plan owner who holds a line below the top', () => {
    it('owns the own head or manager line beside the top, and gains no other rights by it', () => {
        const owner = lineAccess(tree, { ...head, isOwner: true });
        expect(ids(owner.owned)).toEqual([1, 2]);
        expect(ids(owner.writable)).toHaveLength(12);
        expect(ids(owner.proposable)).toEqual([2, 3, 4, 5, 6, 7]);
        const director = lineAccess(tree, access({ kind: 'all', writeErpId: 'mgr-1' }));
        expect(ids(director.owned)).toEqual([1, 3]);
    });
});

describe('head of a parent or a sub-department', () => {
    it('a head of a parent department reads the whole plan below, and changes nothing', () => {
        const parent = access({
            kind: 'department',
            departmentErpIds: new Set(['dept-0', 'dept-1', 'dept-sub']),
            rootDepartmentErpId: 'dept-0',
            writeErpId: 'boss-0',
        });
        expect(readsWholePlan(parent)).toBe(true);
        const view = lineAccess(tree, parent);
        expect(ids(view.visible)).toHaveLength(12);
        expect(view.writable.size).toBe(0);
    });

    it('a head of a sub-department sees that department line and below, and sets what is below it', () => {
        const sub = access({
            kind: 'department',
            departmentErpIds: new Set(['dept-sub']),
            rootDepartmentErpId: 'dept-sub',
            writeErpId: 'boss-sub',
        });
        const view = lineAccess(tree, sub);
        expect(ids(view.visible)).toEqual([10, 11, 12]);
        expect(ids(view.writable)).toEqual([11, 12]);
        expect(ids(view.proposable)).toEqual([10, 11, 12]);
    });

    it('a non-owner head of the plan department does not read the whole plan', () => {
        expect(readsWholePlan(head)).toBe(false);
    });
});

describe('levelOf', () => {
    it('roots at the own top visible line and lists the direct children of a line', () => {
        const visible = tree.filter(l => lineAccess(tree, manager).visible.has(l.id));
        expect(levelOf(visible, null).map(l => l.id)).toEqual([3]);
        expect(levelOf(visible, 3).map(l => l.id)).toEqual([4, 5]);
        expect(levelOf(visible, 4)).toEqual([]);
    });

    it('answers a parent the caller cannot see as a missing line, though its children are visible', () => {
        const visible = tree.filter(l => lineAccess(tree, manager).visible.has(l.id));
        expect(levelOf(visible, 2)).toEqual([]);
        expect(levelOf(visible, 1)).toEqual([]);
        expect(levelOf(visible, 99)).toEqual([]);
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
