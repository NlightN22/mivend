import { beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staff, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { STAFF, VISIBLE_ORDERS, type ActorKey } from '../seed/fixture-plan';
import { ALL_ORDERS, orderOf } from '../order/order-queries';

const LIST = `query($ids: [String!]!) { externalApprovals(options: { take: 100,
    filter: { type: { eq: "order" }, documentId: { in: $ids } } }) {
    totalItems items { documentId state approvalUrl } } }`;
const ids = { ids: ALL_ORDERS.map(o => orderOf(o).id) };

describe.each(STAFF.map(s => s.key))('external approvals for %s', (key: ActorKey) => {
    it('lists the requests of exactly the visible orders', async () => {
        const expected = new Set(VISIBLE_ORDERS[key].map(o => orderOf(o).id));
        if (staff(key).scope !== 'all')
            expect(expected.size, 'a hidden order exists').toBeLessThan(ALL_ORDERS.length);
        const result = await admin<{
            externalApprovals: { totalItems: number; items: { documentId: string }[] };
        }>(await staffToken(key), LIST, ids);
        expect(result.errors).toEqual([]);
        expect(result.data!.externalApprovals.items.map(i => i.documentId).sort()).toEqual(
            [...expected].sort(),
        );
        expect(result.data!.externalApprovals.totalItems).toBe(expected.size);
    });
});

it('the director sees exactly what the superadmin sees', async () => {
    const list = async (t: string): Promise<string[]> =>
        (await admin<{ externalApprovals: { items: { documentId: string }[] } }>(t, LIST, ids))
            .data!.externalApprovals.items.map(i => i.documentId)
            .sort();
    expect(await list(await staffToken('director'))).toEqual(
        await list(await staffToken('superadmin')),
    );
});

describe('roles with a single read right', () => {
    const tokens = new Map<string, string>();

    async function actor(code: string, permissions: string[]): Promise<string> {
        const base = inject('accessBaseUrl');
        const superadmin = await staffToken('superadmin');
        const role = await gqlOk<{ createRole: { id: string } }>(
            base,
            'admin-api',
            `mutation($input: CreateRoleInput!) { createRole(input: $input) { id } }`,
            { input: { code, description: code, permissions } },
            superadmin,
        );
        const email = `${code}@access.test`;
        await gqlOk(
            base,
            'admin-api',
            `mutation($input: CreateAdministratorInput!) { createAdministrator(input: $input) { id } }`,
            {
                input: {
                    firstName: 'Access',
                    lastName: code,
                    emailAddress: email,
                    password: 'Access-Probe-1!',
                    roleIds: [role.createRole.id],
                },
            },
            superadmin,
        );
        return login(base, 'admin-api', email, 'Access-Probe-1!');
    }

    beforeAll(async () => {
        tokens.set('none', await actor('ext-approval-none', ['ReadCatalog']));
        tokens.set('plans', await actor('ext-approval-plans', ['ReadSalesPlans']));
    });

    it('a role with neither right is denied', async () => {
        const result = await admin(tokens.get('none')!, LIST, ids);
        expect(result.errors.join(' ')).toMatch(DENIED);
    });

    it('a role with only the plan right sees no order request', async () => {
        const result = await admin<{ externalApprovals: { totalItems: number } }>(
            tokens.get('plans')!,
            LIST,
            ids,
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.externalApprovals.totalItems).toBe(0);
    });
});
