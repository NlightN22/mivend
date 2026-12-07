import { describe, expect, it } from 'vitest';

import {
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
    teamErpIds: new Set(),
    ownerInTeam: false,
    isOwner: false,
    ...over,
});
const ids = (set: Set<number>): number[] => [...set].sort((a, b) => a - b);

const manager = access({ readErpIds: new Set(['mgr-1']), writeErpId: 'mgr-1' });
const teamOf = (...erpIds: string[]): Partial<PlanAccess> => ({
    kind: 'team',
    readErpIds: new Set(erpIds),
    teamErpIds: new Set(erpIds),
    writeErpId: erpIds[0],
});
const head = access(teamOf('head-1', 'mgr-1', 'mgr-2'));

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

describe('the reporting hierarchy, not the department', () => {
    it('a head of the plan owner reads the whole plan below and changes nothing', () => {
        const parent = access({ ...teamOf('boss-0'), ownerInTeam: true });
        expect(readsWholePlan(parent)).toBe(true);
        const view = lineAccess(tree, parent);
        expect(ids(view.visible)).toHaveLength(12);
        expect(view.writable.size).toBe(0);
    });

    it('a head sees and sets a subordinate of another department, at any depth, without a line of the own', () => {
        const boss = access(teamOf('boss-9', 'head-3', 'mgr-4'));
        const view = lineAccess(tree, boss);
        expect(ids(view.visible)).toEqual([11, 12]);
        expect(ids(view.writable)).toEqual([11, 12]);
        expect(view.owned.size).toBe(0);
    });

    it('a peer in the same department is not visible without a hierarchy link', () => {
        const view = lineAccess(tree, head);
        expect(view.visible.has(8)).toBe(false);
        expect(view.visible.has(9)).toBe(false);
        expect(view.writable.has(9)).toBe(false);
    });

    it('a head who answers for every person under a sub-department line owns that line', () => {
        const sub = access(teamOf('head-3', 'mgr-4'));
        const view = lineAccess(tree, sub);
        expect(ids(view.visible)).toEqual([10, 11, 12]);
        expect(ids(view.owned)).toEqual([10, 11]);
        expect(view.writable.has(10)).toBe(false);
    });

    it("a sub-department line with a person outside the team is not the caller's", () => {
        const sub = access(teamOf('head-3'));
        expect(lineAccess(tree, sub).owned.has(10)).toBe(false);
    });

    it('a team line above the own line never makes the own target editable', () => {
        const view = lineAccess(tree, access(teamOf('mgr-1', 'head-1')));
        expect(view.writable.has(3)).toBe(false);
        expect(view.writable.has(6)).toBe(true);
        expect(view.writable.has(4)).toBe(true);
    });

    it('without a hierarchy the caller keeps the own line only', () => {
        const alone = access({
            kind: 'team',
            ...{ readErpIds: new Set(['mgr-3']) },
            writeErpId: 'mgr-3',
        });
        expect(ids(lineAccess(tree, alone).visible)).toEqual([9]);
    });

    it('does not read the whole plan as a head of a line below the top', () => {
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
