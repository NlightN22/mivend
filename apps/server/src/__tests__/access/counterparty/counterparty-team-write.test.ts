import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { HierarchyPeople, type HierarchyPerson } from '../harness/hierarchy-people';
import { idOf, listed, stateOf, visibleById } from './counterparty-queries';

const REASSIGN = `mutation($c: ID!, $a: ID!) { reassignCounterpartyManager(counterpartyId: $c, administratorId: $a) { id } }`;
const OVERRIDE = `mutation($c: ID!, $b: String) { setCounterpartyBranchOverride(counterpartyId: $c, branchId: $b) }`;

// The team is read-only for a head: his subordinate of another department's customer is listed, but never writable (#522 regression shape).
describe('a head and the customer of his cross-department subordinate', () => {
    const people = new HierarchyPeople();
    let sub: HierarchyPerson;
    let head: string;
    let original: string | null;

    beforeAll(async () => {
        sub = await people.person('team-sub', 'head-a');
        head = await staffToken('head-a');
        original = (await stateOf('a-own')).assignedManagerId;
        const root = await staffToken('superadmin');
        const moved = await admin(root, REASSIGN, { c: idOf('a-own'), a: sub.id });
        expect(moved.errors).toEqual([]);
    });

    afterAll(async () => {
        const root = await staffToken('superadmin');
        if (original) await admin(root, REASSIGN, { c: idOf('a-own'), a: original });
        await people.cleanup();
    });

    it('reads it through the reporting team', async () => {
        expect(await visibleById(head, 'a-own')).toBe(true);
        expect((await listed(head)).ids).toContain(idOf('a-own'));
    });

    it('is refused when he reassigns it and nothing is written', async () => {
        const before = await stateOf('a-own');
        const result = await admin(head, REASSIGN, {
            c: idOf('a-own'),
            a: seed().admins['head-a'],
        });
        expect(result.errors.join()).toMatch(DENIED);
        expect(result.data).toBeNull();
        expect(await stateOf('a-own')).toEqual(before);
    });

    it('is refused when he overrides its branch and nothing is written', async () => {
        const before = await stateOf('a-own');
        const result = await admin(head, OVERRIDE, { c: idOf('a-own'), b: null });
        expect(result.errors.join()).toMatch(DENIED);
        expect(await stateOf('a-own')).toEqual(before);
    });
});
