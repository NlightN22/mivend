import { beforeEach, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gql } from '../harness/graphql';

const QUERY = `query { myWorkTasks(scope: mine, state: open) { available items { approvalId initiatorId cardUrl } } }`;
type Answer = {
    myWorkTasks: { available: boolean; items: { approvalId: string; initiatorId: string }[] };
};

async function stubCalls(): Promise<string[]> {
    return (await fetch(`${inject('workStubUrl')}/__calls`)).json() as Promise<string[]>;
}

beforeEach(async () => {
    await fetch(`${inject('workStubUrl')}/__calls`, { method: 'DELETE' });
});

describe("myWorkTasks reads only the signed-in user's own tasks", () => {
    it.each(['manager-a', 'manager-b', 'head-a', 'head-b'] as const)(
        "%s is asked for with its own employee id and nobody else's",
        async key => {
            const result = await admin<Answer>(await staffToken(key), QUERY);
            expect(result.errors).toEqual([]);
            const items = result.data!.myWorkTasks.items;
            expect(items.map(i => i.initiatorId)).toEqual([`access-emp-${key}`]);
            expect(await stubCalls()).toEqual([`access-emp-${key}`]);
        },
    );

    it.each(['operator-a', 'director'] as const)(
        '%s has no employee id: an empty list and no call to the service',
        async key => {
            const result = await admin<Answer>(await staffToken(key), QUERY);
            expect(result.errors).toEqual([]);
            expect(result.data!.myWorkTasks).toMatchObject({ available: true, items: [] });
            expect(await stubCalls()).toEqual([]);
        },
    );

    it('the superadmin has no employee id either', async () => {
        const result = await admin<Answer>(await staffToken('superadmin'), QUERY);
        expect(result.data!.myWorkTasks.items).toEqual([]);
        expect(await stubCalls()).toEqual([]);
    });

    it('a person cannot be named by the client', async () => {
        const result = await admin(
            await staffToken('manager-a'),
            `query { myWorkTasks(scope: mine, employeeId: "access-emp-manager-b") { items { approvalId } } }`,
        );
        expect(result.errors.join(' ')).toMatch(/employeeId/);
        expect(await stubCalls()).toEqual([]);
    });

    it('an anonymous caller is denied and nothing is read', async () => {
        const result = await gql(inject('accessBaseUrl'), 'admin-api', QUERY);
        expect(result.errors.join(' ')).toMatch(DENIED);
        expect(await stubCalls()).toEqual([]);
    });
});
