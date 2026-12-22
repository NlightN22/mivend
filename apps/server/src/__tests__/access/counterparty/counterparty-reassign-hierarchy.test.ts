import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { HierarchyPeople, type HierarchyPerson } from '../harness/hierarchy-people';
import { idOf, listed, stateOf } from './counterparty-queries';

const REASSIGN = `mutation($c: ID!, $a: ID!) { reassignCounterpartyManager(counterpartyId: $c, administratorId: $a) { id assignedManagerId } }`;

// A head hands a customer to a subordinate of another department (documented: a subordinate of any branch, nobody else outside the branch).
describe('counterparty reassignment across the hierarchy', () => {
    const people = new HierarchyPeople();
    let sub: HierarchyPerson;
    let stranger: HierarchyPerson;
    let head: string;
    let original: string | null;

    beforeAll(async () => {
        sub = await people.person('sub-b', 'head-a');
        stranger = await people.person('stranger-b', null);
        head = await staffToken('head-a');
        original = (await stateOf('a-own')).assignedManagerId;
    });

    afterAll(async () => {
        const root = await staffToken('superadmin');
        if (original) await admin(root, REASSIGN, { c: idOf('a-own'), a: original });
        await people.cleanup();
    });

    it('the head hands his customer to a subordinate of another department, who then lists it', async () => {
        const result = await admin<{ reassignCounterpartyManager: { assignedManagerId: string } }>(
            head,
            REASSIGN,
            { c: idOf('a-own'), a: sub.id },
        );
        expect(result.errors).toEqual([]);
        expect(result.data?.reassignCounterpartyManager.assignedManagerId).toBe(sub.id);
        expect((await stateOf('a-own')).assignedManagerId).toBe(sub.id);
        expect((await listed(sub.token)).ids).toContain(idOf('a-own'));
    });

    it('refuses a manager of another department who is not a subordinate, with an explicit refusal, not an empty result, and nothing written', async () => {
        const before = await stateOf('a-own');
        const result = await admin(head, REASSIGN, { c: idOf('a-own'), a: stranger.id });
        expect(result.errors.join()).toMatch(DENIED);
        expect(result.data).toBeNull();
        expect(await stateOf('a-own')).toEqual(before);
    });

    it('does not let a head hand a customer of another branch to his own subordinate', async () => {
        const before = await stateOf('b-own');
        const result = await admin(head, REASSIGN, { c: idOf('b-own'), a: sub.id });
        expect(result.errors.join()).toMatch(DENIED);
        expect(await stateOf('b-own')).toEqual(before);
        expect(seed().counterparties['b-own']).toBeDefined();
    });
});
