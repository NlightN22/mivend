import { describe, expect, it } from 'vitest';

import { admin, customerToken, shop, staffToken } from '../harness/actors';

const FORBIDDEN = /floor|purchase|multiplier|requestBody/i;

const FIELDS = `query($name: String!) { __type(name: $name) { fields { name } } }`;
type FieldsResult = { __type: { fields: Array<{ name: string }> } | null };

async function fieldNames(
    call: typeof admin<FieldsResult>,
    token: string,
    type: string,
): Promise<string[]> {
    const result = await call(token, FIELDS, { name: type });
    expect(result.errors).toEqual([]);
    return (result.data!.__type?.fields ?? []).map(f => f.name);
}

describe('the floor and the price of a below-floor approval stay on the server', () => {
    it('the request list item and the order carry no floor, purchase or request body field', async () => {
        const token = await staffToken('superadmin');
        for (const type of ['ExternalApprovalListItem', 'ExternalApprovalList', 'Order']) {
            const names = await fieldNames(admin, token, type);
            expect(names.length, type).toBeGreaterThan(0);
            expect(
                names.filter(n => FORBIDDEN.test(n)),
                type,
            ).toEqual([]);
        }
    });

    it('asking the list for the stored request body is refused by the schema', async () => {
        const token = await staffToken('superadmin');
        const result = await admin(
            token,
            `query { externalApprovals(options: { take: 1 }) { items { requestBody } } }`,
        );
        expect(result.errors.join(' ')).toMatch(/requestBody/);
    });

    it('the storefront schema has no approval list and no floor field on its order', async () => {
        const token = await customerToken('customer-a');
        const result = await shop<FieldsResult>(token, FIELDS, { name: 'Order' });
        const names = (result.data?.__type?.fields ?? []).map(f => f.name);
        expect(names.filter(n => /floor|purchase|multiplier|approval/i.test(n))).toEqual([]);
        const list = await shop(token, `query { externalApprovals { totalItems } }`);
        expect(list.errors.length).toBeGreaterThan(0);
    });
});
